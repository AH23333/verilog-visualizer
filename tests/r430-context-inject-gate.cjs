// Agent 地基线·批②块⑤ 闸门 r430：**工作现场随行 prompt**（采集→透传→开关，事件到屏到手）。
//
// 为什么要有这颗：块⑤治「agent 看不见用户屏幕」的病——「改一下这个文件」里的「这个」
// 以前是哑的。现在要：发话时当前文件/选区/工程树清单采成结构化 context，挂 agentRun args
// 透传（sidecar 排版进 prompt 尾部）；用户面一颗开关（默认开）管住整颗注入。
// 纯逻辑（walkContextTree 帽咬/workbenchFocus 粘性/formatContextBlock 排版）已由 vitest
// agentContext.test.ts＋opencodeBridge.test.ts 钉死，本闸量「现场采集到 RPC 参数」这一跳。
//
//  [1] 默认开：开 src 格 a.v（Monaco 注册进台账）→ 点进 AI 输入框发话（⚠ 此刻活动格已是
//      AI 面板——粘性的活证：非 src 抢焦点不清台账）⇒ hist.agentRuns[0].context 带
//      focus.path='a.v'＋tree.files 含 a.v/sub/b.v；prompt 字段只带用户的话（现场⛔ 夹进
//      prompt 文本——拼装归 sidecar，本闸量结构化字段这一跳）
//  [2] 编辑器里框选第 1 行（真键盘 Ctrl+Home＋Shift+Down）→ 发话 ⇒ context.focus.selection
//      带 startLine:1＋正文含 'module a;'（Monaco getSelection 真源这一跳）
//  [3] 点「现场」钮关掉 ⇒ aria-pressed false＋再发话 ⇒ agentRuns[2] **没有** context 键
//      （字段缺席＝「没采」，⛔ 带空壳——反向臂一：摘掉开关＝这格红）
//  [4] 再点开 ⇒ 发话 ⇒ context 回来（focus.path 还在——开关真双向，⛔ 单向棘轮）
//  [5] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
//
// 反向自证杠杆（摘掉必须红）：
//  · 摘掉 agentAdapter 的 collectAgentContext 调用 ⇒ [1] 红（context 永远缺席）；
//  · 摘掉 SourcePanel 的 registerSourceEditor ⇒ [1] 红（focus 永远 null）；
//  · 摘掉 workbenchFocus 的粘性（非 src 也清）⇒ [1] 红（发话时活动格是 AI 面板）；
//  · 摘掉开关（恒开/恒关）⇒ [3]/[4] 红；
//  · 摘掉 agentHost.run 的 context 透传 ⇒ [1] 红（RPC 参数里没有）。

const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const PORT = 1586;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

/** 点侧栏树一颗叶子（r370 clickSideLeaf 同款：沿途点开文件夹、每层等子行真到场）。 */
const clickSideLeaf = async (page, kind, rel) => {
  const res = await page.evaluate(async ({ k, segs }) => {
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const sec = document.querySelector(`[data-workbench-section="${k}"]`);
    if (!sec) return { ok: false, why: `节缺席：${k}` };
    const rows = () => [...sec.querySelectorAll('.ide-node')];
    const rowOf = (name, wantDir) => rows().find((x) => {
      const nm = x.querySelector('.ide-node-name');
      if (!nm || (nm.textContent || '').trim() !== name) return false;
      return wantDir ? !!x.querySelector('.codicon-folder') : !x.querySelector('.codicon-folder');
    });
    const exists = (name) => rows().some((x) => ((x.querySelector('.ide-node-name') || {}).textContent || '').trim() === name);
    for (let i = 0; i < segs.length - 1; i++) {
      const dir = rowOf(segs[i], true);
      if (!dir) return { ok: false, why: `文件夹行找不到：${segs[i]}` };
      if (!dir.querySelector('.ide-chevron.ide-chevron-open')) {
        dir.click();
        let seen = false;
        for (let w = 0; w < 20 && !seen; w++) { await nap(120); seen = exists(segs[i + 1]); }
        if (!seen) return { ok: false, why: `点开「${segs[i]}」后子行没出现：${segs[i + 1]}` };
      }
    }
    const leaf = rowOf(segs[segs.length - 1], false);
    if (!leaf) return { ok: false, why: '叶子行找不到：' + segs.join('/') };
    leaf.click();
    return { ok: true };
  }, { k: kind, segs: rel.split('/') });
  return !!res && res.ok === true ? true : (console.log(`        (clickSideLeaf miss: ${(res && res.why) || JSON.stringify(res)})`), false);
};

