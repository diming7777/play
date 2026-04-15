import { hasDatabaseConfig, query as dbQuery, withTransaction } from "./db.js";

const VALID_PRICING_MODELS = new Set(["CPC", "CPM"]);
const VALID_CAMPAIGN_ACTIONS = new Set(["start", "pause"]);
const VALID_CAMPAIGN_STATUSES = new Set(["draft", "active", "paused"]);
const VALID_SLOT_STATUSES = new Set(["active", "paused"]);
const VALID_CREATIVE_TYPES = new Set(["image", "video", "text"]);
const VALID_CREATIVE_AUDIT_STATUSES = new Set(["pending", "approved", "rejected"]);
const VALID_CREATIVE_STATUSES = new Set(["active", "paused"]);
const VALID_SLOT_TARGET_STATUSES = new Set(["active", "paused"]);
const CLICK_IP_WINDOW_SECONDS = Math.max(
  10,
  Math.min(3600, Number.parseInt(String(process.env.AD_CLICK_IP_WINDOW_SECONDS || "60"), 10) || 60)
);
const CLICK_IP_MAX = Math.max(
  0,
  Math.min(200, Number.parseInt(String(process.env.AD_CLICK_IP_MAX || "8"), 10) || 8)
);

const sampleStore = {
  nextCampaignId: 4,
  nextSlotId: 4,
  nextCreativeId: 4,
  nextSlotTargetId: 4,
  nextImpressionId: 1,
  nextClickId: 1,
  campaigns: [
    {
      id: 1,
      merchant_id: 1,
      merchant_name: "A Mobile",
      name: "iPhone 搜索置顶",
      objective: "traffic",
      pricing_model: "CPC",
      status: "active",
      budget_total: 3000,
      budget_daily: 300,
      bid: 2.5,
      spent: 920,
      impressions: 18400,
      clicks: 380,
      start_at: "2026-03-01T00:00:00.000Z",
      end_at: "2026-03-31T23:59:59.000Z",
      updated_at: "2026-03-01T10:00:00.000Z"
    },
    {
      id: 2,
      merchant_id: 2,
      merchant_name: "B Digital",
      name: "耳机品牌曝光",
      objective: "awareness",
      pricing_model: "CPM",
      status: "paused",
      budget_total: 5000,
      budget_daily: 500,
      bid: 38,
      spent: 1400,
      impressions: 68000,
      clicks: 420,
      start_at: "2026-03-01T00:00:00.000Z",
      end_at: "2026-03-31T23:59:59.000Z",
      updated_at: "2026-03-01T09:40:00.000Z"
    },
    {
      id: 3,
      merchant_id: 3,
      merchant_name: "C 3C Store",
      name: "新品引流测试",
      objective: "traffic",
      pricing_model: "CPC",
      status: "draft",
      budget_total: 2000,
      budget_daily: 200,
      bid: 1.8,
      spent: 0,
      impressions: 0,
      clicks: 0,
      start_at: "2026-03-05T00:00:00.000Z",
      end_at: "2026-03-20T23:59:59.000Z",
      updated_at: "2026-03-01T08:50:00.000Z"
    }
  ],
  slots: [
    {
      id: 1,
      code: "HOME_TOP_BANNER",
      page: "home",
      position: "top-banner",
      pricing_model: "CPM",
      status: "active",
      floor_price: 28,
      updated_at: "2026-03-01T09:30:00.000Z"
    },
    {
      id: 2,
      code: "SEARCH_NATIVE_1",
      page: "search",
      position: "result-1",
      pricing_model: "CPC",
      status: "active",
      floor_price: 1.6,
      updated_at: "2026-03-01T09:20:00.000Z"
    },
    {
      id: 3,
      code: "DETAIL_RELATED",
      page: "detail",
      position: "related",
      pricing_model: "CPC",
      status: "paused",
      floor_price: 1.2,
      updated_at: "2026-03-01T08:10:00.000Z"
    }
  ],
  creatives: [
    {
      id: 1,
      campaign_id: 1,
      campaign_name: "iPhone 搜索置顶",
      title: "iPhone 15 限时直降",
      type: "image",
      asset_url: "https://img.example.com/ad-iphone-1.jpg",
      landing_url: "https://shop-a.com/item/iphone15-128",
      audit_status: "approved",
      status: "active",
      updated_at: "2026-03-01T09:55:00.000Z"
    },
    {
      id: 2,
      campaign_id: 2,
      campaign_name: "耳机品牌曝光",
      title: "WH-1000XM5 主会场",
      type: "image",
      asset_url: "https://img.example.com/ad-xm5.jpg",
      landing_url: "https://shop-b.com/collections/headphones",
      audit_status: "approved",
      status: "active",
      updated_at: "2026-03-01T09:35:00.000Z"
    },
    {
      id: 3,
      campaign_id: 3,
      campaign_name: "新品引流测试",
      title: "新品 3C 预热",
      type: "text",
      asset_url: "https://img.example.com/ad-text-template.png",
      landing_url: "https://shop-c.com/new",
      audit_status: "pending",
      status: "paused",
      updated_at: "2026-03-01T08:55:00.000Z"
    }
  ],
  slotTargets: [
    {
      id: 1,
      slot_id: 1,
      slot_code: "HOME_TOP_BANNER",
      campaign_id: 2,
      campaign_name: "耳机品牌曝光",
      priority: 10,
      status: "active",
      updated_at: "2026-03-01T09:45:00.000Z"
    },
    {
      id: 2,
      slot_id: 2,
      slot_code: "SEARCH_NATIVE_1",
      campaign_id: 1,
      campaign_name: "iPhone 搜索置顶",
      priority: 5,
      status: "active",
      updated_at: "2026-03-01T09:50:00.000Z"
    },
    {
      id: 3,
      slot_id: 3,
      slot_code: "DETAIL_RELATED",
      campaign_id: 3,
      campaign_name: "新品引流测试",
      priority: 30,
      status: "paused",
      updated_at: "2026-03-01T08:40:00.000Z"
    }
  ],
  impressions: [],
  clicks: []
};

function mustText(value, label) {
  const text = String(value || "").trim();
  if (!text) {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
  return text;
}

function optionalText(value) {
  const text = String(value || "").trim();
  return text || null;
}

function nonNegativeNumber(value, label) {
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
  return num;
}

function integerRange(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, parsed));
}

function normalizePricingModel(value) {
  const text = String(value || "").trim().toUpperCase();
  if (!VALID_PRICING_MODELS.has(text)) {
    throw new Error("INVALID_PRICING_MODEL");
  }
  return text;
}

function normalizeCampaignAction(value) {
  const action = String(value || "").trim().toLowerCase();
  if (!VALID_CAMPAIGN_ACTIONS.has(action)) {
    throw new Error("INVALID_CAMPAIGN_ACTION");
  }
  return action;
}

function normalizeCampaignStatus(value, fallback = "draft") {
  const status = String(value || "").trim().toLowerCase();
  if (!status) {
    return fallback;
  }
  if (!VALID_CAMPAIGN_STATUSES.has(status)) {
    throw new Error("INVALID_CAMPAIGN_STATUS");
  }
  return status;
}

function normalizeSlotStatus(value, fallback = "active") {
  const status = String(value || "").trim().toLowerCase();
  if (!status) {
    return fallback;
  }
  if (!VALID_SLOT_STATUSES.has(status)) {
    throw new Error("INVALID_SLOT_STATUS");
  }
  return status;
}

function normalizeCreativeType(value) {
  const type = String(value || "").trim().toLowerCase();
  if (!VALID_CREATIVE_TYPES.has(type)) {
    throw new Error("INVALID_CREATIVE_TYPE");
  }
  return type;
}

function normalizeCreativeAuditStatus(value, fallback = "pending") {
  const status = String(value || "").trim().toLowerCase();
  if (!status) {
    return fallback;
  }
  if (!VALID_CREATIVE_AUDIT_STATUSES.has(status)) {
    throw new Error("INVALID_CREATIVE_AUDIT_STATUS");
  }
  return status;
}

function normalizeCreativeStatus(value, fallback = "active") {
  const status = String(value || "").trim().toLowerCase();
  if (!status) {
    return fallback;
  }
  if (!VALID_CREATIVE_STATUSES.has(status)) {
    throw new Error("INVALID_CREATIVE_STATUS");
  }
  return status;
}

function normalizeSlotTargetStatus(value, fallback = "active") {
  const status = String(value || "").trim().toLowerCase();
  if (!status) {
    return fallback;
  }
  if (!VALID_SLOT_TARGET_STATUSES.has(status)) {
    throw new Error("INVALID_SLOT_TARGET_STATUS");
  }
  return status;
}

function normalizeScope(scopeInput) {
  const merchantId = Number(scopeInput?.merchant_id);
  const merchantName = optionalText(scopeInput?.merchant_name);
  return {
    restricted: scopeInput?.restricted === true,
    merchant_id: Number.isNaN(merchantId) || merchantId <= 0 ? null : merchantId,
    merchant_name: merchantName
  };
}

