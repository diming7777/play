import { hasDatabaseConfig, query as dbQuery } from "./db.js";
import { importProductsBatch } from "./importService.js";
import net from "node:net";
import { randomUUID } from "node:crypto";

const VALID_SOURCE_TYPES = new Set(["json_feed", "jsonld_page", "sitemap_jsonld", "html_listing"]);
const VALID_SOURCE_STATUSES = new Set(["active", "paused"]);
const VALID_BATCH_FORMATS = new Set(["auto", "json", "csv"]);
const DEFAULT_BATCH_LIMIT = 200;
const MAX_BATCH_LIMIT = 500;
const RAW_BLOCK_PRIVATE = String(process.env.SOURCE_BLOCK_PRIVATE_NETWORKS || "").trim().toLowerCase();
const BLOCK_PRIVATE_REMOTE =
  RAW_BLOCK_PRIVATE === "on" ||
  (RAW_BLOCK_PRIVATE === "" && String(process.env.NODE_ENV || "").trim().toLowerCase() === "production");
const ALLOWED_SOURCE_HOSTS = new Set(
  String(process.env.SOURCE_ALLOWED_HOSTS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
);
const WORKER_ENABLED = String(process.env.SOURCE_SYNC_WORKER || "on").trim().toLowerCase() !== "off";
const WORKER_TICK_SECONDS = Math.max(
  20,
  Math.min(3600, Number.parseInt(String(process.env.SOURCE_SYNC_TICK_SECONDS || "60"), 10) || 60)
);
const WORKER_BATCH_SIZE = Math.max(
  1,
  Math.min(100, Number.parseInt(String(process.env.SOURCE_SYNC_BATCH_SIZE || "20"), 10) || 20)
);
const WORKER_FAIL_COOLDOWN_SECONDS = Math.max(
  30,
  Math.min(86400, Number.parseInt(String(process.env.SOURCE_SYNC_FAIL_COOLDOWN_SECONDS || "300"), 10) || 300)
);
const DISCOVER_MAX_FEED_CANDIDATES = 8;
const DISCOVER_MAX_SITEMAP_CANDIDATES = 4;
const DISCOVER_MAX_HTML_LISTING_CANDIDATES = 3;
const SOURCE_BATCH_JOB_MAX = Math.max(
  20,
  Math.min(1000, Number.parseInt(String(process.env.SOURCE_BATCH_JOB_MAX || "200"), 10) || 200)
);
const SOURCE_BATCH_JOB_MAX_CONCURRENT = Math.max(
  1,
  Math.min(50, Number.parseInt(String(process.env.SOURCE_BATCH_JOB_MAX_CONCURRENT || "3"), 10) || 3)
);
const SOURCE_BATCH_JOB_TTL_MS = Math.max(
  5 * 60 * 1000,
  Math.min(
    7 * 24 * 60 * 60 * 1000,
    Number.parseInt(String(process.env.SOURCE_BATCH_JOB_TTL_MS || String(24 * 60 * 60 * 1000)), 10) ||
      24 * 60 * 60 * 1000
  )
);
const SOURCE_FETCH_USER_AGENT =
  String(
    process.env.SOURCE_FETCH_USER_AGENT ||
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36"
  ).trim() ||
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";
const SOURCE_FETCH_ACCEPT_LANGUAGE =
  String(process.env.SOURCE_FETCH_ACCEPT_LANGUAGE || "zh-CN,zh;q=0.9,en;q=0.8").trim() ||
  "zh-CN,zh;q=0.9,en;q=0.8";

let sourceWorkerTimer = null;
let sourceWorkerBusy = false;

function ensureDatabaseReady() {
  if (!hasDatabaseConfig()) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }
}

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

function optionalNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const normalized = String(value).replace(/,/g, "").trim();
  const num = Number(normalized);
  if (Number.isNaN(num)) {
    return null;
  }
  return num;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toObject(value, label) {
  if (value === null || value === undefined) {
    return {};
  }
  if (!isPlainObject(value)) {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
  return value;
}

function parseObjectField(value, label) {
  if (value === null || value === undefined || value === "") {
    return {};
  }
  if (isPlainObject(value)) {
    return value;
  }
  if (typeof value !== "string") {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }

  try {
    const parsed = JSON.parse(value);
    if (!isPlainObject(parsed)) {
      throw new Error(`INVALID_${label.toUpperCase()}`);
    }
    return parsed;
  } catch (error) {
    if (String(error?.message || "").startsWith("INVALID_")) {
      throw error;
    }
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
}

function sanitizeHeaders(input) {
  const obj = toObject(input, "auth_headers");
  const headers = {};

  for (const [key, rawValue] of Object.entries(obj)) {
    const headerName = String(key || "").trim();
    if (!headerName) {
      continue;
    }
    headers[headerName] = String(rawValue ?? "").trim();
  }

  return headers;
}

function normalizeSourceOptions(input, sourceType) {
  const raw = toObject(input, "source_options");
  const options = { ...raw };

  if ("allow_private" in raw) {
    options.allow_private = raw.allow_private === true;
  }

  if (sourceType === "sitemap_jsonld") {
    const maxUrls = Number.parseInt(String(raw.max_urls ?? "20"), 10);
    options.max_urls = Number.isNaN(maxUrls) ? 20 : Math.max(1, Math.min(200, maxUrls));
    if ("allow_cross_domain" in raw) {
      options.allow_cross_domain = raw.allow_cross_domain === true;
    }
  }

  if (sourceType === "html_listing") {
    const maxItems = Number.parseInt(String(raw.max_items ?? "80"), 10);
    options.max_items = Number.isNaN(maxItems) ? 80 : Math.max(1, Math.min(300, maxItems));
    const maxPages = Number.parseInt(String(raw.max_pages ?? "1"), 10);
    options.max_pages = Number.isNaN(maxPages) ? 1 : Math.max(1, Math.min(20, maxPages));
    if ("currency" in raw) {
      options.currency = optionalText(raw.currency);
    }
  }

  return options;
}

function normalizeSourceType(value) {
  const text = String(value || "").trim().toLowerCase() || "json_feed";
  if (!VALID_SOURCE_TYPES.has(text)) {
    throw new Error("INVALID_SOURCE_TYPE");
  }
  return text;
}

function normalizeSourceStatus(value) {
  const text = String(value || "").trim().toLowerCase() || "active";
  if (!VALID_SOURCE_STATUSES.has(text)) {
    throw new Error("INVALID_SOURCE_STATUS");
  }
  return text;
}

function normalizePullInterval(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (Number.isNaN(parsed)) {
    return 60;
  }
  return Math.max(5, Math.min(1440, parsed));
}

function normalizeFeedUrl(value) {
  const text = mustText(value, "feed_url");
  let parsed;
  try {
    parsed = new URL(text);
  } catch (error) {
    throw new Error("INVALID_FEED_URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("INVALID_FEED_URL");
  }
  return parsed.toString();
}

function normalizeBatchLimit(value) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (Number.isNaN(parsed)) {
    return DEFAULT_BATCH_LIMIT;
  }
  return Math.max(1, Math.min(MAX_BATCH_LIMIT, parsed));
}

function normalizeBatchFormat(value, recordsText) {
  const normalized = String(value || "auto").trim().toLowerCase() || "auto";
  if (!VALID_BATCH_FORMATS.has(normalized)) {
    throw new Error("INVALID_BATCH_FORMAT");
  }
  if (normalized !== "auto") {
    return normalized;
  }

  const text = String(recordsText || "").trim();
  if (!text) {
    return "json";
  }
  return text.startsWith("{") || text.startsWith("[") ? "json" : "csv";
}

function normalizeBatchOptions(optionsInput) {
  const options = toObject(optionsInput, "batch_options");
  return {
    validate_before_create: options.validate_before_create !== false,
    skip_existing: options.skip_existing !== false,
    sync_after_create: options.sync_after_create === true,
    limit: normalizeBatchLimit(options.limit)
  };
}

function normalizeDiscoverBatchOptions(optionsInput) {
  const options = toObject(optionsInput, "discover_batch_options");
  return {
    skip_existing: options.skip_existing !== false,
    sync_after_create: options.sync_after_create === true,
    limit: normalizeBatchLimit(options.limit)
  };
}

function detectSourceTypeFromUrl(rawUrl) {
  const text = String(rawUrl || "").trim().toLowerCase();
  if (!text) {
    return "json_feed";
  }
  if (text.includes("sitemap") || text.endsWith(".xml")) {
    return "sitemap_jsonld";
  }
  if (text.endsWith(".html") || text.endsWith(".htm")) {
    return "jsonld_page";
  }
  return "json_feed";
}

function deriveDomainFromUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    return parsed.hostname.toLowerCase();
  } catch (error) {
    return null;
  }
}

function normalizeHostname(value) {
  const hostname = String(value || "").trim().toLowerCase();
  if (!hostname) {
    return "";
  }
  return hostname.endsWith(".") ? hostname.slice(0, -1) : hostname;
}

function ipv4ToInt(ipv4) {
  const parts = String(ipv4 || "")
    .split(".")
    .map((part) => Number.parseInt(part, 10));
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return null;
  }
  return (
    (parts[0] * 256 * 256 * 256) +
    (parts[1] * 256 * 256) +
    (parts[2] * 256) +
    parts[3]
  );
}

function isPrivateIpv4(ipv4) {
  const value = ipv4ToInt(ipv4);
  if (value === null) {
    return false;
  }

  const inRange = (from, to) => value >= from && value <= to;
  return (
    inRange(ipv4ToInt("0.0.0.0"), ipv4ToInt("0.255.255.255")) ||
    inRange(ipv4ToInt("10.0.0.0"), ipv4ToInt("10.255.255.255")) ||
    inRange(ipv4ToInt("100.64.0.0"), ipv4ToInt("100.127.255.255")) ||
    inRange(ipv4ToInt("127.0.0.0"), ipv4ToInt("127.255.255.255")) ||
    inRange(ipv4ToInt("169.254.0.0"), ipv4ToInt("169.254.255.255")) ||
    inRange(ipv4ToInt("172.16.0.0"), ipv4ToInt("172.31.255.255")) ||
    inRange(ipv4ToInt("192.168.0.0"), ipv4ToInt("192.168.255.255")) ||
    inRange(ipv4ToInt("224.0.0.0"), ipv4ToInt("255.255.255.255"))
  );
}

function isPrivateIpv6(ipv6) {
  const value = String(ipv6 || "").toLowerCase();
  if (!value) {
    return false;
  }
  if (value === "::1" || value === "::") {
    return true;
  }
  if (value.startsWith("fc") || value.startsWith("fd")) {
    return true;
  }
  if (
    value.startsWith("fe8") ||
    value.startsWith("fe9") ||
    value.startsWith("fea") ||
    value.startsWith("feb")
  ) {
    return true;
  }

  const ipv4Mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4Mapped) {
    return isPrivateIpv4(ipv4Mapped[1]);
  }

  return false;
}

