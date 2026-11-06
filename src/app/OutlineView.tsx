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
import { useEffect, useReducer } from 'react';
import { t } from '../i18n';
import { isVerilogPath } from '../../shared/verilogDomain';
import {
  currentFocusDocument, currentFocusCursor, revealInFocus, subscribeFocus,
} from './workbenchFocus';
import { outlineRowsMemo } from './outline';

export default function OutlineView() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const doc = currentFocusDocument();
  if (!doc) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('打开一颗源码文件后，这里列出它的模块。')}</p>;
  }
  if (!isVerilogPath(doc.path)) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('大纲只服务 Verilog 源码（.v/.sv/.vh/.svh）——这颗文件不在域内。')}</p>;
  }
  const rows = outlineRowsMemo(doc.path, doc.version, doc.text);
  if (rows.length === 0) {
    return <p className="ide-outline-empty" data-workbench-outline-empty>{t('这份文件里没有 module 声明。')}</p>;
  }
  // 当前模块高亮：光标行 ≥ 某模块声明行的最后一颗（声明序＝文档序）。
  const cur = currentFocusCursor();
  let activeIdx = -1;
  if (cur) {
    for (let i = 0; i < rows.length; i += 1) {
      if (rows[i].line <= cur.line) activeIdx = i;
    }
  }
  return (
    <ol className="ide-outline" data-workbench-outline>
      {rows.map((r, i) => (
        <li key={`${r.name}:${r.line}`}>
          <button type="button" className={'ide-outline-row' + (i === activeIdx ? ' ide-outline-row-active' : '')}
            data-workbench-outline-row
            title={t('第 {line} 行', { line: r.line })}
            onClick={() => { revealInFocus(r.line); }}>
            <span className="codicon codicon-symbol-module" />
            <span className="ide-outline-name">{r.name}</span>
            <span className="ide-outline-line">{r.line}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
