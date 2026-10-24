// R154 新增闸门：`.djs` 文档在**真产品路径**上的持久化闭环（浏览器侧，经假宿主）
//
// 为什么要有这颗：`qc-realuser`/`qc-paused`/`qc-preview` 那一族量的是"保存→刷新→重开不丢"，
// 但它们的地板是**旧 React 单页 + localStorage 沙盒库**——那颗主人已随片 5 退役，
// 而今天 `.djs` 的真身是工作区文件、编辑器是 `doc.html`（custom editor）。⇒ 这条最关键的用户承诺
// 一度⛔ 任何自动化覆盖（只剩真机点验）。
// 落点＝`tests/_dochost.cjs` 那颗假宿主：它按 `dispatch.ts`/`customEditors.ts` 的同一条线协议说话，
// 文件表落 localStorage 键 `vv-fake-fs` 跨 reload 存活 ⇒「编辑→commit→刷新→重开」能在浏览器里真判，
// 而测的是 **DocApp + SandboxCanvas 这两颗产品代码本体**（⛔ 退役单页、⛔ 我另写一套画布）。
//
//  [1] doc.html 在假宿主下挂得出画布（`__sandboxPaper` + 沙盒侧栏）
//  [2] 从部件库真点一颗 And ⇒ 画布器件 +1（走的是 DOM 点击，⛔ 调内部 API）
//  [3] DocApp 把**全量序列化串**经 `{vvh:'doc',op:'edit'}` 交给宿主，且落盘正文里找得到那颗 And
//  [4] 同 seedId 刷新（＝磁盘⛔ 重铺）⇒ 那颗还长回画布上：持久化闭环
//  [5] 反向臂：换 seedId 重铺磁盘 ⇒ 那颗**必须消失**——没有这一格，[4] 可能只是同页内存没清干净
//  [6] 宿主写盘失败那一形（R169）：那句「没能写进文件」必须上屏（带宿主交回的原因），盘上字节不动，画布折回磁盘真值
//  [7] 全程无 pageerror（两颗页都算）
const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1562;
const URL = DH.DOC_URL(PORT);      // 这颗闸门量的就是 doc 入口本身（波次回写脚本扫到这一行时，
                                    // 顺手把根路径换成了 gates.html——那⛔ 是这颗档的主人，逐颗复核时改回来）
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DOC = 'parts/r154_persist.djs';
const EMPTY = JSON.stringify({ cells: [] });
let pass = 0, fail = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };

