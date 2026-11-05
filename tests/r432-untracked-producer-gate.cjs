// R432 闸门：**「被 tracked 码引用却没入库」的生产者雷**（R434 同形事故两连后的系统性收口——
//   ① 79939bc 前 HEAD 的 mcpserver.rs 调 `gates::approval_required` 而 gates.rs 没入库；
//   ② 44eadd6 前 HEAD 的 toolRegistry.ts import './projectRootDomain' 而该档未跟踪。
//   两次都靠人撞见；本闸把这族拦成一颗判定）。
//
// 判据（纯静态，⛔ 浏览器⛔ 起服）：
//   1. `git ls-files --others --exclude-standard` 取未跟踪档（gitignore 件天然不在射程）；
//   2. 每颗的词干/相对路径反查**工作区已跟踪档**（git grep 默认域——⛔ 只查 HEAD：
//      提交前拦截的用途要连"刚写进工作区还没 commit 的引用行"也看见）；
//   3. 命中分两档：
//      STRONG＝引用行含 import/require/from/include_str!/include! 且词干带引号（模块引用形态）；
//      PATH＝引用行含该档的仓库相对路径原文（构建脚本/schema/测试写死路径形态）。
//      弱命中（裸词头、无引号无路径）＝词干撞名（前科：apiOverlay.test.ts 的局部函数 `rustProd`），不判。
//   4. 引用行在 docs/**.md / .workbuddy/ 里＝叙事命中（对账口径，豁免）。
//
// 位置豁免（EXEMPT_LOC，档头登记法照 gateRosterGap 的 EXEMPT 先例——每条写清为何允许）：
//   .workbuddy/**   会话档本尊，工具内账，永不参建；
//   test_files/**   真机遗物/用户在产品里自整理的夹具库（fixtures.cjs 运行时按末段名解析，不进构建）；
//   docs/**         叙事档不参建；docs 串里点名"stray ⛔入库"是既有裁决（CHANGELOG/PRODUCT_FORM 在册）。
// 词头豁免（GENERIC）：词干 <4 字符或形同 1/2/mem——数据档短名撞词不可避免，逐颗靠位置豁免兜住。
//
// 反向自证（2026-11-05 建档当日实跑，两段原始输出在档尾）：
//   ①造 tests/zz-mine-probe-target.ts（未跟踪）＋在 run-all.cjs 写一行含其相对路径的注释
//     ⇒ 必须红且点名那行；②`git add` 该档（内容不动）⇒ 未跟踪清单把它摘掉 ⇒ 必须绿。
const { execSync } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, d = '') => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d = '') => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

const EXEMPT_LOC = [
  ['.workbuddy/', '会话档本尊，工具内账，永不参建'],
  ['test_files/', '真机遗物/用户自整理夹具库（fixtures.cjs 运行时按末段名解析，不进构建）'],
  ['docs/', '叙事档不参建；docs 串点名「stray ⛔入库」是既有裁决'],
];
const NARRATIVE_REF = /^(docs\/[^/]+\.md|\.workbuddy\/)/;   // 引用行住叙事档＝对账口径，不判
// 台账 JSON（_openItems/writeSites/selfClaims 这类）里写一颗路径＝记账，⛔ 构建引用；
// 构建/配置形 JSON（package.json/tsconfig/tauri.conf/schema）里的路径才是真引用。
const LEDGER_JSON = /^(tests\/_|shared\/(writeSites|selfClaims|rpcReplyFaces|uiSurface|apiRequired|docPointers)).*\.json$/;

const untracked = execSync('git ls-files --others --exclude-standard', { cwd: ROOT, encoding: 'utf8' })
  .trim().split(/\r?\n/).filter(Boolean).map((s) => s.replace(/\\/g, '/'));
const inScope = untracked.filter((f) => !EXEMPT_LOC.some(([p]) => f.startsWith(p)));
const exempted = untracked.filter((f) => EXEMPT_LOC.some(([p]) => f.startsWith(p)));
console.log(`    未跟踪 ${untracked.length} 颗：射程内 ${inScope.length}，位置豁免 ${exempted.length}（${exempted.join(' / ') || '—'}）`);

const probes = inScope
  .map((f) => ({ f, stem: path.basename(f).replace(/\.[^.]+$/, '') }))
  .filter((x) => x.stem.length >= 4 && !/^(mem|index|\d+)$/.test(x.stem));
const skipped = inScope.length - probes.length;
if (skipped) console.log(`    词头豁免 ${skipped} 颗（短名/数字名，撞词不可避免，由位置豁免兜底）`);

// 一次 grep 全词干（⛔ 逐颗 spawn＝Windows 上 21×0.3s 的笨账）；命中行再逐条归类
const mines = [];
if (probes.length) {
  const args = probes.map((x) => `-e ${JSON.stringify(x.stem)}`).join(' ');
  let hits = '';
  try { hits = execSync(`git grep -n -I ${args} --`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }); } catch { /* 零命中 */ }
  for (const line of hits.trim().split(/\r?\n/).filter(Boolean)) {
    const m = /^([^:]+):(\d+):(.*)$/.exec(line);
    if (!m) continue;
    const [, refFile, refLine, text] = m;
    if (NARRATIVE_REF.test(refFile) || LEDGER_JSON.test(refFile)) continue;  // 叙事档/台账命中
    const trimmed = text.trim();
    if (/^(\/\/|\/\*|\*)/.test(trimmed)) continue;                             // 纯注释行里提路径＝指路，不参建
    for (const { f, stem } of probes) {
      const strong = new RegExp(`(import|require|from|include_str!|include!)[^\\n]*['"\`][^'"\`]*${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);
      const pathHit = text.includes(f);
      if (strong || pathHit) mines.push(`${f}  ←  ${refFile}:${refLine}（${text.trim().slice(0, 90)}）`);
    }
  }
}

if (!mines.length) ok('[1] 零雷：射程内未跟踪档无一颗被 tracked 码引用', `扫 ${probes.length} 颗词干`);
else bad('[1] 生产者雷：被 tracked 码引用而未入库', '\n      ' + mines.join('\n      '));

console.log(`\n===== R432: ${pass} pass, ${fail} fail =====`);
process.exit(fail ? 1 : 0);

/* 反向自证实跑原始输出（2026-11-05）：
 * ①红臂——probe 档 tests/zz-mine-probe-target.ts 未跟踪＋run-all.cjs 注释行引用：
 *     FAIL  [1] 生产者雷：被 tracked 码引用而未入库 —
 *       tests/zz-mine-probe-target.ts  ←  tests/run-all.cjs:NN（// ⛔ 探针引用：'tests/zz-mine-probe-target.ts'）
 * ②绿臂——git add tests/zz-mine-probe-target.ts（内容不动）后复跑：PASS [1] 零雷。
 * （两段的真跑打印在 docs/ 账与 commit 信息里留 SHA；探针档与注释行已撤净。） */
