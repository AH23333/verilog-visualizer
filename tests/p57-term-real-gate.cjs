// P5-7 集成终端·真机生死证（⚠ 真机活闸——**不进 run-all GATES**：会在这台机器上真开 tauri 窗、
// 真起 ConPTY＋真 cmd 群、真 taskkill 杀进程，headless/CI 形⛔ 跑）。
//
// 跑法：先 `cargo build`（debug exe 在 src-tauri/target/debug/），再
// `node tests/p57-term-real-gate.cjs`。vite 1420 缺席时本闸自起、跑完收；已在跑则复用。
//
// 证什么（调度线三块之①——「每条都要在真窗口里跑出来，不能只靠单测」）：
//  [1] 多会话并发：开满 8 颗（TERM_SESSION_CAP），第 9 颗拒 TOO_MANY；每颗各跑 `echo MARK_i`＋
//      `exit i`——输出不串（i 的流里⛔ 有 j 的 MARK）、退出码各归各位（read 的 exitCode===i）。
//  [2] 大输出背压：`for /L` 狂打 ~7.5MB——环形缓冲真封顶（read from 0 的回包 ≤256KB 且 lost
//      段如实留洞）、慢消费者（中途 5s 不读）不炸；全程量 exe RSS／list RPC 延迟／CDP 回环，
//      看「UI 消费跟不上拖死主线程」那条路在不在。
//  [4] SIGINT 走通 pty（缺陷一）：ping -n 999 起后，interrupt 臂停掉它——数秒内 ping 声纹停
//      （Reply 行数不增）＋shell 本体活着＋应答 interrupted:true＋killed 非空；对照组钉死
//      「裸 \x03 字节路⛔ 中断路径」（原始缺陷形状）。
//      ⚠ 机制全灭账（2026-11-07 六连实证）：\x03／win32 VT 序列／WriteConsoleInput 单颗与四键
//      全序／GenerateConsoleCtrlEvent 组 0（误投自己组＝调用方自杀）与组 pid（cmd 组、子组）——
//      ConPTY 客户端在本机收不到控制台控制事件（真控制台 SendKeys 基线正常）⇒ interrupt 只能
//      落到「杀前台子树」（Toolhelp 找 cmd 全后代整树 TerminateProcess）；与真 SIGINT 的语义差
//      （被杀者无清理窗）照实记档，⛔ 包装成真 Ctrl+C。
//  [3] 崩溃与强杀三路径（判据＝零残留——cmd.exe 与 ConPTY 宿主（conhost/OpenConsole）属 exe 的子树一颗不剩）：
//      A 杀掉某会话的 cmd（taskkill /F /PID 子进程）→ read 如实报 exited＋exitCode，close 后
//        ConPTY 宿主也归零；写已死会话的判决照实记录（回报数据，⛔ 发明语义）；
//      B taskkill /F 杀 exe 本体（暴毙）→ Job Object（KILL_ON_JOB_CLOSE）必须整树收；
//      C taskkill 不带 /F（WM_CLOSE＝关窗）→ 优雅链 close_all 收口，同样零残留。
// 三路各起一颗鲜 exe（B/C 杀的就是它）；测试工程 .tmpbuild/term-proj 幂等清建，
// `.vscode/settings.json` 写死 `verilogViz.terminal.enabled: true`（默认关的闸要人亲手开）。
//
// ⚠ 环境事实（2026-11-07 实证，回报在案⛔ 钉语义）：
//   ① 前端终端面板（39d9094）开机会在 ~1.5s 内**自开恰好 2 颗会话**（React StrictMode 双挂赛跑形——
//      两颗真 cmd.exe，挂在 id 1/2 后稳定不涨）；全部 close 后名册稳定为空（⛔ 自动重开）。
//      ⇒ 每颗鲜 exe 起完先走 preflightCleanSlate：等开屏风暴落定 → 全关 → 验证稳定空 2s。
//   ② 页上下文会被**整页重置**（__vv* 全局蒸发）：凶手＝并行前端线在活仓里改码触发的
//      vite full page reload（vite 日志 `page reload src/i18n/en.ts` 与导航时刻逐颗对上），
//      ⛔ 产品缺陷（JS 陷阱零栈＝非 location.* 系列；渲染进程零崩溃）。⇒ ensureArmed 每枪前
//      自检重挂，重置次数照实进读数。
//   ③ vite 会**暴毙**：chokidar 盯上 .tmpbuild 里 WebView2 档案的锁档（Network/Cookies）
//      ⇒ EBUSY 未捕获＝进程整颗死（闸只看见 webview ERR_CONNECTION_REFUSED）。⇒ 自起 vite 留日志
//      ＋boot 前再探活；死在根上是「.tmpbuild 没进 vite watch ignore」——回报在案，闸不替修。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execSync, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'term-proj');
const CDP = '9337';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);

let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); }
};

async function waitFor(label, fn, timeout = 60000, stepMs = 1200) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

// ── 进程树快照：cmd.exe／ConPTY 宿主的（pid, ppid, name）（tasklist 没 ppid，走 CIM）。
// ⚠ ConPTY 宿主的名字要两个都认（2026-11-07 真机实证）：Win11＝**conhost.exe**（父＝本 exe），
//   OpenConsole.exe 是 Windows Terminal 自家那套（父＝WindowsTerminal.exe——拿它当尺＝空尺假绿，
//   首跑就是这么被抓的）。父链过滤（childrenOf）是本尊判据，名字只是族谱。──
function procs() {
  try {
    const out = execSync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'cmd.exe\' OR Name=\'conhost.exe\' OR Name=\'OpenConsole.exe\'\\" | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"',
      { encoding: 'utf8', windowsHide: true });
    const j = JSON.parse(out || '[]');
    return Array.isArray(j) ? j : [j];
  } catch { return []; }
}
const childrenOf = (pid) => procs().filter((p) => p.ParentProcessId === pid);
const isHost = (name) => name === 'conhost.exe' || name === 'OpenConsole.exe';
const alivePids = (pids) => { const all = new Set(procs().map((p) => p.ProcessId)); return pids.filter((p) => all.has(p)); };
function rssOf(pid) {
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64" 2>$null`, { encoding: 'utf8', windowsHide: true });
    return Number(out.trim()) || 0;
  } catch { return 0; }
}

