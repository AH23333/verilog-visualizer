/**
 * 检查点回滚的对话框脸（批②第二块）——骨架照 SnapshotDialog（同一张 modal 面孔，
 * 选择器纪律同 #153：活闸按 data-* 认元素，中文⛔ 当锚点）。
 *
 * 一行＝一颗检查点：号・「第 N 条消息前」・时间・触发话头 80 字，状态照名册真值念
 * （代码影子在不在——不在带 why；会话活不活——sidecar 重启换会话＝已断），三档按钮
 * 各自按可退性停用（⛔ 摆点不动的死钮——停用的 title 说出为什么）。
 */
import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { pushOverlay, popOverlay } from './overlayStack';
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';   // R531·U13：Esc 台账（对话框报到/守卫）

export interface CheckpointView {
  id: number;
  userOrdinal: number;
  at: number;
  prompt: string;
  codeAvailable: boolean;
  why: string | null;
  sessionAlive: boolean;
  /** 批②第三块：sidecar 在跑否——不在跑时会话档仍可点（Rust 现场拉起并续上 opencode 磁盘会话） */
  sidecarUp?: boolean;
}

interface Props {
  list: CheckpointView[] | null;
  err: string | null;
  busyId: number | null;
  note: string | null;
  onRewind: (id: number, mode: 'session' | 'code' | 'both') => void;
  onClose: () => void;
}

/** `at`（epoch 毫秒）→ 人读的一行；缺／0＝说"时间没记到"而⛔ 编一颗假时间（SnapshotDialog 同款口径）。 */
function whenText(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return t('时间没记到');
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? t('时间没记到') : d.toLocaleString();
}

const btnStyle: React.CSSProperties = {
  flex: 'none', padding: '1px 8px', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit',
  background: 'transparent', color: 'var(--ide-chrome-fg)',
  border: '1px solid var(--ide-border-strong)', borderRadius: 4,
};