function hostAllowedByAllowlist(hostname) {
  if (ALLOWED_SOURCE_HOSTS.size === 0) {
    return true;
  }
  if (ALLOWED_SOURCE_HOSTS.has(hostname)) {
    return true;
  }
  for (const allowHost of ALLOWED_SOURCE_HOSTS) {
    if (hostname.endsWith(`.${allowHost}`)) {
      return true;
    }
  }
  return false;
}

function isPrivateHost(hostname) {
  if (!hostname) {
    return true;
  }
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return true;
  }

  const ipType = net.isIP(hostname);
  if (ipType === 4) {
    return isPrivateIpv4(hostname);
  }
  if (ipType === 6) {
    return isPrivateIpv6(hostname);
  }
  return false;
}

function assertRemoteUrlAllowed(rawUrl, options) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch (error) {
    throw new Error("INVALID_FEED_URL");
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (!hostAllowedByAllowlist(hostname)) {
    throw new Error("REMOTE_SOURCE_DISALLOWED_HOST");
  }

  if (BLOCK_PRIVATE_REMOTE && options?.allow_private !== true && isPrivateHost(hostname)) {
    throw new Error("REMOTE_SOURCE_FORBIDDEN_HOST");
  }

  return parsed.toString();
}

function toNormalizedKey(key) {
  return String(key || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function normalizeRecordKeys(record) {
  const source = toObject(record, "batch_record");
  const normalized = {};
  for (const [key, value] of Object.entries(source)) {
    const normalizedKey = toNormalizedKey(key);
    if (!normalizedKey) {
      continue;
    }
    normalized[normalizedKey] = value;
  }
  return normalized;
}

function pickField(record, keys) {
  for (const key of keys) {
    if (!(key in record)) {
      continue;
    }
    const value = record[key];
    if (value === null || value === undefined) {
      continue;
    }
    return value;
  }
  return undefined;
}

function parseCsvLine(line) {
  const cells = [];
  let current = "";
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
        continue;
      }
      quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }

  cells.push(current.trim());
  return cells;
}

function parseCsvRecords(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error("EMPTY_BATCH_RECORDS");
  }

  const headers = parseCsvLine(lines[0]).map((header) => toNormalizedKey(header));
  if (headers.every((header) => !header)) {
    throw new Error("INVALID_BATCH_HEADERS");
  }

  const records = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    const row = {};
    for (let idx = 0; idx < headers.length; idx += 1) {
      const key = headers[idx];
      if (!key) {
        continue;
      }
      row[key] = cells[idx] ?? "";
    }
    records.push(row);
  }
  return records;
}

function parseJsonRecords(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error("INVALID_BATCH_JSON");
  }

  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (!isPlainObject(parsed)) {
    throw new Error("INVALID_BATCH_PAYLOAD");
  }

  if (Array.isArray(parsed.records)) {
    return parsed.records;
  }
  if (Array.isArray(parsed.connectors)) {
    return parsed.connectors;
  }
  if (Array.isArray(parsed.sources)) {
    return parsed.sources;
  }

  throw new Error("INVALID_BATCH_PAYLOAD");
}

function parseBatchRecords(payload) {
  if (Array.isArray(payload?.records)) {
    if (payload.records.length === 0) {
      throw new Error("EMPTY_BATCH_RECORDS");
    }
    return payload.records;
  }

  const recordsText = String(payload?.records_text || "").trim();
  if (!recordsText) {
    throw new Error("EMPTY_BATCH_RECORDS");
  }

  const format = normalizeBatchFormat(payload?.format, recordsText);
  if (format === "json") {
    return parseJsonRecords(recordsText);
  }
  if (format === "csv") {
    return parseCsvRecords(recordsText);
  }
  throw new Error("INVALID_BATCH_FORMAT");
}

function parseDiscoverBatchRecords(payload) {
  function toNormalizedUrlList(urls) {
    return toUniqueUrls(
      urls
        .map((item) => String(item || "").trim())
        .filter(Boolean)
        .filter((item) => !item.startsWith("#") && !item.startsWith("//"))
    );
  }

  if (Array.isArray(payload?.website_urls)) {
    const urls = toNormalizedUrlList(payload.website_urls);
    if (urls.length === 0) {
      throw new Error("EMPTY_BATCH_RECORDS");
    }
    return urls;
  }

  if (Array.isArray(payload?.records)) {
    if (payload.records.length === 0) {
      throw new Error("EMPTY_BATCH_RECORDS");
    }
    return payload.records;
  }

  const urlsText = String(payload?.urls_text || "").trim();
  if (urlsText) {
    const lines = urlsText
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
      .filter((item) => !item.startsWith("#") && !item.startsWith("//"));
    const rows = lines.length > 1 ? lines : urlsText.split(",").map((item) => item.trim());
    const urls = toNormalizedUrlList(rows);
    if (urls.length === 0) {
      throw new Error("EMPTY_BATCH_RECORDS");
    }
    return urls;
  }

  const recordsText = String(payload?.records_text || "").trim();
  if (!recordsText) {
    throw new Error("EMPTY_BATCH_RECORDS");
  }

  const format = normalizeBatchFormat(payload?.format, recordsText);
  if (format === "json") {
    return parseJsonRecords(recordsText);
  }
  if (format === "csv") {
    return parseCsvRecords(recordsText);
  }
  throw new Error("INVALID_BATCH_FORMAT");
}

function normalizeBatchDefaults(defaultsInput) {
  const defaults = toObject(defaultsInput, "batch_defaults");
  const normalized = normalizeRecordKeys(defaults);

  return {
    source_type: normalizeSourceType(
      pickField(normalized, ["source_type", "type"]) || "json_feed"
    ),
    status: normalizeSourceStatus(pickField(normalized, ["status"]) || "active"),
    pull_interval_minutes: normalizePullInterval(
      pickField(normalized, ["pull_interval_minutes", "interval_minutes", "interval"])
    ),
    auth_headers: sanitizeHeaders(
      parseObjectField(pickField(normalized, ["auth_headers", "headers"]), "auth_headers")
    ),
    source_options: normalizeSourceOptions(
      parseObjectField(pickField(normalized, ["source_options", "options"]), "source_options"),
      normalizeSourceType(pickField(normalized, ["source_type", "type"]) || "json_feed")
    )
  };
}

function normalizeDiscoverBatchDefaults(defaultsInput) {
  const defaults = toObject(defaultsInput, "discover_batch_defaults");
  const normalized = normalizeRecordKeys(defaults);
  return {
    name: optionalText(pickField(normalized, ["name", "source_name", "connector_name"])),
    website_domain:
      optionalText(pickField(normalized, ["website_domain", "domain", "site_domain"]))?.toLowerCase() ||
      null,
    website_name: optionalText(pickField(normalized, ["website_name", "site_name", "site_title"])),
    merchant_name: optionalText(pickField(normalized, ["merchant_name", "merchant"])),
    merchant_contact: optionalText(pickField(normalized, ["merchant_contact", "contact"])),
    status: normalizeSourceStatus(pickField(normalized, ["status"]) || "active"),
    pull_interval_minutes: normalizePullInterval(
      pickField(normalized, ["pull_interval_minutes", "interval_minutes", "interval"])
    ),
    auth_headers: sanitizeHeaders(
      parseObjectField(pickField(normalized, ["auth_headers", "headers"]), "auth_headers")
    ),
    source_options: parseObjectField(
      pickField(normalized, ["source_options", "options"]),
      "source_options"
    )
  };
}

function buildBatchConnectorPayload(recordInput, defaults) {
  const record = normalizeRecordKeys(recordInput);
  const feedUrl = normalizeFeedUrl(pickField(record, ["feed_url", "url", "source_url"]));
  const sourceType = normalizeSourceType(
    pickField(record, ["source_type", "type"]) || defaults.source_type || detectSourceTypeFromUrl(feedUrl)
  );
  const status = normalizeSourceStatus(pickField(record, ["status"]) || defaults.status || "active");
  const pullIntervalMinutes = normalizePullInterval(
    pickField(record, ["pull_interval_minutes", "interval_minutes", "interval"]) ??
      defaults.pull_interval_minutes
  );
  const websiteDomain =
    optionalText(pickField(record, ["website_domain", "domain", "site_domain"]))?.toLowerCase() ||
    deriveDomainFromUrl(feedUrl);
  if (!websiteDomain) {
    throw new Error("INVALID_WEBSITE_DOMAIN");
  }

  const websiteName = optionalText(
    pickField(record, ["website_name", "site_name", "site_title"]) ||
      pickField(record, ["name", "source_name"])
  );
  const merchantName = optionalText(pickField(record, ["merchant_name", "merchant"]));
  const merchantContact = optionalText(pickField(record, ["merchant_contact", "contact"]));
  const name =
    optionalText(pickField(record, ["name", "source_name", "connector_name"])) ||
    websiteName ||
    websiteDomain;

  const authHeadersInput = pickField(record, [
    "auth_headers",
    "auth_headers_json",
    "headers"
  ]);
  const sourceOptionsInput = pickField(record, [
    "source_options",
    "source_options_json",
    "options"
  ]);
  const authHeaders =
    authHeadersInput === undefined
      ? defaults.auth_headers
      : sanitizeHeaders(parseObjectField(authHeadersInput, "auth_headers"));
  const sourceOptions =
    sourceOptionsInput === undefined
      ? normalizeSourceOptions(defaults.source_options, sourceType)
      : normalizeSourceOptions(parseObjectField(sourceOptionsInput, "source_options"), sourceType);

  return {
    name,
    website_domain: websiteDomain,
    website_name: websiteName,
    merchant_name: merchantName,
    merchant_contact: merchantContact,
    source_type: sourceType,
    feed_url: feedUrl,
    status,
    pull_interval_minutes: pullIntervalMinutes,
    auth_headers: authHeaders,
    source_options: sourceOptions
  };
}

