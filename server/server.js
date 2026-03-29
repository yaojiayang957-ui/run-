// server/server.js - 游戏服务器（Node.js + WebSocket + JSON存档）
//
// 安装依赖：npm install
// 本地运行：node server.js
// 上线：把整个 server/ 目录传到云服务器，node server.js 启动

const http    = require('http');
const WebSocket = require('ws');
const fetch   = require('node-fetch');
const crypto  = require('crypto');
const fs      = require('fs');
const path    = require('path');

// ===== 静态文件 MIME 类型 =====
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.json': 'application/json',
  '.ico':  'image/x-icon',
};
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(__dirname, process.env.NODE_ENV === 'production' ? 'public' : '..');

// ===== 配置 =====
const PORT       = 3000;
const APP_ID     = 'your_appid';     // 微信小游戏 AppID（上线前填入）
const APP_SECRET = 'your_secret';    // 微信小游戏 AppSecret（上线前填入）
const DEV_MODE   = true;             // true=本地调试跳过微信验证，上线改 false
const DB_FILE    = 'players.json';   // 玩家数据文件

// ===== JSON 存档（替代 SQLite，零依赖） =====
// 格式：{ [openid]: { token, coins, inventory, wins, games } }
let players = {};
if (fs.existsSync(DB_FILE)) {
  try { players = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
}

function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(players, null, 2));
}

function getByToken(token) {
  return Object.values(players).find(p => p.token === token) || null;
}

function upsert(openid, token) {
  if (!players[openid]) {
    players[openid] = { token, coins: 0, inventory: [], wins: 0, games: 0, ownedChars: { default: true }, selectedChar: 'default' };
  } else {
    players[openid].token = token;
  }
  saveDB();
}

function playerPayload(player) {
  return {
    coins:        player.coins,
    inventory:    player.inventory,
    ownedChars:   player.ownedChars   || { default: true },
    selectedChar: player.selectedChar || 'default',
  };
}

