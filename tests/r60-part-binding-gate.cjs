// R60 验收：沙盒「自定义部件」的**绑定闭环**（他第 9、10 条）
//   9. 部件文件删掉之后，右键的部件栏里不许还挂着它（挂着的又放不出来）；
//   10. 存为新部件之后，放上去的实例要**自动绑定**到那个部件文件，不用手动换绑。
//
// 判据钉可观察形状，不钉内部函数名（现场读数来自 tests/r60-part-entry-probe.cjs）：
//   · 存部件 ⇒ 左栏出现「放置部件“NAME”」行，且画布右键「放置部件 → 自定义门▶」里有它；
//   · 从画布菜单点它 ⇒ 器件数 +1，新器件 type='Subcircuit' 且 **celltype === NAME**（这就是自动绑定）；
//   · 删部件（两步 ×）⇒ 上面两处都立刻不再有它；画布上已放置的实例不许凭空消失或把页面搞崩。
//
// ⚠ 菜单项一律用 el.click()：`locator.click()` 要等元素"稳定"，而菜单是带动画的，等不到（实测超时 30 s）。
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1647;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(1647)); } catch { } const URL = `http://localhost:${PORT}/gates.html`;
const UI = require('./_ui.cjs');
const sleep = UI.sleep;
const J = (o) => JSON.stringify(o);
let pass = 0, fail = 0, unverified = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
const skip = (n, d) => { unverified++; console.log(`  UNVERIFIED  ${n}（${d}）`); };

const menuLabels = (page) => page.evaluate(() =>
  Array.from(document.querySelectorAll('[data-context-menu] button')).map((b) => String(b.textContent || '').trim()));
const clickItem = (page, label) => page.evaluate((t) => {
  // R244（#153 第二子）：'data-vv-item=' 前缀＝菜单 id 锚（chrome 迁移）；裸文本＝textContent 精确匹配（数据值豁免）
  const el = String(t).startsWith('data-vv-item=')
    ? document.querySelector(`[data-context-menu] [${t}]`)
    : Array.from(document.querySelectorAll('[data-context-menu] button'))
        .find((x) => String(x.textContent || '').trim() === t);
  if (!el) return false; el.click(); return true;
}, label);
/** 画布现场四颗读数（R200／#149）：⛔ 把"整页换了新文档"与"画布被产品弄没了"混成同一句报错。
 *  `url` 变了＝换文档（vite 重新预构建会整页 reload，本档起手就为它让过一波）；
 *  `host` 在场而 `type` 是 undefined＝画布组件挂着但 paper 没建起来（那才归产品）。 */
const paperState = (page) => page.evaluate(() => ({
  url: String(location.pathname) + String(location.search),
  host: !!document.querySelector('[data-sandbox-paper-host]'),
  type: typeof window.__sandboxPaper,
  cells: (window.__sandboxPaper && window.__sandboxPaper.model) ? window.__sandboxPaper.model.getCells().length : null,
}));
/** 有界地等画布挂回来（⛔ 裸读全局：批内炸在第 1 次调用、单跑炸在 [5]＝同一 helper 不同调用点＝时序族）。
 *  等不到＝交回 null 并带现场，由调用方判红——⛔ 让闸门自己炸成 FATAL 而少报后面所有格（名册 749）。 */
const awaitPaper = async (page, ms) => {
  try { await page.waitForFunction(() => !!(window.__sandboxPaper && window.__sandboxPaper.model), null, { timeout: ms || 20000 }); return true; }
  catch { return false; }
};
const cells = async (page) => (await awaitPaper(page)) ? (await paperState(page)).cells : null;
// R244（#153 第二子）：部件行数改数 data-part-name（产品侧锚；旧版按 title 前缀「放置部件」匹配＝文案锚，#172 会炸）
const partRows = (page, name) => page.evaluate((n) =>
  document.querySelectorAll(`[data-part-name="${n}"]`).length, name);

/** 画布右键 → 放置部件 → 自定义门▶，把子菜单标签读回来（不在→返回 null，调用方按三态处理） */
async function customCatItems(page, at) {
  await page.mouse.click(at.x, at.y, { button: 'right' }); await sleep(450);
  if (!await clickItem(page, 'data-vv-item="place-part"')) { await page.keyboard.press('Escape'); return null; }
  await sleep(400);
  const lvl1 = await menuLabels(page);
  // R244（#153）：在场判据迁 id 锚（'自定义门' 文案 #172 换语言后会假阴性）；lvl1/cat 留作读数
  const hasCustom = await page.evaluate(() => !!document.querySelector('[data-context-menu] [data-vv-item="part-cat-gates-custom"]'));
  const cat = lvl1.find((l) => l.includes('自定义门'));
  if (!hasCustom) { await page.keyboard.press('Escape'); return { none: true, lvl1 }; }
  await clickItem(page, 'data-vv-item="part-cat-gates-custom"'); await sleep(400);
  // R244（#153 终扫）：'← 返回分类' 在产品源里不存在（返回项＝place-part「放置部件」），旧过滤恒空＝死码，删
  const items = await menuLabels(page);
  return { items, cat };
}

