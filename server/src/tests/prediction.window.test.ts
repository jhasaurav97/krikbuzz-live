import { describe, expect, it } from 'vitest';
import { predictionWindowOpen } from '../domain/prediction.js';

describe('prediction window', () => {
  it('opens the current over before its first delivery and the next over after play starts', () => {
    expect(predictionWindowOpen(4, 0, 4)).toBe(true);
    expect(predictionWindowOpen(4, 1, 5)).toBe(true);
    expect(predictionWindowOpen(4, 1, 4)).toBe(false);
    expect(predictionWindowOpen(19, 1, 20)).toBe(false);
  });
});
