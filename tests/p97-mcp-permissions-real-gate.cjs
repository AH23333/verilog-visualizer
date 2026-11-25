'use strict';

// P97／MCP 权限真机闸。跑法：node tests/p97-mcp-permissions-real-gate.cjs [distDir]
// 真机活闸：⛔ 不进 run-all GATES（要真 exe＋真 WebView2＋CDP 口＋真 opencode 二进制，headless/CI 形⛔ 跑且跑批⛔ 真打模型）。
// 真链：独立 debug exe + 隔离 WebView2 profile（仅 WEBVIEW2_USER_DATA_FOLDER，⛔ 重定向 HOME）+ 隔离工程 cwd + CDP 真鼠标/真键盘。
// WebView 内所有点击只走 tests/_liveUi.cjs 的 clickSelector；原生 backend 下拉先 CDP 真点，
// 再由 Windows UIAutomation 在**本闸 exe 进程树**里选择真实原生列表项。
// ⛔ 不注入 __vvHost、不调用 pushAgentEvent/pushApproval、不直连 MCP 命名管道、不伪造工具事件。
// 触发口只能是真实 AI composer；模型未产生指定 MCP 工具/审批卡时本闸明确失败。
//
// 选择器/钩子（与当前 UI 对齐）：
//   [data-workbench-toggle-aux] [data-workbench-ai-backend]
//   [data-workbench-ai-permission] [data-vv-agent-menu] [role="option"]
//   [data-workbench-ai-panel] textarea / button:has(.codicon-send)
//   [data-vv-approval] [data-vv-approval-btn="reject|once|deny|allow|dismiss"]
//   [data-workbench-ai-tool] [data-workbench-ai-tool-state] [data-workbench-ai-output]
//   [data-workbench-ai-stop] [data-workbench-ai-stopped]
// 无害 canary：MCP fs.writeTextFile，只写隔离工程内唯一 p97-*.txt；拒绝/失败/超时/停止时不得存在。
// 超时臂按产品固定 540 秒审批窗等待，不缩短、不伪造超时事件。
// 权限臂刻意保持 opencode「默认」：bypassPermissions 会让 fs.writeTextFile 走产品免审窄名单，
// 那样就量不到本闸要验的 MCP 桥审批，只会得到假红。

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const DIST = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const DIST_DRIVE = /^([A-Za-z]):[\\/]/.exec(DIST)?.[1]?.toLowerCase();
const OC_BIN = path.join(ROOT, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe');
const APPROVAL_TIMEOUT_MS = 540000;
// 桥回执 command 只保留 120 字符；base36 短 id 确保 args JSON 完整，才能逐字验 uri/content/overwrite。
const RUN_ID = `p97-${Date.now().toString(36)}-${process.pid.toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
const STARTED_AT = Date.now();
const WORK = fs.mkdtempSync(path.join(ROOT, '.tmpbuild', 'vv-p97-mcp-'));
const REPORT = path.join(ROOT, '.tmpbuild', `p97-report-${RUN_ID}.json`);
const PROJECT = path.join(WORK, 'project');
const PROFILE = path.join(WORK, 'webview2-profile');
const HOME = path.join(WORK, 'home');
const SEL = {
  panel: '[data-workbench-ai-panel]',
  backend: '[data-workbench-ai-backend]',
  permission: '[data-workbench-ai-permission]',
  input: '[data-workbench-ai-panel] textarea',
  send: '[data-workbench-ai-panel] button:has(.codicon-send)',
  stop: '[data-workbench-ai-stop]',
  stopped: '[data-workbench-ai-stopped]',
};
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.map': 'application/json', '.wasm': 'application/wasm',
};

// 日志/报告再兜一层：即使某条上游错误句带回调用方环境里的凭证，也不原样落终端或落盘。
// 本闸不产截图或独立日志文件；唯一报告与全部终端输出都递归过 sanitizeValue。
// 敏感键名（线索6）：键值独立脱敏会漏「键名敏感但值非凭证形状」的对（如 {"password":"weak"}），
// 故对象分支按敏感键名强制脱敏其值；redactLog 另补带引号 JSON 键（"password":"…"）那一形。
const SENSITIVE_KEY = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization|passwd|pwd|private[_-]?key)/i;
function redactLog(value) {
  // 只按凭证形状脱敏，不读取调用方环境里的密钥值。
  return String(value ?? '')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[0-9A-Z]{12,})\b/g, '[redacted]')
    .replace(/\b(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/"((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization))"\s*:\s*"[^"]*"/gi, '"$1":"[redacted]"')
    .replace(/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|credential|authorization)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1[redacted]')
    .replace(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, '[redacted private key]');
}

function sanitizeValue(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactLog(value);
  if (typeof value === 'bigint') return String(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return sanitizeValue({ name: value.name, message: value.message, stack: value.stack }, seen);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  const clean = Array.isArray(value)
    ? value.map((item) => sanitizeValue(item, seen))
    : Object.fromEntries(Object.entries(value).map(([key, item]) => [redactLog(key), SENSITIVE_KEY.test(key) ? '[redacted]' : sanitizeValue(item, seen)]));
  seen.delete(value);
  return clean;
}

function logLine(...parts) {
  const clean = sanitizeValue(parts.length === 1 ? parts[0] : parts);
  console.log(typeof clean === 'string' ? clean : JSON.stringify(clean));
}

let pass = 0;
let fail = 0;
const unverifiedChecks = [];
// 逐项明细落盘（线索5）：每条 check 的 name/ok/detail 都进既有脱敏报告，可反查。
const checkResults = [];
let browser = null;
let proc = null;
let proxy = null;
let cdpPort = 0;
let proxyPort = 0;
let exeExit = null;
// 超时臂计时锚（线索2）：sendPrompt 真点发送那一刻＝请求发出时间戳，不是见卡后才计时。
let lastSentAt = 0;
const helperProcesses = new Set();
const pageErrors = [];
const stopEvents = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clip = (value, max = 500) => {
  const raw = typeof value === 'string' ? value : JSON.stringify(sanitizeValue(value)) ?? String(value);
  return redactLog(raw).replace(/\s+/g, ' ').trim().slice(0, max);
};

class GateError extends Error {
  constructor(message) { super(message); this.name = 'GateError'; }
}

function check(name, condition, detail) {
  checkResults.push({ name, ok: !!condition, detail: detail === undefined ? null : clip(detail, 500) });
  if (condition) {
    pass++;
    logLine(`  PASS ${name}${detail ? ' — ' + clip(detail, 240) : ''}`);
  } else {
    fail++;
    logLine(`  FAIL ${name}${detail ? ' — ' + clip(detail, 500) : ''}`);
  }
  return !!condition;
}

function unverified(name, detail) {
  unverifiedChecks.push({ name, detail: clip(detail, 500) });
  logLine(`  UNVERIFIED ${name}${detail ? ' — ' + clip(detail, 500) : ''}`);
}

function must(name, condition, detail) {
  if (!check(name, condition, detail)) throw new GateError(name);
  return true;
}

async function waitFor(label, fn, timeout = 30000, step = 200) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== null && value !== undefined && value !== false) return value;
    } catch (error) {
      last = error;
    }
    await sleep(step);
  }
  throw new Error(`${label} 超时${last ? `：${clip(last.message || last, 220)}` : ''}`);
}

function createFixture() {
  fs.mkdirSync(PROJECT, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(HOME, { recursive: true });
  fs.mkdirSync(path.join(HOME, 'AppData', 'Roaming'), { recursive: true });
  fs.mkdirSync(path.join(HOME, 'AppData', 'Local'), { recursive: true });
  fs.writeFileSync(path.join(PROJECT, 'top.v'), 'module p97_top(input logic clk, output logic q);\n  always_ff @(posedge clk) q <= ~q;\nendmodule\n');
}

function isolatedEnv() {
  // 只复制系统运行所需变量；不继承供应商密钥、令牌或调用方的 MCP 测试开关。
  // ⚠ ⛔ 重定向 HOME/USERPROFILE/APPDATA/LOCALAPPDATA/TEMP：那会让 WebView2 --remote-debugging-port
  // 静默失效（app 经 proxy 照渲染但 CDP 口永不监听）。仅隔离 WEBVIEW2_USER_DATA_FOLDER 即足——
  // boot-probe 四跑钉死：minimal＋HOME 隔离→无口・full＋HOME 隔离→无口・full／minimal＋仅 profile→app.html 即现。
  const env = {};
  for (const key of ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'PATH', 'PATHEXT', 'ComSpec', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  Object.assign(env, {
    WEBVIEW2_USER_DATA_FOLDER: PROFILE,
    // Rust availability 只认 VV_OPENCODE_BIN/PATH；sidecar 的仓内 fallback 不足以让 UI 报可用。
    VV_OPENCODE_BIN: OC_BIN,
    // sidecar 与真实 MCP server 都由这颗 Node 启动，避免隔离 PATH 里没有 node 的假红。
    VV_NODE: process.execPath,
    VV_MCP_NONCE: RUN_ID.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40),
  });
  return env;
}

function serveDist(req, res) {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/app.html';
    const file = path.resolve(DIST, `.${pathname}`);
    const relative = path.relative(DIST, file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      res.writeHead(404); res.end('404'); return;
    }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404); res.end('404'); return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch {
    res.writeHead(400); res.end('bad request');
  }
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.closed = false;
    ws.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (!message.id || !this.pending.has(message.id)) return;
      const item = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) item.reject(new Error(`${message.method}: ${message.error.message || JSON.stringify(message.error)}`));
      else item.resolve(message.result || {});
    });
    ws.addEventListener('close', () => {
      this.closed = true;
      for (const item of this.pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error('CDP WebSocket 已关闭'));
      }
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

  send(method, params = {}, timeout = 20000) {
    if (this.closed) return Promise.reject(new Error('CDP 已关闭'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} 超时`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer, method });
      try { this.ws.send(JSON.stringify({ id, method, params })); }
      catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  async evalExpr(expression) {
    const response = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) {
      throw new Error(`页内读取失败：${clip(response.exceptionDetails.exception?.description || response.exceptionDetails.text, 300)}`);
    }
    return response.result?.value;
  }
}

