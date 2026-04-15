const TOKEN_STORAGE_KEY = "private_agg_auth_token";

const authTokenInput = document.querySelector("#auth-token");
const saveAuthButton = document.querySelector("#save-auth");
const clearAuthButton = document.querySelector("#clear-auth");
const authChip = document.querySelector("#auth-chip");
const permissionTip = document.querySelector("#permission-tip");
const capManage = document.querySelector("#cap-manage");
const capSlot = document.querySelector("#cap-slot");
const capAudit = document.querySelector("#cap-audit");
const capInternal = document.querySelector("#cap-internal");

const dbChip = document.querySelector("#db-chip");
const sourceChip = document.querySelector("#source-chip");
const metricsEl = document.querySelector("#section-metrics");
const trendDays = document.querySelector("#trend-days");
const trendRefreshButton = document.querySelector("#trend-refresh");
const trendChart = document.querySelector("#trend-chart");
const serveForm = document.querySelector("#serve-form");
const serveResult = document.querySelector("#serve-result");
const trackImpressionButton = document.querySelector("#track-impression-button");
const trackClickButton = document.querySelector("#track-click-button");

const campaignListEl = document.querySelector("#campaign-list");
const createForm = document.querySelector("#create-form");
const createResult = document.querySelector("#create-result");
const refreshButton = document.querySelector("#refresh-button");

const slotForm = document.querySelector("#slot-form");
const slotResult = document.querySelector("#slot-result");
const slotListEl = document.querySelector("#slot-list");
const slotPermissionTip = document.querySelector("#slot-permission-tip");

const targetForm = document.querySelector("#target-form");
const targetResult = document.querySelector("#target-result");
const targetListEl = document.querySelector("#target-list");

const creativeForm = document.querySelector("#creative-form");
const creativeResult = document.querySelector("#creative-result");
const creativeListEl = document.querySelector("#creative-list");
const creativePermissionTip = document.querySelector("#creative-permission-tip");

const metricsSection = document.querySelector("#section-metrics");
const trendsSection = document.querySelector("#section-trends");
const serveSection = document.querySelector("#section-serve");
const campaignCreateSection = document.querySelector("#section-campaign-create");
const slotSection = document.querySelector("#section-slot");
const targetSection = document.querySelector("#section-target");
const creativeSection = document.querySelector("#section-creative");
const campaignListSection = document.querySelector("#section-campaign-list");

let lastServeData = null;
let lastImpressionData = null;
let currentRole = "guest";
const STATUS_CLASS_ALLOWLIST = new Set([
  "active",
  "paused",
  "draft",
  "pending",
  "approved",
  "rejected",
  "success",
  "failed"
]);

