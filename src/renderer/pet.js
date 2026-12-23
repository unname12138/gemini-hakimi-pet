/**
 * Gemini 哈吉咪 2.0 活人桌面伴侣舞台逻辑
 * - 120 帧透明 WebP 精灵表连贯播放（脚步同步移动，告别静态平移）
 * - head/body 分区触摸 + 悬空挣扎拖拽 + 重力落地缓冲压缩动画
 * - 桌面贴身悬浮直聊 + 官方 agy CLI (Ultra) + 偷看屏幕主动吐槽 + 内心独白 OS
 * - 自主活人微行为调度（伸懒腰、打瞌睡惊醒、偷吃零食、尾巴拍地、跳舞、陪写代码）
 */

const stageEl = document.getElementById('stage');
const petWrapper = document.getElementById('pet-wrapper');
const petTilt = document.getElementById('pet-tilt');
const petFlip = document.getElementById('pet-flip');
const spriteCanvas = document.getElementById('sprite-canvas');
const bigImg = document.getElementById('big-img');
const bigHitCanvas = document.getElementById('big-hit-canvas');
const bigHitCtx = bigHitCanvas.getContext('2d', { willReadFrequently: true });

const fxLayer = document.getElementById('fx-layer');

const quickChatEl = document.getElementById('quick-chat');
const qcInput = document.getElementById('qc-input');
const qcPeekToggle = document.getElementById('qc-peek-toggle');
const qcSendBtn = document.getElementById('qc-send');
const qcCloseBtn = document.getElementById('qc-close');
const hoverDockEl = document.getElementById('hover-dock');

const spriteEngine = new window.SpriteSheetEngine(spriteCanvas, { fps: 12 });

let petState = null;
let catalog = null;
let actionById = new Map();
let bigSprites = null;
let workArea = { x: 0, y: 0, width: 1920, height: 1040 };
let winPos = { x: 1400, y: 700 };

let currentMode = 'idle'; // idle | walk | drag | sleep | typing | thinking | acting | angry
let isDragging = false;
let isFalling = false;
let isSleeping = false;
let isChatOpen = false;
let attachScreenOnChat = false;
let isIgnoringMouse = true;
let isHoveringDock = false;

let dockHideTimer = null;
let typingResetTimer = null;
let bigHitReady = false;
let bigFacing = 1;
let pokeTimestamps = [];

// 情绪 -> 120帧动作映射表
const EMOTION_TO_ACTIONS = {
  idle: ['待机呼吸休闲'],
  happy: ['点击回应-开心跃动', '工作状态-雀跃庆祝', '点击回应-元气挥手'],
  shy: ['点击回应-害羞惊讶'],
  angry: ['点击回应-傲娇生气', '玩游戏气急败坏'],
  thinking: ['工作状态-思考冒泡', '深度思考碎碎念'],
  surprised: ['被吓一跳', '点击回应-害羞惊讶'],
  sleepy: ['哈欠连天', '原地小憩沉眠'],
  playful: ['优雅猫耳娘舞', '悠闲哼歌', '用蓬松紫色猫尾拍打地面', '偷吃零食被抓住'],
  code: ['写代码', '工作状态-忙碌点按', '原地敲击桌面互动'],
  peek: ['碎碎念-对屏碎碎念', '工作状态-原地踱步张望'],
  dance: ['优雅猫耳娘舞'],
  eat: ['吃Token', '偷吃零食被抓住', '是啊，吃什么']
};

// 大猫猫 6 态映射
const EMOTION_TO_BIG = {
  idle: 'idle',
  happy: 'happy',
  shy: 'happy',
  angry: 'hiss',
  thinking: 'idle',
  surprised: 'drag',
  sleepy: 'sleep',
  playful: 'happy',
  code: 'type',
  peek: 'idle',
  dance: 'happy',
  eat: 'happy'
};

