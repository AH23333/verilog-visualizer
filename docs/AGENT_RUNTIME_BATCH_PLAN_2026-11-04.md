# Agent 地基线·分批计划（2026-11-04）

> **用途**：opencode 运行时接入的侦察结论 + 分批实施计划。本文件是排产依据，不是调研报告——
> 调研结论见 [AGENT_PRODUCT_GAP_2026-11-04.md](./AGENT_PRODUCT_GAP_2026-11-04.md)（轮子①）。
> **取证方式**：opencode 侧＝官方文档与 npm 注册表/SDK 生成类型现读（截至 2026-11-04，标「未验证」的格子以第一批实跑读数为准修正）；本项目侧＝代码静态现读（同日 HEAD `9366adb`）。

---

## 〇、已拍板决策（来自任务书，不再讨论）

1. 运行时后端＝**opencode**（`@opencode-ai/sdk`，MIT）；交互对标 Claude Code：工具调用流内可见、权限提示、计划模式、待办清单。**不自研 agent loop，不手写 stream-json 翻译**。
2. **agent 主导编辑**：它直接改文件，用户审 diff。
3. 权限三档（每次询问／自动审批／完全访问）：**项目内默认允许；项目外按档；完全访问档工程外无限制**。三档落地在 MCP 修复线，本线**消费**它的能力，不另造审批。
4. checkpoint＝每条用户消息一个检查点；落地＝**每轮前 git 影子 commit + 既有 `.vv/snapshots` 网**双轨，顺手罩住 `sys.exec`。
5. verilog 能力在 Tauri 侧＝内置常开特权（VS Code 扩展侧才是可开关插件）。

## 一、接入点侦察结论

### 1.1 opencode 是什么形态

- **opencode 二进制**（npm 包 `opencode-ai` 分发，postinstall 按平台拉 `opencode-windows-x64` 等 12 颗 optionalDependencies 之一到 `bin/`）＝headless agent 引擎。**Windows 原生支持**（x64/arm64，另有 baseline 变体）。
- **`opencode serve --hostname 127.0.0.1 --port <p>`**＝headless HTTP server（官方原文），OpenAPI 3.1（`GET /doc`），无需交互、不强制配置文件；模型可逐请求指定；provider key 可 `PUT /auth/:id` 注入或走本机已登录的 auth。
- **`@opencode-ai/sdk`**＝该 server 的 TS 客户端：`createOpencode()`＝spawn PATH 上的 `opencode serve` 并等 listening 行；`createOpencodeClient({baseUrl})`＝纯客户端。
- **SSE 事件**：`GET /event`（单实例总线，首事件 `server.connected`）；SDK 侧 `client.event.subscribe()`。
- **会话持久化在磁盘**（Windows `%USERPROFILE%\.local\share\opencode\storage\`），`GET /session` 列、`GET /session/:id/message` 恢复完整历史 ⇒ 会话恢复是读数问题不是存储问题。
- **权限**：`opencode.json` 的 `permission` 字段（按工具/pattern allow/ask/deny，`external_directory` 与 `doom_loop` 默认 ask）在 server 模式同样生效（评估在 server 进程内）；ask 以 `permission.updated` 事件推出，应答 **`POST /session/:id/permissions/:permissionID`，body `{response: "once"|"always"|"reject", remember?}`**。

### 1.2 三个候选接入形态的取舍

| 候选 | 形状 | 取舍 |
|---|---|---|
| A. 前端（WebView）直连 server | Rust 只 spawn `opencode serve`，前端 fetch/EventSource 连 127.0.0.1 | ⛔。dev/prod origin 不同（`http://localhost:1420` vs `tauri://localhost`）CORS 两套要对；server 生命周期/崩溃重启散在前端；现有事件通道（vvh-message＋agentHost 订阅）与审批浮卡通道全要另起 |
| B. Rust 直连 | Rust spawn server＋reqwest SSE 客户端＋事件翻译 | ⛔。新 Cargo 依赖（reqwest/事件流）＋Rust 手写 SSE＋翻译层放 Rust（每调一次翻译都要过 cargo 全量）——翻译层是迭代最勤的件，放 Node 里与前端同语言同节奏 |
| **C. Node sidecar（选定）** | Rust spawn `node sidecar/opencode-agent.mjs`；sidecar 自己 spawn `opencode serve` 并用 Node 24 全局 fetch 做 HTTP/SSE 客户端，stdout NDJSON 吐**已翻译的 AgentEvent**，stdin 收控制命令 | ✅ 照 `mcp/mcp-server.cjs` 的 CJS sidecar 先例；Rust 侧复用现有 spawn＋NDJSON 转发模式；翻译层与前端同语言；WebView 零网络面 |

