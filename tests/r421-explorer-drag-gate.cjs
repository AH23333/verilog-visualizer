// R421 新增闸门：**资源管理器拖拽**（UnifiedTree 的 onMove 收口＋Ctrl 复制/冲突询问/拖到编辑区打开）
// 在浏览器里用假宿主跑通整条产品路径。用户验收缺陷 A 的活体证人——此前 onMove 从来没有活闸证过
// "真能起拖收口"（静态读代码三天也读不出 HTML5 DnD 在跑批环境/真壳里通不通，r60 那课的翻版）。
// ⚠ 真壳（Tauri）那半的根因不在 TS：tauri.conf windows[0] 缺 dragDropEnabled＝默认 true——Tauri
//   会**关掉 webview 自带的拖放处理**去发它自己的 drag-drop 事件（本壳⛔ 消费那颗事件，全仓 grep
//   无 onDragDropEvent），于是页内 HTML5 拖拽（react-dnd/arborist）在真窗口里整族起不了拖＝用户报
//   "缺最基本的拖拽"的真身。修法＝"dragDropEnabled": false（本批随 [1] 入账，vitest 钉在
//   ideShell.test.ts ①）；浏览器假宿主测不到那颗配置，所以这格由**配置钉＋本闸产品腿**两半合证。
//
//  [1] 拖根文件行进夹 → renamePath 收到 {from,to}＋源行从根层消失（移动真落盘＋树真失效重取）
//  [2] Ctrl 拖 → copyPath 收到（⛔ renamePath）＝复制腿；源行仍在根层、共盘两颗并存
//  [3] 拖夹进它自己的子夹 → 两发 RPC ⛔ 发出＋目标行 nodrop 禁止光标类在场（arborist canDrop 先挡；
//      类判据腿＝合成 dragstart/dragover 喂 UnifiedTree 自己的 capture handler——⛔ 骗 react-dnd 的
//      拖拽行为，只测自家视觉判据，带真 DataTransfer ⛔ 炸 HTML5Backend）
//  [4] 同名冲突 → showPick 询问：选「重命名」→ renamePath 落「clash 副本.v」（⛔ 静默顶掉）
//  [5] 同名冲突 → 选「覆盖」（只给文件→文件）→ copyPath 带 overwrite:true＋deletePath 删源＝
//      覆盖移动（⛔ 先删目标再移——移失败目标就丢了；copy+删失败面＝至多多一份拷贝）
//  [6] 同名冲突 → 选「取消」→ ⛔ 任何新 RPC、源行纹丝不动
//  [7] 拖文件行到编辑区 → openSource 链（A③续格）
//  [8] 全程无 pageerror、无 4xx/5xx（豁免口径照 r164）
//
// ⚑ 本闸 [3] 腿首跑抓出的**真产品 bug**（不是闸门落点被占——r60 那课的反面教材）：
//   UnifiedTree.invalidateDirs 的 [''] 支旧码全清缓存后只重取根——展开中的目录被清成空白＝
//   「根层文件移动/刷新后，开着的文件夹行内容凭空消失」。修法＝clearAndRefetch：根＋全部已载层
//   重取（可见目录保持可见，与非空支同语义）。首跑红→修→绿，这条腿是真证人。
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1644;   // 端口表现读：1620=r369 1621=r370 1641=r401 1643=r402——1644 空
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** u 节夹具：top.v＝[1] 移动腿；beta.v＝[2] 复制腿＋[5] 覆盖腿（拷进 sub 后根层仍在＝冲突在场）；
 *  clash.v/clash2.v＝[4] 重命名腿/[6] 取消腿（都与 sub/ 里同名）；sub/deep＝[3] 循环腿的隔代孙。 */
const seedFiles = () => ({
  'top.v': 'module top;\nendmodule\n',
  'beta.v': 'module beta;\nendmodule\n',
  'clash.v': 'module clash;\nendmodule\n',
  'clash2.v': 'module clash2;\nendmodule\n',
  'sub/alpha.v': 'module alpha;\nendmodule\n',
  'sub/clash.v': 'module clash_sub;\nendmodule\n',
  'sub/clash2.v': 'module clash2_sub;\nendmodule\n',
  'sub/deep/inner.v': 'module inner;\nendmodule\n',
  'parts/demo.djs': '{"cells":[]}',
});

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

