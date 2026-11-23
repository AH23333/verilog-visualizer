// AI 面板 key/URL/模型腿 headless 活证（假宿主 agent 段补装后的首验）
const path = require('path');
const { spawn } = require('child_process');
const ROOT = 'D:/Visual Studio Code/Something/verilog-visualizer';
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require(path.join(ROOT, 'tests/_dochost.cjs'));
const DESK = require(path.join(ROOT, 'tests/_deskhost.cjs'));
const UI = require(path.join(ROOT, 'tests/_ui.cjs'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1700;
const APP_URL = `http://localhost:${PORT}/app.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const ok = (n, e) => { pass++; console.log('  PASS ' + n + (e ? ' — ' + String(e).slice(0, 120) : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL ' + n + ' — ' + String(e).slice(0, 240)); };
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 60000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 160)));
  try {
    await DH.installFakeHost(page, { seedId: 'ai1' + Date.now(), tauri: true, status: { projectRoot: 'D:\\ai' }, files: { 'top.v': 'module top; endmodule\n' } });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2600);
    const sel = '[data-workbench-ai-backend]';
    ok('[1] 后端下拉 enabled＋四选项', await page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.disabled && el.options.length >= 4; }, sel));
    console.log('  [2] 切 claude');
    await page.selectOption(sel, 'claude');
    await sleep(2600);
    ok('[3] claude 态：密钥框长出', !!(await page.$('[data-workbench-ai-apikey]')));
    ok('[4] claude 态：网关框长出', !!(await page.$('[data-workbench-ai-baseurl]')));
    ok('[5] claude 态：模型框解禁', await page.evaluate(() => { const el = document.querySelector('[data-workbench-ai-model]'); return !!el && !el.disabled; }));
    console.log('  [6] 填 key＋URL＋model 各一发');
    await page.fill('[data-workbench-ai-apikey]', 'sk-ant-test');
    await page.keyboard.press('Enter'); await sleep(2200);
    await page.fill('[data-workbench-ai-baseurl]', 'https://gw.example/v1');
    await page.locator('[data-workbench-ai-baseurl]').blur(); await sleep(2200);
    await page.fill('[data-workbench-ai-model]', 'claude-sonnet-4');
    await page.keyboard.press('Enter'); await sleep(2200);
    const ro = await DESK.deskReadout(page);
    const cfgs = (ro.agentConfigs || ro.calls.filter((c) => c.method === 'agentConfig')).map((c) => c.args || c);
    ok('[7] agentConfig 三发真到边界', cfgs.length >= 3, JSON.stringify(cfgs).slice(0, 220));
    ok('[8] 回读面：清除钮在场（apiKeyPresent 翻真）', !!(await page.$('[data-workbench-ai-apikey-clear]')));
    const urlVal = await page.inputValue('[data-workbench-ai-baseurl]');
    ok('[9] URL 回显（readout baseUrl）', urlVal === 'https://gw.example/v1', urlVal);
    console.log('  [10] 点清除 key');
    await (await page.$('[data-workbench-ai-apikey-clear]')).click();
    await sleep(2400);
    ok('[11] 清除后钮收起（apiKeyPresent 翻假）', !(await page.$('[data-workbench-ai-apikey-clear]')));
    console.log('  [12] 切回 mock：key/URL 行收起');
    await page.selectOption(sel, 'mock');
    await sleep(2600);
    ok('[13] mock 态：key/URL 行收起', !(await page.$('[data-workbench-ai-apikey]')) && !(await page.$('[data-workbench-ai-baseurl]')));
    ok('[14] 全程零 pageerror', perr.length === 0, perr.slice(0, 2).join(' | '));
    console.log(`== ai-panel-live: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FATAL ::', String(e).slice(0, 200)); process.exitCode = 1; } finally { await browser.close().catch(() => { }); server.kill('SIGTERM'); }
})();
