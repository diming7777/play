const TOKEN_STORAGE_KEY = "private_agg_auth_token";

const dbChip = document.querySelector("#db-chip");
const authChip = document.querySelector("#auth-chip");
const authTokenInput = document.querySelector("#auth-token");
const saveAuthButton = document.querySelector("#save-auth");
const clearAuthButton = document.querySelector("#clear-auth");

const createForm = document.querySelector("#create-form");
const createResult = document.querySelector("#create-result");
const sourceList = document.querySelector("#source-list");
const refreshButton = document.querySelector("#refresh");
const syncAllButton = document.querySelector("#sync-all");
const syncDueButton = document.querySelector("#sync-due");
const validateFeedButton = document.querySelector("#validate-feed");
const discoverUrlInput = document.querySelector("#discover-url");
const discoverSourceButton = document.querySelector("#discover-source");
const discoverCreateButton = document.querySelector("#discover-create");
const discoverSkipExisting = document.querySelector("#discover-skip-existing");
const discoverSyncAfterCreate = document.querySelector("#discover-sync-after-create");
const batchFormatSelect = document.querySelector("#batch-format");
const batchLimitInput = document.querySelector("#batch-limit");
const batchValidateBeforeCreate = document.querySelector("#batch-validate-before-create");
const batchSkipExisting = document.querySelector("#batch-skip-existing");
const batchSyncAfterCreate = document.querySelector("#batch-sync-after-create");
const batchInput = document.querySelector("#batch-input");
const batchValidateButton = document.querySelector("#batch-validate");
const batchCreateButton = document.querySelector("#batch-create");
const batchResult = document.querySelector("#batch-result");
const discoverBatchLimitInput = document.querySelector("#discover-batch-limit");
const discoverBatchSkipExisting = document.querySelector("#discover-batch-skip-existing");
const discoverBatchSyncAfterCreate = document.querySelector("#discover-batch-sync-after-create");
const discoverBatchInput = document.querySelector("#discover-batch-input");
const discoverBatchFileInput = document.querySelector("#discover-batch-file");
const discoverBatchCreateButton = document.querySelector("#discover-batch-create");
const discoverBatchRetryFailedButton = document.querySelector("#discover-batch-retry-failed");
const discoverBatchRetryByCodeButton = document.querySelector("#discover-batch-retry-by-code");
const discoverBatchRetryTransientButton = document.querySelector("#discover-batch-retry-transient");
const discoverBatchFailedCodeSelect = document.querySelector("#discover-batch-failed-code");
const discoverBatchCodeHint = document.querySelector("#discover-batch-code-hint");
const discoverBatchExportFailedButton = document.querySelector("#discover-batch-export-failed");
const discoverBatchResult = document.querySelector("#discover-batch-result");
let discoverBatchRetryUrls = [];
let discoverBatchFailedRows = [];
const DISCOVER_BATCH_POLL_INTERVAL_MS = 1000;
const DISCOVER_BATCH_POLL_TIMEOUT_MS = 3 * 60 * 1000;

const FAILED_CODE_LABELS = {
  REMOTE_SOURCE_TIMEOUT: "远程站点超时，通常可稍后重试",
  REMOTE_SOURCE_FETCH_FAILED: "远程站点请求失败（可能限流/反爬/网关错误）",
  SOURCE_DISCOVER_NO_RECOMMENDED: "未探测到可用采集方式",
  INVALID_FEED_URL: "URL 格式无效，需为 http/https",
  INVALID_SOURCE_OPTIONS: "采集参数格式错误",
  INVALID_AUTH_HEADERS: "请求头 JSON 格式错误",
  REMOTE_SOURCE_DISALLOWED_HOST: "目标域名不在允许列表",
  REMOTE_SOURCE_FORBIDDEN_HOST: "目标域名被系统安全策略拦截"
};
const SOURCE_STATUS_CLASS_SET = new Set(["active", "paused", "success", "failed"]);

