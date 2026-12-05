/**
 * UI 拉齐批 B65：跨文件改名**确认清单**的脸（quickInput showPick 装不下「逐条带上下文三行＋
 * 复选框」——自建小浮窗，父会话点名的形状）。
 *
 * 纯皮无账：会话态/勾选/执行/撤销全住 renameCrossFile.ts（模块级单例＋订阅——⛔ React state
 * 第二颗真源）；本组件只渲染与转发手势。Esc 关闭（executing 期锁——执行中关窗会把结果句弄丢）。
 */
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { t } from '../i18n';
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';
import {
  getRenameReview, subscribeRenameReview, setHitChecked, setAllHitsChecked,
  closeRenameReview, executeCheckedRename, undoLastCrossFileRename, hasRenameUndo,
  type RenameHit,
} from './renameCrossFile';

/** 命中行渲染：词的位置列已知（column 1 基）——只亮那一颗（⛔ 整行全词扫再亮一遍）。 */
function HitLine({ hit, word }: { hit: RenameHit; word: string }) {
  const at = hit.column - 1;
  const pre = hit.text.slice(0, at);
  const mid = hit.text.slice(at, at + word.length);
  const post = hit.text.slice(at + word.length);
  return (
    <div title={hit.text} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--vscode-editor-foreground, #ddd)' }}>
      {pre}<mark style={{ background: 'var(--vscode-editor-findMatchHighlightBackground, rgba(234,146,0,.4))', color: 'inherit', padding: 0 }}>{mid}</mark>{post}
    </div>
  );
}

/** 判据名的脸（静态 t() 字面量——⛔ Record 存值再过 t()〔闸扫不到字面量＝孤儿键红闸〕）。 */
function whyLabel(why: RenameHit['why']): string {
  if (why === 'declaration') return t('模块声明');
  if (why === 'instantiation') return t('例化');
  return t('同名出现');
}

