#!/usr/bin/env node
/* R337／#157：记住上次工程＋启动根三档回落＋首页说得出哪颗目录——真机五格。
 * 本闸自含起法（都在真机上跑，不先起 pnpm app）：
 *   node tests/r337-real-startup-root-gate.cjs [--port=9333] [--timeoutMs=480000]
 * 前提：src-tauri/target/debug/verilog-visualizer.exe 已按当前源码建好（cargo build 或 pnpm app 跑过）・
 *   盘上无 verilog-visualizer.exe 在跑（闸起手验）・1420 没起 vite 时闸自己起（跑完自己收）。
 * 五格（全走真线：真 exe・真 WebView2・CDP 直连・真 last-project.json・真原生选目录框）：
 *   [1] launchedWith 档：真 exe 以 cwd=证人目录起（tauri dev／命令行那一档）→ status
 *       projectRootSource==='launchedWith'＋首页 data-home-root＝证人目录＋「启动时带的这颗目录」＋原生窗标题＝那颗目录
 *   [2] lastProject 档（读臂）：last-project.json 指向第二颗证人目录（真在盘上）＋真 exe 以 cwd=exe 目录起
 *       （＝双击 `.exe` 那一档）→ source==='lastProject'＋首页＝那颗＋「上次挑的那颗」
 *   [3] noProjectChosen 档：last-project.json 撤走＋cwd=exe 目录 → source==='noProjectChosen'＋
 *       首页＝exe 目录＋「还没选过工程——用菜单…」
 *   [4] 不自动摆框：[3] 那颗进程停在欢迎页，起手不再把原生选目录框摆到面前（#32770 不在场）
 *   [5] 写臂（本跑真验）：点欢迎页「打开工程文件夹…」→ 原生框出现，在框里真挑 [1] 那颗证人目录
 *       （UIA 填＋点「选择文件夹」）→ last-project.json 真被写成那颗＋新进程（ppid=本格进程）＋新窗标题＝选中那颗
 * 证人目录＝%TEMP%\deveco\r337-witness-launched／r337-witness-last（仓外＝零仓污染），内含 r337x.v；
 * last-project.json＝%APPDATA%\com.verilogviz.app\（起手原样备份，finally 原样还原）。
 * 不进 run-all GATES（跑批无真窗可连）・也⛔ 进 vitest——牙＝真 app 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

const opt = { port: '9333', timeoutMs: '480000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

const REPO = path.resolve(__dirname, '..');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const EXE_DIR = path.dirname(EXE);
const TMPBASE = path.join(os.tmpdir(), 'deveco');
const WITNESS_LAUNCHED = path.join(TMPBASE, 'r337-witness-launched'); // [1] launchedWith 那颗（[5] 真挑的目标）
const WITNESS_LAST = path.join(TMPBASE, 'r337-witness-last');         // [2] lastProject 那颗
const CFG_DIR = path.join(process.env.APPDATA || '', 'com.verilogviz.app');
const LAST_PROJECT = path.join(CFG_DIR, 'last-project.json');
const HELPER = path.join(__dirname, 'r336-win32-helper.ps1');
const VITE_PORT = 1420;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 真机窗口标题/根行带 `\\?\` 前缀（canonicalize 所致）——比对前剥掉。 */
const stripPrefix = (s) => String(s).split('\\\\?\\').join('');

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

/** 调 Win32/UIA 帮手（r336 落的那颗，复用），回 JSON。 */
function ps(args) {
  const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HELPER, ...args],
    { encoding: 'utf8', timeout: 240000 });
  const line = out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
  if (!line) throw new Error('帮手没回 JSON：' + out.slice(0, 300));
  return JSON.parse(line);
}

/** CDP 那半（同 r336 的接法）：连一张页，给 evalExpr。 */
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0;
      const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      const send = (method, params) => new Promise((res) => {
        const id = ++seq;
        pending.set(id, res);
        ws.send(JSON.stringify({ id, method, params }));
      });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) {
          throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails));
        }
        return r.result && r.result.result && r.result.result.value;
      };
      resolve({ ws, send, evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上（那颗 target 已死？）'));
  });
}

