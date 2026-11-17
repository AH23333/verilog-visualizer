/**
 * `shared/graphAnalysis.ts` —— graph 分析族内核正本（设计稿 §3.1/§3.2：P0-2 三颗 cone/paths/loops）。
 *
 * 与 graphModel.ts 的分工：那颗管「.djs 原文 → 结构化图」（解析/并查集/展开/截断）；
 * 这颗管「结构化图 → 分析」（端口级有向图上的 BFS/Tarjan）。**分析族不吃原文**——
 * 统一调 `graphReadReply` 拿图（verdict 支原样透传），解析语义只有一份（⛔ 第二份读法）。
 *
 * 图模型（端口级有向图，两种边）：
 *  - net 边：net.drivers 各 d → 同 net 其余成员 m（电气连线，顺信号流）；
 *  - 穿越边：同一 cell 的每颗 in 端口 → 每颗 out 端口（组合逻辑穿越）。
 *  时序断边（stopAt:'sequential'，缺省）：时序原语（SEQUENTIAL_TYPES）的穿越边不走——
 *  Dff 的 in→out 断开＝fanout 到 D 停／fanin 到 Q 停，断点进 boundary.why='sequential'。
 *  词表扩展（§4）后时序族＝Dff/Memory/FSM 三颗（沙盒存盘直落这些类型，不是 Subcircuit）；
 *  paths/loops 的组合子图对时序族穿越边**恒断**——经 Memory 异步读口（无 clock_polarity 的
 *  rd 口，addr→data 是组合通道）的路径/组合环因此**漏报**，caveats 如实点名（⛔ 静默漏）。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_cone/loops/paths_*` 族
 * （逐颗手写镜像，⛔ 新 crate）；同形判据＝`shared/graphAnalysisFixtures.json`（TS 正本现跑生成，
 * 生成器住 .tmpbuild）× cargo `graph_analysis_fixture_parity` × vitest `graphAnalysis.test.ts`。
 */

import { graphReadReply, GraphBadArgs } from './graphModel';

/** 词表内时序原语（graphModel.staticPorts 同一份词表的子集）——Dff/Memory/FSM：沙盒存盘
 *  直落这些类型（⛔ Subcircuit 化），穿越边全是时序语义——cone 缺省断（stopAt:'none' 放行）。 */
export const SEQUENTIAL_TYPES: ReadonlySet<string> = new Set(['Dff', 'Memory', 'FSM']);
/** IO 边界（stopAt:'io' 的断点族；Button/NumEntry≡Input、Lamp/NumDisplay/Display7≡Output——同形别名一起收）。
 *  graph.impact 的 ioReached 也吃这份词表。 */
export const IO_TYPES: ReadonlySet<string> = new Set(['Input', 'Output', 'Lamp', 'Button', 'NumEntry', 'NumDisplay', 'Display7']);

/** 锥/路径的节点预算（visited 超帽＝truncated:true＋boundary.why='budget'——⛔ 静默截断冒充完整锥）。 */
export const GRAPH_ANALYSIS_BUDGET = 20000;
export const CONE_DEPTH_CAP = 64;
export const PATHS_DEPTH_CAP = 64;
export const PATHS_MAX_CAP = 32;

export interface PortRef { cell: string; port: string }
const keyOf = (c: string, p: string) => `${c}::${p}`;

/** graphReadReply 的图支形状（本档只读这几格）。 */
export interface GraphShape {
  cells: Array<{ id: string; type: string; ports?: Array<{ name: string; dir: 'in' | 'out' }> }>;
  nets: Array<{ name: string; members: PortRef[]; drivers: PortRef[] }>;
}

/** 图支判定（verdict 支＝{ok:true, verdict}——没有 cells）。 */
function asGraph(reply: Record<string, unknown>): GraphShape | null {
  const r = reply as { cells?: unknown; nets?: unknown };
  return Array.isArray(r.cells) && Array.isArray(r.nets) ? (reply as unknown as GraphShape) : null;
}

