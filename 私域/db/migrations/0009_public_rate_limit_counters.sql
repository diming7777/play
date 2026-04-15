CREATE TABLE IF NOT EXISTS public_rate_limit_counters (
  scope_key TEXT NOT NULL,
  client_key TEXT NOT NULL,
  window_start BIGINT NOT NULL,
  request_count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope_key, client_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_public_rate_limit_counters_window_start
  ON public_rate_limit_counters (window_start);
