import { z } from 'zod';

// These are the public API values. Prisma maps them to typed enum members in the database.
export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export const predictionBucketSchema = z.enum(PREDICTION_BUCKETS);
export type PredictionBucketValue = z.infer<typeof predictionBucketSchema>;

export function predictionPoints(
  predicted: PredictionBucketValue,
  actual: PredictionBucketValue,
): number {
  if (predicted === actual) return 10;
  const rank = (value: PredictionBucketValue) => PREDICTION_BUCKETS.indexOf(value);
  return Math.abs(rank(predicted) - rank(actual)) === 1 ? 3 : 0;
}

export function predictionWindowOpen(
  currentOver: number,
  currentOverBallCount: number,
  targetOver: number,
): boolean {
  return (
    (targetOver === currentOver && currentOverBallCount === 0) ||
    (targetOver === currentOver + 1 && currentOverBallCount > 0 && currentOver < 19)
  );
}
