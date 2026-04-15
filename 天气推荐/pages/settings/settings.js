const { request, setBaseUrl, getBaseUrl } = require('../../utils/request');
const WX_AUTH_KEY = 'wx_auth_session_v1';
const DEFAULT_WX_SESSION_TTL = 7 * 24 * 60 * 60 * 1000;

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

function safeGetStorage(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === undefined || value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

function formatExpireText(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= Date.now()) return '';
  const d = new Date(n);
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())} 过期`;
}

function maskOpenid(openid) {
  const id = String(openid || '').trim();
  if (!id) return '未登录';
  if (id.length <= 10) return id;
  return `${id.slice(0, 4)}****${id.slice(-4)}`;
}

Page({
  data: {
    deepseekKey: '',
    deepseekBase: '',
    deepseekModel: 'deepseek-chat',
    serverBaseUrl: '',
    providers: ['open-meteo(默认)', 'qweather(和风)'],
    providerIndex: 0,
    subscribeTemplateIds: '',
    adminApiToken: '',
    testStatus: '',  // '', 'loading', 'success', 'fail'
    testMessage: '',
    showAdvanced: false,
    loginLoading: false,
    subscribeLoading: false,
    pushLoading: false,
    wxLoggedIn: false,
    wxOpenidText: '未登录',
    wxExpireText: '',
    subscribeMessage: '',
    pushMessage: ''
  },

  onLoad() {
    try {
      const cfg = wx.getStorageSync('settings_cfg') || {};
      this.setData({
        deepseekKey: cfg.deepseekKey || '',
        deepseekBase: cfg.deepseekBase || '',
        deepseekModel: cfg.deepseekModel || 'deepseek-chat',
        serverBaseUrl: wx.getStorageSync('server_base_url') || getBaseUrl() || '',
        providerIndex: Number(cfg.providerIndex) || 0,
        subscribeTemplateIds: cfg.subscribeTemplateIds || '',
        adminApiToken: cfg.adminApiToken || ''
      });
    } catch {}
    this.refreshWxSessionStatus();
  },

  onShow() {
    this.refreshWxSessionStatus();
  },

  onKeyChange(e) { this.setData({ deepseekKey: e.detail.value }); },
  onBaseChange(e) { this.setData({ deepseekBase: e.detail.value }); },
  onModelChange(e) { this.setData({ deepseekModel: e.detail.value }); },
  onServerBaseUrlChange(e) { this.setData({ serverBaseUrl: e.detail.value }); },
  onTemplateIdsChange(e) { this.setData({ subscribeTemplateIds: e.detail.value || '' }); },
  onAdminTokenChange(e) { this.setData({ adminApiToken: e.detail.value || '' }); },
  toggleAdvanced() { this.setData({ showAdvanced: !this.data.showAdvanced }); },
  onProviderChange(e) { this.setData({ providerIndex: Number(e.detail.value) || 0 }); },

  openAvatar3DLab() {
    wx.navigateTo({ url: '/pages/avatar3d/avatar3d' });
  },

  save() {
    try {
      const deepseekKey = (this.data.deepseekKey || '').trim();
      const serverBaseUrl = (this.data.serverBaseUrl || '').trim();
      if (serverBaseUrl && !/^https?:\/\/.+/.test(serverBaseUrl)) {
        wx.showToast({ title: '服务端地址格式错误', icon: 'none' });
        return;
      }
      if (!serverBaseUrl && !isDevtools()) {
        wx.showModal({
          title: '建议配置服务端地址',
          content: '真机调试时请填写电脑局域网地址，例如 http://192.168.x.x:8787。',
          showCancel: false
        });
      }

      const doSave = () => {
        wx.setStorageSync('settings_cfg', {
          deepseekKey: deepseekKey,
          deepseekBase: this.data.deepseekBase,
          deepseekModel: this.data.deepseekModel,
          providerIndex: this.data.providerIndex,
          subscribeTemplateIds: String(this.data.subscribeTemplateIds || '').trim(),
          adminApiToken: String(this.data.adminApiToken || '').trim()
        });
        wx.setStorageSync('server_base_url', serverBaseUrl);
        setBaseUrl(serverBaseUrl || '');
        wx.showToast({ title: '保存成功', icon: 'success' });
      };

      if (!deepseekKey) {
        wx.showModal({
          title: '未配置 AI Key',
          content: '未配置 DeepSeek API Key 仍可查看天气与基础穿衣推荐，但 AI 推荐不可用。是否继续保存？',
          confirmText: '继续保存',
          cancelText: '去填写',
          success: (res) => {
            if (res.confirm) doSave();
          }
        });
        return;
      }

      doSave();
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  // 测试 API 连接
  async testApiConnection() {
    const key = this.data.deepseekKey;
    if (!key || key.trim() === '') {
      wx.showToast({ title: '请先输入 API Key', icon: 'none' });
      return;
    }

    this.setData({ testStatus: 'loading', testMessage: '' });

    try {
      const res = await request({
        url: '/api/test-ai',
        method: 'POST',
        data: {
          apiKey: key,
          apiBase: this.data.deepseekBase || 'https://api.deepseek.com',
          apiModel: this.data.deepseekModel || 'deepseek-chat'
        }
      });

      const result = res.data || {};
      if (result.ok) {
        this.setData({
          testStatus: 'success',
          testMessage: `AI 回复: "${result.reply || '连接成功'}"`
        });
      } else {
        this.setData({
          testStatus: 'fail',
          testMessage: result.error || '连接失败'
        });
      }
    } catch (e) {
      console.error('测试连接失败:', e);
      this.setData({
        testStatus: 'fail',
        testMessage: isBaseUrlMissingError(e)
          ? '请先在高级选项填写服务端地址（如 http://192.168.x.x:8787）'
          : '网络请求失败，请检查服务器是否运行'
      });
    }
  },

  getTemplateIds() {
    const raw = String(this.data.subscribeTemplateIds || '').trim();
    if (!raw) return [];
    const unique = [];
    raw.split(/[\s,，]+/).forEach((id) => {
      const text = String(id || '').trim();
      if (!text) return;
      if (unique.includes(text)) return;
      unique.push(text);
    });
    return unique.slice(0, 3);
  },

  refreshWxSessionStatus() {
    const session = safeGetStorage(WX_AUTH_KEY, null) || {};
    const openid = String(session.openid || '').trim();
    const token = String(session.sessionToken || '').trim();
    const expiresAt = Number(session.expiresAt || 0);
    const valid = !!openid && !!token && Number.isFinite(expiresAt) && expiresAt > Date.now();

    if (!valid && (openid || token || expiresAt)) {
      try { wx.removeStorageSync(WX_AUTH_KEY); } catch {}
    }

    this.setData({
      wxLoggedIn: valid,
      wxOpenidText: valid ? maskOpenid(openid) : '未登录',
      wxExpireText: valid ? formatExpireText(expiresAt) : ''
    });
    return valid ? { openid, sessionToken: token, expiresAt } : null;
  },

  async wxLoginSession(showSuccessToast) {
    if (this.data.loginLoading) return null;
    this.setData({ loginLoading: true });
    try {
      const loginInfo = await new Promise((resolve, reject) => {
        wx.login({
          success: resolve,
          fail: reject
        });
      });
      const code = String(loginInfo && loginInfo.code ? loginInfo.code : '').trim();
      if (!code) throw new Error('wx_login_code_missing');

      const res = await request({
        url: '/api/wx/login',
        method: 'POST',
        data: { code }
      });
      const body = (res && res.data) ? res.data : {};
      const openid = String(body.openid || '').trim();
      const sessionToken = String(body.sessionToken || '').trim();
      const expiresIn = Number(body.expiresIn || 0) > 0 ? Number(body.expiresIn) : DEFAULT_WX_SESSION_TTL;
      const expiresAt = Date.now() + expiresIn;
      if (!openid || !sessionToken) throw new Error('wx_session_invalid');

      const session = { openid, sessionToken, expiresAt };
      wx.setStorageSync(WX_AUTH_KEY, session);
      this.refreshWxSessionStatus();
      if (showSuccessToast) wx.showToast({ title: '微信登录成功', icon: 'success' });
      return session;
    } catch (e) {
      console.error('[wxLoginSession] failed:', e);
      wx.showToast({
        title: isBaseUrlMissingError(e) ? '请先配置服务端地址' : '微信登录失败',
        icon: 'none'
      });
      return null;
    } finally {
      this.setData({ loginLoading: false });
    }
  },

  onWxLoginTap() {
    this.wxLoginSession(true);
  },

  requestSubscribePermission(templateIds) {
    return new Promise((resolve) => {
      if (!Array.isArray(templateIds) || !templateIds.length || !wx.requestSubscribeMessage) {
        return resolve({ ok: true, skipped: true });
      }
      wx.requestSubscribeMessage({
        tmplIds: templateIds,
        success: (result) => {
          const accepted = templateIds.filter((id) => result && result[id] === 'accept');
          resolve({
            ok: accepted.length > 0,
            acceptedCount: accepted.length,
            skipped: false
          });
        },
        fail: (err) => {
          const msg = String(err && err.errMsg ? err.errMsg : '');
          if (msg.includes('not support')) {
            return resolve({ ok: true, skipped: true });
          }
          resolve({ ok: false, skipped: false });
        }
      });
    });
  },

  async onSubscribeTap() {
    if (this.data.subscribeLoading) return;
    this.setData({ subscribeLoading: true, subscribeMessage: '' });
    try {
      let session = this.refreshWxSessionStatus();
      if (!session) {
        session = await this.wxLoginSession(false);
      }
      if (!session) return;

      const templateIds = this.getTemplateIds();
      const permission = await this.requestSubscribePermission(templateIds);
      if (!permission.ok) {
        this.setData({ subscribeMessage: '你未同意订阅消息，可在系统设置中重新开启' });
        return;
      }

      const headers = {
        Authorization: `Bearer ${session.sessionToken}`
      };
      const res = await request({
        url: '/api/wx/subscribe',
        method: 'POST',
        header: headers,
        data: {}
      });
      const body = (res && res.data) ? res.data : {};
      if (!body.ok) throw new Error('wx_subscribe_failed');

      this.setData({
        subscribeMessage: permission.skipped
          ? '已完成服务端订阅登记（未调用模板授权）'
          : '订阅登记成功，后续可接收每日提醒'
      });
      wx.showToast({ title: '订阅成功', icon: 'success' });
    } catch (e) {
      console.error('[onSubscribeTap] failed:', e);
      if (Number(e && e.statusCode) === 401) {
        try { wx.removeStorageSync(WX_AUTH_KEY); } catch {}
        this.refreshWxSessionStatus();
        this.setData({ subscribeMessage: '登录态已过期，请重新点击“微信登录”后再订阅' });
      } else if (isBaseUrlMissingError(e)) {
        this.setData({ subscribeMessage: '请先在高级选项配置服务端地址' });
      } else {
        this.setData({ subscribeMessage: '订阅失败，请稍后重试' });
      }
    } finally {
      this.setData({ subscribeLoading: false });
    }
  },

  async onPushDailyTap() {
    if (this.data.pushLoading) return;
    this.setData({ pushLoading: true, pushMessage: '' });
    try {
      const header = {};
      const adminToken = String(this.data.adminApiToken || '').trim();
      if (adminToken) {
        header['x-admin-token'] = adminToken;
      }
      const res = await request({
        url: '/api/wx/push-daily',
        method: 'POST',
        header: header,
        data: {}
      });
      const body = (res && res.data) ? res.data : {};
      if (!body.ok) throw new Error('wx_push_failed');

      const result = body.result;
      let msg = '已触发发送任务';
      if (result && typeof result === 'object' && result.skipped) {
        msg = '已触发，但因未配置微信模板或凭据被跳过';
      } else if (Array.isArray(result)) {
        msg = `已触发，处理 ${result.length} 个订阅用户`;
      }
      this.setData({ pushMessage: msg });
      wx.showToast({ title: '触发成功', icon: 'success' });
    } catch (e) {
      console.error('[onPushDailyTap] failed:', e);
      const status = Number(e && e.statusCode);
      if (status === 401 || status === 403) {
        this.setData({ pushMessage: '管理员令牌无效，请在高级选项填写 admin token' });
      } else if (status === 503) {
        this.setData({ pushMessage: '服务端未配置 ADMIN_API_TOKEN，请先在 server/.env 配置' });
      } else if (isBaseUrlMissingError(e)) {
        this.setData({ pushMessage: '请先在高级选项配置服务端地址' });
      } else {
        this.setData({ pushMessage: '触发失败，请检查后端日志' });
      }
    } finally {
      this.setData({ pushLoading: false });
    }
  }
});
