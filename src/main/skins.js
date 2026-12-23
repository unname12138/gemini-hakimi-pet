const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const STATES = ['idle', 'happy', 'hiss', 'drag', 'sleep', 'type'];
const EXTS = ['.gif', '.png', '.webp', '.jpg', '.jpeg'];

/**
 * 解析大小形态各状态素材路径：
 * 优先查找用户自定义目录 skins/{small|big}/{state}.{gif|png|webp|jpg}
 * 未覆盖则回退到内置 assets/sprites/{small|big}/{state}.png
 */
function resolveSprites(rootDir) {
  const result = { small: {}, big: {} };
  const customRoot = path.join(rootDir, 'skins');
  const builtinRoot = path.join(rootDir, 'assets', 'sprites');

  for (const form of ['small', 'big']) {
    for (const state of STATES) {
      let found = null;
      // 1. 先检查用户自定义换肤目录
      for (const ext of EXTS) {
        const p = path.join(customRoot, form, `${state}${ext}`);
        if (fs.existsSync(p)) {
          found = p;
          break;
        }
      }
      // 2. 回退内置精绘素材
      if (!found) {
        const builtinPath = path.join(builtinRoot, form, `${state}.png`);
        if (fs.existsSync(builtinPath)) {
          found = builtinPath;
        }
      }
      // 3. 兜底回退 idle
      if (!found) {
        const fallback = path.join(builtinRoot, form, 'idle.png');
        if (fs.existsSync(fallback)) found = fallback;
      }
      result[form][state] = found ? pathToFileURL(found).href : '';
    }
  }
  return result;
}

function ensureSkinsGuide(rootDir) {
  const skinsDir = path.join(rootDir, 'skins');
  fs.mkdirSync(path.join(skinsDir, 'small'), { recursive: true });
  fs.mkdirSync(path.join(skinsDir, 'big'), { recursive: true });
  const guidePath = path.join(skinsDir, 'README.txt');
  if (!fs.existsSync(guidePath)) {
    fs.writeFileSync(
      guidePath,
      [
        '=== 哈吉咪桌面宠物 · 自定义换肤说明 ===',
        '',
        '如果你想把任意状态替换成自己收藏的猫猫 PNG/GIF，只需把图片放进对应目录即可：',
        '  skins/small/  -> 小猫猫形态',
        '  skins/big/    -> 大猫猫形态',
        '',
        '支持的文件名（支持 .gif / .png / .webp）：',
        '  idle.png  (或 idle.gif)  - 默认待机 / 巡逻',
        '  happy.png                - 开心星星眼 / 夸夸 / 吃零食',
        '  hiss.png                 - 炸毛哈气',
        '  drag.png                 - 被拎起拖拽',
        '  sleep.png                - 打盹睡觉',
        '  type.png                 - 敲键盘拍桌联动',
        '',
        '放好后在设置面板点击「重新加载皮肤」或重启哈吉咪即可生效！',
        '删掉自定义图片就会自动恢复内置星穹精绘版哈吉咪~'
      ].join('\r\n'),
      'utf-8'
    );
  }
}

module.exports = { resolveSprites, ensureSkinsGuide };
