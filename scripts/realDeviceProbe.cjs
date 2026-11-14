#!/usr/bin/env node
/**
 * R477 · Tauri 真壳 CDP 真机探针（可复现，⛔ 手敲 Console）。
 *
 * 前置：
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9222" pnpm app
 *   curl http://127.0.0.1:9222/json/version    # 判定 WebView2 吃到端口
 * 用法：
 *   node scripts/realDeviceProbe.cjs [cdpUrl] [--max-devices 1400] [--skip-circuit]
 * 产物（.tmpbuild 已 gitignore）：r477-realdevice.json / .log
 *
 * 测两件（CSP 观测另走 scripts/csp-observe.cjs --cdp，不在本脚本重复）：
 *  A. 宿主 RPC 真打：status / childrenOf / createFolder / writeTextFile / readAnyText
 *     —— 复验 R476「资源管理器不屏蔽文件」：.github/.vscode/node_modules 真能写能读；
 *        .git/.vv 仍按 R474 完整性裁决拒（产品裁决，⛔ 顺手放开）。
 *  B. digitaljs 大电路基线：真品 test_files/alu_top/counter.djs 复制放大，
 *     测 new Circuit 构造 + displayOn 同步耗时，对比 layoutEngine:'elkjs'（生产取值）
 *     与 layoutEngine:false（R475 实测基线口径）——补 R475 立项欠的 elkjs 档。
 *     ⚠ 大图会阻塞渲染进程 ⇒ 用**独立新页面**跑，Node 侧超时后关页停档（不拖死主窗口）。
 *     异步布局完成时间需引擎事件，本脚本不谎称测到，只报「构造 + displayOn 同步段」。
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.tmpbuild');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const CDP = argv.find((a) => /^https?:\/\//.test(a)) || 'http://127.0.0.1:9222';
const MAX_DEVICES = Number(opt('--max-devices', '1400'));
const SKIP_CIRCUIT = argv.includes('--skip-circuit');
const SKIP_HOST = argv.includes('--skip-host');
const OUT_NAME = opt('--out', 'r477-realdevice');
const COUNTER = path.join(ROOT, 'test_files', 'alu_top', 'counter.djs');

const withTimeout = (promise, ms, tag) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`${tag} 超过 ${ms}ms`)), ms)),
]);

/** 在真壳主窗口里发一枪 vvh_request，监听垫片转发的 message 事件收回包。 */
async function rpc(page, method, args) {
  const id = `r477-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return page.evaluate(({ id, method, args }) => new Promise((resolve) => {
    const finish = (v) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(v); };
    const onMsg = (ev) => {
      const d = ev.data;
      if (d && d.id === id && (d.vvh === 'res' || d.vvh === 'doc' || d.vvh === 'push')) finish(d);
    };
    const timer = setTimeout(() => finish({ id, timeout: true, method }), 8000);
    window.addEventListener('message', onMsg);
    try {
      const p = window.__TAURI__.core.invoke('vvh_request', {
        msg: JSON.stringify({ vvh: 'req', id, method, args }),
      });
      if (p && p.catch) p.catch((e) => finish({ id, invokeError: String(e), method }));
    } catch (e) { finish({ id, invokeError: String(e), method }); }
  }), { id, method, args });
}

const shape = (r) => ({
  ok: r?.ok ?? null,
  code: r?.error?.code ?? r?.code ?? null,
  error: typeof r?.error === 'string' ? r.error.slice(0, 180)
    : (r?.error?.message ? String(r.error.message).slice(0, 180) : null),
  timeout: !!r?.timeout,
  invokeError: r?.invokeError ?? null,
  keys: r && typeof r === 'object' ? Object.keys(r).slice(0, 14) : [],
});

async function probeHostRpc(main) {
  const out = { status: null, root: null, children: null, cases: [] };
  const st = await rpc(main, 'status', {});
  out.status = shape(st);
  out.root = st?.data?.projectRoot ?? st?.result?.projectRoot ?? st?.projectRoot ?? null;

  const kids = await rpc(main, 'childrenOf', { path: '' });
  out.children = {
    ok: kids?.ok ?? null,
    dirs: (kids?.data?.dirs ?? kids?.result?.dirs ?? []).map((d) => d.name).slice(0, 40),
    files: (kids?.data?.files ?? kids?.result?.files ?? []).map((f) => f.name).slice(0, 40),
    truncated: kids?.data?.truncated ?? null,
    rawKeys: kids && typeof kids === 'object' ? Object.keys(kids) : [],
  };

  // 三颗曾被旧尺屏蔽的目录：建父层（幂等）→ 写 → 读回，逐字验证内容真的落盘。
  for (const dir of ['.github', '.vscode', 'node_modules']) {
    const mk = await rpc(main, 'createFolder', { path: dir });
    const rel = `${dir}/r477-probe.txt`;
    const body = `r477 realdevice ${dir}\n`;
    const w = await rpc(main, 'writeTextFile', { path: rel, content: body, overwrite: true });
    const rd = await rpc(main, 'readAnyText', { path: rel });
    const content = rd?.data?.content ?? rd?.result?.content ?? null;
    // 真机卫生：探针档用完即删（⛔ 在用户工程里留垃圾）；目录可能本来就在，⛔ 顺手删目录。
    const del = await rpc(main, 'deletePath', { path: rel });
    out.cases.push({
      dir, kind: 'must-allow',
      createFolder: shape(mk), write: shape(w), read: shape(rd),
      contentMatches: content === body,
      content: content === null ? null : content.slice(0, 80),
      cleanup: shape(del),
    });
  }
  // 两颗完整性目录：仍应 BAD_REQUEST（R474 产品裁决，⛔ 本批放开）。
  for (const rel of ['.vv/r477-probe.txt', '.git/r477-probe.txt']) {
    const w = await rpc(main, 'writeTextFile', { path: rel, content: 'x', overwrite: true });
    out.cases.push({ dir: rel, kind: 'must-deny', write: shape(w) });
  }
  return out;
}

/** 内置最小合法 digitaljs 输入单元。
 *  仓库 test_files/alu_top/counter.djs 是 jointjs `{cells:[...]}` 画布序列化（42 cells），
 *  ⛔ 不是 digitaljs 的 `{devices,connectors,subcircuits}` 输入；R475 基线里的「真品」另经转换。
 *  这里用同构的合成单元复制放大，口径在报告里明写，⛔ 冒充真品。
 */
const BASE_CIRCUIT = {
  devices: {
    a: { type: 'Input', net: 'a', bits: 1, label: 'a' },
    b: { type: 'Input', net: 'b', bits: 1, label: 'b' },
    g: { type: 'And', bits: 1, label: 'and' },
    y: { type: 'Output', net: 'y', bits: 1, label: 'y' },
  },
  connectors: [
    { from: { id: 'a', port: 'out' }, to: { id: 'g', port: 'in1' }, name: 'w1' },
    { from: { id: 'b', port: 'out' }, to: { id: 'g', port: 'in2' }, name: 'w2' },
    { from: { id: 'g', port: 'out' }, to: { id: 'y', port: 'in' }, name: 'w3' },
  ],
  subcircuits: {},
};

/** 页面内：把单元复制 k 份（id 加后缀），得到 ≈k× 器件的图。 */
const AMPLIFY = `(base, k) => {
  const devices = {}, connectors = [];
  for (let i = 0; i < k; i++) {
    for (const [id, d] of Object.entries(base.devices || {})) devices[id + '_' + i] = JSON.parse(JSON.stringify(d));
    for (const c of (base.connectors || [])) {
      connectors.push(Object.assign({}, c, {
        from: Object.assign({}, c.from, { id: String(c.from.id) + '_' + i }),
        to: Object.assign({}, c.to, { id: String(c.to.id) + '_' + i }),
        name: String(c.name || '') + '_' + i
      }));
    }
  }
  return { devices, connectors, subcircuits: base.subcircuits || {} };
}`;

async function probeCircuit(ctx) {
  const results = [];
  const baseCount = Object.keys(BASE_CIRCUIT.devices).length;
  const targets = [baseCount, 420, 1400, 4200].filter((n) => n <= MAX_DEVICES);
  for (const engine of [false, 'elkjs']) {
    for (const target of targets) {
      let page;
      try {
        page = await ctx.newPage();
        // 同源真壳页面：gates.html 会由 globals.ts 动态注入 digitaljs.js（R459 观测里
        // gates 页 46 条内联 style 违规正来自 digitaljs），拿到 UMD 全局最稳。
        await page.goto('http://localhost:1420/gates.html', { waitUntil: 'domcontentloaded', timeout: 20000 });
        const ready = await page.waitForFunction(
          () => typeof window.digitaljs?.Circuit === 'function', null, { timeout: 15000 },
        ).then(() => true).catch(() => false);
        if (!ready) {
          const diag = await page.evaluate(() => Object.keys(window).filter((k) => /digital|joint/i.test(k)).slice(0, 12));
          results.push({ layoutEngine: engine, devices: target,
            error: 'window.digitaljs.Circuit 没装上；全局候选=' + JSON.stringify(diag) });
          break;
        }
        const measured = await withTimeout(page.evaluate(({ base, target, baseCount, engine, amplifySrc }) => {
          const amplify = eval(amplifySrc);
          const k = Math.max(1, Math.round(target / baseCount));
          const json = amplify(base, k);
          const n = Object.keys(json.devices).length;
          const el = document.createElement('div');
          el.style.cssText = 'position:absolute;left:-99999px;width:1200px;height:800px';
          document.body.appendChild(el);
          const t0 = performance.now();
          const circuit = new window.digitaljs.Circuit(json, { layoutEngine: engine });
          const t1 = performance.now();
          let displayMs = null;
          try { circuit.displayOn(el); displayMs = performance.now() - t1; } catch (e) { /* 记 null */ }
          return { devices: n, constructMs: Math.round(t1 - t0),
            displayMs: displayMs === null ? null : Math.round(displayMs) };
        }, { base: BASE_CIRCUIT, target, baseCount, engine, amplifySrc: AMPLIFY }),
        90000, `${engine}@${target}`);
        results.push({ layoutEngine: engine, ...measured });
      } catch (e) {
        results.push({ layoutEngine: engine, devices: target, error: String(e.message || e) });
        if (/超过/.test(String(e.message))) break;   // 同步构建堵死渲染进程＝更大的档不必再试
      } finally {
        if (page) { try { await page.close(); } catch { /* 已崩 */ } }
      }
    }
  }
  return {
    baseDevices: baseCount, targets,
    source: '合成最小 digitaljs 单元复制放大（仓库 counter.djs 是 jointjs cells 格式，非本输入）',
    results,
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), cdp: CDP, hostRpc: null, circuit: null, error: null };
  let browser;
  try {
    browser = await chromium.connectOverCDP(CDP);
    const ctx = browser.contexts()[0];
    if (!ctx) throw new Error('CDP 连上但没有 context：窗口起来了吗？');
    const pages = ctx.pages();
    report.pages = pages.map((p) => p.url().slice(0, 160));
    const main = pages.find((p) => /app\.html/.test(p.url())) || pages[0];
    if (!main) throw new Error('没有可用页面');
    report.mainPage = main.url().slice(0, 160);
    if (!SKIP_HOST) report.hostRpc = await probeHostRpc(main);
    if (!SKIP_CIRCUIT) report.circuit = await probeCircuit(ctx);
  } catch (e) {
    report.error = String((e && e.stack) || e);
  } finally {
    // connectOverCDP 下不 close：那是用户的真机窗口，只断开本进程。
  }
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.json'), JSON.stringify(report, null, 2) + '\n');
  const lines = [
    `R477 真机探针  ${report.generatedAt}  CDP ${CDP}`,
    `主页面: ${report.mainPage || '(无)'}  共 ${(report.pages || []).length} 页`,
  ];
  if (report.error) lines.push('探针错误: ' + report.error.slice(0, 400));
  const h = report.hostRpc;
  if (h) {
    lines.push('', '=== A. 宿主 RPC 真打（R476「不屏蔽文件」复验）===', `工程根: ${h.root || '(status 没交 root)'}`);
    lines.push(`根目录 dirs: ${(h.children?.dirs || []).join(', ') || '(空)'}`);
    for (const c of h.cases) {
      lines.push(`  [${c.kind}] ${c.dir}: write=${JSON.stringify(c.write)}` +
        (c.kind === 'must-allow' ? ` read=${JSON.stringify(c.read)} contentMatches=${c.contentMatches}` : ''));
    }
  }
  const c = report.circuit;
  if (c && !c.skipped) {
    lines.push('', '=== B. digitaljs 大电路基线（R475 立项欠的 elkjs 档）===', `单元器件数 ${c.baseDevices}`);
    if (c.source) lines.push('  口径: ' + c.source);
    for (const r of c.results) lines.push(`  layoutEngine=${String(r.layoutEngine).padEnd(6)} devices=${String(r.devices).padStart(5)} ` +
      (r.error ? `ERROR ${r.error}` : `construct=${r.constructMs}ms displayOn=${r.displayMs}ms`));
  } else if (c?.skipped) lines.push('', 'B 跳过: ' + c.skipped);
  lines.push('', '口径：构造/displayOn 同步段；异步布局完成时间需引擎事件，本探针不谎称测到。',
    '原始回包见 .tmpbuild/' + OUT_NAME + '.json');
  const text = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, OUT_NAME + '.log'), text);
  process.stdout.write(text);
  process.exit(report.error ? 1 : 0);
})();
