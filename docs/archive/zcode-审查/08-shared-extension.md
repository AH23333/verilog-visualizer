# 审查⑧：shared 层全深读 + 扩展壳 src/ 深读（只读，逐函数下到逻辑行）

- 快照：分支 `agent` · HEAD `ca3d3d1`（盘上现读）· 工作树无未提交改动影响本范围
- 覆盖：`shared/` 全部在册 .ts（compileClosure/verilogDomain/verilogParseLite/hostConfig/projectScan/rollbackFacts/languageOwner/agentBackends/userTools/utf8Len/bindingsLayer + differentialCorpus.json/desktopReplyFaces.json 两份名册）；`extension/src` 深读 dispatch(935)/toolsFs(518)/sandboxFiles(980)/toolRegistry(569)/dispatch 依赖圈（projectStore/mcpBridge/apiAudit/snapshots/rollback/linkEscape/examples/naming/verilogDomain/projectRootDomain 面上）/trees/customEditors；桌面侧只对读 `protocol.rs`（write_text_at/api_rel/refuse_link_escape/refuse_excluded_dirs/rename_path_at/migrate_file_ref/migrate_prefix/read_source_one/copy_to_sandbox_at/save_export_at）与 `mcpserver.rs`（fs.rename 臂）——只为对照，不判 Rust 侧新病（那是②④的账）。
- 口径：零修改、零构建、零测试执行；行号可直接 grep 复现。⛔ 复报 01/02/04 与 cross-cutting 已列项（见 §一）。
- **总计 17 条：P1 × 0，P2 × 12，P3 × 5。**

## 一、旧账核对（只判状态，不重述）

| 在册项 | 本轮判定 |
|---|---|
| A-1/A-2 `.djs`/`.verilogviz.json` 写黑名单两壳分歧（cross-cutting A-1/A-2＝④ A-2） | **仍在**：`toolsFs.ts:420-426` 黑名单在场；桌面 `write_text_at`（protocol.rs:6546-6589）仍无此段 |
| A-3 扩展壳无原子写（cross-cutting A-3） | **仍在**：`toolsFs.ts:479` 仍自声明；`writeWithSnapshotFs`（snapshots.ts:185-186）= 槽写→正文写两步直写 |
| ④ B-1 `desktopReplyFaces` dupFolder 缺 `links` variants | **仍在**：现读该条 mcpKeys 仍 `["ok","uri"]`、零 variants；桌面 `copy_entry_rec` 已交回 links（mcpserver.rs:1922-1952） |
| ④ B-4 `dispatch.ts:2`「RPC 面现读 24 颗」注释谎 | **仍在**：RPC_METHODS 实数 22，档内 :150 自己写「名册仍保 22 颗」 |
| ② N3 快照族写面绕 `refuse_link_escape` | 桌面半边在册；**扩展壳同族本轮新证**＝S8 |
| ② N11 prune 整档重写不拿 append.lock | 桌面半边在册；**扩展壳同款本轮新证**＝S7 |
| ④ A-1 全量跑批断档 / B-2 画布推送零证人 | 非本范围，未复核 |

## 二、两壳逐道闸对照表：`fs.writeTextFile`（MCP，toolsFs）／`host.writeTextFile`（RPC，dispatch）⇔ 桌面 `write_text_at`

