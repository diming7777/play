const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const { getCurrentWeather } = require('./weather');
const { reverseGeocode, searchCity } = require('./location');
const { chat } = require('./chat');
const {
  wxLogin,
  registerSubscribe,
  sendDailyTemplate,
  resolveOpenidFromAuthHeader
} = require('./wechat');

const OUTFIT_CATEGORIES = ['T恤', '衬衫', '外套', '羽绒服', '毛衣', '裤子', '裙子', '运动装', '鞋子', '配饰'];
const OUTFIT_ALIASES = {
  '短袖': 'T恤',
  '长袖': '衬衫',
  '衬衣': '衬衫',
  '卫衣': '毛衣',
  '针织': '毛衣',
  '毛衫': '毛衣',
  '夹克': '外套',
  '风衣': '外套',
  '大衣': '外套',
  '棉服': '外套',
  '羽绒': '羽绒服',
  '牛仔裤': '裤子',
  '长裤': '裤子',
  '休闲裤': '裤子',
  '运动裤': '裤子',
  '半身裙': '裙子',
  '连衣裙': '裙子',
  '运动鞋': '鞋子',
  '球鞋': '鞋子',
  '帽子': '配饰',
  '围巾': '配饰',
  '手套': '配饰',
  '配件': '配饰'
};

const NODE_ENV = String(process.env.NODE_ENV || '').toLowerCase() || 'development';
const IS_PROD = NODE_ENV === 'production';
const DEFAULT_AI_BASE_URL = 'https://api.deepseek.com';
const PORT = Number(process.env.PORT || 8787);
const PUBLIC_BASE_URL = String(process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
const ADMIN_API_TOKEN = String(process.env.ADMIN_API_TOKEN || '').trim();
const ALLOW_CLIENT_API_KEY = String(
  process.env.ALLOW_CLIENT_API_KEY || (IS_PROD ? 'false' : 'true')
).toLowerCase() === 'true';
const ALLOW_PRIVATE_AI_BASE = String(process.env.ALLOW_PRIVATE_AI_BASE || '').toLowerCase() === 'true';
const AI_BASE_ALLOWLIST = String(
  process.env.AI_BASE_ALLOWLIST || 'api.deepseek.com,api.openai.com'
).split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const CORS_ORIGINS = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOWED_UPLOAD_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function normalizeCategory(name) {
  if (!name) return '';
  const raw = String(name).trim();
  if (!raw) return '';
  if (OUTFIT_CATEGORIES.includes(raw)) return raw;
  for (const key in OUTFIT_ALIASES) {
    if (raw.includes(key)) return OUTFIT_ALIASES[key];
  }
  return '';
}

function normalizeOutfit(outfit) {
  if (!outfit || typeof outfit !== 'object') {
    return { inner: '', outer: '', bottom: '', shoes: '', accessories: '' };
  }
  return {
    inner: normalizeCategory(outfit.inner || ''),
    outer: normalizeCategory(outfit.outer || ''),
    bottom: normalizeCategory(outfit.bottom || ''),
    shoes: normalizeCategory(outfit.shoes || ''),
    accessories: normalizeCategory(outfit.accessories || '')
  };
}

function parseVec3Env(raw, fallback) {
  if (!raw) return fallback;
  const text = String(raw);
  const parts = text.split(/[,\s]+/).filter(Boolean).map(Number);
  if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
    return { x: parts[0], y: parts[1], z: parts[2] };
  }
  return fallback;
}

function normalizeModelType(raw) {
  const t = String(raw || '').toLowerCase();
  if (t.includes('vrm')) return 'vrm';
  if (t.includes('glb')) return 'glb';
  if (t.includes('gltf')) return 'gltf';
  return 'gltf';
}

function normalizeMaterialMode(raw, modelType) {
  const v = String(raw || '').toLowerCase().trim();
  if (v === 'normal') return 'normal';
  if (v === 'standard' || v === 'compat' || v === 'pbr') return 'standard';
  if (v === 'original' || v === 'off' || v === 'none') return 'original';
  // VRM in embedded WebView is more stable with standard PBR fallback.
  if (modelType === 'vrm') return 'standard';
  return 'original';
}

