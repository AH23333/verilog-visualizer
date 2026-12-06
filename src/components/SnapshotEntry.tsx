// 「上一版」那颗入口＋那张单子（R297／#195）：状态住 `useSnapshots`，DOM 形状住这里。
//
// 为什么又要抽一层：`.djs` 文档页早就有这颗按钮，`.v` 编译页是第二张需要它的脸。两块画布各写一遍
// 坐标／选择器／文案＝#153 那一族的漂移面（`SettingsDock` 已经为同一件事收过一次＝「⛔ 两处各写一遍」）。
// ⚠ 选择器纪律：活闸只按 `data-snap-open` 认这颗钮（`r154-dochost-persist-gate` 的 [14]～[17]），界面上的中文⛔ 当锚点。
import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { SnapshotDialog } from './SnapshotDialog';
import type { SnapshotDock } from '../hooks/useSnapshots';

interface Props {
  /** 这一页对应的那份档（宿主根相对名）：只给单子顶部那行念，哪颗工程由宿主自己判。 */
  docName: string;
  dock: SnapshotDock;
  /** R934：把按钮实宽报给同屏工具条，供它让出净空（英文「Previous version」比中文宽一倍）。 */
  onWidth?: (width: number) => void;
}

export default function SnapshotEntry({ docName, dock, onWidth }: Props) {
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = btnRef.current;
    if (!el || !onWidth) return;
    const report = () => onWidth(el.getBoundingClientRect().width);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onWidth]);
  return (
    <>
      <button type="button" data-snap-open ref={btnRef} onClick={dock.openDialog}
        aria-haspopup="dialog" aria-expanded={dock.open}
        aria-controls={dock.open ? 'vv-snapshot-dialog' : undefined}
        style={{
          position: 'fixed', top: 8, right: 8, zIndex: 93, fontSize: 'var(--fs-sm)',
          padding: '3px 9px', borderRadius: 6, cursor: 'pointer', border: '1px solid var(--border)', minHeight: 24, boxSizing: 'border-box',
          background: 'var(--surface)', color: 'var(--text)',
        }}>
        {t('上一版')}
      </button>
      {dock.open && (
        <SnapshotDialog docName={docName} data={dock.data} loading={dock.busy} err={dock.err}
          busySeq={dock.busySeq} onRestore={dock.restore} onClose={dock.close} onRetry={dock.reload} />
      )}
    </>
  );
}
