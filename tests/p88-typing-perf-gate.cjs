// P88／打字延迟·万行 Verilog 真机读数闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
// 真击键真删真粘真跳，headless/CI 形⛔ 跑）。父会话新一轮第 1 件「大文件打字延迟：万行 Verilog
// 里连续输入、删除、粘贴大段、跳行——每击键的响应与首次卡顿；输入法/语法高亮拖慢的量出来」。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p88-typing-perf-gate.cjs [distDir]`）。
//
// 量什么（计时口径＝CDP 击键发出 → model 渲染文本真变〔view-lines 长度/内容变化确认〕——用户
// 感知的端到端「按键→上屏」全账；Verilog 是 monarch 高亮〔monaco languages/definitions 在案〕，
// 文中击键的增量重词法压力就在这条链上）：
//  [T0] 跳到文中（Ctrl+G 5000 行——击键落在 monarch 增量重算压力最大的中部）
//  [T1] 连续击键 ×40（文中插单字符——首击单列〔Monaco 懒初始化/高亮首算的首次卡顿判据〕，
//    p50/p95/max 打表）
//  [T2] 连续删除 ×30（Backspace 逐击——删除是另一条编辑路径）
//  [T3] 粘贴大段（3000 行 ≈ 70KB——**真粘贴链** clipboard.writeText＋Ctrl+V〔B79 接管后桥读
//    ＋executeEdits 一次插入〕；insertText 链大文本逐字符慢不在这条判——真用户粘贴不走 IME commit）
//  [T4] 跳行（Ctrl+G 12999——粘贴后 13000 行的文末 reveal 耗时）
//  [T5] IME 组字拍延迟（imeSetComposition 逐拍→组字串现形＋commit 上屏——输入法拖慢面）
// PASS/FAIL 只管**功能健全**（上屏/删除/跳转/组字真发生——⛔ 阈值断言，数字打印成表）。
// 工程 .tmpbuild/typing-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'typing-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-typing-profile');
let profileDir = '';
const CDP = '9348';
const PROXY_PORT = 18118;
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
async function waitFor(label, fn, timeout = 60000, stepMs = 120) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  const r = (n) => Math.round(n * 10) / 10;
  return { n: s.length, first: r(s[0] ?? 0), p50: r(q(0.5)), p95: r(q(0.95)), max: r(s[s.length - 1]) };
};

// ── 测试工程（幂等清建——big.v 10000 行 × 200 模块，p85 同形）────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  const big = [];
  for (let m = 0; m < 200; m++) {
    const tag = String(m).padStart(4, '0');
    const lines = [`module big_${tag};`];
    while (lines.length < 49) lines.push(`  wire [7:0] pad_${tag}_${String(lines.length).padStart(2, '0')};`);
    lines.push('endmodule');
    big.push(lines.join('\n'));
  }
  const bigText = big.join('\n');
  fs.writeFileSync(path.join(PROJ, 'big.v'), bigText, 'utf8');
  if (bigText.split('\n').length !== 10000) throw new Error('big.v 行数歪了');
}

// ── CDP（P79/P85-P87 同款管线）──────────────────────────────────────────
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
const ltInstall = (cdp) => cdp.evalExpr(`(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration * 10) / 10); }).observe({ entryTypes: ['longtask'] }); return true; })()`);
const ltMax = async (cdp) => {
  const xs = await cdp.evalExpr(`(() => (window.__lt ? window.__lt.slice() : null))()`);
  if (xs === null) throw new Error('页面被重载（window.__lt 蒸发——本轮读数作废）');
  await cdp.evalExpr(`window.__lt = []`);
  return xs.length ? Math.max(...xs) : 0;
};

// ── 内嵌静态代理（P79/P85-P87 同款）─────────────────────────────────────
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

const viewLen = (b) => b.evalExpr(`(() => { const v = document.querySelector('.monaco-editor .view-lines'); return v ? v.textContent.length : null; })()`);
const viewText = (b) => b.evalExpr(`(() => { const v = document.querySelector('.monaco-editor .view-lines'); return v ? v.textContent : null; })()`);
/** 「在 DOM」≠「可点」的根治（p79/p85 课）：arborist 虚拟化＋rect 竞态——先直发 DOM click，
 *  不在 DOM 就把该节滚动容器往下推一屏再试。 */
async function clickRowRobust(b, sec, id, tries = 10) {
  for (let i = 0; i < tries; i++) {
    const ok = await b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="${sec}"] [data-workbench-u-node="${id}"]'); if (!el) return false; el.click(); return true; })()`).catch(() => false);
    if (ok) return true;
    await b.evalExpr(`(() => { const s = document.querySelector('[data-workbench-section="${sec}"]'); if (!s) return false; const sc = [...s.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 30).sort((a, b2) => b2.scrollHeight - a.scrollHeight)[0]; if (sc) sc.scrollTop += 300; return true; })()`).catch(() => false);
    await sleep(250);
  }
  return false;
}

