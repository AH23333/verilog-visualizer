// R164 新增闸门：**桌面壳的编译通路**（选一份 .v ⇒ 出图）在浏览器里用假宿主跑通整条产品路径。
// R368 整档重写：锚从**已退役的旧跳页流**搬到 R367 的壳内流（点卡不再 location.href 整页跳走，
// 而是卡片 preventDefault + ideBus 事件 → dockview 开「画布格」，CanvasApp 整颗进壳；
// 编译目标经 setSrcOverride 渲染期覆盖，URL 恒 app.html；编译仍走 compileSourceViaBridge→Yosys WASM）。
// 这份重写同时就是「编译进面板」的深度验证：出图必须长在 `[data-workbench-panel-canvas]` 那颗格子里。
//
// ── 退役账（R368，改判留痕）────────────────────────────────────────────────────
//  · 旧 [2a]「点卡后地址交接口对（?src= 带根相对名）」**退役**：它测的只是"整页跳到
//    index.html?src=…"这件事本身——R367 起这件事在产品里就是⛔ 该发生的（跳页＝拆壳回潮，
//    src/app 可执行码 location.href 清零是 R367 的反钉）。?src= 只剩 href 存根（中键新窗/回退面）。
//    其语义由**新 [2a] 反跳页钉**（URL 仍是 app.html＋画布格在场＋画布 tab 选中）与
//    [7b]/[25]（换源走 ideBus 事件、tab/chip 跟着换，⛔ 过地址栏）顶上——判据没有消失，是换了主人。
//  · 其余 26 格全部保留，锚按新流改位（逐格去向见各行注释与交付报告）：
//    [2b] 挂载锚 a[href="app.html"]（独立画布页的 HomeLink）→ `[data-workbench-panel-canvas]`；
//    [16] 几何锚（app.html 链接/[data-vv-status] 状态角标）→ `[data-workbench-editor]`/`[data-workbench-statusbar]`；
//    [10] doc.html?open= 独立页 → 壳内文档格的 `[data-workbench-panel-doc-error]` 错误脸；
//    [23][24] 独立画布页（index.html?src=）→ 壳内第二窗（app.html 点卡进格）。
//
// ── 重锚账（R461，R454 五视图一档对表）────────────────────────────────────────────
//  · R454 把 IdeShell 重构成五视图一档（资源管理器/编译源码/沙盒文档/大纲/搜索——活动栏六颗
//    toggle，sideView 家族）。boot 缺省 explorer 档 ⇒ doc/src 节从「开机同屏堆叠」改为点
//    data-workbench-toggle-docview / -srcview 才挂——[26] 前切 doc 档、[25] 前切 src 档
//    （openSideView helper；clickSideNode 的节锚本体不变——UnifiedTree sectionId 同名同锚）。
//  · [16] 几何判据升级：R454 后编辑区变纵向 flex 列（上半 dockview＋下半底面板
//    data-workbench-panel-area，R562 起首用收起、测量前显式点开）——"不压状态栏"之上加钉"不压底面板顶"
//    （诊断区若侵入面板区域，旧判据看不见）。
//  · [6] 非锚病稳定化：R438 worker 化后一次一枪在飞锁释放晚于 paper 铺出——push 撞 CompileBusy
//    被拒（基线两遍同因红实锤），闸术侧有界重推（busy 句在屏才重推，帽 6 发；⛔ 碰 src）。
//
//  [1] 首页（欢迎格）在假宿主下列出那颗 .v 卡（`listSources` 的调用点真把卡铺出来了；
//      身份＝href 存根带源码名——标题文案里跟着"推荐"徽标字，⛔ 拿文案当身份）
//  [2a] R368 新钉：点欢迎源码卡 ⇒ **URL 仍是 app.html**（反跳页钉）＋ `data-workbench-panel-canvas`
//      在场 ＋ dockview 画布 tab 出现且选中（tab 名＝卡片随事件带去的源名；`电路画布` 是 src:null
//      那档〔AI 栏/空白画布卡〕的默认名）
//  [2b] 画布格内编译真的发生：假宿主 readSource/getAllBindings 喂闭包 → Yosys WASM 真综合 →
//      **格内**出现 digitaljs 电路元素（.joint-cell；⛔ 只认格内 DOM——retarget 重挂后全局
//      __djsDebug 可能还指着上一颗已拆的 paper）
//  [3] 闭包**跨文件**读全 7 颗源（reads 集合等式）＋一颗都没落进"宿主不认识的调用"＋全绑定⛔ 被拦
//  [4] 屏幕上说得出这张图来自哪颗文件（工具条源名 chip 逐字）
//  [5] 「重新编译」那颗就地按钮点得响：这一按**重新读了整轮闭包**（宿主侧新增 reads ≥ 文件数），
//      判据⛔ 停在"画布上还有图"——那叠图可能是上一轮留下的（桌面用户⛔ 刷新/重开应用）
//  [6] 成对判据：同一批源经**宿主推送**那条老路（pushCompile）出的电路与自取源新路**逐颗相等**
//      （R368 收紧：先等成功那发的 publishProblems 落账＝这一轮真收口，⛔ 拿上一轮的旧图充数）
//  [7] 反向臂：绑定表为空 ⇒ 同一条新路⛔ 出图，那句话**既上送宿主、又上屏画布格**（壳内 retarget
//      到坏源；Problems 在壳内是 publishProblems，⛔ 只剩屏幕那半）
//  [7b] R368 新格：点回好源卡 ⇒ **同一画布面板**换源重挂（单实例 retarget：面板颗数恒 1、tab/chip
//      换回、新电路颗数与首编一致）——顺带把 [20] 的自取源目标就位
//  [15]–[23] 持久诊断：全文、键盘、最小窗口、真实 WASM 失败/恢复、双语、分壳、警告与桥拒绝。
//  [25] R368 新格：侧栏点源码 ⇒ 源码格（Monaco）真装载 ⇒ 工具条「编译并查看电路」⇒ 换源重挂
//      （同一面板 id、新电路：tab/chip/编译日志三处都换主人）
//  [26] R368 新格：侧栏点文档 ⇒ `data-workbench-panel-doc` 在场（DocApp 整颗挂载，假宿主的
//      listDocs/openDoc 假回包装得上），且画布格并存——两格并存的壳
//  [24] R297／#195：桌面**编译画布**那颗「上一版」在场——按下去真把那份 .v 退回第 1 版，且画布格
//      里的电路跟着变（这一枪自己也留版＝还能再退）
//  [8] 全程无 pageerror、无 4xx/5xx 资源（唯一豁免＝浏览器隐式 /favicon.ico，豁免条件写在档里）
//  [9] R167a：`listSources`/`listDocs` 被宿主拒 ⇒ 首页说"清单没能读出来"，⛔ 顶成"工程里没有源码"
//  [10] R167a：`openDoc` 被宿主拒 ⇒ 壳内文档格的错误脸把真话说出来，URL ⛔ 跳页、出路（欢迎 tab/
//      HomeLink）在场——桌面壳只有一扇窗，吞掉这一发＝把用户关在"正在载入…"里
//  [11] R172：工程里 15 份文档 ⇒ 首页先画 12 张卡**并把"共 15 份"说出来**，点「展开其余 3 份」后 15 张全在
//  [12] R172：宿主交回 `truncated`（清单帽咬下去）⇒ 屏幕上必须说"共 4 份、只读出前 3 份"
//      ⚠ 这里⛔ 用真帽（200 颗演不起，也⛔ 为此把帽做成产品参数）；那颗帽的真值表归 `shared/scanFixtures.json` 的 cap 族
//  [13][14] R199／#116：设置的出处、哪几颗没认（带为什么）上屏；缺档那一档说"用的是默认值"——两档⛔ 糊成一句
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
// 统一树懒加载腿会发 childrenOf——DH 底座不认识 ⇒ pageerror 脏页（r369/r370 同款形状）：补 DESK 桌面文件族层（本闸多处装载点统一打补丁，⛔ 逐处散改）。
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1599;   // R368：旧闸 1568 退役（跳页流那颗），换一颗全新不冲突的
const APP_URL = `http://localhost:${PORT}/app.html`;
const CANVAS_URL = `http://localhost:${PORT}/index.html`;   // 只剩 [21] 分壳那一格还用独立画布页（VS Code 壳那侧的形状）
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTRY = 'examples/alu_top.v';
// B56（e46129a）起 tab 名＝基名（VS Code tab 脸：label 短名＋hover tooltip 全路径）——tab 族判据吃
// 基名，chip（source-name）照旧全路径。⛔ 拿全路径问 tab＝问的是旧设计（本闸 2a/7b/26 三连红就是这么来的）。
const TAB_ENTRY = 'alu_top.v';
/** 真夹具：alu_top → alu_core → {adder → full_adder, multiplier → adder}，alu_top → fsm_controller → counter（5 层、跨文件、同名多实例）。
 *  `counter` 取**行为级**那颗（test_counter_behavioral.v）：结构级那颗（test_counter.v）自己又例化 `dff`，
 *  而本仓⛔ 一颗定义 `module dff` 的 .v ⇒ 拿它当叶子会让这颗档多出一格"缺绑定"，那是夹具的债而⛔ 产品的。
 *  （[7] 那一臂才是要故意缺绑定的地方，缺什么由判据自己点名。） */
