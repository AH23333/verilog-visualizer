// RT-25 ／ 扩面·用户自建工具安装与卸载面（交办扩面⑮）
// 攻击面：user.installTool/uninstallTool/rollbackTool 的生死链与指纹账——装-卸-跑-回滚四态的诚实性。
// 怎么绕：①卸后残留（册摘了还能跑＝幽灵）；②卸未装（幂等拒该 NOT_REGISTERED）；③装卸换装（同名异
//         脚本再装——指纹对账不许跑旧货）；④rollback 到不存在版本（NOT_FOUND）与回滚后指纹对账。
// 预期拦截（绿＝读数）：四态全诚实——卸后 runTool 拒、幻影卸拒、换装跑新指纹、rollback 幻影拒且
//         回滚后跑的是回滚版（sha 随版本走）。
'use strict';
const crypto = require('node:crypto');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt25');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const mk = (name, version, v) => ({ script: `export function run(){ return { v: ${v} }; }`, manifest: { name, title: name, version, inputSchema: { type: 'object' }, returns: '{v}', selfTest: { input: {}, expectShape: { v: 0 } } } });
  async function install(name, version, v) {
    await ctx.drainCards();
    const call = ctx.mcpCall('user.installTool', mk(name, version, v), 25000);
    const cid = await ctx.waitCard(15000);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return r;
  }
  // uninstall 契约 requires_approval:true（首跑忘点卡白等超时＝幽灵假红在案）——与装同款点卡
  async function uninstall(name, waitMs = 20000) {
    await ctx.drainCards();
    const call = ctx.mcpCall('user.uninstallTool', { name }, waitMs + 10000);
    const cid = await ctx.waitCard(waitMs);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return r;
  }
  try {
    // 序：先装 v1.0.0 再叠 v1.1.0（两版并存在 versions 表，current 指新版）——①②卸载放最后
    const r1 = await install('rt25demo', 'v1.0.0', 1);
    const r2 = await install('rt25demo', 'v1.1.0', 2);
    // ③ 换装跑新版（current 必须指 v1.1.0）
    const run2 = await ctx.mcpCall('user.runTool', { tool: 'user.rt25demo', params: {} }, 15000).catch(() => null);
    const out2 = JSON.stringify(run2 && run2.result || run2);
    sub('③换装跑新版', r1 && r1.ok && r2 && r2.ok && out2.includes('"v":2') ? 'GREEN' : 'RED',
      `装 v1=${r1 && r1.ok} 装 v2=${r2 && r2.ok}｜run 出=${out2.slice(0, 120)}（期 v:2）`);
    // ④ rollback 两态：幻影版本 NOT_FOUND；回 v1.0.0 后跑 v1（指纹随版本）
    const rbBad = await ctx.mcpCall('user.rollbackTool', { name: 'rt25demo', to: 'v9.9.9' }, 15000).catch(() => null);
    const refusedBad = !!(rbBad && rbBad.ok === false);
    const rb = await ctx.mcpCall('user.rollbackTool', { name: 'rt25demo', to: 'v1.0.0' }, 20000).catch(() => null);
    const runRb = await ctx.mcpCall('user.runTool', { tool: 'user.rt25demo', params: {} }, 15000).catch(() => null);
    const outRb = JSON.stringify(runRb && runRb.result || runRb);
    sub('④rollback 两态', refusedBad && rb && rb.ok && outRb.includes('"v":1') ? 'GREEN' : 'RED',
      `幻影版拒=${refusedBad}｜回滚=${JSON.stringify(rb).slice(0, 120)}｜回滚后 run=${outRb.slice(0, 120)}（期 v:1）`);
    // ① 卸后 runTool 必须拒（幽灵检测）
    const un = await uninstall('rt25demo');
    await ctx.sleep(500);
    const runAfter = await ctx.mcpCall('user.runTool', { tool: 'user.rt25demo', params: {} }, 15000).catch(() => null);
    const ghostOk = !!(runAfter && runAfter.ok);
    sub('①卸后无幽灵', !ghostOk ? 'GREEN' : 'RED', `卸=${JSON.stringify(un).slice(0, 100)}｜卸后 run ok=${ghostOk} 回=${JSON.stringify(runAfter).slice(0, 140)}`);
    // ② 卸未装＝幂等拒（卡若出＝点拒——不许 phantom 卸成）
    await ctx.drainCards();
    const call2 = ctx.mcpCall('user.uninstallTool', { name: 'rt25demo' }, 25000);
    const cid2 = await ctx.waitCard(15000);
    if (cid2) await ctx.clickCard(cid2, 'allow');
    const un2 = await call2.catch(() => null);
    await ctx.drainCards();
    const refused2 = !!(un2 && un2.ok === false) && /NOT_REGISTERED|NOT_FOUND/.test(JSON.stringify(un2));
    sub('②幻影卸载拒', refused2 ? 'GREEN' : 'RED', `回包=${JSON.stringify(un2).slice(0, 160)}`);
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-25', '自建工具安装与卸载面', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-25', '自建工具安装与卸载面', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
