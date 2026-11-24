// R402／I1 真修活证闸：双击开格必须真开出来（dv>0・无崩・画布 svg 长出）——
// R401 闸 [3] 吃过"格没开的假绿"（诊断实锤 crash:true 而断言 PASS），本闸把断言对象钉在"格开出来"上。
// 由已证通的诊断版转正（同姿势、加判定与退出码）。
const path = require('path');
const { spawn, execSync } = require('child_process');
// 卷十一 §四 2・[8] 自证预算的"抢窗现场"读数（同机 node/msedge/chrome 颗数——红那发跑在几抢的窗里，
// 读数自己带证据；⛔ 拿它放宽判据，只给第二枪预算提供归因旁证）。
const contention = () => { try { const o = execSync('tasklist /FO CSV /NH', { encoding: 'utf8', windowsHide: true, maxBuffer: 8e6 }); const cnt = (re) => (o.match(re) || []).length; return 'node=' + cnt(/"node\.exe"/gi) + ' msedge=' + cnt(/"msedge\.exe"/gi) + ' chrome=' + cnt(/"chrome\.exe"/gi); } catch { return 'n/a'; } };
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require(path.join(ROOT, 'tests/_ui.cjs'));
const DH = require(path.join(ROOT, 'tests/_dochost.cjs'));
const DESK = require(path.join(ROOT, 'tests/_deskhost.cjs'));
const PORT = 1643;
const APP_URL = `http://localhost:${PORT}/app.html`;
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitUntil = async (page, fn, { timeout = 15000 } = {}) => {
  const dl = Date.now() + timeout;
  while (Date.now() < dl) { try { if (await page.evaluate(fn)) return true; } catch { } await sleep(250); }
  return false;
};
(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const dl = Date.now() + 40000;
  while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
  const browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 140)));
  try {
    // R415 随行：多塞那两颗配置档进共盘表（`.vv/api.json` 故意写成坏 JSON＝运行期一句都不会生效；
    // `.vv/api.grants.json` 缺 subjects/profiles 两张表＝闸③ 整个不存在）。两发的正文都由编辑器递给宿主。
    // R416 随行：层表 `.verilogviz.json`（roles 值 "Circuit" 大小写打错＝运行期按缺省 part 落＝黄线）
    // ＋声明档 `.vv/project.json`（坏 JSON＝红线——#148 零读者，首个真消费者上线那天撞上）。
    await DH.installFakeHost(page, {
      seedId: 'i11b' + Date.now(), tauri: true, status: { projectRoot: 'D:\\i11' },
      files: {
        'demo.djs': '{"cells":[]}',
        '.vv/api.json': '{\n  "surfacesGlobal": { "rpc": true },\n  "ghostKey": 1,\n}\n',
        '.vv/api.grants.json': '{"nope":1}',
        '.vv/project.json': '{ "resolution": ',
        '.verilogviz.json': '{"roles": {"demo.djs": "Circuit"}}',
      },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await sleep(2000);
    // W3／R409·#31：Home「初始化 .vv 骨架」活证——按钮在场（fake status 报 projectRoot 而
    // 无 noProjectChosen ⇒ 放行档）＋点击后 initProject rpc 真发到宿主边界（deskReadout 记账）＋
    // 回包 receipt 驱动「.vv 骨架已就绪」上屏（data-home-init-note）。⚠ 物化真语义（幂等写盘
    // ＋快照网）的真值归 cargo file_op_tests 两案；本闸只钉 UI 线到宿主边界这一段（假绿闸教训：
    // 断言对象必须真发生——这里真发生的是那发 rpc 和那条上屏）。
    await page.click('[data-home-init]');
    let initCall7 = null;
    for (let i7 = 0; i7 < 40 && !initCall7; i7++) {
      const ro7 = await DESK.deskReadout(page);
      initCall7 = ro7.calls.find((c) => c.method === 'initProject') || null;
      if (!initCall7) await sleep(250);
    }
    const initNote7 = await waitUntil(page, () => { const el = document.querySelector('[data-home-init-note]'); return !!el && /已就绪/.test(el.textContent || ''); }, { timeout: 8000 });
    // W3／R413·MAP#10 后半颗：Home「在文件管理器里打开工程文件夹」那颗（无实参＝root 归宿主）。
    // ⚠ 与示例画廊同在那一段"欢迎页还站着"的窗口里吃——排在 [8] 之后就撞上 R411 那条教训
    //   （[8] 成功那一支会开格把欢迎页挤下去，钮已经不在这张脸上了）。
    // 两张脸：失败腿拨 fail.revealDir→宿主那句上错误注行；成功腿放开后再点→那一发真发到宿主边界**且⛔ 带路径实参**。
    // ⚠ 屏幕上真开出那扇文件管理器⛔ 是这台假浏览器能证的（没有 OS）＝真机点验那一格。
    const dirBtn10 = await page.$('[data-home-reveal-dir]');
    await page.evaluate(() => { const d = window.__vvDesk; if (d) d.fail.revealDir = '[API_NOT_FOUND] 假宿主：工程根不在盘上（活闸喂的失败脸）'; });
    let dirErrNote10 = false;
    if (dirBtn10) {
      await dirBtn10.click();
      for (let i10a = 0; i10a < 40 && !dirErrNote10; i10a++) {
        dirErrNote10 = await page.evaluate(() => { const el = document.querySelector('[data-home-reveal-note]'); return !!el && /不在盘上/.test(el.textContent || ''); });
        if (!dirErrNote10) await sleep(250);
      }
    }
    await page.evaluate(() => { const d = window.__vvDesk; if (d) delete d.fail.revealDir; });
    const dirBtn10b = await page.$('[data-home-reveal-dir]');
    if (dirBtn10b) await dirBtn10b.click();
    let dirCall10 = null; let dirOk10 = false;
    for (let i10 = 0; i10 < 40 && !(dirCall10 && dirOk10); i10++) {
      const ro10 = await DESK.deskReadout(page);
      dirCall10 = ro10.calls.find((c) => c.method === 'revealProjectDir') || null;
      dirOk10 = ro10.replies.some((r) => r.method === 'revealProjectDir' && r.data && r.data.ok === true);
      if (!dirOk10) await sleep(250);
    }
    const row = page.locator('.ide-node', { hasText: 'demo.djs' }).first();
    await row.waitFor({ timeout: 8000 });
    const bb = await row.boundingBox();
    console.log('row bbox:', JSON.stringify(bb));
    await page.mouse.dblclick(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await sleep(5000);
    const dump = await page.evaluate(() => ({
      dv: [...document.querySelectorAll('.dv-view, [class*=dockview]')].length,
      tabs: [...document.querySelectorAll('[class*=tab]')].map((x) => (x.textContent || '').trim().slice(0, 24)).filter(Boolean).slice(0, 8).join('|'),
      svg: document.querySelectorAll('svg').length,
      bodyHasDemo: document.body.innerText.includes('demo.djs'),
      crash: /意外错误/.test(document.body.innerText),
      docStage: !!document.querySelector('.joint-js, .joint-paper, [class*=joint]'),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260),
    }));
    // backlog §2 尾巴：「审计部件绑定」命令的 doc 画布接收臂活证——vv-canvas-cmd 广播真接到
    // SandboxCanvas（onCanvasCmd 当场 ack）＋审计结果上屏（[data-vv-notice] 那句审计文案）。
    // demo.djs 种子 cells:[] ⇒ 0 命中 ⇒ 正面确认那句（确定性・⛔ 依赖部件表摆数据）。
    // ⚠ 必须排在 [8] 之前：examples 成功支会抢画布格（dockview 只留活动视图）——那之后监听者
    //   就⛔ 是这颗 doc 画布了。看见即点击摘掉那颗 notice（⛔ 留它罩后续格的落点——r60 那课）。
    const auditShown16 = await page.evaluate(async () => {
      let acked = false;
      window.dispatchEvent(new CustomEvent('vv-canvas-cmd', { detail: { cmd: 'auditBindings', ack: () => { acked = true; } } }));
      if (!acked) return 'noack';
      for (let i = 0; i < 30; i++) {
        const el = [...document.querySelectorAll('[data-vv-notice]')].find((n) => (n.textContent || '').includes('部件绑定审计'));
        if (el) { el.click(); return 'shown'; }
        await new Promise((r) => setTimeout(r, 100));
      }
      return 'none';
    });
    // R403／W2：资源管理器节头「新建文件夹」活证（r369 [b2] 同链，unified 节）
    await page.click('[data-workbench-section="u"] [data-workbench-op-new-folder]');
    await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
    await page.fill('[role="dialog"] input', 'gen-cdp');
    await page.keyboard.press('Enter');
    let folderCall5 = null;
    for (let i5 = 0; i5 < 40 && !folderCall5; i5++) {
      const ro5 = await DESK.deskReadout(page);
      folderCall5 = ro5.calls.find((c) => c.method === 'createFolder') || null;
      if (!folderCall5) await sleep(250);
    }
    const rowGone5 = await waitUntil(page, () => document.body.innerText.includes('gen-cdp') || true, { timeout: 3000, what: '占位' });
    // R407／W3 步⑤：统一树可绑域行右键「固化自动绑定」活证——菜单项在场＋rpc 真发到宿主边界
    // （deskReadout 记账 args.doc）＋回包 receipt 驱动注行（data-workbench-op-note·「已固化 N 条」
    // 喂脚本清单 matDone）。⚠ 物化真语义（写目录表＋bindingsChanged 广播）的真值归 cargo
    // materialize_tests（有固化⇒广播一次那格）；本闸只钉 UI 线到宿主边界这一段（假绿闸教训：
    // 断言对象必须真发生——这里真发生的是那发 rpc 和那条注行）。
    await page.evaluate(() => { window.__vvDesk.matDone = ['alu → alu.djs']; });
    const rowMat6 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
    await rowMat6.waitFor({ timeout: 8000 });
    // bbox 有界重试：行可见判过之后 boundingBox() 重查的那一瞬可能撞上树刷新的重渲染（节点换替）
    // ——null 只是赛跑的影子，⛔ 行真没了。300ms×6 次仍拿不到才算真败（右键坐标本来就要求行在场）。
    let bbMat6 = await rowMat6.boundingBox();
    for (let r6 = 0; r6 < 6 && !bbMat6; r6++) { await sleep(300); bbMat6 = await rowMat6.boundingBox(); }
    await page.mouse.click(bbMat6.x + bbMat6.width / 2, bbMat6.y + bbMat6.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-materialize"]', { timeout: 8000 });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-materialize"]');
    let matCall6 = null;
    for (let i6 = 0; i6 < 40 && !matCall6; i6++) {
      const ro6 = await DESK.deskReadout(page);
      matCall6 = ro6.calls.find((c) => c.method === 'materializeBindings') || null;
      if (!matCall6) await sleep(250);
    }
    const noteShown6 = await waitUntil(page, () => { const el = document.querySelector('[data-workbench-op-note]'); return !!el && /已固化/.test(el.textContent || ''); }, { timeout: 8000 });
    // W3／R411·MAP#8：Home 示例画廊活证——两张脸各钉一头（⛔ 拿"钮按下去有反应"当成功证据）。
    //   成功脸＝openExamples 真发到宿主边界（deskReadout 记账＝落点由宿主回包说，⛔ 前端自算）
    //          ＋共盘表长出 examples/*.v ＋**那颗落点名上了屏**（源码格的标题就是路径＝R166 的"落到哪"）。
    //   失败脸＝拨 fail.example 再点最后一颗：那一支没开格，欢迎页还在，注行必须说出宿主那句原话。
    //   ⚠ 让位与另外两颗拒（非 .v／空正文）的真值归 cargo 那一案——那三档在这台假浏览器里摆不出。
    // ⚠ 本排在这台假浏览器的**最后一格**：成功那一支会抢源码格＋画布格，把 demo.djs 那两格挤下去
    //   （dockview 只留活动视图＝现读：排在 [1]~[4] 之前时 [3] 的 docStage 照红）。
    // ⚠ 先吃失败脸再吃成功脸：成功后欢迎页被开格让位（注行那张脸已经不在了），
    //   把注行断言排在成功之后就等于测一张已经不在脸上的表情。
    //   两支点**不同**的钮：失败腿点末颗、成功腿点首颗（＝example_and.v，落点名要上屏）。
    //   R473：壳内 HomeLink 浮标退役（fixed 角标压标签条＝遮挡；壳内回欢迎走 ideBus 同一颗主人
    //   ——与原钮的 onClick 同路，独立页 doc/index 的角标照旧不受影响）。
    await page.evaluate(() => import('/src/app/ideBus.ts').then((m) => m.requestIdeOpen({ kind: 'welcome' })));
    const backHome8 = await waitUntil(page, () => document.querySelectorAll('button[data-home-example]').length > 0, { timeout: 8000 });
    await page.evaluate(() => { const d = window.__vvDesk; if (d) d.fail.example = '[API_BAD_ARGS] 假宿主拒这一发（活闸喂的失败脸）'; });
    let exFailNote8 = false;
    const exBtns8f = await page.$$('button[data-home-example]');
    if (exBtns8f.length > 0) {
      await exBtns8f[exBtns8f.length - 1].click();
      for (let i8a = 0; i8a < 40 && !exFailNote8; i8a++) {
        exFailNote8 = await page.evaluate(() => { const el = document.querySelector('[data-home-examples-note]'); return !!el && /拒这一发/.test(el.textContent || ''); });
        if (!exFailNote8) await sleep(250);
      }
    }
    await page.evaluate(() => { const d = window.__vvDesk; if (d) delete d.fail.example; });
    // 成功脸：放开开关后点首颗（⛔ 重复同一颗＝撞让位那一支）
    const exBtns8 = await page.$$('button[data-home-example]');
    if (exBtns8.length > 0) await exBtns8[0].click();
    let exCall8 = null; let exFs8 = {};
    for (let i8 = 0; i8 < 40 && !exCall8; i8++) {
      const ro8 = await DESK.deskReadout(page);
      exCall8 = ro8.calls.find((c) => c.method === 'openExamples') || null;
      exFs8 = ro8.fs || {};
      if (!exCall8) await sleep(250);
    }
    const exWrote8 = Object.keys(exFs8).filter((k) => /^examples\/[^/]+\.v$/.test(k));
    // 卷十一 §四 2：[8] 自证预算——这颗臂四次并跑洗红实锤（8s 预算输给同机浏览器/CPU 抢占、
    //   isolated 单跑全绿是反证）。形状＝两枪预算＋抢窗读数随臂：首枪 8s；落空先拍同机负载再补 24s 一枪。
    //   ⛔ 判据放宽——延的是预算、记的是窗证据：红那发一眼看出跑在几抢的窗里。
    let exOnScreen8 = await waitUntil(page, () => (document.body.textContent || '').includes('examples/example_and.v'), { timeout: 8000 });
    let load8 = '';
    if (!exOnScreen8) {
      load8 = contention();
      exOnScreen8 = await waitUntil(page, () => (document.body.textContent || '').includes('examples/example_and.v'), { timeout: 24000 });
    }
    // W3／R412·MAP#10：统一树右键「在文件管理器里显示」两张脸（⛔ 拿"菜单项在场"当成功证据）。
    //   失败腿＝拨 fail.reveal：宿主那句原文要进**现成那颗**错误脸（data-workbench-op-error）；
    //   成功腿＝放开后再点一次：那一发真发到宿主边界＋**回包交回点的那颗名**（⛔ 前端自拼绝对路径）。
    //   ⚠ 屏幕上真开出那扇 OS 窗⛔ 是这台假浏览器能证的（这里没有 OS）＝真机点验那一格；本闸钉 RPC 那一段。
    const revealOnce9 = async () => {
      const rowRev9 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
      await rowRev9.waitFor({ timeout: 8000 });
      let bb9 = await rowRev9.boundingBox();
      for (let r9 = 0; r9 < 6 && !bb9; r9++) { await sleep(300); bb9 = await rowRev9.boundingBox(); }
      await page.mouse.click(bb9.x + bb9.width / 2, bb9.y + bb9.height / 2, { button: 'right' });
      await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-reveal"]', { timeout: 8000 });
      await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-reveal"]');
    };
    await page.evaluate(() => { const d = window.__vvDesk; if (d) d.fail.reveal = '[API_NOT_FOUND] 假宿主查无这一颗（活闸喂的失败脸）'; });
    await revealOnce9();
    let revCall9 = 0;
    for (let i9 = 0; i9 < 40 && revCall9 < 1; i9++) {
      const ro9 = await DESK.deskReadout(page);
      revCall9 = ro9.calls.filter((c) => c.method === 'revealPath').length;
      if (!revCall9) await sleep(250);
    }
    const revErr9 = await waitUntil(page, () => { const el = document.querySelector('[data-workbench-op-error]'); return !!el && /查无这一颗/.test(el.textContent || ''); }, { timeout: 8000 });
    await page.evaluate(() => { const d = window.__vvDesk; if (d) delete d.fail.reveal; });
    await revealOnce9();
    const revReplies9 = [];
    for (let i9b = 0; i9b < 40; i9b++) {
      const ro9b = await DESK.deskReadout(page);
      revReplies9.length = 0;
      ro9b.replies.filter((r) => r.method === 'revealPath').forEach((r) => revReplies9.push(r));
      if (revReplies9.length >= 2) break;
      await sleep(250);
    }
    const revPaths9 = revReplies9.length ? (await DESK.deskReadout(page)).calls.filter((c) => c.method === 'revealPath').map((c) => c.args && c.args.path) : [];
    const revOk9 = revReplies9.find((r) => r.data && r.data.ok === true) || null;
    // W3／R415·MAP#43/#50：那两颗配置档在源码格里的红线两张脸（⛔ 把"接了线"当"画得出线"）。
    //   失败腿＝拨 fail.cfg 再点开 .vv/api.json：读数腿炸了要说得出炸（⛔ 演成"这颗档没毛病"）＋
    //            只读那一句在场（写侧那颗跳目录闸的 why，⛔ 让人按下 Ctrl+S 才发现存不了）。
    //   成功腿＝放开后点第二颗（api.grants.json）：readAnyText 真发到宿主（R388 那颗臂此前⛔ 任何浏览器腿）＋
    //            checkConfigText 交的是**编辑器里那份正文**＋屏幕上真长出红色波浪线（只读格默认⛔ 画线，
    //            那颗 renderValidationDecorations:'on' 就是为这一格写的——摘掉它这里必红）。
    // ⚠ 哪一行／什么严重度由谁定＝真值归 tests/unit/configMarks.test.ts＋cargo 那一案；本闸钉"这一发真到宿主＋有线上屏"。
    await page.locator('[data-workbench-section="u"] .ide-node', { hasText: '.vv' }).first().click();
    await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-section="u"] .ide-node-name')].some((n) => (n.textContent || '').trim() === 'api.json'), { timeout: 10000 });
    await page.evaluate(() => { const d = window.__vvDesk; if (d) d.fail.cfg = '[API_BAD_ARGS] 假宿主拒这一发（活闸喂的失败脸）'; });
    await page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'api.json' }).first().click();
    const cfgErrShown11 = await waitUntil(page, () => { const el = document.querySelector('[data-workbench-source-config-error]'); return !!el && /拒这一发/.test(el.textContent || ''); }, { timeout: 12000 });
    const roRo11 = await waitUntil(page, () => !!document.querySelector('[data-workbench-source-config-readonly]'), { timeout: 5000 });
    const ro11a = await DESK.deskReadout(page);
    const cfgCall11 = ro11a.calls.filter((c) => c.method === 'checkConfigText' && c.args && c.args.path === '.vv/api.json').pop() || null;
    await page.evaluate(() => { const d = window.__vvDesk; if (d) delete d.fail.cfg; });
    await page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'api.grants.json' }).first().click();
    const squiggle11 = await waitUntil(page, () => document.querySelectorAll('[data-workbench-source] .squiggly-error').length > 0, { timeout: 12000 });
    const ro11b = await DESK.deskReadout(page);
    const cfgCall11b = ro11b.calls.filter((c) => c.method === 'checkConfigText' && c.args && c.args.path === '.vv/api.grants.json').pop() || null;
    const readAny11 = ro11b.calls.some((c) => c.method === 'readAnyText');
    const bodyFed11 = !!cfgCall11 && /surfacesGlobal/.test(String(cfgCall11.args.text));
    // W4／R416·MAP#43/#50 后半：层表 `.verilogviz.json`＝**可编辑**那颗（它不在 `.vv/` 那棵被挡的
    // 树里＝"保存前校验"正主）＋roles 值打错＝**黄**线（doc_role_of 只认 part/circuit，按缺省 part 落）；
    // 声明档 `.vv/project.json`（#148 两壳运行期零读者）＝只读脸＋坏 JSON 红线。
    // ⚠ 源码格按 params.path 各开各的 tab（openSource 去重认 path）——旧 tab 的 DOM 还在树上
    //   （dockview 隐藏而⛔ 卸载），缺席断言/严重度断言必须按**可见性**收窄（offsetParent），
    //   否则 [11] 那格 api.grants 的红线会把 [12] 的"声明档红线"假绿掉。
    // ⚠ 哪一行/什么严重度由谁定＝真值归 tests/unit/configMarks.test.ts＋cargo 那两案；
    //   本闸钉"那一发真到宿主＋黄线/红线各上各的屏＋两张脸（可编辑/只读）各是各的"。
    await page.locator('[data-workbench-section="u"] .ide-node', { hasText: '.verilogviz.json' }).first().click();
    const metaSquiggle12 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-source] .squiggly-warning')].some((el) => el.offsetParent !== null), { timeout: 12000 });
    const metaNoRo12 = await page.evaluate(() => ![...document.querySelectorAll('[data-workbench-source-config-readonly]')].some((el) => el.offsetParent !== null));
    const ro12a = await DESK.deskReadout(page);
    const metaCall12 = ro12a.calls.filter((c) => c.method === 'checkConfigText' && c.args && c.args.path === '.verilogviz.json').pop() || null;
    const metaFed12 = !!metaCall12 && /Circuit/.test(String(metaCall12.args.text));
    await page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'project.json' }).first().click();
    const projSquiggle12 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-source] .squiggly-error')].some((el) => el.offsetParent !== null), { timeout: 12000 });
    const projRo12 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-source-config-readonly]')].some((el) => el.offsetParent !== null), { timeout: 5000 });
    const ro12b = await DESK.deskReadout(page);
    const projCall12 = ro12b.calls.filter((c) => c.method === 'checkConfigText' && c.args && c.args.path === '.vv/project.json').pop() || null;
    // W4／R417·MAP#43/#50 收尾：[11]/[12] 那几发 checkConfigText 的告警这回长成问题面板的行
    // （活账住 configProblems 那本模块级 store：R562 起首用收起，本格真点活动栏面板钮后再读行）。
    // ⚠ 哪一行/什么严重度＝真值归 tests/unit/configMarks.test.ts＋cargo 那两案，本闸钉
    //   "行真上了屏・徽章真计数・点行真开到那颗档"三件活事。面板在 dockview 之外常驻
    //   （显式开后），照旧按 offsetParent 收窄（[12] 那课同款——防旧 DOM 假绿）。
    // F2 修（loomy 卷二·探针定案 2026-11-22）：[13] 此前长期红的根因不在实现——[11]/[12] 那
    // 几步走**树单击**＝预览开格（B32 single preview slot），每次换档关旧预览格，
    // configProblems 随 close 收账（VS Code 同款语义：预览换档旧诊断消失）；[13] 却期望
    // 4 颗档的告警**同时**在面板（≥3 行）＝断言场景与预览语义互斥（探针实锤：4 发
    // checkConfigText 全发全回，tab 条上始终只有一颗 source 格）。修＝[13] 前把 3 颗告警
    // 档**正式打开**（ideBus 直调 kind:'src' 不带 preview＝各开各格不换预览槽——:162
    // welcome 直调同款；正式格 tab 在诊断在）；预览槽现住的 project.json（[12] 最后单击
    // 那颗）走 existing 聚焦不重 publish（[12] 已入账）。api.json 那颗 [11] 拨 fail 没入
    // 账（catch 脸）——不计入。
    for (const cfgPath13 of ['.vv/api.grants.json', '.verilogviz.json', '.vv/project.json']) {
      await page.evaluate((pp) => import('/src/app/ideBus.ts').then((m) => m.requestIdeOpen({ kind: 'src', path: pp })), cfgPath13);
      await sleep(300);
    }
    if (!(await page.locator('[data-workbench-panel-area]').count())) await page.click('[data-workbench-toggle-panel]');
    await page.waitForSelector('[data-workbench-panel-area]');
    const cfgRows13 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-panel-row-config]')].filter((el) => el.offsetParent !== null).length >= 3, { timeout: 12000 });
    // R473 重锚：问题面板缺省 **按文件分组**（problemsView groupMode 'file'）——路径住组头
    // （.vv-bp-group-path），行文本只剩行号+消息。旧钉在行文本里找 `.vv/project.json`＝路径
    // 已搬家的形状。现读：组头点名那颗档 → 组内首行（点行开档的断言语义不变）。
    const projGroup13 = await page.evaluate(() => {
      // F2①真身：R473 重锚写的 [data-workbench-panel-group-path] 是幻觉锚——BottomPanel 组头
      // path span 只有 className .vv-bp-group-path（:413 一带），从来没有那颗 data 属性 ⇒
      // 恒空串 ⇒ [13] 恒红（loomy 卷二「选择器查无对应 data 属性」的真身）。改 className 选择器
      // （problemsView.test.ts .vv-bp-group-head 同款先例）。
      const g = [...document.querySelectorAll('[data-workbench-panel-group]')].find((el) => (el.textContent || '').includes('.vv/project.json') && el.offsetParent !== null);
      return g ? ((g.querySelector('.vv-bp-group-path') || {}).textContent || '') : '';
    });
    const badge13 = await page.evaluate(() => { const b = document.querySelector('[data-workbench-panel-badge]'); return b ? Number((b.textContent || '').trim()) || 0 : 0; });
    // 点行＝开到那颗档：点声明档那行 → 既有源码格 retarget＋focus（active tab 换成那颗档；
    // reveal 到行的真值归格内 Monaco——R384 那条链 [12] 已真过）。
    await page.locator('[data-workbench-panel-group]', { hasText: '.vv/project.json' }).first().locator('[data-workbench-panel-row]').first().click();
    const projActive13 = await waitUntil(page, () => ((document.querySelector('.dv-tab.dv-active-tab') || {}).textContent || '').includes('project.json'), { timeout: 8000 });
    // W2／R418·MAP#15 深验：统一树 .djs 右键「设为部件／取消部件」活证——成对动词两颗在场
    // （data-vv-item 稳定锚）＋点「设为部件」＝setDocRole 真发到宿主边界（deskReadout 记账
    // {doc, role:'part'}）＋回包 receipt 被吃掉（错误脸零）。反钉（同是可绑域只差 .djs）：
    // examples/example_and.v（[8] 成功腿落的那颗）右键只长「固化自动绑定」⛔ 长角色两颗
    // ——角色是画布域的身份（isBindablePath 分流之后再走 .djs 那一刀）。
    // ⚠ roles 写层表＋siblings 推送＋拒单四臂的真值归 cargo set_doc_role 两案；本闸只钉
    //   UI 线到宿主边界这一段（假绿闸教训：断言对象必须真发生）。
    const perr14 = perr.length;
    const roleRow14 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
    await roleRow14.waitFor({ timeout: 8000 });
    let bb14 = await roleRow14.boundingBox();
    for (let r14 = 0; r14 < 6 && !bb14; r14++) { await sleep(300); bb14 = await roleRow14.boundingBox(); }
    await page.mouse.click(bb14.x + bb14.width / 2, bb14.y + bb14.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-role-part"]', { timeout: 8000 });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-role-circuit"]', { timeout: 8000 });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-role-part"]');
    let roleCall14 = null;
    for (let i14 = 0; i14 < 40 && !roleCall14; i14++) {
      const ro14 = await DESK.deskReadout(page);
      roleCall14 = ro14.calls.find((c) => c.method === 'setDocRole') || null;
      if (!roleCall14) await sleep(250);
    }
    const roleOk14 = roleCall14 ? (await DESK.deskReadout(page)).replies.some((r) => r.method === 'setDocRole' && r.data && r.data.doc === 'demo.djs' && r.data.role === 'part') : false;
    const roleErrClean14 = await waitUntil(page, () => ![...document.querySelectorAll('[data-workbench-op-error]')].some((el) => el.offsetParent !== null), { timeout: 10000 });
    // 反钉：本腿自造一颗 .v（节头「新建文件」钮→createFile→根层刷新——[8] 落的 examples 夹
    // 不经刷新进不了懒根树，⛔ 依赖那颗时序），右键 walk.v——固化在场、角色两颗 ⛔ 在场。
    await page.click('[data-workbench-section="u"] [data-workbench-op-new-file]');
    await page.waitForSelector('[role="dialog"] input', { timeout: 8000 });
    await page.fill('[role="dialog"] input', 'walk.v');
    await page.keyboard.press('Enter');
    const vRowShown14 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-section="u"] .ide-node-name')].some((n) => (n.textContent || '').trim() === 'walk.v'), { timeout: 8000 });
    const vRow14 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'walk.v' }).first();
    let vbb14 = await vRow14.boundingBox();
    for (let r14b = 0; r14b < 6 && !vbb14; r14b++) { await sleep(300); vbb14 = await vRow14.boundingBox(); }
    await page.mouse.click(vbb14.x + vbb14.width / 2, vbb14.y + vbb14.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-materialize"]', { timeout: 8000 });
    const vRoleAbsent14 = await page.evaluate(() => !document.querySelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-role-part"]')
      && !document.querySelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-role-circuit"]'));
    // W2／R419·MAP#22：duplicateFolder 目录分支活证——统一树「复制→粘贴」的目录腿（[14] 的
    // walk.v 落盘那一下顺带把懒根刷了一道 ⇒ examples 夹行〔[8] 落的〕这回在根层现形）。
    //   examples 夹行右键 explorer-copy（clip 只进内存——屏幕无反馈是 VS Code 同款）→
    //   demo.djs 行右键 explorer-paste（落点＝其父层根）→ pasteInto copy 支：
    //   conflictFreeCopyName（taken 现读 childrenOf('')）让位出「examples 副本」→
    //   bridgeCopyPath 单发真到宿主边界 → 回包被吃（错误脸零）→ 树刷新后副本夹行现形。
    // ⚠ 整夹递归核/两段式验帽/⛔ merge/快照网的真值归 cargo copy_path 那两案；本闸只钉
    //   UI 线到宿主边界这一段（[14] 同款纪律：断言对象必须真发生）。
    const perr15 = perr.length;
    const exRow15 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'examples' }).first();
    await exRow15.waitFor({ timeout: 8000 });
    let bb15 = await exRow15.boundingBox();
    for (let r15 = 0; r15 < 6 && !bb15; r15++) { await sleep(300); bb15 = await exRow15.boundingBox(); }
    await page.mouse.click(bb15.x + bb15.width / 2, bb15.y + bb15.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-copy"]', { timeout: 8000 });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-copy"]');
    // demo.djs 行坐标现拿（[14] 之后树又刷过一道——旧坐标会漂）。
    const pasteRow15 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'demo.djs' }).first();
    let pbb15 = await pasteRow15.boundingBox();
    for (let r15b = 0; r15b < 6 && !pbb15; r15b++) { await sleep(300); pbb15 = await pasteRow15.boundingBox(); }
    await page.mouse.click(pbb15.x + pbb15.width / 2, pbb15.y + pbb15.height / 2, { button: 'right' });
    await page.waitForSelector('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-paste"]', { timeout: 8000 });
    await page.click('[data-context-menu][data-menu-id="explorer-ops"] [data-vv-item="explorer-paste"]');
    let copyCall15 = null;
    for (let i15 = 0; i15 < 40 && !copyCall15; i15++) {
      const ro15 = await DESK.deskReadout(page);
      copyCall15 = ro15.calls.find((c) => c.method === 'copyPath') || null;
      if (!copyCall15) await sleep(250);
    }
    const copyOk15 = copyCall15 ? (await DESK.deskReadout(page)).replies.some((r) => r.method === 'copyPath' && r.data && r.data.path === 'examples 副本' && r.data.files === 1) : false;
    const dupRowShown15 = await waitUntil(page, () => [...document.querySelectorAll('[data-workbench-section="u"] .ide-node-name')].some((n) => (n.textContent || '').trim() === 'examples 副本'), { timeout: 10000 });
    const copyErrClean15 = await waitUntil(page, () => ![...document.querySelectorAll('[data-workbench-op-error]')].some((el) => el.offsetParent !== null), { timeout: 10000 });
    let pass = 0; let fail = 0;
    const hard = (name, cond, why) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + ' :: ' + why); } };
    hard('[1] 双击开格真开出来（dv>0・tab 有 demo.djs）', dump.dv > 0 && dump.bodyHasDemo, JSON.stringify(dump).slice(0, 160));
    hard('[2] 无 ErrorBoundary 现形（SandboxCanvas 门闸活证）', !dump.crash, 'crash=true：' + dump.text.slice(0, 100));
    hard('[3] 画布真长出（svg 聚合≥10・joint 纸在场）', dump.svg >= 10 && dump.docStage, 'svg=' + dump.svg + ' docStage=' + dump.docStage);
    hard('[4] 零 pageerror', perr.length === 0, perr.slice(0, 2).join(' ;; '));
    hard('[5] 节头新建文件夹：createFolder 被宿主应答（W2 活证）', !!folderCall5, '40 拍没等到 createFolder 调用');
    hard('[6] 统一树右键「固化自动绑定」：materializeBindings 真发到宿主＋注行上屏（W3 活证）', !!matCall6 && matCall6.args && matCall6.args.doc === 'demo.djs' && noteShown6, 'call=' + JSON.stringify(matCall6).slice(0, 90) + ' note=' + noteShown6);
    hard('[7] Home「初始化 .vv 骨架」：initProject 真发到宿主＋幂等报告上屏（W3／R409 活证）', !!initCall7 && initNote7, 'call=' + JSON.stringify(initCall7).slice(0, 90) + ' note=' + initNote7);
    hard('[8] Home 示例画廊：openExamples 真发到宿主＋落点上屏＋共盘表长出那颗档；失败脸注行说得出宿主那句（W3／R411 活证・卷十一 §四 2 自证预算）', !!exCall8 && exOnScreen8 && exWrote8.length === 1 && exFailNote8 && backHome8, 'home=' + backHome8 + ' call=' + JSON.stringify(exCall8 && exCall8.args).slice(0, 60) + ' screen=' + exOnScreen8 + ' wrote=' + JSON.stringify(exWrote8) + ' failNote=' + exFailNote8 + (load8 ? ' loadOnRed=' + load8 : ' load=未触发第二枪'));
    hard('[9] 统一树右键「在文件管理器里显示」：revealPath 两发真发到宿主边界（失败＝宿主原文进现成错误脸・成功＝回包交回点的那颗名）（W3／R412 活证）', revCall9 >= 1 && revErr9 && !!revOk9 && revOk9.data.path === 'demo.djs' && revPaths9.filter((p) => p === 'demo.djs').length >= 2, 'call=' + revCall9 + ' err=' + revErr9 + ' ok=' + JSON.stringify(revOk9 && revOk9.data) + ' paths=' + JSON.stringify(revPaths9));
    hard('[10] Home「在文件管理器里打开工程文件夹」：那颗在欢迎页上还站着时两发真发到宿主（失败腿上屏・成功发⛔ 带路径实参）（W3／R413 活证）', !!dirBtn10 && dirErrNote10 && !!dirCall10 && dirOk10 && JSON.stringify(dirCall10.args) === '{}', 'btn=' + !!dirBtn10 + ' errNote=' + dirErrNote10 + ' call=' + JSON.stringify(dirCall10 && dirCall10.args) + ' ok=' + dirOk10);
    hard('[11] 那两颗配置档在源码格两张脸：失败腿＝"红线读不到"上屏＋只读那一句在场；成功腿＝readAnyText 到宿主＋checkConfigText 交的是编辑器正文＋屏幕上长出红色波浪线（W3／R415 活证）', !!cfgErrShown11 && !!roRo11 && !!cfgCall11 && bodyFed11 && !!cfgCall11b && readAny11 && !!squiggle11, 'errFace=' + cfgErrShown11 + ' readonly=' + roRo11 + ' callA=' + JSON.stringify(cfgCall11 && cfgCall11.args).slice(0, 80) + ' callB=' + JSON.stringify(cfgCall11b && cfgCall11b.args).slice(0, 50) + ' readAny=' + readAny11 + ' squiggle=' + squiggle11);
    hard('[12] 层表可编辑脸（roles 词错＝黄线，无只读句）＋声明档只读脸（坏 JSON＝红线）（W4／R416 活证）', metaSquiggle12 && metaNoRo12 && !!metaCall12 && metaFed12 && projSquiggle12 && projRo12 && !!projCall12, 'metaSq=' + metaSquiggle12 + ' metaNoRo=' + metaNoRo12 + ' metaCall=' + JSON.stringify(metaCall12 && metaCall12.args).slice(0, 70) + ' projSq=' + projSquiggle12 + ' projRo=' + projRo12 + ' projCall=' + JSON.stringify(projCall12 && projCall12.args).slice(0, 60));
    hard('[13] 问题面板落行：配置档告警长成面板行（≥3 行・声明档组头在场〔R473：路径住组头〕・徽章计数）＋点行开到那颗档（W4／R417 活证）', cfgRows13 && !!projGroup13 && badge13 >= 3 && projActive13, 'rows=' + cfgRows13 + ' projGroup=' + projGroup13 + ' badge=' + badge13 + ' active=' + projActive13);
    hard('[14] 统一树 .djs 右键角色两颗：「设为部件」真发 setDocRole 到宿主（doc/role 实参・回包被吃・错误脸零）＋.v 行反钉只长固化 ⛔ 长角色（W2·MAP#15 深验活证）', !!roleCall14 && roleCall14.args.doc === 'demo.djs' && roleCall14.args.role === 'part' && roleOk14 && roleErrClean14 && vRowShown14 && vRoleAbsent14 && perr.length === perr14, 'call=' + JSON.stringify(roleCall14).slice(0, 90) + ' ok=' + roleOk14 + ' errClean=' + roleErrClean14 + ' vRow=' + vRowShown14 + ' vRoleAbsent=' + vRoleAbsent14 + ' perr+=' + (perr.length - perr14));
    hard('[15] 统一树目录「复制→粘贴」：examples 夹右键复制＋demo.djs 行粘贴＝copyPath 真发到宿主（from/to 实参・回包 files 报整拷颗数被吃）＋树刷新后「examples 副本」夹行现形・错误脸零（W2·MAP#22 深验活证）', !!copyCall15 && copyCall15.args.from === 'examples' && copyCall15.args.to === 'examples 副本' && copyOk15 && dupRowShown15 && copyErrClean15 && perr.length === perr15, 'call=' + JSON.stringify(copyCall15 && copyCall15.args).slice(0, 90) + ' ok=' + copyOk15 + ' dupRow=' + dupRowShown15 + ' errClean=' + copyErrClean15 + ' perr+=' + (perr.length - perr15));
    hard('[16] 「审计部件绑定」广播真接到 doc 画布接收臂：ack 当场＋审计结果上屏（backlog §2 尾巴活证）', auditShown16 === 'shown', 'audit=' + auditShown16);
    // [17][18] U7b（体验走查卷十一・探针 .tmpbuild/probe-u7b-width.cjs 实锤）：欢迎页卡区⇔AI 面板挤压的宽度真值。
    //   旧形折叠只吃视口 @media(860)，而挤压是 dockview 右坞给的——1120 窗开着面板时右列算成 0px、卡片照
    //   240px 画到列外（修前 clip=true／内溢 240／首页内溢 204），1366 档溢出 2px。页面级溢出两档都恒 0＝
    //   卷七扫台照不到这一维的原因。修＝容器查询按 `.home` 真宽折叠＋轨道最小 min(240px, 100%)。
    const u7bGeom = () => page.evaluate(() => {
      const cols = document.querySelector('[data-home-cols]');
      const right = document.querySelector('[data-home-col-content]');
      const welcome = document.querySelector('.vv-welcome');
      const grids = [...document.querySelectorAll('.vv-welcome .grid')];
      const b = document.querySelector('[data-workbench-toggle-aux]');
      return {
        tracks: cols ? getComputedStyle(cols).gridTemplateColumns.split(' ').length : 0,
        rightW: right ? Math.round(right.getBoundingClientRect().width) : 0,
        innerOvf: Math.max(0, ...grids.map((g) => g.scrollWidth - g.clientWidth)),
        welOvf: welcome ? welcome.scrollWidth - welcome.clientWidth : 0,
        clipped: grids.some((g) => [...g.querySelectorAll('a.card')].some((c) => c.getBoundingClientRect().right > g.getBoundingClientRect().right + 1)),
        cards: grids.reduce((n, g) => n + g.querySelectorAll('a.card').length, 0),
        aux: b ? b.getAttribute('aria-expanded') : null,
      };
    });
    const u7bAt = async (w) => {
      await page.setViewportSize({ width: w, height: 900 });
      await sleep(900);
      const exp = await page.evaluate(() => { const x = document.querySelector('[data-workbench-toggle-aux]'); return x ? x.getAttribute('aria-expanded') : null; });
      if (exp !== 'true') { await page.click('[data-workbench-toggle-aux]').catch(() => { }); await sleep(1400); }
      return await u7bGeom();
    };
    await page.evaluate(() => import('/src/app/ideBus.ts').then((m) => m.requestIdeOpen({ kind: 'welcome' })));
    await waitUntil(page, () => document.querySelectorAll('.vv-welcome .grid a.card').length > 0, { timeout: 12000 });
    const u7b1120 = await u7bAt(1120);
    const u7b1366 = await u7bAt(1366);
    const u7b1666 = await u7bAt(1666);
    hard('[17] 欢迎页卡区⇔AI 面板挤压的宽度真值（U7b）：1120／1366 开着面板时卡片⛔ 越出那一列・右列⛔ 归零・首页⛔ 内溢', u7b1120.aux === 'true' && u7b1366.aux === 'true' && u7b1120.cards > 0 && !u7b1120.clipped && !u7b1366.clipped && u7b1120.innerOvf === 0 && u7b1366.innerOvf === 0 && u7b1120.rightW > 0 && u7b1120.welOvf === 0 && u7b1366.rightW > 0, 'g1120=' + JSON.stringify(u7b1120) + ' g1366=' + JSON.stringify(u7b1366));
    hard('[18] 挤窄那两档的正件对照：1666 宽窗开着面板仍是两列（反钉「把折叠写成一律单列」也照绿那扇门）', u7b1666.aux === 'true' && u7b1666.tracks === 2 && !u7b1666.clipped && u7b1666.innerOvf === 0, 'g1666=' + JSON.stringify(u7b1666));
    await page.setViewportSize({ width: 1440, height: 900 });
    // [19] U13 的**屏幕上那一拍**（体验轨题库①・卷十四）：从树单击点开一颗 .v，⛔ 点正文，
    //   状态栏那两颗读数当场是**这颗档**的（行列念得出＋语言念 Verilog）。
    //   源钉 tests/unit/ideShell.test.ts:264 只钉 `if (id === activeId) notifyFocus();` 那一行在场＝
    //   机制在册；这一拍钉的是用户看见的那件事（旧形：新开文件不点正文，栏上一直空着）。
    //   反钉不靠"栏上有东西"——活动档此前住在 .vv/project.json（[13] 点问题面板行落定・语言 JSON），
    //   walk.v 在这台假宿主里**只被创建、从没被打开**：读数停在旧渲染＝'JSON' 照红，整颗缺席也照红。
    //   ⛔ 硬编码"行 1，列 1"那句话（闸门⛔ 当文案的第四份抄本）——只问念得出两颗数＝行列都在。
    //   ⛔ 点正文／⛔ 代按 focus：那条路会自己送 Monaco 光标事件＝证的是另一件事；
    //     这一维由页内 mousedown 探针自证（计数必须恒 0，否则这一拍根本没跑到"没点"那一档）。
    const perr19 = perr.length;
    await page.evaluate(() => {
      window.__vv19BodyDown = 0;
      document.addEventListener('mousedown', (e) => {
        const el = e.target && e.target.closest ? e.target.closest('.monaco-editor') : null;
        if (el) window.__vv19BodyDown++;
      }, true);
    });
    const langBefore19 = await page.evaluate(() => {
      const l = document.querySelector('[data-workbench-status-language]');
      return l ? (l.textContent || '').trim() : '(absent)';
    });
    const vRow19 = page.locator('[data-workbench-section="u"] .ide-node', { hasText: 'walk.v' }).first();
    await vRow19.waitFor({ timeout: 8000 });
    let bb19 = await vRow19.boundingBox();
    for (let r19 = 0; r19 < 6 && !bb19; r19++) { await sleep(300); bb19 = await vRow19.boundingBox(); }
    await page.mouse.click(bb19.x + Math.min(60, bb19.width / 2), bb19.y + bb19.height / 2);
    const readout19 = async () => page.evaluate(() => {
      const c = document.querySelector('[data-workbench-status-cursor]');
      const l = document.querySelector('[data-workbench-status-language]');
      const digits = (s) => (s.match(/\d/g) || []).length;
      const ct = c ? (c.textContent || '').trim() : '';
      return {
        cur: ct, lang: l ? (l.textContent || '').trim() : '',
        curOk: !!c && /\d/.test(ct) && digits(ct) >= 2,
        langOk: !!l && (l.textContent || '').trim() === 'Verilog',
        curAria: c ? (c.getAttribute('aria-label') || '').trim() : '',
        langAria: l ? (l.getAttribute('aria-label') || '').trim() : '',
        tab: ((document.querySelector('.dv-tab.dv-active-tab') || {}).textContent || '').trim().slice(0, 24),
        bodyDown: window.__vv19BodyDown || 0,
      };
    });
    let face19 = await readout19();
    let shown19 = false;
    for (let i19 = 0; i19 < 48 && !shown19; i19++) {
      face19 = await readout19();
      shown19 = face19.curOk && face19.langOk;
      if (!shown19) await sleep(250);
    }
    face19 = await readout19();
    hard('[19] 树点开 .v・⛔ 点正文：状态栏行列当场念得出两颗数＋语言那颗换成本颗档（Verilog），aria 名册非空・正文零点击（体验轨 U13 屏幕那一拍）',
      shown19 && face19.bodyDown === 0 && face19.curAria !== '' && face19.langAria !== '' && /walk\.v/.test(face19.tab) && perr.length === perr19,
      'before=' + langBefore19 + ' face=' + JSON.stringify(face19) + ' perr+=' + (perr.length - perr19));
    // [20] 体验轨题库②定形＝**让位由卡带反推**（探针 .tmpbuild/probe-u7d-cols.cjs 五档实锤・都开着右坞：
    //   1440 卡带 312・1366 卡带 302・1666 卡带 538 ⇒ 旧形只有 content≤620 才单列那一道，中间那大片
    //   左栏白占 300~340・卡区一屏一张而卡片才 302px）。新形状三段（884/732 的推导写在 ide.css 那颗注释）：
    //   挤窄两档⇒卡区吃整行两张、宽档⇒左栏仍在位而卡区照样两张。
    //   ⛔ 钉"1666 走的是收窄段还是宽形段"——同一颗 1666 在本闸的 chrome 里容器 860 而探针里 926
    //     （差 66＝本闸跑到那一刻右坞/侧栏占的更多），两段的**形状**不同而**结局**相同（两列・卡带≥496）
    //     ⇒ 本臂钉结局，⛔ 钉那 66px 的运气。"宽窗仍是两列"那颗反钉⛔ 在这里重复＝[18] 钉着。
    const homeAt20 = async (w) => {
      await page.evaluate(() => import('/src/app/ideBus.ts').then((m) => m.requestIdeOpen({ kind: 'welcome' })));
      await waitUntil(page, () => document.querySelectorAll('.vv-welcome .grid a.card').length > 0, { timeout: 12000 });
      await page.setViewportSize({ width: w, height: 900 });
      await sleep(900);
      const exp20 = await page.evaluate(() => { const x = document.querySelector('[data-workbench-toggle-aux]'); return x ? x.getAttribute('aria-expanded') : null; });
      if (exp20 !== 'true') { await page.click('[data-workbench-toggle-aux]').catch(() => { }); await sleep(1400); }
      return await page.evaluate(() => {
        const cols = document.querySelector('[data-home-cols]');
        const trackCount = (el) => (el ? getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length : 0);
        const welcome = document.querySelector('.vv-welcome');
        const aux = document.querySelector('[data-workbench-toggle-aux]');
        const grids = [...document.querySelectorAll('.vv-welcome .grid')];
        const perRow = (g) => { const m = new Map(); [...g.children].forEach((c) => { const k = Math.round(c.getBoundingClientRect().top); m.set(k, (m.get(k) || 0) + 1); }); return Math.max(0, ...m.values()); };
        const wide = grids.filter((g) => g.children.length >= 2);
        return {
          tracks: trackCount(cols),
          leftW: Math.round((document.querySelector('[data-home-col-start]') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width),
          rightW: Math.round((document.querySelector('[data-home-col-content]') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width),
          band: Math.max(0, ...grids.map((g) => Math.round(g.getBoundingClientRect().width))),
          gridTracks: Math.max(0, ...grids.map((g) => trackCount(g))),
          twoUp: wide.every((g) => perRow(g) >= 2),
          cardN: grids.reduce((n, g) => n + g.children.length, 0),
          aux: aux ? aux.getAttribute('aria-expanded') : null,
          welOvf: welcome ? welcome.scrollWidth - welcome.clientWidth : 0,
        };
      });
    };
    const h20n = await homeAt20(1366);
    const h20m = await homeAt20(1440);
    const h20w = await homeAt20(1666);
    const twoUpOK = (g) => g.cardN >= 2 && g.band >= 496 && g.twoUp && g.rightW > 0 && g.welOvf === 0 && g.aux === 'true';
    hard('[20] 欢迎页让位定形（题库②）：1366／1440 开着右坞＝卡区吃整行两列网格（单列・卡带≥496・两张以上每行≥2），1666＝左栏仍在位而卡区照样两张・三档首页⛔ 内溢',
      twoUpOK(h20n) && twoUpOK(h20m) && twoUpOK(h20w) && h20n.tracks === 1 && h20m.tracks === 1 && h20w.tracks === 2,
      'g1366=' + JSON.stringify(h20n) + ' g1440=' + JSON.stringify(h20m) + ' g1666=' + JSON.stringify(h20w));
    // [21] 体验轨 R560・AI 右坞被窗口压扁（真机与假宿主两脸同值读数，机制同一颗＝dockview 等比重算）：
    //   修前＝从宽窗往窄拖，右坞没有下限 ⇒ 1366 档坞 207・输入面内宽 60・占位句折 3 行；
    //   1120 档坞 157・内宽 10・**折成 15 行＝一行一字**（截图 probe-home-1120.png 现场）。
    //   ⚠ 这一族只在 resize 那一拍现形：一开机就是这副视口时坞照旧 320・1 行（同一颗探针两路对照实锤），
    //   所以本臂⛔ 新建页，接 [20] 的 1666 现场**真缩**视口下去；判据读的是"占位句被折成几行"这颗
    //   渲染量（拿同一副字体现渲一颗 nowrap span 量单行宽），⛔ 抄界面字符串。
    const auxAt21 = async (w) => {
      await page.setViewportSize({ width: w, height: 900 });
      await sleep(900);   // 给 dockview 两拍重排
      return await page.evaluate(() => {
        const dock = document.querySelector('[data-workbench-ai]');
        if (!dock) return { present: false };
        const ta = dock.querySelector('textarea');
        if (!ta || !ta.placeholder) return { present: true, noInput: true };
        const cs = getComputedStyle(ta);
        const probe = document.createElement('span');
        probe.textContent = ta.placeholder;
        probe.style.cssText = 'position:absolute;left:-9999px;top:0;white-space:nowrap;font:' + cs.font;
        document.body.appendChild(probe);
        const oneLine = probe.getBoundingClientRect().width;
        probe.remove();
        const inner = ta.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return {
          present: true,
          dockW: Math.round(dock.getBoundingClientRect().width),
          taInner: Math.round(inner),
          lines: inner > 0 ? Math.ceil(oneLine / inner) : null,
          hOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        };
      });
    };
    const a1366 = await auxAt21(1366);
    const a1120 = await auxAt21(1120);
    const auxBandOK = (x) => x.present && !x.noInput && x.dockW >= 240 && x.taInner >= 90 && x.lines <= 2 && x.hOverflow === false;
    hard('[21] 窗口从宽往窄拖・AI 右坞有下限：1366／1120 两档坞宽≥240・输入面内宽≥90・占位句≤2 行・⛔ 横向溢出（修前 1120＝坞 157・内宽 10・15 行）',
      auxBandOK(a1366) && auxBandOK(a1120), 'w1366=' + JSON.stringify(a1366) + ' w1120=' + JSON.stringify(a1120));
    // [22] R562・首用空面板不再吃欢迎页：新 context 真点活动栏钮开、真点关闭钮收，
    //   260px 高度与显式关偏好落盘；重载仍收起，⛔ 把"默认收起"写成只活首屏。
    const context22 = await browser.newContext({ viewport: { width: 1120, height: 780 } });
    const page22 = await context22.newPage();
    const perr22 = [];
    page22.on('pageerror', (e) => perr22.push(String(e.message).slice(0, 140)));
    await DH.installFakeHost(page22, {
      seedId: 'r562' + Date.now(), tauri: true, status: { projectRoot: 'D:\\r562' },
      files: { 'panel_top.v': 'module panel_top(input clk);\nendmodule\n' },
    });
    await DESK.installDeskOps(page22, {});
    await UI.boot(page22, APP_URL, { marker: 'a.card' });
    await waitUntil(page22, () => document.querySelector('[data-workbench-toggle-panel]')?.getAttribute('aria-expanded') === 'false'
      && JSON.parse(localStorage.getItem('vvh.wb.chrome') || '{}').panelOpen === false, { timeout: 12000 });
    const closed22 = await page22.evaluate(() => {
      const w = document.querySelector('.vv-welcome');
      return { panel: !!document.querySelector('[data-workbench-panel-area]'), welcomeH: w ? Math.round(w.getBoundingClientRect().height) : null };
    });
    await page22.click('[data-workbench-toggle-panel]');
    await page22.waitForSelector('[data-workbench-panel-area]');
    await sleep(700);
    const open22 = await page22.evaluate(() => {
      const p = document.querySelector('[data-workbench-panel-area]');
      const w = document.querySelector('.vv-welcome');
      return {
        panelH: p ? Math.round(p.getBoundingClientRect().height) : null,
        welcomeH: w ? Math.round(w.getBoundingClientRect().height) : null,
        expanded: document.querySelector('[data-workbench-toggle-panel]')?.getAttribute('aria-expanded'),
        memory: JSON.parse(localStorage.getItem('vvh.wb.chrome') || '{}').panelOpen,
      };
    });
    await page22.click('[data-workbench-panel-close]');
    await page22.waitForSelector('[data-workbench-panel-area]', { state: 'detached' });
    await waitUntil(page22, () => JSON.parse(localStorage.getItem('vvh.wb.chrome') || '{}').panelOpen === false, { timeout: 8000 });
    await page22.reload();
    await UI.boot(page22, APP_URL, { marker: 'a.card' });
    await waitUntil(page22, () => document.querySelector('[data-workbench-toggle-panel]')?.getAttribute('aria-expanded') === 'false'
      && !document.querySelector('[data-workbench-panel-area]'), { timeout: 12000 });
    hard('[22] 首用底面板收起・真点开后高 260・真点关闭后偏好落盘・重载仍收起（欢迎页空间只在需要时让位）',
      !closed22.panel && closed22.welcomeH > 0 && open22.panelH === 260 && open22.welcomeH < closed22.welcomeH
      && open22.expanded === 'true' && open22.memory === true
      && !(await page22.locator('[data-workbench-panel-area]').count()) && perr22.length === 0,
      'closed=' + JSON.stringify(closed22) + ' open=' + JSON.stringify(open22) + ' perr=' + JSON.stringify(perr22));
    await context22.close();
    console.log(pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail === 0 ? 0 : 1);
  } catch (e) { console.log('  FAIL 闸炸 ::', String(e).slice(0, 160)); process.exitCode = 1; } finally { await browser.close().catch(() => {}); server.kill('SIGTERM'); }
})();