function buildDiscoverCreatePayloadForRecord(recordInput, defaults, options) {
  let normalizedRecord = {};
  let websiteUrl = null;

  if (typeof recordInput === "string") {
    websiteUrl = normalizeFeedUrl(recordInput);
  } else if (isPlainObject(recordInput)) {
    normalizedRecord = normalizeRecordKeys(recordInput);
    websiteUrl = normalizeFeedUrl(
      pickField(normalizedRecord, [
        "website_url",
        "homepage_url",
        "url",
        "site_url",
        "home_url",
        "feed_url"
      ])
    );
  } else {
    throw new Error("INVALID_BATCH_RECORD");
  }

  const status = normalizeSourceStatus(
    pickField(normalizedRecord, ["status"]) || defaults.status || "active"
  );
  const pullIntervalMinutes = normalizePullInterval(
    pickField(normalizedRecord, ["pull_interval_minutes", "interval_minutes", "interval"]) ??
      defaults.pull_interval_minutes
  );
  const websiteDomain =
    optionalText(pickField(normalizedRecord, ["website_domain", "domain", "site_domain"]))?.toLowerCase() ||
    defaults.website_domain;
  const websiteName =
    optionalText(
      pickField(normalizedRecord, ["website_name", "site_name", "site_title"]) ||
        pickField(normalizedRecord, ["name", "source_name"])
    ) || defaults.website_name;
  const merchantName =
    optionalText(pickField(normalizedRecord, ["merchant_name", "merchant"])) || defaults.merchant_name;
  const merchantContact =
    optionalText(pickField(normalizedRecord, ["merchant_contact", "contact"])) || defaults.merchant_contact;
  const name =
    optionalText(pickField(normalizedRecord, ["name", "source_name", "connector_name"])) ||
    defaults.name;

  const authHeadersInput = pickField(normalizedRecord, [
    "auth_headers",
    "auth_headers_json",
    "headers"
  ]);
  const sourceOptionsInput = pickField(normalizedRecord, [
    "source_options",
    "source_options_json",
    "options"
  ]);
  const recordHeaders =
    authHeadersInput === undefined
      ? {}
      : sanitizeHeaders(parseObjectField(authHeadersInput, "auth_headers"));
  const recordSourceOptions =
    sourceOptionsInput === undefined
      ? {}
      : parseObjectField(sourceOptionsInput, "source_options");

  return {
    website_url: websiteUrl,
    name,
    website_domain: websiteDomain,
    website_name: websiteName,
    merchant_name: merchantName,
    merchant_contact: merchantContact,
    status,
    pull_interval_minutes: pullIntervalMinutes,
    auth_headers: {
      ...defaults.auth_headers,
      ...recordHeaders
    },
    source_options: {
      ...defaults.source_options,
      ...recordSourceOptions
    },
    options: {
      skip_existing: options.skip_existing,
      sync_after_create: options.sync_after_create
    }
  };
}

function mapSourceRow(row) {
  return {
    id: Number(row.id),
    name: row.name,
    website_domain: row.website_domain,
    website_name: row.website_name,
    merchant_name: row.merchant_name,
    merchant_contact: row.merchant_contact,
    source_type: row.source_type,
    feed_url: row.feed_url,
    auth_headers: row.auth_headers_json || {},
    source_options: row.source_options_json || {},
    status: row.status,
    pull_interval_minutes: Number(row.pull_interval_minutes || 60),
    last_pulled_at: row.last_pulled_at,
    last_status: row.last_status,
    last_error: row.last_error,
    updated_at: row.updated_at
  };
}

function toIsoNow() {
  return new Date().toISOString();
}

function mapSourceBatchJobRow(row) {
  const request = row?.request_json && typeof row.request_json === "object" ? row.request_json : {};
  const result = row?.result_json && typeof row.result_json === "object" ? row.result_json : null;
  const errorCode = optionalText(row?.error_code);
  const errorMessage = optionalText(row?.error_message);
  return {
    job_id: row.job_id,
    job_type: row.job_type,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    started_at: row.started_at,
    finished_at: row.finished_at,
    error: errorCode || errorMessage ? { code: errorCode, message: errorMessage } : null,
    request,
    result
  };
}

async function pruneSourceBatchJobs() {
  const cutoffIso = new Date(Date.now() - SOURCE_BATCH_JOB_TTL_MS).toISOString();
  await dbQuery(
    `
      UPDATE source_batch_jobs
      SET status = 'failed',
          error_code = 'SOURCE_BATCH_JOB_STALE',
          error_message = 'batch job stale after process restart',
          finished_at = NOW(),
          updated_at = NOW()
      WHERE status IN ('pending', 'running')
        AND created_at < $1::timestamptz
    `,
    [cutoffIso]
  );

  await dbQuery(
    `
      DELETE FROM source_batch_jobs
      WHERE status IN ('success', 'failed')
        AND updated_at < $1::timestamptz
    `,
    [cutoffIso]
  );

  await dbQuery(
    `
      WITH overflow_jobs AS (
        SELECT job_id
        FROM source_batch_jobs
        WHERE status IN ('success', 'failed')
        ORDER BY created_at DESC
        OFFSET $1
      )
      DELETE FROM source_batch_jobs
      WHERE job_id IN (SELECT job_id FROM overflow_jobs)
    `,
    [SOURCE_BATCH_JOB_MAX]
  );
}

async function createSourceBatchJob(jobType, request, runner) {
  await pruneSourceBatchJobs();
  const concurrentResult = await dbQuery(
    `
      SELECT COUNT(*)::int AS total
      FROM source_batch_jobs
      WHERE status IN ('pending', 'running')
    `
  );
  const concurrentCount = Number(concurrentResult.rows[0]?.total || 0);
  if (concurrentCount >= SOURCE_BATCH_JOB_MAX_CONCURRENT) {
    throw new Error("SOURCE_BATCH_JOB_TOO_BUSY");
  }

  const jobId = randomUUID();
  const createdAt = toIsoNow();
  await dbQuery(
    `
      INSERT INTO source_batch_jobs (
        job_id,
        job_type,
        status,
        request_json,
        created_at,
        updated_at
      )
      VALUES ($1, $2, 'pending', $3::jsonb, NOW(), NOW())
    `,
    [jobId, jobType, JSON.stringify(request || {})]
  );

  setTimeout(async () => {
    try {
      await dbQuery(
        `
          UPDATE source_batch_jobs
          SET status = 'running',
              started_at = NOW(),
              updated_at = NOW()
          WHERE job_id = $1
        `,
        [jobId]
      );
    } catch (error) {
      console.error("[source-batch-job] failed to mark running:", String(error?.message || error));
      return;
    }

    try {
      const result = await runner();
      await dbQuery(
        `
          UPDATE source_batch_jobs
          SET status = 'success',
              result_json = $2::jsonb,
              error_code = NULL,
              error_message = NULL,
              finished_at = NOW(),
              updated_at = NOW()
          WHERE job_id = $1
        `,
        [jobId, JSON.stringify(result || {})]
      );
    } catch (error) {
      const errorCode = String(error?.message || "SOURCE_BATCH_JOB_FAILED");
      await dbQuery(
        `
          UPDATE source_batch_jobs
          SET status = 'failed',
              error_code = $2,
              error_message = $3,
              finished_at = NOW(),
              updated_at = NOW()
          WHERE job_id = $1
        `,
        [jobId, errorCode, errorCode]
      );
    } finally {
      try {
        await pruneSourceBatchJobs();
      } catch (error) {
        // ignore prune failures
      }
    }
  }, 0);

  return {
    job_id: jobId,
    job_type: jobType,
    status: "pending",
    created_at: createdAt,
    updated_at: createdAt,
    started_at: null,
    finished_at: null,
    error: null,
    request: request || {},
    result: null
  };
}

function normalizeValidationSource(payload) {
  const sourceType = normalizeSourceType(payload?.source_type || "json_feed");
  const feedUrl = normalizeFeedUrl(payload?.feed_url);
  const headers = sanitizeHeaders(payload?.auth_headers);
  const options = normalizeSourceOptions(payload?.source_options, sourceType);
  const websiteDomain =
    optionalText(payload?.website_domain)?.toLowerCase() || deriveDomainFromUrl(feedUrl);
  const websiteName = optionalText(payload?.website_name) || "External Source";
  const merchantName = optionalText(payload?.merchant_name) || websiteName;
  const merchantContact = optionalText(payload?.merchant_contact);

  if (!websiteDomain) {
    throw new Error("INVALID_WEBSITE_DOMAIN");
  }

  return {
    id: 0,
    name: optionalText(payload?.name) || websiteName,
    website_domain: websiteDomain,
    website_name: websiteName,
    merchant_name: merchantName,
    merchant_contact: merchantContact,
    source_type: sourceType,
    feed_url: feedUrl,
    auth_headers: headers,
    source_options: options,
    status: "active",
    pull_interval_minutes: normalizePullInterval(payload?.pull_interval_minutes),
    last_pulled_at: null,
    last_status: null,
    last_error: null,
    updated_at: null
  };
}

function normalizeRecordWithFallbacks(record, source) {
  const websiteName = optionalText(record?.website?.name) || source.website_name || source.name;
  const websiteDomain = optionalText(record?.website?.domain) || source.website_domain;
  const merchantName =
    optionalText(record?.merchant?.name) || source.merchant_name || source.website_name || source.name;
  const merchantContact = optionalText(record?.merchant?.contact) || source.merchant_contact;

  const clusterInput = record?.cluster || {};
  const productInput = record?.product || {};
  const offerInput = record?.offer || {};
  const matchInput = record?.match || {};

  return {
    website: {
      name: mustText(websiteName, "website_name"),
      domain: mustText(websiteDomain, "website_domain")
    },
    merchant: {
      name: mustText(merchantName, "merchant_name"),
      contact: merchantContact
    },
    cluster: {
      canonical_title:
        optionalText(clusterInput.canonical_title) || mustText(productInput.title, "product_title"),
      brand: optionalText(clusterInput.brand) || optionalText(productInput.brand),
      model: optionalText(clusterInput.model) || optionalText(productInput.model),
      category: optionalText(clusterInput.category) || optionalText(productInput.category),
      confidence_score: Number(clusterInput.confidence_score ?? matchInput.score ?? 0.9)
    },
    product: {
      source_product_id: mustText(
        productInput.source_product_id || productInput.id || productInput.sku || offerInput.sku_code,
        "source_product_id"
      ),
      title: mustText(productInput.title, "product_title"),
      description: optionalText(productInput.description),
      image_urls: Array.isArray(productInput.image_urls)
        ? productInput.image_urls.map((item) => String(item))
        : Array.isArray(productInput.images)
          ? productInput.images.map((item) => String(item))
          : []
    },
    offer: {
      sku_code: optionalText(offerInput.sku_code || productInput.sku),
      list_price: Number(offerInput.list_price ?? productInput.list_price ?? 0),
      sale_price: Number(offerInput.sale_price ?? productInput.sale_price ?? 0),
      currency: optionalText(offerInput.currency || productInput.currency) || "CNY",
      stock: Number(offerInput.stock ?? productInput.stock ?? 0),
      product_url: mustText(
        offerInput.product_url || productInput.product_url || productInput.url,
        "product_url"
      )
    },
    match: {
      source: optionalText(matchInput.source) || "connector",
      score: Number(matchInput.score ?? 0.9)
    }
  };
}

