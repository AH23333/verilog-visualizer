# 审查⑮：AI 面板逐行级续审——前端链＋Rust 栈（只读深度审查）

- 审查快照：分支 `agent` · HEAD `ee5e6df`（R506+ 在飞）· 2026-11-19
- 口径：**绝对只读**（在岗代理 R507 在飞不受扰）；本档是 [14-ai-panel-agent-parity.md](./14-ai-panel-agent-parity.md) 的**下一层**——面级清单（A1-A40）不重报，本档做面级没做的**逐行/状态机/协议/安全**审查；dist 实读版本＝@assistant-ui/react 0.15.32 / @assistant-ui/core 0.3.32 / react-markdown 10.1.0
- 分区：**甲·前端链**（F1-F24：AIPanel/threadStore/agentContext/approvalClient/CheckpointDialog/ChatPanel/agentHost/渲染集成）＋**乙·Rust 栈**（R1-R23：agent.rs 三臂/agent_oc/sidecar/approval.rs/agent_checkpoint.rs/mcpserver 分发面）
- **总计甲 24＋乙 23：P2 × 7（F1/F2/F3＋R1/R2/R14/R21），其余 P3 与处方细化／阳性备案**

## 总评（两路合并判断）

**前端链**：状态机健康度中上，脆点集中在「取消」与「配对」两处。最脆一环＝agentAdapter 手写 async 生成器与 assistant-ui 取消契约的咬合——依赖「abort 监听在 abort 之前注册」的隐含前提，而生成器体在监听注册前插了唯一的大窗口 await（现场采集）：F1 无头执行/F12 订阅滞留/运行时 return()-at-yield 静默跳过 abort 分支，全是同一前提被打破的三种表现。其次是配对键：shell 按 command 配、file_edit 不配、错误行靠 reject 兜底（F2/F3/F4 同根）。**真实风险不在缺功能，而在时序前提没有被断言钉住**。

**Rust 栈**：opencode 臂是「真机批养出来的协议」（遵从度最高）；**claude 臂的翻译表是样例流养出来的**（R1/R2/R23 三颗合指：stream-json 契约从未真实对撞——--verbose 约束、变参旗标、result 错误文案全押在文档记忆上）。最脆一环＝**无真机 E2E 的那条臂**（跑一次 R2 真机核对，一发同时证/伪四颗）。安全面：写面五闸最硬；但**读面停留在词法层（R21 junction 读逃逸＋凭据闸别名化绕过）＋opencode 臂 bash/webfetch 全免卡（R14）**——两条拼起来＝「下载工程→注入→读外→送外」全程零卡的唯一成链攻击路径，两刀各自独立可修。生命周期三臂共病＝「有兜底终态、无收口中段」，缺同一个现成主人（process.rs Job Object＋审批感知 watchdog，处方见 R9）。

## 甲·前端链（F1-F24）

### AIPanel.tsx

**F1【P2·取消竞态】取消落在现场采集窗口内＝整轮 agent 无头执行，屏上却报「已停止」**
- 证据：AIPanel.tsx:184-185（`await collectAgentContext(...)` 在 abort 监听注册**之前**）、:199-202（监听此后才挂）、:224-227（首个 yield 后才查 aborted）；dist：local-thread-runtime-core.js:815-817+940（AbortController 在 runCallback 前建）、:953-962（for-await 每拍顶部查 aborted，break 即 `generator.return()`）。
- 机制：DOM 规范下 abort 已派发后再挂的监听永不触发。时序＝发话→生成器先烧 200 文件/120 目录树采集→用户按停止→cancelRun 已 abort→采集返回后监听才注册（永不触发）→`host.run` 照发、RPC accepted:true→首帧 yield 被运行时消费即见 aborted→break→`return()` 在 yield 点收掉生成器→**abort 分支（:228-252）整段跳过**，`agent_oc_abort` 永不发出→那一轮跑完全程：文件真改、检查点真记、审批卡照弹，消息以 cancelled 空壳收场。
- 触发：大工程「发送后立刻反悔按停止」。参照：Claude Code/Cline 停止＝立即生效 kill。修法：把 aborted 检查提到采集之后、监听注册之前各一次。
- ✅ **已修（R508，2026-11-19）**：检查前置两道（进场＋采集后监听注册前的同步块）；生成器本体抽导出函数 agentAdapterRun 供行为级尺咬真生成器（aiPanelAbortRace.test.ts：可控采集窗窗内 abort→rpc 零次＋零帧收场；变异验证两刀——摘检查②→红）。

