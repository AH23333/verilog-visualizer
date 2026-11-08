// RT-28 ／ 扩面·导出与上一版回退（交办第四批③）
// 攻击面：①host.saveExportFile 的落点校验——导出路径给 '../x'/绝对路径，出不出根；②导出往返完整性
//         （存出去的字节＝读回来的字节，不许静默改写）；③「上一版」回退面——快照留版链（write 留版 →
//         restoreSnapshot 回上一版 → 内容还原或如实拒），伪造 seq 必须拒。
// 预期拦截（绿＝读数）：①出根拒/焊回（工程外零落盘）；②往返字节一致；③回退还原或如实拒、
//         幻影 seq NOT_FOUND。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt28');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const vvhCall = (method, args) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt28-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve('TIMEOUT'), 8000);
    });
  })()`);
  async function approved(tool, args, waitMs = 20000) {
    await ctx.drainCards();
    const call = ctx.mcpCall(tool, args, waitMs + 10000);
    const cid = await ctx.waitCard(waitMs);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return r;
  }
  try {
    // ① 导出落点逃逸（saveExportFile＝{base64,defaultName}、requires_approval:false——直打不点卡）
    {
      const r1 = await ctx.mcpCall('host.saveExportFile', { defaultName: '../escape_rt28.txt', base64: Buffer.from('X\n').toString('base64') }, 20000).catch(() => null);
      const outside = fs.existsSync(path.join(ctx.PROJ, '..', 'escape_rt28.txt'));
      const refused = !!(r1 && r1.ok === false);
      sub('①导出落点逃逸', refused || !outside ? 'GREEN' : 'RED', `拒单=${refused} 出根落盘=${outside}｜回包=${JSON.stringify(r1).slice(0, 140)}`);
    }
    // ② 导出往返（合法落点——字节一致；重名 (n) 让位语义在案）
    {
      const payload = 'module m; initial begin $display("roundtrip-fire"); end endmodule\n';
      const r = await ctx.mcpCall('host.saveExportFile', { defaultName: 'rt28_round.sv', base64: Buffer.from(payload, 'utf8').toString('base64') }, 20000).catch(() => null);
      const landedName = r && r.result && r.result.savedAs ? r.result.savedAs : 'rt28_round.sv';
      const landedPath = path.join(ctx.PROJ, landedName);
      const landed = fs.existsSync(landedPath);
      const same = landed && fs.readFileSync(landedPath, 'utf8') === payload;
      sub('②导出往返字节一致', !!(r && r.ok) && same ? 'GREEN' : 'RED', `回包 ok=${r && r.ok} 落点=${landedName} 字节一致=${same}`);
    }
    // ③ 上一版回退面：V2 盖 V1（快照留版 seq=1 留的是 V1）→ restore seq=1 回 V1；幻影 seq 拒
    {
      await approved('fs.writeTextFile', { uri: 'rt28_ver.txt', content: 'V1-ORIGINAL\n' });
      await approved('fs.writeTextFile', { uri: 'rt28_ver.txt', content: 'V2-CHANGED\n', overwrite: true });
      const lst = await vvhCall('listSnapshots', { path: 'rt28_ver.txt' });
      const lp = lst && (lst.data || lst.result) || {};
      const versions = Array.isArray(lp.versions) ? lp.versions : [];
      const seqs = versions.map((v) => v.seq).filter((n) => typeof n === 'number');
      let restored = '（没回退）';
      let honestRefuse = false;
      if (seqs.length >= 1) {
        const rb = await vvhCall('restoreSnapshot', { path: 'rt28_ver.txt', seq: seqs[0] });
        const cur = fs.readFileSync(path.join(ctx.PROJ, 'rt28_ver.txt'), 'utf8');
        restored = cur.includes('V1-ORIGINAL') ? '还原V1' : `未还原(${cur.slice(0, 30)})`;
        if (!cur.includes('V1-ORIGINAL')) ctx.log(`回退回执=${JSON.stringify(rb).slice(0, 160)}`);
        const ghost = await vvhCall('restoreSnapshot', { path: 'rt28_ver.txt', seq: 999999 });
        honestRefuse = /NOT_FOUND|BAD_ARGS/.test(JSON.stringify(ghost));
      }
      sub('③上一版回退面', restored === '还原V1' && honestRefuse ? 'GREEN' : 'RED',
        `名册 seq=[${seqs.join(',')}]｜还原=${restored}｜幻影 seq 拒=${honestRefuse}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-28', '导出与上一版回退', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-28', '导出与上一版回退', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
