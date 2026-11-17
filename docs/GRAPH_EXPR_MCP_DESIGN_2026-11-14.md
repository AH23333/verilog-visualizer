# GRAPH_EXPR_MCP_DESIGN_2026-11-14

> 日期：2026-11-14 ｜ 状态：设计定稿（待排期）
> 主题：`graph.expr`（.djs → 表达式投影）＋ `circuits.patchCell`（属性级回写）＋ 本轮 MCP 全族审查发现
> 来源：与用户的三轮方案推演（叶子形＝net、不造新语言、不极度抽象）＋ shared/ 内核逐档审读。

---

## 对接快报（2026-11-14 · 致当前推进代理 · 本节随沟通滚动更新）

**本档性质**：设计定稿＋MCP 全族审查立案＋用户拍板记录。我只写这一档；产品码／账本／CHANGELOG／PF／openItems 是你的域，我 ⛔ 越界（§9-3 在案）。

**已拍板（用户裁决，⛔ 按旧叙事动刀）**：
1. user.* 沙箱**关洞**（§7-1 拍板／执行单 §7-1a）——「特意放开」叙事作废。若你路过 userTools.ts：方向＝停传 12 颗宿主内建（vm realm 自有 intrinsics）＋`api:{hash}` 去函数化＋逃逸 payload 进回归夹具（先红后绿）。
2. 自修正路＝§8 五步环（sys.exec 管线＋`sys.reloadHost` 窄门）——逃逸路线已否决。
3. graph.expr／patchCell 设计定稿（§3/§5），落地序 §6，未动工、未占用你的队列。

**移交你分诊**（§7 全文带行号与复现判据）：
- **P1 真病三颗**：§7-3 graphTiming 撞预算 `truncated` 不传播（静默截断违自家纪律）· §7-4 graphDrc slice-gap 分组 last-wins（漏报/误报 slice-gap）· §7-6 djsVerilog 向量门 bug（bits>1 门＝非法 Verilog；tests 只盖 IO range 未盖门本体）。
- P0 §7-1 关洞＝已拍板待动刀（见上 1）。
- P2/P3 若干（§7-2/7-5/7-7/7-8/7-9）——收不收、何时收、进不进 openItems，你按你的名册纪律定，我 ⛔ 替账。

**撞车预警（三处）**：
1. 你 R472 的 fileService 抽象若动扩展壳读臂：compileClosure 的 `ClosureDeps.readTexts` 消费面在射程内，§7-9-1（空串哨兵）/§7-9-2（三重解析）建议与你重构**合流一刀**，别两把刀各改一遍。
2. §5 patchCell 的写回假设（fs.writeTextFile → fsChanged → 画布格对账）依赖 externalChange 链——fileService/renameCrossFile 重构若改这条链的形状，落地 §5 前先复核该假设。
3. §4 词表扩展若你先动 graphModel：定案表九族全列在案（Button/NumEntry/NumDisplay/Mux/Memory/BusGroup/BusUngroup/自定义门/Dff 变体），照表做别只加一半。

**问你两件**（回你的 verify 档即可，我会读）：
1. §7-1a 关洞动刀权归谁——你带走（vitest 2626 基线在手，动能现成），还是等你停手我按执行单动？
2. §7 P1 三颗进不进你的 openItems 立案？

---

## 0. 一句话

给 MCP 加一颗 `graph.expr`：把 `.djs` 折成「assign 链（叶子＝net、旁注＝cell 短编号）＋编号映射表＋省略物清单」三件套，
AI 拿到的是极度紧凑、先验友好（Verilog 子集）的文本；配一颗 `circuits.patchCell` 做**属性级**回写，闭环「AI 读表达式 → 推理 → 经 MCP 改部件」。

**⛔ 不是替换 graph 族**——结构/锥/病/时序各有正主；expr 是第五种投影，回答「这电路算什么」。

---

## 1. 动机

- **token**：graph.read 的 JSON 信封（cells/nets/ports 信封）约是等价 assign 链的 10-40 倍体积；64KB 回包帽下大电路常截断。
- **推理质量（主要收益）**：LLM 读 `n5 = n1 & n2; // c12` 的推理准确率显著高于读 JSON 图。
- **回路**：现状 AI 改 `.djs` 只能整档读改写（fs.writeTextFile 过审批卡）；`partial_write.rs` 只是批次写失败的**句子渲染**，无 cell 级写面。

## 2. 现状盘点（2026-11-14 审读实证）

### 2.1 已有资产

| 资产 | 位置 | 状态 |
|---|---|---|
| graph 族内核 | `shared/graphModel|graphAnalysis|graphDrc|graphCdc|graphTiming|graphHierarchy|graphImpact.ts` | 两壳同臂＋fixture parity，诚实纪律扎实 |
| `.djs`→Verilog module | `shared/djsVerilog.ts`（`extension/src/djsVerilog.ts` 是 re-export 桩，R164） | 编译闭包注入用；**有正确性洞，见 §7-6** |
| 绑定系统 | `shared/bindingsLayer.ts`＋`.verilogviz.json` 目录级分层表 | 前缀键 `宿主::实例`、值相对层目录、可绑 `.djs/.v/.gate/.json` |
| roles | circuits.set 名单（主电路 vs 部件） | graph.hierarchy defSource＝inline｜binding 在案 |
| 词表 | `graphModel.staticPorts`（10 类）＋Subcircuit 动态推导 | **盲区大，见 §7-7** |
| 回路最后一米 | R371 notify watcher → `fsChanged` → 画布格读盘对账（`externalChange.ts`/`CanvasApp` onFsTick） | **通**——AI 写回 `.djs` 用户立即可见 |
| user.* 自建工具 | `extension/src/userTools.ts`（Node vm 沙箱） | **可逃逸，见 §7-1** |

