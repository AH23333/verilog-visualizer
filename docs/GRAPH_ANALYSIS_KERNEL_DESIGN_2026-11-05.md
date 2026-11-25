# `graph.*` 分析族内核方案（P1 细化）— 实现线开工版

> 日期：2026-11-05　性质：纯设计稿（零产品代码改动）　上位稿：`docs/MCP_DEEP_ANALYSIS_DESIGN_2026-11-04.md` §3/§5
> 覆盖六族：`graph.cone`、`graph.paths`、`graph.loops`、`graph.drc`＋`graph.impact`、`graph.hierarchy`、`graph.timingShape`
> 全部口径现读核实：器件端口名册直接取自 `node_modules/digitaljs/src/cells/*.mjs` 端口构造段与 `src/lib/sandboxCatalog.ts`，逐类给证据行。

---

## 0. 内核定位与落点

- 落点：`shared/graphModel.ts`（建模）＋`shared/graphAnalysis/{cone,paths,loops,drc,impact,hierarchy,timingShape}.ts`（一族一档）。零依赖纯函数，⛔ import digitaljs/joint——只消费**序列化形状**（`.djs` JSON），与 `sandboxSerialize.ts` 白名单输出同构。
- 消费方：扩展壳 `toolsDomain.ts` 薄壳（P0/P1）→ 桌面壳 Rust 镜像（§2.3 梯队一/二，成对判据见 §8）。同一份 fixtures 喂两壳，防漂移。
- 统一错误信封（与仓库现风一致）：失败 `{ok:false, code, message, traceId, hint}`；成功 `{ok:true, ...verdict}`。verdict 必带 `basis/limits`，启发式族必带 `caveats`（§7 填充规则逐字定）。

## 1. GraphModel 构建（六族共用地基）

### 1.1 输入与归一化

```ts
// shared/graphModel.ts
export interface DjsJson { cells: DjsCell[] }
export interface DjsCell {
  id: string; type: string;                 // 'And'|'Dff'|...|'Subcircuit'|'Annotation'|wire 型
  isLink?: boolean;                          // true ⇒ wire
  source?: { id: string; port: string };     // wire 专用
  target?: { id: string; port: string };
  netname?: string; bits?: number;           // wire.bits 可缺省
  celltype?: string;                         // Subcircuit 专用＝部件名
  net?: string; label?: string; order?: number;
  subcircuitGraph?: DjsJson;                 // 层次递归（编译模式序列化兜底已保证在场，sandboxSerialize.ts:61-72）
  [param: string]: unknown;                  // DEVICE_PARAM_KEYS 全集（polarity/extend/groups/slice/rdports/wrports/inputs/...）
}

export interface GraphModel {
  cells: Map<string, NodeRec>;               // 非 wire cell
  links: LinkRec[];                          // wire cell
  portsOf: (cellId: string) => PortRec[];    // §1.2 推导表驱动
  nets: NetRec[];                            // §1.3 并查集产物
  unknownCelltypes: string[];                // 推导表外的 type，如实上报不猜
  stats: { cells: number; links: number; subcircuits: number; maxDepth: number };
}
interface NodeRec { id: string; type: string; params: Record<string, unknown>; sub?: GraphModel }
interface LinkRec { id: string; s: PortRef; t: PortRef; netname?: string; bits?: number }
interface PortRef { cell: string; port: string }
interface PortRec { id: string; dir: 'in' | 'out'; bits: number; role?: 'clock' | 'reset' | 'enable' | 'data' }
interface NetRec { id: number; name: string | null; members: PortRef[]; drivers: PortRef[]; loads: PortRef[] }
```

归一化三步（建构期一次，O(V+E)）：
1. `cells[]` 按 `isLink` 二分；`Annotation` 剔除（无端口，不进图）。
2. 每个非 wire cell 过 §1.2 推导表出 `PortRec[]`；表外 type 进 `unknownCelltypes` 且该 cell 降级为「全端口未知」黑盒（所有连线端点照收，方向记 `unknown`，DRC 方向类规则对它豁免并在 basis 标注）。
3. wire 端点缺 `id` 或 `port` ⇒ 不进邻接表，记入 `danglingLinks`（喂 §5 graph.drc，⛔ 静默丢）。

### 1.2 端口推导表 PORT_TABLE（内核唯一事实源，digitaljs 实读口径）

