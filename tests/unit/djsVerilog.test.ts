// `.djs` → Verilog 转换器（R152 / M2）单元闸：纯函数，无 vscode/DOM 依赖。
import { describe, it, expect } from 'vitest';
import { djsToVerilog } from '../../extension/src/djsVerilog';

const wire = (id: string, sId: string, sPort: string, tId: string, tPort: string, bits = 1) =>
  ({ id, isLink: true, bits, source: { id: sId, port: sPort }, target: { id: tId, port: tPort } });

describe('djsToVerilog：基础组合电路', () => {
  it('Input/Output + 与门 ⇒ module 端口 + and 例化', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'i2', type: 'Input', net: 'b' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'g', type: 'And' },
      wire('w1', 'i1', 'out', 'g', 'in1'),
      wire('w2', 'i2', 'out', 'g', 'in2'),
      wire('w3', 'g', 'out', 'o1', 'in'),
    ];
    const r = djsToVerilog(cells as never, 'adder');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain('module adder (');
    expect(r.verilog).toContain('input  a');
    expect(r.verilog).toContain('input  b');
    expect(r.verilog).toContain('output y');
    expect(r.verilog).toContain('and g1 (y, a, b);');
    expect(r.verilog.trimEnd().endsWith('endmodule')).toBe(true);
  });

  it('中间 net（无 IO/无名）⇒ 声明 wire net_N 并连起来', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'i2', type: 'Input', net: 'b' },
      { id: 'g1', type: 'And' },
      { id: 'g2', type: 'Not' },
      { id: 'o1', type: 'Output', net: 'y' },
      wire('w1', 'i1', 'out', 'g1', 'in1'),
      wire('w2', 'i2', 'out', 'g1', 'in2'),
      wire('w3', 'g1', 'out', 'g2', 'in'),
      wire('w4', 'g2', 'out', 'o1', 'in'),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toMatch(/wire net_\d+;/);
    expect(r.verilog).toContain('not g2 (y, net_');
  });

  it('多位总线按 bits 出 range', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a', bits: 8 },
      { id: 'o1', type: 'Output', net: 'y', bits: 8 },
      { id: 'g', type: 'And' },
      wire('w1', 'i1', 'out', 'g', 'in1', 8),
      wire('w2', 'g', 'out', 'o1', 'in', 8),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.verilog).toContain('input  [7:0] a');
    expect(r.verilog).toContain('output [7:0] y');
  });

  it('D 触发器 ⇒ initial + always @(posedge)', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'd' },
      { id: 'i2', type: 'Input', net: 'clk' },
      { id: 'o1', type: 'Output', net: 'q' },
      { id: 'ff', type: 'Dff', initial: '0' },
      wire('w1', 'i1', 'out', 'ff', 'in'),
      wire('w2', 'i2', 'out', 'ff', 'clk'),
      wire('w3', 'ff', 'out', 'o1', 'in'),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain("initial q = 1'b0;");
    expect(r.verilog).toContain('always @(posedge clk) q <= d;');
  });
});