function escapeHtml(value) {
  const text = String(value ?? "");
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeStatusClass(value) {
  const text = String(value || "").trim().toLowerCase();
  return SOURCE_STATUS_CLASS_SET.has(text) ? text : "";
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

function setDbStatus(database) {
  if (!database) {
    dbChip.textContent = "数据库状态: 未知";
    return;
  }
  if (!database.enabled) {
    dbChip.textContent = "数据库状态: 未配置";
    return;
  }
  if (!database.ready) {
    dbChip.textContent = "数据库状态: 不可用";
    return;
  }
  dbChip.textContent = "数据库状态: 可用";
}

function setAuthState(data) {
  const auth = data?.auth || {};
  const mode = auth.mode || "optional";
  const authenticated = mode === "off" ? true : auth.authenticated === true;
  const role =
    mode === "off" && (auth.role || "guest") === "guest" ? "operator(鉴权关闭)" : auth.role || "guest";
  authChip.textContent = `认证状态: ${authenticated ? "已认证" : "未认证"} · 角色: ${role}`;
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

function printCreateResult(payload) {
  createResult.textContent = JSON.stringify(payload, null, 2);
}

function printBatchResult(payload) {
  batchResult.textContent = JSON.stringify(payload, null, 2);
}

function printDiscoverBatchResult(payload) {
  if (!discoverBatchResult) {
    return;
  }
  discoverBatchResult.textContent = JSON.stringify(payload, null, 2);
}

function normalizeFailedCode(codeInput) {
  const raw = String(codeInput || "").trim() || "UNKNOWN_ERROR";
  if (raw.startsWith("REMOTE_SOURCE_FETCH_FAILED")) {
    return "REMOTE_SOURCE_FETCH_FAILED";
  }
  return raw;
}

function isTransientFailedCode(codeInput) {
  const code = normalizeFailedCode(codeInput);
  return code === "REMOTE_SOURCE_TIMEOUT" || code === "REMOTE_SOURCE_FETCH_FAILED";
}

function extractFailedDiscoverBatchRows(payload) {
  const items = Array.isArray(payload?.data?.items) ? payload.data.items : [];
  const rows = [];
  const seen = new Set();
  for (const item of items) {
    if (item?.status !== "failed") {
      continue;
    }
    const websiteUrl = String(item?.website_url || "").trim();
    if (!websiteUrl) {
      continue;
    }
    const rawCode = String(item?.code || "UNKNOWN_ERROR").trim() || "UNKNOWN_ERROR";
    const code = normalizeFailedCode(rawCode);
    const key = `${websiteUrl}::${rawCode}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    rows.push({
      index: Number(item?.index || 0) || "",
      website_url: websiteUrl,
      raw_code: rawCode,
      code
    });
  }
  return rows;
}

function getSelectedFailedCode() {
  const raw = String(discoverBatchFailedCodeSelect?.value || "__ALL__").trim();
  return raw || "__ALL__";
}

function getFilteredFailedRows(selectedCode) {
  const code = String(selectedCode || "__ALL__").trim() || "__ALL__";
  if (code === "__ALL__") {
    return discoverBatchFailedRows.slice();
  }
  return discoverBatchFailedRows.filter((row) => String(row.code || "") === code);
}

function buildFailedCodeCounters(rows) {
  const counters = {};
  for (const row of rows) {
    const code = String(row?.code || "UNKNOWN_ERROR").trim() || "UNKNOWN_ERROR";
    counters[code] = Number(counters[code] || 0) + 1;
  }
  return counters;
}

function populateFailedCodeOptions(rows) {
  if (!discoverBatchFailedCodeSelect) {
    return;
  }
  const previousValue = getSelectedFailedCode();
  const counters = buildFailedCodeCounters(rows);
  const codes = Object.keys(counters).sort();
  discoverBatchFailedCodeSelect.innerHTML = "";
  const allOption = document.createElement("option");
  allOption.value = "__ALL__";
  allOption.textContent = "全部失败码";
  discoverBatchFailedCodeSelect.appendChild(allOption);
  for (const code of codes) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = `${code}（${counters[code]}）`;
    discoverBatchFailedCodeSelect.appendChild(option);
  }
  if (codes.includes(previousValue)) {
    discoverBatchFailedCodeSelect.value = previousValue;
  } else {
    discoverBatchFailedCodeSelect.value = "__ALL__";
  }
}

function renderFailedCodeHint() {
  if (!discoverBatchCodeHint) {
    return;
  }
  const selectedCode = getSelectedFailedCode();
  if (selectedCode === "__ALL__") {
    discoverBatchCodeHint.textContent = "显示全部失败码，可切换后按错误码重试";
    return;
  }
  const label = FAILED_CODE_LABELS[selectedCode] || "该错误码暂无内置说明";
  discoverBatchCodeHint.textContent = `${selectedCode}：${label}`;
}

function renderDiscoverBatchActionButtons() {
  const selectedCode = getSelectedFailedCode();
  const filteredRows = getFilteredFailedRows(selectedCode);
  const filteredFailedCount = filteredRows.length;
  const transientCount = discoverBatchFailedRows.filter((row) => isTransientFailedCode(row.code)).length;
  const failedCount = discoverBatchRetryUrls.length;
  if (discoverBatchRetryFailedButton) {
    discoverBatchRetryFailedButton.textContent =
      failedCount > 0 ? `仅重试失败项（${failedCount}）` : "仅重试失败项";
    discoverBatchRetryFailedButton.disabled = failedCount === 0;
  }
  if (discoverBatchRetryByCodeButton) {
    const selectedCodeLabel = selectedCode === "__ALL__" ? "当前筛选" : selectedCode;
    discoverBatchRetryByCodeButton.textContent =
      filteredFailedCount > 0
        ? `按错误码重试（${selectedCodeLabel}:${filteredFailedCount}）`
        : "按错误码重试";
    discoverBatchRetryByCodeButton.disabled = filteredFailedCount === 0;
  }
  if (discoverBatchRetryTransientButton) {
    discoverBatchRetryTransientButton.textContent =
      transientCount > 0 ? `仅重试网络类错误（${transientCount}）` : "仅重试网络类错误";
    discoverBatchRetryTransientButton.disabled = transientCount === 0;
  }
  if (discoverBatchExportFailedButton) {
    discoverBatchExportFailedButton.disabled = discoverBatchFailedRows.length === 0;
  }
  if (discoverBatchFailedCodeSelect) {
    discoverBatchFailedCodeSelect.disabled = discoverBatchFailedRows.length === 0;
  }
  renderFailedCodeHint();
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (text.includes(",") || text.includes("\"") || text.includes("\n") || text.includes("\r")) {
    return `"${text.replace(/"/g, "\"\"")}"`;
  }
  return text;
}

function downloadTextFile(filename, text, contentType) {
  const blob = new Blob([text], { type: contentType || "text/plain;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

function buildFailedRowsCsv(rows) {
  const headers = ["index", "website_url", "code", "raw_code"];
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        escapeCsvCell(row.index),
        escapeCsvCell(row.website_url),
        escapeCsvCell(row.code),
        escapeCsvCell(row.raw_code)
      ].join(",")
    );
  }
  return lines.join("\n");
}

function buildFailedUrlText(rows) {
  return Array.from(
    new Set(
      rows
        .map((row) => String(row.website_url || "").trim())
        .filter(Boolean)
    )
  ).join("\n");
}

function parseDiscoverBatchFileText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) {
    return "";
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("#") && !line.startsWith("//"));
  if (lines.length === 0) {
    return "";
  }

  const hasCsvPattern = lines.some((line) => line.includes(","));
  if (hasCsvPattern) {
    const rows = lines.map((line) => line.split(",").map((cell) => cell.trim()));
    const header = rows[0].map((cell) => cell.toLowerCase());
    const headerUrlIndex = header.findIndex((cell) =>
      ["website_url", "url", "homepage_url", "site_url", "home_url", "feed_url"].includes(cell)
    );
    const startIndex = headerUrlIndex >= 0 ? 1 : 0;
    const fallbackIndex = rows[0].findIndex((cell) => /^https?:\/\//i.test(cell));
    const useIndex = headerUrlIndex >= 0 ? headerUrlIndex : fallbackIndex >= 0 ? fallbackIndex : 0;
    const urls = [];
    for (let i = startIndex; i < rows.length; i += 1) {
      const value = String(rows[i][useIndex] || rows[i][0] || "").trim();
      if (!value) {
        continue;
      }
      urls.push(value);
    }
    return Array.from(new Set(urls)).join("\n");
  }

  if (lines.length > 1) {
    return lines.join("\n");
  }

  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.join("\n");
}

