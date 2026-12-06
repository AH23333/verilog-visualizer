import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import type { CSSProperties } from 'react';
import { useEscapeClose } from '../lib/useEscapeClose';
import { useDialogFocus } from '../lib/useDialogFocus';

/**
 * 总线转换器「位宽方案」对话框：一条 N 位总线 ↔ 若干组（每组 1/2/4/8 位）。
 * 分线器 = 总线 → 多组（8 位拆成 8×1、4×2、2×4 都在这里选）；
 * 合线器 = 多组 → 总线。这是 1/2/4/8 位分线之间互转的入口。
 */
export default function BusWidthDialog({ mode, total, groupWidth, onTotal, onGroupWidth, onApply, onClose }: {
  mode: string; total: number; groupWidth: number;
  onTotal: (n: number) => void; onGroupWidth: (n: number) => void;
  onApply: () => void; onClose: () => void;
}) {
  // 同 BindingDialog：`inset:0` 的遮罩必须给 Esc 一条出路（自动化测试也靠它，不然点不到遮罩外的任何行）
  // 共享钩子同时负责卸载时把焦点还回触发钮。
  const panelRef = useDialogFocus<HTMLDivElement>();
  useEscapeClose(onClose);
  const TOTALS = [1, 2, 4, 8, 16, 32];
  // R1027：现役总线可能是 64 位或其它非预设值（一组组宽度相加而来）。当前值不在预设里时
  // 也要有一颗 aria-pressed=true 的钮，否则「总线位宽」整段没有任何选中态，用户看不出现在多少位。
  const totals = TOTALS.includes(total) ? TOTALS : [...TOTALS, total].sort((a, b) => a - b);
  const widths = [1, 2, 4, 8].filter(w => total % w === 0);
  // R1028：每组位宽同病——现役分组可能是 3 位之类非预设值；补进当前值，组宽行也要有
  // 一颗 aria-pressed=true，否则用户看不出现在每组多少位。
  const groupWidths = widths.includes(groupWidth) ? widths : [...widths, groupWidth].sort((a, b) => a - b);
  const n = Math.floor(total / Math.max(1, groupWidth));
  // R1030：只有一组时不要再写成 in0…in0；端口就是一颗 in0。
  const isSplitter = mode === t('分线器');
  const ports = n <= 1
    ? (isSplitter ? 'out0 / in' : 'in0 / out')
    : (isSplitter ? `out0…out${n - 1} / in` : `in0…in${n - 1} / out`);
  const btn = (active: boolean): CSSProperties => ({
    padding: '5px 10px', fontSize: 'var(--fs-sm)', cursor: 'pointer', borderRadius: 4,
    background: active ? 'var(--button-bg)' : 'var(--surface)',
    color: active ? 'var(--button-fg)' : 'var(--text)',
    border: '1px solid var(--border-subtle)',
  });
  return (
    // R968：320×360 短视口给面板挂视口帽；R978 帽内拆「内容滚动区＋固定页脚」，
    // 取消/应用不再被内容顶出首屏。
    <div data-bus-width-dialog onMouseDown={(e) => e.stopPropagation()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 2200,
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('{mode}位宽方案', { mode: t(mode) })}
        style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, boxSizing: 'border-box',
        minWidth: 'min(340px, calc(100vw - 16px))', maxWidth: 'calc(100vw - 16px)', boxShadow: '0 12px 32px var(--vscode-widget-shadow, rgba(0,0,0,.32))',
        maxHeight: 'calc(100vh - 16px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div data-bus-body="" style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: 18 }}>
        <div data-bus-title="" style={{ fontSize: 'var(--fs-lg)', fontWeight: 500, color: 'var(--text)', marginBottom: 4 }}>
          {t('{mode}位宽方案', { mode: t(mode) })}
        </div>
        <div data-bus-sub="" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 }}>
          {mode === t('分线器') ? t('一条总线拆成若干组（每组可取 1/2/4/8 位）') : t('若干组合成一条总线')}
        </div>

        <div data-bus-label="" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', marginBottom: 6 }}>{t('总线位宽')}</div>
        <div data-bus-totals="" style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
          {totals.map(tw => (   // 参数⛔ 叫 t（遮蔽 i18n t——F3 清扫）
            <button type="button" key={tw} aria-pressed={tw === total} onClick={() => { onTotal(tw); if (tw % groupWidth !== 0) onGroupWidth(1); }} style={btn(tw === total)}>{t('{n} 位', { n: tw })}</button>
          ))}
        </div>

        <div data-bus-label="" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', marginBottom: 6 }}>{t('每组位宽')}</div>
        <div data-bus-groups="" style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
          {groupWidths.map(w => (
            <button type="button" key={w} aria-pressed={w === groupWidth} onClick={() => onGroupWidth(w)} style={btn(w === groupWidth)}>{t('{n} 位 ×{count}', { n: w, count: Math.floor(total / w) })}</button>
          ))}
        </div>

        </div>

        {/* R1011：结果行从滚动内容里提出，固定在页脚上方——280/320 档原先只剩 4px 露头。
            R1033：结果随位宽/组宽按钮变化，补 live region；否则读屏只听到按钮名，听不到新的组数/端口。 */}
        <div style={{ flex: 'none', margin: '8px 18px 12px', fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)',
          background: 'var(--surface-hover)', borderRadius: 6, padding: '6px 10px' }}
          data-bus-result="" role="status" aria-live="polite" aria-atomic="true">
          {n === 1 && groupWidth === 1
            ? t('结果：1 组 × 1 位 = 1 位')
            : n === 1
              ? t('结果：1 组 × {gw} 位 = {total} 位', { gw: groupWidth, total: groupWidth })
              : t('结果：{n} 组 × {gw} 位 = {total} 位', { n, gw: groupWidth, total: n * groupWidth })}
          <span>{t('（端口 {ports}）', { ports })}</span>
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flex: 'none',
          padding: '12px 18px', borderTop: '1px solid var(--border-subtle)', background: 'var(--surface)' }}>
          <button type="button" onClick={onClose} data-vv-cancel style={{ padding: '6px 14px', fontSize: 'var(--fs-sm)', cursor: 'pointer',
            background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border-subtle)', borderRadius: 4 }}>{t('取消')}</button>
          <button type="button" onClick={onApply} data-vv-ok style={{ padding: '6px 14px', fontSize: 'var(--fs-sm)', cursor: 'pointer',
            background: 'var(--button-bg)', color: 'var(--button-fg)', border: 'none', borderRadius: 4 }}>{t('应用')}</button>
        </div>
      </div>
    </div>
  );
}
