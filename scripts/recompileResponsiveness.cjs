#!/usr/bin/env node
/**
 * R479 · 真机复检第三枪：重新编译的主线程响应性 + 横幅多枪收敛。
 *
 * 用户最初报障「编译大型电路和仿真时会直接卡死」。R478 分段归因已知 displayOn 是
 * 同步冻结源，但用户可感知的「卡死」＝主线程被独占、UI 无响应。本脚本在真 Tauri 壳
 * 里点「重新编译」触发真实重建，页面侧用 rAF 心跳记录最长无响应间隙（maxGap），
 * 并同时记录横幅 ADD/REMOVE 序列，断言每次 ADD 都有配对 REMOVE、终态归零。
 *
 * 前置：真壳 app.html 已编译出一个电路（有 [title*=重新读取并编译] 按钮）。
 * 用法：node scripts/recompileResponsiveness.cjs [--out r479-resp]
 * 产物：.tmpbuild/<out>.{json,log}
 *
 * ⚠ 小电路（example_and.v，4~7 器件）的 maxGap 只作「让帧是否有效」的下界证据，
 *    ⛔ 冒充大电路冻窗基线（大电路基线见 r477-circuit2 / r478-rendercost）。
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
const OUT_NAME = opt('--out', 'r479-resp');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), cdp: CDP, error: null, skipped: null };
  let main;
  try {
    const browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    main = ctx.pages().find((p) => /app\.html/.test(p.url())) || ctx.pages()[0];
    if (!main) throw new Error('没有 app.html 页面');
    report.url = main.url();

    const btn = main.locator('button[title*="重新读取并编译"], button[title*="重新编译"]');
    const btnCount = await btn.count();
    report.recompileButtonCount = btnCount;
    if (btnCount === 0) {
      report.skipped = '当前页面没有「重新编译」按钮（未编译出电路 / 不在画布页）';
    } else {
      // ① 页面侧装 rAF 心跳 + 横幅 ADD/REMOVE 观察器
      await main.evaluate(() => {
        const w = window;
        w.__resp = { gaps: [], ev: [], t0: performance.now(), last: performance.now(), raf: 0 };
        const now = () => performance.now();
        const tick = () => {
          const t = now();
          w.__resp.gaps.push({ t: Math.round(t - w.__resp.t0), gap: Math.round((t - w.__resp.last) * 10) / 10 });
          w.__resp.last = t;
          w.__resp.raf = requestAnimationFrame(tick);
        };
        w.__resp.raf = requestAnimationFrame(tick);
        const mo = new MutationObserver((muts) => {
          for (const m of muts) {
            for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches?.('[data-vv-build-banner]'))
              w.__resp.ev.push({ kind: 'ADD', t: Math.round(now() - w.__resp.t0), text: (n.textContent || '').slice(0, 50) });
            for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches?.('[data-vv-build-banner]'))
              w.__resp.ev.push({ kind: 'REMOVE', t: Math.round(now() - w.__resp.t0), text: (n.textContent || '').slice(0, 50) });
          }
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
        w.__resp.mo = mo;
      });

      await new Promise((r) => setTimeout(r, 500));   // 采一段基线心跳
      const baseLen = await main.evaluate(() => window.__resp.gaps.length);
      report.baselineGapSamples = baseLen;

      // ② 真点「重新编译」
      const clickAt = await main.evaluate(() => Math.round(performance.now() - window.__resp.t0));
      report.clickAtMs = clickAt;
      await btn.first().click({ timeout: 10000 });

      // ③ 等 8 秒让编译/构建/摘横幅走完（事件驱动 + 有界窗，⛔ 固定长 sleep 判成败）
      await new Promise((r) => setTimeout(r, 8000));

      report.result = await main.evaluate((clickAt) => {
        const w = window.__resp;
        cancelAnimationFrame(w.raf);
        w.mo.disconnect();
        const gaps = w.gaps;
        const during = gaps.filter((g) => g.t >= clickAt - 100 && g.t <= clickAt + 8000);
        const maxGap = during.reduce((a, g) => g.gap > a.gap ? g : a, { t: 0, gap: 0 });
        const slow = during.filter((g) => g.gap > 100).length;
        // 只统计 clickAt 之后的事件：观察器安装时可能正赶上一次构建的收尾
        // （那次 REMOVE 会先于本次 ADD 出现），把它算进来会假报 ADD/REMOVE 不配对。
        const scoped = w.ev.filter((x) => x.t >= clickAt);
        const adds = scoped.filter((x) => x.kind === 'ADD');
        const removes = scoped.filter((x) => x.kind === 'REMOVE');
        const strayRemoves = w.ev.filter((x) => x.t < clickAt && x.kind === 'REMOVE').length;
        return {
          totalGapSamples: gaps.length, duringSamples: during.length,
          maxGap, slowFramesOver100ms: slow,
          top5Gaps: [...during].sort((a, b) => b.gap - a.gap).slice(0, 5),
          bannerEvents: scoped, preClickRemoves: strayRemoves, adds: adds.length, removes: removes.length,
          finalBanners: document.querySelectorAll('[data-vv-build-banner]').length,
          djs: typeof window.__djsDebug === 'object',
          cells: (() => { try { return window.__djsDebug?.cells?.()?.length ?? null; } catch { return null; } })(),
        };
      }, clickAt);
    }
  } catch (e) { report.error = String((e && e.stack) || e).slice(0, 700); }

  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(report, null, 2) + '\n');
  const L = [`R479 真机重新编译响应性 + 横幅多枪  ${report.generatedAt}`, `  页面 ${report.url || '(无)'}`, ''];
  if (report.error) L.push('  错误: ' + report.error);
  if (report.skipped) L.push('  [skip] ' + report.skipped);
  L.push(`  「重新编译」按钮数: ${report.recompileButtonCount ?? '?'}  基线心跳样本: ${report.baselineGapSamples ?? '?'}`);
  if (report.result) {
    const r = report.result;
    L.push('', `  心跳样本 ${r.totalGapSamples}（构建窗内 ${r.duringSamples}）`);
    L.push(`  最大无响应间隙: ${r.maxGap.gap}ms @ +${r.maxGap.t}ms   >100ms 的帧: ${r.slowFramesOver100ms}`);
    L.push('  Top5 间隙: ' + r.top5Gaps.map((g) => `${g.gap}ms@${g.t}`).join(', '));
    L.push('', `  横幅事件(click 之后): ADD ${r.adds} / REMOVE ${r.removes}   [click 前收尾 REMOVE ${r.preClickRemoves} 已排除]   终态横幅 ${r.finalBanners}   cells ${r.cells}`);
    for (const e of r.bannerEvents) L.push(`    +${String(e.t).padStart(6)}ms  ${e.kind.padEnd(6)} ${e.text}`);
    const paired = r.adds > 0 && r.adds === r.removes && r.finalBanners === 0;
    L.push('', `  ★ 横幅收敛: ${paired ? 'PASS（本次编译每次出现都配对摘除、终态 0）' : 'FAIL/INCONCLUSIVE'}`);
    L.push(`  ★ 响应性: 小电路最大阻塞 ${r.maxGap.gap}ms（R475 让帧 + R478 摘横幅后的下界证据；⛔ 冒充大电路基线）`);
  }
  L.push('', '原始条目见 .tmpbuild/' + OUT_NAME + '.json');
  const text = L.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.log'), text);
  process.stdout.write(text);
  process.exit(0);
})();
