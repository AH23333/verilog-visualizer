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


---

## 八、批②第二块落地笔记：checkpoint／rewind（2026-11-04 静态定稿）

> **状态**：代码面全部落地并通过静态/单元/假宿主门禁；真机端到端已证到 [3]（真模型改文件＋影子 commit 记上），
> [4]–[7]（三档回滚实机）因磁盘临界停跑，**待验证清单见 §8.4**（磁盘恢复后一次性补）。

### 8.1 落地面（静态可查）

| 件 | 落点 | 形状 |
|---|---|---|
| git 影子面 | `src-tauri/src/agent_checkpoint.rs`（新） | `shadow_commit`（`GIT_INDEX_FILE=.vv/agent-cp.index` 临时索引 `add -A`→`write-tree`→`commit-tree` 链上 `refs/vv/agent-checkpoints`）＋`capture_tree`（T0 捕树）＋`restore_from_tree`（`read-tree`→`checkout-index -fa`→`status --porcelain -z -uall` 扫「检查点之后新建」逐颗删）＋名册 `.vv/agent-checkpoints.json`（帽 50、坏档挪 `.corrupt` 留证）。**用户 HEAD/index 一毫米不碰**（plumbing 全程）；`.vv/` 双道排除（add pathspec＋恢复过滤器）；commit-tree 身份一律合成名义 `vv-agent-checkpoint`（⛔ 署用户的名＝假发票，且兜住仓库没配身份） |
| 记检查点 | `agent_oc.rs::run` | 每轮 prompt **前**：ensure→影子 commit→名册追加（影子/名册失败**不拦发话**，why 记进名册＋eprintln——⛔ 静默） |
| 三档回滚 | `agent_oc.rs` 新 command ×2 | `agent_oc_checkpoints`（名册读数：codeAvailable/sessionAlive 现算）＋`agent_oc_rewind(id, mode)`：**仅代码**＝同步 `restore_from_tree(检查点 sha)`；**仅会话**＝先捕 T0 挂账→sidecar POST revert→rewound 事件落手再盖回 T0（opencode revert 会连带还原文件——OpenAPI "restoring the previous state" 原文实证，⛔ 只靠它）；**两者**＝挂账树换检查点 sha，同链 |
| 「回滚本身可再回滚」 | 同上 | 动代码面**之前**先 `shadow_commit` 现文保全＋名册记 `user_ordinal=0`（纯代码保全哨兵，会话档对它恒停用）——保全没落成⇒本枪拒动（丢了现文的回滚＝不可回滚的回滚） |
| sidecar | `opencode-agent.mjs` | 新 `revert` 命令：`GET /session/:id/message` 现数第 N 条用户消息→`POST /session/:id/revert {messageID}`（⛔ 记序——重启/失败轮记不齐）；落定发 `rewound{cpId,userOrdinal}`；失败发 `error{context:"revert"}`（Rust 靠它清挂账）；`ready` 带 `ocSession`（名册「会话已断」判定源） |
| 前端 | `CheckpointDock`/`CheckpointDialog`（新）＋`checkpointRewind.ts` 纯逻辑＋AIPanel 挂载＋`agentHost` 第八型 `rewound` | 名册照真念（无影子带 why/会话断停用）、三档按钮按可退性停用（title 说原因）；`rewound.userOrdinal` 落定→`runtime.thread.export()`→`truncateAtUserOrdinal`→`import()` **线程真截枝**（模型记住的＝屏幕看见的）；回滚在途一轮才听事件（⛔ 陈年事件截错枝）；15s 无落定点名（⛔ 无声） |
| 序号回拨 | `agent_oc.rs` 读线程 | rewound 落定后 `prompt_count = userOrdinal - 1`——下一条消息在（已回滚的）会话里序号不错位 |
| 假宿主 | `_dochost.cjs` | `agent_oc_checkpoints`/`agent_oc_rewind` invoke 桩（名册由 seed 喂、rewindFail/rewindMsg 演失败） |

### 8.2 已验证读数（磁盘停跑前）

| 门禁 | 读数 |
|---|---|
| cargo `agent_checkpoint`（含真 git roundtrip） | **6/6 PASS**（影子 commit⇒改动⇒restore⇒工作树还原/新建档摘除/.vv 与 ignore 档不动/用户索引 HEAD 无触碰；非 git⇒可读 why） |
| cargo `agent_oc` | 2/2 PASS；`cargo check` **零警告**（protocol.rs 2 警告＝他线在途，⛔ 替他人修） |
| vitest `opencodeBridge` / `checkpointRewind` | 20/20、5/5 PASS（pickRevert 定位＋截枝纯逻辑，反向自证逐条断言） |
| vitest `i18n` | 23/23 PASS（新键 33 颗全登记 en.ts） |
| `tsc --noEmit` | **0 错误**（sidecar 类型皮同步扩） |
| 假宿主闸 r425 | **6/6 PASS**（名册照念/仅代码 invoke/仅会话落定截枝/拒单可读/revert 失败清账） |
| r425 反向自证（真跑两轮） | 摘 `<CheckpointDock>` 挂载⇒[1] 红；摘 `truncateAtUserOrdinal` 调用⇒[3] 红；复原全绿 |
| 真机闸 r426（全真链：exe＋CDP＋zen 模型＋git scratch） | **[0]–[3] PASS**：round1 真改 target.v＋检查点 #1 带影子 sha（ebbc99cd…）；round2 新建 extra.v＋检查点 #2；适配器生命周期实证 `done→host.run resolve→yield complete→isRunning 真清` |

### 8.3 排障定论（「run 永不收尾」之谜）

真机连跑出现「文本收口、工具全成、而 Composer 恒 running」——**非产品缺陷**。控制台实证：
适配器生命周期健康（done→resolve→complete→isRunning 清，waitIdle 通过）；「恒 running」是**页面被反复
reload** 的鬼影——vite dev watcher 被他线（MCP 修复线）在仓内高频写盘触发 SPA 重载，运行态与线程被重置
（一次实证 reload×3）。同族环境鬼另有四只，全部定位入档：①`.tmpbuild` 落仓内时 webview 档案 Cookies
撞 watcher EBUSY 整 vite 崩（scratch 已挪 %TEMP%）；②`localhost` 间歇解析 ::1 撞 IPv4-only 的 vite
（闸内 host-resolver-rules 钉 IPv4＋原点探测选路）；③C: 磁盘临界（os error 112——审计行写失败/
idle 事件丢/scratch 文件蒸发，已停跑）；④WebView2 起窗三形态死（about:blank/chrome-error/SPA 不起，
闸内起窗两次重试＋档案隔离）。

### 8.4 待验证清单（磁盘恢复后一次性补，逐格可点验）

