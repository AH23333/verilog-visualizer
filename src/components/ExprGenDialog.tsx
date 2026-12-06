// 布尔表达式 → 电路图 生成对话框（借鉴 OpenCircuits ExprToCircuitPopup 的交互面）。
// ⚠ 字号/字重一律 inline style：本仓没有 Tailwind 引擎，text-[var(--fs-*)] 那类
//   arbitrary-value 类是死类（卷十七教训），只有布局 utility 类可用。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { expressionToCells, type ExprGenResult } from '../lib/exprToCircuit';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { useEscapeClose } from '../lib/useEscapeClose';
import { useDialogFocus } from '../lib/useDialogFocus';
import { imeComposing } from '../app/keyboardGuards';

interface ExprGenDialogProps {
  onGenerate: (res: ExprGenResult, expr: string, asGate: string | null, watch: boolean) => void;
  onCancel: () => void;
}

const EXAMPLES = ['a & b | c', '!(a & b) ^ c', 'A AND B OR NOT C', 's = a^b^cin; cout = (a&b)|(cin&(a^b))'];

export default function ExprGenDialog({ onGenerate, onCancel }: ExprGenDialogProps) {
  useEscapeClose(onCancel);
  const panelRef = useDialogFocus<HTMLDivElement>();
  const [expr, setExpr] = useState('a & b | c');
  const [outName, setOutName] = useState('Y');
  const [gateMode, setGateMode] = useState(false);
  const [gateName, setGateName] = useState('');
  // R343：OpenCircuits「Oscilloscope 输出选项」的本地化——生成后自动开波形面板（通道＝netname 自动收集）
  const [watch, setWatch] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => inputRef.current?.focus(), 0); return () => clearTimeout(t); }, []);

  // 实时预览：语法一错就红字提示，对了显示拓扑摘要（上游是生成后才知道，本仓更进一步）
  const preview = useMemo(() => expressionToCells(expr, { outputName: outName.trim() || 'Y' }), [expr, outName]);
  const ok = !preview.error;
  const gateNameOk = !gateMode || /^[A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff-]*$/.test(gateName.trim());
  const summary = ok
    ? `${t('输入 ')}${(preview as ExprGenResult).vars.map((v) => (preview as ExprGenResult).varBits[v] > 1 ? `${v}[${(preview as ExprGenResult).varBits[v]}b]` : v).join(' ')}${t(' · 门 ')}${Object.values((preview as ExprGenResult).gateCounts).reduce((a, b) => a + b, 0)}${t(' · 输出 ')}${(preview as ExprGenResult).outputs.length}`
      + (((preview as ExprGenResult).shared || 0) > 0 ? `${t(' · 共享 ')}${(preview as ExprGenResult).shared}${t(' 门')}` : '')
    : '';

  const submit = () => {
    if (!ok || !preview.cells || !gateNameOk) return;
    onGenerate(preview as ExprGenResult, expr.trim(), gateMode ? gateName.trim() : null, watch);
  };

  const box: CSSProperties = {
    background: 'var(--input-bg)', color: 'var(--text)',
    border: `1px solid ${ok ? 'var(--input-border)' : 'var(--danger)'}`,
    borderRadius: 'var(--radius-md)', padding: '7px 10px', fontSize: 'var(--fs-md)',
    width: '100%', fontFamily: 'var(--font-mono, Consolas, monospace)',
  };

  return (
    <div className="fixed inset-0 z-[2100] flex items-center justify-center"
      style={{ background: 'var(--bg-overlay)' }} onClick={onCancel}>
      <div ref={panelRef} tabIndex={-1} className="animate-fade-in w-[460px] max-w-[92vw] rounded-xl border shadow-2xl"
        style={{ background: 'var(--menu-bg)', borderColor: 'var(--border)',
          maxHeight: 'calc(100vh - 16px)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={t('布尔表达式生成电路')}>
        <div className="px-5 pt-4 pb-2" style={{ flex: 'none' }}>
          <span style={{ fontSize: 'var(--fs-lg)', fontWeight: 600, color: 'var(--text)' }}>{t('布尔表达式 → 电路图')}</span>
        </div>
        <div className="px-5 pb-4 flex flex-col gap-2" style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
          <input
            ref={inputRef}
            aria-label={t('布尔表达式')}
            value={expr}
            placeholder={t('如：a & b | !c')}
            style={box}
            data-expr-input
            className="vv-expr-input"
            onChange={(e) => setExpr(e.target.value)}
            onKeyDown={(e) => {
              if (imeComposing(e.nativeEvent)) return;
              if (e.key === 'Enter') { e.preventDefault(); submit(); }
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
            }}
          />
          <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
            <label htmlFor="expr-outname" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', flexShrink: 0 }}>{t('输出名')}</label>
            <input id="expr-outname" value={outName} readOnly={ok && (preview as ExprGenResult).outputs.length > 1}
              aria-disabled={(ok && (preview as ExprGenResult).outputs.length > 1) || undefined}
              onChange={(e) => { if (!(ok && (preview as ExprGenResult).outputs.length > 1)) setOutName(e.target.value); }} data-expr-outname className="vv-expr-input"
              style={{ ...box, width: 72, flexShrink: 0, minHeight: 24, padding: '3px 8px', opacity: ok && (preview as ExprGenResult).outputs.length > 1 ? 0.55 : 1 }}
              onKeyDown={(e) => { if (imeComposing(e.nativeEvent)) return; if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', flex: '1 1 120px', minWidth: 0 }}>
              {ok && (preview as ExprGenResult).outputs.length > 1 ? t('多输出语句自带名字：y = a&b; z = a|b') : t('（成为 Output 端口名，导出 Verilog 同名）')}
            </span>
          </div>
          <div className="flex items-center gap-2" data-expr-gate-row>
            <label className="flex items-center gap-1.5" style={{ minHeight: 24, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={gateMode} data-expr-gatemode onChange={(e) => setGateMode(e.target.checked)} />
              {t('直接存为部件')}
            </label>
            {gateMode && (
              <input value={gateName} aria-label={t('部件名')} onChange={(e) => setGateName(e.target.value)} placeholder={t('部件名，如 half_adder')} data-expr-gatename
                style={{ ...box, flex: 1, minHeight: 24, padding: '3px 8px', borderColor: gateNameOk ? 'var(--input-border)' : 'var(--danger)' }} />
            )}
          </div>
          {/* R343：「生成后开波形监视」——存部件模式下禁用（部件实例内部网络不在画布上） */}
          <div className="flex items-center gap-2" data-expr-watch-row>
            <label className="flex items-center gap-1.5" style={{ minHeight: 24, fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', cursor: gateMode ? 'not-allowed' : 'pointer', opacity: gateMode ? 0.5 : 1 }}>
              <input type="checkbox" checked={watch} data-expr-watch aria-disabled={gateMode || undefined} onChange={(e) => { if (!gateMode) setWatch(e.target.checked); }} />
              {t('生成后开波形监视')}
            </label>
            {gateMode && (
              <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>{t('部件实例内部网络不在画布上，无可监视通道')}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button type="button" key={ex} onClick={() => setExpr(ex)} data-expr-example={ex}
                className="cursor-pointer"
                style={{
                  fontSize: 'var(--fs-xs)', minHeight: 24, padding: '0 8px', borderRadius: 999,
                  border: '1px solid var(--border)', background: 'transparent',
                  color: 'var(--text-secondary)', fontFamily: 'var(--font-mono, Consolas, monospace)',
                }}>{ex}</button>
            ))}
          </div>
          <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>
            {t('支持 &(与) |(或) ^(异或) !(非)，括号；切片 a[3:0]；拼接 {a, b}（左高右低）；常量 0/1；多输出用分号，后续语句可引用前面的输出名')}
          </div>
        </div>
        {/* R1013：预览原来在滚动区末尾，320/280×360 完全在首屏外；固定在页脚上方。 */}
        <div data-expr-status="" style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 4, padding: '0 20px 10px' }}>
          {ok
            ? <div data-expr-preview role="status" aria-live="polite" style={{ fontSize: 'var(--fs-sm)', color: 'var(--success, #22c55e)' }}>✓ {summary}</div>
            : <div data-expr-error role="status" aria-live="polite" style={{ fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>{preview.error}</div>}
          {!gateNameOk && <div data-expr-gate-err role="status" aria-live="polite" style={{ fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>{t('部件名需以字母/下划线/中文开头，仅含字母数字下划线中划线')}</div>}
        </div>
        <div className="flex justify-end gap-2" style={{ flex: 'none', flexWrap: 'wrap', rowGap: 8, padding: '10px 20px 16px',
          borderTop: '1px solid var(--border)', background: 'var(--menu-bg)' }}>
          <button type="button" onClick={onCancel}
            style={{ flexShrink: 0, whiteSpace: 'nowrap', padding: '0 14px', height: 28, borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 'var(--fs-md)' }}>
            {t('取消')}
          </button>
          <button type="button" onClick={submit} aria-disabled={!ok || !gateNameOk || undefined} data-expr-go
            style={{ flexShrink: 0, whiteSpace: 'nowrap', padding: '0 14px', height: 28, borderRadius: 'var(--radius-md)', border: 'none', background: ok && gateNameOk ? 'var(--button-bg)' : 'var(--surface-hover)', color: ok && gateNameOk ? 'var(--button-fg)' : 'var(--text-muted)', cursor: ok && gateNameOk ? 'pointer' : 'not-allowed', fontSize: 'var(--fs-md)', fontWeight: 600 }}>
            {gateMode ? t('存为部件并放置') : t('生成到画布')}
          </button>
        </div>
      </div>
    </div>
  );
}
