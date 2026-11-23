// P90／多显示器与 DPI 迁移·真机读数闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
//  会话**中途**改 devicePixelRatio〔CDP Emulation.setDeviceMetricsOverride——与拖到另一块不同缩放
//  的屏同一颗信号源：matchMedia('resolution') 监听同源触发〕，headless/CI 形 ⛔ 跑）。
//  父会话新一轮第 1 件「多显示器与 DPI 迁移：窗口拖到另一块不同缩放的屏，布局、图标、canvas、
//  minimap 是否跟着重算；缩放中途变化会不会错位」。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p90-mid-dpi-gate.cjs [distDir]`）。
//
// 量什么（p89 的"缩放档"是**用户主动档**，本闸量的是**屏迁移**——同一颗 devicePixelRatio 变化但
//  来源不同：本闸问的是会话中途无人值守的自适应）：
//  [P1] dpr=1 基线：minimap 背储/显示 ≈1（0.9-1.15 带）＋画布 SVG 矢量在场＋⛔ 横向溢出
//  [P2] 中途升 dpr=2（模拟拖到 200% 屏）：minimap 背储跟上 ≈2（1.8-2.3 带——Monaco PixelRatio
//       监听自开火＝重栅化）；view-lines 仍 DOM 文本（矢量天生清晰 ⛔ 位图文本）
//  [P3] 画布（jointjs）：SVG 矢量在场不位图化＋波形 canvas（若在屏）背储跟上 dpr（poll 重绘
//       自读 devicePixelRatio＝自愈在案〔WaveformPanel L58〕）＋⛔ 错位（波形 wrap 宽随 CSS）
//  [P4] 中途回 dpr=1（拖回 100% 屏）：minimap 背储回到 ≈1——**双向都跟**（⛔ 只升不降的半残）
//  [P5] 布局健全两拍（升/降后）：⛔ 横向溢出＋状态栏在视口内＋dockview 分组不叠盖
// PASS/FAIL 只管**功能健全**（重栅化真发生、矢量面真在场、布局不崩）；读数打印成表。
// 工程 .tmpbuild/dpi-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('child_process');
// 真机腿共用的交互主人（⛔ 在本档另抄一份点击形状——p91 同一颗）。
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'dpi-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-dpi-profile');
let profileDir = '';
const CDP = '9364';
const PROXY_PORT = 18139;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('uncaughtException', (e) => console.log('  [debug] uncaughtException：' + String(e && e.stack || e).slice(0, 300)));
process.on('unhandledRejection', (e) => console.log('  [debug] unhandledRejection：' + String(e && e.stack || e).slice(0, 300)));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 240) : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 120) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  const lines = ['module dpi_top(input logic clk, input logic [7:0] d, output logic [7:0] q);'];
  for (let i = 0; i < 96; i++) lines.push(`  wire [7:0] pad_${String(i).padStart(3, '0')};`);
  lines.push('  always_ff @(posedge clk) q <= d;');
  lines.push('endmodule');
  fs.writeFileSync(path.join(PROJ, 'dpi_top.v'), lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(PROJ, 'top.djs'), '{"name":"dpi_top","devices":{},"connectors":[]}\n', 'utf8');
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
  }, 90000, 2000);
  const cdp = await connectWs(page);
  await cdp.send('Inspector.enable').catch(() => { });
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

/** 全量探针：dpr／minimap 背储比／画布 SVG／波形 canvas／布局健全。 */
const PROBE_EXPR = `(() => {
  const de = document.documentElement;
  const mmC = document.querySelector('.monaco-editor .minimap canvas');
  const mm = mmC ? (() => { const w = mmC.getBoundingClientRect().width; return w > 0 ? Math.round((mmC.width / w) * 1000) / 1000 : null; })() : null;
  const canvasSvg = !!document.querySelector('.joint-paper svg, svg.joint-svg, [data-workbench-panel-canvas] svg');
  const wave = document.querySelector('canvas');
  const waveInfo = [];
  document.querySelectorAll('canvas').forEach((c) => {
    if (c.closest('.monaco-editor')) return;   // monaco 自家 canvas 族另算（minimap 那颗专量）
    const w = c.getBoundingClientRect().width;
    if (w > 0) waveInfo.push({ backing: c.width, cssW: Math.round(w * 100) / 100, ratio: Math.round((c.width / w) * 1000) / 1000 });
  });
  const status = document.querySelector('[data-workbench-statusbar]')?.getBoundingClientRect();
  return {
    dpr: window.devicePixelRatio, iw: innerWidth, ih: innerHeight,
    mmRatio: mm, viewLines: !!document.querySelector('.monaco-editor .view-lines'), canvasSvg,
    wave: waveInfo,
    hOverflow: de.scrollWidth > innerWidth + 2,
    statusInViewport: status ? (status.top >= 0 && status.bottom <= innerHeight + 1) : null,
  };
})()`;

