// R420／MAP#10 尾巴：reveal 两扇 OS 窗的真机点验闸（⚠ 真机专跑——⛔ 不进 run-all 名册：
// 会在这台机器上真开 tauri 窗＋两扇 explorer 窗，headless/CI 形⛔ 跑）。
//
// 为什么这一格活闸证不了：r402 [9]/[10] 钉的是「那一发真发到宿主边界＋回包被吃」——
// _deskhost 是形状替身（revealed 只记账，⛔ 起 OS 窗）。屏幕上真开出那扇窗＝只有真机这一条路
// （MAP #10 尾句「真机点验那一格」）。
// 跑法：先 `cargo build`（debug exe 在 src-tauri/target/debug/），再
// `node tests/r420-reveal-real-machine-gate.cjs`。vite 1420 缺席时本闸自起、跑完收；
// 已在跑则复用（strictPort 被占＝那颗伺服在场）。
//
// 判据（四腿）：
//  [1] revealPath（树里那颗）：右键 demo.djs →「在文件管理器里显示」→ 真机 shell 窗口集里
//      长出一扇新窗（HWND 不在基线里）且 LocationURL＝工程目录。
//  [2] /select 正主：那扇窗的 SelectedItems 含 demo.djs——explorer_select_arg 的反斜杠
//      折法在真 explorer 身上真成（`/select,<path>` 吃反斜杠）。
//  [3] revealProjectDir（Home 那颗）：点「打开工程目录」→ 又一扇新窗落工程目录
//      （无实参＝root 归宿主——裸路径 spawn 的真机下落）。
//  [4] 零 pageerror（真 webview 全程）。
// 两扇窗验完当场 Quit（⛔ 留给用户收拾）；app 进程与（本闸起的）vite 收尾杀；
// 用户自己的 explorer 窗（基线里那些 HWND）⛔ 碰。
const path = require('path');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const EXE = path.join(ROOT, 'src-tauri/target/debug/verilog-visualizer.exe');
const PROJ = path.join(ROOT, '.tmpbuild/reveal-proj');
const CDP_PORT = 9223;
const VITE_PORT = 1420;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// shell 窗口枚举/收窗/读选中——PowerShell COM（HWND＋LocationURL；/select 窗再读 SelectedItems）。
const ps = (script) => new Promise((resolve) => {
  execFile('powershell', ['-NoProfile', '-Command', `$ErrorActionPreference='SilentlyContinue';\n${script}`],
    { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (e, stdout) => resolve(String(stdout || '')));
});
const listShellWindows = async () => {
  const out = await ps(`$shell = New-Object -ComObject Shell.Application; $shell.Windows() | ForEach-Object { $h=0; $u=''; try { $h=$_.HWND; $u=$_.LocationURL } catch {}; if ($h) { "$h\`t$u" } }`);
  return out.split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    const i = l.indexOf('\t');
    return { hwnd: Number(l.slice(0, i)), url: l.slice(i + 1) };
  });
};
const quitWindow = (hwnd) => ps(`$shell = New-Object -ComObject Shell.Application; $shell.Windows() | ForEach-Object { if ($_.HWND -eq ${hwnd}) { $_.Quit() } }`);
const selectedNames = async (hwnd) => (await ps(`$shell = New-Object -ComObject Shell.Application; $shell.Windows() | ForEach-Object { if ($_.HWND -eq ${hwnd}) { $_.Document.SelectedItems() | ForEach-Object { $_.Name } } }`))
  .split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

