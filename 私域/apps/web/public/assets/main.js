const form = document.querySelector("#search-form");
const queryInput = document.querySelector("#query-input");
const sortSelect = document.querySelector("#sort-select");
const resultList = document.querySelector("#result-list");
const metaLine = document.querySelector("#meta-line");
const sourceLine = document.querySelector("#source-line");
const quickTags = document.querySelector("#quick-tags");
const dbStatusTag = document.querySelector("#db-status-tag");
const searchAdSlot = document.querySelector("#search-ad-slot");

const DEFAULT_QUERY = "iphone";
const DEFAULT_AD_SLOT_CODE = "SEARCH_NATIVE_1";

let sponsoredState = null;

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

function formatCurrency(value, currency = "CNY") {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0
  }).format(value);
}

function formatCost(value, currency = "CNY") {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  }).format(Number(value || 0));
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }
  return date.toLocaleString("zh-CN", { hour12: false });
}

function renderLoading() {
  resultList.innerHTML = '<article class="loading">正在聚合多个网站报价...</article>';
}

function renderEmpty(query) {
  resultList.innerHTML = `<article class="empty">未找到和“${escapeHtml(query)}”相关的同款商品，请尝试更短关键词或更换品牌词。</article>`;
}

function renderSponsoredLoading(query) {
  if (!searchAdSlot) {
    return;
  }

  const queryText = query ? `“${escapeHtml(query)}”` : "当前关键词";
  searchAdSlot.dataset.state = "loading";
  searchAdSlot.innerHTML = `
    <p class="ad-label">Sponsored</p>
    <h3>正在匹配推广商品</h3>
    <p>根据${queryText}实时计算广告排序，请稍候。</p>
  `;
}

function renderSponsoredEmpty() {
  if (!searchAdSlot) {
    return;
  }

  searchAdSlot.dataset.state = "empty";
  searchAdSlot.innerHTML = `
    <p class="ad-label">Sponsored</p>
    <h3>当前暂无推广位</h3>
    <p>本次搜索没有符合出价与审核条件的广告。</p>
  `;
}

function renderSponsoredAd(data) {
  if (!searchAdSlot) {
    return;
  }

  const safeLandingUrl = sanitizeUrl(data.ad.landing_url);
  searchAdSlot.dataset.state = "filled";
  searchAdSlot.innerHTML = `
    <p class="ad-label">Sponsored · ${data.ad.pricing_model}</p>
    <h3>${escapeHtml(data.ad.creative_title)}</h3>
    <p>推广商家：${escapeHtml(data.ad.campaign_name)} · 预估单次成本：${formatCost(data.ad.estimated_cost)}</p>
    <a
      class="sponsored-link"
      href="${safeLandingUrl}"
      target="_blank"
      rel="noopener noreferrer"
      data-sponsored-link="1"
    >
      查看推广商品
    </a>
  `;
}

async function loadSponsoredAd(query) {
  sponsoredState = null;
  renderSponsoredLoading(query);

  const params = new URLSearchParams({
    slot_code: DEFAULT_AD_SLOT_CODE,
    query: query || ""
  });

  try {
    const response = await fetch(`/api/ad/public/serve?${params.toString()}`);
    if (!response.ok) {
      throw new Error("sponsored serve failed");
    }

    const payload = await response.json();
    const data = payload.data;
    if (!data || !data.filled || !data.slot || !data.ad) {
      renderSponsoredEmpty();
      return;
    }

    sponsoredState = {
      request_id: data.request_id,
      slot: data.slot,
      ad: data.ad,
      context: data.context || {},
      impression_id: null,
      impression_tracked: false
    };
    renderSponsoredAd(sponsoredState);
    await trackSponsoredImpression();
  } catch (error) {
    renderSponsoredEmpty();
  }
}

async function trackSponsoredImpression() {
  if (!sponsoredState || sponsoredState.impression_tracked) {
    return;
  }

  sponsoredState.impression_tracked = true;

  const payload = {
    request_id: sponsoredState.request_id,
    slot_id: sponsoredState.slot.id,
    campaign_id: sponsoredState.ad.campaign_id,
    creative_id: sponsoredState.ad.creative_id,
    cost_estimated: sponsoredState.ad.estimated_cost,
    context: sponsoredState.context
  };

  try {
    const response = await fetch("/api/ad/public/track/impression", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      return;
    }
    const result = await response.json();
    sponsoredState.impression_id = result.data?.impression?.impression_id || null;
  } catch (error) {
    // ignore tracking failures for public page flow
  }
}

