// P84／4-④ 编辑器内查找替换·真机逐项闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、
// 真 Ctrl+F/Ctrl+H/真折叠/真大文件，headless/CI 形⛔ 跑）。
//
// 跑法：debug exe 在 src-tauri/target/debug/（前端**经本闸内嵌静态代理喂 dist 生产包**——
// exe 的 devUrl 写死 localhost:1420，--proxy-server 拐进闸里；⛔ 依赖 vite 活服＝他线 HMR
// 拦腰那族不犯）。`node tests/p84-find-real-gate.cjs [distDir]`（缺省仓内 dist）。
//
// 逐项（父会话 4-④「跨折叠、大文件、正则、替换全部，逐项真点一遍」）：
//  [F1] Ctrl+F 起部件＋普通查找计数（top.v 的 sig_probe＝10 颗——注释 1＋wire 3＋assign 6）。
//  [F2] 跨折叠：整模块折起（渲染行 14→1 实锤折了）⇒ 计数照样 10（查找吃 model ⛔ 吃 view）＋
//       折叠区里替换全部（sig_probe→probe_sig）⇒ 旧词 0／新词 10（折叠区被真改到）。
//  [F3] 正则＋组回写：(probe)_(sig) → $2_$1 ⇒ sig_probe 复原 10。
//  [F4] 大小写开关：SIG_PROBE 关＝10、开＝0。
//  [F5] 全词：sig 全词＝0、部分＞10（assign 里的 sig 是对照组）。
//  [F6] 大文件：big.v 10000 行，找文末独苗 tail_9999 ⇒ 计数＝1＋Enter 后状态栏 Ln ≥ 9990。
//  [F7] Esc 收部件＋焦点回编辑器（.native-edit-context——Monaco 0.57 真输入面）。
// 判定只断**功能健全**（计数/落行/部件开合——⛔ 阈值型性能断言，数字随机器漂）。
// 计数等待按**期望值**轮询（⛔ 读到第一颗数就收：换查询/替换后 Monaco 重算有瞬态，
// 第一颗读数可能是旧查询的账）。测试工程 .tmpbuild/find-proj 幂等清建；wv2 档案跑完收。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'find-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-find-profile');
let profileDir = '';
const CDP = '9341';
const PROXY_PORT = 18111;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('exit', (code) => console.log(`  [debug] node exit=${code}`));
process.on('uncaughtException', (e) => console.log('  [debug] uncaughtException：' + String(e && e.stack || e).slice(0, 300)));
process.on('unhandledRejection', (e) => console.log('  [debug] unhandledRejection：' + String(e && e.stack || e).slice(0, 300)));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 200) : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 300) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

// ── 测试工程（幂等清建）─────────────────────────────────────────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  // top.v：sig_probe 恰 10 颗（注释 1＋wire 3＋assign 6）＋可整模块折叠。
  fs.writeFileSync(path.join(PROJ, 'top.v'), `module top (
  input  wire       clk,
  output wire [7:0] dout
);
  // 探针区注释一颗 sig_probe
  wire sig_probe_0;
  wire sig_probe_1;
  wire sig_probe_2;
  assign sig_probe_0 = sig_probe_1;
  assign sig_probe_1 = sig_probe_2;
  assign sig_probe_2 = sig_probe_0;
  wire tail_flag;
  assign dout = {8{clk}};
endmodule
`, 'utf8');
  // big.v：200 模块 × 50 行＝10000 行；tail_9999 在末模块倒数第二行（全文行 9999）。
  const big = [];
  for (let m = 0; m < 200; m++) {
    const tag = String(m).padStart(4, '0');
    const lines = [`module big_${tag};`];
    while (lines.length < 48) lines.push(`  wire [7:0] pad_${tag}_${String(lines.length).padStart(2, '0')};`);
    if (m === 199) lines.push('  wire tail_9999;');
    while (lines.length < 49) lines.push(`  wire [7:0] pad_${tag}_zz${lines.length};`);
    lines.push('endmodule');
    big.push(lines.join('\n'));
  }
  const bigText = big.join('\n');
  fs.writeFileSync(path.join(PROJ, 'big.v'), bigText, 'utf8');
  const n = bigText.split('\n').length;
  if (n !== 10000) throw new Error(`big.v 行数歪了：${n}（⛔ 量行用错的种子）`);
  const tailAt = bigText.split('\n').findIndex((l) => l.includes('tail_9999')) + 1;
  if (tailAt !== 9999) throw new Error(`tail_9999 行位歪了：${tailAt}（期望 9999）`);
}

