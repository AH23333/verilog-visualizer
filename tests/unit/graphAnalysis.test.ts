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
import { coneReply } from '../../shared/graphAnalysis';
import { GraphBadArgs } from '../../shared/graphModel';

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
  it('① 八案夹具逐格对拍（与 cargo graph_analysis_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(8);
    for (const c of fx.cases) {
      expect(c.tool, `${c.name}：工具面只该有 graph.cone（新颗进新块）`).toBe('graph.cone');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => coneReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = coneReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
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
});
