// P79／B79 大文件与大工程性能·真机读数闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
// 真造 10000 行 .v＋1000 文件工程、真敲真滚，headless/CI 形⛔ 跑）。
//
// 跑法：debug exe 在 src-tauri/target/debug/（前端**经本闸内嵌静态代理喂 dist 生产包**——
// exe 的 devUrl 写死 localhost:1420，本闸用 --proxy-server 拦下这笔请求回包 dist；⛔ 依赖
// vite 活服。探针实锤过两条死路：①vite dev 下 Monaco 冷载在本机分钟级且渲染进程会暴毙
// （OOM 嫌疑——读数全废）；②他线存盘的 HMR full-reload 会拦腰冲掉长测量。dist＝用户真实
// 形态，且本闸不受他线节奏影响。可选第二参 `node tests/p79-perf-real-gate.cjs [distDir]`
// （缺省仓内 dist——前后对照：修前 dist、修后 --outDir 到 .tmpbuild 的自家构建）。
//
// 量什么（父会话新一轮第一件「两件分开量＋峰值卡顿才是用户能感知的」）：
//  工程级（1000 文件：根 200 平铺＋20 目录 × 40）：
//   [B1] 文件树首屏渲染——CDP 首见页面 → 根计数徽标 220 亮（口径含 React 挂载＋childrenOf RPC＋首屏行渲染）。
//   [B2] 目录展开（dir00 点击 → 子行进 DOM）＋ 树滚轮 30 发的 FPS／最大帧间隔／longtask 峰值。
//   [B3] 全局搜索 sig_probe_42（30 份种子文件）——Enter → 首个文件分组出现的耗时。
//   [B4] 切换文件 ×10（树点击 → 编辑器出对应 module 名）——p50/p95/max。
//  单文件（big.v＝10000 行 × 200 模块）：
//   [A1] 打开耗时（点击 → 首屏 view-lines 出 big_0000）＋全文就绪（Ctrl+End → 状态栏 Ln 10000）
//        ＋打开后 3s 窗 longtask 峰值＋分词 span 数（语法高亮真上了没）。
//   [A2] 滚轮 30 发（滚 10000 行）——FPS／最大帧间隔／longtask 峰值。
//   [A3] 输入延迟 ×30 字符（文末敲 x——MutationObserver 上屏时刻－派发时刻）——p50/p95/max＋longtask 峰值。
//        （日记 800ms 防抖／脏差异 300ms 防抖／大纲重解析都在真实窗口里——不隔离，量的是用户真感。）
//   [A4] 渲染进程 JS 堆（Performance.getMetrics·JSHeapUsedSize）：boot 后／big.v 开后／打字后。
//
// PASS/FAIL 只管**功能健全**（树亮了/搜索有果/大文件真开/打字真上屏——⛔ 给性能阈值断言，
// 数字随机器漂＝CI 抖动源，perfBaseline 同款纪律）；性能数字打印成表，前后对照靠同一闸复跑。
// 测试工程 .tmpbuild/perf-proj 幂等清建；wv2 档案跑完收（磁盘纪律——⛔ 留占）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'perf-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');   // 生产包真源（可选第二参——见档头跑法）
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-perf-profile');
// ⚠ 档案唯一化（在案病根）：崩/杀过的 WV2 会占着 profile 文件锁（探针 EPERM 实锤）——
// 复用同名目录＝新实例带着被锁的存储启动，渲染进程中途暴毙（ws 1006、/json 蒸发、宿主成僵尸
// 那族）。每次启动用时间戳新目录，旧目录尽力清（锁着就跳过，⛔ 硬删陪葬）。
let profileDir = '';
const CDP = '9339';
const PROXY_PORT = 18100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 退出去向探针（在案谜题：渲染崩后 node 静默退 0——汇总/FAIL 都没打。三路全挂，倒要看看走的哪条）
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
async function waitFor(label, fn, timeout = 60000, stepMs = 400) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}
const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
  const r = (n) => Math.round(n * 10) / 10;
  return { n: s.length, p50: r(q(0.5)), p95: r(q(0.95)), max: r(s[s.length - 1]) };
};
const fmtRow = (label, xs) => {
  const s = stats(xs);
  return `${label}  n=${s.n}  p50=${s.p50}ms  p95=${s.p95}ms  max=${s.max}ms`;
};

