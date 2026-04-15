import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { URL } from "node:url";
import { authenticateRequest, authorizeRoles, buildAdScope, getAuthInfo } from "./auth.js";
import {
  createAdCreative,
  createAdCampaign,
  createAdSlot,
  createAdSlotTarget,
  getAdTrends,
  getAdOverview,
  listAdCampaigns,
  listAdCreatives,
  listAdSlots,
  listAdSlotTargets,
  serveAd,
  trackAdClick,
  trackAdImpression,
  updateAdCreativeAudit,
  updateAdCampaignStatus
} from "./adService.js";
import { checkDatabase, hasDatabaseConfig, query as dbQuery } from "./db.js";
import { importProductsBatch } from "./importService.js";
import { searchClusters } from "./searchService.js";
import {
  createDiscoverCreateBatchJob,
  createSourceConnectorsBatch,
  createSourceConnector,
  deleteSourceConnector,
  discoverAndCreateSourceConnector,
  discoverAndCreateSourceConnectorsBatch,
  discoverSourceConnector,
  getSourceBatchJob,
  listSourceConnectors,
  startSourceSyncWorker,
  syncAllSourceConnectors,
  syncDueSourceConnectors,
  syncSourceConnector,
  updateSourceConnectorStatus,
  validateSourceConnector,
  validateSourceConnectorsBatch
} from "./sourceSyncService.js";

const HOST = String(process.env.HOST || "0.0.0.0");
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const WEB_ROOT = path.resolve(process.cwd(), "apps/web/public");
const MAX_BODY_SIZE = 2 * 1024 * 1024;
const PUBLIC_RATE_LIMIT_MAX = Math.max(
  0,
  Number.parseInt(String(process.env.PUBLIC_TRACK_RATE_LIMIT_MAX || "120"), 10) || 120
);
const PUBLIC_RATE_LIMIT_WINDOW_MS = Math.max(
  1000,
  Number.parseInt(String(process.env.PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS || "60000"), 10) || 60000
);
const PUBLIC_RATE_LIMIT_WINDOW_SECONDS = Math.max(1, Math.ceil(PUBLIC_RATE_LIMIT_WINDOW_MS / 1000));
const PUBLIC_RATE_LIMIT_SHARED_MODE = String(process.env.PUBLIC_TRACK_RATE_LIMIT_SHARED || "auto")
  .trim()
  .toLowerCase();
const publicRateLimitBuckets = new Map();
let publicRateLimitDbAvailable = true;
let publicRateLimitDbSweepTick = 0;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp"
};