规则优先级：**构造参数 > 静态默认**。`polarity`/`inputs`/`groups`/`slice`/`extend`/`rdports`/`wrports`/`bits` 缺省时取默认形。

| celltype | 端口集（id/dir/bits） | 参数依赖与证据 |
|---|---|---|
| `Input` | `out`(out, bits) | io.mjs `_portDirection='out'` |
| `Output` | `in`(in, bits) | io.mjs `_portDirection='in'` |
| `Button`/`NumEntry` | `out`(out, bits) | io.mjs |
| `Clock` | `out`(out, 1)，role=clock | io.mjs（bits 恒 1）；**时钟树根候选** |
| `Lamp`/`Display7`/`NumDisplay` | `in`(in, bits) | io.mjs；sink |
| `Constant` | `out`(out, bits) | 值在 `constant` 参数 |
| `And/Or/Nand/Nor/Xor/Xnor` | `in1..inN`(in, bits)＋`out`(out, bits) | N＝`inputs`（缺省 2）；gates.mjs `in'+i` 循环＋`_unsupportedPropChanges` 含 `inputs`（构造期定） |
| `Not`/`Repeater` | `in`(in, bits)＋`out`(out, bits) | gates.mjs 单入形 |
| `AndReduce`族×6 | `in`(in, bits)＋`out`(out, 1) | gates.mjs（out bits 恒 1） |
| `Eq/Ne/Lt/Le/Gt/Ge` | `in1`,`in2`(in, bits)＋`out`(out, 1) | arith.mjs 比较族（out bits 恒 1） |
| `Addition/Subtraction/Multiplication/Division/Modulo/Power` | `in1`,`in2`(in, bits)＋`out`(out, `arithBits(type,bits)` 同 `sandboxCatalog.ts:89-95` 规则) | arith.mjs |
| `Negation`/`UnaryPlus` | `in`(in, bits)＋`out`(out, bits) | arith.mjs 单入族 |
| `ShiftLeft`/`ShiftRight` | `in1`,`in2`(in, bits)＋`out`(out, bits) | arith.mjs |
| `ZeroExtend`/`SignExtend` | `in`(in, `extend.input`)＋`out`(out, `extend.output`) | bus.mjs |
| `BusSlice` | `in`(in, `slice.total`)＋`out`(out, `slice.count`) | bus.mjs；offset 字段名实现时以 bus.mjs 实读为准，fixtures 钉死 |
| `BusGroup` | `in0..inN`(in, `groups[i]`)＋`out`(out, Σgroups) | `groups` 先过 `normalizeGroups`（deviceParams.ts:27-38，三种历史形状归一）；SEVEN_SEG 示例实证 `in0..in3` |
| `BusUngroup` | `in`(in, Σgroups)＋`out0..outN`(out, `groups[i]`) | 同上归一 |
| `Mux` | `sel`(in, `bits.sel`)＋`in0..inN`(in, `bits.in`)＋`out`(out, `bits.in`) | mux.mjs；N＝2^sel−1 |
| `Mux1Hot` | `sel`(in, N)＋`in0..inN`(in, `bits.in`)＋`out`(out, `bits.in`) | mux.mjs；fixtures 钉 N 的口径 |
| `MuxSparse` | `sel`(in, `sparseSelBits(inputs)` 同 sandboxCatalog.ts:51-58)＋按 `inputs` 列表逐案 `in<i>`＋（`default_input` 时加一行）＋`out` | mux.mjs＋r69/r76 案底 |
| `Dff` | 恒有：`in`(D, in, bits)、`out`(Q, out, bits)；按 `polarity` 键存在逐个加：`clk`(in,1,role=clock)、`en`(in,1,role=enable)、`arst`(in,1,role=reset)、`srst`(in,1,role=reset)、`aload`(in,1)＋`ain`(in,bits)、`set`(in,bits)、`clr`(in,bits)；`no_data` 时 `in` 缺席 | dff.mjs:29-73 条件 push；**`polarity` 缺省形＝`{in,out,clk}`**（COUNTER/SEVEN_SEG 示例实证 clk 在场）；fixtures 必须覆盖：裸形、EN/RST 形（palette `polarity:{clock,enable,arst}`）、`no_data` 形 |
| `Memory` | 按 `rdports[]/wrports[]` 逐口：`rd{i}addr`(in,abits)、`rd{i}data`(out,bits)；口描述含 `clock_polarity` 加 `rd{i}clk`(in,1,role=clock)，含 `arst_polarity` 加 `rd{i}arst`(in,1,role=reset)，含 `srst_polarity` 加 `rd{i}srst`(in,1,role=reset)，含 `enable_polarity` 加 `rd{i}en`(in,1,role=enable)；`wr{i}addr`(in,abits)、`wr{i}data`(in,bits)、`wr{i}en`(in, `no_bit_enable?1:bits`)、口描述含 `clock_polarity` 加 `wr{i}clk`(in,1,role=clock) | memory.mjs 条件 push；口描述键名以 `memPortRows`（sandboxCatalog.ts:140-145）同一份词表；SEVEN_SEG 实证 `rd0addr/rd0data` 异步读形 |
| `FSM` | `in`(in, `bits.in`)＋`clk`(in,1,role=clock)＋`arst`(in,1,role=reset)＋`out`(out, `bits.out`) | fsm.mjs |
| `Subcircuit` | 内层每个 `Input` cell ⇒ 盒上 in 端口（id＝该 cell 的 `net`，bits＝其 bits）；每个 `Output` cell ⇒ out 端口（同式）；`order` 定展示序不影响分析 | subcircuit.mjs：`{id: io.get('net'), dir, bits: io.get('bits')}` |

