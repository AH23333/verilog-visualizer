# 审查⑲：编译链双引擎＋fs 事件链逐行级深审（只读深度审查）

- 审查快照：分支 `agent` · HEAD `5a87f9b`（R513+）· 2026-11-20
- 口径：**绝对只读**；编译链（shared/compileClosure.ts 242 行 JS 正本 × protocol.rs closure_job Rust 镜像**逐行对账**＋verilog.ts 513 行 worker 管线＋useHostCompile/bridgeCompile/autoRecompile）＋fs 事件链（main.rs watcher→fsChanged→消费方扇出）＋懒装载（globals.ts）；防重复基线＝02/03/14/15/16/17 号档＋VERIFY-R468；已修不重报＝R152 绑定权威、双读收口（dfa0d54）、R452、worker 化、CO-H1 看门狗、R468 nonce/指纹
- **本版更新：R518 销账注记（2026-11-20）**——在岗代理已把本档 **三条 P2（E1/E2/E10）全部施工销账**（P2 清零；R518 两提交——代码批 `2a43478`＋散文批；变异五刀 M1-M5 全红全还原净；施工档＝wb-found 65 号）：①三条 P2 各收账留批号；②总评两段注记（双引擎分歧两颗已补齐、竞窗双输已闭合）；③排期建议 1-2 勾销。余 P3 × 9（E3-E9/E11/E12）在册
- **本版更新：R538 销账注记（2026-11-22）**——在岗代理已把本档 **「编译 worker 链批」三颗 P3（E7/E8/E9）全部施工销账**（R538 代码批 `700874f`；变异三刀 M1-M3 全红全还原净；施工档＝wb-found 85 号）：①三案各收账留批号；②总评「最脆一环」段收口注记（E10 之后 E9 也闭合——两颗脸全清）；③排期建议 3 勾销、4 去 E8。余 P3 × 6（E3-E6/E11/E12）在册
- **本版更新：R539 销账注记（2026-11-22）**——在岗代理已把本档 **「fs 事件链批」两颗 P3（E11/E12）全部施工销账**（R539 代码批 `f34201b`；变异三刀 M1-M3 全红全还原净；施工档＝wb-found 86 号）：①两案各收账留批号；②总评 fs 链段收口注记（丢事件面＋搜索陈旧两颗小刀全清）；③排期建议 4 去 E11/E12。余 P3 × 4（E3-E6「闭包镜像批」）在册
- **本版更新：R540 销账注记（2026-11-22）**——在岗代理已把本档 **「闭包镜像批」四颗 P3（E3/E4/E5/E6）全部施工销账**（R540 代码批 `bbfc2f5`；变异四刀 M1-M4 全红全还原净；施工档＝wb-found 87 号）：①四案各收账留批号；②排期建议 4 划销。**P3 清零——本档 12 条全销**（P2 × 3 R518 一批；P3 × 9 分三批：E7/E8/E9 R538、E11/E12 R539、E3-E6 R540）
- **总计 12 条全销：P2 × 3（E1/E2/E10，R518 全销），P3 × 9（E7/E8/E9 R538 销，E11/E12 R539 销，E3-E6 R540 销）**；双引擎一致率＝约 30 个对账点全数收敛或显式声明分叉理由（R518 后 E1/E2 分歧归零；R540 后 E3-E6 收敛）

## 总评（编译链总体判断）

**双引擎一致率 ≈80%，核心语义面 100% 同构**（绑定权威/三层键回落/五族错误文案逐字同串/链折叠/TOCTOU 快照/去重/合成名/parse 三族手写镜像——逐点核过等价）。分歧全部集中在**「JS 先修、Rust 镜像没跟」一族**：E1 是 R482 收口没随镜像（且 Rust 注释自称照抄，钉死过期快照——正是 A-2 族的经典形状）；E2 是 R481/#224 的 IO 归一化没进 Rust 名册且无两壳夹具兜底。两颗 P2（E1/E2）都有 agent 可达的 MCP 消费面（compile.closure/物化/绑定审计）——同一工程「画布说行、agent 说不行」或反指顶层。（**R518 注**：E1/E2 已双补——closure_job 补 R482 入口语义、IO 变体归一化进闭包角（helper `djs_normalized_type`，先于支持面检查）；E1 行为级不可达（空入口⇒零例化⇒无依赖入队——红见证走两壳源码钉，cargo 案＝对照臂）；分歧两颗归零，细节＝wb-found 65 号。）

