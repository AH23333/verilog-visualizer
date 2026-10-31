#!/usr/bin/env node
/* R333／#191 ①：桌面（Tauri）真机那一跑——回退网消费端（「上一版」按钮・版本单・退回）在真 app 里点验。
 * 真机起法（先起 app 再跑本闸，两边都在真机上）：
 *   PowerShell:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
 *                pnpm app        （tauri dev；首次 cargo build 会等一会儿，窗口起来为准）
 *                node tests/r333-real-rollback-gate.cjs [--port=9333] [--timeoutMs=240000]
 * 证人六步（全走真线：真首页文档卡 → 真导航 → 真 init → 真写（同一条 shim 桥）→ 真按钮／真单子 → 真退回）：
 *   [1] CDP 找到真页面（devUrl 1420 的 app.html）——找不到＝app 没起或调试口没开
 *   [2] 种子落盘（真夹具 fsm_controller.djs 复制成 dev 根下的 r333-witness-<run>.djs）＋首页重装
 *       → 文档卡在场（真 listDocs 读到它）→ 真点卡 → doc.html?open= 载入 → [data-snap-open] 在场
 *       （页自己的 init 真到了：那颗按钮只在 doc 状态立起来后才长）
 *   [3] openDoc 重推 init：content === 种子（盘上真值过真桥读回）＋docName 对得上
 *   [4] 误清那一枪：经同一条 shim 桥发 {vvh:'doc',op:'edit',content:'{"cells":[]}'}（真用户误操作形——
 *       DocApp debounce 里那一枪的信封同款）→ openDoc init content === 清空版（盘上真被清了＝写前快照真落）
 *   [5] 真点 [data-snap-open] → [data-snap-dialog] 开 → [data-snap-row] 在场（真 listSnapshots UI）
 *       ＋RPC 读数：total=1・oldBytes=种子字节・newBytes=清空字节・present=true
 *   [6] 真点 [data-snap-restore] → ①restore 回包（restoredFrom＝那一版・snapshot≠null・created=false）
 *       ②onRestored 的 init content === 种子（盘换回来了＋画布重载）③单子重拉后两行
 *       （退回这一枪自留版＝「退错了还能再退」那句在真机上真）
 * 零写脏：证人档＝src-tauri/r333-witness-<run>.djs（.gitignore 的 src-tauri/*.djs 罩住）；快照落
 *   <dev 根>/.vv/snapshots/（.vv/ 罩住）；闸起手清上一轮的 r333-witness-*.djs。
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
const SEED_SRC = path.join(REPO, 'test_files', 'alu_top', 'fsm_controller.djs');
const CLEARED = '{"cells":[]}';

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

async function main() {
  // ── 种子：清上一轮证人档 → 复制真夹具成 dev 根下的 r333-witness-<run>.djs
  const runId = String(Date.now());
  const docName = `r333-witness-${runId}.djs`;
  for (const f of fs.readdirSync(DEV_ROOT)) {
    if (/^r333-witness-.*\.djs$/.test(f)) { try { fs.unlinkSync(path.join(DEV_ROOT, f)); } catch { /* 下一轮再清 */ } }
  }
  const seed = fs.readFileSync(SEED_SRC, 'utf8');
  const seedBytes = Buffer.byteLength(seed, 'utf8');
  const clearedBytes = Buffer.byteLength(CLEARED, 'utf8');
  fs.writeFileSync(path.join(DEV_ROOT, docName), seed, 'utf8');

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
  step(1, true, '找到真机页面（CDP）', `${target.url}（证人档 ${docName}・种子 ${seedBytes} 字节）`);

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

  // ── [2] 首页重装（重拉文档清单）→ 卡在场 → 真点卡 → doc 页载入 → 按钮在场
  await send('Page.navigate', { url: target.url });
  let cardHref = null;
  for (let i = 0; i < 30 && !cardHref; i++) {
    await new Promise((r) => setTimeout(r, 500));
    cardHref = await evalExpr('(function(){ var t=window.__TAURI__; if(!t) return null;'
      + ' var a=document.querySelector(\'a.card[href*="' + docName + '"]\'); return a ? a.getAttribute("href") : null; })()');
  }
  if (!cardHref) {
    step(2, false, '首页文档卡 → 真点卡 → doc 页「上一版」按钮', `首页没列出 ${docName}（listDocs 没读到？dev 根对吗？）`);
    return;
  }
  const clicked = await evalExpr('(function(){ var a=document.querySelector(\'a.card[href*="' + docName + '"]\'); if(!a) return false; a.click(); return true; })()');
  let navNote = '';
  let docReady = false;
  for (let i = 0; i < 16 && !docReady; i++) {
    await new Promise((r) => setTimeout(r, 500));
    docReady = await evalExpr('(function(){ return location.href.indexOf("doc.html")>=0 && document.readyState==="complete"'
      + ' && !!document.querySelector("[data-snap-open]"); })()');
    if (!docReady && i === 15 && clicked) {
      // 点击没导航（ WebView 锚点被拦那一族）：兜底走一次 Page.navigate，读数里写明
      await send('Page.navigate', { url: 'http://localhost:1420/' + cardHref });
      navNote = '（点击没导航，Page.navigate 兜底）';
      for (let j = 0; j < 16 && !docReady; j++) {
        await new Promise((r) => setTimeout(r, 500));
        docReady = await evalExpr('(function(){ return location.href.indexOf("doc.html")>=0 && document.readyState==="complete"'
          + ' && !!document.querySelector("[data-snap-open]"); })()');
      }
    }
  }
  if (!docReady) {
    step(2, false, '首页文档卡 → 真点卡 → doc 页「上一版」按钮', 'doc 页 8s 内没长出 [data-snap-open]（init 没到？）');
    return;
  }
  step(2, true, '首页文档卡 → 真点卡 → doc 页「上一版」按钮', `卡=${cardHref}・点击=${clicked}${navNote}・按钮在场`);

  // ── 装记录器＋发枪器（doc 页一份；真桥上另听一路 vvh-message，真 invoke 发 req）
  const installed = await evalExpr('(async function(){\n'
    + '  var wait=function(ms){return new Promise(function(r){setTimeout(r,ms);});};\n'
    + '  var t=null; for(var i=0;i<100&&!(t&&t.core&&t.event);i++){t=window.__TAURI__; if(!t||!t.core||!t.event) await wait(100);}\n'
    + '  if(!t||!t.core||!t.event) return "NO_GLOBAL_TAURI";\n'
    + '  if(!window.__r333||!window.__r333un){\n'
    + '    window.__r333={seen:[],mark:0};\n'
    + '    window.__r333un=await t.event.listen("vvh-message",function(e){window.__r333.seen.push(e.payload);});\n'
    + '  }\n'
    + '  window.__r333fire=function(m){return t.core.invoke("vvh_request",{msg:JSON.stringify(m)});};\n'
    + '  window.__r333post=function(m){window.acquireVsCodeApi().postMessage(m);};\n'
    + '  return window.__r333&&window.__r333un?"ok":"NO_RECORDER";\n'
    + '})()');
  if (installed !== 'ok') {
    step(3, false, 'openDoc 重推 init＝盘上真值过真桥', `记录器没装上：${installed}`);
    return;
  }

  // ── [3] openDoc 重推 init：content === 种子
  await evalExpr(`window.__r333fire({vvh:"req",id:"r333-open-1",method:"openDoc",args:{path:${JSON.stringify(docName)}}})`);
  await new Promise((r) => setTimeout(r, 1500));
  let v3 = await evalExpr('(function(){ var s=window.__r333.seen; for(var i=s.length-1;i>=0;i--){ var p=s[i];'
    + ' if(p&&p.vvh==="doc"&&p.op==="init"&&p.docName===' + JSON.stringify(docName) + ') return {docName:p.docName,content:p.content||""}; } return null; })()');
  const ok3 = !!(v3 && v3.content === seed);
  step(3, ok3, 'openDoc 重推 init＝盘上真值过真桥',
    ok3 ? `docName=${v3.docName}・content=${v3.content.length} 字符（===种子）`
      : `v3=${JSON.stringify(v3 && { docName: v3.docName, len: v3.content && v3.content.length })}`);

  // ── [4] 误清那一枪（DocApp debounce 同款信封，同一条 shim 桥）→ 盘上真清了
  await evalExpr(`window.__r333post({vvh:"doc",op:"edit",content:${JSON.stringify(CLEARED)}})`);
  await new Promise((r) => setTimeout(r, 1200));
  await evalExpr(`window.__r333fire({vvh:"req",id:"r333-open-2",method:"openDoc",args:{path:${JSON.stringify(docName)}}})`);
  await new Promise((r) => setTimeout(r, 1500));
  const v4 = await evalExpr('(function(){ var s=window.__r333.seen; for(var i=s.length-1;i>=0;i--){ var p=s[i];'
    + ' if(p&&p.vvh==="doc"&&p.op==="init"&&p.docName===' + JSON.stringify(docName) + ') return {content:p.content||""}; } return null; })()');
  const ok4 = !!(v4 && v4.content === CLEARED);
  step(4, ok4, '误清那一枪（doc:edit 过真桥）→ 盘上真被清',
    ok4 ? `init content=${v4.content.length} 字符（===清空版）＝写前快照那一枪真落` : `v4=${JSON.stringify(v4 && { len: v4.content && v4.content.length })}`);

  // ── [5] 真点 [data-snap-open] → 单子开 → 行在场 ＋ listSnapshots RPC 读数
  await evalExpr('document.querySelector("[data-snap-open]").click()');
  await new Promise((r) => setTimeout(r, 1200));
  const v5dom = await evalExpr('(function(){ return {'
    + ' dialog:!!document.querySelector("[data-snap-dialog]"),'
    + ' rows:document.querySelectorAll("[data-snap-row]").length,'
    + ' restores:document.querySelectorAll("[data-snap-restore]").length }; })()');
  await evalExpr(`window.__r333fire({vvh:"req",id:"r333-list-1",method:"listSnapshots",args:{path:${JSON.stringify(docName)}}})`);
  await new Promise((r) => setTimeout(r, 1200));
  const v5 = await evalExpr('(function(){ var s=window.__r333.seen; for(var i=s.length-1;i>=0;i--){ var p=s[i];'
    + ' if(p&&p.vvh==="res"&&p.id==="r333-list-1") return p; } return null; })()');
  const d5 = v5 && v5.ok === true && v5.data;
  const ok5 = !!(v5dom && v5dom.dialog && v5dom.rows >= 1 && v5dom.restores >= 1
    && d5 && d5.total === 1 && d5.indexPresent === true
    && d5.versions && d5.versions.length === 1
    && d5.versions[0].oldBytes === seedBytes && d5.versions[0].newBytes === clearedBytes
    && d5.versions[0].present === true);
  const seq1 = d5 && d5.versions && d5.versions[0].seq;
  step(5, ok5, '真点「上一版」→ 单子开 → 第一版在场',
    ok5 ? `dialog・rows=${v5dom.rows}・total=${d5.total}・seq=${seq1}・old=${d5.versions[0].oldBytes}→new=${d5.versions[0].newBytes}・present`
      : `dom=${JSON.stringify(v5dom)} rpc=${JSON.stringify(d5 && { total: d5.total, n: d5.versions && d5.versions.length })}`);

  // ── [6] 真点 [data-snap-restore] → 回包＋重推 init（===种子）＋单子两行（退回自留版）
  if (!ok5 || typeof seq1 !== 'number') {
    step(6, false, '真点「退回这一版」→ 盘换回来＋单子两行', '前置步未过');
    return;
  }
  await evalExpr(`window.__r333.mark=window.__r333.seen.length`);
  await evalExpr(`document.querySelector("[data-snap-restore='${String(seq1)}']").click()`);
  await new Promise((r) => setTimeout(r, 2500));
  const v6 = await evalExpr('(function(){ var r=window.__r333; var s=r.seen; var out={initSeed:null,restore:null};'
    + ' for(var i=r.mark;i<s.length;i++){ var p=s[i];'
    + '  if(p&&p.vvh==="doc"&&p.op==="init"&&p.docName===' + JSON.stringify(docName) + '&&p.content===' + JSON.stringify(seed) + ') out.initSeed={content:p.content};'
    + '  if(p&&p.vvh==="res"&&p.data&&typeof p.data.restoredFrom==="number") out.restore=p.data; }'
    + ' return out; })()');
  const v6dom = await evalExpr('(function(){ return {rows:document.querySelectorAll("[data-snap-row]").length,'
    + ' restores:document.querySelectorAll("[data-snap-restore]").length}; })()');
  await evalExpr(`window.__r333fire({vvh:"req",id:"r333-list-2",method:"listSnapshots",args:{path:${JSON.stringify(docName)}}})`);
  await new Promise((r) => setTimeout(r, 1200));
  const v6rpc = await evalExpr('(function(){ var s=window.__r333.seen; for(var i=s.length-1;i>=0;i--){ var p=s[i];'
    + ' if(p&&p.vvh==="res"&&p.id==="r333-list-2") return p.data; } return null; })()');
  const ok6 = !!(v6 && v6.initSeed && v6.restore
    && v6.restore.restoredFrom === seq1 && v6.restore.created === false && typeof v6.restore.snapshot === 'number'
    && v6dom && v6dom.rows === 2 && v6dom.restores === 2
    && v6rpc && v6rpc.total === 2 && v6rpc.versions.length === 2
    && v6rpc.versions[0].seq === v6.restore.snapshot && v6rpc.versions[0].newBytes === seedBytes
    && v6rpc.versions[1].seq === seq1);
  step(6, ok6, '真点「退回这一版」→ 盘换回来＋单子两行',
    ok6 ? `restoredFrom=${v6.restore.restoredFrom}・自留版 seq=${v6.restore.snapshot}・init===种子（${v6.initSeed.content.length} 字符）・rows=2（退错了还能再退）`
      : `v6=${JSON.stringify(v6 && { initSeed: !!v6.initSeed, restoredFrom: v6.restore && v6.restore.restoredFrom, snapshot: v6.restore && v6.restore.snapshot })} dom=${JSON.stringify(v6dom)} rpc=${JSON.stringify(v6rpc && { total: v6rpc.total, n: v6rpc.versions && v6rpc.versions.length })}`);

  try { await evalExpr('window.__r333un&&window.__r333un()'); } catch { /* 收尾不揪 */ }
  try { ws.close(); } catch { /* 收尾不揪 */ }
}

// R401／I7：收口清本轮证人档（旧设计只"起手清上一轮"——跑完留档会在用户树里现形）
main().then(() => {
  try { fs.unlinkSync(path.join(DEV_ROOT, docName)); } catch { /* 清不掉＝下一轮起手兜底 */ }
  console.log(`${pass} PASS / ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  console.error('闸本身出问题（⛔ 判成败）：', e && (e.stack || e.message || e));
  process.exit(1);
});
