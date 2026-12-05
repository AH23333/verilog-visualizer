import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useEscapeClose } from '../lib/useEscapeClose';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Search, X } from 'lucide-react';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { imeComposing } from '../app/keyboardGuards';
import type { PartSearchSource } from '../lib/partSearch';

/**
 * 部件搜索弹窗（Ctrl+F 路由到画布时打开 —— 编译模式与沙盒共用这一颗）。
 *
 * 数据源经 `partSearchRegistry` 注入：弹窗不认得任何模式，只调 `getSource()` 现取
 * 当前台上画布的搜索句柄 —— 模式切换/电路重建都不用重建弹窗本身。
 *
 * Esc 关闭遵循 r87 那一条纪律：回调塞 ref、依赖表 `[]`，不许拿父组件现建的
 * onClose 当依赖。
 */
interface Props {
  open: boolean;
  onClose: () => void;
  getSource: () => PartSearchSource | null;
}

export default function PartSearchDialog({ open, onClose, getSource }: Props) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useDialogFocus<HTMLDivElement>();

  // Esc 与关窗后的焦点还位走共享钩子（⛔ 再手挂一份 keydown）
  useEscapeClose(onClose);

  // 每次打开都清空上轮输入、聚焦到输入框
  useEffect(() => {
    if (open) {
      setQuery('');
      const t = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  const source = open ? getSource() : null;
  const hits = useMemo(
    () => (source ? source.list(query) : []),
    [source, query],
  );

  const jump = useCallback((id: string) => {
    const s = getSource();
    if (s && s.locate(id)) onClose(); // 定位成功才关（先把用户带到那颗）；失败留在弹窗里
  }, [getSource, onClose]);

  const focusResult = (where: 'first' | 'last' | number) => {
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[data-part-search-item]') ?? []);
    if (!nodes.length) return;
    const cur = nodes.indexOf(document.activeElement as HTMLElement);
    const i = where === 'first' ? 0 : where === 'last' ? nodes.length - 1
      : cur < 0 ? 0 : Math.min(nodes.length - 1, Math.max(0, cur + where));
    nodes[i]?.focus();
  };

  if (!open) return null;

  const label = (h: { label: string; type: string; celltype?: string }) =>
    h.celltype ? t('{label}（{type}）', { label: h.label, type: h.celltype }) : h.label;

  return (
    <div
      data-part-search-dialog=""
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
        backdropFilter: 'blur(2px)', WebkitBackdropFilter: 'blur(2px)', zIndex: 3000,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '12vh',
      }}
    >
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('搜索部件')} style={{
        width: 480, maxWidth: 'calc(100vw - 40px)', maxHeight: '60vh',
        background: 'var(--bg-elevated)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-xl)', boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--border-subtle)' }}>
          <Search aria-hidden="true" size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            data-part-search-input
            className="vv-part-search-input"
            aria-label={t('搜索部件')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (imeComposing(e.nativeEvent)) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); focusResult('first'); }
              if (e.key === 'Enter') {
                e.preventDefault();
                const first = hits[0];
                if (first) jump(first.id);
              }
            }}
            placeholder={t('输入部件名称（label / 类型 / 绑定名 / 网络）')}
            style={{
              flex: 1, background: 'transparent', border: 'none',
              color: 'var(--text)', fontSize: 'var(--fs-md)',
            }}
          />
          <button type="button" onClick={onClose} title={t('关闭')} aria-label={t('关闭')} style={{
            flex: 'none', width: 24, height: 24, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
          }}>
            <X aria-hidden="true" size={15} />
          </button>
        </div>
        <div role="status" aria-live="polite" style={{ padding: '6px 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
          {hits.length > 0 ? t('匹配 {count} 个部件', { count: hits.length }) : source ? t('没有匹配的部件') : t('当前没有可搜索的画布')}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '0 6px 8px' }}>
          {hits.map((h) => (
            <button type="button"
              key={h.id}
              data-part-search-item
              onClick={() => jump(h.id)}
              style={{
                display: 'block', width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer',
                background: 'transparent', color: 'var(--text)', padding: '6px 8px', borderRadius: 6,
                fontFamily: 'inherit', minWidth: 0, overflowWrap: 'anywhere',
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); focusResult(1); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); focusResult(-1); }
                else if (e.key === 'Home') { e.preventDefault(); focusResult('first'); }
                else if (e.key === 'End') { e.preventDefault(); focusResult('last'); }
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface-hover)'; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
              onFocus={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--surface-hover)'; }}
              onBlur={(e) => { (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              <span style={{ fontSize: 'var(--fs-md)', fontWeight: 500 }}>{label(h)}</span>
              <span style={{ marginLeft: 8, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>{h.type}</span>
              {h.net ? <span style={{ marginLeft: 6, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)' }}>net {h.net}</span> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}