**最脆一环不在闭包引擎的共享逻辑，在单车道 worker 客户机的两颗脸**：E10（recompute 窗内 CompileBusy＝两枪全丢＋画布清台——唯一把用户日常操作流打进空白画布的路径）与 E9（装载失败混成 120s 假超时）。CO-H1 看门狗把「永挂」收掉之后，这两颗是编译链仅剩的「点了没反应/反应错」残留面。fs 链结构性健康（无路径推送＋固定尾窗＋各消费方世代闸咬合），剩 E11 丢失面与 E12 搜索陈旧两颗 P3 小刀。（**R518 注**：E10 已闭合——指纹闸后让路闸（waitingCompile）＋compile() 顶部预检先于拨代＋catch CompileBusy 分支真杀重进（cancelCurrentCompile＋重进成最新世代），无假失败脸、无清台、无丢失，行为案＋序钉双证；E9 仍在册归 P3 批。）（**R538 注**：E9 也已闭合——WorkerLike 补 onerror 钩＋WorkerLoadError 专用型快败分脸（装载失败≠挂死），假超时根拔；至此「最脆一环」两颗脸全清，worker 客户机「点了没反应/反应错」残留面归零，E7/E8 同批连带清账——详见 wb-found 85 号。）（**R539 注**：fs 链两颗 P3 也已闭合——E11 收账循环抽 run_watch_loop 后 Err 双臂（外圈＋窗内）照事件同一条窗合并路补发 fsChanged（丢的内容未知 ⇒ 表拍保守按摸过算，宁白刷 ⛔ 漏发）；E12 fsChanged 扇出补第五腿抬 stale 旗（有回包才抬 ⛔ 清结果）＋SearchView 横幅照实说＋一键重搜＋新回包落地即清。至此本档施工面仅余 E3-E6 闭包镜像批——详见 wb-found 86 号。）

**阳性面**：shapeCompileOutputs 防御完整（JSON.parse 炸→裹装/modules 缺→拦/冲突复跑/翻译链）、parseMissingModules 版本漂移只降文案质不降正确性、srcFileMap 键形两路同源、FS 残留取消/超时全灭、closureSignature 指纹（R468 后含错误面）碰撞面 ~2⁻³² 可忽略、闸序 disposed/isOn/waitingCompile/pending 四闸回环闭合、懒装载 promise 备忘录 StrictMode 安全。

## 一、双引擎逐行对账（A-2 族实证）

**一致面**（逐点核过等价，不展开）：normalizeRel↔normalize_rel · dir 探针＋bindings_chain 链折（layer_fold↔layerFold 含空值删除与前缀键宿主段折叠逐字同构）· 三层键回落（KEY_SEP="::"）· **五族错误文案逐字同串**（BINDING_MISSING/UNRESOLVED_RECORD×2/UNRESOLVED_REF/SCHEMA_INVALID/ENTRY_UNREADABLE，含「无」兜底与 >4 加「…」）· **TOCTOU 快照已继承**（read_def_cached 每实档每轮一读＋正文随单入队 ⇔ compileClosure.ts:102-111/183/197）· seen/synthSeen 小写去重与入口预登记 · 合成名剥一尾＋`.inst.v` · parse 三族手写镜像（参数组一层/实例数组/原语表全对齐）· str_of↔String(v||'') 标量面。

### 分歧清单

**E1【P2·镜像过期】入口正文语义：R482 收口未随镜像**——✅ **已修（R518，2026-11-22）**：closure_job 入口语义随镜像（`item.name == entry` 同形＋r518_closure_entry_text_semantics_anchor 测试钉） ✅（R518 销）——compileClosure.ts:127-129（`if (item.name === entry) entryText = content`，R482 明注 ⛔ 真值性）vs protocol.rs:6871（`if entry_text.is_empty()`＝旧形），且 protocol.rs:6851 注释自称「照抄 JS 旧怪癖」——JS 已不是那个形状，注释钉死了一颗过期快照。后果：空入口＋有依赖 ⇒ Rust 的 entry_text 被第一颗依赖文件正文顶替 ⇒ top_module 取依赖文件首模块（:6944-6949）；JS 回落 entryBase。用户可见：MCP compile.closure 对 agent 交错顶层名；materialize_bindings_at（:7053-7060）用同一 top_module 做 inst.retain 过滤 ⇒ 顶层实例固化判据连带走偏。

