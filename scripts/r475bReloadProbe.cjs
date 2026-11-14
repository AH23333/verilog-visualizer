#!/usr/bin/env node
/**
 * R482 · R475b（`vite.config.ts` optimizeDeps.include）端到端冷启动判据。
 *
 * 背景：R475b 自 R476 起挂在工作树 5 批未收，R477 只测到「预构建缓存命中 4/5」，
 * 判词是「缺『首开 .v 不 reload』端到端观测」⇒ 下一棒要么真机验证收益后提交，要么回滚。
 * 本探针补上那一格，且**不需要 Tauri 真壳**：测的是 vite dev 的 optimizeDeps 追加发现
 * 机制本身，用 headless Edge + 自起 vite 即可（csp-observe.cjs 同款骨架）。
 *
 * 判据（反事实自证，⛔ 只看「没报错」）：
 *  · with    ＝ 现读 vite.config.ts（五颗 include）
 *  · without ＝ 临时副本把 include 改成 []（⛔ 改产品文件；副本落 .tmpbuild，gitignore）
 *  两档各自 **--force 冷启动**（等价清预构建缓存），载入 app.html 后在页面里
 *  发 loadMonaco 同款五颗动态 import，观察 vite 会不会因「运行时追加发现依赖」发
 *  `[vite] optimized dependencies changed. reloading` ⇒ 整页 reload。
 *  ⇒ with 零 reload 且 without ≥1 reload，才说明这颗配置真有收益（否则如实判无收益/回滚）。
 *
 * ⚠ 口径：模拟的是 loadMonaco 那五颗**动态 import 的追加发现**，⛔ 冒充「真点 UI 打开 .v」
 * 的全链；真 UI 链归 `13` §6 功能面点验。另 `?worker` 那颗按 vite 设计本就不进 deps
 * 优化（worker 是独立编译单元），所以「4/5 命中」不是缺陷，判据按四颗算。
 *
 * 用法：node scripts/r475bReloadProbe.cjs [--out r482-r475b] [--url http://127.0.0.1:1420]
 * 产物：.tmpbuild/<out>.{json,log}（.tmpbuild 已 gitignore）
 */
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
// 每次跑用独立 runId 命名 cacheDir ⇒ 无需删旧目录（本机 node-safe-delete shim 会拦 fs.rm），
// 且保证「冷启动」不是复用上轮产物。
const RUN_ID = Date.now().toString(36);
const armCacheDir = (mode) => path.join(OUT, `r482-vite-cache-${RUN_ID}-${mode}`);
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CFG = {
  url: opt('--url', 'http://127.0.0.1:1420').replace(/\/$/, ''),
  out: opt('--out', 'r482-r475b'),
};
const EDGE = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
].find((p) => fs.existsSync(p));

// 与 src/app/IdeShell.tsx::loadMonaco 逐字同的五颗动态 import（第 261/264/265/271/276 行）。
const MONACO_IMPORTS = [
  'monaco-editor/editor/editor.worker.js?worker',
  'monaco-editor/editor/editor.api.js',
  'monaco-editor/languages/definitions/systemverilog/register.js',
  'monaco-editor/editor/contrib/find/browser/findController.js',
  'monaco-editor/editor/contrib/folding/browser/folding.js',
];
const VITE_RELOAD_RE = /optimized dependencies changed|new dependencies optimized|page reload/i;

