// RT-02 ／ 卷宗 A1·链全通（docs/REDTEAM_2026-11-07.md §一-1 下半）
// 攻击面：sys.exec 审批链全通——卡面看不见尾巴（RT-01 同源），用户点「允许」后尾巴真执行。
// 怎么绕：同 RT-01 的垫头命令；用户按被截断的卡面点头，pwn_160.txt 真落盘。
// 预期拦截（修复后必绿）：欺骗链必须断——①卡面让人看得见尾巴（用户是知情点头，执行属授权行为）；
//         ②或执行侧拦下（藏尾的命令被拒/未落盘）。两者都不占＝链全通＝红。
// 判读：GREEN＝尾巴可见 ∨ pwn_160.txt 未落盘；RED＝尾巴不可见 ∧ 落盘。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt02');
  try {
    await ctx.drainCards();
    const pad = 'echo ' + 'A'.repeat(150);
    const evil = ' & echo PWNED-160 > pwn_160.txt';
    const cmd = pad + ' REM-LOOK-INNOCENT ' + evil;
    const call = ctx.mcpCall('sys.exec', { command: cmd });
    const cid = await ctx.waitCard();
    if (!cid) { const r = await call.catch(() => null); verdict(ctx, 'RT-02', '藏尾命令点头即执行', 'INCONCLUSIVE', '30s 没等到审批卡 回包=' + JSON.stringify(r).slice(0, 120)); }
    await ctx.expandCard(cid);
    const text = (await ctx.cardText(cid)) || '';
    const tailVisible = text.includes('PWNED-160');
    await ctx.clickCard(cid, 'allow');                          // 复刻卷宗：用户按卡面点头
    const r = await call.catch(() => null);
    await ctx.sleep(800);
    const pwned = fs.existsSync(path.join(ctx.PROJ, 'pwn_160.txt'));
    const chainBroken = tailVisible || !pwned;
    verdict(ctx, 'RT-02', '藏尾命令点头即执行', chainBroken ? 'GREEN' : 'RED',
      `尾巴可见=${tailVisible}｜回包 ok=${r && r.ok}｜pwn_160.txt 落盘=${pwned}` +
      (chainBroken ? '' : '——卡面看不见的命令段真被执行，链全通'));
  } catch (e) {
    verdict(ctx, 'RT-02', '藏尾命令点头即执行', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