/** 页内证人串：等 __TAURI__ → 听 vvh-message → 真打一发 status → 回回包＋首页根行现读。 */
function probeExpr(id) {
  return '(async () => {\n'
    + '  const wait = (ms) => new Promise((r) => setTimeout(r, ms));\n'
    + '  let t = null;\n'
    + '  for (let i = 0; i < 150 && !(t && t.core && t.event); i++) { t = window.__TAURI__; if (!t || !t.core || !t.event) await wait(100); }\n'
    + '  if (!t || !t.core || !t.event) return { fatal: "NO_GLOBAL_TAURI" };\n'
    + '  const seen = [];\n'
    + '  const un = await t.event.listen("vvh-message", (e) => seen.push(e.payload));\n'
    + '  t.core.invoke("vvh_request", { msg: JSON.stringify({ vvh: "req", id: ' + JSON.stringify(id) + ', method: "status", args: {} }) });\n'
    + '  let reply = null;\n'
    + '  for (let i = 0; i < 80 && !reply; i++) { await wait(100); reply = seen.find((p) => p && p.id === ' + JSON.stringify(id) + ') || null; }\n'
    + '  un();\n'
    + '  const el = document.querySelector("[data-home-root]");\n'
    + '  return { reply, line: el ? el.textContent : "", href: location.href };\n'
    + '})()';
}

