let state = null;
let catalog = null;
let bigSprites = null;
let selectedCat = '全部';
let panelAttachScreen = false;

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
document.getElementById('btn-close').addEventListener('click', () => window.petAPI.closePanel());

function updateProviderVisibility(provider) {
  document.getElementById('cfg-agy').classList.toggle('hidden', provider !== 'agy');
  document.getElementById('cfg-gemini').classList.toggle('hidden', provider !== 'gemini_api');
  document.getElementById('cfg-openai').classList.toggle('hidden', provider !== 'openai_compat');
}

document.getElementById('sel-provider').addEventListener('change', (e) => {
  updateProviderVisibility(e.target.value);
});

async function refreshAgyBadge() {
  const badge = document.getElementById('agy-badge');
  const box = document.getElementById('agy-detail-box');
  try {
    const info = await window.petAPI.checkAgyStatus();
    if (info.signedIn) {
      badge.className = 'conn-pill ok';
      badge.textContent = '🟢 agy CLI (Ultra) 已连接';
      box.textContent = `✅ 官方 Antigravity CLI 已就绪：${info.detail}`;
    } else {
      badge.className = 'conn-pill warn';
      badge.textContent = '⚠️ agy 未登录';
      box.textContent = `⚠️ ${info.detail}（请在终端运行 agy login 完成登录）`;
    }
  } catch (err) {
    badge.className = 'conn-pill warn';
    badge.textContent = '⚠️ agy 状态未知';
    box.textContent = `检测失败：${err.message}`;
  }
}

function renderChatAndMemories(snap) {
  const feed = document.getElementById('chat-feed');
  feed.innerHTML = '';
  const list = snap.chatHistory || [];
  if (list.length === 0) {
    feed.innerHTML =
      '<div class="muted-sm" style="text-align:center;margin:auto;">还没有对话记录～ 直接在下方发消息，或在桌面双击哈吉咪开聊 ✨</div>';
  } else {
    for (const msg of list) {
      const row = document.createElement('div');
      row.className = `msg-row ${msg.role}`;
      const thoughtHtml = msg.innerThought
        ? `<div class="msg-thought">💭 ${escapeHtml(msg.innerThought)}</div>`
        : '';
      const prefix = msg.role === 'peek' ? '👀 [偷看屏幕] ' : '';
      const actTag = msg.actionId ? ` · 动作:${msg.actionId}` : '';
      row.innerHTML = `
        ${thoughtHtml}
        <div class="msg-bubble">${prefix}${escapeHtml(msg.text)}</div>
        <div class="msg-meta">${msg.time || ''}${escapeHtml(actTag)}</div>
      `;
      feed.appendChild(row);
    }
    feed.scrollTop = feed.scrollHeight;
  }

  const mems = snap.memories || [];
  document.getElementById('mem-count').textContent = `${mems.length} 条`;
  const memList = document.getElementById('memory-list');
  memList.innerHTML = '';
  for (const m of mems) {
    const item = document.createElement('div');
    item.className = 'mem-item';
    item.innerHTML = `<span>✦ ${escapeHtml(m.fact)}</span><button title="忘记这条">✕</button>`;
    item.querySelector('button').addEventListener('click', () => window.petAPI.deleteMemory(m.id));
    memList.appendChild(item);
  }
}

function renderActionsTheater() {
  if (!catalog) return;
  document.getElementById('cache-progress').textContent = `${catalog.cachedCount} / ${catalog.totalCount} 已缓存`;

  const cats = ['全部'];
  for (const a of catalog.actions || []) {
    if (a.category && !cats.includes(a.category)) cats.push(a.category);
  }

  const pillsEl = document.getElementById('cat-pills');
  pillsEl.innerHTML = '';
  for (const cat of cats) {
    const btn = document.createElement('button');
    btn.className = `cat-pill ${selectedCat === cat ? 'active' : ''}`;
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      selectedCat = cat;
      renderActionsTheater();
    });
    pillsEl.appendChild(btn);
  }

  const grid = document.getElementById('action-grid');
  grid.innerHTML = '';
  const filtered = (catalog.actions || []).filter((a) => selectedCat === '全部' || a.category === selectedCat);
  for (const a of filtered) {
    const btn = document.createElement('button');
    btn.className = 'action-btn';
    btn.innerHTML = `<span>${escapeHtml(a.name || a.id)}</span><span class="action-tag">${a.cached ? '⚡' : '☁️'}</span>`;
    btn.title = a.cached ? '点击立即在桌面表演' : '点击自动下载并表演';
    btn.addEventListener('click', () => {
      window.petAPI.playActionOnPet(a.id, false);
    });
    grid.appendChild(btn);
  }
}

