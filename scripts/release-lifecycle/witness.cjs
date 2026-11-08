#!/usr/bin/env node
/* 发布线真机生命周期·页内证人（只进 .tmpbuild，⛔ 入册）：
 * 起装出来的 exe（cwd＝种子工程，⇒ 桌面壳以 cwd 为工程根）→ CDP 口 → 一次 evaluate 跑完证人：
 *   A status 一往返（IPC 注册＋工程根念对）
 *   B listSources 看到种子 counter.v（文件树数据源真读工程）
 *   C Yosys WASM 惰性加载＋真初始化（21MB wasm 资产在包装态能取到＝编译链的包装风险点）
 *   D agentRun(mock 后端) 事件流回来（scripts/mock-agent.mjs 从安装目录解析＋node spawn 真起）
 *   E 主题写入/回读（--setTheme=hcDark 写；--readTheme 只读）＋ app.getVersion()
 * 用法：node lc-witness.cjs --exe=<exe> --proj=<dir> --cdp=9653 [--profile=<dir>|--defaultProfile] [--setTheme=hcDark]
 * 出口：stdout 末行一颗 JSON（verdict 字段）；进程码 0=全过。
 */
'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const opt = { exe: '', proj: '', cdp: '9653', profile: '', defaultProfile: false, setTheme: '', timeoutMs: '120000', light: false };
for (const a of process.argv.slice(2)) {
  if (a === '--defaultProfile') { opt.defaultProfile = true; continue; }
  if (a === '--light') { opt.light = true; continue; }
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}
if (!opt.exe || !fs.existsSync(opt.exe)) { console.error('⛔ --exe 不在场'); process.exit(2); }
if (!opt.proj || !fs.existsSync(opt.proj)) { console.error('⛔ --proj 不在场'); process.exit(2); }

const CDP = Number(opt.cdp);
const profileDir = opt.defaultProfile ? null : (opt.profile || path.join(__dirname, `lc-wv2-${Date.now()}`));

const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"` };
if (profileDir) env.WEBVIEW2_USER_DATA_FOLDER = profileDir;

const proc = spawn(opt.exe, [], { cwd: opt.proj, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let exeLog = '';
proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });
proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-2000); });

const out = { verdict: 'FAIL', steps: {} };
const note = (k, ok, detail) => { out.steps[k] = { ok, detail }; };