describe('djsToVerilog：子电路与硬报错', () => {
  it('Subcircuit ⇒ 例化 celltype，端口取内部图 IO net', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'i2', type: 'Input', net: 'b' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'sc', type: 'Subcircuit', celltype: 'mux', subcircuitGraph: { cells: [
        { type: 'Input', net: 'sel' }, { type: 'Input', net: 'd' }, { type: 'Output', net: 'o' },
      ] } },
      wire('w1', 'i1', 'out', 'sc', 'sel'),
      wire('w2', 'i2', 'out', 'sc', 'd'),
      wire('w3', 'sc', 'o', 'o1', 'in'),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain('mux sub1 (');
    expect(r.verilog).toContain('.sel(a)');
    expect(r.verilog).toContain('.d(b)');
    expect(r.verilog).toContain('.o(y)');
  });

  it('不支持器件（Memory）⇒ 硬报错，⛔ 出 Verilog', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'mem', type: 'Memory' },
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.verilog).toBe('');
    expect(r.errors.length).toBe(1);
    expect(r.errors[0]).toContain('Memory');
  });

  it('Subcircuit 缺内部图 ⇒ 硬报错', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'sc', type: 'Subcircuit', celltype: 'mux' },
      wire('w1', 'i1', 'out', 'sc', 'sel'),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.errors.length).toBe(1);
    expect(r.errors[0]).toContain('mux');
  });

  // ── R540/r19 E3：内部图毒件不再 TypeError 炸穿整个 buildClosure（与 Rust 镜像同脸）──
  // 旧形：subcircuitGraph.cells 非数组 → `.filter` TypeError／颗为 null → `n.type` TypeError
  // ⇒ compileClosure 的 djsToVerilog 调用点无 try/catch ⇒ compile promise reject、
  // 画布清台、"Cannot read properties of null" 冒充诊断。修＝非数组当无图、毒颗跳过
  // ⇒ 折既有「缺内部图／无可辨识端口」诚实错误（Rust djs_part_instances 的 as_array 同脸）。
  it('R540 E3：内部图 cells 非数组 ⇒ 折「缺内部图」硬报错，⛔ TypeError 炸穿 compile', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'sc', type: 'Subcircuit', celltype: 'mux', subcircuitGraph: { cells: { i1: { type: 'Input' } } } },
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.verilog).toBe('');
    expect(r.errors.length).toBe(1);
    expect(r.errors[0]).toContain('缺内部图');
  });

  it('R540 E3：内部图颗含 null ⇒ 毒颗跳过，活的 IO 照常出端口', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'sc', type: 'Subcircuit', celltype: 'mux', subcircuitGraph: { cells: [
        null,
        { type: 'Input', net: 'd' },
        { type: 'Output', net: 'o' },
      ] } },
      wire('w1', 'i1', 'out', 'sc', 'd'),
      wire('w2', 'sc', 'o', 'o1', 'in'),
    ];
    const r = djsToVerilog(cells as never, 'm');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain('mux sub1 (');
    expect(r.verilog).toContain('.d(a)');
    expect(r.verilog).toContain('.o(y)');
  });
});