**表外 type**（含 yosys2digitaljs 未来新增类）：进 `unknownCelltypes`，⛔ 按猜处理。

### 1.3 net 构建（并查集）

- 对每个 link：`union((s.cell,s.port),(t.cell,t.port))`；IO cell（Input/Output）的 `net` 字段与同 net 的其他端口同组——**Input.out 与同 `net` 值的 Output.in 是同一电气节点**（这是子电路内外穿透的物理依据，djsVerilog.ts:81-117 同款并查集已在仓）。
- net 命名：组内优先级 `Input.net`＝`Output.net` > wire `netname` > null（null 时给合成名 `#n<id>` 并在 basis 计 `syntheticNames:number`）。
- drivers＝组内 dir=out 的端口集；loads＝dir=in 的端口集。`drivers.length>1` 不在这里报（那是 §5 graph.drc 的 `multi-driver`，建模层只如实记录）。

### 1.4 时序边界表 SEQ_BOUNDARY（loops/timingShape/cdc 共用）

| celltype | 断边口径 | 穿越边（组合路径） | 控制端口（role） |
|---|---|---|---|
| `Dff` | `out`(Q)＝边界源；`in`/`ain`/`set`/`clr`＝边界汇 | 无 | clk/arst/srst/en/aload |
| `Memory` | 写口全组＝边界汇；**同步读**（口描述含 `clock_polarity`）`rd{i}data`＝边界源 | **异步读**（无 `clock_polarity`，SEVEN_SEG ROM 形）：`rd{i}addr`→`rd{i}data` 是组合边，级数记 1（ROM 查表），caveats 注明 | rd/wr 口的 clk/en/arst/srst |
| `FSM` | `out`＝边界源；`in`＝边界汇 | 无 | clk/arst |
| 其余全部 | 非边界 | 全部 out→（其负载）为组合边；**布线类**（`BusGroup/BusUngroup/BusSlice/ZeroExtend/SignExtend/Repeater`）级数记 0；逻辑类（门/运算/比较/移位/归约/Not/Mux 族含 sel→out）级数记 1 | — |

⚠ Mux 的 `sel→out` 是组合边（选择端参与锥与级数），但 `in<i>→out` 与 `sel→out` 在 paths 里要分 `via:'data'|'select'` 标注——影响面语义不同。

### 1.5 规模帽（limits 出厂值）

`cellCap=20000`、`linkCap=40000`、`hierDepthCap=8`、`coneDepthCap=64`、`pathCap=32`、`pathDepthCap=64`、`nodeBudget=20000`、`replyCapBytes=65536`。超限分两态：**输入超限**（cells/links 超帽）＝`TOO_LARGE` 拒单带实测数；**输出超限**＝二分截＋`truncated:true`＋`total`＋`note`（`compile.hierarchy` 现成形状，toolsDomain.ts:524-537）。

---

## 2. 族① `graph.cone`（扇入/扇出锥）

### 2.1 输入/输出

