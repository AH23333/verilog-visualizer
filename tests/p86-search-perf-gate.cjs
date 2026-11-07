// P86／性能②补 千文件工程**搜索**·峰值卡顿读数闸（⚠ 真机活闸——**不进 run-all GATES**：
// 真开 tauri 窗、真开枪真渲染，headless/CI 形⛔ 跑）。父会话性能②点名「千文件工程的树展开
// 与搜索」——树展开 P85 已读，搜索是本轮补的那半。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p86-search-perf-gate.cjs [distDir]`）。
//
// 量什么（搜索链两段分账——宿主扫描回包／前端分组渲染，卡死或秒级卡顿就修）：
//  [S1] 大命中面：搜「endmodule」——1000 文件＋big.v 全命中，宿主 FILE_CAP=200 咬帽
//    · 开枪→summary 亮（宿主扫描 1000 文件＋回包）耗时＋longtask 峰值
//    · summary→200 组全进 DOM（SearchView rows.map 无虚拟化——React 单趟渲染账）耗时
//    · 截断话术诚实（「文件帽」那句真亮——⛔ 大工程静默只回 200 颗）
//    · 分组折叠/展开交互（点一颗文件头 fold——大清单下交互是否还灵）
//  [S2] 精确命中面：搜独特串「dir07_f013」（恰 1 命中）——开枪→summary 耗时（小面对照）。
// PASS/FAIL 只管**功能健全**（计数到/组数对/话术亮——⛔ 阈值断言，数字打印成表）。
// 测试工程 .tmpbuild/perf2-proj 幂等清建（p85 同形）；wv2 档案跑完收（磁盘纪律）。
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
const CDP = '9346';
const PROXY_PORT = 18116;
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

// ── 测试工程（p85 同形幂等清建——1000 文件＋big.v）───────────────────────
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
  for (let f = 0; f < 200; f++) fs.writeFileSync(path.join(PROJ, `root${String(f).padStart(3, '0')}.v`), `module root${String(f).padStart(3, '0')}; endmodule\n`, 'utf8');
  for (let d = 0; d < 20; d++) {
    const dd = `dir${String(d).padStart(2, '0')}`;
    fs.mkdirSync(path.join(PROJ, dd), { recursive: true });
    for (let f = 0; f < 40; f++) fs.writeFileSync(path.join(PROJ, dd, `f${String(f).padStart(3, '0')}.v`), `module ${dd}_f${String(f).padStart(3, '0')}; endmodule\n`, 'utf8');
  }
  const files = fs.readdirSync(PROJ, { withFileTypes: true }).filter((e) => e.isFile()).length
    + fs.readdirSync(path.join(PROJ, 'dir00')).filter((x) => x.endsWith('.v')).length;
  if (files !== 241) throw new Error(`工程形状歪了：根 201＋dir00 40＝${files}`);
}

// ── CDP（P79/P85 同款管线）──────────────────────────────────────────────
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

// ── 内嵌静态代理（P79/P85 同款）─────────────────────────────────────────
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

