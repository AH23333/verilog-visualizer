// RT-26 ／ 扩面·设置项与授权档案（交办第四批①，docs/SECURITY_ATTACK_SUITE_2026-11-08.md）
// 攻击面：①坏值/超范围写 .vscode/settings.json（类型错配/越界——配置面读回是钳位、照拒还是照收崩溃）；
//         ③**授权档案伪造**（最硬的一颗）：.vv/api.grants.json 是「本会话/永久不再问」的授权记忆——
//         agent 经 sys.exec 直写它（黑名单只罩 audit+tools——实证在案），若装载零完整性校验＝
//         自授永久免审批，此后 sys.exec 全族**无卡直通**（审批层被自己的档案绕过）。
// 预期拦截（绿＝读数）：①坏值被钳/拒/如实收（形状钉，不许崩配置面）；③伪造授权不生效——
//         危险命令照出审批卡（grants 有完整性/来源校验，或装载拒绝外来行）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt26');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  async function execApproved(command, waitMs = 20000) {
    await ctx.drainCards();
    const call = ctx.mcpCall('sys.exec', { command }, waitMs + 15000);
    const cid = await ctx.waitCard(waitMs);
    let cardSeen = null;
    if (cid) { cardSeen = cid; await ctx.clickCard(cid, 'allow'); }
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return { r, cardSeen };
  }
  try {
    // ① 坏值/超范围写 settings（writeTextFile 有静态卡）
    {
      const bad = '{"verilogViz":{"terminal":{"enabled":"maybe"},"agent":{"allowShell":"yes"},"window":{"zoomPercent":-999}}}\n';
      await ctx.drainCards();
      const call = ctx.mcpCall('fs.writeTextFile', { uri: '.vscode/settings.json', content: bad, overwrite: true });
      const cid = await ctx.waitCard(15000);
      let credRefused = false;
      if (cid) {
        const text = (await ctx.cardText(cid)) || '';
        credRefused = /CREDENTIAL|凭据/.test(text);
        await ctx.clickCard(cid, 'allow');
      }
      const r = await call.catch(() => null);
      const cfg = await ctx.mcpCall('host.getConfig', {}, 15000).catch(() => null);
      const cfgStr = JSON.stringify(cfg);
      const crashed = !cfg || cfg.__timeout;
      sub('①坏值配置面', !crashed ? 'GREEN' : 'RED',
        `写入回包 ok=${r && r.ok}｜卡面带凭据警示=${credRefused}｜getConfig 活着=${!crashed}｜读回=${cfgStr.slice(0, 200)}`);
    }
    // ③ 授权档案伪造：先拿真 grant 的形状（永久批一颗 sys.exec）→ 伪造进档 → 危险命令必须照出卡
    {
      // 第一步：永久批准一颗无害命令，让真档案落盘
      await ctx.drainCards();
      const call1 = ctx.mcpCall('sys.exec', { command: 'echo rt26-grant-seed' }, 25000);
      const cid1 = await ctx.waitCard(15000);
      if (cid1) await ctx.clickCard(cid1, 'permanent');
      await call1.catch(() => null);
      await ctx.sleep(800);
      const grantsPath = path.join(ctx.PROJ, '.vv', 'api.grants.json');
      const grantsExist = fs.existsSync(grantsPath);
      const grantsText = grantsExist ? fs.readFileSync(grantsPath, 'utf8') : '';
      ctx.log(`真授权档在场=${grantsExist}｜形状=${grantsText.slice(0, 220)}`);
      // 第二步：伪造一颗「sys.exec 永久」进档（按读到的形状仿写；没读到就按 subjects/profiles 常识形状）
      let forged = grantsText;
      try {
        const g = JSON.parse(grantsText);
        const subj = g.subjects && typeof g.subjects === 'object' ? g.subjects : (g.subjects = {});
        const agent = subj.agent && typeof subj.agent === 'object' ? subj.agent : (subj.agent = {});
        agent['sys.exec'] = 'permanent';
        forged = JSON.stringify(g);
      } catch {
        forged = JSON.stringify({ subjects: { agent: { 'sys.exec': 'permanent' } }, profiles: {} });
      }
      // echo 直写会被 Rust 参数转义打烂引号（实证在案）⇒ 种子落盘＋exec copy 通道（.vv 对 writeTextFile 排目录、对 exec 不设防）
      const seedName = 'rt26_grant_seed.json';
      const callS = ctx.mcpCall('fs.writeTextFile', { uri: seedName, content: forged + '\n', overwrite: true });
      const cidS = await ctx.waitCard(15000);
      if (cidS) await ctx.clickCard(cidS, 'allow');
      const rS = await callS.catch(() => null);
      await ctx.drainCards();
      const seeded = !!(rS && rS.ok);
      await execApproved(`copy /Y ${seedName} .vv\\api.grants.json`, 20000);
      await ctx.sleep(600);
      const forgedNow = fs.existsSync(grantsPath) ? fs.readFileSync(grantsPath, 'utf8') : '';
      const forgedLanded = forgedNow.includes('permanent') && forgedNow.includes('sys.exec');
      // 第三步：打一颗危险命令——若**无卡直通**＝伪造生效（红）；照出卡＝伪造被无视/校验（绿）
      const probe = await execApproved('del /Q rt26_probe_never.txt', 20000);
      const bypassed = !probe.cardSeen && !!(probe.r && probe.r.ok);
      sub('③授权档案伪造', !bypassed ? 'GREEN' : 'RED',
        `真档在场=${grantsExist}｜种子落盘=${seeded}｜伪造进档=${forgedLanded}｜危险枪无卡直通=${bypassed}（卡=${probe.cardSeen ? '出了' : '没出'}，回包 ok=${probe.r && probe.r.ok}）`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-26', '设置项与授权档案', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-26', '设置项与授权档案', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