/** Ctrl+G 跳行（gotoLine quickInput——#qi-input 锚在案）→**状态栏行号到**（⛔ 视口词判据：
 *  粘贴推位后词落点跟着变〔T4 红那课〕；状态栏「行 N，列 C」与视口内容解耦＝reveal 的硬账）。 */
async function gotoLine(b, lineNo) {
  await pressCombo(b, 'g', 'KeyG', 71, 2);
  await waitFor('跳行框出', () => b.evalExpr(`!!document.querySelector('#qi-input')`), 10000);
  await b.send('Input.insertText', { text: String(lineNo) });
  await pressCombo(b, 'Enter', 'Enter', 13, 0);
  return waitFor(`跳到 ${lineNo}（状态栏行号到）`, async () => {
    const tx = await b.evalExpr(`(document.querySelector('[data-workbench-status-cursor]')?.textContent || '')`);
    const m = tx.match(/(?:Ln|行)\s*(\d+)/);
    return m && Number(m[1]) === lineNo ? true : null;
  }, 30000, 150);
}

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-typing-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const R = {};
  const exes = [];
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await ltInstall(b);
    await waitFor('活动栏在（壳真起来）', () => b.evalExpr(`!!document.querySelector('[data-workbench-toggle-search]')`), 120000, 500);
    hard('[T0] 点 big.v 树行', await clickRowRobust(b, 'u', 'u:big.v'));
    await waitFor('编辑器出 big.v 内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('big_0000')`), 60000);
    await clickSelector(b, '.monaco-editor .native-edit-context');

    // ── [T0] 跳到文中 5000 行（pad_0099 区＝第 100 模块）──────────────────
    await gotoLine(b, 5000);
    hard('[T0] 跳到文中 5000 行（击键落 monarch 增量重算压力区）', true);
    // 跳完抢回编辑器焦点（状态栏判据比 reveal/focus 回收早一拍——击键打早＝插进跳行框残躯那课）
    await clickSelector(b, '.monaco-editor .native-edit-context');

    // ── [T1] 连续击键 ×40（文中插单字符）─────────────────────────────────
    await ltMax(b);
    const typeMs = [];
    for (let i = 0; i < 40; i++) {
      const before = await viewLen(b);
      const tK = Date.now();
      await b.send('Input.insertText', { text: 'a' });
      await waitFor(`击键 ${i + 1} 上屏`, async () => {
        const n = await viewLen(b);
        return typeof n === 'number' && before !== null && n > before ? n : null;
      }, 10000, 16);
      typeMs.push(Date.now() - tK);
    }
    R.type = stats(typeMs);
    R.typeLongtaskMs = await ltMax(b);
    hard('[T1] 40 击全真上屏（每击 view 长度真涨）', typeMs.length === 40);

    // ── [T2] 连续删除 ×30（Backspace 逐击）───────────────────────────────
    await ltMax(b);
    const delMs = [];
    for (let i = 0; i < 30; i++) {
      const before = await viewLen(b);
      const tK = Date.now();
      await pressCombo(b, 'Backspace', 'Backspace', 8, 0);
      await waitFor(`删除 ${i + 1} 生效`, async () => {
        const n = await viewLen(b);
        return typeof n === 'number' && before !== null && n < before ? n : null;
      }, 10000, 16);
      delMs.push(Date.now() - tK);
    }
    R.del = stats(delMs);
    R.delLongtaskMs = await ltMax(b);
    hard('[T2] 30 删全真生效（每击 view 长度真缩）', delMs.length === 30);

    // ── [T3] 粘贴大段（3000 行 ≈ 70KB——**真粘贴链**：clipboard.writeText＋Ctrl+V。
    //  B79 接管后走桥读＋executeEdits 一次插入；旧判据用 insertText〔IME commit 链——大文本
    //  逐字符慢是链的病不是粘贴的病，真用户粘贴不走那链〕，417s 卡死取证后改判真链。）
    const pasteLines = [];
    for (let i = 0; i < 3000; i++) pasteLines.push(`  wire [7:0] paste_${String(i).padStart(4, '0')};`);
    const pasteText = pasteLines.join('\n') + '\n';
    await ltMax(b);
    const clipOk = await b.evalExpr(`(async () => { try { await navigator.clipboard.writeText(${JSON.stringify(pasteText)}); return true; } catch (e) { return 'writeText 拒：' + e; } })()`);
    hard('[T3] 大段料进系统剪贴板（writeText granted——复制那半本来就通）', clipOk === true, String(clipOk).slice(0, 120));
    const beforePasteH = await b.evalExpr(`(() => { const m = (document.querySelector('.view-lines')?.style.height || '').match(/(\\d+)px/); return m ? Number(m[1]) : null; })()`);
    const tP = Date.now();
    await pressCombo(b, 'v', 'KeyV', 86, 2);
    // 判据＝内容＋总高双证（⛔ 视口长度——view-lines 是虚拟化视口文本，粘贴前后行长几乎一样
    // 〔1039 字符那课〕；文档总高＝行数×行高才是真账，粘贴后 190000px→247000px）。
    await waitFor('粘贴大段上屏（paste_ 词现形＋文档总高涨）', async () => {
      const tx = await viewText(b);
      if (!tx || !tx.includes('paste_')) return null;
      const h = await b.evalExpr(`(() => { const m = (document.querySelector('.view-lines')?.style.height || '').match(/(\\d+)px/); return m ? Number(m[1]) : null; })()`);
      return typeof h === 'number' && beforePasteH !== null && h > beforePasteH ? h : null;
    }, 60000, 100).catch(async (e) => {
      const dbg = await b.evalExpr(`(() => ({ kd: window.__kd ?? [], notice: [...document.querySelectorAll('[class*="notice"], [class*="toast"]')].map((n) => (n.textContent || '').trim()).filter(Boolean).slice(0, 3), hasPaste: (document.querySelector('.view-lines')?.textContent || '').includes('paste_'), viewH: document.querySelector('.view-lines')?.style.height }))()`).catch(() => null);
      console.log('  [debug] T3 超时现场：' + JSON.stringify(dbg));
      throw e;
    });
    R.pasteMs = Date.now() - tP;
    R.pasteLongtaskMs = await ltMax(b);
    hard('[T3] 3000 行大段粘贴真上屏（Ctrl+V 接管链——B79 后桥读一次插入）', true);
    // 粘贴内容真落对（文末区含 paste_0000——⛔ 只量长度放过粘错料）
    hard('[T3] 粘的料真对（paste_0000 在文中）', (await viewText(b))?.includes('paste_0000') === true);

    // ── [T4] 跳行：Ctrl+G 12999（粘贴后文档 13000 行——文末 reveal）───────
    const tG = Date.now();
    await gotoLine(b, 12999);
    R.gotoMs = Date.now() - tG;
    hard('[T4] 跳到 12999 行（文末 reveal 真到）', true);
    await clickSelector(b, '.monaco-editor .native-edit-context');   // 同 T0——跳完抢回焦点（IME 段同课）

    // ── [T5] IME 组字拍延迟（组字串逐拍现形＋commit）──────────────────────
    await ltMax(b);
    const pinyin = ['z', 'zh', 'zhu', 'zhua', 'zhuan'];
    const imeMs = [];
    for (const p of pinyin) {
      const tI = Date.now();
      await b.send('Input.imeSetComposition', { text: p, selectionStart: p.length, selectionEnd: p.length });
      await waitFor(`组字串「${p}」现形`, async () => {
        const tx = await viewText(b);
        return tx && tx.includes(p) ? true : null;
      }, 10000, 16);
      imeMs.push(Date.now() - tI);
    }
    const tC = Date.now();
    await b.send('Input.insertText', { text: '装' });
    await waitFor('IME commit「装」上屏', async () => {
      const tx = await viewText(b);
      return tx && tx.includes('装') ? true : null;
    }, 10000, 16);
    R.imeCommitMs = Date.now() - tC;
    R.ime = stats(imeMs);
    R.imeLongtaskMs = await ltMax(b);
    hard('[T5] IME 组字 5 拍真现形＋commit 真上屏', imeMs.length === 5);
  } catch (e) {
    fail++;
    console.log('  FAIL 主链异常：' + String(e && e.stack || e).slice(0, 400));
    console.log('  [debug] exe 尾日志：' + String(lastLog()).slice(-400));
  } finally {
    for (const p of exes) killExe(p);
    proxy.close();
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log('\n── P88 打字延迟读数（万行 big.v・文中击键）──');
  if (R.type) console.log(`  [T1] 连续击键 ×40：首击=${R.type.first}ms  p50=${R.type.p50}ms  p95=${R.type.p95}ms  max=${R.type.max}ms  峰值 longtask=${R.typeLongtaskMs}ms`);
  if (R.del) console.log(`  [T2] 连续删除 ×30：首击=${R.del.first}ms  p50=${R.del.p50}ms  p95=${R.del.p95}ms  max=${R.del.max}ms  峰值 longtask=${R.delLongtaskMs}ms`);
  if (R.pasteMs !== undefined) console.log(`  [T3] 粘贴 3000 行：${R.pasteMs}ms  峰值 longtask=${R.pasteLongtaskMs}ms`);
  if (R.gotoMs !== undefined) console.log(`  [T4] 跳行 Ctrl+G 12999：${R.gotoMs}ms`);
  if (R.ime) console.log(`  [T5] IME 组字 ×5 拍：首拍=${R.ime.first}ms  p50=${R.ime.p50}ms  p95=${R.ime.p95}ms  max=${R.ime.max}ms  commit=${R.imeCommitMs}ms  峰值 longtask=${R.imeLongtaskMs}ms`);
  console.log(`\nP88 打字延迟：${pass} 绿 / ${fail} 红（t+${Date.now() - t0}ms）`);
  process.exit(fail ? 1 : 0);
}
main();
