/**
 * R667pg：role="menu" 的键盘裁决（WAI-ARIA 菜单形——↑↓ 环绕、Home/End 首尾）。
 * 纯算子：count=0 或非导航键＝-1（调用方不动）；current=-1＝当前焦点不在菜单行上。
 */
export function threadMenuNext(key: string, current: number, count: number): number {
  if (count <= 0) return -1;
  if (key === 'ArrowDown') return current < 0 ? 0 : (current + 1) % count;
  if (key === 'ArrowUp') return current <= 0 ? count - 1 : current - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return -1;
}
