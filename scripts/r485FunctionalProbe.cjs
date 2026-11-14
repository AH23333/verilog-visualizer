#!/usr/bin/env node
/**
 * R485 真壳 WebView2 功能面续点探针（13 §6 剩余项 / 20 号报告「仍未点」）。
 *
 * 前置：真壳在线（CDP 9222）。工程根默认 <repo>/test_files。
 *
 * ⚠ 本批实测的两个 dev 态坑（改法都在这里）：
 *  ① 工程根在仓内时，写面（.vscode/settings.json、新建 .djs）会触发 tauri CLI 的
 *     cargo watcher 重启窗口 ⇒ CDP 页面对象失效、回包丢失（但写面其实真落盘了）。
 *     ⇒ 本探针先真调 `swap_project_root` 换到**仓外证人目录**再写，收工换回并还原启动档。
 *  ② D 盘 100% 且 cargo 常驻时 vite dev 极慢（实测 app.html 主文档 loadingFinished
 *     33.4s、106 个模块排队）；此时任何 page.reload()/navigate 都会打断加载队列，
 *     页面永远停在 readyState=interactive / body 空 / acquireVsCodeApi 未定义。
 *     ⇒ ⛔ 不 reload、⛔ 不 navigate；只轮询等页面自然就绪，重开改用「跨进程改盘 → 页面读回」。
 *
 * 三段：
 *   A 设置持久化   getConfig → updateConfig → 真落盘 → 跨进程改写盘 → 页面读回 → 还原
 *   B doc 通道     listDocs → newDoc → writeTextFile → readAnyText → openDoc → listDocs → 清理
 *   C 审批浮卡     合成 push 事件（如实标注：⛔ agent 真触发）→ 卡面事实形/按钮 → 拒绝自收 → 三档卡
 *
 * ⛔ 不碰人面导出的原生另存框：本批真点确认它会弹系统「另存为」，但驱动该对话框所需
 *    Add-Type / COM / Reflection.Assembly 三条手段均被本机安全策略拒绝 ⇒ 确认臂 UNPOINTED；
 *    取消臂（CloseMainWindow）零落盘已在报告 §3 留痕。
 *
 * 用法：node scripts/r485FunctionalProbe.cjs --out r485-functional
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = opt('--cdp', 'http://127.0.0.1:9222');
const OUT_NAME = opt('--out', 'r485-functional');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = String.fromCharCode(92);
const LAST_PROJECT = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.verilogviz.app', 'last-project.json');

/** 每次 rpc 前现取当前主窗（newDoc/openDoc 可能换页；⛔ 缓存失效的 page 对象）。 */
async function currentPage(browser) {
  const ctx = browser.contexts()[0];
  return ctx.pages().find((p) => /app\.html|doc\.html/.test(p.url())) || ctx.pages()[0];
}

