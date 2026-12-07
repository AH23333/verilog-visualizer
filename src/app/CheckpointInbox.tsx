import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { t } from '../i18n';
import IdeError from './IdeError';
import { rowsBelowFold, foldHintCount } from './checkpointFold';
import { fitCheckpointRows, revealDelta, checkpointAvailableHeight } from './checkpointFit';

export interface CheckpointView {
  id: number;
  userOrdinal: number;
  at: number;
  prompt: string;
  codeAvailable: boolean;
  why: string | null;
  sessionAlive: boolean;
  /** sidecar 不在跑时会话档仍可点（Rust 现场拉起并续上 opencode 磁盘会话） */
  sidecarUp?: boolean;
}

interface Props {
  list: CheckpointView[] | null;
  err: string | null;
  busyId: number | null;
  note: string | null;
  onRewind: (id: number, mode: 'session' | 'code' | 'both') => void;
  onRetry?: () => void;
  onClose: () => void;
}

function whenText(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return t('时间没记到');
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? t('时间没记到') : d.toLocaleString();
}

/** R974：宿主/夹具已经带了「读取失败：」时不再套一层「检查点读取失败：」。 */
export function checkpointErrorText(err: string): string {
  const raw = err.trim();
  const prefix = t('检查点读取失败：{msg}', { msg: '' });
  const inner = t('读取失败：');
  if (raw.startsWith(prefix)) return raw;
  if (inner && raw.startsWith(inner)) return `${prefix}${raw.slice(inner.length)}`;
  return `${prefix}${raw}`;
}

/** R1040：IdeError 自己已有「检查点读取失败」标题——正文只交去掉产品前缀的那句，⛔ 标题/正文各念一遍。 */
export function checkpointErrorBody(err: string): string {
  const line = checkpointErrorText(err);
  const prefix = t('检查点读取失败：{msg}', { msg: '' });
  return line.startsWith(prefix) ? line.slice(prefix.length).trim() : line;
}

const cardStyle: CSSProperties = {
  width: '100%', maxWidth: 680, boxSizing: 'border-box', margin: '8px 0 0', padding: '12px 14px',
  background: 'var(--bg-elevated)', color: 'var(--text)', border: '1px solid var(--border)',
  borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md)',
};

const buttonStyle: CSSProperties = {
  flex: '1 1 72px', minHeight: 26, padding: '2px 8px', fontSize: 11.5, fontFamily: 'inherit',
  background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--border)',
  borderRadius: 'var(--radius-md)', cursor: 'pointer',
};

const lockedButtonStyle = (locked: boolean): CSSProperties => locked
  ? { ...buttonStyle, opacity: 0.55, cursor: 'default' }
  : buttonStyle;

