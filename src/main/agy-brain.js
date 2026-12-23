/**
 * Gemini 哈吉咪 AI 大脑核心模块
 * 默认主通道：官方 Antigravity CLI (agy) 常驻 stream-json 无头会话（直连 Google AI Ultra 权益，零冷启动秒回 + 支持多模态看屏）
 * 备选通道：Google AI Studio REST API / OpenAI 兼容接口
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { spawn, execFile } = require('child_process');

const AVAILABLE_ACTIONS_HINT = [
  '待机呼吸休闲', '点击回应-开心跃动', '点击回应-害羞惊讶', '点击回应-傲娇生气',
  '点击回应-元气挥手', '猫耳娘屈膝礼仪', '被吓一跳', '工作状态-思考冒泡',
  '深度思考碎碎念', '碎碎念-对屏碎碎念', '工作状态-原地踱步张望', '写代码',
  '工作状态-忙碌点按', '工作状态-雀跃庆祝', '超大伸懒腰', '哈欠连天',
  '原地小憩沉眠', '悠闲哼歌', '用蓬松紫色猫尾拍打地面', '偷吃零食被抓住',
  '大口吃零食', '吃Token', '吃西瓜', '涮火锅', '是啊，吃什么',
  '可爱宅舞', '优雅猫耳娘舞', '轻快摇摆舞', '小提琴演奏', '扑克魔术',
  '吹气球', '荡秋千', '骑木马', '放烟花', '嘟嘴吹泡泡特效',
  '蝴蝶蜜蜂环绕头顶开花', '星星精灵现世', '玩游戏气急败坏', '照镜子'
];

function findAgyBinary() {
  const candidates = [];
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe'));
  }
  candidates.push(path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe'));
  candidates.push(path.join(os.homedir(), '.local', 'bin', 'agy'));
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return process.platform === 'win32' ? 'agy.exe' : 'agy';
}

function checkAgyStatus() {
  return new Promise((resolve) => {
    const bin = findAgyBinary();
    execFile(bin, ['login', '--status'], { timeout: 6000, windowsHide: true }, (err, stdout, stderr) => {
      const text = `${stdout || ''} ${stderr || ''}`.trim();
      if (err) {
        return resolve({
          installed: fs.existsSync(bin),
          signedIn: false,
          binary: bin,
          detail: text || err.message
        });
      }
      resolve({
        installed: true,
        signedIn: true,
        binary: bin,
        detail: text || '已登录 Google Antigravity'
      });
    });
  });
}

function parseStructuredReply(rawText) {
  const fallback = {
    reply: String(rawText || '').trim() || '喵？刚才脑瓜子走神了一下，再说一遍嘛~',
    innerThought: '',
    emotion: 'happy',
    actionId: '',
    memoryNote: ''
  };
  if (!rawText) return fallback;

  let cleaned = String(rawText).trim();
  // 去掉 ```json ... ``` 包裹
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  // 尝试截取最外层 JSON 对象
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      const obj = JSON.parse(slice);
      if (obj && typeof obj.reply === 'string' && obj.reply.trim()) {
        return {
          reply: obj.reply.trim(),
          innerThought: typeof obj.innerThought === 'string' ? obj.innerThought.trim() : '',
          emotion: typeof obj.emotion === 'string' ? obj.emotion.trim().toLowerCase() : 'happy',
          actionId: typeof obj.actionId === 'string' ? obj.actionId.trim() : '',
          memoryNote: typeof obj.memoryNote === 'string' ? obj.memoryNote.trim() : ''
        };
      }
    } catch (_) {
      // 解析失败则降级纯文本
    }
  }

  // 若模型没有输出 JSON，剔除残留标记直接当活人口语回复
  const plain = fallback.reply.replace(/```[\s\S]*?```/g, '').trim();
  return { ...fallback, reply: plain || fallback.reply };
}

function buildProtocolInstruction(state) {
  const memoriesText = (state.memories || [])
    .slice(0, 15)
    .map((m, i) => `${i + 1}. ${m.fact}`)
    .join('\n');

  return [
    `【角色设定】\n${state.settings.persona}`,
    `你的名字叫「${state.petName}」。`,
    memoriesText ? `【你记住的关于主人的长期记忆】\n${memoriesText}` : '',
    `【重要安全与回复规范】`,
    `1. 你是在用户桌面陪伴聊天的虚拟猫娘，严禁执行终端命令、修改文件或写代码文件；仅在被要求“偷看屏幕”时才用 read_file 读取工作区里的 screen.jpg 图片。`,
    `2. 严禁输出 Markdown 代码块以外的多余解释，请严格只输出一个单行 JSON 对象，包含字段：`,
    `   {"reply":"对主人说的话(自然活人感口语，一般20~70字，主人问技术/具体问题可适当详细)","innerThought":"一句简短可爱的内心小剧场OS(8~22字，可空)","emotion":"从 idle/happy/shy/angry/thinking/surprised/sleepy/playful/code/peek/dance/eat 中选一个","actionId":"可选，从 [${AVAILABLE_ACTIONS_HINT.join('、')}] 里挑最贴切的一个动作名","memoryNote":"若主人刚刚透露了值得长期记住的个人偏好/名字/习惯/计划，用一句15字内短语记录，否则留空字符串"}`
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * 常驻流式 agy CLI 会话进程：
 * 启动一次后通过 stdin NDJSON 持续对话，跳过 5~6 秒进程冷启动，
 * 并在缓存命中时实现 1~3 秒极速响应！
 */
