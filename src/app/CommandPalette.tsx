/**
 * R381／#202：命令面板＋文件快开（VS Code 招牌件）——cmdk 1.1（Radix 系，账本 R359 预定的库）。
 *
 * 为什么有这颗文件：command center 自 R359 起是死的 div（title 自认「P1 接入 cmdk 后可用」）——
 * 用户北极星＝「仿制 VS Code 装上扩展后的效果」，命令面板是 VS Code 的招牌交互，⛔ 再死一版。
 *
 * 双模（VS Code 同款语义）：
 *   · commands 模（Ctrl+Shift+P）＝**只列真命令**（每颗 run 都接既有通道——⛔ 假菜单项，R359 在册教训）；
 *   · files 模（Ctrl+P）＝真实文件树快开（批次②：数据源＝quickOpen 走树清单，走 ideBus 既有档，零新通道）。
 * Esc 关闭、上下导航由 cmdk 自带（⛔ 手搓键盘状态机）。
 *
 * 批次②改判（过滤/排序从 cmdk 缺省收回自家）：cmdk 缺省 filter 是子串打分、且每拍对**全部挂载项**
 * 重扫——与自家 fuzzyScore/MRU 无涉，大清单还⛔ 全量塞 DOM。现在：`shouldFilter={false}`＋受控
 * Input＋防抖（QUICKOPEN_DEBOUNCE_MS）＋`rankQuickOpenItems`（模糊+MRU+渲染预算 300）——
 * 每敲一键只重排已缓存清单的分数（⛔ 全量重扫 DOM/⛔ 重走树）。
 * ⚠ 渲染预算的实话（hunt-命令面板 C2 修正）：单一路挂载 ≤300；**unified 混排路是文件/命令/符号
 * 三类各 ≤300 后拼接（≤3×帽）**——旧注释「挂载恒 ≤ 预算帽」在混排路是假话。截断的诚实
 * （C3）：渲染帽裁掉的部分在列表脚报「只显示前 N（共 M）」（truncationNote——走树帽报了、
 * 渲染帽同尺报，⛔ 静默裁掉冒充没有更多）。
 * isChecked 上脸（勾态＝codicon-check，TitleBar 菜单同款手法——⛔ toggle 命令在面板里哑装不知道）。
 */
import { Command } from 'cmdk';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n';
import { QUICKOPEN_DEBOUNCE_MS, QUICKOPEN_RENDER_CAP, rankQuickOpenItemsDetailed, parseLineQuery, parseSymbolQuery, parseWorkspaceSymbolQuery, parseCommandQuery, pagedIndex } from './quickOpen';
// B39：「:行号」手势的两条落锤链（跳行＝B1 台账臂；文件落行＝壳经 prop 下行——⛔ 面板自己开格）。
import { revealInFocus, currentFocusDocument, focusActiveEditor } from './workbenchFocus';
// B53：「@符号」手势的清单源（版本键 memo——⛔ 面板里再写正则）。
import { outlineRowsMemo } from './outline';
// B54：「#工程符号」手势的索引行形（构建/台账住 projectSymbols——⛔ 面板里扫盘）。
import type { ProjectSymbol } from './projectSymbols';
import { showNotice } from './notice';
import { claimEsc, releaseEsc } from './keyboardGuards';   // R531·U13：Esc 台账（palette 开期报到）
import { toAriaShortcut } from './commands/keybindings';

/** R667d（c26）：落锤后的焦点补位窗——「导航进编辑器」项的焦点交还。
 *
 * 现场（CDP 实拍）：快开开新档时，Radix 关单补焦落在 body、dockview 随后把焦点发给新 tab
 * （role=treeitem），Monaco 的输入格从没拿到焦点——用户接着敲字一字不进。
 * 单拍补焦赢不了：新格要等 Monaco 挂载注册后才存在，且 tab 抢焦可能晚于 100ms。
 * 形＝**有界补位**（≤2s，50ms 一拍，只补「丢了」的态：body/documentElement/dockview tab），
 * 冷启首档实拍：tab 抢焦 324ms→编辑器落定 910ms（Monaco 首挂慢）＝窗口须盖住这段；
 * ⛔ 无条件抢焦——用户已点进别的输入框（AI 面板/搜索框）＝不在补位判据内，一律不动。 */