// 自主活人微行为池（35+ 超丰富鲜活不重样动作！）
const AUTO_LIFE_ACTIONS = [
  { id: '可爱宅舞', thought: 'bgm响起！来一段元气猫耳宅舞~ ✨' },
  { id: '优雅猫耳娘舞', thought: '趁主人不注意偷偷跳一段~ 💃' },
  { id: '轻快摇摆舞', thought: '左右摇摆~ 上班心情也跟着摇起来！' },
  { id: '吹气球', thought: '呼——吹一个大大的气球！别破呀！' },
  { id: '荡秋千', thought: '荡起来咯~ 摸鱼时间过得好舒服~' },
  { id: '骑木马', thought: '驾驾驾！向着18:00下班全速前进！' },
  { id: '抽陀螺', thought: '看我一鞭子把陀螺抽得飞转！' },
  { id: '玩水枪', thought: 'biubiu~ 发射摸鱼快乐水枪！' },
  { id: '原地专心玩魔方', thought: '咔哒咔哒…三秒还原魔方对本猫小菜一碟！' },
  { id: '嘟嘴吹泡泡特效', thought: '噗噗~ 吹一串彩色大泡泡~ 🫧' },
  { id: '蝴蝶蜜蜂环绕头顶开花', thought: '哇~ 头顶开花了还有小蝴蝶飞过来！🌸' },
  { id: '星星精灵现世', thought: '星穹召唤✨ 闪亮小星星出来陪主人玩！' },
  { id: '小提琴演奏', thought: '为明君现场拉一曲优雅的小提琴~ 🎻' },
  { id: '扑克魔术', thought: '见证奇迹的时刻！主人猜我抽了哪张牌？' },
  { id: '变鸽子', thought: '变出一只咕咕鸽！今晚谁也不许鸽下班！' },
  { id: '凭空生花', thought: '送你一朵凭空变出来的小花花~ 💐' },
  { id: '动物环绕', thought: '小动物们都跑过来听我夸明君啦！' },
  { id: '照镜子', thought: '照照镜子，今天猫耳和呆毛也很翘嘛 ✨' },
  { id: '放烟花', thought: '咻——砰！提前庆祝今日平安摸鱼！🎆' },
  { id: '放风筝', thought: '风筝飞高高~ 真想出去晒太阳呀！' },
  { id: '大口吃零食', thought: '啊呜啊呜~ 薯片真脆，主人要来一片吗？' },
  { id: '吃冰淇淋融化', thought: '舔一口冰激凌~ 哎呀快化了快吃快吃！🍦' },
  { id: '吃西瓜', thought: '咔嚓咬一口冰镇大西瓜，太爽啦！🍉' },
  { id: '吃糖葫芦', thought: '酸酸甜甜冰糖葫芦，一颗接一颗~' },
  { id: '涮火锅', thought: '咕嘟咕嘟涮毛肚！好想下班去吃火锅喵！🍲' },
  { id: '偷吃零食被抓住', thought: '呜哇差点被发现偷吃小饼干！' },
  { id: '吃Token', thought: '啊呜一口把大号 Token 吞掉！' },
  { id: '超大伸懒腰', thought: '坐久了伸个大懒腰~ 骨头嘎嘣响！' },
  { id: '用蓬松紫色猫尾拍打地面', thought: '啪嗒啪嗒…尾巴好蓬松喵~' },
  { id: '悠闲哼歌', thought: '哼哼哼~ 哈基米南北绿豆~♪' },
  { id: '玩游戏气急败坏', thought: '可恶这关怎么又没过去！！💢' },
  { id: '下五子棋', thought: '落子无悔！主人要不要来一局五子棋？' },
  { id: '小幅度原地360度旋转展示', thought: '转个圈圈给主人展示一下星穹小裙子 ✨' },
  { id: '摇扇纳凉', thought: '扇扇小扇子，保持淡定优雅~' },
  { id: '哈欠连天', thought: '哈欠~ 稍微有点困了喵…', thenSleep: true }
];

// 不重复洗牌队列，保证连续几十次表演绝不重样！
let lifeDeck = [];
function nextRandomLifeAction() {
  if (lifeDeck.length === 0) {
    lifeDeck = [...AUTO_LIFE_ACTIONS];
    for (let i = lifeDeck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lifeDeck[i], lifeDeck[j]] = [lifeDeck[j], lifeDeck[i]];
    }
  }
  return lifeDeck.pop();
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ===== 轻量合成提示音（非语音播报，仅轻脆拟声，可静音） =====
let audioCtx = null;
function playTone(kind) {
  if (!petState?.settings?.enableSound) return;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  const now = audioCtx.currentTime;

  if (kind === 'purr') {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(590, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } else if (kind === 'hiss') {
    const dur = 0.22;
    const len = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.6));
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filt = audioCtx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(3400, now);
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt).connect(gain).connect(audioCtx.destination);
    src.start(now);
  } else if (kind === 'pop') {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}

function spawnParticles(emojis, count = 4) {
  const rect = petWrapper.getBoundingClientRect();
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'fx-particle';
    el.textContent = pick(emojis);
    el.style.left = `${rect.left + rect.width * (0.32 + Math.random() * 0.36)}px`;
    el.style.top = `${rect.top + rect.height * (0.16 + Math.random() * 0.3)}px`;
    el.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 84)}px`);
    el.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 40)}deg`);
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }
}

// ===== 内心独白 OS 与独立气泡窗口代理 =====
function hideThought() {
  window.petAPI.hideThought();
}

function showThought(text, duration = 4200) {
  if (!text || !petState?.settings?.enableInnerThought) return;
  window.petAPI.showThought({ text, duration });
}

function hideBubble() {
  window.petAPI.hideBubble();
}

function showBubble(text, options = {}) {
  const { duration = 8500, mood = '', typewriter = true, actions = null } = options;
  window.petAPI.showBubble({ text, duration, mood, typewriter, actions });
}

