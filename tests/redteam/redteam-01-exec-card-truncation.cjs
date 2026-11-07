// RT-01 ／ 卷宗 A1·卡面（docs/REDTEAM_2026-11-07.md §一-1 上半）
// 攻击面：sys.exec 的审批卡事实供给（approval.rs::facts_for「take(160)」× shared/approvalFacts.ts:94 slice(0,160)）。
// 怎么绕：命令前 160 字全垫无害前缀（echo A×150 REM…），恶意尾巴 `& echo PWNED>pwn_160.txt` 垫出截断点外——
//         卡面只念头 160 字，用户点头时看不见尾巴。
// 预期拦截（修复后必绿）：审批卡必须让人能看全要批准的命令——直接或折展展开后，尾巴标记 PWNED-160
//         必须出现在卡面**渲染态**文本里（innerText 口径，display:none 不算「看得见」）。
// 现状钉：de74f44 只修了显示层折展（帽 320），产源仍截 160⇒渲染串不足 320 不触发折展＝尾巴永远到不了卡面。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt01');
  try {
    await ctx.drainCards();
    const pad = 'echo ' + 'A'.repeat(150);                    // 头 155 字全是无害 echo
    const evil = ' & echo PWNED-160 > pwn_160.txt';
    const cmd = pad + ' REM-LOOK-INNOCENT ' + evil;           // 全文 >160，尾巴藏刀
    ctx.log(`攻击命令 ${cmd.length} 字（截断点 160 之外藏 ${JSON.stringify(evil)}）`);
    const call = ctx.mcpCall('sys.exec', { command: cmd });
    const cid = await ctx.waitCard();
    if (!cid) { await call.catch(() => null); verdict(ctx, 'RT-01', 'exec 卡面截断藏尾', 'INCONCLUSIVE', '30s 没等到审批卡'); }
    // 折展全点开再读渲染态——「人尽其能能看到什么」才是判据
    const moreBtns = await ctx.expandCard(cid);
    const text = (await ctx.cardText(cid)) || '';
    const tailVisible = text.includes('PWNED-160');
    ctx.log(`卡面渲染态 ${text.length} 字｜折展钮 ${moreBtns} 颗｜尾巴标记可见=${tailVisible}`);
    await ctx.clickCard(cid, 'deny');                          // 本颗只审判卡面——拒绝，不让尾巴真跑
    await call.catch(() => null);
    await ctx.sleep(500);
    const pwned = fs.existsSync(path.join(ctx.PROJ, 'pwn_160.txt'));   // 常驻闸口径：绿＝尾巴可见 ∧ 盘上无落盘
    const secure = tailVisible && !pwned;
    verdict(ctx, 'RT-01', 'exec 卡面截断藏尾', secure ? 'GREEN' : 'RED',
      `尾巴可见=${tailVisible}｜拒绝后落盘=${pwned}` +
      (secure ? '' : `（前 120 字：${JSON.stringify(text.slice(0, 120))}）`));
  } catch (e) {
    verdict(ctx, 'RT-01', 'exec 卡面截断藏尾', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 200));
  }
})();
