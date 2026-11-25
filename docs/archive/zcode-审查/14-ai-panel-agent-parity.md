# 审查⑭：AI 面板严格审查——对标主流 agent 产品（只读深度审查）

- 审查快照：分支 `agent` · HEAD `ee5e6df`（R506+ 在飞）· 2026-11-19
- 口径：**绝对只读**（在岗代理 R507 在飞不受扰）；参照产品＝Claude Code CLI／Cursor Agent／GitHub Copilot Chat Agent／Cline／Windsurf Cascade
- 方法：12 面逐面深审（流式反馈/循环/工具面/审批 HITL/diff 检查点/上下文/会话历史/后端模型/终端集成/MCP/渲染/Rust 栈），每面＝现读证据 → 参照产品行为 → 差距定级
- 校准：zcode-found 02-N2（R458 修）/02-N4（R458 修）/05-P1-2（R460 修）已修不报；R483 displayOn 分帧不报；GAP-2026-11-04 的 G1-G18 只报残半并注明出处；在册仍开放的 05-P2-3/5/6/7 按「重复标注」列面 12 不重复计级
- 基线数据：mcpserver 注册表 **74 颗**（grep `id: "` 实数），其中 requires_approval:true 恰 **11 颗**（fs.writeTextFile/appendTextFile、host.importLegacyData/restoreSnapshot/setConfig、sys.exec/reloadHost/runTests、circuits.patchCell、user.installTool/uninstallTool）＋8 颗 fs.* 动态审批（工程外三档）
- **总计 40 条：P1 × 2，P2 × 17，P3 × 21**（A35-A38 为在册重复标注不另计级）
- **存活复核（2026-11-19，R513 后）**：全部 40 条核对当前 HEAD——**全数存活**（R507-R513 施工集中消化 15 号档，未触及本档面）。两条部分推进注记：A3 的取消竞态半已被 R508 前置闸收掉（desktopAgentAbort 三态回执落地），**watchdog/进程收口半仍开放**（R9 处方在 15 号档待行）；A21 的 done 事件已带 usage/cost＋失败脸（R509 R1），**用量渲染半仍开放**。A1 claude 臂 tool_result 全盲现读仍在（agent.rs:54-55 注自认后续刀）＝**本档 P1 双颗未动**。

## 总评（对标差距总图）

**差距最大的三面**：①工具结果可见性/循环面（A1/A7——claude 臂 74 颗工具结果全盲＋todo/plan 双缺，主流产品的「看得见每一步」在这两个后端上是半盲板）；②会话与上下文面（A18/A19/A24——@ 引用、AGENTS.md、多会话三件全无，而这三件在所有参照产品里都是第一天功能）；③编辑工具形态（A9/A15——只有整文件替换、无 patch 工具、无轮级变更汇总，与 Cursor/Cline 的「小 patch＋变更清单＋逐块裁决」差一个代际）。

**领先项**（纪律密度高于多数参照产品）：审批面（事实卡＋写前 diff 预览＋排队徽＋2s 重投＋540s fail-closed＋abort 收尸）与检查点面（opencode 臂影子 commit＋回滚三档＋回滚前自动保全＋R327/R503 快照两颗升 mcp 面）。

**主流有而我们完全没有的能力 Top10**：
1. claude/aider 臂的工具调用**结果**渲染（A1，P1）
2. TodoWrite/任务清单面板＋plan 模式（A7，P1）
3. @-file 引用补全（A18，P2）
4. AGENTS.md/自定义指令注入（A19，P2）
5. Edit/patch 型精确编辑工具（A9，P2）
6. 轮级多文件变更汇总＋整轮 accept/reject（A15，P2）
7. 外部 MCP server 客户端接入（A31，P2）
8. 逐工具审批记忆「本会话不再问」（A12，P2）
9. token 用量/成本显示（A21，P2——数据已在管道，只差渲染）
10. 多会话列表/切换/恢复（A24，P2）

## 面 1：流式与反馈

### A1【P1·流式】claude 臂 MCP 工具结果全盲

