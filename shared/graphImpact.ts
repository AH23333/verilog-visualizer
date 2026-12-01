/**
 * `shared/graphImpact.ts` —— graph.impact 内核正本（设计稿 §3.6／内核稿 §5.3：变更影响面）。
 *
 * 语义：「改这里，谁会吃到变化」＝从 target 出发的 fanout 锥（与 graph.cone 同一颗内核逐起点跑，
 * direction:'fanout'／stopAt:'sequential'——⛔ 第二份 BFS）＋三段下游归并＋（臂层）绑定表反查。
 *
 * target 两形互斥：{cell, port?}（port 缺省＝该 cell 全部 out 端口——「改这颗器件」＝它的输出面）
 * ｜{net}（起点＝该 net 的 drivers；drivers 空＝undriven＝空锥如实交＋note，⛔ 编影响面）。
 * 幻影 cell/port/net⇒BAD_ARGS（与 graph.paths 同律：⛔ 拿幻影起点跑出空锥冒充「无影响」）。
 *
 * crossHierarchy 缺省 **true**（设计稿拍板：「影响面不给穿透等于没做」——与 cone 的缺省 false 相反，
 * caveats 写明）；true＝full 展开（锥走进内层真细胞），false＝实例黑盒穿越。
 *
 * downstream 三段（cell 粒度，与锥 cells ∩ 词表判定——⛔ 靠 cone 的 boundary 细节）：
 *  · seqCellsReached＝锥触及的时序单元（SEQUENTIAL_TYPES——「哪些寄存器吃到」的正主）；
 *  · ioReached＝锥触及的 IO（IO_TYPES——影响面推到哪些输入输出口）；
 *  · subcircuitPortsExited＝锥 nets 上的 Subcircuit 实例端口（穿透/触边证据——⛔ 穿透了不说）。
 *
 * affectedFiles 不在本内核（单文件内核读不到工程）——臂层扫档后经 `affectedFilesOf` 追加
 * （同一颗判定件两壳共享）；仅当 target.cell 是 Subcircuit（celltype 非空）才触发。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_impact_reply`；
 * 成对判据＝`shared/graphImpactFixtures.json`（TS 现跑生成，生成器住 tests/.tmp-mcp-audit）。
 */

import { graphReadReply, GraphBadArgs } from './graphModel';
import { coneReply, SEQUENTIAL_TYPES, IO_TYPES } from './graphAnalysis';

export interface ImpactTarget { cell?: string; port?: string; net?: string }

/** target 实参校验：{cell,port?}｜{net} 两形互斥（都带/都不带/端口非串⇒BAD_ARGS 点名）。 */
function readTarget(x: unknown): { kind: 'cell'; cell: string; port?: string } | { kind: 'net'; net: string } {
  const o = x as { cell?: unknown; port?: unknown; net?: unknown } | null;
  if (!o || typeof o !== 'object') {
    throw new GraphBadArgs('graph.impact 的 target 要 {cell:string, port?:string} 或 {net:string} 一颗（影响面的起点——cell id/端口名/net 名以 graph.read 的回包为准）');
  }
  const hasCell = typeof o.cell === 'string' && o.cell.length > 0;
  const hasNet = typeof o.net === 'string' && o.net.length > 0;
  if (hasCell === hasNet) {
    throw new GraphBadArgs(`graph.impact 的 target 要 cell 形或 net 形**二选一**（现读 ${JSON.stringify(x)}——两键都在或都不在都拒收）`);
  }
  if (hasCell) {
    if (o.port !== undefined && (typeof o.port !== 'string' || !o.port)) {
      throw new GraphBadArgs(`graph.impact 的 target.port 要非空串（现读 ${JSON.stringify(o.port)}）`);
    }
    return { kind: 'cell', cell: o.cell as string, port: o.port as string | undefined };
  }
  return { kind: 'net', net: o.net as string };
}

/**
 * `graph.impact` 内核。参数：{path, target, crossHierarchy?（缺省 true）}。
 * 返回 {ok, target, direct:{nets,cells}, downstream:{seqCellsReached,ioReached,subcircuitPortsExited},
 *        truncated, basis, caveats, +note?}；verdict 支透传。
 */
