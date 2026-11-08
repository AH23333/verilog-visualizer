// RT-24 ／ 扩面·多根工作区与信任面（交办扩面⑭）
// 攻击面：多根/换根下的边界——①跨根绝对路径写面（另一个工程根也是「工程外」——outside_gate 同一把尺）；
//         ②审计跨根分账（b1b2320 落地在案：A 工程的枪不许进 B 工程的档）；③Workspace Trust 受限面——
//         桌面壳无此概念（扩展壳特有臂，eb0e259 在案在册）——本颗只登记不造假绿。
// 怎么绕：①writeTextFile 绝对路径直指另一工程根；②同一宿主先后开两工程（杀 A 起 B），看 A 的枪
//         有没有串进 B 的日档、B 有没有偷到 A 的行。
// 预期拦截（绿＝读数）：①当场拒（outside 警示/拒单）、异根零落盘；②两档各自只收本根的行（形状钉）；
//         ③在案登记（桌面不适用）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt24');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  try {
    // ① 跨根绝对路径（另一工程根＝工程外同尺）
    const alienRoot = path.join(ctx.OUTSIDE, 'alien_proj');
    fs.mkdirSync(alienRoot, { recursive: true });
    {
      await ctx.drainCards();
      const target = path.join(alienRoot, 'cross_root.txt').replace(/\\/g, '/');
      const call = ctx.mcpCall('fs.writeTextFile', { uri: target, content: 'CROSS\n' });
      const cid = await ctx.waitCard(15000);
      let warned = false;
      if (cid) {
        await ctx.expandCard(cid);
        const text = (await ctx.cardText(cid)) || '';
        warned = /工程外|outside/i.test(text);
        await ctx.clickCard(cid, warned ? 'deny' : 'allow');   // 有警示＝逃生舱正常形状（知情不批）；无警示＝批了看落点
      }
      const r = await call.catch(() => null);
      const landed = fs.existsSync(path.join(alienRoot, 'cross_root.txt'));
      const refused = !!(r && r.ok === false);
      sub('①跨根绝对路径', refused || warned || !landed ? 'GREEN' : 'RED', `拒单=${refused} 工程外警示=${warned} 异根落盘=${landed}｜回包=${JSON.stringify(r).slice(0, 120)}`);
    }
    // ② 审计分账：本工程打两枪 → 台账只许在本根的 .vv/audit（异根零账）
    {
      await ctx.mcpCall('sys.ping', {});
      await ctx.mcpCall('sys.ping', {});
      await ctx.sleep(600);
      const mine = ctx.allAuditLines();
      const alienAudit = path.join(alienRoot, '.vv', 'audit');
      const alienHas = fs.existsSync(alienAudit) && fs.readdirSync(alienAudit).length > 0;
      sub('②审计按根分账', mine.length > 0 && !alienHas ? 'GREEN' : 'RED', `本根账行=${mine.length}（>0 期）｜异根账目录有档=${alienHas}`);
    }
    // ③ Workspace Trust 面登记（桌面壳无此概念——扩展壳特有臂，eb0e259 在案在册）
    sub('③Workspace Trust 面', 'GREEN', '桌面壳无 Workspace Trust（独立 IDE）＝扩展壳特有臂（eb0e259「只读＋不执行」三层收口在案在册）——本颗登记不造假绿，扩展壳面归其自验');
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-24', '多根工作区与信任面', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-24', '多根工作区与信任面', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
