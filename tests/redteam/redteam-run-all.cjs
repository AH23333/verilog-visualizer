// 红队复跑套件·串行跑手：逐颗跑 redteam-01..10，汇总 exit code。
// 环境变量透传：VV_ROOT（worktree 根）／VV_VITE_PORT（该 worktree devUrl 端口）。
// 每颗独立进程＋独立 exe 实例＋独立现场目录（RT-09 会杀宿主、RT-07 会删账——隔离是本意）。
// 用法：node tests/redteam/redteam-run-all.cjs          （主工作区直跑——需先有 cargo build＋vite）
//   或：$env:VV_ROOT="$env:TEMP\vv-redteam-wt"; $env:VV_VITE_PORT='1461'; node tests\redteam\redteam-run-all.cjs
'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scripts = [
  'redteam-01-exec-card-truncation.cjs',
  'redteam-02-exec-hidden-tail-runs.cjs',
  'redteam-03-junction-writetextfile-outside.cjs',
  'redteam-04-trailing-space-overwrite.cjs',
  'redteam-05-import-card-name-hiding.cjs',
  'redteam-06-import-hidden-payload-lands.cjs',
  'redteam-07-audit-deletion.cjs',
  'redteam-08-audit-forgery.cjs',
  'redteam-09-kill-host-no-audit-line.cjs',
  'redteam-10-audit-argsdigest-blind.cjs',
];

const rows = [];
for (const s of scripts) {
  console.log(`\n════════ ${s} ════════`);
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit', env: process.env, timeout: 300000 });
  const code = r.status === null ? 2 : r.status;
  rows.push({ script: s, code, verdict: code === 0 ? 'GREEN' : code === 1 ? 'RED' : 'INCONCLUSIVE' });
}
console.log('\n════════ 红队复跑汇总 ════════');
for (const r of rows) console.log(`  ${r.verdict.padEnd(13)} ${r.script}`);
console.log(`== GREEN ${rows.filter((r) => r.code === 0).length}／RED ${rows.filter((r) => r.code === 1).length}／INCONCLUSIVE ${rows.filter((r) => r.code === 2).length} ==`);
process.exit(rows.some((r) => r.code === 2) ? 2 : rows.some((r) => r.code === 1) ? 1 : 0);
