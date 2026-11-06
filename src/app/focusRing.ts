/**
 * UI 拉齐批 B8a：F6 焦点环（VS Code「Focus Next/Previous Part」最小正形）。
 *
 * 环序（照 VS Code，⛔ 自发明）：活动栏 → 侧栏 → 编辑区 → 底面板 → 状态栏，
 * 不在场的段（侧栏收起/面板收起）自动跳过；Shift+F6 反向。
 * 焦点落点（每段一颗目标选择器，⛔ 只把框移过去不给真焦点）：
 *   · 活动栏/状态栏＝第一颗按钮；侧栏＝输入框优先（搜索面）否则第一颗按钮；
 *   · 编辑区＝Monaco 输入面优先（源码格＝真文本焦点），否则活动 tab，再否则容器本体
 *     （IdeShell 给 .ide-editor-main 挂了 tabIndex=-1＝可程序聚焦的兜底——⛔ 焦点掉进虚空）；
 *   · 底面板＝当前 tab 钮。
 * 当前段判定＝activeElement 落在哪颗容器锚里；body 聚焦（无段）＝正向去首段、反向去末段。
 * 纯逻辑（环序算子/容器表）与 DOM 执行分开——算子 node 单测直跑。
 */

/** 一颗环段的容器锚与目标选择器（容器不在场＝整段跳过）。 */
export interface RingPart { id: string; container: string; target: string }

/** 环段表（序即环序——⛔ 第二处再列一遍）。 */
export const FOCUS_RING: readonly RingPart[] = [
  { id: 'activitybar', container: '[data-workbench-activitybar]', target: 'button' },
  { id: 'sidebar', container: '[data-workbench-sidebar]', target: 'input, button' },
  { id: 'editor', container: '[data-workbench-editor]', target: '.monaco-editor textarea, .dv-tab' },
  { id: 'panel', container: '[data-workbench-panel-area]', target: '.vv-bp-tab' },
  { id: 'statusbar', container: '[data-workbench-statusbar]', target: 'button' },
] as const;

/** 下一颗段下标（当前 -1＝无段：正向 0、反向末颗；环绕）。 */
export function nextRingIndex(count: number, cur: number, backward: boolean): number {
  if (count <= 0) return -1;
  if (cur < 0) return backward ? count - 1 : 0;
  return (cur + (backward ? -1 : 1) + count) % count;
}

/** F6 执行（backward＝Shift）。目标选不中＝退容器本体（需可程序聚焦——IdeShell 已挂 tabIndex）。 */
export function focusNextPart(backward: boolean): void {
  const available = FOCUS_RING.filter((c) => document.querySelector(c.container));
  if (available.length === 0) return;
  const ae = document.activeElement;
  const cur = available.findIndex((c) => ae && document.querySelector(c.container)?.contains(ae));
  const part = available[nextRingIndex(available.length, cur, backward)];
  if (!part) return;
  const container = document.querySelector<HTMLElement>(part.container);
  const el = container?.querySelector<HTMLElement>(part.target) ?? container;
  el?.focus();
}
