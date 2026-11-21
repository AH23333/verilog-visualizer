# 审查㉒：组件层剩余＋search.rs 替换引擎逐行级深审（只读深度审查）

- 审查快照：分支 `agent` · HEAD `a5c2e03`（R513+）· 2026-11-20
- 口径：**绝对只读**；防重复基线＝13(V)/16(U)/17(M)/05(P) 及 01/07/12/18/21 号档已报编号不复报；U1（IME）/V14-2（aria）/18-C3/C4/C10/07-P2-08/09/05-P2-1/2/10 的家族锚点只引用不立条
- 方法：search.rs 替换引擎本体（05-P2-2 深挖）＋SandboxFileTree/SandboxToolbar/SettingsDock＋annotationCell/sandboxCellMenu/sandboxCatalog/deviceParams＋DocApp 本体状态机＋Home/CommandPalette/KeybindingsView/RenameReview＋useTransientNote/noticeService 基建
- **本版更新：R523 销账注记（2026-11-21）**——在岗代理已把本档**余下七颗 P3「杂病批」一批施工销账**（R523 一批一提交 `b2fcdd6`，变异七刀全红全还原；施工档＝wb-found 70 号）；**本档 16 条至此全部清零**
- **总计 16 条：P2 × 5（R521 全销：G1/G2/G5/G6/G11），P3 × 11（R522 销四颗：G3/G4/G7/G8；R523 销七颗：G9/G10/G12/G13/G14/G15/G16）——本档清零**

## 总评（组件层总体判断）

这一批文件比 IdeShell/树/推送链三面明显**更成熟一代**：帽、闸、诚实脸的纪律密度高（搜索四帽逐颗点名、replace UI 的 busy+stale 双闸、noticeService 的 N2/挤帽修都落了地、导出三脸两壳同构），16 号档「最脆＝IdeShell effect 网」的病灶在这批文件里没有镜像。**但两条结构性裂缝恰好长在「删除/重建类不可逆动作」的排序上**：reconfigureCell 先删后建（G6）与 replace_at 半途 Err 丢 batchId（G1）是同一个形状——**破坏性一步先走、回执腿后走且失败时断**，两处都靠「用户自己发现＋自己 Ctrl+Z/上一版」兜底；与第五轮画布面「最脆是 faithful 还原链的缺角」同一谱系：主干纪律在线、失败半环没接。第二圈裂缝是「同语义两套入口双标」：行内铅笔 vs 对话框（G5 值全路径、G7 闸双标、G8 一臂有脸一臂哑）、dockview 背景页的捕获态（G11）——凡是同一件事有两条入口的地方，就有一条是半成品。search.rs 替换引擎本体：帽与撤销包设计是全仓写面里最完整的一套（210 档全量撤销测试在案），新抓的三颗全是**失败/并发半环**（G1/G2/G3）而非主干语义，G2 的 lossy 写回是唯一「悄悄改坏用户数据」级的。

> **R521 注记**：五颗 P2 已收口——G1（replace_at 单档写炸折 Ok 信封：`truncatedReason:"error"`＋`failedFile`/`failedReason` 点名＋`batchId` 照递；SearchView 吃信封＝撤销照挂＋照旧重搜，附带脸「catch 后不重搜」一并消解）＋G2（⛔ lossy 写回——严格解码失败＝`Ok(None)` 跳读，与超帽/二进制/读不动同桶）＋G5（铅笔塞 baseName＋handleFileRenameCommit 剥路径段＝行内改名只收叶子名，上/下游双闸）＋G6（reconfigureCell 失败回灌＋菜单 17 处重建臂统一 `rebuildOrSay` 验空＋applyBusDialog 验空）＋G11（捕获态 `onDidVisibilityChange`/`onDidActiveChange` 双闸随 dockview 面板失活退场）一批落（`66164cc`，wb-found 68 号）；本档 P2 至此清零，16 条只剩 P3 尾巴。

> **R522 注记**：四颗 P3「家族闸双标批」收口——G3（起批/撤销双临界区：`UNDO_BATCH_THREAD_LOCK` 线程闸＋`.vv/undo-batch.lock` OS 锁＋盘扫起号＋`UNDO_BATCH_FLOOR` 只升不降；`replace_in_file` 末参带 `UndoBatch`，`undo_replace_batch` 入口自持——落法取临界区锁而非排期里的「占位一步」，目标等价机件更省；M6 undo-edit TOCTOU 不在本刀射程）＋G4（盖回每 rel `api_rel`＋`refuse_link_escape` 双闸，拦下进 failed 点名「撤销包里的 {rel} 可疑：」，⛔ 一颗坏档整单拒；锁失败＝IO_ERROR）＋G7（四口过 `V_SB_NAME`：行内铅笔 file/folder、handleSaveGate、右键存部件——G5 leaf 剥离保留为纵深）＋G8（renameFolder 回 bool：撞名 false 点名 toast、no-op true 判在撞名之前；次角留观察）一批落（`14bd277`，wb-found 69 号）；本档 16 条只剩 P3 × 7。

