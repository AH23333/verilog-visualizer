// r-f13-palette-enter-gate：U16「命令面板敲完名字按 Enter 没反应」活闸（真页面・假宿主・headless）
// 缺陷形状（loomy 卷八 §三）：CommandPalette 是 shouldFilter={false}＋自家过滤——cmdk 因此不再管
//   「把首行置为选中」，清单一换、选中值就没人接。屏幕上＝敲完命令名按回车什么都没发生（面板还开着、
//   格没开、零报错），只有按 ↓ 再回车才成。命令模与文件模同一颗 Dialog ⇒ 首次使用招牌手势全家中招。
// 判据读 DOM 选中信号（cmdk 1.1.1 发的是 data-selected/aria-selected——⛔ 认 data-active，那颗名字
//   是旧版形状，量到恒缺＝假红）。
// 跑法：node tests/r-f13-palette-enter-gate.cjs
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const UI = require('./_ui.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1671;
const APP_URL = `http://localhost:${PORT}/app.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' :: ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

// 屏幕上那几行的真读数：挂载颗数＋选中颗数＋选中的那颗是谁（id＝data-workbench-palette-item）。
// ⚠ [cmdk-empty] 那颗恒挂载（cmdk 靠 display 收放）＝在场⛔ 等于"屏幕上说了空"，要现读它画没画。
const palRead = (page) => page.evaluate(() => {
  const root = document.querySelector('[data-workbench-palette]');
  const items = [...document.querySelectorAll('[data-workbench-palette-item]')];
  const sel = items.filter((el) => el.getAttribute('data-selected') === 'true');
  const em = document.querySelector('[cmdk-empty]');
  return {
    open: !!root,
    mode: root ? root.getAttribute('data-workbench-palette') : null,
    rows: items.length,
    selected: sel.length,
    first: items.length ? items[0].getAttribute('data-workbench-palette-item') : null,
    selectedId: sel.length === 1 ? sel[0].getAttribute('data-workbench-palette-item') : null,
    firstText: items.length ? (items[0].textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40) : null,
    emptyShown: !!em && getComputedStyle(em).display !== 'none',
  };
});
const tabs = (page) => page.evaluate(() => [...document.querySelectorAll('.dv-tab')].map((t) => (t.textContent || '').trim()));

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 60000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 160)));
  const openCmdPalette = async () => {
    await page.keyboard.press('Control+Shift+P');
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) { if (await page.$('[data-workbench-palette="commands"]')) return true; await sleep(150); }
    return false;
  };
  const openFilePalette = async () => {
    await page.keyboard.press('Control+p');
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) { if (await page.$('[data-workbench-palette="files"]')) return true; await sleep(150); }
    return false;
  };
  const typeQuery = async (q) => { await page.fill('[data-workbench-palette] input', q); await sleep(1000); };
  const closeShell = async () => { await page.keyboard.press('Escape'); await sleep(600); };
  try {
    await DH.installFakeHost(page, {
      seedId: 'f13' + Date.now(), tauri: true, status: { projectRoot: 'D:\\f13' },
      config: { sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null, ignored: [], languageRaw: null },
      files: { 'top.v': 'module top(input w);\nendmodule\n', 'uart_tx.v': 'module uart_tx(input tx);\nendmodule\n' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2200);

    console.log('[1] 命令模敲完名字＝有且只有一行选中（选中是 Enter 的主人・⛔ 让键盘手势没人接）');
    ok('[1a] Mod+Shift+P 真开命令面板', await openCmdPalette());
    const r0 = await palRead(page);
    ok('[1a2] 空查询那档本来就有选中（旧脸对照・⛔ 修新脸弄坏它）', r0.rows >= 1 && r0.selected === 1 && r0.selectedId === r0.first, JSON.stringify(r0));
    await typeQuery('键盘快捷键');
    const r1 = await palRead(page);
    ok('[1b] 过滤真缩到那颗（rows≥1・首行名带「键盘快捷键」）', r1.rows >= 1 && /键盘快捷键/.test(r1.firstText || ''), JSON.stringify(r1));
    ok('[1c] 恰有一行选中（rows>0 时⛔ 零选中＝招牌手势没人接）', r1.selected === 1, 'selected=' + r1.selected + ' rows=' + r1.rows);
    ok('[1d] 选中的就是首行那颗（⛔ 选中值漂在已消失的旧行上）', r1.selectedId === r1.first, JSON.stringify({ sel: r1.selectedId, first: r1.first }));

    console.log('[2] 按 Enter＝真开得出那一格（命令面走开格形＝R549 定的双入口同件・⛔ 认设置壳那颗锚）');
    await page.keyboard.press('Enter');
    await sleep(1600);
    const r2 = await palRead(page);
    const t2 = await tabs(page);
    ok('[2a] 命令真落锤＝快捷键格上屏（主人组件锚＋tab 名册）', !!(await page.$('[data-workbench-keybindings]')) && t2.some((x) => /键盘快捷键/.test(x)), 'tabs=' + JSON.stringify(t2));
    ok('[2b] 面板收掉（⛔ 只关面板演「有反应」＝假动作）', r2.open === false);
    await closeShell();

    console.log('[3] 无匹配＝诚实空脸・⛔ 选中值抓假项');
    await openCmdPalette();
    await typeQuery('zzzz不可能存在的命令名');
    const r3 = await palRead(page);
    ok('[3a] 零行时真报空（空脸上屏・rows=0）', r3.rows === 0 && r3.emptyShown === true, JSON.stringify(r3));
    ok('[3b] 零行＝零选中（⛔ 选中挂在不存在的那颗）', r3.selected === 0, 'selected=' + r3.selected);
    await page.keyboard.press('Enter');
    await sleep(900);
    ok('[3c] 空脸上按 Enter⛔ 开出错的东西（面板还开着）', !!(await page.$('[data-workbench-palette="commands"]')) && !(await page.$('[data-workbench-settings-keybindings]')));
    await closeShell();

    console.log('[4] 手动导航⛔ 被"修首行选中"弄坏（↓ 换人・仍恰一颗）');
    await openCmdPalette();
    await typeQuery('主题');
    const r4a = await palRead(page);
    ok('[4a] 多行场景恰有一行选中', r4a.rows >= 2 && r4a.selected === 1, JSON.stringify({ rows: r4a.rows, selected: r4a.selected }));
    await page.keyboard.press('ArrowDown');
    await sleep(600);
    const r4b = await palRead(page);
    ok('[4b] ↓ 真把选中从那颗挪到另一颗（⛔ 从"没人选中"挪到某颗就算成——那是 bug 形状）', r4b.selected === 1 && !!r4a.selectedId && r4b.selectedId !== r4a.selectedId, JSON.stringify({ before: r4a.selectedId, after: r4b.selectedId }));
    await closeShell();

    console.log('[5] 文件模同一颗主人＝同一条手势⛔ 第二副脸（键入把已选中那颗挤出清单那一档才算真问过）');
    ok('[5a] Mod+P 真开文件面板', await openFilePalette());
    const r5a = await palRead(page);
    ok('[5b] 空查询＝文件清单在场・首行有选中', r5a.rows >= 2 && r5a.selected === 1 && r5a.selectedId === r5a.first, JSON.stringify(r5a));
    await typeQuery('uart');
    const r5b = await palRead(page);
    ok('[5c] 键入后选中值跟到新首行（旧选中那颗已被挤出清单＝命令模同一形状）', r5b.selected === 1 && r5b.selectedId === r5b.first && r5b.selectedId !== r5a.selectedId, JSON.stringify({ rows: r5b.rows, sel: r5b.selectedId, first: r5b.first, before: r5a.selectedId }));
    await page.keyboard.press('Enter');
    await sleep(2200);
    const t5 = await tabs(page);
    ok('[5d] 文件模 Enter 真开那颗文件（.dv-tab 长出 uart_tx.v）', t5.some((x) => /uart_tx\.v/.test(x)), 'tabs=' + JSON.stringify(t5));

    console.log('[6] 卫生');
    ok('[6] 全程零 pageerror', perr.length === 0, perr.slice(0, 2).join(' | '));
    console.log(`== r-f13-palette-enter: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FATAL ::', String(e).slice(0, 200)); process.exitCode = 1; } finally { await browser.close().catch(() => { }); server.kill('SIGTERM'); }
})();