(async () => {
  let server, browser, fatal = false;
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const perr = [];
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error') perr.push('[console] ' + (m.text() || '').slice(0, 140)); });

    const seedId = 'r154' + Date.now();
    await DH.installFakeHost(page, { seedId, docName: DOC, files: { [DOC]: EMPTY } });
    await DH.bootDoc(page, PORT);
    const mounted = await page.evaluate(() => ({
      paper: !!window.__sandboxPaper,
      sidebar: !!document.querySelector('[data-sandbox-sidebar]'),
      cells: window.__sandboxPaper ? window.__sandboxPaper.model.getCells().length : -1,
      gates: document.querySelectorAll('button[data-gate]').length,
    }));
    (mounted.paper && mounted.sidebar && mounted.gates > 0)
      ? ok('[1] doc.html 在假宿主下挂载（产品那颗 custom editor 本体）', `器件 ${mounted.cells} 颗 / 部件库 ${mounted.gates} 颗`)
      : bad('[1] doc.html 没挂起来', JSON.stringify(mounted));

    const before = await page.evaluate(() => (window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1));
    await UI.clickGate(page, 'And');
    await sleep(1800);
    const after = await page.evaluate(() => (window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1));
    (before >= 0 && after === before + 1)
      ? ok('[2] 从部件库点一颗 And ⇒ 画布 +1（走 DOM，⛔ 调内部 API）', `${before} → ${after}`)
      : bad('[2] 点了部件库而画布没多器件', JSON.stringify({ before, after }));

    await sleep(1200);                       // DocApp 的 commit 是 300ms debounce，给它落盘的时间
    const ro = await DH.fakeHostReadout(page);
    const body = ro && String(ro.files[DOC] || '');
    (ro && ro.docMessages.includes('ready') && ro.docMessages.includes('edit') && ro.edits >= 1 && /"And"/.test(body))
      ? ok('[3] DocApp 把全量序列化串经 doc/edit 交给宿主，落盘正文里找得到那颗 And',
        `edits=${ro.edits} doc流水=${JSON.stringify(ro.docMessages)} 正文 ${body.length}B`)
      : bad('[3] 编辑没走到宿主（或落盘正文⛔ 含那颗器件）', JSON.stringify({ ro: ro && { edits: ro.edits, docMessages: ro.docMessages }, 正文头: body.slice(0, 60) }));
    // 顺带钉一道形状：交出去的必须是 `cells` 画布格式（loadCells 要的形状），⛔ 编译格式
    (/^\{"cells":\s*\[/.test(body.replace(/\s/g, '')) || /"cells":\[/.test(body))
      ? ok('[3b] 落盘正文是画布 `{cells:[…]}` 形状（与 `sandboxSerialize`/`loadCells` 同一种子）')
      : bad('[3b] 落盘正文形状不对（画布打不开的那种）', body.slice(0, 80));

    // [4] 同 seedId 刷新＝磁盘⛔ 重铺 ⇒ 那颗必须从"盘上正文"长回来（这才是"保存→重开不丢"）
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__sandboxPaper, null, { timeout: 30000 }).catch(() => { });
    await sleep(2600);
    const reopened = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      return { paper: !!p, elements: p ? p.model.getElements().length : -1, types: p ? p.model.getElements().map((c) => String(c.get('type'))) : [] };
    });
    (reopened.paper && reopened.elements >= 1 && reopened.types.includes('And'))
      ? ok('[4] 刷新重开：画布从盘上正文长回来（器件还在、类型对）', `elements=${reopened.elements} types=${JSON.stringify(reopened.types)}`)
      : bad('[4] 刷新后画布空了＝保存的正文没回到编辑器', JSON.stringify(reopened));

    // [5] 反向臂：把**盘上正文换回空档**（这颗假宿主的文件表就是磁盘，直写＝模拟另一个进程改了那颗文件，
    // 真壳里对应"用户在编辑器外改了 .djs"）⇒ 画布必须跟着变空。
    // 没这一格，[4] 可能只是同一页的内存/缓存没清干净（"保存重开"读成假绿的那条路）。
    // ⚠ ⛔ 用"再装一次假宿主、换个 seedId"的做法：`addInitScript` 是**累加**的，
    //   第二颗装上后两把脚本都会跑，先注册那颗会把磁盘又铺回去——那不是"换磁盘"而是我自己造脏。
    await page.evaluate((k) => {
      const fs = JSON.parse(localStorage.getItem('vv-fake-fs') || '{}');
      fs[k] = JSON.stringify({ cells: [] });
      localStorage.setItem('vv-fake-fs', JSON.stringify(fs));
    }, DOC);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__sandboxPaper, null, { timeout: 30000 }).catch(() => { });
    await sleep(2600);
    const fresh = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      return { paper: !!p, elements: p ? p.model.getElements().length : -1 };
    });
    const roFresh = await DH.fakeHostReadout(page);
    (fresh.paper && fresh.elements === 0 && /"cells":\s*\[\s*\]/.test(String((roFresh && roFresh.files[DOC]) || '')))
      ? ok('[5] 反向臂：盘上正文换回空档后画布跟着变空（证明 [4] 读的是磁盘，⛔ 同页内存）', `elements=${fresh.elements}`)
      : bad('[5] 盘已换空而画布还摆着那颗＝[4] 读的⛔ 是磁盘', JSON.stringify({ fresh, 正文: String((roFresh && roFresh.files[DOC]) || '').slice(0, 60) }));

    // [6] 宿主写盘失败那一形（R169）：桌面壳 `fs::write` 报错时回 `{vvh:'doc',op:'revert',reason:'writeFailed',why}`。
    // 只判"画布回到磁盘那份"⛔ 够——用户视角是"我画的自己消失了"；这句必须上屏，而且⛔ 只有这一形才报
    // （用户自己点 Revert 那颗不带 reason＝⛔ 谎称"没写进去"）。另开一颗页装 failWrite：
    // `addInitScript` 是累加的，同一颗页再装一次会把上一盘的磁盘状态盖掉（见 [5] 的教训）。
    const page2 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page2.on('pageerror', (e) => perr.push('[p2] ' + String(e).slice(0, 180)));
    page2.on('console', (m) => { if (m.type() === 'error') perr.push('[p2 console] ' + (m.text() || '').slice(0, 140)); });
    const WHY = '磁盘满了（ENOSPC）';
    await DH.installFakeHost(page2, { seedId: 'r154fw' + Date.now(), docName: DOC, files: { [DOC]: EMPTY }, failWrite: WHY });
    await DH.bootDoc(page2, PORT);
    const b2 = await page2.evaluate(() => (window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1));
    await UI.clickGate(page2, 'And');
    await sleep(2200);                              // commit debounce(300ms) + 宿主回 revert + 画布重铺
    const failed = await page2.evaluate(() => ({
      bar: (document.querySelector('[data-doc-save-error]') || {}).textContent || '',
      elements: window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1,
    }));
    const ro2 = await DH.fakeHostReadout(page2);
    const disk2 = String((ro2 && ro2.files[DOC]) || '');
    (failed.bar.includes('没能写进文件') && failed.bar.includes(WHY))
      ? ok('[6] 写盘失败那句上了屏（含宿主交回的原始原因）', `屏上：${failed.bar.slice(0, 60)}`)
      : bad('[6] 写失败被咽了＝画布默默回到旧内容，用户不知道自己丢了东西', JSON.stringify({ bar: failed.bar.slice(0, 80), b2 }));
    (disk2 === EMPTY && b2 >= 0 && failed.elements === b2)
      ? ok('[6b] 盘上字节没动、画布折回磁盘那一颗（回退的是真值，⛔ 停在没存进去的那版）', `盘 ${disk2.length}B / 画布 ${b2} → ${failed.elements}`)
      : bad('[6b] 写失败那一形没折回磁盘真值', JSON.stringify({ 盘上: disk2.slice(0, 60), 点前: b2, 点后: failed.elements }));
    await page2.click('[data-doc-save-error] button');
    await sleep(300);
    const dismissed = await page2.evaluate(() => !!document.querySelector('[data-doc-save-error]'));
    !dismissed ? ok('[6c] 「知道了」点得掉（那句不自动消失，也⛔ 永远赖在屏上）') : bad('[6c] 确认按钮没关掉那条提示');

    // [6d] #134：一颗**没带正文**的坏信封——两壳真宿主都在动盘之前拒这一枪，画布说的是前端自己那句
    // （⛔ 念宿主交回的中文＝#143 那一族）。旧形状把"没说正文"折成空串继续写 ⇒ 那份 .djs 被清空、
    // 账上却记"存好了"。假宿主这次⛔ 跟着旧形状：它一跟，闸门量的就是一份真宿主没有的形状（名册尺⑮那一族）。
    await page2.evaluate(() => window.acquireVsCodeApi().postMessage({ vvh: 'doc', op: 'edit' }));
    await sleep(900);
    const badEnvelope = await page2.evaluate(() => ({
      bar: (document.querySelector('[data-doc-save-error]') || {}).textContent || '',
      elements: window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1,
    }));
    const ro3 = await DH.fakeHostReadout(page2);
    const disk3 = String((ro3 && ro3.files[DOC]) || '');
    (badEnvelope.bar.includes('信封没带正文') && String(ro3.lastEdit).startsWith('REFUSED:missingContent')
      && disk3 === EMPTY && badEnvelope.elements === b2)
      ? ok('[6d] 坏信封被拒在动盘之前：盘上字节没动、画布没被清空、那句说的是"没带正文"')
      : bad('[6d] 缺正文仍被当成"清空这份文档"', JSON.stringify({ bar: badEnvelope.bar.slice(0, 90), lastEdit: String(ro3.lastEdit).slice(0, 40), 盘上: disk3.slice(0, 40), 点前: b2, 点后: badEnvelope.elements }));
    await page2.click('[data-doc-save-error] button');
    await sleep(300);

    perr.length === 0
      ? ok('[7] 全程无页面异常（两颗页都算）')
      : bad('[7] 存在页面异常', JSON.stringify(perr.slice(0, 4)));
  } catch (e) { console.log('FATAL', e); fatal = true; } finally {
    try { browser && await browser.close(); } catch { }
    try { server && server.kill(); } catch { }
    try { UI.reapViteByPort(PORT); } catch { }
    console.log(`\n== R154 doc 持久化闸门: ${pass} PASS / ${fail} FAIL${fatal ? ' + FATAL' : ''} ==`);
    process.exit(fail > 0 || fatal ? 1 : 0);
  }
})();
