import { describe, expect, it } from 'vitest';
import { calculateCatchUp } from './catchup';
import type { Ball } from './contracts';

const ball = (sequence: number, batterRuns: number, wicket = false): Ball => ({
  id: String(sequence),
  matchId: 'demo',
  cycle: 1,
  sequence,
  innings: 1,
  over: 0,
  delivery: sequence - 1,
  batterRuns,
  extraRuns: 0,
  isLegalDelivery: true,
  isWicket: wicket,
  striker: { id: 'p', name: 'A. Batter', team: 'Aurora Arrows' },
  bowler: null,
  createdAt: '',
});

describe('smart catch-up', () => {
  it('summarizes only recovered deliveries deterministically', () => {
    const result = calculateCatchUp([ball(4, 4), ball(5, 1, true), ball(6, 6)], 3, ball(6, 6));
    expect(result).toMatchObject({ missedBalls: 3, runs: 11, wickets: 1 });
    expect(result.events).toHaveLength(3);
  });
});
