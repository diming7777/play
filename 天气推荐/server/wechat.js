const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DB_PATH = path.join(__dirname, 'subscribers.json');
let dbWriteQueue = Promise.resolve();
const WX_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RUNTIME_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

async function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 10000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, Object.assign({}, options || {}, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

function isPlaceholderValue(raw) {
  const text = String(raw || '').trim().toLowerCase();
  if (!text) return true;
  if (
    text === 'change_me' ||
    text === 'change_me_long_random' ||
    text === 'your_template_id_here' ||
    text === 'your_wx_app_id_here' ||
    text === 'your_wx_app_secret_here'
  ) return true;
  if (text.startsWith('your_') && text.endsWith('_here')) return true;
  return false;
}

function readEnvValue(...keys) {
  for (const key of keys) {
    const value = String(process.env[key] || '').trim();
    if (!isPlaceholderValue(value)) return value;
  }
  return '';
}

function base64urlEncode(input) {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64urlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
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

function getSessionSecret() {
  const configured = readEnvValue(
    'WX_SESSION_SECRET',
    'ADMIN_API_TOKEN',
    'WX_SECRET',
    'WX_APP_SECRET'
  );
  return configured || RUNTIME_SESSION_SECRET;
}

function signSessionPayload(payloadText) {
  const secret = getSessionSecret();
  if (!secret) return '';
  return crypto
    .createHmac('sha256', secret)
    .update(payloadText, 'utf8')
    .digest('base64url');
}

function buildSessionToken(openid) {
  const id = String(openid || '').trim();
  if (!id) return '';
  const secret = getSessionSecret();
  if (!secret) return '';
  const payload = JSON.stringify({
    openid: id,
    exp: Date.now() + WX_SESSION_TTL_MS
  });
  const body = base64urlEncode(payload);
  const signature = signSessionPayload(body);
  if (!signature) return '';
  return `${body}.${signature}`;
}

function resolveOpenidFromSessionToken(token) {
  const raw = String(token || '').trim();
  if (!raw) return '';
  const parts = raw.split('.');
  if (parts.length !== 2) return '';
  const body = parts[0];
  const signature = parts[1];
  const expected = signSessionPayload(body);
  if (!expected || !safeEqual(signature, expected)) return '';
  try {
    const payload = JSON.parse(base64urlDecode(body));
    if (!payload || typeof payload !== 'object') return '';
    const exp = Number(payload.exp);
    const openid = String(payload.openid || '').trim();
    if (!openid || !Number.isFinite(exp) || Date.now() > exp) return '';
    return openid;
  } catch {
    return '';
  }
}

function resolveOpenidFromAuthHeader(authHeader) {
  const raw = String(authHeader || '').trim();
  if (!raw) return '';
  const match = raw.match(/^Bearer\s+(.+)$/i);
  const token = match ? String(match[1] || '').trim() : raw;
  return resolveOpenidFromSessionToken(token);
}

async function readDb() {
  try {
    const raw = await fs.promises.readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.openids)) return parsed;
    return { openids: [] };
  } catch {
    return { openids: [] };
  }
}

async function writeDb(db) {
  await fs.promises.writeFile(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function enqueueDbWrite(task) {
  dbWriteQueue = dbWriteQueue.then(task, task);
  return dbWriteQueue;
}

async function wxLogin(code) {
  const appid = readEnvValue('WX_APPID', 'WX_APP_ID');
  const secret = readEnvValue('WX_SECRET', 'WX_APP_SECRET');
  if (!appid || !secret) {
    const openid = `dev_${code}`;
    return {
      dev: true,
      openid,
      sessionToken: buildSessionToken(openid),
      expiresIn: WX_SESSION_TTL_MS
    };
  }
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${appid}&secret=${secret}&js_code=${code}&grant_type=authorization_code`;
  const resp = await fetchWithTimeout(url, {}, 10000);
  const json = await resp.json();
  if (json.errcode) throw new Error(`wx login error ${json.errcode}: ${json.errmsg}`);
  const openid = String(json.openid || '').trim();
  return {
    openid,
    session_key: json.session_key,
    unionid: json.unionid,
    sessionToken: buildSessionToken(openid),
    expiresIn: WX_SESSION_TTL_MS
  };
}

async function getAccessToken() {
  const appid = readEnvValue('WX_APPID', 'WX_APP_ID');
  const secret = readEnvValue('WX_SECRET', 'WX_APP_SECRET');
  if (!appid || !secret) return null;
  const resp = await fetchWithTimeout(
    `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${appid}&secret=${secret}`,
    {},
    10000
  );
  const json = await resp.json();
  if (!json.access_token) throw new Error('get access_token failed');
  return json.access_token;
}

async function registerSubscribe(openid) {
  await enqueueDbWrite(async () => {
    const db = await readDb();
    if (!db.openids.includes(openid)) db.openids.push(openid);
    await writeDb(db);
  });
}

async function sendDailyTemplate() {
  const accessToken = await getAccessToken();
  const templateId = readEnvValue('WX_TEMPLATE_ID'); // 需在小程序后台配置
  if (!accessToken || !templateId) return { skipped: true };

  await dbWriteQueue;
  const db = await readDb();
  const results = [];
  for (const openid of db.openids) {
    // 如果配置了 DeepSeek Key，则生成更详细的个性化建议
    let detail = '';
    try {
      const apiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
      const baseUrl = process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.deepseek.com';
      if (apiKey) {
        const prompt = '根据今日天气（温度、体感、湿度、风力、降水）给出不超过30字的穿衣建议。口吻简洁。';
        const payload = { model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', messages: [{ role: 'user', content: prompt }], stream: false };
        const resp = await fetchWithTimeout(`${baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'authorization': `Bearer ${apiKey}` },
          body: JSON.stringify(payload)
        }, 12000);
        if (resp.ok) {
          const json = await resp.json();
          detail = json.choices?.[0]?.message?.content?.slice(0, 30) || '';
        }
      }
    } catch {}

    const payload = {
      touser: openid,
      template_id: templateId,
      page: 'pages/index/index',
      data: {
        thing1: { value: '今日天气提醒' },
        thing2: { value: (detail || '查看详情与穿衣建议') }
      }
    };
    const resp = await fetchWithTimeout(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${accessToken}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    }, 10000);
    results.push(await resp.json());
  }
  return results;
}

module.exports = {
  wxLogin,
  registerSubscribe,
  sendDailyTemplate,
  resolveOpenidFromAuthHeader
};
