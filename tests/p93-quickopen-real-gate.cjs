// P93／文件快开·真机逐项真点闸（⚠ 真机活闸——**不进 run-all GATES**：自含起真 exe＋真 WebView2
//  ＋CDP 口＋幂等测试工程，headless/CI 形 ⛔ 跑）。
// 跑法：node tests/p93-quickopen-real-gate.cjs [distDir]
// 真点链：空白画布「转到文件」／Ctrl+P／uart 过滤／ArrowDown／Esc 重开／零命中／Enter 开文件／
// :行号／@符号／#工程符号／>命令。:行号只读状态栏自己的光标读数；Monaco 虚拟化行的 current-line DOM 不是判据。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'quickopen-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const SHOTS = path.join(ROOT, '.tmpbuild', 'shots');
const CDP = '9373';
const PROXY_PORT = 18148;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0, profileDir = '', proc = null;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + JSON.stringify(why).slice(0, 400) : '')); }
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
  fs.mkdirSync(path.join(PROJ, 'rtl'), { recursive: true });
  fs.mkdirSync(path.join(PROJ, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'settings_top.v'), 'module settings_top(input logic clk, input logic [7:0] d, output logic [7:0] q);\n' + Array.from({ length: 80 }, (_, i) => `  wire [7:0] pad_${i};`).join('\n') + '\n  always_ff @(posedge clk) q <= d;\nendmodule\n');
  fs.writeFileSync(path.join(PROJ, 'rtl/uart_tx.v'), 'module uart_tx(input logic tx, output logic busy);\n' + Array.from({ length: 80 }, (_, i) => `  wire pad_${i};`).join('\n') + '\nendmodule\n');
  fs.writeFileSync(path.join(PROJ, 'rtl/uart_rx.v'), 'module uart_rx(input logic rx, output logic valid);\nendmodule\n');
  fs.writeFileSync(path.join(PROJ, 'docs/guide.txt'), 'quick open fixture\n');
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
  profileDir = path.join(ROOT, '.tmpbuild', 'wv2-quickopen-profile-' + Date.now());
  proc = spawn(EXE, [], { cwd: PROJ, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = ''; proc.stdout.on('data', (d) => { log = (log + d).slice(-3000); }); proc.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
  const page = await waitFor('app 页', async () => (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')), 90000, 2000);
  const b = await connectWs(page); b.getLog = () => log;
  await waitFor('Tauri 桥', () => b.evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 60000, 1000);
  await waitFor('工作台', () => b.evalExpr('!!document.querySelector("[data-workbench-toggle-search]")'), 90000, 500);
  return b;
}
async function key(b, key, code, vk, modifiers = 0) {
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function openFiles(b) {
  await key(b, 'p', 'KeyP', 80, 2);
  await waitFor('快开', () => b.evalExpr('!!document.querySelector("[data-workbench-palette=\\"files\\"]")'));
}
async function typeQuery(b, q) {
  const clicked = await clickSelector(b, '[data-workbench-palette] input'); hard('快开输入框真点得到', clicked);
  await key(b, 'a', 'KeyA', 65, 2); await b.send('Input.insertText', { text: q }); await sleep(700);
}
const read = (b) => b.evalExpr(`(() => {
  const root = document.querySelector('[data-workbench-palette="files"]');
  const items = [...document.querySelectorAll('[data-workbench-palette-item]')];
  const selected = items.filter((x) => x.getAttribute('data-selected') === 'true');
  const empty = document.querySelector('[cmdk-empty]');
  return { open: !!root, query: root?.querySelector('input')?.value ?? null, rows: items.length,
    ids: items.map((x) => x.getAttribute('data-workbench-palette-item')), texts: items.map((x) => (x.textContent || '').replace(/\\s+/g, ' ').trim()),
    selected: selected.map((x) => x.getAttribute('data-workbench-palette-item')), emptyShown: !!empty && getComputedStyle(empty).display !== 'none' };
})()`);
async function shot(b, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const r = await b.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data ?? r.result?.data, 'base64'));
}
(async () => {
  if (!fs.existsSync(EXE) || !fs.existsSync(path.join(DIST, 'app.html'))) throw new Error('debug exe 或 dist 缺席');
  project();
  const proxy = http.createServer(serveDist);
  await new Promise((res) => proxy.listen(PROXY_PORT, '127.0.0.1', res));
  let b;
  try {
    b = await boot();
    hard('空白编译画布卡真点得到', await clickSelector(b, 'a.card[href="index.html"]'));
    await waitFor('空白画布格', () => b.evalExpr('!!document.querySelector("[data-workbench-panel-canvas]")'));
    const emptyAction = await b.evalExpr(`(() => {
      const root = document.querySelector('[data-workbench-panel-canvas]');
      const items = [...(root?.querySelectorAll('[data-testid="canvas-open-source"]') || [])];
      const el = items[0];
      if (!el) return { count: items.length, visible: false, disabled: true };
      const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      return { count: items.length, visible: r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden', disabled: !!el.disabled };
    })()`);
    hard('空画布唯一可见可用的转到文件钮', emptyAction.count === 1 && emptyAction.visible && !emptyAction.disabled, emptyAction);
    hard('空画布转到文件钮真点得到', await clickSelector(b, '[data-testid="canvas-open-source"]'));
    const canvasFiles = await waitFor('空态文件快开有文件行', async () => { const x = await read(b); return x.open && x.ids.some((id) => id.startsWith('file:')) ? x : null; });
    const inputFocused = await b.evalExpr(`document.activeElement === document.querySelector('[data-workbench-palette="files"] input')`);
    hard('空态动作真开文件快开且输入聚焦', canvasFiles.ids.filter((id) => id.startsWith('file:')).length >= 3 && inputFocused, canvasFiles);
    await shot(b, 'p93-canvas-empty-action.png');
    await key(b, 'Escape', 'Escape', 27); await sleep(300);
    const canvasAfter = await b.evalExpr(`(() => {
      const root = document.querySelector('[data-workbench-panel-canvas]');
      return { paletteOpen: !!document.querySelector('[data-workbench-palette="files"]'), svg: root?.querySelectorAll('svg').length || 0,
        cells: root?.querySelectorAll('.joint-cell').length || 0, action: !!root?.querySelector('[data-testid="canvas-open-source"]') };
    })()`);
    hard('Esc 只收快开且空画布与动作保持', !canvasAfter.paletteOpen && canvasAfter.svg === 1 && canvasAfter.cells === 0 && canvasAfter.action, canvasAfter);
    hard('空态动作二次真点可重开快开', await clickSelector(b, '[data-testid="canvas-open-source"]'));
    const canvasFilesAgain = await waitFor('重开文件快开有文件行', async () => { const x = await read(b); return x.open && x.ids.some((id) => id.startsWith('file:')) ? x : null; });
    hard('重开选中落在文件行而非命令', canvasFilesAgain.selected.length === 1 && canvasFilesAgain.selected[0].startsWith('file:'), canvasFilesAgain.selected);
    await key(b, 'Enter', 'Enter', 13);
    await waitFor('空态动作 Enter 开文件', () => b.evalExpr('[...document.querySelectorAll(".dv-tab")].some((x) => /settings_top\\.v/.test(x.textContent || ""))'));
    hard('空态动作 Enter 真开文件', await b.evalExpr('[...document.querySelectorAll(".dv-tab")].some((x) => /settings_top\\.v/.test(x.textContent || "")) && !document.querySelector("[data-workbench-palette=\\"files\\"]")'));
    hard('前置树文件真点开', await clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:settings_top.v"]'));
    await waitFor('源码内容', () => b.evalExpr('(document.querySelector(".view-lines")?.textContent || "").includes("settings_top")'));
    await openFiles(b); await waitFor('扫描有文件', async () => (await read(b)).rows > 0); const r0 = await read(b);
    hard('Ctrl+P 真开且有唯一选中', r0.open && r0.rows >= 3 && r0.selected.length === 1, r0); await shot(b, 'p93-quickopen-empty.png');
    await typeQuery(b, 'uart'); const r1 = await read(b);
    hard('键入 uart 真收窄到两份 rtl 文件', r1.rows === 2 && r1.ids.every((x) => /uart_(tx|rx)\.v/.test(x)), r1);
    hard('过滤后选中仍恰一颗且在新清单', r1.selected.length === 1 && r1.ids.includes(r1.selected[0]), r1); await shot(b, 'p93-quickopen-uart.png');
    await key(b, 'ArrowDown', 'ArrowDown', 40); await sleep(250); const r2 = await read(b);
    hard('ArrowDown 真换到另一颗', r2.selected.length === 1 && r2.selected[0] !== r1.selected[0], { before: r1.selected, after: r2.selected });
    await key(b, 'Escape', 'Escape', 27); await sleep(300); hard('Esc 真收快开', !(await read(b)).open);
    await openFiles(b); const r3 = await read(b); hard('重开查询清空且选择回首颗', r3.query === '' && r3.selected[0] === r3.ids[0], r3);
    await typeQuery(b, 'zzzz-no-such-file'); const r4 = await read(b); hard('零命中诚实空脸且零选中', r4.rows === 0 && r4.selected.length === 0 && r4.emptyShown, r4);
    await key(b, 'Enter', 'Enter', 13); await sleep(250); hard('空脸 Enter 不误关面板', (await read(b)).open); await shot(b, 'p93-quickopen-empty-result.png');
    await typeQuery(b, 'uart_tx'); await key(b, 'Enter', 'Enter', 13); await sleep(1600);
    hard('文件 Enter 真开 uart_tx.v', await b.evalExpr('[...document.querySelectorAll(".dv-tab")].some((x) => /uart_tx\\.v/.test(x.textContent || ""))'));
    await openFiles(b); await typeQuery(b, ':42'); const r5 = await read(b); hard(':42 合成当前文件跳行项', r5.rows === 1 && /^goto-line:42:1$/.test(r5.ids[0]), r5);
    await key(b, 'Enter', 'Enter', 13); await sleep(700);
    const jump = await b.evalExpr(`(() => {
      const cursor = document.querySelector('[data-workbench-status-cursor]')?.textContent || '';
      const notice = document.querySelector('[data-workbench-notice-center]')?.textContent || '';
      return { cursor, notice, open: !!document.querySelector('[data-workbench-palette="files"]') };
    })()`);
    hard(':42 Enter 真跳行', jump.cursor === '行 42，列 1' && !jump.notice.includes('没有可跳转的活动源码格') && !jump.open, jump);
    await shot(b, 'p93-quickopen-line.png');
    await openFiles(b); await typeQuery(b, '@uart_tx'); const r6 = await read(b); hard('@当前文件符号列出模块', r6.rows >= 1 && r6.ids.some((x) => /^goto-symbol:1:uart_tx$/.test(x)), r6);
    await key(b, 'Enter', 'Enter', 13); await sleep(500);
    const symbolDone = await b.evalExpr(`({ open: !!document.querySelector('[data-workbench-palette="files"]'), notice: document.querySelector('[data-workbench-notice-center]')?.textContent || '' })`);
    hard('@符号 Enter 真收面板且不报空动作', !symbolDone.open && !symbolDone.notice.includes('没有可跳转的活动源码格'), symbolDone);
    await openFiles(b); await typeQuery(b, '#settings_top'); const r7 = await waitFor('工程符号落地', async () => { const x = await read(b); return x.rows > 0 && !x.ids.includes('goto-wsymbol:loading') ? x : null; }, 30000);
    hard('#工程符号列出带出处真符号', r7.ids.some((x) => /^goto-wsymbol:settings_top\.v:1:settings_top$/.test(x)), r7);
    await shot(b, 'p93-quickopen-workspace-symbol.png'); await key(b, 'Escape', 'Escape', 27);
    await openFiles(b); await typeQuery(b, '>键盘快捷键'); const r8 = await read(b); hard('>命令手势收窄到快捷键命令', r8.rows >= 1 && /键盘快捷键/.test(r8.texts[0] || ''), r8);
    await key(b, 'Enter', 'Enter', 13); await sleep(900); hard('>命令 Enter 真开快捷键页', await b.evalExpr('!!document.querySelector("[data-workbench-keybindings], [data-workbench-settings-keybindings]")'));
    await shot(b, 'p93-quickopen-command.png');
  } catch (e) {
    fail++; console.log('  FATAL ' + String(e.stack || e).slice(0, 600)); if (b) console.log(b.getLog());
  } finally {
    if (proc) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } }
    if (b) b.close();
    try { proxy.close(); } catch { }
    if (profileDir) {
      try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); }
      catch (e) { fail++; console.log('  FAIL 清理独立 WebView2 档案 :: ' + String(e).slice(0, 300)); }
    }
  }
  console.log(`\n══ P93 原生快开闸：PASS=${pass} FAIL=${fail}`);
  process.exitCode = fail ? 1 : 0;
})();
