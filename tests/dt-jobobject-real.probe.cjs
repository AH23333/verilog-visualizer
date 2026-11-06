// 深度实测·审查线 P1-1 Rust 半真机证：**Job Object 进程树收口**（⛔ 进 run-all GATES——探针档）。
// 形状：真 exe（当货 cargo build，含 Job Object）＋vite（1420 在跑则复用）＋CDP 9336。
// 四路径（每路一颗鲜 exe）：
//   A 杀父（taskkill /F——exe 暴毙）：Job 必须整树收（sidecar node＋opencode.exe 全灭，计时）
//   B 关窗（taskkill 不带 /F＝WM_CLOSE）：优雅链＋Job 兜底，全灭
//   C 换根（swap_project_root）：ensure 杀旧 sidecar——旧树全灭；新根发话后新树独活
//   D 早夭（VV_OPENCODE_BIN 指 node.exe——server 起即夭）：fail 支 killTree，零孤儿＋错误上屏
// 判据：路径后 3s（关窗 5s）opencode.exe 与属 exe 的 sidecar node 一颗不剩；耗时照实记。
// 重启链注（剧本纪律）：setx 只对未来进程生效——本探针**显式带 env**（VV_OPENCODE_MODEL/BIN），
//   ⛔ 赌 setx 落没落；模型＝zhipu/glm-4.5-air（zen 免费档配额死，§12.4 备选线）。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync, execSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const OC_BIN = path.join(REPO, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const CDP = '9336';
const VITE = 'http://localhost:1420';
const MODEL = 'zhipu/glm-4.5-air';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);

const P1 = path.join(os.tmpdir(), `vv-job-${process.pid}`);
const P2 = path.join(os.tmpdir(), `vv-job2-${process.pid}`);

/** node.exe/opencode.exe 进程快照（pid/name/ppid——tasklist 没有 ppid，走 CIM）。 */
function procs() {
  try {
    const out = execSync(
      'powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'node.exe\' OR Name=\'opencode.exe\'\\" | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"',
      { encoding: 'utf8', windowsHide: true },
    );
    const j = JSON.parse(out || '[]');
    return Array.isArray(j) ? j : [j];
  } catch { return []; }
}
const ocCount = () => procs().filter((p) => p.Name === 'opencode.exe').length;
/** 属 exePid 的 sidecar（node.exe 直接子代）与 server（sidecar 的子代）全体。 */
function treeOf(exePid) {
  const all = procs();
  const sidecars = all.filter((p) => p.ParentProcessId === exePid && p.Name === 'node.exe');
  const servers = all.filter((p) => sidecars.some((s) => s.ProcessId === p.ParentProcessId));
  return { sidecars, servers };
}
/** 属这颗 exe 的 server pid 集（2026-11-06：全机计数撞见外来户 opencode serve --port=4871＝
 *  D 路「oc=0」假红——判据从此只认属树口径，⛔ 全机数）。 */
const serverPidsOf = (exePid) => treeOf(exePid).servers.map((s) => s.ProcessId);

