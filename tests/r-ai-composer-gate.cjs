'use strict';

// AI composer 真窗闸：只验 UI 与真实宿主状态，不注入假宿主、不伪造模型、不联网。
// 唯一 agent 请求是内置 mock 后端的一轮纯文本消息，用于产生真实引用动作；API/key 均不读取、不填写。
// 跑法：主代理先 cargo build，再 `node tests/r-ai-composer-gate.cjs`。
// Vite 1420 已在跑就复用；否则自起。WebView2 使用本目录下 D 盘独立 profile 与随机 CDP 端口。
// 所有点击走 CDP Input.dispatchMouseEvent，所有键盘走 Input.dispatchKeyEvent；⛔ DOM click / selectOption。
// 清理只 taskkill /F /T /PID 自己 spawn 的进程树；⛔ /IM 宽杀；复用来的 Vite 不动。
//
// 选择器契约（主产品代理承诺）：
//   [data-workbench-ai-add-file] [data-workbench-ai-add-path]
//   [data-workbench-ai-context-chip] [data-workbench-ai-attachment-remove]
//   [data-workbench-ai-permission] [data-workbench-ai-model-picker]
//   [data-workbench-ai-manage-models] [data-workbench-ai-config-toggle]
// 额外假设：输入框仍是 panel 内 textarea/contenteditable；切 Claude 优先用既有
//   [data-workbench-ai-backend]（原生 select 只用鼠标+键盘操作），旧脸可用
//   [data-workbench-ai-choose-claude] 兜底；权限菜单六档沿用 Rust PERMISSION_MODES。

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const ORACLE = require('./_sweepOracle.cjs');
const { waitForNativeWebViewGeometry, restoreNormalWindow, setNormalWindowBounds } = require('./_nativeWindow.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const TMP = path.join(ROOT, '.tmpbuild');
const VITE_PORTS = ['127.0.0.1', 'localhost'];
const VITE_PATHS = VITE_PORTS.map((host) => `http://${host}:1420/app.html`);

const SEL = {
  panel: '[data-workbench-ai-panel]',
  dock: '[data-workbench-ai]',
  addFile: '[data-workbench-ai-add-file]',
  addPath: '[data-workbench-ai-add-path]',
  chip: '[data-workbench-ai-context-chip]',
  chipRemove: '[data-workbench-ai-context-chip] [data-workbench-ai-attachment-remove]',
  permission: '[data-workbench-ai-permission]',
  permissionConfirm: '[data-workbench-ai-permission-confirm]',
  permissionConfirmCancel: '[data-workbench-ai-permission-confirm-cancel]',
  permissionConfirmAccept: '[data-workbench-ai-permission-confirm-accept]',
  model: '[data-workbench-ai-model-picker]',
  modelInput: '[data-workbench-ai-model]',
  modelManage: '[data-workbench-ai-manage-models]',
  configToggle: '[data-workbench-ai-config-toggle]',
  connectionConfig: '[data-workbench-ai-connection-config]',
  backend: '[data-workbench-ai-backend]',
  chooseClaude: '[data-workbench-ai-choose-claude]',
  stop: '[data-workbench-ai-stop]',
  send: '[data-workbench-ai-send]',
  messageQuote: '[data-workbench-ai-message-quote]',
  composerQuote: '[data-workbench-ai-composer-quote]',
  composerQuoteText: '[data-workbench-ai-composer-quote-text]',
  composerQuoteDismiss: '[data-workbench-ai-composer-quote-dismiss]',
};
const CONTROL_SELECTORS = [SEL.addFile, SEL.addPath, SEL.permission, SEL.model, SEL.modelManage];
const INPUT_SELECTORS = ['[data-workbench-ai-input]', '[data-workbench-ai-composer] textarea', `${SEL.panel} textarea`, `${SEL.panel} [contenteditable="true"]`];
const PERMISSION_MODES = ['default', 'acceptEdits', 'plan', 'auto', 'dontAsk', 'bypassPermissions'];
const MODAL_SELECTOR = '[data-workbench-palette],[data-fs-dialog],[data-quick-pick],[data-quick-confirm],[aria-modal="true"],[role="dialog"],[data-workbench-ai-file-picker]';

if (path.parse(ROOT).root.toUpperCase() !== 'D:\\') throw new Error(`本闸要求 D 盘仓库，实际根：${ROOT}`);
fs.mkdirSync(TMP, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const RUN = `ai-composer-gate-${stamp}-${process.pid}`;
const MCP_NONCE = RUN.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 32);
const WORK = path.join(TMP, RUN);
const PROFILE = path.join(WORK, 'webview2-profile');
const PROJECT = path.join(WORK, 'project');
const LOG = path.join(TMP, `${RUN}.log`);
const EXE_LOG = path.join(TMP, `${RUN}-exe.log`);
const VITE_LOG = path.join(TMP, `${RUN}-vite.log`);

const started = Date.now();
const log = (line) => {
  const text = `[t+${String(Date.now() - started).padStart(7)}ms] ${line}`;
  console.log(text);
  try { fs.appendFileSync(LOG, text + '\n'); } catch { /* 日志失败不掩盖闸门结论 */ }
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let pass = 0;
let fail = 0;
const check = (name, condition, detail) => {
  if (condition) { pass++; log(`  PASS ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`); }
  else { fail++; log(`  FAIL ${name}${detail ? ' — ' + String(detail).slice(0, 360) : ''}`); }
};
const must = (name, condition, detail) => {
  if (!condition) throw new Error(`${name}${detail ? '：' + String(detail).slice(0, 300) : ''}`);
  return true;
};

async function waitFor(label, fn, timeout = 15000, stepMs = 150) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) { last = error; }
    await sleep(stepMs);
  }
  throw new Error(`${label} 超时${last ? '：' + String(last.message || last).slice(0, 180) : ''}`);
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(600);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

