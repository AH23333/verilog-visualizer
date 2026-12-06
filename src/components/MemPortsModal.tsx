import { useState } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { useEscapeClose } from '../lib/useEscapeClose';

/**
 * 存储器（RAM/ROM）端口配置窗。
 *
 * 端口不是画出来的，是 digitaljs 按 `rdports` / `wrports` 里的**键在不在**生成的
 * （cells/memory.mjs:44-84：`'clock_polarity' in port` 才加 clk 脚……），
 * 所以"不要这个口"必须是**把这个键整个删掉**，不能留 `键: undefined`
 * —— 键存在就代表端口存在，与值无关。这里每次都用新对象重建，绝不在旧对象上改回 undefined。
 *
 * 全部改完必须重建器件（Memory 的这些项都在 `_unsupportedPropChanges` 名单里）。
 */

interface Props {
  cell: any;
  onApply: (patch: { bits: number; abits: number; words?: number; offset?: number;
    rdports: Record<string, any>[]; wrports: Record<string, any>[] }) => void;
  onClose: () => void;
}

type Sel = { label: string; value: string };
const CLK_OPTS: Sel[] = [{ label: '无时钟（组合读）', value: 'none' }, { label: '时钟 ↑', value: '1' }, { label: '时钟 ↓', value: '0' }];
const EN_OPTS: Sel[] = [{ label: '无使能', value: 'none' }, { label: '使能 高有效', value: '1' }, { label: '使能 低有效', value: '0' }];
const RST_OPTS: Sel[] = [{ label: '无', value: 'none' }, { label: '高有效', value: '1' }, { label: '低有效', value: '0' }];

/** 从端口对象里取某键（不存在＝'none'），供下拉显示 */
const getSel = (p: Record<string, any>, key: string) => (key in p ? String(p[key]) : 'none');
/** 写回：值 'none' 时删键，其它值写成数字（键的存在本身就代表端口存在） */
function setSel(p: Record<string, any>, key: string, v: string) {
  if (v === 'none') delete p[key];
  else p[key] = Number(v);
  return p;
}

const BIN = /^[01x]+$/i;
const ERR_ID = 'vv-memports-error';

