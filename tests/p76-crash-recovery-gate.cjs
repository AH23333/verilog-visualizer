// P76／B76 崩溃恢复·真机生死证（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、真敲脏编辑、
// 真 taskkill /F 杀进程，headless/CI 形⛔ 跑）。
//
// 跑法：debug exe 在 src-tauri/target/debug/（前端走 vite——缺席时本闸自起、跑完收；已在跑则复用），
// 再 `node tests/p76-crash-recovery-gate.cjs`。
//
// 证什么（父会话第二件「这条要真杀进程验证，别只写逻辑」）：
//  [1] 脏编辑真记账：真窗里点开 a.v、真键敲入 //CRASHMARK——防抖落账后 localStorage 日记有这颗
//      （读数：日记 key、内容含 CRASHMARK、tab 出 ● 脏前缀）。
//  [2] taskkill /F 暴毙 → 重起：alive 快照一拍不涨＝暴毙账 → 「发现 1 个未保存的文件…」确认框真出；
//      点「恢复」→ 编辑器里是**未保存版本**（含 CRASHMARK）＋标脏（●）＋**磁盘文件没动**（原样）；
//      Ctrl+S 存盘 → 磁盘落 CRASHMARK＋日记摘账。
//  [3] 正常关闭（taskkill 不带 /F＝WM_CLOSE）→ 重起：**无**恢复框（日记已空＝不留残留）。
//  wv2 profile 三次 boot 共用（localStorage 与档案同命——崩溃恢复的真储层）；测试工程 .tmpbuild/
//  crash-proj 幂等清建。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'crash-proj');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-crash-profile');
const CDP = '9338';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 200) : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 800) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

// ── CDP（P5-7 同款管线——Runtime.evaluate＋Input 域＋断线即炸）───────────────────────
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
      };
      const send = (method, params) => new Promise((res, rej) => {
        const id = ++seq;
        pending.set(id, { res, rej });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); }
      });
      ws.onclose = () => { for (const [, p] of pending) p.rej(new Error('CDP 断线（宿主进程死了？）')); pending.clear(); };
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

const exes = [];
let bootN = 0;
async function bootExe() {
  bootN += 1;
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`,
      WEBVIEW2_USER_DATA_FOLDER: PROFILE,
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
  const cdp = await connectWs(page);
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`);
    if (ok) return true;
    const href = await cdp.evalExpr(`location.href`).catch(() => '?');
    if (/chrome-error|ERR_/.test(String(href))) throw new Error('webview 导航被拒（vite 早夭？）：' + href);
    return null;
  }, 30000, 800);
  return { proc, ...cdp, getLog: () => exeLog };
}
const killExe = (proc, force) => {
  try { execFileSync('taskkill', force ? ['/F', '/PID', String(proc.pid)] : ['/PID', String(proc.pid)], { stdio: 'pipe' }); return true; }
  catch { return false; }
};

