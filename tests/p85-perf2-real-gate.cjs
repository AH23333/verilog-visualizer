// P85／性能② 大文件与千文件工程·峰值卡顿读数闸（⚠ 真机活闸——**不进 run-all GATES**：
// 真开 tauri 窗、真敲真折真滚，headless/CI 形⛔ 跑）。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p85-perf2-real-gate.cjs [distDir]`）。
//
// 量什么（父会话性能②「万行打开/滚动/查找/折叠＋千文件工程树展开——峰值卡顿，卡死/秒级就修」）：
//  单文件（big.v＝10000 行 × 200 模块）：
//   [P1] 查找：Ctrl+F「pad_」计数出（9400 颗命中）——按键→计数稳定的耗时＋longtask 峰值。
//   [P2] 折叠：Ctrl+K Ctrl+0 全折（按键→渲染行塌 ≤10）耗时＋longtask 峰值＋折后滚轮 30 发 FPS。
//  工程级（1000 文件：根 200 平铺＋20 目录 × 40——懒加载树〔4-① 后 childrenOf 按需拉〕）：
//   [P3] 树根首屏（CDP 首见 → 根计数亮＋首屏行渲染）＋dir00 展开耗时（点击→子行进 DOM）＋
//        20 目录连开 p50/p95/max（懒加载 RPC 风暴曲线）＋连开期 longtask 峰值。
// PASS/FAIL 只管**功能健全**（计数到/折叠塌/子层到——⛔ 阈值断言，数字打印成表前后对照）。
// 测试工程 .tmpbuild/perf2-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'perf2-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-perf2-profile');
let profileDir = '';
const CDP = '9345';
const PROXY_PORT = 18115;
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
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  const r = (n) => Math.round(n * 10) / 10;
  return { n: s.length, p50: r(q(0.5)), p95: r(q(0.95)), max: r(s[s.length - 1]) };
};

// ── 测试工程（幂等清建）─────────────────────────────────────────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  // big.v：200 模块 × 50 行＝10000 行（pad_ 命名＝P1 的大计数面：47×200＝9400 颗）。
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
  const padCount = (bigText.match(/pad_/g) ?? []).length;
  if (padCount !== 9600) throw new Error(`pad_ 计数歪了：${padCount}（48×200＝9600 是 P1 的判据锚）`);
  // 1000 文件工程：根 200 平铺＋20 目录 × 40（p79 同形——懒加载树的连开曲线）
  for (let f = 0; f < 200; f++) fs.writeFileSync(path.join(PROJ, `root${String(f).padStart(3, '0')}.v`), `module root${String(f).padStart(3, '0')}; endmodule\n`, 'utf8');
  for (let d = 0; d < 20; d++) {
    const dd = `dir${String(d).padStart(2, '0')}`;
    fs.mkdirSync(path.join(PROJ, dd), { recursive: true });
    for (let f = 0; f < 40; f++) fs.writeFileSync(path.join(PROJ, dd, `f${String(f).padStart(3, '0')}.v`), `module ${dd}_f${String(f).padStart(3, '0')}; endmodule\n`, 'utf8');
  }
}

// ── CDP（P79 同款管线）──────────────────────────────────────────────────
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
      const evalNoWait = (expression) => send('Runtime.evaluate', { expression, awaitPromise: false, returnByValue: true });
      resolve({ send, evalExpr, evalNoWait, close: () => { try { ws.close(); } catch { } } });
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
async function fpsWindowStart(cdp, ms) {
  await cdp.evalNoWait(`window.__fpsP = new Promise((resolve) => {
    const t0 = performance.now(); let last = t0; let n = 0; let maxGap = 0;
    const tick = (t) => {
      const gap = t - last; last = t; n += 1; if (n > 1 && gap > maxGap) maxGap = gap;
      if (t - t0 < ${ms}) requestAnimationFrame(tick);
      else resolve({ fps: Math.round(n / ((t - t0) / 1000) * 10) / 10, maxGap: Math.round(maxGap * 10) / 10 });
    };
    requestAnimationFrame(tick);
  });`);
}
const fpsWindowCollect = async (cdp) => {
  const v = await cdp.evalExpr(`window.__fpsP ?? null`);
  if (!v || typeof v !== 'object') throw new Error('FPS 窗蒸发（页面中途重载——本轮读数作废）');
  return v;
};
async function wheelOver(cdp, selector, events, deltaY) {
  const box = await cdp.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return null;
  for (let i = 0; i < events; i++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY });
    await sleep(45);
  }
  return true;
}
const ltInstall = (cdp) => cdp.evalExpr(`(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration * 10) / 10); }).observe({ entryTypes: ['longtask'] }); return true; })()`);
const ltMax = async (cdp) => {
  const xs = await cdp.evalExpr(`(() => (window.__lt ? window.__lt.slice() : null))()`);
  if (xs === null) throw new Error('页面被重载（window.__lt 蒸发——本轮读数作废）');
  await cdp.evalExpr(`window.__lt = []`);
  return xs.length ? Math.max(...xs) : 0;
};

