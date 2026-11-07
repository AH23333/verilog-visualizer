// 规模验证·造档（块二）：造一个 5000 文件的分层 Verilog 工程（含层次化模块）＋少量分层 .djs
// （graph.read 的靶）。幂等清建。产物落在 .tmpbuild/scale-proj（⛔ 进仓）。
// 跑法：`node tests/scale-proj-gen.cjs`（量测本体在 tests/scale-real.probe.cjs）。
//
// 形状（要"像真工程"，不是 5000 颗孤儿）：
//  - 目录树：src/ 下 20 个包目录（pkg00..pkg19），每包 250 颗 .v；顶层 top.v 在根。
//  - 层次：每颗模块实例化"下一层"的两颗（id 翻倍增长），形成深 ~12 层的实例树；
//    端口/位宽/参数全带（`WIDTH` 参数、`clk/rst_n`、8 位总线）——解析器/搜索/graph 都吃真形状。
//  - 少量 .vh 头（宏）与 .sv（SystemVerilog 脸）各 40 颗混在包里（5000 总数含）。
//  - .djs：30 颗分层沙盒（parts 20 颗小电路＋顶层 demo.djs 链式引用）＋各目录 .verilogviz.json 绑定表。
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const PROJ = path.join(ROOT, '.tmpbuild', 'scale-proj');

const FILES = 5000;
const PKGS = 20;
const PER_PKG = Math.floor(FILES / PKGS);   // 250

fs.rmSync(PROJ, { recursive: true, force: true });
fs.mkdirSync(PROJ, { recursive: true });

let made = 0;
const hdr = (i) => `\`define SCALE_W_${i} ${(i % 4 + 1) * 8}\n`;
for (let p = 0; p < PKGS; p++) {
  const dir = path.join(PROJ, 'src', `pkg${String(p).padStart(2, '0')}`);
  fs.mkdirSync(dir, { recursive: true });
  for (let k = 0; k < PER_PKG; k++) {
    const g = p * PER_PKG + k;   // 全局序号
    const name = `m${String(g).padStart(4, '0')}`;
    const c1 = g * 2 + 1, c2 = g * 2 + 2;
    const kids = c1 < FILES ? `  ${`m${String(c1).padStart(4, '0')}`} #(.WIDTH(WIDTH)) u_child0 (.clk(clk), .rst_n(rst_n), .din(din), .dout(dout_lo));\n  ${`m${String(c2).padStart(4, '0')}`} #(.WIDTH(WIDTH)) u_child1 (.clk(clk), .rst_n(rst_n), .din(dout_lo), .dout(dout));\n  wire [WIDTH-1:0] dout_lo;` : '  assign dout = din ^ {WIDTH{1\'b1}};';
    const body = `// pkg${p} unit ${k}（规模探针合成——层次树的第 ${g} 颗节点）
module ${name} #(parameter WIDTH = 8) (
  input  wire             clk,
  input  wire             rst_n,
  input  wire [WIDTH-1:0] din,
  output wire [WIDTH-1:0] dout
);
${kids}
endmodule
`;
    const ext = g % 125 === 124 ? '.sv' : (g % 125 === 62 ? '.vh' : '.v');
    fs.writeFileSync(path.join(dir, name + ext), ext === '.vh' ? hdr(g) : body);
    made++;
  }
}
// 顶层：实例化第 0 颗
fs.writeFileSync(path.join(PROJ, 'top.v'), `module top(input wire clk, input wire rst_n, input wire [7:0] din, output wire [7:0] dout);\n  m0000 #(.WIDTH(8)) u0 (.clk(clk), .rst_n(rst_n), .din(din), .dout(dout));\nendmodule\n`);
made++;

// .djs：20 颗部件＋一颗链式顶层（graph.read 的层次靶）
const partsDir = path.join(PROJ, 'parts');
fs.mkdirSync(partsDir, { recursive: true });
const cell = (id, type, x, y) => ({ id, type, x, y });
for (let i = 0; i < 20; i++) {
  const cells = [
    cell('in1', 'input', 40, 80), cell('g1', 'and', 160, 80), cell('out1', 'output', 280, 80),
    { id: 'w1', type: 'wire', source: 'in1', target: 'g1' }, { id: 'w2', type: 'wire', source: 'g1', target: 'out1' },
  ];
  fs.writeFileSync(path.join(partsDir, `part_${String(i).padStart(2, '0')}.djs`), JSON.stringify({ cells }));
}
// 顶层 demo.djs：链式引用 part_00..part_03（celltype → 部件文件，四层链）
{
  const cells = [];
  for (let i = 0; i < 4; i++) cells.push({ id: `u${i}`, type: `part_0${i}`, x: 60 + i * 140, y: 100 });
  fs.writeFileSync(path.join(PROJ, 'demo.djs'), JSON.stringify({ cells }));
  // 绑定表：celltype → 部件文件（目录有部件就有表）
  const bindings = {};
  for (let i = 0; i < 4; i++) bindings[`part_0${i}`] = `parts/part_0${i}.djs`;
  fs.writeFileSync(path.join(PROJ, '.verilogviz.json'), JSON.stringify({ bindings }, null, 1) + '\n');
}
console.log(`scale-proj 就位：${made} 颗源码（.v/.sv/.vh）＋20 颗 .djs 部件＋1 颗顶层 demo.djs＋绑定表 @ ${PROJ}`);