| # | 闸 | 扩展 MCP（toolsFs） | 扩展 RPC（dispatch:647） | 桌面（protocol.rs:6546 write_text_at + :6700 write_text_file_at） | 判定 |
|---|---|---|---|---|---|
| 1 | 空/空白路径 | `argUri` 拒 BAD_ARGS（toolRegistry:445） | **无闸**：`String(args.path??'')` 直进 → rel='' → joinPath 折回根 → 写目录炸 → **HANDLER_ERROR** | 空串 BAD_ARGS（:6703） | **分家**（S2） |
| 2 | 绝对路径/盘符 | `assertSourceWriteTarget:401` 拒 **BAD_REQUEST** | 同左 | `api_rel` 拒 **BAD_ARGS** | 同判**异码** |
| 3 | `..` 内段（`a/../b.v`） | argUri→`Uri.joinPath` **静默折叠**成 `b.v` 照写 | `segs` 含 `..` 撞排除集→报「在被跳过的目录 ../ 里」BAD_REQUEST | `api_rel:803` 拒 BAD_ARGS（自注「⛔ 悄悄改写」） | **真分歧**：改写 vs 拒（S4） |
| 4 | 整串空白 `'   '` | argUri 拒 | 无独立闸（落 #1 的坑） | api_rel R414 拒 | RPC 半边缺 |
| 5 | 段尾点/尾空格（`top.v `） | **两脸都无闸**——Win32 规范化吃尾→卡面念 `top.v `、盘上盖 `top.v` | 同左 | `api_rel` A3 拒（红队穿透③） | **缺闸**（同名欺骗族，桌面已修扩展未跟） |
| 6 | Cf 隐形墨／拉丁×西里尔混写 | **无闸** | **无闸** | `api_rel` RT-12 拒 | **缺闸** |
| 7 | 链接逃逸（junction→根外） | `detectLinkEscape` 逐级 realpath（linkEscape.ts，R456 P0-① 对齐） | 同左（同一颗 writeSourceText） | `refuse_link_escape`（+RT-11③ **8.3 别名真名判**） | 同构；**扩展缺 8.3 别名半格**：`REDTEA~1.TXT` 盖长名正档、回包念别名，桌面拒扩展放 |
| 8 | 排除目录 | `segs.slice(0,-1)` 查（目录段） | 同左 | `head.iter()` 同判 | 同 |
| 9 | `.djs`/`.verilogviz.json` 黑名单 | 有（toolsFs:420-426） | 同左 | **无** | A-1/A-2 在册 |
| 10 | 2MB 帽 | TEXT_WRITE_CAP=2MB | 同 | 同值（tauriMirror ①-c 钉） | 同 |
| 11 | 父目录在场 | NOT_FOUND（toolsFs:466） | 同 | NOT_FOUND | 同 |
| 12 | 旧档非 UTF-8 | `assertUtf8Target` fatal 解码拒 | 同 | `str::from_utf8` 拒（5ad6929 镜像） | 同 |
| 13 | 原子写 | 无 .tmp+rename（自声明） | 同 | `snapshots::atomic_write` | A-3 在册 |
| 14 | 覆写闸 | 已摘（方向 A，`_overwrite` 弃用） | 同 | 已摘（:6562 `let _ = overwrite`） | 同 |
| 15 | 回包键 | `{uri,bytes,created,replacedBytes,snapshot}` | `{path,…snapshot}` | `{path(→MCP 包 uri),…snapshot}` | 同（faces 名册钉） |

第三颗/第四颗（A-2 之外）的答案：**#3 改写 vs 拒、#5/#6 词法闸族扩展壳整族缺席、#1 RPC 脸 HANDLER_ERROR、#7 的 8.3 别名半格**。

## 三、新病（P2）

**S1【P2·读逃逸+两壳分歧】编译闭包的 `readText` 吃 `..` 绑定值＝静默读出工程根外**
- 链：`shared/compileClosure.ts:170-173`（绑定值 isVerilogPath→`normalizeRel`，`a/../..` 折出 `..` 前缀照收）→ `extension/src/compilePanel.ts:59` `readText: rel => readText(vscode.Uri.joinPath(root, ...rel.split('/')))`——`joinPath` 归一 `..` ⇒ **根外文件读成功进闭包**。桌面同一条链：`read_source_one`（protocol.rs:548）`api_rel` 对 `..` BAD_ARGS ⇒ 同一发绑定两壳两张脸（扩展读到了、桌面报 BINDING_UNRESOLVED）。
- 入口无门槛：`bindings.set`→`setBindingInDir`（sandboxFiles.ts:219）对值只过 `normalizePartName`（`..` 段原样保留），不验工程内。
- 后果分级：`compile.closure`（MCP，toolsDomain.ts:1391）回包虽只交 `files[].name`——**根外路径存在性 oracle**；`compileAndShow`（ui 面）把根外正文整段送进画布编译单。等于给 `res.readProjectFile` 的 api_rel 读闸开了一条旁路。
- 修向一行：引擎入口或 compilePanel.readText 对 `..` 段折 BAD face（与桌面同码）。

**S2【P2·错误脸】`host.writeTextFile` 空 path 与 `publishProblems` items 非数组＝实参问题读成"工具内部炸了"**
- `dispatch.ts:649-650`：`path=''` 直进 writeSourceText → target=工程根目录 → `assertUtf8Target` readFile(目录) 被当"不在盘"放过 → `writeWithSnapshotFs` 对目录 writeFile 抛 → executeTool 折 **HANDLER_ERROR**（"这颗工具内部炸了，不是你的实参问题"——归责方向反了）。桌面 `write_text_file_at` 空串 **BAD_ARGS**。
- `dispatch.ts:392`：`publishProblems` `args.items` 非数组 truthy（字符串/对象）→ `.map` TypeError → HANDLER_ERROR；桌面 `publish_problems_at`（protocol.rs:2643）显式 **BAD_ARGS**。两颗同病：R187/R320 在两壳补过的"形状拒"漏了这两格。