/** 端口级有向图邻接（正/逆两套都建——fanin 吃逆套）。时序穿越边单列（seqThrough*）。 */
export interface PortGraph {
  /** 正向 net 边：key(driver cell::port) → 负载端口。 */
  netOut: Map<string, Array<{ to: PortRef; net: string }>>;
  /** 逆向 net 边：key(负载 cell::port) → 同 net 的 driver。 */
  netIn: Map<string, Array<{ to: PortRef; net: string }>>;
  /** 组合穿越边：key(cell::in) → 同 cell out 端口。 */
  through: Map<string, PortRef[]>;
  /** 逆组合穿越边：key(cell::out) → 同 cell in 端口。 */
  throughInv: Map<string, PortRef[]>;
  /** 时序穿越边（Dff in→out）。 */
  seqThrough: Map<string, PortRef[]>;
  /** 逆时序穿越边（Dff out→in）。 */
  seqThroughInv: Map<string, PortRef[]>;
  cellType: Map<string, string>;
  /** key → net 名（BFS 记触及 net 清单用）。 */
  netOf: Map<string, string>;
}

export function buildPortGraph(g: GraphShape): PortGraph {
  const pg: PortGraph = {
    netOut: new Map(), netIn: new Map(), through: new Map(), throughInv: new Map(),
    seqThrough: new Map(), seqThroughInv: new Map(), cellType: new Map(), netOf: new Map(),
  };
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => {
    const arr = m.get(k);
    if (arr) arr.push(v); else m.set(k, [v]);
  };
  for (const c of g.cells) {
    pg.cellType.set(c.id, c.type);
    const ports = c.ports ?? [];
    const ins = ports.filter((p) => p.dir === 'in');
    const outs = ports.filter((p) => p.dir === 'out');
    const seq = SEQUENTIAL_TYPES.has(c.type);
    for (const i of ins) for (const o of outs) {
      push(seq ? pg.seqThrough : pg.through, keyOf(c.id, i.name), { cell: c.id, port: o.name });
      push(seq ? pg.seqThroughInv : pg.throughInv, keyOf(c.id, o.name), { cell: c.id, port: i.name });
    }
  }
  for (const n of g.nets) {
    const drivers = n.drivers ?? [];
    const members = n.members ?? [];
    for (const m of [...drivers, ...members]) pg.netOf.set(keyOf(m.cell, m.port), n.name);
    // ⚠ 负载端口＝members 里**非 driver** 的颗：多驱动/反馈网（两枪打进同一颗节点）里
    //   members 含所有 driver——连「driver→另一颗 driver」的边＝同电位当信号流＝造假的 SCC
    //   （dff_loop 黄金案当场抓到：in_a.out⇄n1.out 假环）。电气上 driver→负载 才是信号流。
    const loads = members.filter((m) => !drivers.some((d) => d.cell === m.cell && d.port === m.port));
    for (const d of drivers) for (const m of loads) {
      push(pg.netOut, keyOf(d.cell, d.port), { to: m, net: n.name });
      push(pg.netIn, keyOf(m.cell, m.port), { to: d, net: n.name });
    }
  }
  return pg;
}

export type StopAt = 'sequential' | 'io' | 'none';
const STOP_ATS: readonly StopAt[] = ['sequential', 'io', 'none'];

interface ConeArgsIn { from?: unknown; direction?: unknown; depth?: unknown; stopAt?: unknown; crossHierarchy?: unknown }

function readPortRef(x: unknown, label: string): PortRef {
  const o = x as { cell?: unknown; port?: unknown } | null;
  if (!o || typeof o !== 'object' || typeof o.cell !== 'string' || !o.cell || typeof o.port !== 'string' || !o.port) {
    throw new GraphBadArgs(`${label} 要 {cell:string, port:string} 两颗（端口级寻址——cell id 与端口名都在 graph.read 的 cells[].ports 里）`);
  }
  return { cell: o.cell, port: o.port };
}

/**
 * `graph.cone` 内核：扇入/扇出锥（端口级 BFS）。
 * 参数：{path, from:{cell,port}, direction:'fanin'|'fanout', depth?≤64（缺省∞）, stopAt?='sequential', crossHierarchy?=false}
 */
