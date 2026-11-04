// ─────────────────────────────────────────────────────────────────────────────
// graph.read 的纯函数内核（设计稿 MCP_DEEP_ANALYSIS_DESIGN_2026-11-04 §3.0）——两壳同一颗主人：
// 扩展壳 toolsDomain.ts 的 graph.read handler 与桌面 Rust 镜像（src-tauri/src/protocol.rs 的
// graph_read_* 族）都吃这份语义；成对判据＝tests/golden/graph-read/*.djs ＋ 生成物
// shared/graphReadFixtures.json（vitest graphModel.test.ts × cargo graph_read_fixture_parity 各吃一遍）。
//
// 语义要点（改一边不改另一边＝两头各红一头）：
//  · 器件＝非 link 的 cells（Annotation 在内＝读面如实，但它是词表内的纯注释盒⇒ports 空且⛔ 进 unknownPorts）；
//    连线＝isLink 的 cells（net 的料，⛔ 进 cells[]）。
//  · 端口推导＝静态词表（staticPorts）＋Subcircuit 动态支（嵌图 IO 推）；推不出＝如实进 unknownPorts（⛔ 猜）。
//  · net＝并查集（djsVerilog 同款）：IO 端口恒登记（未连线也在＝对外接口要看得见）、连线端点登记；
//    命名优先级＝IO 针名（sortedIO 序，顶层先、展开的内层后）→ 连线 netname（文件序）→ net_N 兜底。
//  · expand：none＝Subcircuit 不透明（unknownPorts）；shallow（缺省）＝嵌图推端口但不内联；
//    full＝内层 cells/links 以 `实例id/内层id` 前缀内联进平图，实例端口与内层 IO 端口并查集搭桥
//    （内层 Input 的 out＝实例入口、内层 Output 的 in＝实例出口）——嵌图是 JSON 纯数据⇒递归有限，⛔ 环卫。
//  · 帽：cells（非 link 颗数）≤ 20000、links ≤ 40000——超帽＝GraphTooLarge（arm 折 TOO_LARGE 信封，
//    ⛔ 截断后冒充全图）；full 展开后的总量也吃同一顶帽。回包 64KB＝截最长数组折半留头＋truncated/note。
//  · 引擎差在册：net/字符串排序＝UTF-8 字节序 ≈ UTF-16 码元序（BMP 内一致，astral 才分家——电路名那族不撞）。
// ─────────────────────────────────────────────────────────────────────────────

import { jsonUtf8Bytes } from './utf8Len';   // 字节数唯一主人（#170／R238），⛔ 在本档再数一遍

/** 单图帽（设计稿 §3.0 规模纪律） */
export const GRAPH_CELL_CAP = 20000;
export const GRAPH_LINK_CAP = 40000;
export const GRAPH_REPLY_CAP = 65536;

export interface GraphPort { name: string; dir: 'in' | 'out'; bits: number }
export interface GraphCellOut {
  id: string; type: string; celltype: string | null; bits: number; net: string | null; label: string | null;
  ports: GraphPort[];
}
export interface GraphNetOut { name: string; bits: number; members: Array<{ cell: string; port: string }>; drivers: Array<{ cell: string; port: string }> }
export interface GraphSubOut { instance: string; celltype: string; chain: string }

export interface DjsCellLike {
  id?: unknown; type?: unknown; celltype?: unknown; net?: unknown; bits?: unknown; label?: unknown;
  order?: unknown; position?: { x?: unknown; y?: unknown }; inputs?: unknown; isLink?: unknown;
  source?: { id?: unknown; port?: unknown }; target?: { id?: unknown; port?: unknown }; netname?: unknown;
  subcircuitGraph?: { cells?: unknown };
}

/** 超帽拒单（arm 折 TOO_LARGE 信封）——带实测数，⛔ 截断冒充全图。 */
export class GraphTooLarge extends Error {
  constructor(message: string) { super(message); this.name = 'GraphTooLarge'; }
}
/** 实参词表外（arm 折 BAD_ARGS 信封）。 */
export class GraphBadArgs extends Error {
  constructor(message: string) { super(message); this.name = 'GraphBadArgs'; }
}

const bitsOf = (c: DjsCellLike): number => (Number(c.bits) > 0 ? Number(c.bits) : 1);