async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 200));
        return r.result?.result?.value;
      };
      resolve({ evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
async function waitFor(label, fn, timeout = 90000, stepMs = 1500) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 140) : ''}`);
}

const wv2s = [];
const exes = [];   // 起过的 exe 全记（FATAL 中途死在 bootExe 里时各支路的 killExe 走不到——finally 兜底全杀）
/** GLM key 从 .env 现读进子进程（setx 只对未来进程生效＝本会话没有；⛔ 打印明文）。 */
function zhipuKey() {
  try {
    for (const ln of fs.readFileSync('D:/Py/PyCharmProjects/Langchain/lc-course/.env', 'utf8').split(/\r?\n/)) {
      const m = /^\s*ZHIPU_API_KEY\s*=\s*(.*)$/.exec(ln);
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch { }
  return '';
}
const ZHIPU = zhipuKey();

/** 起一颗鲜 exe（envExtra 在**默认之后**＝覆写真生效——D 路指假 bin 全靠它），回 {proc, evalExpr}。 */
async function bootExe(root, envExtra = {}) {
  const profile = path.join(os.tmpdir(), `vv-job-wv2-${process.pid}-${wv2s.length}`);
  wv2s.push(profile);
  const proc = spawn(EXE, [], {
    cwd: root,
    env: {
      ...process.env,
      VV_OPENCODE_BIN: OC_BIN, VV_OPENCODE_MODEL: MODEL,
      ...(ZHIPU ? { ZHIPU_API_KEY: ZHIPU } : {}),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      ...envExtra,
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
  const { evalExpr } = await connectWs(page);
  await waitFor('AI 面板挂上', () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 60000, 1500);
  return { proc, evalExpr, getLog: () => exeLog };
}

/** 切 opencode 后端＋发一句话（sidecar/server 由此真起）。 */
async function armAndSend(evalExpr, text) {
  await waitFor('opencode 选项就绪', () => evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-backend]'); const o = s && [...s.options].find((x) => x.value === 'opencode'); return !!(o && !o.disabled); })()`), 60000);
  await evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-backend]'); s.value = 'opencode'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor('「谁在答」变 opencode', () => evalExpr(`(document.querySelector('[data-workbench-ai-status]')?.textContent || '').includes('opencode')`), 30000);
  await evalExpr(`(() => {
    const ta = document.querySelector('[data-workbench-ai-panel] textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, ${JSON.stringify(text)});
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || '')).click();
    return true;
  })()`);
}

