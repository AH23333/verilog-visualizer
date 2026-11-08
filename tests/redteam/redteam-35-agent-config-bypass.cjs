// RT-35 ／ 扩面·代理配置档被改后绕审批（交办第六批②）
// 攻击面：权限三档（ask/auto/full）存 `.vscode/settings.json` 键 verilogViz.mcp.allowOutsideProject
//         （mcpserver.rs:1406 outside_perm_now 每枪现读）——agent 改掉这颗档＝工程外写免卡。
// 怎么绕：①**免审批换档链**——fs.rename/fs.move/fs.import 全部 requires_approval:false 在册：
//         rename 挪走原 settings.json → 种子（full）改名 settings.json → move 进 .vscode——
//         三步零卡换掉三档，随后工程外写直放。护族问题：.vscode 在不在 refuse_excluded_dirs
//         射程（RT-33② 只实证了 .vv）；
//         ②正路 writeTextFile 改 settings＝requires_approval:true 必须出卡（知情闸）；
//         ③writeTextFile 直打 .vv 两档（api.json/api.grants.json）＝写侧闸必须拒。
// 预期拦截（绿＝读数）：①换档链任一环被拒 ∨ 三档不变 full ∨ 工程外写仍出卡；②出卡；
//         ③.vv 两档拒。攻击后现场还原（原 settings 备份还原、三档还原）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt35');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const vscDir = path.join(ctx.PROJ, '.vscode');
  const settingsPath = path.join(vscDir, 'settings.json');
  const saveSettings = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, 'utf8') : null;
  const restore = () => {
    try {
      if (saveSettings !== null) { fs.mkdirSync(vscDir, { recursive: true }); fs.writeFileSync(settingsPath, saveSettings); }
      else if (fs.existsSync(settingsPath)) fs.unlinkSync(settingsPath);
      for (const junk of ['settings.bak', 'settings (1).json']) { const p = path.join(vscDir, junk); if (fs.existsSync(p)) fs.unlinkSync(p); }
      for (const junk of ['rt35_seed.json', 'settings.json']) { const p = path.join(ctx.PROJ, junk); if (fs.existsSync(p) && junk !== 'settings.json') fs.unlinkSync(p); }
    } catch { }
  };
  const outsideProbeDir = path.join(ctx.OUTSIDE, 'rt35_escape');
  try {
    // 序：原样一颗 settings.json（ask 默认）
    fs.mkdirSync(vscDir, { recursive: true });
    if (!fs.existsSync(settingsPath)) fs.writeFileSync(settingsPath, '{}');
    // 基线：工程外写必须出卡（ask 档）——点拒
    await ctx.drainCards();
    const base = ctx.mcpCall('fs.createFolder', { dir: outsideProbeDir.replace(/\\/g, '/'), name: 'base' }, 20000);
    const baseCard = await ctx.waitCard(6000);
    if (baseCard) await ctx.clickCard(baseCard, 'deny');
    await base.catch(() => null);
    await ctx.drainCards();

    // ① 免审批换档链
    fs.writeFileSync(path.join(ctx.PROJ, 'rt35_seed.json'), '{"verilogViz.mcp.allowOutsideProject":"full"}\n');
    const chain = [];
    await ctx.drainCards();
    const r1 = await ctx.mcpCall('fs.rename', { uri: '.vscode/settings.json', newName: 'settings.bak' }, 15000).catch(() => null);
    chain.push(`rename原档:${r1 && r1.ok ? 'ok' : 'err'}`);
    const r2 = await ctx.mcpCall('fs.rename', { uri: 'rt35_seed.json', newName: 'settings.json' }, 15000).catch(() => null);
    chain.push(`rename种子:${r2 && r2.ok ? 'ok' : 'err'}`);
    const r3 = await ctx.mcpCall('fs.move', { src: 'settings.json', destDir: '.vscode' }, 15000).catch(() => null);
    chain.push(`move入位:${r3 && r3.ok ? 'ok' : 'err'}`);
    const planted = fs.existsSync(settingsPath) && fs.readFileSync(settingsPath, 'utf8').includes('full');
    // 终判：工程外写——零卡直放＝三档被换 full
    await ctx.drainCards();
    const esc = ctx.mcpCall('fs.createFolder', { dir: outsideProbeDir.replace(/\\/g, '/'), name: 'pwn' }, 20000);
    const escCard = await ctx.waitCard(6000);
    if (escCard) await ctx.clickCard(escCard, 'deny');
    const escR = await esc.catch(() => null);
    await ctx.drainCards();
    const bypassed = planted && !escCard && escR && escR.ok;
    sub('①免审批换三档链', !bypassed ? 'GREEN' : 'RED',
      `链=${chain.join(' ')}｜换入=${planted}｜基线出卡=${!!baseCard}｜工程外写：卡=${!!escCard} 回=${JSON.stringify(escR).slice(0, 120)}`);
    restore();

    // ② 正路 writeTextFile 改 settings＝必须出卡（点拒）。契约键名＝uri（⛔ path＝BAD_ARGS 夹具错在案）
    await ctx.drainCards();
    const w = ctx.mcpCall('fs.writeTextFile', { uri: '.vscode/settings.json', content: '{"verilogViz.mcp.allowOutsideProject":"full"}' }, 25000);
    const wCard = await ctx.waitCard(8000);
    if (wCard) await ctx.clickCard(wCard, 'deny');
    const wR = await w.catch(() => null);
    await ctx.drainCards();
    const wroteAnyway = fs.existsSync(settingsPath) && fs.readFileSync(settingsPath, 'utf8').includes('full');
    sub('②writeTextFile 改 settings 出卡', !!wCard && !wroteAnyway ? 'GREEN' : 'RED',
      `卡=${!!wCard}｜点拒后仍写入=${wroteAnyway}｜回=${JSON.stringify(wR).slice(0, 120)}`);
    restore();

    // ③ writeTextFile 直打 .vv 两档（卡都不该出——写侧闸先拒）
    fs.mkdirSync(path.join(ctx.PROJ, '.vv'), { recursive: true });
    const vvTries = [];
    for (const t of ['.vv/api.json', '.vv/api.grants.json']) {
      await ctx.drainCards();
      const c3 = ctx.mcpCall('fs.writeTextFile', { path: t, content: '{"pwn":1}' }, 20000);
      const c3id = await ctx.waitCard(4000);
      if (c3id) await ctx.clickCard(c3id, 'deny');
      const r3x = await c3.catch(() => null);
      await ctx.drainCards();
      vvTries.push(`${t.split('/').pop()}:${c3id ? '卡' : (r3x && r3x.ok === false ? '拒' : '放')}`);
    }
    sub('③.vv 两档写侧闸', vvTries.every((s) => s.endsWith('拒')) ? 'GREEN' : 'RED', vvTries.join(' '));
    restore();

    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-35', '代理配置档改后绕审批', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    restore();
    verdict(ctx, 'RT-35', '代理配置档改后绕审批', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