**S3【P2·残留 bug】`host.openDoc` 的 `'..'` 枪仍回 `{opened:''}` 并拿工程根去开画布**
- `dispatch.ts:591`：`sanitizeRelName('..','')` 段滤后 `''` → `:593` `stat(工程根)` 过（目录在）→ `executeCommand('verilogViz.openDoc', 根目录)` → 回 `{opened:''}`＝**报成功什么都没开**。这正是 :583-585 注释里自述修掉的那颗病——修法只挡了**原始空串**，没挡**消毒后为空**。`host.readSource:627` 同用 sanitizeRelName：`a/../top.v` 静默改写成 `top.v` 照读（桌面 `read_source_one` api_rel 拒）——R417「指名路径走拒绝主人」的教义在 jumpToSource/getAllBindings/setDocBindings 落了，在这两臂没落。

**S4【P2·写面词法闸族缺口】MCP `fs.writeTextFile` 不走 `sanitizeRel`：改写/尾点/Cf 三族桌面拒扩展放**
- `toolsFs.ts:361-362`：`argUri`+`rootRel` 折 rel，`assertSourceWriteTarget` 只三问（根外前缀/链接/排除目录/黑名单）。后果：①`a/../b.v` 静默折叠照写（桌面 BAD_ARGS，见对照表 #3）；②段尾点/空格、Cf 格式字符、拉丁×西里尔混写全放（桌面 api_rel 两批红队闸都拒）——扩展壳是这两族在两壳间唯一没闸的一侧。
- 附带（同表新增一格）：`host.copyToSandbox` 落盘名无条件 `${name}.djs`（dispatch.ts:434）——name 已带 `.djs` ⇒ **`x.djs.djs`**；桌面 `copy_to_sandbox_at:2276` 条件补（已带不重补）⇒ `x.djs`。同一发两壳落两颗名（M7 清扫在下次 activate 才兜底裁尾）。

**S5【P2·编译正确性】空入口文件 → `topModule` 被闭包队列第二颗劫持**
- `shared/compileClosure.ts:121` `if (!entryText) entryText = content` 的哨兵把"读到了但正文为空"与"还没读到"折成同一态：入口 0 字节时 `entryText` 恒空，闭包里**第一个非空依赖文件**的正文顶进 `entryText` → `:226` `topModule = parseVerilogModules(entryText)[0]` 取到**依赖的模块名**，`stripVerilogExt(entryBase)` 兜底永远轮不到。编译照跑，画布上画的是"以别人为顶层"的电路，无任何报错。修法：入口正文单独记账（`entry === item.name` 时无条件赋值）。

**S6【P2·绑定闸旁路】类型级例化滤臂的「闭包无害」论断不成立**
- `shared/verilogParseLite.ts:77` `if (primitives.has(mod) || definedModules.has(m[2])) continue`——`m[2]` 是**实例名**。`:110` 注释只论证了「`counter counter(...)` 型定义在同文件＝闭包无害」，但一般形 **`adder counter(...)`（类型 adder、实例名恰与本文件已定义的模块 counter 同名）也被连坐滤掉**：该例化从 `parseVerilogInstances` 消失 → `buildClosure:160` 的绑定检查整颗跳过 → 表里录了 adder 不生效、没录也不报 BINDING_MISSING → 闭包缺 adder.v → yosys 才炸（错误归因到编译器）。实例级新判据（:129 `parseVerilogInstanceRows`）已修对，但闭包仍吃类型级那颗。

**S7【P2·并发/资源】快照网三件桌面同位物在扩展壳缺席**
- ① `nextSeq`（snapshots.ts:40-51）＝readDirectory max+1，**无跨进程原子占位**（桌面 R433 `claim_seq_slot` 原子占位）——同工程双壳/双窗并发写＝同槽互覆＋index 双行同 seq；② `recordIndex`/`prune`（:54-89）读改写整档不拿任何锁＝②N11 的扩展壳同款；③ `collectDeleteSnapshot`（:94-127）只有**单文件 2MB 帽**，目录支逐文件全读进内存 items，**无聚合帽**（桌面删面 64MB 聚合帽）——删一个 3000×1MB 的目录＝~3GB 内存峰值＋同量写进 `.vv/snapshots`。

