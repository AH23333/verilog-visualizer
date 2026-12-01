// ─────────────────────────────────────────────────────────────────────────────
// graph.expr 的纯函数内核（设计稿 GRAPH_EXPR_MCP_DESIGN_2026-11-14 §3）——两壳同一颗主人：
// 扩展壳 toolsDomain.ts 的 graph.expr handler 与桌面 Rust 镜像（protocol.rs graph_expr_reply）
// 都吃这份语义；成对判据＝shared/graphExprFixtures.json（vitest graphExpr.test.ts ×
// cargo graph_expr_fixture_parity 各吃一遍）。
//
// 三件套（§3.1）：
//  · exprLines：每颗被驱动的 net 一行（叶子＝net 名，旁注＝`  // cN:Type`）；黑盒族
//    （DFF/DLATCH/FSM/MEMRD/MEMWR/MUX 多行/SEXT/SUB/UNKNOWN）内联短编号 cN；Annotation＝整行注释。
//  · cellMap：cN ↔ 真实 cell id/type/celltype/label（锥收窄下只收被引颗，cN 编号恒按全模型序）。
//  · omissions：dangling/multiDriver/undriven/unknownPorts/unconnectedOut 五计数（判据与
//    graph.drc 同源；全模型口径——outputs 锥收窄下仍报全局）。
//
// 语义要点（改一边不改另一边＝两头各红一头）：
//  · 模型层＝graphReadReply({envelopeCap:false})——**完整模型无 64KB 截断**（与 Rust 侧层拆
//    同构：graph_model_json＝完整模型层无帽，帽只在回信层）；本工具自己的输出超
//    GRAPH_REPLY_CAP＝拒单带实测字节数（⛔ 截断冒充全表达式，§3.3），提示用 outputs 收窄。
//  · 器件参数（constant/initial/propagation/slice/words…）与 links 直读 .djs 原文
//    （graphReadReply 不交回参数层）——full 时按 flatten 同款 `实例/内层` 前缀递归
//    （递归条件镜像：expand==='full' 且 subcircuitPorts 非 null，⛔ 第二份展开语义）。
//  · 未连接的输出口不发行（进 unconnectedOut 计数）；输入侧 `?` 占位保留。
//  · 上游语义锚（digitaljs@0.14.2）：Mux selw=1 三目＝`sel ? in1 : in0`（mux.mjs muxInput
//    i=>i、out=data['in'+i]——sel=1 选 in1）；BusGroup out＝concat(in0,in1,…)（in0=MSB）；
//    BusUngroup 逐 out 口＝LSB-first 累加切片（bus.mjs operation pos 从 0 累加）；BusSlice
//    out＝in[first+count-1:first]（count=1→in[first]）；Constant 字面量＝djsVerilog L246-247
//    同源三行（不跨档导 helper——生成器打包链简单＋Rust 侧反正要镜像）；Clock half-period＝
//    propagation（io.mjs 缺省 100）。
//  · 行序＝cells 回包序（全模型序）；Rust 镜像同序。
// ─────────────────────────────────────────────────────────────────────────────

import { graphReadReply, GraphBadArgs, GraphTooLarge, GRAPH_REPLY_CAP, DjsCellLike, subcircuitPorts } from './graphModel';
import { jsonUtf8Bytes } from './utf8Len';

const EXPANDS = ['none', 'shallow', 'full'] as const;

/** caveats 固定文案（文案闸：vitest 断言逐字在场——删一字即红）。 */
export const EXPR_CAVEATS: string[] = [
  'expr 是 .djs 的第五种投影（assign 链三件套：表达式体＋cellMap＋omissions），回答「这电路算什么」——结构/锥/病/时序各有正主（graph.read/cone/drc/timingShape），别当全图读数用',
  '粒度＝整线向量（一驱动口一行，不逐位展开）——总线上逐位驱动差异（splitter 位宽方案/slice-gap 病族）不分辨，逐位病走 graph.drc',
  '黑盒族（DFF/DLATCH/FSM/MEMRD/MEMWR/MUX 多行/SEXT/SUB/UNKNOWN）是割点不是展开——Subcircuit 内联走 expand:full，其余黑盒的内部语义不在本工具射程',
  'Memory 只报端口行与配置注（words/abits/bits）——存储内容不会吐出，看内容走画布 MemoryView',
  'omissions 是全模型口径计数（outputs 锥收窄下仍报全局），判据与 graph.drc 同源：dangling＝连线端点缺失、multiDriver＝同一目标口多线、undriven＝有负载无驱动；unknownPorts＝词表外如实、unconnectedOut＝端口表在册口未接线',
];