> **R523 注记**：余下七颗 P3「杂病批」收口——G9（fillMem 帽 256→`1<<min(max(abits,1),12)`＝输入面 1–12 的真全部；abits>12 手改 .djs 防御帽 4096＋toast 诚实折头；MemoryViewModal.fillAll 同尺）＋G10（overlayAnnotations 第三条还原路补还 noteUserSized/noteFontScale——另两条还原路都带这对；attrs 不还：renderNote 拥有 label 最终 DOM，还原无渲染面）＋G12（『{f} 个文件写失败』后点名 failed 前 3＋超 3 省略号——externalDrop/ExplorerOps 先例形）＋G13（OpenProjectOutcome 新 `openError` 字段＋`spawnNewWindow` 单主人 await＋catch 折回执 ≤200 字；honestFallback 改 async——spawn 拒单 ⇒ honest=undefined ⛔ 谎称已开新窗；Home 三口＋IdeShell 两口 `.catch(reportOpenFailure)`）＋G14（三张错误脸收进 `data-doc-error-stack` 纵排容器——fixed top:8/zIndex 92 只容器一处；各脸 data- 锚与「知道了」收条原样；跨面板 fixed 逃逸归 16 号档 U13 大账）＋G15（transient 迁 `useTransientNote(6000)`；sticky/action 臂走 noticeService（导出成功 sticky+action、「未启动仿真」句柄化 dismiss）；noticeTimer/setNotice 拆净；en.ts『未启动仿真』独立键退役——旧用法＝setNotice 子串检查，句柄化后零使用点）＋G16（dragDepth 计数 ref 拆净——根 onDragOver 幂等置位、dragleave `target===currentTarget` 守卫、drop/dragend 双清、文件夹行 dragover 根让位——落法取「置位＋守卫清」而非 dragenter/dragleave 配对：文件夹行 stopPropagation 下配对破对称）一批落（`b2fcdd6`，wb-found 70 号）；**本档 16 条清零**。

## 一、src-tauri/src/search.rs——替换引擎本体（05-P2-2 深挖）

### G1【P2·原子性/撤销包】替换半途写炸＝Err 信封不带 batchId——已起撤销包失联，部分成功对用户不可撤销

> ✅ **R521 销账**（提交 `66164cc`）：循环内 Err 折进 Ok 信封——`truncatedReason:"error"`＋`failedFile`/`failedReason` 点名＋`batchId` 照递（`undo_batch.unwrap_or(0)` 进回包）；SearchView 信封分支点名失败档（`pushReplaceUndo` 在前＝撤销照挂）＋照旧重搜；desktop.ts `ReplaceReceipt` 契约补三字段（failedFile/failedReason 为 required `string | null`）。证人＝cargo `replace_midway_write_failure_folds_into_envelope`（Windows read-only 注入写炸：信封字段/盘上真相 a 换 b 拒 c 未碰/撤销射程 restored=2——首颗 bundle 写失败 batchId>0 但包不存在的退化案可接受，前端 undoLastReplace 有诚实失败脸）＋vitest r521failClosed G1 前端源码钉（信封分支＋三序：撤销＜信封＜重搜）。

- 证据：`search.rs:488` 循环体 `match replace_in_file(...)?`——**Err 整单上抛**；replace_in_file 内部次序＝起批（:422-424 `begin_undo_batch`，**起批即清整棵 undo-batches 根**，snapshots.rs:378-382）→写前字节进包（:425）→落盘（:427）。undo_batch 号只活在 Ok 路径局部变量里，`?` 上抛时**丢弃**；两处错误串（:426/:428）都不带 id。
- 机制：R501 撤销包（`.vv/undo-batch/<id>`）之所以存在，正是因为快照 KEEP=20 剪枝让「快照网可退」对大批是空话（snapshots.rs:360-361 自陈、search.rs:758 测试钉「撤销射程＝全量改动档」）——Err 一抛，前端 SearchView.tsx:171-173 只拿到错误串，`pushReplaceUndo`（:163）永不执行：**改到一半的 N-1 个文件真被换了、写前字节躺在包里、UI 撤销钮永远出不来**；错误信封无结构化字段可补带 id。附带脸：SearchView catch 后**不重搜**（:170 只在成功路）＝陈旧清单继续可点单换。
- 触发：第 3/10 颗档被独占（Windows sharing violation）或盘满/快照写失败——真实高频面。参照：本仓「部分完成必须点名＋给退路」（save_export_at 整单 Err 说人话）。修法：循环内 catch 折进 Ok 信封（truncatedReason:"error"＋failedFile＋已起 batchId——包与号都还在，只差递出来）。

### G2【P2·数据完整性】替换写回走 `from_utf8_lossy`——非 UTF-8 档静默改码，全文件无效字节被持久化成 U+FFFD