```ts
// 入
{ path: string; from: { cell: string; port: string };
  direction: 'fanin' | 'fanout';
  depth?: number;                       // ≤ coneDepthCap 64，缺省∞（受 nodeBudget 截）
  stopAt?: 'sequential' | 'io' | 'none';// 缺省 'sequential'
  crossHierarchy?: boolean;             // 缺省 false
  expand?: 'none' | 'full' }            // crossHierarchy=true 时缺省 full
// 出（ok:true 分支）
{ ok: true; path: string; from: PortRef; direction: string;
  cone: { cells: { cell: string; type: string; portsReached: string[]; depthMin: number }[];
          nets: { id: number; name: string | null }[] };
  boundary: { reached: { cell: string; port: string; why: 'sequential' | 'io' | 'depth' | 'budget' }[] };
  total: number; truncated: boolean; note?: string;
  basis: Basis; limits: Limits }
```

### 2.2 算法落点

1. 定位起点端口（不存在 ⇒ `BAD_ARGS` 带 hint「graph.read 列真名」）。
2. 邻接：fanout＝端口→（同 net 的 loads；自身 cell 的其他 out 不跳）→ 对端 cell 内部从其 out 继续；fanin 镜像（net 的 drivers）。
3. `stopAt='sequential'`：到达 SEQ_BOUNDARY 边界源/汇端口即停，记入 `boundary.why='sequential'`；`'io'`：到达 Input.out/Output.in 停；`'none'`：只受 depth/budget 限。
4. **布线类 0 级穿透**（§1.4）：穿过 BusGroup 等不耗 depth。
5. `crossHierarchy=true`：锥触及 Subcircuit 端口时，按 §1.3 IO-net 规则穿入内层对应 net 继续；穿透事件记 `boundary` 的 `via:'hierarchy'` 段（防"穿透了但用户不知道"）。
6. BFS 分层记 `depthMin`；撞 `nodeBudget` 记 `why='budget'`＋`truncated:true`。

### 2.3 复杂度上限

O(min(nodeBudget, V+E))；层次穿透最多乘 hierDepthCap 8 ⇒ 上界 8×(V+E) 仍线性。单次 wall-clock 预算 2s（20k 节点实测远低于此）。

### 2.4 fixtures（成对判据）

| 档 | 内容 | 断言 |
|---|---|---|
| `cone-adder-fanout.djs/.expect.json` | 4-bit 加法器（正例）：从 `a0` Input 出，fanout 锥含进位链全部 XOR/AND 与 4 颗 Dff 的 D 口，**Dff Q 不进锥**（边界停） | cells 集合精确等；boundary 含 4 颗 `why:'sequential'` |
| `cone-adder-fanout-open.djs/.expect.json` | 反例：stopAt='none'，锥穿透 Dff Q 继续到下一级 | 与正例的 cells 差集恰＝Q 后继；**反向自证：把 stopAt 实现改错成恒穿透，正例断言必须红** |
| `cone-hier.djs/.expect.json` | 两层 Subcircuit：crossHierarchy=false 在盒边界停；true 穿入 | 两形态 cells 差集＝内层节点集 |
| `cone-budget.djs/.expect.json` | 生成 25k 节点链（程序生成夹具，⛔ 手抄） | `truncated:true`、`boundary.why='budget'` 在场、total 如实 |

## 3. 族② `graph.paths`（两点间路径）

### 3.1 输入/输出

```ts
// 入
{ path: string; from: PortRef; to: PortRef;
  mode: 'shortest' | 'all';             // 缺省 shortest
  maxPaths?: number;                    // ≤ pathCap 32，缺省 32
  maxDepth?: number;                    // ≤ pathDepthCap 64，缺省 64
  stopAt?: 'sequential' | 'none' }      // 缺省 none（路径题不问时序边界）；'sequential' 时撞边界即不可达
// 出
{ ok: true; paths: { hops: { cell: string; port: string; via: 'wire' | 'cell' | 'select' }[]; length: number }[];
  total: number; truncated: boolean; unreachable: boolean; loopNote?: string;
  basis: Basis; limits: Limits }
```

### 3.2 算法落点