export function coneReply(path: string, bytes: number, text: string, args: ConeArgsIn): Record<string, unknown> {
  const expand = args.crossHierarchy === true ? 'full' : 'shallow';
  const reply = graphReadReply(path, bytes, text, { expand });
  const g = asGraph(reply);
  if (!g) return reply;   // verdict 支（PARSE_ERROR/BAD_EXT/NOT_FOUND）原样透传——读面家族先例

  const from = readPortRef(args.from, 'from');
  const direction = args.direction === undefined ? 'fanout' : args.direction;
  if (direction !== 'fanin' && direction !== 'fanout') {
    throw new GraphBadArgs(`graph.cone 的 direction 只认 fanin/fanout（现读 ${JSON.stringify(args.direction)}）`);
  }
  let depthCap = Number.POSITIVE_INFINITY;
  if (args.depth !== undefined) {
    const d = Number(args.depth);
    if (!Number.isInteger(d) || d < 0 || d > CONE_DEPTH_CAP) {
      throw new GraphBadArgs(`graph.cone 的 depth 要是 0..${CONE_DEPTH_CAP} 的整数（现读 ${JSON.stringify(args.depth)}）`);
    }
    depthCap = d;
  }
  const stopAt = (args.stopAt === undefined ? 'sequential' : args.stopAt) as StopAt;
  if (!STOP_ATS.includes(stopAt)) {
    throw new GraphBadArgs(`graph.cone 的 stopAt 只认 sequential/io/none（现读 ${JSON.stringify(args.stopAt)}）`);
  }

  // from 端口得真在图上（⛔ 拿幻影起点跑出空锥冒充「无影响」）
  const known = new Set<string>();
  for (const c of g.cells) for (const p of c.ports ?? []) known.add(keyOf(c.id, p.name));
  if (!known.has(keyOf(from.cell, from.port))) {
    throw new GraphBadArgs(`from 端口不在图上：${from.cell}::${from.port}（cell id/端口名以 graph.read 的 cells[].ports 为准——词表外的 cell 在 unknownPorts 里如实列着）`);
  }

  const pg = buildPortGraph(g);
  const depthMin = new Map<string, number>([[keyOf(from.cell, from.port), 0]]);
  const boundary: Array<{ cell: string; port: string; why: 'sequential' | 'io' | 'depth' | 'budget' }> = [];
  const netsTouched = new Set<string>();
  let truncated = false;
  let queue: Array<{ at: PortRef; depth: number }> = [{ at: from, depth: 0 }];

  while (queue.length > 0) {
    const { at, depth } = queue.shift()!;
    if (depthMin.size > GRAPH_ANALYSIS_BUDGET) {
      truncated = true;
      boundary.push({ cell: at.cell, port: at.port, why: 'budget' });
      break;
    }
    if (depth >= depthCap) {
      // 深度帽：这一层是边界。§7-5 交点补漏——到达 IO 记 'io'（比 depth 更强的界，与正弹路同律：
      // ioHit 时探针的 more 恒空，旧形 `more.length > 0` 判不出「还能走」⇒ 'depth'/'io' 双漏）；
      // 其余探针**纯读**（⛔ 写 netsTouched/boundary——探针副作用＝§7-5 三件）只判「还能不能再走」。
      const hatType = pg.cellType.get(at.cell) ?? '';
      if (stopAt === 'io' && IO_TYPES.has(hatType)) {
        boundary.push({ cell: at.cell, port: at.port, why: 'io' });
      } else {
        const more = neighborsOf(pg, at, direction, stopAt, boundary, netsTouched, true);
        if (more.length > 0) boundary.push({ cell: at.cell, port: at.port, why: 'depth' });
      }
      continue;
    }
    const next = neighborsOf(pg, at, direction, stopAt, boundary, netsTouched, false);
    for (const nx of next) {
      const k = keyOf(nx.cell, nx.port);
      if (depthMin.has(k)) continue;
      depthMin.set(k, depth + 1);
      queue.push({ at: nx, depth: depth + 1 });
    }
  }

  // 聚合成 cell 级（portsReached＋depthMin）——设计稿 §3.1 回包形状
  const byCell = new Map<string, { portsReached: string[]; depthMin: number }>();
  for (const [k, d] of depthMin) {
    const [cell, port] = k.split('::');
    const cur = byCell.get(cell);
    if (!cur) byCell.set(cell, { portsReached: [port], depthMin: d });
    else { cur.portsReached.push(port); cur.depthMin = Math.min(cur.depthMin, d); }
  }
  const cells = [...byCell.entries()]
    .map(([cell, v]) => ({ cell, portsReached: v.portsReached.sort(), depthMin: v.depthMin }))
    .sort((a, b) => a.depthMin - b.depthMin || a.cell.localeCompare(b.cell));

  const caveats: string[] = [];
  if (SEQUENTIAL_TYPES.size === 1) caveats.push('时序断边只认 Dff（词表内唯一时序原语）——Memory/FSM 在 .djs 里是 Subcircuit，由 expand 那一层管');
  if (args.crossHierarchy !== true) caveats.push('跨层次穿透缺省关——锥在子电路边界停（要穿透传 crossHierarchy:true）');

  return {
    ok: true, path, from, direction,
    cone: { cells, nets: [...netsTouched].sort(), boundary: { reached: boundary } },
    total: cells.length,
    truncated,
    basis: { path, bytes, parser: 'graph.read+port-bfs' },
    caveats,
  };
}

