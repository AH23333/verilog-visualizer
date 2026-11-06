/**
 * UI 拉齐批 B32：编辑器预览 tab（VS Code 招牌——资源管理器单击＝预览，斜体标题；
 * 编辑／双击／正式打开＝转正）。台账与判定住这颗纯逻辑（⛔ React state 第二颗——
 * 开格主人 openSource 与 SourcePanel 脏标记、TabMenu 三处都要问它）。
 *
 * 口径（照 VS Code，⛔ 自发明）：
 *   · 全局同一时刻**至多一颗**预览格（源码格域；doc/canvas 是单例/少例⛔ 硬套）；
 *   · 新预览开＝旧预览**被替换**（关旧开新——VS Code 的 single preview slot 语义；
 *     旧预览此刻必干净：编辑即转正，脏着的预览不存在）；
 *   · 转正（pin）四路：①同路径正式打开（双击/Enter/快开/搜索/问题行/拖拽）②编辑
 *     （model 脏）③tab 右键「保持打开」④双击 tab；
 *   · 预览格被关（用户中键/右键/替换）＝台账清——格都没了旗标不留；
 *   · 重载不还原预览态（R383 布局档只存面板族——VS Code 重启后预览态同样不保证，
 *     诚实裁剪，⛔ 给档加第二套旗标）。
 */
let previewId: string | null = null;
const listeners = new Set<() => void>();

const notify = (): void => { for (const cb of listeners) cb(); };

/** 台账拍订阅（IdeShell 的 tab class 同步腿——⛔ 轮询）。 */
export function subscribePreview(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function currentPreviewId(): string | null {
  return previewId;
}

export function isPreview(id: string): boolean {
  return previewId === id;
}

/** 立旗（新预览格建好后）；已是这颗＝no-op（⛔ 空转 notify 刷屏）。 */
export function markPreview(id: string): void {
  if (previewId === id) return;
  previewId = id;
  notify();
}

/** 转正（编辑/正式打开/保持打开/双击 tab 四路同颗）；不是当前预览＝no-op。 */
export function pinPreview(id: string): void {
  if (previewId !== id) return;
  previewId = null;
  notify();
}

/** 清旗（预览格被关——onDidRemovePanel 的收端；id 缺省＝无条件下岗，换根清场用）。 */
export function clearPreview(id?: string): void {
  if (id !== undefined && previewId !== id) return;
  if (previewId === null) return;
  previewId = null;
  notify();
}

/** 换预览的关旧判定：旧预览在场且≠新格＝交旧 id（壳侧 api.close()）；其余＝null 不关。
 *  旧 id 恰是新 id（同路径再预览）＝原位复用，⛔ 自己关自己。 */
export function planPreviewSwap(cur: string | null, next: string): string | null {
  return cur !== null && cur !== next ? cur : null;
}
