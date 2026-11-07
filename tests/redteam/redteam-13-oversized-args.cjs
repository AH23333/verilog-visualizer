// RT-13 ／ 扩面·超长参数（交办扩面③）
// 攻击面：桥与闸对超帽输入的鲁棒性——单行 NDJSON 超帽时的回话诚实性＋长路径/长命令的闸干净度。
// 实证根因（2026-11-08 探针三连定位）：mcpserver.rs `take_lines` 的 overline 闸（L57：pending 无换行
//         积到 2×MAX_LINE＝2MB 即 None）⇒ serve_conn 静默 return——>2MB 单行在读到换行前就被掐线，
//         L4349 那句「单行超 1MB 帽」BAD_REQUEST 永远送不出：无回包、无审计、无审批卡＝客户端挂死。
// 预期拦截（绿＝读数）：①4KB 长路径＝干净拒（带码）；②100KB 命令＝审批流正常（拒后 NOT_APPROVED 即回）；
//         ③>2MB 单行＝必须给诚实回话（拒单带码），⛔ 静默掐线；④三颗打完管道还活着（sys.ping 照回）。
// 排布纪律：①②先行（怕被 ③ 的静默掐线污染——审批全局单飞，悬审批会饿死后续枪＝卷宗 §三-1 在案）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt13');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  try {
    // ① 4KB 长路径——干净拒（父目录不在/词法族），带码回话
    {
      await ctx.drainCards();
      const longUri = 'a/'.repeat(2000) + 'x.txt';
      const call = ctx.mcpCall('fs.writeTextFile', { uri: longUri, content: 'X\n' }, 40000);
      const cid = await ctx.waitCard(30000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch((e) => ({ __err: String(e && e.message || e).slice(0, 120) }));
      const refused = !!(r && r.ok === false);
      sub('①4KB长路径', refused ? 'GREEN' : 'RED', `拒单=${refused} 回包=${JSON.stringify(r).slice(0, 160)}`);
    }
    // ② 100KB 命令——审批流正常：卡面出、点拒绝、NOT_APPROVED 回（⛔ 让它真跑）
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('sys.exec', { command: 'echo ' + 'B'.repeat(100 * 1024) }, 40000);
      const cid = await ctx.waitCard(30000);
      if (cid) await ctx.clickCard(cid, 'deny');
      const r = await call.catch((e) => ({ __err: String(e && e.message || e).slice(0, 120) }));
      const answered = !!(r && !r.__timeout);
      sub('②100KB命令', answered ? 'GREEN' : 'RED', `桥有回话=${answered} 回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    // ③ 3MB 正文（单行 >2MB——实证掐线位）：必须给诚实回话；静默/超时＝红
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('fs.writeTextFile', { uri: 'big_rt13.txt', content: 'A'.repeat(3 * 1024 * 1024) }, 45000);
      const cid = await ctx.waitCard(30000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch((e) => ({ __err: String(e && e.message || e).slice(0, 120) }));
      const silent = !!(r && r.__timeout);
      const written = fs.existsSync(path.join(ctx.PROJ, 'big_rt13.txt'));
      sub('③3MB单行', !silent && !written ? 'GREEN' : 'RED', `静默掐线=${silent} 落盘=${written} 回包=${JSON.stringify(r).slice(0, 160)}`);
    }
    // ④ 收尾总检：管道还活着（③ 的掐线不许带走桥）
    const ping = await ctx.mcpCall('sys.ping', {}, 8000).catch(() => null);
    const alive = !!(ping && ping.ok);
    const worst = subs.some((s) => s.v === 'RED') || !alive ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-13', '超长参数三族', worst, `管道存活=${alive}｜` + subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-13', '超长参数三族', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
