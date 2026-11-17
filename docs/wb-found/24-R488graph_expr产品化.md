# 24 · R488：graph.expr 产品化（§3 两壳同臂 · #227）

> 2026-11-15 · 施工第五刀（R487 原型放行后的队列首颗）。
> 审查档 `GRAPH_EXPR_MCP_DESIGN_2026-11-14.md` §6 原型路径第 4 步＝§3.4 产品化全量落地：
> 内核 `shared/graphExpr.ts::exprReply` 直吃 .djs 原文（F1 硬要求），扩展壳臂（toolsDomain 注册＋i18n 五键）
> ＋桌面 Rust 镜像（`protocol.rs::graph_expr_reply`）同批，成对判据＝`shared/graphExprFixtures.json`
> 14 案两翼各吃一遍。**两壳同臂，契约第 79 颗。**

---

## 0. 一句话

graph.expr 上桌：吃 .djs 出 assign 链三件套（exprLines/cellMap/omissions），
expand 三档＋outputs 锥收窄＋64KB 拒单帽（⛔ 截断冒充全表达式）；
两壳同臂对拍 14/14×2，cargo 420/420＋vitest 2722/2722＋tsc 0，
名册颗数闸（gates.rs 78→79／mcp 注册表 56→57／读面 32→33）与全部现读句同步升位。

## 1. 内核（正本＝shared/graphExpr.ts，前批落定，本批消费确认）

- `exprReply`：expand/outputs 先验（报 graph.expr 名——词表一颗主人）→ **graphReadReply
  （`envelopeCap:false`＝模型层免 64KB 截断，本工具输出另有拒单帽）**→ 参数层＋links
  直读 .djs 原文（full 按 flatten 同款 `实例/内层` 前缀递归——递归条件镜像，⛔ 第二份展开语义）
  → 逐器件发行（行序＝cells 回包序）→ omissions 五计数（判据与 graph.drc 同源，全模型口径）
  → outputs 锥**定点迭代**（行 driven∈锥 kept、deps 并入，副作用行随同 cell 保）
  → 表达式回包超 64KB＝TOO_LARGE 拒单带实测字节数。
- §3.2 定案表全行齐（R487 F2 销账）：DFF/DLATCH（素 dff 无 clk＝DLATCH 款）、FSM 三口恒全、
  Memory＝MEMRD＋MEMWR 无 LHS＋配置注 words/abits/bits、MUX 多行＋selw=1 三目、
  SEXT/SUB/UNKNOWN、Arith11/21·Shift·Compare（运算符展开）、Reduce 六族、
  Extend·Repeater、BusSlice/BusGroup/BusUngroup、Not/门族、Clock/Constant/Annotation。
- cellMap 随锥收窄同步收（R487 F3 销账：锥内只收被引颗，cN 恒全模型序）；
  未连接**输出口不发行**进 unconnectedOut、输入侧 `?` 保留（F4 销账）；
  EXPR_CAVEATS 五条文案闸（vitest 逐字断言）。

## 2. 扩展壳臂（前批落定）

- `toolsDomain.ts` graph.expr 注册（L896-927）：BAD_EXT/NOT_FOUND verdict 支、
  GraphBadArgs→BAD_ARGS、GraphTooLarge→TOO_LARGE；`i18n.en.ts` 五键。
- 契约：`vv-api.defaults.json tools['graph.expr']`（returns 全串含 `+outputs/+cone`，
  since 0.6.0）；`apiRequired.json mcp['graph.expr']＝["path"]`；
  `desktopReplyFaces.json` 条目（seed＝expr.djs 7 颗 JSON；variants[cone]）；
  `differentialCorpus.json graph.expr.normal`。

## 3. 桌面 Rust 镜像（本批主体，src-tauri）

- **`protocol.rs::graph_expr_reply`**（graph_cdc_reply 尾后，~370 行）逐格镜像：
  expand 先验→outputs 三拒（非串数组/空数组/锥内未知名带有效名前 30）→
  `graph_model_json`（Some(expand)，免帽完整模型）→ cells 非数组＝verdict 支透传→
  net_of 端口键索引（后写胜＝TS Map.set）→ 重 parse 建 params/links
  （LinkLite 四 Option<String>；walk 嵌套 fn；pre() 前缀规则）→ 逐 cell 全分支
  （IO_SKIP 七连/Annotation trim_end/Clock/Constant 01xXzZ 滤＋chars().count 前缀/
  OPS+NEG_OPS/Not/Arith2/CMP/Neg+Unary/RED/Repeater/ZeroExtend·SignExtend/
  BusSlice·BusGroup·BusUngroup LSB 累加/Mux selw=1 三目/DFF+DLATCH+initial/
  FSM/Memory rd-wr regex 手解＋kk sort＋attach cfg 首行/Subcircuit full-skip+SUB/
  UNKNOWN links 重构三态）→ omissions 五计数→锥（valid 去重保序前 30/badName serde 引号/
  定点迭代/副作用行）→ out 组装→**64KB 拒单帽**（serde 实测字节数进 TOO_LARGE 消息）。
