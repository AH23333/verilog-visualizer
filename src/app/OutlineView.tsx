/**
 * UI 拉齐批 B6a：侧栏「大纲」节本体——活动源码格的 Verilog 模块清单（点击跳声明行）。
 *
 * 数据链（⛔ 第二颗 state）：全文/版本＝workbenchFocus 台账 text/version 臂现读
 * （真源在 Monaco model）；刷新拍＝subscribeFocus（光标挪、内容变〔SourcePanel
 * changeSub 同枪 notifyFocus〕、活动格换三路）。解析走 outline.ts 的 memo（版本键）。
 * 点击＝revealInFocus（B1 的 Go to Line 执行臂同一颗——⛔ 第二套跳行）。
 * 三态诚实脸：没开源码格／文件不在 Verilog 域（json/md…）／域内但零模块——各说各的实话。
 * 当前模块高亮＝光标行落在哪颗模块的声明行之后（VS Code outline 的跟随高亮最小面）。
 */
import { useEffect, useReducer, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { t } from '../i18n';
import { isVerilogPath } from '../../shared/verilogDomain';
import {
  currentFocusDocumentSince, currentFocusCursor, revealInFocus, subscribeFocus, focusActiveEditor, type FocusDocument,
} from './workbenchFocus';
import { outlineRowsMemo, activeSymbolIndex, outlineStep, sortOutlineRows, readOutlineSort, writeOutlineSort, readOutlineFollow, writeOutlineFollow, type OutlineSort } from './outline';

export default function OutlineView() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  // 85-1：光标挪也走 focus 广播——版本没变就直接复用上回全文账，⛔ 每次渲染 getValue 拷全文。
  const docRef = useRef<FocusDocument | null>(null);
  const doc = currentFocusDocumentSince(docRef.current);
  docRef.current = doc;
  // 2026-11-07 真机旅程实锤（React 栈点名 OutlineView：2 hooks → +useState）：三颗诚实脸早退
  // 原来长在 follow/sortMode/listRef 四颗 hooks **前面**——空态（2 hooks）→ 开 .v 出模块（6 hooks）
  // 当场「Rendered more hooks than during the previous render」整窗崩。规矩：hooks 全提到早退前，
  // rows/activeIdx 防御计算（空态＝空数组），三颗脸挪到 hooks 之后。
  const rows = doc && isVerilogPath(doc.path) ? outlineRowsMemo(doc.path, doc.version, doc.text) : [];
  // 当前模块高亮：判据上提 outline.ts（B19 面包屑符号段同调一颗——⛔ 这里再写一遍「最后一颗 ≤ line」）。
  // B36：判据恒吃**声明序**行（activeSymbolIndex 的口径就是文档序）；显示序按排序模态重排，
  //  高亮行用**对象身份**比对（sortOutlineRows 浅拷贝保引用——⛔ 索引比对〔两序错位〕）。
  const cur = currentFocusCursor();
  const activeIdx = cur && rows.length > 0 ? activeSymbolIndex(rows, cur.line) : -1;
  // B50：跟随开关（VS Code「Follow Cursor」）——关＝高亮与自动滚入全收（光标同步就是这颗功能本身）。
  const [follow, setFollow] = useState<boolean>(() => readOutlineFollow());
  const activeRow = follow && activeIdx >= 0 ? rows[activeIdx] : null;
  // B36：排序开关（VS Code Outline「Sort By: Position/Name」的最小面——档读写住 outline.ts）。
  const [sortMode, setSortMode] = useState<OutlineSort>(() => readOutlineSort());
  // B50：跟随高亮换颗＝自动滚入视野（block:'nearest'——在屏内⛔ 硬拽滚动条）。
  const listRef = useRef<HTMLOListElement | null>(null);
  // R667r：整张大纲只占一个 Tab 停靠点（roving；↑/↓/Home/End 在行间走）。
  const [tabStop, setTabStop] = useState(0);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    setTabStop((prev) => (prev >= rows.length ? Math.max(0, rows.length - 1) : prev));
  }, [rows.length]);
  useEffect(() => {
    if (!activeRow) return;
    listRef.current?.querySelector('.ide-outline-row-active')?.scrollIntoView({ block: 'nearest' });
  }, [activeRow]);
  if (!doc) {
    return <p className="ide-outline-empty" data-workbench-outline-empty role="status">{t('打开 .v 文件后，这里列出模块与端口。')}</p>;
  }
  if (!isVerilogPath(doc.path)) {
    return <p className="ide-outline-empty" data-workbench-outline-empty role="status">{t('大纲只服务 Verilog 源码（.v/.sv/.vh）——这颗文件不在域内。')}</p>;
  }
  if (rows.length === 0) {
    return <p className="ide-outline-empty" data-workbench-outline-empty role="status">{t('这份文件里没有 module 声明。')}</p>;
  }
  const shown = sortOutlineRows(rows, sortMode);
  const toggleSort = (): void => {
    const next: OutlineSort = sortMode === 'name' ? 'position' : 'name';
    setSortMode(next);
    writeOutlineSort(next);
  };
  const toggleFollow = (): void => {
    setFollow(!follow);
    writeOutlineFollow(!follow);
  };
  /** R667r：行间键盘走位；Esc 把焦点还给编辑器（VS Code 列表退路）。 */
  const onRowKey = (e: ReactKeyboardEvent<HTMLButtonElement>, i: number): void => {
    const next = outlineStep(shown.length, i, e.key);
    if (next >= 0) {
      e.preventDefault();
      setTabStop(next);
      rowRefs.current[next]?.focus();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      focusActiveEditor();
    }
  };
  return (
    <div className="ide-outline-wrap" data-workbench-outline-wrap>
      <div className="ide-outline-bar">
        <button type="button" className="ide-outline-sort" data-workbench-outline-sort
          title={sortMode === 'name' ? t('排序：名称（点击切回按位置）') : t('排序：位置（点击切到按名称）')}
          aria-label={sortMode === 'name' ? t('排序：名称（点击切回按位置）') : t('排序：位置（点击切到按名称）')}
          aria-pressed={sortMode === 'name'}
          onClick={toggleSort}>
          <span className="codicon codicon-sort-precedence" aria-hidden="true" />
          <span>{sortMode === 'name' ? t('名称') : t('位置')}</span>
        </button>
        {/* B50：跟随光标开关（VS Code Outline「Follow Cursor」最小面——开＝高亮跟踪＋自动滚入）。 */}
        <button type="button" className={'ide-outline-sort' + (follow ? ' ide-outline-follow-on' : '')}
          data-workbench-outline-follow
          title={follow ? t('跟随光标：开（点击关闭）') : t('跟随光标：关（点击开启）')}
          aria-label={follow ? t('跟随光标：开（点击关闭）') : t('跟随光标：关（点击开启）')}
          aria-pressed={follow}
          onClick={toggleFollow}>
          <span className={'codicon ' + (follow ? 'codicon-eye' : 'codicon-eye-closed')} aria-hidden="true" />
        </button>
      </div>
      <ol className="ide-outline" data-workbench-outline ref={listRef}>
        {shown.map((r, i) => (
          <li key={`${r.name}:${r.line}`}>
            <button type="button" className={'ide-outline-row' + (r === activeRow ? ' ide-outline-row-active' : '')}
              data-workbench-outline-row
              aria-current={r === activeRow ? 'true' : undefined}
              ref={(el) => { rowRefs.current[i] = el; }}
              tabIndex={i === tabStop ? 0 : -1}
              onFocus={() => setTabStop(i)}
              onKeyDown={(e) => onRowKey(e, i)}
              title={t('第 {line} 行', { line: r.line })}
              onClick={() => { revealInFocus(r.line); }}>
              {/* B48：族图标（function/task 扩族后不再全员 module 脸）。 */}
              <span className={'codicon ' + (r.kind === 'function' ? 'codicon-symbol-function' : r.kind === 'task' ? 'codicon-symbol-method' : 'codicon-symbol-module')} aria-hidden="true" />
              <span className="ide-outline-name" title={r.name}>{r.name}</span>
              <span className="ide-outline-line">{r.line}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
