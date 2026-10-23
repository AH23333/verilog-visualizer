# Tauri 移植方案（最小改动 · 双壳共享 dist · 接入 Agent 对话窗）

> 状态：**方案已落地，且射程已被后续三十多轮超出**（2026-10-23 现读更正）。今天的事实与待决策准绳＝[`PRODUCT_FORM_AND_HANDOFF.md`](PRODUCT_FORM_AND_HANDOFF.md)，本文只当"当年为什么这么选"的档案留着，⛔ 再当路线图读。已与用户确认两点：① 宿主接入用 **Webview API 垫片（改动最小）**；② 先写本文档再落地代码。
>
> ⚠ **本文有四处与今天的产品不符**（每条都逐颗读过源码；要动这条线先读这四行）：
>
> 1. §5.2「用户首次使用在设置里选后端 + 填 Key / 本地端点」**从未实现**：`src/lib/host/agentHost.ts:88` 那颗 `configure()` 在 `src/` 里的调用点＝**0**，对话面板 `src/canvas/ChatPanel.tsx:31-46` 只发 `run`。⇒ 人改不了后端，只有 agent 自己（MCP 调 `host.agentConfig`）或测试能改。登记＝任务 #115。
> 2. §5.2「默认推荐 **Aider**」与实现相反：两壳默认都是 **mock**（`extension/src/dispatch.ts:478` 的 `String(args.backend || 'mock')`・`src-tauri/src/agent.rs:154` 的 `AgentBackend::Mock`），后端也⛔ 双档而是**三档**（mock／aider／claude）。
> 3. §5 起手那句「**不自写 agent 循环，不依赖 MCP**」已被推翻：claude 正是带着指向自家 `mcp/mcp-server.cjs` 的 `--mcp-config … --strict-mcp-config` 起的（`extension/src/agentRuntime.ts:83`・`src-tauri/src/agent.rs:146`）。**闸与账全靠这一颗依赖**（R163 整批的设计前提），摘掉它 agent 就面对裸工具面；本文其余"不依赖 MCP"的推理⛔ 成立。
> 4. §0 决定「垫片下 `host.ts` 的 `HostId` 仍是 `'vscode' | 'browser'`」是**今天还在付的那笔债**：桌面壳被读成 'vscode' 档（垫片是故意的，`src/lib/host/desktop.ts:74` 自陈），于是凡"VS Code 才有那张脸"的能力都查不出来了——`publishProblems`／`appendOutput`／`jumpToSource` 在 Rust 侧回 `Ok(Value::Null)`（`src-tauri/src/protocol.rs:1070-1093`）而调用方⛔ 知道宿主没接住；`src/canvas/CanvasApp.tsx:47` 的解构里连 `problems`/`yosysLog` 都不取，所以独立桌面上编译失败时屏幕上⛔ 一句错误正文。登记＝任务 #105。要补的是**能力声明**那颗（宿主说自己接不接得住），⛔ 往 `HostId` 里加第三个字面量当分支。
> 目标：让现有 Web SPA 同时跑在 **Tauri 桌面壳** 与 **VS Code 扩展壳** 中，共用同一份 `dist/`；并接入一套 Agent 对话窗。`.vsix` 打包路径保持不变。
> **Agent 方案修订（2026-10-20）**：放弃"webview 内自写 agent 循环"，改为**宿主后端嵌入现成 coding agent 子进程、可插拔双后端**。

---

## 0. 决策摘要

| 项 | 决策 |
|---|---|
| 宿主接入方式 | **Webview API 垫片**：Tauri 注入假的 `acquireVsCodeApi`，把 `postMessage` 路由到 Rust；Rust→SPA 消息派发成 `window message`。SPA 几乎零改动。 |
| 共享产物 | 同一份 Vite 构建 `dist/` 同时被 `extension/`（.vsix）与 `src-tauri/`（桌面 App）消费。 |
| Agent 对话窗 | **宿主后端嵌入现成 coding agent 子进程**（可插拔双后端：**Claude Agent SDK** 需 Anthropic Key / **Aider** 免 API 支持本地 Ollama）；webview 聊天面板（`assistant-ui`）只渲染流式事件，**不自行跑 agent 循环、不依赖 MCP**。 |
| `.vsix` 打包 | 不变。`extension/` 照旧 `pnpm build` + `sync-webview` + `vsce package`。 |
| 视觉皮肤 | 与宿主协议解耦：垫片用 `vscode-*` 类名只是钩子，实际 UI 是 SPA 自己的 CSS，可自由重做成非 VS Code 风格。 |

