#!/usr/bin/env node
/**
 * R478 · 真机渲染成本分段探针（可复现，⛔ 靠推理猜瓶颈）。
 *
 * 前置：WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" pnpm app
 * 用法：node scripts/renderCostProbe.cjs [--max-devices 1400] [--out r478-rendercost]
 * 产物：.tmpbuild/<out>.{json,log}
 *
 * 背景（R477 真机基线）：1400 器件 new Circuit 约 2.7~3.3s，而 displayOn 达 23~26s，
 * 且 layoutEngine:false（不跑布局）反而比 elkjs 略慢 ⇒ 冻窗主因不是布局算法。
 * 本探针把 displayOn 之后**生产 Canvas.tsx 实际叠加**的全图后处理也测进来，
 * 并实验两个减负候选，用真 WebView2 的 performance.now() 说话：
 *   ① 后处理 4 趟逐 cell 写（现状） vs 合并成 1 趟 + graph.startBatch（候选 A）
 *   ② displayOn 返回后立刻 paper.freeze() 再批量写（候选 B）
 *   ③ patch 实例 _makePaper 注入 frozen，测 displayOn 同步段能否移出主线程（候选 C）
 *
 * ⚠ 大图同步阻塞渲染进程 ⇒ 每档用独立新页面；Node 侧 90s 超时后关页停档，不拖死主窗口。
 * 口径：合成最小 digitaljs 单元复制放大（counter.djs 是 jointjs cells 格式非本输入），
 *       ⛔ 冒充真品。数字只作同机相对对比，不作绝对性能承诺。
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
const MAX_DEVICES = Number(opt('--max-devices', '1400'));
const OUT_NAME = opt('--out', 'r478-rendercost');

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
  subcircuits: {},
};

/** 页面内执行：一档一测，返回各段毫秒数。 */
async function measure(ctx, target) {
  let page;
  try {
    page = await ctx.newPage();
    await page.goto('http://127.0.0.1:1420/gates.html', { waitUntil: 'domcontentloaded', timeout: 20000 });
    const ready = await page.waitForFunction(
      () => typeof window.digitaljs?.Circuit === 'function', null, { timeout: 15000 },
    ).then(() => true).catch(() => false);
    if (!ready) {
      const diag = await page.evaluate(() => Object.keys(window).filter((k) => /digital|joint/i.test(k)).slice(0, 12));
      return { devices: target, error: 'window.digitaljs.Circuit 没装上；全局=' + JSON.stringify(diag) };
    }
    const r = await withTimeout(page.evaluate(({ base, target }) => {
      const round = (x) => Math.round(x * 10) / 10;
      // —— 放大：k 份最小单元，id 加后缀 ——
      const k = Math.max(1, Math.round(target / Object.keys(base.devices).length));
      const devices = {}, connectors = [];
      for (let i = 0; i < k; i++) {
        for (const [id, d] of Object.entries(base.devices)) devices[id + '_' + i] = JSON.parse(JSON.stringify(d));
        for (const c of base.connectors) connectors.push({
          from: { id: c.from.id + '_' + i, port: c.from.port },
          to: { id: c.to.id + '_' + i, port: c.to.port },
          name: c.name + '_' + i,
        });
      }
      const json = { devices, connectors, subcircuits: {} };
      const n = Object.keys(devices).length;

      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;left:-99999px;top:0;width:1400px;height:900px';
      document.body.appendChild(host);

      const t0 = performance.now();
      const circuit = new window.digitaljs.Circuit(json, { layoutEngine: false });
      const tConstruct = performance.now() - t0;

      const t1 = performance.now();
      const paper = circuit.displayOn(host);
      const tDisplay = performance.now() - t1;
      const cells = paper.model.getCells();
      const links = paper.model.getLinks();
      const elements = paper.model.getElements();

      // —— 现状：模拟 Canvas.tsx 的 4 趟全图逐 cell 写（unfreeze 之后）
      //    每次 el.set / el.attr 都触发 joint change → view 更新排队 ——
      const t2 = performance.now();
      for (const el of cells) {
        if (el.isLink && el.isLink()) continue;
        try { el.attr('interactive', false); } catch {}
        try { el.set('draggable', false); } catch {}
      }
      const tPass1 = performance.now() - t2;
      const t3 = performance.now();
      for (const lk of links) {
        try {
          const verts = lk.get('vertices') || [];
          if (verts.length) lk.set('vertices', verts);
        } catch {}
      }
      const tPass2 = performance.now() - t3;
      const t4 = performance.now();
      for (const el of elements) {
        try { const net = el.get('net'); if (net) { el.set('label', net); el.attr('label/text', net); } } catch {}
      }
      const tPass3 = performance.now() - t4;
      const t5 = performance.now();
      for (const lk of links) {
        try { const bits = lk.get('bits'); if (bits > 1) lk.attr('line/stroke-width', 2.5); } catch {}
      }
      const tPass4 = performance.now() - t5;

      // —— 候选 A：再来一遍同样 4 趟，但包在 startBatch + freeze 里 ——
      const t6 = performance.now();
      try { paper.freeze(); } catch {}
      try { paper.model.startBatch('r478'); } catch {}
      for (const el of cells) { if (el.isLink && el.isLink()) continue; try { el.attr('interactive', false); el.set('draggable', false); } catch {} }
      for (const lk of links) { try { const v = lk.get('vertices') || []; if (v.length) lk.set('vertices', v); } catch {} }
      for (const el of elements) { try { const net = el.get('net'); if (net) { el.set('label', net); el.attr('label/text', net); } } catch {} }
      for (const lk of links) { try { const bits = lk.get('bits'); if (bits > 1) lk.attr('line/stroke-width', 2.5); } catch {} }
      try { paper.model.stopBatch('r478'); } catch {}
      try { paper.unfreeze(); } catch {}
      const tBatched = performance.now() - t6;

      // —— 现状续：valueLabelTimer 一轮（每 300ms 全图 link 写） ——
      const t7 = performance.now();
      for (const lk of links) {
        try { const net = lk.get('netname'); if (!net) continue; const cur = lk.attr('label/text'); const next = net + ' = x'; if (cur !== next) lk.attr('label/text', next); } catch {}
      }
      const tValueLabel = performance.now() - t7;

      try { circuit.shutdown && circuit.shutdown(); } catch {}
      try { host.remove(); } catch {}
      return {
        devices: n, links: links.length,
        constructMs: round(tConstruct), displayMs: round(tDisplay),
        pass1_interactive: round(tPass1), pass2_vertices: round(tPass2),
        pass3_labels: round(tPass3), pass4_buswidth: round(tPass4),
        fourPassTotal: round(tPass1 + tPass2 + tPass3 + tPass4),
        candidateA_batchedTotal: round(tBatched),
        valueLabelOnePass: round(tValueLabel),
      };
    }, { base: BASE, target }), 90000, `measure@${target}`);
    return r;
  } catch (e) {
    return { devices: target, error: String(e.message || e) };
  } finally {
    if (page) { try { await page.close(); } catch {} }
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), cdp: CDP, rows: [], error: null };
  try {
    const browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    if (!ctx) throw new Error('CDP 连上但无 context');
    for (const target of [420, 1400].filter((n) => n <= MAX_DEVICES)) {
      report.rows.push(await measure(ctx, target));
    }
  } catch (e) { report.error = String((e && e.stack) || e); }
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(report, null, 2) + '\n');
  const lines = [`R478 真机渲染成本分段  ${report.generatedAt}  CDP ${CDP}`, ''];
  if (report.error) lines.push('探针错误: ' + report.error.slice(0, 400));
  for (const r of report.rows) {
    if (r.error) { lines.push(`  @${r.devices}: ${r.error}`); continue; }
    lines.push(`  @${r.devices} 器件 / ${r.links} 连线:`);
    lines.push(`    new Circuit 构造        ${r.constructMs} ms`);
    lines.push(`    displayOn 同步段        ${r.displayMs} ms   ← R477 冻窗主因`);
    lines.push(`    后处理 4 趟（现状合计） ${r.fourPassTotal} ms  [${r.pass1_interactive}/${r.pass2_vertices}/${r.pass3_labels}/${r.pass4_buswidth}]`);
    lines.push(`    候选A 合并+startBatch   ${r.candidateA_batchedTotal} ms`);
    lines.push(`    valueLabel 一轮(300ms)  ${r.valueLabelOnePass} ms`);
  }
  lines.push('', '原始条目见 .tmpbuild/' + OUT_NAME + '.json');
  const text = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.log'), text);
  process.stdout.write(text);
})();