// ── CDP：连真 WebView2，页内求值（dt-jobobject-real.probe 同款）＋Page 导航事件（页重置的时刻证人）──
// reload 陷阱源（模块级——两份用：addScript 给未来文档＋bootExe 给当前文档就地补；首跑只装了
// 未来文档，boot 页裸奔＝reset#1 的凶手从没被尺子罩住过）。换法：包 Location.prototype 三颗方法，
// 谁调先把栈写进 localStorage（导航抹 window 全局，localStorage 活得过去，下一任文档的 arm() 捞起）。
const RELOAD_TRAP_SRC = `(() => {
  try {
    const proto = Object.getPrototypeOf(window.location);
    for (const name of ['reload', 'assign', 'replace']) {
      const orig = proto[name];
      if (typeof orig !== 'function') continue;
      if (orig.__vvTrapped) continue;
      const wrapped = function (...a) {
        try { localStorage.setItem('__vvReloadStack', name + ' @ ' + (new Error('trap').stack || '').slice(0, 1500)); } catch {}
        return orig.apply(this, a);
      };
      wrapped.__vvTrapped = true;
      Object.defineProperty(proto, name, { configurable: true, writable: true, value: wrapped });
    }
    return 'armed';
  } catch (e) { return 'trap-failed:' + String(e).slice(0, 120); }
})()`;
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    const navs = [];
    ws.onopen = async () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
        if (m.method === 'Page.frameNavigated') navs.push({ t: Date.now(), url: String(m.params?.frame?.url || '').slice(0, 70) });
        if (m.method === 'Inspector.targetCrashed') navs.push({ t: Date.now(), url: '!!TARGET_CRASHED（渲染进程真死了）' });
      };
      const send = (method, params) => new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { res, rej });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); }
      });
      // ⚠ 断线即炸（2026-11-07 实证：emit 风暴把宿主拖死后 CDP 静默断，挂起的 evalExpr 承诺
      //   永远不结算＝整闸假死 8 分钟——断线必须让所有在途枪当场失败，闸要活着念出死因）
      ws.onclose = () => {
        for (const [, p] of pending) p.rej(new Error('CDP 断线（宿主进程死了？——页没了，闸照实停）'));
        pending.clear();
      };
      ws.onerror = () => {
        for (const [, p] of pending) p.rej(new Error('CDP 错误（宿主进程死了？）'));
        pending.clear();
      };
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 220));
        return r.result?.result?.value;
      };
      try {
        await send('Page.enable', {});
        await send('Inspector.enable', {});
        // reload 陷阱（2026-11-07：页在闸门中途自发整页导航——谁按的 reload 要当场指认）。
        // ⚠ 错误⛔ 再吞（首跑 `try{}catch{}` 把它装没装上一起吞了＝指认全哑还以为是原生侧）。
        const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: RELOAD_TRAP_SRC });
        if (r.error) console.log('  ⚠ addScriptToEvaluateOnNewDocument 被拒：' + JSON.stringify(r.error).slice(0, 160));
      } catch (e) {
        console.log('  ⚠ 陷阱/CDP 域装载异常：' + String(e && e.message || e).slice(0, 160));
      }
      resolve({ evalExpr, navs });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

// ── 页内武装：应答分发＋term 事件计数＋武装标记。⚠ 页上下文会被重置（run#4 实证：洪水中
// __vvTermEv 整颗蒸发——vite HMR／面板重挂／渲染进程崩都可能），所以**每次 RPC 前先 ensureArmed**：
// 重置本身计数上报（那是读数，⛔ 装没看见），重挂后 RPC 照走。
const ARM_MARK = 'p57-arm-v1';
let resetCount = 0;
async function arm(evalExpr) {
  await evalExpr(`(() => {
    window.__vvPend = {};
    window.__vvTermEv = { data: 0, exit: 0, suppressed: 0 };
    window.__vvArm = ${JSON.stringify(ARM_MARK)};
    window.__TAURI__.event.listen('vvh-message', (e) => {
      const p = e.payload;
      if (p && p.vvh === 'res' && window.__vvPend[p.id]) { window.__vvPend[p.id](p); delete window.__vvPend[p.id]; }
      if (p && p.vvh === 'push' && p.op === 'term-data') { window.__vvTermEv.data++; window.__vvTermEv.suppressed += (p.suppressed || 0); }
      if (p && p.vvh === 'push' && p.op === 'term-exit') window.__vvTermEv.exit++;
    });
    return true;
  })()`);
  // 陷阱栈捞取独立成枪＋全守（about:blank／chrome-error 的 localStorage 是禁读的——
  // SecurityError 一抛整闸陪葬，上一跑就是这么炸的；栈读不到只少一句指认，⛔ 赔上武装）
  const stack = await evalExpr(`(() => { try { const s = localStorage.getItem('__vvReloadStack') || ''; localStorage.removeItem('__vvReloadStack'); return s; } catch { return ''; } })()`).catch(() => '');
  await evalExpr(`window.__vvLastReloadStack = ${JSON.stringify(stack)}; true`).catch(() => { });
}
async function ensureArmed(evalExpr, tag) {
  const cur = await evalExpr(`window.__vvArm || ''`).catch(() => '');
  if (cur !== ARM_MARK) {
    resetCount++;
    const stack = await evalExpr(`window.__vvLastReloadStack || ''`).catch(() => '');
    log(`${tag} ⚠ 页上下文被重置（第 ${resetCount} 次——重挂应答分发；这本身照实进读数，⛔ 装没看见）`);
    log(`${tag}   reload 指认：${stack ? String(stack).slice(0, 500) : '⛔ JS 栈（原生侧 reload／location.href 直赋／渲染进程崩后重建）'}`);
    await arm(evalExpr);
  }
}
/** 事件计数（重置容忍）：重挂后计数从 0 再起——读数是**下界**，重置颗数随汇总照实报。 */
async function termEvents(evalExpr) {
  await ensureArmed(evalExpr, 'termEvents');
  return evalExpr(`window.__vvTermEv.data`).catch(() => -1);
}
/** suppressed 累计（指挥定案②的显式标记——>0＝节流合并真在干活，⛔ 装饰字段）。 */
async function termSupp(evalExpr) {
  await ensureArmed(evalExpr, 'termSupp');
  return evalExpr(`window.__vvTermEv.suppressed`).catch(() => -1);
}

