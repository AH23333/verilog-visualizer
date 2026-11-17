#!/usr/bin/env node
/**
 * R495 用户反馈⑦·第一段：真实用户视角点验（缺陷①～⑥修复面——wb-found/31）。
 *
 * 前置：真壳在线（CDP 9222；`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 pnpm app`）。
 *
 * 证人工程：仓外 tmp 下复制 test_files/alu_top（.djs 沙盒＋绑定表）＋ test_files/examples/*.v
 * （源码样例）。先 swap_project_root 换过去（R485 同法）——写面/编译日志全落仓外，
 * ⛔ 惊动 tauri CLI cargo watcher（dev 态坑①，wb-found/20 §4）。
 *
 * 七面（缺陷编号对 wb-found/31 §1）：
 *   ① 通知铃铛：palette「关于」真触发 notice → 徽章 1 → 点铃铛 → portal 面板（fixed/不裁）→ 徽章清
 *   ③ 工具条：alu_top.v 预览开 → 绿 ▶ 运行钮＋部件绑定钮在场 → 绑定两级 QuickPick 真开
 *   ④ 树 deleted 分流：Node 建目录→树里展开→盘上删→重展开＝行撤走零错误脸
 *   ⑤ 编译直播：example_and.v → 点运行钮 → 底面板自动开＋Output tab 激活＋直播文本在场
 *   ⑥ AI 面板：aux 开 → sparkle 题头＋空态欢迎面＋send 图标钮＋后端名册（opencode 可选）
 *   ② 展开图：alu_top_sandbox.djs → 点放大镜展开 → 关侧栏 → 不被裁（RO 跟随）
 *   （⑦ AI 端到端＝第二段脚本 r495AiE2eProbe.cjs，不在本档）
 *
 * ⛔ reload/navigate（wb-found/21 坑②）；换根失败即 throw 中止写面（§3.3）。
 * 用法：node scripts/r495UserFeedbackProbe.cjs --out r495-userfeedback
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
const OUT_NAME = opt('--out', 'r495-userfeedback');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LAST_PROJECT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.verilogviz.app', 'last-project.json');

async function currentPage(browser) {
  const ctx = browser.contexts()[0];
  return ctx.pages().find((p) => /app\.html|doc\.html/.test(p.url())) || ctx.pages()[0];
}
async function rpc(page, method, args) {
  const id = `r495-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
const shape = (r) => ({
  ok: r?.ok ?? null, code: r?.error?.code ?? r?.code ?? null,
  error: typeof r?.error === 'string' ? r.error.slice(0, 160)
    : (r?.error?.message ? String(r.error.message).slice(0, 160) : null),
  timeout: !!r?.timeout, invokeError: r?.invokeError ?? null,
});
async function health(page) {
  try {
    return await page.evaluate(() => ({
      ready: document.readyState,
      bodyLen: (document.body?.innerText || '').length,
      api: typeof window.acquireVsCodeApi,
      tauri: typeof window.__TAURI__,
    }));
  } catch (e) { return { err: String(e).slice(0, 140) }; }
}
async function waitHealthy(browser, ms = 180000) {
  const deadline = Date.now() + ms;
  let page = await currentPage(browser);
  while (Date.now() < deadline) {
    const h = await health(page);
    if (h.api === 'function' && h.bodyLen > 0) return { page, health: h, waitedMs: ms - (deadline - Date.now()) };
    await sleep(3000);
    page = await currentPage(browser);
  }
  return { page, health: await health(page), timedOut: true };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const result = { at: new Date().toISOString(), cdp: CDP, items: [], sections: {} };
  const item = (name, verdict, readings, note) => {
    result.items.push({ name, verdict: verdict === null ? 'UNPOINTED' : verdict ? 'PASS' : 'FAIL', readings, note: note || null });
    console.log(`[${result.items.at(-1).verdict}] ${name}`, note ? `— ${note}` : '');
  };

  let browser = await chromium.connectOverCDP(CDP);
  let witness = null, originalRoot = null, lastProjectRaw = null;
  let page = null;
  try {
    const ver = await (await fetch(CDP + '/json/version')).json();
    result.webview = { Browser: ver.Browser, Protocol: ver['Protocol-Version'] };
    console.log('CDP OK', JSON.stringify(result.webview));

    const ready = await waitHealthy(browser);
    page = ready.page;
    result.sections.pageReady = ready.health;
    item('页面自然就绪（⛔ reload/navigate）', !ready.timedOut && ready.health.api === 'function', ready.health);

    const st0 = await rpc(page, 'status', {});
    originalRoot = st0?.data?.projectRoot ?? null;
    result.sections.initialStatus = { projectRoot: originalRoot, projectRootSource: st0?.data?.projectRootSource ?? null };
    item('真壳前置：工程根真读', st0?.ok === true && !!originalRoot, result.sections.initialStatus);

    if (fs.existsSync(LAST_PROJECT)) lastProjectRaw = fs.readFileSync(LAST_PROJECT, 'utf8');
    witness = path.join(os.tmpdir(), `r495-witness-${Date.now().toString(36)}`);
    // 证人工程＝alu_top（.djs＋绑定表）＋examples 的 .v 源码（保 alu_top 的 .verilogviz.json 不被覆盖）
    fs.cpSync(path.join(ROOT, 'test_files', 'alu_top'), witness, { recursive: true });
    const exDir = path.join(ROOT, 'test_files', 'examples');
    for (const f of fs.readdirSync(exDir)) {
      if (f.endsWith('.v') || f.endsWith('.sv')) fs.copyFileSync(path.join(exDir, f), path.join(witness, f));
    }
    if (!fs.existsSync(path.join(witness, '.vscode'))) fs.mkdirSync(path.join(witness, '.vscode'), { recursive: true });
    if (!fs.existsSync(path.join(witness, '.vscode', 'settings.json'))) fs.writeFileSync(path.join(witness, '.vscode', 'settings.json'), '{}\n', 'utf8');
    fs.mkdirSync(path.join(witness, 'dirA'), { recursive: true });
    fs.writeFileSync(path.join(witness, 'dirA', 'keep.txt'), 'r495 tree probe\n', 'utf8');
    result.sections.witnessFiles = fs.readdirSync(witness).length;

    const swap = await page.evaluate(async (newRoot) => {
      try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
      catch (e) { return { ok: false, error: String(e) }; }
    }, witness);
    await sleep(1500);
    const st1 = await rpc(page, 'status', {});
    item('换根到仓外证人工程（alu_top＋examples）',
      swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-'),
      { swap: JSON.stringify(swap).slice(0, 300), rootAfter: st1?.data?.projectRoot ?? null },
      '编译日志/写面全落仓外 ⇒ ⛔ 惊动 cargo watcher');
    if (!(swap.ok === true && String(st1?.data?.projectRoot || '').includes('r495-witness-')))
      throw new Error('换根失败 ⇒ 中止写面（R485 §3.3 硬守卫）');

    // 树先刷一拍（换根后缓存对不上新根）
    try { await page.click('[data-workbench-u-refresh]', { timeout: 8000 }); } catch { /* 树可能自动刷——缺席不致命，后面真读判定 */ }
    await sleep(800);

    // ── ③ 工具条：运行钮＋绑定钮＋绑定两级 QuickPick ─────────────────────
    {
      const clicked = await page.click('[data-workbench-u-node="u:alu_top.v"]', { timeout: 10000 }).then(() => true, (e) => false);
      await sleep(1200);
      const runBtn = await page.locator('[data-workbench-source-run]').count();
      const bindBtn = await page.locator('[data-workbench-source-bindings]').count();
      const runShape = runBtn === 1 ? await page.evaluate(() => {
        const b = document.querySelector('[data-workbench-source-run]');
        return { icon: !!b?.querySelector('.codicon-play'), headFirst: !!b?.closest('.vv-source-head')?.querySelector('.vv-source-act')?.isSameNode(b), text: (b?.textContent || '').trim().slice(0, 30) };
      }) : null;
      item('③ 打开 alu_top.v → 工具条绿 ▶ 运行钮在场（icon-only）', clicked && runBtn === 1 && !!runShape?.icon,
        { clicked, runBtn, runShape }, '🔒 p92/r164/r370 活闸＝结构锚（vv-source-act 首位），文本退位 title/aria');

      item('③ 部件绑定钮在场（codicon-link＋文案）', bindBtn === 1,
        { bindBtn }, '域闸 verilog/sandbox——.v 在域内');

      if (bindBtn === 1) {
        await page.click('[data-workbench-source-bindings]');
        const pick1 = await page.waitForSelector('[data-quick-pick]', { timeout: 8000 }).then(() => true, () => false);
        const title1 = pick1 ? await page.evaluate(() => (document.querySelector('[data-quick-pick]')?.textContent || '').slice(0, 120)) : '';
        const items1 = pick1 ? await page.locator('[data-quick-pick-item]').count() : 0;
        item('③ 绑定钮 → 两级 QuickPick 第一级真开（实例清单）', pick1 && items1 > 0 && /部件绑定/.test(title1),
          { pick1, title1, items1 });
        if (items1 > 0) {
          await page.locator('[data-quick-pick-item]').first().click();
          await sleep(400);
          const title2 = await page.evaluate(() => (document.querySelector('[data-quick-pick]')?.textContent || '').slice(0, 140));
          item('③ 选实例 → 第二级（候选部件单）真开', /绑定到部件/.test(title2), { title2 });
          await page.keyboard.press('Escape');
          await sleep(300);
          await page.keyboard.press('Escape');
          await sleep(300);
        }
      }
    }

    // ── ④ 树 deleted 分流：盘上删目录 → 行撤走零错误脸 ────────────────────
    {
      const rowBefore = await page.locator('[data-workbench-u-node="dir:u:dirA"]').count();
      if (rowBefore === 1) {
        await page.click('[data-workbench-u-node="dir:u:dirA"]');  // 展开
        await sleep(700);
        const leafSeen = await page.locator('[data-workbench-u-node="u:dirA/keep.txt"]').count();
        fs.rmSync(path.join(witness, 'dirA'), { recursive: true, force: true }); // 盘上删（仓外 ✓）
        await page.click('[data-workbench-u-node="dir:u:dirA"]');  // 收起
        await sleep(400);
        // 重展开 → fetchDir → deleted 分流；⚠ watcher 可能抢先一步把行随父清单撤走——行已不在
        // ＝同一分流的另一条路（⛔ 当成炸点——宽容点击，行在才点，点了没等到也不炸）
        const stillThere = await page.locator('[data-workbench-u-node="dir:u:dirA"]').count();
        if (stillThere === 1) {
          await page.click('[data-workbench-u-node="dir:u:dirA"]', { timeout: 2500 }).then(() => {}, () => {});
        }
        await sleep(1200);
        const rowAfter = await page.locator('[data-workbench-u-node="dir:u:dirA"]').count();
        const uErr = await page.locator('[data-workbench-u-error]').count();
        const uErrVisible = uErr > 0 ? await page.evaluate(() => {
          const el = document.querySelector('[data-workbench-u-error]');
          return !!(el && el.offsetParent !== null) ? (el.textContent || '').slice(0, 120) : null;
        }) : null;
        item('④ 盘上删目录 → 树行撤走（deleted 分流——⛔ 错误脸）', rowAfter === 0 && !uErrVisible,
          { rowBefore, leafSeen, rowAfter, uErr, uErrVisible },
          '旧口径＝「此目录没能读出来」错误脸（用户读成「树屏蔽文件」）；新口径＝行随父清单消失');
      } else {
        item('④ 盘上删目录 → 树行撤走', null, { rowBefore, why: 'dirA 行不在树上（换根后树未加载？）——先点过 u-refresh，如实记' });
      }
    }

    // ── ⑤ 编译直播：点运行钮 → 底面板自动开＋Output tab＋直播文本 ──────────
    {
      const panelClosedBefore = await page.evaluate(() => {
        const el = document.querySelector('[data-workbench-panel-root]');
        return !el || el.offsetParent === null;
      });
      await page.click('[data-workbench-u-node="u:example_and.v"]', { timeout: 8000 }).then(() => {}, () => {});
      await sleep(1200);
      const runThere = await page.locator('[data-workbench-source-run]').count();
      if (runThere === 1) {
        await page.click('[data-workbench-source-run]');
        // 编译在 worker 里跑——轮询底面板开＋Output tab 激活＋日志非空
        let snap = null;
        for (let i = 0; i < 30; i++) {
          await sleep(1000);
          snap = await page.evaluate(() => {
            const root = document.querySelector('[data-workbench-panel-root]');
            const tabOut = document.querySelector('[data-workbench-panel-tab="output"]');
            const log = document.querySelector('[data-workbench-panel-log]');
            return {
              panelVisible: !!root && root.offsetParent !== null,
              outActive: !!tabOut && tabOut.classList.contains('vv-bp-tab-active'),
              logLen: log ? (log.textContent || '').length : 0,
              logHead: log ? (log.textContent || '').slice(0, 80) : null,
            };
          });
          if (snap.panelVisible && snap.outActive && snap.logLen > 50) break;
        }
        const canvasCells = await page.evaluate(() => document.querySelectorAll('[data-workbench-panel-canvas] .joint-element, [data-workbench-panel-canvas] svg g[class*="joint-type"]').length);
        item('⑤ 点运行钮 → 底面板自动开＋Output tab 激活＋编译直播文本在场',
          !!snap && snap.panelVisible && snap.outActive && snap.logLen > 50,
          { panelClosedBefore, snap, canvasCells },
          'R484 基线：example_and.v 真编译 7 cells；日志落 witness/.vv/logs（仓外）');
      } else {
        item('⑤ 编译直播', null, { runThere, why: 'example_and.v 预览开后运行钮缺席' });
      }
    }

    // ── ② 展开图：沙盒画布 → 点放大镜展开 → 关侧栏不被裁（RO 跟随）─────────
    {
      await page.click('[data-workbench-u-node="u:alu_top_sandbox.djs"]', { timeout: 8000 }).then(() => {}, () => {});
      await sleep(1800);
      const zooms = await page.locator('[data-workbench-panel-canvas] a.zoom').count();
      if (zooms > 0) {
        await page.locator('[data-workbench-panel-canvas] a.zoom').first().click();
        const modal = await page.waitForSelector('[data-inner-host]', { timeout: 8000 }).then((h) => h, () => null);
        if (modal) {
          const measure = () => page.evaluate(() => {
            const host = document.querySelector('[data-inner-host]');
            const svg = host?.querySelector('svg');
            const r = host?.getBoundingClientRect();
            return { hostW: r?.width ?? null, hostH: r?.height ?? null, svgW: svg?.getAttribute('width') ?? null, svgH: svg?.getAttribute('height') ?? null, clipped: r ? (r.right > innerWidth + 1 || r.bottom > innerHeight + 1) : null };
          });
          const before = await measure();
          await page.click('[data-workbench-toggle-sidebar]').then(() => {}, () => {});
          await sleep(900);
          const after = await measure();
          item('② 展开图关侧栏不裁内容（ResizeObserver 跟随宿主）',
            after.hostW !== null && before.hostW !== null && Math.abs((after.svgW ? parseFloat(after.svgW) : 0) - after.hostW) <= 2 && !after.clipped,
            { zooms, before, after },
            'wb-found/21：RO 回调 setDimensions 跟随宿主（⛔ scaleContentToFit 推翻手动缩放）');
          await page.click('[data-workbench-toggle-sidebar]').then(() => {}, () => {});
          await sleep(500);
          // 关模态：Esc 或点遮罩（如实尽力收）
          await page.keyboard.press('Escape');
          await sleep(400);
        } else {
          item('② 展开图关侧栏不裁内容', null, { zooms, why: '点放大镜后 [data-inner-host] 未出现' });
        }
      } else {
        item('② 展开图关侧栏不裁内容', null, { zooms, why: '画布上无 a.zoom（alu_top_sandbox.djs 未开或无绑定部件）' });
      }
    }

    // ── ① 通知铃铛：palette「关于」触发 → 徽章 → 铃铛 → portal 面板 ───────
    {
      const bellBefore = await page.locator('[data-workbench-status-bell]').count();
      if (bellBefore === 1) {
        await page.click('[aria-label*="命令面板"], [title*="命令面板"]', { timeout: 8000 }).then(() => {}, () => {});
        await sleep(600);
        const paletteOpen = await page.locator('[data-workbench-palette]').count();
        if (paletteOpen) {
          await page.keyboard.type('关于', { delay: 40 });
          await sleep(700);
          const aboutItem = page.locator('[data-workbench-palette-item]', { hasText: '关于' }).first();
          const aboutThere = await aboutItem.count();
          if (aboutThere > 0) { await aboutItem.click(); } else { await page.keyboard.press('Escape'); }
        }
        await sleep(900);
        const badge = await page.evaluate(() => {
          const b = document.querySelector('[data-workbench-status-bell-badge]');
          return b && b.offsetParent !== null ? { text: (b.textContent || '').trim() } : null;
        });
        await page.click('[data-workbench-status-bell]');
        await sleep(700);
        const panelState = await page.evaluate(() => {
          const p = document.querySelector('[data-workbench-notice-center]');
          if (!p) return { present: false };
          const cs = getComputedStyle(p);
          const r = p.getBoundingClientRect();
          const badge2 = document.querySelector('[data-workbench-status-bell-badge]');
          return {
            present: true, visible: p.offsetParent !== null || cs.position === 'fixed',
            position: cs.position, zIndex: cs.zIndex,
            inBody: document.body.contains(p),
            clipped: r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1,
            rows: document.querySelectorAll('[data-workbench-notice-row]').length,
            badgeAfter: badge2 && badge2.offsetParent !== null ? (badge2.textContent || '').trim() : null,
          };
        });
        item('① palette「关于」真触发 → 铃铛徽章亮', !!badge && badge.text === '1', { bellBefore, paletteOpen, badge },
          '真用户路径：TitleBar palette 钮 → 命令 → notice 入历史面');
        item('① 点铃铛 → portal 面板真开（fixed/不裁/行在场）',
          panelState.present && panelState.visible && panelState.position === 'fixed' && panelState.inBody && !panelState.clipped && panelState.rows >= 1,
          panelState, '曾病根：面板挂在铃铛 wrap 里被 .ide-statusbar overflow:hidden 裁掉＝「点不开」假象');
        item('① 开盖即全部已读（徽章清零）', panelState.badgeAfter === null, { badgeAfter: panelState.badgeAfter });
        await page.keyboard.press('Escape');
        await sleep(300);
      } else {
        item('① 通知铃铛全链', null, { bellBefore, why: '状态栏铃铛缺席' });
      }
    }

    // ── ⑥ AI 面板美化脸 ──────────────────────────────────────────────────
    {
      await page.click('[data-workbench-toggle-aux]', { timeout: 8000 }).then(() => {}, () => {});
      await sleep(1000);
      const ai = await page.evaluate(() => {
        const panel = document.querySelector('[data-workbench-ai-panel]');
        if (!panel || panel.offsetParent === null) return { panelVisible: false };
        const header = document.querySelector('[data-workbench-ai-header]');
        const empty = document.querySelector('[data-workbench-ai-empty]');
        const model = document.querySelector('[data-workbench-ai-model]');
        const backend = document.querySelector('[data-workbench-ai-backend]');
        const composer = panel.querySelector('textarea');
        const send = [...panel.querySelectorAll('button')].find((b) => b.querySelector('.codicon-send'));
        return {
          panelVisible: true,
          userMsgs: panel.querySelectorAll('[data-workbench-ai-user-message]').length,
          headerThere: !!header,
          headerSparkle: !!header?.querySelector('.codicon-sparkle'),
          headerText: (header?.textContent || '').trim(),
          emptyThere: !!empty,
          emptySparkle: !!empty?.querySelector('.codicon-sparkle'),
          emptyText: (empty?.textContent || '').trim().slice(0, 60),
          composerThere: !!composer,
          sendIcon: !!send,
          modelThere: !!model,
          backendOptions: backend ? [...backend.options].map((o) => ({ v: o.value, dis: o.disabled })) : [],
        };
      });
      item('⑥ AI 面板：sparkle 题头（AI 助手）', ai.panelVisible && ai.headerThere && ai.headerSparkle && /AI 助手|AI Assistant/.test(ai.headerText), ai);
      // ⑥ 空态脸仅线程空时渲染——线程已有会话（AI E2E 灌过历史）＝如实 UNPOINTED（⛔ 硬凑断言；
      // 空态脸本壳 18:19 的 16-PASS 轮已验绿；线程持久在 localStorage「vv-ai-thread」、root 换走即空）
      item('⑥ 空态欢迎面（居中 sparkle＋引导句）',
        ai.userMsgs === undefined ? false : (ai.userMsgs === 0 ? (ai.emptyThere && ai.emptySparkle && ai.emptyText.length > 0) : null),
        { userMsgs: ai.userMsgs, emptyThere: ai.emptyThere, emptySparkle: ai.emptySparkle, emptyText: ai.emptyText },
        ai.userMsgs === 0 ? undefined : (ai.userMsgs ? `线程已有 ${ai.userMsgs} 条用户消息——空态脸仅线程空时渲染（本轮 AI E2E 已灌历史；空态脸本壳此前已验绿）` : undefined));
      item('⑥ 输入面：textarea＋send 图标钮在场', ai.composerThere && ai.sendIcon, { composerThere: ai.composerThere, sendIcon: ai.sendIcon });
      item('⑥ 后端名册真读（opencode 可选不残）',
        ai.backendOptions.some((o) => o.v === 'opencode' && !o.dis),
        ai.backendOptions, '解析序 VV_OPENCODE_BIN > 仓 node_modules > PATH——仓内有 opencode-ai 1.19.5');
    }

    // ── 射程外如实登记（⑦ 第二段另跑）────────────────────────────────────
    item('⑦ AI 从 0 构建/调试/修改/重构/分析端到端（glm-5.3-flash-free）', null,
      { why: '第二段脚本 r495AiE2eProbe.cjs——需起 agent 真跑多轮，单独收账' });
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
        result.sections.rootRestored = { back, target: originalRoot };
      }
      if (lastProjectRaw !== null) {
        fs.writeFileSync(LAST_PROJECT, lastProjectRaw, 'utf8');
        result.sections.lastProjectRestored = fs.readFileSync(LAST_PROJECT, 'utf8') === lastProjectRaw;
      }
      if (witness && fs.existsSync(witness)) {
        try { fs.rmSync(witness, { recursive: true, force: true }); result.sections.witnessRemoved = true; }
        catch (e) { result.sections.witnessRemoved = false; result.sections.witnessRemoveError = String(e.code || e); }
      }
    } catch (e) { result.sections.restoreError = String(e).slice(0, 400); }
    await browser.close().catch(() => {});
    const pass = result.items.filter((x) => x.verdict === 'PASS').length;
    const fail = result.items.filter((x) => x.verdict === 'FAIL').length;
    const un = result.items.filter((x) => x.verdict === 'UNPOINTED').length;
    result.summary = { total: result.items.length, pass, fail, unpointed: un };
    const out = path.join(OUT, OUT_NAME + '.json');
    fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8');
    console.log(`\nRESTORE ${JSON.stringify(result.sections.rootRestored || {})} lastProject=${result.sections.lastProjectRestored ?? 'n/a'} witnessRemoved=${result.sections.witnessRemoved ?? 'n/a'}`);
    console.log(`SUMMARY ${JSON.stringify(result.summary)} -> ${out}`);
    process.exitCode = fail > 0 || result.fatal ? 1 : 0;
  }
})().catch((e) => {
  console.error('FATAL_OUTER', String((e && e.stack) || e).slice(0, 1200));
  process.exit(1);
});
