// js/renderer.js - 渲染器

const TILE = 40;

const COLORS = {
  grass: ['#2d5a1e', '#3a6b2a', '#2a5020'],
  road: '#3a3a4a',
  roadLine: '#ffcc0044',
  rail: '#5a4a3a',
  railLine: '#888',
  water: ['#1a3a6a', '#1a4080', '#1a3570'],
  log: '#8B6914',
  logDark: '#6B4F12',
  player: ['#ff4444', '#4488ff', '#44dd44'],
  playerDark: ['#aa0000', '#0044aa', '#008800'],
  train: '#cc2222',
  trainCar: '#884422',
  bg: '#0a0a12',
};

// 道具颜色
const ITEM_COLORS = {
  ice:    { bg: '#2244aa', border: '#88ccff', icon: '❄' },
  jump:   { bg: '#aa6600', border: '#ffcc00', icon: '↑↑' },
  shield: { bg: '#225522', border: '#44ee88', icon: '🛡' },
};

// 道具栏布局（与 game-core.js 保持一致）
const ITEM_BAR_X  = 4;
const ITEM_BAR_W  = 44;
const ITEM_SLOT_H = 44;
const P1_LABEL_Y  = 44;
const P1_SLOT0_Y  = 56;
const P1_SLOT1_Y  = 106;
const P2_LABEL_Y  = 164;
const P2_SLOT0_Y  = 178;
const P2_SLOT1_Y  = 228;

// 角色图片在 game.init() 完成后由 game-core 赋值
// charImages = { default, frog, ice, sun, shield, rocket, moon }
const CHAR_SIZE = 36; // 游戏内角色图片绘制尺寸（px）

export class Renderer {
  constructor(ctx, sw, sh) {
    this.ctx = ctx;
    this.sw = sw;
    this.sh = sh;
    this.myPlayerId = 0;
    this.isOnline   = false;
    this.charImages = {}; // 由 game-core.init() 填充
    // 角色选择界面触摸边界（渲染后写入，供 game-core 碰撞检测）
    this._charActionBtn  = null;
    this._charNavArea    = null;
    this._rocketDashBtn  = null;
    this._rocketKillBtn  = null;
  }

  // ========== 登录 ==========
  drawLogin(loading, subState, formData, formFocused, formError) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 38px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('run!!', cx, cy - 110);

    ctx.fillStyle = '#445566';
    ctx.font = '11px sans-serif';
    ctx.fillText('a frogger-like game', cx, cy - 80);

    if (loading) {
      ctx.fillStyle = '#7788aa';
      ctx.font = '14px sans-serif';
      ctx.fillText('处理中...', cx, cy + 20);
      return;
    }

    if (!subState || subState === 'main') {
      this._drawButton(cx, cy - 36, '游客模式');
      this._drawButton(cx, cy + 30, '手机号登录', false);
      ctx.fillStyle = '#334455';
      ctx.font = '10px sans-serif';
      ctx.fillText('游客模式数据仅保存在本地', cx, cy + 106);
      return;
    }