function sameMerchantName(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function matchCampaignByScope(campaign, scopeInput) {
  const scope = normalizeScope(scopeInput);
  if (!scope.restricted) {
    return true;
  }

  if (scope.merchant_id !== null && Number(campaign?.merchant_id || 0) === scope.merchant_id) {
    return true;
  }

  if (scope.merchant_name && sameMerchantName(campaign?.merchant_name, scope.merchant_name)) {
    return true;
  }

  return false;
}

function applyCampaignScope(campaigns, scopeInput) {
  return campaigns.filter((campaign) => matchCampaignByScope(campaign, scopeInput));
}

function ensureMerchantScopeReady(scopeInput) {
  const scope = normalizeScope(scopeInput);
  if (!scope.restricted) {
    return scope;
  }

  if (scope.merchant_id === null && !scope.merchant_name) {
    throw new Error("MERCHANT_SCOPE_REQUIRED");
  }

  return scope;
}

function mapDbCampaign(row) {
  return {
    id: Number(row.id),
    merchant_id: row.merchant_id === null || row.merchant_id === undefined ? null : Number(row.merchant_id),
    merchant_name: row.merchant_name || "--",
    name: row.name,
    objective: row.objective,
    pricing_model: row.pricing_model,
    status: row.status,
    budget_total: Number(row.budget_total || 0),
    budget_daily: Number(row.budget_daily || 0),
    bid: Number(row.bid || 0),
    spent: Number(row.spent || 0),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    start_at: row.start_at,
    end_at: row.end_at,
    updated_at: row.updated_at
  };
}

function mapDbSlot(row) {
  return {
    id: Number(row.id),
    code: row.code,
    page: row.page,
    position: row.position,
    pricing_model: row.pricing_model,
    status: row.status,
    floor_price: Number(row.floor_price || 0),
    updated_at: row.updated_at
  };
}

function mapDbCreative(row) {
  return {
    id: Number(row.id),
    campaign_id: Number(row.campaign_id),
    merchant_id: row.merchant_id === null || row.merchant_id === undefined ? null : Number(row.merchant_id),
    merchant_name: row.merchant_name || "--",
    campaign_name: row.campaign_name || "--",
    title: row.title,
    type: row.type,
    asset_url: row.asset_url,
    landing_url: row.landing_url,
    audit_status: row.audit_status,
    status: row.status,
    updated_at: row.updated_at
  };
}

function mapDbSlotTarget(row) {
  return {
    id: Number(row.id),
    slot_id: Number(row.slot_id),
    slot_code: row.slot_code,
    campaign_id: Number(row.campaign_id),
    merchant_id: row.merchant_id === null || row.merchant_id === undefined ? null : Number(row.merchant_id),
    merchant_name: row.merchant_name || "--",
    campaign_name: row.campaign_name,
    priority: Number(row.priority || 100),
    status: row.status,
    updated_at: row.updated_at
  };
}

function tokenize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeServePayload(payload) {
  const slotCodeRaw = optionalText(payload?.slot_code);
  const page = optionalText(payload?.page);
  const position = optionalText(payload?.position);
  const query = optionalText(payload?.query) || "";
  const context = typeof payload?.context === "object" && payload?.context ? payload.context : {};

  if (!slotCodeRaw && !(page && position)) {
    throw new Error("INVALID_SLOT_QUERY");
  }

  return {
    slot_code: slotCodeRaw ? slotCodeRaw.toUpperCase() : null,
    page,
    position,
    query,
    context
  };
}

function normalizeTrackImpressionPayload(payload) {
  const requestId = mustText(payload?.request_id, "request_id");
  const slotId = Number(payload?.slot_id);
  const campaignId = Number(payload?.campaign_id);
  const creativeId = Number(payload?.creative_id);
  const costEstimated = nonNegativeNumber(payload?.cost_estimated ?? 0, "cost_estimated");
  const context =
    typeof payload?.context === "object" && payload?.context ? payload.context : {};

  if (Number.isNaN(slotId) || slotId <= 0) {
    throw new Error("INVALID_SLOT_ID");
  }
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  if (Number.isNaN(creativeId) || creativeId <= 0) {
    throw new Error("INVALID_CREATIVE_ID");
  }

  return {
    request_id: requestId,
    slot_id: slotId,
    campaign_id: campaignId,
    creative_id: creativeId,
    cost_estimated: costEstimated,
    context
  };
}

function normalizeTrackClickPayload(payload) {
  const requestId = mustText(payload?.request_id, "request_id");
  const impressionIdRaw = payload?.impression_id;
  const impressionId =
    impressionIdRaw === null || impressionIdRaw === undefined || impressionIdRaw === ""
      ? null
      : Number(impressionIdRaw);
  const slotId = Number(payload?.slot_id);
  const campaignId = Number(payload?.campaign_id);
  const creativeId = Number(payload?.creative_id);
  const costFinal = nonNegativeNumber(payload?.cost_final ?? 0, "cost_final");
  const ipHash = optionalText(payload?.ip_hash);
  const uaHash = optionalText(payload?.ua_hash);
  const validFlag = payload?.valid_flag === false ? false : true;

  if (impressionId !== null && (Number.isNaN(impressionId) || impressionId <= 0)) {
    throw new Error("INVALID_IMPRESSION_ID");
  }
  if (Number.isNaN(slotId) || slotId <= 0) {
    throw new Error("INVALID_SLOT_ID");
  }
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  if (Number.isNaN(creativeId) || creativeId <= 0) {
    throw new Error("INVALID_CREATIVE_ID");
  }

  return {
    request_id: requestId,
    impression_id: impressionId,
    slot_id: slotId,
    campaign_id: campaignId,
    creative_id: creativeId,
    ip_hash: ipHash,
    ua_hash: uaHash,
    valid_flag: validFlag,
    cost_final: costFinal
  };
}

function computeQualityScore(campaign) {
  const impressions = Number(campaign?.impressions || 0);
  const clicks = Number(campaign?.clicks || 0);
  const ctr = impressions > 0 ? clicks / impressions : 0;
  const ctrBoost = Math.min(0.35, ctr * 6);
  return Number((0.85 + ctrBoost).toFixed(4));
}

function computeRelevanceScore(query, creativeTitle, campaignName) {
  const qTokens = tokenize(query);
  if (!qTokens.length) {
    return 1;
  }

  const haystack = `${creativeTitle || ""} ${campaignName || ""}`.toLowerCase();
  let matched = 0;
  for (const token of qTokens) {
    if (haystack.includes(token)) {
      matched += 1;
    }
  }

  return Number((1 + matched / qTokens.length).toFixed(4));
}

function computePriorityWeight(priority) {
  const p = Number(priority || 100);
  return Number((1 + 1 / (1 + p / 12)).toFixed(4));
}

function buildEstimatedCost(pricingModel, bid) {
  const b = Number(bid || 0);
  if (pricingModel === "CPM") {
    return Number((b / 1000).toFixed(4));
  }
  return Number(b.toFixed(4));
}

function computeOverviewFromCampaigns(campaigns) {
  let budgetTotal = 0;
  let spentTotal = 0;
  let impressionsTotal = 0;
  let clicksTotal = 0;
  let activeCount = 0;
  let pausedCount = 0;
  let draftCount = 0;

  for (const campaign of campaigns) {
    budgetTotal += Number(campaign.budget_total || 0);
    spentTotal += Number(campaign.spent || 0);
    impressionsTotal += Number(campaign.impressions || 0);
    clicksTotal += Number(campaign.clicks || 0);

    if (campaign.status === "active") {
      activeCount += 1;
    } else if (campaign.status === "paused") {
      pausedCount += 1;
    } else if (campaign.status === "draft") {
      draftCount += 1;
    }
  }

  const ctr = impressionsTotal > 0 ? (clicksTotal / impressionsTotal) * 100 : 0;

  return {
    campaign_count: campaigns.length,
    active_count: activeCount,
    paused_count: pausedCount,
    draft_count: draftCount,
    budget_total: Number(budgetTotal.toFixed(2)),
    spent_total: Number(spentTotal.toFixed(2)),
    impressions_total: impressionsTotal,
    clicks_total: clicksTotal,
    ctr: Number(ctr.toFixed(2))
  };
}

function buildSampleTrends(days, campaignsInput) {
  const safeDays = integerRange(days, 3, 30, 7);
  const today = new Date();
  const campaigns = Array.isArray(campaignsInput) ? campaignsInput : sampleStore.campaigns;
  const totalImpressions = campaigns.reduce((sum, item) => sum + Number(item.impressions || 0), 0);
  const totalClicks = campaigns.reduce((sum, item) => sum + Number(item.clicks || 0), 0);
  const totalSpent = campaigns.reduce((sum, item) => sum + Number(item.spent || 0), 0);
  const baseImpressions = Math.max(120, Math.round(totalImpressions / 60));
  const baseClicks = Math.max(8, Math.round(totalClicks / 60));
  const baseSpend = Math.max(40, Math.round(totalSpent / 60));

  const points = [];
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setHours(0, 0, 0, 0);
    d.setDate(today.getDate() - i);
    const pattern = ((safeDays - i) % 4) - 1.5;
    const impressions = Math.max(0, baseImpressions + Math.round(pattern * 34));
    const clicks = Math.max(0, baseClicks + Math.round(pattern * 4));
    const spend = Math.max(0, baseSpend + Math.round(pattern * 10));
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;

    points.push({
      date: d.toISOString().slice(0, 10),
      impressions,
      clicks,
      spend: Number(spend.toFixed(2)),
      ctr: Number(ctr.toFixed(2))
    });
  }

  return points;
}

