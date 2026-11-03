/**
 * R421／批次⑫-A③：「拖到编辑区＝打开」（VS Code 同款）的页内拖拽共享态。
 * 为什么住模块级单例：拖拽源在 UnifiedTree（侧栏），落点在 IdeShell 的 .ide-editor-host——
 * 两颗隔三层组件，⛔ 透传回调链；ExplorerOps 剪贴板同款先例（同窗口一份，跨窗天然隔离＝
 * 页内拖拽本来就出不了这个 webview）。
 * 只装**统一树叶（文件）rel**：目录行/注伪行在 dragstart 就被滤掉（拖文件夹到编辑区＝no-op，
 * VS Code 同款）；外部文件拖入⛔ 走这条链（desk 侧 files 事件另一回事）——editor host 判据
 * 「页内拖拽态非空」才 preventDefault，缺省不吞外部拖放。
 */
let leafRels: string[] = [];

/** UnifiedTree 行 dragstart 写（树叶 rel 数组；⛔ 含目录/注伪行）。 */
export function setDraggingLeaves(rels: string[]): void { leafRels = rels; }
/** IdeShell editor host 读（dragover 判可否落＋drop 取开格清单）。 */
export function getDraggingLeaves(): string[] { return leafRels; }
/** drop/dragend 清（拖拽结束无论成败——残留态会让下一次外部拖放被误吞）。 */
export function clearDraggingLeaves(): void { leafRels = []; }

/** 点击/拖放开格分流判据（统一树 onActivate 与 editor host onDrop 的同一颗主人）：
 *  .djs＝画布文档格，其余＝源码格。域外文件＝源码格里的宿主诚实脸（「红灯上报①」退路同款）。 */
export function isDocRel(rel: string): boolean { return /\.djs$/i.test(rel); }
