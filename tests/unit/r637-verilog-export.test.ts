// R637：沙盒网表导出（sandboxVerilog）定罪二修的正身册——真打 generateVerilog（paper 全 mock
// 可整函数直调，非薄 UI）：①多位 Dff initial＝位串按实际位宽落 'b（旧形 1'b1010 语法垃圾）
// ②net 位宽取 max(线属性, 格声明)（引擎口定义才是真相，字据 .tmpbuild/r637-probe.out）。
import { describe, expect, it } from 'vitest';
import { generateVerilog } from '../../src/utils/sandboxVerilog';

const mkCell = (id: string, type: string, attrs: Record<string, unknown> = {}) => ({
  id,
  get: (k: string) => (k === 'type' ? type : attrs[k]),
});
const mkLink = (id: string, source: { id: string; port: string }, target: { id: string; port: string }, attrs: Record<string, unknown> = {}) => ({
  id,
  isLink: () => true,
  get: (k: string) => (k === 'source' ? source : k === 'target' ? target : attrs[k]),
});

function paper(cells: unknown[], links: unknown[]) {
  return { model: { getCells: () => [...cells, ...links], getLinks: () => links } };
}

describe('sandboxVerilog R637 修复面', () => {
  it('多位 Dff initial 位串＝按实际位宽前缀（⛔ 1\'b1010 垃圾形）', () => {
    const out = generateVerilog(paper(
      [mkCell('d1', 'Dff', { bits: 4, initial: '1010' })],
      [mkLink('l1', { id: 'd1', port: 'out' }, { id: 'lamp', port: 'in' }, { netname: 'q', bits: 4 })],
    ));
    expect(out).toContain("initial q = 4'b1010;");
    expect(out).not.toContain("1'b1010");
    expect(out).toContain('always @(posedge');
  });

  it('全 x 位串 initial＝省 initial（引擎默认即 x，写出反成假赋值）', () => {
    const out = generateVerilog(paper(
      [mkCell('d1', 'Dff', { bits: 4, initial: 'xxxx' })],
      [mkLink('l1', { id: 'd1', port: 'out' }, { id: 'lamp', port: 'in' }, { bits: 4 })],
    ));
    expect(out).not.toContain('initial ');
    expect(out).toContain('always @(posedge');
  });

  it('单字符旧档 initial="1" 兼容：1\'b1 原形（位宽前缀＝串长）', () => {
    const out = generateVerilog(paper(
      [mkCell('d1', 'Dff', { initial: '1' })],
      [mkLink('l1', { id: 'd1', port: 'out' }, { id: 'lamp', port: 'in' })],
    ));
    expect(out).toContain("initial ");
    expect(out).toMatch(/initial \S+ = 1'b1;/);
  });

  it('net 位宽＝max(线属性, 格声明)：Input bits=8 而线属性缺 → input [7:0]', () => {
    const out = generateVerilog(paper(
      [mkCell('i1', 'Input', { bits: 8 }), mkCell('o1', 'Output', {})],
      [mkLink('l1', { id: 'i1', port: 'out' }, { id: 'o1', port: 'in' }, { netname: 'bus' })],
    ));
    expect(out).toContain('input  [7:0] bus');
    expect(out).toContain('output [7:0] bus');
  });

  it('线位宽反超格声明（扇出汇）＝取线；两缺＝1-bit 老形零漂移', () => {
    const wide = generateVerilog(paper(
      [mkCell('i1', 'Input', { bits: 1 }), mkCell('o1', 'Output', {})],
      [mkLink('l1', { id: 'i1', port: 'out' }, { id: 'o1', port: 'in' }, { netname: 'n', bits: 4 })],
    ));
    expect(wide).toContain('input  [3:0] n');
    const plain = generateVerilog(paper(
      [mkCell('i1', 'Input', {}), mkCell('o1', 'Output', {})],
      [mkLink('l1', { id: 'i1', port: 'out' }, { id: 'o1', port: 'in' }, { netname: 'n' })],
    ));
    expect(plain).toContain('input  n');
    expect(plain).not.toMatch(/input\s+\[\d+:\0\]/);
  });
});