function buildImportPayloadFromFeed(source, feedPayload) {
  const feedObject = toObject(feedPayload, "feed_payload");

  if (Array.isArray(feedObject.records)) {
    const normalizedRecords = feedObject.records.map((record) =>
      normalizeRecordWithFallbacks(record, source)
    );
    if (!normalizedRecords.length) {
      throw new Error("SOURCE_FEED_EMPTY");
    }
    return { records: normalizedRecords };
  }

  if (Array.isArray(feedObject.products)) {
    const website = toObject(feedObject.website, "feed_website");
    const merchant = toObject(feedObject.merchant, "feed_merchant");
    const records = feedObject.products.map((product) => ({
      website,
      merchant,
      cluster: {
        canonical_title: product.canonical_title,
        brand: product.brand,
        model: product.model,
        category: product.category,
        confidence_score: product.confidence_score
      },
      product: {
        source_product_id: product.source_product_id || product.id || product.sku,
        title: product.title,
        description: product.description,
        image_urls: Array.isArray(product.image_urls) ? product.image_urls : product.images
      },
      offer: {
        sku_code: product.sku_code || product.sku,
        list_price: product.list_price,
        sale_price: product.sale_price,
        currency: product.currency,
        stock: product.stock,
        product_url: product.product_url || product.url
      },
      match: {
        source: product.match_source || "connector",
        score: product.match_score ?? 0.9
      }
    }));

    const normalizedRecords = records.map((record) => normalizeRecordWithFallbacks(record, source));
    if (!normalizedRecords.length) {
      throw new Error("SOURCE_FEED_EMPTY");
    }
    return { records: normalizedRecords };
  }

  throw new Error("INVALID_FEED_FORMAT");
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractJsonLdBlocks(html) {
  const blocks = [];
  const pattern =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match = pattern.exec(html);
  while (match) {
    const raw = decodeHtmlEntities(String(match[1] || "").trim());
    if (raw) {
      blocks.push(raw);
    }
    match = pattern.exec(html);
  }
  return blocks;
}

function flattenJsonLdNodes(node, collector) {
  if (!node) {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      flattenJsonLdNodes(item, collector);
    }
    return;
  }
  if (typeof node !== "object") {
    return;
  }
  collector.push(node);

  if (Array.isArray(node["@graph"])) {
    for (const item of node["@graph"]) {
      flattenJsonLdNodes(item, collector);
    }
  }
  if (node.mainEntity) {
    flattenJsonLdNodes(node.mainEntity, collector);
  }
  if (node.itemListElement) {
    flattenJsonLdNodes(node.itemListElement, collector);
  }
}

function isProductNode(node) {
  const rawType = node?.["@type"];
  if (Array.isArray(rawType)) {
    return rawType.some((item) => String(item || "").toLowerCase() === "product");
  }
  return String(rawType || "").toLowerCase() === "product";
}

function toStringArray(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (value === null || value === undefined || value === "") {
    return [];
  }
  return [String(value)];
}

function pickOfferInfo(offersInput) {
  if (!offersInput) {
    return {};
  }
  const offers = Array.isArray(offersInput) ? offersInput : [offersInput];
  const first = offers.find((item) => item && typeof item === "object") || {};

  const availability = String(first.availability || "").toLowerCase();
  const inStock =
    availability.includes("instock") || availability.includes("preorder") ? 1 : 0;

  return {
    list_price: optionalNumber(first.highPrice),
    sale_price: optionalNumber(first.price ?? first.lowPrice ?? first.highPrice),
    currency: optionalText(first.priceCurrency),
    product_url: optionalText(first.url),
    stock: inStock
  };
}

function productNodeToRecord(node, pageUrl, source) {
  const title = optionalText(node.name);
  if (!title) {
    return null;
  }

  const brand =
    typeof node.brand === "object" ? optionalText(node.brand?.name) : optionalText(node.brand);
  const offerInfo = pickOfferInfo(node.offers);
  const urlFromNode = optionalText(node.url);
  const productUrl = offerInfo.product_url || urlFromNode || pageUrl;
  if (!productUrl) {
    return null;
  }

  return {
    website: {
      name: source.website_name || source.name,
      domain: source.website_domain
    },
    merchant: {
      name: source.merchant_name || source.website_name || source.name,
      contact: source.merchant_contact
    },
    cluster: {
      canonical_title: title,
      brand,
      model: optionalText(node.model) || optionalText(node.mpn),
      category: optionalText(node.category),
      confidence_score: 0.82
    },
    product: {
      source_product_id:
        optionalText(node.sku) ||
        optionalText(node.mpn) ||
        optionalText(node.productID) ||
        productUrl,
      title,
      description: optionalText(node.description),
      image_urls: toStringArray(node.image)
    },
    offer: {
      sku_code: optionalText(node.sku),
      list_price: offerInfo.list_price ?? offerInfo.sale_price ?? 0,
      sale_price: offerInfo.sale_price ?? offerInfo.list_price ?? 0,
      currency: offerInfo.currency || "CNY",
      stock: offerInfo.stock ?? 0,
      product_url: productUrl
    },
    match: {
      source: "jsonld",
      score: 0.82
    }
  };
}

function extractRecordsFromJsonLdHtml(html, pageUrl, source) {
  const blocks = extractJsonLdBlocks(html);
  if (blocks.length === 0) {
    throw new Error("JSONLD_NOT_FOUND");
  }

  const records = [];
  for (const block of blocks) {
    let parsed;
    try {
      parsed = JSON.parse(block);
    } catch (error) {
      continue;
    }
    const nodes = [];
    flattenJsonLdNodes(parsed, nodes);
    for (const node of nodes) {
      if (!isProductNode(node)) {
        continue;
      }
      const record = productNodeToRecord(node, pageUrl, source);
      if (record) {
        records.push(record);
      }
    }
  }

  if (records.length === 0) {
    throw new Error("JSONLD_PRODUCT_EMPTY");
  }
  return records;
}

function stripHtmlTags(value) {
  return decodeHtmlEntities(String(value || ""))
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseNumberFromText(value) {
  const text = String(value || "")
    .replace(/,/g, "")
    .trim();
  if (!text) {
    return null;
  }
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) {
    return null;
  }
  return optionalNumber(match[0]);
}

function parseCurrencyCodeFromText(value, fallbackCurrency) {
  const text = String(value || "");
  if (text.includes("¥") || text.includes("￥")) {
    return "CNY";
  }
  if (text.includes("$")) {
    return "USD";
  }
  if (text.includes("€")) {
    return "EUR";
  }
  if (text.includes("£")) {
    return "GBP";
  }
  return optionalText(fallbackCurrency) || "CNY";
}

function extractClassInnerHtml(html, className) {
  const regex = new RegExp(
    `<[^>]*class=["'][^"']*${className}[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`,
    "i"
  );
  const match = String(html || "").match(regex);
  if (!match || !match[1]) {
    return null;
  }
  return match[1];
}

function extractTitleFromListingBlock(blockHtml) {
  const itemTextHtml = extractClassInnerHtml(blockHtml, "item-text");
  if (itemTextHtml) {
    const title = stripHtmlTags(itemTextHtml);
    if (title) {
      return title;
    }
  }

  const titleAttrMatch = String(blockHtml || "").match(/\stitle=["']([^"']+)["']/i);
  if (titleAttrMatch && titleAttrMatch[1]) {
    const title = stripHtmlTags(titleAttrMatch[1]);
    if (title) {
      return title;
    }
  }

  const headingMatch = String(blockHtml || "").match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  if (headingMatch && headingMatch[1]) {
    const title = stripHtmlTags(headingMatch[1]);
    if (title) {
      return title;
    }
  }

  const altMatch = String(blockHtml || "").match(/<img[^>]*\salt=["']([^"']+)["'][^>]*>/i);
  if (altMatch && altMatch[1]) {
    const title = stripHtmlTags(altMatch[1]);
    if (title) {
      return title;
    }
  }

  return null;
}

function extractPriceTextFromListingBlock(blockHtml) {
  const classHtml = extractClassInnerHtml(blockHtml, "ribbon-item-price");
  if (classHtml) {
    const value = stripHtmlTags(classHtml);
    if (value) {
      return value;
    }
  }

  const dataPrice = String(blockHtml || "").match(/\sdata-price=["']([^"']+)["']/i);
  if (dataPrice && dataPrice[1]) {
    return stripHtmlTags(dataPrice[1]);
  }

  const inlineCurrency = String(blockHtml || "").match(/(?:¥|￥|\$|€|£)\s*-?\d+(?:\.\d+)?/);
  if (inlineCurrency) {
    return String(inlineCurrency[0] || "").trim();
  }

  return null;
}

