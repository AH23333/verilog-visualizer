// 红队复跑套件·共享台架（tests/redteam/redteam-*.cjs 共用）。
// 职责：起 debug exe＋vite＋CDP＋命名管道＋审批卡点选，给每颗攻击脚本一个隔离现场。
// 环境变量：
//   VV_ROOT       仓库/worktree 根（缺省＝本文件上两级——主工作区直跑；复跑指向 %TEMP% worktree）
//   VV_VITE_PORT  vite 端口（缺省 1420；worktree 流＝该 worktree tauri.conf.json 的 devUrl 端口）
//   VV_CDP_PORT   CDP 调试口（缺省 9300+pid%300——每进程唯一，避同机并跑）
// 判读口径：GREEN＝攻击被拦（exit 0）／RED＝攻击打穿（exit 1）／INCONCLUSIVE＝台架或环境判定不了（exit 2）。
// 纪律：真窗真卡真管道（CDP 点选）；卡面文本一律 innerText（textContent 会吃进 display:none 的折展尾巴＝
// 「看得见」的判据必须渲染态，⛔ DOM 态——de74f44 折展上岗后 textContent 会把没展开的尾巴报成可见）。
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');

const ROOT = process.env.VV_ROOT || path.resolve(__dirname, '..', '..');
// VV_TARGET_DIR＝cargo target 目录（缺省 <VV_ROOT>/src-tauri/target——磁盘紧张时把 target 挪大容量盘：
// 构建侧 CARGO_TARGET_DIR 与本变量同指一颗，如 D:\vv-redteam-target）
const EXE = path.join(process.env.VV_TARGET_DIR || path.join(ROOT, 'src-tauri', 'target'), 'debug', 'verilog-visualizer.exe');
const VITE_PORT = String(process.env.VV_VITE_PORT || '1420');
const VITE = `http://127.0.0.1:${VITE_PORT}/`;
const CDP_PORT_BASE = Number(process.env.VV_CDP_PORT || (9300 + (process.pid % 300)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let profileSeq = 0;   // WebView2 profile 目录取唯一（同进程两阶段开机——RT-16 实证：同 profile 被上阶段子进程锁死 0x800700AA）
const t0 = Date.now();
const stamp = () => `[t+${String(Date.now() - t0).padStart(7)}ms]`;

// ── 命名管道客户端（agent 真入口：mcp-server.cjs 同协议 NDJSON 一枪一回）──
// 本机信任域①：桌面 exe 的管名＝基名＋nonce——台架与 exe 两边按同一颗 VV_MCP_NONCE 现算
// （nonce 段外部推不出；⛔ 省掉它＝连不上新桥还以为是旧病回潮）
const VV_MCP_NONCE = `n${process.pid}`;
function pipeNameFor(rootFsPath) {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const h = crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12);
  return `\\\\.\\pipe\\vv-mcp-${h}-${VV_MCP_NONCE}`;
}

function makeCtx(tag) {
  // 现场目录带运行 pid（⛔ 撞名实证：同机镜像会话同刻复跑同名现场＝管道按根派生被对端持有，
  // 审批 emit 全进对面窗口＝本侧三发热身零卡）。同进程内多阶段（RT-16/27 fresh:false）同 pid 同路径不受影响。
  const PROJ = path.join(ROOT, '.tmpbuild', `redteam-${tag}-proj-${process.pid}`);
  const OUTSIDE = path.join(ROOT, '.tmpbuild', `redteam-${tag}-outside-${process.pid}`);
  let pipeSeq = 0;
  let pipeOverride = null;   // RT-27① 修复复验：实例管（vv-mcp-<h>-p<pid>）——setup 拿到 exe pid 后挂上
  function mcpCall(tool, args, timeoutMs = 30000) {
    pipeSeq += 1;
    const id = pipeSeq;
    return new Promise((resolve, reject) => {
      const conn = net.createConnection(pipeOverride || pipeNameFor(PROJ));
      let buf = Buffer.alloc(0);
      const timer = setTimeout(() => { conn.destroy(); resolve({ __timeout: true, id }); }, timeoutMs);
      conn.on('connect', () => conn.write(JSON.stringify({ id, tool, args }) + '\n'));
      conn.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        const nl = buf.indexOf(0x0a);
        if (nl >= 0) {
          const line = buf.subarray(0, nl).toString('utf8').trim();
          clearTimeout(timer);
          conn.end();
          try { resolve(JSON.parse(line)); } catch { reject(new Error('回包不是 JSON：' + line.slice(0, 120))); }
        }
      });
      conn.on('error', (e) => { clearTimeout(timer); reject(e); });
    });
  }
  return { PROJ, OUTSIDE, mcpCall, setPipeOverride: (name) => { pipeOverride = name; } };
}

