// Agent 地基线·批① 闸门：**opencode 审批浮卡链**（approval 事件 → 同款浮卡 → 按钮 → agent_oc_reply）。
//
// 为什么要有这颗：opencode 的 permission 问询走 op:agent 事件流里 type=approval 这条**新路**——
// 与 MCP 桥那条 op:approval 分家（应答走 agent_oc_reply command，⛔ agentApproval RPC）。
// 「卡到底长不长在屏幕上、按下去应答到底送没送进 tauri command」是用户可见的那半颗
// （r163c 同族：屏幕上看不见＝等于不存在）。sidecar 翻译层（permission.updated→approval 形）由
// vitest tests/unit/opencodeBridge.test.ts 钉死；本闸量「事件到屏＋按钮到 command」这半程。
//
//  [1] push approval（exec facts）⇒ [data-vv-approval] 卡在场，标题含工具名，正文含命令句
//  [2] 点「仅这次」⇒ 卡立刻收＋hist.invokes 记到 agent_oc_reply{approvalId, response:'once'}（⛔ 第二发）
//  [3] push approval（writeTextFile facts）⇒ 正文含目标＋字节＋盖档句；点「本会话不再问」⇒ response:'always'
//  [4] push approval（none facts＋title）⇒ 正文含 title 原句；点「拒绝」⇒ response:'reject'
//  [5] 同一 approvalId 重复推 ⇒ 屏上仍一张（⛔ 叠两张骗"还有颗没答"）
//  [6] MCP 桥老通道（op:approval）照走 bridgeAgentApproval——两张卡并存各答各的（⛔ 串线）
//  [7] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）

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
// 浏览器解析走 channel（msedge 注册表通道）——硬编绝对路径在这台机上被实锤踩空过一次
// （Test-Path 在场而 Playwright 报不存在，32/64 位重定向的锅），channel 让 Playwright 自己找。
const PORT = 1581;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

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
    await DH.installFakeHost(page, { seedId: 'r422' + Date.now(), tauri: true, files: { 'top.v': 'module top; endmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });

    const pushAgent = (ev) => page.evaluate((e) => window.__vvHost.pushAgentEvent(e), ev);
    const pushApproval = (ev) => page.evaluate((e) => window.__vvHost.pushApproval(e), ev);
    const cardCount = () => page.evaluate(() => document.querySelectorAll('[data-vv-approval]').length);
    const cardText = (id) => page.evaluate((id) => {
      const h = document.querySelector('[data-vv-approval="' + id + '"]');
      return h ? h.textContent : null;
    }, id);
    const clickBtn = (id, btn) => page.evaluate(({ id, btn }) => {
      const host = document.querySelector('[data-vv-approval="' + id + '"]');
      if (!host) return false;
      const b = host.querySelector('[data-vv-approval-btn="' + btn + '"]');
      if (!b) return false;
      b.click();
      return true;
    }, { id, btn });
    const invokes = () => page.evaluate(() => window.__vvHost.hist.invokes.slice());
    const approvals = () => page.evaluate(() => window.__vvHost.hist.approvals.slice());

    // ── [1] exec facts ⇒ 卡上屏，标题含工具名、正文含命令句 ──
    await pushAgent({ sessionId: 's1', type: 'approval', approvalId: 'p1', tool: 'bash', title: 'Run shell command', pattern: '', facts: { kind: 'exec', command: 'git status --short' } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval]'), { timeout: 4000 }).catch(() => { });
    const t1 = await cardText('oc-p1');
    if (t1 && t1.includes('bash') && t1.includes('git status --short')) ok('[1] approval(exec)⇒卡上屏', '标题含工具名＋正文含命令句'); else bad('[1] approval(exec)⇒卡上屏', '卡文不对：' + t1);

    // ── [2] 点「仅这次」⇒ 收卡＋agent_oc_reply{response:'once'} ──
    const clicked2 = await clickBtn('oc-p1', 'once');
    const inv2 = await invokes();
    const reply2 = inv2.filter((r) => r.cmd === 'agent_oc_reply');
    if (clicked2 && (await cardCount()) === 0 && reply2.length === 1 && reply2[0].args.approvalId === 'p1' && reply2[0].args.response === 'once') ok('[2] 仅这次⇒应答 once'); else bad('[2] 仅这次⇒应答 once', `clicked=${clicked2} cards=${await cardCount()} inv=${JSON.stringify(reply2)}`);

    // ── [3] writeTextFile facts ⇒ 目标/字节/盖档句；「本会话不再问」⇒ always ──
    await pushAgent({ sessionId: 's1', type: 'approval', approvalId: 'p2', tool: 'edit', title: 'Edit file', pattern: '', facts: { kind: 'writeTextFile', target: 'src/top.v', bytes: 2048, overwrite: true } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval="oc-p2"]'), { timeout: 4000 }).catch(() => { });
    const t3 = await cardText('oc-p2');
    const good3 = t3 && t3.includes('src/top.v') && /2[,.]?048|2048/.test(t3) && /盖/.test(t3);
    const clicked3 = await clickBtn('oc-p2', 'always');
    const inv3 = (await invokes()).filter((r) => r.cmd === 'agent_oc_reply');
    if (good3 && clicked3 && inv3.length === 2 && inv3[1].args.response === 'always') ok('[3] 写档事实＋本会话不再问⇒always'); else bad('[3] 写档事实＋本会话不再问⇒always', `card=${t3} inv=${JSON.stringify(inv3)}`);

    // ── [4] none facts＋title ⇒ title 原句上卡；「拒绝」⇒ reject ──
    await pushAgent({ sessionId: 's1', type: 'approval', approvalId: 'p3', tool: 'external_directory', title: 'Access files outside the project', pattern: '/etc/**', facts: { kind: 'none' } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval="oc-p3"]'), { timeout: 4000 }).catch(() => { });
    const t4 = await cardText('oc-p3');
    const clicked4 = await clickBtn('oc-p3', 'reject');
    const inv4 = (await invokes()).filter((r) => r.cmd === 'agent_oc_reply');
    if (t4 && t4.includes('Access files outside the project') && clicked4 && inv4.length === 3 && inv4[2].args.response === 'reject') ok('[4] 项目外问询＋拒绝⇒reject'); else bad('[4] 项目外问询＋拒绝⇒reject', `card=${t4} inv=${JSON.stringify(inv4)}`);

    // ── [5] 同一 approvalId 重复推 ⇒ 仍一张 ──
    await pushAgent({ sessionId: 's1', type: 'approval', approvalId: 'p4', tool: 'bash', title: 'dup', facts: { kind: 'none' } });
    await pushAgent({ sessionId: 's1', type: 'approval', approvalId: 'p4', tool: 'bash', title: 'dup', facts: { kind: 'none' } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval="oc-p4"]'), { timeout: 4000 }).catch(() => { });
    const dupCount = await page.evaluate(() => document.querySelectorAll('[data-vv-approval="oc-p4"]').length);
    if (dupCount === 1) ok('[5] 重复 approvalId⛔叠两张'); else bad('[5] 重复 approvalId⛔叠两张', '屏上 ' + dupCount + ' 张');

    // ── [6] MCP 桥老通道照走 bridgeAgentApproval（两张脸并存，各答各的） ──
    await pushApproval({ approvalId: 'mcp-1', tool: 'fs.writeTextFile', facts: { kind: 'writeTextFile', target: 'a.v', bytes: 10, overwrite: false } });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-approval="mcp-1"]'), { timeout: 4000 }).catch(() => { });
    const clicked6 = await clickBtn('mcp-1', 'allow');
    const appr6 = await approvals();
    const inv6 = (await invokes()).filter((r) => r.cmd === 'agent_oc_reply');
    if (clicked6 && appr6.length === 1 && appr6[0].approvalId === 'mcp-1' && appr6[0].approved === true && inv6.length === 3) ok('[6] MCP 老通道不串线', 'bridgeAgentApproval 结算且 agent_oc_reply 无新增'); else bad('[6] MCP 老通道不串线', `appr=${JSON.stringify(appr6)} ocInv=${JSON.stringify(inv6)}`);

    // ── [7] 无 pageerror / 无 4xx-5xx ──
    const netBad = net.filter((n) => !/favicon/.test(n));
    if (perr.length === 0 && netBad.length === 0) ok('[7] 无 pageerror、无 4xx/5xx'); else bad('[7] 无 pageerror、无 4xx/5xx', perr.concat(netBad).join(' | '));
  } catch (e) {
    bad('闸门自身执行', e && e.stack ? e.stack : e);
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log(`\nr422-oc-agent-approval-gate: ${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
