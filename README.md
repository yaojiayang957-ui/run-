# 🚂 火车梦境 - 微信小游戏开发指南

## 项目结构

```
wx-game-project/
├── game.js                 ← 入口文件（微信小游戏规定）
├── game.json               ← 游戏配置
├── project.config.json     ← 开发者工具配置（记得填你的 AppID）
├── js/
│   ├── game-core.js        ← 游戏主逻辑（状态管理、更新循环）
│   ├── player.js           ← 玩家类
│   ├── lane-generator.js   ← 地图生成器（种子随机，保证联机同步）
│   ├── camera.js           ← 摄像机（自动缩放跟踪多玩家）
│   ├── renderer.js         ← 渲染器（所有绘制逻辑）
│   ├── touch-controller.js ← 触控操作（滑动 + 点击）
│   └── network.js          ← 联机网络（WebSocket 客户端）
├── server/
│   └── server.js           ← 游戏服务器（Node.js，部署到云服务器）
├── audio/                  ← 音效文件（后续添加）
└── images/                 ← 图片资源（后续添加）
```

---

## 第一步：环境搭建

### 1. 安装微信开发者工具
- 下载地址：https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html
- 安装后打开，用微信扫码登录

### 2. 导入项目
1. 打开微信开发者工具
2. 点击「导入项目」
3. 选择 `wx-game-project` 文件夹
4. **把 `project.config.json` 里的 AppID 替换成你自己的**
5. 选择项目类型为「小游戏」
6. 点击导入

### 3. 运行测试
导入后应该能直接在模拟器中看到游戏菜单并开始游玩（本地模式）。

---

## 第二步：本地测试玩法

项目默认是**本地模式**（不需要服务器），2/3个玩家共用一个屏幕：
- 点击菜单中的「2人对战」或「3人对战」
- 上滑/点击屏幕 = 前进
- 左右滑 = 左右移动
- 下滑 = 后退

> 本地模式下所有玩家用同一个手机操作，主要用于测试核心玩法。

---

## 第三步：搭建联机服务器

在线对战需要一个 WebSocket 服务器来转发玩家操作。

### 方案选择

| 方案 | 难度 | 费用 | 推荐度 |
|------|------|------|--------|
| 腾讯云轻量服务器 | 中 | ~50元/月 | ⭐⭐⭐ 推荐 |
| 阿里云 ECS | 中 | ~50元/月 | ⭐⭐⭐ |
| 腾讯云 CloudBase | 低 | 按量付费 | ⭐⭐ 适合入门 |

### 部署步骤（以腾讯云轻量服务器为例）

```bash
# 1. 购买服务器后 SSH 登录
ssh root@你的服务器IP

# 2. 安装 Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | bash -
apt-get install -y nodejs

# 3. 上传 server 文件夹到服务器
# 可以用 scp 命令或者 FTP 工具

# 4. 安装依赖
cd server
npm install ws

# 5. 运行服务器
node server.js
# 输出：🚂 火车梦境 游戏服务器运行在端口 8080

# 6. 用 pm2 保持后台运行
npm install -g pm2
pm2 start server.js --name train-dream
pm2 save
```

### 配置 WSS（微信要求加密连接）

微信小游戏要求 WebSocket 必须使用 `wss://`（加密），你需要：

1. 购买一个域名（便宜的 .xyz 域名几块钱一年）
2. 在腾讯云申请免费 SSL 证书
3. 用 Nginx 做反向代理：

```nginx
server {
    listen 443 ssl;
    server_name game.你的域名.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location /ws {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

4. 在微信公众平台后台，把 `game.你的域名.com` 添加到「socket合法域名」

5. 把 `js/network.js` 中的服务器地址改成：
```javascript
const SERVER_URL = 'wss://game.你的域名.com/ws';
```

---

## 第四步：接入微信社交功能

### 好友排行榜
微信提供「关系链数据」可以展示好友排名，需要用到「开放数据域」：
1. 创建 `open-data-context/` 子目录
2. 在 `game.json` 中配置 `openDataContext`
3. 使用 `wx.setUserCloudStorage()` 存储分数
4. 在开放数据域中渲染排行榜

### 分享邀请对战
```javascript
wx.shareAppMessage({
  title: '来火车梦境和我对战！',
  imageUrl: 'images/share.png',  // 分享卡片图
  query: `roomId=${roomId}`,     // 带上房间号，好友点击直接加入
});
```

---

## 第五步：后续优化方向

### 近期可做
- 添加音效（跳跃、碰撞、火车汽笛、水花）
- 难度递进（越往前速度越快）
- 更丰富的角色外观
- 震动反馈（`wx.vibrateShort()`）

### 中期可做
- 道具系统（护盾、加速、冰冻对手）
- 多种地图主题（雪地、沙漠、城市）
- 每日挑战排行榜

### 远期可做
- 皮肤商城
- 好友系统
- 赛季排名

---

## 操作方式说明

游戏使用滑动 + 点击操作：

| 操作 | 效果 |
|------|------|
| 上滑 / 快速点击 | 前进一格 |
| 下滑 | 后退一格 |
| 左滑 | 左移一格 |
| 右滑 | 右移一格 |

> 快速点击 = 前进，这是最常用的操作，让玩家可以快速连续跳跃。

---

## 常见问题

**Q: 为什么联机时两个玩家看到的地图不一样？**
A: 检查地图种子（mapSeed）是否由服务器统一下发。种子相同，生成的地图就完全一致。

**Q: 联机延迟很高怎么办？**
A: 服务器选择离玩家近的区域（国内推荐华南/华东），并且只传输操作指令而不是完整状态，减少数据量。

**Q: 微信审核需要什么资质？**
A: 小游戏需要软件著作权（软著），如果有内购还需要 ICP 备案。纯免费游戏相对简单。

**Q: 可以用游戏引擎吗？**
A: 可以。如果后续想做更复杂的效果，推荐用 Cocos Creator，它可以一键导出微信小游戏，但当前这个项目用原生 Canvas 完全够用。