    // ── 登录 / 注册 表单 ──
    this._drawLoginForm(ctx, cx, cy, subState, formData || {}, formFocused || 0, formError || '');
  }

  _drawLoginForm(ctx, cx, cy, subState, formData, formFocused, formError) {
    const isReg = subState === 'register';
    const title = isReg ? '注册账号' : '手机号登录';
    const fw = 220, fh = 38, gap = 14;
    const fx = cx - fw / 2;

    // 计算各字段 y
    const fieldCount = isReg ? 3 : 2;
    const totalH = fieldCount * (fh + gap) + 60 + (formError ? 24 : 0);
    let fy = cy - totalH / 2;

    // 标题
    ctx.fillStyle = '#eef0f4';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, fy);
    fy += 28;

    // 字段定义
    const fieldDefs = [
      { key: 'phone',    label: '手机号', mask: false, maxLen: 15 },
      { key: 'password', label: '密码(6位数字)', mask: true,  maxLen: 6 },
    ];
    if (isReg) fieldDefs.push({ key: 'confirm', label: '确认密码', mask: true, maxLen: 6 });

    this._loginFormFields = [];
    for (let i = 0; i < fieldDefs.length; i++) {
      const def = fieldDefs[i];
      const focused = formFocused === i;
      const val = formData[def.key] || '';
      const display = def.mask ? '●'.repeat(val.length) : val;

      // 标签
      ctx.fillStyle = '#8899aa';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(def.label, fx, fy - 3);

      // 输入框背景
      ctx.fillStyle = focused ? '#1e2d42' : '#141c28';
      ctx.beginPath(); ctx.roundRect(fx, fy, fw, fh, 5); ctx.fill();
      ctx.strokeStyle = focused ? '#5588ff' : '#2a3a50';
      ctx.lineWidth = focused ? 2 : 1;
      ctx.stroke();

      // 输入内容
      ctx.fillStyle = focused ? '#ffffff' : '#aabbcc';
      ctx.font = '15px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(display + (focused ? '|' : ''), fx + 10, fy + fh / 2 + 6);

      this._loginFormFields.push({ x: fx, y: fy, w: fw, h: fh });
      fy += fh + gap;
    }

    // 错误提示
    if (formError) {
      ctx.fillStyle = '#ff6655';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(formError, cx, fy + 2);
      fy += 24;
    }

    fy += 4;
    // 提交按钮
    const bw = fw, bh2 = 40;
    ctx.fillStyle = '#2255cc';
    ctx.beginPath(); ctx.roundRect(fx, fy, bw, bh2, 5); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isReg ? '注册' : '登录', cx, fy + bh2 / 2 + 5);
    this._loginFormBtns = { submit: { x: fx, y: fy, w: bw, h: bh2 } };
    fy += bh2 + 10;

    // 切换登录/注册
    ctx.fillStyle = '#4477bb';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    const toggleLabel = isReg ? '已有账号？去登录' : '没有账号？去注册';
    ctx.fillText(toggleLabel, cx, fy + 12);
    this._loginFormBtns.toggle = { x: cx - 80, y: fy, w: 160, h: 20 };
    fy += 32;

    // 返回
    ctx.fillStyle = '#445566';
    ctx.font = '11px sans-serif';
    ctx.fillText('← 返回', cx, fy + 12);
    this._loginFormBtns.back = { x: cx - 60, y: fy, w: 120, h: 20 };
  }

  // ========== 主页 ==========
  drawHome(coins, inventory, inputMode, selectedCharId, loginMode) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    // 左上角：始终显示切换账号/去登录
    {
      const label = loginMode === 'phone' ? '切换账号' : '去登录';
      ctx.fillStyle = '#223344cc';
      ctx.beginPath(); ctx.roundRect(4, 4, 76, 24, 4); ctx.fill();
      ctx.fillStyle = '#7799bb';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, 42, 20);
    }

    // 右上角手机/电脑切换
    const mode = inputMode || 'touch';
    ctx.fillStyle = '#1a2233cc';
    ctx.beginPath();
    ctx.roundRect(this.sw - 50, 6, 44, 44, 8);
    ctx.fill();
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(mode === 'touch' ? '📱' : '💻', this.sw - 28, 36);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('run!!', cx, cy - 120);

    ctx.fillStyle = '#556688';
    ctx.font = '11px sans-serif';
    ctx.fillText('a frogger-like game', cx, cy - 90);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`💰 ${coins} 金币`, cx, cy - 58);

    // 兑换码按钮
    ctx.fillStyle = '#1a3322cc';
    ctx.beginPath(); ctx.roundRect(cx + 60, cy - 70, 56, 20, 4); ctx.fill();
    ctx.fillStyle = '#44bb77';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('兑换金币', cx + 88, cy - 56);

    if (inventory.length > 0) {
      ctx.fillStyle = '#aabbcc';
      ctx.font = '11px sans-serif';
      ctx.fillText('已有道具:', cx, cy - 32);
      for (let i = 0; i < inventory.length; i++) {
        const ic = ITEM_COLORS[inventory[i]];
        ctx.fillStyle = ic.bg;
        ctx.fillRect(cx - inventory.length * 18 + i * 36, cy - 24, 32, 16);
        ctx.fillStyle = '#fff';
        ctx.font = '10px sans-serif';
        ctx.fillText(ic.icon, cx - inventory.length * 18 + i * 36 + 16, cy - 12);
      }
    }

    this._drawButton(cx, cy + 20,  '开始游戏');
    this._drawButton(cx, cy + 80,  '商 城');
    this._drawButton(cx, cy + 140, '游戏规则', true);

    ctx.fillStyle = '#334455';
    ctx.font = '10px sans-serif';
    const hint = mode === 'keyboard'
      ? 'WASD/方向键移动 · 空格放炸弹'
      : '上滑/点击前进 · 左右滑移动 · 下滑后退';
    ctx.fillText(hint, cx, cy + 215);

    // 右下角角色按钮 (62×62)
    const cbx = this.sw - 66, cby = this.sh - 66;
    ctx.fillStyle = '#1a2540dd';
    ctx.beginPath();
    ctx.roundRect(cbx, cby, 62, 62, 12);
    ctx.fill();
    ctx.strokeStyle = '#4466aa';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const charImg = this.charImages[selectedCharId] || this.charImages['default'];
    if (charImg) {
      ctx.drawImage(charImg, cbx + 8, cby + 6, 46, 46);
    } else {
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🙂', cbx + 31, cby + 38);
    }
    ctx.fillStyle = '#5577aa';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('角色', cbx + 31, cby + 58);
  }

  // ========== 角色选择（carousel + 切换动画）==========
  drawCharacter(chars, ownedChars, selectedChar, coins, anim) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    // 标题 + 金币
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('角色选择', cx, 46);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`💰 ${coins} 金币`, cx, 70);

    // ── Carousel 布局 ──
    const cardW    = Math.min(this.sw * 0.38, 145);
    const cardH    = cardW * 1.28;
    const spacing  = Math.min(this.sw * 0.42, 162);
    const cardCY   = cy - 38;
    const n        = chars.length;

    // 存卡片导航区域供触摸检测
    this._charNavArea = { y: cardCY - cardH / 2 - 10, h: cardH + 20 };

    // 动画偏移量（连续值）
    const elapsed = Date.now() - anim.animStart;
    const t = anim.animStart === 0 ? 1 : Math.min(elapsed / anim.dur, 1);
    const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // ease-in-out
    let delta = anim.viewIdx - anim.animFrom;
    if (delta >  n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    const visualIdx = anim.animFrom + delta * ease; // 连续小数，例如 2.7

    // 从远到近绘制（中心卡最后画，保证在最顶层）
    const drawOrder = [-2, 2, -1, 1, 0];
    for (const rel of drawOrder) {
      // 找到当前 rel 位置实际对应哪张卡
      const rawIdx  = Math.round(visualIdx) + rel;
      const absIdx  = ((rawIdx % n) + n) % n;
      const char    = chars[absIdx];

      // 该卡距中心的视觉偏移（取最短路径）
      let cardDist = absIdx - visualIdx;
      if (cardDist >  n / 2) cardDist -= n;
      if (cardDist < -n / 2) cardDist += n;
      if (Math.abs(cardDist) > 2.1) continue;

      const screenX  = cx + cardDist * spacing;
      const scale    = 1 - Math.abs(cardDist) * 0.27;
      const alpha    = Math.max(1 - Math.abs(cardDist) * 0.38, 0.12);
      const isCenter = Math.abs(cardDist) < 0.08;
      const owned    = ownedChars[char.id];
      const active   = selectedChar === char.id;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(screenX, cardCY);
      ctx.scale(scale, scale);

      const hw = cardW / 2, hh = cardH / 2;

      // 卡片背景
      ctx.fillStyle = isCenter ? (owned ? '#162038' : '#10141e') : '#0d1120';
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, cardW, cardH, 14);
      ctx.fill();

      // 边框
      if (isCenter && active) {
        ctx.strokeStyle = '#ffcc00'; ctx.lineWidth = 2.5;
      } else if (isCenter && owned) {
        ctx.strokeStyle = '#4488ff'; ctx.lineWidth = 2;
      } else if (isCenter) {
        ctx.strokeStyle = '#334466'; ctx.lineWidth = 1.8;
      } else {
        ctx.strokeStyle = '#1e2a40'; ctx.lineWidth = 1.2;
      }
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, cardW, cardH, 14);
      ctx.stroke();

      // 角色图片
      const img   = this.charImages[char.id];
      const imgSz = cardW * 0.72;
      const imgY  = -hh + cardH * 0.07;
      if (img) {
        ctx.drawImage(img, -imgSz / 2, imgY, imgSz, imgSz);
      }

      // 角色名
      ctx.fillStyle = isCenter ? '#e8f0ff' : '#445566';
      ctx.font = `bold ${Math.round(cardW * 0.1)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(char.name, 0, hh - 22);

      // 中心卡小标签（已拥有 / 价格 / 代码解锁）
      if (isCenter) {
        const tagW = 78, tagH = 22, tagY = hh - 18;
        if (char.codeOnly) {
          ctx.fillStyle = owned ? '#1e4030' : '#1a1030';
          ctx.beginPath();
          ctx.roundRect(-tagW / 2, tagY, tagW, tagH, 8);
          ctx.fill();
          ctx.fillStyle = owned ? '#44dd88' : '#9966ff';
          ctx.font = `bold 9px sans-serif`;
          ctx.fillText(owned ? '✓ 已解锁' : '🔑 代码解锁', 0, tagY + 15);
        } else if (owned) {
          ctx.fillStyle = active ? '#3a2800' : '#0e2a18';
          ctx.beginPath();
          ctx.roundRect(-tagW / 2, tagY, tagW, tagH, 8);
          ctx.fill();
          ctx.fillStyle = active ? '#ffcc00' : '#44cc88';
          ctx.font = `bold 9px sans-serif`;
          ctx.fillText(active ? '✓ 使用中' : '已拥有', 0, tagY + 15);
        } else {
          const canBuy = coins >= char.cost;
          ctx.fillStyle = canBuy ? '#2a1800' : '#111';
          ctx.beginPath();
          ctx.roundRect(-tagW / 2, tagY, tagW, tagH, 8);
          ctx.fill();
          ctx.fillStyle = canBuy ? '#ffcc00' : '#445566';
          ctx.font = `bold 9px sans-serif`;
          ctx.fillText(`${char.cost} 💰`, 0, tagY + 15);
        }
      }

      ctx.restore();
    }

    // ── 中心卡角色信息（名称 + 描述）──
    const centerChar = chars[anim.viewIdx];
    const infoY = cardCY + cardH / 2 + 16;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ddeeff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(centerChar.name, cx, infoY + 14);
    ctx.fillStyle = '#667799';
    ctx.font = '10px sans-serif';
    const descLines = centerChar.desc.split('；');
    descLines.forEach((line, i) => ctx.fillText(line, cx, infoY + 32 + i * 17));

    // ── 操作按钮 ──
    const btnW = 168, btnH = 46;
    const btnY = infoY + 32 + descLines.length * 17 + 10;
    const btnX = cx - btnW / 2;
    const owned   = ownedChars[centerChar.id];
    const active  = selectedChar === centerChar.id;
    const canBuy  = !owned && !centerChar.codeOnly && coins >= centerChar.cost;

    ctx.fillStyle = owned
      ? (active ? '#3a2200' : '#0e2216')
      : canBuy ? '#2a1800'
      : centerChar.codeOnly ? '#160d2e'
      : '#111';
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 12);
    ctx.fill();
    ctx.strokeStyle = owned
      ? (active ? '#ffcc00' : '#44cc88')
      : canBuy ? '#ffcc00'
      : centerChar.codeOnly ? '#8844cc'
      : '#2a2a2a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = owned
      ? (active ? '#ffcc00' : '#44cc88')
      : canBuy ? '#ffcc00'
      : centerChar.codeOnly ? '#bb88ff'
      : '#334455';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    const label = owned
      ? (active ? '✓  使用中' : '选  择')
      : canBuy ? `购买  ${centerChar.cost} 💰`
      : centerChar.codeOnly ? '🔑  代码解锁'
      : `需要 ${centerChar.cost} 💰`;
    ctx.fillText(label, cx, btnY + btnH / 2 + 5);

    // 存按钮边界供触摸检测
    this._charActionBtn = { x: btnX, y: btnY, w: btnW, h: btnH };

    // ── 导航圆点 ──
    const dotsY = btnY + btnH + 16;
    for (let i = 0; i < n; i++) {
      const dotX = cx + (i - (n - 1) / 2) * 14;
      ctx.fillStyle = i === anim.viewIdx ? '#ffcc00' : '#233050';
      ctx.beginPath();
      ctx.arc(dotX, dotsY, i === anim.viewIdx ? 4.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 返回按钮 ──
    this._drawButton(cx, this.sh - 58, '← 返回', true);
  }

  // ========== 游戏规则 ==========
  drawRules(inputMode) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;
    const mode = inputMode || 'touch';

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('游戏规则', cx, cy - 185);

    const rules = [
      ['🎯 目标', '比对手领先 20 格即获胜'],
      ['⚠️ 危险', '被车、火车撞到，或者落水会死亡'],
      ['🔄 复活', '死亡后 1 秒原地复活（水死退回草地）'],
      ['💣 炸弹', '第 10 行可拾取炸弹，等上一个爆完可再扔'],
      ['❄️ 冰冻', '冻结对手 2 秒（商城购买）'],
      ['⬆️ 大跳', '向前安全跳 4-6 格（商城购买）'],
    ];

    ctx.font = '13px sans-serif';
    rules.forEach(([title, desc], i) => {
      const y = cy - 140 + i * 54;
      ctx.fillStyle = '#ffcc0099';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, cx - 150, y);
      ctx.fillStyle = '#aabbcc';
      ctx.font = '11px sans-serif';
      ctx.fillText(desc, cx - 150, y + 18);
    });

    ctx.fillStyle = '#556688';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    const ctrlHint = mode === 'keyboard'
      ? '操控: WASD/方向键移动  空格放炸弹  Q/E使用道具'
      : '操控: 上下左右滑动移动  点击右下角炸弹按钮';
    ctx.fillText(ctrlHint, cx, cy + 180);

    this._drawButton(cx, cy + 200, '← 返回', true);
  }

  // ========== 模式选择 ==========
  drawMenu() {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('选择模式', cx, cy - 60);

    this._drawButton(cx, cy - 10,  '单人无尽');
    this._drawButton(cx, cy + 50,  '房间邀请');
    this._drawButton(cx, cy + 110, '在线匹配');
    this._drawButton(cx, cy + 170, '← 返回主页', true);
  }

  // ========== 商城 ==========
  drawShop(coins, inventory) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🛒 商城', cx, cy - 155);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`💰 ${coins} 金币`, cx, cy - 120);

    // 冰冻道具
    this._drawShopItem(ctx, cx, cy - 90,
      ITEM_COLORS.ice, '冰冻', '冻结对手 2 秒', '10 金币', coins >= 10);

    // 超级大跳
    this._drawShopItem(ctx, cx, cy + 0,
      ITEM_COLORS.jump, '超级大跳', '向前安全跳 4-6 格', '15 金币', coins >= 15);

    // 已有库存
    ctx.fillStyle = '#556688';
    ctx.font = '11px sans-serif';
    ctx.fillText('库存道具（带入下一局）:', cx, cy + 90);
    if (inventory.length === 0) {
      ctx.fillStyle = '#334455';
      ctx.fillText('空', cx, cy + 108);
    } else {
      for (let i = 0; i < inventory.length; i++) {
        const ic = ITEM_COLORS[inventory[i]];
        ctx.fillStyle = ic.bg;
        ctx.fillRect(cx - inventory.length * 18 + i * 36, cy + 95, 32, 20);
        ctx.fillStyle = '#fff';
        ctx.font = '11px sans-serif';
        ctx.fillText(ic.icon, cx - inventory.length * 18 + i * 36 + 16, cy + 110);
      }
    }

    this._drawButton(cx, cy + 120, '← 返回', true);
  }

  _drawShopItem(ctx, cx, y, ic, name, desc, price, canBuy) {
    // 道具图标
    ctx.fillStyle = ic.bg;
    ctx.beginPath();
    ctx.roundRect(cx - 130, y, 40, 40, 6);
    ctx.fill();
    ctx.strokeStyle = ic.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ic.icon, cx - 110, y + 26);

    // 名称+描述
    ctx.fillStyle = '#ddeeff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(name, cx - 80, y + 16);
    ctx.fillStyle = '#778899';
    ctx.font = '10px sans-serif';
    ctx.fillText(desc, cx - 80, y + 30);

    // 价格+购买按钮
    ctx.fillStyle = canBuy ? '#ffcc00' : '#554433';
    ctx.beginPath();
    ctx.roundRect(cx + 10, y + 2, 110, 36, 5);
    ctx.fill();
    ctx.fillStyle = canBuy ? '#000' : '#888';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(price, cx + 65, y + 15);
    ctx.fillText(canBuy ? '购买' : '金币不足', cx + 65, y + 30);
  }

  // ========== 匹配中 ==========
  drawMatching() {
    const ctx = this.ctx;
    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('正在匹配对手...', this.sw / 2, this.sh / 2);
    ctx.fillStyle = '#556688';
    ctx.font = '12px sans-serif';
    ctx.fillText('请稍候', this.sw / 2, this.sh / 2 + 30);
    // 取消按钮
    const bx = this.sw / 2, by = this.sh / 2 + 72, bw = 120, bh = 36;
    ctx.fillStyle = 'rgba(255,204,0,0.15)';
    ctx.fillRect(bx - bw / 2, by, bw, bh);
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - bw / 2, by, bw, bh);
    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('取消', bx, by + bh / 2 + 5);
  }

  // ========== 房间邀请入口页 ==========
  drawInvite() {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('房间邀请', cx, cy - 60);

    this._drawButton(cx, cy - 10,  '创建房间');
    this._drawButton(cx, cy + 50,  '输入房间码加入');
    this._drawButton(cx, cy + 110, '← 返回', true);
  }

  // ========== 私人房间等待页 ==========
  drawRoomCreated(code) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = '#0a0a12';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('等待对手加入...', cx, cy - 80);

    ctx.fillStyle = '#aabbcc';
    ctx.font = '12px sans-serif';
    ctx.fillText('将以下房间码告诉朋友:', cx, cy - 45);

    // 房间码大字
    ctx.fillStyle = '#88ff88';
    ctx.font = 'bold 56px monospace';
    ctx.fillText(code, cx, cy + 20);

    this._drawButton(cx, cy + 50, '← 取消', true);
  }

  // ========== 游戏画面 ==========
  drawGame(camera, lanes, players, gameTime, bombs, numPlayers, rocketProjectiles) {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.save();
    ctx.translate(this.sw / 2, this.sh / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 起始行(row 0)以下填充草地，避免底部黑色空白（-500~1220 覆盖任意缩放/摄像机位置）
    ctx.fillStyle = COLORS.grass[0];
    ctx.fillRect(-800, 0, this.sw + 1600, 2000);

    const camRow = Math.floor(-camera.y / TILE);
    const viewRange = Math.ceil(this.sh / TILE / camera.zoom) + 8;

    for (let r = Math.max(0, camRow - viewRange); r < camRow + viewRange + 5 && r < lanes.length; r++) {
      this._drawLane(lanes[r], gameTime);
    }

    for (const p of players) {
      if (p.respawning)      this._drawRespawning(p, gameTime);
      else if (p.alive)      this._drawPlayer(p, gameTime);
    }
    for (const b of (bombs || [])) this._drawBomb(b);

    // 火箭必杀抛射物
    for (const proj of (rocketProjectiles || [])) {
      const tx = players[proj.targetId] || null;
      const tdx = tx ? tx.x - proj.x : 0;
      const tdy = tx ? (tx.y + 20) - proj.y : -1;
      const angle = Math.atan2(tdy, tdx);
      ctx.save();
      ctx.translate(proj.x, proj.y);
      ctx.rotate(angle);
      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🚀', 0, 8);
      ctx.restore();
    }

    ctx.restore();

    this._drawHUD(players);
    this._drawItemBar(players, numPlayers);

    // 左下角退出按钮
    const ctx2 = this.ctx;
    ctx2.fillStyle = '#1a0808cc';
    ctx2.beginPath(); ctx2.roundRect(4, this.sh - 32, 52, 26, 5); ctx2.fill();
    ctx2.fillStyle = '#cc4433';
    ctx2.font = 'bold 11px sans-serif';
    ctx2.textAlign = 'center';
    ctx2.fillText('退出', 30, this.sh - 14);
    this._exitBtn = { x: 4, y: this.sh - 32, w: 52, h: 26 };
  }

  // ========== 车道绘制 ==========
  _drawLane(lane, gameTime) {
    const ctx = this.ctx;
    const y = lane.y;

    if (lane.type === 'grass') {
      ctx.fillStyle = COLORS.grass[lane.row % 3];
      ctx.fillRect(-800, y, this.sw + 1600, TILE);
      ctx.fillStyle = '#3a7530';
      for (let gx = -800; gx < this.sw + 800; gx += 22) {
        const gy = y + 12 + Math.sin(gx * 0.1 + lane.row) * 4;
        ctx.fillRect(gx, gy, 2, 5);
      }
      if (lane.pickup && !lane.pickup.collected) {
        this._drawPickup(lane.pickup, y, gameTime);
      }
      // 炸弹道具（第10行）
      if (lane.bombPickups) {
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        for (const bp of lane.bombPickups) {
          if (!bp.collected) ctx.fillText('💣', bp.x, y + TILE / 2 + 5);
        }
      }
    } else if (lane.type === 'road') {
      ctx.fillStyle = COLORS.road;
      ctx.fillRect(-800, y, this.sw + 1600, TILE);
      ctx.strokeStyle = COLORS.roadLine;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(-300, y + TILE / 2);
      ctx.lineTo(this.sw + 300, y + TILE / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const car of lane.objects) this._drawCar(car, y, lane.speed);
      if (lane.coin && !lane.coin.collected) this._drawCoin(lane.coin, y, gameTime);
    } else if (lane.type === 'water') {
      ctx.fillStyle = COLORS.water[lane.row % 3];
      ctx.fillRect(-800, y, this.sw + 1600, TILE);
      ctx.fillStyle = '#ffffff08';
      const t = gameTime * 2;
      for (let wx = -300; wx < this.sw + 300; wx += 28) {
        const wy = y + 6 + Math.sin(wx * 0.05 + t + lane.row) * 6;
        ctx.fillRect(wx, wy, 14, 2);
      }
      for (const log of lane.objects) this._drawLog(log, y);
    } else if (lane.type === 'rail') {
      this._drawRail(lane, y);
    }
  }

  _drawPickup(pickup, laneY, gameTime) {
    const ctx = this.ctx;
    const ic = ITEM_COLORS[pickup.type];
    const px = pickup.x + 12;
    const py = laneY + TILE / 2;
    const pulse = 1 + Math.sin(gameTime * 4) * 0.12;
    const r = 12 * pulse;

    ctx.save();
    ctx.shadowColor = ic.border;
    ctx.shadowBlur = 8;
    ctx.fillStyle = ic.bg;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ic.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.floor(10 * pulse)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(ic.icon, px, py + 4);
  }

  _drawCoin(coin, laneY, gameTime) {
    const ctx = this.ctx;
    const px = coin.x;
    const py = laneY + TILE / 2;
    const scaleX = Math.abs(Math.cos(gameTime * 5)) * 0.9 + 0.1; // 旋转扁化效果

    ctx.save();
    ctx.translate(px, py);
    ctx.shadowColor = '#ffcc00';
    ctx.shadowBlur = 8;
    ctx.scale(scaleX, 1);
    ctx.fillStyle = '#ffcc00';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cc8800';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ¥ 符号不随旋转缩放
    if (scaleX > 0.4) {
      ctx.fillStyle = '#fff8cc';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('¥', px, py + 3);
    }
  }

  _drawCar(car, laneY, speed) {
    const ctx = this.ctx;
    const y = laneY + (TILE - car.h) / 2;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.roundRect(car.x, y, car.w, car.h, 3);
    ctx.fill();
    ctx.fillStyle = '#aaddff66';
    const wOff = speed > 0 ? car.w * 0.65 : 4;
    ctx.fillRect(car.x + wOff, y + 3, car.w * 0.22, car.h - 6);
    ctx.fillStyle = '#222';
    ctx.fillRect(car.x + 5, y - 2, 7, 3);
    ctx.fillRect(car.x + car.w - 12, y - 2, 7, 3);
    ctx.fillRect(car.x + 5, y + car.h - 1, 7, 3);
    ctx.fillRect(car.x + car.w - 12, y + car.h - 1, 7, 3);
  }

  _drawLog(log, laneY) {
    const ctx = this.ctx;
    const y = laneY + (TILE - log.h) / 2;
    ctx.fillStyle = COLORS.log;
    ctx.fillRect(log.x, y, log.w, log.h);
    ctx.fillStyle = COLORS.logDark;
    ctx.fillRect(log.x + 2, y + 2, log.w - 4, 3);
    ctx.fillRect(log.x + 2, y + log.h - 5, log.w - 4, 3);
    ctx.strokeStyle = '#5a3a0a33';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(log.x, y); ctx.lineTo(log.x + log.w, y + log.h);
    ctx.moveTo(log.x + log.w, y); ctx.lineTo(log.x, y + log.h);
    ctx.stroke();
  }

  _drawRail(lane, y) {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.rail;
    ctx.fillRect(-800, y, this.sw + 1600, TILE);
    ctx.fillStyle = COLORS.railLine;
    ctx.fillRect(-800, y + 8, this.sw + 1600, 2.5);
    ctx.fillRect(-800, y + TILE - 10, this.sw + 1600, 2.5);
    ctx.fillStyle = '#5a4030';
    for (let tx = -800; tx < this.sw + 800; tx += 24) {
      ctx.fillRect(tx, y + 5, 7, TILE - 10);
    }
    if (lane.warning) {
      const flash = Math.sin(Date.now() * 0.01) > 0;
      if (flash) { ctx.fillStyle = '#ff000025'; ctx.fillRect(-800, y, this.sw + 1600, TILE); }
    }
    if (lane.trainActive) {
      const tx = lane.trainX, tw = lane.trainW, th = TILE - 4, ty = y + 2;
      const engineW = 50;
      const engineX = lane.trainDir > 0 ? tx + tw - engineW : tx;
      ctx.fillStyle = COLORS.train;
      ctx.fillRect(engineX, ty, engineW, th);
      ctx.fillStyle = '#ffcc00';
      const hlX = lane.trainDir > 0 ? engineX + engineW - 5 : engineX;
      ctx.fillRect(hlX, ty + 5, 5, 7);
      ctx.fillRect(hlX, ty + th - 12, 5, 7);
      const carStart = lane.trainDir > 0 ? tx : tx + engineW;
      const carW = tw - engineW;
      ctx.fillStyle = COLORS.trainCar;
      ctx.fillRect(carStart, ty + 2, carW, th - 4);
      ctx.strokeStyle = '#66330066';
      ctx.lineWidth = 1.5;
      for (let cx = carStart; cx < carStart + carW; cx += 45) {
        ctx.beginPath(); ctx.moveTo(cx, ty + 2); ctx.lineTo(cx, ty + th - 2); ctx.stroke();
      }
      ctx.fillStyle = '#ffeeaa55';
      for (let cx = carStart + 8; cx < carStart + carW - 8; cx += 45) {
        ctx.fillRect(cx, ty + 7, 18, 9);
      }
    }
  }

  // ========== 玩家绘制 ==========
  _drawPlayer(p, gameTime) {
    const ctx = this.ctx;
    const x = p.x;
    const cy = p.y + TILE / 2;       // 角色中心 y
    const sz = CHAR_SIZE;
    const squishY = p.squish > 0 ? Math.sin(p.squish * Math.PI) * 3 : 0;
    const frozen = Date.now() < (p.frozenUntil || 0);
    const immune = p.immuneTimer > 0;

    // ── 火箭人冲刺残影
    if (p.characterId === 'rocket' && p.rocketTrail && p.rocketTrail.length > 0) {
      const img = this.charImages['rocket'] || this.charImages['default'];
      for (const trail of p.rocketTrail) {
        ctx.globalAlpha = trail.alpha * 0.6;
        if (img) ctx.drawImage(img, trail.x - CHAR_SIZE / 2, trail.y + TILE / 2 - CHAR_SIZE / 2, CHAR_SIZE, CHAR_SIZE);
      }
      ctx.globalAlpha = 1;
    }

    // ── 太阳角色：先画轨道月亮（在玩家下方，不受 save/restore 影响位置）
    if (p.characterId === 'sun') {
      const moonImg = this.charImages['moon'];
      if (moonImg) {
        const orbitR = 32;
        const angle  = gameTime * 2.2;
        const mx = x + Math.cos(angle) * orbitR;
        const my = cy + Math.sin(angle) * orbitR;
        const msz = 16;
        ctx.drawImage(moonImg, mx - msz / 2, my - msz / 2, msz, msz);
      }
    }

    ctx.save();
    if (immune) ctx.globalAlpha = 0.55 + 0.2 * Math.sin(gameTime * 14);
    ctx.translate(x, cy);
    ctx.scale(1, 1 - squishY * 0.02);

    // 阴影
    ctx.fillStyle = '#00000033';
    ctx.beginPath();
    ctx.ellipse(0, sz / 2 - 1, sz / 2, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 冰冻蓝色光晕
    if (frozen) {
      const pulse = 0.5 + 0.5 * Math.sin(gameTime * 10);
      ctx.shadowColor = '#88ccff';
      ctx.shadowBlur = 10 + pulse * 6;
    }
    // 护盾绿色光晕
    if (p.hasShield) {
      const pulse = 0.5 + 0.5 * Math.sin(gameTime * 6);
      ctx.shadowColor = '#44ee88';
      ctx.shadowBlur = 8 + pulse * 8;
    }

    // 角色图片
    const img = this.charImages[p.characterId] || this.charImages['default'];
    if (img) {
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
    } else {
      // 图片未加载时降级为色块
      ctx.fillStyle = frozen ? '#aaddff' : COLORS.player[p.id % COLORS.player.length];
      ctx.beginPath();
      ctx.roundRect(-sz / 2, -sz / 2 + 3, sz, sz - 3, 5);
      ctx.fill();
    }

    ctx.shadowBlur = 0;

    // 冰冻半透明蓝膜
    if (frozen) {
      ctx.fillStyle = '#88ccff55';
      ctx.beginPath();
      ctx.roundRect(-sz / 2, -sz / 2, sz, sz, 5);
      ctx.fill();
    }

    // P1/P2 标签
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`P${p.id + 1}`, 0, -sz / 2 - 3);

    // 冰冻计时条
    if (frozen) {
      const remain = (p.frozenUntil - Date.now()) / 2000;
      ctx.fillStyle = '#ffffff44';
      ctx.fillRect(-sz / 2, sz / 2 + 2, sz, 3);
      ctx.fillStyle = '#88ccff';
      ctx.fillRect(-sz / 2, sz / 2 + 2, sz * remain, 3);
    }

    // 免疫计时条（绿色）
    if (immune) {
      const barY = frozen ? sz / 2 + 7 : sz / 2 + 2;
      ctx.fillStyle = '#ffffff44';
      ctx.fillRect(-sz / 2, barY, sz, 3);
      ctx.fillStyle = '#88ff88';
      ctx.fillRect(-sz / 2, barY, sz * Math.min(p.immuneTimer, 1), 3);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  _drawRespawning(p, gameTime) {
    const ctx = this.ctx;
    const x = p.x;
    const y = p.y + TILE / 2;
    const sz = CHAR_SIZE;
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin(gameTime * 12);
    ctx.translate(x, y);
    const img = this.charImages[p.characterId] || this.charImages['default'];
    if (img) {
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
    } else {
      ctx.fillStyle = COLORS.player[p.id % COLORS.player.length];
      ctx.beginPath();
      ctx.roundRect(-sz / 2, -sz / 2 + 3, sz, sz - 3, 5);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`P${p.id + 1}`, 0, -sz / 2 - 3);
    // 复活读条
    const progress = 1 - p.respawnTimer;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#333';
    ctx.fillRect(-sz / 2, sz / 2 + 2, sz, 3);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(-sz / 2, sz / 2 + 2, sz * progress, 3);
    ctx.restore();
  }

  _drawBomb(b) {
    const ctx = this.ctx;
    const x = b.x;
    const y = b.y + TILE / 2;
    ctx.save();
    if (!b.exploding) {
      // 炸弹倒计时闪烁
      const pulse = b.timer < 0.4 ? (Math.floor(b.timer / 0.08) % 2 === 0) : false;
      ctx.globalAlpha = pulse ? 1 : 0.9;
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💣', x, y + 6);
      // 倒计时条
      const progress = b.timer / 1.25;
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#333';
      ctx.fillRect(x - 12, y + 12, 24, 3);
      ctx.fillStyle = progress > 0.4 ? '#ffcc00' : '#ff4444';
      ctx.fillRect(x - 12, y + 12, 24 * progress, 3);
    } else {
      // 爆炸效果
      const prog = 1 - b.explosionTimer / 0.5;
      const TILE = 40;
      const tiles = [
        { x: b.x, y: b.y },
        { x: b.x,        y: b.y - TILE },
        { x: b.x,        y: b.y + TILE },
        { x: b.x - TILE, y: b.y },
        { x: b.x + TILE, y: b.y },
      ];
      ctx.globalAlpha = (1 - prog) * 0.8;
      ctx.fillStyle = '#ff8800';
      for (const t of tiles) {
        const r = (20 + prog * 10);
        ctx.beginPath();
        ctx.arc(t.x, t.y + TILE / 2, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.font = `${14 + prog * 8}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.globalAlpha = 1 - prog;
      ctx.fillText('💥', b.x, b.y + TILE / 2);
    }
    ctx.restore();
  }

  _drawDeathEffect(p) {
    const ctx = this.ctx;
    const x = p.x, y = p.y + TILE / 2;
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    if (p.deathType === 'water') {
      ctx.fillStyle = '#88ccff'; ctx.fillText('💦', x, y);
    } else if (p.deathType === 'car' || p.deathType === 'train') {
      ctx.fillText('💥', x, y);
    } else if (p.deathType === 'tooSlow') {
      ctx.fillStyle = '#ffcc00'; ctx.font = '10px sans-serif'; ctx.fillText('太慢了!', x, y - 8);
    }
    ctx.restore();
  }

  // ========== HUD ==========
  _drawHUD(players) {
    const ctx = this.ctx;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const x = 56 + i * 100; // 从56开始，留出道具栏宽度
      const pillH = p.characterId === 'frog' ? 42 : 28;
      ctx.fillStyle = (!p.respawning && p.alive) ? COLORS.player[i] + '88' : '#44444466';
      ctx.beginPath();
      ctx.roundRect(x, 6, 92, pillH, 5);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`P${i + 1}: ${p.score}`, x + 8, 24);

      // 蛙王：显示剩余命数
      if (p.characterId === 'frog') {
        const lives = Math.max(0, 5 - (p.deathCount || 0));
        ctx.fillStyle = lives <= 1 ? '#ff4444' : '#44ff88';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText(`蛙命: ${lives}/5`, x + 8, 38);
      }
    }

    // 难度等级
    const maxRow = Math.max(...players.map(p => p.score));
    const level = Math.floor(Math.min(maxRow, 80) / 80 * 9) + 1;
    ctx.fillStyle = level >= 8 ? '#ff4444' : level >= 5 ? '#ffaa00' : '#88ff88';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Lv.${level}`, this.sw - 8, 24);
  }

  // ========== 道具栏（左侧）==========
  _drawItemBar(players, numPlayers) {
    const ctx = this.ctx;

    if (this.isOnline) {
      // 联机：道具栏移到屏幕垂直中部（不遮挡顶部 HUD）
      const p = players[this.myPlayerId];
      const cy = Math.round(this.sh / 2);
      if (p) this._drawPlayerItemSlots(ctx, p, 'ME', cy - 56, cy - 44, cy + 4);
    } else {
      this._drawPlayerItemSlots(ctx, players[0], 'P1', P1_LABEL_Y, P1_SLOT0_Y, P1_SLOT1_Y);
      if (players.length > 1) {
        this._drawPlayerItemSlots(ctx, players[1], 'P2', P2_LABEL_Y, P2_SLOT0_Y, P2_SLOT1_Y);
      }
    }

    this._drawBombUI(ctx, players, numPlayers);
  }

  _drawBombUI(ctx, players, numPlayers) {
    if (numPlayers <= 1) return;

    if (this.isOnline) {
      // 联机：本地玩家炸弹放右下角，大按钮方便手机点
      const p = players[this.myPlayerId];
      if (!p) return;
      const bw = 60, bh = 60, margin = 8;
      const x = this.sw - bw - margin;
      const y = this.sh - bh - margin;
      this._drawOneBomb(ctx, p, x, y, bw, bh, '[空格]');
      // 火箭人：炸弹上方放冲刺按钮，再上方放必杀按钮
      if (p.characterId === 'rocket') {
        this._drawRocketDashBtn(ctx, p, x, y - bh - margin, bw, bh);
        this._drawRocketKillBtn(ctx, p, x, y - (bh + margin) * 2, bw, bh);
      }
    } else {
      // 本地双人：两个小按钮在右上角
      const bw = 44, bh = 44, margin = 6;
      for (let i = 0; i < Math.min(players.length, 2); i++) {
        const p = players[i];
        const x = this.sw - bw - margin;
        const y = margin + i * (bh + margin);
        this._drawOneBomb(ctx, p, x, y, bw, bh, i === 0 ? '[空格]' : '[回车]');
      }
    }
  }

  _drawOneBomb(ctx, p, x, y, bw, bh, hint) {
    ctx.fillStyle = '#1a2233cc';
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, 6);
    ctx.fill();
    if (p.hasBomb) {
      ctx.font = `${Math.round(bw * 0.45)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('💣', x + bw / 2, y + bh / 2 + Math.round(bh * 0.18));
      if (p.bombCooldown) {
        ctx.fillStyle = '#ff444488';
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, 6);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#33445566';
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 6);
      ctx.fill();
      ctx.font = '12px sans-serif';
      ctx.fillStyle = '#556688';
      ctx.textAlign = 'center';
      ctx.fillText('💣', x + bw / 2, y + bh / 2 + 4);
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.roundRect(x, y, bw, bh, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#aabbcc';
    ctx.font = '8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hint, x + bw / 2, y - 4);
  }

  _drawRocketDashBtn(ctx, p, x, y, bw, bh) {
    const dashing = p.rocketDashSteps > 0;
    ctx.fillStyle = dashing ? '#1a2233cc' : '#1a1a3aee';
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 6); ctx.fill();
    ctx.strokeStyle = dashing ? '#556688' : '#6688ff';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = `${Math.round(bw * 0.42)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = dashing ? '#556688' : '#fff';
    ctx.fillText('🚀', x + bw / 2, y + bh / 2 + Math.round(bh * 0.16));
    ctx.fillStyle = '#aabbcc';
    ctx.font = '8px sans-serif';
    ctx.fillText(dashing ? '冲刺中' : '冲刺', x + bw / 2, y - 4);
    this._rocketDashBtn = { x, y, w: bw, h: bh };
  }

  _drawRocketKillBtn(ctx, p, x, y, bw, bh) {
    const ready = p.rocketCooldown <= 0;
    ctx.fillStyle = ready ? '#3a0a0acc' : '#1a2233cc';
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, 6); ctx.fill();
    ctx.strokeStyle = ready ? '#ff4444' : '#334466';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.font = `${Math.round(bw * 0.38)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = ready ? '#fff' : '#556688';
    ctx.fillText('💥', x + bw / 2, y + bh / 2 + Math.round(bh * 0.16));
    if (!ready) {
      ctx.fillStyle = '#ff444466';
      ctx.fillRect(x + 4, y + bh - 8, (bw - 8) * (1 - p.rocketCooldown / 15), 4);
    }
    ctx.fillStyle = '#aabbcc';
    ctx.font = '8px sans-serif';
    ctx.fillText(ready ? '必杀' : `${Math.ceil(p.rocketCooldown)}s`, x + bw / 2, y - 4);
    this._rocketKillBtn = { x, y, w: bw, h: bh };
  }

  _drawPlayerItemSlots(ctx, player, label, labelY, slot0Y, slot1Y) {
    ctx.fillStyle = '#aabbcc';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, ITEM_BAR_X + 2, labelY);

    this._drawItemSlot(ctx, ITEM_BAR_X, slot0Y, player.items[0] || null, player);
    this._drawItemSlot(ctx, ITEM_BAR_X, slot1Y, player.items[1] || null, player);
  }

  _drawItemSlot(ctx, x, y, itemType, player) {
    const frozen = Date.now() < (player.frozenUntil || 0);

    // 槽背景
    ctx.fillStyle = '#1a2233cc';
    ctx.beginPath();
    ctx.roundRect(x, y, ITEM_BAR_W, ITEM_SLOT_H, 6);
    ctx.fill();

    if (itemType) {
      const ic = ITEM_COLORS[itemType];
      ctx.fillStyle = ic.bg + 'cc';
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, ITEM_BAR_W - 4, ITEM_SLOT_H - 4, 5);
      ctx.fill();
      ctx.strokeStyle = frozen && itemType === 'ice' ? '#88ccff' : ic.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ic.icon, x + ITEM_BAR_W / 2, y + ITEM_SLOT_H / 2 + 6);
    } else {
      // 空槽
      ctx.strokeStyle = '#334455';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1, y + 1, ITEM_BAR_W - 2, ITEM_SLOT_H - 2);
      ctx.fillStyle = '#334455';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('+', x + ITEM_BAR_W / 2, y + ITEM_SLOT_H / 2 + 6);
    }
  }

  // ========== 结算画面 ==========
  drawGameOver(winnerId, players) {
    const ctx = this.ctx;
    const cx = this.sw / 2, cy = this.sh / 2;

    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(0, 0, this.sw, this.sh);

    ctx.font = '36px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏆', cx, cy - 60);

    ctx.fillStyle = '#ffcc00';
    ctx.font = 'bold 22px sans-serif';
    const msg = players.length === 1 ? '游戏结束' : (winnerId >= 0 ? `玩家 ${winnerId + 1} 获胜!` : '平局!');
    ctx.fillText(msg, cx, cy);

    ctx.fillStyle = '#aabbcc';
    ctx.font = '12px sans-serif';
    for (let i = 0; i < players.length; i++) {
      ctx.fillText(`P${i + 1}: ${players[i].score} 步`, cx, cy + 35 + i * 22);
    }

    ctx.fillStyle = '#556688';
    ctx.font = '11px sans-serif';
    ctx.fillText('点击屏幕返回主页', cx, cy + 110);

    // 左下角退出按钮
    ctx.fillStyle = '#1a0808cc';
    ctx.beginPath(); ctx.roundRect(4, this.sh - 32, 52, 26, 5); ctx.fill();
    ctx.fillStyle = '#cc4433';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('退出', 30, this.sh - 14);
  }

  // ========== 通用按钮 ==========
  _drawButton(x, y, text, small = false) {
    const ctx = this.ctx;
    const w = small ? 140 : 180, h = 46;
    ctx.strokeStyle = small ? '#556688' : '#ffcc00';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - w / 2, y, w, h);
    ctx.fillStyle = small ? '#aabbcc' : '#ffcc00';
    ctx.font = `${small ? '' : 'bold '}${small ? 12 : 14}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y + h / 2 + 5);
  }
}
