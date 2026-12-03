#!/usr/bin/env node
/* Agent 地基线·批②第二块 真机闸：**真 Tauri 壳里 checkpoint 三档回滚端到端**
 *（真模型改文件 → git 影子 commit 记上 → 回滚把文件盖回去/摘掉 → 会话截枝 → 非 git 可读降级）。
 *
 * 真机起法（闸自给自足：vite dev（1420 在跑则复用）＋target/debug exe（自带 CDP 9334））：
 *   node tests/r426-real-checkpoint-gate.cjs [--timeoutMs=240000]
 * 前置读数（闸会现读，缺了直说不猜）：
 *   · node_modules/opencode-ai/bin/opencode.exe 在场；git 在 PATH；
 *   · target/debug/verilog-visualizer.exe 已构建（cargo build——闸也验时间戳⛔ 拿陈年老 exe 量新代码）；
 *   · 模型可达＝zen 免费档（sidecar 内嵌默认 opencode/deepseek-v4.1-flash-free）。
 *
 * 证人八格（scratch 工程由闸自建于 %TEMP%，全程不碰真仓）：
 *   [0] 前置：exe/bin/git/两 scratch 工程（P1＝git 仓＋target.v、P2＝非 git）
 *   [1] exe 起＋CDP 连上＋swap_project_root 到 P1 成功
 *   [2] 后端切 opencode＋round1「wire a→wire b」⇒ target.v 真变＋名册第 1 颗带 sha
 *   [3] round2「新建 extra.v」⇒ extra.v 在＋名册第 2 颗
 *   [4] 坞点 cp2「仅代码」⇒ extra.v 摘、target.v 仍 b、线程 2 条用户消息不动、名册多出 ordinal 0 保全
 *   [5] 再点保全那颗「仅代码」⇒ extra.v 回魂（**回滚本身可再回滚**）
 *   [6] 点 cp1「仅会话」⇒ 线程截到 0 条＋target.v 仍是 b（T0 罩住——⛔ opencode 连带还原成 a）
 *   [7] 换根 P2（非 git）发 round3 ⇒ 名册新行「无快照」chip＋仅代码停用；title 只说人话，
 *       原始 git 原因留在 data-vv-cp-why（⛔ 再把 stderr 倒给用户）＝可读降级
 * 反向自证：本闸的 [6] 即 T0 臂的反向闸（摘掉 T0 捕树＝target.v 被 opencode 还原成 a＝红）；
 *   [7] 即影子臂的反向闸（非 git＝sha:null，UI 层必须可读说出而不是装能退）。
 * 不进 run-all GATES（跑批无真窗可连；r423 同款先例）・也⛔ 进 vitest。
 * 副作用（记录在案）：opencode 存储里留会话；%TEMP% 下两个 scratch 工程由闸收尾删。
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const opt = { timeoutMs: '240000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}
const TIMEOUT = Number(opt.timeoutMs);
const REPO = path.resolve(__dirname, '..');
const OC_BIN = path.join(REPO, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const EXE = path.join(REPO, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const CDP = '9334';
const VITE = 'http://localhost:1420';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + String(detail).slice(0, 260) : ''}`);
  if (ok) pass += 1; else fail += 1;
}

const P1 = path.join(os.tmpdir(), `vv-r426-git-${process.pid}`);
const P2 = path.join(os.tmpdir(), `vv-r426-nogit-${process.pid}`);
// ⚠ scratch 与 WebView2 档案一律落 %TEMP%（⛔ 仓内 .tmpbuild——vite dev 的 watcher 罩全仓：
//   webview 写档案 Cookies 把 watcher 撞 EBUSY 整 vite 崩（code 1 实锤）、agent 落 target.v 触发
//   SPA 整页 reload＝「AI 坞 t+165s 蒸发」那格假红）。C: 空间另案（1.3GB 自由——我们的件 <300MB）。
const V1 = 'module top;\n  wire a;\nendmodule\n';
const EXTRA = 'module extra;\nendmodule\n';
const cpsFile = (root) => path.join(root, '.vv', 'agent-checkpoints.json');
function readCps(root) {
  try { return JSON.parse(fs.readFileSync(cpsFile(root), 'utf8')).checkpoints || []; } catch { return []; }
}
function git(args, cwd) { return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim(); }

/** CDP 那半（r423 同款接法）＋ 控制台/异常采集（白屏类故障的死亡笔记）。 */
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0;
      const pending = new Map();
      const consoleTail = [];
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.consoleAPICalled') {
          const line = (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          consoleTail.push(`[console.${m.params.type}] ${line}`.slice(0, 300));
        } else if (m.method === 'Runtime.exceptionThrown') {
          const d = m.params.exceptionDetails;
          consoleTail.push(`[pageerror] ${(d.exception && d.exception.description) || d.text}`.slice(0, 300));
        }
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
      send('Runtime.enable', {});
      resolve({ ws, send, evalExpr, consoleTail });
    };
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

