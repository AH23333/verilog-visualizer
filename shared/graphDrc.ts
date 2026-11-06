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

/** 七条连线层规则的英文枚举（schema 与回包 rule 键同一份词表）。 */
export const DRC_RULES = [
  'dangling-wire',   // 悬空连线端点（source/target 缺 id 或 port）
  'dead-link',       // 指向已删部件（端点 cell id 不在图支）
  'missing-port',    // 端口不存在（cell 在、端口表已知、该 port 不在其中）
  'self-loop',       // 自环（source.id === target.id）
  'bad-direction',   // 方向非法（source 端非 out／target 端非 in）
  'width-mismatch',  // 位宽不匹配（两端端口 bits 不等）
  'multi-driver',    // 多驱动（同一 target 端口被多条连线驱动）
] as const;
export type DrcRule = (typeof DRC_RULES)[number];

export interface DrcIssue {
  rule: DrcRule;
  severity: 'error' | 'warn';
  where: { link: string; cell?: string; port?: string };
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
      continue;   // 端点缺＝后面六条无从判（画布版同款 continue）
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

  const counts: Record<string, number> = {};
  for (const r of wanted) counts[r] = 0;
  for (const i of issues) counts[i.rule] = (counts[i.rule] ?? 0) + 1;

  return {
    ok: true, path, issues,
    counts,
    total: issues.length,
    basis: { path, bytes, parser: 'graph.read+drc-links/1' },
    caveats: [
      '七条连线层规则移植自画布 runCanvasDrc（同判定、载体＝.djs 原文 links）',
      '词表外 cell（unknownPorts 在册）的端点不做 missing-port/bad-direction/width-mismatch 判定——「推不出」⛔ 报成「你错了」',
      'net 层五规则（undriven-input/unused-output/subcircuit-port-gap/slice-gap/param-sanity）在 P1-1b——本回包不含',
    ],
  };
}
