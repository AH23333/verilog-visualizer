import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { t } from '../i18n';
import { errorText } from './errorText';
import { flatDiffLines, clipFlatDiff } from './diffReview';
import {
  APPROVAL_DETAIL_CAP,
  claimApprovalSurface,
  collapseDetail,
  dismissInlineApproval,
  getApprovalSurfaceSnapshot,
  getInlineApprovalSnapshot,
  replyInlineApproval,
  subscribeApprovalSurface,
  subscribeInlineApprovals,
  type ApprovalCardButton,
  type DiffPreview,
  type InlineApprovalRecord,
} from '../lib/host/approvalClient';

const cardStyle: CSSProperties = {
  width: '100%',
  maxWidth: 680,
  boxSizing: 'border-box',
  margin: '8px 0',
  padding: '12px 14px',
  background: 'var(--bg-elevated)',
  color: 'var(--text)',
  border: '1px solid var(--border)',
  borderLeft: '3px solid var(--warning)',
  borderRadius: 'var(--radius-md)',
  boxShadow: 'var(--shadow-md)',
};

const headingStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  margin: '0 0 6px',
  color: 'var(--text)',
  fontSize: 'var(--fs-md)',
  fontWeight: 600,
  lineHeight: 1.45,
};

const detailStyle: CSSProperties = {
  margin: '0 0 10px',
  color: 'var(--text-secondary)',
  fontSize: 'var(--fs-sm)',
  lineHeight: 1.55,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};

const moreStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 3,
  minHeight: 24,
  margin: '4px 0 0',
  padding: 0,
  border: 0,
  background: 'transparent',
  color: 'var(--link)',
  cursor: 'pointer',
  font: 'inherit',
  textDecoration: 'underline',
  textUnderlineOffset: 2,
};

function ApprovalAction({ button, disabled, onClick }: { button: ApprovalCardButton; disabled: boolean; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  const primary = button.primary === true;
  const background = primary ? 'var(--button-bg)' : 'transparent';
  const border = primary ? 'var(--button-bg)' : 'var(--border)';
  const color = primary ? 'var(--button-fg)' : 'var(--text-secondary)';
  return (
    <button
      type="button"
      data-vv-approval-btn={button.value}
      data-vv-approval-btn-locked={disabled ? '1' : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: 28, padding: '0 16px',
        boxSizing: 'border-box', borderRadius: 'var(--radius-md)', border: `1px solid ${border}`,
        background: hover && !disabled ? (primary ? 'var(--button-bg)' : 'var(--menu-hover)') : background,
        filter: hover && !disabled && primary ? 'brightness(0.92)' : undefined,
        color: hover && !disabled && !primary ? 'var(--text)' : color,
        font: 'var(--fs-md)/1 system-ui,-apple-system,sans-serif', fontWeight: 600,
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1,
        transition: 'background var(--transition-fast),border-color var(--transition-fast),color var(--transition-fast)',
      }}
    >
      {button.label}
    </button>
  );
}

