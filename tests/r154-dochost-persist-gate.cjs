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
//  [1b]～[1c] 空文档首用引导可见，放首颗后自动隐；[6e]「知道了」真点只收引导
//  [3] DocApp 把**全量序列化串**经 `{vvh:'doc',op:'edit'}` 交给宿主，且落盘正文里找得到那颗 And
//  [4] 同 seedId 刷新（＝磁盘⛔ 重铺）⇒ 那颗还长回画布上：持久化闭环
//  [5] 反向臂：换 seedId 重铺磁盘 ⇒ 那颗**必须消失**——没有这一格，[4] 可能只是同页内存没清干净
//  [6] 宿主写盘失败那一形（R169）：那句「没能写进文件」必须上屏（带宿主交回的原因），盘上字节不动，画布折回磁盘真值
//  [7] 全程无 pageerror（每颗页都算）
//  [8]～[13] R275／#190：绑定表**落不下去**那两张脸的浏览器腿——RPC 面（放一颗部件⇒那张表写不成）
//        与通道面（点「写全配置」⇒宿主回 `bindingsWriteFailed`）各自上屏＋收条＋正件（两形都关掉时表真落）
//  [19]～[20] 放下一颗门后**立刻**点「退回这一版」（两拍塞进同一次 evaluate）⇒ 回退前那一发 edit 真发生过，
//        回退后盘上仍是快照原文；[20] 是对照臂（同动作⛔ 点退回＝那一发照旧落盘）。两格缺一不可。
//  [21]～[23] #110：读盘失败显式上屏；已开画布保留当前器件与版本语义，初次失败后可读到合法空文档并恢复。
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
  const perr = [], vlog = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    server.stdout.on('data', (d) => vlog.push(String(d)));
    server.stderr.on('data', (d) => vlog.push(String(d)));
    const dl = Date.now() + 40000; let ready = false;
    while (Date.now() < dl) { try { const r = await fetch(URL); if (r.ok) { ready = true; break; } } catch { } await sleep(500); }
    if (!ready) throw new Error(`Vite 没在 40s 内就绪：${vlog.join('').slice(-2000)}`);
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error') perr.push('[console] ' + (m.text() || '').slice(0, 140)); });

    const seedId = 'r154' + Date.now();
    await DH.installFakeHost(page, { seedId, docName: DOC, files: { [DOC]: EMPTY } });
    await DH.bootDoc(page, PORT);
    const mounted = await page.evaluate(() => ({
      paper: !!window.__sandboxPaper,
      sidebar: !!document.querySelector('[data-sandbox-sidebar]'),
      wrapper: !!document.querySelector('[data-sandbox-wrapper]'),
      cells: window.__sandboxPaper ? window.__sandboxPaper.model.getCells().length : -1,
      gates: document.querySelectorAll('button[data-gate]').length,
    }));
    (mounted.paper && mounted.sidebar && mounted.gates > 0)
      ? ok('[1] doc.html 在假宿主下挂载（产品那颗 custom editor 本体）', `器件 ${mounted.cells} 颗 / 部件库 ${mounted.gates} 颗`)
      : bad('[1] doc.html 没挂起来', JSON.stringify(mounted));
    const emptyGuide = await page.evaluate(() => {
      const el = document.querySelector('[data-sb-doc-empty-guide]');
      const r = el?.getBoundingClientRect();
      return { count: document.querySelectorAll('[data-sb-doc-empty-guide]').length,
        visible: !!r && r.width > 0 && r.height > 0, text: el?.textContent || '',
        buttons: document.querySelectorAll('[data-sb-doc-empty-guide-dismiss]').length };
    });
    (emptyGuide.count === 1 && emptyGuide.visible && emptyGuide.buttons === 1
      && /点击/.test(emptyGuide.text) && /输入/.test(emptyGuide.text) && /输出/.test(emptyGuide.text))
      ? ok('[1b] 空文档显示唯一可关首用引导，文案与真实点击放置一致', emptyGuide.text.trim())
      : bad('[1b] 空文档首用引导缺席／不可见／文案谎称拖拽', JSON.stringify(emptyGuide));

    const before = await page.evaluate(() => (window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1));
    await UI.clickGate(page, 'And');
    await sleep(1800);
    const after = await page.evaluate(() => (window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1));
    (before >= 0 && after === before + 1)
      ? ok('[2] 从部件库点一颗 And ⇒ 画布 +1（走 DOM，⛔ 调内部 API）', `${before} → ${after}`)
      : bad('[2] 点了部件库而画布没多器件', JSON.stringify({ before, after }));
    (after > 0 && await page.locator('[data-sb-doc-empty-guide]').count() === 0)
      ? ok('[1c] 放首颗器件后引导自动隐，⛔ 继续挡着画布')
      : bad('[1c] 已有器件而首用引导仍挡在画布上', JSON.stringify({ after, guides: await page.locator('[data-sb-doc-empty-guide]').count() }));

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
    await page2.click('[data-sb-doc-empty-guide-dismiss]');
    await sleep(180);
    const guide2Off = await page2.evaluate(() => ({
      guides: document.querySelectorAll('[data-sb-doc-empty-guide]').length,
      cells: window.__sandboxPaper ? window.__sandboxPaper.model.getCells().length : -1,
    }));
    (guide2Off.guides === 0 && guide2Off.cells === 0)
      ? ok('[6e] 「知道了」真点只收首用引导，空画布保持原样')
      : bad('[6e] 收引导时改了画布，或那颗按钮按不下去', JSON.stringify(guide2Off));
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

    // ── [8]～[12] R275／#190：绑定表落盘失败那两张脸的**浏览器腿** ──────────────────
    // R273（通道面 `{vvh:'doc'}`）与 R274（RPC 面 `setDocBindings`）各自落了静态针＋宿主级行为格，
    // 但⛔ 一颗活验档真去按过那颗按钮＝"屏幕上看得见"那一维至今只有我说看得见。本批补的是那一维：
    // 真点部件库那颗部件 → 画布自己发那颗写 → 红条必须上屏。
    // ⛔ 拿上屏文案当选择器（#153 那条纪律的正本）：红条 `[data-doc-bindfail]`・那条按钮 `[data-doc-fix-all]`・
    //   收条 `[data-doc-bindfail-dismiss]`・未录提示条 `[data-sb-bind-audit]`；文案只用作**内容**断言。
    const PART = 'parts/helper.djs';
    const PART_JSON = JSON.stringify({
      cells: [
        { type: 'In', position: { x: 0, y: 0 }, attrs: { label: { text: 'a' } } },
        { type: 'Out', position: { x: 120, y: 0 }, attrs: { label: { text: 'y' } } },
      ],
    });
    const TABLE = 'parts/.verilogviz.json';        // 那颗表的落点＝文档所在目录层（与两壳同一算法）
    const WHYT = '那张表被别的程序占着（EBUSY）';   // RPC 面（对话框那颗）交回的原因
    const WHYC = '这一版绑定记录盘上写不进去（EROFS）';   // 通道面（写全配置）交回的原因
    const page3 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page3.on('pageerror', (e) => perr.push('[p3] ' + String(e).slice(0, 180)));
    page3.on('console', (m) => { if (m.type() === 'error') perr.push('[p3 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page3, { seedId: 'r154bf' + Date.now(), docName: DOC, files: { [DOC]: EMPTY, [PART]: PART_JSON }, failBindTable: WHYT, failBind: WHYC });
    await DH.bootDoc(page3, PORT);
    // 前提那颗部件真进了库（宿主推的 siblings ⇒ 画布那份 partsSource）；找不到就把库清单交出来，⛔ 让后面几格静默空转
    // ⚠ 部件与内置器件挂在**两颗不同锚**上：内置＝`button[data-gate]`・部件＝`button[data-part-name]`
    //   （`SandboxSidebar` 那两颗分支；本跑第一枪按 data-gate 找部件，量到的是 8 颗内置器件＝一颗假红，现读改回）
    const lib = await page3.evaluate(() => [...document.querySelectorAll('button[data-part-name]')].map((b) => b.getAttribute('data-part-name')));
    const partKey = String((lib.find((t) => t && String(t).toLowerCase().includes('helper')) || ''));
    partKey ? ok('[8] 库里有那颗部件（siblings 真进了部件库＝后面几格按得到）', `data-part-name="${partKey}"`)
      : bad('[8] 部件库里找不到那颗部件＝[9]～[13] 量不到', JSON.stringify({ lib }));

    if (partKey) {
      await UI.ensurePalette(page3);
      await page3.click(`button[data-part-name="${partKey}"]`);
      await sleep(1000);                       // 放置 → recordPartBinding → doc.onBind → setDocBindings 回包 → 红条
      const rpc = await page3.evaluate(() => ({
        bind: (document.querySelector('[data-doc-bindfail]') || {}).textContent || '',
        saveErr: !!document.querySelector('[data-doc-save-error]'),
        refused: !!document.querySelector('[data-doc-refused]'),
        audit: !!document.querySelector('[data-sb-bind-audit]'),
      }));
      const ro4 = await DH.fakeHostReadout(page3);
      const asked = (ro4.reqs || []).includes('setDocBindings');
      const wrote = (ro4.tables || []).includes(TABLE);
      (rpc.bind.includes('这条绑定没写成') && rpc.bind.includes(WHYT) && asked && !wrote && !rpc.saveErr && !rpc.refused)
        ? ok('[9] RPC 面那颗失败上了屏（对话框那一版句子＋宿主交回的原因・那张表没落・⛔ 混用另两张脸）', `屏上：${rpc.bind.slice(0, 62)}`)
        : bad('[9] RPC 面失败没上屏／被写成别的脸／那张表照样算成功', JSON.stringify({ rpc, asked, wrote }));

      // 通道面：那颗提示条还在（盘上没落＝未录入那颗照旧算命中）→ 点「写全配置」→ 交真相给宿主 → 宿主写不下去
      const bar = await page3.evaluate(() => !!document.querySelector('[data-sb-bind-audit] button'));
      bar ? ok('[10] 「写全配置」那颗按钮在屏上（`[data-doc-fix-all]` 锚找得到＝这一格按得到）')
        : bad('[10] 提示条或那颗按钮没在场＝通道面那一格从来没被执行', '⛔ 静默跳过');
      await page3.click('[data-doc-fix-all]');
      await sleep(1000);                       // completeBindings → 假宿主回 bindingsWriteFailed
      const ch = await page3.evaluate(() => ({
        bind: (document.querySelector('[data-doc-bindfail]') || {}).textContent || '',
        saveErr: !!document.querySelector('[data-doc-save-error]'),
        audit: !!document.querySelector('[data-sb-bind-audit]'),
      }));
      const ro5 = await DH.fakeHostReadout(page3);
      // 三张脸各说各的事：这一支⛔ 把条子当成功清掉（`bindingsWritten` 才是清账的那颗）・⛔ 谎称"盖回磁盘真值"
      (ch.bind.includes('绑定表没写成') && ch.bind.includes(WHYC) && ch.audit
        && !ch.saveErr && String(ro5.lastEdit) === 'REFUSED:bindingsWriteFailed')
        ? ok('[11] 通道面那颗失败上了屏（另一版句子＋原因・提示条⛔ 被当成成功清掉・⛔ 走"盖回来"那张脸）', `屏上：${ch.bind.slice(0, 62)}`)
        : bad('[11] 通道面失败没上屏，或失败那一支把提示条清了', JSON.stringify({ ch, lastEdit: String(ro5.lastEdit).slice(0, 40) }));

      await page3.click('[data-doc-bindfail-dismiss]');
      await sleep(300);
      const off = await page3.evaluate(() => ({
        bind: !!document.querySelector('[data-doc-bindfail]'),
        audit: !!document.querySelector('[data-sb-bind-audit]'),
      }));
      (!off.bind && off.audit)
        ? ok('[12] 「知道了」收掉那张红条，而提示条照旧在＝一颗确认⛔ 顺手把另一件事说成好了')
        : bad('[12] 收条那一拍下落不对', JSON.stringify(off));
    }

    // 正件（⛔ 只演坏消息＝"永远报坏"也全绿）：两形都关掉 ⇒ 那颗表真落・红条⛔ 出现
    const page4 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page4.on('pageerror', (e) => perr.push('[p4] ' + String(e).slice(0, 180)));
    page4.on('console', (m) => { if (m.type() === 'error') perr.push('[p4 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page4, { seedId: 'r154bok' + Date.now(), docName: DOC, files: { [DOC]: EMPTY, [PART]: PART_JSON } });
    await DH.bootDoc(page4, PORT);
    const lib4 = await page4.evaluate(() => [...document.querySelectorAll('button[data-part-name]')].map((b) => b.getAttribute('data-part-name')));
    const partKey4 = String((lib4.find((t) => t && String(t).toLowerCase().includes('helper')) || ''));
    if (partKey4) {
      await UI.ensurePalette(page4);
      await page4.click(`button[data-part-name="${partKey4}"]`);
      await sleep(1000);
      const good = await page4.evaluate(() => ({
        bind: !!document.querySelector('[data-doc-bindfail]'),
        saveErr: !!document.querySelector('[data-doc-save-error]'),
      }));
      const ro6 = await DH.fakeHostReadout(page4);
      (!good.bind && !good.saveErr && (ro6.tables || []).includes(TABLE))
        ? ok('[13] 正件：两形都关掉时那颗表真落而屏幕上⛔ 出现任何失败脸')
        : bad('[13] 成功那一形也被报成失败，或那颗表压根没落', JSON.stringify({ good, tables: ro6.tables }));
    } else {
      bad('[13] 正件跑不起来：库里⛔ 那颗部件', JSON.stringify({ lib4 }));
    }

    // ── R290／#191：那张「上一版」脸在浏览器里真按得到（列 → 退 → 退完还能再退；幽灵行看得见而⛔ 按得动）。
    //    为什么要这一格：R289 落了十四格静态与假盘行为尺，而**画布从来没被点过那颗钮**＝#190 那一族的对偶。
    const page5 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page5.on('pageerror', (e) => perr.push('[p5] ' + String(e).slice(0, 180)));
    page5.on('console', (m) => { if (m.type() === 'error') perr.push('[p5 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page5, { seedId: 'r289snap' + Date.now(), docName: DOC, files: { [DOC]: EMPTY, [PART]: PART_JSON } });
    await DH.bootDoc(page5, PORT);
    const pushEdit = (content) => page5.evaluate((c) => { window.acquireVsCodeApi().postMessage({ vvh: 'doc', op: 'edit', content: c }); }, content);
    await pushEdit(JSON.stringify({ cells: [], tag: 'v-A' }));
    await sleep(700);
    await pushEdit(JSON.stringify({ cells: [], tag: 'v-B' }));
    await sleep(700);
    await page5.click('[data-snap-open]');
    await sleep(900);
    const list1 = await page5.evaluate(() => ({
      rows: [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')),
      btns: [...document.querySelectorAll('[data-snap-restore]')].map((b) => b.getAttribute('data-snap-restore')),
      foot: (document.querySelector('[data-snap-foot]') || {}).textContent || '',
      gone: document.querySelectorAll('[data-snap-gone]').length,
    }));
    (list1.rows.length === 2 && list1.btns.length === 2 && list1.gone === 0 && list1.foot.includes('最多留 20 版'))
      ? ok('[14] 覆盖两次＝那张脸列出两版・两颗都按得动・那句"共几版"只在帽真咬下去时才出现（R172）', JSON.stringify({ rows: list1.rows, foot: list1.foot.slice(0, 40) }))
      : bad('[14] 「上一版」清单下落不对（应 2 版两颗可退・帽与坏行另说）', JSON.stringify(list1));
    const oldest = list1.rows[list1.rows.length - 1];
    await page5.click(`[data-snap-restore="${oldest}"]`);
    await sleep(1600);
    const ro7 = await DH.fakeHostReadout(page5);
    const backOnDisk = ro7.files && ro7.files[DOC] === EMPTY;
    const r0 = (ro7.restores || [])[0] || {};
    (backOnDisk && (ro7.restores || []).length === 1 && r0.rel === DOC && Number(r0.snapshot) > Number(oldest))
      ? ok('[15] 按「退回这一版」＝盘上正文真换回那一版・宿主交回这一枪自己留下的新版号', JSON.stringify({ restores: ro7.restores, disk: String(ro7.files[DOC]).slice(0, 30) }))
      : bad('[15] 退回去没落到盘上，或那一枪⛔ 自己留版（＝退错了再也回不来）', JSON.stringify({ restores: ro7.restores, disk: ro7.files && String(ro7.files[DOC]).slice(0, 40) }));
    const list2 = await page5.evaluate(() => [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')));
    (list2.length === 3 && String(list2[0]) === String(r0.snapshot))
      ? ok('[16] 退回之后仍可退（当前版被留下来＝撤销不需要第二条通道）', JSON.stringify({ rows: list2 }))
      : bad('[16] 退完那一版没进清单＝"退错了"这条路又断了', JSON.stringify({ rows: list2, snapshot: r0.snapshot }));
    await page5.click('[data-snap-close]');
    await sleep(200);
    // 幽灵行：把最老那颗槽从假盘上抹掉（＝索引留着而行已随帽剪掉），那一行要看得见而⛔ 按得动
    await page5.evaluate((d) => {
      const KEY = 'vv-fake-fs';
      const fs = JSON.parse(localStorage.getItem(KEY) || '{}');
      const seqs = Object.keys(fs).map((k) => { const m = /^\.vv\/snapshots\/(\d+)\//.exec(k); return m ? Number(m[1]) : 0; }).filter((n) => n > 0);
      delete fs['.vv/snapshots/' + Math.min.apply(null, seqs) + '/' + d];
      localStorage.setItem(KEY, JSON.stringify(fs));
    }, DOC);
    await page5.click('[data-snap-open]');
    await sleep(900);
    const list3 = await page5.evaluate(() => ({
      gone: [...document.querySelectorAll('[data-snap-gone]')].length,
      btns: [...document.querySelectorAll('[data-snap-restore]')].map((b) => b.getAttribute('data-snap-restore')),
      rows: [...document.querySelectorAll('[data-snap-row]')].length,
    }));
    (list3.rows === 3 && list3.gone === 1 && list3.btns.length === 2)
      ? ok('[17] 槽已不在那一版标成"已剪掉"・那颗⛔ 长出按钮（⛔ 摆一颗按下去才知道是空的退路）', JSON.stringify(list3))
      : bad('[17] 幽灵行那一格下落不对', JSON.stringify(list3));

    // ── [18] R299／#192：宿主交回的那颗**落点**从此有人读（成功那一支上屏・红条不抢位） ──
    //   为什么值得按一次：契约 `host.setDocBindings` 的 returns 明说交回"那张表的根相对名"，而画布此前整颗丢掉
    //   ＝放了⛔ 有人读的键（R293 那条判据的反面）。这一格钉的是"屏幕上那句话 ⇄ 宿主真写的那颗档"相等：
    //   把父层的表说成本档的表＝用户按这句话去找档会找不到（本项目登记的"话说错了"那一族）。
    const page6 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page6.on('pageerror', (e) => perr.push('[p6] ' + String(e).slice(0, 180)));
    page6.on('console', (m) => { if (m.type() === 'error') perr.push('[p6 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page6, { seedId: 'r299note' + Date.now(), docName: DOC, files: { [DOC]: EMPTY, [PART]: PART_JSON } });
    await DH.bootDoc(page6, PORT);
    const lib6 = await page6.evaluate(() => [...document.querySelectorAll('button[data-part-name]')].map((b) => b.getAttribute('data-part-name')));
    const partKey6 = String((lib6.find((t) => t && String(t).toLowerCase().includes('helper')) || ''));
    if (!partKey6) bad('[18] 部件库里找不到那颗部件＝这一格量不到', JSON.stringify({ lib6 }));
    else {
      await UI.ensurePalette(page6);
      await page6.click(`button[data-part-name="${partKey6}"]`);
      await sleep(1000);                       // 放置 → recordPartBinding → doc.onBind → setDocBindings 回包 → 那条落点
      const note6 = await page6.evaluate(() => ({
        saved: (document.querySelector('[data-doc-bindsaved]') || {}).textContent || '',
        fail: !!document.querySelector('[data-doc-bindfail]'),
      }));
      const ro6 = await DH.fakeHostReadout(page6);
      const wroteTable = (ro6.tables || []).includes(TABLE);
      (note6.saved.includes('这条绑定写进了') && note6.saved.includes(TABLE) && !note6.fail && wroteTable)
        ? ok('[18] 绑定写成后屏幕上说得出落点，且那句里的档名⇄宿主真写的那颗相等（红条⛔ 抢位）', `屏上：${note6.saved.slice(0, 60)}`)
        : bad('[18] 那句落点没上屏／与宿主真写的那颗分岔／或把成功说成了失败', JSON.stringify({ note6, tables: ro6.tables }));
    }

    // ── [19]～[20] R312／#194：「退回」与那发**还没推出去**的自动保存抢盘——浏览器里真按得到的那一拍 ──
    //   为什么要这两格：R297 落的修法＝退回起手先 `clearTimeout` 那颗 debounce（`src/doc/DocApp.tsx` 的
    //   `beforeRestore`），静态顺序尺（`snapshotConsumer` ⑤）钉得住"谁先谁后"，钉不住"那一发真存在过"。
    //   失败模式（修前）＝用户刚挪/放一颗门，300ms 内点了「退回这一版」⇒ 退回写完，那颗 debounce 随后把
    //   **退回前的画布**推上盘＝动作成功又被撤销（名册 1085 那一族）。
    //   正件与对照缺一不可：[19] 单独绿⛔ 等于测到了（可能那一发压根没排上＝静默 vacuous）。
    const VA = JSON.stringify({ cells: [], tag: 'V-A' });
    const VB = JSON.stringify({ cells: [], tag: 'V-B' });
    const page7 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page7.on('pageerror', (e) => perr.push('[p7] ' + String(e).slice(0, 180)));
    page7.on('console', (m) => { if (m.type() === 'error') perr.push('[p7 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page7, { seedId: 'r312race' + Date.now(), docName: DOC, files: { [DOC]: VA, [PART]: PART_JSON } });
    await DH.bootDoc(page7, PORT);
    await sleep(600);
    const pushEdit7 = (content) => page7.evaluate((c) => { window.acquireVsCodeApi().postMessage({ vvh: 'doc', op: 'edit', content: c }); }, content);
    await pushEdit7(VB); await sleep(700);                 // 覆盖一次＝留下"上一版"那一行（[14] 同一形状）
    const lib7 = await page7.evaluate(() => [...document.querySelectorAll('button[data-part-name]')].map((b) => b.getAttribute('data-part-name')));
    const partKey7 = String((lib7.find((t) => t && String(t).toLowerCase().includes('helper')) || ''));
    if (!partKey7) {
      bad('[19] 部件库里读不到那颗部件＝这两格量不到', JSON.stringify({ lib7 }));
      bad('[20] 同上（对照臂摆不出）', JSON.stringify({ lib7 }));
    } else {
      // 面板先开好（⛔ 让「退回」那一发去等清单渲染＝窗口会被渲染时间吃掉）
      await page7.click('[data-snap-open]');
      await sleep(900);
      const rows7 = await page7.evaluate(() => [...document.querySelectorAll('[data-snap-row]')].map((r) => r.getAttribute('data-snap-row')));
      const btns7 = await page7.evaluate(() => [...document.querySelectorAll('[data-snap-restore]')].map((b) => b.getAttribute('data-snap-restore')));
      const target7 = String((btns7 && btns7.length) ? btns7[btns7.length - 1] : '');
      const before7 = await DH.fakeHostReadout(page7);
      // 一次 evaluate 里同时「放一颗门」与「点退回」＝两拍之间只有微秒级；顺序读数由假宿主当场记，
      // 不再拿旧 debounce 时代的「最后一次 edit 不能含器件」当判据。
      const raced = await page7.evaluate((p) => {
        const place = document.querySelector(`button[data-part-name="${p.key}"]`);
        const restore = document.querySelector(`[data-snap-restore="${p.snap}"]`);
        if (!place) return { hit: false, why: '找不到那颗部件按钮' };
        if (!restore) return { hit: false, why: '清单里那颗退回按钮不在（btns=' + JSON.stringify(p.all) + '）' };
        const t0 = performance.now();
        const beforeEdits = window.__vvHost.hist.edits.length;
        place.click();
        const placedEdits = window.__vvHost.hist.edits.length;
        const placedHasPart = String(window.__vvHost.lastEdit || '').includes(p.key);
        restore.click();
        return { hit: true, dt: Math.round(performance.now() - t0), beforeEdits, placedEdits, placedHasPart };
      }, { key: partKey7, snap: target7, all: btns7 });
      await sleep(1800);                                  // 等退回落定，并给任何迟到保存留出覆写窗口
      const ro8 = await DH.fakeHostReadout(page7);
      const disk7 = String((ro8.files || {})[DOC] || '');
      const want7 = String((ro8.files || {})[`.vv/snapshots/${target7}/${DOC}`] || '');
      const restoredOk = (ro8.restores || []).length >= 1;
      const placementExisted = raced.hit && raced.placedEdits > raced.beforeEdits && raced.placedHasPart;
      const restoreExisted = raced.hit && restoredOk;
      (!raced.hit || !target7 || !want7)
        ? bad('[19] 现场摆不出（清单里那颗行或那颗槽读不到）', JSON.stringify({ raced, btns: btns7, target: target7, wantLen: want7.length }))
        : (!placementExisted || !restoreExisted)
          ? bad('[19] 抢盘顺序摆不出：回退前没真落过那一发 edit，或那一枪退回没发生', JSON.stringify({ raced, placementExisted, restoreExisted }))
          : (disk7 === want7)
            ? ok('[19] 放下一颗门后**立刻**点退回＝回退前 edit 真发生过・"退回前的画布"原样保留', JSON.stringify({ dt: raced.dt, rows: rows7.length, target: target7, edits: `${before7.edits}→${ro8.edits}`, restores: (ro8.restores || []).length }))
          : bad('[19] 抢盘没赢：盘上⛔ 是那颗槽里的那一份', JSON.stringify({ disk: disk7.slice(0, 70), want: want7.slice(0, 70), restoredOk, dt: raced.dt }))
      // 对照臂：同一颗放置动作、⛔ 点退回 ⇒ 那一发照旧落盘（证明 [19] 的回退不是把正常保存一起关掉）
      const page8 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page8.on('pageerror', (e) => perr.push('[p8] ' + String(e).slice(0, 180)));
      await DH.installFakeHost(page8, { seedId: 'r312ctrl' + Date.now(), docName: DOC, files: { [DOC]: VB, [PART]: PART_JSON } });
      await DH.bootDoc(page8, PORT);
      await sleep(600);
      const before8 = await DH.fakeHostReadout(page8);
      await page8.evaluate((k) => { const b = document.querySelector(`button[data-part-name="${k}"]`); if (b) b.click(); }, partKey7);
      await sleep(1200);
      const ro9 = await DH.fakeHostReadout(page8);
      const ctrlOk = ro9.edits > before8.edits && String(ro9.lastEdit || '').includes(partKey7);
      ctrlOk
        ? ok('[20] 对照臂：同一颗放置动作、没点退回＝那一发真落盘（正常保存没有被回退流程关掉）', JSON.stringify({ edits: `${before8.edits}→${ro9.edits}`, 正文含部件: String(ro9.lastEdit || '').includes(partKey7) }))
        : bad('[20] 对照臂摆不出＝那颗动作没有真落盘，[19] 量不到正常保存', JSON.stringify({ edits: `${before8.edits}→${ro9.edits}`, lastEditHead: String(ro9.lastEdit || '').slice(0, 50) }));
    }

    // ── [21]～[23] #110：读盘失败是“没读到”，不是“读到一张空图” ──
    const READ_WHY = 'stream did not contain valid UTF-8';
    const page9 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page9.on('pageerror', (e) => perr.push('[p9] ' + String(e).slice(0, 180)));
    page9.on('console', (m) => { if (m.type() === 'error') perr.push('[p9 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page9, { seedId: 'r110loaded' + Date.now(), docName: DOC, files: { [DOC]: EMPTY, [PART]: PART_JSON } });
    await DH.bootDoc(page9, PORT);
    await UI.clickGate(page9, 'And');
    await sleep(900);
    const beforeReadFail = await page9.evaluate(() => window.__sandboxPaper.model.getElements().length);
    await page9.evaluate((why) => {
      window.__vvState.failRead = why;
      window.acquireVsCodeApi().postMessage({ vvh: 'doc', op: 'ready' });
    }, READ_WHY);
    await sleep(400);
    const readFailFace = await page9.evaluate(() => ({
      cells: window.__sandboxPaper ? window.__sandboxPaper.model.getElements().length : -1,
      refused: (document.querySelector('[data-doc-refused]') || {}).textContent || '',
      saveErr: document.querySelectorAll('[data-doc-save-error]').length,
      paper: !!window.__sandboxPaper,
    }));
    (readFailFace.paper && readFailFace.cells === beforeReadFail && readFailFace.cells > 0
      && readFailFace.refused.includes(READ_WHY) && readFailFace.saveErr === 0)
      ? ok('[21] 已开文档读盘失败：原句上屏＋当前画布原样保留，⛔ 冒充“已回退、改动丢失”', JSON.stringify({ cells: readFailFace.cells, refused: readFailFace.refused }))
      : bad('[21] 读盘失败后画布被清／没显式报错／或误报改动丢失', JSON.stringify({ beforeReadFail, readFailFace }));

    const page10 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page10.on('pageerror', (e) => perr.push('[p10] ' + String(e).slice(0, 180)));
    page10.on('console', (m) => { if (m.type() === 'error') perr.push('[p10 console] ' + (m.text() || '').slice(0, 140)); });
    await DH.installFakeHost(page10, { seedId: 'r110initial' + Date.now(), docName: DOC, files: { [DOC]: EMPTY }, failRead: READ_WHY });
    await page10.goto(URL, { waitUntil: 'domcontentloaded' });
    await page10.waitForSelector('[data-doc-open-error]', { timeout: 15000 });
    const initialReadFail = await page10.evaluate(() => ({
      text: (document.querySelector('[data-doc-open-error]') || {}).textContent || '',
      paper: !!window.__sandboxPaper,
      saveErr: document.querySelectorAll('[data-doc-save-error]').length,
    }));
    (initialReadFail.text.includes(READ_WHY) && !initialReadFail.paper && initialReadFail.saveErr === 0)
      ? ok('[22] 初次开档读盘失败：明确报错，⛔ 伪造空图冒充打开成功', JSON.stringify(initialReadFail))
      : bad('[22] 初次读盘失败没报错／还是挂出了画布', JSON.stringify(initialReadFail));

    await page10.evaluate(() => {
      window.__vvState.failRead = '';
      window.acquireVsCodeApi().postMessage({ vvh: 'doc', op: 'ready' });
    });
    await page10.waitForFunction(() => !!window.__sandboxPaper, null, { timeout: 30000 });
    await sleep(400);
    const recovered = await page10.evaluate(() => ({
      cells: window.__sandboxPaper.model.getElements().length,
      openErr: document.querySelectorAll('[data-doc-open-error]').length,
      refused: document.querySelectorAll('[data-doc-refused]').length,
    }));
    (recovered.cells === 0 && recovered.openErr === 0 && recovered.refused === 0)
      ? ok('[23] 失败后读到合法空文档：正常恢复且清掉旧错误（空档没有被误判成坏档）', JSON.stringify(recovered))
      : bad('[23] 合法空文档没恢复／旧错误条还在', JSON.stringify(recovered));

    perr.length === 0
      ? ok('[7] 全程无页面异常（每颗页都算）')
      : bad('[7] 存在页面异常', JSON.stringify(perr.slice(0, 4)));
  } catch (e) {
    console.log('FATAL', e);
    if (perr.length) console.log('PAGE_ERRORS', JSON.stringify(perr.slice(0, 8)));
    if (vlog.length) console.log('VITE_LOG', vlog.join('').slice(-4000));
    fatal = true;
  } finally {
    try { browser && await browser.close(); } catch { }
    try { server && server.kill(); } catch { }
    try { UI.reapViteByPort(PORT); } catch { }
    console.log(`\n== R154 doc 持久化闸门: ${pass} PASS / ${fail} FAIL${fatal ? ' + FATAL' : ''} ==`);
    process.exit(fail > 0 || fatal ? 1 : 0);
  }
})();
