CREATE TABLE IF NOT EXISTS source_batch_jobs (
  job_id UUID PRIMARY KEY,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'success', 'failed')),
  request_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_json JSONB,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_source_batch_jobs_status
  ON source_batch_jobs (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_source_batch_jobs_updated_at
  ON source_batch_jobs (updated_at DESC);