- 证据：`agent.rs:103`（`Some("system")|Some("user") => Vec::new()`，注释自认「tool_result→结果卡的翻译是后续刀」）＋`agent.rs:53-54`。74 颗 MCP 工具的 tool_result 帧被吃 ⇒ 前端只见 tool_use 在途卡（`AIPanel.tsx:104-115`），轮末被收口防御折成「这一轮在结果回来前就结束了。」（`AIPanel.tsx:256-262`）——轮其实正常完成。
- 参照：Claude Code/Cursor 每颗工具调用＋结果内联成卡。
- 修法：翻译 user.tool_result（按 tool_use id 配对）成 shell/result 事件——F1/G1 的未完半段。
- ✅ **已修（接手批三 1fb1d4e，2026-11-22）**：user 帧 tool_result 块⇒shell 结果事件（toolCallId 配对回填在途卡；stdout＝正文串接；exitCode 跟 is_error）＋assistant tool_use 随行 toolCallId（配对真源）。f1 测试钉换 A1 形（四键钉）。前端 AIPanel shell 卡 face 零改动（R509 配对真源已立）。

### A2【P2·流式】claude/aider 臂无逐 token 流式

- 证据：claude 装配无 `--include-partial-messages`（`agent.rs:629-637`），翻译层按完整 assistant 帧产事件（`agent.rs:66-93`）＝块粒度「整段蹦」。参照：主流全部逐 token 打字机（opencode 臂已做到——sidecar delta 直发，`sidecar/opencode-agent.mjs:139-141`）。修法：开 partial-messages＋stream_event 翻译。

### A3【P2·流式】claude/aider/mock 臂停止钮＝只停显示＋无看门狗＋无进程收口

- 证据：`AIPanel.tsx:29-30,633` 自述「其余后端＝只停显示（进程照旧跑完）」；`agent.rs:712-817` 无超时看门狗、无 Job Object——子进程可无限挂。参照：Cline/Cursor 停止＝真杀子进程＋API 超时帽。修法：abort 通道（或至少 watchdog 帽）＋JobGuard（GAP G17 残半）。

### A4【P3·流式】opencode 臂 shell 退出码恒 0

- 证据：completed 分支硬编码 `exitCode: 0`（`sidecar/opencode-agent.mjs:198-205`）——非零退出但 completed 的 bash 显示「退出码 0」。参照：Claude Code/Cline 显示真退出码＋失败徽章。修法：从 part.state.metadata 取 exit code。

### A5【P3·流式】失败轮无「重试」动作

- 证据：错误只折 ⚠ 行进流（`AIPanel.tsx:216-222`），重发须手打。参照：Copilot Chat/Cline 失败轮一键重试。修法：⚠ 行挂重发钮。

### A6【P3·流式】无断流中途续传

- 证据：sidecar EOF＝轮次死＋诚实报丧＋下轮重建（`agent_oc.rs:321-337`）。参照：Copilot Chat SSE 断线自动重连续流。修法：P3 打磨（按 opencode 会话重挂轮）。

## 面 2：多步 agentic 循环

### A7【P1·循环】计划/todo 面全缺

- 证据：sidecar 把 `todo.*`/`todowrite` 吞成普通 shell 卡（`sidecar/opencode-agent.mjs:271,49`）；74 颗名册无 todo/plan 工具；claude 的 plan 档位在 `PERMISSION_MODES` 在册（`agent.rs:201`）但 UI 无法选。
- 参照：Claude Code TodoWrite 面板＋plan mode、Cursor to-dos、Cline plan/act 双模——全部有。
- 修法：todo.* 事件→专用清单卡＋状态行加姿态选择器。

### A8【P3·循环】步数上限不可见不可设

- 证据：UI `maxSteps:1`（`AIPanel.tsx:176`，续跑归后端）；claude `-p` 轮内无 max-turns 帽。参照：Cline max iterations 设置。修法：可选步数帽＋计数显示。

## 面 3：工具面（74 颗名册对照 Claude Code 工具族）

### A9【P2·工具】无 Edit/patch 型编辑工具

- 证据：写面只有整文件替换 fs.writeTextFile／追加 appendTextFile（`mcpserver.rs:824-845`）；无 old/new 锚定替换、无 unified-diff apply。
- 参照：Claude Code Edit、Cline replace_in_file、opencode edit——精确小 patch 是标配；整文件替换＝大文件 token 浪费＋误盖面。
- 修法：加 fs.patchTextFile（锚定块替换，走快照网＋写前 diff 预览）。

### A10【P3·工具】无 Glob 工具

- 证据：claude 臂文件发现只有 res.listProject（帽内清单）＋res.searchProject（grep，`mcpserver.rs:1046-1181`）；opencode 臂有原生 glob/grep 兜底。参照：Claude Code Glob/Grep 成对。修法：加 fs.listByGlob 或文档声明依赖后端原生。

### A11【P3·工具】sys.exec 无后台 shell／无 KillShell 对标

