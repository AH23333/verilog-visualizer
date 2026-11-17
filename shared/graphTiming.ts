/**
 * `shared/graphTiming.ts` —— graph.timingShape 内核正本（设计稿 §3.4／内核稿 §7：时序结构近似）。
 *
 * **结构形状 ⛔ 时序签核**：levels＝组合单元级数（组合子图上最长路的「穿越边」计数——每颗门/选择器/
 * 算术器与 Subcircuit 黑盒各计 1，布线/位扩展计 0），不含延迟、线阻、工艺。真实时序请走 STA 工具。
 *
 * 图＝graphAnalysis.buildCombGraph（与 graph.loops/graph.paths 同一颗——net 边 driver→loads＋组合穿越边，
 * 时序断边恒断（Dff in→out 是边界不是通道））；环检测＝loopsOnGraph 同一颗（⛔ 第二份 Tarjan）。
 * **有环⇒maxLevels 如实 null＋note**（DAG 最长路在环上无定义——⛔ 编数）。
 *
 * 三段口径：
 *  · inputToReg：源＝纯输入源（Input/Button/NumEntry/Clock/Constant 的 out），汇＝时序族 in 口（Dff/FSM）；
 *  · regToReg：源＝时序族 out 口（Dff/FSM），汇＝时序族 in 口；Memory 无 in/out 口（rdN/wrN 族）
 *    ＝不参与本段源汇（caveat 写明）；pairs＝连通（源,汇）对数（逐源 BFS，预算与族同帽——撞帽 null 如实）；
 *  · clockTree/resetTree：net 级直算（并查集组＝电气同源，一 net 一树）；时钟口＝Dff.clk/FSM.clk/
 *    Memory 的 rdNclk/wrNclk，复位口＝Dff.arst/FSM.arst/Memory 的 rdNarst（srst 不进树＝arst 语义保持）；
 *    reaches 按类型实算 {dff,memory,fsm}。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_timing_shape_reply`；
 * 成对判据＝`shared/graphTimingFixtures.json`（TS 现跑生成，生成器住 tests/.tmp-mcp-audit）。
 */

import { graphReadReply, GraphBadArgs } from './graphModel';
import { buildCombGraph, loopsOnGraph, SEQUENTIAL_TYPES, GRAPH_ANALYSIS_BUDGET, PortRef } from './graphAnalysis';

export const TIMING_INCLUDES = ['inputToReg', 'regToReg', 'clockTree', 'resetTree'] as const;

/** 纯输入源词表（inputToReg 的起点族）。Button/NumEntry≡Input、Clock/Constant 同为无入边的源。 */
const PURE_SOURCE_TYPES: ReadonlySet<string> = new Set(['Input', 'Button', 'NumEntry', 'Clock', 'Constant']);

const keyOf = (c: string, p: string) => `${c}::${p}`;
const splitKey = (k: string): PortRef => { const i = k.indexOf('::'); return { cell: k.slice(0, i), port: k.slice(i + 2) }; };

/** caveats 固定文案（文案闸：vitest 断言逐字在场——删一字即红）。 */
export const TIMING_CAVEAT_SIGNOFF = 'levels＝组合单元级数（词表内组合单元各计 1 级——含门/选择器/算术器/比较器/归约门与布线件（BusSlice/BusGroup/位扩展，词表扩展后同样有穿越边），连线计 0，Subcircuit 黑盒计 1），不含延迟、不含线阻、不含工艺——是结构形状不是时序签核；真实时序请走 STA 工具';

type Adj = Map<string, Array<{ to: string; via: 'wire' | 'cell' }>>;
interface WorstRow { from: PortRef; to: PortRef; levels: number }

/**
 * 组合子图 DAG 最长路（Kahn 拓扑＋递推；级数＝via:'cell' 的穿越边计数，net 边计 0）。
 * 调用方保证无环（loopsOnGraph 先判）——有环时本函数不被调（⛔ 在环上编数）。
 * ties（同级数多源）：源键字典序小者优先＝确定性（两壳对拍的靠山）。预算与族同帽。
 */
