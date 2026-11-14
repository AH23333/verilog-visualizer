// R33 验收：自定义门放置 / 展开图对齐编译模式 / 文件管理对齐 IDE
//  [1] 自定义门放置：侧栏点击 + 右键二级菜单，重载后仍可放置
//  [2] 展开图：IO 端口名显示（in1/out1）且盒体不拉伸；连线带网络名
//  [3] 文件管理：右键新建文件/文件夹（菜单内联输入）
//  [4] 文件重命名 / 创建副本（右键）
//  [5] 复制 → 粘贴到文件夹；拖拽移动到文件夹
//  [6] 批量删除；导入 .djs
//  [7] 全程无页面异常
const { spawn } = require('child_process');
const path = require('path');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules/playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
// R199：端口⛔ 再"硬编一颗就当作这台机器一定让 bind"——Windows 会把整段端口划给 Hyper-V/WinNAT 保留，
// 首选那颗被划中时 vite 直接 `EACCES: permission denied`，这一格只能 ENVRED（本机 1489 就是这颗）。
// 首选照旧（不改端口号这段历史），起不来就退到 OS 给的临时口；`waitForServer` 的返回值也⛔ 再吞。
let PORT = 1489;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(PORT)); } catch { }
const UI = require('./_ui.cjs');
let URL = `http://127.0.0.1:${PORT}/gates.html`;  // vv-c5：入口＝夹具外壳（老 App 的活动栏随旧 React 单页一起退役了）
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, d = '') => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d = '') => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
// R199：20s 在**冷依赖预构建**那一档不够（本批改了 `src/` 里三颗被 gates.html 拉的档，vite 要重扫依赖）——
// 等不到就 throw 是这格的职责，但"等不到"⛔ 等于"产品坏了"。抬到 60s，并把 vite 的输出留一手（下面 spawn 的 pipe）。
async function waitForServer(t = 60000) {
  const d = Date.now() + t;
  while (Date.now() < d) { try { const r = await fetch(URL); if (r.ok) return true; } catch {} await sleep(500); }
  return false;
}
const clickActivity = async (page, key) => {
  await page.locator(`button[data-activity="${key}"]`).first().click(); await sleep(600);
};
/** 在当前最上层 fixed 菜单里点菜单项。
 *  R244（#153 第二子）：'data-vv-item=' 前缀＝按菜单 id 锚点（chrome 项，#172 换语言不炸）；
 *  裸文本＝文本前缀（G1 等自定义门名＝数据值豁免）。 */
const clickMenuItem = (page, prefix) => page.evaluate((p) => {
  if (String(p).startsWith('data-vv-item=')) {
    const b = document.querySelector(`[data-context-menu] [${p}]`);
    if (!b) return false;
    b.click();
    return true;
  }
  const menus = Array.from(document.querySelectorAll('div'))
    .filter(d => getComputedStyle(d).position === 'fixed' && d.querySelectorAll('button, input').length >= 1);
  const m = menus[menus.length - 1];
  if (!m) return false;
  const b = Array.from(m.querySelectorAll('button')).find(x => (x.textContent || '').trim().startsWith(p));
  if (!b) return false;
  b.click();
  return true;
}, prefix);
/** 菜单里的内联输入框：全选清空 → 输入 + 回车（输入项不是 button，须直接聚焦 input）
 *  placeholder 用于在多个输入项的菜单里精确定位（如「新建文件/新建文件夹」同菜单）
 *  ⚠ R101 起沙盒的「新建 / 重命名」改成**弹窗**（照抄编译模式），菜单里不再有内联输入，
 *    所以新增下面的 commitDialog；这条老函数保留只是为了兼容仍在用内联输入的其它菜单。 */