function getAvatar3dModelConfig() {
  const url = process.env.AVATAR3D_MODEL_URL || '';
  const type = normalizeModelType(process.env.AVATAR3D_MODEL_TYPE || '');
  const materialMode = normalizeMaterialMode(process.env.AVATAR3D_MODEL_MATERIAL_MODE || '', type);
  const scaleRaw = Number(process.env.AVATAR3D_MODEL_SCALE || 1);
  const scale = Number.isFinite(scaleRaw) && scaleRaw > 0 ? scaleRaw : 1;
  const offset = parseVec3Env(process.env.AVATAR3D_MODEL_OFFSET || '0,0,0', { x: 0, y: 0, z: 0 });
  const rotation = parseVec3Env(process.env.AVATAR3D_MODEL_ROTATION || '0,0,0', { x: 0, y: 0, z: 0 });
  const autoFitRaw = String(process.env.AVATAR3D_MODEL_AUTOFIT || '').toLowerCase();
  const autoFit = autoFitRaw === '0' || autoFitRaw === 'false' ? false : true;
  return {
    url,
    type,
    materialMode,
    scale,
    offset,
    rotation,
    autoFit
  };
}

function buildFallbackOutfit(categories, weather) {
  const available = (Array.isArray(categories) ? categories : [])
    .map(normalizeCategory)
    .filter((c) => c);
  if (!available.length) return { inner: '', outer: '', bottom: '', shoes: '', accessories: '' };

  const tempRaw = Number((weather && (weather.feelsLike ?? weather.temp)) ?? 20);
  const temp = Number.isFinite(tempRaw) ? tempRaw : 20;
  const wind = Number((weather && weather.windScale) ?? 0);
  const precipitation = Number((weather && weather.precipitation) ?? 0);

  const pick = (list) => list.find((c) => available.includes(c)) || '';

  const innerList = temp <= 8
    ? ['毛衣', '衬衫', '运动装', 'T恤']
    : temp <= 18
      ? ['衬衫', 'T恤', '运动装', '毛衣']
      : ['T恤', '衬衫', '运动装', '毛衣'];
  const outerList = temp <= 6
    ? ['羽绒服', '外套']
    : temp <= 16
      ? ['外套', '羽绒服']
      : temp <= 22
        ? ['外套']
        : [];
  const bottomList = temp >= 24 ? ['裙子', '裤子'] : ['裤子', '裙子'];

  const inner = pick(innerList);
  const outer = pick(outerList);
  const bottom = pick(bottomList);
  const shoes = pick(['鞋子']);
  const accessories = (precipitation > 0 || wind >= 5 || temp <= 8) ? pick(['配饰']) : '';

  return { inner, outer, bottom, shoes, accessories };
}

function uniqCategories(list) {
  const out = [];
  const src = Array.isArray(list) ? list : [];
  src.forEach((item) => {
    const normalized = normalizeCategory(item);
    if (!normalized) return;
    if (!out.includes(normalized)) out.push(normalized);
  });
  return out;
}

function normalizeWardrobeSummary(input) {
  const counts = {};
  let total = 0;
  const raw = input && typeof input === 'object' ? input : {};
  Object.keys(raw).forEach((name) => {
    const cat = normalizeCategory(name);
    if (!cat) return;
    const count = Math.max(0, Number(raw[name]) || 0);
    if (!count) return;
    counts[cat] = (counts[cat] || 0) + count;
    total += count;
  });
  return { counts, total, categories: Object.keys(counts) };
}

function sanitizeOutfitByAvailable(outfit, availableCategories) {
  const allowed = new Set(uniqCategories(availableCategories));
  const normalized = normalizeOutfit(outfit || {});
  if (!allowed.size) return normalized;
  return {
    inner: allowed.has(normalized.inner) ? normalized.inner : '',
    outer: allowed.has(normalized.outer) ? normalized.outer : '',
    bottom: allowed.has(normalized.bottom) ? normalized.bottom : '',
    shoes: allowed.has(normalized.shoes) ? normalized.shoes : '',
    accessories: allowed.has(normalized.accessories) ? normalized.accessories : ''
  };
}

function buildWardrobePromptText(wardrobeSummary) {
  if (!wardrobeSummary || !wardrobeSummary.categories || !wardrobeSummary.categories.length) {
    return '（空）';
  }
  return wardrobeSummary.categories.map((cat) => `${cat} x${wardrobeSummary.counts[cat] || 0}`).join('、');
}