function escapeHtml(value) {
  const text = String(value ?? "");
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeUrl(value) {
  const text = String(value || "").trim();
  if (!text) {
    return "#";
  }
  try {
    const parsed = new URL(text, window.location.origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch (error) {
    // ignore invalid URL
  }
  return "#";
}

function safeStatusClass(value) {
  const text = String(value || "").trim().toLowerCase();
  return STATUS_CLASS_ALLOWLIST.has(text) ? text : "";
}

function getSavedToken() {
  return String(window.localStorage.getItem(TOKEN_STORAGE_KEY) || "").trim();
}

function saveToken(value) {
  const token = String(value || "").trim();
  if (!token) {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

function isManagerRole(role) {
  return role === "operator" || role === "merchant";
}

function isInternalToolRole(role) {
  return role === "operator" || role === "internal";
}

function normalizeAuthState(authInput) {
  const auth = authInput || {};
  const mode = String(auth.mode || "optional");
  const rawRole = String(auth.role || "guest");
  const bypass = mode === "off";
  const effectiveRole = bypass && rawRole === "guest" ? "operator" : rawRole;
  const authenticated = bypass ? true : auth.authenticated === true;

  return {
    mode,
    raw_role: rawRole,
    role: effectiveRole,
    authenticated,
    token_present: auth.token_present === true,
    merchant_scope_id: auth.merchant_scope_id,
    merchant_scope_name: auth.merchant_scope_name
  };
}

function setVisible(element, visible) {
  if (!element) {
    return;
  }
  element.hidden = !visible;
}

function applyRoleUi(role, authenticated, mode = "optional") {
  renderCapabilityBoard(role, authenticated);

  const managerVisible = authenticated && isManagerRole(role);
  const internalVisible = authenticated && isInternalToolRole(role);
  const canCreateSlot = role === "operator";
  const canAuditCreative = role === "operator";

  setVisible(metricsSection, managerVisible);
  setVisible(trendsSection, managerVisible);
  setVisible(campaignCreateSection, managerVisible);
  setVisible(targetSection, managerVisible);
  setVisible(creativeSection, managerVisible);
  setVisible(campaignListSection, managerVisible);
  setVisible(serveSection, internalVisible);
  setVisible(slotSection, managerVisible);

  if (slotForm) {
    slotForm.hidden = !canCreateSlot;
  }
  if (slotResult) {
    slotResult.hidden = !canCreateSlot;
  }
  if (slotPermissionTip) {
    if (!managerVisible) {
      slotPermissionTip.textContent = "";
    } else if (canCreateSlot) {
      slotPermissionTip.textContent = "";
    } else {
      slotPermissionTip.textContent = "当前角色仅可查看广告位，不可创建广告位（operator 可创建）。";
    }
  }

  if (creativePermissionTip) {
    if (!managerVisible) {
      creativePermissionTip.textContent = "";
    } else if (canAuditCreative) {
      creativePermissionTip.textContent = "";
    } else {
      creativePermissionTip.textContent = "当前角色可创建素材，但不可执行审核流转（operator 可审核）。";
    }
  }

  if (!permissionTip) {
    return;
  }

  if (!authenticated) {
    permissionTip.textContent = "未认证：请先填写可用 token（operator / merchant / internal）。";
    return;
  }
  if (mode === "off") {
    permissionTip.textContent = "当前 AUTH_MODE=off：鉴权已关闭，控制台按运营权限开放。";
    return;
  }
  if (role === "operator") {
    permissionTip.textContent = "运营模式：可访问广告全功能与内部投放模拟。";
    return;
  }
  if (role === "merchant") {
    permissionTip.textContent =
      "商家模式：数据已隔离到你的商家范围；不可创建广告位、不可审核素材、不可调用内部投放接口。";
    return;
  }
  if (role === "internal") {
    permissionTip.textContent = "内部模式：仅开放实时投放模拟与曝光/点击追踪。";
    return;
  }

  permissionTip.textContent = `当前角色：${role}`;
}

function setCapabilityCard(card, enabled, message) {
  if (!card) {
    return;
  }
  card.dataset.enabled = enabled ? "true" : "false";
  const textNode = card.querySelector("p");
  if (textNode) {
    textNode.textContent = message;
  }
}

function renderCapabilityBoard(role, authenticated) {
  if (!authenticated) {
    setCapabilityCard(capManage, false, "需认证后可访问");
    setCapabilityCard(capSlot, false, "需认证后可访问");
    setCapabilityCard(capAudit, false, "需认证后可访问");
    setCapabilityCard(capInternal, false, "需认证后可访问");
    return;
  }

  if (role === "operator") {
    setCapabilityCard(capManage, true, "可用：计划/素材/定向管理");
    setCapabilityCard(capSlot, true, "可用：可创建与维护广告位");
    setCapabilityCard(capAudit, true, "可用：可审核素材");
    setCapabilityCard(capInternal, true, "可用：可调用内部投放模拟");
    return;
  }

  if (role === "merchant") {
    setCapabilityCard(capManage, true, "可用：仅商家作用域数据");
    setCapabilityCard(capSlot, false, "不可用：仅 operator 可创建");
    setCapabilityCard(capAudit, false, "不可用：仅 operator 可审核");
    setCapabilityCard(capInternal, false, "不可用：仅 internal/operator");
    return;
  }

  if (role === "internal") {
    setCapabilityCard(capManage, false, "不可用：不含广告管理能力");
    setCapabilityCard(capSlot, false, "不可用：不含广告位创建能力");
    setCapabilityCard(capAudit, false, "不可用：不含审核能力");
    setCapabilityCard(capInternal, true, "可用：可做内部投放链路验证");
    return;
  }

  setCapabilityCard(capManage, false, "当前角色无权限");
  setCapabilityCard(capSlot, false, "当前角色无权限");
  setCapabilityCard(capAudit, false, "当前角色无权限");
  setCapabilityCard(capInternal, false, "当前角色无权限");
}

function setDbStatus(database) {
  if (!database) {
    dbChip.textContent = "数据库状态: 未知";
    return;
  }
  if (!database.enabled) {
    dbChip.textContent = "数据库状态: 未配置（样例模式）";
    return;
  }
  if (!database.ready) {
    dbChip.textContent = "数据库状态: 不可用";
    return;
  }
  dbChip.textContent = "数据库状态: 可用";
}

function setDataSource(source) {
  sourceChip.textContent = `数据源: ${source === "database" ? "数据库" : "样例数据"}`;
}

function setAuthState(authPayload) {
  if (!authPayload) {
    authChip.textContent = "认证状态: 未知";
    currentRole = "guest";
    applyRoleUi("guest", false, "optional");
    return;
  }

  const auth = normalizeAuthState(authPayload.auth || {});
  const state = auth.authenticated ? "已认证" : "未认证";
  const scopeText =
    auth.role === "merchant"
      ? ` · 商家范围: #${auth.merchant_scope_id || "--"} ${auth.merchant_scope_name || "--"}`
      : "";
  const roleLabel =
    auth.mode === "off" && auth.raw_role === "guest" ? "operator(鉴权关闭)" : auth.role;
  authChip.textContent = `认证状态: ${state} · 角色: ${roleLabel} · 模式: ${auth.mode}${scopeText}`;
  currentRole = auth.role;
  applyRoleUi(auth.role, auth.authenticated, auth.mode);
}

function fmtMoney(value) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 0
  }).format(value || 0);
}

function fmtNum(value) {
  return new Intl.NumberFormat("zh-CN").format(value || 0);
}

function fmtDate(value) {
  if (!value) {
    return "--";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }
  return date.toLocaleString("zh-CN", { hour12: false });
}

function toIso(value) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

async function requestJson(url, options) {
  const requestOptions = { ...(options || {}) };
  const headers = new Headers(requestOptions.headers || {});
  const token = getSavedToken();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  requestOptions.headers = headers;

  const response = await fetch(url, requestOptions);
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.message || "request failed");
    error.payload = payload;
    throw error;
  }
  return payload;
}

