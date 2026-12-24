import { z } from 'zod';

// These are the public API values. Prisma maps them to typed enum members in the database.
export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;
export const predictionBucketSchema = z.enum(PREDICTION_BUCKETS);
export type PredictionBucketValue = z.infer<typeof predictionBucketSchema>;
