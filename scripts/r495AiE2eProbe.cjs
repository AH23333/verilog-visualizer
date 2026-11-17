#!/usr/bin/env node
/**
 * R495 用户反馈⑦·AI 端到端（第二段）：真实用户视角——AI 面板多轮全流程。
 *   轮①（从 0 构建）：发话让 agent 在工程根创建 counter.v → 审批卡真点（oc 三钮/mcp 三档族通吃）
 *                     → 断言盘上工件（文件真在＋module counter＋8 位特征）。
 *   轮②（修改）：    改 16 位 → 断言盘上内容真变（16 位特征＋与轮①快照不同）。
 *   轮③（分析）：    纯问答 → 断言助手消息在场且有实文（data-workbench-ai-assistant-message 锚，
 *                     UserMessage 对位补——#153 纪律：data 锚＝闸数消息的活口）。
 *
 * 后端＝opencode（仓 node_modules opencode-ai 1.19.5，sidecar 解析序第 2 档），
 * 模型＝opencode/glm-5.3-flash-free（冒烟已过）。审批偏好序：once > session > allow >
 * permanent > always（⛔ reject/deny）。运行中信号＝Cancel 钮（.codicon-debug-stop）的
 * disabled 反相——钮恒渲染（@assistant-ui createActionButton 只停用不卸载），只在跑时
 * enabled；上一轮未收口时 Send 真禁用（禁用＝连 onClick 都没有，点击＝空操作——轮②
 * 18:11:29 点击被吞、trace 无 agentRun 实锤），sendRound 先等闲再点＋验证提交真吃掉。
 * 逐轮增量写 .tmpbuild/r495-ai-e2e.json——超时/中断也有读数。
 * 用法：node scripts/r495AiE2eProbe.cjs --out r495-ai-e2e
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = opt('--cdp', 'http://127.0.0.1:9222');
const OUT_NAME = opt('--out', 'r495-ai-e2e');
const MODEL = opt('--model', 'opencode/glm-5.3-flash-free');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAST_PROJECT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.verilogviz.app', 'last-project.json');
const APPROVAL_PREF = ['once', 'session', 'allow', 'permanent', 'always'];

async function currentPage(browser) {
  const ctx = browser.contexts()[0];
  return ctx.pages().find((p) => /app\.html|doc\.html/.test(p.url())) || ctx.pages()[0];
}
async function rpc(page, method, args) {
  const id = `r495a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return page.evaluate(({ id, method, args }) => new Promise((resolve) => {
    const finish = (v) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(v); };
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.id === id && (d.vvh === 'res' || d.vvh === 'doc' || d.vvh === 'push')) finish(d);
    };
    const timer = setTimeout(() => finish({ id, timeout: true, method }), 25000);
    window.addEventListener('message', onMsg);
    try {
      const p = window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id, method, args }) });
      if (p && p.catch) p.catch((e) => finish({ id, invokeError: String(e), method }));
    } catch (e) { finish({ id, invokeError: String(e), method }); }
  }), { id, method, args });
}
const approveAny = (page) => page.evaluate((pref) => {
  let clicked = 0;
  for (const card of document.querySelectorAll('[data-vv-approval]')) {
    const btns = [...card.querySelectorAll('[data-vv-approval-btn]')];
    const pick = pref.map((v) => btns.find((b) => b.getAttribute('data-vv-approval-btn') === v)).find(Boolean);
    const btn = pick || btns.find((b) => { const v = b.getAttribute('data-vv-approval-btn'); return v !== 'deny' && v !== 'reject'; });
    if (btn) { btn.click(); clicked++; }
  }
  return clicked;
}, APPROVAL_PREF);
const readAi = (page) => page.evaluate(() => {
  const panel = document.querySelector('[data-workbench-ai-panel]');
  if (!panel) return { panel: false };
  const asstEls = [...panel.querySelectorAll('[data-workbench-ai-assistant-message]')];
  return {
    panel: true,
    user: panel.querySelectorAll('[data-workbench-ai-user-message]').length,
    asst: asstEls.length,
    tools: panel.querySelectorAll('[data-workbench-ai-tool]').length,
    lastAsstLen: asstEls.length ? (asstEls[asstEls.length - 1].textContent || '').trim().length : 0,
    running: (() => { const b = panel.querySelector('.codicon-debug-stop')?.closest('button'); return !!(b && b.disabled === false); })(),
    modelErr: !!panel.querySelector('[data-workbench-ai-model-error]'),
    approvalsPending: !!panel.querySelector('[data-workbench-ai-approvals]'),
    backend: panel.querySelector('[data-workbench-ai-backend]')?.value ?? null,
    model: panel.querySelector('[data-workbench-ai-model]')?.value ?? null,
  };
});
async function waitForSettled(page, capMs) {
  // 轮次收口＝Cancel 钮 disabled（真信号——.codicon-debug-stop 在场≠在跑，disabled 才是）
  const deadline = Date.now() + capMs;
  while (Date.now() < deadline) {
    const ai = await readAi(page);
    if (ai.panel && !ai.running) return true;
    await sleep(700);
  }
  return false;
}
async function sendRound(page, text) {
  // 上一轮未收口时 Send 真禁用（禁用＝无 onClick，点击空操作）——先等闲再点，点完验证提交真吃掉
  await waitForSettled(page, 180000);
  await page.locator('[data-workbench-ai-panel] textarea').first().fill(text);
  const clickSend = () => page.evaluate(() => {
    const panel = document.querySelector('[data-workbench-ai-panel]');
    const btn = panel && [...panel.querySelectorAll('button')].find((b) => b.querySelector('.codicon-send'));
    if (btn) btn.click();
  });
  const before = (await readAi(page)).user;   // 点前计数（点后取会把首轮成功误判成没吃掉→双发）
  await clickSend();
  let sent = false;
  for (let i = 0; i < 14 && !sent; i++) { await sleep(900); sent = (await readAi(page)).user > before; }
  if (!sent) {
    // 没吃掉＝上一轮尾巴比预想长——等闲重点一次
    await waitForSettled(page, 180000);
    await page.locator('[data-workbench-ai-panel] textarea').first().fill(text);
    await clickSend();
    for (let i = 0; i < 14; i++) { await sleep(900); if ((await readAi(page)).user > before) break; }
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const outPath = path.join(OUT, OUT_NAME + '.json');
  const result = { at: new Date().toISOString(), cdp: CDP, model: MODEL, items: [], rounds: {}, sections: {} };
  const flush = () => fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8');
  const item = (name, verdict, readings, note) => {
    result.items.push({ name, verdict: verdict === null ? 'UNPOINTED' : verdict ? 'PASS' : 'FAIL', readings, note: note || null });
    console.log(`[${result.items.at(-1).verdict}] ${name}`, note ? `— ${note}` : '');
    flush();
  };
  let browser = await chromium.connectOverCDP(CDP);
  let witness = null, originalRoot = null, lastProjectRaw = null;
  let page = null;
  const counterPath = () => witness && path.join(witness, 'counter.v');
  const counterText = () => { const p = counterPath(); try { return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; } catch { return null; } };
  try {
    const ver = await (await fetch(CDP + '/json/version')).json();
    result.webview = { Browser: ver.Browser };
    page = await currentPage(browser);
    const h = await page.evaluate(() => ({ ready: document.readyState, api: typeof window.acquireVsCodeApi, len: (document.body?.innerText || '').length }));
    item('页面在线', h.api === 'function' && h.len > 0, h);

    const st0 = await rpc(page, 'status', {});
    originalRoot = st0?.data?.projectRoot ?? null;
    if (fs.existsSync(LAST_PROJECT)) lastProjectRaw = fs.readFileSync(LAST_PROJECT, 'utf8');
    witness = path.join(os.tmpdir(), `r495-witness-a-${Date.now().toString(36)}`);
    fs.cpSync(path.join(ROOT, 'test_files', 'alu_top'), witness, { recursive: true });
    const exDir = path.join(ROOT, 'test_files', 'examples');
    for (const f of fs.readdirSync(exDir)) if (f.endsWith('.v') || f.endsWith('.sv')) fs.copyFileSync(path.join(exDir, f), path.join(witness, f));
    const swap = await page.evaluate(async (newRoot) => {
      try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
      catch (e) { return { ok: false, error: String(e) }; }
    }, witness);
    await sleep(1500);
    const st1 = await rpc(page, 'status', {});
    item('换根到仓外证人工程', swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-a-'),
      { rootAfter: st1?.data?.projectRoot ?? null });
    if (!(swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-a-')))
      throw new Error('换根失败 ⇒ 中止');

    // aux 开（toggle 翻转语义——点完验在场，不在再点一次）
    for (let i = 0; i < 3; i++) {
      const ai = await readAi(page);
      if (ai.panel) break;
      await page.click('[data-workbench-toggle-aux]', { timeout: 8000 }).then(() => {}, () => {});
      await sleep(900);
    }
    const ai0 = await readAi(page);
    item('aux 开 → AI 面板在场（data-workbench-ai-panel）', ai0.panel === true, ai0);

    // 后端切 opencode
    await page.selectOption('[data-workbench-ai-backend]', 'opencode').then(() => {}, () => {});
    await sleep(700);
    const aiB = await readAi(page);
    item('后端切到 opencode', aiB.backend === 'opencode', { backend: aiB.backend });

    // 模型配置（Enter 应用）
    await page.fill('[data-workbench-ai-model]', MODEL);
    await page.press('[data-workbench-ai-model]', 'Enter');
    await sleep(600);
    const aiM = await readAi(page);
    item(`模型配置 ${MODEL}`, aiM.model === MODEL && !aiM.modelErr, { model: aiM.model, modelErr: aiM.modelErr });

    // ---- 轮①：从 0 构建 counter.v ----
    {
      const t0 = Date.now();
      const deadline = t0 + 300000;
      let approvals = 0;
      let ai = aiM;
      await sendRound(page, '请在工程根目录直接创建文件 counter.v：一个 8 位向上计数器，posedge 时钟 clk，高电平有效异步复位 rst，输出 reg [7:0] q。请直接写文件，不要只给代码片段。');
      let r1Text = null;
      while (Date.now() < deadline) {
        approvals += await approveAny(page);
        r1Text = counterText();
        if (r1Text && /module\s+counter/i.test(r1Text) && /(7:0|\[7|WIDTH|8)/.test(r1Text)) { ai = await readAi(page); break; }
        ai = await readAi(page);
        await sleep(900);
      }
      // 轮真收口再读数（file 先落、正文后到——轮②竞速教训：收口前 Send 禁用、点击会被吞）
      await waitForSettled(page, 180000);
      ai = await readAi(page);
      const ok = !!(r1Text && /module\s+counter/i.test(r1Text) && /(7:0|\[7|WIDTH|8)/.test(r1Text));
      result.rounds.r1 = { ok, approvals, ms: Date.now() - t0, fileLen: r1Text ? r1Text.length : 0, ai };
      item('轮①（从 0 构建）：发话 → 审批点允 → counter.v 真落盘（module counter＋8 位特征）',
        ok, { approvals, ms: Date.now() - t0, fileLen: r1Text ? r1Text.length : 0, user: ai.user, asst: ai.asst, tools: ai.tools, modelErr: ai.modelErr },
        r1Text ? null : '盘上无工件——看 rounds.r1.ai 与审批读数定位（模型名/审批超时/写失败）');
      flush();

      // ---- 轮②：修改 16 位 ----
      if (ok) {
        const snapshot1 = r1Text;
        const t2 = Date.now();
        const deadline2 = t2 + 240000;
        let approvals2 = 0;
        let text2 = snapshot1;
        await sendRound(page, '请使用写文件工具把 counter.v 直接修改为 16 位向上计数器：reg [15:0] q、复位值 16\'d0，其余端口与行为不变。请直接修改文件，不要只给代码片段。');
        while (Date.now() < deadline2) {
          approvals2 += await approveAny(page);
          text2 = counterText();
          if (text2 && text2 !== snapshot1 && /(15:0|WIDTH\s*=\s*16|\[16|16'h)/.test(text2)) break;
          await sleep(900);
        }
        // 修改轮收口再读数
        await waitForSettled(page, 180000);
        const ai2 = await readAi(page);
        const ok2 = !!(text2 && text2 !== snapshot1 && /(15:0|WIDTH\s*=\s*16|\[16|16'h)/.test(text2));
        result.rounds.r2 = { ok: ok2, approvals: approvals2, ms: Date.now() - t2, fileLen: text2 ? text2.length : 0, ai: ai2 };
        item('轮②（修改）：counter.v 真改为 16 位（与轮①快照不同＋16 位特征）',
          ok2, { approvals: approvals2, ms: Date.now() - t2, fileLen: text2 ? text2.length : 0, user: ai2.user, asst: ai2.asst, tools: ai2.tools },
          ok2 ? null : '盘上内容未变成 16 位特征——看 rounds.r2');
        flush();

        // ---- 轮③：分析 ----
        {
          const t3 = Date.now();
          const deadline3 = t3 + 240000;
          let approvals3 = 0;
          let ai3 = null;
          await sendRound(page, '请分析 counter.v，简要说明它的功能、端口和复位行为。');
          while (Date.now() < deadline3) {
            approvals3 += await approveAny(page);
            ai3 = await readAi(page);
            if (ai3 && ai3.user >= 3 && ai3.asst >= 3 && ai3.lastAsstLen >= 20 && !ai3.running) break;
            await sleep(900);
          }
          const ok3 = !!(ai3 && ai3.user >= 3 && ai3.asst >= 3 && ai3.lastAsstLen >= 20 && !ai3.running);
          result.rounds.r3 = { ok: ok3, approvals: approvals3, ms: Date.now() - t3, ai: ai3 };
          item('轮③（分析）：助手消息在场且有实文（≥3 问 ≥3 答＋末答非空）',
            ok3, { approvals: approvals3, ms: Date.now() - t3, user: ai3?.user, asst: ai3?.asst, tools: ai3?.tools, lastAsstLen: ai3?.lastAsstLen, modelErr: ai3?.modelErr },
            ok3 ? 'data-workbench-ai-assistant-message 锚＝UserMessage 对位（#153 纪律）' : '看 rounds.r3.ai——assistant 锚缺席可能是 HMR 未生效');
          flush();
        }
      }
    }
  } catch (e) {
    result.fatal = String((e && e.stack) || e).slice(0, 1200);
    console.error('FATAL', result.fatal);
  } finally {
    try {
      if (page && originalRoot) {
        const back = await page.evaluate(async (newRoot) => {
          try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
          catch (e) { return { ok: false, error: String(e) }; }
        }, originalRoot);
        result.sections.rootRestored = { ok: back.ok };
      }
      if (lastProjectRaw !== null) {
        fs.writeFileSync(LAST_PROJECT, lastProjectRaw, 'utf8');
        result.sections.lastProjectRestored = fs.readFileSync(LAST_PROJECT, 'utf8') === lastProjectRaw;
      }
    } catch (e) { result.sections.restoreError = String(e).slice(0, 400); }
    await browser.close().catch(() => {});
    if (witness && fs.existsSync(witness)) {
      let removed = false;
      for (let i = 0; i < 4 && !removed; i++) {
        await sleep(1500);
        try { fs.rmSync(witness, { recursive: true, force: true }); removed = !fs.existsSync(witness); } catch { }
      }
      result.sections.witnessRemoved = removed;
    }
    const pass = result.items.filter((x) => x.verdict === 'PASS').length;
    const fail = result.items.filter((x) => x.verdict === 'FAIL').length;
    result.summary = { total: result.items.length, pass, fail, unpointed: result.items.filter((x) => x.verdict === 'UNPOINTED').length };
    flush();
    console.log(`\nRESTORE root=${result.sections.rootRestored?.ok} lastProject=${result.sections.lastProjectRestored ?? 'n/a'} witnessRemoved=${result.sections.witnessRemoved ?? 'n/a'}`);
    console.log(`SUMMARY ${JSON.stringify(result.summary)} -> ${outPath}`);
    process.exitCode = fail > 0 || result.fatal ? 1 : 0;
  }
})().catch((e) => { console.error('FATAL_OUTER', String((e && e.stack) || e).slice(0, 800)); process.exit(1); });
