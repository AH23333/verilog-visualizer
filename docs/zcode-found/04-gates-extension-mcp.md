# 审查④：测试闸门质量 + 扩展壳 + MCP（只读，HEAD c80c8fa）

> 方法声明：全程零修改、零测试执行。闸门锚核对用静态扫描（94 颗 GATES 的 data-* 选择器、title=、text 选择器、includes 字符串逐颗对 src/ 语料现查）+ 逐颗人工复核疑点；工具名册/管名/契约用 node 只读解析 JSON 与源码比对；_openItems.json 逐条 state 核对 + note 内 file:line 抽样回查。

## 一、总量统计（判卷总表）

**闸门三层盘面**：活闸（run-all GATES）**94 颗** · vitest **224 档**（R454 读数 2524 格）· cargo **416 格**（R452 读数 414/0/1）· 红队套件 **36 颗**（自带跑手，不在 run-all）· retired 1 颗。

**94 颗活闸逐类判定**：

| 分级 | 颗数 | 明细 |
|---|---|---|
| 健康（行为闸：锚活、ok/bad 成对、有变异/退役守卫纪律） | **85** | 抽查 r7/r11/r12/r13/r14/r17-r59/r92/r114/r135×2/r137/r154/r163c/r164/r195/r245/r202/r352/r369/r370/r401/r402/r421/r422/r424/r425/r442 等头部声明+关键断言全部属实 |
| 死闸（锚全灭/对象已删） | **0** | 11 颗「疑似缺锚」全部是**自己声明的退役守卫格**（r18[7] 测「旧设置面板退役干净」、r83[6]/r92/r369 的旧锚在档头注释明写「随 X 退役」——锚消失是它们的预期断言对象） |
| 假闸（纯文件包含/断言被吞） | **0** | GATES 内无「只测文件含字符串」的闸；条件 ok( 全部带 else bad（重点复核 r137、r424）；catch 块无吞断言形态 |
| 锚漂移（现行活闸） | **0** | data-*/text/静态锚三类扫描全命中；唯一漂移实例在**非在册探针**（C-1） |
| 降级/带病（照常进跑批但牙口受损） | **3** | r14-coords（前置只警告）、qc-audit+qc-audit2（重复双闸）、r150 基线残档 |
| 未过跑批棘轮（从未进 run-all 记数） | **6** | r427 / r429 / r430 / r431 / r432 / r442 |

**vitest/cargo 层**：注释级谎言 2 处、棘轮缝 2 处（见下）；其余对账棘轮（gateAnchors/gateNaming/gateOrder/gateRosterGap/openItems/docPointers/rosterCounts/selfClaims/versionSync/tauriMirror/twoShell×3）现读全部在场且互相咬合。

## 二、分级清单（按影响排序）

### A 级（高：影响「全量回归可信度」或「两壳语义一致性」）

**A-1｜全量活闸跑批断档 ~13 天：R433→R457 约 25 批改动没有任何 run-all 全量回归背书**
- 证据：`tests/_cellsBaseline.json` 基线止步于 r421/r422/r424/r425，**缺 r427/r429/r430/r431/r432/r442 六颗**（与 run-all.cjs GATES 94 颗 diff 实测）。run-all 基线「NEW/RISEN 即落档」，单颗直跑也落 ⇒ 这六颗**连一次 run-all 都没进过**。
- 推论：最后一次全量 run-all 早于 agent 批②块③（约 2026-11-01），此后 UnifiedTree 整体重写（R454）、IdeShell 重钉（R441/R442/R452/R453）、SandboxCanvas/CanvasApp 推送层（R457）、protocol.rs 五刀（R440/R450/R452）全部没有活闸回归背书。R452-R457 的判卷读数只有 vitest/cargo/build 三件套。
- 叠加：`.github/workflows/ci.yml:44-50` CI 只跑 tsc/lint/vitest（cargo 有明写豁免）；`package.json` scripts **没有 run-all/redteam 入口脚本**——94 颗活闸与 36 颗红队全靠人记得手跑。
- why：闸门层的核心价值是「改坏了当场红」；断档期内这套价值=0。静态锚核对显示**当前锚都活着**（风险未兑现），但流程类缺陷（时序、假宿主应答、双开让位、真浏览器 CSP 行为）静态查不出，只有跑批能查。

**A-2｜`fs.writeTextFile` 的 `.djs`/`.verilogviz.json` 黑名单两壳真分歧，且未登记进任何差分名册**
- 扩展壳拒：`extension/src/toolsFs.ts:420-426`（assertSourceWriteTarget：.djs/.verilogviz.json ⇒ BAD_REQUEST「结构化产物，有自己的主人」）；toolsFs.ts:37 注释明说防破坏面保留。
- 桌面放行：`src-tauri/src/protocol.rs:6546-6589` write_text_at 全函数体——只有排除目录/2MB 帽/父目录/链接逃逸/UTF-8 五道，**无 .djs 段**；桌面牌（mcpserver.rs:732）写「R386 起扩展名不限」。
- 桌面内部也不自洽：`protocol.rs:6672` 附近 create_file_at 明拒 .djs（「画布文档域——建画布走 newDoc（分工两颗主人⛔ 互相顶）」），而同壳 writeTextFile 可以 create-or-overwrite 一颗 .djs——「主人分工」的墙在隔壁工具上有个门。
- why 各名册没咬住：`shared/differentialCorpus.json` 的 fs.writeTextFile.djs/.meta 两案 expect 是 NOT_APPROVED（审批闸④先于处理体）⇒ 差分台**永远停在外面**，处理体语义从没被对过；`shared/desktopReplyFaces.json` 的 writeTextFile 条目只量成功信封键集；tauriMirror 钉的是「后缀白名单摘除不许长回」，不钉这颗黑名单。桌面放行是 R448 拖 .djs 进口的有意前提（tests/_openItems.json #191/CHANGELOG R448），但按本仓自己的教义（#184/#193「真差要么修要么登记」）**这颗该登记而没登记**——agent 在桌面壳经 HITL 批准后可以整写 .djs 画布/绑定表，扩展壳同枪被拒。
- 建议（不实施）：要么桌面补同款黑名单（R448 拖拽臂已在 makeDropWriter 侧做了 childrenOf 探名，不受影响）、要么按 #211 教义落进 `_豁免` + 差分语料补一发预置审批的 .djs 案。

### B 级（中：棘轮/名册缝，或仪器降级）

**B-1｜`desktopReplyFaces.json` 未登记 R452 给 `fs.duplicateFolder` 新增的条件回包键 `links`**
- 证据：`mcpserver.rs:1929-1952`（copy_entry_rec 收集 links）+ fs_duplicate_folder_tool 内 `if !links.is_empty()`；契约 returns 仍是 ok:true,uri:string；desktopReplyFaces 的 dupFolder 条目 mcpKeys:["ok","uri"]、无 variants。
- why：R306 立的纪律是「条件支要用 variants 登记」（sys.selfCheck probe 先例）；有 junction/symlink 时回包多出 links，棘轮夹具种子没有链接 ⇒ 量不到。R452 修法本体对，账没跟上。

**B-2｜R457 画布推送协议的「接线层」零行为证人**
- 证据：`src/canvas/CanvasApp.tsx:331-357`、`src/components/SandboxCanvas.tsx:2907` 两处 window.addEventListener('message') → parseCanvasPush → 执行 → canvasPushReply；测试侧只有 `tests/unit/canvasCommands.test.ts`（18 格纯函数），全仓 grep canvasAck 测试仅此一档。
- why：R457 CHANGELOG 定位这层是「后续 sim.*/export.*/expr.* MCP 工具的前置」——但「监听注册→执行→带 id 回执→卸载 removeEventListener」这条链没有任何浏览器腿/组件腿测试。监听器选项写错、回执发错通道、旧包兼容分支破坏，vitest 全绿照过。这是 R440-R457 唯一「落了码、纯函数有尺、行为零证人」的新能力。

**B-3｜qc-audit + qc-audit2 双闸并存（重复闸，9 格同题）**
- 证据：两闸同在 GATES；qc-audit2 档头自述「修正 v1 的两个缺陷后重测」。v1 已就地修但 v1/v2 的 A/B（网格吸附成因、主题重绘）仍是同一批问题各跑一遍。
- why：无判定价值的重复占用跑批时长与名册位；按本仓纪律该并该退要有账。属「有谱系记录但没收口」。

**B-4｜注释级谎言两处（#161「假安全陈述」族现读新实例）**
- `extension/src/dispatch.ts:2`：头注「RPC 面现读 24 颗」——RPC_METHODS（dispatch.ts:147-159）实数 **22**（R344 摘 agentConfig/agentRun，档内注释自己写「名册仍保 22 颗」）。
- `src-tauri/src/gates.rs:996`：断言消息里「N4＝63…fs.appendTextFile；N2＝64…res.searchProject——两颗均扩展壳独有，桌面 MCP 注册表无臂」——R456 已给两颗补桌面臂，断言本体仍真、消息已谎。

**B-5｜r14-coords 前置失败只警告不断言（降级形态）**
- 证据：`tests/r14-coords.cjs:30-49` disableSnap——三段旧/新入口全用 ?.click() 静默空转，最后 console.log 警告后**照常返回继续跑**。
- why：吸附没关成 ⇒ 坐标被量化 ⇒ 后续坐标格会错红（非假绿）。「前置没成、结论不作数」的残留形态；该闸靠后续 setSandboxPref 兜住了 [1]，但 [2]/[3] 的 disableSnap 依赖仍在。

### C 级（低：探针/历史账面漂移与残档）

**C-1｜r63-legacy-entry-probe 活跃判定分支双死（探针级锚漂移，非在册）**
- 证据：`tests/r63-legacy-entry-probe.cjs:21-22` 活跃标记 = aria-current==='true' || className.includes('text-accent')；`src/gates/GateHarness.tsx:33-38` 的按钮两者都没有（grep text-accent = 0 命中）。act 只进 console 读数、无判定 ⇒ 死分支不影响结论。

**C-2｜`_cellsBaseline.json` 残档**：r150-bundle-gate: 0（该闸 R377 已退进 tests/retired/）——无害但该随退役摘档。

**C-3｜`_openItems.json` 过期度**
- state 层：61 颗**全部 closed**（open 现读 0 条）——「已修还在册」不存在，与 R452「open 4→0 清账」一致。
- note 行号漂移 5 处（符号全部幸存，历史流水性质、判据按颗名差集故不伤判定）：
  - #161 note「tauriMirror.test.ts L337-339」→ 现读 :593（钉还在，行漂 256 行）；
  - #161 note「dispatch.ts:41」→ 现读 :44；
  - #161 note「sandboxFiles.ts:526」→ 现读 :595；
  - #191 note「DocApp.tsx data-snap-open」→ 现读在 `src/components/SnapshotEntry.tsx:19`；
  - #192/#191 note 引「protocol.rs L6660」→ 现读 ~L6672。对照项：protocol.rs L17（5 处引用）逐字吻合＝不漂。

**C-4｜mcp-server.cjs 的 DESTRUCTIVE_TOOLS 是契约外第二份静态名单**
- 证据：`mcp/mcp-server.cjs:83` new Set(['fs.delete','fs.move','fs.writeTextFile','sys.exec'])——MCP destructiveHint 只认这四颗。新增破坏性工具时桥侧 annotation 漏标（readOnlyHint/idempotentHint 走契约字段、唯独 destructive 手抄）。无棘轮钉这份名单与契约的对应。

## 三、R440-R457 新能力 ⇄ 闸门对账（缺口清单）

| 批次/能力 | 覆盖证据 | 判定 |
|---|---|---|
| R440 跨层引用反扫 | cargo 4 格；扩展壳 sandboxFiles.ts::migrateFileRef 全表目录扫，bindingTableWrite/bindingsLayer 有钉 | ✅ |
| R441 sys.ctxSnapshot/reportWorkbenchContext | workbenchContext.test.ts 9 格 + ideShell 三格 + _deskhost DESK 臂 + desktopReplyFaces 改口 | ✅ |
| R442 searchInProject | r442-search-desk-gate 10 格 + ideShell 两案 + searchGlobs 4 格 | ✅（从未进 run-all 棘轮，A-1） |
| R443 stripCommentsTrue / R444 readLf | byteUnits ⑩ 双语言病形正件 + writeSites 换主人 + _readLf.ts 主人 + contractSchemas ⑤ CRLF 正件 | ✅ |
| R445 调用方进程脸 | callerIdentity.test.ts ⑧ 差集格 + cargo note_carries_the_caller_face | ✅ |
| R447 canvas.compile 尺 | commandRegistry.test.ts g 节（变异自证在案） | ✅ |
| R448 拖 .djs 分流 | openDrop.test.ts 15/15 | ✅（行为余波见 A-2） |
| R450 seal panic | cargo seal_migration_wraps_parseable_non_object_lines（先红实证在案） | ✅ |
| R452 四票 | cargo 414（H1/H2/M2/L6、M1a/L1/L2、M3/L5/L4/L3）+ uiConsistency.test.ts 20 it + 两刀变异 | ✅（links 键逃出 face 名册，B-1） |
| R453 窗永隐 | ideShell.test.ts:103-109 visible 反钉 | ✅ |
| R454 树行自旋 | treeSizeFeedback.test.ts 2 it（病形先红/修面绿/变异独红） | ✅ |
| R456 双壳对等 | mcpRealChain（真 stdio→真桥→真管）、searchGlobs 4、createFileFaces 3、auditNoUnsigned 2、契约 mcp 面 56 ⊆ 桌面 56（现算复核=真） | ✅（名册缝见 B-1） |
| **R457 画布推送接线** | 只有 canvasCommands.test.ts 纯函数 18 格 | **缺口（B-2）** |
| **R443-R457 浏览器腿** | 零新增活闸；只有一次性 CDP 实验 | **缺口（A-1 另一面）** |

## 四、扩展壳与 MCP 对账结论（正面项一并落字）

- **管名算法三方逐字一致**：mcp-server.cjs:45-49 ≡ extension/src/mcpBridge.ts:54-58（\→/、去尾、lowercase、sha1 前 12 hex、\\.\pipe\vv-mcp-<h>）；桌面 mcpserver.rs:167-242 基名同算法 + 每进程 nonce（fail-closed），与 --pipe 显式传文案互洽。
- **工具名册对账现算**：契约 mcp 面 56 颗 ⊆ 桌面 DesktopTool 56 颗（R456 宣称现读属实）；扩展壳 54 颗 registerTool + registerRpcTools 覆盖 host.* 5 颗；DESK_ONLY_TOOLS=['host.agentConfig','host.agentRun'] 豁免有据；扩展壳独有 compile.auditBindings/fs.copyPath/fs.revealInOS 三颗 surfaces=["ui"]，不入 mcp 面——分层干净。
- **toolsFs 其余纪律两壳同构**：2MB 写帽、排除目录闸、refuse_link_escape 镜像（toolsFs.ts:19 R456）、UTF-8 旧档闸、快照网。桌面有 .tmp+MoveFileExW 真原子写而扩展壳没有（toolsFs.ts:479 自己声明）＝已登记的两壳分岔。
- **MCP 正确性面**：mcp-server.cjs 的分帧（字节攒行+1MB 帽+stalled）、出站对称帽、残帧不试解析、EPIPE exit(0)、cancel 竞态立碑、契约超时三档现读全部在场；桌面并发帽 MAX_LIVE_CONNS=32 在场。
- **docs/wb-found/ 缺席**：目录**不在仓库**（CHANGELOG R457/R456 三条都引用 docs/wb-found/06/07/08/09，但工作树只有平铺文件——wb-found 八+一卷是未入库的会话档）。09 报告两条现读复核：**P0（csp:null + withGlobalTauri:true + 四入口 HTML 无 CSP meta）现读仍真**；**P1（copy_entry_rec 丢 links）在 HEAD 已修**（mcpserver.rs:1922-1924 注释+1952 返回 links+dupFolder 回包点名）——报告「均未实施，等用户排期」对该条已过期。

**一句话总结**：94 颗活闸没有一颗死闸/假闸/现行锚漂——闸门本体的工程质量罕见地高；真正欠的是「跑」而不是「写」：13 天全量断档 + 6 颗从未过棘轮 + CI 只保 vitest，让这套高牙口闸门近期处于「养着没遛」状态；两壳之间唯一未登记的真语义分歧在 fs.writeTextFile 对 .djs/.verilogviz.json 的脸（A-2），R457 画布推送的接线层是 R440-R457 里唯一零行为证人的新能力（B-2）。