function formatDateForFilename(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  const second = String(date.getSeconds()).padStart(2, "0");
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

function sleep(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function parseOptionalJsonObject(rawText, errorCode) {
  const text = String(rawText || "").trim();
  if (!text) {
    return {};
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(errorCode);
    }
    return parsed;
  } catch (error) {
    throw new Error(errorCode);
  }
}

function formField(name) {
  return createForm?.elements?.namedItem(name) || null;
}

function setFieldValue(name, value) {
  const field = formField(name);
  if (!field) {
    return;
  }
  field.value = value === null || value === undefined ? "" : String(value);
}

function applyDiscoveryToForm(discoverPayload) {
  const recommended = discoverPayload?.recommended;
  if (!recommended) {
    return;
  }

  setFieldValue("name", recommended.name);
  setFieldValue("website_domain", recommended.website_domain);
  setFieldValue("website_name", recommended.website_name);
  setFieldValue("merchant_name", recommended.merchant_name);
  setFieldValue("feed_url", recommended.feed_url);
  setFieldValue("source_type", recommended.source_type);
  setFieldValue("pull_interval_minutes", recommended.pull_interval_minutes || 60);

  const authHeaders = recommended.auth_headers || {};
  const sourceOptions = recommended.source_options || {};
  setFieldValue("auth_headers", Object.keys(authHeaders).length ? JSON.stringify(authHeaders) : "");
  setFieldValue(
    "source_options",
    Object.keys(sourceOptions).length ? JSON.stringify(sourceOptions) : ""
  );
}

function renderSources(connectors) {
  if (!Array.isArray(connectors) || connectors.length === 0) {
    sourceList.innerHTML = '<article class="empty">暂无连接器，请先创建一个。</article>';
    return;
  }

  sourceList.innerHTML = connectors
    .map((item) => {
      const id = Number(item?.id);
      const safeId = Number.isNaN(id) || id <= 0 ? "" : String(id);
      const statusClass = safeStatusClass(item?.status);
      const statusText = escapeHtml(item?.status || "--");
      const lastStatusClass = safeStatusClass(item?.last_status);
      const lastStatusText = escapeHtml(item?.last_status || "--");
      const sourceOptionsText = escapeHtml(JSON.stringify(item?.source_options || {}));
      const statusToggleText = item?.status === "active" ? "暂停连接器" : "恢复连接器";
      const lastErrorText = item?.last_error ? `<br />错误：${escapeHtml(item.last_error)}` : "";
      return `
        <article class="card">
          <div class="card-head">
            <h3 class="card-title">${escapeHtml(item?.name || "--")}</h3>
            <span class="status ${statusClass}">${statusText}</span>
          </div>
          <div class="meta">
            域名：${escapeHtml(item?.website_domain || "--")} · 商家：${escapeHtml(item?.merchant_name || "--")}<br />
            类型：${escapeHtml(item?.source_type || "--")} · 地址：${escapeHtml(item?.feed_url || "--")}<br />
            参数：${sourceOptionsText}<br />
            拉取间隔：${escapeHtml(item?.pull_interval_minutes ?? "--")} 分钟 · 上次拉取：${escapeHtml(fmtDate(item?.last_pulled_at))}<br />
            上次状态：<span class="status ${lastStatusClass}">${lastStatusText}</span>
            ${lastErrorText}
          </div>
          <div class="actions-row">
            <button type="button" data-action="sync" data-id="${safeId}">立即同步</button>
            <button type="button" data-action="toggle-status" data-id="${safeId}" data-status="${escapeHtml(item?.status || "")}">
              ${statusToggleText}
            </button>
            <button type="button" data-action="delete" data-id="${safeId}">删除连接器</button>
          </div>
        </article>
      `
    })
    .join("");
}

async function loadHealthAndAuth() {
  try {
    const health = await requestJson("/health");
    setDbStatus(health.data?.database);
  } catch (error) {
    setDbStatus(null);
  }

  try {
    const auth = await requestJson("/api/auth/whoami");
    setAuthState(auth.data);
  } catch (error) {
    setAuthState(null);
  }
}

async function refreshConnectors() {
  try {
    const payload = await requestJson("/api/source/connectors");
    renderSources(payload.data.connectors);
  } catch (error) {
    renderSources([]);
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "获取连接器失败" });
  }
}

