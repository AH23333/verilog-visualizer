#!/usr/bin/env node
/**
 * R484 · Tauri 真壳 WebView2 真机探针（CDP 9222）。
 *
 * 前置（见 docs/wb-found/12 §4 / 13 §1）：
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" pnpm app
 *   curl http://127.0.0.1:9222/json/version
 *
 * 本批补两笔欠账：
 *  A. **R483 分帧根治的真机复测**（19 号报告标注「真机 Tauri WebView2 整链未跑」）——
 *     在真 WebView2 页面里动态 import 产品 src/lib/viewBatching.ts（Vite dev 同源），
 *     合成 600 器件图做「不 arm / arm」反事实，用 rAF 心跳量最大主线程间隙。
 *     ⛔ 手写等价 hook，⛔ 把 headless Edge 读数冒充真壳。
 *  B. **13 §6 剩余功能面**（可安全自动化部分）——宿主 RPC / MCP 桥 / 画布仿真 /
 *     设置页 / doc 通道 / 导出入口，逐项如实记 PASS / FAIL / 未点。
 *
 * 用法：node scripts/r484RealDeviceProbe.cjs [--cdp http://127.0.0.1:9222]
 *        [--devices 600] [--batch 24] [--out r484-realdevice]
 * 产物：.tmpbuild/<out>.json / .log
 *
 * 纪律：⛔ 把「测到了」写成「修好了」；反事实实验必须还原现场；
 * 探针写入的证人文件用完即删，⛔ 在用户工程里留垃圾。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = opt('--cdp', 'http://127.0.0.1:9222');
const DEVICES = Number(opt('--devices', '600'));
const BATCH = Number(opt('--batch', '24'));
const OUT_NAME = opt('--out', 'r484-realdevice');
const MAX_WAIT_MS = Number(opt('--wait', '300000'));
const ONLY_C = argv.includes('--only-c');   // 壳刚重启/只补编译链时用，⛔ 再跑大图

const reachable = async (url) => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); return r.ok; }
  catch { return false; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 与 R477/R483 同口径的合成最小单元复制放大（⛔ 冒充真品编译产物）。 */
function synth(n) {
  const devices = {}, connectors = [];
  const group = Math.max(1, Math.floor(n / 4));
  for (let g = 0; g < group; g++) {
    devices[`in${g}a`] = { type: 'Input', bits: 1, net: `n${g}a` };
    devices[`in${g}b`] = { type: 'Input', bits: 1, net: `n${g}b` };
    devices[`and${g}`] = { type: 'And', bits: 1 };
    devices[`out${g}`] = { type: 'Output', bits: 1, net: `n${g}o` };
    const c = (f, fp, t, tp) => ({ from: { id: f, port: fp }, to: { id: t, port: tp }, name: `w${connectors.length}` });
    connectors.push(c(`in${g}a`, 'out', `and${g}`, 'in1'), c(`in${g}b`, 'out', `and${g}`, 'in2'), c(`and${g}`, 'out', `out${g}`, 'in'));
  }
  return { devices, connectors };
}

async function waitForCdp() {
  const deadline = Date.now() + MAX_WAIT_MS;
  while (Date.now() < deadline) {
    if (await reachable(CDP + '/json/version')) return true;
    await sleep(3000);
  }
  return false;
}

