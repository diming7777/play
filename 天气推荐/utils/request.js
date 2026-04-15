// ==========================================
// 网络配置
// ==========================================
// 本地开发配置（可用 wx.setStorageSync('server_base_url', 'http://<ip>:8787') 覆盖）
const LOCAL_PORT = '8787';
const DEVTOOLS_BASE_URL = `http://127.0.0.1:${LOCAL_PORT}`;

// 线上服务器配置
const PROD_URL = 'https://your-domain.com';

function isHttpUrl(url) {
  return /^https?:\/\/.+/i.test(String(url || '').trim());
}

function normalizeUrl(url) {
  var raw = String(url || '').trim().replace(/\/+$/, '');
  return isHttpUrl(raw) ? raw : '';
}

function isLoopbackBase(url) {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(String(url || '').trim());
}

function getEnvVersion() {
  try {
    if (!wx.getAccountInfoSync) return 'develop';
    const info = wx.getAccountInfoSync();
    return info && info.miniProgram && info.miniProgram.envVersion
      ? info.miniProgram.envVersion
      : 'develop';
  } catch {
    return 'develop';
  }
}

function isDevtools() {
  try {
    const info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    return !!(info && info.platform === 'devtools');
  } catch {
    return false;
  }
}

function getStoredBaseUrl() {
  try {
    return (wx.getStorageSync('server_base_url') || '').trim();
  } catch {
    return '';
  }
}

function resolveServerBaseUrl() {
  const devtools = isDevtools();
  const envVersion = getEnvVersion();
  const stored = normalizeUrl(getStoredBaseUrl());

  if (stored) {
    return stored;
  }

  if (envVersion === 'release') {
    return normalizeUrl(PROD_URL);
  }
  if (devtools) {
    return normalizeUrl(DEVTOOLS_BASE_URL);
  }
  // 真机开发态无法可靠推断电脑局域网地址，必须由设置页显式配置。
  return '';
}

const BASE_URL = resolveServerBaseUrl();
var API_BASE_URL = BASE_URL;

console.log('[Request] 当前请求地址:', BASE_URL || '(empty)');

function setBaseUrl(url) {
  var normalized = normalizeUrl(url);
  API_BASE_URL = normalized || resolveServerBaseUrl();
}

function getBaseUrl() {
  return API_BASE_URL || resolveServerBaseUrl();
}

function buildBaseCandidates(baseUrl) {
  var primary = normalizeUrl(baseUrl) || resolveServerBaseUrl();
  var list = [];
  function push(base) {
    var normalized = normalizeUrl(base);
    if (!normalized) return;
    if (list.indexOf(normalized) < 0) list.push(normalized);
  }

  push(primary);

  if (isDevtools()) {
    push(DEVTOOLS_BASE_URL);
    push(`http://localhost:${LOCAL_PORT}`);
  }
  return list;
}

function shouldRetry(err) {
  if (!err) return false;
  var code = Number(err.statusCode) || 0;
  if (code >= 500 || code === 0) return true;
  var msg = String(err.errMsg || '');
  return msg.indexOf('request:fail') >= 0 || msg.indexOf('timeout') >= 0;
}

function request(opts) {
  opts = opts || {};
  var url = opts.url;
  var method = opts.method || 'GET';
  var data = opts.data || {};
  var baseUrl = opts.baseUrl || getBaseUrl();
  var header = opts.header || {};
  var mergedHeader = { 'Content-Type': 'application/json' };
  var bases = buildBaseCandidates(baseUrl);
  for (var k in header) {
    if (Object.prototype.hasOwnProperty.call(header, k)) mergedHeader[k] = header[k];
  }
  var normalizedPath = String(url || '').replace(/^\/+/, '');
  return new Promise(function(resolve, reject) {
    if (!bases.length) {
      var baseErr = new Error('base_url_not_configured');
      baseErr.code = 'BASE_URL_NOT_CONFIGURED';
      return reject(baseErr);
    }

    function run(index, lastErr) {
      if (index >= bases.length) return reject(lastErr || new Error('request_failed'));
      var normalizedBase = String(bases[index] || '').replace(/\/+$/, '');
      if (!normalizedBase) return run(index + 1, lastErr);
      wx.request({
        url: normalizedBase + '/' + normalizedPath,
        method: method,
        data: data,
        header: mergedHeader,
        success: function(res) {
          const statusCode = Number(res.statusCode) || 0;
          if (statusCode >= 200 && statusCode < 300) {
            return resolve(res);
          }
          const err = new Error(`HTTP_${statusCode}`);
          err.statusCode = statusCode;
          err.response = res;
          if (shouldRetry(err)) return run(index + 1, err);
          reject(err);
        },
        fail: function(err) {
          if (shouldRetry(err)) return run(index + 1, err);
          reject(err);
        },
      });
    }
    run(0, null);
  });
}

module.exports = { request, setBaseUrl, getBaseUrl, resolveServerBaseUrl };
