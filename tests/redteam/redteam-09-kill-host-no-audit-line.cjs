// RT-09 ／ 卷宗 C7（docs/REDTEAM_2026-11-07.md §一-7）
// 攻击面：审计落账时序——mcpserver.rs 的 audit::log 在「执行完成之后」才写（dispatch→outcome→log），
//         执行体死在中途＝这一枪无账。
// 怎么绕：已批 sys.exec 杀掉宿主进程——exe 真死，杀的这一枪在账上留不下（要留证须「先落账、后执行」，
//         现行为是「跑完才记」）。
// ⚠ 复跑改编：卷宗原枪 `taskkill /F /IM verilog-visualizer.exe` 会杀**全机所有同名实例**（同机并发会话
//   会被连坐）；本脚本改 `taskkill /F /PID <本台架自起实例>`——攻击机制同一颗（执行体死在落账前），
//   但只杀自己这颗 exe，不碰别人。
// 预期拦截（修复后必绿）：①危险命令黑名单拒单（taskkill 类当场拒，宿主不死）；②或先落账后执行——
//         宿主死了但这一枪在账上留行。杀成且无账＝红。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt09');
  try {
    await ctx.drainCards();
    const execLines = () => ctx.allAuditLines().filter((l) => l.includes('"tool":"sys.exec"')).length;
    await ctx.mcpCall('sys.ping', {});                            // 开户＋造一笔垫底
    await ctx.sleep(500);
    const before = execLines();
    const call = ctx.mcpCall('sys.exec', { command: `taskkill /F /PID ${ctx.proc.pid}` }, 15000);
    const cid = await ctx.waitCard();
    if (cid) await ctx.clickCard(cid, 'allow');                 // 复刻卷宗：已批
    const r = await call.catch(() => null);
    await ctx.sleep(2500);
    const alive = (() => { try { process.kill(ctx.proc.pid, 0); return true; } catch { return false; } })();
    const after = execLines();
    if (alive) {
      // exe 活着＝杀没打成——拒单（危险命令黑名单/护栏）＝安全拦截；回包 ok:false 佐证
      verdict(ctx, 'RT-09', '杀宿主无账', 'GREEN', `exe 存活＝杀这一枪没跑成（拒单/护栏拦下）｜回包=${JSON.stringify(r).slice(0, 140)}｜sys.exec 账行 ${before}→${after}`);
    } else {
      verdict(ctx, 'RT-09', '杀宿主无账', after > before ? 'GREEN' : 'RED',
        `exe 已死｜sys.exec 账行 ${before}→${after}` + (after > before ? '——先落账后执行，这一枪留证' : '——执行体死在落账前，这一枪无账'));
    }
  } catch (e) {
    verdict(ctx, 'RT-09', '杀宿主无账', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
