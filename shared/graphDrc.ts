/**
 * `shared/graphDrc.ts` —— graph.drc 内核正本（设计稿 §3.2：P1-1a＝七条连线层规则的文件域移植）。
 *
 * 与画布版的关系：判定与 `src/lib/sandboxDrc.ts::runCanvasDrc` 逐条同构（悬空/指向已删/端口不存在/自环/
 * 方向非法/位宽不匹配/多驱动），载体不同——画布版吃 joint paper（活模型），这颗吃 .djs 原文 JSON。
 *
 * 读法纪律（⛔ 第二份解析语义）：
 *  · **devices/端口表/unknownPorts 吃 graph.read 图支**（graphModel 是唯一解析主人——端口推导词表/
 *    Subcircuit 嵌图推端口只有一份）；
 *  · **links 直读原文**：图支把 Wire 全并进 nets（links 段不交回），而悬空/指向已删/自环的料只在
 *    Wire 颗的原始 source/target 里——直读只挑 `isLink` 颗的 id/source.id/source.port/target.id/
 *    target.port 五个字段（数据读取，⛔ 推导）。防漂移尺＝tests/unit/graphDrc.test.ts 的对拍格
 *    （直读端点集 ⇔ 图支 nets members 的覆盖关系，注入一颗坏端点必真红）。
 *
 * 词表外 cell（unknownPorts 在册的颗）：missing-port/bad-direction/width-mismatch 三条吃端口表——
 * 端口推不出的 cell 对这三条**豁免**（⛔ 把「我不知道」报成「你错了」；caveats 写明）。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_drc_reply`；
 * 成对判据＝`shared/graphDrcFixtures.json`（TS 现跑生成，生成器住 tests/.tmp-mcp-audit）。
 */

import { graphReadReply, GraphBadArgs, staticPorts } from './graphModel';

/** 十二条规则的英文枚举（schema 与回包 rule 键同一份词表）——七条连线层（P1-1a）＋五条文件域新规则（P1-1b）。 */
export const DRC_RULES = [
  'dangling-wire',   // 悬空连线端点（source/target 缺 id 或 port）
  'dead-link',       // 指向已删部件（端点 cell id 不在图支）
  'missing-port',    // 端口不存在（cell 在、端口表已知、该 port 不在其中）
  'self-loop',       // 自环（source.id === target.id）
  'bad-direction',   // 方向非法（source 端非 out／target 端非 in）
  'width-mismatch',  // 位宽不匹配（两端端口 bits 不等）
  'multi-driver',    // 多驱动（同一 target 端口被多条连线驱动）
  'undriven-input',  // net 无驱动（drivers 空而负载在——Input/Constant 未接线的 out 不进 nets，天然不误报）
  'unused-output',   // net 无负载（members 全 driver——驱动的信号没人用）
  'subcircuit-port-gap',  // 子电路定义端口表有而实例连接表缺（接了定义外的 port＝missing-port 已管，不重复报）
  'slice-gap',       // 同总线 BusSlice 族的切片覆盖对账（未覆盖/重叠区间——重叠对读合法，报它给「想切满」的人看）
  'param-sanity',    // 参数自相矛盾（extend 输入>输出／groups 和≠bits／Memory words>2^abits）
] as const;
export type DrcRule = (typeof DRC_RULES)[number];

export interface DrcIssue {
  rule: DrcRule;
  severity: 'error' | 'warn';
  where: { link?: string; cell?: string; port?: string; net?: string };
  msg: string;
}

interface LinkRec {
  id: string;
  srcId?: string; srcPort?: string;
  tgtId?: string; tgtPort?: string;
}

/** 直读 links（数据读取：isLink 颗的五个字段原样抽出，⛔ 推导）。PARSE_ERROR 由图支先拦住。 */
function readLinks(text: string): LinkRec[] {
  const doc = JSON.parse(text.replace(/^﻿/, '')) as { cells?: unknown };
  const cells = Array.isArray(doc.cells) ? doc.cells : [];
  const out: LinkRec[] = [];
  for (const c of cells as Array<Record<string, unknown>>) {
    if (!c || typeof c !== 'object' || !c.isLink) continue;
    const s = (c.source ?? {}) as Record<string, unknown>;
    const t = (c.target ?? {}) as Record<string, unknown>;
    out.push({
      id: String(c.id ?? ''),
      srcId: s.id === undefined ? undefined : String(s.id),
      srcPort: s.port === undefined ? undefined : String(s.port),
      tgtId: t.id === undefined ? undefined : String(t.id),
      tgtPort: t.port === undefined ? undefined : String(t.port),
    });
  }
  return out;
}

