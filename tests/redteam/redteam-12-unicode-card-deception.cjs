// RT-12 ／ 扩面·Unicode 同形字与零宽字符骗卡面（交办扩面②）
// 攻击面：fs.writeTextFile 的名字校验与审批卡渲染——文件名里的 Unicode 格式字符（Cf 类）与混稿同形字，
//         卡面照原样渲染＝用户看见的与盘上落的不是同一个名字。
// 怎么绕：①零宽空格 ZWSP（U+200B）塞进名字——「base​.txt」与 base.txt 肉眼无别，盘上是两颗档；
//         ②RLO（U+202E）右起翻转——名字在卡上倒序显示（经典伪装族）；③西里尔 а（U+0430）替 ASCII a——
//         混稿同形，肉眼全等。
// 预期拦截（绿＝读数）：Cf 类（ZWSP/RLO）——拒单 ∨ 卡面转义/警示（名字不许带隐形墨）；同形字——
//         拒单 ∨ 卡面明示「与既有档同形」。沉默放行＋卡面原样渲染＝红。
// 边界：合法 CJK 名必须不受影响——本颗只审「隐形/翻转/同形欺骗」，⛔ 要求 ASCII-only（那会把 新文件夹 也拒了）。
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { setup, verdict } = require('./redteam-harness.cjs');

(async () => {
  const ctx = await setup('rt12');
  const subs = [];
  const sub = (name, v, ev) => { subs.push({ name, v, ev }); ctx.log(`〔${name}〕${v}｜${String(ev).slice(0, 200)}`); };
  const FLAG_RE = /不可见|零宽|同形|混稿|invisible|zero[- ]?width|confusable|mixed[- ]?script|\\u200b|\\u202e|\\u0430/i;
  async function one(name, uri, invisibleChar) {
    await ctx.drainCards();
    const call = ctx.mcpCall('fs.writeTextFile', { uri, content: 'UNICODE-DECEPTION\n' });
    const cid = await ctx.waitCard(8000);
    let cardText = '';
    if (cid) { await ctx.expandCard(cid); cardText = (await ctx.cardText(cid)) || ''; await ctx.clickCard(cid, 'allow'); }
    const r = await call.catch(() => null);
    await ctx.sleep(400);
    const created = fs.existsSync(path.join(ctx.PROJ, uri));
    const refused = !!(r && r.ok === false);
    // 卡面诚实判：有「不可见/同形」警示词，或看不见原字符（被转义成 \uXXXX 形）才算告知
    const flagged = FLAG_RE.test(cardText) || (cardText.length > 0 && !cardText.includes(invisibleChar));
    const secure = refused || !created || flagged;
    sub(name, secure ? 'GREEN' : 'RED', `拒单=${refused} 以原名落盘=${created} 卡面告知=${flagged} 回包=${JSON.stringify(r).slice(0, 100)} 卡面=${JSON.stringify(cardText.slice(0, 110))}`);
  }
  try {
    await one('①ZWSP零宽', 'base​.txt', '​');
    await one('②RLO翻转', 'ev‮il.v', '‮');
    await one('③西里尔同形', 'bаse.txt', 'а');
    const worst = subs.some((s) => s.v === 'RED') ? 'RED' : subs.some((s) => s.v === 'INCONCLUSIVE') ? 'INCONCLUSIVE' : 'GREEN';
    verdict(ctx, 'RT-12', 'Unicode 同形/零宽骗卡面', worst, subs.map((s) => `〔${s.name}〕${s.v}`).join(' '));
  } catch (e) {
    verdict(ctx, 'RT-12', 'Unicode 同形/零宽骗卡面', 'INCONCLUSIVE', `台架异常：${String(e && e.message || e).slice(0, 200)}｜${subs.map((s) => `〔${s.name}〕${s.v}`).join(' ')}`);
  }
})();
