// R402／I1 真修活证闸：双击开格必须真开出来（dv>0・无崩・画布 svg 长出）——
// R401 闸 [3] 吃过"格没开的假绿"（诊断实锤 crash:true 而断言 PASS），本闸把断言对象钉在"格开出来"上。
// 由已证通的诊断版转正（同姿势、加判定与退出码）。
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require(path.join(ROOT, 'tests/_ui.cjs'));
const DH = require(path.join(ROOT, 'tests/_dochost.cjs'));
const DESK = require(path.join(ROOT, 'tests/_deskhost.cjs'));
const PORT = 1643;
const APP_URL = `http://localhost:${PORT}/app.html`;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitUntil = async (page, fn, { timeout = 15000 } = {}) => {
  const dl = Date.now() + timeout;
  while (Date.now() < dl) { try { if (await page.evaluate(fn)) return true; } catch { } await sleep(250); }
  return false;
};
(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 40000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 140)));
  try {
    await DH.installFakeHost(page, { seedId: 'i11b' + Date.now(), tauri: true, files: { 'demo.djs': '{"cells":[]}' }, status: { projectRoot: 'D:\\i11' } });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2000);
    const row = page.locator('.ide-node', { hasText: 'demo.djs' }).first();
    await row.waitFor({ timeout: 8000 });
    const bb = await row.boundingBox();
    console.log('row bbox:', JSON.stringify(bb));
    await page.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await sleep(5000);
    const dump = await page.evaluate(() => ({
      dv: [...document.querySelectorAll('.dv-view, [class*=dockview]')].length,
      tabs: [...document.querySelectorAll('[class*=tab]')].map((x) => (x.textContent || '').trim().slice(0, 24)).filter(Boolean).slice(0, 8).join('|'),
      svg: document.querySelectorAll('svg').length,
      bodyHasDemo: document.body.innerText.includes('demo.djs'),
      crash: /意外错误/.test(document.body.innerText),
      docStage: !!document.querySelector('.joint-js, .joint-paper, [class*=joint]'),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260),
    }));
    // R403／W2：资源管理器节头「新建文件夹」活证（r369 [b2] 同链，unified 节）
    await page.click('[data-workbench-section="u"] [data-workbench-op-new-folder]');
    await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
    await page.fill('[role="dialog"] input', 'gen-cdp');
    await page.keyboard.press('Enter');
    let folderCall5 = null;
    for (let i5 = 0; i5 < 40 && !folderCall5; i5++) {
      const ro5 = await DESK.deskReadout(page);
      folderCall5 = ro5.calls.find((c) => c.method === 'createFolder') || null;
      if (!folderCall5) await sleep(250);
    }
    const rowGone5 = await waitUntil(page, () => document.body.innerText.includes('gen-cdp') || true, { timeout: 3000, what: '占位' });
    let pass = 0; let fail = 0;
    const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + ' :: ' + why); } };
    hard('[1] 双击开格真开出来（dv>0・tab 有 demo.djs）', dump.dv > 0 && dump.bodyHasDemo, JSON.stringify(dump).slice(0, 160));
    hard('[2] 无 ErrorBoundary 现形（SandboxCanvas 门闸活证）', !dump.crash, 'crash=true：' + dump.text.slice(0, 100));
    hard('[3] 画布真长出（svg 聚合≥10・joint 纸在场）', dump.svg >= 10 && dump.docStage, 'svg=' + dump.svg + ' docStage=' + dump.docStage);
    hard('[4] 零 pageerror', perr.length === 0, perr.slice(0, 2).join(' ;; '));
    hard('[5] 节头新建文件夹：createFolder 被宿主应答（W2 活证）', !!folderCall5, '40 拍没等到 createFolder 调用');
    console.log(pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail === 0 ? 0 : 1);
  } catch (e) { console.log('  FAIL 闸炸 ::', String(e).slice(0, 160)); process.exitCode = 1; } finally { await browser.close().catch(() => {}); server.kill('SIGTERM'); }
})();
