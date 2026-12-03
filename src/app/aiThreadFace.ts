/**
 * R667ar：会话下拉只有 118px，原生 select 不会自己加省略号，长标题会被拦腰截成
 * 「在当前路径下的 ?」。这里按显示宽度折一颗短脸：ASCII 记 1、其余记 2，超 12 单位就
 * 截断补「…」；完整标题仍进 select 的 title，下拉展开时也能读全。
 */
export function threadFaceTitle(full: string, maxUnits = 12): string {
  let units = 0;
  let out = '';
  for (const ch of full) {
    const w = /[\x00-\xff]/.test(ch) ? 1 : 2;
    if (units + w > maxUnits) return `${out}…`;
    out += ch;
    units += w;
  }
  return full;
}
