// js/game-core.js - 游戏核心引擎

import { LaneGenerator } from './lane-generator.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { Renderer } from './renderer.js';
import { TouchController } from './touch-controller.js';
import { NetworkManager } from './network.js';
import { AudioManager } from './audio.js';
import { AuthManager } from './auth.js';
import { charImages, loadCharImages } from './char-images.js';

const STATE = {
  LOGIN: 'login',
  HOME: 'home',
  RULES: 'rules',
  MENU: 'menu',
  SHOP: 'shop',
  CHARACTER: 'character',
  MATCHING: 'matching',
  INVITE: 'invite',
  ROOM_CREATED: 'room_created',
  PLAYING: 'playing',
  GAMEOVER: 'gameover',
};

// 角色列表（技能在后续版本实现，当前仅数据/UI层）
const CHARACTERS = [
  { id: 'default', name: '默认',   desc: '标准角色；无特殊技能',                          cost: 0 },
  { id: 'frog',    name: '蛙王',   desc: '向前跳幅度为2格；最多死亡5次',                   cost: 150 },
  { id: 'ice',     name: '冰女王', desc: '每10秒自动获得冰冻道具；免疫对手冰冻',           cost: 150 },
  { id: 'sun',     name: '太阳神', desc: '月亮绕太阳轨道运行；碰触对手即死',               cost: 150 },
  { id: 'shield',  name: '盾将',   desc: '每5秒自动获得护盾；格挡1次伤害（不防落水）',     cost: 150 },
  { id: 'rocket',  name: 'Rocket', desc: '开发者限定；火箭必杀+无限冲刺（无冷却）',        cost: 0, codeOnly: true },
];
const CHAR_ANIM_DUR = 280; // 切卡动画时长(ms)

// 道具栏布局常量（与 renderer.js 保持一致）
const ITEM_BAR_X  = 4;
const ITEM_BAR_W  = 44;
const ITEM_SLOT_H = 44;
const P1_SLOT0_Y  = 56;
const P1_SLOT1_Y    = 56 + 44 + 6;   // 106
const P2_SLOT0_Y    = 106 + 44 + 14; // 164  ← label
const P2_SLOT1_Y    = 178 + 44 + 6;  // 228

export class Game {
  constructor(canvas, ctx, screenWidth, screenHeight) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.sw = screenWidth;
    this.sh = screenHeight;

    this._loginLoading = false;
    this.gameTime = 0;
    this.myPlayerId = 0;
    this.numPlayers = 2;
    this.inputMode = 'touch'; // 'touch' | 'keyboard'

    // 核心模块（auth 必须先初始化，后面 _loadStorage / state 要用）
    this.auth = new AuthManager();
    this.laneGen = new LaneGenerator(screenWidth);
    this.camera = new Camera(screenWidth, screenHeight);
    this.renderer = new Renderer(ctx, screenWidth, screenHeight);
    this.touch = new TouchController(screenWidth, screenHeight);
    this.network = new NetworkManager();
    this.audio = new AudioManager();

    // 持久化数据
    this.coins = 0;
    this.inventory = []; // 带入下一局的道具（最多4个）
    this.selectedChar = 'default';
    this.ownedChars   = { default: true };
    // 角色选择界面 carousel 动画状态
    this._charAnim = { viewIdx: 0, animFrom: 0, animStart: 0, dur: CHAR_ANIM_DUR };
    this._loadStorage();
    // 若已登录过则直接进主页，否则显示登录界面
    this.state = this.auth.getSavedLoginMode() ? STATE.HOME : STATE.LOGIN;

    // 游戏对象
    this.players = [];
    this.lanes = [];
    this.eliminatedOrder = [];

    // 网络回调
    this.network.onGameStart = (data) => this._onGameStart(data);
    this.network.onPlayerMove = (data) => this._onRemotePlayerMove(data);
    this.network.onPlayerDeath = (data) => this._onRemotePlayerDeath(data);
    this.network.onPlayerBomb   = (data) => this._onRemotePlayerBomb(data);
    this.network.onPlayerRocketKill = (data) => {
      const shooter = this.players[data.playerId];
      if (!shooter) return;
      for (const target of this.players) {
        if (target.id !== data.playerId && target.alive) {
          this.rocketProjectiles.push({ x: shooter.x, y: shooter.y, targetId: target.id, ownerId: data.playerId });
        }
      }
    };
    this.network.onPickup      = (data) => this._onRemotePickup(data);
    this.network.onRoomCreated = (data) => { this.roomCode = data.code; this.state = STATE.ROOM_CREATED; };
    this.network.onRoomError   = ()     => { this.state = STATE.INVITE; this._promptCooldown = Date.now() + 800; };
    this.network.onDisconnect  = ()     => {
      if (this.state === STATE.ROOM_CREATED) {
        this.roomCode = null;
        this.state = STATE.INVITE;
      }
    };
    this.network.onGameOver    = (data) => this._onGameOver(data);
    this.network.onItemUsed    = (data) => {
      if (data.item === 'ice') this._freezeOpponents(data.byPlayerId);
    };
    this.network.onPlayerRocketDash = (data) => {
      const p = this.players[data.playerId];
      if (p && p.rocketDashSteps === 0) { p.rocketDashSteps = 8; p.rocketDashTimer = 0; }
    };

    this.roomCode = null;

    this.mapSeed = Date.now();

    // 触摸辅助状态
    this._touchOnItemBar = false;
    this._itemBarTouchY = 0;
    this._touchOnBomb = false;
    this._touchOnSkillBtn = false; // 技能按钮（火箭），防止穿透触发滑动