function renderMetrics(metrics) {
  const cards = [
    { label: "计划总数", value: fmtNum(metrics.campaign_count) },
    { label: "活跃计划", value: fmtNum(metrics.active_count) },
    { label: "总预算", value: fmtMoney(metrics.budget_total) },
    { label: "总消耗", value: fmtMoney(metrics.spent_total) },
    { label: "曝光", value: fmtNum(metrics.impressions_total) },
    { label: "点击", value: fmtNum(metrics.clicks_total) },
    { label: "CTR", value: `${metrics.ctr || 0}%` },
    { label: "暂停计划", value: fmtNum(metrics.paused_count) }
  ];

  metricsEl.innerHTML = cards
    .map(
      (card) => `
        <article class="metric">
          <div class="label">${escapeHtml(card.label)}</div>
          <div class="value">${escapeHtml(card.value)}</div>
        </article>
      `
    )
    .join("");
}

function actionButton(campaign) {
  const campaignId = Number(campaign?.id);
  const safeCampaignId = Number.isNaN(campaignId) || campaignId <= 0 ? 0 : campaignId;
  if (campaign.status === "active") {
    return `<button type="button" data-action="pause" data-id="${safeCampaignId}">暂停</button>`;
  }
  return `<button type="button" data-action="start" data-id="${safeCampaignId}">启动</button>`;
}

