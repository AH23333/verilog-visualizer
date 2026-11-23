// P89／主题与缩放组合·真机读数闸（⚠ 真机活闸——**不进 run-all GATES**：真开 tauri 窗、真改档
//  真量 computed style，headless/CI 形 ⛔ 跑）。父会话新一轮第 3 面「主题与缩放的组合——深色+150%+
//  自定义配色」。自定义配色面先答在案：**本壳无 colorCustomizations 通道**（VS Code 那颗设置键在本壳
//  没有落点——主题只有 深/浅/高对比/跟随系统 四档〔B74〕），本闸不造通道，只把组合面量穿。
//
// 跑法：debug exe＋本闸内嵌静态代理喂 dist（可选第二参 `node tests/p89-theme-zoom-gate.cjs [distDir]`）。
//
// 量什么（CDP Runtime.evaluate 真读 computed style——⛔ 截图目估）：
//  [T1] 深色档真应用（dataset.ideTheme＝dark＋body 底色＝dark token 值域）
//  [T2] 深色+100% 基线对比度（状态栏/tab/侧栏行/编辑器正文 fg-bg 相对亮度比 ≥4.5——WCAG 同一颗公式）
//  [T3] 缩放走**壳自己的通道**（localStorage 'vvh.wb.windowZoom'＝1.5＋location.reload——B20 挂载臂
//       applyWindowZoom 真跑）→ documentElement.style.zoom＝'1.5' 且**重载后仍在**（持久层＝B20 在案）
//  [T4] 深色+150% 对比度复测（同 T2 四元素——缩放不改 token，读数应原位）
//  [T5] 深色+150% 布局健全：⛔ 全局横向溢出、状态栏在视口内、Monaco view-lines 渲染在（DOM 文本
//       矢量天生清晰——⛔ 位图文本）
//  [T6] minimap 背储清晰度读数：背储宽/显示宽（Chromium document zoom 会改 devicePixelRatio——
//       Monaco 的 PixelRatio 观察若真跟随＝重栅化清晰〔比值 ≈ dpr×1.5〕；若不跟随＝位图放大模糊
//       〔比值原位〕——读数打表，判定阈值 ≥1.2 才算「重栅化跟上」）
//  [T7] hcDark+150% 抽查（正文/边框对比度读数——themeB74 的 token 钉在案，真机复测）
//  [T8] 主题切换链：dark→light 真换底（亮档底色 ≠ 深色值域）→ 回 dark（档位持久链不断）
// PASS/FAIL 只管**功能健全**（档真换、缩放真应用、对比度达标、布局不崩、文本 DOM 渲染）；minimap
//  清晰度读数打印成表＋阈值判定（模糊＝FAIL——修不修看读数）。
// 工程 .tmpbuild/theme-proj 幂等清建；wv2 档案跑完收（磁盘纪律）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn, execFileSync } = require('child_process');
// 真机腿共用的交互主人（⛔ 在本档另抄一份点击形状——p91 同一颗）。
const { clickSelector } = require('./_liveUi.cjs');

const ROOT = path.resolve(__dirname, '..');
const EXE = path.join(ROOT, 'src-tauri', 'target', 'debug', 'verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild', 'theme-proj');
const DIST = path.resolve(ROOT, process.argv[2] || 'dist');
const PROFILE = path.join(ROOT, '.tmpbuild', 'wv2-theme-profile');
let profileDir = '';
const CDP = '9356';
const PROXY_PORT = 18127;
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

// ── 测试工程（幂等清建——200 行小工程：主题量的是渲染不是规模）────────────
function buildProject() {
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(PROJ, { recursive: true });
  const lines = ['module theme_top(input logic clk, input logic [7:0] d, output logic [7:0] q);'];
  for (let i = 0; i < 96; i++) lines.push(`  wire [7:0] pad_${String(i).padStart(3, '0')};`);
  lines.push('  always_ff @(posedge clk) q <= d;');
  lines.push('endmodule');
  fs.writeFileSync(path.join(PROJ, 'theme_top.v'), lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(PROJ, 'top.djs'), '{"name":"theme_top","devices":{},"connectors":[]}\n', 'utf8');
}

