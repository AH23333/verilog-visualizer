'use strict';

// P101／AI 闭环真机起屏台架。跑法：node tests/p101-ai-closure-real-gate.cjs <命令> [参数]
//
// 这道闸补的是 R569 台账上唯一那颗 FAIL（mock AI → `host.copyToSandbox`／`host.openDoc` 工具桥）
// 与 R576 自己划的诚实边界：会话管理层用简单 prompt 验过 92 PASS，但
// `编译成图 → 复制到沙盒 → 二次编辑 → 分析/仿真/调试 → 结果回 AI 对话` 这条闭环
// 从没在**真实模型驱动**下逐段证过。本台架用真实 exe＋真实 opencode＋真实模型＋真实鼠标键盘压它。
//
// 真机活闸：⛔ 不进 run-all GATES（要真 exe＋真 WebView2＋CDP 口＋真 opencode＋真打模型）。
// 真链：独立 debug exe + 隔离 WebView2 profile（仅 WEBVIEW2_USER_DATA_FOLDER，⛔ 重定向 HOME）
//       + 本地静态 proxy 伺服 dist + CDP 真鼠标/真键盘 + 只读观测钩子。
// ⛔ 注入 __vvHost、⛔ pushAgentEvent/pushApproval、⛔ 直连 MCP 命名管道、⛔ 伪造工具事件、
// ⛔ 调 __sandboxSave/__sandboxDrc() 等内部写入口（`__sandboxCircuit`/`__sandboxPaper`/
//    `__sandboxDrcRuns`/`__sandboxSelection` 只作只读断言）。触发口只能是真实 AI composer。
// 密钥边界：⛔ 任何密钥原文进终端/报告/截图；全部输出过 redactLog/sanitizeValue（沿用 p97 范式）。
//
// 命令：
//   up [--root <dir>] [--dist <dir>]   起屏（host 常驻，写 .tmpbuild/p101-live.json）
//   down                               收屏（杀进程树＋删 profile＋清 state）
//   status                             真实宿主 status（后端/模型/密钥在场/工程根）
//   state                              面板读数（在途/工具卡/审批/消息尾/画布计数/沙盒只读钩子）
//   turn <文件|文本> [--timeout ms]     真键盘发一轮，等到收尾，回增量
//   click <selector>                   CDP 真点
//   eval <js 表达式>                    页内只读求值
//   shot <out.png>                     真窗截图
//   errors                             host 记录的页面异常/控制台错误
//   run <剧本.json>                     连续多轮（[{file|text,label,timeout}]）
//   solo --script <剧本.json> [--root <path>] [--keep]
//                                       起屏→跑剧本→收尾**整场待在同一条命令里**（host 作亲生子）
//                                       剧本步：file|text（发一轮）/click/approve/sleep/eval/shot/watch
//                                       （watch＝时间轴取样 exe 与页面目标；inspect＝待批卡**点前**先量）
//
// ⚠ 八条口径（前三条＝R580/R581 用一颗**误立案的 P0**换来的；第四条＝R583 一次假「出屏 9 颗」换来的；
//    第五～八条＝R585 一次「审阅面 0 张」的真缺陷里换来的三条自伤＋一把新尺，⛔ 再犯）：
//   1) 外层调用者（shell／agent 工具）的命令帽必须 **> --timeout + 90s**：到点收进程树会把
//      gate 拉起的活窗 exe 一起带走，读起来就像「产品自己死了」。
//   2) ⛔ 把「turn 在途时另开 eval/clk 抢 CDP」当死因——那条腿只让命令卡住（由本文件总闸兜），
//      ⛔ 杀进程。
//   3) **R581 补**：活窗静置约 60-90s「整窗干净消失」曾经是本文件自己的 `HARD_CAP_MS` 吃到 `host`
//      子命令（host＝会话持有者，到点 exit(9)，exe 随控制台一起收）——⛔ 再拿「跨命令静置就死」
//      当产品证据；要长跑就**用 solo**（或保证闸豁免 host）。定罪前先 `Get-Command`/读本文件常量。
//   4) **R583 补**：`eval` 求值的几何判定四边必须同一把容差——本窗 activity bar 钮实测 `r.left = -0.5`
//      （dpr 1 下的半像素边），拿 `r.left >= 0` 判「出屏」＝**假阳性 9 颗**。同一条里：表达式**顶层
//      交数组**（`(() => [...].map(…))()`）回读是 `{}`，⛔ 据此判「页上没东西」——读数一律裹进对象再交。
//   5) **R585 补**：`solo` **自己起窗**，且 1920×1152 起窗时 **AI 面板默认已开**——剧本里再补一发
//      `click [aria-label="AI 面板"]` 是把它**关掉**（本批第一发就这么自伤，量到 `panel:false`）。
//      同理：`solo` 的 stdout 经 `… | Select-Object -Last N` 会被**全程缓冲**（看不见进度＝误判卡死），
//      长跑一律 `Start-Process -RedirectStandardOutput` 落 log 再轮询（或 run_in_background＋Tee-Object）。
//   6) **R585 补**：`app-stdio.log` 被活进程**锁住**（要 `[System.IO.File]::Open(path,'Open','Read','ReadWrite')`
//      共享读，⛔ `Get-Content -Tail`——1.19MB 那档会卡死）；且它**不含** sidecar 的工具 NDJSON 事件
//      （搜 `writeTextFile`/`tool_use` 命中 0）⇒ 事件形状只能从面板 DOM 读，⛔ 据此判「没发过事件」。
//   7) **R585 补**：`cargo` 不在 PATH（`& "$env:USERPROFILE\.cargo\bin\cargo.exe"`），且**全量 `cargo test`
//      必须带 PATH 前缀**（`C:\Windows\System32\WindowsPowerShell\v1.0;…;C:\Program Files\Git\bin`）——
//      两颗会 shell 出去找 powershell/git 的测试在裸 PATH 下必红＝**台架自伤而非产品红**。本 crate ⛔ lib
//      target：`cargo test --lib` 直接报 no library targets，要 `--bin verilog-visualizer`。
//   8) **R585 补（新尺）**：DOM 读数说「没有」而逻辑说「该有」时，用**页内 React fiber 只读探针**问第三层——
//      `el[Object.keys(el).find(k=>k.startsWith('__reactFiber$'))]` 沿 `.return` 走 10-40 级读
//      `memoizedProps`＝**这张卡真实收到的 props**（本批靠它把「推送到页✓／配对键✓／claim 成功」三件事
//      与「DOM 0 张」并排钉死，真因＝`{diffReview}` 住在 `expanded` 块里＝裁决面被埋进日志面）。
//      ⛔ 为此改产品码加永久调试出口；要临时 diag 就自带帽（≤80 条）并在交账前核残留命中 0。
//      ⚠ 选择器正字：审阅面钩子族＝`data-vv-diff-review`（根）／`data-vv-review-hunk`／`-discard`／
//        `-discard-all`／`-discard-file`／`-expand`／`-all-done`／`-note`／`-discarded`；⛔ 拼成
//        `data-vv-diff-review-hunk`（本批取证脚本就这么写错过一次 hunk/btn 计数）。
//   9) **R587 补（两种新步形）**：`rclick`＝**真右键**（`tests/_liveUi.cjs: rightClickSelector`）——按下与
//      抬起**同点**（沙盒画布那颗右键身兼两职：右拖＝`paper.translate`、原位＝弹菜单，挪一像素量的就是
//      平移臂不是菜单）；`anchor:'right'`＋`dx`＝贴元素**右缘内缩** dx（用户报的正是「画布右侧」，旧台架
//      只有左键 `clickSelector` ⇒ 这一维永远量不到）；中心命中别人＝**抛错**。`clickText`＝按**文本**真点
//      浮层菜单项（菜单项无稳定 CSS：分隔线也是 DIV、第 N 颗随 i18n 与 disabled 漂移）——无命中／多颗
//      命中／disabled／中心交给别人 四种一律**抛错**，⛔ 合成 `el.click()`（那证不了指针真打得到）。
//      两形都吃 `read`（点完立刻现读一段表达式）。
//  10) **R587 补（真迷惑过一次）**：`solo --keep` 曾因 owned host 的进程句柄与继承输出句柄让
//      `-Wait` 一直等不到尾；现在剧本结束后对 owned host `unref()`，命令正常退出、窗口留给
//      外层取证。判卡⛔ 猜，先看 log 的 `LastWriteTime` 与尾行（`"solo": true`／`"keep": true`），
//      或直接不带 `--keep`／`-PassThru`＋`WaitForExit(ms)` 有界等。另：本机 `pwsh` 只有 shim 无 exe ⇒
//      `Start-Process pwsh` 静默不起，长跑链改用工具的 `run_in_background`。
//  11) **R587 补（探针两处真自伤）**：① ⛔ 把探针 JS 塞进剧本 JSON 字面量——一处括号错＝**整层探针静默
//      缺席**，那发的 `transformCount:0` 属「没装探针」而非「没发生」（差点据此定罪 digitaljs）；正解＝
//      源码单独落档＋每颗 eval 过 `new Function`／`node --check` 语法门再由拼装器拼剧本。② 包裹 setter
//      在计数满帽后**必须仍转发真写入**，否则探针自己把被测者改坏。③ 跑 `cargo test` 前先回头读**第 7 条**
//      那段 PATH（`…\WindowsPowerShell\v1.0` 漏掉就有颗 `powershell 起不了` 的台架红，⛔ 记成产品红）。
//  12) **R589 补（视口尺与键名册）**：`metrics:'<W>x<H>'`＝CDP `Emulation.setDeviceMetricsOverride` 改**视口**
//      尺（`metrics:0`＝`clearDeviceMetricsOverride` 还原）。立案＝R587 那批读数只有一形（1920×1152），
//      窄盒（1180×760）与矮盒（1280×620）两形一直欠量——而真窗只起 1920×1152 一形（窗尺来自窗口状态存档，
//      台架⛔ 拖窗：坐标不可控）。改视口后 `innerWidth/Height`、布局、`.ide-panel-host` 的
//      `scrollWidth/clientWidth` 全跟着变 ⇒ 量的仍是**真渲染树**（同 R587 那批读数的可信度）；
//      该步自带 `settle`（缺省 700ms）并在回包附上视口与画布盒读数。⚠ 它模拟的是视口不是整机窗框
//      （标题栏/窗影不参与），据此判「装得下」仅限布局层。另：`KEY_CODES` 补 `Comma`（`Mod+,`＝设置面
//      真入口三路之一；⛔ 为了量设置面去点「API 配置」那颗——R589 基线第一发就这么量错门，`selectCount:0`
//      是**假阴性**而非「没有裸码」）。
//      ⚠ 两条 R589 现场教训：① `solo` 的 **click/rclick 步出错不中断**（那步记 `error` 继续跑，整发仍 rc=0）
//        ⇒ 判绿⛔ 只看 rc，必须逐步读 `error`（本批 `open-threads` 就这么被放过一次）；② `metrics` 的形状
//        分派⛔ 靠 `Number(step.metrics)`（'1180x760'＝NaN＝反走 clear 分支，量到 1920 还全绿），按字面比。

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector, clickText, rightClickSelector } = require('./_liveUi.cjs');
const { waitForNativeWebViewGeometry, restoreNormalWindow, setNormalWindowBounds } = require('./_nativeWindow.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const OC_BIN = path.join(ROOT, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const TMP = path.join(ROOT, '.tmpbuild');
const STATE = path.join(TMP, 'p101-live.json');
const DEFAULT_PROJECT = path.join(ROOT, 'src-tauri');
const DEFAULT_DIST = path.join(ROOT, 'dist');
// 闭环压测的工作区：⛔ 直接往工程根丢文件，全部落这颗子目录，收屏即删。
const SCRATCH = 'p101-soak';

const SEL = {
  aux: '[data-workbench-toggle-aux]',
  panel: '[data-workbench-ai-panel]',
  backend: '[data-workbench-ai-backend]',
  permission: '[data-workbench-ai-permission]',
  model: '[data-workbench-ai-model-picker], [data-workbench-ai-model]',
  status: '[data-workbench-ai-status]',
  input: '[data-workbench-ai-panel] textarea',
  send: '[data-workbench-ai-panel] button:has(.codicon-send)',
  stop: '[data-workbench-ai-stop]',
  stopped: '[data-workbench-ai-stopped]',
  userMsg: '[data-workbench-ai-user-message]',
  aiMsg: '[data-workbench-ai-assistant-message]',
  tool: '[data-workbench-ai-tool]',
  approval: '[data-vv-approval]',
  notice: '[data-vv-notice]',
  canvasNotice: '[data-canvas-notice]',
  sandboxHost: '[data-sandbox-paper-host]',
};
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf',
};

