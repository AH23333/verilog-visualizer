import fs from 'fs';
import { execSync } from 'child_process';
const root = 'D:/Visual Studio Code/Something/verilog-visualizer';
const o = { cwd: root, encoding: 'utf8', maxBuffer: 3e8 };

console.log('== 钉/台架对 main.rs 的取证消费 ==');
try { console.log(execSync('git grep -n -e "main.rs" -e main_rs -e mainSrc -- tests tools bin', o).replace(/\r/g, '').split(/\r?\n/).slice(0, 14).join('\n') || '(零)'); } catch (e) { console.log(String(e.stdout || '(零)').slice(0, 400)); }

const t = fs.readFileSync(root + '/src-tauri/src/main.rs', 'utf8');
const L = t.split(/\r?\n/);
console.log('\n== main.rs 体量:', L.length, '行 ==');
console.log('函数数:', (t.match(/^\s*(pub )?fn /gm) || []).length, '| static:', (t.match(/^\s*(?:pub )?(?:static|lazy_static|OnceLock|Once)/gm) || []).length, '| struct:', (t.match(/^\s*(?:pub )?struct /gm) || []).length);
// fn 名册带行号
const fns = L.map((l, n) => [n + 1, l]).filter(x => /^\s*(pub )?fn /.test(x[1]));
console.log('== fn 名册（前 34）==');
fns.slice(0, 34).forEach(x => console.log(' ', x[0] + ': ' + x[1].trim().slice(0, 108)));
console.log('...共', fns.length, '个 fn');
// use 模块边
const uses = [...new Set((t.match(/^use [^;]+;/gm) || []).map((u) => u.slice(0, 64)))];
console.log('\nuse 面（前 16）:\n ' + uses.slice(0, 16).join('\n '));
// generate_handler 名册行
const gh = L.findIndex((l) => l.includes('generate_handler'));
if (gh >= 0) console.log('\ngenerate_handler @' + (gh + 1) + ' 前后:\n' + L.slice(gh - 6, gh + 30).join('\n').slice(0, 1400));
