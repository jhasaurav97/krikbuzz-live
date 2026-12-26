import type { PrismaClient } from '@prisma/client';
import { AppError } from '../lib/errors.js';
import {
  predictionBucketSchema,
  predictionPoints,
  type PredictionBucketValue,
} from '../domain/prediction.js';
import type { RealtimeEvent } from '../realtime/websocket-hub.js';
import type { LlmProvider } from './llm.service.js';
import type { BallEvent } from './match.service.js';

const bucketEnum: Record<PredictionBucketValue, 'ZERO_TO_FIVE' | 'SIX_TO_TEN' | 'ELEVEN_PLUS'> = {
  '0-5': 'ZERO_TO_FIVE',
  '6-10': 'SIX_TO_TEN',
  '11+': 'ELEVEN_PLUS',
};

export class EngagementService {
  private readonly rate = new Map<string, number[]>();
  constructor(
    private readonly db: PrismaClient,
    private readonly llm: LlmProvider,
    private readonly broadcast: (matchId: string, event: RealtimeEvent) => void = () => {},
  ) {}

  async predict(
    matchId: string,
    userId: string,
    input: { innings: number; over: number; bucket: string },
  ) {
    const parsedBucket = predictionBucketSchema.safeParse(input?.bucket);
    if (!parsedBucket.success)
      throw new AppError(422, 'INVALID_PREDICTION_BUCKET', 'Bucket must be 0-5, 6-10, or 11+.');
    const bucket = parsedBucket.data;
    if (
      !Number.isInteger(input.innings) ||
      ![1, 2].includes(input.innings) ||
      !Number.isInteger(input.over) ||
      input.over < 0 ||
      input.over >= 20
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
          if (
            match.current_innings !== input.innings ||
            match.current_over !== input.over ||
            (await tx.ball.count({
              where: { matchId, cycle: match.cycle, innings: input.innings, over: input.over },
            }))
          )
            throw new AppError(409, 'PREDICTION_LOCKED', 'Predictions for this over are locked.');
          return tx.prediction.create({
            data: {
              matchId,
              cycle: match.cycle,
              innings: input.innings,
              over: input.over,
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
      { isolationLevel: 'Serializable' },
    );
    this.broadcast(matchId, { type: 'leaderboard', leaderboard: await this.leaderboard(matchId) });
  }

  async afterDelivery(event: BallEvent) {
    if (event.ball.isLegalDelivery && event.scoreboard.legalDeliveries % 6 === 0)
      await this.settleOver(
        event.ball.matchId,
        event.ball.cycle,
        event.ball.innings,
        event.ball.over,
      );
    void this.llm
      .commentary({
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

  async chat(matchId: string, userId: string, text: string) {
    const body = text.trim();
    if (!body || body.length > 500)
      throw new AppError(422, 'INVALID_CHAT', 'Chat text must be 1-500 characters.');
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
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: { author: { select: { id: true, name: true } } },
    });
  }

  async ask(matchId: string, question: string) {
    const facts = await this.db.ball.aggregate({
      where: { matchId },
      _count: { _all: true },
      _sum: { batterRuns: true, extraRuns: true },
    });
    try {
      const answer = await this.llm.answer({ question: question.trim().slice(0, 500), facts });
      return {
        answer: answer ?? 'I can only answer questions supported by verified match statistics.',
      };
    } catch {
      throw new AppError(503, 'AI_UNAVAILABLE', 'AI service is temporarily unavailable.');
    }
  }
}
