// AI生成
// 深度审查回归网（2026-11-09）：钉住三处实证缺陷的修复——
//  ① renameAutoCells 曾把**所有**器件 label 改写成器件 key（含刚由 normalizeIoLabels 写好的端口名）
//  ② parseModulePorts 曾对非 ANSI 端口声明（`module m(a,b); input a,b;`）解析出零端口 ⇒ 假阳性拦编译
//  ③ estimateExpressionWidth 的复制拼接 `{N{expr}}` 分支曾因先撞拼接分支而成为死码（宽度永远 0）
import { describe, it, expect } from 'vitest';
import { normalizeIoLabels, renameAutoCells } from '../../src/lib/verilogCircuit';
import { validateModuleInterfaces } from '../../src/lib/verilogParse';

describe('renameAutoCells：只改 $auto 器件的标签，⛔ 株连其它器件的既有标签', () => {
  it('IO 端口标签不被器件 key 覆盖（normalizeIoLabels 之后跑也不丢）', () => {
    const circuit: any = {
      devices: {
        d0: { type: 'Input', net: 'clk', label: 'clk', attrs: { label: { text: 'clk' } } },
        d1: { type: 'Output', net: 'q', label: 'q' },
        '$auto$ff.cc:266:slice$781': { type: 'Dff', label: '$auto$ff.cc:266:slice$781' },
      },
      connectors: [{ from: { id: 'd0' }, to: { id: '$auto$ff.cc:266:slice$781' }, name: 'clk' }],
      subcircuits: {},
    };
    normalizeIoLabels(circuit);
    renameAutoCells(circuit);
    expect(circuit.devices.d0.label).toBe('clk');
    expect(circuit.devices.d1.label).toBe('q');
    const renamed = Object.keys(circuit.devices).find((k) => k !== 'd0' && k !== 'd1')!;
    expect((circuit.devices as any)[renamed].label).toBe(renamed);
  });
});

describe('parseModulePorts：非 ANSI 端口声明（IEEE 1364 合法）必须认得', () => {
  it('module m(a,b,s); input a,b; output s; 不再假阳性「端口不存在」', () => {
    const defs = 'module adder(a, b, s);\n input [7:0] a, b;\n output [7:0] s;\n assign s = a + b;\nendmodule';
    const top = 'module top; adder u(.a(x), .b(y), .s(z)); endmodule';
    const errs = validateModuleInterfaces([
      { name: 'adder.v', content: defs },
      { name: 'top.v', content: top },
    ]);
    expect(errs.filter((e) => /不存在/.test(e.message))).toEqual([]);
    expect(errs.filter((e) => /未连接/.test(e.message))).toEqual([]);
  });
});

describe('estimateExpressionWidth：复制拼接 {N{expr}} 的宽度必须算得出', () => {
  it('{2{4\'b0}} = 8 位 ⇒ 接 4 位端口要报宽度不匹配', () => {
    const defs = 'module m(input [3:0] d, output y); endmodule';
    const top = "module top; m u(.d({2{4'b0}}), .y(y)); endmodule";
    const errs = validateModuleInterfaces([
      { name: 'm.v', content: defs },
      { name: 'top.v', content: top },
    ]);
    expect(errs.some((e) => /宽度不匹配/.test(e.message))).toBe(true);
  });
});