// graph 肥胖靶·造档（本批①——块二欠的「图/模块量上去是另一条曲线」）：造一颗图肥胖工程。
// 形状（每一维单挑一根轴，文件数刻意小——这次量的是图不是档数）：
//  - wide.djs：2000 条平行链（in→and→out）＝10000 cells——画布族的宽靶（read/drc/loops/impact）。
//  - deep.djs：1 进 → 1000 颗 and 串链 → 1 出＝2003 cells——cone/paths/timingShape 的深靶。
//  - chain.v：1000 颗模块逐层实例化（chain_top→m0001→…→m0999）——compile.hierarchy 的深靶。
//  - wide.v：wide_top 平铺 2000 颗 child 实例——compile.hierarchy 的宽靶。
// 幂等清建。产物 .tmpbuild/scale-graph（⛔ 进仓）。量测本体＝tests/scale-graph.probe.cjs。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const PROJ = path.join(__dirname, '..', '.tmpbuild', 'scale-graph');

fs.rmSync(PROJ, { recursive: true, force: true });
fs.mkdirSync(PROJ, { recursive: true });
fs.writeFileSync(path.join(PROJ, '.verilogviz.json'), '{"circuits":[],"bindings":{}}\n');
fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');

// ── wide.djs：2000 平行链 ──
{
  const cells = [];
  for (let i = 0; i < 2000; i++) {
    cells.push({ id: `in_${i}`, type: 'Input', bits: 1, net: `n${i}`, order: i * 3, position: { x: 10, y: i * 30 } });
    cells.push({ id: `g_${i}`, type: 'And', bits: 1, label: `g_${i}`, inputs: 2, net: `m${i}`, order: i * 3 + 1, position: { x: 160, y: i * 30 } });
    cells.push({ id: `out_${i}`, type: 'Output', bits: 1, net: `o${i}`, order: i * 3 + 2, position: { x: 320, y: i * 30 } });
    cells.push({ id: `w${i}a`, type: 'Wire', bits: 1, isLink: true, source: { id: `in_${i}`, port: 'out' }, target: { id: `g_${i}`, port: 'in1' }, netname: `n${i}` });
    cells.push({ id: `w${i}a2`, type: 'Wire', bits: 1, isLink: true, source: { id: `in_${i}`, port: 'out' }, target: { id: `g_${i}`, port: 'in2' }, netname: `n${i}` });
    cells.push({ id: `w${i}b`, type: 'Wire', bits: 1, isLink: true, source: { id: `g_${i}`, port: 'out' }, target: { id: `out_${i}`, port: 'in' }, netname: `m${i}` });
  }
  fs.writeFileSync(path.join(PROJ, 'wide.djs'), JSON.stringify({ cells }));
  console.log('wide.djs cells=', cells.length);
}

// ── deep.djs：1000 颗 and 串链 ──
{
  const cells = [
    { id: 'head', type: 'Input', bits: 1, net: 'n0', order: 0, position: { x: 10, y: 10 } },
  ];
  for (let i = 0; i < 1000; i++) {
    cells.push({ id: `g_${i}`, type: 'And', bits: 1, label: `g_${i}`, inputs: 2, net: `n${i + 1}`, order: i + 1, position: { x: 60 + i * 40, y: 10 } });
  }
  cells.push({ id: 'tail', type: 'Output', bits: 1, net: 'n1001', order: 1001, position: { x: 60 + 1000 * 40, y: 10 } });
  cells.push({ id: 'w_head', type: 'Wire', bits: 1, isLink: true, source: { id: 'head', port: 'out' }, target: { id: 'g_0', port: 'in1' }, netname: 'n0' });
  for (let i = 0; i < 999; i++) {
    cells.push({ id: `w_${i}`, type: 'Wire', bits: 1, isLink: true, source: { id: `g_${i}`, port: 'out' }, target: { id: `g_${i + 1}`, port: 'in1' }, netname: `n${i + 1}` });
    cells.push({ id: `w_${i}b`, type: 'Wire', bits: 1, isLink: true, source: { id: `g_${i}`, port: 'out' }, target: { id: `g_${i + 1}`, port: 'in2' }, netname: `n${i + 1}` });
  }
  cells.push({ id: 'w_tail', type: 'Wire', bits: 1, isLink: true, source: { id: 'g_999', port: 'out' }, target: { id: 'tail', port: 'in' }, netname: 'n1000' });
  fs.writeFileSync(path.join(PROJ, 'deep.djs'), JSON.stringify({ cells }));
  console.log('deep.djs cells=', cells.length);
}

// ── chain.v：1000 深模块链 ──
{
  let s = '';
  for (let i = 0; i < 1000; i++) {
    const nxt = i + 1;
    s += i === 0
      ? `module chain_top(input wire a, output wire y);\n  m0001 u (.a(a), .y(y));\nendmodule\n`
      : nxt < 1000
        ? `module m${String(i).padStart(4, '0')}(input wire a, output wire y);\n  m${String(nxt).padStart(4, '0')} u (.a(a), .y(y));\nendmodule\n`
        : `module m0999(input wire a, output wire y);\n  assign y = a;\nendmodule\n`;
  }
  fs.writeFileSync(path.join(PROJ, 'chain.v'), s);
  console.log('chain.v modules=1000');
}

// ── wide.v：2000 颗平铺实例 ──
{
  // ⚠ 三颗在案：①入口模块写文件**首颗**（compile.hierarchy 以首颗为根——child 写前面＝total 1）；
  //   ②位选接法（.y(y[i])）解析器不吃（实例全蒸发）；③**同模块 2000 实例按模块型去重**（total 照 1）
  //   ——宽扇要 2000 颗**异名** child 才真撑宽度（这 gen 的写法就是终态，⛔ 改回同模块）。
  let s = 'module wide_top(input wire a);\n';
  for (let i = 0; i < 2000; i++) s += `  child${i} u${i} (.a(a));\n`;
  for (let i = 0; i < 2000; i++) s += `module child${i}(input wire a, output wire y);\n  assign y = ~a;\nendmodule\n`;
  fs.writeFileSync(path.join(PROJ, 'wide.v'), s);
  console.log('wide.v instances=2000（异名模块）bytes=', s.length);
}
console.log('造完 →', PROJ);
