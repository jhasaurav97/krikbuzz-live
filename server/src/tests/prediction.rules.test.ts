import { describe, expect, it } from 'vitest';
import { predictionPoints } from '../domain/prediction.js';

describe('prediction scoring contract', () => {
  it('awards exact and adjacent buckets only', () => {
    expect(predictionPoints('0-5', '0-5')).toBe(10);
    expect(predictionPoints('0-5', '6-10')).toBe(3);
    expect(predictionPoints('0-5', '11+')).toBe(0);
    expect(predictionPoints('11+', '6-10')).toBe(3);
  });
});