> 为什么选垫片而非干净 `tauriHost` 抽象：用户明确要"改动最小"。垫片下 `host.ts` 的 `HostId` 仍是 `'vscode' | 'browser'`，`getHost()` 逻辑不变，Rust 端只需复刻扩展侧已有的线协议。后续若想要语义正确的三态宿主，可增量演进，不影响本次落地。

---

## 1. 文件系统迁移安全性（回答核心担忧）

**结论：编译模式 / 沙盒模式的文件系统都能直接迁移，SPA 几乎不改。**

### 1.1 证据（基于实仓探查）

1. **Webview（浏览器代码）从不直读本地项目文件。**
   - 编译模式：扩展侧 `extension/src/compilePanel.ts` 用 `vscode.workspace.fs.readFile` 扫 `.v/.sv/.vh` 闭包 → `postMessage({vvh:'push',op:'compile',job})` 推给 webview。Webview 内 `yosys.wasm` 在浏览器跑（用 Emscripten 自己的内存 FS，**不碰宿主 FS**）→ 出 `circuitJson` 渲染。
   - 沙盒模式：扩展侧 `extension/src/customEditors.ts` 用 `workspace.fs.readFile` 读 `.djs` → 推 `init`；编辑后 webview 推 `edit` 回来 → 扩展 `writeFile` 落盘。
2. **`ProjectHost` 已把文件相关操作收口成 9 个 RPC 方法**（`src/lib/host/host.ts:56`）：`getConfig / saveExportFile / publishProblems / appendOutput / copyToSandbox / importLegacyData / getAllBindings / setDocBindings / jumpToSource`。`vscodeHost` 全实现，`browserHost` 把写文件的 `reject`。
3. **SPA 侧唯一的"本地"接触只有 3 处，均与项目文件无关**：① yosys.wasm 资源（打包资产，来自 `public/yosys/`）② 遗留 `localStorage` 沙盒库（正在迁走）③ `<a download>` 导出（`browserHost` 回退）。

### 1.2 推论

编译/沙盒的文件系统在**宿主后端**，不在 UI。Tauri 用 **Rust `std::fs`** 一对一替换 `vscode.workspace.fs` 即可，两种模式原样工作。**换皮肤（UI 长相）完全不接触文件系统，因此不影响迁移。**

### 1.3 仅有的 4 个窄接触点（都被垫片吸收，SPA 不改）

| # | 位置 | 现状 | 垫片下如何处理 |
|---|---|---|---|
| 1 | `src/lib/host/host.ts:101` 探测 `window.acquireVsCodeApi` | 有则走 vscodeHost | 垫片注入假的 `acquireVsCodeApi` → 仍走 vscodeHost（逻辑不变） |
| 2 | `src/hooks/useVscodeTheme.ts:10` 读 `body.vscode-dark/light` | 硬假设壳是 VS Code | 垫片在启动时为 `document.body` 注入 `vscode-dark`/`vscode-light` 类 |
| 3 | `src/doc/DocApp.tsx` 直连 `getVsCodeApiOrNull()` 发 `vvh:'doc'` 协议 | 绕过 ProjectHost | 垫片下 `getVsCodeApiOrNull()` 返回同一假桥，照常工作 |
| 4 | `src/canvas/CanvasApp.tsx` / `DocApp.tsx` 的 `window.addEventListener('message', onMessage)` 收宿主推送 | 只认 webview `postMessage` | 垫片把 Rust→SPA 消息派发成 `window` `message` 事件，监听代码不变 |

---

## 2. 架构总览

```
                同一份 Web SPA (dist/index.html, dist/doc.html)
   ┌─────────────────────────────────────────────────────────────┐
   │ 画布 / 编辑器 / 沙盒树 / (新增) Agent 对话窗                   │
   │ 只依赖: acquireVsCodeApi().postMessage · window 'message' ·    │
   │           body.vscode-* 类 · --vscode-* CSS 变量(已有 fallback) │
   └───────────────┬──────────────────────────┬──────────────────┘
                   │ 宿主协议（线协议，见 §4）   │
        ┌──────────▼──────────┐     ┌──────────▼──────────┐
        │ VS Code 扩展壳       │     │ Tauri 桌面壳         │
        │ (现有, 不动)         │     │ (新增 src-tauri/)    │
        │ dispatch/customEditors│     │ Rust 后端复刻同协议  │
        │ /compilePanel        │     │ Rust std::fs 读写    │
        │ workspace.fs         │     │ Tauri 事件/invoke    │
        │ + AgentHost(子进程)  │     │ + AgentHost(子进程)  │
        └──────────┬──────────┘     └──────────┬──────────┘
                   │                           │
            .vsix (Marketplace)         桌面 App (.msi/.app)
```

