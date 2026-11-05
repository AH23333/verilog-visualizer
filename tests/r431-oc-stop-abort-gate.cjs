// Agent 地基线·批②块⑥ 闸门 r431：**真中断**——停止钮接 agent_oc_abort（事件到屏到手）。
//
// 为什么要有这颗：「停止」此前只停显示（abortSignal 断在渲染层，子进程照跑）；块⑥把停止钮
// 接到真杀通道（opencode 臂），并让「停了的轮」在流里可读（runtime cancelled 徽章）。
// 纯逻辑无可测件（全是 IO 壳＋runtime 原生件）——本闸量「点了停止 ⇒ invoke 真发＋徽章真亮＋
// 轮真收口（Send 复归、下一句发得出）」。
//
//  [1] 发一句话（假宿主挂住不收尾＝运行中）⇒ 点 Cancel ⇒ hist.invokes 落 agent_oc_abort＋
//      ⏹ 徽章（data-workbench-ai-stopped）到场＋发送钮复归；
//  [2] 再发一句 ⇒ 发得出（hist.agentRuns 第 2 颗）＝轮真收口不是装收；
//  [3] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）。
//
// 反向自证杠杆（摘掉必须红）：
//  · 摘掉 adapter 的 abort 监听（wake?.()）⇒ [1] 红（泊住的生成器看不见取消——徽章永不到场，
//    runtime 只在 yield 间查 aborted，dist 实读 L953-962）；
//  · 摘掉监听的 desktopInvoke('agent_oc_abort') ⇒ [1] 红（invoke 没落账）；
//  · 摘掉 StoppedBadge ⇒ [1] 红（徽章锚不在）。

const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const PORT = 1587;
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
    await DH.installFakeHost(page, {
      seedId: 'r431' + Date.now(), tauri: true,
      files: { 'a.v': 'module a;\nendmodule\n' },
      status: {
        agent: {
          backend: 'opencode', model: '',
          rows: [
            { id: 'opencode', label: 'opencode（Agent 地基线）', available: true, why: '', bin: 'opencode', envKey: 'VV_OPENCODE_BIN' },
            { id: 'mock', label: '罐头演示（mock）', available: true, why: '', bin: 'node', envKey: 'VV_NODE' },
          ],
        },
      },
    });
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await page.waitForSelector('[data-workbench-ai-panel] textarea', { timeout: 15000 });

    // ── [1] 发话（假宿主挂住）⇒ Cancel ⇒ invoke 落账＋徽章＋Send 复归 ──────────
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-ai-panel] textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '跑着先');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || '')).click();
    });
    await page.waitForFunction(() => window.__vvHost.hist.agentRuns.length >= 1, { timeout: 8000 });
    // Cancel 钮（running 才画——debug-stop 图标那颗）
    await page.waitForSelector('[data-workbench-ai-panel] .codicon-debug-stop', { timeout: 8000 });
    await page.evaluate(() => {
      const icon = document.querySelector('[data-workbench-ai-panel] .codicon-debug-stop');
      (icon.closest('button') || icon).click();
    });
    // 徽章＋invoke（收口的硬实证归 [2]「再发得出」——⛔ 拿「发送钮 enabled」当判据：
    // 发完话输入框清空，空串时 Send 恒停用＝抢拍假红两连踩）。
    await page.waitForFunction(() => !!document.querySelector('[data-workbench-ai-stopped]'), { timeout: 8000 }).catch(() => { });
    const s1 = await page.evaluate(() => ({
      badge: document.querySelector('[data-workbench-ai-stopped]')?.textContent || '',
      abortInvoked: window.__vvHost.hist.invokes.some((i) => i.cmd === 'agent_oc_abort'),
    }));
    if (s1.abortInvoked && s1.badge.includes('已停止')) {
      ok('[1] 点 Cancel ⇒ agent_oc_abort 落账＋⏹ 徽章上屏（runtime 标 cancelled）');
    } else bad('[1] 真中断两件齐', JSON.stringify(s1));

    // ── [2] 再发一句 ⇒ 发得出（轮真收口不是装收）＋done 推回收尾（⛔ 留挂着的轮出闸） ──
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-ai-panel] textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '第二句');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || '')).click();
    });
    await page.waitForFunction(() => window.__vvHost.hist.agentRuns.length >= 2, { timeout: 8000 }).catch(() => { });
    const s2 = await page.evaluate(() => window.__vvHost.hist.agentRuns.length);
    const sid2 = s2 >= 2 ? await page.evaluate(() => window.__vvHost.hist.agentRuns[1].sessionId) : null;
    if (sid2) {
      await page.evaluate((s) => { window.__vvHost.pushAgentEvent({ sessionId: s, type: 'done', exitCode: 0 }); }, sid2);
    }
    if (s2 >= 2 && sid2) ok('[2] 停止后再发 ⇒ 发得出（agentRuns 第 2 颗在账）＋done 推回收尾');
    else bad('[2] 停止后再发', `agentRuns=${s2}`);
    // ⚠ 观察项（不在判）：Cancel 钮在首次取销后**常显**（assistant-ui composer.canCancel 卡真——
    //   语义未查清，功能无碍：再发正常、徽章正常、done 正常；记 §13.5 偏差，留作后续刀）。

    // ── [3] 卫生 ────────────────────────────────────────────────────────────
    if (perr.length === 0 && net.length === 0) ok('[3] 卫生：无 pageerror / 无 ≥400');
    else bad('[3] 卫生', JSON.stringify({ perr: perr.slice(0, 3), net: net.slice(0, 3) }));
  } catch (e) {
    bad('fatal', e && e.message ? e.message : String(e));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
    UI.reapViteByPort(PORT);
  }
  console.log(`\nr431 结果：${pass} 过 / ${fail} 红`);
  process.exit(fail > 0 ? 1 : 0);
})();