function dagLongest(adj: Adj, sources: string[]): { dist: Map<string, number>; srcOf: Map<string, string>; truncated: boolean } {
  const indeg = new Map<string, number>();
  for (const [k, outs] of adj) {
    if (!indeg.has(k)) indeg.set(k, 0);
    for (const e of outs) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  }
  const dist = new Map<string, number>();
  const srcOf = new Map<string, string>();
  for (const s of sources) { dist.set(s, 0); srcOf.set(s, s); }
  const q: string[] = [];
  for (const [k, d] of indeg) if (d === 0) q.push(k);
  let visited = 0;
  // R481/#222：撞帽＝本轮 DP 不完整 ⇒ **返回信号**（旧形只 break，注释谎称「由调用方记账」
  // 却无任何机制，maxLevels 低报且回包 truncated:false＝静默截断违自家纪律）。
  let truncated = false;
  while (q.length) {
    const u = q.shift()!;
    if (++visited > GRAPH_ANALYSIS_BUDGET) { truncated = true; break; }
    const du = dist.get(u);
    if (du === undefined) continue;
    for (const e of adj.get(u) ?? []) {
      const cand = du + (e.via === 'cell' ? 1 : 0);
      const cur = dist.get(e.to);
      if (cur === undefined || cand > cur || (cand === cur && (srcOf.get(u) ?? '') < (srcOf.get(e.to) ?? ''))) {
        dist.set(e.to, cand);
        srcOf.set(e.to, srcOf.get(u) ?? u);
      }
      const d = (indeg.get(e.to) ?? 0) - 1;
      indeg.set(e.to, d);
      if (d === 0) q.push(e.to);
    }
  }
  return { dist, srcOf, truncated };
}

/** 逐源 BFS 可达集（regToReg 的 pairs＝连通（源,汇）对数）；预算撞帽＝null（如实「数不过来」⛔ 编）。 */
function reachablePairs(adj: Adj, sources: string[], sinks: ReadonlySet<string>): number | null {
  let budget = GRAPH_ANALYSIS_BUDGET;
  let pairs = 0;
  for (const s of sources) {
    const seen = new Set<string>([s]);
    const q = [s];
    while (q.length) {
      const u = q.shift()!;
      if (--budget < 0) return null;
      for (const e of adj.get(u) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        q.push(e.to);
      }
    }
    for (const t of sinks) if (seen.has(t)) pairs++;
  }
  return pairs;
}

/** 一段（inputToReg｜regToReg）的读数：每颗汇的最长路（源⇒汇、级数）＋直方图；worst 前 3 条。
 *  R481/#222：DAG 撞预算 ⇒ 本段 DP 不完整，maxLevels 如实 null（⛔ 拿半截 dist 低报当真值），
 *  truncated 透传给主函数汇总进回包（与环案 null 同款，但 note 要区分成因）。 */
function sectionOf(adj: Adj, sources: string[], sinkKeys: string[]):
  { maxLevels: number | null; worst: WorstRow[]; histogram: Array<{ levels: number; count: number }>; truncated: boolean } {
  const { dist, srcOf, truncated } = dagLongest(adj, sources);
  if (truncated) return { maxLevels: null, worst: [], histogram: [], truncated: true };
  const rows: WorstRow[] = [];
  const histo = new Map<number, number>();
  for (const h of [...sinkKeys].sort()) {
    const d = dist.get(h);
    if (d === undefined) continue;   // 不可达的汇没有级数（⛔ 编 0——「没有路」与「0 级」两回事）
    rows.push({ from: splitKey(srcOf.get(h) ?? h), to: splitKey(h), levels: d });
    histo.set(d, (histo.get(d) ?? 0) + 1);
  }
  rows.sort((a, b) => b.levels - a.levels
    || (a.from.cell + '::' + a.from.port).localeCompare(b.from.cell + '::' + b.from.port)
    || (a.to.cell + '::' + a.to.port).localeCompare(b.to.cell + '::' + b.to.port));
  const histogram = [...histo.entries()].map(([levels, count]) => ({ levels, count })).sort((a, b) => a.levels - b.levels);
  // §7-8 收口：空 rows 细分——无 reg（sinkKeys 空）＝0（「没有 reg」是 0 不是 null——半加器案钉死）；
  // 有 reg 但全不可达＝null（「没有路」⛔ 冒充「0 级路」——与上面不可达免进 rows 同律，环案/截断案同款 null）。
  const emptyMax: number | null = sinkKeys.length ? null : 0;
  return { maxLevels: rows.length ? rows[0].levels : emptyMax, worst: rows.slice(0, 3), histogram, truncated: false };
}

