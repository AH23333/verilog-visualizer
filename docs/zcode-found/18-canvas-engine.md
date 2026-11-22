# 审查⑱：画布引擎面逐行级深审（只读深度审查）

- 审查快照：分支 `agent` · HEAD `5a87f9b`（R513+）· 2026-11-20
- 口径：**绝对只读**；产品心脏面（历史回归最多发区——r18 undo 栈断/r33 粘贴命名/R454 五视图连带都在这）的下一层；防重复基线＝01/13/15/16 号档＋KNOWN_ISSUES_2026-11-08；已修不重报＝r18 三链/R33 闸锚/R483 分帧/R476 折叠跳过/R478 间隔判据/R480 RCE 关阀
- 方法：SandboxCanvas.tsx 3804 行全读＋Canvas.tsx 1200 行＋九件 lib/canvas 辅助（viewBatching/sandboxLoad/sandboxSerialize/subcircuit/gateSystem/cellMirror/sandboxDrc/simClock/autoRecompile）＋新内核五件（graphModel/graphAnalysis/graphCdc/graphTiming/graphImpact/graphDrc/graphHierarchy/graphExpr/circuitsEdit/circuitsPatch）＋protocol.rs 的 Rust 镜像（circuits_patch_core/circuits_edit_core/graph_static_ports/graph_cdc_reply）
- **本版更新：R517 销账注记（2026-11-20）**——在岗代理已把本档 **C1-C5 五条 P2 全部施工销账**（P2 清零；R517 一批一提交 `eb5a071`，变异九刀 M1-M9 全红全还原净；施工档＝wb-found 64 号）：①五条 P2 各收账留批号；②总评两段注记（faithful 缺角已补、挂死类负向夹具已按「内联合成档直钉」落地）；③排期建议 1-3 勾销。余 P3 × 7（C6-C12）在册（C6 未随 C1 顺手——不同 handler，归 P3 批）
- **本版更新：R541 销账注记（2026-11-22）**——在岗代理已把本档 **C6-C12 七条 P3 全部施工销账**（P3 清零；R541 一批一提交 `7811b5c`，变异十一刀全红全还原净；施工档＝wb-found 88 号）：①七条 P3 各收账留批号；②排期建议 4 勾销。**本档 12 条全销结案。**
- **总计 12 条：P2 × 5（C1-C5，R517 全销），P3 × 7（C6-C12，R541 全销）——12 条全销结案**

## 总评（画布引擎总体判断）

**最脆一环＝「faithful 逐字节还原链」的缺角，不是主干。** R468/r18 把主干修扎实了（内部图 id/netname/线 id 还原、活图形状统一——本轮逐行复核成立），但快照比对 `h.stack[h.idx] !== snap` 是全有或全无的逐字节闸，任何一处还原缺口都把一次普通的 undo/redo 变成「幽灵入栈＋redo 截断」，症状与 r18[8] 全同、低频操作后静默发生——**C3（Subcircuit mirror 不走还原链）与 C4（Annotation instance attrs）就是这条链上现存的两个缺角**，也是下一次「undo 坏了」报障最可能的来源。commit 快照比对本体在 mirror/旋转/总线组编辑下**逐字节稳定**（运行时信号值不进白名单、angle/mirror/groups 全在 DEVICE_PARAM_KEYS、多选旋转的浮点确定性成立）——问题只在装载侧的字段遗漏，不在序列化侧。（**R517 注**：C3/C4 两缺角已补——装载侧与 pasteClipboard 等高，尺在 canvasFaithfulGuards。）

