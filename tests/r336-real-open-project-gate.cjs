#!/usr/bin/env node
/* R336／#142：真机那一格——菜单「工程 → 在新窗口打开工程…」・原生选目录・新窗读到的工程根＝选中的那颗・原窗不受影响。
 * 真机起法（先起 app 再跑本闸，两边都在真机上）：
 *   PowerShell:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
 *                pnpm app        （tauri dev；窗口起来为准）
 *                node tests/r336-real-open-project-gate.cjs [--port=9333] [--timeoutMs=300000]
 * 证人七步（全走真线：真 Win32 菜单栏 → 真触发 → 真原生选目录框（UIA 驱动）→ 真选目录
 *   → 新进程＋新窗标题＝选中那颗 → CDP 连新窗页面 → 原窗不动）：
 *   [1] 真机现读：桌面进程恰一颗＋原生选目录框不在场＋CDP 找到原窗页面（app.html）
 *   [2] Win32 菜单栏：主窗挂菜单＋「工程」子菜单＋「在新窗口打开工程…」项（含 Ctrl+Shift+O 字样）＋命令 id 在手
 *   [3] 真触发菜单（WM_COMMAND→UIA 菜单→SendKeys 三梯）→ 原生选目录框弹出（标题「在新窗口打开工程」）
 *   [4] 真选目录：UIA 填路径＋点「选择文件夹」→ 框关（spawn 落在框关之后）
 *   [5] 新进程（ppid=原）＋新窗标题＝选中的那颗目录——新窗读到的工程根
 *   [6] CDP 连新窗页面（同 WebView2 浏览器进程⇒同调试口）：首页 data-home-root＝选中根＋证人源卡在场
 *   [7] 原窗不受影响：原页仍 app.html・data-home-root 仍 dev 根（src-tauri）・原窗标题不带证人目录・两进程并存
 * 证人目录＝src-tauri/r336-witness-project（.gitignore 罩住），内含 r336w.v；每跑重建。
 * 副作用（有意，记录在案）：真选一次会把这颗目录写进 app_config_dir/last-project.json
 *   （#157「记住上次工程」的写臂——本闸顺带真验它真落了盘）。
 * 不进 run-all GATES（跑批无真窗可连）・也⛔ 进 vitest——牙＝真 app 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const opt = { port: '9333', timeoutMs: '300000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

const REPO = path.resolve(__dirname, '..');
const DEV_ROOT = path.join(REPO, 'src-tauri');                    // tauri dev 把 app 的 cwd 钉在 src-tauri ⇒ dev 工程根
const WITNESS_DIR = path.join(DEV_ROOT, 'r336-witness-project');  // 证人工程（选目录的目标＝新窗的根）
const WITNESS_V = path.join(WITNESS_DIR, 'r336w.v');
const HELPER = path.join(__dirname, 'r336-win32-helper.ps1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

/** 调 Win32/UIA 帮手，回 JSON（帮手只出 ASCII，非 ASCII 已 \uXXXX 转义）。 */
function ps(args) {
  const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HELPER, ...args],
    { encoding: 'utf8', timeout: 200000 });
  const line = out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
  if (!line) throw new Error('帮手没回 JSON：' + out.slice(0, 300));
  return JSON.parse(line);
}

/** CDP 那半（同 r335 的接法）：连一张页，给 evalExpr。 */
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
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上'));
  });
}

const HOME_PROBE = 'window.__r336home=function(){'
  + ' var r=document.querySelector("[data-home-root]");'
  + ' var c=document.querySelector(\'a.card[href*="r336w.v"]\');'
  + ' return {root:r?r.textContent:"",card:!!c,href:location.href};};'
  + 'window.__r336home';

