CREATE TABLE IF NOT EXISTS memory_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (
    tier IN ('working', 'episodic', 'semantic', 'procedural', 'registry')
  ),
  record_key TEXT NOT NULL,
  text TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, tier, record_key)
);

CREATE INDEX IF NOT EXISTS idx_memory_records_tenant_tier
  ON memory_records (tenant_id, tier, updated_at DESC);