interface PortLite { name: string; dir: 'in' | 'out'; bits: number }
interface CellLite { id: string; type: string; celltype: string | null; bits: number; net: string | null; label: string | null; ports: PortLite[] }
interface NetLite { name: string; bits: number; members: Array<{ cell: string; port: string }>; drivers: Array<{ cell: string; port: string }> }
interface LineRec { text: string; driven: string | null; cell: string; deps: string[] }
interface LinkRec { srcId?: string; srcPort?: string; tgtId?: string; tgtPort?: string }

/** IO 族不发行（输入＝自由变量叶子、输出＝观测点——net 名即接口）；Annotation 在词表内但走整行注释支。 */
const IO_SKIP = new Set(['Input', 'Button', 'NumEntry', 'Output', 'Lamp', 'NumDisplay', 'Display7']);

const OPS: Record<string, string> = { And: '&', Or: '|', Xor: '^' };
const NEG_OPS: Record<string, string> = { Nand: '&', Nor: '|', Xnor: '^' };
const AR2: Record<string, string> = { Addition: '+', Subtraction: '-', Multiplication: '*', Division: '/', Modulo: '%', Power: '**', ShiftLeft: '<<', ShiftRight: '>>' };
const CMP: Record<string, string> = { Eq: '==', Ne: '!=', Lt: '<', Le: '<=', Gt: '>', Ge: '>=' };
const RED: Record<string, string> = { AndReduce: '&', NandReduce: '~&', OrReduce: '|', NorReduce: '~|', XorReduce: '^', XnorReduce: '~^' };

/**
 * `graph.expr` 内核。参数：{path, outputs?: string[]（按输出锥收窄）, expand?: none|shallow|full（缺省 shallow）}。
 * 返回 {ok, path, basis, expand, outputs?, cone?, exprLines, cellMap, omissions, counts, truncated, caveats}；
 * verdict 支透传；expand/outputs 词表外抛 GraphBadArgs；表达式输出超 64KB 抛 GraphTooLarge（⛔ 截断）。
 */
