// R638：djsToVerilog（yosys 真吃的合成通道）定罪二修正身册——真打整函数。
// ①多位 Dff initial 位串不再静默丢（仿≠综分叉）；②部件内 IO 位宽 bump 外层 net（⛔ 声明偏窄），
// 未连口保持悬空旧形（不多造本地线）。
import { describe, expect, it } from 'vitest';
import { djsToVerilog } from '../../shared/djsVerilog';

describe('djsToVerilog R638 修复面', () => {
  it('多位 Dff initial 位串＝按串长前缀落条（旧形 /^[01]$/ 不匹配＝整条丢）', () => {
    const r = djsToVerilog([
      { id: 'd1', type: 'Dff', bits: 4, initial: '1010' },
      { id: 'L', isLink: true, source: { id: 'd1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'q', bits: 4 },
      { id: 'o1', type: 'Output', net: 'q' },
    ], 'part_top');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain("initial q = 4'b1010;");
    expect(r.verilog).toContain('always @(posedge');
  });

  it('纯 x/z 位串＝省 initial（默认本就是 x）；单字符 "1" 旧形兼容 1\'b1', () => {
    const xs = djsToVerilog([
      { id: 'd1', type: 'Dff', bits: 4, initial: 'xxxx' },
      { id: 'L', isLink: true, source: { id: 'd1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'q', bits: 4 },
      { id: 'o1', type: 'Output', net: 'q' },
    ], 'p');
    expect(xs.verilog).not.toContain('initial ');
    const one = djsToVerilog([
      { id: 'd1', type: 'Dff', initial: '1' },
      { id: 'L', isLink: true, source: { id: 'd1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'q' },
      { id: 'o1', type: 'Output', net: 'q' },
    ], 'p');
    expect(one.verilog).toMatch(/initial q = 1'b1;/);
  });

  it('部件内 IO 位宽 bump 外层 net：内口 8 位而线 1 位 ⇒ wire 声明 [7:0]（线组独立：中间隔 Non-IO 驱动）', () => {
    const r = djsToVerilog([
      { id: 'k1', type: 'Constant', constant: '1' },
      { id: 'sub', type: 'Subcircuit', celltype: 'widepart', subcircuitGraph: { cells: [{ type: 'Input', net: 'a', bits: 8 }, { type: 'Output', net: 'b', bits: 8 }] } },
      { id: 'L', isLink: true, source: { id: 'k1', port: 'out' }, target: { id: 'sub', port: 'a' }, netname: 'w', bits: 1 },
    ], 'top');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toMatch(/wire \[7:0\] w;/);
  });

  it('未连部件口＝悬空旧形（⛔ 为 bump 新建键造本地线）；连口正常挂线', () => {
    const r = djsToVerilog([
      { id: 'k1', type: 'Constant', constant: '1' },
      { id: 'sub', type: 'Subcircuit', celltype: 'pp', subcircuitGraph: { cells: [{ type: 'Input', net: 'a', bits: 8 }, { type: 'Output', net: 'ghost', bits: 3 }] } },
      { id: 'L', isLink: true, source: { id: 'k1', port: 'out' }, target: { id: 'sub', port: 'a' }, netname: 'w' },
    ], 'top');
    expect(r.verilog).not.toContain('.ghost(');
    expect(r.verilog).toContain('.a(w)');
  });

  it('毒子图零炸（R540/E3 守卫随动面：bump 臂吃的还是那颗 cells）', () => {
    const r = djsToVerilog([
      { id: 'sub', type: 'Subcircuit', celltype: 'pp', subcircuitGraph: { cells: { nope: 1 } } },
    ] as never, 'top');
    expect(r.errors.length + r.verilog.length).toBeGreaterThan(0);   // 诚实错误脸，⛔ TypeError
  });

  // ===== R654：ident 多对一碰撞＝合成静默短路（钉名唯一化面） =====
  it('R654 无碰撞＝逐字不变（金母零回归形・探针真形对账）', () => {
    const r = djsToVerilog([
      { id: 'i1', type: 'Input', net: 'clk' },
      { id: 'L', isLink: true, source: { id: 'i1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'q', bits: 4 },
      { id: 'o1', type: 'Output', net: 'o' },
    ], 'top');
    // Input 的 net 先钉名（IO 臂），线组同 root＝一个口名；Output 独立口另钉
    expect(r.verilog).toMatch(/input  clk,/);
    expect(r.verilog).toMatch(/output clk/);
    expect(r.verilog).not.toMatch(/_2/);
  });

  it('R654 中文同长线名「进位」「借位」同归 "__"＝第二颗后缀（⛔ 同名双驱动短路）', () => {
    const r = djsToVerilog([
      { id: 'c1', type: 'Constant', constant: '1' },
      { id: 'c2', type: 'Constant', constant: '0' },
      { id: 'g1', type: 'And' },
      { id: 'g2', type: 'And' },
      { id: 'L1', isLink: true, source: { id: 'c1', port: 'out' }, target: { id: 'g1', port: 'in1' }, netname: '进位' },
      { id: 'L2', isLink: true, source: { id: 'c2', port: 'out' }, target: { id: 'g2', port: 'in1' }, netname: '借位' },
    ], 'top');
    expect(r.errors).toEqual([]);
    const wires = (r.verilog.match(/^\s*wire .*;$/gm) || []).map((w) => w.trim());
    expect(wires.length).toBe(2);                                    // 旧形第二颗被 declared 跳＝只剩一条
    expect(wires).toContain('wire __;');
    expect(wires).toContain('wire ___2;');                           // "__"＋下划线分隔＋2
    const drivers = (r.verilog.match(/assign (\S+) =/g) || []).map((x) => x.slice(7, -2));
    expect(new Set(drivers).size).toBe(2);                           // 两颗 Constant 落不同线＝零短路
  });

  it('R654 线名恰撞兜底名 net_1＝唯一化照管（用户钉名先行占坑）', () => {
    const r = djsToVerilog([
      { id: 'c1', type: 'Constant', constant: '1' },
      { id: 'g1', type: 'And' },
      { id: 'g2', type: 'And' },
      { id: 'L1', isLink: true, source: { id: 'c1', port: 'out' }, target: { id: 'g1', port: 'in1' }, netname: 'net_1' },
      { id: 'L2', isLink: true, source: { id: 'g1', port: 'out' }, target: { id: 'g2', port: 'in1' } },
    ], 'top');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toMatch(/wire net_1;/);
    expect(r.verilog).toMatch(/wire net_1_2;/);                      // 兜底 net_1 让位后缀
  });
});