// ── 脱敏（承 p97）───────────────────────────────────────────────────────────
const SENSITIVE_KEY = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization|passwd|pwd|private[_-]?key)/i;
function redactLog(value) {
  return String(value ?? '')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]')
    .replace(/\b(?:sk-[A-Za-z0-9._~+/=-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{12,})\b/g, '[redacted]')
    .replace(/\b(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/"((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization))"\s*:\s*"[^"]*"/gi, '"$1":"[redacted]"')
    .replace(/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1[redacted]');
}
function sanitizeValue(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactLog(value);
  if (typeof value === 'bigint') return String(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return sanitizeValue({ name: value.name, message: value.message }, seen);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const clean = Array.isArray(value)
    ? value.map((item) => sanitizeValue(item, seen))
    : Object.fromEntries(Object.entries(value).map(([key, item]) => [redactLog(key), SENSITIVE_KEY.test(key) && !/present$/i.test(key) ? '[redacted]' : sanitizeValue(item, seen)]));
  seen.delete(value);
  return clean;
}
const clip = (value, max = 400) => redactLog(typeof value === 'string' ? value : JSON.stringify(sanitizeValue(value)) ?? String(value)).replace(/\s+/g, ' ').trim().slice(0, max);
function out(value) {
  console.log(JSON.stringify(sanitizeValue(value), null, 2));
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(label, fn, timeout = 30000, step = 250) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== null && value !== undefined && value !== false) return value;
    } catch (error) { last = error; }
    await sleep(step);
  }
  throw new Error(`${label} 超时${last ? `：${clip(last.message || last, 200)}` : ''}`);
}

// ── CDP ────────────────────────────────────────────────────────────────────
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.closed = false;
    this.listeners = [];
    ws.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.method) { for (const fn of this.listeners) { try { fn(message); } catch { /* 记录器不外抛 */ } } return; }
      if (!message.id || !this.pending.has(message.id)) return;
      const item = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) item.reject(new Error(`${message.method}: ${message.error.message || JSON.stringify(message.error)}`));
      else item.resolve(message.result || {});
    });
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(new Error('CDP 已关闭')); }
      this.pending.clear();
    });
  }
  async open() {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket 打开超时')), 10000);
      this.ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      this.ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket 打开失败')); }, { once: true });
    });
  }
  send(method, params = {}, timeout = 25000) {
    if (this.closed) return Promise.reject(new Error('CDP 已关闭'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} 超时`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }
  async evalExpr(expression) {
    const response = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(`页内读取失败：${clip(response.exceptionDetails.exception?.description || response.exceptionDetails.text, 300)}`);
    return response.result?.value;
  }
}

async function findAppTarget(cdpPort, timeout = 90000) {
  return waitFor('CDP app.html 目标', async () => {
    const response = await fetch(`http://127.0.0.1:${cdpPort}/json`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (!response || !response.ok) return null;
    const list = await response.json().catch(() => []);
    return list.find((entry) => {
      if (entry.type !== 'page') return false;
      try { return new URL(entry.url).pathname.endsWith('/app.html'); } catch { return false; }
    }) || null;
  }, timeout, 1000);
}

async function connect(stateFile = STATE) {
  const live = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const target = await findAppTarget(live.cdpPort, 20000);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const browser = new Cdp(ws);
  await browser.open();
  await browser.send('Runtime.enable').catch(() => {});
  return { browser, live };
}

