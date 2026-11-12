// 批次 C1／R442·#207 闸门 r442：**searchInProject 验证腿**（「登记≠被跑过」那一族的收口）。
//
// 为什么要有这颗：searchInProject 在 dispatch 名册里躺了很久（批次 C1 落地），但假宿主
// `tests/_deskhost.cjs` 的 DESK 名册⛔ 它——活闸环境没人应答＝这条线在浏览器里从没跑通过
// （80 颗活闸 0 命中、tests/unit 也没钉回包形状；R415 给 readAnyText 补腿时抓到同一族）。
// 真宿主（search.rs）有 cargo 十四案钉死，本闸量的是**浏览器那一跳**：
//
//  [1] 活动栏「搜索」钮 → 搜索面挂出＋输入框已聚焦（打开即能打字）
//  [2] 输入查询＋Enter ⇒ 那一发**真到宿主边界**（desk.calls 记到 searchInProject＋args 键集
//      与桥面同形：query/三开关/include/exclude——空数组也是形状的一部分）
//  [3] 回包有人读①总读数配对：summary 行「N 处命中 · M 份文件」与 seed 现算配对（成对判据，
//      ⛔ 只数 DOM）＋scannedFiles=4（readme/alpha/beta/bin.dat——二进制档照计入 scanned、
//      ⛔ 进结果：真宿主 scanned 语义＝开读过的档，跳目录集/点档在走树阶段就没进来）
//  [4] 回包有人读②命中行精确锚：data-workbench-search-hit="src/alpha.v:2:6"（file:line:col
//      三元组——列是 1 起字符列）
//  [5] 结果集恰三颗：跳目录集（node_modules/dist/target）＋点目录（.git/.vv）＋点档（.env）
//      ＋二进制（前 8KB NUL）全⛔ 进结果（负普查——替身的跳目录集被活咬）
//  [6] 大小写开关：toggle 后**新一发** args.caseSensitive=true 到边界＋读数随敏感档变（5→4：
//      NEEDLE42 那处退出——开关真生效，配对判据）
//  [7] 空查询⛔ 发枪：清空输入＋Enter ⇒ desk.calls 不涨（前端自己拦＝⛔ 拿整仓灌通道）
//  [8] 坏正则拒单上屏：regex 开关开＋查询「(」⇒ error 脸亮且带 [API_BAD_REQUEST]（宿主拒单
//      原句过桥上屏——拒单族那格）
//  [9] 命中帽活咬：加一颗 1001 处命中的档 ⇒ matchCount=1000＋truncated 横幅上屏＋
//      desk.replies 末发 truncatedReason='match'（⛔ 把「没搜完」演成「没有更多」）
//  [X] 卫生：无 pageerror、无 ≥400
//
// 反向自证杠杆（摘掉必须红）：
//  · 摘掉 _deskhost.cjs 的 searchInProject 应答臂（或 DESK 名册）⇒ [3]/[4]/[5]/[6]/[9] 红
//    （calls 仍记账——tapReq 先记账后查名册，[2] 绿＝「登记≠被应答」这句话的活证本身）；
//  · 摘掉 SearchView 的 bridgeSearchInProject 消费 ⇒ [2] 红（边界那发消失）；
//  · 摘掉替身臂的帽（MATCH_CAP 摘掉）⇒ [9] 红（matchCount 1001≠1000）；
//  · 摘掉替身臂的跳目录集 ⇒ [5] 红（node_modules/nm.v 进了结果集）。

const { spawn } = require('child_process');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const UI = require('./_ui.cjs');
const DH = require('./_dochost.cjs');
const DESK = require('./_deskhost.cjs');
const _dhFakeHost = DH.installFakeHost.bind(DH);
DH.installFakeHost = async (page, spec) => { await _dhFakeHost(page, spec); await DESK.installDeskOps(page, {}); };
const { deskReadout, deskCallCount } = DESK;
const PORT = 1596;
const APP_URL = `http://localhost:${PORT}/app.html`;
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