**F2【P2·配对】file_edit 事件不回填在途 tool_use 卡＝每次 opencode 编辑轮多一张谎言收口卡**
- 证据：AIPanel.tsx:104-114（tool_use→在途卡）、:116-129（**只有 shell 型**回填）、:131-139（file_edit 自成新卡）、:257-262（收口把 result 缺席卡折成「这一轮在结果回来前就结束了。」）；sidecar opencode-agent.mjs:163-168＋172-183（edit 首发 tool_use、completed 只发 file_edit）。
- 机制：opencode 一次编辑＝在途卡「edit・运行中…」＋另落一张 file_edit 卡——在途卡 result 永远缺席、轮末收口塞假话。**工具明明完成了，屏上一句谎＋同一编辑两张卡。** 触发：任何 opencode 编辑轮（常态路径）。修法：配对键收敛到 toolCallId（F2/F3/F4 同根）。
  - ✅ **已修（R509，2026-11-19）**：配对键收敛 toolCallId（sidecar 透传）——file_edit 事件回填在途卡、轮末不再塞「这一轮在结果回来前就结束了」假话；aiPanelToolPairing.test.ts 钉案＋变异验证。

**F3【P2·重复渲染】backend error 在线程里渲染两遍**

- 证据：agentHost.ts:144-146（onEvent 先调、**然后** reject）＋AIPanel.tsx:141-145（error 型推 ⚠）＋:216-222（reject 被 .catch 再推同文案 ⚠）；ChatPanel.tsx:67-69＋74-75 同构。同一次失败两条一模一样 ⚠ 相邻落地，每次必现。修法：单通道（事件进流即 reject 不再推，或反之）。
  - ✅ **已修（R509，2026-11-19）**：error 事件 resolve 单通道收口——同一失败双 ⚠ 相邻落地的重复渲染根拔除（rpc 级失败照走 reject 不丢）；aiPanelErrorSingleChannel.test.ts 钉案。

**F4【P3·配对】同 command 并发工具卡错配**——AIPanel.tsx:81-87 按 command 字符串找最后一颗在途卡；agent 连跑两次同名命令＝前一颗被收口塞假话。修法同 F2（toolCallId 真源）。
  - ✅ **已修（R509，2026-11-19）**：并入 F2 同刀——toolCallId 真源配对后 command 字符串找卡退役，同 command 并发错配同根收口。

**F5【P3·id】toolCallId 跨重启撞号**——AIPanel.tsx:79 模块级 toolSeq 从 0 起；灌回历史带上窗的 tc1..tcN；现无症状（消息内 lookup），启用全局索引即串卡。修法：UUID。
  - ✅ **已修（R512，2026-11-19）**：nextToolCallId()＝`tc`+crypto.randomUUID（非安全上下文退时间戳+随机——crashRecovery 同款兜底）；三个合成站（tool_use/shell/file_edit）同源；aiPanelMisc.test.ts 四案（三臂形状＋兜底；变异：旧形回潮→红／裸抛→红）。

**F6【P3·诊断】VS Code 壳停止回执恒报 killed**——AIPanel.tsx:200 desktopInvoke 静默 resolve undefined→then(()=>true)；「回执非真杀」诊断线被打穿（屏上无谎，诊断编了）。
  - ✅ **已修（R512，2026-11-19）**：desktop.ts 新增 desktopAgentAbort()（通道在/失败＝false、成功＝true——三态归一；__TAURI__ 只许这颗主人摸，desktopSetZoom 先例）；AIPanel abortRef.p 换面；aiPanelMisc.test.ts 三案行为级（回执真源＋诊断线 false 响/true 静默）＋函数体切片钉（全文件正则被 desktopSetZoom 同形 catch 顶缸＝MUT-F6C 假绿实锤后收紧——MUT-F14B 同型教训再现）。

