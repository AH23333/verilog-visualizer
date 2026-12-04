import { useState } from 'react';
import SettingsPanel from './SettingsPanel';
import { t } from '../i18n';

/**
 * R200／#120 前半：设置那块的脸＋它的入口，收成**一颗**组件。
 *
 * 为什么要一颗而不是两处各写一遍：桌面上有两块画布页（`index.html`＝编译画布、`doc.html`＝文档画布），
 * 而"用户在哪页都该看得见自己配的开关"是这张脸的全部意义——只挂在其中一页＝另一页又是⛔ 出声
 * （#141「有话而上不了屏」那一族的反面：有屏而够不着）。两处手写＝两份会漂移的坐标与文案。
 *
 * 锚点⛔ 用上屏文案认元素（束11／#153 的教训：改一句文案就断整档活闸），入口与面板都带 `data-testid`。
 */
export default function SettingsDock({ top = 104 }: { top?: number }) {
  const [open, setOpen] = useState(false);
  if (open) return <SettingsPanel onClose={() => setOpen(false)} />;
  return (
    <button type="button"
      onClick={() => setOpen(true)}
      data-testid="settings-entry"
      title={t('设置')}
      style={{
        position: 'absolute', top, right: 8, zIndex: 46,
        width: 36, height: 36, borderRadius: '50%', cursor: 'pointer',
        background: 'var(--vscode-input-background, #3c3c3c)',
        color: 'var(--vscode-editor-foreground, #ddd)', border: 'none', fontSize: 12,
      }}
    >⚙</button>
  );
}
