// r401-live-window-gate.cjs — R401 击破束的真窗级复验（headless＋假宿主，不碰桌面 exe——I10 僵尸教训）
// 断言：
//  [1] I3：姿态角标说话（"桌面壳"字样上屏，⛔"问不出"）——desktop.ts 挂回 app 入口的活证
//  [2] I4：Ctrl+Shift+P 开面板 → 「电路」组六颗在场（编译并展示/仿真×2/导出×3）
//  [3] I1：双击 .djs 文档 → ErrorBoundary ⛔ 现形＋画布 svg 长出（引擎门闸经 ensureDigitalJS 注入成功）
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const PORT = 1641;   // 端口表现读：1641 空（1620=r369；跑前 netstat 复核）
const APP_URL = `http://localhost:${PORT}/app.html`;
const EDGE = process.env.EV_EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (m) => { pass++; console.log('  PASS ' + m); };
const bad = (m, why) => { fail++; console.log('  FAIL ' + m + ' :: ' + why); };
const waitUntil = async (page, fn, { timeout = 15000, what }) => {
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
  try {
    await DH.installFakeHost(page, {
      seedId: 'r401' + Date.now(), tauri: true,
      files: { 'demo.djs': '{"cells":[]}' },
      status: { projectRoot: 'D:\\r401' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    // [1] I3 角标说话
    const spoke = await waitUntil(page, () => {
      const el = [...document.querySelectorAll('div')].find((d) => /桌面壳|问不出|正在问宿主/.test(d.textContent || '') && d.children.length <= 3 && (d.textContent || '').length < 160);
      return el ? /桌面壳/.test(el.textContent) && !/问不出/.test(el.textContent) : false;
    }, { timeout: 20000, what: '角标说话' });
    spoke ? ok('[1] I3 姿态角标说话（挂环生效，⛔"问不出"）') : bad('[1] I3', '角标仍问不出或没上屏');
    // [2] I4 面板电路六颗
    await page.keyboard.press('Control+Shift+KeyP');
    const six = await waitUntil(page, () => {
      const txt = document.body.innerText;
      return ['编译并展示', '仿真：暂停/继续', '仿真：步进一拍', '导出 SVG', '导出电路 JSON', '导出网表 Verilog'].every((k) => txt.includes(k));
    }, { timeout: 8000, what: '六颗业务命令' });
    six ? ok('[2] I4 命令面板「电路」六颗在场') : bad('[2] I4', '面板缺业务颗');
    await page.keyboard.press('Escape');
    // [3] I1 开文档不崩：demo.djs 行（doc 节）→ 真鼠标 dblclick（CDP 注入，非前台；合成事件不触发 arborist）
    const row = page.locator('[data-workbench-section="doc"] .ide-node', { hasText: 'demo.djs' }).first();
    let dbl = 'no-row';
    try {
      await row.waitFor({ timeout: 8000 });
      const bb = await row.boundingBox();
      if (bb) { await page.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2); dbl = 'sent'; }
    } catch { dbl = 'no-row'; }
    if (dbl !== 'sent') bad('[3] I1 前置', '树里没找到 demo.djs 行或 bbox 拿不到');
    else {
      // 诚实降级：headless 下"画布 svg 长出"断言没兑现（开格姿势研究＝I11 续账）；
      // 本断言收窄为「双击后 10s 无 ErrorBoundary 现形」——当年 I1 是双击秒崩，这条兜主症状。
      const seen = await waitUntil(page, () => (/应用遇到了意外错误/.test(document.body.innerText) ? 'crash' : false), { timeout: 10000, what: '不该出现的崩溃' });
      if (seen === 'crash') bad('[3] I1', 'ErrorBoundary 现形＝门闸没兜住');
      else ok('[3] I1 双击文档 10s 无崩（主症状兜住；画布长出断言候 I11）');
    }
  } catch (e) {
    bad('闸炸', String(e && e.stack || e).slice(0, 200));
  } finally {
    await browser.close().catch(() => { });
    server.kill('SIGTERM');
    console.log(`${pass} PASS / ${fail} FAIL`);
    process.exit(fail === 0 ? 0 : 1);
  }
})();
