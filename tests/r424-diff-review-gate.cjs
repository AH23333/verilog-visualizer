// Agent 地基线·批②第一块 闸门：**逐块 diff 审阅**（file_edit 事件→分块卡→丢弃这块/全部丢弃→写回盘）。
//
// 为什么要有这颗：「丢弃」是会**真写盘**的动作（writeTextFile 反向合成），不是视觉标记——
// 「按钮在不在场、按下去盘文到底是不是那一块的原形、现文不符时它有没有守住⛔盖新」这半颗
// 只有真点真读盘才证得到（纯逻辑层已由 vitest diffReview.test.ts 钉死，本闸量「事件到屏到手到盘」）。
//
//  [1] push file_edit（old/content）⇒ [data-vv-diff-review] 卡在场、块数对、每块一颗「丢弃这块」
//  [2] 点第一块的「丢弃这块」⇒ 盘文＝该块回原形（其余块保留改后形状）＋该块标「已丢弃」
//  [3] 再点「全部丢弃」⇒ 盘文＝old 原文＋「已全部丢弃」标
//  [4] 现文不符：push b.v 的 file_edit 后经 RPC 把 b.v 改出第三态 ⇒ 点丢弃⇒卡内错误行「又被改过」且盘文不动
//  [5] 全新文件（old=''）⇒「丢弃这份新文件」走 deletePath——档从盘上消失
//  [6] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
// 浏览器解析走 channel（r422 同款——硬编绝对路径在这台机被实锤踩空过一次）
const PORT = 1583;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

const OLD_A = 'module a;\n  wire x;\n  wire y;\nendmodule\n';
const NEW_A = 'module a;\n  wire x2;\n  wire y;\n  wire z;\nendmodule\n';
// hunk0（edit）：'  wire x;\n' → '  wire x2;\n'；hunk1（add）：'  wire z;\n'
const REVERTED_H0 = 'module a;\n  wire x;\n  wire y;\n  wire z;\nendmodule\n';

