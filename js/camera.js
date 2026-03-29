// js/camera.js - 摄像机（自动缩放跟踪多个玩家）

export class Camera {
  constructor(screenWidth, screenHeight) {
    this.sw = screenWidth;
    this.sh = screenHeight;
    this.x = screenWidth / 2;
    this.y = 0;
    this.zoom = 1;
  }

  reset(x, y) {
    this.x = x;
    this.y = y - this.sh * 0.25;
    this.zoom = 1;
  }

  update(alivePlayers, _dt) {
    if (alivePlayers.length === 0) return;

    // 计算所有存活玩家的包围盒
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    for (const p of alivePlayers) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }

    // 目标中心点
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    // 根据玩家间距计算缩放
    const spreadX = maxX - minX + 160;
    const spreadY = maxY - minY + 260;
    const zoomX = this.sw / spreadX;
    const zoomY = this.sh / spreadY;
    let targetZoom = Math.min(zoomX, zoomY, 1.3);
    targetZoom = Math.max(targetZoom, 0.35);

    // 单人模式向上偏移25%让视野更宽；多人模式不偏，保证所有玩家都完整在屏内
    const bias = alivePlayers.length === 1 ? this.sh * 0.25 : 0;
    const lerp = 0.08;
    this.zoom += (targetZoom - this.zoom) * 0.1; // 加快缩放响应

    // 世界宽度 720px，限制 camera.x 避免显示黑边
    const halfViewW = (this.sw / 2) / this.zoom;
    const clampedCx = halfViewW >= 360
      ? 360                                      // 视野超出世界宽度时居中
      : Math.max(halfViewW, Math.min(720 - halfViewW, cx));

    this.x += (clampedCx - this.x) * lerp;
    this.y += (cy - bias - this.y) * lerp;
  }
}
