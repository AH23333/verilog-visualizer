// r401-live-window-gate.cjs — R401 击破束的真窗级复验（headless＋假宿主，不碰桌面 exe——I10 僵尸教训）
// 断言：
//  [1] I3：姿态角标说话（"桌面壳"字样上屏，⛔"问不出"）——desktop.ts 挂回 app 入口的活证
//  [2] I4：Ctrl+Shift+P 开面板 → 「电路」组六颗在场（编译并展示/仿真×2/导出×3）
//  [3] I1：双击 .djs 文档 → ErrorBoundary ⛔ 现形＋画布 svg 长出（引擎门闸经 ensureDigitalJS 注入成功）
const path = require('path');
// 通用形态骨架（可跨仓适配）：
//  headless Edge + vite dev server + 假宿主(_dochost/_deskhost) 真页面装载，三断言形态：
//   [1] 常驻状态读数断言「真说话」⛔失败谎报文案；[2] 面板/菜单颗数在场；
//   [3] 崩溃主症状＝操作后 N 秒无崩——树行开格类交互必须用 page.mouse.dblclick 
//       （boundingBox 中心 CDP 注入），合成 dblclick 事件不触发 arborist 语义。
//  参考本仓先例 tests/r369*.cjs 与本文件；端口跑前 netstat 现读选空闲。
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
// R403 重排：先开格（后段面板的 cmdk overlay 会残留挡双击）再验面板。
    // [3] I1 已移交 r402-open-doc-gate（本闸面板前置会挡双击——分工：r401 管角标/面板，r402 专管开格链）。
    // [2] I4 面板电路六颗
    await page.keyboard.press('Control+Shift+KeyP');
    const six = await waitUntil(page, () => {
      const txt = document.body.innerText;
      return ['编译并展示', '仿真：暂停/继续', '仿真：步进一拍', '导出 SVG', '导出电路 JSON', '导出网表 Verilog'].every((k) => txt.includes(k));
    }, { timeout: 8000, what: '六颗业务命令' });
    six ? ok('[2] I4 命令面板「电路」六颗在场') : bad('[2] I4', '面板缺业务颗');
    await page.keyboard.press('Escape');
  } catch (e) {
    bad('闸炸', String(e && e.stack || e).slice(0, 200));
  } finally {
    await browser.close().catch(() => { });
    server.kill('SIGTERM');
    console.log(`${pass} PASS / ${fail} FAIL`);
    process.exit(fail === 0 ? 0 : 1);
  }
})();
