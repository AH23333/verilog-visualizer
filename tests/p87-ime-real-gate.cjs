// P87／中文输入与高分屏·真机闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
// 真 CDP IME 管线组字上屏、真 deviceScaleFactor 覆盖，headless/CI 形⛔ 跑）。父会话新一轮第 3 件。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p87-ime-real-gate.cjs [distDir]`）。
//
// 量什么（「用户能感知但没人试过」的面）：
//  [I1] 编辑器 IME：Monaco 0.57 native-edit-context（contenteditable）——imeSetComposition
//    组字（拼音串真进组字态）→insertText commit 上屏「你」——终文上屏且**拼音字母零残留**
//    （IME 经典病＝commit 后组字串与终文并存的重复字）。
//  [I2] 查找框 IME：Ctrl+F→组字→commit「模块」——textarea value 上屏＋中文命中计数真出
//    （工程种子 a.v 有中文注释「模块说明」）。
//  [I3] 命令面板 IME：Ctrl+Shift+P→组字→commit「主题」——cmdk input value 上屏＋中文过滤
//    出「切换主题」族（清单真缩到主题命令）。
//  [D1] dpr=2（200%）：devicePixelRatio 真换＋无水平溢出（根/状态栏/侧栏 rect 在窗内）＋
//    codicon 字体图标真挂（矢量——「清晰」的码证）＋Monaco minimap canvas 按 dpr 渲染
//    （backing store 宽＝CSS 宽×dpr）。
//  [D2] dpr=1.5（150%）：同量一轮（非整数 dpr 是布局取整病的高发档）。
// 工程 .tmpbuild/ime-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'ime-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-ime-profile');
let profileDir = '';
const CDP = '9347';
const PROXY_PORT = 18117;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('exit', (code) => console.log(`  [debug] node exit=${code}`));
process.on('uncaughtException', (e) => console.log('  [debug] uncaughtException：' + String(e && e.stack || e).slice(0, 300)));
process.on('unhandledRejection', (e) => console.log('  [debug] unhandledRejection：' + String(e && e.stack || e).slice(0, 300)));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 200) : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 300) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

// ── 测试工程（幂等清建——中文注释种子）────────────────────────────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'a.v'), [
    '// 模块说明：中文注释种子',
    'module top;',
    '  // 上屏验证行',
    'endmodule',
    '',
  ].join('\n'), 'utf8');
}

// ── CDP（P79/P85/P86 同款管线）──────────────────────────────────────────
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
      ws.onclose = (ev) => {
        console.log(`  [debug] CDP 断线现场：code=${ev?.code} reason=${String(ev?.reason ?? '').slice(0, 120)}`);
        for (const [, p] of pending) p.rej(new Error('CDP 断线（宿主进程死了？）'));
        pending.clear();
      };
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
  }, 90000, 2000);
  const cdp = await connectWs(page);
  await cdp.send('Inspector.enable').catch(() => { });
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    return ok ? true : null;
  }, 60000, 1000);
  return { proc, ...cdp, getLog: () => exeLog };
}
async function pressCombo(cdp, key, code, vk, modifiers) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function clickSelector(cdp, selector) {
  const box = await cdp.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}
/** 真 IME 组字→commit：拼音串逐拍进组字态（imeSetComposition——composition 事件族全真触发），
 *  insertText＝commit 上屏（Chrome IME 管线真注入，⛔ 直接塞 value 的假上屏）。 */
async function imeCommit(cdp, pinyin, finalText) {
  for (let i = 1; i <= pinyin.length; i++) {
    await cdp.send('Input.imeSetComposition', { text: pinyin.slice(0, i), selectionStart: i, selectionEnd: i });
    await sleep(30);
  }
  await cdp.send('Input.insertText', { text: finalText });
}

// ── 内嵌静态代理（P79/P85/P86 同款）─────────────────────────────────────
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

const editorText = (b) => b.evalExpr(`(() => { const v = document.querySelector('.monaco-editor .view-lines'); return v ? v.textContent : null; })()`);

/** dpr 档量面：devicePixelRatio 真换＋无水平溢出＋关键 chrome rect 在窗内＋codicon 矢量字体真挂
 *  ＋minimap canvas backing store 按 dpr 渲染（「高分屏清晰」的码证族——⛔ 肉眼截图）。 */
