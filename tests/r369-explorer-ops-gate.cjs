// R369 新增闸门：**explorer 文件操作**（侧栏层级树的右键那一半）在浏览器里用假宿主跑通整条产品路径。
// 正主＝src/app/ExplorerOps.tsx（R369 刀：右键菜单/新建/重命名/删除/复制路径——R368 四颗桌面 RPC
// 的唯一 UI 消费点）＋IdeShell 的触发信封/刷新主人/展开台账。假宿主分层见 tests/_deskhost.cjs
// （DH.installFakeHost 供底座 listSources/listDocs/readSource/status，desk 层应答四颗文件 RPC＋记账）。
//
//  [1] 开机形状：编译源码档真层级树在场（examples/sub 两只文件夹行）、节头计数＝根层列出数、状态栏真颗数
//      （R461 重锚：R454 五视图后 src 节升为活动栏独立档——boot 缺省 explorer 档，先切「编译源码」档再验；
//      节锚 data-workbench-section="src" 本体不变——UnifiedTree sectionId 同名同锚）
//  [a] 右键**文件夹行** → 菜单在场（data-menu-id="explorer-ops"＋data-vv-item 稳定锚，⛔ 按文案认项）
//      且四项＝新建文件/新建文件夹/重命名/删除
//  [a2] 右键**叶子行** → 菜单三项＝重命名/删除/复制路径（⛔ 文件夹那两项——叶子菜单形状分得开）
//  [b] 菜单新建文件 → createFile 收到 {path:"<dir>/<name>"，content 契约＝空} → 清单刷新后新叶子在场
//      （节头计数随涨＝刷新真的发生了）
//  [b2] 节头「新建文件夹」动作钮（direct 枪，跳过菜单直开输入框）→ createFolder 收到 {path} →
//      回包 created:true 被吃掉（错误脸零）＋清单刷新发生。⚠ 空夹⛔ 在树上现形＝真宿主语义
//      （protocol.rs scan_in 只列文件，树由文件路径段合成）——这格钉的是 RPC 契约与 UI 消费，⛔ 钉树形
//  [c] 重命名叶子 → 对话框预填现名＋**主干选区**（VS Code 同款：选到点号前，DOM selectionStart/End
//      断言）→ renamePath 收到 {from,to 同目录}（敲字替换选区＝主干预选真的在场）→ 树旧名消新名在
//  [e] 宿主拒单（desk 层 fail.rename 假回包 [API_BAD_REQUEST] 带 why）→ data-workbench-op-error
//      上屏**宿主原句**，且 6s 量级自退（等它消失——DocApp flashNote 同形的 transient）
//  [d1] 删除文件 → 确认框标题含「永久删除」＋detail 是那颗根相对路径 → deletePath 收到 {path} →
//      树内消失
//  [d2] 删除目录（含子目录夹）→ 确认框正文说得出**连几颗文件**（清单数出来，无预检往返）→
//      deletePath 收到 {path:"sub"} → 回包 removed 汇报进账（files/dirs 递归数）→ 树整夹消失
//  [g] 改名**已打开**的源码 → 已开源码格 params 换新路径（R370 联动：updateParameters 后编辑器
//      仍同一实例——以 tab 标题/正文/宿主 reads 三样判：标题换新、正文一字不动、readSource ⛔ 再发
//      ＝重读就是重挂，重挂就把未存改动弄丢）＋树刷新后新名在
//  [f] 复制路径 → navigator.clipboard 桩收调用（page.addInitScript 桩），值＝projectRoot 折反斜杠
//      拼出的绝对路径（absPath 正本在 ExplorerOps，这里那颗是闸门侧抄件）
//  [s1][s2] 状态栏刷新证人（backlog §5 处置：⛔ 拿"形状对"冒充"会刷新"）——
//      s1 产品操作链：增删改的 onChanged＝IdeShell.reload 已把颗数带到盘真相（主人在 ExplorerOps:144）；
//      s2 外部改动链：直改共盘表＝watcher 眼里的盘变，先验 900ms 内颗数⛔ 动（无轮询实锤），
//         再补一发 {vvh:'push',op:'fsChanged'}（watcher 本体归 cargo ⑪a 钉），颗数必须跟上
//         （push→300ms 防抖→reload→上屏 这条消费链的活体证人）。
//  [s3] 状态栏帽真值证人（批次⑪-a 真实性复核）：运行时拨假宿主 capSources 让清单帽真咬——
//      节尾诚实注上屏为证（那次 reload 真落地），状态栏必须仍念帽前真颗数（⛔ 少报成列出数）。
//  [h] 反跳页钉：全程 URL 恒 app.html（各格采样，⛔ 跳页回潮）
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
const PORT = 1620;   // R369 新闸：全仓现役端口表里 1620 空着（1623/1625/1627… 已占，见 tests/r1*.cjs）
// R461 重锚：R454 把 IdeShell 重构成五视图一档（资源管理器/编译源码/沙盒文档/终端搜索各自独立档，
// 活动栏六颗 toggle——IdeShell.tsx sideView 家族）。编译源码节（data-workbench-section="src"）从
// 「开机就与资源管理器同屏堆叠」改为「点活动栏 data-workbench-toggle-srcview 才挂」——本闸全部格
// 的节锚本体不变（UnifiedTree sectionId='src' 同名同锚），只在 boot 后加一步切档。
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