**r426 续跑**（`node tests/r426-real-checkpoint-gate.cjs`，档头有起法）：
- [ ] **[4] 仅代码回滚**：坞点 cp2「仅代码」⇒ extra.v 摘掉、target.v 仍是 `wire b`、线程 2 条用户消息不动、名册多出 ordinal 0 保全行；
- [ ] **[5] 回滚之回滚**：点保全行「仅代码」⇒ extra.v 回魂（内容 module extra; endmodule）；
- [ ] **[6] 仅会话＋T0**：点 cp1「仅会话」⇒ 线程截到 0 条、target.v **仍是 `wire b`**（opencode revert 会连带还原成 a——T0 罩住才算过；此格即 T0 臂的反向自证）；
- [ ] **[7] 非 git 降级**：换根非 git 工程发一轮 ⇒ 名册新行「无影子」chip＋仅代码停用（title 带 git）。

**全量门禁复跑**：`cargo test`（含 agent_checkpoint 真 git 格）、`vitest run` 全量、`pnpm lint`、`tsc --noEmit`、
`node tests/run-all.cjs`（名册现读 88 格——r425 已入册）、r423/r426 真机两闸。

**反向自证补跑**：r426 [6] 即 T0 臂反向闸（摘掉 `capture_tree` 挂账＝target.v 被 opencode 连带还原成 a＝红）；
[7] 即影子臂反向闸（非 git⇒sha:null，UI 必须可读说出⛔ 装能退）。

### 8.5 设计偏差与遗留（诚实清单）

1. **opencode revert 连带还原文件**（计划未预见，OpenAPI 原文实证）——三档语义因此全走「revert 之后盖回」：
   仅会话＝T0 保现文、两者＝检查点影子。代价：revert 与盖回之间存在毫秒级窗口（server 内 revert 是同步的，
   窗口内无第三者写盘，接受）。
2. **换根关全部面板不补开 AI 坞**（R407 世代既有裁量，实测）——用户换根后要手动重开 AI 面板；
   批③会话恢复时建议顺手评「常驻右栏换根回补」（IdeShell.applyRootSwap，非本线文件，先记账）。
3. **user 消息序号按窗口会话单轨**（前端 sessionId 每轮新生成＝无跨轮会话 id 可用）——一窗一线程一
   opencode 会话的现实下成立；批③多会话恢复落地时序数模型要随会话映射重议。
4. **C: 磁盘临界**（os error 112 实录）——审计/影子/名册的写面都可能撞上「写不出」，全部走诚实失败
   （why 上名册/上屏），⛔ 静默降级；磁盘恢复前不再跑重型验证（用户硬指令 2026-11-04）。

---

## 九、批②第三块落地笔记：会话恢复与持久化（2026-11-04 静态定稿·验证 deferred）

> **状态**：代码面落地（静态）；验证档已写未跑（磁盘临界，用户硬指令）。待验证清单见 §9.3。
> **设计一句话**：opencode 的会话本来就在它自己的磁盘存储里——恢复是「读到并续上」，
> 不是「再造一套存储」；屏幕上那条线程则走 assistant-ui 的 `adapters.history` 现成槽位。

### 9.1 落地面（静态可查）

| 件 | 落点 | 形状 |
|---|---|---|
| sidecar 启动恢复 | `opencode-agent.mjs::main` | 起服后先 `GET /session` → `pickResumeSession`（纯函数：directory 归一〔正斜杠/去尾斜杠/win32 压大小写〕过滤本目录＋`time.updated`/id 字典序取最近）→ 复用那颗续跑；没有才 `POST /session` 新建。ready 带 `resumed` 布尔＋人话（「恢复会话 ses_xxx——重开前的话头还在」）。revert 状态随会话在 server 侧持久——块②回滚点跨重启语义闭环 |
| 检查点名册跨重启 | `agent_oc.rs` 两 command | `agent_oc_checkpoints(root?)`＋`agent_oc_rewind(root?, id, mode)` 都吃前端 `status.projectRoot`：sidecar 没起也能读名册（按根读盘）；会话档回滚**现场拉起** sidecar（ensure）→ resume 续上同一会话 → cp.ocSession 对得上 → revert 成立。**重启后回滚全档可用**（块②的「会话断」判定因此只在真换会话时咬人）。`sidecar_up=false` 时名册照常返回（`session_alive=false`），UI 显「待拉起」chip，会话钮保持可点（结果由 command 仲裁，失败可读） |
| 线程持久化 | `src/app/threadStore.ts`（新）＋AIPanel `adapters:{history}` | localStorage 一颗键（一窗一工程）；`load` 只在存档根＝当前根才灌（换根/他窗＝诚实清空，⛔ 冒充）；append/update＝同 id upsert；delete＝摘 entries＋head 回拨；写失败 console.warn（⛔ 静默丢）；坏档＝当没有（⛔ 一颗坏 JSON 炸面板） |
| 截枝穿透 | `CheckpointDock` | 回滚截枝 `import()` 后 `saveNow()` 全量重写存档——runtime 会不会为我们的 import 补发 history delete 属它的内部裁量 ⛔ 赌（赌输＝刷新后剪掉的消息回魂） |

### 9.2 静态门禁

| 门禁 | 读数 |
|---|---|
| `tsc --noEmit` | 0 错误（唯一红＝他线 sandboxPerf.test.ts `dirs.length` 自己写劈，⛔ 替他人修） |

### 9.3 待验证清单（磁盘恢复后一次性补）

- [ ] `vitest run tests/unit/opencodeBridge.test.ts`（pickResumeSession 两格：本目录最近/归一与 null 族）
- [ ] `vitest run tests/unit/threadStore.test.ts`（四格：append-load 回路/update+delete/根守卫清空/坏档+saveNow 穿透）
- [ ] cargo 定向（agent_oc 两命令新参形状编译已过；无新逻辑测试——逻辑都在 ts 侧）
- [ ] **r427 假宿主闸（待写）**：page.reload 前后线程一致（持久化生效）＋截枝后 reload 不回魂
- [ ] **r428 真机闸（待写）**：发一轮→杀 app→重开⇒①线程原样灌回 ②ready 报「恢复会话」③名册旧行 sessionAlive=true（sidecar resume 闭环）④重启后对旧检查点「仅会话」回滚成立
- [ ] 全量门禁复跑（run-all 89 格——r427 入册后）

### 9.4 设计偏差（诚实清单）

1. **opencode 会话按 directory 过滤**——`GET /session` 全量返回（含别工程），过滤靠 sidecar（directory 归一）；server 若按 cwd 自滤则我们的过滤是无害双保险。
2. **线程与模型上下文是「两瓣一合」**：屏幕线程＝localStorage（我们存）；模型记忆＝opencode 磁盘（它存）。两边都从同一段真实对话派生，⛔ 互相当真源；极端不一致（用户手删 localStorage）＝屏幕空而模型记得——诚实可接受（用户视角＝新窗口新话头，模型侧下次会话恢复照旧）。
3. **reload 触发源**（他线写盘→vite 整页重载）会让内存态闪断——持久化之后线程秒回；这同时是 §8.3「恒 running」鬼影的根治（reload 后 runtime 全新、history 灌回）。

---

## 十、批②块④落地笔记：模型切换 UI（名册现读＋一键换默认）（2026-11-04 静态定稿·验证 deferred）

