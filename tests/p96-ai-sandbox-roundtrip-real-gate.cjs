'use strict';

// P96／AI→沙盒往返·真机回归闸
// 跑法：node tests/p96-ai-sandbox-roundtrip-real-gate.cjs [distDir]
// 真机活闸：⛔ 不进 run-all GATES（要真 exe＋真 WebView2＋CDP 口＋独立临时工程，headless/CI 形⛔ 跑）。
// 本次交付只允许 node --check；本文件运行时才创建 OS 临时工程并启动独立 debug exe。
//
// 真产品路径：欢迎页 .v 卡 → Yosys 编译 → 产品「复制到沙盒」→ 沙盒文档树真点 .djs →
// 部件库真点新增 And → Ctrl+R 真旋转 → 显式「运行 DRC」真点取证 → 命令面板审计绑定 →
// 暂停/IO 真拨输入/单步 → 波形运行与冻结。所有写操作只经产品 UI/快捷键。
// ⛔ DOM click、合成事件、selectOption、bridgeOpenDoc、copyToSandbox、__sandboxSave、
// __sandboxDrc() 执行等内部写/执行入口。__sandboxPaper/__sandboxCircuit/__sandboxDrc/
// __sandboxDrcRuns/__sandboxSelection 只作只读断言；DRC 真运行只经工具栏 data-sandbox-drc-run 钮。
//
// 诚实边界：当前 mock 只广播预设 shell/file_edit 事件，不执行 shell、不写文件，也没有
// AI→host.copyToSandbox/host.openDoc 产品工具桥。该缺口在本闸明确 FAIL，随后继续独立
// 的人工 UI 产品路径；mock 工具卡绝不冒充真实模型或真实文件修改。
// 显式「运行 DRC」入口与执行计数/回执已补齐：本闸真点该钮，要求 __sandboxDrcRuns +1
// 且上屏 DRC 回执（0 issues 本身⛔ 作为执行证明）。仍预期非零退出＝mock AI→沙盒工具桥缺口。

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { clickSelector: liveClickSelector } = require('./_liveUi.cjs');
const { waitForNativeWebViewGeometry, restoreNormalWindow, setNormalWindowBounds } = require('./_nativeWindow.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const SOURCE_REL = 'p96_roundtrip.v';
const DOC_REL = 'p96_roundtrip/p96_roundtrip_sandbox.djs';
const SOURCE_TEXT = `module p96_roundtrip(a, b, y);
  input wire a;
  input wire b;
  output wire y;
  assign y = a & b;
endmodule
`;

const SEL = Object.freeze({
  homeRoot: '[data-home-root]',
  sourceCard: 'a.card[href="index.html?src=p96_roundtrip.v"]',
  docViewToggle: '[data-workbench-toggle-docview]',
  docTreeRefresh: '[data-workbench-section="doc"] [data-workbench-u-refresh]',
  docTreeDir: '[data-workbench-u-node="dir:u:p96_roundtrip"]',
  docTreeFile: '[data-workbench-u-node="u:p96_roundtrip/p96_roundtrip_sandbox.djs"]',
  canvasPanel: '[data-workbench-panel-canvas]',
  jointCell: '[data-workbench-panel-canvas] .joint-cell',
  sourceName: '[data-testid="source-name"]',
  copySandbox: '[data-testid="copy-sandbox"]',
  canvasNotice: '[data-canvas-notice]',
  docPanel: '.dv-active-group [data-workbench-panel-doc]',
  sandboxRoot: '[data-sandbox-pane-root]',
  sandboxWrapper: '[data-sandbox-wrapper]',
  sandboxSidebar: '[data-sandbox-sidebar]',
  gateGroup: '[data-testid="group-toggle"][data-group-key="gates"]',
  andGate: '[data-sandbox-sidebar] button[data-gate="And"]',
  sandboxTopbar: '[data-sandbox-topbar]',
  simToggle: '[data-testid="sim-toggle"]',
  simStep: '[data-testid="sim-step"]',
  ioButton: '[data-sandbox-io]',
  ioPanel: '[data-io-panel]',
  ioRow: '[data-io-row]',
  waveToggle: '[data-testid="wave-toggle"]',
  waveChannels: '[data-waveform-channels]',
  waveClose: '[data-testid="wave-close"]',
  aiToggle: '[data-workbench-toggle-aux]',
  aiPanel: '[data-workbench-ai-panel]',
  aiBackend: '[data-workbench-ai-backend]',
  aiWarning: '[data-workbench-ai-demo-warning]',
  aiInput: '[data-workbench-ai-panel] textarea',
  aiUserMessage: '[data-workbench-ai-user-message]',
  aiTool: '[data-workbench-ai-tool]',
  palette: '[data-workbench-palette="commands"]',
  paletteInput: '[data-workbench-palette="commands"] input',
  auditItem: '[data-workbench-palette-item="bindings.audit"]',
  notice: '[data-vv-notice]',
  explicitDrc: '[data-testid="drc-run"],[data-sandbox-drc-run]',
});

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const clip = (value, n = 500) => String(value ?? '').slice(0, n);
const cssString = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

let pass = 0;
let fail = 0;
let work = '';
let profileDir = '';
let projectDir = '';
let docPath = '';
let distReal = '';
let cdpPort = 0;
let proxyPort = 0;
let proc = null;
let proxy = null;
let b = null;
let spawnError = '';
let exeLog = '';
const pageErrors = [];
const proxyMisses = [];

function check(name, condition, detail) {
  if (condition) {
    pass++;
    console.log(`  PASS ${name}${detail === undefined ? '' : ' :: ' + clip(typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${detail === undefined ? '' : ' :: ' + clip(typeof detail === 'string' ? detail : JSON.stringify(detail))}`);
  }
}

function must(condition, message) {
  if (!condition) throw new Error(message);
  return true;
}

async function waitFor(label, fn, timeout = 20000, step = 120) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== null && value !== undefined && value !== false && value !== '') return value;
    } catch (error) {
      last = error;
    }
    await sleep(step);
  }
  throw new Error(`${label} 超时${last ? `：${clip(last.message || last, 240)}` : ''}`);
}

