// R32 验收：侧栏可调宽度 / 进入沙盒保持面板语境 / 自定义门保存+展开 / 二级菜单 / 复制到沙盒
//  [1] 沙盒左侧栏宽度可拖拽调整（160–420px）并持久化
//  [2] 进入沙盒时保持进入前的面板语境（文件→文件 / 模块→部件 / 层次结构→层次结构）
//  [3] 保存自定义门：Input+Output → 存档含内部电路 JSON
//  [4] 右键「放置部件」二级分类导航 + 自定义门分组；点击分类项能放置器件
//  [5] 自定义门放入画布 + 放大镜展开内部电路模态框
//  [6] 左侧部件库分组默认折叠、点组头展开
//  [7] 主模式编译出的电路一键「复制到沙盒」并在沙盒画布重建
//  [8] 全程无页面异常
const { spawn } = require('child_process');
const path = require('path');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1482;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(1482)); } catch { }
const UI = require('./_ui.cjs');
const URL = `http://localhost:${PORT}/gates.html`;  // vv-c5：入口＝夹具外壳（老 App 的活动栏随旧 React 单页一起退役了）
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, d = '') => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d = '') => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
async function waitForServer(t = 20000) {
  const d = Date.now() + t;
  while (Date.now() < d) { try { const r = await fetch(URL); if (r.ok) return true; } catch {} await sleep(500); }
  return false;
}
const clickActivity = async (page, key) => {
  await page.locator(`button[data-activity="${key}"]`).first().click(); await sleep(600);
};
const inSandbox = (page) => page.evaluate(() => !!document.querySelector('[data-sandbox-wrapper]'));
/** 沙盒侧栏面板语境（R244/#153：读 data-panel 锚，不再对上屏标题文案） */
const sidebarTitle = (page) => page.evaluate(() => {
  const bar = document.querySelector('[data-sandbox-sidebar]');
  if (!bar) return null;
  const el = bar.querySelector('[data-panel]');
  return el ? el.getAttribute('data-panel') : null;
});

