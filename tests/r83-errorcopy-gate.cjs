// R83 验收（深度自检卷五新增缺陷 V2）：**错误态与空态那几句界面文字必须是中文**，
// 而且要在**屏幕上**成立（形状闸门绿不等于屏幕对——那句英文可以躲在没被渲染到的分支里）。
//
// 修前的实锤（卷五 s1 截图）：门级网表拒编译之后，画布中央整段是英文
//   「Compilation error」/「Interface validation failed: 4 error(s)」/「No problems. Code is clean.」。
//
// R380 退役账（2026-10-31）：本闸 5 格 UNVERIFIED（[2b][4b][6][7][7b]）的判据对象＝旧 React UI 的
// 状态栏/OutputPanel（App.tsx/OutputPanel.tsx 那批句子主人）——R362 推翻重做时随旧 UI 整体退役，
// 诊断文字的新主人是 CanvasApp/useHostCompile/verilogParse（日志自证）。五格按 r92/r115/r135 同款
// 纪律退役（⛔ 无声删除）；错误文案的中文在屏判据由编译诊断区现役锚承担。复活条件＝那批句子
// 有了新屏面主人（届时从 git 历史抄格重写）。
// R380 账执行记录（2026-11-03，批次B 收尾）：五臂臂码**全部删除**（[4b] 连同 ZH 常量；[2b] 连同
// retiredPhrases 现读；[6] 连同 grab/samples/offenders；[7][7b] 连同 litByFile/apiGone/zh2b）。
// 实查依据（都是"判据已死、恒 skip"，按"宁可显式退役，⛔ 留恒 skip 臂在名册"办）：
//   [4b] 五句中文仅 '没有问题。' 存活（BottomPanel 空态＋en.ts 词典值），其余四句全 src 零命中
//        ⇒ 4/5 阈值永不可达；原靶＝App.tsx / OutputPanel.tsx（状态栏＋OutputPanel 空态）。
//   [2b] 三句旧措辞（接口校验未通过/编译出错/按 F5）的宿主两颗文件已不在仓里，臂体＝无条件 skip()；
//   [6]  `[data-status-message]` 锚全 src **零命中**（本轮 grep 实查）⇒ samples 恒 null、恒走 skip；
//   [7]/[7b] `setMessage(` 全 src **零命中**（同款实查）⇒ apiGone 恒真、两臂恒 skip。
// 本脚本现存五臂（[1][2][3][4][5]）全部实跑；退役臂由 tests/unit/gateArmSelfCheck.test.ts 的
// RETIRED 登记表钉住⛔ 复活（复活即测试红）。

// 这一轮已把它们换进中文（App.tsx / OutputPanel.tsx 各若干处）。
//
// 臂（射程各自说清）：
//   [1] 输出面板**空态**两颗标签：屏幕上看不到那两句英文，且看得到对应中文；
//   [2] 真编译 test_counter.v（拿不到 net 名的门级网表）⇒ 状态条 + 画布占位是中文，
//       并含「接口校验未通过：4 处错误」这句；
//   [3] PROBLEMS 列表里四行行号互不相同且等于 8/9/10/11 —— 这是 V1 的修复**在屏幕上**的再证一次
//       （r81 钉的是结构化字段，那一臂看不见渲染层）；
//   [4] 形状闸门：源码里不许再出现那四句英文（整句 + 关键子串两种措辞各咬一次，防换词绕过）。
//       ⚠ 2026-11-03 起射程**排除 `src/i18n/**`**：i18n 搬家后词典存的是用户可见句子的英文译体
//       （en.ts 的 `'没有问题。': 'No problems.'` 是合法词典值），本臂判据针对的是"源码里硬编码的
//       用户可见句子"、⛔ 词典本体——不排除＝真机每次假红。排除只缩词典这一族，其余 src 全量照扫；
//       反向自证（禁句写进非 i18n 文件必须仍咬红）在批次B 收尾的临时树仿真里跑过（2026-11-03）。
//   （[2b][4b][6][7][7b] 五臂已按 R380 账显式退役——原射程与实查依据见上方执行记录，⛔ 再照旧文加回。）
const { spawn } = require('child_process');
const path = require('path'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules', 'playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1583;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(1583)); } catch { } const URL = `http://localhost:${PORT}/`;
const UI = require('./_ui.cjs');
// 夹具按末段名解析（test_files/ 会被用户在产品里整理）：见 tests/fixtures.cjs
const { fixture } = require('./fixtures.cjs');
const sleep = UI.sleep;
const J = (o) => JSON.stringify(o);
let pass = 0, fail = 0, unverified = 0;
const ok = (n, d) => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d) => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
const skip = (n, d) => { unverified++; console.log(`  UNVERIFIED  ${n}（${d}）`); };