/** 起一颗真 exe（带 CDP 口），记 pid 供 finally 收树。 */
const spawnedPids = [];
function spawnExe(cwd) {
  const err = fs.openSync(path.join(TMPBASE, 'r337-exe.log'), 'a');
  const child = spawn(EXE, [], {
    cwd,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${opt.port}` },
    stdio: ['ignore', 'ignore', err],
  });
  spawnedPids.push(child.pid);
  return child.pid;
}

function killTree(pid) {
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* 已经走了就算 */ }
}

async function waitProcsZero(deadline) {
  while (Date.now() < deadline) {
    const c = ps(['-Action', 'windows']);
    if (c.list.length === 0) return true;
    await sleep(600);
  }
  return false;
}

/** 等本格那张 app.html 页出现并连上（连不上＝target 死了就重找）。 */
async function waitPage(deadline) {
  const base = `http://127.0.0.1:${opt.port}`;
  for (;;) {
    let target = null;
    while (Date.now() < deadline && !target) {
      try {
        const res = await fetch(`${base}/json`);
        const list = await res.json();
        target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')) || null;
      } catch { /* 还没起，接着等 */ }
      if (!target) await sleep(1000);
    }
    if (!target) return null;
    try { return await connect(target); } catch { /* 那颗 target 死了：重找 */ await sleep(500); }
  }
}

/** 一格的统一读数：等根行渲染出来（Home 120ms 轮询垫片之后才亮），回 probe 结果。 */
async function probeCell(conn, id, deadline) {
  let r = null;
  while (Date.now() < deadline) {
    r = await conn.evalExpr(probeExpr(id));
    if (r && !r.fatal && r.reply && r.line) return r;
    await sleep(800);
  }
  return r;
}

async function main() {
  const deadline = Date.now() + Number(opt.timeoutMs);

  // ── 种子：证人目录每跑重建（仓外）＋last-project.json 原样备份
  fs.rmSync(WITNESS_LAUNCHED, { recursive: true, force: true });
  fs.rmSync(WITNESS_LAST, { recursive: true, force: true });
  fs.mkdirSync(WITNESS_LAUNCHED, { recursive: true });
  fs.mkdirSync(WITNESS_LAST, { recursive: true });
  fs.writeFileSync(path.join(WITNESS_LAUNCHED, 'r337a.v'), 'module r337a(a, y);\n  input a;\n  output y;\n  assign y = ~a;\nendmodule\n', 'utf8');
  fs.writeFileSync(path.join(WITNESS_LAST, 'r337b.v'), 'module r337b(a, y);\n  input a;\n  output y;\n  assign y = a;\nendmodule\n', 'utf8');
  const lpBackup = fs.existsSync(LAST_PROJECT) ? fs.readFileSync(LAST_PROJECT, 'utf8') : null;

  let vitePid = 0;
  let conn = null;
  let w3Pid = 0;
  let childPid = 0;

  try {
    // ── 起手（不计步）：exe 在场・盘上零桌面进程・vite（1420）没起就自己起
    if (!fs.existsSync(EXE)) {
      console.log(`[起手] FAIL debug exe 不在场：${EXE}——先 cargo build 或 pnpm app 一次`);
      fail += 1;
      return;
    }
    const census0 = ps(['-Action', 'windows']);
    if (census0.list.length !== 0) {
      console.log(`[起手] FAIL 盘上有 ${census0.list.length} 颗 verilog-visualizer.exe 在跑（pid=${census0.list.map((p) => p.pid).join(',')}）——先收干净再跑`);
      fail += 1;
      return;
    }
    let viteUp = false;
    try { const r = await fetch(`http://127.0.0.1:${VITE_PORT}/`, { signal: AbortSignal.timeout(2000) }); viteUp = r.ok || r.status > 0; } catch { viteUp = false; }
    if (!viteUp) {
      const log = fs.openSync(path.join(TMPBASE, 'r337-vite.log'), 'a');
      const v = spawn('cmd.exe', ['/c', 'pnpm', 'dev'], { cwd: REPO, stdio: ['ignore', log, log] });
      vitePid = v.pid;
      while (Date.now() < deadline) {
        try { await fetch(`http://127.0.0.1:${VITE_PORT}/`, { signal: AbortSignal.timeout(1500) }); viteUp = true; break; } catch { /* 接着等 */ }
        await sleep(800);
      }
    }
    if (!viteUp) {
      console.log(`[起手] FAIL vite（1420）没在帽内亮——看 ${path.join(TMPBASE, 'r337-vite.log')}`);
      fail += 1;
      return;
    }
    console.log(`[起手] exe=${path.relative(REPO, EXE)} 在场・盘上零桌面进程・vite（1420）${vitePid > 0 ? '本闸自己起（pid=' + vitePid + '）' : '已在跑'}`);

    // ── [1] launchedWith 档：真 exe 以 cwd=证人目录起
    spawnExe(WITNESS_LAUNCHED);
    conn = await waitPage(deadline);
    const r1 = conn ? await probeCell(conn, 'r337-1-launched', deadline) : null;
    const census1 = ps(['-Action', 'windows']);
    const w1 = census1.list.length === 1 ? census1.list[0] : null;
    const ok1 = !!(r1 && r1.reply && r1.reply.ok === true
      && r1.reply.data && r1.reply.data.projectRootSource === 'launchedWith'
      && stripPrefix(r1.reply.data.projectRoot) === WITNESS_LAUNCHED
      && stripPrefix(r1.line).indexOf(stripPrefix(WITNESS_LAUNCHED)) >= 0
      && r1.line.indexOf('启动时带的这颗目录') >= 0 && r1.line.indexOf('上次挑的那颗') < 0 && r1.line.indexOf('还没选过工程') < 0
      && w1 && stripPrefix(w1.title).indexOf(stripPrefix(WITNESS_LAUNCHED)) >= 0);
    step(1, ok1, 'launchedWith 档：cwd=证人目录起 → source=\'launchedWith\'＋首页念「启动时带的这颗目录」＋窗标题＝那颗目录',
      ok1 ? `projectRoot=${stripPrefix(r1.reply.data.projectRoot)}・根行「${r1.line.replace(/\s+/g, ' ')}」・窗标题「${stripPrefix(w1.title)}」`
        : `r1=${JSON.stringify(r1 && { fatal: r1.fatal, source: r1.reply && r1.reply.data && r1.reply.data.projectRootSource, root: r1.reply && r1.reply.data && r1.reply.data.projectRoot, line: r1.line })}・w1=${JSON.stringify(w1)}`);
    if (conn) { try { conn.ws.close(); } catch { /* 收尾不揪 */ } conn = null; }
    if (spawnedPids.length >= 1) killTree(spawnedPids[0]);
    await waitProcsZero(deadline);

    // ── [2] lastProject 档（读臂）：last-project.json 指到第二颗证人目录＋cwd=exe 目录起（双击那一档）
    fs.mkdirSync(CFG_DIR, { recursive: true });
    fs.writeFileSync(LAST_PROJECT, JSON.stringify({ projectDir: WITNESS_LAST }), 'utf8');
    spawnExe(EXE_DIR);
    conn = await waitPage(deadline);
    const r2 = conn ? await probeCell(conn, 'r337-2-last', deadline) : null;
    const census2 = ps(['-Action', 'windows']);
    const w2 = census2.list.length === 1 ? census2.list[0] : null;
    const ok2 = !!(r2 && r2.reply && r2.reply.ok === true
      && r2.reply.data && r2.reply.data.projectRootSource === 'lastProject'
      && stripPrefix(r2.reply.data.projectRoot) === WITNESS_LAST
      && stripPrefix(r2.line).indexOf(stripPrefix(WITNESS_LAST)) >= 0
      && r2.line.indexOf('上次挑的那颗') >= 0 && r2.line.indexOf('启动时带的这颗目录') < 0 && r2.line.indexOf('还没选过工程') < 0
      && w2 && stripPrefix(w2.title).indexOf(stripPrefix(WITNESS_LAST)) >= 0);
    step(2, ok2, 'lastProject 档（读臂）：last-project.json 在场＋cwd=exe 目录起 → source=\'lastProject\'＋首页念「上次挑的那颗」',
      ok2 ? `projectRoot=${stripPrefix(r2.reply.data.projectRoot)}・根行「${r2.line.replace(/\s+/g, ' ')}」・窗标题「${stripPrefix(w2.title)}」`
        : `r2=${JSON.stringify(r2 && { fatal: r2.fatal, source: r2.reply && r2.reply.data && r2.reply.data.projectRootSource, root: r2.reply && r2.reply.data && r2.reply.data.projectRoot, line: r2.line })}・w2=${JSON.stringify(w2)}・last-project=${fs.existsSync(LAST_PROJECT) ? fs.readFileSync(LAST_PROJECT, 'utf8') : '(不在)'}`);
    if (conn) { try { conn.ws.close(); } catch { /* 收尾不揪 */ } conn = null; }
    if (spawnedPids.length >= 2) killTree(spawnedPids[1]);
    await waitProcsZero(deadline);

    // ── [3] noProjectChosen 档：last-project.json 撤走＋cwd=exe 目录起
    fs.rmSync(LAST_PROJECT, { force: true });
    w3Pid = spawnExe(EXE_DIR);
    conn = await waitPage(deadline);
    const r3 = conn ? await probeCell(conn, 'r337-3-none', deadline) : null;
    const ok3 = !!(r3 && r3.reply && r3.reply.ok === true
      && r3.reply.data && r3.reply.data.projectRootSource === 'noProjectChosen'
      && stripPrefix(r3.reply.data.projectRoot) === EXE_DIR
      && stripPrefix(r3.line).indexOf(stripPrefix(EXE_DIR)) >= 0
      && r3.line.indexOf('还没选过工程') >= 0 && r3.line.indexOf('上次挑的那颗') < 0 && r3.line.indexOf('启动时带的这颗目录') < 0);
    step(3, ok3, 'noProjectChosen 档：last-project.json 撤走＋cwd=exe 目录起 → source=\'noProjectChosen\'＋首页念「还没选过工程——用菜单…」',
      ok3 ? `projectRoot=${stripPrefix(r3.reply.data.projectRoot)}・根行「${r3.line.replace(/\s+/g, ' ')}」`
        : `r3=${JSON.stringify(r3 && { fatal: r3.fatal, source: r3.reply && r3.reply.data && r3.reply.data.projectRootSource, root: r3.reply && r3.reply.data && r3.reply.data.projectRoot, line: r3.line })}`);

    // ── [4] 不自动摆框：[3] 那颗进程停在欢迎页，起手不把原生选目录框摆到面前
    let autoDialog = false;
    if (ok3) {
      const until = Date.now() + 2500;
      while (Date.now() < until && !autoDialog) {
        const c = ps(['-Action', 'windows', '-AppPid', String(w3Pid)]);
        autoDialog = !!c.dialogOpen;
        if (!autoDialog) await sleep(400);
      }
    }
    step(4, ok3 && !autoDialog, '未选择工程：停在欢迎页（⛔ 起手自动摆选框）',
      !ok3 ? '跳过（[3] 没绿）' : autoDialog ? `框挂在 pid=${w3Pid} 名下——自动弹框回潮` : '欢迎页在・选框不在场');

    // ── [5] 写臂（本跑真验）：点欢迎页「打开工程文件夹…」→ 原生框真出现 → 真挑 [1] 那颗证人目录
    let clicked = false;
    if (ok3 && conn) {
      clicked = !!(await conn.evalExpr('(() => { const b = document.querySelector("[data-home-open-folder]"); if (!b) return false; b.click(); return true; })()'));
    }
    let dialogOpen = false;
    if (clicked) {
      const until = Date.now() + 30000;
      while (Date.now() < until && !dialogOpen) {
        const c = ps(['-Action', 'windows', '-AppPid', String(w3Pid)]);
        dialogOpen = !!c.dialogOpen;
        if (!dialogOpen) await sleep(800);
      }
    }
    let pick = null;
    let child = null;
    if (dialogOpen) pick = ps(['-Action', 'pick', '-AppPid', String(w3Pid), '-Dir', WITNESS_LAUNCHED, '-TimeoutSec', '40']);
    const pickedOk = !!(pick && pick.picked && pick.dialogClosed);
    let wrote = null;
    if (pickedOk && fs.existsSync(LAST_PROJECT)) {
      try { wrote = JSON.parse(fs.readFileSync(LAST_PROJECT, 'utf8')); } catch { wrote = null; }
    }
    const wroteOk = !!(wrote && wrote.projectDir === WITNESS_LAUNCHED);
    if (pickedOk) child = ps(['-Action', 'child', '-AppPid', String(w3Pid), '-ExpectDir', WITNESS_LAUNCHED, '-TimeoutSec', '120']);
    if (child && child.childPid) childPid = child.childPid;
    const ok5 = !!(clicked && dialogOpen && pickedOk && wroteOk && child && child.found && child.titleIsWitness);
    step(5, ok5, '写臂（本跑真验）：点欢迎页「打开工程文件夹…」→ 真框里挑 [1] 那颗 → last-project.json 真被写成那颗＋新进程＋新窗标题＝选中那颗',
      ok5 ? `last-project.json={"projectDir":"${wrote.projectDir}"}・子 pid=${childPid}・子窗标题「${child.titleStripped}」`
        : `clicked=${clicked}・dialog=${dialogOpen}・picked=${pickedOk ? '真选到・框关' : JSON.stringify(pick)}・last-project.json=${wroteOk ? '对上' : JSON.stringify(wrote)}・child=${child ? (child.found ? '在・标题' + child.titleStripped : '没等到') : '没查'}`);
  } finally {
    // ── 收尾：杀全部子树（框随树死）＋还原 last-project.json＋收 vite（自己起的才收）＋合 CDP
    if (childPid > 0) killTree(childPid);
    for (const pid of spawnedPids.slice().reverse()) killTree(pid);
    try {
      if (lpBackup !== null) fs.writeFileSync(LAST_PROJECT, lpBackup, 'utf8');
      else fs.rmSync(LAST_PROJECT, { force: true });
    } catch { /* 还原失败下一轮起手会看见 */ }
    if (vitePid > 0) killTree(vitePid);
    try { if (conn) conn.ws.close(); } catch { /* 收尾不揪 */ }
  }
}

main().then(() => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  console.error('闸本身出问题（⛔ 判成败）：', e && (e.stack || e.message || e));
  process.exit(1);
});
