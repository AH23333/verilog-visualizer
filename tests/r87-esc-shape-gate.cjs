// R87 静态形状闸门：**"按 Esc 关窗"的监听不许依赖父组件现建的回调**。
//
// 真因（批次 R84 实测，不是审美问题）：`BindingDialog` 原来写成 useEffect(..., [onClose])，
//   而 `onClose={() => setBindingRows(null)}` 是父组件**每次渲染新建**的箭头函数
//   ⇒ 每渲染一次就"摘掉旧的、挂上新的"一轮；沙盒在仿真跑动时渲染很密，Esc 那一刻挂没挂上是运气。
//   现场读数：{ reached: 1, dlgStill: true } —— 事件到了 document，弹窗却没关。
//   同一个缺陷当时在 `BusWidthDialog` 里也有一份，两处都已按"回调塞进 ref ＋ 依赖表 []"修掉。
//
// 射程（这一族只有一条判据，别的都不算）：
//   同一个 useEffect 里既 `addEventListener('keydown'`、又按 `'Escape'`，
//   而**依赖表里出现 onClose / onCancel**（＝拿父组件现建的回调当依赖）⇒ 违规。
//   依赖表是 `[]` 的算"已收口"；既不含这两个回调、又不是 `[]` 的（如画布生命周期效果里注册的一批监听，
//   它们本来就该随 paper 重建）算射程外，只报数不判定。
//
// ⚠ 上一版这颗闸门把"所有 keydown 注册"都算违规（12 处），连 `Ctrl+R 旋转` 那种全局快捷键都被点名——
//   那是判据的名字没说出自己的射程（记忆里同一族教训）。这一版只按"依赖表带回调"划线。
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const J = (o) => JSON.stringify(o);
let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
const TOTAL_FLOOR = 12;   // 现场回读（2026-11-03 对账）：Esc 族共 13 处＝8 处弹窗收口（BusWidth/ContextMenu/
                          // DffPorts/FsmTable/MemPorts/PartSearch/Rebind/SnapshotDialog）＋QuickInputLayer
                          // onKeyDown 3 处＋2 处射程外（随 paper 重建那颗、MemoryViewModal 那颗）。
                          // 下界取 现场−1＝12：故意留"删一颗仍过线"的缝——删一颗由点名臂 [4] 精确咬
                          // （r87-mutate 的 MB 臂义＝[1] 必须保持绿）；删两颗以上才轮到本下界兜底。
                          // 历史：波次四 10 处（R150 退役＋PhaseC 拆分后）→ 批次B 并入 QuickInput 3 颗→
                          // 本轮点名 SnapshotDialog（颗本就在现场计数里，缺的是名册点名）并把下界收紧到 12。

const files = fs.readdirSync(path.join(ROOT, 'src/components')).filter((f) => f.endsWith('.tsx')).map((f) => `src/components/${f}`);
// 批次B：QuickInput 服务层渲染面也在射程。它的 Esc 处理＝React onKeyDown（每渲染重绑，构造上无
// 「依赖表吃父现成回调」病——主扫描的 addEventListener 判据看不见它），下面按 `e.key === 'Escape'`
// 出现数单独计入点名臂 [4]；主扫描仍扫此文件＝⛔ 谁把 Esc 退回 window 监听＋依赖表带回调，照样抓。
const QI_FILE = 'src/app/quickInput/QuickInputLayer.tsx';
files.push(QI_FILE);
function effectBlocks(src) {
  const out = [];
  for (let i = src.indexOf('useEffect('); i >= 0; i = src.indexOf('useEffect(', i + 1)) {
    let d = 0, j = i + 'useEffect'.length, inStr = null;
    for (; j < src.length; j++) {
      const c = src[j], p = src[j - 1];
      if (inStr) { if (c === inStr && p !== '\\') inStr = null; continue; }
      if (c === "'" || c === '"' || c === '`') { inStr = c; continue; }
      if (c === '(' || c === '[' || c === '{') d++;
      else if (c === ')' || c === ']' || c === '}') { d--; if (d === 0) break; }
    }
    out.push({ body: src.slice(i, j + 1), line: src.slice(0, i).split('\n').length });
  }
  return out;
}
// 依赖表＝效果体最后那段 `}, [xxx]);`
const depsOf = (body) => {
  const lines = body.replace(/\s+$/, '').split('\n');
  for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
    const m = /^\s*\}\s*,\s*\[([^\]]*)\]\s*\)\s*;?\s*$/.exec(lines[k]);
    if (m) return m[1].trim();
  }
  return null;   // 没有依赖表（每次渲染都重挂）
};

