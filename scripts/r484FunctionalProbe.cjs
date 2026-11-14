#!/usr/bin/env node
/**
 * R484 · 真壳功能面深度点验（13 §6 欠账的可自动化部分）。
 *
 * 前置：真壳 CDP 9222 在线、画布已挂载（先跑 r484RealDeviceProbe.cjs --only-c 点示例编译）。
 * 本探针真点 UI（⛔ 只查 DOM 在场），逐项记 PASS/FAIL，且**所有开合都还原**，
 * ⛔ 给下一棒留脏现场。
 *
 * 覆盖：
 *  ① 仿真 run/pause/step：暂停钮 → 单步解锁 → 单步推进 → 恢复运行（读 tick 计数）
 *  ② 波形面板开合、输入面板开合
 *  ③ 导出菜单：点「导出」→ 三路入口在场 → 关菜单（⛔ 真下载落盘）
 *  ④ 复制到沙盒：只验按钮在场 + 点击后是否起新文档/审批（会写盘 ⇒ 只验入口，⛔ 真落盘）
 *  ⑤ 换工程/换根：本批已在 r484RealDeviceProbe 里真调 swap_project_root 成功，见那份 JSON
 *
 * 用法：node scripts/r484FunctionalProbe.cjs [--out r484-functional]
 * 产物：.tmpbuild/<out>.json / .log
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const OUT = path.join(__dirname, '..', '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = opt('--cdp', 'http://127.0.0.1:9222');
const OUT_NAME = opt('--out', 'r484-functional');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const result = { at: new Date().toISOString(), cdp: CDP, items: [], error: null };
  const item = (name, ok, detail, note) => {
    result.items.push({ name, verdict: ok === null ? 'UNPOINTED' : ok ? 'PASS' : 'FAIL', detail, note: note ?? null });
    console.log(`${name}: ${ok === null ? 'UNPOINTED' : ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 260)}`);
  };
  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    const p = ctx.pages().find((x) => /app\.html/.test(x.url())) || ctx.pages()[0];
    if (!p) throw new Error('没有 app.html 页面');
    result.page = p.url();

    const snap = () => p.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const txt = (s) => (q(s)?.textContent || '').trim();
      return {
        hasCanvas: !!window.__djsDebug,
        cells: (() => { try { return window.__djsDebug?.cells?.()?.length ?? null; } catch { return null; } })(),
        pauseText: txt('[data-testid="sim-pause-toggle"]'),
        stepDisabled: !!q('[data-testid="sim-step"]')?.disabled,
        waveOn: !!q('[data-testid="wave-toggle"]')?.getAttribute('aria-pressed'),
        ioOn: !!q('[data-testid="io-panel-toggle"]')?.getAttribute('aria-pressed'),
        // 仿真 tick：页面里的调试计数（找不到就 null，⛔ 硬凑）
        tick: (() => { try { return window.__djsDebug?.tick?.() ?? null; } catch { return null; } })(),
        dialogs: document.querySelectorAll('[role="dialog"],[role="menu"]').length,
        bodyLen: (document.body.innerText || '').length,
      };
    });

    const before = await snap();
    result.before = before;
    item('画布已挂载（前置）', before.hasCanvas === true && (before.cells ?? 0) > 0,
      { hasCanvas: before.hasCanvas, cells: before.cells });

    // ① 仿真三态：暂停 → 单步解锁 → 单步 → 恢复
    const pause = p.locator('[data-testid="sim-pause-toggle"]');
    if (await pause.count()) {
      await pause.first().click({ timeout: 8000 });
      await new Promise((r) => setTimeout(r, 350));
      const paused = await snap();
      item('仿真 pause：单步钮解锁', paused.stepDisabled === false,
        { pauseText: paused.pauseText, stepDisabled: paused.stepDisabled });
      const step = p.locator('[data-testid="sim-step"]');
      if (await step.count() && !(await step.first().isDisabled())) {
        await step.first().click({ timeout: 8000 });
        await new Promise((r) => setTimeout(r, 350));
        const stepped = await snap();
        item('仿真 step：真点一次不报错且画布仍在', stepped.hasCanvas === true && (stepped.cells ?? 0) > 0,
          { hasCanvas: stepped.hasCanvas, cells: stepped.cells, tick: stepped.tick });
      } else item('仿真 step：真点一次不报错且画布仍在', false, { reason: '单步钮仍禁用' });
      await pause.first().click({ timeout: 8000 });   // 还原运行
      await new Promise((r) => setTimeout(r, 350));
      const resumed = await snap();
      item('仿真 resume：还原到运行态', resumed.pauseText === before.pauseText,
        { before: before.pauseText, after: resumed.pauseText, stepDisabled: resumed.stepDisabled });
    } else item('仿真 pause/step/resume', false, { reason: '找不到 sim-pause-toggle' });

    // ② 波形 / 输入面板开合（真点两次并还原）
    for (const [tid, label] of [['wave-toggle', '波形面板'], ['io-panel-toggle', '输入开关面板']]) {
      const loc = p.locator(`[data-testid="${tid}"]`);
      if (!await loc.count()) { item(`${label} 开合`, false, { reason: '按钮不在场' }); continue; }
      const b0 = await snap();
      await loc.first().click({ timeout: 8000 });
      await new Promise((r) => setTimeout(r, 400));
      const b1 = await snap();
      await loc.first().click({ timeout: 8000 });   // 还原
      await new Promise((r) => setTimeout(r, 400));
      const b2 = await snap();
      item(`${label} 开合 + 还原`, b1.bodyLen !== b0.bodyLen || b1.dialogs !== b0.dialogs || b1.waveOn !== b0.waveOn || b1.ioOn !== b0.ioOn,
        { before: { bodyLen: b0.bodyLen, dialogs: b0.dialogs }, opened: { bodyLen: b1.bodyLen, dialogs: b1.dialogs }, restored: { bodyLen: b2.bodyLen, dialogs: b2.dialogs }, restoredEqual: b2.bodyLen === b0.bodyLen });
    }

    // ③ 导出菜单：点开 → 三路入口在场 → 关（⛔ 真下载）
    const expBtn = p.locator('button[title="导出当前电路"]');
    if (await expBtn.count()) {
      await expBtn.first().click({ timeout: 8000 });
      await new Promise((r) => setTimeout(r, 400));
      // ⚠ R484 首跑踩坑：导出菜单是**自定义 popover**（导出按钮父 div 里的
      // position:absolute 子 div），⛔ role=menu/dialog/menuitem，按那些选择器找零命中＝假 FAIL。
      const menu = await p.evaluate(() => {
        const btn = document.querySelector('button[data-tool="export"]');
        const box = btn?.parentElement;
        const items = box ? [...box.querySelectorAll('div button')].map((x) => (x.textContent || '').trim()) : [];
        return { items, hasPopover: !!box?.querySelector('div[style*="position: absolute"]') };
      });
      const all = menu.items.join(' ');
      item('导出菜单真点开 + 三路入口在场', /SVG/.test(all) && /电路 JSON/.test(all) && /综合网表/.test(all),
        { items: menu.items, hasPopover: menu.hasPopover },
        '只验菜单与入口；真下载落盘归独立探针，⛔ 写成三路导出已验');
      await p.keyboard.press('Escape');
      await new Promise((r) => setTimeout(r, 250));
      const after = await snap();
      item('导出菜单 Esc 还原', after.dialogs === before.dialogs, { before: before.dialogs, after: after.dialogs });
    } else item('导出菜单', false, { reason: '找不到导出按钮' });

    // ④ 复制到沙盒：只验入口在场，⛔ 真点（会写盘）
    const copyBtn = p.locator('[data-testid="copy-sandbox"]');
    item('复制到沙盒入口在场', (await copyBtn.count()) > 0, { count: await copyBtn.count() },
      '⛔ 真点：会在工程里新建 .djs 并触发审批，属写面，需人工确认');

    // ⑤ 换工程/换根：本批真调过 swap_project_root（见 r484-probe 日志），这里核当前根确在仓外
    // ⚠ document.title 是 HTML 固定标题；Rust set_title 改的是**原生窗标题**，
    // 应用自绘标题栏里才有根名。⛔ 拿 document.title 判换根＝假 FAIL。
    const rootName = await p.evaluate(() => (document.body.innerText || '').slice(0, 400));
    item('换工程/换根（本批已真调 swap_project_root）', /r484-witness/.test(rootName),
      { title: rootName }, '真调用结果见 .tmpbuild/r484-realdevice.json 与 C 段现场');

    result.after = await snap();
  } catch (e) {
    result.error = String(e && e.stack || e).slice(0, 1200);
    console.error('FATAL', result.error);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(result, null, 2), 'utf8');
  console.log('JSON=' + path.join(OUT, OUT_NAME + '.json'));
  process.exit(result.error ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
