BEGIN;

CREATE TABLE IF NOT EXISTS ad_slot_targets (
  id BIGSERIAL PRIMARY KEY,
  slot_id BIGINT NOT NULL REFERENCES ad_slots(id) ON DELETE CASCADE,
  campaign_id BIGINT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  priority INT NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (slot_id, campaign_id)
);

CREATE INDEX IF NOT EXISTS idx_ad_slot_targets_slot_id ON ad_slot_targets(slot_id);
CREATE INDEX IF NOT EXISTS idx_ad_slot_targets_campaign_id ON ad_slot_targets(campaign_id);
CREATE INDEX IF NOT EXISTS idx_ad_slot_targets_status ON ad_slot_targets(status);

COMMIT;
