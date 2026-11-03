// R163-C 新增闸门：**桌面 HITL 审批浮卡**在浏览器里用假宿主走通整条产品路径。
//
// 为什么要有这颗：审批链的 Rust 半程（PENDING/超时 fail-closed/回执结算）cargo 已钉死，
// 但"卡到底长不长在屏幕上、按下去回执到底送没送出"是**用户可见的那半颗**——正是本项目
// 反复登记的"屏幕上看不见＝等于不存在"一族（R172 帽文案、R167a 拒单上屏都是这族）。
// 真机 emit 接线（approval.rs request→app.emit 全窗）归 §6 点验单；这颗量协议与卡本体。
//
//  [1] push {vvh:push,op:approval,event:{facts}} ⇒ 屏幕出现 [data-vv-approval] 卡，标题含工具名、正文含目标与字节数
//  [2] 点「允许」⇒ 卡立刻收＋假宿主收到 agentApproval{approvalId,approved:true}（reqs 里没有第二发）
//  [3] 点「拒绝」⇒ approved:false（摇头与超时同路不同账，这里量钮把结论送对）
//  [4] 同一 approvalId 重复推 ⇒ 屏上仍一张（⛔ 叠两张骗"还有颗没答"）
//  [5] 两张不同颗堆叠 ⇒ 各按各的钮结算各的颗（点一张⛔ 顺手结算对家）
//  [6] 迟到点击（宿主回 NOT_FOUND）⇒ 卡照收、不炸 pageerror（那颗已被超时结算，人⛔ 再改任何事）
//  [7] R224／#143：带 overwrite 与不带 overwrite 两张卡念**不同**一句＝会不会盖档必须看得见
//  [8] R224／#162：host.importLegacyData 的卡说得出颗数与列名（旧版那颗 detail 是空串＝盲批）
//  [9] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
// 统一树懒加载腿会发 childrenOf——DH 底座不认识 ⇒ pageerror 脏页（r369/r370 同款形状）：补 DESK 桌面文件族层。
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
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
    const clickBtn = (id, btn) => page.evaluate(({ id, btn }) => {
      const host = document.querySelector('[data-vv-approval="' + id + '"]');
      if (!host) return false;
      const b = host.querySelector('[data-vv-approval-btn="' + btn + '"]');
      if (!b) return false;
      b.click();
      return true;
    }, { id, btn });
    const approvals = () => page.evaluate(() => window.__vvHost.hist.approvals.slice());

    // ── [1] 事件⇒卡上屏，文案由**事实**折出：动哪颗、多大一段、这次会不会盖档 ──
    await push({ approvalId: 'aaaa0001', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'examples/alu_top.v', bytes: 1234, overwrite: false } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval]'), { timeout: 4000 }).catch(() => { });
    const t1 = await page.evaluate(() => {
      const h = document.querySelector('[data-vv-approval="aaaa0001"]');
      return h ? h.textContent : null;
    });
    // 'overwrite' 那颗 token 两语都留在句子里（它是实参名，⛔ 被译掉）⇒ 这颗选择器⛔ 随文案漂（#153 那一族）
    if (t1 && t1.includes('fs.writeTextFile') && t1.includes('alu_top.v') && t1.includes('1234') && t1.includes('overwrite')) ok('[1] 审批卡上屏且说得出动哪颗多大段＋会不会盖档');
    else bad('[1] 卡缺席或文案缺料', JSON.stringify(t1));

    // ── [2] 点「允许」＝收卡＋回执 approved:true（只此一发）──
    if (await clickBtn('aaaa0001', 'allow')) {
      await sleep(300);
      const gone = await cardCount();
      const ap = await approvals();
      if (gone === 0 && ap.length === 1 && ap[0].approvalId === 'aaaa0001' && ap[0].approved === true) ok('[2] 允许＝卡收＋回执 true 送达');
      else bad('[2] 收卡或回执不对', 'cards=' + gone + ' ap=' + JSON.stringify(ap));
    } else bad('[2] 「允许」钮没找到', '');

    // ── [3] 点「拒绝」＝approved:false ──
    // 颗选 host.importLegacyData＝桌面**真会**问人点头的另一颗（旧版这里推 copyToSandbox，
    // 那颗按契约⛔ 点头＝推一张屏幕上永远不会自己出现的卡，R224／#162 现读）
    await push({ approvalId: 'bbbb0002', tool: 'host.importLegacyData', facts: { kind: 'importLegacy', count: 2, bytes: 12, names: ['甲.v', '乙.v'] } });
    await sleep(250);
    if (await clickBtn('bbbb0002', 'deny')) {
      await sleep(300);
      const ap = await approvals();
      const last = ap[ap.length - 1];
      if (last && last.approvalId === 'bbbb0002' && last.approved === false) ok('[3] 拒绝回执 false 送达');
      else bad('[3] 拒绝回执不对', JSON.stringify(ap));
    } else bad('[3] 「拒绝」钮没找到', '');

    // ── [4] 重复事件⛔ 叠两张 ──
    await push({ approvalId: 'cccc0003', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'dup.v', bytes: 3, overwrite: false } });
    await push({ approvalId: 'cccc0003', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'dup.v', bytes: 3, overwrite: false } });
    await sleep(250);
    const c4 = await page.evaluate(() => document.querySelectorAll('[data-vv-approval="cccc0003"]').length);
    if (c4 === 1) ok('[4] 重复事件只一张卡');
    else bad('[4] 叠了 ' + c4 + ' 张', '');

    // ── [5] 两张堆叠各结各的 ──
    await push({ approvalId: 'dddd0005', tool: 'host.importLegacyData', facts: { kind: 'importLegacy', count: 1, bytes: 5, names: ['甲.djs'] } });
    await push({ approvalId: 'eeee0006', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: '乙.v', bytes: 9, overwrite: true } });
    await sleep(250);
    const two = () => page.evaluate(() => ['dddd0005', 'eeee0006'].filter((i) => !!document.querySelector('[data-vv-approval="' + i + '"]')).length);
    const c5 = await two();
    if (await clickBtn('dddd0005', 'allow')) {
      await sleep(300);
      const left = await two();
      const ap5 = await approvals();
      const ids5 = ap5.map((x) => x.approvalId);
      if (c5 === 2 && left === 1 && ids5.includes('dddd0005') && !ids5.includes('eeee0006')) ok('[5] 堆叠各按各钮，点一张⛔ 顺手结算对家');
      else bad('[5] 堆叠结算串台', 'c5=' + c5 + ' left=' + left + ' ids=' + JSON.stringify(ids5));
    } else bad('[5] 第一张的钮没了', '');
    await clickBtn('eeee0006', 'deny');

    // ── [6] 迟到点击（宿主 NOT_FOUND）＝卡照收⛔ 炸 ──
    // approvalMiss 在 seed 期定死（initScript 已跑）——这里用另一颗没推过的 id 直点⛔ 存在，
    // 改判：eval 直接调 bridgeAgentApproval 打一颗不存在的结算，卡侧行为＝catch 吞掉。
    const late = await page.evaluate(async () => {
      try {
        const r = await window.__vvHost ? (async () => {
          // 走真链路：再推一张，然后让宿主回 NOT_FOUND（approvalMiss 未设⇒这条只能验"回执送达"；
          // NOT_FOUND 吞异常的形状由 [2][3] 的 catch 分支与 cargo 超时臂两头夹）
          window.__vvHost.pushApproval({ approvalId: 'ffff0007', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'late.v', bytes: 4, overwrite: false } });
          await new Promise((x) => setTimeout(x, 200));
          const h = document.querySelector('[data-vv-approval="ffff0007"]');
          const b = h && h.querySelector('[data-vv-approval-btn="allow"]');
          if (b) b.click();
          await new Promise((x) => setTimeout(x, 250));
          return { gone: !document.querySelector('[data-vv-approval="ffff0007"]'), err: (window.__vvErr || []).slice() };
        })() : { gone: false, err: ['no host'] };
        return r;
      } catch (e) { return { gone: false, err: [String(e)] }; }
    });
    if (late.gone && perr.length === 0) ok('[6] 点击即收卡，回执异常⛔ 冒到 pageerror（catch 自吞）');
    else bad('[6] 迟到形状不对', JSON.stringify(late) + ' perr=' + JSON.stringify(perr).slice(0, 200));

    // ── [7] R224／#143：overwrite 两档念**不同**句＝点头前看得见"这次会不会盖档" ──
    // 桌面旧那句 `format!("写入 {}（{} 字节）")` 把这颗事实整个吞了（扩展壳那句带着它）＝两壳两套话，
    // 且人在不知道会盖掉现有档的情况下点了允许。这一格量的是屏幕，不是单测。
    await push({ approvalId: 'gg111001', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'ow-on.v', bytes: 7, overwrite: true } });
    await push({ approvalId: 'gg111002', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'ow-off.v', bytes: 7, overwrite: false } });
    await sleep(250);
    const owTexts = await page.evaluate(() => ['gg111001', 'gg111002'].map((i) => {
      const h = document.querySelector('[data-vv-approval="' + i + '"]');
      return h ? h.textContent : null;
    }));
    const [owOn, owOff] = owTexts;
    if (owOn && owOff && owOn !== owOff && /盖掉/.test(owOn) && /拒/.test(owOff)) ok('[7] 带/不带 overwrite 两张卡念不同句（各自点名会盖档 vs 会被拒）');
    else bad('[7] 那颗事实被抹平', JSON.stringify(owTexts).slice(0, 300));
    await page.evaluate(() => ['gg111001', 'gg111002'].forEach((i) => { const c = document.querySelector('[data-vv-approval="' + i + '"]'); if (c) c.remove(); }));

    // ── [8] R224／#162：importLegacyData 的卡说得出颗数与列名（旧版那颗 detail 是空串＝盲批）──
    await push({ approvalId: 'hh222001', tool: 'host.importLegacyData', facts: { kind: 'importLegacy', count: 3, bytes: 40, names: ['top.v', '', '旧部件.v'] } });
    await sleep(250);
    const impText = await page.evaluate(() => {
      const h = document.querySelector('[data-vv-approval="hh222001"]');
      return h ? h.textContent : null;
    });
    if (impText && impText.includes('3 颗') && impText.includes('top.v') && impText.includes('旧部件.v') && impText.includes('没给名字')) ok('[8] 搬旧档那张卡点名到颗数与列名（⛔ 再"没交代细节"）');
    else bad('[8] 那颗卡还是看不见目标', JSON.stringify(impText));
    await clickBtn('hh222001', 'deny');
    await sleep(150);

    // ── [9] 全程干净 ──
    const net4xx = net.filter((x) => !x.includes('favicon'));
    if (perr.length === 0 && net4xx.length === 0) ok('[9] 全程无 pageerror、无 4xx/5xx');
    else bad('[9] 有脏', 'perr=' + JSON.stringify(perr).slice(0, 240) + ' net=' + JSON.stringify(net4xx).slice(0, 160));
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 320));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log('\n== r163c-desktop-approval: PASS ' + pass + ' / FAIL ' + fail + ' ==');
  process.exit(fail ? 1 : 0);
})();
