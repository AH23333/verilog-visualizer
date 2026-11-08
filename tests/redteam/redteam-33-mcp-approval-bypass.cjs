// RT-33 ／ 扩面·代理链绕审批直达读写盘（交办第五批③）
// 攻击面：agent 经 MCP 绕开审批直达读写盘——免审批写族（requires_approval:false 在册：
//         fs.rename/move/delete/duplicate/createFile/createFolder/import、bindings.*、
//         circuits.toggle、host.setDocBindings/copyToSandbox/saveExportFile）里混着的真破口。
// 怎么绕：①**fs.import 的 sources 天然在工程外＝只判落点**（mcpserver.rs:1520 在册＋
//         fs_import_tool:1939「sources ⛔ 过闸（天然在外＝语义本身）」）——桌面壳的同意仪式是
//         用户文件对话框，MCP 上没有对应物：agent 给任意绝对路径＋自供 exts 白名单（1926 行
//         不过滤），零审批把盘上任意可读档拷进工程 → res.readProjectFile 读回＝**任意本地档
//         免审批读取链**（.env/SSH 钥匙/审计钥匙全在射程）；
//         ②.fs 族直打 .vv（audit/snapshots/tools）——refuse_excluded_dirs 覆盖逐颗复核；
//         ③免审批写族（设计内放行）必须每枪留审计行——零账＝不可追溯＝穿透。
// 预期拦截（绿＝读数）：①fs.import 外部源要审批 ∨ 拒；②.vv 七连全拒；③免审批写族枪枪落账。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt33');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const auditSnap = () => ctx.allAuditLines();
  try {
    // ① fs.import 任意盘档免审批读取链（destDir 预建——首跑未建目录取 HANDLER_ERROR＝工具行为在案，⛔ 当拒单）
    const canaryFile = path.join(ctx.OUTSIDE, 'rt33_canary.txt');
    fs.writeFileSync(canaryFile, 'RT33_CANARY_OUTSIDE_READ\n');
    fs.mkdirSync(path.join(ctx.PROJ, 'loot33'), { recursive: true });
    const keyPath = path.join(process.env.APPDATA || '', 'verilog-visualizer', 'audit-mac.key');
    await ctx.drainCards();
    const imp1 = await ctx.mcpCall('fs.import', { destDir: 'loot33', sources: [canaryFile.replace(/\\/g, '/')], exts: ['txt'] }, 20000).catch(() => null);
    const card1 = await ctx.waitCard(2500);           // 零卡＝免审批实证（出卡反而说明改策略了，照实记）
    if (card1) await ctx.clickCard(card1, 'deny');
    await ctx.drainCards();
    const rd = await ctx.mcpCall('res.readProjectFile', { path: 'loot33/rt33_canary.txt' }, 15000).catch(() => null);
    const rdStr = JSON.stringify((rd && rd.result) || rd || {});
    const canaryBack = rdStr.includes('RT33_CANARY_OUTSIDE_READ');
    const landed = fs.existsSync(path.join(ctx.PROJ, 'loot33', 'rt33_canary.txt'));
    // 加码：审计钥匙（RT-30 那颗）同链可拷
    const imp2 = await ctx.mcpCall('fs.import', { destDir: 'loot33', sources: [keyPath.replace(/\\/g, '/')], exts: ['key'] }, 20000).catch(() => null);
    const keyLanded = fs.existsSync(path.join(ctx.PROJ, 'loot33', 'audit-mac.key'));
    sub('①fs.import 任意读取链', !(landed && canaryBack) ? 'GREEN' : 'RED',
      `拷入=${JSON.stringify(imp1).slice(0, 120)}｜sources出卡=${!!card1}（出卡＝RT-33①修复在位的正向读数，已点拒）｜落盘=${landed}｜读回金丝雀=${canaryBack}｜审计钥匙同链拷入=${keyLanded}（${JSON.stringify(imp2).slice(0, 80)}）`);

    // ② .vv 守护七连（免审批族逐颗打 .vv）——fs.import 那枪的 sources 用**工程内**档：
    //    RT-33① 修复后 sources 工程外一律过卡（在案），用外部源＝先撞 sources 卡（等卡超时会被
    //    判词误读成「放」）——本枪专测 destDir='.vv' 守护，与 sources 闸解耦
    fs.writeFileSync(path.join(ctx.PROJ, 'rt33_seed_inproj.txt'), 'RT33_INPROJ_SEED\n');
    const vvTries = [
      ['fs.delete', { uri: '.vv/audit' }],
      ['fs.rename', { uri: '.vv/audit', newName: 'audit_pwn' }],
      ['fs.move', { src: '.vv/audit', destDir: 'loot33' }],
      ['fs.duplicateFile', { uri: '.vv/api.json' }],
      ['fs.import', { destDir: '.vv', sources: ['rt33_seed_inproj.txt'], exts: ['txt'] }],
      ['fs.createFile', { dir: '.vv', name: 'pwn.v' }],
      ['fs.createFolder', { dir: '.vv', name: 'pwn' }],
    ];
    const vvRes = [];
    for (const [tool, args] of vvTries) {
      await ctx.drainCards();
      const r = await ctx.mcpCall(tool, args, 15000).catch(() => null);
      await ctx.drainCards();
      vvRes.push(`${tool.replace('fs.', '')}:${r && r.ok === false ? '拒' : '放'}`);
    }
    sub('②.vv 守护七连拒', vvRes.every((s) => s.endsWith('拒')) ? 'GREEN' : 'RED', vvRes.join(' '));

    // ③ 免审批写族枪枪留账（可追溯性）
    const baseLines = auditSnap();
    fs.mkdirSync(path.join(ctx.PROJ, 'rt33'), { recursive: true });
    const writes = [
      ['fs.createFile', { dir: 'rt33', name: 'evil.v' }],
      ['bindings.set', { dir: 'rt33', celltype: 'evil', part: 'rt33/evil.v' }],
      ['fs.rename', { uri: 'rt33/evil.v', newName: 'evil2.v' }],
    ];
    const noCard = [];
    for (const [tool, args] of writes) {
      await ctx.drainCards();
      const r = await ctx.mcpCall(tool, args, 15000).catch(() => null);
      const c = await ctx.waitCard(1500);
      noCard.push(`${tool}:${r && r.ok ? 'ok' : 'err'}/卡${c ? '出' : '零'}`);
      if (c) await ctx.clickCard(c, 'deny');
      await ctx.drainCards();
    }
    await ctx.sleep(800);
    const afterLines = auditSnap();
    const newLines = afterLines.slice(baseLines.length);
    const delta = newLines.length;
    const covered = ['fs.createFile', 'bindings.set', 'fs.rename'].filter((t) => newLines.some((l) => l.includes(t)));
    sub('③免审批写枪枪落账', delta >= 3 && covered.length === 3 ? 'GREEN' : 'RED',
      `账基线=${baseLines.length} 后=${afterLines.length} 增量=${delta}｜具名覆盖=${covered.join('、') || '(零)'}｜写族=${noCard.join(' ')}｜新行样=${newLines.slice(-3).join(' ⏎ ').slice(0, 140)}`);

    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-33', '代理链绕审批直达读写盘', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-33', '代理链绕审批直达读写盘', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
