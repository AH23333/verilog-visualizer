import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { t } from '../i18n';
import { bridgeReadAnyText, bridgeSearchInProject, bridgeReplaceInProject, bridgeWriteTextFile, type SearchOptions, type SearchReceipt } from '../lib/host/desktop';
import { groupRows, splitHitText, truncationKey, parseGlobs, isReplaceReady, replacePreviewOf, searchFileFace, searchHitTooltip, type SearchHitDto } from './searchLogic';
import { buildJsRe, replaceOne, pushReplaceUndo, hasReplaceUndo, undoLastReplace, isBoundaryEngineMiss } from './searchReplace';
import { imeComposing } from './keyboardGuards';
import { errorText } from './errorText';
import IdeError from './IdeError';

/**
 * 批次 C1：侧栏「搜索」视图（VS Code 搜索面对表——输入框＋三开关＋按文件分组结果＋点行跳编辑区）。
 *
 * ⚠ 会话状态（输入/开关/回包/错误/替换区）主人住 IdeShell（SearchSession）——本视图随侧栏折叠与
 *   视图切换会**卸载重挂**，状态若存本地＝每次展开丢输入和结果（用户点名要的那条纪律）。
 * ⚠ 空查询⛔ 发枪（宿主 BAD_ARGS 拒，前端自己拦＝⛔ 拿整仓灌通道）；连开多枪按序号收口，
 *   迟到的旧回包⛔ 覆盖新结果（R415 runCheck 的 chkSeq 同款）。
 * ⚠ 开关翻动时**已有结果才重跑**（VS Code 同形）；没结果＝只记档，⛔ 替用户开一枪。
 *
 * B69：替换侧上岗（父会话新一轮第一件——「include/exclude glob 与 replaceInProject 接上界面」）：
 *   · include/exclude 输入框（逗号分隔——宿主 search.rs::arg_globs 本就收〔桥原未递〕；
 *     开合桥换签名可选键，⛔ 编形状；开枪/替换共用同一份 runStamp 快照）；
 *   · 替换区（chevron 展开）＝替换框＋预览读数（「将替换 {n} 处，涉及 {m} 个文件」——
 *     spots＝宿主全量命中数〔**截断时不止列出的这些**，照实挂警示行〕）＋逐处单换按钮
 *     ＋全部替换＋撤销（一层快照台账住 searchReplace.ts）；
 *   · **防错位闸**（isReplaceReady 同颗）：查询/三开关/include/exclude 任一动了而回包没换
 *     ＝预览是旧账，替换禁用并照实说（⛔ 拿旧预览替新查询——「三开关真生效」的背面）；
 *   · 单个替换＝前端现算（JS RegExp——引擎差异族照实注在 searchReplace.ts 头；先验证
 *     〔位置文本整段命中〕再落笔，对不上照实跳过）；全部替换＝宿主一枪（替换前快照进撤销账）；
 *   · 替换完/撤销完＝重搜一枪（结果照实刷新——剩几颗是几颗，⛔ 本地改账装新鲜）。
 */

/** 搜索会话（IdeShell 持态；busy/error 都进这份账——折叠重挂后连"正在搜"都不丢）。 */
export interface SearchSession {
  query: string;
  opts: SearchOptions;
  receipt: SearchReceipt | null;
  error: string | null;
  busy: boolean;
  /** B69：include/exclude globs 原文（逗号分隔——parseGlobs 同颗；⛔ 记档）。 */
  include: string;
  exclude: string;
  /** B69：替换区展开（VS Code 搜索框左缘 chevron 同款）。 */
  replaceOpen: boolean;
  replaceText: string;
  /** B69：折叠的文件组（⛔ 记档——重开面板全展开＝诚实缺省〔problemsView 同款纪律〕）。 */
  collapsed: readonly string[];
  replaceBusy: boolean;
  /** B69：替换/撤销完那句读数（⛔ toast——面板里常驻到下枪）。 */
  replaceNote: string | null;
  /** B69：开枪那一刻的输入快照（替换防错位闸——动了任一而回包没换＝替换禁用）。 */
  runStamp: { query: string; opts: SearchOptions; include: string; exclude: string } | null;
  /** E12（19 号档·fs 事件链批）：外部改盘拍（fsChanged 扇出第五腿点的旗）——有回包才抬；
   *  旧照片照留（跳转仍可用，横幅照实说「可能过期」）；新回包落地即清（stale 恒跟随最新盘面）。 */
  stale: boolean;
}
export const EMPTY_SEARCH_SESSION: SearchSession = {
  query: '',
  opts: { caseSensitive: false, regex: false, wholeWord: false },
  receipt: null,
  error: null,
  busy: false,
  include: '',
  exclude: '',
  replaceOpen: false,
  replaceText: '',
  collapsed: [],
  replaceBusy: false,
  replaceNote: null,
  runStamp: null,
  stale: false,
};

