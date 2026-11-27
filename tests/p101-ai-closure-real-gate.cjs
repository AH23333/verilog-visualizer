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
//
// ⚠ 两条口径（R580 用一颗 P0 的误读换来的，⛔ 再犯）：
//   1) 外层调用者（shell／agent 工具）的命令帽必须 **> --timeout + 90s**：到点收进程树会把
//      gate 拉起的活窗 exe 一起带走，读起来就像「产品自己死了」（3:32 那例正是这样）。
//   2) 反过来也⛔ 把「turn 在途时另开 eval/clk 抢 CDP」当死因——R580 全程不并发照崩，
//      那条腿只是让命令卡住（由本文件 HARD_CAP 总闸兜住），真因在产品侧（见 CHANGELOG R580）。

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector } = require('./_liveUi.cjs');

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
  model: '[data-workbench-ai-model]',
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
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{12,})\b/g, '[redacted]')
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

async function waitIdle(browser, timeout = 240000) {
  return waitFor('本轮收尾', async () => {
    const state = await browser.evalExpr(READ_EXPR);
    return !state.busy && (state.stopped || state.composer.present) ? state : null;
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
  Object.assign(env, {
    WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${cdpPort} --proxy-server=127.0.0.1:${proxyPort} --proxy-bypass-list=<-loopback>`,
    VV_OPENCODE_BIN: OC_BIN,
    VV_NODE: process.execPath,
    VV_MCP_NONCE: runId.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40),
  });
  // 排障通道：VV_OC_DEBUG 由调用方显式带上（sidecar 原始事件与坏帧进 stderr＝进 app-stdio.log）。
  for (const dbg of ['VV_OC_DEBUG', 'VV_OPENCODE_MODEL', 'OPENCODE_TEST_HOME']) {
    if (process.env[dbg]) env[dbg] = process.env[dbg];
  }
  const proc = spawn(EXE, [], { cwd: projectRoot, env, stdio: ['ignore', appOut, appOut], windowsHide: false });
  let exeExit = null;
  proc.once('error', (error) => { exeExit = String(error.message || error); });
  proc.once('exit', (code, signal) => { exeExit = `code=${code} signal=${signal || ''}`; });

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
async function up(argv) {
  if (fs.existsSync(STATE)) {
    const old = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    if (old.exePid && pidAlive(old.exePid)) throw new Error(`已有起屏实例（exe ${old.exePid}）——先 down`);
    fs.rmSync(STATE, { force: true });
  }
  const child = spawn(process.execPath, [__filename, 'host', ...argv], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    if (fs.existsSync(STATE)) {
      const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
      if (live.cdpPort && await portListening(live.cdpPort)) {
        await sleep(1500);
        const { browser } = await connect();
        const status = await browser.evalExpr(STATUS_EXPR);
        const state = await browser.evalExpr(READ_EXPR);
        out({ up: true, hostPid: child.pid, cdpPort: live.cdpPort, work: live.work, status, ui: { backend: state.backend, modelText: state.modelText, busy: state.busy, panelVisible: state.panelVisible, tools: state.tools.length, canvases: state.canvases.map((c) => ({ elements: c.elements, links: c.links })) } });
        browser.ws.close();
        return;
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
  const finished = started ? await waitIdle(browser, timeout).catch((error) => ({ timeout: clip(error.message, 200) })) : null;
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
    try {
      // 复用 turn 的连线：直接读文本再走同一套真输入。
      const text = step.file ? fs.readFileSync(path.resolve(ROOT, step.file), 'utf8').trim() : step.text;
      const { browser } = await connect();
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
      if (step.click) {
        await realClick(browser, step.click, 20000);
        await sleep(step.settle || 600);
        browser.ws.close();
        results.push({ label: step.label, kind: 'click', selector: step.click, elapsedMs: Date.now() - t0 });
        console.log(JSON.stringify(sanitizeValue(results.at(-1))));
        continue;
      }
      if (step.approve) {
        const picked = await waitAndClickApproval(browser, step.pick, step.timeout || 150000);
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
              const got = await waitAndClickApproval(m.browser, step.approvePick || 'allow', 4000);
              if (got.approved) clicks.push({ at: new Date().toISOString(), value: got.clickedValue, card: got.approvalText });
            } catch { /* 连接抖动＝这一拍跳过，⛔ 将收割环弄死 */ }
            await sleep(1200);
          }
          return clicks;
        })();
        mower = { stop: async () => { alive = false; const r = await loop; try { m.browser.ws.close(); } catch { /* 已关 */ } return r; } };
      }
      const finished = await waitIdle(browser, step.timeout || 420000).catch((error) => ({ timeout: clip(error.message, 200) }));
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
    }
    console.log(JSON.stringify(sanitizeValue(results.at(-1))));
  }
  fs.writeFileSync(path.join(TMP, `p101-run-${Date.now().toString(36)}.json`), JSON.stringify(sanitizeValue(results), null, 2));
}

/// 等审批浮卡**浮现**（⛔ 不等就点＝抢在渲染前，量到的是空气），再按 DOM 上真有的那颗钮的
/// `data-vv-approval-btn` 值定位真点。pick 可给按钮值（如 once/session/deny）或文案子串。
async function waitAndClickApproval(browser, pick, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let card = null;
  while (Date.now() < deadline) {
    const st = await browser.evalExpr(READ_EXPR);
    card = (st.approvals || []).find((a) => a.visible && (a.buttons || []).some((b) => b.visible && !b.disabled)) || null;
    if (card) break;
    await sleep(700);
  }
  if (!card) return { approved: false, why: '审批浮卡在预算内没浮现' };
  const live = card.buttons.filter((b) => b.visible && !b.disabled);
  const want = pick
    ? live.find((b) => b.value === pick || (b.text || '').includes(pick))
    : live[0];
  if (!want) return { approved: false, why: `浮卡在但没有匹配「${pick}」的可用按钮`, buttons: live.map((b) => `${b.value}/${b.text}`) };
  const sel = `[data-vv-approval="${card.id}"] [data-vv-approval-btn="${want.value}"]`;
  await realClick(browser, sel, 20000);
  return { approved: true, cardState: card.state, clickedValue: want.value, clickedText: want.text,
    buttons: live.map((b) => `${b.value}/${b.text}`), approvalText: card.text.slice(0, 200) };
}

// 现场换真模型连接：真键盘填 API 配置对话（provider 保持 custom）。
// 密钥来源＝本进程 env 名（⛔ 命令行传原文、⛔ 打印、⛔ 落盘）；留空＝不动已存的 key。
// 原生下拉：真点开后由 Windows UIAutomation 在**本台架 exe 进程树**里选真实列表项（承 p97 形状）。
// ⛔ selectOption／合成 change——那是 DOM 层的假动作，量不到用户真点时发生了什么。
async function pickNative(browser, selectSelector, optionText) {
  const live = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  await realClick(browser, selectSelector, 20000);
  await sleep(400);
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient; $gatePid=${live.exePid}; $target='${String(optionText).replace(/'/g, "''")}'; $all=@(Get-CimInstance Win32_Process); $ids=@($gatePid); for($i=0;$i -lt 16;$i++){ $parents=@($ids); $children=@($all | Where-Object { $parents -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | Select-Object -ExpandProperty ProcessId); if($children.Count -eq 0){ break }; $ids += $children }; $root=[System.Windows.Automation.AutomationElement]::RootElement; $cond=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$gatePid); $window=@($root.FindAll([System.Windows.Automation.TreeScope]::Children,$cond) | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Window' -and $_.Current.BoundingRectangle.Width -gt 0 } | Sort-Object { $_.Current.BoundingRectangle.Width*$_.Current.BoundingRectangle.Height } -Descending)[0]; if(-not $window){ throw 'window not found' }; $w=$window.Current.BoundingRectangle; $elements=$root.FindAll([System.Windows.Automation.TreeScope]::Subtree,[System.Windows.Automation.Condition]::TrueCondition); $match=@($elements | Where-Object { $ids -contains $_.Current.ProcessId -and $_.Current.ControlType.ProgrammaticName -eq 'ControlType.ListItem' -and $_.Current.Name -like "*$target*" -and $_.Current.BoundingRectangle.Width -gt 0 -and $_.Current.BoundingRectangle.Top -ge $w.Top-4 -and $_.Current.BoundingRectangle.Bottom -le $w.Bottom+260 })[0]; if(-not $match){ throw 'native option not found in exe process tree' }; $pattern=$match.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern); $pattern.Select();`;
  await new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch { /* 已退 */ } reject(new Error('原生下拉选择超时')); }, 20000);
    child.stderr.on('data', (c) => { stderr = (stderr + c.toString()).slice(-500); });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(); else reject(new Error(`原生下拉选择失败 ${code}: ${clip(stderr, 200)}`));
    });
  });
}