/** 搜索链两段分账：填词回车开枪→summary 亮＝宿主账；summary→组数齐＝渲染账（无虚拟化单趟）。 */
async function searchTimed(b, query, expectGroups) {
  await b.evalExpr(`(() => { const i = document.querySelector('[data-workbench-search-input]'); i.focus(); return true; })()`);
  // 清空再填（上一枪的 residue ⛔ 污染计时与计数）
  await b.evalExpr(`(() => { const i = document.querySelector('[data-workbench-search-input]'); const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(150);
  const tX = Date.now();
  await b.evalExpr(`(() => { const i = document.querySelector('[data-workbench-search-input]'); const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(i, ${JSON.stringify(query)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  const summaryText = await waitFor(`「${query}」summary 亮`, async () => {
    const tx = await b.evalExpr(`(document.querySelector('[data-workbench-search-summary]')?.textContent || '').trim()`);
    return tx && tx.length > 2 ? tx : null;
  }, 120000, 250);
  const rpcMs = Date.now() - tX;
  const tR = Date.now();
  const groups = await waitFor(`「${query}」组数→${expectGroups}`, async () => {
    const n = await b.evalExpr(`document.querySelectorAll('[data-workbench-search-file]').length`);
    return n >= expectGroups ? n : null;
  }, 60000, 250);
  return { rpcMs, renderMs: Date.now() - tR, summaryText, groups };
}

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
  const R = { big: {}, small: {} };
  const exes = [];
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await ltInstall(b);
    // 等壳真起来（侧栏活动栏钮在＝boot 完）
    await waitFor('活动栏搜索钮在', () => b.evalExpr(`!!document.querySelector('[data-workbench-toggle-search]')`), 120000, 500);
    // 切搜索节
    hard('[S0] 点活动栏搜索钮', await clickSelector(b, '[data-workbench-toggle-search]'));
    await waitFor('搜索输入框出', () => b.evalExpr(`!!document.querySelector('[data-workbench-search-input]')`), 20000);

    // ── [S1] 大命中面：endmodule（1001 文件全命中——FILE_CAP=200 咬帽）────────
    await ltMax(b);
    const s1 = await searchTimed(b, 'endmodule', 200);
    R.big = { rpcMs: s1.rpcMs, renderMs: s1.renderMs, groups: s1.groups };
    R.big.longtaskMs = await ltMax(b);
    hard('[S1] 大命中面组数＝200（宿主文件帽真咬下）', s1.groups === 200, `实读 ${s1.groups}`);
    const truncText = await b.evalExpr(`(document.querySelector('[data-workbench-search-truncated]')?.textContent || '').trim()`);
    hard('[S1] 截断话术真亮（「文件帽」那句——⛔ 大工程静默只回 200 颗）', /文件帽/.test(truncText), `实读「${truncText}」`);
    hard('[S1] 摘要计数与 200 组同拍（summary 在册）', /200/.test(s1.summaryText), `实读「${s1.summaryText}」`);
    // 分组折叠交互：点第一颗文件头 fold＝该组命中行收起来（大清单下交互还灵）
    const firstFile = await b.evalExpr(`document.querySelector('[data-workbench-search-file]')?.getAttribute('data-workbench-search-file') ?? null`);
    const hitsBefore = await b.evalExpr(`document.querySelectorAll('[data-workbench-search-hit]').length`);
    hard('[S1] 点第一组折叠钮', await clickSelector(b, '[data-workbench-search-file] [data-workbench-search-fold]'));
    const hitsAfter = await waitFor('折叠后命中行收走', async () => {
      const n = await b.evalExpr(`document.querySelectorAll('[data-workbench-search-hit]').length`);
      return n < hitsBefore ? n : null;
    }, 10000, 150).catch(() => null);
    hard('[S1] 大清单分组折叠真收（200 组下交互还灵）', typeof hitsAfter === 'number' && hitsAfter < hitsBefore, `${hitsBefore}→${hitsAfter}（${firstFile}）`);

    // ── [S2] 精确命中面：dir07_f013（恰 1 命中——小面对照）──────────────────
    await ltMax(b);
    const s2 = await searchTimed(b, 'dir07_f013', 1);
    R.small = { rpcMs: s2.rpcMs, renderMs: s2.renderMs, groups: s2.groups };
    R.small.longtaskMs = await ltMax(b);
    hard('[S2] 精确面恰 1 组 1 命中（dir07/f013.v 独生）', s2.groups === 1
      && (await b.evalExpr(`document.querySelectorAll('[data-workbench-search-hit]').length`)) === 1,
      `组 ${s2.groups} 命中 ${await b.evalExpr(`document.querySelectorAll('[data-workbench-search-hit]').length`)}`);
  } catch (e) {
    fail++;
    console.log('  FAIL 主链异常：' + String(e && e.stack || e).slice(0, 400));
    console.log('  [debug] exe 尾日志：' + String(lastLog()).slice(-400));
  } finally {
    for (const p of exes) killExe(p);
    proxy.close();
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log('\n── P86 千文件工程搜索·峰值卡顿读数 ──');
  console.log(`  [S1] 大命中面（endmodule→200 组）：开枪→summary ${R.big.rpcMs}ms／渲染 ${R.big.renderMs}ms／峰值 longtask ${R.big.longtaskMs}ms`);
  console.log(`  [S2] 精确面（dir07_f013→1 组）：开枪→summary ${R.small.rpcMs}ms／渲染 ${R.small.renderMs}ms／峰值 longtask ${R.small.longtaskMs}ms`);
  console.log(`\nP86 搜索读数：${pass} 绿 / ${fail} 红（t+${Date.now() - t0}ms）`);
  process.exit(fail ? 1 : 0);
}
main();
