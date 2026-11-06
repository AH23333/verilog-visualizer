/**
 * UI 拉齐批 B4b：前进/后退（Alt+←/→）——编辑器激活历史台账。
 *
 * 为什么独立一颗：历史是纯壳状态（⛔ React state——dockview onDidActivePanelChange 推进来，
 * 命令弹出焦点去），node 单测直跑。
 * 语义（照 VS Code 导航栈，⛔ 自发明）：
 *   · 推进＝激活事件去重记：**与当前指针位同格＝no-op**——这条顺带解决「导航引发的记录」：
 *     back() 聚焦旧格触发激活事件，读到的恰是指针位那颗 ⇒ no-op ⇒ **forward 栈不被吃掉**
 *     （⛔ 挂 suppress 旗——focus 事件时序押注不保险，幂等去重才是判据）；
 *   · 新记录＝截掉指针后的 forward 段再压顶；
 *   · 指针指向「当前格」：back()＝指针退一步交那颗，forward()＝进一步；
 *   · AI 面板（工具面）⛔ 入账（编辑器历史念编辑器——点进 AI 输入框不算「去了哪」）；
 *   · 已关的格＝导航时**由调用方跳过**（台账不订阅关格事件——订阅＝第二套真源；
 *     壳侧 getPanel 现查，查无＝继续退/进）；
 *   · 帽 CAP＝50（⛔ 无界堆）；换根＝clearNav（旧根格全是死链）。
 */
export interface NavEntry { panelId: string }

const CAP = 50;
let entries: NavEntry[] = [];
/** 指针＝「当前格」在栈里的下标（-1＝空栈）。 */
let cursor = -1;

/** 激活事件收端（去重 no-op 见档头）。 */
export function navRecord(panelId: string): void {
  if (!panelId || panelId === 'ai') return;
  if (entries[cursor]?.panelId === panelId) return;
  entries = entries.slice(0, cursor + 1);
  entries.push({ panelId });
  if (entries.length > CAP) entries = entries.slice(-CAP);
  cursor = entries.length - 1;
}

/** 后退一步（栈底＝null 静默——VS Code 同款）。 */
export function navBack(): NavEntry | null {
  if (cursor <= 0) return null;
  cursor -= 1;
  return entries[cursor];
}

/** 前进一步（栈顶＝null 静默）。 */
export function navForward(): NavEntry | null {
  if (cursor >= entries.length - 1) return null;
  cursor += 1;
  return entries[cursor];
}

/** 现读能不能退/进（UI 勾态／测试）。 */
export function canNavBack(): boolean { return cursor > 0; }
export function canNavForward(): boolean { return cursor >= 0 && cursor < entries.length - 1; }

/** 清空（换根清场／测试复位）。 */
export function clearNav(): void {
  entries = [];
  cursor = -1;
}