function ensureAuthorized(res, requestId, auth, allowedRoles) {
  const result = authorizeRoles(auth, allowedRoles);
  if (result.ok) {
    return true;
  }

  sendJson(res, result.status, {
    code: result.code,
    message: result.message,
    request_id: requestId
  });
  return false;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

function sendRaw(res, statusCode, contentType, data) {
  res.writeHead(statusCode, {
    "content-type": contentType,
    "content-length": data.length
  });
  res.end(data);
}

function getClientIp(req) {
  const forwarded = String(req.headers["x-forwarded-for"] || "")
    .split(",")[0]
    ?.trim();
  if (forwarded) {
    return forwarded;
  }
  return String(req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown");
}

function hashTrackValue(value) {
  return createHash("sha256").update(String(value || "")).digest("hex").slice(0, 24);
}

function withPublicImpressionSignals(req, payloadInput) {
  const payload = payloadInput && typeof payloadInput === "object" ? payloadInput : {};
  const baseContext = payload.context && typeof payload.context === "object" ? payload.context : {};
  const clientIp = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  return {
    ...payload,
    context: {
      ...baseContext,
      client_ip_hash: hashTrackValue(clientIp),
      client_ua_hash: hashTrackValue(ua)
    }
  };
}

function withPublicClickSignals(req, payloadInput) {
  const payload = payloadInput && typeof payloadInput === "object" ? payloadInput : {};
  const clientIp = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "");

  return {
    ...payload,
    ip_hash: hashTrackValue(clientIp),
    ua_hash: hashTrackValue(ua),
    valid_flag: true
  };
}

function sendRateLimited(res, requestId, retryAfterSeconds) {
  sendJson(res, 429, {
    code: "RATE_LIMITED",
    message: "too many requests",
    request_id: requestId,
    retry_after_seconds: retryAfterSeconds
  });
}

function shouldUseSharedRateLimit() {
  if (PUBLIC_RATE_LIMIT_SHARED_MODE === "off") {
    return false;
  }
  if (PUBLIC_RATE_LIMIT_SHARED_MODE === "on") {
    return hasDatabaseConfig();
  }
  return hasDatabaseConfig();
}

function isMissingRateLimitTable(error) {
  return String(error?.code || "") === "42P01";
}

function currentWindowStartSeconds(nowMs) {
  const nowSeconds = Math.floor(nowMs / 1000);
  return nowSeconds - (nowSeconds % PUBLIC_RATE_LIMIT_WINDOW_SECONDS);
}

async function ensurePublicRateLimitWithDb(req, res, requestId, scopeKey) {
  if (!shouldUseSharedRateLimit() || !publicRateLimitDbAvailable) {
    return true;
  }

  const now = Date.now();
  const windowStart = currentWindowStartSeconds(now);
  const clientKey = hashTrackValue(getClientIp(req));
  const result = await dbQuery(
    `
      INSERT INTO public_rate_limit_counters (
        scope_key,
        client_key,
        window_start,
        request_count,
        updated_at
      )
      VALUES ($1, $2, $3, 1, NOW())
      ON CONFLICT (scope_key, client_key, window_start)
      DO UPDATE
      SET request_count = public_rate_limit_counters.request_count + 1,
          updated_at = NOW()
      RETURNING request_count
    `,
    [scopeKey, clientKey, windowStart]
  );

  const requestCount = Number(result.rows[0]?.request_count || 0);
  if (requestCount > PUBLIC_RATE_LIMIT_MAX) {
    const retryAfter = Math.max(
      1,
      windowStart + PUBLIC_RATE_LIMIT_WINDOW_SECONDS - Math.floor(now / 1000)
    );
    sendRateLimited(res, requestId, retryAfter);
    return false;
  }

  publicRateLimitDbSweepTick += 1;
  if (publicRateLimitDbSweepTick >= 200) {
    publicRateLimitDbSweepTick = 0;
    const safeBefore = windowStart - PUBLIC_RATE_LIMIT_WINDOW_SECONDS * 3;
    dbQuery(
      `
        DELETE FROM public_rate_limit_counters
        WHERE window_start < $1
      `,
      [safeBefore]
    ).catch(() => {
      // do not block requests on sweep failure
    });
  }
  return true;
}

function ensurePublicRateLimitWithMemory(req, res, requestId, scopeKey) {
  const now = Date.now();
  const clientIp = getClientIp(req);
  const bucketKey = `${scopeKey}:${clientIp}`;
  const current = publicRateLimitBuckets.get(bucketKey);

  if (!current || now >= current.resetAt) {
    publicRateLimitBuckets.set(bucketKey, {
      count: 1,
      resetAt: now + PUBLIC_RATE_LIMIT_WINDOW_MS
    });
  } else if (current.count >= PUBLIC_RATE_LIMIT_MAX) {
    const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    sendRateLimited(res, requestId, retryAfter);
    return false;
  } else {
    current.count += 1;
  }

  if (publicRateLimitBuckets.size > 12000) {
    for (const [key, bucket] of publicRateLimitBuckets.entries()) {
      if (bucket.resetAt <= now) {
        publicRateLimitBuckets.delete(key);
      }
      if (publicRateLimitBuckets.size <= 8000) {
        break;
      }
    }
  }
  return true;
}

async function ensurePublicRateLimit(req, res, requestId, scopeKey) {
  if (PUBLIC_RATE_LIMIT_MAX <= 0) {
    return true;
  }

  try {
    const allowed = await ensurePublicRateLimitWithDb(req, res, requestId, scopeKey);
    if (!allowed) {
      return false;
    }
    if (shouldUseSharedRateLimit()) {
      return true;
    }
  } catch (error) {
    if (isMissingRateLimitTable(error)) {
      publicRateLimitDbAvailable = false;
      console.warn("[rate-limit] public_rate_limit_counters missing, fallback to memory limiter");
    } else {
      console.warn("[rate-limit] shared limiter failed, fallback to memory limiter");
    }
  }

  return ensurePublicRateLimitWithMemory(req, res, requestId, scopeKey);
}

async function tryServeStatic(pathname, res) {
  const requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const fullPath = path.resolve(WEB_ROOT, requested);
  const safeRootPrefix = `${WEB_ROOT}${path.sep}`;

  if (fullPath !== WEB_ROOT && !fullPath.startsWith(safeRootPrefix)) {
    return false;
  }

  try {
    const data = await readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    sendRaw(res, 200, contentType, data);
    return true;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

function notFound(res, requestId, pathname) {
  if (pathname.startsWith("/api/")) {
    sendJson(res, 404, {
      code: "NOT_FOUND",
      message: "route not found",
      request_id: requestId
    });
    return;
  }

  const body = Buffer.from("404 Not Found", "utf-8");
  sendRaw(res, 404, "text/plain; charset=utf-8", body);
}

function readJsonBody(req, maxSize) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxSize) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }

      try {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolve(JSON.parse(text));
      } catch (error) {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", (error) => {
      reject(error);
    });
  });
}