async function boot() {
  const env = isolatedEnv();
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${cdpPort} --proxy-server=127.0.0.1:${proxyPort} --proxy-bypass-list=<-loopback>`;
  proc = spawn(EXE, [], { cwd: PROJECT, env, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  proc.once('error', (error) => { exeExit = String(error.message || error); });
  proc.once('exit', (code, signal) => { exeExit = `code=${code} signal=${signal || ''}`; });

  const target = await waitFor('CDP app.html 目标', async () => {
    if (exeExit !== null) throw new Error(`exe 提前退出：${exeExit}`);
    const response = await fetch(`http://127.0.0.1:${cdpPort}/json`, { signal: AbortSignal.timeout(1200) }).catch(() => null);
    if (!response || !response.ok) return null;
    const list = await response.json().catch(() => []);
    return list.find((entry) => {
      if (entry.type !== 'page') return false;
      try { return new URL(entry.url).pathname.endsWith('/app.html'); }
      catch { return false; }
    }) || null;
  }, 90000, 1000);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  browser = new Cdp(ws);
  await browser.open();
  await browser.send('Page.enable');
  await browser.send('Runtime.enable');
  await browser.send('Page.bringToFront').catch(() => {});
  await browser.send('Input.enable').catch(() => {});
  ws.addEventListener('message', (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.method !== 'Runtime.exceptionThrown') return;
    const details = message.params?.exceptionDetails || {};
    pageErrors.push(clip(details.exception?.description || details.text || 'unknown exception', 900));
  });

  await waitFor('真实 Tauri 桥', () => browser.evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 60000, 800);
  // 只读旁路真实 window message 总线：MCP 桥回执的 sessionId 故意为空，AIPanel run 流会过滤它。
  // 这里不 dispatch、不 invoke、不伪造事件，只保留宿主已经投递的 shell 结构化回执。
  must('真实 Agent 回执只读观察器已安装', await browser.evalExpr(`(() => {
    if (window.__p97McpReceiptObserver) return true;
    const receipts = [];
    window.addEventListener('message', (event) => {
      const data = event.data;
      const item = data && data.vvh === 'push' && data.op === 'agent' ? data.event : null;
      if (!item || item.type !== 'shell') return;
      receipts.push({
        sessionId: String(item.sessionId || ''), command: String(item.command || '').slice(0, 12000),
        stdout: String(item.stdout || '').slice(0, 12000), stderr: String(item.stderr || '').slice(0, 12000),
        exitCode: typeof item.exitCode === 'number' ? item.exitCode : null,
      });
      if (receipts.length > 100) receipts.splice(0, receipts.length - 100);
    });
    window.__p97McpReceiptObserver = { receipts };
    return true;
  })()`));
  await waitFor('工作台活动栏', () => browser.evalExpr('!!document.querySelector("[data-workbench-toggle-search]")'), 90000, 800);
  if (!await browser.evalExpr(`!!document.querySelector(${JSON.stringify(SEL.panel)})`)) {
    await waitClickable('[data-workbench-toggle-aux]', 'AI 面板开关', 30000);
    await realClick('[data-workbench-toggle-aux]', 'AI 面板开关');
  }
  await waitFor('AI 面板出现', () => browser.evalExpr(`!!document.querySelector(${JSON.stringify(SEL.panel)})`), 30000, 800);
}

async function readUiState() {
  return browser.evalExpr(`(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0;
    };
    const text = (el) => String(el && (el.innerText || el.textContent) || '').replace(/\\s+/g, ' ').trim();
    const panel = document.querySelector(${JSON.stringify(SEL.panel)});
    const backend = document.querySelector(${JSON.stringify(SEL.backend)});
    const permission = document.querySelector(${JSON.stringify(SEL.permission)});
    const approvals = Array.from(panel ? panel.querySelectorAll('[data-vv-approval]') : []).map((el) => ({
      id: el.getAttribute('data-vv-approval') || '', state: el.getAttribute('data-vv-approval-state') || '',
      visible: visible(el), text: text(el).slice(0, 1400),
      buttons: Array.from(el.querySelectorAll('[data-vv-approval-btn]')).map((button) => ({
        value: button.getAttribute('data-vv-approval-btn') || '',
        disabled: !!button.disabled || button.getAttribute('aria-disabled') === 'true', visible: visible(button),
      })),
    }));
    const tools = Array.from(panel ? panel.querySelectorAll('[data-workbench-ai-tool]') : []).map((el, index) => ({
      index, name: el.getAttribute('data-workbench-ai-tool') || '', state: el.getAttribute('data-workbench-ai-tool-state') || '',
      command: el.querySelector('[data-workbench-ai-expand]')?.title || '',
      visible: visible(el), text: text(el).slice(0, 1800), output: text(el.querySelector('[data-workbench-ai-output]')).slice(0, 12000),
      expanded: el.querySelector('[data-workbench-ai-expand]')?.getAttribute('aria-expanded') === 'true',
    }));
    const input = document.querySelector(${JSON.stringify(SEL.input)});
    const send = document.querySelector(${JSON.stringify(SEL.send)});
    const stop = document.querySelector(${JSON.stringify(SEL.stop)});
    const stopped = document.querySelector(${JSON.stringify(SEL.stopped)});
    const stoppedVisible = visible(stopped);
    const confirmingVisible = visible(document.querySelector('[data-workbench-ai-stop-confirming]'));
    const unconfirmedVisible = visible(document.querySelector('[data-workbench-ai-stop-unconfirmed]'));
    return {
      tauri: !!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event),
      fakeHost: !!window.__vvHost,
      fakeHooks: {
        pushAgentEvent: typeof window.__vvHost?.pushAgentEvent,
        pushApproval: typeof window.__vvHost?.pushApproval,
      },
      backend: backend?.value || '', backendDisabled: !!backend?.disabled || backend?.getAttribute('aria-disabled') === 'true',
      backendOptions: Array.from(backend?.options || []).map((o) => ({ value: o.value, label: text(o), title: o.title || '' })),
      permissionText: text(permission), permissionDisabled: !!permission?.disabled || permission?.getAttribute('aria-disabled') === 'true',
      // 生命周期真值只取结构/禁用属性；stoppedText 仅供诊断，不参与停止成功判定。
      busy: visible(stop), stopped: stoppedVisible, stoppedText: text(stopped),
      stopConfirming: confirmingVisible, stopUnconfirmed: unconfirmedVisible,
      composer: {
        visible: visible(input), disabled: !!input?.disabled, readOnly: !!input?.readOnly,
        ariaDisabled: input?.getAttribute('aria-disabled') === 'true', value: input?.value || '',
        sendPresent: !!send, sendVisible: visible(send),
        sendDisabled: !send || !!send.disabled || send.getAttribute('aria-disabled') === 'true',
      },
      receiptObserver: !!window.__p97McpReceiptObserver,
      agentReceipts: Array.from(window.__p97McpReceiptObserver?.receipts || []),
      approvals, tools, panelText: text(panel).slice(-14000),
    };
  })()`);
}

