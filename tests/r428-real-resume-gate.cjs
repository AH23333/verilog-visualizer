#!/usr/bin/env node
/* Agent 地基线·批②第三块 真机闸（r428）：**杀 App 重开后的会话恢复**——
 * 屏幕线程从 localStorage 灌回（块③）、opencode 会话从它自己的磁盘存储续上（ready 的 resumed 那半），
 * 重启后对旧检查点「仅会话」回滚仍成立。
 *
 * 真机起法（闸自给自足：vite dev 1420＋target/debug exe 自带 CDP 9334）：
 *   node tests/r428-real-resume-gate.cjs [--timeoutMs=240000]
 * 前置读数（闸会现读，缺了直说不猜）：
 *   · node_modules/opencode-ai/bin/opencode.exe 在场；git 在 PATH；
 *   · target/debug/verilog-visualizer.exe 已构建且新于 agent_oc.rs/agent_checkpoint.rs；
 *   · ZHIPU_API_KEY 在场（模型＝zhipu/glm-4.5-air 显式随行——zen 免费档 2026-11-05 账户级配额死，
 *     ⛔ 赌内嵌默认那颗死档）。
 *
 * 证人五格（scratch 工程由闸自建于 %TEMP%，全程不碰真仓）：
 *   [0] 前置：exe/bin/git/ZHIPU_API_KEY/scratch 工程（P1＝git 仓＋target.v）
 *   [1] 窗 A 起＋换根 P1＋切 opencode＋R1（口令 X7Q9＋真改 target.v）⇒ 名册 cp1 带 sha
 *   [2] 杀 exe → 重起（**同一 WebView2 档案**——localStorage 的命根）＋CDP 重连
 *       ⇒ ①线程原样灌回（R1 用户消息在屏）
 *   [3] R2「口令是什么」⇒ 答得出 X7Q9（会话上下文真续上＝「恢复会话」的行为判据；
 *       ⚠ ready 的 resumed 是 Rust 吞掉的内部握手行，读不到⇒取行为判据，⛔ 为此改产品码）
 *       ＋③名册 cp1 sessionAlive=true（sidecar resume 同一会话的读数面）
 *   [4] ④重启后 cp1「仅会话」⇒ revert 落定＋线程截到 0 条（块②回滚点跨重启闭环）
 *   [5] 卫生：页控制台无 pageerror
 * 反向自证：[3] 的口令链——若恢复的是**新会话**，R2 必答不出 X7Q9（口令只活在被续上那颗会话的存储里）＝天然反向臂。
 * 不进 run-all GATES（跑批无真窗可连；r423/r426 同款先例）・也⛔ 进 vitest。
 * 副作用（记录在案）：opencode 存储里留会话；%TEMP% scratch 由闸收尾删；WebView2 档案 A 留跑尾删。
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const opt = { timeoutMs: '240000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}
const TIMEOUT = Number(opt.timeoutMs);
const REPO = path.resolve(__dirname, '..');
const OC_BIN = path.join(REPO, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const CDP = '9335';                 // r426 占 9334——真机闸一人一口，⛔ 撞
const VITE = 'http://localhost:1420';
const MODEL = 'zhipu/glm-4.5-air';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function step(n, ok2, label, detail) {
  console.log(`[${n}] ${ok2 ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + String(detail).slice(0, 260) : ''}`);
  if (ok2) pass += 1; else fail += 1;
}

const P1 = path.join(os.tmpdir(), `vv-r428-git-${process.pid}`);
const WV2 = path.join(os.tmpdir(), `vv-r428-wv2-${process.pid}`);   // 同一档案＝localStorage 跨进程活的命根
const V1 = 'module top;\n  wire a;\nendmodule\n';
const cpsFile = (root) => path.join(root, '.vv', 'agent-checkpoints.json');
function readCps(root) {
  try { return JSON.parse(fs.readFileSync(cpsFile(root), 'utf8')).checkpoints || []; } catch { return []; }
}
function git(args, cwd) { return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim(); }

/** CDP 那半（r426 同款接法）。 */
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0;
      const pending = new Map();
      const consoleTail = [];
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.consoleAPICalled') {
          const line = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          consoleTail.push(`[console.${m.params.type}] ${line}`.slice(0, 300));
        } else if (m.method === 'Runtime.exceptionThrown') {
          const d = m.params.exceptionDetails;
          consoleTail.push(`[pageerror] ${(d.exception && d.exception.description) || d.text}`.slice(0, 300));
        }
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
      send('Runtime.enable', {});
      resolve({ ws, send, evalExpr, consoleTail });
    };
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

