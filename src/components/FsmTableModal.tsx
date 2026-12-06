import { useEffect, useState } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { useEscapeClose } from '../lib/useEscapeClose';

/**
 * 状态机（digitaljs 的 FSM 器件）转移表编辑器。
 *
 * 数据形状由上游定死，不是这里发明的：
 *  - digitaljs `cells/FSM.mjs` 的 prepare() 按 `trans_table` 逐条
 *    `Vector3vl.fromBin(tr.ctrl_in, bits.in)` / `fromBin(tr.ctrl_out, bits.out)`，
 *    所以 ctrl_in / ctrl_out 必须是**二进制字符串**（可含 x 表示无关位），
 *    state_in / state_out 是**整数**状态号；
 *  - yosys2digitaljs 从 $fsm 的 TRANS_TABLE 解出来的也是这四个字段同一形状
 *    （core.ts:994-1010），所以编译模式复制过来的机器人在这里读写同形。
 *
 * 状态数 / 初始状态 / 位宽都在 digitaljs 的 `_unsupportedPropChanges` 名单里
 * （FSM.mjs:180）—— 改完必须由调用方**重建器件**，不能 cell.set()。
 */

export interface FsmTrans {
  state_in: number;
  ctrl_in: string;
  state_out: number;
  ctrl_out: string;
}

interface Props {
  /** joint cell（digitaljs FSM 实例） */
  cell: any;
  /** 应用改动：调用方用 reconfigureCell 重建器件（保留 id / 位置 / 连线） */
  onApply: (patch: { states: number; init_state: number; bits: { in: number; out: number }; trans_table: FsmTrans[] }) => void;
  onClose: () => void;
}

const BIN_RE = /^[01x]+$/i;

/** 把用户填的串对齐到指定位宽：太长截断、太短右侧补 0；空串按全 x 处理 */
function fitBin(raw: string, width: number): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return 'x'.repeat(width);
  const clean = s.replace(/[^01x]/g, '');
  if (!clean) return 'x'.repeat(width);
  return clean.length >= width ? clean.slice(0, width) : clean.padEnd(width, '0');
}

const cellInput = (width: number) => ({
  width: 8 + 12 * Math.max(1, width), minHeight: 24, boxSizing: 'border-box' as const, padding: '1px 5px', fontSize: 'var(--fs-xs, 11px)',
  fontFamily: 'ui-monospace, monospace', border: '1px solid var(--border, #ccc)', borderRadius: 3,
  background: 'var(--surface, #fff)', color: 'var(--text, #222)',
  // R998：窄档行内让位——输入保原宽、空间不够时随行折，避免把删除钮顶出行外。
  flex: '0 1 auto', minWidth: 0,
});

function StateSelect({ dataKey, value, states, onChange, ariaLabel }: {
  dataKey: string; value: number; states: number; onChange: (v: number) => void; ariaLabel: string;
}) {
  return (
    <select data-fsm-state={dataKey} aria-label={ariaLabel} title={ariaLabel} value={String(value)} onChange={(e) => onChange(Number(e.target.value))}
      style={{ width: 76, flex: '0 0 76px', minHeight: 24, boxSizing: 'border-box', padding: '1px 2px', fontSize: 'var(--fs-xs, 11px)',
        border: '1px solid var(--border, #ccc)', borderRadius: 3,
        background: 'var(--surface, #fff)', color: 'var(--text, #222)' }}>
      {Array.from({ length: states }, (_, s) => <option key={s} value={String(s)}>{s}</option>)}
    </select>
  );
}

