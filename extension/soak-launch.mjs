// ============================================================================
// 真宿主长跑稳定性启动器（test-real-launch.mjs 同族，2026-11-07 调度线）：
// esbuild 打 soakSuite.cjs（external:vscode）→ 临时工作区真盘播种 → 拉真机 →
// 读采样 JSON → 曲线摘要（逐窗读数，⛔ 只报起止）→ 句柄帽判定。
// 环境旋钮：VV_SOAK_ITERS（默认 3000）/ VV_SOAK_WINDOW（默认 250）/ VV_SOAK_HANDLE_CAP（默认 50）。
// ============================================================================
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));      // extension/
const repo = path.resolve(here, '..');
const APP = 'D:/vv-studio/vscode';
const exe = path.join(APP, '.build', 'electron', 'Verilog Visualizer.exe');
const TIMEOUT_MS = 600_000;

const sh = (cmd, opts = {}) => require('node:child_process').execSync(cmd, { stdio: 'inherit', ...opts });

esbuild.buildSync({
  entryPoints: [path.join(here, 'src', 'test-real', 'soakSuite.ts')],
  bundle: true, platform: 'node', format: 'cjs',
  outfile: path.join(here, 'dist', 'soakSuite.cjs'),
  external: ['vscode'],
  logLevel: 'silent',
});

// 仪器现场留仓内 .tmpbuild/（⛔ %TEMP%——红一次要能翻出来看）
const scratch = path.join(here, '..', '.tmpbuild', 'soak');
fs.mkdirSync(scratch, { recursive: true });
const ws = fs.mkdtempSync(path.join(scratch, 'ws-'));
for (const [rel, text] of Object.entries({
  'top.v': 'module top; adder a1(); endmodule\n',
  'adder.v': 'module adder; endmodule\n',
  'main.djs': '{"cells":[]}',
  '.verilogviz.json': JSON.stringify({ circuits: ['main.djs'], bindings: {} }),
})) {
  const p = path.join(ws, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
const resultsPath = path.join(scratch, `vv-soak-results-${Date.now()}.json`);
const profile = path.join(scratch, `vv-soak-profile-${Date.now()}`);

const args = [
  '.', ws,
  '--extensionDevelopmentPath', path.join(repo, 'extension'),
  '--extensionTestsPath', path.join(repo, 'extension', 'dist', 'soakSuite.cjs'),
  '--user-data-dir', profile,
  '--disable-extension', 'local.verilog-visualizer-vscode',
  '--disable-workspace-trust', '--disable-gpu', '--no-sandbox',
];
console.log(`[soak] 拉真机：${exe}（${process.env.VV_SOAK_ITERS ?? 3000} 枪／窗 ${process.env.VV_SOAK_WINDOW ?? 250}）`);
const cleanEnv = { ...process.env };
delete cleanEnv.ELECTRON_RUN_AS_NODE;
delete cleanEnv.NODE_OPTIONS;
const child = spawn(exe, args, {
  cwd: APP,
  env: { ...cleanEnv, NODE_ENV: 'development', VSCODE_DEV: '1', VSCODE_CLI: '1', VV_REAL_RESULTS: resultsPath, VV_REAL_WORKSPACE: ws },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
child.stdout.on('data', (d) => { out += String(d); });
child.stderr.on('data', (d) => { out += String(d); });

const done = new Promise((resolve) => {
  const killer = setTimeout(() => {
    console.error(`[soak] 超时 ${TIMEOUT_MS}ms——taskkill 进程树`);
    try { sh(`taskkill /pid ${child.pid} /T /F`); } catch { /* 已退 */ }
    resolve(-1);
  }, TIMEOUT_MS);
  const poll = setInterval(() => {
    if (fs.existsSync(resultsPath + '.done')) {
      clearInterval(poll); clearTimeout(killer);
      setTimeout(() => { try { sh(`taskkill /pid ${child.pid} /T /F`); } catch { /* 已退 */ } resolve(0); }, 500);
    }
  }, 1000);
  child.on('exit', (code) => { clearTimeout(killer); clearInterval(poll); resolve(code ?? -1); });
});
const code = await done;
fs.writeFileSync(path.join(scratch, 'vv-soak-host-out.log'), out);
console.log(`[soak] 宿主退出码：${code}`);

if (!fs.existsSync(resultsPath)) {
  console.error('[soak] ⛔ 结果文件不存在——测试模块没跑到（见 host out 日志）');
  console.error(out.slice(-3000));
  process.exit(2);
}
const r = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));

// 曲线摘要：逐窗读数（调度线：报曲线和拐点，⛔ 只报起止值）
console.log('\niter   累计s   rssMB  heapUsed  handles  resources  timers  p50ms  maxms');
for (const s of r.samples) {
  console.log(`${String(s.iter).padStart(5)} ${String((s.ms / 1000).toFixed(0)).padStart(7)} ${String(s.rssMB).padStart(7)} ${String(s.heapUsedMB).padStart(9)} ${String(s.handles).padStart(8)} ${String(s.resources).padStart(10)} ${String(s.timers).padStart(7)} ${String(s.p50ms).padStart(6)} ${String(s.maxMs).padStart(7)}`);
}
console.log(`\n[soak] ${r.iters} 枪（失败 ${r.failedCalls}）／句柄 ${r.samples[0].handles}→${r.samples.at(-1).handles}（+${r.handleGrowth}，帽 ${r.handleCap}）／RSS 净 ${r.rssGrowthMB}MB`);
console.log(`[soak] ${r.ok ? '✅ 无泄漏签名' : '❌ 泄漏签名'} — 工作区保留：${ws}`);
process.exit(r.ok ? 0 : 1);
