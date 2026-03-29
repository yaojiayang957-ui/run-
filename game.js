// game.js - 微信小游戏入口文件
import { Game } from './js/game-core.js';

// 获取系统信息
const systemInfo = wx.getSystemInfoSync();
const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');

// 适配屏幕
const screenWidth = systemInfo.windowWidth;
const screenHeight = systemInfo.windowHeight;
const dpr = Math.min(systemInfo.pixelRatio, 2);
canvas.width = screenWidth * dpr;
canvas.height = screenHeight * dpr;
ctx.scale(dpr, dpr);

// 创建游戏实例，异步登录（不阻塞游戏启动，登录完成后自动更新金币存档）
const game = new Game(canvas, ctx, screenWidth, screenHeight);
globalThis._game = game; // 调试用，控制台可直接调用

// URL 带房间码时自动加入（分享链接功能）
const urlParams = new URLSearchParams(window.location.search);
const joinRoomCode = urlParams.get('room');
game.init().then(() => {
  if (joinRoomCode) game.joinOnlineRoom(joinRoomCode.toUpperCase());
});

// ========== 触摸事件 ==========
wx.onTouchStart((e) => {
  game.onTouchStart(e.touches);
});

wx.onTouchMove((e) => {
  game.onTouchMove(e.touches);
});

wx.onTouchEnd((e) => {
  game.onTouchEnd(e.changedTouches);
});

// ========== 键盘事件（模拟器调试用）==========
// P1: WASD   P2: 方向键
// 注意：需先点击模拟器窗口使其获得焦点，键盘才生效
const KEY_MAP = {
  // key 字符串（优先）
  'w': { id: 0, dir: 'up' },
  's': { id: 0, dir: 'down' },
  'a': { id: 0, dir: 'left' },
  'd': { id: 0, dir: 'right' },
  'W': { id: 0, dir: 'up' },
  'S': { id: 0, dir: 'down' },
  'A': { id: 0, dir: 'left' },
  'D': { id: 0, dir: 'right' },
  'ArrowUp':    { id: 1, dir: 'up' },
  'ArrowDown':  { id: 1, dir: 'down' },
  'ArrowLeft':  { id: 1, dir: 'left' },
  'ArrowRight': { id: 1, dir: 'right' },
  // 道具使用: Q/E → P1，U/I → P2
  'q': { id: 0, item: 0 }, 'Q': { id: 0, item: 0 },
  'e': { id: 0, item: 1 }, 'E': { id: 0, item: 1 },
  'u': { id: 1, item: 0 }, 'U': { id: 1, item: 0 },
  'i': { id: 1, item: 1 }, 'I': { id: 1, item: 1 },
  // keyCode 兜底
  87: { id: 0, dir: 'up' },
  83: { id: 0, dir: 'down' },
  65: { id: 0, dir: 'left' },
  68: { id: 0, dir: 'right' },
  38: { id: 1, dir: 'up' },
  40: { id: 1, dir: 'down' },
  37: { id: 1, dir: 'left' },
  39: { id: 1, dir: 'right' },
};

if (wx.onKeyDown) {
  wx.onKeyDown((e) => {
    // 登录表单优先消费键盘事件
    if (game.onKeyDown(e.key)) return;

    const menuKeys = { '1': 1, '2': 2, '3': 3, '0': 0 };
    if (menuKeys[e.key] !== undefined) { game.onMenuKey(menuKeys[e.key]); return; }

    const isOnline = game.network && game.network.roomId !== null;

    if (e.key === ' ') { game.placeBomb(isOnline ? game.myPlayerId : 0); return; }
    if (e.key === 'Enter' && !isOnline) { game.placeBomb(1); return; }

    const mapped = KEY_MAP[e.key] || KEY_MAP[e.keyCode];
    if (!mapped) return;
    if (mapped.dir) {
      // 联机模式：所有方向键都只控制本地玩家
      game.movePlayer(isOnline ? game.myPlayerId : mapped.id, mapped.dir);
    } else if (mapped.item !== undefined) {
      game.useItem(isOnline ? game.myPlayerId : mapped.id, mapped.item);
    }
  });
}

// ========== 游戏主循环 ==========
let lastTime = Date.now();

function loop() {
  const now = Date.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  game.update(dt);
  game.draw();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