function toErrorResponse(error) {
  const message = String(error && error.message ? error.message : "");

  if (message === "INVALID_JSON") {
    return {
      status: 400,
      code: "INVALID_JSON",
      message: "request body must be valid json"
    };
  }

  if (message === "BODY_TOO_LARGE") {
    return {
      status: 413,
      code: "BODY_TOO_LARGE",
      message: "request body is too large"
    };
  }

  if (message === "DATABASE_NOT_CONFIGURED") {
    return {
      status: 503,
      code: "DATABASE_NOT_CONFIGURED",
      message: "set DATABASE_URL to enable this endpoint"
    };
  }

  if (message === "EMPTY_RECORDS") {
    return {
      status: 400,
      code: "EMPTY_RECORDS",
      message: "records must be a non-empty array"
    };
  }

  if (
    message === "INVALID_BATCH_FORMAT" ||
    message === "INVALID_BATCH_JSON" ||
    message === "INVALID_BATCH_PAYLOAD" ||
    message === "INVALID_BATCH_HEADERS" ||
    message === "EMPTY_BATCH_RECORDS" ||
    message === "BATCH_RECORD_LIMIT_EXCEEDED"
  ) {
    return {
      status: 400,
      code: message,
      message: "invalid batch import payload"
    };
  }

  if (message.startsWith("INVALID_")) {
    return {
      status: 400,
      code: message,
      message: "invalid request payload"
    };
  }

  if (message === "CAMPAIGN_NOT_FOUND") {
    return {
      status: 404,
      code: "CAMPAIGN_NOT_FOUND",
      message: "campaign not found"
    };
  }

  if (message === "CREATIVE_NOT_FOUND") {
    return {
      status: 404,
      code: "CREATIVE_NOT_FOUND",
      message: "creative not found"
    };
  }

  if (message === "AD_SLOT_CODE_EXISTS") {
    return {
      status: 409,
      code: "AD_SLOT_CODE_EXISTS",
      message: "slot code already exists"
    };
  }

  if (message === "AD_SLOT_TARGET_EXISTS") {
    return {
      status: 409,
      code: "AD_SLOT_TARGET_EXISTS",
      message: "slot target already exists"
    };
  }

  if (message === "INVALID_SLOT_OR_CAMPAIGN") {
    return {
      status: 400,
      code: "INVALID_SLOT_OR_CAMPAIGN",
      message: "slot_id or campaign_id is invalid"
    };
  }

  if (message === "SOURCE_NOT_FOUND") {
    return {
      status: 404,
      code: "SOURCE_NOT_FOUND",
      message: "source connector not found"
    };
  }

  if (message === "SOURCE_DOMAIN_EXISTS") {
    return {
      status: 409,
      code: "SOURCE_DOMAIN_EXISTS",
      message: "source for this domain already exists"
    };
  }

  if (
    message === "SOURCE_FEED_EMPTY" ||
    message === "INVALID_FEED_FORMAT" ||
    message === "SOURCE_PAUSED" ||
    message === "JSONLD_NOT_FOUND" ||
    message === "JSONLD_PRODUCT_EMPTY" ||
    message === "SITEMAP_EMPTY"
  ) {
    return {
      status: 400,
      code: message,
      message: "invalid source feed"
    };
  }

  if (message === "SOURCE_DISCOVER_NO_RECOMMENDED") {
    return {
      status: 422,
      code: "SOURCE_DISCOVER_NO_RECOMMENDED",
      message: "discover did not find a valid connector"
    };
  }

  if (message === "INVALID_JOB_ID") {
    return {
      status: 400,
      code: "INVALID_JOB_ID",
      message: "invalid job id"
    };
  }

  if (message === "JOB_NOT_FOUND") {
    return {
      status: 404,
      code: "JOB_NOT_FOUND",
      message: "job not found"
    };
  }

  if (message === "SOURCE_BATCH_JOB_TOO_BUSY") {
    return {
      status: 429,
      code: "SOURCE_BATCH_JOB_TOO_BUSY",
      message: "too many batch jobs running"
    };
  }

  if (message === "REMOTE_SOURCE_FORBIDDEN_HOST" || message === "REMOTE_SOURCE_DISALLOWED_HOST") {
    return {
      status: 403,
      code: message,
      message: "remote source host is not allowed"
    };
  }

  if (message === "REMOTE_SOURCE_TIMEOUT" || message.startsWith("REMOTE_SOURCE_FETCH_FAILED")) {
    return {
      status: 502,
      code: message,
      message: "failed to fetch remote source"
    };
  }

  if (message === "PERMISSION_DENIED" || message === "MERCHANT_SCOPE_REQUIRED") {
    return {
      status: 403,
      code: message,
      message: "permission denied"
    };
  }

  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "internal server error"
  };
}