async function listCampaignsFromDb(scopeInput) {
  const scope = ensureMerchantScopeReady(scopeInput);
  const params = [];
  let whereSql = "";
  if (scope.restricted) {
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      whereSql = "WHERE c.merchant_id = $1";
    } else {
      params.push(scope.merchant_name);
      whereSql = "WHERE LOWER(COALESCE(m.name, '')) = LOWER($1)";
    }
  }

  const sql = `
    SELECT
      c.id,
      c.merchant_id,
      c.name,
      c.objective,
      c.pricing_model,
      c.status,
      c.budget_total::float8 AS budget_total,
      c.budget_daily::float8 AS budget_daily,
      c.bid::float8 AS bid,
      c.spent::float8 AS spent,
      c.impressions::int AS impressions,
      c.clicks::int AS clicks,
      c.start_at,
      c.end_at,
      c.updated_at,
      COALESCE(m.name, '--') AS merchant_name
    FROM ad_campaigns c
    LEFT JOIN merchants m ON m.id = c.merchant_id
    ${whereSql}
    ORDER BY c.updated_at DESC, c.id DESC
    LIMIT 200
  `;

  const result = await dbQuery(sql, params);
  return result.rows.map(mapDbCampaign);
}

async function listSlotsFromDb() {
  const result = await dbQuery(
    `
      SELECT
        id,
        code,
        page,
        position,
        pricing_model,
        status,
        floor_price::float8 AS floor_price,
        updated_at
      FROM ad_slots
      ORDER BY updated_at DESC, id DESC
      LIMIT 300
    `
  );
  return result.rows.map(mapDbSlot);
}

async function listCreativesFromDb(scopeInput) {
  const scope = ensureMerchantScopeReady(scopeInput);
  const params = [];
  let whereSql = "";
  if (scope.restricted) {
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      whereSql = "WHERE c.merchant_id = $1";
    } else {
      params.push(scope.merchant_name);
      whereSql = "WHERE LOWER(COALESCE(m.name, '')) = LOWER($1)";
    }
  }

  const result = await dbQuery(
    `
      SELECT
        cr.id,
        cr.campaign_id,
        c.merchant_id,
        COALESCE(m.name, '--') AS merchant_name,
        c.name AS campaign_name,
        cr.title,
        cr.type,
        cr.asset_url,
        cr.landing_url,
        cr.audit_status,
        cr.status,
        cr.updated_at
      FROM ad_creatives cr
      JOIN ad_campaigns c ON c.id = cr.campaign_id
      LEFT JOIN merchants m ON m.id = c.merchant_id
      ${whereSql}
      ORDER BY cr.updated_at DESC, cr.id DESC
      LIMIT 300
    `,
    params
  );
  return result.rows.map(mapDbCreative);
}

async function listSlotTargetsFromDb(scopeInput) {
  const scope = ensureMerchantScopeReady(scopeInput);
  const params = [];
  let whereSql = "";
  if (scope.restricted) {
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      whereSql = "WHERE c.merchant_id = $1";
    } else {
      params.push(scope.merchant_name);
      whereSql = "WHERE LOWER(COALESCE(m.name, '')) = LOWER($1)";
    }
  }

  const result = await dbQuery(
    `
      SELECT
        st.id,
        st.slot_id,
        s.code AS slot_code,
        st.campaign_id,
        c.merchant_id,
        COALESCE(m.name, '--') AS merchant_name,
        c.name AS campaign_name,
        st.priority,
        st.status,
        st.updated_at
      FROM ad_slot_targets st
      JOIN ad_slots s ON s.id = st.slot_id
      JOIN ad_campaigns c ON c.id = st.campaign_id
      LEFT JOIN merchants m ON m.id = c.merchant_id
      ${whereSql}
      ORDER BY st.updated_at DESC, st.id DESC
      LIMIT 500
    `,
    params
  );

  return result.rows.map(mapDbSlotTarget);
}

async function resolveServeSlotFromDb(servePayload) {
  if (servePayload.slot_code) {
    const result = await dbQuery(
      `
        SELECT
          id,
          code,
          page,
          position,
          pricing_model,
          status,
          floor_price::float8 AS floor_price
        FROM ad_slots
        WHERE code = $1
        LIMIT 1
      `,
      [servePayload.slot_code]
    );
    return result.rows[0] ? mapDbSlot(result.rows[0]) : null;
  }

  const result = await dbQuery(
    `
      SELECT
        id,
        code,
        page,
        position,
        pricing_model,
        status,
        floor_price::float8 AS floor_price
      FROM ad_slots
      WHERE page = $1
        AND position = $2
      LIMIT 1
    `,
    [servePayload.page, servePayload.position]
  );
  return result.rows[0] ? mapDbSlot(result.rows[0]) : null;
}

async function listServeCandidatesFromDb(slotId) {
  const result = await dbQuery(
    `
      SELECT
        st.id AS slot_target_id,
        st.priority,
        st.status AS slot_target_status,
        c.id AS campaign_id,
        c.name AS campaign_name,
        c.pricing_model AS campaign_pricing_model,
        c.status AS campaign_status,
        c.bid::float8 AS bid,
        c.budget_total::float8 AS budget_total,
        c.spent::float8 AS spent,
        c.impressions::int AS impressions,
        c.clicks::int AS clicks,
        cr.id AS creative_id,
        cr.title AS creative_title,
        cr.type AS creative_type,
        cr.asset_url,
        cr.landing_url,
        cr.audit_status,
        cr.status AS creative_status
      FROM ad_slot_targets st
      JOIN ad_campaigns c ON c.id = st.campaign_id
      JOIN ad_creatives cr ON cr.campaign_id = c.id
      WHERE st.slot_id = $1
        AND st.status = 'active'
        AND c.status = 'active'
        AND cr.status = 'active'
        AND cr.audit_status = 'approved'
        AND (c.budget_total <= 0 OR c.spent < c.budget_total)
    `,
    [slotId]
  );

  return result.rows.map((row) => ({
    slot_target_id: Number(row.slot_target_id),
    priority: Number(row.priority || 100),
    campaign_id: Number(row.campaign_id),
    campaign_name: row.campaign_name,
    campaign_pricing_model: row.campaign_pricing_model,
    bid: Number(row.bid || 0),
    budget_total: Number(row.budget_total || 0),
    spent: Number(row.spent || 0),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    creative_id: Number(row.creative_id),
    creative_title: row.creative_title,
    creative_type: row.creative_type,
    asset_url: row.asset_url,
    landing_url: row.landing_url
  }));
}

function resolveServeSlotFromSample(servePayload) {
  if (servePayload.slot_code) {
    return sampleStore.slots.find((slot) => slot.code === servePayload.slot_code) || null;
  }
  return (
    sampleStore.slots.find(
      (slot) => slot.page === servePayload.page && slot.position === servePayload.position
    ) || null
  );
}

function listServeCandidatesFromSample(slotId) {
  const targetRows = sampleStore.slotTargets.filter(
    (target) => target.slot_id === slotId && target.status === "active"
  );

  const candidates = [];
  for (const target of targetRows) {
    const campaign = sampleStore.campaigns.find(
      (item) => item.id === target.campaign_id && item.status === "active"
    );
    if (!campaign) {
      continue;
    }

    if (campaign.budget_total > 0 && campaign.spent >= campaign.budget_total) {
      continue;
    }

    const creatives = sampleStore.creatives.filter(
      (creative) =>
        creative.campaign_id === campaign.id &&
        creative.status === "active" &&
        creative.audit_status === "approved"
    );
    for (const creative of creatives) {
      candidates.push({
        slot_target_id: target.id,
        priority: Number(target.priority || 100),
        campaign_id: campaign.id,
        campaign_name: campaign.name,
        campaign_pricing_model: campaign.pricing_model,
        bid: Number(campaign.bid || 0),
        budget_total: Number(campaign.budget_total || 0),
        spent: Number(campaign.spent || 0),
        impressions: Number(campaign.impressions || 0),
        clicks: Number(campaign.clicks || 0),
        creative_id: creative.id,
        creative_title: creative.title,
        creative_type: creative.type,
        asset_url: creative.asset_url,
        landing_url: creative.landing_url
      });
    }
  }
  return candidates;
}