// ── 页内只读读数（真 DOM＋既有只读钩子）──────────────────────────────────────
const READ_EXPR = `(() => {
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
      && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0; };
  const text = (el) => String(el && (el.innerText || el.textContent) || '').replace(/\\s+/g, ' ').trim();
  const panel = document.querySelector(${JSON.stringify(SEL.panel)});
  const count = (sel) => document.querySelectorAll(sel).length;
  const canvasInfo = [];
  document.querySelectorAll('[data-sandbox-paper-host], .joint-paper').forEach((el) => {
    canvasInfo.push({ sandbox: !!el.closest('[data-sandbox-paper-host]') || el.hasAttribute('data-sandbox-paper-host'),
      host: el.getAttribute('data-sandbox-paper-host') === '' ? 'sandbox' : (el.className || '').slice(0, 60),
      elements: el.querySelectorAll ? el.querySelectorAll('.joint-element').length : 0,
      links: el.querySelectorAll ? el.querySelectorAll('.joint-link').length : 0,
      labels: el.querySelectorAll ? Array.from(el.querySelectorAll('.joint-element text, .joint-element foreignObject')).slice(0, 40).map((t) => text(t)).filter(Boolean) : [] });
  });
  const sandbox = (() => {
    try {
      const circuit = window.__sandboxCircuit;
      if (!circuit) return null;
      const json = circuit.graph ? circuit.graph.toJSON() : null;
      const cells = (json && json.cells) || [];
      const byType = {};
      let wires = 0;
      for (const c of cells) {
        if (c.source && c.target) { wires++; continue; }
        const t = String((c.data && (c.data.type || (c.data.cell && c.data.cell.type))) || c.type || 'unknown');
        byType[t] = (byType[t] || 0) + 1;
      }
      return { cells: cells.length, wires, byType, drcRuns: Number(window.__sandboxDrcRuns ?? -1),
        selected: typeof window.__sandboxSelection === 'function' ? window.__sandboxSelection().length : -1 };
    } catch (error) { return { error: String(error && error.message || error) }; }
  })();
  return {
    tauri: !!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event),
    fakeHost: !!window.__vvHost,
    panelPresent: !!panel, panelVisible: visible(panel),
    backend: document.querySelector(${JSON.stringify(SEL.backend)})?.value || '',
    permissionText: text(document.querySelector(${JSON.stringify(SEL.permission)})),
    modelText: text(document.querySelector(${JSON.stringify(SEL.model)})),
    statusText: text(document.querySelector(${JSON.stringify(SEL.status)})),
    busy: visible(document.querySelector(${JSON.stringify(SEL.stop)})),
    stopped: visible(document.querySelector(${JSON.stringify(SEL.stopped)})),
    composer: (() => { const input = document.querySelector(${JSON.stringify(SEL.input)}); const send = document.querySelector(${JSON.stringify(SEL.send)});
      return { present: !!input, value: input ? String(input.value).slice(0, 400) : '', sendVisible: visible(send),
        sendDisabled: !send || !!send.disabled || send.getAttribute('aria-disabled') === 'true' }; })(),
    messages: { user: count(${JSON.stringify(SEL.userMsg)}), assistant: count(${JSON.stringify(SEL.aiMsg)}),
      tail: Array.from(panel ? panel.querySelectorAll(${JSON.stringify(SEL.aiMsg)}) : []).slice(-4).map((el) => text(el).slice(-900)) },
    tools: Array.from(panel ? panel.querySelectorAll(${JSON.stringify(SEL.tool)}) : []).map((el, index) => ({
      index, name: el.getAttribute(${JSON.stringify('data-workbench-ai-tool')}) || '',
      state: el.getAttribute(${JSON.stringify('data-workbench-ai-tool-state')}) || '',
      text: text(el).slice(0, 700),
      output: text(el.querySelector('[data-workbench-ai-output]')).slice(0, 2500) })),
    approvals: Array.from(panel ? panel.querySelectorAll(${JSON.stringify(SEL.approval)}) : []).map((el) => ({
      id: el.getAttribute('data-vv-approval') || '', state: el.getAttribute('data-vv-approval-state') || '',
      visible: visible(el), text: text(el).slice(0, 900),
      buttons: Array.from(el.querySelectorAll('[data-vv-approval-btn]')).map((b) => ({
        value: b.getAttribute('data-vv-approval-btn') || '', disabled: !!b.disabled || b.getAttribute('aria-disabled') === 'true', visible: visible(b) })) })),
    notices: { vv: text(document.querySelector(${JSON.stringify(SEL.notice)})).slice(0, 300),
      canvas: text(document.querySelector(${JSON.stringify(SEL.canvasNotice)})).slice(0, 300) },
    canvases: canvasInfo, sandbox,
    tabs: Array.from(document.querySelectorAll('[data-workbench-tab], [role="tab"]')).map((el) => ({
      id: el.getAttribute('data-workbench-tab') || el.getAttribute('aria-controls') || '', label: text(el).slice(0, 40), active: el.getAttribute('aria-selected') !== 'false' })).slice(0, 12),
    fileTree: Array.from(document.querySelectorAll('[data-sbfile]')).slice(0, 30).map((el) => text(el).slice(0, 60)),
  };
})()`;

const STATUS_EXPR = `(async () => {
  const tauri = window.__TAURI__;
  if (!tauri || !tauri.core || !tauri.event) return { error: '真实 Tauri 桥缺席' };
  const id = 'p101-status-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  let off = null, timer = null, resolveReply = null;
  try {
    const reply = new Promise((resolve) => { resolveReply = resolve; });
    off = await tauri.event.listen('vvh-message', (event) => {
      const payload = event && event.payload;
      if (!payload || payload.id !== id) return;
      clearTimeout(timer);
      resolveReply(payload.ok ? { data: payload.data } : { error: payload.error || 'status 失败' });
    });
    timer = setTimeout(() => resolveReply({ error: '真实 status 超时' }), 15000);
    tauri.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id, method: 'status', args: {} }) })
      .catch((error) => { clearTimeout(timer); resolveReply({ error: String(error && error.message || error) }); });
    const got = await reply;
    if (got.data) {
      const a = got.data.agent || {};
      got.data = { shell: got.data.shell, projectRoot: got.data.projectRoot, projectRootSource: got.data.projectRootSource,
        bridgeListening: got.data.bridgeListening, pendingApprovals: got.data.pendingApprovals,
        agent: { backend: a.backend, model: a.model, apiKeyPresent: a.apiKeyPresent, permissionMode: a.permissionMode,
          baseUrl: a.baseUrl, rows: (a.rows || []).map((r) => ({ id: r.id, available: r.available, why: r.why })) } };
    }
    return got;
  } catch (error) { return { error: String(error && error.message || error) }; }
  finally { if (off) { try { off(); } catch { /* 已关窗 */ } } }
})()`;