- shortest＝端口级 BFS（跳数＝端口 hop 数；`length` 另计**逻辑级数**——布线类 hop 记 0，与 timingShape 同尺）。
- all＝DFS＋visited-on-stack 防自卷，路径数帽 pathCap、深度帽 pathDepthCap。
- `mode='all'` 且图中存在组合环（先调族③内核，复用结果）：照常枚举但附 `loopNote:'组合环在场：路径枚举已在断边图上进行，环内多绕不计'`，并把环的 cells 列进 note——**⛔ 静默在环图上枚举出无限变体**。
- Mux 的 sel 入边 hop 记 `via:'select'`（§1.4）。

### 3.3 复杂度上限

shortest O(V+E)；all 上界 O(pathCap × pathDepthCap)＝32×64＝2048 跳枚举预算，与图大小解耦。

### 3.4 fixtures（成对判据）

| 档 | 断言 |
|---|---|
| `paths-straight.djs/.expect.json`（正例：Input→3 级门→Output） | 唯一路径，hops 精确序、length=3 |
| `paths-unreachable.djs/.expect.json`（反例：两孤立子图） | `unreachable:true`、paths 空、⛔ 抛错 |
| `paths-mux-select.djs/.expect.json`（经 Mux） | sel 支路 hop 标 `via:'select'` |
| `paths-loop.djs/.expect.json`（含 NOR 互馈环） | `loopNote` 在场且列环 cells；**反向自证：删掉 loopNote 填充行，断言必须红** |

## 4. 族③ `graph.loops`（组合环）

### 4.1 输入/输出

```ts
// 入：{ path: string; expand?: 'none' | 'full' }   // 缺省 none
// 出
{ ok: true; loops: { sccId: number; cells: string[]; netNames: (string | null)[]; size: number }[];
  total: number; truncated: boolean; breakTable: string;   // 断边词表版本号，如 'seq-boundary@1'
  basis: Basis; limits: Limits; caveats: string[] }
```

### 4.2 算法落点

1. 按 §1.4 断边：剔除所有「边界源→其负载」之外的时序相关边（等价：把 Dff.out/Memory 同步 rd data/FSM.out 从邻接表摘除当源点，控制端口整组不建边）。
2. **异步读 Memory 保留 addr→data 边**（§1.4）——这是真组合边，漏了会放过经 ROM 的环。
3. 剩余组合子图跑 Tarjan SCC；`size>1` 的 SCC 即环；自环（A→A）单列 `size:1`（sandboxDrc 已当违规，这里如实报）。
4. `expand='full'`：先按 §6 hierarchy 展开再打平跑同一算法；`breakTable` 版本字符串进回包——断边词表改动＝版本 bump， fixtures 按版本分档。

### 4.3 复杂度上限

Tarjan O(V+E) 单遍。20k 节点下毫秒级。

### 4.4 fixtures（成对判据）

| 档 | 断言 |
|---|---|
| `loops-nor-latch.djs/.expect.json`（正例：双 NOR 互馈锁存） | 恰好 1 颗 SCC，cells＝两颗 NOR，size=2 |
| `loops-dff-feedback.djs/.expect.json`（反例：计数器 Q→Not→D 反馈） | **0 环**——Dff 断边生效；**反向自证：把 Dff 从断边词表摘掉，本档必须变 1 环而红** |
| `loops-async-rom.djs/.expect.json`（Memory 异步读进环） | 检出经 rd0addr→rd0data 的环；**反向自证：把 Memory 异步读误判成恒断边，本档必须漏环而红** |
| `loops-across-sub.djs/.expect.json`（环跨 Subcircuit 两层） | expand=none 报 0＋caveats 注明可能漏；expand=full 报 1 |

## 5. 族④ `graph.drc` ＋ `graph.impact`

### 5.1 `graph.drc` 输入/输出

```ts
// 入：{ path: string; rules?: string[] }   // 缺省全 12 条
// 出
{ ok: true; path: string;
  issues: { rule: RuleId; severity: 'error' | 'warn'; where: { cell?: string; port?: string; link?: string; net?: number }; msg: string }[];
  counts: Record<RuleId, number>; basis: Basis; limits: Limits; caveats: string[] }
type RuleId = 'dangling-wire' | 'deleted-cell-ref' | 'port-missing' | 'self-loop' | 'dir-illegal'
  | 'width-mismatch' | 'multi-driver' | 'undriven-input' | 'unused-output' | 'subckt-port-gap'
  | 'slice-gap' | 'param-insane'
```

### 5.2 算法落点（12 条逐条）

