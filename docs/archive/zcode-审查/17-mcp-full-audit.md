# 审查⑯：MCP 面全量逐颗审计（只读深度审查）

- 审查快照：分支 `agent` · HEAD `cc665bd`（R513+）· 2026-11-19
- **本版更新：R515 销账注记（2026-11-20）**——在岗代理已把本档 **M1/M2/M3/M5 四条 P2 施工销账**（R515 一批一提交 `5bfb0a7`，变异 14 刀全红全还原；施工档＝wb-found 62 号）：①简报表相关行 ⚠→✅；②发现清单四条收账留批号；③「最脆一环」段注记。余 M4/M6/M7/M8/M9 五条 P3 在册
- 口径：**绝对只读**（在岗代理在飞不受扰）；本档是 14/15 号档 AI 链审查的 **MCP 面下一层**——14/15 号档做面级/关键工具级，本档做 **74→76 颗名册一颗不漏的逐颗审计**＋协议层＋两壳镜像对账；防重复基线＝14 号档 A1-A40、15 号档 R1-R23 现役版、05 号档 P1-1～P3-10、04 号档 A-2/B-1/B-4/C-4 只标「重复」不展开
- 方法：mcpserver.rs 6058 行全文逐行＋protocol.rs/gates.rs/approval.rs/audit.rs/snapshots.rs/rollback.rs/canvas_ack.rs 关键实体＋两壳（dispatch.ts 1001 行、toolsDomain/toolsFs/toolsShell/toolRegistry、desktop.ts 544 行）对账＋apiRequired.json/agentBackends.json 现算核对；每颗五问（①实参校验 ②confinement ③审批档 ④错误面 ⑤审计账）

## 首要名册事实

**名册已从 74 长到 76**：`grep 'id: "'` 实数 **76 颗**（R507 新落 circuits.editGraph＋circuits.undoEdit）；静态 requiresApproval **13 颗**（基线 11＋这两颗）。三处锁现算全咬合：注册表 76＝shared/apiRequired.json `mcp` 段 76＝`mcpArgTypes` 段 76＝契约 `vv-api.defaults.json` mcp 面 76/92。分发面闭合：41 颗直调臂＋35 颗 write_tool 臂（mcpserver.rs:4793-4863 or-list）＝76，无「在册而无臂」。

## ① 76 颗逐颗简报（五问）

### sys 族（9）

| id | 结论 |
|---|---|
| sys.describeTool | ✅ tool 必填＋预演同尺（gates::probe）；词表外 surface 回落并如实 surfaceFallback；每枪落账 |
| sys.listTools | ✅ 零参；surfaces/requiresApproval 吃生效契约（ⓘR200 病已修）；userRegistry 段现读 |
| sys.readAudit | ✅ date 两形归一＋形状拒、limit clamp(1,200)；C6 验签 bad 行不上桌；integrity 三态 |
| sys.selfCheck | ✅ 账段全档读（8MB roll 帽兜）；丢账/读不动三态进 findings；probe 条件支合法缺席 |
| sys.ping | ✅ 零参；bridge 脸诚实（skipped/pipeInstance nonce 门牌） |
| sys.getStatus | ✅ 零参；桌面读法在册（lastCompile null/checkpoints[]＝真话） |
| sys.ctxSnapshot | ✅ 三面上行真值折入，全字段可 null；写目标仍须显式实参 |
| sys.exec | ✅（R515 M2/M3 销）：类型闸✓、allowShell 前置闸✓、120s 帽＋Job 整树收（R22）✓、C7 预落账✓、命令指纹 C8✓；RT-08 浅防线已两壳对齐＋串集补 `.vv/api` 第三串（桌面 mcpserver.rs:5741＋扩展 toolsShell.ts:101） |
| sys.reloadHost | ✅ 零参、HITL、预落账、750ms 垫片回包先走 |
| sys.runTests | ✅ suite 枚举、filter 字符集白名单＋分词拒 `-`＋RT-08 三串（R515 M3 补 `.vv/api`）、300s＋Job 收树、无 rollback（诚实） |

### fs 族（14＋2 读面）