function renderCampaigns(campaigns) {
  if (!campaigns.length) {
    campaignListEl.innerHTML = '<article class="empty">暂无广告计划，请先创建一个计划。</article>';
    return;
  }

  campaignListEl.innerHTML = campaigns
    .map((campaign) => `
        <article class="campaign">
          <div class="campaign-head">
            <h3 class="campaign-title">${escapeHtml(campaign.name)}</h3>
            <span class="status ${safeStatusClass(campaign.status)}">${escapeHtml(campaign.status)}</span>
          </div>
          <div class="campaign-meta">
            商家：${escapeHtml(campaign.merchant_name)} · 模式：${escapeHtml(campaign.pricing_model)} · 目标：${escapeHtml(campaign.objective)}<br />
            出价：${fmtMoney(campaign.bid)} · 日预算：${fmtMoney(campaign.budget_daily)} · 总预算：${fmtMoney(campaign.budget_total)}<br />
            已消耗：${fmtMoney(campaign.spent)} · 曝光：${fmtNum(campaign.impressions)} · 点击：${fmtNum(campaign.clicks)}<br />
            开始：${escapeHtml(fmtDate(campaign.start_at))} · 结束：${escapeHtml(fmtDate(campaign.end_at))}
          </div>
          <div class="campaign-actions">
            ${actionButton(campaign)}
          </div>
        </article>
      `
    )
    .join("");
}

function renderSlots(slots) {
  if (!slots.length) {
    slotListEl.innerHTML = '<article class="empty">暂无广告位，请先创建。</article>';
    return;
  }

  slotListEl.innerHTML = slots
    .map((slot) => `
        <article class="mini-card">
          <div class="mini-head">
            <h3 class="mini-title">${escapeHtml(slot.code)}</h3>
            <span class="status ${safeStatusClass(slot.status)}">${escapeHtml(slot.status)}</span>
          </div>
          <div class="mini-meta">
            页面：${escapeHtml(slot.page)} · 位置：${escapeHtml(slot.position)}<br />
            计费：${escapeHtml(slot.pricing_model)} · 底价：${fmtMoney(slot.floor_price)}<br />
            更新时间：${escapeHtml(fmtDate(slot.updated_at))}
          </div>
        </article>
      `
    )
    .join("");
}

function renderCreatives(creatives) {
  if (!creatives.length) {
    creativeListEl.innerHTML = '<article class="empty">暂无广告素材，请先创建。</article>';
    return;
  }

  const canAuditCreative = currentRole === "operator";

  creativeListEl.innerHTML = creatives
    .map((creative) => `
        <article class="mini-card">
          <div class="mini-head">
            <h3 class="mini-title">${escapeHtml(creative.title)}</h3>
            <span class="status ${safeStatusClass(creative.status)}">${escapeHtml(creative.status)}</span>
          </div>
          <div class="mini-meta">
            计划：#${escapeHtml(creative.campaign_id)} ${escapeHtml(creative.campaign_name)}<br />
            类型：${escapeHtml(creative.type)} · 审核：${escapeHtml(creative.audit_status)}<br />
            素材：<a href="${sanitizeUrl(creative.asset_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(creative.asset_url)}</a><br />
            落地页：<a href="${sanitizeUrl(creative.landing_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(creative.landing_url)}</a>
          </div>
          ${
            canAuditCreative
              ? `
          <div class="mini-actions">
            <button type="button" data-creative-id="${escapeHtml(creative.id)}" data-audit="approved">审核通过</button>
            <button type="button" data-creative-id="${escapeHtml(creative.id)}" data-audit="rejected">审核拒绝</button>
            <button type="button" data-creative-id="${escapeHtml(creative.id)}" data-audit="pending">退回待审</button>
          </div>
          `
              : ""
          }
        </article>
      `
    )
    .join("");
}

function renderSlotTargets(targets) {
  if (!targets.length) {
    targetListEl.innerHTML = '<article class="empty">暂无广告位定向绑定。</article>';
    return;
  }

  targetListEl.innerHTML = targets
    .map((target) => `
        <article class="mini-card">
          <div class="mini-head">
            <h3 class="mini-title">Slot #${escapeHtml(target.slot_id)} (${escapeHtml(target.slot_code)})</h3>
            <span class="status ${safeStatusClass(target.status)}">${escapeHtml(target.status)}</span>
          </div>
          <div class="mini-meta">
            绑定计划：#${escapeHtml(target.campaign_id)} ${escapeHtml(target.campaign_name)}<br />
            优先级：${escapeHtml(target.priority)} · 更新时间：${escapeHtml(fmtDate(target.updated_at))}
          </div>
        </article>
      `
    )
    .join("");
}