async function setconfig(argv) {
  const baseUrl = arg(argv, '--base-url') || '';
  const model = arg(argv, '--model') || '';
  const providerPick = arg(argv, '--provider') || '';
  const keyEnv = arg(argv, '--key-from-env') || '';
  const secret = keyEnv ? String(process.env[keyEnv] ?? '').trim() : '';
  if (keyEnv && !secret) throw new Error(`env ${keyEnv} 里没有密钥值`);
  const { browser } = await connect();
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
  browser.ws.close();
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
    || ((cmd === 'turn' || cmd === 'run') ? turnTimeoutMs + 60_000 : 90_000);
  const hardCap = setTimeout(() => {
    out({ error: `hard-cap ${HARD_CAP_MS}ms 到点：命令 ${cmd} 没交回包（⛔ 无限等）` });
    process.exit(9);
  }, HARD_CAP_MS);
  hardCap.unref?.();
  if (cmd === 'host') return hostMode(argv);
  if (cmd === 'up') return up(argv);
  if (cmd === 'down') return down();
  if (cmd === 'status') return status();
  if (cmd === 'state') return state();
  if (cmd === 'turn') return turn(argv);
  if (cmd === 'setconfig') return setconfig(argv);
  if (cmd === 'run') return runScript(argv);
  if (cmd === 'click') { const { browser } = await connect(); await realClick(browser, argv[0]); out({ clicked: argv[0] }); browser.ws.close(); return; }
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
