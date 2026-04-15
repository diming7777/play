const { getOutfitSummary } = require('../../utils/outfit');
const { resolveServerBaseUrl } = require('../../utils/request');

const TRYON_VIEWER_URL_KEY = 'tryon3d_viewer_url_v1';
const AVATAR3D_CFG_KEY = 'avatar3d_cfg';
const AVATAR_STORAGE_KEY = 'avatar_profile_v2';
const WARDROBE_REMOTE_KEY = 'wardrobe_remote_by_cat';
const TRYON_PICK_KEY = 'tryon_slot_pick_v1';
const AVATAR3D_QUALITY = ['Auto', 'Low', 'Medium', 'High'];
const SLOT_DEFS = [
  { key: 'inner', label: '内搭' },
  { key: 'outer', label: '外套' },
  { key: 'bottom', label: '下装' },
  { key: 'shoes', label: '鞋子' },
  { key: 'accessories', label: '配饰' }
];

function safeGetStorage(key, fallback) {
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
  const value = String(raw || '').trim().replace(/\/+$/, '');
  return isHttpUrl(value) ? value : resolveServerBaseUrl();
}

function buildViewerUrl(cfg, payload, serverBase, refreshTs) {
  const runtimeUrl = String(cfg.runtimeUrl || `${serverBase}/avatar-runtime/index.html`).trim();
  if (!isHttpUrl(runtimeUrl)) return '';
  const manifestUrl = String(cfg.manifestUrl || `${serverBase}/api/avatar3d/manifest`).trim();
  const engine = Number(cfg.engineIndex) === 1 ? 'webgl3d' : 'live2d';
  const quality = (AVATAR3D_QUALITY[Number(cfg.qualityIndex) || 0] || 'Auto').toLowerCase();
  const version = encodeURIComponent(String(cfg.modelVersion || '').trim());
  const cacheBust = cfg && cfg.updatedAt ? encodeURIComponent(String(cfg.updatedAt)) : '';
  const autoSync = cfg.autoSyncOutfit === false ? '0' : '1';
  const manifest = encodeURIComponent(manifestUrl);
  const encodedPayload = encodeURIComponent(JSON.stringify(payload || {}));
  const sep = runtimeUrl.includes('?') ? '&' : '?';
  const cb = cacheBust ? `&cb=${cacheBust}` : '';
  const rt = refreshTs ? `&rt=${encodeURIComponent(String(refreshTs))}` : '';
  return `${runtimeUrl}${sep}engine=${engine}&quality=${quality}&manifest=${manifest}&version=${version}&sync=${autoSync}${cb}${rt}&payload=${encodedPayload}`;
}

