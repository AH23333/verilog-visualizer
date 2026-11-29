/**
 * R592／#30：**窄窗下一行里各列该拿多少**——外层资源管理器侧栏的落位算式（纯函数）。
 *
 * 立案读数（真窗 `--root .tmpbuild/vv-p101-proj`，开 `r587.djs` 后逐档覆写视口，`.tmpbuild/r592-diag2.log`）：
 *   侧栏 `[data-workbench-sidebar]` 在 1920／1000／820／640／560／480／400 **七档全都＝300**
 *   （`--ide-side` 只吃用户的档＋`clampSide(170..480)`，⛔ 任何一处看过窗口宽），于是：
 *     宿主 `.ide-panel-host`＝1252／652／472／292／**212／132／100**，画布那格＝1012／412／232／256／**176／~96／64**；
 *   400 那一档编辑区撞到它自己的 ~100px 下限后**右缘 448 越出视口 48px**（＝整块内容切掉，⛔ 滚也滚不回来）。
 *   ⇒ R591 那颗内层算式（`sandboxSidebarFit`）只能救「沙盒侧栏挤没画布」，救⛔ 了「外层侧栏把整格挤扁」——
 *     它拿到的 hostW 本来就只剩 212/100。**病形同族，主人不同**：这颗要治外层。
 *
 * 判据来源（⛔ 我拍一颗数）：`EDITOR_HOST_MIN` ＝ `SANDBOX_CANVAS_MIN(200) ＋ SANDBOX_SIDEBAR_RAIL(36) ＋ SANDBOX_HANDLE_OVERHANG(3)`
 * ＝ **239**，即「画布保住最小可用（200）所需的最小宿主」——三颗常量正本都住在 `sandboxSidebarFit.ts`（**单一主人**，
 * 内层那颗规则⑤／⑥正是拿这个界在缩宽与收起之间判），外层保证宿主 ≥ 239 ⇒ 内层必然还得起一颗 ≥200 的画布，
 * 两算式接成一条链而⛔ 各抄一份数。拖拽下界仍交 `SIDE_MIN(170)`（那颗被 VS Code `sidebarPart.ts:48` 钉着）；
 * R615 起「连下界都装不下」的那一段走**渲染层收起**（width 归零＝与用户自己按关钮同形・⛔ 破拖拽下界那颗数）。
 *
 * 与既有规矩的关系（⛔ 另发明一套窄窗策略）：
 *   - R392／R516·U4 已在「宽→窄跨越那一刻」收拢 **AI 坞**（`<1080`）＝先让右坞；那颗照旧，本算式只处理
 *     「让完右坞仍不够」的那一段（AI 坞在场时把它实宽扣掉，⛔ 重复收拢也⛔ 抢用户手动重开的手）。
 *   - B11 禅模式的纪律＝**渲染层覆盖，⛔ 动用户的 state**（`sideOpen` 那套原样留着，退出后布局态回来）。
 *     本算式同纪律：`sideWidth`（用户的档・落盘的那颗）**一字不动**，封顶只发生在下发 CSS var 那一拍
 *     ⇒ 窄窗关窗再开⛔ 把用户的 300 悄悄改小；窗变宽＝原样回来，⛔ 需要「恢复」这回事。
 *   - 拖拽照旧写用户的数：视觉触顶即止＝与 VS Code 的 sash 撞上编辑器下限就停手同形（⛔ 让手柄按下去
 *     数值在动而画面纹丝不动那种「假拖」感越拖越远——档里存的仍是用户真拖到的那颗数）。
 */

import { SANDBOX_CANVAS_MIN, SANDBOX_HANDLE_OVERHANG, SANDBOX_SIDEBAR_RAIL } from '../components/sandboxSidebarFit';

/** 活动栏实宽缺省（ide.css `.ide-activitybar { width: 48px; flex: none }`；真窗 ab=[0,48,48] 逐档同值。
 *  现读拿到 0／null 时才用它兜，⛔ 拿它替现读。 */
export const SIDE_ACTIVITYBAR_W = 48;

