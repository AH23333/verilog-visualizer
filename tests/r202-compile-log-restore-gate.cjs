// R202 束2 新增闸门：**起手还原上次会话的编译留档**（#159 后半）。
//
// 为什么要有这颗：桌面壳此前屏幕诊断区是编译日志唯一副本——关窗就没。束1 让宿主把
// appendOutput/publishProblems 落进 .vv/logs 两档（r164 [15]-[23] 族量的是"上送"那半），
// 束2 把第 20 颗 RPC `compileLogSnapshot` 的读数灌回诊断区。这颗档量的是**还原那半**：
// 起手拉快照、诚实标注「上次会话」、⛔ 回写（防滚雪球）、新编译清旗、无留档安静。
//
//  [1] 有留档：起手还原上屏——诊断区自动展开、两条问题（错误/警告）逐字、锚点带行号/无行号分开、计数「错误 1 · 警告 1」
//  [2] 有留档：summary 与 log details 两处都带那句「上次会话的编译留档（非本轮编译）」，留档原文逐字可复制
//  [3] 有留档：⛔ flash——那句「这份源码没能编译」⛔ 跟着留档上屏（源码可能早已改好）
//  [4] 有留档：⛔ 回写——boot 阶段 appendOutput/publishProblems 零调用（还原再进留档＝滚雪球）；
//      且 compileLogSnapshot 真被调过（接线在场，⛔ [1] 的假绿）
//  [5] 有留档：新编译一开跑清旗——pushCompile 新单后标注消失、问题与日志换成新单的、flash 恢复工作
//  [6] 无留档（两档都缺＝空快照＋null）：安静——无诊断区、无 notice、无 pageerror
//  [7] 扩展壳那形（空快照＋note 带话）：同 [6] 安静——note ⛔ 上屏糊进诊断区
//  [8] 全程无 pageerror、无 4xx/5xx 资源（唯一豁免＝浏览器隐式 /favicon.ico，豁免条件写在档里）
// ⚠ 形态说明：`?src=` 缺席＝画布不走自取源自编支路（CanvasApp L140），留档常驻可判——
//    带 ?src= 的主流程里编译与还原赛跑（seqRef 护栏：编译先开跑＝留档过期不盖），那是 useHostCompile 的
//    单元语义，⛔ 在这颗档里演竞速（时序不稳＝闸门自红）。
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1576;
const CANVAS_URL = `http://localhost:${PORT}/index.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 留档夹具：上一次会话编译炸在哪。problems 形状＝protocol.rs publish_problems 落盘的那份
// （fileName/line/message/severity）；log 带两段可识别标记，判"原文逐字"用。
const ARCHIVED = {
  log: '正在编译… examples/alu_top.v\n[ARCHIVED-YOSYS] ERROR: syntax error near line 17\n留档原文不许被改写',
  problems: [
    { fileName: 'examples/alu_top.v', line: 17, message: 'ARCHIVED-PROBLEM-语法错留在档里', severity: 'error' },
    { fileName: 'examples/alu_core.v', line: null, message: 'ARCHIVED-WARNING-留档里的警告', severity: 'warning' },
  ],
  archivedAt: 1729000000000,
};
// 扩展壳那形（束1 定的语义腿）：恒空快照＋note 真话。
const EXT_EMPTY = { log: '', problems: [], archivedAt: null, note: '本壳日志住 Output 面板实时，无宿主留档' };
const MARK = '上次会话的编译留档（非本轮编译）';

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

(async () => {
  let server, browser;
  const perr = [];
  const net = [];
  fs.mkdirSync(path.join(ROOT, '.tmpbuild'), { recursive: true });
  const watch = (page, tag) => {
    page.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error') perr.push(`[${tag} console] ` + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
  };
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(CANVAS_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });

    // ── A 臂：有留档 ⇒ 起手还原上屏 ──
    const pageA = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(pageA, 'A');
    await DH.installFakeHost(pageA, {
      seedId: 'r202restore' + Date.now(), tauri: true,
      files: { 'examples/alu_top.v': 'module alu_top(); endmodule' },
      compileLog: ARCHIVED,
    });
    await pageA.goto(CANVAS_URL, { waitUntil: 'domcontentloaded' });
    // 留档灌回后诊断区在场且自动展开（problems 非空的既有效应，r164 [22] 同族）
    await pageA.waitForFunction(() => { const d = document.querySelector('[data-compile-diagnostics]'); return !!d && d.open; }, null, { timeout: 20000 });
    const restored = await pageA.evaluate(() => ({
      status: document.querySelector('[data-compile-diagnostics] [role="status"]').textContent,
      summaryMark: document.querySelector('[data-compile-diagnostics] > summary').textContent.includes('上次会话的编译留档'),
      rows: [...document.querySelectorAll('[data-compile-problem] > div')].map((e) => e.textContent),
      anchors: [...document.querySelectorAll('[data-compile-problem] > code')].map((e) => e.textContent),
    }));
    (restored.status === '错误 1 · 警告 1'
      && JSON.stringify(restored.rows) === JSON.stringify(ARCHIVED.problems.map((p) => p.message))
      && JSON.stringify(restored.anchors) === JSON.stringify(['examples/alu_top.v:17', 'examples/alu_core.v']))
      ? ok('[1] 有留档：起手还原上屏（两条问题逐字、锚点带行号/无行号分开、计数对）', restored.status)
      : bad('[1] 还原内容不对', JSON.stringify(restored).slice(0, 360));
    await pageA.locator('[data-compile-log] > summary').click();
    const logRead = await pageA.evaluate(() => ({
      mark: document.querySelector('[data-compile-log]').textContent.includes('上次会话的编译留档'),
      text: document.querySelector('[data-compile-log] pre').textContent,
      summarySaid: document.querySelector('[data-compile-diagnostics] > summary').textContent.includes('上次会话的编译留档'),
    }));
    (logRead.mark && logRead.summarySaid && logRead.text === ARCHIVED.log)
      ? ok('[2] 两处标注在场，留档原文逐字（可复制，⛔ 被预拼标记污染）')
      : bad('[2] 标注或缺或日志被改写', JSON.stringify({ mark: logRead.mark, summarySaid: logRead.summarySaid, text: logRead.text.slice(0, 160) }));
    await sleep(1000);   // 给 flash 效应留足触发窗（它若要错发，problems 落定那一拍就该发）
    const flashed = await pageA.evaluate(() => !!document.querySelector('[data-canvas-notice]'));
    !flashed
      ? ok('[3] 留档⛔ 触发「这份源码没能编译」flash（上次会话的错⛔ 诈成本轮的）')
      : bad('[3] 留档跟着 flash 上屏了', String(await pageA.evaluate(() => (document.querySelector('[data-canvas-notice]') || {}).textContent)).slice(0, 160));
    const roA = await DH.fakeHostReadout(pageA);
    (!roA.reqs.includes('appendOutput') && !roA.reqs.includes('publishProblems') && roA.reqs.includes('compileLogSnapshot'))
      ? ok('[4] ⛔回写（boot 零 appendOutput/publishProblems＝防滚雪球），且快照真被拉过', `reqs ${roA.reqs.length} 次`)
      : bad('[4] 还原被回写进留档，或快照根本没拉', JSON.stringify({ reqs: roA.reqs, unknown: roA.unknown }).slice(0, 240));
    await pageA.screenshot({ path: path.join(ROOT, '.tmpbuild/r202f-restore-present.png') });

    // ── [5] 新编译清旗：标注撤、内容换、flash 复工 ──
    await UI.pushCompile(pageA, {
      files: [{ name: 'x_new.v', content: 'module x_new(); endmodule' }], topModule: 'x_new', entryName: 'x_new.v',
      bindingErrors: ['NEW-ROUND-PROBLEM'], bindingAnchors: [{ file: 'x_new.v', line: 3 }],
    });
    await pageA.waitForFunction(() => document.querySelectorAll('[data-compile-problem]').length === 1 && document.querySelector('[data-compile-problem]').textContent.includes('NEW-ROUND-PROBLEM'), null, { timeout: 20000 });
    const afterNew = await pageA.evaluate(() => ({
      summaryMark: document.querySelector('[data-compile-diagnostics] > summary').textContent.includes('上次会话的编译留档'),
      logMark: document.querySelector('[data-compile-log]').textContent.includes('上次会话的编译留档'),
      logHasArchive: document.querySelector('[data-compile-log] pre').textContent.includes('ARCHIVED-YOSYS'),
      notice: (document.querySelector('[data-canvas-notice]') || {}).textContent || '',
    }));
    (!afterNew.summaryMark && !afterNew.logMark && !afterNew.logHasArchive && /NEW-ROUND-PROBLEM/.test(afterNew.notice))
      ? ok('[5] 新编译清旗：标注撤、留档原文被替换、flash 对新单复工（那半⛔ 被永久压掉）', afterNew.notice.slice(0, 80))
      : bad('[5] 清旗不干净或 flash 没复工', JSON.stringify(afterNew).slice(0, 300));

    // ── B 臂：无留档（两档都缺）⇒ 安静 ──
    const pageB = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(pageB, 'B');
    await DH.installFakeHost(pageB, {
      seedId: 'r202quiet' + Date.now(), tauri: true,
      files: { 'examples/alu_top.v': 'module alu_top(); endmodule' },
      // ⛔ compileLog：假宿主缺省臂＝空快照＋null（真宿主刚装完/没编过的形状）
    });
    await pageB.goto(CANVAS_URL, { waitUntil: 'domcontentloaded' });
    await pageB.waitForFunction(() => !!document.querySelector('a[href="app.html"]'), null, { timeout: 20000 });
    await sleep(1200);   // 给快照回包与渲染留足时间——安静要在"它有机会说话"之后判才有效
    const quiet = await pageB.evaluate(() => ({
      diag: !!document.querySelector('[data-compile-diagnostics]'),
      notice: !!document.querySelector('[data-canvas-notice]'),
    }));
    const roB = await DH.fakeHostReadout(pageB);
    (!quiet.diag && !quiet.notice && roB.reqs.includes('compileLogSnapshot') && roB.unknown.length === 0)
      ? ok('[6] 无留档：拉过快照而屏幕安静（拉了≠要说，"没留过"与"留了但空"都闭嘴）')
      : bad('[6] 没留档却说话了', JSON.stringify({ quiet, reqs: roB.reqs, unknown: roB.unknown }).slice(0, 300));
    await pageB.screenshot({ path: path.join(ROOT, '.tmpbuild/r202f-restore-quiet.png') });

    // ── C 臂：扩展壳那形（空快照＋note 带话）⇒ 同形安静 ──
    const pageC = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(pageC, 'C');
    await DH.installFakeHost(pageC, {
      seedId: 'r202ext' + Date.now(), tauri: true,
      files: { 'examples/alu_top.v': 'module alu_top(); endmodule' },
      compileLog: EXT_EMPTY,
    });
    await pageC.goto(CANVAS_URL, { waitUntil: 'domcontentloaded' });
    await pageC.waitForFunction(() => !!document.querySelector('a[href="app.html"]'), null, { timeout: 20000 });
    await sleep(1200);
    const extQuiet = await pageC.evaluate(() => ({
      diag: !!document.querySelector('[data-compile-diagnostics]'),
      notice: !!document.querySelector('[data-canvas-notice]'),
      noteLeaked: /Output 面板/.test(document.body.textContent || ''),
    }));
    (!extQuiet.diag && !extQuiet.notice && !extQuiet.noteLeaked)
      ? ok('[7] 扩展壳空快照＋note：同形安静（note ⛔ 糊上屏——那是给 agent 的账面话）')
      : bad('[7] note 或空快照把桌面诊断区撑出来了', JSON.stringify(extQuiet));

    // 豁免（自带声明的硬规则，同 r164 [8]）：浏览器**隐式**去要 /favicon.ico＝dev 服务器 404。
    const isImplicitFavicon = (s) => /404[\s\S]*\/favicon\.ico/.test(s);
    const realErr = perr.filter((s) => !isImplicitFavicon(s));
    realErr.length === 0 && net.filter((s) => !isImplicitFavicon(s)).length === 0
      ? ok('[8] 全程无 pageerror、无 4xx/5xx 资源')
      : bad('[8] 屏幕之外还有东西坏了', JSON.stringify({ perr: realErr.slice(0, 4), http: net.slice(0, 6) }).slice(0, 460));
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 320) + ' | http=' + JSON.stringify(net).slice(0, 240));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log(`\n== r202-compile-log-restore: PASS ${pass} / FAIL ${fail} ==`);
  process.exit(fail ? 1 : 0);
})();