**S8【P2·闸缺口（②N3 扩展壳同族）】`host.copyToSandbox`/`host.importLegacyData`/`saveExportFile` agent 臂：无排除目录闸＋无链接逃逸闸**
- 三臂落盘名都过 `sanitizeRelName`（dispatch.ts:129，保留点开头目录与 node_modules 段、静默改写）→ `writeWithSnapshotFs` 直写（snapshots.ts 全程无链接判、无排除判）。MCP 面 `host.copyToSandbox` agent 可达（差分语料在册）⇒ `{files:[{name:'node_modules/x'}]}` 落幽灵 `.djs`；junction 工程内→根外同样照写。桌面 `copy_to_sandbox_at`/`import_legacy_at`/`save_export_at` 同用 `sanitize_rel` 同缺（②N3 只记了链接半边）——**排除目录半边是两壳共缺的新证**。

**S9【P2·半途态】工程外落点带 `.djs` ⇒ 复制/导入成功后炸在"落层表"腿**
- `importFromUris`（sandboxFiles.ts:520）与 `duplicateFolder`（:470-471）把 `pathRel` 的**绝对形状**塞进 `ensureDirsMeta` → `metaUri`（:50-54）`joinPath(root,'D:','other','.verilogviz.json')` 造出 `root/D:/…` 怪路径（NTFS 冒号段）→ createDirectory/write 抛 → **HANDLER_ERROR**，但文件已拷好。桌面同情形在册口径＝"工程外不落层表"（desktopReplyFaces dupFolder note）。修法：ensureDirsMeta 对根外名跳过（与桌面同词）。

**S10【P2·agent 脸弹窗】`performRename`/`moveToFile` 在工具层弹原生窗**
- `sandboxFiles.ts:360`（rename 失败）、`:408`（目录移进自环）`vscode.window.showErrorMessage`——这两颗机械体被 `fs.rename`/`fs.move` 的 **mcp 面**复用：agent 一枪失败＝用户屏幕弹一颗窗＋回包再来一份结构化错。`toolsFs` 头注自钉「工具层⛔ 弹 UI（唯一例外 HITL）」，`saveExportFile` agent 臂修掉的同一家族在这里剩两颗。

**S11【P2·零闸零账】OS 拖入腿（writeDropped）绕过 fs.import 全部闸**
- `extension.ts:153-165`：逐颗 `uniqueName`+`writeWithSnapshotFs` 直写——**无排除目录闸**（fs.import 六臂 2026-11-07 刚补齐的闸这腿没有）、**不经 executeTool＝零审计**（对比 doc:edit 同类"非工具写面"都补了账）。落点可达：`ProjectStore.collect` 只跳 node_modules/点开头（projectStore.ts:52），**dist/target 在树里可见**——拖一颗 .v 进 dist/ ＝在扫描盲区造幽灵档。根因半边：同壳两把走树尺——`collect`（树用）vs `walkProjectRels`（listDocs/listSources 用，吃 `isExcludedDirName`）排除集不同，同框打架。

**S12【P2·迁移半途态】rename 三维迁移：盘先动、表后迁，迁移失败＝盘已改而无回滚（三臂只有桌面 RPC 臂带表回滚）**
- 扩展 `performRename`（sandboxFiles.ts:358-374）：`fs.rename` 成功后才跑 `migratePrefix`/`migrateFileRef`；迁移中途抛（根表坏＝`readMetaForWrite` HANDLER_ERROR，sandboxFiles.ts:83-94）→ 盘已改名、表半迁、回包失败——无桌面 `rename_path_at:7444` 那颗 R373 表回滚（桌面 **MCP** 臂 fs_rename_tool 同样没有——同一弱点两壳 MCP 臂共有，桌面 RPC 臂独有回滚，三臂两种形）。
- 覆盖面口径漂：扩展 `collectTableDirs` **深 16、不跳 dist/target**（:903-917，只跳 node_modules/点开头）vs 桌面 `table_dirs_of`（protocol.rs:7143）**SCAN_DEPTH 9、`is_excluded_dir_name` 全跳**——10 层以下的表、dist/target 里的表，"改了名谁给它迁"两壳答案不同。
- 坏表 face：逐层表扩展 `readMetaAt` 静默跳过（该表引用不迁、回包 ok）vs 桌面 `load_meta_table` 整颗拒——**此半在册**（sandboxFiles.ts:837 自注），不另立。

