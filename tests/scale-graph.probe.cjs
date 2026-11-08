// graph 肥胖靶·量测本体（本批①）：图/模块维度的真机读数（块二文件数线性的另一条轴）。
// 每维：臂 + 耗时 + 结果颗数 + exe RSS 前后差。超时/炸＝拐点照实记（⛔ 顺手改——量出来的事先报）。
// 跑法：`node tests/scale-graph-gen.cjs` → cargo build → vite 1420 在跑 → `node tests/scale-graph.probe.cjs`
// （真机专跑——真开 tauri 窗＋真 MCP 管道，⛔ 进 run-all）
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync, execSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'scale-graph');
const CDP = '9347';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); } };

// 本机信任域①：桌面 exe 的管名＝基名＋nonce——本探针与 exe 两边按同一颗 VV_MCP_NONCE 现算
// （nonce 段外部推不出；⛔ 省掉它＝连不上新桥还以为是旧病回潮）
const VV_MCP_NONCE = `n${process.pid}`;
function pipeNameFor(rootFsPath) {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return `\\\\.\\pipe\\vv-mcp-${crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12)}-${VV_MCP_NONCE}`;
}
let pipeSeq = 0;
function mcpCall(tool, args, timeoutMs = 120000) {
  pipeSeq += 1;
  const id = pipeSeq;
  return new Promise((resolve) => {
    const conn = net.createConnection(pipeNameFor(PROJ));
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { conn.destroy(); resolve({ __timeout: true }); }, timeoutMs);
    conn.on('connect', () => conn.write(JSON.stringify({ id, tool, args }) + '\n'));
    conn.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const nl = buf.indexOf(0x0a);
      if (nl >= 0) { clearTimeout(timer); conn.end(); try { resolve(JSON.parse(buf.subarray(0, nl).toString('utf8').trim())); } catch { resolve({ __badjson: true }); } }
    });
    conn.on('error', () => { clearTimeout(timer); resolve({ __connerr: true }); });
  });
}
function rssOf(pid) {
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64" 2>$null`, { encoding: 'utf8', windowsHide: true });
    return Number(out.trim()) || 0;
  } catch { return 0; }
}
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        // ⚠ CDP returnByValue 把 Error 序列化成 {}（属性不可枚举）——异常面翻成可读形，⛔ 当应答
        const v = r.result?.result?.value;
        if (v === undefined && (r.result?.exceptionDetails || r.result?.result?.subtype === 'error')) {
          return { __err: JSON.stringify(r.result?.exceptionDetails || r.result?.result).slice(0, 200) };
        }
        return v;
      };
      resolve({ evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
let rpcSeq = 0;
async function rpc(evalExpr, method, args, timeoutMs = 60000) {
  rpcSeq += 1;
  const id = `sg-${rpcSeq}`;
  // 应答分发一次性挂好（await listen 注册落成再发枪——fire-and-forget 挂听在慢窗上吃过「应答 {}」暗亏）
  await evalExpr(`(async () => {
    if (window.__vvArmed) return true;
    window.__vvPend = {};
    const un = await window.__TAURI__.event.listen('vvh-message', (e) => { const p = e.payload; if (p && p.vvh === 'res' && window.__vvPend[p.id]) { window.__vvPend[p.id](p); delete window.__vvPend[p.id]; } });
    window.__vvUn = un; window.__vvArmed = true; return true;
  })()`);
  const expr = `(async () => await new Promise((resolve) => {
    const to = setTimeout(() => resolve({ __timeout: true }), ${timeoutMs});
    window.__vvPend[${JSON.stringify(id)}] = (p) => { clearTimeout(to); resolve(p); };
    window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: ${JSON.stringify(method)}, args: ${JSON.stringify(args)} }) });
  }))()`;
  return evalExpr(expr);
}

(async () => {
  if (!fs.existsSync(EXE)) { console.log('FAIL :: debug exe 不在'); process.exit(1); }
  if (!fs.existsSync(path.join(PROJ, 'wide.djs'))) { console.log('FAIL :: 先跑 scale-graph-gen.cjs'); process.exit(1); }
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) { console.log('FAIL :: vite 1420 没在跑'); process.exit(1); }
  const profile = path.join(os.tmpdir(), `vv-sgraph-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, VV_MCP_NONCE, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  try {
    let page = null;
    for (let i = 0; i < 90 && !page; i++) {
      await sleep(1000);
      try { page = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')); } catch { }
    }
    const { evalExpr } = await connectWs(page);
    // 页重置不定窗（并行线 HMR 会整页重载＝__TAURI__ 蒸发）——枪前先验桥在场，⛔ 拿异常面当应答
    for (let i = 0; i < 40; i++) {
      const ok = await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
      if (ok === true) break;
      await sleep(500);
    }
    // 桥：只在 agentRun 后 ensure（块二实证）——先带桥。
    // ⚠ 慢窗上会撞「页正在被 HMR 重载」：枪落进将死的上下文＝invoke 抛 Error＝CDP returnByValue 收成 {}。
    //   信封外应答（无 vvh 键）一律不当应答——等页落定重打，至多 3 轮（p57 闸的 ensureArmed 同族纪律）。
    let ar = null;
    for (let round = 1; round <= 3; round++) {
      const alive = await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
      if (!alive) { log(`agentRun 第 ${round} 轮：页桥不在场，等落定…`); await sleep(2000); continue; }
      ar = await rpc(evalExpr, 'agentRun', { sessionId: 'sgraph-bridge', prompt: '桥先起' });
      if (ar && ar.vvh === 'res') break;
      log(`agentRun 第 ${round} 轮：应答非信封（${JSON.stringify(ar).slice(0, 120)}）——页重置窗，等落定重打…`);
      await sleep(2000);
    }
    log(`agentRun 应答：${JSON.stringify(ar).slice(0, 220)}`);
    let bridgeUp = false;
    let lastErr = '';
    for (let i = 0; i < 60 && !bridgeUp; i++) {
      const p = await mcpCall('sys.ping', {}, 3000); bridgeUp = !!(p && p.ok);
      if (!bridgeUp) { lastErr = JSON.stringify(p).slice(0, 120); await sleep(500); }
    }
    if (!bridgeUp) log(`桥探活末读：${lastErr}`);
    hard('MCP 桥起', bridgeUp);
    if (!bridgeUp) throw new Error('桥没起——后面全是空尺');

    const mb = (b) => (b / 1048576).toFixed(1);
    const measure = async (tag, tool, args, countOf) => {
      const rssB = rssOf(proc.pid);
      const tA = Date.now();
      const r = await mcpCall(tool, args);
      const ms = Date.now() - tA;
      const rssA = rssOf(proc.pid);
      const n = r && r.ok ? countOf(r.result || {}) : '?';
      const face = r && r.__timeout ? '⏱ 超时' : (r && r.ok ? 'ok' : `非 ok：${JSON.stringify(r).slice(0, 140)}`);
      log(`${tag}：${ms}ms｜${n}｜RSS ${mb(rssB)}→${mb(rssA)}MB｜${face}`);
      return { r, ms };
    };

    log('—— 画布族：wide.djs（12000 cells，2000 平行链）——');
    const wread = await measure('graph.read wide', 'graph.read', { path: 'wide.djs' }, (d) => `cells ${Array.isArray(d.cells) ? d.cells.length : '?'}｜total ${d.total}｜truncated=${d.truncated}`);
    hard('graph.read wide：64KB 回包帽如实截断（truncated:true＋total=10000＝6000 器件+4000 网 报全貌，⛔ 截断冒充全图）',
      !!(wread.r && wread.r.ok && wread.r.result.truncated === true && wread.r.result.total === 10000),
      JSON.stringify(wread.r && wread.r.result).slice(0, 160));
    await measure('graph.loops wide', 'graph.loops', { path: 'wide.djs' }, (d) => `loops ${Array.isArray(d.loops) ? d.loops.length : '?'}`);
    const drc = await measure('graph.drc wide', 'graph.drc', { path: 'wide.djs' }, (d) => `issues ${Array.isArray(d.issues) ? d.issues.length : '?'}`);
    const drcN = drc.r && drc.r.ok && Array.isArray(drc.r.result.issues) ? drc.r.result.issues.length : -1;
    hard('graph.drc wide：完整模型上伪影清零（层拆前 5812 颗截断伪影 dead-link——⛔ 假警）', drcN >= 0 && drcN < 100, `issues=${drcN}（层拆前 5812）`);
    await measure('graph.cone wide（in_0 fanout）', 'graph.cone', { path: 'wide.djs', from: { cell: 'in_0', port: 'out' }, direction: 'fanout' }, (d) => `cone cells ${d.cone && Array.isArray(d.cone.cells) ? d.cone.cells.length : '?'}`);
    await measure('graph.timingShape wide', 'graph.timingShape', { path: 'wide.djs' }, (d) => `maxLevels ${JSON.stringify(d.inputToReg && d.inputToReg.maxLevels)}`);
    const imp = await measure('graph.impact wide（target g_1000）', 'graph.impact', { path: 'wide.djs', target: { cell: 'g_1000' } }, (d) => `direct cells ${d.direct && Array.isArray(d.direct.cells) ? d.direct.cells.length : '?'}`);
    hard('graph.impact wide：完整模型上真答（层拆后 g_1000 在场）', !!(imp.r && imp.r.ok), JSON.stringify(imp.r).slice(0, 160));

    log('—— 画布族：deep.djs（3002 cells，1000 串链）——');
    await measure('graph.read deep', 'graph.read', { path: 'deep.djs' }, (d) => `cells ${Array.isArray(d.cells) ? d.cells.length : '?'}`);
    // 2026-11-08 层拆后（graph_model_json 完整模型层）：千门链必须全真走通——这层腿＝层拆的**真机钉**
    // （修复前的病在案：cone 只见 4/1002 照报 truncated:false／drc 5812 颗截断伪影 dead-link）。
    const dpath = await measure('graph.paths deep（head→tail mode all——链长 1000 ≫ 帽 64）', 'graph.paths', { path: 'deep.djs', from: { cell: 'head', port: 'out' }, to: { cell: 'tail', port: 'in' }, mode: 'all' }, (d) => `paths ${Array.isArray(d.paths) ? d.paths.length : '?'}`);
    // 路径长帽 64 边（schema 在册）：1000 门链全链路超帽 ⇒ paths 0＝帽的读数（连通性由 cone 那格证）。
    hard('graph.paths deep：臂活着＋帽读数如实（paths 0＝长帽 64≪1000，⛔ 截断图 BAD_ARGS 那副旧脸）',
      !!(dpath.r && dpath.r.ok), JSON.stringify(dpath.r).slice(0, 160));
    const dcone = await measure('graph.cone deep（head fanout——层拆真机钉）', 'graph.cone', { path: 'deep.djs', from: { cell: 'head', port: 'out' }, direction: 'fanout' }, (d) => `cone cells ${d.cone && Array.isArray(d.cone.cells) ? d.cone.cells.length : '?'}`);
    const coneN = dcone.r && dcone.r.ok && dcone.r.result.cone && dcone.r.result.cone.cells ? dcone.r.result.cone.cells.length : -1;
    hard('graph.cone deep：千门链 1002 颗全走通（⛔ 截断图默答——层拆前那颗病的真机钉）', coneN === 1002, `cone=${coneN}`);
    if (dcone.r && dcone.r.ok && dcone.r.result.truncated !== false) log('  ⚠ cone truncated 非 false＝模型完整性语义破（裁定①）：' + JSON.stringify(dcone.r.result.truncated));
    await measure('graph.timingShape deep', 'graph.timingShape', { path: 'deep.djs' }, (d) => `maxLevels ${JSON.stringify(d.inputToReg && d.inputToReg.maxLevels)}`);

    log('—— 层次族：compile.hierarchy ——');
    const hdeep = await measure('hierarchy chain.v（1000 深链）', 'compile.hierarchy', { entry: 'chain.v' }, (d) => `total ${d.total} truncated=${d.truncated}`);
    hard('深链读数在场', !!(hdeep.r && hdeep.r.ok));
    const hwide = await measure('hierarchy wide.v（2000 平铺）', 'compile.hierarchy', { entry: 'wide.v' }, (d) => `total ${d.total}`);
    hard('宽扇读数在场', !!(hwide.r && hwide.r.ok));

    log(`内存收尾：exe RSS ${mb(rssOf(proc.pid))}MB`);
    console.log(`\n== scale-graph-probe: PASS ${pass} / FAIL ${fail}（读数照实进报告，拐点⛔ 顺手改） ==`);
    process.exitCode = fail === 0 ? 0 : 1;
  } catch (e) {
    console.log('  FAIL 探针炸 ::', String(e && e.message || e).slice(0, 260));
    process.exitCode = 1;
  } finally {
    try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  }
})();
