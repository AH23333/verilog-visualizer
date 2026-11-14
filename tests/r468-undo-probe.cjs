#!/usr/bin/env node
'use strict';
// R468 undo 探针：隔离 r18[8] 的触发器——A) 无网格变更 纯加→撤→重做；B) 加→改网格→撤→重做。
const path = require('path');
const { spawn } = require('child_process');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let PORT = 1491;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(PORT)); } catch { }
const URL = `http://127.0.0.1:${PORT}/gates.html`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let server = null, pass = 0, fail = 0;
async function waitForServer(t = 60000) {
  const d = Date.now() + t;
  while (Date.now() < d) { try { const r = await fetch(URL); if (r.ok) return true; } catch {} await sleep(500); }
  return false;
}
const clickGate = (page, label) => UI.clickGate(page, label);
async function boot(page) {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.removeItem('verilog-viz-sandbox-files');
    localStorage.removeItem('verilog-viz-sandbox-active');
    localStorage.removeItem('verilog-viz-sandbox-gates');
    localStorage.removeItem('verilog-viz-sandbox-settings');
  });
  await page.reload({ waitUntil: 'networkidle' }); await sleep(2000);
  await UI.newSandboxFile(page);
}
async function main() {
  server = spawn(process.execPath, [path.join(PROJECT_ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: PROJECT_ROOT, stdio: 'pipe' });
  if (!(await waitForServer())) throw new Error('vite not up');
  const browser = await PLAYWRIGHT.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 100)));
  await boot(page);
  await page.waitForFunction(() => !!(window).__sandboxPaper && !!(window).__sandboxPaper.model, null, { timeout: 20000 });
  const count = () => page.evaluate(() => window.__sandboxPaper.model.getCells().filter(c => !c.isLink()).length);
  const wires = () => page.evaluate(() => window.__sandboxPaper.model.getCells().filter(c => c.isLink()).length);
  const hist = () => page.evaluate(() => { const w = window.__sandboxHistory; return w ? JSON.stringify(w()) : 'n/a'; });

  // A) 纯加→撤→重做（无网格变更）
  await clickGate(page, 'Or'); await sleep(600);
  const a1 = await count();
  await page.keyboard.press('Control+z'); await sleep(700);
  const a2 = await count();
  await page.keyboard.press('Control+Shift+z'); await sleep(700);
  const a3 = await count();
  console.log(`A(无网格变更): ${a1}→${a2}→${a3}  线数=${await wires()}  hist=${await hist()}`);
  (a2 === a1 - 1 && a3 === a1) ? pass++ : fail++;

  // B) 加→改网格→撤→重做
  await page.keyboard.press('Control+z'); await sleep(400);
  const b1 = await count();
  await UI.setSandboxPref(page, 'gridSize', 32); await sleep(500);
  await clickGate(page, 'And'); await sleep(600);
  const b2 = await count();
  await page.keyboard.press('Control+z'); await sleep(700);
  const b3 = await count();
  await page.keyboard.press('Control+Shift+z'); await sleep(700);
  const b4 = await count();
  console.log(`B(加→改网格→撤→重做): ${b2}→${b3}→${b4}  hist=${await hist()}`);
  (b3 === b2 - 1 && b4 === b2) ? pass++ : fail++;
  console.log('pageerrors:', JSON.stringify(errors.slice(0, 3)), `\nRESULT: ${pass} pass, ${fail} fail`);

  // C) 既有部件再加→撤→重做（仿 r18 闸 [8]：画布上先有一颗）
  await clickGate(page, 'Or'); await sleep(600);
  const c1 = await count();
  await clickGate(page, 'And'); await sleep(600);
  const c2 = await count();
  await page.keyboard.press('Control+z'); await sleep(700);
  const c3 = await count();
  await page.keyboard.press('Control+Shift+z'); await sleep(700);
  const c4 = await count();
  console.log(`C(既有${c1}颗→加→撤→重做): ${c2}→${c3}→${c4}  ${c3 === c2 - 1 && c4 === c2 ? 'PASS' : 'FAIL'}`);
  (c3 === c2 - 1 && c4 === c2) ? pass++ : fail++;
  console.log(`FINAL: ${pass} pass, ${fail} fail`);
  await browser.close();
}
main().catch((e) => { console.error('FATAL', String(e).slice(0, 200)); process.exitCode = 1; }).finally(() => { try { server?.kill('SIGKILL'); } catch {} process.exit(fail > 0 ? 1 : 0); });