function inside(root, file) {
  const rel = path.relative(root, file);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

async function chooseCdpPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function serveDist(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    res.writeHead(400);
    res.end('bad path');
    return;
  }
  if (pathname === '/') pathname = '/app.html';
  const candidate = path.resolve(distReal, `.${pathname}`);
  let file;
  try {
    file = fs.realpathSync(candidate);
  } catch {
    proxyMisses.push(pathname);
    if (proxyMisses.length > 30) proxyMisses.shift();
    res.writeHead(404);
    res.end('404');
    return;
  }
  if (!inside(distReal, file) || !fs.statSync(file).isFile()) {
    res.writeHead(404);
    res.end('404');
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(file).pipe(res);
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
      if (message.method === 'Runtime.exceptionThrown') {
        const d = message.params?.exceptionDetails || {};
        const frames = (d.stackTrace?.callFrames || []).map((f) =>
          `${f.functionName || '<anonymous>'}@${f.url}:${Number(f.lineNumber) + 1}:${Number(f.columnNumber) + 1}`).join(' | ');
        pageErrors.push(clip([d.exception?.description || d.text || 'unknown exception', frames].filter(Boolean).join(' :: '), 900));
      }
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

  send(method, params = {}, timeout = 15000) {
    if (this.closed) return Promise.reject(new Error('CDP 已关闭'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} 超时`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.ws.close(); } catch { /* 已关 */ }
  }

  // _liveUi.cjs 的 clickSelector 按 b.evalExpr 取盒；与模块级 evalExpr 同形（p97 Cdp 同款）。
  async evalExpr(expression) {
    const response = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) {
      throw new Error(`页内读取失败：${clip(response.exceptionDetails.exception?.description || response.exceptionDetails.text, 300)}`);
    }
    return response.result?.value;
  }
}

async function evalExpr(expression) {
  const response = await b.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) {
    throw new Error(`页内读取失败：${clip(response.exceptionDetails.exception?.description || response.exceptionDetails.text, 300)}`);
  }
  return response.result?.value;
}

async function connectCdp() {
  const target = await waitFor('CDP app.html 目标', async () => {
    if (spawnError) throw new Error(`exe spawn 失败：${spawnError}`);
    if (proc.exitCode !== null || proc.signalCode !== null) throw new Error(`exe 提前退出：${proc.exitCode ?? proc.signalCode}`);
    const response = await fetch(`http://127.0.0.1:${cdpPort}/json`, { signal: AbortSignal.timeout(1200) }).catch(() => null);
    if (!response?.ok) return null;
    const list = await response.json().catch(() => []);
    return list.find((entry) => entry.type === 'page' && /app\.html(?:[?#]|$)/.test(entry.url || '')) || null;
  }, 90000, 800);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  b = new Cdp(ws);
  await b.open();
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Page.bringToFront');
  await waitFor('真实 Tauri 桥', () => evalExpr('!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)'), 60000, 500);
  const nativeWindow = { send: (method, params) => b.send(method, params), evalExpr, waitFor, sleep };
  const startup = await waitForNativeWebViewGeometry(nativeWindow, 'P96 启动原生/WebView 几何同步');
  check('P96 启动原生/WebView 几何同步', startup.delta.ok, JSON.stringify({ expected: startup.delta.expected, actual: startup.delta.actual }));
  await restoreNormalWindow(nativeWindow, 'P96 真窗');
  const framed = await setNormalWindowBounds(nativeWindow, { width: 1440, height: 960 }, 'P96 1440×960');
  check('独立原生窗口设为 1440×960 且几何同步', framed.delta.ok, JSON.stringify({ expected: framed.delta.expected, actual: framed.delta.actual }));
  await waitFor('欢迎页产品入口', () => evalExpr(`!!document.querySelector(${JSON.stringify(SEL.sourceCard)}) && !!document.querySelector('[data-home-new-doc]')`), 60000, 400);
}

function sanitizedEnv() {
  const allowed = [
    'PATHEXT', 'SystemRoot', 'WINDIR', 'ComSpec',
    'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432',
    'USERNAME', 'USERDOMAIN', 'COMPUTERNAME',
    'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  ];
  const env = {};
  for (const key of allowed) if (process.env[key] !== undefined) env[key] = process.env[key];

  // PATH 只保留 Node 与 Windows 系统目录，避免误解析真实 CLI（mock 后端无需外部 CLI）。
  const systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  env.PATH = [
    path.dirname(process.execPath),
    path.join(systemRoot, 'System32'),
    path.join(systemRoot, 'System'),
    systemRoot,
  ].join(path.delimiter);
  // ⚠ ⛔ 重定向 HOME/USERPROFILE/APPDATA/LOCALAPPDATA/TEMP：那会让 WebView2 --remote-debugging-port
  // 静默失效（app 经 proxy 照渲染但 CDP 口永不监听）——与 p97/p100 同一课（boot-probe 四跑钉死：
  // minimal＋HOME 隔离→无口・full＋HOME 隔离→无口・full／minimal＋仅 profile→app.html 即现）。
  // 这些变量不在 allowed 表里＝整颗缺席即可；仅隔离 WEBVIEW2_USER_DATA_FOLDER＋独立工程 cwd 即足。
  env.VV_NODE = process.execPath;
  env.WEBVIEW2_USER_DATA_FOLDER = profileDir;
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS =
    `--remote-debugging-port=${cdpPort} --proxy-server=127.0.0.1:${proxyPort} --proxy-bypass-list=<-loopback>`;
  return env;
}

async function boot() {
  proc = spawn(EXE, [], {
    cwd: projectDir,
    env: sanitizedEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  proc.once('error', (error) => { spawnError = error.message; });
  proc.once('exit', (code, signal) => { exeLog += `\n[exit code=${code} signal=${signal}]`; });
  proc.stdout.on('data', (chunk) => { exeLog = (exeLog + chunk.toString()).slice(-5000); });
  proc.stderr.on('data', (chunk) => { exeLog = (exeLog + chunk.toString()).slice(-5000); });
  await connectCdp();
}

async function probeSelector(selector) {
  return evalExpr(`(() => {
    const selector = ${JSON.stringify(selector)};
    const items = Array.from(document.querySelectorAll(selector)).map((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      const inViewport = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      return {
        visible: inViewport && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0,
        hit: !!hit && (hit === el || el.contains(hit)),
        disabled: !!el.matches?.(':disabled'),
        text: String(el.innerText || el.textContent || '').trim().slice(0, 240),
        box: { x: r.left, y: r.top, width: r.width, height: r.height, cx: x, cy: y },
      };
    });
    return { selector, items };
  })()`);
}

async function waitControl(selector, timeout = 15000) {
  return waitFor(`控件可见、命中且可用 ${selector}`, async () => {
    let probe = await probeSelector(selector);
    let item = probe.items.find((entry) => !entry.disabled && entry.box.width > 0 && entry.box.height > 0);
    if (!item) return null;
    if (!item.visible || !item.hit) {
      await evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.scrollIntoView({ block: 'center', inline: 'center' }); return true; })()`);
      probe = await probeSelector(selector);
      item = probe.items.find((entry) => entry.visible && entry.hit && !entry.disabled);
    }
    return item || null;
  }, timeout, 100);
}

async function click(selector, timeout = 15000) {
  await waitControl(selector, timeout);
  const clicked = await liveClickSelector(b, selector);
  must(clicked, `CDP 真点击失败：${selector}`);
  await sleep(60);
}

async function selectorForText(scopeSelector, tagSelector, text) {
  return waitFor(`文本控件 ${scopeSelector} ${tagSelector} ${text}`, () => evalExpr(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSelector)});
    if (!scope) return null;
    const wanted = ${JSON.stringify(text)};
    const el = Array.from(scope.querySelectorAll(${JSON.stringify(tagSelector)})).find((node) => {
      const r = node.getBoundingClientRect(), cs = getComputedStyle(node);
      return String(node.innerText || node.textContent || '').replace(/\\s+/g, ' ').trim() === wanted
        && r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'
        && !node.matches(':disabled');
    });
    if (!el) return null;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.id) { parts.unshift('#' + CSS.escape(cur.id)); break; }
      let part = cur.localName;
      const siblings = cur.parentElement ? Array.from(cur.parentElement.children).filter((n) => n.localName === cur.localName) : [];
      if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
      parts.unshift(part);
      cur = cur.parentElement;
    }
    const selector = parts.join(' > ');
    return document.querySelector(selector) === el ? selector : null;
  })()`), 15000, 100);
}

async function clickText(scopeSelector, tagSelector, text) {
  const selector = await selectorForText(scopeSelector, tagSelector, text);
  await click(selector);
  return selector;
}

const KEY_INFO = Object.freeze({
  Control: { code: 'ControlLeft', vk: 17 },
  Shift: { code: 'ShiftLeft', vk: 16 },
  a: { code: 'KeyA', vk: 65 },
  p: { code: 'KeyP', vk: 80 },
  P: { code: 'KeyP', vk: 80 },
  r: { code: 'KeyR', vk: 82 },
  Escape: { code: 'Escape', vk: 27 },
  Backspace: { code: 'Backspace', vk: 8 },
});

async function keyEvent(type, key, modifiers) {
  const info = KEY_INFO[key];
  must(info, `未登记的闸门按键 ${key}`);
  await b.send('Input.dispatchKeyEvent', {
    type,
    key,
    code: info.code,
    windowsVirtualKeyCode: info.vk,
    nativeVirtualKeyCode: info.vk,
    modifiers,
  });
}

async function tapKey(key, modifiers = 0) {
  await keyEvent('rawKeyDown', key, modifiers);
  await keyEvent('keyUp', key, modifiers);
}

async function chord(...keys) {
  let modifiers = 0;
  for (const key of keys) {
    if (key === 'Control') modifiers |= 2;
    if (key === 'Shift') modifiers |= 8;
    await keyEvent('rawKeyDown', key, modifiers);
  }
  for (const key of [...keys].reverse()) {
    if (key === 'Control') modifiers &= ~2;
    if (key === 'Shift') modifiers &= ~8;
    await keyEvent('keyUp', key, modifiers);
  }
}

async function realStatus() {
  const id = `p96-${crypto.randomUUID()}`;
  const result = await evalExpr(`(async () => {
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.core || !tauri.event) return { error: '真实 Tauri 桥缺席' };
    let off = null, timer = null, resolveReply = null;
    try {
      const reply = new Promise((resolve) => { resolveReply = resolve; });
      off = await tauri.event.listen('vvh-message', (event) => {
        const p = event && event.payload;
        if (!p || p.id !== ${JSON.stringify(id)}) return;
        clearTimeout(timer);
        if (p.ok) resolveReply({ data: p.data });
        else resolveReply({ error: p.error || 'status 失败' });
      });
      timer = setTimeout(() => resolveReply({ error: '真实 status 超时' }), 12000);
      tauri.core.invoke('vvh_request', {
        msg: JSON.stringify({ vvh: 'req', id: ${JSON.stringify(id)}, method: 'status', args: {} }),
      }).catch((error) => resolveReply({ error: String(error.message || error) }));
      return await reply;
    } finally { if (off) off(); }
  })()`);
  must(!result?.error, result?.error || 'status 无回执');
  return result.data;
}

async function readModel() {
  return evalExpr(`(() => {
    const paper = window.__sandboxPaper;
    if (!paper || !paper.model) return null;
    const cells = paper.model.getCells().map((c) => {
      let isLink = false;
      try { isLink = !!c.isLink(); } catch { /* noop */ }
      return {
        id: String(c.id), type: String(c.get('type') || ''), isLink,
        angle: Number(c.get('angle') || 0), position: c.get('position'),
        label: c.get('label'), netname: c.get('netname'),
        source: c.get('source'), target: c.get('target'),
      };
    });
    return {
      cells,
      selected: Array.from(window.__sandboxSelection?.() || []).map(String),
      domCells: document.querySelectorAll('[data-sandbox-wrapper] .joint-cell').length,
      history: window.__sandboxHistory?.() || null,
    };
  })()`);
}

function readDoc() {
  const raw = fs.readFileSync(docPath, 'utf8');
  const json = JSON.parse(raw);
  must(Array.isArray(json.cells), '.djs 缺 cells 数组');
  return { hash: sha256(raw), json };
}

async function visibleText(selector) {
  return evalExpr(`(() => Array.from(document.querySelectorAll(${JSON.stringify(selector)})).filter((el) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
  }).map((el) => String(el.innerText || el.textContent || '').trim()).join('\\n'))()`);
}

async function readDocErrors() {
  const selectors = ['[data-workbench-panel-doc-error]', '[data-doc-open-error]', '[data-doc-save-error]', '[data-doc-refused]', '[data-doc-bindfail]'];
  const values = {};
  for (const selector of selectors) values[selector] = await visibleText(selector);
  return values;
}

async function exerciseMockAi(status) {
  if (await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.aiPanel)})`) === false) {
    await click(SEL.aiToggle);
  }
  await waitFor('AI 面板挂载', () => evalExpr(`!!document.querySelector(${JSON.stringify(SEL.aiPanel)})`));
  const selectBackend = await waitFor('AI 后端选择器就绪', () => evalExpr(`document.querySelector(${JSON.stringify(SEL.aiBackend)})?.value || null`), 15000, 100);
  check('真实宿主与 UI 后端都为 mock', status?.agent?.backend === 'mock' && selectBackend === 'mock', {
    host: status?.agent?.backend || null, ui: selectBackend,
  });
  must(status?.agent?.backend === 'mock' && selectBackend === 'mock', '拒绝发送：当前不是隔离工程内的 mock，避免联网或读取真实 provider 配置');
  const warning = await visibleText(SEL.aiWarning);
  check('mock 模式显示“预设内容/不是真实 AI”警示', /预设内容|真实 AI|演示/.test(warning), warning);

  await click(SEL.aiInput);
  await chord('Control', 'a');
  await tapKey('Backspace');
  const prompt = '请演示工具调用；不要执行 shell，也不要修改文件。';
  await b.send('Input.insertText', { text: prompt });
  const sendSelector = await clickText(SEL.aiPanel, 'button', '发送');
  console.log(`  [selector] AI 发送（无稳定 data 锚，按可见文本生成）${sendSelector}`);

  const tools = await waitFor('mock shell 与 file_edit 工具卡完成', async () => {
    const rows = await evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.aiTool)})).map((el) => ({
      name: el.getAttribute('data-workbench-ai-tool') || '',
      state: el.getAttribute('data-workbench-ai-tool-state') || '',
      text: String(el.innerText || el.textContent || '').trim().slice(0, 500),
    }))`);
    return rows.some((row) => row.name === 'shell' && row.state === 'done')
      && rows.some((row) => row.name === 'file_edit' && row.state === 'done') ? rows : null;
  }, 30000, 120);
  check('mock 工具卡仅作为预设事件演示完成', tools.length >= 2, tools.map((row) => `${row.name}:${row.state}`));
  const userText = await visibleText(SEL.aiUserMessage);
  check('AI 输入经真实 composer 上屏', userText.includes(prompt), userText);

  await click('[data-workbench-ai-tool="shell"] [data-workbench-ai-expand]');
  const output = await waitFor('mock shell 详情展开', () => visibleText('[data-workbench-ai-tool="shell"] [data-workbench-ai-output]'), 8000, 100);
  check('mock shell 输出标明罐头结果', /counter_tb\.v: OK/.test(output), output);
  check('mock 未执行 shell 或修改 counter.v', !fs.existsSync(path.join(projectDir, 'counter.v')) && !fs.existsSync(path.join(projectDir, 'tb')));
  check('mock 未伪造复制/打开沙盒文档', !fs.existsSync(docPath));
}

async function closeAiPanel() {
  const expanded = await evalExpr(`document.querySelector(${JSON.stringify(SEL.aiToggle)})?.getAttribute('aria-expanded')`);
  if (expanded === 'true') await click(SEL.aiToggle);
}

async function compileAndCopy(sourceHash) {
  await click(SEL.sourceCard);
  const compiled = await waitFor('Yosys 编译图落到产品画布', async () => {
    const count = await evalExpr(`document.querySelectorAll(${JSON.stringify(SEL.jointCell)}).length`);
    return count > 0 ? count : null;
  }, 90000, 250);
  const sourceName = await visibleText(SEL.sourceName);
  check('欢迎页 .v 卡真编译出图', compiled > 0 && sourceName.includes(SOURCE_REL), { cells: compiled, sourceName });
  await waitControl(SEL.copySandbox, 10000);
  await click(SEL.copySandbox);
  const notice = await waitFor('产品复制回执', async () => {
    const text = await visibleText(SEL.canvasNotice);
    return /已复制到沙盒文件夹/.test(text) ? text : null;
  }, 15000, 100);
  check('产品 UI 显示真实复制回执', /p96_roundtrip/.test(notice), notice);

  const stored = await waitFor('产品 UI 写出 .djs', () => readDoc(), 20000, 150);
  check('复制产物是 {cells:[...]} 且含器件与连线', stored.json.cells.length > 0
    && stored.json.cells.some((cell) => !cell.isLink)
    && stored.json.cells.some((cell) => cell.isLink || (cell.source && cell.target)), {
    cells: stored.json.cells.length,
    links: stored.json.cells.filter((cell) => cell.isLink || (cell.source && cell.target)).length,
    sha256: stored.hash,
  });
  check('编译/mock 未改原始 Verilog', sha256(fs.readFileSync(path.join(projectDir, SOURCE_REL), 'utf8')) === sourceHash);
  return stored;
}

async function openSandboxDoc() {
  // 欢迎页清单只在挂载时读一次，复制后不会自动补卡；走产品真实的沙盒文档树，
  // 先真点刷新再展开目录，绝不直接 RPC openDoc。
  const expanded = await evalExpr(`document.querySelector(${JSON.stringify(SEL.docViewToggle)})?.getAttribute('aria-expanded')`);
  if (expanded !== 'true') await click(SEL.docViewToggle);
  await waitControl(SEL.docTreeRefresh, 20000);
  await click(SEL.docTreeRefresh);
  await waitControl(SEL.docTreeDir, 20000);
  const dirOpen = await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.docTreeDir)} + ' .ide-chevron-open')`);
  if (!dirOpen) await click(SEL.docTreeDir);
  await waitControl(SEL.docTreeFile, 20000);
  await click(SEL.docTreeFile);
  await waitFor('沙盒文档与只读模型挂载', async () => {
    const model = await readModel();
    return model && model.cells.length > 0 ? model : null;
  }, 30000, 150);
  const errors = await readDocErrors();
  const errorText = Object.values(errors).filter(Boolean).join('\n');
  check('文档打开/保存/绑定无产品错误', !errorText, errorText || 'none');
  check('沙盒 UI 与模型同时在场', await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.docPanel)}) && !!document.querySelector(${JSON.stringify(SEL.sandboxWrapper)}) && !!window.__sandboxPaper`));
}

