/**
 * R456／报障⑨：设置页的分类分组（VS Code Settings 的信息架构那一半）。
 * 纯算子（⛔ import DOM／i18n），单测可真跑；标签由面板侧用 t() 折。
 *
 * 旧形是一张按名册顺序平铺的表：compile/sandbox/bindings/agent/mcp/window/editor
 * 的键混在一起，加上「姿态诊断」几块，用户找不到要改的那颗。这里按 key 前缀分族，
 * 渲染时组首插标题并把同族排在一起（稳定排序，组内保持搜索结果原序）。
 */
export type SettingsGroupId =
  | 'appearance' | 'compile' | 'sandbox' | 'bindings' | 'agent' | 'mcp' | 'window' | 'editor' | 'keybindings' | 'other';

/**
 * 名册＝设置壳左栏 TOC 的唯一颗数真源（`SettingsWorkbench` 直接 map 它，⛔ 在壳里再抄一份族名）。
 * ⚠ `keybindings` 与 `window`/`editor` 同形＝**名册里有位置、分组流里没行**：快捷键页的行由
 *   `keybindingsPage.ts` 从命令注册表投影，⛔ 一颗配置键，所以 `settingsGroupOf` 永不回这颗
 *   （F12／U11：两脸归一＝把主人组件嵌进同一扇壳，而⛔ 再造第二套实现）。
 */
export const SETTINGS_GROUPS: readonly { id: SettingsGroupId; label: string }[] = [
  { id: 'appearance', label: '外观' },
  { id: 'compile', label: '编译' },
  { id: 'sandbox', label: '沙盒' },
  { id: 'bindings', label: '绑定' },
  { id: 'agent', label: '助手' },
  { id: 'mcp', label: 'MCP 与授权' },
  { id: 'window', label: '窗口' },
  { id: 'editor', label: '编辑器' },
  { id: 'keybindings', label: '键盘快捷键' },
  { id: 'other', label: '其它' },
];

/** key → 分组（顶层平名 `editor.*`/`files.*`/`window.*` 与 `verilogViz.*` 折叠键同认）。 */
export function settingsGroupOf(key: string): SettingsGroupId {
  const k = key.startsWith('verilogViz.') ? key.slice('verilogViz.'.length) : key;
  if (k.startsWith('compile.')) return 'compile';
  if (k.startsWith('sandbox.')) return 'sandbox';
  if (k.startsWith('bindings.')) return 'bindings';
  if (k.startsWith('agent.')) return 'agent';
  if (k.startsWith('mcp.') || k.startsWith('grants.') || k.startsWith('audit.')) return 'mcp';
  if (k.startsWith('window.')) return 'window';
  if (k.startsWith('editor.') || k.startsWith('files.')) return 'editor';
  return 'other';
}

/**
 * 稳定分组排序：同族相邻，组内保持入参原序（搜索结果按相关度/名册序排好的，别打乱）。
 * 返回「组切换标记」供渲染层插标题，⛔ 把行重排成新数组结构打断既有 data-testid。
 */
export function groupSettingRows<T extends { row: { spec: { key: string } } }>(
  rows: readonly T[],
): Array<T & { group: SettingsGroupId; groupStart: boolean }> {
  const order = new Map(SETTINGS_GROUPS.map((g, i) => [g.id, i]));
  const decorated = rows.map((r, i) => ({
    r, i, group: settingsGroupOf(r.row.spec.key),
  }));
  decorated.sort((a, b) =>
    (order.get(a.group) ?? 99) - (order.get(b.group) ?? 99) || a.i - b.i);
  return decorated.map((d, idx) => ({
    ...d.r,
    group: d.group,
    groupStart: idx === 0 || decorated[idx - 1].group !== d.group,
  }));
}
