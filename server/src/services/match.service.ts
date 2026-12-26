import { MatchStatus } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import {
  applyDelivery,
  formatOvers,
  initialCricketState,
  type CricketState,
} from '../domain/cricket.js';
import type { DeliveryGenerator } from '../domain/delivery-generator.js';
import { AppError } from '../lib/errors.js';
import type {
  MatchRepository,
  MatchSummary,
  PublicBall,
} from '../repositories/match.repository.js';

const matchIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const seqSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export type BallEvent = {
  type: 'ball';
  seq: number;
  ball: PublicBall;
  scoreboard: ReturnType<MatchService['scoreboard']>;
  replay?: boolean;
};

export class MatchService {
  constructor(
    private readonly matches: MatchRepository,
    private readonly afterDelivery?: (event: BallEvent) => Promise<void> | void,
    private readonly publish?: (event: BallEvent) => Promise<void> | void,
  ) {}
  private publishTail: Promise<void> = Promise.resolve();
  listMatches(): Promise<MatchSummary[]> {
    return this.matches.listSummaries();
  }
  async getBalls(id: string, since: unknown): Promise<{ balls: BallEvent[] }> {
    const matchId = this.parseMatchId(id);
    const sequence = seqSchema.parse(since ?? 0);
    const context = await this.matches.getSimulationContext(matchId);
    if (!context) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found.');
    if (sequence >= context.ballSequence) return { balls: [] };
    // Rebuild from the beginning so every replayed event carries the state at
    // that historical delivery, even when a reconnect asks for seq > 0.
    const balls = await this.matches.ballsSince(matchId, 0);
    let replayState = initialCricketState(context.cycle);
    return {
      balls: balls
        .map((ball) => {
          if (ball.cycle !== replayState.cycle) replayState = initialCricketState(ball.cycle);
          replayState = applyDelivery(replayState, {
            batterRuns: ball.batterRuns,
            extraRuns: ball.extraRuns,
            extraType: ball.extraType ?? undefined,
            wicket: ball.isWicket,
          });
          return {
            type: 'ball' as const,
            seq: ball.sequence,
            ball,
            scoreboard: this.scoreboard(replayState, context.players),
            replay: true,
          };
        })
        .filter((event) => event.seq > sequence),
    };
  }
  async simulate(id: string, generator: DeliveryGenerator): Promise<BallEvent> {
    const matchId = this.parseMatchId(id);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const context = await this.matches.getSimulationContext(matchId);
        if (!context) throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found.');
        const players = context.players;
        if (players.length < 22)
          throw new AppError(409, 'MATCH_NOT_READY', 'The demo match needs 22 players.');
        let state =
          context.simulationState && typeof context.simulationState === 'object'
            ? (context.simulationState as unknown as CricketState)
            : initialCricketState(context.cycle);
        if (state.completed) state = initialCricketState(context.cycle + 1);
        const input = generator.next();
        const currentInnings = state.inningsStates[state.innings - 1]!;
        const batters = players.filter(
          (player) => player.team === (state.innings === 1 ? 'Aurora Arrows' : 'Comet Chargers'),
        );
        const striker = batters[currentInnings.striker];
        const bowler = this.selectBowler(players, state.innings, state.over);
        if (!striker || !bowler)
          throw new AppError(409, 'MATCH_NOT_READY', 'The demo match player roster is invalid.');
        const nextState = applyDelivery(state, input);
        const eventBall = await this.matches.commitDelivery(matchId, {
          cycle: nextState.cycle,
          sequence: context.ballSequence + 1,
          innings: state.innings,
          over: state.over,
          delivery: state.delivery,
          batterRuns: input.batterRuns,
          extraRuns: input.extraRuns ?? 0,
          isLegalDelivery: input.extraType !== 'WIDE' && input.extraType !== 'NO_BALL',
          extraType: input.extraType,
          isWicket: Boolean(input.wicket),
          strikerId: striker.id,
          bowlerId: bowler.id,
          simulationState: nextState as unknown as Prisma.InputJsonValue,
          currentInnings: nextState.innings,
          currentOver: nextState.over,
          status: nextState.completed ? MatchStatus.COMPLETED : MatchStatus.LIVE,
        });
        const event: BallEvent = {
          type: 'ball',
          seq: eventBall.sequence,
          ball: eventBall,
          scoreboard: this.scoreboard(nextState, players),
        };
        void Promise.resolve(this.afterDelivery?.(event)).catch((error: unknown) => {
          console.error('post-delivery work failed', error);
        });
        this.publishTail = this.publishTail
          .then(() => this.publish?.(event))
          .catch((error: unknown) => console.error('delivery publish failed', error));
        return event;
      } catch (error) {
        if (
          attempt < 3 &&
          error instanceof Error &&
          ['STALE_SIMULATION_STATE', 'P2034', 'P2002'].some((code) => error.message.includes(code))
        ) {
          await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
          continue;
        }
        throw error;
      }
    }
    throw new AppError(503, 'SIMULATOR_BUSY', 'The match is busy; please retry.');
  }
  parseMatchId(id: string): string {
    const result = matchIdSchema.safeParse(id);
    if (!result.success) throw new AppError(400, 'INVALID_MATCH_ID', 'Match id is invalid.');
    return result.data;
  }
  scoreboard(state: CricketState, players: Array<{ id: string; name: string; team: string }>) {
    const innings = state.inningsStates[state.innings - 1]!;
    const batters = players.filter(
      (player) => player.team === (state.innings === 1 ? 'Aurora Arrows' : 'Comet Chargers'),
    );
    const batter = (index: number) => (batters[index] ? { ...batters[index] } : null);
    return {
      cycle: state.cycle,
      innings: state.innings,
      runs: innings.runs,
      wickets: innings.wickets,
      legalDeliveries: innings.legalBalls,
      overs: formatOvers(innings.legalBalls),
      runRate: innings.legalBalls
        ? Number((innings.runs / (innings.legalBalls / 6)).toFixed(2))
        : 0,
      currentBatters: [batter(innings.striker), batter(innings.nonStriker)],
      bowler: this.selectBowler(players, state.innings, state.over),
      target: state.target,
      requiredRuns: state.target === null ? null : Math.max(0, state.target - innings.runs),
      requiredRunRate:
        state.target === null || !innings.legalBalls || 120 - innings.legalBalls <= 0
          ? null
          : Number(((state.target - innings.runs) / ((120 - innings.legalBalls) / 6)).toFixed(2)),
      completed: state.completed,
    };
  }

  private selectBowler(
    players: Array<{ id: string; name: string; team: string; role?: string }>,
    innings: 1 | 2,
    over: number,
  ) {
    const bowlingTeam = innings === 1 ? 'Comet Chargers' : 'Aurora Arrows';
    const options = players.filter(
      (player) =>
        player.team === bowlingTeam && (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER'),
    );
    if (!options.length)
      throw new AppError(409, 'MATCH_NOT_READY', `No eligible bowlers for ${bowlingTeam}.`);
    return options[over % options.length] ?? null;
  }
}
