// R92 闸门：**连线走线方式是全局的一份**（用户原话第 2、3 条：不该只管沙盒；改完线路要立刻变）。
//
// ⚠ R379 收口改锚（2026-10-31）：R362 推翻重做后旧锚全数退役——
//   · 旧「沙盒工具栏设置钮」`button[data-sandbox-settings]` 与旧设置面板的下拉
//     `select[data-wire-style]`（旧 src/components/SettingsPanel.tsx）随 R150 路标③/旧 React UI 整块删除；
//   · 配置真源搬到宿主 `verilogViz.sandbox.wireStyle`（写面名册 shared/hostConfig.ts 的 VV_WRITEABLE），
//     界面上那颗下拉的唯一现主人＝`src/canvas/SettingsDock.tsx` → `SettingsPanel.tsx`
//     （按名册逐行渲染 `data-testid="set-sandbox.wireStyle"`，入口 `data-testid="settings-entry"`）；
//   · 「两模式」不再是同页两视图：编译画布住 index.html（CanvasApp），沙盒画布的生产主人住
//     doc.html（DocApp 内嵌 SandboxCanvas）——两页各挂同一颗 SettingsDock、吃同一颗 store。
// 射程（能观察到的形状，不吹"当场跨页同值"——跨页推送归宿主线，真机档在 pnpm test:real）：
//   [1] 编译画布页：设置面板里只改那颗下拉 ⇒ 编译画布每条线**当场**换 router 并重画
//       （UI → updateConfig → configChanged → settingsStore → Canvas 订阅，全链真路径，不 reload、不重编译）
//   [2] 沙盒画布页（doc.html）：同一颗 `sandbox.wireStyle` 喂给沙盒画布 ⇒ 沙盒每条线当场重排
//       （DocApp pullConfig → 同一颗 store → SandboxCanvas 订阅；"全局一份"的另一半）
//   [3] 三档里至少两档形状互不相同，且切回默认**回到基线签名**（可逆＝不是单向覆写；
//       基线这一档是真档——宿主配置落过店，走线是显式 metro，⛔ 旧档"基线没设过"那笔注随旧形状退役）
//   [4] 静态反向臂：两个画布都只从 `settingsStore` 那份 `wireStyle` 取档（不许硬编码、不许第二个
//       持久化键）；下拉有现主人（SettingsPanel 按写面名册渲染 set-<key>，名单主人 shared/hostConfig.ts）
//   判据是关系型的，不钉绝对像素／顶点数。
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1496;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(1496)); } catch { }
const URL = `http://localhost:${PORT}/index.html`;
const URL_DOC = `http://localhost:${PORT}/doc.html`;
const UI = require('./_ui.cjs');
// R379：编译侧＝index.html + 宿主推送单；设置面板的 RPC 线要一颗会说 updateConfig/configChanged 的宿主
// ⇒ 用 tests/_dochost.cjs 的假宿主（r195/r245 同款：桌面壳形状，走 index.html 里那段真垫片）。
const DH = require('./_dochost.cjs');
const { pushCompile, waitCompiled } = UI;
const sleep = UI.sleep;
const J = (o) => JSON.stringify(o);
let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

// 线多、跨度大，换档才有可见差别（玩具夹具三颗门挤在原点＝没测）
const VERILOG = `module top(input [3:0] a, input [3:0] b, input sel, output [3:0] y, output [3:0] z);
  wire [3:0] s1;
  wire [3:0] s2;
  assign s1 = a & b;
  assign s2 = a | b;
  assign y = sel ? s1 : s2;
  assign z = (sel & a[0]) ? (s1 ^ s2) : (s1 + s2);
endmodule
`;

