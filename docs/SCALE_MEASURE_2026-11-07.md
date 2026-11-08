# 大工程规模验证读数（块二·2026-11-07 真机实测）

> 任务：造 5000 文件的分层 Verilog 工程（含层次化模块），量打开工程到可用、全量扫描、搜索一次、
> graph.read、内存峰值；**报真实数字和拐点**，O(n²) 或内存爆就地记录（⛔ 顺手改）。
> 造档＝`tests/scale-proj-gen.cjs`（幂等）；量测＝`tests/scale-real.probe.cjs`（真 exe＋CDP＋MCP 管道）。

## 工程形状

- 5023–5024 颗文件：`src/pkg00..pkg19` 每包 250 颗（.v 为主，混入各 40 颗 .sv/.vh），根上 `top.v`。
- 层次：模块 id 翻倍实例树（mN → m2N+1/m2N+2，深 ~12 层），端口/参数/位宽全带。
- 20 颗 .djs 部件＋链式 `demo.djs`（4 层 subcircuit 引用）＋目录层 `.verilogviz.json` 绑定表。

## 读数（两跑合报——共享开发机，另有并行线在跑，方差照实给区间）

| 项 | 跑 A | 跑 B | 读法 |
|---|---|---|---|
| ① 打开工程到可用（spawn→统一树首屏） | 2034ms | 8104ms | CDP 页 ~1s 稳定；树首屏 1.0s vs 7.1s——B 跑撞上页整页重置（并行线改码触发 vite full reload，同 p57 闸实证的环境噪声），**冷启动本体 ≈2s** |
| ② 全量扫描（childrenOf 递归 25 颗目录/5024 颗文件） | 208ms（8.3ms/枪） | 416ms（16.6ms/枪） | 25 枪 RPC，线性；每颗目录 250 文件的排序/序列化无拐点 |
| ③ 搜索·常见词 `module`（大小写不敏感） | 68–71ms，400 处/前 200 档，`truncatedReason="file"` | 同左 | **帽提前收口**（SEARCH_FILE_CAP=200）——这不是全量耗时，是截断语义在干活 |
| ③ 搜索·稀有词 `m0499`（2 处命中） | 1007ms | 918ms | **全量真扫 ≈1s @ 5000 文件**——走树＋读档＋NFA 匹配全程，无截断；线性，无 O(n²) 迹象 |
| ④ graph.read `demo.djs`（4 cells／0 subcircuits） | — | 5ms | 靶太小（4 节点链）——**没打到拐点**；要量 graph 族的成本曲线得换肥胖 .djs（数百 cells＋多层链），记在欠账 |
| ⑤ 内存峰值 | exe RSS 38.8→41.2MB（全程）｜webview JS 堆 43.1MB | 同左 | 5000 文件装载后无滞留迹象；增量主在文件清单与搜索结果（400 处命中的结构化回包很小） |

## 结论与拐点记录

1. **无 O(n²)、无内存爆**：5000 文件规模下各面全在线性区。全量文本搜索 ≈1s 是随文件数线性
   的真成本（预算帽 `SEARCH_SCAN_FILES_CAP=20000` 在 4 倍规模才咬人）。
2. **「打开工程到可用」的环境方差 ≫ 本体方差**：vite full reload（并行开发）会把首屏拖到 7s 级；
   本体冷启 ≈2s。这不是产品拐点，是共享开发机的测量纪律（量测窗内要没有别的线在改码）。
3. **欠账（下次补量）**：graph 族的成本曲线没量到——本靶 4 cells 太小。要真拐点：造
   ~500 cells × 5 层链的 .djs 量 graph.read/hierarchy/loops（预期才是 graph 族的真受力面）。
4. **桥的使用前提（顺手实锤）**：MCP 命名管道**只在 agentRun 之后 ensure**（`run_agent` 闭包）——
   boot 后直接连管＝ENOENT。探针与任何 agent 客户端都绕不开「先在壳里起一次 agent」，
   这是现行为，记档（⛔ 顺改）。