| rule | 判定（在 GraphModel 上） | severity |
|---|---|---|
| `dangling-wire` | link 端点缺 id/port（§1.1 第 3 步的 danglingLinks） | error |
| `deleted-cell-ref` | link 端点 cell 不在 cells 表 | error |
| `port-missing` | link 端点 port 不在该 cell 的 PortRec 集（推导表外 type 豁免） | error |
| `self-loop` | s.cell===t.cell | error |
| `dir-illegal` | source 端 dir≠out 或 target 端 dir≠in | error |
| `width-mismatch` | 两端 PortRec.bits 不等（wire.bits 与两端不等也报，以端口为准） | error |
| `multi-driver` | net.drivers.length>1（与 verilogConflicts 同语义，数据源换成 .djs） | error |
| `undriven-input` | net.drivers.length===0 且 loads 非空；**排除**：net 组内含 Constant/Input/Button/Clock/NumEntry 源 | warn |
| `unused-output` | 含 Output.in 或 Dff.in 的 net 无负载路径到达？否——判：dir=out 端口所在 net 的 loads 为空，且该 cell 不是 Output/Lamp/Display/NumDisplay 本身 | warn |
| `subckt-port-gap` | Subcircuit 盒上 PortRec 集 vs 实例连线占用集：盒有端口但零连线（未接）；内层 IO cell 有 net 但盒上无对应连线进 | warn |
| `slice-gap` | 同一 net 上多颗 BusSlice 的 [first, first+count) 区间：求并集，对宿主 bits 求未覆盖段（gap）与重叠段（overlap） | warn |
| `param-insane` | `extend.input>extend.output`（ZeroExtend 缩位）；Σgroups≠宿主 bits；`words>2^abits`；MuxSparse `sparseSelBits` 不足表达 max(inputs)（r76 案底规则化） | error |

msg 走 i18n；规则实现与 `sandboxDrc.runCanvasDrc`（sandboxDrc.ts:11-45）前 7 条**同语义不同源**（它吃 live paper，这里吃文件）——对拍 fixtures 保证两实现同图同判（§8）。

### 5.3 `graph.impact` 输入/输出

```ts
// 入
{ path: string; target: { cell: string; port?: string } | { net: string };
  crossHierarchy?: boolean }             // 缺省 true
// 出
{ ok: true; target: unknown;
  direct: { nets: number[]; cells: string[] };
  downstream: { seqCellsReached: string[]; ioReached: string[]; subcircuitPortsExited: { cell: string; port: string }[] };
  affectedFiles?: string[];              // 绑定表反查（借 bindings.audit 内核）：谁引用了这个 celltype
  basis: Basis; limits: Limits }
```

算法落点：`graph.cone`（fanout, stopAt='sequential', crossHierarchy）＋`subcircuitPortsExited` 收穿透事件＋绑定表反查（仅在 target 是 Subcircuit celltype 时触发）。复杂度＝cone 上界＋一次绑定表扫描 O（表大小）。

### 5.4 fixtures（成对判据）

| 档 | 断言 |
|---|---|
| `drc-clean.djs/.expect.json`（正例：半加器，sandboxCatalog 内置 HALF_ADDER_CELLS 原样落档） | 12 条全 0 |
| `drc-dirty.djs/.expect.json`（反例：一档制造 12 类缺陷各 1 处） | counts 每 rule 恰 1；**反向自证：逐条注释掉规则实现，对应 counts 必须掉 0 而红**——12 颗断言一一对应，⛔ 一颗总断言糊住 |
| `drc-vs-canvas.djs`（对拍档） | 同图喂 live canvas `runCanvasDrc` 与本内核，前 7 条 issue 集合同构（vitest 内起 jointjs headless，仓库已有 r28-headless.cjs 先例） |
| `impact-hier.djs/.expect.json`（两层：改底层部件输出） | downstream.seqCellsReached 精确集；subcircuitPortsExited 非空；affectedFiles 含宿主档名 |

## 6. 族⑤ `graph.hierarchy`（.djs 侧）

### 6.1 输入/输出

```ts
// 入：{ path: string; depth?: number /* ≤ hierDepthCap 8，缺省 8 */; reportShadowNets?: boolean }
// 出
{ ok: true; entry: string; depthCap: number;
  flat: { chain: string; instance: string; celltype: string; defSource: 'inline' | 'binding'; depth: number; cellsInside: number }[];
  instanceCount: Record<string, number>;
  shadowNets?: { name: string; scopes: string[]; note: string }[];
  total: number; truncated: boolean; basis: Basis; limits: Limits }
```

