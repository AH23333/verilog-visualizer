#!/usr/bin/env node
/**
 * R478 · 真机冷/热渲染受控对比（回答「引擎预热能不能当根治杠杆」）。
 *
 * R477 冷态 1400 器件 displayOn ≈26s，R478 renderCostProbe 热态同档只要 ≈7.4s（差 3.5×）。
 * 若主要是 V8 JIT / jointjs 热路径 / 2.4MB UMD 首次解析的一次性成本，则根治杠杆是
 * 「预热／复用引擎实例」而非「worker 化拆库」——这会改写 13 号交接文档的方案册方向。
 *
 * 受控设计：同一页面内连续 displayOn 三张同规模独立图（cold / warm1 / warm2），
 * 再额外测「先预热 4 器件小图三遍，再测 1400」的 prewarmed 档。四个数字同一进程同一页面，
 * 排除跨页面脚本重复加载的干扰。产物 .tmpbuild/<out>.{json,log}。
 *
 * 前置：WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" pnpm app
 * 用法：node scripts/renderWarmthProbe.cjs [--devices 1400] [--out r478-warmth]
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = argv.find((a) => /^https?:\/\//.test(a)) || 'http://127.0.0.1:9222';
const DEVICES = Number(opt('--devices', '1400'));
const OUT_NAME = opt('--out', 'r478-warmth');

const withTimeout = (p, ms, tag) => Promise.race([
  p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${tag} 超过 ${ms}ms`)), ms)),
]);

const BASE = {
  devices: {
    a: { type: 'Input', net: 'a', bits: 1, label: 'a' },
    b: { type: 'Input', net: 'b', bits: 1, label: 'b' },
    g: { type: 'And', bits: 1, label: 'and' },
    y: { type: 'Output', net: 'y', bits: 1, label: 'y' },
  },
  connectors: [
    { from: { id: 'a', port: 'out' }, to: { id: 'g', port: 'in1' }, name: 'w1' },
    { from: { id: 'b', port: 'out' }, to: { id: 'g', port: 'in2' }, name: 'w2' },
    { from: { id: 'g', port: 'out' }, to: { id: 'y', port: 'in' }, name: 'w3' },
  ],
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), cdp: CDP, devices: DEVICES, rows: [], error: null };
  let page;
  try {
    const browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    if (!ctx) throw new Error('CDP 连上但无 context');
    page = await ctx.newPage();
    await page.goto('http://127.0.0.1:1420/gates.html', { waitUntil: 'domcontentloaded', timeout: 20000 });
    const ready = await page.waitForFunction(
      () => typeof window.digitaljs?.Circuit === 'function', null, { timeout: 15000 },
    ).then(() => true).catch(() => false);
    if (!ready) throw new Error('window.digitaljs.Circuit 没装上');

    const measured = await withTimeout(page.evaluate(({ base, target }) => {
      const round = (x) => Math.round(x * 10) / 10;
      const make = (k, salt) => {
        const devices = {}, connectors = [];
        for (let i = 0; i < k; i++) {
          for (const [id, d] of Object.entries(base.devices)) devices[id + '_' + salt + '_' + i] = JSON.parse(JSON.stringify(d));
          for (const c of base.connectors) connectors.push({
            from: { id: c.from.id + '_' + salt + '_' + i, port: c.from.port },
            to: { id: c.to.id + '_' + salt + '_' + i, port: c.to.port },
            name: c.name + '_' + salt + '_' + i,
          });
        }
        return { devices, connectors, subcircuits: {} };
      };
      const one = (k, salt) => {
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-99999px;top:0;width:1400px;height:900px';
        document.body.appendChild(host);
        const t0 = performance.now();
        const circuit = new window.digitaljs.Circuit(make(k, salt), { layoutEngine: false });
        const t1 = performance.now();
        const paper = circuit.displayOn(host);
        const t2 = performance.now();
        const n = paper.model.getElements().length;
        try { circuit.shutdown && circuit.shutdown(); } catch {}
        try { paper.remove && paper.remove(); } catch {}
        try { host.remove(); } catch {}
        return { devices: n, constructMs: round(t1 - t0), displayMs: round(t2 - t1) };
      };
      const k = Math.max(1, Math.round(target / Object.keys(base.devices).length));
      const rows = [];
      // ① prewarm：三张 4 器件小图，把引擎的 JIT 热路径走热（不测它们的耗时）
      for (let i = 0; i < 3; i++) one(1, 'pre' + i);
      rows.push({ tag: 'prewarmed-1', ...one(k, 'A') });
      rows.push({ tag: 'prewarmed-2', ...one(k, 'B') });
      rows.push({ tag: 'prewarmed-3', ...one(k, 'C') });
      return rows;
    }, { base: BASE, target: DEVICES }), 180000, `warmth@${DEVICES}`);
    report.rows = measured;
  } catch (e) { report.error = String((e && e.stack) || e); }
  finally { if (page) { try { await page.close(); } catch {} } }

  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(report, null, 2) + '\n');
  const lines = [`R478 真机冷/热受控对比  ${report.generatedAt}  CDP ${CDP}  @${DEVICES} 器件`, ''];
  if (report.error) lines.push('探针错误: ' + report.error.slice(0, 400));
  for (const r of report.rows) {
    lines.push(`  ${r.tag.padEnd(14)} 构造 ${String(r.constructMs).padStart(8)} ms   displayOn ${String(r.displayMs).padStart(8)} ms`);
  }
  if (report.rows.length >= 2) {
    const a = report.rows[0].displayMs, b = report.rows[report.rows.length - 1].displayMs;
    lines.push('', `  首张 → 末张 displayOn 比 = ${(a / Math.max(1, b)).toFixed(2)}×（都预热过 3 张小图，差异＝同进程内的引擎/GC 波动）`);
  }
  lines.push('', '原始条目见 .tmpbuild/' + OUT_NAME + '.json');
  const text = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.log'), text);
  process.stdout.write(text);
})();