/** BFS 一步展开（顺/逆两方向同体）；时序/IO 断点进 boundary，budget/depth 由外层判。
 *  boundaryOnly（§7-5 探针纯化）：**纯读**——不写 netsTouched（①帽外圈不进 cone.nets）、
 *  不写 boundary（②seq 断点在探针里照记＝与正弹可重复）；只回「还能不能再走」。 */
function neighborsOf(
  pg: PortGraph, at: PortRef, direction: 'fanin' | 'fanout', stopAt: StopAt,
  boundary: Array<{ cell: string; port: string; why: 'sequential' | 'io' | 'depth' | 'budget' }>,
  netsTouched: Set<string>, boundaryOnly: boolean,
): PortRef[] {
  const next: PortRef[] = [];
  const type = pg.cellType.get(at.cell) ?? '';
  const ioHit = stopAt === 'io' && IO_TYPES.has(type);

  if (direction === 'fanout') {
    for (const e of pg.netOut.get(keyOf(at.cell, at.port)) ?? []) {
      if (!boundaryOnly) netsTouched.add(e.net);
      if (!ioHit) next.push(e.to);
    }
    const thr = pg.through.get(keyOf(at.cell, at.port));
    if (thr && !ioHit) next.push(...thr);
    const seq = pg.seqThrough.get(keyOf(at.cell, at.port));
    if (seq) {
      if (stopAt === 'sequential') { if (!boundaryOnly) boundary.push({ cell: at.cell, port: at.port, why: 'sequential' }); }
      else if (!ioHit) next.push(...seq);
    }
  } else {
    for (const e of pg.netIn.get(keyOf(at.cell, at.port)) ?? []) {
      if (!boundaryOnly) netsTouched.add(e.net);
      if (!ioHit) next.push(e.to);
    }
    const thr = pg.throughInv.get(keyOf(at.cell, at.port));
    if (thr && !ioHit) next.push(...thr);
    const seq = pg.seqThroughInv.get(keyOf(at.cell, at.port));
    if (seq) {
      if (stopAt === 'sequential') { if (!boundaryOnly) boundary.push({ cell: at.cell, port: at.port, why: 'sequential' }); }
      else if (!ioHit) next.push(...seq);
    }
  }
  // IO 断点：到了就记界（顺逆同律）——IO cell 单边端口，断了穿越/net 续扩那半就是边界
  if (ioHit && !boundaryOnly) boundary.push({ cell: at.cell, port: at.port, why: 'io' });
  return next;
}

/* ════════════════════════ graph.loops（设计稿 §3.2：组合环检测） ════════════════════════
 * 断边词表（时序原语的穿越边⛔ 进组合子图）：Dff in→out（Q→其余视为边界）。Memory/FSM 在 .djs
 * 里是 Subcircuit（词表外）——它们的环在 expand=none 时天然不可见（caveats 写明，⛔ 让 agent
 * 以为人工反馈环被查了）。Tarjan 跑在「组合穿越边＋net 边」子图；SCC 尺寸>1＝环。
 * 与 findPartCycle（部件引用环）不同族：这颗查**电气组合环**（字段名带 combinational 字样）。 */

export interface LoopScc { sccId: number; cells: string[]; netNames: string[]; size: number }

/** 组合子图（loops/paths 共用一份建造——断边词表只有一处）：顺信号流邻接＋边类（via）。
 *  建序＝net 边（nets 序）→ 穿越边（cells 序）→ 端口补登记（SCC/路径发现序两壳同序的靠山）。 */
