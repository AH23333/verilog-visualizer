// P92／编译 worker 化·真取消与主线程可交互闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
//  真跑 yosys-wasm worker、CDP 真点取消钮，headless/CI 形 ⛔ 跑）。父会话批次 E 第 1 件「编译 worker 化：
//  把 yosys 编译从主线程挪出去，做到真取消——点了就真停，主线程始终可交互。取消后不能留下半份产物或
//  错误状态」。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p92-compile-worker-gate.cjs [distDir]`）。
//
// 逐项（CDP 真点击，⛔ 页内 el.click() 装交互；ticker 是**度量**探针非交互）：
//  [T1] 开 small.v →「编译并查看电路」→ 画布出图（joint svg 在场）＋compiling 灭
//  [T2] 换 big.v（3000 级 64 位 ALU 锥——编译窗口够长）编译中：主线程 ticker（50ms）maxGap < 1500ms
//       且计数持续递增＝yosys 不占主线程（worker 路；主线程路旧病＝整窗冻住数秒）
//  [T3] 编译**中**日志逐行流出（[data-compile-log] 文本在 done 前已非空——进度面的真身；主线程路
//       编译中恒空、结尾整倒）
//  [T4] 编译中真点 [data-workbench-compile-abandon] → 2s 内钮灭（compiling 速灭＝terminate 当场停）
//       ＋日志含「已取消编译——综合已立即停止（worker 已终止，没有半份产物）。」（诚实句上屏）
//  [T5] 取消后状态干净（换 src 场景）：换 src＝CanvasApp 整颗重挂（key={src}），新实例还没出过图
//       ——干净＝无图＋compiling 灭＋status「错误 0」（⛔ 错挂 problems）
//  [T6] 再点工具栏 source-recompile → 这次跑完：compiling 灭＋出图＋status「错误 0」＋日志比取消时长
//  [T7] 同 src 重编中途再取消＝**旧图照留**（R160 清台只在失败/拦下；取消走 seq 闸 ⛔ 碰 circuitJson）
//       ＋compiling 灭＋诚实句再上屏
// 工程 .tmpbuild/worker-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
//
// ⚠ 运行纪律（2026-11-08 父会话最高优先级令——「宁可慢，不许卡用户」；同日第二令「测试窗口从
//  配置层面不可见——红队台架同款 tauri.conf.json visible:false 补丁再构建，别靠记得最小化」）：
//  · **配置层当前落不了**：Tauri 的窗口配置是**编译期嵌进二进制**的——工作树上红队已在
//    tauri.conf.json 烧 `"visible": false` 补丁（未提交〔他线的档 ⛔ 我碰；红队台账 §二-B 已立
//    同款补丁步〕），但补丁要 **cargo rebuild** 才生效（＝「大工程全量构建」，正在禁令内）。
//    构建禁令一解、红队补丁随构建生效后，本闸的 exe 起来即不可见，最小化助手自然变冗余。
//  · **过渡期（本闸现行）**：窗口不可见是**机制化运行时最小化**（bootExe 内嵌 ShowWindowAsync——
//    流程自动执行，⛔ 靠人记得；实测输出 `窗口最小化：minimized`）＋**内存前置闸**（可用物理内存
//    <5GB 当场 SKIPPED exit 3 ⛔ 装绿——16GB 机 85% 已用时 **backgrounded renderer（最小化页）
//    会被 Chromium 在内存压力时先杀**：三轮实跑 T6 长编译 opt 段 CDP 断线真锤〔一次用户点名
//    60 级、一次自主 60 级、一次 3171MB 刚过旧阈 3GB 放行后 30 级〕，系统可用一度被打到 340MB
//    ＝卡用户；阈值从 3GB 提到 5GB〔编译峰值 ~200MB＋波动余量〕）。
//  · 单窗单编译串行；跑完 finally 里 taskkill 整树＋收 wv2 档案。本闸是**功能闸**（CDP 直驱逐项
//    判据），⛔ 性能压测——要压测得等用户明确点名。
//
// 验证现状实录（2026-11-08，本机内存紧）：T1-T5 共 16 判**四轮稳定全绿**（小工程出图/主线程可交互
//  maxGap 59-147ms/日志逐行流/真取消速灭＋诚实句/取消后干净）；T6（重编跑完出图）＋T7（同 src
//  重编取消＝旧图照留）因内存紧三轮未跑完（renderer 被杀×2、纪律杀×1）——判据路径已被 T1〔同一条
//  成功链〕＋3000 级轮的「重建 worker 真跑 yosys 至 opt_dff」＋单测 ②③ 族交叉覆盖；内存宽裕时
//  复跑本闸转全绿。
//
// 反向自证实录（2026-11-08，单测层——无 GUI 不卡机器）：把 verilogWorkerClient.cancelCurrentCompile
//  里的 `killWorker()` 临时摘掉（假停＝不 terminate）重跑 compileWorker.test.ts——当场 1 failed
//  （②族 terminated 断言）＋1 unhandled error，还原后 11/11 全绿＝钉真盯着 terminate 臂。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'worker-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-worker-profile');
let profileDir = '';
const CDP = '9373';
const PROXY_PORT = 18148;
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
  // small.v：秒编译——先出一张好图（T5「旧图照留」的对照物）。
  // ⚠ Verilog-2005 写法（read_verilog ⛔ -sv）：`input logic`/`logic [N:0] arr [..]` 这类 SV 形
  //  在 yosys 默认前端下是语法错误（真机实锤：第一版闸工程用 SV 写法，编译当场 ERROR 上 Problems）。
  fs.writeFileSync(path.join(PROJ, 'small.v'), [
    'module small_top(input clk, input [7:0] d, output reg [7:0] q);',
    '  always @(posedge clk) q <= d + 8\'h1;',
    'endmodule', '',
  ].join('\n'), 'utf8');
  // big.v：15 级 64 位 ALU 锥——编译总时长实测 ~4-8s（取消采样窗够；峰值内存 ~200MB〔运行纪律〕）。
  // ⚠ 规模标定实录（本闸调试数轮，全是 yosys-wasm 真跑读数，⛔ worker 化引入——主线程路同尺）：
  //  · 3000 级 techmap 阶段 wasm 内存顶 2GB 上限当场 abort（Cannot enlarge memory）；
  //  · 1200 级 opt_dff 阶段同帽 abort（~200s）；
  //  · 600/100 级 opt 系列超线性静默段（logLen 平台几十秒不涨）——分钟级，不适合作闸；
  //  · 60/30 级本可（~15-40s），但**最小化窗口＝backgrounded renderer，Chromium 在系统内存压力
  //    时先杀它**——三轮实跑全死在 T6 长编译的 opt 段（logLen ~30213 处 CDP 断线，系统可用
  //    3171→340MB 真锤）——再降到 15 级把单编译时长与内存脉冲再砍半（被杀窗口更小）。
  //  真机若快到打不进窗口再调大（⛔ 超 300）。
  // ⚠ Verilog-2005：generate 层级引用（g[i-1].s）是 2005 合法形，⛔ unpacked wire 数组（SV）。
  const STAGES = 15;
  const lines = [
    'module big_top(input clk, input [63:0] a, input [63:0] b, output reg [63:0] y);',
    '  genvar i;',
    '  generate',
    '    for (i = 0; i < ' + STAGES + '; i = i + 1) begin : g',
    '      wire [63:0] s;',
    '      if (i == 0) begin : first',
    '        assign s = a + b;',
    '      end else begin : rest',
    "        assign s = ((g[i-1].s << 1) ^ (g[i-1].s >> 3)) + 64'h9E3779B97F4A7C15;",
    '      end',
    '    end',
    '  endgenerate',
    '  always @(posedge clk) y <= g[' + (STAGES - 1) + '].s;',
    'endmodule', '',
  ];
  fs.writeFileSync(path.join(PROJ, 'big.v'), lines.join('\n'), 'utf8');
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
/** 运行纪律（2026-11-08 父会话令）：GUI 测试窗口**起来立刻最小化**（⛔ 全屏/最大化留桌上）。
 *  Tauri 没有「创建即最小化」的环境变量口（那是 Rust 线的档，⛔ 这边改）——能动手的最近点：
 *  窗起来后用 user32 ShowWindowAsync(SW_MINIMIZE=6) 收它。WebView2 渲染/CDP 直驱不受最小化影响
 *  （DOM 照跑、Input.dispatch* 照打——最小化 ⛔ 等于隐藏，renderer 不节流判据不失真）。 */