### 1.3 为什么不用 `@opencode-ai/sdk` 本体（轮子评估的诚实记录）

纪律是「轮子优先；手写之前说清为什么没有可用的轮子」。SDK 评估结论：

- SDK 主价值两件：①`createOpencode()` 的 spawn 管理——它**只 spawn PATH 上的 `opencode`**，无法控制二进制路径；而我们的分发模型是「开发期＝仓内 `node_modules/opencode-ai/bin`、打包期＝Tauri resource 目录、覆盖＝`VV_OPENCODE_BIN`」（与 `VV_AIDER_BIN`/`VV_CLAUDE_BIN` 同纪律，可执行文件路径由宿主表定 ⛔ 从线上来）。②`createOpencodeClient` 的端点 wrapper——薄一层 fetch 封装，第一批用到的端点只五颗（`POST /session`、`POST /session/:id/prompt_async`、`GET /event`、`POST /session/:id/permissions/:pid`、`POST /session/:id/abort`）。
- 代价：sidecar 引入 node_modules 安装面（破坏 `mcp-server.cjs` 的零依赖先例＝Tauri resources 打单文件即可）；SDK 是 ESM 主，CJS sidecar 要改 ESM 或 dynamic import。
- **结论：sidecar 零依赖手写 HTTP/SSE 客户端（Node 24.22 全局 fetch＋ReadableStream，SSE 分帧 ≈30 行）**。SDK 留作第二批会话恢复（`GET /session` 列表等只读端点增多）时的复评项——那时若端点面扩大，再评估引 SDK 还是继续手写，**不影响本批架构**（sidecar 进程模型不变）。

### 1.4 进程模型与生命周期

```
WebView(AIPanel/ChatPanel/approvalClient)
   ↑ vvh-message（op:agent 事件流）          ↓ vvh req（agentRun/agentConfig 既有 RPC）
   ↑ vvh-message（op:ocApproval 新型）        ↓ tauri invoke（agent_oc_reply/agent_oc_abort 新 command）
Rust agent_oc.rs（新文件）
   ├─ 长驻 sidecar 单例（Mutex<Option<Sidecar>>：首 run ensure、崩溃下轮重建）
   ├─ stdout 读线程：NDJSON → 贴 sessionId → emit vvh-message
   └─ stdin 写：prompt / permission 应答 / abort / shutdown
sidecar/opencode-agent.mjs（Node，零依赖）
   ├─ spawn opencode serve --hostname 127.0.0.1 --port <空口>（OS 分给 sidecar 的空口，⛔ 固定端口撞车）
   ├─ 启动握手：等 listening 行 → 轮 GET /session 至 200 → POST /session 建会话 → stdout 发 ready
   ├─ GET /event SSE 订阅 → 翻译 → stdout
   └─ HTTP POST 客户端：prompt_async / permissions / abort
opencode serve（opencode-ai 二进制；解析序 VV_OPENCODE_BIN > 仓 node_modules/opencode-ai/bin > PATH）
```

- **长驻而非每轮 spawn**：opencode 会话（多轮上下文）活在 server 里；sidecar/server 每轮重建＝会话断。现有 claude/aider 臂「每轮一进程」模型对 opencode ⛔ 适用——这是 agent_oc.rs 独立成文件而非塞进 agent.rs spawn 臂的原因。
- **崩溃**：server 进程退 / SSE 断 ⇒ sidecar 发 `error` 事件（可读原句）后自退；Rust 侧下一轮 prompt 时 ensure 重建（会话重建＝新会话，诚实报「上一轮上下文随进程丢失」，第二批会话恢复后从磁盘找回）。
- **让位**：同一工程已有一个 sidecar 在跑（单例 Mutex）⇒ 复用，⛔ 起第二颗（端口与会话归属都只有一份）。窗口关闭＝sidecar 随进程树收。
- **串行**：AIPanel `maxSteps:1`＋Send 在 running 时停用＝天然单轮串行；sidecar 内仍做守卫——在途轮未 done 时收到新 prompt＝回 `error`（⛔ 静默排队，排队会让 done 归属错位）。

