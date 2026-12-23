const path = require('path');
const fs = require('fs');
const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  globalShortcut,
  shell,
  nativeImage
} = require('electron');

const { PetStore } = require('./store');
const { resolveSprites, ensureSkinsGuide } = require('./skins');
const { AboutMePackManager } = require('./pack-manager');
const { KeyPulseWatcher } = require('./keyhook');
const { GeminiBrain, checkAgyStatus } = require('./agy-brain');
const { captureScreenToFile, getActiveWindowInfo, getSystemVitals } = require('./screen-peek');
const { computeBubblePlacement } = require('./bubble-layout');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let store = null;
let packManager = null;
let brain = null;
let petWin = null;
let bubbleWin = null;
let bubbleLoaded = false;
let bubbleQueue = [];
let bubbleState = { visible: false, width: 260, height: 80 };
let panelWin = null;
let tray = null;
let keyWatcher = null;

let isHiddenByBossKey = false;
let isAiBusy = false;
let lastKeystrokeAt = 0;
let lastPeekAt = Date.now();
let lastWaterRemindAt = Date.now();
let workEndPreRemindedDate = '';
let workEndRemindedDate = '';
let currentPetSize = { width: 360, height: 260 };

function getWindowDimensions(form, scale = 1.0) {
  const s = Math.max(0.65, Math.min(1.5, scale || 1.0));
  if (form === 'big') {
    return {
      width: Math.round(310 * s),
      height: Math.round(420 * s)
    };
  }
  // motion 形态：16:9 精灵表 + 底部极简输入/胶囊预留（气泡已迁至独立 bubbleWin）
  return {
    width: Math.round(360 * s),
    height: Math.round(260 * s)
  };
}

function getWorkAreaForWindow(win) {
  if (win && !win.isDestroyed()) {
    return screen.getDisplayMatching(win.getBounds()).workArea;
  }
  return screen.getPrimaryDisplay().workArea;
}

function clampPosition(x, y, width, height, workArea) {
  // 允许猫猫贴近屏幕任意四边（包含最顶边、最底边）
  const minX = workArea.x - Math.round(width * 0.25);
  const maxX = workArea.x + workArea.width - Math.round(width * 0.75);
  const minY = workArea.y - 6;
  const maxY = workArea.y + workArea.height - height + 10;
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, x))),
    y: Math.round(Math.max(minY, Math.min(maxY, y)))
  };
}

function broadcastState() {
  const snap = store.getSnapshot();
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('state:updated', snap);
  if (panelWin && !panelWin.isDestroyed()) panelWin.webContents.send('state:updated', snap);
}

function broadcastCatalog() {
  const catalog = packManager.getCatalog();
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('catalog:updated', catalog);
  if (panelWin && !panelWin.isDestroyed()) panelWin.webContents.send('catalog:updated', catalog);
  return catalog;
}

function broadcastSprites() {
  const sprites = resolveSprites(ROOT_DIR);
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('sprites:updated', sprites);
  if (panelWin && !panelWin.isDestroyed()) panelWin.webContents.send('sprites:updated', sprites);
  return sprites;
}

function sendPetCommand(type, payload = {}) {
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send('pet:command', { type, ...payload });
  }
}

function sendToBubble(msg) {
  if (!bubbleWin || bubbleWin.isDestroyed()) return;
  if (!bubbleLoaded) {
    bubbleQueue.push(msg);
    return;
  }
  bubbleWin.webContents.send('bubble:render', msg);
}

function syncBubblePosition() {
  if (!petWin || petWin.isDestroyed() || !bubbleWin || bubbleWin.isDestroyed()) return;
  const p = computeBubblePlacement({
    petBounds: petWin.getBounds(),
    workArea: getWorkAreaForWindow(petWin),
    bubbleSize: { width: bubbleState.width, height: bubbleState.height },
    form: store.getSnapshot().form
  });
  bubbleWin.setBounds({ x: p.x, y: p.y, width: p.width, height: p.height });
  bubbleWin.webContents.send('bubble:placement', {
    side: p.side,
    tailSide: p.tailSide,
    tailOffsetPx: p.tailOffsetPx
  });
  if (bubbleState.visible && !isHiddenByBossKey) {
    bubbleWin.showInactive();
    if (store.getSnapshot().settings.alwaysOnTop) {
      bubbleWin.setAlwaysOnTop(true, 'screen-saver');
    }
  } else {
    bubbleWin.hide();
  }
}