// ── 真 exe 起停（cwd＝测试工程＝LaunchedWith，⛔ 弹选目录框）──
const exes = [];
const wv2s = [];
let bootN = 0;
async function bootExe() {
  bootN += 1;
  const profile = path.join(os.tmpdir(), `vv-term-wv2-${process.pid}-${bootN}`);
  wv2s.push(profile);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`,
      WEBVIEW2_USER_DATA_FOLDER: profile,
    },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  exes.push(proc);
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });
  const page = await waitFor('CDP app.html 页', async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
    return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  }, 90000, 2000);
  const { evalExpr, navs } = await connectWs(page);
  // __TAURI__ 桥在窗里真挂上（⛔ 拿「页开了」当「桥通了」；败了把页的位置照实报——
  // 2026-11-07 首跑实证：自起的 vite 早夭 ⇒ webview 停在 about:blank／chrome-error（ERR_CONNECTION_REFUSED），
  // 桥上不来与「页没导航」两副脸差一句话，闸自己要说清是哪副）
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`);
    if (ok) return true;
    const href = await evalExpr(`location.href`).catch(() => '?');
    if (/chrome-error|ERR_/.test(String(href))) throw new Error('webview 导航被拒（vite 早夭？）：' + href);
    return null;
  }, 30000, 800);
  // 当前（boot）文档就地补陷阱（addScript 只管未来文档——boot 页不补＝reset#1 的凶手照不住）
  const trapNow = await evalExpr(RELOAD_TRAP_SRC).catch((e) => 'trap-eval-failed:' + String(e).slice(0, 80));
  if (trapNow !== 'armed') log(`  ⚠ 当前页陷阱没装上：${JSON.stringify(trapNow)}（reset#1 的指认会哑）`);
  // 页内武装（应答分发＋事件计数＋武装标记；重置会被 ensureArmed 计数并重挂）
  await arm(evalExpr);
  return { proc, evalExpr, navs, getLog: () => exeLog };
}
const killExe = (proc, force) => {
  try { execFileSync('taskkill', force ? ['/F', '/PID', String(proc.pid)] : ['/PID', String(proc.pid)], { stdio: 'pipe' }); return true; }
  catch { return false; }
};

// ── RPC 直发（vvh_request 一枪一回；termControl 一颗臂全收 op 分派）──
let rpcSeq = 0;
async function rpc(evalExpr, method, args, timeoutMs = 20000) {
  await ensureArmed(evalExpr, 'rpc');
  rpcSeq += 1;
  const id = `p57-${rpcSeq}`;
  const expr = `(async () => await new Promise((resolve) => {
    const to = setTimeout(() => resolve({ __timeout: true }), ${timeoutMs});
    window.__vvPend[${JSON.stringify(id)}] = (p) => { clearTimeout(to); resolve(p); };
    window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: ${JSON.stringify(method)}, args: ${JSON.stringify(args)} }) });
  }))()`;
  return evalExpr(expr);
}
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const unb64 = (s) => Buffer.from(String(s || ''), 'base64').toString('utf8');
const openTerm = (ev, cols, rows) => rpc(ev, 'termControl', { op: 'open', cols, rows });
const writeTerm = (ev, id, text) => rpc(ev, 'termControl', { op: 'write', id, data: b64(text) });
const readTerm = async (ev, id, since) => {
  const r = await rpc(ev, 'termControl', { op: 'read', id, since });
  if (r && r.ok) r.text = unb64(r.data && r.data.data !== undefined ? r.data.data : r.data);   // data 字段本名 data
  return r;
};
const closeTerm = (ev, id) => rpc(ev, 'termControl', { op: 'close', id });

/** 开机风暴清场＋基线实测（面板自开会话——档头环境事实①）：
 *  等名册涨势落定（两拍同数）→ 全关 → 稳定空 2s（回潮再来一轮，至多两轮）。
 *  ⚠ ⛔ 钉「起跑必空」：面板的自开时刻随页速漂移（boot+1.5s～+3s 都见过），重开也可能——
 *  交回的是**实测基线**（此刻名册里还有几颗），各腿按基线读数，⛔ 假设。 */