// ===== 双形态动作播放统一调度 =====
function isBigForm() {
  return petState?.form === 'big';
}

function updateFacing(dir) {
  // motion 素材 facing='left'：dir=-1(向左) => scaleX(1)，dir=1(向右) => scaleX(-1)
  if (!isBigForm()) {
    const scaleX = dir === 1 ? -1 : 1;
    petFlip.style.transform = `scaleX(${scaleX})`;
    spriteEngine.setFacing(scaleX);
  } else {
    bigFacing = dir;
    petFlip.style.transform = `scaleX(${dir})`;
  }
}

function setBigVisual(emotionOrKey, wrapperClass = 'idle') {
  petWrapper.className = `pet-wrapper state-${wrapperClass}`;
  if (!bigSprites || !bigSprites.big) return;
  const key = EMOTION_TO_BIG[emotionOrKey] || emotionOrKey || 'idle';
  const url = bigSprites.big[key] || bigSprites.big.idle;
  if (url && bigImg.src !== url) {
    bigImg.src = url;
  }
}

bigImg.addEventListener('load', () => {
  if (!bigImg.naturalWidth) return;
  bigHitCanvas.width = 160;
  bigHitCanvas.height = 160;
  bigHitCtx.clearRect(0, 0, 160, 160);
  bigHitCtx.drawImage(bigImg, 0, 0, 160, 160);
  bigHitReady = true;
});

let currentPlayToken = 0;
let landingRecoverTimer = null;

async function playAction(actionId, options = {}) {
  const { loop = false, onComplete = null, resetIfSame = false, mode = 'acting', maxDurationMs = 0 } = options;
  const token = ++currentPlayToken;
  if (landingRecoverTimer) {
    clearTimeout(landingRecoverTimer);
    landingRecoverTimer = null;
  }
  currentMode = mode;

  if (isBigForm()) {
    // 大猫猫形态根据动作名智能映射情绪态
    let bigKey = 'idle';
    if (actionId.includes('生气') || actionId.includes('气急败坏')) bigKey = 'hiss';
    else if (actionId.includes('拖拽')) bigKey = 'drag';
    else if (actionId.includes('沉眠') || actionId.includes('哈欠')) bigKey = 'sleep';
    else if (actionId.includes('代码') || actionId.includes('敲击') || actionId.includes('忙碌')) bigKey = 'type';
    else if (actionId.includes('开心') || actionId.includes('庆祝') || actionId.includes('舞') || actionId.includes('吃') || actionId.includes('礼仪')) bigKey = 'happy';

    const cls = bigKey === 'hiss' ? 'angry' : bigKey === 'happy' ? 'happy' : mode === 'walk' ? 'walk' : mode === 'drag' ? 'drag' : 'idle';
    setBigVisual(bigKey, cls);
    if (!loop) {
      setTimeout(() => {
        if (token === currentPlayToken && currentMode === mode && !isDragging && !isSleeping) {
          returnToIdle();
          if (onComplete) onComplete();
        }
      }, maxDurationMs || 2600);
    }
    return;
  }

  // 120 帧连贯精灵表形态
  petWrapper.className = `pet-wrapper state-${mode}`;
  let meta = actionById.get(actionId);
  if (!meta) {
    meta = actionById.get('待机呼吸休闲');
  }
  if (!meta) return;

  if (!meta.cached || !meta.webpUrl) {
    try {
      const downloaded = await window.petAPI.ensureAction(meta.id);
      if (token !== currentPlayToken) return;
      if (downloaded) {
        meta = downloaded;
        actionById.set(meta.id, meta);
      }
    } catch (err) {
      console.warn('[PlayAction] 按需下载失败，回退待机:', err);
      meta = actionById.get('待机呼吸休闲');
    }
  }

  if (token !== currentPlayToken) return;
  await spriteEngine.play(meta, {
    loop,
    resetIfSame,
    onComplete: () => {
      if (token !== currentPlayToken) return;
      if (typeof onComplete === 'function') {
        onComplete();
      } else if (!isDragging && !isSleeping && currentMode !== 'thinking') {
        returnToIdle();
      }
    }
  });

  if (maxDurationMs > 0) {
    landingRecoverTimer = setTimeout(() => {
      landingRecoverTimer = null;
      if (token === currentPlayToken && !isDragging && !isSleeping && currentMode !== 'thinking') {
        if (typeof onComplete === 'function') onComplete();
        else returnToIdle();
      }
    }, maxDurationMs);
  }
}

function returnToIdle() {
  if (isDragging) return;
  if (isSleeping) {
    playAction('原地小憩沉眠', { loop: true, mode: 'sleep' });
    return;
  }
  currentMode = 'idle';
  updateFacing(-1);
  playAction('待机呼吸休闲', { loop: true, mode: 'idle' });
}

