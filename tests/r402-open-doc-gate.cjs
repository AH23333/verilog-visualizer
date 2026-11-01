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
    // W3／R409·#31：Home「初始化 .vv 骨架」活证——按钮在场（fake status 报 projectRoot 而
    // 无 noProjectChosen ⇒ 放行档）＋点击后 initProject rpc 真发到宿主边界（deskReadout 记账）＋
    // 回包 receipt 驱动「.vv 骨架已就绪」上屏（data-home-init-note）。⚠ 物化真语义（幂等写盘
    // ＋快照网）的真值归 cargo file_op_tests 两案；本闸只钉 UI 线到宿主边界这一段（假绿闸教训：
    // 断言对象必须真发生——这里真发生的是那发 rpc 和那条上屏）。
    await page.click('[data-home-init]');
    let initCall7 = null;
    for (let i7 = 0; i7 < 40 && !initCall7; i7++) {
      const ro7 = await DESK.deskReadout(page);
      initCall7 = ro7.calls.find((c) => c.method === 'initProject') || null;
      if (!initCall7) await sleep(250);
    }
    const initNote7 = await waitUntil(page, () => { const el = document.querySelector('[data-home-init-note]'); return !!el && /已就绪/.test(el.textContent || ''); }, { timeout: 8000 });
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
    // R407／W3 步⑤：统一树可绑域行右键「固化自动绑定」活证——菜单项在场＋rpc 真发到宿主边界
    // （deskReadout 记账 args.doc）＋回包 receipt 驱动注行（data-workbench-op-note·「已固化 N 条」
    // 喂脚本清单 matDone）。⚠ 物化真语义（写目录表＋bindingsChanged 广播）的真值归 cargo
    // materialize_tests（有固化⇒广播一次那格）；本闸只钉 UI 线到宿主边界这一段（假绿闸教训：
    // 断言对象必须真发生——这里真发生的是那发 rpc 和那条注行）。
    await page.evaluate(() => { window.__vvDesk.matDone = ['alu → alu.djs']; });
    const rowMat6 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
    await rowMat6.waitFor({ timeout: 8000 });
    // bbox 有界重试：行可见判过之后 boundingBox() 重查的那一瞬可能撞上树刷新的重渲染（节点换替）
    // ——null 只是赛跑的影子，⛔ 行真没了。300ms×6 次仍拿不到才算真败（右键坐标本来就要求行在场）。
    let bbMat6 = await rowMat6.boundingBox();
    for (let r6 = 0; r6 < 6 && !bbMat6; r6++) { await sleep(300); bbMat6 = await rowMat6.boundingBox(); }
    await page.mouse.click(bbMat6.x + bbMat6.width / 2, bbMat6.y + bbMat6.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-materialize"]', { timeout: 8000 });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-materialize"]');
    let matCall6 = null;
    for (let i6 = 0; i6 < 40 && !matCall6; i6++) {
      const ro6 = await DESK.deskReadout(page);
      matCall6 = ro6.calls.find((c) => c.method === 'materializeBindings') || null;
      if (!matCall6) await sleep(250);
    }
    const noteShown6 = await waitUntil(page, () => { const el = document.querySelector('[data-workbench-op-note]'); return !!el && /已固化/.test(el.textContent || ''); }, { timeout: 8000 });
    let pass = 0; let fail = 0;
    const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + ' :: ' + why); } };
    hard('[1] 双击开格真开出来（dv>0・tab 有 demo.djs）', dump.dv > 0 && dump.bodyHasDemo, JSON.stringify(dump).slice(0, 160));
    hard('[2] 无 ErrorBoundary 现形（SandboxCanvas 门闸活证）', !dump.crash, 'crash=true：' + dump.text.slice(0, 100));
    hard('[3] 画布真长出（svg 聚合≥10・joint 纸在场）', dump.svg >= 10 && dump.docStage, 'svg=' + dump.svg + ' docStage=' + dump.docStage);
    hard('[4] 零 pageerror', perr.length === 0, perr.slice(0, 2).join(' ;; '));
    hard('[5] 节头新建文件夹：createFolder 被宿主应答（W2 活证）', !!folderCall5, '40 拍没等到 createFolder 调用');
    hard('[6] 统一树右键「固化自动绑定」：materializeBindings 真发到宿主＋注行上屏（W3 活证）', !!matCall6 && matCall6.args && matCall6.args.doc === 'demo.djs' && noteShown6, 'call=' + JSON.stringify(matCall6).slice(0, 90) + ' note=' + noteShown6);
    hard('[7] Home「初始化 .vv 骨架」：initProject 真发到宿主＋幂等报告上屏（W3／R409 活证）', !!initCall7 && initNote7, 'call=' + JSON.stringify(initCall7).slice(0, 90) + ' note=' + initNote7);
    console.log(pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail === 0 ? 0 : 1);
  } catch (e) { console.log('  FAIL 闸炸 ::', String(e).slice(0, 160)); process.exitCode = 1; } finally { await browser.close().catch(() => {}); server.kill('SIGTERM'); }
})();
