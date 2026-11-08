#!/usr/bin/env node
/* R338／#173：真命名管打一枪跨块中文长正文（分帧那一拍）——真机五格。
 * 本闸自含起法（同 r337 的接法，都在真机上跑，不先起 pnpm app）：
 *   node tests/r338-real-pipe-frame-gate.cjs [--port=9333] [--timeoutMs=480000]
 * 前提：src-tauri/target/debug/verilog-visualizer.exe 已按当前源码建好・盘上无 verilog-visualizer.exe
 *   在跑（闸起手验）・\\.\pipe\ 里零 vv-mcp-*（起手验——有活服务时桌面桥会让位，测的就不是它了）・
 *   1420 没起 vite 时闸自己起（跑完自己收）。
 * 五格（全走真线：真 exe・真 WebView2・CDP 直连・真命名管・真 CJK 多字节跨块）：
 *   [1] agentRun 起桥：页内真发 agentRun → \\.\pipe\ 冒出 vv-mcp-<sha1[:12]>・
 *       管名＝pipeNameFor(status.projectRoot)（对 root 现读，与 mcpBridge.ts/mcp-server.cjs 同算法）
 *   [2] 活体读数：客户端连上真管前后 status.bridgeListening false→true（页那句「桥在服务」有真值）
 *   [3] 慢写跨块中文一枪（本跑主证）：一颗连接上把 {"id":"长中文…🔧…","tool":"sys.listTools"} 一行
 *       按 7 字节/块・12ms 间隔慢写（CJK 三字节/emoji 四字节必然跨块界）→ 恰一条回包・id 逐字回・
 *       ok:true・末块之前零完整行（攒行实锤，⛔ 块即行）
 *   [4] 坏行折回・连接活到下一枪：同连接先打半截 JSON → ok:false code BAD_REQUEST；再打好枪 → ok:true
 *   [5] 一连接一枪＋落账：断开后第二颗客户端立刻再打一枪 ok（双缓冲交接无空窗）＋
 *       证人根 .vv/audit/trace-<日>.jsonl 里 sys.listTools×mcp 通道 ≥3 行（枪真落账）
 * 证人目录＝%TEMP%\deveco\r338-witness（仓外＝零仓污染），内含 r338.v。
 * 不进 run-all GATES（跑批无真窗可连）・也⛔ 进 vitest——牙＝真 app 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { execFileSync, spawn } = require('node:child_process');

const opt = { port: '9333', timeoutMs: '480000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

const REPO = path.resolve(__dirname, '..');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const TMPBASE = path.join(os.tmpdir(), 'deveco');
const WITNESS = path.join(TMPBASE, 'r338-witness'); // launchedWith 那颗＝管道名的 root
const HELPER = path.join(__dirname, 'r336-win32-helper.ps1');
const VITE_PORT = 1420;
const PIPE_ROOT = '\\\\.\\pipe\\';
const CHUNK_BYTES = 7;   // CJK 三字节/emoji 四字节必然跨块界
const CHUNK_DELAY_MS = 12;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

/** 与 mcpBridge.ts／mcp-server.cjs／mcpserver.rs 逐字同算法（台架锁钉死的那颗形状，这里只为对名）。
 *  本机信任域①：桌面 exe 上桌的管名＝基名＋nonce——本闸与 exe 两边按同一颗 VV_MCP_NONCE 现算
 * （nonce 段外部推不出；⛔ 省掉它＝连不上新桥还以为是旧病回潮）。 */
const VV_MCP_NONCE = `n${process.pid}`;
function pipeNameFor(rootFsPath) {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const h = crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12);
  return `\\\\.\\pipe\\vv-mcp-${h}-${VV_MCP_NONCE}`;
}

/** 列命名管目录，滤出 vv-mcp-*。 */
function vvPipes() {
  try {
    return fs.readdirSync(PIPE_ROOT).filter((n) => n.startsWith('vv-mcp-'));
  } catch {
    return [];
  }
}

function ps(args) {
  const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', HELPER, ...args],
    { encoding: 'utf8', timeout: 240000 });
  const line = out.trim().split(/\r?\n/).filter((l) => l.startsWith('{')).pop();
  if (!line) throw new Error('帮手没回 JSON：' + out.slice(0, 300));
  return JSON.parse(line);
}

/** CDP 那半（同 r337 的接法）：连一张页，给 evalExpr。 */
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0;
      const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      const send = (method, params) => new Promise((res) => {
        const id = ++seq;
        pending.set(id, res);
        ws.send(JSON.stringify({ id, method, params }));
      });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) {
          throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails));
        }
        return r.result && r.result.result && r.result.result.value;
      };
      resolve({ ws, send, evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上（那颗 target 已死？）'));
  });
}

