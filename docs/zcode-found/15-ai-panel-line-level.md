# 审查⑮：AI 面板逐行级续审——前端链＋Rust 栈（只读深度审查）〔R509-R514 施工消化后现役版〕

- 审查快照：首审 HEAD `ee5e6df`（2026-11-19）· **本版更新：R514 后存活核对（2026-11-20）**——在岗代理已把本档 47 条中的 **32 条施工销账**（R507-R514 八批，批号见下方销账台账；R514 收掉甲组末三颗 F16/F17/F23——甲组开放条清零）；主控抽验六处修复真实性全部属实（F1 前置闸 AIPanel.tsx:226-251 · R21 读面四枪闸 mcpserver.rs:2846/3124/3194/3740 · R14 bash 默认 ask sidecar:371 · R22 terminate_tree_and_wait mcpserver.rs:5713 · R1 失败脸 agent.rs:97-99 · 配对真源 pendingToolIndex:98）
- **本版更新②：R533 销账注记（2026-11-22）**——在岗代理已把乙组 **R3/R4 两颗（NDJSON 纪律批）施工销账**（R533 一批一提交 `7b7f1e6`，变异四刀全红全还原净；施工档＝wb-found 80 号）：读循环退役 `reader.lines()` 的 `Err(_) => break`（坏字节折 U+FFFD 续读），`MAX_AGENT_LINE`＝1MB 帧帽（与 mcpserver::MAX_LINE 同纪律，过帽说破丢弃后续帧照读）＋BOM/CRLF 对齐；顺手修 r527lifecycleBatch X11 跨午夜假红（时区日界）。**乙组开放 10→8（R5-R8/R11-R13/R15 在册）**
- **本版更新③：R534 销账注记（2026-11-22）**——在岗代理已把乙组 **R5/R6 两颗（生命周期批）施工销账**（R534 一批一提交 `10e0c44`，变异四刀全红全还原净；施工档＝wb-found 81 号）：CURRENT/LAST_CLAUDE_SESSION 改**按根分槽**（`Mutex<Vec<(PathBuf, T)>>`＋`picked_at(root)`/`claude_resume_sid(slots, cwd)` 纯判据＋`set_config(root, args)` 换签名——同进程换根互顶/跨根 `--resume`/picked 跨根污染三脸齐闭）；prompt 帽 `prompt_arg_cap()`（Windows 30_000 字）＋`cap_prompt_arg`（chars().take() 截＝CJK 码点边界安全，✂ emit 说破）＋`spawn_failure_hint` 按错误类别说真话（NotFound→PATH／206→32K 按真因／else 报类别＋码）。**乙组开放 8→6（R7/R8/R11-R13/R15 在册）**
- **本版更新④：R535 销账注记（2026-11-22）**——在岗代理已把乙组 **R7/R8 两颗（翻译保真批）施工销账**（R535 一批一提交 `8a42153`，变异四刀全红全还原净；施工档＝wb-found 82 号）：翻译表保真角四角（thinking→💭 text／system 分 subtype／parent_tool_use_id→parentToolUseId／%TEMP% 桥配置档每轮一颗＋两处收档）＋选区围栏动态加长 `fence_for`/`fenceFor` **双壳同修**（CommonMark 同款纪律——正文含 ``` 即破围栏的注入面闭，aider/bypass 姿态直达脸随刀拆除）；f1 旧案随刀翻新（thinking 旧口径→💭 新口径）。**乙组开放 6→4（R11-R13/R15 在册）——注入结构面全清**
- **本版更新⑤：R536 销账注记（2026-11-22）**——在岗代理已把乙组 **R11/R12 两颗（agent_oc 竞态批）施工销账**（R536 一批一提交 `3a5f5bf`，纯 Rust 批零 TS 改动，变异四刀全红全还原净；施工档＝wb-found 83 号）：**R11** ordinal 预占＝新纯函数 `reserve_ordinal`（读数＋进一＋last_sid 认领一把锁一步——claim_pending_restore「查空＋占位一步」同款纪律），run 里 OC 锁整个包住、压在秒级 shadow_commit 之前，写成功后的二次进一（撞号源）整段摘除——双轮落窗同 ordinal 两检查点＋last_sid 后写盖先写（空 sid 事件回填错窗串窗）两脸齐闭；**R12** roster 形状坏与缺席不同折＝新 `roster_from_ready`（缺席＝serde default 空——老 sidecar ⛔ 当错误喊；形状坏＝Err 臂照 sidecar parseProviderRoster 正本口径交回：空名册＋models_error 如实带原因），读线程 ready 臂换吃。摸底新观察**登记 R25**（重启续会话后 prompt_count 归零 vs server 消息续存断层——sidecar 侧配合与 R13/R15 同批做）。**乙组开放 4→2（R13/R15 在册）**
- **本版更新⑥：R537 销账注记（2026-11-22）**——在岗代理已把乙组 **R13/R15/R25 三颗（sidecar 批）施工销账**（R537 一批一提交 `91d8a0f`，5 文件 +175/−9，变异五刀全红全还原净；施工档＝wb-found 84 号）：**R13** permission.replied 结算不认＝本仓 opencode.exe（1.19.5）二进制 rg 证据修正（1.19.5 无 permission.updated；问询＝asked 21 处、**结算＝replied 14 处** schema `{sessionID, requestID, reply}`）——旧译 replied 落旁观者吞 ⇒ 别家答了/超时结算后 pendingPermissions 名册滞留已答 id ⇒ abort 收尸白拒 404；修＝翻译臂 replied→内部信号 `permission-settled`（带 requestId），主循环拦下销账后 continue（⛔ 进 emit ⛔ 产卡），asked/updated 问询臂照旧（updated＝老版本兼容臂）；**R15** roles Map 只增不灭缓涨＝`roles.clear()` 进 resetRound（时序安全：本轮 message.updated 总先于 part.updated）；**R25** 重启续会话断层＝sidecar 新 `countUserMessages`（与 pickRevertUserMessage 同一 user 判据）＋恢复会话现读＋ready 行带 `userMessageCount`，Rust 新 `prompt_count_from_ready`（缺席/非数＝None——老 sidecar 兼容 ⛏ 当 0 回拨覆盖现账）＋读线程 ready 臂回拨（pid 对上才动）。**乙组开放条清零（3→0）——sidecar 翻译完备性/资源小件全清；台账 40→43**
- 口径：**绝对只读**（本档由主控按在岗代理销账注记重构——已修条目按用户令**删去正文、只留批号**）；dist 实读版本＝@assistant-ui/react 0.15.32 / @assistant-ui/core 0.3.32 / react-markdown 10.1.0
- **现役总量：开放 0 条（乙组开放条清零——R13/R15/R25 均于 R537 销）＋处方/设计注 3（R9/R10/R18）＋阳性备案 2（F18/F24）**；已修销账 43 条（**P2×7 全清**——F1/F2/F3/R1/R2/R14/R21 全落刀）

## 销账台账（43 条，R507-R514＋R533-R537）

| 条 | 批次 | 条 | 批次 |
|---|---|---|---|
| F1 | R508 | R1 | R509 |
| F2/F3/F4 | R509 | R2 | R509 |
| F5/F6/F7/F8/F9 | R512 | R14 | R509 |
| F10/F11/F12 | R508-R510 | R16 | R507 |
| F13/F14/F15 | R510 | R17 | R509 |
| F19/F20 | R511 | R19 | R509 |
| F21/F22 | R513 | R21/R22/R23 | R509 |
| F16/F17/F23 | R514 | R3/R4 | R533 |
| R5/R6 | R534 | R7/R8 | R535 |
| R11/R12 | R536 | R13/R15/R25 | R537 |

（销账明细原文见 git 历史 d4f8849 版 15 号档；每条销账均带行为级/变异验证钉——施工纪律在案。）

## 总评（R514 后现役判断）

- **原两处最脆已收口**：取消竞态（F1 前置闸两道＋生成器抽导出供行为尺）与配对键（toolCallId 真源＋错误单通道）；claude 臂三颗协议押注（--verbose/变参旗标/result 失败脸）已按官方文档闭合，**真机 E2E 仍欠一次**（本机无 claude CLI——AGENT_PRODUCT_GAP 注记在案）。
- **现役剩余面（甲组开放条已清零——F16 采集预算/F17 settled 持久账/F23 渲染恒定身份三颗均于 R514 销账；乙组 R3/R4 已于 R533 销、R5/R6 已于 R534 销、R7/R8 已于 R535 销、R11/R12 已于 R536 销、R13/R15/R25 已于 R537 销——注入结构面＋sidecar 翻译完备性/资源小件全清）**：两套账对账（undo-edit 包跨 rewind——R507 重构撤销面时已建单槽台账，对账半刀在册）。
- **安全面现读**：R14 收口（bash 默认 ask＋allowShell 开关）＋R21 四枪读面闸落地后，上一轮登记的成链攻击路径（注入→读外→送外）已断——claude 臂网络出口被旗标压死、opencode 臂 bash 进卡、读面出不去；R8 选区围栏动态加长（R535）后注入结构面在 aider/bypass 姿态下的直达脸也随刀拆除。

## 甲·前端链（开放条清零——仅余阳性备案 F24）

**F24（阳性备案·安全面全绿）**——react-markdown 10.1.0 defaultUrlTransform 白名单（javascript:/data: 全剥）、无 rehype-raw、target=_blank rel=noreferrer、工具/审批卡全 textContent 口径、querySelector 拼 JSON.stringify 转义。**markdown 注入面无破口。**

**校准（阳性）**：头注 yield「全量快照即替换语义」经 dist 实读**成立**（local-thread-runtime-core.js:818+893）；ChatPanel 在统一壳不可达（CanvasApp.tsx:662 !embedded）＝休眠脸；两脸事件分发按 sid 各收各的无抢无丢。


## 乙·Rust 栈（处方 R9/重复标注 R10/设计注 R18——开放条清零）
**R3【P3·NDJSON】stdout 非 UTF-8/读错＝整轮静默截断** ✅（R533 销）——读循环退役 `reader.lines()` 的 `Err(_) => break`（一个坏字节跳出读循环、管道 drop 反噬 EPIPE、退出码 0 还折「成功 done」）；新 `read_ndjson_line`（fill_buf 按块扫 `\n`）＋`String::from_utf8_lossy`——坏字节折 U+FFFD 续读、前文无损；真 I/O 错仍 break＝管道真断归 close 兜底取真 status 报；EOF 半行也交一行（旧 `lines()` 最后行行为保持）。

**R4【P3·NDJSON】超长单行无帧帽、BOM 无对齐** ✅（R533 销）——`MAX_AGENT_LINE`＝1MB（与 mcpserver::MAX_LINE 同纪律）：帧帽在**累计时**生效（fill_buf 按块累计，过帽即转丢弃模式只记账不存字节——峰值内存恒 ≤ 帽＋读缓冲），过帽行说破丢弃（带丢弃字节账）、后续帧照读（「连接照活」同款）；行首 BOM（U+FEFF）剥（旧形 BOM 行解析失败折 text 上屏冒充回答）、`\r\n` 都剥。

**R5【P3·生命周期】CURRENT／LAST_CLAUDE_SESSION 进程级单槽** ✅（R534 销）——两槽改**按根分槽**（`CURRENT: Mutex<Vec<(PathBuf, AgentConfig)>>`＋`LAST_CLAUDE_SESSION: Mutex<Vec<(PathBuf, String)>>`——Vec 而非 HashMap：const 静态初始化撞 1.77 MSRV）：新 `picked_at(root)`＋`claude_resume_sid(slots, cwd)`（根等＋非空过滤）纯判据；`set_config` 签名改 `set_config(root, args)`（protocol.rs:9973 同步改；拒单臂在动槽前 return＝「半个配置」旧闸不动）；捕获臂 retain+push `(cwd.clone(), found)`；effective 改 `effective_with(picked_at(root), root)`。分槽键＝工程根（agentHost.ts:141 每轮 `newSessionId()`——panel sid 每轮新造当链键会杀 F3 resume）；同根双窗单进程不可达（单窗 app）——留档注记，真修需 RPC 带窗标识。

**R6【P3·生命周期】prompt 无长度帽→Windows argv 32K 上限 spawn 失败** ✅（R534 销）——新 `prompt_arg_cap()`（windows 30_000／else 1_000_000）＋`cap_prompt_arg(prompt, cap)`（chars().take() 截＝CJK 码点边界安全，尾带说破句）；run 里 prompt 组装后接帽、thread 内 ✂ emit 上屏说破（⛔ 悄悄截）；新 `spawn_failure_hint(e)` 按错误类别说真话（NotFound→PATH 指路／raw_os_error 206→「命令行超 Windows 32K 上限」按真因说／else 报类别＋码）；spawn Err 臂改 `format!("启动 agent 失败: {e}——{hint}")`。

**R7【P3·协议保真】翻译表三处保真角＋临时档不回收** ✅（R535 销）——四角齐闭：①thinking 块→`💭 {思维链}` text 事件（redacted_thinking 照旧吃——无可读正文 ⛔ 编内容）；②system 帧分 subtype（init＝自举照旧吃〔sid 翻译前已捕〕；非 init subtype〔compact_boundary 等〕＝轮中事件报 `⋯ claude 系统事件（{subtype}）` text 点名；缺 subtype 吃；user＝tool_result 载体照旧吃——结果卡翻译是后续刀）；③assistant 帧 `parent_tool_use_id`（Task 子代理归属）随行译成 `parentToolUseId` 纯加法键（不译＝子代理输出无主）；④`claude_mcp_config_path()` 每轮一颗（pid＋trace_id——旧形 `{pid}.json` 同名重写＝并发轮互覆且永不删＝TEMP 积尸）＋`claude_mcp_args` 换 `(args, Option<PathBuf>)` 形＋wait 后/spawn 失败两处 `remove_file` 收档。

**R8【P3·注入结构面】现场块选区 ``` 围栏无逃逸** ✅（R535 销）——动态围栏 `fence_for`/`fenceFor`（比正文里最长反引号连跑长 1，至少 3——CommonMark 同款纪律；正文逐字在内 ⛔ 转义/改写）**双壳同修**（agent.rs＋sidecar/opencode-agent.mjs 正本——F4 镜像纪律，对拍＝contextBlock.test.ts × cargo r8 案）：正文含 ``` 即破围栏的注入面闭（aider/bypassPermissions 姿态的直达脸随刀拆除）。

**R9【A3 处方细化】三臂 watchdog 落点**：挂点 agent.rs:730（spawn 后先套 `process::assign_kill_on_close_job`＝一并兑现 A39，再起 watchdog 线＋读循环每行拨表）；软帽＝无输出 300s 且 `approval::pending_count()==0`（审批感知——挂着卡等人是合法静默）；硬帽 30min；收口＝Job terminate 整树＋emit error。侧证：540s fail-closed 已在（approval.rs:31），帽须＞540s×2。
**✅ R547 销（2026-11-22，`74a1221`，处方全数照单施工）**：Job 挂载（A39 兑现）＋watchdog 三臂（软帽 300s 审批感知／硬帽 30min 无条件／收口 terminate_tree_and_wait 整树＋emit error）＋读循环每行拨表＋tripped 拦 close 兜底双发＋done/finished 终态拍收手（finished 压 wait 后＝防护无空窗）。帽自洽 300s<540s<1800s（测试断言钉死）。尺＝watchdog_verdict 纯函数八臂＋wiring 六钉；变异三刀全红全还原净。施工档＝wb-found 94 号。**watchdog 实战首验未发生**（判据＋钉到位，真挂死首例留观察）；非 Windows 无 watchdog（Job 是 Windows 面，平台门注记）。

**✅ 对账（2026-11-22·R541 后）**：处方**未实施仍有效**——claude 臂现读无 Job Object、无 watchdog（挂死只能用户手停），处方价值不变。机制引用全数现读成立：`assign_kill_on_close_job` 在 process.rs:57（agent_oc.rs:247 sidecar 臂同款已用——claude 臂照抄即可）、`pending_count()` approval.rs:286、540s 侧证 approval.rs:31 恰确（软硬帽大小关系 300s<18min<30min 自洽）。行号漂移重钉：挂点 spawn 现读 **agent.rs:1002**（thread::spawn :952、NDJSON 读循环 :1019-1060——「每行拨表」落点现成，R3/R4 读行纪律已在）。

### agent_oc.rs（opencode 臂）

**R10【05-P2-3 时序补全·重复标注】write_locked 锁死的具体时序**：sidecar stdin 读者注册在 waitServerReady(30s)＋会话建/恢复＋名册(4s) 之后＝冷启动最长 ~45s 无消费者；prompt＋现场块 >64KB 管缓冲（prompt 无帽 R6）时 agent_oc.rs:426 write_all 阻塞持 OC 锁——期间审批应答/停止钮/models/checkpoints/下轮 ensure 全堵。修法照 05 号档（term.rs:469 先取柄后写）。

**R11【P3·竞态】run() 两次取锁夹秒级 shadow_commit＝双窗 ordinal 撞号＋last_sid 串线** ✅（R536 销）——ordinal 预占：新纯函数 `reserve_ordinal`（**读数＋进一＋last_sid 认领一次成形**），run 里 OC 锁整个包住、压在秒级 shadow_commit（git 全仓 add）之前；写成功后的二次进一（撞号源）整段摘除；写失败＝write_locked 清单例，烧掉的号随实例走（下一轮 ensure 重建计数归零——不残留漂移）；认领即时（写还没发生就已是本轮的——sidecar 启动期空 sid 错误族有主，r423 病形不复发）。

**R12【P3·吞错】roster 形状坏与缺席同折** ✅（R536 销）——新 `roster_from_ready`（缺席＝serde default 空——老 sidecar 不带这段 ⛔ 当错误喊；形状坏＝Err 臂照 sidecar parseProviderRoster 正本口径交回：空名册＋models_error 如实带原因〔「名册段形状不认（按空名册继续）：{err}」截 200 字〕），读线程 ready 臂换吃（旧形 `unwrap_or_default` 整段折默认＝「读坏了」屏上装「没读过」）。

**R25【P3·竞态·R536 摸底新观察】重启续会话后 prompt_count 归零 vs server 消息续存断层** ✅（R537 销）——sidecar 新 `countUserMessages`（与 pickRevertUserMessage 同一 user 判据——m.info.role === 'user'）＋恢复会话现读 GET /session/:id/message＋ready 行带 `userMessageCount`（读失败＝0＋如实念一句）；Rust 新 `prompt_count_from_ready`（在场＝Some 回拨源；缺席/非数＝None——老 sidecar 兼容 ⛏ `unwrap_or(0)` 当缺段回 0 覆盖现账，反向钉钉死）＋读线程 ready 臂回拨 `s.prompt_count = n`（pid 对上才动——别家单例的账 ⛏ 碰）。

### sidecar/opencode-agent.mjs

**R13【P3·翻译完备性】permission.replied（1.19.5 结算真名）不认＝pending 名册滞留已答 id** ✅（R537 销，**证据修正**：原记「permission.updated（1.19.5 settle 形）」经本仓 opencode.exe 1.19.5 二进制 rg 修正——1.19.5 里没有 permission.updated；问询＝permission.asked 21 处、**结算＝permission.replied 14 处**，内嵌 schema `{sessionID, requestID, reply}`）——翻译臂 replied→内部信号 `permission-settled`（带 requestId；requestID 缺席＝空信号 ⛔ 产卡），主循环拦下 `pendingPermissions.delete` 后 continue（⛔ 进 emit——结算不是问询 ⛔ 产卡＝「已答问询」冒出点不动的浮卡）；asked/updated 问询臂照旧（updated＝老版本兼容臂，1.19.5 不发它）。外部结算后我方屏上尸卡不撤（approval::resolve NOT_FOUND 既有兜底堵死「点尸卡落地」；撤卡需新事件型，成本收益不配——留档注记）。

**R15【P3·资源】roles Map 只增不灭** ✅（R537 销）——`roles.clear()` 进 resetRound（与 seenToolCalls/pendingEdits/lastTextByPart/diffs 同生命周期）；时序安全＝本轮 message.updated 总先于 part.updated 到（server 先建消息再发 part），轮首清不清掉本轮的账——几百轮长会话 messageID→role 缓涨面闭。

### approval.rs

**R18【设计注·A12 扩展位】verdict 域现状与 per-tool 记忆落点**：verdict 词表＝allow/deny/session/permanent（resolve_choice:256 词表门）；扩展＝choices 加 session_tool/permanent_tool 两词（三选一卡机制现成）＋记忆表照 OUTSIDE_SESSION 同构（mcpserver.rs:2159-2182）＋判读位在 handle_line_inner:4720 needs_approval 处先查记忆再弹卡；**边界钉死**：记忆只豁免静态 requiresApproval，工程外三档闸/灾难黑名单/契约加严⛔ 可被记忆越过（否则「永久允许写 a.v」漂移成「永久允许工程外写」）。

**✅ 对账（2026-11-22·R541 后）**：设计注**未实施仍有效**——session_tool/permanent_tool 仍不在词表＝扩展位仍空。引用现读核验：词表 allow/deny/session/permanent 在 **approval.rs:272**（resolve_choice :271 词表门——原记 :256 漂 15 行）；OUTSIDE_SESSION 记忆表 **mcpserver.rs:2159-2181**（原记 2159-2182 仍准）；判读位 handle_line_inner 现读 **:4636**、needs_approval 赋值 **:4742**（原记 :4720 漂 ~22 行——机制引用不变，「先查记忆再弹卡」落点即此格）。边界钉死条款与 OUTSIDE_SESSION 三档闸的现结构仍自洽。

### agent_checkpoint.rs

