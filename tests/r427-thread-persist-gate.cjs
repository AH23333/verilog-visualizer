// Agent 地基线·批②第三块 闸门（r427）：**线程持久化三态**——关窗重开线程原样灌回、
// 存档根对不上诚实清空、回滚截枝穿透到盘（reload 后剪掉的消息⛔ 回魂）。
//
// 为什么要有这颗：块③把屏幕线程落进 localStorage（`threadStore.ts` 的 history 适配器），
// 纯逻辑已由 vitest threadStore.test.ts 钉死，本闸量「真窗 reload 链」——三态各自骗过人：
// 灌不回＝持久化空转；根对不上照灌＝拿别工程的线程冒充；截枝不落盘＝用户看见的和模型记住的分家。
//
//  [1] 真发两轮 → reload ⇒ 线程原样灌回（两条用户消息在屏）＝持久化生效
//  [2] 存档根改成别工程 → reload ⇒ 诚实清空（0 条＋面板照起）＝⛔ 冒充
//  [3] 恢复两轮 → 仅会话截枝（rewound 落定）→ reload ⇒ 剪掉的不回魂（1 条）＝saveNow 穿透
//  [4] 新建 A/B 会话→往返切换→reload⇒历史不串，首轮 new、后续 resume 各自模型会话
//  [5] 默认旧档首轮 latest、绑定后 resume；坏档（'{broken'）⇒ 面板照起 0 条
//  [6] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
//
// 反向自证杠杆（摘掉必须红，手动验过一轮）：
//  · threadStore upsert 里摘掉 write(…) ⇒ [1] 红（落不了盘，reload 后 0 条）；
//  · CheckpointDock 摘掉 saveNow() 调用 ⇒ [3] 红（截枝只活在内存，reload 回魂）。

const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const PORT = 1592;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

const THREAD_KEY = 'vv-ai-thread';
const NOW = Date.now();
const CPS = [
  { id: 2, userOrdinal: 2, at: NOW, prompt: '乙轮', codeAvailable: true, why: null, sessionAlive: true },
  { id: 1, userOrdinal: 1, at: NOW - 60000, prompt: '甲轮', codeAvailable: true, why: null, sessionAlive: true },
];

/** 真发一句话并跑完（可模拟 prepare 回执绑定模型会话），与 r425 同一条假宿主链。 */
async function runRound(page, text, binding) {
  const before = await page.evaluate(() => window.__vvHost.hist.agentRuns.length);
  await page.evaluate((t2) => {
    const ta = document.querySelector('[data-workbench-ai-panel] textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, t2);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    [...document.querySelectorAll('[data-workbench-ai-panel] button')].find((b) => /发送|Send/.test(b.textContent || '')).click();
  }, text);
  await page.waitForFunction((n) => window.__vvHost.hist.agentRuns.length > n, before, { timeout: 8000 });
  const sid = await page.evaluate((n) => window.__vvHost.hist.agentRuns[n].sessionId, before);
  await page.evaluate(({ s, b }) => {
    if (b) window.__vvHost.pushAgentEvent({ sessionId: s, type: 'session-bound', localThreadId: b.localThreadId, ocSessionId: b.ocSessionId });
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'text', text: '答：' + s.slice(0, 4) });
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'done', exitCode: 0 });
  }, { s: sid, b: binding });
  await page.waitForFunction(() => document.querySelector('[data-workbench-ai-panel] textarea')?.disabled === false, { timeout: 5000 });
  return page.evaluate((n) => window.__vvHost.hist.agentRuns[n], before);
}

async function createThread(page) {
  await page.click('[data-workbench-ai-thread-new]');
  await page.waitForFunction(() => document.querySelector('[data-workbench-ai-thread-select]')?.value !== 'default', { timeout: 5000 });
  return page.evaluate(() => document.querySelector('[data-workbench-ai-thread-select]').value);
}

async function selectThread(page, id) {
  await page.selectOption('[data-workbench-ai-thread-select]', id);
  await page.waitForFunction((wanted) => document.querySelector('[data-workbench-ai-thread-select]')?.value === wanted
    && document.querySelector('[data-workbench-ai-thread-select]')?.disabled === false, id, { timeout: 5000 });
}

async function userTexts(page) {
  return page.evaluate(() => [...document.querySelectorAll('[data-workbench-ai-user-message]')].map((x) => x.textContent || ''));
}

