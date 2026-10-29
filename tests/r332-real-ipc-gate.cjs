#!/usr/bin/env node
/* R332／#193 ③：真 Tauri IPC 注册与 emit 送达——真机活闸（真 app・真 WebView2・零 mock）。
 * 真机起法（先起 app 再跑本闸，两边都在真机上）：
 *   PowerShell:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
 *                pnpm app        （tauri dev；首次 cargo build 会等一会儿，窗口起来为准）
 *                node tests/r332-real-ipc-gate.cjs [--port=9333] [--timeoutMs=240000] [--doc=Cargo.toml]
 * 证人五步（全走真线：webview JS → core.invoke('vvh_request') → Rust → app.emit("vvh-message") → webview 事件监听器）：
 *   [1] CDP 找到真页面（devUrl 1420 的 app.html）——找不到＝app 没起或调试口没开，后面全无从谈起
 *   [2] 证人 A：status 一往返 ⇒ {vvh:'res',ok:true} 信封回到**事件监听器**（protocol.rs rpc_reply 后那颗
 *       emit，生产唯一回程）＝「vvh_request 已注册」＋「emit 送达」一颗往返双证；读数念 projectRoot／projectRootSource
 *   [3] 证人 B：openDoc ⇒ 另一路 emit（{vvh:'doc',op:'init'}，send_init）＝非回执类的推送送达＋真开档读盘
 *       （⚠ `pnpm app` 的 dev 工程根＝src-tauri——tauri dev 把 app 的 cwd 钉在那 ⇒ 靶默认 `Cargo.toml`；
 *          openDoc 不限扩展名，只查「root 下有这颗档」；换根跑用 --doc 传那颗根下现成的档）
 *   [4] 证人 C：未知方法 ⇒ {ok:false,code:'NOT_REGISTERED'}＝路由真在跑（恒真式那种闸当场现形不了这颗）
 *   [5] 证人 D：updateConfig {compile.autoRecompile:true}（幂等：默认即 true）⇒ {vvh:'push',op:'configChanged'}
 *       （push_desktop_op）＝「写完必推」那维的真机腿
 * 零写脏：config 靶＝<工程根>/.vscode/settings.json（.gitignore 罩住）；openDoc 只读；账落 .vv/（gitignored）。
 * 不进 run-all GATES（跑批无真窗可连）・也⛔ 进 vitest——它的「牙」＝真 app 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';

const opt = { port: '9333', timeoutMs: '240000', doc: 'Cargo.toml' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

async function main() {
  const base = `http://127.0.0.1:${opt.port}`;
  // [1] 找真页面：轮询 /json 直到 app.html 那张页出现（覆盖 cargo build＋vite＋开窗整段）
  const deadline = Date.now() + Number(opt.timeoutMs);
  let target = null;
  while (Date.now() < deadline && !target) {
    try {
      const res = await fetch(`${base}/json`);
      const list = await res.json();
      target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')) || null;
    } catch { /* 还没起，接着等 */ }
    if (!target) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!target) {
    step(1, false, '找到真机页面（CDP）', `${base}/json 里没有 app.html 那张页——app 起了吗？WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS 开了吗？`);
    return;
  }
  step(1, true, '找到真机页面（CDP）', target.url);

  // CDP 会话（Node ≥22 全局 WebSocket，零依赖）
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上'));
  });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable', {});

  // 页内证人串（一次 evaluate 跑完 A–D，回程交结构化读数）
  const expression = '(async () => {\n'
    + '  const wait = (ms) => new Promise((r) => setTimeout(r, ms));\n'
    + '  // 首跑踩坑：/json 里页面一出现就 evaluate 会抢在 Tauri 注入 __TAURI__ 之前（NO_GLOBAL_TAURI 假红）。\n'
    + '  // 与 app.html 垫片同一款等法：轮询到在场为止（~10s 帽）。\n'
    + '  let t = null;\n'
    + '  for (let i = 0; i < 100 && !(t && t.core && t.event); i++) { t = window.__TAURI__; if (!t || !t.core || !t.event) await wait(100); }\n'
    + '  if (!t || !t.core || !t.event) return { fatal: "NO_GLOBAL_TAURI" };\n'
    + '  const seen = [];\n'
    + '  const un = await t.event.listen("vvh-message", (e) => seen.push(e.payload));\n'
    + '  const fire = (msg) => t.core.invoke("vvh_request", { msg: JSON.stringify(msg) });\n'
    + '  fire({ vvh: "req", id: "r332-a-status", method: "status", args: {} });\n'
    + '  await wait(1500);\n'
    + '  fire({ vvh: "req", id: "r332-b-open", method: "openDoc", args: { path: ' + JSON.stringify(opt.doc) + ' } });\n'
    + '  await wait(1500);\n'
    + '  fire({ vvh: "req", id: "r332-c-nomethod", method: "r332NoSuchMethod", args: {} });\n'
    + '  await wait(1000);\n'
    + '  fire({ vvh: "req", id: "r332-d-upd", method: "updateConfig", args: { key: "compile.autoRecompile", value: true } });\n'
    + '  await wait(1500);\n'
    + '  un();\n'
    + '  const by = (fn) => seen.find(fn) || null;\n'
    + '  return {\n'
    + '    seenCount: seen.length,\n'
    + '    kinds: seen.map((p) => [p && p.vvh, p && (p.op || p.id || "?")].join(":")),\n'
    + '    a: by((p) => p && p.vvh === "res" && p.id === "r332-a-status"),\n'
    + '    bRes: by((p) => p && p.vvh === "res" && p.id === "r332-b-open"),\n'
    + '    b: by((p) => p && p.vvh === "doc" && p.op === "init"),\n'
    + '    c: by((p) => p && p.vvh === "res" && p.id === "r332-c-nomethod"),\n'
    + '    d: by((p) => p && p.vvh === "res" && p.id === "r332-d-upd"),\n'
    + '    dPush: by((p) => p && p.vvh === "push" && p.op === "configChanged"),\n'
    + '  };\n'
    + '})()';
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) {
    console.log('页内执行抛了：', JSON.stringify(r.result.exceptionDetails, null, 1));
  }
  const v = r.result && r.result.result && r.result.result.value;
  try { ws.close(); } catch { /* 收尾不揪 */ }

  if (!v || v.fatal) {
    step(2, false, '证人 A：status 一往返（IPC 注册＋emit 送达双证）', v ? v.fatal : 'CDP 没交回读数（页面还在装载？重跑一次）');
    step(3, false, '证人 B：openDoc → doc init 推送', '前置步未过');
    step(4, false, '证人 C：未知方法 → NOT_REGISTERED', '前置步未过');
    step(5, false, '证人 D：updateConfig → configChanged 推送', '前置步未过');
    return;
  }
  console.log(`    页内收到 ${v.seenCount} 条 vvh-message：${JSON.stringify(v.kinds)}`);

  // [2] 证人 A：回执信封回到事件监听器＝注册＋送达双证
  const a = v.a;
  const aOk = !!(a && a.vvh === 'res' && a.id === 'r332-a-status' && a.ok === true
    && a.data && typeof a.data.projectRoot === 'string' && typeof a.data.projectRootSource === 'string');
  step(2, aOk, '证人 A：status 一往返（IPC 注册＋emit 送达双证）',
    aOk ? `projectRoot=${a.data.projectRoot} source=${a.data.projectRootSource} bridgeListening=${a.data.bridgeListening}`
      : `a=${JSON.stringify(a && { vvh: a.vvh, id: a.id, ok: a.ok, code: a.code, error: a.error })}`);

  // [3] 证人 B：openDoc 的回执＋doc init 推送（两路 emit 都要到）
  const b = v.b;
  const bRes = v.bRes;
  const bOk = !!(bRes && bRes.ok === true
    && b && b.op === 'init' && b.docName === opt.doc && typeof b.content === 'string' && b.content.length > 0);
  step(3, bOk, '证人 B：openDoc → doc init 推送',
    bOk ? `docName=${b.docName} content=${b.content.length} 字符 siblings=${(b.siblings || []).length}`
      : `bRes.ok=${bRes && bRes.ok} b=${JSON.stringify(b && { op: b.op, docName: b.docName, code: b.code })}`);

  // [4] 证人 C：未知方法按 NOT_REGISTERED 拒＝路由真在跑
  const c = v.c;
  const cOk = !!(c && c.vvh === 'res' && c.id === 'r332-c-nomethod' && c.ok === false && c.code === 'NOT_REGISTERED');
  step(4, cOk, '证人 C：未知方法 → NOT_REGISTERED',
    cOk ? (c.error || '').slice(0, 90) : `c=${JSON.stringify(c && { ok: c.ok, code: c.code })}`);

  // [5] 证人 D：写完必推（updateConfig → push configChanged）
  const d = v.d;
  const dPush = v.dPush;
  const dOk = !!(d && d.ok === true && dPush && dPush.vvh === 'push' && dPush.op === 'configChanged');
  step(5, dOk, '证人 D：updateConfig → configChanged 推送',
    dOk ? 'res ok＋push op=configChanged 两路都到' : `d.ok=${d && d.ok} dPush=${JSON.stringify(dPush)}`);
}

main().then(() => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  console.error('闸本身出问题（⛔ 判成败）：', e && (e.stack || e.message || e));
  process.exit(1);
});