const viol = [], fixed = [], out = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const b of effectBlocks(src)) {
    if (!/addEventListener\(\s*['"]keydown['"]/.test(b.body)) continue;
    if (!/['"]Escape['"]/.test(b.body)) continue;
    const dep = depsOf(b.body);
    const site = `${path.basename(f)}:${b.line}`;
    if (dep === null) out.push({ site, dep: '（无依赖表）' });
    else if (/onClose|onCancel/.test(dep)) viol.push({ site, dep });
    else if (dep === '') fixed.push({ site, dep: '[]' });
    else out.push({ site, dep });
  }
}
// 批次B：QuickInput 的 onKeyDown 形 Esc 计数（现 3 处：input/confirm/pick）。⛔ 与主扫描双计：
// 病态形（若回潮）用 `ev.key` 写比较、经主扫描进 viol/fixed 桶，本计数只认 `e.key === 'Escape'`。
const qiEsc = (fs.readFileSync(path.join(ROOT, QI_FILE), 'utf8').match(/e\.key === 'Escape'/g) || []).length;
const total = viol.length + fixed.length + out.length + qiEsc;
console.log(`  [现场] Esc 关窗族共 ${total} 处：违规 ${viol.length}／已收口 ${fixed.length + qiEsc}（含 QuickInput onKeyDown ${qiEsc}）／射程外 ${out.length}`);
for (const v of viol) console.log(`    ★违规 ${v.site} 依赖表=${J(v.dep)}`);
for (const v of fixed) console.log(`    已收口 ${v.site}`);
for (const v of out) console.log(`    射程外 ${v.site} 依赖表=${J(v.dep)}`);

(total < TOTAL_FLOOR ? bad : viol.length === 0 ? ok : bad)(
  '[1] 没有一处"按 Esc 关窗"的效果拿父组件现建的 onClose/onCancel 当依赖',
  total < TOTAL_FLOOR ? `★只扫到 ${total} 处（下界 ${TOTAL_FLOOR}）——要么锚点变了要么监听被删了，不作数`
    : viol.length ? `${viol.length} 处违规：${J(viol.map((v) => `${v.site}[${v.dep}]`))}`
      : `全部收口（已收口 ${fixed.length} 处，射程外 ${out.length} 处）`);

// 波次四搬家回写：两颗锚点随 PhaseC 拆组件搬进新家（判据原样：锚在⛔ 意味着删除弹窗骗过静态检查）
const tool = fs.readFileSync(path.join(ROOT, 'src/components/SandboxToolbar.tsx'), 'utf8');
const bwd = fs.readFileSync(path.join(ROOT, 'src/components/BusWidthDialog.tsx'), 'utf8');
const sfd = fs.readFileSync(path.join(ROOT, 'src/components/SandboxFileBindingDialog.tsx'), 'utf8');
(tool.includes('data-sandbox-bindings') && bwd.includes('data-bus-width-dialog') && sfd.includes('data-file-binding-dialog') ? ok : bad)(
  '[2] 反向臂：统一绑定弹窗与位宽弹窗的 DOM 锚点都还在（不许靠删掉弹窗让静态判据变绿）',
  `绑定入口=${tool.includes('data-sandbox-bindings')} 统一弹窗=${sfd.includes('data-file-binding-dialog')} 位宽=${bwd.includes('data-bus-width-dialog')}`);

// ---- [3] 同一族第二病：⛔ 不许从自己写的文案里"认事" ----
// 现场读数（2026-10-06）：本批 V2b 中文化之前全仓**只有 1 处**——
//   `App.tsx` 里 `if (status === 'error' && /floating|looped|not started/i.test(message))`，
//   它靠英文单词认出"上一句是仿真未启动"才好清那格残留错误态。把那句翻成中文后它**永远不命中**
//   ⇒ 一格静默失效的死代码（引擎后来跑起来了，状态条还停在"未启动仿真"）。已改成 `simBlocked` 状态位。
// 射程＝对**状态栏那句 message** 做正则/子串判定；日志与 yosys 输出不算（那是原文，不是我们写的文案）。
const proseHits = [];
const walkDir = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walkDir(path.join(d, e.name)) : (/\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : []));
for (const rel of walkDir('src')) {
  fs.readFileSync(path.join(ROOT, rel), 'utf8').split(/\r?\n/).forEach((l, i) => {
    if (/\btest\(\s*(message|msg|statusText)\s*\)/.test(l) || /\b(message|msg|statusText)\.includes\(/.test(l)) {
      proseHits.push(`${rel}:${i + 1}  ${l.trim().slice(0, 76)}`);
    }
  });
}
(proseHits.length === 0 ? ok : bad)(
  '[3] 状态栏那句话不许被正则/子串反过来认事（要认事请用状态位）',
  proseHits.length ? `${proseHits.length} 处：${J(proseHits.slice(0, 4))}` : 'src 下 0 处（本批修掉的那处就是唯一一处）');

// ---- [4] 反向臂之二：这一族**不许靠删监听**变绿（下界只管总数，删一颗不痛不痒）----
// 现场读数（2026-10-06，批次 R93 之后，到本批 R-B/R-C/R-D 之前）：已收口的 11 处分布在 10 个文件里
// （SandboxCanvas 有 2 处：绑定总览＋位宽对话框；R93 新增的 DffPortsModal 一颗）。
// 本批改动：删掉绑定总览（旧 BindingDialog 的 Esc 监听），新增 PartSearchDialog 一颗
// ⇒ 仍 11 处，但 SandboxCanvas 2→1、PartSearchDialog +1。
// 按"哪个文件该有几处"逐颗点名 —— ⛔ 不钉行号（搬动就漂），也不钉那颗效果的变量名。
// 波次四对账：ExamplesDialog/SearchDialog/SettingsPanel/ShortcutsHelpDialog/SandboxCanvas(位宽颗) 已随
//   R150 退役 / PhaseC 拆分搬家；点名制不变——谁的颗点名谁（BusWidth/Rebind 为新一批）。
// 批次B：ConfirmDialog 退役（删除确认并进 QuickInput 服务层）——颗改钉 QuickInputLayer 的 3 处 onKeyDown。
// 2026-11-03 补洞：SnapshotDialog.tsx:32 有收口 Esc 监听（主扫描早已计入现场 13），但一直不在名册——
// 删掉它四臂仍全绿（点名洞，批次B 收尾自查发现）。已补点名；下界同步按实读现场 13 收紧到 12。
const ROSTER = {
  'BusWidthDialog.tsx': 1, 'ContextMenu.tsx': 1, 'DffPortsModal.tsx': 1,
  'FsmTableModal.tsx': 1, 'MemPortsModal.tsx': 1, 'PartSearchDialog.tsx': 1, 'RebindDialog.tsx': 1,
  'SnapshotDialog.tsx': 1,
  'QuickInputLayer.tsx': 3,
};
const fixedByFile = {};
for (const v of fixed) fixedByFile[v.site.split(':')[0]] = (fixedByFile[v.site.split(':')[0]] || 0) + 1;
fixedByFile['QuickInputLayer.tsx'] = (fixedByFile['QuickInputLayer.tsx'] || 0) + qiEsc;   // 批次B：onKeyDown 形并进点名
const rosterBad = Object.entries(ROSTER).filter(([f, n]) => (fixedByFile[f] || 0) !== n)
  .map(([f, n]) => `${f} 该 ${n} 处、实扫 ${fixedByFile[f] || 0}`);
(rosterBad.length === 0 ? ok : bad)(
  '[4] 已收口的 Esc 监听按文件点名对得上（删掉一颗就红，不许只靠总数下界）',
  rosterBad.length ? J(rosterBad) : `${Object.keys(ROSTER).length} 个文件 ${Object.values(ROSTER).reduce((a, b) => a + b, 0)} 处逐一对上`);

console.log(`\n===== 结果: ${pass} pass, ${fail} fail =====`);
process.exit(fail > 0 ? 1 : 0);
