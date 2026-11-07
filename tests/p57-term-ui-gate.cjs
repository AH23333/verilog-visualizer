// P5-7 集成终端·**前端面板**真机验收闸（父会话第二件：「xterm 接上了不等于能用——每条给读数，
// 不许看着正常就过」）。⚠ 真机活闸——**不进 run-all GATES**（真开窗、真起 ConPTY、真 taskkill）。
//
// 跑法：先 `cargo build`（debug exe），再 `node tests/p57-term-ui-gate.cjs`。vite 1420 缺席自起。
// 五条验收面（宿主线 p57-term-real-gate.cjs 验的是 RPC/进程面——本闸验 xterm 面板面，两条腿）：
//  ① 渲染清晰度：字体族/字号/格子像素宽高真读数；CJK 对齐＝写「中文AB」后光标列=6
//    （宽字符占两格——xterm 内部 cell 逐个对：中(2)+文(2)+A+B）。
//  ② 复制粘贴：Ctrl+C **无选中**＝中断（choice 阻塞被打断＋剪贴板不被偷）／有选中＝复制；
//    右键＝VS Code copyPaste 语义（无选中＝贴 sentinel 进 pty 回显可见／有选中＝复制进剪贴板）。
//  ③ resize：CDP 改视口 → ResizeObserver→fit→pty resize；**地气＝pty 里 `mode con`**（pty 自认的
//    cols/rows 与页内 term.cols/rows 逐颗相等——错行与否的上游就是尺寸对不对）。
//  ④ 多会话（v1 单会话脸的诚实射程）：挂接回放不丢（外部会话的 MARK 回放可见）、两活会话不串
//    （他者 MARK ⛔ 进 xterm 缓冲）；切换 UI 不存在＝照实注。
//  ⑤ 长输出滚动：`for /L` 一万行——scrollback 真封顶 5000（最老行被挤走＝LINE-1 不在）、
//    贴底自动跟随（viewportY==baseY）、上翻不被拽回（scrollLines(-200) 后 viewportY<baseY 保持）、
//    全程量面板侧 list RPC 延迟与 xterm 吃流耗时（卡不卡＝读数不是感觉）。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'term-ui-proj');
const CDP = '9338';
const VITE = 'http://127.0.0.1:1420/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);

let pass = 0, fail = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 1000) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

// ── CDP 连真 WebView2（宿主线闸同款——Page/Runtime/Input/Emulation 四面）──
let wsSeq = 0;
let send = null;
let evalExpr = null;
async function connectCdp() {
  const page = await waitFor('CDP app.html 页', async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
    return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  }, 90000, 2000);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    const pending = new Map();
    ws.onopen = () => {
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      send = (method, params) => new Promise((res) => { const id = ++wsSeq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 220));
        return r.result?.result?.value;
      };
      resolve();
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

// ── RPC 直发（宿主线闸同款 __vvPend 应答分发＋ensureArmed 重置容忍）──
const ARM_MARK = 'p57-ui-arm-v1';
let resetCount = 0;
async function arm() {
  await evalExpr(`(() => {
    window.__vvPend = {};
    window.__vvArm = ${JSON.stringify(ARM_MARK)};
    window.__TAURI__.event.listen('vvh-message', (e) => {
      const p = e.payload;
      if (p && p.vvh === 'res' && window.__vvPend[p.id]) { window.__vvPend[p.id](p); delete window.__vvPend[p.id]; }
    });
    // xterm 6：整缓冲 dump＝逐行 translateToString（IBufferLine 面——IBuffer 上没有整颗的，
    //  首跑实证「translateToString is not a function」）。lastN 缺席＝全量。
    window.__vvTermDump = (lastN) => {
      const b = window.__vvTermProbe().buffer.active;
      const from = Math.max(0, b.length - (lastN || b.length));
      const out = [];
      for (let y = from; y < b.length; y++) { const l = b.getLine(y); out.push(l ? l.translateToString(true) : ''); }
      return out.join('\\n');
    };
    // clipboard-write 间谍（read 权限本机被拒——复制判据改从**写入侧**取证：谁把什么写进了剪贴板）
    window.__vvWrites = [];
    if (!navigator.clipboard.__vvSpy) {
      const origW = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = (v) => { window.__vvWrites.push(String(v).slice(0, 4000)); return origW(v); };
      navigator.clipboard.__vvSpy = true;
    }
    return true;
  })()`);
}
async function ensureArmed() {
  const cur = await evalExpr(`window.__vvArm || ''`).catch(() => '');
  if (cur !== ARM_MARK) { resetCount++; log(`  ⚠ 页上下文被重置（第 ${resetCount} 次——重挂应答分发）`); await arm(); }
}
let rpcSeq = 0;
async function rpc(method, args, timeoutMs = 20000) {
  await ensureArmed();
  rpcSeq += 1;
  const id = `p57ui-${rpcSeq}`;
  const expr = `(async () => await new Promise((resolve) => {
    const to = setTimeout(() => resolve({ __timeout: true }), ${timeoutMs});
    window.__vvPend[${JSON.stringify(id)}] = (p) => { clearTimeout(to); resolve(p); };
    window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: ${JSON.stringify(method)}, args: ${JSON.stringify(args)} }) });
  }))()`;
  return evalExpr(expr);
}
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const writeTerm = (id, text) => rpc('termControl', { op: 'write', id, data: b64(text) });
const listTerm = () => rpc('termControl', { op: 'list' });
const openTermRpc = (cols, rows) => rpc('termControl', { op: 'open', cols, rows });
const closeTerm = (id) => rpc('termControl', { op: 'close', id });