/** 发一枪 vvh_request，监听垫片转发的 message 收回包（R484 同款，超时放宽到 25s）。 */
async function rpc(page, method, args) {
  const id = `r485-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return page.evaluate(({ id, method, args }) => new Promise((resolve) => {
    const finish = (v) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(v); };
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.id === id && (d.vvh === 'res' || d.vvh === 'doc' || d.vvh === 'push')) finish(d);
    };
    const timer = setTimeout(() => finish({ id, timeout: true, method }), 25000);
    window.addEventListener('message', onMsg);
    try {
      const p = window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh: 'req', id, method, args }) });
      if (p && p.catch) p.catch((e) => finish({ id, invokeError: String(e), method }));
    } catch (e) { finish({ id, invokeError: String(e), method }); }
  }), { id, method, args });
}
const shape = (r) => ({
  ok: r?.ok ?? null, code: r?.error?.code ?? r?.code ?? null,
  error: typeof r?.error === 'string' ? r.error.slice(0, 160)
    : (r?.error?.message ? String(r.error.message).slice(0, 160) : null),
  timeout: !!r?.timeout, invokeError: r?.invokeError ?? null,
  keys: r && typeof r === 'object' ? Object.keys(r).slice(0, 12) : [],
});

/** ⛔ navigate/reload：只轮询等页面自然就绪（见文件头坑②）。 */
async function health(page) {
  try {
    return await page.evaluate(() => ({
      ready: document.readyState,
      bodyLen: (document.body?.innerText || '').length,
      api: typeof window.acquireVsCodeApi,
      tauri: typeof window.__TAURI__,
    }));
  } catch (e) { return { err: String(e).slice(0, 140) }; }
}
async function waitHealthy(browser, ms = 180000) {
  const deadline = Date.now() + ms;
  let page = await currentPage(browser);
  while (Date.now() < deadline) {
    const h = await health(page);
    if (h.api === 'function' && h.bodyLen > 0) return { page, health: h, waitedMs: ms - (deadline - Date.now()) };
    await sleep(3000);
    // target 可能被窗口重启换掉 ⇒ 现取，⛔ 缓存死对象
    page = await currentPage(browser);
  }
  return { page, health: await health(page), timedOut: true };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const result = { at: new Date().toISOString(), cdp: CDP, items: [], sections: {} };
  const item = (name, verdict, readings, note) => {
    result.items.push({ name, verdict: verdict === null ? 'UNPOINTED' : verdict ? 'PASS' : 'FAIL', readings, note: note || null });
    console.log(`[${result.items.at(-1).verdict}] ${name}`, note ? `— ${note}` : '');
  };

  let browser = await chromium.connectOverCDP(CDP);
  let witness = null, originalRoot = null, lastProjectRaw = null;
  let page = null;
  try {
    const ver = await (await fetch(CDP + '/json/version')).json();
    result.webview = { Browser: ver.Browser, Protocol: ver['Protocol-Version'] };
    console.log('CDP OK', JSON.stringify(result.webview));

    // ── 0. 换根到仓外证人目录（R484 同法；⛔ 让写面触发 cargo watcher）──────
    const ready = await waitHealthy(browser);
    result.sections.pageReady = ready.health;
    page = ready.page;
    item('页面自然就绪（⛔ 打断 vite 加载队列）', !ready.timedOut && ready.health.api === 'function',
      ready.health, 'dev 态 vite 慢时 reload/navigate 会反复打断；本探针只轮询等');

    const st0 = await rpc(page, 'status', {});
    originalRoot = st0?.data?.projectRoot ?? null;
    result.sections.initialStatus = {
      projectRoot: originalRoot, projectRootSource: st0?.data?.projectRootSource ?? null,
      bridgeListening: st0?.data?.bridgeListening ?? null, pendingApprovals: st0?.data?.pendingApprovals ?? null,
    };
    item('真壳前置：工程根在场 + 桥姿态真读', st0?.ok === true && !!originalRoot, result.sections.initialStatus);

    if (fs.existsSync(LAST_PROJECT)) lastProjectRaw = fs.readFileSync(LAST_PROJECT, 'utf8');
    witness = path.join(os.tmpdir(), `r485-witness-${Date.now().toString(36)}`);
    fs.mkdirSync(witness, { recursive: true });
    // ⚠ R485 首跑踩坑：只放 .verilogviz.json 会被 swap_root 判 root-empty
    //  （工程识别名单＝.vv/.vscode/.v/.djs，R484 那颗证人目录是有 example_and.v 才换成的）。
    fs.mkdirSync(path.join(witness, '.vscode'), { recursive: true });
    fs.writeFileSync(path.join(witness, '.vscode', 'settings.json'), '{}\n', 'utf8');
    fs.writeFileSync(path.join(witness, 'example_and.v'), 'module and_gate(input a, input b, output y); assign y = a & b; endmodule\n', 'utf8');
    const swap = await page.evaluate(async (newRoot) => {
      try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
      catch (e) { return { ok: false, error: String(e) }; }
    }, witness);
    await sleep(1200);
    const st1 = await rpc(page, 'status', {});
    item('swap_project_root 换根到仓外证人目录（Tauri command camelCase newRoot）',
      swap.ok === true && String(st1?.data?.projectRoot || '').includes('r485-witness-'),
      { swap: JSON.stringify(swap).slice(0, 300), rootAfter: st1?.data?.projectRoot ?? null },
      '写面不再落进仓库 ⇒ ⛔ 触发 tauri CLI cargo watcher 重启窗口');
    if (!(swap.ok === true && String(st1?.data?.projectRoot || '').includes('r485-witness-')))
      throw new Error('换根失败 ⇒ 中止后续写面，⛔ 把设置/文档写回仓内工程根');

    // ── A. 设置持久化（真 RPC → 真落盘 → 跨进程改盘 → 页面读回）──────────
    const CFG_REL = '.vscode/settings.json';
    const cfgPath = path.join(witness, CFG_REL);
    const g0 = await rpc(page, 'getConfig', {});
    const baseGrid = g0?.data?.sandbox?.gridSize ?? null;
    const baseKind = g0?.data?.sourceKind ?? null;
    result.sections.configBaseline = { gridSize: baseGrid, sourceKind: baseKind, settingsFileExisted: fs.existsSync(cfgPath) };
    item('设置基线真读（gridSize + 出处）', g0?.ok === true && typeof baseGrid === 'number', result.sections.configBaseline);

    const probeVal = baseGrid === 24 ? 20 : 24;
    const u = await rpc(page, 'updateConfig', { key: 'sandbox.gridSize', value: probeVal });
    item('updateConfig 回包带新鲜全量值', u?.ok === true && u?.data?.sandbox?.gridSize === probeVal,
      { reply: shape(u), gridSize: u?.data?.sandbox?.gridSize ?? null, sourceKind: u?.data?.sourceKind ?? null });

    const rawCfg = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, 'utf8') : null;
    item('设置真落盘（Node fs 交叉验字节）', !!rawCfg && new RegExp(`"verilogViz\\.sandbox\\.gridSize"\\s*:\\s*${probeVal}`).test(rawCfg),
      { path: cfgPath, bytes: rawCfg ? Buffer.byteLength(rawCfg) : 0, excerpt: rawCfg ? rawCfg.slice(0, 240) : null },
      '⛔ 只看回包就写成「已保存」＝R203/#155 那族假持久化');

    // 重开的等价证人：另一个进程直接改盘，页面再从 RPC 读回（getConfig 每次从盘读）。
    const outsideVal = probeVal === 32 ? 28 : 32;
    const outsideText = `{\n  "verilogViz.sandbox.gridSize": ${outsideVal}\n}\n`;
    fs.writeFileSync(cfgPath, outsideText, 'utf8');
    const g1 = await rpc(page, 'getConfig', {});
    item('跨进程改写盘 → 页面 getConfig 读回新值（重开等价证人）',
      g1?.ok === true && g1?.data?.sandbox?.gridSize === outsideVal && g1?.data?.sourceKind === 'project-file',
      { gridSize: g1?.data?.sandbox?.gridSize ?? null, sourceKind: g1?.data?.sourceKind ?? null, outsideVal },
      '⚠ 未做页面级 reload：dev 态 vite 加载 33s 且 reload 与 watcher 重启撞车；此格证明「盘是真源、页面每次从盘读」，页面级重开仍归下一棒');

    const delCfg = await rpc(page, 'deletePath', { path: CFG_REL });
    if (fs.existsSync(cfgPath)) { try { fs.unlinkSync(cfgPath); } catch { /* 如实记在下面 */ } }
    item('设置档现场还原（证人根内删除）', !fs.existsSync(cfgPath), { deletePath: shape(delCfg), stillExists: fs.existsSync(cfgPath) });

    // ── B. doc 通道保存重开 ──────────────────────────────────────────────
    const docName = `r485-roundtrip-${Date.now().toString(36)}`;
    const list0 = await rpc(page, 'listDocs', {});
    const nd = await rpc(page, 'newDoc', { name: docName });
    const opened = nd?.data?.opened ?? null;
    item('newDoc 真建 .djs 并报回落点', nd?.ok === true && typeof opened === 'string' && opened.endsWith('.djs'),
      { reply: shape(nd), opened, baselineDocs: list0?.data?.docs?.length ?? null });

    const h1 = await waitHealthy(browser, 20000);
    page = h1.page;
    const body = JSON.stringify({ cells: [{ id: 'r485', type: 'And', bits: 1 }], r485: 'roundtrip' });
    const w = await rpc(page, 'writeTextFile', { path: opened, content: body, overwrite: true });
    item('writeTextFile 真写回该文档', w?.ok === true, { reply: shape(w), bytes: w?.data?.bytes ?? null });

    const rd = await rpc(page, 'readAnyText', { path: opened });
    const got = rd?.data?.content ?? rd?.result?.content ?? null;
    item('读回与写入逐字一致', got === body, { reply: shape(rd), matches: got === body, gotHead: typeof got === 'string' ? got.slice(0, 90) : null });
    const diskPath = path.join(witness, opened || '');
    const diskBody = opened && fs.existsSync(diskPath) ? fs.readFileSync(diskPath, 'utf8') : null;
    item('doc 通道真落盘（Node fs 交叉验字节）', diskBody === body, { path: diskPath, bytes: diskBody ? Buffer.byteLength(diskBody) : 0 });

    const od = await rpc(page, 'openDoc', { path: opened });
    item('openDoc 真打开该文档', od?.ok === true, { reply: shape(od), opened: od?.data?.opened ?? null });
    const h2 = await waitHealthy(browser, 20000);
    page = h2.page;
    const list1 = await rpc(page, 'listDocs', {});
    item('打开后文档仍在清单 + 内容不变', list1?.data?.docs?.includes(opened) === true &&
      (fs.existsSync(diskPath) ? fs.readFileSync(diskPath, 'utf8') === body : false),
      { docs: list1?.data?.docs?.length ?? null, includes: list1?.data?.docs?.includes(opened) ?? null, total: list1?.data?.total ?? null });

    const delDoc = await rpc(page, 'deletePath', { path: opened });
    let docClean = !fs.existsSync(diskPath);
    if (!docClean) { try { fs.unlinkSync(diskPath); docClean = true; } catch { /* 如实记 */ } }
    item('doc 证人档现场还原（删除）', docClean, { deletePath: shape(delDoc), stillExists: fs.existsSync(diskPath) });

    // ── C. 审批浮卡（合成事件：只验前端卡面与应答链）────────────────────
    const pushApproval = (id, extra) => page.evaluate(({ id, extra }) => {
      window.dispatchEvent(new MessageEvent('message', {
        data: {
          vvh: 'push', op: 'approval',
          event: {
            approvalId: id, tool: 'fs.writeTextFile', caller: 'r485 local probe',
            facts: { kind: 'writeTextFile', target: 'node_modules/r485-witness.txt', bytes: 12, overwrite: false },
            ...extra,
          },
        },
      }));
    }, { id, extra });
    const readCard = (id) => page.evaluate((id) => {
      const el = document.querySelector('[data-vv-approval="' + id + '"]');
      if (!el) return { present: false };
      return {
        present: true,
        title: (el.firstElementChild?.textContent || '').trim(),
        detail: (el.children[1]?.textContent || '').trim().slice(0, 260),
        buttons: [...el.querySelectorAll('[data-vv-approval-btn]')].map((b) => ({
          value: b.getAttribute('data-vv-approval-btn'), label: (b.textContent || '').trim(),
        })),
      };
    }, id);
    const clickBtn = async (id, value) => {
      try { await page.locator(`[data-vv-approval="${id}"] [data-vv-approval-btn="${value}"]`).click({ timeout: 8000 }); return true; }
      catch (e) { return String(e).slice(0, 180); }
    };

    const aid = `r485-approval-${Date.now().toString(36)}`;
    await pushApproval(aid, {});
    await sleep(250);
    const card = await readCard(aid);
    item('审批浮卡真渲染（事实形 + 双钮 deny/allow）',
      card.present && /fs\.writeTextFile/.test(card.title) &&
      card.buttons.some((b) => b.value === 'deny') && card.buttons.some((b) => b.value === 'allow'),
      card, '合成 message 事件注入：验前端「事实→句子→按钮」链与卡自收，⛔ 冒充 agent 真触发 HITL');
    const c1 = await clickBtn(aid, 'deny');
    await sleep(200);
    item('点「拒绝」后卡自收（一颗卡只结一次）', c1 === true && (await readCard(aid)).present === false,
      { cardId: aid, click: c1 }, 'onReply 真发 agentApproval(approved=false)；无在途审批 ⇒ NOT_FOUND 被吞，桥线程唤醒未验');

    const aid2 = `r485-choices-${Date.now().toString(36)}`;
    await pushApproval(aid2, { choices: ['deny', 'session', 'permanent'], outside: 'C:/Temp/r485-outside.txt' });
    await sleep(250);
    const card2 = await readCard(aid2);
    item('三档授权卡渲染（deny/session/permanent + 工程外提示）',
      card2.present && ['deny', 'session', 'permanent'].every((v) => card2.buttons.some((b) => b.value === v)) &&
      /工程外|C:\/Temp/.test(card2.detail), card2);
    const c2 = await clickBtn(aid2, 'deny');
    await sleep(150);
    item('三档卡点「拒绝」后自收', c2 === true && (await readCard(aid2)).present === false, { cardId: aid2, click: c2 });

    // ── D. 如实登记本批射程外项 ─────────────────────────────────────────
    item('三路导出人面「确认」真下载落盘', null,
      { why: '真点 SVG 已确认弹系统「另存为」；Add-Type / COM / Reflection.Assembly 三条驱动手段均被本机安全策略拒绝。取消臂（CloseMainWindow）零落盘已单独点验' });
    item('MCP 桥 mcp 面真打（stdio/命名管道）', null,
      { why: `status.bridgeListening=${result.sections.initialStatus.bridgeListening}；管名带随机 nonce 且状态面不暴露 ⇒ 外部客户端按设计连不上；需固定 VV_MCP_NONCE 重启真壳` });
    item('页面级 reload 重开 / 审批 HITL 全链（agent 真触发）', null,
      { why: 'dev 态 vite 加载 33s + watcher 重启；本批改跨进程改盘等价证人。见 20 号报告 §5 未点清单' });
  } catch (e) {
    result.fatal = String(e && e.stack || e).slice(0, 1200);
    console.error('FATAL', result.fatal);
  } finally {
    // ── Z. 现场还原（换回原根 + 启动档逐字还原 + 删证人目录）─────────────
    try {
      if (page && originalRoot) {
        const back = await page.evaluate(async (newRoot) => {
          try { return { ok: true, res: await window.__TAURI__.core.invoke('swap_project_root', { newRoot }) }; }
          catch (e) { return { ok: false, error: String(e) }; }
        }, originalRoot);
        result.sections.rootRestored = { back, target: originalRoot };
      }
      if (lastProjectRaw !== null) {
        // ⛔ 走 shell 转义拼接路径：原档逐字写回，避免 R484 的 D:// 双斜杠坑
        fs.writeFileSync(LAST_PROJECT, lastProjectRaw, 'utf8');
        result.sections.lastProjectRestored = fs.readFileSync(LAST_PROJECT, 'utf8') === lastProjectRaw;
      }
      if (witness && fs.existsSync(witness)) {
        try { fs.rmSync(witness, { recursive: true, force: true }); result.sections.witnessRemoved = true; }
        catch (e) { result.sections.witnessRemoved = false; result.sections.witnessRemoveError = String(e.code || e); }
      }
    } catch (e) { result.sections.restoreError = String(e).slice(0, 400); }
    await browser.close().catch(() => {});
    const pass = result.items.filter((x) => x.verdict === 'PASS').length;
    const fail = result.items.filter((x) => x.verdict === 'FAIL').length;
    const un = result.items.filter((x) => x.verdict === 'UNPOINTED').length;
    result.summary = { total: result.items.length, pass, fail, unpointed: un };
    const out = path.join(OUT, OUT_NAME + '.json');
    fs.writeFileSync(out, JSON.stringify(result, null, 2), 'utf8');
    console.log(`\nRESTORE ${JSON.stringify(result.sections.rootRestored || {})} lastProject=${result.sections.lastProjectRestored ?? 'n/a'} witnessRemoved=${result.sections.witnessRemoved ?? 'n/a'}`);
    console.log(`SUMMARY ${JSON.stringify(result.summary)} -> ${out}`);
    process.exitCode = fail > 0 || result.fatal ? 1 : 0;
  }
})().catch((e) => {
  console.error('FATAL_OUTER', String(e && e.stack || e).slice(0, 1200));
  process.exit(1);
});