function rankServeCandidates(slot, candidates, queryText) {
  return candidates
    .map((candidate) => {
      const qualityScore = computeQualityScore(candidate);
      const relevanceScore = computeRelevanceScore(
        queryText,
        candidate.creative_title,
        candidate.campaign_name
      );
      const priorityWeight = computePriorityWeight(candidate.priority);
      const slotFloor = Number(slot.floor_price || 0);
      const bid = Number(candidate.bid || 0);

      if (bid < slotFloor) {
        return null;
      }

      const adRank = Number((bid * qualityScore * relevanceScore * priorityWeight).toFixed(6));
      return {
        ...candidate,
        quality_score: qualityScore,
        relevance_score: relevanceScore,
        priority_weight: priorityWeight,
        ad_rank: adRank,
        estimated_cost: buildEstimatedCost(candidate.campaign_pricing_model, bid)
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.ad_rank - a.ad_rank);
}

function buildServeResponse(dataSource, slot, rankedCandidates, requestId, queryText, context) {
  if (!slot) {
    return {
      data_source: dataSource,
      request_id: requestId,
      filled: false,
      reason: "slot_not_found",
      query: queryText,
      context,
      slot: null
    };
  }

  if (!rankedCandidates.length) {
    return {
      data_source: dataSource,
      request_id: requestId,
      filled: false,
      reason: "no_eligible_ad",
      query: queryText,
      context,
      slot: {
        id: Number(slot.id),
        code: slot.code,
        page: slot.page,
        position: slot.position,
        pricing_model: slot.pricing_model
      }
    };
  }

  const top = rankedCandidates[0];
  return {
    data_source: dataSource,
    request_id: requestId,
    filled: true,
    query: queryText,
    context,
    slot: {
      id: Number(slot.id),
      code: slot.code,
      page: slot.page,
      position: slot.position,
      pricing_model: slot.pricing_model
    },
    ad: {
      campaign_id: top.campaign_id,
      campaign_name: top.campaign_name,
      creative_id: top.creative_id,
      creative_title: top.creative_title,
      creative_type: top.creative_type,
      asset_url: top.asset_url,
      landing_url: top.landing_url,
      pricing_model: top.campaign_pricing_model,
      bid: Number(top.bid || 0),
      estimated_cost: top.estimated_cost,
      rank_score: top.ad_rank
    },
    candidates_count: rankedCandidates.length
  };
}

async function queryTrendRowsFromDb(days, scopeInput) {
  const safeDays = integerRange(days, 3, 30, 7);
  const scope = ensureMerchantScopeReady(scopeInput);
  const params = [safeDays];

  let merchantFilter = "";
  if (scope.restricted) {
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      merchantFilter = ` AND c.merchant_id = $${params.length}`;
    } else {
      params.push(scope.merchant_name);
      merchantFilter = ` AND LOWER(COALESCE(m.name, '')) = LOWER($${params.length})`;
    }
  }

  const result = await dbQuery(
    `
      WITH ds AS (
        SELECT generate_series(
          CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day',
          CURRENT_DATE,
          INTERVAL '1 day'
        )::date AS d
      ),
      agg AS (
        SELECT
          stats.stat_date::date AS d,
          SUM(stats.impressions)::int AS impressions,
          SUM(stats.clicks)::int AS clicks,
          SUM(stats.spend)::float8 AS spend
        FROM ad_campaign_stats_daily stats
        JOIN ad_campaigns c ON c.id = stats.campaign_id
        LEFT JOIN merchants m ON m.id = c.merchant_id
        WHERE stats.stat_date >= CURRENT_DATE - ($1::int - 1)
        ${merchantFilter}
        GROUP BY stats.stat_date::date
      )
      SELECT
        ds.d::text AS date,
        COALESCE(agg.impressions, 0)::int AS impressions,
        COALESCE(agg.clicks, 0)::int AS clicks,
        COALESCE(agg.spend, 0)::float8 AS spend
      FROM ds
      LEFT JOIN agg ON agg.d = ds.d
      ORDER BY ds.d ASC
    `,
    params
  );

  return result.rows.map((row) => {
    const impressions = Number(row.impressions || 0);
    const clicks = Number(row.clicks || 0);
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
    return {
      date: row.date,
      impressions,
      clicks,
      spend: Number(Number(row.spend || 0).toFixed(2)),
      ctr: Number(ctr.toFixed(2))
    };
  });
}

async function findOrCreateMerchantId(client, payload) {
  if (
    payload.merchant_id !== undefined &&
    payload.merchant_id !== null &&
    payload.merchant_id !== ""
  ) {
    const merchantId = Number(payload.merchant_id);
    if (Number.isNaN(merchantId) || merchantId <= 0) {
      throw new Error("INVALID_MERCHANT_ID");
    }
    const existing = await client.query("SELECT id FROM merchants WHERE id = $1 LIMIT 1", [
      merchantId
    ]);
    if (existing.rows.length === 0) {
      throw new Error("INVALID_MERCHANT_ID");
    }
    return merchantId;
  }

  const merchantName = optionalText(payload.merchant_name);
  if (!merchantName) {
    return null;
  }

  const existing = await client.query("SELECT id FROM merchants WHERE name = $1 LIMIT 1", [
    merchantName
  ]);
  if (existing.rows.length > 0) {
    return Number(existing.rows[0].id);
  }

  const inserted = await client.query(
    `
      INSERT INTO merchants(name, status)
      VALUES($1, 'active')
      RETURNING id
    `,
    [merchantName]
  );
  return Number(inserted.rows[0].id);
}

async function findScopedMerchantId(client, payload, scopeInput) {
  const scope = ensureMerchantScopeReady(scopeInput);
  if (!scope.restricted) {
    return findOrCreateMerchantId(client, payload);
  }

  const payloadMerchantIdRaw = payload?.merchant_id;
  if (
    payloadMerchantIdRaw !== undefined &&
    payloadMerchantIdRaw !== null &&
    String(payloadMerchantIdRaw) !== ""
  ) {
    const payloadMerchantId = Number(payloadMerchantIdRaw);
    if (Number.isNaN(payloadMerchantId) || payloadMerchantId <= 0) {
      throw new Error("INVALID_MERCHANT_ID");
    }
    if (scope.merchant_id !== null && payloadMerchantId !== scope.merchant_id) {
      throw new Error("PERMISSION_DENIED");
    }
  }

  const payloadMerchantName = optionalText(payload?.merchant_name);
  if (scope.merchant_name && payloadMerchantName && !sameMerchantName(scope.merchant_name, payloadMerchantName)) {
    throw new Error("PERMISSION_DENIED");
  }

  if (scope.merchant_id !== null) {
    const existing = await client.query(
      "SELECT id, name FROM merchants WHERE id = $1 LIMIT 1",
      [scope.merchant_id]
    );
    if (existing.rows.length > 0) {
      return Number(existing.rows[0].id);
    }

    const newName = scope.merchant_name || payloadMerchantName;
    if (!newName) {
      throw new Error("MERCHANT_SCOPE_REQUIRED");
    }

    const inserted = await client.query(
      `
        INSERT INTO merchants(id, name, status)
        VALUES($1, $2, 'active')
        RETURNING id
      `,
      [scope.merchant_id, newName]
    );
    return Number(inserted.rows[0].id);
  }

  if (!scope.merchant_name) {
    throw new Error("MERCHANT_SCOPE_REQUIRED");
  }

  const existing = await client.query("SELECT id FROM merchants WHERE name = $1 LIMIT 1", [
    scope.merchant_name
  ]);
  if (existing.rows.length > 0) {
    return Number(existing.rows[0].id);
  }

  const inserted = await client.query(
    `
      INSERT INTO merchants(name, status)
      VALUES($1, 'active')
      RETURNING id
    `,
    [scope.merchant_name]
  );
  return Number(inserted.rows[0].id);
}

async function createCampaignInDb(payload, scopeInput) {
  const name = mustText(payload.name, "campaign_name");
  const objective = optionalText(payload.objective) || "traffic";
  const pricingModel = normalizePricingModel(payload.pricing_model || "CPC");
  const budgetTotal = nonNegativeNumber(payload.budget_total ?? 0, "budget_total");
  const budgetDaily = nonNegativeNumber(payload.budget_daily ?? 0, "budget_daily");
  const bid = nonNegativeNumber(payload.bid ?? 0, "bid");
  const startAt = optionalText(payload.start_at);
  const endAt = optionalText(payload.end_at);
  const normalizedStatus = normalizeCampaignStatus(payload.status, "draft");

  return withTransaction(async (client) => {
    const merchantId = await findScopedMerchantId(client, payload, scopeInput);
    const inserted = await client.query(
      `
        INSERT INTO ad_campaigns(
          merchant_id,
          name,
          objective,
          pricing_model,
          status,
          budget_total,
          budget_daily,
          bid,
          start_at,
          end_at,
          updated_at
        )
        VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::timestamptz, NOW())
        RETURNING id
      `,
      [
        merchantId,
        name,
        objective,
        pricingModel,
        normalizedStatus,
        budgetTotal,
        budgetDaily,
        bid,
        startAt,
        endAt
      ]
    );

    const campaignId = Number(inserted.rows[0].id);
    const listed = await client.query(
      `
        SELECT
          c.id,
          c.merchant_id,
          c.name,
          c.objective,
          c.pricing_model,
          c.status,
          c.budget_total::float8 AS budget_total,
          c.budget_daily::float8 AS budget_daily,
          c.bid::float8 AS bid,
          c.spent::float8 AS spent,
          c.impressions::int AS impressions,
          c.clicks::int AS clicks,
          c.start_at,
          c.end_at,
          c.updated_at,
          COALESCE(m.name, '--') AS merchant_name
        FROM ad_campaigns c
        LEFT JOIN merchants m ON m.id = c.merchant_id
        WHERE c.id = $1
      `,
      [campaignId]
    );

    return mapDbCampaign(listed.rows[0]);
  });
}

async function changeCampaignStatusInDb(campaignId, action, scopeInput) {
  const status = action === "start" ? "active" : "paused";
  const scope = ensureMerchantScopeReady(scopeInput);
  const params = [campaignId, status];

  let scopeSql = "";
  if (scope.restricted) {
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      scopeSql = ` AND merchant_id = $${params.length}`;
    } else {
      params.push(scope.merchant_name);
      scopeSql = ` AND merchant_id IN (SELECT id FROM merchants WHERE LOWER(name) = LOWER($${params.length}))`;
    }
  }

  const result = await dbQuery(
    `
      UPDATE ad_campaigns
      SET status = $2,
          updated_at = NOW()
      WHERE id = $1
      ${scopeSql}
      RETURNING id
    `,
    params
  );

  if (result.rows.length === 0) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }
}

