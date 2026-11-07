// 缺陷二·剪贴板桥真机探针（clipboardReadText）：别的程序复制的东西能不能经 RPC 读回来。
// 判据：PowerShell Set-Clipboard 放 unicode 文本（模拟「用户在别的程序里复制」）→
// vvh_request('clipboardReadText') 必须逐字回（含中文/emoji/换行/CRLF/TAB）。
// 红绿：臂未建＝NOT_REGISTERED 红（已实证）；臂建了＝全绿。（真机专跑——真开 tauri 窗，⛔ 进 run-all）
// 跑法：cargo build＋vite 1420 在跑 → `node tests/clipboard-real.probe.cjs`
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync, execSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'clip-proj');
const CDP = '9345';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(6)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); } };

function setClip(text) {
  // 经 PowerShell Set-Clipboard（模拟别家程序复制的落点）；utf8 进 PS 字面量要走 -EncodedCommand（GBK 控制台会咬）
  const cmd = `Set-Clipboard -Value ([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${Buffer.from(text, 'utf8').toString('base64')}')))`;
  execFileSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { stdio: 'pipe' });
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
(async () => {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');
  const profile = path.join(os.tmpdir(), `vv-clip-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP}`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: 'ignore', windowsHide: true,
  });
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) {
      await sleep(1000);
      try { page = (await (await fetch(`http://127.0.0.1:${CDP}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')); } catch { }
    }
    const { evalExpr } = await connectWs(page);
    for (let i = 0; i < 40; i++) {
      const ok = await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
      if (ok) break;
      await sleep(500);
    }
    const rpc = (method, args) => evalExpr(`(async () => { const id = 'clip-' + Math.random(); return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => { const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); } });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve({ __timeout: true }), 15000);
    }); })()`);

    // ① 中文＋emoji＋换行（别家程序复制的典型形状）
    const sample = '第一行：粘贴板内容 αβγ 🚀\n第二行 module top; endmodule';
    setClip(sample);
    await sleep(400);
    const r1 = await rpc('clipboardReadText', {});
    hard('clipboardReadText 应答', !!(r1 && !r1.__timeout), JSON.stringify(r1).slice(0, 140));
    hard('clipboardReadText 逐字读回（unicode 不烂）', !!(r1 && r1.ok && r1.data && r1.data.text === sample),
      r1 && r1.data ? `拿到 ${JSON.stringify(String(r1.data.text).slice(0, 60))}（${String(r1.data.text).length} 字）` : JSON.stringify(r1).slice(0, 160));
    // ② 纯 ASCII 多行
    const sample2 = 'line1\nline2\r\nline3\tend';
    setClip(sample2);
    await sleep(400);
    const r2 = await rpc('clipboardReadText', {});
    hard('ASCII＋CRLF/TAB 逐字读回', !!(r2 && r2.ok && r2.data && r2.data.text === sample2), JSON.stringify(r2 && r2.data && String(r2.data.text).slice(0, 40)));
    console.log(`\n== clipboard-probe: PASS ${pass} / FAIL ${fail} ==`);
    process.exitCode = fail === 0 ? 0 : 1;
  } catch (e) {
    console.log('  FAIL 探针炸 ::', String(e && e.message || e).slice(0, 260));
    process.exitCode = 1;
  } finally {
    try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  }
})();
