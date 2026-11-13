#!/usr/bin/env node
/**
 * R459 · CSP 阶段 A（Report-Only）自动观测驱动。
 *
 * 取代 `docs/wb-found/10-CSP真机点验清单.md` §1 的「打开 Console 手抄 [Report Only]
 * Refused to ...」：收 `securitypolicyviolation` 事件 + Console 文案，落结构化日志，
 * 供阶段 B 反推最小指令集。
 *
 * ⚠ 真机实测更正（R459，Edge 152 / WebView2 同核）：
 *   `Content-Security-Policy-Report-Only` **不支持 `<meta http-equiv>`**。
 *   浏览器原文："The report-only Content Security Policy '...' was delivered via a
 *   <meta> element, which is disallowed. The policy has been ignored."
 *   ⇒ 清单 §1 初版让四入口加 meta 是错的，会产出 violations=0 的**假绿**。
 *   本脚本一律用 **HTTP 响应头**下发（route.fetch + fulfill 改写 document 响应头），
 *   产品入口 HTML 保持零改动；Tauri 真壳若 asset:// 拦不到，见 12 交接文档 §2 的
 *   `app.security.headers` 方案。
 *
 * 用法：
 *   node scripts/csp-observe.cjs --policy loose  --out csp-observe-loose
 *   node scripts/csp-observe.cjs --policy strict --out csp-observe-strict
 *       自己起 vite(1420) + 系统 Edge headless，逐个打开四入口。loose＝宽松基线；
 *       strict＝去掉 unsafe-inline/unsafe-eval 的哨兵，实测「真收紧要处理多少内联脚本」。
 *   node scripts/csp-observe.cjs --no-server --url http://127.0.0.1:1420
 *       连已起的 vite，不自起服务器。
 *   node scripts/csp-observe.cjs --cdp http://127.0.0.1:9222 --duration 120
 *       连已跑的 Tauri 真壳 WebView2（启动前设
 *       WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222），
 *       默认 reload 一次以载入策略头，留 120s 供人工按 10 §3 点 14 项功能面。
 *       --no-reload 可保留现场（但已加载页面吃不到策略头，只收 Console）。
 *
 * 产物（.tmpbuild 已 gitignore）：.tmpbuild/<out>.json / .tmpbuild/<out>.log
 *
 * 纪律：阶段 B 收紧必须以本日志为据；无日志不得凭猜删 unsafe-eval / unsafe-inline。
 * Report-Only 不阻断，所以本脚本跑起来不会白屏；日志里的 "其他页面错误" 是既有问题，
 * 别当成 CSP 违规（10 §1 第 4 条）。
 */
'use strict';
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = join(__dirname, '..');
const OUT = join(ROOT, '.tmpbuild');
const ENTRIES = ['app.html', 'index.html', 'doc.html', 'gates.html'];
const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find(existsSync);
const CSP_CONSOLE = /Content Security Policy|\[Report Only\]|Refused to (load|execute|apply|frame|connect)/i;

// 两份策略都通过 **响应头** 下发。strict 是「真收紧」的零破坏哨兵：Report-Only
// 不阻断，但会把所有 inline/eval 与非白名单 URI 点名，直接产出阶段 B 的工作清单。
const POLICIES = {
  loose: "default-src 'self' 'unsafe-inline' data: blob: asset: http://asset.localhost; script-src 'self' 'unsafe-inline' 'unsafe-eval' asset: http://asset.localhost; worker-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost ws: wss: http://tauri.localhost; object-src 'none'; base-uri 'none'",
  strict: "default-src 'self' data: blob: asset: http://asset.localhost; script-src 'self' asset: http://asset.localhost; worker-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost ws: wss: http://tauri.localhost; object-src 'none'; base-uri 'none'",
};

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CFG = {
  cdp: opt('--cdp', null),
  url: opt('--url', 'http://127.0.0.1:1420').replace(/\/$/, ''),
  noServer: argv.includes('--no-server'),
  noReload: argv.includes('--no-reload'),
  duration: Number(opt('--duration', '60')) * 1000,
  policy: opt('--policy', 'loose'),
  out: opt('--out', 'csp-observe'),
};
if (!POLICIES[CFG.policy]) throw new Error('--policy 只接受 loose | strict');
const POLICY = POLICIES[CFG.policy];

// 页面侧采集器：Report-Only 与强制 CSP 都会触发 securitypolicyviolation。
// capture 阶段 + 尽早注册，避免 SPA 自己吞掉事件。
const INIT = `(() => {
  if (window.__VV_CSP__) return;
  window.__VV_CSP__ = [];
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__VV_CSP__.push({
      directive: e.effectiveDirective || e.violatedDirective || '',
      blockedURI: e.blockedURI || '',
      sourceFile: e.sourceFile || '',
      line: e.lineNumber || 0,
      column: e.columnNumber || 0,
      disposition: e.disposition || '',
      at: Date.now()
    });
  }, true);
})();`;