function renderState(snap) {
  state = snap;
  document.getElementById('header-title').textContent = `${snap.petName} 2.0 · Gemini 活人伴侣`;
  renderChatAndMemories(snap);

  document.getElementById('chip-motion').classList.toggle('active', snap.form !== 'big');
  document.getElementById('chip-big').classList.toggle('active', snap.form === 'big');
  const previewImg = document.getElementById('form-preview-img');
  if (snap.form === 'big' && bigSprites?.big?.happy) {
    previewImg.src = bigSprites.big.happy;
  } else if (catalog?.avatarUrl) {
    previewImg.src = catalog.avatarUrl;
  }

  document.getElementById('range-scale').value = snap.scale || 1.0;
  document.getElementById('lbl-scale').textContent = `${Math.round((snap.scale || 1.0) * 100)}%`;
  document.getElementById('range-fps').value = snap.fps || 12;
  document.getElementById('lbl-fps').textContent = `${snap.fps || 12} FPS`;

  document.getElementById('stat-chats').textContent = snap.totalChats || 0;
  document.getElementById('stat-keys').textContent = snap.todayKeystrokes || 0;
  document.getElementById('stat-mins').textContent =
    snap.totalMinutes >= 60 ? `${(snap.totalMinutes / 60).toFixed(1)}h` : `${snap.totalMinutes || 0}m`;

  const editingBrain = Boolean(document.activeElement && document.activeElement.closest('#tab-brain'));
  if (!editingBrain) {
    const s = snap.settings;
    document.getElementById('sel-provider').value = s.provider || 'agy';
    updateProviderVisibility(s.provider || 'agy');
    document.getElementById('sel-agy-model').value = s.agyModel || 'gemini-4-hydrogen-low';
    document.getElementById('input-gemini-key').value = s.geminiApiKey || '';
    document.getElementById('input-gemini-model').value = s.geminiModel || 'gemini-2.5-flash';
    document.getElementById('input-openai-url').value = s.openaiBaseUrl || '';
    document.getElementById('input-openai-key').value = s.openaiApiKey || '';
    document.getElementById('input-openai-model').value = s.openaiModel || '';
    document.getElementById('input-name').value = snap.petName || '哈吉咪';
    document.getElementById('input-persona').value = s.persona || '';

    document.getElementById('chk-auto-peek').checked = Boolean(s.enableAutoPeek);
    document.getElementById('input-peek-min').value = s.peekIntervalMin || 8;
    document.getElementById('chk-thought').checked = Boolean(s.enableInnerThought);
    document.getElementById('chk-auto-life').checked = Boolean(s.enableAutoLife);
    document.getElementById('chk-patrol').checked = Boolean(s.enablePatrol);
    document.getElementById('chk-keyboard').checked = Boolean(s.enableKeyboardReact);
    document.getElementById('chk-gravity').checked = Boolean(s.enableGravity);
    document.getElementById('chk-sound').checked = Boolean(s.enableSound);
  }

  const editingMoyu = Boolean(document.activeElement && document.activeElement.closest('#tab-moyu'));
  if (!editingMoyu) {
    const s = snap.settings;
    document.getElementById('input-work-start').value = s.workStartTime || '09:00';
    document.getElementById('input-work-end').value = s.workEndTime || '18:00';
    document.getElementById('input-water-min').value = s.waterIntervalMin || 45;
    document.getElementById('chk-water').checked = Boolean(s.enableWaterRemind);
    document.getElementById('chk-top').checked = Boolean(s.alwaysOnTop);
    document.getElementById('chk-autolaunch').checked = Boolean(s.autoLaunch);
  }

  updateCountdown();
}

