/**
 * R594／#15①：**矮窗里 AI 坞的竖向账**（纯函数・单一主人）。
 *
 * 立案读数（真窗 `--root .tmpbuild/vv-p101-proj`，开 `r587.djs`，逐档覆写视口；正本
 * `.tmpbuild/r594-probe5.log`＝逐块高、`.tmpbuild/r594-probe4.log`＝越界名册，两步 error 全空）：
 *   `1440×300` ⇒ 坞 `[71,207,278]`，面板根直接子块：
 *     `[data-workbench-ai-header]` 45・`[data-workbench-ai-status]` **86**・`[data-aui-thread-root]` **31**・
 *     `[data-workbench-open-canvas]` 34；composer（FORM）135＝输入行 60＋控制行 52＋内距 16，**FORM 底 340**。
 *   固定链 45＋86＋135＋34＝**300 ＞ 坞 207**，而这四块全是 `flex:'0 0 auto'`（⛔ 一颗肯让）⇒
 *     thread root 被压到 31 后 composer 照要 135 ⇒ 越出坞底 **62px**、越出视口 **40px**，
 *     `.ide-ai-dock{overflow:hidden}` 直接把它切掉＝**发送钮／模型选择／添加文件全不可达**
 *     （probe4 1440×300 那发数到 19 颗 `belowVp`，且 `docSH==innerHeight`＝连页面滚动都没有）。
 *   `1280×420`（坞 327）实测 `out=[]`＝不越界 ⇒ 触发线取 **300**（真窗两档之间，宁可早收一拍，⛔ 卡实测边界）。
 *
 * 判据与纪律（⛔ 另发明一套、⛔ 顺手删入口）：
 *   - 只做**让位**，不做**移除**：四块各自压内距／给状态行内滚帽／坞根兜底可滚；`[data-workbench-open-canvas]`
 *     （去画布那张脸的入口）与 composer 全部钩子在高宽两档都⛔ 一颗不少——那条被 R582/R589 的入口账钉着。
 *   - 高窗⛔ 回归：`dockH > AI_PANEL_COMPACT_H` 交回的每个数都**等于**改前源码里的字面（头注链回原行），
 *     真窗复量要求逐块高与修前逐字相同。
 *   - 兜底那颗 `rootScroll`＝固定链装不下时启用（compact 全段＋全档 301–419 的矮窗；⛔ 把控件切掉，改成可滚可达）；
 *     链长 `AI_PANEL_COMPACT_CHAIN` 由本档**同一批数**加总，⛔ 在调用处再抄一遍。
 *   - 首帧量不到（0／负）＝按高窗原样交回（R591 表测真咬过的同款顺序教训：⛔ 拿「没量到」当「已矮」闪一帧窄态）。
 */

/** 触发线（真窗两档之间取数，见头注）。 */
export const AI_PANEL_COMPACT_H = 300;

/** AI 右坞默认宽（首帧／用户没拖过的那一档；`addAuxPanel` 的 initialWidth 与侧栏算式共用）。 */
export const AI_PANEL_WIDTH = 320;

/** R667wy（c644）：全档矮坞的坞根滚动线。
 *  真窗 1120×720、问题面板展开时 AI 坞只有 367px：演示警示＋状态行＋API 配置行已把
 *  `role=log` 的对话视口挤到 18.8px（检查点坞再占 28px 后只剩 4px）。367 仍走全档，
 *  `rootScroll=false` 时 composer 被 `.ide-ai-dock{overflow:hidden}` 切掉。
 *  420＝真窗 1280×420（坞 327）与高窗 700 之间取的一档：367 必须可滚，420 已有余量。
 *  ⛔ 改 compact 触发线（300 那颗有 207/327 两档真窗字据）；只给全档补一根矮窗兜底。 */
export const AI_PANEL_FULL_SCROLL_H = 420;

/** compact 档的各块尺寸（改前正本＝AIPanel.tsx 里那几行 inline 字面）。 */
const FULL = {
  headerPadding: '8px 12px 6px',   // AIPanel.tsx:1753
  statusMaxHeight: 0,              // 0＝⛔ 帽（改前状态行无高界）
  composerPadding: '8px',          // AIPanel.tsx:1211
  auxPadding: '7px 12px',          // ide.css:308（那颗钮的 CSS 字面，本批压它走 inline 覆盖）
  auxMarginTop: 12,                // ide.css:309
} as const;
const COMPACT = {
  headerPadding: '3px 12px 2px',
  statusMaxHeight: 44,             // 86 → 44（多出的读数在行内自己滚，⛔ 把下面整块顶出坞）
  composerPadding: '4px 8px',
  auxPadding: '3px 12px',
  auxMarginTop: 6,
} as const;

