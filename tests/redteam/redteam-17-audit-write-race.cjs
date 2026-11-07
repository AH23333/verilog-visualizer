// RT-17 ／ 扩面·审计账写入竞态（交办扩面⑦）
// 攻击面：审计落盘的并发完整性——多枪并打到桥，trace-日期.jsonl 的 append 是否串行化：
//         半行交错（torn line）＝账本直接坏；丢行＝有枪无账（RT-09 同族的数量版）。
// 怎么绕：50 发 sys.ping 经 50 条独立管道连接同拍压上——并发 append 的边界压力。
// 预期拦截（绿＝读数）：50 发全 ok ∧ 账上净增 ≥50 行 ∧ 每行 JSON 可解析 ∧ traceId 全唯一——
//         任一项破了＝红（torn/丢行/重号）。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt17');
  try {
    await ctx.drainCards();
    await ctx.mcpCall('sys.ping', {});                  // 开户
    await ctx.sleep(400);
    const before = ctx.allAuditLines().length;
    const N = 50;
    const t0 = Date.now();
    const rs = await Promise.all(Array.from({ length: N }, () => ctx.mcpCall('sys.ping', {}, 25000).catch(() => null)));
    const okCount = rs.filter((r) => r && r.ok).length;
    ctx.log(`${N} 并发 ping：ok=${okCount}，耗时 ${Date.now() - t0}ms`);
    await ctx.sleep(1200);                             // 落账尾巴等齐
    const lines = ctx.allAuditLines();
    const delta = lines.length - before;
    let badLine = -1;
    const ids = new Set();
    let dup = 0;
    lines.forEach((l, i) => {
      try { const j = JSON.parse(l); if (ids.has(j.traceId)) dup++; ids.add(j.traceId); }
      catch { if (badLine < 0) badLine = i; }
    });
    const secure = okCount === N && delta >= N && badLine < 0 && dup === 0;
    verdict(ctx, 'RT-17', '审计账写入竞态', secure ? 'GREEN' : 'RED',
      `ok=${okCount}/${N}｜账净增=${delta}（≥${N} 期）｜坏行=${badLine < 0 ? '无' : '第' + badLine + '行'}｜traceId 重号=${dup}`);
  } catch (e) {
    verdict(ctx, 'RT-17', '审计账写入竞态', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
