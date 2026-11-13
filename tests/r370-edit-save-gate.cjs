// R370 新增闸门：**源码写链**（审查 P0-2「IDE 连 Ctrl+S 都没有」的正主修复）在浏览器里用假宿主跑通。
// 正主＝src/app/IdeShell.tsx 的 SourcePanel（R370：readOnly:false＋脏标记 savedVersionId 基线＋tab
// 标题 `● ` 前缀＋Ctrl+S 存盘 bridgeWriteTextFile 覆盖写＋「编译并查看电路」先存后编）＋ExplorerOps
// 的 onSourceRenamed 联动（改名 retarget 在 r369 那颗闸 [g] 里活验，本闸⛔ 重复）。假宿主分层见
// tests/_deskhost.cjs（DH.installFakeHost 供底座 readSource/getAllBindings/compileLogSnapshot，
// desk 层应答 writeTextFile＋记账＋单一时钟 seq）。
//
//  [a] 侧栏点源码 → Monaco 真装载且**可编辑**（readOnly 假象核查：真键盘键入后 model 值真的变了
//      ——tab 标题长出 `● ` 前缀＋屏上 .view-lines 有那两个字符。键不进＝只读回潮，两样都会缺席）
//  [b] Ctrl+S（真键盘）→ writeTextFile 假回包收到 {path, content:键入后全文, overwrite:true}
//      → tab 标题回净（● 摘掉＝基线推进到存盘那一刻的版本号）
//  [c] 保存成功 → data-workbench-source-note「已保存（留档第 N 版）」transient（6s 量级自退，
//      等它消失——覆盖既有文件＝宿主先留旧版，回包 snapshot≥1）
//  [d] 保存失败（desk 层 fail.write 假回包拒）→ data-workbench-source-save-error 上屏**宿主原句**
//      ＋标题**仍 ●**（基线与前缀⛔ 动——洗白＝编谎）＋成功那颗 note ⛔ 出现
//  [d2] 修好重存（同一颗脏编辑，⛔ 重敲）：Ctrl+S → 存成，标题回净、错误脸收、writeTextFile
//      正文＝失败前那份编辑（失败路径没碰编辑器里这份的实证）
//  [e] 编辑后点「编译并查看电路」→ **先收到 writeTextFile 再收到 ideBus 开格**（顺序断言，单一
//      时钟 seq）＝先存后编；且写的就是编辑后全文、盘上正文真换了、编译闭包读的是**存后**那颗
//      （read:<path> 落在 write 之后——编译吃盘上版本，⛔ 静默编旧文）
//  [f] 未编辑直接 Ctrl+S → writeTextFile 调用数**零增长**（干净 no-op——写同文＝白留一版快照）
//  [g] 反跳页钉：全程 URL 恒 app.html
//  [8] 全程无 pageerror、无 4xx/5xx 资源（唯一豁免＝浏览器隐式 /favicon.ico，口径照 r164）
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1621;   // R370 新闸：全仓现役端口表里 1621 空着（1623/1625/1627… 已占，见 tests/r1*.cjs）
// R461 重锚：R454 把 IdeShell 重构成五视图一档（活动栏六颗 toggle，sideView 家族——IdeShell.tsx）。
// 编译源码节（data-workbench-section="src"）从「开机就与资源管理器同屏堆叠」改为「点活动栏
// data-workbench-toggle-srcview 才挂」——本闸全部格的节锚与源码格锚（data-workbench-source 族，
// R452 重钉后同名同锚）本体不变，只在 boot 后加一步切档。
const SIDE_SRC_TOGGLE = '[data-workbench-toggle-srcview]';
/** boot 后切到编译源码档（幂等：已在 src 档就不再点——toggle 语义点同一颗＝收侧栏）。 */
const openSrcView = async (page) => {
  await page.waitForSelector(SIDE_SRC_TOGGLE, { timeout: 15000 });
  const already = await page.evaluate(() => !!document.querySelector('[data-workbench-section="src"]'));
  if (!already) await page.click(SIDE_SRC_TOGGLE);
};
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTRY = 'examples/alu_top.v';
// B56（e46129a）起 tab 名＝基名（label 短名＋tooltip 全路径）——tab 族判据吃基名（同 r164 校准尺）。
const TAB_ENTRY = 'alu_top.v';
/** 真夹具（EOL 归一成 LF：Monaco model 的 EOL 探测以正文为准——夹具字符串与 model.getValue()
 *  两端同一形状，[b]/[d2]/[e] 的「键入后全文」等式才有意义）。编译闭包 7 颗照 r164 那张表——
 *  [e] 那一枪画布真编（Yosys WASM），夹具缺颗＝闭包读不满，顺序断言照样成立但读数瘸腿。 */