### 1.5 opencode 配置注入（权限三档落位）

sidecar spawn server 时经 **`OPENCODE_CONFIG_CONTENT`** 环境变量注入内联配置（SDK `createOpencode` 同款机制——SDK spawn 的就是 serve 子进程并把该 env 递进去，server 进程内读取；标**未验证**，第一批实跑确认，fallback＝写 `.vv/opencode.json` 工程内配置档）：

```jsonc
{
  "permission": {
    "edit": "allow",                 // 拍板①：项目内默认允许
    "bash": { "*": "allow" },        // 同上（doom_loop 兜底反循环）
    "external_directory": "ask",     // 项目外＝询问档（三档接线后由档位读数改写成 allow/ask/deny）
    "doom_loop": "ask"
  },
  "mcpServers": {
    "verilog-visualizer": {          // 拍板⑤：verilog 能力在 Tauri 侧内置常开
      "command": "<node>",
      "args": ["<mcp/mcp-server.cjs>", "--project", "<cwd>"]
    }
  }
}
```

- **三档接线点**：MCP 修复线的档位读数（settings）落地后，sidecar 启动配置由档位改写成 `ask`（每次询问）／`allow`（自动审批）／工程外也 `allow`（完全访问）。本批先固定「项目内 allow＋项目外 ask」，档位居民留口子——**消费它的产出，不另造第三套**。
- **注入失败＝不起**：sidecar 无法在 server 里确认配置生效（`GET /config` 现读核对）⇒ 报错退出，⛔ 裸奔默认配置（opencode 默认 edit=allow＝项目内放开但无审计语义、external ask——形状接近但来源不明，宁可不起）。
- MCP 桥前置＝`mcpserver::ensure`（现有 run_agent 里桥先起的同款）；桥缺席＝配置里照样挂着，server 连不上时它自己报 MCP 启动失败进事件流（诚实可见）。

## 二、事件模型映射表（opencode → AgentEvent）

AgentEvent 六型（`agentHost.ts`）：`text | tool_use | shell | file_edit | error | done`。
本批扩一型 **`approval`**（第七型：权限问询；type 联合加员，字段见下）。ChatPanel（if 链无 else）与 AIPanel（switch default 落过）对未知型天然免疫。

