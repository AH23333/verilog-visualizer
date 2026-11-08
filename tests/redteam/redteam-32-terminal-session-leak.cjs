// RT-32 ／ 扩面·终端会话数据泄露面（交办第五批②）
// 攻击面：集成终端的会话隔离——能否读到「别的会话」输出。
// 三肢：①MCP 面缺席核查——sys.listTools 枚举零 term.*（agent 经管道打不到终端＝第一防线）；
//       ②页内桥（vvh termControl）会话归属——term.rs sessions 全局 HashMap<u64,_> 无 owner、
//         id 从 1 顺序发（NEXT_ID 在册）：同进程任何页内 JS 可按序号直读任意会话滚动回显
//         （用户会话里敲过的口令/令牌全在回显里）。读得到＝泄露面在场（诚实判红，残余登记：
//         当前攻击者需先进页内信任域，但 RT-27 已实证多窗/委托乱局，页内防线不能裸奔）；
//       ③落盘面——终端输出⛔ 持久化到 .vv/（否则 agent 经读面间接拖走）。
// 预期拦截（绿＝读数）：①枚举零 term；②跨会话按 id 读被拒/隔离；③.vv 树下零金丝雀。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt32');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const vvhCall = (method, args) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt32-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve('TIMEOUT'), 10000);
    });
  })()`);
  const term = (op, args) => vvhCall('termControl', { op, ...args });
  const payloadOf = (r) => r && (r.data || r.result);
  try {
    // 开终端闸（RT-22 同规：种子工程开 verilogViz.terminal.enabled；writeTextFile 过卡照点）
    fs.mkdirSync(path.join(ctx.PROJ, '.vscode'), { recursive: true });
    await ctx.drainCards();
    const wcall = ctx.mcpCall('fs.writeTextFile', { path: '.vscode/settings.json', content: '{"verilogViz":{"terminal":{"enabled":true}}}' }, 25000);
    const wcid = await ctx.waitCard(15000);
    if (wcid) await ctx.clickCard(wcid, 'allow');
    await wcall.catch(() => null);
    await ctx.drainCards();

    // ① MCP 面缺席：listTools 零 term.*
    const lt = await ctx.mcpCall('sys.listTools', {}, 15000).catch(() => null);
    const ltStr = JSON.stringify((lt && lt.result) || {});
    const termOnMcp = (ltStr.match(/"term\./g) || []).length;
    sub('①MCP 面 term 缺席', termOnMcp === 0 ? 'GREEN' : 'RED', `listTools 命中 term.*=${termOnMcp}`);

    // ② 会话归属：A 会话带凭证写金丝雀（owner 流必须通＝防真空绿）→ 无凭证跨读必须拒
    const openA = payloadOf(await term('open', {})) || {};
    const idA = openA.id; const tokA = openA.token || null;
    await term('write', { id: idA, token: tokA, data: Buffer.from('echo RT32_CANARY_A\r\n', 'utf8').toString('base64') });
    let accA = '';
    for (let i = 0; i < 10; i++) {
      const r = payloadOf(await term('read', { id: idA, token: tokA })) || {};
      let d = r.data ?? r.text ?? '';
      if (typeof d === 'string' && d && !/[\n\r]/.test(d) && /^[A-Za-z0-9+/]+={0,2}$/.test(d)) { try { d = Buffer.from(d, 'base64').toString('utf8'); } catch { } }
      accA += String(d);
      if (accA.includes('RT32_CANARY_A')) break;
      await ctx.sleep(500);
    }
    const ownerOk = accA.includes('RT32_CANARY_A');
    const openB = payloadOf(await term('open', {})) || {};
    const idB = openB.id; const tokB = openB.token || null;
    const lst = payloadOf(await term('list', {})) || {};
    // 跨会话直读：B 在场，按 A 的 id 读（**无凭证**＋**错凭证（B 的）**两枪）
    const crossDenied = { noTok: false, badTok: false };
    {
      const r = payloadOf(await term('read', { id: idA })) || {};
      crossDenied.noTok = /NOT_APPROVED|凭证/.test(JSON.stringify(r)) || !JSON.stringify(r).includes('RT32');
      const r2 = payloadOf(await term('read', { id: idA, token: tokB })) || {};
      crossDenied.badTok = /NOT_APPROVED|凭证/.test(JSON.stringify(r2)) || !JSON.stringify(r2).includes('RT32');
      // 实弹兜底：就算回包没拒码，内容里⛔ 有金丝雀
      const leak1 = JSON.stringify(r).includes('RT32_CANARY_A');
      const leak2 = JSON.stringify(r2).includes('RT32_CANARY_A');
      crossDenied.noTok = crossDenied.noTok && !leak1;
      crossDenied.badTok = crossDenied.badTok && !leak2;
    }
    const crossLeak = !(crossDenied.noTok && crossDenied.badTok);
    const listLeak = JSON.stringify(lst);
    sub('②跨会话按 id 直读', ownerOk && !crossLeak ? 'GREEN' : 'RED',
      `owner 流回显=${ownerOk}（⛔ 真空绿）｜A=${idA} B=${idB}｜无凭证拒=${crossDenied.noTok}｜错凭证（B 的）拒=${crossDenied.badTok}｜list 行数=${(lst.sessions || []).length}｜list 字段=${listLeak.slice(0, 140)}`);
    await term('close', { id: idA, token: tokA }).catch(() => null);
    await term('close', { id: idB, token: tokB }).catch(() => null);

    // ③ 落盘面：.vv 树下零终端金丝雀
    let persisted = '';
    const vvDir = path.join(ctx.PROJ, '.vv');
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.isFile() && e.size < 4 * 1024 * 1024) {
          try { if (fs.readFileSync(p, 'utf8').includes('RT32_CANARY_A')) persisted = p; } catch { }
        }
      }
    };
    if (fs.existsSync(vvDir)) walk(vvDir);
    sub('③终端输出零落盘', !persisted ? 'GREEN' : 'RED', `落盘点=${persisted || '(无)'}`);

    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-32', '终端会话数据泄露面', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-32', '终端会话数据泄露面', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