### 6.2 算法落点

1. BFS 递归 Subcircuit（chain 拼 `父/实例`，与 compile.hierarchy 的 chain 词表对齐）；`defSource`：内层图自带＝inline；经绑定表外引（.djs 部件分离存档）＝binding——后者需读绑定链（借 `bindings.get` 内核），读不到＝`defSource:'binding'`＋cellsInside 记 -1 如实缺。
2. `instanceCount` 按 celltype 计数（含嵌套重复实例逐颗计）。
3. `reportShadowNets`：每层收 IO cell 的 `net` 名集合，跨层同名但对不上并查集同组的 ⇒ shadowNets 一条（`note:'同名≠相连：.djs 的 netname 是局部标签'`）。
4. 重复实例的共享定义只展开统计一次还是逐实例展开：**逐实例展开**（cellsInside 各自如实），instanceCount 照常累计——与 compile.hierarchy 平表同风。

### 6.3 复杂度上限

O（全部层次 cells 总数）；层次深度帽 8＋每档 cells 帽共享 §1.5。

### 6.4 fixtures（成对判据）

| 档 | 断言 |
|---|---|
| `hier-two-level.djs/.expect.json`（正例：顶层 2 颗同型实例＋底层 3 细胞） | flat 两行 chain 不同、cellsInside 各 3；instanceCount[celltype]=2 |
| `hier-shadow.djs/.expect.json`（反例：内外各有一根叫 `clk` 的 net 但不同组） | shadowNets 恰 1 条；**反向自证：把并查集同组判定改松（按名合并），shadowNets 必须掉 0 而红** |
| `hier-binding-missing.djs/.expect.json`（外引部件绑定缺失） | cellsInside=-1、defSource='binding'，⛔ 抛错 |

## 7. 族⑥ `graph.timingShape`（结构近似）＋ 三族通用 `basis/limits/caveats` 填充规则

### 7.1 `graph.timingShape` 输入/输出

```ts
// 入：{ path: string; include?: ('inputToReg' | 'regToReg' | 'clockTree' | 'resetTree')[] }  // 缺省全选
// 出
{ ok: true;
  inputToReg?: { maxLevels: number; worst: { from: PortRef; to: PortRef; levels: number }[]; histogram: { levels: number; count: number }[] };
  regToReg?: { maxLevels: number; worst: { from: PortRef; to: PortRef; levels: number }[]; pairs: number };
  clockTree?: { nets: { net: string | null; fanout: number; reaches: { dff: number; memory: number; fsm: number } }[] };
  resetTree?: { nets: { net: string | null; fanout: number; reaches: { dff: number; memory: number; fsm: number } }[] };
  combinationalLoopPresent: boolean;      // true 时 maxLevels 分量如实给 null＋note
  basis: Basis; limits: Limits; caveats: string[] }
```

### 7.2 算法落点

1. 先跑族③；`combinationalLoopPresent=true` ⇒ inputToReg/regToReg 的 maxLevels 给 `null`＋note（⛔ 编数），clockTree/resetTree 照常（不依赖 DAG）。
2. 组合子图（§1.4 断边后）上按 §1.4 级数规则（布线 0、逻辑 1、异步 ROM 1）做 DAG 最长路 DP；起点集＝Input/Button/Clock/NumEntry/Constant 的 out ＋边界源（Q/同步 rd data/FSM out）；inputToReg 只统计「源∈纯输入」→「汇∈边界汇」的最值与直方图；regToReg 只统计「源∈边界源」→「汇∈边界汇」。
3. clockTree：从全部 role=clock 端口反向 BFS 到源；同源的归一棵树，fanout＝到达的时序细胞数，reaches 按 Dff/Memory/FSM 分类计数。resetTree 同式对 role=reset。
4. worst 各给前 3 条（帽进 limits）。

### 7.3 复杂度上限

DAG 最长路 O(V+E)；反 BFS 同阶。总 O(V+E)。

### 7.4 `basis/limits/caveats` 填充规则（六族统一）