// ── 测试工程生成（幂等清建）────────────────────────────────────────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  // big.v：200 模块 × 50 行＝10000 行（逐模块 padding 到 50，总行数硬断言）。
  const big = [];
  for (let m = 0; m < 200; m++) {
    const tag = String(m).padStart(4, '0');
    const lines = [
      `// ── 模块 big_${tag}（perf 种子）`,
      `module big_${tag} (`,
      `    input  wire       clk,`,
      `    input  wire       rst_n,`,
      `    input  wire [7:0] din_${tag},`,
      `    output reg  [7:0] dout_${tag},`,
      `    output wire       valid_${tag}`,
      `);`,
      `  localparam WIDTH_${tag} = 8;`,
      `  reg  [7:0] cnt_${tag};`,
      `  reg  [3:0] state_${tag};`,
      `  wire [7:0] next_${tag};`,
      `  assign next_${tag} = cnt_${tag} + 8'd1;`,
      `  always @(posedge clk or negedge rst_n) begin`,
      `    if (!rst_n) begin`,
      `      cnt_${tag}   <= 8'd0;`,
      `      state_${tag} <= 4'd0;`,
      `      dout_${tag}  <= 8'd0;`,
      `    end else begin`,
      `      cnt_${tag}   <= next_${tag};`,
      `      state_${tag} <= state_${tag} + 4'd1;`,
      `      dout_${tag}  <= din_${tag} ^ cnt_${tag};`,
      `    end`,
      `  end`,
      `  always @(*) begin`,
      `    case (state_${tag})`,
      `      4'd0:    dout_${tag} = 8'h00;`,
      `      4'd1:    dout_${tag} = din_${tag};`,
      `      default: dout_${tag} = cnt_${tag};`,
      `    endcase`,
      `  end`,
      `  assign valid_${tag} = (state_${tag} != 4'd0);`,
      `  // 探针信号：全局搜索种子（仅部分模块带——big_0000..big_0029）`,
    ];
    if (m < 30) lines.push(`  wire sig_probe_42_${tag};`, `  assign sig_probe_42_${tag} = valid_${tag};`);
    lines.push(`endmodule`);
    while (lines.length < 50) lines.push(`// padding ${tag} ${String(lines.length).padStart(2, '0')}`);
    if (lines.length !== 50) throw new Error(`模块 ${tag} 行数溢出：${lines.length}`);
    big.push(...lines);
  }
  if (big.length !== 10000) throw new Error(`big.v 行数 ≠ 10000：${big.length}`);
  fs.writeFileSync(path.join(PROJ, 'big.v'), big.join('\n'), 'utf8');   // ⛔ 尾随换行——多出的空行会把全文行数顶成 10001（在案：上轮状态栏「行 10001」撞死在 /行 10000/ 上）
  // 根平铺 199 颗（rf000..rf198；rf000..rf009 带探针）
  for (let i = 0; i < 199; i++) {
    const tag = String(i).padStart(3, '0');
    const probe = i < 10 ? `\nwire sig_probe_42_rf${tag};\n` : '\n';
    fs.writeFileSync(path.join(PROJ, `rf${tag}.v`), `// 根平铺种子 ${tag}\nmodule rf${tag};${probe}endmodule\n`, 'utf8');
  }
  // 20 目录 × 40 文件（dir00..dir19/f000..f039；dir00..dir03 的 f000..f004 带探针＝20 份）
  for (let d = 0; d < 20; d++) {
    const dd = `dir${String(d).padStart(2, '0')}`;
    fs.mkdirSync(path.join(PROJ, dd), { recursive: true });
    for (let f = 0; f < 40; f++) {
      const ff = `f${String(f).padStart(3, '0')}`;
      const probe = d < 4 && f < 5 ? `\nwire sig_probe_42_${dd}_${ff};\n` : '\n';
      fs.writeFileSync(path.join(PROJ, dd, `${ff}.v`), `// ${dd}/${ff}\nmodule ${dd}_${ff};${probe}endmodule\n`, 'utf8');
    }
  }
}