async function createSlotInDb(payload) {
  const code = mustText(payload.code, "slot_code").toUpperCase();
  const page = mustText(payload.page, "slot_page");
  const position = mustText(payload.position, "slot_position");
  const pricingModel = normalizePricingModel(payload.pricing_model || "CPC");
  const status = normalizeSlotStatus(payload.status, "active");
  const floorPrice = nonNegativeNumber(payload.floor_price ?? 0, "floor_price");

  try {
    const result = await dbQuery(
      `
        INSERT INTO ad_slots(code, page, position, pricing_model, status, floor_price, updated_at)
        VALUES($1, $2, $3, $4, $5, $6, NOW())
        RETURNING id, code, page, position, pricing_model, status, floor_price::float8 AS floor_price, updated_at
      `,
      [code, page, position, pricingModel, status, floorPrice]
    );
    return mapDbSlot(result.rows[0]);
  } catch (error) {
    if (error && error.code === "23505") {
      throw new Error("AD_SLOT_CODE_EXISTS");
    }
    throw error;
  }
}

async function createCreativeInDb(payload, scopeInput) {
  const campaignId = Number(payload.campaign_id);
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  const title = mustText(payload.title, "creative_title");
  const type = normalizeCreativeType(payload.type);
  const assetUrl = mustText(payload.asset_url, "asset_url");
  const landingUrl = mustText(payload.landing_url, "landing_url");
  const auditStatus = normalizeCreativeAuditStatus(payload.audit_status, "pending");
  const status = normalizeCreativeStatus(payload.status, "active");
  const scope = ensureMerchantScopeReady(scopeInput);

  return withTransaction(async (client) => {
    const campaign = await client.query(
      `
        SELECT
          c.id,
          c.name,
          c.merchant_id,
          COALESCE(m.name, '--') AS merchant_name
        FROM ad_campaigns c
        LEFT JOIN merchants m ON m.id = c.merchant_id
        WHERE c.id = $1
        LIMIT 1
      `,
      [campaignId]
    );
    if (campaign.rows.length === 0) {
      throw new Error("CAMPAIGN_NOT_FOUND");
    }
    if (!matchCampaignByScope(campaign.rows[0], scope)) {
      throw new Error("PERMISSION_DENIED");
    }

    const inserted = await client.query(
      `
        INSERT INTO ad_creatives(
          campaign_id,
          title,
          type,
          asset_url,
          landing_url,
          audit_status,
          status,
          updated_at
        )
        VALUES($1, $2, $3, $4, $5, $6, $7, NOW())
        RETURNING id
      `,
      [campaignId, title, type, assetUrl, landingUrl, auditStatus, status]
    );

    const creativeId = Number(inserted.rows[0].id);
    const listed = await client.query(
      `
        SELECT
          cr.id,
          cr.campaign_id,
          c.merchant_id,
          COALESCE(m.name, '--') AS merchant_name,
          c.name AS campaign_name,
          cr.title,
          cr.type,
          cr.asset_url,
          cr.landing_url,
          cr.audit_status,
          cr.status,
          cr.updated_at
        FROM ad_creatives cr
        JOIN ad_campaigns c ON c.id = cr.campaign_id
        LEFT JOIN merchants m ON m.id = c.merchant_id
        WHERE cr.id = $1
      `,
      [creativeId]
    );

    return mapDbCreative(listed.rows[0]);
  });
}

async function createSlotTargetInDb(payload, scopeInput) {
  const slotId = Number(payload.slot_id);
  if (Number.isNaN(slotId) || slotId <= 0) {
    throw new Error("INVALID_SLOT_ID");
  }
  const campaignId = Number(payload.campaign_id);
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  const priority = integerRange(payload.priority, 1, 1000, 100);
  const status = normalizeSlotTargetStatus(payload.status, "active");
  const scope = ensureMerchantScopeReady(scopeInput);

  if (scope.restricted) {
    const params = [campaignId];
    let scopeSql = "";
    if (scope.merchant_id !== null) {
      params.push(scope.merchant_id);
      scopeSql = ` AND c.merchant_id = $${params.length}`;
    } else {
      params.push(scope.merchant_name);
      scopeSql = ` AND c.merchant_id IN (SELECT id FROM merchants WHERE LOWER(name) = LOWER($${params.length}))`;
    }

    const campaignResult = await dbQuery(
      `
        SELECT c.id
        FROM ad_campaigns c
        WHERE c.id = $1
        ${scopeSql}
        LIMIT 1
      `,
      params
    );
    if (campaignResult.rows.length === 0) {
      throw new Error("PERMISSION_DENIED");
    }
  }

  try {
    const inserted = await dbQuery(
      `
        INSERT INTO ad_slot_targets(slot_id, campaign_id, priority, status, updated_at)
        VALUES($1, $2, $3, $4, NOW())
        RETURNING id
      `,
      [slotId, campaignId, priority, status]
    );

    const targetId = Number(inserted.rows[0].id);
    const listed = await dbQuery(
      `
        SELECT
          st.id,
          st.slot_id,
          s.code AS slot_code,
          st.campaign_id,
          c.merchant_id,
          COALESCE(m.name, '--') AS merchant_name,
          c.name AS campaign_name,
          st.priority,
          st.status,
          st.updated_at
        FROM ad_slot_targets st
        JOIN ad_slots s ON s.id = st.slot_id
        JOIN ad_campaigns c ON c.id = st.campaign_id
        LEFT JOIN merchants m ON m.id = c.merchant_id
        WHERE st.id = $1
      `,
      [targetId]
    );
    return mapDbSlotTarget(listed.rows[0]);
  } catch (error) {
    if (error && error.code === "23505") {
      throw new Error("AD_SLOT_TARGET_EXISTS");
    }
    if (error && error.code === "23503") {
      throw new Error("INVALID_SLOT_OR_CAMPAIGN");
    }
    throw error;
  }
}

async function updateCreativeAuditInDb(creativeIdInput, auditStatusInput) {
  const creativeId = Number(creativeIdInput);
  if (Number.isNaN(creativeId) || creativeId <= 0) {
    throw new Error("INVALID_CREATIVE_ID");
  }

  const auditStatus = normalizeCreativeAuditStatus(auditStatusInput);
  const result = await dbQuery(
    `
      UPDATE ad_creatives
      SET audit_status = $2,
          updated_at = NOW()
      WHERE id = $1
      RETURNING id, campaign_id
    `,
    [creativeId, auditStatus]
  );

  if (result.rows.length === 0) {
    throw new Error("CREATIVE_NOT_FOUND");
  }

  const listed = await dbQuery(
    `
      SELECT
        cr.id,
        cr.campaign_id,
        c.name AS campaign_name,
        cr.title,
        cr.type,
        cr.asset_url,
        cr.landing_url,
        cr.audit_status,
        cr.status,
        cr.updated_at
      FROM ad_creatives cr
      JOIN ad_campaigns c ON c.id = cr.campaign_id
      WHERE cr.id = $1
    `,
    [creativeId]
  );

  return mapDbCreative(listed.rows[0]);
}

async function incrementCampaignStatsInDb(campaignId, increments) {
  const impInc = Number(increments.impressions || 0);
  const clickInc = Number(increments.clicks || 0);
  const spendInc = Number(increments.spend || 0);

  await dbQuery(
    `
      UPDATE ad_campaigns
      SET impressions = impressions + $2::int,
          clicks = clicks + $3::int,
          spent = spent + $4::numeric,
          updated_at = NOW()
      WHERE id = $1
    `,
    [campaignId, impInc, clickInc, spendInc]
  );

  await dbQuery(
    `
      INSERT INTO ad_campaign_stats_daily(campaign_id, stat_date, impressions, clicks, spend)
      VALUES($1, CURRENT_DATE, $2::int, $3::int, $4::numeric)
      ON CONFLICT (campaign_id, stat_date)
      DO UPDATE SET
        impressions = ad_campaign_stats_daily.impressions + EXCLUDED.impressions,
        clicks = ad_campaign_stats_daily.clicks + EXCLUDED.clicks,
        spend = ad_campaign_stats_daily.spend + EXCLUDED.spend
    `,
    [campaignId, impInc, clickInc, spendInc]
  );
}

async function findExistingImpressionInDb(normalized) {
  const result = await dbQuery(
    `
      SELECT id, request_id, cost_estimated::float8 AS cost_estimated, created_at
      FROM ad_impressions
      WHERE request_id = $1
        AND slot_id = $2
        AND campaign_id = $3
        AND creative_id = $4
      ORDER BY id DESC
      LIMIT 1
    `,
    [normalized.request_id, normalized.slot_id, normalized.campaign_id, normalized.creative_id]
  );
  if (result.rows.length === 0) {
    return null;
  }

  return {
    impression_id: Number(result.rows[0].id),
    request_id: result.rows[0].request_id,
    cost_estimated: Number(result.rows[0].cost_estimated || 0),
    created_at: result.rows[0].created_at,
    deduplicated: true
  };
}