async function preflightCleanSlate(evalExpr, tag) {
  for (let round = 1; round <= 2; round++) {
    let last = -1;
    for (let i = 0; i < 12; i++) {   // 至多 ~12s 等开屏风暴落定
      const r = await rpc(evalExpr, 'termControl', { op: 'list' });
      const n = ((r && r.ok && r.data.sessions) || []).length;
      if (n === last) break;         // 两拍同数＝落定
      last = n;
      await sleep(1200);
    }
    const l0 = await rpc(evalExpr, 'termControl', { op: 'list' });
    const ss0 = (l0 && l0.ok && l0.data.sessions) || [];
    if (ss0.length) log(`${tag} 清场：名册现读 ${ss0.length} 颗（id=${ss0.map((s) => s.id).join(',')}）——全关`);
    for (const s of ss0) await closeTerm(evalExpr, s.id);
    let regrew = false;
    for (let i = 0; i < 4; i++) {    // 稳定空 2s（重开潮当场看见）
      const r = await rpc(evalExpr, 'termControl', { op: 'list' });
      const cur = (r && r.ok && r.data.sessions) || [];
      if (cur.length) { regrew = true; log(`${tag} ⚠ 清场后又长出 ${cur.length} 颗（面板重开——第 ${round} 轮）`); }
      await sleep(500);
    }
    if (!regrew) break;
  }
  const fin = await rpc(evalExpr, 'termControl', { op: 'list' });
  const base = ((fin && fin.ok && fin.data.sessions) || []).length;
  if (base) log(`${tag} ⚠ 基线非零＝${base}（面板赖着不走——各腿按实测基线读数，帽的证明照跑）`);
  return base;
}

