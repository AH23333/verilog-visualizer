# 审查⑮：AI 面板逐行级续审——前端链＋Rust 栈（只读深度审查）〔R509-R513 施工消化后现役版〕

- 审查快照：首审 HEAD `ee5e6df`（2026-11-19）· **本版更新：R513 后存活核对（2026-11-19）**——在岗代理已把本档 47 条中的 **29 条施工销账**（R507-R513 七批，批号见下方销账台账）；主控抽验六处修复真实性全部属实（F1 前置闸 AIPanel.tsx:226-251 · R21 读面四枪闸 mcpserver.rs:2846/3124/3194/3740 · R14 bash 默认 ask sidecar:371 · R22 terminate_tree_and_wait mcpserver.rs:5713 · R1 失败脸 agent.rs:97-99 · 配对真源 pendingToolIndex:98）
- 口径：**绝对只读**（本档由主控按在岗代理销账注记重构——已修条目按用户令**删去正文、只留批号**）；dist 实读版本＝@assistant-ui/react 0.15.32 / @assistant-ui/core 0.3.32 / react-markdown 10.1.0
- **现役总量：开放 13 条（全 P3）＋处方/设计注 3（R9/R10/R18）＋阳性备案 2（F18/F24）**；已修销账 29 条（**P2×7 全清**——F1/F2/F3/R1/R2/R14/R21 全落刀）

## 销账台账（29 条，R507-R513）

| 条 | 批次 | 条 | 批次 |
|---|---|---|---|
| F1 | R508 | R1 | R509 |
| F2/F3/F4 | R509 | R2 | R509 |
| F5/F6/F7/F8/F9 | R512 | R14 | R509 |
| F10/F11/F12 | R508-R510 | R16 | R507 |
| F13/F14/F15 | R510 | R17 | R509 |
| F19/F20 | R511 | R19 | R509 |
| F21/F22 | R513 | R21/R22/R23 | R509 |

（销账明细原文见 git 历史 d4f8849 版 15 号档；每条销账均带行为级/变异验证钉——施工纪律在案。）

## 总评（R513 后现役判断）

- **原两处最脆已收口**：取消竞态（F1 前置闸两道＋生成器抽导出供行为尺）与配对键（toolCallId 真源＋错误单通道）；claude 臂三颗协议押注（--verbose/变参旗标/result 失败脸）已按官方文档闭合，**真机 E2E 仍欠一次**（本机无 claude CLI——AGENT_PRODUCT_GAP 注记在案）。
- **现役剩余面**：①读面逃逸的相邻半（R3-R8 协议保真角＋R8 注入结构面——aider/bypassPermissions 姿态仍零卡）；②资源/竞态小件（R5 双窗单槽/R11 ordinal 撞号/R15 roles 缓涨/R12 形状坏同折）；③前端打磨（F16 采集预算/F17 settledIds 帽/F23 渲染 O(n²)）；④两套账对账（undo-edit 包跨 rewind——R507 重构撤销面时已建单槽台账，对账半刀在册）。
- **安全面现读**：R14 收口（bash 默认 ask＋allowShell 开关）＋R21 四枪读面闸落地后，上一轮登记的成链攻击路径（注入→读外→送外）已断——claude 臂网络出口被旗标压死、opencode 臂 bash 进卡、读面出不去。剩余注入结构面（R8 围栏无逃逸）在 aider/bypass 姿态下仍是裸奔面（P3 在册）。

## 甲·前端链（开放 F16/F17/F23＋阳性备案 F24）
**F16【P3·预算】深度跳过先烧 RPC；树帽按走查序裁**——agentContext.ts:82-86（8 枪先发深度判在后）、:88-91（200 帽 BFS 截尾无焦点优先；focus 段独立恒保＝主承诺不哑）。参照：Cursor 采集对活动文件置顶。

### approvalClient.ts

**F17【P3·幂等】settledIds 400 帽逐出后鬼卡复活**——approvalClient.ts:116-126/444；长会话 >400 审批后早期 id 逐出＋桥侧 2s 重投＝重挂还能点的卡（点了 NOT_FOUND 被 swallow）。修法：settled 态持久化（threadStore 已有落盘点）。

**F23【P3·性能】内联 components 每拍换身份＋全文 O(n²) 重解析**——AIPanel.tsx:503-514（components 字面量内联）＋dist MarkdownText（useStableProps 浅比失败→ReactMarkdown 每拍全量 re-render；`memoizeMarkdownComponents` 是导出件但未用）；长代码块流式中后段越来越卡。修法：模块级 memoize＋按块 memo。

**F24（阳性备案·安全面全绿）**——react-markdown 10.1.0 defaultUrlTransform 白名单（javascript:/data: 全剥）、无 rehype-raw、target=_blank rel=noreferrer、工具/审批卡全 textContent 口径、querySelector 拼 JSON.stringify 转义。**markdown 注入面无破口。**

**校准（阳性）**：头注 yield「全量快照即替换语义」经 dist 实读**成立**（local-thread-runtime-core.js:818+893）；ChatPanel 在统一壳不可达（CanvasApp.tsx:662 !embedded）＝休眠脸；两脸事件分发按 sid 各收各的无抢无丢。