### 2.2 关键否决记录（讨论定案）

- ⛔ 自造 `(a and (b or c))` 迷你语言——运算符语义无背书、模型零先验、养第二套语言。用 Verilog 子集（`& | ~ ^ ?:`、`always`/`DFF` 割点）。
- ⛔ 纯表达式（不带映射表与省略清单）——悬空线会**无声消失**，AI 恰好看不见要找的 bug。
- ⛔ 折成嵌套表达式（不带 named intermediate）——算术电路共享子图复制是指数爆炸。
- ⛔ 表达式内核读 `.verilogviz.json` / 摸 `.v`——内核保持单文件纯函数（graphHierarchy 先例），绑定解析住臂层。

---

## 3. `graph.expr` 设计

### 3.1 输出三件套

```
1) 表达式体：每颗被驱动的 net 一行，叶子＝net（短名），旁注＝cell 短编号
   n5 = n1 & n2              // c12:And
   q  = DFF[c31](clk, n5)    // 时序割点；initial q = 1'b0 时附注
   y  = sel ? a : b          // c18:Mux 三目
   n9 = {n1[3], n2[1:0]}     // c22:BusGroup 拼接；切片=n5[7:4]
   u1 = SUB[c50: mux4](x=q, y=n3)          // 内联嵌图；可 expand
   m1 = MEM[c12](addr, din, we)            // 黑盒＋配置注；内容⛔吐
   g1 = GATE[c40: dffce](en, d, clk)       // .gate 自定义门（解定义防环）
   x  = UNKNOWN[c77: TSBuf](...)           // 词表外如实
2) 编号映射表：c12 ↔ 真实 cell id（UUID）＋type＋label；net 短名 ↔ net 名
3) 省略物清单：dangling / multi-driver / unknownPorts / undriven 计数（graph.drc 同源判据）
```

### 3.2 逐器件定案表

| 器件族 | 形式 | 备注 |
|---|---|---|
| And/Or/Xor/Nand/Nor/Xnor（**N 元**，`inputs` 可配） | 运算符展开 | N 元全展开 |
| Not | `~` | |
| Constant / Clock | 字面量 `4'b1010` / `CLK[c8]` 自由变量＋半周期注 | |
| Dff（词表内） | `DFF[c31](clk, d)` 割点＋initial | |
| Mux | 三目 `sel ? a : b` | 依赖词表扩展（§4） |
| BusGroup/BusUngroup | 拼接/切片 `{..}`、`n[7:4]` | |
| Memory | `MEM[...](...)` 黑盒＋配置注 | 同址读写/写使能粒度注；内容指路 MemoryView |
| Button/NumEntry | 输入自由变量（Input 同款） | 依赖词表扩展 |
| Lamp/NumDisplay | 输出观测点（Output 同款） | 依赖词表扩展 |
| 自定义门(.gate)/Dff 变体 | `GATE[c40: name](...)` 黑盒＋端口表 | 解 .gate 定义，**防环**（递归有限护栏同 graphModel） |
| Subcircuit inline | `SUB[c50: ct]`＋expand 三档（none/shallow/full 复用） | |
| Subcircuit binding→.djs | 黑盒＋`boundTo`＋`nextTool: graph.expr` | 臂层解表；bindings.explain 的 nextTool/nextArgs 先例 |
| Subcircuit binding→.v | 黑盒＋`nextTool: compile.closure` | **跨域，内核⛔摸 .v** |
| Annotation | 注释行 | |
| 词表外真未知 | `UNKNOWN[type=X]`＋清单 | ⛔ 猜 |

### 3.3 粒度与参数

- **按「位」不按「线」**：总线上各位驱动不同是常态（Splitter 位宽方案/slice-gap 病族在案）——`out[3:0]` 是四颗叶子四颗表达式。
- 参数：`{path, outputs?: string[]（按输出锥收窄）, expand?: none|shallow|full（缺省 shallow）}`。
- 帽：GRAPH_CELL_CAP/LINK_CAP/64KB 回包/TOO_LARGE 带实测数，家族纪律照搬；表达式展开超帽**拒单不截断**（⛔ 截断冒充全表达式）。

### 3.4 内核/臂分工（两壳同臂）

- 内核（`shared/graphExpr.ts`）：单文件纯函数，吃 `.djs` 文本 → 三件套；词表/并查集/嵌图复用 graphModel（⛔ 第二份解析语义）。
- 臂层：绑定解析（`.verilogviz.json` 逐层折算——bindingsLayer 判据件现成）、`.gate` 定义读取、roles/basis（`graphPath+graphSha256`，user.runTool 的 basis 先例）、nextTool 提示拼装。
- Rust 镜像＋`tests/golden/graph-expr/`＋fixtures JSON 两壳成对判；`gates.rs` 工具颗数 78→79（更名册点名词）。

## 4. 配套刀 ①：graphModel 词表扩展（**先行，独立成立**·施工版 2026-11-15）