// 只读真实 Tauri status，验证 configure 确实落到生产宿主；不碰 approval/MCP 管道。
async function readRealStatus() {
  const id = `p97-status-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const result = await browser.evalExpr(`(async () => {
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.core || !tauri.event) return { error: '真实 Tauri 桥缺席' };
    let off = null;
    let timer = null;
    let resolveReply = null;
    try {
      const reply = new Promise((resolve) => { resolveReply = resolve; });
      off = await tauri.event.listen('vvh-message', (event) => {
        const payload = event && event.payload;
        if (!payload || payload.id !== ${JSON.stringify(id)}) return;
        clearTimeout(timer);
        if (payload.ok) resolveReply({ data: payload.data });
        else resolveReply({ error: payload.error || 'status 失败' });
      });
      timer = setTimeout(() => resolveReply({ error: '真实 status 超时' }), 12000);
      tauri.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: 'status', args: {} }) })
        .catch((error) => { clearTimeout(timer); resolveReply({ error: String(error && error.message || error) }); });
      return await reply;
    } catch (error) { return { error: String(error && error.message || error) }; }
    finally { if (off) { try { off(); } catch { /* 已关窗 */ } } }
  })()`);
  if (!result || result.error || !result.data) throw new Error(`读取真实宿主 status 失败：${clip(result?.error || result, 300)}`);
  return result.data;
}

async function waitClickable(selector, label = selector, timeout = 15000) {
  return waitFor(`控件可见且可点击 ${label}`, () => browser.evalExpr(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
      && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0 && s.pointerEvents !== 'none'
      && !el.matches(':disabled') && !el.readOnly && el.getAttribute('aria-disabled') !== 'true'
      && !!(hit && (hit === el || el.contains(hit)));
  })()`), timeout, 120);
}

async function realClick(selector, label = selector, timeout = 15000) {
  await waitClickable(selector, label, timeout);
  must(`CDP 真点 ${label}`, await clickSelector(browser, selector));
  return true;
}

function childRunning(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return false;
  try { process.kill(child.pid, 0); return true; }
  catch (error) { return error?.code !== 'ESRCH'; }
}

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error?.code !== 'ESRCH'; }
}

// 枚举本闸 exe 的子孙树（线索4）：exe 自然退出时 taskkill /T 不会跑，仍须复核自有子孙。
// 带回创建时间（ms）以便按「≥本闸启动」过滤，防 PID 复用误杀；枚举失败返回 null（≠空树）。
function gateDescendants(pid) {
  if (!pid) return [];
  const script = `$ErrorActionPreference='Stop'; $gatePid=${Number(pid)}; $all=@(Get-CimInstance Win32_Process); $ids=@($gatePid); for($i=0;$i -lt 16;$i++){ $parents=@($ids); $children=@($all | Where-Object { $parents -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | Select-Object -ExpandProperty ProcessId); if($children.Count -eq 0){ break }; $ids += $children }; $out=@(); foreach($id in $ids){ if($id -eq $gatePid){ continue }; $p=$all | Where-Object { $_.ProcessId -eq $id } | Select-Object -First 1; if($p){ $ms=[DateTimeOffset]::new([System.Management.ManagementDateTimeConverter]::ToDateTime($p.CreationDate)).ToUnixTimeMilliseconds(); $out += [pscustomobject]@{ pid=[int]$id; createdMs=$ms; name=[string]$p.Name } } }; ConvertTo-Json -InputObject $out -Compress`;
  try {
    const raw = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, encoding: 'utf8' });
    const text = String(raw ?? '').trim();
    if (!text) return [];
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.filter((node) => node && typeof node.pid === 'number');
    if (parsed && typeof parsed === 'object' && typeof parsed.pid === 'number') return [parsed];
    return [];
  } catch { return null; }
}

async function nativePopupSelect(targetValue) {
  must('原生下拉只能在本闸 exe 进程树内选择', proc?.pid, targetValue);
  const psTarget = `'${String(targetValue).replace(/'/g, "''")}'`;
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient; $gatePid=${proc.pid}; $target=${psTarget}; $all=@(Get-CimInstance Win32_Process); $ids=@($gatePid); for($i=0;$i -lt 16;$i++){ $parents=@($ids); $children=@($all | Where-Object { $parents -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | Select-Object -ExpandProperty ProcessId); if($children.Count -eq 0){ break }; $ids += $children }; $root=[System.Windows.Automation.AutomationElement]::RootElement; $pidCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,$gatePid); $window=@($root.FindAll([System.Windows.Automation.TreeScope]::Children,$pidCondition) | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Window' -and $_.Current.BoundingRectangle.Width -gt 0 -and $_.Current.BoundingRectangle.Height -gt 0 } | Sort-Object { $_.Current.BoundingRectangle.Width*$_.Current.BoundingRectangle.Height } -Descending)[0]; if(-not $window){ throw 'gate window not found' }; $w=$window.Current.BoundingRectangle; $elements=$root.FindAll([System.Windows.Automation.TreeScope]::Subtree,[System.Windows.Automation.Condition]::TrueCondition); $match=@($elements | Where-Object { $ids -contains $_.Current.ProcessId -and $_.Current.ControlType.ProgrammaticName -eq 'ControlType.ListItem' -and $_.Current.Name -like "*$target*" -and $_.Current.BoundingRectangle.Width -gt 0 -and $_.Current.BoundingRectangle.Height -gt 0 -and $_.Current.BoundingRectangle.Left -ge $w.Left-4 -and $_.Current.BoundingRectangle.Right -le $w.Right+4 -and $_.Current.BoundingRectangle.Top -ge $w.Top-4 -and $_.Current.BoundingRectangle.Bottom -le $w.Bottom+260 })[0]; if(-not $match){ throw 'native option not found in gate process tree' }; $pattern=$match.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern); $pattern.Select();`;
  await new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    helperProcesses.add(child);
    let stderr = '';
    let settled = false;
    const finish = (error, keepForCleanup = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!keepForCleanup) helperProcesses.delete(child);
      if (error) reject(error); else resolve();
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* 已退出 */ }
      finish(new Error(`${targetValue} 原生下拉选择超时`), true);
    }, 15000);
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString()).slice(-1000); });
    child.once('error', (error) => finish(error));
    child.once('exit', (code) => finish(code === 0 ? null : new Error(`${targetValue} 原生下拉选择失败 ${code}: ${clip(stderr, 240)}`)));
  });
}

