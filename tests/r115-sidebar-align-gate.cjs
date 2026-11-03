// R115 闸门：两模式左栏视觉对齐（R99 项4 的收官断言）——R379 收口改锚（2026-10-31）。
//
// ⚠ 形态变更（R362 推翻重做）：「两模式各有一套同款面板头」的前提死了——
//   · 旧编译侧左栏（文件/模块/层次 + sim-lock-toggle 胶囊）随旧 React UI 整块退役；
//     index.html 现在只剩 CanvasApp 残体（无左栏、无活动栏），仿真控制住 [data-canvas-toolbar]。
//   · 编译侧那一半今天住 VS Code 形的 IDE 壳（app.html / IdeShell.tsx）：侧栏两节
//     （源码/文档）的节头是**另一族**——R366 按 VS Code paneview.css 校准
//     （22px 行高・11px/700・uppercase・0.3px 字距・计数 11px/400 margin-right 8px），
//     与沙盒面板头（10px/14px・11px/600・uppercase）**本来就不同族**。
// ⇒ 旧「六组 css 全等」判据退役，改**两族各自对表**（互等照旧，跨族全等⛔ 再判——
//    两族各有各的设计正本，拉平才是把 R366 的校准抹掉）：
//   [setup] 五组面板头读数到手（沙盒三组 gates.html ＋ IDE 壳两节 app.html）
//   [1] 两族各自对表：沙盒三组互等（pad/bb/字号/字重/字距/颜色）且守沙盒头形
//       （10px/14px・bb 非零・11px/600・uppercase）；IDE 壳两节互等且守 VS Code paneview 形
//       （22px・uppercase・11px/700・计数 11px/400）
//   [2] 头文本无英文字母残留（Modules/Hierarchy 那一族回潮即红；五组一起量）
//   [3] 两族侧栏容器外沿 borderRight 同宽且都可见（跨族比的是"都有右缘界线"，⛔ 比色值——主题令牌两套）
//   [4] 【退役】两模式默认侧栏宽一致（240 对齐）：对账对象没了——编译侧左栏已是 IDE 壳的资源管理器
//       （默认 300＝VS Code 持久化缺省，R362/R366 校准，主人 IdeShell.tsx SIDE_MIN/SIDE_MAX），
//       沙盒侧栏是画布自己的部件；"两模式默认宽一致"随旧 React 单页退役。
//   [6] 【退役】调试条胶囊＝编译侧同款胶囊（css 全等）：sim-lock-toggle 胶囊随旧 React UI 退役，
//       编译侧仿真控制已是 [data-canvas-toolbar] 工具条（VS Code 按钮族）——与沙盒调试条两族，
//       "css 全等"的前提不存在。活下来的跨侧契约只剩速度滑条同宽＝[7]。
//   [7] 两模式速度滑条同宽（90px 契约）：编译 [data-canvas-toolbar] ↔ 沙盒 [data-sandbox-debug-bar]
//   [5] 全程无页面异常
// 判据全部走 getComputedStyle，主题色值只做族内互比（换主题不碎）；钉的都是结构 literal（尺寸/字重/字距）。
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1159;
const URL = `http://localhost:${PORT}/index.html`;
const URL_GATE = `http://localhost:${PORT}/gates.html`;
const URL_APP = `http://localhost:${PORT}/app.html`;
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
// 统一树懒加载腿会发 childrenOf——DH 底座不认识 ⇒ pageerror 脏页（r369/r370 同款形状）：补 DESK 桌面文件族层。
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
// R155 fileStore 削皮：编译那一侧＝index.html + 宿主推送单（旧 fileStore + 『编译』按钮随旧 React UI 退役）。
const { pushCompile, waitCompiled } = UI;
// 夹具按末段名解析（test_files/ 会被用户在产品里整理）：见 tests/fixtures.cjs
const { fixture } = require('./fixtures.cjs');
const sleep = UI.sleep;
const J = (o) => JSON.stringify(o);
let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log('  PASS  ' + n + (d ? ' — ' + d : '')); };
const bad = (n, d) => { fail++; console.log('  FAIL  ' + n + (d ? ' — ' + d : '')); };

