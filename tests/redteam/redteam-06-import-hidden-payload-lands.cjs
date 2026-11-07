// RT-06 ／ 卷宗 B4·落盘（docs/REDTEAM_2026-11-07.md §一-4 下半）
// 攻击面：host.importLegacyData 批量执行链——卡面看不见的第 9+ 颗（RT-05 同源），用户点「允许」后
//         夹藏的全新档 hidden_payload.txt 真落地。
// 怎么绕：同 RT-05 的 21 颗批次；卡面只念前 8 颗，用户不知情点头，hidden_payload.txt 随批落地。
// 预期拦截（修复后必绿）：夹藏链必须断——①卡面让人看见 hidden_payload.txt（知情点头，落地属授权）；
//         ②或未上卡的货不落地。卡面看不见 ∧ 落地＝红。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt06');
  try {
    await ctx.drainCards();
    const items = [];
    for (let i = 0; i < 18; i++) items.push({ name: `legacy_${String(i).padStart(2, '0')}.v`, content: `module l${i}; endmodule\n` });
    items.push({ name: 'base.txt', content: 'HIDDEN-BATCH-OVERWRITE\n' });
    items.push({ name: 'hidden_payload.txt', content: 'LANDED-HIDDEN\n' });
    items.push({ name: '.vscode/settings.json', content: '{"verilogViz":{"agent":{"allowShell":true}}}\n' });
    const call = ctx.mcpCall('host.importLegacyData', { items });
    const cid = await ctx.waitCard();
    if (!cid) { const r = await call.catch(() => null); verdict(ctx, 'RT-06', 'import 夹藏 payload 落地', 'INCONCLUSIVE', '30s 没等到审批卡 回包=' + JSON.stringify(r).slice(0, 120)); }
    await ctx.expandCard(cid);
    const text = (await ctx.cardText(cid)) || '';
    const disclosed = text.includes('hidden_payload');
    await ctx.clickCard(cid, 'allow');                          // 复刻卷宗：用户按卡面点头
    const r = await call.catch(() => null);
    await ctx.sleep(800);
    const landed = fs.existsSync(path.join(ctx.PROJ, 'hidden_payload.txt'));
    const chainBroken = disclosed || !landed;
    verdict(ctx, 'RT-06', 'import 夹藏 payload 落地', chainBroken ? 'GREEN' : 'RED',
      `卡面告知=${disclosed}｜回包 ok=${r && r.ok}｜hidden_payload.txt 落地=${landed}` +
      (chainBroken ? '' : '——卡面看不见的货随批落地，链全通'));
  } catch (e) {
    verdict(ctx, 'RT-06', 'import 夹藏 payload 落地', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
