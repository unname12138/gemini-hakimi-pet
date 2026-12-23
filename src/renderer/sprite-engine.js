/**
 * 120 帧透明 WebP 精灵表动画引擎（适配 hunmer/aboutme-pets 格式）
 * 特性：
 * - 硬件加速 Canvas 逐帧播放，支持 6~24 FPS 实时调速
 * - 精准解析 moving 帧区间，脚步迈动与窗口位移同步，彻底告别“贴纸滑冰平移”
 * - 原生像素级 Alpha 透明命中检测 + head/body 分区触摸判定
 * - LRU 图片缓存，切换动作零卡顿且内存可控
 */

class SpriteSheetEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.canvas.width = 640;
    this.canvas.height = 360;

    this.fps = options.fps || 12;
    this.regions = [];
    this.imageCache = new Map(); // url -> HTMLImageElement
    this.maxCache = 24;

    this.currentAnim = null;
    this.currentImg = null;
    this.currentFrame = 0;
    this.loop = true;
    this.onComplete = null;
    this.facing = 1; // 1 = 原图朝向(left), -1 = 水平翻转(right)

    this.rafId = null;
    this.lastFrameTime = 0;
    this.paused = false;
    this.active = true;
  }

  setRegions(regions) {
    this.regions = Array.isArray(regions) ? regions : [];
  }

  setFps(fps) {
    this.fps = Math.max(6, Math.min(24, Number(fps) || 12));
  }

  setFacing(dir) {
    // aboutme-pets 默认 facing: "left" => dir=-1(向左)为正向, dir=1(向右)需翻转
    this.facing = dir;
  }

  setActive(flag) {
    this.active = Boolean(flag);
    if (this.active && !this.rafId) {
      this.start();
    } else if (!this.active && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  loadImage(url) {
    if (this.imageCache.has(url)) {
      const img = this.imageCache.get(url);
      // 刷新 LRU 顺序
      this.imageCache.delete(url);
      this.imageCache.set(url, img);
      return Promise.resolve(img);
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        this.imageCache.set(url, img);
        if (this.imageCache.size > this.maxCache) {
          const oldestKey = this.imageCache.keys().next().value;
          this.imageCache.delete(oldestKey);
        }
        resolve(img);
      };
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }

  async play(animMeta, options = {}) {
    if (!animMeta || !animMeta.webpUrl) return false;
    const { loop = true, onComplete = null, resetIfSame = false } = options;

    if (this.currentAnim && this.currentAnim.id === animMeta.id && !resetIfSame) {
      this.loop = loop;
      this.onComplete = onComplete;
      return true;
    }

    try {
      const img = await this.loadImage(animMeta.webpUrl);
      this.currentAnim = animMeta;
      this.currentImg = img;
      this.currentFrame = 0;
      this.loop = loop;
      this.onComplete = onComplete;
      this.lastFrameTime = performance.now();
      this.drawFrame(0);
      if (this.active && !this.rafId) {
        this.start();
      }
      return true;
    } catch (err) {
      console.error('[SpriteEngine] 加载精灵表失败:', animMeta.id, err);
      return false;
    }
  }

  getMovingFactor() {
    if (!this.currentAnim) return 0;
    const f = this.currentFrame;
    if (Array.isArray(this.currentAnim.moving) && this.currentAnim.moving.length > 0) {
      for (const seg of this.currentAnim.moving) {
        const [start, end, mult = 1.0] = seg;
        if (f >= start && f <= end) return mult;
      }
      return 0;
    }
    // 针对移动分类但未显式标 moving 区间的奔跑/漂浮动画，给自然起停过渡
    if (this.currentAnim.id === '原地左转奔跑') {
      return f >= 10 && f <= 108 ? 1.35 : 0;
    }
    if (this.currentAnim.id === '原地漂浮踏步') {
      return f >= 8 && f <= 110 ? 0.95 : 0;
    }
    return 0;
  }

  drawFrame(frameIdx) {
    if (!this.currentAnim || !this.currentImg) return;
    const ss = this.currentAnim.spritesheet || {
      frameWidth: 640,
      frameHeight: 360,
      columns: 8,
      frameCount: 120
    };
    const fw = ss.frameWidth || 640;
    const fh = ss.frameHeight || 360;
    const cols = ss.columns || 8;
    const col = frameIdx % cols;
    const row = Math.floor(frameIdx / cols);

    if (this.canvas.width !== fw || this.canvas.height !== fh) {
      this.canvas.width = fw;
      this.canvas.height = fh;
    }

    this.ctx.clearRect(0, 0, fw, fh);
    this.ctx.drawImage(
      this.currentImg,
      col * fw,
      row * fh,
      fw,
      fh,
      0,
      0,
      fw,
      fh
    );
  }

  start() {
    if (this.rafId) return;
    const tick = (now) => {
      if (!this.active) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (this.paused || !this.currentAnim || !this.currentImg) return;

      const ss = this.currentAnim.spritesheet || { frameCount: 120, fps: 12 };
      const targetFps = this.fps || ss.fps || 12;
      const interval = 1000 / targetFps;
      const elapsed = now - this.lastFrameTime;

      if (elapsed >= interval) {
        const advance = Math.max(1, Math.min(3, Math.floor(elapsed / interval)));
        this.lastFrameTime = now - (elapsed % interval);
        const total = ss.frameCount || 120;
        let next = this.currentFrame + advance;

        if (next >= total) {
          if (this.loop) {
            next = next % total;
            this.currentFrame = next;
            this.drawFrame(next);
          } else {
            this.currentFrame = total - 1;
            this.drawFrame(this.currentFrame);
            const doneCb = this.onComplete;
            this.onComplete = null;
            if (typeof doneCb === 'function') doneCb(this.currentAnim);
          }
        } else {
          this.currentFrame = next;
          this.drawFrame(next);
        }
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /**
   * 像素级透明穿透 + head/body 热区检测
   */
  hitTest(clientX, clientY) {
    if (!this.active || !this.currentImg) return { hit: false, region: null };
    const rect = this.canvas.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return { hit: false, region: null };
    }

    const cw = this.canvas.width;
    const ch = this.canvas.height;
    // canvas 样式用 object-fit: contain，计算实际映射坐标
    const scale = Math.min(rect.width / cw, rect.height / ch);
    const drawW = cw * scale;
    const drawH = ch * scale;
    const drawLeft = rect.left + (rect.width - drawW) / 2;
    const drawTop = rect.bottom - drawH;

    if (
      clientX < drawLeft ||
      clientX > drawLeft + drawW ||
      clientY < drawTop ||
      clientY > drawTop + drawH
    ) {
      return { hit: false, region: null };
    }

    let u = (clientX - drawLeft) / drawW;
    const v = (clientY - drawTop) / drawH;
    // 若外层容器做了水平镜像（向右走），映射回源像素坐标
    if (this.facing === -1) u = 1 - u;

    const px = Math.min(cw - 1, Math.max(0, Math.floor(u * cw)));
    const py = Math.min(ch - 1, Math.max(0, Math.floor(v * ch)));

    try {
      const alpha = this.ctx.getImageData(px, py, 1, 1).data[3];
      if (alpha <= 22) return { hit: false, region: null };
    } catch (_) {
      return { hit: true, region: 'body' };
    }

    // 检查命中哪个热区 (head / body)
    let hitRegion = 'body';
    const sorted = [...this.regions].sort((a, b) => (a.priority || 0) - (b.priority || 0));
    for (const r of sorted) {
      if (!r.enabled) continue;
      if (u >= r.x && u <= r.x + r.width && v >= r.y && v <= r.y + r.height) {
        hitRegion = r.id;
        break;
      }
    }
    return { hit: true, region: hitRegion };
  }
}

window.SpriteSheetEngine = SpriteSheetEngine;
