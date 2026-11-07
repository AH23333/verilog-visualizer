/**
 * UI 拉齐批 B81：侧栏树**展开状态**持久记忆（目录 open 集——VS Code explorer 展开态对照：
 * 关掉重开树还开着上次那几层，⛔ 每次重摆一遍）。纯逻辑层（档键/读写/清——node 单测直跑；
 * ⛔ UnifiedTree/IdeShell 里再写判据）。
 *
 * 形状：per 工程根＋节（u/src/doc 三节各一本——三节的展开现场各自还原）；值＝arborist
 * OpenMap（{ [dirId]: true }——只写真开着的；合上的不落账＝档天然瘦身）。「折叠全部」
 * ＝用户明确全收 ⇒ clearTreeOpenBooks 按根前缀清三颗（重开也全收——语义一致）。
 * 目录数天然有限（用户手开的几层），⛔ LRU 帽；坏档＝空账（⛔ 拿异常炸渲染）。
 */

/** 档键（root::section 双段——⛔ 归一化〔同 viewStateMemory 同族纪律〕）。 */
export const treeOpenBookKey = (root: string, section: string): string => `vvh.wb.treeOpen.${root}::${section}`;

/** 读一本（坏档/缺席＝空账）。 */
export function readTreeOpenBook(root: string, section: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(treeOpenBookKey(root, section));
    if (!raw) return {};
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, boolean>) : {};
  } catch { return {}; }
}

/** 写一本（整覆——调用方已按「只留真开的」整形）。写不进＝算了（记忆档⛔ 报错脸）。 */
export function writeTreeOpenBook(root: string, section: string, openMap: Record<string, boolean>): void {
  try { localStorage.setItem(treeOpenBookKey(root, section), JSON.stringify(openMap)); } catch { /* 算了 */ }
}

/** 「折叠全部」连带清（按根前缀摘所有节——重开全收，与用户明确动作语义一致）。 */
export function clearTreeOpenBooks(root: string): void {
  try {
    const prefix = `vvh.wb.treeOpen.${root}::`;
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) doomed.push(k);
    }
    for (const k of doomed) localStorage.removeItem(k);
  } catch { /* 算了 */ }
}