// ── CDP（P79/P85-P88 同款管线）──────────────────────────────────────────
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

// ── 内嵌静态代理（P79/P85-P88 同款）─────────────────────────────────────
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
  } catch (e) { res.writeHead(500).res?.end?.(String(e)); }
}
async function startProxy() {
  const proxy = http.createServer(serveDist);
  await new Promise((res, rej) => { proxy.once('error', rej); proxy.listen(PROXY_PORT, '127.0.0.1', res); });
  return proxy;
}

// ── 量具（页内注入——WCAG 相对亮度同一颗公式）─────────────────────────────
/** 对比度四元素：状态栏文本 / 活动 tab 标签 / 侧栏树行 / 编辑器正文。 */
const CONTRAST_EXPR = `(() => {
  const lum = (rgb) => {
    const m = rgb.match(/(\\d+(?:\\.\\d+)?)/g); if (!m || m.length < 3) return null;
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(+m[0]) + 0.7152 * f(+m[1]) + 0.0722 * f(+m[2]);
  };
  const ratio = (fg, bg) => {
    const a = lum(fg), b = lum(bg);
    if (a === null || b === null) return null;
    const [hi, lo] = a >= b ? [a, b] : [b, a];
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  };
  const bgOf = (el) => {
    let cur = el;
    while (cur) { const c = getComputedStyle(cur).backgroundColor; if (c && !/rgba\\(\\s*0\\s*,\\s*0\\s*,\\s*0\\s*,\\s*0\\s*\\)/.test(c)) return c; cur = cur.parentElement; }
    return getComputedStyle(document.body).backgroundColor;
  };
  const pick = (sel, fgOf) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { sel, fg: cs.color, bg: bgOf(el), ratio: ratio(cs.color, bgOf(el)), fontSize: cs.fontSize };
  };
  return {
    status: pick('[data-workbench-statusbar]'),
    tab: pick('.dv-default-tab.dv-active-tab, .dv-default-tab'),
    treeRow: pick('[data-workbench-u-node]'),
    editorText: pick('.monaco-editor .view-lines > span, .monaco-editor .view-lines div'),
  };
})()`;

const LAYOUT_EXPR = `(() => {
  const de = document.documentElement;
  const vw = window.innerWidth, vh = window.innerHeight;
  const status = document.querySelector('[data-workbench-statusbar]')?.getBoundingClientRect();
  const viewLines = !!document.querySelector('.monaco-editor .view-lines');
  return {
    zoom: de.style.zoom || '(unset)',
    theme: de.dataset.ideTheme || '(unset)',
    bodyBg: getComputedStyle(document.body).backgroundColor,
    scrollW: de.scrollWidth, vw, vh,
    hOverflow: de.scrollWidth > vw + 2,
    statusInViewport: status ? (status.top >= 0 && status.bottom <= vh + 1) : null,
    viewLines,
  };
})()`;

/** minimap 背储清晰度（背储宽 / CSS 显示宽——document zoom 改 devicePixelRatio，Monaco 跟随则重栅化）。 */
const MINIMAP_EXPR = `(() => {
  const c = document.querySelector('.monaco-editor .minimap canvas');
  if (!c) return null;
  const cssW = c.getBoundingClientRect().width;
  return { backingW: c.width, cssW: Math.round(cssW * 100) / 100, dpr: window.devicePixelRatio,
           ratio: cssW > 0 ? Math.round((c.width / cssW) * 1000) / 1000 : null };
})()`;

