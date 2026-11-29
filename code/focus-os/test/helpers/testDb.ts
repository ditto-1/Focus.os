
import 'dotenv/config';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../../src/db/schema.ts';

const connectionString = process.env.TEST_DATABASE_URL;

if (!connectionString) {
  throw new Error(
    'TEST_DATABASE_URL is missing. Add it to your .env file.'
  );
}

export const testPool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: true },
  max: 2,
  connectionTimeoutMillis: 15000,
});

export const testDb = drizzle(testPool, { schema });

export async function closeTestDb(): Promise<void> {
  await testPool.end();
}
