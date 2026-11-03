// R87 反向探针（静态形状闸门，**不带重编**——不起 vite、不碰 dist）。
// 四颗变异各钉一臂，"专钉某条臂的那格要让别的臂保持绿"：
//   MA 把依赖表退回父组件现建的回调      → [1] 红（这一族的真缺陷）＋[4] 红（那处从"已收口"变成"违规"，
//      点名表对不上是**设计如此**，不是串味）；[2]/[3] 必须绿
//      （批次B：靶从 ConfirmDialog〔已退役，颗并入 QuickInput 服务层〕搬到 QuickInputLayer——
//       它的 onKeyDown 形没有依赖表可退，变异＝把一颗 onKeyDown Esc 换成病态 useEffect：
//       该颗掉出 onKeyDown 计数〔3→2 ⇒ [4] 红〕＋主扫描抓到一颗违规〔[1] 红〕，双臂同咬）
//   MB 直接删掉一颗 Esc 监听             → 只有 [4] 必须红：总数下界抓不到删一颗，这一格就是为此加的
//      （批次B 收尾 2026-11-03：原靶 SearchDialog.tsx 随 R150 退役——搜索对话框能力的现存承载
//       ＝PartSearchDialog（部件搜索弹窗；全局搜索 SearchView 还是未跟踪在途档⛔ 钉）。颗在点名表
//       ROSTER 里、形状同款（addEventListener keydown＋Escape＋[]），臂义原样。）
//   MC 改掉一层遮罩的 DOM 锚点           → [2] 红（反向臂不许靠拆弹窗变绿）；其余必须绿
//      （批次B 收尾：位宽遮罩随 PhaseC 从 SandboxCanvas 搬进 BusWidthDialog.tsx——原靶是搬家没改
//       脚本的预存烂靶，现指真实落点。顺带⛔ 再碰 SandboxCanvas＝并发会话热档。）
//   MD 把"从自己写的文案里认事"加回来    → [3] 红；其余必须绿
//      （批次B 收尾：原靶 App.tsx 的 simBlocked 机制随 R362 壳重写整体退役（全 src 零命中）——但
//       [3] 臂的禁令仍管全 src，变异改钉 ContextMenu.tsx 头部（顶层 const，语法合法；机理等价：
//       证明 [3] 会咬。退役这颗＝[3] 臂永远没人验过＝骗绿，比空跑更没底线。）
// ⚠ 仓库是 CRLF：锚点一律**按整行**比对、按文件自己的 EOL 写回，别拿多行字符串去 match。
// ⚠ 汇总段自报「实跑几颗／跳过几颗及原因」——空跑⛔ 藏在绿里（跳过≠通过，verdict 置红）。
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
// 批次B：MA 的改写靶从 ConfirmDialog（已退役）搬到 QuickInput 服务层渲染面。
const F_QI = path.join(ROOT, 'src', 'app', 'quickInput', 'QuickInputLayer.tsx');
// 批次B 收尾（2026-11-03）：MB/MC/MD 三颗预存烂靶全部重指真实落点（why 见头注）——
// 靶都在场时 need() 永不触发；它只剩防漂移职责（谁再搬档案＝自报不作数，⛔ 骗绿）。
const F_PS = path.join(ROOT, 'src', 'components', 'PartSearchDialog.tsx');   // MB：搜索弹窗能力现承载
const F_BW = path.join(ROOT, 'src', 'components', 'BusWidthDialog.tsx');      // MC：位宽遮罩真实落点
const F_CM = path.join(ROOT, 'src', 'components', 'ContextMenu.tsx');         // MD：[3] 臂机理等价注入点
const SNAP = new Map([F_QI, F_PS, F_BW, F_CM].filter((f) => fs.existsSync(f)).map((f) => [f, fs.readFileSync(f, 'utf8')]));
const J = (o) => JSON.stringify(o);
const eolOf = (s) => (s.includes('\r\n') ? '\r\n' : '\n');

