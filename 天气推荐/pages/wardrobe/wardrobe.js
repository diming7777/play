const { request, getBaseUrl } = require('../../utils/request');

const WARDROBE_REMOTE_KEY = 'wardrobe_remote_by_cat';

function isBaseUrlMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return code === 'BASE_URL_NOT_CONFIGURED' || msg.includes('base_url_not_configured');
}

Page({
  data: {
    categories: ['T恤', '衬衫', '外套', '羽绒服', '毛衣', '裤子', '裙子', '运动装', '鞋子', '配饰'],
    categoryIcons: ['👕', '👔', '🧥', '🧣', '🧶', '👖', '👗', '⚽', '👟', '👑'],
    activeCatIndex: 0,
    itemsByCat: {},
    remoteByCat: {},
    currentItems: [],
    wardrobeStats: ''
  },

  onLoad() {
    this.loadFromStorage();
    this.loadRemoteFromStorage();
    this.updateWardrobeStats();
  },

  onShow() {
    this.updateWardrobeStats();
  },

  loadFromStorage() {
    try {
      const data = wx.getStorageSync('wardrobe_items') || {};
      this.setData({ itemsByCat: data });
      this.refreshCurrentItems();
    } catch {}
  },

  loadRemoteFromStorage() {
    try {
      const data = wx.getStorageSync(WARDROBE_REMOTE_KEY) || {};
      this.setData({ remoteByCat: data });
    } catch {}
  },

  saveToStorage() {
    try { wx.setStorageSync('wardrobe_items', this.data.itemsByCat); } catch {}
  },

  saveRemoteToStorage() {
    try { wx.setStorageSync(WARDROBE_REMOTE_KEY, this.data.remoteByCat); } catch {}
  },

  selectCat(e) {
    const idx = Number(e.currentTarget.dataset.index) || 0;
    this.setData({ activeCatIndex: idx }, () => this.refreshCurrentItems());
  },

  refreshCurrentItems() {
    const cat = this.data.categories[this.data.activeCatIndex];
    const list = (this.data.itemsByCat[cat] || []).slice(0, 60);
    this.setData({ currentItems: list });
    this.updateWardrobeStats();
  },

  updateWardrobeStats() {
    const dict = this.data.itemsByCat;
    let total = 0;
    const catCounts = [];
    this.data.categories.forEach(cat => {
      const count = (dict[cat] || []).length;
      if (count > 0) {
        total += count;
        catCounts.push(`${cat}${count}件`);
      }
    });
    const stats = total > 0 ? `共${total}件 (${catCounts.join('、')})` : '暂无衣物，点击添加按钮上传';
    this.setData({ wardrobeStats: stats });
  },

  goToTryOn3D() {
    wx.navigateTo({ url: '/pages/tryon3d/viewer' });
  },

  toAbsoluteUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    const base = String(getBaseUrl() || '').replace(/\/+$/, '');
    if (!base) return '';
    return `${base}${raw.startsWith('/') ? '' : '/'}${raw}`;
  },

  compressForUpload(filePath) {
    return new Promise((resolve) => {
      wx.compressImage({
        src: filePath,
        quality: 62,
        success: (res) => resolve((res && res.tempFilePath) || filePath),
        fail: () => resolve(filePath)
      });
    });
  },

  readFileBase64(filePath) {
    return new Promise((resolve, reject) => {
      try {
        const fs = wx.getFileSystemManager && wx.getFileSystemManager();
        if (!fs || !fs.readFile) return reject(new Error('no_fs_readFile'));
        fs.readFile({
          filePath: filePath,
          encoding: 'base64',
          success: (res) => resolve((res && res.data) ? String(res.data) : ''),
          fail: reject
        });
      } catch (err) {
        reject(err);
      }
    });
  },

  async uploadWardrobeImage(filePath, category) {
    try {
      const uploadPath = await this.compressForUpload(filePath);
      const imageBase64 = await this.readFileBase64(uploadPath);
      if (!imageBase64) return '';
      const res = await request({
        url: '/api/wardrobe/upload-base64',
        method: 'POST',
        data: {
          imageBase64: imageBase64,
          mimeType: 'image/jpeg',
          category: category || ''
        }
      });
      const body = (res && res.data) ? res.data : {};
      const remote = body.fullUrl || body.url || '';
      return this.toAbsoluteUrl(remote);
    } catch (err) {
      if (isBaseUrlMissingError(err)) this._uploadBaseUrlMissing = true;
      console.warn('[wardrobe] upload failed:', err);
      return '';
    }
  },

  async uploadWardrobeImages(filePaths, category) {
    const paths = Array.isArray(filePaths) ? filePaths : [];
    if (!paths.length) return [];
    const tasks = paths.map((p) => this.uploadWardrobeImage(p, category));
    return Promise.all(tasks);
  },

  async chooseImages() {
    if (this._isChoosingImages) {
      wx.showToast({ title: '正在处理中，请稍候', icon: 'none' });
      return;
    }
    this._isChoosingImages = true;
    const that = this;
    wx.chooseImage({
      count: 9,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        wx.showLoading({ title: '保存中...' });
        
        try {
          this._uploadBaseUrlMissing = false;
          // 保存为永久文件，避免临时文件被清理
          const tempPaths = (res.tempFilePaths || []).slice(0, 9);
          const permanentPaths = [];
          
          for (const tempPath of tempPaths) {
            try {
              const saved = await new Promise((resolve, reject) => {
                wx.saveFile({
                  tempFilePath: tempPath,
                  success: resolve,
                  fail: reject
                });
              });
              permanentPaths.push(saved.savedFilePath);
            } catch (err) {
              console.error('保存文件失败:', err);
              // 如果保存失败，仍使用临时路径（降级方案）
              permanentPaths.push(tempPath);
            }
          }
          
          // 添加到衣橱（本地）
          const cat = that.data.categories[that.data.activeCatIndex];
          const dict = Object.assign({}, that.data.itemsByCat);
          const arr = (dict[cat] || []).concat(permanentPaths).slice(0, 60);
          dict[cat] = arr;

          // 上传到服务端，生成可供 3D 运行时访问的纹理 URL
          wx.showLoading({ title: '上传纹理中...' });
          const uploadedUrls = await that.uploadWardrobeImages(permanentPaths, cat);
          const remoteDict = Object.assign({}, that.data.remoteByCat || {});
          const remoteArr = (remoteDict[cat] || []).concat(uploadedUrls).slice(0, 60);
          remoteDict[cat] = remoteArr;
          
          that.setData({ itemsByCat: dict, remoteByCat: remoteDict }, () => {
            that.saveToStorage();
            that.saveRemoteToStorage();
            that.refreshCurrentItems();
          });
          
          wx.hideLoading();
          const uploadedCount = uploadedUrls.filter((u) => !!u).length;
          let msg = uploadedCount > 0
            ? `已添加${permanentPaths.length}张，纹理${uploadedCount}张`
            : `已添加${permanentPaths.length}张`;
          if (this._uploadBaseUrlMissing) {
            msg = `已添加${permanentPaths.length}张，纹理待同步（请先配置服务端地址）`;
          }
          wx.showToast({ title: msg, icon: 'none' });
        } catch (err) {
          wx.hideLoading();
          wx.showToast({ title: '保存失败', icon: 'none' });
          console.error('保存衣物照片失败:', err);
        }
      },
      fail() {
        wx.hideLoading();
      },
      complete() {
        that._isChoosingImages = false;
      }
    });
  },

  deleteItem(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const cat = this.data.categories[this.data.activeCatIndex];
    const dict = Object.assign({}, this.data.itemsByCat);
    const remoteDict = Object.assign({}, this.data.remoteByCat || {});
    const arr = (dict[cat] || []).slice();
    const remoteArr = (remoteDict[cat] || []).slice();
    if (idx >= 0 && idx < arr.length) {
      const removedPath = arr[idx];
      arr.splice(idx, 1);
      if (idx >= 0 && idx < remoteArr.length) {
        remoteArr.splice(idx, 1);
      }
      dict[cat] = arr;
      remoteDict[cat] = remoteArr;
      this.setData({ itemsByCat: dict, remoteByCat: remoteDict }, () => {
        this.saveToStorage();
        this.saveRemoteToStorage();
        this.refreshCurrentItems();
        this.cleanupFile(removedPath, dict);
      });
    }
  },

  isFileStillUsed(filePath, dict) {
    if (!filePath) return false;
    const data = dict || this.data.itemsByCat || {};
    return this.data.categories.some((cat) => {
      const arr = data[cat] || [];
      return Array.isArray(arr) && arr.includes(filePath);
    });
  },

  cleanupFile(filePath, dictAfterDelete) {
    if (!filePath || typeof filePath !== 'string') return;
    if (this.isFileStillUsed(filePath, dictAfterDelete)) return;
    // 仅尝试清理本地文件，失败时静默忽略
    if (!(filePath.startsWith('wxfile://') || filePath.startsWith('/'))) return;
    try {
      const fs = wx.getFileSystemManager && wx.getFileSystemManager();
      if (!fs || !fs.unlink) return;
      fs.unlink({
        filePath: filePath,
        fail: () => {}
      });
    } catch {}
  },

});