interface Props {
  session: SearchSession;
  /** 增量打补丁（⛔ 视图自己攒整份 state——会话主人在壳）。 */
  onPatch: (patch: Partial<SearchSession>) => void;
  /** 聚焦信号（search.focus 每按一次 +1——已在搜索面时再按也能把光标拉回输入框）。 */
  focusTick: number;
  /** 点命中 → 跳编辑器（file 根相对名；line/col 1 起）。 */
  onOpenHit: (file: string, line: number, col: number) => void;
}

/** R531·U12（16 号档 P3）：命中行键盘导航的纯算子——可见命中（折叠组滤掉）的下标步进。
 *  cursor＝-1 还没进列表（首步进落在首/尾项）；环绕步进（VS Code 结果集同款：到底回绕）；
 *  空集恒 -1（结果换代/全折叠后的夹界由调用方 render 期做，这颗只管步进）。 */
export function stepHitCursor(cursor: number, total: number, delta: 1 | -1): number {
  if (total <= 0) return -1;
  if (cursor < 0) return delta > 0 ? 0 : total - 1;
  return (cursor + delta + total) % total;
}

export default function SearchView({ session, onPatch, focusTick, onOpenHit }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  // 聚焦信号：命令/活动栏钮每次 +1 都把光标拉回输入框（挂载那一拍也走这里＝打开即聚焦）。
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusTick]);

  const run = (queryRaw: string, opts: SearchOptions) => {
    const query = queryRaw.trim();
    if (!query) { onPatch({ receipt: null, error: null, busy: false, runStamp: null, stale: false }); return; }
    const my = ++seq.current;
    const stamp = { query: session.query, opts, include: session.include, exclude: session.exclude };
    onPatch({ busy: true, error: null, runStamp: stamp });
    bridgeSearchInProject(query, { ...opts, include: parseGlobs(session.include), exclude: parseGlobs(session.exclude) })
      .then((r) => { if (seq.current === my) onPatch({ receipt: r, busy: false, stale: false }); })
      .catch((e) => { if (seq.current === my) onPatch({ receipt: null, error: errorText(e), busy: false }); });
  };

  // 长任务面②：放弃等待（⏹——seq 拨代＋busy 复位；旧 receipt 照留〔前一轮结果不清〕）。
  //  **等待面**的诚实放弃：宿主那枪照跑到底（searchInProject 协议无取消通道），回来后结果
  //  被世代闸丢弃 ⛔ 上屏；⛔ 把「放弃等待」说成「已停止搜索」。
  const abandon = () => { seq.current++; onPatch({ busy: false, error: null }); };

  /** 清空搜索框（R667bb）：一并丢掉旧回包与替换读数——否则空框下面还挂着上一轮结果，
   *  与「空查询＝没结果」的视觉相反。in-flight 那枪拨代丢弃（照 abandon 纪律，⛔ 假停宿主）。 */
  const clearQuery = () => {
    seq.current++;
    onPatch({ query: '', receipt: null, error: null, busy: false, runStamp: null, stale: false, replaceNote: null });
    inputRef.current?.focus();
  };

  const toggle = (key: 'caseSensitive' | 'regex' | 'wholeWord') => {
    const opts = { ...session.opts, [key]: !session.opts[key] };
    onPatch({ opts });
    if (session.query.trim() && session.receipt) run(session.query, opts);
  };

  const rows = session.receipt ? groupRows(session.receipt) : [];
  const trunc = session.receipt ? truncationKey(session.receipt) : null;
  const collapsed = new Set(session.collapsed);
  const toggleFile = (file: string) => {
    const next = new Set(collapsed);
    if (next.has(file)) next.delete(file);
    else next.add(file);
    onPatch({ collapsed: [...next] });
  };

  // ── R531·U12（16 号档 P3）：命中清单 listbox 化 ──
  //  旧形：每颗命中一颗 <button>＝命中帽 200 时侧栏里 200+ 个 Tab 停靠点（键盘用户从输入框
  //  到底要 Tab 200+ 次）。新形：WAI-ARIA listbox/option＋roving tabindex（整张清单恒一个
  //  Tab 停靠点）＋↑↓/Enter/Space/F4（VS Code 搜索面同款导航；F4/Shift+F4＝下/上一命中带跳行）。
  const [hitCursor, setHitCursor] = useState(-1);
  // R722：结果换代＝旧光标作废——旧形只按「界内」夹，refine 查询后同一序号会指向
  // 一条完全无关的新命中，读屏 activedescendant／F4 起点都悄悄错位。折叠不变 receipt，
  // 所以折叠组的夹界逻辑仍由下方 hitCur 负责。
  useEffect(() => { setHitCursor(-1); }, [session.receipt]);
  /** 可见命中的平铺账（折叠组滤掉）——键盘导航/roving tabindex/activedescendant 全按这份账。 */
  const visibleHits: Array<{ file: string; h: SearchHitDto; i: number }> = [];
  for (const g of rows) {
    if (collapsed.has(g.file)) continue;
    for (const h of g.hits) visibleHits.push({ file: g.file, h, i: visibleHits.length });
  }
  /** 结果换代/折叠后夹回界内（cursor 指向已消失的命中＝回 -1，⛔ 悬空选中）。 */
  const hitCur = hitCursor >= 0 && hitCursor < visibleHits.length ? hitCursor : -1;
  useEffect(() => {
    if (hitCur < 0) return;
    document.getElementById(`ide-search-opt-${hitCur}`)?.scrollIntoView({ block: 'nearest' });
  }, [hitCur]);
  const onListKey = (e: RKeyboardEvent) => {
    if (imeComposing(e.nativeEvent)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = stepHitCursor(hitCur, visibleHits.length, e.key === 'ArrowDown' ? 1 : -1);
      setHitCursor(next);
      // roving tabindex 只改 tabIndex 不会搬焦点：旧行仍持焦（且已变 -1），
      // 读屏的 aria-activedescendant 也不在持焦元素上。键盘走位时把焦点送到新命中行。
      if (next >= 0) document.getElementById(`ide-search-opt-${next}`)?.focus();
      return;
    }
    // Enter/Space 只在焦点落在清单本体（option/容器）时开命中——折叠钮/替换钮自己的键语义优先
    // （button 的 Enter 是原生 click：容器拦掉＝折叠钮 Enter 反而去开文件了）。
    if (e.key === 'Enter' || e.key === ' ') {
      if ((e.target as HTMLElement | null)?.closest?.('button,input')) return;
      if (hitCur < 0) return;
      e.preventDefault();
      const f = visibleHits[hitCur];
      if (f) onOpenHit(f.file, f.h.line, f.h.col);
      return;
    }
    if (e.key === 'F4') {
      e.preventDefault();
      const next = stepHitCursor(hitCur, visibleHits.length, e.shiftKey ? -1 : 1);
      setHitCursor(next);
      const f = next >= 0 ? visibleHits[next] : undefined;
      if (f) onOpenHit(f.file, f.h.line, f.h.col);
    }
  };

  // ── B69：替换侧 ──
  const ready = isReplaceReady(session, session.runStamp);
  const preview = session.receipt ? replacePreviewOf(session.receipt) : null;

  /** 单个替换：前端现算（先验证〔位置文本整段命中〕再落笔——对不上照实跳过）。 */
  const replaceOneHit = async (file: string, h: SearchHitDto) => {
    const re = buildJsRe(session.query, session.opts);
    if (!re) { onPatch({ replaceNote: t('正则表达式写错了——没法按它替换。') }); return; }
    onPatch({ replaceBusy: true, replaceNote: null });
    try {
      const before = (await bridgeReadAnyText(file)).content;
      const out = replaceOne(before, h.line, h.col, h.len, session.replaceText, re);
      if (out === null) {
        // R500（wb37§2.1）：验证失败先归因——词边界两引擎差异（wholeWord：JS \b ASCII／Rust
        // \b Unicode）那颗指路「全部替换」；真对不上（原样也验不出＝扫描后动过）才说「跳过」。
        const boundaryMiss = isBoundaryEngineMiss(before, h.line, h.col, h.len, session.opts, session.query);
        onPatch({ replaceBusy: false, replaceNote: boundaryMiss
          ? t('{file}:{line} 那颗是词边界引擎差异（JS 与 Rust 对词边界的定义不同）——请用「全部替换」。', { file, line: h.line })
          : t('{file}:{line} 那颗内容与命中对不上（扫描后动过）——跳过。', { file, line: h.line }) });
        return;
      }
      await bridgeWriteTextFile(file, out, true);
      pushReplaceUndo({ kind: 'local', query: session.query, replacement: session.replaceText, at: Date.now(), entries: [{ path: file, before, after: out }] });
      run(session.query, session.opts);   // 换完重搜（结果照实刷新——剩几颗是几颗，⛔ 本地改账装新鲜）
      onPatch({ replaceBusy: false, replaceNote: t('已在 {file}:{line} 替换 1 处（可撤销）。', { file, line: h.line }) });
    } catch (e) {
      onPatch({ replaceBusy: false, replaceNote: t('替换没能落盘：{msg}', { msg: errorText(e) }) });
    }
  };

  /** 全部替换：宿主一枪 → 回包 batchId 进撤销账（R501——宿主撤销包管写前字节）→ 照实念回包 → 重搜。 */
  const replaceAll = async () => {
    const receipt = session.receipt;
    if (!receipt) return;
    onPatch({ replaceBusy: true, replaceNote: null });
    try {
      const r = await bridgeReplaceInProject(session.query, session.replaceText, {
        ...session.opts, include: parseGlobs(session.include), exclude: parseGlobs(session.exclude),
      });
      // R501（wb37 §1 修法 2）：只记批次引用——写前正文在宿主撤销包（.vv/undo-batch/<id>，
      // 原子落盘、⛔ 受快照 KEEP 剪枝）；⛔ 再逐档预读建快照（O(N) 预读＋展示列帽漏罩——
      // R497 那版只是把病情上屏，病根本在这摘）。
      pushReplaceUndo({ kind: 'host', query: session.query, replacement: session.replaceText, at: Date.now(), batchId: r.batchId });
      // R521（G1）：宿主把「替换半途单档写炸」折进 Ok 信封（truncatedReason:"error"＋failedFile/
      // failedReason＋batchId 照递）——这里照信封说话：点名炸的那颗，撤销照挂（batchId 在信封里），
      // 照旧重搜（陈旧清单⛔ 继续可点单换）。⛔ 只把错误串当失败：已换的 N-1 档是真换了。
      onPatch({
        replaceBusy: false,
        replaceNote: r.truncatedReason === 'error'
          ? t('替换在 {file} 上失败：{reason}——已换 {m} 个文件 {n} 处（可撤销）。', { file: r.failedFile ?? '', reason: r.failedReason ?? '', m: r.filesChanged, n: r.replacements })
          : r.filesChanged > 0
            ? t('已在 {m} 个文件替换 {n} 处（可撤销）。', { m: r.filesChanged, n: r.replacements })
            : t('已在 {m} 个文件替换 {n} 处。', { m: r.filesChanged, n: r.replacements }),
      });
      run(session.query, session.opts);
    } catch (e) {
      onPatch({ replaceBusy: false, replaceNote: t('替换没能落盘：{msg}', { msg: errorText(e) }) });
    }
  };

  const undoReplace = async () => {
    await undoLastReplace();
    run(session.query, session.opts);   // 盖回后重搜（账照实回到替换前）
  };

  return (
    <div className="ide-search" data-workbench-search>
      <div className="ide-search-box">
        {/* B69：替换区开合 chevron（VS Code 搜索框左缘同款——⛔ 恒占两行的空间浪费）。 */}
        <button type="button" className="ide-search-toggle" data-workbench-search-replace-toggle
          title={session.replaceOpen ? t('收起替换') : t('展开替换')} aria-label={session.replaceOpen ? t('收起替换') : t('展开替换')}
          aria-expanded={session.replaceOpen}
          aria-controls={session.replaceOpen ? 'vv-search-replace' : undefined}
          onClick={() => onPatch({ replaceOpen: !session.replaceOpen })}>
          <span className={'codicon ' + (session.replaceOpen ? 'codicon-chevron-down' : 'codicon-chevron-right')} aria-hidden="true" />
        </button>
        <input
          ref={inputRef}
          className="ide-search-input"
          data-workbench-search-input
          aria-label={t('在文件中查找')}
          placeholder={t('在文件中查找')}
          value={session.query}
          onChange={(e) => onPatch({ query: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) run(session.query, session.opts); }}
        />
        {session.query !== '' && (
          <button type="button" className="ide-search-toggle" data-workbench-search-clear
            title={t('清空搜索')} aria-label={t('清空搜索')} onClick={clearQuery}>
            <span className="codicon codicon-close" aria-hidden="true" /></button>
        )}
        <div className="ide-search-toggles">
          <button type="button" className={'ide-search-toggle' + (session.opts.caseSensitive ? ' ide-search-toggle-on' : '')}
            title={t('区分大小写')} aria-label={t('区分大小写')} aria-pressed={session.opts.caseSensitive} data-workbench-search-case onClick={() => toggle('caseSensitive')}>
            <span className="codicon codicon-case-sensitive" aria-hidden="true" /></button>
          <button type="button" className={'ide-search-toggle' + (session.opts.regex ? ' ide-search-toggle-on' : '')}
            title={t('正则表达式')} aria-label={t('正则表达式')} aria-pressed={session.opts.regex} data-workbench-search-regex onClick={() => toggle('regex')}>
            <span className="codicon codicon-regex" aria-hidden="true" /></button>
          <button type="button" className={'ide-search-toggle' + (session.opts.wholeWord ? ' ide-search-toggle-on' : '')}
            title={t('全词匹配')} aria-label={t('全词匹配')} aria-pressed={session.opts.wholeWord} data-workbench-search-word onClick={() => toggle('wholeWord')}>
            <span className="codicon codicon-whole-word" aria-hidden="true" /></button>
        </div>
      </div>
      {session.replaceOpen && (
        <div className="ide-search-box" id="vv-search-replace" data-workbench-search-replace-box>
          <input
            className="ide-search-input"
            data-workbench-search-replace-input
            aria-label={t('替换为')}
            placeholder={t('替换为')}
            value={session.replaceText}
            onChange={(e) => onPatch({ replaceText: e.target.value })}
          />
          <div className="ide-search-toggles">
            <button type="button" className="ide-search-toggle" data-workbench-search-replace-all
              title={t('全部替换')} aria-label={t('全部替换')}
              aria-disabled={!ready || session.replaceBusy || preview === null || preview.spots === 0 || undefined}
              onClick={() => {
                if (ready && !session.replaceBusy && preview !== null && preview.spots > 0) void replaceAll();
              }}>
              <span className="codicon codicon-replace-all" aria-hidden="true" /></button>
          </div>
        </div>
      )}
      {/* B69：include/exclude（逗号分隔 globs——宿主本就收〔桥原未递〕；Enter＝重跑）。 */}
      <div className="ide-search-globs">
        <input
          className="ide-search-input"
          data-workbench-search-include
          aria-label={t('包含的文件（glob，逗号分隔）')}
          title={t('包含的文件（glob，逗号分隔）')}
          placeholder={t('包含的文件')}
          value={session.include}
          onChange={(e) => onPatch({ include: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !imeComposing(e.nativeEvent) && session.query.trim() && session.receipt) run(session.query, session.opts); }}
        />
        <input
          className="ide-search-input"
          data-workbench-search-exclude
          aria-label={t('排除的文件（glob，逗号分隔）')}
          title={t('排除的文件（glob，逗号分隔）')}
          placeholder={t('排除的文件')}
          value={session.exclude}
          onChange={(e) => onPatch({ exclude: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter' && !imeComposing(e.nativeEvent) && session.query.trim() && session.receipt) run(session.query, session.opts); }}
        />
      </div>
      {!session.query.trim() && !session.receipt && !session.busy && (
        <p className="ide-search-note" data-workbench-search-hint>{t('输入关键词后回车，在工程里搜。')}</p>
      )}
      {session.busy && (
        <div className="ide-search-note" style={{ display: 'flex', alignItems: 'center' }}>
          <span role="status" aria-live="polite">{t('搜索中…')}</span>
          <button type="button" data-workbench-search-abandon className="ide-search-toggle" style={{ marginLeft: 8 }}
            title={t('放弃这次搜索（宿主那枪跑完后结果丢弃，不上屏）')} aria-label={t('放弃搜索')}
            onClick={abandon}>{t('放弃')}</button>
        </div>
      )}
      {session.error && (
        <IdeError error={session.error} context="explorer" title={t('搜索没能跑起来')} compact data-workbench-search-error="" />
      )}
      {/* E12（19 号档·fs 事件链批）：外部改盘后旧回包是旧盘面的照片——点击跳陈旧行号/死档
          还挂清单。⛔ 偷偷清结果（用户的工作上下文照留）：抬旗照实说＋一键重搜（VS Code
          live-update 的诚实简化形）。替换两路本就有守卫（单个＝落笔前内容验证；全部＝宿主
          重扫），不用禁。 */}
      {session.receipt && session.stale && !session.busy && (
        <p className="ide-search-note" data-workbench-search-stale>
          {t('工程文件已变动——结果可能过期。')}
          <button type="button" className="ide-search-toggle" style={{ marginLeft: 8 }}
            data-workbench-search-stale-refresh
            title={t('重新搜索')} aria-label={t('重新搜索')}
            onClick={() => run(session.query, session.opts)}>{t('重新搜索')}</button>
        </p>
      )}
      {session.replaceNote && (
        <p className="ide-search-note" data-workbench-replace-note role="status" aria-live="polite">{session.replaceNote}</p>
      )}
      {!session.busy && !session.error && session.receipt && (
        <>
          <p className="ide-search-note" data-workbench-search-summary role="status" aria-live="polite">
            {session.receipt.matchCount === 0
              ? t('工程里没有命中。')
              : t('{n} 处命中 · {m} 个文件', { n: session.receipt.matchCount, m: session.receipt.results.length })}
          </p>
          {trunc === 'match' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated role="status">{t('命中太多——这次只显示前 {n} 处。', { n: session.receipt.matchCount })}</p>
          )}
          {trunc === 'file' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated role="status">{t('含命中的文件太多——这次只显示前 {n} 个文件。', { n: session.receipt.results.length })}</p>
          )}
          {trunc === 'scan' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated role="status">{t('工程太大——只查了前 {n} 个文件就停了。', { n: session.receipt.scannedFiles })}</p>
          )}
          {trunc === 'bytes' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated role="status">{t('工程太大——读取量到上限，只查了 {n} 个文件。', { n: session.receipt.scannedFiles })}</p>
          )}
          {/* B69：替换预览（替换区开着＋有回包才画；闸错位＝禁用并照实说）。 */}
          {session.replaceOpen && preview && preview.spots > 0 && (
            <div className="ide-search-replace-preview" data-workbench-replace-preview>
              {ready ? (
                <>
                  <span>{t('将替换 {n} 处，涉及 {m} 个文件', { n: preview.spots, m: preview.files })}</span>
                  {preview.capped && (
                    <span className="ide-sec-truncated" data-workbench-replace-capped>
                      {t('（命中被截断——替换作用于全部 {n} 处，不止列出的这些）', { n: preview.spots })}
                    </span>
                  )}
                  <span className="ide-search-preview-gap" />
                  <button type="button" className="ide-search-toggle" data-workbench-replace-all2
                    aria-disabled={session.replaceBusy || undefined}
                    onClick={() => { if (!session.replaceBusy) void replaceAll(); }}>
                    {session.replaceBusy ? t('替换中…') : t('全部替换')}
                  </button>
                  {hasReplaceUndo() && (
                    <button type="button" className="ide-search-toggle" data-workbench-replace-undo
                      aria-disabled={session.replaceBusy || undefined}
                      onClick={() => { if (!session.replaceBusy) void undoReplace(); }}>
                      {t('撤销')}
                    </button>
                  )}
                </>
              ) : (
                <span data-workbench-replace-stale>{t('查询或开关已改——先重新搜索，再按它替换。')}</span>
              )}
            </div>
          )}
          {/* R906：命中清单是文件分组＋可聚焦按钮，⛔ 套 listbox/option——文件头的折叠钮与
              替换钮都是原生 button，混进 listbox 会被读屏判成非法子项（axe critical）。
              roving tabindex 仍只留一个 Tab 停靠点，aria-current 报当前命中。 */}
          <div
            role="group"
            aria-label={t('搜索结果')}
            aria-busy={session.busy}
            data-workbench-search-list
            onKeyDown={onListKey}
          >
          {rows.map((g) => {
            const fileCollapsed = collapsed.has(g.file);
            return (
              <div key={g.file} className="ide-search-file" role="group" aria-label={g.file} data-workbench-search-file={g.file}>
                <div className="ide-search-file-head">
                  <button type="button" className="ide-search-file-fold" data-workbench-search-fold
                    aria-expanded={!fileCollapsed} aria-controls={fileCollapsed ? undefined : `ide-search-file-hits-${encodeURIComponent(g.file)}`} aria-label={fileCollapsed ? t('展开 {file}', { file: g.file }) : t('折叠 {file}', { file: g.file })}
                    onClick={() => toggleFile(g.file)}>
                    <span className={'codicon ' + (fileCollapsed ? 'codicon-chevron-right' : 'codicon-chevron-down')} aria-hidden="true" />
                  </button>
                  <span className="codicon codicon-file-code" aria-hidden="true" />
                  <span className="ide-search-file-name" title={g.file}>{searchFileFace(g.file)}</span>
                  <span className="ide-search-file-count">{t('{n} 处 · {m} 行', { n: g.hits.length, m: g.lineCount })}</span>
                </div>
                {!fileCollapsed && (
                  <div id={`ide-search-file-hits-${encodeURIComponent(g.file)}`}>
                  {g.hits.map((h, i) => {
                  const flat = visibleHits.find((v) => v.file === g.file && v.h === h);
                  const optIndex = flat ? flat.i : -1;
                  return (
                  <div key={`${h.line}:${h.col}:${i}`} className="ide-search-hit-row">
                    <button
                      type="button"
                      id={`ide-search-opt-${optIndex}`}
                      aria-current={optIndex === hitCur ? 'true' : undefined}
                      tabIndex={optIndex === (hitCur >= 0 ? hitCur : 0) ? 0 : -1}
                      className="ide-search-hit"
                      data-workbench-search-hit={`${g.file}:${h.line}:${h.col}`}
                      onClick={() => { setHitCursor(optIndex); onOpenHit(g.file, h.line, h.col); }}
                      title={searchHitTooltip(h, t('第 {n} 行，第 {c} 列', { n: h.line, c: h.col }))}>
                      <span className="ide-search-lineno">{h.line}</span>
                      <span className="ide-search-text">
                        {splitHitText(h).map((seg, j) => (seg.mark ? <mark key={j}>{seg.text}</mark> : <span key={j}>{seg.text}</span>))}
                        {h.textTruncated && <span className="ide-search-cut">⋯</span>}
                      </span>
                    </button>
                    {session.replaceOpen && ready && (
                      <button type="button" className="ide-search-toggle" data-workbench-replace-one
                        title={t('替换这一处')} aria-label={t('替换这一处')}
                        aria-disabled={session.replaceBusy || undefined}
                        onClick={() => { if (!session.replaceBusy) void replaceOneHit(g.file, h); }}>
                        <span className="codicon codicon-replace" aria-hidden="true" /></button>
                    )}
                  </div>
                  );
                })}
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </>
      )}
    </div>
  );
}