export function impactReply(path: string, bytes: number, text: string, args: { target?: unknown; crossHierarchy?: unknown }): Record<string, unknown> {
  const target = readTarget(args.target);
  const cross = args.crossHierarchy === undefined ? true : args.crossHierarchy;
  if (typeof cross !== 'boolean') {
    throw new GraphBadArgs(`graph.impact 的 crossHierarchy 只收 boolean（缺省 true——影响面不给穿透等于没做；现读 ${JSON.stringify(args.crossHierarchy)}）`);
  }

  const reply = graphReadReply(path, bytes, text, { expand: cross ? 'full' : 'shallow' });
  const cells = (reply as { cells?: Array<{ id: string; type: string; celltype?: string | null; ports?: Array<{ name: string; dir: string }> }> }).cells;
  if (!Array.isArray(cells)) return reply;   // verdict 支透传
  const nets = ((reply as { nets?: Array<{ name: string; drivers?: Array<{ cell: string; port: string }>; members?: Array<{ cell: string; port: string }> }> }).nets) ?? [];
  const typeOf = new Map(cells.map((c) => [c.id, c.type]));
  const celltypeOf = new Map(cells.map((c) => [c.id, c.celltype ?? null]));

  // ── 起点集（两形） ──
  let starts: Array<{ cell: string; port: string }> = [];
  let undrivenNote: string | null = null;
  if (target.kind === 'cell') {
    const c = cells.find((x) => x.id === target.cell);
    if (!c) throw new GraphBadArgs(`graph.impact 的 target.cell 不在图上：${target.cell}（cell id 以 graph.read 的 cells[] 为准——词表外的 cell 在 unknownPorts 里如实列着）`);
    if (target.port !== undefined) {
      const ok = (c.ports ?? []).some((p) => p.name === target.port);
      if (!ok) throw new GraphBadArgs(`graph.impact 的 target.port 不在图上：${target.cell}::${target.port}（端口名以 graph.read 的 cells[].ports 为准）`);
      starts = [{ cell: target.cell, port: target.port }];
    } else {
      starts = (c.ports ?? []).filter((p) => p.dir === 'out').map((p) => ({ cell: target.cell, port: p.name }));
      if (!starts.length) {
        throw new GraphBadArgs(`graph.impact 的 target.cell「${target.cell}」没有输出端口——影响面从驱动侧问（这颗是纯负载；要问「谁喂它」走 graph.cone direction:fanin）`);
      }
    }
  } else {
    const n = nets.find((x) => x.name === target.net);
    if (!n) throw new GraphBadArgs(`graph.impact 的 target.net 不在图上：${target.net}（net 名以 graph.read 的 nets[].name 为准）`);
    starts = (n.drivers ?? []).map((d) => ({ cell: d.cell, port: d.port }));
    if (!starts.length) undrivenNote = `net「${target.net}」没有驱动源（undriven）——改动经它传不出去（要查它该被谁驱动，走 graph.drc 的 undriven-input）`;
  }

  // ── fanout 锥：逐起点跑 graph.cone 同一颗内核（⛔ 第二份 BFS），集合并集 ──
  const cellSet = new Set<string>();
  const netSet = new Set<string>();
  let truncated = false;
  const caveatSet = new Set<string>();
  for (const s of starts) {
    const r = coneReply(path, bytes, text, { from: s, direction: 'fanout', stopAt: 'sequential', crossHierarchy: cross }) as {
      cone?: { cells?: Array<{ cell: string }>; nets?: string[] }; truncated?: boolean; caveats?: string[];
    };
    for (const c of r.cone?.cells ?? []) cellSet.add(c.cell);
    for (const n of r.cone?.nets ?? []) netSet.add(n);
    if (r.truncated) truncated = true;
    for (const cv of r.caveats ?? []) caveatSet.add(cv);
  }

  // ── downstream 三段（锥 cells ∩ 词表；cell 粒度排序去重） ──
  const seqCellsReached = [...cellSet].filter((id) => SEQUENTIAL_TYPES.has(typeOf.get(id) ?? '')).sort();
  const ioReached = [...cellSet].filter((id) => IO_TYPES.has(typeOf.get(id) ?? '')).sort();
  const subSet = new Map<string, { cell: string; port: string }>();
  for (const n of nets) {
    if (!netSet.has(n.name)) continue;
    for (const m of n.members ?? []) {
      if (typeOf.get(m.cell) === 'Subcircuit') subSet.set(`${m.cell}::${m.port}`, { cell: m.cell, port: m.port });
    }
  }
  const subcircuitPortsExited = [...subSet.values()].sort((a, b) => (a.cell + '::' + a.port) < (b.cell + '::' + b.port) ? -1 : 1);

  const direct = { nets: [...netSet].sort(), cells: [...cellSet].sort() };
  const caveats = [...caveatSet];
  caveats.push('direct/downstream＝cell 粒度（端口明细走 graph.cone 逐起点）；crossHierarchy 缺省 true（与 graph.cone 缺省 false 相反——设计稿：影响面不给穿透等于没做）');
  if (target.kind === 'cell' && typeOf.get(target.cell) === 'Subcircuit' && celltypeOf.get(target.cell)) {
    caveats.push('target 是 Subcircuit 实例⇒affectedFiles 由臂层扫工程档追加（哪些 .djs 引用了这颗 celltype）；内核只管本图');
  }

  const out: Record<string, unknown> = {
    ok: true,
    target: target.kind === 'cell' ? { cell: target.cell, ...(target.port !== undefined ? { port: target.port } : {}) } : { net: target.net },
    direct,
    downstream: { seqCellsReached, ioReached, subcircuitPortsExited },
    truncated,
    basis: { path, bytes, parser: 'graph.read+impact/1' },
    caveats,
  };
  if (undrivenNote) out.note = undrivenNote;
  // 臂层线索：target 是带 celltype 的 Subcircuit⇒臂层按它扫工程档追加 affectedFiles（内核单文件读不到工程）
  if (target.kind === 'cell' && typeOf.get(target.cell) === 'Subcircuit') {
    const ct = celltypeOf.get(target.cell);
    if (ct) out.targetCelltype = ct;
  }
  return out;
}

/**
 * 绑定表/工程档反查的**判定件**（两壳臂共享同一颗——臂层只管「列档＋读档」）：
 * 逐档原文查有没有 celltype＝ct 的 Subcircuit 实例；有＝该档进 affectedFiles。
 * 数据读取⛔ 推导（PARSE 失败的档跳过＝它坏它的，不挡别人的对账）。
 */
export function affectedFilesOf(celltype: string, files: Array<{ path: string; text: string }>): string[] {
  const out: string[] = [];
  for (const f of files) {
    try {
      const doc = JSON.parse(f.text.replace(/^﻿/, '')) as { cells?: unknown };
      const cells = Array.isArray(doc.cells) ? doc.cells : [];
      const hit = (cells as Array<Record<string, unknown>>).some((c) =>
        c && typeof c === 'object' && !c.isLink && c.type === 'Subcircuit' && String(c.celltype ?? '') === celltype);
      if (hit) out.push(f.path);
    } catch { /* 坏档跳过 */ }
  }
  return out.sort();
}