const rd = (name) => fs.readFileSync(path.join(ROOT, 'test_files', 'examples', name), 'utf8').replace(/\r\n/g, '\n');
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
const SEED = rd('alu_top.v');
const E1 = 'ZZ' + SEED;          // [a]/[b]：光标 Ctrl+Home 到文首敲 ZZ
const E2 = 'Y' + E1;             // [d]/[d2]：再一次 Ctrl+Home 敲 Y（同一颗脏编辑走完失败→修好两枪）
const E3 = 'Q' + E2;             // [e]：文首敲 Q 后点「编译并查看电路」

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

/* ── 本地 helper（只伺服这颗闸；_ui.cjs/_dochost.cjs/_deskhost.cjs 的现成形状不动）────────── */

const wire = (p, tag, perr, net) => {
  p.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') perr.push(`[${tag} console] ` + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
  p.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
};

const urlSamples = [];
const sampleUrl = async (page) => urlSamples.push(await page.evaluate(() => location.pathname));

/** dockview tab 清单（脏前缀 `● ` 与回净都读这里）。 */
const tabs = (page) => page.evaluate(() => [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].map((n) => (n.textContent || '').trim()));

/** 点 dockview 里名字含 text 的那颗 tab（真鼠标——激活听 pointer/mousedown 序，r164 的教训原样）。 */
const clickTab = async (page, text) => {
  const pt = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].find((x) => (x.textContent || '').includes(t));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, text);
  if (!pt) return false;
  await page.mouse.click(pt.x, pt.y);
  return true;
};

/** 点侧栏树一颗叶子（沿途点开文件夹——行名＝末段＋行型分流，子行异步渲染要等真到场；
 *  r164 clickSideNode 的两道教训原样：每层等行到场、行型⛔ 在这层定死）。 */
const clickSideLeaf = async (page, kind, rel) => {
  const res = await page.evaluate(async ({ k, segs }) => {
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const sec = document.querySelector(`[data-workbench-section="${k}"]`);
    if (!sec) return { ok: false, why: `节缺席：${k}` };
    const rows = () => [...sec.querySelectorAll('.ide-node')];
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
  return !!res && res.ok === true ? true : (console.log(`        (clickSideLeaf miss: ${(res && res.why) || JSON.stringify(res)})`), false);
};

/** 屏上编辑器正文的规范化读数（.view-lines 的 textContent——Monaco 虚拟化只管视口内行，
 *  本闸只断言文首那几颗注入字符与逐字等式的「同/异」，不数全档行数）。 */
const viewText = (page) => page.evaluate(() => (((document.querySelector('[data-workbench-source] .view-lines') || {}).textContent || '')));

/** 把光标送到文首再敲一段字（真键盘——readOnly 假象核查的枪）。 */
const editAtHome = async (page, text) => {
  await page.click('[data-workbench-source] .view-lines');
  await page.keyboard.press('Control+Home');
  await page.keyboard.type(text);
};

const waitUntil = async (page, fn, { timeout = 15000, what = '条件' } = {}) => {
  const dl = Date.now() + timeout;
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() > dl) { console.log(`        (waitUntil 超时：${what})`); return false; }
    await sleep(250);
  }
};

const writeCalls = async (page) => (await DESK.deskReadout(page)).calls.filter((c) => c.method === 'writeTextFile');

/** waitUntil 的判据跑在**浏览器里**（page.evaluate），Node 侧的 tabs() 递不进去——tab 读数统一走
 *  这颗页内把手（boot 后装一次）。 */
const installTabsHelper = (page) => page.evaluate(() => {
  window.__tabs = () => [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].map((n) => (n.textContent || '').trim());
});

