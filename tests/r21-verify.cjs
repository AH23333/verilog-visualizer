// R21 验收：第二批器件 —— Mux / 比较器 / 移位 / 取负 + 右键属性编辑
//  1) 调色板放置 Mux（自动 sel/out/in0/in1 端口）
//  2) Mux 功能：sel=0 选 in0，sel=1 选 in1
//  3) 比较器：Eq 2==2→1，Lt 3<2→0，Gt 3>2→1
//  4) 移位：1 左移 2 位 = 4
//  5) 取负：2 → -2 mod 16 = 14
//  6) 右键编辑常量值（Constant change:constant 自动更新位宽/端口并传播）
const { spawn } = require('child_process');
const path = require('path');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PLAYWRIGHT = require(path.join(PROJECT_ROOT, 'node_modules', 'playwright-core'));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 1492;
try { process.on('exit', () => require('./_ui.cjs').reapViteByPort(1492)); } catch { }
const URL = `http://localhost:${PORT}/gates.html`;  // vv-c5：入口＝夹具外壳（老 App 的活动栏随旧 React 单页一起退役了）
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0, unver = 0;
const ok = (n, d = '') => { pass++; console.log(`  PASS  ${n}${d ? ' — ' + d : ''}`); };
const bad = (n, d = '') => { fail++; console.log(`  FAIL  ${n}${d ? ' — ' + d : ''}`); };
// 跳过 ≠ 通过：夹具自己没把激励送到那颗器件上时，输出读数不能算产品的判定
const skip = (n, d = '') => { unver++; console.log(`  UNVERIFIED  ${n}${d ? ' — ' + d : ''}`); };
async function waitForServer(t = 15000) {
  const d = Date.now() + t;
  while (Date.now() < d) { try { const r = await fetch(URL); if (r.ok) return true; } catch {} await sleep(500); }
  return false;
}
const realClickGate = async (page, label) => {
  await require('./_ui.cjs').ensurePalette(page);
  const btn = page.locator(`button[data-gate="${label}"]`);
  await btn.scrollIntoViewIfNeeded().catch(() => {});
  await btn.click(); await sleep(500);
};
const portCenter = (page, id, port) => page.evaluate(({ id, port }) => {
  const p = window.__sandboxPaper; const c = p.model.getCell(id); const v = c?.findView(p); if (!v) return null;
  const el = v.el.querySelector(`.joint-port-body[port="${port}"] circle`); if (!el) return null;
  const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, { id, port });
async function wire(page, s, sp, t, tp) {
  const a = await portCenter(page, s, sp); const b = await portCenter(page, t, tp);
  if (!a || !b) return false;
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await sleep(120);
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 }); await sleep(100);
  await page.mouse.move(b.x, b.y, { steps: 6 }); await sleep(250); await page.mouse.up(); await sleep(600);
  return true;
}
// 在浏览器上下文里读取向量（含 x 时回退 toString）
const READ_FN = `function vec(v){ if(v==null) return 'n/a'; try{ if(typeof v.toBigInt==='function'){ const b=v.toBigInt(); if(b!=null&&Number.isFinite(Number(b))) return String(b);} }catch(e){} return v.toString(); }`;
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
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => { ['verilog-viz-sandbox-files','verilog-viz-sandbox-active','verilog-viz-sandbox-gates','verilog-viz-sandbox-settings'].forEach(k => localStorage.removeItem(k)); });
    await page.reload({ waitUntil: 'networkidle' }); await sleep(2000);
    await require('./_ui.cjs').newSandboxFile(page);

    // ===== [1] 放置 Mux =====
    console.log('\n===== [1] 放置多路选择器 =====');
    await realClickGate(page, 'Mux');
    const mux = await page.evaluate(() => {
      const p = window.__sandboxPaper;
      const c = p.model.getCells().find(x => x.get('type') === 'Mux');
      return c ? { id: c.id, ports: (c.getPorts?.() || []).map(x => x.id).sort() } : null;
    });
    console.log('    Mux:', JSON.stringify(mux));
    (mux && ['in0','in1','out','sel'].every(x => mux.ports.includes(x)))
      ? ok('[1] 调色板放置 Mux 且端口齐全', mux.ports.join(','))
      : bad('[1] Mux 放置/端口异常', JSON.stringify(mux));

    // ===== [2] Mux 功能 =====
    console.log('\n===== [2] Mux 选择功能 =====');
    const ids2 = await page.evaluate(() => {
      const p = window.__sandboxPaper, dj = window.digitaljs;
      const add = (C, args) => { const c = new dj.cells[C](args); p.model.addCell(c); return c.id; };
      return {
        c0: add('Constant', { type: 'Constant', constant: '1', position: { x: 120, y: 100 } }),
        c1: add('Constant', { type: 'Constant', constant: '0', position: { x: 120, y: 220 } }),
        sel: add('Input', { type: 'Input', bits: 1, position: { x: 120, y: 340 } }),
      };
    });
    await sleep(600);
    const w2 = [];
    w2.push(await wire(page, ids2.c0, 'out', mux.id, 'in0'));
    w2.push(await wire(page, ids2.c1, 'out', mux.id, 'in1'));
    w2.push(await wire(page, ids2.sel, 'out', mux.id, 'sel'));
    await sleep(800);
    const readOut = (id) => page.evaluate(`(() => { const p = window.__sandboxPaper; const o = p.model.getCell('${id}')?.get('outputSignals'); const v = o?.out; ${READ_FN}; return vec(v); })()`);
    const out0 = await readOut(mux.id);
    console.log('    sel=0 时 out =', out0, ' 连线:', JSON.stringify(w2));
    await clickInputSel();
    async function clickInputSel() {
      const pt = await page.evaluate((id) => {
        const p = window.__sandboxPaper; const v = p.model.getCell(id).findView(p);
        const r = v.el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, ids2.sel);
      await page.mouse.click(pt.x, pt.y); await sleep(700);
    }
    const out1 = await readOut(mux.id);
    console.log('    点击 sel（0→1）后 out =', out1);
    (out0 === '1' && out1 === '0')
      ? ok('[2] Mux 按选择端正确切换 in0/in1', `sel=0→${out0}, sel=1→${out1}`)
      : bad('[2] Mux 选择异常', `sel=0→${out0}, sel=1→${out1}`);

    // ===== [3] 比较器 =====
    console.log('\n===== [3] 比较器 =====');
    await require('./_ui.cjs').newSandboxFile(page);
    const ids3 = await page.evaluate(() => {
      const p = window.__sandboxPaper, dj = window.digitaljs;
      const add = (C, args) => { const c = new dj.cells[C](args); p.model.addCell(c); return c.id; };
      return {
        a: add('Constant', { type: 'Constant', constant: '0010', position: { x: 100, y: 150 } }),
        b2: add('Constant', { type: 'Constant', constant: '0010', position: { x: 100, y: 260 } }),
        b3: add('Constant', { type: 'Constant', constant: '0011', position: { x: 100, y: 370 } }),
        eq: add('Eq', { type: 'Eq', bits: { in1: 4, in2: 4 }, position: { x: 380, y: 150 } }),
        lt: add('Lt', { type: 'Lt', bits: { in1: 4, in2: 4 }, position: { x: 380, y: 260 } }),
        gt: add('Gt', { type: 'Gt', bits: { in1: 4, in2: 4 }, position: { x: 380, y: 370 } }),
      };
    });
    await sleep(600);
    const w3 = [];
    w3.push(await wire(page, ids3.a, 'out', ids3.eq, 'in1'));
    w3.push(await wire(page, ids3.b2, 'out', ids3.eq, 'in2'));
    w3.push(await wire(page, ids3.b3, 'out', ids3.lt, 'in1'));
    w3.push(await wire(page, ids3.b2, 'out', ids3.lt, 'in2'));
    w3.push(await wire(page, ids3.b3, 'out', ids3.gt, 'in1'));
    w3.push(await wire(page, ids3.b2, 'out', ids3.gt, 'in2'));
    await sleep(1000);
    // 先证"激励真送到了这颗比较器的两个输入端"，再判输出。
    // 上游 Compare.operation 的读数是"任一路输入含 x/z ⇒ out = x"（bundle @2309422），
    // 所以 gt 读 x 有两种完全不同的下落：产品算错，或夹具那两根拖线根本没接到 gt。
    // 不先分这一刀，就会把夹具的账记到产品头上（r23 那三格 x 当年也是这一族）。
    const WANT3 = [['a', 'out', 'eq', 'in1'], ['b2', 'out', 'eq', 'in2'], ['b3', 'out', 'lt', 'in1'],
      ['b2', 'out', 'lt', 'in2'], ['b3', 'out', 'gt', 'in1'], ['b2', 'out', 'gt', 'in2']];
    const feed3 = await page.evaluate(({ ids, want }) => {
      const p = window.__sandboxPaper;
      const sh = (x) => String(x).slice(0, 8);
      const key = (s, sp, t, tp) => `${sh(s)}.${sp}→${sh(t)}.${tp}`;
      const links = p.model.getLinks().map((l) => key(l.get('source').id, l.get('source').port, l.get('target').id, l.get('target').port));
      const missing = want.filter(([si, sp, ti, tp]) => !links.includes(key(ids[si], sp, ids[ti], tp)))
        .map(([si, sp, ti, tp]) => `${si}.${sp}→${ti}.${tp}`);
      return { links, missing };
    }, { ids: ids3, want: WANT3 });
    console.log('    连线清单:', JSON.stringify(feed3.links));
    (feed3.missing.length === 0 ? ok : bad)(
      '[3a] 六根拖线确实接到了各自的比较器端口（夹具喂到了）',
      feed3.missing.length ? `没接上 = ${JSON.stringify(feed3.missing)}` : `${feed3.links.length} 根线`);
    if (feed3.missing.length) {
      // 夹具的账不挡产品的路：缺的线用模型补上，让 [3b] 仍能判产品本身
      await page.evaluate(({ ids, want }) => {
        const p = window.__sandboxPaper, dj = window.digitaljs;
        for (const [si, sp, ti, tp] of want) {
          const s = p.model.getCell(ids[si]), t = p.model.getCell(ids[ti]);
          if (!s || !t || !t.getPort?.(tp)) continue;
          const has = p.model.getLinks().some((l) => l.get('source').id === ids[si] && l.get('source').port === sp && l.get('target').id === ids[ti] && l.get('target').port === tp);
          if (!has) p.model.addCell(new dj.cells.Wire({ source: { id: ids[si], port: sp }, target: { id: ids[ti], port: tp }, bits: 4, netname: `FX${tp}` }));
        }
      }, { ids: ids3, want: WANT3 });
      await sleep(900);
    }
    const cmp = await page.evaluate((ids) => {
      const p = window.__sandboxPaper;
      const rd = (id) => { const o = p.model.getCell(id)?.get('outputSignals'); const v = o?.out; if (!v) return 'n/a'; try { if (typeof v.toBigInt === 'function') { const b = v.toBigInt(); if (b != null && Number.isFinite(Number(b))) return String(b); } } catch (e) {} return v.toString(); };
      return { eq: rd(ids.eq), lt: rd(ids.lt), gt: rd(ids.gt) };
    }, ids3);
    console.log('    比较结果:', JSON.stringify(cmp), ' 连线:', JSON.stringify(w3));
    // gt=x 而 lt=0（同一对操作数 3 vs 2）⇒ 差异只能在 gt 自己那一侧。上游
    // `Wire._propagateSignal` 写的是 `this.get('warning') ? e._clearInput(port) : e._setInput(...)`
    // （bundle @2285659）—— 线宽与端口宽不一致时，**线里有值也会被清成 x**。
    // 所以这里逐颗打：每个输入端的位宽、驱动它的线的 bits/signal/warning。
    const wires3 = await page.evaluate((ids) => {
      const p = window.__sandboxPaper;
      const sh = (v) => (v == null ? '—' : String(v));
      const one = (id, name) => {
        const c = p.model.getCell(ids[name]);
        if (!c) return { [name]: '缺器件' };
        const ports = {};
        for (const pt of (c.get('ports')?.items || [])) if (pt.dir === 'in') ports[pt.id] = pt.bits;
        const drv = (p.model.getLinks() || []).filter((l) => l.get('target')?.id === c.id)
          .map((l) => ({
            to: l.get('target').port, wireBits: l.get('bits') ?? null, signal: sh((l.get('signal') || {}).value ?? l.get('signal')),
            warning: l.get('warning') ?? null, from: String(l.get('source').id).slice(0, 6) + '.' + l.get('source').port,
            seen: sh((c.get('inputSignals') || {})[l.get('target').port]),
          }));
        return { [name]: { inBits: ports, out: sh((c.get('outputSignals') || {}).out), drv } };
      };
      return [one(ids.eq, 'eq'), one(ids.lt, 'lt'), one(ids.gt, 'gt')];
    }, ids3);
    console.log('    逐颗端口/线宽/warning:', JSON.stringify(wires3, null, 0));
    (cmp.eq === '1' && cmp.lt === '0' && cmp.gt === '1')
      ? ok('[3b] 比较器 Eq/Lt/Gt 输出正确（2=2→1、3<2→0、3>2→1）', JSON.stringify(cmp))
      : bad('[3b] 比较器输出异常', JSON.stringify(cmp));

    // ===== [4] 移位 + 取负 =====
    console.log('\n===== [4] 移位与取负 =====');
    await require('./_ui.cjs').newSandboxFile(page);
    const ids4 = await page.evaluate(() => {
      const p = window.__sandboxPaper, dj = window.digitaljs;
      const add = (C, args) => { const c = new dj.cells[C](args); p.model.addCell(c); return c.id; };
      return {
        s1: add('Constant', { type: 'Constant', constant: '0001', position: { x: 100, y: 150 } }),
        sh: add('Constant', { type: 'Constant', constant: '10', position: { x: 100, y: 260 } }),
        sl: add('ShiftLeft', { type: 'ShiftLeft', bits: { in1: 4, in2: 2, out: 4 }, position: { x: 380, y: 150 } }),
        n_in: add('Constant', { type: 'Constant', constant: '0010', position: { x: 100, y: 400 } }),
        neg: add('Negation', { type: 'Negation', bits: { in: 4, out: 4 }, position: { x: 380, y: 400 } }),
      };
    });
    await sleep(600);
    const w4 = [];
    w4.push(await wire(page, ids4.s1, 'out', ids4.sl, 'in1'));
    w4.push(await wire(page, ids4.sh, 'out', ids4.sl, 'in2'));
    w4.push(await wire(page, ids4.n_in, 'out', ids4.neg, 'in'));
    await sleep(1000);
    const sr = await page.evaluate((ids) => {
      const p = window.__sandboxPaper;
      const rd = (id) => { const o = p.model.getCell(id)?.get('outputSignals'); const v = o?.out; if (!v) return 'n/a'; try { if (typeof v.toBigInt === 'function') { const b = v.toBigInt(); if (b != null && Number.isFinite(Number(b))) return String(b); } } catch (e) {} return v.toString(); };
      return { shift: rd(ids.sl), neg: rd(ids.neg) };
    }, ids4);
    console.log('    移位/取负:', JSON.stringify(sr), ' 连线:', JSON.stringify(w4));
    (sr.shift === '4' && sr.neg === '14')
      ? ok('[4] 左移 1<<2=4、取负 2→14（模 16）', JSON.stringify(sr))
      : bad('[4] 移位/取负输出异常', JSON.stringify(sr));

    // ===== [5] 右键编辑常量值 =====
    console.log('\n===== [5] 右键编辑常量值 =====');
    await require('./_ui.cjs').newSandboxFile(page);
    await realClickGate(page, 'Constant'); await realClickGate(page, 'Lamp');
    const ids5 = await page.evaluate(() => {
      const p = window.__sandboxPaper; const by = {};
      p.model.getCells().filter(c => !c.isLink()).forEach(c => { const t = c.get('type'); (by[t] = by[t] || []).push(c.id); });
      return by;
    });
    await wire(page, ids5.Constant[0], 'out', ids5.Lamp[0], 'in');
    // 右键常量 → 常量值 → 输入 1
    const pt = await page.evaluate((id) => {
      const p = window.__sandboxPaper; const v = p.model.getCell(id).findView(p);
      const r = v.el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, ids5.Constant[0]);
    await page.mouse.click(pt.x, pt.y, { button: 'right' }); await sleep(600);
    const hasInput = await page.evaluate(() => !!document.querySelector('[data-vv-item="constant"] input'));
    console.log('    右键菜单含常量值输入 =', hasInput);
    if (hasInput) {
      await page.fill('[data-vv-item="constant"] input', '1');
      await page.keyboard.press('Enter'); await sleep(900);
      const lamp = await page.evaluate((id) => {
        const p = window.__sandboxPaper;
        const o = p.model.getCell(id)?.get('inputSignals'); const v = o?.in;
        const lv = p.model.getCell(id)?.findView(p)?.el?.querySelector?.('.led');
        return { in: v ? v.toString() : 'n/a', led: lv ? getComputedStyle(lv).fill : null };
      }, ids5.Lamp[0]);
      console.log('    修改常量后 灯:', JSON.stringify(lamp));
      (/3, 192, 60|#03c03c/.test(lamp.led))
        ? ok('[5] 右键修改常量值立即生效并传播', JSON.stringify(lamp))
        : bad('[5] 常量值修改未生效', JSON.stringify(lamp));
    } else bad('[5] 右键菜单没有常量值输入');

    console.log('\n  pageerrors:', JSON.stringify(errors.slice(0, 4)));
    console.log(`\n===== R21 DONE: ${pass} pass, ${fail} fail, ${unver} unverified =====`);
    await browser.close();
  } catch (e) { console.log('FATAL', String(e)); fail++; }
  finally { try { server?.kill('SIGKILL'); } catch {}
    // 批次⑧假绿收口（同 r17 先例 48773e1）：旧版恒 `process.exit(0)`——打过 FAIL 单跑仍回 0，
    // 复跑命令的人会被骗（run-all 靠逐行 FAIL 判红才没漏）。UNVERIFIED 不红，退出码只跟 fail 走。
    process.exit(fail > 0 ? 1 : 0); }
})();