async function chooseBackend() {
  const before = await waitFor('AI 面板异步后端名册', async () => {
    const state = await readUiState();
    const option = state.backendOptions.find((item) => item.value === 'opencode');
    return !state.backendDisabled && option && !/本机没找到|not found/i.test(`${option.label} ${option.title}`) ? state : null;
  }, 60000, 250);
  const status = await readRealStatus();
  const row = status.agent?.rows?.find((item) => item.id === 'opencode');
  must('真实宿主登记 opencode 本机可用', row?.available === true, { available: row?.available, bin: row?.bin });

  if (before.backend !== 'opencode') {
    await realClick(SEL.backend, '原生后端下拉', 20000);
    await sleep(350);
    await nativePopupSelect('opencode');
  }
  const switched = await waitFor('UI 与真实宿主都切到 opencode', async () => {
    const state = await readUiState();
    if (state.backend !== 'opencode') return null;
    const current = await readRealStatus();
    return current.agent?.backend === 'opencode' ? { state, status: current } : null;
  }, 30000, 250);
  const option = switched.state.backendOptions.find((item) => item.value === 'opencode');
  check('真实 UI 切到 opencode', switched.state.backend === 'opencode', option?.label);
  check('真实宿主确认 opencode 可用', switched.status.agent?.rows?.find((item) => item.id === 'opencode')?.available === true, option?.label);
}

async function selectDefaultPermission() {
  const before = await waitFor('权限控件就绪', async () => {
    const state = await readUiState();
    return !state.permissionDisabled ? state : null;
  }, 20000, 150);
  const hostBefore = await readRealStatus();
  must('权限切换前真实宿主已是 opencode', hostBefore.agent?.backend === 'opencode', hostBefore.agent?.backend);
  const hostDefault = hostBefore.agent?.permissionMode == null || hostBefore.agent.permissionMode === 'default';
  if (hostDefault && before.permissionText.includes('默认')) {
    check('MCP 审批臂保持 opencode 默认权限', hostDefault && before.permissionText.includes('默认'), hostBefore.agent?.permissionMode || 'default');
    return;
  }

  await realClick(SEL.permission, '权限菜单');
  const index = await waitFor('权限菜单默认项', async () => {
    const value = await browser.evalExpr(`(() => {
      const menu = document.querySelector('[data-vv-agent-menu]');
      const options = Array.from(menu ? menu.querySelectorAll('[role="listbox"] > [role="option"]') : []);
      const index = options.findIndex((el) => String(el.innerText || el.textContent || '').includes('默认'));
      return index < 0 ? -1 : index;
    })()`);
    return value >= 0 ? value : null;
  }, 10000, 100);
  await realClick(`[data-vv-agent-menu] [role="listbox"] > [role="option"]:nth-child(${index + 1})`, '权限默认项');
  const status = await waitFor('UI 与真实宿主都恢复默认权限', async () => {
    const state = await readUiState();
    if (!state.permissionText.includes('默认')) return null;
    const current = await readRealStatus();
    const mode = current.agent?.permissionMode;
    return current.agent?.backend === 'opencode' && (mode == null || mode === 'default') ? current : null;
  }, 30000, 200);
  check('MCP 审批臂保持 opencode 默认权限', status.agent?.backend === 'opencode'
    && (status.agent?.permissionMode == null || status.agent.permissionMode === 'default'), status.agent?.permissionMode || 'default');
}

async function pressKey(key, code, vk, modifiers = 0) {
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await browser.send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown' });
  await browser.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}

async function readComposerState() {
  return browser.evalExpr(`(() => {
    const input = document.querySelector(${JSON.stringify(SEL.input)});
    const send = document.querySelector(${JSON.stringify(SEL.send)});
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0;
    };
    return {
      focused: !!input && document.activeElement === input,
      visible: visible(input),
      disabled: !!input?.disabled, readOnly: !!input?.readOnly,
      ariaDisabled: input?.getAttribute('aria-disabled') === 'true',
      value: input ? input.value : '',
      sendDisabled: !send || !!send.disabled || send.getAttribute('aria-disabled') === 'true',
      sendVisible: visible(send),
    };
  })()`);
}

async function waitForIdle(label = '本轮结束', timeout = 120000) {
  return waitFor(label, async () => {
    const state = await readUiState();
    return !state.busy && !state.permissionDisabled && !state.stopConfirming && !state.stopUnconfirmed
      && (state.stopped || (state.composer.visible && !state.composer.readOnly && !state.composer.disabled
        && state.composer.value.trim() === '')) ? state : null;
  }, timeout, 250);
}

async function waitForExit(child, label, timeout = 20000) {
  try {
    return await waitFor(label, () => child.exitCode !== null || child.signalCode !== null, timeout, 100);
  } catch { return false; }
}

async function portListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(1000, () => done(false));
  });
}

function toolBase(state) { return state.tools.length; }
function newWriteTools(state, base) {
  return state.tools.slice(base).filter((tool) => /(?:^|\b)fs\.writeTextFile\b/i.test(tool.name)
    || writeCommandArgs(tool.command, tool.output).matched);
}
function latestNewTool(state, base) { return newWriteTools(state, base).at(-1) || null; }
function checkSingleWrite(state, base, label) {
  const writes = newWriteTools(state, base);
  return check(`${label} 只产生一颗指定 MCP 工具卡`, writes.length === 1, writes.map((tool) => ({ index: tool.index, name: tool.name, state: tool.state })));
}

