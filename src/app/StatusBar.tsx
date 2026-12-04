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
import { useEffect, useReducer, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';
import { errorText } from './errorText';
import { bridgeCompileLogSnapshot, type CompileLogSnapshot } from '../lib/host/desktop';
import { currentFocusCursor, currentFocusLanguage, currentFocusTabSize, currentFocusInsertSpaces, currentFocusEol, currentFocusEncoding, currentFocusSelectionLength, subscribeFocus } from './workbenchFocus';
import { gotoLineInteractive } from './gotoLine';
import { langLabel, pickLanguageInteractive, pickTabSizeInteractive, pickEolInteractive, pickEncodingInteractive } from './editorPrefs';
import { encodingLabel } from './fileEncoding';   // B73：编码念法唯一主人（专名原样⛔ 过 i18n）
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';   // R531·U13：Esc 台账（通知中心报到/守卫）
import { snapshotConfigProblems, subscribeConfigProblems } from './configProblems';
// U2/F11：绑定完整性账（与问题面板同一颗 buildPanelRows 折法——计数与面板读数⛔ 打架）。
import * as bindingWatch from './bindingWatch';
import { narrowProblems } from './BottomPanel';
import { countProblemsFrom } from './problemsView';   // B67：与面板同一颗折法与计数（⛔ 本地再养一份）
import {
  subscribeNoticeHistory, getNoticeHistory, unseenNoticeCount,
  markNoticesSeen, clearAllNotices,
} from './noticeService';

/** 宿主那句带 `[API_*]` 的失败串原样上屏（共享 errorText 统一裁长度——⛔ 把栏撑破）。 */

/** R667k/R667l：状态栏读数钮鼠标按下不抢焦——焦点留编辑器；quick input 关掉/选完还焦编辑器。
 *  只挡焦点不挡 click；键盘 Enter 激活时焦点本就在钮上，照旧还钮。 */
const keepEditorFocus = (e: ReactMouseEvent<HTMLButtonElement>): void => { e.preventDefault(); };

/** Ln/Col 读数钮（点击＝gotoLineInteractive——与 Ctrl+G 同一颗主人）。
 *  B17：有选区时跟「（选中 N）」尾（VS Code「(N selected)」位——读数与隐现同源：选中字符数现问）。 */
export function StatusCursor() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const cur = currentFocusCursor();
  if (!cur) return null;
  const selLen = currentFocusSelectionLength();
  const posText = selLen > 0
    ? t('行 {line}，列 {column}（选中 {n}）', { line: cur.line, column: cur.column, n: selLen })
    : t('行 {line}，列 {column}', { line: cur.line, column: cur.column });
  return (
    <button type="button" className="ide-status-item" data-workbench-status-cursor
      title={t('转到行（Ctrl+G）')} aria-label={`${posText}，${t('转到行（Ctrl+G）')}`} aria-keyshortcuts="Control+G"
      /* R667k：鼠标点不抢焦——聚焦留编辑器，弹框关掉时 quick-input 的还焦主人＝编辑器（VS Code 同款）；
         ⛔ preventDefault 只挡焦点不挡 click（输入框照开）。键盘 Enter 激活时焦点本就在钮上，还钮。 */
      onMouseDown={keepEditorFocus}
      onClick={() => { void gotoLineInteractive(); }}>
      {posText}
    </button>
  );
}

/** B2a：问题计数读数（VS Code 左簇）——两源同 BottomPanel 那颗徽章的真源（配置活账 store＋
 *  编译留档桥），⛔ 第三套读数。刷新拍：活账订阅＋挂载读档＋vv-compile-done 窗口事件。
 *  留档读不出＝整颗降级「—」（⛔ 拿半源合计冒充全量——少报比报错更骗人；title 说破哪条腿）。
 *  B67：折法与计数走 problemsView 的 countProblemsFrom（与面板**同一颗**——本地 countSeverities
 *  退役〔两处各算一遍就等着打架，父会话第四件点名〕）。 */