(async () => {
  let server, browser;
  try {
    UI.freePort(PORT);
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'ignore' });
    const dl = Date.now() + 45000; while (Date.now() < dl) { try { if ((await fetch(URL)).ok) break; } catch { } await sleep(500); }
    if (!await fetch(URL).then((r) => r.ok).catch(() => false)) { console.log('FATAL 服务没起来'); process.exit(1); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    const perr = []; page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(2500);
    // 把 vite「发现新依赖 → 重新预构建 → 整页 reload」这一波吃掉
    await sleep(1200);
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);

    await UI.enterSandbox(page);
    await UI.clickGate(page, 'Input');
    await UI.clickGate(page, 'Output');
    await sleep(500);
    const base = await cells(page);
    if (base === null || base < 2) { console.log('FATAL 沙盒画布上没放进出/输出（或 20 秒没挂回来），后面全是空话 ' + JSON.stringify(await paperState(page))); process.exit(1); }
    const NAME = 'R60Part' + (Date.now() % 100000);

    // ---- 存为部件（走真入口：部件面板右键 → 新建部件（保存当前电路）→ 名称 → 确定）----
    await page.locator('button[data-activity="modules"]').first().click(); await sleep(500);
    const anchor = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('div,span')).find((d) => String(d.textContent || '').trim() === '部件（可编辑电路）');
      if (!el) return null; el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return (r.top > 0 && r.top < 900) ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null;
    });
    if (!anchor) { console.log('FATAL 部件面板标题拿不到/不在视口，无法走真入口'); process.exit(1); }
    await page.mouse.click(anchor.x, anchor.y, { button: 'right' }); await sleep(500);
    if (!await clickItem(page, 'data-vv-item="save-gate"')) { console.log('FATAL 侧栏菜单里没有「新建部件（保存当前电路）」'); process.exit(1); }
    await sleep(600);
    await page.locator('input[data-testid="gate-name-input"]').fill(NAME);
    await page.locator('[data-testid="confirm-save-gate"]').click(); await sleep(1000);

    // [1] 两处清单立刻出现它
    const rows1 = await partRows(page, NAME);
    // 这颗取"画布右下角那个点"此前**裸读**全局＝批内那一跑正是炸在这里（pass=0，一格没判成）：
    // 换文档之后 paper 还没建起来，读到的就是 undefined。先等，再取；等不到就判红并交出现场。
    const readyHost = await awaitPaper(page);
    // r60 回归修复（批次⑤ d1f0056 引入）：浮动提示收编进 noticeService 全局栈（fixed right:16px;bottom:34px），
    // 存部件的 2.8s toast 恰好罩住旧落点「paper 右下角-40px」——右键 mousedown 被通知卡吃掉、菜单不开，
    // [1] 假红成 null，[2] 点不到、[5] 级联红（afterDel<base+1 是没放，不是图塌）。产品侧通知遮罩合 VS Code 语义不动；
    // 闸面改用 _ui.cjs::blankCanvasPoint（天然避开通知栈/面板遮罩/器件）。
    let host = null;
    if (readyHost) { try { host = await UI.blankCanvasPoint(page); } catch { host = null; } }
    if (!host) {
      bad('[1] 两处清单立刻出现它', '画布 20 秒没挂回来，取不到右键落点＝' + JSON.stringify(await paperState(page)));
      // ⛔ 这里 process.exit(1)：那会跳过 `finally`，把 Edge 与 vite 进程留在屏幕上（名册 743/759 同一族）。
      console.log(`\n===== R60 部件绑定: ${pass} PASS / ${fail} FAIL / ${unverified} UNVERIFIED =====`);
      process.exitCode = 1;
      return;
    }
    const cat1 = await customCatItems(page, host);
    (rows1 === 1 && cat1 && cat1.items && cat1.items.some((l) => l.includes(NAME)) ? ok : bad)(
      '[1] 存为新部件后，左栏与画布右键「自定义门」立刻列出它',
      `左栏行=${rows1} 颗，画布子菜单=${J(cat1 && cat1.items)}`);

    // [2] 从画布菜单放置 ⇒ 自动绑定（celltype === 部件文件名）
    if (!cat1 || !cat1.items || !cat1.items.some((l) => l.includes(NAME))) {
      skip('[2] 放置的实例自动绑定到部件文件', '菜单里没有它，点不到');
    } else {
      const c0 = await cells(page);
      await clickItem(page, cat1.items.find((l) => l.includes(NAME))); await sleep(900);
      if (c0 === null || !(await awaitPaper(page))) {
        bad('[2] 从菜单放置的实例自动绑定（celltype 就是部件名，不用手动换绑）',
          '画布没挂回来（等 20 秒）＝' + JSON.stringify(await paperState(page)));
      } else {
      const shape = await page.evaluate((n) => {
        const cs = window.__sandboxPaper.model.getCells();
        const last = cs[cs.length - 1];
        return { n: cs.length, type: String(last.get('type')), celltype: last.get('celltype') ?? null, name: n };
      }, NAME);
      (shape.n === c0 + 1 && shape.type === 'Subcircuit' && shape.celltype === NAME ? ok : bad)(
        '[2] 从菜单放置的实例自动绑定（celltype 就是部件名，不用手动换绑）',
        `器件 ${c0}→${shape.n}，type=${shape.type} celltype=${shape.celltype}`);
      }
    }

    // [3] 部件真身就是沙盒文件：store 里恰好一颗 role:'part' 的 NAME.djs（清单与文件系统同源）
    const partFiles = (page, n) => page.evaluate(async (name) => {
      const m = await import('/src/store/sandboxStore.ts');
      return m.sandboxStore.list().filter((f) => String(f.name).includes(name))
        .map((f) => ({ name: f.name, role: String(f.role || '') }));
    }, n);
    const rows3 = await partFiles(page, NAME);
    (rows3.length === 1 && rows3[0].role === 'part' ? ok : bad)(
      '[3] 部件真身是沙盒文件（store 里恰好一颗 role=part 的同名文件）', J(rows3));

    // [4] 删除部件 ⇒ 两处立刻消失（他第 9 条：删了还挂着、点了放不出来）
    // R244（#153）：部件行锚迁 data-part-name（旧版按 title 前缀「放置部件」匹配＝文案锚）
    const delClicked = await page.evaluate((n) => {
      const row = document.querySelector(`[data-part-name="${n}"]`);
      if (!row) return 'no-row';
      const span = row.parentElement && row.parentElement.querySelector('span[data-testid="part-delete"]');
      if (!span) return 'no-x';
      span.click(); return 'first';
    }, NAME);
    await sleep(500);
    const del2 = await page.evaluate((n) => {
      const row = document.querySelector(`[data-part-name="${n}"]`);
      const span = row && row.parentElement && row.parentElement.querySelector('span[data-testid="part-delete"]');
      if (!span) return 'no-x-2';
      const confirming = String(span.textContent || '').trim() === '?';   // 第二步才是真删
      span.click(); return confirming ? 'deleted' : 'not-confirming';
    }, NAME);
    await sleep(900);
    const rows2 = await partRows(page, NAME);
    // [2] 已把一颗实例放在旧落点上，删除 toast 又正挂右下角：重取空白点（同 [1] 的道理，⛔ 压在器件/通知上开菜单）。
    let host4 = host;
    try { const p4 = await UI.blankCanvasPoint(page); if (p4) host4 = p4; } catch { /* 取不到守旧点 */ }
    const cat2 = await customCatItems(page, host4);
    const cat2Items = cat2 ? (cat2.items || ['（「自定义门」分类整块没了）']) : ['（右键菜单没打开）'];
    const gone = rows2 === 0 && (!cat2 || !cat2.items || !cat2.items.some((l) => l.includes(NAME)));
    (gone ? ok : bad)('[4] 删掉部件文件后，左栏与右键都立刻不再有它',
      `删除路径=${delClicked}/${del2}，左栏行=${rows2}，画布子菜单=${J(cat2Items)}`);
    const rows4b = await partFiles(page, NAME);
    (rows4b.length === 0 ? ok : bad)('[4b] 删部件就是删文件（store 里已无同名文件，[3] 的反面）', J(rows4b));

    // [5] 已放置的实例不许因为定义被删而从图上消失，也不许把页面搞崩
    //     R200／#149：这颗原本裸读全局＝把"闸门没等到"报成"产品搞崩页面"。现在先等 20 秒，
    //     交不回画布就把现场四颗读数（url／host／type／cells）打在 FAIL 那行上——两种坏从此分得开。
    const afterDel = await cells(page);
    const st5 = await paperState(page);
    (afterDel !== null && afterDel >= base + 1 ? ok : bad)('[5] 删除定义不影响已放置实例的显示（图不塌）',
      `基线 ${base} 颗 → 存/放/删之后 ${afterDel} 颗｜现场=${JSON.stringify(st5)}`);

    (perr.length ? bad : ok)('[6] 全程无页面异常', perr.slice(0, 3).join(' | '));
    console.log(`\n===== R60 部件绑定: ${pass} PASS / ${fail} FAIL / ${unverified} UNVERIFIED =====`);
    process.exit(fail > 0 ? 1 : 0);
  } catch (e) {
    // ⛔ 在这里引用 `perr`（它 declare 在 try 里面）＝这台仪器在自己要说"哪颗针断了"的那一刻再炸一次（名册 734）。
    // 改成走 `bad()`：`FATAL` 那一行 run-all 的解析器⛔ 数进 FAIL，"少报的格数"就会被读成"没问题"（名册 749）。
    console.log('FATAL ' + String((e && e.stack) || e).slice(0, 400));
    bad('[运行] 闸门自身炸', String(e).slice(0, 220));
    console.log(`\n===== R60 部件绑定: ${pass} PASS / ${fail} FAIL / ${unverified} UNVERIFIED =====`);
    process.exit(1);
  } finally {
    if (browser) await browser.close().catch(() => { });
    if (server) server.kill();
  }
})();
