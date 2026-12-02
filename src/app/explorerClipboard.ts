/**
 * R666g／#232（F1 正解形态）：explorer 剪贴板独立模块。
 *
 * why 单独一档（而不是住在 ExplorerOps.tsx 里被 IdeShell 直引）：
 *  · 板账（模块级单例、根相对路径）与组装器（右键菜单/对话框/发枪）是两种东西——
 *    清板家住在账本上，⛔ 住在组装器里；
 *  · ⑨a 薄壳纪律（R452/4-① 起）钉着 IdeShell ⛔ 直持 ExplorerOps；换根序列要清板，
 *    若清板家随组装器，纪律与功能互斥——拆档后 IdeShell 只请账本，纪律不破。
 *
 * ⚠ 根相对危害（F1 定罪本体）：板里记的是**根相对**路径。同窗换根（applyRootSwap）后
 * 旧根账不清，对同名 rel 一记粘贴＝把新工程那颗真档搬走（跨工程误删级）。换根重置序列
 * 旧形清七本账独漏这一本——`resetExplorerClipboard` 进 applyRootSwap 补上。
 */

/** 板子本体：copy/cut 两态・rel 数组（VS Code 同款语义）。null＝空板。 */
export const explorerClipboard: { current: { mode: 'copy' | 'cut'; paths: string[] } | null } = { current: null };

/** 清板主人（IdeShell.applyRootSwap 点名调用；⛔ 别处不直改 explorerClipboard.current）。 */
export function resetExplorerClipboard(): void { explorerClipboard.current = null; }