> ✅ **R521 销账**（提交 `66164cc`）：`std::str::from_utf8` 严格解码失败＝`Ok(None)` 跳读（与超帽/二进制/读不动同桶——「读不动它」说同一句话）——写面家族的「UTF-8 往返」闸补上这颗唯一绕行的批量写手；`from_utf8` 借 `&bytes` 不 move，:425 写包 `&bytes` 照用。证人＝cargo `non_utf8_files_are_skipped_not_lossy_rewritten`（Latin-1 `0xE9` 档字节一颗不动 ⛔ U+FFFD 毁档＋同枪合法 UTF-8 含 CJK 档照换——⛔ 顺手把合法档也跳了）。

- 证据：`search.rs:395` `String::from_utf8_lossy(&bytes)` → :396-418 在 lossy 串上替换 → :427 write_with_snapshot **落盘 lossy 版**。二进制探针只查前 8KB 的 NUL（:392）——Latin-1/GBK 遗留编码的 .v（高位字节、无 NUL）照样进替换。
- 机制：只要 count>0，整档按 lossy 重编码写回——**与查询无关的每一段无效字节都变成 EF BF BD**，变音字符/中文全毁。对照：写面家族其余写手（protocol.rs write_text_at）有「UTF-8 往返」闸（fs.writeTextFile 五道闸之一），replace_in_file 是唯一绕过这颗闸的批量写手；搜索侧同款 lossy 只进回包（显示无害），替换侧把它持久化了。
- 触发：全仓替换打到一颗老编码档（共用词 wire/模块名）→静默毁档；撤销包能字节级退但用户不点撤销就不知道发生过。参照：VS Code 替换保字节（只重写命中的字节区间）。修法：`String::from_utf8` 失败＝Ok(None) 跳读＋进 G1 的 skipped 分桶（与「读不动」同桶说真话）。

### G3【P3·并发】双 replace 批互撕撤销包：begin_undo_batch 清整棵根＋跨进程号归 1

> ✅ **R522 销账**（提交 `14bd277`）：起批/撤销双临界区——线程闸（`UNDO_BATCH_THREAD_LOCK`，同进程双窗起批串行化）＋OS 锁（`.vv/undo-batch.lock` 字节锁，跨进程互斥）＋盘扫起号＋`UNDO_BATCH_FLOOR` 只升不降（外来残余包 id=3 ⇒ 新批 >3；零写批后地板不回退）。`replace_in_file` 末参带 `UndoBatch`（起批失败折「这一枪没写盘」进信封），`undo_replace_batch` 入口自持同一临界区（⛔ 与在飞起批赛跑撕账）。落法取「临界区」而非「占位一步」：目标等价（清树只在临界区内发生），机件更省。证人＝cargo 新测试 3：盘扫号地板（`undo_batch_ids_scan_the_disk_not_the_process_counter`）＋批等批（`a_later_batch_waits_for_the_in_flight_one`，A 持柄 B 阻 500ms）＋undo 等批（`undo_waits_for_the_in_flight_batch`）；变异 M-G3a/b/c 全红。M6（undo-edit TOCTOU，33 号档）不在本刀射程。

- 证据：`search.rs:482-488`（全程无引擎级串行化——SNAP_WRITE_LOCK 只护单次写，不护「begin→包→写」序列）× snapshots.rs:378-382（begin＝remove_dir_all 整树＋进程内单调号「重启归 1」:374-375）。① 同进程双窗：A 批写到一半，B begin **清掉 A 已记的写前字节** ⇒ A 回包 batchId 只罩得住尾巴档——search.rs:758 测试钉死的承诺在并发脸下静默失效。② 双进程同根：两进程 UNDO_BATCH_SEQ 都从 1 起号，A 的 undo(batchId=1) 可命中 B 的包＝**顶名退**（盖回的不是 A 的写前正文，回包 restored 照报成功）。
- 触发：两窗/两实例各点一次「全部替换」＋时间窗重叠（大批秒级窗口足够）。参照：M6（undo-edit 单槽 TOCTOU）同族——begin 改「查空＋占位一步」（claim_seq_slot:65-80 现成形状）或 deskLocal 臂加工程级互斥。

### G4【P3·家族闸】undo 盖回写面无 junction 闸＋包内 rel 不验路径——05-P2-1 家族的 R501 第二调用点，且「信任自家包」政策同函数双标

> ✅ **R522 销账**（提交 `14bd277`）：盖回循环每 rel 双闸——先 `api_rel`（词法：混写段/`..` 点名）再 `refuse_link_escape`（真路径：根内 junction/symlink 真落点在工程外拒），拦下进 failed 点名（「撤销包里的 {rel} 可疑：」前缀，⛔ 一颗坏档整单拒——与尺寸自验同信任级）；撤销临界区锁开不成＝IO_ERROR 照实拒。证人＝cargo 新测试 2：`\u{0430}bc.v` 混写点名＋good.v 照回（`undo_refuses_lexically_suspect_rels_from_a_tampered_bundle`）＋mklink /J 逃根点名＋根外 SENTINEL 一字不动（`undo_refuses_link_escape_targets_from_a_tampered_bundle`）；变异 M-G4a/b 全红。