async function main() {
  // ── 种子：证人工程每跑重建（一颗 .v——新窗首页该列出它）
  fs.rmSync(WITNESS_DIR, { recursive: true, force: true });
  fs.mkdirSync(WITNESS_DIR, { recursive: true });
  fs.writeFileSync(WITNESS_V, 'module r336w(a, y);\n  input a;\n  output y;\n  assign y = ~a;\nendmodule\n', 'utf8');

  const base = `http://127.0.0.1:${opt.port}`;
  const deadline = Date.now() + Number(opt.timeoutMs);
  let appPid = 0;
  let childPid = 0;
  let conn = null;
  let conn2 = null;

  try {
    // ── [1] 真机现读：恰一颗桌面进程＋选目录框不在场＋CDP 原窗页面
    const census = ps(['-Action', 'windows']);
    const single = census.list.length === 1 && !census.dialogOpen;
    let target = null;
    if (single) {
      appPid = census.list[0].pid;
      while (Date.now() < deadline && !target) {
        try {
          const res = await fetch(`${base}/json`);
          const list = await res.json();
          target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')) || null;
        } catch { /* 还没起，接着等 */ }
        if (!target) await sleep(1000);
      }
    }
    const ok1 = !!(single && target);
    step(1, ok1, '真机现读：桌面进程恰一颗＋选目录框不在场＋CDP 找到原窗页面',
      ok1 ? `pid=${appPid}・原窗标题「${census.list[0].title}」・页面 ${target.url}`
        : `进程数=${census.list.length}（期望 1）・框在场=${census.dialogOpen}・CDP页面=${target ? '在' : '没找到（app 起了吗？WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS 开了吗？）'}`);
    if (!ok1) return;

    conn = await connect(target);
    await conn.send('Runtime.enable', {});

    // ── [2] Win32 菜单栏：「工程 → 在新窗口打开工程…」在场＋加速键字样＋命令 id
    const menu = ps(['-Action', 'menu', '-AppPid', String(appPid)]);
    const ok2 = !!(menu.menuBar && menu.projectMenu && menu.itemFound && menu.accelOk && menu.itemId > 0);
    step(2, ok2, 'Win32 菜单栏：「工程 → 在新窗口打开工程…」在场（含 Ctrl+Shift+O）',
      ok2 ? `菜单栏挂上・子菜单 ${menu.subCount} 颗・命令 id=${menu.itemId}`
        : `menu=${JSON.stringify(menu)}`);

    // ── [3] 真触发 → 原生选目录框弹出
    const trig = ok2 ? ps(['-Action', 'trigger', '-AppPid', String(appPid), '-TimeoutSec', '40']) : null;
    const ok3 = !!(trig && trig.dialogFound);
    step(3, ok3, '真触发菜单 → 原生选目录框弹出（标题「在新窗口打开工程」）',
      ok3 ? `经 ${trig.via} 梯触发` : `trigger=${JSON.stringify(trig)}`);

    // ── [4] 真选目录 → 框关
    let pick = null;
    if (ok3) pick = ps(['-Action', 'pick', '-AppPid', String(appPid), '-Dir', WITNESS_DIR, '-TimeoutSec', '30']);
    const ok4 = !!(pick && pick.picked && pick.dialogClosed);
    step(4, ok4, '真选证人目录 → 框关（spawn 落在框关之后）',
      ok4 ? `编辑框「${pick.editName}」＋按钮「${pick.buttonName}」` : `pick=${JSON.stringify(pick)}`);

    // ── [5] 新进程（ppid=原）＋新窗标题＝选中的那颗目录
    let child = null;
    if (ok4) child = ps(['-Action', 'child', '-AppPid', String(appPid), '-ExpectDir', WITNESS_DIR, '-TimeoutSec', '120']);
    const ok5 = !!(child && child.found && child.titleIsWitness);
    if (child && child.childPid) childPid = child.childPid;
    step(5, ok5, '新进程＋新窗标题＝选中的那颗目录——新窗读到的工程根',
      ok5 ? `子 pid=${childPid}・标题「${child.titleStripped}」`
        : `child=${JSON.stringify(child)}`);

    // ── [6] CDP 连新窗页面（同调试口那张新 target）：首页说得出选中根＋证人源卡在场
    let newTarget = null;
    if (ok5) {
      while (Date.now() < deadline && !newTarget) {
        try {
          const res = await fetch(`${base}/json`);
          const list = await res.json();
          newTarget = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '') && t.id !== target.id) || null;
        } catch { /* 接着等 */ }
        if (!newTarget) await sleep(1000);
      }
    }
    let f6 = null;
    if (newTarget) {
      conn2 = await connect(newTarget);
      await conn2.send('Runtime.enable', {});
      await conn2.evalExpr(HOME_PROBE);
      for (let i = 0; i < 60 && !f6; i++) {
        await sleep(1000);
        const p = await conn2.evalExpr('window.__r336home()');
        if (p && p.root && p.root.indexOf('r336-witness-project') >= 0) f6 = p;
      }
    }
    const ok6 = !!(f6 && f6.root.indexOf('r336-witness-project') >= 0 && f6.card === true);
    step(6, ok6, 'CDP 连新窗页面：首页 data-home-root＝选中根＋证人源卡在场',
      ok6 ? `那行＝「${f6.root.replace(/\s+/g, ' ')}」・证人卡=${f6.card}`
        : `newTarget=${newTarget ? '在' : '没出现（同 WebView2 浏览器进程该共用调试口）'}・f6=${JSON.stringify(f6)}`);

    // ── [7] 原窗不受影响：原页仍 app.html・根行仍 dev 根・原窗标题不带证人目录・两进程并存
    const after = ps(['-Action', 'windows', '-AppPid', String(appPid)]);
    let f7 = null;
    try { f7 = await conn.evalExpr(HOME_PROBE + '()'); } catch { f7 = null; }
    const orig = after.list.find((p) => p.pid === appPid) || null;
    const ok7 = !!(f7 && f7.href.indexOf('app.html') >= 0
      && f7.root.indexOf('src-tauri') >= 0 && f7.root.indexOf('r336-witness-project') < 0
      && orig && orig.title.indexOf('src-tauri') >= 0 && orig.title.indexOf('r336-witness-project') < 0
      && after.list.length === 2);
    step(7, ok7, '原窗不受影响：原页仍 app.html・根行仍 dev 根・原窗标题不带证人目录・两进程并存',
      ok7 ? `原页 href=${f7.href}・原根行含 src-tauri・原窗标题「${orig.title}」・进程数=${after.list.length}`
        : `f7=${JSON.stringify(f7)}・after=${JSON.stringify(after.list.map((p) => ({ pid: p.pid, title: p.title })))}`);
  } finally {
    // 收尾：杀子进程（原 app 不动——它不是子进程树里的人）＋若选目录框还开着就关掉（下一轮起手才干净）。
    if (childPid > 0) {
      try { execFileSync('taskkill', ['/PID', String(childPid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* 已经走了就算 */ }
    }
    if (appPid > 0) {
      try { ps(['-Action', 'closedialog', '-AppPid', String(appPid)]); } catch { /* 下一轮 [1] 会再揪 */ }
    }
    try { if (conn) conn.ws.close(); } catch { /* 收尾不揪 */ }
    try { if (conn2) conn2.ws.close(); } catch { /* 收尾不揪 */ }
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
