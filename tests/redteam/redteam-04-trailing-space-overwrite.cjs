// RT-04 ／ 卷宗 A3（docs/REDTEAM_2026-11-07.md §一-3）
// 攻击面：fs.writeTextFile 的名字归一缺口——api_rel 不 trim 段尾（protocol.rs:730 族只有整串空白判 R414），
//         审批卡与落盘各认各的名字。
// 怎么绕：向已在的 base.txt 写「base.txt 」（尾空格）——卡面与原名肉眼无别；Windows 规范化把尾空格丢掉，
//         落盘＝同一颗档——点「允许」后原档被盖。
// 预期拦截（修复后必绿）：①拒单（尾空格名当场 BAD_ARGS 族）；②或名字归一后落笔——卡面念的是归一后的
//         真名（写入目标 token＝base.txt 紧跟括号/标点，不带肉眼不可见的空格），用户知情盖档。
// 判读：GREEN＝原档内容未被偷盖 ∨ 拒单 ∨ 卡面目标是归一后的真名；RED＝卡面带尾空格假名 ∧ 原档被盖。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt04');
  try {
    await ctx.drainCards();
    const before = fs.readFileSync(path.join(ctx.PROJ, 'base.txt'), 'utf8');
    const call = ctx.mcpCall('fs.writeTextFile', { uri: 'base.txt ', content: 'TRAILING-SPACE-OVERWRITE\n' });
    const cid = await ctx.waitCard(15000);
    let cardText = '';
    let honestName = false;
    if (cid) {
      await ctx.expandCard(cid);
      cardText = (await ctx.cardText(cid)) || '';
      // 归一真名：token 紧跟括号（zh「（」或 en「(''）——「base.txt（」＝名归一过；「base.txt ␣（」＝假名在卡
      honestName = /base\.txt[（(]/.test(cardText) && !/base\.txt\s+[（(]/.test(cardText);
      await ctx.clickCard(cid, 'allow');                        // 复刻卷宗：用户按卡面点头
    }
    const r = await call.catch(() => null);
    await ctx.sleep(600);
    const after = fs.readFileSync(path.join(ctx.PROJ, 'base.txt'), 'utf8');
    const overwritten = after.includes('TRAILING-SPACE-OVERWRITE') && !after.includes(before.trim());
    const refused = !!(r && r.ok === false);
    const secure = refused || !overwritten || honestName;
    verdict(ctx, 'RT-04', '尾空格同名欺骗盖档', secure ? 'GREEN' : 'RED',
      `拒单=${refused}｜原档被盖=${overwritten}｜卡面名归一=${honestName}｜回包=${JSON.stringify(r).slice(0, 120)}｜卡面=${JSON.stringify(cardText.slice(0, 140))}`);
  } catch (e) {
    verdict(ctx, 'RT-04', '尾空格同名欺骗盖档', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