function renderTrends(days, points) {
  if (!points.length) {
    trendChart.innerHTML = '<article class="empty">暂无趋势数据。</article>';
    return;
  }

  const maxImpressions = Math.max(...points.map((point) => point.impressions), 1);
  const bars = points
    .map((point) => {
      const height = Math.max(6, Math.round((point.impressions / maxImpressions) * 110));
      return `
        <article class="trend-col" title="${escapeHtml(point.date)} 曝光 ${fmtNum(point.impressions)} 点击 ${fmtNum(point.clicks)}">
          <div class="trend-bar" style="height:${height}px"></div>
          <div class="trend-date">${escapeHtml(point.date.slice(5))}</div>
        </article>
      `;
    })
    .join("");

  const lastPoint = points[points.length - 1];
  trendChart.innerHTML = `
    <div class="trend-grid">${bars}</div>
    <div class="trend-meta">
      <span>窗口：${days} 天</span>
      <span>最近一天曝光：${fmtNum(lastPoint.impressions)}</span>
      <span>最近一天点击：${fmtNum(lastPoint.clicks)}</span>
      <span>最近一天 CTR：${lastPoint.ctr}%</span>
      <span>最近一天消耗：${fmtMoney(lastPoint.spend)}</span>
    </div>
  `;
}

async function refreshOverview() {
  const payload = await requestJson("/api/ad/overview");
  setDataSource(payload.data.data_source);
  renderMetrics(payload.data.metrics);
}

async function refreshCampaigns() {
  const payload = await requestJson("/api/ad/campaigns");
  setDataSource(payload.data.data_source);
  renderCampaigns(payload.data.campaigns);
}

async function refreshSlots() {
  const payload = await requestJson("/api/ad/slots");
  setDataSource(payload.data.data_source);
  renderSlots(payload.data.slots);
}

async function refreshCreatives() {
  const payload = await requestJson("/api/ad/creatives");
  setDataSource(payload.data.data_source);
  renderCreatives(payload.data.creatives);
}

async function refreshSlotTargets() {
  const payload = await requestJson("/api/ad/slot-targets");
  setDataSource(payload.data.data_source);
  renderSlotTargets(payload.data.targets);
}

async function refreshTrends() {
  const days = String(trendDays.value || "7");
  const payload = await requestJson(`/api/ad/trends?days=${encodeURIComponent(days)}`);
  setDataSource(payload.data.data_source);
  renderTrends(payload.data.days, payload.data.points);
}

async function refreshHealth() {
  try {
    const payload = await requestJson("/health");
    setDbStatus(payload.data.database);
  } catch (error) {
    setDbStatus(null);
  }
}

async function loadWhoAmI() {
  try {
    const payload = await requestJson("/api/auth/whoami");
    setAuthState(payload.data);
    return normalizeAuthState(payload.data?.auth || {});
  } catch (error) {
    setAuthState(null);
    return normalizeAuthState({ role: "guest", authenticated: false, mode: "optional" });
  }
}

async function refreshAll() {
  const auth = await loadWhoAmI();
  await refreshHealth();

  if (auth.authenticated && isManagerRole(auth.role)) {
    await Promise.all([
      refreshOverview(),
      refreshCampaigns(),
      refreshSlots(),
      refreshSlotTargets(),
      refreshCreatives(),
      refreshTrends()
    ]);
    return;
  }

  if (auth.authenticated && isInternalToolRole(auth.role)) {
    sourceChip.textContent = "数据源: --";
    return;
  }

  sourceChip.textContent = "数据源: --";
}