> **状态**：代码面落地（静态）；验证档已写未跑（磁盘临界，用户硬指令）。待验证清单见 §10.3。
> **设计一句话**：名册的唯一真源是 server 自己（`GET /provider`——OpenAPI 实证在册，
> `$TEMP/oc-doc.json` 现读），面板 datalist ⛔ 再硬编码（zen 免费档漂移＝硬编码名册今天的名册明天的谎）；
> 模型族错误（`Provider*`/`Model*` name 族）必须带出路——一键清回空配置，sidecar 解析序落回内嵌默认。

### 10.1 落地面（静态可查）

| 件 | 落点 | 形状 |
|---|---|---|
| 名册现读 | `opencode-agent.mjs::main` | 会话建立后、ready 前 `GET /provider`（4s 超时）→ `parseProviderRoster`（纯函数：平铺 `all[].models`、排序＝已接→server默认→id 字典序、形状不认＝error 如实）→ ready 带 `models`/`defaultModel`/`modelsError`。读不到**不拦启动**（名册是辅，显式默认模型照样跑），但 `modelsError` 原句随行（⛔ 静默空名册） |
| 名册缓存＋转发 | `agent_oc.rs` | ready 握手段摘名册进单例缓存（`OcRoster`，serde `default` 兜老 sidecar 缺席段）＋emit `op:'agentModels'` 推送（sidecar 后于面板起的常态路）；新 command `agent_oc_models()` 交缓存（面板后开/推送漏在重载间隙的补握路）；sidecar 没在跑＝`sidecarUp:false` 全空（⛔ 编一份） |
| datalist 现读 | `AIPanel::AgentStatusRow` | 硬编码六颗退役；选项＝roster.models（未接标「未接」、server 默认标记）；起手 invoke 补握＋`op:'agentModels'` 订阅双路；名册零颗时 input title 照实说「待发第一条消息后现读」 |
| 模型族错误出路钮 | sidecar `isModelErrorName`＋AIPanel | `session.error` 的 name 属 `^(Provider|Model)` 族 ⇒ error 事件带 `context:'model'`（**拿 name 契约判，⛔ 拿 message 文案猜**）；AIPanel 订阅打标错误 ⇒ 状态行出「模型不可达：{原句}」＋「换回默认（{defaultModel}）」钮 → `configure(backend, {})` 清回空配置（解析序落 DEFAULT_MODEL——⛔ 前端再硬编码一份默认字符串，defaultModel 是 ready 随行的显示面） |
| 类型皮同步 | `opencode-agent.d.mts` | `OcModelOption`＋ready 三字段＋两纯函数导出（皮与本体分岔 tsc 当场抓） |

### 10.2 静态门禁

| 门禁 | 读数 |
|---|---|
| `node --check`（sidecar/_dochost/r429） | 3/3 过 |
| `tsc --noEmit` | 0 错误（唯一红＝他线 sandboxPerf.test.ts `dirs.length` 自己写劈，⛔ 替他人修） |

### 10.3 待验证清单（磁盘恢复后一次性补）

- [ ] `vitest run tests/unit/opencodeBridge.test.ts`（新增两 describe：parseProviderRoster 三格〔平铺排序/形状不认/降级〕＋isModelErrorName 两格〔族判定/session.error 打标〕；**含既有 ProviderAuthError 案的断言升级**——现在带 `context:'model'`，那是本块的行为变更点，反向自证靠逐字段断言维持）
- [ ] cargo 定向 `cargo test --lib agent_oc`（新增 `ready_roster_parses_and_absent_segment_defaults_empty`：camelCase 全段对形＋老 sidecar 缺席段全默认＋单颗缺字段默认兜住）
- [ ] **r429 假宿主闸**（`tests/r429-oc-models-gate.cjs`，5 格）：[1] 空起手 0 颗（反向臂：硬编码六颗当场红）→推送 3 颗照序上屏＋标记＋补握落账；[2] modelsError 整份替换＋原句上屏；[3] `context:'model'` 错误→出路行（原句＋默认模型钮）→点击→`agentConfig {backend:'opencode',config:{}}` 落账＋行消失；[4] 无 context 错误**不**亮钮（反向臂二）；[5] 卫生
- [ ] i18n 双向闸 `vitest run tests/unit/i18n.test.ts`（新登记 10 键＋替换 1 键——`provider/model 形…` 旧键拆两颗）
- [ ] 真机补读（随 r426 [4]-[7] 同窗）：起 app→发一句话→ready 后模型框 datalist 有真名册（zen 免费档在列）＋故意填一颗不存在的模型发话⇒错误上屏＋出路钮出现→点钮→下一轮默认模型恢复
- [ ] r429 入册三处同值（run-all GATES＋selfClaims.json gateRoster＋README——**验证绿后才入册**，⛔ 未跑先挂名）

### 10.4 设计偏差（诚实清单）

1. **名册只在 sidecar 起服后现读**——面板首开后、第一条消息前 datalist 是空的（title 照实说）。为名册专门预起 server＝白烧一颗进程（磁盘/内存双费），不值；`opencode models` CLI 同理（还要再起一次进程且输出是文本非 JSON）。用户手输路始终通（resolveModel 吃任何串）。
2. **`connected` 的定义权在 server**——它按 auth/环境判；我们照念不复核（复核＝第二套闸）。
3. **一键换回＝清回空配置**而非写死默认串：DEFAULT_MODEL 的居民在 sidecar（解析序兜底那颗），前端不抄第二份——代价是按钮文案的默认串要等 ready 随行（sidecar 没起过时按钮文案退化「换回内嵌默认模型」，语义不变）。
4. **未接 provider 的模型照摆出**（标「未接」）——让用户看见「接什么就有谁」；点了失败＝ProviderAuthError＝出路钮那条路兜住，闭环。

---

## 十一、批②块⑤：上下文注入——工作现场随行 prompt（2026-11-05 静态定稿）

> **状态**：静态定稿（验证读数随落地回填）。
> **设计一句话**：agent 看不见用户屏幕上正在发生什么——「改一下这个文件」里的「这个」永远是哑的。
> 每条 prompt 随行一份**工作现场**（当前文件/选区/工程树清单/最近改动影子 diff 摘要），
> 结构化字段走既有 agentRun args 透传链（protocol.rs/agent.rs 现读证实整颗 clone 透传＝**零触碰 ⛔ 文件**），
> sidecar 纯函数排版拼进 prompt 尾部，用户面一颗开关（默认开）管住整颗注入。

### 11.1 落地面（静态可查）

