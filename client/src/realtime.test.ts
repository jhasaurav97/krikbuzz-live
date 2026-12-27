import { describe, expect, it } from 'vitest';
import { acceptBall, predictionIsOpen } from './realtime';
import type { BallEvent } from './contracts';

const event = (seq: number) =>
  ({
    type: 'ball',
    seq,
    ball: {} as BallEvent['ball'],
    scoreboard: {} as BallEvent['scoreboard'],
  }) as BallEvent;
describe('realtime sequence safety', () => {
  it('rejects duplicate and stale events while accepting the next sequence', () => {
    expect(acceptBall(8, event(8))).toEqual({ accepted: false, nextSeq: 8 });
    expect(acceptBall(8, event(7))).toEqual({ accepted: false, nextSeq: 8 });
    expect(acceptBall(8, event(9))).toEqual({ accepted: true, nextSeq: 9 });
  });
  it('keeps prediction UI closed until the fourth legal delivery', () => {
    expect(predictionIsOpen(3)).toBe(false);
    expect(predictionIsOpen(4)).toBe(true);
    expect(predictionIsOpen(10)).toBe(true);
  });
});