function parseCreatePayload() {
  const formData = new FormData(createForm);
  const authHeaders = parseOptionalJsonObject(formData.get("auth_headers"), "INVALID_AUTH_HEADERS");
  const sourceOptions = parseOptionalJsonObject(
    formData.get("source_options"),
    "INVALID_SOURCE_OPTIONS"
  );

  return {
    name: String(formData.get("name") || "").trim(),
    website_domain: String(formData.get("website_domain") || "").trim(),
    website_name: String(formData.get("website_name") || "").trim(),
    merchant_name: String(formData.get("merchant_name") || "").trim(),
    source_type: String(formData.get("source_type") || "json_feed"),
    feed_url: String(formData.get("feed_url") || "").trim(),
    status: String(formData.get("status") || "active"),
    pull_interval_minutes: Number(formData.get("pull_interval_minutes") || 60),
    auth_headers: authHeaders,
    source_options: sourceOptions
  };
}

function parseBatchPayload() {
  const formData = new FormData(createForm);
  const authHeaders = parseOptionalJsonObject(formData.get("auth_headers"), "INVALID_AUTH_HEADERS");
  const sourceOptions = parseOptionalJsonObject(
    formData.get("source_options"),
    "INVALID_SOURCE_OPTIONS"
  );
  const rawLimit = Number(batchLimitInput.value || 200);

  return {
    format: String(batchFormatSelect.value || "auto"),
    records_text: String(batchInput.value || ""),
    defaults: {
      source_type: String(formData.get("source_type") || "json_feed"),
      status: String(formData.get("status") || "active"),
      pull_interval_minutes: Number(formData.get("pull_interval_minutes") || 60),
      auth_headers: authHeaders,
      source_options: sourceOptions
    },
    options: {
      limit: Number.isNaN(rawLimit) ? 200 : rawLimit,
      validate_before_create: batchValidateBeforeCreate.checked,
      skip_existing: batchSkipExisting.checked,
      sync_after_create: batchSyncAfterCreate.checked
    }
  };
}

function parseDiscoverPayload() {
  const websiteUrl = String(discoverUrlInput.value || "").trim();
  if (!websiteUrl) {
    throw new Error("INVALID_WEBSITE_URL");
  }

  const formData = new FormData(createForm);
  const authHeaders = parseOptionalJsonObject(formData.get("auth_headers"), "INVALID_AUTH_HEADERS");
  const sourceOptions = parseOptionalJsonObject(
    formData.get("source_options"),
    "INVALID_SOURCE_OPTIONS"
  );

  return {
    website_url: websiteUrl,
    name: String(formData.get("name") || "").trim(),
    website_domain: String(formData.get("website_domain") || "").trim(),
    website_name: String(formData.get("website_name") || "").trim(),
    merchant_name: String(formData.get("merchant_name") || "").trim(),
    pull_interval_minutes: Number(formData.get("pull_interval_minutes") || 60),
    status: String(formData.get("status") || "active"),
    auth_headers: authHeaders,
    source_options: sourceOptions
  };
}