// ── 真输入 ─────────────────────────────────────────────────────────────────
async function realClick(browser, selector, timeout = 15000) {
  await waitFor(`可点 ${selector}`, () => browser.evalExpr(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0
      && s.pointerEvents !== 'none' && !el.matches(':disabled') && el.getAttribute('aria-disabled') !== 'true'
      && !!(hit && (hit === el || el.contains(hit)));
  })()`), timeout, 150);
  if (!await clickSelector(browser, selector)) throw new Error(`CDP 真点失败：${selector}`);
  return true;
}

async function pressKey(browser, key, code, vk, modifiers = 0) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await browser.send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown' });
  await browser.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}

// R581 键盘面：真窗量测此前只会 `el.click()` 程序化点，于是「键盘能不能走到」永远量不到——
// 而模型菜单那颗项**不是 button**（`menu.querySelectorAll('button')` 交空），只能靠真按键判。
// 在册键名（⛔ 加一整张键盘表，只放本轮要用的这几颗）：
const KEY_CODES = {
  Tab: ['Tab', 9], Enter: ['Enter', 13], Escape: ['Escape', 27], Backspace: ['Backspace', 8], Home: ['Home', 36],
  ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39],
  Space: [' ', 32], F6: ['F6', 117],
  F4: ['F4', 115],   // R613：SearchView 命中步进键（onListKey 认 F4/Shift+F4——16 号档 P3 在册导航）
  Comma: [',', 188],   // R589：设置面真入口 `Mod+,`（VK_OEM_COMMA＝188）——⛔ 拿「API 配置」那颗当设置门
};
async function pressNamed(browser, name, modifiers = 0) {
  const hit = KEY_CODES[name];
  if (!hit) throw new Error(`台架⛔ 认识这颗键名：${name}（在册＝${Object.keys(KEY_CODES).join('/')}）`);
  await pressKey(browser, hit[0], name, hit[1], modifiers);
}
// 焦点读数：谁拿到焦点、在不在面板内、元素自己怎么说（aria／dataset／tabindex）。
const FOCUS_EXPR = `(() => { const a = document.activeElement; if (!a) return { tag: 'NULL' };
  const r = a.getBoundingClientRect();
  return { tag: a.tagName, cls: String(a.className || '').slice(0, 40),
    ds: Object.keys(a.dataset).map((k) => k + '=' + a.dataset[k]).join('|').slice(0, 60),
    aria: a.getAttribute('aria-label'), role: a.getAttribute('role'), tabindex: a.getAttribute('tabindex'),
    text: String(a.innerText || a.value || '').replace(/\\s+/g, ' ').slice(0, 26),
    geo: [r.x | 0, r.y | 0, r.width | 0, r.height | 0],
    inPanel: !!(a.closest && a.closest('[data-workbench-ai-panel]')) }; })()`;
async function tabWalk(browser, times) {
  const chain = [];
  for (let i = 0; i < times; i += 1) {
    await pressNamed(browser, 'Tab');
    chain.push(await browser.evalExpr(FOCUS_EXPR));
  }
  return chain;
}

async function waitIdle(browser, timeout = 240000, minAssistant = 0) {
  let previous = '';
  return waitFor('本轮收尾', async () => {
    const state = await browser.evalExpr(READ_EXPR);
    const running = (state.tools || []).some((tool) => tool.state === 'running');
    const ok = !state.busy && !running && state.messages.assistant >= minAssistant && (state.stopped || state.composer.present);
    if (!ok) { previous = ''; return null; }
    const signature = JSON.stringify({ busy: state.busy, stopped: state.stopped, assistant: state.messages.assistant, tools: state.tools.map((t) => [t.name, t.state]) });
    if (signature === previous) return state;
    previous = signature;
    return null;
  }, timeout, 700);
}

// ── host：常驻伺服 dist ＋ 养 exe ＋ 记录页面异常 ────────────────────────────
async function hostMode(argv) {
  const projectRoot = arg(argv, '--root') || DEFAULT_PROJECT;
  const dist = arg(argv, '--dist') || DEFAULT_DIST;
  const runId = `p101-${Date.now().toString(36)}-${process.pid.toString(36)}`;
  const work = fs.mkdtempSync(path.join(TMP, 'vv-p101-'));
  const profile = path.join(work, 'webview2-profile');
  fs.mkdirSync(profile, { recursive: true });
  const errLog = path.join(work, 'page-events.jsonl');
  // R580 台架自修（P0 立案那刻吃过亏）：旧形只在**真收到页面事件时**才 appendFileSync ⇒
  // 「档不存在」与「零事件」在磁盘上长得一模一样，查死亡现场时 `Test-Path` False＝证据盲区。
  // 起手先建档并落一颗基准行（此后 appendFileSync 用 'a' 照旧追加）。
  try { fs.writeFileSync(errLog, JSON.stringify({ t: Date.now(), kind: 'bench-up', runId, projectRoot }) + '\n'); } catch { /* 建不成照旧跑，⛔ 因台架挡产品 */ }
  const appLog = path.join(work, 'app-stdio.log');
  const appOut = fs.openSync(appLog, 'a');
  const cdpPort = await freePort();
  const proxyPort = await freePort();

  const proxy = http.createServer((req, res) => serveDist(dist, req, res));
  await new Promise((resolve, reject) => { proxy.once('error', reject); proxy.listen(proxyPort, '127.0.0.1', resolve); });

  const env = {};
  for (const key of ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'PATH', 'PATHEXT', 'ComSpec', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  const opencodeHome = path.join(work, 'opencode-home');
  const tempHome = path.join(work, 'tmp');
  fs.mkdirSync(tempHome, { recursive: true });
  Object.assign(env, {
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdpPort} --proxy-server=127.0.0.1:${proxyPort} --proxy-bypass-list=<-loopback>`,
    VV_OPENCODE_BIN: OC_BIN,
    VV_NODE: process.execPath,
    VV_MCP_NONCE: runId.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40),
    TEMP: tempHome,
    TMP: tempHome,
    XDG_CONFIG_HOME: path.join(opencodeHome, 'config'),
    XDG_DATA_HOME: path.join(opencodeHome, 'data'),
    XDG_CACHE_HOME: path.join(opencodeHome, 'cache'),
    XDG_STATE_HOME: path.join(opencodeHome, 'state'),
    OPENCODE_TEST_HOME: opencodeHome,
    OPENCODE_TEST_MANAGED_CONFIG_DIR: path.join(opencodeHome, 'managed'),
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
  });
  // 排障通道：VV_OC_DEBUG 由调用方显式带上（sidecar 原始事件与坏帧进 stderr＝进 app-stdio.log）。
  for (const dbg of ['VV_OC_DEBUG', 'VV_OPENCODE_MODEL']) {
    if (process.env[dbg]) env[dbg] = process.env[dbg];
  }
  const proc = spawn(EXE, [], { cwd: projectRoot, env, stdio: ['ignore', appOut, appOut], windowsHide: false });
  let exeExit = null;
  // R581（P0 取证）：旧形把退场码只存 host 内存，而 host 是 `stdio:'ignore'` 的脱管进程 ⇒ 拿到就扔；
  // 加上 `down` 成功即删 work ⇒ 现场二次归零。现往 work 外落一颗永久台账（.tmpbuild/p101-exits.jsonl）。
  const exitLedger = path.join(ROOT, '.tmpbuild', 'p101-exits.jsonl');
  const recordExit = (payload) => {
    exeExit = `code=${payload.code} signal=${payload.signal || ''}`;
    try { fs.appendFileSync(errLog, JSON.stringify({ t: Date.now(), kind: 'exe-exit', ...payload }) + '\n'); } catch { /* 档可能已随 down 走 */ }
    try { fs.appendFileSync(exitLedger, JSON.stringify({ t: Date.now(), runId, work, exePid: proc.pid, ...payload }) + '\n'); } catch { /* 台账建不成也不挡收尾 */ }
  };
  proc.once('error', (error) => { recordExit({ code: null, signal: null, spawnError: String(error.message || error) }); });
  proc.once('exit', (code, signal) => recordExit({ code, signal: signal || '' }));

  const state = { runId, work, profile, appLog, cdpPort, proxyPort, exePid: proc.pid, hostPid: process.pid, projectRoot, dist, startedAt: Date.now(), errLog };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));

  const onFatal = async (why) => {
    try { fs.appendFileSync(errLog, JSON.stringify({ t: Date.now(), kind: 'host', why: clip(why, 400) }) + '\n'); } catch { /* 收尾 */ }
    await teardown(state, proxy, proc);
    fs.rmSync(STATE, { force: true });
    process.exit(0);
  };
  process.on('SIGTERM', () => onFatal('SIGTERM'));

  try {
    const target = await findAppTarget(cdpPort, 150000);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const browser = new Cdp(ws);
    await browser.open();
    await browser.send('Runtime.enable').catch(() => {});
    await browser.send('Page.enable').catch(() => {});
    browser.listeners.push((message) => {
      try {
        if (message.method === 'Runtime.exceptionThrown') {
          const d = message.params.exceptionDetails || {};
          fs.appendFileSync(errLog, JSON.stringify({ t: Date.now(), kind: 'exception', text: clip(d.exception?.description || d.text, 900) }) + '\n');
        } else if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
          const text = (message.params.args || []).map((a) => a.value ?? a.description ?? a.unserializableValue ?? '').join(' ');
          fs.appendFileSync(errLog, JSON.stringify({ t: Date.now(), kind: message.params.type, text: clip(text, 700) }) + '\n');
        }
      } catch { /* 记录器不打断主链 */ }
    });
    await waitFor('工作台活动栏', () => browser.evalExpr('!!document.querySelector("[data-workbench-toggle-search]")'), 120000, 800);
    await waitForNativeWebViewGeometry({ send: (method, params) => browser.send(method, params), evalExpr: (expression) => browser.evalExpr(expression), waitFor, sleep }, 'P101 启动原生/WebView 几何同步');
    if (!await browser.evalExpr(`!!document.querySelector(${JSON.stringify(SEL.panel)})`)) {
      await realClick(browser, SEL.aux, 40000).catch(() => {});
    }
    ws.addEventListener('close', () => { if (exeExit !== null) onFatal(`exe 退出 ${exeExit}`); });
  } catch (error) {
    await onFatal(`起屏失败：${error.message || error}`);
    return;
  }

  const timer = setInterval(() => { if (exeExit !== null) { clearInterval(timer); onFatal(`exe 退出 ${exeExit}`); } }, 2000);
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function serveDist(dist, req, res) {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/app.html';
    const file = path.resolve(dist, `.${pathname}`);
    const relative = path.relative(dist, file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) { res.writeHead(404); res.end('404'); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch { res.writeHead(400); res.end('bad request'); }
}

async function portListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (v) => { socket.destroy(); resolve(v); };
    socket.once('connect', () => done(true)); socket.once('error', () => done(false)); socket.setTimeout(1000, () => done(false));
  });
}

async function teardown(state, proxy, proc) {
  try {
    if (proc?.pid) execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { windowsHide: true, stdio: 'ignore' });
  } catch { /* 已退 */ }
  await sleep(1200);
  try { proxy?.closeAllConnections?.(); proxy?.close(() => {}); } catch { /* 已关 */ }
  if (state?.work) { try { fs.rmSync(state.work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 残留留给下次 */ } }
}

