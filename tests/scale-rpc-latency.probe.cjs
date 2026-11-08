// 逐颗 readSource RPC 延迟显微（2026-11-08 性能批①「下一个杆」）：buildClosure 的 readText 是
// **串行 await**（shared/compileClosure.ts 一处一读）⇒ 闭包 N 颗＝N 枪串行 RPC，总价＝N×单枪延迟。
// 这颗探针量单枪延迟的真分布：串行 300 枪（同档小文件＋同档 repeat＝固定开销轴），
// 附带 50 枪 Promise.all 并发对照（若并发摊薄＝客户端并发化是零协议改动备选）。
// 判读纪律：读数照实报，⛔ 顺手改。跑法＝同 scale-compile-segments.probe.cjs（真 exe＋CDP，⛔ 进 run-all）。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'scale-proj');
const CDP = String(9360 + (process.pid % 200));
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);

async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('eval 失败');
        return r.result && r.result.result ? r.result.result.value : undefined;
      };
      resolve({ evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

(async () => {
  if (!fs.existsSync(EXE)) { console.log('FAIL :: debug exe 不在（先 cargo build）'); process.exit(1); }
  if (!fs.existsSync(path.join(PROJ, 'top.v'))) { console.log('FAIL :: 工程档不在——先 node tests/scale-proj-gen.cjs'); process.exit(1); }
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) { console.log('FAIL :: vite 1420 没在跑'); process.exit(1); }

  const profile = path.join(os.tmpdir(), `vv-rpclat-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, WEBVIEW2_USER_DATA_FOLDER: profile },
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
    // 壳可用（状态栏颗数上屏＝RPC 链全真通）
    let bootMs = -1; const b0 = Date.now();
    for (let i = 0; i < 300; i++) {
      const ok = await evalExpr(`!!document.querySelector('[data-workbench-status-counts]') && /份源码/.test((document.querySelector('[data-workbench-status-counts]') || {}).textContent || '')`).catch(() => false);
      if (ok) { bootMs = Date.now() - b0; break; }
      await sleep(1000);
    }
    log(`壳可用 ${bootMs}ms`);

    // 真回路量法＝产品垫片同款机制（acquireVsCodeApi 可反复调＝垫片无单取闸，回包走
    // vvh-message→window message）：每枪挂一次性监听等匹配 id 的 res，t0=postMessage 前。
    const inject = await evalExpr(`(() => {
      const api = window.acquireVsCodeApi();
      if (!api) return false;
      window.__lat = { api, seq: 0 };
      window.__latOne = (method, args) => new Promise((res, rej) => {
        const id = 'lat' + (++window.__lat.seq);
        const t = performance.now();
        const h = (ev) => {
          const d = ev.data;
          if (d && d.vvh === 'res' && d.id === id) {
            window.removeEventListener('message', h);
            d.ok ? res(performance.now() - t) : rej(new Error(d.error || '拒'));
          }
        };
        window.addEventListener('message', h);
        api.postMessage({ vvh: 'req', id, method, args });
      });
      return true;
    })()`);
    if (inject !== true) { console.log('FAIL :: 垫片不在场（#sb 或桥断）'); process.exit(1); }

    const serialJson = await evalExpr(`(async () => {
      const ds = [];
      for (let i = 0; i < 300; i++) { ds.push(await window.__latOne('readSource', { path: 'top.v' })); }
      return JSON.stringify(ds);
    })()`);
    const ds = JSON.parse(serialJson || '[]').sort((a, b) => a - b);
    if (!ds.length) { console.log('FAIL :: 页内计时空回'); process.exit(1); }
    const sum = ds.reduce((a, x) => a + x, 0);
    log(`串行 300 枪 readSource('top.v')：min ${ds[0].toFixed(2)}ms｜p50 ${pct(ds, 0.5).toFixed(2)}ms｜p95 ${pct(ds, 0.95).toFixed(2)}ms｜max ${ds[ds.length - 1].toFixed(2)}ms｜均 ${(sum / ds.length).toFixed(2)}ms｜合计 ${Math.round(sum)}ms`);

    // 并发对照：50 枪 Promise.all 一批 ×6 批，看批均价
    const concJson = await evalExpr(`(async () => {
      const per = [];
      for (let b = 0; b < 6; b++) {
        const t = performance.now();
        await Promise.all(Array.from({ length: 50 }, () => window.__latOne('readSource', { path: 'top.v' })));
        per.push((performance.now() - t) / 50);
      }
      return JSON.stringify(per);
    })()`);
    const per = JSON.parse(concJson || '[]');
    log(`并发对照 50×6 批：批均摊 ${per.map((x) => x.toFixed(2)).join(' / ')}ms每枪`);
    log('done');
  } finally {
    kill();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})();
