// 规模验证·量测本体（块二——⛔ 顺手改任何产品码）：5000 文件分层 Verilog 工程的真机读数。
// 量：①打开工程到可用 ②全量扫描（childrenOf 递归走树）③搜索一次（常见/稀有两档）
// ④graph.read 一颗分层模块（MCP 管道——桥只在 agentRun 后 ensure，探针先带桥）
// ⑤内存峰值（exe RSS＋webview JS 堆）。读数照实报，拐点就地记进报告（docs/SCALE_MEASURE_*）。
// 跑法：`node tests/scale-proj-gen.cjs` 造档 → cargo build → vite 1420 在跑 →
// `node tests/scale-real.probe.cjs`。（真机专跑——真开 tauri 窗，⛔ 进 run-all）
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync, execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'scale-proj');
const CDP = '9344';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);

// 本机信任域①：桌面 exe 的管名＝基名＋nonce——本探针与 exe 两边按同一颗 VV_MCP_NONCE 现算
// （nonce 段外部推不出；⛔ 省掉它＝连不上新桥还以为是旧病回潮）
const VV_MCP_NONCE = `n${process.pid}`;
function pipeNameFor(rootFsPath) {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return `\\\\.\\pipe\\vv-mcp-${crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12)}-${VV_MCP_NONCE}`;
}
let pipeSeq = 0;
function mcpCall(tool, args, timeoutMs = 60000) {
  pipeSeq += 1;
  const id = pipeSeq;
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(pipeNameFor(PROJ));
    let buf = Buffer.alloc(0);
    const timer = setTimeout(() => { conn.destroy(); resolve({ __timeout: true }); }, timeoutMs);
    conn.on('connect', () => conn.write(JSON.stringify({ id, tool, args }) + '\n'));
    conn.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const nl = buf.indexOf(0x0a);
      if (nl >= 0) { clearTimeout(timer); conn.end(); try { resolve(JSON.parse(buf.subarray(0, nl).toString('utf8').trim())); } catch { resolve({ __badjson: true }); } }
    });
    conn.on('error', (e) => { clearTimeout(timer); reject(e); });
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
        return r.result?.result?.value;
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
  const id = `scale-${rpcSeq}`;
  const expr = `(async () => await new Promise((resolve) => {
    const to = setTimeout(() => resolve({ __timeout: true }), ${timeoutMs});
    window.__vvPend = window.__vvPend || {};
    if (!window.__vvArmed) {
      window.__vvArmed = true;
      window.__TAURI__.event.listen('vvh-message', (e) => { const p = e.payload; if (p && p.vvh === 'res' && window.__vvPend[p.id]) { window.__vvPend[p.id](p); delete window.__vvPend[p.id]; } });
    }
    window.__vvPend[${JSON.stringify(id)}] = (p) => { clearTimeout(to); resolve(p); };
    window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: ${JSON.stringify(method)}, args: ${JSON.stringify(args)} }) });
  }))()`;
  return evalExpr(expr);
}