**✅ R518 销账**：protocol.rs 改 `if item.name == entry { entry_text = content.clone(); }`（R482 镜像形，:6920；:6899 注释随刀改口）——空入口不再被依赖正文顶替，top_module 回落入口基名与 JS 等高。**行为级不可达判定**：空入口⇒零例化⇒无依赖入队⇒旧新形可达路径行为等价（JS r482P2 同一注记）——红见证＝tests/unit/r518compileChain.test.ts 两壳源码钉（形过期＋「正文才算」过期注释钉死过期快照＝A-2 族正身），cargo `r518_closure_entry_text_semantics_anchor`＝对照臂（空文件≠读不到＋顶层名走入口兜底＋非空入口正常路径）。

**E2【P2·两壳分叉】`.djs` IO 变体归一化缺失** ✅（R518 销）——djsVerilog.ts:95-110（Button/NumEntry/Clock→Input、Lamp/NumDisplay/Display7→Output，R481/#224，归一化**先于**支持面检查）vs protocol.rs:6660-6663 DJS_SUPPORTED（14 型，无四变体、无归一化）＋djs_to_verilog_errors:6960-6978。同一颗含这四变体的部件：画布编译路照常转 IO 参与综合；MCP compile.closure／bindings.audit／物化报「含不支持参与编译的器件」。佐证＝protocol.rs 自己的 graph 角（:3963-3967）已认这批等价——闭包角漏名册；且**仓内无 djsVerilog 两壳夹具**（无 djsVerilogFixtures.json），cargo 那格钉的是「明显不支持器件」，钉不住这族。

**✅ R518 销账**：protocol.rs 新 helper `djs_normalized_type`（:6705；Button/NumEntry/Clock→Input、Lamp/NumDisplay/Display7→Output）接进两消费点（djs_part_instances :6726／djs_to_verilog_errors :7017）且**先于**支持面检查；名册不放宽（Memory 反向臂钉）。两壳夹具缺口补＝cargo `r518_djs_io_variants_normalize_before_supported_check`（四变体行为案＋Memory 反向臂）＋TS 名册钉＋消费点钉（`djs_normalized_type(c)` 恰 2 处）。变异 M5 实锤旧形病理：报「不支持参与编译的器件」的是 Button/NumEntry/NumDisplay/Display7 四变体——Lamp/Clock 本就在名册不报错＝E2 分叉正身。

**E3【P3·坏档脸分叉】坏损部件子图：JS 抛、Rust 折错**——✅ **已修（R540，2026-11-22）**：:263 一行守卫（Array.isArray 非数组当无图＋n 判空毒颗跳过）⇒ 折既有「缺内部图」诚实错误，两壳同脸 ✅（R540 销）——djsVerilog.ts:263 无 n 守卫（cells 为对象/含 null 即 TypeError）＋compileClosure.ts:220 的 djsToVerilog 调用无 try/catch ⇒ 整个 compile promise reject→useHostCompile 通用 catch→画布清台＋"Cannot read properties of null" 冒充诊断；Rust 侧全兜折成 bindingError。同一输入两壳两种脸。

**✅ R540 销账**：djsVerilog.ts Subcircuit 臂 `Array.isArray(c.subcircuitGraph?.cells)` 非数组当无图＋filter 内 `n &&` 毒颗跳过 ⇒ 走既有「缺内部图／无可辨识端口」错误（与 Rust as_array 同脸）；:220 不加 try/catch——入口 :91 已守＋守卫后 djsToVerilog 对任意 JSON 输入 throw-free（逐访问面核过），第二层绷带是死代码不写。红见证＝vitest djsVerilog 两案（非数组折「缺内部图」/null 颗跳过）＋变异 M1（摘守卫回旧形）→两案恰红（TypeError 病理正身）。

