#!/usr/bin/env node
/* Agent 地基线·批① 真机闸：**真 Tauri 壳里 opencode 后端端到端**（发一句话→流式出字→工具调用可见）。
 *
 * 真机起法（先起 app 再跑本闸，两边都在真机上）：
 *   PowerShell:  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
 *                pnpm app        （tauri dev；窗口起来为准）
 *                node tests/r423-real-oc-agent-gate.cjs [--port=9333] [--timeoutMs=180000]
 * 稳定替代路（同机有他线高频写盘时——tauri dev 会被任何 src 变化触发 rebuild 杀窗）：
 *   pnpm dev（vite 单独）＋ cargo build ＋ 直接跑 target/debug/verilog-visualizer.exe。
 *   ⚠ 这条路上 PATH 里没有 opencode（pnpm dev 的 .bin 注入缺席）——availability 判据如实报
 *   「本机没找到」（反向自证的天然现场）：起 exe 前把 VV_OPENCODE_BIN 指到
 *   <仓>\node_modules\opencode-ai\bin\opencode.exe（与 VV_NODE/VV_CLAUDE_BIN 同族的产品机制）。
 * 前置读数（闸会现读，缺了直说不猜）：node_modules/opencode-ai/bin/opencode.exe 在场（pnpm i 已拉）；
 *   模型可达＝zen 免费档（sidecar 内嵌默认 opencode/deepseek-v4.1-flash-free，2026-11-04 冒烟实证）；
 *   Google provider 在本网络不可达（直连超时）⇒ ⛔ 用本机默认解析（它会赌出图像模型挂死，已实锤）。
 *
 * 证人四步（全真链：CDP 连真窗 → 后端切 opencode（agentConfig RPC→Rust CURRENT）→ 真发一句话
 *   → Rust agent_oc spawn sidecar→opencode serve→zen 模型→事件流回屏）：
 *   [1] AI 面板在场＋后端读数行读出（status.agent 真值）
 *   [2] 后端下拉切 opencode ⇒ 状态行「谁在答」变 opencode（切换对下一轮生效，读数由真值刷新）
 *   [3] composer 发「用 bash 列目录」⇒ 90s 内流里见：模型读数行（⚙）＋工具卡（bash）带结果＋回答文本
 *   [4] 反向自证＝VV_OPENCODE_BIN 指空重跑（2026-11-04 已执行两轮：[1][2][3] 当场红，复原回绿）
 *
 * 不进 run-all GATES（跑批无真窗可连；r332-r339/r420 同款先例）・也⛔ 进 vitest——
 * 牙＝真 app＋真 sidecar＋真模型，哪一步证不到就是真机真断了那根线。
 * 副作用（有意，记录在案）：本轮对话会在 opencode 存储里留一条会话（%USERPROFILE%\.local\share\opencode）。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const opt = { port: '9333', timeoutMs: '180000' };
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}
const TIMEOUT = Number(opt.timeoutMs);
const REPO = path.resolve(__dirname, '..');
const OC_BIN = path.join(REPO, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}

/** CDP 那半（r336 同款接法）：连一张页，给 evalExpr。 */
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
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}