export default function RenameReview() {
  const s = useSyncExternalStore(subscribeRenameReview, getRenameReview);
  const rootRef = useRef<HTMLDivElement>(null);
  const doneCloseRef = useRef<HTMLButtonElement>(null);
  const escId = useId();
  const visible = s.phase !== 'closed' && s.session !== null;
  // 开窗把焦点交给面板并让 AT 报出「跨文件改名确认」；关窗还位原焦点（⛔ 焦点掉回 body）。
  useEffect(() => {
    if (!visible) return;
    const prev = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    return () => { prev?.focus?.(); };
  }, [visible]);
  // R683：执行完「执行」钮卸载，焦点会掉回 body；收尾把焦点交给「关闭」，动线不丢。
  useEffect(() => {
    if (s.phase !== 'done') return;
    const raf = requestAnimationFrame(() => doneCloseRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [s.phase]);
  // Esc 关闭（open/done 才接——executing 期关窗会把结果句弄丢）。
  useEffect(() => {
    if (s.phase !== 'open' && s.phase !== 'done') return;
    // R667vb：确认清单也是 Esc 消费者——进全场台账，后开的命令面板/快速输入在时让路。
    claimEsc(escId);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!escBelongsTo(escId)) return;
      e.preventDefault();
      e.stopPropagation();
      closeRenameReview();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      releaseEsc(escId);
      window.removeEventListener('keydown', onKey);
    };
  }, [s.phase, escId]);

  if (s.phase === 'closed' || s.session === null) return null;
  const { session } = s;
  const busy = s.phase === 'executing';
  const checkedN = s.checked.size;
  const fileN = new Set(session.hits.map((h) => h.path)).size;

  const btn: React.CSSProperties = {
    background: 'transparent', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)',
    borderRadius: 3, minHeight: 24, padding: '0 8px', fontSize: 12, cursor: 'pointer',
  };
  const primaryBtn: React.CSSProperties = {
    ...btn, background: 'var(--vscode-button-background, #0e639c)',
    color: 'var(--vscode-button-foreground, #fff)', border: 'none',
  };

  return (
    <div ref={rootRef} tabIndex={-1} data-workbench-rename-review role="dialog" aria-modal="false" aria-label={t('跨文件改名确认')} aria-busy={busy} style={{
      position: 'absolute', right: 16, top: 48, width: 620, maxWidth: '92vw', maxHeight: '72vh',
      display: 'flex', flexDirection: 'column', zIndex: 60,
      background: 'var(--vscode-editor-background, #1e1e1e)', color: 'var(--vscode-editor-foreground, #ddd)',
      border: '1px solid var(--vscode-panel-border, #333)', borderRadius: 8, overflow: 'hidden',
      boxShadow: '0 6px 24px rgba(0,0,0,.45)', fontSize: 12,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        <span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600 }}>
          {t('跨文件改名：{word} → {name}', { word: session.word, name: session.newName })}
          <span style={{ color: 'var(--vscode-descriptionForeground, #999)', fontWeight: 400, marginLeft: 8 }}>
            {t('{h} 处命中 · {f} 个文件（拿不准的默认没勾）', { h: session.hits.length, f: fileN })}
          </span>
        </span>
        <button type="button" data-workbench-rename-close aria-label={t('关闭')} aria-disabled={busy || undefined}
          onClick={() => { if (!busy) closeRenameReview(); }}
          style={{ flex: 'none', width: 24, height: 24, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: busy ? 'default' : 'pointer', fontSize: 14, opacity: busy ? 0.55 : 1 }}>✕</button>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
        {session.hits.map((h, i) => (
          <label key={`${h.path}:${h.line}:${h.column}`} data-workbench-rename-hit
            style={{ display: 'flex', gap: 8, padding: '5px 12px', alignItems: 'flex-start', cursor: busy || s.phase === 'done' ? 'default' : 'pointer' }}>
            <input type="checkbox" data-workbench-rename-check checked={s.checked.has(i)}
              aria-label={t('选中 {path} 第 {line} 行', { path: h.path, line: h.line })}
              aria-disabled={busy || s.phase === 'done' || undefined}
              onChange={(e) => { if (!busy && s.phase !== 'done') setHitChecked(i, e.target.checked); }}
              style={{ marginTop: 2, accentColor: 'var(--vscode-button-background, #0e639c)' }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap', minWidth: 0 }}>
                <code title={`${h.path}:${h.line}`} style={{ flex: '0 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 600 }}>{h.path}:{h.line}</code>
                {!h.confident && (
                  <span data-workbench-rename-uncertain title={t('词界匹配认不出这颗同名是不是同一颗——拿不准，默认没勾。')}
                    style={{ flex: 'none', fontSize: 10, padding: '0 4px', borderRadius: 3, background: 'var(--vscode-inputValidation-warningBackground, rgba(200,150,0,.25))' }}>
                    {t('拿不准')}
                  </span>
                )}
                <span style={{ flex: 'none', color: 'var(--vscode-descriptionForeground, #999)', fontSize: 10 }}>{whyLabel(h.why)}</span>
              </span>
              <span style={{ display: 'block', fontFamily: "var(--vv-mono, 'Cascadia Code', Consolas, monospace)", fontSize: 11, marginTop: 2, overflow: 'hidden' }}>
                {h.before !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>{h.before}</div>}
                <HitLine hit={h} word={session.word} />
                {h.after !== '' && <div style={{ whiteSpace: 'pre', color: 'var(--vscode-descriptionForeground, #999)' }}>{h.after}</div>}
              </span>
            </span>
          </label>
        ))}
      </div>

      {s.result !== null && (
        <div data-workbench-rename-result role="status" aria-live="polite" style={{ padding: '6px 12px', borderTop: '1px solid var(--vscode-panel-border, #333)' }}>
          {s.result}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px', borderTop: '1px solid var(--vscode-panel-border, #333)' }}>
        {s.phase !== 'done' && (
          <>
            <button type="button" data-workbench-rename-select-all aria-disabled={busy || undefined} style={{ ...btn, opacity: busy ? 0.55 : 1, cursor: busy ? 'default' : 'pointer' }}
              onClick={() => { if (!busy) setAllHitsChecked(true); }}>{t('全选')}</button>
            <button type="button" data-workbench-rename-select-none aria-disabled={busy || undefined} style={{ ...btn, opacity: busy ? 0.55 : 1, cursor: busy ? 'default' : 'pointer' }}
              onClick={() => { if (!busy) setAllHitsChecked(false); }}>{t('全不选')}</button>
            <span style={{ flex: 1 }} />
            <button type="button" data-workbench-rename-cancel aria-disabled={busy || undefined} style={{ ...btn, opacity: busy ? 0.55 : 1, cursor: busy ? 'default' : 'pointer' }}
              onClick={() => { if (!busy) closeRenameReview(); }}>{t('取消')}</button>
            <button type="button" data-workbench-rename-execute style={{ ...primaryBtn, opacity: busy || checkedN === 0 ? 0.55 : 1, cursor: busy || checkedN === 0 ? 'default' : 'pointer' }}
              aria-disabled={busy || checkedN === 0 || undefined}
              aria-busy={busy}
              onClick={() => { if (!busy && checkedN > 0) void executeCheckedRename(); }}>
              {busy ? t('执行中…') : t('执行（{n}）', { n: checkedN })}
            </button>
          </>
        )}
        {s.phase === 'done' && (
          <>
            {hasRenameUndo() && (
              <button type="button" data-workbench-rename-undo style={btn}
                onClick={() => void undoLastCrossFileRename()}>{t('撤销上次跨文件改名')}</button>
            )}
            <span style={{ flex: 1 }} />
            <button ref={doneCloseRef} type="button" data-workbench-rename-done-close style={primaryBtn}
              onClick={closeRenameReview}>{t('关闭')}</button>
          </>
        )}
      </div>

      <div style={{ padding: '0 12px 8px', color: 'var(--vscode-descriptionForeground, #999)', fontSize: 11 }}>
        {t('当前文件已由编辑器改名（{n} 处——Ctrl+Z 可撤）；这张清单只管其他文件。撤销快照只留最近一次。', { n: session.currentApplied })}
        {session.unreadable > 0 ? t('有 {n} 个文件读不到，没进清单。', { n: session.unreadable }) : ''}
      </div>
    </div>
  );
}
