/**
 * R666s（c16）：workbench webview 缺省右键菜单闸（VS Code/Electron 同款防线）。
 * 定罪：app.html 侧此前零 document 级 contextmenu 拦（画布 CanvasApp 有域级形〔onContextMenu
 * preventDefault〕，工作台空处——标题栏/命令中心/侧栏空白/状态栏——右击直出 WebView2 原生
 * 「刷新/打印/检查」菜单＝生产界面渗浏览器操作面＋devtools 入口。
 * 拦法＝document **bubble 相** preventDefault（⛔ capture：capture 抢在组件前＝绞杀页内
 * 自绘菜单——tab/终端/统一树/QuickInput 各家 contextmenu 先行处理，事件到得了这里时
 * 菜单已弹；本闸只吃缺省菜单）。
 * R666t（c17）豁免：**输入域不拦**——input/textarea/[contenteditable] 的 Chromium 原生
 * 菜单＝「剪切/复制/粘贴」日常链（改名框/搜索框/命令中心全选粘贴全靠它）；一刀切＝
 * 可用性倒退（c16 自连坐账收口）。VS Code 输入位右击同样有剪贴链（自绘形），我们吃原生＝
 * 最小刀。画布/编辑器 ⛔ 受影响（非输入域照拦；Monaco 自绘菜单先行无伤）。
 * dragOpen installExternalDropGuard 同款形：返回拆卸闭包（测试用）。
 */
function isEditableTarget(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  if (!t || typeof t.closest !== 'function') return false;
  return !!t.closest('input, textarea, [contenteditable]:not([contenteditable="false"])');
}

export function installContextMenuGuard(
  host: Pick<Document, 'addEventListener' | 'removeEventListener'>,
): () => void {
  const onContextMenu = (e: Event): void => { if (!isEditableTarget(e.target)) e.preventDefault(); };
  host.addEventListener('contextmenu', onContextMenu);
  return () => host.removeEventListener('contextmenu', onContextMenu);
}