export function CheckpointInbox({ list, err, busyId, note, onRewind, onRetry, onClose }: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  // R589（D）：名册盒是内滚的（`maxHeight`＋`overflow:auto`），而行距真窗实测 132px ⇒ 框外必然还有颗。
  // 旧脸不说「还有几颗、能滚」＝用户看见的是一张两颗的册子。这里现量每行下缘对可见折线（⛔ 假设行距）。
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const [below, setBelow] = useState(0);
  const [rowsMax, setRowsMax] = useState<number | null>(null);
  // R866：320×480 档，册顶 78.8＋头 310＋地板行 90＝478.8，坞底 458——行盒已守地板，
  // 整册仍从坞底漏出 20.8px。这里把整册卡在「册顶到坞底」的可用高内，超出部分交给册自己滚。
  const [viewMax, setViewMax] = useState<number | null>(null);
  const rows = list ?? [];
  const measureFold = useCallback(() => {
    const el = rowsRef.current;
    if (!el) { setBelow(0); return; }
    const fold = el.getBoundingClientRect().bottom;
    setBelow(rowsBelowFold([...el.querySelectorAll('[data-vv-cp-row]')].map((r) => r.getBoundingClientRect().bottom), fold));
  }, []);
  useEffect(() => {
    measureFold();   // 册子变长变短、首次挂载都要重认（⛔ 轮询；滚动与颗数变化＝两条现成事件）
    const el = rowsRef.current;
    if (!el) return;
    el.addEventListener('scroll', measureFold, { passive: true });
    return () => { el.removeEventListener('scroll', measureFold); };
  }, [measureFold, rows.length]);
  const titleId = `checkpoint-title-${useId().replace(/:/g, '')}`;
  const scrollHost = useCallback((): HTMLElement | null => {
    let host = rootRef.current?.parentElement ?? null;
    while (host && host !== document.body) {
      if (/(auto|scroll)/.test(getComputedStyle(host).overflowY)) return host;
      host = host.parentElement;
    }
    return null;
  }, []);
  const measureFit = useCallback(() => {
    const root = rootRef.current;
    const rowsEl = rowsRef.current;
    const host = scrollHost();
    if (!root || !rowsEl || !host) return;
    const chrome = root.getBoundingClientRect().height - rowsEl.getBoundingClientRect().height;
    const varMax = Number.parseFloat(getComputedStyle(root).getPropertyValue('--ai-inbox-rows-max'));
    const hostRect = host.getBoundingClientRect();
    const available = checkpointAvailableHeight(host.clientHeight, hostRect.bottom, root.getBoundingClientRect().top);
    if (available === null) return;
    setViewMax((prev) => (prev === available ? prev : available));
    const next = fitCheckpointRows(available, chrome, Number.isFinite(varMax) ? varMax : null);
    if (next !== null) setRowsMax((prev) => (prev === next ? prev : next));
  }, [scrollHost]);
  const reveal = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const host = scrollHost();
    if (!host) { root.scrollIntoView?.({ block: 'nearest' }); return; }
    const hr = host.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    const delta = revealDelta(hr.top, hr.bottom, rr.top, rr.bottom);
    if (delta) host.scrollTop += delta;
  }, [scrollHost]);
  useLayoutEffect(() => {
    if (!list || rows.length === 0) return;
    measureFit();
    const host = scrollHost();
    if (!host || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureFit());
    ro.observe(host);
    return () => ro.disconnect();
  }, [list, rows.length, measureFit, scrollHost]);
  useEffect(() => {
    // 册子挂上去后线程视口还会再分一次高（真窗：首让 8.5px，随后册子又被推下 16.3px）。
    // 两帧＋140ms 各补一次，只补不循环；量到已可见时 revealDelta＝0。
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      reveal();
      raf2 = requestAnimationFrame(reveal);
    });
    const timer = window.setTimeout(reveal, 140);
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      clearTimeout(timer);
    };
  }, [rowsMax, reveal, list, rows.length]);
  return (
    <div
      ref={rootRef}
      id="vv-cp-inbox"
      data-vv-cp-inbox=""
      role="region"
      aria-labelledby={titleId}
      style={viewMax === null ? cardStyle : { ...cardStyle, maxHeight: viewMax, overflowY: 'auto' as const }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <span className="codicon codicon-history" aria-hidden="true" style={{ flex: 'none', color: 'var(--accent)' }} />
        <h3 id={titleId} style={{ flex: '1 1 auto', minWidth: 0, margin: 0, fontSize: 'var(--fs-md)', fontWeight: 600 }}>{t('检查点回滚')}</h3>
        <button type="button" data-vv-cp-close aria-label={t('收起')} onClick={onClose} style={{ ...buttonStyle, flex: 'none', minHeight: 24, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <span className="codicon codicon-chevron-up" aria-hidden="true" />{t('收起')}
        </button>
      </div>
      <p style={{ margin: '6px 0 10px', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)', lineHeight: 1.5 }}>
        {t('每条消息前自动留一个还原点：代码和会话上下文都能回退。')}
        {t('「仅会话」只退上下文、代码不动；「仅代码」只退文件、聊天不动；「两者」一起退。')}
      </p>

      {err && (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, margin: '0 0 8px' }}>
          <IdeError error={checkpointErrorBody(err)} context="problem" title={t('检查点读取失败')}
            action={onRetry ? t('点右侧「重试」重新读取检查点。') : t('关闭这扇面板，打开一个工程后再试。')}
            compact style={{ flex: '1 1 auto', minWidth: 0, margin: 0 }} data-vv-cp-error="" />
          {onRetry && <button type="button" data-vv-cp-retry onClick={onRetry} style={{ flex: 'none', minHeight: 24, padding: '2px 8px', fontSize: 'var(--fs-sm)', fontFamily: 'inherit', background: 'transparent', color: 'var(--text-secondary)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', cursor: 'pointer' }}>{t('重试')}</button>}
        </div>
      )}
      {!err && !list && (
        <p data-vv-cp-loading="" role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)' }}>
          <span className="codicon codicon-loading codicon-modifier-spin" aria-hidden="true" />{t('正在读取检查点…')}
        </p>
      )}
      {list && rows.length === 0 && (
        <p data-vv-cp-empty="" role="status" aria-live="polite" style={{ margin: '0 0 8px', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)' }}>
          {t('还没有检查点。发一条消息后会自动留一个；换用其他 AI 服务或后台没起来时，这里不会记录。')}
        </p>
      )}

      {rows.length > 0 && (
        // R610：帽走 `var(--ai-inbox-rows-max, 440px)`（正本 aiPanelFit.ts・高窗＝440 同值＝改前一字
        // 不动；compact 矮坞＝dockH−117・地板 90）——真窗 r610-f：440 固定帽在坞 207 档让格子上半
        // 350px 常驻 `.ide-ai-dock{overflow:hidden}` 裁区＝册子钮与「收起」头不可达（R605 同形）。
        // R865：兜底补 `px`——旧形 `440` 无单位，CSS 长度不合法，独立挂载/变量缺席时整条
        // `max-height` 失效（harness 20 行实测名册 2417px 无内滚）。
        <div ref={rowsRef} data-vv-cp-rows="" role="list" aria-label={t('检查点回滚')} style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: rowsMax === null ? 'var(--ai-inbox-rows-max, 440px)' : `${rowsMax}px`, overflow: 'auto' }}>
          {rows.map((c) => {
            const canSession = c.userOrdinal >= 1 && (c.sidecarUp === false ? true : c.sessionAlive);
            const canCode = c.codeAvailable;
            const busy = busyId === c.id;
            const lockedSession = busyId !== null || !canSession;
            const lockedCode = busyId !== null || !canCode;
            const lockedBoth = busyId !== null || !(canSession && canCode);
            return (
              <div key={c.id} role="listitem" data-vv-cp-row={String(c.id)} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 9px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--menu-bg)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0, fontSize: 11.5 }}>
                  <b style={{ flex: 'none' }}>{t('第 {n} 号', { n: c.id })}</b>
                  <span style={{ flex: 'none', color: 'var(--text-secondary)' }}>{c.userOrdinal >= 1 ? t('第 {n} 条消息前', { n: c.userOrdinal }) : t('保全')}</span>
                  <span style={{ flex: '1 1 90px', minWidth: 0, color: 'var(--text-muted)', fontSize: 11 }}>{whenText(c.at)}</span>
                  <span data-vv-cp-nocode={canCode ? undefined : ''} data-vv-cp-why={canCode ? undefined : c.why ?? ''} title={canCode ? undefined : t('这个检查点没有代码快照，只能回退会话。')} style={{ flex: 'none', color: canCode ? 'var(--success)' : 'var(--warning)', fontSize: 11 }}>{canCode ? t('有代码') : t('无快照')}</span>
                  <span data-vv-cp-dead={canSession ? undefined : ''} title={canSession ? undefined : t('这个检查点的会话已失效（后台重启过）。')} style={{ flex: 'none', color: canSession ? 'var(--success)' : 'var(--text-muted)', fontSize: 11 }}>{canSession ? t('有会话') : t('会话断')}</span>
                </div>
                <div title={c.prompt} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: 11.5 }}>
                  {c.prompt || t('（话头没记下）')}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" data-vv-cp-rewind={`${c.id}:session`} aria-disabled={lockedSession || undefined}
                    aria-label={t('回退第 {n} 号检查点的会话', { n: c.id })}
                    title={c.userOrdinal < 1 ? t('这是回滚前的自动代码快照，没有可回退的会话。') : canSession ? t('只回退会话上下文，代码保持不动。') : t('这个检查点的会话已失效（后台重启过），只能回退代码。')}
                    style={lockedButtonStyle(lockedSession)} onClick={() => { if (!lockedSession) onRewind(c.id, 'session'); }}>
                    {busy ? t('回滚中…') : t('仅会话')}
                  </button>
                  <button type="button" data-vv-cp-rewind={`${c.id}:code`} aria-disabled={lockedCode || undefined}
                    aria-label={t('回退第 {n} 号检查点的代码', { n: c.id })}
                    title={canCode ? t('只回退代码，聊天和上下文保持不动。') : t('这个检查点没有代码快照，只能回退会话。')}
                    style={lockedButtonStyle(lockedCode)} onClick={() => { if (!lockedCode) onRewind(c.id, 'code'); }}>
                    {busy ? t('回滚中…') : t('仅代码')}
                  </button>
                  <button type="button" data-vv-cp-rewind={`${c.id}:both`} aria-disabled={lockedBoth || undefined}
                    aria-label={t('回退第 {n} 号检查点的会话和代码', { n: c.id })}
                    title={canSession && canCode ? t('会话和代码一起回退到这颗。') : !canCode ? t('没有代码快照，只能回退会话。') : t('会话已失效，只能回退代码。')}
                    style={lockedButtonStyle(lockedBoth)} onClick={() => { if (!lockedBoth) onRewind(c.id, 'both'); }}>
                    {busy ? t('回滚中…') : t('两者')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* R589（D）：框外还剩几颗必须当场说得出（旧脸＝一张只有两颗的册子，剩下的靠猜）。
          现量每行下缘对折线 ⇒ 滚到底自清；名册没到场／空册 ⇒ ⛔ 提示（没数可报）。 */}
      {foldHintCount(rows.length, below) > 0 && (
        <p data-vv-cp-more="" role="status" aria-live="polite" style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>
          {t('下面还有 {n} 个检查点，可滚动查看。', { n: foldHintCount(rows.length, below) })}
        </p>
      )}

      {note && <p data-vv-cp-note="" role="status" aria-live="polite" style={{ margin: '10px 0 0', overflowWrap: 'anywhere', color: note.startsWith('⚠') ? 'var(--danger)' : 'var(--text-secondary)', fontSize: 'var(--fs-sm)' }}>{note}</p>}
    </div>
  );
}
