BEGIN;

ALTER TABLE ingestion_sources
  ADD COLUMN IF NOT EXISTS source_options_json JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