export interface CombGraph { adj: Map<string, Array<{ to: string; via: 'wire' | 'cell' }>>; netOf: Map<string, string> }
export function buildCombGraph(g: GraphShape): CombGraph {
  const adj = new Map<string, Array<{ to: string; via: 'wire' | 'cell' }>>();
  const netOf = new Map<string, string>();
  const push = (k: string, to: string, via: 'wire' | 'cell') => {
    const arr = adj.get(k); if (arr) arr.push({ to, via }); else adj.set(k, [{ to, via }]);
  };
  for (const n of g.nets) {
    const drivers = n.drivers ?? [];
    const members = n.members ?? [];
    for (const m of [...drivers, ...members]) netOf.set(keyOf(m.cell, m.port), n.name);
    // 负载端口＝非 driver 成员（driver→driver 假边＝造假 SCC——dff_loop 黄金案抓到的）
    const loads = members.filter((m) => !drivers.some((d) => d.cell === m.cell && d.port === m.port));
    for (const d of drivers) for (const m of loads) push(keyOf(d.cell, d.port), keyOf(m.cell, m.port), 'wire');
  }
  for (const c of g.cells) {
    if (SEQUENTIAL_TYPES.has(c.type)) continue;   // 断边词表：时序穿越边⛔ 进图
    const ports = c.ports ?? [];
    const ins = ports.filter((p) => p.dir === 'in');
    const outs = ports.filter((p) => p.dir === 'out');
    for (const i of ins) for (const o of outs) push(keyOf(c.id, i.name), keyOf(c.id, o.name), 'cell');
  }
  for (const c of g.cells) for (const p of c.ports ?? []) {
    const k = keyOf(c.id, p.name);
    if (!adj.has(k)) adj.set(k, []);
  }
  return { adj, netOf };
}

/** Tarjan SCC（迭代版——节点预算 20000，递归版栈必爆）。吃图对象⇒只交尺寸>1 的 SCC（环）。 */
export function loopsOnGraph(g: GraphShape): LoopScc[] {
  const { adj, netOf } = buildCombGraph(g);
  const nodes = [...adj.keys()];

  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];
  let counter = 0;
  for (const seed of nodes) {
    if (index.has(seed)) continue;
    // 迭代 Tarjan：work 栈帧＝[node, 下一个邻居下标]
    const work: Array<[string, number]> = [[seed, 0]];
    index.set(seed, counter); low.set(seed, counter); counter++;
    stack.push(seed); onStack.add(seed);
    while (work.length > 0) {
      const frame = work[work.length - 1];
      const v = frame[0];
      const nbrs = adj.get(v) ?? [];
      if (frame[1] < nbrs.length) {
        const w = nbrs[frame[1]++].to;
        if (!index.has(w)) {
          index.set(w, counter); low.set(w, counter); counter++;
          stack.push(w); onStack.add(w);
          work.push([w, 0]);
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v)!, index.get(w)!));
        }
      } else {
        work.pop();
        if (work.length > 0) {
          const parent = work[work.length - 1][0];
          low.set(parent, Math.min(low.get(parent)!, low.get(v)!));
        }
        if (low.get(v) === index.get(v)) {
          const scc: string[] = [];
          let w = '';
          do { w = stack.pop()!; onStack.delete(w); scc.push(w); } while (w !== v);
          if (scc.length > 1) sccs.push(scc);
        }
      }
    }
  }
  // 聚合：cells＝SCC 内端口所属 cell 去重（发现序）；netNames＝SCC 内端口所在 net 去重；size＝端口数
  return sccs.map((scc, i) => {
    const cells: string[] = [];
    const nets: string[] = [];
    for (const k of scc) {
      const [cell] = k.split('::');
      if (!cells.includes(cell)) cells.push(cell);
      const nn = netOf.get(k);
      if (nn && !nets.includes(nn)) nets.push(nn);
    }
    return { sccId: i + 1, cells: cells.sort(), netNames: nets.sort(), size: scc.length };
  });
}

/**
 * `graph.loops` 内核。参数：{path, crossHierarchy?}（与 cone 同律：true＝expand full）。
 * 返回 {ok, path, loops, total, basis, caveats, note?}；verdict 支透传。
 */
