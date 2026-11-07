/**
 * UI 拉齐批 B42 闸：签名帮助（端口提示）——
 *  ① portsOfModuleDecl（ANSI 头端口名清单／方向类型维数剥皮／#(parameter) 块跳过／零端口 []／
 *     非 ANSI null／无名段 null⛔ 半张表装全）；
 *  ② instContextBefore（例化实参表判定：模块名＝倒数第二标识符／activeIndex＝顶层逗号数／
 *     #(...) 参数块吞掉／$display 单标识符⛔ 误提／字符串内括号不计）；
 *  ③ signatureShapeFor（label 形／零端口 null／activeParameter 夹界）；
 *  ④ 接线钉（provider 双语言／触发字／索引台账同源／盘上真文读⛔ 旧快照）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parenSectionOf, splitTopLevel, portNameOf, portsOfModuleDecl,
  instContextBefore, signatureShapeFor,
} from '../../src/app/signatureHelp';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B42 ①：portsOfModuleDecl（ANSI 头）', () => {
  it('方向/类型/打包维剥皮＋序保文', () => {
    const decl = `module uart_tx(input wire clk, input rst_n, output reg [7:0] data, inout tri1 [3:0] bus);\nendmodule\n`;
    expect(portsOfModuleDecl(decl, 'uart_tx')).toEqual(['clk', 'rst_n', 'data', 'bus']);
  });
  it('#(parameter …) 参数块跳过（参数不是端口⛔ 混提）＋行注释块注释剥', () => {
    const decl = `// header\nmodule fifo #(parameter int W = 8 /* 宽 */) (input clk, input [W-1:0] din, output full);\nendmodule\n`;
    expect(portsOfModuleDecl(decl, 'fifo')).toEqual(['clk', 'din', 'full']);
  });
  it('零端口 module foo()＝[]；非 ANSI（头无端口表）＝null', () => {
    expect(portsOfModuleDecl('module foo();\nendmodule\n', 'foo')).toEqual([]);
    expect(portsOfModuleDecl('module foo;\ninput a;\nendmodule\n', 'foo')).toBeNull();
  });
  it('B57：非 ANSI 带裸名表**照样认**（方向在 body declare——头里裸标识符即名；旧注释误传「非 ANSI＝null」纠偏）', () => {
    const decl = 'module uart_tx(clk, rst_n, data);\ninput clk;\ninput rst_n;\ninput [7:0] data;\nendmodule\n';
    expect(portsOfModuleDecl(decl, 'uart_tx')).toEqual(['clk', 'rst_n', 'data']);
  });
  it('无名段＝null 整颗（⛔ 半张表装全）；模块名不在＝null', () => {
    expect(portsOfModuleDecl('module bar(input, output y);\nendmodule\n', 'bar')).toBeNull();
    expect(portsOfModuleDecl('module bar(input a);\nendmodule\n', 'nope')).toBeNull();
  });
  it('基础设施：parenSectionOf 配平／splitTopLevel 顶层切／portNameOf 末标识符', () => {
    expect(parenSectionOf('(a, (b), c) tail')).toBe('a, (b), c');
    expect(parenSectionOf('(a, (b)')).toBeNull();
    expect(splitTopLevel('a, (x, y), [1:0]')).toEqual(['a', ' (x, y)', ' [1:0]']);
    expect(portNameOf('input wire [7:0] data')).toBe('data');
    expect(portNameOf('')).toBeNull();
  });
});

describe('B42 ②：instContextBefore', () => {
  it('例化实参表判定＋activeIndex＝顶层逗号数', () => {
    expect(instContextBefore('uart_tx u_tx(')).toEqual({ module: 'uart_tx', activeIndex: 0 });
    expect(instContextBefore('uart_tx u_tx(clk, ')).toEqual({ module: 'uart_tx', activeIndex: 1 });
    expect(instContextBefore('foo u_f(a, $clog2(4), ')).toEqual({ module: 'foo', activeIndex: 2 });
  });
  it('#(...) 参数块吞掉再判词（参数化例化）', () => {
    expect(instContextBefore('fifo #(.W(8)) u_dut(clk, ')).toEqual({ module: 'fifo', activeIndex: 1 });
  });
  it('非例化＝null（$display 单标识符/分层引用/括号外）', () => {
    expect(instContextBefore('$display(')).toBeNull();
    expect(instContextBefore('foo.bar(')).toBeNull();
    expect(instContextBefore('assign a = b;')).toBeNull();
  });
  it('字符串内的括号逗号不计（"(" 与 "," 是字符不是结构）', () => {
    expect(instContextBefore('foo u_f("(", ')).toEqual({ module: 'foo', activeIndex: 1 });
    expect(instContextBefore('foo u_f("x,y"')).toEqual({ module: 'foo', activeIndex: 0 });
  });
});

describe('B42 ③：signatureShapeFor', () => {
  const hit = { name: 'uart_tx', path: 'rtl/uart_tx.v', line: 3, kind: 'module' as const };
  it('label 形＋activeParameter 夹界', () => {
    expect(signatureShapeFor(hit, ['clk', 'data'], 0)).toEqual({
      label: 'uart_tx(clk, data)', parameters: ['clk', 'data'], activeParameter: 0,
    });
    expect(signatureShapeFor(hit, ['clk', 'data'], 9)!.activeParameter).toBe(1);
  });
  it('零端口＝null（⛔ 摆空气泡装有用）', () => {
    expect(signatureShapeFor(hit, [], 0)).toBeNull();
  });
});

describe('B42 ④：接线钉（loadMonaco in IdeShell）', () => {
  it('provider 双语言＋触发字＋算子同源', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("import { instContextBefore, portsOfModuleDecl, signatureShapeFor } from './signatureHelp';");
    expect(shell).toContain("monaco.languages.registerSignatureHelpProvider('verilog', signatureProvider);");
    expect(shell).toContain("monaco.languages.registerSignatureHelpProvider('systemverilog', signatureProvider);");
    expect(shell).toContain("signatureHelpTriggerCharacters: ['(', ','],");
    expect(shell).toContain("signatureHelpRetriggerCharacters: [','],");
  });
  it('数据链＝索引台账同源＋命中文件盘上真文（⛔ 拿旧快照装新）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('const ctx = instContextBefore(before);');
    expect(shell).toContain('const hit = lookupDefinition(idx, ctx.module)[0];');
    expect(shell).toContain('portsOfModuleDecl((await bridgeReadSource(hit.path)).content, ctx.module)');
  });
});