function buildRuleAdvice(weather, outfit, wardrobeSummary) {
  const w = weather && typeof weather === 'object' ? weather : {};
  const temp = (w.feelsLike !== undefined && w.feelsLike !== null && w.feelsLike !== '-') ? w.feelsLike : w.temp;
  const weatherPart = (temp !== undefined && temp !== null && temp !== '-')
    ? `体感约${temp}°C，${w.text || '当前天气'}`
    : (w.text || '当前天气');
  const lines = [];
  const pushPart = (label, value) => {
    if (!value) return;
    lines.push(value === label ? label : `${label}${value}`);
  };
  pushPart('内搭', outfit.inner);
  pushPart('外套', outfit.outer);
  pushPart('下装', outfit.bottom);
  pushPart('鞋子', outfit.shoes);
  pushPart('配饰', outfit.accessories);
  const outfitText = lines.length ? lines.join('，') : '请先补充更多衣物分类';
  const wardrobeText = wardrobeSummary && wardrobeSummary.total
    ? `（衣橱共${wardrobeSummary.total}件）`
    : '';
  return `${weatherPart}，建议：${outfitText}${wardrobeText}。`;
}

function parseCoordinate(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  if (num < min || num > max) return null;
  return num;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function isPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (host.startsWith('10.')) return true;
  if (host.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  return false;
}

function normalizeBaseOrigin(raw, fallback) {
  const text = String(raw || '').trim();
  if (!text) return fallback || '';
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback || '';
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback || '';
  }
}

function isAllowedAiHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  return AI_BASE_ALLOWLIST.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

function resolveAiBaseUrl(raw) {
  const fallback = normalizeBaseOrigin(
    process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || DEFAULT_AI_BASE_URL,
    DEFAULT_AI_BASE_URL
  );
  const candidate = normalizeBaseOrigin(raw, fallback);
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    if (isAllowedAiHost(parsed.hostname)) return `${parsed.protocol}//${parsed.host}`;
    if (!IS_PROD && ALLOW_PRIVATE_AI_BASE && isPrivateHost(parsed.hostname)) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function getPublicBaseUrl() {
  if (PUBLIC_BASE_URL) return normalizeBaseOrigin(PUBLIC_BASE_URL, `http://127.0.0.1:${PORT}`);
  return `http://127.0.0.1:${PORT}`;
}

function createRateLimiter(name, max, windowMs) {
  const hits = new Map();
  const ttl = Number(windowMs) > 0 ? Number(windowMs) : 60 * 1000;
  const limit = Number(max) > 0 ? Number(max) : 60;
  let gcTick = 0;
  return function rateLimitMiddleware(req, res, next) {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const key = `${name}:${ip}`;
    const now = Date.now();

    gcTick += 1;
    // 定期清理过期桶，避免常驻进程内存持续增长。
    if (gcTick % 256 === 0 || hits.size > 5000) {
      for (const [bucketKey, bucket] of hits.entries()) {
        if (!bucket || now - bucket.start >= ttl) {
          hits.delete(bucketKey);
        }
      }
    }

    const bucket = hits.get(key);
    if (!bucket || now - bucket.start >= ttl) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      return res.status(429).json({ error: 'too_many_requests' });
    }
    next();
  };
}

function requireAdmin(req, res, next) {
  const ip = String(req.ip || req.socket?.remoteAddress || '').toLowerCase();
  const isLocalReq = ip === '::1' || ip === '::ffff:127.0.0.1' || ip === '127.0.0.1' || ip === '';
  if (!ADMIN_API_TOKEN) {
    if (IS_PROD || !isLocalReq) return res.status(503).json({ error: 'admin_token_not_configured' });
    return next();
  }
  const token = String(req.get('x-admin-token') || '').trim();
  if (!token || !safeEqual(token, ADMIN_API_TOKEN)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
}

function parseJsonObject(text) {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function extractJson(text) {
  if (!text) return null;
  const raw = String(text).trim();

  const direct = parseJsonObject(raw);
  if (direct) return direct;

  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    const fromFence = parseJsonObject(fenced[1].trim());
    if (fromFence) return fromFence;
  }

  // 扫描第一个平衡的 JSON 对象，避免贪婪正则误匹配
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
      continue;
    }
    if (ch === '}') {
      if (depth === 0) continue;
      depth--;
      if (depth === 0 && start >= 0) {
        const candidate = raw.slice(start, i + 1);
        const parsed = parseJsonObject(candidate);
        if (parsed) return parsed;
        start = -1;
      }
    }
  }
  return null;
}

