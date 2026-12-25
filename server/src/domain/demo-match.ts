import { MatchStatus, PlayerRole } from '@prisma/client';

import {
  applyDelivery,
  initialCricketState,
  type CricketState,
  type DeliveryInput,
} from './cricket.js';

export type DemoPlayer = {
  id: string;
  name: string;
  team: 'Aurora Arrows' | 'Comet Chargers';
  role: PlayerRole;
  battingOrder: number;
};

export const DEMO_PLAYERS: readonly DemoPlayer[] = [
  ...Array.from({ length: 11 }, (_, index): DemoPlayer => ({
    id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    name: `Aurora ${index + 1}`,
    team: 'Aurora Arrows',
    role:
      index === 0
        ? PlayerRole.WICKET_KEEPER
        : index < 6
          ? PlayerRole.BATTER
          : PlayerRole.ALL_ROUNDER,
    battingOrder: index,
  })),
  ...Array.from({ length: 11 }, (_, index): DemoPlayer => ({
    id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    name: `Comet ${index + 1}`,
    team: 'Comet Chargers',
    role:
      index < 5 ? PlayerRole.BATTER : index === 5 ? PlayerRole.WICKET_KEEPER : PlayerRole.BOWLER,
    battingOrder: index,
  })),
];

export type RecoveryBall = {
  sequence: number;
  cycle: number;
  innings: number;
  over: number;
  delivery: number;
  batterRuns: number;
  extraRuns: number;
  extraType: DeliveryInput['extraType'] | null;
  isLegalDelivery: boolean;
  isWicket: boolean;
};

export type DemoMatchRecord = {
  status: MatchStatus;
  cycle: number;
  ballSequence: number;
  currentInnings: number;
  currentOver: number;
  simulationState: unknown;
};

export function isCricketState(value: unknown): value is CricketState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<CricketState>;
  if (
    !Number.isInteger(state.cycle) ||
    !Number.isInteger(state.innings) ||
    ![1, 2].includes(state.innings!) ||
    !Number.isInteger(state.over) ||
    state.over! < 0 ||
    !Number.isInteger(state.delivery) ||
    state.delivery! < 0 ||
    typeof state.completed !== 'boolean' ||
    (state.target !== null && !Number.isInteger(state.target)) ||
    !Array.isArray(state.inningsStates) ||
    state.inningsStates.length !== 2
  )
    return false;

  return state.inningsStates.every(
    (innings) =>
      !!innings &&
      Number.isInteger(innings.runs) &&
      innings.runs >= 0 &&
      Number.isInteger(innings.wickets) &&
      innings.wickets >= 0 &&
      innings.wickets <= 10 &&
      Number.isInteger(innings.legalBalls) &&
      innings.legalBalls >= 0 &&
      innings.legalBalls <= 120 &&
      Number.isInteger(innings.striker) &&
      innings.striker >= 0 &&
      innings.striker < 11 &&
      Number.isInteger(innings.nonStriker) &&
      innings.nonStriker >= 0 &&
      innings.nonStriker < 11 &&
      innings.striker !== innings.nonStriker &&
      Number.isInteger(innings.nextBatter) &&
      innings.nextBatter >= 2 &&
      innings.nextBatter <= 11,
  );
}

export function recoverCricketState(balls: readonly RecoveryBall[]): CricketState {
  if (!balls.length) return initialCricketState();
  let state = initialCricketState(balls[0]!.cycle);
  let expectedSequence = 1;

  for (const ball of balls) {
    if (ball.sequence !== expectedSequence)
      throw new Error(`Cannot recover demo match: expected ball sequence ${expectedSequence}.`);
    expectedSequence += 1;
    if (state.completed) state = initialCricketState(state.cycle + 1);
    if (ball.cycle !== state.cycle || ball.innings !== state.innings)
      throw new Error(
        `Cannot recover demo match: inconsistent cycle or innings at sequence ${ball.sequence}.`,
      );
    if (ball.over !== state.over || ball.delivery !== state.delivery)
      throw new Error(
        `Cannot recover demo match: inconsistent over position at sequence ${ball.sequence}.`,
      );
    const derivedLegal = ball.extraType !== 'WIDE' && ball.extraType !== 'NO_BALL';
    if (ball.isLegalDelivery !== derivedLegal)
      throw new Error(
        `Cannot recover demo match: inconsistent legality at sequence ${ball.sequence}.`,
      );
    state = applyDelivery(state, {
      batterRuns: ball.batterRuns,
      extraRuns: ball.extraRuns,
      extraType: ball.extraType ?? undefined,
      wicket: ball.isWicket,
    });
  }
  return state;
}

export function prepareDemoMatchState(
  match: DemoMatchRecord,
  balls: readonly RecoveryBall[],
): { simulationState: CricketState; status: MatchStatus } {
  if (match.ballSequence !== balls.length)
    throw new Error('Cannot initialize demo match: ball sequence does not match delivery history.');

  if (match.simulationState === null || match.simulationState === undefined) {
    if (
      balls.length === 0 &&
      match.ballSequence === 0 &&
      match.currentInnings === 1 &&
      match.currentOver === 0
    ) {
      const initial = initialCricketState(match.cycle);
      if (match.status === MatchStatus.COMPLETED) initial.completed = true;
      return {
        simulationState: initial,
        status: match.status === MatchStatus.COMPLETED ? match.status : MatchStatus.LIVE,
      };
    }
    const recovered = recoverCricketState(balls);
    return {
      simulationState: recovered,
      status:
        match.status === MatchStatus.COMPLETED || recovered.completed
          ? MatchStatus.COMPLETED
          : MatchStatus.LIVE,
    };
  }

  if (!isCricketState(match.simulationState))
    throw new Error(
      'Cannot initialize demo match: simulation_state is malformed; no data was changed.',
    );
  const state = match.simulationState;
  if (balls.length > 0) {
    const recovered = recoverCricketState(balls);
    if (JSON.stringify(state) !== JSON.stringify(recovered))
      return {
        simulationState: recovered,
        status: recovered.completed ? MatchStatus.COMPLETED : MatchStatus.LIVE,
      };
    if (
      state.cycle !== match.cycle ||
      state.innings !== match.currentInnings ||
      state.over !== match.currentOver
    )
      throw new Error(
        'Cannot initialize demo match: match progress disagrees with delivery history; no data was changed.',
      );
  } else if (
    state.cycle !== match.cycle ||
    state.innings !== match.currentInnings ||
    state.over !== match.currentOver ||
    state.delivery !== 0
  ) {
    throw new Error(
      'Cannot initialize demo match: simulation_state disagrees with match progress; no data was changed.',
    );
  }
  if (match.status === MatchStatus.COMPLETED && !state.completed)
    throw new Error(
      'Cannot initialize demo match: COMPLETED match has an unfinished simulation state.',
    );
  return { simulationState: state, status: state.completed ? MatchStatus.COMPLETED : match.status };
}

export function playersByTeam(players: readonly DemoPlayer[]): Map<string, DemoPlayer[]> {
  const byTeam = new Map<string, DemoPlayer[]>();
  for (const player of players)
    byTeam.set(player.team, [...(byTeam.get(player.team) ?? []), player]);
  return byTeam;
}
