/**
 * R587：浮层的落位算式（纯函数，从 ContextMenu 的 layout effect 里拆出来）。
 *
 * 立案（真窗实测，用户报「沙盒画布右侧右键→画布左移＋右侧黑布盖住菜单」）：
 * 菜单是 `position:fixed`，而桌面壳的 `.ide-panel-host` 带 `contain:layout` ⇒ **包含块是那颗面板盒**，
 * 不是视口。旧算式按视口判翻转（`x + w <= W - 8`）：量到 x=1510、w=280、W=1920 ⇒ 1790 ≤ 1912「装得下」
 * ⇒ 不翻转；可面板盒右缘在 1600 ⇒ 菜单 190px 落在**包含块之外**：
 *   ① 面板盒 `scrollWidth` 1252→1442（`canScroll:190`）＝凭空多出一段可滚范围，
 *      任何一次聚焦滚动／`scrollIntoView` 都把整块画布往左卷（实测滚到底 wrapper 588→398），
 *      右缘露出底色＝用户看见的「黑布」；
 *   ② 出界那截被隔壁坞格盖住（实测命中者是 `[1612,195,296,747]` 那颗 AI 面板盒；
 *      菜单 z=2300 也翻不过去——它在包含块自己的层叠上下文里）。
 * ⇒ 边界必须取**包含块与视口的交集**，菜单永不越出自己的盒子：越不出界＝既不会凭空可滚，也不会被隔壁盖住。
 *
 * 口径：坐标全在视口系（与 `left/top` 换算后的世界一致）；`box` 缺席（包含块＝视口，
 * 齿轮菜单／TabMenu 挂壳根）时逐字节退化成旧行为，⛔ 顺手改另一批语义。
 */
export interface FloatBox {
  /** 包含块（含 contain:layout／transform 等）在视口系的四边；缺省＝视口 */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Placement {
  left: number;
  top: number;
  maxHeight: number;
}

const MARGIN = 8;
const MIN_HEIGHT = 140;

/** 落位：右溢出＝整块翻到光标左侧（VS Code 菜单同款），仍出界＝夹回盒内；高度按落点到盒下缘给上限。 */
export function placeFloating(
  x: number, y: number, w: number, h: number,
  box: FloatBox, viewport: { w: number; h: number },
): Placement {
  // 与视口取交集：面板盒理论上都在视口内，但被拖出屏／半遮挡时⛔ 让浮层落到屏外。
  const bx0 = Math.max(box.left, 0);
  const by0 = Math.max(box.top, 0);
  const bx1 = Math.min(box.right, viewport.w);
  const by1 = Math.min(box.bottom, viewport.h);
  // 盒子比菜单还窄／还矮（窄栏、极小窗）时以盒子原点为基准摆，⛔ 夹成负数把菜单顶出可点区。
  const fitsX = bx1 - bx0 >= w + MARGIN * 2;
  const fitsY = by1 - by0 >= h + MARGIN * 2;
  const left = fitsX ? (x + w <= bx1 - MARGIN ? x : Math.max(bx0 + MARGIN, Math.min(x, bx1 - w - MARGIN))) : bx0 + MARGIN;
  const top = fitsY ? (y + h <= by1 - MARGIN ? y : Math.max(by0 + MARGIN, Math.min(y, by1 - h - MARGIN))) : by0 + MARGIN;
  return { left, top, maxHeight: Math.max(MIN_HEIGHT, by1 - top - MARGIN) };
}

/**
 * 找浮层真正的包含块（fixed 的后代只有这几种祖先能当）：`contain: layout|paint|strict|content`
 * 或 `transform`/`filter`/`perspective` 非 none，或 `will-change` 里点了这几颗。
 * 只交**尺寸**（clientWidth/Height＝padding box，正是 `left/top` 计量的那一圈）；
 * 原点由调用方按实测 `left − 期望` 得到（同 R466 ① 的量法，⛔ 在这里再猜一遍坐标）。
 * 找不到＝视口（返回 null）。
 */
export function containingBlockSizeOf(el: HTMLElement | null): { w: number; h: number } | null {
  let n = el ? el.parentElement : null;
  while (n && n !== document.body && n !== document.documentElement) {
    const cs = getComputedStyle(n);
    const contained = /(^|\s)(layout|paint|strict|content)(\s|$)/.test(cs.contain || '');
    const transformed = cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none';
    const promised = /transform|filter|perspective|contain/.test(cs.willChange || '');
    if (contained || transformed || promised) {
      return { w: n.clientWidth, h: n.clientHeight };
    }
    n = n.parentElement;
  }
  return null;
}