export function MemPortsModal({ cell, onApply, onClose }: Props) {
  useEscapeClose(onClose);
  const panelRef = useDialogFocus<HTMLDivElement>();
  const [bits, setBits] = useState(Math.max(1, Math.min(32, Number(cell.get('bits')) || 1)));
  const [abits, setAbits] = useState(Math.max(1, Math.min(16, Number(cell.get('abits')) || 2)));
  const [wordsStr, setWordsStr] = useState(cell.get('words') == null ? '' : String(cell.get('words')));
  const [offsetStr, setOffsetStr] = useState(cell.get('offset') == null ? '' : String(cell.get('offset')));
  const [rd, setRd] = useState<Record<string, any>[]>(() =>
    (Array.isArray(cell.get('rdports')) ? cell.get('rdports') : [{ clock_polarity: 1 }]).map((p: any) => ({ ...p })));
  const [wr, setWr] = useState<Record<string, any>[]>(() =>
    (Array.isArray(cell.get('wrports')) ? cell.get('wrports') : [{ clock_polarity: 1 }]).map((p: any) => ({ ...p })));
  const [err, setErr] = useState('');
  const [invalid, setInvalid] = useState('');

  // R1024：出错控件除聚焦/滚入外，再挂 aria-invalid / aria-describedby，读屏能读出「这格错了」。
  const clearError = () => { setErr(''); setInvalid(''); };

  // R1021：校验失败时把焦点送回出错的输入/按钮，并滚进正文可视区——窄档里复位值输入常在页脚下面。
  const showError = (selector: string, msg: string) => {
    setErr(msg);
    setInvalid(selector);
    requestAnimationFrame(() => {
      const el = panelRef.current?.querySelector<HTMLElement>(selector);
      el?.focus();
      el?.scrollIntoView({ block: 'nearest' });
    });
  };

  // Esc 关窗由 useEscapeClose 统一挂（⛔ 再手挂一份＝同一次 Esc 调两遍 onClose）。

  const cellName = String(cell.get('label') || cell.get('net') || cell.id);
  const rowStyle = { display: 'flex', flexWrap: 'wrap' as const, gap: 6, alignItems: 'center',
    padding: '4px 12px', borderBottom: '1px solid var(--border-subtle, #eee)', fontSize: 'var(--fs-xs, 11px)' };
  const boxStyle = { padding: '1px 4px', minHeight: 24, boxSizing: 'border-box' as const, fontSize: 'var(--fs-xs, 11px)',
    border: '1px solid var(--border, #ccc)', borderRadius: 3, background: 'var(--surface, #fff)', color: 'var(--text, #222)' };

  const sel = (opts: Sel[], value: string, set: (v: string) => void, title: string, port: string, clock = false) => (
    <label data-memports-clock={clock ? port : undefined} style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--text-secondary, #666)' }} title={title}>
      <select aria-label={`${title} ${port}`} value={value} onChange={(e) => set(e.target.value)} style={boxStyle}>
        {opts.map((o) => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
      </select>
    </label>
  );

  const binField = (value: string | undefined, set: (v: string | undefined) => void, width: number, title: string, port: string, field: string, row: string) => {
    const selector = `${row} [data-memports-bin="${field}"]`;
    const bad = invalid === selector;
    return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--text-secondary, #666)' }} title={title}>
      {title}
      <input value={value ?? ''} data-memports-bin={field} aria-label={`${title} ${port}`} placeholder={`${'0'.repeat(width)}${t(' / 留空')}`}
        aria-invalid={bad || undefined} aria-describedby={bad ? ERR_ID : undefined}
        onChange={(e) => { const v = e.target.value.trim(); clearError(); set(v === '' ? undefined : v); }}
        style={{ ...boxStyle, width: 8 + 9 * Math.max(4, width), fontFamily: 'ui-monospace, monospace',
          ...(bad ? { borderColor: 'var(--danger, #b91c1c)', outlineColor: 'var(--danger, #b91c1c)' } : {}) }} />
    </label>
  );
  };

  const patchRd = (i: number, fn: (p: Record<string, any>) => void) =>
    setRd((list) => list.map((p, k) => { if (k !== i) return p; const n = { ...p }; fn(n); return n; }));
  const patchWr = (i: number, fn: (p: Record<string, any>) => void) =>
    setWr((list) => list.map((p, k) => { if (k !== i) return p; const n = { ...p }; fn(n); return n; }));

  const addPort = (kind: 'rd' | 'wr'): void => {
    const next = kind === 'rd' ? rd.length : wr.length;
    // R1031：错误正指着「至少要有一个读口或写口」时，加口已经满足条件，同帧撤掉红字；
    // 其它字段错误（位宽/某口的值）不因加口而失效，继续保留。
    if (invalid === '[data-memports-add-rd]') clearError();
    if (kind === 'rd') setRd((l) => [...l, { clock_polarity: 1 }]);
    else setWr((l) => [...l, { clock_polarity: 1 }]);
    // R770：新口落 DOM 后把焦点送到它的第一个下拉——键盘用户不再从「+ 加口」Tab 穿整张表。
    requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>(`[data-memports-${kind}="${next}"] select`)?.focus();
    });
  };

  const deletePort = (kind: 'rd' | 'wr', i: number): void => {
    const list = kind === 'rd' ? rd : wr;
    const next = list.length > 1 ? Math.min(i, list.length - 2) : -1;
    // R1031：被删的行可能正挂着红字（例如 rd0 的复位值超位）。行一卸载，错误就没有落点，
    // 必须同帧撤掉；否则焦点/aria 都指着一颗已经不存在的输入，用户只能取消重开。
    if (invalid.startsWith(`[data-memports-${kind}="${i}"]`)) clearError();
    if (kind === 'rd') setRd((l) => l.filter((_, k) => k !== i));
    else setWr((l) => l.filter((_, k) => k !== i));
    // R772：删口后原按钮随行卸载——交下一口（末口删则上一口）的删除钮；全删光交「+ 加口」。
    requestAnimationFrame(() => {
      const scope = panelRef.current;
      const target = next >= 0
        ? scope?.querySelector<HTMLElement>(`[data-memports-${kind}="${next}"] [data-memports-del-${kind}]`)
        : scope?.querySelector<HTMLElement>(`[data-memports-add-${kind}]`);
      target?.focus();
    });
  };

  const apply = () => {
    if (bits < 1 || bits > 32) { showError('[data-memports-f="bits"]', t('数据位宽必须 1–32')); return; }
    if (abits < 1 || abits > 16) { showError('[data-memports-f="abits"]', t('地址位宽必须 1–16')); return; }
    const words = wordsStr === '' ? undefined : Number(wordsStr);
    if (wordsStr !== '' && (!Number.isFinite(words) || (words as number) < 1 || (words as number) > 65536)) {
      showError('[data-memports-f="words"]', t('字数留空即可（按地址位宽 2^abits），或填 1–65536')); return;
    }
    const offset = offsetStr === '' ? undefined : Number(offsetStr);
    if (offsetStr !== '' && !Number.isFinite(offset)) { showError('[data-memports-f="offset"]', t('地址偏移必须是数字')); return; }
    for (const [i, p] of rd.entries()) {
      for (const k of ['init_value', 'srst_value', 'arst_value'] as const) {
        // R1025：复位极性已被用户摘掉＝这颗值输入也已卸载。先跳过校验，否则会报一条
        // 指向不存在控件的「同步/异步复位值」错误，用户无法修，只能取消重开。
        if (k === 'srst_value' && !('srst_polarity' in p)) continue;
        if (k === 'arst_value' && !('arst_polarity' in p)) continue;
        const v = p[k];
        if (v != null && (!BIN.test(String(v)) || String(v).length > bits)) { showError(`[data-memports-rd="${i}"] [data-memports-bin="${k}"]`, t('读口 {index} 的{kind}只能是 0/1/x，且不长于 {bits} 位', { index: i, kind: k === 'init_value' ? t('输出初值') : k === 'srst_value' ? t('同步复位值') : t('异步复位值'), bits })); return; }
      }
      // 极性摘掉后，旧值在这里随重建一起丢弃（上面的校验已跳过，不会卡住应用）。
      if (!('srst_polarity' in p) && p.srst_value != null) delete p.srst_value;
      if (!('arst_polarity' in p) && p.arst_value != null) delete p.arst_value;
    }
    if (!rd.length && !wr.length) { showError('[data-memports-add-rd]', t('至少要有一个读口或写口')); return; }
    onApply({ bits, abits, words, offset, rdports: rd.map((p) => ({ ...p })), wrports: wr.map((p) => ({ ...p })) });
  };

  return (
    <div data-memports-modal="" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div ref={panelRef} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={t('存储器端口配置')} data-memports-panel=""
        style={{ width: 680, maxWidth: 'calc(100vw - 16px)', minWidth: 0, maxHeight: '84vh', display: 'flex', flexDirection: 'column',
          background: 'var(--surface, #fff)', border: '1px solid var(--border, #ccc)',
          borderRadius: 'var(--radius-md, 8px)', boxShadow: '0 12px 40px var(--vscode-widget-shadow, rgba(0,0,0,.35))', color: 'var(--text, #222)' }}>
        <div data-memports-head="" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
          borderBottom: '1px solid var(--border-subtle, #ddd)', fontSize: 'var(--fs-sm, 12px)', fontWeight: 700 }}>
          <span title={cellName} style={{ flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('存储器端口配置 — {name}', { name: cellName })}</span>
          <span style={{ flex: 1 }} />
          <button type="button" data-memports-close="" onClick={onClose} aria-label={t('关闭')}
            style={{ minHeight: 24, minWidth: 24, padding: '0 8px', cursor: 'pointer', border: '1px solid var(--border, #ccc)',
              borderRadius: 3, background: 'transparent', color: 'var(--text, #333)' }}>×</button>
        </div>

        <div data-memports-meta="" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '6px 12px',
          fontSize: 'var(--fs-xs, 11px)', color: 'var(--text-secondary, #666)',
          borderBottom: '1px solid var(--border-subtle, #eee)' }}>
          <span>{t('数据位宽')} <input data-memports-f="bits" aria-label={t('数据位宽')} value={String(bits)}
            aria-invalid={invalid === '[data-memports-f="bits"]' || undefined} aria-describedby={invalid === '[data-memports-f="bits"]' ? ERR_ID : undefined}
            style={{ ...boxStyle, width: 44, ...(invalid === '[data-memports-f="bits"]' ? { borderColor: 'var(--danger, #b91c1c)' } : {}) }}
            onChange={(e) => { clearError(); setBits(Number(e.target.value) || 0); }} /></span>
          <span>{t('地址位宽')} <input data-memports-f="abits" aria-label={t('地址位宽')} value={String(abits)}
            aria-invalid={invalid === '[data-memports-f="abits"]' || undefined} aria-describedby={invalid === '[data-memports-f="abits"]' ? ERR_ID : undefined}
            style={{ ...boxStyle, width: 44, ...(invalid === '[data-memports-f="abits"]' ? { borderColor: 'var(--danger, #b91c1c)' } : {}) }}
            onChange={(e) => { clearError(); setAbits(Number(e.target.value) || 0); }} /></span>
          <span>{t('字数')} <input data-memports-f="words" aria-label={t('字数')} value={wordsStr} placeholder={t('默认 {count}', { count: 1 << Math.min(abits, 16) })}
            aria-invalid={invalid === '[data-memports-f="words"]' || undefined} aria-describedby={invalid === '[data-memports-f="words"]' ? ERR_ID : undefined}
            style={{ ...boxStyle, width: 70, ...(invalid === '[data-memports-f="words"]' ? { borderColor: 'var(--danger, #b91c1c)' } : {}) }}
            onChange={(e) => { clearError(); setWordsStr(e.target.value); }} /></span>
          <span>{t('地址偏移')} <input data-memports-f="offset" aria-label={t('地址偏移')} value={offsetStr} placeholder="0"
            aria-invalid={invalid === '[data-memports-f="offset"]' || undefined} aria-describedby={invalid === '[data-memports-f="offset"]' ? ERR_ID : undefined}
            style={{ ...boxStyle, width: 56, ...(invalid === '[data-memports-f="offset"]' ? { borderColor: 'var(--danger, #b91c1c)' } : {}) }}
            onChange={(e) => { clearError(); setOffsetStr(e.target.value); }} /></span>
        </div>

        <div data-memports-list="" style={{ flex: 1, overflowY: 'auto' }}>
          <div style={{ padding: '6px 12px 2px', fontSize: 'var(--fs-xs, 11px)', fontWeight: 700, color: 'var(--text-secondary, #666)' }}>
            {t('读口（{count}）', { count: rd.length })}
            <button type="button" data-memports-add-rd="" style={{ marginLeft: 8, minHeight: 24, cursor: 'pointer', border: '1px solid var(--link)',
              borderRadius: 3, background: 'transparent', color: 'var(--link)', fontSize: 'var(--fs-xs, 11px)', padding: '0 6px' }}
              onClick={() => addPort('rd')}>{t('+ 加读口')}</button>
          </div>
          {rd.map((p, i) => (
            <div key={`rd${i}`} data-memports-rd={i} style={rowStyle}>
              <span style={{ width: 42, color: 'var(--text-muted, #888)' }}>rd{i}</span>
              {sel(CLK_OPTS, getSel(p, 'clock_polarity'), (v) => patchRd(i, (n) => setSel(n, 'clock_polarity', v)), t('时钟'), `rd${i}`, true)}
              {sel(EN_OPTS, getSel(p, 'enable_polarity'), (v) => patchRd(i, (n) => setSel(n, 'enable_polarity', v)), t('使能'), `rd${i}`)}
              {sel(RST_OPTS, getSel(p, 'srst_polarity'), (v) => patchRd(i, (n) => setSel(n, 'srst_polarity', v)), t('同步复位'), `rd${i}`)}
              {sel(RST_OPTS, getSel(p, 'arst_polarity'), (v) => patchRd(i, (n) => setSel(n, 'arst_polarity', v)), t('异步复位'), `rd${i}`)}
              {binField(p.init_value, (v) => patchRd(i, (n) => { if (v == null) delete n.init_value; else n.init_value = v; }), bits, t('初值'), `rd${i}`, 'init_value', `[data-memports-rd="${i}"]`)}
              {('srst_polarity' in p) && binField(p.srst_value, (v) => patchRd(i, (n) => { if (v == null) delete n.srst_value; else n.srst_value = v; }), bits, t('同步复位值'), `rd${i}`, 'srst_value', `[data-memports-rd="${i}"]`)}
              {('arst_polarity' in p) && binField(p.arst_value, (v) => patchRd(i, (n) => { if (v == null) delete n.arst_value; else n.arst_value = v; }), bits, t('异步复位值'), `rd${i}`, 'arst_value', `[data-memports-rd="${i}"]`)}
              <span style={{ flex: 1 }} />
              <label title={'transparent' in p ? t('同址写：透明（读到新值）') : 'collision' in p ? t('同址写：冲突（输出 x）') : t('同址写：读到旧值')} style={{ display: 'flex', alignItems: 'center', gap: 3, maxWidth: '100%', minWidth: 0 }}>
                <select data-memports-hazard={i} aria-label={t('同址读写 {port}', { port: `rd${i}` })} value={'transparent' in p ? 'T' : 'collision' in p ? 'X' : 'none'}
                  style={{ ...boxStyle, maxWidth: '100%', minWidth: 0 }}
                  onChange={(e) => patchRd(i, (n) => {
                    delete n.transparent; delete n.collision;
                    if (e.target.value === 'T') n.transparent = true;
                    if (e.target.value === 'X') n.collision = true;
                  })}>
                  <option value="none">{t('同址写：读到旧值')}</option>
                  <option value="T">{t('同址写：透明（读到新值）')}</option>
                  <option value="X">{t('同址写：冲突（输出 x）')}</option>
                </select>
              </label>
              <button type="button" data-memports-del-rd={i} aria-label={t('删除读口 {port}', { port: `rd${i}` })} onClick={() => deletePort('rd', i)}
                style={{ minHeight: 24, minWidth: 24, padding: '0 7px', cursor: 'pointer', border: '1px solid var(--border-subtle, #ccc)',
                  borderRadius: 3, background: 'transparent', color: 'var(--danger, #b91c1c)' }}>{t('删')}</button>
            </div>
          ))}

          <div style={{ padding: '8px 12px 2px', fontSize: 'var(--fs-xs, 11px)', fontWeight: 700, color: 'var(--text-secondary, #666)' }}>
            {t('写口（{count}）', { count: wr.length })}
            <button type="button" data-memports-add-wr="" style={{ marginLeft: 8, minHeight: 24, cursor: 'pointer', border: '1px solid var(--link)',
              borderRadius: 3, background: 'transparent', color: 'var(--link)', fontSize: 'var(--fs-xs, 11px)', padding: '0 6px' }}
              onClick={() => addPort('wr')}>{t('+ 加写口')}</button>
          </div>
          {wr.map((p, i) => (
            <div key={`wr${i}`} data-memports-wr={i} style={rowStyle}>
              <span style={{ width: 42, color: 'var(--text-muted, #888)' }}>wr{i}</span>
              {sel(CLK_OPTS, getSel(p, 'clock_polarity'), (v) => patchWr(i, (n) => setSel(n, 'clock_polarity', v)), t('时钟'), `wr${i}`, true)}
              {sel(EN_OPTS, getSel(p, 'enable_polarity'), (v) => patchWr(i, (n) => setSel(n, 'enable_polarity', v)), t('使能'), `wr${i}`)}
              <label title={t('写使能粒度')}>
                <select data-memports-bitenable={i} aria-label={t('写使能粒度 {port}', { port: `wr${i}` })} style={boxStyle}
                  value={p.no_bit_enable ? 'byte' : 'bit'}
                  onChange={(e) => patchWr(i, (n) => { if (e.target.value === 'bit') delete n.no_bit_enable; else n.no_bit_enable = true; })}>
                  <option value="bit">{t('逐位写使能（{bits} 位）', { bits })}</option>
                  <option value="byte">{t('整字写使能（1 位）')}</option>
                </select>
              </label>
              <span style={{ flex: 1 }} />
              <button type="button" data-memports-del-wr={i} aria-label={t('删除写口 {port}', { port: `wr${i}` })} onClick={() => deletePort('wr', i)}
                style={{ minHeight: 24, minWidth: 24, padding: '0 7px', cursor: 'pointer', border: '1px solid var(--border-subtle, #ccc)',
                  borderRadius: 3, background: 'transparent', color: 'var(--danger, #b91c1c)' }}>{t('删')}</button>
            </div>
          ))}
        </div>

        <div data-memports-foot="" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', rowGap: 8, padding: '8px 12px',
          borderTop: '1px solid var(--border-subtle, #ddd)', fontSize: 'var(--fs-xs, 11px)' }}>
          <span id={ERR_ID} data-memports-hint={err ? undefined : ''} role={err ? 'alert' : undefined} aria-live={err ? 'assertive' : undefined}
            style={{ color: err ? 'var(--danger, #b91c1c)' : 'var(--text-muted, #888)', flex: '1 1 180px', minWidth: 0 }}>
            {err || t('端口按这里的配置重建；改位宽或增删口后，原有连线只在该端口仍存在时才接回。')}
          </span>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto', flex: 'none' }}>
            <button type="button" data-memports-cancel="" onClick={onClose}
              style={{ flex: 'none', whiteSpace: 'nowrap', minHeight: 24, padding: '0 12px', cursor: 'pointer', border: '1px solid var(--border, #ccc)',
                borderRadius: 'var(--radius-sm, 4px)', background: 'transparent', color: 'var(--text, #333)' }}>{t('取消')}</button>
            <button type="button" data-memports-apply="" onClick={apply}
              style={{ flex: 'none', whiteSpace: 'nowrap', minHeight: 24, padding: '0 14px', cursor: 'pointer', border: 'none', borderRadius: 'var(--radius-sm, 4px)',
                background: 'var(--button-bg)', color: 'var(--button-fg)', fontWeight: 600 }}>{t('应用（重建器件）')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
