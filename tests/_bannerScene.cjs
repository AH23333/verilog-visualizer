'use strict';
// R595／#35「剧本夹具族」：R593 那八颗「偏移法居中」横幅里，除 `data-sb-doc-empty-guide`
// （R593 已拿到真窗像素）外，其余七颗此前⛔ 有得出现场的台架——`offsetCenterBanners.test.ts`
// 钉的是**源码字面**（改没改形），证不了「这横幅在窄格里真出得来、真排得开」。本模块把
// 「每一颗横幅怎么在真窗里亮出来」固化成**夹具＋手段**的单一正本：
//   · `data-sb-cycle-warn`  ← 开 `r595_cyc_a.djs`（根导语三档环 a→x→y→x，findPartCycle 出链）
//   · `data-sb-bind-hard`   ← 开 `r595_audit.djs`（`r595_ghost` 实例查无部件 ⇒ file:'' 红桶）
//   · `data-sb-bind-audit`  ← 同上（`r595leaf` 靠同名兜底解析、表里没录 ⇒ 蓝条＋写全钮）
//   · `data-doc-error-stack`← 同幕点 `[data-doc-fix-all]`：`.vv/api.json` 的 doc 线关着
//                             ⇒ 宿主 `doc_line_closed` 发 `editRefused(surfaceDenied)` ⇒ 黄脸
//   · `data-canvas-notice`  ← 开坏源码 `r595_bad.v` 点 ▶：编译 error ⇒ useTransientNote flash
//   · `data-legacy-bar`     ← localStorage 播 `verilog-viz-files`（无墓碑）⇒ 画布格挂载即扫出
//   · `data-vv-build-banner`← 开大图 `r595_big.v` 点 ▶：digitaljs 同步建图期横幅在场
//                             （建图阻塞主线程＝eval 会排队，几何由 MutationObserver 微任务钩子
//                              在 append 当场量——见 BANNER_HOOK；⛔ 事后补量当在场证据）
// ⚠ 现场一律落 `.tmpbuild/vv-p101-proj`（台架盘，⛔ 进 git）；本档只是**形状与手段**的正本，
//   单元测试（tests/unit/r595bannerScene.test.ts）吃这里的字面现算行为账——夹具改了行为没钉＝红。
const fs = require('node:fs');
const path = require('node:path');

/** 一颗最小子部件实例 cell（loadCells 的 Subcircuit 臂只硬需 type/celltype/position）。 */
function sub(id, celltype, x, y) {
  return { id, type: 'Subcircuit', position: { x, y }, size: { width: 90, height: 70 }, celltype };
}
const doc = (cells) => JSON.stringify({ cells }, null, 1);

/** 大图参数：横幅字料吃 `Object.keys(circuitJson.devices).length`（Canvas.tsx:671）＝**模块级颗数**，
 *  且 Yosys opt 会**并同类**——R595 三发真窗实证：v1 SV 形⛔ 编不过（本机腿无 -sv）；v2 600 行
 *  `always @(posedge clk)` 折成向量 reg＋16 类 AND ⇒ 横幅念「21 颗」；v3 1200 行
 *  `assign y[i]=(a[i%4]&b[...])` 的 1200 条其实只有 16 种输入组合 ⇒ opt 并成「16 颗」（画布
 *  1233 joint 是线）。v4＝**链式**：`y[i] = y[i-1] ^ b[..]`——每颗门的输入含前一颗，⛔ 可并 ⇒
 *  颗数逐条入账。⚠ 链⛔ 太长：D6 实证 1200 深链同步建图把主线程冻 >30s（其后 eval 全超时＝
 *  台架自己都读不回来），350 颗＝横幅字料已够长（「正在构建电路（350 颗器件）…」）且建图
 *  秒级（R475 档：1400 颗并行门≈3.6s，串行链按深度线性放大）。⛔ 越 20000 硬帽；⛔ SV。 */
const BIG_DEVS = 350;
function bigV(n = BIG_DEVS) {
  const lines = ['  assign y[0] = (a[0] & b[0]);'];
  for (let i = 1; i < n; i++) lines.push(`  assign y[${i}] = (y[${i - 1}] ^ b[${i % 4}]);`);
  return [
    'module r595_big(',
    '    input [3:0] a,',
    '    input [3:0] b,',
    `    output [${n - 1}:0] y`,
    ');',
    lines.join('\n'),
    'endmodule',
    '',
  ].join('\n');
}