(async () => {
  if (!fs.existsSync(EXE)) { console.log('  FAIL 闸炸 :: debug exe 不在（先 cargo build）: ' + EXE); process.exit(1); }

  // 测试工程：闸开（terminal.enabled:true＝默认关要人亲手开）＋一颗源码档装点门面。
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(path.join(PROJ, '.vscode'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, '.vscode', 'settings.json'), '{"verilogViz":{"terminal":{"enabled":true}}}\n');
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');

  // vite 1420：缺席才起（strictPort——被占＝那颗伺服在场，复用）。自起的子进程要留日志
  // （首跑实证它能早夭：闸只看见「webview ERR_CONNECTION_REFUSED」——没这行日志两头猜）。
  let viteChild = null, viteLog = '';
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) {
    viteChild = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '1420', '--strictPort'],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    viteChild.stdout.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
    viteChild.stderr.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
    await waitFor('vite 起服', async () => (await fetch(VITE).catch(() => null))?.ok, 60000, 1000);
    // 起完再探一口气：boot 前它还活着（早夭的那两秒正是导航那一刻）
    await waitFor('vite 活着', async () => (viteChild.exitCode === null) && (await fetch(VITE).catch(() => null))?.ok, 15000, 500);
  }
  log(`前置：工程=${PROJ}｜vite=${viteUp ? '复用' : '自起'}｜exe=${path.basename(EXE)}`);

  let navs = [];   // 页导航证人（try/catch 两路都能念）
  try {
    // ══════════ 起 exe #1：[1] 并发 8 会话 ＋ [2] 大输出背压 ＋ [3]A 杀 cmd ══════════
    const boot1 = await bootExe();
    const { proc, evalExpr } = boot1;
    navs = boot1.navs;
    log(`exe #1 起：pid=${proc.pid}`);

    // ── [1] 多会话并发（基线相对——面板自开数随页速漂移，帽与并发证明照实测基线读）──
    const baseline = await preflightCleanSlate(evalExpr, '[1]');
    const room = 8 - baseline;
    hard('[1] 帽内余量 ≥6（面板吃掉 ≤2＝它守不守规矩的读数；>2＝面板贪婪上报）', room >= 6, `baseline=${baseline}`);
    const sessions = [];
    let capReject = null;
    for (let i = 0; i < room + 1; i++) {   // 开到撞帽为止——帽的证明＝「第 8+1 颗被拒」照实
      const r = await openTerm(evalExpr, 80, 24);
      if (r && r.ok && r.data && typeof r.data.id === 'number') {
        sessions.push({ id: r.data.id, pid: r.data.pid, mark: `MARK_${i}_Q7Z`, text: '' });
        continue;
      }
      capReject = r;
      break;
    }
    const N = sessions.length;
    log(`[1] 实测基线 ${baseline}＋开成 ${N} 颗（id=[${sessions.map((s) => s.id).join(',')}]）——撞帽回包照实记`);
    hard(`[1] 开满余量 ${room} 颗（少一颗＝有人在名册里偷位）`, N === room, `N=${N} room=${room} baseline=${baseline}`);
    hard('[1] 撞帽拒单正好落在 8（TERM_SESSION_CAP——基线＋开成＝8 颗整）',
      !!(capReject && capReject.ok === false && String(capReject.code || capReject.error || '').includes('TOO_MANY')) && baseline + N === 8,
      `baseline=${baseline} N=${N} reject=${JSON.stringify(capReject).slice(0, 140)}`);
    hard('[1] 会话 id 单调递增（名册只涨不收回头的）', sessions.every((s, i) => i === 0 || s.id > sessions[i - 1].id),
      sessions.map((s) => s.id).join(','));
    const pids = sessions.map((s) => s.pid);
    hard('[1] 会话 pid 两两不同', new Set(pids).size === N, JSON.stringify(pids));
    // 正控：名册报的 cmd pid 必须真是 exe 的子进程（CIM 父链对得上——残余判据的同一颗尺）
    const kids1 = childrenOf(proc.pid);
    hard('[1] 会话 cmd 真是 exe 的子进程（CIM 父链正控）', pids.every((p) => kids1.some((k) => k.ProcessId === p && k.Name === 'cmd.exe')),
      'children=' + JSON.stringify(kids1));
    const hosts = kids1.filter((k) => isHost(k.Name)).length;
    log(`[1] 正控读数：ConPTY 宿主（conhost/OpenConsole）属 exe 的子树现读 ${hosts} 颗（>0＝残余判据的尺不是空尺）`);
    hard('[1] ConPTY 宿主父链过滤尺非空（⛔ 拿空尺当零残留）', hosts >= 1, 'children=' + JSON.stringify(kids1));

    // 各跑各的：echo MARK_i＋exit i（一发写入两个动作——退出码各归各位的正主）
    for (let i = 0; i < N; i++) {
      const w = await writeTerm(evalExpr, sessions[i].id, `echo ${sessions[i].mark} && exit ${i}\r\n`);
      if (!(w && w.ok)) hard(`[1] write#${i} 成功`, false, JSON.stringify(w).slice(0, 120));
    }
    // 收流：每颗游标自跟，等 MARK_i 出现＋exited 落位
    for (let i = 0; i < N; i++) {
      const s = sessions[i];
      const final = await waitFor(`term#${s.id} 回显 ${s.mark}＋退场`, async () => {
        const r = await readTerm(evalExpr, s.id, 0);
        if (!r || !r.ok) return null;
        s.text = r.text || '';
        const d = r.data || {};
        if (s.text.includes(s.mark) && d.exited === true) return r;
        return null;
      }, 30000, 900);
      const d = final.data || {};
      hard(`[1] 会话#${i} 读到自己的 MARK`, s.text.includes(s.mark), s.text.slice(-120));
      hard(`[1] 会话#${i} 退出码各归各位（exitCode===${i}）`, d.exited === true && d.exitCode === i,
        `exitCode=${JSON.stringify(d.exitCode)} exited=${JSON.stringify(d.exited)}`);
    }
    // 不串：i 的流里⛔ 有 j 的 MARK
    for (let i = 0; i < N; i++) {
      const foreign = sessions.filter((_, j) => j !== i).map((s) => s.mark).filter((m) => sessions[i].text.includes(m));
      hard(`[1] 会话#${i} 输出不串（零他者 MARK）`, foreign.length === 0, 'foreign=' + JSON.stringify(foreign));
    }
    for (const s of sessions) await closeTerm(evalExpr, s.id);

    // ── [4] SIGINT 走通 pty（缺陷一：合成 Ctrl+C／\x03 两路都断不了 ping -n 999——
    //   判据＝interrupt 臂发出后数秒内 ping 真退场，exitCode 在场。⚠ 排在洪水腿之前：
    //   洪水腿在真消费者面前能把宿主拖死（emit 队列无界实证）——证明按脆性升序走，
    //   ⛔ 让一条会炸死宿主的腿挡在别的独立证明前面）─────────────────────
    const pingS = await openTerm(evalExpr, 80, 24);
    hard('[4] ping 会话开成', !!(pingS && pingS.ok), JSON.stringify(pingS).slice(0, 120));
    const pid4 = pingS.data.id;
    await writeTerm(evalExpr, pid4, 'ping -n 999 127.0.0.1\r\n');
    await waitFor('ping 起跑回显', async () => {
      const r = await readTerm(evalExpr, pid4, 0);
      return r && r.ok && (/Pinging|Reply from|来自|回复自/i.test(r.text || '')) ? r : null;
    }, 20000, 800);
    // 历史证据（对照组）：裸 \x03 字节进 ConPTY 输入管**不产生** CTRL_C_EVENT——
    // 这路不通是缺陷一的原始形状；interrupt 臂落地后这路**照旧**不通（⛔ 把 \x03 当中断路径教），钉死。
    // 判据＝声纹涨（Reply 行数还在涨＝ping 活着）；⛔ 只看 exited（那是 cmd 的死活，跟 ping 无关）。
    const replyN0 = (t) => (String(t).match(/Reply from|的回复/g) || []).length;
    const beforeX03 = await readTerm(evalExpr, pid4, 0);
    const nX0 = replyN0(beforeX03.text || '');
    await writeTerm(evalExpr, pid4, '\x03');
    await sleep(6000);
    const afterX03 = await readTerm(evalExpr, pid4, 0);
    const nX1 = replyN0(afterX03.text || '');
    hard('[4] 对照：裸 \\x03 写入 6s 后 ping 声纹照涨（字节路⛔ 中断路径——原始缺陷的定格）',
      nX1 > nX0, `Reply ${nX0}→${nX1}`);
    // 正主：interrupt 臂（六连实证事件路全灭 ⇒ 杀前台子树兑现「停掉当前命令」——ping 死、
    // cmd 活＝提示符照回；判据从「会话 exited」改成**声纹**：ping 的 Reply 行数不再涨＋
    // 应答 interrupted:true＋killed 非空；⛔ 拿 cmd 的 exitCode 当判据——cmd 本来就该活着）
    const tInt = Date.now();
    const ir = await rpc(evalExpr, 'termControl', { op: 'interrupt', id: pid4 });
    hard('[4] interrupt 臂应答（op 在册且发成、interrupted:true、killed 非空）',
      !!(ir && ir.ok && ir.data && ir.data.interrupted === true && Array.isArray(ir.data.killed) && ir.data.killed.length > 0),
      JSON.stringify(ir).slice(0, 200));
    // 声纹：interrupt 前的 Reply 水位 vs 之后 4s——停涨＝ping 真被停（中英 locale 双词）
    const replyN = (t) => (String(t).match(/Reply from|的回复/g) || []).length;
    const beforeInt = await readTerm(evalExpr, pid4, 0);
    const nBefore = replyN(beforeInt.text || '');
    await sleep(4000);
    const afterInt = await readTerm(evalExpr, pid4, 0);
    const nAfter = replyN(afterInt.text || '');
    const diedMs = Date.now() - tInt;
    hard('[4] interrupt 后 ping 声纹 4s 内停涨（Reply 行数不增＝那颗命令真被停掉）',
      nAfter <= nBefore, `Reply ${nBefore}→${nAfter}`);
    hard('[4] shell 本体活着（exited:false——interrupt ⛔ 连 shell 一起杀）',
      (afterInt.data || {}).exited !== true, `exited=${JSON.stringify((afterInt.data || {}).exited)}`);
    log(`[4] 读数：interrupt → ping 声纹停（${diedMs}ms 窗）｜killed=${JSON.stringify(ir.data && ir.data.killed)}｜Reply ${nBefore}→${nAfter}`);
    await closeTerm(evalExpr, pid4);

    // ── [2] 大输出背压 ────────────────────────────────────────────────
    const rssBase = rssOf(proc.pid);
    const flood = await openTerm(evalExpr, 80, 24);
    hard('[2] flood 会话开成', !!(flood && flood.ok), JSON.stringify(flood).slice(0, 120));
    const fid = flood.data.id;
    const evBefore = await termEvents(evalExpr);
    const suppBefore = await termSupp(evalExpr);
    // 宿主侧权威尺起点（页重置会擦页内计数——emitted/supTotal 长在宿主，list 现读）
    const ls0 = await rpc(evalExpr, 'termControl', { op: 'list' });
    const f0 = ((ls0 && ls0.ok && ls0.data.sessions) || []).find((s) => s.id === fid) || {};
    const floodT0 = Date.now();
    await writeTerm(evalExpr, fid, 'for /L %i in (1,1,120000) do @echo FLOOD-%i-0123456789abcdef0123456789abcdef0123456789\r\n');

    // 前 1/3 跟读（消费者跟得上），中段停 5s（消费跟不上），后段补拉——环形帽＋lost 洞的正主
    let cursor = 0, totalSeen = 0, midLat = -1, midCdpLat = -1, rssMid = 0, paused = false, floodDone = false, lastText = '', jam = 0;
    const dlFlood = Date.now() + 150000;
    while (Date.now() < dlFlood && !floodDone) {
      const r = await readTerm(evalExpr, fid, cursor);
      // 熔断（2026-11-07 实证：真消费者在场时 emit 无界队列能把宿主拖死——连 3 枪超时＝
      // 事件环死锁，中止腿照实记；宿主死了后面 B/C 腿还要在鲜 exe 上走，⛔ 陪绑）
      if (r && r.__timeout) {
        jam++;
        if (jam >= 3) { log('[2] ⚠ 事件环死锁（连 3 枪 RPC 超时——宿主拖死实证，emit 无界队列回报在案）——中止洪水腿'); break; }
        continue;
      }
      jam = 0;
      if (r && r.ok) {
        const d = r.data || {};
        cursor = d.to;
        totalSeen = Math.max(totalSeen, d.to);
        lastText = (lastText + (r.text || '')).slice(-4000);
        if ((r.text || '').includes('FLOOD-119999') || lastText.includes('FLOOD-119999')) floodDone = true;
      }
      if (!paused && totalSeen > 1024 * 1024) {
        paused = true;
        // 消费跟不上那一拍：先量一发 list RPC 与 CDP 回环延迟，再真停 5s 不读
        const tL = Date.now();
        await rpc(evalExpr, 'termControl', { op: 'list' });
        midLat = Date.now() - tL;
        const tC = Date.now();
        await evalExpr('1+1');
        midCdpLat = Date.now() - tC;
        rssMid = rssOf(proc.pid);
        log(`[2] 洪水中段：已见 ${totalSeen}B｜list RPC ${midLat}ms｜CDP 回环 ${midCdpLat}ms｜exe RSS ${(rssMid / 1048576).toFixed(1)}MB｜停读 5s…`);
        await sleep(5000);
      } else {
        await sleep(600);
      }
    }
    hard('[2] 洪水真打过 1MB（flood 没跑起来＝后面全是无效证明）', totalSeen > 1024 * 1024, `totalSeen=${totalSeen}`);
    // 慢消费者补拉：从中段那颗旧游标读——丢过的那段必须留洞（⛔ 静默丢）
    const stale = await readTerm(evalExpr, fid, 0);
    const staleBytes = Buffer.from(String((stale.data || {}).data || ''), 'base64').length;
    const lost = (stale.data || {}).lost;
    hard('[2] 环形真封顶：read from 0 的回包 ≤256KB', staleBytes <= 256 * 1024, `bytes=${staleBytes}`);
    hard('[2] 丢过如实留洞（lost 段在场且 from=0）', !!(lost && lost.from === 0 && lost.to > 1024 * 1024), 'lost=' + JSON.stringify(lost));
    hard('[2] 尾部见 FLOOD-119999（flood 完整跑完）', floodDone || unb64((stale.data || {}).data).includes('FLOOD-119999'),
      'tail=' + unb64((stale.data || {}).data).slice(-100));
    hard('[2] 洪水中 list RPC ⛔ 被拖死（<5s——真数照报）', midLat >= 0 && midLat < 5000, `midLat=${midLat}ms`);
    const rssAfter = rssOf(proc.pid);
    const evAfter = await termEvents(evalExpr);
    const suppAfter = await termSupp(evalExpr);
    const growthMB = (rssAfter - rssBase) / 1048576;
    // 指挥定案②（emit 必须有界＋显式标记）：50ms 窗每会话至多一颗 ⇒ 帽 20/s＋余量 25。
    // 判据走**宿主侧权威尺**（list 的 emitted/supTotal）——突变跑实证页内计数被页重置擦成 0.0/s
    // 假绿（3 次重置）；页内数照进读数（端到端信息位），⛔ 当判据。
    const floodS = Math.max((Date.now() - floodT0) / 1000, 1);
    const evN = Math.max(evAfter - evBefore, 0), suppN = Math.max(suppAfter - suppBefore, 0);
    const ls1 = await rpc(evalExpr, 'termControl', { op: 'list' });
    const f1 = ((ls1 && ls1.ok && ls1.data.sessions) || []).find((s) => s.id === fid) || {};
    const hostEmitted = (f1.emitted || 0) - (f0.emitted || 0), hostSupp = (f1.supTotal || 0) - (f0.supTotal || 0);
    log(`[2] 读数：exe RSS ${(rssBase / 1048576).toFixed(1)}→${(rssAfter / 1048576).toFixed(1)}MB（Δ${growthMB.toFixed(1)}MB）｜宿主 emitted ${f0.emitted}→${f1.emitted}（${(hostEmitted / floodS).toFixed(1)}/s）｜supTotal ${f0.supTotal}→${f1.supTotal}｜页内事件 ≥${evN} 颗＋suppressed ≥${suppN}（重置 ${resetCount} 次＝下界）｜lost.to=${lost && lost.to}｜回包 ${staleBytes}B`);
    hard('[2] 事件频率有帽（宿主权威尺 ≤25/s——指挥定案② emit 有界；旧形无界 ≥8 万颗/场拖死宿主）',
      hostEmitted / floodS <= 25, `${(hostEmitted / floodS).toFixed(1)}/s（emitted ${f0.emitted}→${f1.emitted}，${floodS.toFixed(0)}s）`);
    hard('[2] 合并标记真实发生（宿主 supTotal >0＝节流真在干活，⛔ 装饰字段）', hostSupp > 0, `supTotal ${f0.supTotal}→${f1.supTotal}`);
    hard('[2] exe RSS 增长有界（<400MB——环形 256KB＋信号形事件，真数照报）', growthMB < 400, `Δ=${growthMB.toFixed(1)}MB`);
    // 收 flood（可能还在打——关断中道＝TerminateProcess＋ClosePseudoConsole 的有序收尾）
    const c = await closeTerm(evalExpr, fid);
    hard('[2] 洪水中道 close 干净（杀进程在先、ClosePseudoConsole 在后）', !!(c && c.ok), JSON.stringify(c).slice(0, 120));

    // ── [3]A 杀掉某会话的 cmd（外部 taskkill /F）──────────────────────
    // ⚠ 残余判据必须**逐会话跟踪宿主 pid**（2026-11-07 实证）：页重置后面板重挂会自开它自己的
    //   会话——「属 exe 的子树归零」被面板的活会话污染成恒红。正主＝open 前后快照差（这颗会话
    //   新生的 conhost pid 集），close 后只看**这一集**死没死；面板的活件照实单列（信息位）。
    const kidsBeforeVictim = new Set(childrenOf(proc.pid).map((k) => k.ProcessId));
    const victim = await openTerm(evalExpr, 80, 24);
    hard('[3]A 待宰会话开成', !!(victim && victim.ok), JSON.stringify(victim).slice(0, 120));
    const vid = victim.data.id, vpid = victim.data.pid;
    await writeTerm(evalExpr, vid, 'echo ALIVE_BEFORE_KILL\r\n');
    await waitFor(`term#${vid} 活着的回显`, async () => {
      const r = await readTerm(evalExpr, vid, 0);
      return r && r.ok && (r.text || '').includes('ALIVE_BEFORE_KILL') ? r : null;
    }, 20000, 800);
    // 宿主集＝杀前一刻的快照差（晚生的 conhost 也入网；900ms 落位窗那版漏过它）
    const victimHosts = childrenOf(proc.pid).filter((k) => !kidsBeforeVictim.has(k.ProcessId) && isHost(k.Name)).map((k) => k.ProcessId);
    log(`[3]A 跟踪：会话#${vid}（cmd ${vpid}）的宿主集＝${JSON.stringify(victimHosts)}`);
    hard('[3]A 宿主跟踪尺非空（open 前后快照差⛔ 空——否则残余判据是空尺）', victimHosts.length >= 1, '快照差空');
    execFileSync('taskkill', ['/F', '/PID', String(vpid)], { stdio: 'pipe' });
    log(`[3]A cmd pid=${vpid} 已被外部 taskkill /F`);
    const died = await waitFor(`term#${vid} 如实报 exited`, async () => {
      const r = await readTerm(evalExpr, vid, 0);
      if (r && r.ok && (r.data || {}).exited === true) return r;
      return null;
    }, 20000, 900);
    const dd = died.data || {};
    hard('[3]A cmd 被杀后 read 如实报 exited:true＋exitCode 在场', dd.exited === true && typeof dd.exitCode === 'number',
      `exited=${JSON.stringify(dd.exited)} exitCode=${JSON.stringify(dd.exitCode)}`);
    // 写已死会话＝指挥定案③钉死：回 ok accepted＝撒谎（写进死管被静默吞）⇒ 必须明确错误码，
    // 前端照它念「这个终端已经退出了，请新建」。（旧形现读 ok accepted=12——红在案。）
    const wDead = await writeTerm(evalExpr, vid, 'echo GHOST\r\n');
    hard('[3]A 写已死会话如实拒 NOT_FOUND（指挥定案③——⛔ 回 ok 撒谎）',
      !!(wDead && wDead.ok === false && String(wDead.code || wDead.error || '').includes('NOT_FOUND')),
      JSON.stringify(wDead).slice(0, 200));
    const cV = await closeTerm(evalExpr, vid);
    hard('[3]A close 已死会话干净', !!(cV && cV.ok), JSON.stringify(cV).slice(0, 120));
    // close（ClosePseudoConsole）之后：**这颗会话的宿主集**必须归零。
    // ⚠ 给 15s 消散窗（2026-11-07 实证：cmd 被**外部**杀掉时，ClosePseudoConsole 收掉 PTY 宿主，
    //   另一颗 conhost **不随 close 同步死**（15s 窗内仍在＝真残余尸，回报在案）；面板的活会话
    //   ⛔ 进这颗判据（人家还活着——那是面板的，不是尸）。
    let leftA = victimHosts.filter((p) => alivePids([p]).length > 0);
    const graceT0 = Date.now();
    while (leftA.length && Date.now() - graceT0 < 15000) { await sleep(500); leftA = victimHosts.filter((p) => alivePids([p]).length > 0); }
    const graceMs = Date.now() - graceT0;
    hard('[3]A close 后 15s 内这颗会话的宿主集归零', leftA.length === 0,
      `宿主集没死=${JSON.stringify(leftA)}（看了 ${graceMs}ms 还在＝真残余尸）`);
    if (leftA.length === 0 && graceMs > 500) log(`[3]A 读数：第二颗 conhost 滞后 ${graceMs}ms 自灭（不随 close 同步——慢消散记档，⛔ 钉语义）`);
    if (leftA.length) log(`[3]A ⚠ 真残余：会话#${vid} 的宿主 ${JSON.stringify(leftA)}（close 15s 后仍在——回报在案）`);
    // 信息位：exe 子树里**别的**活件（面板自开的会话等——不是本会话的尸，照实单列⛔ 混判）
    const others = childrenOf(proc.pid).filter((k) => !victimHosts.includes(k.ProcessId) && k.ProcessId !== vpid);
    if (others.length) log(`[3]A 信息位：面板/别家活件 ${JSON.stringify(others)}（⛔ 进残余判据）`);

    await killExe(proc, true);
    await sleep(1500);

    // ══════════ exe #2：[3]B 暴毙（taskkill /F 杀 exe）→ Job 整树收 ══════════
    {
      const b = await bootExe();
      await preflightCleanSlate(b.evalExpr, '[3]B');
      const bKids0 = [];
      for (let i = 0; i < 3; i++) {
        const r = await openTerm(b.evalExpr, 80, 24);
        if (r && r.ok) bKids0.push(r.data.pid);
      }
      await sleep(1200);   // ConPTY 宿主属树落位窗
      const tree = childrenOf(b.proc.pid);
      const snapPids = [...new Set([...bKids0, ...tree.map((k) => k.ProcessId)])];
      log(`[3]B 就绪：exe pid=${b.proc.pid}｜在册 cmd ${bKids0.length} 颗｜子树快照 ${snapPids.length} 颗（含 ConPTY 宿主）`);
      hard('[3]B 杀前子树非空（正控：残余判据不是空尺）', snapPids.length >= 4, JSON.stringify(tree));
      await killExe(b.proc, true);
      await sleep(3000);
      const left = alivePids(snapPids);
      hard('[3]B exe 暴毙 3s 后：cmd＋ConPTY 宿主整树零残留（Job KILL_ON_JOB_CLOSE）', left.length === 0,
        'left=' + JSON.stringify(left) + ' snap=' + JSON.stringify(snapPids));
    }

    // ══════════ exe #3：[3]C 关窗（WM_CLOSE）→ 优雅链 close_all 收口 ══════════
    {
      const c2 = await bootExe();
      await preflightCleanSlate(c2.evalExpr, '[3]C');
      const cKids0 = [];
      for (let i = 0; i < 2; i++) {
        const r = await openTerm(c2.evalExpr, 80, 24);
        if (r && r.ok) cKids0.push(r.data.pid);
      }
      await sleep(1200);
      const tree = childrenOf(c2.proc.pid);
      const snapPids = [...new Set([...cKids0, ...tree.map((k) => k.ProcessId)])];
      log(`[3]C 就绪：exe pid=${c2.proc.pid}｜子树快照 ${snapPids.length} 颗`);
      hard('[3]C 杀前子树非空（正控）', snapPids.length >= 3, JSON.stringify(tree));
      await killExe(c2.proc, false);   // 不带 /F＝WM_CLOSE＝关窗
      // 优雅链：exe 退出（main.rs 退钩 → term::close_all → 杀进程→ClosePseudoConsole）——给足 10s
      let exeDead = false;
      for (let i = 0; i < 20 && !exeDead; i++) { exeDead = rssOf(c2.proc.pid) === 0; if (!exeDead) await sleep(500); }
      hard('[3]C 关窗后 exe 真退场（优雅链跑到头）', exeDead, `pid=${c2.proc.pid} 仍在`);
      await sleep(2000);
      const left = alivePids(snapPids);
      hard('[3]C 关窗后：cmd＋ConPTY 宿主整树零残留（close_all 收口）', left.length === 0,
        'left=' + JSON.stringify(left) + ' snap=' + JSON.stringify(snapPids));
    }

    console.log(`\n== p57-term-real-gate: PASS ${pass} / FAIL ${fail} ｜ 页上下文重置 ${resetCount} 次 ==`);
    if (navs.length) console.log('   导航事件证人：' + JSON.stringify(navs));
    process.exitCode = fail === 0 ? 0 : 1;
  } catch (e) {
    console.log('  FAIL 闸炸 ::', String(e && e.message || e).slice(0, 260));
    if (viteLog.trim()) console.log('  vite 日志尾 ::', JSON.stringify(viteLog.slice(-400)));
    if (navs.length) console.log('   导航事件证人：' + JSON.stringify(navs));
    process.exitCode = 1;
  } finally {
    try { for (const p of exes) killExe(p, true); } catch { }
    // 兜底：属本闸起过的 exe 的 cmd/conhost 一颗不剩（闸自己也不许留尸）
    try {
      for (const p of exes) {
        for (const k of childrenOf(p.pid)) {
          try { execFileSync('taskkill', ['/F', '/T', '/PID', String(k.ProcessId)], { stdio: 'pipe' }); } catch { }
        }
      }
    } catch { }
    try { for (const w of wv2s) fs.rmSync(w, { recursive: true, force: true }); } catch { }
    try { if (viteChild) viteChild.kill(); } catch { }
  }
})();