async function editOneGate() {
  const before = await readModel();
  const beforeDisk = readDoc();
  const groupState = await evalExpr(`document.querySelector(${JSON.stringify(SEL.gateGroup)})?.getAttribute('data-collapsed')`);
  if (groupState === 'true') await click(SEL.gateGroup);
  await click(SEL.andGate);
  const afterAdd = await waitFor('真点部件库新增一颗 And', async () => {
    const model = await readModel();
    return model && model.cells.length === before.cells.length + 1 && model.domCells === before.domCells + 1 ? model : null;
  }, 10000, 100);
  const oldIds = new Set(before.cells.map((cell) => cell.id));
  const added = afterAdd.cells.find((cell) => !oldIds.has(cell.id) && cell.type === 'And' && !cell.isLink);
  must(added, '新增 And 未在只读模型中出现');
  check('屏幕器件数与模型同步 +1', afterAdd.domCells === before.domCells + 1 && afterAdd.cells.length === before.cells.length + 1, {
    domBefore: before.domCells, domAfter: afterAdd.domCells, id: added.id,
  });
  check('新增 And 自动选中', afterAdd.selected.length === 1 && afterAdd.selected[0] === added.id, afterAdd.selected);

  const addedDisk = await waitFor('新增 And 经文档 commit 真落盘', async () => {
    const disk = readDoc();
    return disk.hash !== beforeDisk.hash && disk.json.cells.some((cell) => String(cell.id) === added.id) ? disk : null;
  }, 15000, 120);
  check('新增器件的磁盘 SHA-256 真变化', addedDisk.hash !== beforeDisk.hash, {
    before: beforeDisk.hash, after: addedDisk.hash,
  });

  await chord('Control', 'r');
  const rotated = await waitFor('Ctrl+R 真旋转选中 And', async () => {
    const model = await readModel();
    const cell = model?.cells.find((entry) => entry.id === added.id);
    return cell && cell.angle !== added.angle ? model : null;
  }, 10000, 100);
  const rotatedCell = rotated.cells.find((cell) => cell.id === added.id);
  const rotatedDisk = await waitFor('旋转角度经文档 commit 真落盘', async () => {
    const disk = readDoc();
    const cell = disk.json.cells.find((entry) => String(entry.id) === added.id);
    return disk.hash !== addedDisk.hash && Number(cell?.angle) === rotatedCell.angle ? disk : null;
  }, 15000, 120);
  check('旋转同时改变屏幕模型与 .djs', rotatedCell.angle === ((added.angle + 90) % 360)
    && Number(rotatedDisk.json.cells.find((cell) => String(cell.id) === added.id)?.angle) === rotatedCell.angle
    && rotatedDisk.hash !== addedDisk.hash, {
    id: added.id, angleBefore: added.angle, angleAfter: rotatedCell.angle, sha256: rotatedDisk.hash,
  });
  return { id: added.id, angle: rotatedCell.angle, disk: rotatedDisk };
}