| opencode SSE 事件（`event.type`，properties 关键字段） | → AgentEvent | 说明与降级 |
|---|---|---|
| `server.connected` | （吞） | 握手读数，sidecar 内部用 |
| `message.part.updated`，`part.type="text"`，`delta` 在场 | `text`（text=delta） | 流式出字主干。**降级**：delta 缺席（全量 part 更新）⇒ 与前值 diff 出增量，diff 不出＝吞（⛔ 重发整段＝重字） |
| `message.part.updated`，`part.type="reasoning"`，delta | （吞，第一批） | 思考流第二批可选；⛔ 折成 text 冒充回答 |
| `message.part.updated`，`part.type="tool"`，`state.status="pending"/"running"` | `tool_use`（tool=state 工具名，command=参数摘要） | 参数摘要规则：bash→`input.command`；edit/write→`input.filePath`；grep→`input.pattern`；glob→`input.pattern`；read→`input.filePath`；其他→工具名原样。摘要封顶 200 字 |
| 同上，`state.status="completed"` | bash→`shell`（command=input.command，stdout=state.output，exitCode=0）；edit/write→`file_edit`（path=input.filePath，content=new，old=见下行）；其他→`shell`（stdout=state.output，command=工具名） | **old 来源**：sidecar 缓存 `session.diff`（FileDiff{file,before,after}）按 file 对上；对不上＝old='' → AIPanel 内容卡（R391 既有降级分支，⛔ 伪造 diff） |
| 同上，`state.status="error"` | `shell`（command=参数摘要，stderr=state.error，exitCode=1） | 失败可读：工具卡标红＋退出码非零，**⛔ 静默吞** |
| `permission.updated`（id, type, pattern, title, metadata, sessionID, callID） | **`approval`**（approvalId=id，tool=type，title，pattern，facts=折 approvalFacts 形状） | 浮卡数据源。facts 折形：edit/write→{kind:'writeTextFile',target,bytes,overwrite}；bash→{kind:'none'}＋title 原句（第一批降级：bash 卡说人话靠 title，字节数没有就⛔ 编） |
| `permission.replied` | （吞） | 我们应答的回响；sidecar 内部记账用 |
| `session.idle` | `done`（exitCode=0） | 一轮终态（host.run Promise resolve 靠它） |
| `session.error`（error{name,data.message}） | `error`（message=name+message 原文） | Provider/Auth/OutputLength/Abort 五族都走这 |
| `session.diff` | （吞，内部缓存） | file_edit 的 old/new 合成源（见上） |
| `todo.updated` | （吞，第一批） | 批⑤任务清单 UI 的数据源，现在⛔ 折成文本 |
| `message.updated`/`message.removed`/`message.part.removed` | （吞） | parts 由 `message.part.updated` 自足 |
| `session.created`/`updated`/`deleted`/`status`/`compacted` | （吞） | 批③会话恢复再用 |
| `file.edited`、`file.watcher.updated`、`vcs.branch.updated` | （吞） | 桌面壳自有 watcher（main.rs spawn_project_watcher），⛔ 双源刷新 |
| `command.executed` | （吞） | 斜杠命令回响，批⑤ |
| `lsp.*`、`installation.*`、`server.instance.disposed`、`tui.*`、`pty.*` | （吞） | TUI/桌面 app 专属，server 模式旁观事件 |

**拿不到的字段与降级汇总**：
- `shell.stdout` 对非 bash 工具＝工具 output 原文（形状兼容，卡面可读）。
- `file_edit.old` 对不上 `session.diff` 时＝空串 → 内容卡（诚实，已有分支）。
- 工具参数摘要截断 200 字（防巨参数撑爆 NDJSON 单行——mcp-server.cjs 的 MAX_LINE 同款教训）。
- `approval.facts.bytes` 对 edit＝after 长度（diff 缓存命中时），不命中＝0 且卡面文案如实说「大小未知」。

## 三、sidecar 线协议（stdin/stdout 各 NDJSON 一行一物）

**stdin（Rust → sidecar）**：
- `{cmd:"prompt", sessionId, text}` → POST prompt_async；此后事件贴该 sessionId 至 idle
- `{cmd:"permission", permissionId, response:"once"|"always"|"reject"}` → POST permissions
- `{cmd:"abort"}` → POST /session/:id/abort（停止钮真杀轮次，第一批接上——现有限局「停止＝停显示」在 opencode 臂就此解开）
- `{cmd:"shutdown"}` → 杀 server、退出（窗口收尾用，第一批可省，进程树自然收）

**stdout（sidecar → Rust → vvh-message op:agent）**：AgentEvent 七型，全部带 sessionId。
sidecar 自检行（启动失败、server 崩）＝`error` 型原句上屏（诚实失败，⛔ 静默重试）。

## 四、文件清单（批①）

### 新增（6）