export function StatusProblems({ onOpen }: { onOpen: () => void }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [snap, setSnap] = useState<CompileLogSnapshot | null>(null);
  const [readErr, setReadErr] = useState<string | null>(null);
  const [live, setLive] = useState<{ msg: string; seq: number }>({ msg: '', seq: 0 });
  useEffect(() => subscribeConfigProblems(bump), []);
  useEffect(() => bindingWatch.subscribe(bump), []);   // U2/F11：绑定账落拍同 bump（⛔ 面板变了栏上装没看见）
  useEffect(() => {
    let alive = true;
    let seq = 0;   // 乱序守卫（R500，wb34§4）：挂载读与 vv-compile-done 各自发枪——慢回包的旧档 ⛔ 盖新读
    const refresh = (announce = false) => {
      const g = ++seq;
      bridgeCompileLogSnapshot()
        .then((s) => {
          if (alive && g === seq) {
            setSnap(s); setReadErr(null);
            if (announce) {
              const c = countProblemsFrom(snapshotConfigProblems(), narrowProblems(s.problems ?? []), bindingWatch.panelRows());
              setLive((l) => ({ msg: t('编译完成：{e} 个错误，{w} 个警告', { e: c.errors, w: c.warnings }), seq: l.seq + 1 }));
            }
          }
        })
        .catch((e) => {
          if (alive && g === seq) {
            setSnap(null); setReadErr(errorText(e));   // ⛔ 拿上一次旧档装新读
            if (announce) setLive((l) => ({ msg: t('编译完成，但问题留档读不出'), seq: l.seq + 1 }));
          }
        });
    };
    refresh();
    const onDone = (): void => refresh(true);
    window.addEventListener('vv-compile-done', onDone);
    return () => { alive = false; window.removeEventListener('vv-compile-done', onDone); };
  }, []);
  const counts = countProblemsFrom(snapshotConfigProblems(), narrowProblems(snap?.problems ?? []), bindingWatch.panelRows());
  return (
    <>
    <button type="button" className="ide-status-item" data-workbench-status-problems
      title={readErr ? t('编译留档读不出：{e}', { e: readErr }) : t('问题（点击打开问题面板）')}
      aria-label={readErr ? t('编译留档读不出') : t('问题：{e} 错误，{w} 警告', { e: counts.errors, w: counts.warnings })}
      onClick={onOpen}>
      <span className="codicon codicon-error" aria-hidden="true" /> {readErr ? '—' : counts.errors}{' '}
      <span className="codicon codicon-warning" aria-hidden="true" /> {readErr ? '—' : counts.warnings}
    </button>
    <span className="vv-sr-only" role="status" aria-live="polite" data-workbench-compile-live>
      <span key={live.seq}>{live.msg}</span>
    </span>
    </>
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
      title={t('选择语言模式')} aria-label={t('语言模式：{lang}（点击选择）', { lang: langLabel(lang) })}
      onMouseDown={keepEditorFocus}
      onClick={() => { void pickLanguageInteractive(); }}>
      {langLabel(lang)}
    </button>
  );
}

/** B2c：缩进宽度读数（VS Code「Spaces: 4」位）——点击＝pickTabSizeInteractive（R667n 单位＋宽度同列）。
 *  B17：单位分流（insertSpaces 现读——制表符档念「制表符：{n}」⛔ 一律念空格＝对 Tab 档用户撒谎）。 */
export function StatusTabSize() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const size = currentFocusTabSize();
  if (size === null) return null;
  const spaces = currentFocusInsertSpaces();
  return (
    <button type="button" className="ide-status-item" data-workbench-status-tabsize
      title={t('选择缩进')} aria-label={t('缩进：{value}（点击选择）', { value: spaces === false ? t('制表符：{n}', { n: size }) : t('空格：{n}', { n: size }) })}
      onMouseDown={keepEditorFocus}
      onClick={() => { void pickTabSizeInteractive(); }}>
      {spaces === false ? t('制表符：{n}', { n: size }) : t('空格：{n}', { n: size })}
    </button>
  );
}

/** B17：行尾序列读数（VS Code「LF/CRLF」位——右簇 EOL 那颗）——点击＝pickEolInteractive。
 *  隐现同 StatusCursor：没有聚焦过的源码格＝整颗缺席。 */
export function StatusEol() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const eol = currentFocusEol();
  if (!eol) return null;
  return (
    <button type="button" className="ide-status-item" data-workbench-status-eol
      title={t('选择行尾序列')} aria-label={t('行尾序列：{eol}（点击选择）', { eol })}
      onMouseDown={keepEditorFocus}
      onClick={() => { void pickEolInteractive(); }}>
      {eol}
    </button>
  );
}