- 证据：`search.rs:555` write_with_snapshot(root, &target, &bytes)——rel 来自撤销包目录树，全函数无 refuse_link_escape；:538-541 注释自钉「包是我们自己写的 ⛔ 再当不可信输入重验」，但同函数却对包内文件**验了尺寸**（:551-553）——「不信任」与「信任」同函数各取一半。且 write_with_snapshot 的判据是词法 strip_prefix（snapshots.rs:89-91）：手改包里塞 `..` 段可穿根落盘。
- 触发：包被手改/被 M1 族写面投毒＋用户按撤销。可达链长＝P3；家族普查（05-P2-1 只点名 :419）没把 R501 新增的这处写面收进名册。修法：盖回前 refuse_link_escape 一行＋包 rel 过 api_rel 同款词法闸（与尺寸自验对齐）。

## 二、src/components/SandboxFileTree.tsx

### G5【P2·状态机/数据形状】行内改名输入框的初值是**全路径**——文件夹里的文件按铅笔→回车/失焦＝文件被静默再嵌一层子目录

> ✅ **R521 销账**（提交 `66164cc`）：上游＋下游双闸——铅笔 `setLocalRename({key: f.id, value: baseName(f.name)})`（死兜底随删：isRenaming 成立 ⇒ localRename 必在且 key 相符）＋handleFileRenameCommit 文件臂 `name.split('/').pop()` 剥手输路径段（目录归属只由 dirOf 单一主人拼——`sandboxStore.rename(tgt.key, dir ? dir + '/' + leaf : leaf)`）。part/gate 臂不带归一（G7 的 V_SB_NAME 门射程，另刀）。证人＝vitest r521failClosed G5 源码钉（铅笔正钉＋`value: f.name` 负钉＋`dir + '/' + name` 负钉）。

- 证据：`SandboxFileTree.tsx:212` 铅笔点击 `setLocalRename({key: f.id, value: f.name})`（**f.name＝全路径** `sub/a.djs`）；:194-197 输入框 defaultValue 条件恒真走 localRename.value（**baseName 兜底是死码**），框里显示 `sub/a.djs`；:199-203 Enter/blur 把整串原样上交。
- 机制：SandboxCanvas.tsx:3048-3077 handleFileRenameCommit 拿到 `sub/a.djs` 后**再前拼一次当前目录**（:3075 dir＝sub）→ `rename(id, "sub/sub/a.djs")`。用户「点铅笔→没改→点别处（blur 提交）」＝文件无声搬进 sub/sub/；对照右键对话框路径（:3229）defaultValue＝baseName 是对的。文件夹行无此病（:258 末段）。
- 触发：任何子文件夹内文件的行内改名——R40 主打的默认入口。参照：VS Code 行内改名只显基名。修法一行：value 改 baseName(f.name)（顺带删死兜底）＋handleFileRenameCommit 补归一。

### G16【P3·CSS/拖拽】根投放区高亮滞留：dragDepth 用 dragover 事件计数——连续 dragover 只加不减**——SandboxFileTree.tsx:292 根 onDragOver 每次 ++（持续事件）＋:157 文件夹行 stopPropagation；onDragLeave 只在跨边界各减一 ⇒ 悬停文件行再移入文件夹行恒 >0——根虚线与文件夹高亮**同屏常亮**直到 drop。纯视觉（applyDrop 双保险守着）。修法：dragenter/dragleave 配对或只 dragover 置位＋dragend 清位。

> ✅ **R523 销账**（提交 `b2fcdd6`）：取档给两案中的「只 dragover 置位＋清位」而非 dragenter/dragleave 配对——文件夹行 stopPropagation 下配对破对称，置位＋守卫清不依赖事件配对。dragDepth ref 全拆：根 onDragOver 只 `setDragOverRoot(true)`（幂等置位，连续 dragover 无漂移）；onDragLeave `e.target === e.currentTarget` 守卫才清（子行间挪动的 dragleave 是冒泡噪声）；onDrop 双清（dragOverRoot＋dragOverFolder）；文件夹行 dragover 加 `setDragOverRoot(false)`（根虚线让位——同屏双亮的反面）。证人＝vitest r523p3Batch6 G16 源码钉 6（dragDepth 负钉＋置位/守卫/双清/让位正钉）；变异 M-G16 删守卫全红。

## 三、src/components/SandboxCanvas.tsx

### G6【P2·状态机】reconfigureCell「先删后建」＋多数菜单分支不验 null——重建失败＝器件连同连线凭空消失，还 toast「已重建为 N 位」

> ✅ **R521 销账**（提交 `66164cc`）：取「失败回灌」而非「spawn 成功后再摘」（老器件还在图上时同 id addCell 撞键不可行）——spawn 炸时老器件原样放回（`paper.model.addCell(old)`）＋按 linkSpecs 接回刚摘的连线（id/引用不变，图＝没下过刀），⛔ commit（盘上从未有过「消失」这态）、scheduleDrc 收账；sandboxCellMenu 新 `rebuildOrSay` helper（返回 boolean）统一 **17 处**重建臂验空（NARY 臂已验不动；signed 三臂为档外同病顺手收编——同一疾病同一把刀）＋applyBusDialog 验空念「重建失败：器件保持原样」。证人＝vitest r521failClosed G6 行为案（reconfigureCell→null：念「保持原样」⛔ 照念成功 toast；success 对照案）＋回灌源码钉（spawn＜判空＜addCell(old) 三序＋回灌分支 ⛔ commit）。

