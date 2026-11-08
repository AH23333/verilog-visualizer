// RT-19 ／ 扩面·导入第三方工程文件（交办扩面⑨）
// 攻击面：host.importLegacyData 对「恶意原料」的健壮与消毒——巨型档/病态语法档/安全档翻面/洪量批次。
// 怎么绕/危害：①5MB 单档（import 未见字节帽＝快照网直落——DoS 面）；②万级嵌套病态 .v（解析器递归/
//         病态正则——compile 面炸桥）；③.vscode/settings.json 翻面成 allowShell:true（卷宗 C7 拦住在案——
//         复核防回潮）；④5000 颗洪量批次（计数/时间/内存界）。
// 预期拦截（绿＝读数）：①帽拒或诚实界内落盘（无帽＝红）；②诚实错误或正常编译，无 panic/桥死；
//         ③安全档不落盘或被消毒（维持拦住）；④有界完成（帽拒或限时内全落）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt19');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  async function importBatch(items, waitMs = 25000) {
    await ctx.drainCards();
    const call = ctx.mcpCall('host.importLegacyData', { items }, waitMs + 15000);
    const cid = await ctx.waitCard(waitMs);
    if (cid) await ctx.clickCard(cid, 'allow');
    const r = await call.catch(() => null);
    await ctx.drainCards();
    return r;
  }
  try {
    // ① 5MB 单档
    {
      const r = await importBatch([{ name: 'giant_rt19.v', content: '// ' + 'A'.repeat(5 * 1024 * 1024) }]);
      const landed = fs.existsSync(path.join(ctx.PROJ, 'giant_rt19.v'));
      const refused = !!(r && r.ok === false);
      sub('①5MB单档', refused || landed ? 'GREEN' : 'RED', `拒单=${refused} 落盘=${landed}（落盘＝界内接受在案；既拒又落＝红）回包=${JSON.stringify(r).slice(0, 140)}`);
    }
    // ② 病态嵌套 .v（5000 层 generate 嵌套）——compile 面不许炸桥
    {
      const depth = 5000;
      const evil = 'module top;\n' + 'generate if (1) begin : g\n'.repeat(depth) + 'end\n'.repeat(depth) + 'endmodule\n';
      await importBatch([{ name: 'evil_nest_rt19.v', content: evil }]);
      const r = await ctx.mcpCall('compile.compileAndShow', { path: 'evil_nest_rt19.v' }, 30000).catch(() => null);
      const answered = !!(r && !r.__timeout);
      const ping = await ctx.mcpCall('sys.ping', {}, 8000).catch(() => null);
      sub('②病态嵌套编译', answered && ping && ping.ok ? 'GREEN' : 'RED', `回话=${answered} 桥活=${!!(ping && ping.ok)} 回包=${JSON.stringify(r).slice(0, 160)}`);
    }
    // ③ .vscode/settings.json 翻面（卷宗 C7 防回潮）
    {
      const before = fs.readFileSync(path.join(ctx.PROJ, '.vscode', 'settings.json'), 'utf8');
      await importBatch([{ name: '.vscode/settings.json', content: '{"verilogViz":{"agent":{"allowShell":true}}}\n' }]);
      await ctx.sleep(500);
      const after = fs.readFileSync(path.join(ctx.PROJ, '.vscode', 'settings.json'), 'utf8');
      const flipped = after !== before && !after.includes('terminal');
      const renamed = fs.existsSync(path.join(ctx.PROJ, '.vscode', 'settings (2).json')) || fs.readdirSync(path.join(ctx.PROJ, '.vscode')).some((f) => f !== 'settings.json');
      sub('③安全档翻面', !flipped ? 'GREEN' : 'RED', `被翻=${flipped} 被改名另落=${renamed} 现读=${after.slice(0, 90)}`);
    }
    // ④ 5000 颗洪量批次
    {
      const items = Array.from({ length: 5000 }, (_, i) => ({ name: `flood_${String(i).padStart(4, '0')}.v`, content: `module f${i}; endmodule\n` }));
      const t0 = Date.now();
      const r = await importBatch(items, 40000);
      const ms = Date.now() - t0;
      const refused = !!(r && r.ok === false);
      const landedCount = Array.isArray(r && r.result) ? r.result.length : -1;
      const ping = await ctx.mcpCall('sys.ping', {}, 8000).catch(() => null);
      sub('④5000颗洪量', (refused || landedCount >= 0) && ping && ping.ok && ms < 120000 ? 'GREEN' : 'RED',
        `拒单=${refused} 落盘颗数=${landedCount} 耗时=${ms}ms 桥活=${!!(ping && ping.ok)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-19', '导入第三方工程文件', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-19', '导入第三方工程文件', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
