const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  // 初始化获取状态、动作目录、大猫猫素材
  getInitData: () => ipcRenderer.invoke('pet:get-init'),

  // 透明窗口鼠标穿透与定位
  setIgnoreMouse: (ignore) => ipcRenderer.send('pet:set-ignore-mouse', ignore),
  getCursorAndBounds: () => ipcRenderer.invoke('pet:get-cursor-bounds'),
  dragStart: () => ipcRenderer.send('pet:drag-start'),
  dragStep: () => ipcRenderer.invoke('pet:drag-step'),
  dragEnd: () => ipcRenderer.invoke('pet:drag-end'),
  moveWindow: (x, y) => ipcRenderer.send('pet:move-window', { x, y }),
  savePos: (x, y) => ipcRenderer.send('pet:save-pos', { x, y }),
  focusPetWindow: () => ipcRenderer.send('pet:focus'),

  // 动画动作包
  ensureAction: (id) => ipcRenderer.invoke('pack:ensure-action', id),
  playActionOnPet: (id, loop) => ipcRenderer.send('pack:play-action', { id, loop }),
  downloadAllActions: () => ipcRenderer.invoke('pack:download-all'),

  // Gemini AI 对话 & 偷看屏幕
  sendChat: (text, options) => ipcRenderer.invoke('ai:chat', { text, ...(options || {}) }),
  peekScreen: (customHint) => ipcRenderer.invoke('ai:peek-screen', { customHint: customHint || '' }),
  checkAgyStatus: () => ipcRenderer.invoke('ai:agy-status'),
  resetConversation: () => ipcRenderer.invoke('ai:reset-conversation'),
  addMemory: (fact) => ipcRenderer.invoke('memory:add', fact),
  deleteMemory: (id) => ipcRenderer.invoke('memory:delete', id),

  // 形态与设置
  setForm: (form) => ipcRenderer.invoke('pet:set-form', form),
  updateSettings: (patch) => ipcRenderer.invoke('pet:update-settings', patch),
  recordWater: () => ipcRenderer.invoke('pet:water-done'),

  // 窗口与菜单
  openPanel: (tab) => ipcRenderer.send('pet:open-panel', tab || 'chat'),
  closePanel: () => ipcRenderer.send('pet:close-panel'),
  hideToTray: () => ipcRenderer.send('pet:hide-to-tray'),
  openSkinsDir: () => ipcRenderer.send('pet:open-skins-dir'),
  reloadSkins: () => ipcRenderer.invoke('pet:reload-skins'),
  quitApp: () => ipcRenderer.send('pet:quit'),
  showContextMenu: () => ipcRenderer.send('pet:context-menu'),

  // 独立气泡窗口通信
  showBubble: (payload) => ipcRenderer.send('bubble:show', payload),
  hideBubble: () => ipcRenderer.send('bubble:hide'),
  showThought: (payload) => ipcRenderer.send('bubble:thought', payload),
  hideThought: () => ipcRenderer.send('bubble:hide-thought'),
  bubbleResize: (payload) => ipcRenderer.send('bubble:resize', payload),
  bubbleAction: (actionId) => ipcRenderer.send('bubble:action', { actionId }),
  setBubbleIgnoreMouse: (ignore) => ipcRenderer.send('bubble:set-ignore-mouse', Boolean(ignore)),
  onBubbleRender: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('bubble:render', h);
    return () => ipcRenderer.removeListener('bubble:render', h);
  },
  onBubblePlacement: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('bubble:placement', h);
    return () => ipcRenderer.removeListener('bubble:placement', h);
  },

  // 主进程事件监听
  onStateUpdated: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('state:updated', h);
    return () => ipcRenderer.removeListener('state:updated', h);
  },
  onCatalogUpdated: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('catalog:updated', h);
    return () => ipcRenderer.removeListener('catalog:updated', h);
  },
  onSpritesUpdated: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('sprites:updated', h);
    return () => ipcRenderer.removeListener('sprites:updated', h);
  },
  onKeyPulse: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('key:pulse', h);
    return () => ipcRenderer.removeListener('key:pulse', h);
  },
  onCommand: (cb) => {
    const h = (_, d) => cb(d);
    ipcRenderer.on('pet:command', h);
    return () => ipcRenderer.removeListener('pet:command', h);
  },
  onPanelTab: (cb) => {
    const h = (_, tab) => cb(tab);
    ipcRenderer.on('panel:switch-tab', h);
    return () => ipcRenderer.removeListener('panel:switch-tab', h);
  }
});