async function findExistingClickInDb(normalized) {
  const result = await dbQuery(
    `
      SELECT id, request_id, cost_final::float8 AS cost_final, valid_flag, created_at
      FROM ad_clicks
      WHERE request_id = $1
        AND slot_id = $2
        AND campaign_id = $3
        AND creative_id = $4
        AND (
          ($5::bigint IS NULL AND impression_id IS NULL) OR
          impression_id = $5
        )
      ORDER BY id DESC
      LIMIT 1
    `,
    [
      normalized.request_id,
      normalized.slot_id,
      normalized.campaign_id,
      normalized.creative_id,
      normalized.impression_id
    ]
  );
  if (result.rows.length === 0) {
    return null;
  }

  return {
    click_id: Number(result.rows[0].id),
    request_id: result.rows[0].request_id,
    cost_final: Number(result.rows[0].cost_final || 0),
    valid_flag: result.rows[0].valid_flag === true,
    created_at: result.rows[0].created_at,
    deduplicated: true
  };
}

async function loadImpressionForClickInDb(impressionId) {
  if (impressionId === null || impressionId === undefined) {
    return null;
  }

  const result = await dbQuery(
    `
      SELECT
        id,
        request_id,
        slot_id,
        campaign_id,
        creative_id
      FROM ad_impressions
      WHERE id = $1
      LIMIT 1
    `,
    [impressionId]
  );
  if (result.rows.length === 0) {
    return null;
  }

  return {
    id: Number(result.rows[0].id),
    request_id: result.rows[0].request_id,
    slot_id: Number(result.rows[0].slot_id),
    campaign_id: Number(result.rows[0].campaign_id),
    creative_id: Number(result.rows[0].creative_id)
  };
}

function evaluateClickValidity(normalized, impression) {
  if (!impression) {
    return {
      valid: false,
      reason: "IMPRESSION_NOT_FOUND"
    };
  }

  const matched =
    impression.id === normalized.impression_id &&
    impression.request_id === normalized.request_id &&
    impression.slot_id === normalized.slot_id &&
    impression.campaign_id === normalized.campaign_id &&
    impression.creative_id === normalized.creative_id;

  return {
    valid: matched && normalized.valid_flag === true,
    reason: matched ? null : "IMPRESSION_MISMATCH"
  };
}

async function isClickRateExceededInDb(normalized) {
  if (CLICK_IP_MAX <= 0) {
    return false;
  }
  if (!normalized.ip_hash) {
    return false;
  }

  const result = await dbQuery(
    `
      SELECT COUNT(*)::int AS click_count
      FROM ad_clicks
      WHERE ip_hash = $1
        AND valid_flag = TRUE
        AND created_at >= NOW() - ($2::int * INTERVAL '1 second')
    `,
    [normalized.ip_hash, CLICK_IP_WINDOW_SECONDS]
  );

  const clickCount = Number(result.rows[0]?.click_count || 0);
  return clickCount >= CLICK_IP_MAX;
}

async function trackImpressionInDb(payload) {
  const normalized = normalizeTrackImpressionPayload(payload);
  const existing = await findExistingImpressionInDb(normalized);
  if (existing) {
    return existing;
  }

  const campaignResult = await dbQuery(
    `
      SELECT pricing_model, bid::float8 AS bid
      FROM ad_campaigns
      WHERE id = $1
      LIMIT 1
    `,
    [normalized.campaign_id]
  );
  if (campaignResult.rows.length === 0) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }

  const pricingModel = campaignResult.rows[0].pricing_model;
  const bid = Number(campaignResult.rows[0].bid || 0);
  const effectiveCost =
    normalized.cost_estimated > 0
      ? normalized.cost_estimated
      : pricingModel === "CPM"
        ? buildEstimatedCost("CPM", bid)
        : 0;

  let inserted;
  try {
    inserted = await dbQuery(
      `
        INSERT INTO ad_impressions(
          request_id,
          slot_id,
          campaign_id,
          creative_id,
          context_json,
          cost_estimated
        )
        VALUES($1, $2, $3, $4, $5::jsonb, $6)
        RETURNING id, created_at
      `,
      [
        normalized.request_id,
        normalized.slot_id,
        normalized.campaign_id,
        normalized.creative_id,
        JSON.stringify(normalized.context || {}),
        effectiveCost
      ]
    );
  } catch (error) {
    if (error?.code === "23505") {
      const duplicated = await findExistingImpressionInDb(normalized);
      if (duplicated) {
        return duplicated;
      }
    }
    throw error;
  }

  await incrementCampaignStatsInDb(normalized.campaign_id, {
    impressions: 1,
    clicks: 0,
    spend: effectiveCost
  });

  return {
    impression_id: Number(inserted.rows[0].id),
    request_id: normalized.request_id,
    cost_estimated: Number(effectiveCost.toFixed(4)),
    created_at: inserted.rows[0].created_at,
    deduplicated: false
  };
}

async function trackClickInDb(payload) {
  const normalized = normalizeTrackClickPayload(payload);
  const existing = await findExistingClickInDb(normalized);
  if (existing) {
    return existing;
  }

  const linkedImpression = await loadImpressionForClickInDb(normalized.impression_id);
  const evaluated = evaluateClickValidity(normalized, linkedImpression);
  const rateExceeded = await isClickRateExceededInDb(normalized);
  const invalidReason = rateExceeded ? "IP_CLICK_RATE_EXCEEDED" : evaluated.reason;
  const finalValidFlag = evaluated.valid && !rateExceeded;

  const campaignResult = await dbQuery(
    `
      SELECT pricing_model, bid::float8 AS bid
      FROM ad_campaigns
      WHERE id = $1
      LIMIT 1
    `,
    [normalized.campaign_id]
  );
  if (campaignResult.rows.length === 0) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }

  const pricingModel = campaignResult.rows[0].pricing_model;
  const bid = Number(campaignResult.rows[0].bid || 0);
  const effectiveCost =
    normalized.cost_final > 0
      ? normalized.cost_final
      : pricingModel === "CPC"
        ? buildEstimatedCost("CPC", bid)
        : 0;
  const billableCost = finalValidFlag ? effectiveCost : 0;

  let inserted;
  try {
    inserted = await dbQuery(
      `
        INSERT INTO ad_clicks(
          request_id,
          impression_id,
          slot_id,
          campaign_id,
          creative_id,
          ip_hash,
          ua_hash,
          valid_flag,
          cost_final
        )
        VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, created_at
      `,
      [
        normalized.request_id,
        normalized.impression_id,
        normalized.slot_id,
        normalized.campaign_id,
        normalized.creative_id,
        normalized.ip_hash,
        normalized.ua_hash,
        finalValidFlag,
        billableCost
      ]
    );
  } catch (error) {
    if (error?.code === "23505") {
      const duplicated = await findExistingClickInDb(normalized);
      if (duplicated) {
        return duplicated;
      }
    }
    throw error;
  }

  if (finalValidFlag) {
    await incrementCampaignStatsInDb(normalized.campaign_id, {
      impressions: 0,
      clicks: 1,
      spend: billableCost
    });
  }

  return {
    click_id: Number(inserted.rows[0].id),
    request_id: normalized.request_id,
    cost_final: Number(billableCost.toFixed(4)),
    valid_flag: finalValidFlag,
    invalid_reason: invalidReason,
    created_at: inserted.rows[0].created_at,
    deduplicated: false
  };
}

function listCampaignsFromSample(scopeInput) {
  return applyCampaignScope([...sampleStore.campaigns], scopeInput).sort((a, b) =>
    String(b.updated_at).localeCompare(String(a.updated_at))
  );
}

function listSlotsFromSample() {
  return [...sampleStore.slots].sort((a, b) =>
    String(b.updated_at).localeCompare(String(a.updated_at))
  );
}