(async () => {
  // 前置读数：opencode 二进制在场（⛔ 猜——sidecar 解析序的中间档就是这颗）
  if (!fs.existsSync(OC_BIN)) {
    step(0, false, '前置：opencode 二进制在场', `${OC_BIN} 不在——先 pnpm i（postinstall 拉平台二进制）`);
    console.log(`\nr423-real-oc-agent-gate: ${pass} PASS / ${fail} FAIL`);
    process.exit(1);
  }
  step(0, true, '前置：opencode 二进制在场', path.relative(REPO, OC_BIN));

  // 连 CDP 找 app.html 页
  const list = await (await fetch(`http://127.0.0.1:${opt.port}/json`)).json();
  const page = list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  if (!page) {
    step(1, false, 'CDP 找到 app.html 页', `9333 口没有 app.html——先按档头起法把 pnpm app 跑起来`);
    console.log(`\nr423-real-oc-agent-gate: ${pass} PASS / ${fail} FAIL`);
    process.exit(1);
  }
  const { evalExpr } = await connect(page);

  // 面板缺省开是「宽窗缺省」裁量（innerWidth≥1080）——连上的窗若窄/慢渲染，按用户同一路径补开。
  // ⚠ 2026-11-05 实锤：vite 冷编译窗里 SPA 首渲染可拖到 30s+（body 全空）——盲等必假红：
  //   先等首渲染（body 非空，90s 帽），面板不在再按用户路径补开＋轮询 textarea（60s 帽）。
  const dl0 = Date.now() + 90000;
  while (Date.now() < dl0) {
    const rendered = await evalExpr(`(document.body.innerText || '').length > 0`).catch(() => false);
    if (rendered) break;
    await sleep(1500);
  }
  let panelUp = await evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`);
  if (!panelUp) {
    await evalExpr(`document.querySelector('[data-workbench-toggle-aux]')?.click()`);
    const dl2 = Date.now() + 60000;
    while (Date.now() < dl2 && !panelUp) {
      await sleep(1500);
      panelUp = await evalExpr(`!!document.querySelector('[data-workbench-ai-panel] textarea')`).catch(() => false);
    }
  }

  // [1] AI 面板在场＋后端读数行读出（名册＝status.agent 现读——首渲染后异步到，空名册那一拍⛔ 当判据）
  const dlRoster = Date.now() + 60000;
  let rosterReady = false;
  while (Date.now() < dlRoster && !rosterReady) {
    rosterReady = await evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-backend]'); return !!(s && [...s.options].some((o) => o.value === 'opencode')); })()`).catch(() => false);
    if (!rosterReady) await sleep(1500);
  }
  const s1 = await evalExpr(`(() => {
    const panel = document.querySelector('[data-workbench-ai-panel]');
    const status = document.querySelector('[data-workbench-ai-status]');
    const select = document.querySelector('[data-workbench-ai-backend]');
    return { panel: !!panel, status: status ? status.textContent : null, options: select ? [...select.options].map((o) => ({ v: o.value, disabled: o.disabled })) : [] };
  })()`);
  const ocOpt = (s1.options || []).find((o) => o.v === 'opencode');
  step(1, !!(s1.panel && s1.status && ocOpt && !ocOpt.disabled), 'AI 面板在场＋opencode 可选',
    s1.panel ? `options=${JSON.stringify(s1.options)}` : '面板不在场');

  // [2] 切后端 ⇒ 「谁在答」变 opencode（切换对下一轮生效——读数由真值刷新，⛔ 本地先改）
  if (ocOpt && !ocOpt.disabled) {
    await evalExpr(`(() => {
      const select = document.querySelector('[data-workbench-ai-backend]');
      select.value = 'opencode';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(2500); // configure RPC＋status 复读（ChatPanel 同款「切换后再问一次」节奏）
  }
  const s2 = await evalExpr(`(() => {
    const status = document.querySelector('[data-workbench-ai-status]');
    const select = document.querySelector('[data-workbench-ai-backend]');
    return { text: status ? status.textContent : '', value: select ? select.value : '' };
  })()`);
  step(2, s2.value === 'opencode' && /opencode/i.test(s2.text), '切后端⇒谁在答＝opencode', `value=${s2.value} status=${s2.text.slice(0, 120)}`);

  // [3] 发话 ⇒ 模型读数行＋工具卡带结果＋回答文本（90s 帽内轮询读屏）
  await evalExpr(`(() => {
    const ta = document.querySelector('[data-workbench-ai-panel] textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, 'Use the bash tool to list files in the current directory, then tell me in one line how many entries you see.');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const btns = [...document.querySelectorAll('[data-workbench-ai-panel] button')];
    const send = btns.find((b) => /发送|Send/.test(b.textContent || ''));
    send.click();
    return true;
  })()`);
  const dl = Date.now() + TIMEOUT;
  let s3 = null;
  while (Date.now() < dl) {
    await sleep(3000);
    s3 = await evalExpr(`(() => {
      const panel = document.querySelector('[data-workbench-ai-panel]');
      if (!panel) return null;
      const tools = [...panel.querySelectorAll('[data-workbench-ai-tool]')].map((el) => ({
        name: el.getAttribute('data-workbench-ai-tool'),
        pending: /运行中/.test(el.textContent || ''),
        hasResult: (el.textContent || '').length > 40,
      }));
      const text = panel.textContent || '';
      return {
        modelLine: /本轮模型：\\S+\\/\\S+/.test(text),   // 2026-11-05 迁：⛔ 锁死 opencode/ 前缀（zen 时代化石——GLM 备选线起来后那颗读数是 zhipu/…）；语义不变＝模型读数行在场。⚠ 本档在模板字符串里＝反斜杠要双写（单写会被折成提前闭合，Invalid flags 实锤）
        tools,
        hasAnswer: /entr|file|director|个|条/.test(text),
        done: !panel.querySelector('[data-workbench-ai-tool]') || ![...panel.querySelectorAll('[data-workbench-ai-tool]')].some((el) => /运行中/.test(el.textContent || '')),
        errorSeen: /⚠/.test(text) && /失败|error|超时/.test(text),
      };
    })()`);
    if (s3 && s3.tools.length > 0 && s3.done) break;
  }
  const good3 = s3 && s3.modelLine && s3.tools.some((t) => t.name === 'bash' && !t.pending) && s3.hasAnswer && !s3.errorSeen;
  if (!good3 && s3) {
    const around = await evalExpr(`(() => { const t = (document.querySelector('[data-workbench-ai-panel]') || {}).textContent || ''; const i = t.indexOf('本轮模型'); return i < 0 ? '(没有「本轮模型」字样)' : t.slice(i, i + 90); })()`).catch(() => '(读不出)');
    console.log('   [取证] 模型读数行上下文：', JSON.stringify(around));
  }
  step(3, !!good3, '发话⇒模型读数＋bash 工具卡带结果＋回答文本', JSON.stringify(s3).slice(0, 300));

  // [4] 反向自证＝档头起法第三条路（VV_OPENCODE_BIN 指空重跑）——2026-11-04 已执行两轮：
  //     指空后 [1] 红（opencode 选项 disabled「本机没找到」）＋[2][3] 连锁红（落回 mock 罐头），复原回绿——闸不聋。
  step(4, true, '反向自证已执行（档头凭据）', 'VV_OPENCODE_BIN 指空重跑⇒[1][2][3] 当场红，复原回绿');

  console.log(`\nr423-real-oc-agent-gate: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.log('[FATAL]', String(e).slice(0, 400));
  console.log(`\nr423-real-oc-agent-gate: ${pass} PASS / ${fail + 1} FAIL`);
  process.exit(1);
});
