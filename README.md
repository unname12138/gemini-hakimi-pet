# Gemini 哈吉咪桌面虚拟伴侣 (Gemini Hakimi Pet)

[![Code License: MIT](https://img.shields.io/badge/Code-MIT-blue.svg)](./LICENSE)
[![Assets License: CC BY-NC-SA 4.0](https://img.shields.io/badge/Character%20Assets-CC%20BY--NC--SA%204.0-orange.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)
![Platform: Windows](https://img.shields.io/badge/Platform-Windows-lightgrey.svg)
![Electron 45](https://img.shields.io/badge/Electron-45-47848F.svg)

一款基于 **Electron** 打造的活人感桌面虚拟伴侣，结合 **120 帧透明 WebP 精灵表动画引擎**、**大/小猫猫双形态**，以及 **官方 Antigravity CLI (`agy`) / Google Gemini API / OpenAI 兼容接口**，支持桌面贴身悬浮直聊、多模态“偷看屏幕”主动吐槽、内心独白 OS、长期记忆与摸鱼小助手。

> **非官方同人项目 & 形象来源声明**：本项目与 Google / Gemini 官方无关。内置引用的 120 帧 Gemini 猫耳娘动画素材包来自开源项目 **[hunmer/aboutme-pets](https://github.com/hunmer/aboutme-pets)**，角色基础立绘源自 **[lokicorvus/crosspet](https://github.com/lokicorvus/crosspet)**，均遵循 **[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)** 许可协议（署名、非商业性使用、相同方式共享）。完整溯源与致谢见 [形象来源、开源致谢与许可协议](#形象来源开源致谢与许可协议)。

---

## 核心特性

### 1. 告别静态平移：120 帧连贯动作引擎 + 双形态
* **100 套 120 帧透明 WebP 动作**：接入开源素材库 **[hunmer/aboutme-pets](https://github.com/hunmer/aboutme-pets)**（[在线预览](https://hunmer.github.io/aboutme-pets/)）的 Gemini 动作包（基础立绘源自 **[lokicorvus/crosspet](https://github.com/lokicorvus/crosspet)**），通过 Canvas 逐帧播放引擎（`src/renderer/sprite-engine.js`）驱动，走路/奔跑严格同步脚步帧区间，彻底告别贴纸平移滑冰。
* **分区触摸 & 真实物理手感**：支持 `head` / `body` 分区触摸、连戳触发傲娇炸毛、全屏自由上拉停靠（输入法悬浮条手感）或开启松手重力回落任务栏 + 落地压缩缓冲。
* **35+ 不重复自主活人微行为**：空闲时洗牌轮播跳舞、荡秋千、骑木马、吹泡泡、小提琴、扑克魔术、吃西瓜、打瞌睡惊醒等动作；敲键盘时自动陪你写代码/拍桌。
* **双形态随时切换**：平时用 120 帧 Q 版猫耳娘小猫猫，随时可一键切换内置的**星穹精绘少女大猫猫**形态（也支持往 `skins/` 目录放入自己的 PNG/GIF 换肤）。

### 2. 真正有灵魂的 Gemini 对话与视觉感知
* **三通道正规接入（本地直连，无第三方中转）**：
  1. **官方 Antigravity CLI (`agy`) 常驻流式无头会话（默认）**：自动保持 `agy --input-format stream-json --output-format stream-json` 长连接，支持 Google AI Ultra / Antigravity 账号正规权益，跳过冷启动秒回。
  2. **Google AI Studio 官方 Gemini API Key**：支持原生态 REST + 多模态识图。
  3. **OpenAI 兼容接口**：自由接入任意兼容模型。
* **独立透明伴随气泡窗 (`bubbleWin`)**：对话气泡与内心独白独立于猫猫窗口之外，按内容动态撑开高度，并根据猫猫所在屏幕位置自动在**上 / 下 / 左 / 右**四向避让，绝不裁切文字、绝不被底部按钮或猫猫遮挡，且 `focusable: false` 永不抢占输入焦点。
* **桌面极简直聊 & 偷看屏幕主动吐槽**：
  * 双击猫猫或按 `Alt + Shift + G` 随时呼出脚边悬浮直聊框，支持勾选 `👀` 附带当前屏幕画面一起聊。
  * 开启定时偷看后，会在你停下打字的间隙悄悄看一眼屏幕并结合前台窗口信息锐评吐槽（忙正事打字时自动避让防打扰）。
* **内心独白 OS + 本地长期记忆**：每次聊天可同步触发情绪动作、飘出半透明内心小剧场，并自动提炼你的习惯与偏好持久化到本地记忆库（可在控制台随时增删改）。

### 3. 打工人实用小助手
* 自定义上下班时间与 **18:00 下班实时倒计时**、提前 15 分钟冲刺提醒与准点下班放礼花。
* 温柔喝水提醒与打卡互动。
* **全局老板键 `Ctrl + Shift + H`**：一秒隐藏猫猫与气泡进系统托盘，再按一次闪现归位。

---

## 快速开始（Windows）

### 1. 环境准备
* **Node.js** `>= 20`（推荐 22+）
* （可选，使用默认通道时）安装并登录官方 **Antigravity CLI (`agy`)**：
  ```powershell
  irm https://antigravity.google/cli/install.ps1 | iex
  agy login
  ```
  > 如果你使用 Google AI Studio API Key 或 OpenAI 兼容接口，无需安装 `agy`，启动后在「🧠 控制台 → 大脑与偷看」中切换通道并填写 Key 即可。

### 2. 克隆与安装
```bash
git clone https://github.com/unname12138/gemini-hakimi-pet.git
cd gemini-hakimi-pet
npm install
```

### 3. 拉取 120 帧动作素材包
为了保持仓库轻量并尊重上游素材许可，仓库不包含约 190 MB 的 WebP 动作包二进制文件；运行以下命令可直接从上游开源仓库 **[hunmer/aboutme-pets](https://github.com/hunmer/aboutme-pets)**（`pets/gemini`）一键拉取：
```bash
# 拉取 32 个核心高频动作（推荐，约 60 MB；其余动作可在应用内按需缓存）
npm run download-actions

# 或一次性离线缓存全部 100 个动作（约 190 MB）
npm run download-actions:all
```

### 4. 启动哈吉咪
* **无黑框静默启动（推荐）**：直接双击 [`启动哈吉咪.vbs`](./启动哈吉咪.vbs)（可右键发送到桌面快捷方式）。
* **命令行启动**：运行 `npm start` 或双击 [`启动哈吉咪.bat`](./启动哈吉咪.bat)。

---

## 常用交互与快捷键

| 操作 / 快捷键 | 功能 |
| :--- | :--- |
| **双击猫猫** / `Alt + Shift + G` | 呼出桌面贴身悬浮直聊输入框 |
| **右键猫猫 / 托盘图标** | 打开完整菜单（切大小猫、偷看屏幕、才艺表演、开关设置等） |
| **按住拖动猫猫** | 满屏自由拖放停靠（输入法手感，可在右键菜单开启/关闭重力回落） |
| **轻摸头 / 戳肚子 / 连戳 4 次** | 分区互动反馈 / 触发傲娇炸毛哈气 |
| `Ctrl + Shift + H` | **老板键**一键隐藏进托盘 / 再次按下召回 |

---

## 隐私与安全说明
* **全本地运行**：所有配置、聊天记录、长期记忆均保存在本地系统用户数据目录，绝不上传至任何第三方统计服务器。
* **屏幕感知隐私**：仅在你手动点击 `👀` 或主动开启定时偷看时截取低清图至临时路径 `runtime/vision/screen.jpg`（每次覆盖写入），仅发往你本人配置的官方模型通道。
* **键盘联动安全**：`src/main/keyhook.js` 仅监听按键按下的节奏脉冲信号用于触发拍桌/写代码动画，**绝不读取、记录或传输任何具体按键字符与键码**。

---

## 形象来源、开源致谢与许可协议

本项目采用**代码与角色素材分离授权**，特别感谢以下开源项目与社区创作者的贡献：

| 项目 / 来源 | 在本仓库中的使用范围 | 许可协议 |
| :--- | :--- | :--- |
| **[hunmer/aboutme-pets](https://github.com/hunmer/aboutme-pets)**（[在线预览](https://hunmer.github.io/aboutme-pets/)） | [`assets/aboutme-gemini/`](./assets/aboutme-gemini/) 中的 `avatar.webp`、`manifest.json`、`actions.json`，以及通过 [`scripts/download-aboutme-core.js`](./scripts/download-aboutme-core.js) 与 `pack-manager.js` 按需拉取的 100 套 120 帧 Gemini 透明 WebP 精灵表动画 | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) |
| **[lokicorvus/crosspet](https://github.com/lokicorvus/crosspet)**（跨 AI 桌宠） | 上述 `aboutme-pets` 中 Gemini 猫耳娘动作包所基于的角色基础立绘形象 | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans) |
| **[lshhhhhhh/ai-school-op](https://github.com/lshhhhhhh/ai-school-op)** / **[AwesomeHou/openpet-ai-girls](https://github.com/AwesomeHou/openpet-ai-girls)** | 社区流行的 Gemini 娘拟人化设定参考（猫耳、异色瞳、四芒星发饰，`crosspet` 上游社区溯源） | 见各自原仓库说明 |
| 本项目大/小猫猫立绘（[`assets/sprites/`](./assets/sprites/)） | 参考社区 Gemini 娘 / 哈吉咪设定及 B 站同人创作灵感（[养Gemini，当赛博皇帝](https://www.bilibili.com/video/BV1YMyPzbEuY/)）使用 AI 重绘的双形态静态立绘 | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)（非商业使用） |
| 本项目程序源代码（`src/`、`scripts/`） | Electron 桌面应用主程序、伴随气泡窗、动作播放引擎与多通道大脑接入代码 | [MIT License](./LICENSE) |

### 授权与免责说明
* **代码授权**：本项目源代码遵循 **[MIT License](./LICENSE)** 开源。
* **角色素材授权**：上述第三方及二创角色形象、立绘与动作包均遵循 **[知识共享 署名-非商业性使用-相同方式共享 4.0 国际许可协议（CC BY-NC-SA 4.0）](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)**，详见 [`assets/aboutme-gemini/NOTICE.txt`](./assets/aboutme-gemini/NOTICE.txt)。使用时须遵守：
  1. **署名（BY）**：保留对 `hunmer/aboutme-pets`、`lokicorvus/crosspet` 及社区原作者的署名；
  2. **非商业性使用（NC）**：仅供个人学习与娱乐，**禁止用于任何商业用途**；
  3. **相同方式共享（SA）**：基于这些形象与动作素材的二次创作须采用相同协议发布。
* **商标与版权声明**：`Google`、`Gemini`、`Antigravity` 等名称为 Google LLC 商标，本项目为非官方同人爱好者作品。如果您是相关形象或素材的原作者并对使用方式有任何异议，请提 Issue 联系，我们将第一时间修改或移除。