/** B73：文件编码读数（VS Code「UTF-8」位——右簇 EOL 旁边那颗）——点击＝pickEncodingInteractive。
 *  隐现同 StatusCursor；读数＝model 首行首字符 BOM 判据（⛔ 另养状态——正文即真源）。 */
export function StatusEncoding() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeFocus(bump), []);
  const enc = currentFocusEncoding();
  if (!enc) return null;
  return (
    <button type="button" className="ide-status-item" data-workbench-status-encoding
      title={t('选择文件编码')} aria-label={t('文件编码：{enc}（点击选择）', { enc: encodingLabel(enc) })}
      onMouseDown={keepEditorFocus}
      onClick={() => { void pickEncodingInteractive(); }}>
      {encodingLabel(enc)}
    </button>
  );
}

/** 历史行时间戳（HH:MM:SS——纯函数上提给单测）。 */
export function formatClock(at: number): string {
  const d = new Date(at);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** R667g：通知中心 Tab 环的落点（-1＝面板里没有可停点，焦点归面板自身）。
 *  纯函数上提给单测——真臂只做 focus()，环怎么绕由这颗判。 */
export function noticeTabTarget(count: number, current: number, shift: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return shift ? count - 1 : 0;
  if (shift) return current === 0 ? count - 1 : current - 1;
  return current === count - 1 ? 0 : current + 1;
}

/** B7a：通知中心铃铛（VS Code 状态栏末颗）——徽章＝未读颗数；开盖＝全部已读（markNoticesSeen）。
 *  面板＝历史面（noticeService 历史快照——visible 队列自退/被挤不影响它，「错过什么了」的查账处）；
 *  全部清除＝clearAllNotices（可见＋历史＋水位一把清）；点外/Esc 关（TitleBar 菜单同款纪律）。
 *  用户反馈①（2026-11-16）：面板曾长在铃铛 wrap 里（absolute 上开），被 .ide-statusbar 的
 *  overflow:hidden 整颗裁掉——点击其实开了、只是看不见。修法＝createPortal 到 document.body＋
 *  CSS fixed 右下角停靠（VS Code 本尊就是固定右下角，不随铃铛挪）。 */
export function StatusBell() {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [open, setOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const clearRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => subscribeNoticeHistory(bump), []);

  /** R667g：Esc 收单＝先还焦再卸面板（⛔ 卸载后焦点掉 BODY——桌面实拍旧形即如此）。 */
  const closeWithFocus = (): void => {
    bellRef.current?.focus();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    // 卸载/关闭时 ref 已可能被清空——cleanup 用这里捕获的同一对元素（R667ln）。
    const panel = panelRef.current;
    const bell = bellRef.current;
    // R531·U13（16 号档 P3）：Esc 在场报到（面板开着＝台账上有我；卸载/关闭即销账）＋守卫
    //  （escBelongsTo＝最后报到者是我才动手——更上层消费者后开＝让路，⛔ 一颗 Esc 连坐
    //  关掉人家底下的通知中心）。台账住 keyboardGuards（存在性账），与 overlayStack 的
    //  路由账语义不同，⛔ 混用。
    claimEsc('ide-status-bell');
    // R667h：中心在＝吐司栈让到中心上沿（CSS 读 --vv-notice-center-h；ResizeObserver
    // 跟行数/矮窗变化重写）——两面同屏但⛔ 互相盖。矮窗由 CSS 媒体查询直接收吐司。
    document.body.setAttribute('data-vv-notice-center-open', '');
    const syncStackGap = (): void => {
      const h = panel?.offsetHeight ?? 0;
      document.body.style.setProperty('--vv-notice-center-h', `${h}px`);
    };
    syncStackGap();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncStackGap) : null;
    if (ro && panel) ro.observe(panel);
    // R667g：开口焦点进面板——有历史行＝「全部清除」；空面＝面板自身（tabIndex=-1）。
    // 旧形留在铃铛上：第一次 Tab 才进面板，第二次就穿到 BODY（面板照悬）——键盘用户被
    // 丢在对话框外。
    const focusTimer = window.setTimeout(() => {
      (clearRef.current ?? panel)?.focus();
    }, 0);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && escBelongsTo('ide-status-bell')) {
        e.preventDefault();
        closeWithFocus();
      }
    };
    const onClick = (e: MouseEvent): void => {
      const target = e.target as HTMLElement | null;
      // R667h：吐司是中心之外的另一面——点它只该关它自己（notice.ts 的 click 已收），
      // ⛔ 连坐关中心。焦点若因点击掉到 BODY 再还给面板；动作自己抢了焦点＝不抢。
      if (target?.closest?.('[data-vv-notice]')) {
        window.setTimeout(() => {
          if (document.activeElement === document.body) panelRef.current?.focus();
        }, 0);
        return;
      }
      // R667g：清除钮按完即卸（rows=0）——此刻 target 已脱离面板树，closest 走不到 center；
      // 不豁免它＝窗口这拍把面板一起关掉（桌面实拍）。closest 含自身，detached 也认得出。
      if (!(target?.closest?.('[data-workbench-notice-wrap], [data-workbench-notice-center], [data-workbench-notice-clear]'))) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.clearTimeout(focusTimer);
      ro?.disconnect();
      document.body.removeAttribute('data-vv-notice-center-open');
      document.body.style.removeProperty('--vv-notice-center-h');
      releaseEsc('ide-status-bell');
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
      // 兜底：非 Esc 路径关面板时焦点还在面板里＝还铃铛，⛔ 掉 BODY。
      if (panel?.contains(document.activeElement)) bell?.focus();
    };
  }, [open]);
  const unseen = unseenNoticeCount();
  const rows = getNoticeHistory();
  return (
    <span className="ide-status-bell-wrap" data-workbench-notice-wrap>
      <button ref={bellRef} type="button" className="ide-status-item ide-status-bell" data-workbench-status-bell
        title={t('通知')} aria-label={unseen > 0 ? t('{n} 条未读通知', { n: unseen }) : t('通知')} aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? 'vv-notice-center' : undefined}
        onClick={() => { const next = !open; if (next) markNoticesSeen(); setOpen(next); }}>
        <span className="codicon codicon-bell" aria-hidden="true" />
        {unseen > 0 && <span className="ide-status-bell-badge" data-workbench-status-bell-badge>{unseen}</span>}
      </button>
      {open && createPortal((
        <div ref={panelRef} id="vv-notice-center" className="ide-notice-center" data-workbench-notice-center role="dialog" aria-modal="true" aria-label={t('通知')}
          tabIndex={-1}
          onKeyDown={(e: ReactKeyboardEvent<HTMLDivElement>) => {
            if (e.key !== 'Tab') return;
            const root = panelRef.current;
            if (!root) return;
            e.preventDefault();   // 面板在＝Tab 只在面板里绕（⛔ 穿到标题栏/状态栏背后）
            const stops = Array.from(root.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ));
            const idx = stops.indexOf(document.activeElement as HTMLElement);
            const next = noticeTabTarget(stops.length, idx, e.shiftKey);
            if (next < 0) root.focus(); else stops[next]?.focus();
          }}>
          <div className="ide-notice-center-head">
            <span>{t('通知')}</span>
            {rows.length > 0 && (
              <button ref={clearRef} type="button" className="ide-notice-clear" data-workbench-notice-clear
                onClick={() => { clearAllNotices(); panelRef.current?.focus(); }}>{t('全部清除')}</button>
            )}
          </div>
          {rows.length === 0
            ? <p className="ide-notice-empty" data-workbench-notice-empty role="status" aria-live="polite">{t('没有通知。')}</p>
            : (
              <ol className="ide-notice-list" data-workbench-notice-list>
                {rows.map((r) => (
                  <li key={r.id} className="ide-notice-row" data-workbench-notice-row>
                    <span className="vv-sr-only">{t('{level}：', { level: r.severity === 'error' ? t('错误') : r.severity === 'warn' ? t('警告') : t('信息') })}</span>
                    <span aria-hidden="true" className={'codicon ' + (r.severity === 'error' ? 'codicon-error' : r.severity === 'warn' ? 'codicon-warning' : 'codicon-info')} />
                    <span className="ide-notice-text">{r.text}</span>
                    <span className="ide-notice-time">{formatClock(r.at)}</span>
                  </li>
                ))}
              </ol>
            )}
        </div>
      ), document.body)}
    </span>
  );
}