// ===== HTTP 服务器（登录 + 存档同步） =====
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  res.setHeader('Content-Type', 'application/json');

  // POST /login — 用 wx.login code 换 openid，返回 token + 云端存档
  if (req.method === 'POST' && req.url === '/login') {
    const body = await readBody(req);
    const { code } = JSON.parse(body);

    let openid;
    if (DEV_MODE) {
      // 调试模式：用 code 直接当 openid（两个开发者工具窗口会产生不同 code）
      openid = 'dev_' + (code || 'unknown');
    } else {
      const wxRes = await fetch(
        `https://api.weixin.qq.com/sns/jscode2session` +
        `?appid=${APP_ID}&secret=${APP_SECRET}&js_code=${code}&grant_type=authorization_code`
      ).then(r => r.json());
      if (wxRes.errcode) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: wxRes.errmsg }));
        return;
      }
      openid = wxRes.openid;
    }

    const token = crypto.randomBytes(16).toString('hex');
    upsert(openid, token);
    const player = players[openid];

    console.log(`[登录] openid=${openid.slice(0, 16)}  coins=${player.coins}`);
    res.end(JSON.stringify({ token, ...playerPayload(player) }));
    return;
  }

  // POST /sync — 同步金币、道具库存、角色数据
  if (req.method === 'POST' && req.url === '/sync') {
    const body = await readBody(req);
    const { token, coins, inventory, ownedChars, selectedChar } = JSON.parse(body);
    const player = getByToken(token);
    if (!player) { res.writeHead(401); res.end('{}'); return; }
    if (coins        !== undefined) player.coins        = coins;
    if (inventory    !== undefined) player.inventory    = inventory;
    if (ownedChars   !== undefined) player.ownedChars   = ownedChars;
    if (selectedChar !== undefined) player.selectedChar = selectedChar;
    saveDB();
    res.end('{"ok":true}');
    return;
  }

  // POST /login-phone — 旧版无密码登录（保留兼容）
  if (req.method === 'POST' && req.url === '/login-phone') {
    const body = await readBody(req);
    const { phone } = JSON.parse(body);
    if (!phone || !/^\d{6,15}$/.test(String(phone))) {
      res.writeHead(400); res.end(JSON.stringify({ error: 'invalid_phone' })); return;
    }
    const openid = 'phone_' + phone;
    const token  = crypto.randomBytes(16).toString('hex');
    upsert(openid, token);
    const player = players[openid];
    console.log(`[手机登录(旧)] phone=****${String(phone).slice(-4)}  coins=${player.coins}`);
    res.end(JSON.stringify({ token, ...playerPayload(player) }));
    return;
  }

  // POST /register-password — 注册（手机号 + 6位数字密码）
  if (req.method === 'POST' && req.url === '/register-password') {
    const body = await readBody(req);
    const { phone, password } = JSON.parse(body);
    if (!phone || !/^\d{6,15}$/.test(String(phone))) {
      res.writeHead(400); res.end(JSON.stringify({ error: 'invalid_phone' })); return;
    }
    if (!password || !/^\d{6}$/.test(String(password))) {
      res.writeHead(400); res.end(JSON.stringify({ error: 'invalid_password' })); return;
    }
    const openid = 'phone_' + phone;
    if (players[openid] && players[openid].passwordHash) {
      res.writeHead(409); res.end(JSON.stringify({ error: 'phone_taken' })); return;
    }
    const hash  = crypto.createHash('sha256').update(String(password)).digest('hex');
    const token = crypto.randomBytes(16).toString('hex');
    if (!players[openid]) {
      players[openid] = { token, coins: 0, inventory: [], wins: 0, games: 0 };
    } else {
      players[openid].token = token;
    }
    players[openid].passwordHash = hash;
    saveDB();
    console.log(`[注册] phone=****${String(phone).slice(-4)}`);
    res.end(JSON.stringify({ token, ...playerPayload(players[openid]) }));
    return;
  }

  // POST /login-password — 手机号+密码登录
  if (req.method === 'POST' && req.url === '/login-password') {
    const body = await readBody(req);
    const { phone, password } = JSON.parse(body);
    if (!phone || !password) { res.writeHead(400); res.end(JSON.stringify({ error: 'missing_fields' })); return; }
    const openid = 'phone_' + phone;
    const player = players[openid];
    if (!player) { res.writeHead(401); res.end(JSON.stringify({ error: 'not_found' })); return; }
    const hash = crypto.createHash('sha256').update(String(password)).digest('hex');
    if (player.passwordHash && player.passwordHash !== hash) {
      res.writeHead(401); res.end(JSON.stringify({ error: 'wrong_password' })); return;
    }
    // 旧账号无密码：设置密码
    if (!player.passwordHash) player.passwordHash = hash;
    const token = crypto.randomBytes(16).toString('hex');
    player.token = token;
    saveDB();
    console.log(`[登录] phone=****${String(phone).slice(-4)}  coins=${player.coins}`);
    res.end(JSON.stringify({ token, ...playerPayload(player) }));
    return;
  }

  // POST /me — 用 token 获取玩家数据（静默刷新存档用）
  if (req.method === 'POST' && req.url === '/me') {
    const body = await readBody(req);
    const { token } = JSON.parse(body);
    const player = getByToken(token);
    if (!player) { res.writeHead(401); res.end('{}'); return; }
    res.end(JSON.stringify(playerPayload(player)));
    return;
  }

  // ===== 静态文件服务 =====
  let filePath = req.url.split('?')[0]; // 去掉 query string
  if (filePath === '/') filePath = '/index.html';
  const absPath = path.join(PUBLIC_DIR, filePath);
  // 防止路径穿越
  if (!absPath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('{}'); return; }
  fs.readFile(absPath, (err, data) => {
    if (err) { res.writeHead(404); res.end('{}'); return; }
    const ext = path.extname(absPath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', chunk => (data += chunk));
    req.on('end', () => resolve(data || '{}'));
  });
}

// ===== WebSocket（匹配 + 消息转发） =====
const wss = new WebSocket.Server({ server });
const waitingQueues = {};
const rooms = {};
const pendingRooms = {}; // code → ws（等待第二个玩家的私人房间）
let roomIdCounter = 1;

function generateCode() {
  let code;
  do { code = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (pendingRooms[code]);
  return code;
}

wss.on('connection', (ws) => {
  ws.playerId    = null;
  ws.roomId      = null;
  ws.token       = null;
  ws.characterId = 'default';

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch (e) { return; }
    switch (msg.type) {
      case 'match':       handleMatch(ws, msg);      break;
      case 'create_room': handleCreateRoom(ws, msg); break;
      case 'join_room':   handleJoinRoom(ws, msg);   break;
      case 'move':        handleMove(ws, msg);        break;
      case 'death':  handleDeath(ws, msg);  break;
      case 'bomb':   handleBomb(ws, msg);   break;
      case 'rocket_kill': handleRocketKill(ws, msg);  break;
      case 'pickup':   handlePickup(ws, msg);  break;
      case 'win':      handleWin(ws, msg);     break;
      case 'use_item':    handleUseItem(ws, msg);    break;
      case 'rocket_dash': handleRocketDash(ws, msg); break;
    }
  });

  ws.on('close', () => handleDisconnect(ws));
});

function handleMatch(ws, msg) {
  ws.token       = msg.token       || null;
  ws.characterId = msg.characterId || 'default';
  const n = msg.numPlayers || 2;
  if (!waitingQueues[n]) waitingQueues[n] = [];
  waitingQueues[n].push(ws);
  send(ws, { type: 'matched', status: 'waiting' });
  console.log(`[匹配] 等待${n}人局: ${waitingQueues[n].length}/${n}`);
  if (waitingQueues[n].length >= n) {
    createRoom(waitingQueues[n].splice(0, n), n);
  }
}