export function loopsReply(path: string, bytes: number, text: string, args: { crossHierarchy?: unknown }): Record<string, unknown> {
  const expand = args.crossHierarchy === true ? 'full' : 'shallow';
  const reply = graphReadReply(path, bytes, text, { expand });
  const g = asGraph(reply);
  if (!g) return reply;
  const loops = loopsOnGraph(g);
  const caveats = [
    '断边词表＝时序原语全族（Dff/Memory/FSM）的穿越边——经 Memory 异步读口（无 clock_polarity 的 rd 口，addr→data 组合通道）的人工反馈环也被断：漏报如实',
    '跨 Subcircuit 的环在缺省（不穿透）时漏报——要穿透传 crossHierarchy:true',
    '本尺查电气组合环（combinational）；部件互相引用的环是另一族（findPartCycle）',
  ];
  const out: Record<string, unknown> = {
    ok: true, path, loops, total: loops.length,
    basis: { path, bytes, parser: 'graph.read+tarjan-scc' },
    caveats,
  };
  if (loops.length > 0) {
    out.note = '组合环在场——路径枚举（graph.paths 的 all 档）只在断环后有效；仿真震荡/multiple sources 的头号嫌犯就是这族';
  }
  return out;
}

/* ════════════════════════ graph.paths（设计稿 §3.1：两点间路径） ════════════════════════
 * {path, from:{cell,port}, to:{cell,port}, mode:'shortest'|'all', maxPaths?≤32, maxDepth?≤64}
 * shortest＝BFS 父指针回溯（最短＝边数最少）；all＝限深迭代 DFS＋路径内去重（＝简单路径枚举，有环也有穷）。
 * 图＝与 loops 同一颗组合子图（时序断边恒断——"到寄存器 D 有几级组合"的问法里寄存器是端点不是通道；
 * 设计稿 §3.1 的 stopAt 语义继承＝缺省 sequential 断边的固化；要穿 Dff 的时序路径属 P1，⛔ 在本档发明参数）。
 * hops 含起点（起点 via:null——它没有入边）；length＝边数＝hops.length-1。 */

export interface PathsArgsIn {
  from?: unknown; to?: unknown; mode?: unknown; maxPaths?: unknown; maxDepth?: unknown;
}
export interface PathHop { cell: string; port: string; via: 'wire' | 'cell' | null }

function readPathsCap(v: unknown, label: string, cap: number): number {
  if (v === undefined) return cap;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > cap) {
    throw new GraphBadArgs(`graph.paths 的 ${label} 要是 1..${cap} 的整数（现读 ${JSON.stringify(v)}）`);
  }
  return n;
}