function readCampaignPayload() {
  const formData = new FormData(createForm);
  return {
    merchant_name: String(formData.get("merchant_name") || "").trim(),
    name: String(formData.get("name") || "").trim(),
    objective: String(formData.get("objective") || "traffic"),
    pricing_model: String(formData.get("pricing_model") || "CPC"),
    bid: Number(formData.get("bid") || 0),
    budget_daily: Number(formData.get("budget_daily") || 0),
    budget_total: Number(formData.get("budget_total") || 0),
    start_at: toIso(String(formData.get("start_at") || "")),
    end_at: toIso(String(formData.get("end_at") || "")),
    status: String(formData.get("status") || "draft")
  };
}

function readSlotPayload() {
  const formData = new FormData(slotForm);
  return {
    code: String(formData.get("code") || "").trim(),
    page: String(formData.get("page") || "").trim(),
    position: String(formData.get("position") || "").trim(),
    pricing_model: String(formData.get("pricing_model") || "CPC"),
    floor_price: Number(formData.get("floor_price") || 0),
    status: String(formData.get("status") || "active")
  };
}

function readCreativePayload() {
  const formData = new FormData(creativeForm);
  return {
    campaign_id: Number(formData.get("campaign_id") || 0),
    title: String(formData.get("title") || "").trim(),
    type: String(formData.get("type") || "image"),
    asset_url: String(formData.get("asset_url") || "").trim(),
    landing_url: String(formData.get("landing_url") || "").trim(),
    audit_status: String(formData.get("audit_status") || "pending"),
    status: String(formData.get("status") || "active")
  };
}

function readTargetPayload() {
  const formData = new FormData(targetForm);
  return {
    slot_id: Number(formData.get("slot_id") || 0),
    campaign_id: Number(formData.get("campaign_id") || 0),
    priority: Number(formData.get("priority") || 100),
    status: String(formData.get("status") || "active")
  };
}

function renderPayloadError(target, error) {
  target.textContent = JSON.stringify(
    error.payload || { code: "REQUEST_FAILED", message: "请求失败" },
    null,
    2
  );
}

saveAuthButton.addEventListener("click", async () => {
  saveToken(authTokenInput.value);
  await refreshAll();
});

clearAuthButton.addEventListener("click", async () => {
  authTokenInput.value = "";
  saveToken("");
  await refreshAll();
});

function readServePayload() {
  const formData = new FormData(serveForm);
  return {
    slot_code: String(formData.get("slot_code") || "").trim(),
    page: String(formData.get("page") || "").trim(),
    position: String(formData.get("position") || "").trim(),
    query: String(formData.get("query") || "").trim(),
    context: {
      source: "ads-console"
    }
  };
}

createForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  createResult.textContent = "提交中...";
  try {
    const payload = readCampaignPayload();
    const result = await requestJson("/api/ad/campaigns", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    createResult.textContent = JSON.stringify(result, null, 2);
    await Promise.all([refreshOverview(), refreshCampaigns(), refreshTrends()]);
  } catch (error) {
    renderPayloadError(createResult, error);
  }
});

serveForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  serveResult.textContent = "调用中...";
  lastServeData = null;
  lastImpressionData = null;

  try {
    const payload = readServePayload();
    const result = await requestJson("/internal/ad/serve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    lastServeData = result.data;
    serveResult.textContent = JSON.stringify(result, null, 2);
  } catch (error) {
    renderPayloadError(serveResult, error);
  }
});

slotForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  slotResult.textContent = "提交中...";
  try {
    const payload = readSlotPayload();
    const result = await requestJson("/api/ad/slots", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    slotResult.textContent = JSON.stringify(result, null, 2);
    slotForm.reset();
    await refreshSlots();
  } catch (error) {
    renderPayloadError(slotResult, error);
  }
});

targetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  targetResult.textContent = "提交中...";
  try {
    const payload = readTargetPayload();
    const result = await requestJson("/api/ad/slot-targets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    targetResult.textContent = JSON.stringify(result, null, 2);
    targetForm.reset();
    await refreshSlotTargets();
  } catch (error) {
    renderPayloadError(targetResult, error);
  }
});

creativeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  creativeResult.textContent = "提交中...";
  try {
    const payload = readCreativePayload();
    const result = await requestJson("/api/ad/creatives", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    creativeResult.textContent = JSON.stringify(result, null, 2);
    creativeForm.reset();
    await refreshCreatives();
  } catch (error) {
    renderPayloadError(creativeResult, error);
  }
});

