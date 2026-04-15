const { getOutfitSummary } = require('../../utils/outfit');
const { request, resolveServerBaseUrl } = require('../../utils/request');

const AVATAR3D_CFG_KEY = 'avatar3d_cfg';
const AVATAR_STORAGE_KEY = 'avatar_profile_v2';
const WARDROBE_REMOTE_KEY = 'wardrobe_remote_by_cat';
const WARDROBE_LOCAL_KEY = 'wardrobe_items';
const TRYON_PICK_KEY = 'tryon_slot_pick_v1';
const TRYON_VIEWER_URL_KEY = 'tryon3d_viewer_url_v1';
const AVATAR3D_QUALITY = ['Auto', 'Low', 'Medium', 'High'];
const SLOT_DEFS = [
  { key: 'inner', label: '内搭' },
  { key: 'outer', label: '外套' },
  { key: 'bottom', label: '下装' },
  { key: 'shoes', label: '鞋子' },
  { key: 'accessories', label: '配饰' }
];
const SLOT_CATEGORY_MAP = {
  inner: ['T恤', '衬衫', '毛衣', '运动装'],
  outer: ['外套', '羽绒服'],
  bottom: ['裤子', '裙子', '运动装'],
  shoes: ['鞋子'],
  accessories: ['配饰']
};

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

function isBaseUrlMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === 'BASE_URL_NOT_CONFIGURED' || msg.includes('base_url_not_configured');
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
    syncingTextures: false,
    syncHint: '',
    slotDefs: SLOT_DEFS,
    slotChoices: {
      inner: [],
      outer: [],
      bottom: [],
      shoes: [],
      accessories: []
    },
    slotSelected: {
      inner: null,
      outer: null,
      bottom: null,
      shoes: null,
      accessories: null
    },
    slotCards: [],
    hasAnyChoices: false
  },

  onLoad() {
    this._syncingTextures = false;
    this._lastSyncTs = 0;
    this.loadSlotSelection();
    this.refreshSlotChoices();
    this.refreshViewer(Date.now());
    this.syncWardrobeTextures(true);
  },

  onShow() {
    this.refreshSlotChoices();
    this.refreshViewer(Date.now());
    this.syncWardrobeTextures(false);
  },

  onUnload() {},

  loadSlotSelection() {
    const raw = safeGetStorage(TRYON_PICK_KEY, {});
    const slotSelected = {
      inner: null,
      outer: null,
      bottom: null,
      shoes: null,
      accessories: null
    };
    SLOT_DEFS.forEach((slot) => {
      const item = raw && raw[slot.key] ? raw[slot.key] : null;
      if (!item || !item.category || !Number.isFinite(Number(item.index))) return;
      slotSelected[slot.key] = {
        id: `${String(item.category)}#${Number(item.index)}`,
        category: String(item.category),
        index: Number(item.index),
        localUrl: String(item.localUrl || ''),
        remoteUrl: String(item.remoteUrl || '')
      };
    });
    this.setData({ slotSelected }, () => this.refreshSlotCards());
  },

  saveSlotSelection() {
    const selected = this.data.slotSelected || {};
    const payload = {};
    SLOT_DEFS.forEach((slot) => {
      const item = selected[slot.key];
      if (!item || !item.category || !Number.isFinite(Number(item.index))) return;
      payload[slot.key] = {
        category: String(item.category),
        index: Number(item.index),
        localUrl: String(item.localUrl || ''),
        remoteUrl: String(item.remoteUrl || '')
      };
    });
    try {
      wx.setStorageSync(TRYON_PICK_KEY, payload);
    } catch {}
  },

  toAbsoluteUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    if (/^https?:\/\/.+/i.test(value)) return value;
    const base = resolveServerBaseUrl();
    if (!base) return '';
    return `${base}${value.startsWith('/') ? '' : '/'}${value}`;
  },

  readFileBase64(filePath) {
    return new Promise((resolve, reject) => {
      try {
        const fs = wx.getFileSystemManager && wx.getFileSystemManager();
        if (!fs || !fs.readFile) return reject(new Error('no_fs_readFile'));
        fs.readFile({
          filePath,
          encoding: 'base64',
          success: (res) => resolve((res && res.data) ? String(res.data) : ''),
          fail: reject
        });
      } catch (err) {
        reject(err);
      }
    });
  },

  async uploadTextureToServer(filePath, category) {
    const path = String(filePath || '').trim();
    if (!path) return '';
    if (/^https?:\/\/.+/i.test(path)) return path;
    try {
      const imageBase64 = await this.readFileBase64(path);
      if (!imageBase64) return '';
      const res = await request({
        url: '/api/wardrobe/upload-base64',
        method: 'POST',
        data: {
          imageBase64,
          mimeType: 'image/jpeg',
          category: category || ''
        }
      });
      const body = (res && res.data) ? res.data : {};
      return this.toAbsoluteUrl(body.fullUrl || body.url || '');
    } catch (err) {
      if (isBaseUrlMissingError(err)) this._uploadBaseMissing = true;
      return '';
    }
  },

  async syncWardrobeTextures(force) {
    if (this._syncingTextures) return;
    const now = Date.now();
    if (!force && this._lastSyncTs && (now - this._lastSyncTs < 30000)) return;
    this._lastSyncTs = now;

    const localByCat = safeGetStorage(WARDROBE_LOCAL_KEY, {});
    const remoteByCatRaw = safeGetStorage(WARDROBE_REMOTE_KEY, {});
    const remoteByCat = Object.assign({}, remoteByCatRaw || {});

    const tasks = [];
    Object.keys(localByCat || {}).forEach((cat) => {
      if (tasks.length >= 8) return;
      const locals = Array.isArray(localByCat[cat]) ? localByCat[cat] : [];
      if (!locals.length) return;
      const remotes = Array.isArray(remoteByCat[cat]) ? remoteByCat[cat].slice() : [];
      remoteByCat[cat] = remotes;
      for (let i = 0; i < locals.length; i += 1) {
        const localPath = String(locals[i] || '').trim();
        const remotePath = String(remotes[i] || '').trim();
        if (!localPath || /^https?:\/\/.+/i.test(remotePath)) continue;
        tasks.push({ category: cat, index: i, filePath: localPath });
        if (tasks.length >= 8) return;
      }
    });

    if (!tasks.length) {
      if (this.data.syncHint !== '衣橱纹理已同步') {
        this.setData({ syncHint: '衣橱纹理已同步' });
      }
      return;
    }

    this._syncingTextures = true;
    this._uploadBaseMissing = false;
    this.setData({ syncingTextures: true, syncHint: `正在同步衣橱纹理（${tasks.length}）...` });
    let success = 0;
    try {
      for (const task of tasks) {
        const uploaded = await this.uploadTextureToServer(task.filePath, task.category);
        if (!uploaded) continue;
        if (!Array.isArray(remoteByCat[task.category])) remoteByCat[task.category] = [];
        remoteByCat[task.category][task.index] = uploaded;
        success += 1;
      }

      if (success > 0) {
        try {
          wx.setStorageSync(WARDROBE_REMOTE_KEY, remoteByCat);
        } catch {}
        this.refreshSlotChoices();
        this.refreshViewer(Date.now());
      }
    } finally {
      this._syncingTextures = false;
      const baseHint = this._uploadBaseMissing ? '请先在设置页配置服务端地址' : '';
      this.setData({
        syncingTextures: false,
        syncHint: success > 0
          ? `已同步 ${success} 张纹理${baseHint ? `，${baseHint}` : ''}`
          : (baseHint || '有部分图片同步失败，可稍后重试')
      });
    }
  },

  buildSlotChoices(slotKey, localByCat, remoteByCat) {
    const categories = SLOT_CATEGORY_MAP[slotKey] || [];
    const list = [];
    categories.forEach((cat) => {
      const locals = Array.isArray(localByCat[cat]) ? localByCat[cat] : [];
      const remotes = Array.isArray(remoteByCat[cat]) ? remoteByCat[cat] : [];
      const len = Math.max(locals.length, remotes.length);
      for (let index = 0; index < len; index += 1) {
        const localUrl = String(locals[index] || remotes[index] || '');
        const remoteUrl = String(remotes[index] || '');
        if (!localUrl && !remoteUrl) continue;
        list.push({
          id: `${cat}#${index}`,
          category: cat,
          index: index,
          localUrl: localUrl,
          remoteUrl: remoteUrl
        });
      }
    });
    return list;
  },

  refreshSlotChoices() {
    const localByCat = safeGetStorage(WARDROBE_LOCAL_KEY, {});
    const remoteByCat = safeGetStorage(WARDROBE_REMOTE_KEY, {});
    const baseOutfit = safeGetStorage('last_outfit', {});
    const slotChoices = {
      inner: [],
      outer: [],
      bottom: [],
      shoes: [],
      accessories: []
    };
    SLOT_DEFS.forEach((slot) => {
      slotChoices[slot.key] = this.buildSlotChoices(slot.key, localByCat || {}, remoteByCat || {});
    });

    const currentSelected = this.data.slotSelected || {};
    const slotSelected = {
      inner: null,
      outer: null,
      bottom: null,
      shoes: null,
      accessories: null
    };
    SLOT_DEFS.forEach((slot) => {
      const current = currentSelected[slot.key];
      if (!current || !current.id) return;
      const found = (slotChoices[slot.key] || []).find((item) => item.id === current.id);
      if (found) slotSelected[slot.key] = found;
    });

    // 自动补齐默认选择：进入页面即可直接试穿
    SLOT_DEFS.forEach((slot) => {
      if (slotSelected[slot.key]) return;
      const list = slotChoices[slot.key] || [];
      const preferredCategory = String(baseOutfit && baseOutfit[slot.key] ? baseOutfit[slot.key] : '');
      const preferred = preferredCategory
        ? list.find((item) => String(item.category || '') === preferredCategory)
        : null;
      const first = preferred || list[0];
      if (first) slotSelected[slot.key] = first;
    });

    this.setData({ slotChoices, slotSelected }, () => this.refreshSlotCards());
    this.saveSlotSelection();
    this.syncLastOutfitFromSelection();
  },

  refreshSlotCards() {
    const choices = this.data.slotChoices || {};
    const selected = this.data.slotSelected || {};
    const slotCards = SLOT_DEFS.map((slot) => ({
      key: slot.key,
      label: slot.label,
      choices: Array.isArray(choices[slot.key]) ? choices[slot.key] : [],
      selected: selected[slot.key] || null
    }));
    const hasAnyChoices = slotCards.some((slot) => Array.isArray(slot.choices) && slot.choices.length > 0);
    this.setData({ slotCards, hasAnyChoices });
  },

  persistRemoteChoice(choice, remoteUrl) {
    if (!choice || !choice.category || !Number.isFinite(Number(choice.index)) || !remoteUrl) return;
    const remoteDict = safeGetStorage(WARDROBE_REMOTE_KEY, {});
    const next = Object.assign({}, remoteDict || {});
    const arr = Array.isArray(next[choice.category]) ? next[choice.category].slice() : [];
    arr[choice.index] = remoteUrl;
    next[choice.category] = arr;
    try {
      wx.setStorageSync(WARDROBE_REMOTE_KEY, next);
    } catch {}
  },

  applyChoiceRemoteToState(slotKey, choiceId, remoteUrl) {
    if (!slotKey || !choiceId || !remoteUrl) return;
    const slotChoices = Object.assign({}, this.data.slotChoices || {});
    const list = Array.isArray(slotChoices[slotKey]) ? slotChoices[slotKey] : [];
    slotChoices[slotKey] = list.map((item) => {
      if (!item || item.id !== choiceId) return item;
      return Object.assign({}, item, { remoteUrl });
    });

    const slotSelected = Object.assign({}, this.data.slotSelected || {});
    const selected = slotSelected[slotKey];
    if (selected && selected.id === choiceId) {
      slotSelected[slotKey] = Object.assign({}, selected, { remoteUrl });
    }

    this.setData({ slotChoices, slotSelected }, () => this.refreshSlotCards());
    this.saveSlotSelection();
  },

  async ensureChoiceRemote(slotKey, choice) {
    if (!slotKey || !choice || choice.remoteUrl) return;
    if (this._syncingTextures) return;
    const localPath = String(choice.localUrl || '').trim();
    if (!localPath) return;
    this._syncingTextures = true;
    this._uploadBaseMissing = false;
    this.setData({ syncingTextures: true, syncHint: '正在同步当前试衣纹理...' });
    try {
      const uploaded = await this.uploadTextureToServer(localPath, choice.category);
      if (!uploaded) {
        this.setData({
          syncHint: this._uploadBaseMissing ? '请先在设置页配置服务端地址' : '该图片纹理同步失败，请稍后重试'
        });
        return;
      }
      this.persistRemoteChoice(choice, uploaded);
      this.applyChoiceRemoteToState(slotKey, choice.id, uploaded);
      this.setData({ syncHint: '当前试衣纹理已同步' });
      this.refreshViewer(Date.now());
    } finally {
      this._syncingTextures = false;
      this.setData({ syncingTextures: false });
    }
  },

  selectSlotItem(e) {
    const slotKey = e && e.currentTarget && e.currentTarget.dataset
      ? String(e.currentTarget.dataset.slot || '')
      : '';
    const itemId = e && e.currentTarget && e.currentTarget.dataset
      ? String(e.currentTarget.dataset.id || '')
      : '';
    if (!slotKey || !itemId) return;
    const choices = (this.data.slotChoices && this.data.slotChoices[slotKey]) || [];
    const found = choices.find((item) => item.id === itemId);
    if (!found) return;

    const slotSelected = Object.assign({}, this.data.slotSelected || {}, { [slotKey]: found });
    this.setData({ slotSelected }, () => this.refreshSlotCards());
    this.saveSlotSelection();
    this.syncLastOutfitFromSelection();
    this.refreshViewer(Date.now());
    if (!found.remoteUrl) {
      wx.showToast({ title: '正在同步该图片纹理', icon: 'none' });
      this.ensureChoiceRemote(slotKey, found);
    }
  },

  clearSlotSelection(e) {
    const slotKey = e && e.currentTarget && e.currentTarget.dataset
      ? String(e.currentTarget.dataset.slot || '')
      : '';
    if (!slotKey) return;
    const slotSelected = Object.assign({}, this.data.slotSelected || {}, { [slotKey]: null });
    this.setData({ slotSelected }, () => this.refreshSlotCards());
    this.saveSlotSelection();
    this.syncLastOutfitFromSelection();
    this.refreshViewer(Date.now());
  },

  syncLastOutfitFromSelection() {
    const selected = this.data.slotSelected || {};
    const outfit = {
      inner: '',
      outer: '',
      bottom: '',
      shoes: '',
      accessories: ''
    };
    SLOT_DEFS.forEach((slot) => {
      const picked = selected[slot.key];
      if (picked && picked.category) {
        outfit[slot.key] = String(picked.category);
      }
    });
    try {
      wx.setStorageSync('last_outfit', outfit);
    } catch {}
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

  buildPayload() {
    const avatar = safeGetStorage(AVATAR_STORAGE_KEY, {});
    const baseOutfit = safeGetStorage('last_outfit', {});
    const weather = safeGetStorage('last_weather_payload', {});
    const selected = this.data.slotSelected || {};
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

    SLOT_DEFS.forEach((slot) => {
      const picked = selected[slot.key];
      if (picked && picked.category) {
        outfit[slot.key] = String(picked.category);
      }
      const pickedRemote = picked && picked.remoteUrl ? String(picked.remoteUrl) : '';
      if (picked) {
        textures[slot.key] = pickedRemote || '';
      } else {
        textures[slot.key] = this.pickRemoteTextureByCategory(outfit[slot.key]);
      }
    });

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

  getServerBase() {
    const baseRaw = safeGetStorage('server_base_url', '');
    if (isHttpUrl(baseRaw)) return String(baseRaw).trim().replace(/\/+$/, '');
    return resolveServerBaseUrl();
  },

  async refreshViewer(forceRefreshTs) {
    const cfg = safeGetStorage(AVATAR3D_CFG_KEY, {});
    const serverBase = this.getServerBase();
    const payload = this.buildPayload();
    const outfitSummary = getOutfitSummary(payload.outfit || {});

    if (!cfg.enable3D) {
      this.setData({
        ready: false,
        reason: '3D 试衣未开启，请先在 3D 实验室开启。',
        viewerUrl: '',
        outfitSummary
      });
      return;
    }

    const viewerUrl = buildViewerUrl(cfg, payload, serverBase, forceRefreshTs || Date.now());

    if (!viewerUrl) {
      this.setData({
        ready: false,
        reason: !serverBase
          ? '请先在设置页填写服务端地址（http://局域网IP:8787）'
          : '运行时地址无效，请检查 3D 配置。',
        viewerUrl: '',
        outfitSummary
      });
      return;
    }

    this.setData({
      ready: true,
      reason: '',
      viewerUrl,
      outfitSummary
    });
  },

  openConfig() {
    wx.navigateTo({ url: '/pages/avatar3d/avatar3d' });
  },

  openViewer() {
    if (!this.data.ready || !this.data.viewerUrl) {
      wx.showToast({ title: '3D未就绪', icon: 'none' });
      return;
    }
    try {
      wx.setStorageSync(TRYON_VIEWER_URL_KEY, this.data.viewerUrl);
    } catch {}
    const pages = getCurrentPages ? getCurrentPages() : [];
    const prev = pages.length >= 2 ? pages[pages.length - 2] : null;
    if (prev && prev.route === 'pages/tryon3d/viewer') {
      wx.navigateBack();
      return;
    }
    wx.navigateTo({ url: '/pages/tryon3d/viewer' });
  },

  goWardrobe() {
    wx.switchTab({
      url: '/pages/wardrobe/wardrobe',
      fail: () => {
        wx.reLaunch({ url: '/pages/wardrobe/wardrobe' });
      }
    });
  }
});