(async () => {
  if (!fs.existsSync(EXE)) { console.log('FAIL :: debug exe 不在'); process.exit(1); }
  const fileCount = (() => { let n = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name)); else n++; } }; walk(PROJ); return n; })();
  log(`工程：${fileCount} 颗文件 @ ${PROJ}`);
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) { console.log('FAIL :: vite 1420 没在跑'); process.exit(1); }

  const profile = path.join(os.tmpdir(), `vv-scale-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, VV_MCP_NONCE, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });
  try {
    // ── ① 打开工程到可用：spawn → CDP 页在 → 统一树首行渲染 ──
    const bootT0 = Date.now();
    let page = null;
    for (let i = 0; i < 90 && !page; i++) {
      await sleep(1000);
      try { page = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')); } catch { }
    }
    const cdpMs = Date.now() - bootT0;
    const { evalExpr } = await connectWs(page);
    let treeRows = 0;
    const treeT0 = Date.now();
    for (let i = 0; i < 240; i++) {
      treeRows = await evalExpr(`document.querySelectorAll('[data-workbench-section="u"] .ide-node').length`).catch(() => 0);
      if (treeRows > 0) break;
      await sleep(1000);
    }
    const treeMs = Date.now() - treeT0;
    log(`① 打开工程到可用：CDP 页 ${cdpMs}ms｜统一树首屏（${treeRows} 行）${treeMs}ms｜合计 ${Date.now() - bootT0}ms｜exe RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);

    // ── ② 全量扫描：childrenOf 递归走完整棵树 ──
    const walkT0 = Date.now();
    let dirs = 0, files = 0;
    const queue = [''];
    const seen = new Set();
    while (queue.length) {
      const d = queue.shift();
      if (seen.has(d)) continue;
      seen.add(d);
      const r = await rpc(evalExpr, 'childrenOf', { path: d });
      const data = (r && r.ok && r.data) || {};
      dirs += (data.dirs || []).length;
      files += (data.files || []).length;
      for (const sub of data.dirs || []) queue.push(d ? `${d}/${sub.name}` : sub.name);
    }
    const walkMs = Date.now() - walkT0;
    log(`② 全量扫描：${seen.size} 颗目录／${files} 颗文件（${dirs} 颗目录项）｜${walkMs}ms（childrenOf ${seen.size} 枪，均 ${(walkMs / Math.max(seen.size, 1)).toFixed(1)}ms/枪）｜exe RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);

    // ── ③ 搜索一次：常见词（module——全中）＋稀有词（单文件命中）──
    for (const [tag, query] of [['常见词 module', 'module'], ['稀有词 m0499x', 'm0499']]) {
      const sT0 = Date.now();
      const r = await rpc(evalExpr, 'searchInProject', { query, caseSensitive: false, regex: false, wholeWord: false });
      const sMs = Date.now() - sT0;
      const d = (r && r.ok && r.data) || {};
      log(`③ 搜索「${tag}」：${sMs}ms｜命中档 ${d.fileCount ?? '?'}／处 ${d.matchCount ?? '?'}｜truncated=${JSON.stringify(d.truncatedReason || null)}｜exe RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);
    }

    // ── ④ graph.read 一颗分层模块（管道——agent 面同径）──
    // ⚠ 桥⛔ 随 boot 起：mcpserver::ensure 只在 run_agent 闭包里（「桥先于 agent 起」）——
    //   直接连管＝ENOENT。先经 vvh_request 发一枪 agentRun（mock 后端零外部依赖）把桥带起来。
    await rpc(evalExpr, 'agentRun', { sessionId: 'scale-bridge', prompt: '桥先起（mock 后端零外部依赖）' });
    let bridgeUp = false;
    for (let i = 0; i < 40 && !bridgeUp; i++) {
      try { const p = await mcpCall('sys.ping', {}, 3000); bridgeUp = !!(p && p.ok); } catch { }
      if (!bridgeUp) await sleep(500);
    }
    log(`④ 桥探活：${bridgeUp ? '在' : '20s 没等到（ENOENT——ensure 没起？）'}`);
    const gT0 = Date.now();
    const g = await mcpCall('graph.read', { path: 'demo.djs' });
    const gMs = Date.now() - gT0;
    const gd = (g && g.ok && g.result) || {};
    log(`④ graph.read demo.djs：${gMs}ms｜cells ${Array.isArray(gd.cells) ? gd.cells.length : '?'}｜subcircuits ${Array.isArray(gd.subcircuits) ? gd.subcircuits.length : '?'}｜ok=${g.ok}${g.ok ? '' : ' ' + JSON.stringify(g).slice(0, 160)}`);

    // ── ⑤ 内存峰值 ──
    const heap = await evalExpr(`(performance.memory ? performance.memory.usedJSHeapSize : -1)`).catch(() => -1);
    log(`⑤ 内存峰值读数：exe RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB（WorkingSet64）｜webview JS 堆 ${(heap / 1048576).toFixed(1)}MB`);
    console.log('\n== 规模验证读数完（照实报——拐点与异常记进回报，⛔ 顺手改） ==');
  } catch (e) {
    console.log('FAIL 探针炸 ::', String(e && e.message || e).slice(0, 260));
    if (exeLog.trim()) console.log('exe 日志尾 ::', JSON.stringify(exeLog.slice(-300)));
  } finally {
    try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  }
  process.exit(0);
})();