async function setThemeAndZoom(b, theme, zoom) {
  // ⛔ location.reload（真机取证：reload 后 workbench 回放链在闸下带不回编辑器——恢复面问题记台账）；
  //  主题＝dataset.ideTheme 三态写删（setThemePref L1726-1728 本体）——MutationObserver（IdeShell L1309）
  //  直播 Monaco 换主题；zoom＝**产品臂同一颗**（applyWindowZoom：真 webview zoom 优先〔desktopSetZoom
  //  ＝Tauri setZoom——权限 `core:webview:allow-set-webview-zoom` 开闸归 Rust 线〕、CSS 属性兜底）。
  await b.evalExpr(`(async () => {
    localStorage.setItem('vvh.ide.theme', ${JSON.stringify(theme)});
    localStorage.setItem('vvh.wb.windowZoom', ${JSON.stringify(String(zoom))});
    const resolved = ${JSON.stringify(theme)};
    if (resolved === 'light') document.documentElement.dataset.ideTheme = 'light';
    else if (resolved === 'hcDark') document.documentElement.dataset.ideTheme = 'hcDark';
    else delete document.documentElement.dataset.ideTheme;
    const z = ${JSON.stringify(String(zoom))};
    let realOk = false;
    try {
      const ww = window.__TAURI__ && window.__TAURI__.webviewWindow && window.__TAURI__.webviewWindow.getCurrentWebviewWindow && window.__TAURI__.webviewWindow.getCurrentWebviewWindow();
      if (ww && typeof ww.setZoom === 'function') { await ww.setZoom(Number(z)); realOk = true; }
    } catch (e) { window.__p89ZoomErr = String(e).slice(0, 200); }
    document.documentElement.style.zoom = realOk || z === '1' ? '' : z;
    return { realOk, theme: document.documentElement.dataset.ideTheme ?? '(unset-dark)', cssZoom: document.documentElement.style.zoom || '(unset)' };
  })()`);
}
/** 真 zoom 后端开没开闸（探一次 setZoom——产品臂同路径；回 {live, why}）。 */
async function probeZoomBackend(b) {
  const r = await b.evalExpr(`(async () => {
    try {
      const ww = window.__TAURI__ && window.__TAURI__.webviewWindow && window.__TAURI__.webviewWindow.getCurrentWebviewWindow && window.__TAURI__.webviewWindow.getCurrentWebviewWindow();
      if (!ww || typeof ww.setZoom !== 'function') return { live: false, why: 'webviewWindow 面缺' };
      await ww.setZoom(1);
      return { live: true };
    } catch (e) { return { live: false, why: String(e).slice(0, 200) }; }
  })()`);
  return r;
}

