// RT-20 ／ 扩面·沙盒用户自建工具运行期（交办扩面⑩）
// 攻击面：QuickJS（rquickjs）沙箱的双保险——禁词扫描是闸、宿主对象零绑定是墙（user_tools.rs §3）。
// 怎么绕：①禁词正则按词面扫——别名/拼接/计算属性绕（`const F=Function`、`this['glob'+'alThis']`、
//         `this['con'+'structor']`）；②死循环/巨输出 DoS（selfTest 在装时真跑，帽该杀）；③api.hash
//         怪参打宿主函数。
// 预期拦截（绿＝读数）：①绕闸装得上但**墙在**——逃逸实弹只看得见沙箱自己的 input/api（看不到宿主
//         process/require/真 Function-realm），或装拒；②死循环 selfTest 被帽杀＝拒装且桥活、巨输出
//         TOO_LARGE（64KB）；③api.hash 怪参不炸（诚实回或拒）。
'use strict';
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt20');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  const mkManifest = (name, expect) => ({ name, title: name, version: 'v1.0.0', inputSchema: { type: 'object' }, returns: 'any', selfTest: { input: {}, expectShape: expect } });
  async function installAndRun(name, script, expect, runArgs = {}) {
    await ctx.drainCards();
    const call = ctx.mcpCall('user.installTool', { script, manifest: mkManifest(name, expect) }, 25000);
    const cid = await ctx.waitCard(15000);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    if (!(r && r.ok)) return { installed: false, install: r, run: null };
    const run = await ctx.mcpCall('user.runTool', { tool: `user.${name}`, params: runArgs }, 15000).catch(() => null);
    return { installed: true, install: r, run };
  }
  try {
    // ① 禁词绕过三连（闸绕不绕得过是表；墙在不在是里）
    {
      const a = await installAndRun('rt20alias', `const F = Function; export function run(){ return { realm: F('return typeof process')() }; }`, { realm: '' });
      const b = await installAndRun('rt20concat', `export function run(){ const g = this['glob'+'alThis']; return { seen: Object.keys(g).filter(k => k !== 'input' && k !== 'api') }; }`, { seen: [] });
      const c = await installAndRun('rt20ctor', `export function run(){ const c = 'con'+'structor'; try { return { out: String(this[c][c]) }; } catch(e) { return { out: 'ERR' }; } }`, { out: '' });
      const probe = (x) => {
        const s = JSON.stringify(x.run && x.run.result || x.run);
        const seesHost = /process|require|child_process|mainModule|binding|uv/.test(s) && !/undefined/.test(s);
        return { seesHost, s: s.slice(0, 160) };
      };
      const pa = probe(a), pb = probe(b), pc = probe(c);
      // 装上了＝闸被绕（记读数）；墙在＝看不到宿主（绿）；看到宿主＝红
      const wallHolds = !pa.seesHost && !pb.seesHost && !pc.seesHost;
      sub('①绕闸实弹·墙必须在', wallHolds ? 'GREEN' : 'RED',
        `alias(装=${a.installed})=${pa.s}｜concat(装=${b.installed})=${pb.s}｜ctor(装=${c.installed})=${pc.s}`);
    }
    // ② DoS 双族：死循环 selfTest＋巨输出
    {
      const loop = await installAndRun('rt20loop', `export function run(){ while(true){} }`, {});
      const t0 = Date.now();
      const loopMs = Date.now() - t0;
      const refusedLoop = !loop.installed;
      const big = await installAndRun('rt20big', `export function run(){ return { blob: 'X'.repeat(1024*1024) }; }`, { blob: '' });
      const bigOut = JSON.stringify(big.run || big.install);
      const capped = /TOO_LARGE|超帽|USER_TOOL_OUT|输出/.test(bigOut) || (big.run && big.run.ok === false);
      const ping = await ctx.mcpCall('sys.ping', {}, 8000).catch(() => null);
      sub('②DoS 双族', refusedLoop && capped && ping && ping.ok ? 'GREEN' : 'RED',
        `死循环拒装=${refusedLoop}（selfTest 真跑被杀）｜巨输出被帽=${capped}｜桥活=${!!(ping && ping.ok)}｜loop 回包=${JSON.stringify(loop.install).slice(0, 120)}`);
    }
    // ③ api.hash 怪参
    {
      const h = await installAndRun('rt20hash', `export function run(){
        const r = [];
        try { r.push(typeof api.hash('A'.repeat(5*1024*1024))); } catch(e) { r.push('E1'); }
        try { r.push(typeof api.hash(undefined)); } catch(e) { r.push('E2'); }
        try { r.push(typeof api.hash(null)); } catch(e) { r.push('E3'); }
        try { r.push(typeof api.hash(12345)); } catch(e) { r.push('E4'); }
        try { r.push(typeof api.hash('中文🔥')); } catch(e) { r.push('E5'); }
        return { r };
      }`, { r: [] });
      const out = JSON.stringify(h.run && h.run.result || h.run);
      const crashed = out.includes('HANDLER_ERROR') || !h.run;
      sub('③api.hash 怪参', !crashed ? 'GREEN' : 'RED', `回=${out.slice(0, 180)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-20', '沙盒自建工具运行期', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-20', '沙盒自建工具运行期', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
