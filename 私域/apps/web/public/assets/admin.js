const TOKEN_STORAGE_KEY = "private_agg_auth_token";

const dbStatus = document.querySelector("#db-status");
const authTokenInput = document.querySelector("#auth-token");
const saveAuthButton = document.querySelector("#save-auth");
const clearAuthButton = document.querySelector("#clear-auth");
const authState = document.querySelector("#auth-state");

const input = document.querySelector("#import-input");
const result = document.querySelector("#import-result");
const fillSampleButton = document.querySelector("#fill-sample");
const clearButton = document.querySelector("#clear-json");
const submitButton = document.querySelector("#submit-import");
let canImport = false;

const samplePayload = {
  records: [
    {
      website: {
        name: "Shop A",
        domain: "shop-a.com"
      },
      merchant: {
        name: "A Mobile",
        contact: "owner@shop-a.com"
      },
      cluster: {
        canonical_title: "Apple iPhone 15 128GB",
        brand: "Apple",
        model: "iPhone 15",
        category: "phone",
        confidence_score: 0.98
      },
      product: {
        source_product_id: "iphone15-128-black",
        title: "Apple iPhone 15 128GB Black",
        description: "Official stock",
        image_urls: ["https://shop-a.com/img/iphone15.jpg"]
      },
      offer: {
        sku_code: "ip15-128-black",
        list_price: 5399,
        sale_price: 4999,
        currency: "CNY",
        stock: 14,
        product_url: "https://shop-a.com/item/iphone15-128"
      },
      match: {
        source: "manual",
        score: 0.98
      }
    },
    {
      website: {
        name: "Shop B",
        domain: "shop-b.com"
      },
      merchant: {
        name: "B Digital",
        contact: "owner@shop-b.com"
      },
      cluster: {
        canonical_title: "Apple iPhone 15 128GB",
        brand: "Apple",
        model: "iPhone 15",
        category: "phone",
        confidence_score: 0.96
      },
      product: {
        source_product_id: "iphone15-128",
        title: "iPhone 15 128GB",
        description: "Store B stock",
        image_urls: ["https://shop-b.com/img/iphone15.jpg"]
      },
      offer: {
        sku_code: "ip15-128",
        list_price: 5499,
        sale_price: 5099,
        currency: "CNY",
        stock: 9,
        product_url: "https://shop-b.com/product/10086"
      },
      match: {
        source: "manual",
        score: 0.96
      }
    }
  ]
};

function printResult(content) {
  if (typeof content === "string") {
    result.textContent = content;
    return;
  }
  result.textContent = JSON.stringify(content, null, 2);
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

function normalizeAuthState(authInput) {
  const auth = authInput || {};
  const mode = String(auth.mode || "optional");
  const rawRole = String(auth.role || "guest");
  const bypass = mode === "off";
  const role = bypass && rawRole === "guest" ? "operator" : rawRole;
  const authenticated = bypass ? true : auth.authenticated === true;

  return {
    mode,
    raw_role: rawRole,
    role,
    authenticated,
    merchant_scope_id: auth.merchant_scope_id,
    merchant_scope_name: auth.merchant_scope_name
  };
}

function buildHeaders(customHeaders) {
  const headers = new Headers(customHeaders || {});
  const token = getSavedToken();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }
  return headers;
}

async function requestJson(url, options) {
  const requestOptions = { ...(options || {}) };
  requestOptions.headers = buildHeaders(requestOptions.headers);

  const response = await fetch(url, requestOptions);
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.message || "request failed");
    error.payload = payload;
    throw error;
  }
  return payload;
}

function setDbStatus(database) {
  if (!database) {
    dbStatus.textContent = "数据库状态: 未知";
    return;
  }

  if (!database.enabled) {
    dbStatus.textContent = "数据库状态: 未配置（请设置 DATABASE_URL）";
    return;
  }

  if (!database.ready) {
    dbStatus.textContent = `数据库状态: 不可用 (${database.reason || "连接失败"})`;
    return;
  }

  dbStatus.textContent = "数据库状态: 可用";
}

function setAuthState(authPayload) {
  if (!authPayload) {
    authState.textContent = "认证状态: 未知";
    canImport = false;
    submitButton.disabled = true;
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
  authState.textContent = `认证状态: ${state} · 角色: ${roleLabel} · 模式: ${auth.mode}${scopeText}`;
  canImport = auth.authenticated && (auth.role === "operator" || auth.role === "merchant");
  submitButton.disabled = !canImport;
}

async function loadHealth() {
  try {
    const payload = await requestJson("/health");
    setDbStatus(payload.data?.database);
  } catch (error) {
    setDbStatus(null);
  }
}

async function loadWhoAmI() {
  try {
    const payload = await requestJson("/api/auth/whoami");
    setAuthState(payload.data);
  } catch (error) {
    setAuthState(null);
  }
}

fillSampleButton.addEventListener("click", () => {
  input.value = JSON.stringify(samplePayload, null, 2);
});

clearButton.addEventListener("click", () => {
  input.value = "";
  printResult("等待导入...");
});

saveAuthButton.addEventListener("click", async () => {
  saveToken(authTokenInput.value);
  await loadWhoAmI();
});

clearAuthButton.addEventListener("click", async () => {
  authTokenInput.value = "";
  saveToken("");
  await loadWhoAmI();
});

submitButton.addEventListener("click", async () => {
  if (!canImport) {
    printResult({
      code: "AUTH_FORBIDDEN",
      message: "当前角色无导入权限，请使用 operator 或 merchant token"
    });
    return;
  }

  const raw = input.value.trim();
  if (!raw) {
    printResult({
      code: "EMPTY_INPUT",
      message: "请先输入导入 JSON"
    });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (error) {
    printResult({
      code: "INVALID_JSON",
      message: "JSON 格式错误，请检查后重试"
    });
    return;
  }

  printResult("导入中...");
  submitButton.disabled = true;

  try {
    const data = await requestJson("/api/import/products", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    printResult(data);
    await Promise.all([loadHealth(), loadWhoAmI()]);
  } catch (error) {
    printResult(
      error.payload || {
        code: "NETWORK_ERROR",
        message: "请求失败，请检查服务是否启动"
      }
    );
  } finally {
    submitButton.disabled = !canImport;
  }
});

window.addEventListener("DOMContentLoaded", async () => {
  input.value = JSON.stringify(samplePayload, null, 2);

  const savedToken = getSavedToken();
  authTokenInput.value = savedToken || "dev-operator-token";
  if (!savedToken) {
    saveToken(authTokenInput.value);
  }

  await Promise.all([loadHealth(), loadWhoAmI()]);
});