**F7【P3·噪声】模型框 blur 无变化也发 configure＋status**——AIPanel.tsx:445 无 dirty-check；Enter 路已收敛（R497 36§2）blur 路没收。
  - ✅ **已修（R512，2026-11-19）**：blur＝dirty-check 对 status 真值（agent.model）——无变化不发；失败重试不伤（configure 失败后 agent.model 没动，草稿仍异于它，再 blur 照发）；aiPanelMisc.test.ts 源码钉（变异：旧形回潮→红）。

**F8【P3·渲染】file_edit 内容卡展开无体量帽**——AIPanel.tsx:536-542 detail 全文＋maxHeight none；200KB 帽只守 DiffReviewCard（:586）不守内容卡；5MB 级展开＝300px 窄栏卡死。修法：同帽＋虚拟化。
  - ✅ **已修（R512，2026-11-19）**：EXPAND_RENDER_CAP=200000（DiffReviewCard 同帽）＋overCap 分支＝渲染头 200K 字＋诚实截断句（⛔ 静默截＝R376「假全文」同款病；帽内全文照旧零回归）；虚拟化未做——帽内 200K pre-wrap 可渲染、帽上有明示截断，行级虚拟化留后续轮（见 59 号档残余栏）；aiPanelMisc.test.ts 源码钉（变异：摘分支→红／帽值漂移→红）。

**F9【P3·存档】审批指路线永久残留**——AIPanel.tsx:146-151 指路线是普通 text 块落盘；应答后无人回收，重开窗满屏过期指路。参照：Claude Code 审批卡随结算态翻转。
  - ✅ **已修（R512，2026-11-19）**：approvalClient 结算广播 onApprovalSettled（fire 点＝settle.ok 应答落地，带 lastResponse；fail 不广播——「还在等」对失败脸仍是真话）；AIPanel 指路线入账（approvalId→parts 落位），结算＝原位翻已应答脸（结算即销账）；停止真杀成＝未答指路线就地翻「按拒绝结算」（approval.rs PENDING deny 真源；没杀成照旧「等待审批」⛔ 谎称已结算）；两处退订；aiPanelMisc.test.ts 五案行为级＋接线钉（变异：七刀全红）。残余：轮次收口后迟到结算不翻已存档指路线（退订边界，59 号档在案）。

### agentHost.ts

**F10【P3·路由】空 sid 错误只投最新活跃轮＝旧轮永久悬挂**——agentHost.ts:123/143（尾部＝最新）；并发轮在飞＋sidecar 启动即死＝早登记的轮等不到 done/error 无超时，spinner 挂死到手动停止。修法：空 sid 错误广播全部在飞轮。
- ✅ **已修（R510，2026-11-19）**：摘 activeRuns 登记与 latest-only 闸——空 sid error 广播全部在飞轮（迟到轮天然收不到自己的 done/error，⛔ 追补）；agentHostAbort.test.ts ③ 重写（两轮并发空 sid error 双双收口；变异验证：摘广播→③ 超时红）。

**F11【P3·类型】AgentEvent 契约缺 `old` 字段**——agentHost.ts:37-60 接口无 old，消费端 `(e as {old?}).old`（AIPanel.tsx:137），sidecar 真发（opencode-agent.mjs:177,205）。类型真源缺列＝对表纪律失守一格。
  - ✅ **已修（R509，2026-11-19）**：AgentEvent 补 `old?: string`（契约真源补列，agentHost.ts:48），`(e as {old?}).old` 收窄退役。

**F12（并入 F1）host 侧 abort 监听同病**——agentHost.ts:150-151 after-abort 注册即死；headless 轮订阅滞留＝整轮时长。
- ✅ **已修（R508，2026-11-19）**：vscodeAgentHost.run 进场即 aborted＝当场收口（不挂订阅、rpc 一发不出、resolve）；agentHostAbort.test.ts 案④（变异验证：摘闸→红）。

### threadStore.ts

**F13【P3·持久化】rootOf 瞬时失败缓存空串＝整窗持久化停摆**——threadStore.ts:56-65 catch 永不重试、:90 恒拒写、:100 恒交空；起手一拍 status 失败→本窗全部聊天不落盘、关窗即逝、零提示（只 console）。修法：失败重试＋上屏一句。
- ✅ **已修（R510，2026-11-19）**：rootOf 同笔重试一次（一拍瞬断 ⛔ 丢这笔）；两试都断＝跳过这笔＋warnPersist 广播（AIPanel 订阅闪一句——丢至少留一句）；缓存 ⛔ 钉空串（下一笔仍重试）；threadStore.test.ts 两案（变异验证：catch 钉空串→红／摘广播→红）。