/** 等本格那张 app.html 页出现并连上（连不上＝target 死了就重找）。 */
async function waitPage(deadline) {
  const base = `http://127.0.0.1:${opt.port}`;
  for (;;) {
    let target = null;
    while (Date.now() < deadline && !target) {
      try {
        const res = await fetch(`${base}/json`);
        const list = await res.json();
        target = (Array.isArray(list) ? list : []).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')) || null;
      } catch { /* 还没起，接着等 */ }
      if (!target) await sleep(1000);
    }
    if (!target) return null;
    try { return await connect(target); } catch { /* 那颗 target 死了：重找 */ await sleep(500); }
  }
}

/** 页内打一发 RPC（听 vvh-message 等回包）——r337 probeExpr 的单发变体。 */
function rpcExpr(id, method, args) {
  return '(async () => {\n'
    + '  const wait = (ms) => new Promise((r) => setTimeout(r, ms));\n'
    + '  let t = null;\n'
    + '  for (let i = 0; i < 150 && !(t && t.core && t.event); i++) { t = window.__TAURI__; if (!t || !t.core || !t.event) await wait(100); }\n'
    + '  if (!t || !t.core || !t.event) return { fatal: "NO_GLOBAL_TAURI" };\n'
    + '  const seen = [];\n'
    + '  const un = await t.event.listen("vvh-message", (e) => seen.push(e.payload));\n'
    + '  t.core.invoke("vvh_request", { msg: JSON.stringify({ vvh: "req", id: ' + JSON.stringify(id) + ', method: ' + JSON.stringify(method) + ', args: ' + JSON.stringify(args) + ' }) });\n'
    + '  let reply = null;\n'
    + '  for (let i = 0; i < 80 && !reply; i++) { await wait(100); reply = seen.find((p) => p && p.id === ' + JSON.stringify(id) + ') || null; }\n'
    + '  un();\n'
    + '  return { reply };\n'
    + '})()';
}

async function rpc(conn, id, method, args, deadline) {
  for (;;) {
    const r = await conn.evalExpr(rpcExpr(id, method, args));
    if (r && r.fatal) throw new Error(r.fatal);
    if (r && r.reply) return r.reply;
    if (Date.now() > deadline) return null;
    await sleep(800);
  }
}

/** 连真命名管，回 socket（buf 交给 waitLine 逐字节攒行——客户端这半同款分帧）。 */
function pipeClient(pipeName, timeoutMs) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ path: pipeName });
    const timer = setTimeout(() => { try { s.destroy(); } catch { /* 已经走了就算 */ } reject(new Error('连真管超时')); }, timeoutMs || 15000);
    const onErr = (e) => { clearTimeout(timer); reject(new Error('连不上真管 ' + pipeName + '：' + (e && e.message || e))); };
    s.on('error', onErr);
    s.on('connect', () => { clearTimeout(timer); s.off('error', onErr); s.on('error', () => { /* 收尾不揪 */ }); resolve(s); });
  });
}

/** 一颗连接的攒行状态：data 事件喂字节，waitLine 等第一条完整行（\n 结尾）。 */
function lineReader(sock) {
  const st = { buf: Buffer.alloc(0), lines: [], premature: 0, waiters: [] };
  sock.on('data', (c) => {
    st.buf = Buffer.concat([st.buf, c]);
    for (;;) {
      const nl = st.buf.indexOf(0x0a);
      if (nl < 0) break;
      const line = st.buf.subarray(0, nl);
      st.buf = st.buf.subarray(nl + 1);
      st.lines.push(line);
      st.premature += 1;
      const w = st.waiters.shift();
      if (w) w();
    }
  });
  return {
    /** 写完之后等下一条完整行；duringWrite=true 时先到的行记成「枪还没打完就回了」（⛔ 块即行的实锤反证）。 */
    waitLine: async (duringWrite) => {
      for (;;) {
        if (st.lines.length > 0) {
          const l = st.lines.shift();
          if (duringWrite) st.premature -= 1; // 写块期间那行被取走＝回包早于末块，主证格自己会揪
          return l;
        }
        await new Promise((r) => st.waiters.push(r));
      }
    },
    prematureCount: () => st.premature,
    buffered: () => st.buf.length,
  };
}

