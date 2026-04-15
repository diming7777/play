BEGIN;

CREATE TABLE IF NOT EXISTS ingestion_sources (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  website_domain TEXT NOT NULL UNIQUE,
  website_name TEXT,
  merchant_name TEXT,
  merchant_contact TEXT,
  source_type TEXT NOT NULL DEFAULT 'json_feed',
  feed_url TEXT NOT NULL,
  auth_headers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  pull_interval_minutes INT NOT NULL DEFAULT 60,
  last_pulled_at TIMESTAMPTZ,
  last_status TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_sources_status
  ON ingestion_sources(status, updated_at DESC);

COMMIT;