**关键不变式**：SPA 的宿主协议是"VS Code webview 线协议"（req/res + push + doc）。两个壳都实现同一套协议；VS Code 用原生 webview，Tauri 用垫片 + Rust。Agent 的"大脑"不在 SPA 内，而在宿主后端的 agent 子进程中（见 §5）。

---

## 3. 垫片设计（Tauri 注入假 `acquireVsCodeApi`）

垫片是一个**极薄 bootstrap**，在 Tauri 加载 `dist/index.html` 前执行（Tauri 的 `index.html` 头部 `<script>`，或 Rust 端 `invoke` 初始化）。职责：

### 3.1 注入假桥

```js
// 在 SPA bundle 之前执行
const tauri = window.__TAURI__; // @tauri-apps/api
window.acquireVsCodeApi = () => ({
  // SPA 调 postMessage 即发往 Rust
  postMessage: (msg) => tauri.core.invoke('vvh_request', { msg: JSON.stringify(msg) }),
  getState: () => ({}),
  setState: () => {},
});
// 主题类：依 OS / 设置注入，SPA 的 useVscodeTheme 照常读
document.body.classList.add(isDark ? 'vscode-dark' : 'vscode-light');
// Rust → SPA：把 Tauri 事件转成 window 'message'，SPA 现有监听照常收
tauri.event.listen('vvh-message', (e) => {
  window.dispatchEvent(new MessageEvent('message', { data: e.payload }));
});
```

### 3.2 消息双向桥

- **SPA → Rust**：`bridge().postMessage({vvh, id, method, args})` → `vvh_request` invoke → Rust 处理 → `vvh-message` 事件回 `{vvh:'res', id, ok, data/error}`。
- **Rust → SPA（推送）**：Rust 主动 `emit('vvh-message', {vvh:'push', op:'compile'|'sim'|'export'|'configChanged'})` 或 `{vvh:'doc', op:'init'|'revert'}`。
- SPA 现有 `onMessage`（`vscodeHost.ts:52`、`CanvasApp.tsx`、`DocApp.tsx`）**无需改动**，因为收到的是标准 `window` `message` 事件。

### 3.3 为什么 SPA 几乎零改动

垫片在"宿主边界"把 VS Code webview 的契约模拟出来，SPA 看到的仍是 `acquireVsCodeApi` + `window message`。`getHost()` 仍判定为 `'vscode'`，继续返回 `vscodeHost`，其 RPC 实现原样工作（只是底层从"扩展进程"变成"Rust 进程"）。`HostId` 枚举、`ProjectHost` 接口、`browserHost` 全部不动。

---

## 4. Rust 后端协议（对照扩展现有实现）

Rust 端需实现与 `extension/src/dispatch.ts`、`customEditors.ts`、`compilePanel.ts` **同形的线协议**。命令/推送清单：

| 线协议方法 | 扩展侧现状 | Tauri Rust 实现 |
|---|---|---|
| `getConfig` | `dispatch.ts` 读 `contributes.configuration` | Rust 读内置默认配置（TOML/JSON），无 VS Code 设置 UI 时回默认 |
| `saveExportFile` | `showSaveDialog` + `workspace.fs.writeFile`（base64→bytes） | Rust 调系统保存对话框 / 直接写用户目录 |
| `publishProblems` / `appendOutput` | `DiagnosticCollection` / `OutputChannel` | 可选：写本地日志或 SPA 内 Problems 面板（no-op 亦可） |
| `copyToSandbox` | 建目录 + 写 `.djs` | Rust `std::fs` 建目录、写文件 |
| `importLegacyData` | localStorage→工作区文件 | 读 SPA 迁来的数据写盘 |
| `getAllBindings` / `setDocBindings` | 目录链 `.verilogviz.json` | Rust 读写各目录 JSON |
| `jumpToSource` | `openTextDocument`+`revealRange` | 调系统默认编辑器打开文件并定位（或 no-op） |
| push `compile` | `compilePanel` 读 `.v` 闭包后推 | Rust 读工作区 `.v` 闭包，推 `compile` job |
| push `doc init/revert` | `customEditors` 读 `.djs` 推 | Rust 读 `.djs` 推 `init`；收 `edit` 写回 |

