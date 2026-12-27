import type { PrismaClient } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import {
  predictionBucketSchema,
  predictionPoints,
  predictionWindowOpen,
  type PredictionBucketValue,
} from '../domain/prediction.js';
import type { RealtimeEvent } from '../realtime/websocket-hub.js';
import type { LlmProvider } from './llm.service.js';
import type { BallEvent } from './match.service.js';
import { constructVerifiedAnswer, type VerifiedMatchFacts } from './statistics.js';
import { z } from 'zod';

const bucketEnum: Record<PredictionBucketValue, 'ZERO_TO_FIVE' | 'SIX_TO_TEN' | 'ELEVEN_PLUS'> = {
  '0-5': 'ZERO_TO_FIVE',
  '6-10': 'SIX_TO_TEN',
  '11+': 'ELEVEN_PLUS',
};

export class EngagementService {
  private readonly rate = new Map<string, number[]>();
  private readonly askRate = new Map<string, number[]>();
  private readonly commentaryCache = new Map<string, string>();
  private readonly commentaryInFlight = new Map<string, Promise<string>>();
  private readonly commentaryQueue: Array<{
    key: string;
    input: Parameters<LlmProvider['commentary']>[0];
    resolve: (text: string) => void;
  }> = [];
  private commentaryActive = 0;
  constructor(
    private readonly db: PrismaClient,
    private readonly llm: LlmProvider,
    private readonly broadcast: (matchId: string, event: RealtimeEvent) => void = () => {},
  ) {}

  private deterministicCommentary(input: Parameters<LlmProvider['commentary']>[0]) {
    const runs = input.batterRuns + input.extraRuns;
    if (input.wicket) return 'Deterministic fallback: wicket recorded on this delivery.';
    if (input.extraRuns > 0)
      return `Deterministic fallback: ${input.extraRuns} extra run${input.extraRuns === 1 ? '' : 's'} recorded.`;
    return `Deterministic fallback: delivery recorded for ${runs} run${runs === 1 ? '' : 's'}.`;
  }

  private drainCommentary() {
    if (this.commentaryActive >= 1 || !this.commentaryQueue.length) return;
    this.commentaryActive += 1;
    const request = this.commentaryQueue.shift()!;
    void this.llm
      .commentary(request.input)
      .then(request.resolve, () => request.resolve(this.deterministicCommentary(request.input)))
      .finally(() => {
        this.commentaryActive -= 1;
        this.drainCommentary();
      });
  }

  private commentaryFor(input: Parameters<LlmProvider['commentary']>[0]) {
    const key = JSON.stringify(input);
    const cached = this.commentaryCache.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = this.commentaryInFlight.get(key);
    if (pending) return pending;
    const promise = new Promise<string>((resolve) => {
      this.commentaryQueue.push({ key, input, resolve });
      this.drainCommentary();
    }).then((text) => {
      if (!text.startsWith('Deterministic fallback:')) {
        this.commentaryCache.set(key, text);
        if (this.commentaryCache.size > 256)
          this.commentaryCache.delete(this.commentaryCache.keys().next().value!);
      }
      return text;
    });
    this.commentaryInFlight.set(key, promise);
    void promise.finally(() => this.commentaryInFlight.delete(key));
    return promise;
  }