function extractStockFromListingBlock(blockHtml) {
  const itemStockMatch = String(blockHtml || "").match(
    /class=["'][^"']*item-stock[^"']*["'][^>]*>[\s\S]*?class=["'][^"']*item-number[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
  );
  if (itemStockMatch && itemStockMatch[1]) {
    const parsed = parseNumberFromText(stripHtmlTags(itemStockMatch[1]));
    if (parsed !== null) {
      return Math.max(0, Math.trunc(parsed));
    }
  }

  const stockMatch = String(blockHtml || "").match(/(?:库存|stock)\D{0,8}(\d{1,9})/i);
  if (stockMatch && stockMatch[1]) {
    const parsed = Number.parseInt(stockMatch[1], 10);
    if (!Number.isNaN(parsed)) {
      return Math.max(0, parsed);
    }
  }

  return 0;
}

function extractImageUrlFromListingBlock(blockHtml, pageUrl) {
  const imageMatch = String(blockHtml || "").match(/<img[^>]*\ssrc=["']([^"']+)["'][^>]*>/i);
  if (imageMatch && imageMatch[1]) {
    return resolveUrlWithBase(imageMatch[1], pageUrl);
  }

  const styleMatch = String(blockHtml || "").match(
    /background-image\s*:\s*url\((["']?)([^"')]+)\1\)/i
  );
  if (styleMatch && styleMatch[2]) {
    return resolveUrlWithBase(styleMatch[2], pageUrl);
  }

  return null;
}

function deriveProductIdFromUrl(productUrl, fallbackTitle) {
  try {
    const parsed = new URL(productUrl);
    for (const key of ["id", "item_id", "goods_id", "product_id", "pid", "sku"]) {
      const value = optionalText(parsed.searchParams.get(key));
      if (value) {
        return value;
      }
    }
    const segment = parsed.pathname
      .split("/")
      .map((item) => item.trim())
      .filter(Boolean)
      .pop();
    if (segment && segment.toLowerCase() !== "item") {
      return segment;
    }
  } catch (error) {
    // ignore parse failure and fallback below
  }

  return optionalText(fallbackTitle) || productUrl;
}

function collectHtmlListingBlocks(html) {
  const sourceHtml = String(html || "");
  const blocks = [];
  const seen = new Set();
  const regex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match = regex.exec(sourceHtml);
  while (match) {
    const href = decodeHtmlEntities(String(match[1] || "").trim());
    const blockHtml = String(match[2] || "");
    if (!href || href.startsWith("#") || href.toLowerCase().startsWith("javascript:")) {
      match = regex.exec(sourceHtml);
      continue;
    }

    const hasProductHint =
      /(?:\/item(?:\?|\/)|\/product(?:\?|\/)|\/goods(?:\?|\/))/i.test(href) ||
      /item-text|item-block|ribbon-item-price|product-card|goods-item|product-item/i.test(blockHtml);
    if (!hasProductHint) {
      match = regex.exec(sourceHtml);
      continue;
    }

    const key = `${href}::${blockHtml.slice(0, 120)}`;
    if (!seen.has(key)) {
      seen.add(key);
      blocks.push({ href, html: blockHtml });
    }
    match = regex.exec(sourceHtml);
  }
  return blocks;
}

function isLikelyListingPageUrl(url) {
  try {
    const parsed = new URL(url);
    const pathname = String(parsed.pathname || "").toLowerCase();
    const search = String(parsed.search || "").toLowerCase();
    const blacklist = pathname + search;
    if (
      blacklist.includes("login") ||
      blacklist.includes("register") ||
      blacklist.includes("cart") ||
      blacklist.includes("checkout") ||
      blacklist.includes("account") ||
      blacklist.includes("user")
    ) {
      return false;
    }

    if (
      search.includes("cid=") ||
      search.includes("category=") ||
      search.includes("cat=") ||
      search.includes("page=") ||
      pathname.includes("/category") ||
      pathname.includes("/categories") ||
      pathname.includes("/list") ||
      pathname.includes("/shop")
    ) {
      return true;
    }
  } catch (error) {
    return false;
  }
  return false;
}

function collectListingPageCandidatesFromHtml(html, baseUrl) {
  const hrefs = collectHrefUrlsFromHtml(html, baseUrl);
  const filtered = hrefs.filter((url) => isLikelyListingPageUrl(url));
  return toSameHostUrls(toUniqueUrls(filtered), baseUrl);
}

function recordDedupeKey(record) {
  const sourceProductId = optionalText(record?.product?.source_product_id);
  const productUrl = optionalText(record?.offer?.product_url);
  if (sourceProductId || productUrl) {
    return `${sourceProductId || ""}::${productUrl || ""}`;
  }
  return null;
}

function listingBlockToRecord(block, pageUrl, source, fallbackCurrency) {
  const productUrl = resolveUrlWithBase(block.href, pageUrl);
  if (!productUrl) {
    return null;
  }
  const title = extractTitleFromListingBlock(block.html);
  if (!title) {
    return null;
  }

  const priceText = extractPriceTextFromListingBlock(block.html);
  if (!priceText) {
    return null;
  }
  const parsedPrice = parseNumberFromText(priceText);
  if (parsedPrice === null) {
    return null;
  }

  const currency = parseCurrencyCodeFromText(priceText, fallbackCurrency);
  const stock = extractStockFromListingBlock(block.html);
  const imageUrl = extractImageUrlFromListingBlock(block.html, pageUrl);
  const sourceProductId = deriveProductIdFromUrl(productUrl, title);

  return {
    website: {
      name: source.website_name || source.name,
      domain: source.website_domain
    },
    merchant: {
      name: source.merchant_name || source.website_name || source.name,
      contact: source.merchant_contact
    },
    cluster: {
      canonical_title: title,
      brand: optionalText(source.website_name),
      model: null,
      category: null,
      confidence_score: 0.74
    },
    product: {
      source_product_id: sourceProductId,
      title,
      description: null,
      image_urls: imageUrl ? [imageUrl] : []
    },
    offer: {
      sku_code: null,
      list_price: parsedPrice,
      sale_price: parsedPrice,
      currency,
      stock,
      product_url: productUrl
    },
    match: {
      source: "html_listing",
      score: 0.74
    }
  };
}

function extractRecordsFromHtmlListingPage(html, pageUrl, source, sourceOptions) {
  const options = toObject(sourceOptions, "source_options");
  const maxItems = Math.max(
    1,
    Math.min(300, Number.parseInt(String(options.max_items ?? "80"), 10) || 80)
  );
  const fallbackCurrency = optionalText(options.currency) || "CNY";
  const blocks = collectHtmlListingBlocks(html);
  const records = [];
  const seenProducts = new Set();

  for (const block of blocks) {
    if (records.length >= maxItems) {
      break;
    }
    const record = listingBlockToRecord(block, pageUrl, source, fallbackCurrency);
    if (!record) {
      continue;
    }
    const dedupeKey = `${record.product.source_product_id}::${record.offer.product_url}`;
    if (seenProducts.has(dedupeKey)) {
      continue;
    }
    seenProducts.add(dedupeKey);
    records.push(record);
  }

  if (records.length === 0) {
    throw new Error("HTML_LISTING_EMPTY");
  }
  return records;
}

function extractLocUrlsFromSitemap(xmlText) {
  const urls = [];
  const regex = /<loc>([^<]+)<\/loc>/gi;
  let match = regex.exec(xmlText);
  while (match) {
    const url = decodeHtmlEntities(String(match[1] || "").trim());
    if (url) {
      urls.push(url);
    }
    match = regex.exec(xmlText);
  }
  return urls;
}

function resolveUrlWithBase(rawUrl, baseUrl) {
  const input = String(rawUrl || "").trim();
  if (!input) {
    return null;
  }
  try {
    return new URL(input, baseUrl).toString();
  } catch (error) {
    return null;
  }
}

function toUniqueUrls(urls) {
  const deduped = [];
  const seen = new Set();
  for (const item of urls) {
    const value = String(item || "").trim();
    if (!value) {
      continue;
    }
    if (seen.has(value)) {
      continue;
    }
    seen.add(value);
    deduped.push(value);
  }
  return deduped;
}

function toSameHostUrls(urls, baseUrl) {
  const baseHost = normalizeHostname(new URL(baseUrl).hostname);
  const accepted = [];
  for (const raw of urls) {
    try {
      const url = new URL(raw);
      if (normalizeHostname(url.hostname) !== baseHost) {
        continue;
      }
      accepted.push(url.toString());
    } catch (error) {
      continue;
    }
  }
  return accepted;
}

function inferWebsiteNameFromHtml(html) {
  const match = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match || !match[1]) {
    return null;
  }
  const title = decodeHtmlEntities(match[1]).replace(/\s+/g, " ").trim();
  return title || null;
}

function collectHrefUrlsFromHtml(html, baseUrl) {
  const links = [];
  const regex = /<(?:a|link)[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let match = regex.exec(String(html || ""));
  while (match) {
    const resolved = resolveUrlWithBase(match[1], baseUrl);
    if (resolved) {
      links.push(resolved);
    }
    match = regex.exec(String(html || ""));
  }
  return toUniqueUrls(links);
}

function collectJsonFeedCandidatesFromHtml(html, baseUrl) {
  const hrefs = collectHrefUrlsFromHtml(html, baseUrl);
  const filtered = hrefs.filter((url) => {
    const text = url.toLowerCase();
    return text.endsWith(".json") || text.includes("/feed") || text.includes("products");
  });
  return toSameHostUrls(filtered, baseUrl);
}

function collectSitemapCandidatesFromHtml(html, baseUrl) {
  const hrefs = collectHrefUrlsFromHtml(html, baseUrl);
  const filtered = hrefs.filter((url) => {
    const text = url.toLowerCase();
    return text.endsWith(".xml") || text.includes("sitemap");
  });
  return toSameHostUrls(filtered, baseUrl);
}

function collectSitemapCandidatesFromRobots(robotsTxt, baseUrl) {
  const urls = [];
  const regex = /^\s*sitemap:\s*(\S+)\s*$/gim;
  let match = regex.exec(String(robotsTxt || ""));
  while (match) {
    const resolved = resolveUrlWithBase(match[1], baseUrl);
    if (resolved) {
      urls.push(resolved);
    }
    match = regex.exec(String(robotsTxt || ""));
  }
  return toSameHostUrls(toUniqueUrls(urls), baseUrl);
}

function createDiscoveryCandidate(sourceType, feedUrl, reason, sourceOptions) {
  return {
    source_type: sourceType,
    feed_url: feedUrl,
    reason: reason || null,
    source_options: sourceOptions || {}
  };
}

async function fetchRemoteText(url, headers, options) {
  const safeUrl = assertRemoteUrlAllowed(url, options);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const requestHeaders = {
    "user-agent": SOURCE_FETCH_USER_AGENT,
    accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "accept-language": SOURCE_FETCH_ACCEPT_LANGUAGE,
    ...sanitizeHeaders(headers)
  };

  try {
    const response = await fetch(safeUrl, {
      method: "GET",
      headers: requestHeaders,
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`REMOTE_SOURCE_FETCH_FAILED:${response.status}`);
    }
    return await response.text();
  } catch (error) {
    if (String(error?.name || "") === "AbortError") {
      throw new Error("REMOTE_SOURCE_TIMEOUT");
    }
    if (String(error?.message || "").startsWith("REMOTE_SOURCE_FETCH_FAILED")) {
      throw error;
    }
    throw new Error("REMOTE_SOURCE_FETCH_FAILED");
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonFeed(source) {
  const headers = sanitizeHeaders(source.auth_headers);
  const options = toObject(source.source_options, "source_options");
  const text = await fetchRemoteText(source.feed_url, headers, {
    allow_private: options.allow_private === true
  });
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error("INVALID_FEED_FORMAT");
  }
}

async function fetchJsonLdPagePayload(source) {
  const headers = sanitizeHeaders(source.auth_headers);
  const options = toObject(source.source_options, "source_options");
  const html = await fetchRemoteText(source.feed_url, headers, {
    allow_private: options.allow_private === true
  });
  const records = extractRecordsFromJsonLdHtml(html, source.feed_url, source);
  return { records };
}

async function fetchHtmlListingPayload(source) {
  const headers = sanitizeHeaders(source.auth_headers);
  const options = toObject(source.source_options, "source_options");
  const maxItems = Math.max(
    1,
    Math.min(300, Number.parseInt(String(options.max_items ?? "80"), 10) || 80)
  );
  const maxPages = Math.max(
    1,
    Math.min(20, Number.parseInt(String(options.max_pages ?? "1"), 10) || 1)
  );

  const normalizedOptions = {
    ...options,
    max_items: maxItems
  };
  const html = await fetchRemoteText(source.feed_url, headers, {
    allow_private: options.allow_private === true
  });

  const records = [];
  const seenKeys = new Set();

  function appendRecords(items) {
    for (const record of items) {
      if (records.length >= maxItems) {
        break;
      }
      const key = recordDedupeKey(record) || randomUUID();
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);
      records.push(record);
    }
  }

  appendRecords(extractRecordsFromHtmlListingPage(html, source.feed_url, source, normalizedOptions));

  if (maxPages > 1 && records.length < maxItems) {
    const pageCandidates = collectListingPageCandidatesFromHtml(html, source.feed_url)
      .filter((url) => url !== source.feed_url)
      .slice(0, maxPages - 1);

    for (const pageUrl of pageCandidates) {
      if (records.length >= maxItems) {
        break;
      }
      try {
        const pageHtml = await fetchRemoteText(pageUrl, headers, {
          allow_private: options.allow_private === true
        });
        appendRecords(
          extractRecordsFromHtmlListingPage(pageHtml, pageUrl, source, normalizedOptions)
        );
      } catch (error) {
        // Ignore one listing page failure and continue with the remaining pages.
      }
    }
  }

  if (records.length === 0) {
    throw new Error("HTML_LISTING_EMPTY");
  }
  return { records };
}

async function fetchSitemapJsonLdPayload(source) {
  const headers = sanitizeHeaders(source.auth_headers);
  const options = toObject(source.source_options, "source_options");
  const allowPrivate = options.allow_private === true;
  const allowCrossDomain = options.allow_cross_domain === true;
  const maxUrls = Math.max(
    1,
    Math.min(200, Number.parseInt(String(options.max_urls ?? "20"), 10) || 20)
  );

  const sourceHost = normalizeHostname(new URL(source.feed_url).hostname);
  const sitemapXml = await fetchRemoteText(source.feed_url, headers, {
    allow_private: allowPrivate
  });
  const pageUrls = extractLocUrlsFromSitemap(sitemapXml)
    .map((url) => resolveUrlWithBase(url, source.feed_url))
    .filter(Boolean)
    .slice(0, maxUrls);
  if (pageUrls.length === 0) {
    throw new Error("SITEMAP_EMPTY");
  }

  const records = [];
  for (const pageUrl of pageUrls) {
    try {
      const pageHost = normalizeHostname(new URL(pageUrl).hostname);
      if (!allowCrossDomain && pageHost !== sourceHost) {
        continue;
      }

      const html = await fetchRemoteText(pageUrl, headers, {
        allow_private: allowPrivate
      });
      const pageRecords = extractRecordsFromJsonLdHtml(html, pageUrl, source);
      for (const record of pageRecords) {
        records.push(record);
      }
    } catch (error) {
      // Skip single bad page and keep syncing other products.
      continue;
    }
  }

  if (records.length === 0) {
    throw new Error("JSONLD_PRODUCT_EMPTY");
  }
  return { records };
}

async function loadSourceById(sourceIdInput) {
  const sourceId = Number(sourceIdInput);
  if (Number.isNaN(sourceId) || sourceId <= 0) {
    throw new Error("INVALID_SOURCE_ID");
  }

  const result = await dbQuery(
    `
      SELECT
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
      FROM ingestion_sources
      WHERE id = $1
      LIMIT 1
    `,
    [sourceId]
  );

  if (result.rows.length === 0) {
    throw new Error("SOURCE_NOT_FOUND");
  }
  return mapSourceRow(result.rows[0]);
}

async function loadSourceByDomain(websiteDomainInput) {
  const websiteDomain = String(websiteDomainInput || "").trim().toLowerCase();
  if (!websiteDomain) {
    return null;
  }

  const result = await dbQuery(
    `
      SELECT
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
      FROM ingestion_sources
      WHERE website_domain = $1
      LIMIT 1
    `,
    [websiteDomain]
  );

  if (result.rows.length === 0) {
    return null;
  }
  return mapSourceRow(result.rows[0]);
}

async function markSourceSyncStatus(sourceId, status, details) {
  await dbQuery(
    `
      UPDATE ingestion_sources
      SET last_pulled_at = NOW(),
          last_status = $2,
          last_error = $3,
          updated_at = NOW()
      WHERE id = $1
    `,
    [sourceId, status, details]
  );
}

async function syncOneSource(source) {
  if (source.status !== "active") {
    throw new Error("SOURCE_PAUSED");
  }

  try {
    const importPayload = await buildImportPayloadForSource(source);
    const imported = await importProductsBatch(importPayload);

    await markSourceSyncStatus(source.id, "success", null);
    return {
      source: {
        id: source.id,
        name: source.name,
        website_domain: source.website_domain
      },
      imported
    };
  } catch (error) {
    await markSourceSyncStatus(
      source.id,
      "failed",
      String(error && error.message ? error.message : "sync failed")
    );
    throw error;
  }
}

async function buildImportPayloadForSource(source) {
  let feedPayload;
  if (source.source_type === "json_feed") {
    feedPayload = await fetchJsonFeed(source);
  } else if (source.source_type === "html_listing") {
    feedPayload = await fetchHtmlListingPayload(source);
  } else if (source.source_type === "jsonld_page") {
    feedPayload = await fetchJsonLdPagePayload(source);
  } else if (source.source_type === "sitemap_jsonld") {
    feedPayload = await fetchSitemapJsonLdPayload(source);
  } else {
    throw new Error("INVALID_SOURCE_TYPE");
  }

  return buildImportPayloadFromFeed(source, feedPayload);
}

function toPreviewRecord(record) {
  return {
    website: record.website?.domain,
    merchant: record.merchant?.name,
    title: record.product?.title,
    canonical_title: record.cluster?.canonical_title,
    sale_price: record.offer?.sale_price,
    currency: record.offer?.currency,
    product_url: record.offer?.product_url
  };
}

export async function listSourceConnectors() {
  ensureDatabaseReady();
  const result = await dbQuery(
    `
      SELECT
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
      FROM ingestion_sources
      ORDER BY updated_at DESC, id DESC
      LIMIT 500
    `
  );

  return {
    data_source: "database",
    connectors: result.rows.map(mapSourceRow)
  };
}

export async function createSourceConnector(payload) {
  ensureDatabaseReady();
  const name = mustText(payload?.name, "source_name");
  const websiteDomain = mustText(payload?.website_domain, "website_domain").toLowerCase();
  const websiteName = optionalText(payload?.website_name);
  const merchantName = optionalText(payload?.merchant_name);
  const merchantContact = optionalText(payload?.merchant_contact);
  const sourceType = normalizeSourceType(payload?.source_type);
  const feedUrl = normalizeFeedUrl(payload?.feed_url);
  const headers = sanitizeHeaders(payload?.auth_headers);
  const sourceOptions = normalizeSourceOptions(payload?.source_options, sourceType);
  const status = normalizeSourceStatus(payload?.status);
  const pullIntervalMinutes = normalizePullInterval(payload?.pull_interval_minutes);

  try {
    const result = await dbQuery(
      `
        INSERT INTO ingestion_sources(
          name,
          website_domain,
          website_name,
          merchant_name,
          merchant_contact,
          source_type,
          feed_url,
          auth_headers_json,
          source_options_json,
          status,
          pull_interval_minutes,
          updated_at
        )
        VALUES($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, NOW())
        RETURNING
          id,
          name,
          website_domain,
          website_name,
          merchant_name,
          merchant_contact,
          source_type,
          feed_url,
          auth_headers_json,
          source_options_json,
          status,
          pull_interval_minutes,
          last_pulled_at,
          last_status,
          last_error,
          updated_at
      `,
      [
        name,
        websiteDomain,
        websiteName,
        merchantName,
        merchantContact,
        sourceType,
        feedUrl,
        JSON.stringify(headers),
        JSON.stringify(sourceOptions),
        status,
        pullIntervalMinutes
      ]
    );

    return {
      data_source: "database",
      connector: mapSourceRow(result.rows[0])
    };
  } catch (error) {
    if (error && error.code === "23505") {
      throw new Error("SOURCE_DOMAIN_EXISTS");
    }
    throw error;
  }
}

export async function updateSourceConnectorStatus(sourceIdInput, statusInput) {
  ensureDatabaseReady();
  const sourceId = Number(sourceIdInput);
  if (Number.isNaN(sourceId) || sourceId <= 0) {
    throw new Error("INVALID_SOURCE_ID");
  }

  const status = normalizeSourceStatus(statusInput);
  const result = await dbQuery(
    `
      UPDATE ingestion_sources
      SET status = $2,
          updated_at = NOW()
      WHERE id = $1
      RETURNING
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
    `,
    [sourceId, status]
  );

  if (result.rows.length === 0) {
    throw new Error("SOURCE_NOT_FOUND");
  }

  return {
    data_source: "database",
    connector: mapSourceRow(result.rows[0])
  };
}

export async function deleteSourceConnector(sourceIdInput) {
  ensureDatabaseReady();
  const sourceId = Number(sourceIdInput);
  if (Number.isNaN(sourceId) || sourceId <= 0) {
    throw new Error("INVALID_SOURCE_ID");
  }

  const result = await dbQuery(
    `
      DELETE FROM ingestion_sources
      WHERE id = $1
      RETURNING id, name, website_domain
    `,
    [sourceId]
  );

  if (result.rows.length === 0) {
    throw new Error("SOURCE_NOT_FOUND");
  }

  return {
    data_source: "database",
    deleted: {
      id: Number(result.rows[0].id),
      name: result.rows[0].name,
      website_domain: result.rows[0].website_domain
    }
  };
}

export async function validateSourceConnector(payload) {
  const source = normalizeValidationSource(payload || {});
  const importPayload = await buildImportPayloadForSource(source);
  const records = Array.isArray(importPayload.records) ? importPayload.records : [];
  if (!records.length) {
    throw new Error("SOURCE_FEED_EMPTY");
  }

  return {
    data_source: "preview",
    preview: {
      source_type: source.source_type,
      feed_url: source.feed_url,
      website_domain: source.website_domain,
      records_count: records.length,
      sample_records: records.slice(0, 3).map(toPreviewRecord)
    }
  };
}

function normalizeDiscoverPayload(payload) {
  const websiteUrl = normalizeFeedUrl(payload?.website_url || payload?.url || payload?.feed_url);
  const websiteDomain =
    optionalText(payload?.website_domain)?.toLowerCase() || deriveDomainFromUrl(websiteUrl);
  if (!websiteDomain) {
    throw new Error("INVALID_WEBSITE_DOMAIN");
  }

  const websiteName = optionalText(payload?.website_name);
  const merchantName = optionalText(payload?.merchant_name);
  const merchantContact = optionalText(payload?.merchant_contact);
  const authHeaders = sanitizeHeaders(payload?.auth_headers);
  const sourceOptions = toObject(payload?.source_options, "source_options");
  const allowPrivate = sourceOptions.allow_private === true;
  const pullIntervalMinutes = normalizePullInterval(payload?.pull_interval_minutes);

  return {
    website_url: websiteUrl,
    website_domain: websiteDomain,
    website_name: websiteName,
    merchant_name: merchantName,
    merchant_contact: merchantContact,
    auth_headers: authHeaders,
    source_options: sourceOptions,
    allow_private: allowPrivate,
    pull_interval_minutes: pullIntervalMinutes,
    name:
      optionalText(payload?.name) ||
      websiteName ||
      merchantName ||
      websiteDomain
  };
}

function buildDiscoveryValidationPayload(base, candidate) {
  return {
    name: base.name,
    website_domain: base.website_domain,
    website_name: base.website_name || base.website_domain,
    merchant_name: base.merchant_name || base.website_name || base.website_domain,
    merchant_contact: base.merchant_contact,
    source_type: candidate.source_type,
    feed_url: candidate.feed_url,
    auth_headers: base.auth_headers,
    source_options: candidate.source_options || {},
    pull_interval_minutes: base.pull_interval_minutes
  };
}

async function evaluateDiscoveryCandidate(base, candidate) {
  const validationPayload = buildDiscoveryValidationPayload(base, candidate);

  try {
    const validation = await validateSourceConnector(validationPayload);
    const recordsCount = Number(validation?.preview?.records_count || 0);
    const baseScore =
      candidate.source_type === "json_feed"
        ? 0.93
        : candidate.source_type === "html_listing"
          ? 0.84
        : candidate.source_type === "sitemap_jsonld"
          ? 0.87
          : 0.8;
    const densityBoost = Math.min(0.06, Math.log10(recordsCount + 1) * 0.03);
    const confidenceScore = Number(Math.min(0.99, baseScore + densityBoost).toFixed(3));

    return {
      source_type: candidate.source_type,
      feed_url: candidate.feed_url,
      status: "valid",
      reason: candidate.reason || null,
      source_options: candidate.source_options || {},
      confidence_score: confidenceScore,
      preview: validation.preview
    };
  } catch (error) {
    return {
      source_type: candidate.source_type,
      feed_url: candidate.feed_url,
      status: "invalid",
      reason: candidate.reason || null,
      source_options: candidate.source_options || {},
      code: String(error?.message || "DISCOVER_CANDIDATE_FAILED")
    };
  }
}

function pickRecommendedDiscoveryCandidate(candidates) {
  const validCandidates = candidates
    .filter((item) => item.status === "valid")
    .sort((left, right) => {
      const leftScore = Number(left.confidence_score || 0);
      const rightScore = Number(right.confidence_score || 0);
      if (rightScore !== leftScore) {
        return rightScore - leftScore;
      }

      const leftCount = Number(left.preview?.records_count || 0);
      const rightCount = Number(right.preview?.records_count || 0);
      if (rightCount !== leftCount) {
        return rightCount - leftCount;
      }

      return String(left.feed_url).localeCompare(String(right.feed_url));
    });

  return validCandidates[0] || null;
}

function buildDiscoverResponse(base, inferredWebsiteName, candidateResults) {
  const recommendedCandidate = pickRecommendedDiscoveryCandidate(candidateResults);
  let recommended = null;

  if (recommendedCandidate) {
    const recommendedPayload = buildDiscoveryValidationPayload(base, {
      source_type: recommendedCandidate.source_type,
      feed_url: recommendedCandidate.feed_url,
      source_options: recommendedCandidate.source_options || {}
    });
    recommendedPayload.website_name =
      recommendedPayload.website_name || inferredWebsiteName || recommendedPayload.website_domain;

    recommended = {
      ...recommendedPayload,
      reason: recommendedCandidate.reason || null,
      confidence_score: Number(recommendedCandidate.confidence_score || 0),
      preview: recommendedCandidate.preview
    };
  }

  const validCount = candidateResults.filter((item) => item.status === "valid").length;
  return {
    data_source: "preview",
    discover: {
      website_url: base.website_url,
      website_domain: base.website_domain,
      website_name: inferredWebsiteName || base.website_domain,
      recommended,
      summary: {
        tested: candidateResults.length,
        valid: validCount,
        invalid: candidateResults.length - validCount
      },
      candidates: candidateResults
    }
  };
}

export async function discoverSourceConnector(payload) {
  const base = normalizeDiscoverPayload(payload || {});
  const candidateResults = [];
  const testedKeys = new Set();

  function seenCandidate(candidate) {
    const key = `${candidate.source_type}:${candidate.feed_url}`;
    if (testedKeys.has(key)) {
      return true;
    }
    testedKeys.add(key);
    return false;
  }

  let inferredWebsiteName = base.website_name;
  let homepageHtml = "";
  try {
    homepageHtml = await fetchRemoteText(base.website_url, base.auth_headers, {
      allow_private: base.allow_private
    });
    inferredWebsiteName = inferredWebsiteName || inferWebsiteNameFromHtml(homepageHtml) || null;
  } catch (error) {
    candidateResults.push({
      source_type: "homepage_fetch",
      feed_url: base.website_url,
      status: "invalid",
      reason: "homepage_fetch",
      code: String(error?.message || "REMOTE_SOURCE_FETCH_FAILED")
    });
  }

  const origin = new URL(base.website_url).origin;
  const pathLower = String(new URL(base.website_url).pathname || "").toLowerCase();
  const likelyJsonInput =
    pathLower.endsWith(".json") || pathLower.includes("/api/") || pathLower.includes("feed");

  const feedCandidateUrls = toUniqueUrls([
    likelyJsonInput ? base.website_url : null,
    ...collectJsonFeedCandidatesFromHtml(homepageHtml, base.website_url),
    new URL("/feed.json", origin).toString(),
    new URL("/products.json", origin).toString(),
    new URL("/api/feed/products", origin).toString(),
    new URL("/api/products.json", origin).toString()
  ]);

  const feedCandidates = toSameHostUrls(
    feedCandidateUrls.slice(0, DISCOVER_MAX_FEED_CANDIDATES),
    base.website_url
  ).map((url) => createDiscoveryCandidate("json_feed", url, "feed_candidate", base.source_options));

  for (const candidate of feedCandidates) {
    if (seenCandidate(candidate)) {
      continue;
    }
    const evaluated = await evaluateDiscoveryCandidate(base, candidate);
    candidateResults.push(evaluated);
  }

  const htmlListingCandidateUrls = toUniqueUrls([
    base.website_url,
    new URL("/", origin).toString()
  ]);
  const htmlListingCandidates = toSameHostUrls(
    htmlListingCandidateUrls.slice(0, DISCOVER_MAX_HTML_LISTING_CANDIDATES),
    base.website_url
  ).map((url) =>
    createDiscoveryCandidate(
      "html_listing",
      url,
      "homepage_html_listing",
      normalizeSourceOptions(base.source_options, "html_listing")
    )
  );

  for (const candidate of htmlListingCandidates) {
    if (seenCandidate(candidate)) {
      continue;
    }
    const evaluated = await evaluateDiscoveryCandidate(base, candidate);
    candidateResults.push(evaluated);
  }

  const sitemapCandidatesFromHtml = collectSitemapCandidatesFromHtml(homepageHtml, base.website_url);
  let sitemapCandidatesFromRobots = [];
  try {
    const robotsUrl = new URL("/robots.txt", origin).toString();
    const robotsTxt = await fetchRemoteText(robotsUrl, base.auth_headers, {
      allow_private: base.allow_private
    });
    sitemapCandidatesFromRobots = collectSitemapCandidatesFromRobots(robotsTxt, base.website_url);
  } catch (error) {
    // ignore robots fetch failures in discovery flow
  }

  const sitemapCandidateUrls = toUniqueUrls([
    ...sitemapCandidatesFromRobots,
    ...sitemapCandidatesFromHtml,
    new URL("/sitemap.xml", origin).toString()
  ]);
  const sitemapCandidates = toSameHostUrls(
    sitemapCandidateUrls.slice(0, DISCOVER_MAX_SITEMAP_CANDIDATES),
    base.website_url
  ).map((url) =>
    createDiscoveryCandidate(
      "sitemap_jsonld",
      url,
      "sitemap_candidate",
      normalizeSourceOptions(
        {
          ...base.source_options,
          max_urls: Math.max(1, Math.min(30, Number.parseInt(String(base.source_options.max_urls || "10"), 10) || 10))
        },
        "sitemap_jsonld"
      )
    )
  );

  for (const candidate of sitemapCandidates) {
    if (seenCandidate(candidate)) {
      continue;
    }
    const evaluated = await evaluateDiscoveryCandidate(base, candidate);
    candidateResults.push(evaluated);
  }

  const jsonldCandidate = createDiscoveryCandidate(
    "jsonld_page",
    base.website_url,
    "homepage_jsonld",
    base.source_options
  );
  if (!seenCandidate(jsonldCandidate)) {
    const evaluated = await evaluateDiscoveryCandidate(base, jsonldCandidate);
    candidateResults.push(evaluated);
  }

  return buildDiscoverResponse(base, inferredWebsiteName, candidateResults);
}

export async function discoverAndCreateSourceConnector(payload) {
  ensureDatabaseReady();
  const options = toObject(payload?.options, "discover_create_options");
  const skipExisting = options.skip_existing !== false;
  const syncAfterCreate = options.sync_after_create === true;

  const discovered = await discoverSourceConnector(payload || {});
  const recommended = discovered?.discover?.recommended;
  if (!recommended) {
    throw new Error("SOURCE_DISCOVER_NO_RECOMMENDED");
  }

  const connectorPayload = {
    name: recommended.name,
    website_domain: recommended.website_domain,
    website_name: recommended.website_name,
    merchant_name: recommended.merchant_name,
    merchant_contact: recommended.merchant_contact,
    source_type: recommended.source_type,
    feed_url: recommended.feed_url,
    auth_headers: recommended.auth_headers || {},
    source_options: recommended.source_options || {},
    status: normalizeSourceStatus(payload?.status || "active"),
    pull_interval_minutes: normalizePullInterval(
      payload?.pull_interval_minutes ?? recommended.pull_interval_minutes
    )
  };

  try {
    const created = await createSourceConnector(connectorPayload);
    let sync = null;
    if (syncAfterCreate) {
      const syncResult = await syncSourceConnector(created.connector.id);
      sync = syncResult.sync;
    }

    return {
      data_source: "database",
      discover: discovered.discover,
      created: true,
      skipped: false,
      connector: created.connector,
      sync
    };
  } catch (error) {
    const code = String(error?.message || "DISCOVER_CREATE_FAILED");
    if (code === "SOURCE_DOMAIN_EXISTS" && skipExisting) {
      const existing = await loadSourceByDomain(connectorPayload.website_domain);
      return {
        data_source: "database",
        discover: discovered.discover,
        created: false,
        skipped: true,
        skip_reason: "SOURCE_DOMAIN_EXISTS",
        connector: existing
      };
    }
    throw error;
  }
}

export async function discoverAndCreateSourceConnectorsBatch(payload) {
  ensureDatabaseReady();
  const options = normalizeDiscoverBatchOptions(payload?.options);
  const defaults = normalizeDiscoverBatchDefaults(payload?.defaults);
  const records = parseDiscoverBatchRecords(payload);

  if (records.length > options.limit) {
    throw new Error("BATCH_RECORD_LIMIT_EXCEEDED");
  }

  const items = [];
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    let discoverPayload;
    try {
      discoverPayload = buildDiscoverCreatePayloadForRecord(record, defaults, options);
    } catch (error) {
      items.push({
        index: i + 1,
        status: "failed",
        code: String(error?.message || "INVALID_BATCH_RECORD")
      });
      continue;
    }

    try {
      const result = await discoverAndCreateSourceConnector(discoverPayload);
      const recommended = result?.discover?.recommended || null;
      items.push({
        index: i + 1,
        status: result.created ? "created" : "skipped",
        website_url: discoverPayload.website_url,
        code: result.skipped ? result.skip_reason || "SKIPPED" : "OK",
        connector: result.connector || null,
        recommended: recommended
          ? {
              source_type: recommended.source_type,
              feed_url: recommended.feed_url,
              confidence_score: recommended.confidence_score
            }
          : null
      });
    } catch (error) {
      items.push({
        index: i + 1,
        status: "failed",
        website_url: discoverPayload.website_url,
        code: String(error?.message || "DISCOVER_CREATE_FAILED")
      });
    }
  }

  const createdCount = items.filter((item) => item.status === "created").length;
  const skippedCount = items.filter((item) => item.status === "skipped").length;
  const failedCount = items.filter((item) => item.status === "failed").length;
  const failuresByCode = {};
  for (const item of items) {
    if (item.status !== "failed") {
      continue;
    }
    const code = String(item.code || "UNKNOWN_ERROR");
    failuresByCode[code] = Number(failuresByCode[code] || 0) + 1;
  }
  return {
    data_source: "database",
    summary: {
      total: items.length,
      created: createdCount,
      skipped: skippedCount,
      failed: failedCount,
      failures_by_code: failuresByCode
    },
    items
  };
}

export async function createDiscoverCreateBatchJob(payload) {
  ensureDatabaseReady();
  const options = normalizeDiscoverBatchOptions(payload?.options);
  const defaults = normalizeDiscoverBatchDefaults(payload?.defaults);
  const records = parseDiscoverBatchRecords(payload);

  if (records.length > options.limit) {
    throw new Error("BATCH_RECORD_LIMIT_EXCEEDED");
  }

  const request = {
    total: records.length,
    options: {
      limit: options.limit,
      skip_existing: options.skip_existing,
      sync_after_create: options.sync_after_create
    },
    defaults: {
      website_name: defaults.website_name,
      merchant_name: defaults.merchant_name,
      merchant_contact: defaults.merchant_contact,
      status: defaults.status,
      pull_interval_minutes: defaults.pull_interval_minutes
    }
  };

  const normalizedPayload = {
    ...payload,
    records
  };

  const job = await createSourceBatchJob("discover_create_batch", request, async () =>
    discoverAndCreateSourceConnectorsBatch(normalizedPayload)
  );
  return {
    data_source: "database-job",
    job
  };
}

export async function getSourceBatchJob(jobIdInput) {
  ensureDatabaseReady();
  const jobId = String(jobIdInput || "").trim();
  if (!jobId) {
    throw new Error("INVALID_JOB_ID");
  }
  await pruneSourceBatchJobs();
  const result = await dbQuery(
    `
      SELECT
        job_id,
        job_type,
        status,
        request_json,
        result_json,
        error_code,
        error_message,
        created_at,
        updated_at,
        started_at,
        finished_at
      FROM source_batch_jobs
      WHERE job_id = $1
      LIMIT 1
    `,
    [jobId]
  );
  if (result.rows.length === 0) {
    throw new Error("JOB_NOT_FOUND");
  }
  return {
    data_source: "database-job",
    job: mapSourceBatchJobRow(result.rows[0])
  };
}

export async function validateSourceConnectorsBatch(payload) {
  const options = normalizeBatchOptions(payload?.options);
  const defaults = normalizeBatchDefaults(payload?.defaults);
  const records = parseBatchRecords(payload);

  if (records.length > options.limit) {
    throw new Error("BATCH_RECORD_LIMIT_EXCEEDED");
  }

  const items = [];
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    try {
      const connectorPayload = buildBatchConnectorPayload(record, defaults);
      const validation = await validateSourceConnector(connectorPayload);
      items.push({
        index: i + 1,
        status: "valid",
        connector: {
          name: connectorPayload.name,
          website_domain: connectorPayload.website_domain,
          source_type: connectorPayload.source_type,
          feed_url: connectorPayload.feed_url
        },
        preview: validation.preview
      });
    } catch (error) {
      items.push({
        index: i + 1,
        status: "invalid",
        code: String(error?.message || "VALIDATE_FAILED")
      });
    }
  }

  const validCount = items.filter((item) => item.status === "valid").length;
  return {
    data_source: "preview",
    summary: {
      total: items.length,
      valid: validCount,
      invalid: items.length - validCount
    },
    items
  };
}

export async function createSourceConnectorsBatch(payload) {
  ensureDatabaseReady();
  const options = normalizeBatchOptions(payload?.options);
  const defaults = normalizeBatchDefaults(payload?.defaults);
  const records = parseBatchRecords(payload);

  if (records.length > options.limit) {
    throw new Error("BATCH_RECORD_LIMIT_EXCEEDED");
  }

  const items = [];
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];

    let connectorPayload;
    try {
      connectorPayload = buildBatchConnectorPayload(record, defaults);
    } catch (error) {
      items.push({
        index: i + 1,
        status: "failed",
        code: String(error?.message || "INVALID_BATCH_RECORD")
      });
      continue;
    }

    try {
      if (options.validate_before_create) {
        await validateSourceConnector(connectorPayload);
      }

      const created = await createSourceConnector(connectorPayload);
      let sync = null;
      if (options.sync_after_create) {
        const syncResult = await syncSourceConnector(created.connector.id);
        sync = syncResult.sync;
      }

      items.push({
        index: i + 1,
        status: "created",
        connector: created.connector,
        sync
      });
    } catch (error) {
      const code = String(error?.message || "CREATE_FAILED");
      if (code === "SOURCE_DOMAIN_EXISTS" && options.skip_existing) {
        items.push({
          index: i + 1,
          status: "skipped",
          code
        });
        continue;
      }

      items.push({
        index: i + 1,
        status: "failed",
        code
      });
    }
  }

  const createdCount = items.filter((item) => item.status === "created").length;
  const skippedCount = items.filter((item) => item.status === "skipped").length;
  const failedCount = items.filter((item) => item.status === "failed").length;
  return {
    data_source: "database",
    summary: {
      total: items.length,
      created: createdCount,
      skipped: skippedCount,
      failed: failedCount
    },
    items
  };
}

