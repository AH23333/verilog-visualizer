// 红队复跑套件·串行跑手：逐颗跑 redteam-01..NN，一键出常驻闸总表。
// 常驻闸口径：每颗「绿＝什么读数」唯一正本＝redteam-gate-spec.json——产品线修完一颗，对应脚本必须转绿，否则不算修完。
// 环境变量透传：VV_ROOT（worktree 根）／VV_VITE_PORT（该 worktree devUrl 端口）。
// 每颗独立进程＋独立 exe 实例＋独立现场目录（RT-09 会杀宿主、RT-07 会删账——隔离是本意）。
// 用法：node tests/redteam/redteam-run-all.cjs          （主工作区直跑——需先有 cargo build＋vite）
//   或：$env:VV_ROOT="$env:TEMP\vv-redteam-wt"; $env:VV_VITE_PORT='1461'; node tests\redteam\redteam-run-all.cjs
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'redteam-gate-spec.json'), 'utf8'));
const scripts = fs.readdirSync(__dirname).filter((f) => /^redteam-\d+-.*\.cjs$/.test(f)).sort();

const rows = [];
for (const s of scripts) {
  console.log(`\n════════ ${s} ════════`);
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit', env: process.env, timeout: 300000 });
  const code = r.status === null ? 2 : r.status;
  const id = (s.match(/^redteam-(\d+)-/) || [])[1];
  rows.push({ id: id ? `RT-${id}` : s, script: s, code, verdict: code === 0 ? 'GREEN' : code === 1 ? 'RED' : 'INCONCLUSIVE' });
}
const icon = (v) => v === 'GREEN' ? '🔒 GREEN（拦住）' : v === 'RED' ? '🔓 RED（穿透）' : '⚠ 判定不了';
console.log('\n════════ 红队复跑·常驻闸总表 ════════\n');
console.log('| # | 攻击面 | 绿＝读数 | 本次 |');
console.log('|---|---|---|---|');
for (const r of rows) {
  const s = spec[r.id] || {};
  console.log(`| ${r.id} | ${s.name || r.script} | ${s.green || '（未登记）'} | ${icon(r.verdict)} |`);
}
console.log(`\n== GREEN ${rows.filter((r) => r.code === 0).length}／RED ${rows.filter((r) => r.code === 1).length}／INCONCLUSIVE ${rows.filter((r) => r.code === 2).length} ==`);
process.exit(rows.some((r) => r.code === 2) ? 2 : rows.some((r) => r.code === 1) ? 1 : 0);
