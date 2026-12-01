// P110／#110 文档读盘失败·隔离原生逐项真点闸（⚠ 不进 run-all GATES：自含真 exe＋真 WebView2＋CDP）
// 跑法：node tests/p110-doc-read-failure-real-gate.cjs [distDir]
// 真线：资源管理器真点开档 → 真 Rust fs::read_to_string → vvh-message → DocApp → 真画布。
//  Witness：坏 UTF-8 初次开档显式失败；已开文档读失败保留画布；修回后真外部修改刷新；
//          合法空文档照常装载；openDoc RPC 读失败回 HANDLER_ERROR 且不假报 opened。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'doc-read-fail-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const SHOTS = path.join(ROOT, '.tmpbuild', 'shots');
const OK = path.join(PROJ, 'ok.djs');
const BAD = path.join(PROJ, 'bad.djs');
const EMPTY = path.join(PROJ, 'empty.djs');
const CDP = '9376';
const PROXY_PORT = 18150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, profileDir = '', proc = null;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + JSON.stringify(why).slice(0, 700) : '')); }
};
async function waitFor(label, fn, timeout = 30000, step = 200) {
  const end = Date.now() + timeout; let last, seen;
  while (Date.now() < end) {
    try { const v = await fn(); seen = v; if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; }
    await sleep(step);
  }
  throw new Error(label + ' 超时' + (seen !== undefined ? '：' + JSON.stringify(seen).slice(0, 1200) : last ? '：' + last : ''));
}
function project() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  fs.writeFileSync(OK, '{"cells":[]}');
  fs.writeFileSync(BAD, Buffer.from([0xff, 0xfe]));
  fs.writeFileSync(EMPTY, '{"cells":[]}');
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
  profileDir = path.join(ROOT, '.tmpbuild', 'wv2-doc-read-fail-profile-' + Date.now());
  proc = spawn(EXE, [], { cwd: PROJ, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = ''; proc.stdout.on('data', (d) => { log = (log + d).slice(-4000); }); proc.stderr.on('data', (d) => { log = (log + d).slice(-4000); });
  const page = await waitFor('app 页', async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')), 90000, 2000);
  const b = await connectWs(page); b.getLog = () => log;
  await waitFor('Tauri 桥', () => b.evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 60000, 1000);
  await waitFor('资源管理器坏 UTF-8 文件行', () => b.evalExpr('!!document.querySelector("[data-workbench-u-node=\\"u:bad.djs\\"]")'), 60000, 500);
  return b;
}
const readState = (b) => b.evalExpr(`(() => {
  const panel = document.querySelector('.dv-active-group [data-workbench-panel-doc]');
  const text = (sel) => panel?.querySelector(sel)?.textContent?.trim() || '';
  const p = window.__sandboxPaper;
  return { panel: !!panel, paper: !!p, cells: p ? p.model.getCells().length : -1,
    types: p ? p.model.getElements().map((c) => String(c.get('type'))) : [],
    tab: document.querySelector('.dv-active-group .dv-tab.dv-active-tab')?.textContent?.trim() || '',
    openErr: text('[data-doc-open-error]'), panelErr: text('[data-workbench-panel-doc-error]'),
    refused: text('[data-doc-refused]'), saveErr: text('[data-doc-save-error]') };
})()`);
async function shot(b, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const r = await b.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data ?? r.result?.data, 'base64'));
}
async function openTreeDoc(b, rel) {
  await waitFor(rel + ' 树行可点', () => b.evalExpr(`(() => {
    const el = document.querySelector(${JSON.stringify('[data-workbench-u-node="u:' + rel + '"]')});
    if (!el) return false; el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.width > 0 && r.height > 0 && !!hit && (hit === el || el.contains(hit));
  })()`));
  if (!await clickSelector(b, '[data-workbench-u-node="u:' + rel + '"]')) throw new Error(rel + ' 树行真点失败');
}
const sendReady = (b) => b.evalExpr(`window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'doc', op: 'ready' }) })`);
async function rpc(b, id, method, args) {
  return b.evalExpr(`(async () => {
    const t = window.__TAURI__;
    let settle;
    const answer = new Promise((resolve, reject) => { settle = { resolve, reject }; });
    const un = await t.event.listen('vvh-message', (e) => {
      const p = e.payload;
      if (p && p.vvh === 'res' && p.id === ${JSON.stringify(id)}) settle.resolve(p);
    });
    const timer = setTimeout(() => settle.reject(new Error('RPC 回执超时')), 15000);
    try { await t.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: ${JSON.stringify(method)}, args: ${JSON.stringify(args)} }) }); }
    catch (e) { clearTimeout(timer); await un(); throw e; }
    try { return await answer; } finally { clearTimeout(timer); await un(); }
  })()`);
}
(async () => {
  if (!fs.existsSync(EXE) || !fs.existsSync(path.join(DIST, 'app.html'))) throw new Error('debug exe 或 dist 缺席');
  try { await fetch(`http://127.0.0.1:${CDP}/json/version`); throw new Error('CDP 端口已被占用，⛔ 误接别人的 app'); } catch (e) {
    if (String(e.message).includes('CDP 端口已被占用')) throw e;
  }
  project();
  const proxy = http.createServer(serveDist);
  await new Promise((res, rej) => { proxy.once('error', rej); proxy.listen(PROXY_PORT, '127.0.0.1', res); });
  let b;
  try {
    b = await boot();
    await openTreeDoc(b, 'bad.djs');
    const first = await waitFor('坏 UTF-8 初次开档显式失败', async () => { const x = await readState(b); return x.panel && x.openErr && /UTF-8/i.test(x.openErr) ? x : null; });
    hard('坏 UTF-8 初次开档显式报错且不造空画布', !first.paper && /UTF-8/i.test(first.openErr) && /读不出|UTF-8/i.test(first.panelErr), first);
    await shot(b, 'p110-invalid-utf8-open.png');

    await openTreeDoc(b, 'ok.djs');
    const loaded = await waitFor('合法文档真开出空画布', async () => { const x = await readState(b); return x.paper && x.cells === 0 && x.tab === 'ok.djs' ? x : null; });
    hard('合法文档可从资源管理器真点装载', loaded.paper && loaded.cells === 0 && !loaded.openErr, loaded);
    await waitFor('And 部件按钮可点', () => b.evalExpr(`(() => {
      const panel = document.querySelector('.dv-active-group [data-workbench-panel-doc]');
      const el = panel?.querySelector('[data-gate="And"]'); if (!el) return false;
      const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.width > 0 && r.height > 0 && !!hit && (hit === el || el.contains(hit));
    })()`));
    hard('部件库 And 真点得到', await clickSelector(b, '.dv-active-group [data-gate="And"]'));
    const placed = await waitFor('And 落地并真落盘', async () => { const x = await readState(b); return x.cells === 1 && x.types.includes('And') && fs.readFileSync(OK, 'utf8').includes('And') ? x : null; });
    hard('真画布先有一颗 And 供读失败保留对照', placed.cells === 1 && placed.types.includes('And'), placed);
    const savedJson = fs.readFileSync(OK, 'utf8');

    fs.writeFileSync(OK, Buffer.from([0xff, 0xfe]));
    await sendReady(b);
    const failedRefresh = await waitFor('已开文档读失败保留原画布', async () => { const x = await readState(b); return x.refused && /UTF-8/i.test(x.refused) ? x : null; });
    hard('已开文档读失败只出黄条且原画布不动', failedRefresh.cells === 1 && failedRefresh.types.includes('And') && failedRefresh.tab === 'ok.djs' && !failedRefresh.saveErr && !failedRefresh.openErr, failedRefresh);
    hard('读失败没有把坏文件伪造成空正文写回', fs.readFileSync(OK).equals(Buffer.from([0xff, 0xfe])));
    await shot(b, 'p110-loaded-read-failure.png');

    const repaired = savedJson.replace(/"type"\s*:\s*"And"/g, '"type":"Or"');
    if (repaired === savedJson || !repaired.includes('Or')) throw new Error('外部修改夹具没有真把 And 换成 Or');
    fs.writeFileSync(OK, repaired);
    await sendReady(b);
    const refreshed = await waitFor('文件修回后真外部修改刷新且旧黄条清除', async () => { const x = await readState(b); return x.paper && x.cells === 1 && x.types.includes('Or') && !x.refused ? x : null; });
    hard('真实外部修改仍能刷新画布，恢复后旧失败提示清除', refreshed.cells === 1 && refreshed.types.includes('Or') && refreshed.tab === 'ok.djs' && !refreshed.refused, refreshed);
    await shot(b, 'p110-external-edit-recovered.png');

    await openTreeDoc(b, 'empty.djs');
    const empty = await waitFor('合法空文档真装载', async () => { const x = await readState(b); return x.paper && x.cells === 0 && x.tab === 'empty.djs' ? x : null; });
    hard('合法空文档仍走正常 init 并开出零颗器件画布', empty.paper && empty.cells === 0 && !empty.openErr, empty);
    await shot(b, 'p110-legal-empty.png');

    const reply = await rpc(b, 'p110-open-bad', 'openDoc', { path: 'bad.djs' });
    hard('openDoc 真 IPC 读失败回 HANDLER_ERROR 且不假报 opened', reply && reply.ok === false && /HANDLER_ERROR/.test(String(reply.error || '')) && /UTF-8/i.test(String(reply.error || '')) && !(reply.data && reply.data.opened), reply);
    const afterRpc = await waitFor('RPC 开档失败后旧文档状态保留', async () => { const x = await readState(b); return x.paper && x.tab === 'empty.djs' && x.cells === 0 && x.refused ? x : null; });
    hard('RPC 开档失败保留当前合法空文档与画布', afterRpc.tab === 'empty.djs' && afterRpc.cells === 0 && !afterRpc.saveErr, afterRpc);
  } catch (e) {
    fail++; console.log('  FATAL ' + String(e.stack || e).slice(0, 900));
    if (b) {
      try { console.log('  STATE ' + JSON.stringify(await readState(b)).slice(0, 1600)); await shot(b, 'p110-fatal.png'); } catch { }
      console.log(b.getLog());
    }
  } finally {
    if (proc) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } }
    if (b) b.close();
    try { proxy.close(); } catch { }
    if (profileDir) {
      try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
      catch (e) { fail++; console.log('  FAIL 清理独立 WebView2 档案 :: ' + String(e).slice(0, 300)); }
    }
  }
  console.log(`\n══ P110 文档读失败原生闸：PASS=${pass} FAIL=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