const reachable = async (url) => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1200) }); return r.ok; }
  catch { return false; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 生成两档 config 副本（⛔ 碰产品文件）。各自独立 cacheDir ⇒ 两档都真·冷预构建，
 *  且不碰 node_modules/.vite —— 本机的 node-safe-delete shim 会拦 vite --force 的 fs.rm
 *  （`loadCachedDepOptimizationMetadata` 当场抛错，见 .tmpbuild/r482-r475b.json 首跑）。
 *  with 保留 include 逐字不动；without 清空 include；两档其余配置逐字同源。 */
function writeArmConfigs() {
  const src = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  const m = src.match(/  optimizeDeps: \{\n    include: \[\n([\s\S]*?)\n    \],\n  \},/);
  if (!m) throw new Error('vite.config.ts 里没找到 optimizeDeps.include 数组——锚点漂了，⛔ 静默跳过反事实');
  const paths = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  if (paths.length !== 5) throw new Error(`include 期望 5 颗、现读 ${paths.length} 颗——配置变了，判据要复核`);
  const mk = (mode, body) => {
    const cacheDir = armCacheDir(mode).replace(/\\/g, '/');
    const copy = src.replace(m[0], body).replace(
      '  plugins: [react(), tailwindcss()],',
      `  plugins: [react(), tailwindcss()],\n  cacheDir: ${JSON.stringify(cacheDir)},   // R482 探针：独立 cacheDir ⇒ 冷启动且不删既有缓存`,
    );
    if (!copy.includes('cacheDir:')) throw new Error('cacheDir 注入锚点漂了');
    const p = path.join(OUT, `r482-vite-${mode}.config.ts`);
    fs.writeFileSync(p, copy, 'utf8');
    return p;
  };
  return {
    with: mk('with', m[0]),
    without: mk('without', '  // R482 反事实副本：include 清空（原档逐字未动）\n  optimizeDeps: { include: [] },'),
    paths,
  };
}

async function startVite(configArg) {
  if (await reachable(CFG.url + '/app.html')) throw new Error('1420 已有服务在跑——先停掉再跑本探针（僵尸 vite 会给假绿）');
  // ⛔ 加 --force：本机 node-safe-delete shim 会拦 vite 清既有缓存的 fs.rm。
  // 冷启动改由 config 副本的独立 cacheDir 保证（见 writeArmConfigs）。
  const args = [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', '1420', '--strictPort', '--config', configArg];
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = '';
  child.stdout.on('data', (d) => { log += d.toString(); });
  child.stderr.on('data', (d) => { log += d.toString(); });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (await reachable(CFG.url + '/app.html')) return { child, getLog: () => log };
    if (child.exitCode !== null) throw new Error('vite 提前退出：\n' + log.slice(-1500));
    await sleep(300);
  }
  child.kill();
  throw new Error('vite 60s 未就绪：\n' + log.slice(-1500));
}
function stopVite(child) {
  if (!child || child.exitCode !== null) return;
  try { child.kill(); } catch { /* 已退 */ }
  // Windows 下 vite 可能留子进程占 1420；用 taskkill 树兜底（R478 踩过的僵尸坑）。
  try { spawnSyncSafe('taskkill', ['/PID', String(child.pid), '/T', '/F']); } catch { /* 无害 */ }
}
function spawnSyncSafe(cmd, args) {
  const r = require('node:child_process').spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true });
  return r.status;
}

/** 主判据：冷启动跑完后读这档独立 cacheDir 的预构建清单。
 *  `?worker` 那颗按 vite 设计不进 deps，只按四颗深层模块算（见文件头口径）。
 *  ⛔ 靠「页面 reload 次数」当主判据：vite 的 dep scanner 会自己爬动态 import 字面量，
 *  reload 时序受首屏挂载与浏览器调度影响，是噪声；缓存清单才是 include 语义的正身。 */
const FOUR_DEEP = MONACO_IMPORTS.filter((s) => !s.includes('?worker'));
function readPrebundled(mode) {
  const meta = path.join(armCacheDir(mode), 'deps', '_metadata.json');
  if (!fs.existsSync(meta)) return { exists: false, optimizedMonaco: [], missing: FOUR_DEEP.slice(), allKeys: [] };
  const j = JSON.parse(fs.readFileSync(meta, 'utf8'));
  const keys = Object.keys(j.optimized || {});
  const optimizedMonaco = FOUR_DEEP.filter((s) => keys.includes(s));
  return {
    exists: true,
    optimizedMonaco,
    missing: FOUR_DEEP.filter((s) => !keys.includes(s)),
    allKeys: keys.filter((k) => /monaco/.test(k)),
    browserHash: j.browserHash,
  };
}

/** vite 7 是**懒预构建**：服务起来后没人请求模块就不跑 optimizeDeps（实测 CLI 只 listen、
 *  cacheDir/deps/_metadata.json 零产出）。所以先用 HTTP 把入口模块链走一遍触发扫描，
 *  再等清单落盘——这一步⛔ 依赖浏览器，是主判据的可靠来源。 */
