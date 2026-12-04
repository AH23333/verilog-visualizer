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

/** R667wz：册子挂在滚动宿主**底部**时，`scrollIntoView({block:'nearest'})` 只认整颗矩形，
 *  册子底超宿主 16px 也常只滚 1px（真窗：host 71–438、册 274.8–454.3、scrollTop 1）。
 *  这里只算「把册子底送进宿主下内距」所需的向下滚动；向上滚仍走原语义。
 *  册子比宿主高时，最多滚到册顶离宿主顶 `inset`——标题/收起必须留在窗内。
 */
export function revealDelta(hostTop: number, hostBottom: number, rootTop: number, rootBottom: number, inset = 8): number {
  if (![hostTop, hostBottom, rootTop, rootBottom, inset].every(Number.isFinite)) return 0;
  const below = rootBottom - (hostBottom - inset);
  if (below > 0) {
    const maxDown = Math.max(0, rootTop - hostTop - inset);
    return Math.min(below, maxDown);
  }
  const above = hostTop + inset - rootTop;
  return above > 0 ? -above : 0;
}