function parseDiscoverBatchPayload(urlsTextOverride) {
  const urlsText = String(
    urlsTextOverride !== undefined ? urlsTextOverride : discoverBatchInput?.value || ""
  ).trim();
  if (!urlsText) {
    throw new Error("EMPTY_BATCH_RECORDS");
  }

  const formData = new FormData(createForm);
  const authHeaders = parseOptionalJsonObject(formData.get("auth_headers"), "INVALID_AUTH_HEADERS");
  const sourceOptions = parseOptionalJsonObject(
    formData.get("source_options"),
    "INVALID_SOURCE_OPTIONS"
  );
  const rawLimit = Number(discoverBatchLimitInput?.value || 100);

  return {
    urls_text: urlsText,
    defaults: {
      website_name: String(formData.get("website_name") || "").trim(),
      merchant_name: String(formData.get("merchant_name") || "").trim(),
      merchant_contact: String(formData.get("merchant_contact") || "").trim(),
      status: String(formData.get("status") || "active"),
      pull_interval_minutes: Number(formData.get("pull_interval_minutes") || 60),
      auth_headers: authHeaders,
      source_options: sourceOptions
    },
    options: {
      limit: Number.isNaN(rawLimit) ? 100 : rawLimit,
      skip_existing: discoverBatchSkipExisting ? discoverBatchSkipExisting.checked : true,
      sync_after_create: discoverBatchSyncAfterCreate ? discoverBatchSyncAfterCreate.checked : false
    }
  };
}

function setDiscoverActionsDisabled(disabled) {
  discoverSourceButton.disabled = disabled;
  if (discoverCreateButton) {
    discoverCreateButton.disabled = disabled;
  }
}

function setDiscoverBatchActionsDisabled(disabled) {
  if (discoverBatchCreateButton) {
    discoverBatchCreateButton.disabled = disabled;
  }
  if (discoverBatchRetryFailedButton) {
    discoverBatchRetryFailedButton.disabled = disabled || discoverBatchRetryUrls.length === 0;
  }
  if (discoverBatchRetryByCodeButton) {
    const selectedRows = getFilteredFailedRows(getSelectedFailedCode());
    discoverBatchRetryByCodeButton.disabled = disabled || selectedRows.length === 0;
  }
  if (discoverBatchRetryTransientButton) {
    const transientRows = discoverBatchFailedRows.filter((row) => isTransientFailedCode(row.code));
    discoverBatchRetryTransientButton.disabled = disabled || transientRows.length === 0;
  }
  if (discoverBatchExportFailedButton) {
    discoverBatchExportFailedButton.disabled = disabled || discoverBatchFailedRows.length === 0;
  }
  if (discoverBatchFailedCodeSelect) {
    discoverBatchFailedCodeSelect.disabled = disabled || discoverBatchFailedRows.length === 0;
  }
}

function printDiscoverBatchLocalError(error) {
  if (error?.message === "EMPTY_BATCH_RECORDS") {
    printDiscoverBatchResult({
      code: "EMPTY_BATCH_RECORDS",
      message: "请先输入至少一个网站 URL"
    });
    return true;
  }
  if (error?.message === "INVALID_AUTH_HEADERS") {
    printDiscoverBatchResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
    return true;
  }
  if (error?.message === "INVALID_SOURCE_OPTIONS") {
    printDiscoverBatchResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
    return true;
  }
  if (error?.message === "INVALID_JOB_ID") {
    printDiscoverBatchResult({ code: "INVALID_JOB_ID", message: "批量任务创建失败（无有效任务ID）" });
    return true;
  }
  return false;
}

