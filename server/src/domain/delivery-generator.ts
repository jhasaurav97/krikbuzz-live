import type { DeliveryInput } from './cricket.js';

export interface DeliveryGenerator {
  next(): DeliveryInput;
}

/** Deterministic pseudo-random stream: reproducible in tests and independent of persistence. */
export class SeededDeliveryGenerator implements DeliveryGenerator {
  private seed: number;
  constructor(seed = 0x2f6e2b1) {
    this.seed = seed >>> 0;
  }
  next(): DeliveryInput {
    this.seed = (1664525 * this.seed + 1013904223) >>> 0;
    const value = this.seed % 100;
    if (value < 7) return { batterRuns: 0, extraRuns: 1, extraType: 'WIDE' };
    if (value < 10) return { batterRuns: 1, extraRuns: 1, extraType: 'NO_BALL' };
    if (value < 18) return { batterRuns: 0, wicket: true };
    return { batterRuns: [0, 1, 1, 2, 4, 0, 1][this.seed % 7] ?? 0 };
  }
}