// ── 客户端命令 ─────────────────────────────────────────────────────────────
async function up(argv, { owned = false } = {}) {
  if (fs.existsSync(STATE)) {
    const old = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    if (old.exePid && pidAlive(old.exePid)) throw new Error(`已有起屏实例（exe ${old.exePid}）——先 down`);
    fs.rmSync(STATE, { force: true });
  }
  // R581：host 的 stderr 落盘（旧形 `stdio:'ignore'`＝host 自己报什么永远看不见，本段两轮诊断因此绕远）。
  // owned＝solo 形状：host 作**亲生子**随本条命令同生同死（整场量测待在同一条命令里）；
  // 非 owned 仍走脱管——⚠ 本批一度把这颗换成 `Start-Process`（怀疑脱管被连树收走），
  // 真凶查明是我的 90s 总闸吃到 `host`（见 CHANGELOG [R581]）⇒ 那颗基于错误假设的改动撤回，
  // 只保留 stderr 落盘这件确实有用的事。
  const errSink = path.join(ROOT, '.tmpbuild', 'p101-host-stderr.log');
  let errFd = -1;
  try { errFd = fs.openSync(errSink, 'a'); } catch { /* 落不成＝退回旧形的看不见，⛔ 因台架挡起屏 */ }
  const child = spawn(process.execPath, [__filename, 'host', ...argv],
    { detached: !owned, stdio: errFd >= 0 ? ['ignore', errFd, errFd] : 'ignore' });
  if (!owned) child.unref();
  const hostPid = child.pid;
  if (errFd >= 0) { try { fs.closeSync(errFd); } catch { /* 子进程已带自己的句柄 */ } }
  if (!hostPid) throw new Error(`host 起不来（没拿到 PID，详见 ${errSink}）`);
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    if (fs.existsSync(STATE)) {
      const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
      if (live.cdpPort && await portListening(live.cdpPort)) {
        await sleep(1500);
        const { browser } = await connect();
        const status = await browser.evalExpr(STATUS_EXPR);
        const state = await browser.evalExpr(READ_EXPR);
        out({ up: true, hostPid, cdpPort: live.cdpPort, work: live.work, status, ui: { backend: state.backend, modelText: state.modelText, busy: state.busy, panelVisible: state.panelVisible, tools: state.tools.length, canvases: state.canvases.map((c) => ({ elements: c.elements, links: c.links })) } });
        browser.ws.close();
        return child;
      }
    }
    await sleep(1000);
  }
  throw new Error('起屏超时（180 秒内 CDP 口未监听）');
}

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error?.code !== 'ESRCH'; }
}

// R581 solo＝**整场真窗量测待在同一条命令里**（起屏 → 剧本若干步 → 收尾），host 作亲生子随命令同活。
// 立案依据（本段三发实测全同形）：脱管形状的 host 与它的 exe 在「起屏 CLI 退场后约 60-70s」落在
// **同一 100ms 拍**一起消失——node 的 child 'exit' 回调没跑、onFatal 一行没落、STATE 原封、无 WER。
// 宿主进程是被外部连树收的（产品码没有能力杀我的 node 进程）⇒ R580 那颗「opencode 臂带走整窗」
// 的 P0 按环境口径重判：真窗只要跨命令静置就会没，与臂无关（见 CHANGELOG [R581]）。
// 用法：node tests/p101-ai-closure-real-gate.cjs solo --script <剧本.json> [--root <path>]
async function solo(argv) {
  const script = arg(argv, '--script');
  if (!script) throw new Error('solo 需要 --script <剧本.json>');
  const file = path.resolve(ROOT, script);
  if (!fs.existsSync(file)) throw new Error(`solo 缺剧本：${file}`);
  const rest = argv.filter((a, i) => a !== '--script' && argv[i - 1] !== '--script');
  const t0 = Date.now();
  const hostChild = await up(rest, { owned: true });
  try {
    await runScript([script]);
  } finally {
    out({ solo: true, script: file, elapsedMs: Date.now() - t0 });
    // R581：--keep＝收尾不 down（down 会连工作目录一起删＝日志现场二次归零），留给下一发读档。
    if (argv.includes('--keep')) {
      hostChild.unref();
      out({ keep: true, hostPid: hostChild.pid, note: '工作目录与 host/exe 保留，读完记得 down' });
    } else await down();
  }
}

