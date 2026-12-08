// P1-3（设计稿 §3.4／内核稿 §7）：graph.timingShape 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphTiming.ts；镜像＝src-tauri/src/protocol.rs 的 graph_timing_shape_reply；
// 夹具＝shared/graphTimingFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-analysis-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { timingShapeReply, TIMING_CAVEAT_SIGNOFF } from '../../shared/graphTiming';
import { graphReadReply } from '../../shared/graphModel';
import { GraphBadArgs } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphTimingFixtures.json'), 'utf8')) as {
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
  return timingShapeReply(file, Buffer.byteLength(text, 'utf8'), text, args) as any;
};

describe('graph.timingShape 内核（P1-3·时序结构近似 ⛔ 签核）——夹具对拍＋语义钉＋文案闸＋反向自证', () => {
  it('① 夹具逐格对拍（与 cargo graph_timing_shape_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(7);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.timingShape').toBe('graph.timingShape');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => timingShapeReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = timingShapeReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 三级流水线（级间 2/4/1 级组合）：inputToReg.maxLevels=2、regToReg.maxLevels=4、clockTree 扇出 3（设计稿 §7.5 正例）', () => {
    const r = run('timing_pipeline.djs', {});
    expect(r.combinationalLoopPresent).toBe(false);
    expect(r.inputToReg.maxLevels, 'in_a→g1→g2→d1.in＝2 级').toBe(2);
    expect(r.inputToReg.worst[0]).toMatchObject({ from: { cell: 'in_a', port: 'out' }, to: { cell: 'd1', port: 'in' }, levels: 2 });
    expect(r.inputToReg.histogram).toEqual([{ levels: 2, count: 1 }]);
    expect(r.regToReg.maxLevels, 'd1.out→g3..g6→d2.in＝4 级').toBe(4);
    expect(r.regToReg.worst.map((w: any) => w.levels)).toEqual([4, 1]);
    expect(r.regToReg.pairs, '连通对：d1→d2.in、d2→d3.in（d1→d3.in 被 d2 断＝不可达）').toBe(2);
    expect(r.clockTree.nets).toEqual([{ net: 'clk', fanout: 3, reaches: { dff: 3, memory: 0, fsm: 0 } }]);
    expect(r.resetTree.nets, '这颗夹具没有 arst 线⇒空树（⛔ 拿空树冒充没有复位——有没有复位口由 polarity 说了算）').toEqual([]);
  });

  it('③ 环案 loop_and：combinationalLoopPresent=true＋maxLevels 如实 null（⛔ 编数）＋note 指路 graph.loops；clockTree 不依赖 DAG 照常在场', () => {
    const r = run('loop_and.djs', {});
    expect(r.combinationalLoopPresent).toBe(true);
    expect(r.inputToReg.maxLevels).toBeNull();
    expect(r.regToReg.maxLevels).toBeNull();
    expect(r.regToReg.pairs).toBeNull();
    expect(r.note, '环案 note 必带').toContain('组合环在场');
    expect(r.clockTree, '树不依赖 DAG⇒键照常在（loop_and 无 Dff⇒nets 空）').toBeDefined();
  });

  it('④ 干净件半加器：无 Dff⇒maxLevels 0（「没有 reg」是 0 不是 null——与环案的 null 两回事）、pairs 0', () => {
    const r = run('half_adder.djs', {});
    expect(r.combinationalLoopPresent).toBe(false);
    expect(r.inputToReg.maxLevels).toBe(0);
    expect(r.inputToReg.worst).toEqual([]);
    expect(r.regToReg.pairs).toBe(0);
  });

  it('⑤ include 子集只跑子集（键缺席＝没跑）；词表外名 BAD_ARGS 点名（⛔ 静默当全跑）', () => {
    const r = run('timing_pipeline.djs', { include: ['clockTree'] });
    expect(r.clockTree).toBeDefined();
    expect(r.inputToReg, '没点的分量键缺席').toBeUndefined();
    expect(r.regToReg).toBeUndefined();
    expect(r.resetTree).toBeUndefined();
    expect(() => run('timing_pipeline.djs', { include: ['clockTree', 'nope'] }), '词表外点名').toThrowError(GraphBadArgs);
    expect(() => run('timing_pipeline.djs', { include: 'clockTree' }), '⛔ 串').toThrowError(GraphBadArgs);
  });

  it('⑥ verdict 支透传：PARSE_ERROR 原文坏 JSON⇒ok:true verdict 支（⛔ 抛炸）', () => {
    const bad = timingShapeReply('x.djs', 9, '{not json', {}) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
  });

  it('⑦ 文案闸：固定 caveats 逐字在场（⛔「近似被当签核」——设计稿 §3.4 点名的那颗闸）；truncated=false 在册', () => {
    const r = run('timing_pipeline.djs', {});
    expect(r.caveats, '非签核文案逐字（删一字即红）').toContain(TIMING_CAVEAT_SIGNOFF);
    expect(r.caveats.join('\n'), '浅展开黑盒 1 级那句').toContain('Subcircuit 按黑盒计 1 级');
    expect(r.caveats.join('\n'), '源汇口族那句').toContain('regToReg 只认 Dff/FSM 的 in/out 口——Memory 的寄存器语义在 rdN/wrN 口族上，不参与本段源汇（时钟/复位树照算）');
    expect(r.caveats.join('\n'), '复位树只认 arst 那句').toContain('resetTree 只认异步复位口（srst 不进树＝arst 语义保持）');
    expect(r.truncated).toBe(false);
  });

  it('⑧ 反向自证钉：摘掉 g4（4 级链断成不可达）⇒regToReg.maxLevels 4→1 必变；Dff 改名出词表⇒时序面全塌（maxLevels 0＋pairs 0）＝判定真吃词表与图，不是背数', () => {
    const text = readGolden('timing_pipeline.djs');
    const cut = text.replace('{"id":"g4","type":"Not","bits":1,"position":{"x":240,"y":10}},', '');
    const r2 = timingShapeReply('timing_pipeline.djs', Buffer.byteLength(cut, 'utf8'), cut, {}) as any;
    expect(r2.regToReg.maxLevels, '链断⇒d1 到不了 d2（只剩 d2→d3 的 1 级）——级数跟着图走').toBe(1);
    expect(r2.regToReg.pairs, '断链后只剩 d2→d3.in 一对').toBe(1);
    const dirty = text.replace(/"type":"Dff"/g, '"type":"XDff"');
    const r3 = timingShapeReply('timing_pipeline.djs', Buffer.byteLength(dirty, 'utf8'), dirty, {}) as any;
    expect(r3.regToReg.maxLevels, 'Dff 出词表⇒没有汇⇒0（⛔ 把词表外的当寄存器）').toBe(0);
    expect(r3.regToReg.pairs).toBe(0);
  });
});