function repairFocusAfterNav(): void {
  const end = performance.now() + 2000;
  const tick = (): void => {
    const a = document.activeElement as HTMLElement | null;
    const lost = !a || a === document.body || a === document.documentElement
      || a.getAttribute('role') === 'treeitem' || a.getAttribute('role') === 'tab'
      || a.classList.contains('dv-tab');
    if (lost) focusActiveEditor();
    if (performance.now() < end) window.setTimeout(tick, 50);
  };
  window.setTimeout(tick, 0);
}
/** 一颗可执行项：run 必须接既有真通道（⛔ 假动作）；keybinding 只作展示（真拦截在 IdeShell 全局键表）。 */
export interface PaletteItem {
  id: string;
  group: string;
  title: string;
  keybinding?: string;
  /** toggle 类命令的勾态（registry.isChecked 投影——palette 呈现的真数据）。 */
  checked?: boolean;
  /** 状态行（进度／提示）：画在清单里但⛔ 可落锤——cmdk `disabled` ＋自家选中名单都跳过它。 */
  disabled?: boolean;
  /** MRU 权重（数据源侧烘好；rank 与 fuzzyScore 同池——见 quickOpen.ts）。 */
  weight?: number;
  /** R667d（c26）：落锤后把焦点交还活动编辑器（VS Code 快开开档同款）。
   *  只给「导航进编辑器」的项挂——命令项的焦点归各自的执行臂（⛔ 一律抢焦）。 */
  focusEditorAfter?: boolean;
  run: () => void;
}

export type PaletteMode = 'commands' | 'files';

/** 按分组聚合（cmdk 的 Group 要同名聚一颗；组序＝首现序——VS Code 的分组排序观感）。
 *  R421 测试面：从组件体提出成模块级纯函数（行为逐字不变），单测⛔ 起 DOM/cmdk 也能钉分组语义。 */
