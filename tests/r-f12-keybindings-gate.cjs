// r-f12-keybindings-gate：U11/F12「快捷键作设置壳第九族」活闸（真页面・假宿主・headless）
// 缺陷形状（loomy 卷四 §F12）：设置＝编辑器形壳、快捷键＝独立一格表格——两颗齿轮菜单同列不同脸。
// 定案：第九族进**活着的那副导航**（面板分类栏；壳左栏 TOC 由 ide.css `:has()` 让位＝今天 display:none，
//   探针实测 cats w=132・toc display:none），右栏渲染同一颗主人组件 KeybindingsView（⛔ 第二套实现）。
// 跑法：node tests/r-f12-keybindings-gate.cjs
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const UI = require('./_ui.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1669;
const APP_URL = `http://localhost:${PORT}/app.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' :: ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

// 屏幕上那一格的诚实读数：在场＋真占位（⛔ 用 innerHTML 猜"画了"——画了但 0×0 用户看不见）。
const rectOf = async (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), disp: cs.display, vis: cs.visibility };
}, sel);

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 60000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 160)));
  const openSettings = async () => {
    await page.keyboard.press('Control+,');
    const t0 = Date.now();
    while (Date.now() - t0 < 12000) { if (await page.$('[data-workbench-settings-shell]')) return true; await sleep(250); }
    return false;
  };
  const closeSettings = async () => { await page.keyboard.press('Escape'); await sleep(600); };
  const kbRows = async () => (await page.$$('[data-workbench-keybindings-row]')).length;
  try {
    await DH.installFakeHost(page, {
      seedId: 'f12' + Date.now(), tauri: true, status: { projectRoot: 'D:\\f12' },
      config: { sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null, ignored: [], languageRaw: null },
      files: { 'top.v': 'module top(input w);\nendmodule\n' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2200);

    console.log('[1] 开设置＝活着的那副分类栏长出第九族');
    ok('[1] Mod+, 真开设置壳', await openSettings());
    const cats = await rectOf(page, '[data-workbench-settings-cats]');
    ok('[1b] 活导航＝面板分类栏在场（宽>0）', !!cats && cats.disp !== 'none' && cats.w > 0, JSON.stringify(cats));
    let toc = await rectOf(page, '.ide-settings-toc');
    ok('[1c] 两栏⛔ 同屏打架（壳 TOC 由 :has 让位＝本闸口径的前提）', !!toc && toc.disp === 'none', JSON.stringify(toc));
    const kbCat = await page.$('[data-workbench-settings-cat="keybindings"]');
    ok('[1d] 分类栏长出「键盘快捷键」那颗', !!kbCat);
    const kbCatTxt = kbCat ? (await kbCat.evaluate((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())) : '';
    ok('[1e] 那颗⛔ 摆假颗数（快捷键族没有"已改动数"可念）', !/[0-9]/.test(kbCatTxt), kbCatTxt);
    ok('[1f] 族名人话＝键盘快捷键（⛔ 内部黑话 keybindings 上屏）', /键盘快捷键/.test(kbCatTxt), kbCatTxt);

    console.log('[2] 点第九族＝右栏长出快捷键表・配置行面让位');
    if (kbCat) await kbCat.click();
    await sleep(1200);
    const face = await rectOf(page, '[data-workbench-settings-keybindings]');
    ok('[2] 表那一格真占位（宽≥右栏九成・高>200）', !!face && face.w >= 400 && face.h > 200, JSON.stringify(face));
    ok('[2b] 行真长出来（注册表投影⛔ 空表）', (await kbRows()) > 10, 'rows=' + await kbRows());
    ok('[2c] 面板搜索栏让位（摆管不着屏幕上那列的框＝假动作）', !(await page.$('[data-testid="settings-search"]')));
    ok('[2d] 快捷键自己的搜索框在场（主人组件那颗＝KeybindingsView 真锚）', !!(await page.$('[data-workbench-keybindings-search]')));
    ok('[2e] 行面让位（settings-panel 根⛔ 拆・只是当前值段不画）', !!(await page.$('[data-testid="settings-panel"]')));
    // 体验轨巡检 2026-11-22（卷八 U15）：[2] 那颗量的是**外层 wrapper**——wrapper 926×2766 而脸只有
    //   546 宽、整张摊在壳的外栏上，它照样绿＝判据比主人宽。三臂各钉一维几何读数：
    //   脸吃满栏／外栏⛔ 代滚／表体自己是滚动主人（sticky 列头的主人只有它——外栏滚＝标题翻起来就跑）。
    const geo2 = await page.evaluate(() => {
      const wrap = document.querySelector('[data-workbench-settings-keybindings]');
      const face = document.querySelector('[data-workbench-keybindings]');
      const body = document.querySelector('[data-workbench-keybindings-body]');
      const pane = wrap && wrap.parentElement;
      const px = (el) => (el ? { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null);
      return { wrap: px(wrap), face: px(face), pane: px(pane), paneOvf: pane ? pane.scrollHeight - pane.clientHeight : null, bodyOvf: body ? body.scrollHeight - body.clientHeight : null };
    });
    ok('[2f] 脸吃满右栏（⛔ 按内容宽缩成半幅・右侧留一条空白）', !!geo2.face && !!geo2.wrap && geo2.face.w >= geo2.wrap.w * 0.9, JSON.stringify(geo2));
    ok('[2g] 壳的外栏⛔ 代表滚动（整张摊上去＝列头失去滚动主人）', !!geo2.pane && geo2.paneOvf <= 4, 'paneOvf=' + geo2.paneOvf + ' pane=' + JSON.stringify(geo2.pane));
    ok('[2h] 表体自己是滚动主人（行真能滚・sticky 列头有主人）', !!geo2.bodyOvf && geo2.bodyOvf > 20, 'bodyOvf=' + geo2.bodyOvf);

    console.log('[3] 表可用＝搜得动（同一颗过滤真源）');
    const n0 = await kbRows();
    await page.fill('[data-workbench-keybindings-search]', 'compile');
    await sleep(900);
    const n1 = await kbRows();
    ok('[3] 搜索真滤（n1<n0 且 n1>0）', n1 > 0 && n1 < n0, n0 + '→' + n1);
    await page.fill('[data-workbench-keybindings-search]', 'zzzzz');
    await sleep(700);
    ok('[3b] 零命中说人话（⛔ 白茫茫一格）', await page.evaluate(() => /没有匹配的快捷键/.test(document.body.innerText)));
    await page.fill('[data-workbench-keybindings-search]', '');
    await sleep(800);
    ok('[3c] 清空回全表（读数⛔ 停在滤后那档）', (await kbRows()) === n0, n0 + ' vs ' + await kbRows());

    console.log('[4] 回「全部」＝行面回来・表卸掉（⛔ 两副脸叠着）');
    const allCat = await page.$('[data-workbench-settings-cat="all"]');
    if (allCat) await allCat.click();
    await sleep(1000);
    ok('[4] 配置搜索栏回场', !!(await page.$('[data-testid="settings-search"]')));
    ok('[4b] 表卸掉（切族＝换内容而⛔ 换窗）', !(await page.$('[data-workbench-settings-keybindings]')));

    console.log('[5] 齿轮「键盘快捷键」＝开同一扇壳并预选第九族');
    await closeSettings();
    const gear = await page.$('[data-workbench-open-gear]');
    ok('[5a] 活动栏齿轮钮在场', !!gear);
    if (gear) await gear.click();
    await sleep(700);
    const gk = await page.$('[data-vv-item="gear-keybindings"]');
    ok('[5b] 齿轮菜单有那颗「键盘快捷键」项', !!gk);
    if (gk) await gk.click();
    await sleep(1600);
    ok('[5c] 直接落在第九族＝当场长出表', !!(await page.$('[data-workbench-settings-keybindings]')));
    ok('[5d] 那颗分类高亮（aria-pressed＝屏幕说得出在哪族）', await page.evaluate(() => {
      const el = document.querySelector('[data-workbench-settings-cat="keybindings"]');
      return !!el && el.getAttribute('aria-pressed') === 'true';
    }));
    ok('[5e] ⛔ 另开一扇窗（同屏只一枚设置壳）', (await page.$$('[data-workbench-settings-shell]')).length === 1);

    console.log('[7] 设置面⛔ 吃掉标题栏 chrome（题库③定案＝半模态：窗口钮与菜单始终可点）');
    // 判据＝屏幕上中心那一点 elementFromPoint 命中谁（⛔ 读 CSS 猜"应该点得动"）：命中自己或自己的
    // 子孙＝真点得动。正件有牙＝本臂跑在 [5c] 之后＝设置面**正开着**那一拍，遮罩今天还盖着标题栏就照红。
    const chromeProbe = await page.evaluate(() => {
      const hits = (els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        const h = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
        return !!(h && (h === el || el.contains(h) || h.contains(el)));
      });
      const ov = document.querySelector('[data-workbench-settings-overlay]');
      const wins = [...document.querySelectorAll('[data-titlebar-minimize],[data-titlebar-maximize],[data-titlebar-close]')];
      const menus = [...document.querySelectorAll('.tb-menu-title')];
      const ccs = [...document.querySelectorAll('[data-titlebar-command-center]')];
      return {
        overlay: !!ov,
        overlayTop: ov ? Math.round(ov.getBoundingClientRect().top) : null,
        winCount: wins.length, menuCount: menus.length,
        wins: hits(wins), menus: hits(menus), ccs: hits(ccs),
      };
    });
    ok('[7] 本臂前提＝设置面真开着（⛔ 空跑把它混成绿）', chromeProbe.overlay === true, 'overlayTop=' + chromeProbe.overlayTop);
    ok('[7b] 三颗窗口钮真点得动（开着设置也关得掉窗口・遮罩顶边让出标题栏带）',
      chromeProbe.winCount === 3 && chromeProbe.overlayTop === 35 && chromeProbe.wins.every(Boolean), JSON.stringify(chromeProbe.wins));
    ok('[7c] 四颗菜单＋command center 真点得动',
      chromeProbe.menuCount === 4 && chromeProbe.menus.every(Boolean) && chromeProbe.ccs.every(Boolean),
      'menus=' + JSON.stringify(chromeProbe.menus) + ' cc=' + JSON.stringify(chromeProbe.ccs));
    // 只放开带子⛔ 够——下拉挂在带子下缘（y≈40）起，档位还在遮罩之下就画不出来且点不动＝半坏。
    // ⇒ 真点「文件」那颗，看下拉真浮在遮罩之上、行行点得动，而设置面⛔ 被这一发点击顺手关掉。
    let menuErr = '';
    const fileTitle = await page.$('.tb-menu-title');
    try { if (fileTitle) await fileTitle.click({ timeout: 4000 }); } catch (e) { menuErr = String((e && e.message) || e).slice(0, 80); }
    await sleep(700);
    const dropProbe = await page.evaluate(() => {
      const dd = document.querySelector('[data-titlebar-menu="file"]');
      const rows = dd ? [...dd.querySelectorAll('.tb-menu-item')] : [];
      const hitSelf = (el) => {
        const r = el.getBoundingClientRect();
        const h = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
        return !!(h && (h === el || el.contains(h) || h.contains(el)));
      };
      return {
        open: !!dd, rows: rows.length, rowsHit: rows.slice(0, 6).map(hitSelf),
        overlay: !!document.querySelector('[data-workbench-settings-overlay]'),
      };
    });
    ok('[7d] 真点「文件」＝下拉浮在遮罩之上且行行点得动（带子放开而菜单开不出来＝半坏）',
      !menuErr && dropProbe.open && dropProbe.rows > 0 && dropProbe.rowsHit.length > 0 && dropProbe.rowsHit.every(Boolean),
      (menuErr ? 'clickErr=' + menuErr + ' ' : '') + JSON.stringify(dropProbe));
    ok('[7e] 那一拍没被遮罩吞掉（点标题栏⛔ 顺手把设置面关了）', dropProbe.overlay === true, JSON.stringify(dropProbe));
    // R561（题库③续账・真机起屏现读 C2 那一拍）：下拉浮在设置面之上时，一颗 Esc 曾把**两层**一起关掉
    // ——用户正在翻的设置页没了。修＝下拉进 Esc 在场台账（开＝报到/关＝销账）＋在自己的 Esc 分支里
    // 就地消费那一颗（⛔ 只报到＝React 的销账 effect 抢在冒泡到 window 前跑完，底下那层照判"最顶＝我"，
    // 本臂首跑现读＝drop:false 且 overlay:false）⇒ 两级出口：第一颗只收下拉，第二颗才收设置页。
    await page.keyboard.press('Escape'); await sleep(500);
    const escOne = await page.evaluate(() => ({
      drop: !!document.querySelector('[data-titlebar-menu="file"]'),
      overlay: !!document.querySelector('[data-workbench-settings-overlay]'),
      panel: !!document.querySelector('[data-testid="settings-panel"]'),
    }));
    ok('[7f] 那颗 Esc 只收下拉（设置面与面板当场还在・⛔ 连坐关掉人家底下那一页）',
      escOne.drop === false && escOne.overlay === true && escOne.panel === true, JSON.stringify(escOne));
    await page.keyboard.press('Escape'); await sleep(600);
    const escTwo = await page.evaluate(() => ({
      overlay: !!document.querySelector('[data-workbench-settings-overlay]'),
      shell: !!document.querySelector('[data-workbench-settings-shell]'),
    }));
    ok('[7g] 第二颗 Esc 收得掉设置页（下拉的账随关随销・⛔ 把设置页写成 Esc 叫不动）',
      escTwo.overlay === false && escTwo.shell === false, JSON.stringify(escTwo));

    console.log('[6] 卫生');
    ok('[6] 全程零 pageerror', perr.length === 0, perr.slice(0, 2).join(' | '));
    console.log(`== r-f12-keybindings: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FATAL ::', String(e).slice(0, 200)); process.exitCode = 1; } finally { await browser.close().catch(() => { }); server.kill('SIGTERM'); }
})();
