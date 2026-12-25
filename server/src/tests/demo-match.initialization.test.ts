import { MatchStatus, PlayerRole, UserRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { assertAdminAccountRole } from '../domain/admin-provisioning.js';
import {
  DEMO_PLAYERS,
  prepareDemoMatchState,
  recoverCricketState,
  type DemoMatchRecord,
} from '../domain/demo-match.js';
import { applyDelivery, initialCricketState } from '../domain/cricket.js';

function match(overrides: Partial<DemoMatchRecord> = {}): DemoMatchRecord {
  return {
    status: MatchStatus.UPCOMING,
    cycle: 1,
    ballSequence: 0,
    currentInnings: 1,
    currentOver: 0,
    simulationState: null,
    ...overrides,
  };
}

describe('demo match initialization and recovery', () => {
  it('initializes an untouched Phase 2 demo match without restarting history', () => {
    const result = prepareDemoMatchState(match(), []);
    expect(result.status).toBe(MatchStatus.LIVE);
    expect(result.simulationState).toEqual(initialCricketState(1));
  });

  it('preserves an existing active match state and sequence', () => {
    const state = applyDelivery(initialCricketState(), { batterRuns: 2 });
    const result = prepareDemoMatchState(
      match({ status: MatchStatus.LIVE, ballSequence: 1, currentOver: 0, simulationState: state }),
      [
        {
          sequence: 1,
          cycle: 1,
          innings: 1,
          over: 0,
          delivery: 0,
          batterRuns: 2,
          extraRuns: 0,
          extraType: null,
          isLegalDelivery: true,
          isWicket: false,
        },
      ],
    );
    expect(result.status).toBe(MatchStatus.LIVE);
    expect(result.simulationState).toEqual(state);
  });

  it('is stable when initialization is repeated with the resulting state', () => {
    const first = prepareDemoMatchState(match(), []);
    const second = prepareDemoMatchState(
      match({ status: first.status, simulationState: first.simulationState }),
      [],
    );
    expect(second).toEqual(first);
  });

  it('keeps a completed match completed', () => {
    const state = initialCricketState();
    state.completed = true;
    const result = prepareDemoMatchState(
      match({ status: MatchStatus.COMPLETED, simulationState: state }),
      [],
    );
    expect(result.status).toBe(MatchStatus.COMPLETED);
    expect(result.simulationState.completed).toBe(true);
  });

  it('recovers missing state from contiguous delivery history', () => {
    const result = prepareDemoMatchState(match({ status: MatchStatus.LIVE, ballSequence: 1 }), [
      {
        sequence: 1,
        cycle: 1,
        innings: 1,
        over: 0,
        delivery: 0,
        batterRuns: 4,
        extraRuns: 0,
        extraType: null,
        isLegalDelivery: true,
        isWicket: false,
      },
    ]);
    expect(result.simulationState.inningsStates[0].runs).toBe(4);
    expect(result.simulationState.inningsStates[0].legalBalls).toBe(1);
  });

  it('fails safely for malformed or impossible state rather than discarding history', () => {
    expect(() => prepareDemoMatchState(match({ simulationState: { bad: true } }), [])).toThrow(
      /simulation_state is malformed/,
    );
    expect(() =>
      recoverCricketState([
        {
          sequence: 2,
          cycle: 1,
          innings: 1,
          over: 0,
          delivery: 0,
          batterRuns: 0,
          extraRuns: 0,
          extraType: null,
          isLegalDelivery: true,
          isWicket: false,
        },
      ]),
    ).toThrow(/expected ball sequence 1/);
  });

  it('defines two stable, team-local eleven-player lineups with bowling depth', () => {
    expect(DEMO_PLAYERS).toHaveLength(22);
    for (const team of ['Aurora Arrows', 'Comet Chargers']) {
      const lineup = DEMO_PLAYERS.filter((player) => player.team === team);
      expect(lineup).toHaveLength(11);
      expect(lineup.map((player) => player.battingOrder)).toEqual([...Array(11).keys()]);
      expect(lineup.some((player) => player.role === PlayerRole.WICKET_KEEPER)).toBe(true);
      expect(
        lineup.some(
          (player) => player.role === PlayerRole.BOWLER || player.role === PlayerRole.ALL_ROUNDER,
        ),
      ).toBe(true);
    }
    expect(new Set(DEMO_PLAYERS.map((player) => player.id)).size).toBe(22);
  });

  it('rejects an existing FAN account during admin provisioning', () => {
    expect(() => assertAdminAccountRole(UserRole.FAN)).toThrow(/FAN account/);
    expect(() => assertAdminAccountRole(UserRole.ADMIN)).not.toThrow();
    expect(() => assertAdminAccountRole(null)).not.toThrow();
  });
});