| id | 结论 |
|---|---|
| fs.writeTextFile | ✅ 五道闸（integrity/2MB/父目录/链接逃逸 alias_gate/UTF-8 往返）＋快照＋HITL＋STALE 重算＋diff 预览四态；⚠ 小病 M9 |
| fs.appendTextFile | ✅ 同上五道＋APPEND_GATE 全局锁串行＝并发零丢失；帽按追加后总长；非幂等已在卡说明 |
| host.copyToSandbox | ✅ 实参两段式先验后写；⚠ 名字恒补 .djs＋refuse_link_escape 在场，但同 M1 家族缺 integrity 闸（.git/x.djs 类惰性落档，危害低） |
| host.setDocBindings | ✅ doc 走表主人；config-write 免卡＝契约档 |
| bindings.materialize | ✅ doc 必填；config-write 免卡＝契约档 |
| host.saveExportFile | ✅（R515 M1 销）：免卡保留，但 refuse_excluded_dirs（.git/.vv/undo-edit/cache）＋TEXT_WRITE_CAP 字节帽两壳同批（protocol.rs:2048-2053＋dispatch.ts:359-395） |
| host.importLegacyData | ✅ HITL＋RT-05/06 货单全量进票＋H3 多段键跳过点名；⚠ 与 M1 同缺 integrity 闸（有卡兜底，降一档） |
| host.listSnapshots | ✅ api_rel 词法闸；slot present 逐颗验；index/unreadable 分说 |
| host.restoreSnapshot | ✅ HITL＋diff 预览＋STALE 重算＋TOO_LARGE/两说 NOT_FOUND；⚠ 重复：rollback.rs:79 无 junction 闸＝05-P3-10 在册 |
| host.openDoc | ⚠→M7：卡写「.djs」而 open_doc_rel_of 不查扩展名；is_file 跟链接＝越根存在性探针（**R515 M5 半销**：junction 闸已挂 protocol.rs:654，探针半收口；.djs 判仍在 M7） |
| host.jumpToSource | ✅（R515 M5 销）：junction 闸已挂（protocol.rs:2330 refuse_link_escape 读面）——工程外目标起不动 |
| host.setConfig | ✅ HITL＋写面名册验（VALUE_REJECTED 带 why）＋JSONC 保形＋坏档拒写；注：agent.allowShell 在写面名册内＝一张卡自开逃生舱开关（每 exec 仍各自卡，备案） |
| host.initProject | ✅ 零参常量路径、幂等不覆、免卡有先例 |
| fs.rename/move/delete/duplicateFile/duplicateFolder/createFile/createFolder/import | ✅ 八颗全过 outside_gate（词法＋父链 canonicalize＋disaster 黑名单＋三档卡）；跳目录闸全在落笔前；fs.import RT-33① 逐颗过卡✓；⚠ root_rel_of 前缀折病（M9）波及 uri/src/destDir |
| fs.copyPath | ✅ R21 读面闸在场（mcpserver.rs:2846）；无在场预检＝卡面承诺一致 |
| fs.revealInOS | ✅（R515 M5 销）：junction 闸已挂（protocol.rs:2154）——工程外目标亮不出 |

### res/compile/bindings/project 读面族（17）

| id | 结论 |
|---|---|
| res.listProject / res.listSandbox | ✅ 同一走树实体（深度 16/跳集）；kb 折算两壳同式 |
| res.readProjectFile | ✅ 三码归位＋RT-21 凭据闸＋R21 junction 闸＋2MB 帽 |
| res.readBindingTables | ✅ R21 闸打文档目录一层；单表 32KB/200 键双帽 capHit 点名 |
| res.parseFile | ✅ R21 闸＋N13 2MB 帽＋256KB 回包折半；双栏 divergence 如实 |
| res.searchProject | ✅ search.rs 同一实体（05 号档已审帽面）；⚠ R515 新观察：walk 对 Windows junction（Directory 型）会跟进（未立案） |
| bindings.get | ✅ doc 原样递 bindings_chain——链内自闸＋坏形折根留账 |
| bindings.audit / bindings.explain | ✅ instance_hits_full 一颗主人（300 预算 unexpanded 如实） |
| compile.closure / compile.hierarchy | ✅ closure_job 同一引擎；hierarchy 500 预算＋64KB 二分＋T4 实例行号 |
| project.doctor | ⚠→M8（性能）：60 host × 300 预算 audit ≈ 1.8 万档读上界，无总工作量帽 |
| graph.read/cone/loops/paths/drc/hierarchy/timingShape/cdc/expr | ✅ 九颗判序同族；帽/预算/截断族齐；⚠ graph.impact targetCelltype 支全量读 .djs 入内存（M8 同页） |

### circuits/user/sim 写面与沙箱（13）