const wire = (p, tag, perr, net) => {
  p.on('pageerror', (e) => perr.push(`[${tag}] ` + String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') perr.push(`[${tag} console] ` + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
  p.on('response', (r) => { if (r.status() >= 400) net.push(`[${tag}] ` + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
};

const waitUntil = (page, fn, { timeout = 8000, what } = {}) =>
  page.waitForFunction(fn, null, { timeout, polling: 150 }).catch(() => { console.log(`        (waitTimeout: ${what})`); return null; });

/** u 节行定位（data-workbench-u-node 稳定锚；id 形 'u:<rel>' / 'dir:u:<rel>'）。 */
const uRow = (page, id) => page.locator(`[data-workbench-section="u"] [data-workbench-u-node="${id}"]`);

/** 拖一颗 u 行到另一颗（HTML5 DnD：Playwright dragTo 走 CDP 原生拖放链，⛔ 合成事件骗 react-dnd）。
 *  opts.ctrl＝拖放全程按住 Ctrl（复制语义）。返回 desk 侧看到的最后一发 rename/copy 调用。 */
const dragRow = async (page, fromId, toId, opts = {}) => {
  const src = uRow(page, fromId);
  const dst = uRow(page, toId);
  await src.scrollIntoViewIfNeeded();
  await dst.scrollIntoViewIfNeeded();
  if (opts.ctrl) await page.keyboard.down('Control');
  try {
    await src.dragTo(dst, { timeout: 8000 });
  } finally {
    if (opts.ctrl) await page.keyboard.up('Control');
  }
  await sleep(400);
};

/** desk 账本里某方法的调用清单（args 原样）。 */
const deskCalls = async (page, method) => {
  const ro = await DESK.deskReadout(page);
  return (ro.calls || []).filter((c) => c.method === method).map((c) => c.args);
};

(async () => {
  let server = null, browser = null, fatal = null;
  const perr = [];
  const net = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    wire(page, 'p1', perr, net);
    await DH.installFakeHost(page, {
      seedId: 'r421' + Date.now(), tauri: true, files: seedFiles(),
      status: { projectRoot: 'D:\\demo\\proj' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await waitUntil(page, () => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:top.v"]'), { timeout: 30000, what: 'u 节根层行挂出' });

    // ── [1] 基础拖移：top.v → sub/ ──
    await dragRow(page, 'u:top.v', 'dir:u:sub');
    const mv1 = await deskCalls(page, 'renamePath');
    const gone1 = await page.evaluate(() => !document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:top.v"]'));
    const fs1 = (await DESK.deskReadout(page)).fs;
    (mv1.some((a) => a.from === 'top.v' && a.to === 'sub/top.v') && gone1 && fs1['sub/top.v'] !== undefined && fs1['top.v'] === undefined)
      ? ok('[1] 拖文件行进夹＝移动：renamePath 收到 {top.v→sub/top.v}＋共盘真值到位＋根层源行消失', JSON.stringify(mv1))
      : bad('[1] 拖移没走通（起拖失败/onMove 没接/RPC 形状不对）', JSON.stringify({ mv1, gone1, fsKeys: Object.keys(fs1) }));

    // ── [2] Ctrl 拖＝复制（VS Code 口径）：beta.v → sub/ ──
    const mvBefore = (await deskCalls(page, 'renamePath')).length;
    await dragRow(page, 'u:beta.v', 'dir:u:sub', { ctrl: true });
    const cp2 = await deskCalls(page, 'copyPath');
    const mv2 = await deskCalls(page, 'renamePath');
    const fs2 = (await DESK.deskReadout(page)).fs;
    const still2 = await page.evaluate(() => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:beta.v"]'));
    (cp2.some((a) => a.from === 'beta.v' && a.to === 'sub/beta.v') && mv2.length === mvBefore
      && still2 && fs2['beta.v'] !== undefined && fs2['sub/beta.v'] !== undefined)
      ? ok('[2] Ctrl 拖＝复制：copyPath 收到 {beta.v→sub/beta.v}＋⛔ renamePath＋源行仍在根层＋共盘两颗并存', JSON.stringify(cp2))
      : bad('[2] 复制腿没走通', JSON.stringify({ cp2, mvDelta: mv2.length - mvBefore, still2, fsKeys: Object.keys(fs2) }));

    // ── [3] 循环护栏：拖 sub 进它自己的孙夹 sub/deep（先确保两层开着让 deep 现形）──
    // ⚠ arborist 拖拽悬停目录会**自动展开**（VS Code 同款）——[1]/[2] 的 dragTo 路径可能已把
    //   sub/deep 开过；裸 click＝toggle＝会把已开的关上（r421 首跑红在这）。ensureOpen 幂等。
    const ensureOpen = async (id) => {
      const row = uRow(page, id);
      const open = await row.evaluate((el) => el.closest('[role="treeitem"]')?.getAttribute('aria-expanded') === 'true').catch(() => false);
      if (!open) await row.click();
    };
    await ensureOpen('dir:u:sub');
    await waitUntil(page, () => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="dir:u:sub/deep"]'), { timeout: 8000, what: 'deep 行现形' });
    await ensureOpen('dir:u:sub/deep');
    await waitUntil(page, () => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:sub/deep/inner.v"]'), { timeout: 8000, what: 'inner.v 行现形' });
    const rpcBefore3 = mv2.length + (await deskCalls(page, 'copyPath')).length;
    await dragRow(page, 'dir:u:sub', 'dir:u:sub/deep');
    const rpcAfter3 = (await deskCalls(page, 'renamePath')).length + (await deskCalls(page, 'copyPath')).length;
    const subStill = await page.evaluate(() => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="dir:u:sub"]'));
    // nodrop 视觉判据腿：合成 dragstart/dragover 喂 UnifiedTree 自己的 capture handler（⛔ 测 react-dnd
    // 行为——只测自家光标类；带真 DataTransfer 构造，HTML5Backend 的 setData ⛔ 炸）。
    const nodropHit = await page.evaluate(() => {
      const mk = (t) => new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
      const src = document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="dir:u:sub"]');
      const dst = document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="dir:u:sub/deep"]');
      if (!src || !dst) return 'row-missing';
      src.dispatchEvent(mk('dragstart'));
      dst.dispatchEvent(mk('dragover'));
      const hit = dst.classList.contains('ide-node-nodrop');
      src.dispatchEvent(mk('dragend'));
      const cleaned = !dst.classList.contains('ide-node-nodrop');
      return hit && cleaned ? 'ok' : `hit=${hit} cleaned=${cleaned}`;
    });
    (rpcAfter3 === rpcBefore3 && subStill && nodropHit === 'ok')
      ? ok('[3] 拖夹进自己子夹：两发 RPC ⛔ 发出＋源行纹丝不动＋目标行 nodrop 类挂上/摘净', `rpcΔ=${rpcAfter3 - rpcBefore3} nodrop=${nodropHit}`)
      : bad('[3] 循环腿没挡住', JSON.stringify({ rpcBefore3, rpcAfter3, subStill, nodropHit }));

    // ── [4] 同名冲突选「重命名」：clash.v → sub/（sub/clash.v 已在）──
    const mvBefore4 = (await deskCalls(page, 'renamePath')).length;
    await dragRow(page, 'u:clash.v', 'dir:u:sub');
    const pick4 = page.locator('[data-quick-pick="drag-conflict"]');
    const shown4 = await pick4.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    await page.locator('[data-quick-pick-item="rename"]').click().catch(() => { });
    await sleep(500);
    const mv4 = await deskCalls(page, 'renamePath');
    (shown4 && mv4.length === mvBefore4 + 1 && mv4[mv4.length - 1].from === 'clash.v' && mv4[mv4.length - 1].to === 'sub/clash 副本.v')
      ? ok('[4] 同名冲突→询问→重命名：renamePath 落「sub/clash 副本.v」（⛔ 静默顶掉）', JSON.stringify(mv4[mv4.length - 1]))
      : bad('[4] 重命名腿没走通（询问没弹/落名不对/没发枪）', JSON.stringify({ shown4, mv4: mv4.slice(mvBefore4) }));

    // ── [5] 同名冲突选「覆盖」：beta.v → sub/（sub/beta.v 是 [2] 拷出来的）──
    const cpBefore5 = (await deskCalls(page, 'copyPath')).length;
    const delBefore5 = (await deskCalls(page, 'deletePath')).length;
    await dragRow(page, 'u:beta.v', 'dir:u:sub');
    const shown5 = await page.locator('[data-quick-pick="drag-conflict"]').waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    await page.locator('[data-quick-pick-item="overwrite"]').click().catch(() => { });
    await sleep(600);
    const ro5 = await DESK.deskReadout(page);
    const cp5 = (ro5.calls || []).filter((c) => c.method === 'copyPath').map((c) => c.args);
    const del5 = (ro5.calls || []).filter((c) => c.method === 'deletePath').map((c) => c.args);
    const gone5 = await page.evaluate(() => !document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:beta.v"]'));
    (shown5 && cp5.length === cpBefore5 + 1 && cp5[cp5.length - 1].from === 'beta.v' && cp5[cp5.length - 1].to === 'sub/beta.v' && cp5[cp5.length - 1].overwrite === true
      && del5.length === delBefore5 + 1 && del5[del5.length - 1].path === 'beta.v' && gone5)
      ? ok('[5] 同名冲突→覆盖＝copy(overwrite:true)+删源：两发枪齐＋根层源行消失（⛔ 先删目标再移）', JSON.stringify({ cp: cp5[cp5.length - 1], del: del5[del5.length - 1] }))
      : bad('[5] 覆盖腿没走通', JSON.stringify({ shown5, cpDelta: cp5.length - cpBefore5, lastCp: cp5[cp5.length - 1], delDelta: del5.length - delBefore5, gone5 }));

    // ── [6] 同名冲突选「取消」：clash2.v → sub/（sub/clash2.v 已在）→ ⛔ 任何新 RPC、树不动 ──
    const rpcBefore6 = (await deskCalls(page, 'renamePath')).length + (await deskCalls(page, 'copyPath')).length + (await deskCalls(page, 'deletePath')).length;
    await dragRow(page, 'u:clash2.v', 'dir:u:sub');
    const shown6 = await page.locator('[data-quick-pick="drag-conflict"]').waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    await page.locator('[data-quick-pick-item="cancel"]').click().catch(() => { });
    await sleep(500);
    const rpcAfter6 = (await deskCalls(page, 'renamePath')).length + (await deskCalls(page, 'copyPath')).length + (await deskCalls(page, 'deletePath')).length;
    const still6 = await page.evaluate(() => !!document.querySelector('[data-workbench-section="u"] [data-workbench-u-node="u:clash2.v"]'));
    (shown6 && rpcAfter6 === rpcBefore6 && still6)
      ? ok('[6] 同名冲突→取消：⛔ 任何新 RPC＋源行纹丝不动', `rpcΔ=${rpcAfter6 - rpcBefore6}`)
      : bad('[6] 取消腿没守住', JSON.stringify({ shown6, rpcBefore6, rpcAfter6, still6 }));

    // ── [7] 拖文件行到编辑区＝打开：clash2.v → .ide-editor-host → readSource 链真发 ──
    // ⚠ 真 dragTo 独证（合成事件⛔ 当产品腿——测不到原生拖放链的落点分发）。诊断期的教训正本：
    //   HTML5Backend 对「拖拽中但脚下无 react-dnd target」的区域写 dropEffect='none'＝浏览器
    //   压根不发 drop；正解＝编辑区注册真 target（useDrop accept:'NODE'，DndProvider 上提根），
    //   ⛔ window 泡尾抢写 dropEffect 的 fixup——抢字段不是设计契约。
    const src = uRow(page, 'u:clash2.v');
    await src.scrollIntoViewIfNeeded();
    await src.dragTo(page.locator('[data-workbench-editor]'), { timeout: 8000 });
    await sleep(700);
    const rd7 = await deskCalls(page, 'readSource');
    const opened7 = await page.evaluate(() => !!document.querySelector('[data-workbench-source]'));
    (rd7.some((a) => a.path === 'clash2.v') && opened7)
      ? ok('[7] 拖文件行到编辑区＝打开：readSource 收到 clash2.v＋源码格真挂出', JSON.stringify(rd7))
      : bad('[7] 拖到编辑区没开格（共享拖拽态没写/editor host 没接 drop/readSource 没发）', JSON.stringify({ rd7, opened7 }));

    // ── [8] 屏幕之外：pageerror/4xx 记账（豁免＝浏览器隐式 /favicon.ico，口径照 r164）──
    const isImplicitFavicon = (s) => /404[\s\S]*\/favicon\.ico/.test(s);
    const realErr = perr.filter((s) => !isImplicitFavicon(s));
    const realNet = net.filter((s) => !/favicon\.ico/.test(s));
    (realErr.length === 0 && realNet.length === 0)
      ? ok('[8] 全程无 pageerror、无 4xx/5xx 资源', `真错 0 条（豁免隐式 favicon ${(perr.length - realErr.length) + (net.length - realNet.length)} 条）`)
      : bad('[8] 脏账', JSON.stringify({ realErr: realErr.slice(0, 3), realNet: realNet.slice(0, 3) }));
  } catch (e) {
    bad('FATAL', String(e).slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => { });
    if (server) server.kill('SIGTERM');
    UI.reapViteByPort(PORT);
  }
  console.log(`\n== r421 spike: ${pass} pass / ${fail} fail ==`);
  process.exit(fail > 0 ? 1 : 0);
})();