/**
 * 唯一合规的 Report-Only 下发方式：改写 **document 响应头**。
 * 只拦主文档（下游资源继承主文档 CSP）；清掉已有的 CSP 头避免两份策略取交集。
 * ⛔ 不许改回 <meta http-equiv>：Report-Only 走 meta 会被浏览器整条忽略（见文件头）。
 */
async function installPolicy(page) {
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.resourceType() !== 'document') { await route.continue(); return; }
    let resp;
    try { resp = await route.fetch(); }
    catch { await route.continue(); return; }
    const headers = { ...resp.headers() };
    delete headers['content-security-policy'];
    delete headers['content-security-policy-report-only'];
    headers['Content-Security-Policy-Report-Only'] = POLICY;
    await route.fulfill({ response: resp, headers });
  });
}

async function reachable(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); return r.ok; }
  catch { return false; }
}

async function ensureServer() {
  if (await reachable(CFG.url + '/app.html')) return null;
  if (CFG.noServer) throw new Error('vite 未起：先跑 pnpm dev，或去掉 --no-server 让本脚本自起');
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) throw new Error('找不到 node_modules/vite/bin/vite.js，先 pnpm install');
  const child = spawn(process.execPath, [viteBin, '--port', '1420', '--strictPort'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d.toString(); });
  child.stderr.on('data', (d) => { log += d.toString(); });
  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) {
    if (await reachable(CFG.url + '/app.html')) return child;
    if (child.exitCode !== null) throw new Error('vite 提前退出：\n' + log.slice(-1200));
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill();
  throw new Error('vite 40s 未就绪：\n' + log.slice(-1200));
}

function attach(page, bucket) {
  page.on('console', (m) => {
    const text = m.text();
    if (CSP_CONSOLE.test(text)) bucket.console.push({ type: m.type(), text });
  });
  page.on('pageerror', (e) => bucket.pageErrors.push(String((e && e.message) || e)));
  page.on('requestfailed', (r) => {
    const f = r.failure();
    if (f && /ERR_BLOCKED_BY_CSP|ERR_BLOCKED_BY_CLIENT/i.test(f.errorText)) {
      bucket.blockedRequests.push({ url: r.url(), error: f.errorText });
    }
  });
}

const blank = (entry) => ({ entry, violations: [], console: [], pageErrors: [], blockedRequests: [], loadError: null });

