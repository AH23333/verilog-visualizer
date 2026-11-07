// ============================================================================
// 用户旅程走查（2026-11-07 调度线③）——双腿：
//   腿一（渲染面）：CDP 探 .monaco-workbench——真宿主 workbench 起不起得来（台账 §十七 的雷）；
//   腿二（命令层）：journeySuite 车内驱动（extensionTestsPath）——20 颗命令真执行逐颗记。
// 产物＝.tmpbuild/journey/report.md。跑法：node extension/journey-launch.mjs
// ============================================================================
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const APP = 'D:/vv-studio/vscode';
const exe = path.join(APP, '.build', 'electron', 'Verilog Visualizer.exe');
const PORT = 9334;
const scratch = path.join(here, '..', '.tmpbuild', 'journey');
fs.mkdirSync(scratch, { recursive: true });
const ws = fs.mkdtempSync(path.join(scratch, 'ws-'));

const seed = {
  'top.v': 'module top; adder a1(); adder a2(); endmodule\n',
  'adder.v': 'module adder; endmodule\n',
  'demo/mini.djs': '{"cells":[]}',
  '.verilogviz.json': JSON.stringify({ circuits: ['demo/mini.djs'], bindings: { adder: 'adder.v' } }),
};
for (const [rel, text] of Object.entries(seed)) {
  const p = path.join(ws, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}

esbuild.buildSync({
  entryPoints: [path.join(here, 'src', 'test-real', 'journeySuite.ts')],
  bundle: true, platform: 'node', format: 'cjs',
  outfile: path.join(here, 'dist', 'journeySuite.cjs'),
  external: ['vscode'],
  logLevel: 'silent',
});

const resultsPath = path.join(scratch, `vv-journey-${Date.now()}.json`);
const args = [
  '.', ws,
  '--extensionDevelopmentPath', path.join(repo, 'extension'),
  '--extensionTestsPath', path.join(repo, 'extension', 'dist', 'journeySuite.cjs'),
  '--user-data-dir', path.join(scratch, `profile-${Date.now()}`),
  '--disable-extension', 'local.verilog-visualizer-vscode',
  '--disable-workspace-trust', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
];
console.log(`[journey] 拉真机（车内驱动＋CDP:${PORT}），工程 ${ws}`);
const cleanEnv = { ...process.env };
delete cleanEnv.ELECTRON_RUN_AS_NODE; delete cleanEnv.NODE_OPTIONS;
const child = spawn(exe, args, {
  cwd: APP,
  env: { ...cleanEnv, NODE_ENV: 'development', VSCODE_DEV: '1', VSCODE_CLI: '1', VV_REAL_RESULTS: resultsPath },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let hostOut = '';
child.stdout.on('data', (d) => { hostOut += String(d); });
child.stderr.on('data', (d) => { hostOut += String(d); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 腿一：渲染面探针（workbench 起不起得来＝它自己就是头条发现）
const renderProbe = (async () => {
  const probe = { attached: false, mounted: false, errs: [] };
  try {
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch { /* 未起 */ }
      await sleep(500);
    }
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    let page;
    for (let i = 0; i < 30 && !page; i++) {
      page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes('workbench.html'));
      if (!page) await sleep(1000);
    }
    if (!page) { probe.errs.push('30s 无 workbench.html 页'); await browser.close(); return probe; }
    probe.attached = true;
    page.on('pageerror', (e) => probe.errs.push(String(e).slice(0, 160)));
    await page.screenshot({ path: path.join(scratch, 'boot.png') }).catch(() => {});
    for (let i = 0; i < 12; i++) {
      if (await page.locator('.monaco-workbench').count()) { probe.mounted = true; break; }
      await sleep(5000);
    }
    await page.screenshot({ path: path.join(scratch, 'boot-60s.png') }).catch(() => {});
    await browser.close();
  } catch (e) { probe.errs.push(String(e).slice(0, 200)); }
  return probe;
})();

// 腿二：等车内驱动跑完
const driverDone = (async () => {
  for (let i = 0; i < 300; i++) {
    if (fs.existsSync(resultsPath + '.done')) return true;
    await sleep(1000);
  }
  return false;
})();

const [probe, doneOk] = await Promise.all([renderProbe, driverDone]);
try { child.kill('SIGTERM'); } catch { /* 已退 */ }
fs.writeFileSync(path.join(scratch, 'host-out.log'), hostOut);

const driver = fs.existsSync(resultsPath) ? JSON.parse(fs.readFileSync(resultsPath, 'utf8')) : null;
const reds = (driver?.steps ?? []).filter((s) => !s.ok);
const md = [
  `# 用户旅程走查（${new Date().toISOString().slice(0, 16).replace('T', ' ')}，真宿主＋真工程）`,
  ``,
  `工程：\`${ws}\``,
  ``,
  `## 腿一：渲染面（workbench 起不起得来）`,
  ``,
  `- CDP 挂上：${probe.attached ? '✅' : '❌'}；.monaco-workbench 挂载：${probe.mounted ? '✅' : '❌（60s 未挂载——空窗）'}`,
  ...(probe.errs.length ? probe.errs.slice(0, 5).map((e) => `- 渲染错误：${e}`) : []),
  `- 宿主日志关键行：`,
  ...hostOut.split('\n').filter((l) => /ERR_FILE_NOT_FOUND|NLS|Failed to load resource/.test(l)).slice(0, 6).map((l) => `  - ${l.trim().slice(0, 180)}`),
  ``,
  `## 腿二：命令层（${(driver?.steps ?? []).length} 颗真执行，${reds.length} 红）`,
  ``,
  ...(driver?.steps ?? []).map((s) => `- ${s.ok ? '✅' : '❌'} \`${s.cmd}\`（${s.ms}ms）${s.error ? ` — ${s.error}` : ''}${s.evidence ? `〔${s.evidence}〕` : ''}`),
  ...(driver ? [] : ['- ⛔ 车内驱动没跑到（宿主日志见 host-out.log）']),
  ``,
  `## 用户位跳过（交互枪，⛔ 硬等）`,
  ...(driver?.skipped ?? []).map((s) => `- ${s}`),
  ``,
  `## 判定`,
  `- 渲染面：${probe.mounted ? '起得来' : '**起不来（台账 §十七——out/ 半编译＋gulp 全量 OOM，本机头条发现）**'}`,
  `- 命令层：${doneOk ? (reds.length ? `${reds.length} 颗红` : '全绿') : '驱动超时'}`,
].join('\n');
fs.writeFileSync(path.join(scratch, 'report.md'), md);
console.log(md);
process.exit(0);   // 走查＝报告制（红不红读报告，⛔ 拿退出码当闸门——它不是测试）