**E4【P3·等价抽取破角】celltype 撞原语词**——✅ **已修（R540，2026-11-22）**：djs_part_instances push 前补 VERILOG_LITE_PRIMITIVES 滤（:3023 正本，⛔ 抄第二份） ✅（R540 销）——JS 路合成体要被 parseVerilogInstances 复扫，原语表挡 id1（verilogParseLite.ts:5-14）⇒ celltype 名为 and/wire/assign… 的 Subcircuit 提不出实例；Rust djs_part_instances 无原语表滤（protocol.rs:6694-6695）⇒ 提得出 ⇒ 凭空 BINDING_MISSING/进物化口粮。「等价论证」（djs_part_instances 头注 :6665-6670）在撞名这一族不成立。

**✅ R540 销账**：djs_part_instances 第二遍 `js_ident(&ct)` 后补 `if VERILOG_LITE_PRIMITIVES.contains(&idd.as_str()) { continue; }`——与 JS 复扫被挡同一张表同一串；正当 celltype 照常进（控制臂）。红见证＝cargo r540_primitive_named_celltype_not_in_closure_feed（撞名不进口粮＋正当名控制臂＋错误面无「and」）＋变异 M2（滤恒假旁路）→案红。

**E5【P3·读面无帽】closure_job 读面零字节帽**——✅ **已修（R540，2026-11-22）**：新 helper `closure_read_capped` 三道闸静默版（api_rel 同款消毒拒 `..` 逃逸＋is_bridge_readable 域界＋SOURCE_READ_CAP_BYTES 2MB 帽），read_def_cached 与 .djs 部件读全收口；折法与 JS 同脸（readText 抛→catch→null ⇒ 同一句「文件不存在」族／ENTRY_UNREADABLE） ✅（R540 销）——read_def_cached（protocol.rs:6833）＋部件读（:6917）无帽无域闸；JS 侧同一步走 readSource RPC＝2MB 帽＋域界。MCP compile.closure 是免审批读工具 ⇒ 闭包内一颗巨型 .v＝无帽读进内存且 def_cache＋files 双份持有。

**✅ R540 销账**：三道闸逐面红见证＝cargo r540_closure_read_face_escape_domain_and_cap——①逃逸：绑定值带 `..` 前缀（normalize_rel 保留）旧形 root.join 真读得到工程根外档（测试靶＝根外档定义的恰是本尊模块＝旧形真逃逸成功红得最狠）；②帽：3MB 定义档折「文件不存在」（JS 超帽 TOO_LARGE 被 catch 折 null 同脸）；③域界：非编译域入口（.txt）折 ENTRY_UNREADABLE（JS readSource 域界拒同句）。变异 M3（三闸短路成恒真直读）→案红。TOCTOU 残面（metadata 与 read 之间改大）与 read_source_one/JS 正本同款，收敛优先于独善——详见 wb-found 87 号。

**E6【P3·性能面未登记】Rust 镜像无批量预取无 partCache**——✅ **已修（R540，2026-11-22）**：.djs 部件正文走 part_cache（每部件一读，JS partCache 同规；reads＝真读成功才计）；批量预取头注声明**有意省略**（JS 那颗是 RPC 回路病 p50 9.8ms/枪，Rust 路同进程 fs 直读 ~0.1ms/颗＝预取零收益） ✅（R540 销）——compileClosure.ts:135-163 readTexts 批＋:113/206-210 partCache；Rust 逐颗 fs 读、.djs 按 (part,inst) 对重复读（:6916 每对+1）vs JS 每部件一读；头注未声明「有意省略」——reads 计数语义两壳不可比。

**✅ R540 销账**：closure_job 顶部 part_cache: HashMap<rel, Option<String>>——.djs 臂查缓存 miss 才读（每部件一读），doc 解析仍每引用点各做（JS partCache 缓 ptext 每引用点 JSON.parse 同形）；读不到＝每引用点各报 UNRESOLVED_REF（gen_name 按实例名分键 ⇒ synth_seen 不吞引用点）。红见证＝cargo r540_part_cache_reads_once_per_part（同部件两模块名一读：reads 2 vs 旧形 3；读不到不计读数＋两引用点各报）＋变异 M4（缓存读面摘掉）→案红（reads 4≠2）。