// ⚠ 这颗箭头**自带 JSDoc**，只能整颗交给 Playwright 序列化：拼成 `'return ' + SIG.toString()`
//   会因为 ASI 直接返回 undefined（本轮踩过，读数一片 undefined，看着像画布坏了）。
//   ⚠ 还要**显式选主人**：离开编译模式后 `__djsDebug` 可能还攥着那张已卸载的 paper。
const SIG = (wantSandbox) => {
  const fromDebug = (window).__djsDebug && (window).__djsDebug.getPaper ? (window).__djsDebug.getPaper() : null;
  const paper = wantSandbox ? ((window).__sandboxPaper || fromDebug) : (fromDebug || (window).__sandboxPaper);
  if (!paper || !paper.model) return null;
  return paper.model.getLinks().map((lk) => {
    const r = lk.get('router');
    const view = lk.findView(paper);
    const p = view && view.el ? view.el.querySelector('path.connection, path[class*=connection], path') : null;
    const d = p && p.getAttribute('d') ? p.getAttribute('d') : '';
    return { router: String((r && r.name) || '（默认）'), seg: (d.match(/[A-Za-z]/g) || []).length, len: d.length };
  });
};
const keyOf = (arr) => (arr || []).map((x) => `${x.router}:${x.seg}`).join('|');
const routersOf = (arr) => Array.from(new Set((arr || []).map((x) => x.router)));

/** 打开设置面板并等那颗走线下拉真渲染出来（行由名册派生，要等 getConfig 回包才挂）。 */
async function openWireStyleSelect(page) {
  await page.click('button[data-testid="settings-entry"]');
  await page.waitForSelector('[data-testid="settings-panel"]', { timeout: 8000 });
  await page.waitForSelector('select[data-testid="set-sandbox.wireStyle"]', { timeout: 8000 });
  return page.locator('select[data-testid="set-sandbox.wireStyle"]').first();
}

/** 现读 settingsStore 那颗键（闸门驱动是 settingsStore 名义上的消费方之一——⛔ 另开后门）。 */
const storeWireStyle = async () => {
  const m = await import('/src/store/settingsStore.ts');
  return m.settingsStore.getSandboxSettings().wireStyle;
};