---

## 补：graph 肥胖靶（2026-11-07 夜，块二欠账收回——文件数线性之外的图/模块轴）

靶（`tests/scale-graph-gen.cjs` 造，`.tmpbuild/scale-graph`）：**wide.djs**＝2000 平行链 12000 cells
（6000 器件＋6000 连线）；**deep.djs**＝1000 颗 And 串链 3002 cells；**chain.v**＝1000 深模块链；
**wide.v**＝2000 颗**异名** child 平铺（同模块多实例按模块型去重＝不撑宽度，在案）。

### 读数（真机，MCP 管道直打，exe RSS 全程 35.8→42.0MB 无滞留迹象）

| 臂 | 靶 | 耗时 | 读数 |
|---|---|---|---|
| graph.read | wide.djs | ~1.0–1.4s | 回包帽 64KB 如实截断：cells 188 颗带回＋`truncated:true`＋`total=10000`（6000 器件+4000 网）——帽语义诚实 |
| graph.loops | wide.djs | ~0.9–1.2s | loops 0（平行链真无环） |
| graph.drc | wide.djs | ~1.2–1.7s | issues 5812——**全是截断伪影**（见下方缺陷） |
| graph.cone | wide.djs in_0 fanout | ~0.9–1.1s | 2 颗（单链 in→g→out 真值） |
| graph.timingShape | wide/deep | ~0.8–1.1s / 0.2–0.3s | maxLevels 0（组合链无寄存器＝真值） |
| graph.impact | wide.djs g_1000 | ~0.9–1.1s | **BAD_ARGS 如实拒**（截断图上不在场） |
| graph.paths | deep.djs head→tail | ~0.2s | **BAD_ARGS 如实拒**（端点不在截断图上） |
| graph.cone | deep.djs head fanout | ~0.2–0.3s | **只见 4/1002 颗且 `truncated:false` 照报**——静默截答（缺陷实证） |
| compile.hierarchy | chain.v 1000 深链 | ~0.5–0.7s | total 500＋truncated:true（节点帽 500 诚实截断） |
| compile.hierarchy | wide.v 2000 异名宽扇 | ~0.1s | total 500＋truncated:true（同帽） |

### ⛔ 头条缺陷（本靶的真产出）：分析族臂吃「64KB 回包帽截断后的断头图」

`graph_cone_reply`（与其族兄弟 loops/drc/impact/timingShape 同构）拿 `graph_read_reply` 的**回包**当图模型——
而那颗回包有 64KB 截断（REPLY_CAP——为 MCP 线回包体积设的，本是对的事）。后果分层实锤：
- **cone**：deep.djs（404KB）1000 门真链只见 4 颗，`truncated:false`、`boundary.reached:[]`——**静默截答，
  答案错而不报**（对照：tiny.djs 3 门全链走通＝同形状小规模零病；规模触发点 100 门/39KB 通、
  500 门/201KB 断）。
- **drc**：wide.djs 报 5812 颗 dead-link「连线指向已删除的部件」——被裁掉的设备在截断图上不在场＝
  全是指甲造假警（真图零缺陷）。
- **paths/impact**：同帽反而**诚实**——端点不在截断图上 ⇒ BAD_ARGS 拒答（「幻影起点⛔ 跑出空锥」
  那条注释纪律救了它们）。同一顶帽两种脸：拒答的比默吞的干净。

**修法落地（指挥 2026-11-08 裁：`60b7de8`）**：分层——`graph_read_reply` 拆「图模型建造（无帽）」＋
「回包 64KB 截断（只裁回信形状）」；分析族八臂＋user 沙盒喂图全吃模型层。裁定三约束的兑现：
truncated 语义钉死＝模型完整性（模型层恒 false；回包层 true＋note 报截前颗数）／分析族超硬帽＝
TOO_LARGE 拒答／常驻钉 `analysis_arms_eat_the_full_model_not_the_trimmed_reply`（600 门 >64KB 夹具，
突变退回回包层当场红）。修后真机复测：cone 千门链 4→**1002/1002**、drc 5812→**0**、impact/paths
转真答（paths 0＝长帽 64≪1000 的在册读数）、回包帽语义不变、cargo 336/336。
### 探针基建顺带账

