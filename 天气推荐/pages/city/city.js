const { request } = require('../../utils/request');

function isBaseUrlMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === 'BASE_URL_NOT_CONFIGURED' || msg.includes('base_url_not_configured');
}

Page({
  data: {
    q: '',
    results: [],
    hotCities: [
      { name: '北京', city: '北京', lat: 39.9042, lon: 116.4074, displayName: '北京, 中国' },
      { name: '上海', city: '上海', lat: 31.2304, lon: 121.4737, displayName: '上海, 中国' },
      { name: '广州', city: '广州', lat: 23.1291, lon: 113.2644, displayName: '广州, 中国' },
      { name: '深圳', city: '深圳', lat: 22.5431, lon: 114.0579, displayName: '深圳, 中国' },
      { name: '杭州', city: '杭州', lat: 30.2741, lon: 120.1551, displayName: '杭州, 中国' },
      { name: '成都', city: '成都', lat: 30.5728, lon: 104.0668, displayName: '成都, 中国' },
      { name: '武汉', city: '武汉', lat: 30.5928, lon: 114.3055, displayName: '武汉, 中国' },
      { name: '西安', city: '西安', lat: 34.3416, lon: 108.9398, displayName: '西安, 中国' },
      { name: '南京', city: '南京', lat: 32.0603, lon: 118.7969, displayName: '南京, 中国' },
      { name: '沈阳', city: '沈阳', lat: 41.8057, lon: 123.4315, displayName: '沈阳, 中国' }
    ]
  },

  onInput(e) {
    this.setData({ q: e.detail.value });
  },

  async search() {
    const q = (this.data.q || '').trim();
    if (!q) return wx.showToast({ title: '请输入城市名', icon: 'none' });
    try {
      const res = await request({ url: '/api/location/search', data: { q } });
      const list = (res && res.data && res.data.data) ? res.data.data : [];
      if (!list.length) {
        wx.showToast({ title: '未找到结果，试试换个关键词', icon: 'none' });
      }
      this.setData({ results: list });
    } catch (e) {
      console.error(e);
      wx.showToast({
        title: isBaseUrlMissingError(e) ? '请先配置服务端地址' : '搜索失败',
        icon: 'none'
      });
    }
  },

  select(e) {
    const item = e.currentTarget.dataset.item || {};
    // 存储选择
    try {
      wx.setStorageSync('manual_city', item);
    } catch {}
    wx.showToast({ title: '已选择 ' + (item.city || item.name || ''), icon: 'success' });
    setTimeout(() => wx.navigateBack(), 300);
  },

  useLocation() {
    try { wx.removeStorageSync('manual_city'); } catch {}
    wx.showToast({ title: '已切换为定位城市', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 300);
  }
});
