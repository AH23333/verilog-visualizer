/**
 * UI 拉齐批 B80：编辑器 viewState **持久**记忆（光标/滚动/折叠——Monaco saveViewState 一把全包）。
 *
 * VS Code 对照（「每次都要重新摆一遍」的收口）：每文件 viewState 记忆——关 tab／关窗重开，
 * 回到「正在读的地方」。R423 那对 saveViewState/restoreViewState 是**内存瞬态**（重载一枪用），
 * 本档是 **localStorage 持久**（跨关格/跨窗口重启）。纯逻辑层（档读写/LRU 修剪/键名——
 * node 单测直跑；⛔ 壳里再写判据）。
 *
 * 分档与帽：
 *  · per 工程根（journalRootOf 同族——同 rel 跨工程 ⛔ 串档〔'src/top.v' 在哪个根下是哪家〕）；
 *  · LRU 200 帽（Object.keys 插入序＝账序；写＝删旧插尾触碰，超帽摘头——localStorage 5MB
 *    预算的诚意；viewState 一颗 ≈ 百字节级，200 颗 ≈ 几十 KB）。
 */

/** 单档容量帽（超出摘最旧）。 */
export const VIEWSTATE_CAP = 200;

/** 档键（root 原样进键——不同根天然分档；⛔ 归一化〔大小写/斜杠——宿主真源什么样就什么样〕）。 */
export const viewStateBookKey = (root: string): string => `vvh.wb.viewState.${root}`;

/** 读整本账（坏档/缺席＝空账——⛔ 拿异常炸调用方）。 */
export function readViewStateBook(root: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(viewStateBookKey(root));
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
}

/** 读一颗（缺席＝null）。 */
export function readViewState(root: string, path: string): unknown | null {
  const book = readViewStateBook(root);
  return Object.prototype.hasOwnProperty.call(book, path) ? book[path] : null;
}

/** 写一颗（LRU：删旧插尾＝触碰；超帽摘最旧）。写不进＝算了（记忆档⛔ 报错脸）。 */
export function writeViewState(root: string, path: string, state: unknown): void {
  try {
    const book = readViewStateBook(root);
    if (Object.prototype.hasOwnProperty.call(book, path)) delete book[path];
    book[path] = state;
    const keys = Object.keys(book);
    if (keys.length > VIEWSTATE_CAP) for (const k of keys.slice(0, keys.length - VIEWSTATE_CAP)) delete book[k];
    localStorage.setItem(viewStateBookKey(root), JSON.stringify(book));
  } catch { /* 记忆档存不上＝下次重摆——⛔ 报错脸 */ }
}