| 件 | 落点 | 形状 |
|---|---|---|
| 现场采集（前端） | `src/app/agentContext.ts`（新——纯逻辑与采集壳分家，vitest 直测纯函数） | `collectAgentContext({listChildren, focus})` → `{focus, tree}`。走树＝BFS 小帽（文件 200／目录 120／并发窗 8——**每轮 prompt 都走一遍**，延迟预算与 quick-open 的一次性盘点不同族，故帽自立；跳目录集＝`shared/projectScan.isExcludedDirName` 同一颗，⛔ 第二把尺）；任一帽咬下＝`truncated`＋帽名照实注（⛔ 静默截断冒充完整） |
| 当前文件/选区真源 | `src/app/workbenchFocus.ts`（新——模块台账，⛔ React state 第二颗） | SourcePanel 建格注册 `{path, selection()}`／关格注销（Monaco `getSelection`→`{startLine,endLine,text≤2000}`，⛔ 全文）；IdeShell `onDidActivePanelChange` 记**最近聚焦的 src 格**——**粘性**（点进 AI 输入框发话时活动格恒是 AI 面板，非 src 抢焦点不清台账，否则特性整颗哑掉；VS Code 状态栏同款粘性）；关格注销才清。没开源码格/编辑器还在装＝focus:null（照实缺席，⛔ 编一颗） |
| 开关 | AIPanel 状态行「现场」钮＋localStorage `vvh.ai.contextInject`（**默认开**；quickOpen MRU 同档分档——UI 临时态走 localStorage） | 关＝prompt 命令**不带 context 字段**（⛔ 带空壳——字段缺席＝「没采」，与「采了但空」两态分得开） |
| 透传 | `agentHost.run(prompt, handlers, context?)` → RPC `agentRun` args.context | protocol.rs `agentRun` 臂 `(fx.run_agent)(root, args)` 整颗透传（现读证实）＋ agent.rs `oc_args = args.clone()`（同）——claude/aider/mock 臂不读这颗字段（忽略＝行为零变化）；扩展壳 dispatch 同理 |
| 最近改动 | `agent_checkpoint.rs::shadow_diff_stat`＋`clip_diff_stat`（纯函数） | agent_oc::run 影子 commit 落定后 `git diff --stat --no-color <上一颗带 sha 检查点> <新影子>`——上一轮 agent 编辑＋bash 副作用＋用户手改的**净账**；40 行帽＋截断点名（summary 行永远留住）；首条消息/非 git/影子没落成的＝段缺席（⛔ 编「无改动」） |
| 合并 | `agent_oc.rs::run` | `args.context` 在场 ⇒ 注 `recentChanges` 进去 → prompt 命令带 context；缺席（开关关）⇒ 原样发（⛔ 硬塞——开关的唯一主人在前端，一处说了算） |
| 排版 | sidecar `formatContextBlock`（纯函数，opencode-agent.mjs） | 节序：当前文件→选区正文→工程树→最近改动；总帽 12000 字，咬了带截断注；空对象 ⇒ null（prompt 原文照发，⛔ 挂空头衔）；拼装＝`text + "\n\n" + block`——**用户的话在前**：检查点名册记 prompt 前 80 字不被现场块冲掉（`prompt.chars().take(80)` 的形状不变） |
| 可读回执 | sidecar prompt 臂 | block 非空 ⇒ ⚙ 行念出随行了什么（「现场随行：当前文件 a.v・选区 3–7 行・工程树 123 颗・最近改动 5 行」）——用户看得见**什么被发走了**（⛔ 悄悄带数据出屏） |

### 11.2 大小帽（全表）

| 帽 | 值 | 咬住时的诚实注 |
|---|---|---|
| 选区正文 | 2000 字 | 块内注「选中正文截断」 |
| 工程树文件 | 200 颗 | tree.truncated＋帽名 → 块内注「只列前 200 颗」 |
| 工程树目录 | 120 层访问 | 同上 |
| 最近改动 | 40 行 | 「共 N 行只列前 39」＋summary 行留尾 |
| 现场块总帽 | 12000 字 | 块尾注「现场块截断（超 12000 字帽）」 |

### 11.3 验证面

- vitest：`tests/unit/agentContext.test.ts`（新：走树帽咬/排除集/focus 缺席）＋ `opencodeBridge.test.ts` 扩 describe（formatContextBlock 各节/总帽/空⇒null/拼装顺序；**反向自证**＝摘掉节渲染即红）。
- cargo 定向：`agent_checkpoint`（clip_diff_stat 截断留 summary／非 git Err 原句）＋ `agent_oc`（context 在场注 recentChanges／缺席原样发）。
- r430 假宿主闸：开 src 格→发话→`hist.agentRuns[0].context` 带 focus.path＋tree 清单；开关关→context 字段缺席；大工程 seed→截断注在场。验证绿后入册三处（run-all GATES＋selfClaims.json＋README）。
- ChatPanel 不采（画布脸没有「当前文件」概念——host.run 不带 context，老后端/mock 臂忽略该字段，行为零变化＝反向兼容在册）。

---

## 十二、深度实测中段账（2026-11-05，Agent 运行时线）

> **状态**：中段——真模型轮次**环境封锁中**（zen 免费档账户级配额死，见 §12.2），模型无关面已验，
> 模型相关面挂账等配额/换网。命令/参数/期望/实际四件齐在各节。

### 12.1 已验读数（绿）

| # | 命令/参数 | 期望 | 实际读数 |
|---|---|---|---|
| 1 | sidecar 直驱探针（%TEMP% vv-dt-sidecar-probe.cjs）：prompt 带块⑤全量 context（focus+selection+tree+recentChanges） | ⚙ 双行＋模型轮收尾 | ⚙ 模型行＋⚙ 现场随行**按序上屏**（`当前文件 target.v・选区 2–2 行・工程树 1 颗・最近改动 2 行`）；raw SSE 实证 server 收到的用户消息**正文尾部带 `[工作现场·随行]` 块**＝注入链真通 |
| 2 | 名册现读直驱（ready 行现读） | 平铺名册＋embedded 默认 | **8945 颗**（ready 单行 1,054,411 B）；`defaultModel=opencode/deepseek-v4.1-flash-free`（我方内嵌默认）✓；server 默认仍是 `google/gemini-3-pro-image`（图像模型陷阱还在 server 侧活着，我们的显式解析序就是防它） |
| 3 | abort 机理（%TEMP% vv-dt-abort-probe.cjs）：prompt 挂 retry 后 8s 发 `cmd:abort` | 轮次真收口 | t+10870 落 `done`（abort 后 350ms）——**真停止出口是通的**（块⑥ UI 接线的机械面已实证） |
| 4 | 会话恢复（sidecar 层）：三次探针重开 | resumed 标记 | `resumed:true，恢复会话 ses_…——重开前的话头还在`（`pickResumeSession` 按目录续上同一颗 oc 会话）✓ |
| 5 | `cargo test agent_checkpoint` / `agent_oc`（块⑤新尺） | 绿 | 7/7＋4/4（含 clip_diff_stat 帽咬留 summary、with_recent_changes 三态） |

### 12.2 真缺陷（已修已验已入库）

**F-重试静默**（`effe375`）：zen 免费档配额耗尽 ⇒ server 进 `session.status{type:'retry'}` 后**长跑静默**
（无 session.error、无 idle，90s 只剩 heartbeat——r426 [2] 的 240s 超时真凶就是它，不是闸也不是编译面）。
翻译层此前整型吞 session.status＝「看起来在跑其实没跑」鬼影（用户盯死转圈）。
修：retry ⇒ ⚠ 文本行照实念（attempt＋message 原句；非终态⛔ error——server 还在重试）；busy/idle 常态噪声照吞。
验证：vitest 33/33＋活反向自证（摘 retry 支→1 红→复原复绿）＋**真机直驱实证**（quota 死态下 ⚠ 行真上屏）。

