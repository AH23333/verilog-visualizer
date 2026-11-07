/** 欢迎页清单的呈现序（P2 定案：大工程里宿主字典序让 `src/blk…` 全排在根层 `top.v` 前——
 *  2403 颗时根层文件排到清单帽外，连「展开其余」都够不着）。**根层优先、同层保持宿主原序**
 *  （稳定——⛔ 再发明一套字母序，那是宿主 scan_rels 的地盘）。
 *  ⚠ 只动**呈现序**：颗数真话照旧吃宿主 total/truncated（R172 判据——⛔ 由卡片数自己算）；
 *  帽外的东西排序变不出来，那条归脚注的直达指引（资源管理器树／Ctrl+P 走全量真树）。
 *  纯算子（node 单测直跑——⛔ 组件里再写第二份）。 */
export function rootFirst(items: readonly string[]): string[] {
  return items
    .map((p, i) => ({ p, i, d: p.split('/').length - 1 }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .map((x) => x.p);
}
