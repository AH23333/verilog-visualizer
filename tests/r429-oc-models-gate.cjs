// Agent 地基线·批②块④ 闸门 r429：**模型名册现读＋模型族错误出路钮**（事件到屏到手）。
// （编号说明：r427/r428 已由 §9.3 预留给块③会话恢复闸，本闸取 r429——⛔ 撞号。）
//
// 为什么要有这颗：块④治两类真病——①模型名册曾是硬编码六颗（zen 免费档一漂移就是
// 「今天的名册明天的谎」），现在要真从 server /provider 现读上屏；②模型不可达时只甩一句
// 错误＝让人自己猜怎么爬出来（90s 静默的同族病），现在要有「一键换回默认」的出路。
// 纯逻辑（parseProviderRoster/isModelErrorName/session.error 打标）已由 vitest
// opencodeBridge.test.ts 钉死，本闸量「名册/错误到屏到点」。
//
//  [1] 名册空起手（sidecarUp:false）⇒ 模型菜单 **0 项**（反向臂：硬编码六颗在这格当场红）
//      ⇒ pushAgentModels 推 3 颗 ⇒ 菜单 3 项，顺序照推来（已接/默认靠前），
//      未接的标「未接」并禁用、server 默认标「默认」＋补握 invoke agent_oc_models 落账
//  [2] 再推 modelsError ⇒ 菜单清空（新推送整份替换）＋菜单内失败行上屏（含原句，⛔ 静默空）
//  [3] 推 error(context:'model') ⇒ 出路行上屏（原句＋「换回默认」钮带 defaultModel）
//      ⇒ 点钮 ⇒ agentConfig 末位 {backend:'opencode', config:{model:null}}（显式清空＝落内嵌默认）
//      ＋出路行消失＋回执笔记上屏
//  [4] 推无 context 的 error ⇒ 出路行**不**出现（⛔ 乱亮钮——反向臂之二）
//  [5] 全程无 pageerror、无 4xx/5xx（favicon 豁免随 _ui 口径）
//
// 反向自证杠杆（摘掉必须红）：
//  · 摘掉 AIPanel 模型菜单的 roster.models map ⇒ [1] 红（推了也没选项）；
//  · 摘掉 AIPanel 的 op:'agentModels' 订阅 ⇒ [1]/[2] 红（推送不进 state）；
//  · 摘掉 AIPanel 的 modelErr 订阅 ⇒ [3] 红（出路行不亮）；
//  · 摘掉假宿主的 agent_oc_models 桩 ⇒ [1] 红（补握没落账——hist 断言抓）；
//  · sidecar 的 isModelErrorName 摘了 ⇒ [3] 红、[4] 照旧绿（两格合看＝尺不聋）。

const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const PORT = 1585;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

