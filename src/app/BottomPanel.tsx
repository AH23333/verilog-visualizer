/**
 * R382／#202：底部面板区本体（VS Code 面板形——编辑区下半，两 tab：问题／输出；样式住 ide.css）。
 *
 * 数据链（诚实版）——两个数据源各管一段，互不遮（一方失败另一方照显示）：
 *   ① 编译留档＝bridgeCompileLogSnapshot()（桌面宿主 .vv/logs 的编译留档——「上次编译」的
 *      真档）。⛔ 面板自己不跑编译（compileVerilog 是画布那颗引擎）、⛔ 碰画布格那份活
 *      problems state——本面板是**壳级总览**（留档态），画布格内的诊断区（data-compile-diagnostics）
 *      原样保留：它锚着真行号跳转，是「编译现场」。两处消费同一族 problems 数据（画布＝活态、
 *      这里＝留档态），分工的另一半见 useHostCompile 头上的 restored 注。
 *   ② 配置档告警活账＝configProblems 那本模块级 store（R417：开着的配置档源码格里每拍
 *      checkConfigText 算出的 marks——与 Monaco 波浪线同一颗真源；面板收着的那阵子账在
 *      模块层活着，挂载那一刻 snapshot 拿全量＋订阅跟进）。配置行在前、留档行在后。
 *
 * 刷新三触发（共用一颗 refresh 主人——⛔ 各拉一遍）：
 *   ① 面板打开＝挂载拉一遍（IdeShell 的 panelOpen 挂/卸本面板——收起＝歇着，开＝读真档）；
 *   ② 头部手动刷新钮（codicon-refresh）；
 *   ③ 编译完成窗口事件 vv-compile-done（useHostCompile 编译收口处 dispatch——同窗口两格共享的
 *     窗口内信号；画布独立页无人听＝无害；⛔ 跨窗——跨窗同步走 hostFire／宿主推送那族通道）。
 * 收到信号后重读留档（detail.problems 只是信号载荷，真值以 .vv/logs 档为准——档案才是真源）；
 * R466③：留档写入（appendOutput RPC）与这枪同窗竞发，档时间戳没前进＝400ms 单发补读一次。
 *
 * 快照读取失败＝面板说真话（「诊断留档读不出：why」上屏——⛔ 静默空面板装没事）。
 * 锚纪律（R204/R369 同族）：新锚一律 data-workbench-panel-* 结构锚；⛔ 新增 data-testid（TID_PIN
 * 只收活闸 .cjs 引用的颗）。图标＝@vscode/codicons（⛔ lucide 混进 app 壳）。
 */
import { requestIdeOpen } from './ideBus';
// B55：输出日志链接化算子（⛔ 组件里再写正则）。只吃非命中段（命中归 B23 mark——重叠让路照实注）。
import { linkifyOutput } from './outputLinks';
// P5-7：终端 tab 本体（xterm 面板——会话/事件/门脸都住它，⛔ 本组件里再开桥）。
import TerminalPanel from './TerminalPanel';
// B62：输出多通道——agent/系统两路台账与「显示哪路」词表（编译路＝直播/留档双源，用户反馈⑤）。
import {
  type OutputChannel, agentChannelText, subscribeAgentChannel, clearAgentChannel, readSystemChannel,
  compileLiveText, compileLiveRunning, subscribeCompileLive, clearCompileLive,
} from './outputChannels';
import { subscribeNoticeHistory } from './noticeService';
// U2/F11：绑定完整性账第三源（面板与状态栏同一颗折法——树徽标/画布提示条同这本账）。
import * as bindingWatch from './bindingWatch';
import { snapshotConfigProblems, subscribeConfigProblems, type ConfigProblemRow } from './configProblems';   // R417·源②：配置档告警活账
// B14：问题面板视图层真源（统一行形/过滤/分组/过滤态 store——⛔ 本组件里再养第二份判据）。
import {
  filterRows, groupRows, countBySeverity, buildPanelRows, snapshotProblemsView, subscribeProblemsView,
  setProblemsQuery, toggleProblemsSeverity, toggleProblemsGroup, setProblemsGroupMode, rowClipboardText,
} from './problemsView';
// B23：输出查找（命中扫描/切片/活动序号算子住 outputSearch.ts——⛔ tsx 里手写 indexOf 循环）。
import { findHits, splitByHits, clampActiveHit, stepActiveHit } from './outputSearch';
// B40：问题行复制——写板复用 ExplorerOps 同一颗（B5a/B30 先例，⛔ 第二份写法）。
import { copyText } from './ExplorerOps';
import { showNotice } from './notice';
import { errorText } from './errorText';
import IdeError from './IdeError';
// B31：输出自动跟尾（钉尾判据住 outputFollow.ts——⛔ tsx 里手写几何）。
import { isAtTail, shouldFollowOnUpdate } from './outputFollow';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as RKeyboardEvent } from 'react';
import { bridgeCompileLogSnapshot, type CompileLogSnapshot } from '../lib/host/desktop';
import { t } from '../i18n';
import { imeComposing } from './keyboardGuards';