export function FsmTableModal({ cell, onApply, onClose }: Props) {
  useEscapeClose(onClose);
  const panelRef = useDialogFocus<HTMLDivElement>();
  const b = cell.get('bits') || { in: 1, out: 1 };
  const [states, setStates] = useState(Math.max(1, Math.min(64, Number(cell.get('states')) || 1)));
  const [init, setInit] = useState(Math.max(0, Number(cell.get('init_state')) || 0));
  const [inBits, setInBits] = useState(Math.max(1, Math.min(16, Number((b as any).in) || 1)));
  const [outBits, setOutBits] = useState(Math.max(1, Math.min(16, Number((b as any).out) || 1)));
  const [rows, setRows] = useState<FsmTrans[]>(() => {
    const src = Array.isArray(cell.get('trans_table')) ? (cell.get('trans_table') as FsmTrans[]) : [];
    return src.map((t) => ({
      state_in: Number(t.state_in) || 0, ctrl_in: String(t.ctrl_in ?? ''),
      state_out: Number(t.state_out) || 0, ctrl_out: String(t.ctrl_out ?? ''),
    }));
  });
  const [err, setErr] = useState('');

  // R1022：校验失败把焦点送回出错的元数据/转移行，并滚进正文可视区——错误页脚长高后，
  // 窄档里原来可见的那一行会被页脚盖住。
  const showError = (selector: string, msg: string) => {
    setErr(msg);
    requestAnimationFrame(() => {
      const el = panelRef.current?.querySelector<HTMLElement>(selector);
      el?.focus();
      el?.scrollIntoView({ block: 'nearest' });
    });
  };
  // 仿真跑着的时候实时显示当前状态：这是 FSM 器件最有说服力的一格（digitaljs 自己
  // 也靠 change:current_state 高亮状态图的圆圈）
  const [cur, setCur] = useState<null | number>(() => {
    const c = cell.get('current_state');
    return c == null ? null : Number(c);
  });
  useEffect(() => {
    const on = () => { const c = cell.get('current_state'); setCur(c == null ? null : Number(c)); };
    cell.on('change:current_state', on);
    // 可见性门（W3）：窗口开着但 webview 隐藏时不轮询；回前台 ≤300ms 追平当前态
    const t = window.setInterval(() => { if (!document.hidden) on(); }, 300);
    return () => { cell.off('change:current_state', on); window.clearInterval(t); };
  }, [cell]);
  // Esc 关窗由 useEscapeClose 统一挂（⛔ 再手挂一份＝同一次 Esc 调两遍 onClose）。

  const setRow = (i: number, patch: Partial<FsmTrans>) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const addRow = (): void => {
    const next = rows.length;
    setRows((rs) => [...rs, { state_in: 0, ctrl_in: '', state_out: 0, ctrl_out: '' }]);
    // R769：新行落 DOM 后把焦点送到它的源状态下拉——键盘用户不必从「+ 添加转移」再 Tab 穿整张表。
    requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>(`[data-fsm-row="${next}"] select`)?.focus();
    });
  };

  const deleteRow = (i: number): void => {
    const next = rows.length > 1 ? Math.min(i, rows.length - 2) : -1;
    setRows((rs) => rs.filter((_, k) => k !== i));
    // R771：删行后原按钮随行卸载，焦点掉 body——交下一行的删除钮；表空了交「+ 添加转移」。
    requestAnimationFrame(() => {
      const scope = panelRef.current;
      const target = next >= 0
        ? scope?.querySelector<HTMLElement>(`[data-fsm-row="${next}"] [data-fsm-del]`)
        : scope?.querySelector<HTMLElement>('[data-fsm-add]');
      target?.focus();
    });
  };

  const apply = () => {
    if (states < 1 || states > 64) { showError('[data-fsm-meta="states"]', t('状态数必须落在 1–64')); return; }
    if (init < 0 || init >= states) { showError('[data-fsm-meta="init"]', t('初始状态必须在 0–{max}', { max: states - 1 })); return; }
    for (const [i, r] of rows.entries()) {
      if (r.state_in < 0 || r.state_in >= states) { showError(`[data-fsm-row="${i}"] [data-fsm-state="state_in"]`, t('第 {row} 行：源状态超出范围', { row: i + 1 })); return; }
      if (r.state_out < 0 || r.state_out >= states) { showError(`[data-fsm-row="${i}"] [data-fsm-state="state_out"]`, t('第 {row} 行：目标状态超出范围', { row: i + 1 })); return; }
      if (r.ctrl_in && !BIN_RE.test(r.ctrl_in)) { showError(`[data-fsm-row="${i}"] [data-fsm-bin="in"]`, t('第 {row} 行：输入条件只能是 0/1/x', { row: i + 1 })); return; }
      if (r.ctrl_out && !BIN_RE.test(r.ctrl_out)) { showError(`[data-fsm-row="${i}"] [data-fsm-bin="out"]`, t('第 {row} 行：输出值只能是 0/1/x', { row: i + 1 })); return; }
    }
    // 同一源状态下两条完全相同的输入条件 = 引擎按顺序取第一条匹配（FSM.mjs 的
    // next_trans），出图上会画出两条一样的弧，看着像冲突。这里只拦完全重复的。
    const seen = new Set<string>();
    for (const [i, r] of rows.entries()) {
      const key = `${r.state_in}|${fitBin(r.ctrl_in, inBits)}`;
      if (seen.has(key)) { showError(`[data-fsm-row="${i}"] [data-fsm-bin="in"]`, t('第 {row} 行：源状态 {state} 已有同样条件的转移', { row: i + 1, state: r.state_in })); return; }
      seen.add(key);
    }
    onApply({
      states, init_state: init, bits: { in: inBits, out: outBits },
      trans_table: rows.map((r) => ({
        state_in: r.state_in, state_out: r.state_out,
        ctrl_in: fitBin(r.ctrl_in, inBits), ctrl_out: fitBin(r.ctrl_out, outBits),
      })),
    });
  };

  const label = String(cell.get('label') || cell.get('celltype') || t('状态机'));
  const num = (v: string) => (v === '' ? '' : String(Number(v)));
  const input = (key: string, aria: string, value: string, set: (s: string) => void, min: number, max: number) => (
    <input data-fsm-meta={key} aria-label={aria} value={value}
      onChange={(e) => set(num(e.target.value))}
      min={min} max={max}
      style={{ width: 52, minHeight: 24, boxSizing: 'border-box', padding: '1px 4px', fontSize: 'var(--fs-xs, 11px)', fontFamily: 'ui-monospace, monospace',
        border: '1px solid var(--border, #ccc)', borderRadius: 3, background: 'var(--surface, #fff)', color: 'var(--text, #222)' }} />
  );

  return (
    // R970：280×360 下标题按字折成 5 行、页脚说明被挤到 46px 宽折 15 行，
    // 取消/应用被顶到视口外；标题改单行省略、页脚允许换行且说明保底 180px。
    <div data-fsm-modal="" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div ref={panelRef} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={t('状态机转移表')}
        style={{ width: 560, maxWidth: 'calc(100vw - 16px)', minWidth: 0, maxHeight: '82vh', display: 'flex', flexDirection: 'column',
          background: 'var(--surface, #fff)', border: '1px solid var(--border, #ccc)',
          borderRadius: 'var(--radius-md, 8px)', boxShadow: '0 12px 40px var(--vscode-widget-shadow, rgba(0,0,0,.35))',
          color: 'var(--text, #222)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
          borderBottom: '1px solid var(--border-subtle, #ddd)', fontSize: 'var(--fs-sm, 12px)', fontWeight: 700 }}>
          <span title={label} style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('状态机转移表 — {label}', { label })}</span>
          <span style={{ flex: 1 }} />
          <span data-fsm-cur="" style={{ flex: 'none', fontWeight: 600, color: 'var(--link)', fontSize: 'var(--fs-xs, 11px)' }}>
            {cur == null ? t('当前状态 —') : t('当前状态 {state}', { state: cur })}
          </span>
          <button type="button" data-fsm-close="" onClick={onClose} aria-label={t('关闭')}
            style={{ flex: 'none', minHeight: 24, minWidth: 24, padding: '0 8px', cursor: 'pointer', border: '1px solid var(--border, #ccc)',
              borderRadius: 3, background: 'transparent', color: 'var(--text, #333)' }}>×</button>
        </div>

        <div style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '6px 12px',
          fontSize: 'var(--fs-xs, 11px)', color: 'var(--text-secondary, #666)',
          borderBottom: '1px solid var(--border-subtle, #eee)', flexWrap: 'wrap' }}>
          <span>{t('状态数')} {input('states', t('状态数'), String(states), (s) => setStates(Number(s) || 0), 1, 64)}</span>
          <span>{t('初始')} {input('init', t('初始'), String(init), (s) => setInit(Number(s) || 0), 0, states - 1)}</span>
          <span>{t('输入位')} {input('in', t('输入位'), String(inBits), (s) => setInBits(Number(s) || 0), 1, 16)}</span>
          <span>{t('输出位')} {input('out', t('输出位'), String(outBits), (s) => setOutBits(Number(s) || 0), 1, 16)}</span>
          <span style={{ flex: 1 }} />
          <button type="button" data-fsm-add="" onClick={addRow}
            style={{ minHeight: 24, padding: '0 8px', cursor: 'pointer', border: '1px solid var(--link)',
              borderRadius: 3, background: 'transparent', color: 'var(--link)', fontWeight: 600 }}>
            {t('+ 添加转移')}
          </button>
        </div>

        <div role="region" aria-label={t('转移列表')} tabIndex={rows.length ? undefined : 0}
          style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {!!rows.length && (
            <div data-fsm-head="" style={{ display: 'flex', gap: 6, padding: '4px 12px', fontSize: 'var(--fs-xs, 11px)',
              color: 'var(--text-muted, #888)', borderBottom: '1px solid var(--border-subtle, #eee)' }}>
              <span style={{ width: 76 }}>{t('源状态')}</span><span style={{ width: 116 }}>{t('输入条件(0/1/x)')}</span>
              <span style={{ width: 76 }}>{t('目标状态')}</span><span style={{ width: 116 }}>{t('输出值(0/1/x)')}</span><span />
            </div>
          )}
          {!rows.length && (
            <div style={{ padding: '10px 12px', fontSize: 'var(--fs-xs, 11px)', color: 'var(--text-muted, #888)' }}>
              {t('还没有转移：点「+ 添加转移」。空表时器件输出恒为 x。')}
            </div>
          )}
          {rows.map((r, i) => (
            <div key={i} data-fsm-row={i} style={{ display: 'flex', flexWrap: 'wrap', rowGap: 4, gap: 6, alignItems: 'center',
              padding: '3px 12px', borderBottom: '1px solid var(--border-subtle, #eee)' }}>
              <StateSelect dataKey="state_in" ariaLabel={t('第 {row} 行源状态', { row: i + 1 })} value={r.state_in} states={states}
                onChange={(v) => setRow(i, { state_in: v })} />
              <input data-fsm-bin="in" title={t('第 {row} 行输入条件', { row: i + 1 })} aria-label={t('第 {row} 行输入条件', { row: i + 1 })} value={r.ctrl_in} placeholder={'1'.repeat(inBits)}
                onChange={(e) => setRow(i, { ctrl_in: e.target.value })}
                style={cellInput(inBits)} />
              <StateSelect dataKey="state_out" ariaLabel={t('第 {row} 行目标状态', { row: i + 1 })} value={r.state_out} states={states}
                onChange={(v) => setRow(i, { state_out: v })} />
              <input data-fsm-bin="out" title={t('第 {row} 行输出值', { row: i + 1 })} aria-label={t('第 {row} 行输出值', { row: i + 1 })} value={r.ctrl_out} placeholder={'0'.repeat(outBits)}
                onChange={(e) => setRow(i, { ctrl_out: e.target.value })}
                style={cellInput(outBits)} />
              <span data-fsm-spacer="" style={{ flex: 1 }} />
              <button type="button" data-fsm-del={i} title={t('删除第 {row} 行转移', { row: i + 1 })} aria-label={t('删除第 {row} 行转移', { row: i + 1 })} onClick={() => deleteRow(i)}
                style={{ minHeight: 24, minWidth: 24, flex: 'none', padding: '0 7px', cursor: 'pointer', border: '1px solid var(--border-subtle, #ccc)',
                  borderRadius: 3, background: 'transparent', color: 'var(--danger, #b91c1c)' }}>{t('删')}</button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, rowGap: 6, alignItems: 'center', padding: '8px 12px',
          borderTop: '1px solid var(--border-subtle, #ddd)', fontSize: 'var(--fs-xs, 11px)' }}>
          <span data-fsm-hint={err ? undefined : ''} role={err ? 'alert' : undefined} aria-live={err ? 'assertive' : undefined}
            style={{ color: err ? 'var(--danger, #b91c1c)' : 'var(--text-muted, #888)', flex: 1, minWidth: 180 }}>
            {err || t('条件串按 {inBits} / {outBits} 位对齐；同一源状态里输入条件相同的两条转移只有一条会生效', { inBits, outBits })}
          </span>
          <span style={{ display: 'flex', gap: 8, marginLeft: 'auto', flex: 'none' }}>
          <button type="button" data-fsm-cancel="" onClick={onClose}
            style={{ minHeight: 24, flex: 'none', padding: '0 12px', cursor: 'pointer', border: '1px solid var(--border, #ccc)',
              borderRadius: 'var(--radius-sm, 4px)', background: 'transparent', color: 'var(--text, #333)' }}>{t('取消')}</button>
          <button type="button" data-fsm-apply="" onClick={apply}
            style={{ minHeight: 24, flex: 'none', padding: '0 14px', cursor: 'pointer', border: 'none', borderRadius: 'var(--radius-sm, 4px)',
              background: 'var(--button-bg)', color: 'var(--button-fg)', fontWeight: 600 }}>{t('应用（重建器件）')}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
