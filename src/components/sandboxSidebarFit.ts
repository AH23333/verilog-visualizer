/**
 * R591／#26：沙盒侧栏在**窄宿主**下的落位算式（纯函数，与 `floatPlacement.ts` 同一族形状）。
 *
 * 立案（真窗实测，`.tmpbuild/r591-diag.log` 步 `why-overflow`，视口 560×700）：
 *   画布宿主 `.ide-panel-host` = `[348,71,212,607]` 而 `scrollWidth` 242 ⇒ **`canScroll:30`**；
 *   肇事链＝`[data-sandbox-pane-root]`（d0，sw 242／cw 212）→ `[data-sandbox-sidebar]`
 *   （d1，`width:240px` ＋ **`flexShrink:0`**＝用户拖出来那 180–500px 一律不缩）
 *   ＋ 右缘拖拽手柄 `[data-testid="sidebar-resize"]`（`right:-3` ⇒ 越出侧栏盒 3px）。
 *   ⇒ 侧栏把画布那格挤到 0（＝R589 像素已读那句「画布那格整格不见」的**成因**），
 *     并留下凭空可滚范围（＝R587 那一族病根：任何一次聚焦滚动／`scrollIntoView` 会把画布往左卷）。
 *   同批量到 640×700 ⇒ `canScroll:0`（宿主 292 装得下 240＋3＋画布 49）＝**边界随宿主宽单调**，
 *   所以要的不是"某个视口下刚好不溢出"，而是**侧栏宽度对宿主封顶**这条不变式。
 *
 * 口径：
 *   ① 用户已收起＝**先认这颗**（收起那支只有一根 36 竖条，宽度不由宿主决定）；反向同理——
 *      本算式只在交回里标 `autoCollapsed`，⛔ 写回用户的 `sidebarCollapsed`（那是持久化态）。
 *   ② 宿主宽由 `ResizeObserver` 现读；`hostW <= 0`＝还没量到（首帧／隐藏）⇒ **原样交回**，
 *      ⛔ 拿 0 当证据改产品形状（那会让首帧闪一下收起）。
 *   ③ 窄格里用户**显式**点开展开（`forcedOpen`）＝显式意图盖过自动策略：这时⛔ 再自动收起
 *      （那颗钮按下去没反应＝假钮，R590 刚立过这条尺），只把宽度封顶到宿主以内。
 *   ④ 常量与现场同尺：`SANDBOX_SIDEBAR_MIN`＝拖拽钳位下界（`SandboxCanvas` 的 180–500），
 *      `SANDBOX_SIDEBAR_RAIL`＝收起态那根竖条的宽（`SandboxSidebar` 里的 36），
 *      `SANDBOX_HANDLE_OVERHANG`＝手柄 `right:-3` 越界那 3px（⛔ 动几何：动了拖拽手感就变）。
 */
export const SANDBOX_HANDLE_OVERHANG = 3;
export const SANDBOX_SIDEBAR_RAIL = 36;
export const SANDBOX_SIDEBAR_MIN = 180;
/** 画布那格至少保住 200px：低于此宁可收起侧栏（沙盒画布放得下一颗器件＋工具条的最小可用宽）。 */
export const SANDBOX_CANVAS_MIN = 200;
/** 用户显式要侧栏时，画布只让到 88px（⛔ 让到 0＝侧栏把画布顶没，那颗钮就成了"点一下画布没了"的陷阱）。 */
export const SANDBOX_CANVAS_MIN_FORCED = 88;

export interface SidebarFit {
  collapsed: boolean;
  width: number;
  /** 因宿主太窄而收起（⛔ 与用户自己的 `sidebarCollapsed` 混为一谈） */
  autoCollapsed: boolean;
  /** 宽度被宿主封顶（没收起，但不再是用户拖出来的那个数） */
  capped: boolean;
}

/**
 * 落位：`room = hostW − sidebarW − 手柄越界`。
 * room ≥ 画布最小 ⇒ 原样；否则先**缩侧栏**（缩到仍 ≥ 拖拽下界才缩）；再不行**收起**。
 */
export function fitSandboxSidebar(
  hostW: number,
  sidebarW: number,
  userCollapsed: boolean,
  forcedOpen: boolean = false,
): SidebarFit {
  const w = (n: number) => Math.max(0, Math.round(n));
  // 先认主人的收起态（`SandboxSidebar` 收起那支写死 36 竖条，⛔ 交回一个用不上的宽度）——
  // 这颗顺序是首版测试真咬出来的：`hostW <= 0` 抢在前面会把收起态报成 240。
  if (userCollapsed) return { collapsed: true, width: SANDBOX_SIDEBAR_RAIL, autoCollapsed: false, capped: false };
  if (!(hostW > 0)) return { collapsed: false, width: w(sidebarW), autoCollapsed: false, capped: false };
  if (forcedOpen) {
    // 显式意图优先：不再自动收起，但宽度仍封顶（侧栏＋手柄永不越出宿主），且给画布留 `SANDBOX_CANVAS_MIN_FORCED`。
    const open = Math.min(sidebarW, hostW - SANDBOX_CANVAS_MIN_FORCED - SANDBOX_HANDLE_OVERHANG);
    return { collapsed: false, width: w(Math.max(SANDBOX_SIDEBAR_RAIL, open)), autoCollapsed: false, capped: true };
  }
  if (hostW - sidebarW - SANDBOX_HANDLE_OVERHANG >= SANDBOX_CANVAS_MIN) {
    return { collapsed: false, width: w(sidebarW), autoCollapsed: false, capped: false };
  }
  const shrink = hostW - SANDBOX_CANVAS_MIN - SANDBOX_HANDLE_OVERHANG;
  if (shrink >= SANDBOX_SIDEBAR_MIN) return { collapsed: false, width: w(shrink), autoCollapsed: false, capped: true };
  return { collapsed: true, width: SANDBOX_SIDEBAR_RAIL, autoCollapsed: true, capped: true };
}