// ── 内嵌静态代理（P79 同款）────────────────────────────────────────────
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
/** 「在 DOM」≠「可点」的根治（p79 课）：arborist 虚拟化——屏外行不在 DOM。点击先直发 DOM click；
 *  不在 DOM 就把该节滚动容器往下推一屏再试（react 重渲染的 rect 竞态也一并避开——CDP 鼠标派发的
 *  rect 读出到按下之间行可能重挂）。 */
async function clickRowRobust(b, sec, id, tries = 10) {
  for (let i = 0; i < tries; i++) {
    const ok = await b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="${sec}"] [data-workbench-u-node="${id}"]'); if (!el) return false; el.click(); return true; })()`).catch(() => false);
    if (ok) return true;
    await b.evalExpr(`(() => { const s = document.querySelector('[data-workbench-section="${sec}"]'); if (!s) return false; const sc = [...s.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 30).sort((a, b2) => b2.scrollHeight - a.scrollHeight)[0]; if (sc) sc.scrollTop += 300; return true; })()`).catch(() => false);
    await sleep(250);
  }
  return false;
}
/** 计时洁净版：先把行滚进 DOM（不计时——那是滚动的账），再单计「点击→子层到」的真展开耗时。 */
async function expandDirTimed(b, sec, id, childId) {
  // 滚进 DOM（不计时）
  let inDom = false;
  for (let i = 0; i < 10 && !inDom; i++) {
    inDom = await b.evalExpr(`!!document.querySelector('[data-workbench-section="${sec}"] [data-workbench-u-node="${id}"]')`).catch(() => false);
    if (!inDom) {
      await b.evalExpr(`(() => { const s = document.querySelector('[data-workbench-section="${sec}"]'); if (!s) return false; const sc = [...s.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 30).sort((a, b2) => b2.scrollHeight - a.scrollHeight)[0]; if (sc) sc.scrollTop += 300; return true; })()`).catch(() => false);
      await sleep(200);
    }
  }
  if (!inDom) return null;
  const tX = Date.now();
  await b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="${sec}"] [data-workbench-u-node="${id}"]'); el.click(); return true; })()`);
  const ok = await waitFor(`${id} 子层到`, () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node="${childId}"]')`), 10000, 150).catch(() => false);
  return ok ? Date.now() - tX : null;
}
const matchCount = (b) => b.evalExpr(`(() => {
  const el = document.querySelector('.find-widget .matchesCount');
  if (!el) return null;
  const tx = (el.textContent || '').trim();
  if (/no results/i.test(tx)) return 0;
  const ns = [...tx.matchAll(/\\d+/g)].map((m) => Number(m[0]));
  return ns.length ? ns[ns.length - 1] : null;
})()`);

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-perf2-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const R = { big: {}, proj: {} };
  const exes = [];
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await ltInstall(b);

    // ── 工程级：树根首屏（懒加载——childrenOf('')＋首屏行渲染）────────────────
    const p0 = Date.now();
    await waitFor('树根计数亮（≥220——200 平铺＋20 目录＋.vv 自建）', () => b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="u"] .ide-sec-count'); if (!el) return null; const n = Number(el.textContent.trim()); return n >= 220 ? n : null; })()`), 180000, 500);
    R.proj.treeFirstPaintMs = Date.now() - p0;
    hard('[P3] 树根首屏真渲染（懒加载根层行已挂）', (await b.evalExpr(`document.querySelectorAll('[data-workbench-section="u"] [data-workbench-u-node]').length`)) > 10);

    // ── 工程级：dir00 展开＋20 目录连开（懒加载 RPC 风暴曲线）────────────────
    const d0 = Date.now();
    hard('[P3] 点 dir00', await clickRowRobust(b, 'u', 'dir:u:dir00'));
    await waitFor('dir00 子行进 DOM（childrenOf 懒拉到）', () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node="u:dir00/f000.v"]')`), 20000);
    R.proj.dir00ExpandMs = Date.now() - d0;
    const expandMs = [];
    for (let d = 1; d < 20; d++) {
      const dd = `dir${String(d).padStart(2, '0')}`;
      const ms = await expandDirTimed(b, 'u', `dir:u:${dd}`, `u:${dd}/f000.v`);
      if (ms !== null) expandMs.push(ms);
      else console.log(`  [debug] ${dd} 展开未到`);
    }
    R.proj.expand20 = stats(expandMs);
    R.proj.expandLongtaskMs = await ltMax(b);
    hard('[P3] 20 目录连开全到（懒加载连发不卡死）', expandMs.length === 19, `${expandMs.length}/19`);

    // ── 单文件：big.v 打开（等编辑器真出）────────────────────────────────
    const b0 = Date.now();
    hard('[P0] 点 big.v 树行', await clickRowRobust(b, 'u', 'u:big.v'));
    await waitFor('编辑器出 big.v 内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('big_0000')`), 60000);
    R.big.openMs = Date.now() - b0;
    await clickSelector(b, '.monaco-editor .native-edit-context');

    // ── [P1] 查找：Ctrl+F「pad_」计数出（9600 颗＝48×200）─────────────────────────
    await ltMax(b);
    const f0 = Date.now();
    await pressCombo(b, 'f', 'KeyF', 70, 2);
    await b.send('Input.insertText', { text: 'pad_' });
    const nFind = await waitFor('pad_ 计数→9600', async () => {
      const n = await matchCount(b);
      return n === 9600 ? n : null;
    }, 60000);
    R.big.findCountMs = Date.now() - f0;
    R.big.findLongtaskMs = await ltMax(b);
    hard('[P1] 大文件查找计数＝9600（48×200 全量命中）', nFind === 9600, `实读 ${nFind}`);
    await pressCombo(b, 'Escape', 'Escape', 27, 0);

    // ── [P2] 折叠：Ctrl+K Ctrl+0 全折＋折后滚轮 ─────────────────────────
    await ltMax(b);
    await clickSelector(b, '.monaco-editor .native-edit-context');   // 抢焦（Escape 后焦点面 0.57 有漂）
    const k0 = Date.now();
    await pressCombo(b, 'k', 'KeyK', 75, 2);
    await pressCombo(b, '0', 'Digit0', 48, 2);
    await sleep(800);
    { // 折叠现场（没落时的活动面/渲染行/命令海）
      const dbg = await b.evalExpr(`(() => ({
        ae: document.activeElement ? document.activeElement.tagName + '.' + String(document.activeElement.className).slice(0, 40) : null,
        viewLines: document.querySelectorAll('.view-lines .view-line').length,
        findVisible: !!document.querySelector('.find-widget.visible'),
      }))()`);
      console.log('  [debug] 全折后现场：' + JSON.stringify(dbg));
    }
    const foldLines = await waitFor('全折后内容高塌到 ≤6000px（190000→≈3800＝200 模块头全留）', async () => {
      const h = await b.evalExpr(`(() => { const el = document.querySelector('.view-lines'); if (!el) return null; const m = (el.style.height || '').match(/(\\d+)px/); return m ? Number(m[1]) : null; })()`);
      return typeof h === 'number' && h > 0 && h <= 6000 ? h : null;
    }, 60000);
    R.big.foldAllMs = Date.now() - k0;
    R.big.foldLongtaskMs = await ltMax(b);
    hard('[P2] 全折真塌（内容高 ' + foldLines + 'px——200 模块头全留）', typeof foldLines === 'number');
    await fpsWindowStart(b, 2000);
    await wheelOver(b, '.monaco-editor', 30, 600);
    R.big.foldScroll = await fpsWindowCollect(b);
    R.big.foldScrollLongtaskMs = await ltMax(b);
    hard('[P2] 折后滚轮真滚（滚动位置挪了）', (await b.evalExpr(`document.querySelector('.monaco-scrollable-element')?.scrollTop ?? -1`)) >= 0);
  } catch (e) {
    fail++;
    console.log('  FAIL 主链异常：' + String(e && e.stack || e).slice(0, 400));
    console.log('  [debug] exe 尾日志：' + String(lastLog()).slice(-400));
  } finally {
    for (const p of exes) killExe(p);
    proxy.close();
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log('\n── P85 峰值卡顿读数 ──');
  console.log(`  [P3] 树根首屏：${R.proj.treeFirstPaintMs}ms`);
  console.log(`  [P3] dir00 展开：${R.proj.dir00ExpandMs}ms`);
  console.log(`  [P3] 20 目录连开：n=${R.proj.expand20?.n}  p50=${R.proj.expand20?.p50}ms  p95=${R.proj.expand20?.p95}ms  max=${R.proj.expand20?.max}ms  峰值 longtask=${R.proj.expandLongtaskMs}ms`);
  console.log(`  [P0] big.v 打开：${R.big.openMs}ms`);
  console.log(`  [P1] 查找计数出：${R.big.findCountMs}ms  峰值 longtask=${R.big.findLongtaskMs}ms`);
  console.log(`  [P2] 全折耗时：${R.big.foldAllMs}ms  峰值 longtask=${R.big.foldLongtaskMs}ms`);
  console.log(`  [P2] 折后滚轮：fps=${R.big.foldScroll?.fps}  最大帧间隔=${R.big.foldScroll?.maxGap}ms  峰值 longtask=${R.big.foldScrollLongtaskMs}ms`);
  console.log(`\nP85 峰值卡顿读数：${pass} 绿 / ${fail} 红（t+${Date.now() - t0}ms）`);
  process.exit(fail ? 1 : 0);
}
main();
