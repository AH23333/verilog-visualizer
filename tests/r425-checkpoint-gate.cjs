// Agent 地基线·批②第二块 闸门：**检查点三档回滚**（名册到屏到调用，落定才截枝）。
//
// 为什么要有这颗：回滚是三件真事的组合——①名册要真从宿主问到并照真念（可退性/为什么）；
// ②按下去要真调 agent_oc_rewind（id/mode 一对）；③「仅会话」的**落定**（rewound 事件）必须
// 把屏幕线程真截短——模型记住的与用户看见的同一段，⛔ 两张皮。纯逻辑已由
// vitest checkpointRewind.test.ts 钉死，本闸量「事件到屏到手」。
//
//  [1] 点开回滚坞 ⇒ 名册三行新→旧；可退性照念（id2 无影子=代码/两者停用＋data-vv-cp-nocode，
//      id1 会话断=会话/两者停用＋data-vv-cp-dead）
//  [2] 点 id1「仅代码」⇒ invoke agent_oc_rewind {id:1,mode:'code'}＋回执笔记上屏＋busy 收口
//  [3] 两轮真会话后点 id3「仅会话」⇒ invoke 后**推 rewound{userOrdinal:2}**⇒线程真截到 1 轮
//      （「第二轮问题」从屏上消失）＋读数笔记＋busy 收口
//  [4] 回滚被拒（rewindFail）⇒ ⚠ 笔记留住＋busy 收口（按钮重新可点）——⛔ 静默吞
//  [5] 推 error(context:'revert') ⇒ ⚠ 笔记＋busy 收口（在途枪清账）
//  [6] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
//
// 反向自证杠杆（摘掉必须红，手动验过一轮）：
//  · 摘掉 AIPanel 的 <CheckpointDock> 挂载行 ⇒ [1] 红（按钮不在场）；
//  · 摘掉 CheckpointDock 的 truncateAtUserOrdinal 调用 ⇒ [3] 红（线程不截）；
//  · 摘掉假宿主的 agent_oc_rewind 桩 ⇒ [2] 红（invoke 没落账）。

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
const PORT = 1584;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

const NOW = Date.now();
const CPS = [
  { id: 3, userOrdinal: 2, at: NOW, prompt: '第二轮问题', codeAvailable: true, why: null, sessionAlive: true },
  { id: 2, userOrdinal: 2, at: NOW - 60000, prompt: '搞砸的那轮', codeAvailable: false, why: '工程不在 git 仓库里（影子 commit 无的放矢）', sessionAlive: true },
  { id: 1, userOrdinal: 1, at: NOW - 120000, prompt: '第一轮问题', codeAvailable: true, why: null, sessionAlive: false },
];

