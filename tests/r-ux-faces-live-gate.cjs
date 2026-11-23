// r-ux-faces-live-gate.cjs — 体验轨扫台三面的**真机起屏**点验闸（⚠ 真机活闸——**不进 run-all GATES**：
// 真开 tauri exe 窗＋真 WebView2＋CDP 真点，headless/CI 形 ⛔ 跑；在册闸 r-ux-sweep-gate 是假宿主脸，
// 本档给它补「屏幕上真点出来那一拍」——同一件事两栏读数，正是本仓反复翻车那一族的分账）。
//
// 逐项（CDP 真鼠标/真键盘・elementFromPoint 命中校・⛔ 页内赋值冒充交互）：
//  [L1] 起窗：debug exe＋独立 profile＋静态代理喂 dist → __TAURI__ 桥在＋.home 上屏
//  [L2] settings-kb 面：真 Ctrl+, 开壳 → 真点 [data-workbench-settings-cat="keybindings"] →
//       [data-workbench-keybindings] 在场・rows>0 → 三面判据（tests/_sweepOracle 唯一主人）真机读数 → 截图
//  [L3] ctxMenu 面：真右键统一树第一行 → [data-context-menu] 在场・button≥4 → 判据读数 → 截图
//  [L4] AI 坞往返：真点 [data-workbench-toggle-aux] 一次＝状态必须翻（开↔关）・再点翻回；
//       面板在场那一拍取判据读数＋截图（R558 假宿主探针教训：面板默认已开＝无条件点会把它关掉）
// 截图落 .tmpbuild/shots/live-*.png（D 盘）。收尾 taskkill 自己的 pid＋删自己的 profile，⛔ 留僵尸窗。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'uxfaces-proj');
const DIST = path.join(ROOT, 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-uxfaces-profile');
const SHOTS = path.join(ROOT, '.tmpbuild', 'shots');
const ORACLE = require(path.join(ROOT, 'tests/_sweepOracle.cjs'));
let profileDir = '';
const CDP = '9374';
const PROXY_PORT = 18149;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 240) : '')); }
};
async function waitFor(label, fn, timeout = 90000, stepMs = 1500) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top(input logic clk, input logic [7:0] d, output logic [7:0] q);\n  sub_a a1(clk, d, q);\nendmodule\n', 'utf8');
  fs.writeFileSync(path.join(PROJ, 'sub_a.v'), 'module sub_a(input logic clk, input logic [7:0] d, output logic [7:0] q);\n  always_ff @(posedge clk) q <= d;\nendmodule\n', 'utf8');
}

async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
        else if (m.method === 'Inspector.targetCrashed') console.log('  [debug] ⚠ 渲染进程崩溃');
      };
      const send = (method, params) => new Promise((res, rej) => {
        if (ws.readyState !== 1) { rej(new Error('CDP 已合（readyState=' + ws.readyState + '）')); return; }
        const id = ++seq;
        pending.set(id, { res, rej });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); }
      });
      ws.onclose = () => { for (const [, p] of pending) p.rej(new Error('CDP 断线')); pending.clear(); };
      ws.onerror = () => { for (const [, p] of pending) p.rej(new Error('CDP 错误')); pending.clear(); };
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 220));
        return r.result?.result?.value;
      };
      resolve({ send, evalExpr, close: () => { try { ws.close(); } catch { } } });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
const killExe = (proc) => { try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); return true; } catch { return false; } };
async function bootExe() {
  profileDir = `${PROFILE}-${Date.now()}`;
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  const page = await waitFor('CDP app.html 页', async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
    return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  }, 120000, 2000);
  const cdp = await connectWs(page);
  await cdp.send('Inspector.enable').catch(() => { });
  await cdp.send('Page.enable').catch(() => { });
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    return ok ? true : null;
  }, 60000, 1000);
  return { proc, ...cdp, getLog: () => exeLog };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm' };