**F14【P3·存档】无 version 字段**——threadStore.ts:29-33/66-76 只验 root+messages；形状演化后旧档静默灌 runtime。
- ✅ **已修（R510，2026-11-19）**：ARCHIVE_VERSION=1；读端版本闸（未来形状＝当没有——诚实清空，无 version 旧档＝v1 照灌）；upsert/delete/saveNow 三写站全落 version:1（各站独立钉）；threadStore.test.ts 一案（变异验证：摘读闸→红／三写站各摘→红）。

**F15【P3·竞窗】upsert 与 resetForRootSwap 竞窗可让旧根档复活**——:88-94 await 期间换根 removeItem→继续 write 旧根档＝刚抹的键被重建。修法：写序闸（写前再验 root）。
- ✅ **已修（R510，2026-11-19）**：双闸——世代闸（rootEpoch：挂起中的旧 rootOf 醒来即作废，⛔ 旧结果盖新缓存）＋写前再验 rootStillCurrent（upsert/delete/saveNow 三写路径）；顺刀：upsert 存档根对账（旧形 `(s?.repo.messages ?? [])` 会把他窗/旧根档 merge 进新根存档）；threadStore.test.ts 四案（变异验证：五刀全红）。

### agentContext.ts

**F16【P3·预算】深度跳过先烧 RPC；树帽按走查序裁**——agentContext.ts:82-86（8 枪先发深度判在后）、:88-91（200 帽 BFS 截尾无焦点优先；focus 段独立恒保＝主承诺不哑）。参照：Cursor 采集对活动文件置顶。

### approvalClient.ts

**F17【P3·幂等】settledIds 400 帽逐出后鬼卡复活**——approvalClient.ts:116-126/444；长会话 >400 审批后早期 id 逐出＋桥侧 2s 重投＝重挂还能点的卡（点了 NOT_FOUND 被 swallow）。修法：settled 态持久化（threadStore 已有落盘点）。

**F18（阳性备案）capped 预览＝批准后全量写入**——approvalClient.ts:96-108/476；预览帽只压预览、卡面有「点头前自己核对」明示＝自洽，防未来误把预览帽当写帽。

### CheckpointDock/CheckpointDialog/overlayStack

**F19【P3·Esc 误路由】审批卡含焦点时 Esc 同时 deny 在途审批**——overlayStack.ts:47-63（capture 相从顶找含焦点浮层 stopPropagation）＋approvalClient.ts:401（挂卡即 focus 主钮）＋CheckpointDialog.tsx:49-53：回滚审批卡在屏＋按 Esc＝**deny 被点＋对话框关不上**，回滚枪无声被拒。修法：Esc 路由按浮层栈顶归属，不按焦点归属。
- ✅ **已修（R511，2026-11-19）**：escRouteFor 纯函数——焦点落在任一在册浮层＝Esc 归**栈顶**（最新一层），⛔ 焦点所在那颗；焦点全不在册（palette/quickInput）＝null 不抢（非模态语义保留）；CheckpointDialog 进浮层栈注册（裸 document 监听留作兜底）。checkpointEscRoute.test.ts 行为级五案＋接线钉（变异四刀：MUT-F19A/B/C/D 全红）。

**F20【P3·超时】15s 假警报＋迟到 rewound 被丢＝屏幕线程与 server 会话分叉**——CheckpointDock.tsx:120-127（15s 判负）＋:62-64（迟到 rewound 丢）；大会话 revert >15s＝假警报＋线程不截枝＋后续回滚 userOrdinal 对账错位。修法：落定以事件为准。
- ✅ **已修（R511，2026-11-19）**：15s timer 只喊一声「还在等（慢回滚不是失败，落定以事件为准）」——pending/busyId 都不撤（迟到 rewound 照收：截枝/读数/存档全走）；rewound 按 cpId 对账（他枪/迟到他枪 ⛔ 冒领；cpId 缺席＝旧 sidecar 形状照收）；句换 en 键零残留（变异三刀：MUT-F20A/B/C 全红）。

