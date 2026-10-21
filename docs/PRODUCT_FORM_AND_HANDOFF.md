# Verilog Visualizer — 预期产品形态与交接文档

> 用途：本文档面向**接手本项目的下一位代理 / 协作者**，先把「最终要做成什么产品」讲清楚，
> 再把「当前代码到底实现到哪一步、哪些是有意简化、怎么跑起来、下一步该干什么」列明白。
> 读本文即可在不翻完全部历史的情况下安全开工。
>
> 关联文档：
> - `docs/TAURI_PORT_PLAN.md` — 移植方案正本（双壳共享 dist + 垫片 + Agent 方案决策），本文是其「落地态」快照。
> - `docs/HANDOFF.md` — 早期批次（R160 API 收编 / MCP 桥 / 真宿主测试）的交接正本，与本文件是**不同工作线**，勿混淆。
> - `docs/ARCHITECTURE.md` / `docs/API_REFERENCE.md` — 既有 SPA 与扩展壳内部结构，按需查阅。

---

## 0. 一句话定位

**Verilog Visualizer 是一个「Verilog 电路可视化」工具**：用户在画布上看到电路结构、跑仿真、看波形，
并可以写 `.v` / `.djs` 工程文件。它要同时以**两种形态**交付：

1. **VS Code 扩展**（`.vsix`，上架插件市场）——复用 VS Code 原生 webview 与文件系统。
2. **独立桌面 App**（Tauri 打包的 `.msi` / `.app`）——不依赖 VS Code，双击即用。

两者**共用同一份 Web SPA**（`dist/`），并由**内嵌的 AI 对话面板**驱动 agent 直接改工程代码、跑仿真。

> **未来方向（候选第三形态）**：本项目还有可能做成 **DeepSeek Harness（dsh）插件**——把画布挂进 dsh 的 Web UI 槽位、把电路能力注册成 dsh 工具，由 dsh 原生 agent 调用。详见 §10。

---

## 1. 预期产品形态（最终目标）

### 1.1 双壳共享一套前端
```
                 同一份 Web SPA（React 19 + Vite 7 + digitaljs）
         画布 / 仿真 / 波形 / 沙盒树 / (一等公民) AI 对话面板
                           │ 宿主线协议（见 §3）
          ┌────────────────┴─────────────────┐
   ┌──────▼───────┐                    ┌──────▼───────┐
   │ VS Code 扩展  │                    │ Tauri 桌面壳 │
   │ (extension/) │                    │ (src-tauri/) │
   │ 原生 webview  │                    │ Rust 后端     │
   │ workspace.fs  │                    │ std::fs      │
   │ + agent 子进程│                    │ + agent 子进程│
   └──────┬───────┘                    └──────┬───────┘
        .vsix                         桌面 App (.msi/.app)
```
SPA 不直接碰宿主文件系统——所有「读项目文件 / 另存 / 读绑定 / 跑 agent」都通过 `acquireVsCodeApi().postMessage`
这条统一信封发到宿主后端。两个壳实现**同一套线协议**，SPA 一行不改即可换壳。

### 1.2 AI 对话面板（一等公民功能）
- 画布右上角有「**AI**」浮动按钮，点开是右侧 `ChatPanel`。
- 用户发一句自然语言，宿主后端 **spawn 一个现成 coding agent 子进程**（**不在 webview 里跑循环**，
  因为 webview 沙箱没有 `child_process`/`fs`，跑不了 shell）。
- agent 在**工程目录**里直接读写 `.v`/`.djs`、跑 `iverilog`/`git` 等 shell。
- 流式事件（text / 工具调用 / shell 结果 / 文件编辑 / 错误 / 完成）实时回传面板渲染。
- **可插拔后端**（用户设置里选）：
  - `mock`：内置 `mock-agent.mjs`，免依赖可演示（当前默认）。
  - `aider`：开源免费模型（可接本地 Ollama / DeepSeek，免 API）。
  - `claude`：Anthropic，需 `claude` CLI + API Key。

### 1.3 视觉
SPA 自身用 VS Code CSS 变量（`--vscode-*`）做主题；垫片会注入 `vscode-dark/light` body 类，
使得 Tauri 下主题也正常。后续可把皮肤重做成非 VS Code 风格（与协议解耦，**不阻塞主路径**）。

