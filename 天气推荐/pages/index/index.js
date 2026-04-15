const { request, resolveServerBaseUrl } = require('../../utils/request');
const { getClothingRecommendation } = require('../../utils/recommendation');
const { buildOutfit, getOutfitColors, getOutfitSummary, normalizeOutfit } = require('../../utils/outfit');
const {
  AVATAR_STORAGE_KEY,
  AVATAR_OPTIONS,
  AVATAR_SLIDERS,
  DEFAULT_AVATAR,
  normalizeAvatar,
  getAvatarRender
} = require('../../utils/avatar');

const AVATAR3D_CFG_KEY = 'avatar3d_cfg';
const WARDROBE_REMOTE_KEY = 'wardrobe_remote_by_cat';
const AVATAR3D_QUALITY = ['Auto', 'Low', 'Medium', 'High'];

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

function isBaseUrlMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === 'BASE_URL_NOT_CONFIGURED' || msg.includes('base_url_not_configured');
}

function buildViewerUrl(cfg, payload, serverBase) {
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
  const debug = '';
  return `${runtimeUrl}${sep}engine=${engine}&quality=${quality}&manifest=${manifest}&version=${version}&sync=${autoSync}${cb}${debug}&payload=${encodedPayload}`;
}

Page({
  data: {
    location: { city: '点击选择城市' },
    updateTime: '',
    weather: { temp: '-', feelsLike: '-', humidity: '-', precipitation: '-', text: '-', windDir: '-', windScale: '-' },
    recommendation: '…',
    smartAdvice: '',
    weatherIcon: '☀️',
    outfit: { inner: '', outer: '', bottom: '', shoes: '', accessories: '' },
    outfitColors: {},
    outfitPreview: { inner: '', outer: '', bottom: '', shoes: '', accessories: '' },
    outfitSummary: '',
    outfitSource: 'rule',
    outfitSourceLabel: '基础',
    avatar: normalizeAvatar(DEFAULT_AVATAR),
    avatarRenderClasses: {},
    avatarRenderStyles: {},
    avatarOptions: AVATAR_OPTIONS,
    avatarSliders: AVATAR_SLIDERS,
    avatarEditorOpen: true,
    avatar3dEnabled: false,
    avatar3dViewerUrl: '',
    avatar3dHint: ''
  },

  getWeatherSignature(weather) {
    const w = weather || {};
    return [
      w.temp,
      w.feelsLike,
      w.humidity,
      w.precipitation,
      w.text,
      w.windScale
    ].map((v) => String(v ?? '')).join('|');
  },

  getWeatherIcon(text) {
    const t = (text || '').toLowerCase();
    if (t.includes('晴')) return '☀️';
    if (t.includes('云')) return '☁️';
    if (t.includes('雨')) return '🌧️';
    if (t.includes('雪')) return '❄️';
    if (t.includes('雾') || t.includes('霧')) return '🌫️';
    if (t.includes('风')) return '🌬️';
    if (t.includes('阴')) return '⛅';
    if (t.includes('clear')) return '☀️';
    if (t.includes('cloud')) return '☁️';
    if (t.includes('rain')) return '🌧️';
    if (t.includes('snow')) return '❄️';
    if (t.includes('fog') || t.includes('haze')) return '🌫️';
    if (t.includes('wind')) return '🌬️';
    return '☀️';
  },

  formatUpdateTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  getOutfitPreview(outfit) {
    const wardrobe = this.getWardrobeData() || {};
    const pickImage = (cat) => {
      if (!cat) return '';
      const arr = wardrobe[cat] || [];
      return Array.isArray(arr) && arr.length > 0 ? arr[0] : '';
    };
    return {
      inner: pickImage(outfit.inner),
      outer: pickImage(outfit.outer),
      bottom: pickImage(outfit.bottom),
      shoes: pickImage(outfit.shoes),
      accessories: pickImage(outfit.accessories)
    };
  },

  applyOutfit(outfit, source) {
    const normalized = normalizeOutfit(outfit);
    const colors = getOutfitColors(normalized);
    const preview = this.getOutfitPreview(normalized);
    const summary = getOutfitSummary(normalized);
    const src = source === 'ai' ? 'ai' : 'rule';
    this.setData({
      outfit: normalized,
      outfitColors: colors,
      outfitPreview: preview,
      outfitSummary: summary,
      outfitSource: src,
      outfitSourceLabel: src === 'ai' ? 'AI' : '基础'
    });
    try {
      wx.setStorageSync('last_outfit', normalized);
      wx.setStorageSync('last_outfit_colors', colors);
      wx.setStorageSync('last_outfit_summary', summary);
      wx.setStorageSync('last_outfit_source', src);
    } catch {}
    this.refreshAvatar3dPreview({ outfit: normalized });
  },

  loadAvatarProfile() {
    let stored = null;
    try {
      stored = wx.getStorageSync(AVATAR_STORAGE_KEY) || null;
    } catch {}
    this.applyAvatarProfile(stored || DEFAULT_AVATAR);
  },

  applyAvatarProfile(profile, persist) {
    const normalized = normalizeAvatar(profile || DEFAULT_AVATAR);
    const render = getAvatarRender(normalized);
    this.setData({
      avatar: render.avatar,
      avatarRenderClasses: render.classes,
      avatarRenderStyles: render.styles
    });
    if (persist) {
      this.saveAvatarProfile(render.avatar);
    }
    this.refreshAvatar3dPreview({ avatar: render.avatar });
  },

  saveAvatarProfile(profile) {
    try {
      wx.setStorageSync(AVATAR_STORAGE_KEY, profile || this.data.avatar || DEFAULT_AVATAR);
    } catch {}
  },

  toggleAvatarEditor() {
    this.setData({ avatarEditorOpen: !this.data.avatarEditorOpen });
  },

  selectAvatarOption(e) {
    const field = e && e.currentTarget && e.currentTarget.dataset
      ? e.currentTarget.dataset.field
      : '';
    const value = e && e.currentTarget && e.currentTarget.dataset
      ? e.currentTarget.dataset.value
      : '';
    if (!field) return;
    const next = Object.assign({}, this.data.avatar || {}, { [field]: value });
    this.applyAvatarProfile(next, true);
  },

  changeAvatarSlider(e) {
    const field = e && e.currentTarget && e.currentTarget.dataset
      ? e.currentTarget.dataset.field
      : '';
    const value = e && e.detail ? Number(e.detail.value) : NaN;
    if (!field || !Number.isFinite(value)) return;
    const next = Object.assign({}, this.data.avatar || {}, { [field]: value });
    this.applyAvatarProfile(next, true);
  },

  resetAvatarProfile() {
    this.applyAvatarProfile(DEFAULT_AVATAR, true);
    wx.showToast({ title: '已重置捏脸', icon: 'none' });
  },

  goToAvatar3D() {
    wx.navigateTo({ url: '/pages/tryon3d/viewer' });
  },

  getWardrobeRemoteData() {
    try {
      return wx.getStorageSync(WARDROBE_REMOTE_KEY) || {};
    } catch {
      return {};
    }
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

  buildAvatar3dPayload(overrides) {
    const avatar = (overrides && overrides.avatar) || this.data.avatar || safeGetStorage(AVATAR_STORAGE_KEY, {});
    const outfit = (overrides && overrides.outfit) || this.data.outfit || safeGetStorage('last_outfit', {});
    const weather = (overrides && overrides.weather) || this.data.weather || safeGetStorage('last_weather_payload', {});
    return {
      avatar,
      outfit,
      textures: this.buildOutfitTexturePayload(outfit),
      weather,
      source: 'weather-recommend-mini-program',
      ts: Date.now(),
      debug: '0'
    };
  },

  refreshAvatar3dPreview(overrides) {
    const cfg = safeGetStorage(AVATAR3D_CFG_KEY, {});
    if (!cfg || !cfg.enable3D) {
      if (this.data.avatar3dEnabled || this.data.avatar3dViewerUrl) {
        this.setData({ avatar3dEnabled: false, avatar3dViewerUrl: '', avatar3dHint: '3D 未开启' });
      } else if (!this.data.avatar3dHint) {
        this.setData({ avatar3dHint: '3D 未开启' });
      }
      return;
    }

    const serverBase = normalizeBaseUrl(safeGetStorage('server_base_url', '') || resolveServerBaseUrl());
    const payload = this.buildAvatar3dPayload(overrides);
    const viewerUrl = buildViewerUrl(cfg, payload, serverBase);
    const hint = viewerUrl ? '3D 已启用' : '3D 地址未就绪';
    if (viewerUrl !== this.data.avatar3dViewerUrl || !this.data.avatar3dEnabled || this.data.avatar3dHint !== hint) {
      this.setData({
        avatar3dEnabled: true,
        avatar3dViewerUrl: viewerUrl,
        avatar3dHint: hint
      });
    }

    if (viewerUrl) {
      const now = Date.now();
      if (!this._avatar3dHealthTs || now - this._avatar3dHealthTs > 20000) {
        this._avatar3dHealthTs = now;
        if (!this._checkingAvatar3d) {
          this._checkingAvatar3d = true;
          request({ url: '/api/health', baseUrl: serverBase })
            .then(() => {
              if (this.data.avatar3dHint !== '3D 已启用') {
                this.setData({ avatar3dHint: '3D 已启用' });
              }
            })
            .catch(() => {
              if (this.data.avatar3dHint !== '服务未启动') {
                this.setData({ avatar3dHint: '服务未启动' });
              }
            })
            .finally(() => {
              this._checkingAvatar3d = false;
            });
        }
      }
    }
  },

  onAvatar3dMessage(e) {
    const detail = e && e.detail ? e.detail.data : null;
    if (!detail || !detail.length) return;
    console.log('[Avatar3D message]', detail);
  },

  refreshOutfit() {
    const wardrobe = this.getWardrobeData();
    const outfit = buildOutfit({ weather: this.data.weather, wardrobe });
    this.applyOutfit(outfit, 'rule');
  },

  startLocationWatch() {
    // 若用户选择了手动城市，不自动追踪位置
    const manual = this.getManualCity();
    if (manual && manual.lat && manual.lon) return;
    if (this._locationListening) return;

    const bindLocationChange = () => {
      const handler = () => {
        const now = Date.now();
        const last = this._lastRefreshTs || 0;
        if (now - last < 5 * 60 * 1000) return;
        this._lastRefreshTs = now;
        this.refreshWeather();
      };
      this._locationChangeHandler = handler;
      wx.onLocationChange(handler);
      this._locationListening = true;
    };

    if (wx.startLocationUpdateBackground) {
      // 若已授权，可尝试后台持续更新；失败时自动回退前台更新
      wx.startLocationUpdateBackground({
        success: bindLocationChange,
        fail: () => {
          if (!wx.startLocationUpdate) return;
          wx.startLocationUpdate({
            success: bindLocationChange
          });
        }
      });
    } else if (wx.startLocationUpdate) {
      wx.startLocationUpdate({
        success: bindLocationChange
      });
    }
  },

  stopLocationWatch() {
    if (this._locationChangeHandler && wx.offLocationChange) {
      wx.offLocationChange(this._locationChangeHandler);
      this._locationChangeHandler = null;
    }
    if (wx.stopLocationUpdateBackground) {
      wx.stopLocationUpdateBackground();
    } else if (wx.stopLocationUpdate) {
      wx.stopLocationUpdate();
    }
    this._locationListening = false;
  },

  onLoad() {
    this._refreshSeq = 0;
    this._activeRefreshPromise = null;
    this._adviceReqId = 0;
    this.loadAvatarProfile();
    this.refreshWeather();
    this.refreshAvatar3dPreview();
  },

  onPullDownRefresh() {
    this.refreshWeather().then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh());
  },

  onRefresh() {
    this.refreshWeather();
  },

  onShow() {
    this.loadAvatarProfile();
    this.refreshAvatar3dPreview();
    const manual = this.getManualCity();
    if (manual && manual.lat && manual.lon) {
      this.stopLocationWatch();
    } else {
      this.startLocationWatch();
    }
    // 检查是否需要刷新天气（城市变化时）
    if (this._needRefresh) {
      this.refreshWeather();
      this._needRefresh = false;
    }
    const hasOutfit = this.data.outfit && Object.values(this.data.outfit).some((v) => !!v);
    if (!hasOutfit && this.data.weather && this.data.weather.temp !== '-') {
      this.refreshOutfit();
    }
  },

  onHide() {
    this.stopLocationWatch();
  },

  refreshWeather() {
    if (this._activeRefreshPromise) {
      return this._activeRefreshPromise;
    }

    const currentSeq = (this._refreshSeq || 0) + 1;
    this._refreshSeq = currentSeq;

    this._activeRefreshPromise = (async () => {
      try {
      // iOS 真机首次进入可能未授权，先确保授权流程跑一遍（失败也会继续走兜底）
      await this.ensureLocationAuth().catch(() => {});
      const manual = this.getManualCity();
      let lat, lon;
      
      if (manual && manual.lat && manual.lon) {
        // 优先使用手动选择的城市
        lat = manual.lat;
        lon = manual.lon;
      } else {
        // 尝试使用缓存的定位（1小时内有效）
        const cached = this.getCachedLocation();
        if (cached && !this.isLocationExpired(cached)) {
          lat = cached.latitude;
          lon = cached.longitude;
        } else {
          // 获取新的定位
          const loc = await this.getLocation();
          lat = loc.latitude;
          lon = loc.longitude;
          this._isDefaultLocation = loc.isDefault || false;
          // 缓存定位（非默认位置才缓存）
          if (!loc.isDefault) {
            this.cacheLocation(lat, lon);
          }
        }
      }

      const settings = this.getSettings() || {};
      const providerIndex = Number(settings.providerIndex) || 0;
      const provider = providerIndex === 1 ? 'qweather' : 'open-meteo';
      const results = await Promise.all([
        request({ url: '/api/weather/current', data: { lat: lat, lon: lon, provider } }),
        request({ url: '/api/location/reverse', data: { lat: lat, lon: lon } }),
      ]);
      const weatherRes = results[0];
      const reverseRes = results[1];
      const weatherEnvelope = (weatherRes && weatherRes.data) ? weatherRes.data : {};
      const weather = weatherEnvelope && weatherEnvelope.data ? weatherEnvelope.data : weatherEnvelope;
      const locationEnvelope = (reverseRes && reverseRes.data) ? reverseRes.data : {};
      const location = locationEnvelope && locationEnvelope.data ? locationEnvelope.data : locationEnvelope;
      const recommendation = getClothingRecommendation({
        temperatureCelsius: Number(weather.temp),
        feelsLikeCelsius: Number(weather.feelsLike),
        humidityPercent: Number(weather.humidity),
        precipitationMm: Number(weather.precipitation),
        windScale: Number(weather.windScale),
        conditionText: weather.text || '',
      });

      const weatherText = (weather && weather.text) ? weather.text : '-';
      const weatherPayload = {
        temp: (weather && weather.temp !== undefined && weather.temp !== null) ? weather.temp : '-',
        feelsLike: (weather && weather.feelsLike !== undefined && weather.feelsLike !== null) ? weather.feelsLike : '-',
        humidity: (weather && weather.humidity !== undefined && weather.humidity !== null) ? weather.humidity : '-',
        precipitation: (weather && weather.precipitation !== undefined && weather.precipitation !== null) ? weather.precipitation : '-',
        text: weatherText,
        windDir: (weather && weather.windDir) ? weather.windDir : '-',
        windScale: (weather && weather.windScale !== undefined && weather.windScale !== null) ? weather.windScale : '-',
      };
      // 确定显示的城市名
      let cityName = '点击选择城市';
      if (manual && manual.city) {
        cityName = manual.city;
      } else if (location.city) {
        cityName = this._isDefaultLocation ? `${location.city}(默认)` : location.city;
      }
      const newUpdateTime = this.formatUpdateTime((weather && weather.obsTime) ? weather.obsTime : '');
      const weatherChanged = this.data.location.city !== cityName
        || String(this.data.weather.temp) !== String(weatherPayload.temp)
        || String(this.data.weather.feelsLike) !== String(weatherPayload.feelsLike)
        || String(this.data.weather.text) !== String(weatherPayload.text);
      const shouldResetAI = !!this.data.smartAdvice && weatherChanged;
      if (currentSeq !== this._refreshSeq) return;
      this.setData({
        location: { city: cityName },
        updateTime: newUpdateTime,
        weather: weatherPayload,
        recommendation,
        weatherIcon: this.getWeatherIcon(weatherText),
        smartAdvice: shouldResetAI ? '' : this.data.smartAdvice
      });
      this.refreshAvatar3dPreview({ weather: weatherPayload });
      try {
        wx.setStorageSync('last_weather_payload', weatherPayload);
      } catch {}
      const hasAiOutfit = this.data.outfitSource === 'ai'
        && this.data.outfit
        && Object.values(this.data.outfit).some((v) => !!v);
      if (!hasAiOutfit || weatherChanged) {
        // 仅在没有 AI 试衣，或天气确实变化时，回退基础试衣
        const wardrobe = this.getWardrobeData();
        const outfit = buildOutfit({ weather: weatherPayload, wardrobe });
        this.applyOutfit(outfit, 'rule');
      }
      } catch (e) {
        const serverHint = isBaseUrlMissingError(e)
          ? '请先在【设置-高级选项】配置服务端地址'
          : '服务未连接，请先启动后端服务（8787）';
        this.setData({
          recommendation: serverHint,
          smartAdvice: '',
          avatar3dHint: '服务未启动'
        });
        wx.showToast({
          title: isBaseUrlMissingError(e) ? '请先配置服务端地址' : '获取天气失败',
          icon: 'none'
        });
        console.error(e);
      }
    })().finally(() => {
      if (this._activeRefreshPromise) {
        this._activeRefreshPromise = null;
      }
    });

    return this._activeRefreshPromise;
  },

  async getLocation() {
    try {
      // 先检查授权状态
      const setting = await new Promise((resolve) => {
        wx.getSetting({
          success: resolve,
          fail: () => resolve({ authSetting: {} })
        });
      });

      // 如果没有授权，尝试请求授权
      if (!setting.authSetting['scope.userLocation']) {
        try {
          await new Promise((resolve, reject) => {
            wx.authorize({
              scope: 'scope.userLocation',
              success: resolve,
              fail: reject
            });
          });
        } catch (authErr) {
          console.log('用户拒绝授权:', authErr);
          // 提示用户去设置
          wx.showModal({
            title: '需要定位权限',
            content: '请在设置中开启定位权限，以获取当前位置的天气。也可以手动选择城市。',
            confirmText: '去设置',
            cancelText: '选择城市',
            success: (res) => {
              if (res.confirm) {
                wx.openSetting();
              } else if (res.cancel) {
                this.chooseCity();
              }
            }
          });
          throw authErr;
        }
      }

      // 尝试精确定位
      const tryAccurate = () => new Promise((resolve, reject) => {
        wx.getLocation({ 
          type: 'gcj02', 
          success: resolve, 
          fail: reject 
        });
      });

      // 尝试模糊定位（作为备用）
      const tryFuzzy = () => new Promise((resolve, reject) => {
        if (!wx.getFuzzyLocation) return reject(new Error('no fuzzy'));
        wx.getFuzzyLocation({
          type: 'wgs84',
          success(res) { 
            resolve({ latitude: res.latitude, longitude: res.longitude }); 
          },
          fail(rej) { reject(rej); }
        });
      });

      return await tryAccurate().catch(() => tryFuzzy());
      
    } catch (err) {
      console.error('定位失败:', err);
      
      // 如果不是授权问题，显示提示
      if (!err.errMsg || !err.errMsg.includes('auth')) {
        wx.showToast({ 
          title: '定位失败，使用默认位置', 
          icon: 'none',
          duration: 2000
        });
      }
      
      // 返回默认位置（北京），并标记为默认
      return { latitude: 39.9042, longitude: 116.4074, isDefault: true };
    }
  },

  chooseCity() {
    // 设置标志，表示从城市选择页返回时需要刷新
    this._needRefresh = true;
    wx.navigateTo({ url: '/pages/city/city' });
  },

  async generateSmartAdvice() {
    // 防抖：防止重复点击
    if (this._isGenerating) {
      wx.showToast({ title: '正在生成中...', icon: 'none' });
      return;
    }
    this._isGenerating = true;
    const requestId = (this._adviceReqId || 0) + 1;
    this._adviceReqId = requestId;
    const weatherSigAtStart = this.getWeatherSignature(this.data.weather);
    
    try {
      const settings = this.getSettings();
      const hasApiKey = !!(settings && settings.deepseekKey);

      wx.showLoading({ title: '生成中...' });
      
      // 读取衣橱数据（分类+数量），结合天气生成推荐
      const wardrobeProfile = this.getWardrobeProfile();
      const availableCategories = wardrobeProfile.categories || [];
      const hasWardrobe = wardrobeProfile.total > 0;
      if (!hasWardrobe) {
        wx.hideLoading();
        wx.showModal({
          title: '衣橱为空',
          content: '请先在衣橱上传衣服，再基于天气与衣橱生成智能推荐。',
          confirmText: '去衣橱',
          success: (r) => {
            if (r.confirm) {
              wx.switchTab({ url: '/pages/wardrobe/wardrobe' });
            }
          }
        });
        return;
      }
      
      const res = await require('../../utils/request').request({ 
        url: '/api/outfit/recommend', 
        method: 'POST', 
        data: { 
          categories: availableCategories,
          includeWardrobe: hasWardrobe,
          wardrobe: wardrobeProfile,
          weather: this.data.weather,
          // 传递 API 配置
          apiKey: hasApiKey ? settings.deepseekKey : '',
          apiBase: (settings && settings.deepseekBase) || 'https://api.deepseek.com',
          apiModel: (settings && settings.deepseekModel) || 'deepseek-chat'
        } 
      });
      if (requestId !== this._adviceReqId) return;
      if (weatherSigAtStart !== this.getWeatherSignature(this.data.weather)) {
        wx.hideLoading();
        wx.showToast({ title: '天气已更新，请重新生成', icon: 'none' });
        return;
      }
      wx.hideLoading();
      const advice = (res && res.data && res.data.advice) ? res.data.advice : '抱歉，未生成建议。';
      const suffix = hasApiKey ? '' : '\n（当前未配置 API Key，使用规则推荐）';
      this.setData({ smartAdvice: `${advice}${suffix}` });
      if (res && res.data && res.data.outfit) {
        this.applyOutfit(res.data.outfit, 'ai');
      }
    } catch (e) {
      console.error(e);
      wx.hideLoading();
      wx.showToast({
        title: isBaseUrlMissingError(e) ? '请先配置服务端地址' : '生成失败，请检查网络或 API Key',
        icon: 'none',
        duration: 2200
      });
    } finally {
      // 重置防抖状态
      this._isGenerating = false;
    }
  },

  getSettings() {
    try {
      return wx.getStorageSync('settings_cfg') || null;
    } catch {
      return null;
    }
  },

  getWardrobeData() {
    try {
      return wx.getStorageSync('wardrobe_items') || null;
    } catch {
      return null;
    }
  },

  getWardrobeProfile() {
    const local = this.getWardrobeData() || {};
    const remote = this.getWardrobeRemoteData() || {};
    const categories = [];
    const counts = {};
    const remoteCounts = {};
    let total = 0;

    Object.keys(local).forEach((cat) => {
      const localList = Array.isArray(local[cat]) ? local[cat] : [];
      if (!localList.length) return;
      categories.push(cat);
      counts[cat] = localList.length;
      total += localList.length;
      const remoteList = Array.isArray(remote[cat]) ? remote[cat] : [];
      remoteCounts[cat] = remoteList.filter((u) => /^https?:\/\/.+/i.test(String(u || '').trim())).length;
    });

    return {
      categories,
      counts,
      remoteCounts,
      total
    };
  },

  getManualCity() {
    try { return wx.getStorageSync('manual_city') || null; } catch { return null; }
  },

  // 缓存定位（1小时有效）
  cacheLocation(latitude, longitude) {
    try {
      wx.setStorageSync('cached_location', {
        latitude,
        longitude,
        timestamp: Date.now()
      });
    } catch (err) {
      console.error('缓存定位失败:', err);
    }
  },

  getCachedLocation() {
    try {
      return wx.getStorageSync('cached_location') || null;
    } catch {
      return null;
    }
  },

  isLocationExpired(cached) {
    if (!cached || !cached.timestamp) return true;
    const ONE_HOUR = 60 * 60 * 1000; // 1小时
    return (Date.now() - cached.timestamp) > ONE_HOUR;
  },


  ensureLocationAuth() {
    return new Promise((resolve) => {
      wx.getSetting({
        success: (st) => {
          const granted = st && st.authSetting && st.authSetting['scope.userLocation'];
          if (granted) return resolve();
          wx.authorize({
            scope: 'scope.userLocation',
            success: () => resolve(),
            fail: () => {
              wx.showModal({
                title: '需要定位权限',
                content: '为获取当地天气，请在设置中允许定位权限。',
                confirmText: '去设置',
                success: (r) => {
                  if (r.confirm) {
                    wx.openSetting({ complete: () => resolve() });
                  } else {
                    resolve();
                  }
                }
              });
            }
          });
        },
        fail: () => resolve()
      });
    });
  }
});
