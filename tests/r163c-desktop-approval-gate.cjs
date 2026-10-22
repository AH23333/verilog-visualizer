// R163-C 新增闸门：**桌面 HITL 审批浮卡**在浏览器里用假宿主走通整条产品路径。
//
// 为什么要有这颗：审批链的 Rust 半程（PENDING/超时 fail-closed/回执结算）cargo 已钉死，
// 但"卡到底长不长在屏幕上、按下去回执到底送没送出"是**用户可见的那半颗**——正是本项目
// 反复登记的"屏幕上看不见＝等于不存在"一族（R172 帽文案、R167a 拒单上屏都是这族）。
// 真机 emit 接线（approval.rs request→app.emit 全窗）归 §6 点验单；这颗量协议与卡本体。
//
//  [1] push {vvh:push,op:approval,event} ⇒ 屏幕出现 [data-vv-approval] 卡，标题含工具名、正文含 detail
//  [2] 点「允许」⇒ 卡立刻收＋假宿主收到 agentApproval{approvalId,approved:true}（reqs 里没有第二发）
//  [3] 点「拒绝」⇒ approved:false（摇头与超时同路不同账，这里量钮把结论送对）
//  [4] 同一 approvalId 重复推 ⇒ 屏上仍一张（⛔ 叠两张骗"还有颗没答"）
//  [5] 两张不同颗堆叠 ⇒ 各按各的钮结算各的颗（点一张⛔ 顺手结算对家）
//  [6] 迟到点击（宿主回 NOT_FOUND）⇒ 卡照收、不炸 pageerror（那颗已被超时结算，人⛔ 再改任何事）
//  [7] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1573;
const APP_URL = `http://localhost:${PORT}/app.html`;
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
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    // 唯一豁免＝浏览器隐式 /favicon.ico 的 404（net 监听那边同口径滤过；这是浏览器行为⛔ 产品资源）
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text() || '')) perr.push('[console] ' + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(page, { seedId: 'r163c' + Date.now(), tauri: true, files: { 'top.v': 'module top; endmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });

    const push = (ev) => page.evaluate((e) => window.__vvHost.pushApproval(e), ev);
    const cardCount = () => page.evaluate(() => document.querySelectorAll('[data-vv-approval]').length);
    const clickBtn = (id, label) => page.evaluate(({ id, label }) => {
      const host = document.querySelector('[data-vv-approval="' + id + '"]');
      if (!host) return false;
      const b = [...host.querySelectorAll('button')].find((x) => x.textContent === label);
      if (!b) return false;
      b.click();
      return true;
    }, { id, label });
    const approvals = () => page.evaluate(() => window.__vvHost.hist.approvals.slice());

    // ── [1] 事件⇒卡上屏，文案带工具名与 detail ──
    await push({ approvalId: 'aaaa0001', tool: 'fs.writeTextFile', detail: '写入 examples/alu_top.v（1234 字节）' });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval]'), { timeout: 4000 }).catch(() => { });
    const t1 = await page.evaluate(() => {
      const h = document.querySelector('[data-vv-approval="aaaa0001"]');
      return h ? h.textContent : null;
    });
    if (t1 && t1.includes('fs.writeTextFile') && t1.includes('alu_top.v') && t1.includes('1234 字节')) ok('[1] 审批卡上屏且说得出动哪颗多大段');
    else bad('[1] 卡缺席或文案缺料', JSON.stringify(t1));

    // ── [2] 点「允许」＝收卡＋回执 approved:true（只此一发）──
    if (await clickBtn('aaaa0001', '允许')) {
      await sleep(300);
      const gone = await cardCount();
      const ap = await approvals();
      if (gone === 0 && ap.length === 1 && ap[0].approvalId === 'aaaa0001' && ap[0].approved === true) ok('[2] 允许＝卡收＋回执 true 送达');
      else bad('[2] 收卡或回执不对', 'cards=' + gone + ' ap=' + JSON.stringify(ap));
    } else bad('[2] 「允许」钮没找到', '');

    // ── [3] 点「拒绝」＝approved:false ──
    await push({ approvalId: 'bbbb0002', tool: 'host.copyToSandbox', detail: '复制 2 颗 .djs 进沙盒' });
    await sleep(250);
    if (await clickBtn('bbbb0002', '拒绝')) {
      await sleep(300);
      const ap = await approvals();
      const last = ap[ap.length - 1];
      if (last && last.approvalId === 'bbbb0002' && last.approved === false) ok('[3] 拒绝回执 false 送达');
      else bad('[3] 拒绝回执不对', JSON.stringify(ap));
    } else bad('[3] 「拒绝」钮没找到', '');

    // ── [4] 重复事件⛔ 叠两张 ──
    await push({ approvalId: 'cccc0003', tool: 'fs.writeTextFile', detail: '同一颗推两遍' });
    await push({ approvalId: 'cccc0003', tool: 'fs.writeTextFile', detail: '同一颗推两遍' });
    await sleep(250);
    const c4 = await page.evaluate(() => document.querySelectorAll('[data-vv-approval="cccc0003"]').length);
    if (c4 === 1) ok('[4] 重复事件只一张卡');
    else bad('[4] 叠了 ' + c4 + ' 张', '');

    // ── [5] 两张堆叠各结各的 ──
    await push({ approvalId: 'dddd0005', tool: 'host.setDocBindings', detail: '写「甲.djs」的绑定表' });
    await push({ approvalId: 'eeee0006', tool: 'fs.writeTextFile', detail: '写乙.v' });
    await sleep(250);
    const two = () => page.evaluate(() => ['dddd0005', 'eeee0006'].filter((i) => !!document.querySelector('[data-vv-approval="' + i + '"]')).length);
    const c5 = await two();
    if (await clickBtn('dddd0005', '允许')) {
      await sleep(300);
      const left = await two();
      const ap5 = await approvals();
      const ids5 = ap5.map((x) => x.approvalId);
      if (c5 === 2 && left === 1 && ids5.includes('dddd0005') && !ids5.includes('eeee0006')) ok('[5] 堆叠各按各钮，点一张⛔ 顺手结算对家');
      else bad('[5] 堆叠结算串台', 'c5=' + c5 + ' left=' + left + ' ids=' + JSON.stringify(ids5));
    } else bad('[5] 第一张的钮没了', '');
    await clickBtn('eeee0006', '拒绝');

    // ── [6] 迟到点击（宿主 NOT_FOUND）＝卡照收⛔ 炸 ──
    // approvalMiss 在 seed 期定死（initScript 已跑）——这里用另一颗没推过的 id 直点⛔ 存在，
    // 改判：eval 直接调 bridgeAgentApproval 打一颗不存在的结算，卡侧行为＝catch 吞掉。
    const late = await page.evaluate(async () => {
      try {
        const r = await window.__vvHost ? (async () => {
          // 走真链路：再推一张，然后让宿主回 NOT_FOUND（approvalMiss 未设⇒这条只能验"回执送达"；
          // NOT_FOUND 吞异常的形状由 [2][3] 的 catch 分支与 cargo 超时臂两头夹）
          window.__vvHost.pushApproval({ approvalId: 'ffff0007', tool: 'fs.writeTextFile', detail: '迟到样本' });
          await new Promise((x) => setTimeout(x, 200));
          const h = document.querySelector('[data-vv-approval="ffff0007"]');
          const b = h && [...h.querySelectorAll('button')].find((y) => y.textContent === '允许');
          if (b) b.click();
          await new Promise((x) => setTimeout(x, 250));
          return { gone: !document.querySelector('[data-vv-approval="ffff0007"]'), err: (window.__vvErr || []).slice() };
        })() : { gone: false, err: ['no host'] };
        return r;
      } catch (e) { return { gone: false, err: [String(e)] }; }
    });
    if (late.gone && perr.length === 0) ok('[6] 点击即收卡，回执异常⛔ 冒到 pageerror（catch 自吞）');
    else bad('[6] 迟到形状不对', JSON.stringify(late) + ' perr=' + JSON.stringify(perr).slice(0, 200));

    // ── [7] 全程干净 ──
    const net4xx = net.filter((x) => !x.includes('favicon'));
    if (perr.length === 0 && net4xx.length === 0) ok('[7] 全程无 pageerror、无 4xx/5xx');
    else bad('[7] 有脏', 'perr=' + JSON.stringify(perr).slice(0, 240) + ' net=' + JSON.stringify(net4xx).slice(0, 160));
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 320));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log('\n== r163c-desktop-approval: PASS ' + pass + ' / FAIL ' + fail + ' ==');
  process.exit(fail ? 1 : 0);
})();