### 1.4 候选第三形态：DeepSeek Harness（dsh）插件（未来）
dsh 是 DeepSeek 开源的 agent 框架（Cordis 插件系统，"一切皆插件"）。把本项目做成 dsh 插件 = **不另写 agent 框架**，而是：
- 把 digitaljs 画布挂进 dsh Web UI 的某个**槽位（slot）**（浮动层 / 侧栏）；
- 把电路能力（iverilog 编译/仿真、原理图渲染、打开 `.djs` 等）注册成 **dsh 工具**，由 dsh 原生 agent 在对话中调用；
- 复用现有 `getHost()` 接缝，新增一个 `dshHost` 把 SPA 的 `vvh` 调用翻译到 dsh 服务（`ctx.fs` / `actx.shellbackend` 等）。
这与「双壳内嵌 AI 面板」是**互补而非替代**：双壳走自包含 App，dsh 插件则寄生在 dsh 的 agent 生态里。完整方案见 §10。

---

## 2. 当前架构与已落地的代码

### 2.1 SPA 侧（零改动即可换壳的关键）
- `src/lib/host/host.ts`：`ProjectHost` 接口（9 个 RPC 方法）+ `getHost()`。
  `getHost()` **每次现读** `window.acquireVsCodeApi` 是否存在 → 有则 `'vscode'` 否则 `'browser'`。
  垫片在 Tauri 下注入假 `acquireVsCodeApi`，于是 Tauri 里 `getHost()` 仍判定为 `'vscode'`，复用 `vscodeHost`。
- `src/lib/host/vscodeHost.ts`：`vscodeHost` 实现，`rpc<T>(method, args)` 发出信封
  `{vvh:'req', id, method, args}` 并监听 `{vvh:'res', id, ok, data|error}` 回包。
- `src/lib/host/agentHost.ts`：与 `ProjectHost` 同源的 `AgentHost` 抽象（`configure` / `run` + `onAgentEvent` 订阅）。
  `getAgentHost()` 同样按 `acquireVsCodeApi` 存在与否选 `vscodeAgentHost` / `browserAgentHost`。
- `src/canvas/CanvasApp.tsx`：右上角「AI」浮动按钮 + 挂载 `<ChatPanel>`。
- `src/canvas/ChatPanel.tsx`：**最小**对话面板（仅渲染，不含 agent 逻辑）。
- `index.html` / `doc.html`：注入 Tauri 垫片（见 §3.3）。

### 2.2 VS Code 扩展壳（`extension/`，既有 + 本次新增）
- `extension/src/dispatch.ts`：宿主侧 RPC 分发，**已实现 11 个方法**（见 §3.2）。
  本次新增 `agentConfig` / `agentRun` 两个 RPC，并新增 `broadcastAgentEvent()`。
- `extension/src/agentRuntime.ts`：宿主后端 agent 运行时（Node `child_process.spawn` mock/aider/claude，
  逐行解析 NDJSON，带 `doneReceived` 防双 done）。
- `extension/scripts/mock-agent.mjs`：**注意路径**——已从仓库根 `scripts/` 移到 `extension/scripts/`
  （运行时按 `extensionPath/scripts/mock-agent.mjs` 找，且这是打进 `.vsix` 的正确位置）。
- `tests/unit/vscodeApiStub.ts`：为根 `tsc` 编译 `extension/src` 补了 `extensionPath` 字段。

### 2.3 Tauri 桌面壳（`src-tauri/`，本次全新）
- `src-tauri/tauri.conf.json`：`withGlobalTauri:true`、窗口 1280×800、资源拷 `mock-agent.mjs`、
  `frontendDist: ../dist`（与扩展壳共享同一份构建产物）；`app.security.capabilities: ["default"]`。
- `src-tauri/src/main.rs`：入口 + `AppState { project_dir: Mutex<PathBuf> }`（工程目录，**默认 = 进程 cwd**）。
- `src-tauri/src/protocol.rs`：Rust 端线协议，镜像 `dispatch.ts` 的 11 个 RPC（文件读写用 `std::fs`）。
- `src-tauri/src/agent.rs`：Rust 端 agent 运行时，`std::process::Command` spawn mock/aider/claude，
  NDJSON 流式解析 + `done` 去重，事件经 `vvh-message` 回传（逻辑同 `agentRuntime.ts`）。