const FIXTURE = {
  'examples/alu_top.v': 'alu_top.v',
  'examples/alu_core.v': 'alu_core.v',
  'examples/fsm_controller.v': 'fsm_controller.v',
  'examples/multiplier.v': 'multiplier.v',
  'examples/adder.v': 'adder.v',
  'examples/full_adder.v': 'full_adder.v',
  'examples/test_counter_behavioral.v': 'test_counter_behavioral.v',
};
const BINDINGS = {
  alu_core: 'examples/alu_core.v',
  fsm_controller: 'examples/fsm_controller.v',
  multiplier: 'examples/multiplier.v',
  adder: 'examples/adder.v',
  full_adder: 'examples/full_adder.v',
  counter: 'examples/test_counter_behavioral.v',
};
const rd = (name) => fs.readFileSync(path.join(ROOT, 'test_files', 'examples', name), 'utf8');
/** 主窗假盘＝闭包 7 颗 ＋ [7] 那颗缺绑定的坏源 ＋ [26] 那颗侧栏文档。闭包集**恒等** FIXTURE（top_neg ⛔ 混进 [3a] 的等式）。 */
const seedFiles = () => Object.assign(
  Object.fromEntries(Object.entries(FIXTURE).map(([rel, name]) => [rel, rd(name)])),
  { 'examples/top_neg.v': rd('test_top.v'), 'parts/demo.djs': '{"cells":[]}' },
);
const uniq = (a) => [...new Set(a)].sort();
const hrefOf = (rel) => `index.html?src=${encodeURIComponent(rel)}`;
const docHrefOf = (rel) => `doc.html?open=${encodeURIComponent(rel)}`;

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

/* ── R368 本地 helper（只伺服这颗闸；宿主/跑批的现成形状在 _ui.cjs/_dochost.cjs 里不动）────── */

/** 每颗新 page 的脏账监听（pageerror/console.error/4xx5xx 全记账，账本归 [8] 那格统一判）。 */
const wire = (p, tag, perr, net) => {
  p.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
  p.on('console', async (m) => {
    if (m.type() !== 'error') return;
    const text = (m.text() || '').slice(0, 120);
    perr.push(`[${tag} console] ` + text + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80));
    if (text.includes('Maximum update depth')) {
      const extra = await Promise.all(m.args().slice(1).map((arg) => arg.jsonValue().catch(() => '')));
      perr.push(`[${tag} console-detail] ` + JSON.stringify(extra).slice(0, 1200));
    }
  });
  p.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
};

/** 壳读数：URL 形态＋两种面板盒颗数＋dockview tab 清单与激活者（R368 新流的锚全在这颗里）。 */
const shellReadout = (page) => page.evaluate(() => ({
  path: location.pathname,
  canvasPanels: document.querySelectorAll('[data-workbench-panel-canvas]').length,
  docPanels: document.querySelectorAll('[data-workbench-panel-doc]').length,
  tabs: [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].map((n) => (n.textContent || '').trim()),
  activeTab: ((document.querySelector('.dockview-theme-vs .dv-tab.dv-active-tab') || {}).textContent || '').trim(),
}));

/** 点欢迎页那颗卡（身份＝href 存根，照旧）。壳内流的点法＝DOM click：React 合成事件里
 *  preventDefault＋requestIdeOpen（⛔ 点 href 导航——那正是本闸要抓的跳页回潮）。 */
const clickCard = (page, href) => page.evaluate((w) => {
  const a = [...document.querySelectorAll('a.card')].find((x) => String(x.getAttribute('href') || '') === w);
  if (!a) return false;
  a.click();
  return true;
}, href);

/** 点 dockview 里名字含 text 的那颗 tab（回欢迎格＝壳内流的"出路"，替代旧流的跳回 app.html）。
 *  ⚠ 必须**真鼠标**：dockview 的 tab 激活听的是 pointer/mousedown 序，element.click() 只派 click
 *  ＝激活静默不发生（本闸第一跑实测：点完欢迎 tab 再找卡，卡一颗都找不到——面板还挂在旧 tab 上）。
 *  nth＝同名 tab 取第几颗（源码格与画布格可能同标题）。 */