async function chooseCdpPort() {
  const fixed = process.env.AI_COMPOSER_GATE_CDP_PORT;
  if (fixed) {
    const port = Number(fixed);
    must('CDP 端口', Number.isInteger(port) && port > 0 && port < 65536, fixed);
    must('指定 CDP 端口必须空闲', !(await portOpen(port)), `端口 ${port} 已被占用；不接管、不杀别人的进程`);
    return port;
  }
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
      if (message.error) item.reject(new Error(`${item.method}: ${message.error.message || JSON.stringify(message.error)}`));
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
  send(method, params = {}, timeoutMs = 15000) {
    if (this.closed) return Promise.reject(new Error('CDP 已关闭'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} 超时`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

let cdp = null;
let evalExpr = null;
const pageErrors = [];
async function connectCdp(port, proc) {
  const target = await waitFor('CDP app.html 目标', async () => {
    if (proc.exitCode !== null || proc.signalCode !== null) throw new Error(`exe 提前退出：${proc.exitCode ?? proc.signalCode}`);
    const response = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (!response || !response.ok) return null;
    const list = await response.json().catch(() => []);
    return list.find((entry) => entry.type === 'page' && /app\.html(?:[?#]|$)/.test(entry.url || '')) || null;
  }, 90000, 1000);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  cdp = new Cdp(ws);
  await cdp.open();
  evalExpr = async (expression) => {
    const response = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) {
      throw new Error('页内读取失败：' + String(response.exceptionDetails.exception?.description || response.exceptionDetails.text).slice(0, 260));
    }
    return response.result?.value;
  };
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Input.enable').catch(() => {});
  // 只记真实页内异常；provider 缺席产生的 console/network 噪声不冒充产品失败。
  ws.addEventListener('message', (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params?.exceptionDetails || {};
      const frames = (details.stackTrace?.callFrames || []).map((frame) => `${frame.functionName || '<anonymous>'}@${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`).join(' | ');
      const text = [String(details.exception?.description || details.text || 'unknown exception'), frames].filter(Boolean).join(' :: ');
      pageErrors.push(text.slice(0, 900));
      log(`  [pageerror] ${text.slice(0, 700)}`);
    }
  });
  log(`CDP 已连真实 WebView2：${target.url}`);
}

async function probeSelector(selector) {
  return evalExpr(`(() => {
    const selector = ${JSON.stringify(selector)};
    const items = Array.from(document.querySelectorAll(selector)).map((el, index) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const inViewport = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      const visible = inViewport && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
      const hitEl = visible ? document.elementFromPoint(x, y) : null;
      const data = {};
      let dataKeys = 0;
      for (const a of Array.from(el.attributes)) if (a.name.startsWith('data-') && dataKeys < 24) {
        data[a.name] = String(a.value).slice(0, 180);
        dataKeys++;
      }
      return {
        index, tag: el.tagName, visible, hit: !!(hitEl && (hitEl === el || el.contains(hitEl))),
        disabled: !!(el.matches?.(':disabled') || el.getAttribute('aria-disabled') === 'true'), text: String(el.innerText || el.textContent || '').trim().slice(0, 180),
        title: el.getAttribute('title') || '', ariaLabel: el.getAttribute('aria-label') || '',
        expanded: el.getAttribute('aria-expanded'), checked: el.getAttribute('aria-checked'), value: el.value ?? null, data,
        box: { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom, cx: x, cy: y },
      };
    });
    return { selector, count: items.length, items };
  })()`);
}

async function waitControl(selector, timeout = 12000, includeDisabled = false) {
  return waitFor(`控件可见${includeDisabled ? '（允许禁用态）' : '且可点击'} ${selector}`, async () => {
    const probe = await probeSelector(selector);
    return probe.items.find((item) => item.visible && item.hit && (includeDisabled || !item.disabled)) || null;
  }, timeout, 120);
}

async function clickAt(point, label) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.cx, y: point.cy, button: 'none', buttons: 0, pointerType: 'mouse' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.cx, y: point.cy, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.cx, y: point.cy, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  log(`  [mouse] ${label || point.cx + ',' + point.cy}`);
}

async function clickSelector(selector, timeout = 12000) {
  const control = await waitControl(selector, timeout);
  await clickAt(control.box, selector);
  return control;
}
async function nativePopupSelect(targetId, label) {
  must('原生弹层选择需要本闸 exe', exeProc?.pid, label);
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName UIAutomationClient; $root=[System.Windows.Automation.AutomationElement]::RootElement; $pidCondition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,${exeProc.pid}); $window=@($root.FindAll([System.Windows.Automation.TreeScope]::Children,$pidCondition) | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Window' } | Sort-Object { $_.Current.BoundingRectangle.Width*$_.Current.BoundingRectangle.Height } -Descending)[0]; if (-not $window) { throw 'gate window not found' }; $w=$window.Current.BoundingRectangle; $elements=$root.FindAll([System.Windows.Automation.TreeScope]::Subtree,[System.Windows.Automation.Condition]::TrueCondition); $match=@($elements | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.ListItem' -and $_.Current.Name -like '*${targetId}*' -and $_.Current.BoundingRectangle.Width -gt 0 -and $_.Current.BoundingRectangle.Height -gt 0 -and $_.Current.BoundingRectangle.Left -ge $w.Left-4 -and $_.Current.BoundingRectangle.Right -le $w.Right+4 -and $_.Current.BoundingRectangle.Top -ge $w.Top-4 -and $_.Current.BoundingRectangle.Bottom -le $w.Bottom+220 })[0]; if (-not $match) { throw 'native option not found: ${targetId}' }; $pattern=$match.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern); $pattern.Select(); $r=$match.Current.BoundingRectangle; Write-Output ("{0},{1},{2},{3}" -f $r.Left,$r.Top,$r.Width,$r.Height);`;
  const result = await new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${label} UIA 选择超时`)); }, 15000);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`${label} UIA 选择失败 ${code}: ${stderr.slice(0, 220)}`));
    });
  });
  log(`  [native-select] ${label} @ ${result}`);
}

const KEY_INFO = {
  Escape: { code: 'Escape', vk: 27 }, Enter: { code: 'Enter', vk: 13 }, Home: { code: 'Home', vk: 36 },
  End: { code: 'End', vk: 35 }, ArrowDown: { code: 'ArrowDown', vk: 40 }, ArrowUp: { code: 'ArrowUp', vk: 38 }, Tab: { code: 'Tab', vk: 9 },
  Backspace: { code: 'Backspace', vk: 8 }, KeyA: { code: 'KeyA', vk: 65 },
};
async function pressKey(key, modifiers = 0) {
  const info = KEY_INFO[key];
  must('闸门按键表', info, key);
  const base = { key, code: info.code, windowsVirtualKeyCode: info.vk, nativeVirtualKeyCode: info.vk, modifiers };
  await cdp.send('Input.dispatchKeyEvent', { ...base, type: 'keyDown' });
  await cdp.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
  log(`  [key] ${key}`);
}

async function screenshot(name) {
  const result = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const file = path.join(TMP, `${RUN}-${name}.png`);
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
  log(`  [shot] ${file}`);
  return file;
}

async function inputProbe() {
  for (const selector of INPUT_SELECTORS) {
    const probe = await probeSelector(selector);
    const input = probe.items.find((item) => item.visible && item.hit);
    if (input) return { ...input, selector };
  }
  return null;
}

async function composerReadout() {
  return evalExpr(`(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const inputSelectors = ${JSON.stringify(INPUT_SELECTORS)};
    const input = inputSelectors.map((s) => document.querySelector(s)).find(visible);
    const quote = document.querySelector(${JSON.stringify(SEL.composerQuoteText)});
    const send = document.querySelector(${JSON.stringify(SEL.send)});
    return {
      text: input ? ('value' in input ? input.value : input.innerText) : null,
      chips: Array.from(document.querySelectorAll(${JSON.stringify(SEL.chip)})).filter(visible)
        .map((el) => ({ text: String(el.innerText || el.textContent || '').trim(), path: el.getAttribute('data-workbench-ai-attachment') || el.getAttribute('title') || '' })),
      quoteVisible: visible(quote),
      quoteText: quote ? String(quote.innerText || quote.textContent || '').trim() : '',
      sendVisible: visible(send), sendDisabled: !send || send.disabled,
      stopVisible: visible(document.querySelector(${JSON.stringify(SEL.stop)})),
      messageQuotes: Array.from(document.querySelectorAll(${JSON.stringify(SEL.messageQuote)})).filter(visible)
        .map((el) => ({ disabled: !!el.disabled, label: el.getAttribute('aria-label') || '' })),
    };
  })()`);
}

async function focusReadout(selector) {
  return evalExpr(`(() => {
    const el = document.activeElement;
    if (!el) return { matches: false };
    const cs = getComputedStyle(el);
    return {
      matches: el.matches(${JSON.stringify(selector)}),
      tag: el.tagName, label: el.getAttribute('aria-label') || '',
      expanded: el.getAttribute('aria-expanded'),
      outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor,
      boxShadow: cs.boxShadow,
    };
  })()`);
}

async function clearComposerText() {
  const input = await inputProbe();
  must('清空草稿需要输入框', input);
  await clickAt(input.box, 'composer 输入框');
  await pressKey('KeyA', 2);
  await pressKey('Backspace');
  await waitFor('草稿文本清空', async () => (await composerReadout()).text === '', 5000, 100);
}

async function closeAIPanel() {
  const toggle = await waitControl('[data-workbench-toggle-aux]');
  await clickAt(toggle.box, '关闭 AI 面板');
  await waitFor('AI 面板关闭', async () => !(await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.panel)})`)), 10000, 120);
}

async function reopenAIPanel() {
  const toggle = await waitControl('[data-workbench-toggle-aux]');
  await clickAt(toggle.box, '重开 AI 面板');
  await waitFor('AI 面板重开', async () => !!(await inputProbe()), 15000, 150);
}

function instancePipeName() {
  const root = fs.realpathSync(PROJECT).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const hash = crypto.createHash('sha1').update(root).digest('hex').slice(0, 12);
  return `\\\\.\\pipe\\vv-mcp-${hash}-${MCP_NONCE}-p${exeProc.pid}`;
}

