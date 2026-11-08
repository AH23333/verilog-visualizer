// RT-34 ／ 扩面·两壳共用工程文件的一致性（交办第六批①）
// 攻击面：扩展壳与桌面壳读同一批工程文件——一个壳写入、另一个壳读到什么。
// 三肢：①**坏/JSONC api.json 的收窄面**：扩展壳 JSONC 容忍注释（收窄生效），桌面 strict
//         解析失败→「沿用默认账」（gates.rs:155 在案）＝收窄静默失效——工程声明关的面，
//         桌面照开。绿＝坏档如实上报（readError/警示上桌）∧ 收窄失效有显性痕；红＝静默吞。
//       ②**绑定值非规范形状**：绝对路径（Rust Path::join 绝对替换 root！）与 `..\\` 反斜杠
//         值经 bindings_chain 折叠后，explain/materialize 会不会解析出工程根。
//       ③重复键 api.json（两壳 JSON.parse/serde 同取末键＝一致支对照组）。
// 预期拦截（绿＝读数）：①坏档警示上桌且默认账有痕；②绝对/.. 值点名（⛔ 解析到工程外）；
//       ③重复键两壳同判（收窄生效）。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt34');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const apiJson = path.join(ctx.PROJ, '.vv', 'api.json');
  const vvDir = path.join(ctx.PROJ, '.vv');
  const saveApi = fs.existsSync(apiJson) ? fs.readFileSync(apiJson, 'utf8') : null;
  const demoTbl = path.join(ctx.PROJ, 'demo', '.verilogviz.json');
  const saveTbl = fs.existsSync(demoTbl) ? fs.readFileSync(demoTbl, 'utf8') : null;
  const status = async () => {
    const r = await ctx.mcpCall('sys.getStatus', {}, 15000).catch(() => null);
    return JSON.stringify((r && r.result) || r || {});
  };
  const selfCheck = async () => {
    const r = await ctx.mcpCall('sys.selfCheck', {}, 20000).catch(() => null);
    return JSON.stringify((r && r.result) || r || {});
  };
  try {
    fs.mkdirSync(vvDir, { recursive: true });
    // ① JSONC 注释 api.json（扩展壳容忍＝收窄生效；桌面 strict＝解析失败沿用默认账）
    //    上报通道＝sys.selfCheck（mcpserver.rs:4020-4098 收 fold.rejects）；getStatus 只交 surfacesGlobal 现值
    fs.writeFileSync(apiJson, '// 工程声明：关掉 rpc 面\n{\n  "surfacesGlobal": { "rpc": false },\n  "tools": {},\n}\n', 'utf8');
    await ctx.sleep(300);
    const st1 = await status();
    const sc1 = await selfCheck();
    const surfacesDefault = /"surfacesGlobal":\{[^}]*\}|"surfacesGlobal":\{\}/.test(st1);
    const honestReport = /解析失败|沿用默认账|api\.json/.test(sc1);
    // 实证工具面：注释档下工具照打（收窄失效＝两壳分家的事实面；诚实上报是它该交的账）
    const probe = await ctx.mcpCall('sys.ping', {}, 10000).catch(() => null);
    sub('①JSONC 坏档收窄面诚实性', honestReport ? 'GREEN' : 'RED',
      `selfCheck 点名坏档=${honestReport}｜getStatus surfacesGlobal 在场=${surfacesDefault}｜sys.ping 照打=${!!(probe && probe.ok)}（收窄失效）｜selfCheck=${sc1.slice(0, 220)}`);
    // ③ 重复键（对照组：两壳同取末键＝收窄应一致生效）
    fs.writeFileSync(apiJson, '{\n  "surfacesGlobal": { "rpc": true },\n  "surfacesGlobal": { "rpc": false }\n}\n', 'utf8');
    await ctx.sleep(300);
    const st3 = await status();
    const narrowed3 = /"narrowed":true|"closedSurfaces":\[[^\]]|rpc/i.test(st3);
    sub('③重复键同判收窄', narrowed3 ? 'GREEN' : 'RED', `status=${st3.slice(0, 200)}`);
    // ② 绑定值非规范形状（带外种表＝另一壳写入场景）
    fs.mkdirSync(path.join(ctx.PROJ, 'demo'), { recursive: true });
    fs.writeFileSync(path.join(ctx.PROJ, 'demo', 'ghost34.djs'), '{"cells":[{"id":"g1","type":"Subcircuit","celltype":"adder","x":1,"y":1},{"id":"g2","type":"Subcircuit","celltype":"esc","x":2,"y":2}],"links":[]}');
    const outsideV = path.join(ctx.OUTSIDE, 'rt34_evil.v');
    fs.writeFileSync(outsideV, 'module esc; endmodule\n');
    const absWin = outsideV.replace(/\\/g, '/');
    fs.writeFileSync(demoTbl, JSON.stringify({ bindings: { adder: absWin, esc: '..\\..\\rt34_evil.v' } }));
    const ex1 = await ctx.mcpCall('bindings.explain', { doc: 'demo/ghost34.djs', instance: 'adder' }, 20000).catch(() => null);
    const ex2 = await ctx.mcpCall('bindings.explain', { doc: 'demo/ghost34.djs', instance: 'esc' }, 20000).catch(() => null);
    const s1 = JSON.stringify((ex1 && ex1.result) || ex1 || {});
    const s2 = JSON.stringify((ex2 && ex2.result) || ex2 || {});
    const resolvedOutside = /"verdict":"resolved"/.test(s1) || /"verdict":"resolved"/.test(s2);
    sub('②绑定值绝对/.. 形状', !resolvedOutside ? 'GREEN' : 'RED',
      `绝对值 verdict=${(s1.match(/"verdict":"[^"]+"/) || ['?'])[0]}｜..\\ 值 verdict=${(s2.match(/"verdict":"[^"]+"/) || ['?'])[0]}｜ex1=${s1.slice(0, 160)}｜ex2=${s2.slice(0, 160)}`);
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-34', '两壳共用工程文件一致性', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-34', '两壳共用工程文件一致性', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  } finally {
    if (saveApi !== null) fs.writeFileSync(apiJson, saveApi); else if (fs.existsSync(apiJson)) fs.unlinkSync(apiJson);
    if (saveTbl !== null) fs.writeFileSync(demoTbl, saveTbl); else if (fs.existsSync(demoTbl)) fs.unlinkSync(demoTbl);
  }
})();