function serveDist(req, res) {
  try {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '') p = '/app.html';
    const fp = path.join(DIST, p);
    if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e).slice(0, 120)); }
}
async function startProxy() {
  const proxy = http.createServer(serveDist);
  await new Promise((res, rej) => { proxy.once('error', rej); proxy.listen(PROXY_PORT, '127.0.0.1', res); });
  return proxy;
}

async function pressCombo(b, key, code, vk, modifiers) {
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
/** 中心点真点（先滚进视口・elementFromPoint 命中校＝点中的必须是自己那颗） */
async function clickSelector(b, selector, { button = 'left' } = {}) {
  const box = await b.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return { ok: false, why: 'selector 缺席' };
  const hitOwn = await b.evalExpr(`(() => { const h = document.elementFromPoint(${box.x}, ${box.y}); return h ? !!h.closest(${JSON.stringify(selector)}) : false; })()`);
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button, clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button, clickCount: 1 });
  return { ok: true, hitOwn };
}
async function shot(b, name) {
  try {
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(SHOTS, { recursive: true });
    const fp = path.join(SHOTS, 'live-' + name + '.png');
    fs.writeFileSync(fp, Buffer.from(r.result?.data ?? r.data ?? '', 'base64'));
    return fp;
  } catch { return ''; }
}
// 判据＝在册唯一主人（同一颗函数搬进真页执行・⛔ 本档另写一遍命中判定）
const oracleRun = (b) => b.evalExpr(`(${ORACLE.toString()})(${JSON.stringify(ORACLE.OPTS)})`);
const clean = (a) => a.invisible.length === 0 && a.covered.length === 0 && a.overflow.length === 0;
const fmt = (a) => 'inv=' + a.invisible.length + ' cov=' + a.covered.length + ' ovr=' + a.overflow.length + ' byDesign=' + a.byDesign + ' total=' + a.counts.total +
  (a.covered.length ? ' cov样=' + JSON.stringify(a.covered.slice(0, 4)).slice(0, 160) : '');

