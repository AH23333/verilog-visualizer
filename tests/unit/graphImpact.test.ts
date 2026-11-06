// P1-2b（设计稿 §3.6／内核稿 §5.3）：graph.impact 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphImpact.ts；镜像＝src-tauri/src/protocol.rs 的 graph_impact_reply；
// 夹具＝shared/graphImpactFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { impactReply, affectedFilesOf } from '../../shared/graphImpact';
import { GraphBadArgs } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphImpactFixtures.json'), 'utf8')) as {
  cases: Array<{ name: string; tool: string; file: string; args: Record<string, unknown>; expect: Record<string, unknown> }>;
};
const readGolden = (file: string) => {
  for (const dir of ['graph-analysis', 'graph-read']) {
    try { return readFileSync(join(ROOT, 'tests', 'golden', dir, file), 'utf8'); } catch { /* 下一颗目录 */ }
  }
  throw new Error(`黄金档 ${file} 读不到`);
};
const run = (file: string, args: Record<string, unknown>) => {
  const text = readGolden(file);
  return impactReply(file, Buffer.byteLength(text, 'utf8'), text, args) as any;
};

describe('graph.impact 内核（P1-2b·变更影响面）——夹具对拍＋语义钉＋反向自证', () => {
  it('① 夹具逐格对拍（与 cargo graph_impact_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(6);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.impact').toBe('graph.impact');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => impactReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = impactReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 设计稿正主案 impact-hier：改底层部件输出⇒顶层影响集——seqCellsReached=[d1]、subcircuitPortsExited=[s1.s]、ioReached 含内层出口（穿透证据）', () => {
    const r = run('impact-hier.djs', { target: { cell: 's1' } });   // port 缺省＝全部 out（s1 只有 s）
    expect(r.downstream.seqCellsReached, '吃到变化的寄存器＝d1（s1.s→d1.in，时序边界在 d1 停）').toEqual(['d1']);
    expect(r.downstream.subcircuitPortsExited, '穿透证据：锥 nets 上的实例端口').toEqual([{ cell: 's1', port: 's' }]);
    expect(r.downstream.ioReached, 'full 展开锥走进内层：内层 Output 被触及').toContain('s1/out_s');
    expect(r.direct.cells, '锥细胞：实例/寄存器/内层出口都在').toEqual(['d1', 's1', 's1/out_s']);
    expect(r.direct.nets, 'net 名＝钉名优先级（内层 IO 的 s 压过连线 netname carry——graph.read 同一份语义）').toEqual(['s']);
    expect(r.truncated).toBe(false);
  });

  it('③ net 起点两案：net a（reg_chain，driver in_a.out）⇒seq=[d1]；net t（drc_net5 的 undriven）⇒空锥＋note 如实（⛔ 编影响面）', () => {
    const r = run('reg_chain.djs', { target: { net: 'a' } });
    expect(r.downstream.seqCellsReached).toEqual(['d1']);
    expect(r.direct.nets).toContain('a');
    const u = run('drc_net5.djs', { target: { net: 't' } });
    expect(u.direct.cells, 'undriven net⇒没人被吃到').toEqual([]);
    expect(u.downstream.seqCellsReached).toEqual([]);
    expect(u.note, 'undriven 要说出来说不出影响的理由').toContain('没有驱动源');
  });

  it('④ BAD_ARGS 族：target 两键都给/都不给/cell 幻影/port 幻影/net 幻影/纯负载 cell（无输出端口）/crossHierarchy 非 boolean——各点名，⛔ 静默当全图', () => {
    expect(() => run('impact-hier.djs', { target: { cell: 's1', net: 'a' } }), 'cell＋net 两键都在').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: {} }), '都不在').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: { cell: 'ghost' } }), '幻影 cell').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: { cell: 's1', port: 'nope' } }), '幻影 port').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: { net: 'ghost' } }), '幻影 net').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: { cell: 'out_o' } }), 'Output 无 out 端口＝纯负载').toThrowError(GraphBadArgs);
    expect(() => run('impact-hier.djs', { target: { cell: 's1' }, crossHierarchy: 'yes' }), 'crossHierarchy 非 boolean').toThrowError(GraphBadArgs);
  });

  it('⑤ crossHierarchy 对照：false⇒锥不进内层（ioReached 无 s1/out_s）＝「黑盒穿越」档如实可分', () => {
    const r = run('impact-hier.djs', { target: { cell: 's1' }, crossHierarchy: false });
    expect(r.downstream.ioReached, 'shallow：内层细胞不在图上').toEqual([]);
    expect(r.downstream.subcircuitPortsExited, '实例端口仍在锥 nets 上（shallow 也成立）').toEqual([{ cell: 's1', port: 's' }]);
    expect(r.downstream.seqCellsReached).toEqual(['d1']);
  });

  it('⑥ verdict 支透传：PARSE_ERROR 原文坏 JSON⇒ok:true verdict 支（⛔ 抛炸）', () => {
    const bad = impactReply('x.djs', 9, '{not json', { target: { net: 'a' } }) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
  });

  it('⑦ affectedFilesOf 判定件：含该 celltype 的档进清单；坏 JSON 档跳过（它坏它的⛔ 挡别人）', () => {
    const hier = readGolden('hier_two.djs');
    const clean = readGolden('half_adder.djs');
    expect(affectedFilesOf('HA', [
      { path: 'a.djs', text: hier }, { path: 'b.djs', text: clean }, { path: 'c.djs', text: '{not json' },
    ]), 'hier_two 有 HA 实例／half_adder 没有／坏档跳过').toEqual(['a.djs']);
    expect(affectedFilesOf('Ghost', [{ path: 'a.djs', text: hier }])).toEqual([]);
  });

  it('⑧ 反向自证钉：样例里 Dff 改名（词表外）⇒锥照走（direct.cells 仍有 d1）而 seqCellsReached 掉 0——判定真吃时序词表，不是「锥里有什么报什么」', () => {
    const dirty = readGolden('impact-hier.djs').replace('"type":"Dff"', '"type":"XDff"');
    const r = impactReply('impact-hier.djs', Buffer.byteLength(dirty, 'utf8'), dirty, { target: { cell: 's1' } }) as any;
    expect(r.direct.cells, '锥照走（net 边不问类型）').toContain('d1');
    expect(r.downstream.seqCellsReached, 'Dff 出词表⇒时序集合空——判定真吃 SEQUENTIAL_TYPES').toEqual([]);
  });
});