async function waitFor(label, fn, timeout = TIMEOUT, stepMs = 1500) {
  const dl = Date.now() + timeout;
  let last;
  while (Date.now() < dl) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    await sleep(stepMs);
  }
  throw new Error(`${label} 超时（${timeout}ms）${last ? '：' + String(last).slice(0, 160) : ''}`);
}

(async () => {
  // ── [0] 前置 ─────────────────────────────────────────────────────────────
  let preWhy = '';
  try {
    if (!fs.existsSync(OC_BIN)) preWhy = 'opencode 二进制不在——pnpm i';
    else if (!fs.existsSync(EXE)) preWhy = 'exe 不在——先 cargo build';
    else git(['--version'], REPO);
    // exe 鲜度：闸量的是当前代码——exe 比本档/接线档旧＝拿陈年老 exe 量新代码（⛔ 假绿温床）
    const exeM = fs.statSync(EXE).mtimeMs;
    for (const f of ['src-tauri/src/agent_oc.rs', 'src-tauri/src/agent_checkpoint.rs']) {
      if (fs.statSync(path.join(REPO, f)).mtimeMs > exeM + 5000) preWhy = `${f} 比 exe 新——先 cargo build 再跑本闸`;
    }
  } catch (e) { preWhy = String(e).slice(0, 160); }
  // scratch 两工程
  fs.rmSync(P1, { recursive: true, force: true });
  fs.rmSync(P2, { recursive: true, force: true });
  fs.mkdirSync(P1, { recursive: true });
  fs.mkdirSync(P2, { recursive: true });
  if (!preWhy) {
    try {
      git(['init', '-q'], P1);
      fs.writeFileSync(path.join(P1, 'target.v'), V1);
      git(['add', 'target.v'], P1);
      git(['-c', 'user.email=vv@test', '-c', 'user.name=vv', 'commit', '-q', '-m', 'init'], P1);
      fs.writeFileSync(path.join(P2, 'plain.v'), 'module plain;\nendmodule\n');
    } catch (e) { preWhy = 'scratch 工程建不起来：' + String(e).slice(0, 160); }
  }
  step(0, !preWhy, '前置：exe/bin/git/scratch 两工程', preWhy || `${P1} / ${P2}`);
  if (preWhy) { console.log(`\nr426: ${pass} PASS / ${fail} FAIL`); process.exit(1); }

  // ── vite dev＋exe 自带 CDP ──────────────────────────────────────────────
  // ⚠ 端口交接竞态（实锤三跑整窗假红的真凶之一）：reap 老 vite 后立刻 spawn 新 vite＝strictPort
  //   撞 TIME_WAIT 当场死掉，而 waitFor 探到的是**还在咽气的老 vite**——webview 导航时老 vite
  //   刚好咽完 → ERR_CONNECTION_REFUSED。纪律：先等端口真自由（fetch 必败）再 spawn，
  //   spawn 后连探两次确认「我们的」vite 稳态在听；viteProc 早退＝环境失败直说。
  const UI2 = require('./_ui.cjs');
  try { UI2.reapViteByPort(1420); } catch { }
  await waitFor('1420 端口腾空', async () => {
    try { await fetch(VITE); return false; } catch { return true; } // 还答＝没腾完
  }, 30000, 500).catch(() => { throw new Error('1420 上的老 vite 30s 没收完——有别的占用者，闸不动它'); });
  const viteProc = spawn(process.execPath, [path.join(REPO, 'node_modules/vite/bin/vite.js'), '--port', '1420', '--strictPort'], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let viteDead = false, viteLog = '';
  viteProc.stdout.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
  viteProc.stderr.on('data', (d) => { viteLog = (viteLog + d).slice(-2000); });
  viteProc.on('exit', (c) => { viteDead = true; console.log(`   ⚠ vite 早退（code ${c}）：${viteLog.slice(-300)}`); });
  await waitFor('vite dev 起服', async () => !viteDead && (await fetch(VITE)).ok, 60000, 1000);
  await sleep(1500);
  await waitFor('vite 稳态（二次确认）', async () => !viteDead && (await fetch(VITE)).ok, 15000, 800)
    .catch((e) => { throw new Error(`${e.message}｜viteDead=${viteDead}｜vite 日志尾：${viteLog.slice(-400)}`); });
  // exe 起窗带一次重试（这台机 WebView2 起窗间歇死在三形：about:blank／chrome-error／vite 连上
  // 而 SPA 不起——全部证过与环境相关）；重试只罩「起窗」段，格链不进重试（格是真判据）。
  let exeLog = '';
  let exeProc = null;
  const wv2Profiles = [];
  const spawnExe = () => {
    const profile = path.join(os.tmpdir(), `vv-r426-wv2-${process.pid}-${wv2Profiles.length}`);
    fs.rmSync(profile, { recursive: true, force: true });
    wv2Profiles.push(profile);
    const proc = spawn(EXE, [], {
      cwd: P1,
      env: {
        ...process.env,
        VV_OPENCODE_BIN: OC_BIN,
        // 2026-11-05：zen 免费档账户级配额死（§12 实锤）——模型显式随行 GLM 备选线（⛔ 赌内嵌默认死档）。
        VV_OPENCODE_MODEL: 'zhipu/glm-4.5-air',
        // localhost 在这台机会间歇解析到 ::1，而 vite 只听 127.0.0.1（IPv4）→ ERR_CONNECTION_REFUSED
        // 整窗假红（实锤三跑）；host-resolver-rules 把 localhost 钉死 IPv4——DNS 状态整族绕道。
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --host-resolver-rules="MAP localhost 127.0.0.1"`,
        // WebView2 档案隔离：撞烂/占住的既有档案会让本跑整窗卡 about:blank——每跑一颗新鲜
        // user-data-dir，档案类故障整族绕道。
        WEBVIEW2_USER_DATA_FOLDER: profile,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-4000); });
    proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-4000); });
    exeProc = proc;
    return proc;
  };
  const cleanup = () => {
    try { if (exeProc) exeProc.kill(); } catch { }
    try { viteProc.kill(); } catch { }
    try { fs.rmSync(P1, { recursive: true, force: true }); fs.rmSync(P2, { recursive: true, force: true }); } catch { }
    for (const p of wv2Profiles) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { } }
  };
  process.on('exit', cleanup);

  let evalExpr, consoleTail = [];
  try {
    // AI 坞确保挂上：缺省开是「宽窗缺省」裁量（innerWidth≥1080），窄窗/慢渲染时按用户同一路径补开。
    // 挂不上时把现场带出来（URL/正文头），⛔ 盲等。
    const ensurePanel = async (tag) => {
      const up = await waitFor(`${tag}：AI 面板挂上`, () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 45000, 1500).catch(() => false);
      if (up) return;
      await evalExpr(`document.querySelector('[data-workbench-toggle-aux]')?.click()`);
      const up2 = await waitFor(`${tag}：补开后 AI 面板挂上`, () => evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`), 30000, 1500).catch(() => false);
      if (!up2) {
        const scene = await evalExpr(`({ url: location.href, w: window.innerWidth, text: (document.body.innerText || '').slice(0, 160), toggle: !!document.querySelector('[data-workbench-toggle-aux]') })`).catch(() => null);
        throw new Error(`${tag}：AI 面板挂不上——现场 ${JSON.stringify(scene)}`);
      }
    };
    // ── 起窗（两次机会，每次新 webview 档案） ──────────────────────────────
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        spawnExe();
        const page = await waitFor('CDP app.html 页', async () => {
          const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
          return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
        }, 90000, 2000);
        ({ evalExpr, consoleTail } = await connect(page));
        // 落地异常自救（about:blank／chrome-error 两形都实锤过）：先探两个原点谁通，探完再导航
        const here = await evalExpr('location.href').catch(() => '');
        if (!/app\.html/.test(String(here))) {
          const probe = await evalExpr(`(async () => {
            const tryU = async (u) => { try { const r = await fetch(u, { method: 'HEAD' }); return r.status; } catch (e) { return String(e && e.message || e).slice(0, 80); } };
            return { local: await tryU('http://localhost:1420/app.html'), ip: await tryU('http://127.0.0.1:1420/app.html') };
          })()`).catch(() => null);
          console.log('   原点探测：', JSON.stringify(probe));
          const target = probe && typeof probe.ip === 'number' ? 'http://127.0.0.1:1420/app.html' : `${VITE}/app.html`;
          await evalExpr(`location.href = ${JSON.stringify(target)}`).catch(() => '');
          await sleep(4000);
        }
        await ensurePanel(`起窗#${attempt}`);
        break; // 起成了
      } catch (e) {
        console.log(`   ⚠ 起窗第 ${attempt} 次没收成：${String(e && e.message || e).slice(0, 200)}`);
        try { if (exeProc) exeProc.kill(); } catch { }
        exeProc = null;
        if (attempt === 2) throw e;
        await sleep(3000);
      }
    }
    const swapped = await evalExpr(`window.__TAURI__.core.invoke('swap_project_root', { newRoot: ${JSON.stringify(P1)} }).then((r) => ({ ok: true, r }), (e) => ({ ok: false, e: String(e) }))`);
    step(1, !!(swapped && swapped.ok), 'exe 起＋CDP 连上＋换根到 P1', swapped.ok ? path.basename(P1) : JSON.stringify(swapped));
    await sleep(2500); // watcher/代数落定
    // 事件记账（waitIdle 的真源＝页内 op:'agent' 流的 done 落账；判据 why 见 waitIdle 注）
    await evalExpr(`window.__vvEvLog = []; window.addEventListener('message', (ev) => { const d = ev.data; if (d && d.vvh === 'push' && d.op === 'agent') window.__vvEvLog.push((d.event && d.event.type) + ':'); })`);
    // 换根的重置序列关全部面板只回补欢迎格（R407 世代的既有裁量）——AI 坞按用户同一路径手动重开
    await ensurePanel('换根 P1');

    // ── [2] 切 opencode＋round1（真改 target.v）────────────────────────────
    // ⚠ 选项就绪再等：状态行首渲染时 select 在场但 options 未填——此时 value='opencode' 打不上
    //   （无此选项），change 发出去的是空值＝静默留在 mock（上一跑实测：线程里跑出 mock 的
    //   「示例」counter 噪声还等不到 target.v 变化）。就绪判据＝opencode 选项在场且可用。
    await waitFor('opencode 选项就绪', () => evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      const o = s && [...s.options].find((x) => x.value === 'opencode');
      return !!(o && !o.disabled);
    })()`), 60000).catch(async (e) => {
      const scene = await evalExpr(`(() => {
        const s = document.querySelector('[data-workbench-ai-backend]');
        const st = document.querySelector('[data-workbench-ai-status]');
        return {
          url: location.href,
          statusText: (st ? st.textContent : '(无状态行)').slice(0, 120),
          options: s ? [...s.options].map((o) => o.value + (o.disabled ? '(禁)' : '')) : '(无下拉)',
        };
      })()`).catch(() => '(页面读不出——渲染器又走了？)');
      throw new Error(`${e.message}｜现场：${JSON.stringify(scene)}`);
    });
    await evalExpr(`(() => {
      const s = document.querySelector('[data-workbench-ai-backend]');
      s.value = 'opencode'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;
    })()`);
    // 切换真没真成读「谁在答」真值（⛔ 拿本地 value 当凭据——r423 同款「切换后再问一次」）
    await waitFor('「谁在答」变 opencode', () => evalExpr(`(document.querySelector('[data-workbench-ai-status]')?.textContent || '').includes('opencode')`), 30000);
    const send = async (text) => {
      // ⚠ 「done 落账」⇔「runtime 真闲」之间有一拍（runEnd 的 finally 链是异步微任务）——done 一到
      //   就发下一轮＝消息进 queue 卡死（round2 实测：done 落了而第二条用户消息永不上屏）。
      //   闲的真镜像＝**文本非空时的发送钮 disabled**（assistant-ui：disabled⇔empty∨running——
      //   空输入恒停用，所以必须先填文本再问钮）。三段式：幂等填文本 → 等钮可点 → 点。
      const fill = `(() => {
        const ta = document.querySelector('[data-workbench-ai-panel] textarea');
        if (!ta) return false;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, ${JSON.stringify(text)});
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const btn = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || ''));
        return !!(btn && !btn.disabled);
      })()`;
      const ready = await waitFor('runtime 真闲（发送钮可点）', () => evalExpr(fill), 90000, 1500).catch(() => false);
      if (!ready) {
        await ensurePanel('发话前补开');
        const ok2 = await waitFor('发送钮可点（补开后）', () => evalExpr(fill), 30000, 1500);
        if (!ok2) throw new Error('发话两次都发不出去（面板在而 textarea/发送钮缺席或恒停用）');
      }
      await evalExpr(`(() => {
        const btn = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || ''));
        btn.click(); return true;
      })()`);
    };
    /** 等这轮真收尾。判据＝页内 op:'agent' 事件流里 done 落账（真源＝事件本身）。两连踩的教训：
     *  ①debug-stop 图标——块⑥（327430e）把 Cancel 钮改常显后恒在；②发送钮 !disabled——
     *  assistant-ui 的 Send「空输入∨running」都停用，发送后输入清空＝恒停用。 */
    const waitIdle = (tag) => waitFor(`${tag}：本轮收尾（done 落账）`, () => evalExpr(
      `(window.__vvEvLog || []).some((x) => x.startsWith('done:'))`
    ), TIMEOUT, 2000);
    await evalExpr('window.__VV_DEBUG_RUN = 1').catch(() => { }); // 适配器生命周期采集（排障期——须在首发前）
    await send('用 edit 工具把文件 target.v 里的 wire a 改成 wire b（只动这一处）。完成后直接说「完成」两个字，不要做其他任何事。');
    const dumpThread = () => evalExpr(`((document.querySelector('[data-workbench-ai-panel]')||{}).innerText || '').slice(-400)`).catch(() => '(线程读不出)');
    const r1 = await waitFor('round1 落盘（target.v 含 wire b）', () => {
      const t = fs.readFileSync(path.join(P1, 'target.v'), 'utf8');
      return /wire\s+b/.test(t);
    }).catch(async (e) => { throw new Error(`${e.message}｜线程尾：${await dumpThread()}`); });
    const cp1s = readCps(P1);
    const cp1 = cp1s.find((c) => c.id === 1);
    step(2, !!(r1 && cp1 && cp1.sha && cp1.userOrdinal === 1), 'round1：真改＋检查点 #1 带影子 sha', cp1 ? `sha=${String(cp1.sha).slice(0, 10)} ordinal=${cp1.userOrdinal}` : '名册缺 #1');
    await waitIdle('round1'); // ⛔ 没收尾就发下一轮＝点停用钮空放（上一跑实测）

    // ── [3] round2（新建 extra.v）─────────────────────────────────────────
    await send('用 write 工具新建文件 extra.v，内容就两行：module extra; 换行 endmodule 换行。完成后直接说「完成」两个字，不要做其他任何事。');
    const r2 = await waitFor('round2 落盘（extra.v 在场）', () => fs.existsSync(path.join(P1, 'extra.v')));
    const cp2 = readCps(P1).find((c) => c.id === 2);
    step(3, !!(r2 && cp2 && cp2.sha && cp2.userOrdinal === 2), 'round2：新建 extra.v＋检查点 #2', cp2 ? `sha=${String(cp2.sha).slice(0, 10)} ordinal=${cp2.userOrdinal}` : '名册缺 #2');
    await waitIdle('round2');

    // 等两轮真收尾（done）——线程里两条用户消息是后面截枝判据的现场
    await waitFor('两轮收尾（2 条用户消息在线程里）', () => evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length === 2`), 120000);

    // ── [4] 坞开 cp2「仅代码」⇒ extra.v 摘、target.v 仍 b、线程不动、保全记下 ──
    await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('名册行到场', () => evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 2`), 30000);
    // ⚠ 「done 落账」⇔「runtime 真闲」之间有一拍——立刻点回滚会撞互斥闸的诚实拦截（「还在跑」）。
    //   真闲读数＝**探测字符**法：填一颗字符再问发送钮（非空时 disabled⇔running 的镜像），读完清空——
    //   ⛔ 用「还在跑」note 当判据（note 粘性：拦过一次就留屏，再点之前它还在＝假拦）。
    const idleProbe = `(() => {
      const ta = document.querySelector('[data-workbench-ai-panel] textarea');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'x'); ta.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || ''));
      const idle = !!(btn && !btn.disabled);
      setter.call(ta, ''); ta.dispatchEvent(new Event('input', { bubbles: true }));
      return idle;
    })()`;
    const clickRewind = async (sel) => {
      const idle = await waitFor('runtime 真闲（探针）', () => evalExpr(idleProbe), 90000, 1500).catch(() => false);
      if (!idle) return false;
      await evalExpr(`document.querySelector('${sel}').click()`);
      return true;
    };
    const clicked4 = await clickRewind('[data-vv-cp-rewind="2:code"]');
    await waitFor('cp2 仅代码落定（extra.v 摘掉）', () => !fs.existsSync(path.join(P1, 'extra.v')), 60000)
      .catch(async (e) => {
        const scene = await evalExpr(`({
          note: document.querySelector('[data-vv-cp-note]')?.textContent || '(无笔记)',
          rows: [...document.querySelectorAll('[data-vv-cp-row]')].map((r) => r.textContent.slice(0, 60)),
          threadTail: ((document.querySelector('[data-workbench-ai-panel]') || {}).innerText || '').slice(-200),
        })`).catch(() => null);
        throw new Error(`${e.message}｜现场：${JSON.stringify(scene)}｜exe 尾：${exeLog.slice(-300)}`);
      });
    const s4files = { b: /wire\s+b/.test(fs.readFileSync(path.join(P1, 'target.v'), 'utf8')), extra: fs.existsSync(path.join(P1, 'extra.v')) };
    const cps4 = readCps(P1);
    const safety = cps4.find((c) => c.userOrdinal === 0);
    const s4 = await evalExpr(`({
      users: document.querySelectorAll('[data-workbench-ai-user-message]').length,
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
    })`);
    step(4, !!(clicked4 && s4files.b && !s4files.extra && s4.users === 2 && safety && safety.sha), 'cp2「仅代码」：extra.v 摘＋target.v 仍 b＋线程不动＋ordinal 0 保全记下', JSON.stringify({ clicked: clicked4, ...s4files, users: s4.users, safety: safety && safety.id, note: s4.note.slice(0, 60) }));

    // ── [5] 再退保全那颗 ⇒ extra.v 回魂（回滚本身可再回滚） ─────────────────
    let back5 = false;
    if (safety) {
      await clickRewind(`[data-vv-cp-rewind="${safety.id}:code"]`);
      back5 = await waitFor('保全回退（extra.v 回魂）', () => fs.existsSync(path.join(P1, 'extra.v')), 60000).then(() => true).catch(() => false);
    }
    step(5, back5, '回滚本身可再回滚：退到回滚前保全⇒extra.v 回魂', safety ? `safety=#${safety.id}` : '上格没落保全——本格证不到');

    // ── [6] cp1「仅会话」⇒ 线程截到 0＋target.v 仍是 b（T0 罩住） ────────────
    await waitFor('名册重排（cp1 行在）', () => evalExpr(`!!document.querySelector('[data-vv-cp-rewind="1:session"]')`), 30000);
    await clickRewind('[data-vv-cp-rewind="1:session"]');
    const s6ok = await waitFor('仅会话落定（线程 0 条用户消息）', () => evalExpr(`document.querySelectorAll('[data-workbench-ai-user-message]').length === 0`), 90000).then(() => true).catch(() => false);
    const stillB = /wire\s+b/.test(fs.readFileSync(path.join(P1, 'target.v'), 'utf8'));
    const s6 = await evalExpr(`(document.querySelector('[data-vv-cp-note]')?.textContent || '')`);
    step(6, !!(s6ok && stillB), 'cp1「仅会话」：线程截到 0＋target.v 仍是 b（T0 罩住⛔连带还原）', `truncated=${s6ok} stillB=${stillB} note=${s6.slice(0, 60)}`);

    // ── [7] 换根 P2（非 git）＋round3 ⇒ 「无快照」可读降级 ───────────────────
    await evalExpr(`window.__TAURI__.core.invoke('swap_project_root', { newRoot: ${JSON.stringify(P2)} })`);
    await sleep(2500); // 换根落定（sidecar 随 ensure 重建＝新 oc 会话）
    await ensurePanel('换根 P2');
    await send('随便回我一句话就好，不要调用任何工具。');
    await waitFor('P2 名册记下 round3', () => readCps(P2).length >= 1, 90000);
    await waitIdle('round3');
    await evalExpr(`document.querySelector('[data-workbench-ai-checkpoints]').click()`);
    await waitFor('P2 名册行到场', () => evalExpr(`document.querySelectorAll('[data-vv-cp-row]').length >= 1`), 30000);
    const s7 = await evalExpr(`(() => {
      const row = document.querySelector('[data-vv-cp-row]');
      const nocode = row.querySelector('[data-vv-cp-nocode]');
      const codeBtn = row.querySelector('[data-vv-cp-rewind$=":code"]');
      return { nocode: !!nocode, codeDisabled: codeBtn?.disabled === true, title: codeBtn?.title || '', why: nocode?.getAttribute('data-vv-cp-why') || '', chip: nocode?.title || '' };
    })()`);
    step(7, !!(s7.nocode && s7.codeDisabled && /git/.test(s7.why) && !/git/.test(s7.title + s7.chip)), '非 git 工程：名册照实说「无快照」＋仅代码停用；title 只说人话，git 原因只留 data-vv-cp-why', JSON.stringify(s7).slice(0, 200));
  } catch (e) {
    step('FATAL', false, '真机闸自身出岔', `${String(e && e.message || e).slice(0, 300)}｜exe 尾日志：${exeLog.slice(-200)}`);
    console.log('页控制台尾（vv-run 生命周期）：');
    consoleTail.slice(-14).forEach((l) => console.log('   ' + l));
  } finally {
    cleanup();
  }
  console.log(`\nr426-real-checkpoint-gate: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail > 0 ? 1 : 0);
})();
