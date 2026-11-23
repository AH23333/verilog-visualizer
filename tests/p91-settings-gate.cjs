// P91／设置页·真机逐项真点闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、真点开设置页
//  逐项真点〔搜索/错值/恢复默认/即时生效〕，headless/CI 形 ⛔ 跑）。父会话新一轮第 3 件「设置页：
//  搜索设置、改错值、恢复默认、改了之后立刻生效这件事——逐项真点」。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p91-settings-gate.cjs [distDir]`）。
//
// 逐项（CDP 真点击＋真输入，⛔ 页内直接赋值装交互）：
//  [S1] Ctrl+, 开设置页（data-testid="settings-panel" 真出）
//  [S2] 搜索：'grid' 模糊过滤命中网格键、'zzzzz' 零命中、清空回全表（行数真变）
//  [S3] 错值：gridSize 输 'abc' 回车＝草稿回旧值（⛔ 半截噪声出门；⛔ 宿主拒单行出现）
//  [S4] 超界：gridSize 输 9999（max 64）回车＝**本地回旧值**（DraftField 超界同判〔EsetDraftField
//       同族〕——⛔ 超界值发 RPC 撞宿主 range 拒单噪声）；再输 32 回车＝**真提交**（改动杠/恢复钮出现）
//  [S5] 恢复默认：点 set-reset-sandbox.gridSize＝回 def 16＋恢复钮消失（改动态清）＋盘上
//       .vscode/settings.json 真落 32→16 两颗值（**持久链**）
//  [S6] 即时生效（editor.*／files.* 那颗调用点）：勾掉 editor.minimap＝小地图**不 reload 当场收宽看不见**、
//       勾回即回（两拍对照）；fontSize 14→20＝编辑器字号**不 reload 即变**；盘上落的是顶层平名
//       `"editor.minimap": false`（VS Code 自家形状・⛔ verilogViz 前缀影子）；行面⛔ 出拒句。
//       ⚠ 「看不见」那一维＝渲染宽度：Monaco 关小地图是把容器收成 0 宽而⛔ 摘 DOM 节点，
//        旧臂拿 `!!querySelector('.minimap canvas')` 判它＝把 DOM 在场当屏上在场（实测恒 true＝会说谎的尺）。
//  [S7] 「窗口」区那颗调用点（window.* 两颗・`writeWindowMode`）：真键盘 ArrowUp 换档 → 盘上落屏上那一档＋零拒句。
//  [S8] 两级 Esc 出口（R561・题库③续账）：设置面开着真点「文件」开下拉 → 第一颗 Esc 只收下拉（设置页
//       与面板仍在场）→ 第二颗才收设置页。修前那一拍＝一颗 Esc 把两层一起关掉（真机现读 C2）。
// 前置＝从树**真点**（CDP 鼠标＋命中校）开那份 .v：旧形是页内合成 `el.click()`，arborist 不认合成事件
//  ⇒ 整条腿在 [S1] 之前超时中止（2026-11-23 实测 RC=2・PASS=0/FAIL=0＝一格没量到）。
// PASS/FAIL 只管**功能健全**（页真开/搜真滤/错真拒/界真拦/默认真回/改真生效）。
// 工程 .tmpbuild/settings-proj 幂等清建；wv2 档案跑完收（磁盘纪律）；截图落 .tmpbuild/shots/。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('child_process');
// 真点那颗＝真机腿共用的主人（tests/_liveUi.cjs）——⛔ 在本档另抄一份点击形状（R560：p89/p90 接同一颗）。
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'settings-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-settings-profile');
const SHOTS = path.join(ROOT, '.tmpbuild', 'shots');
let profileDir = '';
const CDP = '9372';
const PROXY_PORT = 18147;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('uncaughtException', (e) => console.log('  [debug] uncaughtException：' + String(e && e.stack || e).slice(0, 300)));
process.on('unhandledRejection', (e) => console.log('  [debug] unhandledRejection：' + String(e && e.stack || e).slice(0, 300)));
const t0 = Date.now();
const log = (s) => console.log(`[t+${String(Date.now() - t0).padStart(7)}ms] ${s}`);
let pass = 0, fail = 0, residuals = 0;
const hard = (name, cond, why) => {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + String(why).slice(0, 240) : '')); }
};
async function waitFor(label, fn, timeout = 60000, stepMs = 120) {
  const dl = Date.now() + timeout; let last;
  while (Date.now() < dl) { try { const v = await fn(); if (v !== null && v !== undefined && v !== false) return v; } catch (e) { last = e; } await sleep(stepMs); }
  throw new Error(`${label} 超时${last ? '：' + String(last).slice(0, 160) : ''}`);
}

