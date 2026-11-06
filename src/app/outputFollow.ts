/**
 * UI 拉齐批 B31：输出面板自动跟尾——VS Code Output 的「钉在尾部」语义（纯逻辑，node 单测直跑）。
 *
 * 口径（照 VS Code，⛔ 自发明）：
 *   · 新内容到达前卷动停在尾部（容差 FOLLOW_TAIL_EPS px——亚像素/圆角毛边不算「离开了尾」）
 *     → 更新后回到底（钉住）；
 *   · 用户往上翻过＝松钉，此后新内容到达⛔ 拽走（翻旧日志被反复打断是 VS Code 都没有的坏手感）；
 *   · 卷回尾部＝重新钉上（onScroll 逐次重判，⛔ 一次性 latch）；
 *   · 查找模式（query 非空）下滚动归 B23 的命中定位 effect 管——本颗让路，⛔ 两颗 effect 抢滚。
 * 为什么独立一颗：判据是纯数算（卷动几何＋模式开关），DOM 接线只剩 onScroll 记账＋一颗 effect。
 */

/** 尾部容差（px）——小数像素/边框取整的毛边内都算「在尾」。 */
export const FOLLOW_TAIL_EPS = 4;

/** 卷动位置是否在尾部（装不下内容〔scrollHeight ≤ clientHeight〕时恒真——无卷可动＝钉尾）。 */
export function isAtTail(m: { scrollTop: number; clientHeight: number; scrollHeight: number }): boolean {
  return m.scrollHeight - m.scrollTop - m.clientHeight <= FOLLOW_TAIL_EPS;
}

/** 新内容到达时该不该跟：钉在尾 且 不在查找模式（查找期滚动归 B23 命中定位）。 */
export function shouldFollowOnUpdate(wasAtTail: boolean, findActive: boolean): boolean {
  return wasAtTail && !findActive;
}