(async () => {
  let server = null, browser = null;
  const perr = [], net = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await new Promise((r) => setTimeout(r, 500)); }
    browser = await PW.chromium.launch({ channel: 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text() || '')) perr.push('[console] ' + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(page, { seedId: 'r424' + Date.now(), tauri: true, files: { 'a.v': OLD_A, 'b.v': 'module b;\nendmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });

    const pushAgent = (ev) => page.evaluate((e) => window.__vvHost.pushAgentEvent(e), ev);
    const readDisk = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('vv-fake-fs') || '{}'); } catch { return {}; } });
    const rpc = (method, args) => page.evaluate(({ method, args }) => window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id: 'r424-' + method, method, args }) }), { method, args });

    // ── 发一句话让 AIPanel 的 run 轮挂住（假宿主 agentRun 接受不回 done——见 _dochost 注） ──
    await page.waitForSelector('[data-workbench-ai-panel] textarea', { timeout: 15000 });
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-ai-panel] textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'please edit a.v');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || '')).click();
    });
    await page.waitForFunction(() => window.__vvHost.hist.agentRuns.length > 0, { timeout: 8000 });
    const sid = await page.evaluate(() => window.__vvHost.hist.agentRuns[0].sessionId);

    // ── [1] file_edit 事件 ⇒ 逐块审阅卡在场（两块：edit＋add）＋每块一颗丢弃钮 ──
    await pushAgent({ sessionId: sid, type: 'file_edit', path: 'a.v', old: OLD_A, content: NEW_A });
    // 事后悔的另一半：AI **已经**把 NEW_A 写盘了（事件只是告知）——闸经 RPC 把写后状态落上
    // （⛔ 拿初始 OLD 当现场＝「丢弃」撞上现文不符诚实闸，r424 初跑实测踩空）。
    await rpc('writeTextFile', { path: 'a.v', content: NEW_A, overwrite: true });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-diff-review]'), { timeout: 6000 }).catch(() => { });
    const s1 = await page.evaluate(() => ({
      card: !!document.querySelector('[data-vv-diff-review]'),
      hunks: document.querySelectorAll('[data-vv-review-hunk]').length,
      discardBtns: document.querySelectorAll('[data-vv-review-discard]').length,
      hasAll: !!document.querySelector('[data-vv-review-discard-all]'),
    }));
    if (s1.card && s1.hunks === 2 && s1.discardBtns === 2 && s1.hasAll) ok('[1] 事件⇒分块卡在场（2 块＋2 钮＋全弃钮）'); else bad('[1] 事件⇒分块卡在场', JSON.stringify(s1));

    // ── [2] 点第一块「丢弃这块」⇒ 盘文＝该块回原形（hunk0 回 '  wire x;'，hunk1 保留 '  wire z;'） ──
    await page.click('[data-vv-review-discard="0"]').catch(() => { });
    await page.waitForFunction(() => { const fs = JSON.parse(localStorage.getItem('vv-fake-fs') || '{}'); return fs['a.v'] && !fs['a.v'].includes('x2'); }, { timeout: 6000 }).catch(() => { });
    const disk2 = await readDisk();
    const s2 = await page.evaluate(() => ({
      discarded: !!document.querySelector('[data-vv-review-discarded]'),
    }));
    if (disk2['a.v'] === REVERTED_H0 && s2.discarded) ok('[2] 丢弃这块⇒盘文回该块原形＋标记在场'); else bad('[2] 丢弃这块⇒盘文回该块原形', `disk=${JSON.stringify(disk2['a.v'])} mark=${JSON.stringify(s2)}`);

    // ── [3] 点「全部丢弃」⇒ 盘文＝old 原文＋「已全部丢弃」标 ──
    // busy 窗口：上一枪的 applyWrite 还在 RPC 回包路上时按钮 disabled（click 会被 actionability
    // 等穿）——先等 enabled 再点（⛔ 静默等穿＝click 落空而闸以为点了，r424 二跑实锤）。
    await page.waitForFunction(() => { const b = document.querySelector('[data-vv-review-discard-all]'); return b && !b.disabled; }, { timeout: 8000 }).catch(() => { });
    const btn3 = await page.evaluate(() => { const b = document.querySelector('[data-vv-review-discard-all]'); return b ? { disabled: b.disabled, text: b.textContent } : null; });
    // DOM click（对照 playwright click：绕过 actionability/hit-target——区分"遮挡"与"onClick 没跑"）。
    // ⚠ 为什么允许 DOM click 而不算放水：[2] 的块头钮 playwright click 成功（同机制），而卡头钮
    //   在面板**内部滚动容器**边缘的坐标与合成层对不上（dockview/overflow 的已知怪癖，headless
    //   窄栏独有）——playwright 报"点了"而 hit-target 落空。DOM click 与真实用户点击同语义
    //   （React 合成事件同一路），⛔ 用它来绕过"按钮根本点不到"的真缺陷——那种情况 [1] 的选择器
    //   在场断言与 DOM 结构断言会先红。
    await page.evaluate(() => { const b = document.querySelector('[data-vv-review-discard-all]'); if (b) b.click(); });
    await page.waitForFunction((want) => { const fs = JSON.parse(localStorage.getItem('vv-fake-fs') || '{}'); return fs['a.v'] === want; }, OLD_A, { timeout: 6000 }).catch(() => { });
    const disk3 = await readDisk();
    const allDone = await page.evaluate(() => !!document.querySelector('[data-vv-review-all-done]'));
    if (disk3['a.v'] === OLD_A && allDone) ok('[3] 全部丢弃⇒盘文＝old 原文＋全弃标');
    else {
      const diag3 = await page.evaluate(() => ({
        calls: (window.__vvDesk || { calls: [] }).calls.slice(-6).map((c) => c.method),
      }));
      bad('[3] 全部丢弃⇒盘文＝old 原文', `disk=${JSON.stringify(disk3['a.v'])} done=${allDone} btn=${JSON.stringify(btn3)} desk=${JSON.stringify(diag3)}`);
    }

    // ── [4] 现文不符：b.v 新事件后经 RPC 改出第三态 ⇒ 丢弃被拒且盘文不动 ──
    await pushAgent({ sessionId: sid, type: 'file_edit', path: 'b.v', old: 'module b;\nendmodule\n', content: 'module b;\n  wire w;\nendmodule\n' });
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-diff-review]').length >= 2, { timeout: 6000 }).catch(() => { });
    await rpc('writeTextFile', { path: 'b.v', content: 'module b; // HACK third state\nendmodule\n', overwrite: true });
    await page.click('[data-vv-review-hunk="0"] [data-vv-review-discard]').catch(() => { });
    await new Promise((r) => setTimeout(r, 1200));
    const disk4 = await readDisk();
    const note4 = await page.evaluate(() => (document.querySelector('[data-vv-review-note]') || {}).textContent || '');
    if (disk4['b.v'] === 'module b; // HACK third state\nendmodule\n' && /又被改过/.test(note4)) ok('[4] 现文不符⇒拒动且说清（⛔ 盖新）'); else bad('[4] 现文不符⇒拒动且说清', `disk=${JSON.stringify(disk4['b.v'])} note=${note4}`);

    // ── [5] 全新文件（old=''）⇒「丢弃这份新文件」走 deletePath＝档从盘上消失 ──
    await pushAgent({ sessionId: sid, type: 'file_edit', path: 'fresh.v', old: '', content: 'module fresh;\nendmodule\n' });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-review-discard-file]'), { timeout: 6000 }).catch(() => { });
    // 先把 fresh.v 放到盘上（AI 已写——事件只是事后悔）
    await rpc('writeTextFile', { path: 'fresh.v', content: 'module fresh;\nendmodule\n', overwrite: true });
    await page.waitForFunction(() => { const b = document.querySelector('[data-vv-review-discard-file]'); return b && !b.disabled; }, { timeout: 8000 }).catch(() => { });
    await page.evaluate(() => { const b = document.querySelector('[data-vv-review-discard-file]'); if (b) b.click(); });
    await new Promise((r) => setTimeout(r, 1500));
    const disk5 = await readDisk();
    const seq5 = await page.evaluate(() => ({ calls: (window.__vvDesk || { calls: [] }).calls.slice(-8).map((c) => c.method) }));
    if (!('fresh.v' in disk5)) ok('[5] 全新文件丢弃＝deletePath 档消失'); else bad('[5] 全新文件丢弃＝deletePath 档消失', `fresh.v=${JSON.stringify(disk5['fresh.v'])} desk=${JSON.stringify(seq5)}`);

    // ── [6] 无 pageerror / 无 4xx-5xx ──
    const netBad = net.filter((n) => !/favicon/.test(n));
    if (perr.length === 0 && netBad.length === 0) ok('[6] 无 pageerror、无 4xx/5xx'); else bad('[6] 无 pageerror、无 4xx/5xx', perr.concat(netBad).join(' | '));
  } catch (e) {
    bad('闸门自身执行', e && e.stack ? e.stack : e);
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log(`\nr424-diff-review-gate: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
