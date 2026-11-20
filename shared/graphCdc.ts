/**
 * `shared/graphCdc.ts` —— graph.cdc 内核正本（设计稿 §3.5：时钟域 CDC 候选——**启发式，明确标注**）。
 *
 * 三步（全在图支上——域锚集＝Dff 本地词表：⛔ 吃扩容后的 SEQUENTIAL_TYPES——Memory 没有 'clk' 口，
 *  混进域标定会恒触发「clk 悬空」假 note；FSM.clk/Memory 的 rdNclk/wrNclk 参与域标定属后续刀）：
 *  ① 域标定：Dff.clk 端口所在 net＝它的时钟域；域名＝net 名，域根＝该 net 的 driver（无 driver＝root:null
 *     如实——undriven clock 是另一族病，graph.drc 的 undriven-input 管）。
 *  ② 跨域边：组合子图（buildCombGraph 同一颗）上逐 Dff.out BFS 到 Dff.in；两端域标签不同⇒CDC 候选边。
 *  ③ 同步器图案：候选边的 to 侧 Dff 起，沿「同 net 直挂下一颗同域 Dff.in」（链间无组合逻辑＝同并查集组）
 *     数链长；≥2 级⇒likely-synced（带 syncChainLen），否则 unsynchronized。**severity 一律 info**
 *     （它是「请人去这里看一眼」不是「这里坏了」——⛔ 报成 error）。
 *
 * 双壳同臂：扩展壳 toolsDomain 直调本档；桌面 Rust 镜像＝protocol.rs `graph_cdc_reply`；
 * 成对判据＝`shared/graphCdcFixtures.json`（TS 现跑生成，生成器住 tests/.tmp-mcp-audit）。
 */

import { graphReadReply } from './graphModel';
import { buildCombGraph, GRAPH_ANALYSIS_BUDGET } from './graphAnalysis';

/** 域锚集（本地词表）：只认 Dff。⛔ 直接吃 SEQUENTIAL_TYPES——扩容后集合含 Memory/FSM，
 *  Memory 没有 'clk' 口会恒触发「clk 悬空」假 note，FSM 进域标定也是后续刀的活。 */
const CDC_SEQ_TYPES: ReadonlySet<string> = new Set(['Dff']);

/** caveats 固定文案（误报来源如实交代——文案闸：vitest 断言逐字在场，删一字即红）。 */
export const CDC_CAVEATS: readonly string[] = [
  '同名时钟经不同端口进图会被判成两域（误报）',
  '分频器输出被当新域（半正确）',
  '门控时钟/时钟 mux 不识别（漏报＋误报皆有）',
  'likely-synced 只认 ≥2 级背靠背 DFF 直挂链一种图案（链间无组合逻辑＝同 net），其他同步方案（握手、FIFO）全漏',
  'severity 一律 info——它是「请人去这里看一眼」不是「这里坏了」；域锚集只认 Dff.clk（FSM.clk/Memory 的 rdNclk/wrNclk 不参与域标定，跨域路径经它们的穿越边被时序断边挡住＝漏报如实；扩域属后续刀）',
];

const keyOf = (c: string, p: string) => `${c}::${p}`;

/**
 * `graph.cdc` 内核。参数：{path}（无别参——启发式就给全量）。
 * 返回 {ok, path, domains, crossings, truncated, basis, caveats}；verdict 支透传。
 */
