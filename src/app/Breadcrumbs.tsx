/**
 * UI 拉齐批 B6b：面包屑（VS Code breadcrumbs 形——源码格顶的文件路径段条）。
 *
 * 交互（照 VS Code，⛔ 自发明）：点段＝快选该段的**同层兄弟**（bridgeChildrenOf 直读——
 * 直读真目录，⛔ 拿树缓存冒充）；选文件＝开格（.djs→doc、其余→src——isDocRel 一颗主人）；
 * 选目录＝下钻一层再选；Esc＝撤。末段（文件名）＝不可点（VS Code 同款——它已是你）。
 * 诚实边界：桥读不出＝toast 照实说（⛔ 静默空跳）；空目录＝明说（⛔ 摆空列表装有事）；
 * 目录帽咬着＝placeHolder 说破（⛔ 静默截断冒充完整——searchLogic 同族纪律）。
 * 连击只发一枪（busy 闸——⛔ 叠两张快选）。
 */
import { useState } from 'react';
import { t } from '../i18n';
import { showPick, type QuickPickItem } from './quickInput/quickInputService';
import { bridgeChildrenOf } from '../lib/host/desktop';
import { showNotice } from './notice';
import { requestIdeOpen } from './ideBus';
import { isDocRel } from './dragOpen';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（ExplorerOps why 同款主人——裁 160）。 */
const why = (e: unknown): string => String((e as Error)?.message || e).slice(0, 160);

/** 路径分段（'a/b/c.v' → ['a','b','c.v']——空段滤掉）。 */
export const segmentsOf = (path: string): string[] => path.split('/').filter(Boolean);

export default function Breadcrumbs({ path }: { path: string }) {
  const segs = segmentsOf(path);
  const [busy, setBusy] = useState(false);

  /** 点第 i 段：列它的同层兄弟（父目录＝segs[0..i-1]——VS Code 面包屑的段义）。 */
  const openSiblings = async (i: number): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      let dir = segs.slice(0, i).join('/');
      // 下钻循环：选目录＝再列一层；选文件＝开格收口；Esc＝撤。
      for (;;) {
        const kids = await bridgeChildrenOf(dir);
        const items: QuickPickItem[] = [
          ...kids.dirs.map((d): QuickPickItem => ({ id: 'dir:' + d.rel, label: d.name, description: t('文件夹') })),
          ...kids.files.map((f): QuickPickItem => ({ id: 'file:' + f.rel, label: f.name })),
        ];
        if (items.length === 0) {
          showNotice(t('（空目录）'));
          return;
        }
        const sel = await showPick({
          title: dir === '' ? t('工程根') : dir,
          placeHolder: kids.truncated
            ? t('这层还有更多（宿主清单帽咬着）——输入可过滤')
            : t('选择要打开的项'),
          items,
        });
        if (!sel) return;
        if (sel.id.startsWith('dir:')) { dir = sel.id.slice(4); continue; }
        const rel = sel.id.slice(5);
        requestIdeOpen(isDocRel(rel) ? { kind: 'doc', path: rel, name: rel } : { kind: 'src', path: rel, name: rel });
        return;
      }
    } catch (e) {
      showNotice(t('没能列出这层目录：') + why(e), { severity: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <nav className="vv-crumbs" data-workbench-crumbs aria-label={t('面包屑')}>
      {segs.map((s, i) => {
        const last = i === segs.length - 1;
        return (
          <span className="vv-crumbs-seg" key={`${i}:${s}`}>
            {i > 0 && <span className="codicon codicon-chevron-right vv-crumbs-sep" aria-hidden="true" />}
            {last
              ? <span className="vv-crumbs-leaf" data-workbench-crumb-leaf>{s}</span>
              : (
                <button type="button" className="vv-crumbs-btn" data-workbench-crumb
                  disabled={busy}
                  title={t('打开 {seg} 的同层兄弟', { seg: s })}
                  onClick={() => { void openSiblings(i); }}>
                  {s}
                </button>
              )}
          </span>
        );
      })}
    </nav>
  );
}
