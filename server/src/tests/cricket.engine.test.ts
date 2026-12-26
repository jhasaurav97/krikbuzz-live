import { describe, expect, it } from 'vitest';
import { applyDelivery, initialCricketState } from '../domain/cricket.js';

describe('deterministic cricket engine', () => {
  it('does not consume a legal ball for wides or no-balls', () => {
    let state = initialCricketState();
    state = applyDelivery(state, { batterRuns: 0, extraRuns: 1, extraType: 'WIDE' });
    state = applyDelivery(state, { batterRuns: 1, extraRuns: 1, extraType: 'NO_BALL' });
    expect(state.inningsStates[0].legalBalls).toBe(0);
    expect(state.inningsStates[0].runs).toBe(3);
  });
  it('does not rotate for the automatic wide/no-ball extra', () => {
    let state = initialCricketState();
    state = applyDelivery(state, { batterRuns: 0, extraRuns: 1, extraType: 'WIDE' });
    expect(state.inningsStates[0].striker).toBe(0);
    state = applyDelivery(state, { batterRuns: 0, extraRuns: 1, extraType: 'NO_BALL' });
    expect(state.inningsStates[0].striker).toBe(0);
    state = applyDelivery(state, { batterRuns: 1, extraRuns: 1, extraType: 'NO_BALL' });
    expect(state.inningsStates[0].striker).toBe(1);
  });
  it('rotates only on completed physical runs beyond the mandatory penalty', () => {
    let state = initialCricketState();
    state = applyDelivery(state, { batterRuns: 0, extraRuns: 2, extraType: 'WIDE' });
    expect(state.inningsStates[0].striker).toBe(1);
    state = initialCricketState();
    state = applyDelivery(state, { batterRuns: 0, extraRuns: 2, extraType: 'NO_BALL' });
    expect(state.inningsStates[0].striker).toBe(1);
  });
  it('rotates strike on odd runs and at over completion', () => {
    let state = initialCricketState();
    state = applyDelivery(state, { batterRuns: 1 });
    expect(state.inningsStates[0].striker).toBe(1);
    for (let i = 0; i < 5; i += 1) state = applyDelivery(state, { batterRuns: 0 });
    expect(state.over).toBe(1);
    expect(state.inningsStates[0].striker).toBe(0);
  });
  it('transitions innings with a target and completes a successful chase', () => {
    let state = initialCricketState();
    for (let i = 0; i < 120; i += 1) state = applyDelivery(state, { batterRuns: 0 });
    expect(state.innings).toBe(2);
    expect(state.target).toBe(1);
    state = applyDelivery(state, { batterRuns: 1 });
    expect(state.completed).toBe(true);
  });
  it('keeps cycle identity while the caller can restart with the next cycle', () => {
    let state = initialCricketState(7);
    for (let i = 0; i < 120; i += 1)
      state = applyDelivery(state, { batterRuns: 0, wicket: i < 10 });
    expect(state.innings).toBe(2);
    expect(state.cycle).toBe(7);
    expect(initialCricketState(state.cycle + 1).cycle).toBe(8);
  });
});