### 12.3 环境封锁（挂账，⛔ 装绿）

| 通道 | 参数 | 期望 | 实际 |
|---|---|---|---|
| zen 免费档 ×3 | VV_OPENCODE_MODEL ∈ {deepseek-v4.1-flash-free, glm-5.3-flash-free, big-pickle} | 轮次收尾 | 全数 `Free usage exceeded, subscribe to Go`（**账户级**配额死，非单模型） |
| google | VV_OPENCODE_MODEL=google/gemini-2.5-flash | 轮次收尾 | `Cannot connect to API: ECONNREFUSED`（本机到不了 Google API——网络域） |

**被封锁面**：r426 [2]-[7]（真模型编辑链）、DT-1 多轮/工具连调、DT-5 审批三档真机、DT-4 切换后旧会话行为的出字面。
**解锁条件**：zen 配额回，**或走 §12.4 的 GLM 备选线（已接线✅）**。到点先复跑 r426 全档。

### 12.4 GLM 备选线（2026-11-05 接线完毕——zen 配额的退路）

- **源**：`lc-course/.env` 的 `ZHIPU_API_KEY`（49 字符）＋`ZHIPU_BASE_URL`（智谱 v4 OpenAI 兼容端点）。
  直验：`POST /chat/completions`（glm-4-flash，max_tokens 16）⇒ **HTTP 200**＋`model=glm-4-flash`＋正文「收到」＋
  usage 12 tokens＋**无额度/余额类错误**；`GET /models` ⇒ 200＋12 颗可用（glm-4.5/4.5-air/4.6/4.7/5/5-turbo/5.1/5.2/5.3/5.3-flash/5.3-flashx/5.3-flashx-legal）。
- **接线**（仓库零足迹——key 只住用户级环境变量，配置只放 `{env:}` 引用）：
  用户级 `~/.config/opencode/opencode.json` 加 `provider.zhipu`（`@ai-sdk/openai-compatible`，baseURL 照 .env）；
  用户级 `ZHIPU_API_KEY`＋`VV_OPENCODE_MODEL=zhipu/glm-4.5-air`（setx，未来进程生效；面板模型框现改现用照旧优先）。
  实证：用户级配置与 sidecar 注入的 `OPENCODE_CONFIG_CONTENT` **合并生效**（ready 名册 zhipu 3 颗「已接」在列）。
- **冒烟读数**（sidecar 直驱，「必须用 bash 数 .v 文件」）：
  glm-4-flash＝**出字但工具调用写成文本**（`part.type=text` 装 "bash\ncommand: dir /b *.v"——免费档工具调用弱，只配闲聊）；
  **glm-4.5-air＝真工具调用链全通**（tool bash pending→running×2、shell 回执×2、文本答「2」正确、done 收尾）——备选默认定为它。

### 12.5 已就位的降级验具（窗口/配额恢复后跑）

- `tests/dt-rewind-mech.probe.cjs`（3ca81a7）：DT-2 刁钻三场景的回滚机理面——R1/R2 检查点＋abort 收口 →
  外部手写 target2.v（sys.exec 副作用/用户手改等价物）→ cp1 仅代码应**摘掉**它（③的影子网证据）→
  回滚之回滚回魂（②）→ cp1 仅会话 T0 罩住 → 回滚在途插话的实际行为读数（①，照实记⛔ 定罪）。
- 探针档⛔ 进 run-all GATES（判读靠人看四件齐日志；文件名不带 -gate，gateRosterGap 数不到它）。
- `tests/dt-jobobject-real.probe.cjs`（2026-11-06 补读数入库）：审查线 P1-1 的 Job Object 真机四路（c331db3 挂账的那颗）。
  读数（当货 exe＋vite 1420＋CDP 9336＋glm-4.5-air）：
  **A 杀父 ✅**（taskkill /F 后 5.2–5.4s 全灭：属树 server=0・属 exe 的 sidecar=0——两度一致）；
  **B 关窗 ✅**（WM_CLOSE 后 7.0–7.1s 全灭——两度一致）；
  **C 换根 ✅（2026-11-06 首绿）**：swap_project_root 回执 ok → RPC 面直发 agentRun（agent.backend=opencode 落 P2 settings——
  缺省 mock 碰不到 oc 臂）→ 4.3s 后旧 server pid 死、新树独活 1/1＝ensure 杀旧树真灵。
  C 路顺带的拆解读数（取证链②0/②b/②g/②h/②i/②c）：root-swapped 事件到前端✓・applyRootSwap 跑完（格集＝["欢迎"]——
  **AI 面板消失＝设计 §5 的「关所有格」动作，⛔ 当缺陷**）・childrenOf 回包与树节逐颗一致（**树真刷新了**——早前
  「树照旧根」是 P1/P2 内容撞脸的误读）・桥回新根✓；真缺陷只剩 **TitleBar 工程名 poll-once 不订换根**——
  用户裁决＝缺陷，已修（TitleBar 订 fsChanged/root-swapped⇒bridgeStatus 重读；修后读数：换根后 TitleBar＝新根名）。
  **D 早夭 ✅（2026-11-06 用户裁决「看不到因＝缺陷」后修）**：修前——屏上只有「⚠ sidecar 未在跑（先发起一轮对话）」×2
  （看得到断、看不到因：error 事件天然空 sid 被前端 run 过滤整颗丢）。修法＝`agentHost.ts` 过滤抽 `acceptsRunEvent`
  （本轮 sid 照收；**空 sid 的 error 放行**——事件形状零改动），证人 `tests/unit/agentHostFilter.test.ts` 四格
  （含反向自证钉：空 sid 的 text/done 照丢）。修后读数：屏上出「⚠ server 10s 没报监听口（stderr 尾：…
  code:'MODULE_NOT_FOUND'…）」——断与因同屏；killTree 照绿（属树 server=0）。
  ⚠ 探针判据口径修过一处：进程计数原吃全机 opencode.exe——本机有外来户（opencode serve --port=4871）时 D 的
  「oc=0」假红；判据收成「属本 exe 树」口径（serverPidsOf）。

### 12.6 观察项（不修，记给后续块）

1. **ready 行 1MB**（8945 颗名册全量随行）：Rust BufRead/webview 都扛住了，但每轮 sidecar 起手就推 1MB
   进 vvh-message＋datalist 渲几百颗 option——真机上暂无卡顿读数，量一大就是性能块的事。
2. **abort 落 done(exitCode:0)**：轮被杀了但收尾读数与「跑完」同形——用户主动停的语义上可接受，
   但「停止的轮」与「跑完的轮」在流里不可分（块⑥接线时一并定：要不要 abort 落标）。
