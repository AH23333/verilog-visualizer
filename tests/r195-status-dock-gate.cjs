// R195 新增闸门：**桌面姿态角标**在浏览器里用假宿主走通（#110/#15 的"把话说出来的那一格"）。
//
//  [1] 起手角标上屏：左下角 [data-vv-status]，文案说得出"桌面壳"与"闸账在场"
//  [2] status 注入翻"桥在听"：approval 事件触发重读 → 文案换轨（三触发之一的实证）
//  [3] 在途审批颗数上屏（pendingApprovals>0 那句）
//  [4] status 被宿主拒 → 角标说"问不出"（⛔ 沉默＝回到 #15 老病）
//  [5] 审批卡上下＝角标重读（hist.reqs 里 status 调用次数增加）
//  [6] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
//  [7][8] R200／#116＋#122：那份 `.vv/api.json` 的三档下落（收窄／没改动／几颗没认）
//  [9][10] R200／#117：审计现状——lost>0 要上屏，lost==0 那档⛔ 出声（防"永远喊丢账"把警报做成噪声）
//  [11][12][13] R200／#120 前半：只读设置面板的三档下落（没认的颗数＋全默认⛔ 冒声＋读不成⛔ 假充空表）
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1575;
const APP_URL = `http://localhost:${PORT}/app.html`;
// 设置那块挂在两块画布页上（`index.html`＝编译画布、`doc.html`＝文档画布；入口＝`SettingsDock` 那颗共用件）
// ⇒ 下面 [11][12][13] 两页都要走一遍：只验一页＝另一页够不着而屏幕上看不出来（#141 那一族的反面）。
const CANVAS_URL = `http://localhost:${PORT}/index.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

(async () => {
  let server = null, browser = null;
  const perr = [], net = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text() || '')) perr.push('[console] ' + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(page, { seedId: 'r195' + Date.now(), tauri: true, files: {} });
    await UI.boot(page, APP_URL, { marker: 'a.card' });

    const badge = () => page.evaluate(() => {
      const el = document.querySelector('[data-vv-status]');
      return el ? { text: el.textContent, st: el.getAttribute('data-vv-status') } : null;
    });
    const statusCalls = () => page.evaluate(() => window.__vvHost.hist.reqs.filter((r) => r === 'status' || (r.method === 'status')).length);

    // ── [1] 起手角标 ──
    await page.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && e.textContent && !/正在问/.test(e.textContent); }, { timeout: 5000 }).catch(() => { });
    const b1 = await badge();
    if (b1 && b1.text.includes('桌面壳') && b1.text.includes('闸账在场') && b1.text.includes('桥待')) ok('[1] 角标上屏：桌面壳·闸账在场·桥待 agent 起', JSON.stringify(b1.text));
    else bad('[1] 角标缺席或文案缺料', JSON.stringify(b1));

    // ── [2][3] 桥在听＋在途颗数（翻 status 注入→approval 事件触发重读）──
    const c2 = await statusCalls();
    await page.evaluate(() => {
      window.__vvHost.statusOverride = { shell: 'desktop', gatesPresent: true, bridgeListening: true, pendingApprovals: 2 };
      // 桥在听文案走第二页的 seed 注入（s.status）；这一页只测"审批事件触发重读"（计数⛔ 手动喂——手 push ＝自证假阳）
    });
    // 用 approval 事件当扳机（卡上下＝在途数变了，角标该重读）
    await page.evaluate(() => {
      const orig = window.__vvHost.pushApproval;
      window.__vvHost.pushApproval({ approvalId: 'zz111111', tool: 'fs.writeTextFile', detail: '触发角标重读' });
    });
    await sleep(250);
    // 摘掉审批卡（不点钮，直接收——本档测的是角标不是卡）
    await page.evaluate(() => { const c = document.querySelector('[data-vv-approval="zz111111"]'); if (c) c.remove(); });
    const c3 = await statusCalls();
    if (c3 > c2) ok('[5] 审批事件触发角标重读（status 调用 +' + (c3 - c2) + '）');
    else bad('[5] approval 事件没让角标重读', 'c2=' + c2 + ' c3=' + c3);
    // 桥在听文案：改 _dochost 的应答需要 seed 注入——用第二页演（status 注入翻桥在听）
    const page2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page2.on('pageerror', (e) => perr.push('p2:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page2, { seedId: 'r195b' + Date.now(), tauri: true, files: {}, status: { shell: 'desktop', gatesPresent: true, bridgeListening: true, pendingApprovals: 1, projectRoot: '/tmp/我的 工程', projectRootSource: 'lastProject' } });
    await UI.boot(page2, APP_URL, { marker: 'a.card' });
    // ── [14] 首页那行「工程目录是哪颗・怎么被选中的」（R200／#157）：两颗读数⛔ 由界面猜，全吃宿主 `status`。
    // 摘掉 `Home.tsx` 里那颗 `<p data-home-root>` ⇒ 这一格当场红（台架 M144 就是验这一维；束15 那种
    // "只有静态锚"的欠项在这张脸上⛔ 留）。⚠ `projectRootSource` **认不到的值照原文念**那一支⛔ 有活体证人
    //   （要第三颗注入页才演得到，本批登记＝未验证，⛔ 写进发布说明）。
    await page2.waitForFunction(() => { const e = document.querySelector('[data-home-root]'); return e && e.textContent; }, { timeout: 6000 }).catch(() => { });
    const rootTxt = await page2.evaluate(() => { const e = document.querySelector('[data-home-root]'); return e ? e.textContent : null; });
    if (rootTxt && rootTxt.includes('/tmp/我的 工程') && rootTxt.includes('上次挑的那颗')) ok('[14] 首页念出注入的那颗根与下落', rootTxt);
    else bad('[14] 首页那行没念出注入的根（缺行／只念路径不念下落）', JSON.stringify(rootTxt));
    await page2.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /桥在听/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b2 = await page2.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b2 && b2.includes('桥在听') && b2.includes('在途审批 1')) ok('[2][3] 桥在听＋在途颗数上屏', JSON.stringify(b2));
    else bad('[2][3] 注入桥在听没翻上文案', JSON.stringify(b2));
    // ── [15] R200／束23／#158：工程写了而⛔ 认的界面语言，首页那行**点得出名**（`ignored` 那句终于有出口）。
    // ⚠ 变量名带 `Lang` 前缀：这颗档后半段本就有 `page3`／`page4`（一次装载期 SyntaxError＝整档一行读数都没留下）。
    const pageLang = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    pageLang.on('pageerror', (e) => perr.push('pLang:' + String(e).slice(0, 140)));
    await DH.installFakeHost(pageLang, { seedId: 'r195lang' + Date.now(), tauri: true, files: {},
      config: { sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null, ignored: [], languageRaw: 'fr' } });
    await UI.boot(pageLang, APP_URL, { marker: 'a.card' });
    await pageLang.waitForFunction(() => { const e = document.querySelector('[data-home-config]'); return e && /没认/.test(e.textContent || ''); }, { timeout: 6000 }).catch(() => { });
    const cfgLang = await pageLang.evaluate(() => { const e = document.querySelector('[data-home-config]'); return e ? e.textContent : null; });
    if (cfgLang && /界面语言那颗没认/.test(cfgLang) && /fr/.test(cfgLang)) ok('[15] 写 fr＝首页点名那句上屏（带原文）', String(cfgLang).slice(0, 170));
    else bad('[15] 那句"没认"⛔ 上屏＝`ignored` 还是没出口（或原文被吞）', JSON.stringify(cfgLang).slice(0, 240));
    await pageLang.close();
    // ── [16] 反案两形：认得的 `en` 与**默认值** `auto` 都⛔ 该点名（告警⛔ 是常驻噪音＝束18 立的口径）。
    for (const rawLang of ['en', 'auto']) {
      const pageOk = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      pageOk.on('pageerror', (e) => perr.push('pOk:' + rawLang + ':' + String(e).slice(0, 120)));
      await DH.installFakeHost(pageOk, { seedId: 'r195ok' + rawLang + Date.now(), tauri: true, files: {},
        config: { sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null, ignored: [], languageRaw: rawLang } });
      await UI.boot(pageOk, APP_URL, { marker: 'a.card' });
      await pageOk.waitForFunction(() => { const e = document.querySelector('[data-home-config]'); return e && e.textContent; }, { timeout: 6000 }).catch(() => { });
      const txtOk = await pageOk.evaluate(() => { const e = document.querySelector('[data-home-config]'); return e ? e.textContent : null; });
      if (txtOk && !/界面语言那颗没认/.test(txtOk)) ok(`[16] 「${rawLang}」⛔ 点名（那句告警只在有事由时响）`, String(txtOk).slice(0, 120));
      else bad(`[16] 「${rawLang}」被点成"没认"＝把合法值／默认值也报警`, JSON.stringify(txtOk).slice(0, 200));
      await pageOk.close();
    }
    await page2.close();

    // ── [4] status 被拒＝角标说"问不出" ──
    const page3 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page3.on('pageerror', (e) => perr.push('p3:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page3, { seedId: 'r195c' + Date.now(), tauri: true, files: {}, failStatus: true });
    await UI.boot(page3, APP_URL, { marker: 'a.card' });
    await page3.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /问不出/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b3 = await page3.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? { t: e.textContent, s: e.getAttribute('data-vv-status') } : null; });
    if (b3 && b3.t.includes('问不出') && b3.s === 'fail') ok('[4] status 被拒＝角标把"问不出"说上屏', JSON.stringify(b3));
    else bad('[4] 失败态没说真话', JSON.stringify(b3));
    await page3.close();

    // ── [7][8] R200／#116：工程 `.vv/api.json` 那段读数要上角标，且三档下落⛔ 糊成一句 ──
    // 缺陷形状：桌面对那份档零命中（#116），而 `narrowed` 旧口径＝"文件在场"（#122）——
    // 于是"改了没生效的档"与"真裁窄了的档"在屏幕上同一句话。这里两档各验一句，反向那句⛔ 许说"收窄"。
    const page4 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page4.on('pageerror', (e) => perr.push('p4:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page4, {
      seedId: 'r200ov' + Date.now(), tauri: true, files: {},
      status: {
        shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0,
        override: { present: true, narrowed: true, rejects: ['忽略（⛔ 整份拒绝）：顶层字段「ioSchema」', '未知工具 no.such（默认账无此登记）：忽略该行'], closedSurfaces: ['mcp'] },
      },
    });
    await UI.boot(page4, APP_URL, { marker: 'a.card' });
    await page4.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /关掉/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b4 = await page4.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b4 && b4.includes('工程关掉了端点 mcp') && b4.includes('2 颗没认')) ok('[7] 收窄与"几颗没认"都上了角标', JSON.stringify(b4));
    else bad('[7] 那份档动了生效字段而角标没说出来', JSON.stringify(b4));
    await page4.close();

    const page5 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page5.on('pageerror', (e) => perr.push('p5:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page5, {
      seedId: 'r200ov2' + Date.now(), tauri: true, files: {},
      status: {
        shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0,
        override: { present: true, narrowed: false, rejects: [], closedSurfaces: [] },
      },
    });
    await UI.boot(page5, APP_URL, { marker: 'a.card' });
    await page5.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /桌面壳/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b5 = await page5.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b5 && b5.includes('没改动生效字段') && !/收窄|裁窄/.test(b5)) ok('[8] 在场但⛔ 改生效字段＝说"没改动"，⛔ 跟着 present 喊收窄', JSON.stringify(b5));
    else bad('[8] 那份空档被读成了"已收窄"（#122 那副脸回到屏幕上了）', JSON.stringify(b5));
    await page5.close();

    // ── [9][10] R200／#117：审计现状上角标（正向那颗数、反向那颗⛔ 出声）──
    // 缺陷形状：桌面三颗写失败脸以前只 eprintln，而发版形态下 stderr⛔ 读者——这颗是它唯一的出口。
    // 反向那档不可省：只验"lost>0 时说了"，那把尺抓不到"守卫写坏⇒永远喊丢账"（角标成噪声＝等于没有）。
    const page6 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page6.on('pageerror', (e) => perr.push('p6:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page6, {
      seedId: 'r200au' + Date.now(), tauri: true, files: {},
      status: {
        shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0,
        override: { present: false, narrowed: false, rejects: [], closedSurfaces: [] },
        audit: { ready: true, pending: 0, lost: 3, lastError: '开不了 .vv/audit/trace-2026-10-23.jsonl: PermissionDenied' },
      },
    });
    await UI.boot(page6, APP_URL, { marker: 'a.card' });
    await page6.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /丢账/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b6 = await page6.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b6 && b6.includes('审计丢账 3 行')) ok('[9] 审计丢账的颗数上了角标', JSON.stringify(b6));
    else bad('[9] 丢了 3 行而屏幕上看不出来＝丢账只在 stderr 说话', JSON.stringify(b6));
    await page6.close();

    const page7 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page7.on('pageerror', (e) => perr.push('p7:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page7, {
      seedId: 'r200au0' + Date.now(), tauri: true, files: {},
      status: {
        shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0,
        override: { present: false, narrowed: false, rejects: [], closedSurfaces: [] },
        audit: { ready: false, pending: 0, lost: 0, lastError: null },
      },
    });
    await UI.boot(page7, APP_URL, { marker: 'a.card' });
    await page7.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /桌面壳/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b7 = await page7.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b7 && !/丢账/.test(b7)) ok('[10] 零丢账＝角标不开口（ready:false 也不被当成故障）', JSON.stringify(b7));
    else bad('[10] 一颗没丢过账的通道被喊成"丢账"＝警报从此没人看', JSON.stringify(b7));
    await page7.close();

    // ── [11][12][13] R200／#120 前半：那张"看得见设置＋说得出处"的只读面板 ──
    // 缺陷形状（#120）：桌面壳此前⛔ 一张设置脸——`getConfig` 早就回了出处／`ignored`／当前值，
    // 但用户屏幕上看不见，于是"改了没生效"与"根本没这颗设置"同一张脸（#172 的配置版）。
    // 三档各验一句：⛔ 三档糊成"面板打开了"一颗 ✅——打开而念错＝等于没有。
    const panelText = async (p) => p.evaluate(() => {
      const el = document.querySelector('[data-testid="settings-panel"]');
      return el ? el.textContent : null;
    });
    const openPanel = async (p) => {
      await p.click('button[data-testid="settings-entry"]');
      await p.waitForFunction(() => {
        const el = document.querySelector('[data-testid="settings-panel"]');
        return el && /出处|设置读不成/.test(el.textContent || '');
      }, { timeout: 6000 }).catch(() => { });
    };

    const page8 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page8.on('pageerror', (e) => perr.push('p8:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page8, {
      seedId: 'r200set' + Date.now(), tauri: true, files: {},
      config: {
        sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null,
        compile: { topModule: 'top', yosysOptions: '', noFlatten: true, noOpt: false, autoRecompile: true },
        // 那颗"没认"的键⛔ 照实反映回宿主自己的折法：越界／名单外的值**不进**当前值，回落默认（10／1），
        // 只有名字进 `ignored`。夹具若写成"屏上是那颗坏值"＝喂给屏幕一份真宿主交不出的形状（#129 那一族）。
        sandbox: { gridSize: 20, showGrid: true, snapToGrid: false, wireStyle: 'metro', defaultBits: 1, autoStartSim: false, simSpeedMs: 10, foldConstants: true },
        bindings: { policy: 'strict' }, agent: { backend: 'aider' }, editorFontSize: 14,
        ignored: [{ key: 'sandbox.simSpeedMs', why: 'range' }, { key: 'sandbox.defaultBits', why: 'enum' }],
      },
      status: {
        shell: 'desktop', gatesPresent: true, bridgeListening: true, pendingApprovals: 0,
        agent: {
          backend: 'aider', model: null, apiKeyPresent: false,
          rows: [
            { id: 'mock', label: '罐头演示（mock）', bin: 'node', envKey: 'VV_NODE', available: true, why: '' },
            { id: 'aider', label: 'Aider', bin: 'aider', envKey: 'VV_AIDER_BIN', available: true, why: '' },
            { id: 'claude', label: 'Claude Code', bin: 'claude', envKey: 'VV_CLAUDE_BIN', available: false, why: '' },
          ],
        },
        audit: { ready: true, pending: 0, lost: 2, lastError: null },
        override: { present: true, narrowed: true, rejects: ['x'], closedSurfaces: ['mcp'] },
      },
    });
    await UI.boot(page8, CANVAS_URL, { marker: 'button[data-testid="settings-entry"]' });
    await openPanel(page8);
    const s1 = await panelText(page8);
    const need1 = ['工程那份文件', '.vscode/settings.json', 'agent.backend', 'aider', 'sandbox.gridSize', '20',
      '有 2 颗没认', 'sandbox.simSpeedMs', '超出可用范围', 'sandbox.defaultBits', '不在名单里',
      '现在答你的是', 'Aider', '本机没找到 claude', '密钥：没填', '审计丢账 2 行', '工程关掉了端点 mcp', '只读'];
    const miss1 = need1.filter((w) => !(s1 || '').includes(w));
    if (s1 && miss1.length === 0) ok('[11] 面板念得出出处＋当前值＋哪颗没认＋为什么', `屏幕 ${s1.length} 字`);
    else bad('[11] 面板缺这几段', 'missing=' + JSON.stringify(miss1) + ' text=' + JSON.stringify((s1 || '').slice(0, 320)));
    await page8.close();

    // [12] 反向那档：一切照默认、⛔ 一颗没认⇒屏幕上⛔ 许冒出一句"有 0 颗没认"（噪声警报＝#117 [10] 同一条纪律）
    const page9 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page9.on('pageerror', (e) => perr.push('p9:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page9, {
      seedId: 'r200set0' + Date.now(), tauri: true, files: {},
      config: {
        sourceKind: 'defaults', sourcePath: null, sourceError: null,
        compile: { topModule: '', yosysOptions: '', noFlatten: false, noOpt: false, autoRecompile: false },
        sandbox: { gridSize: 10 }, bindings: { policy: 'auto' }, agent: { backend: 'mock' }, ignored: [],
      },
      status: { shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0 },
    });
    await UI.boot(page9, CANVAS_URL, { marker: 'button[data-testid="settings-entry"]' });
    await openPanel(page9);
    const s2 = await panelText(page9);
    if (s2 && s2.includes('没那份文件') && s2.includes('没认的键：0 颗') && !/有 \d+ 颗没认/.test(s2) && s2.includes('（空＝没说）'))
      ok('[12] 全默认那档＝说"没那份文件"＋"0 颗没认"，空串念成"没说"而⛔ 编成 12', JSON.stringify(s2.slice(0, 160)));
    else bad('[12] 默认档被念歪（喊了没认的键／或把空串与默认值冒充成用户的配置）', JSON.stringify((s2 || '').slice(0, 320)));
    await page9.close();

    // [13] 走**文档画布**那一页：同一颗 `SettingsDock` 也要在那儿够得着（只验 index 一页＝另一页⛔ 有脸）
    const page10 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page10.on('pageerror', (e) => perr.push('p10:' + String(e).slice(0, 140)));
    await DH.installFakeHost(page10, {
      seedId: 'r200setfail' + Date.now(), tauri: true, docName: 'd/tp.djs',
      files: { 'd/tp.djs': JSON.stringify({ cells: [] }) },
      failConfig: '[API_NOT_AVAILABLE] 宿主这轮答不出配置（活验档的失败态注入）',
    });
    await DH.bootDoc(page10, PORT, { settle: 1200 });
    await openPanel(page10);
    const s3 = await panelText(page10);
    if (s3 && s3.includes('设置读不成') && s3.includes('宿主这轮答不出配置') && !s3.includes('当前值'))
      ok('[13] getConfig 被拒＝面板报"读不成"并带上宿主那句，⛔ 假充一张空设置表');
    else bad('[13] 读不到被说成了"没设置"（⛔ 分得开＝#15 那族静默）', JSON.stringify((s3 || '').slice(0, 320)));
    await page10.close();

    // ── [6] 全程干净 ──
    const net4xx = net.filter((x) => !x.includes('favicon'));
    if (perr.length === 0 && net4xx.length === 0) ok('[6] 全程无 pageerror、无 4xx/5xx');
    else bad('[6] 有脏', 'perr=' + JSON.stringify(perr).slice(0, 240) + ' net=' + JSON.stringify(net4xx).slice(0, 160));
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 300));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log('\n== r195-status-dock: PASS ' + pass + ' / FAIL ' + fail + ' ==');
  process.exit(fail ? 1 : 0);
})();
