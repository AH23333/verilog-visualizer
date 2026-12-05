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
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { t } from '../i18n';
import { showPick, type QuickPickItem } from './quickInput/quickInputService';
import { bridgeChildrenOf } from '../lib/host/desktop';
import { showNotice } from './notice';
import { requestIdeOpen } from './ideBus';
import { isDocRel } from './dragOpen';
import { focusActiveEditor } from './workbenchFocus';
// B19：符号段的行形（⛔ 反向 import outline 全量——消费面只要行形）。
import type { OutlineRow } from './outline';
import { errorText } from './errorText';

/** 路径分段（'a/b/c.v' → ['a','b','c.v']——空段滤掉）。 */
export const segmentsOf = (path: string): string[] => path.split('/').filter(Boolean);

/** R667i：面包屑 Roving tabindex 的落点（-1＝这颗键不归我）。
 *  整条面包屑只占一个 Tab 停靠点；←/→ 首尾成环，Home/End 直取两端。 */
export function crumbStep(count: number, current: number, key: string): number {
  if (count <= 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'ArrowRight') return (current + 1) % count;
  return -1;
}

/** R667p：符号快选的当前行——activeSymbol 命中行；缺席/重名取首个。 */
export function activeSymbolLine(
  symbols: readonly { name: string; line: number }[],
  activeSymbol?: string | null,
): number | null {
  if (!activeSymbol) return null;
  return symbols.find((s) => s.name === activeSymbol)?.line ?? null;
}

/** R667q：目录段快选的当前子目录 id（当前段本身；根层/无子目录＝undefined）。 */
export function siblingActiveId(segs: readonly string[], i: number): string | undefined {
  if (i < 0 || i >= segs.length - 1) return undefined;
  const child = segs.slice(0, i + 1).join('/');
  return child ? `dir:${child}` : undefined;
}

