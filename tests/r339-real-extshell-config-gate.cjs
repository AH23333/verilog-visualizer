#!/usr/bin/env node
/* R339／#158：真 VS Code 扩展壳点开「设置与姿态」——那颗拼错的键 sandbox.gridSise 带着 unknown 上屏（发版形态那一跑）。
 * 本闸自含起法（牙＝vv-studio 那颗品牌 VS Code 真 exe，⛔ tauri）：
 *   node tests/r339-real-extshell-config-gate.cjs [--exe=<真机exe>] [--timeoutMs=300000]
 * 前提：真 exe 在场（默认 D:\vv-studio\vscode\.build\electron\Verilog Visualizer.exe）・
 *   extension/dist/extension.cjs 已建好・extension/webview/ 已 webview:sync（装载第一候选）・
 *   盘上零 Verilog Visualizer.exe 在跑（起手验——VS Code 单例握手会把本闸的 spawn 转发给旧进程，测的就不是它了）。
 * 线路（全部现读钉死）：spawn(EXE, ['.', 证人ws, ws\main.djs, --extensionDevelopmentPath, …]) →
 *   stderr 解析「DevTools listening on ws://127.0.0.1:<口>/」——⚠ --remote-debugging-port 的值被
 *   VS Code argv 吞掉，口是每次随机的，只能从 stderr 解析（R339 三跑实验钉死：带旗标→随机口・不带→不开）→
 *   /json 找 workbench page＋vscode-webview 外壳 iframe（扩展 dev 模式 autoOpen 的面板＝扩展真激活的实锤）→
 *   外壳 Runtime.enable 枚举执行上下文——真 SPA 在外壳的嵌套同源子帧（fake.html）里，⛔ OOPIF、
 *   ⛔ setAutoAttach，走 executionContextCreated 的 contextId 那条路（实验 H/I 钉死）→ DOM 直驱。
 * 五格（全走真线：真 exe・真扩展宿主・真 webview 服务工・真 .vscode/settings.json 读写）：
 *   [1] 真窗＋装载线：stderr 解析出 DevTools 口・/json 有「扩展开发宿主」窗・tabs 含 main.djs・
 *       vscode-webview 外壳 iframe 出现（面板 autoOpen＝AH233.verilog-visualizer-vscode 真激活）
 *   [2] SPA 在场：外壳上下文里探到 button[data-testid="settings-entry"]（#root 在・title「Verilog Visualizer」）
 *   [3] 点 ⚙ → [data-testid="settings-panel"] 开 → 「出处：VS Code 设置（含用户级）」上屏（sourceKind host-settings）
 *   [4] 主证：「有 1 颗没认」＋「sandbox.gridSise」＋「当前版本没有这个设置项」（why=unknown 上屏）＋
 *       gridSize 行值 16（⛔ 8——拼错那颗⛔ 折进去）＋languagezh-CN（VV_WRITEABLE 免检、⛔ 进没认）
 *   [5] 净场收尾：面板截图存证人目录（PNG 魔数当场验）＋证人 .vscode/settings.json 逐字节未动＋
 *       杀树后盘上零 Verilog Visualizer 残留
 * 证人目录＝%TEMP%\deveco\r339-witness（仓外＝零仓污染）：ws（main.djs・top.v・.vscode/settings.json＝
 *   {"verilogViz":{"sandbox":{"gridSise":8}},"verilogViz.language":"zh-CN"}）・profile・r339-panel.png。
 * 不进 run-all GATES（跑批无真 VS Code 窗可连）・也⛔ 进 vitest——牙＝真 exe 本身，哪一步证不到就是真机真断了那根线。
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

const opt = {
  exe: 'D:/vv-studio/vscode/.build/electron/Verilog Visualizer.exe',
  timeoutMs: '300000',
};
for (const a of process.argv.slice(2)) {
  const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
  if (m && opt[m[1]] !== undefined) opt[m[1]] = m[2];
}

const REPO = path.resolve(__dirname, '..');
const EXE = opt.exe;
const EXE_CWD = path.dirname(path.dirname(path.dirname(EXE))); // D:\vv-studio\vscode（exe 在 .build/electron/ 里——三层 dirname 才到源码根；spawn 的 cwd・首位置参 '.' 都落在这）
const TMPBASE = path.join(os.tmpdir(), 'deveco');
const WITNESS = path.join(TMPBASE, 'r339-witness');
const WS = path.join(WITNESS, 'ws');
const PROFILE = path.join(WITNESS, 'profile');
const SETTINGS_JSON = '{"verilogViz":{"sandbox":{"gridSise":8}},"verilogViz.language":"zh-CN"}';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function step(n, ok, label, detail) {
  console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) { pass += 1; } else { fail += 1; }
}

/** CDP：连一张目标页，给 evalExpr／shot。 */
function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  return new Promise((resolve, reject) => {
    ws.onopen = () => {
      let seq = 0;
      const pending = new Map();
      const ctxs = [];
      ws.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
        if (m.method === 'Runtime.executionContextCreated') ctxs.push(m.params.context);
      };
      const send = (method, params) => new Promise((res) => {
        const id = ++seq;
        pending.set(id, res);
        ws.send(JSON.stringify({ id, method, params }));
      });
      const evalExpr = async (expression, contextId) => {
        const p = { expression, awaitPromise: true, returnByValue: true };
        if (contextId) p.contextId = contextId;
        const r = await send('Runtime.evaluate', p);
        if (r.result && r.result.exceptionDetails) {
          throw new Error('页内执行抛了：' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails));
        }
        return r.result && r.result.result && r.result.result.value;
      };
      resolve({ ws, send, evalExpr, ctxs });
    };
    ws.onerror = () => reject(new Error('CDP WebSocket 连不上（那颗 target 已死？）'));
  });
}

