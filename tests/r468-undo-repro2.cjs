#!/usr/bin/env node
'use strict';
// R468 undo 复现②：完全复刻 r18 [4] 建 MYGATE→放置→[7b]网格32→复位16→[8]加Or→撤→重做，逐步读 hist。
const path = require('path');
const { spawn } = require('child_process');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let PORT = 1495;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(PORT)); } catch { }
const URL = `http://127.0.0.1:${PORT}/gates.html`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let server = null;
async function waitForServer(t = 60000) {
  const d = Date.now() + t;
  while (Date.now() < d) { try { const r = await fetch(URL); if (r.ok) return true; } catch {} await sleep(500); }
  return false;
}
async function main() {
  server = spawn(process.execPath, [path.join(PROJECT_ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: PROJECT_ROOT, stdio: 'pipe' });
  if (!(await waitForServer())) throw new Error('vite not up');
  const browser = await PLAYWRIGHT.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 100)));
  await page.goto(URL, { waitUntil: 'load', timeout: 45000 }).catch(() => {}); // R468：忙机 networkidle 永不落定——load＋paper 守卫才是就绪真信号
  await sleep(1500);   // load 事件先于模块全量执行完成——给 React 挂载留出余量再碰 localStorage
  await page.evaluate(() => {
    ['verilog-viz-sandbox-files', 'verilog-viz-sandbox-active', 'verilog-viz-sandbox-gates', 'verilog-viz-sandbox-settings'].forEach((k) => localStorage.removeItem(k));
  });
  await page.reload({ waitUntil: 'load' }).catch(() => {}); await sleep(2500);
  await UI.newSandboxFile(page);
  await page.waitForFunction(() => !!(window).__sandboxPaper && !!(window).__sandboxPaper.model, null, { timeout: 20000 });
  const count = () => page.evaluate(() => window.__sandboxPaper.model.getCells().filter(c => !c.isLink()).length);
  const hist = async (tag) => { const h = await page.evaluate(() => window.__sandboxHistory ? window.__sandboxHistory() : null); console.log(`    hist@${tag}: ${JSON.stringify(h)}`); return h; };
  const clickGate = (page, label) => UI.clickGate(page, label);

  // === 复刻 [4]：Input→And→Output 接线 → 存 MYGATE → 新档 → 放置 ===
  await clickGate(page, 'Input'); await clickGate(page, 'And'); await clickGate(page, 'Output');
  await sleep(400);
  await page.evaluate(() => {
    const p = window.__sandboxPaper, dj = window.digitaljs;
    const inp = p.model.getCells().find(c => c.get('type') === 'Input');
    const and = p.model.getCells().find(c => c.get('type') === 'And');
    const out = p.model.getCells().find(c => c.get('type') === 'Output');
    inp.set('position', { x: 120, y: 200 }); inp.set('net', 'A');
    and.set('position', { x: 320, y: 200 });
    out.set('position', { x: 540, y: 200 }); out.set('net', 'Y');
    const inPort = and.getPorts().filter(x => x.group === 'in')[0].id;
    p.model.addCell(new dj.cells.Wire({ source: { id: inp.id, port: 'out' }, target: { id: and.id, port: inPort }, signal: 'x' }));
    p.model.addCell(new dj.cells.Wire({ source: { id: and.id, port: 'out' }, target: { id: out.id, port: 'in' }, signal: 'x' }));
  });
  await sleep(600);
  await page.locator('[data-testid="save-as-gate"]').click(); await sleep(500);
  await page.fill('input[data-testid="gate-name-input"]', 'MYGATE'); await sleep(200);
  await page.keyboard.press('Enter'); await sleep(900);
  const gateCount = await page.evaluate(() => window.__sandboxGates.list().length);
  console.log('    MYGATE 已存:', gateCount);
  await UI.newSandboxFile(page); await sleep(800);
  await page.evaluate(() => { const g = window.__sandboxGates.list()[0]; if (g) window.__sandboxGates.place(g.id); });
  await sleep(900);
  await hist('placed-MYGATE');

  // === 复刻 [7b]→复位：网格 32 → 16 ===
  await UI.setSandboxPref(page, 'gridSize', 32); await sleep(400);
  await hist('grid32');
  await UI.setSandboxPref(page, 'gridSize', 16); await sleep(400);
  await hist('grid16');

  // === [8]：加 Or → 撤 → 重做 ===
  await clickGate(page, 'Or'); await sleep(600);
  const n1 = await count(); await hist('added');
  await page.keyboard.press('Control+z'); await sleep(700);
  const n2 = await count(); await hist('undo');
  // diff：栈帧1（加 Or 前的 MYGATE 快照）vs 栈帧2（undo 漂移帧）
  const diff = await page.evaluate(() => {
    const h = window.__sandboxHistory;
    const a = h(1), b = h(2);
    if (!a || !b) return 'frames missing';
    const A = JSON.parse(a), B = JSON.parse(b);
    const rows = [];
    const n = Math.max(A.cells.length, B.cells.length);
    for (let i = 0; i < n; i++) {
      const ca = A.cells[i], cb = B.cells[i];
      const ja = JSON.stringify(ca), jb = JSON.stringify(cb);
      if (ja !== jb) {
        // 找出第一处差异键
        const keys = new Set([...Object.keys(ca || {}), ...Object.keys(cb || {})]);
        for (const k of keys) {
          const va = JSON.stringify(ca?.[k]), vb = JSON.stringify(cb?.[k]);
          if (va !== vb) rows.push(`cell[${i}](${ca?.type}/${ca?.celltype || ''}) key=${k}: ${String(va).slice(0, 60)} -> ${String(vb).slice(0, 60)}`);
        }
      }
    }
    if (!rows.length) rows.push('cells identical, top-level diff: ' + (a === b ? 'none' : 'check wires'));
    // 深挖 Subcircuit 的 subcircuitGraph 内层
    const sc = A.cells.find((x) => x.type === 'Subcircuit');
    const scB = B.cells.find((x) => x.type === 'Subcircuit');
    if (sc && scB && sc.subcircuitGraph && scB.subcircuitGraph) {
      const IA = sc.subcircuitGraph.cells || [], IB = scB.subcircuitGraph.cells || [];
      for (let i = 0; i < Math.max(IA.length, IB.length); i++) {
        const ja = JSON.stringify(IA[i]), jb = JSON.stringify(IB[i]);
        if (ja !== jb) {
          const keys = new Set([...Object.keys(IA[i] || {}), ...Object.keys(IB[i] || {})]);
          for (const k of keys) {
            const va = JSON.stringify(IA[i]?.[k]), vb = JSON.stringify(IB[i]?.[k]);
            if (va !== vb) rows.push(`inner[${i}](${IA[i]?.type} id=${String(IA[i]?.id).slice(0, 8)}) key=${k}: ${String(va).slice(0, 80)} -> ${String(vb).slice(0, 80)}`);
          }
          if (IA[i]?.type !== IB[i]?.type) rows.push(`inner[${i}] type differs: ${IA[i]?.type} vs ${IB[i]?.type}`);
        }
      }
    }
    return rows.join('\n    ');
  });
  console.log('    diff(帧1 vs 帧2):\n    ' + diff);
  await page.keyboard.press('Control+Shift+z'); await sleep(700);
  const n3 = await count(); await hist('redo');
  console.log(`    部件数：${n1}→${n2}→${n3}  ${n2 === n1 - 1 && n3 === n1 ? 'PASS' : 'FAIL'}`);
  console.log('pageerrors:', JSON.stringify(errors.slice(0, 3)));
  await browser.close();
}
main().catch((e) => { console.error('FATAL', String(e).slice(0, 300)); process.exitCode = 1; }).finally(() => { try { server?.kill('SIGKILL'); } catch {} process.exit(0); });