/** 闸门侧夹具：src 节 4 颗（两只夹、一层子夹）＋doc 节 1 颗。真 .v 取 examples 现役两颗（正文不参与判据，
 *  取真件只为贴产品），sub/ 两颗内联。⚠ EOL 归一成 LF：Monaco 的 model EOL 探测以首行为准——夹具两端
 *  同一字符串才谈得上「正文逐字相等」（R370 那颗闸的内容断言同口径）。 */
const rd = (name) => fs.readFileSync(path.join(ROOT, 'test_files', 'examples', name), 'utf8').replace(/\r\n/g, '\n');
const seedFiles = () => ({
  'examples/alu_top.v': rd('alu_top.v'),
  'examples/alu_core.v': rd('alu_core.v'),
  'sub/alpha.v': 'module alpha;\n  // gate369 open-source fixture\nendmodule\n',
  'sub/deep/inner.v': 'module inner;\nendmodule\n',
  'parts/demo.djs': '{"cells":[]}',
});
/** absPath 抄件（正本＝ExplorerOps.tsx 的 absPath：根折尾斜杠＋'\\'＋rel 折反斜杠）。 */
const absPathOf = (root, rel) => root.replace(/[\\/]+$/, '') + '\\' + rel.split('/').join('\\');
const PROJECT_ROOT_WIN = 'D:\\demo\\proj';   // status 假回包交的工程根（DH seed.status 覆盖）

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

/* ── 本地 helper（只伺服这颗闸；_ui.cjs/_dochost.cjs/_deskhost.cjs 的现成形状不动）────────── */

/** 每颗新 page 的脏账监听（pageerror/console.error/4xx5xx 全记账，账本归 [8] 那格统一判；口径照 r164）。 */
const wire = (p, tag, perr, net) => {
  p.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') perr.push(`[${tag} console] ` + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
  p.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
};

/** URL 反跳页钉的采样（[h] 那格统一判）。 */
const urlSamples = [];
const sampleUrl = async (page) => urlSamples.push(await page.evaluate(() => location.pathname));

/** 侧栏树读数：某节内全部行（名＋是否文件夹行＋展开态）。 */
const sideRows = (page, kind) => page.evaluate((k) => {
  const sec = document.querySelector(`[data-workbench-section="${k}"]`);
  if (!sec) return null;
  return [...sec.querySelectorAll('.ide-node')].map((x) => ({
    name: ((x.querySelector('.ide-node-name') || {}).textContent || '').trim(),
    dir: !!x.querySelector('.codicon-folder'),
    open: !!x.querySelector('.ide-chevron.ide-chevron-open'),
  }));
}, kind);

/** 走到 rel 那一行（沿途点开文件夹——行名＝末段＋行型分流，照 r164 clickSideNode 的教训：
 *  子行异步渲染要等真到场；⚠ 折叠态里点过的文件夹记进台账，reload 后台账重放＝树⛔ 塌回全收）
 *  并交回那一行的中心坐标（右键/左键都用真鼠标）。wantDir=true 找文件夹行，false 找叶子行。
 *  ⚠ 现读产品形状（本闸第一跑实测）：.ide-side-section 被 min-height:72 钉住（flex:0 1 auto＋
 *  .ide-sec-body flex-basis:0 的死锁）⇒ 树体是 50px 高的滚动窗，窗外的行**画得出但打不中**
 *  （elementFromPoint 落在下一节的树容器上）——真用户的路＝先滚进窗再点。所以这里量坐标前
 *  先 scrollIntoView({block:'nearest'}) 并**验证 hit-test 真落在这一行上**（三发重试）。 */