const EN = [
  'No problems. Code is clean.',
  'No output yet. Press F5 to compile.',
  'Interface validation failed:',
  'Compilation error',
  'Press F5 to compile. Check Output panel for details.',
  'Not compiled',
];
// [4b] 用的 ZH 五句清单已随臂退役删除（2026-11-03，why 见头注 R380 账执行记录）。

/** 屏幕上有没有出现某句英文（整页 innerText，含状态条/画布占位/面板） */
const screenHas = (page, needles) => page.evaluate((list) => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ');
  return list.filter((s) => t.includes(s));
}, needles);

/** 屏幕上可见的**整句英文**行（用 _ui.cjs 那份共用的句式规则，⛔ 列禁字清单） */
const screenEnglishLines = (page) => page.evaluate(() => {
  return (document.body.innerText || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}).then((lines) => lines.filter((l) => UI.isEnglishSentence(l)));

/** 屏幕上有汉字（"没把句子删光冒充修好"的分母） */
const screenHasChinese = (page) => page.evaluate(() => /[一-鿿]/.test(document.body.innerText || ''));

(async () => {
  let server, browser;
  try {
    UI.freePort(PORT);
    server = spawn(process.execPath, [require('path').join(__dirname, '..', 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'ignore' });
    server.unref?.();
    const dl = Date.now() + 45000;
    while (Date.now() < dl) { try { if ((await fetch(URL)).ok) break; } catch { } await sleep(500); }
    if (!await fetch(URL).then((r) => r.ok).catch(() => false)) { console.log('FATAL 服务没起来'); process.exit(1); }
    browser = await PW.chromium.launch({ executablePath: EDGE, headless: true });
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    const perr = []; page.on('pageerror', (e) => perr.push(String(e).slice(0, 160)));
    // ⛔ 用 UI.boot（它等 `button[data-activity]`，那颗活动栏只活在 gates.html 的外壳里）：
    // 这一档量的是编译画布＝index.html（CanvasApp 残体），照 tests/r42-verify.cjs 的 L1 走 goto。
    await page.goto(URL, { waitUntil: 'domcontentloaded' }); await sleep(2500);
    // 宿主桩：片 5「全面原生」后错误的出口只剩 `host.publishProblems`/`appendOutput`
    //（旧 OutputPanel / PROBLEMS 面板随旧 React UI 退役）⇒ 屏幕判据之外，问题单从宿主 RPC 载荷现读。
    await UI.installHostStub(page);

    // [1] 空态：还没有电路那一屏（旧那颗「切换输出面板」的状态栏按钮随旧 UI 退役，
    //     现在屏幕上唯一的空态文字就是画布占位那两句 ⇒ 判据同一件事：看得见的是中文、没有英文残留）
    await sleep(800);
    const emptyHit = await screenHas(page, EN.slice(0, 2));
    const emptyEng = await screenEnglishLines(page);
    const emptyZh = await screenHasChinese(page);
    console.log('  [空态] 命中英文=', J(emptyHit), ' 整句英文行=', J(emptyEng), ' 有中文=', emptyZh);
    (emptyHit.length === 0 && emptyEng.length === 0 && emptyZh ? ok : bad)('[1] 空态那几句是中文（屏幕上直接读：无英文残留 + 确有中文）',
      `英文残留=${J(emptyHit)} 整句英文=${J(emptyEng)} 中文=${emptyZh}`);

    // 装一份门级网表并真编译（旧 fileStore.addFile + 『编译』按钮 → 宿主推送单，同一条 yosys-wasm 路径）
    await UI.pushCompile(page, {
      files: [{ name: 'test_counter.v', content: fs.readFileSync(fixture('test_counter.v'), 'utf8') }],
      topModule: 'counter', entryName: 'test_counter.v',
    });
    // 读屏：错误态的落点是「问题单 + 画布上没有电路」，⛔ 读内部 store 状态
    let st = null;
    for (let i = 0; i < 40; i++) {
      await sleep(700);
      const got = await page.evaluate(() => {
        const req = (window.__vvReq || []).find((x) => x.method === 'publishProblems');
        const r = (window.__djsDebug && window.__djsDebug.getPaper && window.__djsDebug.getPaper());
        return {
          items: req && req.args ? (req.args.items || []) : null,
          cells: r ? r.model.getCells().filter((c) => c.get('type') !== 'link').length : 0,
        };
      });
      if (got.items) st = { status: got.items.length ? 'error' : 'compiled', items: got.items, cells: got.cells };
      if (st) break;
    }
    await sleep(2000);
    console.log('  [编译后状态]', J(st && { status: st.status, 条数: st.items.length, cells: st.cells, 首条: st.items[0] }));

    const hit2 = await screenHas(page, EN);
    const eng2 = await screenEnglishLines(page);
    const zh2 = await screenHasChinese(page);
    const msgs = st && st.items ? st.items.map((i) => String(i.message || '')) : [];
    const msgEng = msgs.filter((m) => UI.isEnglishSentence(m));
    console.log('  [错误态屏幕] 英文残留=', J(hit2), ' 整句英文行=', J(eng2), ' 有中文=', zh2, ' 问题单=', J(msgs.slice(0, 4)));
    (st && st.status === 'error' && hit2.length === 0 && eng2.length === 0 && zh2 && msgs.length > 0 && msgEng.length === 0 ? ok : bad)(
      '[2] 门级网表拒编译后：屏幕与交给宿主的问题单都是中文（英文残留为零）',
      `status=${J(st && st.status)} 英文=${J(hit2)} 整句英文=${J(eng2)} 中文=${zh2} 问题单英文句=${J(msgEng)}`);
    // [2b] 已显式退役（2026-11-03，R380 账；原臂＝三句旧措辞在屏可见，宿主已删、臂体无条件 skip——why 见头注执行记录）。

    // PROBLEMS 的行号（宿主 RPC 载荷层再证一次 V1：workbench 就是把这份 items 画进 PROBLEMS 的）
    const items = st && st.items ? st.items : [];
    const nums = items.map((i) => (i && i.line != null ? Number(i.line) : null));
    console.log('  [问题单]', J(items.map((i) => `${i.fileName}:${i.line}`).slice(0, 6)), ' 读到行号=', J(nums));
    (items.length === 0 ? skip : J(nums) === J([8, 9, 10, 11]) ? ok : bad)(
      '[3] PROBLEMS 列表里显示的行号＝8/9/10/11（V1 在屏幕层的再证）',
      items.length === 0 ? '一条都没读到（宿主没收到 publishProblems，不作数）' : `读到=${J(nums)}（共 ${items.length} 条）`);
    await UI.uninstallHostStub(page);

    // 形状闸门：源码里那四句英文必须绝迹（整句 + 子串两种措辞）
    // ⚠ 集合要跟着"文案住在哪"长：R132 的 `App.tsx`/`OutputPanel.tsx` 与 R153 的
    //   `hooks/useCompilePipeline.ts` 都随旧 React UI 退役了（仓里已不存在）。
    //   只盯那两颗已删的文件＝看不见东西的**假绿灯** ⇒ 现在按**整棵 src/ 生产侧**递归扫，
    //   射程只会比旧集合大，不会变小。
    const walkSrc = (rel, acc = []) => {
      const abs = path.join(ROOT, rel);
      if (!fs.existsSync(abs)) return acc;
      for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
        const p = rel + '/' + e.name;
        if (e.isDirectory()) { walkSrc(p, acc); continue; }
        if (/[.](ts|tsx|js)$/.test(e.name) && !p.startsWith('src/i18n/')) acc.push(p);   // 2026-11-03 排除词典射程，why 见头注 [4] 注
      }
      return acc;
    };
    const presentFiles = walkSrc('src');
    // 假绿普查补修（GATE_VACUOUS_AUDIT_2026-11-05 §三）：walkSrc 若扫到 0 颗（src/ 挪走/改名）
    // ⇒ joined='' ⇒ 禁句零命中照绿＝「缺席即通过」。颗数进断言：射程塌了＝红，⛔ 打印了事。
    const scopeOk = presentFiles.length >= 50;   // 现读 src/ 生产侧 ~百颗级；50＝塌了一半才报警的水位
    const joined = presentFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const whole = EN.filter((s) => joined.includes(s));
    const parts = ['Code is clean', 'No output yet', 'validation failed', 'No problems'].filter((s) => joined.includes(s));
    // 反向自证·一：逐条列出**射程内**命中禁句的位置（正常＝空数组；非空即点名到文件，⛔ 只报个数）
    const hitSites = presentFiles.filter((f) => {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      return whole.some((w) => s.includes(w)) || parts.some((q) => s.includes(q));
    });
    (scopeOk && whole.length === 0 && parts.length === 0 ? ok : bad)('[4] 这几句英文在源码里绝迹（整句与关键子串各查一遍，防换词绕过；射程塌了也算红）',
      `整句命中=${J(whole)} 子串命中=${J(parts)} 命中位置=${J(hitSites)}（扫过 ${presentFiles.length} 颗 src 文件，射程已排 src/i18n${scopeOk ? '' : '；⛔ 射程不足 50 颗——「绝迹」无从谈起'}）`);
    // [4b] 已显式退役（2026-11-03，R380 账执行到位；why 见头注执行记录）：原臂＝"对应五句中文确实在
    // 源码里（不是把句子删了冒充修好）"。原靶＝App.tsx / OutputPanel.tsx 的状态栏+OutputPanel 空态；
    // 两颗宿主已随旧 UI 删除，五句实读仅 '没有问题。' 存活 ⇒ 4/5 阈值永不可达，恒 skip 的死臂
    // ⛔ 留在名册里冒充"在册待验"。复活条件＝那批句子有了新屏面主人（届时从 git 历史抄臂重写）。

    // [6] 已显式退役（2026-11-03，R380 账；原臂＝状态栏 `[data-status-message]` 在屏句式——锚点全 src
    // 零命中 ⇒ 恒 skip 死臂；why 与实查见头注执行记录）。
    // [7]/[7b] 已显式退役（2026-11-03，R380 账；原臂＝setMessage 实参句式尺＋对应中文在场——
    // `setMessage(` 全 src 零命中 ⇒ apiGone 恒真、两臂恒 skip；why 与实查见头注执行记录）。

    (perr.length ? bad : ok)('[5] 全程无页面异常', perr.slice(0, 3).join(' | '));
    console.log(`\n===== 结果: ${pass} pass, ${fail} fail, ${unverified} 未验证 =====`);
    console.log(`===== 臂账: 本脚本实跑 ${pass + fail + unverified} 臂／已退役 5 臂（[2b][4b][6][7][7b]，why 见头注 R380 执行记录） =====`);
    await browser.close();
    process.exit(fail > 0 ? 1 : 0);
  } catch (e) {
    fail++;
    console.log('FATAL', String(e).slice(0, 300));
    console.log(`===== 结果: ${pass} pass, ${fail} fail, ${unverified} 未验证 =====`);
    try { await browser?.close(); } catch { }
    process.exit(1);
  } finally {
    try { server?.kill('SIGKILL'); } catch { }
  }
})();
