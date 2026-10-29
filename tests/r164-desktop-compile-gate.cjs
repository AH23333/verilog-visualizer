// R164 新增闸门：**桌面壳的编译通路**（选一份 .v ⇒ 出图）在浏览器里用假宿主跑通整条产品路径。
//
// 为什么要有这颗：`shared/compileClosure.ts` 把闭包引擎搬成两颗壳共用的主人之后，桌面壳还缺
// 两颗 fs 原语（`listSources`/`readSource`）与画布那根接线。只补"引擎搬家"看起来像做完了，
// 而用户那句"选一份 Verilog 看电路"在独立桌面上此前⛔ 发生过一次（PRODUCT_FORM §4#12）。
// 真机那侧要点 `pnpm app` 才能验（已登记 §6 点验单），但**协议与判断**这两层能在浏览器里真判：
// `tests/_dochost.cjs` 那颗假宿主按 `dispatch.ts`/`protocol.rs` 的同一条线协议说话，
// 文件表＝仓里**真夹具**（alu 家族 7 颗源、5 层例化）。测的是 CanvasApp + 引擎 + yosys-wasm 本体。
//
//  [1] 首页（app.html）在假宿主下列出那颗 .v 卡（`listSources` 的调用点真把卡铺出来了）
//  [2] 点卡 ⇒ 地址交接口对（index.html?src=…）⇒ 画布真出图（走 DOM，⛔ 调内部 API）
//  [3] 闭包**跨文件**读全 7 颗源（reads 集合等式）＋一颗都没落进"宿主不认识的调用"
//  [4] 屏幕上说得出这张图来自哪颗文件（源名 chip 逐字）
//  [5] 「重新编译」那颗就地按钮点得响：这一按**重新读了整轮闭包**（宿主侧新增 reads ≥ 文件数），
//      判据⛔ 停在"画布上还有图"——那叠图可能是上一轮留下的（桌面用户⛔ 刷新/重开应用）
//  [6] 成对判据：同一批源经**宿主推送**那条老路（pushCompile）出的电路与自取源这条新路**逐颗相等**
//  [7] 反向臂：绑定表为空 ⇒ 同一条新路⛔ 出图，而那句话**既上送宿主、又上屏画布**（桌面壳的 Problems 是 no-op，⛔ 只剩屏幕那半）
//  [8] 全程无 pageerror、无 4xx/5xx 资源（唯一豁免＝浏览器隐式 /favicon.ico，豁免条件写在档里）
//  [9] R167a：`listSources`/`listDocs` 被宿主拒 ⇒ 首页说"清单没能读出来"，⛔ 顶成"工程里没有源码"
// [10] R167a：`openDoc` 被宿主拒（那颗档不在盘上）⇒ 画布那句"正在载入…"换成真话，且「‹ 首页」出路在场
// [11] R172：工程里 15 份文档 ⇒ 首页先画 12 张卡**并把"共 15 份"说出来**，点「展开其余 3 份」后 15 张全在
//      （桌面壳打开 .djs 的唯一入口就是这张卡——旧形状⛔ 说颗数，第 13 份在屏幕上等于不存在）
// [12] R172：宿主交回 `truncated`（清单帽咬下去）⇒ 屏幕上必须说"共 4 份、只读出前 3 份"
//      ⚠ 这里⛔ 用真帽（200 颗演不起，也⛔ 为此把帽做成产品参数）；那颗帽的真值表归 `shared/scanFixtures.json` 的 cap 族
//      （两颗都是"宿主那句话被咽掉"那一族：桌面壳只有一扇窗，⛔ 把用户关在一颗永远转圈的加载页里）
// [15]–[23] 持久诊断：全文、键盘、最小窗口、真实 WASM 失败/恢复、双语、分壳、警告与桥拒绝。
// [24] R297／#195：桌面**编译画布**那颗「上一版」在场——按下去真把那份 .v 退回第 1 版，且画布上的电路
//      跟着变（这张画布⛔ 宿主重推 init，退回生效唯一的可见证据就是"重编译一遍"；这一枪自己也留版＝还能再退）。
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1568;
const APP_URL = `http://localhost:${PORT}/app.html`;
const CANVAS_URL = `http://localhost:${PORT}/index.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTRY = 'examples/alu_top.v';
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
const seedFiles = () => Object.fromEntries(Object.entries(FIXTURE).map(([rel, name]) => [rel, rd(name)]));
const uniq = (a) => [...new Set(a)].sort();

let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

(async () => {
  let server, browser, fatal = null;
  const perr = [];
  const net = [];      // 4xx/5xx 一律记账：那颗"画布没出图"如果根因是 yosys 引擎⛔ 载进来，红名必须说得出这一句
  try {
    for (const rel of Object.keys(FIXTURE)) {
      if (!fs.existsSync(path.join(ROOT, 'test_files', rel))) { fatal = `真夹具缺席：test_files/${rel}（搬动 .v 要同步改这颗档的表）`; break; }
    }
    if (!fatal) {
      server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
      const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
      browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
      page.on('console', (m) => { if (m.type() === 'error') perr.push('[console] ' + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
      page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
      await DH.installFakeHost(page, { seedId: 'r164' + Date.now(), tauri: true, files: seedFiles(), bindings: BINDINGS });

      // ── [1] 首页把 .v 铺成卡（那颗卡的**身份**由 href 里的源码名决定，⛔ 拿标题文案当身份——
      //    标题里还跟着那颗「推荐」徽标的文字，比文案就会把自家尺判成产品坏）──
      await UI.boot(page, APP_URL, { marker: 'a.card' });
      // 失败时要把"哪半颗没到"一起报出来：桥装没装／垫片走的是哪份／宿主答没答／页面渲染了哪几节（⛔ 让下一轮靠猜）
      const diag1 = await page.evaluate(() => ({
        tauri: !!(window).__TAURI__, shim: !!(window).__TAURI__ && String(window.acquireVsCodeApi).indexOf('invoke') >= 0,
        reqs: (window.__vvHost && window.__vvHost.hist.reqs.slice()) || [], unknown: (window.__vvHost && window.__vvHost.hist.unknown.slice()) || [],
        secs: [...document.querySelectorAll('h2.sec')].map((n) => n.textContent),
      }));
      const hrefWant = `index.html?src=${encodeURIComponent(ENTRY)}`;
      const cardHref = await page.evaluate((w) => {
        const a = [...document.querySelectorAll('a.card')].find((x) => String(x.getAttribute('href') || '') === w);
        return a ? String(a.querySelector('.t')?.textContent || '').trim() : null;
      }, hrefWant);
      cardHref
        ? ok('[1] 首页列出工程源码卡（身份＝href 带那颗根相对名）', `${hrefWant} → ${cardHref}`)
        : bad('[1] 首页没把 .v 铺成卡', JSON.stringify({ hrefWant, diag: diag1 }).slice(0, 460));

      // ── [2] 点那颗卡：交接口对，且画布真出图 ──
      await page.evaluate((w) => {
        const a = [...document.querySelectorAll('a.card')].find((x) => String(x.getAttribute('href') || '') === w);
        if (a) a.click();
      }, hrefWant);
      try {
        // 挂载标记⛔ 用 `[data-canvas-toolbar]`：那颗工具条只在有电路时渲染（CanvasApp 的 `hasCircuit`），
        // 拿它当"画布挂出来了"就会把"还没出图"读成"没挂载"。用桌面壳那颗回首页角标（HomeLink，只认 `a[href="app.html"]`）。
        await page.waitForFunction((sel) => !!document.querySelector(sel), 'a[href="app.html"]', { timeout: 30000 });
      } catch (e) {
        // 报出"点完之后屏幕在哪"——停在 app.html＝那颗 click 没导航；到了 index.html 而⛔ 工具条＝挂载炸
        const where = await page.evaluate(() => ({ href: location.href, root: ((document.querySelector('#root') || {}).textContent || '').slice(0, 160), cards: document.querySelectorAll('a.card').length }));
        bad('[2a] 点了卡而画布没挂出来', JSON.stringify(where).slice(0, 320));
        throw e;
      }
      const landed = String(await page.evaluate(() => location.href));
      (/index\.html\?src=examples%2Falu_top\.v$/i.test(landed) || /index\.html\?src=examples\/alu_top\.v$/i.test(landed))
        ? ok('[2a] 点卡后地址交接口对（?src= 带根相对名）', landed.split('/').pop())
        : bad('[2a] 点卡没把源码名交给画布', landed);
      const c1 = await UI.waitCompiled(page, { minCells: 1 });
      c1.status === 'compiled'
        ? ok('[2b] 桌面自取源这条路出图了（此前⛔ 发生过一次）', `器件 ${c1.cells} 颗`)
        : bad('[2b] 选了源码而画布没出图', JSON.stringify(c1));

      // ── [3][4] 读的是**假宿主发出去的字节**：闭包跨文件读了哪几颗 ──
      const ro1 = await DH.fakeHostReadout(page);
      const wantReads = uniq(Object.keys(FIXTURE));
      const gotReads = uniq(ro1.reads);
      (JSON.stringify(gotReads) === JSON.stringify(wantReads))
        ? ok('[3a] 闭包把 5 层依赖全读齐（跨文件、同名多实例只读一次）', `${gotReads.length} 颗`)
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
      const pushed = { files: Object.entries(FIXTURE).map(([rel, name]) => ({ name: rel, content: rd(name) })), topModule: 'alu_top', entryName: ENTRY };
      await UI.pushCompile(page, pushed);
      const c3 = await UI.waitCompiled(page, { minCells: 1 });
      (c3.status === 'compiled' && c3.cells === c2.cells)
        ? ok('[6] 两条入口给的电路逐颗相等（新路⛔ 少带一颗文件/一段正文）', `两条都是 ${c3.cells} 颗`)
        : bad('[6] 自取源那条路与宿主推单那条路出的图不等', JSON.stringify({ self: c2.cells, push: c3.cells, pushStatus: c3.status }));

      // ── [7] 反向臂：绑定表空 ⇒ 同一条新路必须拦下并说清缺哪颗 ──
      const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page2.on('pageerror', (e) => perr.push('[p2] ' + String(e).slice(0, 180)));
      page2.on('console', (m) => { if (m.type() === 'error') perr.push('[p2 console] ' + (m.text() || '').slice(0, 120) + ' @' + String((m.location() || {}).url || '?').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)); });
      page2.on('response', (r) => { if (r.status() >= 400) net.push('p2 ' + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
      await DH.installFakeHost(page2, {
        seedId: 'r164neg' + Date.now(),
        tauri: true,
        files: { 'examples/top_neg.v': rd('test_top.v') },       // 例化了 sub_module，而这张表里没录
        bindings: {},
      });
      await page2.goto(`${CANVAS_URL}?src=examples%2Ftop_neg.v`, { waitUntil: 'domcontentloaded' });
      await page2.waitForFunction((sel) => !!document.querySelector(sel), 'a[href="app.html"]', { timeout: 30000 });
      const neg = await UI.waitCompiled(page2, { minCells: 1, tries: 12, napMs: 500 });
      const roNeg = await DH.fakeHostReadout(page2);
      const first = (roNeg.problemItems[0] || {}).message || '';
      // 宿主上送与画布短提示都保留；持久诊断由后面的长错误用例独立验证。
      (neg.cells === 0 && /BINDING_MISSING/.test(first) && /sub_module/.test(first) && /BINDING_MISSING/.test(neg.notice || ''))
        ? ok('[7] 未录入绑定 ⇒ 新路同老路一样拦下（画布清台 + 那句话同时上送与上屏）', `${first.slice(0, 60)} / 屏上：${String(neg.notice).slice(0, 60)}`)
        : bad('[7] 缺绑定的夹具没被拦下，或那句话没上屏', JSON.stringify({ cells: neg.cells, notice: String(neg.notice).slice(0, 120), items: roNeg.problemItems.length, first: first.slice(0, 100) }));

      const messages = ['[BINDING_MISSING] ' + 'long-detail '.repeat(80) + '<img src=x onerror="window.__diagInjected=true">', 'second-file-error'];
      await UI.pushCompile(page, { ...pushed, bindingErrors: messages, bindingAnchors: [{ file: ENTRY, line: 17 }, { file: 'examples/alu_core.v', line: null }] });
      await page.waitForFunction(() => document.querySelectorAll('[data-compile-problem]').length === 2);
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

      const summary = page.locator('[data-compile-diagnostics] > summary');
      await summary.focus();
      await summary.press('Enter');
      await page.waitForFunction(() => !document.querySelector('[data-compile-diagnostics]').open);
      await summary.press('Enter');
      await page.waitForFunction(() => document.querySelector('[data-compile-diagnostics]').open);
      await page.setViewportSize({ width: 800, height: 600 });
      const fit = await page.evaluate(() => {
        const panel = document.querySelector('[data-compile-diagnostics]').getBoundingClientRect();
        const home = document.querySelector('a[href="app.html"]').getBoundingClientRect();
        const retry = document.querySelector('[data-testid="source-recompile"]').getBoundingClientRect();
        const dock = document.querySelector('[data-vv-status]').getBoundingClientRect();
        return panel.left >= 0 && panel.right <= innerWidth && panel.bottom <= dock.top
          && home.bottom <= panel.top && retry.bottom <= panel.top && document.documentElement.scrollWidth <= innerWidth;
      });
      fit ? ok('[16] 键盘折叠/展开可用，800×600 时首页/重编/状态条互不遮挡') : bad('[16] 最小窗口布局发生遮挡');
      await page.screenshot({ path: path.join(ROOT, '.tmpbuild/r200f-diagnostics-long.png') });

      const portFiles = pushed.files.map((file) => file.name === ENTRY ? { ...file, content: file.content.replace('.op_a(op_a)', '.missing_port(op_a)') } : file);
      if (portFiles[0].content === pushed.files[0].content) throw new Error('invalid-port fixture did not change');
      await UI.pushCompile(page, { ...pushed, files: portFiles });
      await page.waitForFunction(() => /missing_port/.test(document.querySelector('[data-compile-problem]')?.textContent || ''));
      await page.locator('[data-compile-log] > summary').click();
      const portLog = await page.locator('[data-compile-log] pre').textContent();
      /Module Interface Validation Errors/.test(portLog) && /missing_port/.test(portLog)
        ? ok('[17] 七文件工程的端口预检错误及完整日志上屏') : bad('[17] 预检日志缺失', portLog.slice(0, 200));
      await page.screenshot({ path: path.join(ROOT, '.tmpbuild/r200f-diagnostics-interface.png') });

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
        ? ok('[18] 真 Yosys 语法错误有持久问题与可展开的原始日志') : bad('[18] Yosys 错误出口缺失', JSON.stringify(syntax));
      await page.screenshot({ path: path.join(ROOT, '.tmpbuild/r200f-diagnostics-yosys.png') });

      await page.evaluate(async () => { (await import('/src/i18n/index.ts')).setLocaleForTest('en'); });
      await UI.pushCompile(page, { ...pushed, bindingErrors: ['English diagnostic'], bindingAnchors: [{ file: ENTRY, line: null }] });
      await page.waitForFunction(() => /Errors 1 · Warnings 0/.test(document.querySelector('[data-compile-diagnostics]')?.textContent || ''));
      const english = await page.locator('[data-compile-diagnostics]').textContent();
      /Compile diagnostics/.test(english) && /Compile log/.test(english) && !/[\u3400-\u9fff]/.test(english)
        ? ok('[19] 诊断区英文标签与计数已翻译') : bad('[19] 英文诊断仍夹中文', english.slice(0, 240));
      await page.evaluate(async () => { (await import('/src/i18n/index.ts')).setLocaleForTest('zh-CN'); });
      const beforeRecovery = await DH.fakeHostReadout(page);
      await page.click('[data-testid="source-recompile"]');
      await page.waitForFunction((before) => window.__vvHost.hist.problems.length > before, beforeRecovery.problems, { timeout: 60000 });
      const recovered = await UI.canvasReadout(page);
      const recoveredHost = await DH.fakeHostReadout(page);
      const latestProblems = await page.evaluate(() => window.__vvHost.hist.problems.at(-1));
      const recoveredLog = await page.locator('[data-compile-log] pre').textContent();
      const recoveredCount = await page.locator('[data-compile-diagnostics] [role="status"]').textContent();
      recovered.cells === c2.cells && recoveredHost.reads.length >= beforeRecovery.reads.length + Object.keys(FIXTURE).length
        && latestProblems.length === 0 && recoveredCount === '错误 0 · 警告 0'
        && (await page.locator('[data-compile-problem]').count()) === 0 && !/English diagnostic|syntax error/i.test(recoveredLog)
        ? ok('[20] 失败态重编按钮重读真实闭包，出图后旧问题和旧日志清空') : bad('[20] 错误恢复没有替换旧状态', JSON.stringify({ recovered, latestProblems, recoveredCount, recoveredLog }));

      const pageVs = await browser.newPage();
      pageVs.on('pageerror', (e) => perr.push('[vs] ' + String(e)));
      await DH.installFakeHost(pageVs, { seedId: 'r200-vscode-' + Date.now(), files: seedFiles(), bindings: BINDINGS });
      // R344：AI 钮随 isDesktopShell() 门控（扩展壳 webview ⛔ 再渲染 agent-entry）——启动锚换常驻的设置入口。
      await UI.boot(pageVs, CANVAS_URL, { marker: 'button[data-testid="settings-entry"]' });
      await UI.pushCompile(pageVs, { ...pushed, bindingErrors: ['vscode-error'] });
      await pageVs.waitForFunction(() => window.__vvHost.hist.problems.some((items) => items.some((item) => item.message === 'vscode-error')));
      (await pageVs.locator('[data-compile-diagnostics]').count()) === 0
        ? ok('[21] VS Code 继续上送原生 Problems，不叠加桌面诊断区') : bad('[21] 桌面诊断区侵入扩展壳');

      const beforeWarning = (await DH.fakeHostReadout(page)).problems;
      await UI.pushCompile(page, { files: [{ name: 'r56_conflict_named.v', content: rd('r56_conflict_named.v') }], topModule: 'r56_conflict_named', entryName: 'r56_conflict_named.v' });
      await page.waitForFunction((before) => window.__vvHost.hist.problems.length > before, beforeWarning, { timeout: 60000 });
      const warning = await page.evaluate(() => ({
        latest: window.__vvHost.hist.problems.at(-1),
        rows: [...document.querySelectorAll('[data-compile-problem] > div')].map((e) => e.textContent),
        count: document.querySelector('[data-compile-diagnostics] [role="status"]').textContent,
        open: document.querySelector('[data-compile-diagnostics]').open,
      }));
      warning.latest.length > 0 && warning.latest.every((p) => p.severity === 'warning') && warning.open
        && JSON.stringify(warning.rows) === JSON.stringify(warning.latest.map((p) => p.message))
        && warning.count === `错误 0 · 警告 ${warning.latest.length}` && (await UI.canvasReadout(page)).cells > 0
        ? ok('[22] 有名网多驱动仍出图，警告逐条显示且不冒充编译失败') : bad('[22] 警告展示不对', JSON.stringify(warning));

      const pageBridge = await browser.newPage({ viewport: { width: 800, height: 600 } });
      pageBridge.on('pageerror', (e) => perr.push('[bridge] ' + String(e)));
      const bridgeError = '[API_FORBIDDEN] getAllBindings ' + 'full-bridge-detail '.repeat(40);
      await DH.installFakeHost(pageBridge, { seedId: 'r200-bridge-' + Date.now(), tauri: true, files: seedFiles(), failBindings: bridgeError });
      await pageBridge.goto(`${CANVAS_URL}?src=${encodeURIComponent(ENTRY)}`, { waitUntil: 'domcontentloaded' });
      await pageBridge.waitForFunction(() => !!document.querySelector('[data-canvas-notice]'));
      await pageBridge.waitForFunction(() => !document.querySelector('[data-canvas-notice]'), null, { timeout: 10000 });
      const bridgeDiagnostic = await pageBridge.locator('[data-compile-diagnostics]').textContent({ timeout: 3000 }).catch(() => '');
      bridgeDiagnostic.includes(bridgeError) && (await pageBridge.locator('[data-testid="source-recompile"]').isVisible())
        ? ok('[23] 编译前绑定查询被拒后全文仍在，且保留就地重编入口') : bad('[23] 编译前桥错误仍只活在短提示', bridgeDiagnostic.slice(0, 200));

      // ── [9] R167a：列清单被宿主拒了 ⇒ 屏幕上要说"没读出来"，⛔ 念成"工程里没有 .v" ──
      // 这两句话是**不同的事实**：一句让用户去找文件（他没做错什么），一句让他去看桥/盘。
      // 上一版 `.catch(() => setSources([]))` 把宿主那句带 `[API_*]` 的话咽掉 ⇒ 永远念第二句。
      const pageH = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageH.on('pageerror', (e) => perr.push('[pH] ' + String(e).slice(0, 180)));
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

      // ── [10] R167a：openDoc 被宿主拒 ⇒ 画布那句"正在载入…"必须换成真话，且出得去 ──
      // 桌面壳只有一扇窗：吞掉这一发就是把用户关在一颗永远转圈的加载页里（⛔ 让他 F5）。
      const pageD = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageD.on('pageerror', (e) => perr.push('[pD] ' + String(e).slice(0, 180)));
      await DH.installFakeHost(pageD, {
        seedId: 'r167adoc' + Date.now(), tauri: true,
        files: { 'sub/alive.djs': '{"cells":[]}' },   // ⛔ 预置 docName：宿主此刻没开着任何档（照 Rust 的 `open_doc=None`）
      });
      await pageD.goto(`${DH.DOC_URL(PORT)}?open=sub%2Fgone.djs`, { waitUntil: 'domcontentloaded' });
      const docShown = await pageD.waitForFunction(() => {
        const e = document.querySelector('[data-doc-open-error]');
        return e ? (e.textContent || '') : null;
      }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => null);
      const homeLink = await pageD.locator('a[href="app.html"]').count();
      (docShown && /文档不存在/.test(String(docShown)) && homeLink > 0)
        ? ok('[10] 开档被拒那句话上屏，且给得出「‹ 首页」这条路', `${String(docShown).slice(0, 60)} / 出口 ${homeLink} 颗`)
        : bad('[10] 开档失败没上屏或没有出路', JSON.stringify({ docShown: String(docShown).slice(0, 120), homeLink }).slice(0, 300));

      // ── [11] R172：工程里 15 份文档 ⇒ 首页画 12 张卡**并说得出"共 15 份"**，点一下才全出来 ──
      // 这颗判的是可达性：桌面壳打开 .djs 的唯一入口就是这张卡，旧形状⛔ 说颗数⇒第 13 份在屏幕上不存在。
      const pageM = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageM.on('pageerror', (e) => perr.push('[pM] ' + String(e).slice(0, 180)));
      const manyDocs = {};
      for (let i = 0; i < 15; i++) manyDocs[`p/part${i}.djs`] = '{"cells":[]}';
      await DH.installFakeHost(pageM, { seedId: 'r172many' + Date.now(), tauri: true, files: manyDocs });
      await UI.boot(pageM, APP_URL, { marker: 'a.card' });
      const DOC_CARD = 'a.card[href*="open="]';   // 只数"工程文档"那一节：首页另有两张静态卡也带 `a.card`（第一跑数进来了⇒14/17）
      const before = await pageM.evaluate((sel) => ({
        cards: document.querySelectorAll(sel).length,
        count: (document.querySelector('[data-home-count]') || {}).textContent || '',
        moreBtn: !!document.querySelector('[data-home-more] button'),
      }), DOC_CARD);
      const after = before.moreBtn
        ? await pageM.evaluate((sel) => { document.querySelector('[data-home-more] button').click(); return new Promise((r) => setTimeout(() => r({
            cards: document.querySelectorAll(sel).length,
            count: (document.querySelector('[data-home-count]') || {}).textContent || '',
            still: !!document.querySelector('[data-home-more]'),
          }), 300)); }, DOC_CARD)
        : { cards: -1, count: '', still: true };
      (before.cards === 12 && /共 15 份/.test(before.count) && /这里列出 12 份/.test(before.count) && after.cards === 15 && !after.still)
        ? ok('[11] 15 份文档：首页先列 12 张卡而**颗数说得出**，点「展开其余 3 份」后 15 张全在', `前 ${before.cards} 张／后 ${after.cards} 张`)
        : bad('[11] 只显示前 12 份却没说共几份，或那颗展开按钮没把剩下的铺出来', JSON.stringify({ before, after }).slice(0, 320));

      // ── [12] R172：宿主只读出前 N 份（清单帽）⇒ 屏幕上必须说这一句 ──
      // ⚠ 这里⛔ 用真帽（200 颗空档演不起，也⛔ 为此把帽做成参数＝测试专用形状）；判的是"那句结构在场"，
      //   颗数由假宿主交回的 total/truncated 决定——两颗键的语义由 `shared/scanFixtures.json` 的 cap 族成对判。
      const pageC = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageC.on('pageerror', (e) => perr.push('[pC] ' + String(e).slice(0, 180)));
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

      // ── [13] R199／#116：桌面首页要说清"这批设置从哪来、哪几颗没认" ──
      // 缺陷形状：桌面壳那颗 `getConfig` 交回的是一颗**写死的字面量**（⛔ 读盘），于是用户改了设置
      // 既没生效也看不出来——屏幕上那 14 颗开关是假权威。现在宿主带 `sourceKind`／`ignored`，界面必须念出来。
      const pageCfg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageCfg.on('pageerror', (e) => perr.push('[pCfg] ' + String(e).slice(0, 180)));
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

      // ── [14] 同一行在"工程里没那份文件"那一档必须说"用的是默认值" ──
      // 两档下落⛔ 糊成同一句话：那句"设置来自 .vscode/settings.json"若在缺档时说出口，就是又一次假权威。
      const pageCfg2 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      pageCfg2.on('pageerror', (e) => perr.push('[pCfg2] ' + String(e).slice(0, 180)));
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

      // ── [24] R297／#195：桌面编译画布那颗「上一版」在场，按下去把那份 .v 退回去**并重新编译一遍** ──
      // 为什么单独一格：写前快照网早就罩在 .v 上（agent 走 `fs.writeTextFile` 覆盖前先留一版），可那张脸
      // 上这颗钮只长在 `.djs` 页＝用户按不到。这张画布的正文由画布**现读**（不像 doc 有宿主重推一份 init），
      // 所以"退回真生效"唯一的可见证据＝盘上正文换了 **且** 画布上的电路跟着变（＝`onRestored: runSelfCompile`）。
      const pageSnap = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      pageSnap.on('pageerror', (e) => perr.push('[pSnap] ' + String(e).slice(0, 180)));
      pageSnap.on('console', (m) => { if (m.type() === 'error') perr.push('[pSnap console] ' + (m.text() || '').slice(0, 120)); });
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
      await pageSnap.goto(`${CANVAS_URL}?src=${encodeURIComponent(ENTRY)}`, { waitUntil: 'domcontentloaded' });
      await pageSnap.waitForFunction((sel) => !!document.querySelector(sel), 'a[href="app.html"]', { timeout: 30000 });
      // 坏这一版要**编完**才算读数（没编完的"画布上没电路"什么都证明不了）：诊断行或提示条，有界等 30 s
      let failedBefore = false;
      try {
        await pageSnap.waitForFunction(() => document.querySelectorAll('[data-compile-problem]').length > 0
          || String((document.querySelector('[data-canvas-notice]') || {}).textContent || '').trim() !== '', null, { timeout: 30000 });
        failedBefore = true;
      } catch { }
      const snapBefore = await UI.canvasReadout(pageSnap);
      const snapMounted = await pageSnap.evaluate(() => !!document.querySelector('[data-snap-open]'));
      let snapList = { rows: [], btns: 0 }, snapR0 = {}, diskOk = false, snapAfter = { cells: -1, notice: '' }, snapRows2 = [];
      if (snapMounted) {
        await pageSnap.click('[data-snap-open]');
        await pageSnap.waitForFunction(() => !!document.querySelector('[data-snap-row]'), null, { timeout: 15000 });
        snapList = await pageSnap.evaluate(() => ({
          rows: [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')),
          btns: document.querySelectorAll('[data-snap-restore]').length,
        }));
        await pageSnap.click('[data-snap-restore="1"]');
        // ⚠ 这里⛔ 用 `UI.waitCompiled`：那颗桩的提前退出条件里有"屏上有提示条"那一维，
        //   而这一格**起手就是靠那条失败提示确认"坏那一版编完了"**——拿它当退出条件＝0.7 s 就交回 cells=0，
        //   把我的产品腿读成红（名册 1089：等待桩的退出条件⛔ 与被等那一维同形）。只认电路颗数，自己逐拍问。
        for (let i = 0; i < 60 && snapAfter.cells < 1; i++) {
          await sleep(700);
          snapAfter = await UI.canvasReadout(pageSnap);
        }
        const roSnap = await DH.fakeHostReadout(pageSnap);
        snapR0 = (roSnap.restores || [])[0] || {};
        diskOk = roSnap.files && roSnap.files[ENTRY] === snapGood;
        snapRows2 = await pageSnap.evaluate(() => [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')));
      }
      (snapMounted && failedBefore && snapBefore.cells === 0 && snapList.rows.join() === '1' && snapList.btns === 1
        && snapR0.rel === ENTRY && snapR0.seq === 1 && snapR0.snapshot === 2 && diskOk && snapAfter.cells >= 1 && snapRows2.length === 2)
        ? ok('[24] 那颗「上一版」在场・按下去真把 .v 退回去，而这一枪自己也留版⇒退完还能再退',
          JSON.stringify({ cells: [snapBefore.cells, snapAfter.cells], restores: [snapR0], rows: snapRows2 }))
        : bad('[24] 桌面画布的「上一版」那一腿下落不对', JSON.stringify({
          snapMounted, failedBefore, cells: [snapBefore.cells, snapAfter.cells], notice: String(snapAfter.notice).slice(0, 70),
          list: snapList, snapR0, diskOk, snapRows2,
        }).slice(0, 480));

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