/** 发一句话并推 done 收口（Send 在 running 时停用——不收口下一句发不出），交回本轮在 agentRuns 的下标。 */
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
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'text', text: '答' });
    window.__vvHost.pushAgentEvent({ sessionId: s, type: 'done', exitCode: 0 });
  }, sid);
  return before;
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
    await DH.installFakeHost(page, { seedId: 'r430' + Date.now(), tauri: true, files: { 'a.v': 'module a;\nendmodule\n', 'sub/b.v': 'module b;\nendmodule\n' } });
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await page.waitForSelector('[data-workbench-ai-panel] textarea', { timeout: 15000 });

    // ── [1] 默认开＋focus/tree 随行（粘性活证：发话时活动格＝AI 面板） ─────────
    if (!(await clickSideLeaf(page, 'src', 'a.v'))) { bad('[1] 前置', '侧栏叶子 a.v 点不到'); throw new Error('[1] 前置失败'); }
    await page.waitForSelector('[data-workbench-source] .monaco-editor', { timeout: 60000 });
    const i1 = await runRound(page, '看看这颗文件');
    const s1 = await page.evaluate((n) => {
      const r = window.__vvHost.hist.agentRuns[n] || {};
      const f = r.context?.focus;
      return {
        prompt: r.prompt, hasCtx: 'context' in r,
        focusPath: f?.path ?? null,
        // ⚠ `?? 'ABSENT'` 会把 null 吃掉——「键缺席」与「键在值 null」（没框选）必须分开
        sel: f ? ('selection' in f ? f.selection : 'ABSENT') : 'NO_FOCUS',
        tree: r.context?.tree?.files ?? [],
        rc: r.context?.recentChanges ?? 'ABSENT',   // 假宿主没有 Rust 补段——照实缺席
      };
    }, i1);
    const treeOk = Array.isArray(s1.tree) && s1.tree.includes('a.v') && s1.tree.includes('sub/b.v');
    if (s1.hasCtx && s1.focusPath === 'a.v' && s1.sel === null && treeOk && s1.prompt === '看看这颗文件' && s1.rc === 'ABSENT') {
      ok('[1] 默认开：focus.path＋tree 双段随行（点进 AI 框后焦点粘性仍在）；prompt 只带用户的话');
    } else bad('[1] 现场随行', JSON.stringify(s1).slice(0, 300));

    // ── [2] 框选第 1 行 → 选区随行（Monaco getSelection 真源这一跳） ───────────
    await page.click('[data-workbench-source] .view-lines');
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+ArrowDown');
    const i2 = await runRound(page, '选区什么意思');
    const s2 = await page.evaluate((n) => {
      const r = window.__vvHost.hist.agentRuns[n] || {};
      return { sel: r.context?.focus?.selection ?? null, focusPath: r.context?.focus?.path ?? null };
    }, i2);
    if (s2.focusPath === 'a.v' && s2.sel && s2.sel.startLine === 1 && typeof s2.sel.text === 'string' && s2.sel.text.includes('module a;')) {
      ok('[2] 框选第 1 行 ⇒ selection 随行（startLine:1＋正文含 module a;）');
    } else bad('[2] 选区随行', JSON.stringify(s2).slice(0, 300));

    // ── [3] 开关关 ⇒ context 键整颗缺席（反向臂一） ─────────────────────────
    await page.click('[data-workbench-ai-context-toggle]');
    const pressed3 = await page.evaluate(() => document.querySelector('[data-workbench-ai-context-toggle]')?.getAttribute('aria-pressed'));
    const i3 = await runRound(page, '第三句');
    const s3 = await page.evaluate((n) => {
      const r = window.__vvHost.hist.agentRuns[n] || {};
      return { hasCtx: 'context' in r, ls: localStorage.getItem('vvh.ai.contextInject') };
    }, i3);
    if (pressed3 === 'false' && !s3.hasCtx && s3.ls === '0') {
      ok('[3] 开关关 ⇒ context 字段整颗缺席（⛔ 带空壳）＋台账落 0');
    } else bad('[3] 开关关', JSON.stringify({ pressed3, ...s3 }));

    // ── [4] 开关再开 ⇒ context 回来（真双向） ───────────────────────────────
    await page.click('[data-workbench-ai-context-toggle]');
    const i4 = await runRound(page, '第四句');
    const s4 = await page.evaluate((n) => {
      const r = window.__vvHost.hist.agentRuns[n] || {};
      return { hasCtx: 'context' in r, focusPath: r.context?.focus?.path ?? null, ls: localStorage.getItem('vvh.ai.contextInject') };
    }, i4);
    if (s4.hasCtx && s4.focusPath === 'a.v' && s4.ls === '1') {
      ok('[4] 开关再开 ⇒ context 回来且 focus 照在（真双向，⛔ 单向棘轮）');
    } else bad('[4] 开关再开', JSON.stringify(s4));

    // ── [5] 卫生 ────────────────────────────────────────────────────────────
    if (perr.length === 0 && net.length === 0) ok('[5] 卫生：无 pageerror / 无 ≥400');
    else bad('[5] 卫生', JSON.stringify({ perr: perr.slice(0, 3), net: net.slice(0, 3) }));
  } catch (e) {
    bad('fatal', e && e.message ? e.message : String(e));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
    UI.reapViteByPort(PORT);
  }
  console.log(`\nr430 结果：${pass} 过 / ${fail} 红`);
  process.exit(fail > 0 ? 1 : 0);
})();