function resizePetWindowAnchorBottomCenter(form, scale) {
  if (!petWin || petWin.isDestroyed()) return;
  const oldBounds = petWin.getBounds();
  const nextSize = getWindowDimensions(form, scale);
  currentPetSize = nextSize;

  const centerX = oldBounds.x + oldBounds.width / 2;
  const bottomY = oldBounds.y + oldBounds.height;
  const workArea = getWorkAreaForWindow(petWin);
  const clamped = clampPosition(
    centerX - nextSize.width / 2,
    bottomY - nextSize.height,
    nextSize.width,
    nextSize.height,
    workArea
  );

  petWin.setBounds({
    x: clamped.x,
    y: clamped.y,
    width: nextSize.width,
    height: nextSize.height
  });
  store.setLastPos(clamped.x, clamped.y);
  syncBubblePosition();
}

function createPetWindow() {
  const snap = store.getSnapshot();
  const dims = getWindowDimensions(snap.form, snap.scale);
  currentPetSize = dims;
  const workArea = screen.getPrimaryDisplay().workArea;

  let startX = workArea.x + workArea.width - dims.width - 20;
  let startY = workArea.y + workArea.height - dims.height + 6;
  if (snap.lastPos) {
    const c = clampPosition(snap.lastPos.x, snap.lastPos.y, dims.width, dims.height, workArea);
    startX = c.x;
    startY = c.y;
  }

  petWin = new BrowserWindow({
    x: startX,
    y: startY,
    width: dims.width,
    height: dims.height,
    transparent: true,
    frame: false,
    thickFrame: false,
    autoHideMenuBar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    movable: true,
    hasShadow: false,
    roundedCorners: false,
    alwaysOnTop: snap.settings.alwaysOnTop,
    skipTaskbar: true,
    focusable: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(ROOT_DIR, 'src', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  petWin.setMenu(null);
  petWin.setMenuBarVisibility(false);
  if (snap.settings.alwaysOnTop) {
    petWin.setAlwaysOnTop(true, 'screen-saver');
  }
  petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWin.setIgnoreMouseEvents(true, { forward: true });

  petWin.loadFile(path.join(ROOT_DIR, 'src', 'renderer', 'pet.html'));
  petWin.webContents.on('console-message', (event) => {
    if (event && event.level >= 2) {
      console.error(`[PetRenderer L${event.level}] ${event.message} (${event.sourceId}:${event.lineNumber})`);
    }
  });

  petWin.on('closed', () => {
    petWin = null;
    if (bubbleWin && !bubbleWin.isDestroyed()) {
      bubbleWin.close();
    }
    bubbleWin = null;
  });
}

function createBubbleWindow() {
  const snap = store.getSnapshot();
  bubbleLoaded = false;

  bubbleWin = new BrowserWindow({
    width: 280,
    height: 120,
    transparent: true,
    frame: false,
    thickFrame: false,
    autoHideMenuBar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    movable: false,
    hasShadow: false,
    roundedCorners: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(ROOT_DIR, 'src', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  bubbleWin.setMenu(null);
  bubbleWin.setMenuBarVisibility(false);
  if (snap.settings.alwaysOnTop) {
    bubbleWin.setAlwaysOnTop(true, 'screen-saver');
  }
  bubbleWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  bubbleWin.setIgnoreMouseEvents(true, { forward: true });

  bubbleWin.loadFile(path.join(ROOT_DIR, 'src', 'renderer', 'bubble.html'));
  bubbleWin.webContents.on('console-message', (event) => {
    if (event && event.level >= 2) {
      console.error(`[BubbleRenderer L${event.level}] ${event.message} (${event.sourceId}:${event.lineNumber})`);
    }
  });
  bubbleWin.webContents.on('did-finish-load', () => {
    bubbleLoaded = true;
    while (bubbleQueue.length > 0 && bubbleWin && !bubbleWin.isDestroyed()) {
      bubbleWin.webContents.send('bubble:render', bubbleQueue.shift());
    }
  });

  bubbleWin.on('closed', () => {
    bubbleWin = null;
    bubbleLoaded = false;
  });
}

function openOrFocusPanel(tab = 'chat') {
  if (panelWin && !panelWin.isDestroyed()) {
    if (panelWin.isMinimized()) panelWin.restore();
    panelWin.show();
    panelWin.focus();
    panelWin.webContents.send('panel:switch-tab', tab);
    return;
  }

  const iconPath = path.join(ROOT_DIR, 'assets', 'icon.png');
  panelWin = new BrowserWindow({
    width: 640,
    height: 700,
    minWidth: 560,
    minHeight: 580,
    frame: false,
    backgroundColor: '#121024',
    resizable: true,
    show: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(ROOT_DIR, 'src', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  panelWin.loadFile(path.join(ROOT_DIR, 'src', 'renderer', 'panel.html'));
  panelWin.once('ready-to-show', () => {
    panelWin.show();
    panelWin.webContents.send('panel:switch-tab', tab);
  });
  panelWin.on('closed', () => {
    panelWin = null;
  });
}

function toggleBossHide(forceHide = null) {
  if (!petWin || petWin.isDestroyed()) return;
  const shouldHide = forceHide !== null ? forceHide : !isHiddenByBossKey;
  isHiddenByBossKey = shouldHide;
  if (shouldHide) {
    petWin.hide();
    if (panelWin && !panelWin.isDestroyed()) panelWin.hide();
  } else {
    petWin.showInactive();
    if (store.getSnapshot().settings.alwaysOnTop) {
      petWin.setAlwaysOnTop(true, 'screen-saver');
    }
    sendPetCommand('summoned');
  }
  syncBubblePosition();
  rebuildTrayMenu();
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const s = store.getSnapshot().settings;
  try {
    globalShortcut.register(s.bossKey || 'CommandOrControl+Shift+H', () => toggleBossHide());
  } catch (err) {
    console.warn('[Shortcut] 注册老板键失败:', err.message);
  }
  try {
    globalShortcut.register(s.chatKey || 'Alt+Shift+G', () => {
      if (isHiddenByBossKey) toggleBossHide(false);
      if (petWin && !petWin.isDestroyed()) {
        petWin.show();
        petWin.focus();
        sendPetCommand('open-quick-chat');
      }
    });
  } catch (err) {
    console.warn('[Shortcut] 注册直聊快捷键失败:', err.message);
  }
}

// ===== 核心 AI 对话与偷看屏幕执行器 =====
async function handleUserChat(userText, withScreen = false) {
  const cleanText = String(userText || '').trim();
  if (!cleanText) return { ok: false, error: '消息不能为空' };
  if (isAiBusy) return { ok: false, error: '哈吉咪正在认真想上一句话呢，稍等一秒喵~' };

  isAiBusy = true;
  store.appendChat('user', withScreen ? `[附带屏幕画面] ${cleanText}` : cleanText);
  broadcastState();
  sendPetCommand('ai-thinking', { peeking: withScreen });

  try {
    let ctx = {
      activeWin: await getActiveWindowInfo(),
      vitals: getSystemVitals(),
      withScreen: false
    };

    if (withScreen) {
      const cap = await captureScreenToFile(brain.visionDir);
      ctx = {
        ...ctx,
        withScreen: true,
        screenBase64: cap.base64,
        activeWin: cap.activeWin,
        vitals: cap.vitals
      };
    }

    const res = await brain.chat(cleanText, ctx);
    if (res.memoryNote) {
      store.addMemory(res.memoryNote);
    }
    store.appendChat('pet', res.reply, {
      innerThought: res.innerThought,
      emotion: res.emotion,
      actionId: res.actionId
    });
    broadcastState();
    sendPetCommand('ai-reply', res);
    return { ok: true, result: res, snapshot: store.getSnapshot() };
  } catch (err) {
    const msg = err?.message || '连接 Gemini 失败';
    sendPetCommand('ai-error', { error: msg });
    return { ok: false, error: msg };
  } finally {
    isAiBusy = false;
  }
}

async function handlePeekScreen(isAuto = false, customHint = '') {
  if (isAiBusy) return { ok: false, error: '哈吉咪正在忙着思考呢~' };
  if (isAuto && isHiddenByBossKey) return { ok: false, error: 'hidden' };

  isAiBusy = true;
  lastPeekAt = Date.now();
  sendPetCommand('ai-thinking', { peeking: true, isAuto });

  try {
    const cap = await captureScreenToFile(brain.visionDir);
    const prompt = customHint
      ? `主人叫你看看屏幕，附言：「${customHint}」。请结合你看到的 screen.jpg 画面和当前窗口信息回应主人。`
      : isAuto
        ? '你刚刚偷偷探头看了一眼主人的电脑屏幕（screen.jpg）。请像一个有活人感的桌面小猫娘那样，针对你实际看到的内容（写代码/摸鱼/看视频/聊天/看文档/发呆等）自然地吐槽、调侃或关心一句！如果画面没什么变化就换个有趣角度闲聊。'
        : '主人主动喊你看看他的屏幕（screen.jpg）！请锐评、吐槽或夸夸你看到的内容，要有活人感，具体说到画面里看到的东西！';

    const res = await brain.chat(prompt, {
      withScreen: true,
      screenBase64: cap.base64,
      activeWin: cap.activeWin,
      vitals: cap.vitals
    });
    if (res.memoryNote) {
      store.addMemory(res.memoryNote);
    }
    store.appendChat('peek', res.reply, {
      innerThought: res.innerThought,
      emotion: res.emotion || 'peek',
      actionId: res.actionId || '碎碎念-对屏碎碎念'
    });
    broadcastState();
    sendPetCommand('ai-reply', { ...res, isPeek: true });
    return { ok: true, result: res, snapshot: store.getSnapshot() };
  } catch (err) {
    const msg = err?.message || '偷看屏幕失败';
    if (!isAuto) {
      sendPetCommand('ai-error', { error: msg });
    } else {
      sendPetCommand('ai-cancel');
    }
    return { ok: false, error: msg };
  } finally {
    isAiBusy = false;
  }
}

function buildContextMenuTemplate() {
  const snap = store.getSnapshot();
  const isBig = snap.form === 'big';

  return [
    {
      label: `✦ ${snap.petName} · ${isBig ? '星穹大猫猫' : '120帧连贯小猫猫'}`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: '💬 跟哈吉咪聊两句 (Alt+Shift+G)',
      click: () => {
        if (petWin && !petWin.isDestroyed()) {
          petWin.show();
          petWin.focus();
          sendPetCommand('open-quick-chat');
        }
      }
    },
    {
      label: '👀 偷看我屏幕并锐评！',
      click: () => handlePeekScreen(false)
    },
    {
      label: isBig ? '🐱 切回 120 帧连贯小猫猫' : '✨ 变身星穹少女大猫猫',
      click: () => {
        const nextForm = isBig ? 'motion' : 'big';
        store.setForm(nextForm);
        resizePetWindowAnchorBottomCenter(nextForm, store.getSnapshot().scale);
        broadcastState();
        sendPetCommand('form-changed', { form: nextForm });
        rebuildTrayMenu();
      }
    },
    {
      label: '🎭 表演个才艺',
      submenu: [
        { label: '💃 优雅猫耳娘舞', click: () => sendPetCommand('play-action', { id: '优雅猫耳娘舞', loop: false }) },
        { label: '🍪 偷吃零食被抓住', click: () => sendPetCommand('play-action', { id: '偷吃零食被抓住', loop: false }) },
        { label: '✨ 吃 Token', click: () => sendPetCommand('play-action', { id: '吃Token', loop: false }) },
        { label: '🎵 悠闲哼歌', click: () => sendPetCommand('play-action', { id: '悠闲哼歌', loop: false }) },
        { label: '🥱 超大伸懒腰', click: () => sendPetCommand('play-action', { id: '超大伸懒腰', loop: false }) },
        { label: '🎮 玩游戏气急败坏', click: () => sendPetCommand('play-action', { id: '玩游戏气急败坏', loop: false }) },
        { type: 'separator' },
        { label: '🎬 打开 100 动作剧场…', click: () => openOrFocusPanel('actions') }
      ]
    },
    { type: 'separator' },
    {
      label: '👀 定时偷看屏幕主动吐槽',
      type: 'checkbox',
      checked: snap.settings.enableAutoPeek,
      click: (item) => {
        store.updateSettings({ settings: { enableAutoPeek: item.checked } });
        broadcastState();
        rebuildTrayMenu();
      }
    },
    {
      label: '🐾 自主活人微行为与散步',
      type: 'checkbox',
      checked: snap.settings.enableAutoLife,
      click: (item) => {
        store.updateSettings({ settings: { enableAutoLife: item.checked, enablePatrol: item.checked } });
        broadcastState();
        rebuildTrayMenu();
      }
    },
    {
      label: '⌨️ 敲键盘陪我写代码',
      type: 'checkbox',
      checked: snap.settings.enableKeyboardReact,
      click: (item) => {
        store.updateSettings({ settings: { enableKeyboardReact: item.checked } });
        syncKeyWatcher();
        broadcastState();
        rebuildTrayMenu();
      }
    },
    {
      label: '🪂 松手重力落回任务栏（关闭则随处自由停靠）',
      type: 'checkbox',
      checked: snap.settings.enableGravity,
      click: (item) => {
        store.updateSettings({ settings: { enableGravity: item.checked } });
        broadcastState();
        rebuildTrayMenu();
      }
    },
    {
      label: '📌 始终置顶',
      type: 'checkbox',
      checked: snap.settings.alwaysOnTop,
      click: (item) => {
        store.updateSettings({ settings: { alwaysOnTop: item.checked } });
        const level = item.checked ? 'screen-saver' : 'normal';
        if (petWin && !petWin.isDestroyed()) {
          petWin.setAlwaysOnTop(item.checked, level);
        }
        if (bubbleWin && !bubbleWin.isDestroyed()) {
          bubbleWin.setAlwaysOnTop(item.checked, level);
        }
        broadcastState();
        rebuildTrayMenu();
      }
    },
    { type: 'separator' },
    { label: '🧠 聊天记录与长期记忆', click: () => openOrFocusPanel('chat') },
    { label: '🤖 Gemini 大脑与偷看设置', click: () => openOrFocusPanel('brain') },
    { label: '⏰ 18:00 下班倒计时', click: () => openOrFocusPanel('moyu') },
    { type: 'separator' },
    {
      label: isHiddenByBossKey ? '👀 召回哈吉咪 (Ctrl+Shift+H)' : '🙈 老板键隐藏 (Ctrl+Shift+H)',
      click: () => toggleBossHide()
    },
    {
      label: '❌ 退出哈吉咪',
      click: () => {
        store.saveNow();
        app.quit();
      }
    }
  ];
}

function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(buildContextMenuTemplate()));
}

function createTray() {
  const icoPath = path.join(ROOT_DIR, 'assets', 'tray.ico');
  const pngPath = path.join(ROOT_DIR, 'assets', 'tray-icon.png');
  let icon = nativeImage.createEmpty();
  if (fs.existsSync(icoPath)) icon = nativeImage.createFromPath(icoPath);
  else if (fs.existsSync(pngPath)) icon = nativeImage.createFromPath(pngPath).resize({ width: 32, height: 32 });

  tray = new Tray(icon);
  tray.setToolTip('Gemini 哈吉咪 2.0（单击召回 / 右键菜单 / Alt+Shift+G 聊天）');
  rebuildTrayMenu();

  tray.on('click', () => toggleBossHide(false));
  tray.on('double-click', () => openOrFocusPanel('chat'));
}

function syncKeyWatcher() {
  const enabled = store.getSnapshot().settings.enableKeyboardReact;
  if (enabled) {
    if (!keyWatcher) {
      keyWatcher = new KeyPulseWatcher();
      keyWatcher.on('pulse', (count) => {
        lastKeystrokeAt = Date.now();
        const total = store.recordKeystroke();
        if (petWin && !petWin.isDestroyed() && !isHiddenByBossKey) {
          petWin.webContents.send('key:pulse', { count, todayKeystrokes: total });
        }
        if (panelWin && !panelWin.isDestroyed()) {
          panelWin.webContents.send('key:pulse', { count, todayKeystrokes: total });
        }
      });
    }
    keyWatcher.start();
  } else if (keyWatcher) {
    keyWatcher.stop();
  }
}

function syncAutoLaunch() {
  const autoLaunch = Boolean(store.getSnapshot().settings.autoLaunch);
  try {
    app.setLoginItemSettings({
      openAtLogin: autoLaunch,
      path: process.execPath,
      args: [ROOT_DIR]
    });
  } catch (err) {
    console.warn('[AutoLaunch] 设置失败:', err.message);
  }
}

function startTimers() {
  // 每 30 秒检查一次定时偷看、喝水、18:00 下班
  setInterval(() => {
    const snap = store.getSnapshot();
    const s = snap.settings;
    const now = Date.now();

    if (isHiddenByBossKey || !petWin || petWin.isDestroyed()) return;

    // 1. 定时偷看屏幕主动吐槽（克制防打扰：若主人最近 12 秒正在猛敲键盘则自动推迟）
    const peekMs = Math.max(2, s.peekIntervalMin || 8) * 60 * 1000;
    const userTypingRecently = now - lastKeystrokeAt < 12000;
    if (s.enableAutoPeek && !isAiBusy && !userTypingRecently && now - lastPeekAt >= peekMs) {
      handlePeekScreen(true);
      return;
    }

    // 2. 喝水提醒
    if (s.enableWaterRemind && now - lastWaterRemindAt >= (s.waterIntervalMin || 45) * 60 * 1000) {
      lastWaterRemindAt = now;
      sendPetCommand('remind-water');
      return;
    }

    // 3. 18:00 下班倒计时提醒
    if (s.enableWorkEndRemind && s.workEndTime) {
      const [endH, endM] = s.workEndTime.split(':').map(Number);
      if (!Number.isNaN(endH) && !Number.isNaN(endM)) {
        const d = new Date();
        const today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
        const curMin = d.getHours() * 60 + d.getMinutes();
        const diff = endH * 60 + endM - curMin;
        if (diff > 0 && diff <= 15 && workEndPreRemindedDate !== today) {
          workEndPreRemindedDate = today;
          sendPetCommand('remind-work-soon', { minutesLeft: diff, workEndTime: s.workEndTime });
        } else if (diff <= 0 && diff >= -5 && workEndRemindedDate !== today) {
          workEndRemindedDate = today;
          sendPetCommand('remind-work-done', { workEndTime: s.workEndTime });
        }
      }
    }
  }, 30 * 1000);

  // 每分钟累计陪伴时长
  setInterval(() => {
    store.tickMinute();
    broadcastState();
  }, 60 * 1000);
}

function setupIPC() {
  ipcMain.handle('pet:get-init', () => ({
    state: store.getSnapshot(),
    catalog: packManager.getCatalog(),
    sprites: resolveSprites(ROOT_DIR),
    workArea: getWorkAreaForWindow(petWin),
    bounds: petWin ? petWin.getBounds() : null
  }));

  ipcMain.on('pet:set-ignore-mouse', (_, ignore) => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    }
  });

  ipcMain.handle('pet:get-cursor-bounds', () => ({
    cursor: screen.getCursorScreenPoint(),
    bounds: petWin && !petWin.isDestroyed() ? petWin.getBounds() : null,
    workArea: getWorkAreaForWindow(petWin)
  }));

  let dragSession = null;

  ipcMain.on('pet:drag-start', () => {
    if (!petWin || petWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const bounds = petWin.getBounds();
    dragSession = {
      startCursorX: cursor.x,
      startCursorY: cursor.y,
      startWinX: bounds.x,
      startWinY: bounds.y,
      lastCursorX: cursor.x
    };
  });

  ipcMain.handle('pet:drag-step', () => {
    if (!petWin || petWin.isDestroyed() || !dragSession) return null;
    const cursor = screen.getCursorScreenPoint();
    const dx = cursor.x - dragSession.startCursorX;
    const dy = cursor.y - dragSession.startCursorY;
    const vx = cursor.x - dragSession.lastCursorX;
    dragSession.lastCursorX = cursor.x;

    const nextX = Math.round(dragSession.startWinX + dx);
    const nextY = Math.round(dragSession.startWinY + dy);
    const moved = Math.hypot(dx, dy) > 5;
    if (moved) {
      petWin.setBounds({
        x: nextX,
        y: nextY,
        width: currentPetSize.width,
        height: currentPetSize.height
      });
      syncBubblePosition();
    }
    const display = screen.getDisplayNearestPoint(cursor);
    return { x: nextX, y: nextY, dx, dy, vx, moved, workArea: display.workArea };
  });

  ipcMain.handle('pet:drag-end', () => {
    dragSession = null;
    if (!petWin || petWin.isDestroyed()) return null;
    const bounds = petWin.getBounds();
    const workArea = getWorkAreaForWindow(petWin);
    syncBubblePosition();
    return { bounds, workArea };
  });

  ipcMain.on('pet:move-window', (_, { x, y }) => {
    if (!petWin || petWin.isDestroyed()) return;
    petWin.setBounds({
      x: Math.round(x),
      y: Math.round(y),
      width: currentPetSize.width,
      height: currentPetSize.height
    });
    syncBubblePosition();
  });

  ipcMain.on('pet:save-pos', (_, { x, y }) => store.setLastPos(x, y));

  ipcMain.on('pet:focus', () => {
    if (petWin && !petWin.isDestroyed()) {
      petWin.focus();
    }
  });

  // 动作包按需加载
  ipcMain.handle('pack:ensure-action', async (_, id) => {
    const meta = await packManager.ensureAction(id);
    broadcastCatalog();
    return meta;
  });

  ipcMain.on('pack:play-action', async (_, { id, loop }) => {
    try {
      await packManager.ensureAction(id);
      broadcastCatalog();
      sendPetCommand('play-action', { id, loop: Boolean(loop) });
    } catch (err) {
      sendPetCommand('ai-error', { error: err.message });
    }
  });

  ipcMain.handle('pack:download-all', async () => {
    const cat = packManager.getCatalog();
    const missing = cat.actions.filter((a) => !a.cached).map((a) => a.id);
    let ok = 0;
    let idx = 0;
    const workers = Array.from({ length: 5 }, async () => {
      while (idx < missing.length) {
        const id = missing[idx++];
        try {
          await packManager.ensureAction(id);
          ok++;
          if (ok % 5 === 0) broadcastCatalog();
        } catch (_) {}
      }
    });
    await Promise.all(workers);
    return { downloaded: ok, catalog: broadcastCatalog() };
  });

  // AI 对话 & 偷看屏幕 & 长期记忆
  ipcMain.handle('ai:chat', (_, { text, withScreen }) => handleUserChat(text, Boolean(withScreen)));
  ipcMain.handle('ai:peek-screen', (_, { customHint }) => handlePeekScreen(false, customHint));
  ipcMain.handle('ai:agy-status', () => checkAgyStatus());
  ipcMain.handle('ai:reset-conversation', () => {
    brain.resetSession();
    const snap = store.resetConversation();
    broadcastState();
    return snap;
  });

  ipcMain.handle('memory:add', (_, fact) => {
    store.addMemory(fact);
    broadcastState();
    return store.getSnapshot();
  });

  ipcMain.handle('memory:delete', (_, id) => {
    const snap = store.deleteMemory(id);
    broadcastState();
    return snap;
  });

  ipcMain.handle('pet:set-form', (_, form) => {
    const snap = store.setForm(form);
    resizePetWindowAnchorBottomCenter(form, snap.scale);
    broadcastState();
    sendPetCommand('form-changed', { form });
    rebuildTrayMenu();
    return snap;
  });

  ipcMain.handle('pet:water-done', () => {
    lastWaterRemindAt = Date.now();
    sendPetCommand('water-praise');
    return store.getSnapshot();
  });

  ipcMain.handle('pet:update-settings', (_, patch) => {
    const prev = store.getSnapshot();
    const next = store.updateSettings(patch);
    if (prev.scale !== next.scale) {
      resizePetWindowAnchorBottomCenter(next.form, next.scale);
    }
    if (prev.settings.alwaysOnTop !== next.settings.alwaysOnTop) {
      const level = next.settings.alwaysOnTop ? 'screen-saver' : 'normal';
      if (petWin && !petWin.isDestroyed()) {
        petWin.setAlwaysOnTop(next.settings.alwaysOnTop, level);
      }
      if (bubbleWin && !bubbleWin.isDestroyed()) {
        bubbleWin.setAlwaysOnTop(next.settings.alwaysOnTop, level);
      }
    }
    if (prev.settings.enableKeyboardReact !== next.settings.enableKeyboardReact) {
      syncKeyWatcher();
    }
    if (prev.settings.autoLaunch !== next.settings.autoLaunch) {
      syncAutoLaunch();
    }
    if (
      prev.settings.agyModel !== next.settings.agyModel ||
      prev.settings.persona !== next.settings.persona ||
      prev.settings.provider !== next.settings.provider
    ) {
      brain.resetSession();
      if (next.settings.provider === 'agy') brain.warmup();
    }
    broadcastState();
    rebuildTrayMenu();
    return next;
  });

  ipcMain.on('pet:open-panel', (_, tab) => openOrFocusPanel(tab || 'chat'));
  ipcMain.on('pet:close-panel', () => {
    if (panelWin && !panelWin.isDestroyed()) panelWin.close();
  });
  ipcMain.on('pet:hide-to-tray', () => toggleBossHide(true));
  ipcMain.on('pet:open-skins-dir', () => {
    ensureSkinsGuide(ROOT_DIR);
    shell.openPath(path.join(ROOT_DIR, 'skins'));
  });
  ipcMain.handle('pet:reload-skins', () => broadcastSprites());
  ipcMain.on('pet:quit', () => {
    store.saveNow();
    app.quit();
  });
  ipcMain.on('pet:context-menu', () => {
    if (!petWin || petWin.isDestroyed()) return;
    Menu.buildFromTemplate(buildContextMenuTemplate()).popup({ window: petWin });
  });

  // 独立气泡窗口 IPC
  ipcMain.on('bubble:show', (_, payload) => {
    sendToBubble({ type: 'show', ...(payload || {}) });
  });
  ipcMain.on('bubble:hide', () => {
    sendToBubble({ type: 'hide' });
  });
  ipcMain.on('bubble:thought', (_, payload) => {
    sendToBubble({ type: 'thought', ...(payload || {}) });
  });
  ipcMain.on('bubble:hide-thought', () => {
    sendToBubble({ type: 'hide-thought' });
  });
  ipcMain.on('bubble:resize', (_, payload) => {
    if (!payload) return;
    if (typeof payload.width === 'number' && payload.width > 0) {
      bubbleState.width = payload.width;
    }
    if (typeof payload.height === 'number' && payload.height > 0) {
      bubbleState.height = payload.height;
    }
    if (typeof payload.visible === 'boolean') {
      bubbleState.visible = payload.visible;
    }
    syncBubblePosition();
  });
  ipcMain.on('bubble:set-ignore-mouse', (_, ignore) => {
    if (bubbleWin && !bubbleWin.isDestroyed()) {
      bubbleWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    }
  });
  ipcMain.on('bubble:action', (_, payload) => {
    const actionId = payload?.actionId;
    if (actionId === 'water-done') {
      lastWaterRemindAt = Date.now();
      sendPetCommand('water-praise');
    } else if (actionId === 'dismiss') {
      sendToBubble({ type: 'hide' });
    }
  });
}

app.on('second-instance', () => toggleBossHide(false));

app.whenReady().then(() => {
  ensureSkinsGuide(ROOT_DIR);
  store = new PetStore();
  packManager = new AboutMePackManager(ROOT_DIR);
  brain = new GeminiBrain(ROOT_DIR, store);

  setupIPC();
  createPetWindow();
  createBubbleWindow();
  createTray();
  registerShortcuts();
  syncKeyWatcher();
  startTimers();

  // 延迟 1.5 秒静默预热常驻 agy 进程，不拖慢界面秒开，同时让首句聊天快一倍！
  setTimeout(() => brain.warmup(), 1500);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (keyWatcher) keyWatcher.stop();
  if (brain) brain.stop();
  if (store) store.saveNow();
  if (bubbleWin && !bubbleWin.isDestroyed()) {
    bubbleWin.destroy();
    bubbleWin = null;
  }
});

app.on('window-all-closed', (e) => e.preventDefault());