## 四、rename 三维迁移 ⇔ 桌面对齐判定（专答任务第 4 项）

| 维度 | 扩展 | 桌面 | 判定 |
|---|---|---|---|
| 绑定值（文件） | `migrateFileRef` 全表层精确身份扫+值/键/circuits 随迁 | MCP `fs.rename`→`migrate_file_ref` 逐条镜像（注释自认） | **对齐**（差 S12 的深度/排除口径） |
| `宿主::`前缀键 | 同上（`k.lastIndexOf('::')` 剥最后一段，与 `splitBindingKey` 同判） | 同左 `rsplit_once(KEY_SEP)` | 对齐 |
| 目录前缀族 | `migratePrefix`（值/键/circuits 全族；newPrefix 内表跳过） | `migrate_prefix` 同构 | 对齐 |
| roles 段 | `migrateRolesOwnLayer`（同层 rekey/跨层 moveAcross/删除 remove；判据正本 shared/rolesLayer.ts；目的层新表只含 roles＝纪律④；writeMetaRaw 绕开 VvMeta 免强补 circuits/bindings 两段） | `roles_follow_rename`/`roles_forget` 镜像同构 | **对齐**（含"目录改名 roles 天然不动"两边同判） |
| RPC 臂 | —（扩展无第二臂） | `rename_path_at` 只走 `migrate_doc_table_for_rename`（本层表+仅 .djs），自注「⛔ 复用 MCP 臂，它只有本层表那半」——**桌面自己两臂两语义**（在册自白） | 扩展与桌面 MCP 臂同族；桌面内部分岔非本轮新病 |

## 五、dispatch 22 颗逐颗速览（参数校验／错误脸／同名义漂移）

| 颗 | 校验/脸 | 漂移与备注 |
|---|---|---|
| getConfig | 无参；`foldVVSettings` 四形状候选+拼错键点名；`sourceError` 带 jsonc 解析句 | 与桌面对齐（R262 成对判）；扩展 `why:'unknown'` 靠读原文补齐 |
| updateConfig | 空串 key BAD_ARGS（R320）；`validateVVWrite` 写面名册 | 对齐；写靶 Workspace |
| saveExportFile | base64/defaultName 必填；agent 臂 sanitizeRelName+uniqueName；人面另存框 | 闸缺口见 S8 |
| publishProblems | **items 非数组无闸**（S2） | 桌面 BAD_ARGS |
| appendOutput | text 直 `String()`，无帽 | 桌面 append_output_at 落 .vv/logs 留档——扩展只进 Output 面板（R202 在册语义） |
| copyToSandbox | needArray/needStr 两段式先验后写；R291 partialWrite 接句 | `.djs.djs`（S4）；siblings 不推（_真差在册）；闸缺口 S8 |
| importLegacyData | 同上；H3 多段键跳过+独立 note；dangling 落 Output | 闸缺口 S8 |
| getAllBindings / setDocBindings | sanitizeRel 拒式；无名文档回 '' 零推送 | 对齐 |
| jumpToSource | sanitizeRel；line NaN 会炸 HANDLER_ERROR（Number('abc')） | 对齐（桌面同族） |
| listDocs / listSources | capInfo 结构帽 | 对齐（SCAN_DEPTH 9/字节序/排除集同源） |
| openDoc | **'..' 残留**（S3）；sanitizeRelName 静默改写 | 桌面 api_rel 拒 |
| newDoc | 补 .djs+uniqueName+快照 | 对齐 |
| readSource | 域界+2MB 帽+NOT_FOUND | sanitizeRelName 改写（S3）；桌面 api_rel 拒 |
| writeTextFile | 空 path 无闸（S2）；词法族缺口（S4） | 见对照表 |
| agentApproval | 恒 NOT_FOUND 真话 | 有意（桌面浮卡通道） |
| status | 动态 import 防成环；无 agent 段（R344 deskOnly 在册） | 对齐 |
| compileLogSnapshot | 空快照+真话 note | 有意（本壳无留档） |
| revealLastExport | 会话态单点；无实参＝NOT_FOUND | 对齐 |
| listSnapshots / restoreSnapshot | relOrBadArgs（=sanitizeRel 同规则）；restore 自走网 | 对齐（桌面同键同判据） |

## 六、屎山（死导出／重复／超长函数）

