#!/usr/bin/env node
/**
 * R479 · 真机整链复检：构建遮罩（buildBanner）生命周期（可复现，⛔ 靠源码推理猜）。
 *
 * 补 `14` §6 标注「未跑」的真机整链复验：R478 修了 `Canvas.tsx` 成功路径不移除
 * 「正在构建电路（N 颗器件）…」横幅的 bug，但当时只由源码钉 + 单测 + 两侧 tsc 守卫。
 * 本脚本在**真 Tauri 壳 WebView2** 里点欢迎页的示例电路 → 走完整编译链
 * （useHostCompile → Yosys → circuitJson → Canvas 挂载 → displayOn），
 * 用 MutationObserver 记录横幅的出现/消失时戳，最终断言横幅归零。
 *
 * 前置：WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" pnpm app
 *   （且窗口停在欢迎页 / 有 [data-home-example] 可点；否则报 skip，不假绿）
 * 用法：node scripts/buildBannerRealCheck.cjs [--example example_and.v] [--wait 60000] [--out r479-banner]
 * 产物：.tmpbuild/<out>.{json,log}
 *
 * 口径：MutationObserver 的 record 时戳来自真 WebView2 页面内 performance.now()；
 * ⛔ 固定 sleep，全事件驱动 + 有界轮询。横幅若从未出现，会明确标注
 * 「dev 态小电路构建可能在单帧内完成、横幅出现即摘」而不是当成通过。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = argv.find((a) => /^https?:\/\//.test(a)) || 'http://127.0.0.1:9222';
const EXAMPLE = opt('--example', 'example_and.v');
const WAIT = Number(opt('--wait', '60000'));
const OUT_NAME = opt('--out', 'r479-banner');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), cdp: CDP, example: EXAMPLE, skipped: null, error: null };
  let main, observerInstalled = false;
  try {
    const browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    if (!ctx) throw new Error('CDP 连上但无 context');
    main = ctx.pages().find((p) => /app\.html/.test(p.url())) || ctx.pages()[0];
    if (!main) throw new Error('没有可用页面');
    report.url = main.url();

    // ① 装全程观察器 + 错误采集（页面侧，CDP evaluate 注入，跨 reload 用 window 变量存活期有限，
    //    本脚本不主动 reload，示例点击是 SPA 内导航）
    await main.evaluate(() => {
      const w = window;
      w.__r479 = { marks: [], errors: [], consoleErrors: [] };
      const mark = (kind, extra) => w.__r479.marks.push({
        kind, t: Math.round(performance.now() * 10) / 10, at: new Date().toISOString(), ...(extra || {}),
      });
      w.__r479.mark = mark;
      const count = () => document.querySelectorAll('[data-vv-build-banner]').length;
      w.__r479.count = count;
      mark('observer-installed', { bannersNow: count() });
      const mo = new MutationObserver(() => {
        const n = count();
        // 只在数量变化时记，避免属性变更刷屏
        if (n !== w.__r479._last) { w.__r479._last = n; mark('banner-count', { n }); }
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      w.__r479.mo = mo;
      w.addEventListener('error', (e) => { w.__r479.errors.push(String(e.message || e).slice(0, 200)); });
      w.addEventListener('unhandledrejection', (e) => { w.__r479.errors.push('rejection: ' + String(e.reason).slice(0, 200)); });
      // 采集 console.error（不劫持原函数，仅旁路监听 addEventListener 拿不到 console，用轻量代理）
      try {
        const orig = console.error.bind(console);
        console.error = (...a) => { try { w.__r479.consoleErrors.push(a.map(String).join(' ').slice(0, 200)); } catch {} orig(...a); };
      } catch {}
    });
    observerInstalled = true;

    // ② 点示例电路（真编译链入口）
    const btn = main.locator(`[data-home-example="${EXAMPLE}"]`);
    const btnCount = await btn.count();
    report.buttonCount = btnCount;
    if (btnCount === 0) {
      report.skipped = `欢迎页没有 [data-home-example="${EXAMPLE}"]（窗口不在欢迎页/示例已打开）`;
    } else {
      await main.evaluate(() => window.__r479.mark('click-before', { bannersNow: window.__r479.count() }));
      await btn.first().click({ timeout: 10000 });
      await main.evaluate(() => window.__r479.mark('click-after', { bannersNow: window.__r479.count() }));

      // ③ 事件驱动等「编译完成」信号：__djsDebug 出现（Canvas dev 钩子）或 SVG 里出现 joint cell
      const deadline = Date.now() + WAIT;
      let built = false;
      while (Date.now() < deadline) {
        const st = await main.evaluate(() => ({
          djs: typeof window.__djsDebug === 'object',
          banners: window.__r479.count(),
          cells: document.querySelectorAll('[model-id],[joint-cell]').length,
          svgCells: document.querySelectorAll('svg [model-id]').length,
        }));
        if (st.djs || st.svgCells > 0) { built = true; report.builtSignal = st; break; }
        await new Promise((r) => setTimeout(r, 300));
      }
      report.built = built;

      // ④ 终态：横幅必须归零（R478 修复的整链判据）。给构建完后一小段稳定窗。
      if (built) {
        const settleDeadline = Date.now() + 4000;
        while (Date.now() < settleDeadline) {
          const n = await main.evaluate(() => window.__r479.count());
          if (n === 0) break;
          await new Promise((r) => setTimeout(r, 200));
        }
      }
      report.final = await main.evaluate(() => ({
        bannersNow: window.__r479.count(),
        marks: window.__r479.marks,
        errors: window.__r479.errors,
        consoleErrors: window.__r479.consoleErrors.slice(0, 12),
        hasDjsDebug: typeof window.__djsDebug === 'object',
        cells: (() => { try { return window.__djsDebug?.cells?.()?.length ?? null; } catch { return null; } })(),
      }));
    }
  } catch (e) { report.error = String((e && e.stack) || e).slice(0, 700); }
  finally {
    if (observerInstalled && main) {
      try { await main.evaluate(() => { try { window.__r479?.mo?.disconnect(); } catch {} }); } catch {}
    }
  }

  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(report, null, 2) + '\n');
  const L = [`R479 真机构建遮罩生命周期复检  ${report.generatedAt}`, `  页面 ${report.url || '(无)'}  示例 ${EXAMPLE}`, ''];
  if (report.error) L.push('  探针错误: ' + report.error);
  if (report.skipped) L.push('  [skip] ' + report.skipped);
  L.push(`  [data-home-example] 按钮数: ${report.buttonCount ?? '(未取)'}`);
  if (report.builtSignal) L.push(`  构建完成信号: __djsDebug=${report.builtSignal.djs} svgCells=${report.builtSignal.svgCells}`);
  if (report.final) {
    const marks = report.final.marks || [];
    const t0 = marks.length ? marks[0].t : 0;
    L.push('', '  横幅生命周期（相对 ms）:');
    for (const m of marks) {
      L.push(`    +${String(Math.round(m.t - t0)).padStart(6)}ms  ${m.kind.padEnd(20)} ${m.n !== undefined ? 'n=' + m.n : ''} ${m.bannersNow !== undefined ? 'banners=' + m.bannersNow : ''}`);
    }
    const appeared = marks.some((m) => m.kind === 'banner-count' && m.n > 0);
    const finalZero = report.final.bannersNow === 0;
    L.push('', `  横幅出现过: ${appeared}   最终横幅数: ${report.final.bannersNow}   __djsDebug: ${report.final.hasDjsDebug}   joint cells: ${report.final.cells ?? '?'}`);
    L.push(`  页面 error: ${report.final.errors.length}   console.error: ${report.final.consoleErrors.length}`);
    for (const e of report.final.errors.slice(0, 5)) L.push('    ! ' + e);
    for (const e of report.final.consoleErrors.slice(0, 5)) L.push('    c ' + e);
    L.push('', `  ★ 判据: built=${report.built} && 最终横幅=0 ⇒ ${report.built && finalZero ? 'PASS（R478 遮罩修复真机整链闭环）' : 'INCONCLUSIVE / FAIL'}`);
    if (report.built && !appeared) {
      L.push('  注: 小电路构建太快，横幅可能在单帧内出现即摘、MutationObserver 未捕到 >0；');
      L.push('      终态归零仍成立，但「出现过」无证据 ⇒ 标注为部分取证，⛔ 冒充完整生命周期。');
    }
  }
  L.push('', '原始条目见 .tmpbuild/' + OUT_NAME + '.json');
  const text = L.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.log'), text);
  process.stdout.write(text);
  process.exit(0);
})();
