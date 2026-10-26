// R245 新增闸门：**应用内即时换语言**（#172——R236②「下一屏才换」的翻案）。
// 面板把 `verilogViz.language` 改成 en ⇒ 这一块屏**当屏**翻英文：t() 调用期读档＋入口根（LocaleLive）
// 重渲染——⛔ 重载（会丢没保存的画布）、⛔ remount（paper／面板开合保留）。
//  [1] 起手面板中文（闸门全程 zh-CN 缺省——无 vv-host-locale meta，语言⛔ 依赖跑测试的机器）
//  [2] 选 en：updateConfig 出门 → 面板翻 'Settings & posture'＋set-lang-applied 在＋sel='en'＋meta/lang 同步
//  [3] ⛔ 重载证：__r245Alive 存活（reload 会抹掉）＋面板仍开
//  [4] en→auto＝当屏翻回 zh-CN（桌面语义：无宿主语言可回落 ⇒ 缺省）
//  [5] 再来回（auto→en→zh-CN）：四写全验，两次往返都当屏翻面
//  [6][7] 文档画布（doc.html）同翻＋纸不重铺（__sandboxPaper 身份证；null＝防退化 pass）
//  [8] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1579;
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
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(CANVAS_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text() || '')) perr.push('[console] ' + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(page, { seedId: 'r245' + Date.now(), tauri: true, files: {} });
    await UI.boot(page, CANVAS_URL, { marker: 'button[data-testid="settings-entry"]' });

    const openPanel = async (p) => {
      await p.click('button[data-testid="settings-entry"]');
      await p.waitForFunction(() => {
        const el = document.querySelector('[data-testid="settings-panel"]');
        return el && /设置与姿态|Settings|设置读不成/.test(el.textContent || '');
      }, { timeout: 8000 }).catch(() => { });
    };
    const panelText = (p) => p.evaluate(() => {
      const el = document.querySelector('[data-testid="settings-panel"]');
      return el ? el.textContent : null;
    });
    const updCalls = (p) => p.evaluate(() => window.__vvHost.hist.reqs.filter((r) => r === 'updateConfig').length);
    const localeReadout = (p) => p.evaluate(() => ({
      meta: document.querySelector('meta[name="vv-locale"]') ? document.querySelector('meta[name="vv-locale"]').getAttribute('content') : null,
      lang: document.documentElement.getAttribute('lang'),
    }));

    // ── [1] 起手中文 ──
    await openPanel(page);
    const s1 = await panelText(page);
    if (s1 && s1.includes('设置与姿态') && !s1.includes('Settings & posture')) ok('[1] 起手面板中文（闸门 zh-CN 缺省）', String(s1.length) + ' 字');
    else bad('[1] 起手面板不是中文', JSON.stringify((s1 || '').slice(0, 200)));
    // 重载探测器：reload 会抹掉这颗（[3] 的反证）
    await page.evaluate(() => { window.__r245Alive = true; });

    // ── [2] 选 en：当屏翻英文 ──
    await page.waitForSelector('[data-testid="set-language"]', { timeout: 6000 }).catch(() => { });
    const before2 = await updCalls(page);
    await page.selectOption('[data-testid="set-language"]', 'en');
    await page.waitForFunction(() => { const el = document.querySelector('[data-testid="settings-panel"]'); return el && /Settings & posture/.test(el.textContent || ''); }, null, { timeout: 6000 }).catch(() => { });
    const s2 = await panelText(page);
    const after2 = await updCalls(page);
    const appliedEl = await page.$('[data-testid="set-lang-applied"]');
    const sel2 = await page.$eval('[data-testid="set-language"]', (el) => el.value).catch(() => null);
    const lr2 = await localeReadout(page);
    if (after2 > before2 && s2 && s2.includes('Settings & posture') && appliedEl && sel2 === 'en' && lr2.meta === 'en' && lr2.lang === 'en')
      ok('[2] 选 en：updateConfig 出门＋面板当屏翻英文＋applied 句在＋meta/lang 同步', JSON.stringify(lr2));
    else bad('[2] 当屏没翻（或 RPC 没出门）', JSON.stringify({ after2, before2, s2: (s2 || '').slice(0, 160), applied: !!appliedEl, sel2, lr2 }));

    // ── [3] ⛔ 重载证：探测器存活＋面板仍开 ──
    const alive3 = await page.evaluate(() => window.__r245Alive === true);
    const panelOpen3 = !!(await page.$('[data-testid="settings-panel"]'));
    if (alive3 && panelOpen3) ok('[3] 换档全程⛔ 重载：探测器存活、面板仍开');
    else bad('[3] 页面被重载（或面板被 remount 关掉）', JSON.stringify({ alive3, panelOpen3 }));

    // ── [4] en→auto＝当屏翻回 zh-CN（桌面语义：无宿主语言可回落 ⇒ 缺省） ──
    await page.selectOption('[data-testid="set-language"]', 'auto');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="settings-panel"]');
      if (!el) return false;
      const has = el.textContent || '';
      return /设置与姿态/.test(has) && !/Settings & posture/.test(has);
    }, null, { timeout: 6000 }).catch(() => { });
    const s4 = await panelText(page);
    const lr4 = await localeReadout(page);
    const alive4 = await page.evaluate(() => window.__r245Alive === true);
    if (s4 && s4.includes('设置与姿态') && !s4.includes('Settings & posture') && lr4.meta === 'zh-cn' && lr4.lang === 'zh-cn' && alive4)
      ok('[4] en→auto＝当屏翻回中文（缺省档），meta/lang 跟回', JSON.stringify(lr4));
    else bad('[4] auto 没翻回中文', JSON.stringify({ s4: (s4 || '').slice(0, 160), lr4, alive4 }));

    // ── [5] 再来回：auto→en→zh-CN（四写全验） ──
    const pick = async (v, expectEn) => {
      await page.selectOption('[data-testid="set-language"]', v);
      await page.waitForFunction((en) => {
        const el = document.querySelector('[data-testid="settings-panel"]');
        if (!el) return false;
        const has = el.textContent || '';
        return en ? (/Settings & posture/.test(has) && !/设置与姿态/.test(has)) : (/设置与姿态/.test(has) && !/Settings & posture/.test(has));
      }, expectEn, { timeout: 6000 }).catch(() => { });
      const txt = await panelText(page);
      if (!txt) return false;
      return expectEn ? (/Settings & posture/.test(txt) && !/设置与姿态/.test(txt)) : (/设置与姿态/.test(txt) && !/Settings & posture/.test(txt));
    };
    const r5a = await pick('en', true);
    const r5b = await pick('zh-CN', false);
    const total5 = await updCalls(page);
    if (r5a && r5b && total5 >= 4) ok('[5] 再来回 auto→en→zh-CN：四写全当屏翻面', 'updateConfig 共 ' + total5 + ' 发');
    else bad('[5] 第二轮来回没翻面', JSON.stringify({ r5a, r5b, total5 }));

    // ── [6][7] 文档画布（doc.html）同翻＋纸不重铺 ──
    const pageDoc = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    pageDoc.on('pageerror', (e) => perr.push('doc:' + String(e).slice(0, 140)));
    pageDoc.on('response', (r) => { if (r.status() >= 400) net.push('doc:' + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(pageDoc, { seedId: 'r245doc' + Date.now(), tauri: true, docName: 'd/tp.djs', files: { 'd/tp.djs': JSON.stringify({ cells: [] }) } });
    await DH.bootDoc(pageDoc, PORT, { settle: 1200 });
    await pageDoc.evaluate(() => { window.__r245Paper = window.__sandboxPaper || null; });
    const paperBefore = await pageDoc.evaluate(() => !!window.__r245Paper);
    await openPanel(pageDoc);
    const s6a = await panelText(pageDoc);
    if (s6a && s6a.includes('设置与姿态') && !s6a.includes('Settings & posture')) ok('[6] 文档画布起手面板中文', String(s6a.length) + ' 字');
    else bad('[6] 文档画布起手面板不是中文', JSON.stringify((s6a || '').slice(0, 160)));
    await pageDoc.waitForSelector('[data-testid="set-language"]', { timeout: 6000 }).catch(() => { });
    await pageDoc.selectOption('[data-testid="set-language"]', 'en');
    await pageDoc.waitForFunction(() => { const el = document.querySelector('[data-testid="settings-panel"]'); return el && /Settings & posture/.test(el.textContent || ''); }, null, { timeout: 6000 }).catch(() => { });
    const s6b = await panelText(pageDoc);
    const paperSame = await pageDoc.evaluate(() => (window.__r245Paper == null) || (window.__sandboxPaper === window.__r245Paper));
    const docPanelOpen = !!(await pageDoc.$('[data-testid="settings-panel"]'));
    if (s6b && s6b.includes('Settings & posture') && docPanelOpen && paperSame)
      ok('[7] 文档画布同翻英文＋纸不重铺（identity 保持）', 'paper=' + (paperBefore ? '同一张' : 'null（防退化）'));
    else bad('[7] 文档画布没翻（或纸被重铺）', JSON.stringify({ s6b: (s6b || '').slice(0, 160), paperSame, docPanelOpen }));
    await pageDoc.close();

    // ── [8] 全程干净 ──
    const net4xx = net.filter((x) => !x.includes('favicon'));
    if (perr.length === 0 && net4xx.length === 0) ok('[8] 全程无 pageerror、无 4xx/5xx');
    else bad('[8] 有脏', 'perr=' + JSON.stringify(perr).slice(0, 240) + ' net=' + JSON.stringify(net4xx).slice(0, 160));
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 300));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log('\n== r245-locale-instant: PASS ' + pass + ' / FAIL ' + fail + ' ==');
  process.exit(fail ? 1 : 0);
})();