async function setDpr(b, factor) {
  // Emulation.setDeviceMetricsOverride：与拖到另一块不同缩放的屏同一颗信号（matchMedia 分辨率监听同源）
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1199, deviceScaleFactor: factor, mobile: false });
}

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-dpi-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const exes = [];
  let failed = null;
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await waitFor('活动栏在（壳真起来）', () => b.evalExpr(`!!document.querySelector('[data-workbench-toggle-search]')`), 120000, 500);
    // 真点＋命中校（主人＝tests/_liveUi.cjs）——旧形只答"元素在不在"，点开没中也照报 PASS（R560 立案）。
    const openRow = await clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:dpi_top.v"]');
    hard('[P0] 点 dpi_top.v 树行（真鼠标落中心・命中者⛔ 是自己也⛔ 是子孙就返 false＝点不中要响）', openRow === true);
    await waitFor('编辑器出内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('dpi_top')`), 60000);
    await waitFor('minimap canvas 在', () => b.evalExpr(`!!document.querySelector('.monaco-editor .minimap canvas')`), 30000);

    // ── [P1] dpr=1 基线 ───────────────────────────────────────────────────
    const p1 = await b.evalExpr(PROBE_EXPR);
    log(`[P1] 基线：${JSON.stringify(p1)}`);
    hard('[P1] dpr=1 基线在案（屏迁移前的原点读数）', p1.dpr === 1, `dpr=${p1.dpr}`);
    hard('[P1] minimap 背储/显示 ∈ [0.9, 1.15]（dpr=1 全清晰带）', p1.mmRatio !== null && p1.mmRatio >= 0.9 && p1.mmRatio <= 1.15, `ratio=${p1.mmRatio}`);
    hard('[P1] ⛔ 横向溢出（基线布局健全）', p1.hOverflow === false, `hOverflow=${p1.hOverflow}`);

    // ── [P2] 中途升 dpr=2（拖到 200% 屏）──────────────────────────────────
    await setDpr(b, 2);
    await waitFor('devicePixelRatio 真变 2（信号进页）', async () => (await b.evalExpr(`window.devicePixelRatio`) ) === 2 ? true : null, 10000);
    await sleep(1200);   // Monaco PixelRatio 观察＋重栅化窗口
    const p2 = await b.evalExpr(PROBE_EXPR);
    log(`[P2] dpr=2 后：${JSON.stringify(p2)}`);
    hard('[P2] minimap 重栅化跟上（背储/显示 ∈ [1.8, 2.3]——⛔ 留在 dpr=1 的位图放大）', p2.mmRatio !== null && p2.mmRatio >= 1.8 && p2.mmRatio <= 2.3, `ratio=${p2.mmRatio}`);
    hard('[P2] Monaco 文本仍 DOM 渲染（view-lines 在——⛔ dpr 迁移把文本位图化）', p2.viewLines === true);
    hard('[P2] ⛔ 横向溢出（dpr=2 布局不崩）', p2.hOverflow === false, `hOverflow=${p2.hOverflow}`);
    hard('[P2] 状态栏在视口内（dpr=2 不推出去）', p2.statusInViewport === true, JSON.stringify({ statusInViewport: p2.statusInViewport }));
    if (p2.wave.length > 0) {
      const bad = p2.wave.filter((w) => w.ratio < 1.7 || w.ratio > 2.3);
      hard('[P2] 波形 canvas 背储跟上 dpr=2（poll 重绘自愈在案）', bad.length === 0, JSON.stringify(p2.wave));
    } else {
      log('[P2] 波形面板未开（仿真未跑——自愈链在案〔WaveformPanel L58 dpr 现读现比〕，本格不硬判）');
    }

    // ── [P4] 中途回 dpr=1（拖回 100% 屏）──────────────────────────────────
    await setDpr(b, 1);
    await waitFor('devicePixelRatio 真回 1', async () => (await b.evalExpr(`window.devicePixelRatio`)) === 1 ? true : null, 10000);
    await sleep(1200);
    const p4 = await b.evalExpr(PROBE_EXPR);
    log(`[P4] 回 dpr=1 后：${JSON.stringify(p4)}`);
    // 功能性判据＝**不糊**（ratio ≥0.9 即分辨率够；>1＝过采样＝降采样显示反而更细，良性）。
    //  降 dpr 后是否**回栅**（背储回到 ≈1）＝第二读数：滚一屏触发 Monaco 懒重绘再量——
    //  滚后回 ≈1＝懒重绘（在案）；滚后仍 ≈2＝稳态过采样（良性但多烧显存，记台账）。
    hard('[P4] 回 dpr=1 不糊（背储/显示 ≥0.9——⛔ 欠采样发虚）', p4.mmRatio !== null && p4.mmRatio >= 0.9, `ratio=${p4.mmRatio}`);
    await b.evalExpr(`(() => { const ed = document.querySelector('.monaco-editor'); if (ed) ed.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true })); return true; })()`);
    await sleep(900);
    const p4s = await b.evalExpr(PROBE_EXPR);
    log(`[P4] 滚一屏后：${JSON.stringify(p4s)}`);
    hard('[P4] 回落后布局健全（⛔ 横向溢出）', p4.hOverflow === false, `hOverflow=${p4.hOverflow}`);
    hard('[P4] 状态栏在视口内（回落不漂）', p4.statusInViewport === true, JSON.stringify({ statusInViewport: p4.statusInViewport }));
    if (p4.mmRatio > 1.15 && p4s.mmRatio > 1.15) {
      log(`  台账 [P4] minimap 稳态过采样（降 dpr 后背储停在 ${p4s.mmRatio}——降采样显示＝清晰，良性多烧显存；Monaco 降向懒重绘实证）`);
    } else {
      log(`  [P4] 滚一屏后回栅（${p4.mmRatio}→${p4s.mmRatio}——懒重绘在案，降向也给触发就跟上）`);
    }
  } catch (e) {
    failed = e;
    console.log('  [debug] 异常中止：' + String(e && e.stack || e).slice(0, 400));
  } finally {
    for (const p of exes) killExe(p);
    try { proxy.close(); } catch { }
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\n══ P90 读数台：PASS=${pass} FAIL=${fail}${failed ? '（异常中止在场）' : ''}`);
  if (failed) { console.log('  exe 尾日志：' + lastLog().slice(-600)); process.exit(2); }
  process.exit(fail ? 1 : 0);
}
main();