**文件读写替换点**：`vscode.workspace.fs.readFile/writeFile` → Rust `std::fs::read/write`（路径解析、重名 `(n)` 递增逻辑照搬 `dispatch.ts`）。

**yosys 资产**：`public/yosys/` 随 `dist/` 一并被 Tauri `serve` 或打包进 `src-tauri/` 资源目录；`index.html` 已用相对 `<base>` 注入，Tauri 资源协议下仍可用。

---

## 5. Agent 对话窗（嵌入现成 agent，可插拔双后端）

> **关键修正（2026-10-20）**：agent 的"大脑"**不在 webview 里跑**。webview 沙箱没有 `process`/`fs`，跑不了 shell。
> 现成 coding agent（Claude Code / Aider）作为**子进程跑在宿主后端**，原生拥有 OS 文件系统与 shell。
> webview 只负责渲染聊天界面与流式事件。**不自写 agent 循环，不依赖 MCP。**

### 5.1 为什么不自写 agent 循环

- `assistant-ui` 只做 UI 渲染；Vercel AI SDK 若在 webview 内跑循环，也只有 `fetch` 调 LLM 的能力，**无 `child_process`、跑不了 shell** → 连 `iverilog`/`git` 都调不动。
- 自写 langgraph 类循环 = 重复造 Claude Code / Aider 已做好的文件编辑、补丁、git、子 agent 编排，**月级工作量且体验差**。
- 结论：**嵌入现成 agent 子进程**，宿主后端 spawn 它、`cwd` 设为项目目录，它自己读写文件 + 跑 shell。

### 5.2 可插拔后端（用户自选）

| 后端 | 包/命令 | 模型要求 | 文件/Shell | 嵌入方式 |
|---|---|---|---|---|
| **Claude Agent SDK** | `@anthropic-ai/claude-code` / `claude-agent-sdk` | Anthropic API Key | 原生（Read/Edit/Write/Bash/Git/Search） | Node 子进程，`query()` 流式 typed 事件，`cwd`+`allowedTools`+`deniedTools` 控权限 |
| **Aider** | `aider-chat`（Python，Apache 2.0） | 任意（含本地 Ollama / DeepSeek，**免 API**） | 原生（多文件改 + 自动 git commit + lint/test） | Python 子进程或 `from aider.coders import Coder` |

- 用户首次使用在设置里选后端 + 填 Key / 本地端点；两后端实现同一 `AgentHost` 接口（§5.3），UI 无感知。
- 默认推荐 **Aider**（免 API、本地模型即可跑通"开箱能用"），有 Anthropic Key 的用户可切 **Claude Agent SDK** 获更成熟体验。
- 模型无关性说明：Claude Agent SDK 绑定 Anthropic；Aider 经 litellm 接几乎任意 LLM，**是"免 API 免费模型用户"的主路径**。

### 5.3 AgentHost 抽象层（宿主后端内）

宿主后端新增一层 `AgentHost`，屏蔽两个后端的差异，向 webview 暴露统一事件流：

```
AgentHost (宿主后端内)
├─ spawn(backend: 'claude'|'aider', cwd: projectDir, opts)
├─ sendPrompt(text)                      // 用户消息入
├─ onEvent(cb: (e: AgentEvent)=>void)    // 流式事件出
│     AgentEvent = { type:'text'|'tool_use'|'bash_exec'|'file_write'|'result'|'error', ... }
└─ abort()
```

- **VS Code 壳**：`extension/src/agentHost.ts` 用 `child_process.spawn` 起 agent（Node 进程直接跑 Claude Agent SDK；或 spawn `python -m aider`）。
- **Tauri 壳**：Rust 端 `std::process::Command` 起同种子进程，经 Tauri event 把 `AgentEvent` 转给 webview。
- 两者都把 `cwd` 锁定在**项目目录** → agent 的读写/shell 直接作用于真实工程，**不需要过 `host.ts` 桥**（它本就在信任的宿主进程里）。
- 安全收口：`cwd` 限制在工程根内；`deniedTools`/allowlist 拦截 `rm -rf`、`:(){` 等危险命令；长输出截断避免撑爆上下文。

### 5.4 webview 聊天面板（只渲染，不跑逻辑）

- UI 用 `assistant-ui` 渲染 `AgentEvent` 流（文本气泡、工具调用卡片、bash 输出、文件改动 diff 预览）。
- webview → 宿主后端：用户消息经 `postMessage`/`invoke` 发 `agent.sendPrompt`。
- 宿主后端 → webview：事件流经 `window message`（VS Code）/ Tauri event（Tauri）派发，`AgentPanel` 订阅渲染。
- **`host.ts` 缝仅服务于 App 自有 UI 工具**（渲染画布、打开文件、Problems），与 agent 自身的文件/Shell 操作解耦，互不干扰。