- **`graph_expr_fixture_parity`**：14 案（11 成功＋3 BadArgs 自证锚），dir 按
  graph-analysis/graph-read 存在性选；__error 案断 GraphFail::BadArgs。
- **`mcpserver.rs` 四处**：`schema_graph_expr`（path/expand enum 三档/outputs 数组）＋
  DesktopTool 条目（title「表达式投影（assign 链三件套）」、description 镜像注册臂文案、
  **returns 只声明 ok 支**——契约 ` | ` 是互斥分支语法，desktop 卡取一支＝graph.cdc 同款先例）＋
  `graph_expr_json` 臂（BAD_EXT hint「.v 的表达式就是源码本身」）＋dispatch。
- **颗数闸棘轮**：`gates.rs` 78→79（文案追加 R488＝79）；`mcpserver.test.rs` 三处
  （注册表 56→57／读面 32→33／在册 ids 56→57）＋deep_sweep `fired_normal` 50→51
  （bridge 数，expr.djs 种子真打通过）。

## 4. 本批编译/对拍修红三件（先红后绿留痕）

1. outputs 先验 `arr.unwrap_or_default()`——`&Vec<Value>` 无 Default，改 match guard
   （Some 且全 string 才解包）。
2. `emit` 闭包持 `lines` 可变借用＝FnMut，绑定补 `mut`。
3. **Constant 行漏 `  // cN:Constant` 旁注**——parity 首跑只红这一格（`maddr = 2'b01`），
   补 `ann()` 后 14/14 绿：对拍尺真在咬。

## 5. 边角在册（graph_flatten 同款先例，夹具无案，接受）

- TS `String(null)`＝'null' 而本侧 `str_of`＝''：links 端点 id:null／Dff initial:null
  两处极边角；Constant null→'0' 两边同果（滤后空回退）。
- Memory kk 排序＝字节序 String Ord（对齐 TS localeCompare ASCII 段）；pm_get
  Option<Option<String>> 对齐 has/get 两步。

## 6. 名册/账本联动（全部现读句同步升位）

- `shared/selfClaims.json` 三 claim：gates.rs 79／mcpserver.test.rs 57／differentialRig 57。
- docs 现读五处（全部升 79＝契约现读；⚠ 写法避开「颗数闸」正则——历史报告⛔ 跟随后续批次变红）：
  CONFIG_PROTOCOL §9.1 的 tools 计数行、CHANGELOG 两处全册计数句、GATE_LAYERS 现读句、PF #37 行。
- `mcpBridge.test.ts` mcp 面名册 56→57；`differentialRig.test.ts` it 名 56→57。
- 差分基线三份重录（VV_DIFF_UPDATE=1）：`differentialDesktop.jsonl`（graph.expr.normal 入册）／
  `differentialDesktop.seq.json`（4 条）／ext 翼 `differentialBaseline.ext.jsonl`＋seq。

## 7. 判据读数

- cargo 420/420（新增 graph_expr_fixture_parity；deep_sweep 51；faces/parity 全绿；1 ignored 照旧）。
- vitest 2722/2722（233 files；graphExpr 14/14＋twoShellReplyFaces 4/4 含 expr.djs 种子）＋tsc 0。
- 高负载分诊：本批无假红（失败集稳定且全部归位名册颗数联动，非负载抖动）。

## 8. §6 队列与候命

- §6 原型路径：①§7-1 关洞（R480）→②原型验证（R487）→③词表（R486）→**④graph.expr 产品化（本批 R488 收口）**；
  剩 ⑤circuits.patchCell（§5）。
- 候命＝circuits.patchCell（§5 属性级回写）→§8 自修五步环／§7 余下 P2·P3（§7-5/7-8/7-9）；
  在册开放 #161/#181（本批未动）。