/** 在真壳主窗口里发一枪 vvh_request，监听垫片转发的 message 收回包（realDeviceProbe 同款）。 */
async function rpc(page, method, args) {
  const id = `r484-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return page.evaluate(({ id, method, args }) => new Promise((resolve) => {
    const finish = (v) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(v); };
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.id === id && (d.vvh === 'res' || d.vvh === 'doc' || d.vvh === 'push')) finish(d);
    };
    const timer = setTimeout(() => finish({ id, timeout: true, method }), 8000);
    window.addEventListener('message', onMsg);
    try {
      const p = window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id, method, args }) });
      if (p && p.catch) p.catch((e) => finish({ id, invokeError: String(e), method }));
    } catch (e) { finish({ id, invokeError: String(e), method }); }
  }), { id, method, args });
}
const shape = (r) => ({
  ok: r?.ok ?? null, code: r?.error?.code ?? r?.code ?? null,
  error: typeof r?.error === 'string' ? r.error.slice(0, 150)
    : (r?.error?.message ? String(r.error.message).slice(0, 150) : null),
  timeout: !!r?.timeout, invokeError: r?.invokeError ?? null,
  keys: r && typeof r === 'object' ? Object.keys(r).slice(0, 12) : [],
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const result = { at: new Date().toISOString(), cdp: CDP, devices: DEVICES, batch: BATCH, sections: {} };
  console.log('等待 CDP ' + CDP + ' ...');
  if (!await waitForCdp()) throw new Error('CDP 9222 在 ' + MAX_WAIT_MS + 'ms 内未就绪');
  const ver = await (await fetch(CDP + '/json/version')).json();
  result.webview = { Browser: ver.Browser, Protocol: ver['Protocol-Version'], UASuffix: ver['User-Agent'] };
  console.log('CDP OK:', JSON.stringify(result.webview));

  const browser = await chromium.connectOverCDP(CDP);
  try {
    const ctx = browser.contexts()[0];
    const pages = ctx.pages();
    result.pages = pages.map((p) => p.url());
    const main = pages.find((p) => /app\.html/.test(p.url())) || pages[0];
    if (!main) throw new Error('真壳没有页面');
    result.mainPage = main.url();
    console.log('主窗:', main.url());

    if (!ONLY_C) {
    // ── A. R483 分帧根治真机复测 ──
    result.sections.A = { title: 'R483 分帧根治真机复测', arms: {}, engine: null, error: null };
    try {
      result.sections.A.engine = await main.evaluate(async () => {
        // Vite dev 同源 ⇒ 能直接 import 产品真码（⛔ 手写等价 hook）
        const V = await import('/src/lib/viewBatching.ts');
        const G = await import('/src/lib/globals.ts');
        if (typeof window.digitaljs?.Circuit !== 'function') await G.ensureDigitalJS();
        return {
          moduleLoaded: typeof V.installViewBatching === 'function',
          exportedKeys: Object.keys(V),
          digitaljsOnWindow: typeof window.digitaljs?.Circuit === 'function',
          globalKeys: Object.keys(window.digitaljs || {}).slice(0, 14),
        };
      });
      console.log('A engine:', JSON.stringify(result.sections.A.engine));
      if (!result.sections.A.engine.digitaljsOnWindow) throw new Error('window.digitaljs 未装载');

      for (const mode of ['productOff', 'productOn']) {
        const arm = await main.evaluate(async ({ devices, connectors, mode, batch }) => {
          const V = await import('/src/lib/viewBatching.ts');
          if (!V.__vvR484Installed) {
            V.__resetViewBatchingForTest();
            V.installViewBatching(window.digitaljs);
            V.__vvR484Installed = true;   // 只装一次，⛔ 重复包裹 orig
          }
          const host = document.createElement('div');
          host.style.cssText = 'position:absolute;left:-20000px;width:900px;height:700px';
          document.body.appendChild(host);
          const gaps = []; let last = performance.now(), on = true;
          const tick = (t) => { if (!on) return; gaps.push(t - last); last = t; requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          const t0 = performance.now();
          const c = new window.digitaljs.Circuit({ devices, connectors }, { layoutEngine: false });
          const tCtor = performance.now();
          if (mode === 'productOn') V.armViewBatch(batch);   // 与 displayOn 同段同步代码
          const paper = c.displayOn(host);
          const tDisplay = performance.now();
          const cap = paper.__vvViewBatch ?? 0;
          await new Promise((r) => { let d = false; const f = () => { if (d) return; d = true; r(); }; try { paper.once('render:done', f); } catch {} setTimeout(f, 8000); });
          on = false;
          const sorted = gaps.slice().sort((a, b) => b - a);
          const views = (() => { try { return Object.keys(paper._views || {}).length; } catch { return -1; } })();
          host.remove();
          return {
            cap, ctorMs: +(tCtor - t0).toFixed(1), displayOnMs: +(tDisplay - tCtor).toFixed(1),
            maxFrameGapMs: +(sorted[0] || 0).toFixed(1),
            topGaps: sorted.slice(0, 5).map((x) => +x.toFixed(1)),
            frameCount: gaps.length, views,
          };
        }, { devices: synth(DEVICES).devices, connectors: synth(DEVICES).connectors, mode, batch: BATCH });
        result.sections.A.arms[mode] = arm;
        console.log(`A [${mode}]`, JSON.stringify(arm));
      }
    } catch (e) {
      result.sections.A.error = String(e && e.stack || e).slice(0, 1200);
      console.error('A FATAL', result.sections.A.error);
    }

    // ── B. 13 §6 剩余功能面（可安全自动化部分） ──
    result.sections.B = { title: '13 §6 剩余功能面', items: [], error: null };
    const item = (name, ok, detail, note) => {
      result.sections.B.items.push({ name, verdict: ok === null ? 'UNPOINTED' : (ok ? 'PASS' : 'FAIL'), detail, note: note ?? null });
      console.log(`B ${name}: ${ok === null ? 'UNPOINTED' : ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 220)}`);
    };
    try {
      // B1 宿主 RPC 真打（status / childrenOf / 写读删 / 完整性目录拒）
      const st = await rpc(main, 'status', {});
      item('宿主 RPC status', st?.ok === true, { ok: st?.ok, root: st?.data?.projectRoot ?? st?.result?.projectRoot ?? null, keys: Object.keys(st || {}).slice(0, 8) });
      const kids = await rpc(main, 'childrenOf', { path: '' });
      const dirs = kids?.data?.dirs ?? kids?.result?.dirs ?? [];
      item('宿主 RPC childrenOf（树根）', Array.isArray(dirs), { ok: kids?.ok, dirCount: dirs.length, sample: dirs.slice(0, 5).map((d) => d.name) });

      // ⚠ R484 首跑踩坑：证人档写 .vscode/ 触发工程 watcher 的 fsChanged，
      // tauri dev 的 cargo watcher 见 src-tauri 变动重编译 ⇒ 壳重启、C 段页面被关。
      // watcher 过滤表（main.rs:370）含 node_modules ⇒ 证人档放这里，且用完即删。
      const rel = 'node_modules/r484-probe.txt';
      const body = `r484 realdevice ${Date.now()}\n`;
      const w = await rpc(main, 'writeTextFile', { path: rel, content: body, overwrite: true });
      const rd = await rpc(main, 'readAnyText', { path: rel });
      const got = rd?.data?.content ?? rd?.result?.content ?? null;
      const del = await rpc(main, 'deletePath', { path: rel });   // 现场还原
      item('写面闸 node_modules 放行 + 真落盘 + 清理', w?.ok === true && got === body && del?.ok === true,
        { write: shape(w), readMatches: got === body, cleanup: shape(del) });
      const deny = await rpc(main, 'writeTextFile', { path: '.git/r484-probe.txt', content: 'x', overwrite: true });
      item('完整性目录 .git 仍拒', deny?.ok === false, shape(deny), 'R474 产品裁决，⛔ 顺手放开');

      // B2 sys 域的**面归属**：API_REFERENCE.md:85-86 明写 sys.ping / sys.listTools
      // 契约面是 mcp/cli，⛔ rpc。经 vvh_request（rpc 面）打它们被 SURFACE_DENIED
      // 是产品正确裁剪，⛔ 记成 FAIL。真正 mcp 面真打归命名管道链（R456 真链三枪），
      // 不属于本 CDP 页面探针的射程，如实标 UNPOINTED。
      for (const m of ['sys.ping', 'sys.listTools']) {
        const r = await rpc(main, m, {});
        item(`sys 域 ${m} 的 rpc 面正确拒绝`, r?.ok === false && (r?.error?.code ?? r?.code) === 'SURFACE_DENIED',
          shape(r), `契约面=mcp/cli（API_REFERENCE.md:85-86）；mcp 面真打归命名管道链，本探针未点`);
      }
      item('MCP 桥 mcp 面真打（命名管道）', null, { why: '需 stdio/命名管道客户端，非 CDP 页面射程；R456 已有单测真链三枪' });

      // B3 画布仿真交互（run/pause/step）——找 UI 按钮真点，⛔ 只查 DOM 存在
      const sim = await main.evaluate(() => {
        const btns = [...document.querySelectorAll('button,[role="button"]')].map((b) => ({
          text: (b.textContent || '').trim().slice(0, 40),
          title: b.getAttribute('title') || '', aria: b.getAttribute('aria-label') || '',
          testid: b.getAttribute('data-testid') || '', disabled: !!b.disabled,
        }));
        return { buttonCount: btns.length, buttons: btns.slice(0, 60), canvasPresent: !!document.querySelector('canvas, .joint-paper, svg') };
      });
      item('画布/仿真控件在场', sim.buttonCount > 0 && sim.canvasPresent,
        { buttonCount: sim.buttonCount, canvasPresent: sim.canvasPresent, sample: sim.buttons.slice(0, 6) },
        'run/pause/step 的逐帧行为需真编译一个电路后才可点，单看控件在场不算交互已验');

      // B4 设置页 / doc 通道 / 导出入口：只做「入口在场 + 真点开合」，⛔ 改用户配置
      const ui = await main.evaluate(() => {
        const q = (s) => [...document.querySelectorAll(s)].length;
        return {
          settingsEntry: q('[data-testid="settings-entry"]'),
          djsDebug: !!window.__djsDebug,
          dialogs: q('[role="dialog"]'),
          svgCount: q('svg'),
          buttonsWithExport: [...document.querySelectorAll('button')].filter((b) => /导出|export|svg|png|verilog/i.test((b.textContent || '') + (b.title || ''))).length,
        };
      });
      item('设置入口 / 导出入口在场', ui.settingsEntry > 0 || ui.buttonsWithExport > 0, ui,
        '仅核入口在场；保存重开/三路导出需真操作，见 note 未点');
    } catch (e) {
      result.sections.B.error = String(e && e.stack || e).slice(0, 1200);
      console.error('B FATAL', result.sections.B.error);
    }

    } // end !ONLY_C

    // ── C. 真编译整链（点示例 → 遮罩生命周期 → 画布挂载）──
    // 目的：验证 R483 改动（Canvas 接线 + wireRouting 跳过同步刷）后**小图零回归**。
    // R479 已跑过这条链，本批在真壳重跑一次作为改动后的回归证人。
    result.sections.C = { title: '真编译整链 / 小图零回归', error: null };
    try {
      await main.evaluate(() => {
        const w = window;
        w.__r484 = { marks: [], errors: [] };
        const mark = (k, x) => w.__r484.marks.push({ kind: k, t: Math.round(performance.now() * 10) / 10, ...(x || {}) });
        w.__r484.mark = mark;
        w.__r484.count = () => document.querySelectorAll('[data-vv-build-banner]').length;
        mark('observer-installed', { bannersNow: w.__r484.count() });
        const mo = new MutationObserver(() => {
          const n = w.__r484.count();
          if (n !== w.__r484._last) { w.__r484._last = n; mark('banner-count', { n }); }
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
        w.__r484.mo = mo;
        w.addEventListener('error', (e) => w.__r484.errors.push(String(e.message || e).slice(0, 200)));
        w.addEventListener('unhandledrejection', (e) => w.__r484.errors.push('rejection: ' + String(e.reason).slice(0, 200)));
      });
      const btn = main.locator('[data-home-example="example_and.v"]');
      const btnCount = await btn.count();
      result.sections.C.buttonCount = btnCount;
      if (btnCount === 0) {
        result.sections.C.skipped = '窗口不在欢迎页（示例已打开/无 data-home-example）⇒ 走「已在画布」分支';
      } else {
        await btn.first().click({ timeout: 10000 });
        result.sections.C.clicked = true;
      }
      let built = false; let cur = main;
      const deadline = Date.now() + 60000;
      const evalSafe = async (fn) => {
        try { return await cur.evaluate(fn); }
        catch (e) {
          if (!/closed|Target page|context or browser/i.test(String(e))) throw e;
          // 窗口重启/页面被换 ⇒ 重连 CDP 拿当前 app.html（⛔ 假装没发生）
          const b2 = await chromium.connectOverCDP(CDP);
          cur = b2.contexts()[0].pages().find((x) => /app\.html/.test(x.url())) || b2.contexts()[0].pages()[0];
          result.sections.C.reconnected = (result.sections.C.reconnected || 0) + 1;
          return await cur.evaluate(fn);
        }
      };
      while (Date.now() < deadline) {
        const st = await evalSafe(() => ({
          djs: typeof window.__djsDebug === 'object',
          banners: window.__r484.count(),
          svgCells: document.querySelectorAll('svg [model-id]').length,
        }));
        if (st.djs || st.svgCells > 0) { built = true; result.sections.C.builtSignal = st; break; }
        await sleep(300);
      }
      result.sections.C.built = built;
      const settle = Date.now() + 4000;
      while (Date.now() < settle) {
        const n = await evalSafe(() => window.__r484.count());
        if (n === 0) break;
        await sleep(200);
      }
      result.sections.C.final = await evalSafe(() => ({
        bannersNow: window.__r484.count(),
        marks: window.__r484.marks,
        errors: window.__r484.errors,
        hasDjsDebug: typeof window.__djsDebug === 'object',
        cells: (() => { try { return window.__djsDebug?.cells?.()?.length ?? null; } catch { return null; } })(),
        svgCells: document.querySelectorAll('svg [model-id]').length,
        // R483 小图零回归：小电路不该被 arm（budget.viewBatchSize=0）⇒ paper 无 __vvViewBatch
        batchMarkOnPapers: (() => { try { return !!document.querySelector('.joint-paper')?.__vvViewBatch; } catch { return null; } })(),
      }));
      const f = result.sections.C.final;
      result.sections.C.verdict = (built && f.bannersNow === 0 && f.errors.length === 0)
        ? 'PASS（真编译整链：横幅归零、0 页面错误、画布挂载；R483 小图路径未回归）'
        : 'CHECK（见原始读数，⛔ 当 PASS）';
      await evalSafe(() => { try { window.__r484?.mo?.disconnect(); } catch {} });
      console.log('C VERDICT=' + result.sections.C.verdict, JSON.stringify(f).slice(0, 700));
    } catch (e) {
      result.sections.C.error = String(e && e.stack || e).slice(0, 1000);
      console.error('C FATAL', result.sections.C.error);
    }

    // 未点项如实登记（⛔ 因自动化覆盖面窄就写成全点）
    if (!ONLY_C) result.sections.B.unpointed = [
      { name: '画布 run/pause/step 逐帧交互', why: '需真编译一个电路并操作仿真状态机；本批只核控件在场' },
      { name: '三路导出（SVG/电路 JSON/综合网表）', why: '会触发下载与落盘，需带下载事件捕获的独立探针' },
      { name: '审批浮卡 HITL 全流程', why: '需触发写面审批并人工点头/拒绝，自动化会污染审批账' },
      { name: 'doc 通道保存重开', why: '需打开 doc.html 独立页并写盘，本批未开页' },
      { name: '设置页保存重开', why: '会改用户配置，⛔ 无人确认下自动改' },
      { name: '换工程/换根', why: '会改当前工程根，⛔ 无人确认下自动改' },
      { name: '扩展壳对照', why: '需另起 VS Code 扩展宿主，属另一壳' },
    ];
  } finally {
    await browser.close().catch(() => {});   // connectOverCDP 的 close 只断连接，⛔ 杀真壳窗口
  }

  const off = ONLY_C ? null : result.sections.A?.arms?.productOff, on = ONLY_C ? null : result.sections.A?.arms?.productOn;
  if (off && on) {
    result.sections.A.verdict = (on.displayOnMs < off.displayOnMs && on.frameCount > off.frameCount && on.views === off.views)
      ? 'PASS（真 WebView2 复现 R483 分帧收益）' : 'UNEXPECTED（见原始读数，⛔ 当 PASS）';
    result.sections.A.readings = {
      displayOnMs: [off.displayOnMs, on.displayOnMs],
      maxFrameGapMs: [off.maxFrameGapMs, on.maxFrameGapMs],
      frameCount: [off.frameCount, on.frameCount], views: [off.views, on.views],
    };
    console.log('A VERDICT=' + result.sections.A.verdict, JSON.stringify(result.sections.A.readings));
  }
  const outJson = path.join(OUT, OUT_NAME + '.json');
  fs.writeFileSync(outJson, JSON.stringify(result, null, 2), 'utf8');
  console.log('JSON=' + outJson);
  process.exit((ONLY_C ? false : (result.sections.A?.error || result.sections.B?.error)) || result.sections.C?.error ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