### 5.5 布局

`AgentPanel` 作为右侧一等公民面板，与中间 Monaco 编辑器 / 画布平级（复用现有三栏布局）。agent 改动的 `.v`/`.djs` 由宿主文件监听刷新画布（可选增强）。

---

## 6. `.vsix` 打包不受影响

`extension/` 的消费链不变：`pnpm build`（产 `dist/`）→ `sync-webview.js`（拷 `dist` 到 `extension/webview/`）→ `vsce package`。因为 `dist/` 已做到宿主无关（垫片在 Tauri 侧补齐，而非改 `dist/`），同一构建产物两处复用。

---

## 7. 分阶段任务与文件清单

- **P0（本文件）**：移植方案定稿。✅
- **P1 SPA 侧最小改造（近零）**：确认 `getHost` 在垫片下走 vscodeHost；`useVscodeTheme` 在垫片注入类后正常；核对 `CanvasApp/DocApp` 的 `window message` 监听可被子垫片派发。一般无需改代码，仅做兼容性验证。
- **P2 Tauri 工程骨架（需本机 Rust + WebView2）**：
  - 新增 `src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、`src-tauri/src/main.rs`（含 `vvh_request` command 与 `vvh-message` 事件）。
  - Rust 实现 §4 协议（文件读写、配置、导出、绑定、compile/doc 推送）。
  - 注入垫片脚本到 `index.html` 头部。
  - ✅ **已落地（2026-10-20）**：`src-tauri/` 完整骨架已建（`Cargo.toml`/`build.rs`/`tauri.conf.json`/`src/main.rs`/`src/protocol.rs`/`src/agent.rs`），`pnpm app` 改为 `tauri dev`；垫片注入 `index.html` 与 `doc.html`；agent 后端（mock/aider/claude）在 Rust 侧复刻（spawn 子进程 + NDJSON 解析 + `vvh-message` 流式回传）。`app:vscode` 保留原 VS Code 启动。`src-tauri/target` 已加入 `.gitignore`。
- **P3 Agent 对话窗（嵌入现成 agent，可插拔）**：新增宿主后端 `AgentHost` 抽象 + 两个后端适配器（`claude` / `aider`）；webview 侧 `pnpm add @assistant-ui/react`，新增 `src/agent/AgentPanel.tsx` 渲染 `AgentEvent` 流 + 后端选择 / Key 配置 UI；VS Code 壳 `extension/src/agentHost.ts` 用 `child_process` spawn，Tauri 壳 Rust 端 `std::process::Command` spawn，事件经现有消息通道回传。
- **P4 皮肤与打磨**：按需把 SPA 视觉从 VS Code 风格重做成自定义皮肤（与协议无关）；托盘模式（Tauri 常驻 + "打开画布"重开，解决关闭后找回）。

---

## 8. 风险与开放问题

- **本沙箱无 Rust/WebView2**：P2 只能产出配置与 Rust 桩，需用户本机 `cargo tauri dev` 编译验证。
- **`localStorage` 遗留沙盒库**：若 P2 前未完全迁走 `sandboxStore`，Tauri 下行为与 VS Code 一致（仍是浏览器存储），但跨壳不共享；建议 P1/P2 期间完成 `importLegacyData` 迁移。
- **`jumpToSource` 在 Tauri 下语义**：系统编辑器打开 + 定位行号，体验弱于 VS Code 内跳转，可接受为 no-op 或基础打开。
- **MCP 可选外挂**：Tauri 下若要保留 MCP，需 Rust 侧起一个 localhost 端口桥（类比现有 `mcp-server.cjs` 的命名管道），作为 P2 之后的增强，不阻塞主路径。
- **`studio/` Code - OSS fork 已废止**：与本方案无关，不再维护。
- **Agent 运行时依赖（P3 开放项）**：Claude Agent SDK 需 Node 运行时、Aider 需 Python。桌面 App 打包时要决定是 sidecar 内置还是要求用户本机已装（VS Code 壳复用扩展宿主的 Node 即可）。建议先以"用户本机已装 + 设置里指定可执行路径"起步，后续再考虑内置 sidecar。
- **Agent 与画布联动**：agent 经 OS 直接改文件，画布需靠宿主文件监听（而非 `host.ts` 桥）感知变更并重渲染；这是 §5.5 的可选增强，不阻塞 P3 主路径。