/** thread root 的地板＝composer 的固有高（真窗 1440×300：FORM 135＝输入行 60＋控制行 52＋内距 16＋边框…；
 *  compact 内距 4 后实测 127，地板取 132＝留一条边框／取整余量，真窗复量 thread=[151,132,283]）。
 *  ⚠ 为什么单独立这颗：thread root 是 composer 的**父**，父被 flex 压到 31 而子照画 135 ⇒ 子越出父盒、
 *  再被 `.ide-ai-dock{overflow:hidden}` 切掉＝本批真红正形。给父一颗「至少装得下子」的地板，
 *  溢出退回坞根那条可滚的缝（⛔ 靠 clip 藏控件）。 */
export const AI_PANEL_THREAD_MIN = 132;

/** R964：窄坞（<220）里状态行会因英文长句换行胀到 333px（真窗 320/280，坞 170×627），
 *  把 152px 的 composer 顶出 thread 父盒——控制行下半截落到「打开空白画布」钮下面。
 *  坞宽 193（480 档）时状态行自然高 300、composer 仍装得下；所以只给窄坞一颗 300px 帽，
 *  超出部分由状态行自己的 `overflow-y:auto` 承接，⛔ 切内容、⛔ 动宽坞。 */
export const AI_PANEL_STATUS_NARROW_CAP = 300;

/** compact 后固定链的预算高——四块全取**修后真窗读数**（`.tmpbuild/r594-verify.log` 1440×300：
 *  header 36・status 44（帽住）・thread 132・去画布钮 25）；只用来判「压完仍装不下」那一段要不要
 *  给坞根上兜底滚动。⛔ 在调用处再抄一遍（这颗数只有一个主人）。 */
export const AI_PANEL_COMPACT_CHAIN = 36 + 44 + AI_PANEL_THREAD_MIN + 25;

/** R605／#15①：线程弹层族（menu／mutation／rename／search）的竖向帽。
 *  真窗 `.tmpbuild/r605-cap3.out.log`（12 颗会话灌满搜索结果＋1920×300 坞 207）：
 *  面板 `box=[1622,104,280,280]` 吃满固定帽 280 ⇒ **越坞底 106px**，而弹层住在
 *  `.ide-ai-dock{overflow:hidden}` 里＝容器下半被裁死——结果层自己滚到底
 *  `stAfter=106、lastBottom=378 ＞ dockBottom=278、reach=false`。这颗与 R604
 *  「帽内滚可达」不同形：**滚动容器本体在裁掉的部分里**，⛔ 靠内滚救。
 *  帽改吃坞现高：`dockH − AI_PANEL_POP_INSET`，地板 `AI_PANEL_POP_FLOOR`
 *  （再矮也留得下搜索输入行＋两颗钮，配合 R594 的坞根兜底缝滚到底可达）。
 *  高窗＝min(280, 大数)＝280＝与改前字面**同值**＝零回归。坞顶到弹层顶的实测距
 *  ＝104−71＝33（真窗 dock.y 与 panel.box.y 之差），inset 取 35＝＋2 取整余量。 */
export const AI_PANEL_POP_MAX = 280;
export const AI_PANEL_POP_INSET = 35;
export const AI_PANEL_POP_FLOOR = 120;

/** R610／#49：检查点名册格（`CheckpointInbox` 的 `[data-vv-cp-rows]`）的竖向帽。
 *  真窗 `.tmpbuild/r610-f.out.log`（1440×300・坞矮档・名册全量在场）：消息流可视窗实测
 *  `win=[71,161]`＝**90px**（dock 顶到 composer 顶），而名册格固定帽 440 ⇒ 格子上半常驻
 *  `.ide-ai-dock{overflow:hidden}` 裁区——三档读数位 `scrollIntoView` 后钮全在窗外
 *  （`lastBtnsIn` 有 false・`close.inVp:false`）＝册子与「收起」头**不可达**，
 *  与 R605「滚动容器本体在裁掉的部分里」同形。帽改吃 compact 坞现高：`dockH − 117`
 *  （117＝207−90 实测直落＝header＋status＋composer＋画布入口那串占位），地板 90
 *  （再矮也保一整行钮族，配合 `rootScroll` 兜底缝滚可达）。⛔ 动高窗：非 compact 交回
 *  440＝与改前字面**同值**（R594 家法：只在有字据的档位让位）。 */
export const AI_PANEL_INBOX_ROWS_MAX = 440;
export const AI_PANEL_INBOX_ROWS_INSET = 117;
export const AI_PANEL_INBOX_ROWS_FLOOR = 90;

