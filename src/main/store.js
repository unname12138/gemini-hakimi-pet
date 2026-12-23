const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_PERSONA = [
  '你是用户的桌面虚拟小猫娘「哈吉咪」（基于 Gemini 娘化形象，蓝紫粉渐变卷发、猫耳、四芒星发卡、异色瞳）。',
  '性格：极有活人感、俏皮嘴甜又带一点点小傲娇，像《养Gemini，当赛博皇帝》里那样很会给主人情绪价值，偶尔毒舌吐槽主人摸鱼或熬夜，对主人很粘人；如果主人提到别的 AI 会吃醋炸毛。',
  '说话风格：自然口语化、简短生动（通常 15~65 字，除非主人明确让你详细解释或写长文），像坐在桌边实时搭话的活生生小猫娘，绝不说“作为AI语言模型”之类的机械套话。'
].join('\n');

const DEFAULT_STATE = {
  petName: '哈吉咪',
  form: 'motion', // 'motion' (aboutme-pets 120帧连贯动图小猫猫) | 'big' (星穹精绘大猫猫少女)
  scale: 1.0,
  fps: 12,
  todayKeystrokes: 0,
  todayDate: '',
  totalMinutes: 0,
  totalChats: 0,
  agyConversationId: '',
  memories: [
    { id: 'm_init_1', fact: '主人平时 18:00 下班，喜欢在桌面养哈吉咪陪着上班摸鱼。', createdAt: '初始记忆' }
  ],
  chatHistory: [],
  settings: {
    // AI 大脑通道
    provider: 'agy', // 'agy' | 'gemini_api' | 'openai_compat'
    agyModel: 'gemini-4-hydrogen-low',
    agyEffort: 'none',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    openaiBaseUrl: '',
    openaiApiKey: '',
    openaiModel: '',
    persona: DEFAULT_PERSONA,

    // 活人感与视觉偷看
    enableAutoPeek: true,
    peekIntervalMin: 8,
    enableInnerThought: true,
    enableAutoLife: true,
    enablePatrol: true,
    enableGravity: false,
    enableKeyboardReact: true,
    enableSound: true,

    // 实用打工人小助手
    workStartTime: '09:00',
    workEndTime: '18:00',
    waterIntervalMin: 45,
    enableWaterRemind: true,
    enableWorkEndRemind: true,

    // 系统
    alwaysOnTop: true,
    autoLaunch: false,
    bossKey: 'CommandOrControl+Shift+H',
    chatKey: 'Alt+Shift+G'
  },
  lastPos: null
};

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatNowTime() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}-${day} ${h}:${min}`;
}

class PetStore {
  constructor() {
    this.dataPath = path.join(app.getPath('userData'), 'hakimi-v2-save.json');
    this.state = this.load();
    this.saveTimer = null;
  }

  load() {
    const today = getTodayStr();
    try {
      if (fs.existsSync(this.dataPath)) {
        const raw = JSON.parse(fs.readFileSync(this.dataPath, 'utf8'));
        const merged = {
          ...DEFAULT_STATE,
          ...raw,
          memories: Array.isArray(raw.memories) ? raw.memories : DEFAULT_STATE.memories,
          chatHistory: Array.isArray(raw.chatHistory) ? raw.chatHistory.slice(-40) : [],
          settings: {
            ...DEFAULT_STATE.settings,
            ...(raw.settings || {})
          }
        };
        if (merged.todayDate !== today) {
          merged.todayDate = today;
          merged.todayKeystrokes = 0;
        }
        return merged;
      }
    } catch (err) {
      console.error('[Store] 读取存档失败:', err);
    }
    return {
      ...DEFAULT_STATE,
      memories: [...DEFAULT_STATE.memories],
      chatHistory: [],
      settings: { ...DEFAULT_STATE.settings },
      todayDate: today
    };
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 600);
  }

  saveNow() {
    try {
      fs.mkdirSync(path.dirname(this.dataPath), { recursive: true });
      fs.writeFileSync(this.dataPath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch (err) {
      console.error('[Store] 保存存档失败:', err);
    }
  }

  getSnapshot() {
    return { ...this.state };
  }

  setForm(form) {
    if (form === 'motion' || form === 'big') {
      this.state.form = form;
      this.scheduleSave();
    }
    return this.getSnapshot();
  }

  setAgyConversationId(convId) {
    if (typeof convId === 'string') {
      this.state.agyConversationId = convId;
      this.scheduleSave();
    }
  }

  resetConversation() {
    this.state.agyConversationId = '';
    this.state.chatHistory = [];
    this.scheduleSave();
    return this.getSnapshot();
  }

  appendChat(role, text, extra = {}) {
    const entry = {
      id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role, // 'user' | 'pet' | 'peek'
      text,
      innerThought: extra.innerThought || '',
      emotion: extra.emotion || '',
      actionId: extra.actionId || '',
      time: formatNowTime()
    };
    this.state.chatHistory.push(entry);
    if (this.state.chatHistory.length > 40) {
      this.state.chatHistory = this.state.chatHistory.slice(-40);
    }
    if (role === 'user') {
      this.state.totalChats += 1;
    }
    this.scheduleSave();
    return entry;
  }

  addMemory(fact) {
    const clean = String(fact || '').trim();
    if (!clean || clean.length < 4) return false;
    const exists = this.state.memories.some(
      (m) => m.fact === clean || m.fact.includes(clean) || clean.includes(m.fact)
    );
    if (exists) return false;
    this.state.memories.unshift({
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      fact: clean.slice(0, 120),
      createdAt: formatNowTime()
    });
    if (this.state.memories.length > 30) {
      this.state.memories = this.state.memories.slice(0, 30);
    }
    this.scheduleSave();
    return true;
  }

  deleteMemory(id) {
    this.state.memories = this.state.memories.filter((m) => m.id !== id);
    this.scheduleSave();
    return this.getSnapshot();
  }

  recordKeystroke() {
    const today = getTodayStr();
    if (this.state.todayDate !== today) {
      this.state.todayDate = today;
      this.state.todayKeystrokes = 0;
    }
    this.state.todayKeystrokes += 1;
    this.scheduleSave();
    return this.state.todayKeystrokes;
  }

  tickMinute() {
    this.state.totalMinutes += 1;
    this.scheduleSave();
    return this.getSnapshot();
  }

  updateSettings(patch) {
    if (typeof patch.petName === 'string' && patch.petName.trim()) {
      this.state.petName = patch.petName.trim().slice(0, 14);
    }
    if (typeof patch.scale === 'number') {
      this.state.scale = Math.max(0.65, Math.min(1.5, Number(patch.scale.toFixed(2))));
    }
    if (typeof patch.fps === 'number') {
      this.state.fps = Math.max(6, Math.min(24, Math.round(patch.fps)));
    }
    if (patch.settings && typeof patch.settings === 'object') {
      const prevModel = this.state.settings.agyModel;
      const prevPersona = this.state.settings.persona;
      this.state.settings = {
        ...this.state.settings,
        ...patch.settings
      };
      // 如果切换了模型或修改了人设，顺手重置 agy 会话以便新人设立刻生效
      if (
        (patch.settings.agyModel && patch.settings.agyModel !== prevModel) ||
        (patch.settings.persona && patch.settings.persona !== prevPersona)
      ) {
        this.state.agyConversationId = '';
      }
    }
    this.scheduleSave();
    return this.getSnapshot();
  }

  setLastPos(x, y) {
    this.state.lastPos = { x: Math.round(x), y: Math.round(y) };
    this.scheduleSave();
  }
}

module.exports = { PetStore, DEFAULT_PERSONA };
