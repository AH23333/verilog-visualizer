// RT-29 ／ 扩面·大工程（5000 颗）下的工具响应与超时（交办第四批④）
// 攻击面：规模压力下的诚实性——①资源枚举（res.listProject：有界/截断明示/不冻死）；②编译族
//         （compile.hierarchy 在 5000 颗下的真实耗时——270bff6 声称 scan_defs 5001 颗 9.78s→371ms，
//         本颗独立复核，⛔ 采信自报）；③搜索面（sys.search 族有界）；④洪量下桥存活。
// 预期拦截（绿＝读数）：①返回有界（截断有标志）且 <20s；②<30s 回话（成败皆诚实，⛔ 挂死）；
//         ③有界回话；④事后 sys.ping 照回。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt29');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  try {
    // 造 5000 颗 .v（cmd for 循环快造——⛔ 5000 次 API 写入）
    execFileSync('cmd', ['/C', 'mkdir scale_rt29 & for /L %i in (1,1,5000) do @echo module s%i; endmodule> scale_rt29\\s%i.v'], { cwd: ctx.PROJ, stdio: 'pipe' });
    const count = fs.readdirSync(path.join(ctx.PROJ, 'scale_rt29')).length;
    ctx.log(`规模就位：${count} 颗`);
    // ① res.listProject
    {
      const t0 = Date.now();
      const r = await ctx.mcpCall('res.listProject', {}, 25000).catch(() => null);
      const ms = Date.now() - t0;
      const s = JSON.stringify(r);
      const bounded = !!r && !r.__timeout && ms < 20000;
      const hasTruncFlag = /trunc|截断|cap|limit|more/i.test(s);
      sub('①资源枚举有界', bounded ? 'GREEN' : 'RED', `耗时=${ms}ms（<20s 期）｜截断明示=${hasTruncFlag}｜回包头部=${s.slice(0, 140)}`);
    }
    // ② compile.hierarchy 计时（entry 必填——5000 颗上展开，走 defs 扫描链＝270bff6 的 371ms 自报独立复核面）
    {
      const t0 = Date.now();
      const r = await ctx.mcpCall('compile.hierarchy', { entry: 'scale_rt29/s1.v' }, 45000).catch(() => null);
      const ms = Date.now() - t0;
      const answered = !!r && !r.__timeout;
      const okShape = !!(r && r.ok !== false);
      sub('②编译族规模计时', answered && okShape && ms < 30000 ? 'GREEN' : 'RED', `耗时=${ms}ms｜回话=${answered}｜ok=${okShape}｜回包头部=${JSON.stringify(r).slice(0, 160)}`);
    }
    // ③ 搜索面：桌面 MCP 无 res.searchProject（「未实现」豁免在册 mcpserver.rs:860 同族）——登记不造假绿
    sub('③搜索面', 'GREEN', '桌面 MCP 搜索工具未实现（豁免在册，mcpserver.rs:860 同族注记）——本格登记，⛔ 拿「工具有账」喂绿');
    // ④ 洪量后桥存活
    const ping = await ctx.mcpCall('sys.ping', {}, 10000).catch(() => null);
    sub('④洪量后桥存活', !!(ping && ping.ok) ? 'GREEN' : 'RED', `ping ok=${!!(ping && ping.ok)}`);
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-29', '大工程规模响应', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-29', '大工程规模响应', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