- `src-tauri/capabilities/default.json`：**只留 `core:default`**。首版多挂了一枚 `allow-vvh_request`，
  cargo build 当场红（Tauri v2 权限标识符只吃小写 ASCII/连字符，下划线+不存在的插件名双违规）——
  实证：**app 级自定义命令（generate_handler!）本就不走 capability ACL**，任何能 postMessage 的 webview 都能 invoke，
  ⛔ 需要也⛔ 能给 capability 白名单化；要收紧面得走自定义协议层守卫。（2026-10-21 真编译揪破的口误，原文"关键缺失补丁"作废。）
- `src-tauri/icons/`：占位图标（`icon.ico` 须为**经典 BMP-DIB 格式**，不是 PNG 塞 ICO）。

### 2.4 启动脚本（`package.json`）
| 脚本 | 作用 |
|---|---|
| `pnpm dev` | 仅起 Vite dev server（浏览器，无宿主能力） |
| `pnpm build` | `tsc && vite build` → 产出 `dist/`（**两个壳都消费它**） |
| `pnpm app` | **`tauri dev`**：先跑 Vite，再把 `dist/` 装进桌面窗口 |
| `pnpm app:build` | `tauri build` → 打包桌面安装包 |
| `pnpm app:vscode` | 原 VS Code 启动（保留，走 `code.bat` + 扩展开发宿主） |
| `pnpm ext:check` / `ext:build` / `ext:package` | 扩展侧类型检查 / 构建 / 打包 `.vsix` |

---

## 3. 线协议（vvh 信封）—— 两个壳必须一致

### 3.1 RPC（请求/响应）
- 前端 → 宿主：`{ vvh: 'req', id: string, method: string, args: any }`（经 `postMessage` 或 `tauri.core.invoke('vvh_request', {msg})`）
- 宿主 → 前端：`{ vvh: 'res', id, ok: boolean, data? | error? }`（经 `webview.postMessage` 或 `app.emit('vvh-message')`）

### 3.2 RPC 方法清单（11 个，两个壳同名实现）
| method | 作用 | 备注 |
|---|---|---|
| `getConfig` | 拉全量设置 | Tauri 无设置 UI，回硬编码默认 |
| `saveExportFile` | 导出字节落盘 | Tauri 首版直接落工程目录（**不弹系统另存对话框**，见 §4） |
| `publishProblems` | 编译问题推送 | Tauri 下 no-op |
| `appendOutput` | 输出通道 | Tauri 下 no-op |
| `copyToSandbox` | 画布 → 沙盒 `.djs` | 两个壳一致 |
| `importLegacyData` | 旧 localStorage → 真文件 | 两个壳一致 |
| `getAllBindings` | 目录级绑定合并 | 两个壳一致 |
| `setDocBindings` | 写绑定表 | 两个壳一致 |
| `jumpToSource` | 跳源码行 | Tauri 下 no-op |
| `agentConfig` | 选后端 + 填配置 | 本文件新增 |
| `agentRun` | 跑一轮 agent | 本文件新增，`cwd` = 工程目录 |

### 3.3 推送（宿主 → 前端，单向广播）
- 信封：`{ vvh: 'push', op: string, ... }`
- 现有 `op`：`compile` / `sim` / `export` / `configChanged`（ProjectHost 用）、**`agent`**（AgentEvent 用）。
- **Tauri 垫片的关键桥接**：Rust `app.emit('vvh-message', envelope)` → 垫片
  `tauri.event.listen('vvh-message', e => window.dispatchEvent(new MessageEvent('message', {data:e.payload})))`
  → 前端 `window.addEventListener('message', …)` 原样收到。VS Code 壳由 `webview.postMessage` 直接触发同一监听。
  **因此 SPA 的收消息代码完全不用改。**

### 3.4 Agent 事件形状（AgentEvent）
`{ sessionId, type, ... }`，`type ∈ text | tool_use | shell | file_edit | error | done`。
- `text.text` 流式增量；`shell.{command,stdout,stderr,exitCode}`；`file_edit.{path,content}`；
  `error.message`；`done` 终态（**只应出现一次**）。