export function groupPaletteItems(items: PaletteItem[]): Array<{ name: string; items: PaletteItem[] }> {
  const groups: Array<{ name: string; items: PaletteItem[] }> = [];
  for (const item of items) {
    const g = groups.find((x) => x.name === item.group);
    if (g) g.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups;
}

/** 渲染帽截断的诚实注（hunt-命令面板 C3——自家「⛔ 把没盘完演成没有更多」纪律：走树帽报了、
 *  渲染帽同尺报；R421 同款「从组件体提出成模块级纯函数」）。sections＝当前展示路各类的
 *  {label, shown, total}；任一 total>shown 才组句（label 空串＝不带标签的单段路），否则 null。
 *  多段组句里的「前 {cap}」用渲染帽常量本身（各段帽相同——截断段的 shown 恒等于帽）。 */
export function truncationNote(sections: Array<{ label: string; shown: number; total: number }>): string | null {
  const cut = sections.filter((s) => s.total > s.shown);
  if (cut.length === 0) return null;
  if (cut.length === 1) {
    const s = cut[0]!;
    return s.label
      ? t('清单很长——{label}只显示前 {shown} 颗（共 {total}）', { label: s.label, shown: s.shown, total: s.total })
      : t('清单很长——只显示前 {shown} 颗（共 {total}）', { shown: s.shown, total: s.total });
  }
  const detail = cut.map((s) => `${s.label}共 ${s.total}`).join('、');
  return t('清单很长——各类只显示前 {cap} 颗（{detail}）', { cap: QUICKOPEN_RENDER_CAP, detail });
}

export default function CommandPalette(props: {
  open: boolean;
  mode: PaletteMode;
  commands: PaletteItem[];
  files: PaletteItem[];
  /** 截断/盘点中的诚实话（数据源侧按 truncatedReason 组句——⛔ 面板装完整）。 */
  notice?: string;
  /** B39：「名:行」手势的落锤臂（IdeShell 下行——recordMru＋jumpToHit 同一条链；
   *  缺席＝手势关闭（退回常轨模糊，⛔ 摆能点的假项）。 */
  onOpenFileLine?: (rel: string, line: number, column?: number) => void;
  /** B54：「#工程符号」手势的索引臂（IdeShell 下行——B25 ensureSymbolIndex 链同一颗；
   *  缺席＝手势关闭〔退回常轨，B39 同款纪律〕）。 */
  loadWorkspaceSymbols?: () => Promise<readonly ProjectSymbol[]>;
  /** 选中落锤的收口（⛔ 焦点归还——执行臂自己管焦点）。 */
  onClose: () => void;
  /** R667d（c26）：**掀走**（Esc／点外）收口——壳侧在此把焦点还给开单前的主人
   *  （Radix 关闭自动补焦在「原主已卸载」时落到 body＝键盘从此打空；本臂是那条缺口的正门）。 */
  onDismiss?: () => void;
}) {
  // 受控查询＋防抖落定值：敲键只动 query，rank 吃 settled（每 120ms 才真重排一次）。
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    if (!props.open) { setQuery(''); setSettled(''); return; }
    const h = setTimeout(() => setSettled(query), QUICKOPEN_DEBOUNCE_MS);
    return () => clearTimeout(h);
  }, [query, props.open]);
  // R531·U13（16 号档 P3）：Esc 在场报到——palette 开着的期间「有 Esc 消费者在场」要在账上
  //  （zen 双击计票的让路面＝keyboardGuards 台账）。⛔ 挂自己 Esc 监听：cmdk 自带收框，双监听＝
  //  双关；也 ⛔ 守卫 escBelongsTo：Radix modal 挡外点 ⇒ palette 之上不可能再开后开者，
  //  模态序保证 palette 恒最后报到，自带收框已是正确行为。
  useEffect(() => {
    if (!props.open) return;
    claimEsc('ide-command-palette');
    return () => releaseEsc('ide-command-palette');
  }, [props.open]);
  const items = props.mode === 'files' ? props.files : props.commands;
  const rankedD = rankQuickOpenItemsDetailed(items, settled, QUICKOPEN_RENDER_CAP);
  const ranked = rankedD.items;
  // B39：「:行号」手势（VS Code Ctrl+P 的 Go to Line 面——files 模专属；判定算子住 quickOpen.ts）。
  //  ':42'＝当前文件跳行（合成单项）；'名:42'＝文件快开落行（模糊吃名段，落锤走 prop 臂带行号）。
  const lineQuery = props.mode === 'files' ? parseLineQuery(settled) : null;
  // C3：fileLine 分支的截断真数（合成单颗路〔line〕没有清单可截——只有 fileLine 要报）
  const lineRankD = lineQuery && lineQuery.kind === 'fileLine'
    ? rankQuickOpenItemsDetailed(props.files, lineQuery.query, QUICKOPEN_RENDER_CAP)
    : null;
  const lineItems: PaletteItem[] | null = !lineQuery ? null
    : lineQuery.kind === 'line'
      ? [{
          id: `goto-line:${lineQuery.line}:${lineQuery.column ?? 1}`,
          group: t('转到行'),
          title: lineQuery.column !== undefined
            ? t('转到第 {line} 行第 {column} 列', { line: lineQuery.line, column: lineQuery.column })
            : t('转到第 {line} 行', { line: lineQuery.line }),
          focusEditorAfter: true,
          run: () => {
            // 落锤＝B1 台账臂（⛔ 第二套跳行）；无活动源码格＝照实说（gotoLine 同族措辞键）。
            if (!revealInFocus(lineQuery.line, lineQuery.column)) {
              showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' });
            }
          },
        }]
      : props.onOpenFileLine && lineRankD
        ? lineRankD.items.map((it) => ({
            ...it,
            title: `${it.title}:${lineQuery.line}`,   // 脸上说破落点（⛔ 静默落行用户没数）
            focusEditorAfter: true,
            run: () => { props.onOpenFileLine!(it.title, lineQuery.line, lineQuery.column); },
          }))
        : null;
  // B53：「@符号」手势（VS Code Ctrl+P 的 Go to Symbol in Editor 面——files 模专属；
  //  与 ':行号' 首字符互斥）。清单源＝当前格大纲（版本键 memo——⛔ 面板里再写解析）；
  //  无活动格/非 Verilog＝空清单吃诚实空脸（⛔ 摆假项）。行号挂 title 尾巴＝落点说破（B39 同款）。
  const symbolQuery = props.mode === 'files' ? parseSymbolQuery(settled) : null;
  const symbolRankD = symbolQuery ? (() => {
    const doc = currentFocusDocument();
    if (!doc) return { items: [] as PaletteItem[], total: 0 };
    const rows = outlineRowsMemo(doc.path, doc.version, doc.text);
    const all: PaletteItem[] = rows.map((s) => ({
      id: `goto-symbol:${s.line}:${s.name}`,
      group: t('当前文件符号'),
      title: `${s.name}:${s.line}`,
      focusEditorAfter: true,
      run: () => {
        // 落锤＝B1 台账臂同一颗（⛔ 第二套跳行）；臂不在＝照实说（B39 同款措辞键）。
        if (!revealInFocus(s.line)) {
          showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' });
        }
      },
    }));
    return rankQuickOpenItemsDetailed(all, symbolQuery.query, QUICKOPEN_RENDER_CAP);
  })() : null;
  const symbolItems: PaletteItem[] | null = !symbolQuery ? null : symbolRankD!.items;
  // B54：「#工程符号」手势（VS Code Ctrl+P 的 Go to Symbol in Workspace 面＝Ctrl+T 同族）。
  //  索引异步——手势激活才拉臂（⛔ 面板一挂就全量扫盘）；拉取中摆**状态行**（⛔ 空脸谎称
  //  「没有匹配」〔B23 诚实纪律同族〕）；落锤＝onOpenFileLine 臂（recordMru＋jumpToHit 同一条链）。
  const wsQuery = props.mode === 'files' ? parseWorkspaceSymbolQuery(settled) : null;
  const wsActive = wsQuery !== null && !!props.loadWorkspaceSymbols && !!props.onOpenFileLine;
  const [wsIdx, setWsIdx] = useState<readonly ProjectSymbol[] | null>(null);
  useEffect(() => {
    if (!wsActive) { setWsIdx(null); return; }
    let live = true;
    void props.loadWorkspaceSymbols!().then((idx) => { if (live) setWsIdx(idx); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wsActive 是手势开关真源（query 字变⛔ 重拉索引）
  }, [wsActive]);
  const wsRankD = !wsQuery ? null
    : !wsActive ? null   // 臂缺席＝手势关闭（退回常轨——B39 prop 缺席同款纪律）
    : wsIdx === null
      ? null
      : rankQuickOpenItemsDetailed(wsIdx.map((s): PaletteItem => ({
          id: `goto-wsymbol:${s.path}:${s.line}:${s.name}`,
          group: t('工程符号'),
          title: `${s.name} — ${s.path}:${s.line}`,   // 名＋出处＝多份同名自己分得清（B34 同款说破）
          focusEditorAfter: true,
          run: () => { props.onOpenFileLine!(s.path, s.line); },
        })), wsQuery.query, QUICKOPEN_RENDER_CAP);
  const wsItems: PaletteItem[] | null = !wsQuery ? null
    : !wsActive ? null
    : wsIdx === null
      ? [{ id: 'goto-wsymbol:loading', group: t('工程符号'), title: t('正在盘点工程符号…'), disabled: true, run: () => { /* 状态行——⛔ 假动作（disabled＝Enter／点击／↑↓ 三面都不落它） */ } }]
      : wsRankD!.items;
  // B78：「>命令」手势（files 模专属——与 commands 模同一数据源〔props.commands〕；
  //  '>' 光杆＝全列命令 MRU 序〔「最近使用的命令排前面」的落点〕）。首字符与 '@'/'#'/':' 互斥。
  const cmdQuery = props.mode === 'files' ? parseCommandQuery(settled) : null;
  const cmdRankD = !cmdQuery ? null : rankQuickOpenItemsDetailed(props.commands, cmdQuery.query, QUICKOPEN_RENDER_CAP);
  const cmdItems: PaletteItem[] | null = !cmdQuery ? null : cmdRankD!.items;
  // B78：默认三类混排（父会话第四件——文件/命令/当前文件符号**分组**显示；组序＝文件→命令→符号，
  //  各类自吃 rankQuickOpenItems〔模糊+MRU 同池〕）。符号＝当前文件大纲（版本键 memo——cheap 真源；
  //  工程符号走 '#' 手势，不混在这里〔索引是异步活，默认路不开枪〕）。
  const unifiedFileD = props.mode === 'commands' ? null : rankQuickOpenItemsDetailed(props.files, settled, QUICKOPEN_RENDER_CAP);
  const unifiedCmdD = props.mode === 'commands' ? null : rankQuickOpenItemsDetailed(props.commands, settled, QUICKOPEN_RENDER_CAP);
  const unifiedSymbolD = props.mode === 'commands' ? null : (() => {
    const doc = currentFocusDocument();
    if (!doc) return { items: [] as PaletteItem[], total: 0 };
    const rows = outlineRowsMemo(doc.path, doc.version, doc.text);
    const all: PaletteItem[] = rows.map((s) => ({
      id: `goto-symbol:${s.line}:${s.name}`,
      group: t('当前文件符号'),
      title: `${s.name}:${s.line}`,
      focusEditorAfter: true,
      run: () => { if (!revealInFocus(s.line)) showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' }); },
    }));
    return rankQuickOpenItemsDetailed(all, settled, QUICKOPEN_RENDER_CAP);
  })();
  const unified: PaletteItem[] = props.mode === 'commands' ? ranked : [
    ...unifiedFileD!.items,
    ...unifiedCmdD!.items,
    ...unifiedSymbolD!.items,
  ];
  const groups = groupPaletteItems(wsItems ?? symbolItems ?? lineItems ?? cmdItems ?? unified);
  // R551·U16（卷八 §三）：shouldFilter={false}＝过滤由自家做，而 cmdk 换选中只在"同一族内"接得住——
  // 整族被键入挤出清单时，选中值悬在已卸载的那颗上，屏幕上＝敲完命令名按 Enter 什么都没发生（只有先
  // 按 ↓ 才成）。选中值收回自家受控：可见清单一换就把选中落到**首个可落锤行**（R552·U17＝disabled 的状态行
  // 不进名单），零行时置空（⛔ 让 Enter 抓一颗没有的），
  // 关窗即弃（⛔ 上一趟选的颗偷偷跟回下一趟——文件模与命令模共用同一份 state，跟得回来就成了第二副脸）。
  // 交回 cmdk 的"没选中"用空串收口：它的受控同步写的是 `if (value !== undefined)`，递 undefined＝"没说"＝旧值赖在店里。
  const [active, setActive] = useState<string | undefined>(undefined);
  const selectableIds = groups.flatMap((g) => g.items.filter((i) => !i.disabled).map((i) => i.id));
  const visibleKey = selectableIds.join('\u0002');
  useEffect(() => {
    if (!props.open) { if (active !== undefined) setActive(undefined); return; }
    if (active !== undefined && selectableIds.includes(active)) return;
    const next = selectableIds[0];
    if (next !== active) setActive(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps 吃 open＋visibleKey（＝"清单换了没"的真源）；带上 active 会把 ↓ 选中的那颗当场拽回首行
  }, [props.open, visibleKey]);
  // R667d（c26）：PageUp/PageDown 整屏翻页（VS Code 快开同款）。cmdk 只认 ↑↓/Home/End；
  //  翻页落点住 quickOpen.pagedIndex（首尾夹紧⛔ 绕回）；行数＝清单可视高÷首行实高（⛔ 写死 22px 与 CSS 各说各话）。
  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
    if (selectableIds.length === 0) return;
    e.preventDefault();
    const list = e.currentTarget.closest('.vv-palette')?.querySelector('[cmdk-list]');
    const rowEl = list?.querySelector('[cmdk-item]');
    const rowH = rowEl ? rowEl.getBoundingClientRect().height : 22;
    const rows = Math.max(1, Math.floor((list?.clientHeight ?? 340) / Math.max(1, rowH)));
    const cur = active ? selectableIds.indexOf(active) : -1;
    const next = pagedIndex(cur, selectableIds.length, rows, e.key === 'PageDown' ? 1 : -1);
    if (next < 0) return;
    const nextId = selectableIds[next];
    setActive(nextId);
    // cmdk 只在自家 ↑↓ 路径滚选中——受控 value 换颗它不滚（实测 scrollTop 不动＝选中跑到屏外）。
    window.requestAnimationFrame(() => {
      const el = [...document.querySelectorAll('[data-workbench-palette-item]')]
        .find((x) => x.getAttribute('data-workbench-palette-item') === nextId);
      el?.scrollIntoView({ block: 'nearest' });
    });
  };
  // C3：当前展示路的截断真数 → 诚实注（与 groups 同一颗 ?? 链选路——⛔ 两张嘴）。
  const truncNote = wsItems
    ? truncationNote(wsIdx === null ? [] : [{ label: t('工程符号'), shown: wsItems.length, total: wsRankD!.total }])
    : symbolItems
      ? truncationNote([{ label: t('当前文件符号'), shown: symbolItems.length, total: symbolRankD!.total }])
      : lineItems
        ? truncationNote(lineQuery && lineQuery.kind === 'fileLine' && lineRankD ? [{ label: t('文件'), shown: lineItems.length, total: lineRankD.total }] : [])
        : cmdItems
          ? truncationNote([{ label: t('命令'), shown: cmdItems.length, total: cmdRankD!.total }])
          : props.mode === 'commands'
            ? truncationNote([{ label: '', shown: ranked.length, total: rankedD.total }])
            : truncationNote([
                { label: t('文件'), shown: unifiedFileD!.items.length, total: unifiedFileD!.total },
                { label: t('命令'), shown: unifiedCmdD!.items.length, total: unifiedCmdD!.total },
                { label: t('当前文件符号'), shown: unifiedSymbolD!.items.length, total: unifiedSymbolD!.total },
              ]);
  return (
    <Command.Dialog
      open={props.open}
      onOpenChange={(open) => { if (!open) (props.onDismiss ?? props.onClose)(); }}
      label={props.mode === 'files' ? t('转到文件') : t('命令面板')}
      aria-labelledby="vv-palette-title"
      className="vv-palette"
      data-workbench-palette={props.mode}
      shouldFilter={false}
      value={active ?? ''}
      onValueChange={(v) => setActive(v || undefined)}
      loop
    >
      <main className="vv-palette-main">
      {/* R667pt：模态打开时背景 h1 随 #root inert 退出可访问树——对话框自带一级标题兜住页面级检查。 */}
      <h1 id="vv-palette-title" className="vv-sr-only">{props.mode === 'files' ? t('转到文件') : t('命令面板')}</h1>
      {/* 占位符随模换（files 模＝混排＋手势引导〔VS Code 同款：> 命令、@ 符号、# 工程符号、: 行号〕） */}
      <Command.Input value={query} onValueChange={setQuery} onKeyDown={onInputKeyDown} placeholder={props.mode === 'files' ? t('按名称转到文件…（> 命令 · @ 符号 · # 工程符号 · :行号）') : t('键入命令名…')} aria-label={t('搜索文件或命令')} autoFocus />
      <Command.List label={t('候选结果')}>
        {groups.length === 0
          ? (
            /* R667pu：空清单若只留 role=listbox＋role=presentation 的空态，axe aria-required-children
               （critical）——listbox 必须拥有 option/group。空结果改成一颗禁用的 option 状态行，
               读屏听到「没有匹配的项（不可用）」，视觉与旧空态同款。 */
            <Command.Item value="__vv-palette-empty" disabled className="vv-palette-empty-item">
              {t('没有匹配的项')}
            </Command.Item>
          )
          : groups.map((g) => (
            <Command.Group key={g.name} heading={g.name}>
              {g.items.map((item) => (
                <Command.Item
                  key={item.id}
                  value={item.id}
                  disabled={item.disabled}
                  onSelect={() => {
                    props.onClose(); item.run();
                    // R667d（c26）：导航进编辑器的项——关单后补交焦点（有界窗口，见 repairFocusAfterNav）。
                    if (item.focusEditorAfter) repairFocusAfterNav();
                  }}
                  data-workbench-palette-item={item.id}
                  aria-keyshortcuts={toAriaShortcut(item.keybinding)}
                  {...(item.checked ? { 'data-workbench-palette-checked': 'true' } : {})}
                >
                  {/* 勾态槽恒挂载（VS Code 菜单同款占位法——⛔ 勾不勾两行文字错位）。 */}
                  <span className={'vv-palette-check' + (item.checked ? ' codicon codicon-check' : '')} aria-hidden="true" />
                  <span className="vv-palette-title" title={item.title}>{item.title}</span>
                  {item.keybinding && <span className="vv-palette-kb">{item.keybinding}</span>}
                </Command.Item>
              ))}
            </Command.Group>
          ))}
      </Command.List>
      <div className="vv-palette-hint" data-workbench-palette-hint>{t('↑↓ 选择 · Enter 打开 · Esc 关闭')}</div>
      {/* C3：渲染帽截断注（自家「⛔ 静默截断冒充完整」纪律——与走树帽 notice 同尺两行各报各的） */}
      {truncNote && <div className="vv-palette-notice" data-workbench-palette-truncated role="status" aria-live="polite">{truncNote}</div>}
      {props.notice && <div className="vv-palette-notice" data-workbench-quickopen-notice role="status" aria-live="polite">{props.notice}</div>}
      </main>
    </Command.Dialog>
  );
}