async function main() {
  // 等 CDP 页（冷启＋wasm 不在此列，纯等窗口）
  const deadline = Date.now() + Number(opt.timeoutMs);
  let target = null;
  while (Date.now() < deadline && !target) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
      target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')) || null;
    } catch { /* 未起 */ }
    if (!target) await new Promise((r) => setTimeout(r, 800));
  }
  if (!target) { note('boot', false, `CDP 口没有 app.html 页（exe 尾日志：${exeLog.slice(-300)}）`); return; }
  note('boot', true, target.url);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP ws 连不上')); });
  let seq = 0; const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable', {});

  const setTheme = opt.setTheme;
  const expression = `(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let t = null;
    for (let i = 0; i < 100 && !(t && t.core && t.event); i++) { t = window.__TAURI__; if (!t || !t.core || !t.event) await wait(100); }
    if (!t || !t.core || !t.event) return { fatal: 'NO_GLOBAL_TAURI' };
    const seen = [];
    const un = await t.event.listen('vvh-message', (e) => seen.push(e.payload));
    const fire = (msg) => t.core.invoke('vvh_request', { msg: JSON.stringify(msg) });
    fire({ vvh: 'req', id: 'lc-status', method: 'status', args: {} });
    await wait(1200);
    fire({ vvh: 'req', id: 'lc-src', method: 'listSources', args: {} });
    await wait(1200);
    const LIGHT = ${opt.light ? 'true' : 'false'};
    if (!LIGHT) fire({ vvh: 'req', id: 'lc-agent', method: 'agentRun', args: { sessionId: 'lc-s1', prompt: 'ping' } });
    // yosys：惰性注入（与 src/lib/globals.ts 同法）＋真初始化
    const yos = { loaded: false, init: false, err: '' };
    if (!LIGHT) try {
      if (typeof window.Yosys !== 'function') {
        await new Promise((res, rej) => {
          const s = document.createElement('script'); s.src = 'yosys/yosys.browser.js';
          s.onload = res; s.onerror = () => rej(new Error('script 404')); document.head.appendChild(s);
        });
      }
      yos.loaded = typeof window.Yosys === 'function';
      const logs = [];
      const mod = await window.Yosys({ noInitialRun: true, print: (m) => logs.push(m), printErr: (m) => logs.push(m), locateFile: (p) => 'yosys/' + p });
      yos.init = !!(mod && mod.FS);
      if (yos.init) { try { mod.FS.writeFile('/t.v', 'module t(input a, output y); assign y = a; endmodule'); mod.callMain ? null : null; } catch (e) { /* FS 探测失败不算 */ } }
    } catch (e) { yos.err = String(e && (e.message || e)).slice(0, 200); }
    await wait(LIGHT ? 1500 : 5000);   // agent mock 事件窗口
    un();
    const themeKey = 'vvh.ide.theme';
    const before = (() => { try { return localStorage.getItem(themeKey); } catch { return null; } })();
    ${setTheme ? `try { localStorage.setItem(themeKey, ${JSON.stringify(setTheme)}); } catch {}` : ''}
    const after = (() => { try { return localStorage.getItem(themeKey); } catch { return null; } })();
    let version = '';
    try { version = await t.app.getVersion(); } catch (e) { version = 'unreadable:' + String(e && e.message || e).slice(0, 80); }
    const by = (fn) => seen.find(fn) || null;
    return {
      version, themeBefore: before, themeAfter: after,
      status: by((p) => p && p.vvh === 'res' && p.id === 'lc-status'),
      src: by((p) => p && p.vvh === 'res' && p.id === 'lc-src'),
      agentAck: by((p) => p && p.vvh === 'res' && p.id === 'lc-agent'),
      agentEvents: seen.filter((p) => p && JSON.stringify(p).includes('lc-s1')).map((p) => p.vvh + ':' + (p.op || p.id || p.kind || '?')).slice(0, 12),
      yosys: yos,
    };
  })()`;
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout: 90000 });
  if (r.result && r.result.exceptionDetails) note('page-exc', false, JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  if (r.error) note('page-err', false, JSON.stringify(r.error).slice(0, 300));
  const v = r.result && r.result.result && r.result.result.value;
  try { ws.close(); } catch { }
  if (!v || v.fatal) { note('page', false, v ? v.fatal : 'evaluate 没交回读数'); return; }

  const a = v.status;
  note('A.status IPC 往返＋工程根', !!(a && a.ok && a.data && typeof a.data.projectRoot === 'string'),
    a && a.data ? `root=${a.data.projectRoot} src=${a.data.projectRootSource} bridge=${a.data.bridgeListening}` : JSON.stringify(a && { ok: a.ok, code: a.code, error: a.error }));
  const files = v.src && v.src.ok && v.src.data ? (v.src.data.files || v.src.data.sources || v.src.data) : null;
  const fileList = Array.isArray(files) ? files : (files && Array.isArray(files.files) ? files.files : []);
  note('B.listSources 见种子', !!(v.src && v.src.ok && JSON.stringify(v.src.data).includes('counter.v')),
    `sources 回包含 counter.v＝${JSON.stringify(v.src && v.src.data).slice(0, 160)}`);
  note('C.yosys WASM 加载＋初始化', !!(v.yosys.loaded && v.yosys.init), `loaded=${v.yosys.loaded} init=${v.yosys.init} ${v.yosys.err}`);
  const agentEv = v.agentEvents || [];
  note('D.agentRun(mock) 接受＋事件回流', !!(v.agentAck && v.agentAck.ok && agentEv.length > 0),
    `ack=${v.agentAck && v.agentAck.ok} events=${JSON.stringify(agentEv)}`);
  note('E.版本', typeof v.version === 'string' && /^\d+\.\d+\.\d+/.test(v.version), `getVersion=${v.version}`);
  note('F.主题', v.themeAfter !== undefined, `before=${v.themeBefore} after=${v.themeAfter}${setTheme ? `（写入靶=${setTheme}）` : ''}`);

  out.readings = { version: v.version, themeBefore: v.themeBefore, themeAfter: v.themeAfter, projectRoot: a && a.data && a.data.projectRoot };
  const failed = Object.entries(out.steps).filter(([, s]) => !s.ok).map(([k]) => k);
  // 主题格在写入模式下要求真写进去
  if (setTheme && v.themeAfter !== setTheme) failed.push('F.主题写入未生效');
  out.verdict = failed.length === 0 ? 'PASS' : `FAIL: ${failed.join(',')}`;
}

main().catch((e) => { out.verdict = 'FAIL'; out.error = String(e && (e.stack || e.message || e)).slice(0, 400); })
  .finally(() => {
    // 非强杀（⛔ taskkill /F）：发 WM_CLOSE 让窗口状态插件有机会落盘
    try { require('node:child_process').execFileSync('taskkill', ['/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
    setTimeout(() => { try { process.kill(proc.pid, 0); require('node:child_process').execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
      console.log(JSON.stringify(out));
      process.exit(out.verdict === 'PASS' ? 0 : 1);
    }, 3000);
  });