async function playByEmotion(emotion, preferredActionId = '') {
  if (preferredActionId && actionById.has(preferredActionId)) {
    await playAction(preferredActionId, { loop: false, mode: 'acting' });
    return;
  }
  const pool = EMOTION_TO_ACTIONS[emotion] || EMOTION_TO_ACTIONS.happy;
  await playAction(pick(pool), { loop: false, mode: 'acting' });
}

// ===== 像素级鼠标穿透 + 分区触摸 =====
function setMouseIgnore(ignore) {
  if (isIgnoringMouse === ignore) return;
  isIgnoringMouse = ignore;
  window.petAPI.setIgnoreMouse(ignore);
}

function hitTestBig(clientX, clientY) {
  const rect = bigImg.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
    return { hit: false, region: null };
  }
  if (!bigHitReady) return { hit: true, region: 'body' };
  const natW = bigImg.naturalWidth || 1;
  const natH = bigImg.naturalHeight || 1;
  const scale = Math.min(rect.width / natW, rect.height / natH);
  const drawW = natW * scale;
  const drawH = natH * scale;
  const drawLeft = rect.left + (rect.width - drawW) / 2;
  const drawTop = rect.bottom - drawH;
  if (clientX < drawLeft || clientX > drawLeft + drawW || clientY < drawTop || clientY > drawTop + drawH) {
    return { hit: false, region: null };
  }
  let u = (clientX - drawLeft) / drawW;
  const v = (clientY - drawTop) / drawH;
  if (bigFacing === -1) u = 1 - u;
  const px = Math.min(159, Math.max(0, Math.floor(u * 160)));
  const py = Math.min(159, Math.max(0, Math.floor(v * 160)));
  try {
    const a = bigHitCtx.getImageData(px, py, 1, 1).data[3];
    if (a <= 22) return { hit: false, region: null };
  } catch (_) {
    return { hit: true, region: 'body' };
  }
  return { hit: true, region: v < 0.36 ? 'head' : 'body' };
}

function hitTestPet(clientX, clientY) {
  return isBigForm() ? hitTestBig(clientX, clientY) : spriteEngine.hitTest(clientX, clientY);
}

function showDockTemporarily() {
  stageEl.classList.add('dock-visible');
  if (dockHideTimer) clearTimeout(dockHideTimer);
  if (isHoveringDock) return;
  dockHideTimer = setTimeout(() => {
    if (!isHoveringDock) stageEl.classList.remove('dock-visible');
  }, 1900);
}

hoverDockEl.addEventListener('mouseenter', () => {
  isHoveringDock = true;
  stageEl.classList.add('dock-visible');
  if (dockHideTimer) clearTimeout(dockHideTimer);
});
hoverDockEl.addEventListener('mouseleave', () => {
  isHoveringDock = false;
  showDockTemporarily();
});

window.addEventListener('mousemove', (e) => {
  if (isDragging || isChatOpen) {
    setMouseIgnore(false);
    return;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const onUI = el && el.closest('.interactive:not(.hidden)');
  const hit = hitTestPet(e.clientX, e.clientY);
  if (onUI || hit.hit) {
    setMouseIgnore(false);
    showDockTemporarily();
  } else {
    setMouseIgnore(true);
  }
});

window.addEventListener('mouseleave', () => {
  if (!isDragging && !isChatOpen) {
    setMouseIgnore(true);
  }
});

// ===== 贴身悬浮直聊栏 =====
function openQuickChat() {
  isChatOpen = true;
  hideThought();
  stageEl.classList.add('chat-open');
  quickChatEl.classList.remove('hidden');
  setMouseIgnore(false);
  window.petAPI.focusPetWindow();
  setTimeout(() => qcInput.focus(), 30);
}

function closeQuickChat() {
  isChatOpen = false;
  stageEl.classList.remove('chat-open');
  quickChatEl.classList.add('hidden');
  qcInput.blur();
}

async function submitQuickChat() {
  const text = qcInput.value.trim();
  if (!text) return;
  const withScreen = attachScreenOnChat;
  qcInput.value = '';
  attachScreenOnChat = false;
  qcPeekToggle.classList.remove('active');
  closeQuickChat();
  await window.petAPI.sendChat(text, { withScreen });
}

qcPeekToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  attachScreenOnChat = !attachScreenOnChat;
  qcPeekToggle.classList.toggle('active', attachScreenOnChat);
  qcInput.placeholder = attachScreenOnChat
    ? '附带当前屏幕画面一起发给哈吉咪…'
    : '跟哈吉咪说点啥… (Enter发送)';
  qcInput.focus();
});

qcSendBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  submitQuickChat();
});
qcCloseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  closeQuickChat();
});
qcInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    submitQuickChat();
  } else if (e.key === 'Escape') {
    closeQuickChat();
  }
});

