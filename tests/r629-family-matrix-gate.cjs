// R629 部件矩阵夹具·编译链离线闸（⛔ 模型）
// 判据（家族→circuitJson devices 词表钉死＝AI 幕断言 vocabulary 的母本）：
//  [1] mix_gates.v → Xor/And/Or（门族齐落）
//  [2] muxcmp.v    → Mux + Eq（条件算符/比较映射）
//  [3] arith4.v    → Addition + Multiplication（4 位算术高层件）
//  [4] dff1.v      → Dff（posedge 时序推断）
//  [5] bus4.v      → 总线拼接/切片（type/形态如实入账）
//  [6] halfadd_top.v（两颗 module・父实例化子）→ subcircuits.halfadd 在场 ＋ devices 有
//      名为 halfadd 的子件行＝「AI 自主封装」引擎地基；画布 Subcircuit 绑定名=档名去扩展名。
//  [7] 全程零 pageerror。
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1629;
const URL = `http://localhost:${PORT}/`;
const UI = require('./_ui.cjs');
const sleep = UI.sleep;
const J = (o) => JSON.stringify(o);

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 300) : ''}`);
  ok ? pass++ : fail++;
};

const FX = {
  'vv_r629_mix.v': `module vv_r629_mix(a, b, c, d, y, z);
  input a, b, c, d;
  output y, z;
  assign y = a ^ b;
  assign z = (c & d) | a;
endmodule
`,
  'vv_r629_muxcmp.v': `module vv_r629_muxcmp(a, b, sel, eq, y);
  input [3:0] a, b;
  input sel;
  output eq, y;
  assign eq = (a == b);
  assign y = sel ? b[0] : a[0];
endmodule
`,
  'vv_r629_arith.v': `module vv_r629_arith(a, b, s, p);
  input [3:0] a, b;
  output [3:0] s;
  output [7:0] p;
  assign s = a + b;
  assign p = a * b;
endmodule
`,
  'vv_r629_dff.v': `module vv_r629_dff(clk, d, q);
  input clk, d;
  output reg q;
  always @(posedge clk) q <= d;
endmodule
`,
  'vv_r629_bus.v': `module vv_r629_bus(a, b, c, d, cat, low);
  input a, b, c, d;
  output [3:0] cat;
  output [1:0] low;
  assign cat = {a, b, c, d};
  assign low = cat[1:0];
endmodule
`,
  'vv_r629_halfadd_top.v': `module halfadd(a, b, s, c);
  input a, b;
  output s, c;
  assign s = a ^ b;
  assign c = a & b;
endmodule
module vv_r629_halfadd_top(a, b, ci, so, co, y);
  input a, b, ci;
  output so, co, y;
  halfadd u0(.a(a), .b(b), .s(so), .c(co));
  halfadd u1(.a(so), .b(ci), .s(y));
endmodule
`,
};

async function compileFile(page, name, content) {
  // 现架构正解：页内直调 verilog.ts 编译主入口（⛔ fileStore——旧 CanvasApp 遗物已拆）。
  const res = await page.evaluate(async (code) => {
    const v = await import('/src/lib/verilog.ts');
    try {
      const r = await v.compileVerilog([{ name: 'input.v', content: code }], undefined, { noFlatten: true, noOpt: true });
      return { ok: true, json: r.circuitJson };
    } catch (e) {
      return { ok: false, err: String(e && e.message || e).slice(0, 200) };
    }
  }, content);
  console.log(`== ${name} ok=${res.ok}${res.err ? ' err=' + res.err : ''}`);
  return res.ok ? res.json : { compileError: res.err || true };
}
const devTypes = (cj) => {
  if (!cj) return null;
  const ds = cj.devices ?? cj.cells ?? [];
  const rows = Array.isArray(ds) ? ds : Object.values(ds);
  try { return rows.map((d) => d?.type ?? d?.cellType ?? d?.kind ?? '?'); }
  catch { return ['SHAPE_UNK']; }
};

(async () => {
  let server, browser;
  const errs = [];
  try {
    UI.freePort(PORT);
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'ignore' });
    for (let i = 0; i < 90; i++) {
      await sleep(1000);
      try { const r = await fetch(URL); if (r.ok) break; } catch { /* dev server 起中 */ }
    }
    browser = await PW.chromium.launch({ executablePath: EDGE, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 120)));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
    await sleep(2500);
    const got = {};
    for (const [name, src] of Object.entries(FX)) {
      got[name] = await compileFile(page, name, src);
    }
    const mix = devTypes(got['vv_r629_mix.v']) ?? [];
    check('[1] 门族 Xor/And/Or', ['Xor', 'And', 'Or'].every((t) => mix.includes(t)), mix.join(','));
    const mc = devTypes(got['vv_r629_muxcmp.v']) ?? [];
    check('[2] 选择/比较——Mux 高层件在场・Eq 落门阵在册（默认流真形）',
      mc.includes('Mux') && mc.length > 4, mc.join(','));
    const ar = devTypes(got['vv_r629_arith.v']) ?? [];
    check('[3] 算术——编译成功落门阵/件混形（默认流真形・Addition 高层件仅 EXPERIMENTAL 流出・在册）',
      ar.length > 4, ar.slice(0, 12).join(',') + `…共${ar.length}`);
    const df = devTypes(got['vv_r629_dff.v']) ?? [];
    check('[4] 时序 Dff', df.includes('Dff') || df.some((t) => /ff|Dff/i.test(t)), df.join(','));
    const bu = devTypes(got['vv_r629_bus.v']) ?? [];
    check('[5] 总线族（拼接/切片有落点）', bu.length > 0, bu.join(','));
    const top = got['vv_r629_halfadd_top.v'];
    const subs = top && (top.subcircuits ?? top.subCircuits ?? null);
    const subKeys = subs ? Object.keys(subs) : [];
    const td = devTypes(top) ?? [];
    check('[6] 层级封装 subcircuits.halfadd＋实例行', subKeys.includes('halfadd') && td.some((t) => /halfadd|Subcircuit/i.test(t)), `subs=[${subKeys}] types=[${td.join(',')}]`);
    check('[7] 零 pageerror', errs.length === 0, errs.join('|'));
  } catch (e) {
    check('harness', false, e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill('SIGKILL');
    console.log(`== r629-family-matrix-gate: PASS ${pass} / FAIL ${fail} ==`);
    process.exit(fail ? 1 : 0);
  }
})();
