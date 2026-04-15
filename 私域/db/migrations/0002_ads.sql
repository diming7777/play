BEGIN;

CREATE TABLE IF NOT EXISTS ad_slots (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  page TEXT NOT NULL,
  position TEXT NOT NULL,
  pricing_model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  floor_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id BIGSERIAL PRIMARY KEY,
  merchant_id BIGINT REFERENCES merchants(id),
  name TEXT NOT NULL,
  objective TEXT NOT NULL DEFAULT 'traffic',
  pricing_model TEXT NOT NULL DEFAULT 'CPC',
  status TEXT NOT NULL DEFAULT 'draft',
  budget_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  budget_daily NUMERIC(12, 2) NOT NULL DEFAULT 0,
  bid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  spent NUMERIC(12, 2) NOT NULL DEFAULT 0,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_campaign_stats_daily (
  id BIGSERIAL PRIMARY KEY,
  campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  stat_date DATE NOT NULL,
  impressions INT NOT NULL DEFAULT 0,
  clicks INT NOT NULL DEFAULT 0,
  spend NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id, stat_date)
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_status ON ad_campaigns(status);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_updated_at ON ad_campaigns(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_merchant_id ON ad_campaigns(merchant_id);
CREATE INDEX IF NOT EXISTS idx_ad_stats_campaign_date ON ad_campaign_stats_daily(campaign_id, stat_date DESC);

COMMIT;