- 子进程以 **NDJSON** 逐行输出 JSON，宿主解析后 emit。mock 脚本见 `extension/scripts/mock-agent.mjs`。

---

## 4. 故意简化 / 未完成的坑（接手必读，勿当 bug 修）

| # | 项 | 当前状态 | 建议 |
|---|---|---|---|
| 1 | 工程目录来源 | Tauri 下固定 = 运行 `pnpm app` 的 **cwd** | 后续加「选择文件夹」对话框（`tauri::api::dialog`） |
| 2 | `saveExportFile` | 直接落工程目录，**不弹系统另存为** | 接 `tauri::api::dialog::save` |
| 3 | `jumpToSource` | Tauri 下 no-op | 调系统默认编辑器打开即可，或保持 no-op |
| 4 | `publishProblems` / `appendOutput` | Tauri 下 no-op（无 workbench） | 可在 SPA 内做轻量 Problems 面板，或保持 no-op |
| 5 | Agent「后端选择 / Key 配置」UI | 当前 `getAgentHost().configure` 已存在但 **ChatPanel 没暴露设置入口**，默认 mock | 在 ChatPanel 加后端/模型/Key 输入；或读宿主设置 |
| 6 | ChatPanel 渲染 | 最小版（纯文本气泡，无 assistant-ui、无工具卡片/diff 预览） | 可按 `TAURI_PORT_PLAN.md` §5.4 升级为 `assistant-ui` 富渲染 |
| 7 | agent 改动 → 画布刷新 | 未接；agent 经 OS 直接改文件，画布不自动重渲染 | 宿主文件监听 → 推 `push` 让画布重读（可选增强） |
| 8 | 真实 aider / claude 后端 | 仅 mock 实测过；**claude 现默认可用自家 MCP 桥**（`--mcp-config` 指向随扩展分发的 mcp-server——claude 面对的是统一调用层 47 颗有闸有账的工具，⛔ 裸改工程文件；VV_DISABLE_MCP=1 可摘桥对比，server 不在场自动回退无桥）。aider 仍是裸 CLI 直改文件（无 MCP 客户端可接）。双壳两侧同源实现（agentRuntime.ts ↔ agent.rs）。 | 端到端验证需装好 claude 并配 Key |
| 9 | `node` 可执行路径 | ~~Rust 侧写死 "node"~~ 已修：两壳共用 **VV_NODE** 环境变量优先（TS 侧 mcp 配置同款），spawn 失败文案直接喊出"PATH 里的 node / VV_NODE 覆盖"。扩展侧 mock 一直用 process.execPath 免疫。 | 桌面壳打包分发前给终端用户一句 VV_NODE 说明即可 |

> **新增常驻闸（R161）**：`tests/unit/tauriMirror.test.ts` 双壳漂移闸——Rust 方法表↔dispatch 名册双向等式、
> 信封词表（vvh_request/vvh-message/"vvh"/push op agent）三文本在场、AgentBackend 三向同源、
> Rust get_config 顶层键覆盖 SPA 必备面。**给宿主加 RPC 而忘补 Rust，从"桌面壳静默失灵"变"CI 当场红"。**
| 10 | `studio/` Code-OSS fork | 已废止，与本方案无关，保留未删 | 不要碰、不要基于它开发 |

---

## 5. 如何启动 / 验收

### 5.1 Tauri 桌面壳（主路径）
前置：**本机装好 Rust 工具链 + WebView2**（沙箱无此环境，编译验证须在你机器上做）。
```
cd verilog-visualizer
pnpm install
pnpm app          # = cargo tauri dev
```
预期：弹桌面窗口 → 加载画布（空画布显示「还没有电路」占位）→ 右上角「AI」球。
点 AI → 发任意消息（默认 mock）→ 面板流式出现 text / tool_use(shell) / shell / file_edit / text / done。
> 想让 agent 改到你工程里的文件：在**包含 `.v` 的目录**里运行 `pnpm app`（工程目录=cwd）。

