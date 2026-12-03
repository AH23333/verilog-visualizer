/**
 * UI 拉齐批 B10：Ctrl+Tab MRU 切换器的**弹层皮**（VS Code quick navigate 形——居中浮层・选中高亮）。
 *
 * 纯皮无账：MRU 序/循环光标全住 mruSwitcher.ts（手势状态是模块级事实，⛔ React state 第二颗真源），
 * 本组件只吃壳组装好的 props（items＋index）。无交互——鼠标点不点是 VS Code 原样的不做
 * （它是纯键盘手势的瞬时指示器，松开 Ctrl 即灭）。
 */
import { t } from '../i18n';

export interface MruSwitcherItem { id: string; title: string }

export default function MruOverlay({ items, index }: { items: MruSwitcherItem[]; index: number }) {
  return (
    <div className="ide-mru-mask" data-workbench-mru>
      <div className="ide-mru" role="listbox" aria-label={t('最近使用的编辑器')}>
        {items.map((it, i) => (
          <div key={it.id} role="option" aria-selected={i === index}
            className={'ide-mru-row' + (i === index ? ' ide-mru-row-active' : '')}
            data-workbench-mru-row>
            <span className="codicon codicon-file" aria-hidden="true" />
            <span className="ide-mru-title">{it.title}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
