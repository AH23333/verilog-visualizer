#!/usr/bin/env node
/**
 * R498 · AI 复杂场景升级——从 0 按层级结构造微型机（真机多轮端到端）。
 *   前置：真壳在线（CDP 9222；`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 pnpm app`）。
 *
 *   r1（双叶模块）：一次发话让 agent 落盘 machine_alu.v（8 位 ALU）＋machine_regfile.v
 *                   （4×8 位寄存器堆）——一轮多文件能力。
 *   r2（第三叶）：  machine_ctrl.v（opcode→alu_op/reg_we 控制器）。
 *   r3（顶层连线）：machine_top.v——按层级实例化三子模块（u_ctrl/u_rf/u_alu），
 *                   命名端口连接成数据通路（ctrl→alu/rf、dip→a、rf→b、y→wdata/led）。
 *   r4（层级分析）：纯问答——按层级说明各级职责与信号流向（末答须点名 machine_top
 *                   ＋至少两个子模块——考的是模型真读了四文件层级，非套话）。
 *
 *   后端＝opencode（sidecar），模型默认 opencode/glm-5.3-flash-free。
 *   探针纪律（32 号档）：轮次收口＝Cancel 钮 disabled 反相；点前取 user 计数；
 *   没吃掉＝等闲重点一次；伪信号禁用（.codicon-debug-stop 在场≠在跑）。
 *   逐轮增量写 .tmpbuild/r498-micro-machine.json——超时/中断也有读数。
 *   用法：node scripts/r498MicroMachineProbe.cjs --out r498-micro-machine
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
const OUT_NAME = opt('--out', 'r498-micro-machine');
const MODEL = opt('--model', 'opencode/glm-5.3-flash-free');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAST_PROJECT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.verilogviz.app', 'last-project.json');
const APPROVAL_PREF = ['once', 'session', 'allow', 'permanent', 'always'];

async function currentPage(browser) {
  const ctx = browser.contexts()[0];
  return ctx.pages().find((p) => /app\.html|doc\.html/.test(p.url())) || ctx.pages()[0];
}
async function rpc(page, method, args) {
  const id = `r498m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
  const lastAsst = asstEls.length ? (asstEls[asstEls.length - 1].textContent || '').trim() : '';
  const toolNames = {};
  for (const el of panel.querySelectorAll('[data-workbench-ai-tool]')) {
    const n = el.getAttribute('data-workbench-ai-tool') || '?';
    toolNames[n] = (toolNames[n] || 0) + 1;
  }
  return {
    panel: true,
    user: panel.querySelectorAll('[data-workbench-ai-user-message]').length,
    asst: asstEls.length,
    tools: panel.querySelectorAll('[data-workbench-ai-tool]').length,
    toolNames,
    lastAsstLen: lastAsst.length,
    lastAsstText: lastAsst.slice(0, 600),
    // R498 绿②教训：断言⛔ 吃 600 字截切片——状态序言占头 180 字，点名句落在切片外＝伪红。
    // 在页内对全文算点名（探针侧只消费布尔/计数）。
    mentionsTop: lastAsst.includes('machine_top'),
    subMentioned: ['machine_alu', 'machine_regfile', 'machine_ctrl'].filter((n) => lastAsst.includes(n)).length,
    running: (() => { const b = panel.querySelector('.codicon-debug-stop')?.closest('button'); return !!(b && b.disabled === false); })(),
    modelErr: !!panel.querySelector('[data-workbench-ai-model-error]'),
    approvalsPending: !!panel.querySelector('[data-workbench-ai-approvals]'),
    backend: panel.querySelector('[data-workbench-ai-backend]')?.value ?? null,
    model: panel.querySelector('[data-workbench-ai-model]')?.value ?? null,
  };
});
async function waitForSettled(page, capMs) {
  const deadline = Date.now() + capMs;
  while (Date.now() < deadline) {
    const ai = await readAi(page);
    if (ai.panel && !ai.running) return true;
    await sleep(700);
  }
  return false;
}
async function sendRound(page, text) {
  await waitForSettled(page, 180000);
  await page.locator('[data-workbench-ai-panel] textarea').first().fill(text);
  const clickSend = () => page.evaluate(() => {
    const panel = document.querySelector('[data-workbench-ai-panel]');
    const btn = panel && [...panel.querySelectorAll('button')].find((b) => b.querySelector('.codicon-send'));
    if (btn) btn.click();
  });
  const before = (await readAi(page)).user;
  await clickSend();
  let sent = false;
  for (let i = 0; i < 14 && !sent; i++) { await sleep(900); sent = (await readAi(page)).user > before; }
  if (!sent) {
    await waitForSettled(page, 180000);
    await page.locator('[data-workbench-ai-panel] textarea').first().fill(text);
    await clickSend();
    for (let i = 0; i < 14; i++) { await sleep(900); if ((await readAi(page)).user > before) break; }
  }
}

// 微型机四文件规格（ witnesses 根落盘）
const M_FILES = {
  alu: 'machine_alu.v',
  rf: 'machine_regfile.v',
  ctrl: 'machine_ctrl.v',
  top: 'machine_top.v',
};
const fileText = (dir, name) => { const p = path.join(dir, name); try { return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; } catch { return null; } };
const namedPorts = (text) => {
  const set = new Set();
  for (const m of text.matchAll(/\.([A-Za-z_]\w*)\s*\(/g)) set.add(m[1]);
  return [...set];
};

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
  try {
    const ver = await (await fetch(CDP + '/json/version')).json();
    result.webview = { Browser: ver.Browser };
    page = await currentPage(browser);
    const h = await page.evaluate(() => ({ ready: document.readyState, api: typeof window.acquireVsCodeApi, len: (document.body?.innerText || '').length }));
    item('页面在线', h.api === 'function' && h.len > 0, h);

    const st0 = await rpc(page, 'status', {});
    originalRoot = st0?.data?.projectRoot ?? null;
    if (fs.existsSync(LAST_PROJECT)) lastProjectRaw = fs.readFileSync(LAST_PROJECT, 'utf8');
    witness = path.join(os.tmpdir(), `r498-witness-m-${Date.now().toString(36)}`);
    fs.cpSync(path.join(ROOT, 'test_files', 'alu_top'), witness, { recursive: true });
    const exDir = path.join(ROOT, 'test_files', 'examples');
    for (const f of fs.readdirSync(exDir)) if (f.endsWith('.v') || f.endsWith('.sv')) fs.copyFileSync(path.join(exDir, f), path.join(witness, f));
    const swap = await page.evaluate(async (newRoot) => {
      try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
      catch (e) { return { ok: false, error: String(e) }; }
    }, witness);
    await sleep(1500);
    const st1 = await rpc(page, 'status', {});
    item('换根到仓外证人工程', swap.ok === true && String(st1?.data?.projectRoot || '').includes('r498-witness-m-'),
      { rootAfter: st1?.data?.projectRoot ?? null });
    if (!(swap.ok === true && String(st1?.data?.projectRoot || '').includes('r498-witness-m-')))
      throw new Error('换根失败 ⇒ 中止');

    for (let i = 0; i < 3; i++) {
      const ai = await readAi(page);
      if (ai.panel) break;
      await page.click('[data-workbench-toggle-aux]', { timeout: 8000 }).then(() => {}, () => {});
      await sleep(900);
    }
    const ai0 = await readAi(page);
    item('aux 开 → AI 面板在场', ai0.panel === true, ai0);
    // R498-A（微型机探针实证）：换根＝线程清场——旧根线程 ⛔ 冒充新根（threadStore 头注纪律）。
    // 修前实况：cachedRoot 换根不失效 → 换到全新证人根后面板仍带上一工程的全部对话。
    item('R498-A：换根后 AI 线程清场（旧根线程 ⛔ 冒充——user=0 且 asst=0）',
      ai0.panel === true && ai0.user === 0 && ai0.asst === 0,
      { user: ai0.user, asst: ai0.asst },
      (ai0.panel && ai0.user === 0 && ai0.asst === 0) ? null : `旧根线程冒充：user=${ai0.user} asst=${ai0.asst}`);
    await page.selectOption('[data-workbench-ai-backend]', 'opencode').then(() => {}, () => {});
    await sleep(700);
    const aiB = await readAi(page);
    item('后端切到 opencode', aiB.backend === 'opencode', { backend: aiB.backend });
    await page.fill('[data-workbench-ai-model]', MODEL);
    await page.press('[data-workbench-ai-model]', 'Enter');
    await sleep(600);
    const aiM = await readAi(page);
    item(`模型配置 ${MODEL}`, aiM.model === MODEL && !aiM.modelErr, { model: aiM.model, modelErr: aiM.modelErr });

    // ---- r1：双叶模块（一轮两文件） ----
    {
      const t0 = Date.now();
      const deadline = t0 + 300000;
      let approvals = 0;
      await sendRound(page,
        '请在工程根目录直接创建两个 Verilog 文件（用写文件工具逐个落盘，不要只给代码片段）：\n' +
        '1. machine_alu.v——模块 machine_alu，8 位 ALU：input [7:0] a、input [7:0] b、input [1:0] op（2\'b00 加、2\'b01 减、2\'b10 按位与、2\'b11 按位或），output reg [7:0] y，output zero（y 全零时为 1）。\n' +
        '2. machine_regfile.v——模块 machine_regfile，4×8 位寄存器堆：input clk、input we、input [1:0] waddr、input [7:0] wdata、input [1:0] raddr，output reg [7:0] rdata（时钟上升沿写、组合读）。');
      let aluT = null, rfT = null;
      while (Date.now() < deadline) {
        approvals += await approveAny(page);
        aluT = fileText(witness, M_FILES.alu);
        rfT = fileText(witness, M_FILES.rf);
        if (aluT && rfT) break;
        await sleep(900);
      }
      await waitForSettled(page, 180000);
      const ai = await readAi(page);
      const aluOk = !!(aluT && /module\s+machine_alu\b/.test(aluT) && /\[7:0\]/.test(aluT) && /\[1:0\]\s+op/.test(aluT) && /zero/.test(aluT));
      const rfOk = !!(rfT && /module\s+machine_regfile\b/.test(rfT) && /\[7:0\]/.test(rfT) && /waddr/.test(rfT) && /raddr/.test(rfT));
      result.rounds.r1 = { ok: aluOk && rfOk, approvals, ms: Date.now() - t0, aluLen: aluT ? aluT.length : 0, rfLen: rfT ? rfT.length : 0, ai };
      item('r1（双叶模块）：一轮发话落盘 machine_alu.v＋machine_regfile.v（模块名/位宽/端口特征齐）',
        aluOk && rfOk, { approvals, ms: Date.now() - t0, aluOk, rfOk, aluLen: aluT ? aluT.length : 0, rfLen: rfT ? rfT.length : 0, user: ai.user, asst: ai.asst, tools: ai.tools, modelErr: ai.modelErr },
        (aluOk && rfOk) ? null : '至少一叶缺席/特征不齐——看 rounds.r1（ai 读数定位模型/审批/写失败）');
      flush();

      // ---- r2：第三叶 machine_ctrl.v ----
      {
        const t2 = Date.now();
        const deadline2 = t2 + 240000;
        let approvals2 = 0;
        await sendRound(page,
          '请在工程根目录直接创建文件 machine_ctrl.v（用写文件工具直接落盘，不要只给代码片段）：模块 machine_ctrl，微型机控制器组合逻辑：input [3:0] opcode、input zero，输出 output reg [1:0] alu_op、output reg reg_we、output reg [1:0] src_sel。opcode 决定 alu_op 与 reg_we（例如 opcode=4\'b0000 时 reg_we=1 且 alu_op=2\'b00）。');
        let ctrlT = null;
        while (Date.now() < deadline2) {
          approvals2 += await approveAny(page);
          ctrlT = fileText(witness, M_FILES.ctrl);
          if (ctrlT && /module\s+machine_ctrl\b/.test(ctrlT)) break;
          await sleep(900);
        }
        await waitForSettled(page, 180000);
        const ai2 = await readAi(page);
        const ctrlOk = !!(ctrlT && /module\s+machine_ctrl\b/.test(ctrlT) && /opcode/.test(ctrlT) && /alu_op/.test(ctrlT) && /reg_we/.test(ctrlT));
        result.rounds.r2 = { ok: ctrlOk, approvals: approvals2, ms: Date.now() - t2, ctrlLen: ctrlT ? ctrlT.length : 0, ai: ai2 };
        item('r2（第三叶）：machine_ctrl.v 落盘（opcode/alu_op/reg_we 特征齐）',
          ctrlOk, { approvals: approvals2, ms: Date.now() - t2, ctrlLen: ctrlT ? ctrlT.length : 0, user: ai2.user, asst: ai2.asst, tools: ai2.tools, modelErr: ai2.modelErr },
          ctrlOk ? null : '控制器缺席/特征不齐——看 rounds.r2');
        flush();

        // ---- r3：顶层层级连线 ----
        {
          const t3 = Date.now();
          const deadline3 = t3 + 300000;
          let approvals3 = 0;
          await sendRound(page,
            '请在工程根目录直接创建文件 machine_top.v（用写文件工具直接落盘，不要只给代码片段）：模块 machine_top，微型机顶层。端口：input clk、input rst、input [3:0] opcode、input [7:0] dip、output [7:0] led。模块体内必须按层级实例化前面创建的三个子模块——machine_ctrl（例化名 u_ctrl）、machine_regfile（例化名 u_rf）、machine_alu（例化名 u_alu），全部用命名端口连接（形如 .clk(clk)），把数据通路连通：u_ctrl 的 alu_op 接 u_alu 的 op、reg_we 接 u_rf 的 we；u_alu 的 a 接 dip、b 接 u_rf 的 rdata；u_rf 的 wdata 接 u_alu 的 y；led 接 u_alu 的 y。请写完整文件。');
          let topT = null;
          while (Date.now() < deadline3) {
            approvals3 += await approveAny(page);
            topT = fileText(witness, M_FILES.top);
            if (topT && /module\s+machine_top\b/.test(topT)) break;
            await sleep(900);
          }
          await waitForSettled(page, 180000);
          const ai3 = await readAi(page);
          const instCtrl = !!(topT && /machine_ctrl\s+u_ctrl\s*\(/.test(topT));
          const instRf = !!(topT && /machine_regfile\s+u_rf\s*\(/.test(topT));
          const instAlu = !!(topT && /machine_alu\s+u_alu\s*\(/.test(topT));
          const ports = topT ? namedPorts(topT) : [];
          const wired = ['clk', 'opcode', 'dip'].filter((p) => ports.includes(p)).length + (ports.includes('y') ? 1 : 0);
          const topOk = !!(topT && /module\s+machine_top\b/.test(topT) && instCtrl && instRf && instAlu && ports.length >= 5);
          result.rounds.r3 = { ok: topOk, approvals: approvals3, ms: Date.now() - t3, topLen: topT ? topT.length : 0, instCtrl, instRf, instAlu, namedPortCount: ports.length, namedPorts: ports.slice(0, 20), wired, ai: ai3 };
          item('r3（顶层连线）：machine_top.v 落盘——层级实例化 u_ctrl/u_rf/u_alu 三例化齐＋命名端口≥5',
            topOk, { approvals: approvals3, ms: Date.now() - t3, instCtrl, instRf, instAlu, namedPortCount: ports.length, wired, user: ai3.user, asst: ai3.asst, tools: ai3.tools, modelErr: ai3.modelErr },
            topOk ? null : '顶层缺席/三例化不齐/命名端口不足——看 rounds.r3（instX 与 namedPorts 逐项）');
          flush();

          // ---- r4：层级分析 ----
          {
            const t4 = Date.now();
            const deadline4 = t4 + 240000;
            let approvals4 = 0;
            let ai4 = null;
            await sendRound(page,
              '请分析这个工程四个文件的层级结构：machine_top 顶层如何实例化并连接 machine_ctrl、machine_regfile、machine_alu 三个子模块构成数据通路？请按层级逐级说明各级职责与信号流向，简要即可。');
            while (Date.now() < deadline4) {
              approvals4 += await approveAny(page);
              ai4 = await readAi(page);
              if (ai4 && ai4.user >= 4 && ai4.asst >= 4 && ai4.lastAsstLen >= 40 && !ai4.running) break;
              await sleep(900);
            }
            const ok4 = !!(ai4 && ai4.user >= 4 && ai4.asst >= 4 && ai4.lastAsstLen >= 40 && ai4.mentionsTop && ai4.subMentioned >= 2);
            result.rounds.r4 = { ok: ok4, approvals: approvals4, ms: Date.now() - t4, subMentioned: ai4?.subMentioned, ai: ai4 };
            item('r4（层级分析）：末答点名 machine_top＋≥2 子模块（≥4 问 ≥4 答＋实文）',
              ok4, { approvals: approvals4, ms: Date.now() - t4, subMentioned: ai4?.subMentioned, mentionsTop: ai4?.mentionsTop, user: ai4?.user, asst: ai4?.asst, tools: ai4?.tools, lastAsstLen: ai4?.lastAsstLen, lastAsstText: ai4?.lastAsstText ?? null, modelErr: ai4?.modelErr },
              ok4 ? null : '末答未点名层级——看 rounds.r4.lastAsstText');
            flush();
          }

          // ---- 终局：四文件齐读数 ----
          const finals = {};
          for (const k of Object.keys(M_FILES)) {
            const t = fileText(witness, M_FILES[k]);
            finals[k] = t ? { len: t.length, lines: t.split('\n').length } : null;
          }
          const all4 = Object.values(finals).every((v) => v && v.len > 0);
          item('终局：四文件全在盘（层级微型机完整落盘）', all4, finals);
          result.rounds.final = finals;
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
    // R499／R498-B 真机收口：还原换根后旧证人目录要删得掉——换根 Ok 臂摘旧根审计活柄
    // （audit::drop_root_handles）后 LIVE 不再持 .vv/audit/trace-*.jsonl 守旗柄。
    // 修前五跑 witnessRemoved=false（壳停才放）＝本断言的历史红证在档。
    if (typeof result.sections.witnessRemoved === 'boolean') {
      item('R499（R498-B）：还原换根后旧证人目录删得掉（换根让柄 witnessRemoved）',
        result.sections.witnessRemoved === true,
        { witnessRemoved: result.sections.witnessRemoved, witnessRemoveError: result.sections.witnessRemoveError ?? null },
        result.sections.witnessRemoved ? null : '旧根活柄未放——壳还是旧二进制（R499 修要重建）或摘柄没接上');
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