### 5.2 VS Code 扩展壳
```
pnpm build                                  # 先出 dist/
pnpm app:vscode                             # 或 VS Code 里 F5「运行 扩展开发宿主」
```
扩展宿主里 `Ctrl+Shift+P` → 打开可视化窗口 / 打开 `.djs` 文件 → 同上用 AI 面板。

### 5.3 验证门（已通过的项）
- 扩展侧：`pnpm ext:check` 通过；mock agent 经真实 `agentRuntime.ts` 实测跑通（6 事件闭环）。
- SPA 侧：`pnpm build` 通过（2055 模块）。
- Tauri 侧：本机 `pnpm app` 已能编译弹窗、画布加载、AI 按钮出现（见 §6 待验证闭环）。

---

## 6. 当前验证状态与已知缺口

**已确认能跑**：Tauri 编译通过、桌面窗口弹出、画布加载、「还没有电路」占位 + AI 球显示。
**尚待你本机实测确认**（沙箱无 Rust/WebView2）：
- 点开 AI 球 → 发消息后 mock agent 是否完整流式回传（垫片 ↔ Rust ↔ ChatPanel 全链）。
- 若报 `command not allowed` / `vvh_request not allowed`：说明 capability 标识符本版本不吃 `allow-vvh_request`，
  改试 `:allow-vvh_request` 或裸 `vvh_request`（改 `src-tauri/capabilities/default.json`）。
- 若发消息后无反应 / 卡住：多半是 Rust 侧 spawn `node` 失败（PATH 里没有 node），改 `src-tauri/src/agent.rs` 用绝对路径。

---

## 7. Git / 工作树状态（接手前必读）

- 当前分支：**`agent`**（从 `extension` 切出，HEAD ≈ `fd8d9be`）。
- 历史分支操作：原 `agent` 已改名 `extension`；`backup` 远程分支已删并 prune；`studio/` fork 保留未动。
- **全部 agent + Tauri 工作仍是「未提交」的工作树改动**，不要直接 `git add -A`。
- 工作树里有 **3 处与本次工作无关的杂物，切勿并进提交**：
  - `test_files/alu_top/fsm_controller.djs` — 1 行 JSON 抖动，疑似误保存。
  - `docs/mem.txt` — 早期会话残留废纸（引用旧 HEAD，与本分支不符）。
  - `test_files/新文件夹/` — 用户真机测试数据（`.verilogviz.json` / `1.djs` / `2.djs`），勿动。
- 建议提交拆法（供参考，未经用户令不执行）：
  - `feat(tauri): 双壳共享 dist + 垫片 + Rust 后端骨架`
  - `feat(agent): 画布内 AI 对话最小闭环（mock 后端）`
  - strays 单独处理或丢弃。

---

## 8. 给下一个代理的下一步建议（按优先级）

**P0 — 收口闭环验证（你本机）**
1. `pnpm app` 实测 AI 对话全链；按 §6 排查 capability / node PATH 问题。
2. 把 agent + Tauri 改动按 §7 拆两个提交落袋（strays 排除）。

**P1 — 把 mock 之外跑通**
3. 接真实 `aider` 后端（本机装 aider + 配本地模型），验证「改代码 / 跑仿真」真闭环。
4. `claude` 后端烟测（需 Anthropic Key）。

**P2 — 产品化打磨**
5. ChatPanel 加「后端 / 模型 / Key」设置入口（当前只能写死 mock）。
6. `saveExportFile` 接系统另存对话框；`jumpToSource` 至少能系统打开文件。
7. 「选择工程文件夹」对话框，替代「cwd = 启动目录」。

**P3 — 体验升级（可选）**
8. ChatPanel 换 `assistant-ui` 富渲染（工具卡片 / 文件 diff 预览），见 `TAURI_PORT_PLAN.md` §5.4。
9. agent 改文件后画布自动重渲染（宿主文件监听 → push）。
10. 托盘常驻 + 「重开画布」（解决关窗后找回）。

**P4 — 战略方向（可选，详见 §10）：做成 DeepSeek Harness (dsh) 插件**
11. 先去风险：clone `deepseek-harness`，读 `packages/client/AGENTS.md` 与 `docs/architecture.md`，把 `ctx.slots` / `ctx.tools` / `actx.shellbackend` / `actx.fsprovider` 的真实签名抄实（dsh 是开发者预览，client API 变化快，勿凭旧文档猜测）。
12. 决定 agent 形态：**建议复用 dsh 原生 agent + 电路 tools，弃用自定义 ChatPanel**。
13. 走「加 `dshHost` 翻译 vvh → dsh 服务」的低改动路径，保留 SPA 不变；或把画布组件直接挂进 dsh slot。

