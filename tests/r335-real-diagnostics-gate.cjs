#!/usr/bin/env node
/* R335／#141：桌面（Tauri）真机那一格——编译诊断那张区（`data-compile-diagnostics`）＋留档还原（R202 两半）在真 app 里点验。
 * 真机起法（先起 app 再跑本闸，两边都在真机上）：
 *   PowerShell:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
 *                pnpm app        （tauri dev；首次 cargo build 会等一会儿，窗口起来为准）
 *                node tests/r335-real-diagnostics-gate.cjs [--port=9333] [--timeoutMs=240000]
 * 证人六步（全走真线：真首页源码卡 → 真点卡 → 真编译（webview 内 yosys-wasm）→ 真失败脸 → 盘上真留档 → 真还原脸 → 真成功轮）：
 *   [1] CDP 找到真页面（devUrl 1420 的 app.html）——找不到＝app 没起或调试口没开
 *   [2] 证人源码落盘（坏／好各一份，dev 根下 r335-bad-<run>.v・r335-good-<run>.v）＋首页重装
 *       → 坏源卡在场（真 listSources 读到它）→ 真点卡 → index.html?src= 载入 → 诊断区在场（编译开跑）
 *   [3] 失败脸：诊断区自动展开（problems 一非空就 open）＋一条错误点名证人档＋原始 yosys 日志在场
 *       ＋状态行「错误 1」＋**无**「上次会话」标注（本轮＝新编译，⛔ 留档诈尸）
 *   [4] 盘上留档：<dev 根>/.vv/logs/compile.log 在场且新增段含 error（appendOutput 真落——屏幕不再是唯一副本）
 *   [5] 重开无参画布（index.html 不带 src）→ 起手还原：「上次会话的编译留档（非本轮编译）」上屏
 *       ＋那条错误照原样回来（problems.json 还原）＋日志在场（R202 束2 的真机那一半）
 *   [6] 回首页真点好源卡 → 编译成功：「没有编译问题」＋「错误 0」＋无「上次会话」标注
 *       ＋留档再长一段（成功轮也留档——appendOutput 成功臂同一条）
 * 零写脏：证人档＝src-tauri/r335-*.v（.gitignore 罩住）；留档落 <dev 根>/.vv/logs/（.vv/ 罩住）；
 *   闸起手清上一轮的 r335-*.v。
 * 不进 run-all GATES（跑批无真窗可连）・也⛔ 进 vitest——牙＝真 app 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const opt = { port: '9333', timeoutMs: '240000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

const REPO = path.resolve(__dirname, '..');
const DEV_ROOT = path.join(REPO, 'src-tauri');          // tauri dev 把 app 的 cwd 钉在 src-tauri ⇒ dev 工程根
const LOG_PATH = path.join(DEV_ROOT, '.vv', 'logs', 'compile.log');

const BAD_BODY = 'module r335bad(a, y);\n  input a;\n  output y;\n  assign y = a + ;\nendmodule\n';
const GOOD_BODY = 'module r335good(a, y);\n  input a;\n  output y;\n  assign y = ~a;\nendmodule\n';

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

async function main() {
  // ── 种子：清上一轮证人源码 → 落坏／好两份 → 记留档起读
  const runId = String(Date.now());
  const badName = `r335-bad-${runId}.v`;
  const goodName = `r335-good-${runId}.v`;
  for (const f of fs.readdirSync(DEV_ROOT)) {
    if (/^r335-.*\.v$/.test(f)) { try { fs.unlinkSync(path.join(DEV_ROOT, f)); } catch { /* 下一轮再清 */ } }
  }
  fs.writeFileSync(path.join(DEV_ROOT, badName), BAD_BODY, 'utf8');
  fs.writeFileSync(path.join(DEV_ROOT, goodName), GOOD_BODY, 'utf8');
  const logBefore = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8') : '';

  const base = `http://127.0.0.1:${opt.port}`;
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
  step(1, true, '找到真机页面（CDP）', `${target.url}（证人源码 ${badName}・${goodName}）`);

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
  const evalExpr = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails));
    }
    return r.result && r.result.result && r.result.result.value;
  };
  await send('Runtime.enable', {});
  await send('Page.enable', {});

  // ── 诊断区现读（一份表达式吃所有步）
  const probe = 'window.__r335probe=function(){'
    + ' var d=document.querySelector("details[data-compile-diagnostics]");'
    + ' if(!d) return {present:false};'
    + ' var sum=d.querySelector("summary");'
    + ' var lis=document.querySelectorAll("li[data-compile-problem]");'
    + ' var pre=d.querySelector("details[data-compile-log] pre");'
    + ' var s=sum?sum.textContent:"";'
    + ' return {present:true, open:!!d.open, sum:s, n:lis.length,'
    + '  first:lis[0]?lis[0].textContent:"", log:pre?pre.textContent:"",'
    + '  full:d.textContent,'
    + '  fresh:s.indexOf("上次会话")<0}; };'
    + 'window.__r335probe';

  // ── [2] 首页重装 → 坏源卡在场 → 真点卡 → 画布载入（编译开跑）
  await send('Page.navigate', { url: target.url });
  let cardHref = null;
  for (let i = 0; i < 30 && !cardHref; i++) {
    await new Promise((r) => setTimeout(r, 500));
    cardHref = await evalExpr('(function(){ var a=document.querySelector(\'a.card[href*="' + badName + '"]\'); return a ? a.getAttribute("href") : null; })()');
  }
  if (!cardHref) {
    step(2, false, '首页坏源卡 → 真点卡 → 画布载入（编译开跑）', `首页没列出 ${badName}（listSources 没读到？dev 根对吗？）`);
    return;
  }
  const clicked = await evalExpr('(function(){ var a=document.querySelector(\'a.card[href*="' + badName + '"]\'); if(!a) return false; a.click(); return true; })()');
  let navNote = '';
  let canvasOn = false;
  for (let i = 0; i < 40 && !canvasOn; i++) {
    await new Promise((r) => setTimeout(r, 500));
    canvasOn = await evalExpr('(function(){ return location.href.indexOf("index.html?src=")>=0 && document.readyState==="complete"'
      + ' && !!document.querySelector("details[data-compile-diagnostics]"); })()');
    if (!canvasOn && i === 39 && clicked) {
      // 点击没导航那一族：兜底走一次 Page.navigate，读数里写明
      await send('Page.navigate', { url: 'http://localhost:1420/' + cardHref });
      navNote = '（点击没导航，Page.navigate 兜底）';
      for (let j = 0; j < 40 && !canvasOn; j++) {
        await new Promise((r) => setTimeout(r, 500));
        canvasOn = await evalExpr('(function(){ return location.href.indexOf("index.html?src=")>=0 && document.readyState==="complete"'
          + ' && !!document.querySelector("details[data-compile-diagnostics]"); })()');
      }
    }
  }
  if (!canvasOn) {
    step(2, false, '首页坏源卡 → 真点卡 → 画布载入（编译开跑）', '20s 内没到 index.html?src= ＋诊断区（编译没开跑？）');
    return;
  }
  step(2, true, '首页坏源卡 → 真点卡 → 画布载入（编译开跑）', `卡=${cardHref}・点击=${clicked}${navNote}・诊断区在场`);

  // ── [3] 失败脸：自动展开＋一条错误点名证人档＋原始日志＋「错误 1」＋非留档
  await evalExpr(probe);
  let f3 = null;
  for (let i = 0; i < 120 && !f3; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const p = await evalExpr('window.__r335probe()');
    if (p && p.present && p.n >= 1 && p.sum.indexOf('错误 1') >= 0) f3 = p;
  }
  const ok3 = !!(f3 && f3.open === true && f3.n >= 1
    && f3.first.indexOf(badName) >= 0 && f3.first.indexOf('错误') >= 0
    && f3.fresh === true
    && /error/i.test(f3.log) && f3.log.length > 100);
  step(3, ok3, '失败脸：诊断区自动展开＋错误点名证人档＋原始日志',
    ok3 ? `open・条数=${f3.n}・状态「${f3.sum.replace(/\s+/g, ' ').slice(0, 40)}」・日志 ${f3.log.length} 字符（含 error）`
      : `f3=${JSON.stringify(f3 && { open: f3.open, n: f3.n, sum: f3.sum && f3.sum.slice(0, 60), first: f3.first && f3.first.slice(0, 80), logLen: f3.log && f3.log.length, fresh: f3.fresh })}`);

  // ── [4] 盘上留档：新增段含 error
  const logAfterFail = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8') : '';
  const tailFail = logAfterFail.startsWith(logBefore) ? logAfterFail.slice(logBefore.length) : logAfterFail;
  const ok4 = !!(tailFail.length > 50 && /error/i.test(tailFail));
  step(4, ok4, '盘上留档（appendOutput 真落）',
    ok4 ? `${LOG_PATH} 新增 ${tailFail.length} 字符（含 error）` : `新增段 ${tailFail.length} 字符（含 error=${/error/i.test(tailFail)}）`);

  // ── [5] 重开无参画布 → 起手还原「上次会话的编译留档（非本轮编译）」＋那条错误照原样回来
  await send('Page.navigate', { url: 'http://localhost:1420/index.html' });
  await evalExpr(probe);
  let f5 = null;
  for (let i = 0; i < 30 && !f5; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const p = await evalExpr('window.__r335probe()');
    if (p && p.present && p.sum.indexOf('上次会话') >= 0) f5 = p;
  }
  const ok5 = !!(f5 && f5.n >= 1 && f5.first.indexOf(badName) >= 0
    && f5.sum.indexOf('上次会话的编译留档（非本轮编译）') >= 0
    && /error/i.test(f5.log));
  step(5, ok5, '重开无参画布 → 起手还原「上次会话的编译留档」＋错误照原样回来',
    ok5 ? `「上次会话」上屏・条数=${f5.n}・点名 ${badName}・日志 ${f5.log.length} 字符`
      : `f5=${JSON.stringify(f5 && { n: f5.n, sum: f5.sum && f5.sum.slice(0, 80), first: f5.first && f5.first.slice(0, 80), logLen: f5.log && f5.log.length })}`);

  // ── [6] 回首页真点好源卡 → 成功脸：「没有编译问题」＋「错误 0」＋无「上次会话」＋留档再长一段
  await send('Page.navigate', { url: 'http://localhost:1420/app.html' });
  let goodHref = null;
  for (let i = 0; i < 30 && !goodHref; i++) {
    await new Promise((r) => setTimeout(r, 500));
    goodHref = await evalExpr('(function(){ var a=document.querySelector(\'a.card[href*="' + goodName + '"]\'); return a ? a.getAttribute("href") : null; })()');
  }
  if (!goodHref) {
    step(6, false, '真点好源卡 → 「没有编译问题」＋成功轮也留档', `首页没列出 ${goodName}`);
    return;
  }
  await evalExpr('(function(){ var a=document.querySelector(\'a.card[href*="' + goodName + '"]\'); if(a) a.click(); return true; })()');
  let navNote6 = '';
  let goodOn = false;
  for (let i = 0; i < 40 && !goodOn; i++) {
    await new Promise((r) => setTimeout(r, 500));
    goodOn = await evalExpr('(function(){ return location.href.indexOf("index.html?src=")>=0 && location.href.indexOf(' + JSON.stringify(goodName) + ')>=0; })()');
    if (!goodOn && i === 39) {
      await send('Page.navigate', { url: 'http://localhost:1420/' + goodHref });
      navNote6 = '（点击没导航，Page.navigate 兜底）';
      for (let j = 0; j < 40 && !goodOn; j++) {
        await new Promise((r) => setTimeout(r, 500));
        goodOn = await evalExpr('(function(){ return location.href.indexOf("index.html?src=")>=0 && location.href.indexOf(' + JSON.stringify(goodName) + ')>=0; })()');
      }
    }
  }
  await evalExpr(probe);
  let f6 = null;
  for (let i = 0; i < 90 && !f6; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const p = await evalExpr('(function(){ var r=window.__r335probe(); if(r&&r.present&&r.sum.indexOf("错误 0")>=0&&r.sum.indexOf("正在编译")<0) return r; return null; })()');
    if (p) f6 = p;
  }
  const logAfterGood = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8') : '';
  const tailGood = logAfterGood.startsWith(logAfterFail) ? logAfterGood.slice(logAfterFail.length) : logAfterGood;
  const ok6 = !!(f6 && goodOn
    && f6.sum.indexOf('错误 0') >= 0 && f6.fresh === true
    && f6.full.indexOf('没有编译问题') >= 0
    && tailGood.length > 50 && /r335good/i.test(tailGood));
  step(6, ok6, '真点好源卡 → 「没有编译问题」＋成功轮也留档',
    ok6 ? `「错误 0」・「没有编译问题」・无「上次会话」・留档新增 ${tailGood.length} 字符（含 r335good）${navNote6}`
      : `f6=${JSON.stringify(f6 && { sum: f6.sum && f6.sum.slice(0, 60), fresh: f6.fresh, noProb: f6.full && f6.full.indexOf('没有编译问题') >= 0 })} goodOn=${goodOn} 新增段=${tailGood.length}（含 r335good=${/r335good/i.test(tailGood)}）`);

  try { ws.close(); } catch { /* 收尾不揪 */ }
}

main().then(() => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  console.error('闸本身出问题（⛔ 判成败）：', e && (e.stack || e.message || e));
  process.exit(1);
});
