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

/** 真点「文本＝X」的那一颗（R587 补腿）：浮层菜单项没有稳定 CSS 选择器（分隔线也是 DIV、
 *  第 N 颗随 i18n 与禁用项漂移），⛔ 拿 `nth-of-type` 赌位置，也⛔ 用页内合成 `el.click()`
 *  （合成事件证明不了「指针真打得到」＝正是本批要证的「遮菜单」那一维）。
 *  三条 hard：无命中／多颗命中（歧义）／disabled ＝**抛错**，⛔ 返 false 让下一条读数静默接手。
 *  中心命中者核查同左键臂：交给别人＝这一发会蒸发。 */
async function clickText(b, text, within = 'body') {
  const box = await b.evalExpr(`(() => {
    const root = document.querySelector(${JSON.stringify(within)});
    if (!root) return { err: '根缺席：' + ${JSON.stringify(within)} };
    const want = ${JSON.stringify(text)};
    const all = [...root.querySelectorAll('button,[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],a')];
    const norm = (el) => (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    const hit = all.filter((el) => { const t = norm(el); return t === want || t.startsWith(want + ' ') || t.startsWith(want); });
    const inner = hit.filter((el) => !hit.some((o) => o !== el && el.contains(o)));
    const roster = all.map((e) => norm(e).slice(0, 14)).join('|');
    if (inner.length === 0) return { err: '无文本命中：' + want + '（在册：' + roster + '）' };
    if (inner.length > 1) return { err: '文本命中 ' + inner.length + ' 颗＝歧义，⛔ 照发第一颗：' + want };
    const el = inner[0];
    if (el.disabled) return { err: '目标 disabled：' + want };
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const p = document.elementFromPoint(x, y);
    return { x, y, text: norm(el).slice(0, 24), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      self: !!p && (p === el || el.contains(p)), hitWho: p ? p.tagName + '|' + String(p.className || '').split(' ')[0] : null };
  })()`);
  if (box && box.err) throw new Error(`clickText(${text})：${box.err}`);
  if (!box) throw new Error(`clickText(${text})：eval 无返回`);
  if (!box.self) throw new Error(`clickText(${text})：中心命中别人（${box.hitWho}）＝这一发会蒸发`);
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  return box;
}

/** 真右键落点（R587）：画布那颗右键**身兼两职**——右拖＝`paper.translate` 平移、按下抬起同点＝弹菜单
 *  （SandboxCanvas `onPanDown/onPanMove/onPanUp`），所以这一发必须**按下与抬起同坐标**，⛔ 中间挪一像素
 *  （挪了量的就是平移臂，不是菜单）。旧台架只有左键 `clickSelector`＝这一维永远量不到。
 *  anchor：'center'（默认）／'right'＝贴元素右缘（dx 为**距右缘**的内缩像素——用户报的正是「画布右侧」）。
 *  命中者核查同左键：中心那一发给别人＝右键蒸发，⛔ 照发当没事。 */
async function rightClickSelector(b, selector, { dx = 0, dy = 0, anchor = 'center' } = {}) {
  const box = await b.evalExpr(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = el.getBoundingClientRect();
    const x = ${JSON.stringify(anchor)} === 'right' ? r.right - ${Number(dx)} : r.x + r.width / 2 + ${Number(dx)};
    const y = r.y + r.height / 2 + ${Number(dy)};
    const hit = document.elementFromPoint(x, y);
    return { x, y, w: r.width, h: r.height, self: !!hit && (hit === el || el.contains(hit)), hitTag: hit ? hit.tagName : null }; })()`);
  if (!box) return false;
  if (!box.self) throw new Error(`真右键落点交给别人（hit=${box.hitTag}）：${selector}——⛔ 这一发会蒸发`);
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'right', clickCount: 1 });
  await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'right', clickCount: 1 });
  return box;
}

module.exports = { clickSelector, clickText, rightClickSelector };
