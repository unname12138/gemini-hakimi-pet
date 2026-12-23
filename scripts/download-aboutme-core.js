/**
 * 从 hunmer/aboutme-pets 并发下载 Gemini 动作包核心高频动画到本地缓存
 * 用法:
 *   node scripts/download-aboutme-core.js         # 下载核心 28 个高频动作（开箱丝滑）
 *   node scripts/download-aboutme-core.js --all   # 下载全部 100 个动作
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PACK_DIR = path.join(ROOT, 'assets', 'aboutme-gemini');
const SPRITE_DIR = path.join(PACK_DIR, 'spritesheet');
const BASE_URL = 'https://raw.githubusercontent.com/hunmer/aboutme-pets/main/pets/gemini';

const CORE_IDS = [
  // 基础必备
  '待机呼吸休闲',
  '螃蟹走路',
  '原地左转奔跑',
  '原地漂浮踏步',
  '被鼠标拖拽悬空反馈',
  '原地重力下蹲压缩',
  // 交互回应 & 情绪
  '点击回应-开心跃动',
  '点击回应-害羞惊讶',
  '点击回应-傲娇生气',
  '点击回应-元气挥手',
  '猫耳娘屈膝礼仪',
  '被吓一跳',
  // AI 思考 / 聊天 / 屏幕观察 / 敲键盘
  '工作状态-思考冒泡',
  '深度思考碎碎念',
  '碎碎念-对屏碎碎念',
  '工作状态-原地踱步张望',
  '写代码',
  '工作状态-忙碌点按',
  '原地敲击桌面互动',
  '工作状态-雀跃庆祝',
  // 日常活人感随机行为
  '超大伸懒腰',
  '哈欠连天',
  '原地小憩沉眠',
  '打瞌睡被惊醒',
  '悠闲哼歌',
  '用蓬松紫色猫尾拍打地面',
  '偷吃零食被抓住',
  '吃Token',
  '碎碎念-发呆碎碎念',
  '是啊，吃什么',
  '优雅猫耳娘舞',
  '玩游戏气急败坏'
];

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10240) {
    return { status: 'cached', size: fs.statSync(dest).size };
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  return { status: 'downloaded', size: buf.length };
}

async function main() {
  const downloadAll = process.argv.includes('--all');
  const manifest = JSON.parse(fs.readFileSync(path.join(PACK_DIR, 'manifest.json'), 'utf8'));
  const actions = JSON.parse(fs.readFileSync(path.join(PACK_DIR, 'actions.json'), 'utf8'));

  const allMap = new Map();
  for (const item of [...manifest.animations, ...actions.animations]) {
    if (!allMap.has(item.id)) allMap.set(item.id, item);
  }

  const targets = downloadAll
    ? Array.from(allMap.keys())
    : CORE_IDS.filter((id) => allMap.has(id));

  console.log(`准备下载 ${targets.length} 个 Gemini 透明 WebP 精灵表动画...`);
  let done = 0;
  let totalBytes = 0;
  const concurrency = 6;
  let idx = 0;

  async function worker() {
    while (idx < targets.length) {
      const id = targets[idx++];
      const anim = allMap.get(id);
      const rel = anim.sources?.webp;
      if (!rel) continue;
      const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
      const url = `${BASE_URL}/${encodedRel}`;
      const dest = path.join(PACK_DIR, rel);
      try {
        const r = await downloadFile(url, dest);
        done++;
        totalBytes += r.size;
        console.log(`[${done}/${targets.length}] ${r.status.toUpperCase()} ${id} (${(r.size / 1024).toFixed(0)} KB)`);
      } catch (err) {
        console.error(`[FAIL] ${id}: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  console.log(`完成！成功就绪 ${done}/${targets.length} 个动作，总大小 ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
