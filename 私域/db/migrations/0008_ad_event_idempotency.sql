BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_ad_impressions_event
  ON ad_impressions(request_id, slot_id, campaign_id, creative_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ad_clicks_event
  ON ad_clicks(request_id, slot_id, campaign_id, creative_id, COALESCE(impression_id, 0));

COMMIT;