function trackSponsoredClick() {
  if (!sponsoredState) {
    return;
  }
  if (!sponsoredState.impression_id) {
    return;
  }

  const payload = {
    request_id: sponsoredState.request_id,
    impression_id: sponsoredState.impression_id,
    slot_id: sponsoredState.slot.id,
    campaign_id: sponsoredState.ad.campaign_id,
    creative_id: sponsoredState.ad.creative_id,
    cost_final: sponsoredState.ad.pricing_model === "CPC" ? Number(sponsoredState.ad.bid || 0) : 0,
    valid_flag: true
  };

  const body = JSON.stringify(payload);
  if (navigator.sendBeacon) {
    const blob = new Blob([body], { type: "application/json" });
    navigator.sendBeacon("/api/ad/public/track/click", blob);
    return;
  }

  fetch("/api/ad/public/track/click", {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body,
    keepalive: true
  }).catch(() => {});
}

function createOfferItem(offer) {
  const safeUrl = sanitizeUrl(offer.product_url);
  return `
    <article class="offer-item">
      <div class="offer-top">
        <span class="offer-site">${escapeHtml(offer.source_site)}</span>
        <span class="offer-price">${formatCurrency(offer.sale_price, offer.currency)}</span>
      </div>
      <div class="offer-sub">
        商家：${escapeHtml(offer.merchant_name)} · 库存：${escapeHtml(offer.stock)} · 更新时间：${escapeHtml(formatDate(offer.updated_at))}
      </div>
      <a class="offer-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">前往来源站点购买</a>
    </article>
  `;
}

function createClusterCard(cluster, index) {
  return `
    <article class="cluster-card" style="--delay: ${index * 70}ms">
      <h3 class="cluster-title">${escapeHtml(cluster.canonical_title)}</h3>
      <div class="cluster-meta">
        <span class="chip price">最低价 ${formatCurrency(cluster.min_price)}</span>
        <span class="chip">价格区间 ${formatCurrency(cluster.min_price)} - ${formatCurrency(cluster.max_price)}</span>
        <span class="chip">来源站点 ${cluster.sources_count}</span>
        <span class="chip">品牌 ${escapeHtml(cluster.brand || "--")}</span>
      </div>
      <details ${index === 0 ? "open" : ""}>
        <summary>查看 ${cluster.offers.length} 条来源报价</summary>
        <div class="offer-list">
          ${cluster.offers.map(createOfferItem).join("")}
        </div>
      </details>
    </article>
  `;
}

function updateMetaLine(data) {
  if (!data) {
    metaLine.textContent = "准备就绪，输入关键词开始搜索。";
    sourceLine.textContent = "当前结果数据源：--";
    return;
  }

  const queryLabel = data.query || "全部商品";
  metaLine.textContent = `查询词：${queryLabel} · 共 ${data.total} 个同款聚合结果 · 排序：${data.sort === "price_asc" ? "最低价优先" : "综合相关度"}`;
  const sourceName = data.data_source === "database" ? "数据库" : "样例数据";
  const fallback = data.fallback_reason ? "（数据库异常，已自动降级）" : "";
  sourceLine.textContent = `当前结果数据源：${sourceName}${fallback}`;
}

function renderResults(data) {
  updateMetaLine(data);
  if (!data.results.length) {
    renderEmpty(data.query || "当前查询");
    return;
  }

  resultList.innerHTML = data.results.map(createClusterCard).join("");
}

async function runSearch(query, sort) {
  renderLoading();
  loadSponsoredAd(query);
  const params = new URLSearchParams({
    query: query || "",
    sort,
    page: "1",
    page_size: "20"
  });

  try {
    const response = await fetch(`/api/search?${params.toString()}`);
    if (!response.ok) {
      throw new Error("search request failed");
    }

    const payload = await response.json();
    renderResults(payload.data);
  } catch (error) {
    updateMetaLine(null);
    resultList.innerHTML =
      '<article class="empty">搜索请求失败，请稍后重试。</article>';
  }
}

function updateDbStatusLabel(database) {
  if (!database) {
    dbStatusTag.textContent = "数据库状态: 未知";
    return;
  }

  if (!database.enabled) {
    dbStatusTag.textContent = "数据库状态: 未配置（当前使用样例模式）";
    return;
  }

  if (!database.ready) {
    dbStatusTag.textContent = "数据库状态: 不可用";
    return;
  }

  dbStatusTag.textContent = "数据库状态: 可用";
}

async function loadHealth() {
  try {
    const response = await fetch("/health");
    if (!response.ok) {
      throw new Error("health request failed");
    }
    const payload = await response.json();
    updateDbStatusLabel(payload.data?.database);
  } catch (error) {
    updateDbStatusLabel(null);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  runSearch(queryInput.value.trim(), sortSelect.value);
});

quickTags.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-q]");
  if (!button) {
    return;
  }
  const keyword = button.getAttribute("data-q") || "";
  queryInput.value = keyword;
  runSearch(keyword, sortSelect.value);
});

window.addEventListener("DOMContentLoaded", () => {
  loadHealth();
  queryInput.value = DEFAULT_QUERY;
  runSearch(DEFAULT_QUERY, sortSelect.value);
});

if (searchAdSlot) {
  searchAdSlot.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-sponsored-link]");
    if (!link) {
      return;
    }
    trackSponsoredClick();
  });
}