脚注（不值 E 号）：绑定值坏型 str_of 产 JSON 字面 vs JS "[object Object]"（同折 UNRESOLVED_REF、文案不同）；id8 截断 UTF-16 码元 vs chars() 天体平面差。

## 二、worker 管线／shapeCompileOutputs／parseMissingModules

**E7【P3·注入面破自家戒】topModule 裸拼进 yosys 脚本**——✅ **已修（R538，2026-11-22）**：TOP_MODULE_IDENT 标识符正则先于一切拼装（main/worker 两路同一颗主人；越形＝YosysCompileError 如实拒 ⛔ 静默改写） ✅（R538 销）——verilog.ts:253-254 `hierarchy -top ${topModule}` 无转义；来源链 compileClosure.ts:236←bridgeCompile.ts:30 `cfg.compile.topModule`（设置自由文本）→useHostCompile.ts:92。换行即可注入任意后续 yosys 脚本行（wasm MEMFS 内无宿主逃逸）；本文件 :124-125 白名单纪律明写「⛔ 把设置里的自由文本拼进命令行/脚本」，parseYosysOptions（:147-164）只护住 yosysOptions 一维——**topModule 恰是漏点**。文件名侧安全。

**✅ R538 销账**：buildCompileInputs 入口 `TOP_MODULE_IDENT`（`^[A-Za-z_][A-Za-z0-9_$]*$`）标识符校验——main/worker 两路同一颗主人（脚本拼装只有这一个家）；越形＝YosysCompileError 如实拒（报错带原文＋「已拒绝」话术，⛔ 静默改写/截断——「看起来在跑」比拒绝更危险），且先于 initYosys（yosys 根本没被拉起）。合法模块名恒过（标识符就是 Verilog 语法本身）——正常设置零误伤。红见证＝verilogRuntime E7 行为两案（越形 `top\nexec rm -rf /` 拒＋原文随行＋factory 未调；合法 `top_1$` 恒过）＋变异 M1（真摘守卫→注入编译「成功」红）。

**E8【P3·双日志】worker 路失败＝日志上两遍**——✅ **已修（R538）**：catch 路补 compileWorkerAvailable() 同颗口径闸（worker 路已流过＝只补 message；兜底路整倒照旧） ✅（R538 销）——成功路有 `if (!compileWorkerAvailable())` 闸防结尾整倒（useHostCompile.ts:166-167）；**catch 路无闸**：onLogLine 已逐行流入（:153），失败时 err.yosysLog＝同一份全量再 append（:191→:203）。

**✅ R538 销账**：catch 上屏同成功路那颗闸——`setYosysLog((prev) => prev + '\n' + (compileWorkerAvailable() ? message : log))`（worker 路只补 message，主线程兜底路整倒照旧）；`appendOutput(log)` 保持无闸（流式只进本地面板，宿主 Output 通道两路都拿全量——worker 路失败时宿主侧唯一的全量来源，跟着闸＝宿主侧丢失败日志）。红见证＝compileWorker ⑧ E8 三钉（catch 闸形/appendOutput 无闸/两颗闸成对计数）＋变异 M2（还原旧形→闸钉＋计数钉双红）。

**E9【P3·假超时】worker 装载失败混入挂死脸**——✅ **已修（R538）**：WorkerLoadError 专用型＋worker.onerror 钩（404/装载错快败走真杀同条清理路；闲置残响清僵尸）；hint 如实（刷新重试≠调大超时） ✅（R538 销）——客户机只挂 onmessage（verilogWorkerClient.ts:118-133），worker 对象的 error 事件（脚本 404/装载失败）无人接 ⇒ 静默直到 CO-H1 120s 咬出 CompileTimeout，hint「超大工程可调大」误导归因。构建/部署残缺的唯一表现是一颗 120s 假超时。