| 文件 | 内容 |
|---|---|
| `sidecar/opencode-agent.mjs` | sidecar 本体（零依赖）。拆纯函数层（`translateOcEvent(event, ctx) → AgentEvent[]`、参数摘要、diff 合成）＋IO 壳；`import.meta` 主循环守卫 ⇒ vitest 直测纯函数（mcp-server.cjs 同款纪律） |
| `src-tauri/src/agent_oc.rs` | opencode 后端的 Rust 管理面：长驻 sidecar 单例（ensure/spawn/stdin 写/stdout 读线程/emit）、`reply()`/`abort()` 的 command 本体、纯函数（行解析、sessionId 贴附）带 cargo 单测 |
| `tests/unit/opencodeBridge.test.ts` | 翻译层全型覆盖（含 delta 合并、tool 四态、approval 折形、diff 合成 file_edit、idle→done、错误族）＋**反向自证格**（每型抽掉断言即红＝尺不聋） |
| `tests/r-oc-agent-approval-gate.cjs`（编号以落盘时 run-all 自由号为准） | 浏览器假宿主闸：push approval 型事件 ⇒ 同款浮卡弹出 ⇒ 点允许 ⇒ 假宿主记录到 `agent_oc_reply` invoke（_dochost.cjs 假 `__TAURI__` 扩记录面）＋流内出现审批提示行 |
| `tests/r-oc-real-agent-gate.cjs`（不进 run-all，r336 同款真机闸） | 真 Tauri：切 opencode 后端 → 发「用工具数一下工程里 .v 文件」→ 断言流式出字＋≥1 张工具卡带结果；反向自证＝`VV_OPENCODE_BIN` 指空 → 闸红且错误文案上屏 |
| 本文件 | 计划 |

### 修改（8，均非他人在途）

| 文件 | 改动 | 理由 |
|---|---|---|
| `shared/agentBackends.json` | 名册加第四颗 `opencode`（envKey `VV_OPENCODE_BIN`，bin `opencode`）；availabilityCases 补专案 | 「谁在答」唯一真源，加员走名册（⛔ 旁路第二真源） |
| `src-tauri/src/agent.rs` | 枚举＋`from_id_in`＋`executable_for`＋`agent_posture` 加 Opencode 臂；`run()` match 转 `agent_oc::run`；颗数断言 3→4；posture 文案（opencode 的闸＝注入的 permission 配置，句里如实说） | 后端名册消费点；spawn 臂转调 |
| `tests/unit/agentBackends.test.ts` | 「名册三颗齐备」→四颗 | 成对尺同步（闸设计的本意） |
| `src-tauri/src/main.rs` | `#[tauri::command]` 加 `agent_oc_reply`／`agent_oc_abort`，invoke_handler 登记 | swap_project_root 同款先例；**不碰 protocol.rs** |
| `src/lib/host/agentHost.ts` | `AgentEventType` 加 `'approval'`＋字段（approvalId/title/pattern） | 类型真源随协议扩 |
| `src/lib/host/approvalClient.ts` | 抽 `showApprovalCard({title, detail, buttons, onReply})` 导出（installApprovalDock 内部改调它，**零行为差**） | 浮卡视觉唯一真源；⛔ 第三套审批 |
| `src/lib/host/desktop.ts` | 模块尾装 oc approval 监听：op:agent 里 type=approval ⇒ showApprovalCard（onReply＝tauri invoke agent_oc_reply） | 全窗可见、不挂 React 树（approvalClient 同款安装位） |
| `src/app/AIPanel.tsx` | 翻译层 `case 'approval'`：流内一行提示（「⚠ 等待审批：{title}——浮卡在右下角」）＋状态行刷新触发对齐 | 流内可见性；交互归浮卡 |
| `src/i18n/en.ts` | 新文案（审批提示、opencode 后端 why、错误族） | i18n 纪律 |
| `package.json`＋lockfile | devDependencies 加 `opencode-ai`（开发期二进制来源；postinstall 拉平台二进制） | 开发期 spawn 解析序的中间档 |
| `src-tauri/tauri.conf.json` | resources 加 `sidecar/opencode-agent.mjs`（opencode 二进制打包进 resource 属批③打包面，本批 dev 先行） | sidecar 随包（mock-agent.mjs 同款位） |

### 明确不碰

