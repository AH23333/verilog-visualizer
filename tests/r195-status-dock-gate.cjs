// R195 新增闸门：**桌面姿态角标**在浏览器里用假宿主走通（#110/#15 的"把话说出来的那一格"）。
//
//  [1] 起手角标上屏：左下角 [data-vv-status]，文案说得出"桌面壳"与"闸账在场"
//  [2] status 注入翻"桥在听"：approval 事件触发重读 → 文案换轨（三触发之一的实证）
//  [3] 在途审批颗数上屏（pendingApprovals>0 那句）
//  [4] status 被宿主拒 → 角标说"问不出"（⛔ 沉默＝回到 #15 老病）
//  [5] 审批卡上下＝角标重读（hist.reqs 里 status 调用次数增加）
//  [6] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1575;
const APP_URL = `http://localhost:${PORT}/app.html`;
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
    await DH.installFakeHost(page2, { seedId: 'r195b' + Date.now(), tauri: true, files: {}, status: { shell: 'desktop', gatesPresent: true, bridgeListening: true, pendingApprovals: 1 } });
    await UI.boot(page2, APP_URL, { marker: 'a.card' });
    await page2.waitForFunction(() => { const e = document.querySelector('[data-vv-status]'); return e && /桥在听/.test(e.textContent || ''); }, { timeout: 5000 }).catch(() => { });
    const b2 = await page2.evaluate(() => { const e = document.querySelector('[data-vv-status]'); return e ? e.textContent : null; });
    if (b2 && b2.includes('桥在听') && b2.includes('在途审批 1')) ok('[2][3] 桥在听＋在途颗数上屏', JSON.stringify(b2));
    else bad('[2][3] 注入桥在听没翻上文案', JSON.stringify(b2));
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
