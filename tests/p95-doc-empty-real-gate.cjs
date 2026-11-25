// P95／文档空画布首用引导·真机逐项真点闸（⚠ 不进 run-all GATES：自含真 exe＋真 WebView2＋CDP）
// 跑法：node tests/p95-doc-empty-real-gate.cjs [distDir]
// 真点链：欢迎页新建空文档 → 首用引导可见 → 「知道了」真点只收引导 → 命令面板再建空文档 →
// 引导重新出现 → 部件库真点 And → 器件 +1 且引导自动隐。屏幕文本按真实交互说“点击放置”，不谎称拖拽。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'doc-empty-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const SHOTS = path.join(ROOT, '.tmpbuild', 'shots');
const CDP = '9374';
const PROXY_PORT = 18149;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, profileDir = '', proc = null;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + JSON.stringify(why).slice(0, 500) : '')); }
};
async function waitFor(label, fn, timeout = 30000, step = 200) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) {
    try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; }
    await sleep(step);
  }
  throw new Error(label + ' 超时' + (last ? '：' + last : ''));
}
function project() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm' };
function serveDist(req, res) {
  const u = new URL(req.url); let p = decodeURIComponent(u.pathname); if (p === '/') p = '/app.html';
  const fp = path.join(DIST, p);
  if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('404'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(fp)] ?? 'application/octet-stream' }); fs.createReadStream(fp).pipe(res);
}
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); } };
      const send = (method, params) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
        return r.result?.result?.value;
      };
      resolve({ send, evalExpr, close: () => ws.close() });
    };
    ws.onerror = () => reject(new Error('CDP 连接失败'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
async function boot() {
  profileDir = path.join(ROOT, '.tmpbuild', 'wv2-doc-empty-profile-' + Date.now());
  proc = spawn(EXE, [], { cwd: PROJ, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = ''; proc.stdout.on('data', (d) => { log = (log + d).slice(-3000); }); proc.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
  const page = await waitFor('app 页', async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')), 90000, 2000);
  const b = await connectWs(page); b.getLog = () => log;
  await waitFor('Tauri 桥', () => b.evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 60000, 1000);
  await waitFor('欢迎页新建文档钮', () => b.evalExpr('!!document.querySelector("[data-home-new-doc]")'), 90000, 500);
  return b;
}
async function key(b, key, code, vk, modifiers = 0) {
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
const readGuide = (b) => b.evalExpr(`(() => {
  const panel = document.querySelector('.dv-active-group [data-workbench-panel-doc]');
  const guides = [...(panel?.querySelectorAll('[data-sb-doc-empty-guide]') || [])];
  const guide = guides[0]; const r = guide?.getBoundingClientRect(); const s = guide ? getComputedStyle(guide) : null;
  const buttons = [...(guide?.querySelectorAll('[data-sb-doc-empty-guide-dismiss]') || [])];
  const p = window.__sandboxPaper;
  return { panel: !!panel, title: document.querySelector('.dv-active-group .dv-tab')?.textContent?.trim() || '', count: guides.length, text: guide?.textContent || '', visible: !!r && r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden',
    buttons: buttons.length, cells: p ? p.model.getCells().length : -1, types: p ? p.model.getElements().map((c) => String(c.get('type'))) : [] };
})()`);
async function shot(b, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const r = await b.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data ?? r.result?.data, 'base64'));
}
async function newDocFromPalette(b) {
  await key(b, 'p', 'KeyP', 80, 10);
  await waitFor('命令面板', () => b.evalExpr('!!document.querySelector("[data-workbench-palette=\\"commands\\"]")'));
  hard('命令面板输入框真点得到', await clickSelector(b, '[data-workbench-palette="commands"] input'));
  await b.send('Input.insertText', { text: '新建电路文档' });
  await waitFor('新建文档命令真列出', () => b.evalExpr('!!document.querySelector("[data-workbench-palette-item=\\"doc.new\\"]")'));
  if (!await clickSelector(b, '[data-workbench-palette-item="doc.new"]')) throw new Error('新建文档命令项真点失败');
}
(async () => {
  if (!fs.existsSync(EXE) || !fs.existsSync(path.join(DIST, 'app.html'))) throw new Error('debug exe 或 dist 缺席');
  project();
  const proxy = http.createServer(serveDist);
  await new Promise((res) => proxy.listen(PROXY_PORT, '127.0.0.1', res));
  let b;
  try {
    b = await boot();
    hard('欢迎页新建电路文档真点得到', await clickSelector(b, '[data-home-new-doc]'));
    const first = await waitFor('首份空文档挂载', async () => { const x = await readGuide(b); return x.panel && x.cells === 0 ? x : null; });
    hard('新建文档真开出零颗器件画布', first.panel && first.cells === 0, first);
    const firstGuide = await waitFor('首份空文档首用引导可见', async () => { const x = await readGuide(b); return x.count === 1 && x.visible && x.buttons === 1 ? x : null; });
    hard('空文档显示唯一可见首用引导', firstGuide.count === 1 && firstGuide.visible && firstGuide.buttons === 1 && /点击/.test(firstGuide.text) && /输入/.test(firstGuide.text) && /输出/.test(firstGuide.text), firstGuide);
    await shot(b, 'p95-doc-empty-before.png');
    const dismissedClick = await clickSelector(b, '.dv-active-group [data-sb-doc-empty-guide-dismiss]');
    await sleep(250);
    const dismissed = await readGuide(b);
    hard('知道了真点只收引导且空画布保持', first.count === 1 && dismissedClick && dismissed.count === 0 && dismissed.cells === 0, { clicked: dismissedClick, after: dismissed });
    await shot(b, 'p95-doc-empty-dismissed.png');

    await newDocFromPalette(b);
    const second = await waitFor('第二份空文档引导重现场', async () => { const x = await readGuide(b); return x.panel && x.cells === 0 && x.count === 1 && x.visible && x.buttons === 1 ? x : null; });
    hard('另一份空文档重新显示首用引导', second.count === 1 && second.visible && second.cells === 0, second);
    await waitFor('And 部件按钮可点', () => b.evalExpr(`(() => {
      const panel = document.querySelector('.dv-active-group [data-workbench-panel-doc]');
      const el = panel?.querySelector('[data-gate="And"]'); if (!el) return false;
      const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.width > 0 && r.height > 0 && !!hit && (hit === el || el.contains(hit));
    })()`));
    hard('部件库 And 真点得到', await clickSelector(b, '.dv-active-group [data-gate="And"]'));
    const placed = await waitFor('And 落地且引导自动隐', async () => { const x = await readGuide(b); return x.cells >= 1 && x.count === 0 ? x : null; });
    hard('放首颗后引导自动隐且器件真多一颗', placed.cells === 1 && placed.types.includes('And') && placed.count === 0, placed);
    await shot(b, 'p95-doc-empty-after-place.png');
  } catch (e) {
    fail++; console.log('  FATAL ' + String(e.stack || e).slice(0, 700)); if (b) console.log(b.getLog());
  } finally {
    if (proc) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } }
    if (b) b.close();
    try { proxy.close(); } catch { }
    if (profileDir) {
      try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
      catch (e) { fail++; console.log('  FAIL 清理独立 WebView2 档案 :: ' + String(e).slice(0, 300)); }
    }
  }
  console.log(`\n══ P95 文档空态原生闸：PASS=${pass} FAIL=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