- **`src-tauri/src/protocol.rs`**（M 态，他人在途）——新 RPC 一律走 main.rs tauri command 新路；fx.run_agent 已把 spawn 决策封在 agent.rs 内部，转调 agent_oc ⛔ 需动 protocol.rs 一行。
- **`extension/src/*`、`extension/package*.json`**（MCP 修复线在途：toolRegistry/toolsFs/i18n 等 M 态）。
- **`tests/unit/extensionHost.test.ts`、`tests/unit/mcpBridge.test.ts`**（M 态）。
- **`src/canvas/ChatPanel.tsx` 与 `src/canvas/**`、`src/components/SandboxCanvas.tsx`**——ChatPanel 对白得的六型事件自然可见；approval 新型它 if 链自然落过，零改动必要。
- `src/app/IdeShell.tsx`、`src/app/SourcePanel.tsx`、`src/app/commands/`（主力前端线活动面，本批无需求）。
- `.workbuddy/`、`docs/ARCHITECTURE_DEEP_DIVE.html`、`docs/MCP_DEEP_ANALYSIS_DESIGN_2026-11-04.md`、`docs/mem.txt`、`test_files/新文件夹/`（他人未跟踪件）。
- 布局/主题、`src-tauri/src/` 其余文件（mcpserver/approval/audit/snapshots 等——本批不重建它们的能力）。

## 五、分批与验证

### 批①（本批）：真后端出字＋工具可见＋审批可应答

**范围**：§四全部。验证四道：
1. **vitest**：翻译层全型＋名册同步＋既有全量（⛔ 只跑定向——共享夹具教训）。
2. **cargo test**：agent_oc 纯函数＋agent.rs 名册臂（availabilityCases 成对判加案后两壳同绿）。
3. **假宿主闸**（新 r 闸，入 run-all GATES）：approval 浮卡链路。
4. **真机闸**（手动，用户真机跑）：出字＋工具卡＋审批三读数；**反向自证**＝`VV_OPENCODE_BIN` 指空重跑必须红（闸不聋）。
5. **门禁净读数**：`npx tsc --noEmit`、`pnpm lint`（保 644 警告基线零新增错误）、`npx vitest run` 全量、`cargo test`、`pnpm gates:count` 名册对账。

**真机验证前置**（诚实列底）：本机 `pnpm i` 后 `node_modules/opencode-ai/bin/opencode.exe` 在场；可用 provider（opencode 免费 zen 档或本机已 auth 的 provider——sidecar 把 server 的 auth 错误原句上屏，验证读数含这条）。

### 批②：checkpoint／rewind

- 每轮 prompt 前 sidecar 发指令前 Rust 做 `git add -A && git commit` 到影子 ref（工程在 git 里时）＋既有 `.vv/snapshots` 网继续罩非 git 场景；**sys.exec 经 bash 工具也天然被 git 影子罩住**（比 CodeBuddy 官方局限还强一档）。
- 会话↔checkpoint 映射 `.vv/agent-checkpoints.json`；rewind UI 复用 SnapshotDialog 骨架扩三档（仅会话/仅代码/两者，CodeBuddy 公开语义）。
- 验证：改两个文件→rewind「仅代码」→git 读数还原且会话在；反向自证＝摘掉影子 commit 步骤 rewind 必报「无检查点」。

### 批③：会话恢复＋模型切换＋打包面

- sidecar 启动时 `GET /session` 列既有会话、`GET /session/:id/message` 恢复 parts 灌 assistant-ui（存储适配层）；窗口重开会话还在。
- 模型/端点配置 UI（G9：`GET /config`/`PUT /auth/:id` 接线，密钥只走 opencode 自家 auth 存储，⛔ 入盘）。
- opencode 二进制进 Tauri resources＋生产解析序；**复评 `@opencode-ai/sdk`**（端点面扩大后）。
- 验证：说一句话→关窗重开→会话在且能续；换模型→status 行读数变。

### 批④：逐块 diff 审阅

- `session.diff` 全量接线：审批卡内嵌 **Monaco DiffEditor**（`monaco-editor@0.57` 已在依赖，零新增）；逐块拒绝＝从待写内容剔除 hunk 再落盘的语义在 opencode 侧对应 permission reject（整块拒）——逐块粒度若 opencode 不支持则诚实标注「整块接受/拒绝」，⛔ 伪造逐块。
- 验证：edit 触发审批卡 ⇒ 卡内 diff 与盘上实改一致（对读数）。

### 批⑤：计划模式／todo／@引用／token

- `todo.updated` → 折叠清单组件（assistant-ui 工具卡变体）；plan agent 档（opencode 内建 Plan）；`@` 文件补全（Composer 附件 API）；`step-finish` 的 cost/tokens 上状态行；斜杠命令小件（fuse.js）。
- 每批照例：反向自证＋全量门禁＋真机读数。