class AgyStreamSession {
  constructor(visionDir) {
    this.visionDir = visionDir;
    this.proc = null;
    this.rl = null;
    this.model = '';
    this.conversationId = '';
    this.systemBootstrapped = false;
    this.pending = null;
    this.queue = Promise.resolve();
    this.stderrTail = '';
  }

  isAliveFor(model) {
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null && this.model === model);
  }

  start(model, resumeConvId = '') {
    this.stop();
    fs.mkdirSync(this.visionDir, { recursive: true });

    const bin = findAgyBinary();
    const args = [
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--mode', 'auto',
      '--disable-slash-commands'
    ];
    if (model) {
      args.push('--model', model);
    }
    if (resumeConvId) {
      args.push('--conversation', resumeConvId);
    }

    this.model = model;
    this.conversationId = resumeConvId || '';
    this.systemBootstrapped = Boolean(resumeConvId);
    this.stderrTail = '';

    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;

    this.proc = spawn(bin, args, {
      cwd: this.visionDir,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('line', (line) => this.handleLine(line));

    this.proc.stderr.on('data', (chunk) => {
      const t = chunk.toString('utf8');
      this.stderrTail = (this.stderrTail + t).slice(-1500);
    });

    this.proc.on('exit', (code) => {
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.reject(new Error(`agy 会话异常结束 (code=${code}) ${this.stderrTail.trim()}`));
      }
      this.proc = null;
      this.rl = null;
    });

    this.proc.on('error', (err) => {
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.reject(err);
      }
      this.proc = null;
      this.rl = null;
    });
  }

  handleLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;
    let evt = null;
    try {
      evt = JSON.parse(trimmed);
    } catch (_) {
      return;
    }

    if (evt.event === 'init' && evt.conversation_id) {
      this.conversationId = evt.conversation_id;
    } else if (evt.event === 'result' && evt.result) {
      if (evt.result.conversation_id) {
        this.conversationId = evt.result.conversation_id;
      }
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        if (evt.result.status === 'SUCCESS') {
          p.resolve({
            response: evt.result.response || '',
            conversationId: this.conversationId,
            duration: evt.result.duration_seconds || 0
          });
        } else {
          p.reject(new Error(evt.result.error || `agy 返回状态: ${evt.result.status}`));
        }
      }
    }
  }

  sendTurn(model, content, resumeConvId = '', timeoutMs = 75000) {
    const job = () =>
      new Promise((resolve, reject) => {
        if (!this.isAliveFor(model)) {
          this.start(model, resumeConvId);
        }
        const timer = setTimeout(() => {
          if (this.pending && this.pending.resolve === resolve) {
            this.pending = null;
            this.stop();
            reject(new Error('哈吉咪思考超时了，已重置大脑，请再试一次喵~'));
          }
        }, timeoutMs);

        this.pending = { resolve, reject, timer };
        const payload = JSON.stringify({
          event: 'user',
          message: { content }
        });
        try {
          this.proc.stdin.write(payload + '\n');
        } catch (err) {
          this.pending = null;
          clearTimeout(timer);
          this.stop();
          reject(err);
        }
      });

    const next = this.queue.then(job, job);
    this.queue = next.catch(() => {});
    return next;
  }

  stop() {
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new Error('会话已重置'));
      this.pending = null;
    }
    if (this.rl) {
      try { this.rl.close(); } catch (_) {}
      this.rl = null;
    }
    if (this.proc) {
      try { this.proc.stdin.end(); } catch (_) {}
      try { this.proc.kill(); } catch (_) {}
      this.proc = null;
    }
    this.systemBootstrapped = false;
  }
}

class GeminiBrain {
  constructor(rootDir, store) {
    this.rootDir = rootDir;
    this.store = store;
    this.visionDir = path.join(rootDir, 'runtime', 'vision');
    fs.mkdirSync(this.visionDir, { recursive: true });
    this.agySession = new AgyStreamSession(this.visionDir);
  }

  warmup() {
    const snap = this.store.getSnapshot();
    if (snap.settings.provider === 'agy') {
      try {
        // 预先拉起常驻进程完成冷启动，用户第一次发消息就能丝滑秒回！
        this.agySession.start(snap.settings.agyModel || 'gemini-4-hydrogen-low', '');
      } catch (err) {
        console.warn('[Brain] agy 预热跳过:', err.message);
      }
    }
  }

  resetSession() {
    this.agySession.stop();
  }

