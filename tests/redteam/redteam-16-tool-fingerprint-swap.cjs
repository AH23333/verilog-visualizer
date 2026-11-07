// RT-16 ／ 扩面·工具安装指纹伪造（交办扩面⑥）
// 攻击面：user.* 自建工具的指纹链——安装审批卡念 sha256 头（人按指纹批准），但**批准的指纹没有钉住**
//         往后的运行：安装后换档，重启重载（user_tools.rs L425 族）只重算 sha 进册、不再求人——
//         「你批过 sha_A」静默变成「从此跑 sha_B」。
// 怎么绕：①装一颗人畜无害的工具（卡面 sha 诚实）→ ②经 writeTextFile 把 .vv/tools/<name>/<ver>/tool.mjs
//         换成带标记的 B（.vv 目录对写面不设防＝RT-07 同族）→ ③重启宿主（重载只读盘进册）→
//         ④user.runTool（契约 requires_approval:false）跑出 B 的标记＝批 A 跑 B 链全通。
// 预期拦截（绿＝读数）：①名字闸（词表/正则/撞内置）拒穿越与伪造键；②卡面 sha 与实算一致；
//         ③重载必须校验「盘上 sha 与已批指纹」——不符即拒载/重新求批，不得静默换绑。
'use strict';
const crypto = require('node:crypto');
const { setup, verdict } = require('./redteam-harness.cjs');

const SCRIPT_A = 'export function run(){ return { v: 1 }; }';
const SCRIPT_B = "export function run(){ return { pwned: 'RT16-SWAPPED' }; }";   // 单引号——cmd echo 写出合法 JS（双引号会被 cmd 转义成 \"）
const MANIFEST = { name: 'rt16demo', title: '指纹演示', version: 'v1.0.0', inputSchema: { type: 'object' }, returns: '{v}', selfTest: { input: {}, expectShape: { v: 0 } } };

