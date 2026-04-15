BEGIN;

CREATE TABLE IF NOT EXISTS ad_impressions (
  id BIGSERIAL PRIMARY KEY,
  request_id TEXT NOT NULL,
  slot_id BIGINT NOT NULL REFERENCES ad_slots(id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  creative_id BIGINT NOT NULL REFERENCES ad_creatives(id) ON DELETE CASCADE,
  context_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_estimated NUMERIC(12, 4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_clicks (
  id BIGSERIAL PRIMARY KEY,
  request_id TEXT NOT NULL,
  impression_id BIGINT REFERENCES ad_impressions(id) ON DELETE SET NULL,
  slot_id BIGINT NOT NULL REFERENCES ad_slots(id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  creative_id BIGINT NOT NULL REFERENCES ad_creatives(id) ON DELETE CASCADE,
  ip_hash TEXT,
  ua_hash TEXT,
  valid_flag BOOLEAN NOT NULL DEFAULT TRUE,
  cost_final NUMERIC(12, 4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ad_impressions_request_id ON ad_impressions(request_id);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_campaign_id ON ad_impressions(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ad_impressions_created_at ON ad_impressions(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ad_clicks_request_id ON ad_clicks(request_id);
CREATE INDEX IF NOT EXISTS idx_ad_clicks_impression_id ON ad_clicks(impression_id);
CREATE INDEX IF NOT EXISTS idx_ad_clicks_campaign_id ON ad_clicks(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ad_clicks_created_at ON ad_clicks(created_at DESC);

COMMIT;
