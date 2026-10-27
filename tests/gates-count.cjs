// R287：`pnpm gates:count`——GATES 名册现读计数（writeRoster⑤/R251 盘点销账）。
// ⚠ R288 修正：第一版把名册拆去 gates-roster.cjs，被 gateAnchors＋selfClaims gatesRoster 两颗针
//   （都钉 run-all 源里那颗 GATES 行）当场咬红——名册的家在 run-all，本脚本⛔ 搬家、只读它。
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'run-all.cjs'), 'utf8');
const m = src.match(/const GATES = \[([\s\S]*?)\]/);
if (!m) { console.error('⛔ run-all.cjs 的 GATES 行形状变了——本脚本与 gateAnchors 一起改'); process.exit(1); }
const gates = m[1].match(/'[^']+'/g) || [];
const byStage = new Map();
for (const g of gates) { const t = g.slice(1, -1).match(/^r(\d+)-/); const s = t ? 'R' + +t[1] : '(无前缀)'; byStage.set(s, (byStage.get(s) || 0) + 1); }
let total = 0;
for (const [s, n] of byStage) { console.log(s + ': ' + n + ' 格'); total += n; }
console.log('合计: ' + total + ' 格（现读 ⇔ run-all GATES 同一颗主人）');