/** 留档 problems 的窄化形（与 useHostCompile 起手还原同族判据——宿主档案是外来数据，
 *  缺字段/型不对＝跳过那颗；severity 非 'warning' 一律按 error 收，别让脏值炸渲染）。
 *  B2a 起 export：状态栏问题计数与面板同一颗窄化（⛔ 第二份判据）。 */
export interface PanelProblem { fileName: string; line: number | null; message: string; severity: 'error' | 'warning' }
export const narrowProblems = (raw: unknown[]): PanelProblem[] => {
  const out: PanelProblem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const it = item as { fileName?: unknown; line?: unknown; message?: unknown; severity?: unknown };
    if (typeof it.fileName !== 'string' || typeof it.message !== 'string') continue;
    out.push({
      fileName: it.fileName,
      line: typeof it.line === 'number' ? it.line : null,
      message: it.message,
      severity: it.severity === 'warning' ? 'warning' as const : 'error' as const,
    });
  }
  return out;
};

export type BottomPanelTab = 'problems' | 'output' | 'terminal';

export default function BottomPanel({ tab, onTabChange, maximized = false, onMaximize, onClose, focusRequest = 0, onFocusRequestHandled }: {
  /** B2a：tab 受控上提 IdeShell（状态栏问题计数点击＝开面板切问题 tab——tab 态存壳本地＝
   *  外面叫它切它够不着；只提态不改 DOM，a11y 三件套原样）。 */
  tab: BottomPanelTab;
  onTabChange: (tab: BottomPanelTab) => void;
  /** B8b：最大化态（图标分流——父件给才画钮；⛔ 自养一颗）。 */
  maximized?: boolean;
  /** B8b：最大化/还原钮（父件给才画——VS Code 面板头 chevron）。 */
  onMaximize?: () => void;
  /** B8b：关闭钮（父件给才画——VS Code 面板头 ×）。 */
  onClose?: () => void;
  /** R667j：外部（状态栏问题计数）点开面板＝请求把焦点送进问题体；每 +1 消费一次。 */
  focusRequest?: number;
  /** R667j：这次请求已消费（壳把请求归零——⛔ 下次从别处开面板又抢一次焦点）。 */
  onFocusRequestHandled?: () => void;
}) {
  const [snap, setSnap] = useState<CompileLogSnapshot | null>(null);
  /** R466③：最近一次读档的 archivedAt（编译完成枪的补读判据——档时间戳前进了＝读到了新档）。 */
  const archivedRef = useRef<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // R417·源②：配置档告警活账——挂载初值＝snapshot（面板收着的那阵子账在模块层活着）。
  const [cfgRows, setCfgRows] = useState<ConfigProblemRow[]>(() => snapshotConfigProblems());
  // 批次③ a11y：tab 间 ←→ 切换并移焦（VS Code 面板 tab 同款——三颗钮环序环绕）。
  const TAB_ORDER = ['problems', 'output', 'terminal'] as const;   // P5-7：终端第三 tab
  const tabRefs = useRef<Record<BottomPanelTab, HTMLButtonElement | null>>({ problems: null, output: null, terminal: null });
  // R667j：面板根（焦点请求落点查询用——只在本面板树里找，⛔ 全文档乱抓）。
  const rootRef = useRef<HTMLDivElement | null>(null);
  const onTabKey = (e: RKeyboardEvent): void => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const at = TAB_ORDER.indexOf(tab);
    const next = e.key === 'Home' ? TAB_ORDER[0]
      : e.key === 'End' ? TAB_ORDER[TAB_ORDER.length - 1]
      : TAB_ORDER[(at + (e.key === 'ArrowRight' ? 1 : TAB_ORDER.length - 1)) % TAB_ORDER.length];
    onTabChange(next);
    tabRefs.current[next]?.focus();
  };
  // 桥回包的「卸载后⛔ setState」守卫（IdeShell alive 同款——收面板那拍在途回包不许炸）。
  const alive = useRef(true);
  // 乱序守卫底座（R500，wb34§4）：refresh 三触发（挂载读／编译完成枪／400ms 补读）并发——
  // 慢回包的旧留档 ⛔ 盖新读；archivedRef 对账（R466③）也只随最新一枪的回包走。
  const refreshSeq = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /** 刷新主人（三触发共用一颗）。失败：snap 一并清空＋错误脸说真话——⛔ 拿上一次的旧档装作新读。
   *  R466③：成功读档顺手把 archivedAt 记进 archivedRef（编译完成枪的补读判据）。
   *  用户反馈⑤（2026-11-16）：档案前进且不在编译＝直播让位（clearCompileLive——.vv/logs 留档是
   *  跨窗正本，本窗直播 ⛔ 装新；在编期间档案再怎么动直播都钉着——流式不能被旧档顶掉）。 */
  const refresh = useCallback(() => {
    const g = ++refreshSeq.current;
    setErr(null);
    bridgeCompileLogSnapshot()
      .then((s) => {
        if (!alive.current || g !== refreshSeq.current) return;
        const advanced = (s.archivedAt ?? null) !== archivedRef.current;
        setSnap(s);
        archivedRef.current = s.archivedAt ?? null;
        if (advanced && !compileLiveRunning()) clearCompileLive();
      })
      .catch((e) => { if (alive.current && g === refreshSeq.current) { setSnap(null); setErr(errorText(e)); } });
  }, []);

  // ① 面板打开＝挂载读一遍（IdeShell panelOpen 控制 mount——开面板即见最新留档）。
  useEffect(() => { refresh(); }, [refresh]);
  // ③ 编译完成窗口事件（useHostCompile 收口 dispatch 的 vv-compile-done——窗口内信号，⛔ 跨窗）。
  //    R466③：留档与这枪事件**同窗竞发**（useHostCompile 的 hostFire→appendOutput 落
  //    .vv/logs/compile.log 是微任务先发，但 vscodeHost 动态 import 冷启动那拍可能晚过读档）——
  //    读回的档时间戳没前进＝可能读早了，400ms 后**单发**补读一次（⛔ 轮询循环：档前进/用户
  //    手点刷新/再编译各有自己的一枪；计时器随 effect 收尾摘除）。
  useEffect(() => {
    let followUp: ReturnType<typeof setTimeout> | null = null;
    const onDone = () => {
      const before = archivedRef.current;
      refresh();
      if (followUp) clearTimeout(followUp);
      followUp = setTimeout(() => {
        followUp = null;
        if (!alive.current) return;
        if (archivedRef.current !== null && archivedRef.current !== before) return;   // 档已前进＝第一枪读到了新档
        refresh();
      }, 400);
    };
    window.addEventListener('vv-compile-done', onDone);
    return () => {
      window.removeEventListener('vv-compile-done', onDone);
      if (followUp) clearTimeout(followUp);
    };
  }, [refresh]);
  // R417·源②：活账订阅跟进（回执直交 cleanup＝退订一颗不漏）。
  useEffect(() => subscribeConfigProblems(() => setCfgRows(snapshotConfigProblems())), []);
  // B14：过滤态 store（模块级——面板随开合挂/卸，state 存组件里＝过滤每次开合全丢）；
  //  订阅形与 configProblems 同款（snapshot 初值＋subscribe 跟进）。
  const [view, setView] = useState(() => snapshotProblemsView());
  useEffect(() => subscribeProblemsView(() => setView(snapshotProblemsView())), []);
  // B23：输出查找态（本地——轻态：面板开合丢串可接受〔查找日志是临时动作〕，⛔ 为它再开模块 store）。
  const [outQuery, setOutQuery] = useState('');
  const [outActive, setOutActive] = useState(0);
  // B43：输出换行开关（VS Code Output 的 word-wrap 钮——轻态本地〔查找串同款纪律，⛔ 为它开 store〕；
  //  缺省开＝现行 pre-wrap 行为不破）。
  const [outWrap, setOutWrap] = useState(true);
  const outBodyRef = useRef<HTMLDivElement | null>(null);
  // B31：跟尾钉（⛔ state——onScroll 高频，ref 够；起手 true＝VS Code 缺省钉尾）。
  const followTailRef = useRef(true);

  const problems = narrowProblems(snap?.problems ?? []);
  // B67：两源统一行形走 problemsView 的 buildPanelRows（与状态栏计数同一颗折法——⛔ 这里再折一遍）。
  // U2/F11：第三源 bind 账——订阅版本驱动重排（panelRows() 每渲染现取＝引擎当下真值）。
  useSyncExternalStore(bindingWatch.subscribe, bindingWatch.getVersion);
  const allRows = buildPanelRows(cfgRows, problems, bindingWatch.panelRows());
  const counts = countBySeverity(allRows);                       // 过滤前总数（severity 钮念的数）
  const filtered = filterRows(allRows, view.query, view.showErrors, view.showWarnings);
  const groups = groupRows(filtered, view.groupMode);            // B41：模态分流（⛔ 组件里再写 if）
  // R667j：状态栏问题计数点开＝焦点进问题体（VS Code 同款）。旧形只开面板、焦点留状态栏钮上——
  // 键盘用户得再 Tab 穿整个工作台才够得着。落点优先级：首条问题 → 首个组头（全折叠）→ 过滤框
  // （没有问题时）→ 问题 tab（最后兜底）。消费即回调归零（⛔ 下次从别处开面板又抢一次）。
  useEffect(() => {
    if (!focusRequest || tab !== 'problems') return;
    const root = rootRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLElement>('[data-workbench-panel-row]')
      ?? root.querySelector<HTMLElement>('[data-workbench-panel-group-head]')
      ?? root.querySelector<HTMLElement>('[data-workbench-problems-filter-input]')
      ?? root.querySelector<HTMLElement>('[data-workbench-panel-tab="problems"]');
    target?.focus();
    onFocusRequestHandled?.();
  }, [focusRequest, tab, onFocusRequestHandled]);
  // B23：输出查找派生（渲染期现算——⛔ 第二颗 state 存 hits；咬帽＝计数说破）。
  const outLog = snap?.log ?? '';
  // B62：输出多通道（VS Code Output 的 channel 选择器——三路全真：编译＝直播/快照双源／agent＝
  //  事件流台账／系统＝通知历史账〔两路订阅跟上，⛔ 轮询〕）。词表住 outputChannels.ts。
  const [outChannel, setOutChannel] = useState<OutputChannel>('compile');
  // 用户反馈⑤（2026-11-16）：编译直播通道（in-flight 的 yosysLog 流——模块台账，关面板不丢流；
  //  重开接上现值）。compile 臂＝直播优先、留档兜底（在编＝流式；无直播＝.vv/logs 留档）。
  const [liveText, setLiveText] = useState(() => compileLiveText());
  useEffect(() => subscribeCompileLive(() => setLiveText(compileLiveText())), []);
  const [agentText, setAgentText] = useState(() => agentChannelText());
  const [sysText, setSysText] = useState(() => readSystemChannel());
  useEffect(() => subscribeAgentChannel(() => setAgentText(agentChannelText())), []);
  useEffect(() => subscribeNoticeHistory(() => setSysText(readSystemChannel())), []);
  const channelRaw = outChannel === 'compile' ? (compileLiveRunning() || liveText !== '' ? liveText : outLog) : outChannel === 'agent' ? agentText : sysText;
  // B51：清空输出＝**视图级**清空（VS Code「Clear Output」——留档文件不动；snap 换身份〔下一次
  //  编译/手动刷新〕自动回真〔effect 在下〕，⛔ 装成「删了日志」）。B62：只管编译路（分路语义在下）。
  const [outCleared, setOutCleared] = useState(false);
  useEffect(() => { setOutCleared(false); }, [snap]);
  const outLogShown = outChannel === 'compile' && outCleared ? '' : channelRaw;
  const outFound = tab === 'output' ? findHits(outLogShown, outQuery) : { hits: [], truncated: false };
  const outCur = clampActiveHit(outActive, outFound.hits.length);
  const outSegments = tab === 'output' ? splitByHits(outLogShown, outFound.hits) : [];
  // B23：活动命中滚进视野（查找/步进/换日志三路由同一颗 effect 收口——⛔ 各写一遍 scrollIntoView）。
  //  B62：channelRaw 进 deps＝agent/系统两路活体更新同带（编译路的更新走 snap〔同一文本〕）。
  useEffect(() => {
    if (outCur < 0) return;
    outBodyRef.current?.querySelector('[data-workbench-output-hit-active]')?.scrollIntoView({ block: 'center' });
  }, [outCur, outQuery, snap, channelRaw]);
  // B31：自动跟尾——新内容到达＋钉在尾＝回到底；查找模式（query 非空）让路给 B23 命中定位
  //  （两颗 effect 条件互斥，⛔ 抢滚）；用户上翻＝松钉（onScroll 重判），新内容不再拽走。
  useEffect(() => {
    if (tab !== 'output') return;
    if (!shouldFollowOnUpdate(followTailRef.current, outQuery.trim() !== '')) return;
    const el = outBodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [snap, tab, outQuery, channelRaw]);
  const stepOut = (dir: 1 | -1): void => setOutActive((a) => {
    const next = stepActiveHit(clampActiveHit(a, outFound.hits.length), outFound.hits.length, dir);
    return next < 0 ? 0 : next;
  });
  return (
    <div ref={rootRef} className="vv-bp" data-workbench-panel-root role="region" aria-label={t('面板')}>
      {/* tab 条照 VS Code 面板横排（问题/输出）＋右上动作槽（刷新——② 号触发）。 */}
      <div className="vv-bp-head">
        <div className="vv-bp-tabs" role="tablist" aria-label={t('面板')}>
          <button type="button" className={'vv-bp-tab' + (tab === 'problems' ? ' vv-bp-tab-active' : '')}
            ref={(el) => { tabRefs.current.problems = el; }}
            role="tab" id="vv-bp-tab-problems" aria-selected={tab === 'problems'} aria-controls="vv-bp-problems-body"
            tabIndex={tab === 'problems' ? 0 : -1}
            data-workbench-panel-tab="problems" onClick={() => onTabChange('problems')} onKeyDown={onTabKey}>
            {t('问题')}
            {problems.length + cfgRows.length > 0 && <span className="vv-bp-badge" data-workbench-panel-badge>{problems.length + cfgRows.length}</span>}
          </button>
          <button type="button" className={'vv-bp-tab' + (tab === 'output' ? ' vv-bp-tab-active' : '')}
            ref={(el) => { tabRefs.current.output = el; }}
            role="tab" id="vv-bp-tab-output" aria-selected={tab === 'output'} aria-controls="vv-bp-output-body"
            tabIndex={tab === 'output' ? 0 : -1}
            data-workbench-panel-tab="output" onClick={() => onTabChange('output')} onKeyDown={onTabKey}>
            {t('输出')}
          </button>
          {/* P5-7：终端第三 tab（VS Code 面板横排末颗）。 */}
          <button type="button" className={'vv-bp-tab' + (tab === 'terminal' ? ' vv-bp-tab-active' : '')}
            ref={(el) => { tabRefs.current.terminal = el; }}
            role="tab" id="vv-bp-tab-terminal" aria-selected={tab === 'terminal'} aria-controls="vv-bp-terminal-body"
            tabIndex={tab === 'terminal' ? 0 : -1}
            data-workbench-panel-tab="terminal" onClick={() => onTabChange('terminal')} onKeyDown={onTabKey}>
            {t('终端')}
          </button>
        </div>
        <div className="vv-bp-actions">
          {/* B14：过滤件（问题 tab 专属——VS Code Problems 面板的 filter 槽位）：输入框＋severity
              两开关（计数＝过滤前总数）。输出 tab ⛔ 挂（过滤日志是另一块的事，⛔ 空枪装饰）。 */}
          {tab === 'problems' && (
            <div className="vv-bp-filter" data-workbench-problems-filter>
              <input
                className="vv-bp-filter-input"
                data-workbench-problems-filter-input
                type="text"
                value={view.query}
                placeholder={t('按文件或消息过滤')}
                aria-label={t('按文件或消息过滤')}
                onChange={(e) => setProblemsQuery(e.target.value)}
              />
              <button type="button"
                className={'vv-bp-filter-sev' + (view.showErrors && counts.errors > 0 ? ' vv-bp-filter-sev-on' : '') + (counts.errors === 0 ? ' vv-bp-filter-sev-zero' : '')}
                data-workbench-problems-filter-errors
                title={counts.errors === 0 ? t('错误：0') : t('错误：{n}（点击切换显隐）', { n: counts.errors })}
                aria-label={counts.errors === 0 ? t('错误：0') : t('错误：{n}（点击切换显隐）', { n: counts.errors })}
                aria-pressed={counts.errors > 0 && view.showErrors}
                aria-disabled={counts.errors === 0 || undefined}
                onClick={() => { if (counts.errors > 0) toggleProblemsSeverity('error'); }}>
                <span className="codicon codicon-error" aria-hidden="true" />{counts.errors}
              </button>
              <button type="button"
                className={'vv-bp-filter-sev' + (view.showWarnings && counts.warnings > 0 ? ' vv-bp-filter-sev-on' : '') + (counts.warnings === 0 ? ' vv-bp-filter-sev-zero' : '')}
                data-workbench-problems-filter-warnings
                title={counts.warnings === 0 ? t('警告：0') : t('警告：{n}（点击切换显隐）', { n: counts.warnings })}
                aria-label={counts.warnings === 0 ? t('警告：0') : t('警告：{n}（点击切换显隐）', { n: counts.warnings })}
                aria-pressed={counts.warnings > 0 && view.showWarnings}
                aria-disabled={counts.warnings === 0 || undefined}
                onClick={() => { if (counts.warnings > 0) toggleProblemsSeverity('warning'); }}>
                <span className="codicon codicon-warning" aria-hidden="true" />{counts.warnings}
              </button>
              {/* B41：分组模态钮（VS Code Problems「Group by Severity」面——按文件/按严重度两档翻面；
                  模态住 problemsView 会话 store〔同 query 一档⛔ 记档〕）。 */}
              <button type="button"
                className={'vv-bp-filter-sev' + (view.groupMode === 'severity' ? ' vv-bp-filter-sev-on' : '')}
                data-workbench-problems-groupmode
                title={view.groupMode === 'severity' ? t('分组：按严重度（点击切回按文件）') : t('分组：按文件（点击切到按严重度）')}
                aria-label={view.groupMode === 'severity' ? t('分组：按严重度（点击切回按文件）') : t('分组：按文件（点击切到按严重度）')}
                aria-pressed={view.groupMode === 'severity'}
                onClick={() => setProblemsGroupMode(view.groupMode === 'severity' ? 'file' : 'severity')}>
                <span className="codicon codicon-list-tree" aria-hidden="true" />
              </button>
            </div>
          )}
          {tab === 'output' && (
            <div className="vv-bp-filter" data-workbench-output-filter>
              <input
                className="vv-bp-filter-input"
                data-workbench-output-filter-input
                type="text"
                value={outQuery}
                placeholder={t('在输出中查找')}
                aria-label={t('在输出中查找')}
                onChange={(e) => { setOutQuery(e.target.value); setOutActive(0); }}
                onKeyDown={(e) => {
                  // R516·U1：IME 组合态短路——组合态 Enter/Esc 归输入法（⛔ 步进/清查找词）。
                  if (imeComposing(e.nativeEvent)) return;
                  if (e.key === 'Enter') { e.preventDefault(); stepOut(e.shiftKey ? -1 : 1); }
                  else if (e.key === 'Escape') {
                    e.preventDefault(); e.stopPropagation();
                    if (outQuery) { setOutQuery(''); setOutActive(0); }
                    else tabRefs.current.output?.focus();
                  }
                }}
              />
              {outQuery.trim() !== '' && (
                <span className="vv-bp-output-count" data-workbench-output-count>
                  {outFound.hits.length === 0
                    ? t('无结果')
                    : t('{cur}/{total}{cap}', { cur: outCur + 1, total: outFound.hits.length, cap: outFound.truncated ? '+' : '' })}
                </span>
              )}
              <button type="button" className="vv-bp-filter-sev" data-workbench-output-prev
                title={t('上一处')} aria-label={t('上一处')}
                aria-disabled={outFound.hits.length === 0 || undefined}
                onClick={() => { if (outFound.hits.length > 0) stepOut(-1); }}>
                <span className="codicon codicon-arrow-up" aria-hidden="true" />
              </button>
              <button type="button" className="vv-bp-filter-sev" data-workbench-output-next
                title={t('下一处')} aria-label={t('下一处')}
                aria-disabled={outFound.hits.length === 0 || undefined}
                onClick={() => { if (outFound.hits.length > 0) stepOut(1); }}>
                <span className="codicon codicon-arrow-down" aria-hidden="true" />
              </button>
              {/* B43：换行开关（VS Code Output 的 word-wrap 钮——输出 tab 专属；开＝pre-wrap 缺省，
                  关＝pre＋横向滚动〔长行编译日志读头读尾的两张脸都真〕）。 */}
              <button type="button" className={'vv-bp-filter-sev' + (outWrap ? ' vv-bp-filter-sev-on' : '')}
                data-workbench-output-wrap
                title={t('切换自动换行')} aria-label={t('切换自动换行')}
                aria-pressed={outWrap}
                onClick={() => setOutWrap((w) => !w)}>
                <span className="codicon codicon-word-wrap" aria-hidden="true" />
              </button>
              {/* B62：通道选择器（VS Code Output 右上 channel 下拉——三路全真；切换＝查找活动位归零）。 */}
              <select className="vv-bp-channel" data-workbench-output-channel
                value={outChannel} aria-label={t('输出通道')}
                onChange={(e) => { setOutChannel(e.target.value as OutputChannel); setOutActive(0); }}>
                <option value="compile">{t('编译')}</option>
                <option value="agent">{t('Agent')}</option>
                <option value="system">{t('系统通知')}</option>
              </select>
              {/* B51：清空输出（VS Code Output「Clear Output」——分路语义〔B62〕：编译＝视图级清
                  〔留档不动〕；agent＝清前端台账缓冲〔会话照跑重新记〕；系统＝⛔ 这里清〔账本主人是通知中心〕）。 */}
              {outChannel === 'system' ? (
                <button type="button" className="vv-bp-filter-sev" data-workbench-output-clear
                  title={t('系统通知的账本在通知中心——到铃铛那里清。')} aria-label={t('系统通知的账本在通知中心——到铃铛那里清。')}
                  disabled>
                  <span className="codicon codicon-clear-all" aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="vv-bp-filter-sev" data-workbench-output-clear
                  title={t('清空输出')} aria-label={t('清空输出')}
                  aria-disabled={outLogShown === '' || undefined}
                  onClick={() => {
                    if (outLogShown === '') return;
                    if (outChannel === 'agent') clearAgentChannel();
                    else { setOutCleared(true); }
                    setOutActive(0);
                  }}>
                  <span className="codicon codicon-clear-all" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <button type="button" className="vv-bp-act" data-workbench-panel-refresh title={t('刷新')} aria-label={t('刷新')} onClick={refresh}>
            <span className="codicon codicon-refresh" aria-hidden="true" />
          </button>
          {/* B8b：最大化/还原＋关闭（VS Code 面板头 chevron/x——父件给回调才画，⛔ 空枪装饰钮）。 */}
          {onMaximize && (
            <button type="button" className="vv-bp-act" data-workbench-panel-maximize
              title={maximized ? t('还原面板大小') : t('最大化面板')}
              aria-label={maximized ? t('还原面板大小') : t('最大化面板')}
              onClick={onMaximize}>
              <span className={maximized ? 'codicon codicon-chevron-down' : 'codicon codicon-chevron-up'} aria-hidden="true" />
            </button>
          )}
          {onClose && (
            <button type="button" className="vv-bp-act" data-workbench-panel-close
              title={t('关闭面板')} aria-label={t('关闭面板')} onClick={onClose}>
              <span className="codicon codicon-close" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {/* R667tn：三个 tabpanel 常驻、hidden 切隐——旧形问题/输出两体条件渲染，未激活那颗的
          id 不在 DOM 里，另两颗 tab 的 aria-controls 全成断引用（真窗扫描实测）。 */}
      <div className="vv-bp-body" data-workbench-panel-body role="tabpanel" id="vv-bp-problems-body"
        aria-labelledby="vv-bp-tab-problems" hidden={tab !== 'problems'}>
          {err && (
            <IdeError error={err} context="problem" title={t('诊断留档读不出')} compact data-workbench-panel-error="" />
          )}
          {allRows.length === 0 ? (
            err ? null : (
              <p className="vv-bp-empty" data-workbench-panel-empty role="status">{t('没有问题。')}</p>
            )
          ) : groups.length === 0 ? (
            /* B14：过滤咬光了＝诚实说「滤完没剩」（⛔ 装「没有问题」——那是另一张脸）。 */
            <p className="vv-bp-empty" data-workbench-panel-empty-filtered role="status">{t('没有匹配过滤条件的问题。')}</p>
          ) : (
            /* B14：按文件分组（VS Code Problems 缺省形）——组头＝chevron＋文件＋计数，可折叠
                （折叠态住 problemsView store）；组内行照原跳法（line null＝不可跳）。 */
            <ol className="vv-bp-list" data-workbench-panel-list>
              {groups.map((g, gi) => {
                const collapsed = view.collapsed.has(g.path);
                // B41：severity 模态的组头分流（path 键位借放 severity id——图标与词面认它，⛔ 当文件名渲染）。
                const sevHead = view.groupMode === 'severity' ? (g.path === 'error' ? 'error' : 'warning') : null;
                // R926：组头长路径在 800/1120 都只有 390/710px（scrollWidth 1679）且无 title；
                // 词面提成一颗，可见文本与悬停全名同源（severity 档仍念「错误/警告」，不拿 id 当文件名）。
                const groupLabel = sevHead === 'error' ? t('错误') : sevHead === 'warning' ? t('警告') : g.path;
                return (
                  <li key={g.path} className="vv-bp-group" data-workbench-panel-group>
                    <button type="button" className="vv-bp-group-head" data-workbench-panel-group-head
                      aria-expanded={!collapsed}
                      aria-controls={collapsed ? undefined : `vv-bp-group-${gi}`}
                      onClick={() => toggleProblemsGroup(g.path)}>
                      <span className={'ide-chevron' + (collapsed ? '' : ' ide-chevron-open')}><span className="codicon codicon-chevron-right" aria-hidden="true" /></span>
                      <span className={'codicon ' + (sevHead === null ? 'codicon-file' : sevHead === 'error' ? 'codicon-error' : 'codicon-warning')} aria-hidden="true" />
                      <span className="vv-bp-group-path" title={groupLabel}>{groupLabel}</span>
                      <span className="vv-bp-group-count">{g.rows.length}</span>
                    </button>
                    {!collapsed && (
                      <ol className="vv-bp-group-rows" id={`vv-bp-group-${gi}`}>
                        {g.rows.map((r, i) => (
                          <li key={i} className="vv-bp-row">
                            <button type="button" className="vv-bp-row-main" data-workbench-panel-row
                              {...(r.source === 'config' ? { 'data-workbench-panel-row-config': '' } : {})}
                              {...(r.source === 'bind' ? { 'data-workbench-panel-row-bind': '' } : {})}
                              disabled={r.line === null && r.source !== 'bind'}
                              title={r.line === null && r.source !== 'bind' ? t('这颗没带行号——不可跳。') : r.line === null ? t('单击打开这份文件') : t('单击预览 · 双击打开 · Enter 同单击')}
                              style={{ cursor: r.line === null && r.source !== 'bind' ? 'default' : 'pointer' }}
                              onClick={() => { if (r.line !== null) requestIdeOpen({ kind: 'src', path: r.path, line: r.line, preview: true }); else if (r.source === 'bind') requestIdeOpen({ kind: 'src', path: r.path, preview: true }); }}
                              onDoubleClick={() => { if (r.line !== null) requestIdeOpen({ kind: 'src', path: r.path, line: r.line }); else if (r.source === 'bind') requestIdeOpen({ kind: 'src', path: r.path }); }}>
                              <span className={'codicon ' + (r.severity === 'error' ? 'codicon-error' : 'codicon-warning')} aria-hidden="true" />
                              <span className="vv-bp-file">{r.line === null ? '' : `${r.line}`}</span>
                              <span className="vv-bp-msg">{r.message}</span>
                            </button>
                            {/* B40：行复制（VS Code Problems「Copy」的 hover 面——B30 复制钮同形；
                                止冒泡＝行点击跳源码不被抢〔⛔ 复制变跳行〕；失败照实说⛔ 装成功）。 */}
                            <button type="button" className="vv-bp-row-copy" data-workbench-problem-copy
                              title={t('复制这条问题')} aria-label={t('复制这条问题')}
                              onClick={(e) => {
                                e.stopPropagation();
                                void copyText(rowClipboardText(r)).catch((err) => showNotice(t('没能写进剪贴板：{msg}', { msg: errorText(err) }), { severity: 'error' }));
                              }}>
                              <span className="codicon codicon-copy" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="vv-bp-body" data-workbench-panel-body role="tabpanel" id="vv-bp-output-body" aria-labelledby="vv-bp-tab-output" ref={outBodyRef}
          tabIndex={0}
          /* R497 P0-3（wb34）：terminal 档把输出体藏掉——不补＝两个 tabpanel 同屏（aria 还指 output tab）。 */
          hidden={tab !== 'output'}
          onScroll={(e) => { followTailRef.current = isAtTail(e.currentTarget); }}>
          {err && outChannel === 'compile' ? (
            <IdeError error={err} context="problem" title={t('诊断留档读不出')} compact data-workbench-panel-error="" />
          ) : (outChannel === 'compile' ? !!snap?.log : outLogShown !== '') ? (
            /* B23：查找切片渲染（hit 段挂 mark＋活动命中锚——滚动定位 effect 认锚；⛔ innerHTML——日志
                是外来文本，切片成 React 元素＝注入面零）。B62：pre 三路共用（outLogShown 已分路）。 */
            <pre className={'vv-bp-log' + (outWrap ? '' : ' vv-bp-log-nowrap')} data-workbench-panel-log>
              {outSegments.map((seg, i) => seg.hit === null
                ? (
                  // B55：非命中段再切链接片（命中段归 mark——重叠区查找让路，⛔ 一颗段两副脸）。
                  //  点＝requestIdeOpen 同一条开格链（⛔ 第二套）；读不出＝开格链自己照实说（⛔ 预查）。
                  <span key={i}>{linkifyOutput(seg.text).map((lk, j) => lk.link === null
                    ? lk.text
                    : (
                      <button key={j} type="button" className="vv-bp-log-link" data-workbench-output-link
                        title={lk.link.column !== undefined
                          ? t('打开 {path} 第 {line} 行第 {column} 列', { path: lk.link.path, line: lk.link.line, column: lk.link.column })
                          : t('打开 {path} 第 {line} 行', { path: lk.link.path, line: lk.link.line })}
                        onClick={() => requestIdeOpen({ kind: 'src', path: lk.link!.path, line: lk.link!.line })}>
                        {lk.text}
                      </button>
                    ))}</span>
                )
                : (
                  <mark key={i} className="vv-bp-log-hit"
                    {...(seg.hit === outCur ? { 'data-workbench-output-hit-active': '' } : {})}
                    data-workbench-output-hit>
                    {seg.text}
                  </mark>
                ))}
            </pre>
          ) : (
            // B62：空脸分路各说各的实话（⛔ 拿编译的「还没有日志」糊 agent/系统两路）。
            <p className="vv-bp-empty" data-workbench-panel-empty role="status">
              {outChannel === 'compile' ? t('还没有编译日志——编译一次就会留档到这里。')
                : outChannel === 'agent' ? t('还没有 AI 输出——在 AI 面板跑一轮就会记到这里。')
                  : t('还没有系统通知。')}
            </p>
          )}
        </div>
      {/* P5-7：终端体＝**keep-mounted**（hidden 切隐——xterm DOM/卷轴/会话脸留住〔切走重放＝
          白闪＋滚位丢〕）。R667tn：问题/输出两体也改成常驻 hidden——三颗 tab 的 aria-controls
          从此都有落点。visible 下行＝回来那拍补 fit/resize。 */}
      <div className="vv-bp-body vv-bp-terminal-body" role="tabpanel" id="vv-bp-terminal-body"
        aria-labelledby="vv-bp-tab-terminal" hidden={tab !== 'terminal'}
        data-workbench-terminal-body>
        <TerminalPanel visible={tab === 'terminal'} />
      </div>
    </div>
  );
}