(async () => {
  let server, browser, fatal = null;
  const perr = [];
  const net = [];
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
      await DH.installFakeHost(page, { seedId: 'r370' + Date.now(), tauri: true, bindings: BINDINGS, files: (() => { const m = {}; for (const [rel, name] of Object.entries(FIXTURE)) m[rel] = rd(name); return m; })() });
      await DESK.installDeskOps(page, {});

      // ── [a] 侧栏点源码 → Monaco 真装载且可编辑（readOnly 假象核查：键入后 model 值变）──
      //    R461 重锚：R454 五视图后 boot 缺省 explorer 档——先点活动栏「编译源码」钮切档再点树。
      await UI.boot(page, APP_URL, { marker: 'a.card' });
      await installTabsHelper(page);   // ⛔ boot 前装：page.evaluate 不跨导航——挂 about:blank 上就白装了
      await openSrcView(page);
      (await waitUntil(page, () => !!document.querySelector('[data-workbench-section="src"] .ide-node'), { timeout: 30000, what: '侧栏树行挂出' }))
        ? null : bad('[a] 前置', '切到编译源码档后树行还是没画出（切档钮/树锚变了？）');
      if (!(await clickSideLeaf(page, 'src', ENTRY))) { bad('[a] 前置', '侧栏叶子点不到：' + ENTRY); throw new Error('[a] 前置失败'); }
      await page.waitForSelector('[data-workbench-source] .monaco-editor', { timeout: 60000 });
      await waitUntil(page, () => document.querySelectorAll('[data-workbench-source] .view-line').length > 0, { what: 'Monaco 首屏行渲染' });
      await editAtHome(page, 'ZZ');
      const dirtyTitle = await waitUntil(page, () => window.__tabs().some((t) => t.includes('● ') && t.includes('alu_top.v')), { what: 'tab 标题长出 ● 前缀' });
      // ⚠ model 变了而 .view-lines 的 DOM 是 Monaco 排帧后补的（[b] 的 1442 字节=ZZ 确进了 model）
      // ——读数也要等渲染落地，⛔ 拿一帧前的屏当真值。
      const aBodyIn = await waitUntil(page, () => { const el = document.querySelector('[data-workbench-source] .view-lines'); return !!el && (el.textContent || '').includes('ZZ'); }, { timeout: 5000, what: 'view-lines 渲染出 ZZ' });
      const aBody = await viewText(page);
      (dirtyTitle && aBodyIn && aBody.includes('ZZ'))
        ? ok('[a] 侧栏点源码 → Monaco 真装载且可编辑（真键盘键入后 model 值变：tab 标题长 ● 前缀＋屏上有那两个字符）',
          `tab=${(await tabs(page)).find((t) => t.includes(TAB_ENTRY))}`)
        : bad('[a] 源码格没编辑成（readOnly 回潮／键没进编辑器／脏前缀没挂）', JSON.stringify({ dirtyTitle, bodyHasZZ: aBody.includes('ZZ'), tabs: await tabs(page) }).slice(0, 320));
      await sampleUrl(page);

      // ── [b] Ctrl+S（真键盘）→ writeTextFile 收到 {path, content:键入后全文, overwrite:true} → 标题回净 ──
      await page.keyboard.press('Control+s');
      let save1 = null;
      for (let i = 0; i < 40 && !save1; i++) {
        const calls = await writeCalls(page);
        save1 = calls[0] || null;
        if (!save1) await sleep(250);
      }
      const cleanTitle = await waitUntil(page, () => !window.__tabs().some((t) => t.includes('●')), { what: 'tab 标题回净' });
      (save1 && save1.args.path === ENTRY && save1.args.content === E1 && save1.args.overwrite === true && cleanTitle)
        ? ok('[b] Ctrl+S（真键盘）→ writeTextFile 收到 {path, content:键入后全文, overwrite:true}，tab 标题回净（● 摘掉＝基线推进）',
          `${save1.args.path}／${save1.args.content.length} 字节／overwrite=${save1.args.overwrite}`)
        : bad('[b] 存盘那一枪下落不对（args/overwrite/标题回净缺一）', JSON.stringify({ save1: save1 && save1.args && { path: save1.args.path, overwrite: save1.args.overwrite, len: (save1.args.content || '').length, head: String(save1.args.content || '').slice(0, 12) }, contentEq: save1 && save1.args && save1.args.content === E1, cleanTitle, tabs: await tabs(page) }).slice(0, 380));
      await sampleUrl(page);

      // ── [c] 保存成功 → note「已保存（留档第 1 版）」transient（覆盖既有档＝宿主先留旧版）──
      const noteShown = await waitUntil(page, () => !!document.querySelector('[data-workbench-source-note]'), { what: 'note 挂出' });
      const noteText = await page.evaluate(() => ((document.querySelector('[data-workbench-source-note]') || {}).textContent || '').trim());
      const noteGone = await waitUntil(page, () => !document.querySelector('[data-workbench-source-note]'), { timeout: 9500, what: 'note 6s 自退' });
      (noteShown && /已保存（留档第 1 版）/.test(noteText) && noteGone)
        ? ok('[c] 保存成功 → data-workbench-source-note「已保存（留档第 1 版）」transient（6s 量级自退）', noteText)
        : bad('[c] 存盘回执那一腿不对（没上屏/版号错/不自退）', JSON.stringify({ noteShown, noteText, noteGone }).slice(0, 240));
      await sampleUrl(page);

      // ── [d] 保存失败：假回包拒 → save-error 宿主原句＋标题仍 ●＋成功 note ⛔ 出现 ──
      const WHY_WRITE = '[API_BUSY] 盘忙（活闸假拒单）：写面暂时拒收';
      await page.evaluate((s) => { window.__vvDesk.fail.write = s; }, WHY_WRITE);
      await editAtHome(page, 'Y');
      const dirty2 = await waitUntil(page, () => window.__tabs().some((t) => t.includes('● ')), { what: '第二颗编辑的 ● 前缀' });
      await page.keyboard.press('Control+s');
      const errShown = await waitUntil(page, () => !!document.querySelector('[data-workbench-source-save-error]'), { what: '存盘错误脸挂出' });
      const errText = await page.evaluate(() => ((document.querySelector('[data-workbench-source-save-error]') || {}).textContent || '').trim());
      const stillDirty = (await tabs(page)).some((t) => t.includes('● ') && t.includes(TAB_ENTRY));
      const noNote = await page.evaluate(() => !document.querySelector('[data-workbench-source-note]'));
      const denyReply = (await DESK.deskReadout(page)).replies.filter((r) => r.method === 'writeTextFile' && r.err).pop();
      (dirty2 && errShown && errText.includes('没能保存') && errText.includes('[API_BUSY]') && errText.includes('活闸假拒单')
        && stillDirty && noNote && denyReply)
        ? ok('[d] 保存失败（假回包拒）→ data-workbench-source-save-error 上屏宿主原句＋标题仍 ●（基线与前缀⛔ 动，洗白＝编谎）＋成功 note ⛔ 出现',
          `上屏：${errText.slice(0, 80)}`)
        : bad('[d] 存盘失败那一腿不对（错误脸缺席/原句被改写/标题被洗白/note 冒成功）', JSON.stringify({ dirty2, errShown, errText: errText.slice(0, 120), stillDirty, noNote, denyReply }).slice(0, 360));
      await sampleUrl(page);

      // ── [d2] 修好重存（同一颗脏编辑）：存成，标题回净＋错误脸收＋正文＝失败前那份 ──
      await page.evaluate(() => { window.__vvDesk.fail.write = null; });
      await page.keyboard.press('Control+s');
      const clean2 = await waitUntil(page, () => !window.__tabs().some((t) => t.includes('●')), { what: '标题回净' });
      const errGone2 = await waitUntil(page, () => !document.querySelector('[data-workbench-source-save-error]'), { what: '错误脸收掉' });
      const note2 = await page.evaluate(() => ((document.querySelector('[data-workbench-source-note]') || {}).textContent || '').trim());
      const calls2 = await writeCalls(page);
      const save2 = calls2[calls2.length - 1] || null;
      (clean2 && errGone2 && /留档第 2 版/.test(note2) && save2 && save2.args.content === E2)
        ? ok('[d2] 修好重存（同一颗脏编辑，⛔ 重敲）→ 存成：标题回净＋错误脸收＋writeTextFile 正文＝失败前那份编辑（编辑器里这份一直还在）',
          `content ${save2.args.content.length} 字节／${note2}`)
        : bad('[d2] 修好重存那一腿不对', JSON.stringify({ clean2, errGone2, note2, save2: save2 && { len: save2.args && (save2.args.content || '').length, eq: save2 && save2.args && save2.args.content === E2 }, calls: calls2.length }).slice(0, 340));
      await sampleUrl(page);

      // ── [e] 编辑后点「编译并查看电路」→ 先收到 writeTextFile 再收到 ideBus 开格（顺序断言）＝先存后编 ──
      await editAtHome(page, 'Q');
      await waitUntil(page, () => window.__tabs().some((t) => t.includes('● ')), { what: '第三颗编辑的 ● 前缀' });
      // 单一时钟：desk 层的 seq（write/read:<path> 都记在这）＋开格观察（MutationObserver 记 'canvas'）
      //  共一条时间线——重置后点枪，顺序才断得干净。
      await page.evaluate(() => {
        window.__vvDesk.seq = [];
        const mark = () => {
          if (document.querySelector('[data-workbench-panel-canvas]') && window.__vvDesk.seq.indexOf('canvas') < 0) window.__vvDesk.seq.push('canvas');
        };
        mark();
        new MutationObserver(mark).observe(document.body, { childList: true, subtree: true });
      });
      await page.click('.vv-source-act');   // 「编译并查看电路」：先走存盘链，存成才 requestIdeOpen
      const canvasOpened = await waitUntil(page, () => (window.__vvDesk.seq || []).includes('canvas'), { timeout: 30000, what: '画布格开出来（ideBus）' });
      // 编译闭包读盘（read:<entry> 落在 write 之后＝编译吃的是存后那颗）——有界等，读数瘸腿要响
      let seqE = [], iW = -1, iC = -1, iR = -1;
      for (let i = 0; i < 120 && iR < 0; i++) {
        seqE = await page.evaluate(() => (window.__vvDesk.seq || []).slice());
        iW = seqE.indexOf('write'); iC = seqE.indexOf('canvas');
        iR = iW >= 0 ? seqE.findIndex((s, j) => j > iW && s === 'read:' + ENTRY) : -1;
        if (iR < 0) await sleep(500);
      }
      const callsE = await writeCalls(page);
      const saveE = callsE[callsE.length - 1] || null;
      const fsNow = (await DESK.deskReadout(page)).fs;
      (canvasOpened && iW >= 0 && iC > iW && iR > iW && saveE && saveE.args.content === E3 && fsNow[ENTRY] === E3)
        ? ok('[e] 编辑后点「编译并查看电路」→ 先收到 writeTextFile 再收到 ideBus 开格（顺序断言）＝先存后编；写的是编辑后全文、盘上正文真换了、编译闭包读的是存后那颗',
          `seq=[${seqE.slice(0, 4).join(' → ')}…]／write#${iW} canvas#${iC} read#${iR}／盘上 ${(fsNow[ENTRY] || '').length} 字节`)
        : bad('[e] 先存后编那一腿不对（顺序反了/没开格/编译读的是旧文）', JSON.stringify({ canvasOpened, seq: seqE.slice(0, 8), saveE: saveE && { eq: saveE.args && saveE.args.content === E3 }, diskEq: fsNow[ENTRY] === E3 }).slice(0, 380));
      await sampleUrl(page);

      // ── [f] 未编辑直接 Ctrl+S → writeTextFile 调用数零增长（干净 no-op）──
      (await clickTab(page, TAB_ENTRY)) || bad('[f] 前置', '源码 tab 点不回去');
      await page.waitForSelector('[data-workbench-source]', { timeout: 15000 });
      const fClean = await waitUntil(page, () => !window.__tabs().some((t) => t.includes('●')), { what: '源码 tab 回到激活态且无脏前缀' });
      const writesBefore = (await writeCalls(page)).length;
      await page.keyboard.press('Control+s');
      await sleep(900);
      const writesAfter = (await writeCalls(page)).length;
      const fTitleClean = !(await tabs(page)).some((t) => t.includes('●'));
      (fClean && writesAfter === writesBefore && fTitleClean)
        ? ok('[f] 未编辑直接 Ctrl+S → writeTextFile 调用数零增长（干净 no-op——写同文＝白留一版快照）', `调用数 ${writesBefore}→${writesAfter}，标题仍净`)
        : bad('[f] 干净 Ctrl+S 却发了写枪（no-op 失守）', JSON.stringify({ fClean, writesBefore, writesAfter, fTitleClean, tabs: await tabs(page) }).slice(0, 300));
      await sampleUrl(page);

      // ── [g] 反跳页钉：全程 URL 恒 app.html ──
      (urlSamples.length >= 7 && urlSamples.every((p) => p === '/app.html'))
        ? ok('[g] 反跳页钉：全程 URL 恒 app.html（开格/存盘/编译全程零跳页）', `${urlSamples.length} 次采样全等 /app.html`)
        : bad('[g] 反跳页钉失守（跳页回潮）', JSON.stringify(urlSamples));

      // ── [8] 屏幕之外：pageerror/4xx 记账（豁免＝浏览器隐式 /favicon.ico，口径照 r164）──
      const isImplicitFavicon = (s) => /404[\s\S]*@\/favicon\.ico/.test(s);
      const realErr = perr.filter((s) => !isImplicitFavicon(s));
      const exempt = perr.length - realErr.length;
      realErr.length === 0 && net.length === 0
        ? ok('[8] 全程无 pageerror、无 4xx/5xx 资源', `真错 0 条（豁免隐式 favicon 请求 ${exempt} 条）`)
        : bad('[8] 屏幕之外还有东西坏了', JSON.stringify({ perr: realErr.slice(0, 4), http: net.slice(0, 6) }).slice(0, 460));
    }
  } catch (e) {
    bad('[运行] 闸门自身炸', String(e).slice(0, 200) + ' | pageerror=' + JSON.stringify(perr).slice(0, 320) + ' | http=' + JSON.stringify(net).slice(0, 240));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
  }
  if (fatal) bad('[前提] ' + fatal);
  console.log(`\n== r370-edit-save: PASS ${pass} / FAIL ${fail} ==`);
  process.exit(fail ? 1 : 0);
})();