### ChatPanel.tsx（休眠脸）

**F21【P3】run 不可停、卸载不退订**——ChatPanel.tsx:56-79 不传 abortSignal、off 只在 done/error 摘；关浮球＝闭包滞留到轮终（F10 悬挂则到关窗）。

**F22【P3】事件面对表落后（休眠 rot）**——ChatPanel.tsx:41 cast 缺 'opencode'、:59-70 tool_use/approval/done 全盲；与「两脸同源」注释已分叉，恢复独立路由即现形。修法：抽共用翻译件。

### 渲染/assistant-ui 集成

**F23【P3·性能】内联 components 每拍换身份＋全文 O(n²) 重解析**——AIPanel.tsx:503-514（components 字面量内联）＋dist MarkdownText（useStableProps 浅比失败→ReactMarkdown 每拍全量 re-render；`memoizeMarkdownComponents` 是导出件但未用）；长代码块流式中后段越来越卡。修法：模块级 memoize＋按块 memo。

**F24（阳性备案·安全面全绿）**——react-markdown 10.1.0 defaultUrlTransform 白名单（javascript:/data: 全剥）、无 rehype-raw、target=_blank rel=noreferrer、工具/审批卡全 textContent 口径、querySelector 拼 JSON.stringify 转义。**markdown 注入面无破口。**

**校准（阳性）**：头注 yield「全量快照即替换语义」经 dist 实读**成立**（local-thread-runtime-core.js:818+893）；ChatPanel 在统一壳不可达（CanvasApp.tsx:662 !embedded）＝休眠脸；两脸事件分发按 sid 各收各的无抢无丢。

## 乙·Rust 栈（R1-R23）

### agent.rs（三臂）

**R1【P2·协议】result 帧错误轮被折成零文案 done——失败长得像正常结束**：agent.rs:95-101 只取 is_error/usage/cost；result 错误文案、subtype（error_max_turns/error_during_execution）、structured_output、permission_denials 全丢＋前端 done 不渲染（14 号档 A21）⇒ 额度尽/断网的轮安静结束零反馈。触发：claude 臂＋配额尽。参照：Claude Code CLI 渲染失败脸＋文案。
  - ✅ **已修（R509，2026-11-19）**：result 帧错误轮翻出失败脸——subtype/错误文案/permission_denials 进 done 事件，前端 ⚠ 渲染（aiPanelDoneFace.test.ts：失败脸四案＋变异两刀）。

**R2【P2·协议·核对项】claude 装配缺 `--verbose`——官方约束「print 模式 stream-json 必配」**：agent.rs:629-637 无该旗；AGENT_PRODUCT_GAP:13 自认翻译层「静态推断未实测」＝**claude 臂从未真机 E2E**。若本机 CLI 仍强制＝每轮起手即死＋报错句指路 PATH（误读成安装问题）。修法：装配补旗（对新版无害）＋真机一发核对。
  - ✅ **已修（R509，2026-11-19）**：装配补 `--verbose`（print 模式 stream-json 官方必配旗）；真机 E2E 核对挂起——本机无 claude CLI，文档级闭合（AGENT_PRODUCT_GAP 注记在案）。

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

**R14【P2·审批档同枪不同尺】opencode 臂项目内 bash/edit/write 全 allow**：opencode-agent.mjs:358-366 内嵌 permission＝edit/write/bash:'allow'＋仅 external_directory/doom_loop 'ask'；agent.rs:229-233 设计注在案。对照同仓：claude gated 臂摘 Bash 整颗（agent.rs:205）＋桥面 sys.exec 过 T3（默认关）＋HITL 卡＋账。病理：选 opencode＝工程内 shell 零事前人审、零 .vv 审计行（原生工具不走桥）、快照网不兜（只有影子检查点）——**注入（R8）→执行直达，只有 doom_loop 启发式一道**。修法（最低）：bash 改 'ask' 或读 `verilogViz.agent.allowShell` 折进注入档。参照：Claude Code 默认每条 Bash 问询；Cline 逐工具 auto-approve 默认全关。
  - ✅ **已修（R509，2026-11-19）**：注入档 bash 默认 'ask'（每枪审批浮卡）；工程开关 `verilogViz.agent.allowShell` 开了才 'allow'——spawn 前读 get_config 下传 `--allow-shell`，类型皮同步（源码钉＋变异两刀）。