function ApprovalDiff({ diff }: { diff: DiffPreview }) {
  const [open, setOpen] = useState(false);
  const bodyId = `approval-diff-${useId().replace(/:/g, '')}`;
  const lines = useMemo(() => diff.kind === 'diff' ? flatDiffLines(diff.old, diff.new) : [], [diff]);
  const clip = useMemo(() => clipFlatDiff(lines), [lines]);
  if (diff.kind !== 'diff') return null;
  const shown = open ? lines : clip?.lines ?? lines;
  const add = lines.filter((line) => line.op === 'add').length;
  const del = lines.filter((line) => line.op === 'del').length;
  return (
    <div data-vv-approval-diff="1" style={{ margin: '0 0 10px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--menu-bg)', overflow: 'hidden' }}>
      <div style={{ padding: '6px 10px', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
        {t('改动预览（{add} 行新增、{del} 行删除）', { add, del })}
      </div>
      <div id={bodyId} role="region" aria-label={t('改动预览（{add} 行新增、{del} 行删除）', { add, del })} tabIndex={0} style={{ maxHeight: open ? 360 : 220, overflow: 'auto', padding: '4px 0', color: 'var(--text)', font: 'var(--fs-sm)/1.5 ui-monospace,SFMono-Regular,Consolas,monospace' }}>
        {shown.map((line, index) => (
          <div key={index} style={{ padding: '0 10px', whiteSpace: 'pre', color: line.op === 'add' ? 'var(--success)' : line.op === 'del' ? 'var(--danger)' : 'var(--text)' }}>
            {line.op === 'add' ? '+ ' : line.op === 'del' ? '- ' : '  '}{line.text}
          </div>
        ))}
      </div>
      {clip && (
        <button type="button" data-vv-approval-diff-more="1" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((value) => !value)} style={{ ...moreStyle, margin: '4px 10px 8px' }}>
          {open ? <ChevronUp aria-hidden="true" size={13} /> : <ChevronDown aria-hidden="true" size={13} />}
          {open ? t('（收起）') : t('…另有 {n} 行未显示——展开查看', { n: clip.hidden })}
        </button>
      )}
    </div>
  );
}

function InlineApprovalCard({ record }: { record: InlineApprovalRecord }) {
  const [detailOpen, setDetailOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const titleId = `approval-title-${useId().replace(/:/g, '')}`;
  const detailId = `${titleId}-detail`;
  const collapsed = collapseDetail(record.opts.detail, APPROVAL_DETAIL_CAP);
  const failed = record.phase === 'error';
  const busy = record.phase === 'replying';
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [record.phase]);
  return (
    <div
      ref={rootRef}
      data-vv-approval={record.opts.id}
      data-vv-approval-state={record.phase}
      role="group"
      aria-labelledby={titleId}
      aria-live="polite"
      aria-busy={busy}
      style={{ ...cardStyle, borderLeftColor: failed ? 'var(--danger)' : 'var(--warning)' }}
    >
      <div id={titleId} style={headingStyle}>
        <TriangleAlert size={16} aria-hidden="true" style={{ flex: 'none', marginTop: 1, color: failed ? 'var(--danger)' : 'var(--warning)' }} />
        <span style={{ flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere' }}>{failed ? t('⚠ 审批结果发送失败') : record.opts.title.replace(/^⚠\s*/u, '')}</span>
      </div>
      {failed ? (
        <div data-vv-approval-error role="alert" style={detailStyle}>
          <div style={{ marginBottom: 6, color: 'var(--text)' }}>{record.opts.title.replace(/^⚠\s*/u, '')}</div>
          <div>{t('审批应答没有送达审批服务——超时后会自动拒绝。')}</div>
          <div style={{ marginTop: 4, color: 'var(--danger)' }}>{errorText(record.error)}</div>
        </div>
      ) : (
        <>
          <div style={detailStyle}>
            <span id={detailId}>{collapsed && !detailOpen ? `${collapsed.head}…` : record.opts.detail}</span>
            {collapsed && (
              <button type="button" data-vv-approval-more="1" aria-expanded={detailOpen} aria-controls={detailId} onClick={() => setDetailOpen((value) => !value)} style={moreStyle}>
                {detailOpen ? <ChevronUp aria-hidden="true" size={13} /> : <ChevronDown aria-hidden="true" size={13} />}
                {detailOpen ? t('（收起）') : t('…另有 {n} 字未显示——点开看全', { n: collapsed.hidden })}
              </button>
            )}
          </div>
          {record.opts.diff && <ApprovalDiff diff={record.opts.diff} />}
          {busy && <div role="status" aria-live="polite" style={{ ...detailStyle, display: 'flex', alignItems: 'center', gap: 6 }}><span className="codicon codicon-loading codicon-modifier-spin" aria-hidden="true" />{t('正在发送审批结果…')}</div>}
        </>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {failed && record.opts.buttons.map((button) => (
          <ApprovalAction key={button.value} button={button} disabled={false} onClick={() => replyInlineApproval(record.opts.id, button.value)} />
        ))}
        {failed ? (
          <ApprovalAction button={{ value: 'dismiss', label: t('知道了') }} disabled={false} onClick={() => dismissInlineApproval(record.opts.id)} />
        ) : record.opts.buttons.map((button) => (
          <ApprovalAction key={button.value} button={button} disabled={busy} onClick={() => replyInlineApproval(record.opts.id, button.value)} />
        ))}
      </div>
    </div>
  );
}

export function AgentApprovalInbox({ surfaceId }: { surfaceId: string }) {
  const records = useSyncExternalStore(subscribeInlineApprovals, getInlineApprovalSnapshot, getInlineApprovalSnapshot);
  const surface = useSyncExternalStore(subscribeApprovalSurface, getApprovalSurfaceSnapshot, getApprovalSurfaceSnapshot);
  useEffect(() => {
    claimApprovalSurface(surfaceId);
    return () => {
      if (getApprovalSurfaceSnapshot() === surfaceId) claimApprovalSurface(surfaceId === 'chatpanel' ? 'aipanel' : 'chatpanel');
    };
  }, [surfaceId]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(records.length);
  useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = records.length;
    if (records.length >= prev) return;
    // R773：审批卡随应答卸载后焦点会掉回 body——先交下一张卡的第一颗动作钮；一张不剩时交回
    // 当前脸的 composer。只在焦点已落 body 时接管，⛔ 抢用户正在输入的地方。
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const next = rootRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      if (next) { next.focus(); return; }
      const composer = surfaceId === 'chatpanel'
        ? document.querySelector<HTMLElement>('[data-chat-composer-input]')
        : document.querySelector<HTMLElement>('[data-workbench-ai-composer-input]');
      composer?.focus();
    });
  }, [records.length, surfaceId]);
  if (surface !== surfaceId || records.length === 0) return null;
  return (
    <div ref={rootRef} data-vv-approval-inbox={surfaceId} onPointerDownCapture={() => claimApprovalSurface(surfaceId)} onFocusCapture={() => claimApprovalSurface(surfaceId)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
      {records.map((record) => <InlineApprovalCard key={record.opts.id} record={record} />)}
    </div>
  );
}
