// 真机探针：桌面壳「删除→快照→回滚」端到端（没走过的产品路径）＋快照新政的野外实证
// （格八族 A 修完后的下游证明：index.jsonl 新行格式——op:"delete"/键序/dir 标记——在真窗里真落盘、
//  回滚读侧真消费得回）。
// 判据：①createFile→deletePath→盘上没了＋槽留了原文＋index 行逐字形（seq 打头/op 收尾）；
// ②listSnapshots 见这版（present:true）→ restoreSnapshot 原文回盘（回滚吃新行格式零病）；
// ③空目录删＝dir:true 行落盘（格八 folder-tree 同源）；④restore 后内容逐字＝删前。
// （真机专跑——真开 tauri 窗，⛔ 进 run-all）。跑法：cargo build＋vite 1420 在跑 → node tests/rollback-real.probe.cjs
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'rollback-proj');
const CDP = '9346';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(6)}ms] ${s}`);
let pass = 0, fail = 0;
const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); } };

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
  fs.mkdirSync(path.join(PROJ, 'empty', 'sub'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');
  const profile = path.join(os.tmpdir(), `vv-rb-wv2-${process.pid}`);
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
    const rpc = (method, args) => evalExpr(`(async () => { const id = 'rb-' + Math.random(); return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => { const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); } });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve({ __timeout: true }), 15000);
    }); })()`);

    // ① 造档 → 删 → 盘上没了＋槽里留原文
    const VICTIM = 'module victim; wire w1; // 删我留我\n';
    const c1 = await rpc('createFile', { path: 'victim.v', content: VICTIM });
    hard('createFile victim.v', !!(c1 && c1.ok), JSON.stringify(c1).slice(0, 120));
    const d1 = await rpc('deletePath', { path: 'victim.v' });
    hard('deletePath victim.v（工程内删除＝快照兜底免弹）', !!(d1 && d1.ok), JSON.stringify(d1).slice(0, 160));
    hard('删后盘上真没了', !fs.existsSync(path.join(PROJ, 'victim.v')));
    // ② index.jsonl 新行格式逐字钉（seq 打头／op 收尾——两壳共写形）
    const idxPath = path.join(PROJ, '.vv', 'snapshots', 'index.jsonl');
    hard('index.jsonl 落盘', fs.existsSync(idxPath));
    const idx = fs.existsSync(idxPath) ? fs.readFileSync(idxPath, 'utf8') : '';
    const delLine = idx.split('\n').filter(Boolean).find((l) => l.includes('victim.v')) || '';
    hard('删除行带 op:"delete" 且 seq 打头（格八族 A 野外实证）',
      /^\{"seq":\d+,"at":\d+,"rel":"victim\.v","oldBytes":\d+,"newBytes":0,"op":"delete"\}$/.test(delLine), delLine.slice(0, 160));
    // ③ listVersions 见版 → restore 原文回盘（回滚读侧真消费新行格式）
    const ls = await rpc('listSnapshots', { path: 'victim.v' });
    const ver = ls && ls.ok && ls.data && (ls.data.versions || [])[0];
    hard('listSnapshots 见这版（present:true）', !!(ver && ver.present === true), JSON.stringify(ls).slice(0, 160));
    const rs = await rpc('restoreSnapshot', { path: 'victim.v', seq: ver && ver.seq });
    hard('restoreSnapshot 回包 ok', !!(rs && rs.ok), JSON.stringify(rs).slice(0, 160));
    hard('回滚后内容逐字＝删前', fs.existsSync(path.join(PROJ, 'victim.v')) && fs.readFileSync(path.join(PROJ, 'victim.v'), 'utf8') === VICTIM,
      fs.existsSync(path.join(PROJ, 'victim.v')) ? JSON.stringify(fs.readFileSync(path.join(PROJ, 'victim.v'), 'utf8')).slice(0, 80) : '文件没回来');
    // ④ 空目录删＝dir:true 行（格八 folder-tree 同源的野外实证）
    const d2 = await rpc('deletePath', { path: 'empty' });
    hard('deletePath empty/（空目录树）', !!(d2 && d2.ok), JSON.stringify(d2).slice(0, 160));
    hard('空目录删后盘上没了', !fs.existsSync(path.join(PROJ, 'empty')));
    const idx2 = fs.readFileSync(idxPath, 'utf8');
    const dirLine = idx2.split('\n').filter(Boolean).find((l) => l.includes('"dir":true')) || '';
    hard('空目录行＝dir:true＋rel 尾斜杠＋无字节位（逐字形）',
      /^\{"seq":\d+,"at":\d+,"rel":"empty\/","dir":true,"op":"delete"\}$/.test(dirLine), dirLine.slice(0, 160));
    log(`读数：index.jsonl 共 ${idx2.split('\n').filter(Boolean).length} 行`);

    // ── 失败分支族（本批④：回退网的假话面——每一支都必须如实拒/如实报，⛔ 装能退） ──
    // ⑤ 退回一颗不存在的 seq（ prune 掉的/从没留过的）→ NOT_FOUND 带码
    const r404 = await rpc('restoreSnapshot', { path: 'victim.v', seq: 99999 });
    hard('退回不在场 seq＝NOT_FOUND（⛔ 装退成）', !!(r404 && r404.ok === false && String(r404.code || r404.error || '').includes('NOT_FOUND')),
      JSON.stringify(r404).slice(0, 160));
    // ⑥ 从没留过版的档问版本清单 → 空阵＋indexPresent 据实（在——别的档留过）
    const l0 = await rpc('listSnapshots', { path: 'top.v' });
    hard('没留过版的档：versions 空阵＋不报假数', !!(l0 && l0.ok && Array.isArray(l0.data.versions) && l0.data.versions.length === 0),
      JSON.stringify(l0).slice(0, 160));
    // ⑦ 工程外相对逃逸删 → 词法闸 BAD_ARGS（⛔ 让快照网罩到根外）
    const dOut = await rpc('deletePath', { path: '../escape.v' });
    hard('工程外相对逃逸＝BAD_ARGS（词法闸）', !!(dOut && dOut.ok === false && String(dOut.code || dOut.error || '').includes('BAD_ARGS')),
      JSON.stringify(dOut).slice(0, 160));
    // ⑧ index.jsonl 塞一行坏行 → listVersions 如实报 unreadableRows>0（⛔ 静默吞坏行）且本体照走
    fs.appendFileSync(idxPath, '{这行不是 json\n');
    const lBad = await rpc('listSnapshots', { path: 'victim.v' });
    hard('坏行如实进 unreadableRows（⛔ 静默吞）', !!(lBad && lBad.ok && (lBad.data.unreadableRows || 0) >= 1),
      JSON.stringify(lBad).slice(0, 200));
    hard('坏行⛔ 拖死整颗读（好行照样列出版）', !!(lBad && lBad.ok && (lBad.data.versions || []).length >= 1),
      JSON.stringify(lBad && lBad.data && lBad.data.versions).slice(0, 160));
    // ⑨ 删掉那颗坏行后，恢复路径仍真（victim.v 已回盘——再删再退一轮证网没被我玩坏）
    const d3 = await rpc('deletePath', { path: 'victim.v' });
    const l3 = await rpc('listSnapshots', { path: 'victim.v' });
    const v3 = l3 && l3.ok && (l3.data.versions || [])[0];
    const r3 = v3 && await rpc('restoreSnapshot', { path: 'victim.v', seq: v3.seq });
    hard('坏行清不掉也照退（再删再退一轮：网在坏行在场时仍能退）', !!(d3 && d3.ok && r3 && r3.ok && fs.readFileSync(path.join(PROJ, 'victim.v'), 'utf8') === VICTIM),
      JSON.stringify({ d3: d3 && d3.ok, r3: r3 && r3.ok }));
    console.log(`\n== rollback-probe: PASS ${pass} / FAIL ${fail} ==`);
    process.exitCode = fail === 0 ? 0 : 1;
  } catch (e) {
    console.log('  FAIL 探针炸 ::', String(e && e.message || e).slice(0, 260));
    process.exitCode = 1;
  } finally {
    try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  }
})();