    // 登录表单状态
    this._loginSubState = 'main'; // 'main' | 'login' | 'register'
    this._formData = { phone: '', password: '', confirm: '' };
    this._formFocused = 0; // 0=手机号  1=密码  2=确认密码
    this._formError = '';
  }

  // ========== 初始化（预加载图片 + 用 token 静默刷新存档） ==========
  async init() {
    await loadCharImages();
    this.renderer.charImages = charImages;

    // 老用户：用已保存的 token 拉取云端金币（无需密码）
    const mode  = this.auth.getSavedLoginMode();
    const token = this.auth.getStoredToken();
    if (mode === 'phone' && token) {
      this.auth.token = token;
      const data = await this.auth.fetchPlayerData();
      if (data) {
        this.coins        = data.coins;
        this.inventory    = data.inventory;
        this.ownedChars   = data.ownedChars;
        this.selectedChar = data.selectedChar;
        const idx = CHARACTERS.findIndex(c => c.id === this.selectedChar);
        this._charAnim.viewIdx = idx >= 0 ? idx : 0;
      }
    }
  }

  // ========== 存档 ==========
  _loadStorage() {
    try {
      this.coins        = wx.getStorageSync('coins')       || 0;
      this.inventory    = wx.getStorageSync('inventory')   || [];
      this.selectedChar = wx.getStorageSync('selectedChar')|| 'default';
      this.ownedChars   = wx.getStorageSync('ownedChars')  || { default: true };
    } catch (e) {
      this.coins = 0; this.inventory = [];
      this.selectedChar = 'default'; this.ownedChars = { default: true };
    }
    // 同步 carousel 视图到当前选中角色
    const idx = CHARACTERS.findIndex(c => c.id === this.selectedChar);
    this._charAnim.viewIdx = idx >= 0 ? idx : 0;
  }

  _saveStorage() {
    try {
      wx.setStorageSync('coins',        this.coins);
      wx.setStorageSync('inventory',    this.inventory);
      wx.setStorageSync('selectedChar', this.selectedChar);
      wx.setStorageSync('ownedChars',   this.ownedChars);
    } catch (e) {}
    this.auth.sync(this.coins, this.inventory, this.ownedChars, this.selectedChar);
  }

  // ========== 开始游戏 ==========
  startMatching(numPlayers) {
    this.numPlayers = numPlayers;
    this.state = STATE.MATCHING;
    this.network.token = this.auth.getToken();
    this.network.startMatch(numPlayers, this.selectedChar);
  }

  startLocal(numPlayers) {
    this.numPlayers = numPlayers;
    this.myPlayerId = 0;
    this._initGame();
  }

  async createOnlineRoom() {
    this.numPlayers = 2;
    this.state = STATE.MATCHING;
    this.network.token = this.auth.getToken();
    if (!this.network.connected) {
      try { await this.network.connect(); } catch (e) { this.state = STATE.MENU; return; }
    }
    this.network.sendCreateRoom(this.selectedChar);
  }

  async joinOnlineRoom(code) {
    this.numPlayers = 2;
    this.state = STATE.MATCHING;
    this.network.token = this.auth.getToken();
    if (!this.network.connected) {
      try { await this.network.connect(); } catch (e) { this.state = STATE.MENU; return; }
    }
    this.network.sendJoinRoom(code, this.selectedChar);
  }

  _initGame() {
    this.gameTime = 0;
    this.eliminatedOrder = [];
    this.bombs = [];
    this.rocketProjectiles = []; // 火箭必杀抛射物

    this.laneGen.setSeed(this.mapSeed);
    this.lanes = [];
    for (let i = 0; i < 60; i++) {
      this.lanes.push(this.laneGen.generate(i));
    }

    this.players = [];
    const WORLD_W = 720; // 与 lane-generator.js 保持一致
    const startX = WORLD_W / 2;
    for (let i = 0; i < this.numPlayers; i++) {
      const offsetX = (i - (this.numPlayers - 1) / 2) * 40; // 整格偏移，方向同步时无误差
      const p = new Player(i, startX + offsetX, 0);
      // 本地玩家带入库存道具（最多2个）和选定角色
      if (i === this.myPlayerId) {
        if (this.inventory.length > 0) p.items = this.inventory.slice(0, 2);
        p.characterId = this.selectedChar;
      }
      // 角色技能计时器
      p._iceTimer    = 0;  // 冰女王：距下次自动获得冰冻道具的累计秒数
      p._shieldTimer = 0;  // 盾将：距下次自动获得护盾的累计秒数
      this.players.push(p);
    }

    // 清空已带入游戏的库存
    this.inventory = [];
    this._saveStorage();

    this.camera.reset(WORLD_W / 2, 0);
    this.renderer.myPlayerId = this.myPlayerId;
    this.renderer.isOnline   = this.network.roomId !== null;
    this.state = STATE.PLAYING;
    this.audio.playBGM();
  }

  // ========== 网络回调 ==========
  _onGameStart(data) {
    this.myPlayerId = data.playerId;
    this.mapSeed = data.mapSeed;
    this.numPlayers = data.numPlayers;
    this.network.roomId = data.roomId; // 确保 isOnline 判断正确
    this._initGame();
    // 应用各玩家角色（服务器下发）
    if (data.characters) {
      for (const { playerId, characterId } of data.characters) {
        if (this.players[playerId]) this.players[playerId].characterId = characterId;
      }
    }
  }

  _onRemotePlayerMove(data) {
    const p = this.players[data.playerId];
    if (!p) return;
    if (data.dir) {
      // 方向同步：本地镜像执行，坐标天然一致
      this._movePlayerById(data.playerId, data.dir, true);
    } else {
      // 位置同步（木筏漂移）：col 是相对屏幕中心的格列偏移
      // 若远端玩家已在木筏上，本地模拟与发送方同步驱动，不覆盖 x 避免抖动
      if (!p.onLog) {
        p.x = data.col * 40 + 360;
        p.y = -data.row * 40;
      }
      p.row = data.row;
      if (data.row > p.maxRow) { p.maxRow = data.row; p.score = data.row; }
    }
  }

  _onRemotePlayerDeath(data) {
    const p = this.players[data.playerId];
    if (!p || p.respawning) return;
    // 触发复活动画（与本地 _killPlayer 逻辑对称）
    p.alive = false;
    p.respawning = true;
    p.respawnTimer = 1.0;
    p.deathType = data.deathType;
    p.onLog = null;
    if (data.deathType === 'water') {
      if (data.row !== undefined) { p.row = data.row; p.y = -data.row * 40; }
      if (data.col !== undefined) p.x = data.col * 40 + 360;
      p._pendingImmune = false;
    } else {
      p._pendingImmune = true;
    }
  }

  _onRemotePickup(data) {
    const lane = this.lanes[data.row];
    if (!lane) return;
    if (data.kind === 'item' && lane.pickup) lane.pickup.collected = true;
    if (data.kind === 'coin' && lane.coin)   lane.coin.collected   = true;
  }

  _onRemotePlayerBomb(data) {
    // 在本地客户端重建对手的炸弹，保持爆炸同步
    this.bombs.push({
      x: data.col * 40 + 360,
      row: data.row,
      y: data.y,
      timer: 1.25,
      exploding: false,
      explosionTimer: 0.5,
      ownerId: data.playerId,
    });
  }

  _onGameOver(data) {
    this.state = STATE.GAMEOVER;
    this.winnerId = data.winnerId;
  }

  // ========== 触摸事件 ==========
  onTouchStart(touches) {
    if (!touches || touches.length === 0) return;
    if (this._promptCooldown && Date.now() < this._promptCooldown) return;
    const touch = touches[0];

    if (this.state === STATE.LOGIN)     { this._handleLoginTouch(touch); return; }
    if (this.state === STATE.HOME)      { this._handleHomeTouch(touch); return; }
    if (this.state === STATE.RULES)     { this._handleRulesTouch(touch); return; }
    if (this.state === STATE.MENU)      { this._handleMenuTouch(touch); return; }
    if (this.state === STATE.SHOP)      { this._handleShopTouch(touch); return; }
    if (this.state === STATE.CHARACTER) { this._handleCharacterTouch(touch); return; }
    if (this.state === STATE.GAMEOVER) { this._handleGameOverTouch(); return; }
    if (this.state === STATE.MATCHING) {
      const bx = this.sw / 2, by = this.sh / 2 + 72, bw = 120, bh = 36;
      if (touch.clientX >= bx - bw / 2 && touch.clientX <= bx + bw / 2 &&
          touch.clientY >= by && touch.clientY <= by + bh) {
        this.network.disconnect();
        this.state = STATE.MENU;
      }
      return;
    }
    if (this.state === STATE.INVITE) { this._handleInviteTouch(touch); return; }
    if (this.state === STATE.ROOM_CREATED) {
      const cx = this.sw / 2, cy = this.sh / 2;
      // 取消按钮（_drawButton 小按钮宽140，在 cy+50）
      if (touch.clientX >= cx - 70 && touch.clientX <= cx + 70 &&
          touch.clientY >= cy + 50 && touch.clientY <= cy + 96) {
        this.network.disconnect();
        this.roomCode = null;
        this.state = STATE.INVITE;
      }
      return;
    }

    if (this.state === STATE.PLAYING) {
      // 左下角退出按钮
      const eb = this.renderer._exitBtn;
      if (eb && touch.clientX >= eb.x && touch.clientX <= eb.x + eb.w &&
                touch.clientY >= eb.y && touch.clientY <= eb.y + eb.h) {
        this.network.disconnect();
        this.state = STATE.HOME;
        return;
      }
      // 火箭人冲刺按钮
      const rdb = this.renderer._rocketDashBtn;
      if (rdb && touch.clientX >= rdb.x && touch.clientX <= rdb.x + rdb.w &&
                 touch.clientY >= rdb.y && touch.clientY <= rdb.y + rdb.h) {
        this._touchOnSkillBtn = true;
        this.useRocketDash(this.myPlayerId);
        return;
      }
      // 火箭人必杀按钮
      const rkb = this.renderer._rocketKillBtn;
      if (rkb && touch.clientX >= rkb.x && touch.clientX <= rkb.x + rkb.w &&
                 touch.clientY >= rkb.y && touch.clientY <= rkb.y + rkb.h) {
        this._touchOnSkillBtn = true;
        this.useRocketKill(this.myPlayerId);
        return;
      }
      // 右下角炸弹按钮（联机时在右下，本地时也检测右上角按钮区域）
      const bombBtnSize = 64;
      if (touch.clientX >= this.sw - bombBtnSize && touch.clientY >= this.sh - bombBtnSize) {
        this._touchOnBomb = true;
        this.placeBomb(this.myPlayerId);
        return;
      }
      if (touch.clientX < ITEM_BAR_X + ITEM_BAR_W + 6) {
        this._touchOnItemBar = true;
        this._itemBarTouchY = touch.clientY;
      } else {
        this._touchOnItemBar = false;
        this.touch.onTouchStart(touch);
      }
    }
  }

  onTouchMove() {}

  onTouchEnd(touches) {
    if (!touches || touches.length === 0) return;
    if (this.state !== STATE.PLAYING) return;

    const touch = touches[0];
    if (this._touchOnBomb)     { this._touchOnBomb = false; return; }
    if (this._touchOnSkillBtn) { this._touchOnSkillBtn = false; return; }
    if (this._touchOnItemBar) {
      this._handleItemBarTap(this._itemBarTouchY);
      this._touchOnItemBar = false;
      return;
    }
    const direction = this.touch.onTouchEnd(touch);
    if (direction) this._moveMyPlayer(direction);
  }

  _handleItemBarTap(y) {
    if (this.network.roomId !== null) {
      // 联机：道具栏居中，位置与 renderer 保持一致
      const cy = Math.round(this.sh / 2);
      if (y >= cy - 44 && y < cy) { this.useItem(this.myPlayerId, 0); return; }
      if (y >= cy + 4  && y < cy + 48) { this.useItem(this.myPlayerId, 1); }
      return;
    }
    // 本地双人
    if (y >= P1_SLOT0_Y && y < P1_SLOT0_Y + ITEM_SLOT_H) { this.useItem(0, 0); return; }
    if (y >= P1_SLOT1_Y && y < P1_SLOT1_Y + ITEM_SLOT_H) { this.useItem(0, 1); return; }
    if (this.numPlayers > 1) {
      if (y >= P2_SLOT0_Y + 14 && y < P2_SLOT0_Y + 14 + ITEM_SLOT_H) { this.useItem(1, 0); return; }
      if (y >= P2_SLOT1_Y + 14 && y < P2_SLOT1_Y + 14 + ITEM_SLOT_H) { this.useItem(1, 1); }
    }
  }

  // 键盘菜单导航（模拟器调试用）
  // HOME:  1=开始游戏  2=商城
  // MENU:  1=单人无尽  2=双人对战  3=在线匹配  0=返回
  // GAMEOVER: 任意键返回
  onMenuKey(n) {
    if (this.state === STATE.LOGIN) {
      if (n === 1) { this.auth.saveLoginMode('guest'); this.state = STATE.HOME; }
      if (n === 2) this._doPhoneLogin();
      return;
    }
    if (this.state === STATE.HOME) {
      if (n === 1) this.state = STATE.MENU;
      if (n === 2) this.state = STATE.SHOP;
      if (n === 3) this.state = STATE.CHARACTER;
    } else if (this.state === STATE.CHARACTER) {
      if (n === 0) this.state = STATE.HOME;
      if (n === 4) this._charNav(-1);
      if (n === 6) this._charNav(1);
    } else if (this.state === STATE.MENU) {
      if (n === 1) this.startLocal(1);
      if (n === 2) this.state = STATE.INVITE;
      if (n === 3) this.startMatching(2);
      if (n === 0) this.state = STATE.HOME;
    } else if (this.state === STATE.GAMEOVER) {
      this.state = STATE.HOME;
    }
  }

  _handleHomeTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;
    // 左上角切换账号/去登录（始终显示）
    if (x >= 4 && x <= 80 && y >= 4 && y <= 28) {
      this.auth.logout();
      this._loginSubState = 'main';
      this._formData = { phone: '', password: '', confirm: '' };
      this._formError = '';
      this.state = STATE.LOGIN;
      return;
    }
    // 右上角切换手机/电脑模式
    if (x >= this.sw - 52 && x <= this.sw - 4 && y >= 4 && y <= 52) {
      this.inputMode = this.inputMode === 'touch' ? 'keyboard' : 'touch';
      return;
    }
    // 右下角角色按钮（62×62）
    if (x >= this.sw - 66 && y >= this.sh - 66) {
      this.state = STATE.CHARACTER;
      return;
    }
    // 兑换码按钮（cx+60 ~ cx+116, cy-70 ~ cy-50）
    if (x >= cx + 60 && x <= cx + 116 && y >= cy - 70 && y <= cy - 50) {
      this._showPromoInput();
      return;
    }
    if (x > cx - 90 && x < cx + 90) {
      if (y > cy + 20  && y < cy + 66)  this.state = STATE.MENU;
      if (y > cy + 80  && y < cy + 126) this.state = STATE.SHOP;
      if (y > cy + 140 && y < cy + 186) this.state = STATE.RULES;
    }
  }

  _showPromoInput() {
    const apply = (code) => {
      if (!code) return;
      if (code.trim() === '648') {
        this.coins += 300;
        this._saveStorage();
        this._toast = { msg: '+300 金币！', until: Date.now() + 2500 };
      } else {
        this._toast = { msg: '兑换码无效', until: Date.now() + 2500 };
      }
    };
    // WeChat 环境
    try {
      if (typeof wx !== 'undefined' && wx.showModal) {
        wx.showModal({
          title: '兑换金币', content: '', editable: true, placeholderText: '输入兑换码',
          success: (res) => { if (res.confirm) apply(res.content); },
        });
        return;
      }
    } catch (e) {}
    // 浏览器环境：直接用 prompt
    apply(window.prompt('输入兑换码'));
  }

  _handleRulesTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;
    if (x > cx - 70 && x < cx + 70 && y > cy + 190 && y < cy + 226) {
      this.state = STATE.HOME;
    }
  }

  _handleMenuTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;
    if (x > cx - 90 && x < cx + 90) {
      if (y > cy - 10  && y < cy + 36)  this.startLocal(1);
      if (y > cy + 50  && y < cy + 96)  this.state = STATE.INVITE;
      if (y > cy + 110 && y < cy + 156) this.startMatching(2);
      if (y > cy + 170 && y < cy + 216) this.state = STATE.HOME;
    }
  }

  _handleInviteTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;
    if (x > cx - 90 && x < cx + 90) {
      if (y > cy - 10  && y < cy + 36)  this.createOnlineRoom();
      if (y > cy + 50  && y < cy + 96) {
        const code = window.prompt('输入房间码（4位字母）');
        this._promptCooldown = Date.now() + 800;
        if (code && code.trim()) this.joinOnlineRoom(code.trim().toUpperCase());
      }
      if (y > cy + 110 && y < cy + 156) this.state = STATE.MENU;
    }
  }

  _handleShopTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;

    // 购买冰冻（10金币）
    if (x > cx + 10 && x < cx + 120 && y > cy - 70 && y < cy - 30) {
      if (this.coins >= 10 && this.inventory.length < 4) {
        this.coins -= 10;
        this.inventory.push('ice');
        this._saveStorage();
      }
    }
    // 购买超级大跳（15金币）
    if (x > cx + 10 && x < cx + 120 && y > cy + 10 && y < cy + 50) {
      if (this.coins >= 15 && this.inventory.length < 4) {
        this.coins -= 15;
        this.inventory.push('jump');
        this._saveStorage();
      }
    }
    // 返回
    if (x > cx - 60 && x < cx + 60 && y > cy + 120 && y < cy + 160) {
      this.state = STATE.HOME;
    }
  }

  _handleGameOverTouch() {
    this.state = STATE.HOME;
  }

  // ========== 登录触摸 ==========
  _handleLoginTouch(touch) {
    if (this._loginLoading) return;
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2, cy = this.sh / 2;

    if (this._loginSubState === 'main') {
      // 游客模式（重置为本地存档，不继承手机账号数据）
      if (x > cx - 90 && x < cx + 90 && y > cy - 36 && y < cy + 10) {
        this.auth.logout(); // 清除 token / loginMode / phone
        this.auth.saveLoginMode('guest');
        this.coins = 0;
        this.inventory = [];
        this.state = STATE.HOME;
        return;
      }
      // 跳转到登录表单
      if (x > cx - 90 && x < cx + 90 && y > cy + 30 && y < cy + 76) {
        this._loginSubState = 'login';
        this._formError = '';
        this._formFocused = 0;
        // 移动端：直接弹出手机号输入框
        setTimeout(() => this._showMobileInput(0), 100);
        return;
      }
      return;
    }

    // ── 表单状态（login / register）
    const fields = this.renderer._loginFormFields || [];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) {
        this._formFocused = i;
        this._showMobileInput(i);
        return;
      }
    }
    const btns = this.renderer._loginFormBtns || {};
    if (btns.submit && x >= btns.submit.x && x <= btns.submit.x + btns.submit.w &&
        y >= btns.submit.y && y <= btns.submit.y + btns.submit.h) {
      this._doFormSubmit(); return;
    }
    if (btns.toggle && x >= btns.toggle.x && x <= btns.toggle.x + btns.toggle.w &&
        y >= btns.toggle.y && y <= btns.toggle.y + btns.toggle.h) {
      this._loginSubState = this._loginSubState === 'login' ? 'register' : 'login';
      this._formData = { phone: this._formData.phone, password: '', confirm: '' };
      this._formError = '';
      this._formFocused = 1;
      return;
    }
    if (btns.back && x >= btns.back.x && x <= btns.back.x + btns.back.w &&
        y >= btns.back.y && y <= btns.back.y + btns.back.h) {
      this._loginSubState = 'main';
      this._formError = '';
      return;
    }
  }

  // 移动端点击输入框时弹出系统键盘
  _showMobileInput(fieldIndex) {
    const fieldNames = ['phone', 'password', 'confirm'];
    const field = fieldNames[fieldIndex];
    const maxLen = field === 'phone' ? 15 : 6;
    const current = this._formData[field] || '';

    // WeChat 环境：用 wx.showKeyboard（只支持数字键盘）
    try {
      if (typeof wx !== 'undefined' && wx.showKeyboard) {
        wx.showKeyboard({
          defaultValue: current,
          maxLength: maxLen,
          multiple: false,
          confirmHold: false,
          confirmType: fieldIndex === fieldNames.length - 1 ? 'done' : 'next',
        });
        // 监听输入
        wx.offKeyboardInput && wx.offKeyboardInput();
        wx.onKeyboardInput && wx.onKeyboardInput((res) => {
          // 仅保留数字
          this._formData[field] = res.value.replace(/\D/g, '').slice(0, maxLen);
          this._formError = '';
        });
        wx.offKeyboardConfirm && wx.offKeyboardConfirm();
        wx.onKeyboardConfirm && wx.onKeyboardConfirm(() => {
          wx.hideKeyboard && wx.hideKeyboard({});
          // 最后一个字段或密码字段确认后提交
          if (fieldIndex >= (this._loginSubState === 'register' ? 2 : 1)) {
            this._doFormSubmit();
          } else {
            this._formFocused = fieldIndex + 1;
            this._showMobileInput(fieldIndex + 1);
          }
        });
        return;
      }
    } catch (e) { /* 非 WeChat 环境忽略 */ }

    // 浏览器/手机环境：聚焦隐藏 input，触发系统键盘，字符实时回显到画布
    const el = document.getElementById('mobile-input');
    if (!el) return;
    const maxFields = this._loginSubState === 'register' ? 3 : 2;
    el.maxLength = maxLen;
    el.value = current;
    // 清除上一次的监听
    el.oninput  = null;
    el.onblur   = null;
    el.onkeydown = null;
    el.oninput = () => {
      this._formData[field] = el.value.replace(/\D/g, '').slice(0, maxLen);
      el.value = this._formData[field]; // 同步回去防止非数字残留
      this._formError = '';
    };
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === 'Go' || e.key === 'Next') {
        e.preventDefault();
        if (fieldIndex + 1 < maxFields) {
          this._formFocused = fieldIndex + 1;
          this._showMobileInput(fieldIndex + 1);
        } else {
          el.blur();
          this._doFormSubmit();
        }
      }
    };
    el.onblur = () => {
      el.oninput   = null;
      el.onblur    = null;
      el.onkeydown = null;
    };
    el.focus();
  }

  // 键盘字符输入路由（由 game.js 的 onKeyDown 调用，返回 true 表示已处理）
  onKeyDown(key) {
    if (this.state !== STATE.LOGIN || this._loginSubState === 'main') return false;
    const fieldNames = ['phone', 'password', 'confirm'];
    const field = fieldNames[this._formFocused];
    if (!field) return false;

    if (key === 'Backspace') {
      this._formData[field] = this._formData[field].slice(0, -1);
      this._formError = '';
      return true;
    }
    if (key === 'Tab') {
      const max = this._loginSubState === 'register' ? 3 : 2;
      this._formFocused = (this._formFocused + 1) % max;
      return true;
    }
    if (key === 'Enter') { this._doFormSubmit(); return true; }
    if (/^\d$/.test(key)) {
      const maxLen = field === 'phone' ? 15 : 6;
      if (this._formData[field].length < maxLen) {
        this._formData[field] += key;
        this._formError = '';
      }
      return true;
    }
    return false;
  }

  async _doFormSubmit() {
    if (this._loginLoading) return;
    const { phone, password, confirm } = this._formData;
    if (!/^\d{6,15}$/.test(phone)) { this._formError = '请输入6-15位手机号'; return; }
    if (!/^\d{6}$/.test(password))  { this._formError = '密码必须是6位数字'; return; }
    if (this._loginSubState === 'register' && password !== confirm) {
      this._formError = '两次密码不一致'; return;
    }
    this._loginLoading = true;
    const result = this._loginSubState === 'login'
      ? await this.auth.loginWithPassword(phone, password)
      : await this.auth.register(phone, password);
    this._loginLoading = false;
    if (result && result.error) {
      const errMap = {
        not_found:        '账号不存在，请先注册',
        wrong_password:   '密码错误',
        phone_taken:      '该手机号已注册',
        invalid_password: '密码必须是6位数字',
        network_error:    '网络错误，请重试',
      };
      this._formError = errMap[result.error] || '操作失败';
      return;
    }
    if (result && result.coins !== undefined) {
      this.coins        = result.coins;
      this.inventory    = result.inventory;
      this.ownedChars   = result.ownedChars   || { default: true };
      this.selectedChar = result.selectedChar || 'default';
      const idx = CHARACTERS.findIndex(c => c.id === this.selectedChar);
      this._charAnim.viewIdx = idx >= 0 ? idx : 0;
      this._saveStorage();
    }
    this.auth.saveLoginMode('phone');
    this._loginSubState = 'main';
    this.state = STATE.HOME;
  }

  // ========== 角色选择触摸 ==========
  _handleCharacterTouch(touch) {
    const { clientX: x, clientY: y } = touch;
    const cx = this.sw / 2;

    // 返回按钮（底部）
    if (y > this.sh - 56 && y < this.sh - 10) { this.state = STATE.HOME; return; }

    // 操作按钮 —— 边界由 renderer 渲染后写入 _charActionBtn
    const btn = this.renderer._charActionBtn;
    if (btn && x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      const char = CHARACTERS[this._charAnim.viewIdx];
      if (char.codeOnly) {
        this._promptRocketCode();
      } else if (this.ownedChars[char.id]) {
        this.selectedChar = char.id;
        this._saveStorage();
      } else if (this.coins >= char.cost) {
        this.coins -= char.cost;
        this.ownedChars[char.id] = true;
        this.selectedChar = char.id;
        this._saveStorage();
      }
      return;
    }

    // 卡片区域点击：左半 = 上一张，右半 = 下一张
    const nav = this.renderer._charNavArea;
    if (nav && y >= nav.y && y <= nav.y + nav.h) {
      this._charNav(x < cx ? -1 : 1);
    }
  }

  _charNav(dir) {
    const n = CHARACTERS.length;
    this._charAnim.animFrom  = this._charAnim.viewIdx;
    this._charAnim.animStart = Date.now();
    this._charAnim.viewIdx   = ((this._charAnim.viewIdx + dir) % n + n) % n;
  }

  _promptRocketCode() {
    const apply = (code) => {
      if (code && code.trim() === 'jyy_genius0728') {
        this.ownedChars['rocket'] = true;
        this.selectedChar = 'rocket';
        this._charAnim.viewIdx = CHARACTERS.findIndex(c => c.id === 'rocket');
        this._saveStorage();
      }
    };
    try {
      wx.showModal({
        title: '输入解锁代码', editable: true, placeholderText: '代码',
        success: (res) => { if (res.confirm) apply(res.content); },
      });
    } catch (e) {
      const code = typeof prompt !== 'undefined' ? prompt('输入解锁代码:') : null;
      if (code !== null) apply(code);
    }
  }

  // ========== 道具系统 ==========
  useItem(playerId, slotIndex) {
    if (this.state !== STATE.PLAYING) return;
    const p = this.players[playerId];
    if (!p || !p.alive || slotIndex >= p.items.length) return;

    const item = p.items.splice(slotIndex, 1)[0];
    if (item === 'ice') {
      this._freezeOpponents(playerId);
      if (this.network.roomId !== null) this.network.sendItemUse('ice');
    } else if (item === 'jump') {
      this._superJump(playerId);
    } else if (item === 'shield') {
      p.hasShield = true; // 激活护盾，_killPlayer 会消耗它
    }
  }

  // 火箭人冲刺：向前冲8格，动画在 update() 里步进
  useRocketDash(playerId) {
    if (this.state !== STATE.PLAYING) return;
    const p = this.players[playerId];
    if (!p || !p.alive || p.characterId !== 'rocket') return;
    if (p.rocketDashSteps > 0) return; // 冲刺中不能叠加
    p.rocketDashSteps = 8;
    p.rocketDashTimer = 0;
    if (this.network.roomId !== null) this.network.sendRocketDash({ playerId });
  }

  // 火箭必杀：瞬间击杀所有存活对手，冷却15秒
  useRocketKill(playerId) {
    if (this.state !== STATE.PLAYING) return;
    const p = this.players[playerId];
    if (!p || !p.alive || p.characterId !== 'rocket') return;
    if (p.rocketCooldown > 0) return;
    p.rocketCooldown = 15;
    // 生成抛射物飞向所有对手（飞到后再击杀）
    for (const target of this.players) {
      if (target.id !== playerId && target.alive) {
        this.rocketProjectiles.push({
          x: p.x, y: p.y,
          targetId: target.id,
          ownerId: playerId,
        });
      }
    }
    if (this.network.roomId !== null) {
      this.network.sendRocketKill({ playerId });
    }
  }

  _updateRocketProjectiles(dt) {
    const SPEED = 500; // px/s
    for (let i = this.rocketProjectiles.length - 1; i >= 0; i--) {
      const proj = this.rocketProjectiles[i];
      const target = this.players[proj.targetId];
      if (!target || !target.alive) { this.rocketProjectiles.splice(i, 1); continue; }
      const tx = target.x, ty = target.y + 20;
      const dx = tx - proj.x, dy = ty - proj.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 24) {
        this._killPlayer(target, 'rocket');
        this.rocketProjectiles.splice(i, 1);
        continue;
      }
      const step = SPEED * dt;
      proj.x += (dx / dist) * step;
      proj.y += (dy / dist) * step;
    }
  }

  _freezeOpponents(playerId) {
    const until = Date.now() + 2000;
    for (const p of this.players) {
      if (p.id !== playerId && p.alive && p.characterId !== 'ice') {
        p.frozenUntil = until;
      }
    }
  }

  _superJump(playerId) {
    const p = this.players[playerId];
    if (!p || !p.alive) return;

    this._ensureLanes(p.row + 10);

    // 优先找草地，其次找非水路，最后硬跳4格
    let landRow = null;
    for (let offset = 4; offset <= 6 && landRow === null; offset++) {
      const r = p.row + offset;
      if (this.lanes[r] && this.lanes[r].type === 'grass') landRow = r;
    }
    if (landRow === null) {
      for (let offset = 4; offset <= 6 && landRow === null; offset++) {
        const r = p.row + offset;
        if (this.lanes[r] && this.lanes[r].type !== 'water') landRow = r;
      }
    }
    if (landRow === null) landRow = p.row + 4;

    this._ensureLanes(landRow + 25);
    p.row = landRow;
    p.y = -landRow * 40;
    if (landRow > p.maxRow) {
      p.maxRow = landRow;
      p.score = landRow;
    }
    p.squish = 1.5;
    p.onLog = null;
    this.network.sendMove({ playerId, col: Math.round((p.x - 360) / 40), row: p.row });
  }

  // ========== 玩家移动 ==========
  movePlayer(playerId, direction) {
    if (this.state !== STATE.PLAYING) return;
    this._movePlayerById(playerId, direction);
  }

  _moveMyPlayer(direction) {
    this._movePlayerById(this.myPlayerId, direction);
  }

  // isRemote=true 时：跳过本地限速/边界检查/网络发送，直接镜像执行远端操作
  _movePlayerById(playerId, direction, isRemote = false) {
    const p = this.players[playerId];
    if (!p || !p.alive || p.respawning) return;

    const TILE = 40;
    let dx = 0, dy = 0;
    switch (direction) {
      case 'up':    dy = p.characterId === 'frog' ? 2 : 1; break; // 蛙王: 前跳2格
      case 'down':  dy = -1; break;
      case 'left':  dx = -1; break;
      case 'right': dx =  1; break;
    }

    if (!isRemote) {
      if (Date.now() < (p.frozenUntil || 0)) return; // 冰冻中
      if (Date.now() < (p.stunUntil   || 0)) return; // 眩晕中（香蕉皮）
      const now = Date.now();
      const cooldown = p.characterId === 'rocket' ? 0 : 80; // 手机触摸友好冷却
      if (now - p.lastMove < cooldown) return;
      p.lastMove = now;
    }

    const newX   = p.x + dx * TILE;
    const newRow = p.row + dy;
    if (newRow < 0) return;
    // 边界检查只对本地玩家做（远端玩家 sw 不同）
    if (!isRemote && (newX < 0 || newX > 720)) return;

    p.x = newX;
    if (dy !== 0) {
      p.row = newRow;
      p.y = -newRow * TILE;
      if (newRow > p.maxRow) {
        p.maxRow = newRow;
        p.score = newRow;
      }
    }
    p.immuneTimer = 0;
    p.squish = 1;
    p.onLog = null;
    this.audio.playMove();
    this._ensureLanes(newRow + 25);
    // 本地玩家才发网络消息，发送方向而非坐标（设备无关）
    if (!isRemote) {
      this.network.sendMove({ playerId, dir: direction });
    }
  }

  _ensureLanes(maxRow) {
    while (this.lanes.length <= maxRow) {
      this.lanes.push(this.laneGen.generate(this.lanes.length));
    }
  }

  // ========== 道具拾取 ==========
  _checkPickup(p) {
    const lane = this.lanes[p.row];
    if (!lane || lane.type !== 'grass' || !lane.pickup || lane.pickup.collected) return;
    if (p.items.length >= 2) return;
    if (Math.abs(p.x - lane.pickup.x) > 20) return;
    p.items.push(lane.pickup.type);
    lane.pickup.collected = true;
    this.network.sendPickup({ kind: 'item', row: p.row });
  }

  _checkCoinPickup(p) {
    const lane = this.lanes[p.row];
    if (!lane || lane.type !== 'road' || !lane.coin || lane.coin.collected) return;
    if (Math.abs(p.x - lane.coin.x) < 20) {
      lane.coin.collected = true;
      this.coins += 1;
      this._saveStorage();
      this.network.sendPickup({ kind: 'coin', row: p.row });
    }
  }

  _checkBombPickup(p) {
    if (this.numPlayers <= 1) return;
    if (p.hasBomb) return;
    const lane = this.lanes[p.row];
    if (!lane || !lane.bombPickups) return;
    for (const bp of lane.bombPickups) {
      if (Math.abs(p.x - bp.x) < 22) {
        p.hasBomb = true;  // 永久持有，图标不消失
        break;
      }
    }
  }

  placeBomb(playerId) {
    if (this.state !== STATE.PLAYING) return;
    if (this.numPlayers <= 1) return;
    const p = this.players[playerId];
    if (!p || !p.alive || p.respawning || !p.hasBomb || p.bombCooldown) return;
    // 联机模式只允许本地玩家放炸弹
    if (this.network.roomId !== null && playerId !== this.myPlayerId) return;
    p.bombCooldown = true;
    this.bombs.push({
      x: p.x,
      row: p.row,
      y: p.y,
      timer: 1.25,
      exploding: false,
      explosionTimer: 0.5,
      ownerId: playerId,
    });
    // 同步给对手
    this.network.sendBomb({ playerId, col: Math.round((p.x - 360) / 40), row: p.row, y: p.y });
  }

  _updateBombs(dt) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      if (!b.exploding) {
        b.timer -= dt;
        if (b.timer <= 0) {
          b.exploding = true;
          this._explodeBomb(b);
          if (this.players[b.ownerId]) this.players[b.ownerId].bombCooldown = false;
        }
      } else {
        b.explosionTimer -= dt;
        if (b.explosionTimer <= 0) this.bombs.splice(i, 1);
      }
    }
  }

  _explodeBomb(b) {
    const TILE = 40;
    const tiles = [
      { x: b.x,        row: b.row },
      { x: b.x,        row: b.row + 1 },
      { x: b.x,        row: b.row - 1 },
      { x: b.x - TILE, row: b.row },
      { x: b.x + TILE, row: b.row },
    ];
    for (const p of this.players) {
      if (!p.alive || p.respawning || p.immuneTimer > 0) continue;
      // 联机模式下炸弹只对本地玩家生效（每个客户端自己判断自己的死亡）
      if (this.network.roomId !== null && p.id !== this.myPlayerId) continue;
      for (const tile of tiles) {
        if (p.row === tile.row && Math.abs(p.x - tile.x) < 22) {
          const lane = this.lanes[p.row];
          const deathType = (lane && lane.type === 'water') ? 'water' : 'bomb';
          this._killPlayer(p, deathType);
          break;
        }
      }
    }
  }

  // ========== 更新逻辑 ==========
  update(dt) {
    if (this.state !== STATE.PLAYING) return;

    this.gameTime += dt;

    const camRow  = Math.floor(-this.camera.y / 40);
    const rangeEnd = camRow + 25;
    // 只更新玩家附近和摄像机前方的车道，避免随进度增长的 O(n) 开销
    const minPlayerRow = Math.min(...this.players.map(p => p.row));
    const rangeStart = Math.max(0, minPlayerRow - 3);
    for (let r = rangeStart; r < rangeEnd && r < this.lanes.length; r++) {
      this._updateLane(this.lanes[r], dt);
    }

    for (const p of this.players) {
      // 复活计时
      if (p.respawning) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.respawning = false;
          p.alive = true;
          if (p._pendingImmune) {
            p.immuneTimer = 1.0;
            p._pendingImmune = false;
            // 联机模式只有本地玩家才发送位置更新，远端玩家的复活由自己的客户端通知
            if (this.network.roomId === null || p.id === this.myPlayerId) {
              this.network.sendMove({ playerId: p.id, col: Math.round((p.x - 360) / 40), row: p.row });
            }
          }
        }
        continue;
      }
      if (p.immuneTimer > 0) p.immuneTimer -= dt;

      // 冰女王：每10秒自动获得1个冰冻道具（上限2格道具栏）
      if (p.characterId === 'ice') {
        p._iceTimer += dt;
        if (p._iceTimer >= 10) {
          p._iceTimer = 0;
          if (p.items.length < 2) p.items.push('ice');
        }
      }

      // 盾将：每5秒自动激活护盾（hasShield=true，不走道具栏）
      if (p.characterId === 'shield' && !p.hasShield) {
        p._shieldTimer += dt;
        if (p._shieldTimer >= 5) {
          p._shieldTimer = 0;
          p.hasShield = true;
        }
      }

      // 火箭人：必杀冷却 + 冲刺步进动画（每格0.1秒，共8格=0.8秒）
      if (p.characterId === 'rocket') {
        if (p.rocketCooldown > 0) p.rocketCooldown = Math.max(0, p.rocketCooldown - dt);
        if (p.rocketDashSteps > 0) {
          p.rocketDashTimer += dt;
          if (p.rocketDashTimer >= 0.1) {
            p.rocketDashTimer -= 0.1;
            p.rocketDashSteps--;
            // 记录残影
            p.rocketTrail.push({ x: p.x, y: p.y, alpha: 0.55 });
            if (p.rocketTrail.length > 5) p.rocketTrail.shift();
            // 远端玩家只生成残影，位置由 player_move 驱动
            const isRemotePlayer = this.network.roomId !== null && p.id !== this.myPlayerId;
            if (!isRemotePlayer) {
              const targetRow = p.row + 1;
              this._ensureLanes(targetRow + 5);
              p.row = targetRow;
              p.y   = -targetRow * 40;
              if (targetRow > p.maxRow) { p.maxRow = targetRow; p.score = targetRow; }
              p.squish = 0.6;
              if (this.network.roomId !== null) {
                this.network.sendMove({ playerId: p.id, col: Math.round((p.x - 360) / 40), row: p.row });
              }
            }
          }
        } else {
          // 冲刺结束，残影淡出
          for (const t of p.rocketTrail) t.alpha -= dt * 2;
          p.rocketTrail = p.rocketTrail.filter(t => t.alpha > 0);
        }
      }

      if (!p.alive) continue;
      if (p.onLog && this.lanes[p.row]) {
        p.x += this.lanes[p.row].speed * dt * 60;
        if (p.x < -40 || p.x > 760) {
          if (p.rocketDashSteps > 0) p.x = Math.max(0, Math.min(720, p.x)); // 冲刺中无敌
          else if (p.immuneTimer <= 0) this._killPlayer(p, 'water');
          else p.x = Math.max(0, Math.min(720, p.x));
        }
        // 联机：本地玩家在木筏上漂移时，每100ms同步一次位置给对手
        if (p.id === this.myPlayerId && this.network.roomId !== null) {
          p._logSyncTimer = (p._logSyncTimer || 0) + dt;
          if (p._logSyncTimer >= 0.1) {
            p._logSyncTimer = 0;
            this.network.sendMove({ playerId: p.id, col: Math.round((p.x - 360) / 40), row: p.row });
          }
        }
      } else {
        p._logSyncTimer = 0;
      }
      if (p.squish > 0) p.squish -= dt * 6;
      // 联机模式下拾取只对本地玩家生效
      if (this.network.roomId === null || p.id === this.myPlayerId) {
        this._checkPickup(p);
        this._checkCoinPickup(p);
        this._checkBombPickup(p);
      }
    }

    // 本地模式：同一设备负责所有玩家的物理
    // 联机模式：每台设备只检测自己（各自是自己角色的权威）；同时更新所有玩家的 onLog，保证木筏漂移在双端可见
    if (this.network.roomId === null) {
      for (const p of this.players) this._checkCollision(p);
    } else {
      for (const p of this.players) {
        if (p.id !== this.myPlayerId) this._updateOnLog(p); // 远端玩家：只同步木筏状态，不判死亡
      }
      this._checkCollision(this.players[this.myPlayerId]);
    }
    this._updateBombs(dt);
    this._updateRocketProjectiles(dt);
    this._checkSunMoon();
    this._checkWinCondition();
    this.camera.update(this.players, dt);
  }

  _updateLane(lane, dt) {
    const s = dt * 60; // 标准化到 60fps，确保不同帧率设备物理一致
    if (lane.type === 'road') {
      for (const car of lane.objects) {
        car.x += lane.speed * s;
        if (lane.speed > 0 && car.x > 820) car.x = -car.w - 50;
        if (lane.speed < 0 && car.x + car.w < -100) car.x = 770;
      }
    } else if (lane.type === 'water') {
      for (const log of lane.objects) {
        log.x += lane.speed * s;
        if (lane.speed > 0 && log.x > 820) log.x = -log.w - 50;
        if (lane.speed < 0 && log.x + log.w < -100) log.x = 770;
      }
    } else if (lane.type === 'rail') {
      lane.trainTimer += dt * 1000;
      if (!lane.trainActive) {
        if (lane.trainTimer > lane.trainInterval - 1200 && !lane.warning) lane.warning = true;
        if (lane.trainTimer >= lane.trainInterval) {
          lane.trainActive = true;
          lane.trainX = lane.trainDir > 0 ? -lane.trainW - 50 : 770;
          lane.warning = false;
        }
      } else {
        lane.trainX += lane.trainSpeed * lane.trainDir * s;
        if ((lane.trainDir > 0 && lane.trainX > 820) ||
            (lane.trainDir < 0 && lane.trainX + lane.trainW < -100)) {
          lane.trainActive = false;
          lane.trainTimer = 0;
          lane.warning = false;
        }
      }
    }
  }

  // 仅更新远端玩家的 onLog 状态（不判断死亡），保证木筏漂移在本地屏幕上可见
  _updateOnLog(p) {
    if (!p || !p.alive || p.respawning) return;
    const lane = this.lanes[p.row];
    if (!lane || lane.type !== 'water') { p.onLog = null; return; }
    const pw = 16;
    let found = false;
    for (const log of lane.objects) {
      if (p.x + pw > log.x && p.x - pw < log.x + log.w) { p.onLog = log; found = true; break; }
    }
    if (!found) p.onLog = null;
  }

  _checkCollision(p) {
    if (!p || !p.alive) return;
    if (p.rocketDashSteps > 0) return; // 冲刺中无敌
    const immune = p.immuneTimer > 0;
    const lane = this.lanes[p.row];
    if (!lane) return;
    const pw = 16;

    if (lane.type === 'road') {
      if (!immune) {
        for (const car of lane.objects) {
          if (p.x + pw > car.x && p.x - pw < car.x + car.w) { this._killPlayer(p, 'car'); return; }
        }
      }
    } else if (lane.type === 'water') {
      let onLog = false;
      for (const log of lane.objects) {
        if (p.x + pw > log.x && p.x - pw < log.x + log.w) { onLog = true; p.onLog = log; break; }
      }
      // 免疫期间仍需更新 onLog，但不因落水死亡
      if (!onLog) {
        p.onLog = null;
        if (!immune) { this._killPlayer(p, 'water'); return; }
      }
    } else if (lane.type === 'rail' && lane.trainActive) {
      if (!immune) {
        if (p.x + pw > lane.trainX && p.x - pw < lane.trainX + lane.trainW) { this._killPlayer(p, 'train'); return; }
      }
    }
  }

  // 太阳神：月亮碰到存活对手即击杀
  _checkSunMoon() {
    for (const sun of this.players) {
      if (!sun.alive || sun.characterId !== 'sun') continue;
      const orbitR = 32;
      const angle  = this.gameTime * 2.2;
      const mx = sun.x + Math.cos(angle) * orbitR;
      const my = (-sun.row * 40 + 20) + Math.sin(angle) * orbitR; // world-y center
      const msz = 16;
      for (const target of this.players) {
        if (target.id === sun.id || !target.alive || target.immuneTimer > 0) continue;
        const tx = target.x;
        const ty = -target.row * 40 + 20;
        const dx = mx - tx, dy = my - ty;
        if (dx * dx + dy * dy < (msz / 2 + 14) * (msz / 2 + 14)) {
          this._killPlayer(target, 'moon');
        }
      }
    }
  }

  _checkWinCondition() {
    if (this.numPlayers <= 1) return;
    if (this.state === STATE.GAMEOVER) return; // 已结束，不重复触发
    for (const p of this.players) {
      const maxOtherRow = Math.max(...this.players.filter(o => o.id !== p.id).map(o => o.row));
      if (p.row >= maxOtherRow + 20) {
        this.state = STATE.GAMEOVER;
        this.winnerId = p.id;
        this.audio.stopBGM();
        // 联机模式：通知服务器记录战绩
        if (this.network.roomId !== null) {
          this.network.sendWin({ winnerId: p.id });
        }
        return;
      }
    }
  }

  _killPlayer(p, deathType) {
    if (!p.alive || p.respawning) return;

    // 盾将护盾：格挡非落水伤害（落水无法格挡）
    if (p.hasShield && deathType !== 'water') {
      p.hasShield = false;
      p.squish = 1.5; // 视觉反馈
      p.immuneTimer = 0.8; // 短暂无敌，防止同一辆车/爆炸在下一帧再次命中
      return;
    }

    // 蛙王：死亡计数；≥5 次永久淘汰
    if (p.characterId === 'frog') {
      p.deathCount++;
      if (p.deathCount >= 5) {
        p.alive = false;
        p.respawning = false;
        this.audio.playBoom();
        if (this.numPlayers > 1 && this.state !== STATE.GAMEOVER) {
          const winner = this.players.find(o => o.id !== p.id);
          if (winner) {
            this.state = STATE.GAMEOVER;
            this.winnerId = winner.id;
            this.audio.stopBGM();
            if (this.network.roomId !== null) this.network.sendWin({ winnerId: winner.id });
          }
        } else if (this.numPlayers <= 1) {
          this.state = STATE.GAMEOVER;
          this.winnerId = -1;
          this.audio.stopBGM();
        }
        return;
      }
    }

    p.alive = false;
    p.respawning = true;
    p.respawnTimer = 1.0;
    p.deathType = deathType;
    p.onLog = null;
    this.audio.playBoom();

    if (deathType === 'water') {
      // 从死亡行往后找最近的草地行，确保永远不会因落水而前进
      let safeRow = 0;
      for (let r = p.row - 1; r >= 0; r--) {
        if (this.lanes[r] && this.lanes[r].type === 'grass') { safeRow = r; break; }
      }
      p.row = safeRow;
      p.y = -safeRow * 40;
      p.x = 360; // WORLD_W / 2
      p._pendingImmune = false;
    } else {
      // 原地复活，复活后1秒免疫
      p._pendingImmune = true;
    }
    // 发送死亡消息时带上新位置（水死后已移到安全行）
    this.network.sendDeath({ playerId: p.id, deathType, row: p.row, col: Math.round((p.x - 360) / 40) });
  }

  // ========== 渲染 ==========
  draw() {
    this.ctx.clearRect(0, 0, this.sw, this.sh);
    switch (this.state) {
      case STATE.LOGIN:
        this.renderer.drawLogin(
          this._loginLoading, this._loginSubState,
          this._formData, this._formFocused, this._formError);
        break;
      case STATE.HOME:
        this.renderer.drawHome(this.coins, this.inventory, this.inputMode, this.selectedChar, this.auth.getSavedLoginMode());
        break;
      case STATE.CHARACTER:
        this.renderer.drawCharacter(
          CHARACTERS, this.ownedChars, this.selectedChar, this.coins, this._charAnim);
        break;
      case STATE.RULES:
        this.renderer.drawRules(this.inputMode);
        break;
      case STATE.MENU:
        this.renderer.drawMenu();
        break;
      case STATE.SHOP:
        this.renderer.drawShop(this.coins, this.inventory);
        break;
      case STATE.MATCHING:
        this.renderer.drawMatching();
        break;
      case STATE.INVITE:
        this.renderer.drawInvite();
        break;
      case STATE.ROOM_CREATED:
        this.renderer.drawRoomCreated(this.roomCode);
        break;
      case STATE.PLAYING:
        this.renderer.drawGame(this.camera, this.lanes, this.players, this.gameTime, this.bombs, this.numPlayers, this.rocketProjectiles);
        break;
      case STATE.GAMEOVER:
        this.renderer.drawGame(this.camera, this.lanes, this.players, this.gameTime, this.bombs, this.numPlayers, this.rocketProjectiles);
        this.renderer.drawGameOver(this.winnerId, this.players);
        break;
    }
    // Toast 提示（所有界面通用）
    if (this._toast && Date.now() < this._toast.until) {
      const ctx = this.ctx;
      const alpha = Math.min(1, (this._toast.until - Date.now()) / 500);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#000000aa';
      ctx.beginPath();
      ctx.roundRect(this.sw / 2 - 80, this.sh / 2 - 120, 160, 36, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this._toast.msg, this.sw / 2, this.sh / 2 - 102);
      ctx.restore();
    }
  }
}