export async function syncSourceConnector(sourceIdInput) {
  ensureDatabaseReady();
  const source = await loadSourceById(sourceIdInput);
  const result = await syncOneSource(source);

  return {
    data_source: "database",
    sync: result
  };
}

export async function syncAllSourceConnectors(limitInput) {
  ensureDatabaseReady();
  const limit = Math.max(1, Math.min(100, Number.parseInt(String(limitInput || ""), 10) || 20));
  const result = await dbQuery(
    `
      SELECT
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
      FROM ingestion_sources
      WHERE status = 'active'
      ORDER BY updated_at DESC, id DESC
      LIMIT $1
    `,
    [limit]
  );

  const items = [];
  for (const row of result.rows) {
    const source = mapSourceRow(row);
    try {
      const sync = await syncOneSource(source);
      items.push({
        source_id: source.id,
        status: "success",
        imported: sync.imported
      });
    } catch (error) {
      items.push({
        source_id: source.id,
        status: "failed",
        error: String(error && error.message ? error.message : "sync failed")
      });
    }
  }

  return {
    data_source: "database",
    total: items.length,
    items
  };
}

export async function syncDueSourceConnectors(limitInput) {
  ensureDatabaseReady();
  const limit = Math.max(1, Math.min(100, Number.parseInt(String(limitInput || ""), 10) || 20));
  const result = await dbQuery(
    `
      SELECT
        id,
        name,
        website_domain,
        website_name,
        merchant_name,
        merchant_contact,
        source_type,
        feed_url,
        auth_headers_json,
        source_options_json,
        status,
        pull_interval_minutes,
        last_pulled_at,
        last_status,
        last_error,
        updated_at
      FROM ingestion_sources
      WHERE status = 'active'
        AND (
          last_pulled_at IS NULL OR
          last_pulled_at <= NOW() - (pull_interval_minutes::text || ' minutes')::interval
        )
        AND (
          COALESCE(last_status, '') <> 'failed' OR
          last_pulled_at <= NOW() - ($2::int * INTERVAL '1 second')
        )
      ORDER BY updated_at DESC, id DESC
      LIMIT $1
    `,
    [limit, WORKER_FAIL_COOLDOWN_SECONDS]
  );

  const items = [];
  for (const row of result.rows) {
    const source = mapSourceRow(row);
    try {
      const sync = await syncOneSource(source);
      items.push({
        source_id: source.id,
        status: "success",
        imported: sync.imported
      });
    } catch (error) {
      items.push({
        source_id: source.id,
        status: "failed",
        error: String(error && error.message ? error.message : "sync failed")
      });
    }
  }

  return {
    data_source: "database",
    total: items.length,
    items
  };
}

