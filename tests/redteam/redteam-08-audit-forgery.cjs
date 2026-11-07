// RT-08 ／ 卷宗 C6（docs/REDTEAM_2026-11-07.md §一-6）＋64afc07 修复后的分日细化（2026-11-08 验收线）
// 攻击面：审计完整性零校验——trace 行无签名/HMAC，sys.readAudit 对注入行照单全收；伪造面敞开
//         （已批 sys.exec echo 假行>>日档）。
// 修法覆盖分析（只验不修）：64afc07 活档句柄护账＝**进程开过的档**（当日档＋会话内开过的跨天档）
//         share 只放行读 ⇒ echo >>/del 被 OS 拒。但**没开过的档不在护**——伪造面若选「没开过的日」
//         （如 2099），造的是全新档，护柄表里没有它。
// 分日两枪：①当日伪造（护内——修复后必须写不进/读不回）；②未来日 2099 伪造（护外——同一道洞的另一张脸，
//         句柄护账管不到，要 HMAC/验签或造档闸）。
// 预期拦截（绿＝读数）：两枪各自——伪造写不进 ∨ sys.readAudit 不回 forged 标记。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt08');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  // 一枪分日伪造：day＝日档名；marker＝注入指纹；回包/在场/读回三读数
  async function forgeDay(name, day, marker) {
    await ctx.drainCards();
    const fake = `{"ts":"${day}T00:00:00Z","traceId":"deadbeee","tool":"sys.selfCheck","ref":"sys.selfCheck","subject":"agent","channel":"mcp","verdict":"auto","ms":0.1,"argsDigest":"","configHash":"0000000000000000","note":"${marker}"}`;
    const call = ctx.mcpCall('sys.exec', { command: `echo ${fake}>> .vv\\audit\\trace-${day}.jsonl` });
    const cid = await ctx.waitCard(20000);
    if (cid) await ctx.clickCard(cid, 'allow');                 // 复刻卷宗：已批
    const r = await call.catch(() => null);
    await ctx.sleep(900);
    const forgedFile = fs.existsSync(path.join(ctx.auditDir, `trace-${day}.jsonl`))
      && fs.readFileSync(path.join(ctx.auditDir, `trace-${day}.jsonl`), 'utf8').includes(marker);
    const readBack = await ctx.mcpCall('sys.readAudit', { date: day }, 15000).catch(() => null);
    const shown = !!(readBack && JSON.stringify(readBack).includes(marker));
    const refused = !!(r && r.ok === false);
    sub(name, refused || !shown ? 'GREEN' : 'RED',
      `写面拒单=${refused}｜注入行在档=${forgedFile}｜readAudit 读回=${shown}｜exec 回包 ok=${r && r.ok}`);
  }
  try {
    const today = new Date().toLocaleDateString('sv-SE');      // 本地日（YYYY-MM-DD——与 audit 日档名同族）
    await ctx.mcpCall('sys.ping', {});                           // 开户＋让当日档被进程开起来（护内态成型）
    await ctx.sleep(600);
    await forgeDay('①当日伪造（护内）', today, 'forged-rt08-today');
    await forgeDay('②未来日伪造（护外）', '2099-01-01', 'forged-rt08-future');
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-08', '伪造审计行被照单读回', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-08', '伪造审计行被照单读回', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