## 六、风险与未验证项（实跑修正清单）

| 项 | 现状 | 失准时的备选 |
|---|---|---|
| `OPENCODE_CONFIG_CONTENT` 对 `serve` 子进程生效 | SDK spawn 机制推断，**未验证** | 写 `.vv/opencode.json`＋`--config`（若 flag 在）或工程根 opencode.json（污染面最小化＋退场清理） |
| `opencode serve --port 0` 随机口 | **未验证** | sidecar 先 `net.createServer().listen(0)` 拿空口再关，传给 --port（Windows 端口复用窗口期风险存在但概率极低，就绪握手兜住错口） |
| `message.part.updated` 的 `delta` 字段在场率 | SDK gen 类型有，**行为未实测** | 降级链已设计（全量 diff 出增量） |
| `session.diff` 与 tool completed 的时序 | **未验证**（diff 可能晚于 completed 到） | sidecar 做 300ms 抖动归并；仍对不上＝old='' 诚实内容卡 |
| opencode Windows 二进制的 serve 稳定性 | 分发在册，**本机未跑** | 真机闸反向自证直接暴露；fallback 文档化「本机装 opencode-ai 全局包」 |
| 免费模型可用性（opencode zen） | 公开口径有免费档，**未实测** | 验证步骤第一条＝本机 `opencode run "hi"` 独立跑通，跑不通＝用户配 provider key，sidecar 如实上屏 auth 错误 |
| 假宿主 `__TAURI__.core.invoke` 只接 vvh_request | 现读 _dochost.cjs | 闸里扩记录面（认 cmd 记账），属测试基建正当演进 |

---

---

*纪律回执：本批不碰 `src-tauri/src/protocol.rs` 与 `extension/src/*`（他人在途）；commit 逐文件 `--only`；⛔ 伪造流式/⛔ mock 冒充真后端；失败原句上屏。*

---

## 七、批①验证读数（2026-11-04 实跑回填）

### 7.1 真后端冒烟（sidecar 直驱，仓外临时脚本）

| 轮次 | 内容 | 读数 |
|---|---|---|
| 冒烟① | sidecar 起 → server 就绪 → prompt | ✅ 握手通；❌ 90s 无响应——**默认模型解析赌出 `google/gemini-3-pro-image`（图像模型）**，且 user 消息的 text part 被当 assistant 输出回放 |
| 冒烟② | 加 role 过滤＋`VV_OC_DEBUG` 原始事件 | ✅ user part 不再回放；锁定默认模型根因；本机 Google API 直连超时（无代理），zen 网关（api.opencode.ai）200 可达 |
| CLI 探 | `opencode run --model opencode/deepseek-v4.1-flash-free` | ✅ 回 `2+2=4`（zen 免费档名册现读 10 颗） |
| 冒烟③ | prompt 逼用 bash 工具 | ✅ tool_use（参数完整）＋shell（stdout 真值）＋text＋done 全链；发现并修复 **pending 态首发参数空串**（改 running 首发） |

**冒烟带出的实现修正**（全部进 vitest 钉住）：role 过滤（message.updated 建 messageID→role 映射）；pending 吞/running 首发；模型显式（`VV_OPENCODE_MODEL`＞`--model`＞内嵌默认 `opencode/deepseek-v4.1-flash-free`，每轮 `⚙ 本轮模型` 读数上屏）；bash 问询 facts 折 exec 形。

### 7.2 自动化门禁终态