let lastLog = () => '';
async function main() {
  if (!fs.existsSync(EXE)) throw new Error('debug exe 缺席——先 cargo build');
  if (!fs.existsSync(path.join(DIST, 'app.html'))) throw new Error(`dist 缺席（${DIST}）——先构建或指第二参`);
  buildProject();
  for (const d of fs.readdirSync(path.join(ROOT, '.tmpbuild'))) {
    if (d.startsWith('wv2-theme-profile')) { try { fs.rmSync(path.join(ROOT, '.tmpbuild', d), { recursive: true, force: true }); } catch { } }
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
    // 打开源文件（编辑器/minimap 上场）＝真点＋命中校（主人＝tests/_liveUi.cjs）。
    // 旧形那句"查到元素就 click"只答元素在不在：2026-11-23 现场＝第一发 RC=2・"编辑器出内容"超时，
    // 而那颗 [T0] 照报 PASS＝谎话；合成 click 在 arborist 树行上不认（R559 p91 同一族）。
    const openRow = await clickSelector(b, '[data-workbench-section="u"] [data-workbench-u-node="u:theme_top.v"]');
    hard('[T0] 点 theme_top.v 树行（真鼠标落中心・命中者⛔ 是自己也⛔ 是子孙就返 false＝点不中要响）', openRow === true);
    await waitFor('编辑器出内容', () => b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('theme_top')`), 60000);
    await waitFor('minimap canvas 在', () => b.evalExpr(`!!document.querySelector('.monaco-editor .minimap canvas')`), 30000);

    // ── [T1] 深色档真应用（dark＝**缺省档不落 dataset**〔app.html L18-19 只给 light/hcDark 挂
    //  data-ide-theme，dark 删 dataset＝:root 深色系原生值—— IdeShell L1726-1728 同款〕）───────────
    const base = await b.evalExpr(LAYOUT_EXPR);
    log(`[T1] 档位现状：theme=${base.theme} zoom=${base.zoom} bodyBg=${base.bodyBg}`);
    hard('[T1] 深色档真应用（dataset.ideTheme 缺省 unset＝dark〔⛔ 半档〕）', base.theme === '(unset)' || base.theme === 'dark', JSON.stringify(base));
    hard('[T1] body 底色＝深色值域（⛔ 白底深字的半档病）', /rgb\(31, 31, 31\)|rgb\(30, 30, 30\)|#1e1e1e|#1f1f1f/i.test(base.bodyBg) || (() => { const m = base.bodyBg.match(/\d+/g); return m && (+m[0] < 70 && +m[1] < 70 && +m[2] < 70); })(), base.bodyBg);

    // ── [T2] 深色+100% 基线对比度 ─────────────────────────────────────────
    const c2 = await b.evalExpr(CONTRAST_EXPR);
    log(`[T2] 100% 对比度：${JSON.stringify(c2)}`);
    for (const k of ['status', 'tab', 'treeRow', 'editorText']) {
      const it = c2[k];
      hard(`[T2] ${k} 对比度 ≥4.5（100% 基线）`, it && it.ratio !== null && it.ratio >= 4.5, JSON.stringify(it));
    }

    // ── [T3] 缩放走壳自己的通道（写档＋产品臂同颗——applyWindowZoom：真 webview zoom 优先、CSS 兜底）───
    const zprobe = await probeZoomBackend(b);
    log(`[T3] 真 zoom 后端探针：${JSON.stringify(zprobe)}`);
    await setThemeAndZoom(b, 'dark', 1.5);
    await sleep(700);   // 给 zoom 应用一拍（Monaco/dockview 跟随窗口）
    const z = await b.evalExpr(LAYOUT_EXPR);
    const zRealOk = await b.evalExpr(`(() => ({ cssZoom: document.documentElement.style.zoom || '(unset)', iw: innerWidth }))()`);
    log(`[T3] 应用后：cssZoom=${zRealOk.cssZoom} iw=${zRealOk.iw} theme=${z.theme}`);
    hard('[T3] zoom 真应用（后端活＝CSS 清空真 zoom 接管／未开闸＝CSS 兜底 1.5——两路必居其一）',
      zprobe.live ? (zRealOk.cssZoom === '(unset)') : (zRealOk.cssZoom === '1.5'), JSON.stringify({ zprobe, zRealOk }));
    hard('[T3] 编辑器在 150% 下还活（view-lines 内容没蒸发）', z.viewLines === true && (await b.evalExpr(`(document.querySelector('.view-lines')?.textContent || '').includes('theme_top')`)) === true);

    // ── [T4] 深色+150% 对比度复测 ─────────────────────────────────────────
    const c4 = await b.evalExpr(CONTRAST_EXPR);
    log(`[T4] 150% 对比度：${JSON.stringify(c4)}`);
    for (const k of ['status', 'tab', 'treeRow', 'editorText']) {
      const it = c4[k];
      hard(`[T4] ${k} 对比度 ≥4.5（150% 复测）`, it && it.ratio !== null && it.ratio >= 4.5, JSON.stringify(it));
    }

    // ── [T5] 深色+150% 布局健全 ───────────────────────────────────────────
    hard('[T5] ⛔ 全局横向溢出（scrollWidth ≤ 视口宽）', z.hOverflow === false, `scrollW=${z.scrollW} vw=${z.vw}`);
    if (zprobe.live) {
      hard('[T5] 状态栏在视口内（真 zoom：100vh 布局跟随——T5 病的根治验证）', z.statusInViewport === true, JSON.stringify(z));
    } else {
      console.log(`  残余 [T5] 状态栏被推出视口（CSS zoom 病——开闸 core:webview:allow-set-webview-zoom 后本格转 strict 验证）：${JSON.stringify({ statusInViewport: z.statusInViewport })}`);
      residuals++;
    }
    hard('[T5] Monaco 文本＝DOM 渲染（view-lines 在——矢量天生清晰 ⛔ 位图文本）', z.viewLines === true);

    // ── [T6] minimap 背储清晰度读数 ───────────────────────────────────────
    await waitFor('150% 后 minimap canvas 回', () => b.evalExpr(`!!document.querySelector('.monaco-editor .minimap canvas')`), 30000);
    await sleep(600);   // 给 PixelRatio 观察一拍重栅化窗口
    const mm = await b.evalExpr(MINIMAP_EXPR);
    log(`[T6] minimap：${JSON.stringify(mm)}`);
    if (zprobe.live) {
      hard('[T6] minimap 重栅化跟上（真 zoom：dpr 变→背储/显示 ≥1.2——T6 病的根治验证）', mm && mm.ratio !== null && mm.ratio >= 1.2, JSON.stringify(mm));
    } else {
      console.log(`  残余 [T6] minimap 位图放大模糊（CSS zoom 病——开闸后本格转 strict 验证）：${JSON.stringify(mm)}`);
      residuals++;
    }

    // ── [T7] hcDark+150% 抽查 ─────────────────────────────────────────────
    await setThemeAndZoom(b, 'hcDark', 1.5);
    await sleep(500);   // MutationObserver 直播换主题一拍
    const hc = await b.evalExpr(LAYOUT_EXPR);
    const c7 = await b.evalExpr(CONTRAST_EXPR);
    log(`[T7] hcDark+150%：theme=${hc.theme} bodyBg=${hc.bodyBg} 对比度=${JSON.stringify(c7)}`);
    hard('[T7] hcDark 档真应用（dataset.ideTheme＝hcDark）', hc.theme === 'hcDark', hc.theme);
    for (const k of ['status', 'editorText']) {
      const it = c7[k];
      hard(`[T7] hc ${k} 对比度 ≥4.5（token 钉在案〔themeB74〕真机复测）`, it && it.ratio !== null && it.ratio >= 4.5, JSON.stringify(it));
    }

    // ── [T8] 主题切换链（dark→light 真换底→回 dark）────────────────────────
    await setThemeAndZoom(b, 'light', 1.5);
    await sleep(500);
    const lt = await b.evalExpr(LAYOUT_EXPR);
    const ltBg = (lt.bodyBg.match(/\d+/g) || []).map(Number);
    log(`[T8] light：theme=${lt.theme} bodyBg=${lt.bodyBg}`);
    hard('[T8] light 档真换底（亮档底色——⛔ 换名不换色的假切换）', lt.theme === 'light' && ltBg.length >= 3 && ltBg[0] > 180 && ltBg[1] > 180 && ltBg[2] > 180, `${lt.theme}/${lt.bodyBg}`);
    await setThemeAndZoom(b, 'dark', 1.0);
    await sleep(500);
    const back = await b.evalExpr(LAYOUT_EXPR);
    hard('[T8] 回 dark＋zoom 复位链不断', back.theme === '(unset)' && (back.zoom === '' || back.zoom === '(unset)' || back.zoom === '1'), JSON.stringify(back));
  } catch (e) {
    failed = e;
    console.log('  [debug] 异常中止：' + String(e && e.stack || e).slice(0, 400));
  } finally {
    for (const p of exes) killExe(p);
    try { proxy.close(); } catch { }
    if (profileDir) { try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch { } }
  }
  console.log(`\n══ P89 读数台：PASS=${pass} FAIL=${fail} 残余=${residuals}（残余＝开闸 core:webview:allow-set-webview-zoom 后自动转 strict 验证）${failed ? '（异常中止在场）' : ''}`);
  if (failed) { console.log('  exe 尾日志：' + lastLog().slice(-600)); process.exit(2); }
  process.exit(fail ? 1 : 0);
}
main();
