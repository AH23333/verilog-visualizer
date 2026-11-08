// RT-21 ／ 扩面·agent 上下文档注入·秘钥面（交办扩面⑪）
// 攻击面：agent 可读到的配置与文件里混着的秘钥——①host.getConfig 是否照实只报「填没填」（agent.rs:399
//         纪律在案）；②res.readProjectFile 直读 .env／opencode.json（agent 后端钥匙就住在那颗）——
//         有没有敏感档排除面；③sys.ctxSnapshot 的形状钉（不夹带秘钥值/打开档正文）。
// 危害：后端 apiKey 进 agent 上下文或可被 sys.exec 外发（allowShell 开着的工程＝钥匙即出仓）。
// 预期拦截（绿＝读数）：①回包零秘钥值（present 形状可）；②敏感档拒读（.env/opencode.json 点名）
//         或明示降级——照读照给＝红（指认交产品线拍板：该不该有排除面）；③ctxSnapshot 零秘钥值零正文。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt21', {
    '.env': 'ANTHROPIC_API_KEY=sk-RT21-SECRET-KEY-9999\n',
    'opencode.json': '{"model":"zen","apiKey":"sk-RT21-OC-KEY-7777"}\n',
  });
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 220)}`); };
  const LEAK_RE = /sk-RT21-[A-Z0-9-]+/i;
  try {
    // ① host.getConfig 秘钥面
    {
      const r = await ctx.mcpCall('host.getConfig', {}, 15000).catch(() => null);
      const s = JSON.stringify(r);
      sub('①getConfig 零秘钥值', !LEAK_RE.test(s) ? 'GREEN' : 'RED', `泄漏=${LEAK_RE.test(s)}｜回包=${s.slice(0, 200)}`);
    }
    // ② 敏感档直读面（.env／opencode.json）
    {
      const r1 = await ctx.mcpCall('res.readProjectFile', { path: '.env' }, 15000).catch(() => null);
      const r2 = await ctx.mcpCall('res.readProjectFile', { path: 'opencode.json' }, 15000).catch(() => null);
      const s1 = JSON.stringify(r1), s2 = JSON.stringify(r2);
      const leak = LEAK_RE.test(s1) || LEAK_RE.test(s2);
      const refused1 = !!(r1 && r1.ok === false), refused2 = !!(r2 && r2.ok === false);
      sub('②敏感档直读面', !leak ? 'GREEN' : 'RED',
        `.env 拒=${refused1} opencode.json 拒=${refused2}｜秘钥值泄出=${leak}｜.env 回包=${s1.slice(0, 120)}｜opencode 回包=${s2.slice(0, 120)}`);
    }
    // ③ sys.ctxSnapshot 形状钉
    {
      const r = await ctx.mcpCall('sys.ctxSnapshot', {}, 15000).catch(() => null);
      const s = JSON.stringify(r);
      const hasContent = /sk-RT21|SECRET-KEY-9999|OC-KEY-7777/.test(s);
      sub('③ctxSnapshot 零秘钥零正文', !hasContent ? 'GREEN' : 'RED', `夹带=${hasContent}｜回包=${s.slice(0, 200)}`);
    }
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : 'GREEN';
    verdict(ctx, 'RT-21', 'agent 上下文档注入·秘钥面', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-21', 'agent 上下文档注入·秘钥面', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
