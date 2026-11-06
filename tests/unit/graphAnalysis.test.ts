// P0-2 块A（设计稿 §3.1）：graph.cone 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphAnalysis.ts；镜像＝src-tauri/src/protocol.rs 的 graph_cone_reply；
// 夹具＝shared/graphAnalysisFixtures.json（TS 正本现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// 反向自证（本档自带）：
//  · 断边语义摘错（stopAt:'sequential' 时硬穿透时序边）⇒ 黄金案①的 boundary/cells 当场变＝红；
//  · 幻影起点 from ⇒ BAD_ARGS（⛔ 空锥冒充「无影响」）；
//  · 夹具案改一颗 net 名（reg_chain 的 q1→qx）⇒ 对拍红（nets/drivers 全漂）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coneReply, loopsReply, loopsOnGraph, pathsReply, buildCombGraph, GraphShape } from '../../shared/graphAnalysis';
import { GraphBadArgs, graphReadReply } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphAnalysisFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; tool: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-analysis', 'graph-read']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};

describe('graph.cone 内核（P0-2 块A）——夹具对拍＋语义钉', () => {
  it('① 16 案夹具逐格对拍（与 cargo graph_analysis_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(16);
    for (const c of fx.cases) {
      expect(['graph.cone', 'graph.loops', 'graph.paths'], `${c.name}：工具面只该有分析族在册颗`).toContain(c.tool);
      const text = readGolden(c.file);
      const run = c.tool === 'graph.loops' ? loopsReply : c.tool === 'graph.paths' ? pathsReply : coneReply;   // 按 tool 分流（⛔ 全走 cone）
      if (c.expect.__error) {
        expect(() => run(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = run(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 语义钉：缺省 sequential——fanout 锥停在 Dff 的 in（boundary.why=sequential），⛔ 穿透', () => {
    const text = readGolden('reg_chain.djs');
    const r = coneReply('reg_chain.djs', Buffer.byteLength(text, 'utf8'), text, { from: { cell: 'in_a', port: 'out' }, direction: 'fanout' }) as any;
    const cells = r.cone.cells.map((c: any) => c.cell).sort();
    expect(cells, '缺省 sequential＝锥只到 d1（n1/d2/out_o 全在下游边界外）').toEqual(['d1', 'in_a']);
    expect(r.cone.boundary.reached, '断点如实记（d1.in 撞时序界）').toEqual([{ cell: 'd1', port: 'in', why: 'sequential' }]);
    expect(r.truncated).toBe(false);
  });

  it('③ 反向自证：stopAt 语义摘错（none⇒时序也穿透）＝cells 全链 5 颗、boundary 空——与②同框对照', () => {
    const text = readGolden('reg_chain.djs');
    const r = coneReply('reg_chain.djs', Buffer.byteLength(text, 'utf8'), text, { from: { cell: 'in_a', port: 'out' }, direction: 'fanout', stopAt: 'none' }) as any;
    expect(r.cone.cells.length, 'none＝全穿：链上五颗全收').toBe(5);
    expect(r.cone.boundary.reached, 'none＝⛔ 断点').toEqual([]);
    // 与②对拍＝断边语义的反向自证：同一图同一 from，stopAt 换词⇒边界集当场变
  });

  it('④ 反向自证：幻影起点＝BAD_ARGS（⛔ 空锥冒充「无影响」）；词表外 direction/stopAt/depth 同族', () => {
    const text = readGolden('reg_chain.djs');
    const run = (args: Record<string, unknown>) => () => coneReply('reg_chain.djs', Buffer.byteLength(text, 'utf8'), text, args);
    expect(run({ from: { cell: 'ghost', port: 'out' }, direction: 'fanout' }), '幻影 cell').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'ghost' }, direction: 'fanout' }), '幻影 port').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, direction: 'sideways' }), 'direction 词表外').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, direction: 'fanout', stopAt: 'sometimes' }), 'stopAt 词表外').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, direction: 'fanout', depth: 65 }), 'depth 超帽').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, direction: 'fanout', depth: 1.5 }), 'depth 非整数').toThrowError(GraphBadArgs);
  });

  it('⑤ fanin 逆推：out_o.in ← 停在 d2.out（sequential）；io 档＝起点即界', () => {
    const text = readGolden('reg_chain.djs');
    const back = coneReply('reg_chain.djs', Buffer.byteLength(text, 'utf8'), text, { from: { cell: 'out_o', port: 'in' }, direction: 'fanin' }) as any;
    expect(back.cone.cells.map((c: any) => c.cell).sort()).toEqual(['d2', 'out_o']);
    expect(back.cone.boundary.reached).toEqual([{ cell: 'd2', port: 'out', why: 'sequential' }]);
    const io = coneReply('reg_chain.djs', Buffer.byteLength(text, 'utf8'), text, { from: { cell: 'in_a', port: 'out' }, direction: 'fanout', stopAt: 'io' }) as any;
    expect(io.cone.cells.map((c: any) => c.cell)).toEqual(['in_a']);
    expect(io.cone.boundary.reached).toEqual([{ cell: 'in_a', port: 'out', why: 'io' }]);
  });

  it('⑥ verdict 支透传：PARSE_ERROR 同族形状原样回（分析族⛔ 另造拒绝脸；verdict 支＝{path,verdict,hint}，ok 键是 arm 信封层的事）', () => {
    const bad = coneReply('x.djs', 9, '{not json', { from: { cell: 'a', port: 'b' }, direction: 'fanout' }) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
    expect(typeof bad.hint).toBe('string');
  });

  /* ── 块C（graph.loops）语义钉（夹具案在 ① 里逐格对拍；这里是语义＋反向自证） ── */
  it('⑦ 互馈与门环＝SCC {g1,g2}；note 指路 graph.paths（环在场时 all 档先断环）', () => {
    const text = readGolden('loop_and.djs');
    const r = loopsReply('loop_and.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(r.loops.length).toBe(1);
    expect(r.loops[0].cells).toEqual(['g1', 'g2']);
    expect(r.loops[0].netNames, '钉名优先级＝IO 针名：g2.out 同挂 g2o/o 两段⇒并查集合并⇒net 名＝o（out_o 的针名）').toEqual(['g1o', 'o']);
    expect(r.note, '环在场⇒note 带 paths 的断环提醒').toContain('graph.paths');
  });

  it('⑧ 断边词表反向自证：Dff 反馈环断边后无环；把 Dff 改名 And（断边词表失效）⇒环当场报出', () => {
    const text = readGolden('dff_loop.djs');
    const clean = loopsReply('dff_loop.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(clean.loops, 'Dff 断边＝经寄存器的环⛔ 算组合环').toEqual([]);
    // 断边词表摘掉的形态＝在**图对象**层把 d1 的 type 改 And（ports 保留——⛔ 改 .djs 文本：
    //   And 的端口名是 in1/in2，文本级替换会让连线打到词表外端口＝测的是解析不是断边）。
    //   d1 的穿越边进图⇒d1.out→n1→d1.in 成环＝本格红＝词表活着。
    const g = graphReadReply('dff_loop.djs', Buffer.byteLength(text, 'utf8'), text, {}) as unknown as GraphShape;
    const mutated: GraphShape = { ...g, cells: g.cells.map((c) => c.id === 'd1' ? { ...c, type: 'And' } : c) };
    const dirty = loopsOnGraph(mutated);
    expect(dirty.length, '断边词表失效（Dff 被当组合门）⇒环必须报出——词表摘了＝本格红').toBe(1);
  });

  /* ── 块B（graph.paths）语义钉（夹具案在 ① 里逐格对拍；这里是语义＋反向自证） ── */
  it('⑨ shortest 语义钉：半加器单径 hops 形状＋via 序列（null→wire→cell→wire）、length＝边数；时序断边恒断⇒reg_chain unreachable', () => {
    const text = readGolden('half_adder.djs');
    const r = pathsReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, { from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_s', port: 'in' } }) as any;
    expect(r.unreachable).toBe(false);
    expect(r.paths.length).toBe(1);
    const hops = r.paths[0].hops;
    expect(hops.map((h: any) => `${h.cell}.${h.port}`), '径＝in_a.out→xor1.in1→xor1.out→out_s.in').toEqual(['in_a.out', 'xor1.in1', 'xor1.out', 'out_s.in']);
    expect(hops.map((h: any) => h.via), '起点 via:null（无入边），后续按入边类').toEqual([null, 'wire', 'cell', 'wire']);
    expect(r.paths[0].length, 'length＝边数＝hops-1').toBe(3);
    // 时序断边恒断（stopAt:sequential 语义固化——设计稿 §3.1「stopAt 语义继承」的缺省支）
    const rc = readGolden('reg_chain.djs');
    const seq = pathsReply('reg_chain.djs', Buffer.byteLength(rc, 'utf8'), rc, { from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' } }) as any;
    expect(seq.unreachable, 'Dff 断边⇒in_a 的信号到不了 out_o（d1.in 是死端）').toBe(true);
    expect(seq.paths).toEqual([]);
  });

  it('⑩ all 档：双径各一（total=2）；环在场⇒note 列环＋路径内去重收敛（⛔ 绕环无穷枚举）', () => {
    const two = readGolden('two_paths.djs');
    const r = pathsReply('two_paths.djs', Buffer.byteLength(two, 'utf8'), two, { from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' }, mode: 'all' }) as any;
    expect(r.total).toBe(2);
    const mids = r.paths.map((p: any) => p.hops[1].cell).sort();
    expect(mids, '一条穿 g1、一条穿 g2').toEqual(['g1', 'g2']);
    expect(r.note, '无环⇒⛔ note').toBeUndefined();
    const lp = readGolden('loop_and.djs');
    const withLoop = pathsReply('loop_and.djs', Buffer.byteLength(lp, 'utf8'), lp, { from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' }, mode: 'all' }) as any;
    expect(withLoop.note, '环在场⇒设计稿钉的 note 文案').toContain('组合环在场，路径枚举只在断环后有效');
    expect(withLoop.note, 'note 列出环 cells').toContain('g1');
    expect(withLoop.total, '路径内去重＝简单路径只有 1 条（绕环的都被挡）').toBe(1);
    expect(withLoop.truncated).toBe(false);
  });

  it('⑪ 反向自证：断边失效⇒d1.in 穿越边当场在场（注入缺陷必真红）；BAD_ARGS 族（幻影 to／mode 词表外／帽外）', () => {
    const rc = readGolden('reg_chain.djs');
    // 注入缺陷＝图对象层把 Dff 的 type 改组合门（与⑧同族手法：⛔ 文本级替换，And 端口名是 in1/in2
    //   会打到词表外端口＝测的是解析不是断边）⇒buildCombGraph 的邻接里 d1.in→d1.out 穿越边在场。
    //   干净件 d1.in 无出边（时序断边）与 dirty 件有出边同框＝断边语义的活对照。
    const g = graphReadReply('reg_chain.djs', Buffer.byteLength(rc, 'utf8'), rc, {}) as unknown as GraphShape;
    const mutated: GraphShape = { ...g, cells: g.cells.map((c) => c.type === 'Dff' ? { ...c, type: 'And' } : c) };
    expect(buildCombGraph(g).adj.get('d1::in')!.length, '干净件：d1.in 无出边（时序断边）').toBe(0);
    expect(buildCombGraph(mutated).adj.get('d1::in')!.length, '断边失效⇒d1.in→d1.out 穿越边在场＝本格红').toBe(1);
    const run = (args: Record<string, unknown>) => () => pathsReply('reg_chain.djs', Buffer.byteLength(rc, 'utf8'), rc, args);
    expect(run({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'ghost', port: 'in' } }), '幻影 to cell').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'ghost' } }), '幻影 to port').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' }, mode: 'random' }), 'mode 词表外').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' }, mode: 'all', maxPaths: 33 }), 'maxPaths 超帽').toThrowError(GraphBadArgs);
    expect(run({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'out_o', port: 'in' }, mode: 'all', maxDepth: 0 }), 'maxDepth 0（帽下界外）').toThrowError(GraphBadArgs);
  });
});