function ensureDirExists(dirPath) {
  if (!dirPath) return;
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function parseBase64Image(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const dataUrlMatch = text.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    const mime = String(dataUrlMatch[1] || '').toLowerCase();
    const base64 = dataUrlMatch[2] || '';
    return { mime, base64 };
  }
  return { mime: '', base64: text };
}

function extFromMime(mime) {
  const value = String(mime || '').toLowerCase();
  if (value.includes('png')) return 'png';
  if (value.includes('webp')) return 'webp';
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg';
  return 'jpg';
}

function extFromBuffer(buffer) {
  if (!buffer || buffer.length < 12) return '';
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'jpg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  const riff = String.fromCharCode(buffer[0], buffer[1], buffer[2], buffer[3]);
  const webp = String.fromCharCode(buffer[8], buffer[9], buffer[10], buffer[11]);
  if (riff === 'RIFF' && webp === 'WEBP') return 'webp';
  return '';
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 12000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, Object.assign({}, options || {}, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

const app = express();
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (!CORS_ORIGINS.length) {
      return callback(null, !IS_PROD);
    }
    return callback(null, CORS_ORIGINS.includes(origin));
  }
}));
app.use(express.json({ limit: '20mb' }));
app.use('/avatar-runtime', express.static(path.join(__dirname, 'public/avatar-runtime')));
app.use('/wardrobe', express.static(path.join(__dirname, 'public/wardrobe')));

const uploadLimiter = createRateLimiter('upload', 30, 60 * 1000);
const aiLimiter = createRateLimiter('ai', 50, 60 * 1000);
const testAiLimiter = createRateLimiter('test-ai', 10, 60 * 1000);
const subscribeLimiter = createRateLimiter('subscribe', 20, 60 * 1000);
const pushLimiter = createRateLimiter('wx-push', 5, 60 * 1000);
const wxLoginLimiter = createRateLimiter('wx-login', 30, 60 * 1000);

app.get('/', (req, res) => {
  res.type('html').send(`
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Weather Recommend API</title>
    <style>body{font-family: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial; padding:24px; line-height:1.6;} code{background:#f5f5f5;padding:2px 6px;border-radius:4px;}</style>
  </head>
  <body>
    <h2>Weather Recommend Server</h2>
    <p>Server is running. Useful endpoints:</p>
    <ul>
      <li><code>GET /api/health</code></li>
      <li><code>GET /api/weather/current?lat=..&lon=..</code></li>
      <li><code>GET /api/location/reverse?lat=..&lon=..</code></li>
      <li><code>POST /api/chat</code> { messages }</li>
      <li><code>POST /api/wardrobe/upload-base64</code> { imageBase64, mimeType, category }</li>
      <li><code>GET /api/avatar3d/manifest</code></li>
      <li><code>GET /avatar-runtime/index.html</code></li>
      <li><code>POST /api/wx/login</code> { code }</li>
      <li><code>POST /api/wx/subscribe</code>（Header: <code>Authorization: Bearer &lt;sessionToken&gt;</code>）</li>
      <li><code>POST /api/wx/push-daily</code>（Header: <code>x-admin-token</code>）</li>
    </ul>
  </body>
 </html>`);
});