function createRoom(playerWs, numPlayers) {
  const roomId  = `room_${roomIdCounter++}`;
  const mapSeed = Date.now();
  rooms[roomId] = { players: playerWs, mapSeed, numPlayers, ended: false };
  console.log(`[房间] 创建 ${roomId}，${numPlayers}人`);
  const characters = playerWs.map((ws, index) => ({ playerId: index, characterId: ws.characterId || 'default' }));
  playerWs.forEach((ws, index) => {
    ws.playerId = index;
    ws.roomId   = roomId;
    send(ws, { type: 'game_start', playerId: index, mapSeed, numPlayers, roomId, characters });
  });
}

function handleMove(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { ...msg, type: 'player_move', playerId: ws.playerId });
    }
  });
}

// 死亡消息：只转发给对手，触发复活动画；不再据此判断胜负
function handleDeath(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { ...msg, type: 'player_death', playerId: ws.playerId });
    }
  });
}

// 炸弹放置：转发给对手
function handleBomb(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { ...msg, type: 'player_bomb', playerId: ws.playerId });
    }
  });
}

// 火箭必杀：转发给对手，对手在本地执行死亡
function handleRocketKill(ws, _msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { type: 'player_rocket_kill', playerId: ws.playerId });
    }
  });
}

// 火箭冲刺：转发给对手，对手生成残影动画
function handleRocketDash(ws, _msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { type: 'player_rocket_dash', playerId: ws.playerId });
    }
  });
}

// 道具使用：转发给对手（冰冻等效果）
function handleUseItem(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { type: 'item_used', item: msg.item, byPlayerId: ws.playerId });
    }
  });
}

// 道具/金币拾取：转发给对手，对手将该行标记为已拾取
function handlePickup(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room) return;
  room.players.forEach((other) => {
    if (other !== ws && other.readyState === WebSocket.OPEN) {
      send(other, { type: 'pickup', kind: msg.kind, row: msg.row });
    }
  });
}

// 胜利消息：更新战绩，结束房间
function handleWin(ws, msg) {
  const room = rooms[ws.roomId];
  if (!room || room.ended) return;
  room.ended = true;
  const winnerId = msg.winnerId;
  console.log(`[房间] ${ws.roomId} 胜利: playerId=${winnerId}`);
  room.players.forEach((p) => {
    if (p.token) {
      const pl = getByToken(p.token);
      if (pl) {
        if (p.playerId === winnerId) pl.wins++;
        pl.games++;
      }
    }
  });
  saveDB();
  // 广播 game_over 给所有玩家，确保双端同步结束
  room.players.forEach((p) => {
    if (p.readyState === WebSocket.OPEN) {
      send(p, { type: 'game_over', winnerId });
    }
  });
  setTimeout(() => { delete rooms[ws.roomId]; }, 5000);
}

function handleCreateRoom(ws, msg) {
  ws.token       = msg.token       || null;
  ws.characterId = msg.characterId || 'default';
  const code = generateCode();
  pendingRooms[code] = ws;
  ws.pendingCode = code;
  send(ws, { type: 'room_created', code });
  console.log(`[私人房间] 创建 code=${code}`);
}

function handleJoinRoom(ws, msg) {
  ws.token       = msg.token       || null;
  ws.characterId = msg.characterId || 'default';
  const code = (msg.code || '').toUpperCase();
  const creator = pendingRooms[code];
  if (!creator || creator.readyState !== WebSocket.OPEN) {
    send(ws, { type: 'room_error', error: 'not_found' });
    return;
  }
  delete pendingRooms[code];
  delete creator.pendingCode;
  createRoom([creator, ws], 2);
}

function handleDisconnect(ws) {
  // 清理私人房间等待
  if (ws.pendingCode && pendingRooms[ws.pendingCode] === ws) {
    delete pendingRooms[ws.pendingCode];
  }
  for (const n in waitingQueues) {
    const idx = waitingQueues[n].indexOf(ws);
    if (idx !== -1) waitingQueues[n].splice(idx, 1);
  }
  const room = ws.roomId && rooms[ws.roomId];
  if (room && !room.ended) {
    room.ended = true;
    // 对手断线，另一方赢
    room.players.forEach((other) => {
      if (other !== ws && other.readyState === WebSocket.OPEN) {
        send(other, { type: 'game_over', winnerId: other.playerId });
      }
    });
    setTimeout(() => { delete rooms[ws.roomId]; }, 5000);
  }
}

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

server.listen(PORT, () => {
  console.log(`游戏服务器运行在 http://localhost:${PORT}  (DEV_MODE=${DEV_MODE})`);
});
