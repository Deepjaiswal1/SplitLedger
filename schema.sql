CREATE TABLE IF NOT EXISTS ledgers (
  ledger_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  group_name TEXT NOT NULL,
  members JSONB NOT NULL DEFAULT '[]'::jsonb,
  expenses JSONB NOT NULL DEFAULT '[]'::jsonb,
  settlements JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledgers_user_updated ON ledgers (user_id, updated_at DESC);