| id | 结论 |
|---|---|
| circuits.toggle / bindings.set / bindings.complete / compile.completeBindings | ✅ 三档真空在册；completeBindings H2 形状闸先行；免卡＝契约档 |
| circuits.patchCell | ✅ R489：乐观锁 sha 失准带实测、set 词表/互斥/空串规则、write_text_at 同颗写盘（五道闸继承） |
| circuits.editGraph | ✅ R507：ops 词表/互斥/整批拒（盘不动）、撤销包先成后写（包败＝盘没动）、integrity 闸继承；⚠ 孤儿包角（下枪顶掉，轻）＋M6 |
| circuits.undoEdit | ✅ 内核两翼同形；盖回走 write_text_at（integrity/junction 继承）；⚠ M6＋无 diff 预览＝设计口径 |
| user.installTool | ✅ HITL＋沙箱自测（5s/64KB/内存帽）＋ALREADY_EXISTS 幂等拒＋指纹落账 |
| user.runTool | ✅ params 过 inputSchema；⚠ 重复：graphPath 先 fs::read 全量后验帽＝05-P3-8 在册 |
| user.listTools | ✅ 现读空册如实 |
| user.rollbackTool | ⚠ 重复：05-P2-4 回滚支指纹对账缺失在册 |
| user.uninstallTool | ✅ HITL＋NOT_REGISTERED 幂等拒 |
| sim.toggle/step/reset/speed/wave/inputs | ✅ 六颗同芯校验与扩展壳同文；ack 表先注册后投递＋超时 reap＋deliver-once✓；⚠→M4 |

## ② 发现清单（M1-M9，均本审新证）

### M1【P2·安全闸家族缺口】host.saveExportFile＝唯一绕过完整性集的工程内写面，且无帽、免审批

> ✅ **R515 销账**（提交 `5bfb0a7`）：save_export_at 补 `refuse_excluded_dirs`（protocol.rs:2048-2053）＋TEXT_WRITE_CAP 字节帽；扩展壳同臂同批（dispatch.ts:359-395）；免卡保留（修法取「.git/.vv 关死」路线）。证人＝cargo save_export_agent_face（.git 种仓/.vv 伪账/超帽/恰帽边界四案）＋vitest 坏载荷四形两脸拒、缺键拒且零落盘；变异摘闸四形（excluded/帽/junction/对照）全红全还原净。

- 证据：`protocol.rs:2037-2052`（save_export_at：sanitize_rel→unique_name→refuse_link_escape→write_with_snapshot——**无 refuse_excluded_dirs、无字节帽、无 .djs/绑定表黑名单**）＋`mcpserver.rs:1958-1961`（mcp 臂契约 requiresApproval 无＝免卡，13 颗审批名册外）＋`dispatch.ts:357-373`（扩展壳非交互臂同构）。
- 病理：sanitize_rel 只滤 `.`/`..`/空段，`.git`/`.vv` 段原样存活；`(n)` 去重只挡已存在目标＝新建不受挡。
- 触发场景：① agent 免卡打 `host.saveExportFile {defaultName:".git/hooks/pre-commit", base64:…}`（fresh clone 无此档）→ 用户下次 `git commit` 即执行 agent 载荷——零审批零闸只留一行 auto 账；② `.vv/audit/trace-2030-01-01.jsonl` 种他日伪账（roll 语义「新主档从空链起」＝自洽链可过 C6 验签）；③ base64 在 1MB 帧帽内仍可写半 MB 二进制进 .git。
- 参照：RT-08 原话「账与工具册是审批通道的地基，agent ⛔ 碰」＋R474 完整性集设立理由——这颗是家族普查（写面六处）漏数的第 N 处，且是**唯一免卡**的那处。修法：save_export_at 补 refuse_excluded_dirs＋字节帽（TEXT_WRITE_CAP 同数）＋考虑入静态审批档（或至少 .git/.vv 黑名单两壳同批）。

### M2【P2·两壳镜像缺臂】sys.exec 的 RT-08 浅防线只在桌面壳存在

> ✅ **R515 销账**（同批）：toolsShell.ts 抄同款判（:97-103 sys.exec＋:182-184 sys.runTests）——同一命令两壳同一答案。

