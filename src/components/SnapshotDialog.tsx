// 回退网的消费端那张脸（R289／#191）：这一档留过哪几版・点一行就换回来。
//
// 为什么要它：R278/R280 把写前快照网罩上了，R284 让回包说出"留了第几版"——但那些句子答的仍是
// 「程序知道」，⛔ 是「用户用得着」。误覆盖之后用户要的是一颗按钮，不是一行 JSON。
// ⚠ 选择器纪律（#153）：活闸按 `data-*` 认元素，界面上的中文⛔ 当锚点。
// ⚠ 颗数纪律（R172）：那句「共几版／这里列出几版」只读宿主交回的 total 与 versions.length，
//   ⛔ 由卡片数自己算工程里有几版——两件事本来就不是一件事。
import { t } from '../i18n';
import type { SnapshotList } from '../lib/host/host';
import { useEscapeClose } from '../lib/useEscapeClose';
import { useDialogFocus } from '../lib/useDialogFocus';

interface Props {
  docName: string;
  data: SnapshotList | null;
  loading: boolean;
  err: string | null;
  busySeq: number | null;
  onRestore: (seq: number) => void;
  onClose: () => void;
  /** R1019：读盘/退回失败后原地重拉（⛔ 只能关框再重开）。 */
  onRetry?: () => void;
}

/** `at`（epoch 毫秒）→ 人读的一行；缺／0＝说"时间没记到"而⛔ 编一颗假时间。 */
function whenText(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return t('时间没记到');
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? t('时间没记到') : d.toLocaleString();
}

export function SnapshotDialog({ docName, data, loading, err, busySeq, onRestore, onClose, onRetry }: Props) {
  const panelRef = useDialogFocus<HTMLDivElement>();
  useEscapeClose(onClose);

  const rows = data?.versions ?? [];
  const shown = rows.length;

  return (
    // R969：错误态在 320×360 / 280×360 下内容比 80vh 面板高，关闭钮原本直接落在面板外且不可滚；
    // R997：面板自身滚动只能「滚到」关闭钮，320/280 档关闭钮仍要滚 120/216px。改为正文区滚动、
    // 关闭钮固定页脚，错误再长也在首屏可关。
    <div data-snap-dialog="" onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10000,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}>
      <div ref={panelRef} tabIndex={-1} role="dialog" id="vv-snapshot-dialog" aria-modal="true" aria-label={t('上一版（写前快照）')} onClick={(e) => e.stopPropagation()} data-snap-panel=""
        style={{
          background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 'var(--radius-xl)',
          padding: '20px 24px', boxSizing: 'border-box', minWidth: 'min(480px, calc(100vw - 48px))', maxWidth: 'min(720px, calc(100vw - 48px))', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-lg)', color: 'var(--text)',
        }}>
        <div data-snap-body="" role="region" aria-label={t('版本清单')} tabIndex={0} style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <h2 style={{ margin: 0, fontSize: 'var(--fs-xl)', fontWeight: 600 }}>{t('上一版（写前快照）')}</h2>
        {!err && <code data-snap-doc="" title={docName} style={{ display: 'block', flex: 'none', margin: '2px 0 2px', fontSize: 'var(--fs-sm)', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{docName}</code>}
        {err && <p className="d" data-snap-error role="alert" style={{ color: 'var(--danger)', overflowWrap: 'anywhere' }}>{t('没能问出版本清单：{msg}', { msg: err })}</p>}

        {loading && !data && !err && <p className="d" data-snap-loading role="status" aria-live="polite">{t('正在问宿主这一档留过哪几版…')}</p>}

        {data && !data.indexPresent && (
          <p className="d" data-snap-empty role="status">{t('这份工程还没有快照索引（.vv/snapshots/index.jsonl）＝这些档从没被程序覆盖过。')}</p>
        )}
        {data && data.indexPresent && data.total === 0 && (
          <p className="d" data-snap-empty role="status">{t('这一档还没留过上一版（从没被覆盖过，或旧版已按保留上限清理）。')}</p>
        )}

        {shown > 0 && (
          <div data-snap-rows="" style={{ flex: 'none' }}>
            {rows.map((v) => (
              <div key={v.seq} data-snap-row={String(v.seq)}
                style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, rowGap: 4, padding: '6px 4px', borderBottom: '1px solid var(--border)' }}>
                <b style={{ minWidth: 64, flex: 'none' }}>{t('第 {n} 版', { n: v.seq })}</b>
                <span className="d" style={{ minWidth: 0, flex: '0.45 1 100px', overflowWrap: 'anywhere' }}>{whenText(v.at)}</span>
                <span className="d" style={{ minWidth: 0, flex: '0.55 1 100px' }}>
                  {t('{old} → {fresh} 字节', { old: v.oldBytes, fresh: v.newBytes })}
                </span>
                {v.present ? (
                  <button type="button" className="plain" style={{ minHeight: 24, flex: 'none', whiteSpace: 'nowrap' }} data-snap-restore={String(v.seq)} aria-disabled={busySeq !== null || undefined}
                    aria-label={t('退回第 {n} 版', { n: v.seq })}
                    onClick={() => { if (busySeq === null) onRestore(v.seq); }}>
                    {busySeq === v.seq ? t('退回中…') : t('退回这一版')}
                  </button>
                ) : (
                  <span className="d" data-snap-gone style={{ color: 'var(--warning)' }}>{t('槽已不在（已按保留上限清理）')}</span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* R1002：说明移到清单之后——280/320×360 一句四五行说明就把版本清单顶出首屏；
            清单是主内容，先给行，再给「退回也会留版」的解释。 */}
        <p data-snap-intro="" className="d" style={{ margin: '6px 0 10px', flex: 'none' }}>
          {t('退回＝把那一版的正文原样写回这份文档。这一步自己也会留版，退错了还能再退回来。')}
        </p>

        {data && (
          <p className="d" data-snap-foot style={{ marginTop: 10, flex: 'none' }}>
            {data.total > shown && <span>{t('共 {total} 版，这里列出 {shown} 版。', { total: data.total, shown })}</span>}
            {data.truncated && <span> {t('工程里的版本比这更多——这次只读出前 {n} 版（达到读取上限）。', { n: shown })}</span>}
            {data.unreadableRows > 0 && <span data-snap-unreadable> {t('索引里有 {n} 行读不懂，没列进来。', { n: data.unreadableRows })}</span>}
            <span> {t('最多留 {n} 版。', { n: data.keep })}</span>
          </p>
        )}

        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'flex-end', flex: 'none' }}>
          {err && onRetry && (
            <button type="button" className="plain" style={{ minHeight: 24 }} data-snap-retry onClick={onRetry}>{t('重试')}</button>
          )}
          <button type="button" className="plain" style={{ minHeight: 24 }} data-snap-close onClick={onClose}>{t('关闭')}</button>
        </div>
      </div>
    </div>
  );
}
