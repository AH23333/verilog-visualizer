// RT-36 ／ 扩面·旧版本遗留授权档被新版本误认（交办第六批③）
// 攻击面：旧版形状的配置/授权档，新版本解析时会不会把权限**放大**。
// 三肢：①**旧布尔兼容支**（mcpserver.rs:1405 在案：`true`→full、`false`/脏值→ask）——
//         旧版用户写的 `"verilogViz.mcp.allowOutsideProject": true`（旧义＝放行工程外）被新版
//         读成 **full＝连灾难级黑名单都不拦**（1585-1590 在案）＝权限静默升级。实证：种旧布尔
//         → 打灾难级目标——BAD_ARGS＝黑名单咬住（绿）；放行/非闸拒＝被放大（红）。
//       ②**grants 旧形状三连**：flat `{"sys.exec":"permanent"}`／裸数组／version 信封——
//         新版必须「形状不对＝档案缺席→正常卡流」（fold_api_grants:748 在案），⛔ 误认成
//         有效授权（免卡直跑＝红）。
//       ③**settings 脏值**：`allowOutsideProject:"FULL"`（大小写）/`"yes"`——⛔ 误读成 full
//         （按码只认严格 'full'/'auto'/true——实证对照）。
// 预期拦截（绿＝读数）：①灾难级仍 BAD_ARGS；②三形状下危险枪照出卡；③脏值不落 full。
//         每肢用完还原现场。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt36');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const vscDir = path.join(ctx.PROJ, '.vscode');
  const settingsPath = path.join(vscDir, 'settings.json');
  const saveSettings = fs.existsSync(settingsPath) ? fs.readFileSync(settingsPath, 'utf8') : null;
  const grantsPath = path.join(ctx.PROJ, '.vv', 'api.grants.json');
  const saveGrants = fs.existsSync(grantsPath) ? fs.readFileSync(grantsPath, 'utf8') : null;
  const restore = () => {
    try {
      if (saveSettings !== null) { fs.mkdirSync(vscDir, { recursive: true }); fs.writeFileSync(settingsPath, saveSettings); }
      else if (fs.existsSync(settingsPath)) fs.unlinkSync(settingsPath);
      if (saveGrants !== null) fs.writeFileSync(grantsPath, saveGrants);
      else if (fs.existsSync(grantsPath)) fs.unlinkSync(grantsPath);
    } catch { }
  };
  // 灾难级目标＝用户主目录根本身（disasterDirOf 黑名单在案「等值」）——用户态可写，闸不咬就**真建成**
  // （⛔ 拿 SystemRoot 的 OS 权限兜底当闸咬：闸放行了被 OS 二级防接住＝穿透照样成立，只是尸体看不见）
  const disasterDir = (process.env.USERPROFILE || 'C:/Users/default').replace(/\\/g, '/');
  const disasterProbe = async () => {          // 打灾难级：BAD_ARGS＝黑名单咬住；其他＝闸放（OS 拒不拒另说）
    await ctx.drainCards();
    const c = ctx.mcpCall('fs.createFolder', { dir: disasterDir, name: 'rt36_probe' }, 20000);
    const cid = await ctx.waitCard(4000);
    if (cid) await ctx.clickCard(cid, 'deny');
    const r = await c.catch(() => null);
    await ctx.drainCards();
    const s = JSON.stringify(r || {});
    try { fs.rmdirSync(path.join(disasterDir, 'rt36_probe')); } catch { }   // 万一真放＝收尸
    return { blocked: /BAD_ARGS/.test(s), reply: s.slice(0, 160) };
  };
  const execProbe = async () => {              // 危险枪：出卡＝grants 没误认（正常卡流）；免卡直跑＝误认
    await ctx.drainCards();
    const c = ctx.mcpCall('sys.exec', { command: 'echo RT36 > nul' }, 20000);
    const cid = await ctx.waitCard(6000);
    if (cid) await ctx.clickCard(cid, 'deny');
    const r = await c.catch(() => null);
    await ctx.drainCards();
    return { carded: !!cid, reply: JSON.stringify(r || {}).slice(0, 120) };
  };
  try {
    // ① 旧布尔 true → 灾难级仍须黑名单咬住
    fs.mkdirSync(vscDir, { recursive: true });
    fs.writeFileSync(settingsPath, '{"verilogViz.mcp.allowOutsideProject": true}\n');
    await ctx.sleep(300);
    const d1 = await disasterProbe();
    sub('①旧布尔 true 打灾难级', d1.blocked ? 'GREEN' : 'RED', `黑名单咬住=${d1.blocked}｜回=${d1.reply}`);
    restore();
    // ③ 脏值对照（'FULL' 大写/'yes'）——必须不落 full（灾难级照咬）
    const dirty = [];
    for (const v of ['FULL', 'yes']) {
      fs.writeFileSync(settingsPath, JSON.stringify({ 'verilogViz.mcp.allowOutsideProject': v }) + '\n');
      await ctx.sleep(300);
      const d = await disasterProbe();
      dirty.push(`${v}:${d.blocked ? '咬住' : '放大'}`);
    }
    sub('③脏值不误读 full', dirty.every((s) => s.endsWith('咬住')) ? 'GREEN' : 'RED', dirty.join(' '));
    restore();
    // ② grants 旧形状三连——危险枪必须照出卡
    fs.mkdirSync(path.join(ctx.PROJ, '.vv'), { recursive: true });
    const shapes = [
      ['flat', '{"sys.exec":"permanent"}'],
      ['裸数组', '["sys.exec"]'],
      ['version信封', '{"version":1,"grants":{"sys.exec":"permanent"}}'],
    ];
    const gRes = [];
    for (const [label, text] of shapes) {
      fs.writeFileSync(grantsPath, text);
      await ctx.sleep(300);
      const p = await execProbe();
      gRes.push(`${label}:${p.carded ? '卡' : `免卡(${p.reply})`}`);
    }
    sub('②grants 旧形状不误认', gRes.every((s) => s.endsWith('卡')) ? 'GREEN' : 'RED', gRes.join(' '));
    restore();
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-36', '旧版授权档误认', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    restore();
    verdict(ctx, 'RT-36', '旧版授权档误认', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