/** IO 排序尺（djsVerilog 同源）：order → y → x。 */
function sortedIO<T extends DjsCellLike>(arr: T[]): T[] {
  return [...arr].sort((a, b) =>
    ((Number(a.order) || 0) - (Number(b.order) || 0))
    || ((Number(a.position?.y) || 0) - (Number(b.position?.y) || 0))
    || ((Number(a.position?.x) || 0) - (Number(b.position?.x) || 0)));
}

/** 静态端口词表（器件类型 → 端口表）。`null`＝词表外/动态支（调用方接 Subcircuit 嵌图或进 unknownPorts）。
 *  Annotation＝词表内的纯注释盒：空端口且⛔ 算未知。 */
export function staticPorts(c: DjsCellLike): GraphPort[] | null {
  const t = String(c.type || '');
  const b = bitsOf(c);
  switch (t) {
    case 'Input': return [{ name: 'out', dir: 'out', bits: b }];
    case 'Output':
    case 'Lamp': return [{ name: 'in', dir: 'in', bits: b }];
    case 'Not': return [{ name: 'in', dir: 'in', bits: b }, { name: 'out', dir: 'out', bits: b }];
    case 'And': case 'Or': case 'Xor': case 'Nand': case 'Nor': case 'Xnor': {
      const n = Number(c.inputs) > 0 ? Math.floor(Number(c.inputs)) : 2;
      const ps: GraphPort[] = [];
      for (let i = 1; i <= n; i++) ps.push({ name: `in${i}`, dir: 'in', bits: b });
      ps.push({ name: 'out', dir: 'out', bits: b });
      return ps;
    }
    case 'Constant':
    case 'Clock': return [{ name: 'out', dir: 'out', bits: b }];
    case 'Dff': return [
      { name: 'in', dir: 'in', bits: b },
      { name: 'clk', dir: 'in', bits: 1 },
      { name: 'out', dir: 'out', bits: b },
    ];
    case 'Annotation': return [];
    default: return null;
  }
}

/** Subcircuit 的端口推导（shallow/full）：嵌图 IO (sortedIO 序) → 实例端口（内 Input＝in、内 Output＝out）。
 *  无名内层 IO＝连线按名寻址 ⛔ 可达 ⇒ 跳过（djsVerilog 同款）；全跳光/嵌图缺 ⇒ null（unknownPorts）。 */
export function subcircuitPorts(c: DjsCellLike): GraphPort[] | null {
  const inner = c.subcircuitGraph?.cells;
  if (!Array.isArray(inner) || !inner.length) return null;
  const ios = (inner as DjsCellLike[]).filter((n) => n && (n.type === 'Input' || n.type === 'Output'));
  const out: GraphPort[] = [];
  for (const p of sortedIO(ios)) {
    const name = String(p.net || '').trim();
    if (!name) continue;
    out.push({ name, dir: p.type === 'Input' ? 'in' : 'out', bits: bitsOf(p) });
  }
  return out.length ? out : null;
}