const commitMenuInput = async (page, text, placeholder) => {
  await page.evaluate((ph) => {
    const menus = Array.from(document.querySelectorAll('div'))
      .filter(d => getComputedStyle(d).position === 'fixed' && d.querySelector('input'));
    const m = menus[menus.length - 1];
    if (!m) return;
    const inputs = Array.from(m.querySelectorAll('input'));
    const inp = (ph ? inputs.find(i => i.placeholder === ph) : null) || inputs[0];
    if (inp) inp.focus();
  }, placeholder || null);
  await page.keyboard.press('ControlOrMeta+a'); await sleep(80);
  await page.keyboard.type(text); await sleep(120);
  await page.keyboard.press('Enter'); await sleep(500);
};
/** R101：点菜单项后弹出的 PromptDialog —— 全选清空 → 输入 → 回车（Enter 即提交） */
const commitDialog = async (page, text, expectTitle) => {
  const dlg = page.locator('[role="dialog"]').last();
  await dlg.waitFor({ timeout: 6000 });
  if (expectTitle) {
    const t = (await dlg.textContent().catch(() => '')) || '';
    if (!t.includes(expectTitle)) console.log('    ⚠ 弹窗标题不含「' + expectTitle + '」:', t.slice(0, 60));
  }
  await dlg.locator('input').first().click();
  await page.keyboard.press('ControlOrMeta+a'); await sleep(80);
  await page.keyboard.type(text); await sleep(120);
  await page.keyboard.press('Enter'); await sleep(600);
};
const expandAllGroups = async (page) => {
  await clickActivity(page, 'modules'); await sleep(400);
  for (const n of ['输入 / 输出', '时序', '运算', '比较', '选择 / 移位', '总线', '存储', '显示']) {
    try { await page.getByText(n, { exact: true }).first().click({ timeout: 700 }); await sleep(100); } catch {}
  }
};

