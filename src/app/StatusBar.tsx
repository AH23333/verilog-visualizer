/**
 * UI 拉齐批 B1：状态栏读数件簇——Ln/Col 光标读数（点击＝转到行，VS Code 右簇首颗）。
 *
 * 为什么独立一颗：IdeShell 保持瘦（壳只摆位），后续批次的问题计数/语言模式/缩进宽度
 * 都住这颗文件（一壳一簇，⛔ 散进 IdeShell 渲染体）。
 * 数据链＝workbenchFocus 台账现读（⛔ 再养一颗 React state：光标真源在 Monaco，
 * 两处各记＝R370 脏标记那族失同步）；刷新拍＝subscribeFocus（SourcePanel 光标事件、
 * IdeShell 活动格切换、关格注销三路 notifyFocus）。
 * 隐现照 VS Code：没有聚焦过的源码格＝整颗缺席（不是灰着——栏上不留死件）。
 */
import { useEffect, useReducer } from 'react';
import { t } from '../i18n';
import { currentFocusCursor, subscribeFocus } from './workbenchFocus';
import { gotoLineInteractive } from './gotoLine';

/** Ln/Col 读数钮（点击＝gotoLineInteractive——与 Ctrl+G 同一颗主人）。 */
export function StatusCursor() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const cur = currentFocusCursor();
  if (!cur) return null;
  return (
    <button type="button" className="ide-status-item" data-workbench-status-cursor
      title={t('转到行（Ctrl+G）')} aria-label={t('转到行（Ctrl+G）')}
      onClick={() => { void gotoLineInteractive(); }}>
      {t('行 {line}，列 {column}', { line: cur.line, column: cur.column })}
    </button>
  );
}