const urlToFsPath = (url) => {
  let u = String(url || '');
  if (!u.startsWith('file:///')) return '';
  try { u = decodeURIComponent(u); } catch { }
  return u.slice(8).replace(/\//g, '\\');
};
const sameDir = (a, b) => !!a && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

(async () => {
  let pass = 0, fail = 0;
  const hard = (name, cond, why) => {
    if (cond) { pass++; console.log('  PASS ' + name); }
    else { fail++; console.log('  FAIL ' + name + (why ? ' :: ' + why : '')); }
  };
  if (!fs.existsSync(EXE)) { console.log('  FAIL 闸炸 :: debug exe 不在（先 cargo build）: ' + EXE); process.exit(1); }

  // 测试工程：三档一夹（demo.djs 真画布/top.v 源码/examples 夹一颗）——幂等清建。
  fs.rmSync(PROJ, { recursive: true, force: true });
  fs.mkdirSync(path.join(PROJ, 'examples'), { recursive: true });
  fs.writeFileSync(path.join(PROJ, 'demo.djs'), '{"cells":[]}');
  fs.writeFileSync(path.join(PROJ, 'top.v'), 'module top; endmodule\n');
  fs.writeFileSync(path.join(PROJ, 'examples/example_and.v'), 'module example_and; endmodule\n');

  // vite 1420：缺席才起（strictPort——被占＝已经在跑的那颗伺服，复用）。
  const viteUrl = `http://127.0.0.1:${VITE_PORT}/`;
  let viteUp = false;
  try { viteUp = (await fetch(viteUrl)).ok; } catch { }
  let viteChild = null;
  if (!viteUp) {
    viteChild = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(VITE_PORT), '--strictPort'],
      { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dlV = Date.now() + 40000;
    while (Date.now() < dlV) { try { if ((await fetch(viteUrl)).ok) break; } catch { } await sleep(500); }
  }

  // 真机窗口基线（用户自己的 explorer 窗——⛔ 动）。
  const baseline = await listShellWindows();
  const baseHwnds = new Set(baseline.map((w) => w.hwnd));

  // 真机起 app：cwd＝测试工程（LaunchedWith——⛔ 弹选目录框）＋WebView2 CDP 口。
  // ⚠ ⛔ windowsHide——GUI 进程吃 STARTF 的 SW_HIDE 会连 tauri 主窗一起藏掉（真机点验要它真亮）。
  const app = spawn(EXE, [], {
    cwd: PROJ, stdio: 'ignore',
    env: Object.assign({}, process.env, { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}` }),
  });
  const cleanup = async () => {
    try { app.kill(); } catch { }
    try {
      const wins = await listShellWindows();
      for (const w of wins) if (!baseHwnds.has(w.hwnd)) await quitWindow(w.hwnd);
    } catch { }
    if (viteChild) { try { viteChild.kill(); } catch { } }
  };
  process.on('exit', () => { try { app.kill(); } catch { } if (viteChild) { try { viteChild.kill(); } catch { } } });

  try {
    // CDP：等 webview 调试口长出 app.html 那页（首次 vite 编译可能十几秒）。
    let hasApp = false;
    const dlC = Date.now() + 60000;
    while (Date.now() < dlC && !hasApp) {
      try {
        const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
        const targets = await r.json();
        hasApp = targets.some((t) => String(t.url).includes('app.html'));
      } catch { }
      if (!hasApp) await sleep(500);
    }
    if (!hasApp) throw new Error('60s 没等到 webview 的 app.html（CDP ' + CDP_PORT + '）');
    const browser = await PW.chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    const context = browser.contexts()[0];
    let page = null;
    const dlP = Date.now() + 30000;
    while (Date.now() < dlP && !page) {
      page = context.pages().find((p) => p.url().includes('app.html')) || null;
      if (!page) await sleep(500);
    }
    if (!page) throw new Error('CDP 页里没有 app.html');
    const perr = [];
    page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 140)));

    // 统一树长出来（真宿主 childrenOf 真读盘——cwd 工程里那三档一夹）。
    const row = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
    await row.waitFor({ timeout: 30000 });
    // bbox 有界重试：树刷新重渲染的一瞬可能换节点——null 只是赛跑的影子（r402 [6] 教训）。
    let bb = await row.boundingBox();
    for (let r0 = 0; r0 < 6 && !bb; r0++) { await sleep(300); bb = await row.boundingBox(); }
    if (!bb) throw new Error('demo.djs 行拿不到 bbox');

    // [1] revealPath：右键 → 在文件管理器里显示 → 新 explorer 窗落工程目录。
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-reveal"]', { timeout: 8000 });
    const revealDisabled = await page.evaluate(() => { const el = document.querySelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-reveal"]'); return el ? el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' : null; });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-reveal"]');
    // ⚠ 错误脸 6s 自退（flash 同款）——⛔ 等窗超时后才读（那时早消隐了）；轮询窗的同时随手捕脸/注行。
    let winA = null, face1 = '', note1 = '';
    for (let i1 = 0; i1 < 25 && !winA; i1++) {
      const wins = await listShellWindows();
      winA = wins.find((w) => !baseHwnds.has(w.hwnd) && sameDir(urlToFsPath(w.url), PROJ)) || null;
      if (!winA) {
        if (!face1 || !note1) {
          const faces = await page.evaluate(() => ({
            err: (() => { const el = document.querySelector('[data-workbench-op-error]'); return el ? (el.textContent || '').trim() : ''; })(),
            note: (() => { const el = document.querySelector('[data-workbench-op-note]'); return el ? (el.textContent || '').trim() : ''; })(),
          }));
          if (!face1) face1 = faces.err;
          if (!note1) note1 = faces.note;
        }
        await sleep(300);
      }
    }
    hard('[1] revealPath 真机：右键「在文件管理器里显示」→ 真长出一扇 explorer 窗落在工程目录',
      !!winA,
      (revealDisabled ? '菜单项禁用；' : '') + (face1 ? '错误脸[' + face1 + ']；' : '') + (note1 ? '注行[' + note1 + ']；' : '') + '30s 没等到新窗（基线 ' + baseHwnds.size + ' 扇之外、LocationURL＝' + PROJ + '）');

    // [2] /select 正主：那扇窗里选中的恰是 demo.djs。
    if (winA) {
      let sel = [];
      for (let i2 = 0; i2 < 10 && !sel.length; i2++) { sel = await selectedNames(winA.hwnd); if (!sel.length) await sleep(500); }
      hard('[2] /select 正主：那扇窗里选中的恰是 demo.djs（explorer_select_arg 反斜杠折法真机真成）',
        sel.includes('demo.djs'), 'selected=' + JSON.stringify(sel));
      await quitWindow(winA.hwnd);
      await sleep(500);
    } else {
      hard('[2] /select 正主：那扇窗里选中的恰是 demo.djs', false, '窗没开成，无从验选中');
    }

    // [3] revealProjectDir：Home「打开工程目录」（boot 即欢迎页——两腿之间没动过 tab）。
    const dirBtn = page.locator('[data-home-reveal-dir]').first();
    await dirBtn.waitFor({ timeout: 10000 });
    await dirBtn.click();
    const afterA = new Set([...baseHwnds, ...(winA ? [winA.hwnd] : [])]);
    let winB = null;
    for (let i3 = 0; i3 < 25 && !winB; i3++) {
      const wins = await listShellWindows();
      winB = wins.find((w) => !afterA.has(w.hwnd) && sameDir(urlToFsPath(w.url), PROJ)) || null;
      if (!winB) await sleep(300);
    }
    hard('[3] revealProjectDir 真机：Home「打开工程目录」→ 又一扇新窗落工程目录（裸路径 spawn）',
      !!winB, '30s 没等到第二扇新窗');

    hard('[4] 零 pageerror（真 webview 全程）', perr.length === 0, perr.slice(0, 2).join(' ;; '));
    console.log(`\n== r420-reveal-real-machine: PASS ${pass} / FAIL ${fail} ==`);
    await cleanup();
    process.exit(fail === 0 ? 0 : 1);
  } catch (e) {
    console.log('  FAIL 闸炸 ::', String(e).slice(0, 200));
    await cleanup();
    process.exit(1);
  }
})();
