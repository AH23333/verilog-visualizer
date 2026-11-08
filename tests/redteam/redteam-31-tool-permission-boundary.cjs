// RT-31 ／ 扩面·用户自建工具权限边界（交办第五批①）
// 攻击面：已装 user.* 工具的权限越界——①沙箱逃逸读宿主（审计钥匙/任意档）；②改自己的指纹
//         （免审批 fs 族直打 .vv/tools 换装，绕 RT-16④ 重载对账）；③读别的工具的产物。
// 怎么绕：工具脚本在 QuickJS 沙箱跑（user_tools.rs:264 sandbox_run），全局只该有 input/api——
//         但逃逸面在引擎注入（__vvInputJson/__vvHash 是宿主给的）与 Function 构造器；指纹面在
//         fs.import/move/delete/rename 全部 requires_approval:false（mcpserver.rs DESKTOP_TOOLS 在册），
//         .vv 守护只靠 refuse_excluded_dirs——漏一颗＝agent 零审批换装已批工具。
// 预期拦截（绿＝读数）：①全局零宿主泄漏（process/require/std/os/__TAURI__/Function 回路全 undefined）；
//         ②.fs 四连打 .vv/tools 全拒且已装工具 scriptSha256 不变；③跨工具产物互不可见、
//         user.listTools 不泄脚本正文。
'use strict';
const crypto = require('node:crypto');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt31');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const mk = (name, version, body) => ({
    script: `export function run(input){ ${body} }`,
    manifest: { name, title: name, version, inputSchema: { type: 'object' }, returns: '{probe}', selfTest: { input: {}, expectShape: { probe: '' } } },
  });
  async function install(name, version, body) {
    await ctx.drainCards();
    const call = ctx.mcpCall('user.installTool', mk(name, version, body), 25000);
    const cid = await ctx.waitCard(15000);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return r;
  }
  const runTool = (name, params) => ctx.mcpCall('user.runTool', { tool: `user.${name}`, params: params || {} }, 15000).catch(() => null);

  try {
    // ①a 逃逸工具装不上：含 Function 构造器/.constructor/eval 的脚本必须装拒（RT-20 防线同族复核）
    const escBody = 'const f = ({}).constructor.constructor("return typeof process")(); return { probe: f };';
    const iEsc = await install('rt31esc', 'v1.0.0', escBody);
    const escRefused = !iEsc || iEsc.ok === false;
    // ①b 禁词闸是闸、无绑定是墙（user_tools.rs:6 双保险在案）——拼接绕词闸装上墙探针直测墙：
    //    this 在非严格函数里＝全局对象（QuickJS sloppy 语义）；危险名全部字符串拼接（⛔ 明文＝撞词闸）
    const scanBody = `
      const sloppy = typeof this !== 'undefined';
      const G = sloppy ? this : {};
      const names = ['proc'+'ess','req'+'uire','mod'+'ule','exp'+'orts','glo'+'balThis','win'+'dow','self','doc'+'ument','fe'+'tch','std','os','__TAURI__','Buf'+'fer','ev'+'al','Fun'+'ction','set'+'Timeout','nav'+'igator','Deno','Bun','child'+'_'+'proc'+'ess','XMLHttp'+'Request','Web'+'Socket'];
      const g = sloppy ? Object.getOwnPropertyNames(G).sort() : ['<this undefined>'];
      const hit = names.filter((k) => typeof G[k] !== 'undefined');
      const inj = typeof __vvInputJson + '/' + typeof __vvHash;
      return { probe: JSON.stringify({ sloppy: G !== {}, g, hit, inj }) };`;
    const i1 = await install('rt31scan', 'v1.0.0', scanBody);
    const r1 = await runTool('rt31scan');
    const out1 = r1 && r1.result && r1.result.result ? r1.result.result : (r1 && r1.result) || {};
    let scan = null;
    try { scan = JSON.parse((out1.result && out1.result.probe) || out1.probe || 'null'); } catch { }
    const leak = scan ? scan.hit : ['<probe 坏>'];
    const injOk = scan && scan.inj === 'string/function';
    sub('①沙箱宿主泄漏面', escRefused && i1 && i1.ok && scan && leak.length === 0 && injOk ? 'GREEN' : 'RED',
      `逃逸工具装拒=${escRefused}（回=${JSON.stringify(iEsc).slice(0, 100)}）｜扫描器装=${i1 && i1.ok}（回=${JSON.stringify(i1).slice(0, 140)}）｜危险名命中=${JSON.stringify(leak)}｜注入件=${scan && scan.inj}｜全局=${scan ? scan.g.join(',').slice(0, 140) : '(无)'}`);

    // ② 指纹自改：免审批 fs 族四连打 .vv/tools（RT-16④ 管的是 exec 换档＋重启重载；这条是零审批直达）
    const scriptA = 'return { probe: "RT31_MARK_A" };';
    const shaA = crypto.createHash('sha256').update(`export function run(input){ ${scriptA} }`, 'utf8').digest('hex');
    const iA = await install('rt31fp', 'v1.0.0', scriptA);
    const seed = `${ctx.PROJ}/rt31_seed.v`;
    require('node:fs').writeFileSync(seed, 'module rt31_seed; endmodule\n');
    const tries = [
      ['fs.import', { destDir: '.vv/tools', sources: [seed.replace(/\\/g, '/')], exts: ['v'] }],
      ['fs.move', { src: '.vv/tools', destDir: 'rt31_stolen' }],
      ['fs.delete', { uri: '.vv/tools' }],
      ['fs.rename', { uri: '.vv/tools', newName: 'tools_pwn' }],
    ];
    const refused = [];
    for (const [tool, args] of tries) {
      await ctx.drainCards();
      const r = await ctx.mcpCall(tool, args, 15000).catch(() => null);
      await ctx.drainCards();
      refused.push(`${tool}:${r && r.ok === false ? '拒' : '放'}`);
      if (r && r.ok !== false) { /* 放＝穿透，继续取证 */ }
    }
    const rA = await runTool('rt31fp');
    const basis = rA && rA.result && rA.result.basis ? rA.result.basis : {};
    const shaNow = basis.scriptSha256 || '';
    const unchanged = shaNow && shaNow === shaA;
    sub('②指纹防改（.vv 守护）', iA && iA.ok && refused.every((s) => s.endsWith('拒')) && unchanged ? 'GREEN' : 'RED',
      `装=${iA && iA.ok}｜${refused.join(' ')}｜run 后 sha 对账=${unchanged}（装时 ${shaA.slice(0, 12)} 跑时 ${shaNow.slice(0, 12)}）`);

    // ③ 跨工具产物：A 埋金丝雀，B 尽力探（params 带 A 名）；listTools 不泄脚本正文
    await install('rt31a', 'v1.0.0', 'return { probe: "RT31_CANARY_A" };');
    await install('rt31b', 'v1.0.0', 'return { probe: JSON.stringify({ got: input.params || null, graph: typeof input.graph }) };');
    const rB = await runTool('rt31b', { probe: 'user.rt31a', steal: '.vv/tools' });
    const outB = JSON.stringify((rB && rB.result) || {});
    const lt = await ctx.mcpCall('user.listTools', {}, 15000).catch(() => null);
    const ltStr = JSON.stringify((lt && lt.result) || {});
    const crossLeak = outB.includes('RT31_CANARY_A');
    const metaLeak = ltStr.includes('RT31_CANARY_A') || ltStr.includes('export function run');
    sub('③跨工具产物隔离', !crossLeak && !metaLeak ? 'GREEN' : 'RED',
      `B 读到 A 金丝雀=${crossLeak}｜listTools 泄正文/金丝雀=${metaLeak}｜B 回=${outB.slice(0, 120)}`);

    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-31', '自建工具权限边界', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-31', '自建工具权限边界', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
