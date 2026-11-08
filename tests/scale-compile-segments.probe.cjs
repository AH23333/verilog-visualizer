// 规模验证·编译端到端分段量测（2026-11-08 队列①）：5000 级工程「编译→出图」逐段计时——
// A＝MCP compile.compileAndShow 真产品路径（宿主闭包＋推画布＋画布自取源编译渲染全链，冷含 Yosys WASM 装载）；
// C＝同一入口宿主侧闭包单价（compile.closure 直打闸内引擎）对照；B＝暖身重编。
// 埋点＝CDP 层包 invoke（⛔ 改产品码）。判读纪律：读数照实报，⛔ 顺手改。
// 跑法：`node tests/scale-proj-gen.cjs`（档不在才造）→ cargo build → vite 1420 在跑 →
// `node tests/scale-compile-segments.probe.cjs`。（真机专跑——真开 tauri 窗，⛔ 进 run-all）
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'scale-proj');
const CDP = String(9360 + (process.pid % 200));
const VITE = 'http://127.0.0.1:1420/';
const ENTRY = 'top.v';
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
function mcpCall(tool, args, timeoutMs = 300000) {
  const id = 1;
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
const readStats = (calls) => {
  const reads = calls.filter((x) => x.m === 'readSource');
  return {
    n: reads.length,
    win: reads.length ? Math.round(Math.max(...reads.map((x) => x.t + x.ms)) - Math.min(...reads.map((x) => x.t))) : 0,
    sum: Math.round(reads.reduce((a, x) => a + x.ms, 0)),
  };
};

(async () => {
  if (!fs.existsSync(EXE)) { console.log('FAIL :: debug exe 不在（先 cargo build）'); process.exit(1); }
  if (!fs.existsSync(PROJ)) { console.log('FAIL :: 工程档不在——先 node tests/scale-proj-gen.cjs'); process.exit(1); }
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) { console.log('FAIL :: vite 1420 没在跑'); process.exit(1); }

  const profile = path.join(os.tmpdir(), `vv-scaleseg-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, VV_MCP_NONCE, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const kill = () => { try { execSync(`taskkill /F /T /PID ${proc.pid}`, { stdio: 'pipe' }); } catch { } };
  try {
    let page = null;
    for (let i = 0; i < 90 && !page; i++) {
      await sleep(1000);
      try { page = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')); } catch { }
    }
    if (!page) { console.log('FAIL :: CDP 页 90s 没等到'); process.exit(1); }
    const { evalExpr } = await connectWs(page);
    // 等壳可用（状态栏颗数上屏＝清单链通了）；大工程上这拍本身慢，等并记。
    const bootT0 = Date.now();
    let bootMs = -1;
    for (let i = 0; i < 300; i++) {
      const ok = await evalExpr(`!!document.querySelector('[data-workbench-status-counts]') && /份源码/.test((document.querySelector('[data-workbench-status-counts]') || {}).textContent || '')`).catch(() => false);
      if (ok) { bootMs = Date.now() - bootT0; break; }
      await sleep(1000);
    }
    log(`壳可用（状态栏颗数上屏）${bootMs}ms｜exe RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);

    // 埋点：invoke 换皮记逐颗时戳（readSource/listSources/childrenOf/getAllBindings/getConfig）
    await evalExpr(`(() => {
      window.__seg = { calls: [] };
      const orig = window.__TAURI__.core.invoke;
      window.__TAURI__.core.invoke = function (cmd, a) {
        const m = (() => { try { return JSON.parse(a.msg).method; } catch { return cmd; } })();
        const t = performance.now();
        const p = orig.apply(this, arguments);
        Promise.resolve(p).finally(() => {
          if (['readSource', 'listSources', 'childrenOf', 'getAllBindings', 'getConfig'].includes(m)) {
            window.__seg.calls.push({ m, t, ms: performance.now() - t });
          }
        });
        return p;
      };
      return true;
    })()`);

    // 桥随 setup 暖起——探活即可。
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { const p = await mcpCall('sys.ping', {}, 3000); up = !!(p && p.ok); } catch { } if (!up) await sleep(500); }
    if (!up) { console.log('FAIL :: 桥 60s 没起'); kill(); process.exit(1); }

    // ── A. 首编（冷）真产品路径全链 ──
    const aT0 = Date.now();
    const compiled = await mcpCall('compile.compileAndShow', { path: ENTRY }, 300000);
    const aReplyMs = Date.now() - aT0;
    let cells = 0; let renderMs = -1;
    const rT0 = Date.now();
    for (let i = 0; i < 600; i++) {
      cells = await evalExpr(`document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length`).catch(() => 0);
      if (cells > 0) { renderMs = Date.now() - rT0; break; }
      await sleep(500);
    }
    const seg1 = JSON.parse((await evalExpr(`JSON.stringify(window.__seg.calls)`)) || '[]');
    const s1 = readStats(seg1);
    const byM1 = seg1.reduce((o, c) => { o[c.m] = (o[c.m] || 0) + 1; return o; }, {});
    log(`A 首编（冷）：MCP 回包 ${aReplyMs}ms（宿主闭包＋推画布）｜回包→出图 ${renderMs}ms｜画布自取 readSource ${s1.n} 枪 窗口 ${s1.win}ms 累计 ${s1.sum}ms｜旁路 ${JSON.stringify(byM1)}｜器件 ${cells} 颗｜RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);
    log(`  A 回包形状：ok=${compiled && compiled.ok} ${JSON.stringify(compiled && compiled.result).slice(0, 160)}`);

    // ── C. 对照：宿主侧闭包单价（⛔ 画布逐颗拉）──
    const cT0 = Date.now();
    const rc = await mcpCall('compile.closure', { entry: ENTRY });
    const cMs = Date.now() - cT0;
    const files = rc && rc.ok && rc.result && Array.isArray(rc.result.files) ? rc.result.files.length : JSON.stringify(rc).slice(0, 200);
    log(`C 宿主闭包（compile.closure ${ENTRY}）：${cMs}ms｜闭包 ${files} 颗｜RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);

    // ── B. 暖身重编（就地钮）──
    await evalExpr(`window.__seg.calls = []`);
    const warmAt = await evalExpr(`(() => { const b = document.querySelector('[data-testid="source-recompile"]'); if (!b) return null; const t = performance.now(); b.click(); return t; })()`);
    if (warmAt !== null) {
      const wT0 = Date.now();
      for (let i = 0; i < 300; i++) {
        const segNow = JSON.parse((await evalExpr(`JSON.stringify(window.__seg.calls)`)) || '[]');
        if (segNow.filter((x) => x.m === 'readSource').length > 0) { await sleep(2500); break; }
        if (Date.now() - wT0 > 150000) break;
        await sleep(500);
      }
      const seg2 = JSON.parse((await evalExpr(`JSON.stringify(window.__seg.calls)`)) || '[]');
      const s2 = readStats(seg2);
      log(`B 重编（暖）：readSource ${s2.n} 枪 窗口 ${s2.win}ms 累计 ${s2.sum}ms｜RSS ${(rssOf(proc.pid) / 1048576).toFixed(1)}MB`);
    } else {
      log('B 重编格跳过（就地钮不在）');
    }
    log('done');
  } finally {
    kill();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})();