## 乙·Rust 栈（开放 R3-R8/R11-R13/R15＋处方 R9/重复标注 R10/设计注 R18）
**R3【P3·NDJSON】stdout 非 UTF-8/读错＝整轮静默截断**：agent.rs:749-752 `Err(_) => break`——一个坏字节跳出读循环，管道 drop 反噬 EPIPE，退出码 0 还折「成功 done」。stdout 主干是 A40（stderr）的同族，丢的是整轮正文。

**R4【P3·NDJSON】超长单行无帧帽、BOM 无对齐**：agent.rs:748-749 无行帽（几十 MB assistant 帧整串进内存）；BOM 行解析失败折 text 上屏冒充回答。对照 mcpserver MAX_LINE 1MB＋RT-13 纪律——同一条 NDJSON 纪律本臂零提供。

**R5【P3·生命周期】CURRENT／LAST_CLAUDE_SESSION 进程级单槽**：agent.rs:42/:197/:270/:603-605/:754-758——双窗互顶后端配置、B 窗 `--resume` 到 A 窗的 session（前 8 位如实上屏＝续错看得见）。触发：同工程双窗。

**R6【P3·生命周期】prompt 无长度帽→Windows argv 32K 上限 spawn 失败**：agent.rs:594-599 只帽现场块（12000 字），prompt 本体零帽；失败文案指路 PATH（误归因）。

**R7【P3·协议保真】翻译表三处保真角＋临时档不回收**：agent.rs:89 thinking 块吞（思维链无处可见）· :103 system 臂不分 subtype 全吞 · assistant 帧 `parent_tool_use_id`（Task 子代理归属）不译——A1 修完后这颗成新归属盲 · :513-519 %TEMP% mcp 配置档永不删。

**R8【P3·注入结构面】现场块选区 ``` 围栏无逃逸**：agent.rs:132-137＋sidecar 正本同病（opencode-agent.mjs:572-575）——正文含 ``` 即破围栏。防线核查：gated 臂每枪过卡兜底；**aider/bypassPermissions 姿态零卡＝注入直达**。

**R9【A3 处方细化】三臂 watchdog 落点**：挂点 agent.rs:730（spawn 后先套 `process::assign_kill_on_close_job`＝一并兑现 A39，再起 watchdog 线＋读循环每行拨表）；软帽＝无输出 300s 且 `approval::pending_count()==0`（审批感知——挂着卡等人是合法静默）；硬帽 30min；收口＝Job terminate 整树＋emit error。侧证：540s fail-closed 已在（approval.rs:31），帽须＞540s×2。

### agent_oc.rs（opencode 臂）

**R10【05-P2-3 时序补全·重复标注】write_locked 锁死的具体时序**：sidecar stdin 读者注册在 waitServerReady(30s)＋会话建/恢复＋名册(4s) 之后＝冷启动最长 ~45s 无消费者；prompt＋现场块 >64KB 管缓冲（prompt 无帽 R6）时 agent_oc.rs:426 write_all 阻塞持 OC 锁——期间审批应答/停止钮/models/checkpoints/下轮 ensure 全堵。修法照 05 号档（term.rs:469 先取柄后写）。

**R11【P3·竞态】run() 两次取锁夹秒级 shadow_commit＝双窗 ordinal 撞号＋last_sid 串线**：agent_oc.rs:484-494→495-524（git 全仓 add 秒级）→540→548-553；两枪落窗＝同 ordinal 两检查点＋后窗覆盖 last_sid（前端按 sid 过滤＝对话串窗）。修法：照 claim_pending_restore:705 的「查空＋占位一步」形状做 ordinal 预占。

**R12【P3·吞错】roster 形状坏与缺席同折**：agent_oc.rs:246 unwrap_or_default——models 字段形状坏＝整段折默认＋modelsError 空串（「没读过」与「读坏了」屏上不可分）。对照 sidecar parseProviderRoster:496-500 正本自己的口径（形状不认＝error 如实交回），Rust 收侧没接住。

### sidecar/opencode-agent.mjs

**R13【P3·翻译完备性】permission.updated（1.19.5 settle 形）与 asked 同译＝pending 名册回灌已答 id**：opencode-agent.mjs:214-241 两型并收＋:217 注自证问询真名＝asked＋:453 名册列了 replied 却不认；settle .updated→:719 回灌挂起名册（回执销账后）→abort 二扫对已答 id 白拒 404。修法：按版本判型。

**R15【P3·资源】roles Map 只增不灭**：opencode-agent.mjs:118/125/283——resetRound 不清 roles；几百轮长会话缓涨万条级。修法：与 diffs 同生命周期。

### approval.rs

**R18【设计注·A12 扩展位】verdict 域现状与 per-tool 记忆落点**：verdict 词表＝allow/deny/session/permanent（resolve_choice:256 词表门）；扩展＝choices 加 session_tool/permanent_tool 两词（三选一卡机制现成）＋记忆表照 OUTSIDE_SESSION 同构（mcpserver.rs:2159-2182）＋判读位在 handle_line_inner:4720 needs_approval 处先查记忆再弹卡；**边界钉死**：记忆只豁免静态 requiresApproval，工程外三档闸/灾难黑名单/契约加严⛔ 可被记忆越过（否则「永久允许写 a.v」漂移成「永久允许工程外写」）。

### agent_checkpoint.rs

