import fs from 'fs';
import { execSync } from 'child_process';
const root = 'D:/Visual Studio Code/Something/verilog-visualizer';
const o = { cwd: root, encoding: 'utf8', maxBuffer: 2e8 };
const g = (p) => {
  try { return execSync('git grep -l --fixed-strings ' + JSON.stringify(p) + ' -- src', o).trim().replace(/\r/g, ''); } catch { return '(零)'; }
};
for (const p of ["from '../lib/host/desktop'", "from './desktop'", "installApprovalDock", "installNoticeIngress", "installIdeOpenIngress", "installStatusDock"]) {
  console.log(p, ' ⇒ ', g(p).split(/\r?\n/).join(' , '));
}
console.log('\n== 各 main.tsx ==');
for (const m of ['src/app/main.tsx', 'src/canvas/main.tsx', 'src/doc/main.tsx']) {
  try {
    const L = fs.readFileSync(root + '/' + m, 'utf8').split(/\r?\n/);
    const hits = L.map((l, n) => (l.includes('desktop') || l.includes('install') || l.includes('Ingress') ? (n + 1) + ': ' + l.trim().slice(0, 122) : null)).filter(Boolean);
    console.log('--', m, '总行', L.length);
    hits.slice(0, 8).forEach(h => console.log('   ', h));
  } catch (e) { console.log('--', m, '不存在'); }
}