async function jsonList(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`);
    const list = await res.json();
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function vvRunning() {
  try {
    const o = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Verilog Visualizer.exe', '/FO', 'CSV'], { encoding: 'utf8' });
    return o.split(/\r?\n/).filter((l) => l.startsWith('"Verilog Visualizer.exe')).length;
  } catch { return 0; }
}

function killTree(pid) {
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* 已经走了就算 */ }
}

/** 外壳上下文探针：SPA 那颗脸的身份证（title＋#root＋⚙）。 */
const PROBE = 'JSON.stringify({title: document.title, root: !!document.getElementById(\'root\'),'
  + ' entry: !!document.querySelector(\'button[data-testid="settings-entry"]\'),'
  + ' testids: Array.from(document.querySelectorAll(\'[data-testid]\')).map(function(e){return e.getAttribute(\'data-testid\')}).slice(0,12)})';

async function main() {
  const deadline = Date.now() + Number(opt.timeoutMs);

  // ── 种子：证人目录每跑重建（仓外）
  fs.rmSync(WITNESS, { recursive: true, force: true });
  fs.mkdirSync(path.join(WS, '.vscode'), { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.writeFileSync(path.join(WS, 'main.djs'), '{"name":"r339","version":1,"cells":{},"wires":[]}\n', 'utf8');
  fs.writeFileSync(path.join(WS, 'top.v'), 'module top(input a, output y);\n  assign y = ~a;\nendmodule\n', 'utf8');
  fs.writeFileSync(path.join(WS, '.vscode', 'settings.json'), SETTINGS_JSON, 'utf8');

  let child = null;
  let out = '';
  let pageConn = null;      // workbench 主窗
  const shellConns = [];    // vscode-webview 外壳们
  try {
    // ── 起手（不计步）：真 exe・建好的扩展・同步过的 webview・盘上零同名进程
    if (!fs.existsSync(EXE)) {
      console.log(`[起手] FAIL 真机 exe 不在场：${EXE}——先建 vv-studio 那颗品牌 VS Code`);
      fail += 1; return;
    }
    if (!fs.existsSync(path.join(REPO, 'extension', 'dist', 'extension.cjs'))) {
      console.log('[起手] FAIL extension/dist/extension.cjs 不在场——先 pnpm -C extension build');
      fail += 1; return;
    }
    if (!fs.existsSync(path.join(REPO, 'extension', 'webview', 'index.html'))) {
      console.log('[起手] FAIL extension/webview/ 没同步——先 pnpm -C extension webview:sync（装载第一候选）');
      fail += 1; return;
    }
    const running0 = vvRunning();
    if (running0 !== 0) {
      console.log(`[起手] FAIL 盘上有 ${running0} 颗 Verilog Visualizer.exe 在跑——先收干净再跑`);
      fail += 1; return;
    }
    console.log(`[起手] 真 exe=${EXE} 在场・扩展已建・webview 已同步・盘上零同名进程`);

    // ── [1] 真窗＋装载线：起真机 → stderr 解析 DevTools 口 → /json 有「扩展开发宿主」窗・tabs 含 main.djs・外壳 iframe 出现
    const env = { ...process.env, NODE_ENV: 'development', VSCODE_DEV: '1', VSCODE_CLI: '1' };
    delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
    child = spawn(EXE, ['.', WS, path.join(WS, 'main.djs'),
      '--extensionDevelopmentPath', path.join(REPO, 'extension'),
      '--user-data-dir', PROFILE, '--disable-workspace-trust',
      '--disable-extension', 'local.verilog-visualizer-vscode',
      '--disable-gpu', '--no-sandbox',
      '--remote-debugging-port', '9334'], {
      cwd: EXE_CWD, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    });
    child.stdout.on('data', (d) => { out += String(d); });
    child.stderr.on('data', (d) => { out += String(d); });
    let exitCode = null;
    child.on('exit', (c) => { exitCode = c; });

    let port = 0;
    while (Date.now() < deadline && !port && exitCode === null) {
      const m = out.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) port = Number(m[1]);
      else await sleep(1000);
    }
    let page = null;
    while (Date.now() < deadline && !page) {
      page = (await jsonList(port)).find((t) => t.type === 'page' && String(t.url || '').includes('workbench')) || null;
      if (!page) await sleep(1500);
    }
    let tabsOk = false;
    let tabs = [];
    if (page) {
      pageConn = await connect(page);
      while (Date.now() < deadline && !tabsOk) {
        try {
          const v = await pageConn.evalExpr('JSON.stringify(Array.from(document.querySelectorAll(".tab")).map(function(e){return e.textContent.trim()}))');
          tabs = v ? JSON.parse(v) : [];
          tabsOk = tabs.some((t) => t.includes('main.djs'));
        } catch { /* workbench 还没起稳 */ }
        if (!tabsOk) await sleep(2000);
      }
    }
    let shells = [];
    while (Date.now() < deadline && shells.length === 0) {
      shells = (await jsonList(port)).filter((t) => t.type === 'iframe' && String(t.url || '').startsWith('vscode-webview://') && t.webSocketDebuggerUrl);
      if (shells.length === 0) await sleep(2000);
    }
    // 窗题要等 workbench 起稳才从 URL 落成「[扩展开发宿主] …」——tabs 都齐了再重读一次（CDP 起始把 URL 当 title）
    let pageTitle = '';
    if (page) {
      const fresh = (await jsonList(port)).find((t) => t.type === 'page' && String(t.url || '').includes('workbench')) || null;
      pageTitle = (fresh && fresh.title) || page.title || '';
    }
    const titleOk = pageTitle.includes('扩展开发宿主');
    const ok1 = !!(port && titleOk && tabsOk && shells.length > 0);
    step(1, ok1, '真窗＋装载线：stderr 解析出 DevTools 口・「扩展开发宿主」窗在场・tabs 含 main.djs・vscode-webview 外壳出现（面板 autoOpen＝扩展真激活）',
      ok1 ? `口=${port}・窗题=${JSON.stringify(pageTitle).slice(0, 60)}・tabs=${JSON.stringify(tabs)}・外壳=${shells.length} 张`
        : `port=${port}・exitCode=${exitCode === null ? '还在跑' : exitCode}・page=${!!page}・窗题=${JSON.stringify(pageTitle)}・tabsOk=${tabsOk}(${JSON.stringify(tabs)})・外壳=${shells.length}——out 尾：${JSON.stringify(out.slice(-260))}`);

    // ── [2] SPA 在场：外壳上下文里探到 ⚙（settings-entry）
    let hit = null;
    if (ok1) {
      await sleep(4000);   // 稳一拍再收全（面板之后可能有第二张脸挂上来）
      shells = (await jsonList(port)).filter((t) => t.type === 'iframe' && String(t.url || '').startsWith('vscode-webview://') && t.webSocketDebuggerUrl);
      for (const sh of shells) {
        try {
          const conn = await connect(sh);
          await conn.send('Runtime.enable', {});   // 上下文事件（executionContextCreated）只有 enable 后才报——真 SPA 在外壳的同源子帧里，就靠这颗枚举
          shellConns.push({ conn, url: sh.url });
        } catch { /* 死壳不揪 */ }
      }
      while (Date.now() < deadline && !hit) {
        for (const sc of shellConns) {
          for (const c of sc.conn.ctxs) {
            try {
              const v = await sc.conn.evalExpr(PROBE, c.id);
              if (!v) continue;
              const p = JSON.parse(v);
              if (p.entry) { hit = { sc, c, p }; break; }
            } catch { /* 上下文死了不揪 */ }
          }
          if (hit) break;
        }
        if (!hit) await sleep(2000);
      }
    }
    const ok2 = !!(hit && hit.p.root === true && hit.p.title === 'Verilog Visualizer');
    step(2, ok2, 'SPA 在场：外壳执行上下文探到 button[data-testid="settings-entry"]（#root 在・title「Verilog Visualizer」）',
      ok2 ? `ctx=${hit.c.id}・title=${hit.p.title}・testids=${JSON.stringify(hit.p.testids)}`
        : `hit=${!!hit}${hit ? '（title=' + hit.p.title + '・root=' + hit.p.root + '）' : '（' + shellConns.length + ' 张壳・上下文=' + shellConns.map((s) => s.conn.ctxs.length).join(',') + '）'}`);

    // ── [3] 点 ⚙ → 面板开 → 「出处：VS Code 设置（含用户级）」上屏（面板一开先是「在读…」占位，出处行落定才算读回来）
    let panelTxt = '';
    if (ok2) {
      await hit.sc.conn.evalExpr('document.querySelector(\'button[data-testid="settings-entry"]\').click()', hit.c.id);
      while (Date.now() < deadline && !(panelTxt && panelTxt.includes('出处：'))) {
        try {
          const v = await hit.sc.conn.evalExpr('(function(){var el=document.querySelector(\'[data-testid="settings-panel"]\');return el?el.textContent:null})()', hit.c.id);
          if (v) panelTxt = String(v);
        } catch { /* 面板还没挂上不揪 */ }
        if (!(panelTxt && panelTxt.includes('出处：'))) await sleep(1000);
      }
    }
    const ok3 = !!(panelTxt && panelTxt.includes('设置与姿态') && panelTxt.includes('出处：VS Code 设置（含用户级）'));
    step(3, ok3, '点 ⚙ → 「设置与姿态」面板开 → 「出处：VS Code 设置（含用户级）」上屏（sourceKind＝host-settings）',
      ok3 ? `面板 ${panelTxt.length} 字・出处行在场`
        : `panelTxt=${panelTxt ? panelTxt.length + ' 字但缺那两截' : '（没开）'}——${panelTxt ? JSON.stringify(panelTxt.slice(0, 160)) : ''}`);

    // ── [4] 主证：拼错的键带 unknown 上屏（有 1 颗没认・sandbox.gridSise・当前版本没有这个设置项・gridSize 行 16 ⛔8・language 免检）
    const ok4 = !!(ok3
      && panelTxt.includes('有 1 颗没认')
      && panelTxt.includes('sandbox.gridSise')
      && panelTxt.includes('当前版本没有这个设置项')
      && panelTxt.includes('sandbox.gridSize16')
      && panelTxt.includes('languagezh-CN'));
    step(4, ok4, '主证：「有 1 颗没认」＋「sandbox.gridSise」＋「当前版本没有这个设置项」上屏・gridSize 行值 16（⛔ 8）・language zh-CN（VV_WRITEABLE 免检、⛔ 进没认）',
      ok4 ? `拼错键带 why=unknown 上屏・折值行 sandbox.gridSize=16＝默认回落（证人档里那颗 8 ⛔ 折进去）`
        : `缺的截：有1颗=${panelTxt.includes('有 1 颗没认')}・gridSise=${panelTxt.includes('sandbox.gridSise')}・why=${panelTxt.includes('当前版本没有这个设置项')}・gridSize16=${panelTxt.includes('sandbox.gridSize16')}・lang=${panelTxt.includes('languagezh-CN')}——面板前 240 字：${JSON.stringify(panelTxt.slice(0, 240))}`);

    // ── [5] 净场收尾：切到面板页截图存证＋settings.json 逐字节未动＋杀树后零残留
    let shotBytes = 0;
    let settingsSame = false;
    let residue = -1;
    if (ok4) {
      // 切到「Verilog Visualizer」那页（面板 tab 此前被 main.djs 压着），截图才有内容
      try {
        await pageConn.evalExpr('(function(){var t=Array.from(document.querySelectorAll(".tab")).find(function(e){return e.textContent.includes("Verilog Visualizer")});if(t){t.click();return true}return false})()');
      } catch { /* 切页失败不拦——面板文本已在 [3][4] 钉死 */ }
      await sleep(1800);
      // 截图截 workbench 整窗（vscode-webview 外壳是 iframe 目标，Page 域在那颗目标上不认——R339 现跑钉的）
      try {
        const r = await pageConn.send('Page.captureScreenshot', { format: 'png' });
        if (r.result && r.result.data) {
          const buf = Buffer.from(r.result.data, 'base64');
          const pngMagic = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
          if (pngMagic) {
            fs.writeFileSync(path.join(WITNESS, 'r339-panel.png'), buf);
            shotBytes = buf.length;
          }
        }
      } catch { /* 截图失败由字节数揪 */ }
      settingsSame = fs.readFileSync(path.join(WS, '.vscode', 'settings.json'), 'utf8') === SETTINGS_JSON;
      killTree(child.pid);
      child = null;
      residue = vvRunning();
      for (let i = 0; i < 10 && residue !== 0; i++) { await sleep(1000); residue = vvRunning(); }
    }
    const ok5 = !!(shotBytes >= 4096 && settingsSame && residue === 0);
    step(5, ok5, '净场收尾：面板截图存证人目录（PNG 魔数当场验）＋证人 .vscode/settings.json 逐字节未动＋杀树后盘上零 Verilog Visualizer 残留',
      ok5 ? `截图 ${shotBytes} 字节（r339-panel.png）・settings.json 未动・零残留`
        : `shotBytes=${shotBytes}・settingsSame=${settingsSame}・residue=${residue}`);
  } finally {
    // ── 收尾：杀子树＋合 CDP
    if (child) killTree(child.pid);
    for (const sc of shellConns) { try { sc.conn.ws.close(); } catch { /* 收尾不揪 */ } }
    try { if (pageConn) pageConn.ws.close(); } catch { /* 收尾不揪 */ }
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