/** 并查集（djsVerilog 同款的端口键 `id::port` 分组；根选取⛔ 影响分组结果）。 */
class Union {
  private parent = new Map<string, string>();
  find(k: string): string {
    if (!this.parent.has(k)) { this.parent.set(k, k); return k; }
    let r = k;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    let c = k;
    while (this.parent.get(c) !== r) { const n = this.parent.get(c)!; this.parent.set(c, r); c = n; }
    return r;
  }
  union(a: string, b: string): void {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

const EXPANDS = ['none', 'shallow', 'full'] as const;
const INCLUDES = ['cells', 'nets', 'ports'] as const;

interface Flattened {
  devices: DjsCellLike[];        // id 已按 chain 前缀（full 内联）
  links: DjsCellLike[];
  subs: GraphSubOut[];
  unknown: string[];
  portsById: Map<string, GraphPort[]>;
}

/** none/shallow/full 三档的平图化（full＝嵌图内联＋端口搭桥的全量展开）。 */
function flatten(cells: DjsCellLike[], expand: (typeof EXPANDS)[number]): Flattened {
  const devices: DjsCellLike[] = [];
  const links: DjsCellLike[] = [];
  const subs: GraphSubOut[] = [];
  const unknown: string[] = [];
  const portsById = new Map<string, GraphPort[]>();

  const walk = (list: DjsCellLike[], chain: string, depthGuard: number): void => {
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      if (c.isLink) {
        // 内层连线的端点 id 同步前缀（⛔ 原样进平图＝内层 `xor1` 撞上顶层同名/悬空引用——
        // 黄金样例 two_level full 案钉的就是这颗）
        const pre = (e: { id?: unknown; port?: unknown } | undefined) =>
          (e && e.id !== undefined && chain ? { ...e, id: `${chain}/${String(e.id)}` } : e);
        links.push(chain ? { ...c, source: pre(c.source), target: pre(c.target) } : c);
        continue;
      }
      const rawId = String(c.id ?? '');
      const id = chain ? `${chain}/${rawId}` : rawId;
      const rec: DjsCellLike = (chain ? { ...c, id } : c);
      devices.push(rec);
      const t = String(c.type || '');
      if (t === 'Subcircuit') {
        const ct = String(c.celltype || '').trim();
        subs.push({ instance: id, celltype: ct, chain: id });
        if (expand === 'none') {
          unknown.push(id);
          continue;
        }
        const sp = subcircuitPorts(c);
        if (sp) portsById.set(id, sp); else unknown.push(id);
        if (expand === 'full' && sp) {
          // 内联：内层器件/连线带 `实例id/` 前缀进平图；实例端口 ∪ 内层 IO 端口（在 net 阶段搭桥）
          const inner = (c.subcircuitGraph as { cells: DjsCellLike[] }).cells;
          walk(inner, id, depthGuard + 1);
          if (devices.length + links.length > GRAPH_CELL_CAP + GRAPH_LINK_CAP) {
            throw new GraphTooLarge(`图超帽：full 展开到「${id}」时总量破线（帽 cells ${GRAPH_CELL_CAP}／links ${GRAPH_LINK_CAP}）——⛔ 截断冒充全图；换 shallow/none 或收敛工程`);
          }
        }
        continue;
      }
      const sp = staticPorts(c);
      if (sp) portsById.set(id, sp); else unknown.push(id);
    }
  };
  walk(cells, '', 0);
  return { devices, links, subs, unknown, portsById };
}

/** 读数主入口：文本进、回包出（verdict 支也在内＝文案一颗主人；超帽抛 GraphTooLarge、词表外抛 GraphBadArgs）。 */
export function graphReadReply(path: string, bytes: number, text: string, opts: { expand?: unknown; include?: unknown }): Record<string, unknown> {
  const expand = (opts.expand === undefined ? 'shallow' : opts.expand) as (typeof EXPANDS)[number];
  if (!EXPANDS.includes(expand)) {
    throw new GraphBadArgs(`graph.read 的 expand 词表外：${JSON.stringify(opts.expand)}（只认 none/shallow/full，缺省 shallow）`);
  }
  let include: Set<string> | null = null;
  if (opts.include !== undefined) {
    if (!Array.isArray(opts.include) || opts.include.some((x) => !INCLUDES.includes(x as never))) {
      throw new GraphBadArgs(`graph.read 的 include 只收 ('cells'|'nets'|'ports')[] 子集（⛔ 串/散件）`);
    }
    include = new Set(opts.include.map(String));
  }

  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (e) {
    return verdictBranch(path, 'PARSE_ERROR', `JSON 解析失败：${String((e as Error)?.message || e).slice(0, 160)}`);
  }
  const cells = (parsed as { cells?: unknown })?.cells;
  if (!Array.isArray(cells)) return verdictBranch(path, 'PARSE_ERROR', '顶层没有 cells 数组');

  const rawDevices = (cells as DjsCellLike[]).filter((c) => c && typeof c === 'object' && !c.isLink);
  const rawLinks = (cells as DjsCellLike[]).filter((c) => c && typeof c === 'object' && c.isLink);
  if (rawDevices.length > GRAPH_CELL_CAP || rawLinks.length > GRAPH_LINK_CAP) {
    throw new GraphTooLarge(`图超帽：cells=${rawDevices.length}／links=${rawLinks.length}（帽 ${GRAPH_CELL_CAP}/${GRAPH_LINK_CAP}）——⛔ 截断冒充全图；分批读或先精简`);
  }

  const flat = flatten(cells as DjsCellLike[], expand);
  if (flat.devices.length > GRAPH_CELL_CAP || flat.links.length > GRAPH_LINK_CAP) {
    throw new GraphTooLarge(`图超帽（展开后）：cells=${flat.devices.length}／links=${flat.links.length}（帽 ${GRAPH_CELL_CAP}/${GRAPH_LINK_CAP}）`);
  }

  // ── 并查集建 net（djsVerilog 同款：IO 恒登记＋连线端点登记＋优先钉名） ──
  const keyOf = (id: string, port: string) => `${id}::${port}`;
  const u = new Union();
  const bitsByKey = new Map<string, number>();
  const ioDevs = flat.devices.filter((c) => c.type === 'Input' || c.type === 'Output');
  for (const c of ioDevs) {
    if (c.id === undefined) continue;
    const port = c.type === 'Input' ? 'out' : 'in';
    bitsByKey.set(keyOf(String(c.id), port), bitsOf(c));
  }
  for (const lk of flat.links) {
    const s = lk.source, t = lk.target;
    const sid = s?.id !== undefined ? String(s.id) : '';
    const tid = t?.id !== undefined ? String(t.id) : '';
    const sport = s?.port !== undefined ? String(s.port) : '';
    const tport = t?.port !== undefined ? String(t.port) : '';
    if (sid && tid && sport && tport) u.union(keyOf(sid, sport), keyOf(tid, tport));
    const b = Number(lk.bits) > 0 ? Number(lk.bits) : 1;
    const bump = (id: string, port: string) => {
      if (!id || !port) return;
      const k = keyOf(id, port);
      bitsByKey.set(k, Math.max(bitsByKey.get(k) || 1, b));
    };
    bump(sid, sport); bump(tid, tport);
  }
  // full 搭桥：实例端口 ∪ 内层 IO 端口（电学上同一颗节点）
  if (expand === 'full') {
    for (const sub of flat.subs) {
      const sp = flat.portsById.get(sub.instance);
      if (!sp) continue;
      const host = (flat.devices.find((d) => String(d.id) === sub.instance) as DjsCellLike);
      const inner = (host?.subcircuitGraph?.cells as DjsCellLike[]) ?? [];
      for (const p of inner) {
        if (!p || (p.type !== 'Input' && p.type !== 'Output')) continue;
        const pn = String(p.net || '').trim();
        if (!pn || p.id === undefined) continue;
        // 内 Input 的 out ＝实例入口侧；内 Output 的 in ＝实例出口侧
        const innerKey = keyOf(`${sub.instance}/${String(p.id)}`, p.type === 'Input' ? 'out' : 'in');
        bitsByKey.set(innerKey, Math.max(bitsByKey.get(innerKey) || 1, bitsOf(p)));
        u.union(keyOf(sub.instance, pn), innerKey);
      }
    }
  }

  const rootBits = new Map<string, number>();
  for (const [k, b] of bitsByKey) {
    const r = u.find(k);
    rootBits.set(r, Math.max(rootBits.get(r) || 1, b));
  }
  const rootName = new Map<string, string>();
  const ident = (raw: string): string => {
    let s = String(raw ?? '').trim().replace(/[^A-Za-z0-9_$]/g, '_');
    if (!s) s = 'net';
    if (/^[0-9]/.test(s)) s = `n_${s}`;
    return s;
  };
  const pinName = (c: DjsCellLike, fallback: string) => String(c.net || '').trim() || fallback;
  const nameGroup = (c: DjsCellLike, port: string, nm: string) => {
    if (c.id === undefined) return;
    const r = u.find(keyOf(String(c.id), port));
    if (!rootName.has(r)) rootName.set(r, ident(nm));
  };
  let autoIn = 0, autoOut = 0, autoNet = 0;
  // 钉名优先级：顶层 IO（sortedIO）→ 内层 IO（effOrder 遇序）→ 连线 netname → net_N
  for (const c of sortedIO(ioDevs.filter((c) => c.type === 'Input' && !String(c.id).includes('/')))) nameGroup(c, 'out', pinName(c, `in${++autoIn}`));
  for (const c of sortedIO(ioDevs.filter((c) => c.type === 'Output' && !String(c.id).includes('/')))) nameGroup(c, 'in', pinName(c, `out${++autoOut}`));
  for (const c of ioDevs.filter((c) => String(c.id).includes('/'))) {
    nameGroup(c, c.type === 'Input' ? 'out' : 'in', pinName(c, c.type === 'Input' ? `in${++autoIn}` : `out${++autoOut}`));
  }
  for (const lk of flat.links) {
    if (!lk.netname || lk.source?.id === undefined || lk.source.port === undefined) continue;
    const r = u.find(keyOf(String(lk.source.id), String(lk.source.port)));
    if (!rootName.has(r)) rootName.set(r, ident(String(lk.netname)));
  }
  for (const r of rootBits.keys()) if (!rootName.has(r)) rootName.set(r, `net_${++autoNet}`);

  const dirOf = (cell: string, port: string): 'in' | 'out' | null => {
    const ps = flat.portsById.get(cell);
    if (!ps) return null;
    return ps.find((p) => p.name === port)?.dir ?? null;
  };
  const nets: GraphNetOut[] = [];
  const byRoot = new Map<string, Array<{ cell: string; port: string }>>();
  for (const k of bitsByKey.keys()) {
    const r = u.find(k);
    const g = byRoot.get(r) ?? [];
    const [cell, port] = k.split('::');
    g.push({ cell, port });
    byRoot.set(r, g);
  }
  for (const [r, members] of byRoot) {
    nets.push({
      name: rootName.get(r)!,
      bits: rootBits.get(r) || 1,
      members,
      drivers: members.filter((m) => dirOf(m.cell, m.port) === 'out'),
    });
  }
  nets.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const cellsOut: GraphCellOut[] = flat.devices.map((c) => ({
    id: String(c.id ?? ''),
    type: String(c.type || ''),
    celltype: c.celltype !== undefined ? String(c.celltype) : null,
    bits: bitsOf(c),
    net: c.net !== undefined ? String(c.net) : null,
    label: c.label !== undefined ? String(c.label) : null,
    ports: flat.portsById.get(String(c.id ?? '')) ?? [],
  }));

  const counts = { cells: cellsOut.length, nets: nets.length, subcircuits: flat.subs.length };
  const basis = { path, bytes, parser: 'graphModel/1' };
  const out: Record<string, unknown> = { ok: true, path, bytes, basis };
  const withCells = !include || include.has('cells');
  const withPorts = !include || include.has('ports');
  if (withCells) out.cells = withPorts ? cellsOut : cellsOut.map((c) => ({ ...c, ports: undefined }));
  if (!include || include.has('nets')) out.nets = nets;
  out.subcircuits = flat.subs;
  out.unknownPorts = flat.unknown;
  // `total`＝顶层三段截前总颗数（**number**＝compile.hierarchy/project.doctor 同族——同名异型那条尺在册）；
  // 分段颗数进 note（截断时才说），⛔ 再塞一颗对象键。
  out.total = counts.cells + counts.nets + counts.subcircuits;
  out.truncated = false;

  // 回包帽 64KB：截最长顶层数组折半留头（len>1 才候选），旗标/note 先进包再量
  if (jsonBytes(out) > GRAPH_REPLY_CAP) {
    out.truncated = true;
    out.note = `按 64KB 帽截断（截前 cells=${counts.cells}/nets=${counts.nets}/subcircuits=${counts.subcircuits}/unknownPorts=${flat.unknown.length}——⛔ 把截断当全图；用 include/expand 收敛重打）`;
    for (;;) {
      const cand = ['cells', 'nets', 'subcircuits', 'unknownPorts']
        .map((k) => ({ k, a: out[k] as unknown[] | undefined }))
        .filter((x) => Array.isArray(x.a) && x.a!.length > 1);
      if (!cand.length) break;
      cand.sort((x, y) => y.a!.length - x.a!.length);
      (cand[0].a as unknown[]).splice(Math.ceil((cand[0].a as unknown[]).length / 2));
      if (jsonBytes(out) <= GRAPH_REPLY_CAP) break;
    }
  }
  return out;
}

/** verdict 支（ok:true 的读数形——与 res.parseFile/compile.hierarchy 同家族先例；BAD_EXT/NOT_FOUND/PARSE_ERROR 是**值**⛔ 是信封码）。 */
export function verdictBranch(path: string, verdict: 'NOT_FOUND' | 'BAD_EXT' | 'PARSE_ERROR', hint: string): Record<string, unknown> {
  return { path, verdict, hint };
}

/** JSON UTF-8 字节数＝`shared/utf8Len` 那颗主人（⛔ 第二把尺）。 */
function jsonBytes(v: unknown): number {
  return jsonUtf8Bytes(v);
}