(async () => {
  const ONLY = (process.env.DT_ONLY || '').toUpperCase();   // DT_ONLY=CD＝只跑 C/D（复读 A/B 省两分钟）
  const want = (x) => !ONLY || ONLY.includes(x);
  for (const [p, git] of [[P1, true], [P2, false]]) {
    fs.rmSync(p, { recursive: true, force: true });
    fs.mkdirSync(p, { recursive: true });
    fs.writeFileSync(path.join(p, 'a.v'), 'module a;\nendmodule\n');
    // RPC 面 agentRun 的后端读工程配置（缺省 mock＝碰不到 agent_oc.ensure）——
    // P2 落 settings 写死 opencode＝C 路的 RPC 直发支真走 oc 臂；P1 同写对齐（面板发送不受影响）。
    fs.mkdirSync(path.join(p, '.vscode'), { recursive: true });
    fs.writeFileSync(path.join(p, '.vscode', 'settings.json'), '{"verilogViz.agent.backend":"opencode"}\n');
    if (git) {
      execFileSync('git', ['init', '-q'], { cwd: p });
      execFileSync('git', ['add', 'a.v'], { cwd: p });
      execFileSync('git', ['-c', 'user.email=vv@test', '-c', 'user.name=vv', 'commit', '-q', '-m', 'init'], { cwd: p });
    }
  }
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  let viteProc = null;
  if (!viteUp) {
    viteProc = spawn(process.execPath, [path.join(REPO, 'node_modules/vite/bin/vite.js'), '--port', '1420', '--strictPort'], { cwd: REPO, stdio: 'ignore', windowsHide: true });
    await waitFor('vite 起服', async () => (await fetch(VITE).catch(() => null))?.ok, 60000, 1000);
  }
  log(`前置：P1(git)=${path.basename(P1)} P2=${path.basename(P2)}｜vite=${viteUp ? '复用' : '自起'}｜模型=${MODEL}`);
  const R = {};
  const killExe = (proc, force) => {
    try { execFileSync('taskkill', force ? ['/F', '/PID', String(proc.pid)] : ['/PID', String(proc.pid)], { stdio: 'pipe' }); return true; }
    catch { return false; }
  };

  try {
    // ── A：杀父（taskkill /F＝exe 暴毙）→ Job 整树收 ─────────────────────
    if (want('A')) {
      const { proc, evalExpr } = await bootExe(P1);
      await armAndSend(evalExpr, '随便回我一句话就好。');
      await waitFor('opencode.exe 到场（sidecar/server 真起）', () => serverPidsOf(proc.pid).length >= 1, 60000, 1000);
      const tree = treeOf(proc.pid);
      log(`A 就绪：exe pid=${proc.pid}｜sidecar ${tree.sidecars.length} 颗｜属树 server ${tree.servers.length} 颗（全机 opencode.exe ${ocCount()} 颗——只读不写判据）`);
      const tk = Date.now();
      killExe(proc, true);
      await sleep(3000);
      const left = treeOf(proc.pid);
      R.A = { ocLeft: left.servers.length, sidecarLeft: left.sidecars.length, ms: Date.now() - tk };
      log(`A 杀父（/F）：${R.A.ms}ms 后 属树 server=${R.A.ocLeft}、属 exe 的 sidecar=${left.sidecars.length}（期望全 0——Job 整树收）`);
    }

    // ── B：关窗（taskkill 不带 /F＝WM_CLOSE）→ 优雅链/Job 兜底 ─────────────
    if (want('B')) {
      const { proc, evalExpr } = await bootExe(P1);
      await armAndSend(evalExpr, '再随便回一句。');
      await waitFor('opencode.exe 到场', () => serverPidsOf(proc.pid).length >= 1, 60000, 1000);
      const tk = Date.now();
      killExe(proc, false);
      await sleep(5000);
      const left = treeOf(proc.pid);
      R.B = { ocLeft: left.servers.length, sidecarLeft: left.sidecars.length, ms: Date.now() - tk };
      log(`B 关窗（WM_CLOSE）：${R.B.ms}ms 后 属树 server=${R.B.ocLeft}、属 exe 的 sidecar=${left.sidecars.length}（期望全 0）`);
    }

    // ── C：换根 → 下一枪 ensure 杀旧树（⚠ 换根那一刻旧树照活在册——ensure 惰性在发话时；
    //   判据＝换根前的 server pid 在新根发话后必须**死**，且活着的只剩新树）
    //   取证件（2026-11-06 补）：①swap 的 invoke 回执落账（此前 .then 吞掉＝换没换成看不见）；
    //   ②发话后读页内 __vvEvLog 有没有新 user 事件（⛔ catch 吞超时下「第二句根本没发」装成「ensure 没杀」）──
    if (want('C')) {
      const { proc, evalExpr } = await bootExe(P1);
      await armAndSend(evalExpr, '第一句。');
      await waitFor('opencode.exe 到场', () => serverPidsOf(proc.pid).length >= 1, 60000, 1000);
      const oldServerPids = serverPidsOf(proc.pid);
      // 取证②0：swap 前挂 window message 计数器——「root-swapped 事件到没到前端」直接量（⛔ 事后猜）
      await evalExpr(`window.__vvSwapSeen = []; window.addEventListener('message', (e) => { const d = e.data; if (d && d.vvh === 'push') window.__vvSwapSeen.push(d.op + ':' + (d.kind || '')); }); true`);
      const swapRet = await evalExpr(`window.__TAURI__.core.invoke('swap_project_root', { newRoot: ${JSON.stringify(P2)} }).then(() => 'ok', (e) => 'err:' + String(e))`);
      log(`C 取证①：swap_project_root 回执＝${JSON.stringify(swapRet)}`);
      await sleep(2500);
      const seen = await evalExpr(`JSON.stringify(window.__vvSwapSeen || [])`);
      log(`C 取证②0：swap 后 window message 收到的 push＝${seen}（root-swapped 在场＝事件腿到了前端）`);
      // 取证②h：swap 后 3s 直打 childrenOf('')＋树节文本对照——回包新根而树旧根＝病在 UnifiedTree 渲染/缓存；
      //   回包也旧根＝病在 RPC 层（②c 的 status 已回新根⇒基本排除，但这是 childrenOf 自己的臂，各问各的）
      await sleep(3000);
      const chRead = await evalExpr(`(async () => {
        const t = window.__TAURI__;
        const seen = [];
        const un = await t.event.listen('vvh-message', (e) => seen.push(e.payload));
        await t.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id:'dt2-c-ch', method:'childrenOf', args:{ path: '' } }) });
        await new Promise((r) => setTimeout(r, 2000));
        un();
        const hit = seen.find((p) => p && p.vvh === 'res' && p.id === 'dt2-c-ch');
        const d = hit && (hit.data || hit);
        return JSON.stringify({ got: !!hit, path: d && d.path, dirs: d && (d.dirs || []).map((x) => x.name), files: d && (d.files || []).map((x) => x.name) });
      })()`);
      log(`C 取证②h：换根后 childrenOf('') 回包＝${chRead}`);
      // 取证②i：TitleBar 工程名——修后应＝新根 basename（vv-job2-*）；照旧根名＝TitleBar 没订换根事件（缺陷③正主）
      const titleName = await evalExpr(`(document.querySelector('[data-titlebar-root] .tb-cc-name')||{}).textContent || ''`);
      log(`C 取证②i：换根后 TitleBar 工程名＝${JSON.stringify(titleName)}（期望 ${path.basename(P2)}）`);
      const titleOk = titleName === path.basename(P2);
      const remount = await waitFor('换根后 AI 面板重挂', () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 45000, 1500)
        .then(() => true, () => false);
      log(`C 取证②：换根后面板重挂＝${remount}`);
      if (!remount) {
        const dom = await evalExpr(`JSON.stringify({ panel: !!document.querySelector('[data-workbench-ai-panel]'), url: location.href.slice(-60), bodyText: (document.body.innerText || '').slice(0, 200) })`).catch((e) => `eval 抛：${String(e).slice(0, 100)}`);
        log(`C 取证②b：重挂不上那刻的 DOM＝${dom}`);
      }
      // 取证②c：换根后桥读数说什么根（r332 同款 tauri event 通道）——分清「事件没到／reload 没跑／桥回旧根」
      const stRead = await evalExpr(`(async () => {
        const t = window.__TAURI__;
        if (!t || !t.event) return 'NO_TAURI_EVENT';
        const seen = [];
        const un = await t.event.listen('vvh-message', (e) => seen.push(e.payload));
        await t.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id:'dt2-c-status', method:'status', args:{} }) });
        await new Promise((r) => setTimeout(r, 2500));
        un();
        const hit = seen.find((p) => p && p.vvh === 'res' && p.id === 'dt2-c-status');
        return JSON.stringify({ got: !!hit, root: hit && hit.data && hit.data.projectRoot, kinds: seen.map((p) => p && (p.vvh + ':' + (p.op || p.id || '?'))).slice(-8) });
      })()`);
      log(`C 取证②c：换根后 status 回执＝${stRead}`);
      let sentOk = false;
      if (remount) {
        const beforeEv = await evalExpr(`(window.__vvEvLog || []).length`);
        await armAndSend(evalExpr, '第二句。').then(() => { sentOk = true; }, (e) => log(`C 取证③：第二句发送抛了＝${String(e).slice(0, 120)}`));
        await sleep(3000);
        const afterEv = await evalExpr(`(window.__vvEvLog || []).length`);
        log(`C 取证④：发送动作＝${sentOk}｜__vvEvLog ${beforeEv}→${afterEv}（增量＝${afterEv - beforeEv}——0＝那一枪没进事件流＝ensure 从没被触发）`);
      } else {
        // 面板没重挂＝UI 发话通道缺席——ensure 的惰性触发点在「发话」，换 RPC 面直发 agentRun
        // （vvh_request→rpc_reply→agentRun 实体，与面板发送同一颗 ensure；读数照样问「旧树死没死」）。
        const rpcRet = await evalExpr(`window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id:'dt2-c2', method:'agentRun', args:{ sessionId:'dt2-c', prompt:'第二句（换根后 RPC 直发）' } }) }).then(() => 'ok', (e) => 'err:' + String(e).slice(0, 120))`);
        sentOk = rpcRet === 'ok';
        log(`C 取证④′：面板缺席⇒RPC 面直发 agentRun＝${JSON.stringify(rpcRet)}`);
      }
      // 等「旧 pid 真死」为真判据（属树口径——全机数会撞外来户）；30s 帽，死了再稳 2s 读终态
      await waitFor('换根后旧 server 死去', () => {
        const now = serverPidsOf(proc.pid);
        return oldServerPids.every((p) => !now.includes(p));
      }, 30000, 1500).catch(() => false);
      await sleep(2000);
      const nowPids = serverPidsOf(proc.pid);
      const oldAlive = oldServerPids.filter((p) => nowPids.includes(p));
      const after = treeOf(proc.pid);
      R.C = { oldAlive: oldAlive.length, afterOc: nowPids.length, afterSidecar: after.sidecars.length, swapRet, remount, sentOk, titleOk };
      log(`C 换根：换根前 server pid=[${oldServerPids.join(',')}] →新根发话后活着的旧颗=${oldAlive.length}（期望 0＝ensure 真杀了旧树）＋现 opencode.exe=${nowPids.length}/sidecar=${after.sidecars.length}（期望 1/1 独活新树）`);
      killExe(proc, true);
      await sleep(1500);
    }

    // ── D：早夭（假 bin＝server 起即夭）→ fail 支 killTree 零孤儿＋错误上屏 ──
    //   取证件（2026-11-06 补）：exe 的 stdout/stderr 尾部落账（fail 支走没走在那里有字）＋
    //   屏读数从 9s 一拍出炉改轮询 30s（错误上屏要等进程退出事件流回 UI，一拍＝三连坑那种瞬时态猜）。
    if (want('D')) {
      const nodeExe = process.execPath;
      const { proc, evalExpr, getLog } = await bootExe(P1, { VV_OPENCODE_BIN: nodeExe });
      await armAndSend(evalExpr, '发得出去但 server 必夭。');
      let thread = '';
      const errShown = await waitFor('错误行上屏', async () => {
        thread = await evalExpr(`((document.querySelector('[data-workbench-ai-panel]')||{}).innerText || '').slice(-4000)`).catch(() => '');
        return /opencode server 退出|sidecar 起不来|起不来（|MODULE_NOT_FOUND/i.test(thread);
      }, 30000, 1500).then(() => true, () => false);
      const oc = serverPidsOf(proc.pid).length;
      log(`D 取证：exe 日志尾＝${JSON.stringify(getLog().slice(-300))}`);
      R.D = { ocLeft: oc, errShown, tail: thread.slice(-120) };
      log(`D 早夭：opencode.exe=${oc}（期望 0——fail 支 killTree）｜错误上屏=${errShown}｜线程尾 ${JSON.stringify(thread.slice(-80))}`);
      log(`D 全窗（3000 字）＝${JSON.stringify(thread.slice(-3000))}`);
      killExe(proc, true);
      await sleep(1500);
    }

    const aOk = !R.A || (R.A.ocLeft === 0 && R.A.sidecarLeft === 0);
    const bOk = !R.B || (R.B.ocLeft === 0 && R.B.sidecarLeft === 0);
    const cOk = !R.C || (R.C.oldAlive === 0 && R.C.afterOc === 1 && R.C.afterSidecar === 1 && R.C.titleOk !== false);
    const dOk = !R.D || (R.D.ocLeft === 0 && R.D.errShown);
    log(`—— 判读：${R.A ? `A杀父=${aOk ? '✅' : '❌'}（${R.A.ms}ms）` : 'A跳过'} ${R.B ? `B关窗=${bOk ? '✅' : '❌'}（${R.B.ms}ms）` : 'B跳过'} ${R.C ? `C换根=${cOk ? '✅' : '❌'}` : 'C跳过'} ${R.D ? `D早夭=${dOk ? '✅' : '❌'}` : 'D跳过'}`);
    process.exitCode = aOk && bOk && cOk && dOk ? 0 : 1;
  } catch (e) {
    log(`FATAL：${String(e && e.message || e).slice(0, 260)}`);
    process.exitCode = 1;
  } finally {
    try { for (const p of exes) killExe(p, true); } catch { }
    try { for (const p of wv2s) fs.rmSync(p, { recursive: true, force: true }); } catch { }
    try { fs.rmSync(P1, { recursive: true, force: true }); fs.rmSync(P2, { recursive: true, force: true }); } catch { }
    try { if (viteProc) viteProc.kill(); } catch { }
  }
})();