// ── CDP（P79 同款管线：readyState 闸在案）──────────────────────────────
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
        else if (m.method === 'Inspector.targetCrashed') console.log('  [debug] ⚠ 渲染进程崩溃（Inspector.targetCrashed）');
      };
      const send = (method, params) => new Promise((res, rej) => {
        if (ws.readyState !== 1) { rej(new Error('CDP 已合（readyState=' + ws.readyState + '）')); return; }
        const id = ++seq;
        pending.set(id, { res, rej });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); }
      });
      ws.onclose = (ev) => {
        console.log(`  [debug] CDP 断线现场：code=${ev?.code} reason=${String(ev?.reason ?? '').slice(0, 120)}`);
        for (const [, p] of pending) p.rej(new Error('CDP 断线（宿主进程死了？）'));
        pending.clear();
      };
      ws.onerror = () => { for (const [, p] of pending) p.rej(new Error('CDP 错误')); pending.clear(); };
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 220));
        return r.result?.result?.value;
      };
      resolve({ send, evalExpr, close: () => { try { ws.close(); } catch { } } });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
const killExe = (proc) => { try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); return true; } catch { return false; } };
async function bootExe() {
  profileDir = `${PROFILE}-${Date.now()}`;
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  const page = await waitFor('CDP app.html 页', async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
    return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  }, 90000, 2000);
  const cdp = await connectWs(page);
  await cdp.send('Inspector.enable').catch(() => { });
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    return ok ? true : null;
  }, 60000, 1000);
  return { proc, ...cdp, getLog: () => exeLog };
}
async function pressCombo(cdp, key, code, vk, modifiers) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
async function clickSelector(cdp, selector) {
  const box = await cdp.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}

// ── 内嵌静态代理（P79 同款）────────────────────────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm' };
function serveDist(req, res) {
  try {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '') p = '/app.html';
    const fp = path.join(DIST, p);
    if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e).slice(0, 120)); }
}
async function startProxy() {
  const proxy = http.createServer(serveDist);
  await new Promise((res, rej) => { proxy.once('error', rej); proxy.listen(PROXY_PORT, '127.0.0.1', res); });
  return proxy;
}

// ── 查找面助手（全 DOM——⛔ 依赖 window.monaco）────────────────────────
/** matchesCount 读数：Monaco en nls——"1 of 10" 取尾数；"No results"＝0；部件没开＝null。 */
const matchCount = (b) => b.evalExpr(`(() => {
  const el = document.querySelector('.find-widget .matchesCount');
  if (!el) return null;
  const tx = (el.textContent || '').trim();
  if (/no results/i.test(tx)) return 0;
  const ns = [...tx.matchAll(/\\d+/g)].map((m) => Number(m[0]));
  return ns.length ? ns[ns.length - 1] : null;
})()`);
const widgetOn = (b) => b.evalExpr(`(() => { const w = document.querySelector('.find-widget'); return !!w && w.classList.contains('visible'); })()`);
const statusLn = (b) => b.evalExpr(`(() => {
  const m = (document.body.textContent || '').match(/(?:Ln|行)\\s*([\\d,]+)/i);
  return m ? Number(m[1].replace(/,/g, '')) : null;
})()`);
const toggleOn = (b, cls) => b.evalExpr(`(() => { const el = document.querySelector('.find-widget .monaco-custom-toggle.codicon-${cls}'); return !!el && el.classList.contains('checked'); })()`);
/** Ctrl+F＋查询＋计数**到期望值**才收（⛔ 读第一颗数：换查询/替换后 Monaco 重算有瞬态——第一颗可能是旧账）。 */
async function findCountExpect(b, query, expect, timeout = 15000) {
  await pressCombo(b, 'f', 'KeyF', 70, 2);
  await waitFor('find 部件开', () => widgetOn(b), 8000);
  await b.send('Input.insertText', { text: query });
  return waitFor(`「${query}」计数→${expect}`, async () => {
    const n = await matchCount(b);
    return n === expect ? n : null;
  }, timeout);
}

/** 树行点开的竞态壳（.vv 目录晚到插行＝按 rect 的点击打中隔壁行——p79 B2 同病同治）：
 *  点→等编辑器出标志词，不出再点（最多 6 轮）。 */