/** 慢写一行：按 CHUNK_BYTES 切块、每块间隔 CHUNK_DELAY_MS——保证 UTF-8 多字节序列跨块界。 */
async function writeChunked(sock, line) {
  const bytes = Buffer.from(line, 'utf8');
  const chunks = Math.ceil(bytes.length / CHUNK_BYTES);
  const t0 = Date.now();
  for (let i = 0; i < chunks; i++) {
    const piece = bytes.subarray(i * CHUNK_BYTES, Math.min(bytes.length, (i + 1) * CHUNK_BYTES));
    const dr = new Promise((res, rej) => sock.write(piece, (e) => (e ? rej(e) : res())));
    await Promise.race([dr, sleep(CHUNK_DELAY_MS)]);
    if (i < chunks - 1) await sleep(CHUNK_DELAY_MS);
  }
  return { bytes: bytes.length, chunks, ms: Date.now() - t0 };
}

async function main() {
  const deadline = Date.now() + Number(opt.timeoutMs);

  // ── 种子：证人目录每跑重建（仓外）
  fs.rmSync(WITNESS, { recursive: true, force: true });
  fs.mkdirSync(WITNESS, { recursive: true });
  fs.writeFileSync(path.join(WITNESS, 'r338.v'), 'module r338a(a, y);\n  input a;\n  output y;\n  assign y = a & ~a;\nendmodule\n', 'utf8');

  let vitePid = 0;
  let conn = null;
  const spawnedPids = [];
  function spawnExe(cwd) {
    const err = fs.openSync(path.join(TMPBASE, 'r338-exe.log'), 'a');
    const child = spawn(EXE, [], {
      cwd,
      env: { ...process.env, VV_MCP_NONCE, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${opt.port}` },
      stdio: ['ignore', 'ignore', err],
    });
    spawnedPids.push(child.pid);
    return child.pid;
  }
  function killTree(pid) {
    try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* 已经走了就算 */ }
  }

  const clients = [];
  try {
    // ── 起手（不计步）：exe 在场・盘上零桌面进程・零 vv-mcp 管・vite（1420）没起就自己起
    if (!fs.existsSync(EXE)) {
      console.log(`[起手] FAIL debug exe 不在场：${EXE}——先 cargo build 或 pnpm app 一次`);
      fail += 1;
      return;
    }
    const census0 = ps(['-Action', 'windows']);
    if (census0.list.length !== 0) {
      console.log(`[起手] FAIL 盘上有 ${census0.list.length} 颗 verilog-visualizer.exe 在跑（pid=${census0.list.map((p) => p.pid).join(',')}）——先收干净再跑`);
      fail += 1;
      return;
    }
    const stale = vvPipes();
    if (stale.length !== 0) {
      console.log(`[起手] FAIL \\.\pipe\ 里已有活服务：${stale.join(', ')}——桌面桥会让位，先收干净再跑`);
      fail += 1;
      return;
    }
    let viteUp = false;
    try { const r = await fetch(`http://127.0.0.1:${VITE_PORT}/`, { signal: AbortSignal.timeout(2000) }); viteUp = r.ok || r.status > 0; } catch { viteUp = false; }
    if (!viteUp) {
      const log = fs.openSync(path.join(TMPBASE, 'r338-vite.log'), 'a');
      const v = spawn('cmd.exe', ['/c', 'pnpm', 'dev'], { cwd: REPO, stdio: ['ignore', log, log] });
      vitePid = v.pid;
      while (Date.now() < deadline) {
        try { await fetch(`http://127.0.0.1:${VITE_PORT}/`, { signal: AbortSignal.timeout(1500) }); viteUp = true; break; } catch { /* 接着等 */ }
        await sleep(800);
      }
    }
    if (!viteUp) {
      console.log(`[起手] FAIL vite（1420）没在帽内亮——看 ${path.join(TMPBASE, 'r338-vite.log')}`);
      fail += 1;
      return;
    }
    console.log(`[起手] exe=${path.relative(REPO, EXE)} 在场・盘上零桌面进程・零 vv-mcp 管・vite（1420）${vitePid > 0 ? '本闸自己起（pid=' + vitePid + '）' : '已在跑'}`);

    // ── [1] agentRun 起桥：真 exe 以 cwd=证人目录起 → 页内真发 agentRun → \\.\pipe\ 冒出真名管
    spawnExe(WITNESS);
    conn = await waitPage(deadline);
    const boot = conn ? await rpc(conn, 'r338-1-boot', 'agentRun', { sessionId: 'r338', prompt: 'r338：只起桥，不干活' }, deadline) : null;
    let found = '';
    if (boot) {
      const until = Date.now() + 20000;
      while (Date.now() < until && !found) {
        const l = vvPipes();
        if (l.length > 0) found = l[0];
        if (!found) await sleep(600);
      }
    }
    const stRoot = boot && boot.ok && boot.data ? await rpc(conn, 'r338-1-root', 'status', {}, deadline) : null;
    const rootStr = stRoot && stRoot.data ? String(stRoot.data.projectRoot) : '';
    const expectFromRoot = rootStr ? pipeNameFor(rootStr) : '';
    const foundFull = found ? PIPE_ROOT + found : '';
    const candPlain = pipeNameFor(WITNESS);
    const candCanon = pipeNameFor('\\\\?\\' + WITNESS);
    const ok1 = !!(boot && boot.ok === true && found
      && expectFromRoot && foundFull === expectFromRoot
      && (foundFull === candPlain || foundFull === candCanon));
    step(1, ok1, 'agentRun 起桥：页内真发 agentRun → 真命名管冒出来，管名＝pipeNameFor(root)＋VV_MCP_NONCE（基名与两壳同算法，nonce 段外部推不出）',
      ok1 ? `管=${found}・root=${rootStr}・对上${foundFull === candCanon ? 'canonicalize(\\\\?\\) 那颗候选' : 'plain 那颗候选'}`
        : `boot=${JSON.stringify(boot)}・found=${found || '(没冒出来)'}・root=${rootStr}・expect=${expectFromRoot}・candPlain=${candPlain}・candCanon=${candCanon}`);

    // ── [2] 活体读数：客户端连上真管前后 status.bridgeListening false→true
    let stBefore = null;
    let stAfter = null;
    let sock = null;
    let reader = null;
    if (ok1) {
      stBefore = await rpc(conn, 'r338-2-before', 'status', {}, deadline);
      try { sock = await pipeClient(PIPE_ROOT + found); clients.push(sock); reader = lineReader(sock); } catch { sock = null; }
      if (sock) stAfter = await rpc(conn, 'r338-2-after', 'status', {}, deadline);
    }
    const ok2 = !!(sock && stBefore && stAfter
      && stBefore.ok === true && stBefore.data && stBefore.data.bridgeListening === false
      && stAfter.ok === true && stAfter.data && stAfter.data.bridgeListening === true);
    step(2, ok2, '活体读数：客户端连上真管前后 status.bridgeListening false→true（页那句「桥在服务」有真值）',
      ok2 ? `连前=${stBefore.data.bridgeListening}・连后=${stAfter.data.bridgeListening}・真管握手成`
        : `sock=${!!sock}・连前=${stBefore && stBefore.data ? stBefore.data.bridgeListening : '(没读到)'}・连后=${stAfter && stAfter.data ? stAfter.data.bridgeListening : '(没读到)'}`);

    // ── [3] 慢写跨块中文一枪（本跑主证）：7B/块・12ms 间隔慢写 {"id":"长中文…🔧…","tool":"sys.listTools"}
    const longId = '真机分帧那一拍·R338：这串中文要跨着块界走完整条命名管——「块界切开多字节」这颗病在这一枪里现原形：'
      + '三字节的汉字与四字节的🔧扳手都得原样回来，差一个字节整枪就是假的；'.repeat(3)
      + '——末块没落，桥上不该有任何一句整话。🔧(c)R338';
    let r3 = null;
    let w3 = null;
    let premature = -1;
    let elapsed = -1;
    if (ok2) {
      const line3 = JSON.stringify({ id: longId, tool: 'sys.listTools', args: {} }) + '\n';
      const tWrite0 = Date.now();
      w3 = await writeChunked(sock, line3);
      const raw = await reader.waitLine(true);
      elapsed = Date.now() - tWrite0;
      premature = reader.prematureCount();
      try { r3 = JSON.parse(raw.toString('utf8')); } catch { r3 = null; }
    }
    const ok3 = !!(r3 && r3.id === longId && r3.ok === true
      && r3.result && Array.isArray(r3.result.tools)
      && premature === 0 && w3 && w3.chunks > 30
      && elapsed >= (w3.chunks - 1) * CHUNK_DELAY_MS * 0.9);
    step(3, ok3, `慢写跨块中文一枪：${CHUNK_BYTES}B/块×${CHUNK_DELAY_MS}ms 慢写 ${w3 ? w3.chunks : '?'} 块 → 一条回包・长中文 id 逐字回（含🔧四字节）・ok:true・末块前零完整行`,
      ok3 ? `行=${w3.bytes}B/${w3.chunks} 块・写+等回=${elapsed}ms・tools=${r3.result.tools.length} 颗・id 逐字比对通过（${Buffer.byteLength(longId, 'utf8')}B）`
        : `w3=${JSON.stringify(w3)}・premature=${premature}・elapsed=${elapsed}・r3=${r3 ? JSON.stringify({ ok: r3.ok, code: r3.code, idHead: typeof r3.id === 'string' ? r3.id.slice(0, 12) : r3.id }) : '(回包不是 JSON)'}`);

    // ── [4] 坏行折回・连接活到下一枪：同连接先打半截 JSON → BAD_REQUEST；再打好枪 → ok:true
    let r4a = null;
    let r4b = null;
    if (ok3) {
      sock.write('{"id":"r338-bad","tool":\n');
      const rawA = await reader.waitLine();
      try { r4a = JSON.parse(rawA.toString('utf8')); } catch { r4a = null; }
      sock.write(Buffer.from(JSON.stringify({ id: 'r338-4b', tool: 'sys.listTools', args: {} }) + '\n', 'utf8'));
      const rawB = await reader.waitLine();
      try { r4b = JSON.parse(rawB.toString('utf8')); } catch { r4b = null; }
    }
    const ok4 = !!(r4a && r4a.ok === false && r4a.code === 'BAD_REQUEST'
      && r4b && r4b.ok === true && r4b.id === 'r338-4b');
    step(4, ok4, '坏行折回・连接活到下一枪：半截 JSON → ok:false code BAD_REQUEST；同一颗连接再打好枪 → ok:true',
      ok4 ? `坏枪 code=${r4a.code}・好枪 id=${r4b.id} ok=true——同一颗连接没断`
        : `r4a=${r4a ? JSON.stringify({ ok: r4a.ok, code: r4a.code }) : '(没回)'}・r4b=${r4b ? JSON.stringify({ ok: r4b.ok, id: r4b.id }) : '(没回)'}`);

    // ── [5] 一连接一枪＋落账：断开→第二颗客户端立刻再打一枪 ok（双缓冲交接）＋审计账里真落了 mcp 那几枪
    let r5 = null;
    let auditRows = 0;
    let auditFile = '';
    if (ok4) {
      sock.destroy();
      await sleep(250);
      const sock2 = await pipeClient(PIPE_ROOT + found);
      clients.push(sock2);
      const reader2 = lineReader(sock2);
      sock2.write(Buffer.from(JSON.stringify({ id: 'r338-5', tool: 'sys.listTools', args: {} }) + '\n', 'utf8'));
      const raw5 = await reader2.waitLine();
      try { r5 = JSON.parse(raw5.toString('utf8')); } catch { r5 = null; }
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      auditFile = path.join(WITNESS, '.vv', 'audit', `trace-${day}.jsonl`);
      if (fs.existsSync(auditFile)) {
        for (const l of fs.readFileSync(auditFile, 'utf8').split(/\r?\n/)) {
          if (!l.trim()) continue;
          try {
            const row = JSON.parse(l);
            if (row && row.tool === 'sys.listTools' && row.channel === 'mcp') auditRows += 1;
          } catch { /* 半行不揪 */ }
        }
      }
      sock2.destroy();
    }
    const ok5 = !!(r5 && r5.ok === true && r5.id === 'r338-5' && auditRows >= 3);
    step(5, ok5, '一连接一枪＋落账：断开后第二颗客户端立刻再打一枪 ok（双缓冲交接无空窗）＋证人根 .vv/audit 里 sys.listTools×mcp ≥3 行',
      ok5 ? `重连一枪 id=${r5.id} ok=true・审计账 ${auditRows} 行（trace-<今日>.jsonl）`
        : `r5=${r5 ? JSON.stringify({ ok: r5.ok, id: r5.id }) : '(没回)'}・auditRows=${auditRows}（${auditFile || '?'}）`);
  } finally {
    // ── 收尾：收管子＋杀子树＋收 vite（自己起的才收）＋合 CDP
    for (const c of clients) { try { c.destroy(); } catch { /* 收尾不揪 */ } }
    for (const pid of spawnedPids.slice().reverse()) killTree(pid);
    if (vitePid > 0) killTree(vitePid);
    try { if (conn) conn.ws.close(); } catch { /* 收尾不揪 */ }
  }
}

main().then(() => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}).catch((e) => {
  console.log(`${pass} PASS / ${fail} FAIL`);
  console.error('闸本身出问题（⛔ 判成败）：', e && (e.stack || e.message || e));
  process.exit(1);
});
