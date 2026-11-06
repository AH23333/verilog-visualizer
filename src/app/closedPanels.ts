/**
 * UI 拉齐批 B4a：重开已关闭的编辑器（Ctrl+Shift+T）——已关格栈。
 *
 * 为什么独立一颗：栈是纯壳状态（⛔ React state——dockview onDidRemovePanel 事件推进来，
 * 命令/pop 弹出去），node 单测直跑。
 * 口径（照 VS Code，⛔ 自发明）：
 *   · 只收**编辑器族**（src: 前缀／canvas／doc／welcome——AI 面板是工具面不是编辑器，
 *     它的开合有 toggleAux 主人，⛔ 混进来）；
 *   · 同 id 去重（重复开关同一颗＝栈里只留最新一笔）；
 *   · 帽 CAP＝10（VS Code 记更多，10 够本壳用——⛔ 无界堆）；
 *   · 换根清场：suspendClosed 包住关格循环＋clearClosed——旧根的格路径在新根下是死链，
 *     ⛔ 让用户 Ctrl+Shift+T 把旧根格叫回来。
 */
export interface ClosedPanelEntry {
  id: string;
  params?: Record<string, unknown>;
  title?: string;
}

const CAP = 10;
let stack: ClosedPanelEntry[] = [];
let suspended = false;

/** 入栈判据（编辑器族四形——⛔ AI/外来 id 混栈）。 */
const isEditorPanel = (id: string): boolean =>
  id.startsWith('src:') || id === 'canvas' || id === 'doc' || id === 'welcome';

/** dockview onDidRemovePanel 的收端（同 id 去重＋帽）。 */
export function pushClosed(e: ClosedPanelEntry): void {
  if (suspended || !isEditorPanel(e.id)) return;
  stack = [...stack.filter((x) => x.id !== e.id), e].slice(-CAP);
}

/** 弹出最近一颗（空＝undefined——调用方给诚实反馈）。 */
export function popClosed(): ClosedPanelEntry | undefined {
  return stack.pop();
}

/** 现读栈顶（⛔ 弹）。 */
export function peekClosed(): ClosedPanelEntry | undefined {
  return stack[stack.length - 1];
}

/** B27：整栈投影（**新→旧**——快选清单序；只读投影⛔ 给可变引用出去被就地改）。 */
export function listClosed(): readonly ClosedPanelEntry[] {
  return [...stack].reverse();
}

/** B27：按 id 摘一颗（「打开最近关闭…」选中重开后——那颗不再在栈〔VS Code 同款〕；
 *  查无＝undefined（快选悬着期间被 Ctrl+Shift+T 弹走了——照实缺席⛔ 编一颗）。 */
export function removeClosed(id: string): ClosedPanelEntry | undefined {
  const at = stack.findIndex((x) => x.id === id);
  if (at < 0) return undefined;
  const [e] = stack.splice(at, 1);
  return e;
}

/** 清空（换根清场／测试复位）。 */
export function clearClosed(): void {
  stack = [];
}

/** 暂停入栈一段同步流程（换根的批量关格——那些不是「用户关了想重开」的格）。 */
export function suspendClosed(fn: () => void): void {
  suspended = true;
  try { fn(); } finally { suspended = false; }
}

/** 现读栈深（测试与诊断用）。 */
export function closedCount(): number {
  return stack.length;
}
