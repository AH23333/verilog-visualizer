/**
 * `shared/graphHierarchy.ts` —— graph.hierarchy 内核正本（设计稿 §3.3／内核稿 §6：.djs 侧层次树）。
 *
 * 与 compile.hierarchy 互补不重复：那颗吃 .v 源码级实例树；这颗吃 .djs 的 Subcircuit 嵌图，
 * BFS 递归展开成平表（chain 拼 `父/实例`，与 compile.hierarchy 的 chain 词表对齐）。
 *
 * 读法纪律（与 graphDrc 同族）：
 *  · **原文直读** Subcircuit 嵌图树（subcircuitGraph.cells——图支不交回嵌图原文，层次的料只在原文里；
 *    数据读取⛔ 推导：defSource＝嵌图在场即 inline、缺席即 binding，cellsInside＝嵌图非 link 颗数）；
 *  · **shadowNets 的「同组」判定吃 graph.read full 展开图支**（并查集只有一份主人——实例端口 ∪ 内层
 *    IO 的搭桥语义在 graphModel，⛔ 这里再写第二份）。同名 IO 标签落在不同并查集组 ⇒ 「同名≠相连」
 *    （.djs 的 netname 是局部标签）；真相连的同名（经实例端口接上＝同组）不报。
 *
 * defSource:'binding'（外引部件、档内无嵌图）：单文件内核读不到绑定表⇒cellsInside 记 -1 如实缺
 * （⛔ 编 0——「没有」与「读不到」两回事）。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_hierarchy_reply`；
 * 成对判据＝`shared/graphHierarchyFixtures.json`（TS 现跑生成，生成器住 tests/.tmp-mcp-audit）。
 */

import { graphReadReply, GraphBadArgs, GraphTooLarge, GRAPH_CELL_CAP, GRAPH_LINK_CAP, GRAPH_REPLY_CAP } from './graphModel';
import { jsonUtf8Bytes } from './utf8Len';   // 量长只许这一颗主人（byteUnits ②：⛔ 第二份 Buffer.byteLength 抄本）

/** 层次深度安全帽（设计稿 §3.3；depth 参数词表 1..8，帽外 BAD_ARGS）。 */
export const HIER_DEPTH_CAP = 8;

export interface HierRow {
  chain: string;           // 父/实例 全链（顶层实例＝自身 id）
  instance: string;        // 实例 id（不带链）
  celltype: string;
  defSource: 'inline' | 'binding';
  depth: number;           // 顶层＝1
  cellsInside: number;     // 嵌图非 link 颗数；binding＝-1（读不到，如实缺）
}
export interface ShadowNet { name: string; scopes: string[]; note: string }

interface DjsCell { id?: unknown; type?: unknown; celltype?: unknown; net?: unknown; isLink?: unknown; subcircuitGraph?: { cells?: unknown } }

/** 原文 cells 树直读（数据读取：只挑 id/type/celltype/net/subcircuitGraph.cells，⛔ 推导）。 */
function readCellTree(text: string): DjsCell[] {
  const doc = JSON.parse(text.replace(/^﻿/, '')) as { cells?: unknown };
  return (Array.isArray(doc.cells) ? doc.cells : []) as DjsCell[];
}

/**
 * `graph.hierarchy` 内核。参数：{path, depth?:number（1..8，缺省 8；帽外 BAD_ARGS）, reportShadowNets?:boolean（缺省 false）}。
 * 返回 {ok, entry, depthCap, flat, instanceCount, shadowNets?, total, truncated, basis, caveats, +note?}；verdict 支透传。
 */