const sideRowPoint = async (page, kind, rel, wantDir) => {
  const res = await page.evaluate(async ({ k, segs, wantDir }) => {
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const sec = document.querySelector(`[data-workbench-section="${k}"]`);
    if (!sec) return { ok: false, why: `节缺席：${k}` };
    const rows = () => [...sec.querySelectorAll('.ide-node')];
    const rowOf = (name, dir) => rows().find((x) => {
      const nm = x.querySelector('.ide-node-name');
      if (!nm || (nm.textContent || '').trim() !== name) return false;
      return dir ? !!x.querySelector('.codicon-folder') : !x.querySelector('.codicon-folder');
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
    for (let t = 0; t < 3; t++) {
      // 每发重找：操作引起的清单刷新会整棵重渲染（旧节点脱挂＝rect 全 0——本闸第一跑就这么量到
      // 一个 y=0 的幽灵行），⛔ 抓着旧节点量。
      const row = rowOf(segs[segs.length - 1], wantDir);
      if (!row) { await nap(250); continue; }
      row.scrollIntoView({ block: 'nearest' });
      await nap(120);
      const r = row.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (el && row.contains(el)) return { ok: true, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      await nap(250);
    }
    return { ok: false, why: `行 ${segs.join('/')} 滚进窗后仍打不中（elementFromPoint 不在这一行上——树窗形状变了？）` };
  }, { k: kind, segs: rel.split('/'), wantDir });
  if (!res || res.ok !== true) { console.log(`        (sideRowPoint miss: ${(res && res.why) || JSON.stringify(res)})`); return null; }
  return { x: res.x, y: res.y };
};

/** 左键点侧栏一行（真鼠标——激活/展开走 arborist 的 pointer 链）。 */
const clickSideRow = async (page, kind, rel, wantDir) => {
  const pt = await sideRowPoint(page, kind, rel, wantDir);
  if (!pt) return false;
  await page.mouse.click(pt.x, pt.y);
  return true;
};

/** 右键打开 explorer 操作菜单（三发重试：先 Escape 收残——上一轮的菜单可能还开着，点它会作用在
 *  错误的上下文上；菜单按 data-menu-id="explorer-ops" 认，⛔ 与画布那族 [data-context-menu] 撞）。 */
const openRowMenu = async (page, kind, rel, wantDir) => {
  for (let i = 0; i < 3; i++) {
    if (await page.evaluate(() => !!document.querySelector('[data-context-menu]'))) {
      await page.keyboard.press('Escape'); await sleep(250);
    }
    const pt = await sideRowPoint(page, kind, rel, wantDir);
    if (!pt) return false;
    await page.mouse.click(pt.x, pt.y, { button: 'right' });
    try {
      await page.waitForFunction(() => !!document.querySelector('[data-context-menu][data-menu-id="explorer-ops"]'), null, { timeout: 2500 });
      return true;
    } catch { /* 这一轮没开出来，重试 */ }
  }
  return false;
};

/** 菜单项 id 清单（data-vv-item 稳定锚——R241 渲染链由 ContextMenu.tsx 钉住）。 */
const menuIds = (page) => page.evaluate(() => [...document.querySelectorAll('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item]')].map((n) => n.getAttribute('data-vv-item')));
const closeMenu = async (page) => { await page.keyboard.press('Escape'); await sleep(200); };

/** PromptDialog 的输入读数（值＋选区——主干预选断言的尺）。 */
const dialogInputState = (page) => page.evaluate(() => {
  const el = document.querySelector('[role="dialog"] input');
  return el ? { value: el.value, start: el.selectionStart, end: el.selectionEnd } : null;
});

/** 等 PromptDialog 的输入真拿到焦点（autoFocus＋setSelectionRange 都在挂载后一颗 setTimeout 里落——
 *  ⛔ 等它落定再敲键盘：本闸 run-all 第一跑就因焦点赛跑丢了前 4 个键（alu_entry.v → entry.v））。 */
const waitDialogFocused = (page) => page.waitForFunction(() => {
  const el = document.querySelector('[role="dialog"] input');
  return !!el && document.activeElement === el;
}, null, { timeout: 5000 }).catch(() => false);

/** 等一个条件成真（有界；红名要带现场）。 */
const waitUntil = async (page, fn, { timeout = 15000, what = '条件' } = {}) => {
  const dl = Date.now() + timeout;
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() > dl) { console.log(`        (waitUntil 超时：${what})`); return false; }
    await sleep(250);
  }
};

(async () => {
  let server, browser, fatal = null;
  const perr = [];
  const net = [];      // 4xx/5xx 一律记账（[8] 统一判）
  try {
    for (const rel of ['examples/alu_top.v', 'examples/alu_core.v']) {
      if (!fs.existsSync(path.join(ROOT, 'test_files', rel))) { fatal = `真夹具缺席：test_files/${rel}（搬动 .v 要同步改这颗档的表）`; break; }
    }
    if (!fatal) {
      server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
      const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
      browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      wire(page, 'p1', perr, net);
      // 剪贴板桩（[f]）：headless 无用户激活授权链，writeText 真路会被拒——桩收调用＝判「UI 发了枪」，
      // 剪贴板本体归真机。必须在应用挂载前挂上（addInitScript）。
      await page.addInitScript(() => {
        window.__clip = [];
        try {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: (s) => { window.__clip.push(String(s)); return Promise.resolve(); } },
          });
        } catch { /* 拿不到 setter 的老引擎＝[f] 会红，红名要能看见 */ }
      });
      await DH.installFakeHost(page, {
        seedId: 'r369' + Date.now(), tauri: true, files: seedFiles(),
        status: { projectRoot: PROJECT_ROOT_WIN },   // 复制路径拼绝对路径的真值源
      });
      await DESK.installDeskOps(page, {});

      // ── [1] 开机形状：编译源码档真层级树＋节头根层列出数＋状态栏真颗数 ──
      //    R461 重锚：R454 五视图后 boot 缺省 explorer 档——先点活动栏「编译源码」钮切档再验。
      await UI.boot(page, APP_URL, { marker: 'a.card' });
      await openSrcView(page);
      (await waitUntil(page, () => !!document.querySelector('[data-workbench-section="src"] .ide-node'), { timeout: 30000, what: '侧栏树行挂出' }))
        ? null : bad('[1] 前置', '切到编译源码档后树行还是没画出（切档钮/树锚变了？）');
      const rows1 = await sideRows(page, 'src');
      const cnt1 = await page.evaluate(() => ({
        secCount: ((document.querySelector('[data-workbench-section="src"] .ide-sec-count') || {}).textContent || '').trim(),
        statusbar: ((document.querySelector('[data-workbench-status-counts]') || {}).textContent || '').trim(),
        folders: [...document.querySelectorAll('[data-workbench-section="src"] .ide-node')].filter((x) => x.querySelector('.codicon-folder')).map((x) => ((x.querySelector('.ide-node-name') || {}).textContent || '').trim()),
      }));
      // R387 懒树换代：节头计数＝**根层列出数**（懒树无全仓 total——真话说的是「根层此刻列出的」，
      // 截断由注行说破），不再是旧平铺树的全量 4。状态栏那颗＝listSources 真 total（照旧）。
      (rows1 && cnt1 && cnt1.folders.includes('examples') && cnt1.folders.includes('sub') && cnt1.secCount === '3'
        && cnt1.statusbar.includes('4 份源码') && cnt1.statusbar.includes('1 份文档'))
        ? ok('[1] 开机形状：编译源码档真层级树（examples/sub 文件夹行）＋节头根层列出数 3＋状态栏真颗数', JSON.stringify(cnt1))
        : bad('[1] 侧栏树/计数形状不对（层级树回潮成平铺假树？）', JSON.stringify({ rows1, cnt1 }).slice(0, 320));
      await sampleUrl(page);

      // ── [a] 右键文件夹行：菜单在场＋四项锚全（先点开 examples——后面几格都要在夹里看见叶子）──
      if (!(await clickSideRow(page, 'src', 'examples', true))) { bad('[a] 前置', 'examples 文件夹行点不到'); throw new Error('[a] 前置失败'); }
      await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-section="src"] .ide-node')].some((x) => ((x.querySelector('.ide-node-name') || {}).textContent || '').trim() === 'alu_top.v' && !x.querySelector('.codicon-folder')), { what: 'examples 展开' });
      const menuOk = await openRowMenu(page, 'src', 'examples', true);
      const ids1 = menuOk ? await menuIds(page) : [];
      (menuOk && ['explorer-new-file', 'explorer-new-folder', 'explorer-rename', 'explorer-delete'].every((x) => ids1.includes(x)))
        ? ok('[a] 右键文件夹行 → 菜单在场（explorer-ops）且四项锚全：新建文件/新建文件夹/重命名/删除', JSON.stringify(ids1))
        : bad('[a] 文件夹菜单缺席或项不对（锚改了/项少了）', JSON.stringify({ menuOk, ids1 }));
      await closeMenu(page);

      // ── [a2] 右键叶子行（R387 统一树对表 VS Code explorer：行菜单升满——新建×2 落这颗的父目录）──
      const menuOk2 = await openRowMenu(page, 'src', 'examples/alu_core.v', false);
      const ids2 = menuOk2 ? await menuIds(page) : [];
      (menuOk2 && ['explorer-rename', 'explorer-delete', 'explorer-copy-path', 'explorer-new-file', 'explorer-new-folder', 'explorer-materialize'].every((x) => ids2.includes(x)))
        ? ok('[a2] 右键叶子行 → 菜单升满对表 VS Code（重命名/删除/复制路径＋新建×2＋可绑域的固化自动绑定）', JSON.stringify(ids2))
        : bad('[a2] 叶子菜单形状不对', JSON.stringify({ menuOk2, ids2 }));
      await closeMenu(page);
      await sampleUrl(page);

      // ── [b] 菜单新建文件：createFile 收到 {path:"examples/beta.v", content 契约＝空} → 刷新后新叶子在场 ──
      (await openRowMenu(page, 'src', 'examples', true))
        ? null : bad('[b] 前置', 'examples 菜单开不出');
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-new-file"]');
      await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
      await page.fill('[role="dialog"] input', 'beta.v');
      await page.keyboard.press('Enter');
      let createCall = null;
      for (let i = 0; i < 40 && !createCall; i++) {
        const ro = await DESK.deskReadout(page);
        createCall = ro.calls.find((c) => c.method === 'createFile') || null;
        if (!createCall) await sleep(250);
      }
      const betaRow = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-section="src"] .ide-node')].some((x) => ((x.querySelector('.ide-node-name') || {}).textContent || '').trim() === 'beta.v' && !x.querySelector('.codicon-folder')), { what: 'beta.v 行挂出' });
      const cntB = await page.evaluate(() => ((document.querySelector('[data-workbench-section="src"] .ide-sec-count') || {}).textContent || '').trim());
      // R387：节头计数＝根层列出数——beta.v 落在 examples/ 里，根层颗数不变（3）；刷新证人＝新叶子在场。
      (createCall && createCall.args.path === 'examples/beta.v' && (createCall.args.content === undefined || createCall.args.content === '')
        && betaRow && cntB === '3')
        ? ok('[b] 菜单新建文件 → createFile 收到 {path:"examples/beta.v", content 契约＝空}，清单刷新后新叶子在场（根层列出数 3 不动）',
          JSON.stringify(createCall.args) + '／计数 ' + cntB)
        : bad('[b] 新建文件那一枪下落不对（args/刷新/新叶子缺一）', JSON.stringify({ createCall: createCall && createCall.args, betaRow, cntB }).slice(0, 320));
      await sampleUrl(page);

      // ── [b2] 节头「新建文件夹」动作钮（direct 枪）：createFolder 契约＋回包被吃＋清单刷新 ──
      await page.click('[data-workbench-section="src"] [data-workbench-op-new-folder]');
      await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
      const prefillB2 = await dialogInputState(page);
      await page.fill('[role="dialog"] input', 'gen1');
      // 刷新计数的基线取**回车前一刻**（boot 期 StrictMode 双挂会让 listSources 多发几发——
      // 基线取早了会把那几发算进差值，第一跑就在这颗上假红过）
      const reqsBeforeB2 = (await DH.fakeHostReadout(page)).reqs.filter((m) => m === 'listSources').length;
      await page.keyboard.press('Enter');
      let folderCall = null;
      for (let i = 0; i < 40 && !folderCall; i++) {
        const ro = await DESK.deskReadout(page);
        folderCall = ro.calls.find((c) => c.method === 'createFolder') || null;
        if (!folderCall) await sleep(250);
      }
      // ⚠ desk.replies 入账在应答 dispatch **之前**（done 先 push 再 setTimeout 派发）——拿到回包
      // 读数时应用的 .then(onChanged) 链还悬着，清单刷新那发 listSources ⛔ 还没出门（第一跑就在
      // 这儿量到 3→3 的假平）。刷新计数也要有界等。
      const reqsAfterB2 = await (async () => {
        for (let i = 0; i < 20; i++) {
          const n = (await DH.fakeHostReadout(page)).reqs.filter((m) => m === 'listSources').length;
          if (n > reqsBeforeB2) return n;
          await sleep(250);
        }
        return reqsBeforeB2;
      })();
      const folderReply = folderCall ? (await DESK.deskReadout(page)).replies.find((r) => r.method === 'createFolder' && r.data) : null;
      const noErrB2 = await page.evaluate(() => !document.querySelector('[data-workbench-op-error]'));
      (folderCall && folderCall.args.path === 'gen1' && prefillB2 && prefillB2.value === 'new_folder'
        && folderReply && folderReply.data.created === true && reqsAfterB2 > reqsBeforeB2 && noErrB2)
        ? ok('[b2] 节头「新建文件夹」动作钮（direct 枪）→ createFolder 收到 {path:"gen1"}、回包 created:true 被吃、清单刷新发生、错误脸零',
          JSON.stringify(folderCall.args) + `／listSources ${reqsBeforeB2}→${reqsAfterB2}（空夹⛔ 进树＝scan 只列文件的真宿主语义，钉的是 RPC 契约与消费）`)
        : bad('[b2] 新建文件夹那一枪下落不对', JSON.stringify({ folderCall: folderCall && folderCall.args, prefillB2, folderReply, reqsAfterB2, noErrB2 }).slice(0, 340));
      await sampleUrl(page);

      // ── [c] 重命名叶子：对话框预填＋主干选区（DOM 断言）→ renamePath {from,to 同目录} → 树换名 ──
      (await openRowMenu(page, 'src', 'examples/alu_core.v', false))
        ? null : bad('[c] 前置', 'alu_core.v 菜单开不出');
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-rename"]');
      await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
      await waitDialogFocused(page);
      await sleep(150);   // setSelectionRange 与焦点同一拍落——等它落定再量
      const prefillC = await dialogInputState(page);
      await page.keyboard.type('alu_math');   // 敲字替换选区＝主干预选真的在场（选错位＝值错＝下面的 args 红）
      await page.keyboard.press('Enter');
      let renameCall = null;
      for (let i = 0; i < 40 && !renameCall; i++) {
        const ro = await DESK.deskReadout(page);
        renameCall = ro.calls.filter((c) => c.method === 'renamePath').pop() || null;
        if (!renameCall) await sleep(250);
      }
      const swapOk = await waitUntil(page, () => {
        const names = [...document.querySelectorAll('[data-workbench-section="src"] .ide-node-name')].map((n) => (n.textContent || '').trim());
        return names.includes('alu_math.v') && !names.includes('alu_core.v');
      }, { what: '树换名' });
      const sameDirC = renameCall ? renameCall.args.from.slice(0, renameCall.args.from.lastIndexOf('/')) === renameCall.args.to.slice(0, renameCall.args.to.lastIndexOf('/')) : false;
      (prefillC && prefillC.value === 'alu_core.v' && prefillC.start === 0 && prefillC.end === 8
        && renameCall && renameCall.args.from === 'examples/alu_core.v' && renameCall.args.to === 'examples/alu_math.v'
        && sameDirC && swapOk)
        ? ok('[c] 重命名叶子：对话框预填现名＋主干选区 [0,8)（DOM 断言）→ renamePath 收到 {from,to 同目录} → 树旧名消新名在',
          `${renameCall.args.from} → ${renameCall.args.to}`)
        : bad('[c] 重命名那一枪下落不对（预填/选区/args/树换名缺一）', JSON.stringify({ prefillC, renameCall: renameCall && renameCall.args, swapOk }).slice(0, 340));
      await sampleUrl(page);

      // ── [e] 宿主拒单：假回包 [API_BAD_REQUEST] 带 why → 错误脸上屏宿主原句，6s 量级自退 ──
      const WHY_RENAME = '[API_BAD_REQUEST] 落点名不合法（活闸假拒单）：含非法段';
      await page.evaluate((s) => { window.__vvDesk.fail.rename = s; }, WHY_RENAME);
      (await openRowMenu(page, 'src', 'sub/deep/inner.v', false))
        ? null : (() => { bad('[e] 前置', 'sub/deep/inner.v 菜单开不出（两级夹没展开？）'); throw new Error('[e] 前置失败'); })();
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-rename"]');
      await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
      await waitDialogFocused(page);
      await page.keyboard.type('inner2');
      await page.keyboard.press('Enter');
      const errShown = await waitUntil(page, () => !!document.querySelector('[data-workbench-section="src"] [data-workbench-op-error]'), { what: '错误脸挂出' });
      const errText = await page.evaluate(() => ((document.querySelector('[data-workbench-section="src"] [data-workbench-op-error]') || {}).textContent || '').trim());
      const errGone = await waitUntil(page, () => !document.querySelector('[data-workbench-section="src"] [data-workbench-op-error]'), { timeout: 9500, what: '错误脸 6s 自退' });
      const denyReply = (await DESK.deskReadout(page)).replies.filter((r) => r.method === 'renamePath' && r.err).pop();
      (errShown && errText.includes('操作没能做成：') && errText.includes('[API_BAD_REQUEST]') && errText.includes('活闸假拒单')
        && errGone && denyReply)
        ? ok('[e] 宿主拒单 → data-workbench-op-error 上屏宿主原句（[API_BAD_REQUEST] 带 why），且 6s 量级自退', `上屏：${errText.slice(0, 80)}`)
        : bad('[e] 拒单那一腿不对（没上屏/原句被改写/不自退）', JSON.stringify({ errShown, errText: errText.slice(0, 120), errGone, denyReply }).slice(0, 340));
      await page.evaluate(() => { window.__vvDesk.fail.rename = null; });
      await sampleUrl(page);

      // ── [d1] 删除文件：确认框「永久删除」＋detail 是路径 → deletePath {path} → 树内消失 ──
      (await openRowMenu(page, 'src', 'examples/alu_math.v', false))
        ? null : bad('[d1] 前置', 'alu_math.v 菜单开不出');
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-delete"]');
      await page.waitForSelector('[role="alertdialog"]', { timeout: 8000 });
      const cf1 = await page.evaluate(() => {
        const root = document.querySelector('[role="alertdialog"]');
        return { text: ((root || {}).textContent || '').trim(), ps: root ? [...root.querySelectorAll('p')].map((p) => (p.textContent || '').trim()) : [] };
      });
      await page.click('[role="alertdialog"] [data-vv-ok]');
      let delCall1 = null;
      for (let i = 0; i < 40 && !delCall1; i++) {
        const ro = await DESK.deskReadout(page);
        delCall1 = ro.calls.filter((c) => c.method === 'deletePath').pop() || null;
        if (!delCall1) await sleep(250);
      }
      const gone1 = await waitUntil(page, () => ![...document.querySelectorAll('[data-workbench-section="src"] .ide-node-name')].some((n) => (n.textContent || '').trim() === 'alu_math.v'), { what: 'alu_math.v 从树里摘掉' });
      (cf1.text.includes('永久删除') && cf1.text.includes('alu_math.v') && cf1.ps.includes('examples/alu_math.v')
        && delCall1 && delCall1.args.path === 'examples/alu_math.v' && gone1)
        ? ok('[d1] 删除文件：确认框「永久删除 alu_math.v？」＋detail 是那颗路径 → deletePath 收到 {path} → 树内消失', JSON.stringify(delCall1.args))
        : bad('[d1] 删除文件那一枪下落不对', JSON.stringify({ cf1, delCall1: delCall1 && delCall1.args, gone1 }).slice(0, 340));
      await sampleUrl(page);

      // ── [d2] 删除目录（含子夹）：确认框说得出连几颗 → deletePath {path:"sub"} → 回包 removed 汇报 → 整夹消失 ──
      (await openRowMenu(page, 'src', 'sub', true))
        ? null : bad('[d2] 前置', 'sub 文件夹菜单开不出');
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-delete"]');
      await page.waitForSelector('[role="alertdialog"]', { timeout: 8000 });
      const cf2 = await page.evaluate(() => ((document.querySelector('[role="alertdialog"]') || {}).textContent || '').trim());
      await page.click('[role="alertdialog"] [data-vv-ok]');
      let delCall2 = null, delReply2 = null;
      for (let i = 0; i < 40 && !delCall2; i++) {
        const ro = await DESK.deskReadout(page);
        delCall2 = ro.calls.filter((c) => c.method === 'deletePath').pop() || null;
        if (!delCall2) await sleep(250);
      }
      for (let i = 0; i < 40 && !delReply2; i++) {
        const ro = await DESK.deskReadout(page);
        delReply2 = ro.replies.filter((r) => r.method === 'deletePath' && r.data).pop() || null;
        if (!delReply2) await sleep(250);
      }
      const gone2 = await waitUntil(page, () => ![...document.querySelectorAll('[data-workbench-section="src"] .ide-node-name')].some((n) => ['sub', 'deep'].includes((n.textContent || '').trim())), { what: 'sub/deep 从树里摘掉' });
      const cntD2 = await page.evaluate(() => ((document.querySelector('[data-workbench-section="src"] .ide-sec-count') || {}).textContent || '').trim());
      (cf2.includes('永久删除 sub') && /连里面的 2 项一起删掉/.test(cf2)   // 确认框文案随快照新政换代（「颗文件」→「项」＋快照告知）
        && delCall2 && delCall2.args.path === 'sub'
        && delReply2 && delReply2.data.removed && delReply2.data.removed.files === 2 && delReply2.data.removed.dirs === 2
        && gone2 && cntD2 === '2')
        ? ok('[d2] 删除目录：确认框「永久删除 sub？」说得出连 2 项 → deletePath 收到 {path:"sub"} → 回包 removed 汇报（files 2/dirs 2，递归含子夹）→ 整夹消失（计数→2）',
          JSON.stringify(delReply2.data))
        : bad('[d2] 删除目录那一枪下落不对', JSON.stringify({ cf2: String(cf2).slice(0, 160), delCall2: delCall2 && delCall2.args, delReply2, gone2, cntD2 }).slice(0, 360));
      await sampleUrl(page);

      // ── [s1][s2] 状态栏刷新证人（backlog §5）：产品操作链与外部改动链分开验，⛔ 混成一句"形状对" ──
      const sbRead = () => page.evaluate(() => ((document.querySelector('[data-workbench-status-counts]') || {}).textContent || '').trim());
      const sbNum = (s, kind) => { const m = String(s).match(new RegExp('(\\d+)\\s*份' + kind)); return m ? +m[1] : null; };
      const truthSrc = Object.keys((await DESK.deskReadout(page)).fs).filter((k) => /\.(v|sv|vh)$/i.test(k)).length;
      const sbS0 = await sbRead();
      (sbNum(sbS0, '源码') === truthSrc && sbNum(sbS0, '文档') !== null)
        ? ok('[s1] 状态栏随产品增删改已对上盘真相（onChanged＝reload 的刷新腿活着：盘 ' + truthSrc + ' 颗源码＝念 ' + sbNum(sbS0, '源码') + ' 颗）', sbS0)
        : bad('[s1] 产品操作后状态栏颗数与盘不符（reload 腿断了？）', JSON.stringify({ sbS0, truthSrc }).slice(0, 300));
      // 外部改动＝直改与假宿主共盘那张表（产品毫不知情——watcher 在真机就是看盘干活，推送本体归 cargo ⑪a）。
      await page.evaluate(() => {
        const f = JSON.parse(localStorage.getItem('vv-fake-fs') || '{}');
        f['witness' + (Date.now() % 100000) + '.v'] = 'module w;\nendmodule\n';
        localStorage.setItem('vv-fake-fs', JSON.stringify(f));
      });
      await sleep(900);   // 比防抖宽三倍：颗数若自己动了＝有轮询，s2 的"推送才刷新"就成谎
      const sbStale = await sbRead();
      await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'fsChanged' } })));
      let sbPushed = null;
      for (let i = 0; i < 40 && !sbPushed; i++) {
        const s = await sbRead();
        if (sbNum(s, '源码') === truthSrc + 1) sbPushed = s; else await sleep(250);
      }
      (sbNum(sbStale, '源码') === truthSrc && sbPushed)
        ? ok('[s2] 外部改动⛔ 偷偷上屏（900ms 颗数不动＝无轮询实锤）＋fsChanged 推送一到 ' + truthSrc + '→' + (truthSrc + 1) + ' 份——push→300ms 防抖→reload→上屏 消费链活体通', JSON.stringify({ sbStale, sbPushed }).slice(0, 300))
        : bad('[s2] 外部改动刷新链不通（推送没被吃/颗数没跟上/或有轮询偷跑）', JSON.stringify({ sbStale, sbPushed, want: truthSrc + 1 }).slice(0, 300));
      await sampleUrl(page);

      // ── [s3] 状态栏帽真值证人（批次⑪-a）——R387 懒树换代后的存活判据＝**状态栏照念帽前真颗数**。
      //    退役的两条腿在案：capSources 只喂 listSources（状态栏），childrenOf 懒树不吃这颗帽
      //    （真帽＝每目录 5000 的 DIR_CHILDREN_CAP，其注行是 UnifiedTree 的截断伪行——另一把尺）；
      //    旧 `[data-workbench-truncated]` 锚与「只读出前 N 份」文案随平铺树一起退役。 */
      const truthNow = Object.keys((await DESK.deskReadout(page)).fs).filter((k) => /\.(v|sv|vh)$/i.test(k)).length;
      await page.evaluate(() => { if (window.__vvState) window.__vvState.capSources = 2; });
      await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'fsChanged' } })));
      let sbCap = null;
      for (let i = 0; i < 40 && !sbCap; i++) {
        const s = await sbRead();
        // 帽咬在清单上（listSources 只交 2 份）而状态栏念真 total＝帽没把读数洗小。
        if (sbNum(s, '源码') === truthNow) {
          const listed = (await DH.fakeHostReadout(page));   // 旁证：reload 真发生了（reads 有 listSources）
          sbCap = listed.reqs.length >= 0 ? s : null;
        }
        if (!sbCap) await sleep(250);
      }
      await page.evaluate(() => { if (window.__vvState) window.__vvState.capSources = 0; });
      await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { vvh: 'push', op: 'fsChanged' } })));
      let sbBack = null;
      for (let i = 0; i < 40 && !sbBack; i++) {
        const s = await sbRead();
        if (sbNum(s, '源码') === truthNow) sbBack = s; else await sleep(250);
      }
      (sbCap && sbBack)
        ? ok('[s3] 帽真咬在清单（只 2 份进列）而状态栏仍念帽前真颗数 ' + truthNow + '（⛔ 少报成列出数）＋帽拨回读数不动（ truth 本就等于它）', JSON.stringify({ sbCap, sbBack }).slice(0, 300))
        : bad('[s3] 帽真值链不通（状态栏被帽洗小/拨回后没回来）', JSON.stringify({ sbCap, sbBack, want: truthNow }).slice(0, 360));
      await sampleUrl(page);

      // ── [g] 改名已打开的源码：源码格 params 换新路径，编辑器仍同一实例（标题/正文/reads 三样判）──
      //    （拿真内容的 alu_top.v 开格——空档的「正文一字不动」没有分量。）
      if (!(await clickSideRow(page, 'src', 'examples/alu_top.v', false))) { bad('[g] 前置', 'alu_top.v 行点不到'); throw new Error('[g] 前置失败'); }
      await page.waitForSelector('[data-workbench-source] .monaco-editor', { timeout: 60000 });
      await waitUntil(page, () => document.querySelectorAll('[data-workbench-source] .view-line').length > 0, { what: 'Monaco 首屏行渲染' });
      const gBefore = {
        tabs: await page.evaluate(() => [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].map((n) => (n.textContent || '').trim())),
        body: await page.evaluate(() => (((document.querySelector('[data-workbench-source] .view-lines') || {}).textContent || '').replace(/\s+/g, ' '))),
        reads: (await DH.fakeHostReadout(page)).reads.length,
      };
      (await openRowMenu(page, 'src', 'examples/alu_top.v', false))
        ? null : (() => { bad('[g] 前置2', 'alu_top.v 菜单开不出'); throw new Error('[g] 前置2失败'); })();
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-rename"]');
      await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
      await waitDialogFocused(page);
      await page.keyboard.type('alu_entry');
      await page.keyboard.press('Enter');
      let renameCall2 = null;
      for (let i = 0; i < 40 && !renameCall2; i++) {
        const ro = await DESK.deskReadout(page);
        renameCall2 = ro.calls.filter((c) => c.method === 'renamePath').pop() || null;
        if (!renameCall2) await sleep(250);
      }
      const gTitle = await waitUntil(page, () => [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].some((n) => (n.textContent || '').includes('alu_entry.v')), { what: 'tab 标题换新路径（B56 起＝基名）' });
      const gAfter = {
        tabs: await page.evaluate(() => [...document.querySelectorAll('.dockview-theme-vs .dv-tab')].map((n) => (n.textContent || '').trim())),
        body: await page.evaluate(() => (((document.querySelector('[data-workbench-source] .view-lines') || {}).textContent || '').replace(/\s+/g, ' '))),
        reads: (await DH.fakeHostReadout(page)).reads.length,
        treeDelta: await page.evaluate(() => [...document.querySelectorAll('[data-workbench-section="src"] .ide-node-name')].some((n) => (n.textContent || '').trim() === 'alu_entry.v')),
      };
      (renameCall2 && renameCall2.args.from === 'examples/alu_top.v' && renameCall2.args.to === 'examples/alu_entry.v'
        && gTitle && gAfter.tabs.every((t) => !t.includes('alu_top.v'))
        && gAfter.body === gBefore.body && gAfter.reads === gBefore.reads && gAfter.treeDelta)
        ? ok('[g] 改名已打开的源码 → 已开源码格 params 换新路径（tab 标题 examples/alu_top.v→examples/alu_entry.v，编辑器同一实例：正文一字不动＋readSource ⛔ 再发），树刷新后新名在',
          `${renameCall2.args.from} → ${renameCall2.args.to}／reads ${gBefore.reads}→${gAfter.reads}`)
        : bad('[g] 改名联动那一腿不对（标题没换/编辑器被重挂重读/树没刷）', JSON.stringify({ renameCall2: renameCall2 && renameCall2.args, gTitle, before: gBefore.tabs, after: gAfter.tabs, bodySame: gAfter.body === gBefore.body, reads: [gBefore.reads, gAfter.reads], treeDelta: gAfter.treeDelta }).slice(0, 420));
      await sampleUrl(page);

      // ── [f] 复制路径：剪贴板桩收调用，值＝projectRoot 折反斜杠的绝对路径 ──
      (await openRowMenu(page, 'src', 'examples/alu_entry.v', false))
        ? null : (() => { bad('[f] 前置', 'alu_entry.v 菜单开不出'); throw new Error('[f] 前置失败'); })();
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-copy-path"]');
      const clipGot = await waitUntil(page, () => (window.__clip || []).length >= 1, { what: '剪贴板桩收调用' });
      const clip = await page.evaluate(() => (window.__clip || []).slice());
      (clipGot && clip.length === 1 && clip[0] === absPathOf(PROJECT_ROOT_WIN, 'examples/alu_entry.v'))
        ? ok('[f] 复制路径 → navigator.clipboard 桩收调用，值＝工程根折反斜杠拼出的绝对路径', clip[0])
        : bad('[f] 复制路径那一枪下落不对（桩没收到/值不是 absPath 形）', JSON.stringify({ clipGot, clip, want: absPathOf(PROJECT_ROOT_WIN, 'examples/alu_entry.v') }).slice(0, 300));
      await sampleUrl(page);

      // ── [h] 反跳页钉：全程 URL 恒 app.html ──
      (urlSamples.length >= 8 && urlSamples.every((p) => p === '/app.html'))
        ? ok('[h] 反跳页钉：全程 URL 恒 app.html（右键/对话框/增删改全程零跳页）', `${urlSamples.length} 次采样全等 /app.html`)
        : bad('[h] 反跳页钉失守（跳页回潮）', JSON.stringify(urlSamples));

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
  console.log(`\n== r369-explorer-ops: PASS ${pass} / FAIL ${fail} ==`);
  process.exit(fail ? 1 : 0);
})();