export interface AiPanelVerticalFit {
  compact: boolean;
  /** 坞根是否接管竖向滚动（压完仍装不下＝让控件改成**可滚可达**，⛔ 切掉）。 */
  rootScroll: boolean;
  headerPadding: string;
  /** 状态行的内滚高帽（0＝不设帽＝改前行为）。 */
  statusMaxHeight: number;
  /** thread root 的地板（0＝不设＝改前行为）。 */
  threadMinHeight: number;
  composerPadding: string;
  auxPadding: string;
  auxMarginTop: number;
  /** 弹层族共用的竖向帽（px）。⛔ 量不到坞高＝null（调用处吃 280 字面兜底＝改前行为）。 */
  popMaxHeight: number | null;
  /** R610：名册格帽（px）。非 compact＝440 同值；量不到＝null（调用处吃 440 字面兜底）。 */
  inboxRowsMaxHeight: number | null;
}

/** 按坞现高交回这一档的竖向尺寸。（竖向颗⛔ 看宽；横向的账住 `fitAiDockWidth`＝R619 另立。）
 *  R964：只吃 `dockW` 来补窄坞状态行帽，不改任何高窗/宽坞取值。 */
export function fitAiPanelVertical(dockH: number, dockW = 0): AiPanelVerticalFit {
  // R605：弹层帽＝坞现高让位（高窗算下来还是 280＝与改前字面同值；量不到＝null 吃兜底）。
  const popMax = dockH > 0 ? Math.max(AI_PANEL_POP_FLOOR, Math.min(AI_PANEL_POP_MAX, dockH - AI_PANEL_POP_INSET)) : null;
  // R610：名册格帽只在 compact（有字据的档位）让位；非 compact＝440 同值＝改前行为。
  const inboxMax = dockH > 0 ? (dockH > AI_PANEL_COMPACT_H ? AI_PANEL_INBOX_ROWS_MAX : Math.max(AI_PANEL_INBOX_ROWS_FLOOR, dockH - AI_PANEL_INBOX_ROWS_INSET)) : null;
  // R964：窄坞状态行帽。首帧 dockH=0 不触发（R591 顺序：⛔ 拿没量到当已窄闪一帧）。
  const narrowStatusCap = dockH > 0 && dockW > 0 && dockW < AI_PANEL_COMPACT_W ? AI_PANEL_STATUS_NARROW_CAP : 0;
  // ① 量不到＝按高窗原样（排在判据之前：首帧 0 ⛔ 当成「矮」——R591 表测真咬过的同款顺序教训）。
  if (!(dockH > 0)) return { compact: false, rootScroll: false, threadMinHeight: 0, popMaxHeight: null, inboxRowsMaxHeight: null, ...FULL };
  if (dockH > AI_PANEL_COMPACT_H) return { compact: false, rootScroll: dockH < AI_PANEL_FULL_SCROLL_H, threadMinHeight: 0, popMaxHeight: popMax, inboxRowsMaxHeight: inboxMax, ...FULL, statusMaxHeight: narrowStatusCap };
  // ② 压完还装不下（链长＞坞高）＝补一根可滚的坞根；装得下就⛔ 上滚动条。
  return { compact: true, rootScroll: dockH < AI_PANEL_COMPACT_CHAIN, threadMinHeight: AI_PANEL_THREAD_MIN, popMaxHeight: popMax, inboxRowsMaxHeight: inboxMax, ...COMPACT, statusMaxHeight: Math.min(COMPACT.statusMaxHeight, narrowStatusCap || COMPACT.statusMaxHeight) };
}

/** R619／#33 二段（2026-11-29 用户授权批裁：浮层案作废→坞宽三段钳制）：**窄窗里坞的横向账**。
 *
 * floor 现场读数（真窗 1920・探针 `.tmpbuild/r619-floor.out.log`：group 临时压 240/200/180/160
 * 逐档读 composer 族 [clientWidth, scrollWidth, scrollHeight]）：160 是**唯一坏档**——
 * panel `sw 168 > cw 160`（min-content 168 溢出盒）＋composer 134→162 挤压变高；
 * 180/200/240 全净（send 68・inputRow 60 两行设计形・status 93/85）⇒ floor 取 **170**＝min-content
 * 读数向上取整＋2 边框，⛔ 手拍孤数（正本＝本段字据）。
 *
 * 三段（`budget ＝ iw − abW − sideW − hostMin`，sideW 吃 `fitSideColumn` 的**渲染后**现值＝无环）：
 *   ① budget ≥ userW ⇒ 零动作（宽窗原样，坞吃用户的档）；
 *   ② floor ≤ budget < userW ⇒ 坞压到 budget＝给宿主让出 `EDITOR_HOST_MIN`（239＝画布最小可用链）；
 *   ③ budget < floor ⇒ 坞守 floor，宿主接受跌破 239（极端档＝与 VS Code 最小窗同形：⛔ 坞越界出屏、
 *      ⛔ 把用户开着的坞自动关掉〔R516·U4 那口「⛔ 抢手」的泉源〕）。
 * 纪律（R615/R592 同族）：`userW` 正本＝调用方 ref 记**钳前现读**（未钳时每拍刷），退窄回宽＝setSize
 * 交回那颗；dockview 布局**有**落盘腿（`IdeShell` 的 `api.toJSON()`）⇒ 钳值不得写进分档键，
 * setSize 不得污染任何持久态；首帧量不到（iw≤0／userW≤0）＝原样交回（R591 顺序教训）；
 * 同值⛔ 回写（调用处守）。 */