- 证据：120s 帽当场 kill、输出头尾 8K 折（`mcpserver.rs:5664-5684`）；无后台任务登记/续读/终止三件。参照：Claude Code Bash→BashOutput/KillShell 后台族。修法：P3（现属有意窄门设计）。
- 阳性：Read 对标＝res.readProjectFile（2MB 帽，N13 已修）；搜索帽族齐；sim.*/host.* 差异化工具面 R502-R506 已大幅扩张。

## 面 4：审批/HITL

### A12【P2·审批】MCP 写面无逐工具审批记忆

- 证据：requires_approval 恒真＝每枪一卡（`mcpserver.rs:830,843` 等注释「恒真＝每枪过浮卡」）；三档记忆只有工程外目标有（session 旗 `mcpserver.rs:2103-2124`／permanent 升 auto `:2333-2338`）；per-tool 永久允许只能手编 `.vv/api.grants.json`（`gates.rs:747-768`）。
- 参照：Claude Code 卡上「always allow」、Cline 分工具 auto-approve 开关。
- 修法：verdict 域扩「本工具本会话不再问」＋写会话账。

### A13【P2·审批】「full 档」指路是死胡同

- 证据：审批拒单教用户「去 设置→verilogViz.mcp.allowOutsideProject 选完全访问」（`mcpserver.rs:2339`），但该键**桌面设置 UI 零提供**（src/ 全树 grep 零命中；`shared/hostConfig.ts:52` 明示不进画布折叠值）——卡面指了一条走不通的路。修法：设置页补该行或改提示句为「手编 .vscode/settings.json」。

### A14【P3·审批】yolo 档 UI 不可达（半有意）

- 证据：bypassPermissions 只能写工程档且被 R309 在场同意闸拦（`agent.rs:549-561`）；aider `--yes-always` 内建放开（`agent.rs:227`）。参照：Cline 一键 auto-approve 主开关。修法：有意设计备案，若放开须带显式危险旗标。
- 阳性（对标达标）：堆叠帽＋排队徽（approvalClient.ts:227-262）· 结算句柄/失败脸（:206-350）· 2s 重投救首卡（approval.rs:156-187）· 540s fail-closed · 事实卡＋写前 diff 预览四态（approvalClient.ts:86-109）· abort 收尸。

## 面 5：diff/检查点

### A15【P2·检查点】无轮级多文件变更汇总

- 证据：每颗 file_edit 独立卡（`AIPanel.tsx:131-140`），无「本轮改了 N 档」聚合列表、无整轮 accept/reject。参照：Cursor 变更列表逐文件 accept/reject、Trae DiffView 汇总面。修法：轮级聚合 diff 卡（数据源 session.diff 已在 sidecar 缓存）。

### A16【P2·检查点】检查点只在 opencode 臂

- 证据：`CheckpointDialog.tsx:77-79` 自述「其他后端不记」；`agent.rs::run` 无影子 commit。参照：CodeBuddy/Qoder 每条消息一检查点与后端无关。修法：把 shadow_commit 提到 agent.rs run() 前置（复用 agent_checkpoint.rs 全套）。
- 阳性：DiffReviewCard 逐块丢弃＋现文对质＋200KB 守卫（AIPanel.tsx:586-591）· R327 快照回退两颗已升 mcp 面（R503）· 回滚三档＋回滚前自动保全。

### A17【P3·检查点】审批 diff 预览无逐块裁决

- 证据：卡内 diff 只整卡批准（approvalClient.ts:158-204）；事后卡只弃不纳。参照：Cursor 逐块 accept/reject。修法：P3。

## 面 6：上下文管理

### A18【P2·上下文】无 @-file 引用

- 证据：composer 是裸输入框（`AIPanel.tsx:683-705`），现场随行只有全有全无开关（`agentContext.ts:35-42`，200 文件/120 目录帽）；选区只能整段自动带不能手动点名。参照：全主流 @ 文件补全是第一天功能。修法：composer @ 补全（数据源 bridgeChildrenOf 现成）。

### A19【P2·上下文】无 AGENTS.md/自定义指令注入

- 证据：`AGENTS` 在 src-tauri/sidecar/src 三处 grep 零命中——prompt＝裸用户文本＋现场块。参照：AGENTS.md 已是跨工具惯例（opencode/Claude Code/Codex），Cursor rules、Copilot instructions 同族。修法：两臂 prompt 装配读工程根 AGENTS.md（GAP G15 残留）。