- 证据：桌面 `mcpserver.rs:5736-5743`（command 归一后 contains `.vv/audit`/`.vv/tools` → BAD_REQUEST）vs 扩展壳 `toolsShell.ts:91-127`（sys.exec handler 全文无此检查；同档 sys.runTests 在 :173-174 有——桌面两颗都有，扩展只抄了 runTests 那半）。
- 触发：同一条命令 `del .vv\audit\trace-*.jsonl` 经扩展壳＝真删；桌面同名枪当场拒。同一颗工具两壳两种安全答案＝04-A-2 的 sys.exec 版。修法：toolsShell.ts 抄同款判。

### M3【P2·RT-08 家族字串名册欠两颗】浅防线漏 `.vv/api.json` 与 `.vv/api.grants.json`（两壳同）

> ✅ **R515 销账**（同批）：浅防线集补 `.vv/api` 一笔盖两颗（桌面 mcpserver.rs:5741/:5834＋扩展同串）——接口面进「审批通道地基」名册。

- 证据：`mcpserver.rs:5737-5739`（两串检查）＋`gates.rs:748` GRANTS_FAIL_OPEN_TAIL（坏档＝「这道自设的闸当作未设置」fail-open 明文）＋`gates.rs:306-318`（api.json 读不动沿用默认账）。
- 触发：一张 sys.exec 卡批 `echo {} > .vv\api.grants.json` → 档案闸③整颗失效（收窄白名单的工程＝防线被 agent 自拆）；`.vv\api.json` 可改 surfacesGlobal/裁端点。修法：浅防线集补 `.vv/api`（一笔盖两颗；.vv/snapshots、undo-edit、cache 正当读写不受影响）。

### M5【P2·junction 第二遍扫＝OS 出口面三颗无真路径闸】

> ✅ **R515 销账**（同批）：三臂照 R21 同款挂 `refuse_link_escape(…, false)`（protocol.rs:654 openDoc/:2154 revealPath/:2330 jumpToSource）；dead_fx 反向自证——摘任一行＝枪摸到效应即红（revealPath/jumpToSource）或越根探针红（openDoc）。

- 证据：R21 只给读面四枪挂了闸（readProjectFile/parseFile/readBindingTables/copyPath）。出口面三颗漏挂：`jump_to_source_at`（protocol.rs:2298-2315，api_rel→is_file→fx.open_path 起系统默认程序）；`reveal_path_at`（fs.revealInOS 同臂）；`open_doc_rel_of`（:643-653，is_file 探针）。三颗均 requiresApproval:false。
- 触发：工程内预置 junction `linkout`→`payload.bat`：`host.jumpToSource {file:"linkout/payload.bat"}`＝**用系统默认程序执行工程外文件，零卡片**（词法闸跟链接穿）。reveal/openDoc 为暴露面/探针降档。修法：三臂照 R21 同款 `refuse_link_escape(…, false)` 一行挂闸。

### M4【P3·两壳错误脸分歧（A-2 族新实例）】sim.* 无画布在屏：桌面 TOOL_TIMEOUT(5000ms) vs 扩展 NOT_FOUND(即时)

- 证据：桌面 `sim_push_tool`（mcpserver.rs:1742-1772）emit 无在屏检测→等帽折 TOOL_TIMEOUT；扩展 `toolsDomain.ts:285-294` pushToActiveCanvas=false→NOT_FOUND。tauriMirror ①-e11 只钉「帽 5000ms 同数」。修法：两壳统一码（桌面由前端 ack「没画布」折 NOT_FOUND——前者诚实）。

### M6【P3·竞态】undo-edit 单槽台账定号/清树 TOCTOU

- 证据：`snapshots.rs:406-416`（read_dir 扫 max＋1 后 remove_dir_all 整树）——两并发 editGraph 可同号；`:429-443` 取首个文件＝双包共存恢复对象不确定；consume 整树收走＝另一包静默丢。触发：双窗/双 agent 并发各打一发 editGraph→undo 只能退一颗、另一颗退路没了。与 15-R11 同族新实例。修法：照 claim_pending_restore「查空＋占位一步」形状。

### M7【P3·卡面与行为两处小谎】

- host.openDoc 卡写「打开一份 .djs」而 open_doc_rel_of 不查扩展名（两壳同）；扩展 openDoc（dispatch.ts:604）用 **sanitizeRelName**（静默改写 `../x`→`x`，开成另一颗）——与同批 R433 自钉的「指名路径用拒绝式 sanitizeRel」纪律相违（:710-713 是正形）。修法：openDoc 补 .djs 判＋换拒绝式 sanitize。

### M8【P3·性能】project.doctor 无总工作量帽

