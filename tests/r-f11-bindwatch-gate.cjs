// r-f11-bindwatch-gate：U2/F11 绑定完整性三处出声活闸（真页面・假宿主・headless）
// 场景＝w11 实锤对表：top.v 有 sub_a（同名部件存在未录＝auto）＋ alu（连部件都没有＝hard）。
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const UI = require('./_ui.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1663;
const APP_URL = `http://localhost:${PORT}/app.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name + (extra ? ' :: ' + extra : '')); } else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); } };
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 60000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 150)));
  const waitPick = async (ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.$('[data-quick-pick]')) return true; await sleep(250); } return false; };
  try {
    await DH.installFakeHost(page, {
      seedId: 'f11' + Date.now(), tauri: true, status: { projectRoot: 'D:\\f11' },
      files: {
        'top.v': 'module top(input w);\n sub_a a1(w);\n alu u1(w);\nendmodule\n',
        'sub_a.v': 'module sub_a(output w);\nendmodule\n',
      },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2500);
    console.log('[1] 树行徽标长出（装载即扫——⛔ 等用户点开文件）');
    let badge = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) { badge = await page.$('[data-vv-bindwarn]'); if (badge) break; await sleep(300); }
    ok('[1] top.v 行 ⚠ 徽标在场', !!badge, badge ? await badge.getAttribute('data-vv-bindwarn') : '没长出');
    ok('[1b] 徽标＝hard 桶（alu 连部件都没有）', !!badge && (await badge.getAttribute('data-vv-bindwarn')) === 'hard');
    const tip = badge ? await badge.getAttribute('title') : '';
    ok('[1c] tooltip 指路「部件绑定…」', /部件绑定/.test(tip || ''), (tip || '').slice(0, 60));
    console.log('[2] 问题面板落行');
    const prob = await page.$('[data-workbench-status-problems]');
    if (prob) await prob.click();
    await sleep(1200);
    const brow = await page.$('[data-workbench-panel-row-bind]');
    ok('[2] 面板长出 bind 源族行', !!brow);
    if (brow) {
      const txt = await brow.evaluate((el) => (el.textContent || '').replace(/\s+/g, ' ').slice(0, 120));
      ok('[2b] 行文案说得出未绑数', /1/.test(txt), txt);
      ok('[2c] 行可点（cursor≠default）', await brow.evaluate((el) => getComputedStyle(el).cursor !== 'default'));
    }
    console.log('[3] 点 bind 行开那颗档');
    if (brow) { await brow.click(); await sleep(1500); }
    ok('[3] top.v tab 长出', await page.evaluate(() => document.body.innerText.includes('top.v')));
    console.log('[4] 写全绑定配置：auto 落表・hard ⛔ 被瞎写');
    const row = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'top.v' }).first();
    const rb = await row.boundingBox();
    await page.mouse.click(rb.x + 40, rb.y + rb.height / 2, { button: 'right' });
    await sleep(700);
    const cw = await page.$('[data-vv-item="explorer-complete-bindings"]');
    ok('[4] 右键「写全绑定配置」在场', !!cw);
    if (cw) await cw.click();
    let setCall = null;
    for (let i = 0; i < 40 && !setCall; i++) {
      const ro = await DESK.deskReadout(page);
      setCall = ro.calls.find((c) => c.method === 'setDocBindings') || null;
      if (!setCall) await sleep(250);
    }
    ok('[4b] setDocBindings 真发到宿主边界（sub_a 落表）', !!setCall, setCall ? JSON.stringify(setCall.args).slice(0, 80) : '没发');
    await sleep(2500);
    const badge2 = await page.$('[data-vv-bindwarn]');
    ok('[4c] 写全后徽标仍在（hard 桶⛔ 被顺手清——没部件可写）', !!badge2 && (await badge2.getAttribute('data-vv-bindwarn')) === 'hard');
    console.log('[5] 卫生');
    ok('[5] 全程零 pageerror', perr.length === 0, perr.slice(0, 2).join(' | '));
    console.log(`== r-f11-bindwatch: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FATAL ::', String(e).slice(0, 200)); process.exitCode = 1; } finally { await browser.close().catch(() => { }); server.kill('SIGTERM'); }
})();
