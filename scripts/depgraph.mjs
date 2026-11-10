import fs from 'fs';
import { execSync } from 'child_process';
const root = 'D:/Visual Studio Code/Something/verilog-visualizer';
const o = { cwd: root, encoding: 'utf8', maxBuffer: 3e8 };

// ── TS 依赖图（src/+shared/ 内 import 边）：找环 ──
const tracked = execSync('git ls-files', o).trim().split(/\r?\n/);
const ts = tracked.filter((f) => /^src[\\/]|^shared[\\/]/.test(f) && /\.(ts|tsx)$/.test(f) && !/\.test\.|\.d\.ts$/.test(f));
const norm = (p) => p.replace(/\\/g, '/');
const resolve = (from, spec) => {
  if (!spec.startsWith('.')) return null;
  const base = norm(from).replace(/[^/]+$/, '');
  let t = (base + spec).replace(/\/+/g, '/').replace(/\/\.\//g, '/').replace(/^\.\//, '');
  const cands = [t, t + '.ts', t + '.tsx', t.replace(/\.ts$/, '/index.ts')];
  for (const c of cands) { const cc = norm(c); for (const f of ts) if (norm(f) === cc) return cc; }
  return null;
};
const graph = new Map();
for (const f of ts) {
  let src; try { src = fs.readFileSync(root + '/' + f, 'utf8'); } catch { continue; }
  const edges = new Set();
  for (const m of src.matchAll(/(?:from|import)\s*['"](\.[^'"]+)['"]/g)) { const r = resolve(f, m[1]); if (r && r !== norm(f)) edges.add(r); }
  graph.set(norm(f), [...edges]);
}
const state = new Map(); const cycles = [];
const dfs = (n, path) => {
  state.set(n, 1);
  for (const m of (graph.get(n) || [])) {
    if (state.get(m) === 1) cycles.push(path.slice(path.indexOf(m)).concat(m));
    else if (!state.get(m)) dfs(m, path.concat(m));
  }
  state.set(n, 2);
};
for (const n of graph.keys()) if (!state.get(n)) dfs(n, [n]);
console.log('== TS 循环依赖:', cycles.length, '处 ==');
cycles.slice(0, 8).forEach(c => console.log('  ', c.join(' -> ')));

// ── Rust 跨模块可见性（pub(crate) 滥出口 + 反向依赖：protocol→main?）──
const rs = tracked.filter((f) => /^src-tauri[\\/]src[\\/].*\.rs$/.test(f));
const rgraph = new Map();
for (const f of rs) {
  const src = fs.readFileSync(root + '/' + f, 'utf8');
  const uses = new Set();
  for (const m of src.matchAll(/use\s+crate::(\w+)/g)) uses.add(m[1]);
  rgraph.set(f.replace(/^src-tauri\/src\//, '').replace(/\\/g, '/'), [...uses]);
}
let rcy = [];
const rstate = new Map();
const rdfs = (n, path) => { rstate.set(n, 1); for (const m of (rgraph.get(n) || [])) { const target = [...rgraph.keys()].find(k => k.startsWith(m + '.') || k === m || k.startsWith(m + '/')); if (!target) continue; if (rstate.get(target) === 1) rcy.push(path.slice(path.indexOf(target)).concat(target)); else if (!rstate.get(target)) rdfs(target, path.concat(target)); } rstate.set(n, 2); };
for (const n of rgraph.keys()) if (!rstate.get(n)) rdfs(n, [n]);
console.log('\n== Rust crate 内模块循环:', rcy.length, '处 ==');
rcy.slice(0, 6).forEach(c => console.log('  ', c.join(' -> ')));
// main.rs 行数分布：命令面 vs 装配（vvh_* 在 main 定义的颗数——命令应集中的一个域）
const main = fs.readFileSync(root + '/src-tauri/src/main.rs', 'utf8');
const cmds = [...main.matchAll(/fn (vvh_\w+)/g)].map(m => m[1]);
console.log('\nmain.rs 顶定义 vvh_* 命令:', cmds.length, '->', cmds.join(','));
console.log('generate_handler 名册颗数:', (main.match(/generate_handler!\[([\s\S]*?)\]/) || [])[1]?.split(',').filter(s => s.trim()).length);
// 域规模粗测（按行段）
const swapLen = (() => { const a = main.indexOf('fn validate_new_root'); const b = main.indexOf('fn main()'); return a >= 0 && b > a ? b - a : -1; })();
const watchLen = (() => { const a = main.indexOf('fn watched_path_is_noise'); const b = main.indexOf('fn validate_new_root'); return a >= 0 && b > a ? b - a : -1; })();
const recLen = (() => { const a = main.indexOf('fn last_project_file'); const b = main.indexOf('fn resolve_startup_root'); return a >= 0 && b > a ? b - a : -1; })();
console.log('main.rs 各域字节规模: watch=', watchLen, 'swapRoot=', swapLen, 'recent/last=', recLen, '启动解析=', (() => { const a = main.indexOf('fn resolve_startup_root'); const b = main.indexOf('fn watched_path_is_noise'); return a >= 0 && b > a ? b - a : -1; })());