- 证据：`mcpserver.rs:3589-3596`——60 host × 每 host 300 预算 audit ≈ 1.8 万次档 I/O 单枪；graph.impact（:4007-4017）targetCelltype 支全量读工程 .djs 原文入内存。修法：doctor 聚合预算＋impact 走 cap。

### M9【P3·路径折病】root_rel_of 无段界检查

- 证据：`mcpserver.rs:2077-2089`——前缀相等无「下一段是 `/`」判（对照 arg_uri_scope :2266-2271 有）。`D:/proj2/evil.v` 在根 `D:/proj` 下折成 rel `2/evil.v`：读＝读错档，写＝**工程内错位落笔**且回包如实（非逃逸）。修法：补段界一字闸。

### 重复标注（已报，只补现状）

04-A-2 两壳 .djs 黑名单分歧**仍在**（toolsFs.ts:477-480 拒 vs write_text_at 放行）· 04-B-4 dispatch.ts:2 头注「24 颗」vs 实数 22 **仍在** · 05-P2-4（rollbackTool 指纹旁路）/05-P3-8（runTool graphPath 先读后帽）/05-P3-10 家族（rollback.rs:79 无 junction 闸＝host.restoreSnapshot 实体）**全部仍在** · 扩展壳 outsidePermNow `true→full` vs 桌面 `true→auto`＝在册待改非新病。

## ③ MCP 面总体判断

**名册健康度：四把锁（注册表↔apiRequired.mcp↔mcpArgTypes↔契约 mcp 面）76=76=76=76 现算全咬合，13 颗静态审批与契约逐颗相等，分发臂闭合无幽灵——这是本仓纪律密度最高的一张表。** 协议层（RT-13 巨物拒单带 id 捞回＋丢弃模＋审计、半帧按字节攒行、一行一枪、id 原样回显、错误信封经 hintTable 单主人）现读无新病；审批面 fail-closed（540s＝卡先于 agent 窗）、facts 全量进票、STALE 票重算、毒锁恢复（R16）在位；审计账 digest 只记形状不记正文＋8MB roll——五问里⑤全绿。

> **R515 注记**：「最脆一环」四处（M1/M2/M3/M5）已全部施工收口（销账注记见②各条）；「现算普查格」建议仍开放；新观察一项＝res.searchProject walk 对 Windows junction（Directory 型）会跟进（未立案，见①该行）。

**最脆一环：写面闸的「家族普查」漏了自家三颗逃生舱。** 完整性集（R474）与 RT-08 浅防线是同一道「审批通道地基」的两半，但 host.saveExportFile 免卡免闸免帽（M1）、sys.exec 浅防线两壳不对称且名册欠两颗档（M2/M3）——三者叠加出一条全免卡链：**saveExportFile 种 .git/hooks（连卡都不要）**。junction 第二遍扫（M5）是 R21 同一把刀的出口面漏挂。这四处都在「每颗已写满注释纪律」的档里——普查尺只扫了写面/arm 表，没扫「效应=OS/账本」的三颗旁路。

**两壳对账结论：72/76 同名颗参数、默认值、拒单码逐字同构**（sim.* 同芯校验、circuits 三颗共 core、user.* 共 fixtures、outside 八颗同 target 册）；真实分歧共四处——fs.writeTextFile .djs 黑名单（04-A-2 在册）、outside 旧布尔映射 true→full/auto（在册待改）、sys.exec 浅防线单侧缺（M2 新·**R515 已对齐**）、sim.* 无画布错误码（M4 新）。M1/M3 为两壳**同病**而非分歧——对账尺量得出「两壳不同」，量不出「两壳一起漏」；建议把「写面×完整性集」「逃生舱×浅防线字串集」做成现算普查格（照 registry_authorization assert 的形状），否则家族第 N 处还会从自家工具里长出来。

## 修复排期建议

1. ✅（R515 已修）**M1（P2）**：saveExportFile 补 integrity 闸＋字节帽（两壳同批；免卡可保留但 .git/.vv 必须关）
2. ✅（R515 已修）**M2/M3（P2）**：RT-08 浅防线两壳对齐＋字串集补 `.vv/api`
3. ✅（R515 已修）**M5（P2）**：出口面三颗挂 refuse_link_escape（R21 同刀一行）
4. **M6/M9（P3）**：undo-edit 定号占位一步＋root_rel_of 段界一字闸
5. **M4/M7/M8（P3）**：sim 错误码统一＋openDoc 拒绝式 sanitize＋doctor 聚合预算
