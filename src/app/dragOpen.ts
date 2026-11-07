/**
 * R421／批次⑫-A③：「拖到编辑区＝打开」（VS Code 同款）的页内拖拽共享态。
 * 为什么住模块级单例：拖拽源在 UnifiedTree（侧栏），落点在 IdeShell 的 .ide-editor-host——
 * 两颗隔三层组件，⛔ 透传回调链；ExplorerOps 剪贴板同款先例（同窗口一份，跨窗天然隔离＝
 * 页内拖拽本来就出不了这个 webview）。
 * 只装**统一树叶（文件）rel**：目录行/注伪行在 dragstart 就被滤掉（拖文件夹到编辑区＝no-op，
 * VS Code 同款）；外部文件拖入⛔ 走这条链——由窗级兜底接管（见 installExternalDropGuard）。
 */
import { showNotice } from './notice';
import { t } from '../i18n';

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

/** 审查 C1：外部 OS 文件拖入的窗级兜底。tauri.conf `dragDropEnabled:false`（页内 HTML5 拖拽的前提）
 *  ⇒ wry 不注册文件落点接管，WebView2 缺省行为＝**导航到 file://**（整个 SPA 卸载、未保存工作全丢）。
 *  本文件旧注释曾写「外部文件拖入……desk 侧 files 事件另一回事」——修复前全仓现读：src 与 src-tauri
 *  两侧 grep `onDragDropEvent|file-drop|onFileDrop` 零命中，那颗消费端**不存在**（未真机复现导航，
 *  但缺省导航是 WebView2 文档行为，拦一道是 VS Code/Electron 同款防线）。
 *  判据＝`dataTransfer.types` 含 `Files`（页内拖拽只有自定义 MIME，恒不含——editor host 的 useDrop
 *  链不受影响）；拦法＝dragover 期 preventDefault＋`dropEffect='none'`（not-allowed 光标＝诚实
 *  「不能落」，非法落点的 VS Code 同款脸），drop 再兜一道＋一句告知。返回拆卸闭包（测试用）。
 *  B72：两区自理让路——资源管理器节（data-workbench-section="u"）与编辑器区（.ide-editor-host）
 *  自己接 OS 文件拖放（externalDrop.ts 拷入/打开链），本兜底只盖其余窗口面（⛔ 抢两区的枪）。 */
export function installExternalDropGuard(host: Pick<Window, 'addEventListener' | 'removeEventListener'>): () => void {
  const isOsFileDrag = (e: Event): boolean => {
    const dt = (e as DragEvent).dataTransfer;
    return !!dt && Array.from(dt.types).includes('Files');
  };
  const inHandledZone = (e: Event): boolean => {
    const el = e.target as HTMLElement | null;
    return !!el?.closest?.('[data-workbench-section="u"], .ide-editor-host');
  };
  const onDragOver = (e: Event): void => {
    if (!isOsFileDrag(e) || inHandledZone(e)) return;
    e.preventDefault();   // ⛔ WebView2 缺省导航（导航＝卸载整窗）
    (e as DragEvent).dataTransfer!.dropEffect = 'none';
  };
  const onDrop = (e: Event): void => {
    if (!isOsFileDrag(e) || inHandledZone(e)) return;
    e.preventDefault();
    showNotice(t('系统文件请拖到侧栏「资源管理器」（拷进来）或编辑区（拷进来并打开）——窗口其余位置不接受拖放。'), { severity: 'warn' });
  };
  host.addEventListener('dragover', onDragOver);
  host.addEventListener('drop', onDrop);
  return () => { host.removeEventListener('dragover', onDragOver); host.removeEventListener('drop', onDrop); };
}
