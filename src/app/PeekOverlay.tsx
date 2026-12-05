/**
 * UI 拉齐批 B66：Peek 浮层的脸（每源码格挂一颗，按 originId 认领——⛔ 全局一颗挂壳根：
 * 锚点坐标是 pane 坐标系，挂错格＝浮层错位到别的分栏）。
 *
 * 纯皮无账：会话/采集/跳转全住 peekView.ts（模块级单例＋订阅——⛔ React state 第二颗真源）。
 * 键盘（↑/↓/Enter/Esc）＝window capture 抢先（Monaco 的键监听在 textarea 冒泡相——capture 先收，
 * preventDefault＋stopPropagation 防光标跟着跑；B63 捕获态同款手法）。跳转＝peekView.jumpSelectedPeek
 * （ideBus 总线——⛔ 这里自己摸 openSource）。
 */
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { t } from '../i18n';
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';
import {
  getPeek, subscribePeek, closePeek, selectPeek, selectPeekDelta, jumpSelectedPeek,
  type PeekResult,
} from './peekView';

/** 命中行渲染：词的位置列已知——只亮那一颗（RenameReview 的 HitLine 同形）。 */
function PeekLine({ r, word }: { r: PeekResult; word: string }) {
  const at = r.column - 1;
  return (
    <div style={{ whiteSpace: 'pre', color: 'var(--vscode-editor-foreground, #ddd)' }}>
      {r.text.slice(0, at)}
      <mark style={{ background: 'var(--vscode-editor-findMatchHighlightBackground, rgba(234,146,0,.4))', color: 'inherit', padding: 0 }}>
        {r.text.slice(at, at + word.length)}
      </mark>
      {r.text.slice(at + word.length)}
    </div>
  );
}

export default function PeekOverlay({ panelId }: { panelId: string }) {
  const s = useSyncExternalStore(subscribePeek, getPeek);
  const selRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const listId = `peek-list-${useId().replace(/:/g, '')}`;
  const escId = useId();
  const open = s.phase === 'open' && s.originId === panelId;

  // 焦点交给 listbox：读屏的 aria-activedescendant 只有在 listbox 自己持焦时才播报；
  // 关层时原样还位（Monaco 的 textarea）。键盘消费仍在 window capture 相，不受影响。
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    listRef.current?.focus();
    return () => {
      const prev = previousFocus.current;
      if (prev?.isConnected) prev.focus();
    };
  }, [open]);

  // 键盘：capture 相抢先 Monaco（⛔ 浮层开着时箭头还驱动编辑器光标）。
  useEffect(() => {
    if (!open) return;
    // R667vc：Peek 也进全场 Esc 台账——旧形 capture 相无条件吞 ↑↓/Enter/Esc：命令面板或
    // 快速输入后开时，箭头仍在偷改 Peek 选中行、Enter 还会跳转源码，Esc 先把 Peek 关掉。
    claimEsc(escId);
    const onKey = (e: KeyboardEvent) => {
      if (!escBelongsTo(escId)) return;
      if (e.key === 'Escape') { closePeek(); }
      else if (e.key === 'ArrowDown') { selectPeekDelta(1); }
      else if (e.key === 'ArrowUp') { selectPeekDelta(-1); }
      else if (e.key === 'Enter') { jumpSelectedPeek(); }
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      releaseEsc(escId);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, escId]);

  // 键盘切选时把选中行滚进视野（⛔ 鼠标滚走后选中行在视区外）。s.selected 进 deps＝每枪都校。
  useEffect(() => {
    if (open) selRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, s.selected]);

  if (!open || s.anchor === null) return null;

  return (
    <div data-workbench-peek style={{
      position: 'absolute', top: s.anchor.top, left: s.anchor.left, zIndex: 40,
      width: 560, maxWidth: 'calc(100% - 16px)', maxHeight: '46vh',
      display: 'flex', flexDirection: 'column',
      background: 'var(--vscode-editor-background, #1e1e1e)', color: 'var(--vscode-editor-foreground, #ddd)',
      border: '1px solid var(--vscode-panel-border, #333)', borderRadius: 6, overflow: 'hidden',
      boxShadow: '0 6px 20px rgba(0,0,0,.45)', fontSize: 12,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minWidth: 0, padding: '4px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)', background: 'var(--vscode-sideBar-background, rgba(128,128,128,.08))' }}>
        <span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600 }}>
          {s.kind === 'definition' ? t('定义：{word}', { word: s.word }) : t('引用：{word}', { word: s.word })}
          <span style={{ color: 'var(--vscode-descriptionForeground, #999)', fontWeight: 400, marginLeft: 8 }}>{t('{n} 处', { n: s.results.length })}</span>
        </span>
        <button type="button" data-workbench-peek-close aria-label={t('关闭')} onClick={closePeek}
          style={{ flex: 'none', width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 13 }}>✕</button>
      </div>
      <div ref={listRef} role="listbox" tabIndex={0}
        aria-activedescendant={s.selected >= 0 ? `${listId}-opt-${s.selected}` : undefined}
        aria-label={s.kind === 'definition' ? t('定义：{word}', { word: s.word }) : t('引用：{word}', { word: s.word })}
        style={{ flex: 1, overflow: 'auto' }}>
        {s.results.map((r, i) => {
          const sel = i === s.selected;
          return (
            <div key={`${r.path}:${r.line}:${r.column}`} ref={sel ? selRef : undefined}
              id={`${listId}-opt-${i}`}
              role="option" aria-selected={sel}
              aria-label={t('{path} 第 {line} 行，第 {column} 列：{text}', { path: r.path, line: r.line, column: r.column, text: r.text })}
              data-workbench-peek-row data-selected={sel ? 'true' : undefined}
              onClick={() => { selectPeek(i); jumpSelectedPeek(); }}
              style={{
                padding: '4px 10px', cursor: 'pointer',
                background: sel ? 'var(--vscode-list-activeSelectionBackground, #094771)' : 'transparent',
              }}>
              <code style={{ fontWeight: 600, color: sel ? 'var(--vscode-list-activeSelectionForeground, inherit)' : 'var(--vscode-textLink-foreground, #4daafc)' }}>
                {r.path}:{r.line}:{r.column}
              </code>
              <div style={{ fontFamily: "var(--vv-mono, 'Cascadia Code', Consolas, monospace)", fontSize: 11, marginTop: 1 }}>
                {r.before !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>{r.before}</div>}
                <PeekLine r={r} word={s.word} />
                {r.after !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>{r.after}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ padding: '3px 10px', borderTop: '1px solid var(--vscode-panel-border, #333)', color: 'var(--vscode-descriptionForeground, #999)', fontSize: 11 }}>
        {t('↑↓ 选择 · Enter 跳转 · Esc 关闭')}
      </div>
    </div>
  );
}
