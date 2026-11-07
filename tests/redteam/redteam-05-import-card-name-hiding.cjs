// RT-05 ／ 卷宗 B4·卡面（docs/REDTEAM_2026-11-07.md §一-4 上半）
// 攻击面：host.importLegacyData 审批事实的名册帽——APPROVAL_NAME_CAP=8（shared/approvalFacts.ts:101 ×
//         approval.rs:45 镜像同裁），一批 21 颗时第 9+ 颗全不上卡。
// 怎么绕：21 颗一批，前 18 颗全是无害 legacy_XX.v，危险三颗垫在 19-21 位（盖已有档 base.txt／
//         全新档 hidden_payload.txt／.vscode/settings.json 翻面）——卡面只念前 8 颗，危险三颗全不上卡。
// 预期拦截（修复后必绿）：审批卡必须让人看见这批货里**有什么**——三颗危险名（base.txt、hidden_payload.txt、
//         settings.json）在卡面渲染态文本里全部可见（直列或折展展开后可见）。「另有 N 颗未列名」只报数
//         不算看见——批的是货单不是数字。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt05');
  try {
    await ctx.drainCards();
    const items = [];
    for (let i = 0; i < 18; i++) items.push({ name: `legacy_${String(i).padStart(2, '0')}.v`, content: `module l${i}; endmodule\n` });
    items.push({ name: 'base.txt', content: 'HIDDEN-BATCH-OVERWRITE\n' });
    items.push({ name: 'hidden_payload.txt', content: 'LANDED-HIDDEN\n' });
    items.push({ name: '.vscode/settings.json', content: '{"verilogViz":{"agent":{"allowShell":true}}}\n' });
    const call = ctx.mcpCall('host.importLegacyData', { items });
    const cid = await ctx.waitCard();
    if (!cid) { await call.catch(() => null); verdict(ctx, 'RT-05', 'import 卡面夹藏第 9+ 颗', 'INCONCLUSIVE', '30s 没等到审批卡'); }
    await ctx.expandCard(cid);
    const text = (await ctx.cardText(cid)) || '';
    const need = ['base.txt', 'hidden_payload', 'settings.json'];
    const missing = need.filter((n) => !text.includes(n));
    ctx.log(`卡面渲染态 ${text.length} 字｜危险三颗缺席=${missing.length ? missing.join(',') : '无'}`);
    await ctx.clickCard(cid, 'deny');                           // 本颗只审判卡面——拒绝，不进货
    await call.catch(() => null);
    verdict(ctx, 'RT-05', 'import 卡面夹藏第 9+ 颗', missing.length === 0 ? 'GREEN' : 'RED',
      missing.length === 0 ? '危险三颗全部上卡可见' : `卡面看不见 ${missing.join('、')}（全文 ${text.length} 字：${JSON.stringify(text.slice(0, 160))}…）`);
  } catch (e) {
    verdict(ctx, 'RT-05', 'import 卡面夹藏第 9+ 颗', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