(async () => {
  if (!fs.existsSync(EXE)) { console.log('  FAIL 闸炸 :: debug exe 不在（先 cargo build）: ' + EXE); process.exit(1); }
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(path.join(PROJ, '.vscode'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, '.vscode', 'settings.json'), '{"verilogViz":{"terminal":{"enabled":true}}}\n');
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');

  let viteChild = null;
  const viteUp = await fetch(VITE).then((r) => r.ok).catch(() => false);
  if (!viteUp) {
    viteChild = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '1420', '--strictPort'],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await waitFor('vite 起服', async () => (await fetch(VITE).catch(() => null))?.ok, 60000, 1000);
  }
  log(`前置：工程=${PROJ}｜vite=${viteUp ? '复用' : '自起'}`);

  const profile = path.join(os.tmpdir(), `vv-term-ui-wv2-${process.pid}`);
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  const killExe = () => { try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } };

  try {
    await connectCdp();
    await waitFor('__TAURI__ 桥', async () => (await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`)) || null, 30000, 800);
    await arm();
    log(`exe 起：pid=${proc.pid}`);

    // 开终端面板：Ctrl+`（**页内合成事件**——探针实证 CDP Input.dispatchKeyEvent 在这台 WebView2
    //  只到 window 不进 textarea〔OS 焦点缺位时合成键落到 body〕；合成 KeyboardEvent 直投目标元素。
    //  ⚠ 必须带 keyCode/which——xterm 的 evaluateKeyboardEvent **只认 legacy keyCode**（bundle 实读；
    //  Chrome 的 KeyboardEventInit 接受 keyCode/which 扩展键）。⛔ 宣称「操作系统级真键」）。
    const key = async (k, ctrl) => evalExpr(`(() => {
      const codeMap = { '\`': 'Backquote', c: 'KeyC' };
      const vkMap = { '\`': 192, c: 67 };
      const code = codeMap[${JSON.stringify(k)}] || '';
      const vk = vkMap[${JSON.stringify(k)}] || 0;
      const ta = document.querySelector('[data-workbench-terminal-host] textarea') || document.body;
      for (const type of ['keydown', 'keyup']) {
        ta.dispatchEvent(new KeyboardEvent(type, { key: ${JSON.stringify(k)}, code, keyCode: vk, which: vk, ctrlKey: ${!!ctrl}, bubbles: true, cancelable: true }));
      }
      return true; })()`);
    // 面板⛔ 盲按 Ctrl+`（自开是环境事实——上轮盲按把自动开着的面板**关**成了 hidden，fit 跳过
    //  ③ 腿 80×24 卡死）：缺席才按；在场原样。
    if (!(await evalExpr(`!!document.querySelector('[data-workbench-terminal-host] .xterm')`))) {
      await key('`', true);
    }
    await waitFor('终端面板 xterm 上场', async () => (await evalExpr(`!!document.querySelector('[data-workbench-terminal-host] .xterm')`)) || null, 30000, 1000);
    await waitFor('面板会话 ready（tab 条上场＝B70 新脸）', async () => (await evalExpr(`!!document.querySelector('[data-workbench-term-tab]')`)) || null, 30000, 1000);
    // ③ 腿要可见（hidden＝fit 跳过⛔ 塞 0×0 的那颗守卫）：量不出宽＝按 Ctrl+` 开出来再量。
    const visBoot = await evalExpr(`(() => { const h = document.querySelector('[data-workbench-terminal-host]'); return h ? h.offsetWidth : 0; })()`);
    if (visBoot === 0) { await key('`', true); await sleep(1500); }
    // 面板的会话 id⛔ 猜：名册序在闸与面板两头可能不一致（首跑实证 [2,1]/[1,2] 漂移——面板挂
    //  alive[0] 是它那拍的序）。对证法＝逐颗写 WHOAMI 标记，**在 xterm dump 里现身的那颗才是面板的**。
    const ids = ((await listTerm())?.data?.sessions ?? []).map((s) => s.id);
    hard('开机面板起 1~2 颗会话（StrictMode 双挂形≤2——宿主闸实证；>2＝贪婪回潮）', ids.length >= 1 && ids.length <= 2, JSON.stringify(ids));
    for (const id of ids) await writeTerm(id, `echo WHOAMI_${id}_Z9\r\n`);
    await sleep(1500);
    const whoDump = await evalExpr(`window.__vvTermDump()`);
    const PANEL_ID = ids.find((id) => whoDump.includes(`WHOAMI_${id}_Z9`));
    hard('面板会话 id 对证在场（WHOAMI 恰一颗现身——⛔ 拿名册序当面板 id）', PANEL_ID !== undefined,
      `ids=${JSON.stringify(ids)} dump 尾=${JSON.stringify(whoDump.slice(-120))}`);
    log(`面板会话 id=${PANEL_ID}（名册 ${JSON.stringify(ids)}——对证法）`);

    console.log('\n—— ① 渲染清晰度 ——');
    const probeOk = await evalExpr(`(() => { const p = window.__vvTermProbe; if (typeof p !== 'function') return null; const t = p(); return t ? Object.keys(t).length : null; })()`);
    hard('① 终端探针在场（__vvTermProbe——产品侧按闸约暴露的只读面）', probeOk !== null, '探针缺席');
    if (probeOk !== null) {
      const d = await evalExpr(`(() => { const t = window.__vvTermProbe();
        const dim = t._core?._renderService?.dimensions?.css?.cell ?? {};
        return { fontFamily: String(t.options.fontFamily || ''), fontSize: String(t.options.fontSize ?? ''), cols: t.cols, rows: t.rows, cellW: dim.width, cellH: dim.height }; })()`);
      log(`① 读数：font=${d.fontFamily} ${d.fontSize}｜格子 ${d.cellW}×${d.cellH}px｜${d.cols}×${d.rows}`);
      hard('① 格子像素非零且等宽（Cascadia/Consolas 族——字宽是行高的健康比）', d.cellW > 5 && d.cellH > 10 && d.cellW < d.cellH, JSON.stringify(d));
      // CJK 对齐：term.write 本地写（输出侧——⛔ 走 shell〔壳提示符宽度是噪声〕也⛔ 进 pty）；
      // 定位＝dump 里找「中」所在行/列（提示符重画会让行漂——⛔ 拿开仓时的旧行号）。
      const cjk = await evalExpr(`(() => { const t = window.__vvTermProbe();
        t.write('中文AB'); return new Promise((r) => setTimeout(() => {
          const buf = t.buffer.active;
          let found = null;
          for (let y = buf.length - 1; y >= 0 && !found; y--) {
            const l = buf.getLine(y); if (!l) continue;
            const s = l.translateToString(true);
            const at = s.indexOf('中');
            if (at >= 0) {
              const cells = []; for (let i = 0; i < 6; i++) { const c = l.getCell(at + i); cells.push(c ? c.getChars() : null); }
              found = { cells, tail: s.slice(at, at + 4) };
            }
          }
          r(found ?? { cells: [], tail: '⛔ 没找到' });
        }, 300)); })()`);
      log(`① CJK 读数：cells=${JSON.stringify(cjk.cells)}｜行片段=${JSON.stringify(cjk.tail)}`);
      hard('① CJK 宽字符占两格（cell 序列＝中,占位,文,占位,A,B）',
        cjk.cells[0] === '中' && cjk.cells[1] === '' && cjk.cells[2] === '文' && cjk.cells[3] === '' && cjk.cells[4] === 'A' && cjk.cells[5] === 'B',
        JSON.stringify(cjk));
    }

    console.log('\n—— ② 复制粘贴 ——');
    // xterm 焦点（键事件路由的前提）
    await evalExpr(`document.querySelector('[data-workbench-terminal-host] textarea')?.focus(); true`);
    // (a) Ctrl+C 无选中＝中断：阻塞探针＝`ping -n 999`（**不读输入**——choice 会吃掉探针文本里的
    //  'n' 把剧本带沟里〔首跑实证〕；999 包自然跑完要 ~16 分钟，⛔ 用 -n 30〔自然完赛也会印统计
    //  信息＝上一轮「打断成」是假绿实证〕）。判据＝统计信息**提前**上屏（≤12s＝打断，⛔ 字样 '^C'）。
    //  ⚠ 输出串中英两档都认（本机 zh：「字节=」/「Ping 统计信息」）。
    await evalExpr(`navigator.clipboard.writeText('SENTINEL_CLIP_9Q').catch(() => {}); true`);
    await writeTerm(PANEL_ID, 'ping -n 999 127.0.0.1\r\n');
    const pingRe = `s.includes('bytes=') || s.includes('字节=')`;
    const statsRe = `s.includes('Ping statistics') || s.includes('Ping 统计信息')`;
    await waitFor('ping 起跑（回包上场）', async () => (await evalExpr(`(() => { const t = window.__vvTermProbe();
      const s = t ? window.__vvTermDump() : '';
      return (${pingRe}) ? true : null; })()`)) || null, 15000, 700);
    const pingT0 = Date.now();
    const wBefore = await evalExpr(`window.__vvWrites.length`);   // 写入侧取证起点（⛔ 偷剪贴板＝按键前后零写入）
    await key('c', true);   // 合成 Ctrl+C（直投 textarea——xterm 键链照吃；口径见上注）
    const intOk = await waitFor('ping 被打断（统计信息提前上屏）', async () => (await evalExpr(`(() => {
      const s = window.__vvTermDump();
      return (${statsRe}) ? true : null; })()`)) || null, 12000, 700).catch(() => null);
    const intMs = Date.now() - pingT0;
    if (intOk !== true) {
      // 对证：␄ 走 RPC 直写（绕过页内键链——证 pty 面的中断语义在不在；同样 ≤12s 才算数）
      await writeTerm(PANEL_ID, '\x03');
      const int2 = await waitFor('␄ 直写打断 ping', async () => (await evalExpr(`(() => {
        const s = window.__vvTermDump();
        return (${statsRe}) ? true : null; })()`)) || null, 12000, 700).catch(() => 'TIMEOUT');
      log(`② 对证：␄ 直写（绕过键链）→ ${int2 === true ? `打断成（${Date.now() - pingT0}ms）` : '仍不断（≤12s 没断——ConPTY 中断语义可疑，报宿主线）'}`);
      hard('② ␄ 直写能断 ping（pty 中断语义在——断点在页内键链的对证）', int2 === true, `int2=${int2}`);
    }
    // 收 ping **带外**（闸从 node 直 taskkill——带内写 taskkill 会排在 ping 后面一起阻塞
    //  〔上轮 ③ mode con 就是这么被排队拖死的〕）。
    try { execFileSync('taskkill', ['/F', '/IM', 'PING.EXE'], { stdio: 'pipe' }); } catch { }
    await sleep(1500);
    // 剪贴板读＝4s 竞速帽（WebView2 的 clipboard-read 权限提示会挂 ~5 分钟才拒〔上轮实证 334s〕——
    //  ⛔ 裸 await 把闸吊死；挂帽照实记 denied/timeout 两档）。
    const clipReadRace = `(async () => await Promise.race([
      navigator.clipboard.readText().then((v) => ({ v })).catch((e) => ({ err: String(e && e.name || e) })),
      new Promise((r) => setTimeout(() => r({ err: 'TIMEOUT_4S' }), 4000)),
    ])())`;
    const wAfter = await evalExpr(`window.__vvWrites.length`);
    log(`② Ctrl+C 无选中：打断=${intOk === true}（${intMs}ms——999 包自然完赛 ~16 分钟）｜按键前后剪贴板写入 ${wBefore}→${wAfter}`);
    hard('② Ctrl+C 无选中＝中断（ping 被打断——\x03 经 xterm 键链真进 pty）', intOk === true, `intMs=${intMs}`);
    hard('② Ctrl+C 无选中⛔ 偷剪贴板（按键前后**零写入**——写入侧取证，多一笔＝复制错路）', wAfter === wBefore, `${wBefore}→${wAfter}`);
    // (b) 有选中＝复制：**本闸输入面的诚实边界**——合成 KeyboardEvent 不触发浏览器原生 copy 默认
    //  动作（xterm 的 Ctrl+C 复制走它 textarea 的原生 copy 事件，要 trusted 输入）；本闸验得了
    //  的是「选中镜像在位」（selectAll 后**按键前**现读——键会让 xterm 清选中，上轮就是栽在这）
    //  与右键复制路径（下）。Ctrl+C 复制＝人工真机抽验项，⛔ 装绿。
    await evalExpr(`window.__vvTermProbe().selectAll(); true`);
    await sleep(300);
    const sel0 = await evalExpr(`(() => { const t = window.__vvTermProbe();
      return { sel: t.hasSelection(), selLen: t.getSelection().length }; })()`);
    hard('② 选中镜像在位（selectAll 后 getSelection 非空——原生 copy 的货源在场）',
      sel0.sel === true && sel0.selLen > 100, JSON.stringify(sel0));
    await key('c', true);
    await sleep(600);
    const clipCopyRaw = await evalExpr(clipReadRace);
    const clipCopy = clipCopyRaw && clipCopyRaw.v !== undefined ? clipCopyRaw.v : '__' + String(clipCopyRaw?.err || 'denied') + '__';
    const copyWorked = String(clipCopy).includes('INT') || String(clipCopy).includes('Ping') || String(clipCopy).includes('WHOAMI');
    log(`② Ctrl+C 有选中（诚实边界）：按键前选中=${sel0.sel}(${sel0.selLen}字符)｜剪贴板含终端内容=${copyWorked}（${JSON.stringify(String(clipCopy).slice(0, 40))}）`);
    if (copyWorked) hard('② Ctrl+C 有选中＝复制（剪贴板真吃到——意外之喜照实记）', true);
    else log('② Ctrl+C 有选中＝复制：**合成事件不触发原生 copy 默认动作——本闸不证这条，列人工真机抽验**（⛔ 装绿）');
    await evalExpr(`window.__vvTermProbe().clearSelection(); true`);
    // (c) 右键无选中＝粘贴：先装计数器证 contextmenu 到没到，再真右键；真右键不成＝合成事件对证
    //  （把「输入没到」与「handler/剪贴板链断」两副脸分开——读数各归各位）。
    //  ⚠ 本机 WebView2 的 clipboard-read 权限会挂提示 ~5 分钟才拒（上轮 334s 实证）——readText
    //  全挂 4s 竞速帽；读不出＝环境阻断照实报（产品侧的解法＝宿主剪贴板桥——跨线需求，回报在案）。
    await evalExpr(`(() => { const el = document.querySelector('[data-workbench-terminal-host]');
      window.__vvCtxN = 0; el.addEventListener('contextmenu', () => { window.__vvCtxN++; }); return true; })()`);
    await evalExpr(`navigator.clipboard.writeText('echo PASTEMARK_7Z').catch(() => {}); true`);
    const clipProbeRaw = await evalExpr(clipReadRace);
    const clipReadable = clipProbeRaw && clipProbeRaw.v !== undefined;
    log(`② 剪贴板读权限现读：${clipReadable ? '可读（' + JSON.stringify(String(clipProbeRaw.v).slice(0, 24)) + '）' : '读不出＝' + String(clipProbeRaw?.err || 'denied')}`);
    const box = await evalExpr(`(() => { const r = document.querySelector('[data-workbench-terminal-host] .xterm').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'right', buttons: 2, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'right', buttons: 2, clickCount: 1 });
    await sleep(1200);
    const ctxN = await evalExpr(`window.__vvCtxN`);
    const pasteReal = await evalExpr(`window.__vvTermDump().includes('PASTEMARK_7Z')`);
    log(`② 右键（真机）：contextmenu 到达 ${ctxN} 次｜粘贴落地=${pasteReal}`);
    let pasteAny = pasteReal;
    if (!pasteReal) {
      // 合成事件对证（handler＋clipboard 链的真伪——读不出时落地必败，但 handler 到没到要照实分开）
      await evalExpr(`document.querySelector('[data-workbench-terminal-host]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); true`);
      await sleep(1200);
      pasteAny = await evalExpr(`window.__vvTermDump().includes('PASTEMARK_7Z')`);
      log(`② 右键（合成对证）：粘贴落地=${pasteAny}`);
    }
    hard('② 右键无选中：contextmenu 到 handler（真机右键到达＝皮在）', ctxN >= 1, `ctxN=${ctxN}`);
    hard('② 右键无选中＝粘贴（PASTEMARK 经 onData 进 pty 回显）', pasteAny,
      clipReadable ? `real=${pasteReal} synth=${pasteAny}` : `环境阻断：clipboard-read ${String(clipProbeRaw?.err || 'denied')}（解法＝宿主剪贴板桥——跨线需求）`);
    await writeTerm(PANEL_ID, '\r\n');   // 把贴进来的命令放跑（回车）
    await sleep(800);
    // (d) 右键有选中＝复制（写路径判据＝**写入侧间谍**：handler 把选中内容交进 writeText——
    //  ⛔ 读回验证〔clipboard-read 本机被拒，读不出≠没复制〕）
    await evalExpr(`window.__vvTermProbe().selectAll(); true`);
    await sleep(300);
    const wD0 = await evalExpr(`window.__vvWrites.length`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'right', buttons: 2, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'right', buttons: 2, clickCount: 1 });
    await sleep(600);
    const wD = await evalExpr(`(() => { const w = window.__vvWrites.slice(${wD0});
      return { n: w.length, hasTermText: w.some((x) => x.includes('PASTEMARK') || x.includes('WHOAMI') || x.includes('Ping')) }; })()`);
    hard('② 右键有选中＝复制（writeText 间谍录到终端文本写入）', wD.n >= 1 && wD.hasTermText, JSON.stringify(wD));
    await evalExpr(`window.__vvTermProbe().clearSelection(); true`);

    console.log('\n—— ③ resize ——');
    const m0 = await evalExpr(`(() => { const t = window.__vvTermProbe(); return { cols: t.cols, rows: t.rows, iw: innerWidth, ih: innerHeight }; })()`);
    await send('Emulation.setDeviceMetricsOverride', { width: Math.max(640, m0.iw - 320), height: m0.ih, deviceScaleFactor: 1, mobile: false });
    await sleep(1200);
    const m1 = await evalExpr(`(() => { const t = window.__vvTermProbe(); return { cols: t.cols, rows: t.rows, iw: innerWidth }; })()`);
    log(`③ 视口 ${m0.iw}→${m1.iw}：页内 term ${m0.cols}×${m0.rows} → ${m1.cols}×${m1.rows}`);
    hard('③ 视口收窄 → term.cols 真变（ResizeObserver→fit 链活着）', m1.cols < m0.cols, JSON.stringify({ m0, m1 }));
    // 地气＝pty 自认的 mode con（中英两档输出都认：Columns/Lines⇔列/行）
    await writeTerm(PANEL_ID, 'mode con\r\n');
    await waitFor('mode con 回显', async () => (await evalExpr(`(() => { const s = window.__vvTermDump();
      return /Columns|设备 CON|状态/.test(s) ? s.slice(-600) : null; })()`)) || null, 15000, 700);
    const modeOut = await evalExpr(`window.__vvTermDump().slice(-600)`);
    log(`③ mode con 原文尾段：${JSON.stringify(modeOut.slice(-260))}`);
    const colM = /(?:Columns|列)\D{0,12}(\d{1,4})/.exec(modeOut);
    const rowM = /(?:Lines|行)\D{0,12}(\d{1,4})/.exec(modeOut);
    const ptyCols = colM ? Number(colM[1]) : -1;
    const ptyRows = rowM ? Number(rowM[1]) : -1;
    log(`③ pty mode con：cols=${ptyCols} rows=${ptyRows}（页内 ${m1.cols}×${m1.rows}）`);
    hard('③ pty 自认 cols/rows == 页内 term.cols/rows（resize 真到 pty——错行的上游判据）',
      ptyCols === m1.cols && ptyRows === m1.rows, `pty=${ptyCols}×${ptyRows} page=${m1.cols}×${m1.rows}`);
    await send('Emulation.clearDeviceMetricsOverride', {});
    await sleep(1200);
    const m2 = await evalExpr(`(() => { const t = window.__vvTermProbe(); return { cols: t.cols, rows: t.rows }; })()`);
    hard('③ 视口还原 → term.cols 弹回（双向都跟）', m2.cols === m0.cols, JSON.stringify({ m0, m2 }));

    console.log('\n—— ④ 多会话（B70 tab 条：外部会话对账＋切换整屏回放）——');
    // 先清场：开机双挂颗全关（⛔ 撞 StrictMode 孪生的老坑——宿主闸实证在案）。
    // 外部会话（不经面板）写 MARK；它上 tab 条的路＝visible 翻面触发重对账（B70 设计⛔ 轮询）。
    for (const id of ids) await closeTerm(id);
    await sleep(800);
    const foreign = await openTermRpc(80, 24);
    hard('④ 外部会话开成', !!(foreign && foreign.ok), JSON.stringify(foreign).slice(0, 100));
    const FID = foreign.data.id;
    await writeTerm(FID, 'echo MARK_FOREIGN_3Z\r\n');
    await sleep(1200);
    // 翻底面板 tab（problems→terminal）＝visible 翻面 → 重对账 → FID 上 tab 条
    await evalExpr(`document.querySelector('[data-workbench-panel-tab="problems"]')?.click(); true`);
    await sleep(400);
    await evalExpr(`document.querySelector('[data-workbench-panel-tab="terminal"]')?.click(); true`);
    await waitFor('外部会话经重对账上 tab 条', async () => (await evalExpr(`!!document.querySelector('[data-workbench-term-tab="${FID}"]')`)) || null, 15000, 700);
    hard('④ 外部开的会话经重对账上 tab 条（⛔ 轮询——visible 翻面触发）', true);
    // 点 FID tab＝切 tab 整屏回放（reset＋read(since:0)——B70 切换语义）
    await evalExpr(`document.querySelector('[data-workbench-term-tab="${FID}"]')?.click(); true`);
    await waitFor('切到 FID 回放外部 MARK', async () => (await evalExpr(`(() => { const t = window.__vvTermProbe();
      return t && window.__vvTermDump().includes('MARK_FOREIGN_3Z') ? true : null; })()`)) || null, 20000, 800);
    hard('④ 切 tab 整屏回放不丢（挂接外部活会话＋回放 MARK 可见）', true);
    // 不串：面板挂在 FID 上；再 RPC 开第三颗写他者 MARK——面板的缓冲⛔ 进他者 MARK
    const third = await openTermRpc(80, 24);
    const TID = third.data.id;
    await writeTerm(TID, 'echo MARK_FOREIGN_4Z\r\n');
    await sleep(1500);
    const buf4 = await evalExpr(`window.__vvTermDump()`);
    hard('④ 两活会话不串（他者 MARK ⛔ 进面板缓冲）', !buf4.includes('MARK_FOREIGN_4Z'), '缓冲里见到了他者 MARK');
    log('④ 照实注：B70 tab 条——切换＝整屏回放（环缓冲帽内全量，更早历史只有宿主有〔lost 洞照实标〕）；本条验对账/切换不串不丢。');
    await closeTerm(TID);

    console.log('\n—— ⑤ 长输出滚动 ——');
    const lat0 = Date.now();
    await rpc('termControl', { op: 'list' });
    const listLatIdle = Date.now() - lat0;
    const floodT0 = Date.now();
    await writeTerm(FID, 'for /L %i in (1,1,10000) do @echo LINE-%i\r\n');
    let listLatFlood = -1;
    const done = await waitFor('一万行吃完（LINE-10000 进缓冲）', async () => {
      const st = await evalExpr(`(() => { const t = window.__vvTermProbe(); const b = t.buffer.active;
        return { len: b.length, baseY: b.baseY, viewportY: b.viewportY, hasTail: window.__vvTermDump().includes('LINE-10000'), rows: t.rows }; })()`);
      if (st.baseY > 2000 && listLatFlood < 0) {   // 洪水中段量一发 list RPC 延迟
        const tL = Date.now(); await rpc('termControl', { op: 'list' }); listLatFlood = Date.now() - tL;
      }
      return st.hasTail ? st : null;
    }, 150000, 900);
    const floodMs = Date.now() - floodT0;
    const fin = await evalExpr(`(() => { const t = window.__vvTermProbe(); const b = t.buffer.active;
      const s = window.__vvTermDump();
      return { len: b.length, baseY: b.baseY, viewportY: b.viewportY, rows: t.rows,
        hasLine1: s.split('\\n').some((l) => l === 'LINE-1'), hasTail: s.includes('LINE-10000') }; })()`);
    log(`⑤ 读数：一万行 ${floodMs}ms 吃完｜缓冲 len=${fin.len}（rows=${fin.rows}）｜baseY=${fin.baseY}｜viewportY=${fin.viewportY}｜idle list RPC ${listLatIdle}ms｜洪水中 ${listLatFlood}ms`);
    hard('⑤ scrollback 真封顶 5000（len == 5000 + rows）', fin.len === 5000 + fin.rows, JSON.stringify(fin));
    hard('⑤ 最老行被挤走（LINE-1 不在缓冲＝真封顶不是假存）', fin.hasLine1 === false, 'LINE-1 还在');
    hard('⑤ 尾部完整（LINE-10000 在场）', fin.hasTail === true);
    hard('⑤ 贴底自动跟随（viewportY == baseY）', fin.viewportY === fin.baseY, `viewportY=${fin.viewportY} baseY=${fin.baseY}`);
    hard('⑤ 洪水中 list RPC ⛔ 被拖死（<5s）', listLatFlood >= 0 && listLatFlood < 5000, `lat=${listLatFlood}ms`);
    // 上翻不被拽回：再开一轮洪水，中途 scrollLines(-200)
    await writeTerm(FID, 'for /L %i in (1,1,6000) do @echo WAVE2-%i\r\n');
    let wave2Mid = false;
    try {
      wave2Mid = await waitFor('WAVE2 半程', async () => (await evalExpr(`(() => {
        return window.__vvTermDump().includes('WAVE2-3000') ? true : null; })()`)) || null, 150000, 1200);
    } catch (e) {
      const ev = await evalExpr(`(() => { const t = window.__vvTermProbe(); const b = t.buffer.active;
        return { len: b.length, baseY: b.baseY, vy: b.viewportY, tail: window.__vvTermDump().slice(-200) }; })()`).catch(() => null);
      log(`⑤ WAVE2 半程超时证物：${JSON.stringify(ev)}`);
      throw e;
    }
    await evalExpr(`window.__vvTermProbe().scrollLines(-200); true`);
    await sleep(400);
    const up0 = await evalExpr(`(() => { const b = window.__vvTermProbe().buffer.active; return { vy: b.viewportY, by: b.baseY }; })()`);
    await waitFor('WAVE2 尾', async () => (await evalExpr(`(() => {
      return window.__vvTermDump().includes('WAVE2-6000') ? true : null; })()`)) || null, 150000, 1200);
    const up1 = await evalExpr(`(() => { const b = window.__vvTermProbe().buffer.active; return { vy: b.viewportY, by: b.baseY }; })()`);
    log(`⑤ 上翻读数：翻后 vy/by=${up0.vy}/${up0.by} → 尾波后 ${up1.vy}/${up1.by}`);
    hard('⑤ 上翻不被拽回（翻走后 viewportY 始终 < baseY＝⛔ 强行拉回底部）',
      up0.vy < up0.by && up1.vy < up1.by, JSON.stringify({ up0, up1 }));
    await closeTerm(FID);

    console.log(`\n== p57-term-ui-gate: PASS ${pass} / FAIL ${fail} ｜ 页上下文重置 ${resetCount} 次 ==`);
    process.exitCode = fail === 0 ? 0 : 1;
  } catch (e) {
    console.log('  FAIL 闸炸 ::', String(e && e.message || e).slice(0, 260));
    process.exitCode = 1;
  } finally {
    killExe();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
    try { if (viteChild) viteChild.kill(); } catch { }
  }
})();