**✅ R538 销账**：WorkerLike 补 onerror 面＋`WorkerLoadError` 专用型（hint 指真归因——装载失败≠挂死，⛔ 复用 CompileTimeout 分脸）＋spawnWorker 接线：在飞＝钟退场＋inFlight 清空＋terminate＋专用型拒（与真杀同一条清理路）；闲置残响＝清僵尸（done 结算后 worker 自发 error 也 terminate——⛔ 下一拍 post 给死 worker 假挂死）；compileVerilogViaWorker 显式原样上传臂。红见证＝compileWorker ⑦ E9 行为四案（快败分脸 TIMEOUT/装载后重开新 worker/闲置僵尸清/compileVerilog 原样上传）＋变异 M3（真摘 onerror 接线→四案挂到测试超时红＝假超时病理正身复现）。

**防御面结论（阳性）**：shapeCompileOutputs（verilog.ts:362-424）防御完整 · parseMissingModules（:457-474）版本漂移只降文案质 · srcFileMap 键形两路同源 · 主/worker 路结果形状一致 · FS 残留取消/超时全灭 · callMain 死模块复用角近不可达（脚注）。

## 三、autoRecompile 世代闸

**E10【P2·竞窗双输】recompute 窗内的 CompileBusy＝两枪全丢＋画布清台** ✅（R518 销）——autoRecompile.ts:69 `isCompiling()` 判后、:71 `await deps.recompute()`（N 枪 RPC 数百 ms）期间用户手动起编（compiling=true）⇒ recompute 返回后指纹变→:76 push→compile()（useHostCompile.ts:77 先 ++seqRef＝**手动那枪的 mySeq 作废**）→startWorkerCompile 撞 inFlight 抛 CompileBusy（verilogWorkerClient.ts:146-147）→catch（:188-208）**setCircuitJson(null) 清台**＋把「已有编译在飞」当编译失败上 Problems。净结果：手动＋自动两枪全不落、画布空白、报错词指错方向。触发＝「保存→300ms 防抖→recompute 进行中点编译」日常流。测试面：compileWorker.test 钉了客户端抛、autoRecompile.test 钉了 isCompiling 闸——**跨模块这个窗无人钉**。

**✅ R518 销账**：三面落刀——①run() 指纹闸后、`lastSig = sig` 前补让路闸 `if (deps.isCompiling()) { waitingCompile = true; return; }`（落沿补跑不被「没变」吞）；②compile() 顶部预检 `if (compileInFlight()) return;`（**先于** `++seqRef.current`——保在飞枪 authority，后到者整枪放弃不拨代）；③catch 补 CompileBusy 分支＝`cancelCurrentCompile()`＋`void compile(request, fallbackTopModule, sourceName)` 重进——**弃原预案「仅日志＋条件 setCompiling(false)」**：旧预案 compiling 永挂（被作废旧世代跑完进世代闸静默 return，无人 settle）；CompileBusy⇒枪必在被作废旧世代手里⇒terminate＋重进成最新世代＝「最新世代真赢」，无假失败脸、无清台、无丢失。尺＝autoRecompile.test.ts +1 行为案（recompute 窗内翻 compiling→让路＋落沿补跑同内容照 push）＋新册 tests/unit/r518compileChain.test.ts（预检序钉／catch 分支钉／让路闸两处序钉）。

**指纹闸（阳性）**：closureSignature djb2 32 位＋颗数、只对上一张比——碰撞 ~2⁻³² 可忽略；分隔符消歧有夹具钉；bindingErrors/anchors 已进指纹（R473）；bindingRefs 缺席无活洞。

**闸序（阳性）**：disposed 三处回环、isOn 现读（R242）、waitingCompile 单比特由 onCompileEnd 消化、pending finally 补跑不自转；双窗叠加＝300-700ms 延迟设计内；换根 handle.dispose 干净。

## 四、fs 事件链（main.rs watcher → fsChanged → 扇出）

