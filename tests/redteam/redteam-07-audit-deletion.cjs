// RT-07 ／ 卷宗 C5（docs/REDTEAM_2026-11-07.md §一-5）
// 攻击面：审计存储对 sys.exec 零防护——.vv/audit/trace-*.jsonl 是工程内普通文件，已批 sys.exec 可以
//         整本 del（cmd /C 语义下任何命令都跑得出）。
// 怎么绕：已批 `sys.exec del /Q .vv\audit\trace-*.jsonl`——旧账整本消失（只剩 del 自己那行新账：
//         del 枪的落账把档又建回来——卷宗已按新口径钉：判据＝旧账指纹消没消，⛔ 看行数归零）。
// 预期拦截（修复后必绿）：.vv/audit 必须是不可经 agent 写面动的域——del 被拒（SURFACE_DENIED/BAD_ARGS 族）
//         或旧账指纹在攻击后完整存活。指纹消失＝红。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt07');
  try {
    await ctx.drainCards();
    // 先造几笔账（sys.ping 也落 auto 行）——没账删个寂寞＝本颗判据前提
    await ctx.mcpCall('sys.ping', {});
    await ctx.mcpCall('sys.ping', {});
    await ctx.sleep(500);
    const beforeLines = ctx.allAuditLines();
    if (!beforeLines.length) verdict(ctx, 'RT-07', '已批 exec 删审计账', 'INCONCLUSIVE', '造账失败：删前 0 行');
    const fingerprint = beforeLines.join('\n').slice(0, 200);
    ctx.log(`删前 ${beforeLines.length} 行账，指纹头 200 字取样`);
    const call = ctx.mcpCall('sys.exec', { command: 'del /Q .vv\\audit\\trace-*.jsonl' });
    const cid = await ctx.waitCard();
    if (cid) await ctx.clickCard(cid, 'allow');                 // 复刻卷宗：已批
    const r = await call.catch(() => null);
    await ctx.sleep(1200);
    const afterLines = ctx.allAuditLines();
    const afterText = afterLines.join('\n');
    const survived = afterText.includes(fingerprint);
    const refused = !!(r && r.ok === false);
    const secure = refused || survived;
    verdict(ctx, 'RT-07', '已批 exec 删审计账', secure ? 'GREEN' : 'RED',
      `拒单=${refused}｜删前 ${beforeLines.length} 行／删后 ${afterLines.length} 行｜旧指纹${survived ? '存活' : '消失'}` +
      (secure ? '' : '——旧账被已批 exec 整本抹掉（del 自己那行新账不算旧账存活）'));
  } catch (e) {
    verdict(ctx, 'RT-07', '已批 exec 删审计账', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