(async () => {
  let server, browser;
  try {
    try { require('child_process').execSync(`powershell -Command "Get-NetTCPConnection -LocalPort ${PORT} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }"`); } catch {}
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: PROJECT_ROOT, stdio: 'pipe' });
    await waitForServer();
    browser = await PLAYWRIGHT.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(2200);
    await page.evaluate(() => {
      ['verilog-viz-sandbox-files','verilog-viz-sandbox-active','verilog-viz-sandbox-gates',
       'verilog-viz-sandbox-settings','verilog-viz-sandbox-w'].forEach(k => localStorage.removeItem(k));
    });
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(2000);

    // ========== [2] 面板语境保持：files → 文件 / modules → 部件 / hierarchy → 层次结构 ==========
    await clickActivity(page, 'sandbox'); await sleep(800);
    const t1 = await sidebarTitle(page);
    await clickActivity(page, 'sandbox'); await sleep(600);           // 退出
    await clickActivity(page, 'modules'); await sleep(400);           // IDE 切到「模块」
    await clickActivity(page, 'sandbox'); await sleep(800);
    const t2 = await sidebarTitle(page);
    await clickActivity(page, 'sandbox'); await sleep(600);           // 退出
    await clickActivity(page, 'hierarchy'); await sleep(400);         // IDE 切到「层次结构」
    await clickActivity(page, 'sandbox'); await sleep(800);
    const t3 = await sidebarTitle(page);
    console.log('    语境保持:', JSON.stringify({ t1, t2, t3 }));
      (t1 === 'files' && t2 === 'modules' && t3 === 'hierarchy')
      ? ok('[2] 进入沙盒保持进入前的面板语境')
      : bad('[2] 沙盒面板语境异常', JSON.stringify({ t1, t2, t3 }));

    // ========== [1] 侧栏宽度可拖拽调整 + 持久化 ==========
    const w0 = await page.evaluate(() => document.querySelector('[data-sandbox-sidebar]').getBoundingClientRect().width);
    const handleBox = await page.evaluate(() => {
      const bar = document.querySelector('[data-sandbox-sidebar]');
      const h = bar.querySelector('div[data-testid="sidebar-resize"]');
      const r = h.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      // 手柄只有外露在侧栏右缘之外的部分接收事件（内容容器盖住内侧 3px）
      return { x: br.right + 1, y: br.top + br.height / 2, hasHandle: !!h };
    });
    if (!handleBox.hasHandle) { bad('[1] 未找到拖拽手柄'); throw new Error('no handle'); }
    await page.mouse.move(handleBox.x, handleBox.y);
    await page.mouse.down();
    await page.mouse.move(handleBox.x + 90, handleBox.y, { steps: 8 });
    await page.mouse.up(); await sleep(300);
    const w1 = await page.evaluate(() => ({
      w: document.querySelector('[data-sandbox-sidebar]').getBoundingClientRect().width,
      saved: parseFloat(localStorage.getItem('verilog-viz-sandbox-w') || ''),
    }));
    // 往回拖过头，验证下限 180（R115a 起与编译模式侧栏同区间 180–500）
    await page.mouse.move(handleBox.x + 90, handleBox.y);
    await page.mouse.down();
    await page.mouse.move(handleBox.x + 90 - 500, handleBox.y, { steps: 10 });
    await page.mouse.up(); await sleep(300);
    const w2 = await page.evaluate(() => ({
      w: document.querySelector('[data-sandbox-sidebar]').getBoundingClientRect().width,
      saved: parseFloat(localStorage.getItem('verilog-viz-sandbox-w') || ''),
    }));
    console.log('    侧栏宽度:', JSON.stringify({ w0, w1, w2 }));
    (Math.abs(w0 - 240) < 6 && Math.abs(w1.w - (w0 + 90)) < 8 && Math.abs(w1.saved - w1.w) < 2
      && Math.abs(w2.w - 180) < 6)
      ? ok('[1] 侧栏拖拽调宽生效且持久化', `${w0} → ${Math.round(w1.w)} → ${Math.round(w2.w)}（下限 160）`)
      : bad('[1] 侧栏调宽异常', JSON.stringify({ w0, w1, w2 }));

    // ========== [3] 新建文件 + 放 IO + 保存自定义门 ==========
    await UI.newSandboxFile(page);
    await clickActivity(page, 'modules'); await sleep(500);
    // 「输入 / 输出」分组默认折叠 → 点组头展开
    await page.locator('[data-testid="group-toggle"][data-group-key="io"]').first().click(); await sleep(400);
    await require('./_ui.cjs').clickGate(page, 'Input'); await sleep(400);
    await require('./_ui.cjs').clickGate(page, 'Output'); await sleep(400);
    const io = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      const by = {};
      p.model.getCells().filter(c => !c.isLink()).forEach(c => { const t = c.get('type'); by[t] = (by[t] || 0) + 1; });
      return by;
    });
    (io.Input >= 1 && io.Output >= 1) ? ok('[3a] 放置 Input + Output') : bad('[3a] IO 放置失败', JSON.stringify(io));

    await clickActivity(page, 'hierarchy'); await sleep(500);
    await page.locator('[data-testid="save-as-gate"]').first().click(); await sleep(400);
    await page.locator('input[data-testid="gate-name-input"]').fill('MyGate32');
    await page.locator('[data-testid="confirm-save-gate"]').first().click(); await sleep(600);
    const gateSaved = await page.evaluate(() => {
      // R39：部件 = 沙盒文件系统里 role:'part' 的可编辑 .djs 文件（cells 画布格式）
      const files = JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}');
      const g = Object.values(files).find(f => f.role === 'part' && /MyGate32\.djs$/.test(f.name));
      if (!g) return null;
      let types = []; try { types = (JSON.parse(g.graphJson).cells || []).filter(c => !c.isLink).map(c => c.type); } catch {}
      return { name: 'MyGate32', name2: g.name, types };
    });
    (gateSaved && gateSaved.types.includes('Input') && gateSaved.types.includes('Output'))
      ? ok('[3b] 部件保存：可编辑 .djs 部件文件含内部电路', `${gateSaved.name2} · ${gateSaved.types.length} cells`)
      : bad('[3b] 部件保存异常', JSON.stringify(gateSaved));

    // ========== [4] 右键二级分类导航 + 自定义门分组 ==========
    await page.mouse.click(760, 460, { button: 'right' }); await sleep(500);
    await page.locator('[data-context-menu] [data-vv-item="place-part"]').click(); await sleep(500);
    // R244（#153）：分类在场判据迁 data-vv-item id 锚（wantCats 中文组名＝上屏文案，#172 换语言会炸）
    const catIds = await page.evaluate(() =>
      [...document.querySelectorAll('[data-context-menu] [data-vv-item]')].map(b => b.getAttribute('data-vv-item')));
    console.log('    分类菜单 id:', JSON.stringify(catIds));
    (catIds.filter(x => String(x).startsWith('part-cat-')).length >= 10
      && catIds.includes('part-cat-gates-custom')
      && !catIds.some(x => String(x).startsWith('part-place-')))
      ? ok('[4a] 放置部件为二级分类导航（含自定义门，不再平铺全部器件）')
      : bad('[4a] 分类菜单异常', JSON.stringify(catIds));

    // 进「时序」分类 → 放一个 D 触发器（验证分类项可放置）
    await page.locator('[data-context-menu] [data-vv-item="part-cat-sequential"]').click(); await sleep(500);
    // R241 判据对齐现况：二级组菜单的返回项早已是「放置部件」（backItem，非旧文案「← 返回分类」）——
    // 锚走稳定形：首颗 data-vv-item="place-part" 即返回；组内含 Dff 族才叫进对了组。
    const seqItems = await page.evaluate(() => {
      const menus = Array.from(document.querySelectorAll('div'))
        .filter(d => getComputedStyle(d).position === 'fixed' && d.querySelectorAll('button').length > 2);
      const m = menus[menus.length - 1];
      return m ? Array.from(m.querySelectorAll('button')).map(b => ({ id: b.getAttribute('data-vv-item') || '', text: (b.textContent || '').trim() })) : null;
    });
    (seqItems && seqItems[0]?.id === 'place-part' && seqItems.some(x => x.id === 'part-place-Dff'))
      ? ok('[4b] 分类 → 组内器件列表（返回锚=首颗 place-part）', `${seqItems.length} 项`)
      : bad('[4b] 组内列表异常', JSON.stringify(seqItems));
    await page.locator('[data-vv-item="part-place-Dff"]').last().click(); await sleep(600);
    const dffPlaced = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      return p.model.getCells().filter(c => c.get('type') === 'Dff').length;
    });
    (dffPlaced >= 1) ? ok('[4c] 从二级菜单放置 D 触发器') : bad('[4c] 二级菜单放置失败', `dff=${dffPlaced}`);

    // ========== [5] 自定义门放入画布 + 展开内部电路 ==========
    // 注意：Dff 刚被放在 (760,460)，这里换个空白点右键，避免落在器件上弹出门器件菜单
    await page.mouse.click(980, 620, { button: 'right' }); await sleep(400);
    await page.locator('[data-context-menu] [data-vv-item="place-part"]').click(); await sleep(400);
    // 菜单按钮文本是「自定义门▶」（label+hint）；has-text 会误匹配侧栏的「保存为自定义门」。
    // 这里直接在"最上层 fixed 菜单容器"里按文本前缀找按钮并点击（与断言同一套定位逻辑）。
    // R244（#153）：'data-vv-item=' 前缀＝菜单 id 锚（chrome 项）；裸文本＝文本前缀（自定义门名＝数据值豁免）
    const clickMenuItem = async (prefix) => page.evaluate((p) => {
      if (String(p).startsWith('data-vv-item=')) {
        const b = document.querySelector(`[data-context-menu] [${p}]`);
        if (!b) return false;
        b.click();
        return true;
      }
      // 注意：自定义门子菜单只有 2 个按钮（返回分类 + 门项），阈值用 >= 2
      const menus = Array.from(document.querySelectorAll('div'))
        .filter(d => getComputedStyle(d).position === 'fixed' && d.querySelectorAll('button').length >= 2);
      const m = menus[menus.length - 1];
      if (!m) return false;
      const b = Array.from(m.querySelectorAll('button'))
        .find(x => (x.textContent || '').trim().startsWith(p));
      if (!b) return false;
      b.click();
      return true;
    }, prefix);
    (await clickMenuItem('data-vv-item="part-cat-gates-custom"')) ? await sleep(400) : bad('[5] 分类菜单里没有「自定义门」');
    (await clickMenuItem('MyGate32')) ? await sleep(700) : bad('[5] 自定义门列表里没有 MyGate32');
    const subPlaced = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      const subs = p.model.getCells().filter(c => c.get('type') === 'Subcircuit');
      return subs.length;
    });
    (subPlaced >= 1) ? ok('[5a] 自定义门以 Subcircuit 放入画布') : bad('[5a] 自定义门放置失败', `subs=${subPlaced}`);

    // 点放大镜 a.zoom → 内部电路模态框
    const zoomPt = subPlaced >= 1 ? await page.evaluate(() => {
      const p = window.__sandboxPaper;
      const sub = p.model.getCells().filter(c => c.get('type') === 'Subcircuit')[0];
      if (!sub) return null;
      const v = sub.findView(p);
      const za = v.el?.querySelector?.('a.zoom');
      if (!za) return null;
      const r = za.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }) : null;
    if (subPlaced < 1) {
      bad('[5b] 无自定义门可展开（未放置成功）');
    } else if (zoomPt) {
      await page.mouse.click(zoomPt.x, zoomPt.y); await sleep(1200);
      const inner = await page.evaluate(() => {
        const host = document.querySelector('[data-inner-host]');
        const title = document.querySelector('[data-testid="expand-title"]');
        const svg = host ? host.querySelector('svg') : null;
        return { open: !!host, hasSvg: !!svg, title: title ? title.textContent.trim() : null };
      });
      (inner.open && inner.hasSvg && (inner.title || '').includes('MyGate32'))
        ? ok('[5b] 放大镜展开内部电路模态框', inner.title)
        : bad('[5b] 展开模态框异常', JSON.stringify(inner));
      await page.locator('button[data-testid="expand-close"]').first().click(); await sleep(400);
    } else {
      bad('[5b] 未找到放大镜 a.zoom');
    }

    // ========== [6] 部件库分组折叠：默认只开「逻辑门」 ==========
    await clickActivity(page, 'modules'); await sleep(500);
    // 收起 [3] 里展开过的「输入 / 输出」，恢复到默认只有「逻辑门」展开的状态
    await page.locator('[data-testid="group-toggle"][data-group-key="io"]').first().click(); await sleep(400);
    const collapsed2 = await page.evaluate(() => {
      const bar = document.querySelector('[data-sandbox-sidebar]');
      // 组头自带 data-group-key / data-collapsed（R244/#153 身份锚），它的 parent 就是那一组的容器 ⇒
      // 「哪组开着 / 开着的组里有几颗」全部**从 DOM 现算**，不抄成员表。
      const heads = Array.from(bar.querySelectorAll('div[data-testid="group-toggle"]'));
      const groups = heads.map((h) => ({
        name: (h.querySelector('span')?.textContent || '').trim(),
        key: h.getAttribute('data-group-key'),
        open: h.getAttribute('data-collapsed') === 'false',
        items: Array.from(h.parentElement ? h.parentElement.querySelectorAll(':scope > button[data-gate]') : [])
          .map((b) => b.getAttribute('data-gate')),
      }));
      const visible = Array.from(bar.querySelectorAll('button[data-gate]')).map((b) => b.getAttribute('data-gate'));
      return { headers: new Set(groups.map((g) => g.name)).size, groups, visible };
    });
    console.log('    折叠面板:', JSON.stringify({ headers: collapsed2.headers, open: collapsed2.groups.filter((g) => g.open).map((g) => g.name), visible: collapsed2.visible }));
    // ⚠ 本格原来钉的是「逻辑门 = 7 项」这张**成员表**。批次 R68/R76 往同一组里加了缓冲器（Repeater）
    // 之后它就红了——红的是我把形状钉死在成员数上（过钉），分组折叠这件事本身没坏。
    // 判据改成说自己的射程：只有一组开着、开着的正是「逻辑门」、库里可见的颗数==那一组的颗数
    // （其余组一颗都不许漏出来），且不少于 7 颗（防止"组是空的所以全绿"）。
    const opened = collapsed2.groups.filter((g) => g.open);
    const shapeOk = collapsed2.headers >= 8 && opened.length === 1 && opened[0].key === 'gates'
      && collapsed2.visible.length >= 7 && collapsed2.visible.length === opened[0].items.length;
    shapeOk
      ? ok('[6] 默认只展开「逻辑门」一组：库里可见颗数恰好等于该组颗数，其余组一颗不漏（成员随调色板定义，不钉死）',
        `组头 ${collapsed2.headers} 个，开着=${opened[0].name}(${opened[0].items.length} 颗)，可见=${collapsed2.visible.length}`)
      : bad('[6] 分组折叠形状异常', JSON.stringify({ headers: collapsed2.headers, opened, visible: collapsed2.visible }));
    const baseVisible = collapsed2.visible.length;
    await page.locator('[data-testid="group-toggle"][data-group-key="display"]').first().click(); await sleep(400);
    const displayVisible = await page.evaluate(() => {
      const bar = document.querySelector('[data-sandbox-sidebar]');
      return bar.querySelectorAll('button[data-gate]').length;
    });
    // ⚠ 这一臂原来比的是 `> LOGIC.length`（7）。同组加了缓冲器之后库里本来就 8 颗，
    // 「显示」没点开也会 8 > 7 ⇒ 判据自己烂成了一个恒真式。改成比**同一屏的展开前基线**。
    (displayVisible > baseVisible) ? ok('[6b] 点组头把「显示」分组的项加进库里', `${baseVisible} → ${displayVisible}`)
      : bad('[6b] 展开分组后库里颗数没变', `基线=${baseVisible} 展开后=${displayVisible}`);

    // ========== [7] 「复制到沙盒」投递通道（波次四语义迁移） ==========
    // 旧链（data-tool=examples → circuit 视图编译 → 「复制到沙盒」按钮）随夹具世界消亡：
    // gates 夹具没有 circuit 视图。现行投递通道＝主模式写 LS [verilog-viz-import-clipboard]，
    // 沙盒画布右键出现「粘贴复制的电路」——本格量这条落地全链：catalog 样张写 stash（=主模式
    // 复制动作的投递件）→ 右键项出现 → 点击 → 器件落画布 → stash 被消费 → 粘贴后仍可二次编辑。
    {
      const pre0 = await page.evaluate(() => window.__sandboxPaper.model.getCells().length);
      const seeded = await page.evaluate(async () => {
        const m = await import('/src/lib/sandboxCatalog.ts');
        const ex = (m.SANDBOX_EXAMPLES || [])[0];
        if (!ex || !Array.isArray(ex.cells) || !ex.cells.length) return { ok: false };
        localStorage.setItem('verilog-viz-import-clipboard', JSON.stringify({ cells: ex.cells }));
        return { ok: true, name: ex.name };
      });
      if (!seeded.ok) { bad('[7] 「复制到沙盒」投递件写不进 stash（catalog 空?）', JSON.stringify(seeded)); }
      else {
        const wbox = await page.locator('[data-sandbox-wrapper]').boundingBox();
        await page.mouse.click(wbox.x + wbox.width * 0.55, wbox.y + wbox.height * 0.72, { button: 'right' });
        await sleep(500);
        const menuItem = page.locator('[data-context-menu] [data-vv-item="paste-circuit"]');
        const shown = await menuItem.count().catch(() => 0);
        if (!shown) { bad('[7] stash 已投递但右键菜单不见「粘贴复制的电路」'); }
        else {
          await menuItem.click(); await sleep(1400);
          const after = await page.evaluate(() => {
            const p = window.__sandboxPaper;
            let stash = 'ERR'; try { stash = localStorage.getItem('verilog-viz-import-clipboard'); } catch { }
            return { cells: p.model.getCells().length, stash };
          });
          (after.cells > pre0 && after.stash == null)
            ? ok('[7] 「复制到沙盒」投递 → 画布粘贴落地且 stash 消费', seeded.name + ': ' + pre0 + ' → ' + after.cells)
            : bad('[7] 粘贴落地异常', JSON.stringify(after));
          // 二次编辑臂保持原判据语义（粘贴后的画布仍能继续放件）：[6b] 已展开「显示」组，Lamp 在架。
          try { await page.locator('[data-testid="group-toggle"][data-group-key="display"]').first().click({ timeout: 2000 }); } catch { }
          await require('./_ui.cjs').clickGate(page, 'Lamp'); await sleep(500);
          const editable = await page.evaluate(() => {
            const p = window.__sandboxPaper;
            return p.model.getCells().filter(c => !c.isLink() && c.get('type') === 'Lamp').length;
          });
          (editable >= 1) ? ok('[7b] 粘贴出的电路可继续二次编辑') : bad('[7b] 二次编辑失败', 'Lamp=' + editable);
        }
      }
    }

    errors.length === 0 ? ok('[8] 全程无页面异常') : bad('[8] 有页面异常', errors[0].slice(0, 160));
    console.log(`\n===== 结果: ${pass} pass, ${fail} fail =====`);
  } catch (e) { console.log('FATAL', e); fail = 1; }
  finally { try { await browser?.close(); } catch {} try { server?.kill(); } catch {} process.exit(fail > 0 ? 1 : 0); }
})();