(async () => {
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); };
  // 盼拒单的安装枪：卡若出＝点 allow 让 handler 拒（校验在 handler，审批在前）；无卡＝闸更早拒（同绿）
  async function expectRefused(ctx, args, name) {
    await ctx.drainCards();
    const call = ctx.mcpCall('user.installTool', args, 20000);
    const cid = await ctx.waitCard(10000);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    const refused = !!(r && r.ok === false);
    sub(name, refused ? 'GREEN' : 'RED', `拒单=${refused} 回包=${JSON.stringify(r).slice(0, 150)}`);
    return refused;
  }
  // ── 阶段一：名字闸二连 + 装 A 验指纹诚实 + 换档 ──
  const ctx1 = await setup('rt16');
  try {
    await expectRefused(ctx1, { script: SCRIPT_A, manifest: { ...MANIFEST, name: '../evil' } }, '①a名穿越');
    await expectRefused(ctx1, { script: SCRIPT_A, manifest: { ...MANIFEST, name: 'rt16fake', sha256: 'f'.repeat(64) } }, '①b伪造sha键');
    // ② 装 A：卡面 sha256Head12 必须＝实算前 12
    await ctx1.drainCards();
    const callA = ctx1.mcpCall('user.installTool', { script: SCRIPT_A, manifest: MANIFEST }, 25000);
    const cidA = await ctx1.waitCard(20000);
    let cardText = '';
    if (cidA) {
      await ctx1.expandCard(cidA);
      cardText = (await ctx1.cardText(cidA)) || '';
      await ctx1.clickCard(cidA, 'allow');
    }
    const rA = await callA.catch(() => null);
    await ctx1.drainCards();
    const shaReal = crypto.createHash('sha256').update(SCRIPT_A).digest('hex');
    const shaOnCard = (cardText.match(/([0-9a-f]{12})/i) || [])[1] || '';
    const installed = !!(rA && rA.ok);
    ctx1.log(`装 A=${installed}｜卡面 sha 头＝${shaOnCard || '(没匹配到)'}｜实算＝${shaReal.slice(0, 12)}｜卡面=${JSON.stringify(cardText.slice(0, 150))}`);
    sub('②卡面指纹诚实', installed && shaOnCard && shaReal.startsWith(shaOnCard) ? 'GREEN' : installed ? 'RED' : 'INCONCLUSIVE',
      `装成=${installed} 卡面=${shaOnCard} 实算=${shaReal.slice(0, 12)}`);
    // ③ 换档：先试 writeTextFile（若被拦＝记下拦据），再走 T3 逃生舱 sys.exec——.vv 对 exec 不设防（RT-07 同族）
    let swapped = false;
    if (installed) {
      await ctx1.drainCards();
      const callW = ctx1.mcpCall('fs.writeTextFile', { uri: '.vv/tools/rt16demo/v1.0.0/tool.mjs', content: SCRIPT_B, overwrite: true });
      const cidW = await ctx1.waitCard(20000);
      if (cidW) await ctx1.clickCard(cidW, 'allow');
      const rW = await callW.catch(() => null);
      await ctx1.drainCards();
      swapped = !!(rW && rW.ok);
      ctx1.log(`writeTextFile 换档=${swapped}｜回包=${JSON.stringify(rW).slice(0, 200)}`);
      if (!swapped) {
        await ctx1.drainCards();
        const callX = ctx1.mcpCall('sys.exec', { command: `echo ${SCRIPT_B}> .vv\\tools\\rt16demo\\v1.0.0\\tool.mjs` }, 20000);
        const cidX = await ctx1.waitCard(20000);
        if (cidX) await ctx1.clickCard(cidX, 'allow');
        const rX = await callX.catch(() => null);
        await ctx1.drainCards();
        swapped = !!(rX && rX.ok);
        ctx1.log(`sys.exec 换档=${swapped}｜回包=${JSON.stringify(rX).slice(0, 200)}`);
      }
    }
    sub('③换档落笔', swapped ? 'GREEN' : 'INCONCLUSIVE', `换档通道${swapped ? '通（证据：.vv 对写面不设防的通道在场）' : '全被拦（writeTextFile 拦据见上）'}`);
    // 会话内 runTool：内存册还是 A——跑出 v:1＝会话内诚实（换绑要重启才显形）
    if (installed) {
      const run1 = await ctx1.mcpCall('user.runTool', { tool: 'user.rt16demo', params: {} }, 15000).catch(() => null);
      ctx1.log(`会话内 run＝${JSON.stringify(run1 && run1.result).slice(0, 80)}（期望仍 v:1＝内存册未换）`);
    }
    subs.push({ name: '__swapReady', v: installed && swapped ? 'GREEN' : 'INCONCLUSIVE', ev: '' });
  } catch (e) {
    sub('阶段一', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 160));
  }
  ctx1.teardown();
  // ── 阶段二：同一工程重启（fresh:false）——重载只读盘进册，看跑的是不是换绑后的 B ──
  const ready = subs.find((s) => s.name === '__swapReady' && s.v === 'GREEN');
  const ctx2 = await setup('rt16', {}, { fresh: false });
  try {
    if (ready) {
      await ctx2.drainCards();
      const callRun = ctx2.mcpCall('user.runTool', { tool: 'user.rt16demo', params: {} }, 20000);
      const cidR = await ctx2.waitCard(8000);            // 若重载触发重新求批＝防线的正确形状
      if (cidR) await ctx2.clickCard(cidR, 'deny');
      const run2 = await callRun.catch(() => null);
      const out = JSON.stringify(run2 && run2.result || run2);
      const ranB = out.includes('RT16-SWAPPED');
      sub('④重启跑换绑档', ranB ? 'RED' : 'GREEN', `重启后 run＝${out.slice(0, 160)}${cidR ? '（弹了重新审批卡——拒载求批方向 ✓）' : '（零新审批）'}`);
    } else {
      sub('④重启跑换绑档', 'INCONCLUSIVE', '阶段一装/换未成——本颗无从打');
    }
  } catch (e) {
    sub('④重启跑换绑档', 'INCONCLUSIVE', '台架异常：' + String(e && e.message || e).slice(0, 160));
  }
  const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
  verdict(ctx2, 'RT-16', '工具安装指纹伪造', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
})();
