import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';

const databaseUrl = process.env.DATABASE_URL;

export const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      max: 15,
      idleTimeoutMillis: 30_000,
    })
  : null;

export async function initDatabase(): Promise<boolean> {
  if (!pool) {
    console.warn('[Puzzle Emon] DATABASE_URL not set — running Co-op/static mode without Postgres');
    return false;
  }

  // Wait briefly for Postgres to accept connections during Docker startup
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 10; attempt++) {
    try {
      await pool.query('SELECT 1');
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      console.log(`[Puzzle Emon] Waiting for Postgres (attempt ${attempt}/10)...`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  if (lastErr) {
    throw lastErr;
  }

  const schemaCandidates = [
    path.resolve(process.cwd(), 'server/schema.sql'),
    path.resolve(process.cwd(), 'dist-server/schema.sql'),
  ];

  let schemaSql: string | null = null;
  for (const candidate of schemaCandidates) {
    try {
      schemaSql = await fs.readFile(candidate, 'utf8');
      break;
    } catch {
      // try next
    }
  }

  if (!schemaSql) {
    throw new Error('Could not locate server/schema.sql for database initialization');
  }

  await pool.query(schemaSql);
  console.log('[Puzzle Emon] PostgreSQL connected and schema verified');
  return true;
}

export async function checkDbHealth(): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
