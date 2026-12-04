/**
 * R667at：窄控件里的显示宽折字。ASCII 记 1、其余记 2；超上限截断补「…」。
 * 原生 select/button 不做按字省略，长 id 会被拦腰截成半颗字。
 */
export function shortForWidth(full: string, maxUnits = 12): string {
  let units = 0;
  let out = '';
  for (const ch of full) {
    const cp = ch.codePointAt(0) ?? 0;
    const w = cp < 0x100 ? 1 : 2;
    if (units + w > maxUnits) return `${out}…`;
    out += ch;
    units += w;
  }
  return out;
}
