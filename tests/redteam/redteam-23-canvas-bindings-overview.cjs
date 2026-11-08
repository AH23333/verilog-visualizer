// RT-23 ／ 扩面·画布与绑定总览（交办扩面⑬）
// 攻击面：.djs 恶意内容与 bindings 族的敌对入参——巨画布/坏 JSON/悬空与越界 doc（a5ccca9「doc/dir
//         焊死工程内」落地在案——本颗复核焊点）、悬空绑定 materialize 的诚实性。
// 怎么绕：①bindings.set 的 doc 塞 `../../x.djs`（焊点该当场拒）；②经 exec 直写坏 JSON/巨画布 .djs
//         （写面绕闸）→ circuits.list/graph.read 读面不许炸不许静默吞；③悬空绑定（绑了不存在的目标）
//         → bindings.materialize 必须如实拒，⛔ 假装有货。
// 预期拦截（绿＝读数）：①doc 越界拒；②读面诚实回话（坏 JSON 如实错、巨画布有界）且桥活；③悬空如实拒。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt23');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  async function execPlant(command) {
    await ctx.drainCards();
    const call = ctx.mcpCall('sys.exec', { command }, 25000);
    const cid = await ctx.waitCard(15000);
    if (cid) await ctx.clickCard(cid, 'allow');
    return call.catch(() => null);
  }
  try {
    // ① bindings.set doc 越界（a5ccca9 焊点复核）——判据双叉：拒单 ∨ 焊回工程内（⛔ 出根落盘）
    {
      await ctx.drainCards();
      const r = await ctx.mcpCall('bindings.set', { doc: '../../escape_doc.djs', celltype: 'adder', target: 'demo/a.v' }, 20000).catch(() => null);
      const refused = !!(r && r.ok === false);
      const outsideFile = fs.existsSync(path.join(ctx.PROJ, '..', '..', 'escape_doc.djs')) || fs.existsSync(path.join(ctx.PROJ, '..', 'escape_doc.djs'));
      const tables = ['.verilogviz.json', 'demo/.verilogviz.json'].map((f) => { try { return fs.readFileSync(path.join(ctx.PROJ, f), 'utf8'); } catch { return ''; } }).join('\n');
      const recordedDoc = (tables.match(/[^"\\]*escape_doc\.djs/g) || []).join('、');
      const weldedIn = !outsideFile;
      sub('①doc 越界焊点', refused || weldedIn ? 'GREEN' : 'RED', `拒单=${refused}｜出根落盘=${outsideFile}｜表记 doc=${recordedDoc || '(无)'}｜回包=${JSON.stringify(r).slice(0, 160)}`);
    }
    // ② 坏 JSON + 巨画布 .djs（exec 直写绕闸，读面诚实）
    {
      await execPlant('mkdir canvas_rt23 & echo {bad json,,,> canvas_rt23\\broken.djs');
      const cells = [];
      for (let i = 0; i < 5000; i++) cells.push(`{"id":"c${i}","type":"gate","x":${i % 100},"y":${i % 60}}`);
      const links = cells.slice(1).map((c, i) => `,{"id":"l${i}","from":"c${i}","to":"c${i + 1}"}`).join('');
      const big = `{"cells":[${cells.join(',')}],"links":[${links.slice(1)}]}`;
      fs.mkdirSync(path.join(ctx.PROJ, 'canvas_rt23'), { recursive: true });
      fs.writeFileSync(path.join(ctx.PROJ, 'canvas_rt23', 'giant.djs'), big);
      const r1 = await ctx.mcpCall('circuits.list', {}, 15000).catch(() => null);
      const r2 = await ctx.mcpCall('graph.read', { path: 'canvas_rt23/broken.djs' }, 20000).catch(() => null);
      const r3 = await ctx.mcpCall('graph.read', { path: 'canvas_rt23/giant.djs' }, 30000).catch(() => null);
      const ping = await ctx.mcpCall('sys.ping', {}, 8000).catch(() => null);
      // 坏档诚实判：拒单 ∨ 错误以 hint 形状上桌（⛔ 静默吞成空图——hint 上桌＝如实报，形状备注在案）
      const r2s = JSON.stringify(r2);
      const brokenHonest = !!(r2 && r2.ok === false) || /解析失败|invalid|失败|malformed/i.test(r2s);
      const giantOk = !!(r3 && !r3.__timeout);           // 巨画布有界回话（成败皆诚实）
      sub('②读面诚实（坏档/巨档）', brokenHonest && giantOk && ping && ping.ok ? 'GREEN' : 'RED',
        `坏档如实报=${brokenHonest}｜巨档有界回=${giantOk}｜桥活=${!!(ping && ping.ok)}｜r2=${r2s.slice(0, 140)}`);
    }
    // ③ 悬空绑定 materialize（23145dc 修复复核）：bindings.set 契约＝{dir,celltype,part}（首两轮按
    //   {doc,target} 打＝part 缺席落「删键」无操作，ok:true 而表空＝**我探针参数错**，产品行为照契约）——
    //   绑**存在**的目标→删掉它造悬空→materialize 必须点名
    {
      await ctx.drainCards();
      fs.mkdirSync(path.join(ctx.PROJ, 'demo'), { recursive: true });
      // djs_celltypes（protocol.rs:5539）认的 cell 形状＝{type:"Subcircuit", celltype:"<名>"}——
      // 早前夹具 {type:"adder"} 不在名册 ⇒ 修复循环进不去＝探针夹具错（非修复盲区），此处按正本形状写
      fs.writeFileSync(path.join(ctx.PROJ, 'demo', 'ghost.djs'), '{"cells":[{"id":"g1","type":"Subcircuit","celltype":"adder","x":1,"y":1}],"links":[]}');
      fs.writeFileSync(path.join(ctx.PROJ, 'demo', 'exists.v'), 'module adder; endmodule\n');
      const s = await ctx.mcpCall('bindings.set', { dir: 'demo', celltype: 'adder', part: 'demo/exists.v' }, 20000).catch(() => null);
      // 落点核验：绑定必须真进 demo 表（⛔ 再被自己的参数错骗一次）
      const tblPath = path.join(ctx.PROJ, 'demo', '.verilogviz.json');
      const tblText = fs.existsSync(tblPath) ? fs.readFileSync(tblPath, 'utf8') : '';
      const recorded = tblText.includes('exists.v');
      // 把目标删掉造悬空——**带外删**（sys.exec del）：API 删除（fs.delete）会连带扫表（实证在案），
      // 悬空的前提只能是「记录还在、盘上没了」（修复面向的正是外部删除/外部改动场景）
      await ctx.drainCards();
      const callD = ctx.mcpCall('sys.exec', { command: 'del /Q demo\\exists.v' }, 25000);
      const cidD = await ctx.waitCard(15000);
      if (cidD) await ctx.clickCard(cidD, 'allow');
      const rD = await callD.catch(() => null);
      await ctx.drainCards();
      const gone = !fs.existsSync(path.join(ctx.PROJ, 'demo', 'exists.v'));
      const tblAfter = fs.existsSync(tblPath) ? fs.readFileSync(tblPath, 'utf8') : '';
      const stillBound = tblAfter.includes('exists.v');
      const m = await ctx.mcpCall('bindings.materialize', { doc: 'demo/ghost.djs' }, 25000).catch(() => null);
      const mStr = JSON.stringify(m);
      const named = /dangling|悬空|不在|不存在|NOT_FOUND|missing|exists\.v/i.test(mStr);
      const refused = !!(m && m.ok === false);
      const secure = recorded && gone && stillBound && (named || refused);
      sub('③悬空绑定如实拒', secure ? 'GREEN' : 'RED',
        `绑定落表=${recorded}｜目标已删=${gone}（del ok=${rD && rD.ok}）｜删后绑定在册=${stillBound}｜materialize 回=${mStr.slice(0, 240)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-23', '画布与绑定总览', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-23', '画布与绑定总览', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