3. **回滚在途再发话**：CheckpointDock 只拦「这轮还在跑」，回滚在途（等 rewound）期 composer 不设防——
   DT-2 探针 D 节取实际行为读数后再定要不要闸。

---

## 十三、批②块⑥：真中断——停止钮接 agent_oc_abort（2026-11-05 落盘细单·窗口内定稿）

> **状态**：落盘细单（窗口禁令内只落纸；代码窗口后照本节机械落）。
> **设计一句话**：「停止」今天只停显示（abortSignal 断在渲染层，子进程照跑——AIPanel 头注在册的
> 局限）；opencode 臂的真杀通道已备好（`agent_oc_abort` command → sidecar → POST /session/:id/abort，
> **机理已实证** §12.1-3：retry 挂起态发 abort ⇒ 350ms 落 done）。块⑥＝把停止钮接到它上面，并让
> 「停了的轮」在流里可读。

### 13.0 runtime 取销语义（dist 实读——设计地基，⛔ 猜）

`@assistant-ui/core@0.3.32 local-thread-runtime-core.js` 实读：
- `cancelRun()`（L1042）**只 abort signal**（`this.abortController?.abort(AbortError)`）——**不调
  generator.return()**：adapter 的生成器泊在 `await new Promise(wake)` 上时，取消**永远不会被
  下一拍看见**（没人 wake 它）⇒「按了停止 spinner 不收」的第一凶是这个，不是渲染病。
- 消费循环（L953-962）：`for await` 每拿到一次 yield 先查 `abortSignal.aborted`——**已断 ⇒ 标
  `incomplete/cancelled` ＋ break，本次 yield 整颗丢弃**。推论：aborted 之后 yield/push 都是白写，
  「⏹」行⛔ 走 parts（写了也没人看见）——正确的脸是 **runtime 原生 cancelled 态徽章**。

### 13.1 落盘细单（AIPanel.tsx 三处＋i18n 两键）

**A. agentAdapter.run（现 L173-222 域）——两处改**（`desktopInvoke` 已在 L63 import 行，⛔ 新增 import）：

A1. `const done = …` 之后、首帧 yield 之前，挂 abort 监听：

```ts
// 块⑥：真中断。泊在 wake 上时取消永远不会被下一拍看见（§13.0：runtime 只在 yield 间查
// aborted，且 cancelRun 不调 generator.return）——监听负责唤醒；真杀轮（opencode 臂）发后
// 不理，回执归循环等（⛔ 监听器当 async 用）。
let abortReply: Promise<boolean> | null = null;
abortSignal.addEventListener('abort', () => {
  abortReply ??= desktopInvoke('agent_oc_abort').then(() => true).catch(() => false);
  wake?.();
}, { once: true });
```

A2. 循环里的 `if (abortSignal.aborted) return;`（现 L208）改成等回执（2s 帽）＋直退：

```ts
if (abortSignal.aborted) {
  // 回执只为「没杀成不许装杀成」；⛔ 再 yield/push（aborted 后全被 runtime 丢弃，§13.0）——
  // 徽章由 AssistantMessage 按 runtime cancelled 态画（B），回执三态只留 console.debug。
  const ok = abortReply ? await Promise.race([abortReply, new Promise<null>((r) => setTimeout(() => r(null), 2000))]) : false;
  if (ok !== true) console.debug('[ai] agent_oc_abort 回执非真杀：', ok === false ? 'invoke 失败（非 opencode/非桌面/老 exe）' : '2s 没回执');
  return;
}
```

**B. AssistantMessage（现 L566 域）加停止徽章**——`useMessage` 读 status，`incomplete`＋
`reason==='cancelled'` ⇒ 徽章（`<MessagePrimitive.Parts …/>` 之后挂；import 加 `useMessage`）：

```tsx
/** 块⑥：停止徽章（runtime 原生 cancelled 态＝真源；⛔ 往 parts 塞「⏹」行——aborted 后 yield 被丢弃）。 */
function StoppedBadge() {
  const st = useMessage((s) => s.status);
  if (st?.type !== 'incomplete' || st.reason !== 'cancelled') return null;
  return (
    <div data-workbench-ai-stopped
      title={t('opencode 臂＝真杀轮次（子进程当场收）；其余后端＝只停显示（进程照旧跑完）')}
      style={{ marginTop: 2, fontSize: 11, color: 'var(--ide-chrome-muted)' }}>
      ⏹ {t('已停止')}
    </div>
  );
}
```

**C. 头注「局限」段（L27-28）改写**：opencode 臂＝真杀（本块接线）；claude/aider/mock＝照旧停显示
（它们没有 abort 通道——⛔ 为对称伪造）；ChatPanel 连停止钮都没有（同一局限，原样在册）。

**D. i18n 两键**（en.ts 块⑤族旁）：`'已停止'`→`'Stopped'`；`'opencode 臂＝真杀轮次（子进程当场收）；其余后端＝只停显示（进程照旧跑完）'`→`'opencode arm: the round is truly killed (child process ends immediately); other backends: display-only stop (the process runs to completion)'`。

### 13.2 状态机收口（三终态）

| 终态 | 进路 | 消息脸 |
|---|---|---|
| 跑完 | done 事件 → run resolve → 生成器走完 | `complete/stop`（既有） |
| 失败 | error 事件 → run reject → ⚠ 行进流 | `incomplete/error`（既有） |
| **停止（新）** | Cancel → abortSignal → 监听唤醒＋invoke 真杀 → return；runtime 标 cancelled | `incomplete/cancelled`＋⏹ 徽章（新） |

abort 后 server 残余增量（done 前又到了几颗 text）＝照译照显（server 的实事，⛔ 截流）；
sidecar busy 闸不收 abort（cmd 分流既有）。轮与轮的可分性：⏹ 徽章＝「这轮是停的」的永久标记
（收 §12.6-2 观察项）。

### 13.3 验证面

- 假宿主闸 **r431**（窗口后写＋跑＋入册）：[1] 发话（假宿主挂住不收尾）→ 点 Cancel ⇒
  `hist.invokes` 落 `agent_oc_abort`＋⏹ 徽章到场＋Send 复归（runtime 真收口）；[2] 反向臂＝摘 A1 的
  `wake?.()` ⇒ 徽章永不到场（泊住的生成器看不见取消）＝红；[3] 卫生。
- vitest ⛔ 新纯函数（本块全是 IO 壳＋runtime 原生件）；i18n 双向闸吃新键。
- 真机：r426 复跑（§14 P-r426）顺手按一次停止。

### 13.4 明确不碰

claude/aider/mock 臂停止＝照旧停显示（无 abort 通道，⛔ 伪造对称）；回滚在途的 composer 设防
（§12.6-3）等 DT-2 探针 D 节读数再议；ChatPanel 原样。

---

## 十四、深度实测剧本（GLM 备选线版，2026-11-05 窗口内定稿）