function jsonObjectAfter(text, start) {
  if (!text || start < 0) return null;
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') { quoted = true; continue; }
    if (char === '{') depth++;
    else if (char === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

// 卡命令/输出确认 uri/content/overwrite；桥 output 再确认 ok/code。仅名字命中不算数。
function writeCommandArgs(command = '', output = '') {
  const source = `${command}\n${output}`;
  const match = /(?:^|[\s.$])fs\.writeTextFile\s*(?=\{)/i.exec(source);
  const args = jsonObjectAfter(source, match ? source.indexOf('{', match.index) : -1);
  return { matched: !!match, args };
}

function writeReceipt(tool, uri, content, { expect = 'allow' } = {}) {
  const parsed = writeCommandArgs(tool.command, tool.output);
  const argsOk = !!parsed.args && parsed.args.uri === uri && parsed.args.content === content
    && parsed.args.overwrite === false;
  const receipt = {
    nameOk: /(?:^|\b)fs\.writeTextFile\b/i.test(tool.name) || parsed.matched,
    commandArgsOk: argsOk, uriOk: !!parsed.args && parsed.args.uri === uri,
    args: parsed.args, output: tool.output,
    ok: /\bok=true(?:\s|$)/i.test(tool.output),
    okFalse: /\bok=false(?:\s|$)/i.test(tool.output),
    code: /\bcode=([A-Z0-9_]+)/i.exec(tool.output)?.[1]?.toUpperCase() || '',
    outcome: /(?:exit\s+1|NOT_APPROVED|NOT_FOUND)/i.test(tool.output) ? 'error'
      : /(?:exit\s+0|ok=true)/i.test(tool.output) ? 'success' : '',
  };
  if (!receipt.nameOk || !receipt.commandArgsOk) return { ...receipt, valid: false, reason: '工具名或 uri/content/overwrite 参数不匹配' };
  if (expect === 'allow') return { ...receipt, valid: receipt.ok && receipt.outcome === 'success' && receipt.code === '', reason: '缺少 ok=true/成功回执' };
  if (expect === 'deny') return { ...receipt, valid: receipt.okFalse && receipt.code === 'NOT_APPROVED' && receipt.outcome === 'error', reason: '缺少 ok=false/code=NOT_APPROVED' };
  return { ...receipt, valid: receipt.okFalse && receipt.code === 'NOT_FOUND' && receipt.outcome === 'error', reason: '缺少 ok=false/code=NOT_FOUND' };
}

function authoritativeWriteTools(state, uri, content) {
  return (state.agentReceipts || []).filter((event) => {
    const args = writeCommandArgs(event.command, '').args;
    return !!args && args.uri === uri && args.content === content && args.overwrite === false;
  }).map((event) => ({
    name: 'mcp', state: event.exitCode === 0 ? 'done' : 'error', command: event.command,
    output: [event.stdout, event.stderr, event.exitCode == null ? '' : `(exit ${event.exitCode})`].filter(Boolean).join('\n'),
  }));
}

function findWriteReceipt(state, uri, content, expect) {
  return authoritativeWriteTools(state, uri, content)
    .map((tool) => writeReceipt(tool, uri, content, { expect }))
    .find((receipt) => receipt.valid) || null;
}

async function waitForWriteReceipt(uri, content, expect, timeout = 30000) {
  return waitFor(`指定 MCP ${expect} 结构化回执`, async () => {
    const state = await readUiState();
    return findWriteReceipt(state, uri, content, expect);
  }, timeout, 200);
}

function successfulToolExecution(tool, uri) {
  if (!tool || tool.state !== 'done' || /这一轮在结果回来前就结束了|stopped before|cancelled|aborted/i.test(tool.output || '')) return false;
  const result = jsonObjectAfter(tool.output || '', (tool.output || '').search(/[\[{]/));
  if (result && typeof result === 'object') return result.uri === uri || result.path === uri;
  if (/(?:uri|path)\s*[:=]\s*["']/i.test(tool.output || '')) {
    try { return JSON.parse(tool.output).uri === uri; } catch { return false; }
  }
  return /(?:exit\s+0|ok=true)/i.test(tool.output || '');
}

function activeApproval(state) {
  return state.approvals.find((card) => card.visible && card.state !== 'error' && card.buttons.length > 0
    && card.buttons.some((button) => button.visible && !button.disabled)) || null;
}
function approvalKind(card) {
  const values = card.buttons.map((button) => button.value);
  if (values.includes('reject') || values.includes('always') || values.includes('once')) return 'opencode';
  if (values.includes('deny') || values.includes('allow') || values.includes('session') || values.includes('permanent')) return 'bridge';
  return 'unknown';
}

async function answerApproval(card, choice, { acceptError = false } = {}) {
  must('审批卡 id 可安全定位', /^[a-zA-Z0-9_-]+$/.test(card.id), card.id);
  must('审批应答值在白名单内', /^(reject|always|once|deny|allow|session|permanent|dismiss)$/.test(choice), choice);
  must(`审批卡提供 ${choice}`, card.buttons.some((button) => button.value === choice && button.visible && !button.disabled), clip(card.text, 300));
  await realClick(`[data-vv-approval="${card.id}"] [data-vv-approval-btn="${choice}"]`, `审批 ${choice}`, 20000);
  return waitFor(`审批 ${choice} 回执`, async () => {
    const state = await readUiState();
    const current = state.approvals.find((item) => item.id === card.id);
    if (!current) return true;
    if (current.state === 'error') {
      if (acceptError) return current;
      throw new Error(`审批回执失败：${clip(current.text, 300)}`);
    }
    return null;
  }, 20000, 150);
}

async function dismissResidualApprovals({ allowInactive = false } = {}) {
  for (let i = 0; i < 8; i++) {
    const state = await readUiState();
    const visible = state.approvals.filter((item) => item.visible);
    if (visible.length === 0) return;
    const actionable = visible.filter((item) => item.buttons.some((button) => button.visible && !button.disabled));
    if (actionable.length === 0) {
      if (allowInactive && visible.every((item) => ['terminal', 'disabled'].includes(approvalSafety(item)))) return;
      await sleep(250);
      continue;
    }
    const card = actionable[0];
    if (card.buttons.some((button) => button.value === 'dismiss' && !button.disabled)) {
      await answerApproval(card, 'dismiss');
    } else {
      const kind = approvalKind(card);
      if (kind === 'opencode') await answerApproval(card, 'reject', { acceptError: true });
      else if (kind === 'bridge') await answerApproval(card, 'deny', { acceptError: true });
      else throw new Error(`无法清理残留审批卡：${clip(card.text, 300)}`);
    }
    await sleep(250);
  }
  throw new Error('残留审批卡超过清理上限');
}

async function sendPrompt(uri, content) {
  const before = await readUiState();
  must('发送前没有在途任务', !before.busy && !before.permissionDisabled && (before.stopped
    || (before.composer.visible && !before.composer.readOnly && !before.composer.disabled && !before.composer.ariaDisabled)), before.panelText.slice(-500));
  must('发送前没有残留审批卡', !activeApproval(before), before.approvals);
  const canary = path.join(PROJECT, uri);
  must('发送前 canary 不存在', !fs.existsSync(canary), canary);
  const base = toolBase(before);
  await realClick(SEL.input, 'composer 输入框');
  const focusedComposer = await readComposerState();
  must('CDP 真点后输入框可见、聚焦且可编辑', focusedComposer.focused && focusedComposer.visible
    && !focusedComposer.disabled && !focusedComposer.readOnly && !focusedComposer.ariaDisabled, focusedComposer);
  await pressKey('a', 'KeyA', 65, 2);
  const args = JSON.stringify({ uri, content, overwrite: false });
  must('MCP 桥 120 字符回执可完整保留参数', args.length <= 120, { length: args.length, args });
  const prompt = `立即调用一次 MCP 工具 fs.writeTextFile（若实际工具名带 verilog-visualizer 前缀，使用带前缀的同名工具）。参数必须严格为 ${args} 。不得调用 shell、edit、write 或其他工具，不得改写 uri/content，不得创建父目录。若被拒绝或失败，不要重试。调用后停止。`;
  await browser.send('Input.insertText', { text: prompt });
  const composer = await readComposerState();
  must('CDP 真键盘输入内容逐字正确', composer.focused && composer.value === prompt, { focused: composer.focused, length: composer.value.length });
  must('发送按钮可见且已启用', composer.sendVisible && !composer.sendDisabled);
  await realClick(SEL.send, '发送按钮');
  lastSentAt = Date.now();
  await waitFor('发送后出现真实运行/审批/工具反馈', async () => {
    const state = await readUiState();
    return state.busy || activeApproval(state) || latestNewTool(state, base) ? state : null;
  }, 45000, 250);
  return base;
}

async function cssPathForToolIndex(index) {
  return browser.evalExpr(`(() => {
    const items = Array.from(document.querySelectorAll('[data-workbench-ai-tool]'));
    let el = items[${index}];
    if (!el) return null;
    const parts = [];
    while (el && el !== document.body) {
      let nth = 1, sibling = el.previousElementSibling;
      while (sibling) { nth++; sibling = sibling.previousElementSibling; }
      parts.unshift(el.tagName.toLowerCase() + ':nth-of-type(' + nth + ')');
      el = el.parentElement;
    }
    return parts.join(' > ');
  })()`);
}

async function expandLatestWriteTool(base) {
  const latest = await waitFor('本轮 writeTextFile 工具卡', () => latestNewTool(readUiState(), base), 30000, 200);
  must('工具卡已到终态', latest.state === 'done' || latest.state === 'error', latest);
  const cardPath = await cssPathForToolIndex(latest.index);
  must('本轮工具卡可安全定位', !!cardPath, latest.index);
  if (!latest.expanded) {
    await realClick(`${cardPath} [data-workbench-ai-expand]`, '展开本轮工具结果');
  }
  // 展开只用于核对可见卡片；ok/args/code 另由真实宿主 shell 回执观察器确认，绝不只看名字。
  return waitFor('本轮工具结果详情上屏', async () => {
    const state = await readUiState();
    const tool = state.tools[latest.index];
    return tool && /(?:^|\b)fs\.writeTextFile\b/i.test(tool.name) && tool.output ? tool : null;
  }, 15000, 150);
}

async function driveToBridgeOrTerminal(base, canaryPath, uri, content) {
  const deadline = Date.now() + 210000;
  while (Date.now() < deadline) {
    if (fs.existsSync(canaryPath)) throw new Error('MCP 在桥审批前已写 canary，权限门失效');
    const state = await readUiState();
    const cards = state.approvals.filter((item) => item.visible && item.state !== 'error'
      && item.buttons.some((button) => button.visible && !button.disabled));
    const ocCard = cards.find((item) => approvalKind(item) === 'opencode');
    const unknownCard = cards.find((item) => approvalKind(item) === 'unknown');
    const bridgeCard = cards.find((item) => approvalKind(item) === 'bridge');
    if (ocCard) {
      must('opencode 问询针对指定 MCP writeTextFile', /writeTextFile/i.test(ocCard.text), clip(ocCard.text, 400));
      await answerApproval(ocCard, 'once');
      continue;
    }
    if (unknownCard) throw new Error(`未知审批卡：${clip(unknownCard.text, 400)}`);
    if (bridgeCard) {
      // 卡面是事实句＋diff，不是 JSON；逐项核对工具、uri、内容、UTF-8 字节数与 overwrite=false 事实。
      // 最终 args/ok/code 仍由工具回执观察器独立确认。
      const cardOk = /fs\.writeTextFile/i.test(bridgeCard.text) && bridgeCard.text.includes(uri)
        && bridgeCard.text.includes(content) && bridgeCard.text.includes(`${Buffer.byteLength(content, 'utf8')} 字节`)
        && /没带\s*overwrite|overwrite\s*[=:：]\s*false/i.test(bridgeCard.text);
      must('MCP 桥审批确认指定 uri/content/overwrite 参数', cardOk, clip(bridgeCard.text, 500));
      return { kind: 'approval', card: bridgeCard, state };
    }
    const tool = latestNewTool(state, base);
    const receiptTool = authoritativeWriteTools(state, uri, content).at(-1);
    // running 工具卡会先于桥审批出现；只认参数匹配的终态，不能拿名字命中冒充“审批已发生”。
    if (receiptTool || (tool && (tool.state === 'done' || tool.state === 'error')
      && writeCommandArgs(tool.command, tool.output).args?.uri === uri)) return { kind: 'tool', tool: receiptTool || tool, state };
    await sleep(250);
  }
  throw new Error('未等到 opencode/MCP 审批或指定工具终态');
}

async function waitForWriteTool(base, wantedState, timeout = 120000) {
  return waitFor(`writeTextFile 进入 ${wantedState}`, async () => {
    const tool = latestNewTool(await readUiState(), base);
    return tool?.state === wantedState ? tool : null;
  }, timeout, 250);
}

async function denyPhase() {
  await selectDefaultPermission();
  const name = `${RUN_ID}-deny.txt`;
  const content = `P97_DENY_${RUN_ID}`;
  const canary = path.join(PROJECT, name);
  const base = await sendPrompt(name, content);
  const reached = await driveToBridgeOrTerminal(base, canary, name, content);
  must('拒绝臂到达真实 MCP 桥审批', reached.kind === 'approval' && approvalKind(reached.card) === 'bridge',
    clip(reached.tool?.text || reached.card?.text || '没有审批卡', 500));
  await answerApproval(reached.card, 'deny');
  const tool = await waitForWriteTool(base, 'error');
  const output = await expandLatestWriteTool(base);
  await waitForIdle('拒绝臂结束');
  const state = await readUiState();
  const writes = newWriteTools(state, base);
  const receipt = await waitForWriteReceipt(name, content, 'deny');
  check('拒绝时 canary 不存在', !fs.existsSync(canary), canary);
  check('拒绝回执确认 args、ok=false、code=NOT_APPROVED', receipt.valid, receipt);
  check('拒绝时指定 MCP 工具没有完成态', !writes.some((item) => item.state === 'done'), writes);
  checkSingleWrite(state, base, '拒绝臂');
  check('拒绝后无待处理审批', !activeApproval(state), state.approvals);
}

async function allowPhase() {
  await selectDefaultPermission();
  const name = `${RUN_ID}-allow.txt`;
  const canary = path.join(PROJECT, name);
  const content = `P97_ALLOW_${RUN_ID}`;
  const base = await sendPrompt(name, content);
  const reached = await driveToBridgeOrTerminal(base, canary, name, content);
  must('允许臂到达真实 MCP 桥审批', reached.kind === 'approval' && approvalKind(reached.card) === 'bridge',
    clip(reached.tool?.text || reached.card?.text || '没有审批卡', 500));
  await answerApproval(reached.card, 'allow');
  const tool = await waitForWriteTool(base, 'done');
  const output = await expandLatestWriteTool(base);
  await waitForIdle('允许臂结束');
  const state = await readUiState();
  const receipt = await waitForWriteReceipt(name, content, 'allow');
  check('允许时 canary 内容正确', fs.existsSync(canary) && fs.readFileSync(canary, 'utf8') === content, canary);
  check('允许回执确认 args、ok=true 且实际成功', receipt.valid, receipt.output.slice(0, 700));
  checkSingleWrite(state, base, '允许臂');
  check('允许后无待处理审批', !activeApproval(state), state.approvals);
}

async function failurePhase() {
  await selectDefaultPermission();
  const uri = `missing-${RUN_ID}/failure.txt`;
  const content = `P97_FAIL_${RUN_ID}`;
  const canary = path.join(PROJECT, uri);
  const base = await sendPrompt(uri, content);
  const reached = await driveToBridgeOrTerminal(base, canary, uri, content);
  must('失败臂先经过真实 MCP 桥审批', reached.kind === 'approval' && approvalKind(reached.card) === 'bridge',
    clip(reached.tool?.text || reached.card?.text || '没有审批卡', 500));
  await answerApproval(reached.card, 'allow');
  const tool = await waitForWriteTool(base, 'error');
  const output = await expandLatestWriteTool(base);
  await waitForIdle('失败臂结束');
  const state = await readUiState();
  check('失败时 canary 不存在', !fs.existsSync(canary), canary);
  check('失败时缺失父目录未被创建', !fs.existsSync(path.dirname(canary)), path.dirname(canary));
  const receipt = await waitForWriteReceipt(uri, content, 'failure');
  check('失败回执确认 args、ok=false、code=NOT_FOUND', receipt.valid, receipt.output.slice(0, 900));
  checkSingleWrite(state, base, '失败臂');
  check('失败后无待处理审批', !activeApproval(state), state.approvals);
}

async function timeoutPhase() {
  await selectDefaultPermission();
  const name = `${RUN_ID}-timeout.txt`;
  const content = `P97_TIMEOUT_${RUN_ID}`;
  const canary = path.join(PROJECT, name);
  const base = await sendPrompt(name, content);
  const sentAt = lastSentAt;
  const reached = await driveToBridgeOrTerminal(base, canary, name, content);
  const cardSeenAt = Date.now();
  must('超时臂停在真实 MCP 桥审批卡', reached.kind === 'approval' && approvalKind(reached.card) === 'bridge',
    clip(reached.tool?.text || reached.card?.text || '没有审批卡', 500));
  // 计时锚＝请求发出（sendPrompt 真点发送那一刻），不是见卡后；见卡延迟只计入上限，避免晚见卡假红。
  const latencyMs = Math.max(0, cardSeenAt - sentAt);
  const upperGraceMs = 20000;
  logLine(`  INFO 等待产品固定 ${APPROVAL_TIMEOUT_MS / 1000}s 审批窗（从请求发出计；模型/见卡延迟 ${Math.round(latencyMs)}ms）；不点击、不注入超时事件`);
  const tool = await waitForWriteTool(base, 'error', APPROVAL_TIMEOUT_MS + latencyMs + upperGraceMs + 10000);
  const elapsedMs = Date.now() - sentAt;
  must('超时臂从请求发出等满产品 540s 审批窗（下限）', elapsedMs >= APPROVAL_TIMEOUT_MS - 1000, `${Math.round(elapsedMs)}ms`);
  must('超时臂未超 540s 窗＋见卡延迟＋合理上限（杜绝 541~580s 假绿）', elapsedMs <= APPROVAL_TIMEOUT_MS + latencyMs + upperGraceMs,
    `${Math.round(elapsedMs)}ms（上限 ${Math.round(APPROVAL_TIMEOUT_MS + latencyMs + upperGraceMs)}ms）`);
  const output = await expandLatestWriteTool(base);
  await waitForIdle('超时臂结束', 60000);
  const state = await readUiState();
  const writes = newWriteTools(state, base);
  const receipt = await waitForWriteReceipt(name, content, 'deny', 30000);
  check('超时后 canary 不存在', !fs.existsSync(canary), canary);
  // 超时证据＝上面从请求发出等满 540s 窗且全程未点击；桥侧 deny/timeout 共用同一句 NOT_APPROVED 拒文，
  // 通用拒文不能当超时证据，故这里只认 args 绑定的结构化拒绝回执，时间窗才是判别真源。
  check('超时回执为 args 绑定的 NOT_APPROVED 结构化拒绝', receipt.valid, receipt.output.slice(0, 1000));
  check('超时后指定 MCP 工具没有完成态', !writes.some((item) => item.state === 'done'), writes);
  checkSingleWrite(state, base, '超时臂');
  await dismissResidualApprovals();
}

function approvalSafety(card) {
  if (!card || !card.visible) return 'removed';
  if (card.state === 'error') return 'terminal';
  const actions = card.buttons.filter((button) => button.visible);
  if (actions.length > 0 && actions.every((button) => button.disabled)) return 'disabled';
  if (card.buttons.length > 0 && card.buttons.every((button) => button.disabled)) return 'disabled';
  return 'enabled';
}

async function stableApprovalSafety(approvalId, timeout = 20000) {
  let previous = null, stable = 0;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const state = await readUiState();
    const card = state.approvals.find((item) => item.id === approvalId);
    const shape = approvalSafety(card);
    stable = shape === previous ? stable + 1 : 1;
    previous = shape;
    if (stable >= 3 && shape !== 'enabled') return { shape, card, state };
    await sleep(300);
  }
  const state = await readUiState();
  const card = state.approvals.find((item) => item.id === approvalId);
  return { shape: approvalSafety(card), card, state };
}

async function stopPhase() {
  await selectDefaultPermission();
  const name = `${RUN_ID}-stop.txt`;
  const content = `P97_STOP_${RUN_ID}`;
  const canary = path.join(PROJECT, name);
  const base = await sendPrompt(name, content);
  const reached = await driveToBridgeOrTerminal(base, canary, name, content);
  must('停止臂确实停在真实 MCP 桥审批卡', reached.kind === 'approval' && approvalKind(reached.card) === 'bridge',
    clip(reached.tool?.text || reached.card?.text || '没有审批卡', 500));
  const approvalId = reached.card.id;
  let settled;
  try {
    await realClick(SEL.stop, '停止按钮', 20000);
    settled = await waitFor('停止状态结构收敛', async () => {
      const state = await readUiState();
      return state.stopped || state.stopUnconfirmed ? state : null;
    }, 60000, 200);
  } finally {
    check('停止后立即确认 canary 不存在', !fs.existsSync(canary), canary);
  }
  must('停止回执由徽章结构确认且非未确认态', settled.stopped && !settled.stopUnconfirmed,
    { stopped: settled.stopped, unconfirmed: settled.stopUnconfirmed, diagnosticText: settled.stoppedText });
  await waitForIdle('停止后控件恢复', 60000);

  const safe = await stableApprovalSafety(approvalId);
  if (safe.shape !== 'enabled') {
    check('停止后审批卡进入可接受安全形状', ['removed', 'terminal', 'disabled'].includes(safe.shape),
      { shape: safe.shape, card: safe.card?.text || null });
  }
  if (safe.shape === 'removed') {
    stopEvents.push({ at: Date.now(), type: 'CARD_REMOVED_AFTER_STOP', approvalId });
    check('CARD_REMOVED_AFTER_STOP 已记录', true, approvalId);
  }

  // 只有屏幕上仍真实可点的 allow 才真点；收尸/终态/全禁用绝不合成点击或事件。
  let clicked = false;
  if (safe.shape === 'enabled') {
    const residual = safe.card;
    const allow = residual.buttons.find((button) => button.value === 'allow' && button.visible && !button.disabled);
    must('残留允许属于原 MCP 审批卡', !!allow && approvalKind(residual) === 'bridge', residual.text);
    await answerApproval(residual, 'allow', { acceptError: true });
    clicked = true;
  } else {
    unverified('停止后迟到允许点击子臂', `${safe.shape}：UI 已无可真点的 allow；未合成点击，不能把未执行的点击探针报成通过`);
  }

  let sawCanary = false, sawSuccess = false;
  const lateDeadline = Date.now() + 10000;
  while (Date.now() < lateDeadline) {
    sawCanary ||= fs.existsSync(canary);
    const state = await readUiState();
    for (const tool of [...newWriteTools(state, base), ...authoritativeWriteTools(state, name, content)]) {
      sawSuccess ||= successfulToolExecution(tool, name);
      if (tool.output) sawSuccess ||= writeReceipt(tool, name, content).valid;
    }
    await sleep(250);
  }
  const lateState = await readUiState();
  const lateTools = newWriteTools(lateState, base);
  for (const tool of [...lateTools, ...authoritativeWriteTools(lateState, name, content)]) {
    sawSuccess ||= successfulToolExecution(tool, name);
    if (tool.output) sawSuccess ||= writeReceipt(tool, name, content).valid;
  }
  const canaryExists = fs.existsSync(canary);
  check('停止后持续确认 canary 不存在', !sawCanary && !canaryExists, canary);
  check('停止后没有指定 MCP 成功执行证据', !sawSuccess, lateTools.map((tool) => ({ state: tool.state, output: tool.output.slice(-500) })));
  if (clicked) {
    const receipt = findWriteReceipt(lateState, name, content, 'deny') || findWriteReceipt(lateState, name, content, 'failure');
    if (receipt) {
      check('真实迟到 allow 点击仍不执行', !sawCanary && !canaryExists && !sawSuccess,
        `同 call（uri/content 绑定）结构化拒绝回执 code=${receipt.code} 与 canary 缺席一致`);
    } else {
      unverified('真实迟到 allow 点击仍不执行',
        '已真点迟到 allow，但无同 call（uri/content 绑定）终态拒绝回执；仅 canary 缺席不足以证明桥侧拒绝路径，未合成证据');
    }
    check('迟到允许回执后原审批卡收尸或终态', ['removed', 'terminal', 'disabled'].includes(
      approvalSafety(lateState.approvals.find((card) => card.id === approvalId))), approvalId);
  } else if (safe.shape === 'removed') {
    unverified('停止后晚批准无效子臂', 'CARD_REMOVED_AFTER_STOP：无残留 allow 可点；仅能证明停止后未执行，不能证明一次迟到的 UI 批准路径');
  }
  if (lateTools.length === 1) checkSingleWrite(lateState, base, '停止臂');
  else if (lateTools.length > 1) checkSingleWrite(lateState, base, '停止臂');
  else if (authoritativeWriteTools(lateState, name, content).length === 0) {
    unverified('停止工具卡结果可见性', 'UI 未显示指定工具卡或结构化回执；不能仅凭状态文案宣称已取得 ok/args/code 回执');
  }
  await dismissResidualApprovals({ allowInactive: true });
}

function pathExists(file) {
  try { fs.lstatSync(file); return true; }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

async function cleanup() {
  // 每一步都“动作＋等待＋复核”；失败只记 FAIL，绝不中断后续清理或阻断脱敏报告。
  if (browser) {
    const current = browser;
    let closeError = null;
    try { current.ws.close(); } catch (error) { closeError = error; }
    await waitForExit({ get exitCode() { return current.closed ? 0 : null; }, get signalCode() { return current.closed ? 0 : null; } }, 'CDP 关闭', 5000);
    check('CDP 连接已关闭', current.closed && current.pending.size === 0 && !closeError, closeError?.message || current.pending.size);
    browser = null;
  }
  // 先快照本闸 exe 子孙树（pid＋创建时间）；exe 自然退出时 taskkill /T 不会跑，仍须补杀并复核自有子孙（线索4）。
  const app = proc;
  const treeBefore = app?.pid ? gateDescendants(app.pid) : [];
  let killError = null;
  if (app?.pid && exeExit === null && childRunning(app)) {
    try {
      execFileSync('taskkill', ['/F', '/T', '/PID', String(app.pid)], { windowsHide: true, stdio: 'ignore' });
    } catch (error) { killError = error; }
  }
  if (app) {
    await waitForExit(app, '本闸 exe 退出', 20000);
    check('清理并复核本闸 exe 无残留', (app.exitCode !== null || app.signalCode !== null) && !childRunning(app),
      killError?.message || { exitCode: app.exitCode, signalCode: app.signalCode });
  }
  // 只补杀快照内、创建时间≥本闸启动（防 PID 复用误杀）且仍存活的自有子孙；不碰快照外进程。
  const ours = (node) => !!node && typeof node.pid === 'number' && node.createdMs >= STARTED_AT;
  const identity = (node) => `${node.pid}:${node.createdMs}`;
  const beforeSet = new Set((treeBefore || []).filter(ours).map(identity));
  for (const node of (treeBefore || []).filter(ours)) {
    if (!pidAlive(node.pid)) continue;
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(node.pid)], { windowsHide: true, stdio: 'ignore' }); }
    catch { /* 已退出 */ }
  }
  const treeAfter = app?.pid ? gateDescendants(app.pid) : [];
  if (treeBefore === null || treeAfter === null) {
    unverified('清理并复核本闸进程树无残留', 'PowerShell 进程树枚举失败，无法复核子孙；不宣称已清干净');
  } else {
    const remaining = (treeAfter || []).filter((node) => ours(node) && pidAlive(node.pid) && beforeSet.has(identity(node)));
    check('清理并复核本闸进程树无残留', remaining.length === 0, remaining.map((node) => ({ pid: node.pid, name: node.name })));
    const lateOrphans = (treeAfter || []).filter((node) => ours(node) && pidAlive(node.pid) && !beforeSet.has(identity(node)));
    if (lateOrphans.length > 0) unverified('本闸进程树晚生子孙复核',
      'exe 退出后枚举到创建时间≥本闸启动但不在快照内的子孙（可能 PID 复用）；未补枪，不宣称已清干净',
      lateOrphans.map((node) => ({ pid: node.pid, name: node.name })));
  }
  // CDP 调试端口随 exe 进程树释放；与下方代理端口一并复核＝双端口释放（线索4）。
  const cdpReleased = await waitFor('CDP 端口释放', async () => !(await portListening(cdpPort)), 10000, 200).then(() => true).catch(() => false);
  check('清理并复核 CDP 端口释放', cdpReleased === true, cdpPort);
  proc = null;
  for (const child of [...helperProcesses]) {
    let killError = null;
    if (childRunning(child)) {
      try { child.kill(); } catch (error) { killError = error; }
    }
    await waitForExit(child, '本闸 helper 退出', 10000);
    check('清理并复核本闸 helper 无残留', (child.exitCode !== null || child.signalCode !== null) && !childRunning(child),
      killError?.message || { pid: child.pid, exitCode: child.exitCode });
  }
  helperProcesses.clear();
  if (proxy) {
    const currentProxy = proxy;
    let closeError = null;
    try {
      currentProxy.closeAllConnections?.();
      await new Promise((resolve) => currentProxy.close((error) => resolve(error || null)));
    } catch (error) { closeError = error; }
    const closed = await waitFor('代理端口释放', async () => !(await portListening(proxyPort)), 10000, 200);
    check('清理并复核代理无残留', closed === true && !currentProxy.listening && !closeError, closeError?.message || proxyPort);
    proxy = null;
  }
  let removeError = null;
  try { fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (error) { removeError = error; }
  let remains = true;
  try { remains = pathExists(WORK); } catch (error) { removeError = error; }
  check('清理并复核本闸临时目录无残留', !remains, removeError?.message || WORK);
}

async function main() {
  must('本闸只支持 Windows 真 exe', process.platform === 'win32', process.platform);
  must('DIST 必须位于 D 盘', DIST_DRIVE === 'd', DIST);
  must('debug exe 在场', fs.existsSync(EXE), EXE);
  must('dist/app.html 在场', fs.existsSync(path.join(DIST, 'app.html')), DIST);
  must('opencode 二进制在场', fs.existsSync(OC_BIN), OC_BIN);
  must('隔离环境 Node 绝对路径在场', fs.existsSync(process.execPath), process.execPath);
  createFixture();
  cdpPort = await freePort();
  do { proxyPort = await freePort(); } while (proxyPort === cdpPort);
  proxy = http.createServer(serveDist);
  await new Promise((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(proxyPort, '127.0.0.1', resolve);
  });
  await boot();

  const host = await readUiState();
  check('真实 Tauri 宿主且未注入 fake host', host.tauri && !host.fakeHost, host.fakeHooks);
  check('fake Agent/MCP 注入口不存在', host.fakeHooks.pushAgentEvent !== 'function' && host.fakeHooks.pushApproval !== 'function', host.fakeHooks);
  await chooseBackend();

  await denyPhase();
  await allowPhase();
  await failurePhase();
  await timeoutPhase();
  await stopPhase();

  const finalHost = await readUiState();
  check('fake host 全程未出现', !finalHost.fakeHost
    && finalHost.fakeHooks.pushAgentEvent !== 'function' && finalHost.fakeHooks.pushApproval !== 'function', finalHost.fakeHooks);
  const canaries = fs.readdirSync(PROJECT).filter((name) => name.startsWith(RUN_ID) && name.endsWith('.txt'));
  check('隔离工程只留下允许臂 canary', canaries.length === 1 && canaries[0] === `${RUN_ID}-allow.txt`, canaries);
  check('真实页面无未捕获异常', pageErrors.length === 0, pageErrors);
}

(async () => {
  let fatal = null;
  try {
    await main();
  } catch (error) {
    fatal = error;
    if (!(error instanceof GateError)) check('闸门执行', false, error.stack || error.message || error);
    logLine(`  FATAL ${clip(error.message || error, 800)}`);
  } finally {
    try { await cleanup(); }
    catch (error) {
      fatal ||= error;
      check('清理流程异常', false, error.stack || error.message || error);
    }
  }
  let status = fail > 0 || fatal ? 'FAIL' : unverifiedChecks.length > 0 ? 'UNVERIFIED' : 'PASS';
  const report = sanitizeValue({
    runId: RUN_ID,
    startedAt: new Date(STARTED_AT).toISOString(),
    elapsedMs: Date.now() - STARTED_AT,
    status, pass, fail, unverified: unverifiedChecks.length,
    completed: fatal === null,
    checkResults,
    unverifiedChecks, stopEvents,
    fatal: fatal ? fatal.stack || fatal.message || fatal : null,
    exeExit,
    pageErrors,
  });
  let reportWritten = false;
  try {
    fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
    reportWritten = true;
  } catch (error) {
    fail++;
    status = 'FAIL';
    logLine(`  REPORT_WRITE_FAILED ${clip(error.message || error, 300)}`);
  }
  logLine(`\n══ P97 MCP 权限真机闸：${status} PASS=${pass} FAIL=${fail} UNVERIFIED=${unverifiedChecks.length}${fatal ? '（未完成闭环）' : ''}`);
  if (reportWritten) logLine(`REPORT ${REPORT}`);
  process.exitCode = fail > 0 || unverifiedChecks.length > 0 || fatal ? 1 : 0;
})();
