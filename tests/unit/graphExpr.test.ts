// R488（设计稿 §3·第五种投影）：graph.expr 内核证人＋成对判据的 vitest 翼。
// 正本＝shared/graphExpr.ts；镜像＝src-tauri/src/protocol.rs 的 graph_expr_reply；
// 夹具＝shared/graphExprFixtures.json（TS 现跑生成，tests/.tmp-mcp-audit/gen-graph-expr-fixtures.cjs）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exprReply, EXPR_CAVEATS } from '../../shared/graphExpr';
import { graphReadReply, GraphBadArgs, GraphTooLarge, GRAPH_REPLY_CAP } from '../../shared/graphModel';

const ROOT = join(__dirname, '..', '..');
const fx = JSON.parse(readFileSync(join(ROOT, 'shared', 'graphExprFixtures.json'), 'utf8')) as {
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
  return exprReply(file, Buffer.byteLength(text, 'utf8'), text, args) as any;
};

describe('graph.expr 内核（R488·第五种投影）——夹具对拍＋语义钉＋文案闸＋反向自证', () => {
  it('① 夹具逐格对拍（与 cargo graph_expr_fixture_parity 吃同一份）', () => {
    expect(fx.cases.length, '夹具颗数（⛔ 空册＝尺聋）').toBeGreaterThanOrEqual(10);
    for (const c of fx.cases) {
      expect(c.tool, '本册只收 graph.expr').toBe('graph.expr');
      const text = readGolden(c.file);
      if (c.expect.__error) {
        expect(() => exprReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args), `${c.name}：该抛 ${c.expect.__error}`)
          .toThrowError(GraphBadArgs);
        continue;
      }
      const got = exprReply(c.file, Buffer.byteLength(text, 'utf8'), text, c.args);
      expect(got, `回包逐格对拍 · ${c.name}（语义漂了＝改一边没改另一边）`).toEqual(c.expect);
    }
  });

  it('② 主案 lexicon_seq 语义钉：DFF 三变体／FSM 三口恒全／Memory rd+wr 双行／Mux selw=1 三目（上游 muxInput 锚：sel ? in1 : in0）／Clock half-period 注／Constant 字面量', () => {
    const r = run('lexicon_seq.djs', {});
    expect(r.counts).toEqual({ cells: 26, nets: 21, lines: 12 });
    expect(r.exprLines, '素 DFF（仅 clk+d）＋arst 变体').toContain('q1 = DFF[c5](clk, d1; arst=rst)  // c5:Dff');
    expect(r.exprLines, 'srst+en 变体（extras 按端口表序）').toContain('q3 = DFF[c13](clk, din3; srst=rst, en=en3)  // c13:Dff');
    expect(r.exprLines, 'FSM 三口恒全').toContain('fout = FSM[c17](fin, clk, rst)  // c17:FSM');
    expect(r.exprLines, 'MEMRD 首行带配置注').toContain('r0 = MEMRD[c19:rd0](maddr; arst=rst, clk=mclk)  // c19:Memory words=4 abits=2 bits=4');
    expect(r.exprLines, 'MEMWR 无 LHS（副作用行）').toContain('MEMWR[c19:wr0](data=wdata, addr=maddr; clk=mclk)  // c19:Memory');
    expect(r.exprLines, 'Constant＝位串字面量（djsVerilog L246-247 同源）').toContain("maddr = 2'b01  // c20:Constant");
    expect(r.exprLines, 'Mux selw=1 三目：sel=1 选 in1（上游 muxInput 锚，in1 在前）').toContain('mxout = msel ? d2alt : q1  // c7:Mux');
    expect(r.exprLines, 'Clock half-period 注（io.mjs 缺省 100）').toContain('clk = CLK[c1]  // c1:Clock half-period=100ms');
  });

  it('③ 锥案 outputs=[r0]：MEMRD 行入锥＋同 cell 的 MEMWR 副作用行随保＋依赖链（mclk/maddr）入锥；cellMap 只收被引颗且 cN 恒全模型序', () => {
    const r = run('lexicon_seq.djs', { outputs: ['r0'] });
    expect(r.cone).toEqual({ roots: ['r0'], kept: 4, dropped: 8 });
    expect(r.counts.lines, '四行＝MEMRD＋MEMWR（副作用随同 cell）＋mclk＋maddr').toBe(4);
    expect(r.exprLines).toContain('MEMWR[c19:wr0](data=wdata, addr=maddr; clk=mclk)  // c19:Memory');
    expect(r.cellMap.map((m: any) => m.c), '锥下只收被引颗（c2/c19/c20），⛔ 重编号成 c1..c3').toEqual(['c2', 'c19', 'c20']);
    expect(r.cellMap.find((m: any) => m.c === 'c19').id, 'c19 ↔ mem 可互查').toBe('mem');
    expect(r.omissions, 'omissions 全模型口径（锥收窄下仍报全局）').toEqual({ dangling: 0, multiDriver: 0, undriven: 0, unknownPorts: 0, unconnectedOut: 0 });
  });

  it('④ 词表锥案 outputs=[sum4]：cellMap 全模型序 c29/c30 与行旁注可互查（⛔ 重编号）', () => {
    const r = run('lexicon_full.djs', { outputs: ['sum4'] });
    expect(r.cone).toEqual({ roots: ['sum4'], kept: 2, dropped: 41 });
    expect(r.exprLines).toEqual(['sum5 = x + y  // c29:Addition', 'sum4 = sum5[3:0]  // c30:BusSlice']);
    expect(r.cellMap.map((m: any) => `${m.c}:${m.id}`)).toEqual(['c29:a_add', 'c30:sl2']);
  });

  it('⑤ expand 三档（hier_shadow 正主）：shallow 出口悬空⇒0 行＋unconnectedOut=1；full 内层 DLATCH 行（宿主不发行）；none 走 UNKNOWN 支＋unknownPorts=1', () => {
    const shallow = run('hier_shadow.djs', {});
    expect(shallow.counts.lines).toBe(0);
    expect(shallow.omissions.unconnectedOut, 's1 出口悬空如实计数').toBe(1);
    const full = run('hier_shadow.djs', { expand: 'full' });
    expect(full.exprLines).toContain('q = DLATCH[c6](sig)  // c6:Dff');
    expect(full.omissions.unconnectedOut).toBe(1);
    const none = run('hier_shadow.djs', { expand: 'none' });
    expect(none.exprLines).toContain('UNKNOWN[c3: Subcircuit](sig)  // c3:Subcircuit');
    expect(none.omissions.unknownPorts).toBe(1);
  });

  it('⑥ drc_net5：裸 MEM 行（无任何 rd/wr 口——⛔ 静默丢）＋omissions（undriven=1/unconnectedOut=6，判据与 graph.drc 同源）', () => {
    const r = run('drc_net5.djs', {});
    expect(r.exprLines).toContain('MEM[c13]()  // c13:Memory words=8 abits=2 bits=1');
    expect(r.omissions).toEqual({ dangling: 0, multiDriver: 0, undriven: 1, unknownPorts: 0, unconnectedOut: 6 });
  });

  it('⑦ 词表大案 lexicon_full spot：MUX 多行（selw=2/1Hot/Sparse）／Bus 三件套（Group{}/Ungroup LSB-first/Slice[hi:lo]）／位扩展／归约前缀族', () => {
    const r = run('lexicon_full.djs', {});
    expect(r.counts.lines).toBe(43);
    expect(r.exprLines).toContain('mxout = MUX[c12:2](sel, x, y, k, hi)  // c12:Mux');
    expect(r.exprLines, 'BusGroup＝concat，in0=MSB').toContain('bgout = {b, m2, b2}  // c18:BusGroup');
    expect(r.exprLines, 'BusUngroup 逐 out 口 LSB-first 累加').toContain('lo3 = bgout[2:0]  // c20:BusUngroup');
    expect(r.exprLines, 'count=1 的 BusSlice＝单下标').toContain('hi1 = bgout[3]  // c20:BusUngroup');
    expect(r.exprLines).toContain('mid2 = x[2:1]  // c23:BusSlice');
    expect(r.exprLines, 'ZeroExtend＝pad 个 0 拼前').toContain("zxout = {3'b0, b}  // c25:ZeroExtend");
    expect(r.exprLines, 'SignExtend 黑盒短编号').toContain('sxout = SEXT[c27: 2>4](m2)  // c27:SignExtend');
    expect(r.exprLines, '归约族前缀式').toContain('andr = &x  // c63:AndReduce');
  });

  it('⑧ verdict 支透传：坏 JSON⇒PARSE_ERROR 支原样回（⛔ 抛炸）', () => {
    const bad = exprReply('x.djs', 9, '{not json', {}) as any;
    expect(bad.verdict).toBe('PARSE_ERROR');
  });

  it('⑨ 文案闸：EXPR_CAVEATS 五条逐字（第五种投影正主分工/整线向量粒度/黑盒割点/Memory 只报配置/omissions 全模型口径）＋truncated=false 在册', () => {
    const r = run('lexicon_seq.djs', {});
    expect(r.caveats, '五条一条不多一条不少（文案闸：删一字即红）').toEqual(EXPR_CAVEATS);
    expect(r.caveats.join('\n')).toContain('expr 是 .djs 的第五种投影');
    expect(r.caveats.join('\n')).toContain('粒度＝整线向量');
    expect(r.caveats.join('\n')).toContain('黑盒族（DFF/DLATCH/FSM/MEMRD/MEMWR/MUX 多行/SEXT/SUB/UNKNOWN）是割点不是展开');
    expect(r.caveats.join('\n')).toContain('Memory 只报端口行与配置注');
    expect(r.caveats.join('\n')).toContain('omissions 是全模型口径计数');
    expect(r.truncated).toBe(false);
  });

  it('⑩ 反向自证钉：half_adder 的 Xor 改 And⇒s 行必变 `a & b`（判定真吃图，不是背数）', () => {
    const text = readGolden('half_adder.djs').replace(/"type":"Xor"/g, '"type":"And"');
    const r = exprReply('half_adder.djs', Buffer.byteLength(text, 'utf8'), text, {}) as any;
    expect(r.exprLines).toContain('s = a & b  // c3:And');
    expect(r.exprLines).toContain('c = a & b  // c4:And');
  });
});

