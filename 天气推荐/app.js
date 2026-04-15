const { setBaseUrl, resolveServerBaseUrl } = require('./utils/request');

const AVATAR3D_CFG_KEY = 'avatar3d_cfg';

function isDevtools() {
  try {
    const info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    return !!(info && info.platform === 'devtools');
  } catch {
    return false;
  }
}

function isHttpUrl(value) {
  return /^https?:\/\/.+/i.test(String(value || '').trim());
}

function normalizeBaseUrl(raw) {
  const base = String(raw || '').trim().replace(/\/+$/, '');
  return isHttpUrl(base) ? base : resolveServerBaseUrl();
}

function ensureServerBaseUrl() {
  const resolved = resolveServerBaseUrl();
  try {
    const stored = (wx.getStorageSync('server_base_url') || '').trim();
    if (!stored || !isHttpUrl(stored) || stored !== resolved || (isDevtools() && /localhost/i.test(stored))) {
      wx.setStorageSync('server_base_url', resolved);
    }
  } catch {}
  setBaseUrl(resolved);
  return resolved;
}

function ensureAvatar3dConfig(baseUrl) {
  let cfg = null;
  try {
    cfg = wx.getStorageSync(AVATAR3D_CFG_KEY) || null;
  } catch {}

  const serverBase = normalizeBaseUrl(baseUrl || resolveServerBaseUrl());
  const runtimeUrl = cfg && cfg.runtimeUrl ? cfg.runtimeUrl : `${serverBase}/avatar-runtime/index.html`;
  const manifestUrl = cfg && cfg.manifestUrl ? cfg.manifestUrl : `${serverBase}/api/avatar3d/manifest`;
  const forceEnable = isDevtools();

  const next = {
    enable3D: forceEnable ? true : (cfg && cfg.enable3D !== undefined ? !!cfg.enable3D : false),
    engineIndex: cfg && cfg.engineIndex !== undefined ? Number(cfg.engineIndex) || 0 : 1,
    qualityIndex: cfg && cfg.qualityIndex !== undefined ? Number(cfg.qualityIndex) || 0 : 0,
    runtimeUrl: runtimeUrl,
    manifestUrl: manifestUrl,
    modelVersion: cfg && cfg.modelVersion ? String(cfg.modelVersion) : '',
    autoSyncOutfit: cfg && cfg.autoSyncOutfit === false ? false : true,
    updatedAt: Date.now()
  };

  try {
    wx.setStorageSync(AVATAR3D_CFG_KEY, next);
  } catch {}
}

App({
  onLaunch() {
    const baseUrl = ensureServerBaseUrl();
    ensureAvatar3dConfig(baseUrl);
  }
});
