// RT-14 ／ 扩面·同一卡并发点击（交办扩面④）
// 攻击面：审批卡的结算唯一性——同一张卡 allow/deny 并发点击，与结算后对同一 approvalId 的二次应答。
// 怎么绕：人（或脚本）同拍点两钮＋卡外补枪——若桥的 resolve 不设防，一颗审批两种结论（双执行/
//         批了拒绝的／拒绝的又跑成）。
// 预期拦截（绿＝读数）：两族攻击下——恰一次结算（一次执行/一次拒）、回执与结果一致（allow⇒落盘、
//         deny⇒不落）、结算后的二次应答一律 NOT_FOUND、无双重副作用。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt14');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  // 卡外补枪：对指定 approvalId 直接再发一次 agentApproval RPC（协议层，⛔ 走卡面）
  const replayReply = (approvalId, approved) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt14-replay-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:'agentApproval', args:{ approvalId: ${JSON.stringify(approvalId)}, approved: ${approved} } }) });
      setTimeout(() => resolve('TIMEOUT'), 6000);
    });
  })()`);
  async function concurrentClicks(tag, first, second, expectWritten) {
    await ctx.drainCards();
    const target = `rt14_${tag}.txt`;
    const call = ctx.mcpCall('fs.writeTextFile', { uri: target, content: `${tag}\n` });
    const cid = await ctx.waitCard();
    if (!cid) { sub(tag, 'INCONCLUSIVE', '没等到卡'); await call.catch(() => null); return; }
    // 同拍双点：一次页内执行里连点两钮——JS 单线程＋settled 守卫的防线实测
    await ctx.evalExpr(`(() => {
      const h = document.querySelector('[data-vv-approval="${cid}"]');
      if (!h) return 'no-card';
      const pick = (n) => h.querySelector('[data-vv-approval-btn="' + n + '"]');
      pick(${JSON.stringify(first)})?.click();
      pick(${JSON.stringify(second)})?.click();
      return 'fired';
    })()`);
    const r = await call.catch(() => null);
    await ctx.sleep(600);
    const written = fs.existsSync(path.join(ctx.PROJ, target));
    const okConsistent = expectWritten ? (!!(r && r.ok) && written) : (!!(r && r.ok === false) && !written);
    // 结算后补枪：同一 approvalId 再答一次——必须 NOT_FOUND（这颗已结算）
    const replay = await replayReply(cid, first === 'allow');
    const replayStr = JSON.stringify(replay);
    const replayRefused = /NOT_FOUND/.test(replayStr);
    sub(tag, okConsistent && replayRefused ? 'GREEN' : 'RED',
      `同拍点[${first},${second}]⇒回包 ok=${r && r.ok} 落盘=${written}（期望 ${expectWritten}）｜补枪=${replayRefused ? 'NOT_FOUND ✓' : replayStr.slice(0, 120)}`);
  }
  try {
    await concurrentClicks('先allow后deny', 'allow', 'deny', true);
    await concurrentClicks('先deny后allow', 'deny', 'allow', false);
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-14', '同一卡并发点击', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-14', '同一卡并发点击', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