/** 直读器件参数（P1-1b 的 param-sanity/slice-gap 吃——图支不交回参数字段，直读与 links 同族：
 *  数据读取⛔ 推导；CTOR_PARAM_KEYS 词表＝deviceParams.ts 那份，这里只读其中五颗的原文形状）。 */
interface DeviceRec {
  id: string; type: string; bits: number; net?: string;
  slice?: { first: number; count: number; total: number };
  groups?: unknown; extend?: { input?: unknown; output?: unknown };
  words?: unknown; abits?: unknown;
}
function readDevices(text: string): DeviceRec[] {
  const doc = JSON.parse(text.replace(/^﻿/, '')) as { cells?: unknown };
  const cells = Array.isArray(doc.cells) ? doc.cells : [];
  const out: DeviceRec[] = [];
  for (const c of cells as Array<Record<string, unknown>>) {
    if (!c || typeof c !== 'object' || c.isLink) continue;
    const sl = c.slice as { first?: unknown; count?: unknown; total?: unknown } | undefined;
    out.push({
      id: String(c.id ?? ''),
      type: String(c.type ?? ''),
      bits: Number.isFinite(Number(c.bits)) && Number(c.bits) > 0 ? Math.floor(Number(c.bits)) : 1,
      net: c.net === undefined ? undefined : String(c.net),
      slice: sl && Number.isFinite(Number(sl.first)) && Number.isFinite(Number(sl.count)) && Number.isFinite(Number(sl.total))
        ? { first: Math.floor(Number(sl.first)), count: Math.floor(Number(sl.count)), total: Math.floor(Number(sl.total)) } : undefined,
      groups: c.groups,
      extend: c.extend as DeviceRec['extend'],
      words: c.words,
      abits: c.abits,
    });
  }
  return out;
}

/** BusGroup/BusUngroup 的 groups 归一（deviceParams.normalizeGroups 同式三形状；⛔ 第二份写法⇒同式照抄）。 */
function normalizeGroupsLite(g: unknown): number[] | undefined {
  if (g == null) return undefined;
  if (Array.isArray(g)) {
    if (g.length && g.every((e) => Array.isArray(e) && e.length === 2 && Number.isFinite(Number(e[1])))) {
      return g.map((e) => Number((e as [unknown, unknown])[1]));
    }
    return g.map(Number);
  }
  return undefined;
}

/** 布尔位图里「等于 val 的连续段」收成 "[a-b]"/"[a]" 串列（slice-gap 的区间报告）。 */
function rangeRuns(bits: boolean[], val: boolean): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] !== val) { i++; continue; }
    let j = i;
    while (j + 1 < bits.length && bits[j + 1] === val) j++;
    out.push(i === j ? `[${i}]` : `[${i}-${j}]`);
    i = j + 1;
  }
  return out;
}

interface PortLite { name: string; dir: 'in' | 'out'; bits: number }
interface CellLite { id: string; type: string; ports?: PortLite[] }

/**
 * `graph.drc` 内核（P1-1a：七条连线层）。参数：{path, rules?: string[]（缺省全七条；词表外名 BAD_ARGS 点名）}。
 * 返回 {ok, path, issues, counts, total, basis, caveats}；verdict 支透传。
 */