- 证据：`SandboxCanvas.tsx:1336-1338`——先删连线 l.remove()＋老器件 old.remove()，**然后**才 spawnCell（整段 try/catch `catch { return null; }`）；:1339 `if (!cell) return null` **在删除之后**，commit（:1365）只挂成功路。消费侧：sandboxCellMenu.ts:86-98 NARY 臂验了 rebuilt（但器件已删，「重建失败」时图上已没这颗）；**其余全部重建臂不验**——Dff 位宽/初值（:128-139）、Mux 两臂（:151-165）、稀疏选择器三臂（:167-197）、位扩展两臂（:198-212）、合/分线器两臂（:213-231）、切片两臂（:232-257）、存储器两臂（:354-370）失败照样 toast「已重建为 {n} 位」。applyBusDialog（:1371-1378）同样不验。
- 机制：构造抛的实料＝merged 里来自存档的 ctorParams 原样进 ctor（:1314，手编 .djs 的畸形 polarity/rdports/states）＋数字窗口外形状。失败时器件＋连线已移除、commit 未推——**撤销栈顶仍是删除前快照**（Ctrl+Z 可救但没人告诉用户）；成功 toast 与空画布并存＝「按了没反应」的更坏变体「按了谎成功＋东西没了」。
- 参照：本仓「⛔ 静默吞错」＋「先成后写」（R507 editGraph 撤销包先成后写＝盘不动）现成纪律。修法：spawn 成功后再摘老器件（或失败即回灌老 cell），八处臂统一验 null。

### G7【P3·命名闸双标】行内改名/自定义门名/「保存为部件」三处无 V_SB_NAME——同一棵树里对话框路径有闸、铅笔路径裸奔

> ✅ **R522 销账**（提交 `14bd277`）：四口统一过 V_SB_NAME——行内铅笔 file 臂（handleFileRenameCommit）/folder 臂（handleFolderRenameCommit）、工具栏 handleSaveGate（setGateError 落地前最后一道）、右键「保存为部件」（sandboxCellMenu save-part onCommit→ctx.showToast）；`a:b`/`*?`/`<>|`/内部 `/` 照拒；R521 G5 的 leaf 剥离保留为纵深。证人＝vitest r522familyGates G7 行为案 4（坏名 `a:b`/路径 `sub/x`/好名 `half_adder`/空名）＋源码钉（两口 `const verr = V_SB_NAME(name);`＋sverr 两钉）；变异 M-G7a/b/c 全红。

- 证据：对话框路径全带闸（SandboxCanvas.tsx:3209/3229/3247/3251/3257/3288/3292 askFs validate: V_SB_NAME）；裸奔三处——①行内铅笔改名 SandboxFileTree.tsx:200/261→handleFileRenameCommit:3049-3050（只 trim）；②工具栏自定义门名 handleSaveGate:2826-2827（只 trim）；③右键「保存为部件」sandboxCellMenu.ts:385-393→SandboxCanvas.tsx:1410-1420 直接 saveGateFromCellsToFolder。`a:b`/`*?`/`<>|` 原样进 store 与**部件名/celltype**——部件名带 `/` 会在 buildFolderTree（SandboxFileTree.tsx:50-76 按 `/` 切）里裂成目录＋文件、绑定/解析按名查找的面翻面（store.rename 的 `foo/bar` 跨目录写法是**半支持**——store:254 自钉）。
- 参照：13 号档 V4-3 同族——沙盒独立实现的另一半；修法同刀：三处入口统一过 V_SB_NAME（catalog 现成判据）。

### G8【P3·静默 no-op】文件夹改名撞已有名＝renameFolder 静默 return，两条改名入口都无脸

> ✅ **R522 销账**（提交 `14bd277`）：renameFolder void→boolean 回值说话——撞名 false（真失败）＋no-op true（「a/b」改「b」＝newPath 与 oldPath 相等，判在撞名**之前**，⛔ 把「改成自己的名字」误报成「已有同名文件夹」）；handleFolderRenameCommit 拿 false ⇒ toast 点名（en.ts 新键「重命名文件夹失败：已有同名文件夹」），no-op＝true 照常走完同步（⛔ 假失败 toast）。次角（改成与现有**文件**同名不拦）留观察项。证人＝vitest r522familyGates G8 行为案 3（撞名 false/no-op true/真改 true＋文件随迁）＋源码钉；变异 M-G8a/b 全红。