async function inspectAutoDrc() {
  const explicit = await probeSelector(SEL.explicitDrc);
  const drc = await evalExpr('Array.isArray(window.__sandboxDrc?.()) ? window.__sandboxDrc() : null');
  const illegal = await evalExpr(`document.querySelectorAll(${JSON.stringify(SEL.sandboxWrapper)} + ' .sm-illegal').length`);
  check('自动 DRC 只读快照可取（0 issues 不作为执行证明）', Array.isArray(drc), { issues: drc?.length ?? null, illegal });
  const explicitReady = explicit.items.some((item) => item.visible && item.hit && !item.disabled);
  check('显式 DRC 入口存在', explicitReady, explicitReady ? explicit.items : '未找到可见、可点且可用的 [data-testid="drc-run"] 或 [data-sandbox-drc-run]');
  if (!explicitReady) {
    check('DRC 执行回执钩子', false, '产品没有显式运行 DRC 按钮，也没有执行计数/回执；只读 __sandboxDrc() 无法证明本轮真运行');
    return;
  }
  // 真点显式 DRC 按钮：执行计数必须 +1（只数手动运行，自动防抖⛔ 计入）且上屏 DRC 回执，证明本轮真跑过。
  const runsBefore = await evalExpr('Number(window.__sandboxDrcRuns ?? 0)');
  await click(SEL.explicitDrc);
  try {
    const receipt = await waitFor('DRC 执行计数推进＋回执上屏', async () => {
      const runsAfter = await evalExpr('Number(window.__sandboxDrcRuns ?? 0)');
      if (runsAfter <= runsBefore) return null;
      const rows = await evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.notice)})).map((el) => String(el.innerText || el.textContent || '').trim())`);
      const notice = rows.find((text) => /DRC/.test(text)) || null;
      return notice ? { runsBefore, runsAfter, notice } : null;
    }, 8000, 100);
    check('DRC 执行回执钩子', receipt.runsAfter > receipt.runsBefore, receipt);
  } catch (error) {
    check('DRC 执行回执钩子', false, error.message);
  }
}

async function auditBindings() {
  const baseline = new Set(await evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.notice)})).map((el) => String(el.innerText || el.textContent || '').trim())`));
  await chord('Control', 'Shift', 'p');
  await waitFor('命令面板打开', () => evalExpr(`!!document.querySelector(${JSON.stringify(SEL.palette)})`));
  await click(SEL.paletteInput);
  await b.send('Input.insertText', { text: '审计部件绑定' });
  await waitControl(SEL.auditItem);
  await click(SEL.auditItem);
  try {
    const notice = await waitFor('绑定审计真实通知', async () => {
      const rows = await evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.notice)})).map((el) => String(el.innerText || el.textContent || '').trim())`);
      return rows.find((text) => !baseline.has(text) && /部件绑定审计/.test(text)) || null;
    }, 10000, 100);
    check('命令面板真运行部件绑定分析并上屏', true, notice);
  } catch (error) {
    check('命令面板真运行部件绑定分析并上屏', false, error.message);
  } finally {
    await tapKey('Escape');
  }
}

async function readIoRows() {
  return evalExpr(`Array.from(document.querySelectorAll(${JSON.stringify(SEL.ioRow)})).filter((el) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
  }).map((el) => {
    const spans = Array.from(el.querySelectorAll('span'));
    return {
      id: el.getAttribute('data-io-row') || '',
      kind: el.getAttribute('data-io-kind') || '',
      label: String(spans[0]?.textContent || '').trim(),
      value: String(spans[spans.length - 1]?.textContent || '').trim(),
      text: String(el.innerText || el.textContent || '').trim(),
    };
  })`);
}

async function waitIoValue(kind, label, value) {
  return waitFor(`IO ${kind} ${label}=${value}`, async () => {
    const rows = await readIoRows();
    return rows.find((row) => row.kind === kind && row.label === label && row.value === value) || null;
  }, 8000, 100);
}

async function setIoValue(kind, label, value) {
  const rows = await readIoRows();
  const row = rows.find((entry) => entry.kind === kind && entry.label === label);
  must(row, `IO 面板缺 ${kind} ${label}`);
  if (row.value !== value) {
    await click(`[data-io-row=${cssString(row.id)}]`);
  }
  return waitIoValue(kind, label, value);
}

async function ensurePaused() {
  const running = await evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running')`);
  if (running === 'true') {
    await click(SEL.simToggle);
    await waitFor('仿真暂停', () => evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running') === 'false'`), 8000, 100);
  }
  return running === 'false';
}

