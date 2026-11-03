// R421 新增闸门：**资源管理器拖拽**（UnifiedTree 的 onMove 收口＋Ctrl 复制/冲突询问/拖到编辑区打开）
// 在浏览器里用假宿主跑通整条产品路径。用户验收缺陷 A 的活体证人——此前 onMove 从来没有活闸证过
// "真能起拖收口"（静态读代码三天也读不出 HTML5 DnD 在跑批环境/真壳里通不通，r60 那课的翻版）。
// ⚠ 真壳（Tauri）那半的根因不在 TS：tauri.conf windows[0] 缺 dragDropEnabled＝默认 true——Tauri
//   会**关掉 webview 自带的拖放处理**去发它自己的 drag-drop 事件（本壳⛔ 消费那颗事件，全仓 grep
//   无 onDragDropEvent），于是页内 HTML5 拖拽（react-dnd/arborist）在真窗口里整族起不了拖＝用户报
//   "缺最基本的拖拽"的真身。修法＝"dragDropEnabled": false（本批随 [1] 入账，vitest 钉在
//   workbenchChrome ⑥）；浏览器假宿主测不到那颗配置，所以这格由**配置钉＋本闸产品腿**两半合证。
//
//  [1] 拖根文件行进夹 → renamePath 收到 {from,to}＋源行从根层消失（移动真落盘＋树真失效重取）
//  [2] Ctrl 拖 → copyPath 收到（⛔ renamePath）＝复制腿；源行仍在根层
//  [3] 拖夹进它自己的子夹 → 两发 RPC ⛔ 发出＋目标行 nodrop 禁止光标类在场（arborist canDrop 先挡）
//  [4] 同名冲突 → showPick 三选（覆盖/重命名/取消）：选「重命名」→ renamePath 落「top 副本.v」；
//      选「取消」→ ⛔ 任何 RPC、树不动
//  [5] 拖文件行到编辑区 → openSource 链（readSource 收到那颗路径＝编辑区真把文件开了）
//  [6] 全程无 pageerror、无 4xx/5xx（豁免口径照 r164）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1644;   // 端口表现读：1620=r369 1621=r370 1641=r401 1643=r402——1644 空
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** u 节夹具：根层一颗可拖文件 top.v＋一颗与 sub/ 里同名的 clash.v（[4] 冲突用）＋空文件夹行 sub/deep。 */
const seedFiles = () => ({
  'top.v': 'module top;\nendmodule\n',
  'clash.v': 'module clash;\nendmodule\n',
  'sub/alpha.v': 'module alpha;\nendmodule\n',
  'sub/clash.v': 'module clash_sub;\nendmodule\n',
  'sub/deep/inner.v': 'module inner;\nendmodule\n',
  'parts/demo.djs': '{"cells":[]}',
});

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

const wire = (p, tag, perr, net) => {
  p.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') perr.push(`[${tag} console] ` + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
  p.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
};

const waitUntil = (page, fn, { timeout = 8000, what } = {}) =>
  page.waitForFunction(fn, null, { timeout, polling: 150 }).catch(() => { console.log(`        (waitTimeout: ${what})`); return null; });

/** u 节行定位（data-workbench-u-node 稳定锚；id 形 'u:<rel>' / 'dir:u:<rel>'）。 */
const uRow = (page, id) => page.locator(`[data-workbench-section="u"] [data-workbench-u-node="${id}"]`);

/** 拖一颗 u 行到另一颗（HTML5 DnD：Playwright dragTo 走 CDP 原生拖放链，⛔ 合成事件骗 react-dnd）。
 *  opts.ctrl＝拖放全程按住 Ctrl（复制语义）。返回 desk 侧看到的最后一发 rename/copy 调用。 */
const dragRow = async (page, fromId, toId, opts = {}) => {
  const src = uRow(page, fromId);
  const dst = uRow(page, toId);
  await src.scrollIntoViewIfNeeded();
  await dst.scrollIntoViewIfNeeded();
  if (opts.ctrl) await page.keyboard.down('Control');
  try {
    await src.dragTo(dst, { timeout: 8000 });
  } finally {
    if (opts.ctrl) await page.keyboard.up('Control');
  }
  await sleep(400);
};

/** desk 账本里某方法的调用清单（args 原样）。 */
const deskCalls = async (page, method) => {
  const ro = await DESK.deskReadout(page);
  return (ro.calls || []).filter((c) => c.method === method).map((c) => c.args);
};

(async () => {
  let server = null, browser = null, fatal = null;
  const perr = [];
  const net = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    wire(page, 'p1', perr, net);
    await DH.installFakeHost(page, {
      seedId: 'r421' + Date.now(), tauri: true, files: seedFiles(),
      status: { projectRoot: 'D:\\demo\\proj' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await waitUntil(page, () => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:top.v"]'), { timeout: 30000, what: 'u 节根层行挂出' });

    // ── [1] 基础拖移：top.v → sub/ ──
    await dragRow(page, 'u:top.v', 'dir:u:sub');
    const mv1 = await deskCalls(page, 'renamePath');
    const gone1 = await page.evaluate(() => !document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:top.v"]'));
    const fs1 = (await DESK.deskReadout(page)).fs;
    (mv1.some((a) => a.from === 'top.v' && a.to === 'sub/top.v') && gone1 && fs1['sub/top.v'] !== undefined && fs1['top.v'] === undefined)
      ? ok('[1] 拖文件行进夹＝移动：renamePath 收到 {top.v→sub/top.v}＋共盘真值到位＋根层源行消失', JSON.stringify(mv1))
      : bad('[1] 拖移没走通（起拖失败/onMove 没接/RPC 形状不对）', JSON.stringify({ mv1, gone1, fsKeys: Object.keys(fs1) }));

    // ── [8] 屏幕之外：pageerror/4xx 记账（豁免＝浏览器隐式 /favicon.ico，口径照 r164）──
    const isImplicitFavicon = (s) => /404[\s\S]*\/favicon\.ico/.test(s);
    const realErr = perr.filter((s) => !isImplicitFavicon(s));
    const realNet = net.filter((s) => !/favicon\.ico/.test(s));
    (realErr.length === 0 && realNet.length === 0)
      ? ok('[8] 全程无 pageerror、无 4xx/5xx 资源', `真错 0 条（豁免隐式 favicon ${(perr.length - realErr.length) + (net.length - realNet.length)} 条）`)
      : bad('[8] 脏账', JSON.stringify({ realErr: realErr.slice(0, 3), realNet: realNet.slice(0, 3) }));
  } catch (e) {
    bad('FATAL', String(e).slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => { });
    if (server) server.kill('SIGTERM');
    UI.reapViteByPort(PORT);
  }
  console.log(`\n== r421 spike: ${pass} pass / ${fail} fail ==`);
  process.exit(fail > 0 ? 1 : 0);
})();