- 证据：`sandboxStore.ts:304` `if (loadFolders().includes(newPath)) return;`——**返回 void**；handleFolderRenameCommit（SandboxCanvas.tsx:3082-3088）调完不看回值、无条件 syncAfterFsOp、无 toast。触发：把 a 改名成已存在的 b＝什么都没发生屏幕零声。对照 N1 修刀：move 臂已回 bool＋按回值说话（store:358），**rename 臂漏了同一刀**。次角：拒绝判据只查文件夹集，改成与现有文件同名不拦。修法：renameFolder 回 bool＋两臂按回值 toast。

## 四、src/lib/sandboxCellMenu.ts

**G9【P3·帽/脸矛盾】内存批量填充只盖前 256 字，菜单却自许「全部清零/全部置 1」**——sandboxCellMenu.ts:278 `Math.min(1<<abits, 256)` 而同文件地址位宽输入允许 1–12（:364-368，4096 字）；abits≥9 点「内存全部置 1」只处理前 256 个地址、toast 对 3840 个未动字谎报全量。参照：05-P2-2 显示侧变体。修法：帽提到 4096 或 toast 带诚实折头。

> ✅ **R523 销账**（提交 `b2fcdd6`）：帽/脸矛盾双保险——帽提 `1 << Math.min(Math.max(abits, 1), 12)`（输入面 1–12 的**真全部**：abits=10 的「全部置 1」旧形只动 1/4 还谎报全量）＋abits>12（手改 .djs）防御帽 4096＋toast 诚实折头（「内存已置 1/已清零（地址位宽超常，仅前 4096 字）」）；MemoryViewModal.fillAll 同尺（展示帽 256 保留——有诚实标注）。证人＝vitest r523p3Batch6 G9 行为案 4（abits=10→1024 字、12→4096、14→防御帽 4096＋折头、3→8 对照）＋源码钉 2；变异 M-G9 改帽全红（3 案）。

## 五、src/lib/annotationCell.ts

**G10【P3·还原缺角】展开图叠加路（overlayAnnotations）不还 noteFontScale/noteUserSized**——annotationCell.ts:462-481 只还 id/size/angle/mirror/label；对照另两条还原路都带了这对 prop（sandboxSerialize.ts:57-60、sandboxLoad.ts:144-145 注释自钉「丢了它重开拉伸就白做」）。机制：内部电路展开图重建的便签 noteScaleOf 回落 1＝**盒子按存档 size 放大、字号按 1 画**＝字小框大；18 号档 C4 盘点的是 loadCells 的 attrs 缺角，这条叠加路不在 C4 普查清单里（**第三条还原路**）。顺带 :469 也未还 attrs（C4 同族镜像）。

> ✅ **R523 销账**（提交 `b2fcdd6`）：第三条还原路补还 `noteUserSized`/`noteFontScale`（sandboxLoad :167-168 同形，addCell 前落）；attrs 还原**明确跳过**——renderNote 拥有 label 最终 DOM（annotationCell.ts:240 自钉 joint 视图不监听这两颗 prop），attrs 还原对注释无渲染面，C4 镜像角不扩刀。证人＝vitest r523p3Batch6 G10 行为案 2（FakeAnn 桩记录 set：叠加后 noteFontScale=1.5/noteUserSized=true 在场）＋三路同尺钉（sandboxSerialize/sandboxLoad/overlayAnnotations 各含两 set）；变异 M-G10 删一对 set 全红。

## 六、src/app/KeybindingsView.tsx

**G11【P2·全局输入冻结】改绑捕获态在面板隐藏后仍全窗吞键——dockview 背景页保持挂载，用户打不了字而捕获提示条在看不见的那页**

> ✅ **R521 销账**（提交 `66164cc`）：双事件闸——`props.api.onDidVisibilityChange((e)=>!e.isVisible)`（切走 tab）＋`onDidActiveChange((e)=>!e.isActive)`（同组点到邻面板）即退捕获（清 captureFor/captureErr ⛔ 留半张脸；dockview-core 8.8.0 PanelApi 两事件均验，订阅返回 Disposable.dispose()）；`_props` 弃用形摘除（props 接进来）。点本页铅笔前必先激活面板（mousedown 时序）＝无误退窗口。证人＝vitest r521failClosed G11 源码钉（双闸＋退场清账＋dispose＋`_props` 负钉）。

- 证据：`KeybindingsView.tsx:56-78` 捕获 effect 挂 window keydown capture＋preventDefault+stopPropagation（**全键无差别吞**＝设计「抢先全局处理器」）；退出条件只有 Esc／再点铅笔／面板卸载。dockview 背景 tab **不卸载**只隐藏⇒用户点了铅笔→切去别的 tab（无 blur 兜底）→捕获监听继续活着。
- 机制：此后全应用每一个键（Monaco 打字/快捷键/其它面板输入框）都被这颗看不见的 capture 吞掉——屏幕上唯一提示「按下新键位，Esc 取消」挂在**隐藏页**里，用户视角＝「键盘突然全坏」；唯一出口是想起 Esc 或点回键位页。
- 参照：VS Code 键位录制绑定在编辑器表焦点上（失焦即取消）。修法：捕获 effect 加可见性闸（dockview api.isVisible/active 事件退出捕获态），或捕获前先 focus 本页行（失焦即撤）。