/** 发一句话并把它跑完（推 text＋done 收口），交回本轮 sid。 */
async function runRound(page, text) {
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
  await page.evaluate((s) => {
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'text', text: '答：' + s.slice(0, 4) });
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'done', exitCode: 0 });
  }, sid);
  return sid;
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
    await DH.installFakeHost(page, { seedId: 'r425' + Date.now(), tauri: true, checkpoints: CPS, files: { 'a.v': 'module a;\nendmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await page.waitForSelector('[data-workbench-ai-panel] textarea', { timeout: 15000 });

    // ── [1] 回滚坞开合＋名册照真念 ───────────────────────────────────────────
    await page.click('[data-workbench-ai-checkpoints]');
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-cp-row]').length === 3, { timeout: 6000 }).catch(() => { });
    const s1 = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-vv-cp-row]')].map((r) => r.getAttribute('data-vv-cp-row'));
      const btn = (id, mode) => document.querySelector(`[data-vv-cp-rewind="${id}:${mode}"]`);
      return {
        inbox: !!document.querySelector('[data-vv-cp-inbox][role="region"]'),
        inlineInHost: !!document.querySelector('[data-workbench-ai-checkpoints-host] [data-vv-cp-inbox]')
          && getComputedStyle(document.querySelector('[data-vv-cp-inbox]')).position !== 'fixed'
          && getComputedStyle(document.querySelector('[data-vv-cp-inbox]')).position !== 'absolute',
        noOverflow: (() => {
          const el = document.querySelector('[data-vv-cp-inbox]');
          return !!el && el.clientWidth <= 680 && el.scrollWidth <= el.clientWidth + 1
            && [...el.querySelectorAll('[data-vv-cp-row]')].every((r) => r.scrollWidth <= r.clientWidth + 1);
        })(),
        width: document.querySelector('[data-vv-cp-inbox]')?.clientWidth || 0,
        rows,
        nocode: !!document.querySelector('[data-vv-cp-nocode]'),
        dead: !!document.querySelector('[data-vv-cp-dead]'),
        id2CodeDisabled: btn(2, 'code')?.disabled === true,
        id2BothDisabled: btn(2, 'both')?.disabled === true,
        id2SessionEnabled: btn(2, 'session')?.disabled === false,
        id1SessionDisabled: btn(1, 'session')?.disabled === true,
        id1CodeEnabled: btn(1, 'code')?.disabled === false,
        id3AllEnabled: btn(3, 'session')?.disabled === false && btn(3, 'code')?.disabled === false && btn(3, 'both')?.disabled === false,
      };
    });
    if (s1.inbox && s1.inlineInHost && s1.noOverflow && s1.rows.join(',') === '3,2,1' && s1.nocode && s1.dead && s1.id2CodeDisabled && s1.id2BothDisabled && s1.id2SessionEnabled && s1.id1SessionDisabled && s1.id1CodeEnabled && s1.id3AllEnabled) {
      ok('[1] 会话内名册三行新→旧＋可退性照念＋窄栏零横溢', `width=${s1.width}`);
    } else bad('[1] 会话内名册与可退性', JSON.stringify(s1));

    await page.click('[data-vv-cp-close]');
    await page.waitForFunction(() => !document.querySelector('[data-vv-cp-inbox]'), { timeout: 3000 }).catch(() => { });
    const closed = await page.evaluate(() => document.querySelector('[data-workbench-ai-checkpoints]')?.getAttribute('aria-expanded') === 'false');
    await page.click('[data-workbench-ai-checkpoints]');
    await page.waitForSelector('[data-vv-cp-inbox]', { timeout: 5000 });
    if (closed && await page.isVisible('[data-vv-cp-inbox]')) ok('[1b] 会话内回溯可显式收起并原路重开');
    else bad('[1b] 收起/重开', `closed=${closed}`);

    // ── [2] 仅代码：invoke 真发（id/mode 一对）＋回执上屏＋busy 收口 ──────────
    await page.click('[data-vv-cp-rewind="1:code"]');
    await page.waitForFunction(() => window.__vvHost.hist.invokes.some((i) => i.cmd === 'agent_oc_rewind'), { timeout: 6000 }).catch(() => { });
    await page.waitForFunction(() => !!document.querySelector('[data-vv-cp-note]'), { timeout: 6000 }).catch(() => { });
    const s2 = await page.evaluate(() => ({
      call: window.__vvHost.hist.invokes.find((i) => i.cmd === 'agent_oc_rewind'),
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
      busyGone: document.querySelector('[data-vv-cp-rewind="1:code"]')?.disabled === false,
    }));
    if (s2.call && s2.call.args.id === 1 && s2.call.args.mode === 'code' && s2.note.includes('已回滚') && s2.busyGone) {
      ok('[2] 仅代码⇒invoke {id:1,code}＋回执上屏＋busy 收口', s2.note.slice(0, 40));
    } else bad('[2] 仅代码调起', JSON.stringify(s2).slice(0, 300));

    // ── [3] 仅会话：落定（rewound）才把线程真截短 ───────────────────────────
    await runRound(page, '第一轮问题');
    await runRound(page, '第二轮问题');
    // ⚠ 判据只看**用户消息锚**（data-workbench-ai-user-message）：会话内回溯名册行本身就印着
    //   「第二轮问题」话头——拿 body 全文比＝截枝成了也被自己的名册行骗红（初跑实测踩空）。
    const userCount0 = await page.evaluate(() => document.querySelectorAll('[data-workbench-ai-user-message]').length);
    await page.click('[data-vv-cp-rewind="3:session"]');
    await page.waitForFunction(() => window.__vvHost.hist.invokes.filter((i) => i.cmd === 'agent_oc_rewind').length >= 2, { timeout: 6000 }).catch(() => { });
    await page.waitForFunction(() => document.querySelector('[data-workbench-ai-thread-select]')?.disabled === true, { timeout: 3000 }).catch(() => { });
    const switchLocked = await page.evaluate(() => ({
      select: document.querySelector('[data-workbench-ai-thread-select]')?.disabled === true,
      create: document.querySelector('[data-workbench-ai-thread-new]')?.disabled === true,
    }));
    // 落定事件推回（真身＝sidecar→Rust 合并推；假宿主由闸推——「落定才截枝」这半程必须真演）
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'rewound', cpId: 3, userOrdinal: 2 }));
    await page.waitForFunction(() => document.querySelectorAll('[data-workbench-ai-user-message]').length === 1, { timeout: 6000 }).catch(() => { });
    const s3 = await page.evaluate(() => ({
      userTexts: [...document.querySelectorAll('[data-workbench-ai-user-message]')].map((x) => x.textContent || ''),
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
      busyGone: document.querySelector('[data-vv-cp-rewind="3:session"]')?.disabled === false,
      switchReleased: document.querySelector('[data-workbench-ai-thread-select]')?.disabled === false,
    }));
    const truncated = s3.userTexts.length === 1 && s3.userTexts[0].includes('第一轮问题');
    if (switchLocked.select && switchLocked.create) ok('[3a] 回滚落定前禁用会话切换与新建');
    else bad('[3a] 回滚在途切换闸', JSON.stringify(switchLocked));
    if (userCount0 === 2 && truncated && s3.note.includes('代码文件没动') && s3.busyGone && s3.switchReleased) {
      ok('[3] 仅会话＋落定⇒线程真截到第 1 轮＋读数上屏＋busy/切换闸收口');
    } else bad('[3] 仅会话截枝', JSON.stringify({ userCount0, ...s3 }).slice(0, 300));

    // ── [4] 回滚被拒：⚠ 留住＋busy 收口（⛔ 静默吞） ─────────────────────────
    await page.evaluate(() => { window.__vvState.rewindFail = '第 3 号检查点属于上一个 opencode 会话（sidecar 重启过）——只能回滚代码'; });
    await page.click('[data-vv-cp-rewind="3:session"]');
    await page.waitForFunction(() => (document.querySelector('[data-vv-cp-note]')?.textContent || '').includes('sidecar 重启过'), { timeout: 6000 }).catch(() => { });
    const s4 = await page.evaluate(() => ({
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
      busyGone: document.querySelector('[data-vv-cp-rewind="3:session"]')?.disabled === false,
    }));
    if (s4.note.startsWith('⚠') && s4.note.includes('sidecar 重启过') && s4.busyGone) {
      ok('[4] 拒单⇒⚠ 可读留住＋busy 收口');
    } else bad('[4] 拒单可读', JSON.stringify(s4).slice(0, 240));
    await page.evaluate(() => { delete window.__vvState.rewindFail; });

    // ── [5] revert 链路失败事件：在途枪清账＋⚠（⛔ 挂账留到下一枪误补） ──────
    await page.click('[data-vv-cp-rewind="3:session"]');
    await page.waitForFunction(() => window.__vvHost.hist.invokes.filter((i) => i.cmd === 'agent_oc_rewind').length >= 4, { timeout: 6000 }).catch(() => { });
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'error', message: '会话回滚失败：会话里没有第 2 条用户消息', context: 'revert' }));
    await page.waitForFunction(() => (document.querySelector('[data-vv-cp-note]')?.textContent || '').includes('会话回滚失败'), { timeout: 6000 }).catch(() => { });
    const s5 = await page.evaluate(() => ({
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
      busyGone: document.querySelector('[data-vv-cp-rewind="3:session"]')?.disabled === false,
      stillKept: [...document.querySelectorAll('[data-workbench-ai-user-message]')].some((x) => (x.textContent || '').includes('第一轮问题')),
    }));
    if (s5.note.startsWith('⚠') && s5.note.includes('会话回滚失败') && s5.busyGone && s5.stillKept) {
      ok('[5] revert 失败事件⇒⚠ 上屏＋在途枪清账（线程不被误截）');
    } else bad('[5] revert 失败面', JSON.stringify(s5).slice(0, 240));

    // ── [5b] 旧检查点序号与屏幕对不上：⛔ 假装截成功 ─────────────────────────
    await page.click('[data-vv-cp-rewind="3:session"]');
    await page.waitForFunction(() => window.__vvHost.hist.invokes.filter((i) => i.cmd === 'agent_oc_rewind').length >= 5, { timeout: 6000 }).catch(() => { });
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'rewound', cpId: 3, userOrdinal: 3 }));
    await page.waitForFunction(() => (document.querySelector('[data-vv-cp-note]')?.textContent || '').includes('历史没有改动'), { timeout: 6000 }).catch(() => { });
    const s5b = await page.evaluate(() => ({
      note: document.querySelector('[data-vv-cp-note]')?.textContent || '',
      busyGone: document.querySelector('[data-vv-cp-rewind="3:session"]')?.disabled === false,
      stillKept: [...document.querySelectorAll('[data-workbench-ai-user-message]')].some((x) => (x.textContent || '').includes('第一轮问题')),
    }));
    if (s5b.note.startsWith('⚠') && s5b.note.includes('历史没有改动') && s5b.busyGone && s5b.stillKept) {
      ok('[5b] 屏幕序号对不上⇒⚠ 明说历史没有改动（不伪造成功）');
    } else bad('[5b] 序号漂移假成功面', JSON.stringify(s5b).slice(0, 240));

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
  console.log(`\nr425 检查点三档回滚闸：pass=${pass} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
})();