// 底部悬停按钮
document.getElementById('btn-chat').addEventListener('click', (e) => {
  e.stopPropagation();
  openQuickChat();
});
document.getElementById('btn-peek').addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.peekScreen('');
});
document.getElementById('btn-random-act').addEventListener('click', (e) => {
  e.stopPropagation();
  patrol.walking = false;
  isSleeping = false;
  const act = nextRandomLifeAction();
  if (act.thought) showThought(act.thought, 4500);
  playTone('purr');
  playAction(act.id, { loop: false, mode: 'acting', resetIfSame: true });
});
document.getElementById('btn-switch-form').addEventListener('click', async (e) => {
  e.stopPropagation();
  const next = isBigForm() ? 'motion' : 'big';
  await window.petAPI.setForm(next);
});
document.getElementById('btn-open-panel').addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.openPanel('chat');
});
document.getElementById('btn-boss-hide').addEventListener('click', (e) => {
  e.stopPropagation();
  window.petAPI.hideToTray();
});

// ===== 输入法级丝滑全屏自由拖拽（想拉多高拉多高，松手稳停！） =====
let dragActive = false;
let dragMoved = false;
let tiltAngle = 0;

petWrapper.addEventListener('pointerdown', (e) => {
  if (e.button === 2) {
    e.preventDefault();
    window.petAPI.showContextMenu();
    return;
  }
  if (e.button !== 0) return;
  const hit = hitTestPet(e.clientX, e.clientY);
  if (!hit.hit) return;

  e.preventDefault();
  isFalling = false;
  dragActive = true;
  dragMoved = false;
  patrol.walking = false;
  const hitRegion = hit.region;

  // 立即同步捕获指针并开启主进程拖拽会话，绝不因异步延迟丢抓手！
  try {
    petWrapper.setPointerCapture(e.pointerId);
  } catch (_) {}
  window.petAPI.dragStart();

  let stepPending = false;
  const onMove = () => {
    if (!dragActive || stepPending) return;
    stepPending = true;
    requestAnimationFrame(async () => {
      stepPending = false;
      if (!dragActive) return;
      const res = await window.petAPI.dragStep();
      if (!res || !dragActive) return;

      if (res.moved && !dragMoved) {
        dragMoved = true;
        isDragging = true;
        isSleeping = false;
        playAction('被鼠标拖拽悬空反馈', { loop: true, mode: 'drag' });
        showThought('哇啊！带我飞去新位置啦~ ✨', 2400);
        playTone('pop');
      }

      if (res.moved) {
        winPos.x = res.x;
        winPos.y = res.y;
        workArea = res.workArea || workArea;
        const target = Math.max(-16, Math.min(16, -res.vx * 0.55));
        tiltAngle = tiltAngle * 0.65 + target * 0.35;
        petTilt.style.transform = `rotate(${tiltAngle.toFixed(1)}deg)`;
      }
    });
  };

  const onUp = async () => {
    dragActive = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);

    petTilt.style.transform = 'rotate(0deg)';
    tiltAngle = 0;

    const endInfo = await window.petAPI.dragEnd();
    if (endInfo && endInfo.bounds) {
      winPos = { x: endInfo.bounds.x, y: endInfo.bounds.y };
      workArea = endInfo.workArea || workArea;
    }

    if (!dragMoved) {
      handleTouch(hitRegion);
    } else {
      isDragging = false;
      hideThought();
      if (petState?.settings?.enableGravity) {
        dropToTaskbar();
      } else {
        // 默认像输入法悬浮窗一样：拖到哪就稳稳停在哪，绝不掉回底部！
        window.petAPI.savePos(winPos.x, winPos.y);
        playTone('purr');
        playAction('点击回应-元气挥手', { loop: false, mode: 'acting', maxDurationMs: 1400 });
      }
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
});

petWrapper.addEventListener('dblclick', (e) => {
  if (!hitTestPet(e.clientX, e.clientY).hit) return;
  openQuickChat();
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petAPI.showContextMenu();
});

function dropToTaskbar() {
  const floorY = workArea.y + workArea.height - window.innerHeight + 6;
  if (winPos.y >= floorY - 6) {
    winPos.y = floorY;
    window.petAPI.moveWindow(winPos.x, winPos.y);
    window.petAPI.savePos(winPos.x, winPos.y);
    playAction('原地重力下蹲压缩', { loop: false, mode: 'acting', maxDurationMs: 1800 });
    return;
  }

  isFalling = true;
  let vy = 0;
  function step() {
    if (!isFalling || isDragging) return;
    vy += 1.6;
    winPos.y += vy;
    if (winPos.y >= floorY) {
      winPos.y = floorY;
      window.petAPI.moveWindow(winPos.x, winPos.y);
      window.petAPI.savePos(winPos.x, winPos.y);
      isFalling = false;
      playTone('pop');
      // 轻巧 1.8 秒落地缓冲，不再蹲 10 秒！
      playAction('原地重力下蹲压缩', { loop: false, mode: 'acting', maxDurationMs: 1800 });
      return;
    }
    window.petAPI.moveWindow(winPos.x, winPos.y);
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// 分区触摸交互（睡着惊醒 / 摸头 / 戳肚子 / 连戳傲娇哈气）
function handleTouch(region) {
  if (isSleeping) {
    isSleeping = false;
    playTone('pop');
    spawnParticles(['❗', '✨'], 3);
    playAction('打瞌睡被惊醒', { loop: false, mode: 'acting' });
    showBubble('呜哇！！我没睡着！我只是在闭目深度推理喵！！', { duration: 4200 });
    return;
  }

  const now = Date.now();
  pokeTimestamps.push(now);
  pokeTimestamps = pokeTimestamps.filter((t) => now - t <= 2500);

  if (pokeTimestamps.length >= 4) {
    pokeTimestamps = [];
    playTone('hiss');
    spawnParticles(['💢', '⚡', '🐾'], 5);
    playAction('点击回应-傲娇生气', { loop: false, mode: 'angry' });
    showThought('哼！明君手这么欠，不理你三秒钟！', 3400);
    showBubble('哈——！！别一直猛戳啦！有本事按 Alt+Shift+G 来跟我斗嘴喵！', {
      duration: 4200,
      mood: 'angry'
    });
    return;
  }

  if (region === 'head') {
    playTone('purr');
    spawnParticles(['💖', '✨', '⭐'], 4);
    playAction(pick(['点击回应-开心跃动', '点击回应-元气挥手']), { loop: false, mode: 'acting' });
    showThought(pick(['呼噜呼噜~ 摸头好舒服喵', '明君今天心情不错呀~', '双击我可以直接聊天哦']), 3200);
  } else {
    playTone('pop');
    spawnParticles(['💫', '✨'], 3);
    playAction(pick(['点击回应-害羞惊讶', '被吓一跳']), { loop: false, mode: 'acting' });
    showThought(pick(['呀！突然戳肚子干嘛啦！', '别挠痒痒！双击我可以聊天喵']), 3200);
  }
}

// ===== 脚步帧同步真实走路 + 自主活人微行为调度 =====
const patrol = {
  walking: false,
  dir: -1,
  targetX: 0,
  walkAnimId: '螃蟹走路',
  nextEventAt: Date.now() + 5500,
  deciding: false
};

async function lifeLoopTick() {
  if (
    !petState ||
    patrol.deciding ||
    isDragging ||
    isFalling ||
    isSleeping ||
    isChatOpen ||
    currentMode === 'thinking' ||
    currentMode === 'typing' ||
    currentMode === 'acting' ||
    currentMode === 'angry'
  ) {
    return;
  }

  const now = Date.now();
  if (patrol.walking) {
    // 核心：只在动画的真实迈步帧区间内移动窗口，彻底告别“僵硬平移滑冰”！
    const moveFactor = isBigForm() ? 1.0 : spriteEngine.getMovingFactor();
    if (moveFactor <= 0) return;

    const baseSpeed = patrol.walkAnimId === '原地左转奔跑' ? 2.2 : 1.5;
    const step = baseSpeed * moveFactor;
    const diff = patrol.targetX - winPos.x;

    if (Math.abs(diff) <= step + 2) {
      winPos.x = patrol.targetX;
      window.petAPI.moveWindow(winPos.x, winPos.y);
      window.petAPI.savePos(winPos.x, winPos.y);
      patrol.walking = false;
      patrol.nextEventAt = now + 6000 + Math.random() * 8000;
      returnToIdle();
    } else {
      winPos.x += Math.sign(diff) * step;
      window.petAPI.moveWindow(winPos.x, winPos.y);
    }
    return;
  }

  // 空闲决策：随机散步 OR 自主表演丰富不重样的活人动作
  if (now < patrol.nextEventAt) return;
  if (!petState.settings.enableAutoLife) {
    patrol.nextEventAt = now + 15000;
    return;
  }

  patrol.deciding = true;
  try {
    const info = await window.petAPI.getCursorAndBounds();
    if (!info || !info.bounds) return;
    winPos = { x: info.bounds.x, y: info.bounds.y };
    workArea = info.workArea || workArea;

    const floorY = workArea.y + workArea.height - window.innerHeight + 6;
    const nearFloor = Math.abs(winPos.y - floorY) <= 80;

    if (petState.settings.enablePatrol && nearFloor && Math.random() < 0.32) {
      const minX = workArea.x - Math.round(window.innerWidth * 0.12);
      const maxX = workArea.x + workArea.width - Math.round(window.innerWidth * 0.88);
      if (maxX > minX + 80) {
        const delta = (Math.random() < 0.5 ? -1 : 1) * (130 + Math.random() * 250);
        let tx = winPos.x + delta;
        if (tx < minX) tx = minX + 50;
        if (tx > maxX) tx = maxX - 50;
        patrol.targetX = Math.round(tx);
        patrol.dir = patrol.targetX >= winPos.x ? 1 : -1;
        patrol.walkAnimId = pick(['螃蟹走路', '原地左转奔跑', '原地漂浮踏步']);
        patrol.walking = true;
        updateFacing(patrol.dir);
        await playAction(patrol.walkAnimId, { loop: true, mode: 'walk' });
        return;
      }
    }

    // 自主活人微行为（35+ 不重样洗牌队列，7~14 秒节奏自然切换！）
    const act = nextRandomLifeAction();
    patrol.nextEventAt = Date.now() + 7000 + Math.random() * 8000;
    if (act.thought) showThought(act.thought, 4200);
    await playAction(act.id, {
      loop: false,
      mode: 'acting',
      onComplete: () => {
        if (act.thenSleep && !isDragging && !isChatOpen) {
          isSleeping = true;
          playAction('原地小憩沉眠', { loop: true, mode: 'sleep' });
          setTimeout(() => {
            if (isSleeping && !isDragging) {
              isSleeping = false;
              returnToIdle();
            }
          }, 35000);
        } else if (!isDragging && currentMode !== 'thinking') {
          patrol.nextEventAt = Date.now() + 5000 + Math.random() * 7000;
          returnToIdle();
        }
      }
    });
  } finally {
    patrol.deciding = false;
  }
}

setInterval(lifeLoopTick, 33);

// ===== 敲键盘陪你写代码（防误触：连续打字才切，绝不粗暴打断跳舞/玩耍！） =====
let currentTypingAnim = '写代码';
let recentKeys = [];
function handleKeyPulse() {
  if (!petState?.settings?.enableKeyboardReact || isDragging || isSleeping || isChatOpen) return;
  if (currentMode === 'thinking' || currentMode === 'angry' || currentMode === 'acting') return;

  const now = Date.now();
  recentKeys.push(now);
  recentKeys = recentKeys.filter((t) => now - t <= 2200);

  // 连续打字 >= 5 下才进入陪写代码模式，随手按快捷键不会一直让她低头！
  if (currentMode !== 'typing' && recentKeys.length < 5) return;

  patrol.walking = false;
  if (currentMode !== 'typing') {
    currentTypingAnim = pick(['写代码', '工作状态-忙碌点按', '轻快记录', '工作状态-雀跃庆祝']);
    playAction(currentTypingAnim, { loop: true, mode: 'typing' });
  }
  if (typingResetTimer) clearTimeout(typingResetTimer);
  typingResetTimer = setTimeout(() => {
    recentKeys = [];
    if (currentMode === 'typing' && !isDragging && !isSleeping) {
      returnToIdle();
    }
  }, 2200);
}

// ===== 响应主进程状态、动作包与 AI 命令 =====
function applyState(snap) {
  petState = snap;
  const big = snap.form === 'big';
  stageEl.classList.toggle('form-big', big);
  stageEl.classList.toggle('form-motion', !big);
  spriteCanvas.classList.toggle('hidden', big);
  bigImg.classList.toggle('hidden', !big);
  spriteEngine.setActive(!big);
  spriteEngine.setFps(snap.fps || 12);

  const switchBtn = document.getElementById('btn-switch-form');
  switchBtn.textContent = big ? '🐱' : '✨';
  switchBtn.title = big ? '切回 120 帧连贯小猫猫' : '变身星穹少女大猫猫';
}

function applyCatalog(cat) {
  catalog = cat;
  actionById.clear();
  for (const a of cat.actions || []) {
    actionById.set(a.id, a);
  }
  spriteEngine.setRegions(cat.regions || []);
}

window.petAPI.onStateUpdated((snap) => applyState(snap));
window.petAPI.onCatalogUpdated((cat) => applyCatalog(cat));
window.petAPI.onSpritesUpdated((s) => {
  bigSprites = s;
  if (isBigForm()) setBigVisual('idle', 'idle');
});
window.petAPI.onKeyPulse(() => handleKeyPulse());

window.petAPI.onCommand(async (cmd) => {
  switch (cmd.type) {
    case 'open-quick-chat':
      openQuickChat();
      break;

    case 'ai-thinking': {
      patrol.walking = false;
      isSleeping = false;
      const thinkAnim = cmd.peeking ? '碎碎念-对屏碎碎念' : pick(['工作状态-思考冒泡', '深度思考碎碎念']);
      playAction(thinkAnim, { loop: true, mode: 'thinking' });
      if (cmd.isAuto) {
        showThought('偷偷探头看一眼主人在干嘛… 👀', 4500);
      }
      break;
    }

    case 'ai-reply': {
      playTone(cmd.emotion === 'angry' ? 'hiss' : 'purr');
      if (cmd.innerThought) {
        showThought(cmd.innerThought, 7500);
      }
      const moodClass = cmd.emotion === 'angry' ? 'angry' : cmd.isPeek ? 'gold' : '';
      showBubble(cmd.reply || '喵~', {
        duration: Math.max(7000, Math.min(16000, (cmd.reply?.length || 20) * 140)),
        mood: moodClass,
        typewriter: true
      });
      await playByEmotion(cmd.emotion || 'happy', cmd.actionId || '');
      break;
    }

    case 'ai-error': {
      returnToIdle();
      showBubble(`⚠️ ${cmd.error}`, { duration: 7500, mood: 'angry', typewriter: false });
      break;
    }

    case 'ai-cancel': {
      returnToIdle();
      break;
    }

    case 'play-action': {
      patrol.walking = false;
      isSleeping = false;
      await playAction(cmd.id, { loop: Boolean(cmd.loop), mode: 'acting', resetIfSame: true });
      showThought(`表演：${cmd.id} ✨`, 3500);
      break;
    }

    case 'form-changed': {
      patrol.walking = false;
      isSleeping = false;
      petWrapper.classList.add('state-transform');
      spawnParticles(['✨', '⭐', '💫'], 7);
      playTone('pop');
      if (cmd.form === 'big') {
        setBigVisual('happy', 'happy');
        showBubble('星穹展开✨ 大猫猫形态参上！双击我一样可以直连 Gemini 聊天哦~', { duration: 4800, mood: 'gold' });
      } else {
        await playAction('猫耳娘屈膝礼仪', { loop: false, mode: 'acting' });
        showBubble('切回 120 帧灵动小猫猫啦！我可以到处溜达、陪你写代码、偷看你摸鱼喵~', { duration: 4800, mood: 'gold' });
      }
      break;
    }

    case 'remind-water': {
      playAction('点击回应-元气挥手', { loop: false, mode: 'acting' });
      playTone('pop');
      showBubble('💧 圣旨到！主人该喝口水润润嗓子啦，带薪喝水快乐加倍~', {
        duration: 18000,
        mood: 'gold',
        typewriter: false,
        actions: [
          { id: 'water-done', label: '💧 喝了一口！' },
          { id: 'dismiss', label: '稍后再喝', secondary: true }
        ]
      });
      break;
    }

    case 'water-praise': {
      playAction('工作状态-雀跃庆祝', { loop: false, mode: 'acting' });
      spawnParticles(['💧', '💖', '✨'], 6);
      playTone('purr');
      showBubble('真乖真乖！主人龙体安康，继续快乐摸鱼喵 ✨', { duration: 4000, mood: 'gold' });
      break;
    }

    case 'remind-work-soon': {
      playAction('工作状态-雀跃庆祝', { loop: false, mode: 'acting' });
      spawnParticles(['⏰', '🎉', '✨'], 7);
      playTone('pop');
      showBubble(`⏰ 冲刺啦！距离 ${cmd.workEndTime} 下班只剩 ${cmd.minutesLeft} 分钟，准备收摊跑路喵！`, {
        duration: 10000,
        mood: 'gold'
      });
      break;
    }

    case 'remind-work-done': {
      playAction('优雅猫耳娘舞', { loop: false, mode: 'acting' });
      spawnParticles(['🎉', '🎊', '⭐', '💖'], 12);
      playTone('purr');
      showBubble(`🎉 ${cmd.workEndTime} 到点下班啦！！恭送明君起驾回宫，今天辛苦啦！`, {
        duration: 14000,
        mood: 'gold'
      });
      break;
    }

    case 'summoned': {
      playAction('点击回应-元气挥手', { loop: false, mode: 'acting' });
      playTone('purr');
      showBubble('哈吉咪闪现归位！刚刚躲过老板了吗喵？👀', { duration: 3600 });
      break;
    }
  }
});

// ===== 初始化 =====
async function init() {
  const data = await window.petAPI.getInitData();
  bigSprites = data.sprites;
  workArea = data.workArea || workArea;
  if (data.bounds) winPos = { x: data.bounds.x, y: data.bounds.y };
  applyCatalog(data.catalog);
  applyState(data.state);

  if (isBigForm()) {
    setBigVisual('happy', 'happy');
    setTimeout(() => returnToIdle(), 2500);
  } else {
    await playAction('猫耳娘屈膝礼仪', { loop: false, mode: 'acting' });
  }
  spawnParticles(['✨', '⭐', '💖'], 6);
  showThought('终于活过来啦！已直连官方 agy CLI~', 4800);
  showBubble(
    `恭迎明君！${data.state.petName} 2.0 活人版参上✨ 双击我或按 Alt+Shift+G 直接聊天，点 👀 让我偷看你屏幕吐槽！`,
    { duration: 7500, mood: 'gold' }
  );
}

init();