function listCreativesFromSample(scopeInput) {
  const allowedCampaignIds = new Set(
    applyCampaignScope(sampleStore.campaigns, scopeInput).map((campaign) => campaign.id)
  );
  return sampleStore.creatives
    .filter((creative) => allowedCampaignIds.has(creative.campaign_id))
    .map((creative) => {
      const campaign = sampleStore.campaigns.find((item) => item.id === creative.campaign_id);
      return {
        ...creative,
        merchant_id: campaign?.merchant_id ?? null,
        merchant_name: campaign?.merchant_name || "--"
      };
    })
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

function listSlotTargetsFromSample(scopeInput) {
  const allowedCampaignIds = new Set(
    applyCampaignScope(sampleStore.campaigns, scopeInput).map((campaign) => campaign.id)
  );
  return sampleStore.slotTargets
    .filter((target) => allowedCampaignIds.has(target.campaign_id))
    .map((target) => {
      const campaign = sampleStore.campaigns.find((item) => item.id === target.campaign_id);
      return {
        ...target,
        merchant_id: campaign?.merchant_id ?? null,
        merchant_name: campaign?.merchant_name || "--"
      };
    })
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

function createCampaignInSample(payload, scopeInput) {
  const name = mustText(payload.name, "campaign_name");
  const objective = optionalText(payload.objective) || "traffic";
  const pricingModel = normalizePricingModel(payload.pricing_model || "CPC");
  const budgetTotal = nonNegativeNumber(payload.budget_total ?? 0, "budget_total");
  const budgetDaily = nonNegativeNumber(payload.budget_daily ?? 0, "budget_daily");
  const bid = nonNegativeNumber(payload.bid ?? 0, "bid");
  const status = normalizeCampaignStatus(payload.status, "draft");
  const scope = ensureMerchantScopeReady(scopeInput);

  const payloadMerchantName = optionalText(payload.merchant_name);
  const payloadMerchantIdRaw = payload.merchant_id;
  const payloadMerchantId =
    payloadMerchantIdRaw === undefined || payloadMerchantIdRaw === null || payloadMerchantIdRaw === ""
      ? null
      : Number(payloadMerchantIdRaw);
  if (payloadMerchantId !== null && (Number.isNaN(payloadMerchantId) || payloadMerchantId <= 0)) {
    throw new Error("INVALID_MERCHANT_ID");
  }

  if (scope.restricted) {
    if (scope.merchant_id !== null && payloadMerchantId !== null && payloadMerchantId !== scope.merchant_id) {
      throw new Error("PERMISSION_DENIED");
    }
    if (scope.merchant_name && payloadMerchantName && !sameMerchantName(scope.merchant_name, payloadMerchantName)) {
      throw new Error("PERMISSION_DENIED");
    }
  }

  const merchantId = scope.restricted ? scope.merchant_id : payloadMerchantId;
  const merchantName = scope.restricted
    ? scope.merchant_name || payloadMerchantName || "--"
    : payloadMerchantName || "--";

  const campaign = {
    id: sampleStore.nextCampaignId,
    merchant_id: merchantId,
    merchant_name: merchantName,
    name,
    objective,
    pricing_model: pricingModel,
    status,
    budget_total: Number(budgetTotal.toFixed(2)),
    budget_daily: Number(budgetDaily.toFixed(2)),
    bid: Number(bid.toFixed(2)),
    spent: 0,
    impressions: 0,
    clicks: 0,
    start_at: optionalText(payload.start_at),
    end_at: optionalText(payload.end_at),
    updated_at: new Date().toISOString()
  };

  sampleStore.nextCampaignId += 1;
  sampleStore.campaigns.push(campaign);
  return campaign;
}

function changeCampaignStatusInSample(campaignId, action, scopeInput) {
  const scope = ensureMerchantScopeReady(scopeInput);
  const campaign = sampleStore.campaigns.find((item) => item.id === campaignId);
  if (!campaign) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }
  if (!matchCampaignByScope(campaign, scope)) {
    throw new Error("PERMISSION_DENIED");
  }

  campaign.status = action === "start" ? "active" : "paused";
  campaign.updated_at = new Date().toISOString();
}

function createSlotInSample(payload) {
  const code = mustText(payload.code, "slot_code").toUpperCase();
  const page = mustText(payload.page, "slot_page");
  const position = mustText(payload.position, "slot_position");
  const pricingModel = normalizePricingModel(payload.pricing_model || "CPC");
  const status = normalizeSlotStatus(payload.status, "active");
  const floorPrice = nonNegativeNumber(payload.floor_price ?? 0, "floor_price");

  const exists = sampleStore.slots.some((slot) => slot.code === code);
  if (exists) {
    throw new Error("AD_SLOT_CODE_EXISTS");
  }

  const slot = {
    id: sampleStore.nextSlotId,
    code,
    page,
    position,
    pricing_model: pricingModel,
    status,
    floor_price: Number(floorPrice.toFixed(2)),
    updated_at: new Date().toISOString()
  };
  sampleStore.nextSlotId += 1;
  sampleStore.slots.push(slot);
  return slot;
}

function createCreativeInSample(payload, scopeInput) {
  const campaignId = Number(payload.campaign_id);
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  const scope = ensureMerchantScopeReady(scopeInput);
  const campaign = sampleStore.campaigns.find((item) => item.id === campaignId);
  if (!campaign) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }
  if (!matchCampaignByScope(campaign, scope)) {
    throw new Error("PERMISSION_DENIED");
  }

  const creative = {
    id: sampleStore.nextCreativeId,
    campaign_id: campaignId,
    merchant_id: campaign.merchant_id ?? null,
    merchant_name: campaign.merchant_name || "--",
    campaign_name: campaign.name,
    title: mustText(payload.title, "creative_title"),
    type: normalizeCreativeType(payload.type),
    asset_url: mustText(payload.asset_url, "asset_url"),
    landing_url: mustText(payload.landing_url, "landing_url"),
    audit_status: normalizeCreativeAuditStatus(payload.audit_status, "pending"),
    status: normalizeCreativeStatus(payload.status, "active"),
    updated_at: new Date().toISOString()
  };
  sampleStore.nextCreativeId += 1;
  sampleStore.creatives.push(creative);
  return creative;
}

function createSlotTargetInSample(payload, scopeInput) {
  const slotId = Number(payload.slot_id);
  if (Number.isNaN(slotId) || slotId <= 0) {
    throw new Error("INVALID_SLOT_ID");
  }
  const campaignId = Number(payload.campaign_id);
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }
  const priority = integerRange(payload.priority, 1, 1000, 100);
  const status = normalizeSlotTargetStatus(payload.status, "active");
  const scope = ensureMerchantScopeReady(scopeInput);

  const slot = sampleStore.slots.find((item) => item.id === slotId);
  const campaign = sampleStore.campaigns.find((item) => item.id === campaignId);
  if (!slot || !campaign) {
    throw new Error("INVALID_SLOT_OR_CAMPAIGN");
  }
  if (!matchCampaignByScope(campaign, scope)) {
    throw new Error("PERMISSION_DENIED");
  }

  const exists = sampleStore.slotTargets.some(
    (item) => item.slot_id === slotId && item.campaign_id === campaignId
  );
  if (exists) {
    throw new Error("AD_SLOT_TARGET_EXISTS");
  }

  const slotTarget = {
    id: sampleStore.nextSlotTargetId,
    slot_id: slotId,
    slot_code: slot.code,
    campaign_id: campaignId,
    merchant_id: campaign.merchant_id ?? null,
    merchant_name: campaign.merchant_name || "--",
    campaign_name: campaign.name,
    priority,
    status,
    updated_at: new Date().toISOString()
  };
  sampleStore.nextSlotTargetId += 1;
  sampleStore.slotTargets.push(slotTarget);
  return slotTarget;
}

function updateCreativeAuditInSample(creativeIdInput, auditStatusInput) {
  const creativeId = Number(creativeIdInput);
  if (Number.isNaN(creativeId) || creativeId <= 0) {
    throw new Error("INVALID_CREATIVE_ID");
  }

  const auditStatus = normalizeCreativeAuditStatus(auditStatusInput);
  const creative = sampleStore.creatives.find((item) => item.id === creativeId);
  if (!creative) {
    throw new Error("CREATIVE_NOT_FOUND");
  }

  creative.audit_status = auditStatus;
  creative.updated_at = new Date().toISOString();
  return creative;
}

function incrementCampaignStatsInSample(campaignId, increments) {
  const campaign = sampleStore.campaigns.find((item) => item.id === campaignId);
  if (!campaign) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }

  campaign.impressions = Number(campaign.impressions || 0) + Number(increments.impressions || 0);
  campaign.clicks = Number(campaign.clicks || 0) + Number(increments.clicks || 0);
  campaign.spent = Number((Number(campaign.spent || 0) + Number(increments.spend || 0)).toFixed(4));
  campaign.updated_at = new Date().toISOString();
}

function trackImpressionInSample(payload) {
  const normalized = normalizeTrackImpressionPayload(payload);
  const existing = sampleStore.impressions.find(
    (item) =>
      item.request_id === normalized.request_id &&
      item.slot_id === normalized.slot_id &&
      item.campaign_id === normalized.campaign_id &&
      item.creative_id === normalized.creative_id
  );
  if (existing) {
    return {
      impression_id: existing.id,
      request_id: existing.request_id,
      cost_estimated: Number(existing.cost_estimated || 0),
      created_at: existing.created_at,
      deduplicated: true
    };
  }

  const campaign = sampleStore.campaigns.find((item) => item.id === normalized.campaign_id);
  if (!campaign) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }

  const effectiveCost =
    normalized.cost_estimated > 0
      ? normalized.cost_estimated
      : campaign.pricing_model === "CPM"
        ? buildEstimatedCost("CPM", campaign.bid)
        : 0;

  const impression = {
    id: sampleStore.nextImpressionId,
    request_id: normalized.request_id,
    slot_id: normalized.slot_id,
    campaign_id: normalized.campaign_id,
    creative_id: normalized.creative_id,
    context: normalized.context || {},
    cost_estimated: Number(effectiveCost.toFixed(4)),
    created_at: new Date().toISOString()
  };
  sampleStore.nextImpressionId += 1;
  sampleStore.impressions.push(impression);

  incrementCampaignStatsInSample(normalized.campaign_id, {
    impressions: 1,
    clicks: 0,
    spend: effectiveCost
  });

  return {
    impression_id: impression.id,
    request_id: impression.request_id,
    cost_estimated: impression.cost_estimated,
    created_at: impression.created_at,
    deduplicated: false
  };
}

