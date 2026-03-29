// js/lane-generator.js - 地图车道生成器（使用种子随机数保证联机同步）

const TILE = 40;

// 简单的种子随机数生成器（mulberry32）
function seededRandom(seed) {
  let s = seed;
  return function () {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CAR_COLORS = ['#e84040', '#4080e8', '#e8c840', '#40e880', '#e86040', '#8844cc'];

// 固定世界宽度：所有设备使用相同坐标，保证联机时地图、车辆位置完全一致
const WORLD_W = 720;

export class LaneGenerator {
  constructor(_screenWidth) {
    this.sw = WORLD_W; // 始终用固定宽度，与设备屏幕无关
    this.rand = Math.random;
    this.mapSeed = 0;
    this._lastType = null;
    this._lastWaterDir = 0;
  }

  setSeed(seed) {
    this.rand = seededRandom(seed);
    this.mapSeed = seed;
  }

  // 直接用 this.rand()，避免局部别名被 minifier 重命名冲突
  _generatePickup(row) {
    if (row < 5) return null;
    if (this.rand() >= 0.28) return null;
    const pickupType = this.rand() < 0.5 ? 'ice' : 'jump';
    const pickupX = 24 + Math.floor(this.rand() * Math.max(1, this.sw - 48));
    return { type: pickupType, x: pickupX, collected: false };
  }

  _generateCoin() {
    if (this.rand() >= 0.40) return null;
    const coinX = 20 + Math.floor(this.rand() * Math.max(1, this.sw - 40));
    return { x: coinX, collected: false };
  }

  generate(row) {
    const laneY = -row * TILE;

    // 第10行：炸弹行（满行炸弹道具）
    if (row === 10) {
      this._lastType = 'grass';
      const bombPickups = [];
      for (let bx = 20; bx < this.sw; bx += 44) {
        bombPickups.push({ x: bx, collected: false });
      }
      return { type: 'grass', y: laneY, objects: [], speed: 0, row, pickup: null, bombPickups };
    }

    // 前3行安全
    if (row < 3) {
      this._lastType = 'grass';
      return { type: 'grass', y: laneY, objects: [], speed: 0, row, pickup: null };
    }

    // 每7行一个安全区
    if (row % 7 === 0) {
      this._lastType = 'grass';
      return { type: 'grass', y: laneY, objects: [], speed: 0, row, pickup: this._generatePickup(row) };
    }

    // 难度系数：0（第3行）→ 1（第80行后），越深越难
    const difficulty = Math.min(Math.max(row - 3, 0) / 80, 1);

    // 车道类型分布随难度变化（草地减少，危险车道增多）
    const grassChance = 0.28 - difficulty * 0.16;   // 0.28 → 0.12
    const roadChance  = 0.30 + difficulty * 0.10;   // 0.30 → 0.40
    const waterChance = 0.25 + difficulty * 0.05;   // 0.25 → 0.30
    // rail = 剩余概率

    const typeRoll = this.rand();
    let laneType;
    if (typeRoll < grassChance) laneType = 'grass';
    else if (typeRoll < grassChance + roadChance) laneType = 'road';
    else if (typeRoll < grassChance + roadChance + waterChance) laneType = 'water';
    else laneType = 'rail';

    if (laneType === 'grass') {
      this._lastType = 'grass';
      return { type: 'grass', y: laneY, objects: [], speed: 0, row, pickup: this._generatePickup(row) };
    }

    const laneDir = this.rand() < 0.5 ? 1 : -1;

    if (laneType === 'road') {
      this._lastType = 'road';
      const baseSpeed = 0.8 + this.rand() * 1.0;
      const laneSpeed = (baseSpeed + difficulty * 1.4) * laneDir;  // 最高约 3.2
      const carCount = 2 + Math.floor(this.rand() * 2) + (difficulty > 0.6 ? 1 : 0);
      const cars = [];
      for (let i = 0; i < carCount; i++) {
        cars.push({
          x: (i * (this.sw / carCount)) + this.rand() * 50 - 25,
          w: 40 + this.rand() * 30,
          h: 22,
          color: CAR_COLORS[Math.floor(this.rand() * CAR_COLORS.length)],
        });
      }
      return { type: 'road', y: laneY, objects: cars, speed: laneSpeed, row, coin: this._generateCoin() };
    }

    if (laneType === 'water') {
      // 相邻河道方向相反，保证玩家能从一条木排跳到下一条
      const waterDir = this._lastType === 'water' ? -this._lastWaterDir : laneDir;
      this._lastWaterDir = waterDir;
      this._lastType = 'water';
      const laneSpeed = (0.4 + this.rand() * 0.6 + difficulty * 0.8) * waterDir;  // 最高约 1.8
      const logCount = Math.max(1, 3 - Math.floor(difficulty * 1.5) + Math.floor(this.rand() * 2));
      const logW = Math.max(40, 75 - difficulty * 30 + this.rand() * 20);  // 最窄约 40
      const logs = [];
      for (let i = 0; i < logCount; i++) {
        logs.push({
          x: (i * (this.sw / logCount)) + this.rand() * 40 - 20,
          w: logW,
          h: 28,
        });
      }
      return { type: 'water', y: laneY, objects: logs, speed: laneSpeed, row };
    }

    if (laneType === 'rail') {
      this._lastType = 'rail';
      const trainInterval = Math.max(1800, 5000 - difficulty * 3200) + this.rand() * 1500;
      const trainDir = this.rand() < 0.5 ? 1 : -1;
      return {
        type: 'rail', y: laneY, objects: [], speed: 0, row,
        trainDir,
        trainInterval,
        trainTimer: this.rand() * trainInterval,
        trainActive: false,
        trainX: 0,
        trainSpeed: 3.5 + difficulty * 4.5 + this.rand() * 2,  // 最高约 10
        trainW: 200 + this.rand() * 120,
        warning: false,
      };
    }
  }
}