/**
 * `graph.timingShape` 内核。参数：{path, include?:('inputToReg'|'regToReg'|'clockTree'|'resetTree')[]（缺省全四件）}。
 * 返回 {ok, path, combinationalLoopPresent, inputToReg?, regToReg?, clockTree?, resetTree?, truncated, basis, caveats, +note?}；
 * verdict 支透传；include 词表外名 BAD_ARGS 点名。
 */
export function timingShapeReply(path: string, bytes: number, text: string, args: { include?: unknown }): Record<string, unknown> {
  let wanted: ReadonlySet<string> = new Set(TIMING_INCLUDES);
  if (args.include !== undefined) {
    if (!Array.isArray(args.include) || args.include.some((r) => typeof r !== 'string')) {
      throw new GraphBadArgs(`graph.timingShape 的 include 要是分量名数组（词表＝${TIMING_INCLUDES.join('/')}）`);
    }
    const bad = (args.include as string[]).filter((r) => !(TIMING_INCLUDES as readonly string[]).includes(r));
    if (bad.length) {
      throw new GraphBadArgs(`graph.timingShape 的 include 里 ${bad.map((b) => JSON.stringify(b)).join(',')} 不在词表（${TIMING_INCLUDES.join('/')}）`);
    }
    wanted = new Set(args.include as string[]);
  }

  // 固定浅展开（与 graph.paths 同款：Subcircuit 黑盒——内层明细逐层各打；caveats 写明）
  const reply = graphReadReply(path, bytes, text, { expand: 'shallow' });
  const cells = (reply as { cells?: Array<{ id: string; type: string; ports?: Array<{ name: string; dir: string }> }> }).cells;
  if (!Array.isArray(cells)) return reply;   // verdict 支透传
  const nets = ((reply as { nets?: Array<{ name: string; members?: Array<{ cell: string; port: string }> }> }).nets) ?? [];
  const typeOf = new Map(cells.map((c) => [c.id, c.type]));

  const caveats: string[] = [
    TIMING_CAVEAT_SIGNOFF,
    '固定浅展开：Subcircuit 按黑盒计 1 级（不穿透内层——内层明细逐层各打本工具）',
    'regToReg 只认 Dff/FSM 的 in/out 口——Memory 的寄存器语义在 rdN/wrN 口族上，不参与本段源汇（时钟/复位树照算）',
    'resetTree 只认异步复位口（srst 不进树＝arst 语义保持）',
  ];

  const { adj } = buildCombGraph({ cells: cells as never, nets: nets as never });
  const loopPresent = loopsOnGraph({ cells: cells as never, nets: nets as never }).length > 0;

  const pureSources: string[] = [];
  const regSources: string[] = [];
  const sinkKeys: string[] = [];
  for (const c of cells) {
    if (PURE_SOURCE_TYPES.has(c.type)) pureSources.push(keyOf(c.id, 'out'));
    // 时序族源汇：只认真实在场的 in/out 口——Memory 没有 in/out（rdN/wrN 口族），⛔ 造幻影键
    if (SEQUENTIAL_TYPES.has(c.type)) {
      if (c.ports?.some((p) => p.name === 'out')) regSources.push(keyOf(c.id, 'out'));
      if (c.ports?.some((p) => p.name === 'in')) sinkKeys.push(keyOf(c.id, 'in'));
    }
  }

  const out: Record<string, unknown> = { ok: true, path, combinationalLoopPresent: loopPresent };
  // R481/#222 真因：上游 graphReadReply 的 64KB 回包帽先把 cells/nets 折半留头，
  // 本内核拿到的就是**不完整模型**（实测 18000 门只剩 141 cells）⇒ maxLevels 低报。
  // 旧形完全没传播这个旗标（graphImpact 早已 `if (r.truncated) truncated = true`）。
  let truncated = (reply as { truncated?: boolean }).truncated === true;
  let upstreamTruncated = truncated;
  // DAG 撞帽那段也要进 truncated（防御；旧形只有 pairs===null 才置＝静默截断）。
  let dagTruncated = false;

  if (wanted.has('inputToReg')) {
    if (loopPresent) {
      out.inputToReg = { maxLevels: null, worst: [], histogram: [] };
    } else {
      const s = sectionOf(adj, pureSources, sinkKeys);
      if (s.truncated) { truncated = true; dagTruncated = true; }
      out.inputToReg = { maxLevels: s.maxLevels, worst: s.worst, histogram: s.histogram };
    }
  }
  if (wanted.has('regToReg')) {
    if (loopPresent) {
      out.regToReg = { maxLevels: null, worst: [], pairs: null };
    } else {
      const s = sectionOf(adj, regSources, sinkKeys);
      if (s.truncated) { truncated = true; dagTruncated = true; }
      const pairs = reachablePairs(adj, regSources, new Set(sinkKeys));
      if (pairs === null) truncated = true;   // 预算撞帽＝pairs 如实 null＋truncated（⛔ 把「数不过来」编成一颗数）
      out.regToReg = { maxLevels: s.maxLevels, worst: s.worst, pairs };
    }
  }
  // 时钟/复位树：net 级直算（一 net 一树——并查集组＝电气同源）；不依赖 DAG（有环也照跑）。
  // 端口按类型分派：Dff/FSM 的口名就是 clk/arst；Memory 是 rdNclk/wrNclk/rdNarst（后缀匹配）。
  // reaches 按类型实算 {dff,memory,fsm}（旧形恒 {dff:n,memory:0,fsm:0}——词表扩展后三族都在树上）。
  const treeFor = (port: string) => {
    const rows: Array<Record<string, unknown>> = [];
    for (const n of nets) {
      const reaches = { dff: 0, memory: 0, fsm: 0 };
      let fanout = 0;
      for (const m of n.members ?? []) {
        const ty = typeOf.get(m.cell) ?? '';
        let hit = false;
        if (ty === 'Dff' || ty === 'FSM') hit = m.port === port;
        else if (ty === 'Memory') hit = port === 'clk' ? m.port.endsWith('clk') : m.port.endsWith(port);
        if (!hit) continue;
        fanout++;
        if (ty === 'Dff') reaches.dff++;
        else if (ty === 'Memory') reaches.memory++;
        else if (ty === 'FSM') reaches.fsm++;
      }
      if (fanout > 0) rows.push({ net: n.name, fanout, reaches });
    }
    rows.sort((a, b) => String(a.net).localeCompare(String(b.net)));
    return { nets: rows };
  };
  if (wanted.has('clockTree')) out.clockTree = treeFor('clk');
  if (wanted.has('resetTree')) out.resetTree = treeFor('arst');

  if (loopPresent) {
    out.note = '组合环在场⇒inputToReg/regToReg 的 maxLevels 如实 null（⛔ 在环上编数）；环的清单走 graph.loops；clockTree/resetTree 不依赖 DAG 照常';
  }
  if (upstreamTruncated) {
    // 上游回包截断＝真可达的低报源：模型少了一半，级数自然可能低报，⛔ 静默。
    out.note = [out.note, 'graph.read 64KB 回包帽已截断模型⇒本工具拿到的 cells/nets 不完整，maxLevels/worst 可能低报（truncated:true，⛔ 当全量时序用）；缩小设计或 include 分块再查'].filter(Boolean).join('；');
  }
  if (dagTruncated) {
    // DAG 自己撞帽的成因点名，⛔ 让读者把「null」误读成环案。
    out.note = [out.note, 'DAG 最长路撞 GRAPH_ANALYSIS_BUDGET⇒截断段 maxLevels 如实 null（⛔ 拿不完整 DP 低报）；truncated:true，缩小设计或分块再查'].filter(Boolean).join('；');
  }
  out.truncated = truncated;
  out.basis = { path, bytes, parser: 'graph.read+timing/1' };
  out.caveats = caveats;
  return out;
}