**R15【P3·资源】roles Map 只增不灭**：opencode-agent.mjs:118/125/283——resetRound 不清 roles；几百轮长会话缓涨万条级。修法：与 diffs 同生命周期。

### approval.rs

**R16【P3·毒锁恢复半脸】N6 修了请求侧、回执侧三处仍在 Err 上硬败**：approval.rs:259-264 resolve_choice `Err(_) => false`（人点允许每枪返回 false＝NOT_FOUND 假话）、:279-281 deny_all `return 0`、:270 pending_count 同款。毒一次＝审批应答静默失效直到重启，两头无一句原因（正是 N6 要防的那族）。修法：一行统一 `unwrap_or_else(|p| p.into_inner())` 三处。
  - ✅ **已修（R507，2026-11-19）**：三处 into_inner 落刀，毒锁测试进 mcpserver.test.rs（毒一次→当场恢复，两头有话）。

**R17【P3·重投边界】2s 重投整包重发＋diff 预览挂起期不重算**：approval.rs:182-191（事件体一次性构造，diff 卡时算好）＋:200-203（每 2s 原样重发至 540s）＝单卡 ≤270 拍 ≈54MB 事件流量；实质角＝**9 分钟人答窗里盘上文件已变，人批的是卡时刻旧 diff**（批后另读盘留快照＝盘安全，但卡面所见与落盘所盖可分叉——R491 四态「卡面诚实」的时间维漏格）。修法：节流或应答时重算。
  - ✅ **已修（R509，2026-11-19）**：两支全落——重投节流（首段 2s×8 拍罩 boot 竞态，其后退 30s——540s 窗 ≤26 发，旧形 ≤270 发）＋应答时重算（write_diff_preview 与卡时刻 shown 比对，对不上现盘 ⇒ STALE_APPROVAL 拒落笔，新码五处登记）。

**R18【设计注·A12 扩展位】verdict 域现状与 per-tool 记忆落点**：verdict 词表＝allow/deny/session/permanent（resolve_choice:256 词表门）；扩展＝choices 加 session_tool/permanent_tool 两词（三选一卡机制现成）＋记忆表照 OUTSIDE_SESSION 同构（mcpserver.rs:2159-2182）＋判读位在 handle_line_inner:4720 needs_approval 处先查记忆再弹卡；**边界钉死**：记忆只豁免静态 requiresApproval，工程外三档闸/灾难黑名单/契约加严⛔ 可被记忆越过（否则「永久允许写 a.v」漂移成「永久允许工程外写」）。

### agent_checkpoint.rs

**R19【P3·回滚面】restore_from_tree 半途失败＝混合工作树＋「没动成」话术失真＋安全 sha 不指路**：agent_checkpoint.rs:185-188 checkout-index 中途失败（Windows 独占锁）＝已盖一半留盘；失败脸「没动成」（agent_oc.rs:725-731）不承认半盖；回滚前现文保全（pre-rewind safety sha agent_oc.rs:806-821）已在名册——失败句不点名它。修法：失败句点名 safety sha（一步退回点头前）。核过无患：.vv 双道排除保证影子链与快照网不互踩。
  - ✅ **已修（R509，2026-11-19）**：半盖诚实脸三臂——同步支 rewind_half_fail（承认「可能已盖一半」＋点名第 N 号保全 sha＋「再发一次『仅代码』回滚＝一步退回点头前」）＋读线程落定支 reader_restore_error_face（both 点名保全名册项、session 点名挂账树 T0——⛔ 编不存在的名册退路）；PendingRestore 增 safety 字段两支接线；补偿账行 note 同步承认半盖（变异三刀）。

**R20【P3·两套账撞面】.vv/undo-edit 撤销包跨 rewind 存活无对账**：撤销包在 .vv/undo-edit/<batchId>/（双道排除＝永不进影子/恢复）——rewind 后旧包原样留盘，stale 判据只有「包不在」；回滚→点撤销＝「回滚态×撤销态」杂交盘面。修法：undoEdit 落笔前对账 batchId 时间戳 vs 名册最近 rewound，或 rewind 时清包。
  - ✅ **已修（R507，2026-11-19）**：取「rewind 时清包」那支——rewind 真回滚清 undo-edit 包（桌面 only；「回滚态×撤销态」杂交盘面闭合），消费端仍留「包不在＝NOT_FOUND」stale 判据。