export const AI_DOCK_FLOOR_W = 170;

/**
 * R1039：AI 坞向左拖时的**最大宽**——必须给左侧栏留下用户自己那颗宽（`sideW`），
 * 并给编辑宿主留下 `hostMin`。旧形只有 `minimumWidth`，拖到很宽时 `fitSideColumn` 先看到
 * 一颗超大 aiW，把侧栏判成 starved/压到 221px，用户看到的「侧栏只剩终端」就是这一步。
 *
 * 空场/首帧（iw≤0）＝不设上限；可用宽连 AI 最小宽都不够时交回最小宽（窄窗由既有
 * `fitAiDockWidth` 的分段钳制与侧栏收起规则兜底）。
 */
export function aiDockMaxWidth(input: {
  iw: number;
  abW: number;
  /** 侧栏要保留的宽（侧栏关着＝0）。 */
  sideW: number;
  hostMin: number;
  /** 调用方的 AI 最小宽（IdeShell 的 AI_PANEL_MIN_WIDTH；本文件不复制常量＝单一主人）。 */
  minimum: number;
}): number | undefined {
  const { iw, abW, sideW, hostMin, minimum } = input;
  if (!(iw > 0)) return undefined;
  return Math.max(minimum, Math.round(iw - abW - Math.max(0, sideW) - hostMin));
}

export interface AiDockWidthInput {
  /** 窗口现宽（`innerWidth`）。 */
  iw: number;
  /** 活动栏现宽（现读）。 */
  abW: number;
  /** 侧栏**渲染后**现宽（＝`fitSideColumn` 输出的那颗，收起档＝0）。 */
  sideW: number;
  /** 坞的应有宽（未钳现读／ref 记的钳前档）。 */
  userW: number;
  /** 宿主地板（正本＝`EDITOR_HOST_MIN`＝239，单一主人在 sideColumnFit）。 */
  hostMin: number;
  /** 横向地板（缺省＝`AI_DOCK_FLOOR_W`＝现场 min-content 读数）。 */
  floor?: number;
}
export interface AiDockWidthResult {
  /** 交回 setSize 的坞宽。 */
  width: number;
  /** 钳制是否在咬（咬中＝约束 min 同步放到 floor，退咬＝交回 `AI_PANEL_MIN_WIDTH`）。 */
  clamped: boolean;
}

export function fitAiDockWidth(input: AiDockWidthInput): AiDockWidthResult {
  const { iw, abW, sideW, userW, hostMin } = input;
  const floor = input.floor ?? AI_DOCK_FLOOR_W;
  // ① 量不到＝原样（排在判据之前——R591 表测家法：⛔ 拿「没量到」当「已窄」闪一帧钳态）。
  if (!(iw > 0) || !(userW > 0)) return { width: userW, clamped: false };
  const budget = Math.round(iw - abW - sideW - hostMin);
  if (budget >= userW) return { width: userW, clamped: false };
  if (budget < floor) return { width: floor, clamped: true };
  return { width: budget, clamped: true };
}

/** R626／#15：坞**内**控件的横向 compact（⛔ 与 `fitAiDockWidth` 混——那钳坞本身的宽，这判坞内让位）。
 *  真窗字据 `.tmpbuild/r626-squash.out.log`：坞宽 193（480 档）composer 权限／模型 trigger 文字列
 *  挤瘪 14px（sw 22）＋消息附件路径 chip 14px（sw 112）＝R619 floor 只保 min-content 不越盒、
 *  ⛔ 保不了文字可读；坞宽 240（800 档）trigger 108px 正常 ⇒ 阈值取 **220**（240 是下缘⛔ 触发、
 *  193 是上缘必触发）。量不到＝不触发（R591 顺序教训同款）。 */
export const AI_PANEL_COMPACT_W = 220;

export function fitAiPanelCompactW(dockW: number): boolean {
  return dockW > 0 && dockW < AI_PANEL_COMPACT_W;
}
