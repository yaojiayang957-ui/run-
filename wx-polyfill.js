// wx-polyfill.js - 浏览器兼容层，让微信小游戏代码直接在浏览器运行
// 无需修改任何游戏代码，加载此文件即可

const _canvas = document.getElementById('game-canvas');
const _wsCb   = { open: null, message: null, close: null, error: null };
let   _ws     = null;
let   _audioCtx = null; // 所有音频实例共享同一个 AudioContext

// 强制 canvas CSS 尺寸与逻辑像素一致，避免 100vh ≠ innerHeight（iOS Safari 地址栏）导致触摸坐标偏移
_canvas.style.width  = window.innerWidth  + 'px';
_canvas.style.height = window.innerHeight + 'px';

window.wx = {

  // ===== 系统信息 =====
  getSystemInfoSync() {
    return {
      windowWidth:  window.innerWidth,
      windowHeight: window.innerHeight,
      pixelRatio:   window.devicePixelRatio || 1,
    };
  },

  // ===== Canvas =====
  createCanvas() { return _canvas; },

  // ===== 触摸 + 鼠标事件（Chrome DevTools 设备模拟也能用）=====
  onTouchStart(cb) {
    _canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      cb({ touches: _touches(e.touches) });
    }, { passive: false });
    _canvas.addEventListener('mousedown', e => cb({ touches: [_mouse(e)] }));
  },

  onTouchMove(cb) {
    _canvas.addEventListener('touchmove', e => {
      e.preventDefault();
      cb({ touches: _touches(e.touches) });
    }, { passive: false });
    _canvas.addEventListener('mousemove', e => {
      if (e.buttons) cb({ touches: [_mouse(e)] });
    });
  },

  onTouchEnd(cb) {
    _canvas.addEventListener('touchend', e =>
      cb({ changedTouches: _touches(e.changedTouches) }));
    _canvas.addEventListener('mouseup', e =>
      cb({ changedTouches: [_mouse(e)] }));
  },

  // ===== 键盘 =====
  onKeyDown(cb) {
    window.addEventListener('keydown', e => cb({ key: e.key, keyCode: e.keyCode }));
  },

  // ===== 本地存档（用 localStorage 替代）=====
  getStorageSync(key) {
    try {
      const v = localStorage.getItem('wg_' + key);
      return v !== null ? JSON.parse(v) : null;
    } catch { return null; }
  },
  setStorageSync(key, value) {
    try { localStorage.setItem('wg_' + key, JSON.stringify(value)); } catch {}
  },
  removeStorageSync(key) {
    try { localStorage.removeItem('wg_' + key); } catch {}
  },

  // ===== 登录（浏览器给一个随机 code，服务器 DEV_MODE 会接受）=====
  login({ success, fail } = {}) {
    // 用 sessionStorage 保持同一次浏览器会话用同一个 openid
    let code = sessionStorage.getItem('wx_dev_code');
    if (!code) {
      code = 'browser_' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem('wx_dev_code', code);
    }
    if (success) success({ code });
  },

  // ===== HTTP 请求（用 fetch 替代 wx.request）=====
  request({ url, method = 'GET', data, success, fail } = {}) {
    fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method !== 'GET' ? JSON.stringify(data) : undefined,
    })
      .then(r => r.json())
      .then(d => success && success({ statusCode: 200, data: d }))
      .catch(e => fail && fail(e));
  },

  // ===== 音频（Web Audio API，非阻塞，适合游戏高频播放）=====
  createInnerAudioContext() {
    let _url = '', _loop = false, _volume = 1;
    let _buffer = null, _source = null, _gain = null;

    const _ctx = () => {
      if (!_audioCtx) {
        try { _audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) { return null; }
      }
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      return _audioCtx;
    };

    const _load = (url) => {
      fetch(url).then(r => r.arrayBuffer())
        .then(ab => _ctx() && _ctx().decodeAudioData(ab))
        .then(buf => { if (buf) _buffer = buf; })
        .catch(() => {});
    };

    return {
      set src(v)    { if (v !== _url) { _url = v; _load(v); } },
      get src()     { return _url; },
      set loop(v)   { _loop = v; },
      get loop()    { return _loop; },
      set volume(v) { _volume = Math.min(1, Math.max(0, v)); if (_gain) _gain.gain.value = _volume; },
      get volume()  { return _volume; },
      play() {
        const ctx = _ctx();
        if (!ctx || !_buffer) return;
        if (_loop && _source) return; // BGM 已在播放，不重启
        if (_source) { try { _source.stop(0); } catch(e) {} }
        _source = ctx.createBufferSource();
        _source.buffer = _buffer;
        _source.loop = _loop;
        _gain = ctx.createGain();
        _gain.gain.value = _volume;
        _source.connect(_gain);
        _gain.connect(ctx.destination);
        _source.start(0);
        if (!_loop) _source.onended = () => { _source = null; };
      },
      stop() {
        if (_source) { try { _source.stop(0); } catch(e) {} _source = null; }
      },
    };
  },

  // ===== WebSocket（在线匹配用，改用原生 WebSocket）=====
  connectSocket({ url, success, fail }) {
    try {
      _ws = new WebSocket(url);
      _ws.onopen    = _wsCb.open;
      _ws.onmessage = _wsCb.message;
      _ws.onclose   = _wsCb.close;
      _ws.onerror   = _wsCb.error;
      if (success) success();
    } catch (e) { if (fail) fail(e); }
    return _ws;
  },
  onSocketOpen   (cb) { _wsCb.open    = cb;                        if (_ws) _ws.onopen    = cb; },
  onSocketMessage(cb) { _wsCb.message = e => cb({ data: e.data }); if (_ws) _ws.onmessage = _wsCb.message; },
  onSocketClose  (cb) { _wsCb.close   = cb;                        if (_ws) _ws.onclose   = cb; },
  onSocketError  (cb) { _wsCb.error   = cb;                        if (_ws) _ws.onerror   = cb; },
  sendSocketMessage({ data }) {
    if (_ws && _ws.readyState === WebSocket.OPEN) _ws.send(data);
  },
  closeSocket() { if (_ws) { _ws.close(); _ws = null; } },
};

// 把 touch 坐标转成 canvas 逻辑像素坐标
function _touches(list) {
  return Array.from(list).map(t => ({
    clientX:    t.clientX,
    clientY:    t.clientY,
    identifier: t.identifier,
  }));
}
function _mouse(e) {
  return { clientX: e.clientX, clientY: e.clientY, identifier: 0 };
}
