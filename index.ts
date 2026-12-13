import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsPostgresqlDb?: ReturnType<typeof drizzle>;
};

const connectionString =
  process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/app_db';

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = globalForDb.__arenaNextJsPostgresqlDb ?? drizzle(pool);

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__arenaNextJsPostgresqlDb = db;
}