// ── R481/#222（审查档 §7-3）：静默截断收口的可证伪钉 ──────────────────────────
// 真因不是 dagLongest 撞 GRAPH_ANALYSIS_BUDGET（那个 break 在 64KB 回包帽下几乎不可达：
// 实测 18000 门长链被 graphReadReply 折半留头后只剩 141 cells / ~557 comb 节点），
// 而是**上游 graph.read 回包 truncated:true 没被 timingShape 传播**（graphImpact 早有先例）。
// 两源一起收进回包 truncated；本夹具用真 64KB 截断的大图反向自证：摘掉传播那行即红。
describe('R481/#222 · truncated 传播（静默截断收口）', () => {
  const bigChain = (n: number) => {
    const cells: Array<Record<string, unknown>> = [{ id: 'in_a', type: 'Input', bits: 1, net: 'a', order: 0 }];
    for (let i = 0; i < n; i++) cells.push({ id: `g${i}`, type: 'Not', bits: 1 });
    cells.push({ id: 'd1', type: 'Dff', bits: 1 });
    let prev = 'in_a';
    for (let i = 0; i < n; i++) {
      cells.push({ id: `w${i}`, type: 'Wire', bits: 1, isLink: true,
        source: { id: prev, port: 'out' }, target: { id: `g${i}`, port: 'in' } });
      prev = `g${i}`;
    }
    cells.push({ id: 'wlast', type: 'Wire', bits: 1, isLink: true,
      source: { id: prev, port: 'out' }, target: { id: 'd1', port: 'in' } });
    return JSON.stringify({ cells });
  };

  it('① 小图（夹具黄金案）truncated 仍 false——修复⛔ 误伤正常路径', () => {
    const r = run('timing_pipeline.djs', {});
    expect(r.truncated).toBe(false);
    expect(r.note ?? '').not.toContain('64KB');
  });

  it('② 上游 64KB 回包截断必传播：大链 timingShape.truncated=true＋note 点名低报', () => {
    const text = bigChain(4000);   // 回包 >64KB ⇒ graphReadReply 折半留头
    const r = timingShapeReply('big.djs', Buffer.byteLength(text, 'utf8'), text, {}) as Record<string, unknown>;
    expect(r.truncated, '上游 graph.read 的 64KB 截断没传播＝静默截断（#222 正身）').toBe(true);
    expect(String(r.note ?? ''), 'note 要点名「模型不完整 / 可能低报」，⛔ 让读者当全量时序用').toContain('可能低报');
    // 传播源核对：上游自己确实 truncated（否则这格测的不是 #222 那条链）
    const up = graphReadReply('big.djs', Buffer.byteLength(text, 'utf8'), text, { expand: 'shallow' }) as Record<string, unknown>;
    expect(up.truncated).toBe(true);
  });

  it('③ 两壳源码钉：上游 truncated 传播与 DAG 撞帽信号都在（⛔ 只改一壳）', () => {
    const ts = readFileSync(join(ROOT, 'shared', 'graphTiming.ts'), 'utf8');
    const rs = readFileSync(join(ROOT, 'src-tauri', 'src', 'protocol.rs'), 'utf8');
    expect(ts, 'TS 没传播上游 reply.truncated').toContain('(reply as { truncated?: boolean }).truncated');
    expect(rs, 'Rust 没传播上游 reply[truncated]').toMatch(/reply\s*\.get\("truncated"\)/);
    // 两壳 DAG 防御信号（撞帽即返回，不再裸 break）
    expect(ts).toContain('if (++visited > GRAPH_ANALYSIS_BUDGET) { truncated = true; break; }');
    expect(rs, 'Rust 撞帽仍置 truncated').toMatch(/if depth_min\.len\(\) > BUDGET \{\s*truncated = true;/);
  });
});