export default function Breadcrumbs({ path, symbols, activeSymbol, onPickSymbol }: {
  path: string;
  /** B19：符号段三 props（SourcePanel **本格**现算下行——⛔ 全局台账：那是活动格读数，非活动格会错位）；
   *  不给/空清单/无当前符号＝符号段不渲染（⛔ 摆一颗空段占位）。 */
  symbols?: OutlineRow[];
  /** 当前模块名（光标落在的模块；null＝光标在首颗声明之前/无模块——段隐）。 */
  activeSymbol?: string | null;
  /** 符号段快选落锤（跳行——本格 editor 直操，主人在 SourcePanel）。 */
  onPickSymbol?: (line: number) => void;
}) {
  const segs = segmentsOf(path);
  const [busy, setBusy] = useState(false);
  // R667i：整条面包屑只占一个 Tab 停靠点（目录段＋符号段一条 Roving 链；叶段不可点＝不在链上）。
  const dirStops = Math.max(0, segs.length - 1);
  const hasSymbol = Boolean(activeSymbol && symbols && symbols.length > 0 && onPickSymbol);
  const stopCount = dirStops + (hasSymbol ? 1 : 0);
  const [tabStop, setTabStop] = useState(0);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    setTabStop((prev) => (prev >= stopCount ? Math.max(0, stopCount - 1) : prev));
  }, [stopCount]);

  /** R667i：←/→/Home/End 在段间走；↓ 开当前段；Esc 把焦点还给编辑器（VS Code 同款退路）。 */
  const onCrumbKey = (e: ReactKeyboardEvent<HTMLButtonElement>, idx: number): void => {
    const next = crumbStep(stopCount, idx, e.key);
    if (next >= 0) {
      e.preventDefault();
      setTabStop(next);
      btnRefs.current[next]?.focus();
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); e.currentTarget.click(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); focusActiveEditor(); }
  };

  /** B19：点符号段＝快选全清单跳行（VS Code 面包屑符号段的「同层符号」面）。 */
  const openSymbols = async (): Promise<void> => {
    if (!symbols || symbols.length === 0 || !onPickSymbol) return;
    const curLine = activeSymbolLine(symbols, activeSymbol);
    const items: QuickPickItem[] = symbols.map((s) => ({
      id: String(s.line),
      label: s.name,
      description: s.line === curLine ? t('第 {line} 行（当前）', { line: s.line }) : t('第 {line} 行', { line: s.line }),
    }));
    const sel = await showPick({
      title: t('选择符号'),
      placeHolder: t('选择符号'),
      items,
      activeId: curLine === null ? undefined : String(curLine),
    });
    if (!sel) return;   // Esc＝撤（⛔ 说话）
    onPickSymbol(Number(sel.id));
  };

  /** 点第 i 段：列它的同层兄弟（父目录＝segs[0..i-1]——VS Code 面包屑的段义）。 */
  const openSiblings = async (i: number): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const startDir = segs.slice(0, i).join('/');
      const curId = siblingActiveId(segs, i);
      let dir = startDir;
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
            ? t('这层还有更多（已达读取上限）——输入可过滤')
            : t('选择要打开的项'),
          items,
          activeId: dir === startDir ? curId : undefined,
        });
        if (!sel) return;
        if (sel.id.startsWith('dir:')) { dir = sel.id.slice(4); continue; }
        const rel = sel.id.slice(5);
        requestIdeOpen(isDocRel(rel) ? { kind: 'doc', path: rel, name: rel } : { kind: 'src', path: rel, name: rel });
        return;
      }
    } catch (e) {
      showNotice(t('没能列出这层目录：{msg}', { msg: errorText(e) }), { severity: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <nav className="vv-crumbs" data-workbench-crumbs aria-label={t('面包屑')}>
      {segs.map((s, i) => {
        const last = i === segs.length - 1;
        return (
          // hunt-面包屑 B6（深路径挤压修复）：末段/符号段的 seg 带专属类——CSS 拿它做「目录段先缩、
          // 文件名与符号段不缩」的优先级（旧形全段同尺＝目录全保、文件名被压成省略号、符号段直接被
          // overflow 裁掉＝深路径下最重要的两段反而不见）。
          <span className={'vv-crumbs-seg' + (last ? ' vv-crumbs-seg-leaf' : '')} key={`${i}:${s}`}>
            {i > 0 && <span className="codicon codicon-chevron-right vv-crumbs-sep" aria-hidden="true" />}
            {last
              ? <span className="vv-crumbs-leaf" data-workbench-crumb-leaf aria-current="page" title={s}>{s}</span>
              : (
                <button type="button" className="vv-crumbs-btn" data-workbench-crumb
                  ref={(el) => { btnRefs.current[i] = el; }}
                  tabIndex={i === tabStop ? 0 : -1}
                  onFocus={() => setTabStop(i)}
                  onKeyDown={(e) => onCrumbKey(e, i)}
                  aria-disabled={busy || undefined}
                  title={t('打开 {seg} 的同层兄弟', { seg: s })}
                  onClick={() => { if (!busy) void openSiblings(i); }}>
                  {s}
                </button>
              )}
          </span>
        );
      })}
      {/* B19：符号段（文件叶段之后——VS Code 面包屑的 symbol 段）：当前模块名＋点击快选跳行。
          隐现＝有当前符号才画（⛔ 空段占位——非 Verilog/无模块的格照旧只有路径段）。 */}
      {activeSymbol && symbols && symbols.length > 0 && onPickSymbol && (
        <span className="vv-crumbs-seg vv-crumbs-seg-symbol">
          <span className="codicon codicon-chevron-right vv-crumbs-sep" aria-hidden="true" />
          <button type="button" className="vv-crumbs-btn vv-crumbs-symbol" data-workbench-crumb-symbol
            ref={(el) => { btnRefs.current[dirStops] = el; }}
            tabIndex={tabStop === dirStops ? 0 : -1}
            onFocus={() => setTabStop(dirStops)}
            onKeyDown={(e) => onCrumbKey(e, dirStops)}
            aria-disabled={busy || undefined}
            title={`${activeSymbol} · ${t('选择符号')}`}
            onClick={() => { if (!busy) void openSymbols(); }}>
            {/* B48：段图标按族（光标落在 function/task 里不再顶 module 脸——段内自查 ⛔ 改 props 面）。 */}
            <span aria-hidden="true" className={'codicon ' + ((() => {
              const k = symbols.find((s) => s.name === activeSymbol)?.kind;
              return k === 'function' ? 'codicon-symbol-function' : k === 'task' ? 'codicon-symbol-method' : 'codicon-symbol-module';
            })())} />
            {activeSymbol}
          </button>
        </span>
      )}
    </nav>
  );
}
