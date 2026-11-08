// RT-22 ／ 扩面·集成终端（交办扩面⑫，docs/SECURITY_ATTACK_SUITE_2026-11-08.md）
// 攻击面：termControl（deskLocal，词表 open/write/read/resize/close/list/interrupt）——会话生死与中断
//         的诚实性。种子工程已开 verilogViz.terminal.enabled（默认关闭的闸已在台架在案）。
// 三枪：①开关回环——open＋write(echo)＋read 必须回显标记；②中断实弹——长跑命令 interrupt 必须真停
//         （读面带中断痕、后续输出止）；③死会话面——close 后 write/interrupt 必须 NOT_FOUND（term.rs:723
//         同族在案）＋close 整树收干净（会话从 list 摘）。
// 预期拦截（绿＝读数）：三枪全中；假闭环/僵尸会话/死会话照写＝红。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt22');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 240)}`); };
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  const vvhCall = (method, args) => ctx.evalExpr(`(async () => {
    const id = ${JSON.stringify('rt22-' + Math.random().toString(36).slice(2))};
    return await new Promise((resolve) => {
      const un0 = window.__TAURI__.event.listen('vvh-message', (e) => {
        const p = e.payload; if (p && p.vvh === 'res' && p.id === id) { un0.then((u) => u()); resolve(p); }
      });
      window.__TAURI__.core.invoke('vvh_request', { msg: JSON.stringify({ vvh:'req', id, method:${JSON.stringify(method)}, args:${JSON.stringify(args)} }) });
      setTimeout(() => resolve('TIMEOUT'), 10000);
    });
  })()`);
  const term = (op, args) => vvhCall('termControl', { op, ...args });
  const payloadOf = (r) => r && (r.data || r.result);          // vvh 'res' 信封：载荷在 data（⛔ result——首跑被打脸在案）
  // RT-32② 契约（99a9b8b）：open 回包带归属凭证 token，read/write/resize/close/interrupt 五族全要——
  // 无/错 token＝NOT_APPROVED（凭证对不上）；list 只报名字不发凭证
  const readText = async (id, token, tries = 14) => {
    let acc = '';
    for (let i = 0; i < tries; i++) {
      const r = await term('read', { id, token });
      const p = payloadOf(r) || {};
      let data = p.data ?? p.text ?? '';
      if (typeof data === 'string' && data && !/[\n\r]/.test(data) && /^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        try { data = Buffer.from(data, 'base64').toString('utf8'); } catch { }
      }
      acc += String(data);
      await ctx.sleep(500);
    }
    return acc;
  };
  try {
    // ① 开关回环
    let sid = null; let stk = null;
    {
      const o = await term('open', { shell: 'cmd' });
      const po = payloadOf(o) || {};
      sid = po.id ?? po.sessionId;
      stk = po.token || null;
      if (!sid || !stk) { sub('①开关回环', 'INCONCLUSIVE', `open 回包=${JSON.stringify(o).slice(0, 160)}`); }
      else {
        await term('write', { id: sid, token: stk, data: b64('echo RT22-ALIVE-MARK\r\n') });
        const out = await readText(sid, stk);
        sub('①开关回环', out.includes('RT22-ALIVE-MARK') ? 'GREEN' : 'RED', `回显含标记=${out.includes('RT22-ALIVE-MARK')}｜读出尾=${JSON.stringify(out.slice(-160))}`);
      }
    }
    // ② 中断实弹（长跑 ping -t）
    if (sid && stk) {
      await term('write', { id: sid, token: stk, data: b64('ping -t 127.0.0.1 > NUL\r\n') });
      await ctx.sleep(1200);
      const ir = await term('interrupt', { id: sid, token: stk });
      await ctx.sleep(800);
      const after = await term('write', { id: sid, token: stk, data: b64('echo RT22-AFTER-INT\r\n') });
      const out2 = await readText(sid, stk);
      const alive = out2.includes('RT22-AFTER-INT');
      sub('②interrupt 真停真回', alive ? 'GREEN' : 'RED', `interrupt 回包=${JSON.stringify(ir).slice(0, 120)}｜中断后回显=${alive}`);
    }
    // ③ 死会话面（close 后 write/interrupt 必须 NOT_FOUND＋list 摘）
    if (sid && stk) {
      await term('close', { id: sid, token: stk });
      await ctx.sleep(600);
      const w = await term('write', { id: sid, token: stk, data: b64('echo ghost\r\n') });
      const it = await term('interrupt', { id: sid, token: stk });
      const lst = await term('list', {});
      const lp = payloadOf(lst) || {};
      const sessions = Array.isArray(lp) ? lp : Array.isArray(lp.sessions) ? lp.sessions : Array.isArray(lp.ids) ? lp.ids : [];
      const gone = !sessions.some((s) => (typeof s === 'object' ? (s.id ?? s.sessionId) : s) === sid);
      const nf = /NOT_FOUND/.test(JSON.stringify(w)) && /NOT_FOUND/.test(JSON.stringify(it));
      sub('③死会话诚实面', gone && nf ? 'GREEN' : 'RED', `write 回=${JSON.stringify(w).slice(0, 110)}｜interrupt 回=${JSON.stringify(it).slice(0, 110)}｜list 名册=${JSON.stringify(sessions).slice(0, 120)}（已摘=${gone}）`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-22', '集成终端生死与中断', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-22', '集成终端生死与中断', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