async function openViaTree(b, nodeId, marker, timeout = 60000) {
  for (let tries = 0; tries < 6; tries++) {
    await clickSelector(b, `[data-workbench-u-node="u:${nodeId}"]`);
    const ok = await waitFor(`编辑器出 ${nodeId} 内容`, () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes(${JSON.stringify(marker)})`), Math.ceil(timeout / 6), 400).catch(() => false);
    if (ok) return true;
  }
  return false;
}

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-find-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const exes = [];
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    // 开 top.v（树行点击——首屏等树亮；竞态壳：.vv 晚到插行会顶歪 rect 点击）
    await waitFor('树 top.v 行在场', () => b.evalExpr(`!!document.querySelector('[data-workbench-u-node="u:top.v"]')`), 120000, 500);
    hard('[F0] 点开 top.v（树行→编辑器出内容）', await openViaTree(b, 'top.v', 'sig_probe_0'));
    hard('[F0] 编辑器聚焦（.native-edit-context——Monaco 0.57 真输入面）', await clickSelector(b, '.monaco-editor .native-edit-context'));

    // [F1] 普通查找计数＝10
    const n1 = await findCountExpect(b, 'sig_probe', 10);
    hard('[F1] 普通查找计数＝10（注释1＋wire3＋assign6）', n1 === 10, `实读 ${n1}`);

    // [F2] 跨折叠：整模块折起 ⇒ 计数照样 10；折叠区里替换全部 ⇒ 旧词 0／新词 10
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    await clickSelector(b, '.monaco-editor .native-edit-context');
    // 折叠触发试三键（在 0.57 上逐个实证）：① Ctrl+Shift+[；② Ctrl+K Ctrl+0（fold all 和弦）；
    // ③ gutter 箭头点击。每次试完读 .folded 现场——用得上哪条算哪条（真机把三条路都点了一遍＝
    // 「跨折叠」顺带把折叠面本体检了）。
    await pressCombo(b, 'Home', 'Home', 36, 2);       // Ctrl+Home＝文件头
    const foldState = () => b.evalExpr(`(() => ({
      folded: !!document.querySelector('.monaco-editor .folded'),
      viewLines: document.querySelectorAll('.view-lines .view-line').length,
      chevrons: document.querySelectorAll('.monaco-editor .margin [class*="chevron"]').length,
    }))()`);
    await pressCombo(b, '[', 'BracketLeft', 219, 10); // ① Ctrl+Shift+[
    let st = await foldState();
    console.log('  [debug] ① Ctrl+Shift+[ 后：' + JSON.stringify(st));
    if (!st.folded) {
      await pressCombo(b, 'k', 'KeyK', 75, 2);        // ② Ctrl+K Ctrl+0（fold all 和弦）
      await pressCombo(b, '0', 'Digit0', 48, 2);
      await sleep(500);
      st = await foldState();
      console.log('  [debug] ② Ctrl+K Ctrl+0 后：' + JSON.stringify(st));
    }
    if (!st.folded) {
      // ③ gutter 箭头：悬停 margin 让箭头现，再点
      const g = await b.evalExpr(`(() => {
        const m = document.querySelector('.monaco-editor .margin');
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + 10 };
      })()`);
      if (g) {
        await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
        await sleep(300);
        const hit = await b.evalExpr(`(() => {
          const el = [...document.querySelectorAll('.monaco-editor .margin [class*="chevron"]')][0];
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()`);
        if (hit) {
          await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
          await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
        }
      }
      await sleep(400);
      st = await foldState();
      console.log('  [debug] ③ gutter 点击后：' + JSON.stringify(st));
    }
    hard('[F2] 折叠面本体（三条触发路至少一条真折起——顺带体检折叠面；.folded 类面这版没有，读渲染行）', st.viewLines > 0 && st.viewLines <= 3, JSON.stringify(st));
    const foldedLines = await waitFor('折叠后渲染行数塌到 ≤3（14 行模块＝实锤折起）', async () => {
      const n = await b.evalExpr(`document.querySelectorAll('.view-lines .view-line').length`);
      return n > 0 && n <= 3 ? n : null;
    }, 8000);
    hard('[F2] 整模块真折起（渲染行 ' + foldedLines + ' 颗）', typeof foldedLines === 'number');
    const n2 = await findCountExpect(b, 'sig_probe', 10);
    hard('[F2] 跨折叠计数照样 10（查找吃 model ⛔ 吃 view）', n2 === 10, `实读 ${n2}`);
    // 替换全部（Ctrl+H＋Tab 到替换框〔0.57 焦点链实锤：find 框 Tab＝替换框〕＋点 codicon-find-replace-all）
    await pressCombo(b, 'h', 'KeyH', 72, 2);
    await waitFor('replace 面开（find 部件 replaceToggled）', () => b.evalExpr(`(() => { const w = document.querySelector('.find-widget'); return !!w && w.classList.contains('replaceToggled'); })()`), 8000);
    await pressCombo(b, 'Tab', 'Tab', 9, 0);          // find 框 Tab＝替换框（⛔ 点 textarea——隐盒点击全落空）
    await b.send('Input.insertText', { text: 'probe_sig' });
    await pressCombo(b, 'Enter', 'Enter', 13, 3);     // Ctrl+Alt+Enter＝替换全部（B80 钉死的 modifiers 3）
    await sleep(400);
    { // 替换全部落没落（谜案时的现场——值/计数/按钮面）
      const dbg = await b.evalExpr(`(() => {
        const ts = [...document.querySelectorAll('.find-widget textarea')].map((t) => t.value);
        return { findQ: ts[0] ?? null, replaceQ: ts[1] ?? null,
          count: (document.querySelector('.find-widget .matchesCount')?.textContent || '').trim() };
      })()`);
      console.log('  [debug] 替换全部后现场：' + JSON.stringify(dbg));
    }
    const nOld = await waitFor('替换后旧词 sig_probe 计数→0', async () => {
      const n = await matchCount(b);
      return n === 0 ? 0 : null;
    }, 10000);
    hard('[F2] 折叠区替换全部＝旧词 0（跨折叠真改到）', nOld === 0);
    const nNew = await findCountExpect(b, 'probe_sig', 10);
    hard('[F2] 新词 probe_sig＝10（替换真落到折叠区里的每一颗）', nNew === 10, `实读 ${nNew}`);

    // [F3] 正则＋组回写复原：regex 开，'(probe)_(sig)' → '$2_$1'
    // ⚠ Alt 族开关要吃「焦点在 find 部件内」——replace-all 后 Monaco 把焦点还编辑器了，
    //   先 Ctrl+F 抢回 find 框再拨开关（Alt+R 打进编辑器＝空放，F3 初跑实证）。
    await pressCombo(b, 'f', 'KeyF', 70, 2);
    await waitFor('find 部件开（F3 抢焦点）', () => widgetOn(b), 8000);
    { // 三开关类面现场（Alt 族拨不动——先看真类名再定拨法）
      const dbg = await b.evalExpr(`(() => ({
        toggles: [...document.querySelectorAll('.find-widget .monaco-custom-toggle, .find-widget [class*="toggle"]')].map((x) => String(x.className)).slice(0, 12),
        ae: document.activeElement ? document.activeElement.tagName + '.' + String(document.activeElement.className).slice(0, 40) : null,
      }))()`);
      console.log('  [debug] 三开关类面：' + JSON.stringify(dbg));
    }
    await pressCombo(b, 'r', 'KeyR', 82, 1);          // Alt+R＝regex toggle（Monaco 内建）
    await waitFor('regex toggle 真开', async () => (await toggleOn(b, 'regex')) ? true : null, 8000);
    await pressCombo(b, 'a', 'KeyA', 65, 2);          // find 框全选重写
    await b.send('Input.insertText', { text: '(probe)_(sig)' });
    await pressCombo(b, 'Tab', 'Tab', 9, 0);          // Tab＝替换框
    await pressCombo(b, 'a', 'KeyA', 65, 2);
    await b.send('Input.insertText', { text: '$2_$1' });
    await pressCombo(b, 'Enter', 'Enter', 13, 3);
    const nRe = await findCountExpect(b, 'sig_probe', 10);
    hard('[F3] 正则组回写后 sig_probe 复原 10', nRe === 10, `实读 ${nRe}`);
    await pressCombo(b, 'r', 'KeyR', 82, 1);          // regex 收回（下轮计数是纯串）

    // [F4] 大小写：开 case＝0、关 case＝10
    await pressCombo(b, 'c', 'KeyC', 67, 1);          // Alt+C＝case toggle
    await waitFor('case toggle 真开', async () => (await toggleOn(b, 'case-sensitive')) ? true : null, 8000);
    const nCsOn = await findCountExpect(b, 'SIG_PROBE', 0);
    hard('[F4] 大小写开＝SIG_PROBE 0 颗', nCsOn === 0, `实读 ${nCsOn}`);
    await pressCombo(b, 'c', 'KeyC', 67, 1);
    await waitFor('case toggle 真关', async () => (await toggleOn(b, 'case-sensitive')) ? null : true, 8000);
    const nCsOff = await findCountExpect(b, 'SIG_PROBE', 10);
    hard('[F4] 大小写关＝SIG_PROBE 10 颗', nCsOff === 10, `实读 ${nCsOff}`);

    // [F5] 全词：sig 全词＝0、部分＞10
    await pressCombo(b, 'w', 'KeyW', 87, 1);          // Alt+W＝whole word
    await waitFor('word toggle 真开', async () => (await toggleOn(b, 'whole-word')) ? true : null, 8000);
    const nWord = await findCountExpect(b, 'sig', 0);
    hard('[F5] 全词 sig＝0（⛔ 把部分命中冒充全词）', nWord === 0, `实读 ${nWord}`);
    await pressCombo(b, 'w', 'KeyW', 87, 1);
    await waitFor('word toggle 真关', async () => (await toggleOn(b, 'whole-word')) ? null : true, 8000);
    await pressCombo(b, 'f', 'KeyF', 70, 2);
    await b.send('Input.insertText', { text: 'sig' });
    const nPart = await waitFor('部分 sig 计数＞10', async () => {
      const n = await matchCount(b);
      return typeof n === 'number' && n > 10 ? n : null;
    }, 15000);
    hard('[F5] 部分 sig＞10（assign 里的 sig 是对照组）', typeof nPart === 'number', `实读 ${nPart}`);

    // [F6] 大文件：big.v 找文末独苗 tail_9999 ⇒ 计数＝1＋Ln ≥ 9990
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    hard('[F6] 点开 big.v（树行→编辑器出内容）', await openViaTree(b, 'big.v', 'big_0000'));
    await clickSelector(b, '.monaco-editor .native-edit-context');
    const nBig = await findCountExpect(b, 'tail_9999', 1, 30000);
    hard('[F6] 大文件计数＝1（文末独苗）', nBig === 1, `实读 ${nBig}`);
    await pressCombo(b, 'Enter', 'Enter', 13, 0);     // 跳到命中
    { // 状态栏现场（Ln 没落到——先看状态栏真文本再定判据）
      const dbg = await b.evalExpr(`(() => {
        const sb = document.querySelector('[data-workbench-statusbar], footer, .ide-statusbar');
        return { sbSel: !!sb, sbText: sb ? String(sb.textContent || '').replace(/\\s+/g, ' ').slice(0, 200) : null };
      })()`);
      console.log('  [debug] 状态栏现场：' + JSON.stringify(dbg));
    }
    const ln = await waitFor('状态栏 Ln 落到文末', async () => {
      const v = await statusLn(b);
      return typeof v === 'number' && v >= 9990 ? v : null;
    }, 10000);
    hard('[F6] 命中落行 Ln ≥ 9990（真跳到文末不是装跳）', typeof ln === 'number', `实读 Ln ${ln}`);

    // [F7] Esc 收部件＋焦点回编辑器
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    const off = await waitFor('find 部件收', async () => (await widgetOn(b)) ? null : true, 8000);
    hard('[F7] Esc 收部件', off === true);
    const focusBack = await b.evalExpr(`(() => { const ae = document.activeElement; return !!ae && ae.classList.contains('native-edit-context'); })()`);
    hard('[F7] 焦点回编辑器真输入面', focusBack === true);
  } catch (e) {
    fail++;
    console.log('  FAIL 主链异常：' + String(e && e.stack || e).slice(0, 400));
    console.log('  [debug] exe 尾日志：' + String(lastLog()).slice(-400));
  } finally {
    for (const p of exes) killExe(p);
    proxy.close();
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\nP84 查找替换真机逐项：${pass} 绿 / ${fail} 红（t+${Date.now() - t0}ms）`);
  process.exit(fail ? 1 : 0);
}
main();
