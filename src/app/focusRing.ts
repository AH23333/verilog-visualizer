/**
 * UI 拉齐批 B8a：F6 焦点环（VS Code「Focus Next/Previous Part」最小正形）。
 *
 * 环序（照 VS Code，⛔ 自发明）：活动栏 → 侧栏 → 编辑区 → 底面板 → AI 辅助栏 → 状态栏，
 * 不在场的段（侧栏收起/面板收起/辅助栏收起）自动跳过；Shift+F6 反向。
 * 焦点落点（每段一颗目标选择器，⛔ 只把框移过去不给真焦点）：
 *   · 活动栏/状态栏＝第一颗按钮；侧栏＝输入框优先（搜索面）否则第一颗按钮；
 *   · 编辑区＝Monaco 输入面优先（源码格＝真文本焦点），否则活动 tab，再否则容器本体
 *     （IdeShell 给 .ide-editor-main 挂了 tabIndex=-1＝可程序聚焦的兜底——⛔ 焦点掉进虚空）；
 *   · 底面板＝当前 tab 钮；
 *   · AI 辅助栏（R582）＝composer 输入面优先，否则第一颗钮——真窗 `p101 gate key F6` 八拍实测旧环序
 *     只在「状态栏→活动栏→侧栏→编辑区」四拍绕圈、`activeElement` 从不落进面板（面板明明开着），
 *     键盘用户要到 AI 面板输入框只能从菜单栏一路 Tab 三十多拍。按 VS Code 同一惯例把辅助栏进环，
 *     落点选输入面（⛔ 只把框移过去不给真焦点＝到面板却打不了字，与 B81 那颗 Monaco 诱饵同一维）。
 * 当前段判定＝activeElement 落在哪颗容器锚里；body 聚焦（无段）＝正向去首段、反向去末段。
 * 纯逻辑（环序算子/容器表）与 DOM 执行分开——算子 node 单测直跑。
 */

/** 一颗环段的容器锚与目标选择器（容器不在场＝整段跳过）。 */
export interface RingPart { id: string; container: string; target: string }

/** 环段表（序即环序——⛔ 第二处再列一遍）。 */
export const FOCUS_RING: readonly RingPart[] = [
  { id: 'activitybar', container: '[data-workbench-activitybar]', target: 'button' },
  { id: 'sidebar', container: '[data-workbench-sidebar]', target: 'input, button' },
  // B81：编辑区落点跟 Monaco 0.57 输入面换代——.native-edit-context（contenteditable）才是真身；
  // 旧目标 .monaco-editor textarea 在 0.57 是 readonly+tabindex-1 的 IME 诱饵（nativeEditContext.js
  // L74 在案），F6 落在诱饵上＝焦点到编辑区却打不了字（B79 探针实锤过的同一颗雷）。
  { id: 'editor', container: '[data-workbench-editor]', target: '.native-edit-context, .dv-tab' },
  { id: 'panel', container: '[data-workbench-panel-area]', target: '.vv-bp-tab' },
  // R582：AI 辅助栏进环（真窗 F6 实测旧环从不进面板）。落点 textarea 优先＝F6 之后能直接打字。
  { id: 'aibar', container: '[data-workbench-ai-panel]', target: 'textarea, button' },
  { id: 'statusbar', container: '[data-workbench-statusbar]', target: 'button' },
] as const;

/** 下一颗段下标（当前 -1＝无段：正向 0、反向末颗；环绕）。 */
export function nextRingIndex(count: number, cur: number, backward: boolean): number {
  if (count <= 0) return -1;
  if (cur < 0) return backward ? count - 1 : 0;
  return (cur + (backward ? -1 : 1) + count) % count;
}

/**
 * 段内落点＝`target` 的**按序候选**（逗号分，先命中的那颗赢）。
 * R582：本文件头注与侧栏那颗一直写「输入框优先，否则第一颗按钮」，旧形却一次
 * `querySelector('textarea, button')`——CSS 选择器列表交的是**文档序**第一颗，⛔ 类型优先级。
 * 真窗 F6 实测＝AI 辅助栏进环后 F6 落在面板顶部那颗「搜索会话」钮上（到面板却打不了字，
 * 与 B81 那颗 Monaco IME 诱饵同一维）。改成按候选序试，代码与文档对齐（⛔ 改环序⛔ 改落点表）。
 */
export function pickRingTarget(host: { querySelector(sel: string): Element | null }, target: string): HTMLElement | null {
  for (const sel of target.split(',').map((s) => s.trim()).filter(Boolean)) {
    const hit = host.querySelector(sel);
    if (hit) return hit as HTMLElement;
  }
  return null;
}

/** F6 执行（backward＝Shift）。目标选不中＝退容器本体（需可程序聚焦——IdeShell 已挂 tabIndex）。 */
export function focusNextPart(backward: boolean): void {
  const available = FOCUS_RING.filter((c) => document.querySelector(c.container));
  if (available.length === 0) return;
  const ae = document.activeElement;
  // B81：嵌套域取**最深**匹配（⛔ 环序首配）：底面板区嵌在编辑器宿主里（.ide-editor-host ⊃
  //  [data-workbench-panel-area]）——焦点在面板 tab 时按环序首配永远判成「在编辑区」，
  //  下一步永远回面板 tab＝原地打转（F6 环卡死的真机实锤）。最深匹配才认得出「我在面板」。
  let cur = -1;
  for (let i = 0; i < available.length; i++) {
    if (ae && document.querySelector(available[i].container)?.contains(ae)) cur = i;
  }
  const part = available[nextRingIndex(available.length, cur, backward)];
  if (!part) return;
  const container = document.querySelector<HTMLElement>(part.container);
  const el = (container ? pickRingTarget(container, part.target) : null) ?? container;
  el?.focus();
}