// ── R481/#224（审查档 §7-6）：向量门不再塞 1 位原语；未接输入按位号垫 x ──────────
// 旧形 `and g1 ([3:0]y, [3:0]a, [3:0]b)` 是非法 Verilog（门原语只驱动标量），
// yosys 会拒或只接最低位＝静默错。多位门改 assign 位运算（Verilog 天然逐位）；
// 1 位门保留原语例化（既有网表形状不变）。
describe('R481/#224 · 向量门与位号占位', () => {
  const vectorGate = (type: string, bits = 4) => [
    { id: 'i1', type: 'Input', net: 'a', bits },
    { id: 'i2', type: 'Input', net: 'b', bits },
    { id: 'g1', type, bits },
    { id: 'o1', type: 'Output', net: 'y', bits },
    { id: 'w1', type: 'Wire', isLink: true, bits, source: { id: 'i1', port: 'out' }, target: { id: 'g1', port: 'in1' }, netname: 'a' },
    { id: 'w2', type: 'Wire', isLink: true, bits, source: { id: 'i2', port: 'out' }, target: { id: 'g1', port: 'in2' }, netname: 'b' },
    { id: 'w3', type: 'Wire', isLink: true, bits, source: { id: 'g1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'y' },
  ];
  const expectAssign = {
    And: 'assign y = a & b;', Or: 'assign y = a | b;', Xor: 'assign y = a ^ b;',
    Nand: 'assign y = ~(a & b);', Nor: 'assign y = ~(a | b);', Xnor: 'assign y = ~(a ^ b);',
  } as Record<string, string>;

  it('六类多位门全走 assign 位运算（⛔ 1 位门原语）', () => {
    for (const [t, want] of Object.entries(expectAssign)) {
      const r = djsToVerilog(vectorGate(t) as never, 'v');
      expect(r.errors, `${t} 报错了`).toEqual([]);
      expect(r.verilog, `${t} 没走位运算 assign`).toContain(want);
      expect(r.verilog, `${t} 回潮到门原语＝非法 Verilog`).not.toMatch(/\b(and|or|xor|nand|nor|xnor) g\d+ \(/);
    }
  });

  it('多位 Not 走 `assign y = ~a;`（Not 的端口名是裸 in，⛔ 漏接）', () => {
    const cells = [
      { id: 'i1', type: 'Input', net: 'a', bits: 4 },
      { id: 'g1', type: 'Not', bits: 4 },
      { id: 'o1', type: 'Output', net: 'y', bits: 4 },
      { id: 'w1', type: 'Wire', isLink: true, bits: 4, source: { id: 'i1', port: 'out' }, target: { id: 'g1', port: 'in' }, netname: 'a' },
      { id: 'w3', type: 'Wire', isLink: true, bits: 4, source: { id: 'g1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'y' },
    ];
    const r = djsToVerilog(cells as never, 'v');
    expect(r.verilog, 'Not 的裸 `in` 端口没被识别＝错垫 1\'bx').toContain('assign y = ~a;');
  });

  it('1 位门仍走原语例化（⛔ 顺手把 1 位网表形状也改了）', () => {
    const r = djsToVerilog(vectorGate('And', 1) as never, 'v');
    expect(r.verilog).toContain('and g1 (y, a, b);');
    expect(r.verilog).not.toContain('assign y = a & b;');
  });

  it('未接输入按位号垫 x：in1 缺、in2 有线 ⇒ 首位 x，⛔ 尾补错线', () => {
    const cells = [
      { id: 'i2', type: 'Input', net: 'b' },
      { id: 'g1', type: 'And' },
      { id: 'o1', type: 'Output', net: 'y' },
      { id: 'w2', type: 'Wire', isLink: true, source: { id: 'i2', port: 'out' }, target: { id: 'g1', port: 'in2' }, netname: 'b' },
      { id: 'w3', type: 'Wire', isLink: true, source: { id: 'g1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'y' },
    ];
    const r = djsToVerilog(cells as never, 'v');
    // in1 缺 ⇒ (y, 1'bx, b)；旧形尾补会成 (y, b, 1'bx)＝把 b 错接到 in1 位
    expect(r.verilog).toContain("and g1 (y, 1'bx, b);");
    expect(r.verilog).not.toContain("and g1 (y, b, 1'bx);");
  });
});

// ── R481/#224 续：IO 变体按 gateSystem.unIoUi 归一化（既有产品裁决，⛔ 自造语义）──
describe('R481/#224 · Button/Clock/Lamp 归一化', () => {
  const ioChain = (inType: string, outType: string) => [
    { id: 'i1', type: inType, net: 'a', label: 'a' },
    { id: 'i2', type: 'Input', net: 'b' },
    { id: 'g1', type: 'And' },
    { id: 'o1', type: outType, net: 'y', label: 'y' },
    { id: 'w1', type: 'Wire', isLink: true, source: { id: 'i1', port: 'out' }, target: { id: 'g1', port: 'in1' }, netname: 'a' },
    { id: 'w2', type: 'Wire', isLink: true, source: { id: 'i2', port: 'out' }, target: { id: 'g1', port: 'in2' }, netname: 'b' },
    { id: 'w3', type: 'Wire', isLink: true, source: { id: 'g1', port: 'out' }, target: { id: 'o1', port: 'in' }, netname: 'y' },
  ];
  it('Button→Input / Lamp→Output：不再硬报错，输出 input/output 端口', () => {
    const r = djsToVerilog(ioChain('Button', 'Lamp') as never, 'v');
    expect(r.errors, 'Button 旧形硬报错＝日常「按钮+灯」电路编译不了').toEqual([]);
    expect(r.verilog).toContain('input  a');
    expect(r.verilog).toContain('output y');
    expect(r.verilog).toContain('and g1 (y, a, b);');
  });
  it('Clock→Input：⛔ 再生成不可综合的 `initial forever #...`', () => {
    const cells = ioChain('Clock', 'Lamp');
    (cells[0] as any).propagation = 100;
    const r = djsToVerilog(cells as never, 'v');
    expect(r.errors).toEqual([]);
    expect(r.verilog).toContain('input  a');
    expect(r.verilog, 'Clock 的 TB 级 forever 不该进可综合 Verilog').not.toContain('forever #');
    expect(r.verilog).not.toContain('initial begin');
  });
  it('NumEntry/NumDisplay/Display7 同族归一化', () => {
    for (const [i, o] of [['NumEntry','NumDisplay'],['Input','Display7']]) {
      const r = djsToVerilog(ioChain(i, o) as never, 'v');
      expect(r.errors, `${i}/${o} 仍被硬报错`).toEqual([]);
      expect(r.verilog).toContain('input  a');
    }
  });
});