function updateCountdown() {
  if (!state) return;
  const s = state.settings;
  const startStr = s.workStartTime || '09:00';
  const endStr = s.workEndTime || '18:00';
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  const now = new Date();
  const start = new Date(now); start.setHours(sh, sm, 0, 0);
  const end = new Date(now); end.setHours(eh, em, 0, 0);

  document.getElementById('cd-start-label').textContent = startStr;
  document.getElementById('cd-end-label').textContent = endStr;

  const diffSec = Math.floor((end - now) / 1000);
  if (diffSec <= 0) {
    document.getElementById('cd-subtitle').textContent = `${endStr} 已到点！今日下班大吉 🎉`;
    document.getElementById('cd-clock').textContent = '已下班 ✨';
    document.getElementById('cd-percent').textContent = '今日打工进度 100%';
    document.getElementById('cd-bar').style.width = '100%';
  } else {
    document.getElementById('cd-subtitle').textContent = `距离 ${endStr} 准点起驾下班还有`;
    const hh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
    const ss = String(diffSec % 60).padStart(2, '0');
    document.getElementById('cd-clock').textContent = `${hh}:${mm}:${ss}`;
    const pct = Math.round((Math.max(0, Math.min(end - start, now - start)) / Math.max(1, end - start)) * 100);
    document.getElementById('cd-percent').textContent = `今日打工进度 ${pct}%`;
    document.getElementById('cd-bar').style.width = `${pct}%`;
  }

  const day = now.getDay();
  const wEl = document.getElementById('weekend-tip');
  wEl.textContent =
    day === 0 || day === 6
      ? '🌟 今天就是快乐周末，尽情躺平喵！'
      : `📅 距离周六休息还有 ${6 - day} 天`;
}

setInterval(updateCountdown, 1000);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ===== 交互绑定 =====
const panelInput = document.getElementById('panel-chat-input');
const panelPeekBtn = document.getElementById('panel-peek-toggle');

panelPeekBtn.addEventListener('click', () => {
  panelAttachScreen = !panelAttachScreen;
  panelPeekBtn.classList.toggle('active', panelAttachScreen);
  panelInput.placeholder = panelAttachScreen
    ? '👀 将附带当前屏幕截图发送给哈吉咪…'
    : '在这里跟哈吉咪畅聊… (Enter发送)';
});

async function sendPanelMessage() {
  const text = panelInput.value.trim();
  if (!text) return;
  const withScreen = panelAttachScreen;
  panelInput.value = '';
  panelAttachScreen = false;
  panelPeekBtn.classList.remove('active');
  const btn = document.getElementById('btn-panel-send');
  btn.disabled = true;
  btn.textContent = '思考中…';
  try {
    await window.petAPI.sendChat(text, { withScreen });
  } finally {
    btn.disabled = false;
    btn.textContent = '发送';
  }
}

document.getElementById('btn-panel-send').addEventListener('click', sendPanelMessage);
panelInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendPanelMessage();
  }
});

document.getElementById('btn-peek-now').addEventListener('click', async () => {
  const btn = document.getElementById('btn-peek-now');
  btn.disabled = true;
  btn.textContent = '👀 正在偷看…';
  try {
    await window.petAPI.peekScreen('');
  } finally {
    btn.disabled = false;
    btn.textContent = '👀 偷看屏幕吐槽';
  }
});

document.getElementById('btn-reset-chat').addEventListener('click', async () => {
  await window.petAPI.resetConversation();
});

document.getElementById('btn-add-mem').addEventListener('click', async () => {
  const inp = document.getElementById('input-new-mem');
  const val = inp.value.trim();
  if (!val) return;
  inp.value = '';
  await window.petAPI.addMemory(val);
});