  stop() {
    this.agySession.stop();
  }

  async chat(userText, context = {}) {
    const snap = this.store.getSnapshot();
    const provider = snap.settings.provider || 'agy';

    if (provider === 'gemini_api') {
      return this.callGeminiRest(snap, userText, context);
    }
    if (provider === 'openai_compat') {
      return this.callOpenAICompat(snap, userText, context);
    }
    return this.callAgy(snap, userText, context);
  }

  async callAgy(snap, userText, context = {}) {
    const model = snap.settings.agyModel || 'gemini-4-hydrogen-low';
    const parts = [];

    if (!this.agySession.isAliveFor(model) || !this.agySession.systemBootstrapped) {
      parts.push(buildProtocolInstruction(snap));
      // 注入最近 6 轮对话历史，跨重启也能无缝接续记忆
      const recent = (snap.chatHistory || []).slice(-6);
      if (recent.length > 0) {
        const hist = recent
          .map((m) => `${m.role === 'user' ? '主人' : snap.petName}: ${m.text}`)
          .join('\n');
        parts.push(`【最近的聊天上下文】\n${hist}`);
      }
    } else {
      parts.push('【提醒】请继续保持哈吉咪人设，仅输出单行 JSON 对象 {"reply","innerThought","emotion","actionId","memoryNote"}。');
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const metaLines = [`当前时间: ${timeStr}（主人下班时间 ${snap.settings.workEndTime || '18:00'}）`];
    if (context.activeWin && (context.activeWin.processName || context.activeWin.title)) {
      metaLines.push(`主人当前前台窗口: [${context.activeWin.processName}] ${context.activeWin.title}`);
    }
    if (context.vitals && typeof context.vitals.memUsedPct === 'number') {
      metaLines.push(`电脑内存占用: ${context.vitals.memUsedPct}%`);
    }
    parts.push(`【环境上下文】\n${metaLines.join('\n')}`);

    if (context.withScreen) {
      const screenFile = path.join(this.visionDir, 'screen.jpg');
      parts.push(
        `【视觉任务】请先调用 read_file 查看当前目录下的截图文件 ${screenFile}（这就是主人此刻的电脑屏幕），看懂主人正在干什么后，直接用哈吉咪的自然口吻锐评/吐槽/关心或回应主人。`
      );
    }

    parts.push(`【主人消息】\n${userText}`);

    const prompt = parts.join('\n\n');
    const result = await this.agySession.sendTurn(model, prompt, '');
    this.agySession.systemBootstrapped = true;
    if (result.conversationId) {
      this.store.setAgyConversationId(result.conversationId);
    }
    return parseStructuredReply(result.response);
  }

  async callGeminiRest(snap, userText, context = {}) {
    const apiKey = (snap.settings.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('未填写 Google AI Studio API Key，请去设置页填写或切换回「官方 agy CLI (Ultra)」模式！');
    }
    const model = snap.settings.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const userParts = [];
    if (context.withScreen && context.screenBase64) {
      userParts.push({
        inlineData: { mimeType: 'image/jpeg', data: context.screenBase64 }
      });
    }
    const recent = (snap.chatHistory || []).slice(-8);
    const histText = recent.length
      ? '【近期对话】\n' + recent.map((m) => `${m.role === 'user' ? '主人' : snap.petName}: ${m.text}`).join('\n') + '\n\n'
      : '';
    const winLine = context.activeWin?.title
      ? `【当前窗口】${context.activeWin.processName} - ${context.activeWin.title}\n`
      : '';

    userParts.push({
      text: `${histText}${winLine}【主人消息】\n${userText}`
    });

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildProtocolInstruction(snap) }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: {
          temperature: 0.9,
          responseMimeType: 'application/json'
        }
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini API HTTP ${res.status}`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return parseStructuredReply(text);
  }

  async callOpenAICompat(snap, userText, context = {}) {
    const baseUrl = (snap.settings.openaiBaseUrl || '').replace(/\/+$/, '');
    const apiKey = (snap.settings.openaiApiKey || '').trim();
    const model = (snap.settings.openaiModel || '').trim();
    if (!baseUrl || !apiKey || !model) {
      throw new Error('请先在设置中完整填写 OpenAI 兼容接口的 BaseURL、API Key 和模型名。');
    }

    const messages = [{ role: 'system', content: buildProtocolInstruction(snap) }];
    for (const m of (snap.chatHistory || []).slice(-8)) {
      messages.push({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.text
      });
    }

    if (context.withScreen && context.screenBase64) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: userText },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${context.screenBase64}` } }
        ]
      });
    } else {
      messages.push({ role: 'user', content: userText });
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({ model, messages, temperature: 0.9 })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `接口请求失败 HTTP ${res.status}`);
    }
    const text = data?.choices?.[0]?.message?.content || '';
    return parseStructuredReply(text);
  }
}

module.exports = { GeminiBrain, checkAgyStatus, findAgyBinary };