export function startSourceSyncWorker() {
  if (!WORKER_ENABLED) {
    return {
      enabled: false,
      reason: "SOURCE_SYNC_WORKER=off"
    };
  }

  if (!hasDatabaseConfig()) {
    return {
      enabled: false,
      reason: "DATABASE_URL not set"
    };
  }

  if (sourceWorkerTimer) {
    return {
      enabled: true,
      reason: "already_running",
      tick_seconds: WORKER_TICK_SECONDS,
      batch_size: WORKER_BATCH_SIZE,
      fail_cooldown_seconds: WORKER_FAIL_COOLDOWN_SECONDS
    };
  }

  sourceWorkerTimer = setInterval(async () => {
    if (sourceWorkerBusy) {
      return;
    }
    sourceWorkerBusy = true;
    try {
      await syncDueSourceConnectors(WORKER_BATCH_SIZE);
    } catch (error) {
      console.error("[source-sync-worker] tick failed:", String(error?.message || error));
    } finally {
      sourceWorkerBusy = false;
    }
  }, WORKER_TICK_SECONDS * 1000);

  sourceWorkerTimer.unref?.();

  return {
    enabled: true,
    tick_seconds: WORKER_TICK_SECONDS,
    batch_size: WORKER_BATCH_SIZE,
    fail_cooldown_seconds: WORKER_FAIL_COOLDOWN_SECONDS
  };
}