export function pathsReply(path: string, bytes: number, text: string, args: PathsArgsIn): Record<string, unknown> {
  const reply = graphReadReply(path, bytes, text, { expand: 'shallow' });
  const g = asGraph(reply);
  if (!g) return reply;   // verdict 支透传（与 cone/loops 同律）

  const from = readPortRef(args.from, 'from');
  const to = readPortRef(args.to, 'to');
  const mode = args.mode === undefined ? 'shortest' : args.mode;
  if (mode !== 'shortest' && mode !== 'all') {
    throw new GraphBadArgs(`graph.paths 的 mode 只认 shortest/all（现读 ${JSON.stringify(args.mode)}）`);
  }
  const maxPaths = readPathsCap(args.maxPaths, 'maxPaths', PATHS_MAX_CAP);
  const maxDepth = readPathsCap(args.maxDepth, 'maxDepth', PATHS_DEPTH_CAP);

  // from/to 都得真在图上（⛔ 幻影端点跑出 unreachable:true 冒充「真不连通」）
  const known = new Set<string>();
  for (const c of g.cells) for (const p of c.ports ?? []) known.add(keyOf(c.id, p.name));
  if (!known.has(keyOf(from.cell, from.port))) {
    throw new GraphBadArgs(`from 端口不在图上：${from.cell}::${from.port}（cell id/端口名以 graph.read 的 cells[].ports 为准）`);
  }
  if (!known.has(keyOf(to.cell, to.port))) {
    throw new GraphBadArgs(`to 端口不在图上：${to.cell}::${to.port}`);
  }

  const cg = buildCombGraph(g);
  const kFrom = keyOf(from.cell, from.port);
  const kTo = keyOf(to.cell, to.port);
  const hopOf = (k: string, via: 'wire' | 'cell' | null): PathHop => {
    const [cell, port] = k.split('::');
    return { cell, port, via };
  };

  // 设计稿 §3.1：all 档先跑 §3.2 环检测——有环＝如实报 note 并列出环（⛔ 替用户决定"有环就不给路径"）
  let loopNote: string | undefined;
  if (mode === 'all') {
    const loops = loopsOnGraph(g);
    if (loops.length > 0) {
      loopNote = '组合环在场，路径枚举只在断环后有效（本回包为路径内去重的简单路径枚举，仍受 maxDepth/maxPaths 帽）；环：'
        + loops.map((l) => `scc#${l.sccId} cells=[${l.cells.join(',')}]`).join(' ');
    }
  }

  let truncated = false;
  const found: PathHop[][] = [];

  if (kFrom === kTo) {
    found.push([hopOf(kFrom, null)]);
  } else if (mode === 'shortest') {
    // BFS＋父指针回溯
    const parent = new Map<string, { prev: string; via: 'wire' | 'cell' }>();
    const seen = new Set<string>([kFrom]);
    const queue: string[] = [kFrom];
    while (queue.length > 0 && !seen.has(kTo)) {
      const at = queue.shift()!;
      if (seen.size > GRAPH_ANALYSIS_BUDGET) { truncated = true; break; }
      for (const e of cg.adj.get(at) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        parent.set(e.to, { prev: at, via: e.via });
        queue.push(e.to);
      }
    }
    if (seen.has(kTo)) {
      const keys: string[] = [kTo];
      let cur = kTo;
      while (cur !== kFrom) { cur = parent.get(cur)!.prev; keys.push(cur); }
      keys.reverse();
      found.push(keys.map((k, i) => hopOf(k, i === 0 ? null : parent.get(k)!.via)));
    }
  } else {
    // all：迭代 DFS＋路径内去重；深度帽/条数帽/预算帽任一撞 ⇒ truncated:true（⛔ 静默截断冒充全枚举）
    const onPath = new Set<string>([kFrom]);
    let explored = 0;
    const stack: Array<{ at: string; via: 'wire' | 'cell' | null; nbrs: Array<{ to: string; via: 'wire' | 'cell' }>; idx: number }> =
      [{ at: kFrom, via: null, nbrs: cg.adj.get(kFrom) ?? [], idx: 0 }];
    while (stack.length > 0) {
      if (found.length >= maxPaths || explored > GRAPH_ANALYSIS_BUDGET) { truncated = true; break; }
      const top = stack[stack.length - 1];
      if (top.at === kTo) {
        found.push(stack.map((f) => hopOf(f.at, f.via)));
        stack.pop();
        onPath.delete(top.at);
        continue;
      }
      if (top.idx >= top.nbrs.length) {
        stack.pop();
        onPath.delete(top.at);
        continue;
      }
      const e = top.nbrs[top.idx++];
      if (onPath.has(e.to)) continue;
      if (stack.length > maxDepth) { truncated = true; continue; }   // 再进一层＝路径长 maxDepth+1 超帽
      onPath.add(e.to);
      explored++;
      stack.push({ at: e.to, via: e.via, nbrs: cg.adj.get(e.to) ?? [], idx: 0 });
    }
  }

  const caveats: string[] = [];
  if (SEQUENTIAL_TYPES.size === 1) caveats.push('时序断边只认 Dff（词表内唯一时序原语）——Memory/FSM 在 .djs 里是 Subcircuit，由 expand 那一层管');
  caveats.push('断边词表＝时序原语全族（Dff/Memory/FSM）的穿越边——经 Memory 异步读口（无 clock_polarity 的 rd 口，addr→data 组合通道）的路径也被断：漏报如实');
  caveats.push('本颗固定浅展开（不穿透 Subcircuit）——跨层次路径属 P1');

  const out: Record<string, unknown> = {
    ok: true, path, from, to, mode,
    paths: found.map((hops) => ({ hops, length: hops.length - 1 })),
    total: found.length,
    unreachable: found.length === 0,
    truncated,
    basis: { path, bytes, parser: 'graph.read+port-paths' },
    caveats,
  };
  if (loopNote) out.note = loopNote;
  return out;
}