  async predict(matchId: string, userId: string, input: unknown) {
    const parsedInput = z
      .object({ innings: z.number().int(), over: z.number().int(), bucket: z.string() })
      .strict()
      .safeParse(input);
    if (!parsedInput.success)
      throw new AppError(422, 'INVALID_PREDICTION', 'innings, over and bucket are required.');
    const parsedBucket = predictionBucketSchema.safeParse(parsedInput.data.bucket);
    if (!parsedBucket.success)
      throw new AppError(422, 'INVALID_PREDICTION_BUCKET', 'Bucket must be 0-5, 6-10, or 11+.');
    const bucket = parsedBucket.data;
    if (
      ![1, 2].includes(parsedInput.data.innings) ||
      parsedInput.data.over < 0 ||
      parsedInput.data.over >= 20
    )
      throw new AppError(422, 'INVALID_PREDICTION', 'Invalid innings or over.');
    try {
      const prediction = await this.db.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{
              cycle: number;
              ball_sequence: number;
              current_innings: number;
              current_over: number;
            }>
          >`SELECT cycle, ball_sequence, current_innings, current_over FROM matches WHERE id = ${matchId} FOR UPDATE`;
          const match = rows[0];
          if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found.');
          if (match.current_innings !== parsedInput.data.innings)
            throw new AppError(
              422,
              'INVALID_PREDICTION',
              'Predictions must target the current innings.',
            );
          const currentOverBalls = await tx.ball.count({
            where: {
              matchId,
              cycle: match.cycle,
              innings: match.current_innings,
              over: match.current_over,
            },
          });
          if (!predictionWindowOpen(match.current_over, currentOverBalls, parsedInput.data.over))
            throw new AppError(
              409,
              'PREDICTION_LOCKED',
              'Predictions are only open for the current or immediately upcoming over.',
            );
          return tx.prediction.create({
            data: {
              matchId,
              cycle: match.cycle,
              innings: parsedInput.data.innings,
              over: parsedInput.data.over,
              bucket: bucketEnum[bucket],
              predictedById: userId,
            },
          });
        },
        { isolationLevel: 'Serializable' },
      );
      return { id: prediction.id, bucket };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002')
        throw new AppError(409, 'PREDICTION_EXISTS', 'You already predicted this over.');
      throw error;
    }
  }

  async leaderboard(matchId: string) {
    const rows = await this.db.prediction.groupBy({
      by: ['predictedById'],
      where: { matchId },
      _sum: { awardedPoints: true },
      orderBy: { _sum: { awardedPoints: 'desc' } },
    });
    const users = await this.db.user.findMany({
      where: { id: { in: rows.map((row) => row.predictedById) } },
      select: { id: true, name: true },
    });
    return rows.map((row) => ({
      userId: row.predictedById,
      name: users.find((user) => user.id === row.predictedById)?.name ?? 'Fan',
      points: row._sum.awardedPoints ?? 0,
    }));
  }

  async settleOver(matchId: string, cycle: number, innings: number, over: number) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.db.$transaction(
          async (tx) => {
            const balls = await tx.ball.findMany({
              where: { matchId, cycle, innings, over },
              select: { batterRuns: true, extraRuns: true },
            });
            const total = balls.reduce((sum, ball) => sum + ball.batterRuns + ball.extraRuns, 0);
            const actual: PredictionBucketValue = total <= 5 ? '0-5' : total <= 10 ? '6-10' : '11+';
            const predictions = await tx.prediction.findMany({
              where: { matchId, cycle, innings, over, resolvedAt: null },
            });
            for (const prediction of predictions) {
              const predicted =
                prediction.bucket === 'ZERO_TO_FIVE'
                  ? '0-5'
                  : prediction.bucket === 'SIX_TO_TEN'
                    ? '6-10'
                    : '11+';
              const points = predictionPoints(predicted, actual);
              await tx.prediction.updateMany({
                where: { id: prediction.id, resolvedAt: null },
                data: { awardedPoints: points, resolvedAt: new Date() },
              });
            }
          },
          { isolationLevel: 'Serializable', maxWait: 5000, timeout: 10000 },
        );
        this.broadcast(matchId, {
          type: 'leaderboard',
          leaderboard: await this.leaderboard(matchId),
        });
        return;
      } catch (error) {
        lastError = error;
        if (!(error instanceof Error && /P2034|serialization|deadlock/i.test(error.message)))
          throw error;
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new Error('PREDICTION_SETTLEMENT_FAILED');
  }

  async afterDelivery(event: BallEvent) {
    const overComplete = event.ball.isLegalDelivery && event.scoreboard.legalDeliveries % 6 === 0;
    const inningsComplete =
      event.scoreboard.completed || event.scoreboard.innings !== event.ball.innings;
    if (overComplete || inningsComplete) {
      void this.settleOver(
        event.ball.matchId,
        event.ball.cycle,
        event.ball.innings,
        event.ball.over,
      ).catch((error: unknown) =>
        console.error('prediction settlement failed; recovery will retry', error),
      );
    }
    void this.commentaryFor({
      batterRuns: event.ball.batterRuns,
      extraRuns: event.ball.extraRuns,
      extraType: event.ball.extraType,
      wicket: event.ball.isWicket,
    })
      .then(async (text) => {
        await this.db.ball.update({ where: { id: event.ball.id }, data: { aiCommentary: text } });
        this.broadcast(event.ball.matchId, {
          type: 'commentary',
          seq: event.seq,
          ballId: event.ball.id,
          text,
        });
      })
      .catch(() => undefined);
  }

  async recoverPredictionSettlements() {
    const pending = await this.db.prediction.groupBy({
      by: ['matchId', 'cycle', 'innings', 'over'],
      where: { resolvedAt: null },
    });
    for (const group of pending) {
      const match = await this.db.match.findUnique({
        where: { id: group.matchId },
        select: { cycle: true, currentInnings: true, status: true },
      });
      if (!match) continue;
      const balls = await this.db.ball.findMany({
        where: {
          matchId: group.matchId,
          cycle: group.cycle,
          innings: group.innings,
          over: group.over,
        },
        select: { isLegalDelivery: true },
      });
      const complete =
        balls.filter((ball) => ball.isLegalDelivery).length >= 6 ||
        group.cycle < match.cycle ||
        match.currentInnings > group.innings ||
        match.status === 'COMPLETED';
      if (complete)
        await this.settleOver(group.matchId, group.cycle, group.innings, group.over).catch(
          (error: unknown) => console.error('prediction recovery failed', error),
        );
    }
  }

  async chat(matchId: string, userId: string, text: unknown) {
    const parsedText = z.string().trim().min(1).max(500).safeParse(text);
    if (!parsedText.success)
      throw new AppError(422, 'INVALID_CHAT', 'Chat text must be 1-500 characters.');
    const body = parsedText.data;
    const now = Date.now(),
      recent = (this.rate.get(userId) ?? []).filter((timestamp) => now - timestamp < 10_000);
    if (recent.length >= 5)
      throw new AppError(429, 'CHAT_RATE_LIMITED', 'Chat rate limit exceeded.');
    recent.push(now);
    this.rate.set(userId, recent);
    let moderation: { allowed: boolean; reason?: string };
    try {
      moderation = await this.llm.moderate(body);
    } catch {
      throw new AppError(
        503,
        'MODERATION_UNAVAILABLE',
        'Chat moderation is temporarily unavailable.',
      );
    }
    if (!moderation.allowed)
      throw new AppError(422, 'CHAT_REJECTED', 'Message rejected by moderation.');
    const message = await this.db.chatMessage.create({
      data: { matchId, authorId: userId, body },
      include: { author: { select: { id: true, name: true } } },
    });
    const event = {
      type: 'chat' as const,
      message: {
        id: message.id,
        text: message.body,
        author: message.author,
        createdAt: message.createdAt,
      },
    };
    this.broadcast(matchId, event);
    return event.message;
  }

  chatHistory(matchId: string) {
    return this.db.chatMessage.findMany({
      where: { matchId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 200,
      include: { author: { select: { id: true, name: true } } },
    });
  }

  async ask(matchId: string, question: unknown, requesterKey = 'anonymous') {
    const parsed = z.string().trim().min(3).max(300).safeParse(question);
    if (!parsed.success)
      throw new AppError(422, 'INVALID_QUESTION', 'Question must be 3-300 characters.');
    const now = Date.now();
    const recent = (this.askRate.get(requesterKey) ?? []).filter(
      (timestamp) => now - timestamp < 60_000,
    );
    if (recent.length >= 10)
      throw new AppError(429, 'AI_RATE_LIMITED', 'AI question rate limit exceeded.');
    recent.push(now);
    this.askRate.set(requesterKey, recent);
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      select: {
        cycle: true,
        currentInnings: true,
        simulationState: true,
        players: { select: { player: { select: { id: true, name: true, team: true } } } },
      },
    });
    if (!match) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found.');
    const balls = await this.db.ball.findMany({
      where: { matchId, cycle: match.cycle },
      select: {
        innings: true,
        batterRuns: true,
        extraRuns: true,
        isLegalDelivery: true,
        isWicket: true,
        strikerId: true,
      },
    });
    const teamNames = [...new Set(match.players.map((link) => link.player.team))];
    const innings = ([1, 2] as const).map((inningsNumber) => {
      const rows = balls.filter((ball) => ball.innings === inningsNumber);
      const runs = rows.reduce((sum, ball) => sum + ball.batterRuns + ball.extraRuns, 0);
      const legalBalls = rows.filter((ball) => ball.isLegalDelivery).length;
      return {
        innings: inningsNumber,
        team: teamNames[inningsNumber - 1] ?? `Innings ${inningsNumber}`,
        runs,
        wickets: rows.filter((ball) => ball.isWicket).length,
        legalBalls,
        runRate: legalBalls ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0,
      };
    });
    const playerStats = match.players.map((link) => {
      const playerBalls = balls.filter((ball) => ball.strikerId === link.player.id);
      return {
        id: link.player.id,
        name: link.player.name,
        team: link.player.team,
        runs: playerBalls.reduce((sum, ball) => sum + ball.batterRuns, 0),
        wickets: playerBalls.filter((ball) => ball.isWicket).length,
      };
    });
    const state =
      match.simulationState && typeof match.simulationState === 'object'
        ? (match.simulationState as { target?: unknown })
        : {};
    const facts: VerifiedMatchFacts = {
      cycle: match.cycle,
      innings,
      players: playerStats,
      currentInnings: match.currentInnings,
      target: typeof state.target === 'number' ? state.target : null,
    };
    return {
      answer:
        constructVerifiedAnswer(parsed.data, facts) ??
        'I can only answer questions supported by verified current-cycle match statistics.',
    };
  }
}