document.getElementById('chip-motion').addEventListener('click', () => window.petAPI.setForm('motion'));
document.getElementById('chip-big').addEventListener('click', () => window.petAPI.setForm('big'));

document.getElementById('range-scale').addEventListener('change', (e) => {
  window.petAPI.updateSettings({ scale: Number(e.target.value) });
});
document.getElementById('range-scale').addEventListener('input', (e) => {
  document.getElementById('lbl-scale').textContent = `${Math.round(Number(e.target.value) * 100)}%`;
});
document.getElementById('range-fps').addEventListener('change', (e) => {
  window.petAPI.updateSettings({ fps: Number(e.target.value) });
});
document.getElementById('range-fps').addEventListener('input', (e) => {
  document.getElementById('lbl-fps').textContent = `${e.target.value} FPS`;
});

document.getElementById('btn-download-all').addEventListener('click', async () => {
  const btn = document.getElementById('btn-download-all');
  btn.disabled = true;
  btn.textContent = '⏳ 正在下载剩余动作…';
  try {
    await window.petAPI.downloadAllActions();
    btn.textContent = '✅ 100 动作已全缓存';
  } catch (_) {
    btn.textContent = '⚠️ 部分下载失败，重试';
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('btn-save-brain').addEventListener('click', async () => {
  await window.petAPI.updateSettings({
    petName: document.getElementById('input-name').value.trim() || '哈吉咪',
    settings: {
      provider: document.getElementById('sel-provider').value,
      agyModel: document.getElementById('sel-agy-model').value,
      geminiApiKey: document.getElementById('input-gemini-key').value.trim(),
      geminiModel: document.getElementById('input-gemini-model').value.trim() || 'gemini-2.5-flash',
      openaiBaseUrl: document.getElementById('input-openai-url').value.trim(),
      openaiApiKey: document.getElementById('input-openai-key').value.trim(),
      openaiModel: document.getElementById('input-openai-model').value.trim(),
      persona: document.getElementById('input-persona').value.trim(),
      enableAutoPeek: document.getElementById('chk-auto-peek').checked,
      peekIntervalMin: Math.max(2, Number(document.getElementById('input-peek-min').value) || 8),
      enableInnerThought: document.getElementById('chk-thought').checked,
      enableAutoLife: document.getElementById('chk-auto-life').checked,
      enablePatrol: document.getElementById('chk-patrol').checked,
      enableKeyboardReact: document.getElementById('chk-keyboard').checked,
      enableGravity: document.getElementById('chk-gravity').checked,
      enableSound: document.getElementById('chk-sound').checked
    }
  });
  const tip = document.getElementById('brain-saved-tip');
  tip.textContent = '✅ 已保存并同步大脑！';
  setTimeout(() => (tip.textContent = ''), 2500);
});

document.getElementById('btn-save-moyu').addEventListener('click', async () => {
  await window.petAPI.updateSettings({
    settings: {
      workStartTime: document.getElementById('input-work-start').value || '09:00',
      workEndTime: document.getElementById('input-work-end').value || '18:00',
      waterIntervalMin: Math.max(10, Number(document.getElementById('input-water-min').value) || 45),
      enableWaterRemind: document.getElementById('chk-water').checked,
      alwaysOnTop: document.getElementById('chk-top').checked,
      autoLaunch: document.getElementById('chk-autolaunch').checked
    }
  });
  const tip = document.getElementById('moyu-saved-tip');
  tip.textContent = '✅ 设置已生效！';
  setTimeout(() => (tip.textContent = ''), 2500);
});

window.petAPI.onStateUpdated((snap) => renderState(snap));
window.petAPI.onCatalogUpdated((cat) => {
  catalog = cat;
  renderActionsTheater();
});
window.petAPI.onPanelTab((tab) => switchTab(tab));

async function init() {
  const data = await window.petAPI.getInitData();
  catalog = data.catalog;
  bigSprites = data.sprites;
  renderState(data.state);
  renderActionsTheater();
  refreshAgyBadge();
}

init();