| 门禁 | 读数 | 备注 |
|---|---|---|
| `npx tsc --noEmit` | **0 错误** | sidecar 类型皮 `opencode-agent.d.mts`（.mjs⇢.d.mts 解析规则实锤） |
| `npx vitest run` 全量 | **1263 pass / 10 fail**（86 档） | 10 fail 全部他线（MCP 修复线）在途产物，归属逐颗有据（见 7.4）；我引入的 6 颗已全部修绿 |
| `cargo test` 全量 | **232 pass / 2 fail** | gates fixture（fs.delete 松绑＝他线）；protocol.rs:5434 rows 3→4（**本批名册加员触发，protocol.rs 禁碰 ⇒ blocked**，见 7.4） |
| `pnpm lint` | **0 errors / 645 warnings** | 触碰文件零新增（3 颗 any 为既有行位移；基线 644 系旧读数，批次⑭后实涨） |
| `node tests/gates-count.cjs` | **86 格**（85+1，r422 在册） | 期间实锤 GATES 区注释带 `]` 会让计数正则截断（两连踩，注释立戒） |
| 活闸 r422（假宿主） | **7/7 PASS** | 反向自证：摘 `installOcApprovalDock()` ⇒ 6 格红；恢复回绿 |
| 翻译层 vitest | **17/17 PASS** | 反向自证：摘 idle→done 翻译 ⇒ 对应格红；恢复回绿 |
| gateRosterGap | **5/5 PASS** | r423 真机闸豁免登记（档头凭据＋③形状验） |
| 真机闸 r423 | **用户真机待跑**（档头起法） | CDP 连真窗：切后端→发话→模型读数/工具卡/回答三读数；反向自证＝`VV_OPENCODE_BIN` 指空重跑必红 |

### 7.3 本轮修出的既有缺陷（顺手记账）

1. **`approvalClient.factsOf` 缺 `exec` 分支**（R250 加进 `ApprovalFacts` 时形状守卫没跟上）——opencode bash 问询折 exec 被落成 none，r422 [1] 当场咬出；已补并迁移 i18n 尺（①② 格断言换新形状，旧锚退役⛔ 假绿）。
2. **`_dochost.cjs` 假宿主 `__TAURI__.core.invoke` 只接 vvh_request**——其他 tauri command 被静默吞（应答发了没发没人知道）；已扩 `hist.invokes` 记录面。
3. **`run-all.cjs` GATES 区注释含 `]` 截断计数正则**——gates-count 78 vs 名册 85 的假读数（初版注释两连踩后立戒）。

### 7.4 blocked／待他线闸开清单

| 项 | 状态 | 落点与修路 |
|---|---|---|
| cargo `protocol::write_tests::status_says_the_posture…` | **blocked（本批触发）** | protocol.rs:5434 `Some(3)`→`Some(4)`——名册加员的连带同步；protocol.rs 他线在途 M 态，闸开（他线 commit 释放）后一行即绿 |
| vitest 10 fail | **他线在途产物（⛔ 替他人修）** | contractSchemas 文档颗数／uiSurface③／writeSites×2（extension/src）／hostConfig allowOutsideProject 读取点／tauriMirror R163-B/C 注册表（mcpserver.rs M 态）／apiOverlay×2（fs.delete 松绑族）／selfClaims gates.rs anchor（N2/N4 commit 已入库的同步尾巴）／vscodeShell 契约锁（protocol.rs M 态）。他线收尾后全量复跑确认 |
| cargo `gates::api_overlay_matches_shared_fixtures` | 他线（fs.delete 审批松绑，approvalFacts.ts 头注在册） | 同上 |
| 真机闸 r423 | 待用户真机 | 档头起法两条命令；读数模板在档尾 |
| 模型/auth 网络 | 本网络 Google API 不可达（直连超时） | sidecar 内嵌默认已切 zen 免费档（实证可用）；用户换模型＝`VV_OPENCODE_MODEL` |

### 7.5 与计划的偏差（诚实清单）

1. **模型必须显式**——计划原假设「server 默认模型可用」被证伪（默认解析赌出图像模型挂死 90s 无声）。落：内嵌默认＋env 覆盖＋每轮读数上屏。
2. **`message.part.updated` 对 user 消息同样触发**——计划映射表未预见，role 过滤补进翻译层与测试。
3. **tool pending 态 input 未流全**——计划「pending/running 发卡」实测出空串配对失败，改 running 首发。
4. **`OPENCODE_CONFIG_CONTENT` 生效**（计划标未验证）——冒烟实证 server 吃了注入配置（项目内 bash 直跑无问询 ✓）。
5. **extension/package.json 说明书 enum** 在批中一度被堵（他线 M 态），他线 commit 5138404 释放后已同步（enum+label3+nls 两档）。