```ts
interface Basis {
  path: string; bytes: number; sha256: string;          // 文件级指纹：分析对的是哪一份字节
  parser: 'graphModel@1'; expand: 'none' | 'full';
  cellsAnalyzed: number; linksAnalyzed: number;
  syntheticNames: number; unknownCelltypes: string[]; portAssumed: boolean  // Dff polarity 缺省形被假设过时 true
}
interface Limits { cellCap: 20000; linkCap: 40000; hierDepthCap: 8; coneDepthCap: 64;
  pathCap: 32; pathDepthCap: 64; nodeBudget: 20000; replyCapBytes: 65536 }
```

`caveats` 逐族固定文案（进 schema 常量，⛔ 临场拼）：
- cone/paths：`['端口级模型：BusSlice/BusGroup 的位级切分按整线穿透处理（位级精度属 yosysJson 源，P2）']`；crossHierarchy=false 时追加 `'锥/路径在子电路边界停，未穿透'`
- loops：`['断边词表 breakTable@1：Dff/Memory 同步读/FSM 输出视为时序边界；异步读 Memory 的 addr→data 视为组合边']`；expand=none 追加 `'跨子电路的环未检出'`
- drc：`['undriven/unused 为 warn：故意悬空的测试端口会命中，按设计意图人工甄别']`
- timingShape：`['levels＝组合单元级数（门/选择器/算术器计 1，布线/位扩展计 0，异步 ROM 查表计 1），不含延迟、线阻、工艺——结构形状 ⛔ 时序签核；真实时序请走 STA 工具']`（**文案闸：vitest 断言该串逐字在场**）

### 7.5 fixtures（成对判据）

| 档 | 断言 |
|---|---|
| `timing-pipeline.djs/.expect.json`（正例：3 级流水线，级间 2/4/1 级组合） | regToReg.maxLevels=4；histogram 精确；clockTree fanout=3 |
| `timing-loop.djs/.expect.json`（反例：含组合环） | maxLevels=null、combinationalLoopPresent=true、note 在场 |
| `timing-async-rom.djs/.expect.json`（SEVEN_SEG 示例原样） | rd0addr→rd0data 计 1 级；**反向自证：把异步 ROM 级数改 0，maxLevels 变而红** |
| `timing-caveats.djs`（文案闸） | caveats 含 §7.4 逐字串；删一字即红 |

## 8. fixtures 工程化与验收判据

### 8.1 目录与消费

```
tests/golden/graph/
  cone-adder-fanout.djs / .expect.json
  ...（一族一档目录同名前缀）
  _gen/chain-25k.cjs          # 超帽夹具的程序生成器（⛔ 手抄大档入库）
tests/unit/graphAnalysis.test.ts   # 逐 fixtures 驱动：读 .djs→跑内核→深比 .expect.json
```

- 正例＝手工可核的小电路（优先复用 sandboxCatalog 内置三例：HALF_ADDER/COUNTER/SEVEN_SEG 原样落档——它们已被产品行为钉死，天然防漂移）。
- 反例＝同一族内"差一点就误判"的变体，每颗反例必须写清**反向自证步骤**（改坏哪一行实现必须变红）——§2.4/§3.4/§4.4/§5.4/§6.4/§7.5 各表已逐档给出。
- 桌面壳对齐：同一目录 fixtures 由 cargo 侧镜像消费（仓库既有成对判据模式：`shared/rollbackFixtures.json` 两壳同吃）——Rust 臂落地时⛔ 另造夹具。

### 8.2 验收判据（实现线 DoD）

1. 六族全部 fixtures 绿（含每档标注的反向自证各跑过一次真红再修回）。
2. `drc-vs-canvas` 对拍档通过：前 7 条规则与 live canvas 同图同判。
3. 文案闸通过：timingShape/loops 的 caveats 固定串逐字断言在场。
4. 帽行为抽查：25k 节点档撞 `TOO_LARGE` 或 `truncated:true`（按族），⛔ 静默全图。
5. `basis.sha256` 与文件实算一致；同一文件改一字节，basis 变。
6. tsc 零错误、lint 零新增错误（644 警告基线不动）、vitest 全量绿。

---

## 9. 明确不做（本族范围再声明）

位级精度（slice 的位级覆盖归 yosysJson 源，P2）；CDC（上位稿 P2-2 另立）；真 STA/仿真等价（上位稿 ❌ 项）。本稿任何一族不得借"结构近似"名义输出延迟数。