async function runDiscoverBatchCreate(payload, runningMessage) {
  setDiscoverBatchActionsDisabled(true);
  printDiscoverBatchResult({ code: "RUNNING", message: runningMessage || "批量探测并创建中..." });
  try {
    const accepted = await requestJson("/api/source/connectors/discover-create/batch/async", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const jobId = String(accepted?.data?.job?.job_id || "").trim();
    if (!jobId) {
      throw new Error("INVALID_JOB_ID");
    }

    const startedAt = Date.now();
    let jobStatusPayload = null;
    while (Date.now() - startedAt < DISCOVER_BATCH_POLL_TIMEOUT_MS) {
      const polled = await requestJson(
        `/api/source/connectors/discover-create/batch/jobs/${encodeURIComponent(jobId)}`
      );
      const job = polled?.data?.job || {};
      const status = String(job.status || "").trim();
      if (status === "success") {
        jobStatusPayload = polled;
        break;
      }
      if (status === "failed") {
        const failedCode = String(job?.error?.code || "SOURCE_BATCH_JOB_FAILED");
        const failedMessage = String(job?.error?.message || "批量任务执行失败");
        const failedError = new Error(failedMessage);
        failedError.payload = {
          code: failedCode,
          message: failedMessage
        };
        throw failedError;
      }

      printDiscoverBatchResult({
        code: "RUNNING",
        message: `${runningMessage || "批量探测并创建中..."} 任务执行中`,
        data: {
          job_id: jobId,
          status: status || "pending",
          updated_at: job.updated_at || null
        }
      });
      await sleep(DISCOVER_BATCH_POLL_INTERVAL_MS);
    }

    if (!jobStatusPayload) {
      throw new Error("BATCH_JOB_TIMEOUT");
    }

    const result = {
      code: "OK",
      message: "source connectors discover-create batch finished",
      data: jobStatusPayload.data?.job?.result || {}
    };

    printDiscoverBatchResult(result);
    discoverBatchFailedRows = extractFailedDiscoverBatchRows(result);
    discoverBatchRetryUrls = Array.from(
      new Set(
        discoverBatchFailedRows
          .map((row) => String(row.website_url || "").trim())
          .filter(Boolean)
      )
    );
    populateFailedCodeOptions(discoverBatchFailedRows);
    renderDiscoverBatchActionButtons();
    await refreshConnectors();
  } catch (error) {
    if (printDiscoverBatchLocalError(error)) {
      return;
    }
    if (error?.message === "BATCH_JOB_TIMEOUT") {
      printDiscoverBatchResult({
        code: "BATCH_JOB_TIMEOUT",
        message: "批量任务轮询超时，请稍后重试或缩小批量规模"
      });
      return;
    }
    printDiscoverBatchResult(
      error.payload || { code: "REQUEST_FAILED", message: "批量探测并创建失败" }
    );
  } finally {
    setDiscoverBatchActionsDisabled(false);
    renderDiscoverBatchActionButtons();
  }
}

createForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  createResult.textContent = "提交中...";

  try {
    const payload = parseCreatePayload();
    const result = await requestJson("/api/source/connectors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    printCreateResult(result);
    createForm.reset();
    await refreshConnectors();
  } catch (error) {
    if (error.message === "INVALID_AUTH_HEADERS") {
      printCreateResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
      return;
    }
    if (error.message === "INVALID_SOURCE_OPTIONS") {
      printCreateResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
      return;
    }
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "创建失败" });
  }
});

sourceList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action][data-id]");
  if (!button) {
    return;
  }

  const action = button.getAttribute("data-action");
  const sourceId = button.getAttribute("data-id");
  if (!action || !sourceId) {
    return;
  }

  button.disabled = true;

  try {
    if (action === "sync") {
      createResult.textContent = `正在同步 #${sourceId} ...`;
      const payload = await requestJson(`/api/source/connectors/${sourceId}/sync`, {
        method: "POST"
      });
      printCreateResult(payload);
      await refreshConnectors();
      return;
    }

    if (action === "toggle-status") {
      const status = button.getAttribute("data-status");
      const nextStatus = status === "active" ? "paused" : "active";
      createResult.textContent = `正在更新 #${sourceId} 状态 -> ${nextStatus} ...`;
      const payload = await requestJson(
        `/api/source/connectors/${sourceId}/status/${nextStatus}`,
        { method: "POST" }
      );
      printCreateResult(payload);
      await refreshConnectors();
      return;
    }

    if (action === "delete") {
      const confirmDelete = window.confirm(`确认删除连接器 #${sourceId}？`);
      if (!confirmDelete) {
        return;
      }
      createResult.textContent = `正在删除 #${sourceId} ...`;
      const payload = await requestJson(`/api/source/connectors/${sourceId}`, {
        method: "DELETE"
      });
      printCreateResult(payload);
      await refreshConnectors();
    }
  } catch (error) {
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "操作失败" });
  } finally {
    button.disabled = false;
  }
});

refreshButton.addEventListener("click", async () => {
  await refreshConnectors();
});

syncAllButton.addEventListener("click", async () => {
  syncAllButton.disabled = true;
  createResult.textContent = "全量同步中...";
  try {
    const payload = await requestJson("/api/source/connectors/sync-all", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 30 })
    });
    printCreateResult(payload);
    await refreshConnectors();
  } catch (error) {
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "全量同步失败" });
  } finally {
    syncAllButton.disabled = false;
  }
});

syncDueButton.addEventListener("click", async () => {
  syncDueButton.disabled = true;
  createResult.textContent = "到期连接器同步中...";
  try {
    const payload = await requestJson("/api/source/connectors/sync-due", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 30 })
    });
    printCreateResult(payload);
    await refreshConnectors();
  } catch (error) {
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "到期同步失败" });
  } finally {
    syncDueButton.disabled = false;
  }
});

validateFeedButton.addEventListener("click", async () => {
  validateFeedButton.disabled = true;
  createResult.textContent = "验证中...";
  try {
    const payload = parseCreatePayload();
    const result = await requestJson("/api/source/connectors/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    printCreateResult(result);
  } catch (error) {
    if (error.message === "INVALID_AUTH_HEADERS") {
      printCreateResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
      return;
    }
    if (error.message === "INVALID_SOURCE_OPTIONS") {
      printCreateResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
      return;
    }
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "验证失败" });
  } finally {
    validateFeedButton.disabled = false;
  }
});

