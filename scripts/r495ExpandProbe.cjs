#!/usr/bin/env node
/**
 * R495 用户反馈⑦·② 专项：展开图（SandboxExpandModal）关侧栏不裁内容——RO 跟随点验。
 *
 * 首跑（r495-userfeedback.json）UNPOINTED 定位：选择器锚错——.djs 开进的是
 * `[data-workbench-panel-doc]`（DocPanel 内嵌 DocApp，IdeShell:1505），不是 canvas 锚。
 * 且放大镜（Subcircuit 胞 foreignObject 里的 <a class="zoom">🔍</a>）浏览器命中测试解析不到
 * （SandboxCanvas:1996 注——elementFromPoint 只给到外层 svg），产品自己在 document 捕获阶段用
 * 「点击坐标 vs a.zoom 矩形」几何判定 ⇒ 探针同法：取 rect 中心 → page.mouse.click(x,y)。
 *
 * 证人工程同第一段（alu_top 复制＋examples 的 .v）；fsm_controller 实例绑定有效
 * （alu_top_sandbox.djs::fsm_controller → fsm_controller.djs，仓外拷贝齐）。
 *
 * 断言（缺陷②语义，wb-found/31 §2-②）：点放大镜 → 模态真开（data-inner-host）→
 * 关侧栏（布局变化）→ SVG 尺寸跟随宿主现尺寸（ResizeObserver setDimensions——容差 2px）
 * 且不越视口（clipped=false）。
 * 用法：node scripts/r495ExpandProbe.cjs --out r495-expand
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = opt('--cdp', 'http://127.0.0.1:9222');
const OUT_NAME = opt('--out', 'r495-expand');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAST_PROJECT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.verilogviz.app', 'last-project.json');

async function currentPage(browser) {
  const ctx = browser.contexts()[0];
  return ctx.pages().find((p) => /app\.html|doc\.html/.test(p.url())) || ctx.pages()[0];
}
async function rpc(page, method, args) {
  const id = `r495e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return page.evaluate(({ id, method, args }) => new Promise((resolve) => {
    const finish = (v) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(v); };
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.id === id && (d.vvh === 'res' || d.vvh === 'doc' || d.vvh === 'push')) finish(d);
    };
    const timer = setTimeout(() => finish({ id, timeout: true, method }), 25000);
    window.addEventListener('message', onMsg);
    try {
      const p = window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id, method, args }) });
      if (p && p.catch) p.catch((e) => finish({ id, invokeError: String(e), method }));
    } catch (e) { finish({ id, invokeError: String(e), method }); }
  }), { id, method, args });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const result = { at: new Date().toISOString(), cdp: CDP, items: [], sections: {} };
  const item = (name, verdict, readings, note) => {
    result.items.push({ name, verdict: verdict === null ? 'UNPOINTED' : verdict ? 'PASS' : 'FAIL', readings, note: note || null });
    console.log(`[${result.items.at(-1).verdict}] ${name}`, note ? `— ${note}` : '');
  };
  let browser = await chromium.connectOverCDP(CDP);
  let witness = null, originalRoot = null, lastProjectRaw = null;
  let page = null;
  try {
    const ver = await (await fetch(CDP + '/json/version')).json();
    result.webview = { Browser: ver.Browser };
    page = await currentPage(browser);
    const h = await page.evaluate(() => ({ ready: document.readyState, api: typeof window.acquireVsCodeApi, len: (document.body?.innerText || '').length }));
    item('页面在线', h.api === 'function' && h.len > 0, h);

    const st0 = await rpc(page, 'status', {});
    originalRoot = st0?.data?.projectRoot ?? null;
    if (fs.existsSync(LAST_PROJECT)) lastProjectRaw = fs.readFileSync(LAST_PROJECT, 'utf8');
    witness = path.join(os.tmpdir(), `r495-witness-e-${Date.now().toString(36)}`);
    fs.cpSync(path.join(ROOT, 'test_files', 'alu_top'), witness, { recursive: true });
    const exDir = path.join(ROOT, 'test_files', 'examples');
    for (const f of fs.readdirSync(exDir)) if (f.endsWith('.v') || f.endsWith('.sv')) fs.copyFileSync(path.join(exDir, f), path.join(witness, f));
    const swap = await page.evaluate(async (newRoot) => {
      try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
      catch (e) { return { ok: false, error: String(e) }; }
    }, witness);
    await sleep(1500);
    const st1 = await rpc(page, 'status', {});
    item('换根到仓外证人工程', swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-e-'),
      { rootAfter: st1?.data?.projectRoot ?? null });
    if (!(swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-e-')))
      throw new Error('换根失败 ⇒ 中止');

    try { await page.click('[data-workbench-u-refresh]', { timeout: 8000 }); } catch { }
    await sleep(800);

    // 开沙盒文档（.djs → DocPanel 内嵌 DocApp——data-workbench-panel-doc）
    const opened = await page.click('[data-workbench-u-node="u:alu_top_sandbox.djs"]', { timeout: 10000 }).then(() => true, () => false);
    await sleep(2500);
    const docPanel = await page.locator('[data-workbench-panel-doc]').count();
    item('.djs 树点开 → 文档格（data-workbench-panel-doc）在场', opened && docPanel >= 1, { opened, docPanel });

    // 等画布 Subcircuit 胞渲染（fsm_controller 绑定有效 → a.zoom 在场）
    let zoomInfo = null;
    for (let i = 0; i < 12; i++) {
      zoomInfo = await page.evaluate(() => {
        const zs = [...document.querySelectorAll('[data-workbench-panel-doc] a.zoom')];
        const z = zs[0];
        if (!z) return { count: 0 };
        const r = z.getBoundingClientRect();
        return { count: zs.length, cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
      });
      if (zoomInfo.count > 0) break;
      await sleep(1000);
    }
    item('Subcircuit 胞放大镜在场（a.zoom）', zoomInfo.count > 0, zoomInfo);

    if (zoomInfo.count > 0) {
      // 几何命中（产品同法——命中测试解析不到 foreignObject 里的 a.zoom）
      await page.mouse.click(zoomInfo.cx, zoomInfo.cy);
      const modalThere = await page.waitForSelector('[data-inner-host]', { timeout: 8000 }).then(() => true, () => false);
      item('点放大镜 → 展开图模态真开（data-inner-host）', modalThere, { zoomInfo, modalThere });

      if (modalThere) {
        // 基线定态：侧栏必须开着（toggle 是翻转语义——起手收着的话点一下是「开」，宿主反缩 → 假 FAIL）
        const expanded0 = await page.getAttribute('[data-workbench-toggle-sidebar]', 'aria-expanded');
        if (expanded0 !== 'true') {
          await page.click('[data-workbench-toggle-sidebar]').then(() => {}, () => {});
          await sleep(900);
        }
        const measure = () => page.evaluate(() => {
          const host = document.querySelector('[data-inner-host]');
          const svg = host?.querySelector('svg');
          const r = host?.getBoundingClientRect();
          const pw = window.__innerPaper;
          // joint 4.x setDimensions 写 CSS style（$el.css width:'1032px'），svg attr 恒 '100%'——
          // 读 attr 是 parseFloat('100%')=100 的假象。权威读数：paper.options.width（setDimensions 落点）
          // ＋svg getBoundingClientRect（视口视觉真值）。
          return {
            hostW: r ? Math.round(r.width) : null, hostH: r ? Math.round(r.height) : null,
            pwOptW: pw?.options?.width ?? null, pwOptH: pw?.options?.height ?? null,
            svgRectW: svg ? Math.round(svg.getBoundingClientRect().width) : null,
            clipped: r ? (r.right > innerWidth + 1 || r.bottom > innerHeight + 1) : null,
          };
        });
        const before = await measure();
        await page.click('[data-workbench-toggle-sidebar]').then(() => {}, () => {});
        await sleep(1200);
        const after = await measure();
        const hostGrew = before.hostW !== null && after.hostW !== null && after.hostW > before.hostW; // 关侧栏 → 宿主变宽
        const svgTracks = after.pwOptW !== null && after.hostW !== null && Math.abs(after.pwOptW - after.hostW) <= 2
          && after.svgRectW !== null && Math.abs(after.svgRectW - after.hostW) <= 2;
        item('② 关侧栏 → 展开图不裁内容（SVG 跟随宿主现尺寸，容差 2px）',
          hostGrew && svgTracks && !after.clipped,
          { before, after, hostGrew, svgTracks },
          'RO 观察宿主 setDimensions 跟随（⛔ scaleContentToFit 推翻手动缩放）；wb-found/31 §2-②');
        await page.click('[data-workbench-toggle-sidebar]').then(() => {}, () => {});
        await sleep(600);
        await page.keyboard.press('Escape');
        await sleep(400);
      }
    }
  } catch (e) {
    result.fatal = String((e && e.stack) || e).slice(0, 1200);
    console.error('FATAL', result.fatal);
  } finally {
    try {
      if (page && originalRoot) {
        const back = await page.evaluate(async (newRoot) => {
          try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
          catch (e) { return { ok: false, error: String(e) }; }
        }, originalRoot);
        result.sections.rootRestored = { ok: back.ok };
      }
      if (lastProjectRaw !== null) {
        fs.writeFileSync(LAST_PROJECT, lastProjectRaw, 'utf8');
        result.sections.lastProjectRestored = fs.readFileSync(LAST_PROJECT, 'utf8') === lastProjectRaw;
      }
    } catch (e) { result.sections.restoreError = String(e).slice(0, 400); }
    await browser.close().catch(() => {});
    // 换根回后再清 witness（句柄释放要等一拍——首跑 EPERM 教训）＋清首跑残件
    if (witness && fs.existsSync(witness)) {
      let removed = false;
      for (let i = 0; i < 4 && !removed; i++) {
        await sleep(1500);
        try { fs.rmSync(witness, { recursive: true, force: true }); removed = !fs.existsSync(witness); }
        catch { }
      }
      result.sections.witnessRemoved = removed;
    }
    const leftovers = fs.readdirSync(os.tmpdir()).filter((d) => d.startsWith('r495-witness-')).map((d) => path.join(os.tmpdir(), d));
    result.sections.leftoverWitness = leftovers;
    const pass = result.items.filter((x) => x.verdict === 'PASS').length;
    const fail = result.items.filter((x) => x.verdict === 'FAIL').length;
    result.summary = { total: result.items.length, pass, fail, unpointed: result.items.filter((x) => x.verdict === 'UNPOINTED').length };
    fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(result, null, 2), 'utf8');
    console.log(`\nRESTORE root=${result.sections.rootRestored?.ok} lastProject=${result.sections.lastProjectRestored ?? 'n/a'} witnessRemoved=${result.sections.witnessRemoved ?? 'n/a'} leftovers=${JSON.stringify(leftovers)}`);
    console.log(`SUMMARY ${JSON.stringify(result.summary)} -> ${path.join(OUT, OUT_NAME + '.json')}`);
    process.exitCode = fail > 0 || result.fatal ? 1 : 0;
  }
})().catch((e) => { console.error('FATAL_OUTER', String((e && e.stack) || e).slice(0, 800)); process.exit(1); });