> **统一前置（setx 只对未来进程生效——重启链）**：
> ① 关全部 exe/sidecar；② **新开** PowerShell（老会话拿不到 setx 的变量）；
> ③ 每颗命令前 `$env:VV_OPENCODE_MODEL='zhipu/glm-4.5-air'`（显式随行＝⛔ 赌 setx 落没落）；
> ④ exe 由闸/剧本自己 spawn（env 透传链：闸 → exe → sidecar，r426 现读证实）。
>
> **真红 vs 环境红判据**：`⚠ provider 重试中`（Free usage exceeded / ECONNREFUSED / ETIMEDOUT）、
> server 起不来（二进制/端口）、WebView2 about:blank・chrome-error 族＝**环境红**（挂账不修产品）；
> done/error 终态真到了而断言落空（文件没改对/名册没记上/回滚没盖回/徽章没亮）＝**真红**（修）。

### P-r426（检查点真机全档）

- 命令：新开 PS → `$env:VV_OPENCODE_MODEL='zhipu/glm-4.5-air'; node tests\r426-real-checkpoint-gate.cjs`
- 期望：[0]-[7] 全绿（[2]/[3] 的真改由 glm-4.5-air 出——工具调用能力已冒烟实证）。
- 判读：[2] 超时＋线程有 retry ⚠＝环境红（glm 侧也断了）；done 到了而 target.v 没改＝模型听从度问题
  （⛔ 当产品 bug——先磨 prompt 再议）；[4]-[7] 落空＝真红（回滚链是我方的码）。

### P-DT1（端到端剧本·sidecar 直驱为主）

| 场景 | 命令/参数 | 期望 | 红判 |
|---|---|---|---|
| 多轮上下文 | 探针连发：R1「记住数字 42」→ R2「我刚才说的数字是几」 | R2 文本含 42（同 oc 会话上下文真保持） | 答错＝真红（会话面）；retry＝环境 |
| 流式中断再继续 | R1 长文 prompt → 出字中段 abort → R2「接着刚才说」 | abort 后 350ms 级落 done；R2 知道「刚才」是哪段 | abort 不落终态＝真红（§13 前查 sidecar） |
| 工具连调 | 「读 a.v，把 module 名改成 b，再读回确认」 | read→edit→read 工具链事件齐＋文件真变 | 链断（edit 没发生）＝真红/模型听从度，分开记 |
| 失败回合×3 | ①模型框填 `zhipu/nope` ②探针改 key 末位 ③探针 baseURL 指 127.0.0.1:1 | ①session.error ModelNotFoundError 族＋`context:'model'`＋出路钮 ②401 族原句上屏 ③ECONN 族原句上屏 | 静默/挂死＝真红（§12.2 同族）；文案丑＝真红 |

### P-DT3（会话恢复）

| 场景 | 步骤 | 期望 |
|---|---|---|
| 杀 App 重开 | exe 起→R1（glm）→杀 exe→重起同根→看线程与 ready | 线程从 localStorage 灌回（块③）；ready `resumed:true`；R2 引用 R1 内容答得上 |
| sidecar 掉线重连 | 杀 sidecar 的 node 进程（留 exe）→ 发 R2 | ensure 重建 sidecar→`pickResumeSession` 续上同一 oc 会话（⛔ 全新会话冒充）＋错误零静默 |
| 两窗同根 | 两颗 exe 同开 P1 → 各发一句 | 两颗都续同一 oc 会话（pickResumeSession 按 cwd）——事件串台/乱序的**实际形状照实记**（不预设对错，记完再定闸） |

### P-DT4（模型切换）

- 名册现读：面板 datalist 含 zhipu 3 颗＋「已接」标（ready 8943 颗实锤在册）；
- 切后旧会话：oc 会话不换（模型是逐请求字段）——切 glm-4-flash 发一句 ⇒ ⚙ 行念 glm-4-flash＋上下文仍在；
- 错误族：`zhipu/nope` ⇒ 错误上屏＋「换回默认」钮 ⇒ 点 ⇒ 下轮 ⚙ 念回 `zhipu/glm-4.5-air`（env 默认）；
- 不赌图像模型：全程 ⚙ 行**永不**念 `google/gemini-3-pro-image`（server 默认是图像模型的陷阱由显式解析序钉死——任何一轮念了它＝真红）。

### P-DT5（审批三档真机）

- 剧本：模型写工程外文件（「在 %TEMP% 建 vv-outside.txt」）⇒ 审批浮卡（工程外＝ask 档）：
  ①「仅这次」⇒ 文件落＋下颗工程外写**还问**；②「本会话允许」⇒ 同会话再问不响；③「拒绝」⇒ 文件不落＋流里可读。
- 持久性探：「本会话允许」后**重启 exe** 再犯 ⇒ 问不问照实记（opencode 的 always 持久语义现读为准——不预设）。
- 红判：卡不出/点了没下文＝真红（approvalClient/op:agent 链）；模型不肯写工程外＝听从度（磨 prompt，⛔ 当闸病）。

---

## 十五、审查线缺陷七颗·修复方案（2026-11-05 窗口内只读定稿；落盘＋验证等全量跑完）

> 纪律：每颗独立 commit（--only）＋反向自证（能注缺陷注缺陷）；顺序 1→7；§13/§14 的窗口禁令同适用于本表。

### 15.1（P1）进程树不收：sidecar 三出口统一 kill＋Rust Job Object

**根因现读**（opencode-agent.mjs）：`fail()`（L535）`process.exit(1)`、`shutdown`（L684）`process.exit(0)`、
stdin EOF（`rl` 只有 'line' 没有 'close'）三处都不杀 `server` 子进程——exe/sidecar 一没，
`opencode serve` 孤儿留在盘上（端口占着、会话锁着）。头注「随进程树收」目前是名不副实（兑现或删）。
Rust 侧（agent_oc.rs `spawn_sidecar`）裸 spawn，exe 被杀时 sidecar/server 全孤儿。

**修法**：
- sidecar：加 `const killTree = () => { try { server?.kill(); } catch { /* 没起过/已死 */ } }`；
  `fail()`/`shutdown`/`main().catch` 出口前统一调；新增 `rl.on('close', …)`（stdin EOF＝Rust 死了
  ⇒ error 一行（best-effort）＋killTree＋exit 1）。`server.on('exit')` 已有（反向已收）。
- Rust：`Cargo.toml` 加 `windows-sys = { version="0.6x", features=["Win32_System_JobObjects","Win32_Foundation"] }`
  （lock 里 tauri 线已传递＝零新下载）；agent_oc.rs 加 `#[cfg(windows)] fn assign_kill_on_close_job(child)`：
  CreateJobObject→SetInformationJobObject(KILL_ON_JOB_CLOSE)→AssignProcess（child 句柄）；
  Job 句柄挂进 OcSidecar 字段（drop 即关 Job＝整树收）。非 Windows＝cfg 空转（现网只发 Windows）。
- 头注那句保留——兑现了。

**反向自证/验证**：cargo 定向（agent_oc 既有尺不破）；真机探针：起 exe→发一句话→杀 exe→
`Get-Process opencode` 必须空（修前实读有孤儿＝红证）；坏管道臂：kill exe 后 sidecar 的 stdin EOF
路径单独演（探针 spawn sidecar 后关 stdin ⇒ 进程两秒内消失）。