- 慢窗上「页正被 HMR 重载」会吃掉 invoke（CDP returnByValue 把 Error 序列化成 `{}`＝假应答）——
  探针 agentRun 带桥前先验页桥在场、非信封应答重打至多 3 轮；vite 重启换掉 CDP 目标＝整跑重打。
  （p57 闸的 ensureArmed 同族——量测 harness 的共享纪律。）
- 环境方差：vite 重启窗（并行线在改码）两跑探针桥起不来；同机安静窗读数如上。

---

## 补②：5000 工程「打开→上手」逐段账与批量杆（2026-11-08，性能批①）

量测：`cargo test scale_compile_segments -- --ignored`（宿主侧常驻量测器，免 webview＝环境噪音免疫）
＋ `tests/scale-rpc-latency.probe.cjs`（真 exe＋CDP，垫片同款机制量真回路）。

### 宿主侧分段（5001 颗源档，.tmpbuild/scale-proj）

| 段 | 读数 | 注 |
|---|---|---|
| scan_rels（列名） | 14ms | 5001 颗 |
| scan_defs（全读＋全解，分段并行） | 275ms | 4961 模块；从 9.78s 直读的 26×（270bff6，产出逐字节同） |
| closure_job(top.v) | 1.3ms | 本夹具零绑定⇒闭包 1 颗（R152 绑定即权威）；真大闭包价＝读文件数×0.12ms |
| 逐颗拆账（全 5001 颗） | IO 581ms｜解析 272ms｜1.87MB | 单颗均 0.12ms IO／0.05ms 解析 |

### RPC 回路显微（真机，壳可用后页内直打）

- **串行 300 枪 readSource：p50 9.8ms｜均 10.2ms｜p95 15.7ms｜max 22.6ms**——小文件上这几乎全是
  回路固定开销（invoke→Rust→emit→window message），⛔ 是读盘。
- 并发 50 一批摊到 1.7–2.0ms/枪（5×）——客户端并发化是零协议改动备选，但天花板仍在线性串行区。
- 裁决落地＝`readSources` 批量臂（4c3fed2，deskLocal）：一枪 N 颗，宿主侧 0.12ms/颗——
  2000 颗闭包从 ~20s → <0.5s。前端接线（bridgeCompile 的 readText）归前端/扩展线（移交在案）。

### 真机体感判读（「卡不卡」逐段定性）

- **必须等**：exe spawn→webview 装载→首屏树（childrenOf 25 枪 ≈0.2–0.4s，线性无拐点）——本体冷 ≈2s；
  环境方差（vite 重载/并行线烧机）会把首屏拖上 7–10s，那不是产品拐点（测量纪律在案）。
- **已后台化**：MCP 桥暖起（setup，20adca1）⛔ 挡 UI；scan_defs 懒在首次需要处（⛔ 在首屏路）。
- **编译第一枪**：WASM 装载（冷一次）＋闭包取源（readSources 后一枪 <0.5s）＋yosys 解析/展开
  （**主线程同步**＝大工程冻窗点，KNOWN_ISSUES 在案，真解＝worker 化〔移交前端线〕）＋建图/渲染（前端线）。
- **可给进度而非必须**：闭包取源批量后总价 <0.5s＝进度条失去意义；yosys 段无进度可言（引擎同步），
  能给的只有「编译中」态与 ⏹ 放弃（ab83428 已落）。
- **欢迎页工程清单慢**：KNOWN_ISSUES 二-1，归前端线在案。
