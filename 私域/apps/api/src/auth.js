const AUTH_MODE = String(process.env.AUTH_MODE || "optional").trim().toLowerCase();
const MERCHANT_SCOPE_ID = Number.parseInt(String(process.env.MERCHANT_SCOPE_ID || "1"), 10);
const MERCHANT_SCOPE_NAME = String(process.env.MERCHANT_SCOPE_NAME || "A Mobile").trim();
const RAW_MERCHANT_TOKENS_JSON = String(process.env.MERCHANT_TOKENS_JSON || "").trim();

const VALID_MODES = new Set(["off", "optional", "required"]);

function splitTokenList(...rawValues) {
  const tokens = [];
  for (const raw of rawValues) {
    const text = String(raw || "").trim();
    if (!text) {
      continue;
    }
    const parts = text
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    for (const token of parts) {
      tokens.push(token);
    }
  }
  return Array.from(new Set(tokens));
}

const OPERATOR_TOKENS = new Set(
  splitTokenList(process.env.OPERATOR_TOKENS, process.env.OPERATOR_TOKEN || "dev-operator-token")
);
const INTERNAL_TOKENS = new Set(
  splitTokenList(process.env.INTERNAL_TOKENS, process.env.INTERNAL_TOKEN || "dev-internal-token")
);

function normalizeMerchantScopeId(value) {
  if (Number.isNaN(value) || value <= 0) {
    return null;
  }
  return value;
}

function normalizeMode(value) {
  if (!VALID_MODES.has(value)) {
    return "optional";
  }
  return value;
}

function normalizeScopeShape(scopeInput) {
  const merchantId = normalizeMerchantScopeId(
    Number.parseInt(String(scopeInput?.merchant_id ?? scopeInput?.merchantId ?? ""), 10)
  );
  const merchantName = String(
    scopeInput?.merchant_name ?? scopeInput?.merchantName ?? scopeInput?.name ?? ""
  ).trim();
  return {
    merchant_scope_id: merchantId,
    merchant_scope_name: merchantName || null
  };
}

function parseMerchantTokenMapFromJson(rawJson) {
  if (!rawJson) {
    return new Map();
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    console.warn("[auth] invalid MERCHANT_TOKENS_JSON, fallback to single merchant token");
    return new Map();
  }

  const mappings = new Map();

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const token = String(item?.token || "").trim();
      if (!token) {
        continue;
      }
      mappings.set(token, normalizeScopeShape(item));
    }
    return mappings;
  }

  if (parsed && typeof parsed === "object") {
    for (const [tokenKey, value] of Object.entries(parsed)) {
      const token = String(tokenKey || "").trim();
      if (!token) {
        continue;
      }
      if (value && typeof value === "object") {
        mappings.set(token, normalizeScopeShape(value));
        continue;
      }
      if (typeof value === "number" || (typeof value === "string" && String(value).trim())) {
        const parsedId = Number.parseInt(String(value), 10);
        mappings.set(token, {
          merchant_scope_id: normalizeMerchantScopeId(parsedId),
          merchant_scope_name: null
        });
        continue;
      }
      mappings.set(token, {
        merchant_scope_id: null,
        merchant_scope_name: null
      });
    }
  }

  return mappings;
}

function buildMerchantTokenScopes() {
  const jsonMappings = parseMerchantTokenMapFromJson(RAW_MERCHANT_TOKENS_JSON);
  if (jsonMappings.size > 0) {
    return jsonMappings;
  }

  const fallbackToken = String(process.env.MERCHANT_TOKEN || "dev-merchant-token").trim();
  if (!fallbackToken) {
    return new Map();
  }
  return new Map([
    [
      fallbackToken,
      {
        merchant_scope_id: normalizeMerchantScopeId(MERCHANT_SCOPE_ID),
        merchant_scope_name: MERCHANT_SCOPE_NAME || null
      }
    ]
  ]);
}

const MERCHANT_TOKEN_SCOPES = buildMerchantTokenScopes();

function parseAuthorizationHeader(authorizationValue) {
  const raw = String(authorizationValue || "").trim();
  if (!raw) {
    return null;
  }

  const bearerPrefix = /^Bearer\s+/i;
  if (bearerPrefix.test(raw)) {
    return raw.replace(bearerPrefix, "").trim() || null;
  }

  return raw;
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  const apiKeyHeader = req.headers["x-api-key"];

  const fromAuth = parseAuthorizationHeader(authHeader);
  if (fromAuth) {
    return fromAuth;
  }

  const fromApiKey = String(apiKeyHeader || "").trim();
  if (fromApiKey) {
    return fromApiKey;
  }

  return null;
}

function resolveRoleByToken(token) {
  if (!token) {
    return null;
  }

  if (OPERATOR_TOKENS.has(token)) {
    return {
      role: "operator",
      merchant_scope_id: null,
      merchant_scope_name: null
    };
  }

  if (INTERNAL_TOKENS.has(token)) {
    return {
      role: "internal",
      merchant_scope_id: null,
      merchant_scope_name: null
    };
  }

  const merchantScope = MERCHANT_TOKEN_SCOPES.get(token);
  if (merchantScope) {
    return {
      role: "merchant",
      merchant_scope_id: merchantScope.merchant_scope_id,
      merchant_scope_name: merchantScope.merchant_scope_name
    };
  }

  return {
    role: null,
    merchant_scope_id: null,
    merchant_scope_name: null
  };
}

export function getAuthMode() {
  return normalizeMode(AUTH_MODE);
}

export function getAuthInfo() {
  return {
    mode: getAuthMode(),
    roles: ["guest", "merchant", "operator", "internal"],
    merchant_scope_default: {
      merchant_id: normalizeMerchantScopeId(MERCHANT_SCOPE_ID),
      merchant_name: MERCHANT_SCOPE_NAME || null
    },
    token_config: {
      operator_tokens_count: OPERATOR_TOKENS.size,
      merchant_tokens_count: MERCHANT_TOKEN_SCOPES.size,
      internal_tokens_count: INTERNAL_TOKENS.size
    }
  };
}

export function authenticateRequest(req) {
  const mode = getAuthMode();
  const token = extractToken(req);
  const resolved = resolveRoleByToken(token);
  const role = resolved?.role || null;

  if (!token) {
    return {
      mode,
      authenticated: false,
      role: "guest",
      token_present: false,
      merchant_scope_id: null,
      merchant_scope_name: null
    };
  }

  if (!role) {
    return {
      mode,
      authenticated: false,
      role: "guest",
      token_present: true,
      merchant_scope_id: null,
      merchant_scope_name: null
    };
  }

  return {
    mode,
    authenticated: true,
    role,
    token_present: true,
    merchant_scope_id: role === "merchant" ? resolved.merchant_scope_id : null,
    merchant_scope_name: role === "merchant" ? resolved.merchant_scope_name : null
  };
}

export function buildAdScope(auth) {
  if (!auth || auth.role !== "merchant") {
    return {
      restricted: false,
      merchant_id: null,
      merchant_name: null
    };
  }

  return {
    restricted: true,
    merchant_id: auth.merchant_scope_id || null,
    merchant_name: auth.merchant_scope_name || null
  };
}

export function authorizeRoles(auth, allowedRoles) {
  const mode = getAuthMode();

  if (mode === "off") {
    return { ok: true };
  }

  const allowed = new Set(allowedRoles || []);
  if (!auth || !auth.authenticated) {
    return {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      message: "authentication required"
    };
  }

  if (!allowed.has(auth.role)) {
    return {
      ok: false,
      status: 403,
      code: "AUTH_FORBIDDEN",
      message: "permission denied"
    };
  }

  return { ok: true };
}