### A20【P3·上下文】无 token/上下文计量显示

- 证据：12000 字节帽只折进 prompt 文本（`agent.rs:113-176`），面板无预算读数。参照：Claude Code /context、Cline 上下文条。修法：状态行显示现场块大小。

### A21【P2·上下文】usage/costUsd 带了但永不渲染

- 证据：`agentHost.ts:49-50`、`agent.rs:97-99`（done 带 usage/costUsd＝纯加法），前端 `applyAgentEvent` 的 done 分支 `break`（`AIPanel.tsx:152-153`）——纯加法停在管道里。参照：Cline/Cursor 每轮 token＋成本显示。修法：done 事件折成本行上屏（GAP G14 残半）。

### A22【P3·上下文】无图片/附件/拖入

- 证据：composer 无附件位。参照：全主流。修法：assistant-ui attachments API（GAP G13 残留）。

### A23【P3·上下文】压缩静默

- 证据：opencode `session.compacted` 被吞（`sidecar/opencode-agent.mjs:271,451` 只算进展不翻译）——用户不知道上下文已被压缩。参照：Claude Code auto-compact 有通知。修法：压一行「上下文已压缩」。
- 阳性：现场随行三段（焦点/选区/树＋recentChanges）＋截断原因点名＋字符边界安全（N2 已修）。

## 面 7：会话/历史

### A24【P2·会话】单会话单工程

- 证据：一颗 localStorage 键 `vv-ai-thread`（`threadStore.ts:27`）——无会话列表/切换/改名/分叉/导出；新会话只能靠换根或手清。参照：Claude Code /resume 会话列表、Cline 任务历史、opencode --fork。修法：多键存档＋会话切换器（GAP G2 残半——持久化已做，多会话没做）。

### A25【P3·会话】localStorage 5MB 帽风险＋无分页

- 证据：每条消息全量 JSON 串写（`threadStore.ts:84-95`），写失败只 console.warn（:77-83）＝长会话历史无声停在内存。修法：IndexedDB 或体量帽＋轮转。

### A26【P3·会话】同工程双窗并发写同键可丢消息

- 证据：upsert 读-改-写无跨窗锁（`threadStore.ts:84-95`）。修法：P3 备案。

## 面 8：后端与模型

### A27【P2·后端】VS Code 壳 AI 面板＝死通道

- 证据：R344 把 agentRun/agentConfig 从扩展名册摘除（`extension/src/dispatch.ts:150-152,727-728`），但 IdeShell 的 AIPanelDock 不分壳照摆（`IdeShell.tsx:1521-1526`）；浏览器档有诚实停用（`AIPanel.tsx:717-719,735-739`）**VS Code 档没有**——用户能打字、发送后才吃 NOT_REGISTERED。参照：自家「诚实边界」纪律（头注 self-imposed）。修法：VS Code 档给同款 noHost 停用句。

### A28【P2·后端】模型框只对 opencode 开

- 证据：`AIPanel.tsx:436` `disabled={!agent || agent.backend !== 'opencode'}`——claude `--model` UI 不可达，而 Rust 侧明明吃 cfg.model（`agent.rs:618-621`）。参照：Cline/Cursor 逐会话任意换模型。修法：放开并按后端语义给 placeholder。

### A29【P3·后端】后端可用性＝PATH 存在性

- 证据：`agent.rs:371-401` 不 spawn 探测、不验 key/版本（有注释说明不 spawn 的理由）。参照：Cline provider 连通校验。修法：P3（诚实 design trade-off，备案）。
- 阳性：名册真源单一（shared/agentBackends.json 三壳同吃）· 不可用选项摆出说 why · 模型名册 server 现读＋推送＋补握 · 模型族错误一键回默认 · 换根清线程（R498-A）。

## 面 9：终端/执行集成

### A30【P3·终端】agent 命令输出不进终端面板

- 证据：sys.exec/opencode bash 输出只在工具卡内（sys.exec 的对 claude 臂还全盲——见 A1）；无后台任务管理；⏫ 放弃钮只属于用户自己的 TerminalPanel。参照：Cursor 终端输出落终端面板＋聊天卡双向、Claude Code 后台 shell。修法：P3（可选路由到 term 会话）。

## 面 10：MCP

### A31【P2·MCP】零外部 MCP server 客户端能力