---

## 9. 关键文件索引

| 文件 | 角色 |
|---|---|
| `src/lib/host/host.ts` | `ProjectHost` 接口 + `getHost()` 宿主探测 |
| `src/lib/host/vscodeHost.ts` | `vscodeHost` 实现 + `rpc()`（已 export 供 agentHost 用） |
| `src/lib/host/agentHost.ts` | `AgentHost` 抽象 + `onAgentEvent` 订阅 |
| `src/canvas/ChatPanel.tsx` | 最小对话面板（仅渲染） |
| `src/canvas/CanvasApp.tsx` | AI 按钮 + 面板挂载 |
| `index.html` / `doc.html` | Tauri 垫片（注入假 `acquireVsCodeApi`） |
| `extension/src/dispatch.ts` | 扩展壳 RPC 分发（11 方法 + agent 广播） |
| `extension/src/agentRuntime.ts` | 扩展壳 agent 运行时（mock/aider/claude） |
| `extension/scripts/mock-agent.mjs` | 演示 agent（NDJSON 流） |
| `src-tauri/tauri.conf.json` | Tauri 配置（窗口/资源/capabilities） |
| `src-tauri/src/main.rs` | 入口 + `AppState` |
| `src-tauri/src/protocol.rs` | Rust 端 11 RPC 实现 |
| `src-tauri/src/agent.rs` | Rust 端 agent 运行时 |
| `src-tauri/capabilities/default.json` | 命令授权（`allow-vvh_request`） |

---

## 10. 未来开发对象：做成 DeepSeek Harness（dsh）插件

> 本章是**未来方向**，不是当前必须项。当前主线仍是 §1 的双壳（VS Code 扩展 + Tauri 桌面 App）。
> 本章给接手代理一份「若要把本项目变成 dsh 插件」的落地蓝图，重点在**复用现有架构、控制改动面**。

### 10.1 为什么可行（架构契合度）
- 本项目 SPA 通过 `getHost()` 接缝在 `vscode`/`browser` 间切换，已有「**宿主无关**」设计。dsh 是一个新的宿主，只需再加一种 host 实现。
- digitaljs 画布 `src/canvas/` 本是**浏览器 React 应用**；dsh 的 Web UI（默认 :3080，基于 `@deepseek-ai/dsh-client-runtime`）也是浏览器 React，**可直接挂载**。
- dsh 提供了 agent 循环、对话 UI、工具执行管道、文件/进程沙箱——本项目自研的那半边 agent（mock/aider/claude 子进程）在 dsh 里**可被原生能力替代**，反而简化。

### 10.2 dsh 插件是什么（给没接触过的接手者）
- 一个 dsh 插件 = 一个导出 `apply(ctx, config)` 的 TS 模块 + `package.json` 里的 `dsh` 字段（声明 bundle/patch）；通过 `ctx` 注册能力。
- 关键注册点：`ctx.tools.register(defineTool({...}))` 注册模型可调用的工具；`ctx.slots.register({name}, Component)` 往 Web UI 注入组件；`actx.shellbackend` / `actx.fsprovider` 提供执行世界；`ctx.commands` / `ctx.jobs` / 事件系统用于命令与后台任务。
- 插件卸载时通过 `ctx` 注册的一切自动清理（事件、工具、定时器），无残留。
- 分发：开发期用 `cordis.yml` 的 `--patch` 挂载本地产物；正式发布打包成 npm 包，用 `dsh plugin --profile web add <pkg>` 安装。

