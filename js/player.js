// js/player.js - 玩家类

export class Player {
  constructor(id, x, row) {
    this.id = id;
    this.x = x;
    this.row = row;
    this.y = -row * 40;
    this.alive = true;
    this.lastMove = 0;
    this.squish = 0;
    this.onLog = null;
    this.score = 0;
    this.maxRow = 0;
    this.deathType = null;
    this.items = [];       // 持有道具: 'ice' | 'jump'，最多2个
    this.frozenUntil = 0;  // 冰冻到期时间戳（毫秒）
    this.respawning = false;
    this.respawnTimer = 0;       // counts down from 1.0 to 0
    this.immuneTimer = 0;        // counts down from 1.0 to 0 (after non-water respawn)
    this.lastSafeRow = 0;        // last grass row stepped on
    this.hasBomb = false;
    this.bombCooldown = false;   // can't place next bomb until current one explodes
    this.rocketCooldown  = 0;    // 火箭必杀冷却（秒）
    this.rocketDashSteps = 0;    // 冲刺剩余格数（>0 时为冲刺动画中）
    this.rocketDashTimer = 0;    // 每格冲刺内部计时器
    this.rocketTrail     = [];   // 残影列表 [{x,y,alpha}]
    this.hasShield = false;      // 盾将护盾是否激活
    this.characterId = 'default'; // 角色 id，对应 charImages 中的 key
    this.deathCount  = 0;         // 蛙王: 累计死亡次数（≥5 时永久淘汰）
  }
}