// ── CDP（P5-7/P76 同款管线）────────────────────────────────────────────────
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
        else if (m.method === 'Inspector.targetCrashed') console.log('  [debug] ⚠ 渲染进程崩溃（Inspector.targetCrashed——后随 WV2 自动重载，页上一切状态作废）');
      };
      const send = (method, params) => new Promise((res, rej) => {
        // readyState 闸（在案病根：ws 已合后 send 不抛也不回——pending 永挂、事件轮空、
        // node 静默退 0 那族「没有凶手的车祸」全是它）。⛔ 指望 onclose 二次救火（它只发一次）。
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
let lastBoot = null;   // 崩的时候把 exe 尾日志倒出来（渲染崩 WV2 时常有遗言——⛔ 靠猜定案）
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
  await cdp.send('Inspector.enable').catch(() => { });   // 崩溃耳报（⛔ 域缺席把启动带走）
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    return ok ? true : null;
  }, 60000, 1000);
  return { proc, ...cdp, getLog: () => exeLog };
}
const keyEvent = async (cdp, opts) => cdp.send('Input.dispatchKeyEvent', opts);
async function pressCombo(cdp, key, code, vk, modifiers) {
  await keyEvent(cdp, { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await keyEvent(cdp, { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function clickSelector(cdp, selector) {
  const box = await cdp.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}
// rAF 帧计数器（派发期间帧率＋最大帧间隔——峰值卡顿的直读）。先挂不 await，滚完再收。
async function fpsWindowStart(cdp, ms) {
  await cdp.evalNoWait(`window.__fpsP = new Promise((resolve) => {
    const t0 = performance.now(); let last = t0; let n = 0; let maxGap = 0;
    const tick = (t) => {
      const gap = t - last; last = t; n += 1; if (n > 1 && gap > maxGap) maxGap = gap;
      if (t - t0 < ${ms}) requestAnimationFrame(tick);
      else resolve({ fps: Math.round(n / ((t - t0) / 1000) * 10) / 10, maxGap: Math.round(maxGap * 10) / 10, frames: n, spanMs: Math.round(t - t0) });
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
// longtask 观察（安装一次，分段取——⛔ 跨段污染）。
const ltInstall = (cdp) => cdp.evalExpr(`(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration * 10) / 10); }).observe({ entryTypes: ['longtask'] }); return true; })()`);
const ltMax = async (cdp) => {
  const xs = await cdp.evalExpr(`(() => (window.__lt ? window.__lt.slice() : null))()`);
  if (xs === null) throw new Error('页面被重载（window.__lt 蒸发——HMR 或渲染崩自动重载，本轮读数作废）');
  await cdp.evalExpr(`window.__lt = []`);
  return xs.length ? Math.max(...xs) : 0;
};
const heapMB = async (cdp) => {
  // Performance.getMetrics 在这颗 WV2 上名册为空（在案）——退 performance.memory（Chromium 系都在）。
  try {
    const r = await cdp.send('Performance.getMetrics');
    const m = (r.metrics || []).find((x) => x.name === 'JSHeapUsedSize');
    if (m) return Math.round(m.value / 1048576 * 10) / 10;
  } catch { }
  const v = await cdp.evalExpr(`performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null`).catch(() => null);
  return typeof v === 'number' ? v : null;
};

// ── 内嵌静态代理（exe 的 devUrl＝localhost:1420 写死在二进制里，--proxy-server 把它拐到这里喂 dist）──
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm' };
function serveDist(req, res) {
  try {
    const u = new URL(req.url);   // 代理形＝绝对 URL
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

async function runOnce() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  pass = 0; fail = 0;   // 本轮一本新账（重试外壳只看成功那轮）
  buildProject();
  // 旧档案尽力清（锁着的跳过——带病复用的病根见 profileDir 注）
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-perf-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const R = { project: {}, bigfile: {} };
  const exes = [];   // 失败路径也要杀（⛔ 残留 exe 占 CDP 口＝下一轮连到旧窗的旧 DOM——在案教训）
  try {
    const b = await bootExe();
    lastBoot = b;
    exes.push(b.proc);
    await b.send('Performance.enable');
    await ltInstall(b);

    // ── [B1] 文件树首屏渲染（根 220 项种子＋应用自建 .vv＝221——读真实计数，⛔ 硬写）────────────────
    // ⚠ 180s 帽的 why：vite 冷编译（自起分支首轮要把整棵模块图现编）叠内存压力，60s 帽冤杀过两轮
    //   好启动（在案）。复用他线热 vite 时首屏是秒级，读数照实记不受影响。
    const b1t0 = Date.now();
    const rootCountSeen = await waitFor('树根计数亮（≥220）', () => b.evalExpr(`(() => { const el = document.querySelector('.ide-sec-count'); if (!el) return null; const n = Number(el.textContent.trim()); return n >= 220 ? n : null; })()`), 180000, 500);
    R.project.treeFirstPaintMs = Date.now() - b1t0;
    R.project.rootCount = rootCountSeen;
    const rootRows = await b.evalExpr(`document.querySelectorAll('[data-workbench-u-node]').length`);
    hard('[B1] 树根首屏真渲染（根计数≥220，DOM 行已挂）', rootRows > 10, `DOM 行数 ${rootRows}／计数 ${rootCountSeen}`);

    // ── [B2] 目录展开＋树滚动（滚动容器＝arborist 外层 overflow:auto 那颗——⛔ [role=tree] 内层恒 0）──
    // ⚠ 树点击的竞态在案：.vv 是应用自建目录、可能晚一拍插进首行——按 rect 派发的真鼠标会打到位移后
    //   的隔壁行。纪律：未开才点（按行 id 验 chevron），子行不在场则重试——⛔ 一发 rect 定终身。
    const b2t0 = Date.now();
    const dir00f000 = () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node="u:dir00/f000.v"]')`);
    const dir00Open = () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node="dir:u:dir00"] .ide-chevron-open')`);
    let dirOk = false;
    for (let tries = 0; tries < 12 && !dirOk; tries++) {
      if (!(await dir00Open())) await clickSelector(b, '[data-workbench-u-node="dir:u:dir00"]');
      dirOk = await waitFor('dir00 子行进 DOM', dir00f000, 2500, 200).catch(() => false);
    }
    hard('[B2] dir00 展开（点击 → 子行进 DOM）', dirOk);
    R.project.dirExpandMs = Date.now() - b2t0;
    const scrollerFound = await b.evalExpr(`(() => {
      const sec = document.querySelector('[data-workbench-section="u"]');
      if (!sec) return false;
      const el = [...sec.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 50).sort((a2, b2) => b2.scrollHeight - a2.scrollHeight)[0];
      if (!el) return false;
      el.setAttribute('data-p79-scroller', '1');
      return true;
    })()`);
    hard('[B2] 树滚动容器真找到（scrollHeight 超 clientHeight＝真有 200+ 行可滚）', scrollerFound);
    await ltMax(b);   // 清窗
    await fpsWindowStart(b, 2000);
    await wheelOver(b, '[data-p79-scroller]', 30, 600);
    R.project.treeScroll = await fpsWindowCollect(b);
    R.project.treeScrollLongtaskMs = await ltMax(b);
    hard('[B2] 树滚动真发生（scrollTop 挪了）', (await b.evalExpr(`document.querySelector('[data-p79-scroller]')?.scrollTop ?? -1`)) > 0);

    // ── [B3] 全局搜索（sig_probe_42＝30 份种子）────────────────────────────────
    hard('[B3] 点搜索活动钮', await clickSelector(b, '[data-workbench-toggle-search]'));
    await waitFor('搜索输入框在场', () => b.evalExpr(`!!document.querySelector('[data-workbench-search-input]')`), 20000);
    await clickSelector(b, '[data-workbench-search-input]');
    await b.send('Input.insertText', { text: 'sig_probe_42' });
    const b3t0 = Date.now();
    await pressCombo(b, 'Enter', 'Enter', 13, 0);
    const searchGroups = await waitFor('搜索结果分组', async () => {
      const n = await b.evalExpr(`document.querySelectorAll('[data-workbench-search-file]').length`);
      return n > 0 ? n : null;
    }, 30000, 300);
    R.project.searchMs = Date.now() - b3t0;
    R.project.searchFiles = searchGroups;
    hard('[B3] 全局搜索真出结果（30 份种子文件＋big.v 内 30 模块＝31 份）', searchGroups === 31, `命中 ${searchGroups} 份`);
    // 回资源管理器（切文件/开大文件都在树侧）
    await clickSelector(b, '[data-workbench-toggle-sidebar]');
    await waitFor('树回来', () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node]')`), 20000);

    // 树是虚拟化的——目标行（big.v/rf000..rf009）先滚进视野才有点击对象。
    // ⚠ 三个坑在案：①滚动容器每次现找（搜索视图往返后树重挂，旧标记随旧 DOM 死了）；
    //   ②scrollTop 赋值后的重渲染是**异步**任务——同步循环里查 DOM 永远查不到新行，必须逐拍让步；
    //   ③「在 DOM」≠「可点」：overscan 会把屏外几行也挂进来——rect 必须落在容器可视矩形内才算数
    //   （上一轮 rf000 就是行在屏底 overscan、rect 出窗、四发点击全落空）。
    const revealRow = async (nodeId) => {
      for (let k = 0; k < 40; k++) {
        // 拍 1（只滚）：滚动容器每次现找（搜索视图往返后树重挂，旧标记随旧 DOM 死了——在案教训①）。
        const sc = await b.evalExpr(`(() => {
          const sec = document.querySelector('[data-workbench-section="u"]');
          if (!sec) return 'nosec';
          const s = [...sec.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 50).sort((a2, b2) => b2.scrollHeight - a2.scrollHeight)[0];
          if (!s) return 'noscroll';
          s.scrollTop = ${k} * Math.floor(s.clientHeight * 0.8);
          return 'ok';
        })()`);
        if (sc !== 'ok') return false;
        await sleep(200);   // 拍 2 前的让步：scroll 事件是异步任务（在案教训②），渲染落定再验
        // 拍 2（只验）：「在 DOM」≠「可点」——overscan 把屏外几行也挂进来（在案教训③），
        // rect 必须落在容器可视矩形内。⚠ 教训④：滚与验必须分拍——同拍里先滚后验读到的是旧档
        // 渲染配新 scrollTop，rect 恒偏一格视口，目标行永远"差一步"（上轮 rf000 走空全程的病）。
        const vis = await b.evalExpr(`(() => {
          const sec = document.querySelector('[data-workbench-section="u"]');
          if (!sec) return false;
          const s = [...sec.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 50).sort((a2, b2) => b2.scrollHeight - a2.scrollHeight)[0];
          const el = document.querySelector('[data-workbench-u-node="${nodeId}"]');
          if (!el || !s) return false;
          const er = el.getBoundingClientRect(); const sr = s.getBoundingClientRect();
          return er.height > 0 && er.top >= sr.top && er.bottom <= sr.bottom;
        })()`);
        if (vis) return true;
      }
      // 失败现场（⛔ 猜）：滚动器度量／滚动是否真的发生／此刻屏上行 id 样本
      const ev = await b.evalExpr(`(() => {
        const sec = document.querySelector('[data-workbench-section="u"]');
        if (!sec) return { sec: false };
        const s = [...sec.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 50).sort((a2, b2) => b2.scrollHeight - a2.scrollHeight)[0];
        return {
          scroller: s ? { sh: s.scrollHeight, ch: s.clientHeight, top: s.scrollTop, cls: s.className.slice(0, 60) } : null,
          rows: [...document.querySelectorAll('[data-workbench-u-node]')].slice(0, 8).map((e) => e.getAttribute('data-workbench-u-node')),
          rowCount: document.querySelectorAll('[data-workbench-u-node]').length,
        };
      })()`).catch((e) => String(e).slice(0, 160));
      console.log(`  [debug] revealRow(${nodeId}) 失败现场：` + JSON.stringify(ev));
      return false;
    };

    // ── [B4] 切换文件 ×10（rf000..rf009）────────────────────────────────────────
    // ⚠ 判读纪律（在案血泪）：Monaco 的 view-lines 把空格渲成 &nbsp;（U+00A0）——
    //   `includes('module rf000')`（U+0020）永远瞎。一切文本判定先 \\u00A0→空格 归一。
    hard('[B4] rf000 行滚进视野', await revealRow('u:rf000.v'));
    const warmT0 = Date.now();
    let warmOk = false;
    for (let tries = 0; tries < 3 && !warmOk; tries++) {
      await clickSelector(b, '[data-workbench-u-node="u:rf000.v"]');
      warmOk = await waitFor('rf000 暖枪上屏', async () => {
        const t = await b.evalExpr(`(document.querySelector('.monaco-editor .view-lines')?.innerText ?? '').replace(/\\u00A0/g, ' ')`).catch(() => '');
        return t.includes('module rf000') ? true : null;
      }, 120000, 400).catch(() => false);
    }
    R.project.monacoColdImportMs = Date.now() - warmT0;
    hard('[B4] Monaco 冷载暖枪（rf000 首开上屏）', warmOk, `耗时 ${R.project.monacoColdImportMs}ms`);
    if (!warmOk) {
      // 截图存证（⛔ 靠文本猜——视觉真相一把抓：.tmpbuild/p79-warm-fail.png）
      try {
        const shot = await b.send('Page.captureScreenshot', { format: 'png' });
        const png = shot?.result?.data ?? shot?.data;
        if (!png) throw new Error('回包无 data');
        fs.writeFileSync(path.join(ROOT, '.tmpbuild', 'p79-warm-fail.png'), Buffer.from(png, 'base64'));
        console.log('  [debug] 暖枪失败截图落 .tmpbuild/p79-warm-fail.png');
      } catch (e) { console.log('  [debug] 截图没抓到：' + String(e).slice(0, 80)); }
      const ev = await b.evalExpr(`(() => ({
        tabs: [...document.querySelectorAll('.dv-tab')].map((t2) => t2.textContent + (t2.classList.contains('dv-tab-active') ? '*' : '')),
        editorHere: !!document.querySelector('.monaco-editor'),
        viewHead: (document.querySelector('.monaco-editor .view-lines')?.innerText ?? '').slice(0, 60),
        viewRect: (() => { const el = document.querySelector('.monaco-editor'); if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })(),
      }))()`).catch((e) => String(e).slice(0, 160));
      console.log('  [debug] 暖枪失败现场：' + JSON.stringify(ev));
    }
    // B4 切换循环挪到 A 族之后（在案死因钟：~30-60s 渲染进程暴毙/页面重载，全倒在切换半路——
    // 先把 A 族大文件读数收进账，切换殿后当炮灰；三轮跑批的切换读数本来也稳〔~200-230ms〕）。
    R.bigfile.heapBootMB = await heapMB(b);

    // ── [A1] 打开 big.v（10000 行——虚拟化先滚进视野）────────────────────────────
    await ltMax(b);
    hard('[A1] big.v 行滚进视野', await revealRow('u:big.v'));
    const bigOnScreen = async () => {
      const t = await b.evalExpr(`document.querySelector('.monaco-editor .view-lines')?.innerText ?? ''`).catch(() => '');
      return t.includes('big_0000');
    };
    let a1t0 = Date.now();
    let bigOk = await bigOnScreen();
    for (let tries = 0; tries < 4 && !bigOk; tries++) {
      a1t0 = tries === 0 ? a1t0 : Date.now();   // 竞态重试只认重试发（B4 同款纪律）
      hard('[A1] 点击 big.v 行（第 ' + (tries + 1) + ' 发）', await clickSelector(b, '[data-workbench-u-node="u:big.v"]'));
      bigOk = await waitFor('big.v 首屏上屏', bigOnScreen, tries === 0 ? 60000 : 5000, 200).catch(() => false);
    }
    if (!bigOk) throw new Error('big.v 重试 4 发仍没上屏');
    R.bigfile.openFirstPaintMs = Date.now() - a1t0;
    // 全文就绪：Ctrl+End → 状态栏 Ln 10000。焦点来源分两步：先真鼠点击（正道），拿不下再
    // 直接 .native-edit-context focus()——⚠ Monaco 0.57 起输入面换代：native EditContext 的
    // contenteditable div 才是真身，.monaco-editor textarea 是 readonly+tabindex-1 的 IME 诱饵
    // （nativeEditContext.js L74 源码在案——上轮对着诱饵又聚焦又按键，全聋）。闸环境 WV2 窗无
    // OS 前台焦点时真鼠 mousedown→focus() 是空操，故直给照实记。
    let edFocused = false;
    for (let k = 0; k < 3 && !edFocused; k++) {
      await clickSelector(b, '.monaco-editor .view-lines');
      edFocused = await b.evalExpr(`!!document.activeElement?.closest?.('.native-edit-context') || document.activeElement?.classList?.contains('native-edit-context')`);
      if (!edFocused) await sleep(400);
    }
    if (!edFocused) {
      edFocused = await b.evalExpr(`(() => { const el = document.querySelector('.native-edit-context'); if (!el) return false; el.focus(); return document.activeElement === el; })()`);
      if (edFocused) console.log('  [debug] 真鼠点击没拿下焦点（窗无 OS 前台）——改 .native-edit-context focus() 直给');
    }
    hard('[A1] 编辑器真拿着焦点（activeElement＝native-edit-context）', edFocused,
      'activeElement=' + (await b.evalExpr(`(document.activeElement?.tagName ?? '') + '.' + (document.activeElement?.className ?? '')`).catch(() => '?')));
    await pressCombo(b, 'End', 'End', 35, 2);   // Ctrl+End
    const a1b0 = Date.now();
    const ln10k = await waitFor('状态栏 Ln 10000', async () => {
      const t = await b.evalExpr(`document.querySelector('[data-workbench-status-cursor]')?.textContent ?? ''`).catch(() => '');
      return /行 10000/.test(t) ? true : null;
    }, 30000, 300).catch(async () => {
      // 现场证据（⛔ 猜）：状态栏原文／编辑器是否真拿着焦点／末行视野文本
      const ev = await b.evalExpr(`(() => ({
        status: document.querySelector('[data-workbench-status-cursor]')?.textContent ?? null,
        activeTag: document.activeElement?.tagName ?? null,
        activeClass: document.activeElement?.className ?? null,
        viewTail: (document.querySelector('.monaco-editor .view-lines')?.innerText ?? '').slice(-120),
        editorCount: document.querySelectorAll('.monaco-editor').length,
      }))()`).catch((e) => String(e).slice(0, 160));
      console.log('  [debug] Ln 10000 超时现场：' + JSON.stringify(ev));
      return false;
    });
    if (!ln10k) throw new Error('状态栏 Ln 10000 没到（现场见上行 debug）');
    R.bigfile.openToLastLineMs = Date.now() - a1t0;
    R.bigfile.statusSettleMs = Date.now() - a1b0;
    await sleep(3000);   // 高亮/后台分词窗
    R.bigfile.openLongtaskMs = await ltMax(b);
    R.bigfile.tokenSpans = await b.evalExpr(`document.querySelectorAll('.monaco-editor .view-lines span[class^="mtk"]').length`);
    R.bigfile.heapOpenMB = await heapMB(b);
    hard('[A1] big.v 真开到底（Ln 10000）', R.bigfile.statusSettleMs >= 0);
    hard('[A1] 语法高亮真上（mtk span 在场）', R.bigfile.tokenSpans > 100, `span ${R.bigfile.tokenSpans}`);

    // ── [A2] 滚 big.v（滚轮 30 发 ×600＝下滚约 1.8 万 px）────────────────────────
    await fpsWindowStart(b, 2000);
    await wheelOver(b, '.monaco-editor', 30, 600);
    R.bigfile.scroll = await fpsWindowCollect(b);
    R.bigfile.scrollLongtaskMs = await ltMax(b);

    // ── [A3] 输入延迟 ×30（文末敲 x——上屏时刻－派发时刻）────────────────────────
    await pressCombo(b, 'End', 'End', 35, 2);   // 回文末（滚动后光标仍在 10000 行，保险再按一发）
    await b.evalExpr(`(() => { const el = document.querySelector('.native-edit-context'); if (el && document.activeElement !== el) el.focus(); return true; })()`);
    const lat = [];
    const latFocus = [];   // 逐发记焦点真身（在案疑案：25/30 发 3s 零变异——字丢了还是渲染死了，焦点先开口）
    for (let i = 0; i < 30; i++) {
      await b.evalExpr(`window.__latP = new Promise((resolve) => {
        const t0 = performance.now();
        const mo = new MutationObserver(() => { mo.disconnect(); resolve(Math.round((performance.now() - t0) * 10) / 10); });
        mo.observe(document.querySelector('.view-lines'), { childList: true, subtree: true, characterData: true });
        setTimeout(() => { mo.disconnect(); resolve(-1); }, 3000);
      })`);
      await keyEvent(b, { type: 'char', text: 'x' });
      const v = await b.evalExpr(`window.__latP`);
      latFocus.push(await b.evalExpr(`(document.activeElement?.className ?? '?').toString().slice(0, 30)`).catch(() => '?'));
      if (v >= 0) lat.push(v);
    }
    console.log('  [debug] A3 逐发焦点：' + JSON.stringify(latFocus));
    R.bigfile.inputLatencyMs = lat;
    R.bigfile.inputLongtaskMs = await ltMax(b);
    R.bigfile.heapTypedMB = await heapMB(b);
    hard('[A3] 输入 30 发真上屏', lat.length >= 25, `上屏 ${lat.length}/30`);

    // ── [B4] 切换文件 ×10（rf001..rf010——殿后位，死因钟在案见上注）─────────────────────
    const switches = [];
    for (let i = 1; i <= 10; i++) {
      const tag = String(i).padStart(3, '0');
      const onScreen = async () => {
        const t = await b.evalExpr(`(document.querySelector('.monaco-editor .view-lines')?.innerText ?? '').replace(/\\u00A0/g, ' ')`).catch(() => '');
        return t.includes(`module rf${tag}`);
      };
      let tt0 = Date.now();
      let ok = false;
      for (let tries = 0; tries < 4 && !ok; tries++) {
        tt0 = tries === 0 ? tt0 : Date.now();   // 首发计时；竞态重试只认重试发（⛔ 把卡死算进性能账）
        if (!(await b.evalExpr(`!!document.querySelector('[data-workbench-u-node="u:rf${tag}.v"]')`))) await revealRow(`u:rf${tag}.v`);
        await clickSelector(b, `[data-workbench-u-node="u:rf${tag}.v"]`);
        ok = await waitFor(`rf${tag} 上屏`, onScreen, 8000, 150).catch(() => false);
      }
      if (!ok) { console.log(`  [debug] B4 第 ${i} 发（rf${tag}）重试 4 发仍没上屏`); break; }
      switches.push(Date.now() - tt0);
    }
    console.log('  [debug] B4 逐发读数：' + JSON.stringify(switches));
    R.project.fileSwitchMs = switches;
    hard('[B4] 切换文件 10 发全真上屏', switches.length === 10 && switches.every((x) => x > 0));

    killExe(b.proc);

    // ── 读数表（⛔ 阈值断言——前后对照靠同一闸复跑）─────────────────────────────
    console.log('\n════════ P79 真机性能读数（1000 文件工程 ＋ 10000 行 big.v）════════');
    console.log('── 工程级 ──');
    console.log(`  [B1] 树首屏渲染（CDP 见页 → 根计数 ${R.project.rootCount} 亮）  ${R.project.treeFirstPaintMs}ms`);
    console.log(`  [B2] dir00 展开（点击 → 子行进 DOM）          ${R.project.dirExpandMs}ms`);
    console.log(`  [B2] 树滚动 2s 窗  FPS=${R.project.treeScroll.fps}  最大帧间隔=${R.project.treeScroll.maxGap}ms  longtask 峰值=${R.project.treeScrollLongtaskMs}ms`);
    console.log(`  [B3] 全局搜索（30 文件命中）                  ${R.project.searchMs}ms`);
    console.log(`  ${fmtRow('[B4] 切换文件 ×10', R.project.fileSwitchMs)}   Monaco 冷载（暖枪）=${R.project.monacoColdImportMs}ms`);
    console.log('── 单文件（big.v 10000 行）──');
    console.log(`  [A1] 打开首屏上屏  ${R.bigfile.openFirstPaintMs}ms   全文就绪（Ln 10000）  ${R.bigfile.openToLastLineMs}ms   longtask 峰值=${R.bigfile.openLongtaskMs}ms   mtk span=${R.bigfile.tokenSpans}`);
    console.log(`  [A2] 滚动 2s 窗  FPS=${R.bigfile.scroll.fps}  最大帧间隔=${R.bigfile.scroll.maxGap}ms  longtask 峰值=${R.bigfile.scrollLongtaskMs}ms`);
    console.log(`  ${fmtRow('[A3] 输入延迟 ×30', R.bigfile.inputLatencyMs)}   longtask 峰值=${R.bigfile.inputLongtaskMs}ms`);
    console.log(`  [A4] JS 堆  boot=${R.bigfile.heapBootMB}MB → big.v 开=${R.bigfile.heapOpenMB}MB → 打字后=${R.bigfile.heapTypedMB}MB`);
    console.log('═══════════════════════════════════════════════════════════════════');
  } finally {
    for (const p of exes) { try { killExe(p); } catch { } }
    try { proxy.close(); } catch { }
    // 清盘：本次档案是本闸产物（跑完收——⛔ 留占磁盘）；perf-proj 幂等清建，留下轮复跑对照。
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  log(`汇总：PASS ${pass} / FAIL ${fail}`);
  return fail === 0 && pass > 0;
}
// 重试外壳（在案病根：渲染进程在 Monaco 冷载一带会暴毙〔ws 1006／页自动重载〕——环境抖动不是
// 应用账，一轮暴毙就换一轮重启，三次内拿一轮干净全程；三轮全暴毙才算真红）。
async function main() {
  let lastErr = null;
  for (let n = 1; n <= 3; n++) {
    if (n > 1) console.log(`  [debug] 第 ${n} 次启动（上轮被崩断）`);
    try {
      const ok = await runOnce();
      process.exit(ok ? 0 : 1);
    } catch (e) {
      lastErr = e;
      console.log(`  [debug] 第 ${n} 次启动被崩断：${String(e && e.stack || e).slice(0, 160)}`);
      try { const l = lastBoot?.getLog?.() ?? ''; if (l) console.log('  [debug] exe 尾日志：' + l.slice(-400).replace(/\n/g, ' ⏎ ')); } catch { }
    }
  }
  console.log('FAIL 三次启动全被崩断：' + String(lastErr).slice(0, 200));
  process.exit(1);
}
main().catch((e) => {
  console.log('FAIL 闸自身炸：' + String(e && e.stack || e).slice(0, 400));
  try { const l = lastBoot?.getLog?.() ?? ''; if (l) console.log('  [debug] exe 尾日志：' + l.slice(-800).replace(/\n/g, ' ⏎ ')); } catch { }
  process.exit(1);
});