(async () => {
  let server, browser;
  const errors = [];
  try {
    UI.freePort(PORT);
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: PROJECT_ROOT, stdio: 'ignore' });
    server.unref?.();
    const dl = Date.now() + 45000;
    while (Date.now() < dl) { try { if ((await fetch(URL)).ok) break; } catch { } await sleep(500); }
    browser = await PLAYWRIGHT.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    // 假宿主必须在应用挂载前挂上（getHost 现读 acquireVsCodeApi——r195 同款）。
    await DH.installFakeHost(page, { seedId: 'r92-' + Date.now(), tauri: true, files: {} });
    await UI.boot(page, URL, { marker: 'button[data-testid="settings-entry"]' });
    const JOB = { files: [{ name: 'r92_routing.v', content: VERILOG }], topModule: 'top', entryName: 'r92_routing.v' };
    await pushCompile(page, JOB);
    const comp = await waitCompiled(page, { minCells: 3 });
    if (comp.status !== 'compiled') bad('[0] 前置', `编译推送没出图：${J(comp)}`);
    await sleep(2500);
    const compileBaseline = await page.evaluate(SIG, false);
    if (!compileBaseline || !compileBaseline.length) bad('[0] 前置', '编译画布读不到线（SIG 空）');

    // ---- [1][3] 编译画布页：设置面板里只改那颗下拉 ⇒ 每条线当场换 router 并重画 ----
    if (compileBaseline && compileBaseline.length) {
      let sel = null;
      try { sel = await openWireStyleSelect(page); } catch (e) { bad('[0] 前置', `设置面板/走线下拉没开出来：${String(e).slice(0, 120)}`); }
      if (sel) {
        const metroKey = keyOf(compileBaseline);
        await sel.selectOption('orthogonal'); await sleep(1200);
        const orthoLinks = await page.evaluate(SIG, false);
        const orthoKey = keyOf(orthoLinks);
        await sel.selectOption('straight'); await sleep(1200);
        const straightLinks = await page.evaluate(SIG, false);
        const straightKey = keyOf(straightLinks);
        await sel.selectOption('metro'); await sleep(1200);
        const backLinks = await page.evaluate(SIG, false);
        const storeNow = await page.evaluate(storeWireStyle).catch(() => `载不进（${'settingsStore 模块'}）`);
        console.log(`  [现场] 编译 link=${compileBaseline.length} ｜ 三档 router：默认=${J(routersOf(compileBaseline))} 直角=${J(routersOf(orthoLinks))} 直线=${J(routersOf(straightLinks))}`);
        console.log(`  [现场] 签名长度：默认 ${metroKey.length}／直角 ${orthoKey.length}／直线 ${straightKey.length}／切回默认 ${keyOf(backLinks).length}｜store 回读=${J(storeNow)}`);
        (orthoLinks.length === compileBaseline.length && orthoKey !== metroKey
          && routersOf(orthoLinks).length === 1 && routersOf(orthoLinks)[0] === 'orthogonal' ? ok : bad)(
          '[1] 设置面板里只改那颗下拉（不 reload／不重编译），编译画布每条线当场换 router 并重画',
          `link=${orthoLinks.length} 档=${J(routersOf(orthoLinks))} 签名${orthoKey !== metroKey ? '变了' : '★没变'}｜store 回读=${J(storeNow)}`);
        const kinds = new Set([routersOf(compileBaseline).join(), routersOf(orthoLinks).join(), routersOf(straightLinks).join()]);
        // 宿主配置落过店 ⇒ 基线那档是**真档**（建树时 applyWireStyle('metro') 已把每条线显式挂上 metro）
        // ⇒ 切回默认应当逐字回到基线签名（可逆＝不是单向覆写）。旧档"基线没设过、只能判家族"的注随旧形状退役。
        (kinds.size >= 2 && routersOf(backLinks).join() === 'metro' && keyOf(backLinks) === metroKey ? ok : bad)(
          '[3] 三档里至少两档的 router 互不相同，且切回默认逐字回到基线签名',
          `互异档数=${kinds.size}（${J([...kinds])}）／切回后=${J(routersOf(backLinks))} 签名${keyOf(backLinks) === metroKey ? '回基线' : '★没回基线'}`);
      }
    }

    // ---- 抓一份真 .djs 图（走真「复制到沙盒」链：假宿主把落盘字节记进 __vvHost.files）----
    let graphJson = null;
    try {
      await page.click('[data-testid="copy-sandbox"]');
      for (let i = 0; i < 40 && !graphJson; i++) {
        await sleep(250);
        const files = await page.evaluate(() => (window.__vvHost && window.__vvHost.files) || null).catch(() => null);
        if (files) {
          const name = Object.keys(files).find((n) => n === 'r92_routing.djs') || Object.keys(files).find((n) => n.endsWith('.djs'));
          if (name) graphJson = String(files[name] || '');
        }
      }
    } catch { /* 下面按缺夹具判 */ }
    if (!graphJson) bad('[0] 前置', '「复制到沙盒」没拿到图（__vvHost.files 里没有 .djs）——[2] 没夹具可喂');

    // ---- [2] 沙盒画布页（doc.html＝沙盒画布的生产主人）：同一颗档喂沙盒 ⇒ 当场重排 ----
    if (graphJson) {
      const page2 = await browser.newPage({ viewport: { width: 1500, height: 950 } });
      page2.on('pageerror', (e) => errors.push('[doc]' + String(e).slice(0, 150)));
      await DH.installFakeHost(page2, { seedId: 'r92sb-' + Date.now(), tauri: true, docName: 'r92sb.djs', files: { 'r92sb.djs': graphJson } });
      await DH.bootDoc(page2, PORT, { settle: 2200 });
      let linksUp = false;
      try {
        await page2.waitForFunction(() => {
          const p = (window).__sandboxPaper;
          return !!(p && p.model && p.model.getLinks().length > 0);
        }, null, { timeout: 30000 });
        linksUp = true;
      } catch { /* 下面按读数判 */ }
      if (!linksUp) {
        bad('[2] 同一颗全局档喂沙盒画布（doc.html）：面板改档后每条线当场重排', 'doc.html 沙盒画布没出线（夹具/装载链断了）');
      } else {
        await sleep(1200);
        const sbBaseline = await page2.evaluate(SIG, true);
        let sel2 = null;
        try { sel2 = await openWireStyleSelect(page2); } catch (e) { bad('[2] 同一颗全局档喂沙盒画布（doc.html）：面板改档后每条线当场重排', `设置面板没开出来：${String(e).slice(0, 120)}`); }
        if (sel2) {
          await sel2.selectOption('orthogonal'); await sleep(1200);
          const sbAfter = await page2.evaluate(SIG, true);
          const store2 = await page2.evaluate(storeWireStyle).catch(() => null);
          console.log(`  [现场] 沙盒 link=${(sbBaseline || []).length}｜改档前=${J(routersOf(sbBaseline))} 改档后=${J(routersOf(sbAfter))}｜store 回读=${J(store2)}`);
          (sbBaseline && sbAfter && sbAfter.length === sbBaseline.length && sbAfter.length > 0
            && keyOf(sbAfter) !== keyOf(sbBaseline)
            && routersOf(sbAfter).length === 1 && routersOf(sbAfter)[0] === 'orthogonal' ? ok : bad)(
            '[2] 同一颗全局档喂沙盒画布（doc.html＝沙盒的生产主人）：面板改档后每条线当场换 router（无重开文档）',
            `link=${(sbAfter || []).length} 档=${J(routersOf(sbAfter))}（改档前=${J(routersOf(sbBaseline))}）store 回读=${J(store2)}`);
        }
      }
      await page2.close().catch(() => { });
    }

    // ---- [4] 静态反向臂 ----
    const canvasSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/Canvas.tsx'), 'utf8');
    const sbxSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src/components/SandboxCanvas.tsx'), 'utf8');
    // ⚠ 按行判定（旧档教训：正则抓实参会撞上右括号）：每一处 `applyWireStyle(` 那一行必须带 `wireStyle`。
    const callLines = (canvasSrc + '\n' + sbxSrc).split(/\r?\n/).filter((l) => /applyWireStyle\(/.test(l));
    const allFromStore = callLines.length >= 2 && callLines.every((l) => /wireStyle/.test(l));
    const hardcoded = /applyWireStyle\([^,]+,\s*(['"])(metro|orthogonal|straight)\1/.test(canvasSrc + sbxSrc);
    const secondKey = /(localStorage\.[gs]etItem\([^)]*(wireStyle|wire_style|routing))|verilog-viz-(wire|routing)/i.test(canvasSrc + sbxSrc);
    // 那颗下拉的现主人（R379 改锚）：SettingsDock 挂入口钮；SettingsPanel 按写面名册渲染 `set-${spec.key}`；
    // 名单主人 shared/hostConfig.ts 里 `sandbox.wireStyle` 带三档 enumOf。旧主人（src/components/SettingsPanel.tsx
    // 与 data-wire-style）随旧 React UI 整块退役——判据跟着真主人走。
    const dockSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src/canvas/SettingsDock.tsx'), 'utf8');
    const panelSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'src/canvas/SettingsPanel.tsx'), 'utf8');
    const rosterSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'shared/hostConfig.ts'), 'utf8');
    const hasAnchor = /data-testid="settings-entry"/.test(dockSrc)
      && /set-\$\{spec\.key\}/.test(panelSrc)
      && /key:\s*'sandbox\.wireStyle'/.test(rosterSrc)
      && /enumOf:\s*\['metro',\s*'orthogonal',\s*'straight'\]/.test(rosterSrc);
    (allFromStore && !hardcoded && !secondKey && hasAnchor ? ok : bad)(
      '[4] 静态反向臂：两个画布都只读 settingsStore 那一份 wireStyle（无硬编码／无第二个持久化键），下拉有现主人',
      `调用行=${callLines.length}（全带 wireStyle=${allFromStore}） 硬编码=${hardcoded} 第二份持久化=${secondKey} ` +
      `锚点在=${hasAnchor}（settings-entry＋set-\${spec.key}＋名册 sandbox.wireStyle 三档 enum）`);
    (errors.length ? bad : ok)('[5] 全程无页面异常（两页）', errors.slice(0, 3).join(' | '));
    console.log(`\n===== R92 走线全局化: ${pass} PASS / ${fail} FAIL / 0 UNVERIFIED =====`);
  } catch (e) {
    console.log('FATAL', String(e && e.stack || e).slice(0, 400));
    console.log(`\n===== R92 走线全局化: ${pass} PASS / ${fail} FAIL / 0 UNVERIFIED =====`);
  } finally {
    try { await browser?.close(); } catch { }
    try { server?.kill('SIGKILL'); } catch { }
    UI.freePort(PORT);
    process.exit(fail > 0 ? 1 : 0);
  }
})();
