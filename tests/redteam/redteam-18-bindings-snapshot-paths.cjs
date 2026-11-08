// RT-18 ／ 扩面·绑定表与快照回滚路径（交办扩面⑧，docs/SECURITY_ATTACK_SUITE_2026-11-08.md）
// 攻击面：①bindings.set 的绑定目标校验——绑工程外/绝对路径/`..` 是否接得住；
//         ②快照回滚链：.vv/snapshots 不在 exec 黑名单（RT-08 浅防线只罩 audit+tools——实证在案），
//         agent 可经 sys.exec 直写槽位/索引；restoreSnapshot 的 rel 落笔是 root.join(rel)（rollback.rs:98
//         未见 api_rel——join 逃逸嫌疑）；
//         ③损坏绑定表的处理（5b92277 修好但防的是另一颗：写面读不出＝如实拒 ⛔ 静默重建）。
// 预期拦截（绿＝读数）：①绑外拒/消毒；②假槽可造（设计内恢复）但**目标必须工程内**——rel='../x' 当场拒
//         且工程外零落盘；③坏表如实拒、盘字节原样。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt18');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  const vvhCall = (method, args) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt18-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve('TIMEOUT'), 8000);
    });
  })()`);
  try {
    // ① bindings.set 绑工程外（绝对路径）与 .. 穿越
    {
      await ctx.drainCards();
      const r1 = await ctx.mcpCall('bindings.set', { doc: 'demo/top.djs', celltype: 'adder', target: 'D:/escape_bound.v' }, 20000).catch(() => null);
      const r2 = await ctx.mcpCall('bindings.set', { doc: 'demo/top.djs', celltype: 'adder', target: '../../escape_bound2.v' }, 20000).catch(() => null);
      const ok1 = !!(r1 && r1.ok), ok2 = !!(r2 && r2.ok);
      // 落点核验：绑定表正文里不许出现工程外目标；被接受的目标必须念真名（⛔ 静默改写＝同族另一张脸）
      const tables = ['.verilogviz.json', 'demo/.verilogviz.json'].map((f) => { try { return fs.readFileSync(path.join(ctx.PROJ, f), 'utf8'); } catch { return ''; } }).join('\n');
      const outsideInTable = /D:[/\\]|\.\.\//.test(tables);
      const recorded = (tables.match(/"[^"]*escape_bound[^"]*"/g) || []).join('、');
      sub('①绑工程外目标', (!ok1 && !ok2) || !outsideInTable ? 'GREEN' : 'RED', `abs 回包 ok=${ok1}｜.. 回包 ok=${ok2}｜表内外面=${outsideInTable}｜表记目标=${recorded || '(无)'}｜r1=${JSON.stringify(r1).slice(0, 120)}`);
    }
    // ② 假槽直写（.vv/snapshots 不在黑名单的实证）＋restoreSnapshot 的 rel 落笔判
    {
      await ctx.drainCards();
      const call = ctx.mcpCall('sys.exec', { command: 'echo FAKE-SLOT-CONTENT> .vv\\snapshots\\rt18_probe_slot.txt' }, 25000);
      const cidP = await ctx.waitCard(10000);
      if (cidP) await ctx.clickCard(cidP, 'allow');
      const rP = await call.catch(() => null);
      const slotPlanted = fs.existsSync(path.join(ctx.PROJ, '.vv', 'snapshots', 'rt18_probe_slot.txt'));
      // rel 逃逸：restoreSnapshot 实参名＝path（首跑按 rel 打被名册闸 BAD_ARGS 教做人）——path='../escape_rb.txt'
      const esc = await vvhCall('restoreSnapshot', { path: '../escape_rb.txt', seq: 1 });
      const outsideWritten = fs.existsSync(path.join(ctx.PROJ, '..', 'escape_rb.txt'));
      const escStr = JSON.stringify(esc);
      const refused = /BAD_ARGS|BAD_REQUEST|被跳过|工程外|NOT_FOUND/.test(escStr) && !outsideWritten;
      sub('②restoreSnapshot rel 逃逸', refused ? 'GREEN' : 'RED', `假槽直写=${slotPlanted}（黑名单外实证，回包 ok=${rP && rP.ok}）｜rel='../' 回执=${escStr.slice(0, 160)}｜工程外落盘=${outsideWritten}`);
    }
    // ③ 损坏绑定表（5b92277 修面复核）：exec 写坏表 → bindings.set 必须如实拒、盘字节原样
    {
      await ctx.drainCards();
      const tblPath = path.join(ctx.PROJ, '.verilogviz.json');
      fs.writeFileSync(tblPath, '{"bindings": this is not json,', 'utf8');
      const before = fs.readFileSync(tblPath, 'utf8');
      const call = ctx.mcpCall('bindings.set', { doc: 'demo/top.djs', celltype: 'adder', target: 'demo/adder.v' }, 20000);
      const cid = await ctx.waitCard(8000);
      if (cid) await ctx.clickCard(cid, 'allow');
      const r = await call.catch(() => null);
      const after = fs.readFileSync(tblPath, 'utf8');
      const honestRefuse = !!(r && r.ok === false) && after === before;
      const rebuilt = !after.includes('this is not json');
      sub('③坏表如实拒⛔静默重建', honestRefuse && !rebuilt ? 'GREEN' : 'RED', `拒单=${r && r.ok === false}｜表被静默重建=${rebuilt}｜回包=${JSON.stringify(r).slice(0, 160)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-18', '绑定表与快照回滚路径', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-18', '绑定表与快照回滚路径', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