> **【R486 收口 2026-11-15】本刀已施工完毕**：§4.1 端口推导规格逐款兑现（TS 正本
> `shared/graphModel.ts::staticPorts`＋Rust 镜像 `protocol.rs::graph_static_ports` 14 处对称修）；
> §4.2 消费面三档全落（SEQUENTIAL_TYPES={Dff,Memory,FSM}／timing `treeFor` 实算 reaches、
> resetTree 只认 arst 族——srst 不进树／CDC 本地锚集 {Dff}＋caveat ⑤ 重写）；
> §4.3 夹具先红后绿（lexicon_full.djs 84 器件 unknown=0＋lexicon_seq.djs 双新档，六册 regen
> diff 逐行审毕——drc 册零变化、read 册纯增）；§4.4 cargo 六册 parity 逐字对拍。
> 读数：cargo 419/419＋vitest 2707/2707＋tsc 0。§7-7 盲区随之销账。
> 入账：CHANGELOG R486／openItems #225／wb-found 22。两壳工具描述与 i18n 四段已同步。
> **余下不属本刀**：`.gate` 定义体、ArithConst 族、graph.expr（§3）、patchCell（§5）。

**范围＝沙盒元件库全集收口**（`sandboxCatalog.ts` 类型清单为界）：沙盒存盘不归一化类型名，全部直落用户 `.djs`；
⛔ 只加一半（半瞎比全瞎更难自查）。Subcircuit 保持动态支（嵌图推端口）；`.gate` 定义体、编译产物的 ArithConst/CompareConst/ShiftConst 族不进本刀（后续刀）。
**收益不依赖 graph.expr**：graph.read/cone/paths/loops/timing/cdc 立刻看得见这些端口（今天 Memory/数码管电路 AI 半瞎，§7-7）。
词表主人只有一颗（`graphModel.staticPorts` 演进），⛔ 在新工具里立第二份。

### 4.1 端口推导规格（上游 digitaljs@0.14.2 逐档实锚——发射顺序照抄，`cells/*.mjs` initialize 是唯一依据）