export function exprReply(path: string, bytes: number, text: string, args: { expand?: unknown; outputs?: unknown }): Record<string, unknown> {
  // expand 先验（报 graph.expr 名）再透传——词表一颗主人
  const expand = (args.expand === undefined ? 'shallow' : args.expand) as (typeof EXPANDS)[number];
  if (!EXPANDS.includes(expand)) {
    throw new GraphBadArgs(`graph.expr 的 expand 词表外：${JSON.stringify(args.expand)}（只认 none/shallow/full，缺省 shallow）`);
  }
  let outputs: string[] | null = null;
  if (args.outputs !== undefined) {
    if (!Array.isArray(args.outputs) || args.outputs.some((o) => typeof o !== 'string')) {
      throw new GraphBadArgs('graph.expr 的 outputs 要是 net 名数组（本图 net 名走 graph.read 的 nets[].name）');
    }
    if (!(args.outputs as string[]).length) {
      throw new GraphBadArgs('graph.expr 的 outputs 给了空数组——要收窄就给 net 名，不收窄就别带这键');
    }
    outputs = [...(args.outputs as string[])];
  }

  // 完整模型层（envelopeCap:false＝免 64KB 截断——本工具输出另有拒单帽）
  const reply = graphReadReply(path, bytes, text, { expand, envelopeCap: false });
  const cells = (reply as { cells?: CellLite[] }).cells;
  if (!Array.isArray(cells)) return reply;   // verdict 支（PARSE_ERROR）原样透传
  const nets = ((reply as { nets?: NetLite[] }).nets) ?? [];
  const unknownPorts = ((reply as { unknownPorts?: string[] }).unknownPorts) ?? [];

  // ── net 名 ↔ 端口键索引 ──
  const netOf = new Map<string, string>();
  for (const n of nets) for (const m of n.members) netOf.set(`${m.cell}::${m.port}`, n.name);

  // ── 参数层＋links 直读原文（full 按 flatten 同款前缀递归——递归条件镜像，⛔ 第二份展开语义） ──
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return reply; }   // 不可达（上游已过同一 parse）——防御
  const rawCells = ((parsed as { cells?: unknown })?.cells);
  const params = new Map<string, DjsCellLike>();
  const links: LinkRec[] = [];
  const walk = (list: DjsCellLike[], chain: string): void => {
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      if (c.isLink) {
        const pre = (e: { id?: unknown; port?: unknown } | undefined) =>
          (e && e.id !== undefined && chain ? { ...e, id: `${chain}/${String(e.id)}` } : e);
        const s = pre(c.source), t = pre(c.target);
        links.push({
          srcId: s?.id === undefined ? undefined : String(s.id),
          srcPort: s?.port === undefined ? undefined : String(s.port),
          tgtId: t?.id === undefined ? undefined : String(t.id),
          tgtPort: t?.port === undefined ? undefined : String(t.port),
        });
        continue;
      }
      const rawId = String(c.id ?? '');
      const id = chain ? `${chain}/${rawId}` : rawId;
      params.set(id, chain ? { ...c, id } : c);
      if (String(c.type || '') === 'Subcircuit' && expand === 'full' && subcircuitPorts(c)) {
        const inner = c.subcircuitGraph?.cells;
        if (Array.isArray(inner)) walk(inner, id);
      }
    }
  };
  walk(Array.isArray(rawCells) ? rawCells as DjsCellLike[] : [], '');

  // ── 逐器件发行（行序＝cells 回包序） ──
  const lines: LineRec[] = [];
  const emit = (t: string, driven: string | null, cell: string, deps: string[]): void => { lines.push({ text: t, driven, cell, deps }); };
  const posInt = (v: unknown, dflt: number): number => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? n : dflt;
  };

  for (let ci = 0; ci < cells.length; ci++) {
    const cell = cells[ci];
    const id = cell.id;
    const cN = `c${ci + 1}`;
    const t = String(cell.type || '');
    const raw = params.get(id);
    if (IO_SKIP.has(t)) continue;
    const ps = cell.ports ?? [];
    const inPs = ps.filter((p) => p.dir === 'in');
    const outPs = ps.filter((p) => p.dir === 'out');
    const netAt = (port: string): string | null => netOf.get(`${id}::${port}`) ?? null;
    const sn = (x: string | null): string => (x === null ? '?' : x);
    const ann = (extra?: string): string => `  // ${cN}:${t}${extra ? ' ' + extra : ''}`;
    const inNets = inPs.map((p) => netAt(p.name));
    const args = inNets.map(sn);
    const outNet = outPs.length ? netAt(outPs[0].name) : null;

    if (t === 'Annotation') {
      emit(`// ${cN}:Annotation ${cell.label ?? ''}`.trimEnd(), null, cN, []);
      continue;
    }
    if (t === 'Clock') {
      if (outNet === null) continue;   // 未连接输出口不发行（进 unconnectedOut）
      const p = posInt((raw as { propagation?: unknown } | undefined)?.propagation, 100);
      emit(`${outNet} = CLK[${cN}]${ann(`half-period=${p}ms`)}`, outNet, cN, []);
      continue;
    }
    if (t === 'Constant') {
      if (outNet === null) continue;
      // djsVerilog L246-247 同源三行（⛔ 跨档导 helper——Rust 侧反正要镜像）
      const cv = String((raw as { constant?: unknown } | undefined)?.constant ?? '0').replace(/[^01xXzZ]/g, '') || '0';
      emit(`${outNet} = ${cv.length}'b${cv}${ann()}`, outNet, cN, []);
      continue;
    }
    if (OPS[t] || NEG_OPS[t]) {
      if (outNet === null) continue;
      const op = OPS[t] ?? NEG_OPS[t];
      const body = op === NEG_OPS[t] ? `~(${args.join(' ' + op + ' ')})` : args.join(' ' + op + ' ');
      emit(`${outNet} = ${body}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'Not') {
      if (outNet === null) continue;
      emit(`${outNet} = ~${args[0] ?? '?'}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (AR2[t]) {
      if (outNet === null) continue;
      emit(`${outNet} = ${args[0] ?? '?'} ${AR2[t]} ${args[1] ?? '?'}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (CMP[t]) {
      if (outNet === null) continue;
      emit(`${outNet} = (${args[0] ?? '?'} ${CMP[t]} ${args[1] ?? '?'})${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'Negation' || t === 'UnaryPlus') {
      if (outNet === null) continue;
      emit(`${outNet} = ${t === 'Negation' ? '-' : '+'}${args[0] ?? '?'}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (RED[t]) {
      if (outNet === null) continue;
      emit(`${outNet} = ${RED[t]}${args[0] ?? '?'}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'Repeater') {
      if (outNet === null) continue;
      emit(`${outNet} = ${args[0] ?? '?'}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'ZeroExtend') {
      if (outNet === null) continue;
      const pad = Math.max(0, (outPs[0]?.bits ?? 1) - (inPs[0]?.bits ?? 1));
      emit(`${outNet} = {${pad}'b0, ${args[0] ?? '?'}}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'SignExtend') {
      if (outNet === null) continue;
      emit(`${outNet} = SEXT[${cN}: ${inPs[0]?.bits ?? 1}>${outPs[0]?.bits ?? 1}](${args[0] ?? '?'})${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'BusSlice') {
      if (outNet === null) continue;
      const sl = (typeof (raw as { slice?: unknown } | undefined)?.slice === 'object' && (raw as { slice?: unknown }).slice !== null ? (raw as { slice: Record<string, unknown> }).slice : {}) as Record<string, unknown>;
      const nf = Math.floor(Number(sl.first));
      const first = Number.isFinite(nf) && nf >= 0 ? nf : 0;
      const count = posInt(sl.count, outPs[0]?.bits ?? 1);
      const body = count <= 1 ? `${args[0] ?? '?'}[${first}]` : `${args[0] ?? '?'}[${first + count - 1}:${first}]`;
      emit(`${outNet} = ${body}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'BusGroup') {
      if (outNet === null) continue;
      emit(`${outNet} = {${args.join(', ')}}${ann()}`, outNet, cN, inNets.filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'BusUngroup') {
      // LSB-first 累加（bus.mjs operation：pos 从 0 累加 groups[k]）——out0＝in[gbits0-1:0]
      const inNet = netAt('in');
      let lo = 0;
      for (const op of outPs) {
        const g = posInt(op.bits, 1);
        const on = netAt(op.name);
        if (on !== null) {
          const body = g <= 1 ? `${sn(inNet)}[${lo}]` : `${sn(inNet)}[${lo + g - 1}:${lo}]`;
          emit(`${on} = ${body}${ann()}`, on, cN, inNet === null ? [] : [inNet]);
        }
        lo += g;
      }
      continue;
    }
    if (t === 'Mux' || t === 'Mux1Hot' || t === 'MuxSparse') {
      if (outNet === null) continue;
      const selNet = netAt('sel');
      const selw = ps.find((p) => p.name === 'sel')?.bits ?? 1;
      const rows = inPs.filter((p) => p.name !== 'sel');
      const rowNets = rows.map((p) => netAt(p.name));
      if (t === 'Mux' && selw === 1 && rows.length === 2) {
        // mux.mjs muxInput: i => i（sel=1 选 in1）——selw=1 三目＝sel ? in1 : in0
        emit(`${outNet} = ${sn(selNet)} ? ${sn(rowNets[1])} : ${sn(rowNets[0])}${ann()}`, outNet, cN,
          [selNet, ...rowNets].filter((x): x is string => x !== null));
      } else {
        emit(`${outNet} = MUX[${cN}:${selw}](${sn(selNet)}, ${rowNets.map(sn).join(', ')})${ann()}`, outNet, cN,
          [selNet, ...rowNets].filter((x): x is string => x !== null));
      }
      continue;
    }
    if (t === 'Dff') {
      if (outNet === null) continue;
      const hasClk = ps.some((p) => p.name === 'clk');
      const d = netAt('in');
      const clk = hasClk ? netAt('clk') : null;
      const extras: string[] = [];
      const extraNets: string[] = [];
      for (const p of inPs) {
        if (p.name === 'in' || p.name === 'clk') continue;
        const nv = netAt(p.name);
        extras.push(`${p.name}=${sn(nv)}`);
        if (nv !== null) extraNets.push(nv);
      }
      const head = hasClk ? `DFF[${cN}](${sn(clk)}, ${sn(d)}` : `DLATCH[${cN}](${sn(d)}`;
      const initial = (raw as { initial?: unknown } | undefined)?.initial;
      const initNote = initial === undefined ? '' : ` initial=${String(initial)}`;
      emit(`${outNet} = ${head}${extras.length ? `; ${extras.join(', ')}` : ''})${ann(initNote)}`, outNet, cN,
        [d, clk, ...extraNets].filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'FSM') {
      if (outNet === null) continue;
      const fi = netAt('in'), fc = netAt('clk'), fa = netAt('arst');
      emit(`${outNet} = FSM[${cN}](${sn(fi)}, ${sn(fc)}, ${sn(fa)})${ann()}`, outNet, cN,
        [fi, fc, fa].filter((x): x is string => x !== null));
      continue;
    }
    if (t === 'Memory') {
      // 配置注（words/abits/bits）附首行旁注；无任何 rd/wr 口⇒裸 MEM 行（端口表空＝unconnectedOut 无从计它，⛔ 静默丢）
      const mem = (raw ?? {}) as Record<string, unknown>;
      const wn = Math.floor(Number(mem.words));
      const an = Math.floor(Number(mem.abits));
      const cfg = `words=${Number.isFinite(wn) && wn > 0 ? wn : '?'} abits=${Number.isFinite(an) && an > 0 ? an : '?'} bits=${Math.max(1, Math.floor(Number(cell.bits)) || 1)}`;
      let noteAttached = false;
      const attach = (): string => { const s = noteAttached ? ann() : ann(cfg); noteAttached = true; return s; };
      const rd = new Map<string, Map<string, string | null>>();
      const wr = new Map<string, Map<string, string | null>>();
      for (const p of ps) {
        const mm = /^(rd|wr)([0-9]+)(.*)$/.exec(p.name);
        if (!mm) continue;
        const bucket = mm[1] === 'rd' ? rd : wr;
        const kk = mm[1] + mm[2];
        if (!bucket.has(kk)) bucket.set(kk, new Map());
        bucket.get(kk)!.set(mm[3], netAt(p.name));
      }
      let emitted = false;
      for (const [kk, portMap] of [...rd.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const data = portMap.get('data') ?? null;
        if (data === null) continue;   // 未连接输出口不发行
        const addr = portMap.get('addr') ?? null;
        const extras: string[] = [];
        const depNets: string[] = [];
        for (const key of ['en', 'srst', 'arst', 'clk']) {
          if (!portMap.has(key)) continue;
          const nv = portMap.get(key)!;
          extras.push(`${key}=${sn(nv)}`);
          if (nv !== null) depNets.push(nv);
        }
        const main = sn(addr);
        emit(`${data} = MEMRD[${cN}:${kk}](${main}${extras.length ? `; ${extras.join(', ')}` : ''})${attach()}`,
          data, cN, [addr, ...depNets].filter((x): x is string => x !== null));
        emitted = true;
      }
      for (const [kk, portMap] of [...wr.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const data = portMap.get('data') ?? null;
        const addr = portMap.get('addr') ?? null;
        const extras: string[] = [];
        const depNets: string[] = [];
        for (const key of ['en', 'clk']) {
          if (!portMap.has(key)) continue;
          const nv = portMap.get(key)!;
          extras.push(`${key}=${sn(nv)}`);
          if (nv !== null) depNets.push(nv);
        }
        emit(`MEMWR[${cN}:${kk}](data=${sn(data)}, addr=${sn(addr)}${extras.length ? `; ${extras.join(', ')}` : ''})${attach()}`,
          null, cN, [data, addr, ...depNets].filter((x): x is string => x !== null));
        emitted = true;
      }
      if (!emitted) emit(`MEM[${cN}]()${ann(cfg)}`, null, cN, []);
      continue;
    }
    if (t === 'Subcircuit') {
      if (expand === 'full' && ps.length > 0) continue;   // 内层 `实例/内层` 前缀颗已覆同 net，宿主不发行（仍进 cellMap）
      if (ps.length === 0) {
        // none／推不出端口⇒UNKNOWN 支（unknownPorts 在册如实）——往下落 default
      } else {
        const namedArgs = inPs.map((p, i) => `${p.name}=${args[i]}`);
        const inRef = inNets.filter((x): x is string => x !== null);
        for (const op of outPs) {
          const on = netAt(op.name);
          if (on === null) continue;
          emit(`${on} = SUB[${cN}: ${cell.celltype || '?'}](${namedArgs.join(', ')})${ann()}`, on, cN, inRef);
        }
        continue;
      }
    }
    // UNKNOWN（词表外／Subcircuit 无端口表）：从 links 端点重构口（link source＝驱动口、target＝负载口）——
    // driver 口出 LHS 行、无 driver 出副作用行、无 net 出裸行（⛔ 静默丢）。
    {
      const drvPorts: string[] = [];
      const loadPorts: string[] = [];
      const seen = new Set<string>();
      for (const lk of links) {
        if (lk.srcId === id && lk.srcPort !== undefined && !seen.has(`d:${lk.srcPort}`)) { seen.add(`d:${lk.srcPort}`); drvPorts.push(lk.srcPort); }
        if (lk.tgtId === id && lk.tgtPort !== undefined && !seen.has(`l:${lk.tgtPort}`)) { seen.add(`l:${lk.tgtPort}`); loadPorts.push(lk.tgtPort); }
      }
      const loadNets = loadPorts.map((p) => netAt(p));
      const loadArgs = loadNets.map(sn).join(', ');
      if (!drvPorts.length && !loadPorts.length) {
        emit(`UNKNOWN[${cN}: ${t}]()${ann()}`, null, cN, []);
      } else if (!drvPorts.length) {
        emit(`UNKNOWN[${cN}: ${t}](${loadArgs})${ann()}`, null, cN, loadNets.filter((x): x is string => x !== null));
      } else {
        for (const dp of drvPorts) {
          const dn = netAt(dp);
          if (dn === null) continue;   // 未连接驱动口不发行（端口不在表＝unconnectedOut 不计，但 links 在场即口在——跳过行即可见）
          emit(`${dn} = UNKNOWN[${cN}: ${t}](${loadArgs})${ann()}`, dn, cN, loadNets.filter((x): x is string => x !== null));
        }
      }
      continue;
    }
  }

  // ── omissions（全模型口径；判据与 graph.drc 同源） ──
  const known = new Set(cells.map((c) => c.id));
  let dangling = 0;
  const byTarget = new Map<string, number>();
  for (const lk of links) {
    const bad = lk.srcId === undefined || lk.srcPort === undefined || lk.tgtId === undefined || lk.tgtPort === undefined;
    if (bad) { dangling++; continue; }
    if (known.has(lk.srcId!) && known.has(lk.tgtId!)) {
      const key = `${lk.tgtId}::${lk.tgtPort}`;
      byTarget.set(key, (byTarget.get(key) ?? 0) + 1);
    }
  }
  let multiDriver = 0;
  for (const v of byTarget.values()) if (v > 1) multiDriver++;
  const undriven = nets.filter((n) => n.members.length > 0 && n.drivers.length === 0).length;
  let unconnectedOut = 0;
  for (const cell of cells) {
    for (const p of cell.ports ?? []) {
      if (p.dir === 'out' && !netOf.has(`${cell.id}::${p.name}`)) unconnectedOut++;
    }
  }
  const omissions = {
    dangling,
    multiDriver,
    undriven,
    unknownPorts: unknownPorts.length,
    unconnectedOut,
  };

  // ── outputs 锥收窄（定点迭代：行 driven∈cone ⇒ kept，deps 并入；副作用行随同 cell kept 行保） ──
  let cone: { roots: string[]; kept: number; dropped: number } | null = null;
  let kept = new Array<boolean>(lines.length).fill(true);
  if (outputs) {
    const valid = new Set(nets.map((n) => n.name));
    const badNames = outputs.filter((o) => !valid.has(o));
    if (badNames.length) {
      throw new GraphBadArgs(`graph.expr 的 outputs 里 ${badNames.map((b) => JSON.stringify(b)).join(',')} 不是本图的 net（有效名（前 30）：${[...valid].slice(0, 30).join(', ')}）`);
    }
    const coneNets = new Set<string>(outputs);
    kept = new Array<boolean>(lines.length).fill(false);
    let progress = true;
    while (progress) {
      progress = false;
      for (let i = 0; i < lines.length; i++) {
        if (kept[i]) continue;
        const ln = lines[i];
        if (ln.driven !== null && coneNets.has(ln.driven)) {
          kept[i] = true;
          progress = true;
          for (const d of ln.deps) coneNets.add(d);
        }
      }
    }
    for (let i = 0; i < lines.length; i++) {
      if (kept[i] || lines[i].driven !== null) continue;
      if (lines.some((l, j) => kept[j] && l.cell === lines[i].cell)) kept[i] = true;
    }
    const keptCount = kept.filter(Boolean).length;
    cone = { roots: [...outputs], kept: keptCount, dropped: lines.length - keptCount };
  }

  const exprLines = lines.filter((_, i) => kept[i]).map((l) => l.text);
  // cellMap：无锥＝全模型颗；锥收窄下只收被引颗（cN 编号恒按全模型序，与 exprLines 旁注可互查）
  const referenced = new Set(lines.filter((_, i) => kept[i]).map((l) => l.cell));
  const cellMap: Array<{ c: string; id: string; type: string; celltype: string | null; label: string | null }> = [];
  for (let i = 0; i < cells.length; i++) {
    if (outputs !== null && !referenced.has(`c${i + 1}`)) continue;
    const cm = cells[i];
    cellMap.push({ c: `c${i + 1}`, id: cm.id, type: cm.type, celltype: cm.celltype, label: cm.label });
  }

  const out: Record<string, unknown> = {
    ok: true,
    path,
    basis: { path, bytes, parser: 'graph.read+expr/1' },
    expand,
  };
  if (outputs) { out.outputs = [...outputs]; out.cone = cone; }
  out.exprLines = exprLines;
  out.cellMap = cellMap;
  out.omissions = omissions;
  out.counts = { cells: cells.length, nets: nets.length, lines: exprLines.length };
  out.truncated = false;
  out.caveats = EXPR_CAVEATS;

  // 表达式输出拒单帽（⛔ 截断冒充全表达式——§3.3）：超 64KB 带实测字节数拒单，提示 outputs 收窄
  const total = jsonUtf8Bytes(out);
  if (total > GRAPH_REPLY_CAP) {
    throw new GraphTooLarge(`表达式回包超帽：实测 ${total} 字节 > 帽 ${GRAPH_REPLY_CAP}（不会拿截断冒充全表达式）——用 outputs 收窄输出锥或分层再打`);
  }
  return out;
}
