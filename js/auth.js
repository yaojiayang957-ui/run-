// js/auth.js - 登录与云端存档管理
//
// 本地调试：SERVER_HTTP = 'http://localhost:3000'（开发者工具关闭域名校验）
// 上线后：改为 'https://你的域名'

const SERVER_HTTP = window.location.hostname === 'localhost'
  ? 'http://localhost:3000'
  : 'http://101.37.67.16:3000';

function _request(url, data) {
  return new Promise((resolve) => {
    try {
      wx.request({
        url, method: 'POST', data,
        success: (r) => resolve(r.statusCode === 200 ? r.data : null),
        fail:    ()  => resolve(null),
      });
    } catch (e) {
      // 浏览器调试 fallback
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(r => r.ok ? r.json() : null)
        .then(resolve)
        .catch(() => resolve(null));
    }
  });
}

export class AuthManager {
  constructor() {
    this.token = null;
  }

  // 手机号+密码登录 — 返回 { coins, inventory } 或 { error }
  async loginWithPassword(phone, password) {
    const data = await _request(`${SERVER_HTTP}/login-password`, { phone, password });
    if (data && data.token) {
      this.token = data.token;
      this._saveToken(data.token);
      this._savePhone(phone);
      return { coins: data.coins || 0, inventory: data.inventory || [] };
    }
    return { error: (data && data.error) || 'network_error' };
  }

  // 注册 — 返回 { coins, inventory } 或 { error }
  async register(phone, password) {
    const data = await _request(`${SERVER_HTTP}/register-password`, { phone, password });
    if (data && data.token) {
      this.token = data.token;
      this._saveToken(data.token);
      this._savePhone(phone);
      return { coins: data.coins || 0, inventory: data.inventory || [] };
    }
    return { error: (data && data.error) || 'network_error' };
  }

  // 用 token 拉取玩家数据（启动时静默刷新，无需密码）
  async fetchPlayerData() {
    if (!this.token) return null;
    const data = await _request(`${SERVER_HTTP}/me`, { token: this.token });
    if (data && data.coins !== undefined) {
      return {
        coins:        data.coins        || 0,
        inventory:    data.inventory    || [],
        ownedChars:   data.ownedChars   || { default: true },
        selectedChar: data.selectedChar || 'default',
      };
    }
    return null;
  }

  // 登出（清除本地存储）
  logout() {
    this.token = null;
    try { wx.removeStorageSync('loginMode'); } catch (e) { localStorage.removeItem('loginMode'); }
    try { wx.removeStorageSync('phone');     } catch (e) { localStorage.removeItem('phone'); }
    try { wx.removeStorageSync('authToken'); } catch (e) { localStorage.removeItem('authToken'); }
  }

  // 旧版无密码登录（兼容保留）
  async loginWithPhone(phone) {
    const data = await _request(`${SERVER_HTTP}/login-phone`, { phone });
    if (data && data.token) {
      this.token = data.token;
      this._saveToken(data.token);
      this._savePhone(phone);
      return { coins: data.coins || 0, inventory: data.inventory || [] };
    }
    return null;
  }

  // 微信登录（保留兼容） — 返回 { coins, inventory } 或 null
  login() {
    return new Promise((resolve) => {
      try {
        wx.login({
          success: async (res) => {
            const data = await _request(`${SERVER_HTTP}/login`, { code: res.code });
            if (data && data.token) {
              this.token = data.token;
              resolve({ coins: data.coins || 0, inventory: data.inventory || [] });
            } else {
              resolve(null);
            }
          },
          fail: () => resolve(null),
        });
      } catch (e) { resolve(null); }
    });
  }

  // 同步金币、道具、角色数据到服务器（fire-and-forget）
  sync(coins, inventory, ownedChars, selectedChar) {
    if (!this.token) return;
    _request(`${SERVER_HTTP}/sync`, { token: this.token, coins, inventory, ownedChars, selectedChar });
  }

  getToken()  { return this.token; }

  getSavedPhone() {
    try { return wx.getStorageSync('phone') || null; } catch (e) { return localStorage.getItem('phone'); }
  }
  _savePhone(phone) {
    try { wx.setStorageSync('phone', phone); } catch (e) { localStorage.setItem('phone', phone); }
  }
  getStoredToken() {
    try { return wx.getStorageSync('authToken') || null; } catch (e) { return localStorage.getItem('authToken'); }
  }
  _saveToken(token) {
    try { wx.setStorageSync('authToken', token); } catch (e) { localStorage.setItem('authToken', token); }
  }

  getSavedLoginMode() {
    try { return wx.getStorageSync('loginMode') || null; } catch (e) { return localStorage.getItem('loginMode'); }
  }
  saveLoginMode(mode) {
    try { wx.setStorageSync('loginMode', mode); } catch (e) { localStorage.setItem('loginMode', mode); }
  }
}