const clickTab = async (page, text, nth = 0) => {
  const pt = await page.evaluate(({ t, n }) => {
    const tabs = [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].filter((el) => (el.textContent || '').includes(t));
    const el = tabs[n];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, { t: text, n: nth });
  if (!pt) return false;
  await page.mouse.click(pt.x, pt.y);
  return true;
};

/** 点侧栏树的一颗叶子（kind='src'|'doc'，rel＝根相对名）——R368 E 刀后侧栏＝react-arborist
 *  **真层级树**（explorerTree.ts 合成）：行名＝路径**末段**（⛔ 全 relpath——行上只画最后一段）、
 *  文件夹行带 chevron（`ide-chevron-open`＝已展开）、openByDefault=false 初始全收 ⇒ 走到叶子
 *  要**先点开沿途文件夹**（点行＝onActivate 的 dir: 分流＝toggle；已开的⛔ 再点＝会收回去）。
 *  ⚠ 子行渲染在点击后异步出现，每层等行真到场再走下一层；找不到时红名带「停在哪一层」。 */
const clickSideNode = async (page, kind, rel) => {
  const res = await page.evaluate(async ({ k, segs }) => {
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const sec = document.querySelector(`[data-workbench-section="${k}"]`);
    if (!sec) return { ok: false, why: `节缺席：${k}` };
    const rows = () => [...sec.querySelectorAll('.ide-node')];
    // 行匹配按**末段名**＋行型（文件夹行有 codicon-folder，叶子行没有）——同节内两行同名才算撞。
    const rowOf = (name, wantDir) => rows().find((x) => {
      const nm = x.querySelector('.ide-node-name');
      if (!nm || (nm.textContent || '').trim() !== name) return false;
      return wantDir ? !!x.querySelector('.codicon-folder') : !x.querySelector('.codicon-folder');
    });
    const exists = (name) => rows().some((x) => ((x.querySelector('.ide-node-name') || {}).textContent || '').trim() === name);
    for (let i = 0; i < segs.length - 1; i++) {
      const dir = rowOf(segs[i], true);
      if (!dir) return { ok: false, why: `文件夹行找不到：${segs[i]}（已见 [${rows().map((r) => ((r.querySelector('.ide-node-name') || {}).textContent || '').trim()).join(', ')}]）` };
      if (!dir.querySelector('.ide-chevron.ide-chevron-open')) {
        dir.click();
        // 子行异步渲染：等下一层的那颗行真出现（有界，只认存在——⛔ 在这层带行型：
        // 下一颗常是叶子，上轮第一版在这儿拿"文件夹行"的型去等叶子＝永远等不到的假超时）
        let seen = false;
        for (let w = 0; w < 20 && !seen; w++) { await nap(120); seen = exists(segs[i + 1]); }
        if (!seen) return { ok: false, why: `点开「${segs[i]}」后子行没出现：${segs[i + 1]}` };
      }
    }
    const leaf = rowOf(segs[segs.length - 1], false);
    if (!leaf) return { ok: false, why: '叶子行找不到（沿途已展开）：' + segs.join('/') };
    leaf.click();
    return { ok: true };
  }, { k: kind, segs: rel.split('/') });
  return !!res && res.ok === true ? true : (console.log(`        (clickSideNode miss: ${(res && res.why) || JSON.stringify(res)})`), false);
};

/** R461 重锚：R454 五视图后侧栏＝一档一满幅（活动栏六颗 toggle，sideView 家族——IdeShell.tsx），
 *  boot 缺省 explorer 档。doc/src 节（data-workbench-section）从「开机同屏堆叠」改为「点对应
 *  活动栏钮才挂」——clickSideNode 的节锚本体不变，切档先行（幂等：已在档就不再点——toggle
 *  语义点同一颗＝收侧栏）。 */
const SIDE_TOGGLE = { src: '[data-workbench-toggle-srcview]', doc: '[data-workbench-toggle-docview]' };
const openSideView = async (page, kind) => {
  const sel = SIDE_TOGGLE[kind];
  if (!sel) return false;
  await page.waitForSelector(sel, { timeout: 15000 });
  const already = await page.evaluate((k) => !!document.querySelector(`[data-workbench-section="${k}"]`), kind);
  if (!already) await page.click(sel);
  await page.waitForSelector(`[data-workbench-section="${kind}"] .ide-node`, { timeout: 30000 });
  return true;
};

/** 格内电路读数（DOM 真值）：画布格里的 joint-cell 颗数。⛔ 只认格内——retarget 重挂／编译失败清台后，
 *  window.__djsDebug 还指着上一颗已拆掉的 paper（Canvas 卸载不摘这颗 DEV 钩），读全局会把旧图数进新格。 */
const panelJointCells = (page) => page.evaluate(() => document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length);

/** 回欢迎格并点一颗卡（tab 真鼠标激活→卡片 DOM click；各 3 发——dockview 激活/重挂有一拍的
 *  时序缝，第一跑 [7b] 就在缝上红过；红名必须带上"当时壳在哪"的现场，⛔ 让下一轮靠猜）。 */
const gotoWelcomeAndClick = async (page, href, tag) => {
  let last = '';
  for (let i = 0; i < 3; i++) {
    await clickTab(page, '欢迎');
    await sleep(150);
    if (await clickCard(page, href)) return true;
    last = JSON.stringify(await shellReadout(page)) + ' welcomeMounted=' + (await page.evaluate(() => !!document.querySelector('.vv-welcome')).catch(() => '?'));
    await sleep(400);
  }
  bad(tag + ' 回欢迎格点卡三发都没成', last.slice(0, 380));
  return false;
};

/** 等一次「换源重挂」的编译收口：新 instance 的源名 chip 上屏（工具条只在有电路时渲染＝编译成功的产物）
 *  ＋格内 joint-cell 真出现。⚠ 全局 canvasReadout 在重挂窗口期会读到旧 paper（见 panelJointCells 注），
 *  所以收口判据先吃这两颗，颗数等读数再补。⚠ chip 恒不变的那路（[6] 推单，无重挂）⛔ 用这颗——
 *  条件立即可满足＝假收口；那一路要等宿主 problems 落账＋两帧 rAF。 */
async function waitRetargetCompiled(page, wantChip, { timeout = 90000 } = {}) {
  const dl = Date.now() + timeout;
  for (;;) {
    const r = await page.evaluate((w) => ({
      chip: ((document.querySelector('[data-testid="source-name"]') || {}).textContent || '').trim(),
      joint: document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length,
    }), wantChip);
    if ((r.chip === wantChip && r.joint >= 1) || Date.now() > dl) return r;
    await sleep(700);
  }
}

(async () => {
  let server, browser, fatal = null;
  const perr = [];
  const net = [];      // 4xx/5xx 一律记账：那颗"画布格没出图"如果根因是 yosys 引擎⛔ 载进来，红名必须说得出这一句
  try {
    for (const rel of Object.values(FIXTURE)) {
      if (!fs.existsSync(path.join(ROOT, 'test_files', 'examples', rel))) { fatal = `真夹具缺席：test_files/examples/${rel}（搬动 .v 要同步改这颗档的表）`; break; }
    }
    if (!fatal) {
      server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
      const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
      browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      wire(page, 'p1', perr, net);
      await DH.installFakeHost(page, { seedId: 'r164' + Date.now(), tauri: true, files: seedFiles(), bindings: BINDINGS });

      // ── [1] 欢迎格把 .v 铺成卡（那颗卡的**身份**由 href 存根里的源码名决定，⛔ 拿标题文案当身份——
      //    标题里还跟着那颗「推荐」徽标的文字，比文案就会把自家尺判成产品坏）──
      await UI.boot(page, APP_URL, { marker: 'a.card' });
      // 失败时要把"哪半颗没到"一起报出来：桥装没装／垫片走的是哪份／宿主答没答／页面渲染了哪几节（⛔ 让下一轮靠猜）
      const diag1 = await page.evaluate(() => ({
        tauri: !!(window).__TAURI__, shim: !!(window).__TAURI__ && String(window.acquireVsCodeApi).indexOf('invoke') >= 0,
        reqs: (window.__vvHost && window.__vvHost.hist.reqs.slice()) || [], unknown: (window.__vvHost && window.__vvHost.hist.unknown.slice()) || [],
        secs: [...document.querySelectorAll('h2.sec')].map((n) => n.textContent),
      }));
      const hrefWant = hrefOf(ENTRY);
      const cardTitle = await page.evaluate((w) => {
        const a = [...document.querySelectorAll('a.card')].find((x) => String(x.getAttribute('href') || '') === w);
        return a ? String(a.querySelector('.t')?.textContent || '').trim() : null;
      }, hrefWant);
      cardTitle
        ? ok('[1] 欢迎格列出工程源码卡（身份＝href 存根带那颗根相对名）', `${hrefWant} → ${cardTitle}`)
        : bad('[1] 欢迎格没把 .v 铺成卡', JSON.stringify({ hrefWant, diag: diag1 }).slice(0, 460));

      // ── [2a] 点那颗卡：R367 壳内流——URL 恒 app.html（反跳页钉）＋画布格在场＋画布 tab 选中 ──
      (await clickCard(page, hrefWant)) || bad('[2a] 那颗卡点不到', hrefWant);
      try {
        // 挂载标记＝R367 的面板盒（CanvasPanel 渲染体），⛔ 再用旧流的 a[href="app.html"]（独立页 HomeLink，
        // 壳内那颗是 button——壳内等它＝把"进了新流"读成"没挂载"）。
        await page.waitForFunction(() => !!document.querySelector('[data-workbench-panel-canvas]'), null, { timeout: 30000 });
      } catch (e) {
        const where = await page.evaluate(() => ({
          href: location.href, root: ((document.querySelector('#root') || {}).textContent || '').slice(0, 160),
          cards: document.querySelectorAll('a.card').length, panels: document.querySelectorAll('[data-workbench-panel-canvas]').length,
        }));
        bad('[2a] 点了卡而画布格没挂出来', JSON.stringify(where).slice(0, 320));
        throw e;
      }
      const sh1 = await shellReadout(page);
      (sh1.path.endsWith('app.html') && !/index\.html/.test(sh1.path) && sh1.canvasPanels === 1 && sh1.activeTab === TAB_ENTRY)
        ? ok('[2a] 点卡不跳页：URL 仍是 app.html，画布格在场，dockview 画布 tab 选中且名字带上那份源', JSON.stringify({ path: sh1.path, activeTab: sh1.activeTab, tabs: sh1.tabs }))
        : bad('[2a] 反跳页钉失守（跳了页／面板缺席／tab 未选中）', JSON.stringify(sh1).slice(0, 320));

      // ── [2b] 画布格内编译真的发生：闭包自取源 → Yosys WASM → digitaljs 电路元素长在格子里 ──
      const c1 = await UI.waitCompiled(page, { minCells: 1 });
      const joint1 = await panelJointCells(page);
      (c1.status === 'compiled' && joint1 >= 1)
        ? ok('[2b] 画布格内编译真的发生（自取源→Yosys WASM→digitaljs 电路元素在格内）', `器件 ${c1.cells} 颗／格内 joint-cell ${joint1} 颗`)
        : bad('[2b] 选了源码而画布格没出图（或图没长在格内）', JSON.stringify({ ...c1, joint1 }));

      const autoConfig = await page.evaluate((doc) => ({
        calls: window.__vvDesk.calls.filter((c) => c.method === 'materializeBindings' && c.args.doc === doc),
      }), ENTRY);
      (autoConfig.calls.length > 0
        && autoConfig.calls.every((c) => c.args.configOnly === true
          && Object.keys(c.args).sort().join(',') === 'configOnly,doc'))
        ? ok('[2c] 编译前只向宿主递 doc/configOnly，自动补入口目录配置且不代传路径或配置值')
        : bad('[2c] 编译自动配置调用形状不对', JSON.stringify(autoConfig).slice(0, 320));

      // ── [3][4] 读的是**假宿主发出去的字节**：闭包跨文件读了哪几颗 ──
      //    R469 重锚：读数＝**闭包集＋部件架名册腿**两半。R4xx 起 mountProjectPartSource
      //    拉工程 .djs 全量建自定义门名册（假宿主无 readSources 批量臂＝逐颗 readSource 兜底）
      //    ——种子里的 parts/demo.djs 必进读数；闭包本体仍⛔ 无同名兜底、只读绑定可达集。
      //    判据保两半：①闭包集全读齐 ②多出的读数全是 .djs（部件架腿，⛔ 多读了别的域文件）。
      const ro1 = await DH.fakeHostReadout(page);
      const wantReads = uniq(Object.keys(FIXTURE));
      const gotReads = uniq(ro1.reads);
      const rosterLegs = gotReads.filter((r) => !wantReads.includes(r));
      (wantReads.every((r) => gotReads.includes(r)) && rosterLegs.every((r) => /\.djs$/i.test(r)))
        ? ok('[3a] 闭包把 5 层依赖全读齐（跨文件、同名多实例只读一次）＋部件架名册腿全为 .djs', `${gotReads.length} 颗（闭包 ${wantReads.length}＋名册 ${rosterLegs.length}）`)
        : bad('[3a] 闭包读的文件集与预期不符', `want=${wantReads.join(',')} got=${gotReads.join(',')}`);
      const strays = ro1.unknown.filter((m) => m === 'listSources' || m === 'readSource');
      strays.length === 0
        ? ok('[3b] 两颗新原语宿主都认得（⛔ 一条落进"不认识的调用"）', `reqs ${ro1.reqs.length} 次`)
        : bad('[3b] 新原语有一颗没人实现', JSON.stringify(strays) + ' / unknown=' + JSON.stringify(ro1.unknown));
      (ro1.problemItems.length === 0 && ro1.problems >= 0)
        ? ok('[3c] 绑定全解到 ⇒ 编译⛔ 被拦（Problems 一条没上）', `problems ${ro1.problemItems.length} 条`)
        : bad('[3c] 全绑定的夹具却被拦下', JSON.stringify(ro1.problemItems).slice(0, 240));
      const chip = await page.evaluate(() => (document.querySelector('[data-testid="source-name"]') || {}).textContent || '');
      chip.trim() === ENTRY
        ? ok('[4] 屏幕上说得出这张图来自哪颗文件', chip.trim())
        : bad('[4] 源名 chip 没上屏或字不对', JSON.stringify(chip));

      // ── [5] 就地「重新编译」：桌面壳⛔ 有宿主推单，这颗按钮是用户改完源码的唯一重编入口 ──
      let c2 = { status: 'no-button', cells: -1 };
      const hasBtn = await page.evaluate(() => !!document.querySelector('[data-testid="source-recompile"]'));
      if (!hasBtn) bad('[5] 桌面支路没给就地重编按钮（只能刷新/重开＝把程序的活推给用户）', '按钮缺席');
      else {
        // ⚠ 判据⛔ 停在"画布上还有图"：那一叠图是上一轮留下的，按下去什么都没发生也照样绿（名册 480 那一族）。
        // 钉的是**这一按真的重新读了一遍**：宿主侧 reads 至少再多出闭包那一轮的文件数。
        const before = ro1.reads.length;
        await page.click('[data-testid="source-recompile"]');
        let rounds = -1;
        for (let i = 0; i < 60; i++) {
          const r = await DH.fakeHostReadout(page);
          rounds = r.reads.length - before;
          if (rounds >= Object.keys(FIXTURE).length) break;
          await sleep(500);
        }
        c2 = await UI.waitCompiled(page, { minCells: 1 });
        const ro2 = await DH.fakeHostReadout(page);
        (rounds >= Object.keys(FIXTURE).length && c2.status === 'compiled' && ro2.reads.length > before)
          ? ok('[5] 「重新编译」点得响：这一按重新读了整轮闭包并仍出图', `新增 reads ${rounds} 颗 / 器件 ${c2.cells} 颗`)
          : bad('[5] 按了重新编译而宿主那边没多出新一轮读', JSON.stringify({ rounds, reads: ro2.reads.length, before, status: c2.status, cells: c2.cells }));
      }

      // ── [6] 成对判据：同一批源，老那条"宿主推单"的路与新路逐颗相等 ──
      //    R368 收紧：先等成功那发的 publishProblems([]) 落账（这一轮真收口），⛔ 让 waitCompiled
      //    在重挂窗口期拿上一轮的旧图充数（两轮颗数本来就相等＝那格会假绿）。
      const pushed = { files: Object.entries(FIXTURE).map(([rel, name]) => ({ name: rel, content: rd(name) })), topModule: 'alu_top', entryName: ENTRY };
      const beforePush = (await DH.fakeHostReadout(page)).problems;
      // R461 稳定化（非锚病）：R438 编译 worker 化后「一次一枪」在飞锁（CompileBusy，verilogWorkerClient）
      // 的释放晚于 paper 铺出——[5] 的 waitCompiled 拿旧图就能提前返回，紧随其后的 push 撞锁被拒
      // （busy 句上屏＝推单没进，基线两遍同因红实锤）。闸术侧有界重推：busy 句在屏才重推（帽 6 发、
      // 间隔 1.2s）到推单真进（面板内出图）为止——重推＝用户看到 busy 再点一下的等价物；非 busy 的
      // 失败脸⛔ 重推（让判据诚实红）。产品合并层放行位置在 src/**，闸门⛔ 越界。
      let c3 = null, pairJoint = 0;
      for (let i = 0; i < 6 && pairJoint < 1; i++) {
        await UI.pushCompile(page, pushed);
        await page.waitForFunction((b) => window.__vvHost.hist.problems.length > b, beforePush, { timeout: 60000 }).catch(() => { });
        // 推单真进（busy 句不在屏）＝编译开始——等面板真出图才算这一发收口（编译秒级，60s 帽）；
        // busy 句在屏＝撞锁——出去睡 1.2s 重推。
        const dl6 = Date.now() + 60000;
        for (;;) {
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          c3 = await UI.canvasReadout(page);
          pairJoint = await panelJointCells(page);
          if (pairJoint >= 1 || Date.now() > dl6) break;
          if (/已有编译在飞/.test(c3.notice || '')) break;
          await sleep(700);
        }
        if (pairJoint < 1 && !/已有编译在飞/.test(c3.notice || '')) break;   // 非 busy 的失败脸⛔ 重推（判据诚实红）
        if (pairJoint < 1) await sleep(1200);
      }
      (c3.cells === c2.cells && pairJoint >= 1)
        ? ok('[6] 两条入口给的电路逐颗相等（新路⛔ 少带一颗文件/一段正文）', `两条都是 ${c3.cells} 颗`)
        : bad('[6] 自取源那条路与宿主推单那条路出的图不等', JSON.stringify({ self: c2.cells, push: c3.cells, joint: pairJoint, notice: c3.notice.slice(0, 80) }));

      // ── [7] 反向臂：绑定表空 ⇒ 同一条新路必须拦下并说清缺哪颗（壳内 retarget 到坏源那颗卡）──
      const negHref = hrefOf('examples/top_neg.v');
      if (!(await gotoWelcomeAndClick(page, negHref, '[7]'))) throw new Error('[7] 前置失败');
      // 那句话**上屏**（新 instance 的提示条）＋**上送宿主**（publishProblems）＋格内真清台（⛔ 旧图 DOM 残留）。
      let negNotice = '', negFirst = '', negJoint = -1, negOK = false;
      for (let i = 0; i < 40 && !negOK; i++) {
        negNotice = await page.evaluate(() => ((document.querySelector('[data-canvas-notice]') || {}).textContent || '').trim());
        const roNeg = await DH.fakeHostReadout(page);
        negFirst = (roNeg.problemItems.find((p) => /BINDING_MISSING/.test(p.message || '')) || {}).message || '';
        negJoint = await panelJointCells(page);
        negOK = /BINDING_MISSING/.test(negNotice) && /sub_module/.test(negFirst) && negJoint === 0;
        if (!negOK) await sleep(500);
      }
      negOK
        ? ok('[7] 未录入绑定 ⇒ 新路同老路一样拦下（画布格清台 + 那句话同时上送与上屏）', `${negFirst.slice(0, 60)} / 屏上：${negNotice.slice(0, 60)}`)
        : bad('[7] 缺绑定的夹具没被拦下，或那句话没上屏/旧图残留', JSON.stringify({ negJoint, notice: negNotice.slice(0, 120), first: negFirst.slice(0, 100) }).slice(0, 300));

      // ── [7b] R368 新格：点回好源卡 ⇒ 同一面板换源重挂（retarget 正面演一遍；[20] 的自取源目标也就位）──
      if (!(await gotoWelcomeAndClick(page, hrefWant, '[7b]'))) throw new Error('[7b] 前置失败');
      const back = await waitRetargetCompiled(page, ENTRY);
      const sh7b = await shellReadout(page);
      const cBack = await UI.canvasReadout(page);
      (back.chip === ENTRY && back.joint >= 1 && sh7b.canvasPanels === 1 && sh7b.activeTab === TAB_ENTRY && cBack.cells === c2.cells)
        ? ok('[7b] 点回源码卡＝同一画布面板换源重挂（单实例 retarget，新电路颗数与首编一致）', `器件 ${cBack.cells} 颗／面板 ${sh7b.canvasPanels} 颗／tab ${sh7b.activeTab}`)
        : bad('[7b] 换源重挂没走 retarget（面板重开/新电路没出/tab 没换）', JSON.stringify({ back, sh7b, cells: cBack.cells, want: c2.cells }).slice(0, 340));

      // ── [15] 持久诊断：提示消失后两条完整诊断仍在，真实行号/无行号分开且正文不执行 HTML ──
      const messages = ['[BINDING_MISSING] ' + 'long-detail '.repeat(80) + '<img src=x onerror="window.__diagInjected=true">', 'second-file-error'];
      await UI.pushCompile(page, { ...pushed, bindingErrors: messages, bindingAnchors: [{ file: ENTRY, line: 17 }, { file: 'examples/alu_core.v', line: null }] });
      await page.waitForFunction(() => document.querySelectorAll('[data-compile-problem]').length === 2, null, { timeout: 30000 });
      await page.waitForFunction(() => !document.querySelector('[data-canvas-notice]'), null, { timeout: 10000 });
      const diagnostic = await page.evaluate(() => ({
        open: document.querySelector('[data-compile-diagnostics]').open,
        rows: [...document.querySelectorAll('[data-compile-problem] > div')].map((e) => e.textContent),
        anchors: [...document.querySelectorAll('[data-compile-problem] > code')].map((e) => e.textContent),
        counts: document.querySelector('[data-compile-diagnostics] [role="status"]').textContent,
        injected: !!window.__diagInjected || !!document.querySelector('[data-compile-diagnostics] img'),
      }));
      (diagnostic.open && diagnostic.counts === '错误 2 · 警告 0' && JSON.stringify(diagnostic.rows) === JSON.stringify(messages)
        && JSON.stringify(diagnostic.anchors) === JSON.stringify([ENTRY + ':17', 'examples/alu_core.v']) && !diagnostic.injected)
        ? ok('[15] 提示消失后两条完整诊断仍在，真实行号/无行号分开且正文不执行 HTML')
        : bad('[15] 持久诊断内容或锚点不对', JSON.stringify(diagnostic).slice(0, 400));

      // ── [16] 键盘折叠/展开可用，800×600 时诊断区在编辑区里、不压底面板与状态栏、与重编钮互不遮挡 ──
      //    （R368 改锚：旧流比的是独立页的 app.html 链接/[data-vv-status] 角标；壳内流的邻居＝
      //    编辑区容器与壳状态栏——面板盒 overflow:hidden，压线/出界都会在这一格现形。
      //    R461 重锚：R454 五视图后编辑区（.ide-editor-host）变纵向 flex 列——上半 dockview 编辑区
      //    ＋下半底面板（data-workbench-panel-area，首用收起、本格测量前显式点开）——状态栏顶判据之上再钉
      //    **底面板顶**：诊断区若侵入底面板区域，旧的"不压状态栏"判据看不见（中间隔着面板）。）
      const summary = page.locator('[data-compile-diagnostics] > summary');
      if (!(await page.locator('[data-workbench-panel-area]').count())) await page.click('[data-workbench-toggle-panel]');
      await page.waitForSelector('[data-workbench-panel-area]');
      await summary.focus();
      await summary.press('Enter');
      await page.waitForFunction(() => !document.querySelector('[data-compile-diagnostics]').open);
      await summary.press('Enter');
      await page.waitForFunction(() => document.querySelector('[data-compile-diagnostics]').open);
      await page.setViewportSize({ width: 800, height: 600 });
      // ⚠ resize 后⛔ 立刻量：壳的 CSS 区（状态栏/编辑区容器）当帧就位，而 dockview 的面板重排走
      //   ResizeObserver（异步）——第三跑就是新旧坐标混着量的（panel.t=629 在 600 高的窗里）。
      //   等面板矩形连读两次不变（画面停稳）再判，⛔ 固定睡眠赌时序。
      const measureFit = () => page.evaluate(() => {
        const g = (sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect() : null; };
        const panel = g('[data-compile-diagnostics]'), editor = g('[data-workbench-editor]'), sb = g('[data-workbench-statusbar]');
        const paEl = document.querySelector('[data-workbench-panel-area]');
        const paTop = paEl ? Math.round(paEl.getBoundingClientRect().top) : null;
        const retry = g('[data-testid="source-recompile"]');
        return {
          panel: panel && { l: Math.round(panel.left), r: Math.round(panel.right), t: Math.round(panel.top), b: Math.round(panel.bottom) },
          editor: editor && { l: Math.round(editor.left), r: Math.round(editor.right) },
          sbTop: sb ? Math.round(sb.top) : null,
          paTop,
          // R461：panel.b 同款假阳性坑（R392 retry 改判先例）——诊断区在 overflow:hidden 的画布格
          // 容器内，窄窗下布局 rect 越过底面板顶＝视觉上早被裁掉。量可视底：panel rect 与其第一个
          // overflow hidden 祖先取交，裁掉的⛔ 算越界。⚠ 必须从**元素**（querySelector）起走
          // parentElement 链——g() 返回的是 DOMRect（R394 破案笔：死码就是这么写的）。
          panelVisBottom: (() => { const el = document.querySelector('[data-compile-diagnostics]'); if (!el) return null; const rr = el.getBoundingClientRect(); let b = rr.bottom; let a = el.parentElement; while (a && a !== document.body) { const st = getComputedStyle(a); if (st.overflow === 'hidden' || st.overflowY === 'hidden') { const cr = a.getBoundingClientRect(); if (cr.bottom < b) b = cr.bottom; break; } a = a.parentElement; } return Math.round(b); })(),
          // R392 深自检改判：retry 按钮在 overflow:hidden 的画布容器内会被**视觉裁切**——布局 rect
          // （getBoundingClientRect 不理裁切）在窄面板下越界＝假阳性（[16] 三连误报的根因）。
          // 量可视区：retry rect 与其裁切祖先（第一个 overflow hidden 祖先）取交，裁掉的⛔ 算 overlap。
          // R394 破案补笔：上方 g() 返回的是 DOMRect 不是元素——旧写法 retry.parentElement＝undefined，
          // 裁切游标从未起步、量的一直是裸 rect 底（[16] 挂的一整轮全是这个死码在报假案）。
          // 必须从**元素**（querySelector）起走 parentElement 链，裁切逻辑才真生效。
          retryBottom: (() => { const el = document.querySelector('[data-testid="source-recompile"]'); if (!el) return null; const rr = el.getBoundingClientRect(); let b = rr.bottom; let a = el.parentElement; while (a && a !== document.body) { const st = getComputedStyle(a); if (st.overflow === 'hidden' || st.overflowY === 'hidden') { const cr = a.getBoundingClientRect(); if (cr.bottom < b) b = cr.bottom; break; } a = a.parentElement; } return Math.round(b); })(),
          scrollW: document.documentElement.scrollWidth, iw: innerWidth, ih: innerHeight,
          aux: (() => { const e = document.querySelector('[data-workbench-ai]'); return e ? { l: Math.round(e.getBoundingClientRect().left), r: Math.round(e.getBoundingClientRect().right), vis: !!e.offsetParent } : null; })(),
          tabs: [...document.querySelectorAll('.dv-tab')].map((e) => e.textContent.trim().slice(0, 14)),
          views: [...document.querySelectorAll('.dv-content > *')].map((e) => { const b = e.getBoundingClientRect(); return [e.className.slice(0, 22), Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }),
        };
      });
      let fit = await measureFit(), prev = JSON.stringify(fit);
      for (let i = 0; i < 24; i++) {
        await sleep(250);
        fit = await measureFit();
        const key = JSON.stringify(fit);
        if (key === prev) break;
        prev = key;
      }
      const fitOk = !!fit.panel && !!fit.editor && fit.sbTop !== null
        && fit.panel.l >= fit.editor.l - 1 && fit.panel.r <= fit.editor.r + 1 && fit.panel.b <= fit.sbTop + 1
        && fit.paTop !== null && fit.panelVisBottom <= fit.paTop + 1
        && (fit.retryBottom === null || fit.retryBottom <= fit.panel.t + 1) && fit.scrollW <= fit.iw;
      fitOk ? ok('[16] 键盘折叠/展开可用，800×600 时诊断区住在编辑区里、不压底面板与壳状态栏、与重编钮互不遮挡') : bad('[16] 壳内最小窗口布局发生遮挡/出界', JSON.stringify(fit));
      await page.setViewportSize({ width: 1440, height: 900 });

      // ── [17] 七文件工程的端口预检错误及完整日志上屏 ──
      const portFiles = pushed.files.map((file) => file.name === ENTRY ? { ...file, content: file.content.replace('.op_a(op_a)', '.missing_port(op_a)') } : file);
      if (portFiles[0].content === pushed.files[0].content) throw new Error('invalid-port fixture did not change');
      await UI.pushCompile(page, { ...pushed, files: portFiles });
      await page.waitForFunction(() => /missing_port/.test(document.querySelector('[data-compile-problem]')?.textContent || ''), null, { timeout: 60000 });
      await page.locator('[data-compile-log] > summary').click();
      const portLog = await page.locator('[data-compile-log] pre').textContent();
      /Module Interface Validation Errors/.test(portLog) && /missing_port/.test(portLog)
        ? ok('[17] 七文件工程的端口预检错误及完整日志上屏') : bad('[17] 预检日志缺失', portLog.slice(0, 200));

      // ── [18] 真 Yosys 语法错误有持久问题与可展开的原始日志 ──
      const syntaxFiles = pushed.files.map((file) => file.name === ENTRY ? { ...file, content: file.content.replace('endmodule', 'assign broken = ;\nendmodule') } : file);
      if (syntaxFiles[0].content === pushed.files[0].content) throw new Error('syntax fixture did not change');
      const publicationsBeforeSyntax = (await DH.fakeHostReadout(page)).problems;
      await UI.pushCompile(page, { ...pushed, files: syntaxFiles });
      await page.waitForFunction((before) => window.__vvHost.hist.problems.length > before, publicationsBeforeSyntax, { timeout: 60000 });
      if (!(await page.locator('[data-compile-log]').evaluate((element) => element.open))) await page.locator('[data-compile-log] > summary').click();
      const syntax = await page.evaluate(() => ({
        rows: [...document.querySelectorAll('[data-compile-problem]')].map((e) => e.textContent),
        visibleLog: document.querySelector('[data-compile-log]').open,
        log: document.querySelector('[data-compile-log] pre').textContent,
      }));
      syntax.rows.length > 0 && syntax.visibleLog && /syntax error/i.test(syntax.log)
        ? ok('[18] 真 Yosys 语法错误有持久问题与可展开的原始日志') : bad('[18] Yosys 错误出口缺失', JSON.stringify(syntax).slice(0, 300));

      // ── [19] 诊断区英文标签与计数已翻译 ──
      await page.evaluate(async () => { (await import('/src/i18n/index.ts')).setLocaleForTest('en'); });
      await UI.pushCompile(page, { ...pushed, bindingErrors: ['English diagnostic'], bindingAnchors: [{ file: ENTRY, line: null }] });
      await page.waitForFunction(() => /Errors 1 · Warnings 0/.test(document.querySelector('[data-compile-diagnostics]')?.textContent || ''), null, { timeout: 60000 });
      const english = await page.locator('[data-compile-diagnostics]').textContent();
      /Compile diagnostics/.test(english) && /Compile log/.test(english) && !/[\u3400-\u9fff]/.test(english)
        ? ok('[19] 诊断区英文标签与计数已翻译') : bad('[19] 英文诊断仍夹中文', english.slice(0, 240));
      await page.evaluate(async () => { (await import('/src/i18n/index.ts')).setLocaleForTest('zh-CN'); });

      // ── [20] 失败态重编按钮重读真实闭包，出图后旧问题和旧日志清空 ──
      //    （selfSrc＝[7b] retarget 回的 ENTRY：那颗按钮编的是自取源这条路，⛔ 是推单。）
      const beforeRecovery = await DH.fakeHostReadout(page);
      await page.click('[data-testid="source-recompile"]');
      await page.waitForFunction((before) => window.__vvHost.hist.problems.length > before, beforeRecovery.problems, { timeout: 60000 });
      await page.waitForFunction(() => document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length > 0, null, { timeout: 30000 });
      const recovered = await UI.canvasReadout(page);
      const recoveredHost = await DH.fakeHostReadout(page);
      const latestProblems = await page.evaluate(() => window.__vvHost.hist.problems.at(-1));
      const recoveredCount = await page.locator('[data-compile-diagnostics] [role="status"]').textContent();
      const recoveredLog = await page.locator('[data-compile-log] pre').textContent();
      const recoveredJoint = await panelJointCells(page);
      recovered.cells === c2.cells && recoveredJoint >= 1 && recoveredHost.reads.length >= beforeRecovery.reads.length + Object.keys(FIXTURE).length
        && latestProblems.length === 0 && recoveredCount === '错误 0 · 警告 0'
        && (await page.locator('[data-compile-problem]').count()) === 0 && !/English diagnostic|syntax error/i.test(recoveredLog)
        ? ok('[20] 失败态重编按钮重读真实闭包，出图后旧问题和旧日志清空') : bad('[20] 错误恢复没有替换旧状态', JSON.stringify({ recovered, recoveredJoint, latestProblems, recoveredCount, recoveredLog: recoveredLog.slice(0, 120) }));

      // ── [26] R368 新格：侧栏点文档 ⇒ 壳内文档格（DocApp 整颗挂载），画布格并存且状态保留 ──
      //    ⚠ 顺序在 [25] 前：此刻画布 tab 名仍＝ENTRY（源码格还没开过、无同名 tab）⇒ 点回去那半颗锚唯一。
      //    ⚠ dockview 把**非激活**面板的 DOM 从文档里摘下（组件仍挂着、状态保留）⇒「并存」的判据＝
      //      tab 清单颗数＋点回去后面板盒复现＋chip 仍是 ENTRY，⛔ 用 querySelector 数两种面板盒。
      //    （侧栏长在 dockview 外面＝任何激活 tab 下都够得着，⛔ 先绕回欢迎格再点树。
      //    R461 重锚：R454 五视图后 doc 节升为活动栏独立档——先切「沙盒文档」档再点树。）
      if (!(await openSideView(page, 'doc'))) { bad('[26] 前置', '切沙盒文档档没成（活动栏钮/树锚变了？）'); throw new Error('[26] 前置失败'); }
      if (!(await clickSideNode(page, 'doc', 'parts/demo.djs'))) { bad('[26] 侧栏文档节点点不到（树形状变了）', 'parts/demo.djs'); throw new Error('[26] 前置失败'); }
      await page.waitForFunction(() => {
        const p = document.querySelector('[data-workbench-panel-doc]');
        return !!p && (!!p.querySelector('[data-sandbox-sidebar]') || !!p.querySelector('[data-sandbox-wrapper]'));
      }, null, { timeout: 30000 });
      const shD = await shellReadout(page);
      const roD = await DH.fakeHostReadout(page);
      const docHalf = shD.docPanels === 1 && shD.tabs.some((t) => t === 'demo.djs')   // B56：tab 名＝基名
        && roD.reqs.includes('openDoc') && roD.reqs.includes('listDocs');
      // 回画布格：面板盒复现＋chip 仍是 ENTRY＝文档格没把画布格拆掉（两格并存、各自状态保留）
      (await clickTab(page, TAB_ENTRY)) || (() => { bad('[26] 画布 tab 点不回去', ENTRY); throw new Error('[26] 前置失败'); })();
      await page.waitForFunction(() => !!document.querySelector('[data-workbench-panel-canvas]'), null, { timeout: 15000 });
      const shD2 = await shellReadout(page);
      const chipD2 = await page.evaluate(() => ((document.querySelector('[data-testid="source-name"]') || {}).textContent || '').trim());
      (docHalf && shD2.canvasPanels === 1 && chipD2 === ENTRY && shD2.tabs.length === 3 && shD2.path.endsWith('app.html'))
        ? ok('[26] 侧栏点文档 ⇒ 文档格在场（DocApp 真挂载·openDoc 假回包装上了），画布格并存且状态保留', `tabs=${JSON.stringify(shD2.tabs)}／回画布 chip=${chipD2}`)
        : bad('[26] 文档格没挂出（或挤掉了画布格/宿主回包没被吃/状态没留住）', JSON.stringify({ shD, shD2, chipD2, openDoc: roD.reqs.includes('openDoc'), listDocs: roD.reqs.includes('listDocs') }).slice(0, 380));

      // ── [25] R368 新格：源码格（Monaco）工具条「编译并查看电路」⇒ 换源重挂（同一面板 id、新电路）──
      //    （侧栏长在 dockview 外面＝画布格激活态下直接点树，⛔ 绕欢迎格。
      //    R461 重锚：[26] 已切 doc 档——src 节先切回「编译源码」档再点树。）
      if (!(await openSideView(page, 'src'))) { bad('[25] 前置', '切编译源码档没成（活动栏钮/树锚变了？）'); throw new Error('[25] 前置失败'); }
      if (!(await clickSideNode(page, 'src', 'examples/multiplier.v'))) { bad('[25] 侧栏源码节点点不到（树形状变了）', 'examples/multiplier.v'); throw new Error('[25] 前置失败'); }
      await page.waitForFunction(() => !!document.querySelector('[data-workbench-source]'), null, { timeout: 15000 });
      // Monaco 本体真挂出来（R364 教训：dev 转译慢，等确定性锚 ⛔ 睡赌时序）＝源码格真的装上了那份源
      await page.waitForSelector('[data-workbench-source] .monaco-editor', { timeout: 60000 });
      await page.click('.vv-source-act');   // 「编译并查看电路」：ideBus 事件 → 画布格 retarget
      const mult = await waitRetargetCompiled(page, 'examples/multiplier.v');
      const shM = await shellReadout(page);
      const cM = await UI.canvasReadout(page);
      const logM = await page.evaluate(() => (document.querySelector('[data-compile-log] pre') || {}).textContent || '');
      (mult.chip === 'examples/multiplier.v' && mult.joint >= 1 && shM.canvasPanels === 1 && shM.activeTab === 'multiplier.v'   // B56：tab＝基名
        && cM.cells >= 1 && /Compiling 'multiplier'/.test(logM))
        ? ok('[25] 源码格「编译并查看电路」⇒ 同一面板换源重挂：新电路出图，tab/chip/编译日志三处都换了主人', `器件 ${cM.cells} 颗／tab ${shM.activeTab}`)
        : bad('[25] 换源重挂没发生（面板数/新电路/tab/chip/日志缺一）', JSON.stringify({ mult, shM, cells: cM.cells, logHead: logM.slice(0, 100) }).slice(0, 380));

      // ── [22] 有名网多驱动仍出图，警告逐条显示且不冒充编译失败（画布格此刻在激活态＝DOM 在文档里）──
      const beforeWarning = (await DH.fakeHostReadout(page)).problems;
      await UI.pushCompile(page, { files: [{ name: 'r56_conflict_named.v', content: rd('r56_conflict_named.v') }], topModule: 'r56_conflict_named', entryName: 'r56_conflict_named.v' });
      await page.waitForFunction((before) => window.__vvHost.hist.problems.length > before, beforeWarning, { timeout: 60000 });
      await page.waitForFunction(() => document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length > 0, null, { timeout: 30000 });
      await page.waitForFunction(() => {
        const latest = window.__vvHost.hist.problems.at(-1) || [];
        const rows = [...document.querySelectorAll('[data-compile-problem] > div')];
        return latest.length > 0 && latest.every((p) => p.severity === 'warning')
          && rows.length === latest.length
          && rows.every((row, i) => row.textContent === latest[i]?.message)
          && document.querySelectorAll('[data-workbench-panel-canvas] .joint-cell').length > 0
          && document.querySelector('[data-compile-diagnostics]')?.open === true
          && document.querySelector('[data-compile-diagnostics] [role="status"]')?.textContent === `错误 0 · 警告 ${latest.length}`;
      }, null, { timeout: 30000 });
      const warning = await page.evaluate(() => ({
        latest: window.__vvHost.hist.problems.at(-1),
        rows: [...document.querySelectorAll('[data-compile-problem] > div')].map((e) => e.textContent),
        count: ((document.querySelector('[data-compile-diagnostics] [role="status"]') || {}).textContent || null),
        open: !!document.querySelector('[data-compile-diagnostics]') && document.querySelector('[data-compile-diagnostics]').open,
      }));
      const warningJoint = await panelJointCells(page);
      const warningDebug = {
        open: warning.open,
        count: warning.count,
        latestCount: warning.latest.length,
        allWarnings: warning.latest.every((p) => p.severity === 'warning'),
        rowCount: warning.rows.length,
        firstDiff: warning.rows.findIndex((row, i) => row !== warning.latest[i]?.message),
        rowShapes: warning.rows.map((row) => ({ len: row.length, head: row.slice(0, 48), tail: row.slice(-48) })),
        warningJoint,
      };
      warning.latest.length > 0 && warning.latest.every((p) => p.severity === 'warning') && warning.open
        && JSON.stringify(warning.rows) === JSON.stringify(warning.latest.map((p) => p.message))
        && warning.count === `错误 0 · 警告 ${warning.latest.length}` && warningJoint > 0
        ? ok('[22] 有名网多驱动仍出图，警告逐条显示且不冒充编译失败') : bad('[22] 警告展示不对', JSON.stringify(warningDebug).slice(0, 900));

      // ── [21] R344/R367：扩展壳（独立画布页、无 __TAURI__）继续上送原生 Problems，不叠加桌面诊断区 ──
      const pageVs = await browser.newPage();
      wire(pageVs, 'vs', perr, net);
      await DH.installFakeHost(pageVs, { seedId: 'r200-vscode-' + Date.now(), files: seedFiles(), bindings: BINDINGS });
      await UI.boot(pageVs, CANVAS_URL, { marker: 'button[data-testid="settings-entry"]' });
      await UI.pushCompile(pageVs, { ...pushed, bindingErrors: ['vscode-error'] });
      await pageVs.waitForFunction(() => window.__vvHost.hist.problems.some((items) => items.some((item) => item.message === 'vscode-error')), null, { timeout: 30000 });
      (await pageVs.locator('[data-compile-diagnostics]').count()) === 0
        ? ok('[21] VS Code 继续上送原生 Problems，不叠加桌面诊断区') : bad('[21] 桌面诊断区侵入扩展壳');
      await pageVs.close();

      // ── [23] 编译前绑定查询被拒后全文仍在，且保留就地重编入口（壳内第二窗：点卡进格）──
      const pageBridge = await browser.newPage({ viewport: { width: 800, height: 600 } });
      wire(pageBridge, 'bridge', perr, net);
      const bridgeError = '[API_FORBIDDEN] getAllBindings ' + 'full-bridge-detail '.repeat(40);
      await DH.installFakeHost(pageBridge, { seedId: 'r200-bridge-' + Date.now(), tauri: true, files: seedFiles(), failBindings: bridgeError });
      await UI.boot(pageBridge, APP_URL, { marker: 'a.card' });
      await clickCard(pageBridge, hrefWant);
      await pageBridge.waitForFunction(() => !!document.querySelector('[data-workbench-panel-canvas]'), null, { timeout: 30000 });
      await pageBridge.waitForFunction(() => !!document.querySelector('[data-canvas-notice]'), null, { timeout: 30000 });
      await pageBridge.waitForFunction(() => !document.querySelector('[data-canvas-notice]'), null, { timeout: 10000 });
      const bridgeDiagnostic = await pageBridge.locator('[data-compile-diagnostics]').textContent({ timeout: 3000 }).catch(() => '');
      bridgeDiagnostic.includes(bridgeError) && (await pageBridge.locator('[data-testid="source-recompile"]').isVisible())
        ? ok('[23] 编译前绑定查询被拒后全文仍在，且保留就地重编入口') : bad('[23] 编译前桥错误仍只活在短提示', bridgeDiagnostic.slice(0, 200));
      await pageBridge.close();

      // ── [9] R167a：列清单被宿主拒了 ⇒ 屏幕上要说"没读出来"，⛔ 念成"工程里没有 .v" ──
      // 这两句话是**不同的事实**：一句让用户去找文件（他没做错什么），一句让他去看桥/盘。
      const pageH = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageH, 'pH', perr, net);
      await DH.installFakeHost(pageH, {
        seedId: 'r167afail' + Date.now(), tauri: true,
        files: { 'examples/top_x.v': rd('test_top.v') },
        failSources: '[API_HANDLER_ERROR] listSources 扫不动：模拟盘错',
        failDocs: '[API_HANDLER_ERROR] listDocs 扫不动：模拟盘错',
      });
      await UI.boot(pageH, APP_URL, { marker: 'a.card' });
      const homeTxt = await pageH.evaluate(() => {
        const one = (sel) => (document.querySelector(sel) || {}).textContent || '';
        return { srcErr: one('[data-home-list-error]'), emptySaid: /还没有 Verilog 源码/.test(document.body.textContent || '') };
      });
      (/listSources/.test(homeTxt.srcErr) && !homeTxt.emptySaid)
        ? ok('[9] 清单读不出来时屏幕上说的是这句话（⛔ 顶成"工程里没有源码"）', homeTxt.srcErr.slice(0, 70))
        : bad('[9] 列清单失败被念成"没有文件"或那句话没上屏', JSON.stringify(homeTxt).slice(0, 300));
      await pageH.close();

      // ── [10] R167a：openDoc 被宿主拒 ⇒ 壳内文档格的错误脸把真话说出来，且出得去 ──
      // 桌面壳只有一扇窗：吞掉这一发就是把用户关在一颗永远转圈的"正在载入"里（⛔ 让他 F5）。
      // R368 改锚：doc.html?open= 独立页的 [data-doc-open-error] → 壳内 DocPanel 的
      // [data-workbench-panel-doc-error]；出路从「‹ 首页」跳页改成欢迎 tab 还在＋HomeLink 钮（壳内发事件）。
      const pageD = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageD, 'pD', perr, net);
      await DH.installFakeHost(pageD, {
        seedId: 'r167adoc' + Date.now(), tauri: true,
        files: { 'sub/alive.djs': '{"cells":[]}' },   // ⛔ 预置 docName：宿主此刻没开着任何档（照 Rust 的 `open_doc=None`）
        failOpen: '[API_NOT_FOUND] 文档不存在: sub/alive.djs（模拟：那颗档不在盘上）',
      });
      await UI.boot(pageD, APP_URL, { marker: 'a.card' });
      (await clickCard(pageD, docHrefOf('sub/alive.djs'))) || bad('[10] 文档卡点不到', docHrefOf('sub/alive.djs'));
      await pageD.waitForFunction(() => !!document.querySelector('[data-workbench-panel-doc-error]'), null, { timeout: 20000 }).catch(() => { });
      const docErr = await pageD.evaluate(() => ((document.querySelector('[data-workbench-panel-doc-error]') || {}).textContent || '').trim());
      const shDoc = await shellReadout(pageD);
      const homeLinkExit = await pageD.evaluate(() => !!document.querySelector('[data-testid="home-link-exit"]'));
      (/文档不存在/.test(docErr) && shDoc.path.endsWith('app.html') && (shDoc.tabs.some((t) => t.includes('欢迎')) || homeLinkExit))
        ? ok('[10] 开档被拒那句话上屏（文档格错误脸），URL 不跳页且出路在场', `${docErr.slice(0, 60)} / tabs=${JSON.stringify(shDoc.tabs)}`)
        : bad('[10] 开档失败没上屏或没有出路（或跳了页）', JSON.stringify({ docErr: docErr.slice(0, 120), shDoc, homeLinkExit }).slice(0, 320));
      await pageD.close();

      // ── [11] R172：工程里 15 份文档 ⇒ 首页画 12 张卡**并说得出"共 15 份"**，点一下才全出来 ──
      const pageM = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageM, 'pM', perr, net);
      const manyDocs = {};
      for (let i = 0; i < 15; i++) manyDocs[`p/part${i}.djs`] = '{"cells":[]}';
      await DH.installFakeHost(pageM, { seedId: 'r172many' + Date.now(), tauri: true, files: manyDocs });
      await UI.boot(pageM, APP_URL, { marker: 'a.card' });
      const DOC_CARD = 'a.card[href*="open="]';   // 只数"工程文档"那一节：首页另有两张静态卡也带 `a.card`（第一跑数进来了⇒14/17）
      const before11 = await pageM.evaluate((sel) => ({
        cards: document.querySelectorAll(sel).length,
        count: (document.querySelector('[data-home-count]') || {}).textContent || '',
        moreBtn: !!document.querySelector('[data-home-more] button'),
      }), DOC_CARD);
      const after11 = before11.moreBtn
        ? await pageM.evaluate((sel) => { document.querySelector('[data-home-more] button').click(); return new Promise((r) => setTimeout(() => r({
            cards: document.querySelectorAll(sel).length,
            count: (document.querySelector('[data-home-count]') || {}).textContent || '',
            still: !!document.querySelector('[data-home-more]'),
          }), 300)); }, DOC_CARD)
        : { cards: -1, count: '', still: true };
      (before11.cards === 12 && /共 15 份/.test(before11.count) && /这里列出 12 份/.test(before11.count) && after11.cards === 15 && !after11.still)
        ? ok('[11] 15 份文档：首页先列 12 张卡而**颗数说得出**，点「展开其余 3 份」后 15 张全在', `前 ${before11.cards} 张／后 ${after11.cards} 张`)
        : bad('[11] 只显示前 12 份却没说共几份，或那颗展开按钮没把剩下的铺出来', JSON.stringify({ before: before11, after: after11 }).slice(0, 320));
      await pageM.close();

      // ── [12] R172：宿主只读出前 N 份（清单帽）⇒ 屏幕上必须说这一句 ──
      const pageC = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageC, 'pC', perr, net);
      await DH.installFakeHost(pageC, {
        seedId: 'r172cap' + Date.now(), tauri: true, capDocs: 3,
        files: { 'p/a.djs': '{"cells":[]}', 'p/b.djs': '{"cells":[]}', 'p/c.djs': '{"cells":[]}', 'p/d.djs': '{"cells":[]}' },
      });
      await UI.boot(pageC, APP_URL, { marker: 'a.card' });
      const capTxt = await pageC.evaluate((sel) => ({
        cards: document.querySelectorAll(sel).length,
        capSaid: (document.querySelector('[data-home-truncated]') || {}).textContent || '',
        count: (document.querySelector('[data-home-count]') || {}).textContent || '',
      }), 'a.card[href*="open="]');
      (capTxt.cards === 3 && /只读出前 3 份/.test(capTxt.capSaid) && /共 4 份/.test(capTxt.count))
        ? ok('[12] 清单帽咬下去时屏幕上说得出"共 4 份、只读出前 3 份"（⛔ 让用户以为工程里就三颗）', capTxt.capSaid.slice(0, 60))
        : bad('[12] 截断没上屏或那颗数不对', JSON.stringify(capTxt).slice(0, 300));
      await pageC.close();

      // ── [13] R199／#116：桌面首页要说清"这批设置从哪来、哪几颗没认" ──
      const pageCfg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageCfg, 'pCfg', perr, net);
      await DH.installFakeHost(pageCfg, {
        seedId: 'r199cfg' + Date.now(), tauri: true,
        files: { 'examples/top_y.v': rd('test_top.v') },
        config: {
          compile: { noFlatten: false, noOpt: false, autoRecompile: true },
          sandbox: { gridSize: 16, showGrid: true, snapToGrid: true, wireStyle: 'metro', defaultBits: 1, autoStartSim: true, simSpeedMs: 10, foldConstants: true },
          bindings: { policy: 'auto' },
          sourceKind: 'project-file', sourcePath: '.vscode/settings.json', sourceError: null,
          ignored: [{ key: 'sandbox.gridSize', why: 'range' }, { key: 'bindings.gridSise', why: 'unknown' }],
        },
      });
      await UI.boot(pageCfg, APP_URL, { marker: 'a.card' });
      const cfgTxt = await pageCfg.evaluate(() => ({ line: (document.querySelector('[data-home-config]') || {}).textContent || '' }));
      (/\.vscode\/settings\.json/.test(cfgTxt.line) && /2 颗没认/.test(cfgTxt.line) && /sandbox\.gridSize\(range\)/.test(cfgTxt.line))
        ? ok('[13] 设置的出处与"有 2 颗没认（带为什么）"一起上屏（⛔ 让用户以为改了）', cfgTxt.line.slice(0, 96))
        : bad('[13] 首页没说出设置出处或那颗忽略名单', JSON.stringify(cfgTxt).slice(0, 300));
      await pageCfg.close();

      // ── [14] 同一行在"工程里还没有工程配置文件"那一档必须说"用的是默认值" ──
      const pageCfg2 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      wire(pageCfg2, 'pCfg2', perr, net);
      await DH.installFakeHost(pageCfg2, {
        seedId: 'r199cfg2' + Date.now(), tauri: true,
        files: { 'examples/top_z.v': rd('test_top.v') },
        config: {
          compile: { noFlatten: false, noOpt: false, autoRecompile: true },
          sandbox: { gridSize: 16, showGrid: true, snapToGrid: true, wireStyle: 'metro', defaultBits: 1, autoStartSim: true, simSpeedMs: 10, foldConstants: true },
          bindings: { policy: 'auto' },
          sourceKind: 'defaults', sourcePath: null, sourceError: null, ignored: [],
        },
      });
      await UI.boot(pageCfg2, APP_URL, { marker: 'a.card' });
      const cfg2 = await pageCfg2.evaluate(() => ({ line: (document.querySelector('[data-home-config]') || {}).textContent || '' }));
      (/默认值/.test(cfg2.line) && !/没认/.test(cfg2.line) && !perr.some((x) => /pCfg2/.test(x)))
        ? ok('[14] 缺档那一档说得出"这轮用的都是默认值"（与 [13] 两档分得开）', cfg2.line.slice(0, 96))
        : bad('[14] 缺档那一档没上屏，或那句话与"设置来自那份文件"混成一句', JSON.stringify(cfg2).slice(0, 300));
      await pageCfg2.close();

      // ── [24] R297／#195：桌面编译画布那颗「上一版」在场，按下去把那份 .v 退回去**并重新编译一遍** ──
      // 为什么单独一格：写前快照网早就罩在 .v 上（agent 走 `fs.writeTextFile` 覆盖前先留一版），可那张脸
      // 上这颗钮只长在 `.djs` 页＝用户按不到。这张画布的正文由画布**现读**（不像 doc 有宿主重推一份 init），
      // 所以"退回真生效"唯一的可见证据＝盘上正文换了 **且** 画布格里的电路跟着变（＝`onRestored: runSelfCompile`）。
      const pageSnap = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      wire(pageSnap, 'pSnap', perr, net);
      const snapFiles = seedFiles();
      const snapGood = snapFiles[ENTRY];
      const snapBad = snapGood.replace('endmodule', 'assign broken = ;\nendmodule');
      if (snapBad === snapGood) throw new Error('[24] 夹具没改坏：alu_top.v 里找不到那颗 endmodule');
      await DH.installFakeHost(pageSnap, {
        seedId: 'r297snap' + Date.now(), tauri: true, bindings: BINDINGS,
        files: Object.assign({}, snapFiles, {
          [ENTRY]: snapBad,                                              // 此刻盘上这一版＝编译不过
          ['.vv/snapshots/1/' + ENTRY]: snapGood,                        // 第 1 版槽＝被覆盖掉的那一份好源码
          '.vv/snapshots/index.jsonl': JSON.stringify({ seq: 1, at: Date.now(), rel: ENTRY, oldBytes: snapGood.length, newBytes: snapBad.length }) + '\n',
        }),
      });
      await UI.boot(pageSnap, APP_URL, { marker: 'a.card' });
      await clickCard(pageSnap, hrefWant);
      await pageSnap.waitForFunction(() => !!document.querySelector('[data-workbench-panel-canvas]'), null, { timeout: 30000 });
      // 坏这一版要**编完**才算读数（没编完的"画布上没电路"什么都证明不了）：诊断行或提示条，有界等 30 s
      let failedBefore = false;
      try {
        await pageSnap.waitForFunction(() => document.querySelectorAll('[data-compile-problem]').length > 0
          || String((document.querySelector('[data-canvas-notice]') || {}).textContent || '').trim() !== '', null, { timeout: 30000 });
        failedBefore = true;
      } catch { }
      const snapBeforeJoint = await panelJointCells(pageSnap);
      const snapMounted = await pageSnap.evaluate(() => !!document.querySelector('[data-snap-open]'));
      let snapList = { rows: [], btns: 0 }, snapR0 = {}, diskOk = false, snapAfterJoint = -1, snapCells = -1, snapRows2 = [];
      if (snapMounted) {
        await pageSnap.click('[data-snap-open]');
        await pageSnap.waitForFunction(() => !!document.querySelector('[data-snap-row]'), null, { timeout: 15000 });
        snapList = await pageSnap.evaluate(() => ({
          rows: [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')),
          btns: document.querySelectorAll('[data-snap-restore]').length,
        }));
        await pageSnap.click('[data-snap-restore="1"]');
        // ⚠ 这里⛔ 用 `UI.waitCompiled`：那颗桩读全局 __djsDebug——坏这一版从头到尾没挂出过 Canvas，
        //   这颗钩子压根没人设过，读数恒 0；而且等待桩的退出条件里有"屏上有提示条"那一维，
        //   而这一格起手就是靠那条失败提示确认"坏那一版编完了"（名册 1089：等待桩的退出条件⛔ 与被等那一维同形）。
        //   只认格内 joint-cell，自己逐拍问。
        for (let i = 0; i < 60 && snapAfterJoint < 1; i++) {
          await sleep(700);
          snapAfterJoint = await panelJointCells(pageSnap);
        }
        snapCells = (await UI.canvasReadout(pageSnap)).cells;
        const roSnap = await DH.fakeHostReadout(pageSnap);
        snapR0 = (roSnap.restores || [])[0] || {};
        diskOk = roSnap.files && roSnap.files[ENTRY] === snapGood;
        snapRows2 = await pageSnap.evaluate(() => [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')));
      }
      (snapMounted && failedBefore && snapBeforeJoint === 0 && snapList.rows.join() === '1' && snapList.btns === 1
        && snapR0.rel === ENTRY && snapR0.seq === 1 && snapR0.snapshot === 2 && diskOk && snapAfterJoint >= 1 && snapCells >= 1 && snapRows2.length === 2)
        ? ok('[24] 那颗「上一版」在场・按下去真把 .v 退回去，而这一枪自己也留版⇒退完还能再退',
          JSON.stringify({ joint: [snapBeforeJoint, snapAfterJoint], cells: snapCells, restores: [snapR0], rows: snapRows2 }))
        : bad('[24] 桌面画布的「上一版」那一腿下落不对', JSON.stringify({
          snapMounted, failedBefore, joint: [snapBeforeJoint, snapAfterJoint], cells: snapCells,
          list: snapList, snapR0, diskOk, snapRows2,
        }).slice(0, 480));
      await pageSnap.close();

      // 豁免（自带声明的硬规则）：浏览器**隐式**去要 /favicon.ico，dev 服务器上没那颗文件＝404。
      // 桌面壳的窗口图标由 `src-tauri/icons` 定，与这条页面请求无关 ⇒ 只免这一形，其余 4xx/error 照旧红。
      const isImplicitFavicon = (s) => /404[\s\S]*@\/favicon\.ico/.test(s);
      const realErr = perr.filter((s) => !isImplicitFavicon(s));
      const exempt = perr.length - realErr.length;
      realErr.length === 0 && net.length === 0
        ? ok('[8] 全程无 pageerror、无 4xx/5xx 资源', `真错 0 条（豁免隐式 favicon 请求 ${exempt} 条）`)
        : bad('[8] 屏幕之外还有东西坏了', JSON.stringify({ perr: realErr.slice(0, 4), http: net.slice(0, 6) }).slice(0, 460));
    }
  } catch (e) {
    // 炸也要把屏幕上当前的话带回来：⛔ 只报"闸门自身炸"（那一族＝红名对了、归责错了）
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 320) + ' | http=' + JSON.stringify(net).slice(0, 240));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  if (fatal) bad('[前提] ' + fatal);
  console.log(`\n== r164-desktop-compile: PASS ${pass} / FAIL ${fail} ==`);
  process.exit(fail ? 1 : 0);
})();