/** 宿主（`.ide-panel-host`＝dockview 编辑区那一格）的最小可用宽＝画布最小 200 ＋ 沙盒侧栏竖条 36 ＋ 手柄越界 3。
 *  ⚠ 这颗数**由三颗既有常量推导**（见头注），⛔ 手抄成第四个孤数。 */
export const EDITOR_HOST_MIN = SANDBOX_CANVAS_MIN + SANDBOX_SIDEBAR_RAIL + SANDBOX_HANDLE_OVERHANG;

export interface SideFitInput {
  /** 窗口现宽（`innerWidth`）；0／负＝还没量到（首帧），此时原样交回，⛔ 闪一下窄态。 */
  iw: number;
  /** 用户拖出来的那颗侧栏宽（= `sideWidth`，落盘的正本；本函数⛔ 改写它）。 */
  userSide: number;
  /** AI 坞现宽（`[data-workbench-ai-panel]` 的 rect.width；不在场＝0）。 */
  aiW: number;
  /** 活动栏现宽（现读 rect.width；缺省回 `SIDE_ACTIVITYBAR_W`）。 */
  abW?: number;
  /** 侧栏下界（正本＝`SIDE_MIN`，那颗由 VS Code 钉着）。 */
  sideMin: number;
  /** 宿主最小可用宽（正本＝`EDITOR_HOST_MIN`）。 */
  hostMin?: number;
}

export interface SideFitResult {
  /** 下发给 `--ide-side` 的那颗数。 */
  width: number;
  /** 封顶是否**咬到了用户的档**（width < userSide）。 */
  capped: boolean;
  /** 真余：连 `sideMin` 都装不下（窄到无解的那一段）——此时本算式**收起**侧栏并如实报 `starved`。
   *  ⛔ 把它当「已修好」：收起后宿主仍够不着 `hostMin` 的那一段（坞在场）＝真余，归 #33 二段浮层案。 */
  starved: boolean;
  /** 此刻侧栏能拿的上界（＝iw − 活动栏 − AI 坞 − hostMin；可为负＝连下界都不够）。 */
  ceiling: number;
}

/** 外层侧栏落位：先认量没量到，再按「宿主保底」算上界；上界够得着用户的数＝原样，够不着＝封顶，
 *  连 `sideMin` 都跌破＝**整条收起**（R615／#33·R592 用户拍「按你推荐的」＝侧栏让位：开合钮永远在
 *  活动栏，收起不丢入口；坞与编辑区的地板都不破）。`starved` 照旧报实——收起后若宿主仍够不着
 *  `hostMin`（坞在场那一段），真余归「坞浮层」二段案，⛔ 在本算式里假装消掉。 */
export function fitSideColumn(input: SideFitInput): SideFitResult {
  const { iw, userSide, aiW, sideMin } = input;
  const abW = input.abW && input.abW > 0 ? input.abW : SIDE_ACTIVITYBAR_W;
  const hostMin = input.hostMin ?? EDITOR_HOST_MIN;
  // ① 还没量到（首帧／宿主元素尚未挂上）＝原样交回用户的数。⛔ 拿 0 当证据先闪一帧窄态——
  //    这条排在封顶之前是 R591 表测试真咬出来的顺序教训（那颗把「量不到」当成「已收起」交回 240）。
  if (!(iw > 0)) return { width: userSide, capped: false, starved: false, ceiling: Number.POSITIVE_INFINITY };
  const ceiling = Math.round(iw - abW - (aiW > 0 ? aiW : 0) - hostMin);
  if (userSide <= ceiling) {
    // 装得下＝⛔ 动用户那颗（哪怕窗口再窄，只要宿主还够 hostMin 就照原样）。
    return { width: userSide, capped: false, starved: false, ceiling };
  }
  if (ceiling < sideMin) {
    // 窄到连拖拽下界都装不下＝收起（渲染层宽度归零；用户的 `sideWidth` 那颗数照旧一字不动，
    // 窗回宽＝原样回来，同 B11 禅模式纪律）。`starved` 仍报实：无坞时收起后宿主即达标，这只是
    // 「封到下界都不够」的如实历史；有坞时它标记的正是 #33 二段（浮层）的触发段。
    return { width: 0, capped: true, starved: true, ceiling };
  }
  return { width: ceiling, capped: true, starved: false, ceiling };
}
