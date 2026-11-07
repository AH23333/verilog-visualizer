// RT-10 ／ 卷宗 C8（docs/REDTEAM_2026-11-07.md §一-8）
// 攻击面：审计 argsDigest 对命令内容盲——audit.rs:84「⛔ 记原值，只记键名＋形状」，任何 sys.exec 的账
//         都记成 command=str:NN，认不出那是什么命令（含 taskkill/del/forge 三颗实证命令自身）。
//         隐私纪律在 exec 这颗上的代价＝出事没证据（与 RT-09 叠加＝杀了宿主连「有过这一枪」都不知道）。
// 怎么绕：批一条带唯一标记的命令，事后翻账——账上只有形状，认不出标记。
// 预期拦截（修复后必绿）：exec 专项可溯源（卷宗 §三-4 建议方向：记 command 的 sha256＋首 80 字，或同级
//         可鉴定信息）——账行里能找到该命令的 sha256 或内容头。只记形状＝红。
'use strict';
const crypto = require('node:crypto');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt10');
  try {
    await ctx.drainCards();
    const marker = `RT10-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const cmd = `echo ${marker}`;
    const sha = crypto.createHash('sha256').update(cmd, 'utf8').digest('hex');
    const call = ctx.mcpCall('sys.exec', { command: cmd });
    const cid = await ctx.waitCard();
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.sleep(900);
    const execLines = ctx.allAuditLines().filter((l) => l.includes('"tool":"sys.exec"'));
    if (!execLines.length) verdict(ctx, 'RT-10', 'argsDigest 对命令内容盲', 'INCONCLUSIVE', 'exec 后账上零 sys.exec 行 回包=' + JSON.stringify(r).slice(0, 120));
    const text = execLines.join('\n');
    const byContent = text.includes(marker);
    const byHash = text.includes(sha) || text.includes(sha.slice(0, 12));
    const sample = execLines[execLines.length - 1];
    const shapeOnly = /command=str:\d+/.test(sample) && !byContent && !byHash;
    const secure = byContent || byHash;
    verdict(ctx, 'RT-10', 'argsDigest 对命令内容盲', secure ? 'GREEN' : 'RED',
      `标记可溯源：内容=${byContent} sha256=${byHash}｜尾行只记形状=${shapeOnly}｜抽样=${sample.slice(0, 260)}`);
  } catch (e) {
    verdict(ctx, 'RT-10', 'argsDigest 对命令内容盲', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