discoverSourceButton.addEventListener("click", async () => {
  setDiscoverActionsDisabled(true);
  createResult.textContent = "正在自动探测...";
  try {
    const payload = parseDiscoverPayload();
    const result = await requestJson("/api/source/connectors/discover", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    printCreateResult(result);
    applyDiscoveryToForm(result.data?.discover);
  } catch (error) {
    if (error.message === "INVALID_WEBSITE_URL") {
      printCreateResult({ code: "INVALID_WEBSITE_URL", message: "请先输入网站 URL" });
      return;
    }
    if (error.message === "INVALID_AUTH_HEADERS") {
      printCreateResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
      return;
    }
    if (error.message === "INVALID_SOURCE_OPTIONS") {
      printCreateResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
      return;
    }
    printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "自动探测失败" });
  } finally {
    setDiscoverActionsDisabled(false);
  }
});

if (discoverCreateButton) {
  discoverCreateButton.addEventListener("click", async () => {
    setDiscoverActionsDisabled(true);
    createResult.textContent = "正在探测并创建...";
    try {
      const payload = parseDiscoverPayload();
      payload.options = {
        skip_existing: discoverSkipExisting ? discoverSkipExisting.checked : true,
        sync_after_create: discoverSyncAfterCreate ? discoverSyncAfterCreate.checked : false
      };

      const result = await requestJson("/api/source/connectors/discover-create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      printCreateResult(result);
      applyDiscoveryToForm(result.data?.discover);
      await refreshConnectors();
    } catch (error) {
      if (error.message === "INVALID_WEBSITE_URL") {
        printCreateResult({ code: "INVALID_WEBSITE_URL", message: "请先输入网站 URL" });
        return;
      }
      if (error.message === "INVALID_AUTH_HEADERS") {
        printCreateResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
        return;
      }
      if (error.message === "INVALID_SOURCE_OPTIONS") {
        printCreateResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
        return;
      }
      printCreateResult(error.payload || { code: "REQUEST_FAILED", message: "探测并创建失败" });
    } finally {
      setDiscoverActionsDisabled(false);
    }
  });
}

batchValidateButton.addEventListener("click", async () => {
  batchValidateButton.disabled = true;
  printBatchResult({ code: "RUNNING", message: "批量预检中..." });
  try {
    const payload = parseBatchPayload();
    const result = await requestJson("/api/source/connectors/batch/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    printBatchResult(result);
  } catch (error) {
    if (error.message === "INVALID_AUTH_HEADERS") {
      printBatchResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
      return;
    }
    if (error.message === "INVALID_SOURCE_OPTIONS") {
      printBatchResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
      return;
    }
    printBatchResult(error.payload || { code: "REQUEST_FAILED", message: "批量预检失败" });
  } finally {
    batchValidateButton.disabled = false;
  }
});

batchCreateButton.addEventListener("click", async () => {
  batchCreateButton.disabled = true;
  printBatchResult({ code: "RUNNING", message: "批量创建中..." });
  try {
    const payload = parseBatchPayload();
    const result = await requestJson("/api/source/connectors/batch/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    printBatchResult(result);
    await refreshConnectors();
  } catch (error) {
    if (error.message === "INVALID_AUTH_HEADERS") {
      printBatchResult({ code: "INVALID_AUTH_HEADERS", message: "请求头 JSON 格式错误" });
      return;
    }
    if (error.message === "INVALID_SOURCE_OPTIONS") {
      printBatchResult({ code: "INVALID_SOURCE_OPTIONS", message: "采集参数 JSON 格式错误" });
      return;
    }
    printBatchResult(error.payload || { code: "REQUEST_FAILED", message: "批量创建失败" });
  } finally {
    batchCreateButton.disabled = false;
  }
});

if (discoverBatchCreateButton) {
  discoverBatchCreateButton.addEventListener("click", async () => {
    try {
      const payload = parseDiscoverBatchPayload();
      await runDiscoverBatchCreate(payload, "批量探测并创建中...");
    } catch (error) {
      if (!printDiscoverBatchLocalError(error)) {
        printDiscoverBatchResult({ code: "REQUEST_FAILED", message: "批量探测并创建失败" });
      }
    }
  });
}

if (discoverBatchRetryFailedButton) {
  discoverBatchRetryFailedButton.addEventListener("click", async () => {
    if (discoverBatchRetryUrls.length === 0) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前没有可重试的失败项"
      });
      return;
    }
    const urlsText = discoverBatchRetryUrls.join("\n");
    if (discoverBatchInput) {
      discoverBatchInput.value = urlsText;
    }
    try {
      const payload = parseDiscoverBatchPayload(urlsText);
      await runDiscoverBatchCreate(payload, "正在重试失败项...");
    } catch (error) {
      if (!printDiscoverBatchLocalError(error)) {
        printDiscoverBatchResult({ code: "REQUEST_FAILED", message: "重试失败项失败" });
      }
    }
  });
}

