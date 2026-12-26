import 'dotenv/config';

import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  DATABASE_URL: z.string().url().optional(),
  DATABASE_URL_UNPOOLED: z.string().url().optional(),
  JWT_SECRET: z.string().min(32).optional(),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),
  LLM_API_KEY: z.string().min(1).optional(),
  LLM_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().max(60000).default(8000),
});

export const environment = environmentSchema.parse(process.env);

export function getRequiredJwtSecret(): string {
  const secret = process.env.JWT_SECRET ?? environment.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters.');
  }

  return secret;
}

export function getRequiredDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL ?? environment.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be configured before using database-backed routes.');
  }

  return databaseUrl;
}