async function scanVite() {
  const server = await ensureServer();
  if (!EDGE) throw new Error('找不到系统 Edge/Chrome，用 --cdp 连真壳，或改 EDGE 候选路径');
  const browser = await chromium.launch({
    executablePath: EDGE, headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--remote-allow-origins=*'],
  });
  const results = [];
  try {
    for (const entry of ENTRIES) {
      const bucket = blank(entry);
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.addInitScript(INIT);
      await installPolicy(page);
      attach(page, bucket);
      try {
        await page.goto(CFG.url + '/' + entry, { waitUntil: 'domcontentloaded', timeout: 20000 });
        try { await page.waitForLoadState('networkidle', { timeout: 8000 }); } catch { /* 长连接不必等满 */ }
        // 观测窗口：让 globals.ts 的动态注入 / Monaco / worker 有落地机会（非测试断言，无事件可等）。
        await page.waitForTimeout(2500);
        try { bucket.violations = await page.evaluate(() => window.__VV_CSP__ || []); } catch { /* 页面已崩 */ }
      } catch (e) {
        bucket.loadError = String((e && e.message) || e);
      }
      results.push(bucket);
      await page.close();
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  return { mode: 'vite+edge-headless', base: CFG.url, results };
}

async function scanCdp() {
  const browser = await chromium.connectOverCDP(CFG.cdp);
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error('CDP 连上了但没有 page context：真壳窗口起来了吗？');
  const pages = ctx.pages();
  const buckets = pages.map((p, i) => blank((p.url() || 'page-' + i).slice(0, 160)));
  for (let i = 0; i < pages.length; i++) {
    attach(pages[i], buckets[i]);
    await installPolicy(pages[i]);
    try { await pages[i].addInitScript(INIT); } catch { /* 页面正在导航 */ }
    if (!CFG.noReload) {
      try { await pages[i].reload({ waitUntil: 'domcontentloaded', timeout: 20000 }); }
      catch (e) { buckets[i].loadError = 'reload: ' + String((e && e.message) || e); }
    }
    try { await pages[i].evaluate(INIT); } catch { /* 页面已关 */ }
  }
  process.stdout.write(
    `已连 CDP ${CFG.cdp}，${pages.length} 个页面${CFG.noReload ? '（未 reload，只收 Console）' : '（已 reload 载入策略头）'}；` +
    `留 ${CFG.duration / 1000}s 供人工点 10 §3 的 14 项…\n` +
    `若 asset:// 文档响应无法被 route 拦截（日志全 0 且 Console 无策略文案），改走 12 §2 的 app.security.headers。\n`,
  );
  await new Promise((r) => setTimeout(r, CFG.duration));
  for (let i = 0; i < pages.length; i++) {
    try { buckets[i].violations = await pages[i].evaluate(() => window.__VV_CSP__ || []); } catch { /* 页面已关 */ }
  }
  // connectOverCDP 下不调用 browser.close()：那是用户的真机窗口，写盘后退出进程即断开。
  return { mode: 'cdp-live-tauri', cdp: CFG.cdp, durationMs: CFG.duration, reload: !CFG.noReload, results: buckets };
}

function summarize(data) {
  const all = data.results.flatMap((r) => r.violations.map((v) => ({ ...v, entry: r.entry })));
  const tally = new Map();
  for (const v of all) {
    const key = `${v.directive} | ${v.blockedURI || '(inline/eval)'}`;
    const row = tally.get(key) || { count: 0, entries: new Set(), disposition: v.disposition };
    row.count++; row.entries.add(v.entry); tally.set(key, row);
  }
  const lines = [
    `CSP 阶段 A 观测摘要  ${new Date().toISOString()}`,
    `模式: ${data.mode}${data.base ? '  base: ' + data.base : ''}${data.cdp ? '  cdp: ' + data.cdp : ''}`,
    `策略: ${CFG.policy}  ⚠ 由 HTTP 响应头下发（Report-Only 不支持 <meta>）`,
    `  ${POLICY}`,
    `入口: ${data.results.length}  违规总数: ${all.length}  去重形态: ${tally.size}`,
    '='.repeat(78),
    '',
  ];
  for (const r of data.results) {
    lines.push(`[${r.entry}] violations=${r.violations.length} cspConsole=${r.console.length} pageErrors=${r.pageErrors.length} blockedReq=${r.blockedRequests.length}${r.loadError ? ' loadError=' + r.loadError : ''}`);
    for (const e of r.pageErrors.slice(0, 3)) lines.push(`    其他错误(非CSP): ${e.slice(0, 160)}`);
  }
  lines.push('', '-'.repeat(78), '按「指令 | 被拦 URI」去重（阶段 B 定最小指令集的原始依据）：');
  if (!tally.size) lines.push('  （无违规：这份策略下没有资源被拒；收紧前仍需真壳复跑 10 §3 全表）');
  for (const [key, row] of [...tally.entries()].sort((a, b) => b[1].count - a[1].count)) {
    lines.push(`  ${String(row.count).padStart(4)}x [${row.disposition}] ${key}  ← ${[...row.entries].join(',')}`);
  }
  // dev 态的 @vite/client 是 HMR 注入器，生产构建里根本不存在：它产生的 style 违规是噪音，
  // 阶段 B 若照单全收会误判「必须保留 style-src unsafe-inline」。直接在日志里标出来。
  const devOnly = all.filter((v) => /@vite\/client/.test(v.sourceFile || '')).length;
  const srcTally = new Map();
  for (const v of all) {
    const k = (v.sourceFile || '(unknown)').replace(/^https?:\/\/[^/]+/, '');
    srcTally.set(k, (srcTally.get(k) || 0) + 1);
  }
  lines.push('', '-'.repeat(78), '违规来源 Top（区分 dev-only 噪音与真要处理的内联）：');
  for (const [k, n] of [...srcTally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) {
    lines.push(`  ${String(n).padStart(4)}x ${k}${/@vite\/client/.test(k) ? '   ← dev-only，生产构建无此文件' : ''}`);
  }
  if (devOnly) {
    lines.push(`  ⚠ dev-only 合计 ${devOnly}/${all.length} 条；阶段 B 必须在生产态（` +
      'vite preview / 真壳发布构建）复测，勿据 dev 数据直接定最小指令集。');
  }
  lines.push('', '提示：disposition=report 属 Report-Only（未阻断）；enforce 才说明已有强制策略在拦。');
  lines.push(`原始条目见 .tmpbuild/${CFG.out}.json；阶段 B 收紧请以本日志为据，勿凭猜删 unsafe-eval。`);
  return lines.join('\n') + '\n';
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const data = CFG.cdp ? await scanCdp() : await scanVite();
  data.generatedAt = new Date().toISOString();
  data.policyName = CFG.policy;
  data.policy = POLICY;
  writeFileSync(join(OUT, CFG.out + '.json'), JSON.stringify(data, null, 2) + '\n');
  const text = summarize(data);
  writeFileSync(join(OUT, CFG.out + '.log'), text);
  process.stdout.write(text);
  process.exit(0);
})().catch((e) => {
  console.error('[csp-observe] 失败：', (e && e.stack) || e);
  process.exit(1);
});