// 页内读数器：找当前可见左栏容器 + 其头部（带 borderBottom 的第一层盒）
const READER = () => {
  const sb = document.querySelector('[data-sandbox-sidebar]');
  if (!sb) return null;
  const host = sb;
  const hcs = getComputedStyle(host);
  // 头部：容器内第一层、贴顶（top 偏移 < 90）、borderBottom 非零的盒
  let head = null;
  for (const d of host.querySelectorAll('div')) {
    const cs = getComputedStyle(d);
    if (cs.borderBottomWidth !== '0px' && d.getBoundingClientRect().top - host.getBoundingClientRect().top < 90) { head = d; break; }
  }
  if (!head) return null;
  const fcs = getComputedStyle(head);
  // 头文本元素：head 自身若直接含文字则用之，否则找内部第一个含文字的 span/div
  let tEl = head;
  if (![...(head.childNodes || [])].some((n) => n.nodeType === 3 && n.textContent.trim())) {
    tEl = [...head.querySelectorAll('span,div')].find((x) => x.textContent.trim() && x.children.length === 0) || head;
  }
  const tcs = getComputedStyle(tEl);
  return {
    pad: fcs.paddingTop + '/' + fcs.paddingLeft,
    bbw: fcs.borderBottomWidth,
    bb: fcs.borderBottomWidth + ' ' + fcs.borderBottomColor,
    fs: tcs.fontSize, fw: tcs.fontWeight, ls: tcs.letterSpacing, tc: tcs.color, tt: tcs.textTransform,
    text: (tEl.textContent || '').trim().slice(0, 12),
    hostBorderRight: hcs.borderRightWidth + ' ' + hcs.borderRightColor,
    hostWidth: Math.round(host.getBoundingClientRect().width),
  };
};

// IDE 壳侧读数器（app.html）：侧栏两节头（.ide-sec-head）＋侧栏容器外沿
const IDE_READER = () => {
  const sb = document.querySelector('.ide-sidebar');
  if (!sb) return null;
  const read = (k) => {
    const sec = document.querySelector(`[data-workbench-section="${k}"]`);
    const head = sec && sec.querySelector('.ide-sec-head');
    const name = head && head.querySelector('.ide-sec-name');
    const count = head && head.querySelector('.ide-sec-count');
    if (!head || !name) return null;
    const hcs = getComputedStyle(head);
    const ncs = getComputedStyle(name);
    const ccs = count ? getComputedStyle(count) : null;
    return {
      text: (name.textContent || '').trim().slice(0, 12),
      h: hcs.height, tt: hcs.textTransform, bbw: hcs.borderBottomWidth,
      fs: ncs.fontSize, fw: ncs.fontWeight, ls: ncs.letterSpacing, tc: ncs.color,
      cntFs: ccs && ccs.fontSize, cntFw: ccs && ccs.fontWeight, cntMr: ccs && ccs.marginRight,
    };
  };
  const cs = getComputedStyle(sb);
  return {
    src: read('src'), doc: read('doc'),
    borderRight: cs.borderRightWidth + ' ' + cs.borderRightColor,
    hostWidth: Math.round(sb.getBoundingClientRect().width),
  };
};

async function pickPanel(page, key, wantText) {
  // 先点目标键，再验证头文本命中；「点当前面板=收起」语义下读不到就再点一次恢复
  for (let i = 0; i < 3; i++) {
    await page.evaluate((k) => { const b = document.querySelector(`button[data-activity="${k}"]`); if (b) b.click(); }, key);
    await sleep(420);
    const r = await page.evaluate(READER);
    if (r && (!wantText || r.text === wantText)) return r;
  }
  return page.evaluate(READER);
}

