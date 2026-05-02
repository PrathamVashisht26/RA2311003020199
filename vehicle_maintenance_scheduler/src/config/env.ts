import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('3001'),
  API_PREFIX: z.string().default('/api/v1'),
  LOG_API_URL: z.string().url(),
  DEPOT_API_URL: z.string().url(),
  VEHICLE_API_URL: z.string().url(),
  API_BEARER_TOKEN: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid env:', parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