const ROSTER = [
  { id: 'opencode/deepseek-v4.1-flash-free', label: 'opencode zen / DeepSeek V4.1 Flash (free)', connected: true, isDefault: true },
  { id: 'opencode/glm-5.3-flash-free', label: 'opencode zen / GLM 5.3 Flash (free)', connected: true, isDefault: false },
  { id: 'openai/gpt-5.2', label: 'OpenAI / GPT-5.2', connected: false, isDefault: false },
];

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
      seedId: 'r429' + Date.now(), tauri: true,
      files: { 'a.v': 'module a;\nendmodule\n' },
      // 后端读数＝opencode（模型框才点得动）；名册 seed 空＝sidecar 还没起（[1] 反向臂的底）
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
    await page.waitForSelector('[data-workbench-ai-panel] [data-workbench-ai-model-picker]', { timeout: 15000 });

    // ── [1] 空起手（反向臂）⇒ 推送后 3 颗照序上屏＋标记照念＋补握落账 ─────────
    await page.waitForFunction(() => window.__vvHost.hist.invokes.some((i) => i.cmd === 'agent_oc_models'), { timeout: 6000 }).catch(() => { });
    const empty0 = await page.evaluate(() => document.querySelectorAll('[data-vv-agent-menu] [role="option"]').length);
    await page.evaluate((roster) => window.__vvHost.pushAgentModels({ models: roster, defaultModel: 'opencode/deepseek-v4.1-flash-free', modelsError: '' }), ROSTER);
    await page.click('[data-workbench-ai-model-picker]');
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-agent-menu] [role="option"]').length === 3, { timeout: 6000 }).catch(() => { });
    const s1 = await page.evaluate(() => ({
      opts: [...document.querySelectorAll('[data-vv-agent-menu] [role="option"]')].map((o) => ({ t: o.textContent || '', disabled: o.getAttribute('aria-disabled') === 'true' })),
      shook: window.__vvHost.hist.invokes.some((i) => i.cmd === 'agent_oc_models'),
    }));
    const orderOk = ROSTER.every((m, i) => s1.opts[i]?.t.startsWith(m.label));
    const marksOk = s1.opts[2]?.disabled && /未接|not connected/.test(s1.opts[2]?.t || '') && /默认|default/.test(s1.opts[0]?.t || '') && !s1.opts[1]?.disabled && !/未接|not connected/.test(s1.opts[1]?.t || '');
    if (empty0 === 0 && s1.opts.length === 3 && orderOk && marksOk && s1.shook) {
      ok('[1] 空起手（无硬编码）⇒ 推送 3 颗照序上屏＋未接/默认标记＋补握落账');
    } else bad('[1] 名册现读上屏', JSON.stringify({ empty0, ...s1 }).slice(0, 300));

    // ── [2] modelsError：整份替换＋失败原句上屏（⛔ 静默空名册） ──────────────
    await page.evaluate(() => window.__vvHost.pushAgentModels({ models: [], defaultModel: 'opencode/deepseek-v4.1-flash-free', modelsError: 'GET /provider 失败：boom' }));
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-agent-menu] [role="option"]').length === 0, { timeout: 6000 });
    if (!await page.$('[data-vv-agent-menu]')) await page.click('[data-workbench-ai-model-picker]');
    await page.waitForFunction(() => document.querySelectorAll('[data-vv-agent-menu] [role="option"]').length === 0 && (document.querySelector('[data-workbench-ai-composer-controls] [role="alert"]')?.textContent || '').includes('boom'), { timeout: 6000 }).catch(() => { });
    const s2 = await page.evaluate(() => ({
      n: document.querySelectorAll('[data-vv-agent-menu] [role="option"]').length,
      err: document.querySelector('[data-workbench-ai-composer-controls] [role="alert"]')?.textContent || '',
    }));
    if (s2.n === 0 && s2.err.includes('boom')) {
      ok('[2] 名册失败⇒菜单清空＋原句上屏', s2.err.slice(0, 60));
    } else bad('[2] 名册失败面', JSON.stringify(s2).slice(0, 240));

    // ── [3] 模型族错误：出路行＋一键换回默认（configure 清回＝解析序落默认） ─────
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'error', message: 'ProviderAuthError: invalid api key', context: 'model' }));
    await page.waitForFunction(() => !!document.querySelector('[data-workbench-ai-model-revert]'), { timeout: 6000 }).catch(() => { });
    const s3a = await page.evaluate(() => ({
      row: document.querySelector('[data-workbench-ai-model-error]')?.textContent || '',
      btn: document.querySelector('[data-workbench-ai-model-revert]')?.textContent || '',
    }));
    const btnOk = /换回默认|Switch back/.test(s3a.btn) && s3a.btn.includes('opencode/deepseek-v4.1-flash-free');
    if (s3a.row.includes('ProviderAuthError') && btnOk) {
      // 点下去：configure 显式 model:null（下一轮 sidecar 解析序落内嵌默认）＋行消失＋回执笔记
      await page.click('[data-workbench-ai-model-revert]');
      await page.waitForFunction(() => !document.querySelector('[data-workbench-ai-model-revert]'), { timeout: 6000 }).catch(() => { });
      const s3b = await page.evaluate(() => ({
        last: (window.__vvHost.hist.agentConfigs || []).slice(-1)[0] || null,
        rowGone: !document.querySelector('[data-workbench-ai-model-revert]'),
      }));
      if (s3b.last && s3b.last.backend === 'opencode' && s3b.last.config && s3b.last.config.model === null && s3b.rowGone) {
        ok('[3] 模型族错误⇒出路行（原句＋默认模型钮）⇒一键显式清回 configure＋行消失');
      } else bad('[3] 一键换回默认的调用面', JSON.stringify(s3b).slice(0, 240));
    } else bad('[3] 出路行', JSON.stringify(s3a).slice(0, 240));

    // ── [4] 无 context 的错误：出路行**不**出现（反向臂之二——⛔ 乱亮钮） ───────
    await page.evaluate(() => window.__vvHost.pushAgentEvent({ sessionId: '', type: 'error', message: 'MessageAbortedError: aborted' }));
    await new Promise((r) => setTimeout(r, 600)); // 给订阅一个反应窗——出了才算事故
    const s4 = await page.evaluate(() => !!document.querySelector('[data-workbench-ai-model-error]'));
    if (!s4) ok('[4] 非模型族错误⇒出路行不亮（⛔ 乱亮钮）');
    else bad('[4] 非模型族不该亮出路钮', 'data-workbench-ai-model-error 在场');

    // ── [5] 卫生格 ─────────────────────────────────────────────────────────
    if (perr.length === 0 && net.length === 0) ok('[5] 全程无 pageerror、无 4xx/5xx');
    else bad('[5] 卫生', `perr=${perr.slice(0, 2).join('|')} net=${net.slice(0, 2).join('|')}`);

    await browser.close();
    server.kill();
  } catch (e) {
    bad('[FATAL] 闸门自己出岔', e && e.stack ? e.stack.slice(0, 500) : e);
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  console.log(`\nr429 模型名册现读＋出路钮闸：pass=${pass} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
})();