/** 台架盘上的夹具：名 → 全文。 */
const FILES = {
  // 红蓝两条的现场：一颗同名兜底（未录表）＋一颗查无部件。
  'r595_audit.djs': doc([sub('r595i-leaf', 'r595leaf', 80, 80), sub('r595i-ghost', 'r595_ghost', 240, 80)]),
  'r595leaf.djs': doc([]),
  // 环幕＝根导语的三档环 a→x→y→x。R595 B2 真窗定案的盲点：两档环 b.djs 里回边裸键指 active 档
  // （r595_cyc_a）时，真宿主⛔ 解得开（红条假称「查无部件」＝已记任务板另账）⇒ 环⛔ 回根；
  // 回边落 x（非根非自身）＝与蓝条 'r595_cyc_b' 同形（真窗证得可达）⇒ cycle-warn 出得来。
  // findPartCycle('r595_cyc_x')＝[x,y,x]（纯函数层回边连指 active 都解得开——差异只在输入表）。
  'r595_cyc_a.djs': doc([sub('r595c-ax', 'r595_cyc_x', 80, 80)]),
  'r595_cyc_x.djs': doc([sub('r595c-xy', 'r595_cyc_y', 80, 80)]),
  'r595_cyc_y.djs': doc([sub('r595c-yx', 'r595_cyc_x', 80, 80)]),
  // R617／#37 两档互嵌对（回边指 active 档自身）——R603 现场取证后归进正本，盘上旧档从此由
  // writeScene 统一落（内容等价，缩进随 doc()）。行为账钉在 tests/unit/r617ActiveEdgeBlind.test.ts：
  // 真宿主 siblings_of 排除活动档 ⇒ 开任一颗都解不开回边 ⇒ cycle-warn 哑火＋hard 谎称「查无部件」。
  'r603_ab.djs': doc([sub('r603-ib', 'r603_b', 80, 80)]),
  'r603_b.djs': doc([sub('r603-ia', 'r603_ab', 80, 80)]),
  // 编译必败的源码（语法错）⇒ canvas-notice 的 flash 臂。
  'r595_bad.v': 'module r595_bad(input logic a, output logic y);\n  assign y = a & ;\nendmodule\n',
  'r595_big.v': bigV(),
};

/** legacy 迁移条的现场：旧 fileStore 形状（数组、{name,content}），两半墓碑⛔ 落。 */
const LEGACY_KEY = 'verilog-viz-files';
const LEGACY_SEED = JSON.stringify([
  { name: 'r595_old.v', content: 'module r595_old(input logic a, output logic y); assign y = a; endmodule\n' },
]);
const LEGACY_TOMBSTONES = ['verilog-viz-legacy-migrated', 'verilog-viz-legacy-migrated-djs'];

/** 文档通道的策略闸（R200／#140）：关着＝doc:edit・doc:completeBindings 走 editRefused。 */
const API_CLOSED = JSON.stringify({ surfacesGlobal: { doc: false } }, null, 1) + '\n';
const API_OPEN = '{}\n';

/** 把夹具写进台架盘（幂等；只碰这颗目录的这几颗名，⛔ 动 .vv 里的账）。 */
function writeScene(root, { api = 'closed' } = {}) {
  const out = [];
  for (const [name, text] of Object.entries(FILES)) {
    fs.writeFileSync(path.join(root, name), text.replace(/\n/g, '\r\n'));
    out.push(name);
  }
  fs.mkdirSync(path.join(root, '.vv'), { recursive: true });
  fs.writeFileSync(path.join(root, '.vv', 'api.json'), (api === 'closed' ? API_CLOSED : API_OPEN).replace(/\n/g, '\r\n'));
  out.push('.vv/api.json');
  return out;
}

/** 画布/坞几何探针的通用包装：present:false＝这颗没在场（⛔ 把「没量到」读成「没红」）。 */
const MEASURE_PRELUDE = [
  "const R=(el)=>{const r=el.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];};",
  "const BOX=(sel)=>{const el=document.querySelector(sel);if(!el)return{present:false};",
  "const cs=getComputedStyle(el);const kid=el.firstElementChild;",
  "return{present:true,box:R(el),parent:el.parentElement?R(el.parentElement):null,",
  "kid:kid?R(kid):null,kidTag:kid?String(kid.tagName):null,fs:cs.fontSize,lh:cs.lineHeight,maxW:cs.maxWidth};};",
].join('');

/** 建图横幅的在场探针：MutationObserver 在 append 的微任务里现量（主线程随后被同步建图吃掉，
 *  ⛔ 事后 eval 补量——那时横幅已 remove）。帽 8 发、按文案去重；包裹⛔ 吞转发（R587 教训）。 */
const BANNER_HOOK = [
  "(()=>{if(window.__r595bHooked)return{armed:'again',n:(window.__r595b||[]).length};",
  "window.__r595bHooked=true;window.__r595b=window.__r595b||[];",
  "const seen=new Set();",
  // 去重键＝文案＋视口宽（R595 D2 教训：同文案横幅在另一档再场⛔ 被去重吞掉＝n:0 假无现场）。
  "const ob=new MutationObserver(()=>{if(window.__r595b.length>=8)return;",
  "const el=document.querySelector('[data-vv-build-banner]');if(!el)return;",
  "const txt=(el.textContent||'').slice(0,40);if(seen.has(txt+'@'+innerWidth))return;seen.add(txt+'@'+innerWidth);",
  "const r=el.getBoundingClientRect();const cs=getComputedStyle(el);const kid=el.firstElementChild;",
  "window.__r595b.push({txt,iw:innerWidth,box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],",
  "parent:(()=>{const p=el.parentElement;if(!p)return null;const q=p.getBoundingClientRect();return [Math.round(q.x),Math.round(q.y),Math.round(q.width),Math.round(q.height)];})(),",
  "kid:kid?(()=>{const q=kid.getBoundingClientRect();return [Math.round(q.x),Math.round(q.y),Math.round(q.width),Math.round(q.height)];})():null,fs:cs.fontSize,lh:cs.lineHeight});});",
  "ob.observe(document.documentElement,{childList:true,subtree:true});",
  "return{armed:true};})()",
].join('');

module.exports = { sub, doc, bigV, BIG_DEVS, FILES, LEGACY_KEY, LEGACY_SEED, LEGACY_TOMBSTONES, API_CLOSED, API_OPEN, writeScene, MEASURE_PRELUDE, BANNER_HOOK };
