/**
 * UI 拉齐批 B1：状态栏读数件簇——Ln/Col 光标读数（点击＝转到行，VS Code 右簇首颗）。
 * UI 拉齐批 B2a：问题计数读数（点击＝开底面板问题 tab，VS Code 左簇那颗 X/Y）。
 *
 * 为什么独立一颗：IdeShell 保持瘦（壳只摆位），后续批次的问题计数/语言模式/缩进宽度
 * 都住这颗文件（一壳一簇，⛔ 散进 IdeShell 渲染体）。
 * 数据链＝workbenchFocus 台账现读（⛔ 再养一颗 React state：光标真源在 Monaco，
 * 两处各记＝R370 脏标记那族失同步）；刷新拍＝subscribeFocus（SourcePanel 光标事件、
 * IdeShell 活动格切换、关格注销三路 notifyFocus）。
 * 隐现照 VS Code：没有聚焦过的源码格＝整颗缺席（不是灰着——栏上不留死件）。
 */
import { useEffect, useReducer, useState } from 'react';
import { t } from '../i18n';
import { bridgeCompileLogSnapshot, type CompileLogSnapshot } from '../lib/host/desktop';
import { currentFocusCursor, currentFocusLanguage, currentFocusTabSize, subscribeFocus } from './workbenchFocus';
import { gotoLineInteractive } from './gotoLine';
import { langLabel, pickLanguageInteractive, pickTabSizeInteractive } from './editorPrefs';
import { snapshotConfigProblems, subscribeConfigProblems, type ConfigProblemRow } from './configProblems';
import { narrowProblems, type PanelProblem } from './BottomPanel';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（IdeShell why 同款主人——裁长度⛔ 把栏撑破）。 */
const why = (e: unknown): string => String((e as Error)?.message || e).slice(0, 160);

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

/** 错误/警告分账（纯函数——配置行按 error 布尔、留档行按 severity，两源同尺合计）。 */
export function countSeverities(cfgRows: readonly ConfigProblemRow[], compileRows: readonly PanelProblem[]): { errors: number; warnings: number } {
  let errors = 0, warnings = 0;
  for (const r of cfgRows) { if (r.error) errors += 1; else warnings += 1; }
  for (const p of compileRows) { if (p.severity === 'error') errors += 1; else warnings += 1; }
  return { errors, warnings };
}

/** B2a：问题计数读数（VS Code 左簇）——两源同 BottomPanel 那颗徽章的真源（配置活账 store＋
 *  编译留档桥），⛔ 第三套读数。刷新拍：活账订阅＋挂载读档＋vv-compile-done 窗口事件。
 *  留档读不出＝整颗降级「—」（⛔ 拿半源合计冒充全量——少报比报错更骗人；title 说破哪条腿）。 */
export function StatusProblems({ onOpen }: { onOpen: () => void }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [snap, setSnap] = useState<CompileLogSnapshot | null>(null);
  const [readErr, setReadErr] = useState<string | null>(null);
  useEffect(() => subscribeConfigProblems(bump), []);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      bridgeCompileLogSnapshot()
        .then((s) => { if (live) { setSnap(s); setReadErr(null); } })
        .catch((e) => { if (live) { setSnap(null); setReadErr(why(e)); } });   // ⛔ 拿上一次旧档装新读
    };
    refresh();
    window.addEventListener('vv-compile-done', refresh);
    return () => { live = false; window.removeEventListener('vv-compile-done', refresh); };
  }, []);
  const counts = countSeverities(snapshotConfigProblems(), narrowProblems(snap?.problems ?? []));
  return (
    <button type="button" className="ide-status-item" data-workbench-status-problems
      title={readErr ? t('编译留档读不出：{e}', { e: readErr }) : t('问题（点击打开问题面板）')}
      aria-label={readErr ? t('编译留档读不出') : t('问题：{e} 错误，{w} 警告', { e: counts.errors, w: counts.warnings })}
      onClick={onOpen}>
      <span className="codicon codicon-error" /> {readErr ? '—' : counts.errors}{' '}
      <span className="codicon codicon-warning" /> {readErr ? '—' : counts.warnings}
    </button>
  );
}

/** B2b：语言模式读数（VS Code 右簇末颗）——点击＝pickLanguageInteractive（与命令同一颗）。
 *  隐现同 StatusCursor：没有聚焦过的源码格＝整颗缺席。 */
export function StatusLanguage() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const lang = currentFocusLanguage();
  if (!lang) return null;
  return (
    <button type="button" className="ide-status-item" data-workbench-status-language
      title={t('选择语言模式')} aria-label={t('选择语言模式')}
      onClick={() => { void pickLanguageInteractive(); }}>
      {langLabel(lang)}
    </button>
  );
}

/** B2c：缩进宽度读数（VS Code「Spaces: 4」位）——点击＝pickTabSizeInteractive。 */
export function StatusTabSize() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const size = currentFocusTabSize();
  if (size === null) return null;
  return (
    <button type="button" className="ide-status-item" data-workbench-status-tabsize
      title={t('选择缩进宽度')} aria-label={t('选择缩进宽度')}
      onClick={() => { void pickTabSizeInteractive(); }}>
      {t('空格：{n}', { n: size })}
    </button>
  );
}