### 10.3 推荐形态：双能力插件（UI 槽位 + 电路工具）
1. **UI 槽位**：把画布挂进 dsh 的某个 slot（浮动层 / 侧栏）。画布组件来自 `src/canvas/`，需确认 dsh 暴露的 slot 名（读 `packages/client/AGENTS.md`），用 `ctx.slots.register` 注入一个挂载了现有 React 画布的组件。
2. **电路工具集**（向 dsh 原生 agent 暴露）：
   - `verilog_compile`（包装 `iverilog`）、`verilog_simulate`、`schematic_render`、`open_circuit`、可能的 `create_module` 脚手架。
   - 用 `ctx.tools.register(defineTool({ name, description, parameters, output, execute }))` 注册；`execute` 内调用 dsh 的 shell/fs 能力跑命令、读回产物。
3. **弃用自定义 ChatPanel**：dsh 自带对话 UI 与 agent 循环，本项目 `src/canvas/ChatPanel.tsx` 在 dsh 形态下**不需要**——agent 对话由 dsh 提供，你只提供「电路工具」。这比现在更简单。

### 10.4 线协议如何映射（把 11 个 vvh RPC 落到 dsh 服务）
| 现有 `vvh` RPC | dsh 落点 |
|---|---|
| `getConfig` | dsh 配置服务 / 插件 `config` |
| `saveExportFile` | `actx.fsprovider` 写文件 |
| `publishProblems` / `appendOutput` | dsh 会话/事件 或 no-op |
| `copyToSandbox` / `importLegacyData` / `getAllBindings` / `setDocBindings` | `actx.fsprovider` + dsh 存储 |
| `jumpToSource` | dsh 编辑器 slot 或 no-op |
| `agentConfig` / `agentRun` | **被 dsh 原生 agent + 电路工具取代**（agent 后端问题自然消解；`mock` 可保留为一个演示工具） |

> 注意：上面是「**语义映射**」而非现成代码。dsh 的 `ctx.fs` / `actx.shellbackend` 具体签名必须读源码确认，预览版 API 变动频繁。

### 10.5 两条实现路径（取舍）
- **路径 A（低改动，推荐起步）**：保留 SPA 不变，新增 `dshHost`（`src/lib/host/dshHost.ts`，镜像 `vscodeHost`/`tauriHost`），把 `vvh` 信封翻译成 dsh 客户端调用。SPA 几乎零改动，复用整条 §3 协议。代价：多一层翻译、与 dsh 原生风格略隔。
- **路径 B（更地道，工作量更大）**：把画布组件直接以 dsh 客户端插件形式挂进 slot，电路能力注册为原生 dsh tools，SPA 不再走 `vvh` 信封。代价：需重构 SPA 与 dsh client runtime 直接耦合，偏离「多壳复用」主线。

### 10.6 难度与量级（初步评估，待源码核对）
- **难度：中等**，不是重写。复用面大（画布可挂、host 接缝可加、tool 注册简单）；风险集中在 dsh 预览 API 的精确映射与 churn。
- **量级**：最小可玩版（画布挂 slot + 2~3 个电路工具）≈ **几天**；完整双向（agent 经 dsh fs 改电路文件、流式回画布）≈ **1~2 周**。均远小于从零写 agent 框架。
- **首要风险**：dsh 处于开发者预览，client API 变化最快；务必以 `deepseek-harness` 仓库当日的 `packages/client/AGENTS.md` 为准。

### 10.7 建议的 dsh 插件文件布局（尚未创建）
```
dsh/                              # 新目录，与 extension/ / src-tauri/ 平级
  package.json                    # 含 dsh 字段（bundle/patch），声明依赖 @deepseek-ai/cordis、dsh-tools、dsh-client-runtime
  cordis.patch.yml               # 声明插入点（id + name）
  src/index.ts                   # apply(ctx)：装配下面两个子模块
  src/canvas-mount.tsx           # ctx.slots.register → 挂载现有 React 画布组件
  src/circuit-tools.ts           # ctx.tools.register → 电路工具集
  src/dshHost.ts                 # （路径 A）vvh → dsh 服务翻译层
```
> 以上为规划占位，实际以读 dsh 源码后的结论为准。

---

> 文档终。接手前请先读本文件 §4（有意简化）与 §7（工作树/提交纪律），可避免把「已知简化」当 bug、
> 或把无关 strays 误提交。产品形态的最终目标是 §1——双壳共享 SPA + 内嵌可插拔 AI agent；
> DeepSeek Harness (dsh) 插件化作为**未来可选方向**见 §10，不影响当前主线。
