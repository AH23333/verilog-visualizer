#!/usr/bin/env node
/* R352：cargo build 警告数棘轮——R336 起 7 颗 dead_code/unused 走到 R351 清零（Manager R348 摘、
 * 六颗 R351 定性收口：五颗测试专用码挂 #[cfg(test)]、一颗真死码 Version.rel 摘除），这颗数从此**有闸**：
 * cargo build 输出里 `warning:` 行数 ≠ 0 就红。
 * 为什么现在：R171 tauriMirror 重写把早先摘掉的 Manager 带了回来（R346 第 7 轮对出、R348 收）——
 * 警告数没人盯＝会回流；这颗闸把「零警告」从一次性读数变成倒退即红的棘轮。
 * 跑法：node tests/r352-cargo-warnings-gate.cjs（进 run-all GATES——增量热构建几秒；cargo 是本项目
 * 硬依赖（src-tauri），跑批的人必有）。
 * 三格：
 * [1] 真跑 `cargo build`（cwd=src-tauri）：退码必须 0——构建失败＝红，不谈警告数。
 * [2] 主证：逐行数 `warning:`（排除 summary 行）＝0 且 summary（`generated N warnings`）也说 0
 *     （summary 缺席＝干净构建，只按行数判）。
 * [3] 两份读数对账：逐行数 ↔ summary 数一致才认；打架＝闸自己的判定口径漂了，先修闸。
 */
'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const r = spawnSync('cargo', ['build'], {
  cwd: path.join(ROOT, 'src-tauri'), encoding: 'utf8', timeout: 600000,
  maxBuffer: 16 * 1024 * 1024, windowsHide: true,
});
const out = (r.stdout || '') + '\n' + (r.stderr || '');
const lines = out.split('\n');
// cargo 的警告顶行＝`warning: xxx`；summary 行＝`warning: `pkg` (bin ...) generated N warnings`
// （带反引号开头）——summary ⛔ 计入逐行警告数，单走一份读数。
const warnLines = lines.filter((l) => /^warning:/.test(l) && !/^warning: `/.test(l));
const m = /generated (\d+) warnings?/.exec(out);
const summaryN = m ? Number(m[1]) : null;

let pass = 0, fail = 0;
// [1] 构建本身必须成
if (r.status === 0) { console.log('PASS [1] cargo build 退码 0'); pass++; }
else {
  console.log(`FAIL [1] cargo build 退码 ${r.status}——构建失败先修构建，别谈警告数`);
  for (const l of lines.filter((x) => /error/.test(x)).slice(0, 6)) console.log('    ' + l.trim().slice(0, 200));
  fail++;
}
if (r.status === 0) {
  // [2] 主证：零警告
  if (warnLines.length === 0 && (summaryN === null || summaryN === 0)) {
    console.log('PASS [2] 警告数 0（逐行 0・' + (summaryN === 0 ? 'summary 0' : 'summary 缺席按行判') + '）——R351 零警告棘轮咬住');
    pass++;
  } else {
    for (const l of warnLines.slice(0, 10)) console.log('    ' + l.trim().slice(0, 200));
    console.log(`FAIL [2] cargo build 警告数 ${warnLines.length}（summary=${summaryN}）≠ 0——R351 清零后回流：逐颗看上面（测试专用码挂 #[cfg(test)]・真死码摘）`);
    fail++;
  }
  // [3] 两份读数对账（summary 在场才对——缺席＝[2] 已按行判过）
  if (summaryN !== null) {
    if (summaryN === warnLines.length) { console.log(`PASS [3] 逐行数与 summary 一致（${warnLines.length}）`); pass++; }
    else { console.log(`FAIL [3] 两份读数打架：逐行 ${warnLines.length} ↔ summary ${summaryN}——判定口径漂了，先修闸再谈警告`); fail++; }
  } else if (warnLines.length === 0) {
    console.log('PASS [3] summary 缺席且行数 0——干净构建，无从对账也算过'); pass++;
  }
}
if (fail > 0) process.exit(1);
console.log(`r352-cargo-warnings-gate: ${pass} pass / ${fail} fail`);