async function down() {
  if (!fs.existsSync(STATE)) { out({ down: '无起屏实例' }); return; }
  const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  // R579 台架自修（真咬到两处）：旧形只跑 taskkill 且⛔ 验落定——实测一次 down 之后
  // target/debug/verilog-visualizer.exe 照活（挡住 cargo 链接＝os error 5「拒绝访问」），
  // 而 STATE 与工作目录已被删：孤儿进程既无主可寻、日志证据也一起没了（本段「exe 神秘退出」
  // 查不到底的直接原因之一）。修＝kill 后必验；taskkill 不通再走 TerminateProcess；
  // 只要还有一颗活着，⛔ 删 STATE／⛔ 删工作目录（留档让用户与下一枪都能收）。
  const survivors = [];
  for (const pid of [state.exePid, state.hostPid]) {
    if (!pid || !pidAlive(pid)) continue;
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' }); } catch { /* 见下兜底 */ }
    await sleep(500);
    if (pidAlive(pid)) { try { process.kill(pid); } catch { /* 已退 */ } }
    if (pidAlive(pid)) survivors.push(pid);
  }
  await sleep(1200);
  if (survivors.length) { out({ down: false, alive: survivors, note: 'taskkill 与 TerminateProcess 都没杀净——STATE 与工作目录照留，⛔ 造无主孤儿', work: state.work }); return; }
  if (state.work) { try { fs.rmSync(state.work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 残留 */ } }
  fs.rmSync(STATE, { force: true });
  out({ down: true, exeAlive: pidAlive(state.exePid), work: state.work });
}

async function status() {
  const { browser } = await connect();
  out(await browser.evalExpr(STATUS_EXPR));
  browser.ws.close();
}

async function state() {
  const { browser } = await connect();
  out(await browser.evalExpr(READ_EXPR));
  browser.ws.close();
}

async function turn(argv) {
  const target = argv.find((a) => !a.startsWith('--')) || '';
  const timeout = Number(arg(argv, '--timeout') || 420000);
  const file = target.startsWith('@') ? path.resolve(ROOT, target.slice(1)) : null;
  const text = (file ? fs.readFileSync(file, 'utf8') : target).replace(/^﻿/, '').trim();
  if (!text) throw new Error('turn 需要文本或 @文件');
  const { browser } = await connect();
  const before = await browser.evalExpr(READ_EXPR);
  if (before.busy) throw new Error('发送前仍有在途任务');
  if (before.approvals.some((a) => a.visible && a.buttons.some((b) => b.visible && !b.disabled))) throw new Error('发送前仍有待决审批卡');
  await realClick(browser, SEL.input, 20000);
  await pressKey(browser, 'a', 'KeyA', 65, 2);
  await browser.send('Input.insertText', { text });
  const composer = await browser.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(SEL.input)}); return { focused: document.activeElement === el, ok: el && String(el.value) === ${JSON.stringify(text)} }; })()`);
  if (!composer.focused || !composer.ok) throw new Error('真键盘输入未逐字落进 composer');
  await realClick(browser, SEL.send, 20000);
  const sentAt = Date.now();
  const started = await waitFor('出现真实运行/工具/审批反馈', async () => {
    const s = await browser.evalExpr(READ_EXPR);
    return s.busy || s.tools.length > before.tools.length || s.approvals.length > 0 ? s : null;
  }, 90000, 400).catch(() => null);
  const finished = started ? await waitIdle(browser, timeout, before.messages.assistant + 1).catch((error) => ({ timeout: clip(error.message, 200) })) : null;
  const final = finished && !finished.timeout ? finished : await browser.evalExpr(READ_EXPR);
  out({
    sentAt: new Date(sentAt).toISOString(), elapsedMs: Date.now() - sentAt,
    timedOut: !!finished?.timeout, busy: final.busy,
    newTools: final.tools.slice(before.tools.length).map((t) => ({ name: t.name, state: t.state, output: t.output.slice(0, 700), text: t.text.slice(0, 300) })),
    approvals: final.approvals.map((a) => ({ id: a.id, state: a.state, visible: a.visible, buttons: a.buttons.map((b) => `${b.value}${b.disabled ? '(disabled)' : ''}`).join('|'), text: a.text.slice(0, 500) })),
    assistantTail: final.messages.tail, notices: final.notices,
    canvases: final.canvases.map((c) => ({ elements: c.elements, links: c.links, labels: c.labels.slice(0, 20) })),
    sandbox: final.sandbox, fileTree: final.fileTree,
  });
  browser.ws.close();
}

async function runScript(argv) {
  const file = path.resolve(ROOT, argv.find((a) => !a.startsWith('--')) || '');
  const script = JSON.parse(fs.readFileSync(file, 'utf8'));
  const results = [];
  for (const step of script) {
    const args = ['turn'];
    if (step.file) args.push(`@${step.file}`);
    else args.push(step.text);
    if (step.timeout) args.push('--timeout', String(step.timeout));
    const t0 = Date.now();
    let browser = null;
    try {
      // 复用 turn 的连线：直接读文本再走同一套真输入。
      const text = step.file ? fs.readFileSync(path.resolve(ROOT, step.file), 'utf8').trim() : step.text;
      ({ browser } = await connect());
      // R577 剧本步三形：click＝真点一颗选择器；approve＝等浮现的审批浮卡再真点它那颗钮；
      // 其余＝发消息走一轮。审批这一支是闭环压测的必需段（⛔ 调内部放行入口，那量的不是用户路径）。
      if (step.sleep) {
        // 驻留（真机压测必需）：审批浮卡要等人，等的是**真秒**——⛔ 靠"马上点"绕过超时这一维。
        await sleep(step.sleep);
        browser.ws.close();
        results.push({ label: step.label, kind: 'sleep', ms: step.sleep, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      // R581 剧本步两形（solo 用）：eval＝现读一段表达式；shot＝落一张全屏图。
      // 起因＝真窗量测的「一轮＋若干次量测」必须待在同一条命令里（见下方 solo 的注释），
      // 而旧剧本只有 turn/click/approve/sleep，量完还得回前台再开一条命令——那条命令的窗 already 被收了。
      // R581 剧本步 watch＝带时间轴的存活取样（P0 那颗「静置后页面目标没了」必须靠时间轴定性：
      // 页面目标先没＝窗口/渲染面先死；exe 先没＝进程自己退。⛔ 用外部探针——外部探针自己也会被收树，
      // 量到的「同一拍一起没」分辨不了谁先谁后（本段就是这么绕了一圈）。
      if (step.watch) {
        const st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
        const rows = [];
        const endAt = Date.now() + step.watch;
        while (Date.now() < endAt) {
          let pages = -1;
          let urls = [];
          try {
            const list = await (await fetch(`http://127.0.0.1:${st.cdpPort}/json/list`)).json();
            urls = list.filter((x) => x.type === 'page').map((x) => String(x.url).slice(-24));
            pages = urls.length;
          } catch { pages = 0; }
          const ex = pidAlive(st.exePid);
          rows.push({ dt: Date.now() - t0, exe: ex, pages, urls });
          if (!ex) break;
          await sleep(step.every || 2000);
        }
        browser.ws.close();
        const firstLoss = rows.findIndex((r, i) => i > 0 && r.pages < rows[i - 1].pages);
        results.push({ label: step.label, kind: 'watch', samples: rows.length, targetLostAtMs: firstLoss >= 0 ? rows[firstLoss].dt : null, exeDiedAtMs: rows.at(-1) && !rows.at(-1).exe ? rows.at(-1).dt : null, tail: rows.slice(-4) });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.metrics !== undefined) {
        // R589（头注 12）：视口尺——窄盒／矮盒两形此前从没量过（真窗只起 1920×1152 一形）。
        const VIEW_EXPR = `(() => { const cb = document.querySelector('.ide-panel-host');
          return { iw: innerWidth, ih: innerHeight, dpr: Math.round(devicePixelRatio * 100) / 100,
            cb: cb ? [Math.round(cb.getBoundingClientRect().x), Math.round(cb.getBoundingClientRect().y), Math.round(cb.getBoundingClientRect().width), Math.round(cb.getBoundingClientRect().height)] : null,
            canScroll: cb ? cb.scrollWidth - cb.clientWidth : -1 }; })()`;
        let merr = null;
        let tried = [];
        let nativeSurface = null;
        const before = await browser.evalExpr(`({ iw: innerWidth, ih: innerHeight })`);
        const want = String(step.metrics).trim();
        // ⚠ 条件⛔ 写成 `!Number(step.metrics)`——'1180x760' 转 NaN 为假 ⇒ 反走 clear 分支，R589 第一发
        // 就是这么"量到了 1920×1199"还全绿（`via:[]` 现场）。按字面分形状，不靠 Number 猜。
        try {
          if (want === '0' || want === 'clear') {
            await browser.send('Emulation.clearDeviceMetricsOverride', {});
            tried.push('Emulation.clearDeviceMetricsOverride');
            await sleep(500);
            nativeSurface = (await waitForNativeWebViewGeometry({ send: (method, params) => browser.send(method, params), evalExpr: (expression) => browser.evalExpr(expression), waitFor, sleep }, `${step.label} 还原原生/WebView 几何`)).surface;
          } else {
            const [mw, mh] = want.split('x').map((n) => Number(n));
            if (!mw || !mh) throw new Error(`metrics 形状应为 '<W>x<H>' 或 0，收到 ${step.metrics}`);
            // 第一腿：视口覆写。⚠ WebView2 实测**吃了调用不改 innerWidth**（R589 第一发：请求 1180×760，
            // 回包 iw 仍 1920）——所以必须回读比数，⛔ 拿「没报错」当「量到了」。
            await browser.send('Emulation.setDeviceMetricsOverride', { width: mw, height: mh, deviceScaleFactor: 1, mobile: false });
            tried.push('Emulation.setDeviceMetricsOverride');
            await sleep(500);
            const mid = await browser.evalExpr(`({ iw: innerWidth, ih: innerHeight })`);
            if (Math.abs(mid.iw - mw) > 8) {
              // 第二腿：先清视口模拟、用 Tauri 命令退出全屏/最大化，再动普通窗框。
              // ⛔ 直接在最大化窗上 setWindowBounds：那会把原生窗留在全屏而 WebView 缩成左上角。
              await browser.send('Emulation.clearDeviceMetricsOverride', {});
              tried.push('Emulation.clearDeviceMetricsOverride');
              await sleep(300);
              const nativeWindow = { send: (method, params) => browser.send(method, params), evalExpr: (expression) => browser.evalExpr(expression), waitFor, sleep };
              await restoreNormalWindow(nativeWindow, `${step.label} 真窗`);
              const framed = await setNormalWindowBounds(nativeWindow, {
                width: Math.max(640, mw), height: Math.max(480, mh),
              }, `${step.label} ${mw}×${mh}`);
              nativeSurface = framed.surface;
              tried.push('_nativeWindow.setNormalWindowBounds');
              await sleep(500);
            }
            step.__want = [mw, mh];
          }
        } catch (e) { merr = String(e && e.message || e); }
        await sleep(step.settle || 700);
        const view = merr ? null : await browser.evalExpr(VIEW_EXPR);
        results.push({ label: step.label, kind: 'metrics', metrics: step.metrics, error: merr, via: tried, before, view, nativeSurface });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        if (merr) throw new Error(`视口尺没落地（${step.label}）：${merr}——⛔ 拿没量的形当量过`);
        if (step.__want && view) {
          const [mw, mh] = step.__want;
          if (Math.abs(view.iw - mw) > 12) {
            throw new Error(`视口尺未生效（${step.label}）：要 ${mw}×${mh}，实测 iw=${view.iw} ih=${view.ih}（走过 ${tried.join('→') || '无'}）`
              + '——窄盒/矮盒那一形**仍未量到**，⛔ 把这条读数当成量过了');
          }
        }
        continue;
      }
      if (step.key) {
        await pressNamed(browser, step.key, Number(step.mods || 0));
        const focus = await browser.evalExpr(FOCUS_EXPR);
        browser.ws.close();
        results.push({ label: step.label, kind: 'key', key: step.key, focus, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.tabwalk) {
        const chain = await tabWalk(browser, Number(step.tabwalk));
        browser.ws.close();
        results.push({ label: step.label, kind: 'tabwalk', chain, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.config) {
        browser.ws.close();
        const args = [];
        for (const [field, flag] of [['provider', '--provider'], ['baseUrl', '--base-url'], ['model', '--model'], ['keyFromEnv', '--key-from-env']]) {
          if (step.config[field]) args.push(flag, String(step.config[field]));
        }
        await setconfig(args);
        results.push({ label: step.label, kind: 'config', provider: step.config.provider || '', baseUrl: step.config.baseUrl || '', model: step.config.model || '', keyFromEnv: step.config.keyFromEnv || '', elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.state) {
        const value = await browser.evalExpr(READ_EXPR);
        browser.ws.close();
        results.push({ label: step.label, kind: 'state', value, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.errors) {
        browser.ws.close();
        const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
        const lines = fs.existsSync(live.errLog) ? fs.readFileSync(live.errLog, 'utf8').split(/\r?\n/).filter(Boolean).slice(-Number(step.errors === true ? 40 : step.errors) || 40) : [];
        results.push({ label: step.label, kind: 'errors', count: lines.length, lines: lines.map((line) => { try { return JSON.parse(line); } catch { return { raw: line.slice(-4000) }; } }), elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.audit) {
        browser.ws.close();
        const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
        const dir = path.join(live.projectRoot, '.vv', 'audit');
        const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => /^trace-.*\.jsonl$/.test(name)).sort() : [];
        const lines = files.flatMap((name) => fs.readFileSync(path.join(dir, name), 'utf8').split(/\r?\n/).filter(Boolean).slice(-500).map((line) => {
          try { return { file: name, ...JSON.parse(line) }; } catch { return { file: name, raw: line.slice(-4000) }; }
        }));
        results.push({ label: step.label, kind: 'audit', files, count: lines.length, lines, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.logs) {
        browser.ws.close();
        const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
        const tail = Number(step.logs === true ? 40 : step.logs) || 40;
        const lines = fs.existsSync(live.appLog) ? fs.readFileSync(live.appLog, 'utf8').split(/\r?\n/).filter(Boolean).slice(-tail).map((line) => line.slice(-4000)) : [];
        results.push({ label: step.label, kind: 'logs', count: lines.length, lines, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.eval) {
        const value = await browser.evalExpr(step.eval);
        browser.ws.close();
        results.push({ label: step.label, kind: 'eval', value, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.shot) {
        const image = await browser.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.resolve(ROOT, step.shot), Buffer.from(image.data, 'base64'));
        browser.ws.close();
        results.push({ label: step.label, kind: 'shot', file: step.shot, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.clickText) {
        // R587：真点浮层菜单项（按文本，⛔ nth-of-type 赌位置／⛔ 合成 click）——落不下去就抛错。
        const got = await clickText(browser, step.clickText, step.within || 'body');
        await sleep(step.settle || 500);
        const after = step.read ? await browser.evalExpr(step.read) : null;
        browser.ws.close();
        results.push({ label: step.label, kind: 'clickText', text: got.text, rect: got.rect, at: [Math.round(got.x), Math.round(got.y)], after, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.rclick) {
        // R587：真右键一发（按下与抬起**同点**）——沙盒画布那颗右键身兼两职（右拖＝平移、原位＝弹菜单），
        // 旧台架只有左键＝这一维量不到。anchor='right'＋dx＝贴右缘内缩 dx 像素（用户报的正是画布**右侧**）。
        const box = await rightClickSelector(browser, step.rclick, { dx: Number(step.dx || 0), dy: Number(step.dy || 0), anchor: step.anchor || 'center' });
        await sleep(step.settle || 600);
        const after = step.read ? await browser.evalExpr(step.read) : null;
        browser.ws.close();
        results.push({ label: step.label, kind: 'rclick', selector: step.rclick, at: box, after, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.click) {
        await realClick(browser, step.click, 20000);
        await sleep(step.settle || 600);
        browser.ws.close();
        results.push({ label: step.label, kind: 'click', selector: step.click, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.approve) {
        const picked = await waitAndClickApproval(browser, step.pick, step.timeout || 150000, step.inspect);
        browser.ws.close();
        results.push({ label: step.label, kind: 'approve', elapsedMs: Date.now() - t0, ...picked });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      const before = await browser.evalExpr(READ_EXPR);
      await realClick(browser, SEL.input, 20000);
      await pressKey(browser, 'a', 'KeyA', 65, 2);
      await browser.send('Input.insertText', { text });
      await realClick(browser, SEL.send, 20000);
      // R577：审批卡是在轮**进行中**浮出来的（模型调到要点头的工具那一刻）。剧本旧形只能"轮结束后
      // 再点"，于是 F 臂第一跑量出来的是「卡挂着没人点 → 壳的看门狗把轮判死」——看着像模型没干活，
      // 其实是台架没等人点头。autoApprove 起一发**独立 CDP 连接**的收割环，真点「允许」并逐颗入账
      // （⛔ 复用同一条连接并发 evalExpr：本包装按串行写；⛔ 调内部放行入口：那量的不是用户路径）。
      let mower = null;
      if (step.autoApprove) {
        const m = await connect();
        const clicks = [];
        let alive = true;
        const loop = (async () => {
          while (alive) {
            try {
              const got = await waitAndClickApproval(m.browser, step.approvePick || 'allow', 4000, step.inspect);
              if (got.approved) clicks.push({ at: new Date().toISOString(), value: got.clickedValue, card: got.approvalText, inspect: got.inspect });
            } catch { /* 连接抖动＝这一拍跳过，⛔ 将收割环弄死 */ }
            await sleep(1200);
          }
          return clicks;
        })();
        mower = { stop: async () => { alive = false; const r = await loop; try { m.browser.ws.close(); } catch { /* 已关 */ } return r; } };
      }
      const finished = await waitIdle(browser, step.timeout || 420000, before.messages.assistant + 1).catch((error) => ({ timeout: clip(error.message, 200) }));
      const mowed = mower ? await mower.stop() : [];
      const final = finished && !finished.timeout ? finished : await browser.evalExpr(READ_EXPR);
      results.push({ label: step.label, elapsedMs: Date.now() - t0, timedOut: !!finished?.timeout, busy: final.busy,
        autoApproved: mowed,
        newTools: final.tools.slice(before.tools.length).map((t) => `${t.name}:${t.state}`),
        approvalsPending: final.approvals.filter((a) => a.visible && a.buttons.some((b) => b.visible && !b.disabled)).map((a) => a.text.slice(0, 240)),
        assistantTail: final.messages.tail.slice(-1), canvases: final.canvases.map((c) => ({ elements: c.elements, links: c.links })), sandbox: final.sandbox });
      browser.ws.close();
    } catch (error) {
      results.push({ label: step.label, error: clip(error.message || error, 400) });
      try { browser?.ws.close(); } catch { /* 已关 */ }
    }
    console.log(JSON.stringify(sanitizeValue(results.at(-1))));
  }
  fs.writeFileSync(path.join(TMP, `p101-run-${Date.now().toString(36)}.json`), JSON.stringify(sanitizeValue(results), null, 2));
}

/// 等审批浮卡**浮现**（⛔ 不等就点＝抢在渲染前，量到的是空气），再按 DOM 上真有的那颗钮的
/// `data-vv-approval-btn` 值定位真点。pick 可给按钮值（如 once/session/deny）或文案子串。
async function waitAndClickApproval(browser, pick, timeoutMs, inspectExpr) {
  const deadline = Date.now() + timeoutMs;
  let card = null;
  while (Date.now() < deadline) {
    const st = await browser.evalExpr(READ_EXPR);
    card = (st.approvals || []).find((a) => a.visible && (a.buttons || []).some((b) => b.visible && !b.disabled)) || null;
    if (card) break;
    await sleep(700);
  }
  if (!card) return { approved: false, why: '审批浮卡在预算内没浮现' };
  // R581 点前先量（inspectExpr＝接受浮卡元素的函数表达式）：DiffReviewCard 只挂在**待批那一会儿**
  // 的浮卡上（AIPanel:730 `diffReview={hasDiff ? …}`），点完即收——R580 那发拿 autoApprove 秒点后
  // 才去量，量到的是空场（`cards:[]`）＝我的时机错，⛔ 缺陷。
  let inspect = null;
  if (inspectExpr) {
    const sel = `[data-vv-approval="${card.id}"]`;
    try {
      inspect = await browser.evalExpr(`(()=>{const c=document.querySelector(${JSON.stringify(sel)});return (${inspectExpr})(c)})()`);
    } catch (error) { inspect = { inspectError: clip(error.message || error, 200) }; }
  }
  const live = card.buttons.filter((b) => b.visible && !b.disabled);
  const want = pick
    ? live.find((b) => b.value === pick || (b.text || '').includes(pick))
    : live[0];
  if (!want) return { approved: false, why: `浮卡在但没有匹配「${pick}」的可用按钮`, buttons: live.map((b) => `${b.value}/${b.text}`), inspect };
  const sel = `[data-vv-approval="${card.id}"] [data-vv-approval-btn="${want.value}"]`;
  await realClick(browser, sel, 20000);
  return { approved: true, cardState: card.state, clickedValue: want.value, clickedText: want.text,
    buttons: live.map((b) => `${b.value}/${b.text}`), approvalText: card.text.slice(0, 200), inspect };
}

// 现场换真模型连接：真键盘填 API 配置对话（provider 保持 custom）。
// 密钥来源＝本进程 env 名（⛔ 命令行传原文、⛔ 打印、⛔ 落盘）；留空＝不动已存的 key。
// 原生 select 用真点击聚焦、真方向键导航；WebView2 弹出项不保证进入 UIA ListItem 树，
// 全桌面 UIA 扫描既慢又漏，方向键则始终走原生控件的键盘路径。
async function pickNative(browser, selectSelector, optionText) {
  const position = await browser.evalExpr(`(() => {
    const s = document.querySelector(${JSON.stringify(selectSelector)});
    if (!s) return null;
    const target = [...s.options].findIndex((o) => String(o.text || '').includes(${JSON.stringify(optionText)}));
    return target < 0 ? null : { current: s.selectedIndex, target };
  })()`);
  if (!position) throw new Error(`原生下拉没有选项 ${optionText}`);
  await realClick(browser, selectSelector, 20000);
  await pressNamed(browser, 'Home');
  for (let i = 0; i < position.target; i++) await pressNamed(browser, 'ArrowDown');
  await pressNamed(browser, 'Tab');
}

async function setconfig(argv) {
  const baseUrl = arg(argv, '--base-url') || '';
  const model = arg(argv, '--model') || '';
  const providerPick = arg(argv, '--provider') || '';
  const keyEnv = arg(argv, '--key-from-env') || '';
  const secret = keyEnv ? String(process.env[keyEnv] ?? '').trim() : '';
  if (keyEnv && !secret) throw new Error(`env ${keyEnv} 里没有密钥值`);
  const { browser } = await connect();
  try {
    if (!await browser.evalExpr(`!!document.querySelector('[data-workbench-ai-connection-model]')`)) {
    await realClick(browser, '[data-workbench-ai-config-toggle]', 20000);
    await waitFor('API 配置对话', () => browser.evalExpr(`!!document.querySelector('[data-workbench-ai-connection-model]')`), 15000, 200);
  }
  const fill = async (selector, value) => {
    await realClick(browser, selector, 20000);
    await pressKey(browser, 'a', 'KeyA', 65, 2);          // Ctrl+A 选中旧值
    await pressKey(browser, 'Delete', 'Delete', 46);       // 真键盘删干净（留空＝清除语义）
    await browser.send('Input.insertText', { text: value });
    const got = await browser.evalExpr(`String(document.querySelector(${JSON.stringify(selector)})?.value ?? '')`);
    if (got !== value) throw new Error(`${selector} 真键盘回填不符（len=${got.length} vs ${value.length}）`);
  };
  if (providerPick) {
    const currentText = await browser.evalExpr(`(() => { const s = document.querySelector('[data-workbench-ai-connection-provider]'); return s ? String(s.options[s.selectedIndex]?.text || '') : ''; })()`);
    if (!currentText.includes(providerPick)) {
      await pickNative(browser, '[data-workbench-ai-connection-provider]', providerPick);
      await waitFor(`原生下拉切到 ${providerPick}`, () => browser.evalExpr(`(() => {
        const s = document.querySelector('[data-workbench-ai-connection-provider]');
        return s && String(s.options[s.selectedIndex]?.text || '').includes(${JSON.stringify(providerPick)}) ? true : null;
      })()`), 15000, 200);
    }
  }
  if (baseUrl) {
    await waitFor('自定义 baseUrl 输入框在场', () => browser.evalExpr(`!!document.querySelector('[data-workbench-ai-connection-baseurl]') ? true : null`), 10000, 200);
    await fill('[data-workbench-ai-connection-baseurl]', baseUrl);
  }
  if (model) await fill('[data-workbench-ai-connection-model]', model);
  if (secret) await fill('[data-workbench-ai-connection-apikey]', secret);
  await realClick(browser, '[data-workbench-ai-connection-save]', 20000);
  const after = await waitFor('真实宿主回读新连接', async () => {
    const s = await browser.evalExpr(STATUS_EXPR);
    const a = s?.data?.agent || {};
    const okModel = !model || a.model === `vv-custom/${model}`;
    const okUrl = !baseUrl || a.baseUrl === baseUrl;
    const okKey = !secret || a.apiKeyPresent === true;
    return okModel && okUrl && okKey ? s.data : null;
  }, 30000, 300);
  out({ saved: true, keyLengthUsed: secret.length, agent: after.agent, projectRoot: after.projectRoot });
  } finally {
    browser.ws.close();
  }
}

async function main() {
  const [cmd, ...argv] = process.argv.slice(2);
  // R579 台架自修（本段真咬到两次：一条 eval 页内抛 ReferenceError，CDP 那颗回包没影，
  // 前台白等 200–300s 才被系统挪进后台）：每条命令挂一颗**总闸**——到点交 error 并退，
  // ⛔ 让调用方无限等一颗不回包的命令。turn/run 自己有 --timeout（真模型轮要几分钟），
  // 闸设在它之上再加 60s 余量；拿不到就按 4 分钟封顶。
  const turnTimeoutIdx = argv.indexOf('--timeout');
  const turnTimeoutMs = turnTimeoutIdx >= 0 ? Number(argv[turnTimeoutIdx + 1]) || 0 : 0;
  const HARD_CAP_MS = Number(process.env.P101_HARD_CAP_MS || 0)
    // R581：`up` 内部本来就等到 180s 才判失败，旧形给它 90s 帽＝我的闸总比它自己先咬（假 rc=9）。
    // solo 是一整场（起屏＋多轮真模型＋量测＋收尾），另给 30 分钟帽——它按设计跑在受追踪的后台任务里。
    || (cmd === 'host' ? 0 : cmd === 'solo' ? 1_800_000 : cmd === 'up' ? 210_000 : (cmd === 'turn' || cmd === 'run') ? turnTimeoutMs + 60_000 : 90_000);
  // R581 真凶就在这颗闸的**适用范围**上：`host` 是整场会话的持有者，旧形照吃 90s 帽 ⇒ 每发起屏后
  // 90s host 自己 process.exit(9)；活窗随它的控制台一起收（CTRL_CLOSE → tauri 关窗 → 干净退出），
  // 于是量到「无 panic／无 WER／STATE 原封／node 的 exit 回调没跑／日志戛然而止」——R580 把它
  // 立案成「opencode 臂真轮带走整窗」的 P0，其实是台架自杀（真轮约 40s＋静置约 50s≈90s，
  // mock 臂 1s 回所以量在闸前＝假的分臂信号）。实测：静置那发在 dt=89.2s 整窗没（本轮⛔ 发轮）。
  // 现 host 明确豁免（0＝不封顶，⛔ 再造一颗新常量）。
  if (HARD_CAP_MS <= 0 && cmd !== 'host') throw new Error('总闸帽必须为正');
  const hardCap = HARD_CAP_MS > 0 ? setTimeout(() => {
    out({ error: `hard-cap ${HARD_CAP_MS}ms 到点：命令 ${cmd} 没交回包（⛔ 无限等）` });
    process.exit(9);
  }, HARD_CAP_MS) : null;
  hardCap?.unref?.();
  if (cmd === 'host') return hostMode(argv);
  if (cmd === 'up') return up(argv);
  if (cmd === 'solo') return solo(argv);
  if (cmd === 'down') return down();
  if (cmd === 'status') return status();
  if (cmd === 'state') return state();
  if (cmd === 'turn') return turn(argv);
  if (cmd === 'setconfig') return setconfig(argv);
  if (cmd === 'run') return runScript(argv);
  if (cmd === 'click') { const { browser } = await connect(); await realClick(browser, argv[0]); out({ clicked: argv[0] }); browser.ws.close(); return; }
  // R581 键盘面三颗子命令（⛔ 只靠 el.click() 判「可达」＝键盘用户走不到的面永远量不到）。
  if (cmd === 'focus') { const { browser } = await connect(); out(await browser.evalExpr(FOCUS_EXPR)); browser.ws.close(); return; }
  // type <选择器> <文本>＝真点聚焦再 Input.insertText（⛔ 页内 set value——那绕过 React onChange，量的不是用户路径）。
  if (cmd === 'type') {
    const { browser } = await connect();
    await realClick(browser, argv[0]);
    await browser.send('Input.insertText', { text: argv.slice(1).join(' ') });
    out({ typed: argv.slice(1).join(' '), focus: await browser.evalExpr(FOCUS_EXPR) });
    browser.ws.close(); return;
  }
  if (cmd === 'key') {
    const { browser } = await connect();
    await pressNamed(browser, argv[0], Number(arg(argv, '--mods') || 0));
    out({ key: argv[0], focus: await browser.evalExpr(FOCUS_EXPR) });
    browser.ws.close(); return;
  }
  if (cmd === 'tabwalk') {
    const { browser } = await connect();
    const chain = await tabWalk(browser, Number(argv[0] || 10));
    out({ tabwalk: Number(argv[0] || 10), chain });
    browser.ws.close(); return;
  }
  if (cmd === 'eval') { const { browser } = await connect(); out(await browser.evalExpr(argv.join(' '))); browser.ws.close(); return; }
  if (cmd === 'shot') {
    const { browser } = await connect();
    const image = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.resolve(ROOT, argv[0] || '.tmpbuild/p101-shot.png'), Buffer.from(image.data, 'base64'));
    out({ shot: argv[0] || '.tmpbuild/p101-shot.png' });
    browser.ws.close();
    return;
  }
  if (cmd === 'errors') {
    const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    const lines = fs.existsSync(state.errLog) ? fs.readFileSync(state.errLog, 'utf8').split(/\r?\n/).filter(Boolean).slice(-Number(argv[0] || 40)) : [];
    out({ errLog: state.errLog, count: lines.length, lines: lines.map((l) => JSON.parse(l)) });
    return;
  }
  if (cmd === 'alive' || cmd === 'logs') {
    const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    const tail = (file, n) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).slice(-n) : []);
    out({
      exePid: state.exePid, exeAlive: pidAlive(state.exePid),
      hostPid: state.hostPid, hostAlive: pidAlive(state.hostPid),
      cdpPort: state.cdpPort, cdpListening: await portListening(state.cdpPort),
      appLog: state.appLog, log: tail(state.appLog, Number(argv[0] || 30)),
      pageEvents: tail(state.errLog, Number(argv[0] || 30)),
    });
    return;
  }
  throw new Error(`未知命令：${cmd}`);
}

main().catch((error) => { console.error(`P101 ERROR ${clip(error.message || error, 900)}`); process.exitCode = 2; });