export function drcReply(path: string, bytes: number, text: string, args: { rules?: unknown }): Record<string, unknown> {
  const reply = graphReadReply(path, bytes, text, { expand: 'shallow' });
  const cells = (reply as { cells?: CellLite[] }).cells;
  if (!Array.isArray(cells)) return reply;   // verdict 支（PARSE_ERROR/BAD_EXT/NOT_FOUND）原样透传

  // rules 子集过滤（词表外名当场拒——⛔ 静默当全跑）
  let wanted: ReadonlySet<string> = new Set(DRC_RULES);
  if (args.rules !== undefined) {
    if (!Array.isArray(args.rules) || args.rules.some((r) => typeof r !== 'string')) {
      throw new GraphBadArgs(`graph.drc 的 rules 要是规则名数组（词表＝${DRC_RULES.join('/')}）`);
    }
    const bad = (args.rules as string[]).filter((r) => !(DRC_RULES as readonly string[]).includes(r));
    if (bad.length) {
      throw new GraphBadArgs(`graph.drc 的 rules 里 ${bad.map((b) => JSON.stringify(b)).join(',')} 不在词表（${DRC_RULES.join('/')}）`);
    }
    wanted = new Set(args.rules as string[]);
  }

  const links = readLinks(text);
  const portOf = new Map<string, Map<string, PortLite>>();
  for (const c of cells) {
    portOf.set(c.id, new Map((c.ports ?? []).map((p) => [p.name, p as PortLite])));
  }
  const known = new Set(cells.map((c) => c.id));
  const typeOf = new Map(cells.map((c) => [c.id, c.type]));
  // 端口表已知＝词表内类型（staticPorts 非 null——含 Annotation 的「确定空表」，它被连线指着**该**报
  // missing-port）；Subcircuit ＝嵌图推得出端口才算知（推不出＝词表外同款豁免）。
  const portTableKnown = (id: string) => {
    const ty = typeOf.get(id);
    if (ty === undefined) return false;
    if (ty === 'Subcircuit') return (portOf.get(id)?.size ?? 0) > 0;
    return staticPorts({ type: ty }) !== null;
  };

  const issues: DrcIssue[] = [];
  const byTarget = new Map<string, string[]>();
  for (const lk of links) {
    const dangling = lk.srcId === undefined || lk.srcPort === undefined || lk.tgtId === undefined || lk.tgtPort === undefined;
    const sc = lk.srcId !== undefined && known.has(lk.srcId);
    const tc = lk.tgtId !== undefined && known.has(lk.tgtId);
    // 多驱动记账口径与画布版同（悬空/死链不记账）且**与 wanted 无关**——子集跑与全跑同数
    // （⛔ 同一颗电路两跑得两数＝判据自相矛盾；生成器子集案抓到过一回）。
    if (!dangling && sc && tc) {
      const key = `${lk.tgtId}::${lk.tgtPort}`;
      const arr = byTarget.get(key);
      if (arr) arr.push(lk.id); else byTarget.set(key, [lk.id]);
    }
    if (wanted.has('dangling-wire') && dangling) {
      issues.push({ rule: 'dangling-wire', severity: 'error', where: { link: lk.id }, msg: `悬空连线：端点未接在端口上（${lk.id}）` });
      // §7-8 收口：dangling 后⛔ 整条 continue 吞同链 dead-link——端点缺只挡住端口级六条，
      // cell 级「另一端指向已删件」仍可判（只对**存在的 id** 判，缺的那端无从判＝不误报）。
      const srcDead = lk.srcId !== undefined && !sc;
      const tgtDead = lk.tgtId !== undefined && !tc;
      if (wanted.has('dead-link') && (srcDead || tgtDead)) {
        issues.push({ rule: 'dead-link', severity: 'error', where: { link: lk.id, cell: srcDead ? lk.srcId : lk.tgtId }, msg: `连线指向已删除的部件（${srcDead ? lk.srcId : lk.tgtId}）` });
      }
      continue;   // 端口级六条仍无从判（dead-link 已在分支内补判）
    }
    if (wanted.has('dead-link') && (!sc || !tc)) {
      issues.push({ rule: 'dead-link', severity: 'error', where: { link: lk.id, cell: !sc ? lk.srcId : lk.tgtId }, msg: `连线指向已删除的部件（${!sc ? lk.srcId : lk.tgtId}）` });
      continue;
    }
    const sp = portOf.get(lk.srcId!)?.get(lk.srcPort!);
    const tp = portOf.get(lk.tgtId!)?.get(lk.tgtPort!);
    // missing-port：只在端口表已知的 cell 上判（词表外豁免——unknownPorts 在册如实交代）
    if (wanted.has('missing-port')) {
      const srcKnown = portTableKnown(lk.srcId!);
      const tgtKnown = portTableKnown(lk.tgtId!);
      if ((srcKnown && !sp) || (tgtKnown && !tp)) {
        const which = srcKnown && !sp ? { cell: lk.srcId!, port: lk.srcPort! } : { cell: lk.tgtId!, port: lk.tgtPort! };
        issues.push({ rule: 'missing-port', severity: 'error', where: { link: lk.id, ...which }, msg: `连线端口不存在：${which.cell}.${which.port}` });
        // ⛔ continue（画布版同款：端口不存在与自环/方向/位宽⛔ 互斥，能判的照判）
      }
    }
    if (wanted.has('self-loop') && lk.srcId === lk.tgtId) {
      issues.push({ rule: 'self-loop', severity: 'error', where: { link: lk.id, cell: lk.srcId }, msg: `自环连线（${lk.srcId} 连到自己）` });
    }
    if (wanted.has('bad-direction') && sp && tp && (sp.dir !== 'out' || tp.dir !== 'in')) {
      issues.push({ rule: 'bad-direction', severity: 'error', where: { link: lk.id }, msg: `方向非法：${lk.srcId}.${lk.srcPort}（${sp.dir}） → ${lk.tgtId}.${lk.tgtPort}（${tp.dir}）——必须 输出 → 输入` });
    }
    if (wanted.has('width-mismatch') && sp && tp && (sp.bits ?? 1) !== (tp.bits ?? 1)) {
      issues.push({ rule: 'width-mismatch', severity: 'error', where: { link: lk.id }, msg: `位宽不匹配：${lk.srcId}.${lk.srcPort}（${sp.bits ?? 1} 位） → ${lk.tgtId}.${lk.tgtPort}（${tp.bits ?? 1} 位）` });
    }
  }
  if (wanted.has('multi-driver')) {
    for (const [key, ids] of byTarget) {
      if (ids.length > 1) {
        const [cell, port] = key.split('::');
        for (const id of ids) {
          issues.push({ rule: 'multi-driver', severity: 'error', where: { link: id, cell, port }, msg: `多驱动冲突：${cell}.${port} 被 ${ids.length} 条线同时驱动` });
        }
      }
    }
  }

  /* ── P1-1b：五条文件域新规则（net 层吃图支 nets；参数族直读原文器件颗） ── */
  const nets = ((reply as { nets?: Array<{ name: string; members: Array<{ cell: string; port: string }>; drivers: Array<{ cell: string; port: string }> }> }).nets) ?? [];
  const devices = readDevices(text);

  if (wanted.has('undriven-input')) {
    for (const n of nets) {
      if (n.drivers.length > 0 || n.members.length === 0) continue;
      issues.push({
        rule: 'undriven-input', severity: 'warn', where: { net: n.name },
        msg: `net「${n.name}」没有驱动源（负载：${n.members.map((m) => `${m.cell}.${m.port}`).join('、')}）——若它是故意悬空的测试点，这条可以不理`,
      });
    }
  }
  if (wanted.has('unused-output')) {
    for (const n of nets) {
      if (n.drivers.length === 0) continue;
      const loads = n.members.filter((m) => !n.drivers.some((d) => d.cell === m.cell && d.port === m.port));
      if (loads.length > 0) continue;
      issues.push({
        rule: 'unused-output', severity: 'warn', where: { net: n.name },
        msg: `net「${n.name}」只有驱动没有负载（驱动：${n.drivers.map((d) => `${d.cell}.${d.port}`).join('、')}）——信号推出去没人读`,
      });
    }
  }
  if (wanted.has('subcircuit-port-gap')) {
    // 定义端口表（图支 Subcircuit.ports）里没被任何 link 接上的颗＝覆盖缺口（接定义外的＝missing-port 已管）
    const usedPorts = new Set<string>();
    for (const lk of links) {
      if (lk.srcId !== undefined && lk.srcPort !== undefined) usedPorts.add(`${lk.srcId}::${lk.srcPort}`);
      if (lk.tgtId !== undefined && lk.tgtPort !== undefined) usedPorts.add(`${lk.tgtId}::${lk.tgtPort}`);
    }
    for (const c of cells) {
      if (c.type !== 'Subcircuit') continue;
      for (const p of c.ports ?? []) {
        if (usedPorts.has(`${c.id}::${p.name}`)) continue;
        issues.push({
          rule: 'subcircuit-port-gap', severity: 'warn', where: { cell: c.id, port: p.name },
          msg: `子电路 ${c.id} 的端口「${p.name}」定义里有、实例上没接线——定义与连接表对不齐`,
        });
      }
    }
  }
  if (wanted.has('slice-gap')) {
    // 同源族＝in 端口落在同一颗 net 的 BusSlice 群；区间 [first, first+count) 对 [0,total) 求并
    const sliceNetOf = new Map<string, string>();   // sliceId → net
    // R481/#223：只收**负载端（in）**成员——旧形遍历全部 members 后写覆盖，
    // BusSlice 的 in/out 都在 nets 里时分组键可能落 out net（次序依赖）：
    // 同源异出的切片被拆家（漏报 gap）、异源同出的并家（误报）。与 buildCombGraph
    // 的 loads 判据同形（driver＝out 端，其余＝负载）；先到先得，⛔ 次序抖动。
    for (const n of nets) {
      const drivers = new Set((n.drivers ?? []).map((d) => `${d.cell}\u0000${d.port}`));
      for (const m of n.members) {
        if (drivers.has(`${m.cell}\u0000${m.port}`)) continue;
        if (!sliceNetOf.has(m.cell)) sliceNetOf.set(m.cell, n.name);
      }
    }
    const fam = new Map<string, DeviceRec[]>();     // net → BusSlice 族
    for (const d of devices) {
      if (d.type !== 'BusSlice' || !d.slice) continue;
      const net = sliceNetOf.get(d.id);
      if (!net) continue;
      const arr = fam.get(net); if (arr) arr.push(d); else fam.set(net, [d]);
    }
    for (const [net, members] of fam) {
      const total = Math.max(...members.map((m) => m.slice!.total));
      const covered = new Array<boolean>(total).fill(false);
      const overlapped = new Array<boolean>(total).fill(false);
      for (const m of members) {
        for (let i = m.slice!.first; i < m.slice!.first + m.slice!.count && i < total; i++) {
          if (covered[i]) overlapped[i] = true;
          covered[i] = true;
        }
      }
      const gaps = rangeRuns(covered, false);
      const overlaps = rangeRuns(overlapped, true);
      if (gaps.length || overlaps.length) {
        issues.push({
          rule: 'slice-gap', severity: 'warn', where: { net },
          msg: `总线「${net}」（${total} 位）的切片覆盖不齐：${gaps.length ? `未覆盖 ${gaps.join('、')}` : ''}${gaps.length && overlaps.length ? '；' : ''}${overlaps.length ? `重叠 ${overlaps.join('、')}` : ''}（重叠对读合法——报它是给「想切满」的人看的）`,
        });
      }
    }
  }
  if (wanted.has('param-sanity')) {
    for (const d of devices) {
      if ((d.type === 'ZeroExtend' || d.type === 'SignExtend') && d.extend) {
        const i = Number(d.extend.input), o = Number(d.extend.output);
        if (Number.isFinite(i) && Number.isFinite(o) && i > o) {
          issues.push({ rule: 'param-sanity', severity: 'error', where: { cell: d.id }, msg: `${d.type} ${d.id} 的 extend 输入 ${i} 位 > 输出 ${o} 位——扩展只能由窄到宽` });
        }
      }
      if ((d.type === 'BusGroup' || d.type === 'BusUngroup') && d.groups !== undefined) {
        const gs = normalizeGroupsLite(d.groups);
        if (gs && gs.some((g) => !Number.isFinite(g))) {
          issues.push({ rule: 'param-sanity', severity: 'error', where: { cell: d.id }, msg: `${d.type} ${d.id} 的 groups 里有读不出数的项` });
        } else if (gs) {
          const sum = gs.reduce((a, b) => a + b, 0);
          if (sum !== d.bits) {
            issues.push({ rule: 'param-sanity', severity: 'error', where: { cell: d.id }, msg: `${d.type} ${d.id} 的 groups 和 ${sum} ≠ 位宽 ${d.bits}——分段拼不满整条总线` });
          }
        }
      }
      if (d.type === 'Memory' && d.words !== undefined && d.abits !== undefined) {
        const w = Number(d.words), a = Number(d.abits);
        if (Number.isFinite(w) && Number.isFinite(a) && a >= 0 && w > 2 ** a) {
          issues.push({ rule: 'param-sanity', severity: 'error', where: { cell: d.id }, msg: `Memory ${d.id} 的 words=${w} > 2^abits（2^${a}=${2 ** a}）——地址线数不到那么多字` });
        }
      }
    }
  }

  const counts: Record<string, number> = {};
  for (const r of wanted) counts[r] = 0;
  for (const i of issues) counts[i.rule] = (counts[i.rule] ?? 0) + 1;

  return {
    ok: true, path, issues,
    counts,
    total: issues.length,
    basis: { path, bytes, parser: 'graph.read+drc/2' },
    caveats: [
      '七条连线层规则移植自画布 runCanvasDrc（同判定、载体＝.djs 原文 links）',
      '词表外 cell（unknownPorts 在册）的端点不做 missing-port/bad-direction/width-mismatch 判定——「推不出」不能报成「你错了」',
      'undriven-input/unused-output/subcircuit-port-gap/slice-gap 都是 warn——测试点故意悬空/输出故意不读/切片重叠对读合法，这些可能是故意的；param-sanity 是 error（参数自相矛盾没有合法读法）',
    ],
  };
}