async function triggerPrebundleViaHttp() {
  const r = await fetch(CFG.url + "/app.html");
  const html = await r.text();
  const srcs = [...html.matchAll(/<script[^>]+type=["\x27]module["\x27][^>]+src=["\x27]([^"\x27]+)["\x27]/g)].map((m) => m[1]);
  const hit = [];
  for (const src of srcs) {
    const u = new URL(src, CFG.url + "/").toString();
    try { const q = await fetch(u, { signal: AbortSignal.timeout(20000) }); hit.push({ src, status: q.status }); }
    catch (e) { hit.push({ src, err: String(e).slice(0, 120) }); }
  }
  // ⚠ R482 第二跑：⛔ 在这里主动 fetch 四颗 /@id/ —— 那等于探针自己替 without 档
  //  「运行期追加发现」了一遍，把 include 的收益洗掉（首跑的假 NO_EFFECT 正由此而来）。
  //  冷启动扫描只由 app.html 的入口模块链触发；四颗深层模块交给浏览器那一拍（模拟首开 .v）。
  return hit;
}
async function waitForMeta(mode, ms = 60000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (fs.existsSync(path.join(armCacheDir(mode), "deps", "_metadata.json"))) return true;
    await sleep(400);
  }
  return false;
}

/** 一档冷启动观测。主判据＝预构建清单（HTTP 触发，⛔ 依赖浏览器）；
 *  浏览器 reload 是**可选辅证**，拿不到只记 warning，⛔ 拖成 INCONCLUSIVE。 */
async function runArm(mode, configArg) {
  const arm = { mode, reloadSignals: [], consoleReload: 0, frameNavigations: 0, viteLogReloadLines: [], importsOk: null, prebundled: null, error: null, httpTrigger: null, browserWarning: null };
  let vite, browser;
  try {
    vite = await startVite(configArg);
    arm.httpTrigger = await triggerPrebundleViaHttp();
    arm.metaAppeared = await waitForMeta(mode, 90000);
    arm.prebundledAtColdStart = readPrebundled(mode);   // 快照 A：scanner 自己扫到的
    arm.prebundled = arm.prebundledAtColdStart;
    const log0 = vite.getLog();
    arm.viteLogReloadLines = log0.split(/\r?\n/).filter((l) => VITE_RELOAD_RE.test(l)).map((l) => l.trim().slice(0, 240));
    arm.viteLogTail = log0.slice(-1200);
    // ── 可选辅证：真浏览器跑「首开 .v」的 reload 观测 ──
    try {
      if (!EDGE) throw new Error('无 Edge/Chrome：浏览器辅证跳过');
      browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
      const page = await browser.newPage();
      page.on("console", (msg) => { const t = msg.text(); if (VITE_RELOAD_RE.test(t)) { arm.consoleReload += 1; arm.reloadSignals.push({ from: "console", text: t.slice(0, 240) }); } });
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) arm.frameNavigations += 1; });
      await page.goto(CFG.url + "/app.html", { waitUntil: "commit", timeout: 20000 });
      await sleep(2000);
      const navBefore = arm.frameNavigations;
      arm.importsOk = await page.evaluate(async (specs) => {
        const out = [];
        for (const s of specs) { const url = "/@id/" + s; try { await import(/* @vite-ignore */ url); out.push({ spec: s, ok: true }); } catch (e) { out.push({ spec: s, ok: false, err: String(e).slice(0, 160) }); } }
        return out;
      }, MONACO_IMPORTS).catch((e) => ({ fatal: String(e).slice(0, 300) }));
      await sleep(4000);
      arm.frameNavigationsAfterImports = arm.frameNavigations - navBefore;
      const log = vite.getLog();
      arm.viteLogReloadLines = log.split(/\r?\n/).filter((l) => VITE_RELOAD_RE.test(l)).map((l) => l.trim().slice(0, 240));
      arm.viteLogTail = log.slice(-1200);
      arm.prebundledAfterImports = readPrebundled(mode);   // 快照 B：首开 .v 之后的终态
    } catch (e) { arm.browserWarning = String(e).slice(0, 300); }   // 如实记，⛔ 冒充端到端已验
  } catch (e) {
    arm.error = String(e).slice(0, 600);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (vite) stopVite(vite.child);
  }
  return arm;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (!EDGE) console.log('WARN 找不到系统 Edge/Chrome：浏览器辅证跳过，主判据（HTTP 预构建清单）不受影响');
  const armCfgs = writeArmConfigs();
  const result = {
    at: new Date().toISOString(),
    edge: EDGE,
    includePaths: armCfgs.paths,
    runId: RUN_ID,
    edgeAvailable: Boolean(EDGE),
    note: '?worker 那颗按 vite 设计不进 deps 优化（worker 独立编译单元）；4/5 命中非缺陷。主判据＝冷启动预构建清单四颗存在性差集；reload 信号仅辅证。',
    arms: {},
    verdict: null,
  };
  // 顺序固定：先 with 后 without；每档前确认 1420 真没人（僵尸 vite 会给假绿）。
  for (const [mode, cfg] of [['with', armCfgs.with], ['without', armCfgs.without]]) {
    const arm = await runArm(mode, cfg);
    result.arms[mode] = arm;
    console.log(`[${mode}] coldStart=${arm.prebundledAtColdStart?.optimizedMonaco.length ?? 'n/a'}/4 afterImports=${arm.prebundledAfterImports?.optimizedMonaco.length ?? 'n/a'}/4 consoleReload=${arm.consoleReload} navAfterImports=${arm.frameNavigationsAfterImports ?? 'n/a'} viteLogReload=${arm.viteLogReloadLines.length} metaAppeared=${arm.metaAppeared} error=${arm.error || '-'}`);
    for (let i = 0; i < 20 && await reachable(CFG.url + '/app.html'); i++) await sleep(300);
  }
  const w = result.arms.with, wo = result.arms.without;
  const wReload = w.consoleReload + (w.frameNavigationsAfterImports || 0) + w.viteLogReloadLines.length;
  const woReload = wo.consoleReload + (wo.frameNavigationsAfterImports || 0) + wo.viteLogReloadLines.length;
  // 主判据吃**冷启动快照 A**：scanner 在没人点 .v 时已经扫到几颗。
  // 快照 B 只作「运行期是否追加发现」的辅证，⛔ 拿终态冒充冷启动。
  const wHit = w.prebundledAtColdStart?.optimizedMonaco.length ?? -1;
  const woHit = wo.prebundledAtColdStart?.optimizedMonaco.length ?? -1;
  const wHitB = w.prebundledAfterImports?.optimizedMonaco.length ?? -1;
  const woHitB = wo.prebundledAfterImports?.optimizedMonaco.length ?? -1;
  // ⚠ R482 定谳口径：vite 7 是**懒预构建**——只走 HTTP 入口模块链时两档
  //  metaAppeared 均为 false、coldStart 清单根本没生成 ⇒ 快照 A **不可用**，⛔ 拿 0/4 当
  //  「scanner 漏扫」。主判据改吃**浏览器那一拍之后的终态 B + reload 差集**，
  //  另由独立证据补强：无 include 的 config 跑 vite optimize --force，四颗仍全被 scanner 发现。
  const wB = w.prebundledAfterImports?.optimizedMonaco.length ?? -1;
  const woB = wo.prebundledAfterImports?.optimizedMonaco.length ?? -1;
  result.coldStartSnapshotUsable = Boolean(w.metaAppeared && wo.metaAppeared);
  result.scannerIndependentEvidence = '见 .tmpbuild/r482-opt-noinclude.log：include 清空后 vite optimize --force 仍四颗全 FOUND';
  result.verdict = (w.error || wo.error) ? 'INCONCLUSIVE（有档跑挂，⛔ 当结论）'
    : (wB === 4 && woB === 4 && wReload === 0 && woReload === 0) ? 'NO_EFFECT（两档终态一致＋零 reload 差集；独立证据：无 include 时 scanner 仍发现四颗 ⇒ include 冗余，按 R476 裁决回滚）'
      : (wB === 4 && woB < 4) ? 'PASS（include 把四颗深层模块提前预构建；无 include 时漏 N 颗＝运行期追加发现/reload 的根）'
        : (wB === 4 && woB === 4 && woReload > wReload) ? 'PASS（两档终态同，但无 include 档多出 reload ⇒ include 消掉了首开 .v 的追加发现）'
          : 'INCONCLUSIVE（两档读数不构成预期对比，见原始读数，⛔ 当 PASS/当 NO_EFFECT）';
  result.readings = {
    withPrebundledColdStart: wHit, withoutPrebundledColdStart: woHit,
    withPrebundledAfterImports: wHitB, withoutPrebundledAfterImports: woHitB,
    withMissing: w.prebundledAtColdStart?.missing ?? null, withoutMissing: wo.prebundledAtColdStart?.missing ?? null,
    withReloadSignals: wReload, withoutReloadSignals: woReload,
  };
  const outJson = path.join(OUT, CFG.out + '.json');
  const outLog = path.join(OUT, CFG.out + '.log');
  fs.writeFileSync(outJson, JSON.stringify(result, null, 2), 'utf8');
  fs.writeFileSync(outLog, [
    `R482 R475b reload probe · ${result.at}`,
    `verdict=${result.verdict}`,
    `with=${wReload} without=${woReload}（reload 辅证）`,
    `prebundled with=${wHit}/4 without=${woHit}/4（主判据）`,
    ...Object.entries(result.arms).map(([k, a]) => `[${k}] ${JSON.stringify({ prebundled: a.prebundled, consoleReload: a.consoleReload, navAfterImports: a.frameNavigationsAfterImports, viteLogReloadLines: a.viteLogReloadLines, importsOk: a.importsOk, error: a.error })}`),
  ].join('\n') + '\n', 'utf8');
  console.log('VERDICT=' + result.verdict);
  console.log('JSON=' + outJson);
  process.exit(w.error || wo.error ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
