/**
 * Gemini 哈吉咪绿幕自动抠图 + 去绿溢色(Despill) + 统一尺寸对齐 + 托盘图标生成脚本
 * 使用方式: node scripts/process-sprites.js
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'assets', 'raw');
const SPRITES_DIR = path.join(ROOT, 'assets', 'sprites');

/**
 * 边缘 Flood-Fill + 封闭强绿洞清理 + 边缘抗锯齿与 Despill 去绿边
 */
async function removeGreenScreen(inputPath, outputPath, targetWidth, targetHeight) {
  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const total = width * height;
  const buf = Buffer.from(data);

  // visited: 0 = 前景, 1 = 已确认绿幕背景
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBorderGreen = (idx) => {
    const o = idx * 4;
    const r = buf[o];
    const g = buf[o + 1];
    const b = buf[o + 2];
    const maxRB = r > b ? r : b;
    const gExcess = g - maxRB;
    return g > 85 && gExcess > 22 && g > r * 1.12 && g > b * 1.12;
  };

  const isCoreGreenHole = (idx) => {
    const o = idx * 4;
    const r = buf[o];
    const g = buf[o + 1];
    const b = buf[o + 2];
    const maxRB = r > b ? r : b;
    const gExcess = g - maxRB;
    // 非常纯正的荧光绿才作为封闭空洞种子，绝不伤人物
    return g > 145 && gExcess > 58 && g > r * 1.4 && g > b * 1.4;
  };

  const enqueue = (idx) => {
    if (bgMask[idx] === 0) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  // 1. 从四条外边播种
  for (let x = 0; x < width; x++) {
    const top = x;
    const bot = (height - 1) * width + x;
    if (isBorderGreen(top)) enqueue(top);
    if (isBorderGreen(bot)) enqueue(bot);
  }
  for (let y = 0; y < height; y++) {
    const left = y * width;
    const right = y * width + (width - 1);
    if (isBorderGreen(left)) enqueue(left);
    if (isBorderGreen(right)) enqueue(right);
  }

  // BFS 扩展外背景
  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;

    if (x > 0 && bgMask[cur - 1] === 0 && isBorderGreen(cur - 1)) enqueue(cur - 1);
    if (x < width - 1 && bgMask[cur + 1] === 0 && isBorderGreen(cur + 1)) enqueue(cur + 1);
    if (y > 0 && bgMask[cur - width] === 0 && isBorderGreen(cur - width)) enqueue(cur - width);
    if (y < height - 1 && bgMask[cur + width] === 0 && isBorderGreen(cur + width)) enqueue(cur + width);
  }

  // 2. 扫描双腿/手臂/发丝间隙的纯绿幕封闭空洞并扩展
  head = 0;
  tail = 0;
  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 0 && isCoreGreenHole(i)) {
      enqueue(i);
    }
  }
  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;

    const isHoleEdge = (idx) => {
      const o = idx * 4;
      const r = buf[o], g = buf[o + 1], b = buf[o + 2];
      const maxRB = r > b ? r : b;
      return g > 95 && (g - maxRB) > 26 && g > r * 1.15 && g > b * 1.15;
    };

    if (x > 0 && bgMask[cur - 1] === 0 && isHoleEdge(cur - 1)) enqueue(cur - 1);
    if (x < width - 1 && bgMask[cur + 1] === 0 && isHoleEdge(cur + 1)) enqueue(cur + 1);
    if (y > 0 && bgMask[cur - width] === 0 && isHoleEdge(cur - width)) enqueue(cur - width);
    if (y < height - 1 && bgMask[cur + width] === 0 && isHoleEdge(cur + width)) enqueue(cur + width);
  }

  // 3. 将确认的绿幕背景置全透明
  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) {
      const o = i * 4;
      buf[o] = 0;
      buf[o + 1] = 0;
      buf[o + 2] = 0;
      buf[o + 3] = 0;
    }
  }

  // 4. 计算离透明背景的 3px 边缘带，做抗锯齿平滑 + 强力 Green Despill
  const dist = new Uint8Array(total);
  dist.fill(255);
  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) dist[i] = 0;
  }
  for (let pass = 1; pass <= 3; pass++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (dist[i] !== 255) continue;
        if (
          (x > 0 && dist[i - 1] === pass - 1) ||
          (x < width - 1 && dist[i + 1] === pass - 1) ||
          (y > 0 && dist[i - width] === pass - 1) ||
          (y < height - 1 && dist[i + width] === pass - 1)
        ) {
          dist[i] = pass;
        }
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (bgMask[i] === 1) continue;
    const d = dist[i];
    const o = i * 4;
    const r = buf[o];
    const g = buf[o + 1];
    const b = buf[o + 2];
    const maxRB = r > b ? r : b;
    const gExcess = g - maxRB;

    if (d <= 3 && gExcess > 0) {
      // 边缘半透明过渡（距离 1px 强收敛，2~3px 轻柔去溢色）
      if (d === 1 && gExcess > 6) {
        const ratio = Math.max(0, Math.min(1, 1 - (gExcess - 4) / 28));
        buf[o + 3] = Math.round(buf[o + 3] * ratio);
      } else if (d === 2 && gExcess > 14) {
        const ratio = Math.max(0, Math.min(1, 1 - (gExcess - 12) / 36));
        buf[o + 3] = Math.round(buf[o + 3] * ratio);
      }
      // Despill: 把溢出的绿光压回到 max(R,B) 与 (R+B)/2 之间，彻底消除绿边
      const avgRB = (r + b) * 0.5;
      const targetG = Math.round(maxRB * 0.7 + avgRB * 0.3);
      if (g > targetG) {
        buf[o + 1] = targetG;
      }
      if (buf[o + 3] < 12) {
        buf[o] = buf[o + 1] = buf[o + 2] = buf[o + 3] = 0;
      }
    } else if (gExcess > 18 && g > 110) {
      // 内部残余绿反光轻度去溢色（发丝缝隙等）
      buf[o + 1] = Math.round(maxRB + gExcess * 0.15);
    }
  }

  // 5. 清理孤立噪点小像素（周围 8 邻域超过 6 个全透明的孤点）
  const cleaned = Buffer.from(buf);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (buf[i * 4 + 3] === 0) continue;
      let emptyNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (buf[((y + dy) * width + (x + dx)) * 4 + 3] < 20) emptyNeighbors++;
        }
      }
      if (emptyNeighbors >= 7) {
        cleaned[i * 4 + 3] = 0;
      }
    }
  }

  // 6. 查找紧密包围盒并居中底部对齐输出
  let minX = width, minY = height, maxX = 0, maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cleaned[(y * width + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    throw new Error(`抠图后内容为空: ${inputPath}`);
  }

  const pad = 6;
  const cropLeft = Math.max(0, minX - pad);
  const cropTop = Math.max(0, minY - pad);
  const cropW = Math.min(width - cropLeft, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(height - cropTop, maxY - minY + 1 + pad * 2);

  const innerW = targetWidth - 16;
  const innerH = targetHeight - 16;
  const scale = Math.min(innerW / cropW, innerH / cropH);
  const resizedW = Math.max(1, Math.round(cropW * scale));
  const resizedH = Math.max(1, Math.round(cropH * scale));

  const croppedBuf = await sharp(cleaned, { raw: { width, height, channels: 4 } })
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize(resizedW, resizedH, { kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const leftOffset = Math.round((targetWidth - resizedW) / 2);
  const topOffset = targetHeight - resizedH - 6; // 统一脚底对齐

  await sharp({
    create: {
      width: targetWidth,
      height: targetHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite([{ input: croppedBuf, left: leftOffset, top: Math.max(4, topOffset) }])
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  console.log(`[OK] ${path.basename(inputPath)} -> ${path.relative(ROOT, outputPath)} (${resizedW}x${resizedH} in ${targetWidth}x${targetHeight})`);
}

function buildIcoFromPngBuffers(entries) {
  // 标准 Windows ICO 头 (6 bytes) + 目录项 (16 bytes * N) + PNG 数据
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  let offset = 6 + entries.length * 16;
  for (const { size, buf } of entries) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2);
    dir.writeUInt8(0, 3);
    dir.writeUInt16LE(1, 4);
    dir.writeUInt16LE(32, 6);
    dir.writeUInt32LE(buf.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    offset += buf.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...entries.map((e) => e.buf)]);
}

async function generateIcons() {
  const smallIdle = path.join(SPRITES_DIR, 'small', 'idle.png');
  if (!fs.existsSync(smallIdle)) return;

  const meta = await sharp(smallIdle).metadata();
  // 截取小猫猫呆萌大头区域做托盘/应用图标
  const size = Math.min(meta.width, Math.round(meta.height * 0.68));
  const left = Math.round((meta.width - size) / 2);
  const top = Math.max(0, Math.round(meta.height * 0.04));

  const headBuf = await sharp(smallIdle)
    .extract({ left, top, width: size, height: size })
    .png()
    .toBuffer();

  const png256 = await sharp(headBuf).resize(256, 256, { kernel: 'lanczos3' }).png().toBuffer();
  const png48 = await sharp(headBuf).resize(48, 48, { kernel: 'lanczos3' }).png().toBuffer();
  const png32 = await sharp(headBuf).resize(32, 32, { kernel: 'lanczos3' }).png().toBuffer();
  const png16 = await sharp(headBuf).resize(16, 16, { kernel: 'lanczos3' }).png().toBuffer();

  fs.writeFileSync(path.join(ROOT, 'assets', 'icon.png'), png256);
  fs.writeFileSync(path.join(ROOT, 'assets', 'tray-icon.png'), png32);
  fs.writeFileSync(
    path.join(ROOT, 'assets', 'app.ico'),
    buildIcoFromPngBuffers([
      { size: 16, buf: png16 },
      { size: 32, buf: png32 },
      { size: 48, buf: png48 },
      { size: 256, buf: png256 }
    ])
  );
  fs.writeFileSync(
    path.join(ROOT, 'assets', 'tray.ico'),
    buildIcoFromPngBuffers([
      { size: 16, buf: png16 },
      { size: 32, buf: png32 }
    ])
  );

  console.log('[OK] 已生成应用图标 icon.png / app.ico 与托盘图标 tray-icon.png / tray.ico');
}

async function main() {
  const jobs = [
    // 小猫猫 (360x360 Retina 画布)
    { raw: 'small_idle', out: ['small', 'idle.png'], w: 360, h: 360 },
    { raw: 'small_happy', out: ['small', 'happy.png'], w: 360, h: 360 },
    { raw: 'small_hiss', out: ['small', 'hiss.png'], w: 360, h: 360 },
    { raw: 'small_drag', out: ['small', 'drag.png'], w: 360, h: 360 },
    { raw: 'small_sleep', out: ['small', 'sleep.png'], w: 360, h: 360 },
    { raw: 'small_type', out: ['small', 'type.png'], w: 360, h: 360 },
    // 大猫猫 (420x560 Retina 画布)
    { raw: 'big_idle', out: ['big', 'idle.png'], w: 420, h: 560 },
    { raw: 'big_happy', out: ['big', 'happy.png'], w: 420, h: 560 },
    { raw: 'big_hiss', out: ['big', 'hiss.png'], w: 420, h: 560 },
    { raw: 'big_drag', out: ['big', 'drag.png'], w: 420, h: 560 },
    { raw: 'big_sleep', out: ['big', 'sleep.png'], w: 420, h: 560 },
    { raw: 'big_type', out: ['big', 'type.png'], w: 420, h: 560 }
  ];

  const rawFiles = fs.existsSync(RAW_DIR) ? fs.readdirSync(RAW_DIR) : [];
  for (const job of jobs) {
    const match = rawFiles.find((f) => f.startsWith(job.raw + '.') || f.startsWith(job.raw + '_'));
    if (!match) {
      console.warn(`[SKIP] 找不到原始文件: ${job.raw}`);
      continue;
    }
    const inPath = path.join(RAW_DIR, match);
    const outPath = path.join(SPRITES_DIR, ...job.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    await removeGreenScreen(inPath, outPath, job.w, job.h);
  }

  await generateIcons();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
