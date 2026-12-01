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
/**
 * 端口表行数帽（C5·R517）：n 元门扇入与 Mux 行数的**建造期**上限。原先自认「回包 64KB
 * 帽负责带 flag 截断」是假的——那顶帽在端口表建成之后才量（graphReadReply），垃圾档
 * （inputs=1e9、sel=63）在建造期就烧穿（2^1000=Infinity 循环不终止/先 OOM）。帽只咬
 * 垃圾档（真实 Mux sel ≤12、门扇入远小于 4096），合法电路零影响；两翼同值
 * （protocol.rs graph_static_ports 同名帽）。
 */
export const GRAPH_PORT_ROWS_CAP = 4096;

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
  // 词表扩展（§4.1）读的器件参数（存盘白名单 sandboxSerialize.DEVICE_PARAM_KEYS 内的字段）
  polarity?: unknown; constant?: unknown; no_data?: unknown;
  extend?: unknown; groups?: unknown; slice?: unknown;
  abits?: unknown; rdports?: unknown; wrports?: unknown;
  default_input?: unknown;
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

/**
 * digitaljs 的 BusGroup/BusUngroup 把 `groups` 当**每组位宽的数组**用
 * （`groups.entries()` 取 [下标, 位宽]、`groups.length` 算高度）。历史代码按
 * Map 处理，于是：①Map 没有 `.length` → 原生高度 NaN（joint 报
 * `<rect> attribute height: Expected length, "NaN"`）；②存档写成
 * `Array.from(map.entries())` 的「[下标,位宽] 对」数组，回转给 digitaljs 后
 * `bits += [0,4]` → NaN，且合线器端口整个错掉。
 * 这里把三种历史形状统一成 digitaljs 原生的位宽数组。
 * 原主在 src/lib/deviceParams.ts（构造期对称往返）；词表扩展（§4）后 shared 与
 * src 两头都吃 ⇒ 搬到 shared 做唯一主人，deviceParams re-export 保 API。
 */
export function normalizeGroups(g: unknown): number[] | undefined {
  if (g == null) return undefined;
  if (g instanceof Map) return Array.from(g.values()).map(Number);
  if (Array.isArray(g)) {
    // 「[下标, 位宽] 对」数组（旧存档）→ 取位宽
    if (g.length && g.every((e) => Array.isArray(e) && e.length === 2 && Number.isFinite(Number(e[1])))) {
      return g.map((e) => Number((e as [unknown, unknown])[1]));
    }
    return g.map(Number);
  }
  return undefined;
}

/** 静态端口词表（器件类型 → 端口表）。`null`＝词表外/动态支（调用方接 Subcircuit 嵌图或进 unknownPorts）。
 *  Annotation＝词表内的纯注释盒：空端口且⛔ 算未知。
 *  覆盖面＝沙盒元件库全集（sandboxCatalog 类型清单）：沙盒存盘不归一化类型名（spawnCell 显式传
 *  type、serialize 直落 c.get('type')），落什么读什么。端口名/方向/位宽/发射顺序照抄上游
 *  digitaljs@0.14.2 cells/*.mjs 的 initialize（设计稿 §4.1 规格表）。
 *  设计约束：graphDrc 的 known 判据拿裸 {type} 探针调这里 ⇒ 每个分支只凭 type 缺省就能出非 null 表。 */
