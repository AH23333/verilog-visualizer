// 真机腿（真 exe＋真 WebView2＋CDP）共用的交互主人：⛔ 在任何一颗闸里另抄一份点击形状。
//
// 立案（R559・p91 现场）：前置用页内合成 `el.click()` 开树里那份 .v——arborist 不认合成事件，
// 而旧形「找不到元素也照返 true」＝那颗 PASS 是谎话，整条腿在下一条 wait 处静默中止
// （实测 RC=2・PASS=0/FAIL=0＝一格没量到，账面那句「已复验全绿」就这样挂成不可复称）。
// R560 同一族在 p89 现场复现：第一发 RC=2・`[T0] 点 theme_top.v 树行` 却报 PASS。
//
// 所以这里只交一种动作：真鼠标落在那颗元素的中心，而中心那一发交给⛔ 是自己也⛔ 是自己的子孙
// ⇒ 返 false（点不中＝没人会静默，调用方那颗 hard 要响）。
'use strict';

/** 真点一颗选择器命中的元素：先滚进视口（设置页可滚——目标在视口外时 elementFromPoint=null，
 *  CDP 鼠标打在空处＝点击无声蒸发），再核中心命中者，最后发真鼠标按下/抬起。
 *  返回 false 的三种情况：元素缺席／中心命中别人／拿不到盒。⛔ 把这三种折成"点过了"。 */
async function clickSelector(b, selector) {
  const box = await b.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, self: !!hit && (hit === el || el.contains(hit)) }; })()`);
  if (!box) return false;
  // 中心那一发交给谁＝自己或自己的子孙（bubbles 得到）才算点中；命中别人＝点击蒸发，⛔ 照发枪当没事。
  if (!box.self) return false;
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return true;
}

module.exports = { clickSelector };