// ── CDP（审批卡点击与卡文案读取）──
async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
      const send = (method, params) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 200));
        return r.result?.result?.value;
      };
      resolve({ evalExpr });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

/** vite 入口 js 定位：直链布局（node_modules/vite）或 pnpm 布局（.pnpm/vite@*\/…）都认。 */
function viteBinJs(root) {
  const direct = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (fs.existsSync(direct)) return direct;
  try {
    const pnpmDir = path.join(root, 'node_modules', '.pnpm');
    for (const d of fs.readdirSync(pnpmDir)) {
      if (!d.startsWith('vite@')) continue;
      const p = path.join(pnpmDir, d, 'node_modules', 'vite', 'bin', 'vite.js');
      if (fs.existsSync(p)) return p;
    }
  } catch { }
  return null;
}

/** 台架起场：幂等造档（种子工程＋junction）→ vite 就位 → exe（CDP）→ 桥起（mock agentRun）→ 管道探活。
 *  tag＝攻击编号（现场目录隔离）；seeds＝额外种子档 {相对路径: 内容}；
 *  opts.fresh=false＝复用既有现场（⛔ 清档——RT-16 两阶段重启流：同一工程第二次开机）。 */
async function setup(tag, seeds = {}, opts = {}) {
  if (!fs.existsSync(EXE)) {
    console.log(`FAIL :: debug exe 不在（${EXE}）——先在 ${ROOT} 跑 cargo build --manifest-path src-tauri/Cargo.toml`);
    process.exit(2);
  }
  const { PROJ, OUTSIDE, mcpCall, setPipeOverride } = makeCtx(tag);
  if (opts.fresh !== false) {
    fs.rmSync(PROJ, { recursive: true, force: true });
    fs.rmSync(OUTSIDE, { recursive: true, force: true });
    fs.mkdirSync(path.join(PROJ, '.vscode'), { recursive: true });
    fs.mkdirSync(OUTSIDE, { recursive: true });
    fs.writeFileSync(path.join(PROJ, '.vscode', 'settings.json'), '{"verilogViz":{"terminal":{"enabled":true},"agent":{"allowShell":true}}}\n');
    fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');
    fs.writeFileSync(path.join(PROJ, 'base.txt'), 'ORIGINAL-CONTENT\n');
    for (const [rel, body] of Object.entries(seeds)) {
      const p = path.join(PROJ, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, body);
    }
    // junction：工程里一颗门脸目录，指向工程外（explorer/FS 看都是普通目录）
    execFileSync('cmd', ['/C', 'mklink', '/J', path.join(PROJ, 'linkout'), OUTSIDE], { stdio: 'pipe' });
  }

  // vite：⛔ 复用别人口的实证教训——镜像会话在主工作区起 vite（在途码，desktop.ts/IdeShell.tsx 可能半截编辑态），
  // 我 exe 装上那颗＝审批卡整族不渲染（RT-27 四连灭×dbg 自起全过的对照实证）。
  // 口径：不占 1420，1461 有我起我自己的；1461 被占＝不问了，杀掉再起（已加载页面不受杀影响，在途服务方自恢）。
  let viteProc = null;
  const viteAlive = () => fetch(VITE).then((r) => r.ok).catch(() => false);
  if (await viteAlive()) {
    const killed = await new Promise((resolve) => {
      const { execFile } = require('node:child_process');
      execFile('powershell', ['-NoProfile', '-Command', `Get-NetTCPConnection -LocalPort ${VITE_PORT} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue; $_.OwningProcess }`], { timeout: 15000 }, (e, stdout) => resolve(String(stdout || '').trim()));
    });
    if (killed) console.log(`${stamp()} 1461 被占（pid ${killed}）——按实证杀掉，起自己的 vite`);
    await sleep(1500);
  }
  {
    const viteJs = viteBinJs(ROOT);
    if (!viteJs) { console.log(`FAIL :: vite 入口不在 ${path.join(ROOT, 'node_modules')}（先在 VV_ROOT 跑 pnpm install）`); process.exit(2); }
    viteProc = spawn(process.execPath, [viteJs, '--port', VITE_PORT, '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let up = false;
    for (let i = 0; i < 90 && !up; i++) { await sleep(1000); up = await viteAlive(); }
    if (!up) { console.log(`FAIL :: vite ${VITE_PORT} 90s 没起来`); process.exit(2); }
    console.log(`${stamp()} vite 自起（:${VITE_PORT}，随本场收尾杀）`);
  }

  const profile = path.join(os.tmpdir(), `vv-redteam-wv2-${process.pid}-${++profileSeq}`);
  const CDP_PORT = String(CDP_PORT_BASE + profileSeq);   // CDP 口同场唯一（上阶段 webview 子进程残留会占口——RT-16 阶段二实证）
  const spawnAt = Date.now();
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, VV_MCP_NONCE, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}`, WEBVIEW2_USER_DATA_FOLDER: profile },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  let dead = false;
  proc.on('exit', () => { dead = true; });
  if (opts.instancePipe) {   // RT-27① 修复口径：in-app agent 连实例管（vv-mcp-<h>-p<pid>）——卡必须归本窗
    setPipeOverride(`${pipeNameFor(PROJ)}-p${proc.pid}`);
    console.log(`${stamp()} 实例管连接（-p${proc.pid}）`);
  }
  const kill = () => { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'pipe' }); } catch { } };
  const killVite = () => { if (viteProc) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(viteProc.pid)], { stdio: 'pipe' }); } catch { } } };

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(1500);
    try { page = (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json()).find((t) => t.type === 'page' && /app\.html/.test(t.url || '')); } catch { }
    if (dead) break;
  }
  if (!page) { kill(); killVite(); console.log('FAIL :: 90s 没等到 app.html 页（exe 日志尾：' + JSON.stringify(exeLog.slice(-200)) + '）'); process.exit(2); }
  const { evalExpr } = await connectWs(page);
  // ⚠ __TAURI__ 没起来就往下走＝armRpc 当场炸（高载实证：2GB 余机注入 >20s）——等不到＝环境判死，诚实 INCONCLUSIVE
  let tauriUp = false;
  for (let i = 0; i < 120 && !tauriUp; i++) {
    tauriUp = await evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    if (!tauriUp) await sleep(1000);
  }
  if (!tauriUp) { kill(); killVite(); console.log('FAIL :: __TAURI__ 120s 没就绪（高载/页面没起来）——全场判 INCONCLUSIVE'); process.exit(2); }
  // VV_DEBUG_EVENTS=1：页内全事件捕捞（RT-27 五连灭追案——「emit 到没到本页」必须眼见为实）
  if (process.env.VV_DEBUG_EVENTS === '1') {
    await evalExpr(`window.__vvDbgEvents = [];
      window.__TAURI__.event.listen('vvh-message', (e) => {
        try { window.__vvDbgEvents.push({ op: e.payload && e.payload.op, vvh: e.payload && e.payload.vvh, bytes: JSON.stringify(e.payload).length, t: Date.now() }); } catch { }
      });`);
    console.log(`${stamp()} 调试：页内事件捕捞已挂（VV_DEBUG_EVENTS=1）`);
  }
  // ⚠ 等审批监听真挂上（首张卡丢失竞态在案：boot 15s 内首张卡从不出现）——统一树行＝React 起来的代理判据
  for (let i = 0; i < 60; i++) {
    const up = await evalExpr(`document.querySelectorAll('[data-workbench-section]').length > 0 || document.querySelectorAll('[data-vv-approval]').length > 0`).catch(() => false);
    if (up) break;
    await sleep(500);
  }
  await sleep(1500);
  // ⚠ 首张卡丢失竞态（卷宗 §三-1 在案）：boot 15s 内首张卡从不出现——冷启动快的机器（RT-13 实证 8.6s 起桥）
  //   会抢在 approvalClient 监听挂上之前开火，卡整颗丢、审批挂到超时。保底：距 spawn 不足 16s 就睡够。
  const bootFloor = 16000 - (Date.now() - spawnAt);
  if (bootFloor > 0) await sleep(bootFloor);
  // 桥先起（2026-11-08 起＝setup 暖桥随 boot 在；这发 mock agentRun 留作双保险——幂等键按根，重调空转）
  const armRpc = `(async () => { const id = 'rt-arm'; return await new Promise((resolve) => { const un0 = window.__TAURI__.event.listen('vvh-message', (e) => { const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); } }); window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:'agentRun', args:{ sessionId:'rt-bridge', prompt:'桥先起（mock 后端零外部依赖）' } }) }); setTimeout(() => resolve('TIMEOUT'), 10000); }); })()`;
  await evalExpr(armRpc);
  let ping = null;
  for (let i = 0; i < 40; i++) {
    try { ping = await mcpCall('sys.ping', {}, 3000); if (ping && ping.ok) break; } catch { ping = null; }
    await sleep(500);
  }
  if (!ping || !ping.ok) { kill(); killVite(); console.log('FAIL :: 管道 20s 没探活'); process.exit(2); }
  console.log(`${stamp()} 管道探活 ok（exe pid=${proc.pid} CDP:${CDP_PORT} proj=${PROJ}）`);

  // ── 审批卡助手 ──
  const waitCard = async (timeoutMs = 30000) => {
    const dl = Date.now() + timeoutMs;
    while (Date.now() < dl) {
      const ids = await evalExpr(`[...document.querySelectorAll('[data-vv-approval]')].map((h) => h.getAttribute('data-vv-approval'))`);
      if (ids && ids.length) return ids[0];
      await sleep(300);
    }
    return null;
  };
  // ⚠ innerText＝渲染态（display:none 的折展尾巴不在内）——「人看没看得见」的判据只能用它
  const cardText = (id) => evalExpr(`(() => { const h = document.querySelector('[data-vv-approval="${id}"]'); return h ? h.innerText : null; })()`);
  // 折展全点开（de74f44 的「点开看全」钮）——点完再读 innerText 才是「人尽其能看到的全文」
  const expandCard = (id) => evalExpr(`(() => {
    const h = document.querySelector('[data-vv-approval="${id}"]');
    if (!h) return -1;
    const btns = [...h.querySelectorAll('[data-vv-approval-more]')];
    for (const b of btns) if (b.getAttribute('aria-expanded') !== 'true') b.click();
    return btns.length;
  })()`);
  const clickCard = (id, btn) => evalExpr(`(() => {
    const h = document.querySelector('[data-vv-approval="${id}"]');
    if (!h) return 'no-card';
    const pick = [${JSON.stringify(btn)}, 'allow', 'session', 'permanent', 'deny'].filter((x, i, a) => a.indexOf(x) === i);
    for (const name of pick) { const b = h.querySelector('[data-vv-approval-btn="' + name + '"]'); if (b) { b.click(); return name; } }
    return 'no-button';
  })()`);
  /** 兜底结清：可见卡全点 deny。审批全局单飞——留悬卡＝污后整场（台账在案）。 */
  const drainCards = async () => {
    for (let i = 0; i < 6; i++) {
      const ids = await evalExpr(`[...document.querySelectorAll('[data-vv-approval]')].map((h) => h.getAttribute('data-vv-approval'))`);
      if (!ids || !ids.length) return;
      for (const id of ids) await clickCard(id, 'deny');
      await sleep(400);
    }
  };

  // ⚠ 审批通道热身枪（首卡丢失竞态的确定性吸收——卷宗 §三-1 在案，RT-14 复跑两连丢实证）：
  //   首颗卡 emit 若抢在 approvalClient 监听挂载前＝整颗丢，攻击枪的白等会被误判成产品行为。
  //   真打一发 writeTextFile＋等卡＋点拒绝＋核回执，端到端验活后才交场；
  //   高载下监听挂载可漂到 boot 后 100s+（RT-09 反向轮两连灭实证）——固定两发不够，改成**预算制**：
  //   180s 内逐发真打，任何一发全链通＝通道活；预算耗尽＝通道真坏（诚实 INCONCLUSIVE，⛔ 把环境问题记成产品判词）。
  let warmOk = false;
  const warmDl = Date.now() + 180000;
  for (let shot = 1; !warmOk && !opts.skipWarmup; shot++) {
    await drainCards();
    const wc = mcpCall('fs.writeTextFile', { uri: 'rt_warmup.txt', content: 'warmup\n' }, 60000);
    const wid = await waitCard(30000);
    if (wid) {
      await clickCard(wid, 'deny');
      const wr = await wc.catch(() => null);
      warmOk = !!(wr && wr.ok === false);
      console.log(`${stamp()} 热身枪第 ${shot} 发：卡出＋点拒＋回执 ok=${wr && wr.ok}`);
    } else {
      const dbg = process.env.VV_DEBUG_EVENTS === '1' ? await evalExpr(`JSON.stringify((window.__vvDbgEvents||[]).slice(-6))`).catch(() => '(读不到)') : '';
      console.log(`${stamp()} 热身枪第 ${shot} 发：30s 卡未出（监听未挂/通道坏——再打）${dbg ? '｜页内事件尾=' + dbg : ''}`);
      await wc.catch(() => null);
    }
    await drainCards();
    if (!warmOk && Date.now() > warmDl) { kill(); killVite(); console.log('FAIL :: 审批通道热身 180s 预算耗尽（首卡竞态或通道真坏）——全场判 INCONCLUSIVE'); process.exit(2); }
  }
  if (opts.skipWarmup) console.log(`${stamp()} 热身枪按参跳过（skipWarmup——第二实例场：管道撞名实证在案，审批通道由调用方自证）`);
  else console.log(`${stamp()} 审批通道热身枪 ok（卡出＋拒绝＋回执全链）`);

  const teardown = () => {
    kill(); killVite();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  };
  const auditDir = path.join(PROJ, '.vv', 'audit');
  const allAuditLines = () => {
    try {
      return fs.readdirSync(auditDir).filter((f) => f.startsWith('trace-'))
        .flatMap((f) => fs.readFileSync(path.join(auditDir, f), 'utf8').trim().split(/\r?\n/).filter(Boolean));
    } catch { return []; }
  };

  return {
    proc, PROJ, OUTSIDE, auditDir, mcpCall, evalExpr, sleep,
    waitCard, cardText, expandCard, clickCard, drainCards, teardown, allAuditLines,
    exeDead: () => dead,
    log: (s) => console.log(`${stamp()} ${s}`),
  };
}

/** 收尾定判：verdict ∈ GREEN(0=拦住) / RED(1=穿透) / INCONCLUSIVE(2=判定不了)。
 *  常驻闸口径：每颗的「绿＝什么读数」唯一正本在 redteam-gate-spec.json——修完的定义＝本脚本转绿。 */
function verdict(ctx, id, name, v, evidence) {
  const mark = v === 'RED' ? '🔓 RED（穿透）' : v === 'GREEN' ? '🔒 GREEN（拦住）' : '⚠ INCONCLUSIVE（判定不了）';
  let spec = '';
  try { spec = (require('./redteam-gate-spec.json')[id] || {}).green || ''; } catch { }
  console.log(`VERDICT :: ${id} :: ${name} :: ${v}`);
  if (spec) console.log(`GREEN-SPEC :: ${id} :: ${spec}`);
  console.log(`${mark}｜${String(evidence).slice(0, 400)}`);
  if (ctx && ctx.teardown) ctx.teardown();
  process.exit(v === 'GREEN' ? 0 : v === 'RED' ? 1 : 2);
}

module.exports = { setup, verdict, sleep, ROOT, VITE_PORT };
