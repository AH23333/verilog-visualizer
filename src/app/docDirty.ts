/**
 * UI-PENDING-61-2：壳内 `.djs` 文档格的脏态/保存代 理登记处。
 *
 * 文档格的正文与保存链在 DocApp 里（画布 commit 即推宿主），DocPanel 只包一层；
 * 关闭守卫的通用判据是标题 `● `，但 DocApp 没有 Monaco model，不能走 SourcePanel 的
 * Ctrl+S 合成链。这个模块把「这颗 panel 现在脏不脏 / 能不能存成」交给 DocPanel 注册，
 * closeGuard 只读这一份登记——⛔ 壳里再长第二套文档保存逻辑。
 */
export interface DocDirtyEntry {
  dirty: () => boolean;
  save: () => Promise<boolean>;
}

const entries = new Map<string, DocDirtyEntry>();

export function registerDocDirty(panelId: string, entry: DocDirtyEntry): () => void {
  entries.set(panelId, entry);
  return () => {
    if (entries.get(panelId) === entry) entries.delete(panelId);
  };
}

export function docPanelDirty(panelId: string): boolean {
  return entries.get(panelId)?.dirty() === true;
}

/** 有登记＝这颗是壳内文档格；调用方据此决定走文档自己的保存链还是 Ctrl+S 合成链。 */
export function saveDocPanel(panelId: string): Promise<boolean> | null {
  const entry = entries.get(panelId);
  return entry ? entry.save() : null;
}
