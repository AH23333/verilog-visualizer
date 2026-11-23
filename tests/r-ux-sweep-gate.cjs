// r-ux-sweep：体验轨自动扫台活闸（54 格・R557 从仓外读数升在册・R558 补两面＋presence 闸・卷七「B 自纠跑通」前置兑现）。
//
// 屏幕上看得见的三面缺陷，各一把可复算的尺——判据的唯一主人是 tests/_sweepOracle.cjs（本档⛔ 再写一遍）：
//   A 隐形文字：前景 rgb 与有效背景 rgb 同色，或对比度 < 1.5（U1 那一族）
//   B 被遮挡：中心那一发点**按可点主人判**（bubbles 得到＝self・遮罩/置灰吃 chrome＝byDesign・其余＝covered）
//   C 截半/横向溢出：整页 scrollWidth，或可见元素右缘越过视口且它自己不可滚（U7 那一族）
//
// 两段：
//   H 段＝诚实性臂（12 格）：往真窗里种一颗带 data-vv-arm 标的合成缺陷，问判据认不认得出、
//        该算 self 的（行中心命中同族子孙单元格／主人是祖先可点件）算不算对、模态吃 chrome 两种机制
//        （遮罩层自己站在模态族里・模态把整窗置 pointer-events:none）归不归 byDesign。
//        ⚠ 这一段是「⛔ 虚绿」的那颗闸：全 30 组合读数 0 只能证明今天没红，⛔ 证明这把尺咬得动东西。
//   S 段＝全扫（42 格）：七面 welcome/设置壳/命令面板/齿轮菜单/键盘快捷键/树右键/底面板 × 两主题 dark/light × 三视口 1666/1366/1120，
//        每颗组合一格，四读数 inv/cov/ovr/perr 全 0 才绿；byDesign 与分档计数写在读数里当旁证。
//        R558 起每格先过 **presence 闸**（开面动作后现读那面的真锚在场）：开不起来＝FACE_NOT_OPEN 红——
//        ⛔ 让「面没开起来」冒充「面干净」（gearMenu 旧形 `$` 缺席静默跳过＝这条路的现场）。
//        面序：settings-kb/ctxMenu 插在 bottomPanel **之前**——底面板那颗「问题」钮是单向开
//        （StatusBar onOpen），Escape ⛔ 收它，留它殿后＝页内⛔ 泄漏给后续面。
//
// ⚠ 链时长（R557 首跑现读 106 秒；R558 补两面后认证跑现读 **159 秒**・`gate-r-ux-sweep-r558-cert.txt`）：页按「主题×视口」六扇复用，
//   组合的分摊在逐面开合那几秒里。
// ⚠ 收尾必 browser.close()（上一版仓外仪器漏了这颗，每跑留一排孤儿 msedge）。
// ⚠ 名册颗数由 tests/gates-count.cjs 现读，本档⛔ 自报颗数；改格数⛔ 动 run-all 那行的注释颗数。
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require(path.join(ROOT, 'tests/_dochost.cjs'));
const DESK = require(path.join(ROOT, 'tests/_deskhost.cjs'));
const UI = require(path.join(ROOT, 'tests/_ui.cjs'));
const ORACLE = require(path.join(ROOT, 'tests/_sweepOracle.cjs'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1697;
const APP_URL = `http://localhost:${PORT}/app.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THEMES = ['dark', 'light'];
const VPS = [{ width: 1666, height: 935 }, { width: 1366, height: 768 }, { width: 1120, height: 720 }];
const FILES = { 'top.v': 'module top(input w);\n sub_a a1(w);\nendmodule\n', 'sub_a.v': 'module sub_a(output w);\nendmodule\n' };
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' :: ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };

const seedFor = (tag) => ({
  seedId: tag + Date.now(), tauri: true, status: { projectRoot: 'D:\\sweep' },
  config: { sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null, ignored: [], languageRaw: null },
  files: FILES,
});
// 逐面开合的唯一种法（开面动作＝真键/真点；返回 {present, why}＝presence 闸读数・⛔ 两处各写一遍开面动作）
const FACES = ['welcome', 'settings', 'palette', 'gearMenu', 'settings-kb', 'ctxMenu', 'bottomPanel'];
async function openFace(page, face) {
  if (face === 'welcome') return page.evaluate(() => ({ present: !!document.querySelector('.home'), why: '.home' }));
  else if (face === 'settings') {
    await page.keyboard.press('Control+,'); await sleep(1400);
    return page.evaluate(() => ({ present: !!document.querySelector('.ide-settings-shell'), why: 'shell 锚' }));
  }
  else if (face === 'palette') {
    await page.keyboard.press('Control+Shift+p'); await sleep(1300);
    return page.evaluate(() => ({ present: !!document.querySelector('.vv-palette'), why: '.vv-palette 锚（CommandPalette 真身・⛔ 换 quick-pick 那颗皮）' }));
  }
  else if (face === 'gearMenu') {
    const g = await page.$('[data-workbench-open-gear]'); if (!g) return { present: false, why: 'gear 钮缺席' };
    await g.click(); await sleep(900);
    return page.evaluate(() => { const m = document.querySelector('[data-menu-id="ide-gear-menu"]'); return { present: !!m && m.querySelectorAll('button').length >= 3, why: m ? '项=' + m.querySelectorAll('button').length : '菜单根缺席' }; });
  }
  else if (face === 'settings-kb') {
    await page.keyboard.press('Control+,'); await sleep(1400);
    const cat = await page.$('[data-workbench-settings-cat="keybindings"]');
    if (!cat) return { present: false, why: '分类钮缺席' };
    await cat.click(); await sleep(1500);
    return page.evaluate(() => {
      const k = document.querySelector('[data-workbench-keybindings]');
      return { present: !!k, why: k ? 'rows=' + document.querySelectorAll('[data-workbench-keybindings] .ide-kb-row, [data-workbench-keybindings] tbody tr').length : 'kb 根缺席' };
    });
  }
  else if (face === 'ctxMenu') {
    const row = page.locator('[data-workbench-section="u"] .ide-node').first();
    let bb = null;
    try { await row.waitFor({ timeout: 6000 }); bb = await row.boundingBox(); } catch { }
    if (!bb) return { present: false, why: '树行缺席' };
    await page.mouse.click(bb.x + Math.min(60, bb.width / 2), bb.y + bb.height / 2, { button: 'right' }); await sleep(900);
    return page.evaluate(() => { const m = document.querySelector('[data-context-menu]'); const n = m ? m.querySelectorAll('button').length : 0; return { present: n >= 4, why: '项=' + n }; });
  }
  else if (face === 'bottomPanel') {
    const pb = await page.$('[data-workbench-status-problems]'); if (!pb) return { present: false, why: '问题钮缺席' };
    await pb.click(); await sleep(1200);
    return page.evaluate(() => ({ present: !!document.querySelector('[data-workbench-panel-area]'), why: 'panel area 锚' }));
  }
  return { present: false, why: 'unregistered face' };
}
const closeFace = async (page, face) => { if (face !== 'welcome') { await page.keyboard.press('Escape'); await sleep(600); } };

// ── H 段夹具：每颗都带 data-vv-arm 标，判据回包里按**标**问结果（⛔ 拿坐标/文案猜是哪一颗）
const PICK = {
  // 命中者＝el 的祖先，而那位祖先⛔ 可点 ⇒ 该报 covered（旧 `!hit.contains(el)` 把整族洗成 self＝反钉那颗）
  deadzone: '<div data-vv-arm="dzwrap" style="pointer-events:none;position:fixed;left:300px;top:200px;width:140px;height:44px;background:#555"><button data-vv-arm="deadzone" style="position:absolute;left:10px;top:10px;width:120px;height:24px">死区按钮</button></div>',
  // 旁边一层真盖住（命中者与 el 无亲缘）⇒ covered
  occl: '<button data-vv-arm="occl" style="position:fixed;left:300px;top:340px;width:120px;height:24px">被盖按钮</button><div data-vv-arm="occl-veil" style="position:fixed;left:298px;top:338px;width:124px;height:28px;background:#444;z-index:1"></div>',
  // 主人是祖先可点件（icon-in-button・VS Code 状态栏同形）⇒ self 家族・⛔ 算遮挡
  owner: '<div role="button" data-vv-arm="owner-host" style="position:fixed;left:300px;top:380px;width:160px;height:30px;background:#333"><span role="button" data-vv-arm="owner" style="pointer-events:none;display:block;width:40px;height:20px;background:#777"></span></div>',
  // 行中心命中同族子孙单元格＝事件 bubbles 上去、主人就是这颗行（前置②正面）
  cell: '<div role="button" data-vv-arm="cell" style="position:fixed;left:300px;top:420px;width:160px;height:30px;background:#2a2a2a"><div style="padding:4px 8px">行里的单元格文字</div></div>',
  // 模态吃 chrome・机制一：遮罩层自己站在模态族里（设置壳那一档）
  chrome: '<div class="ide-settings-overlay" data-vv-arm="veil" style="position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:99995"></div><button data-vv-arm="chrome" style="position:fixed;left:20px;top:60px;width:90px;height:22px">外壳按钮</button>',
  // 模态吃 chrome・机制二：模态开着而整窗被置 pointer-events:none（命令面板那一档：命中掉到根）
  inert: '<div role="dialog" data-vv-arm="dlg" style="position:fixed;left:60px;top:60px;width:120px;height:80px;background:#222"></div><button data-vv-arm="chrome2" style="position:fixed;left:20px;top:160px;width:90px;height:22px">被置灰的外壳按钮</button>',
  text: '<div data-vv-arm="texthost" style="position:fixed;left:300px;top:470px;width:200px;height:24px;background:rgb(12,12,12)"><span data-vv-arm="text" style="color:rgb(12,12,12);font-size:12px">前景等于背景的隐形文字</span></div>',
  wide: '<div data-vv-arm="wide" style="position:fixed;left:600px;top:510px;width:1400px;font-size:12px">' + '溢出正文'.repeat(90) + '</div>',
};
const MOUNT = { deadzone: '.home' };   // 死区那颗要种进真 app 树：挂 body 的兄弟子树命不中祖先，复现不出被洗那一族
const PLANT = (p) => {
  const mount = p.mount ? document.querySelector(p.mount) : null;
  const host = document.createElement('div');
  host.id = 'vv-arm-host-' + p.k;
  host.setAttribute('data-vv-arm', p.k);
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:99996';
  host.innerHTML = p.html;
  (mount || document.body).appendChild(host);
};
const STRIP = () => { document.querySelectorAll('[id^="vv-arm-host-"]').forEach((n) => n.remove()); document.body.style.pointerEvents = ''; };

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 60000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  try {
    // ══ H 段・诚实性臂（一扇页，逐臂种→判→拔）
    const hp = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const hpErr = [];
    hp.on('pageerror', (e) => hpErr.push(String(e.message).slice(0, 120)));
    await DH.installFakeHost(hp, seedFor('sweepH'));
    await DESK.installDeskOps(hp, {});
    await UI.boot(hp, APP_URL, { marker: 'a.card' });
    await sleep(2600);
    const armRun = async (arm) => {
      await hp.evaluate(STRIP);
      if (PICK[arm]) await hp.evaluate(PLANT, { k: arm, html: PICK[arm], mount: MOUNT[arm] || '' });
      if (arm === 'inert') await hp.evaluate(() => { document.body.style.pointerEvents = 'none'; });
      await sleep(140);
      return hp.evaluate(ORACLE, ORACLE.OPTS);
    };
    const hit = (acc, list, arm) => (acc[list] || []).find((x) => x.arm === arm);
    const clean = await armRun('');
    console.log('== H 段・三谓词能不能红 + 该算 self 的算不算对 ==');
    ok('H0 基线面干净（臂未种时三面全 0）', clean.covered.length === 0 && clean.invisible.length === 0 && clean.overflow.length === 0,
      'cov=' + clean.covered.length + ' inv=' + clean.invisible.length + ' ovr=' + clean.overflow.length);
    ok('H0b 可点件扫描真在跑（⛔ 虚数＝一把瞎尺）', clean.counts.total >= 40, 'total=' + clean.counts.total);
    ok('H0c 同族子孙那一档真在场（self 那一路有读数）', clean.counts.desc >= 10, 'desc=' + clean.counts.desc + ' self=' + clean.counts.self);
    const dz = await armRun('deadzone'); const dzHit = hit(dz, 'covered', 'deadzone');
    ok('H-B1 死区：命中者＝el 的祖先而祖先⛔ 可点 ⇒ covered（旧身份口径洗成 self 那一族的反钉）',
      !!dzHit && dzHit.anc === true, JSON.stringify(dzHit || { note: '判据没点名这颗' }).slice(0, 150));
    const oc = await armRun('occl');
    ok('H-B2 旁边一层真盖住 ⇒ covered', !!hit(oc, 'covered', 'occl'), JSON.stringify(hit(oc, 'covered', 'occl') || { note: '未点名' }).slice(0, 150));
    const ow = await armRun('owner');
    ok('H-B3 主人是祖先可点件＝同一颗主人接管 ⇒ ⛔ 算遮挡', !hit(ow, 'covered', 'owner') && ow.counts.owner >= 1,
      'owner=' + ow.counts.owner + ' covOwnerArm=' + ow.covered.filter((c) => c.arm === 'owner').length);
    const cl = await armRun('cell');
    ok('H-B4 行中心命中同族子孙单元格＝bubbles 到行 ⇒ ⛔ 算遮挡（卷七 前置②正面）',
      !hit(cl, 'covered', 'cell') && cl.counts.desc >= clean.counts.desc + 1, 'cov=' + cl.covered.length + ' desc=' + cl.counts.desc);
    const ch = await armRun('chrome');
    ok('H-B5a 遮罩吃 chrome＝byDesign（前置①机制一・⛔ 混进 covered 噪声）',
      !hit(ch, 'covered', 'chrome') && ch.byDesign >= clean.counts.byDesign + 1, 'byDesign=' + ch.byDesign + ' vs 基线 ' + clean.counts.byDesign);
    const inr = await armRun('inert');
    ok('H-B5b 模态把整窗置灰＝byDesign（前置①机制二・palette 面 39~47 颗/组合旧口径整族洗掉那一档）',
      !hit(inr, 'covered', 'chrome2') && inr.byDesign >= clean.counts.byDesign + 1, 'byDesign=' + inr.byDesign + ' cov=' + inr.covered.length);
    const tx = await armRun('text');
    ok('H-A1 前景==有效背景 ⇒ invisible（A 面能红）', !!hit(tx, 'invisible', 'text'), JSON.stringify(hit(tx, 'invisible', 'text') || { note: '未点名' }).slice(0, 150));
    const wd = await armRun('wide');
    ok('H-C1 右缘越视口且无可滚祖先 ⇒ overflow（C 面能红）', !!hit(wd, 'overflow', 'wide'), JSON.stringify(hit(wd, 'overflow', 'wide') || { note: '未点名' }).slice(0, 150));
    await hp.evaluate(STRIP);
    const bare = await hp.evaluate(ORACLE, ORACLE.OPTS);
    ok('H9 收摊：八颗臂种完拔干净・屏上不留红', bare.covered.length === 0 && bare.invisible.length === 0 && bare.overflow.length === 0 && hpErr.length === 0,
      'cov=' + bare.covered.length + ' inv=' + bare.invisible.length + ' ovr=' + bare.overflow.length + ' perr=' + hpErr.length + (hpErr[0] ? ' ' + hpErr[0] : ''));
    await hp.close();

    // ══ S 段・五面×两主题×三视口＝30 组合
    for (const theme of THEMES) {
      for (const vp of VPS) {
        const page = await browser.newPage({ viewport: vp });
        const perr = [];
        page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 120)));
        await DH.installFakeHost(page, seedFor('sweepS'));
        await DESK.installDeskOps(page, {});
        await UI.boot(page, APP_URL, { marker: 'a.card' });
        await page.evaluate((t) => { localStorage.setItem('vvh.ide.theme', t); }, theme);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(2500);
        for (const face of FACES) {
          const st = await openFace(page, face);
          if (!st || !st.present) {
            ok('S-' + face + '/' + theme + '/' + vp.width, false, 'FACE_NOT_OPEN :: ' + ((st && st.why) || 'unknown'));
            await closeFace(page, face);
            continue;
          }
          const acc = await page.evaluate(ORACLE, ORACLE.OPTS);
          const red = acc.invisible.length + acc.covered.length + acc.overflow.length + perr.length;
          ok('S-' + face + '/' + theme + '/' + vp.width, red === 0,
            'inv=' + acc.invisible.length + ' cov=' + acc.covered.length + ' ovr=' + acc.overflow.length + ' perr=' + perr.length +
            ' byDesign=' + acc.byDesign + ' face=' + st.why +
            ' cov样=' + JSON.stringify(acc.covered.slice(0, 2)).slice(0, 110));
          await closeFace(page, face);
        }
        await page.close();
      }
    }
  } catch (e) {
    console.log('FATAL :: ' + String(e).slice(0, 220));
    fail++;
  } finally {
    console.log('===== r-ux-sweep: ' + pass + ' PASS / ' + fail + ' FAIL =====');
    if (fail) process.exitCode = 1;
    await browser.close().catch(() => { });
    try { server.kill('SIGTERM'); } catch { }
    try { UI.reapViteByPort(PORT); } catch { }
  }
})().catch((e) => { console.log('FATAL :: ' + String(e).slice(0, 200)); process.exitCode = 1; });