const server = http.createServer(async (req, res) => {
  const requestId = randomUUID();
  const auth = authenticateRequest(req);
  const adScope = buildAdScope(auth);
  const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = requestUrl.pathname;

  if (req.method === "GET" && pathname === "/health") {
    const database = await checkDatabase();
    sendJson(res, 200, {
      code: "OK",
      message: "healthy",
      request_id: requestId,
      data: {
        service: "private-domain-aggregator-api",
        time: new Date().toISOString(),
        database
      }
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/auth/whoami") {
    sendJson(res, 200, {
      code: "OK",
      message: "success",
      request_id: requestId,
      data: {
        auth: {
          mode: auth.mode,
          authenticated: auth.authenticated,
          role: auth.role,
          token_present: auth.token_present,
          merchant_scope_id: auth.merchant_scope_id,
          merchant_scope_name: auth.merchant_scope_name
        },
        config: getAuthInfo()
      }
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/search") {
    try {
      const data = await searchClusters({
        query: requestUrl.searchParams.get("query") || "",
        sort: requestUrl.searchParams.get("sort") || "relevance",
        page: requestUrl.searchParams.get("page") || "1",
        page_size: requestUrl.searchParams.get("page_size") || "20"
      });

      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      sendJson(res, 500, {
        code: "SEARCH_INTERNAL_ERROR",
        message: "search failed",
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/public/serve") {
    if (!(await ensurePublicRateLimit(req, res, requestId, "ad-public-serve"))) {
      return;
    }

    try {
      const data = await serveAd(
        {
          slot_code: requestUrl.searchParams.get("slot_code") || "SEARCH_NATIVE_1",
          page: requestUrl.searchParams.get("page") || "",
          position: requestUrl.searchParams.get("position") || "",
          query: requestUrl.searchParams.get("query") || "",
          context: {
            source: "public-search-page"
          }
        },
        requestId
      );
      sendJson(res, 200, {
        code: "OK",
        message: "serve success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/import/products") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await importProductsBatch(payload);

      sendJson(res, 200, {
        code: "OK",
        message: "import success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/source/connectors") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const data = await listSourceConnectors();
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createSourceConnector(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connector created",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/validate") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await validateSourceConnector(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connector validation success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/discover") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await discoverSourceConnector(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connector discovery success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/discover-create") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await discoverAndCreateSourceConnector(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connector discover-create success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/discover-create/batch") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await discoverAndCreateSourceConnectorsBatch(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connectors discover-create batch finished",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/discover-create/batch/async") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createDiscoverCreateBatchJob(payload);
      sendJson(res, 202, {
        code: "OK",
        message: "source discover-create batch job accepted",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET") {
    const sourceBatchJobMatch = pathname.match(
      /^\/api\/source\/connectors\/discover-create\/batch\/jobs\/([a-zA-Z0-9-]+)$/
    );
    if (sourceBatchJobMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
        return;
      }

      try {
        const jobId = sourceBatchJobMatch[1];
        const data = await getSourceBatchJob(jobId);
        sendJson(res, 200, {
          code: "OK",
          message: "source batch job status success",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/batch/validate") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await validateSourceConnectorsBatch(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connectors batch validation success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/batch/create") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createSourceConnectorsBatch(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "source connectors batch create finished",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/sync-all") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await syncAllSourceConnectors(payload?.limit);
      sendJson(res, 200, {
        code: "OK",
        message: "sync all finished",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/source/connectors/sync-due") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await syncDueSourceConnectors(payload?.limit);
      sendJson(res, 200, {
        code: "OK",
        message: "sync due finished",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/overview") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await getAdOverview(adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/trends") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await getAdTrends(requestUrl.searchParams.get("days"), adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/campaigns") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await listAdCampaigns(adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/slots") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await listAdSlots();
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/creatives") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await listAdCreatives(adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "GET" && pathname === "/api/ad/slot-targets") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const data = await listAdSlotTargets(adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "success",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/ad/campaigns") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createAdCampaign(payload, adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "campaign created",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/ad/slots") {
    if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createAdSlot(payload);
      sendJson(res, 200, {
        code: "OK",
        message: "slot created",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/ad/creatives") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createAdCreative(payload, adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "creative created",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST" && pathname === "/api/ad/slot-targets") {
    if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
      return;
    }

    try {
      const payload = await readJsonBody(req, MAX_BODY_SIZE);
      const data = await createAdSlotTarget(payload, adScope);
      sendJson(res, 200, {
        code: "OK",
        message: "slot target created",
        request_id: requestId,
        data
      });
      return;
    } catch (error) {
      const mapped = toErrorResponse(error);
      sendJson(res, mapped.status, {
        code: mapped.code,
        message: mapped.message,
        request_id: requestId
      });
      return;
    }
  }

  if (req.method === "POST") {
    const sourceStatusMatch = pathname.match(/^\/api\/source\/connectors\/(\d+)\/status\/(active|paused)$/);
    if (sourceStatusMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
        return;
      }

      try {
        const sourceId = sourceStatusMatch[1];
        const status = sourceStatusMatch[2];
        const data = await updateSourceConnectorStatus(sourceId, status);
        sendJson(res, 200, {
          code: "OK",
          message: "source status updated",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    const sourceSyncMatch = pathname.match(/^\/api\/source\/connectors\/(\d+)\/sync$/);
    if (sourceSyncMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
        return;
      }

      try {
        const sourceId = sourceSyncMatch[1];
        const data = await syncSourceConnector(sourceId);
        sendJson(res, 200, {
          code: "OK",
          message: "source sync finished",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    if (pathname === "/api/ad/public/track/impression") {
      if (!(await ensurePublicRateLimit(req, res, requestId, "ad-public-track-impression"))) {
        return;
      }

      try {
        const payload = await readJsonBody(req, MAX_BODY_SIZE);
        const data = await trackAdImpression(withPublicImpressionSignals(req, payload));
        sendJson(res, 200, {
          code: "OK",
          message: "impression tracked",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    if (pathname === "/api/ad/public/track/click") {
      if (!(await ensurePublicRateLimit(req, res, requestId, "ad-public-track-click"))) {
        return;
      }

      try {
        const payload = await readJsonBody(req, MAX_BODY_SIZE);
        if (payload?.impression_id === null || payload?.impression_id === undefined || payload?.impression_id === "") {
          sendJson(res, 400, {
            code: "INVALID_IMPRESSION_ID",
            message: "impression_id is required for public click tracking",
            request_id: requestId
          });
          return;
        }

        const data = await trackAdClick(withPublicClickSignals(req, payload));
        sendJson(res, 200, {
          code: "OK",
          message: "click tracked",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    if (pathname === "/internal/ad/serve") {
      if (!ensureAuthorized(res, requestId, auth, ["internal", "operator"])) {
        return;
      }

      try {
        const payload = await readJsonBody(req, MAX_BODY_SIZE);
        const data = await serveAd(payload, requestId);
        sendJson(res, 200, {
          code: "OK",
          message: "serve success",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    if (pathname === "/internal/ad/track/impression") {
      if (!ensureAuthorized(res, requestId, auth, ["internal", "operator"])) {
        return;
      }

      try {
        const payload = await readJsonBody(req, MAX_BODY_SIZE);
        const data = await trackAdImpression(payload);
        sendJson(res, 200, {
          code: "OK",
          message: "impression tracked",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    if (pathname === "/internal/ad/track/click") {
      if (!ensureAuthorized(res, requestId, auth, ["internal", "operator"])) {
        return;
      }

      try {
        const payload = await readJsonBody(req, MAX_BODY_SIZE);
        const data = await trackAdClick(payload);
        sendJson(res, 200, {
          code: "OK",
          message: "click tracked",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    const creativeAuditMatch = pathname.match(
      /^\/api\/ad\/creatives\/(\d+)\/audit\/(pending|approved|rejected)$/
    );
    if (creativeAuditMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
        return;
      }

      try {
        const creativeId = creativeAuditMatch[1];
        const auditStatus = creativeAuditMatch[2];
        const data = await updateAdCreativeAudit(creativeId, auditStatus);
        sendJson(res, 200, {
          code: "OK",
          message: "creative audit updated",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }

    const statusMatch = pathname.match(/^\/api\/ad\/campaigns\/(\d+)\/(start|pause)$/);
    if (statusMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator", "merchant"])) {
        return;
      }

      try {
        const campaignId = statusMatch[1];
        const action = statusMatch[2];
        const data = await updateAdCampaignStatus(campaignId, action, adScope);
        sendJson(res, 200, {
          code: "OK",
          message: "campaign updated",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }
  }

  if (req.method === "DELETE") {
    const sourceDeleteMatch = pathname.match(/^\/api\/source\/connectors\/(\d+)$/);
    if (sourceDeleteMatch) {
      if (!ensureAuthorized(res, requestId, auth, ["operator"])) {
        return;
      }

      try {
        const sourceId = sourceDeleteMatch[1];
        const data = await deleteSourceConnector(sourceId);
        sendJson(res, 200, {
          code: "OK",
          message: "source deleted",
          request_id: requestId,
          data
        });
        return;
      } catch (error) {
        const mapped = toErrorResponse(error);
        sendJson(res, mapped.status, {
          code: mapped.code,
          message: mapped.message,
          request_id: requestId
        });
        return;
      }
    }
  }

  if (req.method === "GET") {
    try {
      const served = await tryServeStatic(pathname, res);
      if (served) {
        return;
      }
    } catch (error) {
      sendJson(res, 500, {
        code: "STATIC_INTERNAL_ERROR",
        message: "static file serving failed",
        request_id: requestId
      });
      return;
    }
  }

  notFound(res, requestId, pathname);
});

const sourceWorker = startSourceSyncWorker();
if (sourceWorker.enabled) {
  console.log(
    `source sync worker enabled (tick=${sourceWorker.tick_seconds}s, batch=${sourceWorker.batch_size}, fail_cooldown=${sourceWorker.fail_cooldown_seconds}s)`
  );
} else {
  console.log(`source sync worker disabled (${sourceWorker.reason})`);
}

server.listen(PORT, HOST, () => {
  console.log(`server listening on http://${HOST}:${PORT}`);
});
