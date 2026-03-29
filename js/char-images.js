// js/char-images.js - 角色 SVG 图片加载器
//
// WeChat 小游戏用 wx.createImage()；浏览器调试用 new Image()
// 所有图片在游戏 init() 时统一预加载，避免游戏中途卡顿

const BASE = 'assets/characters/';

// 需要加载的图片 id 列表（与 CHARACTERS[].id 对应，moon 是 sun 的卫星）
const CHAR_IDS = ['default', 'frog', 'ice', 'sun', 'shield', 'rocket', 'moon'];

// 已加载的图片字典 { id: ImageElement }
export const charImages = {};

function _makeImage() {
  try {
    return wx.createImage();   // WeChat 小游戏
  } catch (e) {
    return new Image();        // 浏览器
  }
}

function _loadOne(id) {
  return new Promise((resolve) => {
    const img = _makeImage();
    img.onload  = () => resolve(img);
    img.onerror = () => { console.warn(`[IMG] 加载失败: ${id}.svg`); resolve(null); };
    img.src = BASE + id + '.svg';
  });
}

/**
 * 预加载所有角色图片。在 game.init() 中 await 调用一次即可。
 * 返回加载完毕的 charImages 对象（同时写入模块级变量）。
 */
export async function loadCharImages() {
  await Promise.all(CHAR_IDS.map(async (id) => {
    charImages[id] = await _loadOne(id);
  }));
  console.log('[IMG] 角色图片加载完毕');
  return charImages;
}