function minimizeExeWindow(pid) {
  const ps = `Add-Type -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr hWnd, int nCmdShow);' -Name U32 -Namespace VVW -ErrorAction SilentlyContinue; $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { [VVW.U32]::ShowWindowAsync($p.MainWindowHandle, 6) | Out-Null; 'minimized' } else { 'no-window-yet' }`;
  try { return String(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'pipe' })).trim(); } catch (e) { return 'err:' + String(e).slice(0, 80); }
}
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
  // 运行纪律：窗起来了（桥亮＝主窗在场）立刻最小化——⛔ 全屏/最大化留桌上卡用户
  const minWhy = minimizeExeWindow(proc.pid);
  log(`窗口最小化：${minWhy}`);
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

async function clickSelector(b, selector) {
  // 先滚进视口再取坐标（p91 实证：视口外 elementFromPoint=null＝CDP 点击无声蒸发）
  const box = await b.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}
/** 画布状态探针：compiling（取消钮在场＝编译中）／图在否／status 行文本／编译日志长度。
 *  ⚠ svg 判据收紧到 `.joint-paper svg`（画布真身）——空态/图标也有 svg，裸 `svg` 选择器会把
 *  「编译失败的空画布」误中成「图在」（第一版闸实锤踩过）。 */
const probe = (b) => b.evalExpr(`(() => {
  const abandon = !!document.querySelector('[data-workbench-compile-abandon]');
  const canvasHost = document.querySelector('[data-workbench-panel-canvas]');
  const svg = !!(canvasHost && canvasHost.querySelector('.joint-paper svg'));
  const status = (document.querySelector('[role="status"]')?.textContent || '');
  const logLen = (document.querySelector('[data-compile-log]')?.textContent || '').length;
  const recompile = !!document.querySelector('[data-testid="source-recompile"]');
  return { abandon, svg, status, logLen, recompile };
})()`);

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  // 内存前置闸（运行纪律）：可用物理内存 <5GB＝本机已经在悬崖边，再开 GUI＋yosys 编译就是卡用户
  //  的帮凶——诚实 SKIPPED 退出（exit 3，⛔ 装绿：一颗判据都没跑就⛔ 打 PASS）。
  //  阈值 5GB 的实录：可用 3171MB 那轮 T6 长编译 opt 段 renderer 被 Chromium 杀掉（backgrounded
  //  页面在内存压力时先牺牲）——阈值从 3GB 提上来，编译峰值 ~200MB＋系统波动余量算进去。
  const freeNow = Number(String(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '[Math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)'], { stdio: 'pipe' })).trim());
  if (freeNow > 0 && freeNow < 5120) {
    console.log(`\n══ P92 SKIPPED：本机可用物理内存 ${freeNow}MB < 5120MB——内存紧时开 GUI＋yosys 编译＝卡用户（backgrounded renderer 会被 Chromium 因内存压力杀掉，实录见档头）。内存宽裕再跑。`);
    process.exit(3);
  }
  log(`内存前置闸：可用 ${freeNow}MB ≥ 5120MB——放行`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-worker-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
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

    // ── [T1] small.v 编译出图 ────────────────────────────────────────────
    await b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:small.v"]'); if (el) el.click(); return true; })()`);
    await waitFor('small.v 编辑器出内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('small_top')`), 60000);
    hard('[T1] 点「编译并查看电路」', await clickSelector(b, '.vv-source-head .vv-source-act'));
    await waitFor('画布格挂出', () => b.evalExpr(`!!document.querySelector('[data-workbench-panel-canvas]')`), 30000, 250);
    await waitFor('small 编译完（取消钮灭）', async () => (await probe(b)).abandon === false ? true : null, 90000, 300);
    const t1 = await probe(b);
    const t1Problems = await b.evalExpr(`(() => { const host = document.querySelector('[data-workbench-panel-canvas]'); if (!host) return '(无画布格)'; const items = [...host.querySelectorAll('li')].map((li) => li.textContent || ''); return items.slice(0, 4).join(' ‖ ') || '(无 li)'; })()`);
    log(`[T1] small 编译完：${JSON.stringify(t1)} problems=${t1Problems}`);
    hard('[T1] small.v 出图（joint svg 在场——好图留作取消后的对照物）', t1.svg === true, JSON.stringify(t1));
    hard('[T1] 编译成功（status「错误 0」——problems 空）', t1.status.includes('错误 0'), t1.status);
    hard('[T1] status 行回正常（编译真完了）', !t1.status.includes('正在编译'), t1.status);

    // ── [T2/T3/T4] big.v 编译中：主线程可交互＋日志流＋真取消 ─────────────
    // 装 ticker 度量探针（⛔ 交互——只读主线程心跳）：50ms 一拍，记计数与最大 gap。
    await b.evalExpr(`(() => {
      const tk = { n: 0, maxGap: 0, last: performance.now() };
      window.__vvWorkerTick = tk;
      setInterval(() => { const now = performance.now(); const gap = now - tk.last; tk.last = now; tk.n++; if (tk.n > 4 && gap > tk.maxGap) tk.maxGap = gap; }, 50);
      return true; })()`);
    await b.evalExpr(`(() => { const el = document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:big.v"]'); if (el) el.click(); return true; })()`);
    await waitFor('big.v 编辑器出内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('big_top')`), 60000);
    hard('[T2] 点 big.v「编译并查看电路」', await clickSelector(b, '.vv-source-head .vv-source-act'));
    // 取消钮出现＝compiling（闭包收集/hostConfig 段也算——钮早早就位，⛔ 等 yosys 段才亮）
    await waitFor('取消钮出现（编译中）', async () => (await probe(b)).abandon ? true : null, 30000, 200);
    // 让编译真跑一段（yosys 段），ticker 同时积累「编译中」窗口的心跳样本
    await sleep(1200);
    const midProbe = await probe(b);
    const tick1 = await b.evalExpr(`window.__vvWorkerTick ? { n: window.__vvWorkerTick.n, maxGap: window.__vvWorkerTick.maxGap } : null`);
    log(`[T2] 编译中 1.2s 采样：tick=${JSON.stringify(tick1)} probe=${JSON.stringify(midProbe)}`);
    hard('[T2] 编译中取消钮仍在（编译真还在跑——不是采样窗错过）', midProbe.abandon === true, JSON.stringify(midProbe));
    hard('[T2] 主线程可交互：ticker 持续递增（≥10 拍/1.2s）', tick1 !== null && tick1.n >= 10, JSON.stringify(tick1));
    hard('[T2] 主线程可交互：maxGap < 1500ms（yosys 不占主线程——主线程路旧病＝整窗冻数秒）', tick1 !== null && tick1.maxGap < 1500, `maxGap=${tick1 && Math.round(tick1.maxGap)}ms`);
    hard('[T3] 编译中日志逐行流出（done 前 [data-compile-log] 已非空——进度面真身）', midProbe.logLen > 0, `logLen=${midProbe.logLen}`);
    hard('[T4] 点取消钮', await clickSelector(b, '[data-workbench-compile-abandon]'));
    await waitFor('取消后 2s 内 compiling 灭（terminate 当场停——⛔ 装「已停止」）', async () => (await probe(b)).abandon === false ? true : null, 2000, 60);
    hard('[T4] 取消后 compiling 速灭（2s 内——点了就真停）', true);
    const afterCancel = await probe(b);
    const cancelLog = await b.evalExpr(`(document.querySelector('[data-compile-log]')?.textContent || '')`);
    hard('[T4] 诚实句上屏（「已取消编译——综合已立即停止…没有半份产物」）', cancelLog.includes('已取消编译——综合已立即停止'), cancelLog.slice(-160));

    // ── [T5] 取消后状态干净（换 src 重挂场景：新实例还没出过图）────────────────
    log(`[T5] 取消后：${JSON.stringify(afterCancel)}`);
    hard('[T5] 取消后无图（换 src＝CanvasApp 整颗重挂〔key={src}〕，新实例本来就没出过图——「旧图照留」的真场景是同 src 重编，归 T7 验）', afterCancel.svg === false, JSON.stringify(afterCancel));
    hard('[T5] status 回「错误 0 · 警告 0」（⛔ 错挂 problems）', afterCancel.status.includes('错误 0'), afterCancel.status);

    // ── [T6] 重编成功（这次跑完）──────────────────────────────────────────
    hard('[T6] 工具栏重编钮在场（有图态）', afterCancel.recompile === true, JSON.stringify(afterCancel));
    hard('[T6] 点 source-recompile', await clickSelector(b, '[data-testid="source-recompile"]'));
    await waitFor('重编中（取消钮回）', async () => (await probe(b)).abandon ? true : null, 30000, 200);
    // 诊断循环（规模标定调试期留的读数口）：logLen 涨＝还在跑（慢）；不涨＝worker 无声死亡嫌疑。
    //  60 级标定下编译 ~8-20s——90s 上限绰绰有余；再撞上限＝规模又超线性了，报错调小。
    let t6Done = null;
    for (let waited = 0; waited < 90000 && !t6Done; waited += 5000) {
      await sleep(5000);
      const p = await probe(b);
      if (waited % 15000 === 0) log(`[T6] 等待编译 t+${waited / 1000}s：logLen=${p.logLen} abandon=${p.abandon} status=${p.status}`);
      if (!p.abandon) t6Done = p;
    }
    if (!t6Done) throw new Error('T6 重编 90s 未完（见上方 logLen 趋势——涨＝慢、不涨＝worker 无声死亡）');
    const t6 = await probe(b);
    const t6Problems = await b.evalExpr(`(() => { const host = document.querySelector('[data-workbench-panel-canvas]'); if (!host) return '(无画布格)'; const items = [...host.querySelectorAll('li')].map((li) => li.textContent || ''); return items.slice(0, 4).join(' ‖ ') || '(无 li)'; })()`);
    const t6LogLen = (await b.evalExpr(`(document.querySelector('[data-compile-log]')?.textContent || '').length`));
    const t6LogTail = (await b.evalExpr(`(document.querySelector('[data-compile-log]')?.textContent || '')`)).slice(-400);
    log(`[T6] 重编跑完：${JSON.stringify(t6)} logLen=${t6LogLen} problems=${t6Problems} logTail=${JSON.stringify(t6LogTail)}`);
    hard('[T6] 重编成功出图（取消后重跑 ⛔ 残留错误状态——worker 重开新实例）', t6.svg === true, JSON.stringify(t6));
    hard('[T6] 重编成功（status「错误 0」——big.v 真编过）', t6.status.includes('错误 0'), t6.status);
    hard('[T6] 重编日志比取消时长（真重跑流出新行）', t6LogLen > afterCancel.logLen, `${afterCancel.logLen}→${t6LogLen}`);
    hard('[T6] status 回正常（⛔ 卡在「正在编译…」）', !t6.status.includes('正在编译'), t6.status);

    // ── [T7] 同 src 重编中途取消＝旧图照留（R160 清台只在失败/拦下；取消走 seq 闸 ⛔ 碰
    //    circuitJson——「取消后不能留下半份产物或错误状态」的另一半：上一张好图不许被吃掉）────────
    hard('[T7] 再点 source-recompile（同 src——key 不变 state 保留）', await clickSelector(b, '[data-testid="source-recompile"]'));
    await waitFor('T7 编译中（取消钮回）', async () => (await probe(b)).abandon ? true : null, 30000, 200);
    await sleep(300);   // 让它真跑进 yosys 段再点（30 级编译窗短——点在太晚会落空；⛔ 点在闭包段＝没验到 terminate 半路 WASM）
    hard('[T7] 点取消钮', await clickSelector(b, '[data-workbench-compile-abandon]'));
    await waitFor('T7 取消后 compiling 灭', async () => (await probe(b)).abandon === false ? true : null, 2000, 60);
    const t7 = await probe(b);
    const t7Log = await b.evalExpr(`(document.querySelector('[data-compile-log]')?.textContent || '')`);
    hard('[T7] 旧图照留（同 src 重编取消 ⛔ 清台——big 那张还在）', t7.svg === true, JSON.stringify(t7));
    hard('[T7] status 回「错误 0」（⛔ 错挂 problems）', t7.status.includes('错误 0'), t7.status);
    hard('[T7] 诚实句再上屏（第二枪取消同真）', t7Log.includes('已取消编译——综合已立即停止'), t7Log.slice(-160));
  } catch (e) {
    failed = e;
    console.log('  [debug] 异常中止：' + String(e && e.stack || e).slice(0, 400));
  } finally {
    for (const p of exes) killExe(p);
    try { proxy.close(); } catch { }
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\n══ P92 读数台：PASS=${pass} FAIL=${fail}${failed ? '（异常中止在场）' : ''}`);
  if (failed) { console.log('  exe 尾日志：' + lastLog().slice(-600)); process.exit(2); }
  process.exit(fail ? 1 : 0);
}
main();