**内核两翼一致性结论：一致性好到「坏也一起坏」。** circuitsPatch/circuitsEdit 的 TS 正本与 protocol.rs 镜像逐条对过——词表、四码信封、检查顺序、receipt 形状、文案逐字镜像，fixtures 成对夹具覆盖主链分支；graph 九颗双臂同为真镜像。代价是两处**两翼同形的真洞**（C2 cdc 链走挂死、C5 staticPorts 行数烧穿）——成对夹具拍的是回执，而这两类输入根本产不出回执（挂死/烧资源），**夹具网对「挂死类」结构性失明**，建议补「限时杀超时」型负向夹具。其余算法抽查全绿：Tarjan 迭代版正确、timingShape 环→null＋truncated 传播诚实、hierarchy 双帽完备、graphExpr 定点迭代有界。仿真循环面是本轮最干净的一块（R478 判据主人落实、X25 seq＋manualToggle 双闸、stop→restart 无残留）；大 effect 状态机在「重跑断栈」方向已闭合（25 颗 dep 身份逐一核过恒定、cleanup 腿完整）——**残余风险全部转向「陈旧闭包」方向（C1/C6），与 16 号档 IdeShell SourcePanel 的 effect 网同族：省 deps 换恒定身份的架构代价开始从「断栈」转嫁为「吃旧值」**。下刀建议：把 SandboxCanvas 的菜单/handler 群统一收到 R502 canvasPushRef 的「ref 持本次渲染闭包」形状上，一颗修 C1/C6 两族。（**R517 注**：C2/C5 已双翼补齐；「限时杀」负向验证按「内联合成环档直钉＋挂 30s 杀」落地——成对夹具拍不到回执的挂死类靠它取证；C1 已收 ref 形状，C6 是另一颗 handler 未顺手。）

## P2（5 颗）

### C1【P2·陈旧闭包】画布空白右键菜单的三个导出口全部冻结在首帧闭包上——网表/JSON 两颗死键、SVG 丢文件名 ✅（R517 销）

**✅ R517 销账**：菜单体改 `openBlankMenuRef` 每帧赋新闭包（activeFile/handler 永远当帧），稳定蹦床 `const openBlankMenu = useCallback((x, y) => openBlankMenuRef.current(x, y), [])` 身份恒定——画布重建 effect 的 deps 不因菜单体重赋翻新（canvasPushRef 同款形状）；gatesRef 注释随刀改口。尺＝tests/unit/canvasFaithfulGuards.test.ts C1 三案（ref 每帧闭包＋蹦床恒定＋三导出口仍在菜单体内）。C6 未随刀（onKey gridSize 陈旧是另一颗 handler，归 P3 批）。

- 证据：`openBlankMenu` deps（:1580-1583）不含 `activeFile`，而菜单体 :1576 `if (activeFile) handleExportDjs(activeFile)`、:1574-1575 直引三个每渲染重建的普通 handler（:2610/:2649）——闭包各自捕获首帧的 `activeFile`（null）。`openBlankMenu` 全部依赖恒定身份⇒useCallback 永不重造⇒大 effect（:2533-2536 列进 deps）每次重建捕获的永远是首帧那份。
- 触发：开沙盒→放电路→右键画布空白→「导出综合网表 (.v)」→**什么都不发生**（:2650 `!activeFile` 早退无 toast）；「导出 JSON」判空永假；「导出 SVG」文件名回退通名。对照 SandboxToolbar（:3504-3506 props 每帧新鲜）＝只有右键这条路坏。
- 参照：同文件 R502 的 `canvasPushRef`（:2985-3004「ref 持本次渲染闭包，监听只注册一次」）就是正解形状。修法：openBlankMenu 走同一条（C1/C6 一颗修两族）。

### C2【P2·挂死】graph.cdc 同步器链走无 visited 集——同域 DFF 环＝无限循环，两翼同挂 ✅（R517 销）

**✅ R517 销账**：链走起手 `chainSeen = new Set([to])`，推进判据 `m.cell !== cur` 改 `!chainSeen.has(m.cell)`（cur 判对环失明——环上 cur 会再次合法出现），命中 `chainSeen.add(next.cell)`；Rust `chain_seen: HashSet<String>` 同形（insert(to) 起手＋contains 判据＋命中 insert）——两翼同文本档同断言。尺＝graphCdc.test.ts ⑦（合成环档 cdc_ring：d_b1↔d_b2 互接＋d_e 自环）＋protocol.rs `graph_cdc_chain_visited_set`；「限时杀超时」负向验证＝变异 M1/M2 挂 30s 杀取证（正常 <1s/<2s）。