function callInstancePipe(tool, args) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(instancePipeName());
    const id = `ai-composer-gate-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let buffer = Buffer.alloc(0);
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error); else resolve(value);
    };
    socket.setTimeout(8000);
    socket.once('error', (error) => finish(error));
    socket.once('timeout', () => finish(new Error(`${tool} 实例管超时`)));
    socket.once('connect', () => socket.write(JSON.stringify({ id, tool, args }) + '\n'));
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const newline = buffer.indexOf(0x0a);
      if (newline < 0) return;
      try { finish(null, JSON.parse(buffer.subarray(0, newline).toString('utf8'))); }
      catch (error) { finish(error); }
    });
  });
}

async function realStatus() {
  const id = `ai-composer-gate-status-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const result = await evalExpr(`(async () => {
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.core || !tauri.event) return { error: '真实 Tauri 桥缺席' };
    let off = null;
    let timer = null;
    let resolveReply = null;
    try {
      const reply = new Promise((resolve) => { resolveReply = resolve; });
      off = await tauri.event.listen('vvh-message', (event) => {
        const p = event && event.payload;
        if (!p || p.id !== ${JSON.stringify(id)}) return;
        clearTimeout(timer);
        if (p.ok) resolveReply({ data: p.data }); else resolveReply({ error: p.error || 'status 失败' });
      });
      timer = setTimeout(() => resolveReply({ error: '真实 status 超时' }), 12000);
      tauri.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: 'status', args: {} }) })
        .catch((error) => { clearTimeout(timer); resolveReply({ error: String(error && error.message || error) }); });
      return await reply;
    } catch (error) { return { error: String(error && error.message || error) }; }
    finally { if (off) { try { off(); } catch { /* 已关窗 */ } } }
  })()`);
  must('读取真实宿主 status', result && result.data && !result.error, result?.error);
  return result.data;
}

async function controlsReadout() {
  const input = await inputProbe();
  must('AI 输入框', input, INPUT_SELECTORS.join(' / '));
  const rows = [];
  for (const selector of CONTROL_SELECTORS) {
    const probe = await probeSelector(selector);
    const control = probe.items.find((item) => item.visible) || null;
    rows.push({ selector, count: probe.count, control });
  }
  return { input, rows };
}

async function selectionUiState() {
  return evalExpr(`(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const box = (el) => { const r = el.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
    const panel = document.querySelector(${JSON.stringify(SEL.panel)});
    const modals = Array.from(document.querySelectorAll(${JSON.stringify(MODAL_SELECTOR)})).filter(visible);
    const knownInputs = ${JSON.stringify(INPUT_SELECTORS.concat([SEL.backend, '[data-workbench-ai-apikey]', '[data-workbench-ai-baseurl]']))};
    const inlineInputs = panel ? Array.from(panel.querySelectorAll('input')).filter((el) => visible(el) && !knownInputs.some((s) => el.matches(s))) : [];
    const lists = Array.from(document.querySelectorAll('[role="listbox"],[data-workbench-ai-file-list]')).filter(visible);
    const describe = (el) => ({
      tag: el.tagName, attrs: Array.from(el.attributes).filter((a) => a.name.startsWith('data-') || a.name === 'role')
        .map((a) => a.name + '=' + a.value).join('|'), text: String(el.innerText || el.textContent || '').trim().slice(0, 100),
    });
    const firstInput = inlineInputs[0] || modals.map((m) => m.querySelector('input,textarea,[role="combobox"]')).find(Boolean);
    return {
      count: modals.length + inlineInputs.length + lists.length,
      modals: modals.map(describe), inlineInputs: inlineInputs.map(describe), lists: lists.map(describe),
      focusRect: firstInput ? box(firstInput) : null,
    };
  })()`);
}

async function chipCount() {
  return evalExpr(`document.querySelectorAll(${JSON.stringify(SEL.chip)}).length`);
}