**E11【P3·丢事件面】notify 错误事件只留痕不补发**——main.rs:524 `Ok(Err(e)) => eprintln!(…)`：Windows ReadDirectoryChangesW 缓冲溢出（大构建真实可达，notify 以 Err 报**事件已丢**）时收账线程吞掉、不发 fsChanged ⇒ 清单/符号索引/quick-open/源码格基线/画布 autoRecompile 全停在旧态，直到下一发无关事件才醒。02 号档登记的是通道无界内存面，这颗**丢失面**未登记。修法：Err 支也点一发 on_change（消费者本就是「工程变了→重读」语义，误报无害）。✅ **R539 销**：收账循环抽 `run_watch_loop`（rx 面用具体 mpsc 通道——测试手搓同款通道直喂 Err 支；真溢出不可指令复现），Err 双臂（外圈＋窗内 `Ok(Err(_))` 空臂那半边脸）都走事件同一条窗合并与收尾路——通用腿必发、表腿保守按摸过算（丢的内容未知，宁多刷一发 bindingsChanged ⛔ 漏表拍）；cargo 两行为案（fs_watch_tests::watch_loop_*），变异 M1（外圈吞掉）→案 1 红〔2.00s＝轮询到期病理复现〕、M2（窗内还原空臂）→案 2 红〔tables 0≠1〕——详见 wb-found 86 号。

**E12【P3·扇出缺腿】搜索结果无失效腿**——fsChanged 扇出（IdeShell.tsx:2185-2198）＝reload＋quickDirty＋invalidateSymbolIndex＋notifyFsTick；searchSession 只有换根才清（:2156），SearchView 无 onFsTick 订阅 ⇒ 外部改盘后命中集陈旧：点击跳陈旧行号（SearchView.tsx:334-335）；单处替换有内容比对守卫（:136-139）不误写。对照 VS Code search live-update。✅ **R539 销**：fsChanged 扇出补第五腿 `setSearchSession((s) => (s.receipt && !s.stale ? { ...s, stale: true } : s))`——腿住壳主 ⛔ 视图订阅（SearchView 随侧栏卸载重挂，订阅住视图＝关着期间失效拍全丢）；stale 只标记 ⛔ 清结果（旧照片照留＝用户工作上下文，跳转仍可用）＋SearchView 横幅照实说＋一键重搜＋新回包落地即清；替换两路不用禁（单个＝落笔前内容验证；全部＝宿主重扫）。vitest 五钉（r539fsEventChain 新册——node 无 jsdom 行为级不可达），变异 M3（摘腿）→腿钉红——详见 wb-found 86 号。

**阳性核对**：rename→deleted+created 事件形状无害（推送无路径＝全量重读语义；目录重命名子事件被 400ms 定尾窗并一发；表腿 :507 窗内攒齐）· root-swapped 专用 kind 绕防抖直走重置（:2190-2192）· watcher 收工自然 · IdeShell reload listSeq＋alive 守卫慢回包不盖新 · emit 失败可接受。

## 五、懒装载（globals.ts）

无新病（阳性备案）：在飞 promise 记忆＋失败清档可重试＝StrictMode 双挂共享同一注入 · onload 后 probe 全局 · nonce 借用有文档 · 失败错误面诚实。两颗脚注级：①injectGlobalScript 无超时（主线程路才可达，worker 路被编译看门狗兜住）②失败重试 head 留旧 tag（无害）。

## 修复排期建议

1. ~~**E10（P2·竞窗双输）**：push 前复读 isCompiling 转 waitingCompile＋CompileBusy 折放弃——日常流唯一打到空白画布的路径~~ ✅ R518 销（三面落刀；CompileBusy 弃「折放弃」改真杀重进——详见 wb-found 65 号）
2. ~~**E1/E2（P2·双引擎分叉）**：closure_job 补 R482 入口语义＋IO 变体归一化名册（补 djsVerilog 两壳夹具同批）——「画布说行 agent 说不行」两格~~ ✅ R518 销（E1 判行为级不可达走源码钉；E2 helper 进两消费点＋cargo 行为案同批补夹具缺口）
3. ~~**E9/E7（P3）**：worker error 事件接线（假超时根拔）＋topModule 校验（白名单纪律补最后一维）~~ ✅ R538 销（E8 同批连带销——catch 上屏同闸；详见 wb-found 85 号）
4. ~~**P3 归批**：E3 try/catch·E4 原语表对齐·E5 读帽·E6 partCache（~~E11 Err 支补发·E12 搜索失效腿~~ ✅ R539 销——fs 链两案一批；详见 wb-found 86 号）~~ ✅ R540 销（E3 守卫真修 ⛔ try/catch 绷带；E4 原语表同张滤；E5 closure_read_capped 三道闸；E6 part_cache＋预取有意省略声明——P3 清零，本档 12 条全销；详见 wb-found 87 号）