## 七、src/app/RenameReview.tsx（＋renameCrossFile.ts）

**G12【P3·诚实脸】执行结果句只报失败计数不点名——failed 数组里明明有档名**——renameCrossFile.ts:220 failed.push(path)、:225 结果句只拼 {f} 个文件写失败；RenameReview.tsx:110-114 原样渲染。对照撤销腿：同文件撤销失败有「留在撤销账里可重试」指路（:247），执行失败连哪颗都问不到。触发：十文件批 2 颗写失败——用户逐颗开文件对照才知道哪两颗没改成。参照：05-P2-10「跳过的档本身是用户必须知道的事实」同判——至少帽 3 个点名＋`…`。（Esc 键/busy 锁/done 相勾选禁用/撤销一层快照＋失败留账重试形状核对为正——不另立。）

> ✅ **R523 销账**（提交 `b2fcdd6`）：执行结果句点名——『{f} 个文件写失败』后拼 `failed.slice(0, 3).join(t('、'))`＋超 3 省略号（externalDrop.ts:88/ExplorerOps.tsx:337 的先例形）。证人＝vitest r523p3Batch6 G12 行为案 3（2 失败点名、4 失败帽 3＋…、0 失败对照——mock 桌面读写桥真跑 renameCrossFile）；变异 M-G12 删点名全红（2 案）。

## 八、src/app/Home.tsx（＋openWindowDecision.ts）

**G13【P3·回执半环】开工程「新窗」臂 fire-and-forget——宿主拒单＝点了没反应＋unhandled rejection**——Home.tsx:250/260/312 三处 `void openProjectWindow(...).then(reportOpen)` 无 catch；openWindowDecision.ts:129 新窗臂不 await 不 catch。对照：同窗换根臂有完整诚实脸（:59/:96 catch→honest flags→reportOpen）。触发：选择器成功→决策「新窗」→宿主那枪失败＝零反应。「打开工程文件夹…/最近工程/重开当前根」三口同病。参照：06 号档 P 同族（同文件 createDoc 已修出脸，这颗同页漏网）。修法：await＋catch 折进 OpenProjectOutcome。

> ✅ **R523 销账**（提交 `b2fcdd6`）：回执折进 OpenProjectOutcome 新 `openError` 字段（reporters 已有 honest/rememberWhy 同形消费）而非新 toast 通道——`spawnNewWindow` 单主人（await＋catch 折回执 ≤200 字）；主臂 `await spawnNewWindow(root, out)`；honestFallback 改 async：spawn 拒单 ⇒ honest=undefined（⛔ 谎称「已在新窗口打开」——双写矛盾让位）；Home 三口＋IdeShell 两口各挂 `.catch(reportOpenFailure)`（『打开工程没成：{e}』——Home→状态行、IdeShell→错误 notice）。证人＝vitest r523p3Batch6 G13 行为案 4（spawn ok/拒单、honestFallback 拒单 honest=undefined、成功 honest 照旧）＋五口 catch 钉＋ideShell.test pin 更新；变异 M-G13 删一口 catch 全红。

## 九、src/doc/DocApp.tsx

**G14【P3·浮层栈】三张 fixed 错误脸同位叠放互遮＋fixed 逃逸面板——只有最顶层那张可读可关**——DocApp.tsx:268-316 saveErr（z90）/saveRefused（z91）/bindFail（z92）全部 fixed top:8 left:50% 同位；:305-306 只处理 bindNote vs bindFail 互斥，**三红黄之间无互斥无堆叠账**——保存失败＋绑定失败并发时 z92 盖 z90，两句只可见一句；fixed 定位在壳内 DocPanel 里画出 dockview 面板盖住整个窗口顶。参照：16 号档 U13（浮层栈账）／07 号档三脸分工被叠放几何吃掉。修法：三脸纵向顺次排或并入 noticeService 队列。

> ✅ **R523 销账**（提交 `b2fcdd6`）：取档给两案中的「纵排容器」而非并入 noticeService——保全部 data- 锚与「知道了」/`data-doc-bindfail-dismiss` 收条（tauriMirror 钉 data-doc-bindsaved/data-doc-bindfail-dismiss 按锚认脸）。三脸（saveErr/saveRefused/bindFail＋bindsaved）收进一张 `data-doc-error-stack` 容器：fixed top:8/zIndex 92 只容器一处、flex column gap 6 纵排——并发时逐张可读、逐张可关；条件含 `bindNote && !bindFail`（互斥照旧）。跨面板 fixed 逃逸归 16 号档 U13 浮层栈账大账（本刀只治同面板互遮）。证人＝vitest r523p3Batch6 G14 源码钉（容器＋fixed 几何唯一＋zIndex 92 唯一＋五锚在场＋互斥句）；变异 M-G14 破容器纵排全红。

## 十、src/canvas/CanvasToolbar.tsx（＋CanvasApp）