export function staticPorts(c: DjsCellLike): GraphPort[] | null {
  const t = String(c.type || '');
  const b = bitsOf(c);
  /** 正整数兜底：参数丢/写坏退 dflt（⛔ NaN 进表——下游拿 bits 参与位宽比对）。 */
  const pos = (v: unknown, dflt: number): number => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : dflt;
  };
  /** bits 对象子键（Mux/Arith/FSM 的 bits 是对象，bitsOf 只认数字）：写坏退 dflt。 */
  const bk = (v: unknown, key: string, dflt: number): number =>
    pos((v as Record<string, unknown> | undefined | null)?.[key], dflt);
  /** 键在场检查（上游 `'x' in polarity` 族：值 0/1 都发端口，只看 presence）。 */
  const has = (o: unknown, k: string): boolean =>
    typeof o === 'object' && o !== null && Object.prototype.hasOwnProperty.call(o, k);
  const pol = (typeof c.polarity === 'object' && c.polarity !== null ? c.polarity : {}) as Record<string, unknown>;
  switch (t) {
    // —— IO 引脚与交互终端（io.mjs）：Button/NumEntry≡Input、Lamp/NumDisplay≡Output（沙盒 spawnCell
    //    显式传 type ⇒ 存盘保留字面名）；Display7 恒 in 口、bits 缺省 8（display7.mjs:21/64）；
    //    Clock 端口硬编码恒 1 位（io.mjs:456-458），存盘的 bits 字段不参与端口位宽 ——
    case 'Input':
    case 'Button':
    case 'NumEntry': return [{ name: 'out', dir: 'out', bits: b }];
    case 'Output':
    case 'Lamp': return [{ name: 'in', dir: 'in', bits: b }];
    case 'NumDisplay': return [{ name: 'in', dir: 'in', bits: b }];
    case 'Display7': return [{ name: 'in', dir: 'in', bits: pos(c.bits, 8) }];
    case 'Clock': return [{ name: 'out', dir: 'out', bits: 1 }];
    case 'Constant': {
      // io.mjs:399-400：位数＝常量串长度（构造期定端口；spawnCell 的 Constant 不带 bits 字段）
      const s = typeof c.constant === 'string' ? c.constant : '';
      return [{ name: 'out', dir: 'out', bits: s ? s.length : b }];
    }
    case 'Not': return [{ name: 'in', dir: 'in', bits: b }, { name: 'out', dir: 'out', bits: b }];
    case 'And': case 'Or': case 'Xor': case 'Nand': case 'Nor': case 'Xnor': {
      // C5·R517：扇入吃建造期行数帽——inputs=1e9 的垃圾档原先直进循环（烧资源）。
      const n = Number(c.inputs) > 0 ? Math.min(Math.floor(Number(c.inputs)), GRAPH_PORT_ROWS_CAP) : 2;
      const ps: GraphPort[] = [];
      for (let i = 1; i <= n; i++) ps.push({ name: `in${i}`, dir: 'in', bits: b });
      ps.push({ name: 'out', dir: 'out', bits: b });
      return ps;
    }
    case 'Dff': {
      // dff.mjs:29-73：序＝in（no_data 时去）→out→ain+aload→clk→set→clr→srst→arst→en；
      // polarity 键 presence 发口（值 0/1 只影响有效电平）；set/clr 是 bits 宽、其余控制口 1 位。
      // polarity 缺省 {} ⇒ 素 Dff＝in/out 两口（透明锁存形态，黄金档 reg_chain/dff_loop 就是这形态）。
      const ps: GraphPort[] = [];
      if (!c.no_data) ps.push({ name: 'in', dir: 'in', bits: b });
      ps.push({ name: 'out', dir: 'out', bits: b });
      if (has(pol, 'aload')) {
        ps.push({ name: 'ain', dir: 'in', bits: b });
        ps.push({ name: 'aload', dir: 'in', bits: 1 });
      }
      if (has(pol, 'clock')) ps.push({ name: 'clk', dir: 'in', bits: 1 });
      if (has(pol, 'set')) ps.push({ name: 'set', dir: 'in', bits: b });
      if (has(pol, 'clr')) ps.push({ name: 'clr', dir: 'in', bits: b });
      if (has(pol, 'srst')) ps.push({ name: 'srst', dir: 'in', bits: 1 });
      if (has(pol, 'arst')) ps.push({ name: 'arst', dir: 'in', bits: 1 });
      if (has(pol, 'enable')) ps.push({ name: 'en', dir: 'in', bits: 1 });
      return ps;
    }
    case 'Mux': case 'Mux1Hot': case 'MuxSparse': {
      // mux.mjs:32-59：序＝sel→out→in0..inN（out 在 ins 前）；out 位宽吃 bits.in；
      // 行数：Mux=2^sel、Mux1Hot=sel+1、MuxSparse=inputs.length＋(default_input?1:0)。
      // ⛔ 帽（C5·R517）：行数在建造期吃 GRAPH_PORT_ROWS_CAP——原先注记「回包 64KB 帽负责
      // 带 flag 截断」是假的：那顶帽在端口表建成之后才量，sel=63 的 2^63 行在建造期就烧穿
      // （两翼同形）。帽只咬垃圾档（真实 Mux sel ≤12）；截断后由回包帽带 truncated 旗兜底。
      const selw = bk(c.bits, 'sel', 1);
      const inw = bk(c.bits, 'in', 1);
      const rows = Math.min(
        t === 'Mux' ? 2 ** selw
          : t === 'Mux1Hot' ? selw + 1
          : (Array.isArray(c.inputs) ? c.inputs.length : 0) + (c.default_input === true ? 1 : 0),
        GRAPH_PORT_ROWS_CAP);
      const ps: GraphPort[] = [{ name: 'sel', dir: 'in', bits: selw }, { name: 'out', dir: 'out', bits: inw }];
      for (let i = 0; i < rows; i++) ps.push({ name: `in${i}`, dir: 'in', bits: inw });
      return ps;
    }
    case 'Negation':
    case 'UnaryPlus': {
      // arith.mjs：Arith11 族，bits 是 {in,out} 对象（spawnCell 同形）
      return [
        { name: 'in', dir: 'in', bits: bk(c.bits, 'in', b) },
        { name: 'out', dir: 'out', bits: bk(c.bits, 'out', b) },
      ];
    }
    case 'Addition': case 'Subtraction': case 'Multiplication': case 'Division':
    case 'Modulo': case 'Power':
    case 'ShiftLeft': case 'ShiftRight': {
      // arith.mjs：Arith21/Shift 族，bits 是 {in1,in2,out} 对象
      return [
        { name: 'in1', dir: 'in', bits: bk(c.bits, 'in1', b) },
        { name: 'in2', dir: 'in', bits: bk(c.bits, 'in2', b) },
        { name: 'out', dir: 'out', bits: bk(c.bits, 'out', b) },
      ];
    }
    case 'Eq': case 'Ne': case 'Lt': case 'Le': case 'Gt': case 'Ge': {
      // arith.mjs：比较器 bits={in1,in2}（in1/in2 等宽）、out 恒 1 位
      return [
        { name: 'in1', dir: 'in', bits: bk(c.bits, 'in1', b) },
        { name: 'in2', dir: 'in', bits: bk(c.bits, 'in2', b) },
        { name: 'out', dir: 'out', bits: 1 },
      ];
    }
    case 'AndReduce': case 'NandReduce': case 'OrReduce': case 'NorReduce':
    case 'XorReduce': case 'XnorReduce':
      // gates.mjs:142-155：归约门 in(bits)/out(1)
      return [{ name: 'in', dir: 'in', bits: b }, { name: 'out', dir: 'out', bits: 1 }];
    case 'Repeater':
      // gates.mjs：Gate11 同宽直通
      return [{ name: 'in', dir: 'in', bits: b }, { name: 'out', dir: 'out', bits: b }];
    case 'ZeroExtend': case 'SignExtend': {
      // bus.mjs:7-46：BitExtend in=extend.input、out=extend.output（缺省 {input:1,output:1}）
      const ex = (typeof c.extend === 'object' && c.extend !== null ? c.extend : { input: 1, output: 1 }) as Record<string, unknown>;
      return [
        { name: 'in', dir: 'in', bits: pos(ex.input, 1) },
        { name: 'out', dir: 'out', bits: pos(ex.output, 1) },
      ];
    }
    case 'BusSlice': {
      // bus.mjs:78-108：in=slice.total、out=slice.count（缺省 {first:0,count:1,total:2}）
      const sl = (typeof c.slice === 'object' && c.slice !== null ? c.slice : { first: 0, count: 1, total: 2 }) as Record<string, unknown>;
      return [
        { name: 'in', dir: 'in', bits: pos(sl.total, 2) },
        { name: 'out', dir: 'out', bits: pos(sl.count, 1) },
      ];
    }
    case 'BusGroup':
    case 'BusUngroup': {
      // bus.mjs:114-175：BusRegroup 按 groups 逐组发 in0../out0..，再发合线对端（Σ 位宽）；groups 缺省 [1]
      const gs = normalizeGroups(c.groups) ?? [1];
      const side = t === 'BusGroup' ? 'in' : 'out';
      const sum = gs.reduce((a, x) => a + pos(x, 1), 0);
      const ps: GraphPort[] = [];
      gs.forEach((w, i) => ps.push({ name: `${side}${i}`, dir: side, bits: pos(w, 1) }));
      ps.push({ name: side === 'in' ? 'out' : 'in', dir: side === 'in' ? 'out' : 'in', bits: pos(sum, gs.length) });
      return ps;
    }
    case 'Memory': {
      // memory.mjs:34-89：rd 先 wr 后、口名 rd0/wr0 起；可选口看键 presence（*_polarity 在不在）。
      // rd 口序＝addr→data→srst→arst→en→clk；wr 口序＝data→addr→en(no_bit_enable?1:字宽)→clk。
      // rdports/wrports 缺省 []（纯组合 ROM/无写口形态仍 known）。
      const w = pos(c.bits, 1);
      const aw = pos(c.abits, 1);
      const ps: GraphPort[] = [];
      (Array.isArray(c.rdports) ? c.rdports : []).forEach((p, i) => {
        const n = `rd${i}`;
        ps.push({ name: `${n}addr`, dir: 'in', bits: aw });
        ps.push({ name: `${n}data`, dir: 'out', bits: w });
        if (has(p, 'srst_polarity')) ps.push({ name: `${n}srst`, dir: 'in', bits: 1 });
        if (has(p, 'arst_polarity')) ps.push({ name: `${n}arst`, dir: 'in', bits: 1 });
        if (has(p, 'enable_polarity')) ps.push({ name: `${n}en`, dir: 'in', bits: 1 });
        if (has(p, 'clock_polarity')) ps.push({ name: `${n}clk`, dir: 'in', bits: 1 });
      });
      (Array.isArray(c.wrports) ? c.wrports : []).forEach((p, i) => {
        const n = `wr${i}`;
        ps.push({ name: `${n}data`, dir: 'in', bits: w });
        ps.push({ name: `${n}addr`, dir: 'in', bits: aw });
        if (has(p, 'enable_polarity')) ps.push({ name: `${n}en`, dir: 'in', bits: has(p, 'no_bit_enable') ? 1 : w });
        if (has(p, 'clock_polarity')) ps.push({ name: `${n}clk`, dir: 'in', bits: 1 });
      });
      return ps;
    }
    case 'FSM': {
      // fsm.mjs:37-42：固定四口 in(bits.in)/clk(1)/arst(1)/out(bits.out)——arst 无条件（polarity.arst 可缺）
      return [
        { name: 'in', dir: 'in', bits: bk(c.bits, 'in', 1) },
        { name: 'clk', dir: 'in', bits: 1 },
        { name: 'arst', dir: 'in', bits: 1 },
        { name: 'out', dir: 'out', bits: bk(c.bits, 'out', 1) },
      ];
    }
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
            throw new GraphTooLarge(`图超帽：full 展开到「${id}」时总量破线（帽 cells ${GRAPH_CELL_CAP}／links ${GRAPH_LINK_CAP}）——不会拿截断冒充全图；换 shallow/none 或收敛工程`);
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

/** 读数主入口：文本进、回包出（verdict 支也在内＝文案一颗主人；超帽抛 GraphTooLarge、词表外抛 GraphBadArgs）。
 *  opts.envelopeCap（R488 内部选项，缺省 true＝回包 64KB 截断照旧）：false＝**模型层**免截——
 *  与 Rust 侧层拆同构（protocol.rs 的 graph_model_json＝完整模型层无帽，帽只在 graph_read_reply
 *  回信层）；graph.expr 内核传 false 拿完整模型（它自己另有 expr 输出帽拒单，⛔ 截断冒充全表达式）。
 *  ⛔ 对外工具面不暴露该选项（arm 层不透传）。 */
export function graphReadReply(path: string, bytes: number, text: string, opts: { expand?: unknown; include?: unknown; envelopeCap?: boolean; sha256?: string }): Record<string, unknown> {
  const expand = (opts.expand === undefined ? 'shallow' : opts.expand) as (typeof EXPANDS)[number];
  if (!EXPANDS.includes(expand)) {
    throw new GraphBadArgs(`graph.read 的 expand 词表外：${JSON.stringify(opts.expand)}（只认 none/shallow/full，缺省 shallow）`);
  }
  let include: Set<string> | null = null;
  if (opts.include !== undefined) {
    if (!Array.isArray(opts.include) || opts.include.some((x) => !INCLUDES.includes(x as never))) {
      throw new GraphBadArgs(`graph.read 的 include 只收 ('cells'|'nets'|'ports')[] 子集（不收串/散件）`);
    }
    include = new Set(opts.include.map(String));
  }

  let parsed: unknown;
  // R642：BOM 剥除＝本仓五先例（apiGrants/graphDrc/graphHierarchy/graphImpact/verilogParse.normalize）
  // 与 Rust 侧同病位群（protocol.rs 5315/5649/5927 trim_start '\u{feff}'）的纪律；主闸漏剥＝
  // Windows 记事本存出的 .djs（UTF-8 带 BOM）被假 PARSE_ERROR 拦死＝graph 全族（read/drc/cone/
  // paths/loops/hierarchy/impact/expr/timing/cdc 皆吃本闸）集体阵亡。
  try { parsed = JSON.parse(text.replace(/^﻿/, '')); } catch (e) {
    return verdictBranch(path, 'PARSE_ERROR', `JSON 解析失败：${String((e as Error)?.message || e).slice(0, 160)}`);
  }
  const cells = (parsed as { cells?: unknown })?.cells;
  if (!Array.isArray(cells)) return verdictBranch(path, 'PARSE_ERROR', '顶层没有 cells 数组');

  const rawDevices = (cells as DjsCellLike[]).filter((c) => c && typeof c === 'object' && !c.isLink);
  const rawLinks = (cells as DjsCellLike[]).filter((c) => c && typeof c === 'object' && c.isLink);
  if (rawDevices.length > GRAPH_CELL_CAP || rawLinks.length > GRAPH_LINK_CAP) {
    throw new GraphTooLarge(`图超帽：cells=${rawDevices.length}／links=${rawLinks.length}（帽 ${GRAPH_CELL_CAP}/${GRAPH_LINK_CAP}）——不会拿截断冒充全图；分批读或先精简`);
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
  const basis = { path, bytes, parser: 'graphModel/1', ...(opts.sha256 === undefined ? {} : { sha256: opts.sha256 }) };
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
  // （envelopeCap:false＝模型层免截——见函数头注）
  if (opts.envelopeCap !== false && jsonBytes(out) > GRAPH_REPLY_CAP) {
    out.truncated = true;
    out.note = `按 64KB 帽截断（截前 cells=${counts.cells}/nets=${counts.nets}/subcircuits=${counts.subcircuits}/unknownPorts=${flat.unknown.length}——别把截断当全图；用 include/expand 收敛重打）`;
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