async function exerciseSimulation() {
  await click(SEL.ioButton);
  await waitFor('IO 面板打开', () => evalExpr(`!!document.querySelector(${JSON.stringify(SEL.ioPanel)})`));
  const rows = await readIoRows();
  const has = (kind, label) => rows.some((row) => row.kind === kind && row.label === label);
  must(has('input', 'a') && has('input', 'b') && has('output', 'y'), `编译图缺可观测 IO a/b/y：${JSON.stringify(rows)}`);
  check('真实编译图提供 IO a/b/y', true, rows.map((row) => `${row.kind}:${row.label}=${row.value}`));
  await waitControl(SEL.simToggle);
  await ensurePaused();
  check('仿真进入可单步暂停态', await evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running') === 'false'`));

  await setIoValue('input', 'a', '0');
  await setIoValue('input', 'b', '1');
  await waitControl(SEL.simStep);
  await click(SEL.simStep);
  await waitIoValue('output', 'y', '0');
  await setIoValue('input', 'a', '1');
  const beforeStep = await waitIoValue('output', 'y', '0');
  await waitControl(SEL.simStep);
  await click(SEL.simStep);
  const afterStep = await waitIoValue('output', 'y', '1');
  check('暂停态真拨输入并单步后输出 0→1', beforeStep.value === '0' && afterStep.value === '1', {
    inputs: 'a=1,b=1', before: beforeStep.value, after: afterStep.value,
  });
}

async function waveChecksum() {
  return evalExpr(`(() => {
    const anchor = document.querySelector(${JSON.stringify(SEL.waveChannels)});
    const panel = anchor?.parentElement?.parentElement;
    const canvas = panel?.querySelector('canvas');
    if (!canvas || !canvas.width || !canvas.height) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let i = 0; i < pixels.length; i++) hash = Math.imul(hash ^ pixels[i], 16777619) >>> 0;
    return { hash, width: canvas.width, height: canvas.height };
  })()`);
}

async function exerciseWaveform() {
  const running = await evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running')`);
  if (running !== 'true') {
    await click(SEL.simToggle);
    await waitFor('仿真恢复运行', () => evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running') === 'true'`), 8000, 100);
  }
  await click(SEL.waveToggle);
  const channels = await waitFor('波形面板挂载', async () => {
    const value = await evalExpr(`Number(document.querySelector(${JSON.stringify(SEL.waveChannels)})?.getAttribute('data-waveform-channels') || 0)`);
    return value > 0 ? value : null;
  }, 10000, 100);
  check('波形从真实命名 net 收集到通道', channels > 0, channels);
  const first = await waitFor('波形画布可读取像素', () => waveChecksum(), 8000, 100);
  const moved = await waitFor('运行态波形像素校验和变化', async () => {
    const next = await waveChecksum();
    return next && next.hash !== first.hash ? next : null;
  }, 10000, 120);
  check('运行态波形屏幕像素真推进', moved.hash !== first.hash, { before: first.hash, after: moved.hash });

  await click(SEL.simToggle);
  await waitFor('波形前仿真暂停', () => evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running') === 'false'`), 8000, 100);
  await sleep(250);
  const frozen1 = await waveChecksum();
  await sleep(300);
  const frozen2 = await waveChecksum();
  check('暂停态波形像素校验和冻结', frozen1 && frozen2 && frozen1.hash === frozen2.hash, {
    before: frozen1?.hash, after: frozen2?.hash,
  });
  await click(SEL.waveClose);
}

async function runGate() {
  const sourceHash = sha256(SOURCE_TEXT);
  const status = await realStatus();
  const sameRoot = typeof status?.projectRoot === 'string'
    && path.resolve(status.projectRoot).toLowerCase() === path.resolve(projectDir).toLowerCase();
  check('真实宿主 status 确认独立临时工程根', sameRoot, { projectRoot: status?.projectRoot || null, backend: status?.agent?.backend || null });
  must(sameRoot, '宿主工程根不是本闸临时目录；拒绝继续，避免碰真实工程');

  try {
    await exerciseMockAi(status);
  } catch (error) {
    check('mock AI 预设工具卡演示', false, error.message);
  }
  check('AI→沙盒产品工具桥', false, 'mock 未调用 host.copyToSandbox/host.openDoc，也没有 AI 工具结果驱动沙盒的入口；不计作真实模型能力');
  await closeAiPanel();

  const copied = await compileAndCopy(sourceHash);
  await openSandboxDoc();
  const edited = await editOneGate();
  await inspectAutoDrc();
  await auditBindings();

  try {
    await exerciseSimulation();
  } catch (error) {
    check('仿真/IO/单步真状态链', false, error.message);
  }
  try {
    await exerciseWaveform();
  } catch (error) {
    check('波形运行/冻结真屏幕链', false, error.message);
    const running = await evalExpr(`document.querySelector(${JSON.stringify(SEL.simToggle)})?.getAttribute('data-running')`);
    if (running === 'true') await click(SEL.simToggle).catch(() => false);
  }

  if (await evalExpr(`!!document.querySelector(${JSON.stringify(SEL.ioPanel)})`)) {
    await click('[data-io-close]').catch(() => false);
  }
  const finalDisk = readDoc();
  const finalCell = finalDisk.json.cells.find((cell) => String(cell.id) === edited.id);
  check('最终磁盘仍保留真编辑的 And 与角度', finalCell?.type === 'And' && Number(finalCell.angle) === edited.angle
    && finalDisk.hash !== copied.hash, { id: edited.id, angle: finalCell?.angle, sha256: finalDisk.hash });
  check('原始 Verilog 全程未变', sha256(fs.readFileSync(path.join(projectDir, SOURCE_REL), 'utf8')) === sourceHash);
  check('复制起点文件确实由产品 UI 生成', copied.json.cells.length > 0 && fs.existsSync(docPath));
  const errors = await readDocErrors();
  const errorText = Object.values(errors).filter(Boolean).join('\n');
  check('文档错误锚点全程为空', !errorText, errorText || 'none');
  check('真实 WebView2 无未处理 pageerror', pageErrors.length === 0, pageErrors);
}

async function cleanup() {
  if (proc?.pid) {
    try {
      execFileSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'pipe', timeout: 15000 });
    } catch { /* 已退出或 taskkill 回执非零；绝不 /IM 宽杀 */ }
    if (proc.exitCode === null && proc.signalCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 2000);
        proc.once('exit', () => { clearTimeout(timer); resolve(); });
      });
    }
  }
  if (b) b.close();
  if (proxy) {
    try { proxy.closeAllConnections?.(); } catch { /* noop */ }
    await new Promise((resolve) => proxy.close(() => resolve()));
  }
  if (work) {
    const tempRoot = path.resolve(os.tmpdir());
    const target = path.resolve(work);
    must(path.dirname(target) === tempRoot && path.basename(target).startsWith('p96-ai-sandbox-'), '拒绝清理非本闸临时目录');
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
      check('只清理本闸 exe 进程树与临时目录', true);
    } catch (error) {
      check('只清理本闸 exe 进程树与临时目录', false, error.message);
    }
  }
}