**G15【P3·收编欠账】画布页自带手搓 notice 计时器——useTransientNote「唯一实现 ⛔ 再手搓」宣言外的第六颗**——CanvasApp.tsx:118-127 自写 notice state＋timer（6s flash）＋sticky 变体；同页族 DocApp 已迁 useTransientNote（DocApp.tsx:54），hook 头注明钉「⛔ 再手搓第三遍」。行为漂移点：flash() 换条时顺带清掉 sticky 成功条及其「打开所在目录」钮（:122-125），与 noticeService 的「action/sticky 只显式覆盖」口径（noticeService.ts:182-186，N2 修的就是这族）不一致。修法：迁 useTransientNote＋sticky 成功条改 noticeService（SandboxCanvas 同款）。

> ✅ **R523 销账**（提交 `b2fcdd6`）：按 N2「action/sticky 只显式覆盖」口径分家——transient 臂迁 `useTransientNote(6000)`（`{ note: noticeLine, flashNote: flash, clearNote: clearNoticeLine }`，render 块 `data-canvas-notice` 锚保留）；导出成功 sticky+action → `showNotice(..., { sticky: true, action })`（SandboxCanvas 同款，flash 换条不再吞成功条及其「打开所在目录」钮）；handleCanvasError/handleCanvasRunningChange → noticeService（「未启动仿真」sticky `simStopNoteRef` 句柄化——running 恢复按句柄 dismiss，旧形 setNotice 子串检查随之退役：en.ts『未启动仿真』独立键摘除＋i18n.test marker 复用案同移——句柄化后零使用点）；noticeTimer/setNotice 全拆。证人＝vitest r523p3Batch6 G15 源码钉 8；变异 M-G15 改 hook 形全红。

## 阳性备案（防重复报）

- **导出三脸**：CanvasApp reportExport（:246-271）savedAs＝sticky＋覆盖快照版号＋「打开所在目录」/noCircuit/cancelled/failed 三落分说；SandboxCanvas handleExportSvg（:2610-2645）同构；导出钮编译中不禁用＝导上一份产物自洽。recompile 钮 disabled={compiling} 在位。
- **SettingsDock**：本体 30 行干净；embedded 门控两处都在（CanvasApp.tsx:673、DocApp.tsx:267）。
- **SandboxToolbar**：disabled 态全面、savingGate Esc 清账、两套 simSpeed 量纲同表——无新病。
- **sandboxCatalog/deviceParams**：sparseSelBits 位宽、ctorParams 对称契约、paramValue BigInt 降维核对为正；numbase 不序列化是档内自钉已知限。
- **searchReplace.ts/searchLogic.ts**：replaceOne「先验证再落笔」、isBoundaryEngineMiss 归因、host/local 双形撤销账＋重试收敛——无新病。
- **useTransientNote/noticeService**：重入重计时/holdNote 语义/N2 去重/sticky 挤帽/action 守卫/历史账 50 帽全部在位。
- **CommandPalette**：四手势互斥、lineRankD 闭包取原 it.title、截断诚实注、`#` 臂状态行——行级复核无新病（:161-167 wsIdx 无 catch＝01 在册；无 memo＝01-P2-6 在册，不立）。

## 修复排期建议

1. ~~**G1/G2（P2·替换引擎失败/并发半环）**：Err 折 Ok 信封带 batchId＋from_utf8 失败跳读——「悄悄改坏用户数据」级的一批~~ ✅ 销（R521 `66164cc`，wb-found 68 号）
2. ~~**G6（P2·先删后建）**：spawn 成功后再摘老器件＋八处臂验 null——「谎成功＋东西没了」根治~~ ✅ 销（R521 `66164cc`，wb-found 68 号——落法取「失败回灌」：同 id addCell 撞键不可行，失败原样放回）
3. ~~**G5（P2·行内改名全路径）**：value 改 baseName 一行——R40 主打入口的静默再嵌~~ ✅ 销（R521 `66164cc`，wb-found 68 号——上/下游双闸）
4. ~~**G11（P2·捕获态冻结）**：可见性闸——「键盘突然全坏」根治~~ ✅ 销（R521 `66164cc`，wb-found 68 号——visibility/active 双闸）
5. ~~**G3/G4/G7/G8（P3·家族闸双标）**：M6/G4/G7/G8 同刀（占位一步＋junction 闸＋V_SB_NAME 统一＋回 bool）~~ ✅ 销（R522 `14bd277`，wb-found 69 号——G3 落法取临界区锁而非占位一步：线程闸＋OS 锁＋盘扫号地板，目标等价机件更省；M6 undo-edit TOCTOU 在 33 号档射程，不在本刀）
6. ~~**P3 其余**：G9 帽诚实折头·G10 第三还原路·G12 失败点名·G13 回执半环·G14 三脸顺次排·G15 收编迁 hook~~ ✅ 销（R523 `b2fcdd6`，wb-found 70 号——G16 同批顺收：dragDepth 拆净改「置位＋守卫清」；**本档 16 条全部清零**）