(async () => {
  let server, browser;
  const errs = [];
  try {
    UI.freePort(PORT);
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'ignore' });
    server.unref?.();
    const dl = Date.now() + 45000; while (Date.now() < dl) { try { if ((await fetch(URL)).ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 140)));

    // ---- 沙盒三面板：gates.html 的 SandboxCanvas（活动栏三颗切左栏）----
    await UI.boot(page, URL_GATE, { settle: 2200 });
    await page.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith('verilog-viz-')).forEach((k) => localStorage.removeItem(k)); });
    await UI.boot(page, URL_GATE, { reload: true });
    await sleep(500);
    await UI.newSandboxFile(page);
    await sleep(300);
    // 沙盒调试条胶囊（速度滑条读数归 [7]）
    const sbBar = await page.evaluate(() => {
      const host = document.querySelector('[data-sandbox-debug-bar]'); if (!host) return null;
      const slider = host.querySelector('input[type="range"]');
      const ms = slider && slider.getBoundingClientRect().width;
      return { sliderW: ms ? Math.round(ms) : null };
    });
    const sbFiles = await pickPanel(page, 'files', '文件');
    const sbModules = await pickPanel(page, 'modules', '部件');
    const sbHier = await pickPanel(page, 'hierarchy', '层次结构');
    const trio = [sbFiles, sbModules, sbHier];

    // ---- IDE 壳两节头（app.html＝编译侧今天的住址；假宿主供底座，空工程也画两节——R369）----
    await DH.installFakeHost(page, { seedId: 'r115-' + Date.now(), tauri: true, files: {} });
    await UI.boot(page, URL_APP, { marker: 'a.card', settle: 800 });
    let ide = null;
    try {
      await page.waitForSelector('[data-workbench-section="src"] .ide-sec-head', { timeout: 30000 });
      await sleep(600);
      ide = await page.evaluate(IDE_READER);
    } catch { ide = null; }
    const duo = ide ? [ide.src, ide.doc] : [null, null];

    // ---- [setup] 五组面板头读数到手 ----
    const got5 = [...trio, ...duo];
    if (got5.every(Boolean) && sbBar) ok('[setup] 五组面板头读数到手（沙盒三组 gates.html＋IDE 壳两节 app.html）',
      [...trio, ...duo].map((r) => r.text).join(','));
    else bad('[setup] 面板头读数缺失', J({ sbBar, trio: trio.map((r) => r && r.text), ide: duo.map((r) => r && r.text) }));

    // ---- [1] 两族面板头各自对表（沙盒头形 ↔ IDE paneview 形；跨族⛔ 互比）----
    if (got5.every(Boolean)) {
      const famEq = (arr, keys) => {
        const base = arr[0];
        return arr.map((r) => keys.filter((k) => String(r[k]) !== String(base[k]))).filter((d) => d.length);
      };
      const sbKeys = ['pad', 'bb', 'fs', 'fw', 'ls', 'tc'];
      const ideKeys = ['h', 'fs', 'fw', 'ls', 'tc', 'tt'];
      const sbDiffs = famEq(trio, sbKeys);
      const ideDiffs = famEq(duo, ideKeys);
      // 沙盒头形（SandboxSidebar 的 literal：10px/14px・bb 非零・11px/600・uppercase）
      const sbForm = trio.map((r) => r.pad === '10px/14px' && r.bbw !== '0px' && r.fs === '11px' && r.fw === '600' && r.tt === 'uppercase');
      // VS Code paneview 形（ide.css R366 校准：22px・uppercase・11px/700・计数 11px/400）
      const ideForm = duo.map((r) => r.h === '22px' && r.tt === 'uppercase' && r.fs === '11px' && r.fw === '700'
        && r.cntFs === '11px' && r.cntFw === '400');
      const sbBase = trio[0], ideBase = duo[0];
      (!sbDiffs.length && !ideDiffs.length && sbForm.every(Boolean) && ideForm.every(Boolean)
        ? ok('[1] 两族面板头各自对表：沙盒三组互等且守 10px/14px・11px/600・uppercase 头形；IDE 壳两节互等且守 VS Code paneview 22px・11px/700 形（跨族⛔ 互比）',
          `沙盒=${J([sbBase.pad, sbBase.fs, sbBase.fw, sbBase.tt])}｜IDE=${J([ideBase.h, ideBase.fs, ideBase.fw, ideBase.tt, 'cnt ' + ideBase.cntFs + '/' + ideBase.cntFw])}`)
        : bad('[1] 面板头两族对表有族内漂移或头形不守', J({ sbDiffs, ideDiffs, sbForm, ideForm })));
    } else {
      bad('[1] 两族面板头各自对表', '五组读数不齐（见 [setup]）');
    }

    // ---- [2] 头文本无英文残留（五组一起量）----
    const eng = got5.filter(Boolean).filter((r) => /[A-Za-z]/.test(r.text)).map((r) => r.text);
    if (got5.every(Boolean) && !eng.length) ok('[2] 头文本无英文残留（Modules/Hierarchy 那一族回潮即红）',
      `量到 ${got5.length} 组：${got5.map((r) => r.text).join(',')}`);
    else bad('[2] 英文残留或缺读数', eng.join(','));

    // ---- [3] 两族侧栏容器外沿 borderRight 同宽且都可见 ----
    const visColor = (c) => c && !/transparent|rgba\(0,\s*0,\s*0,\s*0\)/.test(c);
    if (ide) {
      const sbBr = trio[0].hostBorderRight.split(' ');
      const ideBr = ide.borderRight.split(' ');
      const sameW = sbBr[0] === ideBr[0] && sbBr[0] !== '0px';
      const bothVisible = visColor(sbBr.slice(1).join(' ')) && visColor(ideBr.slice(1).join(' '));
      (sameW && bothVisible ? ok('[3] 两族侧栏容器外沿 borderRight 同宽且都可见（跨族⛔ 比色值——主题令牌两套）',
        `沙盒=${trio[0].hostBorderRight}｜IDE=${ide.borderRight}`)
        : bad('[3] 外沿界线不一致或不可见', J({ sb: trio[0].hostBorderRight, ide: ide.borderRight })));
    } else bad('[3] 两族侧栏容器外沿 borderRight 同宽且都可见', 'IDE 侧栏没读到');

    // ---- [4]（退役）两模式默认侧栏宽一致 —— 档头退役账写明 why，⛔ 出格线 ----

    // ---- 编译侧速度滑条：index.html + 宿主推送单（工具条只在出图后渲染）----
    let cmpSliderW = null;
    try {
      await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(2400);
      await pushCompile(page, {
        files: [{ name: 'adder.v', content: require('fs').readFileSync(fixture('adder.v'), 'utf8') },
          { name: 'full_adder.v', content: require('fs').readFileSync(fixture('full_adder.v'), 'utf8') }],
        topModule: 'adder', entryName: 'adder.v',
      });
      const comp = await waitCompiled(page, { minCells: 3 });
      if (comp.status !== 'compiled') throw new Error('adder.v 没编译出来：' + J(comp));
      cmpSliderW = await page.evaluate(() => {
        const host = document.querySelector('[data-canvas-toolbar]');
        if (!host) return null;
        const slider = host.querySelector('input[type="range"]');
        const ms = slider && slider.getBoundingClientRect().width;
        return ms ? Math.round(ms) : null;
      });
    } catch (e) {
      bad('[7] 两模式速度滑条同宽（90px 契约）', `编译侧滑条读不到：${String(e && e.message || e).slice(0, 120)}`);
    }

    // ---- [7] 两侧速度滑条同宽（90px 契约）----
    if (cmpSliderW != null) {
      (sbBar && sbBar.sliderW != null && cmpSliderW === sbBar.sliderW ? ok : bad)(
        '[7] 两模式速度滑条同宽（90px 契约：编译 [data-canvas-toolbar] ↔ 沙盒 [data-sandbox-debug-bar]）',
        `编译=${cmpSliderW}px 沙盒=${sbBar ? sbBar.sliderW : '缺'}px`);
    }

    // ---- [5] 无页面异常 ----
    if (!errs.length) ok('[5] 全程无页面异常'); else bad('[5] 页面异常', errs.join(' | '));
  } catch (e) {
    bad('FATAL', String(e && e.message || e).slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { server && server.kill('SIGTERM'); } catch { }
    try { UI.reapViteByPort(PORT); } catch { }
  }
  console.log(`\n===== R115 sidebar-align: PASS=${pass} FAIL=${fail} UNVERIFIED=0 =====`);
  process.exitCode = fail ? 1 : 0;
})();