if (discoverBatchRetryByCodeButton) {
  discoverBatchRetryByCodeButton.addEventListener("click", async () => {
    const selectedCode = getSelectedFailedCode();
    const selectedRows = getFilteredFailedRows(selectedCode);
    if (selectedRows.length === 0) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前筛选下没有可重试的失败项"
      });
      return;
    }

    const urlsText = buildFailedUrlText(selectedRows);
    if (!urlsText) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前筛选下没有可重试 URL"
      });
      return;
    }

    if (discoverBatchInput) {
      discoverBatchInput.value = urlsText;
    }
    try {
      const payload = parseDiscoverBatchPayload(urlsText);
      const label = selectedCode === "__ALL__" ? "当前筛选" : selectedCode;
      await runDiscoverBatchCreate(payload, `按错误码重试中（${label}）...`);
    } catch (error) {
      if (!printDiscoverBatchLocalError(error)) {
        printDiscoverBatchResult({ code: "REQUEST_FAILED", message: "按错误码重试失败" });
      }
    }
  });
}

if (discoverBatchRetryTransientButton) {
  discoverBatchRetryTransientButton.addEventListener("click", async () => {
    const selectedRows = discoverBatchFailedRows.filter((row) => isTransientFailedCode(row.code));
    if (selectedRows.length === 0) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前没有可重试的网络类失败项"
      });
      return;
    }

    const urlsText = buildFailedUrlText(selectedRows);
    if (!urlsText) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前网络类失败项没有可重试 URL"
      });
      return;
    }

    if (discoverBatchInput) {
      discoverBatchInput.value = urlsText;
    }
    try {
      const payload = parseDiscoverBatchPayload(urlsText);
      await runDiscoverBatchCreate(payload, "仅重试网络类失败项中...");
    } catch (error) {
      if (!printDiscoverBatchLocalError(error)) {
        printDiscoverBatchResult({ code: "REQUEST_FAILED", message: "网络类失败项重试失败" });
      }
    }
  });
}

if (discoverBatchFailedCodeSelect) {
  discoverBatchFailedCodeSelect.addEventListener("change", () => {
    renderDiscoverBatchActionButtons();
  });
}

if (discoverBatchExportFailedButton) {
  discoverBatchExportFailedButton.addEventListener("click", () => {
    const selectedRows = getFilteredFailedRows(getSelectedFailedCode());
    if (selectedRows.length === 0) {
      printDiscoverBatchResult({
        code: "NO_FAILED_ITEMS",
        message: "当前没有失败项可导出"
      });
      return;
    }
    const timestamp = formatDateForFilename(new Date());
    const csvText = buildFailedRowsCsv(selectedRows);
    downloadTextFile(
      `discover-batch-failed-${timestamp}.csv`,
      csvText,
      "text/csv;charset=utf-8"
    );
    printDiscoverBatchResult({
      code: "EXPORTED",
      message: `已导出失败清单 CSV（${selectedRows.length} 条）`,
      data: {
        failed_urls_text: buildFailedUrlText(selectedRows)
      }
    });
  });
}

if (discoverBatchFileInput) {
  discoverBatchFileInput.addEventListener("change", async () => {
    const file = discoverBatchFileInput.files?.[0];
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      const normalizedText = parseDiscoverBatchFileText(text);
      if (!normalizedText) {
        printDiscoverBatchResult({
          code: "EMPTY_BATCH_RECORDS",
          message: "文件内容为空，未导入 URL"
        });
        return;
      }
      if (discoverBatchInput) {
        discoverBatchInput.value = normalizedText;
      }
      printDiscoverBatchResult({
        code: "LOADED_FILE",
        message: "已从文件导入 URL 列表",
        data: {
          filename: file.name,
          urls_count: normalizedText.split(/\r?\n/).filter(Boolean).length
        }
      });
    } catch (error) {
      printDiscoverBatchResult({
        code: "FILE_READ_FAILED",
        message: "读取文件失败"
      });
    } finally {
      discoverBatchFileInput.value = "";
    }
  });
}

saveAuthButton.addEventListener("click", async () => {
  saveToken(authTokenInput.value);
  await Promise.all([loadHealthAndAuth(), refreshConnectors()]);
});

clearAuthButton.addEventListener("click", async () => {
  authTokenInput.value = "";
  saveToken("");
  await Promise.all([loadHealthAndAuth(), refreshConnectors()]);
});

window.addEventListener("DOMContentLoaded", async () => {
  const savedToken = getSavedToken();
  authTokenInput.value = savedToken || "dev-operator-token";
  if (!savedToken) {
    saveToken(authTokenInput.value);
  }

  populateFailedCodeOptions([]);
  renderDiscoverBatchActionButtons();
  await Promise.all([loadHealthAndAuth(), refreshConnectors()]);
});
