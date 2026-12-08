import { neon } from '@neondatabase/serverless';

export function getSql() {
  if (!process.env.DATABASE_URL) {
    throw new Error('Missing DATABASE_URL environment variable.');
  }
  return neon(process.env.DATABASE_URL);
}

export async function ensureLedgersTable() {
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS ledgers (
      ledger_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      group_name TEXT NOT NULL,
      members JSONB NOT NULL DEFAULT '[]'::jsonb,
      expenses JSONB NOT NULL DEFAULT '[]'::jsonb,
      settlements JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_ledgers_user_updated ON ledgers (user_id, updated_at DESC)
  `;
}
