/** R611（c86）：检查点册子的高度帽——按**会话视口现高**算，不再死吃 440。
 *
 *  案发：真窗 `[data-vv-cp-inbox]` 高 600，父滚动视口只有 381；打开时
 *  `scrollIntoView({block:'nearest'})` 把册子顶到 top −57px，标题/收起/说明全在窗外，
 *  首帧只剩第 16 行往下。册子内部还套一层 440 内滚，形成双滚动。
 *
 *  口径：`chrome`＝册子总高 − 名册盒高（头、说明、内距、框外提示），
 *  `avail = hostH − chrome − inset`；地板 90＝至少一整行钮族。
 *  `varMax` 是 `--ai-inbox-rows-max`（compact 坞另有更小帽）——两帽取小。
 *  量不到 host（0/负）＝null，调用处回落到原有 CSS var，⛔ 拿「没量到」当「已矮」。
 */
export const CP_ROWS_FLOOR = 90;
export const CP_FIT_INSET = 16;

export function fitCheckpointRows(hostH: number, chrome: number, varMax: number | null): number | null {
  if (!(hostH > 0) || !(chrome >= 0)) return null;
  const base = varMax && varMax > 0 ? varMax : 440;
  return Math.max(CP_ROWS_FLOOR, Math.min(base, Math.floor(hostH - chrome - CP_FIT_INSET)));
}