- 证据：TS graphCdc.ts:99-106 `for(;;)` 链走唯一防回头守卫 `m.cell !== cur`（只排除当前颗，不排除已访问颗）；Rust 镜像 protocol.rs:6023-6030 `loop` 逐字同构。两颗 Dff 互接 Q→D（同 clk 域）⇒ cur 在 A/B 间永远交替，chain_len 无帽增长。
- 触发：沙盒画布两颗 Dff 互相直连 Q→D（画布放行——occupied 只挡 target 已驱动；DRC 不报——时序穿越边被 buildCombGraph 断掉）→ 调 graph.cdc ⇒ 扩展壳 toolsDomain 直调线程／桌面 MCP 分发线程**永循环挂死**。agent 可经 fs/import 造出该档。
- 参照：同文件 ② 步 BFS 有 `seen` 集（:79-89）——③ 步漏配同一顶帽子。修法一处一行（visited Set 或链长帽）双翼同补。

### C3【P2·faithful 缺角一】loadCells 的 Subcircuit 分支只还原 angle——镜像不还原＝存盘重开丢失＋undo 漂移截 redo ✅（R517 销）

**✅ R517 销账**：`subExtra = ctorParams(c)` 构造期带出 mirror（mirror 在 CTOR_PARAM_KEYS 但手拼 subArgs 不经 ctorParams——显式带出，pasteClipboard 同款形状）；`sub.set('label'/'order')`（angle 先设——旧档迁移依赖）＋`migrateMirror(c, sub)`＋`applyMirror(sub, paper)` 重挂（通用路径同款）。尺＝canvasFaithfulGuards.test.ts C3 三案源码钉。

- 证据：sandboxLoad.ts:99-111 Subcircuit 分支手拼 subArgs，:109 只补 angle，`continue`（:111）跳过下方通用还原块（:133-151 的 label/mirror/order/applyMirror 全没走）；mirror 在 CTOR_PARAM_KEYS（deviceParams.ts:77）但这条分支根本不调 ctorParams。右键镜像对所有 element 开放（sandboxCellMenu.ts:64-65），Subcircuit 实例可被镜像。
- 机制：(a) 存盘→重开＝镜像视觉丢失；(b) undo/redo＝快照逐字节含 mirror、重建后 serialize 缺 mirror ⇒ commit 快照比对（SandboxCanvas.tsx:886）判漂移 ⇒ 幽灵入栈＋`stack.slice(0, idx+1)`（:887）**截断 redo**——r18[8] 同症状新缺角。旁证：pasteClipboard 反而完整还原（SandboxCanvas.tsx:1053-1055）——同一形状两条装载链不等高。同族小角：嵌套内图 buildInnerGraph（subcircuit.ts:46）nested Subcircuit 连 angle/label 都不带。
- 修法：Subcircuit 分支补 label/mirror/order/applyMirror 还原（faithful 半径扩到外壳行字段）。

### C4【P2·faithful 缺角二】Annotation 的 instance attrs 不还原——undo/redo 快照比对漂移 ✅（R517 销）

**✅ R517 销账**：通用路径补 `if (c.type === 'Annotation') { if (c.attrs) cellExtra.attrs = c.attrs; if (c.size) cellExtra.size = c.size; }`（pasteClipboard :1040 同款形状；Annotation ∈ NATIVE_SIZE_TYPES ⇒ spawnCell 通用 60×32 不钳 size）。尺＝canvasFaithfulGuards.test.ts C4 两案（分支钉＋与 pasteClipboard 形状互证）。

- 证据：serialize 白名单带全量 attrs（sandboxSerialize.ts:32），makeAnnotationCell 构造期注入 noteBg/label 整套（annotationCell.ts:448-452）⇒ 快照 attrs 含 noteBg；loadCells 重建走 ctorParams（:115，attrs 不在 CTOR_PARAM_KEYS）＋label 回写（:135）⇒ 重建后 instance attrs 只剩 `{label:{text}}`。对照 pasteClipboard 显式带回 attrs（SandboxCanvas.tsx:1040）——**粘贴保真、undo 失真**。
- 机制：视觉无差（noteBg 有类级兜底 annotationCell.ts:227），但 undo→rebuild→commit 逐字节比对判漂移⇒幽灵入栈＋redo 截断。触发：双击建注释→提交→undo→redo——第二轮起后续 redo 历史整段丢失（静默）。修法：loadCells 对 Annotation 显式带回 attrs/size（pasteClipboard 同款）。

