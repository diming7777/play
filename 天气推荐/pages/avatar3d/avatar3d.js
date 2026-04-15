const { resolveServerBaseUrl } = require('../../utils/request');
const AVATAR3D_CFG_KEY = 'avatar3d_cfg';
const WARDROBE_REMOTE_KEY = 'wardrobe_remote_by_cat';

function safeGet(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === undefined || value === null || value === '' ? fallback : value;
  } catch {
    return fallback;
  }
}

function isHttpUrl(value) {
  return /^https?:\/\/.+/i.test(String(value || '').trim());
}

function normalizeBaseUrl(raw) {
  const base = String(raw || '').trim().replace(/\/+$/, '');
  return isHttpUrl(base) ? base : resolveServerBaseUrl();
}

function isDevtools() {
  try {
    const info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    return !!(info && info.platform === 'devtools');
  } catch {
    return false;
  }
}

function isLocalHttp(url) {
  const s = String(url || '').trim();
  return /^http:\/\/(127\.0\.0\.1|localhost|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(s);
}

Page({
  data: {
    enable3D: false,
    engineOptions: ['Live2D', 'WebGL 3D'],
    engineIndex: 0,
    qualityOptions: ['Auto', 'Low', 'Medium', 'High'],
    qualityIndex: 0,
    runtimeUrl: '',
    manifestUrl: '',
    modelVersion: '',
    autoSyncOutfit: true,
    showPreview: false,
    viewerUrl: '',
    checklist: [],
    payloadPreview: ''
  },

  onLoad() {
    this.loadConfig();
    this.refreshPreview();
  },

  onShow() {
    this.refreshPreview();
  },

  loadConfig() {
    const cfg = safeGet(AVATAR3D_CFG_KEY, {});
    const serverBase = normalizeBaseUrl(safeGet('server_base_url', '') || resolveServerBaseUrl());
    const fallbackRuntime = `${serverBase}/avatar-runtime/index.html`;
    const fallbackManifest = `${serverBase}/api/avatar3d/manifest`;
    this.setData({
      enable3D: !!cfg.enable3D,
      engineIndex: Number(cfg.engineIndex) || 0,
      qualityIndex: Number(cfg.qualityIndex) || 0,
      runtimeUrl: cfg.runtimeUrl || fallbackRuntime,
      manifestUrl: cfg.manifestUrl || fallbackManifest,
      modelVersion: cfg.modelVersion || '',
      autoSyncOutfit: cfg.autoSyncOutfit !== false
    });
  },

  saveConfig() {
    const runtimeUrl = String(this.data.runtimeUrl || '').trim();
    const manifestUrl = String(this.data.manifestUrl || '').trim();

    if (this.data.enable3D && !isHttpUrl(runtimeUrl)) {
      wx.showToast({ title: '请填写有效运行时地址', icon: 'none' });
      return;
    }

    if (manifestUrl && !isHttpUrl(manifestUrl)) {
      wx.showToast({ title: 'Manifest 地址格式错误', icon: 'none' });
      return;
    }

    const cfg = {
      enable3D: !!this.data.enable3D,
      engineIndex: Number(this.data.engineIndex) || 0,
      qualityIndex: Number(this.data.qualityIndex) || 0,
      runtimeUrl: runtimeUrl,
      manifestUrl: manifestUrl,
      modelVersion: String(this.data.modelVersion || '').trim(),
      autoSyncOutfit: !!this.data.autoSyncOutfit,
      updatedAt: Date.now()
    };

    try {
      wx.setStorageSync(AVATAR3D_CFG_KEY, cfg);
      wx.showToast({ title: '3D 配置已保存', icon: 'success' });
    } catch {
      wx.showToast({ title: '保存失败', icon: 'none' });
      return;
    }

    this.refreshPreview();
  },

  onEnableChange(e) {
    this.setData({ enable3D: !!(e && e.detail ? e.detail.value : false) });
  },

  onEngineChange(e) {
    this.setData({ engineIndex: Number(e.detail.value) || 0 });
  },

  onQualityChange(e) {
    this.setData({ qualityIndex: Number(e.detail.value) || 0 });
  },

  onRuntimeUrlChange(e) {
    this.setData({ runtimeUrl: e.detail.value || '' });
  },

  onManifestUrlChange(e) {
    this.setData({ manifestUrl: e.detail.value || '' });
  },

  onModelVersionChange(e) {
    this.setData({ modelVersion: e.detail.value || '' });
  },

  onAutoSyncChange(e) {
    this.setData({ autoSyncOutfit: !!(e && e.detail ? e.detail.value : false) });
  },

  buildPayload() {
    const avatar = safeGet('avatar_profile_v2', {});
    const outfit = safeGet('last_outfit', {});
    const weather = safeGet('last_weather_payload', {});
    const textures = this.buildOutfitTexturePayload(outfit);
    return {
      avatar,
      outfit,
      textures,
      weather,
      source: 'weather-recommend-mini-program',
      ts: Date.now(),
      debug: '0'
    };
  },

  getWardrobeRemoteData() {
    return safeGet(WARDROBE_REMOTE_KEY, {});
  },

  pickRemoteTextureByCategory(category) {
    const cat = String(category || '').trim();
    if (!cat) return '';
    const remote = this.getWardrobeRemoteData();
    const arr = remote && remote[cat] ? remote[cat] : [];
    if (!Array.isArray(arr) || !arr.length) return '';
    const found = arr.find((u) => /^https?:\/\/.+/i.test(String(u || '').trim()));
    return found || '';
  },

  buildOutfitTexturePayload(outfit) {
    const o = outfit || {};
    return {
      inner: this.pickRemoteTextureByCategory(o.inner),
      outer: this.pickRemoteTextureByCategory(o.outer),
      bottom: this.pickRemoteTextureByCategory(o.bottom),
      shoes: this.pickRemoteTextureByCategory(o.shoes),
      accessories: this.pickRemoteTextureByCategory(o.accessories)
    };
  },

  buildViewerUrl() {
    const runtimeUrl = String(this.data.runtimeUrl || '').trim();
    if (!isHttpUrl(runtimeUrl)) return '';
    const payload = this.buildPayload();
    const encodedPayload = encodeURIComponent(JSON.stringify(payload));
    const engine = this.data.engineIndex === 1 ? 'webgl3d' : 'live2d';
    const quality = (this.data.qualityOptions[this.data.qualityIndex] || 'Auto').toLowerCase();
    const manifest = encodeURIComponent(String(this.data.manifestUrl || '').trim());
    const version = encodeURIComponent(String(this.data.modelVersion || '').trim());
    const cfg = safeGet(AVATAR3D_CFG_KEY, {});
    const cacheBust = cfg && cfg.updatedAt ? encodeURIComponent(String(cfg.updatedAt)) : '';
    const autoSync = this.data.autoSyncOutfit ? '1' : '0';
    const sep = runtimeUrl.includes('?') ? '&' : '?';
    const cb = cacheBust ? `&cb=${cacheBust}` : '';
    const debug = '';
    return `${runtimeUrl}${sep}engine=${engine}&quality=${quality}&manifest=${manifest}&version=${version}&sync=${autoSync}${cb}${debug}&payload=${encodedPayload}`;
  },

  computeChecklist(viewerUrl, payload) {
    const runtimeUrl = String(this.data.runtimeUrl || '').trim();
    const manifestUrl = String(this.data.manifestUrl || '').trim();

    const checks = [
      {
        title: '运行时地址',
        ok: isHttpUrl(runtimeUrl),
        tip: '需要可访问的 H5 运行时地址（建议 https）'
      },
      {
        title: '业务域名配置',
        ok: runtimeUrl.startsWith('https://') || (isDevtools() && isLocalHttp(runtimeUrl)),
        tip: '正式环境需 https 业务域名；开发者工具可用本地 http 地址'
      },
      {
        title: '资源清单 manifest',
        ok: !this.data.enable3D || !!manifestUrl,
        tip: '建议提供 manifest 统一管理模型与材质版本'
      },
      {
        title: '角色与穿搭载荷',
        ok: !!(payload && payload.avatar && payload.outfit),
        tip: '小程序会把捏脸参数与穿搭槽位下发到运行时'
      },
      {
        title: '预览入口可用',
        ok: !!viewerUrl,
        tip: '保存后可在本页打开预览'
      }
    ];

    return checks.map((item) => Object.assign({}, item, { statusText: item.ok ? '已就绪' : '待处理' }));
  },

  refreshPreview() {
    const payload = this.buildPayload();
    const viewerUrl = this.buildViewerUrl();
    const checklist = this.computeChecklist(viewerUrl, payload);
    this.setData({
      viewerUrl,
      checklist,
      payloadPreview: JSON.stringify(payload, null, 2)
    });
  },

  openPreview() {
    if (!this.data.enable3D) {
      wx.showToast({ title: '请先开启 3D 模式', icon: 'none' });
      return;
    }
    if (!this.data.viewerUrl) {
      wx.showToast({ title: '运行时地址未就绪', icon: 'none' });
      return;
    }
    this.setData({ showPreview: true });
  },

  closePreview() {
    this.setData({ showPreview: false });
  },

  copyPayload() {
    wx.setClipboardData({
      data: this.data.payloadPreview || '',
      success: () => wx.showToast({ title: '已复制 payload', icon: 'none' })
    });
  },

  onWebViewMessage(e) {
    const detail = e && e.detail ? e.detail.data : null;
    if (!detail || !detail.length) return;
    console.log('[Avatar3D message]', detail);
  }
});