export function cdcReply(path: string, bytes: number, text: string, args: Record<string, unknown>): Record<string, unknown> {
  void args;
  const reply = graphReadReply(path, bytes, text, { expand: 'shallow' });
  const cells = (reply as { cells?: Array<{ id: string; type: string }> }).cells;
  if (!Array.isArray(cells)) return reply;   // verdict 支透传
  const nets = ((reply as { nets?: Array<{ name: string; drivers?: Array<{ cell: string; port: string }>; members?: Array<{ cell: string; port: string }> }> }).nets) ?? [];
  const typeOf = new Map(cells.map((c) => [c.id, c.type]));

  // ① 域标定：clk net ⇐ Dff.clk 端口落点
  const dffs = cells.filter((c) => CDC_SEQ_TYPES.has(c.type)).map((c) => c.id);
  const clkNetOf = new Map<string, string>();   // dff id → clk net 名
  const domSeq = new Map<string, string[]>();   // clk net 名 → dff id 列
  for (const n of nets) {
    const hits = (n.members ?? []).filter((m) => m.port === 'clk' && CDC_SEQ_TYPES.has(typeOf.get(m.cell) ?? ''));
    for (const h of hits) {
      clkNetOf.set(h.cell, n.name);
      const arr = domSeq.get(n.name);
      if (arr) arr.push(h.cell); else domSeq.set(n.name, [h.cell]);
    }
  }
  const multiDriven: string[] = [];   // §7-8 收口：多驱动时钟网——root 只点名第一个，caveat 点名（与 undriven 由 drc 管同款口径）
  const domains = [...domSeq.entries()].map(([name, seq]) => {
    const n = nets.find((x) => x.name === name);
    const root = (n?.drivers ?? [])[0] ?? null;   // 无 driver＝root:null 如实（undriven clock 由 graph.drc 管）
    if ((n?.drivers ?? []).length > 1) multiDriven.push(name);
    return { name, root, seqCells: seq.length };
  }).sort((a, b) => a.name.localeCompare(b.name));
  // 没接上 clk 的 Dff（clk 端口悬空）⇒域标签缺席＝它不参与跨域判定（caveats ⑤射程里的如实漏报）
  const domOf = (dff: string) => clkNetOf.get(dff) ?? null;

  // ② 跨域边：逐 Dff.out BFS（组合子图——net 边＋组合穿越边，时序断边恒断）到 Dff.in
  const { adj } = buildCombGraph({ cells: cells as never, nets: nets as never });
  const sinkKey = new Set(dffs.map((d) => keyOf(d, 'in')));
  const sinkToDff = new Map(dffs.map((d) => [keyOf(d, 'in'), d]));
  let truncated = false;
  let budget = GRAPH_ANALYSIS_BUDGET;
  const crossings: Array<Record<string, unknown>> = [];
  for (const from of dffs) {
    const domFrom = domOf(from);
    const start = keyOf(from, 'out');
    const seen = new Set<string>([start]);
    const q = [start];
    while (q.length) {
      const u = q.shift()!;
      if (--budget < 0) { truncated = true; break; }
      for (const e of adj.get(u) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        q.push(e.to);
      }
    }
    for (const sk of seen) {
      if (!sinkKey.has(sk)) continue;
      const to = sinkToDff.get(sk)!;
      if (to === from) continue;   // 自身反馈（寄存器反馈环）＝同域同颗——不是跨域
      const domTo = domOf(to);
      if (domFrom === null || domTo === null || domFrom === domTo) continue;
      // ③ 同步器图案：to 侧起沿「同 net 直挂同域 Dff.in」数链长（链间无组合逻辑＝同并查集组）
      let chainLen = 0;
      let cur = to;
      // C2（R517）：链走 visited 集——原先唯一防回头守卫 `m.cell !== cur` 只排除当前颗，
      // 同域两颗 Dff 互接 Q→D（A↔B 永远交替）＝无限循环（②步 BFS 有 seen，③步原先
      // 漏配同一顶帽子；两翼同形，protocol.rs 镜像同补）。visited 亦含自环排除（cur ∈ 集）。
      const chainSeen = new Set<string>([to]);
      for (;;) {
        const curOutNet = nets.find((n) => (n.members ?? []).some((m) => m.cell === cur && m.port === 'out'));
        const next = (curOutNet?.members ?? []).find((m) =>
          m.port === 'in' && CDC_SEQ_TYPES.has(typeOf.get(m.cell) ?? '') && domOf(m.cell) === domTo && !chainSeen.has(m.cell));
        chainLen++;
        if (!next) break;
        chainSeen.add(next.cell);
        cur = next.cell;
      }
      const row: Record<string, unknown> = {
        from: { cell: from, port: 'out', domain: domFrom },
        to: { cell: to, port: 'in', domain: domTo },
        verdict: chainLen >= 2 ? 'likely-synced' : 'unsynchronized',
        severity: 'info',
      };
      if (chainLen >= 2) row.syncChainLen = chainLen;
      crossings.push(row);
    }
  }
  crossings.sort((a, b) => {
    const ka = `${(a.from as { cell: string }).cell}→${(a.to as { cell: string }).cell}`;
    const kb = `${(b.from as { cell: string }).cell}→${(b.to as { cell: string }).cell}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  const note = dffs.some((d) => domOf(d) === null)
    ? `有 Dff 的 clk 端口没接进任何 net（${dffs.filter((d) => domOf(d) === null).join('、')}）⇒它们不参与跨域判定（域标签缺席＝如实漏报，⛔ 猜一颗域）`
    : undefined;
  const caveats = [...CDC_CAVEATS];
  // §7-8 收口：多驱动时钟网的 root 只点名第一个 driver（⛔ 改形状）——caveat 点名网清单，冲突判定由 graph.drc 管
  if (multiDriven.length) caveats.push(`多驱动时钟网（${multiDriven.sort().join('、')}）的 root 只点名第一个 driver——多驱动冲突由 graph.drc 管`);
  const out: Record<string, unknown> = {
    ok: true, path, domains, crossings, truncated,
    basis: { path, bytes, parser: 'graph.read+cdc/1' },
    caveats,
  };
  if (note) out.note = note;
  if (truncated) {
    out.note = `${note ? note + '；' : ''}逐源 BFS 预算撞帽（${GRAPH_ANALYSIS_BUDGET}）——crossings 可能不全（⛔ 把截断当全量）`;
  }
  return out;
}
