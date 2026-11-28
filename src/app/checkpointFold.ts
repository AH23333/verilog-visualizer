/**
 * R589（D）：检查点名册「滚出框外那几颗」的纯判据。
 *
 * 立案读数（真窗 1920×1152，`.tmpbuild/r589-base.log` 的 cp-read-1/2）：坞体内 `data-vv-cp-rows` 是
 * `maxHeight:360 + overflow:auto` 的内滚盒，而行距实测 **132px**（钮排 y=716/848/981/1113）⇒ 360px 只装得下
 * **2.7 行**。第 3 颗起就落在可见框外，而旧脸上没有任何东西说得出「还有几颗、还能滚」——
 * 用户看到的是一张只有两颗的册子，剩下的靠猜（这颗与 #15 那条「坞格看不全」同族）。
 *
 * 判据抽成 .ts：组件档⛔ 被单测直接 import（house 现例），纯函数才能真跑各形状。
 */

/** 一行的下缘超过可见折线（含 `tol` 容差）＝这颗在框外。`rowBottoms` 由调用方现量（⛔ 假设行距）。 */
export function rowsBelowFold(rowBottoms: readonly number[], fold: number, tol = 2): number {
  return rowBottoms.filter((b) => Number.isFinite(b) && b > fold + tol).length;
}

/** 名册没到场（null）／空册＝⛔ 提示「还有几颗」（没数可报）。 */
export function foldHintCount(listLen: number, below: number): number {
  return listLen > 0 && below > 0 ? Math.min(below, listLen) : 0;
}