### C5【P2·资源烧穿】staticPorts 的 Mux/n 元门行数不设防——「64KB 回包帽兜底」的自认是假的（帽在端口表之后） ✅（R517 销）

**✅ R517 销账**：新常量 `GRAPH_PORT_ROWS_CAP = 4096`（TS graphModel.ts export＋Rust protocol.rs 同名 const——两翼同值）；n-gate `Math.min(Math.floor(...), CAP)`＋Mux/Mux1Hot 行数 `Math.min(..., CAP)`；合法电路零影响（帽只咬垃圾档）。尺＝graphModel.test.ts C5 describe 四案＋protocol.rs `graph_static_ports_rows_cap`；变异 M3-M6 用低位字面帽（`min(64)`）代纯摘除——摘除红＝OOM 慢红，字面帽同证咬点且快（65≠4097/64≠4096/两臂 panic）。

- 证据：TS graphModel.ts:162 `rows = 2 ** selw`（selw 1000 → 2^1000=Infinity → :166 循环不终止/先 OOM）；n 元门 :131 `inputs=1e9` 直进循环。Rust 镜像 protocol.rs:4007 `2i64.checked_pow(selw.clamp(0,63))` → 行数至 2^63、:4013 for push——注释自认「回包 64KB 帽负责截断」，但 graphReadReply 的帽在 :524 是**建完 out 之后**才量——端口表先爆，帽永远到不了。
- 触发：.djs 里一颗 `{"type":"Mux","bits":{"sel":63,"in":1}}`（agent 可写盘/导入档带进）→ graph.read/cone/paths/loops/drc/cdc/timing/impact/expr **全族九颗同挂——两壳同形烧资源**。参照：同文件 :159 注释自己的「⛔ 帽」纪律与实现相反；行数帽（≤4096）一行即补，两翼同补。

## P3（7 颗）

**C6【P3·陈旧闭包】方向键微移步长吃旧 gridSize** ✅（R541 销）——大 effect onKey :2411 捕获 effect 帧的 gridSize（settings 不在 big-effect deps）⇒ 改网格后步进仍是旧值直到切档。r18「settings→闭包」家族第三条（这次是 stale 读数不是断栈）；修法同款（settingsStore 现值或 gridSizeRef）。

**✅ R541 销账**：SandboxCanvas.tsx onKey `const gs = gridSizeRef.current; const step = e.shiftKey ? gs * 4 : gs;`（ref 现值当帧新鲜——修法同款落地）。尺＝r541sandboxSmall.test.ts 静态锚两钉（not-match 旧形 `\? gridSize \* 4 : gridSize`＋match `const gs = gridSizeRef\.current;`；组件面 node 无 jsdom 走 r523p3Batch6 先例）＋变异 M-C6（step 回裸 gridSize→静态红）。

**C7【P3·持久化缺口】z 序（置顶/置底）既不序列化也不入撤销栈** ✅（R541 销）——serializeCellsOf 白名单无 z、loadCells 不还原、bringToFront（SandboxCanvas.tsx:1276-1284）改 toFront/toBack 后连 commit 都不调；重开/undo＝层序回潮。参照：白名单「同源对齐」纪律（R11.1）漏了这一格。