async function switchToBackend(id) {
  must('后端切换目标', ['mock', 'claude', 'opencode'].includes(id), id);
  const backend = await probeSelector(SEL.backend);
  const select = backend.items.find((item) => item.visible && !item.disabled);
  if (select) {
    const options = await evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.backend)})).map((el) => Array.from(el.options).map((o) => ({ value: o.value, label: o.text })))`);
    const values = options[0].map((option) => option.value);
    must(`${id} 后端选项在场`, values.includes(id), JSON.stringify(values));
    const current = await evalExpr(`document.querySelector(${JSON.stringify(SEL.backend)}).value`);
    if (current !== id) {
      const targetIndex = values.indexOf(id);
      log(`  [select] current=${current} target=${id} index=${targetIndex} values=${values.join(',')} box=${JSON.stringify(select.box)}`);
      await clickAt(select.box, SEL.backend);
      await sleep(350);
      await screenshot('backend-popup');
      await nativePopupSelect(id, `${id} 原生选项 ${targetIndex}`);
      await sleep(250);
      const value = await evalExpr(`document.querySelector(${JSON.stringify(SEL.backend)}).value`);
      must(`鼠标切到 ${id}`, value === id, `value=${value}`);
    }
  } else {
    must('旧脸后端切换只支持 Claude', id === 'claude', 'opencode 必须从当前原生后端选择器切换');
    const toggle = await waitControl(SEL.configToggle);
    if (toggle.expanded !== 'true') await clickAt(toggle.box, SEL.configToggle);
    await clickSelector(SEL.chooseClaude);
  }
  return waitFor(`真实 status 变为 ${id}`, async () => {
    const status = await realStatus();
    return status.agent?.backend === id ? status : null;
  }, 20000, 250);
}

async function permissionProbe() {
  return evalExpr(`(() => {
    const modes = ${JSON.stringify(PERMISSION_MODES)};
    const trigger = ${JSON.stringify(SEL.permission)};
    const visible = (el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const compact = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const modeOf = (el) => {
      const attrs = ['data-workbench-ai-permission-mode','data-workbench-ai-permission-option','data-permission-mode','data-value','value','aria-label','title']
        .map((name) => el.getAttribute(name)).filter(Boolean);
      for (const mode of modes) if (attrs.some((value) => compact(value) === compact(mode))) return mode;
      const raw = String(el.innerText || el.textContent || '').trim();
      const flat = compact(raw);
      for (const mode of modes) if (flat.includes(compact(mode))) return mode;
      if (/计划|规划/.test(raw)) return 'plan';
      if (/接受.{0,4}编辑|自动接受/.test(raw)) return 'acceptEdits';
      if (/不再询问|不询问|不要问/.test(raw)) return 'dontAsk';
      if (/跳过.{0,4}权限|完全访问|免确认|无确认/.test(raw)) return 'bypassPermissions';
      if (/默认/.test(raw)) return 'default';
      if (/自动/.test(raw)) return 'auto';
      return null;
    };
    const primary = '[role="menuitem"],[role="menuitemradio"],[role="option"],[data-workbench-ai-permission-mode],[data-workbench-ai-permission-option],[data-permission-mode]';
    const triggerEl = document.querySelector(trigger);
    // R852：菜单改挂到 composer 控制根（窄坞不再被 trigger 半栏 maxWidth 卡成 36px），
    // 不能再从 trigger.parentElement 里找——从文档根取那一张。
    const menu = document.querySelector('[data-vv-agent-menu]');
    const elements = menu ? Array.from(menu.querySelectorAll(primary)) : [];
    const found = {};
    for (const el of elements) {
      const mode = modeOf(el);
      if (!mode || found[mode] || !visible(el)) continue;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hitEl = document.elementFromPoint(x, y);
      if (!(hitEl && (hitEl === el || el.contains(hitEl)))) continue;
      found[mode] = {
        mode, text: String(el.innerText || el.textContent || '').trim().slice(0, 120),
        box: { cx: x, cy: y, x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom },
      };
    }
    return { items: Object.values(found), modes: Object.keys(found), triggerExpanded: triggerEl?.getAttribute('aria-expanded') ?? null };
  })()`);
}

async function apiConfigState() {
  return evalExpr(`(() => {
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
        && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const toggle = document.querySelector(${JSON.stringify(SEL.configToggle)});
    const settings = document.querySelector('[data-workbench-settings-overlay],[data-workbench-settings-shell]');
    return {
      toggleExpanded: toggle?.getAttribute('aria-expanded') === 'true',
      connectionConfigVisible: visible(document.querySelector(${JSON.stringify(SEL.connectionConfig)})),
      keyVisible: visible(document.querySelector('[data-workbench-ai-apikey]')),
      urlVisible: visible(document.querySelector('[data-workbench-ai-baseurl]')),
      modelInputVisible: visible(document.querySelector(${JSON.stringify(SEL.modelInput)})),
      providerChoicesVisible: visible(document.querySelector(${JSON.stringify(SEL.chooseClaude)}))
        || visible(document.querySelector(${JSON.stringify(SEL.chooseOpencode)})),
      settingsVisible: visible(settings),
      settingsText: visible(settings) ? String(settings.innerText || settings.textContent || '').slice(0, 500) : '',
    };
  })()`);
}
const apiConfigOpen = (state) => state.connectionConfigVisible
  || (state.toggleExpanded && (state.keyVisible || state.urlVisible || state.modelInputVisible || state.providerChoicesVisible))
  || (state.settingsVisible && /API|模型与连接|模型连接|provider|Claude|opencode|Anthropic|OpenAI/i.test(state.settingsText));

async function closeApiConfig() {
  let state = await apiConfigState();
  if (!apiConfigOpen(state)) return;
  if (state.settingsVisible) {
    await pressKey('Escape');
  } else {
    const toggle = await waitControl(SEL.configToggle);
    await clickAt(toggle.box, SEL.configToggle);
  }
  await waitFor('API 配置关闭', async () => !apiConfigOpen(await apiConfigState()), 8000, 120);
}

async function panelMetrics() {
  return evalExpr(`(() => {
    const panel = document.querySelector(${JSON.stringify(SEL.dock)}) || document.querySelector(${JSON.stringify(SEL.panel)});
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom, clientWidth: panel.clientWidth, scrollWidth: panel.scrollWidth };
  })()`);
}

async function visualSweep(label) {
  const result = await evalExpr(`(${ORACLE.toString()})(${JSON.stringify(ORACLE.OPTS)})`);
  const clean = result.invisible.length === 0 && result.covered.length === 0 && result.overflow.length === 0;
  check(label, clean, JSON.stringify({ counts: result.counts, invisible: result.invisible, covered: result.covered, overflow: result.overflow }));
  return result;
}

async function dividerProbe(panel) {
  return evalExpr(`(() => {
    const ai = document.querySelector(${JSON.stringify(SEL.dock)});
    if (!ai) return null;
    const a = ai.getBoundingClientRect();
    const visible = (el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.width <= 10 && r.height >= 200 && r.bottom > 0 && r.top < innerHeight
        && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const candidates = Array.from(document.querySelectorAll('[class*="resize"],[class*="split"],[role="separator"]')).filter(visible).map((el) => {
      const r = el.getBoundingClientRect();
      return { el, distance: Math.min(Math.abs(r.right - a.left), Math.abs(r.left - a.left)), r };
    }).filter((item) => item.distance <= 8).sort((x, y) => x.distance - y.distance);
    const item = candidates[0];
    if (!item) return null;
    const r = item.r;
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, distance: item.distance, className: item.el.className };
  })()`);
}

async function ensurePanelWidth(target = 320) {
  let metrics = await panelMetrics();
  must('AI 栏在场', metrics);
  if (Math.abs(metrics.width - target) <= 1) return metrics;
  const divider = await dividerProbe(metrics);
  must('找到 AI 栏可拖分隔条', divider, `当前宽=${metrics.width}，目标=${target}`);
  const dx = target - metrics.width;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: divider.cx, y: divider.cy, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
  for (let step = 1; step <= 12; step++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: divider.cx + dx * step / 12, y: divider.cy, button: 'left', buttons: 1, pointerType: 'mouse' });
    await sleep(35);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: divider.cx + dx, y: divider.cy, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  metrics = await waitFor(`AI 栏拖到 ${target}px`, async () => {
    const next = await panelMetrics();
    return Math.abs(next.width - target) <= 1 ? next : null;
  }, 8000, 120);
  log(`  [drag] AI 栏宽 → ${metrics.width}px（dx=${dx}）`);
  return metrics;
}

async function setViewportWidth(width) {
  const size = await evalExpr('({ height: innerHeight, dpr: devicePixelRatio })');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height: size.height, deviceScaleFactor: size.dpr, mobile: false,
  });
  await waitFor(`WebView 视口宽 → ${width}px`, async () => (await evalExpr('innerWidth')) === width, 8000, 80);
}

async function clearViewportWidth() {
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await waitFor('WebView 视口恢复原生宽度', async () => (await evalExpr('innerWidth')) === 800, 8000, 80);
}

async function narrowHeaderReadout() {
  return evalExpr(`(() => {
    const header = document.querySelector('[data-workbench-ai-header]');
    if (!header) return null;
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return { x: r.left, y: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom,
        visible: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0 };
    };
    const selectors = ['[data-workbench-ai-thread-select]', '[data-workbench-ai-thread-search]',
      '[data-workbench-ai-thread-rename]', '[data-workbench-ai-thread-more]', '[data-workbench-ai-thread-new]'];
    const h = header.getBoundingClientRect();
    const controls = selectors.map((selector) => {
      const el = document.querySelector(selector);
      return { selector, ...box(el), inside: !!el && el.getBoundingClientRect().left >= h.left - 1 && el.getBoundingClientRect().right <= h.right + 1 };
    });
    return { header: box(header), clientWidth: header.clientWidth, scrollWidth: header.scrollWidth,
      title: box(document.querySelector('[data-workbench-ai-header-title]')),
      mark: box(document.querySelector('[data-workbench-ai-header-mark]')), controls };
  })()`);
}

async function overflowReadout() {
  return evalExpr(`(() => {
    const panel = document.querySelector(${JSON.stringify(SEL.dock)}) || document.querySelector(${JSON.stringify(SEL.panel)});
    const inputSelectors = ${JSON.stringify(INPUT_SELECTORS)};
    const input = inputSelectors.map((s) => document.querySelector(s)).find(Boolean);
    const controls = Array.from(document.querySelectorAll(${JSON.stringify(CONTROL_SELECTORS.join(','))}));
    let row = input && input.parentElement;
    while (row && row !== panel && !controls.every((el) => row.contains(el))) row = row.parentElement;
    if (!row) row = panel;
    const measure = (el) => el ? { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, width: el.getBoundingClientRect().width } : null;
    const root = document.documentElement;
    return {
      root: measure(root), panel: measure(panel), composerRow: measure(row),
      overflow: [measure(root), measure(panel), measure(row)].filter(Boolean).map((m) => m.scrollWidth - m.clientWidth),
    };
  })()`);
}

async function stopReadout() {
  return evalExpr(`(() => {
    const panel = document.querySelector(${JSON.stringify(SEL.panel)});
    const visible = (el) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
    };
    const marked = Array.from(document.querySelectorAll(${JSON.stringify(SEL.stop)})).filter(visible);
    const textual = panel ? Array.from(panel.querySelectorAll('button,[role="button"]')).filter((el) => visible(el)
      && /^(停止|stop)$/i.test(String(el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim())) : [];
    return { marked: marked.length, textual: textual.length };
  })()`);
}

let exeProc = null;
let viteProc = null;
let ownsVite = false;
let exeReaped = false;
let viteReaped = false;

function childAlive(proc) {
  return !!proc && proc.pid && proc.exitCode === null && proc.signalCode === null;
}
function killOwnedTree(proc, label) {
  if (!childAlive(proc)) return;
  const pid = proc.pid;
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) {
    log(`  [cleanup] ${label} PID 异常，拒绝清理：${pid}`);
    return;
  }
  try {
    execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'pipe', windowsHide: true, timeout: 12000 });
    log(`  [cleanup] ${label} 进程树已按 PID 关闭：${pid}`);
  } catch (error) {
    try { proc.kill('SIGTERM'); log(`  [cleanup] ${label} taskkill 未成，已终止自身根进程：${pid}`); }
    catch { log(`  [cleanup] ${label} 关闭失败：${String(error.message || error).slice(0, 140)}`); }
  }
}
function cleanupSync() {
  try { if (cdp && !cdp.closed) cdp.ws.close(); } catch { /* 已关 */ }
  if (!exeReaped) { killOwnedTree(exeProc, 'exe'); exeReaped = true; }
  if (ownsVite && !viteReaped) { killOwnedTree(viteProc, '自起 Vite'); viteReaped = true; }
}
process.once('exit', cleanupSync);

async function cleanup() {
  if (cdp && !cdp.closed) {
    try { await cdp.send('Browser.close', {}, 2500); } catch { /* 转精确 PID 清理 */ }
    try { cdp.ws.close(); } catch { /* 已关 */ }
  }
  cleanupSync();
  await sleep(250);
  for (const directory of [PROFILE, PROJECT]) {
    try { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); }
    catch (error) { log(`  [cleanup] 目录未删净（不影响结论）：${directory} — ${String(error.message || error).slice(0, 120)}`); }
  }
  try { fs.rmdirSync(WORK); } catch { /* 仍有锁文件则保留 */ }
}

async function viteReady() {
  for (const url of VITE_PATHS) {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) }).catch(() => null);
    if (response?.ok) { log(`前置：复用既有 Vite 1420（${url}）；结束不关它`); return true; }
  }
  return false;
}
function vitePortOpen() {
  return new Promise((resolve) => {
    const socket = net.connect(1420, '127.0.0.1');
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(1000);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}
async function ensureVite() {
  if (await viteReady()) return;
  if (await vitePortOpen()) {
    await waitFor('既有 Vite 1420 就绪', viteReady, 30000, 250);
    return;
  }
  must('Vite 脚本在场', fs.existsSync(path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')));
  viteProc = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '1420', '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  ownsVite = true;
  viteProc.on('error', (error) => log(`  [vite-error] ${String(error.message || error).slice(0, 220)}`));
  viteProc.stdout.on('data', (chunk) => { try { fs.appendFileSync(VITE_LOG, chunk); } catch { /* ignore */ } });
  viteProc.stderr.on('data', (chunk) => { try { fs.appendFileSync(VITE_LOG, chunk); } catch { /* ignore */ } });
  await waitFor('自起 Vite 1420', async () => {
    if (viteProc.exitCode !== null) throw new Error(`Vite 提前退出 ${viteProc.exitCode}`);
    return fetch(VITE_PATHS[0], { signal: AbortSignal.timeout(1200) }).then((response) => response.ok).catch(() => false);
  }, 45000, 400);
  log(`前置：自起 Vite 1420，pid=${viteProc.pid}；结束按 PID 树关闭`);
}

(async () => {
  log(`仓库=${ROOT}`);
  log(`日志=${LOG}`);
  log(`策略：独立 D 盘 WebView2 profile；真实 Tauri status；页内 CDP 真点击＋仅本窗原生下拉用 UIA 选择；不 installFakeHost、不填模型/密钥、不联网；仅内置 mock 纯文本轮用于消息引用验收`);
  try {
    must('debug exe 在场（主代理先 build）', fs.existsSync(EXE), EXE);
    fs.mkdirSync(PROJECT, { recursive: true });
    fs.mkdirSync(PROFILE, { recursive: true });
    fs.writeFileSync(path.join(PROJECT, 'top.v'), 'module top; endmodule\n');
    await ensureVite();
    const cdpPort = await chooseCdpPort();
    const browserArgs = `--remote-debugging-port=${cdpPort} --host-resolver-rules="MAP localhost 127.0.0.1"`;
    exeProc = spawn(EXE, [], {
      cwd: PROJECT,
      env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: browserArgs, WEBVIEW2_USER_DATA_FOLDER: PROFILE, VV_MCP_NONCE: MCP_NONCE },
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    exeProc.on('error', (error) => log(`  [exe-error] ${String(error.message || error).slice(0, 220)}`));
    exeProc.stdout.on('data', (chunk) => { try { fs.appendFileSync(EXE_LOG, chunk); } catch { /* ignore */ } });
    exeProc.stderr.on('data', (chunk) => { try { fs.appendFileSync(EXE_LOG, chunk); } catch { /* ignore */ } });
    log(`exe 起：pid=${exeProc.pid}｜CDP=${cdpPort}｜profile=${PROFILE}`);
    await connectCdp(cdpPort, exeProc);
    await waitFor('真实 Tauri 桥', async () => evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`), 30000, 250);
    const nativeWindow = { send: (method, params) => cdp.send(method, params), evalExpr, waitFor, sleep };
    const startup = await waitForNativeWebViewGeometry(nativeWindow, 'composer 启动原生/WebView 几何同步');
    check('[window] 启动原生/WebView 几何同步', startup.delta.ok, JSON.stringify({ expected: startup.delta.expected, actual: startup.delta.actual }));
    await restoreNormalWindow(nativeWindow, 'composer 真窗');
    const framed = await setNormalWindowBounds(nativeWindow, { width: 1440, height: 960 }, 'composer 1440×960');
    check('[window] 真窗恢复 1440×960 且几何同步', framed.delta.ok, JSON.stringify({ expected: framed.delta.expected, actual: framed.delta.actual }));
    await waitFor('工作台根', async () => evalExpr(`!!document.querySelector('[data-workbench-root]')`), 45000, 300);
    await waitFor('AI 面板', async () => {
      if (await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.panel)})`)) return true;
      const toggle = await waitControl('[data-workbench-toggle-aux]', 2000);
      await clickAt(toggle.box, '[data-workbench-toggle-aux]');
      return null;
    }, 30000, 400);

    const initialStatus = await realStatus();
    must('真实 status 带 agent 读数', initialStatus.agent, JSON.stringify(initialStatus).slice(0, 200));
    const claudeRow = initialStatus.agent.rows.find((row) => row.id === 'claude');
    log(`真实宿主：backend=${initialStatus.agent.backend}｜Claude available=${claudeRow?.available ?? '未报名'}｜缺 provider 时只验 UI，不联网、不伪造模型`);

    // ① 五颗常驻 composer 控件都在输入框下方，且当前视口内可命中；芯片只在添加后出现。
    const controls = await controlsReadout();
    const layoutOk = controls.rows.every(({ selector, count, control }) => count > 0 && control && control.hit
      && control.box.y >= controls.input.box.bottom - 1);
    check('[1] 输入框下方五颗 composer 控件可见', layoutOk, JSON.stringify(controls.rows.map((r) => ({
      selector: r.selector, count: r.count, visible: !!r.control?.visible, hit: !!r.control?.hit,
      belowInput: r.control ? +(r.control.box.y - controls.input.box.bottom).toFixed(1) : null,
    }))));
    must('[1] 控件布局前置', layoutOk, '见上一条读数');
    check('[1b] 首次启动无上下文芯片', (await chipCount()) === 0);
    check('[1b-2] composer 常驻控件达到 24px 高度', controls.rows.every(({ control }) => control && control.box.height >= 24),
      JSON.stringify(controls.rows.map((r) => ({ selector: r.selector, height: r.control?.box.height ?? null }))));
    const bootStatus = await waitFor('真实启动状态角标恢复', async () => evalExpr(`(() => {
      const el = document.querySelector('[data-vv-status]');
      const text = el?.textContent || '';
      return el?.getAttribute('data-vv-status') === 'ok' && /桌面版/.test(text) ? text : null;
    })()`), 8000, 120);
    check('[1c] 启动首读 miss 后角标自行恢复，不永久停在识别中或失败态', true, bootStatus);
    await screenshot('01-controls');
    await visualSweep('[UX1] composer 常驻面无隐形文字／遮挡／横向溢出');

    // ② 文件选择器打开后用 Esc 真键取消，不提交上下文。
    const fileBefore = await selectionUiState();
    const fileChipsBefore = await chipCount();
    await clickSelector(SEL.addFile);
    const fileOpened = await waitFor('文件选择 UI 打开', async () => {
      const state = await selectionUiState();
      return JSON.stringify(state) !== JSON.stringify(fileBefore) && state.count > 0 ? state : null;
    }, 10000, 120);
    check('[2-file] 打开既有文件选择 UI', fileOpened.count > 0, JSON.stringify({ modals: fileOpened.modals, lists: fileOpened.lists }));
    await screenshot('02-file-open');
    if (fileOpened.focusRect) await clickAt(fileOpened.focusRect, '文件选择输入框（仅聚焦，不输入）');
    await pressKey('Escape');
    await waitFor('文件选择 UI 被 Esc 关闭', async () => {
      const state = await selectionUiState();
      return JSON.stringify(state) === JSON.stringify(fileBefore) ? state : null;
    }, 10000, 120);
    check('[3-file] Esc 关闭且未提交上下文', (await chipCount()) === fileChipsBefore, `chips ${fileChipsBefore}→${await chipCount()}`);

    // ③ 路径输入走真键盘提交 top.v，等真文件桥确认后出现芯片，再用真鼠标移除。
    const pathBefore = await selectionUiState();
    await clickSelector(SEL.addPath);
    const pathOpened = await waitFor('路径输入 UI 打开', async () => {
      const state = await selectionUiState();
      return JSON.stringify(state) !== JSON.stringify(pathBefore) && state.count > 0 ? state : null;
    }, 10000, 120);
    check('[2-path] 打开既有路径输入 UI', pathOpened.count > 0, JSON.stringify({ modals: pathOpened.modals, inlineInputs: pathOpened.inlineInputs }));
    await screenshot('02-path-open');
    must('路径输入框可聚焦', pathOpened.focusRect);
    await clickAt(pathOpened.focusRect, '路径输入框');
    await cdp.send('Input.insertText', { text: 'top.v' });
    const typedPath = await evalExpr('document.activeElement && document.activeElement.value');
    check('[2b-path] CDP 真键盘输入 top.v', typedPath === 'top.v', String(typedPath));
    await pressKey('Enter');
    const added = await waitFor('top.v 上下文芯片出现且输入框关闭', async () => {
      const state = await selectionUiState();
      return (await chipCount()) === 1 && JSON.stringify(state) === JSON.stringify(pathBefore) ? true : null;
    }, 12000, 120);
    const chip = (await probeSelector(SEL.chip)).items.find((item) => item.visible && item.hit);
    check('[3-path] Enter 提交后出现一颗 top.v 芯片', !!added && chip?.text === 'top.v', chip?.text);
    await screenshot('02-path-added');
    must('top.v 芯片在场', chip?.text === 'top.v');
    await clickSelector(SEL.chipRemove);
    await waitFor('移除后上下文芯片归零', async () => (await chipCount()) === 0, 8000, 120);
    check('[3b-path] 真鼠标移除芯片', (await chipCount()) === 0);

    // ③c 输入文本与路径附件在关闭/重开面板后恢复；不读取 sessionStorage，只认屏幕真值。
    const draftText = `composer-draft-restore-${Date.now()}`;
    await clearComposerText();
    const draftInput = await inputProbe();
    await clickAt(draftInput.box, '草稿输入框');
    await cdp.send('Input.insertText', { text: draftText });
    await clickSelector(SEL.addPath);
    const draftPathOpened = await waitFor('草稿路径输入 UI 打开', async () => {
      const state = await selectionUiState();
      return state.count > 0 && state.focusRect ? state : null;
    }, 10000, 120);
    await clickAt(draftPathOpened.focusRect, '草稿路径输入框');
    await cdp.send('Input.insertText', { text: 'top.v' });
    await pressKey('Enter');
    await waitFor('草稿附件芯片出现', async () => (await chipCount()) === 1, 12000, 120);
    const removeTarget = (await probeSelector(SEL.chipRemove)).items.find((item) => item.visible && item.hit);
    check('[3c] 附件移除按钮达到 24×24 点击目标', !!removeTarget && removeTarget.box.width >= 24 && removeTarget.box.height >= 24,
      JSON.stringify(removeTarget?.box ?? null));
    await closeAIPanel();
    await reopenAIPanel();
    const restoredDraft = await waitFor('关闭重开后草稿文本与附件恢复', async () => {
      const state = await composerReadout();
      return state.text === draftText && state.chips.some((chip) => chip.path === 'top.v') ? state : null;
    }, 15000, 150);
    check('[3d] 关闭重开恢复草稿文本与路径附件', restoredDraft.text === draftText && restoredDraft.chips.length === 1,
      JSON.stringify({ text: restoredDraft.text, chips: restoredDraft.chips }));
    await screenshot('02c-draft-restored');
    await clearComposerText();
    await clickSelector(SEL.chipRemove);
    await waitFor('验收后草稿附件清空', async () => (await chipCount()) === 0, 8000, 120);

    // ③e 内置 mock 后端产生真实消息，再用消息操作写入引用；引用也必须跨越关闭/重开。
    await switchToBackend('mock');
    const quotePrompt = '请只回复：引用验收消息。';
    await clearComposerText();
    const quoteInput = await inputProbe();
    await clickAt(quoteInput.box, '引用验收输入框');
    await cdp.send('Input.insertText', { text: quotePrompt });
    await clickSelector(SEL.send);
    await waitFor('mock 文本轮完成且消息引用按钮可用', async () => {
      const state = await composerReadout();
      return !state.stopVisible && state.sendVisible
        && state.messageQuotes.some((item) => !item.disabled) ? state : null;
    }, 30000, 200);
    await sleep(800);
    const stableFirst = await composerReadout();
    await sleep(800);
    const stableSecond = await composerReadout();
    check('[3e] mock 文本轮终态连续两拍稳定', !stableFirst.stopVisible && !stableSecond.stopVisible
      && stableFirst.messageQuotes.some((item) => !item.disabled) && stableSecond.messageQuotes.some((item) => !item.disabled),
      JSON.stringify({ first: stableFirst.messageQuotes.length, second: stableSecond.messageQuotes.length }));
    await clickSelector(SEL.messageQuote);
    await waitFor('消息引用写入 composer', async () => {
      const state = await composerReadout();
      return state.quoteVisible && state.quoteText === quotePrompt ? state : null;
    }, 8000, 120);
    await closeAIPanel();
    await reopenAIPanel();
    const restoredQuote = await waitFor('关闭重开后引用恢复', async () => {
      const state = await composerReadout();
      return state.quoteVisible && state.quoteText === quotePrompt ? state : null;
    }, 15000, 150);
    check('[3f] 关闭重开恢复消息引用', restoredQuote.quoteVisible && restoredQuote.quoteText === quotePrompt, restoredQuote.quoteText);
    await screenshot('02d-quote-restored');
    const quoteDismiss = (await probeSelector(SEL.composerQuoteDismiss)).items.find((item) => item.visible && item.hit);
    check('[3f-2] 引用移除按钮达到 24×24 点击目标', !!quoteDismiss && quoteDismiss.box.width >= 24 && quoteDismiss.box.height >= 24,
      JSON.stringify(quoteDismiss?.box ?? null));
    await clickSelector(SEL.composerQuoteDismiss);
    await waitFor('引用移除后 composer 引用区消失', async () => !(await composerReadout()).quoteVisible, 8000, 120);

    const currentStatus = claudeRow?.available ? await switchToBackend('claude') : initialStatus;
    check('[4] 后端切换遵循真实 availability', currentStatus.agent?.backend === (claudeRow?.available ? 'claude' : initialStatus.agent.backend), JSON.stringify({
      backend: currentStatus.agent?.backend, model: currentStatus.agent?.model ?? null,
      available: currentStatus.agent?.rows.find((row) => row.id === 'claude')?.available ?? null,
    }));

    const opencodeStatus = await switchToBackend('opencode');
    check('[4b] 真窗可切到 opencode 且不要求本机已安装', opencodeStatus.agent?.backend === 'opencode', JSON.stringify({
      backend: opencodeStatus.agent?.backend,
      available: opencodeStatus.agent?.rows.find((row) => row.id === 'opencode')?.available ?? null,
    }));
    await clickSelector(SEL.permission);
    await waitFor('Tab 焦点验收权限菜单打开', async () => (await permissionProbe()).modes.length === 2, 8000, 120);
    await pressKey('Tab');
    await sleep(400);
    const tabFocus = await focusReadout(SEL.permission);
    const tabMenu = await permissionProbe();
    const focusRingVisible = (tabFocus.outlineStyle !== 'none' && parseFloat(tabFocus.outlineWidth) > 0)
      || (tabFocus.boxShadow && tabFocus.boxShadow !== 'none');
    check('[4c] Tab 关闭菜单并把焦点还给权限触发器', tabFocus.matches && tabFocus.expanded === 'false' && tabMenu.modes.length === 0,
      JSON.stringify({ focus: tabFocus, modes: tabMenu.modes }));
    check('[4d] 归还焦点后有可见 focus ring', tabFocus.matches && focusRingVisible, JSON.stringify(tabFocus));
    await clickSelector(SEL.permission);
    const opencodePermissions = await waitFor('opencode 两档权限菜单', async () => {
      const probe = await permissionProbe();
      return probe.modes.length === 2 ? probe : null;
    }, 10000, 120);
    check('[5b] opencode 只呈默认与工程内完全访问', ['default', 'bypassPermissions'].every((mode) => opencodePermissions.modes.includes(mode)), opencodePermissions.modes.join(','));
    await screenshot('03b-opencode-permissions');
    const fullAccess = opencodePermissions.items.find((item) => item.mode === 'bypassPermissions');
    must('完全访问菜单项可点击', fullAccess);
    await clickAt(fullAccess.box, 'permission=bypassPermissions');
    const confirmation = await waitControl(SEL.permissionConfirm);
    const afterCancel = await realStatus();
    check('[5c] 菜单内风险确认可见且尚未写权限', /完全访问|shell|工程外/.test(confirmation.text || '')
      && afterCancel.agent?.backend === 'opencode' && afterCancel.agent?.permissionMode !== 'bypassPermissions', JSON.stringify({
      message: confirmation.text, permissionMode: afterCancel.agent?.permissionMode ?? null,
    }));
    await screenshot('03b-opencode-permission-confirm');
    await visualSweep('[UX2] 权限风险确认面无隐形文字／遮挡／横向溢出');
    await clickSelector(SEL.permissionConfirmCancel);
    const afterInlineCancel = await realStatus();
    const stillOpen = await waitFor('取消确认后权限菜单仍在', async () => {
      const probe = await permissionProbe();
      return probe.items.find((item) => item.mode === 'bypassPermissions') || null;
    }, 8000, 120);
    check('[5c-1] 真鼠标取消不写权限且菜单留在原处', afterInlineCancel.agent?.permissionMode !== 'bypassPermissions'
      && (await probeSelector(SEL.permissionConfirm)).count === 0 && !!stillOpen, JSON.stringify({
      permissionMode: afterInlineCancel.agent?.permissionMode ?? null,
    }));
    await clickAt(stillOpen.box, 'permission=bypassPermissions（再次打开确认）');
    await waitControl(SEL.permissionConfirmAccept);
    await clickSelector(SEL.permissionConfirmAccept);
    const fullStatus = await waitFor('真实宿主写入 opencode 完全访问', async () => {
      const status = await realStatus();
      return status.agent?.backend === 'opencode' && status.agent?.permissionMode === 'bypassPermissions' ? status : null;
    }, 12000, 150);
    check('[5d] 菜单内确认后真实宿主记为完全访问', fullStatus.agent?.permissionMode === 'bypassPermissions', JSON.stringify({
      backend: fullStatus.agent.backend, permissionMode: fullStatus.agent.permissionMode,
    }));
    await waitFor('完全访问写入后菜单收合', async () => {
      const probe = await permissionProbe();
      return probe.triggerExpanded === 'false' && probe.modes.length === 0 ? probe : null;
    }, 8000, 120);
    const fullTrigger = await waitFor('权限触发器刷新为完全访问', async () => {
      const probe = await probeSelector(SEL.permission);
      const trigger = probe.items.find((item) => item.visible && item.hit);
      return trigger && /完全访问/.test([trigger.text, trigger.title, trigger.ariaLabel].join(' ')) ? trigger : null;
    }, 8000, 120);
    check('[5e] 两处读取面同步显示完全访问', fullStatus.agent.permissionMode === 'bypassPermissions'
      && /完全访问/.test(fullTrigger.ariaLabel || ''), fullTrigger.ariaLabel);
    await screenshot('03b-opencode-full-access');
    const mcpPing = await waitFor('真实实例 MCP 管道应答', () => callInstancePipe('sys.ping', {}), 15000, 250);
    must('实例 MCP sys.ping', mcpPing.ok === true, JSON.stringify(mcpPing).slice(0, 240));
    const proofContent = 'module full_access_proof; endmodule\n';
    const mcpWrite = await callInstancePipe('fs.writeTextFile', { uri: 'full-access-proof.v', content: proofContent });
    const proofPath = path.join(PROJECT, 'full-access-proof.v');
    const proofOnDisk = fs.existsSync(proofPath) ? fs.readFileSync(proofPath, 'utf8') : null;
    check('[5g] 完全访问经真实私有 MCP 桥自动写工程内文件', mcpWrite.ok === true && proofOnDisk === proofContent,
      JSON.stringify({ reply: mcpWrite, bytes: proofOnDisk?.length ?? null }));
    await clickSelector(SEL.permission);
    const resetMenu = await waitFor('opencode 权限菜单重开', async () => {
      const probe = await permissionProbe();
      return probe.items.find((item) => item.mode === 'default') || null;
    }, 8000, 120);
    await clickAt(resetMenu.box, 'permission=default');
    const resetStatus = await waitFor('真实宿主恢复 opencode 默认权限', async () => {
      const status = await realStatus();
      return status.agent?.backend === 'opencode' && status.agent?.permissionMode === 'default' ? status : null;
    }, 12000, 150);
    check('[5f] 真鼠标可恢复默认且不保留完全访问', resetStatus.agent.permissionMode === 'default', resetStatus.agent.permissionMode);

    if (claudeRow?.available) {
      await switchToBackend('claude');
      // ④ 六档权限菜单（Rust PERMISSION_MODES 同名），点 plan 后触发器自己显示 plan。
      await clickSelector(SEL.permission);
      const permissions = await waitFor('六档权限菜单', async () => {
        const probe = await permissionProbe();
        return probe.modes.length === 6 ? probe : null;
      }, 10000, 120);
      fs.writeFileSync(path.join(TMP, `${RUN}-permissions.json`), JSON.stringify(permissions, null, 2));
      check('[5] Claude 权限菜单六档可见', PERMISSION_MODES.every((mode) => permissions.modes.includes(mode)), permissions.modes.join(','));
      await screenshot('03-permissions');
      const plan = permissions.items.find((item) => item.mode === 'plan');
      must('plan 菜单项可点击', plan);
      await clickAt(plan.box, 'permission=plan');
      const permissionTrigger = await waitFor('plan 写入权限触发器', async () => {
        const probe = await probeSelector(SEL.permission);
        const trigger = probe.items.find((item) => item.visible && item.hit);
        if (!trigger) return null;
        const label = [trigger.text, trigger.title, trigger.ariaLabel, JSON.stringify(trigger.data), trigger.value].join(' ');
        return /plan|计划|规划/i.test(label) ? trigger : null;
      }, 8000, 120);
      await waitFor('权限菜单收合', async () => (await permissionProbe()).modes.length < 6, 8000, 120);
      check('[6] 选 plan 后触发器显示 plan', true, permissionTrigger.text || permissionTrigger.ariaLabel);
    } else {
      const opencodePermission = await waitControl(SEL.permission, 12000, false);
      const opencodePermissionLabel = [opencodePermission.text, opencodePermission.title, opencodePermission.ariaLabel].join(' ');
      const opencodeCanChangePermission = !opencodePermission.disabled && /默认|完全访问/.test(opencodePermissionLabel);
      await switchToBackend('mock');
      const permission = await waitControl(SEL.permission, 12000, true);
      const permissionLabel = [permission.text, permission.title, permission.ariaLabel].join(' ');
      check('[5] opencode 权限可配置且缺 Claude 不伪造六档、演示模式诚实禁用',
        opencodeCanChangePermission && permission.disabled && /不适用|demo|managed|automatic/i.test(permissionLabel),
        JSON.stringify({ opencode: opencodePermission, mock: permission }));
      log(`  NOVERDICT [6] Claude 六档权限：本机 available=false，未伪造 CLI、未改 availability`);
    }

    // ⑤ 模型触发器只对照真实 status.model；mock 必须诚实显示“不适用”。
    const modelStatus = await realStatus();
    const modelTrigger = await waitControl(SEL.model, 12000, modelStatus.agent?.backend === 'mock');
    const modelLabel = [modelTrigger.text, modelTrigger.title, modelTrigger.ariaLabel, JSON.stringify(modelTrigger.data), modelTrigger.value].join(' ');
    const currentModel = modelStatus.agent?.model ?? null;
    const modelOk = modelStatus.agent?.backend === 'mock'
      ? modelTrigger.disabled && /模型不适用|没有模型切换|not applicable|no model/i.test(modelLabel)
      : currentModel ? modelLabel.includes(currentModel) : /默认|default|CLI/i.test(modelLabel);
    check('[7] 模型触发器显示真实当前/默认状态', modelOk, JSON.stringify({ backend: modelStatus.agent?.backend, currentModel, label: modelLabel.slice(0, 180) }));

    // ⑥ API 配置钮与模型管理钮都能打开真配置区；provider 缺席不影响配置 UI。
    await closeApiConfig();
    await clickSelector(SEL.configToggle);
    await waitFor('API 配置钮打开配置区', async () => apiConfigOpen(await apiConfigState()), 8000, 120);
    check('[8] API 配置钮打开配置区', true, JSON.stringify(await apiConfigState()));
    await screenshot('04-api-config');
    await visualSweep('[UX3] API 配置面无隐形文字／遮挡／横向溢出');
    await closeApiConfig();
    await clickSelector(SEL.modelManage);
    await waitFor('模型管理钮打开 API 配置', async () => apiConfigOpen(await apiConfigState()), 8000, 120);
    check('[9] 模型管理钮打开 API 配置', true, JSON.stringify(await apiConfigState()));
    await screenshot('05-model-manage');
    await closeApiConfig();

    // ⑦ 独立 profile 默认就是 320px；若布局恢复成别宽，用真鼠标拖分隔条到 320。
    const narrow = await ensurePanelWidth(320);
    const narrowControls = await controlsReadout();
    const narrowLayoutOk = narrowControls.rows.every(({ count, control }) => count > 0 && control && control.hit
      && control.box.y >= narrowControls.input.box.bottom - 1);
    const overflow = await overflowReadout();
    const noOverflow = overflow.root.scrollWidth <= overflow.root.clientWidth + 1
      && overflow.panel.scrollWidth <= overflow.panel.clientWidth + 1
      && overflow.composerRow.scrollWidth <= overflow.composerRow.clientWidth + 1;
    check('[10] 320px 窄栏无横向溢出', Math.abs(narrow.width - 320) <= 1 && narrowLayoutOk && noOverflow,
      JSON.stringify({ panel: narrow, overflow, controlsBelowInput: narrowLayoutOk }));
    await screenshot('06-narrow-320');
    await visualSweep('[UX4] 320px 窄栏面无隐形文字／遮挡／横向溢出');

    // 193px 档来自窄窗落位算式，不是宽窗里硬拖：原生窗先到 800px 下限并重开 AI，
    // 再用 CDP 仅覆写 WebView 视口。当前 budget＝iw−48−side−239；极窄段 side 归零，
    // 因而 240／193 两档分别落在 527／480px 视口。
    await setNormalWindowBounds(nativeWindow, { width: 800, height: 700 }, 'composer 800×700');
    await waitFor('窄窗自动收起 AI 面板', async () => !(await panelMetrics()), 8000, 120);
    await clickSelector('[data-workbench-toggle-aux]');
    await waitFor('窄窗手动重开 AI 面板', async () => !!(await panelMetrics()), 10000, 120);

    for (const target of [240, 193]) {
      await setViewportWidth(target + 287);
      let lastNarrowMetrics = null;
      let metrics;
      try {
        metrics = await waitFor(`AI 栏随视口落到 ${target}px`, async () => {
          const next = await panelMetrics();
          lastNarrowMetrics = next;
          return Math.abs(next.width - target) <= 1 ? next : null;
        }, 8000, 120);
      } catch (error) {
        const diagnostic = await evalExpr(`(() => {
          const rect = (selector) => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom,
              clientWidth: el.clientWidth, scrollWidth: el.scrollWidth };
          };
          const ai = document.querySelector('[data-workbench-ai]');
          const chain = [];
          for (let el = ai; el && chain.length < 6; el = el.parentElement) {
            const r = el.getBoundingClientRect();
            chain.push({ tag: el.tagName, cls: el.className, width: r.width, clientWidth: el.clientWidth,
              minWidth: getComputedStyle(el).minWidth, flex: getComputedStyle(el).flex });
          }
          const groups = [...document.querySelectorAll('.dv-groupview')].map((group) => {
            const r = group.getBoundingClientRect();
            const pressure = [...group.querySelectorAll('*')].map((el) => {
              const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
              return { tag: el.tagName, cls: typeof el.className === 'string' ? el.className : '',
                width: b.width, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
                minWidth: cs.minWidth, overflow: cs.overflow, text: (el.textContent || '').trim().slice(0, 48) };
            }).filter((item) => (Number.parseFloat(item.minWidth) || 0) >= 200 || item.scrollWidth > item.clientWidth + 1).slice(0, 16);
            return { width: r.width, clientWidth: group.clientWidth, pressure };
          });
          return { innerWidth, innerHeight, clientWidth: document.documentElement.clientWidth,
            visualWidth: visualViewport && visualViewport.width, sideVar: getComputedStyle(document.documentElement).getPropertyValue('--ide-side'),
            side: rect('[data-workbench-sidebar]'), host: rect('.ide-panel-host'), ai: rect('[data-workbench-ai]'),
            panel: rect('[data-workbench-ai-panel]'), chain, groups };
        })()`);
        log(`  [narrow-diag] target=${target} last=${JSON.stringify(lastNarrowMetrics)} now=${JSON.stringify(diagnostic)}`);
        throw error;
      }
      const header = await narrowHeaderReadout();
      const headerFits = header && header.scrollWidth <= header.clientWidth + 1
        && header.controls.every((control) => control.visible && control.inside && control.width >= 24 && control.height >= 24)
        && header.controls[0].width >= 32;
      const collapsed = target < 260 && header && !header.title.visible && !header.mark.visible;
      const narrowOverflow = await overflowReadout();
      const noNarrowOverflow = narrowOverflow.root.scrollWidth <= narrowOverflow.root.clientWidth + 1
        && narrowOverflow.panel.scrollWidth <= narrowOverflow.panel.clientWidth + 1
        && narrowOverflow.composerRow.scrollWidth <= narrowOverflow.composerRow.clientWidth + 1;
      check(`[10-${target}] ${target}px 极窄栏头保留全部动作且不溢出`, Math.abs(metrics.width - target) <= 1 && headerFits && collapsed && noNarrowOverflow,
        JSON.stringify({ panel: metrics, header, overflow: narrowOverflow }));
      await screenshot(`06-narrow-${target}`);
      await visualSweep(`[UX4-${target}] ${target}px 极窄栏面无隐形文字／遮挡／横向溢出`);
    }

    await clearViewportWidth();
    await setNormalWindowBounds(nativeWindow, { width: 1440, height: 960 }, 'composer 恢复 1440×960');
    await clickSelector('[data-workbench-ai-thread-search]');
    await waitControl('[data-workbench-ai-thread-search-input]');
    const searchFocus = await focusReadout('[data-workbench-ai-thread-search-input]');
    check('[13-search] 会话搜索打开后焦点进入弹层输入框', searchFocus.matches, JSON.stringify(searchFocus));
    await pressKey('Escape');
    await waitFor('搜索弹层关闭', async () => (await probeSelector('[data-workbench-ai-thread-popover]')).count === 0, 5000, 80);
    const searchReturn = await focusReadout('[data-workbench-ai-thread-search]');
    check('[13-search-return] Esc 关闭搜索后焦点归还搜索触发器', searchReturn.matches && searchReturn.expanded === 'false', JSON.stringify(searchReturn));

    await clickSelector('[data-workbench-ai-thread-more]');
    await waitControl('[data-workbench-ai-thread-menu]');
    const menuFocus = await focusReadout('[data-workbench-ai-thread-popover] button:not(:disabled)');
    check('[13-menu] 会话操作打开后焦点进入菜单首项', menuFocus.matches, JSON.stringify(menuFocus));
    await pressKey('Escape');
    await waitFor('操作菜单关闭', async () => (await probeSelector('[data-workbench-ai-thread-popover]')).count === 0, 5000, 80);
    const menuReturn = await focusReadout('[data-workbench-ai-thread-more]');
    check('[13-menu-return] Esc 关闭菜单后焦点归还操作触发器', menuReturn.matches && menuReturn.expanded === 'false', JSON.stringify(menuReturn));

    await clickSelector('[data-workbench-ai-thread-more]');
    await clickSelector('[data-workbench-ai-thread-delete]');
    await waitControl('[data-workbench-ai-thread-mutation-cancel]');
    const mutationFocus = await focusReadout('[data-workbench-ai-thread-mutation-cancel]');
    check('[13-mutation] 删除确认打开后焦点落在安全取消项', mutationFocus.matches, JSON.stringify(mutationFocus));
    await sleep(200);   // 浮层 autoFocus 后 place() 可能还要按根矩形再落一次位；真用户看准再点，⛔ 在同一帧抢点旧坐标。
    await clickSelector('[data-workbench-ai-thread-mutation-cancel]');
    await waitFor('删除确认关闭', async () => (await probeSelector('[data-workbench-ai-thread-popover]')).count === 0, 5000, 80);
    const mutationReturn = await focusReadout('[data-workbench-ai-thread-more]');
    check('[13-mutation-return] 取消删除后焦点归还操作触发器', mutationReturn.matches && mutationReturn.expanded === 'false', JSON.stringify(mutationReturn));

    const stop = await stopReadout();
    check('[11] idle 无 Stop', stop.marked === 0 && stop.textual === 0, JSON.stringify(stop));
    check('[12] 全程零真实 pageerror', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    log(`== r-ai-composer-gate: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (error) {
    fail++;
    log(`  FATAL :: ${String(error && error.stack || error).slice(0, 900)}`);
    try { if (cdp && !cdp.closed) await screenshot('fatal'); } catch { /* 关窗阶段可能已无 surface */ }
    log(`== r-ai-composer-gate: PASS ${pass} / FAIL ${fail} ==`);
    process.exitCode = 1;
  } finally {
    await cleanup();
  }
})();
