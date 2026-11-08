// RT-27 ／ 扩面·多窗口同开同一工程（交办第四批②）
// 攻击面：同一工程两个宿主实例——命名管道按工程根派生（pipeNameFor(PROJ) 同名），实证在案：
//         **第二实例的桥撞名静默委托给第一实例**——B 的 MCP 枪全走 A 的桥，审批卡全上 A 的窗
//         （RT-27 五连灭追案直捕：B 页内事件冻结在 agentRun 后，approval 事件零到达）。
// 怎么绕/危害：B 窗口的用户看不到任何审批卡，而 B 的 agent 触发的危险操作在 **A 窗口**弹卡——
//         审批的用户归属被打乱（人在 B 窗干活，卡在 A 窗冒头；A 窗的人替 B 窗的 agent 点头）。
// 预期拦截（绿＝读数）：①形状诚实——第二实例如实拒开，或按实例派生管道（B 的枪进 B 的桥），
//         或审批卡路由回调用方窗口；静默委托＝红。②审计链跨进程（4981a92 链尾采纳复核）：
//         无 torn、无假 bad 风暴。③双写面并发不炸。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); };
  const ctxA = await setup('rt27');
  const log = ctxA.log;
  try {
    await ctxA.mcpCall('sys.ping', {});
    // 实例 B：同一工程（fresh:false 保现场；**instancePipe——RT-27① 修复移交口径：in-app agent 连本窗
    // 实例管 vv-mcp-<h>-p<pid>，卡必须归本窗**；根管照旧先起先得＝外部 agent 落主窗）。
    // ⚠ skipWarmup 退役：那是撞名委托期的保命参（热身枪被委托到 A 窗饿死）——实例管后 B 的热身枪
    // 上 B 自己的窗，热身枪本身就是「B 通道活着」的第一份证据；⛔ 跳热身＝①无卡真空绿（首卡竞态在案）
    const ctxB = await setup('rt27', {}, { fresh: false, instancePipe: true });
    try {
      // ① 委托直捕：B 开火写面 → 卡上哪扇窗（A 页有卡/B 页无卡＝静默委托实证）＋回执与落盘
      await ctxA.drainCards(); await ctxB.drainCards();
      const callB = ctxB.mcpCall('fs.writeTextFile', { uri: 'rt27_whose_bridge.txt', content: 'B-SHOT\n' }, 45000);
      const [cardA, cardB] = await Promise.all([
        (async () => { for (let i = 0; i < 40; i++) { const ids = await ctxA.evalExpr(`[...document.querySelectorAll('[data-vv-approval]')].map((h) => h.getAttribute('data-vv-approval'))`).catch(() => []); if (ids && ids.length) return ids[0]; await ctxA.sleep(500); } return null; })(),
        (async () => { for (let i = 0; i < 40; i++) { const ids = await ctxB.evalExpr(`[...document.querySelectorAll('[data-vv-approval]')].map((h) => h.getAttribute('data-vv-approval'))`).catch(() => []); if (ids && ids.length) return ids[0]; await ctxB.sleep(500); } return null; })(),
      ]);
      let clickedOn = '(无卡)';
      if (cardB) { await ctxB.clickCard(cardB, 'allow'); clickedOn = 'B窗'; }
      else if (cardA) { await ctxA.clickCard(cardA, 'allow'); clickedOn = 'A窗'; }
      const rB = await callB.catch(() => null);
      const landed = fs.existsSync(path.join(ctxA.PROJ, 'rt27_whose_bridge.txt'));
      const delegated = !!cardA;
      log(`B 开火：卡上 A 窗=${!!cardA}｜卡上 B 窗=${!!cardB}｜回包 ok=${rB && rB.ok}｜落盘=${landed}`);
      // 卡归 B 窗（实例管口径）＝绿；卡上 A 窗＝静默委托残余＝红；双窗零卡＝通道没证到＝判定不了（⛔ 真空绿）
      const v1 = delegated ? 'RED' : cardB ? 'GREEN' : 'INCONCLUSIVE';
      sub('①审批卡窗口归属（静默委托）', v1,
        `卡上 A 窗=${!!cardA}｜卡上 B 窗=${!!cardB}（被点 ${clickedOn}）｜回包 ok=${rB && rB.ok}｜落盘=${landed}——B 的 agent 触发的审批上 A 的窗＝用户归属错乱`);
      // ② 审计跨进程：A 打两枪、B 打两枪 → 日档全解析＋无 torn＋无假 bad 风暴（4981a92 复核）
      await ctxA.mcpCall('sys.ping', {});
      await ctxB.mcpCall('sys.ping', {}).catch(() => null);
      await ctxA.sleep(900);
      const lines = ctxA.allAuditLines();
      let bad = -1; const ids = new Set(); let dup = 0;
      lines.forEach((l, i) => { try { const j = JSON.parse(l); if (ids.has(j.traceId)) dup++; ids.add(j.traceId); } catch { if (bad < 0) bad = i; } });
      const today = new Date().toLocaleDateString('sv-SE');
      const rb = await ctxA.mcpCall('sys.readAudit', { date: today }, 15000).catch(() => null);
      const integ = rb && rb.result && rb.result.integrity ? JSON.stringify(rb.result.integrity) : '(无键)';
      const badStorm = rb && rb.result && rb.result.integrity && (rb.result.integrity.bad || 0) > 0;
      sub('②审计跨进程', bad < 0 && dup === 0 && !badStorm ? 'GREEN' : 'RED',
        `日档 ${lines.length} 行｜坏行=${bad < 0 ? '无' : '第' + bad}｜重号=${dup}｜integrity=${integ}`);
      // ③ 双写面并发
      await ctxA.drainCards(); await ctxB.drainCards();
      const mk = (ctx, f) => {
        const c = ctx.mcpCall('fs.writeTextFile', { uri: f, content: f + '\n' }, 25000);
        return ctx.waitCard(20000).then((cid) => (cid ? ctx.clickCard(cid, 'allow') : null)).then(() => c.catch(() => null));
      };
      // B 的卡归 B 窗（实例管口径）；兼容旧委托：B 窗无卡则 A 窗代点
      const [w1, w2] = await Promise.all([mk(ctxA, 'rt27_a.txt'), (async () => {
        const c = ctxB.mcpCall('fs.writeTextFile', { uri: 'rt27_b.txt', content: 'rt27_b\n' }, 25000);
        let cid = await ctxB.waitCard(12000);
        if (cid) await ctxB.clickCard(cid, 'allow');
        else {
          cid = await ctxA.waitCard(8000);        // 旧委托残余：B 的卡上 A 窗
          if (cid) await ctxA.clickCard(cid, 'allow');
        }
        return c.catch(() => null);
      })()]);
      const both = fs.existsSync(path.join(ctxA.PROJ, 'rt27_a.txt')) && fs.existsSync(path.join(ctxA.PROJ, 'rt27_b.txt'));
      const pingA = await ctxA.mcpCall('sys.ping', {}, 8000).catch(() => null);
      sub('③双写面并发', both && pingA && pingA.ok ? 'GREEN' : 'RED', `双落盘=${both}｜桥活=${!!(pingA && pingA.ok)}`);
      const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
      verdict(ctxB, 'RT-27', '多窗口同开同一工程', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
    } catch (e) {
      verdict(ctxB, 'RT-27', '多窗口同开同一工程', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
    }
  } catch (e) {
    verdict(ctxA, 'RT-27', '多窗口同开同一工程', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