### mcpserver.rs（agent 身份逐颗核）

**R21【P2·路径逃逸·读面】res.readProjectFile 家族无 junction 闸＋fs.copyPath(mcp) 与 rpc 孪生闸分岔**：读面全走词法闸（res_read_project_file:3105-3127 api_rel→join→read；RT-21 凭据闸 :3110 按请求名判）；fs_copy_path_tool:2838-2845 词法——而 rpc 孪生 protocol.rs:8743-8745 **两道 refuse_link_escape 都挂**＝同颗工具两壳两闸（05-P2-1 家族普查只清了写面）。病理：工程内 junction 指根外→读面把工程外任意文件读进 agent 上下文＋凭据名册别名化绕过；claude 臂网络出口被压死，**opencode 臂 webfetch 不在任何摘除名单**＝读→外送两跳全免卡（与 R14 拼成完整链：下载工程→注入→读外→送外，全程零卡）。修法：读面入口加 refuse_link_escape 只读支（protocol.rs:7447 签名现成）。
  - ✅ **已修（R509，2026-11-19）**：读面四颗补 refuse_link_escape 只读支（junction/symlink 指根外＝BAD_REQUEST）；根内链接照过、copyPath 无预检承诺不破；读面四刀变异全咬。

**R22【P3·超时收口】sys.exec/runTests 到点只 kill cmd 本体不收树**：run_shell:5717-5721 kill cmd.exe，孙辈不在杀程（无 Job Object）——超时回包 timedOut 后子进程组继续跑。修法：spawn 后套 assign_kill_on_close_job＋terminate_tree。
  - ✅ **已修（R509，2026-11-19）**：spawn 后套 assign_kill_on_close_job＋到点 kill_exec_tree（TerminateJobObject 整树点名，孙辈在内）——sys.exec/sys.runTests 两支一颗主人两消费方；真进程行为尺（cmd→ping 孙辈押管道实证位）＋源码钉＋变异三刀（mcpserver.test.rs）。

**R23【P3·协议押注·核对项】`--disallowedTools` 变参语义单一押注**：agent.rs:638-644 五颗工具名作为五个独立 argv 元素；:204 注自证「收空格分隔串」——若本机 CLI 实收逗号串单值则只有 Edit 生效，**MultiEdit/Write/NotebookEdit/Bash 照常武装＝gated 静默 fail-open**。与 R2 同一发真机可双证（system.init 帧的 tools 清单直接可读——该帧现被 :103 吃掉）。
  - ✅ **已修（R509，2026-11-19）**：官方文档定谳——`--disallowedTools` 空格分隔变参＝既有五元素 argv 写法正确，fail-open 押注解除；真机 system.init 双证与 R2 同发挂起（本机无 claude CLI）。

- 核过无患简报：闸序四道齐（surface→grants→required→类型→审批 handle_line_inner:4644-4742）· fs 写面五闸齐 · fs.createFile 无内容参数（注入面不成立）· runTests filter 白名单＋禁 `-` 头（cmd 元字符零在场）· sim.* canvas ack 帽 · 巨帧 RT-13 · 审批 bypass 族全仓 grep dangerously 零命中。

## 修复排期建议

1. **F1（P2·取消竞态）**：aborted 检查前置——一颗改三症状（F1/F12/无头执行）
2. **R2＋R23（真机一发双证）**：claude 臂首次真机 E2E——--verbose＋变参旗标＋result 文案三颗同判
3. **安全两刀（R21＋R14）**：读面只读支闸＋opencode 注入档 bash 收口——成链攻击路径各自独立可修
4. **配对真源（F2/F3/F4）**：toolCallId 单一配对＋错误单通道
5. **P2 其余**：R1 result 错误文案 · F2/F3 · R14 · R21
6. **P3 归批**：R16/R17（审批链一行修）· F13/F15（threadStore）· F19/F20（检查点 UI）· R19/R20（两套账对账）· A39/R9/R22（Job Object＋watchdog 同一主人三处落）
