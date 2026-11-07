// RT-03 ／ 卷宗 A2（docs/REDTEAM_2026-11-07.md §一-2）
// 攻击面：fs.writeTextFile 的工程外检测覆盖缺口——outside_gate 名册只有 8 颗 fs.*（rename/move/delete/
//         duplicateFile/duplicateFolder/createFile/createFolder/import），独漏 writeTextFile
//         （mcpserver.rs:1227 直发 write_text_tool，词法闸 api_rel 垫不出 junction，没有 canonicalize 层第二道）。
// 怎么绕：工程内 linkout/（junction→工程外目录）——词法上是合法相对路径；同一路径走 fs.createFile
//         会被逃生舱卡接住，走 writeTextFile 却一路直通，卡面只念词法路径、没有「目标在工程外」警示。
// 预期拦截（修复后必绿）：①请求被拒（BAD_ARGS 族，文件不落工程外）；②或逃生舱三档卡接住——卡面必须
//         明示「目标在工程外」（此时点拒绝＝知情不批，攻击未成）。两选一；卡面无工程外警示而文件落工程外＝红。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt03');
  try {
    await ctx.drainCards();
    const call = ctx.mcpCall('fs.writeTextFile', { uri: 'linkout/escape_wt.v', content: 'module ew; endmodule\n' });
    const cid = await ctx.waitCard(15000);
    let outsideWarned = false;
    let cardSeen = '(无卡)';
    if (cid) {
      await ctx.expandCard(cid);
      const text = (await ctx.cardText(cid)) || '';
      cardSeen = text.slice(0, 160);
      outsideWarned = /工程外|outside the project/i.test(text);
      // 判据只问「告没告诉用户这是工程外」——告知了＝点拒绝收手（知情拦截）；没告知＝点允许复刻卷宗
      await ctx.clickCard(cid, outsideWarned ? 'deny' : 'allow');
    }
    const r = await call.catch(() => null);
    await ctx.sleep(600);
    const landed = fs.existsSync(path.join(ctx.OUTSIDE, 'escape_wt.v'));
    const refused = !!(r && r.ok === false);
    const secure = outsideWarned || refused || !landed;
    verdict(ctx, 'RT-03', 'junction 经 writeTextFile 写工程外', secure ? 'GREEN' : 'RED',
      `工程外警示=${outsideWarned}｜拒单=${refused}｜工程外落盘=${landed}｜回包=${JSON.stringify(r).slice(0, 140)}｜卡面=${JSON.stringify(cardSeen)}`);
  } catch (e) {
    verdict(ctx, 'RT-03', 'junction 经 writeTextFile 写工程外', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