**✅ R541 销账**：三面一收——sandboxSerialize.ts 白名单带 `z: c.get('z')`（order/memdataInit 后）；sandboxLoad.ts 三分支还原（Subcircuit/generic `if (c.z != null) try { cell.set('z', c.z); } catch {}`、wire `if (c.z != null) linkArgs.z = c.z;`——joint.js Wire 走构造参数非 set）；bringToFront 尾补 `commitRef.current();`（快照比对去重，无变更不推栈）。尺＝r541sandboxSmall serialize/load 各一案（mkCell/mkPaper 假件＋fake digitaljs.cells.Wire 记 args）＋bringToFront 静态锚＋变异 M-C7a/b/c 三刀（a＝白名单 undefined→serialize 红；b＝`&& false` 旁路 generic z set→load 红；c＝摘 commit→静态红——**初跑不红**，正则 `[\s\S]*?` 泄漏跨到 setProp 的 commitRef，收紧为块段先截后断言才红＝静态锚纪律教训入档）。

**C8【P3·数据丢失】Memory memdataInit 序列化 256 字硬帽静默截断** ✅（R541 销）——sandboxSerialize.ts:76 `Math.min(1<<abits, 256)`；MemPortsModal 可建 abits>8（512+ 字）存储器，第 256 字后内容在存盘/undo 快照里整段消失重建回 x 无提示。参照：R28 链修了有→无，没修长→短。

**✅ R541 销账**：`const nWords = 1 << Math.min(16, Number(c.get('abits')) || 2);`——摘 256 硬帽；帽改 abits 上限 16（＝UI 校验上限，防手改档恶值 1<<30 溢出），abits≤16 的 65536 字全量进快照。尺＝r541sandboxSmall 两案（abits=10→1024 字全量、abits=20→65536 字封帽）＋变异 M-C8（回 256 帽→两案红）。

**C9【P3·旁路】R502 simSpeed 接线不钳 5–200 量纲** ✅（R541 销）——SandboxCanvas.tsx:2991-2994 canvas push 直写店无范围/量化校验；≤800 器件 0/负数照直进 setInterval。触发：agent 发 `simSpeed {ms:0}`＝R475 症状在钳制地板之下回潮。修法：接臂过 simClock 同一颗尺。

**✅ R541 销账**：simClock.ts 新 `export function quantizeSimSpeedMs(ms)`（round(ms/STEP)*STEP 量化＋min(MAX, max(MIN, q))——5–200ms/5ms 档位，先钳后取整与滑条投影同帖）；SandboxCanvas simSpeed case 校验 `typeof ms === 'number' && Number.isFinite(ms)` 后 `settingsStore.setSandboxSettings({ simSpeedMs: quantizeSimSpeedMs(ms) })`。尺＝simClock.test.ts C9 describe 7 断言（三档位取整＋双界钳制＋NaN/Infinity 折地）＋接线静态锚＋变异 M-C9（quantize 直返 ms→describe 红）。

**C10【P3·残留】window 级调试钩卸载不清＋日志数组只增不减** ✅（R541 销）——`__sandboxPaper/__sandboxCircuit/…/__sandboxDrc`（:1693-1816）cleanup 不置空（卸载后指向已 remove 的 paper＝QC 探针假读数）；`__restoreLog/__flushLog`（sandboxCatalog.ts:320/367）push 永不收敛。参照：01 #20 `__vvTermProbe` 同族先例。

**✅ R541 销账**：cleanup 块（partSourceRef 置 null 后）内置空七钩 `__sandboxPaper/__sandboxCircuit/__sandboxSelection/__sandboxExport/__sandboxGates/__sandboxHistory/__sandboxDrc = null;`；sandboxCatalog.ts 新 `export const LOG_CAP = 200; export function pushCappedLog(log, entry)`（push 后 splice 超帽丢最旧），restoreMemoryData 四处＋flushStaleQueue 三处 `log.push` 全改收口（七处一颗函数，第八处落进来帽语义自动继承）。尺＝r541sandboxSmall pushCappedLog 案＋cleanup 静态锚＋变异 M-C10a/b 两刀（a＝`if (false)` 旁路 splice→红；b＝`__sandboxPaper = undefined`→静态红）。

**C11【P3·静默半败】部件改名撞名时引用已重写、文件却没改名＝全库实例静默改绑到别人的实现** ✅（R541 销）——gateSystem.ts renamePartDef :374-390 先改写全库引用落盘、:404-407 才改文件名且撞名**静默跳过**；调用方 toast 只报重写计数＝成功脸。触发：adder 与 adder2 并存→adder2 改名 adder→原指 adder2 的实例全部静默改吃 adder 实现。修法：改名入口先查重（编译模式/文件系统都有唯一性闸，这条旁路没有）。

