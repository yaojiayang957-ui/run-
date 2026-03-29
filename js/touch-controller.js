// js/touch-controller.js - 触摸滑动控制器

export class TouchController {
  constructor(screenWidth, screenHeight) {
    this.sw = screenWidth;
    this.sh = screenHeight;
    this.startX = 0;
    this.startY = 0;
    this.startTime = 0;
    this.minSwipe = 20;  // 最小滑动距离（px）
  }

  onTouchStart(touch) {
    this.startX = touch.clientX;
    this.startY = touch.clientY;
    this.startTime = Date.now();
  }

  onTouchMove(touch) {
    // 可选：实时显示滑动方向指示
  }

  /**
   * 触摸结束时判断滑动方向
   * 返回 'up' | 'down' | 'left' | 'right' | null
   *
   * 也支持点击：快速点击屏幕上半部分 = 前进，下半部分 = 后退
   */
  onTouchEnd(touch) {
    const dx = touch.clientX - this.startX;
    const dy = touch.clientY - this.startY;
    const dt = Date.now() - this.startTime;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // 滑动操作
    if (dist > this.minSwipe) {
      if (Math.abs(dx) > Math.abs(dy)) {
        return dx > 0 ? 'right' : 'left';
      } else {
        // 注意：屏幕Y轴向下，上滑dy<0 = 游戏中前进
        return dy < 0 ? 'up' : 'down';
      }
    }

    // 点击 = 前进（dist足够小即视为点击，dt放宽到500ms）
    if (dist < 15 && dt < 500) {
      return 'up';
    }

    return null;
  }
}