let pass = 0, fail = 0;
const ok = (n, extra) => { pass++; console.log('  PASS  ' + n + (extra ? ' — ' + extra : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL  ' + n + ' — ' + String(e).slice(0, 400)); };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 容忍式等待：缺席＝false（那格记 bad，⛔ 炸全闸吞掉后面格的照录）。 */
const waitSel = async (page, sel, ms) => { try { await page.waitForSelector(sel, { timeout: ms }); return true; } catch { return false; } };
/** 容忍式轮询文本条件：到点仍不满足＝null（调用方按缺席记 bad）。 */
const pollText = async (page, sel, test, ms) => {
  const dl = Date.now() + ms;
  while (Date.now() < dl) {
    const t = await page.evaluate((s) => (document.querySelector(s) || {}).textContent || null, sel);
    if (t !== null && t !== undefined && test(t)) return t;
    await sleep(400);
  }
  return null;
};

/** seed 盘面：正例三颗（含一颗非 .v 证明全文本搜索）＋噪声七颗（跳目录集×3＋点目录×2＋点档＋二进制）。 */
const SEED = {
  'src/alpha.v': 'module alpha;\nwire needle42;\nNEEDLE42 needle42;\nendmodule\n',
  'src/beta.v': 'wire x = needle42;\n',
  'docs/readme.md': 'needle42\n',
  'node_modules/nm.v': 'needle42\n',
  'dist/d.v': 'needle42\n',
  'target/t.v': 'needle42\n',
  '.git/g.v': 'needle42\n',
  '.vv/secret.v': 'needle42\n',
  '.env': 'needle42\n',
  'bin.dat': '\u0000needle42\n',
};

(async () => {
  let server = null, browser = null;
  const perr = [], net = [];
  try {
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
    const dl = Date.now() + 40000; while (Date.now() < dl) { try { const r = await fetch(APP_URL); if (r.ok) break; } catch { } await sleep(500); }
    browser = await PW.chromium.launch({ channel: 'msedge', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', (e) => perr.push(String(e).slice(0, 180)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text() || '')) perr.push('[console] ' + (m.text() || '').slice(0, 120)); });
    page.on('response', (r) => { if (r.status() >= 400) net.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await DH.installFakeHost(page, { seedId: 'r442' + Date.now(), tauri: true, files: SEED });
    await UI.boot(page, APP_URL, { marker: 'a.card' });

    // ── [1] 活动栏搜索钮 → 搜索面挂出＋聚焦 ─────────────────────────────────
    await page.waitForSelector('[data-workbench-toggle-search]', { timeout: 30000 });
    await page.click('[data-workbench-toggle-search]');
    await page.waitForSelector('[data-workbench-search-input]', { timeout: 15000 });
    await sleep(400);
    const focused = await page.evaluate(() => document.activeElement === document.querySelector('[data-workbench-search-input]'));
    const expanded = await page.evaluate(() => document.querySelector('[data-workbench-toggle-search]')?.getAttribute('aria-expanded'));
    (focused && expanded === 'true')
      ? ok('[1] 活动栏「搜索」钮 ⇒ 搜索面挂出且输入框已聚焦（打开即能打字）')
      : bad('[1] 搜索面挂出＋聚焦', JSON.stringify({ focused, expanded }));

    // ── [2] 输入＋Enter ⇒ 那一发真到宿主边界（args 键集与桥面同形） ───────────
    await page.click('[data-workbench-search-input]');
    await page.keyboard.type('needle42', { delay: 20 });
    await page.keyboard.press('Enter');
    await waitSel(page, '[data-workbench-search-summary]', 10000);
    const c2 = await deskReadout(page);
    const shots = c2.calls.filter((x) => x.method === 'searchInProject');
    const a = shots.length ? shots[0].args : null;
    const keysOk = a && ['caseSensitive', 'exclude', 'include', 'query', 'regex', 'wholeWord'].every((k) => k in a)
      && Object.keys(a).length === 6;
    (shots.length >= 1 && a && a.query === 'needle42' && a.caseSensitive === false && a.regex === false && a.wholeWord === false && keysOk)
      ? ok('[2] 那一发真到宿主边界：desk.calls 记到 searchInProject，args 键集恰六颗（query＋三开关＋include/exclude）与桥面同形')
      : bad('[2] 真到宿主边界', JSON.stringify({ n: shots.length, a }));

    // ── [3] 回包有人读①：总读数与 seed 现算配对＋scannedFiles 语义 ────────────
    const s3 = await page.evaluate(() => {
      const el = document.querySelector('[data-workbench-search-summary]');
      return { text: el ? el.textContent : null, busy: !!document.querySelector('[data-workbench-search-abandon]') };
    });
    const nums = ((s3.text || '').match(/\d+/g) || []).map(Number);
    const r3 = c2.replies.filter((x) => x.method === 'searchInProject').pop();
    // scanned=4：readme/alpha/beta 三颗正例＋bin.dat（二进制照计入 scanned、⛔ 进结果）；
    // 跳目录集/点档在走树阶段就没进来（真宿主 walk_files 同款）。
    (s3.text && nums.length === 2 && nums[0] === 5 && nums[1] === 3 && r3 && r3.data.scannedFiles === 4 && r3.data.matchCount === 5 && !s3.busy)
      ? ok('[3] 回包有人读①：summary「5 处命中 · 3 份文件」与 seed 现算配对；scannedFiles=4（二进制档照计入、跳目录集⛔ 计入——真宿主 scanned 语义）')
      : bad('[3] 总读数配对', JSON.stringify({ s3, nums, replyTail: r3 && { matchCount: r3.data.matchCount, scannedFiles: r3.data.scannedFiles } }));

    // ── [4] 回包有人读②：命中行精确锚（file:line:col 三元组） ─────────────────
    const hit = await page.evaluate(() => {
      const el = document.querySelector('[data-workbench-search-hit="src/alpha.v:2:6"]');
      return el ? { text: el.textContent || '' } : null;
    });
    (hit && hit.text.includes('needle42'))
      ? ok('[4] 命中行精确锚在屏：data-workbench-search-hit="src/alpha.v:2:6"（列＝1 起字符列，行文本含命中词）')
      : bad('[4] 命中行精确锚', JSON.stringify(hit));

    // ── [5] 负普查：跳目录集＋点目录＋点档＋二进制全⛔ 进结果 ──────────────────
    const files5 = await page.evaluate(() => [...document.querySelectorAll('[data-workbench-search-file]')]
      .map((el) => el.getAttribute('data-workbench-search-file')).sort());
    const want5 = ['docs/readme.md', 'src/alpha.v', 'src/beta.v'];
    (JSON.stringify(files5) === JSON.stringify(want5))
      ? ok('[5] 结果集恰三颗：node_modules/dist/target（跳目录集）・.git/.vv（点目录）・.env（点档）・bin.dat（二进制）全⛔ 进结果；readme.md 在场＝全文本搜索⛔ 只搜源码')
      : bad('[5] 负普查（跳目录集/点档/二进制）', JSON.stringify(files5));

    // ── [6] 大小写开关：新一发 caseSensitive=true 到边界＋读数随敏感档变 ────────
    await page.click('[data-workbench-search-case]');
    await pollText(page, '[data-workbench-search-summary]', (t) => /4/.test(t), 10000);
    const c6 = await deskReadout(page);
    const shots6 = c6.calls.filter((x) => x.method === 'searchInProject');
    const a6 = shots6.length ? shots6[shots6.length - 1].args : null;
    const t6 = await page.evaluate(() => (document.querySelector('[data-workbench-search-summary]') || {}).textContent);
    const nums6 = ((t6 || '').match(/\d+/g) || []).map(Number);
    const row6 = await page.evaluate(() => ({
      kept: !!document.querySelector('[data-workbench-search-hit="src/alpha.v:3:10"]'),
      gone: !!document.querySelector('[data-workbench-search-hit="src/alpha.v:3:1"]'),
    }));
    (a6 && a6.caseSensitive === true && nums6.length === 2 && nums6[0] === 4 && nums6[1] === 3 && row6.kept && !row6.gone)
      ? ok('[6] 大小写开关真生效：新一发 args.caseSensitive=true 到边界；读数 5→4 配对（NEEDLE42 那处退出）；行锚 3:10 留、3:1 退')
      : bad('[6] 大小写开关', JSON.stringify({ a6: a6 && { caseSensitive: a6.caseSensitive }, nums6, row6 }));

    // ── [7] 空查询⛔ 发枪：calls 不涨 ────────────────────────────────────────
    const before7 = await deskCallCount(page, 'searchInProject');
    await page.click('[data-workbench-search-input]');   // 焦点拉回输入框（前格点过开关钮——Enter 会打在钮上）
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-search-input]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(ta, '');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.keyboard.press('Enter');
    await sleep(700);
    const after7 = await deskCallCount(page, 'searchInProject');
    (after7 === before7)
      ? ok('[7] 空查询⛔ 发枪：清空＋Enter 后 desk.calls 不涨（前端自己拦＝⛔ 拿整仓灌通道）')
      : bad('[7] 空查询不发枪', JSON.stringify({ before7, after7 }));

    // ── [8] 坏正则拒单上屏：error 脸带 [API_BAD_REQUEST] ─────────────────────
    await page.click('[data-workbench-search-regex]');
    await page.click('[data-workbench-search-input]');   // 焦点拉回输入框（上一步点的是开关钮）
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-search-input]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(ta, '(');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.keyboard.press('Enter');
    await waitSel(page, '[data-workbench-search-error]', 10000);
    const e8 = await page.evaluate(() => (document.querySelector('[data-workbench-search-error]') || {}).textContent);
    (e8 && e8.includes('BAD_REQUEST'))
      ? ok('[8] 坏正则拒单上屏：error 脸亮且带 [API_BAD_REQUEST]（宿主拒单原句过桥——拒单族那格）')
      : bad('[8] 坏正则拒单上屏', JSON.stringify(e8));

    // ── [9] 命中帽活咬：1001 处 ⇒ matchCount=1000＋truncated 横幅＋reason='match' ──
    await page.evaluate(() => {
      const KEY = 'vv-fake-fs';
      const fsTab = JSON.parse(localStorage.getItem(KEY) || '{}');
      fsTab['bigcap.v'] = 'needle42\n'.repeat(1001);
      localStorage.setItem(KEY, JSON.stringify(fsTab));
    });
    await page.click('[data-workbench-search-input]');   // 焦点拉回输入框（[8] 点的是开关钮）
    await page.evaluate(() => {
      const ta = document.querySelector('[data-workbench-search-input]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(ta, 'needle42');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.keyboard.press('Enter');
    await waitSel(page, '[data-workbench-search-truncated]', 10000);
    const c9 = await deskReadout(page);
    const r9 = c9.replies.filter((x) => x.method === 'searchInProject').pop();
    const t9 = await page.evaluate(() => (document.querySelector('[data-workbench-search-summary]') || {}).textContent);
    const nums9 = ((t9 || '').match(/\d+/g) || []).map(Number);
    (r9 && r9.data.matchCount === 1000 && r9.data.truncated === true && r9.data.truncatedReason === 'match'
      && nums9.length === 2 && nums9[0] === 1000 && nums9[1] === 1)
      ? ok('[9] 命中帽活咬：matchCount=1000（⛔ 1001）＋truncated 横幅上屏＋truncatedReason=\'match\' 点名（⛔ 把「没搜完」演成「没有更多」）')
      : bad('[9] 命中帽', JSON.stringify({ nums9, reply: r9 && { matchCount: r9.data.matchCount, truncated: r9.data.truncated, truncatedReason: r9.data.truncatedReason } }));

    // ── [X] 卫生 ────────────────────────────────────────────────────────────
    if (perr.length === 0 && net.length === 0) ok('[X] 卫生：无 pageerror / 无 ≥400');
    else bad('[X] 卫生', JSON.stringify({ perr: perr.slice(0, 3), net: net.slice(0, 3) }));
  } catch (e) {
    bad('fatal', e && e.message ? e.message : String(e));
  } finally {
    try { if (browser) await browser.close(); } catch { }
    try { if (server) server.kill(); } catch { }
    UI.reapViteByPort(PORT);
  }
  console.log(`\nr442 结果：${pass} 过 / ${fail} 红`);
  process.exit(fail > 0 ? 1 : 0);
})();
