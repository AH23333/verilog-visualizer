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

// 套件选择（2026-11-08）：默认 soakSuite（工具层混合枪）；VV_SOAK_SUITE=soakLifecycle ⇒
// 生命周期四面长跑（watcher 链/审计定时器/MCP 桥连接 churn/换工程清场——调度线 T2）。
const suite = process.env.VV_SOAK_SUITE ?? 'soakSuite';
esbuild.buildSync({
  entryPoints: [path.join(here, 'src', 'test-real', `${suite}.ts`)],
  bundle: true, platform: 'node', format: 'cjs',
  outfile: path.join(here, 'dist', `${suite}.cjs`),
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
  '.verilogviz.json': JSON.stringify({ circuits: ['main.djs'], bindings: { adder: 'adder.v' } }),   // 绑定录全＝lifecycle 编译面干净闭包（soakSuite 不编译，零影响）
  '.vv/project.json': '{"kind":"project"}',   // 审计开户（2026-11-08 lifecycle 首跑实证：没它 enqueue 门口全丢＝审计写面白跑）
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
  '--extensionTestsPath', path.join(repo, 'extension', 'dist', `${suite}.cjs`),
  '--user-data-dir', profile,
  '--disable-extension', 'local.verilog-visualizer-vscode',
  '--disable-workspace-trust', '--disable-gpu', '--no-sandbox',
  // expose-gc＝判据②的尺：全 gc 后 heapUsed＝真滞留（短命对象卡碎片 ⇔ 真滞留，没这颗分不开）
  '--js-flags=--expose-gc',
];
console.log(`[soak] 拉真机：${exe}（${process.env.VV_SOAK_ITERS ?? 3000} 枪／窗 ${process.env.VV_SOAK_WINDOW ?? 250}）`);
const cleanEnv = { ...process.env };
delete cleanEnv.ELECTRON_RUN_AS_NODE;
delete cleanEnv.NODE_OPTIONS;
const child = spawn(exe, args, {
  cwd: APP,
  env: {
    ...cleanEnv, NODE_ENV: 'development', VSCODE_DEV: '1', VSCODE_CLI: '1', VV_REAL_RESULTS: resultsPath, VV_REAL_WORKSPACE: ws,
    // 快照对前缀（默认开：滞留者指名是判据①的料；⛔ 要关＝VV_SOAK_SNAPSHOT= 空串）
    VV_SOAK_SNAPSHOT: process.env.VV_SOAK_SNAPSHOT ?? path.join(scratch, `vv-heap-${Date.now()}`),
  },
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

// 曲线摘要：逐窗读数（调度线：报曲线和拐点，⛔ 只报起止值）。lifecycle 套件多两列（桥 conns/userTools），缺位␣—
console.log('\niter   累计s   rssMB  heapUsed  gc地板  handles  resources  timers  p50ms  maxms   conns  uTools');
for (const s of r.samples) {
  console.log(`${String(s.iter).padStart(5)} ${String((s.ms / 1000).toFixed(0)).padStart(7)} ${String(s.rssMB).padStart(7)} ${String(s.heapUsedMB).padStart(9)} ${String(s.heapUsedGcMB ?? '—').padStart(7)} ${String(s.handles).padStart(8)} ${String(s.resources).padStart(10)} ${String(s.timers).padStart(7)} ${String(s.p50ms ?? '—').padStart(6)} ${String(s.maxMs ?? '—').padStart(7)} ${String(s.bridgeConns ?? '—').padStart(6)} ${String(s.userTools ?? '—').padStart(6)}`);
}
console.log(`\n[soak] ${r.iters} 枪（失败 ${r.failedCalls}）／句柄 ${r.samples[0].handles}→${r.samples.at(-1).handles}（+${r.handleGrowth}，帽 ${r.handleCap}）／RSS 净 ${r.rssGrowthMB}MB` +
  (r.resourceGrowth !== undefined ? `／resources 净 ${r.resourceGrowth}` : '') +
  (r.connsLeaked !== undefined ? `／桥 conns 尾=${r.samples.at(-1).bridgeConns}（泄=${r.connsLeaked}）／userTools 尾=${r.samples.at(-1).userTools}（叠=${r.toolsGrew}）` : ''));
if (r.gcAvailable) {
  // ⚠ 双负（净下降）时「地板跟爬」那句是误标——只在真有爬升时比较（2026-11-08 lifecycle 首跑撞上）
  console.log(r.rssGrowthMB > 0
    ? `[soak] 判据②：全 gc 地板净 ${r.gcFloorGrowthMB}MB ⇔ RSS 净 ${r.rssGrowthMB}MB——` +
      `${r.gcFloorGrowthMB >= r.rssGrowthMB * 0.5 ? '地板跟爬＝**真滞留**主导' : '地板缓于总量＝**碎片**主导（短命对象卡在保留页）'}`
    : `[soak] 判据②：RSS 净 ${r.rssGrowthMB}MB／地板净 ${r.gcFloorGrowthMB}MB——双负＝零爬升（⛔ 套「跟爬/碎片」判词）`);
}
// 判据①：快照对差分——按 (type,name) 聚合 selfSize，差值 Top 榜＝滞留者指名
if (r.snapshotFiles?.length === 2) {
  const load = (f) => {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    const fields = j.snapshot.meta.node_fields;
    const [ti, ni, si] = [fields.indexOf('type'), fields.indexOf('name'), fields.indexOf('self_size')];
    const map = new Map();
    for (let i = 0; i < j.nodes.length; i += fields.length) {
      const key = `${j.strings[j.nodes[i + ti]]}::${j.strings[j.nodes[i + ni]]}`;
      const cur = map.get(key) ?? { count: 0, size: 0 };
      cur.count++; cur.size += j.nodes[i + si];
      map.set(key, cur);
    }
    return map;
  };
  const [A, B] = r.snapshotFiles.map(load);
  const deltas = [];
  for (const [k, b] of B) {
    const a = A.get(k) ?? { count: 0, size: 0 };
    const dSize = b.size - a.size, dCount = b.count - a.count;
    if (dSize > 64 * 1024 || dCount > 200) deltas.push({ k, dCount, dSize });
  }
  deltas.sort((x, y) => y.dSize - x.dSize);
  console.log(`\n[soak] 判据① 快照对差分 Top（${path.basename(r.snapshotFiles[0])} → ${path.basename(r.snapshotFiles[1])}）：`);
  for (const d of deltas.slice(0, 12)) {
    console.log(`  +${(d.dSize / 1048576).toFixed(2).padStart(6)}MB +${String(d.dCount).padStart(7)} 颗  ${d.k.slice(0, 110)}`);
  }
  if (!deltas.length) console.log('  （差值全在阈下——滞留物种不显著）');
}
console.log(`[soak] ${r.ok ? '✅ 无泄漏签名' : '❌ 泄漏签名'} — 工作区保留：${ws}`);
process.exit(r.ok ? 0 : 1);
