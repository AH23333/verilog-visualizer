# Agent 产品对标与差距分析（2026-11-04）

> **用途**：排实现顺序的输入。每条结论要么有出处（代码行号 / 公开文档链接），要么标「未验证 / 未公开」。
> **取证方式**：产品侧＝公开文档与 npm 注册表现读（截至 2026-11-04）；本项目侧＝代码静态现读（同日 HEAD `9366adb`）。未真机、未跑构建。
> **竞品口径**：opencode＝开源 CLI/TUI（sst/opencode）；Qoder＝阿里 IDE+插件+CLI；Trae＝字节 IDE；WorkBuddy＝腾讯 CodeBuddy 家族（CodeBuddy IDE / CodeBuddy Code CLI / WorkBuddy 办公 / Managed Agents，编码 agent 维度以 CodeBuddy Code CLI 为可比对象）[来源](https://www.workbuddy.cn/docs/enterprise/)。

---

## 〇、结论页

### 差距最大的 5 件（都是用户第一眼/第一天就会撞上的）

1. **对话流里看不见工具调用与结果**——四家全部内联渲染工具卡+结果；本项目 MCP 工具走独立管道、不进 AgentEvent 流，且真后端（claude stream-json / aider 裸文本）与前端六型协议**没有翻译层**，真后端下聊天窗大概率只剩姿态行（静态推断，未实测）。证据：[`agent.rs:505-513`](../../src-tauri/src/agent.rs) 原样转发、[`AIPanel.tsx:91-145`](../src/app/AIPanel.tsx) 只认六型、unknown 静默落过。
2. **会话基建全缺**：无持久化（刷新即丢）、无多轮（每轮只发最后一句、claude `-p` 无 `--resume`）、无记忆、无 @文件/选区引用、无上下文压缩、无 token/成本显示。证据：[`AIPanel.tsx:148-155`](../src/app/AIPanel.tsx) `lastUserText`、[`agent.rs:411-418`](../../src-tauri/src/agent.rs)。四家全有（Qoder 记忆+索引、Trae @引用+记忆、opencode `--continue/--fork`+自动 compaction、CodeBuddy 跨会话 checkpoint）。
3. **变更可视化与回滚**：四家都有 diff 视图（Trae DiffView / Qoder Checkpoints / CodeBuddy `/rewind` / opencode 走 git）。本项目只有 file_edit 卡内联 diff（需事件带 `old`，真后端给不了）、写前快照网只罩 `fs.writeTextFile`、删除快照无恢复入口、sys.exec 全在网外。证据：[`AIPanel.tsx:391-423`](../src/app/AIPanel.tsx)、[`snapshots.rs:48-69`](../../src-tauri/src/snapshots.rs)、[`en.ts:937-939`](../src/i18n/en.ts)（界面自述"没有恢复入口"）。
4. **审批粒度与授权记忆**：opencode 是标杆——按工具/按命令前缀/按路径模式、`external_directory` 默认 ask、审批 UI 三档（once/always-本会话/reject）、doom_loop 反循环。本项目只有每枪一次点头，无粒度记忆；`.vv/api.grants.json` 只能手编。证据：[`approvalClient.ts`](../src/lib/host/approvalClient.ts) 全卡两钮、[opencode permissions](https://opencode.ai/docs/permissions/)。
5. **计划模式 / 任务清单 / 子 agent 三件套**：四家全有（Trae SOLO plan→confirm→execute + `/plan` `/spec`；Qoder Quest+to-dos+subagent；opencode Plan agent+todowrite+General/Explore 子代理；CodeBuddy sub-agents+Agent Home）。本项目全无。

### 最该先做的 3 件

1. **真后端事件翻译 + 工具调用内联可见**（不补这个，其余都是在盲板上雕花）。首选换轮子而非手搓翻译：见轮子①。
2. **checkpoint / rewind**（每条用户消息＝一个检查点，文件可回滚、会话可回溯）。语义照抄 CodeBuddy/Qoder 已公开的形态；落地复用现有 `.vv/snapshots` 网 + git。
3. **会话持久化 + 多轮上下文 + @文件引用**（assistant-ui 已在用，持久化补存储层；多轮要后端会话续接）。

### 推荐轮子清单（详见第三块）

| 缺项 | 首选轮子 | 备选 |
|---|---|---|
| Agent 运行时（真事件流/多轮/工具回路/权限） | **`@opencode-ai/sdk@1.19.4`（MIT）**——opencode 作后端整体复用 | `@anthropic-ai/claude-agent-sdk`（Anthropic 商业条款，非宽松开源） |
| 聊天 UI / 流式渲染 | `@assistant-ui/react@0.15.32`（MIT，**已在用，继续**） | Vercel AI SDK `ai@7.0.153`（Apache-2.0）接管状态机时可搭配 |
| diff 预览 | `monaco-editor` DiffEditor（MIT）复用既有编辑器栈 | `react-diff-view`（MIT，偏老）/ `diff`（jsdiff，**已在用**） |
| checkpoint/回滚 | 现有 `.vv/snapshots` 网 + **git 自动 checkpoint**（每轮前 `git add -A && git commit` 到影子分支） | Qoder SDK 的 `enableFileCheckpointing` 语义可作设计参照 |
| 搜索/检索 | **ripgrep**（MIT/Unlicense；opencode 的 grep/glob 内核也是它） | tree-sitter（MIT，符号级；embedding 建议暂缓） |
| 斜杠命令/任务清单 | **无统治级轮子**（四家都自研）；小件可手搓，匹配用 `fuse.js`（Apache-2.0） | — |

### 必须用户再拍板的一次冲突

新目标「工程外可访问但**默认不允许**」与 [`MCP_CONNECT.md §七`](./MCP_CONNECT.md)（2026-11-04 拍板：**默认放行** `allowOutsideProject` 缺省 `true`）**正面冲突**。按新目标应把缺省翻转为 `false`（默认围栏、显式开启）。§七 注明"别再提同类缺陷单"——本项不是缺陷单，是默认值策略变更，落地前需用户确认翻转。

---

## 一、对标矩阵

图例：✅ 已有且完整 ｜ ⚠️ 有但残缺 ｜ ❌ 没有 ｜ 🔜 已官宣在途 ｜ **未公开**＝公开渠道查不到 ｜ **未验证**＝有二手说法未见一手证据。
时效：各产品行均为**截至 2026-11-04 公开信息**；半年以上的结论需复核。

### 1. opencode（sst/opencode，MIT，开源可源码核实）

来源：[tools](https://opencode.ai/docs/tools/)（2026-10-29 更新）、[agents](https://opencode.ai/docs/agents/)、[permissions](https://opencode.ai/docs/permissions/)、[server](https://opencode.ai/docs/server/)、[cli](https://opencode.ai/docs/cli/)、[opencode.asia](https://www.opencode.asia/)。

| 维度 | 状态 | 事实 |
|---|---|---|
| 流式/多轮持久化 | ✅ | 会话持久化，`--continue/--session/--fork` 恢复与分叉；server 模式 OpenAPI 3.1 + `@opencode-ai/sdk` |
| @文件与选区/图片 | ⚠️ | `@` 用于 @子代理；文件引用与图片输入在已读文档页未直接确认——**未验证** |
| 上下文压缩/token 显示 | ✅/未验证 | 内建隐藏 compaction agent 自动压缩上下文（agents 页明确）；token/成本显示**未验证** |
| 工具面 | ✅ | 内建 bash/edit/write/read(行区间)/grep/glob/lsp(实验)/apply_patch/skill/todowrite/webfetch/websearch/question；自定义工具；MCP servers；grep/glob 内核＝ripgrep |
| git/子 agent/后台任务 | ✅/✅/未公开 | bash 覆盖 git；子代理 General（全能）/Explore（只读）＋自定义 markdown/JSON agent；后台任务**未公开** |
| 审批与安全 | ✅（标杆） | 按工具 allow/ask/deny＋模式对象（`"bash":{"git *":"allow","rm *":"deny"}`）＋**`external_directory`（工程外路径，默认 ask）**＋`.env` 读默认 ask＋**doom_loop**（同参重复 3 枪触发）＋审批 UI once/always(本会话)/reject＋按 agent 覆盖 |
| diff 预览/checkpoint | ⚠️ | edit/write/apply_patch 走精确替换；checkpoint/rewind 在已读页未见——**未验证**（社区惯例＝git） |
| 规则文件/索引/符号级 | ✅/✅/⚠️ | AGENTS.md 惯例 + 自定义 agent markdown；LSP 工具（实验）给 goToDefinition/findReferences 等符号级 |
| 斜杠命令/计划模式/任务清单/模型切换 | ✅ | Plan 主 agent（默认禁写、只许写 plan 文件）＋todowrite＋按 agent 配模型（`anthropic/claude-sonnet-5-5` 形）＋75+ provider |
| 生态 | ✅ | skills（SKILL.md）＋custom tools＋MCP＋hooks（tool.execute.before/after）；形态：TUI/桌面 app/IDE 扩展/Web UI |

### 2. Qoder（阿里，闭源，以官方文档为准）

来源：[Agentic Chat](https://docs.qoder.com/plugins/ai-chat)、[IDE Release Notes](https://docs.qoder.com/release-notes/desktop)、[CLI /rewind](https://docs.qoder.com/cli/undo-restore)、[CLI SDK checkpoint](https://docs.qoder.com/cli/sdk/checkpoint)、[settings-reference](https://docs.qoder.com/cli/settings-reference)、[Alibaba Cloud 产品页](https://www.alibabacloud.com/en/marketplace/qoder)。

| 维度 | 状态 | 事实 |
|---|---|---|
| 流式/持久化/恢复 | ✅ | 会话历史+独立 Agent 会话窗口+多 workspace 并行；Quest 模式消息可二次编辑 |
| @引用/图片 | ✅/未公开 | `@` 加上下文、`Ctrl Alt I` 选区入聊（官方快捷键表）；图片**未公开** |
| 上下文压缩/token | ✅/未公开 | 实时 codebase indexing＋持久记忆（Memory）；token 显示**未公开** |
| 工具面 | ✅ | 内建文件读写/终端/搜索（Tools 页）；MCP（含 `mcp.allowed/excluded` 白黑名单）；web search；子 agent（release notes 提及 Subagent 优化、`create-agent` skill） |
| 审批与安全 | ⚠️ | Checkpoints＋History（**每动作审计轨迹：跑了什么命令、改了什么文件**，官方原文）；按路径授权粒度**未公开**；沙箱**未公开** |
| diff/checkpoint/撤销 | ✅ | Checkpoints 自动快照可回滚；CLI `/rewind`＝会话/代码/两者三档回溯；SDK `enableFileCheckpointing`＋`rewindFiles(userMessageId)`；`Ctrl ⏎` 全收 / `Ctrl ⌫` 全拒 |
| 工程理解 | ✅ | Repo Wiki（工程结构持续同步）＋索引＋Rules（项目规则）＋Memory |
| 交互形态 | ✅ | Ask/Agent 双模、Quest 自主多文件任务、to-dos 结构化清单、快捷键表完整 |
| 生态 | ✅ | skills（`/create-skill`、`/create-agent`）＋MCP＋JetBrains 插件＋CLI＋SDK |

### 3. Trae（字节，闭源，以官方文档为准）

来源：[SOLO mode](https://docs.trae.ai/ide/solo-mode?_lang=en)、[MCP overview](https://docs.trae.ai/ide/model-context-protocol)、[Rules](https://docs.trae.ai/ide/rules)、[AGENTS.md 导入](https://docs.trae.cn/ide_rules)、[@ symbols](https://docs.trae.ai/ide/number-sign)、[TRAE CN changelog](https://docs.trae.com.cn/ide/changelog?_lang=zh)。

| 维度 | 状态 | 事实 |
|---|---|---|
| 流式/持久化 | ✅/未公开 | 任务管理面板多任务并行、会话自动折叠汇总；持久化恢复粒度**未公开** |
| @引用/图片 | ✅ | `@` 符号上下文（含 @Doc 文档集矢量化）；语音输入、本地文件上传（SOLO）；图片属"上传文件"范畴，精确格式**未公开** |
| 上下文压缩/token | ✅/未公开 | 会话自动折叠＋Memory；token 显示**未公开** |
| 工具面 | ✅ | 编辑器/文档/浏览器工具面板；MCP（stdio/SSE/Streamable HTTP 三传输）；Figma→code；Supabase/Vercel/Stripe 集成；子 agent/后台任务**未公开** |
| 审批与安全 | ⚠️ | SOLO 内建 Agent＝**先出计划、人确认后逐步执行**（官方原文）；按路径授权/沙箱/审计**未公开** |
| diff/回滚 | ✅/⚠️ | **DiffView**：受影响文件数+改动行数+逐文件 diff（官方）；checkpoint/rewind**未验证** |
| 工程理解 | ✅ | user rules＋project rules；AGENTS.md/CLAUDE.md 导入开关；Memory；@Doc 索引 |
| 交互形态 | ✅ | SOLO/IDE 双模；Spec 模式（v3.3.31）；`/plan`、`/spec` 内建指令；自定义模型可接入内建 Agent |
| 生态 | ⚠️ | MCP＋自定义模型；plugins/hooks 体系**未公开** |

### 4. WorkBuddy / CodeBuddy（腾讯，闭源，CLI 文档公开）

来源：[产品概述](https://www.workbuddy.cn/docs/enterprise/)、[CLI interactive-mode](https://www.workbuddy.ai/docs/cli/interactive-mode)、[checkpointing](https://www.codebuddy.ai/docs/cli/checkpointing)（2026-09-17 更新）、[best-practices](https://www.workbuddy.ai/docs/cli/best-practices)、[cli-reference](https://www.workbuddy.ai/docs/cli/cli-reference)、[sub-agents](https://www.workbuddy.ai/docs/cli/sub-agents)、[斜杠命令](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Task-Bar)、[v2.154.0 release](https://www.workbuddy.ai/docs/cli/release-notes/v2.154.0)。

| 维度 | 状态 | 事实 |
|---|---|---|
| 流式/持久化/恢复 | ✅ | checkpoint 跨会话持久（30 天清理，可配）；Web UI「Rewind to here」 |
| @引用/图片 | 未公开 | — |
| 上下文压缩/token | ⚠️ | 子代理＝独立上下文窗口（官方定位即上下文管理）；token 显示**未公开** |
| 工具面 | ✅ | 文件编辑族＋bash；**子代理**（Explore 只读快代理＋自定义 system prompt/工具集）；Agent Home 自主组队（v2.154.0：自建同事/频道/任务黑板） |
| 审批与安全 | ✅ | Normal / Auto-Accept Edits 双模（Shift+Tab 循环）；`--dangerously-skip-permissions` 明示危险旗标；**Sandbox Mode（Beta）**（cli-reference 在册）；按路径授权粒度**未公开** |
| diff/checkpoint/撤销 | ✅ | **Checkpointing（Beta）**：每条用户消息＝一个检查点；`/rewind` 或 Esc×2；恢复三档＝仅会话/仅代码/两者；**官方诚实标注局限：bash 命令改的文件不追踪、外部改动不追踪、不替代 git** |
| 工程理解 | ⚠️ | 子代理自定义 prompt；规则文件/索引**未公开** |
| 交互形态 | ✅ | 斜杠命令（项目级 `.codebuddy/commands/`，嵌套目录、参数提示、会话创建即补全）；`/rewind`；交互模式切换 |
| 生态 | ✅ | Plugin Marketplaces（cli 文档目录在册）＋MCP（CodeBuddy 支持 MCP，见 sub-agents 页链路） |

### 横向一句话

审批/授权的**公开标杆是 opencode**（粒度+external_directory+doom_loop 全文档化）；回滚的**公开标杆是 CodeBuddy 与 Qoder**（checkpoint+rewind 语义完整且局限写明）；工程理解的**标杆是 Qoder**（Repo Wiki+Memory+Rules）；交互形态的**标杆是 Trae SOLO**（plan→confirm→execute+DiffView+任务面板）。

---

## 二、差距清单（按"用户能感知的效果"排序；现状基准＝上一轮十维矩阵）

| # | 差距 | 现状（证据） | 目标效果（用户点一下看到什么） | 优先级 |
|---|---|---|---|---|
| G1 | 工具调用与结果不进聊天流；真后端事件无翻译 | 半有。[`agent.rs:505-513`](../../src-tauri/src/agent.rs) 原样转发、`AIPanel.tsx:91-145` 六型白名单、MCP 桥独立管道 | 每条工具调用一张卡：图标+目标+状态+结果内联展开；claude/aider 选上就有真内容流出 | **P0**（不做就永远像个玩具） |
| G2 | 会话不持久、模型无记忆 | 没有。`AIPanel.tsx:148-155` 只发末句、`useLocalRuntime` 内存态、`agent.rs:411-418` 无 `--resume` | 重开窗口会话还在；说"接着改"它真的记得 | **P0** |
| G3 | 无 checkpoint/rewind | 半有。快照网只罩 `fs.writeTextFile`（`snapshots.rs:48-69`）；「上一版」只覆盖 .v/.djs 两页；删除无恢复入口（`en.ts:937-939` 自述）；sys.exec 在网外 | 每条用户消息一个检查点；`/rewind` 或按钮回滚"代码/会话/两者"；删除也能退 | **P0** |
| G4 | 审批无粒度记忆 | 半有。每枪一次点头（`approvalClient.ts` 全卡仅允许/拒绝两钮）；grants 档手编 | 审批卡三钮：仅这次/本会话不再问/永久（写 grants）；按路径与命令前缀放行 | **P0** |
| G5 | 无 @文件/选区/工程树上下文 | 没有。`lastUserText` 只取文本 | 输入框敲 @ 弹出文件补全，选中即附带；选区一键入聊 | **P1** |
| G6 | 无计划模式+任务清单 | 没有 | `/plan` 先出计划等人点头再动手；复杂任务自动拆 to-do 清单逐条打勾 | **P1** |
| G7 | 无操作记录查看器 | 半有。账在 `.vv/audit/*.jsonl` 但只记形状不记值（`audit.rs:73`）；无 UI；statusDock 仅 DEV（`statusDock.ts:68`） | 面板里开"历史"页：每枪工具/目标/结论/耗时，可点 traceId 看细节 | **P1** |
| G8 | 工程外读写默认姿态 | 半有。扩展壳默认放行（`argUriScoped`+`outsideMark`，`allowOutsideProject` 缺省 `true`＝§七拍板）；桌面壳仍围栏（`api_rel`）；sys.exec 有双闸 | 默认不允许、设置里显式开启；开启后每枪通知+账上可 grep；灾难黑名单照拦（对齐 §七，仅翻转默认） | **P1**（先等默认值拍板） |
| G9 | 无模型/端点/密钥配置 UI | 半有。后端下拉有；`configure(id,{})` 恒空（`AIPanel.tsx:253`）；密钥靠 CLI 自登录/环境变量 | 设置页可填 model/endpoint/key；密钥只存系统钥匙串或环境变量，永不入盘 | **P1** |
| G10 | 无 diff 预览审批（写前看改动） | 没有。审批卡只有目标+字节数（`approvalFacts.ts:39-61`）；diff 只在事后卡（还需 `old`） | 审批卡内嵌 diff：写前就看到会改成什么样，逐块接受/拒绝 | **P1** |
| G11 | 无斜杠命令 | 没有 | `/` 弹命令补全（/plan /spec /rewind…），项目级自定义命令目录 | **P2** |
| G12 | 无子 agent/后台任务 | 没有 | 长任务转后台、完成时通知；只读 Explore 子代理查代码 | **P2** |
| G13 | 无图片/附件输入 | 没有 | 截图/设计稿拖进输入框（Figma→code 属远景） | **P2** |
| G14 | 无 token/成本显示 | 没有 | 状态行显示本轮 token/累计成本 | **P2** |
| G15 | 无规则文件注入（AGENTS.md） | 没有（prompt＝裸用户文本） | 工程根 AGENTS.md 自动进系统提示；设置页可开关 | **P1**（便宜且立竿见影） |
| G16 | 无符号级工程理解 | 半有。MCP 有 `res.searchProject`（N2 已入）；无 LSP/索引 | 符号跳转/引用查找进工具面；索引检索暂缓 | **P2** |
| G17 | 崩溃恢复/断线重连 | 没有。停止钮只断显示（`AIPanel.tsx:192`）；无重连 | 子进程异常退出后会话可恢复；真停止＝杀子进程 | **P1** |
| G18 | 无反循环护栏 | 没有 | doom_loop 式：同参同工具连打 3 枪自动熔断并告知 | **P2** |

---

## 三、现成轮子推荐（每条 P0/P1 缺项一个首选）

### ① Agent 运行时（覆盖 G1/G2/G6/G12/G17 的大头）——最重要的一个决定

**首选：`@opencode-ai/sdk@1.19.4`（MIT）把 opencode 当后端整体复用**　[npm](https://www.npmjs.com/package/@opencode-ai/sdk) ｜ [server 架构](https://opencode.ai/docs/server/)
- **是什么**：opencode server 模式起进程，OpenAPI 3.1 端点，官方 TS SDK 类型安全客户端。spawn 子进程 + HTTP/SSE 通信，与 Tauri 壳天然兼容（替代现有 `agent.rs` 的 claude/aider spawn 臂）。
- **覆盖到什么程度**：多轮会话持久化+恢复（`--continue/--fork`）、真流式事件（自家协议，不再是 claude stream-json 盲转）、工具回路+最大步数、按工具/路径/命令前缀权限（含 `external_directory` 工程外闸）、plan/build 双 agent、todowrite、子代理、自动 compaction、75+ 模型 provider、MCP client（**可继续挂本项目的 mcp-server.cjs 作差异化工具面**）。
- **还差什么必须自己接**：①UI 适配层＝opencode SSE 事件 → assistant-ui 消息块（替代现六型翻译，一次性写对）；②本项目 verilog MCP 工具在 opencode 配置里注册；③审批 UX 桥接（opencode 的 ask → 现有 approvalClient 浮卡）；④打包分发（opencode 二进制随 Tauri resource 或按需下载）。
- **集成量级**：**M**。一个适配层 + 打包，零自研协议。
- **风险**：opencode 版本迭代快（changelog 活跃）；桌面 posix 壳现有 MCP 桥缺席问题被整条绕过（opencode 自己管工具）。

**备选 A：`@anthropic-ai/claude-agent-sdk`**　[npm](https://www.npmjs.com/search?q=claude%20agent%20sdk) ｜ [官方文档](https://platform.claude.com/docs/en/agent-sdk/quickstart)
- 覆盖：真 query() 异步迭代流、权限模式（default/acceptEdits/plan/dontAsk/auto-模型分类器/bypassPermissions）、会话续接、MCP 接入。
- **硬约束**：使用受 **Anthropic Commercial Terms of Service** 管辖（官方原文），组件 LICENSE 各异——**不是宽松开源**，商用分发前必须法务过一遍。且锁 claude 单一模型族，与"通用 agent 产品"目标有张力。
- **集成量级**：S-M。**建议只在"保留 claude 作为可选后端之一"时用它**，不做主运行时。

**备选 B：保留 aider**——Apache-2.0（[PyPI](https://pypi.org/project/aider-chat/)），但公开加固指南原话"no sandbox, no permission system, no tool hooks"（[llm-safe-haven/aider.md](http://raw.githubusercontent.com/pleasedodisturb/llm-safe-haven/HEAD/docs/hardening/aider.md)）。与本项目"有闸有账"路线根本冲突，**建议从后端名册退役或仅作演示**。

**不推荐**：Vercel AI SDK `ai@7.0.153`（Apache-2.0，[npm](https://www.npmjs.com/package/ai)）当主运行时——它是优秀的状态机/流式库，但文件/终端/git 工具面、权限、checkpoint 全要自己搭，违背"不手搓"原则。若选 opencode 作后端，AI SDK 无需引入。

### ② 聊天 UI / 流式（G1 的前端半、G5/G11/G14 的落点）

**`@assistant-ui/react@0.15.32`（MIT，已在用，继续）**　[官网](https://www.assistant-ui.com/) ｜ [pricing](https://www.assistant-ui.com/pricing)
- 已有：线程/流式/markdown/工具卡 Fallback。继续吃它的 Composer 附件 API 做 @文件与图片。
- **会话持久化**：官方托管 assistant-cloud 是付费件（Free 档+Pro $50/mo，[pricing](https://www.assistant-ui.com/pricing)）；本项目桌面壳单用户本地场景**不需要它**——自建一个 JSONL/SQLite 存储适配层即可（LocalRuntime 外部存取，量级 S）。
- **还差**：斜杠命令补全（无轮子，小件手搓＋`fuse.js` Apache-2.0 做模糊匹配）、token 显示（读运行时 usage 字段上屏，量级 S）。

### ③ diff 预览与逐块接受（G3/G10 的可视面）

**首选：`monaco-editor` 的 DiffEditor（MIT）**——本项目已是 VS Code 调性，Monaco DiffEditor 是同款交互（内联/并排、逐块回退按钮原生支持）。
- 还差：与审批卡的嵌接（审批弹窗内嵌一个只读 DiffEditor 实例）；逐块接受=把拒绝的 hunk 从待写内容里剔除再落盘（逻辑小件，量级 S-M）。
- **备选**：`react-diff-view`（MIT，最后大版本较老，[npm 搜索页](https://www.npmjs.com/search?q=diff)）或继续用已在仓的 `diff`（jsdiff）自渲染（AIPanel.tsx:391 现状就是这条路的雏形）。**若 Monaco 已在依赖树则零新增依赖最优**——未验证本项目是否已间接打入 monaco（需 `pnpm why monaco-editor` 现读）。

### ④ checkpoint / 回滚（G3）

**首选：git 影子 checkpoint + 现有 `.vv/snapshots` 网双轨**
- **语义照抄公开标杆**：CodeBuddy「每条用户消息＝一个检查点、仅会话/仅代码/两者三档恢复」与 Qoder `/rewind` 同形（[checkpointing](https://www.codebuddy.ai/docs/cli/checkpointing) ｜ [undo-restore](https://docs.qoder.com/cli/undo-restore)）。
- **最省事的轮子**：每轮 agent 动手前 `git add -A && git commit` 到影子分支（或 `git stash create` 存 ref）＝零新代码的全量快照；恢复＝`git checkout <ref> -- .`。sys.exec 也被这条罩住（CodeBuddy 官方都明说 bash 改动不追踪——我们用 git 反而比它强）。
- **还差**：①会话↔checkpoint 映射表（`.vv/` 一颗 JSON）；②`/rewind` 命令与恢复 UI（复用现有 SnapshotDialog 骨架扩成三档）；③现有快照网继续管"非 git"场景（工程不在 git 里时）。
- **集成量级**：M。无新依赖。

### ⑤ 审批粒度记忆（G4）

**语义照抄 [opencode permissions](https://opencode.ai/docs/permissions/)**（文档级公开，许可无关）：
- 模式对象 `{工具: {"*":"ask","git *":"allow","rm *":"deny"}}`＋`external_directory`（默认 ask＝正对新目标"默认不允许"）＋审批 UI 三档 once/always(本会话)/reject。
- **落地在现有骨架上**：grants 档（`.vv/api.grants.json`）扩成模式对象；approvalClient 浮卡加第三钮「本会话不再问」+「永久」；`doom_loop` 反循环一并抄（G18）。
- **集成量级**：S-M。无新依赖，是配置 schema + 一个按钮的事。

### ⑥ 检索/工程理解（G16）

- **ripgrep**（MIT/Unlicense）：opencode 的 grep/glob 内核即它（[tools Internals](https://opencode.ai/docs/tools/#internals)）；本项目桌面已有 `search.rs` 同思路实现，够用——**不引入新件**。
- **tree-sitter**（MIT）：符号级/语法树检索若做就用它，**建议 P2 以后再议**。
- **embedding/语义检索**：服务与成本最高、本地模型质量参差，**建议暂缓**（Qoder 索引是其云端壁垒，正面追不合算；verilog 差异化在 MCP 工具面不在通用检索）。

### ⑦ 命令/计划/任务清单（G6/G11）

- **无统治级轮子**（四家全自研）。slash 命令＝输入框补全小件（fuse.js 辅助）；计划模式＝运行时一档权限预设（opencode 的 Plan agent 就是这个形状——选了轮子①则白得）；任务清单＝todowrite 工具协议＋一个折叠列表组件（assistant-ui 工具卡变体，量级 S）。

---

## 附录 A：来源清单（均为 2026-11-04 现读）

- opencode：[tools](https://opencode.ai/docs/tools/) ｜ [agents](https://opencode.ai/docs/agents/) ｜ [permissions](https://opencode.ai/docs/permissions/) ｜ [server](https://opencode.ai/docs/server/) ｜ [cli](https://opencode.ai/docs/cli/) ｜ [定位与 MIT](https://www.opencode.asia/) ｜ [@opencode-ai/sdk npm](https://www.npmjs.com/package/@opencode-ai/sdk)
- Qoder：[Agentic Chat](https://docs.qoder.com/plugins/ai-chat) ｜ [IDE release notes](https://docs.qoder.com/release-notes/desktop) ｜ [CLI rewind](https://docs.qoder.com/cli/undo-restore) ｜ [SDK checkpoint](https://docs.qoder.com/cli/sdk/checkpoint) ｜ [settings reference](https://docs.qoder.com/cli/settings-reference) ｜ [Alibaba Cloud 页](https://www.alibabacloud.com/en/marketplace/qoder)
- Trae：[SOLO mode](https://docs.trae.ai/ide/solo-mode?_lang=en) ｜ [MCP](https://docs.trae.ai/ide/model-context-protocol) ｜ [Rules](https://docs.trae.ai/ide/rules) ｜ [AGENTS.md 导入](https://docs.trae.cn/ide_rules) ｜ [@ symbols](https://docs.trae.ai/ide/number-sign) ｜ [CN changelog](https://docs.trae.com.cn/ide/changelog?_lang=zh)
- WorkBuddy/CodeBuddy：[产品概述](https://www.workbuddy.cn/docs/enterprise/) ｜ [interactive-mode](https://www.workbuddy.ai/docs/cli/interactive-mode) ｜ [checkpointing](https://www.codebuddy.ai/docs/cli/checkpointing) ｜ [best-practices](https://www.workbuddy.ai/docs/cli/best-practices) ｜ [cli-reference](https://www.workbuddy.ai/docs/cli/cli-reference) ｜ [sub-agents](https://www.workbuddy.ai/docs/cli/sub-agents) ｜ [斜杠命令](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Task-Bar) ｜ [v2.154.0](https://www.workbuddy.ai/docs/cli/release-notes/v2.154.0)
- 轮子：[ai npm](https://www.npmjs.com/package/ai) ｜ [AI SDK 7](https://vercel.com/changelog/ai-sdk-7) ｜ [assistant-ui pricing](https://www.assistant-ui.com/pricing) ｜ [claude-agent-sdk quickstart](https://platform.claude.com/docs/en/agent-sdk/quickstart) ｜ [claude-agent-sdk changelog v0.2.47](http://raw.githubusercontent.com/anthropics/claude-agent-sdk-typescript/v0.2.47/CHANGELOG.md) ｜ [aider PyPI](https://pypi.org/project/aider-chat/) ｜ [aider 加固指南](http://raw.githubusercontent.com/pleasedodisturb/llm-safe-haven/HEAD/docs/hardening/aider.md) ｜ [npm diff 组件检索](https://www.npmjs.com/search?q=diff)

## 附录 B：本项目现状证据索引（静态现读，HEAD `9366adb`）

- 事件六型与翻译缺失：`src/app/AIPanel.tsx:91-145,148-155,165-206,391-423,497`；`src-tauri/src/agent.rs:411-418,505-513,537-542`
- 审批：`src/lib/host/approvalClient.ts`（两钮全卡）；`src-tauri/src/approval.rs:31`（540s fail-closed）；`shared/approvalFacts.ts:39-61`
- 快照/回滚：`src-tauri/src/snapshots.rs:48-69`；`src/hooks/useSnapshots.ts`；`src/i18n/en.ts:937-939`（删除无恢复入口自述）
- sys.exec：`src-tauri/src/mcpserver.rs:361-369,623-640,1187-1243`（双闸/120s 帽/8KB 尾/git 回退点只记不还原）
- 工程外语义：`docs/MCP_CONNECT.md §七`；`extension/src/toolRegistry.ts:303-362`（`argUriScoped`/`outsideMark`）；`extension/package.json:917`（`allowOutsideProject`）；桌面侧 `src-tauri/src/protocol.rs:670-690`（`api_rel` 围栏）
- 审计：`src-tauri/src/audit.rs:73`（记形状不记值）；`src/lib/host/statusDock.ts:64-68`（DEV-only）
- 桌面 MCP 注册表 12 颗：`src-tauri/src/mcpserver.rs:227-369`（无读文件内容工具；fs.delete 未实现）

*局限声明：竞品行为以官方文档为准，未真机逐一点验；opencode 可源码核实但未 clone 验证文档与实现的一致性；标「未验证/未公开」的格子禁止当事实引用。*