app.get('/api/avatar3d/manifest', (req, res) => {
  const engine = String(req.query.engine || 'live2d').toLowerCase();
  const version = String(req.query.version || 'local-dev');
  const model = getAvatar3dModelConfig();
  res.json({
    version,
    engine,
    model: {
      url: model.url,
      type: model.type,
      materialMode: model.materialMode,
      scale: model.scale,
      offset: model.offset,
      rotation: model.rotation,
      autoFit: model.autoFit,
      idleMotion: 'idle_01',
      note: model.url ? '已使用环境变量配置模型' : '请在环境变量中配置模型地址'
    },
    materials: {
      inner: { 'T恤': '' },
      outer: { '外套': '' },
      bottom: { '裤子': '' },
      shoes: { '鞋子': '' },
      accessories: { '配饰': '' }
    },
    updatedAt: Date.now()
  });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.post('/api/wardrobe/upload-base64', uploadLimiter, (req, res) => {
  try {
    const { imageBase64, mimeType, category } = req.body || {};
    const parsed = parseBase64Image(imageBase64);
    if (!parsed || !parsed.base64) {
      return res.status(400).json({ error: 'image_base64_required' });
    }

    const base64 = String(parsed.base64 || '').replace(/\s+/g, '');
    if (!base64) {
      return res.status(400).json({ error: 'image_base64_empty' });
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(base64)) {
      return res.status(400).json({ error: 'invalid_base64_chars' });
    }

    const mime = String(parsed.mime || mimeType || 'image/jpeg').toLowerCase();
    if (mime && !ALLOWED_UPLOAD_MIME.has(mime)) {
      return res.status(400).json({ error: 'mime_not_allowed' });
    }
    const buffer = Buffer.from(base64, 'base64');
    if (!buffer || !buffer.length) {
      return res.status(400).json({ error: 'invalid_base64' });
    }
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(413).json({ error: 'image_too_large' });
    }
    const sniffExt = extFromBuffer(buffer);
    if (!sniffExt) {
      return res.status(400).json({ error: 'unsupported_image_format' });
    }
    const ext = sniffExt || extFromMime(mime);

    const uploadDir = path.join(__dirname, 'public/wardrobe');
    ensureDirExists(uploadDir);
    const safeCategory = String(category || 'misc').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 24) || 'misc';
    const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}_${safeCategory}.${ext}`;
    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);

    const relativeUrl = `/wardrobe/${filename}`;
    const fullUrl = `${getPublicBaseUrl()}${relativeUrl}`;
    return res.json({
      ok: true,
      url: relativeUrl,
      fullUrl: fullUrl,
      size: buffer.length
    });
  } catch (e) {
    console.error('[wardrobe.upload]', e);
    return res.status(500).json({ error: 'wardrobe_upload_failed' });
  }
});

// 测试 AI API 连接
app.post('/api/test-ai', testAiLimiter, async (req, res) => {
  try {
    const { apiKey, apiBase, apiModel } = req.body || {};
    
    if (!apiKey) {
      return res.json({ ok: false, error: '未提供 API Key' });
    }
    
    const baseUrl = resolveAiBaseUrl(apiBase || '');
    const model = apiModel || 'deepseek-chat';
    
    console.log('[Test AI] 测试连接...', { baseUrl, model });
    
    const payload = {
      model: model,
      messages: [{ role: 'user', content: '你好，请回复"连接成功"' }],
      stream: false,
      max_tokens: 20
    };
    
    const r = await fetchWithTimeout(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    }, 12000);
    
    if (r.ok) {
      const j = await r.json();
      const reply = j.choices?.[0]?.message?.content || '';
      console.log('[Test AI] 连接成功:', reply);
      res.json({ ok: true, message: '连接成功！', reply });
    } else {
      const errText = await r.text().catch(() => '');
      console.error('[Test AI] 连接失败:', r.status, errText);
      let errorMsg = `HTTP ${r.status}`;
      if (r.status === 401) errorMsg = 'API Key 无效';
      else if (r.status === 403) errorMsg = 'API Key 权限不足';
      else if (r.status === 429) errorMsg = '请求太频繁，请稍后再试';
      else if (r.status >= 500) errorMsg = 'DeepSeek 服务器错误';
      res.json({ ok: false, error: errorMsg, details: errText });
    }
  } catch (e) {
    console.error('[Test AI] 异常:', e.message);
    res.json({ ok: false, error: '网络连接失败: ' + e.message });
  }
});

app.get('/api/weather/current', async (req, res) => {
  try {
    const { lat, lon, provider } = req.query;
    const latitude = parseCoordinate(lat, -90, 90);
    const longitude = parseCoordinate(lon, -180, 180);
    if (latitude === null || longitude === null) {
      return res.status(400).json({ error: 'invalid_lat_lon' });
    }
    const data = await getCurrentWeather(latitude, longitude, { provider });
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'weather_fetch_failed' });
  }
});

app.get('/api/location/reverse', async (req, res) => {
  try {
    const { lat, lon } = req.query;
    const latitude = parseCoordinate(lat, -90, 90);
    const longitude = parseCoordinate(lon, -180, 180);
    if (latitude === null || longitude === null) {
      return res.status(400).json({ error: 'invalid_lat_lon' });
    }
    const data = await reverseGeocode(latitude, longitude);
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'reverse_geocode_failed' });
  }
});

app.post('/api/chat', aiLimiter, async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages)) return res.status(400).json({ error: 'messages array required' });
    const reply = await chat(messages);
    res.json({ reply });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'chat_failed' });
  }
});

app.post('/api/outfit/recommend', aiLimiter, async (req, res) => {
  try {
    const {
      categories,
      includeWardrobe,
      weather,
      wardrobe,
      apiKey: clientApiKey,
      apiBase: clientApiBase,
      apiModel: clientApiModel
    } = req.body || {};
    const catsFromInput = uniqCategories(Array.isArray(categories) ? categories : []);
    const wardrobeSummary = normalizeWardrobeSummary(wardrobe && wardrobe.counts ? wardrobe.counts : {});
    const cats = uniqCategories(catsFromInput.concat(wardrobeSummary.categories || [])).slice(0, 20);
    const hasWardrobe = !!includeWardrobe && cats.length > 0;
    let advice = '';
    let outfit = null;
    let tips = '';
    
    // 默认仅使用服务端密钥，开发环境可按配置允许客户端密钥
    const apiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY || (ALLOW_CLIENT_API_KEY ? clientApiKey : '');
    const baseUrl = resolveAiBaseUrl(clientApiBase || '');
    const modelRaw = String(clientApiModel || process.env.DEEPSEEK_MODEL || 'deepseek-chat').trim();
    const model = modelRaw.slice(0, 80) || 'deepseek-chat';
    
    if (apiKey) {
      // 构建专业的时尚穿搭提示词
      let prompt = '';

      // 系统角色设定
      const systemPrompt = `你是一位专业的私人时尚造型顾问，你的核心任务是：

❗️ 重要原则：必须从用户的实际衣橱中选择衣物进行搭配，绝对不能推荐用户没有的衣物类型！

你的建议需要同时考虑：
1. 衣橱限制：只从用户提供的衣橱分类中选择，不要推荐他没有的衣物
2. 保暖性：根据温度和体感选择合适的衣物厚度
3. 时尚度：搭配要有层次感，颜色协调，符合当下流行趋势
4. 实用性：考虑风力、降水等天气因素
5. 整体美观：上下装搭配和谐，有亮点`;

      const formatHint = `请严格输出 JSON（不要 Markdown、不要多余文本），格式如下：
{"summary":"...","outfit":{"inner":"","outer":"","bottom":"","shoes":"","accessories":""},"tips":"..."}
约束：outfit 的值必须来自上面的衣橱清单，不确定就写空字符串。summary 80字内，tips 40字内。`;

      const hasWeatherData = weather && weather.temp !== undefined && weather.temp !== null && weather.temp !== '-';
      if (hasWardrobe) {
        // 有衣橱数据：给出具体搭配方案
        prompt = `【我的衣橱清单（分类与数量）】
${buildWardrobePromptText(wardrobeSummary)}

【可选分类集合】
${cats.join('、')}

❗️ 重要：你只能从上面这些衣橱分类中选择衣物进行搭配，绝对不能推荐我没有的衣物类型！\n\n`;

        if (hasWeatherData) {
          prompt += `【今天天气】
${weather.text}，温度${weather.temp}°C（体感${weather.feelsLike}°C），湿度${weather.humidity}%，风力${weather.windScale}级\n\n`;
        }

        prompt += `【任务要求】
请作为我的私人造型师，从我的衣橱中给出今天的穿搭方案：
1️⃣ 从衣橱清单中选择具体的衣物组合（只能选我有的）
2️⃣ 说明为什么这样搭配（保暖+时尚）
3️⃣ 给出颜色搭配建议
4️⃣ 提供1-2个搭配亮点或小技巧

${formatHint}`;
      } else {
        // 没有衣橱数据：给出通用建议
        if (hasWeatherData) {
          prompt = `今天天气：${weather.text}，温度${weather.temp}°C（体感${weather.feelsLike}°C），湿度${weather.humidity}%，风力${weather.windScale}级。\n\n`;
        }

        prompt += `请作为时尚造型师，给出今天的穿搭建议：
1. 推荐合适的衣物类型和搭配
2. 说明保暖和时尚的平衡点
3. 给出颜色搭配建议
4. 鼓励我上传衣橱照片获得更个性化的搭配方案

${formatHint}`;
      }
      
      const payload = { 
        model: model, 
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt }
        ], 
        stream: false,
        max_tokens: 300,
        temperature: 0.8  // 提高创意性，让搭配更多样化
      };
      console.log('[AI] 调用 DeepSeek API...', { baseUrl, model, hasKey: !!apiKey });
      const r = await fetchWithTimeout(`${baseUrl}/v1/chat/completions`, { 
        method: 'POST', 
        headers: { 
          'content-type': 'application/json', 
          'authorization': `Bearer ${apiKey}` 
        }, 
        body: JSON.stringify(payload) 
      }, 12000);
      if (r.ok) {
        const j = await r.json();
        const content = j.choices?.[0]?.message?.content || '';
        const parsed = extractJson(content);
        if (parsed && typeof parsed === 'object') {
          const parsedOutfit = sanitizeOutfitByAvailable(parsed.outfit || {}, cats);
          outfit = parsedOutfit;
          advice = (parsed.summary || parsed.advice || parsed.text || '').trim();
          tips = (parsed.tips || '').trim();
        } else {
          advice = String(content || '').trim();
        }
        console.log('[AI] 成功获取推荐');
      } else {
        const errText = await r.text().catch(() => '');
        console.error('[AI] API调用失败:', r.status, errText);
      }
    } else {
      console.log('[AI] 未配置API Key，使用默认回复');
    }
    
    if (!outfit || !Object.values(outfit).some((v) => v)) {
      outfit = buildFallbackOutfit(cats, weather);
    }

    if (!advice) {
      if (hasWardrobe) {
        advice = buildRuleAdvice(weather, outfit, wardrobeSummary);
      } else {
        advice = '建议：根据当前温度选择合适厚度的上衣与裤装。上传你的衣橱照片，获得更个性化的穿搭推荐！';
      }
    }

    if (tips) {
      advice = advice ? `${advice}\n${tips}` : tips;
    }

    res.json({ advice, outfit });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'outfit_recommend_failed' });
  }
});

app.get('/api/location/search', async (req, res) => {
  try {
    const q = (req.query.q || '').toString().trim();
    if (!q) return res.status(400).json({ error: 'q required' });
    if (q.length > 64) return res.status(400).json({ error: 'q too long' });
    const data = await searchCity(q);
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'search_failed' });
  }
});

// WeChat login: exchange code for openid via wx cloud (requires env)
app.post('/api/wx/login', wxLoginLimiter, async (req, res) => {
  try {
    const { code } = req.body || {};
    const normalizedCode = String(code || '').trim();
    if (!normalizedCode || normalizedCode.length < 6 || normalizedCode.length > 256) {
      return res.status(400).json({ error: 'invalid_code' });
    }
    const data = await wxLogin(normalizedCode);
    res.json(data);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'wx_login_failed' });
  }
});

// Save subscription accept for user
app.post('/api/wx/subscribe', subscribeLimiter, async (req, res) => {
  try {
    const { openid: bodyOpenid } = req.body || {};
    const authOpenid = resolveOpenidFromAuthHeader(req.get('authorization'));
    const normalizedBodyOpenid = String(bodyOpenid || '').trim();
    const finalOpenid = authOpenid || normalizedBodyOpenid;
    const localBypass = !IS_PROD && normalizedBodyOpenid && !authOpenid;

    if (!finalOpenid || !/^[A-Za-z0-9_-]{10,64}$/.test(finalOpenid)) {
      return res.status(400).json({ error: 'openid required' });
    }
    if (IS_PROD && !authOpenid) {
      return res.status(401).json({ error: 'session_token_required' });
    }
    if (!IS_PROD && !authOpenid && !localBypass) {
      return res.status(401).json({ error: 'session_token_required' });
    }

    await registerSubscribe(finalOpenid);
    res.json({ ok: true, openid: finalOpenid });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'wx_subscribe_failed' });
  }
});

// Trigger daily push (dev only). In prod use cron.
app.post('/api/wx/push-daily', requireAdmin, pushLimiter, async (req, res) => {
  try {
    const result = await sendDailyTemplate();
    res.json({ ok: true, result });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'wx_push_failed' });
  }
});

app.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
