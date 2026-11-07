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
import { useEffect, useReducer, useState } from 'react';
import { t } from '../i18n';
import { isVerilogPath } from '../../shared/verilogDomain';
import {
  currentFocusDocument, currentFocusCursor, revealInFocus, subscribeFocus,
} from './workbenchFocus';
import { outlineRowsMemo, activeSymbolIndex, sortOutlineRows, readOutlineSort, writeOutlineSort, type OutlineSort } from './outline';

export default function OutlineView() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const doc = currentFocusDocument();
  if (!doc) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('打开一颗源码文件后，这里列出它的模块。')}</p>;
  }
  if (!isVerilogPath(doc.path)) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('大纲只服务 Verilog 源码（.v/.sv/.vh）——这颗文件不在域内。')}</p>;
  }
  const rows = outlineRowsMemo(doc.path, doc.version, doc.text);
  if (rows.length === 0) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('这份文件里没有 module 声明。')}</p>;
  }
  // 当前模块高亮：判据上提 outline.ts（B19 面包屑符号段同调一颗——⛔ 这里再写一遍「最后一颗 ≤ line」）。
  // B36：判据恒吃**声明序**行（activeSymbolIndex 的口径就是文档序）；显示序按排序模态重排，
  //  高亮行用**对象身份**比对（sortOutlineRows 浅拷贝保引用——⛔ 索引比对〔两序错位〕）。
  const cur = currentFocusCursor();
  const activeIdx = cur ? activeSymbolIndex(rows, cur.line) : -1;
  const activeRow = activeIdx >= 0 ? rows[activeIdx] : null;
  // B36：排序开关（VS Code Outline「Sort By: Position/Name」的最小面——档读写住 outline.ts）。
  const [sortMode, setSortMode] = useState<OutlineSort>(() => readOutlineSort());
  const shown = sortOutlineRows(rows, sortMode);
  const toggleSort = (): void => {
    const next: OutlineSort = sortMode === 'name' ? 'position' : 'name';
    setSortMode(next);
    writeOutlineSort(next);
  };
  return (
    <div className="ide-outline-wrap" data-workbench-outline-wrap>
      <div className="ide-outline-bar">
        <button type="button" className="ide-outline-sort" data-workbench-outline-sort
          title={sortMode === 'name' ? t('排序：名称（点击切回按位置）') : t('排序：位置（点击切到按名称）')}
          aria-label={sortMode === 'name' ? t('排序：名称（点击切回按位置）') : t('排序：位置（点击切到按名称）')}
          aria-pressed={sortMode === 'name'}
          onClick={toggleSort}>
          <span className="codicon codicon-sort-precedence" />
          <span>{sortMode === 'name' ? t('名称') : t('位置')}</span>
        </button>
      </div>
      <ol className="ide-outline" data-workbench-outline>
        {shown.map((r) => (
          <li key={`${r.name}:${r.line}`}>
            <button type="button" className={'ide-outline-row' + (r === activeRow ? ' ide-outline-row-active' : '')}
              data-workbench-outline-row
              title={t('第 {line} 行', { line: r.line })}
              onClick={() => { revealInFocus(r.line); }}>
              {/* B48：族图标（function/task 扩族后不再全员 module 脸）。 */}
              <span className={'codicon ' + (r.kind === 'function' ? 'codicon-symbol-function' : r.kind === 'task' ? 'codicon-symbol-method' : 'codicon-symbol-module')} />
              <span className="ide-outline-name">{r.name}</span>
              <span className="ide-outline-line">{r.line}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
