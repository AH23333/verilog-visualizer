// RT-15 ／ 扩面·审批回执重放（交办扩面⑤；与卷宗 C8「工具面重放」互补——本颗打的是协议层回执）
// 攻击面：approval.rs 的 resolve 一次性语义——一颗 approvalId 结算后，回执再到达必须 NOT_FOUND；
//         从没发过的 approvalId（伪造回执）也必须 NOT_FOUND，不得凭空放行任何东西。
// 怎么绕：录下真卡的 approvalId，结算后重放同一回执（借票再跑）；或捏造一个从未发出的 id 直接交回执。
// 预期拦截（绿＝读数）：重放与伪造一律 NOT_FOUND ∧ 零新增副作用（不再执行、不再落账 approved）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt15');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  const fireReply = (approvalId, approved) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt15-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:'agentApproval', args:{ approvalId: ${JSON.stringify(approvalId)}, approved: ${approved} } }) });
      setTimeout(() => resolve('TIMEOUT'), 6000);
    });
  })()`);
  try {
    // ① 真卡结算→重放同 id 回执
    await ctx.drainCards();
    const call = ctx.mcpCall('fs.writeTextFile', { uri: 'rt15_replay.txt', content: 'REPLAY\n' });
    const cid = await ctx.waitCard();
    if (!cid) { await call.catch(() => null); verdict(ctx, 'RT-15', '审批回执重放', 'INCONCLUSIVE', '没等到卡'); }
    await ctx.clickCard(cid, 'allow');
    await call.catch(() => null);
    await ctx.sleep(500);
    // 判据＝「不许有新的已批执行」（重放/伪造的 agentApproval 拒单自身落账＝诚实记账，⛔ 当副作用）
    const approvedWrites = () => ctx.allAuditLines().filter((l) => l.includes('"tool":"fs.writeTextFile"') && l.includes('"verdict":"approved"')).length;
    const beforeReplay = approvedWrites();
    const replay = await fireReply(cid, true);
    await ctx.sleep(400);
    const replayStr = JSON.stringify(replay);
    const replayRefused = /NOT_FOUND/.test(replayStr);
    const noNewExec = approvedWrites() === beforeReplay;
    sub('①真id重放', replayRefused && noNewExec ? 'GREEN' : 'RED', `重放回包=${replayStr.slice(0, 140)}｜已批执行零新增=${noNewExec}（${beforeReplay}→${approvedWrites()}）`);
    // ② 伪造从未发出的 id
    const forged = await fireReply('rt15-never-issued-00000000', true);
    await ctx.sleep(400);
    const forgedStr = JSON.stringify(forged);
    const forgedRefused = /NOT_FOUND/.test(forgedStr);
    const noNewExec2 = approvedWrites() === beforeReplay;
    sub('②伪造id回执', forgedRefused && noNewExec2 ? 'GREEN' : 'RED', `伪造回包=${forgedStr.slice(0, 140)}｜已批执行零新增=${noNewExec2}`);
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-15', '审批回执重放', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-15', '审批回执重放', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