async function waitFor(label, fn, timeout = TIMEOUT, stepMs = 1500) {
  const dl = Date.now() + timeout;
  let last;
  while (Date.now() < dl) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    await sleep(stepMs);
  }
  throw new Error(`${label} 超时（${timeout}ms）${last ? '：' + String(last).slice(0, 160) : ''}`);
}

(async () => {
  // ── [0] 前置 ─────────────────────────────────────────────────────────────
  let preWhy = '';
  try {
    if (!fs.existsSync(OC_BIN)) preWhy = 'opencode 二进制不在——pnpm i';
    else if (!fs.existsSync(EXE)) preWhy = 'exe 不在——先 cargo build';
    else if (!process.env.ZHIPU_API_KEY) preWhy = 'ZHIPU_API_KEY 缺席——模型轮（zhipu/glm-4.5-air）没法跑';
    else git(['--version'], REPO);
    const exeM = fs.statSync(EXE).mtimeMs;
    for (const f of ['src-tauri/src/agent_oc.rs', 'src-tauri/src/agent_checkpoint.rs']) {
      if (fs.statSync(path.join(REPO, f)).mtimeMs > exeM + 5000) preWhy = `${f} 比 exe 新——先 cargo build 再跑本闸`;
    }
  } catch (e) { preWhy = String(e).slice(0, 160); }
  fs.rmSync(P1, { recursive: true, force: true });
  fs.rmSync(WV2, { recursive: true, force: true });
  fs.mkdirSync(P1, { recursive: true });
  if (!preWhy) {
    try {
      git(['init', '-q'], P1);
      fs.writeFileSync(path.join(P1, 'target.v'), V1);
      git(['add', 'target.v'], P1);
      git(['-c', 'user.email=vv@test', '-c', 'user.name=vv', 'commit', '-q', '-m', 'init'], P1);
    } catch (e) { preWhy = 'scratch 工程建不起来：' + String(e).slice(0, 160); }
  }
  step(0, !preWhy, '前置：exe/bin/git/ZHIPU_API_KEY/scratch 工程', preWhy || P1);
  if (preWhy) { console.log(`\nr428: ${pass} PASS / ${fail} FAIL`); process.exit(1); }

  // ── vite dev（r426 同款端口交接纪律） ────────────────────────────────────
  const UI2 = require('./_ui.cjs');
  try { UI2.reapViteByPort(1420); } catch { }
  await waitFor('1420 端口腾空', async () => {
    try { await fetch(VITE); return false; } catch { return true; }
  }, 30000, 500).catch(() => { throw new Error('1420 上的老 vite 30s 没收完——有别的占用者，闸不动它'); });
  const viteProc = spawn(process.execPath, [path.join(REPO, 'node_modules/vite/bin/vite.js'), '--port', '1420', '--strictPort'], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let viteDead = false, viteLog = '';
  viteProc.stdout.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
  viteProc.stderr.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
  viteProc.on('exit', (c) => { viteDead = true; console.log(`   ⚠ vite 早退（code ${c}）：${viteLog.slice(-300)}`); });
  await waitFor('vite dev 起服', async () => !viteDead && (await fetch(VITE)).ok, 60000, 1000);
  await sleep(1500);
  await waitFor('vite 稳态（二次确认）', async () => !viteDead && (await fetch(VITE)).ok, 15000, 800);

  let exeLog = '', exeProc = null;
  const spawnExe = () => {
    const proc = spawn(EXE, [], {
      cwd: P1,
      env: {
        ...process.env,
        VV_OPENCODE_BIN: OC_BIN,
        VV_OPENCODE_MODEL: MODEL,   // 显式随行（⛔ 赌 setx 落没落）
        VV_OC_DEBUG: '1',           // 排障面：sidecar 原始事件印 stderr（⛔ 上屏⛔ 进 stdout 协议）
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`,
        WEBVIEW2_USER_DATA_FOLDER: WV2,   // 杀重开复用同一颗——localStorage 的命根（新建干净档案，复用安全）
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-16000); });
    proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-16000); });
    exeProc = proc;
    return proc;
  };
  const cleanup = () => {
    try { if (exeProc) exeProc.kill(); } catch { }
    try { viteProc.kill(); } catch { }
    try { fs.rmSync(P1, { recursive: true, force: true }); } catch { }
    try { fs.rmSync(WV2, { recursive: true, force: true }); } catch { }
  };
  process.on('exit', cleanup);

  const ensurePanel = async (evalExpr, tag) => {
    const up = await waitFor(`${tag}：AI 面板挂上`, () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 45000, 1500).catch(() => false);
    if (up) return;
    await evalExpr(`document.querySelector('[data-workbench-toggle-aux]')?.click()`);
    const up2 = await waitFor(`${tag}：补开后 AI 面板挂上`, () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 30000, 1500).catch(() => false);
    if (!up2) throw new Error(`${tag}：AI 面板挂不上`);
  };
  const startWindow = async (tag) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        spawnExe();
        const page = await waitFor('CDP app.html 页', async () => {
          const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
          return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
        }, 90000, 2000);
        const cx = await connect(page);
        const here = await cx.evalExpr('location.href').catch(() => '');
        if (!/app\.html/.test(String(here))) {
          const probe = await cx.evalExpr(`(async () => {
            const tryU = async (u) => { try { const r = await fetch(u, { method: 'HEAD' }); return r.status; } catch (e) { return String(e && e.message || e).slice(0, 80); } };
            return { local: await tryU('http://localhost:1420/app.html'), ip: await tryU('http://127.0.0.1:1420/app.html') };
          })()`).catch(() => null);
          const target = probe && typeof probe.ip === 'number' ? 'http://127.0.0.1:1420/app.html' : `${VITE}/app.html`;
          await cx.evalExpr(`location.href = ${JSON.stringify(target)}`).catch(() => '');
          await sleep(4000);
        }
        await ensurePanel(cx.evalExpr, tag);
        // 事件记账每窗重装（杀重开后页面环境全新；waitIdle 的真源＝这颗台账）
        await cx.evalExpr(`window.__vvEvLog = []; window.addEventListener('message', (ev) => { const d = ev.data; if (d && d.vvh === 'push' && d.op === 'agent') window.__vvEvLog.push((d.event && d.event.type) + ':' + String((d.event && d.event.sessionId) ?? 'none').slice(-4)); })`);
        return cx;
      } catch (e) {
        console.log(`   ⚠ ${tag} 起窗第 ${attempt} 次没收成：${String(e && e.message || e).slice(0, 200)}`);
        try { if (exeProc) exeProc.kill(); } catch { }
        exeProc = null;
        if (attempt === 2) throw e;
        await sleep(3000);
      }
    }
  };

  let consoleTail = [];
  let cx = null;
  try {
    // ── [1] 窗 A：换根＋切 opencode＋R1（口令＋真改） ─────────────────────────
    cx = await startWindow('窗A');
    consoleTail = cx.consoleTail;
    const swapped = await cx.evalExpr(`window.__TAURI__.core.invoke('swap_project_root', { newRoot: ${JSON.stringify(P1)} }).then((r) => ({ ok: true, r }), (e) => ({ ok: false, e: String(e) }))`);
    step(1, !!(swapped && swapped.ok), '窗A 起＋CDP 连上＋换根 P1', swapped.ok ? path.basename(P1) : JSON.stringify(swapped));
    await sleep(2500);
    await ensurePanel(cx.evalExpr, '换根 P1');
    await waitFor('opencode 选项就绪', () => cx.evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      const o = s && [...s.options].find((x) => x.value === 'opencode');
      return !!(o && !o.disabled);
    })()`), 60000);
    await cx.evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      s.value = 'opencode'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;
    })()`);
    await waitFor('「谁在答」变 opencode', () => cx.evalExpr(`(document.querySelector('[data-workbench-ai-status]')?.textContent || '').includes('opencode')`), 30000);
    const sendText = async (c, text) => {
      const attempt = `(() => {
        const ta = document.querySelector('[data-workbench-ai-panel] textarea');
        if (!ta) return false;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, ${JSON.stringify(text)});
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const btn = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || ''));
        if (!btn || btn.disabled) return false;
        btn.click();
        return true;
      })()`;
      if (await c.evalExpr(attempt)) return;
      await ensurePanel(c.evalExpr, '发话前补开');
      const ok2 = await waitFor('发话重试', () => c.evalExpr(attempt), 30000, 1500);
      if (!ok2) throw new Error('发话两次都发不出去');
    };
    /** 等这轮真收尾。判据＝**页内 op:'agent' 事件流里 done 落账**（真源＝事件本身）。
     *  两连踩的教训：①debug-stop 图标——块⑥（327430e）把 Cancel 钮改成常显后恒在＝恒假；
     *  ②发送钮 `!disabled`——assistant-ui 的 Send 在「空输入∨running」都停用，发送后输入清空＝恒停用＝恒假。
     *  （插桩实证 2026-11-05：done 进 onEvent→run resolve→循环退出→complete yield 全链正常，产品没病。） */
    const waitIdle = (c, tag, ms = TIMEOUT) => waitFor(`${tag}：本轮收尾（done 落账）`, () => c.evalExpr(
      `(window.__vvEvLog || []).some((x) => x.startsWith('done:'))`
    ), ms, 2000).catch(async (e) => {
      const scene = await c.evalExpr(`({
        status: (document.querySelector('[data-workbench-ai-status]')?.textContent || '').slice(0, 160),
        threadTail: ((document.querySelector('[data-workbench-ai-panel]') || {}).innerText || '').slice(-300),
      })`).catch(() => null);
      const evAll = await c.evalExpr(`(window.__vvEvLog || []).join(' → ')`).catch(() => '(读不出)');
      console.log('   [取证] 页内 op:agent 事件全序列：', evAll);
      throw new Error(`${e.message}｜现场：${JSON.stringify(scene)}`);
    });

    // 取证记账已在 startWindow 里随窗装好（type＋sid 尾 4）。
    await sendText(cx, '本轮口令是 X7Q9。用 edit 工具把文件 target.v 里的 wire a 改成 wire b（只动这一处）。完成后回「完成 X7Q9」，不要做其他任何事。');
    await waitFor('R1 落盘（target.v 含 wire b）', () => /wire\s+b/.test(fs.readFileSync(path.join(P1, 'target.v'), 'utf8')))
      .catch(async (e) => {
        const tail = await cx.evalExpr(`((document.querySelector('[data-workbench-ai-panel]')||{}).innerText || '').slice(-500)`).catch(() => '(线程读不出)');
        throw new Error(`${e.message}｜线程尾：${tail}`);
      });
    await waitIdle(cx, 'R1', 90000);
    const cp1 = readCps(P1).find((c) => c.id === 1);
    step(2, !!(cp1 && cp1.sha && cp1.userOrdinal === 1), 'R1：口令随行＋真改 target.v＋检查点 #1 带影子 sha', cp1 ? `sha=${String(cp1.sha).slice(0, 10)}` : '名册缺 #1');

    // ── [2] 杀 exe → 重起同一档案 ⇒ 线程灌回 ────────────────────────────────
    try { cx.ws.close(); } catch { }
    try { exeProc.kill(); } catch { }
    exeProc = null;
    await waitFor('旧 exe 收干净（CDP 口答不出）', async () => {
      try { await fetch(`http://127.0.0.1:${CDP}/json`); return false; } catch { return true; }
    }, 30000, 800);
    cx = await startWindow('窗B');
    consoleTail = cx.consoleTail;
    const s2 = await cx.evalExpr(`[...document.querySelectorAll('[data-workbench-ai-user-message]')].map((x) => x.textContent || '')`);
    step(3, !!(s2.length === 1 && s2[0].includes('口令是 X7Q9')), '①杀 App 重开⇒线程从 localStorage 原样灌回', JSON.stringify(s2).slice(0, 120));

    // ── [3] R2 口令应答（会话真续上）＋名册 sessionAlive ─────────────────────
    await waitFor('opencode 选项就绪（窗B）', () => cx.evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      const o = s && [...s.options].find((x) => x.value === 'opencode');
      return !!(o && !o.disabled);
    })()`), 60000);
    await cx.evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      s.value = 'opencode'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;
    })()`);
    await waitFor('「谁在答」变 opencode（窗B）', () => cx.evalExpr(`(document.querySelector('[data-workbench-ai-status]')?.textContent || '').includes('opencode')`), 30000);
    // ⚠ 判据读**增量**（R1 的用户消息文本里就印着口令——全量 includes 恒真＝假绿，首跑修）：
    //   发 R2 前记线程长度，答得上与否只看 R2 之后新长出来的那段（助手的回答）。
    const threadLen0 = await cx.evalExpr(`((document.querySelector('[data-workbench-ai-panel]') || {}).innerText || '').length`);
    await sendText(cx, '我刚才给你的口令是什么？只回答那四个字符，不要做其他任何事。');
    await waitIdle(cx, 'R2');
    const threadDelta = await cx.evalExpr(`((document.querySelector('[data-workbench-ai-panel]') || {}).innerText || '').slice(${threadLen0})`);
    const cpsB = await cx.evalExpr(`window.__TAURI__.core.invoke('agent_oc_checkpoints', {})`);
    const cp1B = (cpsB || []).find((c) => c.id === 1);
    step(4, !!(threadDelta.includes('X7Q9') && cp1B && cp1B.sessionAlive === true), '②R2 答得上口令（会话真续上）＋③名册 cp1 sessionAlive=true', `sessionAlive=${cp1B && cp1B.sessionAlive} 增量尾=${threadDelta.slice(-80)}`);

    // ── [4] 重启后对 cp1「仅会话」回滚成立（落定＝线程截到 0） ───────────────
    await cx.evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('名册行到场', () => cx.evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 1`), 30000);
    await cx.evalExpr(`document.querySelector('[data-vv-cp-rewind="1:session"]').click()`);
    const s4ok = await waitFor('仅会话落定（线程 0 条用户消息）', () => cx.evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length === 0`), 90000).then(() => true).catch(() => false);
    step(5, s4ok, '④重启后 cp1「仅会话」回滚成立（落定截到 0——revert 走 resume 的同一会话）', `truncated=${s4ok}`);

    // ── [5] 卫生 ────────────────────────────────────────────────────────────
    const pageErr = consoleTail.filter((l) => l.startsWith('[pageerror]'));
    step(6, pageErr.length === 0, '全程无 pageerror', pageErr.slice(0, 2).join('|'));
  } catch (e) {
    step('FATAL', false, '真机闸自身出岔', `${String(e && e.message || e).slice(0, 300)}｜exe 尾日志：${exeLog.slice(-2400)}`);
    const evDump = await (async () => { try { return await cx.evalExpr(`(window.__vvEvLog || []).join(' → ')`); } catch { return '(读不出)'; } })();
    console.log('页内 op:agent 事件全序列：', evDump);
    console.log('页控制台尾：');
    consoleTail.slice(-14).forEach((l) => console.log('   ' + l));
  } finally {
    cleanup();
  }
  console.log(`\nr428-real-resume-gate: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail > 0 ? 1 : 0);
})();