(async () => {
  let server, browser;
  try {
    PORT = await UI.usablePort(PORT); URL = `http://127.0.0.1:${PORT}/gates.html`;
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: PROJECT_ROOT, stdio: 'pipe' });
    if (!await waitForServer()) throw new Error(`vite 在端口 ${PORT} 上起不来（60s 内没人答）——这一格判不成，⛔ 算通过`);
    browser = await PLAYWRIGHT.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(2200);
    await page.evaluate(() => {
      ['verilog-viz-sandbox-files','verilog-viz-sandbox-active','verilog-viz-sandbox-gates',
       'verilog-viz-sandbox-settings','verilog-viz-sandbox-w','verilog-viz-sandbox-folders'].forEach(k => localStorage.removeItem(k));
    });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(2000);

    await clickActivity(page, 'sandbox'); await sleep(900);
    await UI.newSandboxFile(page);
    await expandAllGroups(page);
    for (const t of ['Input', 'Output', 'And']) {
      await require('./_ui.cjs').ensurePalette(page);
      await page.locator(`button[data-gate="${t}"]`).first().click(); await sleep(320);
    }
    // 保存为自定义门 G1
    await clickActivity(page, 'hierarchy'); await sleep(500);
    await page.locator('[data-testid="save-as-gate"]').first().click(); await sleep(350);
    await page.locator('input[data-testid="gate-name-input"]').fill('G1');
    await page.locator('[data-testid="confirm-save-gate"]').first().click(); await sleep(600);

    // [1a] 重载后（gates 从 localStorage 恢复）侧栏点击放置
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }); await sleep(2000);
    await clickActivity(page, 'sandbox'); await sleep(900);
    await clickActivity(page, 'modules'); await sleep(500);
    await page.locator('[data-sandbox-sidebar] button:has-text("G1")').first().click(); await sleep(800);
    const s1 = await page.evaluate(() => window.__sandboxPaper.model.getCells().filter(c => c.get('type') === 'Subcircuit').length);
    // [1b] 右键二级菜单放置
    await page.mouse.click(900, 650, { button: 'right' }); await sleep(450);
    await clickMenuItem(page, 'data-vv-item="place-part"'); await sleep(400);
    await clickMenuItem(page, 'data-vv-item="part-cat-gates-custom"'); await sleep(400);
    await clickMenuItem(page, 'G1'); await sleep(700);
    const s2 = await page.evaluate(() => window.__sandboxPaper.model.getCells().filter(c => c.get('type') === 'Subcircuit').length);
    (s1 >= 1 && s2 >= 2) ? ok('[1] 自定义门放置（侧栏 + 右键二级菜单，重载后仍可用）', `侧栏 ${s1} / 菜单后 ${s2}`)
      : bad('[1] 自定义门放置失败', JSON.stringify({ s1, s2 }));

    // [2] 展开图：端口名 + 连线
    const zoomPt = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      const sub = p.model.getCells().filter(c => c.get('type') === 'Subcircuit')[0];
      if (!sub) return null;
      const v = sub.findView(p);
      const za = v.el?.querySelector?.('a.zoom');
      if (!za) return null;
      const r = za.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (!zoomPt) { bad('[2] 未找到放大镜'); }
    else {
      await page.mouse.click(zoomPt.x, zoomPt.y); await sleep(2600);
      const diag = await page.evaluate(() => {
        const ip = window.__innerPaper;
        if (!ip) return { open: false };
        // R35 管线：子模块提升为顶层渲染，IO 变 Button/Lamp，端口名走 text.label
        const labels = Array.from(ip.el.querySelectorAll('text.label')).map(t => t.textContent);
        const ios = ip.model.getCells().filter(c => ['Button','Lamp','Input','Output','NumDisplay'].includes(c.get('type')));
        const stretched = ios.some(c => c.size().width > 60);
        const link = ip.model.getLinks()[0];
        const d = link ? (ip.el.querySelector(`[model-id="${link.id}"] path.connection`)?.getAttribute('d') || '') : '';
        return { open: true, labels, stretched, hasWire: !!link, wireLabel: ip.el.querySelector('text.wire-label, [joint-selector="wirelabel"]')?.textContent || null, pathD: d.slice(0, 60) };
      });
      console.log('    展开图诊断:', JSON.stringify(diag));
      (diag.open && Array.isArray(diag.labels) && diag.labels.includes('in1') && diag.labels.includes('out1') && !diag.stretched)
        ? ok('[2] 展开图 IO 端口名显示且不拉伸（R35 提升为顶层管线）', JSON.stringify(diag.labels))
        : bad('[2] 展开图端口名异常', JSON.stringify(diag));
      await page.locator('button[data-testid="expand-close"]').first().click(); await sleep(400);
    }

    // [3] 切到文件面板 → 右键文件树空白处 → 新建文件 / 新建文件夹（R101：点菜单项后**弹窗**填写）
    await page.locator('button[data-activity="files"]').first().click(); await sleep(600);
    const treeBox = await page.locator('[data-sandbox-filetree]').boundingBox();
    if (!treeBox) { bad('[3] 未找到文件树容器'); }
    else {
      await page.mouse.click(treeBox.x + treeBox.width / 2, treeBox.y + treeBox.height - 14, { button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="new-file"'); await sleep(400);
      await commitDialog(page, 'alpha.djs', '新建文件');
      await page.mouse.click(treeBox.x + treeBox.width / 2, treeBox.y + treeBox.height - 14, { button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="new-folder"'); await sleep(400);
      await commitDialog(page, '项目A', '新建文件夹');
    }
    const t3 = await page.evaluate(() => {
      const fs = JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}');
      const fd = JSON.parse(localStorage.getItem('verilog-viz-sandbox-folders') || '[]');
      return { names: Object.values(fs).map((f) => f.name), folders: fd };
    });
    console.log('    新建结果:', JSON.stringify(t3));
    (t3.names.includes('alpha.djs') && t3.folders.includes('项目A'))
      ? ok('[3] 右键新建文件 / 新建文件夹')
      : bad('[3] 新建异常', JSON.stringify(t3));

    // [4] 重命名（R101：菜单项就叫「重命名」，点了弹窗填）+ 创建副本
    await page.locator('[data-sbfile="alpha.djs"]').first().click({ button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="rename"'); await sleep(400);
    await commitDialog(page, 'beta.djs', '重命名文件');
    await page.locator('[data-sbfile="beta.djs"]').first().click({ button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="duplicate"'); await sleep(600);
    const t4 = await page.evaluate(() => {
      const fs = JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}');
      return Object.values(fs).map((f) => f.name);
    });
    console.log('    重命名/副本:', JSON.stringify(t4));
    (t4.includes('beta.djs') && t4.some(n => n.startsWith('beta') && n !== 'beta.djs'))
      ? ok('[4] 重命名 + 创建副本')
      : bad('[4] 重命名/副本异常', JSON.stringify(t4));

    // [5a] 复制 → 右键文件夹粘贴
    await page.locator('[data-sbfile="beta.djs"]').first().click({ button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="copy"'); await sleep(400);
    await page.locator('[data-sbfolder="项目A"]').first().click({ button: 'right' }); await sleep(450);
      await clickMenuItem(page, 'data-vv-item="paste"'); await sleep(600);
    // [5b] 拖拽 [4] 创建的副本到 项目A 文件夹（HTML5 DnD，用 dragAndDrop API）。
    //      R468 重锚：R101 已把去重后缀从沙盒旧 `_1` 统一成 VS Code 式 ` (1)`
    //      （sandboxStore.getUniqueName 与编译模式同颗），副本名＝`beta (1).djs`。
    try {
      await page.dragAndDrop('[data-sbfile="beta (1).djs"]', '[data-sbfolder="项目A"]');
      await sleep(700);
    } catch (e) { console.log('    拖拽失败:', String(e).slice(0, 120)); }
    const t5 = await page.evaluate(() => {
      const fs = JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}');
      return Object.values(fs).map((f) => f.name);
    });
    console.log('    粘贴/拖拽后:', JSON.stringify(t5));
    (t5.includes('项目A/beta.djs') && t5.includes('项目A/beta (1).djs'))
      ? ok('[5] 复制粘贴到文件夹 + 拖拽移动')
      : bad('[5] 粘贴/拖拽异常', JSON.stringify(t5));

    // [6a] 删除文件夹（R101 照抄编译模式）：右键 → 弹确认框（须说明"会一并删除内部文件"）
    //      → 确认后文件夹与其下文件**一起消失**（旧实现是"文件移回根目录"）
    await page.locator('[data-sbfolder="项目A"]').first().click({ button: 'right' }); await sleep(450);
    await clickMenuItem(page, 'data-vv-item="delete-folder"'); await sleep(600);
    // ⚠ ConfirmDialog 的 role 是 **alertdialog**（PromptDialog 才是 dialog），两个都要选
    const dlg6 = page.locator('[role="alertdialog"], [role="dialog"]').last();
    let confirmText = '';
    try {
      await dlg6.waitFor({ timeout: 5000 });
      confirmText = (await dlg6.textContent().catch(() => '')) || '';
      await dlg6.locator('[data-vv-ok]').click(); await sleep(700);
    } catch (e) { console.log('    删除确认弹窗没出来:', String(e).slice(0, 100)); }
    const t6 = await page.evaluate(() => {
      const fs = JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}');
      const fd = JSON.parse(localStorage.getItem('verilog-viz-sandbox-folders') || '[]');
      return { names: Object.values(fs).map((f) => f.name), folders: fd };
    });
    const warned = /一并删除|一并|内部文件|无法撤销/.test(confirmText);
    (!t6.folders.includes('项目A') && !t6.names.some(n => n.startsWith('项目A/')) && warned)
      ? ok('[6a] 删除文件夹：弹确认说明会一并删除内部文件，确认后文件夹与内部文件一起删除')
      : bad('[6a] 删除文件夹异常', JSON.stringify({ ...t6, confirmText: confirmText.slice(0, 80) }));
    // [6b] 导入 .djs（直接对隐藏 input setInputFiles）
    const djs = JSON.stringify({ cells: [{ id: 'imp1', type: 'Input', position: { x: 40, y: 40 }, bits: 1 }] });
    await page.setInputFiles('input[type="file"][accept=".djs,.json"]', {
      name: 'imported.djs', mimeType: 'application/json', buffer: Buffer.from(djs),
    });
    await sleep(700);
    const t6b = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('verilog-viz-sandbox-files') || '{}')).length);
    (t6b >= 3) ? ok('[6b] 导入 .djs 文件') : bad('[6b] 导入失败', `files=${t6b}`);

    errors.length === 0 ? ok('[7] 全程无页面异常') : bad('[7] 有页面异常', errors[0].slice(0, 160));
    console.log(`\n===== 结果: ${pass} pass, ${fail} fail =====`);
  } catch (e) { console.log('FATAL', e); fail = 1; }
  finally { try { await browser?.close(); } catch {} try { server?.kill(); } catch {} process.exit(fail > 0 ? 1 : 0); }
})();