(async () => {
  try {
    must(fs.existsSync(EXE), `debug exe 缺席：${EXE}`);
    must(fs.existsSync(path.join(DIST, 'app.html')), `dist/app.html 缺席：${DIST}`);
    distReal = fs.realpathSync(DIST);
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'p96-ai-sandbox-'));
    profileDir = path.join(work, 'webview2-profile');
    projectDir = path.join(work, 'project');
    docPath = path.join(projectDir, DOC_REL);
    fs.mkdirSync(profileDir, { recursive: true });
    fs.mkdirSync(projectDir, { recursive: true });
    // 夹具必须先于 exe 启动落盘；Home 的源码卡只在挂载时读一次，事后补文件不会刷新。
    fs.writeFileSync(path.join(projectDir, SOURCE_REL), SOURCE_TEXT, { encoding: 'utf8', flag: 'wx' });

    cdpPort = await chooseCdpPort();
    proxy = http.createServer(serveDist);
    await new Promise((resolve, reject) => {
      proxy.once('error', reject);
      proxy.listen(0, '127.0.0.1', resolve);
    });
    proxyPort = proxy.address().port;
    await boot();
    await runGate();
  } catch (error) {
    fail++;
    console.log(`  FATAL ${clip(error.stack || error, 1400)}`);
    if (exeLog) console.log(`  [exe log] ${clip(exeLog, 1200)}`);
  } finally {
    try {
      await cleanup();
    } catch (error) {
      fail++;
      console.log(`  FAIL 清理安全校验 :: ${clip(error.message || error, 500)}`);
    }
  }
  console.log(`\n══ P96 AI→沙盒真机闸：PASS=${pass} FAIL=${fail}`);
  if (proxyMisses.length) console.log(`  [dist 404] ${clip(proxyMisses.join(', '), 500)}`);
  console.log('  预期缺口：AI→host.copyToSandbox/host.openDoc 工具桥（mock 后端 limitation，⛔ 计作真实模型能力）。');
  process.exitCode = fail ? 1 : 0;
})();