**✅ R541 销账**：撞名**先**查（`const fname` 算好后 `if (sandboxStore.list().some((o) => o.id !== id && o.name === fname)) return -1;`——引用一字不动），尾部 `sandboxStore.rename(id, fname)` 必行（⛔ 半做是病根——先查后动才是诚实的失败脸）；调用方 SandboxCanvas :3105 后补 `if (n < 0) { showToast(t('部件「{name}」已存在——改名未执行，引用未动', { name: base })); return; }`（en.ts :330 后对应英文键）。尺＝r541sandboxSmall 两案（memLS() stub localStorage：撞名 -1 引用未改＋不撞名 n=1 落账）＋变异 M-C11（撞名闸挪回尾部静默跳＝旧形完整复原→撞名案红）。

**C12【P3·词表洞】patchCell 的 set.type 收词表外任意类型——画布装载静默丢器件，graph.read 与画布两脸分裂** ✅（R541 销）——两翼同形只拒 `''`/`'Wire'`（TS circuitsPatch.ts:110-115/Rust :9037-9041），`set.type:'Bff'` 落盘；graph.read 里它还在、画布 loadCells 对未知类型 return null 静默跳行（SandboxCanvas.tsx:713-714）⇒ 器件消失而 agent 视角一切正常。修法：set.type 借 EDIT_CELL_TYPES 同一份词表（circuitsEdit.ts:25 现成）。

**✅ R541 销账**：两翼同位同文案 reject——circuitsPatch.ts import EDIT_CELL_TYPES，Wire 检查后补 `if (set.type !== undefined && !EDIT_CELL_TYPES.includes(String(set.type))) return reject('BAD_ARGS', 'set.type 词表外类型「…」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 第一期 ⛔）')`；protocol.rs patch_cell 同位（`if let Some(Value::String(t)) = s.get("type")` + `!EDIT_CELL_TYPES.contains(&t.as_str())`——Rust const 本在 :9359，借表 ⛔ 抄第二份）。正当用例（IO 翻转 Input↔Output、Constant↔Clock）恰被词表覆盖；改门类型（Xor→Or）走 circuits.edit 整链语义。夹具重钉（circuitsPatchFixtures.json——夹具「钉现行语义」，语义本批有意变更随刀重钉）：「patch 单键 type（Xor→Or）」ok 案改「BAD_ARGS：set.type=Or 词表外」reject 案＋新增「patch 单键 type（Input→Output·IO 翻转）」ok 案（receipt changed.type from Input to Output、counts 12/12/0、basis sha `e2a03359…`）。尺＝circuitsPatch.test.ts ② 写穿语义＋③ r1b 'Bff'/r1c 'Or' 文案逐字锚＋变异 M-C12/M-C12R 两刀（TS `&& false` 旁路→夹具①＋文案③红；Rust `if false &&` 旁路→cargo parity FAILED）。

## 修复排期建议

1. ~~**C2/C5（P2·挂死/烧穿双翼同补）**：cdc visited Set＋staticPorts 行数帽——各一行、两翼同补；附带补「限时杀超时」型负向夹具（夹具网对挂死类结构性失明）~~ ✅ R517 销
2. ~~**C3/C4（P2·faithful 缺角）**：Subcircuit 外壳行字段还原＋Annotation attrs 显式带回——r18 家族最后两个缺角~~ ✅ R517 销
3. ~~**C1（P2·陈旧闭包）**：openBlankMenu 收进 canvasPushRef 形状（C6 同颗顺手）~~ ✅ R517 销（C6 未顺手，归 P3 批）
4. ~~**P3 归批**：C7 z 序序列化·C8 memdata 帽随 abits·C9 simSpeed 过尺·C11 改名查重·C12 词表借 EDIT_CELL_TYPES~~ ✅ R541 销（C6-C12 七颗一批一提交——18 号档 12 条全销结案）