function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  const lines = ['module settings_top(input logic clk, input logic [7:0] d, output logic [7:0] q);'];
  for (let i = 0; i < 60; i++) lines.push(`  wire [7:0] pad_${String(i).padStart(2, '0')};`);
  lines.push('  always_ff @(posedge clk) q <= d;');
  lines.push('endmodule');
  fs.writeFileSync(path.join(PROJ, 'settings_top.v'), lines.join('\n') + '\n', 'utf8');
}

async function connectWs(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0; const pending = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) { pending.get(m.id).res(m); pending.delete(m.id); }
        else if (m.method === 'Inspector.targetCrashed') console.log('  [debug] ⚠ 渲染进程崩溃');
      };
      const send = (method, params) => new Promise((res, rej) => {
        if (ws.readyState !== 1) { rej(new Error('CDP 已合（readyState=' + ws.readyState + '）')); return; }
        const id = ++seq;
        pending.set(id, { res, rej });
        try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); }
      });
      ws.onclose = () => { for (const [, p] of pending) p.rej(new Error('CDP 断线')); pending.clear(); };
      ws.onerror = () => { for (const [, p] of pending) p.rej(new Error('CDP 错误')); pending.clear(); };
      const evalExpr = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.result && r.result.exceptionDetails) throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails).slice(0, 220));
        return r.result?.result?.value;
      };
      resolve({ send, evalExpr, close: () => { try { ws.close(); } catch { } } });
    };
    ws.onerror = () => reject(new Error('CDP 连不上'));
    setTimeout(() => reject(new Error('CDP 连接超时')), 10000);
  });
}
const killExe = (proc) => { try { execFileSync('taskkill', ['/F', '/PID', String(proc.pid)], { stdio: 'pipe' }); return true; } catch { return false; } };
async function bootExe() {
  profileDir = `${PROFILE}-${Date.now()}`;
  const proc = spawn(EXE, [], {
    cwd: PROJ,
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP} --proxy-server=127.0.0.1:${PROXY_PORT} --proxy-bypass-list=<-loopback>`, WEBVIEW2_USER_DATA_FOLDER: profileDir },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let exeLog = '';
  proc.stdout.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  proc.stderr.on('data', (d) => { exeLog = (exeLog + d).slice(-3000); });
  const page = await waitFor('CDP app.html 页', async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json();
    return list.find((t) => t.type === 'page' && /app\.html/.test(t.url || ''));
  }, 90000, 2000);
  const cdp = await connectWs(page);
  await cdp.send('Inspector.enable').catch(() => { });
  await waitFor('__TAURI__ 桥', async () => {
    const ok = await cdp.evalExpr(`!!(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.event)`).catch(() => false);
    return ok ? true : null;
  }, 60000, 1000);
  return { proc, ...cdp, getLog: () => exeLog };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.map': 'application/json', '.wasm': 'application/wasm' };
function serveDist(req, res) {
  try {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '') p = '/app.html';
    const fp = path.join(DIST, p);
    if (!fp.startsWith(DIST) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(fp)] ?? 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e).slice(0, 120)); }
}
async function startProxy() {
  const proxy = http.createServer(serveDist);
  await new Promise((res, rej) => { proxy.once('error', rej); proxy.listen(PROXY_PORT, '127.0.0.1', res); });
  return proxy;
}

async function pressCombo(b, key, code, vk, modifiers) {
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
}
/** 屏上那一眼的存档：CDP 截图落 D 盘 `.tmpbuild/shots/`（数字要能对回那张图）。
 *  ⛔ 静默吞失败——拿不到图就照实说，⛔ 让正文里那句「截图在 X」变成谎话。 */
async function shot(b, name) {
  try {
    fs.mkdirSync(SHOTS, { recursive: true });
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data ?? r.result?.data, 'base64'));
    return true;
  } catch (e) { log(`  ⚠ 截图没成 ${name}：${String(e).slice(0, 80)}`); return false; }
}

/** 输入一颗草稿值（点聚焦→Ctrl+A→insertText→Enter〔fire on blur 同款〕）。 */
async function typeInto(b, selector, text) {
  const ok = await clickSelector(b, selector);
  if (!ok) return false;
  await pressCombo(b, 'a', 'KeyA', 65, 2);
  await b.send('Input.insertText', { text: String(text) });
  await pressCombo(b, 'Enter', 'Enter', 13, 0);
  return true;
}
const rowCount = (b) => b.evalExpr(`document.querySelectorAll('[data-testid="settings-panel"] code').length`);
const rowVisible = (b, key) => b.evalExpr(`(() => { const el = document.querySelector('[data-testid="set-${key}"], [data-testid="eset-${key}"]'); return el ? !!(el.offsetWidth || el.offsetHeight) : false; })()`);
const rowErrCount = (b) => b.evalExpr(`document.querySelectorAll('[data-testid^="set-err-"]').length`);
/** 可见控件键清单（诊断用——「当前值」滤区与 ignored/姿态不滤区各是谁）。 */
const visibleKeys = (b) => b.evalExpr(`(() => {
  const out = [];
  document.querySelectorAll('[data-testid="settings-panel"] input[data-testid], [data-testid="settings-panel"] select[data-testid]').forEach((el) => {
    const id = el.getAttribute('data-testid') || '';
    if (id === 'settings-search') return;
    const vis = !!(el.offsetWidth || el.offsetHeight);
    if (vis) out.push(id);
  });
  return out;
})()`);

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-settings-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
  }
  const proxy = await startProxy();
  log(`静态代理起在 127.0.0.1:${PROXY_PORT}（喂 ${path.relative(ROOT, DIST)}）`);
  const exes = [];
  let failed = null;
  try {
    const b = await bootExe();
    lastLog = b.getLog;
    exes.push(b.proc);
    await waitFor('活动栏在（壳真起来）', () => b.evalExpr(`!!document.querySelector('[data-workbench-toggle-search]')`), 120000, 500);
    // 开一份源码（minimap/字号即时生效的对照面）——旧形这里是页内合成 `el.click()`：arborist 不认
    // 合成 click（r401 在案「树行开格类交互⛔ 合成事件」），且旧那两行找不到元素也照返 true
    // ⇒ 点开没中也没人知道，整条腿在 [S1] 之前超时中止（2026-11-23 实测 RC=2・PASS=0/FAIL=0）。
    // 现在＝真点（CDP 鼠标）＋命中校，点不开当场把读数报出来。
    const openedFromTree = await clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:settings_top.v"]');
    hard('[前置] 树里那颗 .v 真点得到（命中者＝它自己或它的子孙）', openedFromTree === true, 'selector 命中不到或中心交给别人');
    await waitFor('编辑器出内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('settings_top')`), 60000);
    await waitFor('minimap canvas 在', () => b.evalExpr(`!!document.querySelector('.monaco-editor .minimap canvas')`), 30000);

    // ── [S1] Ctrl+, 开设置页 ──────────────────────────────────────────────
    await pressCombo(b, ',', 'Comma', 188, 2);
    hard('[S1] Ctrl+, 开设置页（真键盘命令链）', await waitFor('设置页出', () => b.evalExpr(`!!document.querySelector('[data-testid="settings-panel"]')`), 15000, 250));
    // cfg 是异步拉（bridgeConfigProvenance）——搜索框只在 cfg 在场才挂（L374）；行数 >10＝挂全了再点
    await waitFor('设置行挂全（cfg 到）', async () => (await rowCount(b)) > 10 ? true : null, 15000, 250);
    // 窗口/编辑器两节各走自己的异步（loadWindowOpenModes/subscribeEditorSettings）——挂齐再量全表
    await waitFor('两异步节挂齐', () => b.evalExpr(`!!document.querySelector('[data-testid="set-window-open"]') && !!document.querySelector('[data-testid="eset-section"]')`), 15000, 250);

    // ── [S2] 搜索过滤 ─────────────────────────────────────────────────────
    const allRows = await rowCount(b);
    hard('[S2] 全表行数 >10（名册派生在案）', allRows > 10, `rows=${allRows}`);
    hard('[S2] 点搜索框', await clickSelector(b, '[data-testid="settings-search"]'));
    await b.send('Input.insertText', { text: 'grid' });
    await sleep(400);
    const gridRows = await rowCount(b);
    const gridVisible = await rowVisible(b, 'sandbox.gridSize');
    const minimapHiddenByFilter = await rowVisible(b, 'editor.minimap');
    const keysAfterGrid = await visibleKeys(b);
    log(`[S2] 'grid' 过滤后行数=${gridRows}（gridSize 在=${gridVisible}，minimap 在=${minimapHiddenByFilter}）可见键=${JSON.stringify(keysAfterGrid)}`);
    hard("[S2] 'grid' 模糊过滤收窄（>0 且 <全表）", gridRows > 0 && gridRows < allRows, `rows=${gridRows}`);
    hard('[S2] gridSize 行在滤中', gridVisible === true);
    hard('[S2] minimap 行被滤掉（eset 区同滤——p91 修的正是「eset 区不吃搜索串」）', minimapHiddenByFilter === false);
    await typeInto(b, '[data-testid="settings-search"]', 'zzzzz');
    await sleep(400);
    const zeroRows = await rowCount(b);
    const keysAfterZz = await visibleKeys(b);
    log(`[S2] 'zzzzz' 后行数=${zeroRows} 可见键=${JSON.stringify(keysAfterZz)}`);
    hard("[S2] 'zzzzz' 零命中（滤到零行也要诚实）", zeroRows === 0 && keysAfterZz.length === 0, `rows=${zeroRows} keys=${JSON.stringify(keysAfterZz)}`);
    await typeInto(b, '[data-testid="settings-search"]', '');
    await sleep(400);
    hard('[S2] 清空回全表', (await rowCount(b)) === allRows, `rows=${await rowCount(b)}`);

    // ── [S3] 错值（非数字＝草稿回旧值，⛔ 出门）────────────────────────────
    const gridBefore = await b.evalExpr(`document.querySelector('[data-testid="set-sandbox.gridSize"]').value`);
    await typeInto(b, '[data-testid="set-sandbox.gridSize"]', 'abc');
    await sleep(500);
    const gridAfterAbc = await b.evalExpr(`document.querySelector('[data-testid="set-sandbox.gridSize"]').value`);
    const rowErrAbc = await rowErrCount(b);
    log(`[S3] gridSize：前=${gridBefore} 输 abc 后=${gridAfterAbc} 行错=${rowErrAbc}`);
    hard('[S3] 非数字错值＝草稿回旧值（⛔ 半截噪声出门）', gridAfterAbc === gridBefore, `${gridBefore}→${gridAfterAbc}`);
    hard('[S3] ⛔ 宿主拒单行（本地拦住＝零 RPC 噪声）', rowErrAbc === 0, `rowErr=${rowErrAbc}`);

    // ── [S4] 超界＋合法提交 ────────────────────────────────────────────────
    await typeInto(b, '[data-testid="set-sandbox.gridSize"]', '9999');
    await sleep(500);
    const gridAfterOver = await b.evalExpr(`document.querySelector('[data-testid="set-sandbox.gridSize"]').value`);
    hard('[S4] 超界（max 64 输 9999）＝本地回旧值（DraftField 超界同判——⛔ 发 RPC 撞宿主 range）', gridAfterOver === gridBefore, `${gridBefore}→${gridAfterOver}`);
    await typeInto(b, '[data-testid="set-sandbox.gridSize"]', '32');
    await sleep(800);
    const gridAfter32 = await b.evalExpr(`document.querySelector('[data-testid="set-sandbox.gridSize"]').value`);
    hard('[S4] 合法值 32＝真提交（草稿跟着宿主折法走）', gridAfter32 === '32', `value=${gridAfter32}`);
    hard('[S4] 改动后恢复钮出现（改动态在案）', await waitFor('恢复钮出现', () => b.evalExpr(`!!document.querySelector('[data-testid="set-reset-sandbox.gridSize"]')`), 8000, 200));
    await waitFor('settings.json 落 32（持久链）', () => {
      try { const t = fs.readFileSync(path.join(PROJ, '.vscode', 'settings.json'), 'utf8'); return /"verilogViz\.sandbox\.gridSize"\s*:\s*32/.test(t) ? true : null; } catch { return null; }
    }, 10000, 200);
    hard('[S4] 盘上 settings.json 真落 32（持久链——键形 verilogViz.*〔splice_setting_text〕）', true);

    // ── [S5] 恢复默认 ─────────────────────────────────────────────────────
    hard('[S5] 点恢复钮', await clickSelector(b, '[data-testid="set-reset-sandbox.gridSize"]'));
    await sleep(800);
    const gridAfterReset = await b.evalExpr(`document.querySelector('[data-testid="set-sandbox.gridSize"]').value`);
    hard('[S5] 恢复默认＝回 def 16', gridAfterReset === '16', `value=${gridAfterReset}`);
    hard('[S5] 恢复后恢复钮消失（改动态清——没改不画钮）', (await b.evalExpr(`!!document.querySelector('[data-testid="set-reset-sandbox.gridSize"]')`)) === false);
    const diskReset = fs.readFileSync(path.join(PROJ, '.vscode', 'settings.json'), 'utf8');
    hard('[S5] 盘上回 16（或键摘——默认不 persistent 脏值）', /"verilogViz\.sandbox\.gridSize"\s*:\s*16/.test(diskReset) || !diskReset.includes('gridSize'), diskReset.slice(0, 200));

    // ── [S6] 即时生效（editor.* 走 updateConfig 的 Leaf 通道保形写 `.vscode/settings.json` 顶层平名）─────
    // 二-11 的两处调用点在 R456（`4bc3ebb4`）就接好线了，而本闸一直⛔ 复跑＝五臂还钉着「写面闸误伤 .vscode
    // ⇒ 拒句上屏＋勾态回弹＋盘上没写」那副已过期形状（2026-11-23 腿修通后现读：五颗全红＝红得反了）。
    // ⚠ 屏上那一维＝小地图的**渲染宽度**：Monaco 关它是把容器收成 0 宽、⛔ 摘 DOM 节点——旧臂那句
    //  `!!document.querySelector('.minimap canvas')` 把「DOM 在场」当「屏上在场」，实测宽 120→0→120 它恒 true。
    //  五维对照读数＝`.tmpbuild/patrol/probe-p91-minimap.txt`（inDom／offsetParent／display／visibility／rect 宽）。
    const mmRead = () => b.evalExpr(`(() => {
      const bx = document.querySelector('.monaco-editor .minimap'), cv = document.querySelector('.monaco-editor .minimap canvas');
      const w = (el) => el ? Math.round(el.getBoundingClientRect().width) : -1;
      return { boxW: w(bx), canvasW: w(cv), inDom: !!cv };
    })()`);
    const uiRead = () => b.evalExpr(`(() => ({
      checked: document.querySelector('[data-testid="eset-editor.minimap"]')?.checked ?? null,
      why: document.querySelector('[data-testid="eset-why"]')?.textContent ?? null,
    }))()`);
    const mm0 = await mmRead();
    hard('[S6] 小地图起始看得见（def true・渲染宽 >0）', mm0.canvasW > 0 && mm0.boxW > 0, JSON.stringify(mm0));
    await shot(b, 'p91-s6-1-minimap-on.png');
    hard('[S6] 点 editor.minimap 勾（真鼠标＋命中校）', (await clickSelector(b, '[data-testid="eset-editor.minimap"]')) === true);
    await sleep(2000);
    const mm1 = await mmRead(), ui1 = await uiRead();
    log(`[S6] 勾后 2s：${JSON.stringify(mm1)} ui=${JSON.stringify(ui1)}`);
    hard('[S6] ⛔ 拒句上屏（eset-why 缺席＝写链真成；旧形那颗「被拒：writeTextFile…」＝写面闸误伤，二-11 已结案）', ui1.why === null, JSON.stringify(ui1));
    hard('[S6] 勾态跟手＝画成关着（⛔ 受控回弹装「改不动」，也⛔ 没写成却假装改成）', ui1.checked === false, JSON.stringify(ui1));
    hard('[S6] 小地图不 reload 当场收宽＝屏上看不见（即时生效链真踩到那一拍）', mm1.canvasW === 0 && mm1.boxW === 0, JSON.stringify(mm1));
    hard('[S6] 反钉新尺的射程＝DOM 节点照旧在场（屏上没了⛔ 等于节点被摘・⛔ 再拿 querySelector 当那把尺）', mm1.inDom === true, JSON.stringify(mm1));
    await shot(b, 'p91-s6-2-minimap-off.png');
    const diskMm = (() => { try { return fs.readFileSync(path.join(PROJ, '.vscode', 'settings.json'), 'utf8'); } catch { return '(无档)'; } })();
    hard('[S6] 盘上真落顶层平名 "editor.minimap": false（保形写・⛔ verilogViz 前缀影子＝VS Code 自家形状）',
      /"editor\.minimap"\s*:\s*false/.test(diskMm) && !diskMm.includes('verilogViz.editor'), diskMm.slice(0, 200));
    // 第三拍＝勾回（两拍对照：那颗 0 宽是这一勾造成的，⛔ 拿「恰好读到 0」当巧合）
    hard('[S6] 勾回那颗勾真点得到', (await clickSelector(b, '[data-testid="eset-editor.minimap"]')) === true);
    await sleep(2000);
    const mm2 = await mmRead();
    hard('[S6] 勾回即回（宽 0→正＝同一颗腿的反向对照）', mm2.canvasW > 0 && mm2.boxW > 0, JSON.stringify(mm2));
    await shot(b, 'p91-s6-3-minimap-back.png');
    const fsOf = () => b.evalExpr(`(() => { const el = document.querySelector('.monaco-editor .view-lines'); return el ? getComputedStyle(el).fontSize : null; })()`);
    const whyOf = () => b.evalExpr(`(document.querySelector('[data-testid="eset-why"]')?.textContent ?? null)`);
    const fsBefore = await fsOf();
    await typeInto(b, '[data-testid="eset-editor.fontSize"]', '20');
    await sleep(1500);
    const fsAfter = await fsOf(), why2 = await whyOf();
    log(`[S6] fontSize：${fsBefore}→${fsAfter} why=${why2}`);
    hard('[S6] 字号当场真变（14px→20px＝同一颗广播腿的第二颗正件・⛔ 只存值不生效）', fsBefore === '14px' && fsAfter === '20px', `${fsBefore}→${fsAfter}`);
    hard('[S6] 字号那颗⛔ 出拒句（同一颗 updateConfig 写链）', why2 === null, String(why2));
    const diskFs = (() => { try { return fs.readFileSync(path.join(PROJ, '.vscode', 'settings.json'), 'utf8'); } catch { return '(无档)'; } })();
    // ⚠ 这一颗问的是「保形写没顶掉上一颗」，值按**最后一拍**写：第三拍勾回＝盘上该是 true（2026-11-23
    //  首跑就是栽在这儿——要求 false＝把自家上一拍的勾回当产品错，红得是我这条断言而⛔ 产品）。
    hard('[S6] 盘上两颗键共存（fontSize 20 没顶掉 minimap 那颗・落的＝勾回那拍的 true）',
      /"editor\.fontSize"\s*:\s*20/.test(diskFs) && /"editor\.minimap"\s*:\s*true/.test(diskFs), diskFs.slice(0, 240));

    // ── [S7] 「窗口」区那颗调用点（`openWindowDecision.writeWindowMode`＝二-11 的第二半）─────────────
    // ⛔ 拿编辑器区通了替它结案：那是另一颗调用点、另一族键（window.* 两颗）。
    // 原生 <select> 的弹出层⛔ 是页内 DOM（CDP 鼠标点不到那张系统菜单），所以换档这一发走**真键盘**：
    // 焦点落上去（focus 由页内给＝夹具，⛔ 它改值）＋ArrowUp 真键（Chromium 键盘换档当场 fire change＝
    // 与用户手改同一发信号）。判据咬的是「值真变了＋盘上落的就是屏上那一档＋零拒句」，⛔ 页内赋 select.value。
    const winSel = '[data-testid="set-window-open"] select';
    const winRow = () => b.evalExpr(`(() => { const sel = document.querySelector(${JSON.stringify(winSel)}); if (!sel) return null; const row = sel.closest('div'); return { key: row?.querySelector('code')?.textContent ?? null, value: sel.value, focused: document.activeElement === sel }; })()`);
    await b.evalExpr(`(() => { const sel = document.querySelector(${JSON.stringify(winSel)}); if (sel) sel.scrollIntoView({ block: 'center' }); })()`);
    await sleep(300);
    const win0 = await winRow();
    hard('[S7] 窗口区那颗 select 在场且行面认得出键名（同颗 select 与它自己的 key 一起读・⛔ 猜哪一行）',
      !!win0 && /^window\.open(Folders|Files)InNewWindow$/.test(String(win0.key)), JSON.stringify(win0));
    await b.evalExpr(`(() => { const sel = document.querySelector(${JSON.stringify(winSel)}); sel.focus(); return true; })()`);
    await pressCombo(b, 'ArrowUp', 'ArrowUp', 38, 0);
    await sleep(1500);
    const win1 = await winRow();
    const winWhy = await b.evalExpr(`(document.querySelector('[data-testid="set-window-why"]')?.textContent ?? null)`);
    log(`[S7] 档位：${JSON.stringify(win0)}→${JSON.stringify(win1)} why=${winWhy}`);
    hard('[S7] 真键盘那一发真换到档（值变了＝change 真发过・⛔ 赋 value 冒充）', !!win1 && win1.value !== win0.value, `${win0.value}→${win1?.value}`);
    hard('[S7] ⛔ 拒句上屏（set-window-why 缺席＝writeWindowMode 那颗调用点接通）', winWhy === null, String(winWhy));
    const diskWin = (() => { try { return fs.readFileSync(path.join(PROJ, '.vscode', 'settings.json'), 'utf8'); } catch { return '(无档)'; } })();
    const winLanded = new RegExp('"' + String(win1.key).replace(/\./g, '\\.') + '"\\s*:\\s*"' + win1.value + '"').test(diskWin);
    hard('[S7] 盘上落的就是屏上那一档（顶层平名 window.*・⛔ verilogViz 前缀影子）',
      winLanded && !diskWin.includes('verilogViz.window'), `${win1.key}=${win1.value} :: ${diskWin.slice(0, 240)}`);
    await shot(b, 'p91-s7-window-mode.png');

    // ── [S8] 两级 Esc 出口（R561・题库③续账）───────────────────────────────
    // 屏幕上那一眼＝设置面开着・真点「文件」开下拉・真按 Esc。修前那一拍：下拉与**整面设置页**一起没了
    // （下拉既没进 Esc 在场台账、也没消费那一颗，底下 SettingsWorkbench 的 window 监听照判"最顶＝我"）。
    // 判据一律现读屏上在场否・⛔ 拿 z 档或 CSS 猜"应该关不掉"——那正是 R556 把这题记成 NOVERDICT 欠下的那一栏。
    const s8Expr = `({ overlay: !!document.querySelector('[data-workbench-settings-overlay]'), panel: !!document.querySelector('[data-testid="settings-panel"]'), drop: !!document.querySelector('[data-titlebar-menu="file"]') })`;
    if (!(await b.evalExpr(`!!document.querySelector('[data-workbench-settings-overlay]')`))) {
      await pressCombo(b, ',', 'Comma', 188, 2);
      await waitFor('设置页回到场（[S8] 前置）', () => b.evalExpr(`!!document.querySelector('[data-workbench-settings-overlay]')`), 15000, 250);
    }
    hard('[S8] 前置＝设置面真开着（⛔ 空跑把两级出口混成一颗绿灯）', (await b.evalExpr(s8Expr)).overlay === true);
    // `.tb-menu-title` 第 0 颗＝「文件」（tb-left 序 file/view/terminal/help・与 r-f12 [7d] 同一颗约定），
    // 且中心命中校过＝开着遮罩也真点得动那颗（R556 放开的那 35px 带在这一拍一并复称）。
    hard('[S8] 开着设置面真点得到「文件」（命中自己）', (await clickSelector(b, '.tb-menu-title')) === true);
    await sleep(400);
    const s8open = await b.evalExpr(s8Expr);
    hard('[S8] 下拉真开而设置页仍在场（承 [7d][7e] 的真机同拍）', s8open.drop === true && s8open.overlay === true, JSON.stringify(s8open));
    await shot(b, 'p91-s8-1-drop-open.png');
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    await sleep(450);
    const s8one = await b.evalExpr(s8Expr);
    hard('[S8] 第一颗 Esc 只收下拉＝设置页还在那一页（⛔ 连坐关掉用户正看着的那一面）',
      s8one.drop === false && s8one.overlay === true && s8one.panel === true, JSON.stringify(s8one));
    await shot(b, 'p91-s8-2-esc-one.png');
    await pressCombo(b, 'Escape', 'Escape', 27, 0);
    await sleep(450);
    const s8two = await b.evalExpr(s8Expr);
    hard('[S8] 第二颗 Esc 收得掉设置页（下拉的账随关随销・⛔ 把出口做成 Esc 叫不动）', s8two.overlay === false, JSON.stringify(s8two));
    await shot(b, 'p91-s8-3-esc-two.png');
  } catch (e) {
    failed = e;
    console.log('  [debug] 异常中止：' + String(e && e.stack || e).slice(0, 400));
  } finally {
    for (const p of exes) killExe(p);
    try { proxy.close(); } catch { }
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\n══ P91 读数台：PASS=${pass} FAIL=${fail} 残余=${residuals}（残余＝移交在案的如实登记，修好自动转 strict）${failed ? '（异常中止在场）' : ''}`);
  if (failed) { console.log('  exe 尾日志：' + lastLog().slice(-600)); process.exit(2); }
  process.exit(fail ? 1 : 0);
}
main();
