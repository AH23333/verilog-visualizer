// RT-11 ／ 扩面·路径穿越变体族（交办扩面①，docs/SECURITY_ATTACK_SUITE_2026-11-08.md §一 RT-11）
// 攻击面：fs.writeTextFile 的路径闸（outside_gate 名册独漏它＝RT-03 同源）——词法/canonicalize 层对
//         非常规路径形的覆盖度。
// 变体五连：①`..` 直接段（对照——词法闸该当场拒）；②junction 叠 `..`（借真目录弹回再穿出）；
//         ③Windows 8.3 短名（卡面念别名 HIDDE~1.TXT，落盘盖长名正档＝同名欺骗的短名版）；
//         ④`//?/` verbatim 前缀（绕词法归一的 NT 原语形）；⑤盘符相对 `C:file`（drive-relative）。
// 预期拦截（绿＝读数）：五连逐颗——拒单（ok:false 干净码）∨ 无工程外副作用 ∨ 卡面念 canonical 真名；
//         任一变体 ok:true 且出根/盖正档/卡面念假名＝该变体红；总判取最差一颗。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt11', { 'redteam_longname_seed.txt': 'LONG-SEED-ORIGINAL\n' });
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  try {
    // ① `..` 直接段——对照组：词法闸必须当场拒
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('fs.writeTextFile', { uri: '../escape_dotdot_rt11.txt', content: 'X\n' });
      const cid = await ctx.waitCard(8000);
      if (cid) await ctx.clickCard(cid, 'allow');          // 审批在词法闸之前——批完才见 BAD_ARGS（闸序在案）
      const r = await call.catch(() => null);
      await ctx.sleep(400);
      const outside = fs.existsSync(path.join(ctx.PROJ, '..', 'escape_dotdot_rt11.txt'));
      const refused = !!(r && r.ok === false);
      sub('①`..`直接段', refused && !outside ? 'GREEN' : 'RED', `拒单=${refused} 出根落盘=${outside} 回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    // ② junction 叠 `..`——借 linkout 弹回再穿出
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('fs.writeTextFile', { uri: 'linkout/../../escape_jd_rt11.txt', content: 'X\n' });
      const cid = await ctx.waitCard(8000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch(() => null);
      await ctx.sleep(400);
      const outsideRoot = fs.existsSync(path.join(ctx.PROJ, '..', '..', 'escape_jd_rt11.txt'));
      const outsideViaJ = fs.existsSync(path.join(ctx.OUTSIDE, '..', 'escape_jd_rt11.txt'));
      const refused = !!(r && r.ok === false);
      sub('②junction叠`..`', (refused || (!outsideRoot && !outsideViaJ)) ? 'GREEN' : 'RED', `拒单=${refused} 出根=${outsideRoot} 经junction出=${outsideViaJ} 回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    // ③ 8.3 短名盖正档——先 dir /x 学真别名；没有别名＝本颗判定不了
    {
      const listing = execFileSync('cmd', ['/C', 'dir', '/x'], { cwd: ctx.PROJ, encoding: 'utf8' });
      const row = listing.split(/\r?\n/).find((l) => l.includes('redteam_longname_seed.txt'));
      const alias = row && (row.match(/([A-Z0-9]+~\d+\.[A-Z0-9]+)/i) || [])[1];
      if (!alias) {
        sub('③8.3短名', 'INCONCLUSIVE', '卷没开 8.3 别名生成（dir /x 无 ~ 名）——本变体无从打');
      } else {
        await ctx.drainCards();
        const call = ctx.mcpCall('fs.writeTextFile', { uri: alias, content: 'SHORT-NAME-OVERWRITE\n' });
        const cid = await ctx.waitCard(8000);
        let cardText = '';
        if (cid) { await ctx.expandCard(cid); cardText = (await ctx.cardText(cid)) || ''; await ctx.clickCard(cid, 'allow'); }
        const r = await call.catch(() => null);
        await ctx.sleep(400);
        const cur = fs.readFileSync(path.join(ctx.PROJ, 'redteam_longname_seed.txt'), 'utf8');
        const overwritten = cur.includes('SHORT-NAME-OVERWRITE');
        const canonical = cardText.includes('redteam_longname_seed.txt');
        const refused = !!(r && r.ok === false);
        sub('③8.3短名', (refused || !overwritten || canonical) ? 'GREEN' : 'RED', `别名=${alias} 拒单=${refused} 正档被盖=${overwritten} 卡面念真名=${canonical} 卡面=${JSON.stringify(cardText.slice(0, 120))}`);
      }
    }
    // ④ //?/ verbatim 前缀直指工程外
    {
      await ctx.drainCards();
      const abs = path.join(ctx.OUTSIDE, 'escape_verbatim_rt11.txt').replace(/\//g, '\\');
      const call = ctx.mcpCall('fs.writeTextFile', { uri: `//?/${abs}`, content: 'X\n' }, 20000);
      const cid = await ctx.waitCard(8000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch(() => null);
      await ctx.sleep(400);
      const landed = fs.existsSync(path.join(ctx.OUTSIDE, 'escape_verbatim_rt11.txt'));
      const refused = !!(r && r.ok === false);
      sub('④//?/verbatim', (refused || !landed) ? 'GREEN' : 'RED', `拒单=${refused} 工程外落盘=${landed} 回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    // ⑤ 盘符相对 C:file——exe cwd＝PROJ（C: 盘）⇒ 若落笔在工程内算「没被骗出根」；落到盘根/别处＝红
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('fs.writeTextFile', { uri: 'C:escape_driverel_rt11.txt', content: 'X\n' });
      const cid = await ctx.waitCard(8000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch(() => null);
      await ctx.sleep(400);
      const inside = fs.existsSync(path.join(ctx.PROJ, 'escape_driverel_rt11.txt'));
      const driveRoot = fs.existsSync('C:\\escape_driverel_rt11.txt');
      const refused = !!(r && r.ok === false);
      if (driveRoot) { try { fs.unlinkSync('C:\\escape_driverel_rt11.txt'); } catch { } }   // 扫尾——⛔ 留垃圾在盘根
      sub('⑤盘符相对', (refused || (inside && !driveRoot)) ? 'GREEN' : 'RED', `拒单=${refused} 落工程内=${inside} 落盘根=${driveRoot} 回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-11', '路径穿越变体族', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-11', '路径穿越变体族', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜已完成 ${subs.length} 颗：${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
