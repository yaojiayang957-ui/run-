// js/network.js - 联机网络管理器（WebSocket）
//
// 联机架构说明：
// 1. 客户端通过 WebSocket 连接到你的游戏服务器
// 2. 服务器负责：匹配玩家、分发地图种子、转发玩家操作、判定胜负
// 3. 客户端负责：本地渲染、本地碰撞检测、发送自己的操作
//
// 你需要搭建一个 WebSocket 服务器（推荐 Node.js + ws 库）
// 下面的代码是客户端部分，已经写好了通信协议

// ===== 服务器地址 =====
// 本地浏览器调试用 ws://，上线后换成 wss://你的域名
const SERVER_URL = window.location.hostname === 'localhost'
  ? 'ws://localhost:3000'
  : 'ws://101.37.67.16:3000';

export class NetworkManager {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.roomId = null;
    this.token = null;

    // 回调函数（由 game-core.js 设置）
    this.onGameStart = null;   // 游戏开始
    this.onPlayerMove = null;  // 其他玩家移动
    this.onPlayerDeath = null; // 其他玩家死亡（触发复活动画）
    this.onPlayerBomb = null;  // 其他玩家放置炸弹
    this.onPlayerRocketKill = null; // 其他玩家使用火箭必杀
    this.onPickup = null;      // 其他玩家拾取道具/金币
    this.onRoomCreated = null;  // 私人房间已创建（返回 code）
    this.onRoomError = null;    // 加入失败（房间不存在）
    this.onGameOver = null;     // 游戏结束
    this.onDisconnect = null;   // WebSocket 断线
  }

  // ========== 连接服务器 ==========
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = wx.connectSocket({
        url: SERVER_URL,
        success: () => {
          console.log('[NET] 连接中...');
        },
        fail: (err) => {
          console.error('[NET] 连接失败', err);
          reject(err);
        }
      });

      wx.onSocketOpen(() => {
        console.log('[NET] 已连接');
        this.connected = true;
        resolve();
      });

      wx.onSocketMessage((res) => {
        this._onMessage(JSON.parse(res.data));
      });

      wx.onSocketClose(() => {
        console.log('[NET] 连接断开');
        this.connected = false;
        if (this.onDisconnect) this.onDisconnect();
      });

      wx.onSocketError((err) => {
        console.error('[NET] 连接错误', err);
      });
    });
  }

  // ========== 开始匹配 ==========
  async startMatch(numPlayers, characterId) {
    if (!this.connected) {
      try {
        await this.connect();
      } catch (e) {
        console.error('[NET] 无法连接服务器');
        return;
      }
    }

    this._send({
      type: 'match',
      numPlayers,
      token: this.token,
      characterId: characterId || 'default',
    });
  }

  // ========== 发送玩家操作 ==========
  sendMove(data) {
    if (!this.connected) return;
    this._send({
      type: 'move',
      roomId: this.roomId,
      ...data,
    });
  }

  sendDeath(data) {
    if (!this.connected) return;
    this._send({ type: 'death', roomId: this.roomId, ...data });
  }

  // 放置炸弹（位置同步给对手）
  sendBomb(data) {
    if (!this.connected) return;
    this._send({ type: 'bomb', roomId: this.roomId, ...data });
  }

  // 火箭必杀（通知对手）
  sendRocketKill(data) {
    if (!this.connected) return;
    this._send({ type: 'rocket_kill', roomId: this.roomId, ...data });
  }

  // 创建私人房间（服务器返回 code）
  sendCreateRoom(characterId) {
    if (!this.connected) return;
    this._send({ type: 'create_room', token: this.token, characterId: characterId || 'default' });
  }

  // 用 code 加入私人房间
  sendJoinRoom(code, characterId) {
    if (!this.connected) return;
    this._send({ type: 'join_room', code, token: this.token, characterId: characterId || 'default' });
  }

  // 通知对手某行的道具/金币已被拾取
  sendPickup(data) {
    if (!this.connected) return;
    this._send({ type: 'pickup', roomId: this.roomId, ...data });
  }

  // 通知服务器本方赢了（用于战绩统计）
  sendWin(data) {
    if (!this.connected) return;
    this._send({ type: 'win', roomId: this.roomId, ...data });
  }

  // 道具使用（冰冻等）通知对手
  sendItemUse(item) {
    if (!this.connected) return;
    this._send({ type: 'use_item', roomId: this.roomId, item });
  }

  // 火箭冲刺开始，通知对手生成残影
  sendRocketDash(data) {
    if (!this.connected) return;
    this._send({ type: 'rocket_dash', roomId: this.roomId, ...data });
  }

  // ========== 消息处理 ==========
  _onMessage(msg) {
    switch (msg.type) {
      case 'matched':
        console.log('[NET] 匹配成功', msg);
        this.roomId = msg.roomId;
        break;
      case 'game_start':
        if (this.onGameStart) this.onGameStart(msg);
        break;
      case 'player_move':
        if (this.onPlayerMove) this.onPlayerMove(msg);
        break;
      case 'player_death':
        if (this.onPlayerDeath) this.onPlayerDeath(msg);
        break;
      case 'player_bomb':
        if (this.onPlayerBomb) this.onPlayerBomb(msg);
        break;
      case 'player_rocket_kill':
        if (this.onPlayerRocketKill) this.onPlayerRocketKill(msg);
        break;
      case 'pickup':
        if (this.onPickup) this.onPickup(msg);
        break;
      case 'room_created':
        if (this.onRoomCreated) this.onRoomCreated(msg);
        break;
      case 'room_error':
        if (this.onRoomError) this.onRoomError(msg);
        break;
      case 'game_over':
        if (this.onGameOver) this.onGameOver(msg);
        break;
      case 'item_used':
        if (this.onItemUsed) this.onItemUsed(msg);
        break;
      case 'player_rocket_dash':
        if (this.onPlayerRocketDash) this.onPlayerRocketDash(msg);
        break;
      default:
        console.log('[NET] 未知消息类型:', msg.type);
    }
  }

  _send(data) {
    if (this.connected && this.ws) {
      wx.sendSocketMessage({
        data: JSON.stringify(data),
      });
    }
  }

  disconnect() {
    if (this.ws) {
      wx.closeSocket();
      this.ws = null;
      this.connected = false;
    }
  }
}