export function CheckpointDialog({ list, err, busyId, note, onRewind, onClose }: Props) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const panelRef = useRef<HTMLDivElement | null>(null);
  // 裸 document 监听留作兜底：焦点全不在册（palette/quickInput——路由不抢）时本层还得自己关得上。
  // R531·U13（16 号档 P3）：Esc 在场报到（对话框开着＝台账上有我；卸载销账——zen 双击计票的
  //  让路面）＋escBelongsTo 守卫：更上层后开者让路，⛔ 兜底监听连坐关掉人家底下的对话框。
  useEffect(() => {
    claimEsc('vv-checkpoint-dialog');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && escBelongsTo('vv-checkpoint-dialog')) closeRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => { releaseEsc('vv-checkpoint-dialog'); document.removeEventListener('keydown', onKey); };
  }, []);
  // F19（15 号档甲·Esc 误路由）：对话框进浮层栈注册——Esc 路由按栈顶归属后，「审批卡在屏
  // （挂卡即抢焦点）＋本对话框后开」时 Esc 归本对话框（栈顶），⛔ 被卡吃掉（旧形：overlayStack
  // 含焦点路由把卡 deny＋stopPropagation 拦死本层＝「deny 被点＋对话框关不上」，回滚枪无声被拒）。
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    pushOverlay({ id: 'vv-checkpoint-dialog', element: panel, close: () => closeRef.current() });
    return () => popOverlay('vv-checkpoint-dialog');
  }, []);

  const rows = list ?? [];
  return (
    <div data-vv-cp-dialog="" onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}>
      <div onClick={(e) => e.stopPropagation()} data-vv-cp-panel="" ref={panelRef}
        style={{
          background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)',
          padding: '20px 24px', minWidth: 520, maxWidth: 760, maxHeight: '80vh', display: 'flex', flexDirection: 'column',
          boxShadow: 'var(--shadow-lg)', color: 'var(--text)',
        }}>
        <h2 style={{ margin: 0, fontSize: 'var(--fs-xl)', fontWeight: 600 }}>{t('检查点回滚')}</h2>
        <p className="d" style={{ margin: '6px 0 10px' }}>
          {t('每条你发出的消息前自动记一颗：git 影子罩住代码面（agent 改的、bash 跑出来的都在网里），opencode 会话记住上下文。')}
          {t('「仅会话」只退上下文、代码不动；「仅代码」只退文件、聊天不动；「两者」一起退。')}
        </p>

        {err && <p className="d" data-vv-cp-error style={{ color: 'var(--danger)' }}>{t('没能问出检查点名册：')}{err}</p>}
        {!err && !list && <p className="d" data-vv-cp-loading>{t('正在问宿主名册…')}</p>}
        {list && rows.length === 0 && (
          <p className="d" data-vv-cp-empty>
            {t('还没有检查点——opencode 后端下每发一条消息自动记一颗（其他后端不记；sidecar 没起时名册也读不出）。')}
          </p>
        )}

        {rows.length > 0 && (
          <div data-vv-cp-rows="" style={{ flex: 1, overflow: 'auto', minHeight: 80 }}>
            {rows.map((c) => {
              // 批②第三块：sidecar 不在跑＝会话档照常可点（Rust ensure 现场拉起＋resume 续上同一会话）；
              // 在跑才按 sessionAlive 判（换过会话＝那颗真退不了）。
              const canSession = c.userOrdinal >= 1 && (c.sidecarUp === false ? true : c.sessionAlive);
              const canCode = c.codeAvailable;
              return (
                <div key={c.id} data-vv-cp-row={String(c.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', borderBottom: '1px solid var(--border)' }}>
                  <b style={{ minWidth: 52, flex: 'none' }}>{t('第 {n} 号', { n: c.id })}</b>
                  <span className="d" style={{ minWidth: 108, flex: 'none' }} title={c.userOrdinal >= 1 ? t('这条消息发出前的工作树/上下文') : t('回滚前自动记的现文保全（纯代码）')}>
                    {c.userOrdinal >= 1 ? t('第 {n} 条消息前', { n: c.userOrdinal }) : t('保全')}
                  </span>
                  <span className="d" style={{ minWidth: 150, flex: 'none' }}>{whenText(c.at)}</span>
                  <span className="d" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={c.prompt}>
                    {c.prompt || t('（话头没记下）')}
                  </span>
                  <span className="d" style={{ flex: 'none', fontSize: 10.5 }}>
                    {canCode
                      ? <span style={{ color: 'var(--ide-chrome-muted)' }}>{t('代码✓')}</span>
                      : <span data-vv-cp-nocode style={{ color: 'var(--warning)' }} title={c.why ?? ''}>{t('无影子')}</span>}
                    {' '}
                    {c.userOrdinal < 1
                      ? <span style={{ color: 'var(--ide-chrome-muted)' }} title={t('回滚前自动记的现文保全')}>{t('纯代码')}</span>
                      : c.sidecarUp === false
                        ? <span style={{ color: 'var(--ide-chrome-muted)' }} title={t('sidecar 未在跑——点「仅会话/两者」现场拉起并续上')}>{t('待拉起')}</span>
                        : canSession
                          ? <span style={{ color: 'var(--ide-chrome-muted)' }}>{t('会话✓')}</span>
                          : <span data-vv-cp-dead style={{ color: 'var(--warning)' }} title={t('属于上一个 opencode 会话（sidecar 重启过）')}>{t('会话断')}</span>}
                  </span>
                  <button data-vv-cp-rewind={`${c.id}:session`} disabled={busyId !== null || !canSession}
                    title={c.userOrdinal < 1 ? t('这颗是回滚前的自动保全（纯代码）——没有会话边界可退') : (c.sidecarUp === false ? t('sidecar 未在跑——点下现场拉起并续上（opencode 磁盘会话）') : canSession ? t('只退会话上下文（代码一根汗毛不动）') : t('会话档不可退：sidecar 重启过，那颗会话随进程走了'))}
                    style={btnStyle} onClick={() => onRewind(c.id, 'session')}>
                    {busyId === c.id ? t('回滚中…') : t('仅会话')}
                  </button>
                  <button data-vv-cp-rewind={`${c.id}:code`} disabled={busyId !== null || !canCode}
                    title={canCode ? t('只退代码（聊天与上下文不动）') : `${t('代码档不可退：')}${c.why ?? t('原因没记下')}`}
                    style={btnStyle} onClick={() => onRewind(c.id, 'code')}>
                    {busyId === c.id ? t('回滚中…') : t('仅代码')}
                  </button>
                  <button data-vv-cp-rewind={`${c.id}:both`} disabled={busyId !== null || !(canSession && canCode)}
                    title={canSession && canCode ? t('会话与代码一起退到这颗') : t('要两档都可退才能一起退')}
                    style={btnStyle} onClick={() => onRewind(c.id, 'both')}>
                    {busyId === c.id ? t('回滚中…') : t('两者')}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {note && <p className="d" data-vv-cp-note style={{ margin: '8px 0 0', overflowWrap: 'anywhere', color: note.startsWith('⚠') ? 'var(--danger)' : undefined }}>{note}</p>}

        <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="plain" data-vv-cp-close onClick={onClose}>{t('关闭')}</button>
        </div>
      </div>
    </div>
  );
}