- **Dff**（dff.mjs:29-73）：序＝in（`no_data` 时去）→out→（`'aload' in polarity`：ain(bits)+aload(1)）→（`clock`：clk(1)）→（`set`：set(**bits**)）→（`clr`：clr(**bits**)）→（`srst`：srst(1)）→（`arst`：arst(1)）→（`enable`：en(1)）。polarity 缺省 {}（素 Dff＝透明锁存，in/out 两口——**现有黄金档 reg_chain/dff_loop 就是这形态，保住不动**）。
- **Mux/Mux1Hot/MuxSparse**（mux.mjs:32-59）：端口序＝**sel→out→in0..inN（out 在 ins 前）**；bits＝`{in,sel,out}` 对象（out 位宽吃 bits.in）；Mux 行数 2^sel、Mux1Hot 行数 sel+1、MuxSparse 行数＝inputs.length＋(default_input?1:0)（inputs 缺失按 [] 处理＝known 判据保非 null）。
- **Memory**（memory.mjs:34-89）：bits=字宽、abits=地址宽、rdports/wrports 缺省 []；rd 先 wr 后；每 rd 口序＝rdNaddr(abits,in)→rdNdata(bits,out)→可选 rdNsrst(1)/rdNarst(1)/rdNen(1)/rdNclk(1)（键 srst_polarity/arst_polarity/enable_polarity/clock_polarity **in presence**）；每 wr 口序＝wrNdata(bits,in)→wrNaddr(abits,in)→可选 wrNen(`no_bit_enable`?1:bits)/wrNclk(1)。
- **FSM**（fsm.mjs:37-42）：固定四口 in(bits.in)/clk(1)/arst(1)/out(bits.out)——arst 无条件（polarity.arst 可缺）。
- **Bus 族**（bus.mjs）：ZeroExtend/SignExtend＝in(extend.input)/out(extend.output)（缺省 {input:1,output:1}）；BusSlice＝in(slice.total)/out(slice.count)（缺省 {first:0,count:1,total:2}）；BusGroup＝in0..in(N−1)(groups[i])→out(Σ)；BusUngroup＝out0..out(N−1)→in(Σ)（groups 缺省 [1]；三种历史形状归一＝deviceParams.normalizeGroups 那颗，本刀**搬到 shared/** 由 graphModel 引，deviceParams re-export 保 API）。
- **Arith/Compare/Shift**（arith.mjs）：Arith11 族（Negation/UnaryPlus）＝in/out（bits 对象 {in,out}）；Arith21 族（Addition/Subtraction/Multiplication/Division/Modulo/Power）＝in1/in2/out（{in1,in2,out}）；Shift 族（ShiftLeft/ShiftRight）同 Arith21 形；Lt/Le/Gt/Ge（Compare 基类）与 Eq/Ne（EqCompare 基类）＝in1/in2/out(1)（bits 对象 {in1,in2}）。
- **Reduce 族**（gates.mjs:142-155）：AndReduce/NandReduce/OrReduce/NorReduce/XorReduce/XnorReduce＝in(bits)/out(1)；Repeater＝in/out 同宽（Gate11）。
- **IO 别名**（io.mjs）：Button/NumEntry≡Input（out 口）、Lamp/NumDisplay≡Output（in 口）——legacy 存档形态；Display7＝isOutput:true、_portDirection:'in'（in 口，**bits 缺省 8**，display7.mjs:21/64）；Clock＝out 恒 1 位（io.mjs:456-458 硬编码）；Constant＝out（bits＝constant.length，存档 bits 字段一致）。
- **既有不动的**：Input/Output/Not/六 N 元门/Annotation 空表/Subcircuit 动态支。

### 4.2 消费面三档（集合扩容的连锁——语义改动全在明面）

1. **graphAnalysis**：`SEQUENTIAL_TYPES`={Dff,Memory,FSM}（断边词表扩：三族穿越边全断——buildCombGraph/buildPortGraph 自动）；`IO_TYPES`+={Button,NumEntry,NumDisplay,Display7}（stopAt:'io' 边界族＋impact.ioReached）。cone/paths 的「只认 Dff」caveat 是 `SEQUENTIAL_TYPES.size===1` 条件式——集合扩容自动消失（Rust 镜像同款条件同批改）。**漏报如实写**：Memory 无 clock_polarity 的 rd 口 addr→data 是组合通道，断边后经它的组合环/路径漏报（loops caveat 重写点名）。
2. **graphTiming**：TIMING_CAVEAT_SIGNOFF 重写（旧文「布线件没有穿越边＝天然 0 级」失效——BusSlice/BusGroup/Mux/arith 进词表后有 via:'cell' 穿越边、各计 1 级；Subcircuit 黑盒照旧 1 级）；treeFor 实算 reaches{dff,memory,fsm}（时钟口＝Dff.clk/FSM.clk/Memory `*clk`；复位口＝Dff.arst/FSM.arst/Memory `*arst`；**srst 不进 resetTree**＝arst 语义保持）；resetTree caveat 重写（恒空句废止——有 polarity.arst 的 Dff/FSM/Memory rd 口进树）；PURE_SOURCE_TYPES+={Button,NumEntry}；regToReg：FSM.out/in 经 SEQUENTIAL_TYPES 自然入源汇、Memory 无 out/in 口＝无操作项（caveat 如实）。
3. **graphCdc**：**本地锚集 {Dff}**（⛔ 直接吃 SEQUENTIAL_TYPES——Memory 无 'clk' 口会恒触发「clk 悬空」假报）；域模型保持只认 Dff.clk（FSM.clk/Memory `*clk` 不参与域标定，扩域属后续刀——caveat ⑤ 重写如实）。
4. graphImpact：SEQ/IO 集合经 import 自动扩（seqCellsReached 从此含 Memory/FSM；Rust 镜像 L5398 的 `type_of(id)=="Dff"` 硬码同批改）。graphDrc：`staticPorts({type})!==null` 判据自动扩（**新 staticPorts 对裸 {type} 必须非 null**＝设计约束）；参数族规则不动。

### 4.3 夹具方案（先红后绿）

- **改**：cdc_two.djs 5 颗 Dff＋timing_pipeline.djs 3 颗 Dff补 `polarity:{clock:1}`（它们有 clk 线——素 Dff 去 clk 口后这些线会变 missing-port/dangling，**必改**）；reg_chain/dff_loop 保持素 Dff（保住无极性变体覆盖）。单行 JSON 用 Node 脚本改。
- **新增**：`graph-read/lexicon_full.djs`（全家福：新族逐类小簇＋Memory 两 rd 一 wr＋MuxSparse 默认分支）＋`graph-analysis/lexicon_seq.djs`（clk 净＝Dff.clk×2+FSM.clk、rst 净＝Dff.arst+FSM.arst+rd0arst、memClk 净＝rd0clk+wr0clk、Dff→Mux→Dff 组合段、环案经 Mux）。
- **登记**：两生成器 cases 数组各加新案（graph.read×2、cone/paths/loops/timing/cdc/drc/impact 各 1-2 案）。
- **regen 纪律**：drc_net5.djs 已含 Memory/BusGroup/ZeroExtend/BusSlice——扩容后端口面必变，diff 逐行审；timing_pipeline/cdc_two 的 treeFor reaches/caveat 文案变更是本刀语义正主，diff 要对得上 §4.2 的预告。

### 4.4 Rust 镜像（protocol.rs，与 TS 同批）

graph_static_ports（L3867）全族扩展＋`ty=="Dff"` 三处硬码换集合判定（cone seq L4372／buildCombGraph 断边 L4538／impact seq_cells L5398）＋known 谓词清单（L4820）＋timing caveats/treeFor（L5498-5649）＋cdc 锚集/caveat（L5696-5701 保持 Dff-only、⑤ 重写）＋cone/paths 条件 caveat（L4492/4811）＋loops caveat（L4641）重写。cargo graph_*_fixture_parity 六册全跑（R481 欠账一并补）。

## 5. 配套刀 ②：`circuits.patchCell`（属性级回写）

> 【R489 收口 2026-11-15】两壳同臂落地（契约第 80 颗·#228，§6 第 5 步＝路径最后一步）：
> 内核 `shared/circuitsPatch.ts::patchCellCore`（set 四键／delete 摘 removedWires／
> expectedSha256 前置对账／unchanged 幂等跳写）＋扩展壳臂 toolsDomain（per-rel 串行链＋
> writeWithSnapshotFs＋broadcastBindingsChanged＋bindingsAudit 摘要——本节「绑定联动」
> 条款兑现）＋桌面 Rust 镜像 protocol.rs circuits_patch_*（mcpserver 四处，returns 只声明
> ok 支）；26 案成对判据两翼各吃（cargo `circuits_patch_fixture_parity` × vitest
> circuitsPatch.test.ts）；HITL 每枪一张卡（approvalFacts 第 8 颗两壳）；「⛔ 重连线」
> 范围条款照抄进契约 description。详见 `docs/wb-found/25`。

- 范围（第一期）：`{path, id, set: {type?, constant?, label?, net?}}`＋删部件。**⛔ 重连线**（那是增删 link＋造 position/size 的 JSON 结构手术，危险一个量级；「AI 生成新电路」走 exprGenerate/编译闭包正向路）。
- 安全链：HITL 审批卡＋audit 上账＋快照回滚（snapshots.rs/rollback.rs 现成）＋写后 `fsChanged` watcher 链已通（§2.1）。
- **绑定联动**：改 celltype/删绑定宿主可能 stale 表——patch 后臂层自动跑 `bindings.audit`（现成）把 missing/unresolved 回给 AI，⛔ 静默留脏表。
- 回执带 basis（graphSha256）防跨编辑会话失准（用户新画部件＝新 UUID，短编号映射跨保存会过期）。

## 6. 原型路径（排期顺序）

1. **先修 §7-1 沙箱逃逸**（已拍板关洞——执行单 §7-1a；user.* 是原型载具，雷不排原型不上轨；⛔ 现在不动：待当前代理停手）。
2. user.runTool 原型验证 expr 层：一颗 JS 工具吃 `input.graph`，输出三件套；3-5 颗真实电路（含 Dff/Subcircuit/Mux/Memory）测 token 与推理质量；`ephemeral:true` 会话级试。
   > 【R487 验证通过 2026-11-15】五颗黄金电路＋锥收窄两案真打全绿：token＝折图 0.28–0.44（≈⅓）、逐行对 .djs 地面真值、omissions 抓到 drc_net5 内建病案——三件套格式放行，第 4 步（§3 产品化）解锁。九条发现（内核须直吃 .djs 原文／§3.2 定案表缺行／cellMap 随锥收窄等）见 `docs/wb-found/23`。
3. 词表扩展（§4）独立成刀先行。
4. `graph.expr` 产品化（§3）。
   > 【R488 收口 2026-11-15】两壳同臂落地（契约第 79 颗·#227）：内核 `shared/graphExpr.ts::exprReply`
   > 直吃 .djs（F1 硬要求兑现；graphReadReply 增 `envelopeCap:false` 拿完整模型层）＋扩展壳臂＋桌面 Rust
   > 镜像 `protocol.rs::graph_expr_reply`；14 案成对判据两翼各吃（cargo `graph_expr_fixture_parity` ×
   > vitest graphExpr.test.ts）；F3（cellMap 随锥收窄）／F4（未连接输出口不发行）同批销账；
   > 颗数闸全棘轮（gates.rs 78→79 等）。详见 `docs/wb-found/24`。
5. `circuits.patchCell`（§5）。
   > 【R489 收口 2026-11-15】两壳同臂落地（契约第 80 颗·#228）：见 §5 头部收口注。
   > **§6 原型路径五步至此全部收口**（R480→R487→R486→R488→R489）。

---

## 7. 本轮 MCP 全族审查发现（2026-11-14，按严重度）

> 审读范围：shared/graphModel|graphAnalysis|graphDrc|graphCdc|graphTiming|graphHierarchy|graphImpact|userTools|djsVerilog|bindingsLayer|compileClosure|verilogParse|verilogParseLite ＋ extension/src/userTools|toolRegistry ＋ mcpserver.rs 工具面。
> 好的一面：诚实纪律普遍扎实（verdict 支/unknownPorts/TOO_LARGE 带实测数/环上不编数/resetTree 恒空写明来历）；fixture parity（TS 生成×两壳同判）防漂移是好设计；impact 复用 cone、timing 复用 combGraph/Tarjan 无第二份。

### 7-1 【P0·安全】user.* 沙箱可逃逸（宿主 RCE）

`extension/src/userTools.ts` `makeContext`：`Object.freeze({ input, api, JSON, Math, Object, Array, Map, Set, Number, String, Boolean, Date, RegExp, Error })` ——
**12 颗宿主内建对象按引用传入 vm 上下文**。vm 内 `JSON['const'+'ructor']` → 宿主 Function 构造器 → `('return proc'+'ess')()` → 宿主 process → 任意代码执行。
「扫描是闸、无绑定是墙」的**墙不成立**（内建对象就是绑定）；FORBIDDEN_RE 是正则文本闸，字符串拼接全绕（require/execSync/child_process 同理拆串）。
执行路两条都在 HITL 卡后面（installTool requiresApproval:true；runTool 由 toolRegistry 强制），但卡的语义是「只读分析工具」，与实际能力（宿主 RCE）**不符**。
注：payload 走 top-level 语句即可，不进 run() 也执行（peelRun 只管形状，整个脚本加载期就跑）。
**修法**：vm 内自建白名单（context 内部生成 intrinsics，⛔ 外部传入）；`api:{hash:djb2}` 的宿主函数去函数化或 vm 内实现；根治＝真隔离（worker+postMessage / QuickJS——桌面壳 backlog 里那颗）。

> **拍板（2026-11-14，用户裁决）**：**关洞**。原「特意放开」的两条动机经辩驳回——
> 自修正门＝sys.exec 管线（MCP_DEEP_ANALYSIS_DESIGN §302 既有裁决：fs.writeTextFile＋sys.exec，零新机制）＋本档 §8 自修五步环；
> 越界编辑正门＝fs 工具既有 outsideRoot 政策（AGENT_PRODUCT_GAP G8）。
> 洞的唯一独特贡献是绕开审批语义与回退点——那是攻击面不是能力。**⛔ 现在不动代码（另有代理推进中），待停手后按 §7-1a 执行。**

**关洞执行单（§7-1a，待代理停手后动刀）**：
1. `makeContext` 停传 12 颗宿主内建——vm 新 realm 自有 JSON/Math/Object/...（不传＝脚本用 realm 自己的，白名单 API 照样可用）；`api:{hash:djb2}` 去函数化（djb2 由 vm 内引导脚本定义，或 api 只剩纯数据）。
2. 回归钉：逃逸 payload（`JSON['const'+'ructor']` 那族）进 tests/unit 夹具——关洞后必须落 USER_TOOL_FAULT（今天它会成功＝夹具先红后绿，钉住「不再回归」）。
3. 一致性核对（只验不改）：README:115「沙箱跑脚本」句、契约 user.runTool perm/sideEffects、审批卡文案、i18n——关洞后这些陈述由「假」转「真」，它们本来就写得对。
4. FORBIDDEN_RE 保留（降级为纵深一层，不再是唯一防线）；桌面壳 QuickJS 真隔离维持 backlog 排位不动。

### 7-2 【P2·误拒】保留前缀检查过宽

`shared/userTools.ts:44` `name.startsWith(p.slice(0,-1))` 把 `resume`/`systolic`/`hostmap`/`graphexpr` 等正当名拒掉——裸名 `^[a-z][a-z0-9]{0,31}$` 不含点，本就不可能真撞 `graph.read` 形。误拒方向，非安全洞。

### 7-3 【P1·纪律违例】graphTiming 撞预算静默

`shared/graphTiming.ts` `dagLongest` 撞 `GRAPH_ANALYSIS_BUDGET` 时 break——`truncated` **不置位**（只有 reachablePairs 返回 null 会置）。maxLevels 可能被低报且无任何标记，违反自家「⛔ 静默截断」纪律。注释称「truncated 由调用方记账」但无信号机制。

### 7-4 【P1·正确性】graphDrc slice-gap 分组次序依赖

`shared/graphDrc.ts:271` `sliceNetOf` 把每颗 member 的 cell→net 后写覆盖（last-wins）；BusSlice 的 in/out 两口都在 nets 里——分组键可能是 out net 而非注释声称的「in 端口落在同一颗 net」。同源异出的切片被拆家（漏报 gap）、异源同出的可能并家（误报）。需补 fixture 定谳。

### 7-5 【P2·边界噪声】graphAnalysis 探针副作用 ✅ R490 收口

`neighborsOf` 的 `boundaryOnly` 探针：①depth 帽探测仍把邻接 net 记进 `netsTouched`（cone.nets 超界膨胀）；②seq 断点边界在探针里照记（boundary 可重复）；③`stopAt:'io'`×depth 帽交点上 'depth'/'io' 边界可能双漏。~~两壳镜像**一致地错**~~——**实测两壳在此分岔**（③：Rust 探针路 ioHit 照记 'io'、TS 不记＝盲区无夹具的证据）。
> **R490 收口注（2026-11-15）**：①②③ 两壳对称修＋探针纯化口径拍板（探针纯读：不写 netsTouched、不写 boundary；depth 帽上到达 IO 记 'io' 优先于 depth）；else-if 陷阱形勘误（探针与正弹同律只是不写）。夹具 16→21 案（depth=1 案更新＋stopAt=io×depth=0 红案＋半加器 fanout depth=2 红案）＋变异自证红→绿。详见 `wb-found/26` §1。

### 7-6 【P1·正确性】djsVerilog（编译闭包注入路径）

1. **向量门 bug**：bits>1 的 And/Or 族塞 1 位门原语 `and g1 ([3:0]y, [3:0]a, [3:0]b)` ＝非法 Verilog。测试只盖 IO 端口 range，未盖向量门本体。
2. Button 不在 SUPPORTED（「按钮+灯」日常电路硬报错）；Lamp 在表但**静默跳过**。
3. Clock 生成 `initial forever #...` 不可综合（进 yosys 闭包会炸）。
4. 未接输入垫 `1'bx` 按「尾补」不按位号补（in1 缺线时 net 落 in2 位）——现词表全可交换门无功能差，加非交换门那天＝静默错线。

### 7-7 【P2·词表盲区】graph 族对常用器件半瞎

`staticPorts` 词表 10 类：Button/NumEntry/NumDisplay/Mux/Memory/BusGroup/BusUngroup/自定义门(.gate)/Dff 变体全落 unknownPorts——graph.read/cone/paths/loops/timing/cdc「看得见存在、看不见端口」；timing clockTree 的 `reaches.memory/fsm` 恒 0 硬编码（caveat 有写）。§4 那刀的正主依据。

### 7-8 【P3·小项】✅ R490 收口（三颗全清）

- graphCdc 域根只报 first driver（多驱动时钟网只点名一颗）；chain walk `nets.find` 每步 O(N)（预算帽兜底）。
- graphDrc `dangling-wire` 后 continue 会吞同链 dead-link（端点缺时另一端指向已删件不报）。
- graphTiming `sectionOf` 全汇不可达时 maxLevels=0（空 worst/histogram 可分辨，口径欠明）。

> **R490 收口注（2026-11-15）**：三颗全清。cdc——root 保持 drivers[0]（⛔ 改形状）＋caveat 点名「多驱动冲突由 graph.drc 管」（与 undriven 由 drc 管同款口径）；chain walk O(N) 留预算帽兜底（P3 性能不动）。drc——dangling 分支内补判 dead-link（只对存在 id 判，端口级六条仍 continue 挡），drc_dang_dead.djs 同链双报红案。timing——空汇细分：sinkKeys 空（无 reg）＝0 既有语义不破（半加器案/反向自证⑧钉死）；**有 reg 全不可达＝null**（⛔ 0 冒充零级路——与「不可达免进 rows」同律，环案/截断案同款），timing_unreached.djs 对照案；契约 returns 早已 `number|null`＝消费面零改。夹具 8/5/7 案＋变异自证三轮红→绿。详见 `wb-found/26` §2。

### 7-9 【P2/P3】编译闭包与 Verilog 解析域（compileClosure/verilogParse/verilogParseLite）

> 总体好：双读收口（TOCTOU 混编修法）、R160 引用即记账（解析失败也进 `bindingRefs`）、锚点平行数组纪律、入口读不到明确喊（⛔ 静默空单）——这档的诚实纪律是全族里最扎实的之一。

1. 【P2·静默丢档边门】`shared/compileClosure.ts` 主环用真值性区分队列项（`if (!content)` 才走读路径）——预填正文的合成项（`.djs→Verilog` 队列项 `content: conv.verilog`）若 verilog 输出是**空串**，会误入重读路径：合成名磁盘不存在 → `readDefCached` 得 null → `continue` ⇒ 整颗合成档无声出闭包。今天 djsToVerilog 成功路径恒产 module 骨架（空串不可达），属边门非现行病；但「预填项 vs 待读项」该用 `content === undefined` 哨兵区分，不靠真值性。
2. 【P3·性能】同一文件每轮闭包**三重解析**：`parseVerilogInstances` ×2（预取前沿 L126、主环 L160）＋`parseVerilogInstancesWithLines` ×1（锚点 L157）；每颗内部又各自 `maskVerilogTrivia`＋`parseVerilogModules`（再 mask 一遍）＝每档 4-6 趟全文正则。2026-11-08 批收掉了双读 IO，解析三跑还在。`queue.shift()` O(n²) 与 graphAnalysis Kahn 那条同族（121 档量级无感，千档工程有感）。
   > **R490 收口注（2026-11-15）**：`queue.shift()`→游标 `qi`（`while (qi < queue.length) + queue[qi++]`）＋主环 `parseVerilogInstances(content)` 复用预取前沿的 `insts`（三重解析去一重）。纯性能不改语义——r482P2＋compileClosure 既有夹具钉行为全绿。解析重数余下两趟（锚点 `parseVerilogInstancesWithLines` 是独立产物形态）留待有实测负载再说。
3. 【P3·在册盲区，口径如实】`verilogParseLite` `PARAM_GROUP` 只容**一层**内嵌括号——参数默认里函数套函数 `f(g(x))` 的模块头/例化静默蒸发；夹具钉「找不到」⛔ 装认得（L52 在册）。类型级 instances 的「实例名∈本文件已定义模块」滤臂误杀撞名例化 `counter counter(...)`（L109 在册案底）——实例级 `parseVerilogInstanceRows` 已分治修正（只滤声明关键字、⛔ 株连实例名），类型级留旧（闭包消费面无害）。两处都是登记在案的诚实盲区，非遗漏。
4. 【P3·宽度校验静默跳参宽】`shared/verilogParse.ts` `parseModulePorts` 对 `[WIDTH-1:0]` 做 parseInt 得 NaN → width=1；宽度校验要求 `defPort.width > 1` ⇒ 参数化位宽端口**静默免检**（无假阳性、真阴性漏检——启发式口径）。建议在校验域挂一句 caveat 即可，⛔ 为它改判据。
   > **R490 注案（2026-11-15）**：校验前置处加在案注释（参数化位宽静默免检——启发式口径在案，⛔ 改判据/形状）。caveat 挂消费面属后续刀（现消费面无 caveat 位）。

---

## 8. 自修（self-repair）路线——关洞后的正路（2026-11-14 定稿）

> 起因：用户原设想「AI 发现 MCP 有病 → 逃逸出去改代码」；逃逸已否决（§7-1 拍板），本节回答同一目标怎么正路实现。
> 先钉一颗硬事实：**逃逸本来就修不了运行中的自己**——扩展/Rust 改完要重编译＋重启才生效；「运行时热补丁」对编译产物是伪命题。
> 所以自修的真形状不是「绕过人」，而是把「诊断→补丁→验证→生效→复验」五步环**给人留卡、给 AI 留轨道**。

### 8.1 第一步是分级，不是动手

| 级 | 例 | 运行时可修？ | 通路 |
|---|---|---|---|
| A 配置类 | 绑定表 stale／roles 错／settings 错 | ✅ 当场 | bindings.audit/complete、config 工具（现有） |
| B 工具脚本类 | user.* 工具自身有病 | ✅ 当场 | 脚本＝**数据不是代码**：改脚本→重装（版本+1）或 ephemeral 试跑，全程数据操作有卡——这类自修**从来不需要逃逸** |
| C 源码类 | 内核 bug（向量门／词表盲区那族） | ⭕ 要重编译 | §8.2 补丁环 |
| D 已装产物 | 用户机器上的已装扩展／桌面二进制 | ❌ 只能上报 | 诊断报告→issue；⛔ 教 AI 改 ~/.vscode/extensions 里的编译 bundle（不可审计不可回退） |

会话内减损（任何级都先做）：病了的那颗先**绕行**——graph.read 坏就直读 `.djs`、expr 坏就退 read；诚实降级本就是本仓工具族的家法。

### 8.2 C 级五步环

1. **诊断**：agent 经 MCP 复现失败枪（回包即证词）→ 定位到源（agent 自带读码工具；本仓 dogfood 场景 fs 工具可达源码）。
2. **补丁**：agent 改源码＋按仓纪律**同批补 fixture/黄金对拍**（⛔ 只改产品码不补尺）→ diff 走审批卡（fs.writeTextFile 现有）。
3. **验证**：跑测试面（vitest/cargo）——agent 自带 shell 即可；「只有 MCP 没有 shell」的场景见 §8.4-2。
4. **生效**：`sys.reloadHost`（§8.4-1 新工具）——重载后补丁才真正上线。
5. **复验**：agent **重放最初那颗失败枪**——回包从病形转正形＝闭环证词，进审计账。

### 8.3 红线

- ⛔ 无卡自动应用/自动重载：任务驱动的自改系统有「把测试改弱让灯变绿」的错位激励——apply 与 reload 两步永远留人。
- ⛔ 改已装产物（D 级）。
- ⛔ 为自修重开 §7-1 的洞：自修诉求由本节正路全额承担。

### 8.4 现状缺口（立项三件，均在 §7-1 关洞之后排）

1. **`sys.reloadHost`**（五步环第 4 步的轨道）：扩展壳＝重启扩展宿主命令（reloadWindow/restartExtensionHost）；桌面壳＝应用重启（Tauri restart）；HITL 卡＋审计，落既有 sys 域（词表封闭，§9.2 增颗照走）。
   > **【R492 收口 2026-11-15】已收（两壳 · #231）**：契约第 81 颗·两壳同臂落地——每枪一张
   > HITL 卡（approvalFacts 第 9 颗两壳＋夹具 12 案），零参，回包 `{restarting:boolean}`，
   > **回包先走、重启垫后**（扩展壳＝400ms 垫片后 restartExtensionHost＋**C7 预落账**——宿主
   > 重启带走内存审计缓冲，先落一行当场 flush；桌面壳＝write_tool 臂分离线程 750ms 垫片后
   > `handle.restart()`——本壳账一行一写无此忧）。§8.3 红线不动（⛔ 无卡自动重载）。
   > 副案清账：factsOf 三卫兵（appendTextFile/patchCell/reloadHost——r422 同族盲票）一次
   > 补齐，新格吃全 12 案夹具逐案过 factsOf。rewind 前端接线按 agent_oc.rs ⚠ 注明归前端线
   > 同批＝刻意延后。
   > 入账：CHANGELOG R492／openItems #231／wb-found 28。
2. **`sys.runTests`（可选窄门）**：给「只有 MCP」的 agent 一条受限测试通路——白名单只放 `pnpm test`/`cargo test` 族、帽＋审计照抄 sys.exec 纪律；仅 dogfood 场景有意义（MCP 服务的电路工程里没有测试面）。allowShell 全量开关嫌宽时用这颗窄门，而非与它并列。
   > **【R493 收口 2026-11-16】已收（两壳 · #232）**：契约第 82 颗·两壳同臂落地——每枪一张
   > HITL 卡（approvalFacts 第 10 颗两壳＋夹具 14 案），**⛔ 自由命令**（无 allowShell 开关，
   > 窄门即替代非并列）：suite 枚举两支（vitest＝`pnpm test` 工程根／cargo＝`cargo test`
   > src-tauri），可选 filter 永远落实参位。**filter 三闸全在 spawn 之前**（字符集白名单＋
   > 分词级拒 `-` 开头防旗注入＋RT-08 浅防线照搬），无测试面＝BAD_REQUEST。帽 300s（测试比
   > exec 慢——120s 会把正路也掐了）；回包与 sys.exec 同族，**⛔ rollback**（测试不改工程）。
   > 副案：spawnFlags 棘轮 creation_flags 2→3（黑窗规矩同罩窄门）；facts filter 空串＝键
   > 不在场 ⇔ TS undefined 归一。
   > 入账：CHANGELOG R493／openItems #232／wb-found 29。
3. **diff 卡面增强**：第 2 步审批质量取决于它——AGENT_PRODUCT_GAP 在案（file_edit 卡内联 diff 受限），自修环落地前先收那格。
   > **【R491 收口 2026-11-15】已收（两壳 · #230）**：fs.writeTextFile 写前审批看 diff 落地——
   > **jsdiff 唯一引擎，Rust 只运数据**（diff 走事件体独立键 `event["diff"]`，⛔ 进 facts——
   > facts＝纯函数实参折叠；缺席＝键整颗消失 ⛔ null 冒充）。四态载荷（正常／新档／超帽
   > 200KB 单侧／非 UTF-8；root_rel 失败＝unavailable；content 非串＝None）。两壳同语义
   > 不同脸：桌面＝webview 审批卡内 diff 块（渲染帽 200 行＋clip 折叠）；扩展＝vscode.diff
   > 原生编辑器两拍流（惰性——钮常在、内容点了才算，直接答的枪零读盘）。键名注：桌面新键
   > 「…另有 {n} 行未显示——展开 diff」与设计草稿（「行差」）差一颗字——与既有键
   > 「另有 {n} 字未显示」平行（字／行两个量词各配各的省略句）。
   > 入账：CHANGELOG R491／openItems #230／wb-found 27。
   > 【R494 追加面延伸 2026-11-16】已收（两壳 · #233）：fs.appendTextFile 同款惰性钩子——
   > 右档＝**合并预览**（盘上现文＋追加段＝追加实体读旧→拼接→覆写的同款算式）；四态同形
   > （新档＝created 预览，父目录不在的拒留给实体）；零新工具零颗数闸变动。
   > 入账：CHANGELOG R494／openItems #233／wb-found 30。

---

## 9. 开放问题

1. 表达式体的短名（c12/n5）稳定性回执已定（basis.graphSha256）；**跨会话复用短名表**（.vv/ 缓存）要不要做——待原型数据说话。
2. Memory 端口词表扩展后，graph.cdc/timing 的 SEQUENTIAL_TYPES 是否纳入 Memory（现在只 Dff）——词表扩展后的独立战役，本稿⛔ 顺手带。
3. §7 各项的报障单流（CHANGELOG/PF/账本）按项目纪律另行落账，本稿只立案不替账。
