/**
 * UI 拉齐批 B11：禅模式（VS Code Zen Mode 的**布局级**最小面）——纯逻辑层（⛔ React/DOM，node 单测直跑）。
 *
 * 口径（照 VS Code zenMode 配置族，⛔ 自发明）：
 *   · 收**四区 chrome**：活动栏／侧栏／底面板／状态栏——渲染层覆盖（zen 时⛔ 渲染），
 *     ⛔ 拿 sideOpen/panelOpen 开刀（set 它＝退出 Zen 后用户布局态丢了——「进一趟 Zen 布局被没收」的新病）；
 *   · 标题栏**保留**：窗口控制（min/max/close）全住那行——隐了没法关窗。真全屏＋隐标题栏
 *     ＝停手报区（要 Rust fullscreen op），本块只落布局级，页内文案照实说；
 *   · 退出手势＝**Esc Esc 连击**（VS Code 原语义）；进/出同一颗 toggle 命令（palette／「查看」菜单）。
 *     ⛔ 单击 Esc 退——单击是浮层（quickInput/菜单/MRU 取消）的既有语义，抢了＝处处误退；
 *   · dockview 内容格（源码/画布/AI 坞）⛔ 动——Zen 收的是工作台 chrome，不是用户的格。
 */

/** Esc Esc 连击窗口（ms——VS Code zenMode 的双 Esc 手感）。 */
export const ZEN_ESC_WINDOW_MS = 500;

/** 双 Esc 判定（prev＝上一击时间戳〔-1＝无〕，now＝本击时间戳）：窗内＝true。 */
export function isDoubleEsc(prev: number, now: number): boolean {
  return prev >= 0 && now - prev <= ZEN_ESC_WINDOW_MS;
}

/** localStorage 档键（UI 临时态——与侧宽/面板高同档；⛔ 进设置持久层）。 */
export const ZEN_LS_KEY = 'vvh.wb.zen';

/** 读档（缺档/读不出＝false——⛔ 拿异常炸框架，theme 同款纪律）。 */
export function readZenPref(): boolean {
  try { return localStorage.getItem(ZEN_LS_KEY) === '1'; } catch { return false; }
}

/** 写档（写不出＝算了——临时态存不上不是错）。 */
export function writeZenPref(zen: boolean): void {
  try { localStorage.setItem(ZEN_LS_KEY, zen ? '1' : '0'); } catch { /* 算了 */ }
}