function trackClickInSample(payload) {
  const normalized = normalizeTrackClickPayload(payload);
  const existing = sampleStore.clicks.find(
    (item) =>
      item.request_id === normalized.request_id &&
      item.slot_id === normalized.slot_id &&
      item.campaign_id === normalized.campaign_id &&
      item.creative_id === normalized.creative_id &&
      item.impression_id === normalized.impression_id
  );
  if (existing) {
    return {
      click_id: existing.id,
      request_id: existing.request_id,
      cost_final: Number(existing.cost_final || 0),
      valid_flag: existing.valid_flag === true,
      created_at: existing.created_at,
      deduplicated: true
    };
  }

  const linkedImpression =
    normalized.impression_id === null
      ? null
      : sampleStore.impressions.find((item) => item.id === normalized.impression_id) || null;
  const evaluated = evaluateClickValidity(normalized, linkedImpression);
  const recentClicksByIp =
    CLICK_IP_MAX <= 0 || !normalized.ip_hash
      ? 0
      : sampleStore.clicks.filter((item) => {
          if (item.ip_hash !== normalized.ip_hash) {
            return false;
          }
          if (item.valid_flag !== true) {
            return false;
          }
          const createdAt = new Date(item.created_at).getTime();
          if (Number.isNaN(createdAt)) {
            return false;
          }
          return createdAt >= Date.now() - CLICK_IP_WINDOW_SECONDS * 1000;
        }).length;
  const rateExceeded = CLICK_IP_MAX > 0 && normalized.ip_hash && recentClicksByIp >= CLICK_IP_MAX;
  const invalidReason = rateExceeded ? "IP_CLICK_RATE_EXCEEDED" : evaluated.reason;
  const finalValidFlag = evaluated.valid && !rateExceeded;

  const campaign = sampleStore.campaigns.find((item) => item.id === normalized.campaign_id);
  if (!campaign) {
    throw new Error("CAMPAIGN_NOT_FOUND");
  }

  const effectiveCost =
    normalized.cost_final > 0
      ? normalized.cost_final
      : campaign.pricing_model === "CPC"
        ? buildEstimatedCost("CPC", campaign.bid)
        : 0;
  const billableCost = finalValidFlag ? effectiveCost : 0;

  const click = {
    id: sampleStore.nextClickId,
    request_id: normalized.request_id,
    impression_id: normalized.impression_id,
    slot_id: normalized.slot_id,
    campaign_id: normalized.campaign_id,
    creative_id: normalized.creative_id,
    ip_hash: normalized.ip_hash,
    ua_hash: normalized.ua_hash,
    valid_flag: finalValidFlag,
    cost_final: Number(billableCost.toFixed(4)),
    created_at: new Date().toISOString()
  };
  sampleStore.nextClickId += 1;
  sampleStore.clicks.push(click);

  if (finalValidFlag) {
    incrementCampaignStatsInSample(normalized.campaign_id, {
      impressions: 0,
      clicks: 1,
      spend: billableCost
    });
  }

  return {
    click_id: click.id,
    request_id: click.request_id,
    cost_final: click.cost_final,
    valid_flag: click.valid_flag,
    invalid_reason: invalidReason,
    created_at: click.created_at,
    deduplicated: false
  };
}

export async function serveAd(payload, requestIdInput) {
  const servePayload = normalizeServePayload(payload || {});
  const requestId = optionalText(requestIdInput) || optionalText(payload?.request_id) || "serve-request";

  if (hasDatabaseConfig()) {
    const slot = await resolveServeSlotFromDb(servePayload);
    if (!slot || slot.status !== "active") {
      return buildServeResponse("database", slot, [], requestId, servePayload.query, servePayload.context);
    }

    const candidates = await listServeCandidatesFromDb(slot.id);
    const ranked = rankServeCandidates(slot, candidates, servePayload.query);
    return buildServeResponse("database", slot, ranked, requestId, servePayload.query, servePayload.context);
  }

  const slot = resolveServeSlotFromSample(servePayload);
  if (!slot || slot.status !== "active") {
    return buildServeResponse("sample", slot, [], requestId, servePayload.query, servePayload.context);
  }

  const candidates = listServeCandidatesFromSample(slot.id);
  const ranked = rankServeCandidates(slot, candidates, servePayload.query);
  return buildServeResponse("sample", slot, ranked, requestId, servePayload.query, servePayload.context);
}

export async function trackAdImpression(payload) {
  if (hasDatabaseConfig()) {
    const impression = await trackImpressionInDb(payload || {});
    return {
      data_source: "database",
      impression
    };
  }

  const impression = trackImpressionInSample(payload || {});
  return {
    data_source: "sample",
    impression
  };
}

export async function trackAdClick(payload) {
  if (hasDatabaseConfig()) {
    const click = await trackClickInDb(payload || {});
    return {
      data_source: "database",
      click
    };
  }

  const click = trackClickInSample(payload || {});
  return {
    data_source: "sample",
    click
  };
}

export async function listAdCampaigns(scopeInput) {
  if (hasDatabaseConfig()) {
    const campaigns = await listCampaignsFromDb(scopeInput);
    return {
      data_source: "database",
      campaigns
    };
  }

  return {
    data_source: "sample",
    campaigns: listCampaignsFromSample(scopeInput)
  };
}

export async function getAdOverview(scopeInput) {
  const listed = await listAdCampaigns(scopeInput);
  return {
    data_source: listed.data_source,
    metrics: computeOverviewFromCampaigns(listed.campaigns)
  };
}

export async function createAdCampaign(payload, scopeInput) {
  if (hasDatabaseConfig()) {
    const campaign = await createCampaignInDb(payload || {}, scopeInput);
    return {
      data_source: "database",
      campaign
    };
  }

  const campaign = createCampaignInSample(payload || {}, scopeInput);
  return {
    data_source: "sample",
    campaign
  };
}

export async function updateAdCampaignStatus(campaignIdInput, actionInput, scopeInput) {
  const campaignId = Number(campaignIdInput);
  if (Number.isNaN(campaignId) || campaignId <= 0) {
    throw new Error("INVALID_CAMPAIGN_ID");
  }

  const action = normalizeCampaignAction(actionInput);
  if (hasDatabaseConfig()) {
    await changeCampaignStatusInDb(campaignId, action, scopeInput);
    return {
      data_source: "database",
      campaign_id: campaignId,
      status: action === "start" ? "active" : "paused"
    };
  }

  changeCampaignStatusInSample(campaignId, action, scopeInput);
  return {
    data_source: "sample",
    campaign_id: campaignId,
    status: action === "start" ? "active" : "paused"
  };
}

export async function listAdSlots() {
  if (hasDatabaseConfig()) {
    return {
      data_source: "database",
      slots: await listSlotsFromDb()
    };
  }
  return {
    data_source: "sample",
    slots: listSlotsFromSample()
  };
}

export async function createAdSlot(payload) {
  if (hasDatabaseConfig()) {
    const slot = await createSlotInDb(payload || {});
    return {
      data_source: "database",
      slot
    };
  }
  const slot = createSlotInSample(payload || {});
  return {
    data_source: "sample",
    slot
  };
}

export async function listAdCreatives(scopeInput) {
  if (hasDatabaseConfig()) {
    return {
      data_source: "database",
      creatives: await listCreativesFromDb(scopeInput)
    };
  }
  return {
    data_source: "sample",
    creatives: listCreativesFromSample(scopeInput)
  };
}

export async function createAdCreative(payload, scopeInput) {
  if (hasDatabaseConfig()) {
    const creative = await createCreativeInDb(payload || {}, scopeInput);
    return {
      data_source: "database",
      creative
    };
  }
  const creative = createCreativeInSample(payload || {}, scopeInput);
  return {
    data_source: "sample",
    creative
  };
}

export async function listAdSlotTargets(scopeInput) {
  if (hasDatabaseConfig()) {
    return {
      data_source: "database",
      targets: await listSlotTargetsFromDb(scopeInput)
    };
  }
  return {
    data_source: "sample",
    targets: listSlotTargetsFromSample(scopeInput)
  };
}

export async function createAdSlotTarget(payload, scopeInput) {
  if (hasDatabaseConfig()) {
    const target = await createSlotTargetInDb(payload || {}, scopeInput);
    return {
      data_source: "database",
      target
    };
  }
  const target = createSlotTargetInSample(payload || {}, scopeInput);
  return {
    data_source: "sample",
    target
  };
}

export async function updateAdCreativeAudit(creativeIdInput, auditStatusInput) {
  if (hasDatabaseConfig()) {
    const creative = await updateCreativeAuditInDb(creativeIdInput, auditStatusInput);
    return {
      data_source: "database",
      creative
    };
  }
  const creative = updateCreativeAuditInSample(creativeIdInput, auditStatusInput);
  return {
    data_source: "sample",
    creative
  };
}

export async function getAdTrends(daysInput, scopeInput) {
  const days = integerRange(daysInput, 3, 30, 7);
  if (hasDatabaseConfig()) {
    const scope = ensureMerchantScopeReady(scopeInput);
    return {
      data_source: "database",
      days,
      points: await queryTrendRowsFromDb(days, scope)
    };
  }
  const campaigns = listCampaignsFromSample(scopeInput);
  return {
    data_source: "sample",
    days,
    points: buildSampleTrends(days, campaigns)
  };
}