Page({
  data: {
    ready: false,
    reason: '',
    viewerUrl: '',
    outfitSummary: '',
    statusText: '未就绪',
    syncHint: '',
    slotSummary: []
  },

  onLoad() {
    this.refreshViewer(Date.now());
  },

  onShow() {
    this.refreshViewer(Date.now());
  },

  getWardrobeRemoteData() {
    return safeGetStorage(WARDROBE_REMOTE_KEY, {});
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

  buildPayloadAndMeta() {
    const avatar = safeGetStorage(AVATAR_STORAGE_KEY, {});
    const baseOutfit = safeGetStorage('last_outfit', {});
    const weather = safeGetStorage('last_weather_payload', {});
    const selected = safeGetStorage(TRYON_PICK_KEY, {});

    const outfit = {
      inner: String(baseOutfit.inner || ''),
      outer: String(baseOutfit.outer || ''),
      bottom: String(baseOutfit.bottom || ''),
      shoes: String(baseOutfit.shoes || ''),
      accessories: String(baseOutfit.accessories || '')
    };
    const textures = {
      inner: '',
      outer: '',
      bottom: '',
      shoes: '',
      accessories: ''
    };

    let unsyncedCount = 0;
    SLOT_DEFS.forEach((slot) => {
      const picked = selected && selected[slot.key] ? selected[slot.key] : null;
      if (picked && picked.category) {
        outfit[slot.key] = String(picked.category || '');
      }
      const remoteUrl = picked && picked.remoteUrl ? String(picked.remoteUrl || '').trim() : '';
      const localUrl = picked && picked.localUrl ? String(picked.localUrl || '').trim() : '';
      textures[slot.key] = remoteUrl || this.pickRemoteTextureByCategory(outfit[slot.key]);
      if (localUrl && !remoteUrl) unsyncedCount += 1;
    });

    return {
      payload: {
        avatar,
        outfit,
        textures,
        weather,
        source: 'weather-recommend-mini-program',
        ts: Date.now(),
        debug: '0'
      },
      unsyncedCount
    };
  },

  refreshViewer(forceTs) {
    const cfg = safeGetStorage(AVATAR3D_CFG_KEY, {});
    const serverBase = normalizeBaseUrl(safeGetStorage('server_base_url', '') || resolveServerBaseUrl());
    const runtimeConfigMissing = !cfg || !cfg.enable3D;

    const built = this.buildPayloadAndMeta();
    const payload = built.payload;
    const unsyncedCount = built.unsyncedCount;
    const outfitSummary = getOutfitSummary(payload.outfit || {});
    const slotSummary = SLOT_DEFS.map((slot) => ({
      key: slot.key,
      label: slot.label,
      value: payload.outfit && payload.outfit[slot.key] ? payload.outfit[slot.key] : '—'
    }));

    if (runtimeConfigMissing) {
      this.setData({
        ready: false,
        reason: '3D 试衣未开启，请先到设置页 3D 实验室启用。',
        viewerUrl: '',
        outfitSummary,
        statusText: '未开启',
        syncHint: '',
        slotSummary
      });
      return;
    }

    const viewerUrl = buildViewerUrl(cfg, payload, serverBase, forceTs || Date.now());
    if (!viewerUrl) {
      this.setData({
        ready: false,
        reason: !serverBase
          ? '请先在设置页填写服务端地址（http://局域网IP:8787）'
          : '3D 运行时地址无效，请检查 3D 配置。',
        viewerUrl: '',
        outfitSummary,
        statusText: '未就绪',
        syncHint: '',
        slotSummary
      });
      return;
    }

    try {
      wx.setStorageSync(TRYON_VIEWER_URL_KEY, viewerUrl);
    } catch {}

    let syncHint = '衣橱纹理已同步';
    if (unsyncedCount > 0) {
      syncHint = `有 ${unsyncedCount} 个已选图片未同步纹理，可到“选衣服”页同步`;
    } else if (!Object.values(payload.textures || {}).some((v) => !!v)) {
      syncHint = '暂未检测到可用纹理，仍可预览模型';
    }

    this.setData({
      ready: true,
      reason: '',
      viewerUrl,
      outfitSummary,
      statusText: '运行中',
      syncHint,
      slotSummary
    });
  },

  refreshRuntime() {
    this.refreshViewer(Date.now());
    wx.showToast({ title: '已刷新3D', icon: 'none' });
  },

  openPicker() {
    wx.navigateTo({ url: '/pages/tryon3d/tryon3d' });
  },

  goWardrobe() {
    wx.switchTab({
      url: '/pages/wardrobe/wardrobe',
      fail: () => {
        wx.reLaunch({ url: '/pages/wardrobe/wardrobe' });
      }
    });
  },

  openConfig() {
    wx.navigateTo({ url: '/pages/avatar3d/avatar3d' });
  },

  onWebViewMessage(e) {
    const detail = e && e.detail ? e.detail.data : null;
    if (!detail) return;
    const events = Array.isArray(detail) ? detail : [detail];
    events.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      if (item.type === 'runtime_action' && item.action === 'goto_tab' && item.url) {
        const target = String(item.url || '');
        if (target === '/pages/index/index' || target === '/pages/wardrobe/wardrobe' || target === '/pages/settings/settings') {
          wx.switchTab({ url: target });
        }
      }
      if (item.type === 'runtime_action' && item.action === 'goto_picker') {
        const pages = getCurrentPages ? getCurrentPages() : [];
        const top = pages.length ? pages[pages.length - 1] : null;
        if (!top || top.route !== 'pages/tryon3d/tryon3d') {
          wx.navigateTo({ url: '/pages/tryon3d/tryon3d' });
        }
      }
      if (item.type === 'runtime_action' && item.action === 'refresh_runtime') {
        this.refreshViewer(Date.now());
      }
    });
  }
});