/** 找到"整行等于 anchor"的那一行（必须全文件唯一），把它**下一行**换成 newLine */
function replaceNextLine(file, anchor, newLine) {
  const src = fs.readFileSync(file, 'utf8');
  const L = src.split(/\r\n|\n/);
  const hits = L.map((l, i) => (l === anchor ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) return `锚点行在 ${path.basename(file)} 命中 ${hits.length} 次（要恰好 1）⇒ 不动文件`;
  L[hits[0] + 1] = newLine;
  fs.writeFileSync(file, L.join(eolOf(src)));
  return null;
}
/** 在唯一锚点行**之后插一行**（原有的下一行原样保留） */
function insertAfterLine(file, anchor, addLine) {
  const src = fs.readFileSync(file, 'utf8');
  const L = src.split(/\r\n|\n/);
  const hits = L.map((l, i) => (l === anchor ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) return `锚点行在 ${path.basename(file)} 命中 ${hits.length} 次（要恰好 1）⇒ 不动文件`;
  L.splice(hits[0] + 1, 0, addLine);
  fs.writeFileSync(file, L.join(eolOf(src)));
  return null;
}
/** 单行内的唯一子串替换（跨行不碰） */
function replaceOnce(file, from, to) {
  const src = fs.readFileSync(file, 'utf8');
  const n = src.split(from).length - 1;
  if (n !== 1) return `锚点 ${path.basename(file)} 命中 ${n} 次（要恰好 1）⇒ 不动文件`;
  fs.writeFileSync(file, src.split(from).join(to));
  return null;
}

// 批次B：MA 病态形——把 ConfirmView 那颗 onKeyDown Esc 整段换成"window 监听＋依赖表吃父现成
// 回调"（＝原始 ConfirmDialog 缺陷形状）。⚠ 替换文本落进 JSX 属性区，文件临时不可编译——
// 本闸是纯文本扫描（不编译），finally 逐字节还原，与旧 MA 同性质。
// 计数不双计：病态形用 `ev.key` 写比较（主扫描认它），闸的 onKeyDown 计数只认 `e.key === 'Escape'`。
const MA_FROM = 'if (e.key === \'Escape\') { e.preventDefault(); onDone(false); }';
const MA_TO = 'useEffect(() => { const k = (ev: KeyboardEvent) => { if (ev.key === \'Escape\') onDone(false); }; window.addEventListener(\'keydown\', k); return () => window.removeEventListener(\'keydown\', k);\n    }, [onCancel]);';
const ANCHOR_PS = '    document.addEventListener(\'keydown\', k);';   // MB：PartSearchDialog 的 Esc 监听（闸的判据 document/window 通吃）
const ANCHOR_CM = 'import { useEffect, useRef, useState } from \'react\';';   // MD：ContextMenu 头一行（顶层注入点）
/** 靶档缺席＝这颗变异不作数（跳过≠通过，verdict 置红——与"锚点命中数不对⇒不动文件"同族纪律）。
 *  批次B 收尾后四颗靶都在场，本守卫＝纯防漂移。 */
const need = (f) => fs.existsSync(f) ? null : `靶文件缺席：${path.basename(f)}（这颗变异不作数）`;

const MUTS = [
  { id: 'MA-依赖表退回父组件现建的 onCancel', apply: () => need(F_QI) || replaceOnce(F_QI, MA_FROM, MA_TO),
    why: '这一族的原始缺陷：依赖表里放父组件每渲染都新建的回调 ⇒ 挂没挂上是运气 ⇒ [1] 必须红（[4] 同红＝点名表发现 onKeyDown 颗从 3 掉到 2，批次B 改钉 QuickInputLayer）',
    red: ['1', '4'], green: ['2', '3'] },
  { id: 'MB-删掉一颗 Esc 监听（PartSearchDialog）', apply: () => need(F_PS) || replaceOnce(F_PS, ANCHOR_PS, '    // 变异：这一族的监听被拆掉了一处'),
    why: '"把监听删了冒充修好"是总数下界抓不到的那种（13→12 仍过线）⇒ 点名臂 [4] 必须红，[1] 保持绿（如实报"抓不到"）',
    red: ['4'], green: ['1', '2', '3'] },
  { id: 'MC-改掉位宽遮罩的 DOM 锚点', apply: () => need(F_BW) || replaceOnce(F_BW, 'data-bus-width-dialog', 'data-buswidth-dialog'),
    why: '不许靠拆弹窗让静态判据变绿 ⇒ [2] 必须红；这一颗不动监听 ⇒ [1]/[4] 必须绿',
    red: ['2'], green: ['1', '3', '4'] },
  { id: 'MD-把"从自己写的文案里认事"加回来', apply: () => need(F_CM) || insertAfterLine(F_CM, ANCHOR_CM, 'const _r87md = (message: string) => /floating|looped/.test(message);   // 变异：反向认事'),
    why: '状态栏那句话又被拿来当事实来源 ⇒ [3] 必须红；不动 Esc 族与遮罩 ⇒ [1]/[2]/[4] 必须绿',
    red: ['3'], green: ['1', '2', '4'] },
];

const parse = (out) => {
  const map = {};
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*(PASS|FAIL|UNVERIFIED)\s+\[([\w.]+)\]/.exec(line);
    if (m && !map[m[2]]) map[m[2]] = m[1];
  }
  return map;
};

let verdict = 0;
const ran = [], skipped = [];   // 批次B 收尾：实跑/跳过逐颗记账——"长期空跑但显示绿"就是没这本账
const only = (() => { const i = process.argv.indexOf('--only'); return i < 0 ? null : process.argv[i + 1]; })();
try {
  for (const m of MUTS) {
    if (only && !m.id.startsWith(only)) continue;
    for (const [f] of SNAP) fs.writeFileSync(f, SNAP.get(f));      // ⚠ 每格开头先还原
    console.log(`\n########## ${m.id}\n  ${m.why}`);
    const err = m.apply();
    if (err) { console.log(`  ★${err} —— 这颗变异不作数（跳过≠通过）`); skipped.push(`${m.id}：${err}`); verdict = 1; continue; }
    const r = spawnSync('node', ['tests/r87-esc-shape-gate.cjs'], { windowsHide: true, cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout || '') + (r.stderr || '');
    const map = parse(out);
    const keys = Object.keys(map).sort();
    if (keys.length === 0) {
      console.log('  ★没读到汇总行 ⇒ 不作数（不是绿）\n' + out.split(/\r?\n/).slice(0, 14).map((l) => '    |' + l).join('\n'));
      skipped.push(`${m.id}：闸没吐判定行`); verdict = 1; continue;
    }
    const red = keys.filter((k) => map[k] === 'FAIL'), green = keys.filter((k) => map[k] === 'PASS');
    const hit = m.red.every((k) => map[k] === 'FAIL') && m.green.every((k) => map[k] === 'PASS')
      && m.red.concat(m.green).length === keys.length;
    ran.push(`${m.id}${hit ? '（咬住）' : '（★没咬住）'}`);
    console.log(`  逐格 ${keys.map((k) => `${k}:${{ PASS: '绿', FAIL: '红', UNVERIFIED: '未验' }[map[k]] || map[k]}`).join(' ')} | ${(/=====\s*结果:[^=]*=====/ .exec(out) || [''])[0].trim()}`);
    console.log(`  ${hit ? '咬住' : '★没咬住'}：该红 ${J(m.red)} 实际红 ${J(red)}｜该绿 ${J(m.green)} 实际绿 ${J(green)}`);
    if (!hit) { for (const line of out.split(/\r?\n/)) if (/^\s*(FAIL|UNVERIFIED|\[现场|\s+★)/.test(line)) console.log('    ' + line.trim().slice(0, 200)); verdict = 1; }
  }
  console.log('\n===== 反向探针汇总 =====');
  console.log(`  实跑 ${ran.length}/${MUTS.length} 颗：${ran.join(' | ') || '（一颗没跑！）'}`);
  console.log(skipped.length ? `  ★跳过 ${skipped.length} 颗（跳过≠通过）：${skipped.join(' | ')}` : '  跳过 0 颗——无空跑');
  if (only) console.log(`  ⚠ --only=${only} 生效：未选中的变异没进本轮（不算跳过，也不算实跑）`);
  if (!verdict) console.log('  全部咬住');
} finally {
  let drift = 0;
  for (const [f, orig] of SNAP) {
    fs.writeFileSync(f, orig);
    if (fs.readFileSync(f, 'utf8') !== orig) { console.log(`  ★还原后仍不一致：${f}`); drift++; }
  }
  console.log(drift ? `  ★有 ${drift} 个文件还原失败，src 现在是脏的，必须手工核对` : `  已还原并逐字节比对一致（${SNAP.size} 个文件）`);
  if (drift) verdict = 1;
  process.exit(verdict);
}