/** reload → 等壳起＋AI 面板在 → 交回屏上用户消息文本串。 */
async function reloadAndRead(page) {
  await UI.boot(page, APP_URL, { reload: true, marker: 'a.card' });
  await page.waitForSelector('[data-workbench-ai-panel]', { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1200));   // history load＝异步灌回（小窗，⛔ 长等）
  return page.evaluate(() => [...document.querySelectorAll('[data-workbench-ai-user-message]')].map((x) => x.textContent || ''));
}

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
    await DH.installFakeHost(page, { seedId: 'r427' + Date.now(), tauri: true, checkpoints: CPS, files: { 'a.v': 'module a;\nendmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await page.waitForSelector('[data-workbench-ai-panel] textarea', { timeout: 15000 });

    // ── [1] 真发两轮 → reload ⇒ 原样灌回 ────────────────────────────────────
    await runRound(page, '甲轮问题');
    await runRound(page, '乙轮问题');
    await new Promise((r) => setTimeout(r, 600));   // history append 是异步落盘
    const stored1 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), THREAD_KEY);
    const s1 = await reloadAndRead(page);
    if (stored1 && stored1.root === '/fake/project' && s1.length === 2 && s1[0].includes('甲轮') && s1[1].includes('乙轮')) {
      ok('[1] 真发两轮→reload⇒线程原样灌回（存档根＝当前根）');
    } else bad('[1] 持久化灌回', JSON.stringify({ stored: !!stored1, root: stored1?.root, texts: s1 }).slice(0, 240));

    // ── [2] 存档根对不上 ⇒ 诚实清空（⛔ 拿别工程线程冒充） ────────────────────
    await page.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k) || 'null'); if (!s) throw new Error('存档缺席＝[1] 已红，本格无从演'); s.root = '/other/project'; localStorage.setItem(k, JSON.stringify(s)); }, THREAD_KEY);
    const s2 = await reloadAndRead(page);
    const panelAlive2 = await page.evaluate(() => !!document.querySelector('[data-workbench-ai-panel] textarea'));
    if (s2.length === 0 && panelAlive2) ok('[2] 存档根对不上⇒诚实清空（0 条）＋面板照起');
    else bad('[2] 根守卫', JSON.stringify({ texts: s2, panelAlive2 }).slice(0, 200));

    // ── [3] 仅会话截枝 → reload ⇒ 剪掉的不回魂（saveNow 穿透） ───────────────
    await runRound(page, '甲轮问题');
    await runRound(page, '乙轮问题');
    await new Promise((r) => setTimeout(r, 600));
    await page.click('[data-workbench-ai-checkpoints]');
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-cp-row]').length === 2, { timeout: 6000 }).catch(() => { });
    await page.click('[data-vv-cp-rewind="2:session"]');
    await page.waitForFunction(() => window.__vvHost.hist.invokes.some((i) => i.cmd === 'agent_oc_rewind'), { timeout: 6000 }).catch(() => { });
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'rewound', cpId: 2, userOrdinal: 2 }));
    await page.waitForFunction(() => document.querySelectorAll('[data-workbench-ai-user-message]').length === 1, { timeout: 6000 }).catch(() => { });
    await new Promise((r) => setTimeout(r, 600));   // saveNow 穿透写
    const s3 = await reloadAndRead(page);
    if (s3.length === 1 && s3[0].includes('甲轮')) ok('[3] 截枝→reload⇒剪掉的不回魂（穿透到盘）');
    else bad('[3] 截枝穿透', JSON.stringify(s3).slice(0, 200));

    // ── [4] A/B 独立模型会话：new→resume，切换与 reload 都不串历史 ─────────────
    const threadA = await createThread(page);
    const runA1 = await runRound(page, 'A 首轮', { localThreadId: threadA, ocSessionId: 'oc-a' });
    await page.waitForFunction((id) => {
      const s = JSON.parse(localStorage.getItem('vv-ai-thread:' + id) || 'null');
      return s?.ocSessionId === 'oc-a';
    }, threadA, { timeout: 5000 });

    const threadB = await createThread(page);
    const runB1 = await runRound(page, 'B 首轮', { localThreadId: threadB, ocSessionId: 'oc-b' });
    await page.waitForFunction((id) => {
      const s = JSON.parse(localStorage.getItem('vv-ai-thread:' + id) || 'null');
      return s?.ocSessionId === 'oc-b';
    }, threadB, { timeout: 5000 });

    await selectThread(page, threadA);
    const switchA = await userTexts(page);
    const runA2 = await runRound(page, 'A 第二轮', { localThreadId: threadA, ocSessionId: 'oc-a' });
    const afterReloadA = await reloadAndRead(page);
    const activeAfterReload = await page.evaluate(() => document.querySelector('[data-workbench-ai-thread-select]')?.value);
    const runA3 = await runRound(page, 'A 第三轮', { localThreadId: threadA, ocSessionId: 'oc-a' });

    await selectThread(page, threadB);
    const switchB = await userTexts(page);
    const runB2 = await runRound(page, 'B 第二轮', { localThreadId: threadB, ocSessionId: 'oc-b' });

    const isolated = threadA !== threadB
      && runA1.localThreadId === threadA && runA1.sessionMode === 'new' && !runA1.ocSessionId
      && runB1.localThreadId === threadB && runB1.sessionMode === 'new' && !runB1.ocSessionId
      && runA2.localThreadId === threadA && runA2.sessionMode === 'resume' && runA2.ocSessionId === 'oc-a'
      && runA3.localThreadId === threadA && runA3.sessionMode === 'resume' && runA3.ocSessionId === 'oc-a'
      && runB2.localThreadId === threadB && runB2.sessionMode === 'resume' && runB2.ocSessionId === 'oc-b'
      && switchA.length === 1 && switchA[0].includes('A 首轮')
      && switchB.length === 1 && switchB[0].includes('B 首轮')
      && activeAfterReload === threadA && afterReloadA.length === 2
      && afterReloadA[0].includes('A 首轮') && afterReloadA[1].includes('A 第二轮');
    if (isolated) ok('[4] A/B 新建与往返切换独立；reload 后仍 resume 各自模型会话');
    else bad('[4] 会话隔离', JSON.stringify({ threadA, threadB, runA1, runB1, runA2, runA3, runB2, switchA, switchB, activeAfterReload, afterReloadA }).slice(0, 900));

    // ── [5] 默认旧档 latest 兼容＋绑定后 resume；坏档不炸面板 ──────────────────
    await selectThread(page, 'default');
    const defaultTexts = await userTexts(page);
    const runDefault1 = await runRound(page, '默认会话首轮', { localThreadId: 'default', ocSessionId: 'oc-default' });
    await page.waitForFunction(() => {
      const s = JSON.parse(localStorage.getItem('vv-ai-thread') || 'null');
      return s?.ocSessionId === 'oc-default';
    }, null, { timeout: 5000 });
    const runDefault2 = await runRound(page, '默认会话第二轮', { localThreadId: 'default', ocSessionId: 'oc-default' });
    if (defaultTexts.length === 1 && defaultTexts[0].includes('甲轮')
      && runDefault1.localThreadId === 'default' && runDefault1.sessionMode === 'latest' && !runDefault1.ocSessionId
      && runDefault2.localThreadId === 'default' && runDefault2.sessionMode === 'resume' && runDefault2.ocSessionId === 'oc-default') {
      ok('[5a] 默认旧档首轮 latest，绑定后下一轮 resume');
    } else bad('[5a] 默认会话兼容', JSON.stringify({ defaultTexts, runDefault1, runDefault2 }).slice(0, 500));

    await page.evaluate((k) => localStorage.setItem(k, '{broken'), THREAD_KEY);
    const s5 = await reloadAndRead(page);
    const panelAlive5 = await page.evaluate(() => !!document.querySelector('[data-workbench-ai-panel] textarea'));
    if (s5.length === 0 && panelAlive5) ok('[5b] 坏档⇒当没有（面板照起 0 条）');
    else bad('[5b] 坏档兜底', JSON.stringify({ texts: s5, panelAlive5 }).slice(0, 200));

    // ── [6] 卫生格 ─────────────────────────────────────────────────────────
    if (perr.length === 0 && net.length === 0) ok('[6] 全程无 pageerror、无 4xx/5xx');
    else bad('[6] 卫生', `perr=${perr.slice(0, 2).join('|')} net=${net.slice(0, 2).join('|')}`);

    await browser.close();
    server.kill();
  } catch (e) {
    bad('[FATAL] 闸门自己出岔', e && e.stack ? e.stack.slice(0, 500) : e);
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log(`\nr427 线程持久化三态闸：pass=${pass} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
})();