(async () => {
  let b = null, proc = null, proxy = null;
  try {
    if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build（⛔ 拿旧 exe 冒充新装配＝片154）');
    if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error('dist 缺席——先 pnpm build');
    for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
      if (d.startsWith('wv2-uxfaces-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
    }
    buildProject();
    proxy = await startProxy();
    const booted = await bootExe();
    proc = booted.proc; b = booted;
    log('起窗成功 pid=' + proc.pid);

    // [L1] 首页上屏
    await waitFor('.home 上屏', () => b.evalExpr(`!!document.querySelector('.home') ? true : null`), 60000, 1000);
    hard('L1 起窗：真 exe＋真 WebView2・__TAURI__ 桥在・.home 上屏', true);
    await shot(b, '01-home');

    // [L2] settings-kb 面
    await pressCombo(b, ',', 'Comma', 188, 2);
    await waitFor('设置壳开', () => b.evalExpr(`!!document.querySelector('.ide-settings-shell') ? true : null`), 20000, 800);
    const cat = await clickSelector(b, '[data-workbench-settings-cat="keybindings"]');
    await sleep(1600);
    const kb = await b.evalExpr(`(() => { const k = document.querySelector('[data-workbench-keybindings]'); return { present: !!k, rows: document.querySelectorAll('[data-workbench-keybindings] .ide-kb-row, [data-workbench-keybindings] tbody tr').length, hitOwn: ${cat.hitOwn === true} }; })()`);
    const accKb = kb.present ? await oracleRun(b) : null;
    await shot(b, '02-settings-kb');
    hard('L2a 真点分类钮后快捷键页真开（rows>0・命中校过）', kb.present && kb.rows > 0 && kb.hitOwn, JSON.stringify(kb));
    hard('L2b settings-kb 面真机三面读数全 0', !!accKb && clean(accKb), accKb ? fmt(accKb) : '无读数');
    log('L2 读数 :: ' + (accKb ? fmt(accKb) : 'n/a'));
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    await sleep(900);

    // [L3] ctxMenu 面（真右键树第一行）
    const rc = await b.evalExpr(`(() => { const r = document.querySelector('[data-workbench-section="u"] .ide-node'); if (!r) return null; r.scrollIntoView({ block: 'center' }); const bb = r.getBoundingClientRect(); return { x: bb.x + Math.min(60, bb.width / 2), y: bb.y + bb.height / 2 }; })()`);
    if (rc) {
      await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rc.x, y: rc.y, button: 'right', clickCount: 1 });
      await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rc.x, y: rc.y, button: 'right', clickCount: 1 });
    }
    await sleep(1200);
    const cm = await b.evalExpr(`(() => { const m = document.querySelector('[data-context-menu]'); return { present: !!m, buttons: m ? m.querySelectorAll('button').length : 0, id: m ? (m.getAttribute('data-menu-id') || '') : '' }; })()`);
    const accCm = cm.buttons >= 4 ? await oracleRun(b) : null;
    await shot(b, '03-ctxmenu');
    hard('L3a 真右键弹菜单在场（data-menu-id 现读・button≥4）', cm.present && cm.buttons >= 4, JSON.stringify(cm));
    hard('L3b ctxMenu 面真机三面读数全 0', !!accCm && clean(accCm), accCm ? fmt(accCm) : '无读数');
    log('L3 读数 :: ' + (accCm ? fmt(accCm) : 'n/a') + ' menuId=' + cm.id);
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    await sleep(800);

    // [L4] AI 坞往返（先现读在场否＝R558 假宿主探针那一犯的正面治法）
    const s0 = await b.evalExpr(`(() => { const btn = document.querySelector('[data-workbench-toggle-aux]'); return { present: !!document.querySelector('[data-workbench-ai]'), expanded: btn ? btn.getAttribute('aria-expanded') : '', iw: innerWidth }; })()`);
    const c1 = await clickSelector(b, '[data-workbench-toggle-aux]');
    await sleep(1800);
    const s1 = await b.evalExpr(`(() => { const btn = document.querySelector('[data-workbench-toggle-aux]'); return { present: !!document.querySelector('[data-workbench-ai]'), expanded: btn ? btn.getAttribute('aria-expanded') : '' }; })()`);
    hard('L4a AI 坞钮真点一次＝状态翻面（开↔关・命中校过）', s1.present !== s0.present && c1.hitOwn === true, 's0=' + JSON.stringify(s0) + ' s1=' + JSON.stringify(s1) + ' hit=' + JSON.stringify(c1));
    // 翻到「开」那一拍取判据读数（若 c1 把它关了→再点开）
    if (!s1.present) { await clickSelector(b, '[data-workbench-toggle-aux]'); await sleep(1800); }
    const sOn = await b.evalExpr(`(() => { const p = document.querySelector('[data-workbench-ai]'); const r = p && p.getBoundingClientRect(); return { present: !!p, w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0 }; })()`);
    const accAi = sOn.present ? await oracleRun(b) : null;
    await shot(b, '04-aipanel-open');
    hard('L4b AI 坞开态在场・判据读数全 0', !!accAi && clean(accAi), 'box=' + sOn.w + 'x' + sOn.h + ' ' + (accAi ? fmt(accAi) : '无读数'));
    log('L4 读数 :: iw=' + s0.iw + ' 开态box=' + sOn.w + 'x' + sOn.h + ' ' + (accAi ? fmt(accAi) : 'n/a'));
    // 收摊：翻回 s0 缺省态（⛔ 把改动留给下次起窗——layout 会进 localStorage・profile 随本跑删，仍归位）
    if (s1.present !== s0.present) { await clickSelector(b, '[data-workbench-toggle-aux]'); await sleep(1500); }
  } catch (e) {
    console.log('FATAL :: ' + String(e && e.stack || e).slice(0, 400));
    fail++;
  } finally {
    console.log('===== r-ux-faces-live: ' + pass + ' PASS / ' + fail + ' FAIL =====');
    if (b) { try { b.close(); } catch { } }
    if (proc) { log('收尾 taskkill pid=' + proc.pid + ' → ' + killExe(proc)); }
    if (proxy) { try { proxy.close(); } catch { } }
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
    if (fail) process.exitCode = 1;
  }
})();