// ── 页内驱动（真键真鼠——Input 域；DOM 探针走 Runtime.evaluate）────────────────────
const keyEvent = async (cdp, opts) => cdp.send('Input.dispatchKeyEvent', opts);
async function pressCombo(cdp, key, code, vk, modifiers) {
  await keyEvent(cdp, { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await keyEvent(cdp, { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function typeText(cdp, text) {
  for (const ch of text) await keyEvent(cdp, { type: 'char', text: ch });
}
async function clickSelector(cdp, selector) {
  const box = await cdp.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}
const bodyText = (cdp) => cdp.evalExpr(`document.body ? document.body.innerText : ''`).catch(() => '');
const journalDump = (cdp) => cdp.evalExpr(`(() => {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('vvh.crash.')) { try { out[k] = JSON.parse(localStorage.getItem(k)); } catch { out[k] = localStorage.getItem(k); } }
  }
  return out;
})()`);

async function main() {
  if (!fs.existsSync(EXE)) { console.log('FAIL debug exe 缺席——先 cargo build'); process.exit(1); }
  // 测试工程与档案幂等清建
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'a.v'), 'module m1;\nendmodule\n', 'utf8');
  // vite：在跑复用，缺席自起（自起的那颗跑完收）
  let viteProc = null;
  try { await fetch(VITE, { signal: AbortSignal.timeout(3000) }); log('vite 在跑——复用'); }
  catch {
    log('vite 缺席——自起');
    viteProc = spawn('npx', ['vite', '--port', '1420', '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: true });
    await waitFor('vite 起来', async () => { try { await fetch(VITE, { signal: AbortSignal.timeout(1500) }); return true; } catch { return null; } }, 60000, 1500);
  }

  try {
    // ── [1] boot#1：真脏编辑 → 日记真记账 ─────────────────────────────────────
    log('[1] boot#1：开 a.v 敲 //CRASHMARK');
    const b1 = await bootExe();
    await waitFor('资源管理器 a.v 行', () => b1.evalExpr(`!!document.querySelector('[data-workbench-u-node="u:a.v"]')`), 30000);
    hard('[1] 点击 a.v 行开格', await clickSelector(b1, '[data-workbench-u-node="u:a.v"]'));
    await waitFor('Monaco 编辑器在场', () => b1.evalExpr(`!!document.querySelector('.monaco-editor textarea')`), 30000);
    await clickSelector(b1, '.monaco-editor .view-lines');
    await pressCombo(b1, 'End', 'End', 35, 2);   // Ctrl+End＝光标到文末
    await pressCombo(b1, 'Enter', 'Enter', 13, 0);
    await typeText(b1, '//CRASHMARK');
    await pressCombo(b1, 'Enter', 'Enter', 13, 0);
    await sleep(2600);   // 日记防抖 800ms 落定
    const j1 = await journalDump(b1);
    const jkey = Object.keys(j1).find((k) => k.startsWith('vvh.crash.journal.'));
    hard('[1] 崩溃日记真记账（key＝vvh.crash.journal.<root>）', !!jkey && j1[jkey] && typeof j1[jkey]['a.v'] === 'object', JSON.stringify(Object.keys(j1)));
    hard('[1] 日记内容含 CRASHMARK', !!(jkey && j1[jkey]['a.v'] && String(j1[jkey]['a.v'].content).includes('CRASHMARK')));
    const tabText1 = await b1.evalExpr(`[...document.querySelectorAll('.dv-tab')].map((e) => e.textContent).join('|')`);
    hard('[1] tab 出脏前缀 ●', tabText1.includes('●'), tabText1.slice(0, 120));
    hard('[1] taskkill /F 暴毙', killExe(b1.proc, true));
    await sleep(1200);

    // ── [2] boot#2：暴毙检测 → 恢复框 → 恢复未保存版 → 存盘摘账 ────────────────
    log('[2] boot#2：等恢复框');
    const b2 = await bootExe();
    const dialogText = await waitFor('恢复确认框（发现 1 个未保存的文件…）', async () => {
      const t = await bodyText(b2);
      return t.includes('个未保存的文件来自上次异常退出') ? t : null;
    }, 40000, 1000);
    hard('[2] 恢复框真出（暴毙账→确认）', dialogText.includes('1 个未保存的文件'), dialogText.slice(0, 200));
    const clicked = await b2.evalExpr(`(() => {
      const btns = [...document.querySelectorAll('button')];
      const b = btns.find((x) => x.textContent.trim() === '恢复');
      if (!b) return false;
      b.click();
      return true;
    })()`);
    hard('[2] 点「恢复」', clicked);
    await waitFor('编辑器装载', () => b2.evalExpr(`!!document.querySelector('.monaco-editor')`), 30000);
    const viewText = await waitFor('编辑器含 CRASHMARK', async () => {
      const t = await b2.evalExpr(`document.querySelector('.monaco-editor .view-lines')?.innerText ?? ''`).catch(() => '');
      return t.includes('CRASHMARK') ? t : null;
    }, 30000, 900);
    hard('[2] 恢复进的是未保存版本（编辑器含 CRASHMARK）', viewText.includes('CRASHMARK'));
    const tabText2 = await b2.evalExpr(`[...document.querySelectorAll('.dv-tab')].map((e) => e.textContent).join('|')`);
    hard('[2] 恢复格标脏（● 前缀）', tabText2.includes('●'), tabText2.slice(0, 120));
    const diskAfter = fs.readFileSync(path.join(PROJ, 'a.v'), 'utf8');
    hard('[2] 恢复**没动磁盘**（a.v 还是原版）', !diskAfter.includes('CRASHMARK'), diskAfter.slice(0, 80));
    // Ctrl+S 存盘 → 磁盘落、日记摘
    await clickSelector(b2, '.monaco-editor .view-lines');
    await pressCombo(b2, 's', 'KeyS', 83, 2);
    await sleep(1500);
    const diskSaved = fs.readFileSync(path.join(PROJ, 'a.v'), 'utf8');
    hard('[2] Ctrl+S 后磁盘落 CRASHMARK', diskSaved.includes('CRASHMARK'));
    const j2 = await journalDump(b2);
    const jkey2 = Object.keys(j2).find((k) => k.startsWith('vvh.crash.journal.'));
    const left = jkey2 ? Object.keys(j2[jkey2] || {}) : [];
    hard('[2] 存盘后日记摘账（不留残留）', left.length === 0, JSON.stringify(left));
    hard('[2] WM_CLOSE 正常关', killExe(b2.proc, false));
    await sleep(1500);

    // ── [3] boot#3：正常关闭 → 无恢复框（不留残留） ────────────────────────────
    log('[3] boot#3：正常关闭后不该有恢复框');
    const b3 = await bootExe();
    await sleep(9000);   // boot 检测窗（HEARTBEAT+1s＝6s）＋余量
    const t3 = await bodyText(b3);
    hard('[3] 正常关闭后**无**恢复框', !t3.includes('个未保存的文件来自上次异常退出'), t3.slice(0, 160));
    const j3 = await journalDump(b3);
    const jkey3 = Object.keys(j3).find((k) => k.startsWith('vvh.crash.journal.'));
    hard('[3] 日记无残留', !jkey3 || Object.keys(j3[jkey3] || {}).length === 0);
    killExe(b3.proc, true);
  } finally {
    for (const p of exes) { try { killExe(p, true); } catch { } }
    if (viteProc) { try { killExe(viteProc, true); } catch { } }
    // 清盘：档案与测试工程是本闸产物（跑完收——⛔ 留占磁盘）
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch { }
  }
  log(`汇总：PASS ${pass} / FAIL ${fail}`);
  process.exit(fail === 0 && pass > 0 ? 0 : 1);
}
main().catch((e) => { console.log('FAIL 闸自身炸：' + String(e && e.stack || e).slice(0, 400)); for (const p of exes) { try { killExe(p, true); } catch { } } process.exit(1); });