// ── R488：envelopeCap 模型层选项＋expr 输出拒单帽（不会拿截断冒充全表达式——§3.3） ──────
describe('R488 · 模型层 envelopeCap（内部选项）＋expr 拒单帽', () => {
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

  it('① 小图（夹具黄金案）：expr 输出照常、truncated=false——拒单帽⛔ 误伤正常路径', () => {
    const r = run('lexicon_seq.djs', {});
    expect(r.truncated).toBe(false);
    expect(r.counts.lines).toBe(12);
  });

  it('② graphReadReply 的 envelopeCap（R488 内部选项）：缺省照旧 64KB 截断；false＝模型层免截（graph.expr 拿完整模型的正身）', () => {
    const text = bigChain(800);
    const def = graphReadReply('big.djs', Buffer.byteLength(text, 'utf8'), text, { expand: 'shallow' }) as any;
    expect(def.truncated, '缺省行为零变化：大图照旧截断').toBe(true);
    const full = graphReadReply('big.djs', Buffer.byteLength(text, 'utf8'), text, { expand: 'shallow', envelopeCap: false }) as any;
    expect(full.truncated, 'envelopeCap:false＝模型层免截（与 Rust graph_model_json 层拆同构）').toBe(false);
    expect(full.cells.length, '免截后模型颗数一颗不少').toBe(802);
  });

  it('③ expr 输出超 64KB＝GraphTooLarge 拒单带实测字节数（不会拿截断冒充全表达式——§3.3 正身）', () => {
    const text = bigChain(800);
    expect(() => exprReply('big.djs', Buffer.byteLength(text, 'utf8'), text, {}))
      .toThrowError(GraphTooLarge);
    try { exprReply('big.djs', Buffer.byteLength(text, 'utf8'), text, {}); } catch (e) {
      const msg = (e as Error).message;
      expect(msg, '拒单带实测字节数与帽值').toMatch(new RegExp(`实测 \\d+ 字节 > 帽 ${GRAPH_REPLY_CAP}`));
      expect(msg, '拒单提示 outputs 收窄').toContain('outputs');
    }
  });

  it('④ 收窄解法正主：同图 outputs 收窄到小簇⇒过帽照常回（拒单帽的出路是收窄不是截断）', () => {
    const text = bigChain(800);
    const full = graphReadReply('big.djs', Buffer.byteLength(text, 'utf8'), text, { expand: 'shallow', envelopeCap: false }) as any;
    const tail = full.nets.find((n: any) => n.members.some((m: any) => m.cell === 'g799' && m.port === 'out'));
    expect(tail, 'g799 出口 net 在场（收窄目标）').toBeDefined();
    const r = exprReply('big.djs', Buffer.byteLength(text, 'utf8'), text, { outputs: ['a'] }) as any;
    expect(r.counts.lines, 'outputs=[a]（Button/Input 自由叶无行）⇒零行过帽——收窄的极端案照常回').toBe(0);
    expect(r.cone).toEqual({ roots: ['a'], kept: 0, dropped: 800 });
  });
});