- 证据：本仓只作 server；sidecar 注入的 opencode 配置只合并 permission/model 两键（`sidecar/opencode-agent.mjs:373-382`）——用户无法挂自己的 MCP server，也无工具启停 UI；claude 臂 `claude_mcp_args` 只注入自家桥（`agent.rs:505-521`）。
- 参照：Claude Code `.mcp.json`、Cline MCP 市场、Cursor MCP 配置 UI——外部 MCP 接入是 agent 产品标配。
- 修法：暴露 opencode mcpServers 配置面＋桌面壳工具发现读数。

### A32【P3·MCP】面向人的工具名册 UI 缺

- 证据：sys.listTools 是 agent 面（`mcpserver.rs:737-751`），人想看「agent 手里 74 颗工具、哪 11 颗要点头」只能读码。修法：设置页/面板加一份现读名册表。

## 面 11：渲染质量

### A33【P2·渲染】代码块无语法高亮＋无复制钮

- 证据：MarkdownTextPrimitive components 只改样式 h1/h2/h3/a/pre/table（`AIPanel.tsx:498-517`），无 code 组件——Verilog/Rust 代码块素色；消息与代码块均无一键复制。参照：全主流高亮＋copy 按钮。修法：code 组件＋hljs/shiki＋复制动作。

### A34【P3·渲染】无长消息折叠／图片渲染面

- 证据：同处，长回答无收折；md 图片无处理位。参照：主流长消息折叠＋图片渲染。修法：P3。
- 阳性：流式 markdown smooth=false 诚实 · 工具卡折 600 字＋展开回路 · 审批卡 textContent 造（无 innerHTML 注入面）。

## 面 12：Rust 侧 agent 栈

### A35（在册重复·仍开放）

05-P2-3 `write_locked` 持 OC 全局锁跨 stdin 阻塞写（`agent_oc.rs:424-444`）——sidecar 停止消费＝审批应答/停止钮/名册全锁死。**与 zcode-found 05-P2-3 重复**，未修。

### A36（在册重复·仍开放）

05-P2-5 `agent_oc_rewind` 同步 command 主线程跑全仓 git＋最长 540s 审批等待（`main.rs:809` 非 async；`agent_oc.rs:742-879`）。**与 zcode-found 05-P2-5 重复**，未修。

### A37（在册重复·仍开放）

05-P2-6 sidecar stderr `read_to_string` 无界积累＋非 UTF-8 整段丢（`agent_oc.rs:204-213`）。**与 zcode-found 05-P2-6 重复**，未修。

### A38（在册重复·仍开放）

05-P2-7 sidecar 死亡不清 PENDING_RESTORE 槽（`agent_oc.rs:321-337` EOF 清理只清 OC）——会话回滚拒到重启。**与 zcode-found 05-P2-7 重复**，未修。

### A39【P3·新】agent.rs 三臂（mock/aider/claude）spawn 无 Job Object 树收口

- 证据：`agent.rs:712-730` 裸 spawn——关窗/宿主崩溃＝claude 进程树孤儿（对比同仓 `agent_oc.rs:189-198`、term.rs 都挂 KILL_ON_JOB_CLOSE；且该臂停止钮本来就不真杀，见 A3）。参照：Cline 退出时清理任务进程树。修法：套 `process.rs::assign_kill_on_close_job`（现成主人）。

### A40【P3·新】agent.rs stderr 抽干线同族病

- 证据：R458 修 N4 时引入的 stderr 线用 `read_to_string`（`agent.rs:741-745`）——无界积累＋非 UTF-8 时 Err ⇒ 整段 stderr 丢弃（05-P2-6 家族在 agent.rs 的新实例；N4 的死锁面已解、资源面没跟上）。修法：chunk 读＋总量帽＋lossy。

## 修复排期建议

1. **A1（P1）claude 臂工具结果渲染**——74 颗工具的可见性闭环（半盲板正主）
2. **A7（P1）todo/plan 面**——主流 agent 产品的「看得见每一步」本体
3. **P2 首批**：A18 @ 引用 → A19 AGENTS.md → A9 patch 工具 → A21 用量显示（数据已在管道）→ A12 逐工具审批记忆 → A15 轮级变更汇总
4. **P2 次批**：A2 逐 token 流式 · A3 停止真杀＋看门狗 · A16 检查点前置 agent.rs · A24 多会话 · A27 VS Code 档诚实停用 · A28 模型框放开 · A31 外部 MCP 接入 · A33 代码高亮＋复制
5. **P3/A35-A38**：按 05 号档在册批次随行；A39/A40 顺手（Job Object 与 stderr 帽都是现成主人的复用）
