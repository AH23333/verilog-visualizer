// 深度测试 DT-2 降级真机探针：**回滚机理（模型无关面）**——zen 免费档配额死（2026-11-05 实锤
// "Free usage exceeded, subscribe to Go" 账户级）＝真模型编辑链今天跑不了；但检查点/影子/回滚的
// **机理面**（影子罩外部改动、仅代码/仅会话/回滚之回滚、回滚中发话的竞态）一颗模型都不要——
// 模型轮挂 retry 用 abort 真收口（机理已直验：350ms 落 done），文件改动由探针手写扮演
// （＝sys.exec 副作用/用户手改的等价物——影子网抓的是工作树不是谁改的）。
//
// ⚠ 本档是**探针**不是闸：判读靠人看读数（四件齐打在日志里），⛔ 进 run-all GATES。
// 起法：node tests/dt-rewind-mech.probe.cjs   （vite 1420 在跑则复用；exe 需当日构建）
//
// 剧本（scratch 工程 %TEMP%，全程不碰真仓）：
//   R1 发话（句①）→ 检查点 #1 落（名册可读）→ abort 收口
//   X  外部手写 target2.v（扮演 sys.exec 副作用/用户手改）
//   R2 发话（句②）→ 检查点 #2 落 → abort 收口
//   A  坞里 cp1「仅代码」⇒ 期望 target2.v 被摘（影子罩住外部改动＝③的证据）
//   B  回滚之回滚：名册多出的保全颗「仅代码」⇒ target2.v 回魂（②的再退证据）
//   C  cp1「仅会话」⇒ 线程截到 0 条用户消息＋target2.v 在场（T0 罩住⛔连带还原）
//   D  刁钻①：仅会话在途时再发一句 ⇒ 实际行为照实记录（收/拒/乱——记读数不定罪）
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const OC_BIN = path.join(REPO, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const CDP = '9335';
const VITE = 'http://localhost:1420';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(6)}ms] ${s}`);

const P1 = path.join(os.tmpdir(), `vv-dt2-${process.pid}`);
const cpsFile = () => path.join(P1, '.vv', 'agent-checkpoints.json');
const readCps = () => { try { return JSON.parse(fs.readFileSync(cpsFile(), 'utf8')).checkpoints || []; } catch { return []; } };

async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails));
        return r.result?.result?.value;
      };
      resolve({ send, evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
async function waitFor(label, fn, timeout = 90000, stepMs = 1500) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

(async () => {
  fs.rmSync(P1, { recursive: true, force: true });
  fs.mkdirSync(P1, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: P1 });
  fs.writeFileSync(path.join(P1, 'target.v'), 'module top;\n  wire a;\nendmodule\n');
  execFileSync('git', ['add', 'target.v'], { cwd: P1 });
  execFileSync('git', ['-c', 'user.email=vv@test', '-c', 'user.name=vv', 'commit', '-q', '-m', 'init'], { cwd: P1 });
  log(`前置：scratch=${P1}（git 仓＋target.v）`);

  // vite（1420 在跑则复用）
  let viteProc = null;
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) {
    viteProc = spawn(process.execPath, [path.join(REPO, 'node_modules/vite/bin/vite.js'), '--port', '1420', '--strictPort'], { cwd: REPO, stdio: 'ignore', windowsHide: true });
    await waitFor('vite 起服', async () => (await fetch(VITE).catch(() => null))?.ok, 60000, 1000);
  }
  log(`vite：${viteUp ? '复用在跑的 1420' : '自起'}`);

  const profile = path.join(os.tmpdir(), `vv-dt2-wv2-${process.pid}`);
  const exe = spawn(EXE, [], {
    cwd: P1,
    env: { ...process.env, VV_OPENCODE_BIN: OC_BIN, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  exe.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  exe.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  const cleanup = () => {
    try { exe.kill(); } catch { }
    try { if (viteProc) viteProc.kill(); } catch { }
    try { fs.rmSync(P1, { recursive: true, force: true }); } catch { }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  };
  process.on('exit', cleanup);

  try {
    const page = await waitFor('CDP app.html 页', async () => {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
      return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
    }, 90000, 2000);
    const { evalExpr } = await connectWs(page);
    await waitFor('AI 面板挂上', () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 60000, 1500);
    log('起窗：exe＋CDP＋AI 面板在');

    // 切 opencode 后端
    await waitFor('opencode 选项就绪', () => evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-backend]'); const o = s && [...s.options].find((x) => x.value === 'opencode'); return !!(o && !o.disabled); })()`), 60000);
    await evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-backend]'); s.value = 'opencode'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await waitFor('「谁在答」变 opencode', () => evalExpr(`(document.querySelector('[data-workbench-ai-status]')?.textContent || '').includes('opencode')`), 30000);
    log('后端：opencode');

    const send = (text) => evalExpr(`(() => {
      const ta = document.querySelector('[data-workbench-ai-panel] textarea');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, ${JSON.stringify(text)});
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || ''));
      if (!btn || btn.disabled) return false;
      btn.click();
      return true;
    })()`);
    const abort = () => evalExpr(`window.__TAURI__.core.invoke('agent_oc_abort').then(() => true, (e) => String(e))`);
    const idle = () => evalExpr(`!document.querySelector('[data-workbench-ai-panel] .codicon-debug-stop')`);

    // ── R1：句① → 检查点 #1 → abort 收口 ─────────────────────────────────
    await send('第一句（DT2 降级：模型轮必挂 retry，检查点照落）');
    await waitFor('检查点 #1 落册', () => readCps().some((c) => c.id === 1 && c.sha), 60000, 1000);
    log('R1：检查点 #1 带 sha 落册（影子在模型轮之前就位——设计如此）');
    await sleep(6000); // 让 retry 进态
    log(`R1 abort：${await abort()}`);
    await waitFor('R1 收口（停止图标消失）', idle, 30000, 1000);
    log('R1：abort 后真收口');

    // ── X：外部手写 target2.v（sys.exec 副作用/用户手改等价物） ─────────────
    fs.writeFileSync(path.join(P1, 'target2.v'), 'module external_edit;\nendmodule\n');
    log('X：外部改动落盘（target2.v）——不经 agent 工具');

    // ── R2：句② → 检查点 #2 → abort ──────────────────────────────────────
    await waitFor('发送钮复归', () => evalExpr(`(() => { const b = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((x) => /发送|Send/.test(x.textContent || '')); return b && !b.disabled; })()`), 30000, 800);
    await send('第二句');
    await waitFor('检查点 #2 落册', () => readCps().some((c) => c.id === 2 && c.sha), 60000, 1000);
    await sleep(6000);
    log(`R2 abort：${await abort()}`);
    await waitFor('R2 收口', idle, 30000, 1000);
    const usersBefore = await evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length`);
    log(`R2：检查点 #2 落册；线程用户消息 ${usersBefore} 条`);

    // ── A：cp1「仅代码」⇒ target2.v 应被摘（③ sys.exec/外部改动在网内的证据） ──
    await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('名册行到场', () => evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 2`), 30000);
    await evalExpr(`document.querySelector('[data-vv-cp-rewind="1:code"]').click()`);
    await waitFor('cp1 仅代码落定', () => !fs.existsSync(path.join(P1, 'target2.v')), 60000, 1000);
    const cpsA = readCps();
    const safety = cpsA.find((c) => c.userOrdinal === 0);
    log(`A：cp1 仅代码 ⇒ target2.v 摘掉 ✅（外部改动在影子网内）；保全颗=${safety ? '#' + safety.id + '（带 sha=' + !!safety.sha + '）' : '缺'}`);
    log(`A 线程用户消息仍 ${await evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length`)} 条（仅代码不动会话）`);

    // ── B：回滚之回滚（保全颗「仅代码」⇒ target2.v 回魂） ───────────────────
    if (safety) {
      await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
      await waitFor('名册行重排', () => evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 3`), 30000);
      await evalExpr(`document.querySelector('[data-vv-cp-rewind="${safety.id}:code"]').click()`);
      await waitFor('保全回退落定（target2.v 回魂）', () => fs.existsSync(path.join(P1, 'target2.v')), 60000, 1000);
      log(`B：回滚之回滚 ⇒ target2.v 回魂 ✅（退错了能救回来）`);
    } else {
      log('B：保全颗缺席——本格证不到（记红）');
    }

    // ── C：cp1「仅会话」⇒ 线程截到 0＋target2.v 不动（T0 罩住） ──────────────
    await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('名册行在', () => evalExpr(`!!document.querySelector('[data-vv-cp-rewind="1:session"]')`), 30000);
    await evalExpr(`document.querySelector('[data-vv-cp-rewind="1:session"]').click()`);
    await waitFor('仅会话落定（线程 0 条用户消息）', () => evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length === 0`), 90000, 1500);
    const cFiles = fs.existsSync(path.join(P1, 'target2.v'));
    log(`C：cp1 仅会话 ⇒ 线程截到 0 ✅；target2.v ${cFiles => cFiles} ${''}在场=${cFiles}（T0 罩住＝代码面没动）`);

    // ── D：刁钻①——仅会话在途时再发一句（实际行为照实记录） ──────────────────
    // 重来一颗仅会话（先再发两句垫出可截的会话）——哦线：截过一次后会话只剩 0 条，
    // 直接对 cp2 发「仅会话」并在 rewound 落窗前插一句。
    await send('垫刀一句');
    await waitFor('垫刀检查点落册', () => readCps().length >= 3, 60000, 1000);
    await sleep(4000);
    await abort();
    await waitFor('垫刀收口', idle, 30000, 1000);
    await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('名册行在 D', () => evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 2`), 30000);
    const cp2 = readCps().find((c) => c.id === 2);
    await evalExpr(`document.querySelector('[data-vv-cp-rewind="${cp2.id}:session"]').click()`);
    const sentMid = await send('回滚在途插话');
    await sleep(3000);
    const dRead = await evalExpr(`({
      users: document.querySelectorAll('[data-workbench-ai-user-message]').length,
      cps: ${readCps().length},
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
    })`);
    log(`D：仅会话在途插一句 ⇒ 发送=${sendMid === false ? '被拦（钮停用/面板不在）' : '收下'}；读数 ${JSON.stringify(dRead)}（照实记，⛔ 定罪）`);

    log('—— DT-2 降级探针收工（读数全在上方，四件齐）——');
  } catch (e) {
    log(`FATAL：${String(e && e.message || e).slice(0, 300)}｜exe 日志尾：${exeLog.slice(-300)}`);
    process.exitCode = 1;
  } finally {
    cleanup();
  }
})();