export function hierarchyReply(path: string, bytes: number, text: string, args: { depth?: unknown; reportShadowNets?: unknown }): Record<string, unknown> {
  let depthCap = HIER_DEPTH_CAP;
  if (args.depth !== undefined) {
    const d = Number(args.depth);
    if (!Number.isInteger(d) || d < 1 || d > HIER_DEPTH_CAP) {
      throw new GraphBadArgs(`graph.hierarchy 的 depth 词表外：${JSON.stringify(args.depth)}（只收 1..${HIER_DEPTH_CAP} 的整数，缺省 ${HIER_DEPTH_CAP}）`);
    }
    depthCap = d;
  }
  if (args.reportShadowNets !== undefined && typeof args.reportShadowNets !== 'boolean') {
    throw new GraphBadArgs(`graph.hierarchy 的 reportShadowNets 只收 boolean（缺省 false）`);
  }
  const wantShadow = args.reportShadowNets === true;

  // shadow 判定/超帽守卫吃 full 展开图支（verdict 支原样透传；GraphTooLarge 由臂层接 TOO_LARGE）
  const reply = graphReadReply(path, bytes, text, { expand: 'full' });
  if (!Array.isArray((reply as { cells?: unknown }).cells)) return reply;

  const flat: HierRow[] = [];
  const instanceCount: Record<string, number> = {};
  const blocked: string[] = [];   // depth 视野/安全帽挡住的未展开链（note 如实点名）
  const ioTags: Array<{ name: string; scope: string; key: string }> = [];   // shadow 料：每层 IO 的 net 名

  // BFS 递归（chain 拼 父/实例）；cells 总数与 graph.read 同帽（⛔ 层次遍历当第二张嘴）
  let scanned = 0;
  const queue: Array<{ cells: DjsCell[]; chain: string; depth: number }> = [{ cells: readCellTree(text), chain: '', depth: 0 }];
  while (queue.length) {
    const { cells, chain, depth } = queue.shift()!;
    for (const c of cells) {
      if (!c || typeof c !== 'object') continue;
      if (c.isLink) continue;
      if (++scanned > GRAPH_CELL_CAP) {
        throw new GraphTooLarge(`图超帽：层次扫描 cells 破线（帽 ${GRAPH_CELL_CAP}）——不会拿截断冒充全树`);
      }
      const id = String(c.id ?? '');
      if (c.type === 'Input' || c.type === 'Output') {
        const nm = String(c.net ?? '').trim();
        if (nm && id) {
          const fullId = chain ? `${chain}/${id}` : id;
          ioTags.push({ name: nm, scope: chain || '(top)', key: `${fullId}::${c.type === 'Input' ? 'out' : 'in'}` });
        }
        continue;
      }
      if (c.type !== 'Subcircuit') continue;
      const ct = String(c.celltype ?? '').trim();
      const myChain = chain ? `${chain}/${id}` : id;
      const inner = c.subcircuitGraph?.cells;
      const inline = Array.isArray(inner);
      const row: HierRow = {
        chain: myChain, instance: id, celltype: ct,
        defSource: inline ? 'inline' : 'binding',
        depth: depth + 1,
        cellsInside: inline ? (inner as DjsCell[]).filter((n) => n && typeof n === 'object' && !n.isLink).length : -1,
      };
      flat.push(row);
      instanceCount[ct] = (instanceCount[ct] ?? 0) + 1;
      if (inline) {
        if (row.depth < depthCap) queue.push({ cells: inner as DjsCell[], chain: myChain, depth: row.depth });
        else blocked.push(myChain);
      }
    }
  }

  // shadowNets：同名 IO 标签 ⇄ 并查集组（full 图支 nets）对账——同名落 ≥2 颗不同组才报
  let shadowNets: ShadowNet[] | undefined;
  if (wantShadow) {
    const groupOf = new Map<string, number>();
    ((reply as { nets?: Array<{ members?: Array<{ cell: string; port: string }> }> }).nets ?? []).forEach((n, i) => {
      for (const m of n.members ?? []) groupOf.set(`${m.cell}::${m.port}`, i);
    });
    const byName = new Map<string, typeof ioTags>();
    for (const t of ioTags) {
      const arr = byName.get(t.name);
      if (arr) arr.push(t); else byName.set(t.name, [t]);
    }
    shadowNets = [];
    for (const [name, tags] of byName) {
      const groups = new Set(tags.map((t) => groupOf.get(t.key) ?? -1));   // 查不到组＝-1（不挤进任何组）
      if (groups.size > 1) {
        shadowNets.push({
          name,
          scopes: [...new Set(tags.map((t) => t.scope))].sort(),
          note: '同名≠相连：.djs 的 netname 是局部标签（这几处同名落在不同电气组）',
        });
      }
    }
    shadowNets.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  const basis = { path, bytes, parser: 'graph.read+hierarchy/1' };
  const caveats = [
    '层次树吃 .djs 原文的 Subcircuit 嵌图；defSource:binding（档内无嵌图的外引部件）＝绑定表不在本内核射程⇒cellsInside 记 -1 如实缺（不会编 0）',
    'shadowNets 判定＝graph.read full 展开的并查集同组：同名 IO 标签落不同组才报；真相连的同名（经实例端口接上）不报',
    '重复实例逐颗展开（cellsInside 各自如实），instanceCount 逐颗累计——与 compile.hierarchy 平表同风',
    `层次深度帽 ${HIER_DEPTH_CAP}；cells 帽 ${GRAPH_CELL_CAP}／links 帽 ${GRAPH_LINK_CAP}（与 graph.read 共用）`,
  ];

  const total = flat.length;
  const out: Record<string, unknown> = { ok: true, entry: path, depthCap, flat, instanceCount, total, truncated: false, basis, caveats };
  if (shadowNets) out.shadowNets = shadowNets;
  if (blocked.length) {
    out.note = `depth=${depthCap} 视野截断：${blocked.join('、')} 之下未展开（加深 depth 重打；安全帽 ${HIER_DEPTH_CAP}）`;
  }

  // 回包 64KB 帽：二分截 flat 留头（旗标/note 先进包再量——与 graph.read 同风）
  const bytesOf = jsonUtf8Bytes;
  if (bytesOf(out) > GRAPH_REPLY_CAP) {
    out.truncated = true;
    out.note = `${out.note ? out.note + '；' : ''}按 64KB 帽截断 flat（截前 ${total} 行——别把截断当全树；收敛 depth 重打）`;
    let rows = flat;
    while (rows.length > 1 && bytesOf({ ...out, flat: rows }) > GRAPH_REPLY_CAP) rows = rows.slice(0, Math.ceil(rows.length / 2));
    while (bytesOf({ ...out, flat: rows }) > GRAPH_REPLY_CAP && rows.length) rows = rows.slice(0, rows.length - 1);
    out.flat = rows;
  }
  return out;
}