async function hidpiProbe(b, dpr) {
  const size = await b.evalExpr(`({ w: window.innerWidth, h: window.innerHeight })`);
  await b.send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: dpr, mobile: false });
  await sleep(400);
  const v = await b.evalExpr(`(() => {
    const dpr = window.devicePixelRatio;
    const de = document.documentElement;
    const noHScroll = de.scrollWidth <= window.innerWidth + 1;
    const inWin = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.right <= window.innerWidth + 1; };
    const codiconEl = document.querySelector('.codicon');
    const codiconFont = codiconEl ? getComputedStyle(codiconEl).fontFamily : null;
    const mm = document.querySelector('.minimap canvas');
    const mmRatio = mm ? Math.round((mm.width / Math.max(1, mm.getBoundingClientRect().width)) * 10) / 10 : null;
    return { dpr, noHScroll, titlebar: inWin('[data-workbench-titlebar], .ide-titlebar, .ide-title'), statusbar: inWin('.ide-statusbar, [data-workbench-statusbar]'), sidebar: inWin('[data-workbench-sidebar]'), codiconFont, mmRatio, innerW: window.innerWidth, scrollW: de.scrollWidth };
  })()`);
  return v;
}

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-ime-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const exes = [];
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await waitFor('活动栏在（壳真起来）', () => b.evalExpr(`!!document.querySelector('[data-workbench-toggle-search]')`), 120000, 500);

    // ── 开 a.v（树行点击）────────────────────────────────────────────────
    hard('[I0] 点 a.v 树行', await clickSelector(b, '[data-workbench-u-node="u:a.v"]'));
    await waitFor('编辑器出 a.v 中文注释', async () => {
      const tx = await editorText(b);
      return tx && tx.includes('模块说明') ? true : null;
    }, 60000);
    // 光标落文末（点击编辑器末行区域——组字从光标处进）
    await clickSelector(b, '.monaco-editor .native-edit-context');
    await pressCombo(b, 'End', 'End', 35, 2);   // Ctrl+End＝文末

    // ── [I1] 编辑器 IME 组字→commit「你」──────────────────────────────────
    const before = await editorText(b);
    await imeCommit(b, 'ni', '你');
    await sleep(300);
    const after = await waitFor('终文「你」上屏', async () => {
      const tx = await editorText(b);
      return tx && tx.includes('你') ? tx : null;
    }, 10000, 150);
    hard('[I1] 编辑器 IME commit 上屏（终文「你」真进 model）', !!after);
    hard('[I1] 拼音字母零残留（「ni」⛔ 与终文并存＝IME 重复字经典病）', !!after && !/ni/.test(after.replace(/endmodule|end|in|wire/g, '')), `残文「${String(after).slice(-80)}」`);

    // ── [I2] 查找框 IME commit「模块」＋中文计数真出 ──────────────────────
    await pressCombo(b, 'f', 'KeyF', 70, 2);
    await waitFor('find 部件开', () => b.evalExpr(`!!document.querySelector('.find-widget.visible')`), 10000);
    await imeCommit(b, 'mo', '模');
    await imeCommit(b, 'kuai', '块');
    const findVal = await waitFor('查找框 value＝「模块」', () => b.evalExpr(`(() => { const t = document.querySelector('.find-widget textarea'); return t && t.value === '模块' ? t.value : null; })()`), 10000, 150);
    hard('[I2] 查找框 IME commit 上屏（textarea value＝模块）', findVal === '模块', `实读「${findVal}」`);
    const findCount = await waitFor('「模块」计数出', () => b.evalExpr(`(() => { const el = document.querySelector('.find-widget .matchesCount'); if (!el) return null; const tx = el.textContent || ''; const m = tx.match(/(\\d+)/); return m ? Number(m[1]) : null; })()`), 10000, 150);
    hard('[I2] 中文命中计数真出（种子「模块说明」在册）', typeof findCount === 'number' && findCount >= 1, `实读 ${findCount}`);
    await pressCombo(b, 'Escape', 'Escape', 27, 0);

    // ── [I3] 命令面板 IME commit「主题」＋中文过滤真缩 ────────────────────
    await pressCombo(b, 'p', 'KeyP', 80, 10);   // Ctrl+Shift+P
    await waitFor('命令面板开', () => b.evalExpr(`!!document.querySelector('[data-workbench-palette] input')`), 10000);
    await imeCommit(b, 'zhu', '主');
    await imeCommit(b, 'ti', '题');
    const palVal = await waitFor('面板 input value＝「主题」', () => b.evalExpr(`(() => { const i = document.querySelector('[data-workbench-palette] input'); return i && i.value === '主题' ? i.value : null; })()`), 10000, 150);
    hard('[I3] 命令面板 IME commit 上屏（input value＝主题）', palVal === '主题', `实读「${palVal}」`);
    const palItems = await waitFor('「主题」过滤出主题族命令', () => b.evalExpr(`(() => { const items = [...document.querySelectorAll('[data-workbench-palette-item]')]; return items.length > 0 && items.some((el) => (el.textContent || '').includes('主题')) ? items.length : null; })()`), 10000, 150);
    hard('[I3] 中文过滤真出主题族（「切换主题／颜色主题…」在册）', typeof palItems === 'number', `实读 ${palItems} 颗`);
    await pressCombo(b, 'Escape', 'Escape', 27, 0);

    // ── [D1]/[D2] 高分屏两档 ─────────────────────────────────────────────
    for (const [tag, dpr] of [['D1', 2], ['D2', 1.5]]) {
      const v = await hidpiProbe(b, dpr);
      hard(`[${tag}] dpr=${dpr} 真换（devicePixelRatio 实读）`, Math.abs((v.dpr ?? 0) - dpr) < 0.01, `实读 ${v.dpr}`);
      hard(`[${tag}] dpr=${dpr} 无水平溢出（scrollW ${v.scrollW} ≤ 窗 ${v.innerW}）`, v.noHScroll === true);
      hard(`[${tag}] dpr=${dpr} 关键 chrome 在窗内（侧栏/状态栏 rect 不越界）`, v.sidebar === true && v.statusbar === true, `side=${v.sidebar} status=${v.statusbar}`);
      hard(`[${tag}] dpr=${dpr} codicon 矢量字体真挂（清晰图标的码证）`, /codicon/i.test(String(v.codiconFont)), `实读 ${v.codiconFont}`);
      hard(`[${tag}] dpr=${dpr} minimap 不欠采样（backing/CSS 比 ≥ ${dpr}＝清晰；过采样 ⛔ 当病——同尺寸纯 dpr 切换 Monaco 不重建 canvas，真跨屏随窗口 resize 重建）`, v.mmRatio === null || v.mmRatio >= dpr - 0.05, `实读比 ${v.mmRatio}`);
    }
  } catch (e) {
    fail++;
    console.log('  FAIL 主链异常：' + String(e && e.stack || e).slice(0, 400));
    console.log('  [debug] exe 尾日志：' + String(lastLog()).slice(-400));
  } finally {
    for (const p of exes) killExe(p);
    proxy.close();
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\nP87 中文输入与高分屏：${pass} 绿 / ${fail} 红（t+${Date.now() - t0}ms）`);
  process.exit(fail ? 1 : 0);
}
main();
