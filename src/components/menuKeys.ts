/** 菜单键序算子（4-③ 全键盘：↑/↓ 循环走、Home/End 到边——纯算子，⛔ 组件里再写第二份）。
 *  cur<0＝焦点还没进菜单：↓ 落首、↑ 落尾（方向感的直觉）；count≤0 恒 -1（⛔ 摸空气）。 */
export function nextMenuIndex(count: number, cur: number, key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'): number {
  if (count <= 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown') return cur < 0 ? 0 : (cur + 1) % count;
  return cur < 0 ? count - 1 : (cur - 1 + count) % count;
}
