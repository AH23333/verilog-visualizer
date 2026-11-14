#!/usr/bin/env node
/**
 * R483 · 大电路 displayOn 冻结根治的前置探针。
 *
 * 病根假设（读 public/digitaljs.js 实证）：
 *   jointjs `Dh = 1/0` 是 updateViewsBatch 的默认 batchSize；digitaljs `_makePaper`
 *   末尾 `i.unfreeze()` 无参 ⇒ 一次 updateViewsBatch 给 N 个 cell 全建 SVG view
 *   ＝主线程整块冻结（真机 1400 器件 7.4~26s，占同步时间 97.6%）。
 *   jointjs 的 updateViewsAsync 本来就用 requestAnimationFrame 递归分批，
 *   只差给 unfreeze 传一个有限 batchSize。
 *
 * 本探针在 headless Edge 里直接注入 UMD（⛔ 起 vite/⛔ Tauri 真壳），验三件：
 *  A. window.digitaljs 的导出面 —— 能否在 displayOn **之前**拿到 Paper 原型来 hook unfreeze；
 *  B. 有限 batchSize 是否真把一次长任务拆成多帧（rAF 心跳测最大主线程间隙）；
 *  C. 反事实：不注入时同一张图是否复现长帧。
 *
 * 用法：node scripts/r483Probe.cjs [--devices 600] [--batch 24]
 * 产物：.tmpbuild/r483-probe.json / .log
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const BUNDLE = path.join(ROOT, 'public', 'digitaljs.js');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const DEVICES = Number(opt('--devices', '600'));
const BATCH = Number(opt('--batch', '24'));
const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

/** 与 R477 同口径的合成最小单元复制放大（⛔ 冒充真品电路）。 */
function synth(n) {
  const devices = {}, connectors = [];
  const group = Math.max(1, Math.floor(n / 4));
  for (let g = 0; g < group; g++) {
    const i = `in${g}a`, j = `in${g}b`, o = `out${g}`, and = `and${g}`;
    devices[i] = { type: 'Input', bits: 1, net: `n${g}a` };
    devices[j] = { type: 'Input', bits: 1, net: `n${g}b` };
    devices[and] = { type: 'And', bits: 1 };
    devices[o] = { type: 'Output', bits: 1, net: `n${g}o` };
    const c = (from, fp, to, tp) => ({ from: { id: from, port: fp }, to: { id: to, port: tp }, name: `w${connectors.length}` });
    connectors.push(c(i, 'out', and, 'in1'), c(j, 'out', and, 'in2'), c(and, 'out', o, 'in'));
  }
  return { devices, connectors };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (!EDGE) throw new Error('找不到 Edge/Chrome');
  // ⚠ R483 首跑踩坑：addScriptTag 把 2.4MB UMD 内联注入 ⇒ webpack 的
  //  "Automatic publicPath is not supported in this browser"（document.currentScript.src 为空）
  //  ⇒ window.digitaljs 根本没挂上。必须走**真实 <script src>**，故自起一个最小 HTTP server。
  const bundle = fs.readFileSync(BUNDLE);
  const server = http.createServer((req, res) => {
    if (req.url && req.url.startsWith('/digitaljs.js')) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(bundle);
      return;
    }
    if (req.url && req.url.startsWith('/viewBatching.js')) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(fs.readFileSync(path.join(OUT, 'r483-viewBatching.iife.js')));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body><div id="host" style="width:900px;height:700px"></div>'
      + '<script src="/digitaljs.js"></script><script src="/viewBatching.js"></script></body></html>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  const result = { at: new Date().toISOString(), devices: DEVICES, batch: BATCH, arms: {} };
  try {
    await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
    result.exports = await page.evaluate(() => {
      const d = window.digitaljs;
      return {
        keys: Object.keys(d || {}),
        paperOptionKeys: Object.keys(d?.paperOptions || {}),
        circuitProtoKeys: Object.getOwnPropertyNames(d?.Circuit?.prototype || {}).slice(0, 40),
        hasPaperCtor: typeof d?.Paper === 'function',
        paperOptionsIsObject: typeof d?.paperOptions === 'object',
      };
    });
    // A：能否在第一次 displayOn 之前拿到 Paper 原型？
    result.hookReachability = await page.evaluate(() => {
      const d = window.digitaljs;
      const out = { fromExports: false, fromCircuitProto: false, note: '' };
      // paperOptions.cellViewNamespace 里的类是 model 类；找一个带 View 静态的
      const ns = d?.paperOptions?.cellViewNamespace;
      if (ns) {
        for (const [k, v] of Object.entries(ns)) {
          if (v && v.prototype && typeof v.prototype.unfreeze === 'function') { out.fromExports = true; out.note = `cellViewNamespace.${k}`; break; }
        }
      }
      const cp = d?.Circuit?.prototype;
      if (cp) out.fromCircuitProto = typeof cp._makePaper === 'function' || typeof cp.displayOn === 'function';
      return out;
    });

    // 归因 arm：hook paper 原型上的建 view / 更新 view 方法，量 4 秒同步段花在哪。
    result.attribution = await page.evaluate(async ({ devices, connectors, batch }) => {
      const host = document.createElement("div");
      host.style.cssText = "position:absolute;left:-10000px;width:900px;height:700px";
      document.body.appendChild(host);
      const tiny = { devices: { a: { type: "Input", bits: 1, net: "x" }, b: { type: "Output", bits: 1, net: "y" } }, connectors: [{ from: { id: "a", port: "out" }, to: { id: "b", port: "in" }, name: "w" }] };
      const ph = document.createElement("div"); document.body.appendChild(ph);
      const probe = new window.digitaljs.Circuit(tiny, { layoutEngine: false });
      const pp = probe.displayOn(ph);
      const proto = Object.getPrototypeOf(pp);
      const acc = { renderView: { n: 0, ms: 0 }, createViewForModel: { n: 0, ms: 0 }, updateView: { n: 0, ms: 0 }, requestViewUpdate: { n: 0, ms: 0 }, updateViewsBatch: { n: 0, ms: 0 }, resetViews: { n: 0, ms: 0 } };
      const origs = {};
      for (const k of Object.keys(acc)) {
        if (typeof proto[k] !== "function") continue;
        origs[k] = proto[k];
        proto[k] = function (...a) { const t0 = performance.now(); const r = origs[k].apply(this, a); acc[k].n++; acc[k].ms += performance.now() - t0; return r; };
      }
      const t0 = performance.now();
      const c = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
      const t1 = performance.now();
      const paper = c.displayOn(host);
      const t2 = performance.now();
      await new Promise((r) => { let done = false; const f = () => { if (done) return; done = true; r(); }; try { paper.once("render:done", f); } catch {} setTimeout(f, 4000); });
      const t3 = performance.now();
      const snap = {}; for (const k of Object.keys(acc)) snap[k] = { n: acc[k].n, ms: +acc[k].ms.toFixed(1) };
      for (const k of Object.keys(origs)) proto[k] = origs[k];
      host.remove(); ph.remove();
      return { ctorMs: +(t1 - t0).toFixed(1), displayOnMs: +(t2 - t1).toFixed(1), asyncMs: +(t3 - t2).toFixed(1), calls: snap };
    }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, batch: BATCH });
    console.log("[attribution]", JSON.stringify(result.attribution));

    // 强制 arm：直接 hook updateViewsBatch 把 batchSize 硬限，并分出「displayOn 内 / 外」的调用。
    result.forced = await page.evaluate(async ({ devices, connectors, batch }) => {
      const host = document.createElement("div"); host.style.cssText = "position:absolute;left:-10000px;width:900px;height:700px"; document.body.appendChild(host);
      const tiny = { devices: { a: { type: "Input", bits: 1, net: "x" }, b: { type: "Output", bits: 1, net: "y" } }, connectors: [{ from: { id: "a", port: "out" }, to: { id: "b", port: "in" }, name: "w" }] };
      const ph = document.createElement("div"); document.body.appendChild(ph);
      const pp = new window.digitaljs.Circuit(tiny, { layoutEngine: false }).displayOn(ph);
      const proto = Object.getPrototypeOf(pp);
      const oBatch = proto.updateViewsBatch, oSync = proto.updateViews, oAsync = proto.updateViewsAsync;
      const log = { batchCalls: [], syncCalls: 0, asyncCalls: 0 };
      let phase = "ctor";
      proto.updateViewsBatch = function (t) { const a = { ...(t || {}), batchSize: batch }; const t0 = performance.now(); const r = oBatch.call(this, a); log.batchCalls.push({ phase, ms: +(performance.now() - t0).toFixed(1), updated: r.updated, empty: r.empty }); return r; };
      proto.updateViews = function (t) { log.syncCalls++; return oSync.call(this, t); };
      proto.updateViewsAsync = function (t, n) { log.asyncCalls++; return oAsync.call(this, t, n); };
      const gaps = []; let last = performance.now(), on = true;
      const tick = (t) => { if (!on) return; gaps.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      const t0 = performance.now();
      const c = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
      phase = "displayOn";
      const paper = c.displayOn(host);
      const t1 = performance.now();
      phase = "async";
      await new Promise((r) => { let d = false; const f = () => { if (d) return; d = true; r(); }; try { paper.once("render:done", f); } catch {} setTimeout(f, 6000); });
      on = false;
      const sorted = gaps.slice().sort((a, b) => b - a);
      for (const k of ["updateViewsBatch", "updateViews", "updateViewsAsync"]) proto[k] = { updateViewsBatch: oBatch, updateViews: oSync, updateViewsAsync: oAsync }[k];
      host.remove(); ph.remove();
      return { displayOnMs: +(t1 - t0).toFixed(1), maxFrameGapMs: +(sorted[0] || 0).toFixed(1), topGaps: sorted.slice(0, 5).map((x) => +x.toFixed(1)), frameCount: gaps.length, log };
    }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, batch: BATCH });
    console.log("[forced]", JSON.stringify(result.forced).slice(0, 2200));

    // 候选落刀点验证：circuit.on("new:paper") 是否在首次 updateViewsBatch 前拿到 paper 实例。
    result.eventHook = await page.evaluate(async ({ devices, connectors, batch }) => {
      const host = document.createElement("div"); host.style.cssText = "position:absolute;left:-10000px;width:900px;height:700px"; document.body.appendChild(host);
      const gaps = []; let last = performance.now(), on = true;
      const tick = (t) => { if (!on) return; gaps.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      const t0 = performance.now();
      const c = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
      const log = { eventFired: false, hookInstalled: false, firstBatchBeforeHook: false, batchCalls: 0, maxBatchMs: 0, protoTouched: false };
      c.on("new:paper", (paper) => {
        log.eventFired = true;
        const orig = paper.updateViewsBatch;
        if (typeof orig !== "function") return;
        paper.updateViewsBatch = function (t) {
          log.batchCalls++;
          const a = { ...(t || {}), batchSize: Math.min((t && t.batchSize) || batch, batch) };
          const s0 = performance.now(); const r = orig.call(this, a);
          log.maxBatchMs = Math.max(log.maxBatchMs, performance.now() - s0);
          return r;
        };
        log.hookInstalled = true;
      });
      const paper = c.displayOn(host);
      const t1 = performance.now();
      await new Promise((r) => { let d = false; const f = () => { if (d) return; d = true; r(); }; try { paper.once("render:done", f); } catch {} setTimeout(f, 6000); });
      on = false;
      const sorted = gaps.slice().sort((a, b) => b - a);
      host.remove();
      return { displayOnMs: +(t1 - t0).toFixed(1), maxFrameGapMs: +(sorted[0] || 0).toFixed(1), topGaps: sorted.slice(0, 5).map((x) => +x.toFixed(1)), frameCount: gaps.length, log };
    }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, batch: BATCH });
    console.log("[eventHook]", JSON.stringify(result.eventHook));

    // 产品真码 arm：把 src/lib/viewBatching.ts 编成 IIFE 注入，走 installViewBatching + armViewBatch。
    // 反事实＝同一张图、同一页面里不 arm（hook 装了但 pendingBatch=0 ⇒ 直通）。
    for (const mode of ['productOff', 'productOn']) {
      const arm = await page.evaluate(async ({ devices, connectors, mode, batch }) => {
        const V = window.__VV_BATCH__;
        if (!V || typeof V.installViewBatching !== 'function') throw new Error('产品 IIFE 没挂上');
        if (!V.__vvResetDone) { V.__resetViewBatchingForTest(); V.__vvResetDone = true; }
        const ok = V.installViewBatching(window.digitaljs);
        const host = document.createElement('div');
        host.style.cssText = 'position:absolute;left:-10000px;width:900px;height:700px';
        document.body.appendChild(host);
        const gaps = []; let last = performance.now(), on = true;
        const tick = (t) => { if (!on) return; gaps.push(t - last); last = t; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const t0 = performance.now();
        const c = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
        const tCtor = performance.now();
        if (mode === 'productOn') V.armViewBatch(batch);   // 与 displayOn 同一段同步代码
        const paper = c.displayOn(host);
        const tDisplay = performance.now();
        const capped = paper.__vvViewBatch;
        await new Promise((r) => { let d = false; const f = () => { if (d) return; d = true; r(); }; try { paper.once('render:done', f); } catch {} setTimeout(f, 6000); });
        on = false;
        const sorted = gaps.slice().sort((a, b) => b - a);
        const views = (() => { try { return Object.keys(paper._views || {}).length; } catch { return -1; } })();
        host.remove();
        return { installOk: ok, cap: capped ?? 0, ctorMs: +(tCtor - t0).toFixed(1), displayOnMs: +(tDisplay - tCtor).toFixed(1), maxFrameGapMs: +(sorted[0] || 0).toFixed(1), topGaps: sorted.slice(0, 5).map((x) => +x.toFixed(1)), frameCount: gaps.length, views };
      }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, mode, batch: BATCH });
      result.arms[mode] = arm;
      console.log('[' + mode + ']', JSON.stringify(arm));
    }

    for (const mode of ['baseline', 'batched']) {
      const arm = await page.evaluate(async ({ devices, connectors, mode, batch }) => {
        const host = document.createElement('div');
        host.style.cssText = 'width:900px;height:700px;position:absolute;left:-10000px';
        document.body.appendChild(host);
        const gaps = [];
        let last = performance.now(), rafOn = true;
        const tick = (t) => { if (!rafOn) return; gaps.push(t - last); last = t; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        const protoHolder = { unfreezePatched: false, unfreezeCalls: 0, paperProtoFound: false };
        // 在 new Circuit 之前装 hook：包装 Circuit.prototype.displayOn，在它创建 paper 后
        // （通过 _makePaper 返回值）拿原型不现实 ⇒ 这里改从 paperOptions 注入不可行，
        // 于是用「一次性实例探针」：先建 1 器件图拿 paper 原型，再 hook 到原型上。
        const tiny = { devices: { a: { type: 'Input', bits: 1, net: 'x' }, b: { type: 'Output', bits: 1, net: 'y' } }, connectors: [{ from: { id: 'a', port: 'out' }, to: { id: 'b', port: 'in' }, name: 'w' }] };
        const probeHost = document.createElement('div');
        probeHost.style.cssText = 'position:absolute;left:-20000px;width:10px;height:10px';
        document.body.appendChild(probeHost);
        const probeCircuit = new window.digitaljs.Circuit(tiny, { layoutEngine: false });
        const probePaper = probeCircuit.displayOn(probeHost);
        const proto = Object.getPrototypeOf(probePaper);
        protoHolder.paperProtoFound = typeof proto.unfreeze === 'function';
        const origUnfreeze = proto.unfreeze;
        if (mode === 'batched' && protoHolder.paperProtoFound) {
          proto.unfreeze = function (t) {
            protoHolder.unfreezeCalls++;
            const arg = (t && typeof t === 'object') ? { ...t } : {};
            if (batch > 0 && arg.batchSize === undefined) arg.batchSize = batch;
            return origUnfreeze.call(this, arg);
          };
          protoHolder.unfreezePatched = true;
        }
        const t0 = performance.now();
        const circuit = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
        const tCtor = performance.now();
        const paper = circuit.displayOn(host);
        const tDisplay = performance.now();
        // 等 jointjs 的分帧渲染跑完（render:done 或 2s 帽）
        await new Promise((resolve) => {
          let done = false;
          const fin = () => { if (done) return; done = true; resolve(); };
          try { paper.once('render:done', fin); } catch { /* older */ }
          setTimeout(fin, 4000);
        });
        const tDone = performance.now();
        rafOn = false;
        const sorted = gaps.slice().sort((a, b) => b - a);
        const views = (() => { try { return Object.keys(paper._views || {}).length; } catch { return -1; } })();
        const cells = (() => { try { return paper.model.getCells().length; } catch { return -1; } })();
        host.remove(); probeHost.remove();
        // 还原原型，避免污染下一档
        if (protoHolder.unfreezePatched) proto.unfreeze = origUnfreeze;
        return {
          ctorMs: +(tCtor - t0).toFixed(1), displayOnMs: +(tDisplay - tCtor).toFixed(1),
          totalMs: +(tDone - t0).toFixed(1), maxFrameGapMs: +(sorted[0] || 0).toFixed(1),
          topGaps: sorted.slice(0, 5).map((x) => +x.toFixed(1)), frameCount: gaps.length,
          views, cells, ...protoHolder,
        };
      }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, mode, batch: BATCH });
      result.arms[mode] = arm;
      console.log(`[${mode}]`, JSON.stringify(arm));
    }
  } catch (e) {
    result.error = String(e && e.stack || e).slice(0, 1500);
    console.error('FATAL', result.error);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
  fs.writeFileSync(path.join(OUT, 'r483-probe.json'), JSON.stringify(result, null, 2), 'utf8');
  console.log('EXPORTS', JSON.stringify(result.exports));
  console.log('HOOK', JSON.stringify(result.hookReachability));
  console.log('JSON=' + path.join(OUT, 'r483-probe.json'));
  process.exit(result.error ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
