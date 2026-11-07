// 一次性探针：CDP Input.dispatchKeyEvent 各形态在真 WebView2 里的到达率（闸的前置地气）。
// 形态：rawKeyDown/keyDown/char × 修饰 × text 参；计数点＝window 与 xterm textarea 两个。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'term-key-probe');
const CDP = '9339';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(label, fn, timeout = 60000, stepMs = 1000) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}
(async () => {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(path.join(PROJ, '.vscode'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, '.vscode', 'settings.json'), '{"verilogViz":{"terminal":{"enabled":true}}}\n');
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');
  const profile = path.join(os.tmpdir(), `vv-key-wv2-${process.pid}`);
  const proc = spawn(EXE, [], { cwd: PROJ, env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`, WEBVIEW2_USER_DATA_FOLDER: profile }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const kill = () => { try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } };
  try {
    const page = await waitFor('CDP 页', async () => {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
      return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
    }, 90000, 2000);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    let seq = 0; const pending = new Map();
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
    await waitFor('终端上场', async () => (await ev(`!!document.querySelector('[data-workbench-terminal-host] .xterm')`)) || null, 30000, 1000);
    await ev(`(() => { window.__w = 0; window.__t = 0;
      window.addEventListener('keydown', () => { window.__w++; });
      const ta = document.querySelector('[data-workbench-terminal-host] textarea');
      ta.addEventListener('keydown', () => { window.__t++; });
      ta.focus(); return { focused: document.activeElement === ta }; })()`);
    const variants = [
      { name: 'rawKeyDown 无修饰', p: { type: 'rawKeyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 } },
      { name: 'keyDown 无修饰', p: { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 } },
      { name: 'keyDown 带 text', p: { type: 'keyDown', key: 'a', code: 'KeyA', text: 'a', windowsVirtualKeyCode: 65 } },
      { name: 'char', p: { type: 'char', key: 'a', code: 'KeyA', text: 'a' } },
      { name: 'rawKeyDown ctrl+c', p: { type: 'rawKeyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2 } },
      { name: 'keyDown ctrl+c', p: { type: 'keyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2 } },
    ];
    for (const v of variants) {
      const before = await ev(`[window.__w, window.__t]`);
      await send('Input.dispatchKeyEvent', v.p);
      await sleep(500);
      const after = await ev(`[window.__w, window.__t]`);
      console.log(`${v.name}: window ${before[0]}→${after[0]}｜textarea ${before[1]}→${after[1]}`);
    }
    const txt = await ev(`window.__vvTermDump ? window.__vvTermDump().slice(-120) : '(无 dump)'`);
    console.log('终端尾段：', JSON.stringify(txt));
  } finally {
    kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  }
})();
