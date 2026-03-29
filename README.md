# 火车梦境

一款基于 Canvas 的跨越障碍竞速小游戏，支持本地多人与在线联机对战。
可在浏览器直接运行，也可作为微信小游戏部署。

## 游戏规则

### 目标
在地图上不断向前跳跃，越过汽车、河流、火车等障碍。先到达终点或对手阵亡即获胜。

### 操作方式

| 操作 | 效果 |
|------|------|
| 上滑 / 点击 | 前进一格 |
| 下滑 | 后退一格 |
| 左滑 | 左移一格 |
| 右滑 | 右移一格 |
| 键盘 WASD | P1 移动（PC 调试用） |
| 键盘 方向键 | P2 移动（PC 调试用） |
| 空格 | P1 放炸弹 |
| Enter | P2 放炸弹（本地模式） |
| Q / E | P1 使用道具槽 1 / 2 |
| U / I | P2 使用道具槽 1 / 2 |

### 地形类型

| 地形 | 说明 |
|------|------|
| 草地 | 安全区，可站立，概率刷新道具 |
| 公路 | 汽车横向行驶，被撞即死 |
| 河道 | 站在木排上漂流，落水即死；相邻河道方向相反 |
| 铁轨 | 定期有火车高速通过，有警告提示 |

- 每 7 行出现一个草地安全区
- 第 10 行固定为炸弹道具行
- 难度随行数递增：车速加快、木排缩短、火车加速

### 道具系统

| 道具 | 效果 |
|------|------|
| 冰冻（ice） | 冻结对手移动 |
| 跳跃（jump） | 一次跳跃两格 |
| 炸弹（bomb） | 在当前位置放置炸弹，引爆附近区域 |
| 金币 | 公路上随机出现，收集累计 |

### 角色

每个角色有不同外观，火箭角色无移动冷却（快速移动）。

## 游戏模式

### 本地模式
- **单人**：一个人操作，无限前进挑战
- **2人对战**：两人共用一台设备，分屏操作
- **3人对战**：三人共用，摄像机自动缩放覆盖所有玩家

### 在线联机（1v1）
1. 一方点击「房间邀请」→「创建房间」，屏幕显示 4 位房间码
2. 另一方点击「输入房间码加入」，输入房间码进入同一局
3. 服务器统一分发地图种子，双方地图完全同步
4. 先死亡者判负

## 项目结构

```
├── game.js                  # 入口（微信小游戏）/ 键盘触摸事件绑定
├── index.html               # 浏览器入口
├── wx-polyfill.js           # 将 wx.* API 映射到浏览器 API
├── js/
│   ├── game-core.js         # 游戏主逻辑、状态机、事件分发
│   ├── renderer.js          # 所有 Canvas 绘制
│   ├── lane-generator.js    # 地图生成（种子随机，联机同步）
│   ├── player.js            # 玩家类（移动、碰撞、道具）
│   ├── camera.js            # 摄像机（自动缩放跟踪多玩家）
│   ├── touch-controller.js  # 滑动/点击识别
│   ├── network.js           # WebSocket 联机客户端
│   ├── auth.js              # 登录与云端存档
│   ├── audio.js             # 音效管理（Web Audio API）
│   └── char-images.js       # 角色 SVG 图像加载
├── server/
│   └── server.js            # Node.js 游戏服务器（WebSocket + 静态文件）
└── assets/characters/       # 角色 SVG 图像
```

## 本地运行

```bash
# 启动服务器（同时提供静态文件 + WebSocket）
cd server
npm install
node server.js

# 浏览器访问
http://localhost:3000
```

## 服务器部署

```bash
# 上传文件到服务器
scp -r game.js index.html wx-polyfill.js js/ root@服务器IP:/root/game-server/public/

# 启动
ssh root@服务器IP "cd /root/game-server && pm2 restart server || pm2 start server.js --name server"
```

## 技术栈

- 纯原生 JS + Canvas（无框架依赖）
- ES Modules
- Web Audio API（音效无主线程阻塞）
- WebSocket（联机同步）
- 种子随机数（mulberry32，保证多端地图一致）
- 同时支持微信小游戏环境与普通浏览器（通过 wx-polyfill.js）