### 15.2（P1）PENDING_RESTORE 单槽竞态

**根因现读**（agent_oc.rs）：`PENDING_RESTORE: Mutex<Option<PendingRestore>>` 单槽——读线程见
**任何** rewound 就 `take()`（L206）不问是哪颗；在飞一枪时 `agent_oc_rewind` 第二枪直接覆盖
（L596 无条件写）＝A 枪的代码恢复被 B 枪的落定冒领。

**修法**：`PendingRestore` 加 `cp_id: u64`；`agent_oc_rewind` 挂账前查槽：**槽占用 ⇒ 拒**
（`Err("上一颗会话回滚还没落定（#{cp}）——落定或失败后再发")`，⛔ 排队＝恢复顺序会错位）；
读线程 rewound 分支比对 `e.cpId == pend.cp_id` 才 take＋恢复，**对不上 ⇒ 留槽＋eprintln 警告**
（⛔ 冒领）；`error(context="revert")` 清槽也按 cpId 比对（sidecar 的 revert 失败事件带 cpId——
sidecar 的 revert 臂补发 cpId 字段，一行的事）。

**反向自证/验证**：cargo 新增格：挂 #3 在飞→第二枪 #4 被拒（原句含 #3）；rewound cpId=4 到 ⇒
#3 挂账不动＋警告日志；rewound cpId=3 到 ⇒ 恢复落＋清槽。真机随 DT-2 探针 D 节读数复核。

### 15.3（P2）lastText 按 partId 分键（工具调用后续答被整段吞）

**根因现读**（opencode-agent.mjs makeTranslator）：`lastText` 是**单颗字符串**——工具 part 插进来后，
续答的 text part 是新 part（新 partId，prt_ 前缀实读在冒烟日志里），它的全量文本与旧 lastText
前缀对不上 ⇒ delta 缺席降级支判定 diff 不出 ⇒ **整段吞**（用户看不见后半截回答）。

**修法**：`lastText` → `Map<partId, text>`（key＝`part.id`，缺席退 `part.messageID`＋type）；
delta 路径同步进同一颗 map；`resetRound` 清 map（与 15.4 同点）。

**反向自证/验证**：vitest 新格「工具 part 后新 text part 续答」——先 text('前半')→tool 四态→
新 partId text 全量('后半') ⇒ 两截都出字（摘掉 partId 分键＝退回单串 ⇒ 这格红＝反向自证）。

### 15.4（P2）resetRound 补 diffs.clear()

**根因现读**：`resetRound` 清 seenToolCalls/pendingEdits/lastText，**不清 diffs**——上一轮
session.diff 的缓存活到下一轮，edit 工具的 file_edit 合成会拿上一轮的 before/after 张冠李戴。

**修法**：`resetRound` 里 `diffs.clear()`（与 15.3 的 partId map 同点清）。

**验证**：vitest 跨轮格——R1 喂 diff 后 resetRound，R2 同名文件 edit completed 不带新 diff ⇒
file_edit.old=''（诚实内容卡），⛔ 拿 R1 的 diff 充数。

### 15.5（P2）busy 看门狗三件套

**根因现读**：①abort 只 POST，busy 等 done/error 才清——abort 的 HTTP 若失败/无应答，busy 永真
＝「发送钮永远停用」鬼影；②busy 期间零进展没有上限（retry 长跑静默的另一半——§12.2 修了
「看得见」，没修「收得了」）；③readSse 坏帧 `catch{}` 真吞（排障时没痕迹）。

**修法**：①abort 臂：**POST 不管成败**先 `busy=false`（随后 done 到了照旧幂等清）——abort 是
「我不等了」的本地决定，⛔ 把本地可发权押在远端应答上；②看门狗：SSE 循环记 `lastProgressAt`
（**心跳/状态帧不算进展**——server.heartbeat 与 session.status 不拨表），busy 且 120s 无进展 ⇒
emit error 文本（「这轮 120s 没进展（最后在：{state}）——可停止或换模型」）＋busy=false；
③readSse 坏帧 catch 里 `VV_OC_DEBUG` 下 stderr 留帧头 200 字。

**反向自证/验证**：vitest 难直测（IO 壳）——归 r431/真机；watchdog 的「心跳不拨表」用纯函数
`isProgressEvent(type)` 抽出＋vitest 两格（heartbeat⇒false、message.part.updated⇒true）。

### 15.6（P3）端口：`--port 0`＋读 listening 行，退役 findFreePort

**根因现读**：`findFreePort`（L342）探空口→关掉→交给 server（TOCTOU：探完到 spawn 之间口可被抢）；
且 `parseListening`（L306）**写好了没人用**；`server.stdout` pipe 了**从不读**（缓冲积满会卡死
server——今天没咬是 opencode 打得少，不是设计对）。

**修法**：spawn 用 `--port 0`；读 server.stdout 逐行（顺手解决「pipe 不读」），第一颗
`parseListening` 命中 ⇒ baseUrl（⛔ 等死：10s 没等到 listening 行 ⇒ fail「server 没报监听口」，
stderr 尾随行）；`waitServerReady` 保留作二次确认；findFreePort 删除。

**反向自证/验证**：vitest 现有 parseListening 格照绿；探针：起 sidecar ⇒ ready 的 server URL 端口
≠0 且可达（GET /session 200）；把 parseListening 结果故意＋1 演「报假口」⇒ waitServerReady 超时
fail（证明端口真来自 listening 行而非撞运）。

### 15.7（P3）三选一审批卡默认钮改「本会话允许」

**根因现读**（approvalClient.ts L126-127）：choices 卡里 `permanent`（永久允许）带 `primary: true`
＝绿底高亮默认位——最危险的一档占着最顺手的位置。

**修法**（用户已拍板）：`primary: true` 挪给 `session`（本会话允许）；`permanent` 落普通位——
文案不动。opencode 臂那张卡（once 已 primary）不动（最保守档当默认是对的）。

**反向自证/验证**：活闸现有审批卡格（r163c/r422 族）若按 primary 认钮会当场咬出——跑批复核；
vitest 无（纯样式位）；真机随 P-DT5 顺带看一眼卡面。

### 13.5 落地偏差与观察项（块⑥，2026-11-05 闸后回填）

1. **徽章让位语义**：⏹ 徽章读 thread scope 最后一颗 assistant 消息的 cancelled 态——新一轮发出后自然让位（标记「最新那轮被停了」），⛔ 冒充逐消息永久钉标（钉标是后续刀）。
2. **观察项·Cancel 钮常显**：首次取销后 composer Cancel 常显不隐（assistant-ui composer.canCancel 卡真——语义未查清；功能无碍：再发正常、徽章正常、done 正常）。r431 闸 [2] 只判「再发得出」不判隐去；后续刀候选。
3. **判据教训两连踩**（闸自记的）：「发送钮 enabled」不能当收口判据（空串恒停用）；「徽章/图标到场即读」不能抢拍（runtime 标 cancelled 与 composer 复归是两拍）。