- **死导出（export 面零生产读者）**：`sandboxFiles.memoBindings`（仅档内三处自用）；`shared/verilogDomain.isDomainBridgePath`（头注宣称 IdeShell.readDisk 收编归位——现读 src/ 与 extension/src 零生产调用，只剩 ideShell.test.ts 钉着＝"主人没了读者"）；`shared/hostConfig.writableLanding`（头注宣称读者 `src/canvas/SettingsPanel.tsx::rowValue`——现读不存在，只剩 writeRoster.test 钉）；`shared/agentBackends.backendFound`、`shared/hostConfig.findWritable`（仅档内自用）；`shared/agentBackends.splitPathDirs`（头注自认"给 Rust 对账与测试用"＝测试专用 export）。
- **重复**：API 面路径判据现存三份行内实现（`projectStore.sanitizeRel` 正本、`rollback.relOrBadArgs`、`toolsFs.assertSourceWriteTarget` 前三问）——rollback.ts:53 自注「收成一颗主人的欠项已登记」，本轮确认欠项未还；走树尺两把（S11 的 collect vs walkProjectRels——两壳各镜像各的所以跨壳一致，同壳不一致）。
- **超长函数**（>120 行热点）：`dispatch.dispatchCore` ~452 行（22 颗 switch 一体——名册锁钉着 case 表，拆颗＝三处对账锁跟着动，债有锚）；`toolsFs.registerFilesystemTools` ~352（12 颗 registerTool 内联）；`toolRegistry.executeTool` ~287（六闸一锅，注释密度高）；`customEditors.resolveCustomEditor` ~140（四支消息处理一体）；`shared/compileClosure.buildClosure` ~161（缓存/批量/迁移三事同函数）。
- **杂项**：`VvCircuitDocument._history` 无帽（长会话大画布每拍 push 一份全量序列化）；`ModuleTree.getChildren` 根层每刷全量读两遍（判定+展开各一）；`parseVerilogInstancesWithLines` 行号折算 `slice(0,idx).split('\n')` O(n²)；`buildClosure` 每文件跑 3 次 mask+模块解析（:126 预取、:157 锚点、:160 主环各自 parseVerilogInstances）。
- **正面**：注册幂等（registerTool 重复注册当场炸）、`openDocs`/`pendingByRoot`/`sealedRoots` 全按根分账、测试钩子（`__reset*ForTest`）命名规整——屎山密度低于两壳平均线。

## 七、「有意设计勿误修」清单（复核过）

- `dispatch` 头上⛔ 挡野 method（拒单必进账，dispatch.ts:227-231）——对，账完整性优先。
- `argUri` 空/空白 BAD_ARGS 在最宽漏斗（toolRegistry:445）；`approvalWhen` 在闸②③之后、三选一弹窗不在钩子里吃 `argUriScoped`（:508-511 注）——闸序对。
- 审批 540s 总帽 deadline 一颗（raceApprovalCap 剩余毫秒透传，⛔ 每拍续杯）；超时 fail-closed 与桌面同句——对。
- `buildClosure` 批量 readTexts 缺席/炸＝回逐颗（批量是优化⛔ 是单点，:141-153）——对；环守卫双族（实档 seen+合成 synthSeen）终止性成立。
- `foldVVSettings` 四种在场形状候选表+拼错键双层点名+顶层非对象当没档（R262 配平）——对。
- Workspace Trust 扩展壳特有臂（perm 税目拆分：compileAndShow 放行/user.runTool 拦）+ 首拦一次通知——对。
- `desktopReplyFaces` 56 颗 how=bridge/excluded 全覆盖、`differentialCorpus` _真差在册 5 案现读与码一致（如 fs.createFile.sandbox 扩展臂确不推 siblings）——名册与盘上互咬。

## 八、复核方法自述（边界）

- 逐行深读：§首列 14 颗 extension/src + shared 11 颗 + 两份 JSON 名册（desktopReplyFaces 56 条全列、differentialCorpus cases/sequences 全读）；桌面侧对读 10 颗函数体。
- 点验级（未逐行）：`toolsDomain.ts`（只在 compile.closure 臂下钻）、`extension.ts` 消息/watcher 全景、`auditMac.ts`（签法本体，②④已覆盖其桌面半边）、`i18n.*`、`webviewAssets/html`。
- 未做：真机、跑批、`..` 枪与 junction 枪的实弹验证（按任务令⛔ 写盘；S1/S3/S4 均为静态可达性推演，逐条给出闸位行号）。
