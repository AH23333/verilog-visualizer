import { useRef, useState } from 'react';
import { useDialogFocus } from '../lib/useDialogFocus';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）
import { useEscapeClose } from '../lib/useEscapeClose';
import { imeComposing } from '../app/keyboardGuards';

/**
 * 存储器（RAM）内容查看 / 编辑器。
 * digitaljs 架构里 gate 即 jointjs cell —— cell.memdata 就是 Mem3vl 实例（prepare 后就绪）：
 * - 读：cell.memdata.get(addr).toString()
 * - 写：cell.memdata.set(addr, Vector3vl.fromBin(bin, bits)) + cell.trigger('manualMemChange', cell)
 *   （engine 原生监听 manualMemChange 并重新入队，修改立即生效）
 * - 持久化：serializePaper 从实例字段导出 memdataInit 快照，电路重建后 restoreMemoryData 回写。
 *   不能用 memdata 属性名 —— digitaljs 的 initialize 会 removeProp('memdata')。
 */

interface Props {
  cell: any;
  /** 兼容旧签名（未使用） */
  circuitRef?: { current: any };
  onClose: () => void;
}

export function MemoryViewModal({ cell, onClose }: Props) {
  useEscapeClose(onClose);
  const panelRef = useDialogFocus<HTMLDivElement>();
  // R650：`Number(...)||1` 防 NaN 不防小数与负数——手编档 bits:8.5 直落 `BigInt(bits)`（非整
  // RangeError＝commit 当场炸）、bits:-3 落 `'x'.repeat(-3)`（Invalid count 炸）与 `1n<<-3n`
  // （负移 RangeError）。源头一尺：截 int＋帽底 1（JSON 值域⛔ Infinity/NaN＝三患种封死）。
  const bits = Math.max(1, Math.trunc(Number(cell.get('bits')) || 1));
  const abits = Math.max(1, Math.trunc(Number(cell.get('abits')) || 2));
  const capped = Math.min(abits, 8); // 最多展示 256 字，防止巨表卡死
  const words = 1 << capped;
  const mem: any = (cell as any).memdata ?? null;
  const readRows = (): string[] => {
    const arr: string[] = [];
    for (let a = 0; a < words; a++) {
      try {
        arr.push(mem ? String(mem.get(a)).replace(/^Vector3vl\s+/, '') : 'x');
      } catch { arr.push('x'); }
    }
    return arr;
  };
  const [rows, setRows] = useState<string[]>(readRows);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  // R667vo：Esc 收编辑曾只 setEditing(null)，卸载触发的 blur 仍把草稿提交（取消反成写入）；
  // 且焦点掉回 body。skipBlurCommitRef 吃掉收尾 blur，Esc 后把焦点还给本行「编辑」钮。
  const skipBlurCommitRef = useRef(false);
  const focusEdit = (addr: number): void => {
    queueMicrotask(() => document.querySelector<HTMLElement>(`[data-mem-edit="${addr}"]`)?.focus());
  };
  const cancelEdit = (addr: number): void => {
    skipBlurCommitRef.current = true;
    setEditing(null); setDraft(''); setErr('');
    focusEdit(addr);
  };

  // Escape 关闭（走 onClose —— 关闭时 SandboxCanvas 会 commit，生成 memdataInit 快照）。
  // 编辑中那颗 Esc 由输入框自己吃掉（stopPropagation），不会冒到这里的 window 监听。

  const decOf = (bin: string): string => {
    if (/x/i.test(bin)) return 'x';
    // R639：旧形 parseInt(bin,2)＝Number 精度墙（>53 位数据字十进制读数错，同 R636 hexVal 族）。
    try { return String(BigInt(`0b${bin}`)); } catch { return 'x'; }
  };

  const commit = (addr: number, input: string) => {
    const s = input.trim().toLowerCase();
    let bin: string;
    // 63-1：空草稿⛔ 等同全 x（失焦/切行会把已知数据无确认写成未知值）。空输入按校验失败，
    // 原值与草稿都保留；只有显式 x 串才写未知值。
    if (s === '') {
      setErr(t('输入为空，未写入存储器；请按 Esc 取消，或输入十进制、等长二进制或 x。'));
      return false;
    }
    // R640：'x' 单字符旧独苗——显示行形是**全宽位串**（如 '00x0'），等长 'xxxx' 位串却走
    // else 静默拒＝输入面与显示面自相矛盾。放行 x 串（归一为全宽）。
    if (/^x+$/.test(s)) {
      bin = 'x'.repeat(bits);
    } else if (/^[01]+$/.test(s) && s.length === bits) {
      bin = s; // 直接按二进制输入
    } else if (/^\d+$/.test(s)) {
      // R639：`1 << bits` 是 int32 环绕——bits=31 → 1<<31＝-2147483648＝任何非负数都被拒；
      // bits=32 → mod32 环绕＝1＝连 1 都拒；且 parseInt 长十进制串（>2^53）本身失精。
      // 全换 BigInt：范围判定与位串生成同尺（64 位数据字正解）。
      const n = BigInt(s);
      if (n >= (1n << BigInt(bits))) {
        setErr(t('请输入 0–{max} 的十进制、{bits} 位二进制或 x', { max: String((1n << BigInt(bits)) - 1n), bits }));
        return false;
      }
      bin = n.toString(2).padStart(bits, '0');
    } else {
      setErr(t('请输入 0–{max} 的十进制、{bits} 位二进制或 x', { max: String((1n << BigInt(bits)) - 1n), bits }));
      return false;
    }
    if (!mem) {
      setErr(t('引擎还没就绪，无法写入存储器。'));
      return false;
    }
    try {
      const v0 = mem.get(0);
      const Ctor = v0.constructor; // Vector3vl（digitaljs 未导出，从实例取）
      mem.set(addr, Ctor.fromBin(bin, bits));
      // engine 原生监听 manualMemChange —— 重新入队，修改立即生效
      cell.trigger('manualMemChange', cell);
    } catch (e) {
      // UI-53：写失败绝不能照样更新界面行——那会让用户以为改成功了。
      setErr(t('写入存储器失败：{msg}', { msg: String((e as { message?: string })?.message ?? e) }));
      return false;
    }
    setRows(prev => { const n = [...prev]; n[addr] = bin; return n; });
    setEditing(null); setDraft(''); setErr('');
    return true;
  };

  /** 批量填充全部字（运行中立即生效 + rows 同步）；展示帽 256 之外的字一并填——
   *  「清零/全置 1」的「全部」＝整片内存（G9，22 号档），⛔ 只填看得见的前 256。 */
  const fillAll = (bit: '0' | '1') => {
    if (!mem) {
      setErr(t('引擎还没就绪，无法写入存储器。'));
      return;
    }
    const total = 1 << Math.min(Math.max(abits, 1), 12); // 防御帽与 sandboxCellMenu.fillMem 同尺
    // 63-2：批量写是事务——先快照全部旧值；中途失败回滚已写地址，并从引擎重读可见行。
    // 旧形只报笼统失败、rows 不动＝屏幕/运行中电路/保存快照三幅面孔。
    const before: any[] = [];
    let written = 0;
    let failedAt = 0;
    try {
      const v0 = mem.get(0);
      const Ctor = v0.constructor;
      for (let a = 0; a < total; a++) { failedAt = a; before.push(mem.get(a)); }
      const vec = bit === '1' ? Ctor.fromBin('1'.repeat(bits), bits) : Ctor.zeros(bits);
      for (let a = 0; a < total; a++) { failedAt = a; mem.set(a, vec); written++; }
      cell.trigger('manualMemChange', cell);
    } catch (e) {
      let rolledBack = true;
      for (let a = 0; a < written; a++) {
        try { mem.set(a, before[a]); } catch { rolledBack = false; }
      }
      try { cell.trigger('manualMemChange', cell); } catch { /* 回滚后的重入队 best-effort */ }
      setRows(readRows());
      setErr(rolledBack
        ? t('批量写入在第 {n} 个字失败，已回滚已写入的 {done} 个字：{msg}', { n: failedAt + 1, done: written, msg: String((e as { message?: string })?.message ?? e) })
        : t('批量写入在第 {n} 个字失败，已写入的 {done} 个字未能全部回滚；行值已按引擎现状刷新：{msg}', { n: failedAt + 1, done: written, msg: String((e as { message?: string })?.message ?? e) }));
      return;
    }
    setRows(readRows());
    setErr('');
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1200,
      display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      role="dialog" aria-modal="true" aria-label={t('存储器内容')}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} tabIndex={-1} data-memory-view style={{ background: 'var(--surface, #fff)', borderRadius: 8,
        width: bits > 16 ? 560 : 420, maxWidth: 'calc(100vw - 16px)', minWidth: 0, maxHeight: '80vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 12px 40px var(--vscode-widget-shadow, rgba(0,0,0,.35))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minWidth: 0,
          padding: '8px 12px', borderBottom: '1px solid var(--border-subtle, #ddd)' }}>
          <span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontSize: 'var(--fs-sm, 13px)', fontWeight: 600 }}>
            {t('存储器内容 · {bits} 位 × {words} 字', { bits, words: 1 << capped })}{capped < abits ? t('（仅显示前 256 字）') : ''}
          </span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flex: 'none' }}>
            <button type="button" data-mem-fill="0" onClick={() => fillAll('0')} title={t('全部写 0')}
              style={{ flex: 'none', minHeight: 24, padding: '0 8px', fontSize: 'var(--fs-xs, 11px)', cursor: 'pointer',
                border: '1px solid var(--border-subtle, #ccc)', borderRadius: 3, background: 'transparent' }}>{t('清零')}</button>
            <button type="button" data-mem-fill="1" onClick={() => fillAll('1')} title={t('全部写 1')}
              style={{ flex: 'none', minHeight: 24, padding: '0 8px', fontSize: 'var(--fs-xs, 11px)', cursor: 'pointer',
                border: '1px solid var(--border-subtle, #ccc)', borderRadius: 3, background: 'transparent' }}>{t('全置 1')}</button>
            <button type="button" onClick={onClose} data-testid="memory-close" aria-label={t('关闭')} title={t('关闭')} style={{ flex: 'none', border: 'none', background: 'transparent',
              cursor: 'pointer', fontSize: 16, lineHeight: 1, width: 24, height: 24, display: 'grid', placeItems: 'center' }}>×</button>
          </div>
        </div>
        <div style={{ padding: '4px 12px', fontSize: 'var(--fs-xs, 11px)', color: 'var(--text-muted, #888)',
          borderBottom: '1px solid var(--border-subtle, #ddd)' }}>
          {/* R639：`1 << bits` 提示位宽 ≥31 环绕＝上界文案乱数（与 commit 判定脱钩）——BigInt 同尺 */}
          {t('点击数值编辑：输入十进制（0–{max}）、等长二进制（如 {hint}）或 x。', { max: String((1n << BigInt(bits)) - 1n), hint: bits === 4 ? '0101' : '1' })}
          {/* R1010：两句独立翻译直接相邻会粘成英文 `x.Edits`——第二句显式带前导空格。 */}
          {mem ? ` ${t('修改立即写入运行中的电路。')}` : t('（引擎未运行，仅展示）')}
          {err && <div id="vv-mem-edit-error" role="alert" style={{ color: 'var(--danger, #b91c1c)', marginTop: 2 }}>{err}</div>}
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {rows.map((bin, addr) => (
            <div key={addr} data-mem-row={addr} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, rowGap: 4,
              padding: '2px 12px', fontSize: 'var(--fs-xs, 11px)', fontFamily: 'ui-monospace, monospace',
              borderBottom: '1px solid var(--border-subtle, #eee)' }}>
              <span style={{ width: 46, color: 'var(--text-muted, #888)' }}>#{addr}</span>
              <span style={{ width: 36, color: 'var(--text-muted, #888)' }}>{addr.toString(2).padStart(abits, '0')}</span>
              {/* R996：位串按浏览器默认宽度会缩到 16/32/64px，而 8/16/32 位正文实宽 50/99/199px，
                  直接压在十进制与「编辑」钮上。max-content 保正文整宽，maxWidth 100% 让超长位宽
                  在行内折行；行本身允许 wrap，窄档不再互相覆盖。 */}
              <span title={bin} className="mem-bin" style={{ width: 'max-content', flex: '0 0 auto', maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-all' }}>{bin}</span>
              <span className="mem-dec" style={{ width: 'max-content', flex: '0 0 auto', color: 'var(--text-muted, #888)' }}>= {decOf(bin)}</span>
              <span className="mem-spacer" style={{ flex: 1 }} />
              {editing === addr ? (
                <input autoFocus data-mem-input className="mem-edit" aria-label={t('地址 #{addr} 的值', { addr })} value={draft}
                  aria-invalid={err ? 'true' : undefined}
                  aria-describedby={err ? 'vv-mem-edit-error' : undefined}
                  onChange={(e) => { setDraft(e.target.value); if (err) setErr(''); }}
                  onBlur={() => { if (skipBlurCommitRef.current) { skipBlurCommitRef.current = false; return; } commit(addr, draft); }}
                  onKeyDown={(e) => {
                    if (imeComposing(e.nativeEvent)) return;
                    if (e.key === 'Enter') { if (commit(addr, draft)) { skipBlurCommitRef.current = true; focusEdit(addr); } }
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(addr); }
                  }}
                  style={{ width: 90, minHeight: 24, padding: '0 5px', fontSize: 'var(--fs-xs, 11px)',
                    border: '1px solid var(--accent, #2563eb)', borderRadius: 3 }} />
              ) : (
                <button type="button" data-mem-edit={addr} className="mem-edit" aria-label={t('编辑地址 #{addr}', { addr })} disabled={!mem}
                  title={!mem ? t('引擎还没就绪，无法写入存储器。') : undefined}
                  onClick={() => { skipBlurCommitRef.current = false; setEditing(addr); setDraft(/x/.test(bin) ? '' : decOf(bin)); setErr(''); }}
                  style={{ minHeight: 24, minWidth: 24, padding: '0 8px', fontSize: 'var(--fs-xs, 11px)', cursor: mem ? 'pointer' : 'not-allowed',
                    opacity: mem ? 1 : 0.5,
                    border: '1px solid var(--border-subtle, #ccc)', borderRadius: 3,
                    background: 'transparent', color: 'var(--text, #333)' }}>
                  {t('编辑')}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