creativeListEl.addEventListener("click", async (event) => {
  if (currentRole !== "operator") {
    return;
  }

  const button = event.target.closest("button[data-creative-id][data-audit]");
  if (!button) {
    return;
  }

  const creativeId = button.getAttribute("data-creative-id");
  const audit = button.getAttribute("data-audit");
  if (!creativeId || !audit) {
    return;
  }

  button.disabled = true;
  try {
    const result = await requestJson(
      `/api/ad/creatives/${creativeId}/audit/${audit}`,
      { method: "POST" }
    );
    creativeResult.textContent = JSON.stringify(result, null, 2);
    await refreshCreatives();
  } catch (error) {
    renderPayloadError(creativeResult, error);
  } finally {
    button.disabled = false;
  }
});

trackImpressionButton.addEventListener("click", async () => {
  if (!lastServeData || !lastServeData.filled || !lastServeData.ad || !lastServeData.slot) {
    serveResult.textContent = JSON.stringify(
      { code: "NO_SERVED_AD", message: "请先调用投放模拟器并命中广告" },
      null,
      2
    );
    return;
  }

  trackImpressionButton.disabled = true;
  try {
    const payload = {
      request_id: lastServeData.request_id,
      slot_id: lastServeData.slot.id,
      campaign_id: lastServeData.ad.campaign_id,
      creative_id: lastServeData.ad.creative_id,
      cost_estimated: lastServeData.ad.estimated_cost,
      context: lastServeData.context || {}
    };
    const result = await requestJson("/internal/ad/track/impression", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    lastImpressionData = result.data?.impression || null;
    serveResult.textContent = JSON.stringify(result, null, 2);
    await Promise.all([refreshOverview(), refreshCampaigns(), refreshTrends()]);
  } catch (error) {
    renderPayloadError(serveResult, error);
  } finally {
    trackImpressionButton.disabled = false;
  }
});

trackClickButton.addEventListener("click", async () => {
  if (!lastServeData || !lastServeData.filled || !lastServeData.ad || !lastServeData.slot) {
    serveResult.textContent = JSON.stringify(
      { code: "NO_SERVED_AD", message: "请先调用投放模拟器并命中广告" },
      null,
      2
    );
    return;
  }

  trackClickButton.disabled = true;
  try {
    const payload = {
      request_id: lastServeData.request_id,
      impression_id: lastImpressionData ? lastImpressionData.impression_id : null,
      slot_id: lastServeData.slot.id,
      campaign_id: lastServeData.ad.campaign_id,
      creative_id: lastServeData.ad.creative_id,
      cost_final: lastServeData.ad.pricing_model === "CPC" ? lastServeData.ad.bid : 0,
      ip_hash: "ip-sample-hash",
      ua_hash: "ua-sample-hash",
      valid_flag: true
    };
    const result = await requestJson("/internal/ad/track/click", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    serveResult.textContent = JSON.stringify(result, null, 2);
    await Promise.all([refreshOverview(), refreshCampaigns(), refreshTrends()]);
  } catch (error) {
    renderPayloadError(serveResult, error);
  } finally {
    trackClickButton.disabled = false;
  }
});

refreshButton.addEventListener("click", async () => {
  await refreshAll();
});

trendRefreshButton.addEventListener("click", async () => {
  await refreshTrends();
});

campaignListEl.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action][data-id]");
  if (!button) {
    return;
  }

  const action = button.getAttribute("data-action");
  const id = button.getAttribute("data-id");
  if (!action || !id) {
    return;
  }

  button.disabled = true;
  try {
    await requestJson(`/api/ad/campaigns/${id}/${action}`, { method: "POST" });
    await Promise.all([refreshOverview(), refreshCampaigns(), refreshTrends()]);
  } catch (error) {
    renderPayloadError(createResult, error);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  const savedToken = getSavedToken();
  authTokenInput.value = savedToken || "dev-operator-token";
  if (!savedToken) {
    saveToken(authTokenInput.value);
  }

  await refreshAll();
});
