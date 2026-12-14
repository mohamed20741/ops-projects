import { Pool } from 'pg';

let pool = null;

export function getPool() {
  if (!pool) {
    const cs = process.env.DATABASE_URL;
    if (!cs) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
      connectionString: cs,
      ssl: cs.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
      max: 3,
      idleTimeoutMillis: 10000,
    });
  }
  return pool;
}

export async function q(text, params) {
  const p = getPool();
  return p.query(text, params);
}
