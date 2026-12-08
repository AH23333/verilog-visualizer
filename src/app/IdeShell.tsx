import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent as RKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as RPointerEvent } from 'react';
import { t } from '../i18n';
import { useLocale } from '../i18n/useLocale';   // R584：坞格内容挂在 dockview 自己的 React 树里＝吃不到入口根换档重渲染，谁翻新谁订阅
import { DockviewReact, DockviewApi, DockviewReadyEvent, IDockviewPanelProps, type IDockviewPanel, type AddPanelPositionOptions } from 'dockview-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { monacoWidgetInput, escUnclaimed, imeComposing } from './keyboardGuards';
import { dockviewMessages } from './dockviewMessages';   // R583：第三方 dockview 内置文案的覆盖口（关闭钮 aria-label＋开关/最大化播报）
import 'dockview-react/dist/styles/dockview.css';
import { useDragDropManager, useDrop } from 'react-dnd';
import { bridgeListDocs, bridgeListSources, bridgeReadSource, bridgeReadAnyText, bridgeWriteTextFile, bridgeCreateFile, bridgeOpenDoc, bridgeNewDoc, bridgeStatus, bridgeCheckConfigText, bridgeChildrenOf, bridgeClipboardReadText, bridgeInitProject, bridgeSaveAsText, desktopInvoke, desktopSetZoom, isDesktopShell, setSrcOverride, type DocsList, type ShellStatus, type SourcesList } from '../lib/host/desktop';
import { isReadonlyConfigDoc, isCheckableConfigDoc, notesToMarks } from '../lib/configMarks';   // R415→R416：四颗配置档的红线（判据在宿主，这里只管落点）
import { getVsCodeApiOrNull } from '../lib/host/vscodeHost';
import { checkForUpdates } from '../lib/updateCheck';
import CanvasApp from '../canvas/CanvasApp';
import CommandPalette, { type PaletteItem, type PaletteMode } from './CommandPalette';
import { requestCanvasCmd, type CanvasCmd } from './ideBus';   // R401／I4   // R381：命令面板＋文件快开（cmdk）
import { isVerilogPath, isSandboxPath, isDomainBridgePath } from '../../shared/verilogDomain';   // R388：读分流域界主人（shared 唯一一份）；解耦批：壳侧私有正则收编进主人；用户反馈③：isSandboxPath＝绑定钮可绑域（.djs 沙盒档也吃子部件绑定）
// 批次②：quick-open 文件域大脑（走树预算帽/MRU/rank 纯逻辑住 quickOpen.ts，本壳只接线）。
import {
  walkQuickOpenFiles, parseMru, touchMruList, mruWeight,
  QUICKOPEN_MRU_KEY, QUICKOPEN_FILE_CAP, QUICKOPEN_DIR_CAP, type QuickOpenScan,
  mapWithConcurrency, QUICKOPEN_CONCURRENCY,
} from './quickOpen';
import { integrityDirHit, SCAN_DEPTH } from '../../shared/projectScan';   // 深度帽与完整性入口（判据正本＝projectScan）
import DocApp from '../doc/DocApp';
import { requestIdeOpen, onIdeOpen } from './ideBus';
import { addHeadingIds, helpDocOf, tidyHelpHtml, type HelpDocId } from './helpDocs';
import { showNotice } from './notice';   // R422：命令没人接时的明确反馈（⛔ 无声失败）
import { errorText } from './errorText';
import IdeError from './IdeError';
import { statusCountsLabel } from './statusCounts';
import { openProjectWindow, openOutcomeText, registerRootSwapHooks, type OpenProjectOutcome } from './openWindowDecision';   // 批次⑭／§6-B：开工程走那颗共用决策；批次⑮：换根挂钩注册在本壳
// UI 拉齐批 B45：「打开最近的工程…」快选组装与 verbatim 剥离（⛔ 壳里再拼 basename——Home 同颗）。
import { recentPickItems, plainPath } from './openRecent';
import { useTransientNote } from '../hooks/useTransientNote';   // R424 批次①：行内 transient 唯一实现
import { closePanelsGuarded, confirmDirtyPanels, installCloseGuard, isCloseGuardDialogOpen, isDirtyPanel, saveAllDirty } from './closeGuard';   // R422：脏关闭确认守卫（批次④：在场标志供对账腿让路；批次⑮：换根前置脏守卫共用同一颗；B37：全部保存同一颗保存臂）
import { registerDocDirty, saveDocPanel } from './docDirty';   // UI-PENDING-61-2：壳内 .djs 文档格脏态/保存代理
// R423／#202 后半：外部改动冲突检测——判据＋总线住 externalChange.ts（纯逻辑可单测），
// 三选一摆框走 quickInput 服务的 showPick（showConfirm 两颗钮装不下三档）。
import { showPick, showConfirm, getActiveRequest, type QuickPickItem } from './quickInput/quickInputService';
import { fingerprint, decideExternalAction, shouldRunCheck, resolveConflictChoice, conflictPickOptions, notifyFsTick, onFsTick, requestSourceReload, onSourceReload, classifyDiskError, diskGoneMessage, type ConflictChoice, type DiskErrorKind } from './externalChange';
// 块⑤：工作台焦点台账（AIPanel 上下文注入的「当前文件/选区」真源——SourcePanel 建格注册、
// 活动格订阅记 id；台账本体住 workbenchFocus.ts，⛔ React state 第二颗）。
import { registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, clipSelectionText, notifyFocus, quickOutlineInFocus, runActionInFocus, focusActiveEditor, saveAsInFocus, saveInFocus, subscribeFocus, currentFocusDocument, updateAllEditorOptions, updateAllModelOptions, type EditorOptions } from './workbenchFocus';
// R441／#205：工作台上下文上行（「现场是什么」三面随 dockview 事件防抖推宿主——sys.ctxSnapshot
// 的 activeEditor/lastTextUri/visibleTabs 数据源；collect 现问⛔ 快照，reporter/防抖住 workbenchContextReport.ts）。
import { createWorkbenchReporter } from './workbenchContextReport';
// UI 拉齐批 B1：状态栏读数件簇（Ln/Col——本壳只摆位）＋转到行流程（命令与状态栏共用一颗）。
import { StatusCursor, StatusProblems, StatusLanguage, StatusTabSize, StatusEol, StatusEncoding, StatusBell } from './StatusBar';
import { BOM_CHAR, detectEncodingOf } from './fileEncoding';   // B73：BOM 判据唯一主人（⛔ 壳里再写 '\uFEFF' 第二份）
import { gotoLineInteractive } from './gotoLine';
// 用户反馈③（2026-11-16）：源码格「部件绑定」钮走 bindingMenu 的 openBindingPicker——与资源管理器
// 右键组/命令面板同一颗两级弹窗（实例清单→部件候选；⛔ 第二套绑定 UI）。
import { openBindingPicker } from './bindingMenu';
// B76：崩溃恢复——日记写/摘（脏格防抖）、恢复暂存（boot 摆上、装载即取）、alive 心跳（暴毙点名）。
import { writeJournalEntry, clearJournalEntry, takeRestore, journalRootOf, setJournalRoot, markAlive, heartbeat, clearAlive, nonSelfAliveSnapshot, unchangedSince, readJournal, planRestore, clearJournal, stageRestore, requestRestoreIntoOpen, onRestoreIntoOpen, keepJournalOnUnmount, peekForcedRecovery, clearForcedRecovery, HEARTBEAT_MS, STALE_MS } from './crashRecovery';
// B80：编辑器 viewState 持久记忆（光标/滚动/折叠——R423 那对 API 的持久版；纯逻辑住 viewStateMemory.ts）。
import { readViewState, writeViewState } from './viewStateMemory';
// R466（用户验收③）：帮助▸关于念的版本真值——根 package.json 唯一主人（versionSync 尺同源，⛔ 手抄一份再养一处漂移）。
import pkg from '../../package.json';
// B81：树展开记忆的清档臂（「折叠全部」＝用户明确全收——纯逻辑住 treeOpenMemory.ts）。
import { clearTreeOpenBooks } from './treeOpenMemory';
// B82：工作台开合态记忆（侧栏/底面板/节——纯逻辑住 chromeMemory.ts，⛔ 壳里再写档判据）。
import { readChromeMemory, writeChromeMemory } from './chromeMemory';
// R592／#30：窄窗下一行里各列的落位（外层侧栏按「宿主保底」封顶）——算式拆成纯函数住 sideColumnFit.ts
// （R587／R591 同纪律：先拆纯函数才钉得住表测；⛔ 把判据散在壳里）。
import { fitSideColumn, SIDE_ACTIVITYBAR_W, EDITOR_HOST_MIN } from './sideColumnFit';
import { fitAiDockWidth, aiDockMaxWidth, AI_DOCK_FLOOR_W, AI_PANEL_WIDTH } from './aiPanelFit';
// B77：设置族（editor.*/files.* 顶层键）——名册/读写/运行档/纯算子住 editorSettings.ts（⛔ 壳里再写判据）。
import { editorSettingsCurrent, setEditorSettingsCurrent, subscribeEditorSettings, readEditorSettings, guessIndentation, trailingWhitespaceLines } from './editorSettings';
// UI 拉齐批 B6a：大纲解析（B18 转到符号的 provider 数据源同一颗——⛔ 第二份正则）。
import { outlineRowsMemo, activeSymbolIndex } from './outline';
// UI 拉齐批 B18：大纲行 → Monaco 符号的映射算子（⛔ 壳里手写 range 拼装）。
import { symbolsFromOutline } from './symbols';
// UI 拉齐批 B2b/B2c：语言模式（按文件记覆盖）＋缩进宽度（全局缺省）——流程住 editorPrefs.ts，
// 建格/改名时的铺回也在那读档（⛔ 壳里再手写第二份覆盖真相）。
import { pickLanguageInteractive, readLangOverride, readTabSizePref, readInsertSpacesPref, pickIndentKindInteractive, pickTabSizeInteractive, pickEolInteractive, pickEncodingInteractive } from './editorPrefs';
// UI 拉齐批 B3：编辑器组分栏与组间移动——dockview API 编排住 editorGroups.ts（⛔ 壳里直接拼）。
import { splitActiveEditor, focusGroupByIndex, moveActivePanel, cycleInGroup, type SplitDirection, type MoveDirection } from './editorGroups';
// UI 拉齐批 B4：已关格栈（重开 Ctrl+Shift+T）＋激活历史台账（Alt+←/→）——两本纯壳账各住一颗。
import { pushClosed, popClosed, clearClosed, suspendClosed, listClosed, removeClosed, type ClosedPanelEntry } from './closedPanels';
import { aiThreadStorage } from './threadStore';   // R498-A：换根＝AI 线程清场（resetForRootSwap——cachedRoot 失效重解析＋根真变才抹档广播）
import { navRecord, navBack, navForward, clearNav } from './navHistory';
// UI 拉齐批 B7b：编辑器命令族（自动换行/缩略图/字体缩放）——流程住 editorActions.ts；
// 建格铺全局视觉档（字体缩放差＋缩略图档）也从那读（⛔ 壳里再写第二份档真源）。
// B13：族扩两颗（缩进参考线/黏着滚动）——同颗主人的档与 toggle。
import { toggleWordWrap, toggleMinimap, toggleIndentGuides, toggleStickyScroll, toggleBreadcrumbs, toggleRenderWhitespace, toggleColumnSelection, fontZoom, BASE_FONT_SIZE, readFontZoom, readMinimapPref, readIndentGuidesPref, readStickyScrollPref, readBreadcrumbsPref, readRenderWhitespacePref, readColumnSelectionPref, wordWrapState, minimapState, indentGuidesState, stickyScrollState, renderWhitespaceState, columnSelectionState } from './editorActions';   // R666y（c22）：五 state 读数臂随行
// UI 拉齐批 B8a：F6 焦点环——环序与执行住 focusRing.ts（⛔ 壳里手写选择器第二遍）。
import { focusNextPart } from './focusRing';
// UI 拉齐批 B8c：齿轮「管理」菜单（VS Code 活动栏 Manage 形）——菜单皮复用 ContextMenu（四处先例）。
import ContextMenu, { type ContextMenuItem } from '../components/ContextMenu';
// UI 拉齐批 B6a：侧栏「大纲」节（活动源码格的 Verilog 模块清单）——本体住 OutlineView.tsx。
import OutlineView from './OutlineView';
// UI 拉齐批 B6b：面包屑（VS Code breadcrumbs 形——源码格顶路径段条）——本体住 Breadcrumbs.tsx。
import Breadcrumbs from './Breadcrumbs';
// UI 拉齐批 B9：「键盘快捷键」只读面板（注册表第四处消费）——本体住 KeybindingsView.tsx。
import KeybindingsView from './KeybindingsView';
// UI 拉齐批 B10：Ctrl+Tab MRU 切换器——台账/循环算子住 mruSwitcher.ts，弹层皮住 MruOverlay.tsx
//  （⛔ MruSwitcher.tsx：与 mruSwitcher.ts 仅大小写之差＝TS1149 撞名）。
import { mruRecord, mruRemove, mruClear, beginCycle, cycleStep, cycleIndex, cycleList, commitCycle, cancelCycle } from './mruSwitcher';
import MruOverlay from './MruOverlay';
// UI 拉齐批 B11：禅模式（布局级收四区 chrome）——双 Esc 算子与档读写住 zenMode.ts。
import { isDoubleEsc, readZenPref, writeZenPref } from './zenMode';
// UI 拉齐批 B12：Explorer 自动 reveal 活动文件——格 → rel 纯算子住 explorerReveal.ts（树侧编排住 UnifiedTree）。
import { revealTargetOfPanel } from './explorerReveal';
// UI 拉齐批 B16：关闭命令族（关闭其他/右侧/全部）——组界定/快照/守卫收口住 closePanels.ts（TabMenu 同主人）。
import { othersOfGroup, rightOfGroup, allPanels, closePanelsWithGuard } from './closePanels';
// UI 拉齐批 B20：窗口缩放（webview 级 zoom——档位/夹紧/档读写/应用住 windowZoom.ts，⛔ React state 第二颗真源）。
import { stepZoom, readWindowZoom, writeWindowZoom, applyWindowZoom, registerZoomBackend } from './windowZoom';
// UI 拉齐批 B24：重载窗口的脏守卫算子（⛔ 壳里手写 if-confirm 链）。
import { reloadWindowGuarded } from './reloadWindow';
// UI 拉齐批 B25：工程符号索引（构建算子＋台账住 projectSymbols.ts——⛔ 壳里再扫一套）。
import { buildSymbolIndex, ensureSymbolIndex, invalidateSymbolIndex } from './projectSymbols';
// UI 拉齐批 B32：编辑器预览 tab（台账/换旧判定住 previewTabs.ts——⛔ 壳里养第二颗旗标）。
import { subscribePreview, isPreview, markPreview, pinPreview, clearPreview, planPreviewSwap, currentPreviewId } from './previewTabs';
// B58：同名 tab 目录消歧的算子与基名台账（⛔ 壳里再写分组/后缀逻辑）。
import { computeTabBases, setTabBases, tabBaseFor, subscribeTabBases, type TabPathEntry } from './tabLabels';
// UI 拉齐批 B33：转到定义的取词/查表算子（⛔ 壳里手写正则）。B34：悬停卡片内容算子同颗。B35：补全清单算子同颗。
import { wordAt, lookupDefinition, hoverMarkdownFor, completionItemsFor, findReferencesInText, isValidIdentifier } from './gotoDefinition';
// UI 拉齐批 B65：跨文件改名确认清单（采集/执行/撤销编排与台账住 renameCrossFile.ts——⛔ 壳里再写判据）。
import { collectCrossFileHits, openRenameReview, undoLastCrossFileRename } from './renameCrossFile';
import RenameReview from './RenameReview';
// UI 拉齐批 B66：Peek 浮层（会话/采集/跳卡住 peekView.ts——⛔ 壳里再写判据；脸住 PeekOverlay.tsx）。
import { openPeekAtCursor } from './peekView';
import PeekOverlay from './PeekOverlay';
// UI 拉齐批 B68：编辑器内「buffer ⇄ 磁盘版」对照（LCS 行差/装饰算子住 dirtyDiff.ts——⛔ 壳里再写第二份）。
import { lineDiff, decorationsFromDiff, DIFF_LINE_CAP } from './dirtyDiff';
// UI 拉齐批 B42：签名帮助的 ANSI 头解析/例化上下文/提示形算子（⛔ 壳里手写回扫）。
import { instContextBefore, portsOfModuleDecl, signatureShapeFor } from './signatureHelp';
// 批次 A1：命令注册表（palette/菜单/键位三处消费的唯一真源）＋ A2 设置入口。
// R466②：壳里挂 **SettingsWorkbench**（src/app/——VS Code Settings 编辑器形的改形壳：全幅居中
// ＋左分类导航让位逻辑）**包着**画布侧 SettingsPanel 整颗（children 组合——换代键/写回链/
// 活闸 testid 家族全住面板自身；⛔ 复制第二份设置真相）。
import { ensureCommandsRegistered, toPaletteItems, resolveKeybinding, runCommand, currentPlatform, commandAcceleratorLabel, type CommandContext } from './commands';
import SettingsWorkbench from './SettingsWorkbench';
// F12／U11：第九族那颗名册的 id 型（开壳预选族用它，⛔ 在这里手写字符串字面串＝两份族名）。
import type { SettingsGroupId } from '../canvas/settingsGroups';
import SettingsPanel from '../canvas/SettingsPanel';
// R417／W4 收尾：配置档告警的问题面板活账（每拍 marks 入账＋编辑器卸载收走；store 本体住 configProblems.ts）。
import { publishConfigProblems, clearConfigProblems } from './configProblems';
import { clearDraggingLeaves, getDraggingLeaves, isDocRel } from './dragOpen';
// B72：外部 OS 文件拖进编辑器区＝拷进工程并打开（判据/流程住 externalDrop.ts——⛔ 与资源管理器区各抄一份）。
import { copyOsFilesIntoProject, copyOutcomeLine, makeDropWriter } from './externalDrop';
// R387／#202：三栏①「资源管理器」本体（全量懒加载文件树——childrenOf 逐层取＋arborist 内建多选/拖拽；
// 缓存/失效链/右键信封都自含在那颗文件里，本壳只递开格分流与节开合主人）。
import UnifiedTree from './UnifiedTree';
import { resetExplorerClipboard } from './explorerClipboard';   // R666g（F1）：换根清 explorer 剪贴板（板账是根相对的——账本独立档，⑨a 薄壳纪律⛔ 直持 ExplorerOps）
// 批次 C1：侧栏「搜索」视图本体（输入框/三开关/分组结果/截断话都住 SearchView.tsx，
// 本壳只递会话态与跳转分流——ExplorerOps/UnifiedTree 同款「主人持触发」分工）。
import SearchView, { EMPTY_SEARCH_SESSION, type SearchSession } from './SearchView';
import TitleBar from './TitleBar';
import Home from './Home';
import { initProjectFailure } from './initProjectError';
// R376／#202：AI 面板本体（assistant-ui custom runtime 桥 agentHost 的 NDJSON 事件流——
// runtime 桥/事件翻译/审批状态行都住 AIPanel.tsx，本文件保持瘦）。
import AIPanel from './AIPanel';
// R382／#202：底面板本体（问题/输出两 tab——数据链/刷新三触发/分工 why 都在那颗文件头注）。
import BottomPanel, { type BottomPanelTab } from './BottomPanel';
// R385／#202：编辑器 tab 交互（中键关闭＋tab 右键菜单四项）——委托与菜单组装住 TabMenu.tsx，
// 本壳只递 dockview api＋.ide-editor-main 容器 ref（ExplorerOps 同款「主人持触发」分工）。
import TabMenu from './TabMenu';
// 批次 A-1：主题 token 管线单一真源（themeTokens.ts 同喂 CSS 变量层与 Monaco 双主题）。
// B74：三档（dark/light/hcDark＋system 跟随档）——Monaco 主题名解析/dataset→档 都走同一颗主人。
import { monacoThemeData, monacoThemeForDataset, type ThemeId } from './themeTokens';

/**
 * R362／#202：桌面壳 IDE 框架主人（推翻重做刀）——app.html 直启这一颗，双态路由死。
 * 六区照 VS Code（Dark Modern 为正本・Light Modern 可切）：
 *   标题栏 35px（TitleBar・decorations off 自绘）＋活动栏 48px（真功能钮：资源管理器/AI 面板/主题）
 *   ＋侧边栏 300px 可拖 170–480（源码/文档两节・react-arborist 真数据树）＋dockview 编辑区
 *   （首格＝欢迎 tab〔Home〕・源码格——R370 起可编辑）＋AI 辅助栏（诚实占位）＋状态栏 22px（工程目录・真颗数）。
 * ⚠ 主题档位主人在这里（localStorage 'vvh.ide.theme'＋documentElement.dataset.ideTheme）；
 *   app.html 头部那颗先行脚本在 React 装载前把同一档位提前挂上（⛔ 白闪）。
 * ⚠ 图标＝@vscode/codicons（VS Code 同款字体）——本文件 ⛔ lucide。
 * R367／#202：画布/文档格也进编辑区（dockview 单实例面板：CanvasApp/DocApp 整颗进壳）——
 *   打开走 ideBus 事件总线（requestIdeOpen/onIdeOpen，src/app ⛔ location.href 整页跳拆壳）；
 *   画布编译目标经 setSrcOverride 渲染期覆盖（⛔ URL 参数）；主题类（vscode-dark/light）
 *   documentElement＋body 双挂（垫片按 OS 先挂的类在这里被纠正）。
 * R368／#202：侧栏平铺假树→真层级树（explorerTree.ts 前端合成——宿主清单桥仍交平铺 relpath，
 *   ⛔ 新增宿主 RPC）：文件夹行＝chevron＋folder 图标（点行开合走 onActivate 的 dir: 分流）；
 *   节头计数＝真 total（帽前颗数），truncated 时节尾诚实注（Home 同款措辞键，⛔ 新造第二句）。
 * R369／#202：explorer 文件操作（VS Code explorer 对表）——树行右键菜单（新建/重命名/删除/复制
 *   路径）接 R368 的四颗 RPC，组装/发枪/错误脸住 ExplorerOps.tsx（本文件只递触发信封＋reload，
 *   保持瘦）；节头长出「新建文件/新建文件夹」动作钮（pane actions 形，空节/空态也有真入口）；
 *   树内文件夹展开台账（openDirs Set）＝操作后 reload 树⛔ 塌回全收（onToggle 记账＋
 *   initialOpenState 铺底＋换代 ref 重放——机制 dist 实读见 openDirs 注）。
 * R370／#202：源码写链（审查 P0-2「IDE 连 Ctrl+S 都没有」的正主）——源码格 readOnly:false
 *   （只读是 R367 的诚实中间态不是永久需求，改判 why 落 ideShell.test ⑤）＋脏标记（savedVersionId
 *   基线＝model 版本号唯一真源，tab 标题 `● ` 前缀，存干净回基名）＋Ctrl+S 存盘（bridgeWriteTextFile
 *   覆盖写；成功 snapshot 回执 transient、失败错误脸上屏＋脏前缀保留——⛔ 洗白）＋「编译并查看电路」
 *   先存后编（编译吃盘上版本——⛔ 静默编旧文）＋explorer 改名联动（onSourceRenamed 回调：已开源码格/
 *   画布格 retarget，树去重改按 params.path 认格——面板 id 只读）。外部改写检测＝R371（watch 事件链）。
 * R371／#202：watch 事件链（审查 P1-3「清单无 watcher」正主的壳侧接点）——宿主 notify watcher 盯
 *   AppState.project_dir（递归；.vv/ 与 .git/ 段在那头滤掉），外部改盘重整为一句
 *   `{vvh:'push',op:'fsChanged'}` 推送（推送先例同通道）→ 本壳 300ms 防抖调既有 reload()（清单层
 *   自动刷新；⛔ 第二套清单拉取）。外部改写检测＝R371（watch 事件链）——清单层本刀接通；源码格内
 *   的冲突检测（编辑器脏态与盘上新文对账）＝R423 后半接通（见 R423 条目）。
 * R376／#202：AI 面板转正（R354 用户裁决②「assistant-ui 全套」）——右栏 data-workbench-ai 从
 *   诚实占位换成 AIPanel 真对话面（useLocalRuntime custom runtime 桥 agentHost 的 NDJSON 事件流・
 *   流式 markdown＝@assistant-ui/react-markdown・工具调用卡＝Parts tools.Fallback 现成件；
 *   runtime 桥/事件翻译/审批状态行住 AIPanel.tsx，本文件保持瘦）；画布浮动 ChatPanel 原样——
 *   两处是同一 agent 通道的两张脸；HITL 审批仍走既有浮卡（approvalClient），面板只放指路状态行。
 * R377／#202：ideBus 第四档 kind:'src'（AI 面板 file_edit 卡的「在源码格打开」）——源码格打开
 *   抽成 openSource 主人（H 刀按 params.path 认格/去重的逻辑原样搬），侧栏激活与总线来件共用这一颗；
 *   ideBus.ts 详注见那边。
 * R382／#202：底部面板区（VS Code 面板形——仿制清单最大一块）：ide-editor-host 变纵向 flex 列＝
 *   上半 .ide-editor-main（dockview 编辑区）＋下半 .ide-bottom-panel（BottomPanel 整颗——两 tab：
 *   问题＝宿主留档 problems 清单／输出＝yosysLog 等宽滚动区）。面板可开合（活动栏「面板」钮＋
 *   「查看」菜单「切换问题面板」＋命令面板 view.panel＋Ctrl+J 全局键位——四路同一颗 panelOpen）
 *   可拖高（上缘 resizer・pointer capture・100–400 夹紧・localStorage 'vvh.wb.panelHeight' 记忆
 *   ——侧栏 resizer 同款手法）。数据链＝bridgeCompileLogSnapshot（宿主 .vv/logs 留档），编译收口
 *   由 useHostCompile 派发 vv-compile-done 窗口事件（同窗口两格共享——⛔ 跨窗）触发面板重读。
 *   画布格内诊断区原样保留（锚真行号跳转的「编译现场」），底面板＝壳级总览——两处分工见
 *   BottomPanel 头注。
 * R407／I5（用户裁决「归位 dockview」）：AI 面板从 dockview 外固定列（.ide-aux aside）归位进
 *   dockview 布局区＝右坞面板（component 'ai'——拖拽停靠/R383 布局持久化自动带上）；「常驻右栏」
 *   ＝宽窗缺省开（onReady 缺它才补开）、窄窗（<1080px）收拢照旧；开合真源＝面板在场与否
 *   （auxOpen 每渲染从 api 现读＋onDidLayoutChange tick 强制重渲染——⛔ 第二颗 React state：
 *   面板也能从 tab 关闭钮关，state 必与真值失同步）。
 * R423／#202 后半：外部改动冲突检测（盘点「最容易炸」第 2 条——外部改动被静默覆盖正主）——watch 拍
 *   不再只刷清单：壳主 notifyFsTick 广播，每颗源码格读盘对账**基线内容指纹**（externalChange.ts：
 *   长度＋FNV-1a；宿主读 RPC 只回 {name,content}⛔ mtime 通道，内容指纹顺带免疫同秒精度坑＋自家写盘
 *   回环）——干净缓冲自动重载（saveViewState/restoreViewState 保光标/滚动），脏缓冲摆三选一
 *   （showPick：保留我的版本／丢弃我的改动并重新加载／取消——showConfirm 两颗钮装不下三档，ESC＝取消）；
 *   Ctrl+S 落盘前先对账再问（⛔ 静默盖）；抖动纪律＝400ms 窗＋在途单腿＋弹窗在显不叠加（答完补核一拍）；
 *   新命令 editor.reload（palette-only⛔ 键位；ack 总线，没人接＝showNotice⛔ 无声失败）。
 */
/** 宿主那句带 `[API_*]` 的失败串原样上屏（裁长度：侧栏⛔ 把布局撑破）。 */
/** 批次④：初读炸的脸——三态（删/目录/二进制）给「编辑器里那份还在＋保存会怎样」的实话，
 *  判不出（unknown/tooLarge）沿用旧句＋原始报错（⛔ 拿本地化 OS 串糊用户，⛔ 裁掉诚实腿）。 */
const openErrMsg = (raw: string): string => {
  const k = classifyDiskError(raw);
  return (k === 'deleted' || k === 'directory' || k === 'binary') ? diskGoneMessage(k, raw) : t('文件打开失败：') + raw;
};
/** 源码语言分流（.sv/.svh 走 systemverilog——R364 判据；R370 抽一颗主人：建格与改名重指共用）。 */
// 体验走查卷五 U5b：语言模式按后缀分流——旧形「非 sv 即 verilog」让 .md/.json 的状态栏
//  读数撒谎（用户截图点名）。Monaco 缺的语言静默回 plaintext，无害。
const langOf = (p: string): string => {
  if (/\.(sv|svh)$/i.test(p)) return 'systemverilog';
  if (/\.v$/i.test(p)) return 'verilog';
  if (/\.md$/i.test(p)) return 'markdown';
  if (/\.json$/i.test(p)) return 'json';   // U5c：json 服务件在册后归位（旧形明文回退）
  if (/\.toml$/i.test(p)) return 'ini'; // monaco 0.57 名册无独立 toml——ini tokenizer 覆盖 key=value 族
  return 'plaintext';
};
/** R423：路径基名（三选一文案点名文件——⛔ 无名的通用告警框）。 */
const baseOf = (p: string) => p.split(/[\\/]/).pop() ?? p;
/** 侧栏宽度夹紧域（VS Code 同族：min 170＝sidebarPart.ts:48 minimumWidth；拖太宽编辑区没地方住→480 自有帽）。 */
const SIDE_MIN = 170, SIDE_MAX = 480;
/** 侧栏宽度记忆键（UI 临时态走 localStorage——与 last-project.json〔工程态〕分档）。 */
const SIDE_WIDTH_KEY = 'vvh.wb.sideWidth';
/** 批次 C1：侧栏当前视图档位记忆键（'explorer'／'search'——UI 临时态，与侧宽同档分档）。 */
export type SideViewKind = 'explorer' | 'search' | 'src' | 'doc' | 'outline';
const SIDE_VIEW_KEY = 'vvh.wb.sideView';
/** ⑪（R466 用户验收「侧边栏需要可以改变位置（左或右）」）：侧栏位置记忆键（VS Code
 *  workbench.sidePanel.location 同款——'left'｜'right'；UI 临时态，侧宽/侧视图同档分档）。 */
const SIDE_LOC_KEY = 'vvh.wb.sidePanelLocation';
/** 夹宽（读档与拖拽共用一颗主人——散出去＝两处各夹一遍迟早漂）。 */
const clampSide = (w: number) => Math.min(SIDE_MAX, Math.max(SIDE_MIN, w));
/** R466（用户验收③）：帮助▸关于那句话念的版本（根 package.json 直读——版本唯一主人，⛔ 手抄）。 */
const APP_VERSION: string = pkg.version;
/** R382：底面板高度夹紧域（默认 200＝仿制清单口径；100–400 自有帽——拖太高编辑区没地方住）。 */
const PANEL_MIN = 100, PANEL_MAX = 400;
/** 底面板高度记忆键（UI 临时态走 localStorage——与侧栏宽度同档分档）。 */
const PANEL_HEIGHT_KEY = 'vvh.wb.panelHeight';
/** B29：底面板最大化态记忆键（与「用户拖过的高」分档——最大化不吃拖高档〔只在拖拽 up 写〕）。 */
const PANEL_MAX_STATE_KEY = 'vvh.wb.panelMaximized';
/** 夹高（读档与拖拽共用一颗主人——clampSide 同款纪律）。 */
const clampPanel = (h: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, h));
/** R407／I5：AI 面板的 dockview 面板 id（恒定——api.getPanel 认格/toggleAux 判在场同一颗）。 */
const AI_PANEL_ID = 'ai';
/** R560・AI 右坞的**下限**宽（⛔ 拿它当初始宽的第二份抄本——setSize 管补开那一刻，这颗管被压的时候）。
 *  立案读数＝真窗 1120 与假宿主 resize→1120 两脸同值：没有下限时 dockview 等比重算把右坞压到 157，
 *  输入面内宽只剩 10px，占位句「问点什么，或让它改代码…」折成 15 行（一行一字）。
 *  240 由输入面反推：ComposerRoot padding 16＋发送 68＋停止 35＋两颗 gap 12＝123，剩 117 给输入框
 *  ＝内宽 101，而占位单行需 149（同一拍现读）⇒ 最多两行，⛔ 一行一字。 */
const AI_PANEL_MIN_WIDTH = 240;
/** 主题档位记忆键（与 IdeShell 的 toggle 共用；app.html 先行脚本读同一颗）。 */
const THEME_KEY = 'vvh.ide.theme';
/** R383：编辑器布局记忆键（面板/params 全量——会话恢复的主人）。 */
const LAYOUT_KEY = 'vvh.wb.layout';
/** R497 P0-8（wb34）：键按工程根分档——全局单键＝窗 A 的布局盖掉窗 B（nonSelfAliveSnapshot 证明
 *  多窗在场）、冷启动回放别的工程的格（读盘失败横幅）。无根（web 壳/桥失败）＝'none' 档；旧全局
 *  键不再读（跨工程污染⛔ 回潮；残档留置不删——静默清用户数据更坏）。 */
const layoutKeyFor = (root: string | null | undefined): string => LAYOUT_KEY + ':' + (root || 'none');
/** 空清单包（非桌面壳/桥失败两处的落底值——total 0・无帽话；真失败脸由 sideErr 说）。R368 起
 *  侧栏存整包（SourcesList/DocsList——节头计数要 total、节尾诚实注要 truncated），⛔ 再压成 string[]。 */
const EMPTY_SOURCES: SourcesList = { sources: [], total: 0, truncated: false };
const EMPTY_DOCS: DocsList = { docs: [], total: 0, truncated: false };

/** R364：Monaco（VS Code 编辑器本体）单次装载主人——源码格开了才载（动态 import＝欢迎页首屏
 *  零增量）；语言注册走 monaco 0.57 的 definitions 路径（.v→verilog／.sv→systemverilog 双 id
 *  同源 tokenizer）；editor worker 一次配齐（无 worker＝unicode 高亮那族功能暗病）；
 *  双主题对表 VS Code Dark+／Light+ 只定义一次。 */
type MonacoNs = typeof import('monaco-editor/editor/editor.api.js');
type MonacoEditorInstance = import('monaco-editor/editor/editor.api.js').editor.IStandaloneCodeEditor;
let monacoOnce: Promise<MonacoNs> | null = null;
const loadMonaco = (): Promise<MonacoNs> => (monacoOnce ??= (async () => {
  const { default: EditorWorker } = await import('monaco-editor/editor/editor.worker.js?worker');
  // ⚠ MonacoEnvironment 只是类型层的 declare global（运行时这名字还不存在）——裸引用＝ReferenceError，走 globalThis。
  if (!globalThis.MonacoEnvironment) globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };
  const monaco = await import('monaco-editor/editor/editor.api.js');
  await import('monaco-editor/languages/definitions/systemverilog/register.js');
  // U5c（体验走查卷五）：json 高亮——⛔ 走 language/json 服务件（实测：其 WorkerManager 用
  //   `new URL('json.worker.js', import.meta.url)` 自建 Worker，vite dev 下解析断流，doValidation
  //   请求回落主 worker＝"Missing requestHandler" 三发 uncaught 咬 r402〔4〕零 pageerror 钉）。
  //   只手工注册 tokenizer（tokenization 件纯主线程・零 worker）；校验波浪线本就归项目自己的
  //   checkConfigText 真源链（r402〔11〕〔12〕在册），两不冲突。
  monaco.languages.register({ id: 'json' });
  monaco.languages.setLanguageConfiguration('json', {
    brackets: [['{', '}'], ['[', ']']], autoClosingPairs: [{ open: '{', close: '}' }, { open: '[', close: ']' }, { open: '"', close: '"' }],
  });
  // @ts-expect-error -- tokenization 件无类型面（副作用装载族同形）
  const { createTokenizationSupport } = await import('monaco-editor/languages/features/json/tokenization.js');
  monaco.languages.setTokensProvider('json', createTokenizationSupport(true));
  // 体验走查卷五 U5b：markdown/ini 两颗 tokenizer 单颗引入（与 systemverilog 同形
  //  definitions/<lang>/register.js，⛔ 全家桶 70 语言）。langOf 按后缀分流后语言必须在册，
  //  否则 Monaco 静默回 plaintext——读数诚实但高亮丢了（探针实测坐实过这一步）。
  //  ⚠ json 不在此列：0.57 名册里 json 属 language/json 服务件（带 worker 面，本壳
  //  MonacoEnvironment 只喂 editor.worker）——.json 保持 plaintext 诚实回退，高亮归后续刀。
  await import('monaco-editor/languages/definitions/markdown/register.js');
  await import('monaco-editor/languages/definitions/ini/register.js');
  // B80：查找/替换部件（在案实锤——findController 全仓只被 editor.main.js 引入，本壳装的是
  //  editor.api.js：Ctrl+F/Ctrl+H 建格即死〔产物捆里 find-widget/StartFindAction 零痕迹〕。
  //  引入即注册：FindController＋Ctrl+F 查找／Ctrl+H 替换〔mac Ctrl+Alt+F〕／F3 导航／
  //  正则·大小写·全词三开关／选区内替换／替换组 $1——Monaco 原生件，⛔ 自己造脸）。
  // @ts-expect-error -- Monaco contrib 深层件无类型声明（上游类型面只出到 editor.api——副作用装载，不用其导出）
  await import('monaco-editor/editor/contrib/find/browser/findController.js');
  // P84：折叠部件（B80 同族病——folding 也是 contrib 件：editor.api.js 不带它 ⇒ Ctrl+Shift+[／
  //  Ctrl+K Ctrl+0／gutter 箭头三路全哑〔真机三连实证〕。引入即注册：FoldingController＋
  //  fold/unfold/foldAll 族＋缩进兜底区〔无 provider 语言的模块区〕。
  // @ts-expect-error -- 同上（深层件无类型声明——副作用装载）
  await import('monaco-editor/editor/contrib/folding/browser/folding.js');
  // 批次 A-1：双主题值表住 themeTokens.ts（与壳层 CSS 令牌同源——⛔ 此处再手写一套色值）。
  // B74：第三套 hcDark 同点注册（覆写层值表也在 themeTokens）。
  monaco.editor.defineTheme('vv-dark', monacoThemeData('dark'));
  monaco.editor.defineTheme('vv-light', monacoThemeData('light'));
  monaco.editor.defineTheme('vv-hc-dark', monacoThemeData('hcDark'));
  // B18：转到符号（quickOutline＝Monaco 内建 Ctrl+Shift+O 的数据源）——documentSymbolProvider
  //  接 B6a 大纲解析（⛔ 第二份正则；memo 键＝model uri＋版本号〔Monaco 自管 model，uri 是唯一身份〕）。
  //  两语言同颗 provider（.v/.vh→'verilog'、.sv/.svh→'systemverilog'——register.js 双注册在案）。
  const symbolsProvider: import('monaco-editor/editor/editor.api.js').languages.DocumentSymbolProvider = {
    provideDocumentSymbols: (model) => {
      const rows = outlineRowsMemo(model.uri.toString(), model.getVersionId(), model.getValue());
      const symbols = symbolsFromOutline(rows, (ln) => {
        try { return model.getLineContent(ln); } catch { return null; }   // 脏态（行号超界）＝落整行头
      });
      return symbols.map((s) => ({
        name: s.name, detail: s.detail,
        // B48：族 → Monaco SymbolKind（task 无对应枚举——Method 是 VS Code verilog 族常见落法）。
        kind: s.sKind === 'module' ? monaco.languages.SymbolKind.Module
          : s.sKind === 'function' ? monaco.languages.SymbolKind.Function
            : monaco.languages.SymbolKind.Method,
        range: s.range, selectionRange: s.selectionRange, tags: [],
      }));
    },
  };
  monaco.languages.registerDocumentSymbolProvider('verilog', symbolsProvider);
  monaco.languages.registerDocumentSymbolProvider('systemverilog', symbolsProvider);
  // B33：转到定义（F12/右键菜单/Ctrl+Click 族——provider 一挂，Monaco 内建导航链全活：零命中
  //  「No definition found」是 Monaco 自己说的〔goToCommands.js 实读〕；多命中 peek 内建）。
  //  数据源＝B25 工程符号索引同一颗台账（⛔ 第二套扫盘）；取词/查表算子住 gotoDefinition.ts。
  //  位置全铸 vv-src uri（同文件也走——⛔ model 是 inmemory uri 认不出「同文件」）：跨格/本格
  //  统一交 registerEditorOpener → ideBus requestIdeOpen（openSource 主人收端，⛔ 自己 addPanel）。
  const definitionProvider: import('monaco-editor/editor/editor.api.js').languages.DefinitionProvider = {
    provideDefinition: async (model, position) => {
      let lineText: string;
      try { lineText = model.getLineContent(position.lineNumber); } catch { return null; }
      const w = wordAt(lineText, position.column);
      if (!w) return null;
      const idx = await ensureSymbolIndex(async () => {
        const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
        return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
      });
      const hits = lookupDefinition(idx, w.word);
      if (hits.length === 0) return null;
      return hits.map((h) => ({
        uri: monaco.Uri.from({ scheme: 'vv-src', path: `/${h.path}` }),
        range: new monaco.Range(h.line, 1, h.line, 1),
      }));
    },
  };
  monaco.languages.registerDefinitionProvider('verilog', definitionProvider);
  monaco.languages.registerDefinitionProvider('systemverilog', definitionProvider);
  // B34：悬停卡片（VS Code hover 的签名段脸）——同一颗索引台账/取词链（⛔ 第三套扫盘）；
  //  零命中＝undefined（⛔ 空卡片占位）；内容拼法住 gotoDefinition.ts（hoverMarkdownFor）。
  const hoverProvider: import('monaco-editor/editor/editor.api.js').languages.HoverProvider = {
    provideHover: async (model, position) => {
      let lineText: string;
      try { lineText = model.getLineContent(position.lineNumber); } catch { return null; }
      const w = wordAt(lineText, position.column);
      if (!w) return null;
      const idx = await ensureSymbolIndex(async () => {
        const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
        return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
      });
      const md = hoverMarkdownFor(lookupDefinition(idx, w.word));
      if (md === null) return null;
      return { contents: [{ value: md }] };
    },
  };
  monaco.languages.registerHoverProvider('verilog', hoverProvider);
  monaco.languages.registerHoverProvider('systemverilog', hoverProvider);
  // B35：模块名补全（例化时敲模块名＝工程模块清单候选项，detail 带出处）——同一颗索引台账
  //  （⛔ 第四套扫盘）；清单算子 completionItemsFor；替换区间＝光标处词（无词＝光标点插入）。
  const completionProvider: import('monaco-editor/editor/editor.api.js').languages.CompletionItemProvider = {
    provideCompletionItems: async (model, position) => {
      let lineText = '';
      try { lineText = model.getLineContent(position.lineNumber); } catch { /* 空行 */ }
      const idx = await ensureSymbolIndex(async () => {
        const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
        return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
      });
      const w = wordAt(lineText, position.column);
      const range = w
        ? new monaco.Range(position.lineNumber, w.start + 1, position.lineNumber, w.end + 2)
        : new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column);
      return {
        suggestions: completionItemsFor(idx).map((c) => ({
          label: c.label,
          // B48：族 → CompletionItemKind（与 quickOutline 同一映射口径）。
          kind: c.sKind === 'module' ? monaco.languages.CompletionItemKind.Module
            : c.sKind === 'function' ? monaco.languages.CompletionItemKind.Function
              : monaco.languages.CompletionItemKind.Method,
          insertText: c.insertText, detail: c.detail, range,
        })),
      };
    },
  };
  monaco.languages.registerCompletionItemProvider('verilog', completionProvider);
  monaco.languages.registerCompletionItemProvider('systemverilog', completionProvider);
  // B49：查找所有引用（Shift+F12——Monaco 内建 referenceSearch 链：provider 一挂，peek 面板/键位
  //  都是 Monaco 自己的〔⛔ 注册表再登 Shift+F12＝双触发〕）。⛔ 复用 B25 声明索引——引用≠声明，
  //  要的是**正文全词扫**：同一颗 walk/读文/域闸链（⛔ 第五套扫盘），算子 findReferencesInText。
  //  触发时全扫（快照口径与 B33/B42 同族——脏格未存的改动照实不在内，⛔ 装活索引）。
  const referenceProvider: import('monaco-editor/editor/editor.api.js').languages.ReferenceProvider = {
    provideReferences: async (model, position) => {
      let lineText: string;
      try { lineText = model.getLineContent(position.lineNumber); } catch { return []; }
      const w = wordAt(lineText, position.column);
      if (!w) return [];
      const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
      // R497（wb42 J-2）：读文件阶段与走树同把并发尺（⛔ 裸 Promise.all 瞬时 2 万枪）。
      const bodies = await mapWithConcurrency(scan.files.filter(isVerilogPath), QUICKOPEN_CONCURRENCY, async (rel) => {
        try { return { rel, text: (await bridgeReadSource(rel)).content }; }
        catch { return { rel, text: null }; }   // 读不出＝诚实缺席（buildSymbolIndex 同款）
      });
      const out: import('monaco-editor/editor/editor.api.js').languages.Location[] = [];
      for (const b of bodies) {
        if (b.text === null) continue;
        for (const s of findReferencesInText(b.text, w.word)) {
          out.push({
            uri: monaco.Uri.from({ scheme: 'vv-src', path: `/${b.rel}` }),
            range: new monaco.Range(s.line, s.column, s.line, s.column + w.word.length),
          });
        }
      }
      return out;
    },
  };
  monaco.languages.registerReferenceProvider('verilog', referenceProvider);
  monaco.languages.registerReferenceProvider('systemverilog', referenceProvider);
  // B61：重命名（F2——保守形：只改**当前文件**的词界全词命中〔B49 算子同颗——注释/字符串不吃〕，
  //  Monaco 原生 F2 面＋原生 undo；跨文件**只报不改**——词界匹配认不出「同名的信号/例化是不是
  //  同一颗」，宁可少改列账给人〔父会话口径〕，⛔ 猜着写盘）。新名＝Verilog 标识符形校验。
  const renameProvider: import('monaco-editor/editor/editor.api.js').languages.RenameProvider = {
    resolveRenameLocation: (model, position) => {
      let lineText: string;
      try { lineText = model.getLineContent(position.lineNumber); } catch { lineText = ''; }
      const w = lineText === '' ? null : wordAt(lineText, position.column);
      if (!w) {
        // rejectReason 才说了算（Monaco 据此拦改名面）；range/text 是类型交集的形状填充——⛔ 消费。
        return { range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), text: '', rejectReason: t('这里没东西可改名。') };
      }
      return { range: new monaco.Range(position.lineNumber, w.start + 1, position.lineNumber, w.end + 2), text: w.word };
    },
    provideRenameEdits: async (model, position, newName) => {
      if (!isValidIdentifier(newName)) {
        return { edits: [], rejectReason: t('「{name}」不是合法的 Verilog 标识符。', { name: newName }) };
      }
      let lineText: string;
      try { lineText = model.getLineContent(position.lineNumber); } catch { return { edits: [] }; }
      const w = wordAt(lineText, position.column);
      if (!w) return { edits: [] };
      const spots = findReferencesInText(model.getValue(), w.word);
      const edits: Array<import('monaco-editor/editor/editor.api.js').languages.IWorkspaceTextEdit> = spots.map((s) => ({
        resource: model.uri,
        textEdit: { range: new monaco.Range(s.line, s.column, s.line, s.column + w.word.length), text: newName },
        versionId: undefined,
      }));
      // B65：跨文件＝**确认清单**（B61「只报不改」的下一步——父会话「报完就结束等于把活推给用户」）。
      //  采集异步⛔ 等（改名本体不被扫盘拖住）；当前文件排除（已被原生改名）；零命中⛔ 开窗。
      //  模块判位＝工程符号索引（B25 台账同一颗——lookupDefinition 精确名查，⛔ 前端再扫一套）。
      void (async () => {
        const cur = currentFocusDocument()?.path ?? null;
        const idx = await ensureSymbolIndex(async () => {
          const scan0 = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
          return buildSymbolIndex(scan0.files, async (rel) => (await bridgeReadSource(rel)).content);
        });
        const wordIsModule = lookupDefinition(idx, w.word).length > 0;
        const { hits, unreadable } = await collectCrossFileHits(w.word, cur, wordIsModule);
        if (hits.length > 0) openRenameReview({ word: w.word, newName, currentApplied: spots.length, hits, unreadable });
      })().catch(() => { /* 采集失败⛔ 拖累改名本体 */ });
      return { edits };
    },
  };
  monaco.languages.registerRenameProvider('verilog', renameProvider);
  monaco.languages.registerRenameProvider('systemverilog', renameProvider);
  // B42：签名帮助（端口提示）——例化实参表里 '(' / ',' 触发：instContextBefore 判模块名与活动位
  //  （⛔ 壳里手写回扫）；端口清单＝索引命中文件的**盘上真文** ANSI 头解析（⛔ 拿旧快照装新）。
  const signatureProvider: import('monaco-editor/editor/editor.api.js').languages.SignatureHelpProvider = {
    signatureHelpTriggerCharacters: ['(', ','],
    signatureHelpRetriggerCharacters: [','],
    provideSignatureHelp: async (model, position) => {
      const before = model.getValueInRange({
        startLineNumber: 1, startColumn: 1,
        endLineNumber: position.lineNumber, endColumn: position.column,
      });
      const ctx = instContextBefore(before);
      if (!ctx) return null;
      const idx = await ensureSymbolIndex(async () => {
        const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
        return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
      });
      const hit = lookupDefinition(idx, ctx.module)[0];
      if (!hit) return null;
      let ports: readonly string[] | null;
      try {
        ports = portsOfModuleDecl((await bridgeReadSource(hit.path)).content, ctx.module);
      } catch { return null; }   // 读不出＝诚实不显示（⛔ 拿旧快照装新）
      if (!ports) return null;
      const shape = signatureShapeFor(hit, ports, ctx.activeIndex);
      if (!shape) return null;
      return {
        value: {
          signatures: [{ label: shape.label, parameters: shape.parameters.map((p) => ({ label: p })) }],
          activeSignature: 0,
          activeParameter: shape.activeParameter,
        },
        dispose: () => undefined,
      };
    },
  };
  monaco.languages.registerSignatureHelpProvider('verilog', signatureProvider);
  monaco.languages.registerSignatureHelpProvider('systemverilog', signatureProvider);
  // B33：vv-src uri 的开格收端（registerEditorOpener＝Monaco 0.57 的官方缝——editor.api.d.ts 实读）；
  //  别家 scheme＝false 让路（URL 链接那族不归这）。sel 两形（IRange/IPosition）都认。
  monaco.editor.registerEditorOpener({
    openCodeEditor: (_source, resource, sel) => {
      if (resource.scheme !== 'vv-src') return false;
      const rel = resource.path.startsWith('/') ? resource.path.slice(1) : resource.path;
      const s = sel as { startLineNumber?: number; lineNumber?: number } | undefined;
      const line = s?.startLineNumber ?? s?.lineNumber;
      requestIdeOpen({ kind: 'src', path: rel, line });
      return true;
    },
  });
  return monaco;
})());

/** 源码格：点侧栏的源码节点开的 tab——R364 起＝Monaco 编辑器（VS Code 编辑器本体：
 *  行号／Verilog 真语法高亮／minimap／搜索全由真件出；本文件 ⛔ 手搓词表切词）。
 *  R370／#202：写链接通（只读格＝R367 的诚实中间态，退役）——可编辑＋脏标记（tab 标题 `● `
 *  前缀）＋Ctrl+S 存盘（bridgeWriteTextFile 覆盖写）＋「编译并查看电路」先存后编。 */
/** R666c（c3）：B77 修剪微臂——files.trimTrailingWhitespace 那颗行为**一颗主人**（保存链与另存为
 *  共用；⛔ 两处各抄一遍＝改一处漏一处的两张脸）。修剪是**模型编辑**〔可撤销、光标保、版本号真涨〕，
 *  从 model 上修⛔ 只改落盘串。 */
function applyTrimTrailingWhitespace(model: NonNullable<ReturnType<MonacoEditorInstance['getModel']>>): void {
  if (editorSettingsCurrent().trimTrailingWhitespace !== true) return;
  const lines = trailingWhitespaceLines(model.getValue());
  if (lines.length === 0) return;
  model.pushEditOperations([], lines.map((ln) => {
    const body = model.getLineContent(ln).replace(/\r$/, '');
    const trimmed = body.replace(/[ \t]+$/, '');
    return { range: { startLineNumber: ln, startColumn: trimmed.length + 1, endLineNumber: ln, endColumn: body.length + 1 }, text: '' };
  }), () => null);
}

function SourcePanel(props: IDockviewPanelProps) {
  const [body, setBody] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // R370：存盘两态（DocApp saveErr 同款诚实）——saveErr＝失败脸（住到存成）；note＝成功回执 transient。
  const [saveErr, setSaveErr] = useState<string | null>(null);
  // R424 批次①：成功/重载回执 transient 收编进 useTransientNote（手搓 ×5 的唯一实现）。
  const { note, flashNote } = useTransientNote();
  // R415：读数腿自己炸了＝红线画不出来。那一格要说实话（⛔ 悄悄清成"没有错"＝假绿）。
  const [cfgErr, setCfgErr] = useState<string | null>(null);
  // B19：面包屑符号段的格内本地 tick（光标挪/内容变＝符号段跟随——⛔ 全局台账：那是活动格的读数，
  //  非活动格会错位；本格的数据本格出）。
  const [, bumpCursor] = useReducer((n: number) => n + 1, 0);
  // B28：面包屑显隐档的广播拍（toggleBreadcrumbs 的 notifyFocus——⛔ 自己轮询档）。
  useEffect(() => subscribeFocus(bumpCursor), []);
  const path = (props.params as { path?: string } | undefined)?.path ?? '';
  // 块⑤：改名 retarget 后 path 换新而格 id 照旧——台账注册的 path 访问器现读这颗 ref（⛔ 快照）。
  const pathRef = useRef(path);
  pathRef.current = path;
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MonacoEditorInstance | null>(null);
  // R370：脏标记唯一真源＝model 版本号——savedVersionId 是「上次落盘那一刻」的基线（⛔ React
  // state 再拼 dirty 布尔：内容一动 setState＝全格抖动，基线与真源还可能两处各说各话）。
  const savedVersionIdRef = useRef<number | null>(null);
  // R423：对账基线＝上次认得的盘上内容指纹（null＝没对过账——初读失败时保存前无从对账，照旧写）。
  const baselineFpRef = useRef<string | null>(null);
  // R423：watch 拍的并发账——inFlight＝读腿在途；askOpen＝框已摆着（⛔ 叠第二张）；
  // recheck＝框在显时又来一拍 → 答完 force 补核一次；lastCheckAt＝400ms 抖动窗主人。
  const checkInFlightRef = useRef(false);
  const askOpenRef = useRef(false);
  const recheckRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  // B68：脏差异标记的 Monaco 装饰 id 账＋刷新臂（臂在编辑器挂载 effect 里铸〔monaco 在手〕——
  //  保存/重载两臂尾调它）；差异视图的基准文/编辑器/原 model 账（diffOpen 开合驱动）。
  const dirtyDecoRef = useRef<string[]>([]);
  const dirtyDecoRefreshRef = useRef<(() => void) | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffBase, setDiffBaseState] = useState<string | null>(null);
  const diffBaseRef = useRef<string | null>(null);
  const diffHostRef = useRef<HTMLDivElement>(null);
  const diffEdRef = useRef<import('monaco-editor/editor/editor.api.js').editor.IDiffEditor | null>(null);
  const diffOrigRef = useRef<import('monaco-editor/editor/editor.api.js').editor.ITextModel | null>(null);
  /** B68：基准档双写（state 驱渲染＋ref 喂挂载 effect 〔⛔ 闭包旧值〕）。 */
  const setDiffBase = (v: string | null): void => { diffBaseRef.current = v; setDiffBaseState(v); };
  // R423：重载整写时压脏重算（setValue 会 bump 版本号——⛔ 中途闪一枪 ●）。
  const suppressDirtySyncRef = useRef(false);
  // B76：崩溃恢复两笔账——restoreMark＝本格正文是恢复暂存版（装载那拍挂上，建格那拍消费：
  //  基线不落〔null ≠ 任何版本号＝恒脏〕——「恢复后进未保存版本而不是磁盘版本」的正主）；
  //  journalTimer＝脏日记防抖（内容变动 800ms 后记一笔，连打不每键一枪）。
  const restoreMarkRef = useRef(false);
  const journalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // B76：脏日记写一笔（防抖调用点：内容变动那拍；干净＝摘——「正常关闭不留残留」的格侧那半）。
  //  没根/没格＝不记（没归属⛔ 硬记）；超帽由 writeJournalEntry 照实降级（console.warn 说破）。
  const journalSync = useCallback(() => {
    const root = journalRootOf();
    const p = pathRef.current;
    if (!root || !p) return;
    const m = editorRef.current?.getModel();
    if (!m) return;
    if (m.getVersionId() === savedVersionIdRef.current) { clearJournalEntry(root, p); return; }
    writeJournalEntry(root, p, m.getValue(), Date.now());
  }, []);
  const scheduleJournalSync = useCallback(() => {
    if (journalTimerRef.current) clearTimeout(journalTimerRef.current);
    journalTimerRef.current = setTimeout(journalSync, 800);
  }, [journalSync]);
  // B77：files.autoSave 的计时账（ref 先立——臂在 saveDirtyNow 之后〔它要调那颗〕）。
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // UI-06/108：同一源码格的保存单飞。后到的保存不携带旧正文抢跑，而是在前一发落定后
  // 重新读当前 buffer——避免旧写晚到覆盖新写、旧版本号洗白新正文。
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  // tab 基名（初开＝path；改名 retarget 后跟 params.path——脏前缀按它重算）。
  const baseTitleRef = useRef<string>(baseOf(path));   // B56：tab label＝基名（全路径住 tooltip——VS Code tab 脸）
  /** tab 标题随脏态同步：脏＝`● ` 前缀（VS Code 同形），干净＝回基名。改名 retarget 后也走这颗
   *  重算（IdeShell 盲 setTitle＝脏前缀洗白——标题主人只有这格，⛔ 两处各写一遍 setTitle）。 */
  const syncDirtyTitle = useCallback(() => {
    if (suppressDirtySyncRef.current) return;   // R423：重载整写期间不闪 ●（基线随后一并对齐）
    const model = editorRef.current?.getModel();
    const dirty = model ? model.getVersionId() !== savedVersionIdRef.current : false;
    // B32：编辑即转正（预览格一脏就摘预览旗——⛔ 让脏预览在下次单击时被换走＝丢改动）。
    if (dirty) pinPreview(props.api.id);
    const title = (dirty ? '● ' : '') + baseTitleRef.current;
    if (props.api.title !== title) props.api.setTitle(title);
  }, [props.api]);
  // UI-128：恢复确认时该格已由布局回放存在——把暂存的日记版灌进现有 model，保持恒脏。
  //  model 尚未建＝不取，留给初次读盘那条腿消费（避免两条路双灌）。
  useEffect(() => onRestoreIntoOpen((restorePath) => {
    if (restorePath !== pathRef.current) return;
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    const content = takeRestore(restorePath);
    if (content === null) return;
    const view = ed.saveViewState();
    suppressDirtySyncRef.current = true;
    try { model.setValue(content); } finally { suppressDirtySyncRef.current = false; }
    restoreMarkRef.current = true;
    savedVersionIdRef.current = null;
    baselineFpRef.current = null;
    syncDirtyTitle();
    ed.restoreViewState(view);
    showNotice(t('已把上次未保存的编辑恢复到「{name}」；磁盘文件没有被改动。', { name: baseOf(restorePath) }));
  }), [syncDirtyTitle]);
  // R423：读盘主人（初读／保存前对账／watch 拍三条腿共用同一分流判据——⛔ 三处各写一遍）。
  // R388 读分流：编译域文件（.v/.sv/.vh＋.djs/.gate）走 readSource（域内真源，绑定锚语义在）；
  // 统一文件栏的**域外文本**（.json/Cargo.toml/md…）走 readAnyText（R388 任意文本读——写侧
  // writeTextFile R386 已放宽任意扩展名＝读写成对）。二进制/超帽＝宿主拒单原样上屏（诚实脸）。
  const readDisk = useCallback(async (): Promise<string> => {
    const domainFile = isDomainBridgePath(path);   // 域界问主人（⛔ 壳里再留私有正则——四份散抄收编）
    const r = domainFile ? await bridgeReadSource(path) : await bridgeReadAnyText(path);
    return r.content;
  }, [path]);
  // 批次④：读腿炸的三态降级——latch（已弹 toast 的 kind）防同态连拍刷 toast（旧病：任一文件落盘
  // 触发 fsChanged → 被删的开格每拍重弹一遍）；横幅 state 常驻说真话，读成功即撤。
  const [diskGone, setDiskGone] = useState<{ kind: DiskErrorKind; msg: string } | null>(null);
  const diskGoneLatchedRef = useRef<DiskErrorKind | null>(null);
  const reportDiskGone = useCallback((e: unknown): void => {
    const w = errorText(e);
    const kind = classifyDiskError(w);
    const msg = diskGoneMessage(kind, w);
    setDiskGone({ kind, msg });
    if (diskGoneLatchedRef.current !== kind) {
      diskGoneLatchedRef.current = kind;
      showNotice(msg, { severity: 'error' });
    }
  }, []);
  // R423：重载主人——saveViewState/restoreViewState 保光标/滚动（「别让用户正在读的地方跳走」的
  // 自动重载纪律）；suppressDirtySync 防整写中途闪 ●；基线＝版本号＋内容指纹一起落。
  const doReloadFromDisk = useCallback(async (noteText: string): Promise<void> => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    const versionAtRead = model.getVersionId();
    const pathAtRead = pathRef.current;
    try {
      const disk = await readDisk();
      // UI-107：读盘在途时用户可能继续输入/改名。只有“仍同一颗编辑器、仍是发起时版本、
      // 仍同一路径”才允许整写；否则放弃本次重载，保留用户新输入（⛔ 旧盘内容洗白新正文）。
      if (editorRef.current !== ed) return;
      if (model.getVersionId() !== versionAtRead || pathRef.current !== pathAtRead) return;
      const view = ed.saveViewState();
      suppressDirtySyncRef.current = true;
      try { ed.setValue(disk); } finally { suppressDirtySyncRef.current = false; }
      // setValue 可能把盘上的 CRLF 归一成 model 的 EOL；基线要认**装载后的正文**，
      // 否则拿原始 disk 比会永远判「正文不同」，重载后脏点摘不掉。
      const loaded = model.getValue();
      savedVersionIdRef.current = model.getVersionId();
      baselineFpRef.current = fingerprint(disk);
      syncDirtyTitle();
      dirtyDecoRefreshRef.current?.();   // B68：重载落盘＝干净了，装饰整颗清空（臂里自己判）
      // Monaco 的 setValue 版本号在个别宿主上到微任务才落定：此时若正文仍是刚装载的那份，
      // 补拍最终版本并重刷标题；用户已在重载后输入（正文不同）则不动，保住真脏态。
      queueMicrotask(() => {
        if (editorRef.current !== ed || model.getValue() !== loaded) return;
        savedVersionIdRef.current = model.getVersionId();
        syncDirtyTitle();
        dirtyDecoRefreshRef.current?.();
      });
      ed.restoreViewState(view);
      flashNote(noteText);
    } catch (e) {
      reportDiskGone(e);
    }
  }, [readDisk, syncDirtyTitle, flashNote, reportDiskGone]);
  // ── B68：编辑器内对比视图（buffer ⇄ 磁盘版——⛔ 依赖 git；差异视图＝Monaco DiffEditor，
  //  original＝磁盘版只读、modified＝**活 model**〔同一份 buffer，两边编辑同源——diff 里改＝主编辑器改〕）──
  /** 基准现读盘（进 diff/两臂动作后共用——⛔ 两处各读一遍）。 */
  const refreshDiffBase = useCallback(async (): Promise<string | null> => {
    try { const disk = await readDisk(); setDiffBase(disk); return disk; }
    catch (e) { reportDiskGone(e); return null; }
  }, [readDisk, reportDiskGone]);
  /** 开＝现读基准进 diff；关＝回编辑（主编辑器原样没动过——它只是 display:none 〔state/光标全保〕）。 */
  const toggleDiff = useCallback((): void => {
    if (diffOpen) {
      setDiffOpen(false);
      dirtyDecoRefreshRef.current?.();   // diff 里可能改过——回来重画 gutter
      return;
    }
    void refreshDiffBase().then((d) => { if (d !== null) setDiffOpen(true); });
  }, [diffOpen, refreshDiffBase]);
  /** 「放弃我的改动恢复磁盘版」＝既有重载主人（⛔ 第二条写链）＋基准跟上。 */
  const revertFromDisk = useCallback((): void => {
    void doReloadFromDisk(t('{name} 已放弃编辑器里的改动，恢复磁盘版。', { name: baseOf(path) })).then(() => void refreshDiffBase());
  }, [doReloadFromDisk, refreshDiffBase, path]);
  // DiffEditor 生命周期（开合驱动——原 model 随基准建一次；基准后换＝另一颗 effect 就地刷值）。
  useEffect(() => {
    if (!diffOpen) return;
    const base = diffBaseRef.current;
    const host = diffHostRef.current;
    const liveModel = editorRef.current?.getModel();
    if (base === null || !host || !liveModel) return;
    let dead = false;
    void loadMonaco().then((monaco) => {
      const host2 = diffHostRef.current;
      if (dead || !host2) return;
      const orig = monaco.editor.createModel(base, liveModel.getLanguageId());
      const de = monaco.editor.createDiffEditor(host2, {
        originalEditable: false,               // 磁盘侧只读（⛔ 改出「磁盘没长这样」的假基准）
        automaticLayout: true,
        renderSideBySide: true,
        fontFamily: "'Consolas', 'Cascadia Mono', 'JetBrains Mono', monospace",
        fontSize: BASE_FONT_SIZE + readFontZoom(),   // 与主编辑器同一颗缩放账（B7b 同尺）
      });
      de.setModel({ original: orig, modified: liveModel });
      diffOrigRef.current = orig;
      diffEdRef.current = de;
    });
    return () => {
      dead = true;
      diffEdRef.current?.dispose();
      diffEdRef.current = null;
      diffOrigRef.current?.dispose();   // 原 model＝本视图的料可弃；活 model ⛔ 跟着销毁（那是主编辑器的命根）
      diffOrigRef.current = null;
    };
    // effect [diffOpen]：基准首读 diffBaseRef（⛔ state 进 deps＝换基准整挂）
  }, [diffOpen]);
  // 基准换了而 diff 开着＝原样刷新 original（⛔ 重挂编辑器丢滚动/光标）。
  useEffect(() => {
    if (!diffOpen || diffBase === null) return;
    diffOrigRef.current?.setValue(diffBase);
  }, [diffOpen, diffBase]);
  useEffect(() => {
    if (!path) return;
    // R370 改名联动：编辑器活着＝IdeShell 的 rename retarget（updateParameters 换 params.path）——
    // ⛔ 重读盘：改名≠改文，重读＝编辑器重挂（未存改动丢＋光标丢），存盘链下一枪写新路径。
    // R423：外部改写对账不走这颗 effect（重读盘≠重挂编辑器）——watch 拍腿住在下面的 onFsTick 订阅。
    if (editorRef.current?.getModel()) return;
    let live = true;
    setBody(null); setErr(null); setSaveErr(null);
    baselineFpRef.current = null;
    readDisk()
      .then((content) => {
        if (!live) return;
        baselineFpRef.current = fingerprint(content);
        // B76：恢复暂存优先（磁盘版打底对账〔baselineFp 照常＝外部对账链不断〕、日记版盖面——
        //  「恢复后进未保存版本而不是磁盘版本」；取走即摘＝只在这格消费一次）。
        const rst = takeRestore(path);
        if (rst !== null) restoreMarkRef.current = true;
        setBody(rst ?? content);
      })
      .catch((e) => {
        if (!live) return;
        // UI-127：磁盘文件已删除/改名/不可读时，不能把已确认的恢复日记一起埋掉。
        // 用日记正文建立脏缓冲（baseline=null），并明确告知磁盘未改动、可另存。
        const rst = takeRestore(path);
        if (rst !== null) {
          restoreMarkRef.current = true;
          baselineFpRef.current = null;
          setBody(rst);
          showNotice(t('磁盘文件读不到（{msg}），已载入上次未保存的恢复内容；请另存为新文件。', { msg: errorText(e) }), { severity: 'warn' });
          return;
        }
        setErr(errorText(e));
      });
    return () => { live = false; };
  }, [path, readDisk]);
  // R370：路径变化（唯一通道＝改名 retarget；初次开格编辑器未建，正文到手才走创建 effect）——
  // 基名跟新 path、标题按版本号重算（脏前缀不洗白），后缀随名可能变了（.v↔.sv）语言跟着重指。
  useEffect(() => {
    baseTitleRef.current = tabBaseFor(props.api.id, baseOf(path));   // B58：retarget 基名＝消歧账现读（无账落裸基名）
    syncDirtyTitle();
    const model = editorRef.current?.getModel();
    // B2b：改名 retarget 也先问语言覆盖（按文件记的关联跟文件走，⛔ 只认后缀）。
    if (model) void loadMonaco().then((m) => m.editor.setModelLanguage(model, readLangOverride(path) ?? langOf(path)));
  }, [path, syncDirtyTitle, props.api.id]);
  // B58：消歧基名订阅（台账换＝基名换＋标题重算——标题主人仍是这颗⛔ IdeShell 直写）。
  useEffect(() => subscribeTabBases(() => {
    baseTitleRef.current = tabBaseFor(props.api.id, baseOf(pathRef.current));
    syncDirtyTitle();
  }), [syncDirtyTitle, props.api]);
  // 存盘主人（Ctrl+S 与「编译并查看电路」共用一颗——⛔ 两处各写一遍落盘链）：
  //  干净＝no-op（VS Code 同款：没改不写——写同文＝白留一版快照）；
  //  脏＝bridgeWriteTextFile 覆盖写（overwrite:true＝保存到既有文件——「新建」才是 createFile 的枪）。
  //  成功：基线落**存盘那一刻**的版本号（在途新敲＝仍脏，前缀不洗白）＋回包 snapshot 一句话带过；
  //  失败：宿主 why 原文上屏，基线与 tab 前缀都不动（没保住就是没保住——编辑器里那份还在）。
  //  返回＝「可以编了吗」（干净或存成——先存后编拿它当闸）。
  const saveDirtyNowBody = useCallback(async (): Promise<boolean> => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return true;
    if (model.getVersionId() === savedVersionIdRef.current) return true;
    setSaveErr(null);
    // B77：files.trimTrailingWhitespace——保存时修剪行尾空白（R666c：微臂化＝与另存为同一颗主人）。
    applyTrimTrailingWhitespace(model);
    const content = ed.getValue();
    const versionAtSave = model.getVersionId();
    // R423：落盘前对账——盘上指纹≠基线＝外部改过，**先问再盖**（⛔ 静默覆盖）。
    // 读腿炸（被删/换成目录/权限）＝明说一句再照旧尝试写——⛔ 因读腿炸而拦保存＝新病（写腿自会报真错）。
    // 没基线（初读就没成）＝无从对账，照旧写。
    if (baselineFpRef.current !== null) {
      try {
        const disk = await readDisk();
        if (fingerprint(disk) !== baselineFpRef.current) {
          const sel = await showPick(conflictPickOptions(baseOf(path), 'save'));
          const outcome = resolveConflictChoice(sel?.id as ConflictChoice | undefined, 'save');
          if (outcome === 'reload-abort-save') { void doReloadFromDisk(t('{name} 盘上已被外部修改，已重新加载。', { name: baseOf(path) })); return false; }
          if (outcome === 'abort-save') return false;
          // overwrite-save＝用户显式选的覆盖（不是静默盖）——继续落盘。
        }
      } catch (e) {
        reportDiskGone(e);   // 批次④：三态实话（latch 已同态＝横幅在脸⛔ 再刷 toast）；写腿照旧自报真错
      }
    }
    try {
      // 读盘/冲突框等待期间可能已改名或换 model：旧闭包不得把正文写到旧路径/旧编辑器。
      if (pathRef.current !== path || editorRef.current?.getModel() !== model) return false;
      const receipt = await bridgeWriteTextFile(path, content, true);
      const stillLatest = model.getVersionId() === versionAtSave;
      savedVersionIdRef.current = versionAtSave;
      baselineFpRef.current = fingerprint(content);   // R423：基线＝刚写的内容（watcher 自家回声拍＝同指纹＝none，⛔ 自家写盘误报）
      // B76：存成＝日记摘账（防抖计时一并收——「正常关闭不留残留」的存盘侧那半）。
      // 只在本发仍是最新版本时摘；保存期间又编辑＝新日记/新自动保存计时必须留着。
      if (stillLatest) {
        if (journalTimerRef.current) { clearTimeout(journalTimerRef.current); journalTimerRef.current = null; }
        { const jr = journalRootOf(); if (jr) clearJournalEntry(jr, path); }
        if (autoSaveTimerRef.current) { clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }
      }
      syncDirtyTitle();
      dirtyDecoRefreshRef.current?.();   // B68：存成＝干净了，装饰整颗清空（臂里自己判）
      if (diffOpen) setDiffBaseState(content);   // UI-110：自动保存后 diff 的“磁盘版”同步到刚落盘正文
      if (receipt.snapshot === null) flashNote(t('已保存。'));
      else flashNote(t('已保存（留档第 {n} 版）。', { n: receipt.snapshot }));
      return true;
    } catch (e) {
      // 失败：why 原文上屏；基线与 tab 前缀都不碰（洗白＝编谎）。
      setSaveErr(errorText(e));
      return false;
    }
  }, [path, flashNote, syncDirtyTitle, readDisk, doReloadFromDisk, reportDiskGone, diffOpen]);
  /** 单飞包装：同格永远只有一发写盘；排队者落定后重新取当前正文/版本。 */
  const saveDirtyNowBodyRef = useRef(saveDirtyNowBody);
  saveDirtyNowBodyRef.current = saveDirtyNowBody;
  const saveDirtyNow = useCallback((): Promise<boolean> => {
    // UI-06/108：排队时若发生过改名/路径 retarget，不能调用排队那一刻的旧闭包去写旧路径；
    // 落定后取**最新** body（当前 path/版本/冲突闸都按新渲染）。
    const next = saveChainRef.current.then(() => saveDirtyNowBodyRef.current());
    saveChainRef.current = next.catch(() => false);
    return next;
  }, []);
  // R666c（c3・另存为）：workbench.saveAs 的执行臂（菜单/键位单路从这里走，格内⛔ 再挂 keydown）。
  //  正文＝修剪后现值（与保存链同一颗微臂主人＝两张脸不成立）；落点＝宿主原生另存框
  //  （saveExportFile 那颗在册腿——两壳同形・写前快照网照罩・取消是正常下落）。
  //  根内落点＝retarget 到那颗新档（改名同一条 updateParameters 通道——编辑器不重挂、改动与光标都保；
  //  刚写盘＝存后处理整串照 saveDirtyNow 的收尾〔基线/日记/自动保存计时/标题/装饰〕）；
  //  根外落点＝**不洗白**：本窗编辑的还是原来那份，那颗的账一颗都不许动（动了＝下次 Ctrl+S
  //  自认"已存"跳过 no-op＝用户的原档从此存不上——谎比没做更坏），只交回执。
  const saveAsNow = useCallback(async (): Promise<void> => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    applyTrimTrailingWhitespace(model);
    const content = ed.getValue();
    const from = pathRef.current;
    let r;
    try {
      r = await bridgeSaveAsText(baseOf(from), content);
    } catch (e) {
      showNotice(t('另存为没写成：{msg}', { msg: errorText(e) }), { severity: 'error' });
      return;
    }
    if (r.cancelled) return;   // 取消＝用户自己的正常下落（CanvasApp 导出同一把尺），⛔ 报错⛔ 留痕
    const savedAs = r.savedAs ?? '';
    if (!savedAs) { showNotice(t('另存为没写成：{msg}', { msg: t('宿主回了"没取消"却没交出落点（这一发没写成，不算用户取消）') }), { severity: 'error' }); return; }   // 落点缺席＝程序失职句（⇔ exportUtils.saveExport 同一颗裸串主人，⛔ 第二把词条）
    // 根内外判据＝export_display_name 那颗主人（protocol.rs）：根内＝'/' 分隔相对名，根外＝绝对路径
    // （盘符 `C:` 或 UNC `//server` 打头）。
    const outside = /^[a-zA-Z]:/.test(savedAs) || savedAs.startsWith('/');
    if (outside) {
      showNotice(t('已另存为：{path}——那颗在工程外，本窗编辑的还是原来那份。', { path: savedAs }));
      return;
    }
    if (savedAs !== from) {
      props.api.updateParameters?.({ ...(props.params as Record<string, unknown>), path: savedAs });
    }
    savedVersionIdRef.current = model.getVersionId();
    baselineFpRef.current = fingerprint(content);
    if (journalTimerRef.current) { clearTimeout(journalTimerRef.current); journalTimerRef.current = null; }
    { const jr = journalRootOf(); if (jr) clearJournalEntry(jr, from); }
    if (autoSaveTimerRef.current) { clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }
    dirtyDecoRefreshRef.current?.();   // 标题由 retarget 那拍 [path] effect 重算（⛔ 此处抢写）
    flashNote(t('已另存为：{path}', { path: savedAs })
      + (r.snapshot !== null ? t('（覆盖了那份档，旧文留在第 {n} 版）', { n: r.snapshot }) : ''));
  }, [flashNote, props.api, props.params]);
  // B77：files.autoSave＝afterDelay——内容动后 1s 静止即存（VS Code 同档节拍；脏不脏 saveDirtyNow
  //  自己判〔干净＝no-op〕；写前冲突对账走既有链 ⛔ 自动保存绕过）。
  const scheduleAutoSave = useCallback(() => {
    if (editorSettingsCurrent().autoSave !== 'afterDelay') return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      // UI-109：排队后设置可能已改成 off；触发时再确认一次，绝不写用户已关掉的自动保存。
      if (editorSettingsCurrent().autoSave === 'afterDelay') void saveDirtyNow();
    }, 1000);
  }, [saveDirtyNow]);
  // UI-109：关闭/切换自动保存模式时，撤掉本格已排队的 afterDelay 计时器。
  useEffect(() => subscribeEditorSettings((shape) => {
    if (shape.autoSave === undefined || shape.autoSave === 'afterDelay') return;
    if (autoSaveTimerRef.current) { clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; }
  }), []);
  // B77：files.autoSave＝onFocusChange——本格从活动退下那拍存（wasActive 账；脏不脏 saveDirtyNow 自己判）。
  const wasActiveRef = useRef(false);
  useEffect(() => subscribeFocus(() => {
    const active = !!props.api.isActive;
    if (wasActiveRef.current && !active && editorSettingsCurrent().autoSave === 'onFocusChange') {
      void saveDirtyNow();
    }
    wasActiveRef.current = active;
  }), [saveDirtyNow, props.api]);
  // B77 补：onFocusChange 的另一半——**窗口失焦**（alt-tab 出窗/点到别的应用）也存。
  //  VS Code 的 focus change 含 workbench blur；wasActive 只盖「格间切换」那一半——出窗那拍
  //  面板在 dockview 里并不退活动，旧形漏存（失焦回来崩溃＝靠日记兜〔B76〕，不如照语义存掉）。
  //  活动格才接这枪（多格并存 ⛔ 一键存两份——与 Ctrl+S 的 isActive 判据同族）。
  useEffect(() => {
    const onBlur = () => {
      if (editorSettingsCurrent().autoSave !== 'onFocusChange') return;
      if (!props.api.isActive) return;
      void saveDirtyNow();
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [saveDirtyNow, props.api]);
  /** B68「保存覆盖磁盘」＝既有保存臂（⛔ 第二条写链）＋存成才换基准（存败基线不动——洗白＝编谎）。
   *  ⚠ 定义刻意在 saveDirtyNow 之后（const TDZ——引用提前＝渲染期 ReferenceError）。 */
  const saveOverDisk = useCallback((): void => {
    void saveDirtyNow().then((ok) => { if (ok) void refreshDiffBase(); });
  }, [saveDirtyNow, refreshDiffBase]);
  // R370：Ctrl+S 存盘（window keydown，照 CanvasApp Ctrl+F 的挂法）。两层让路：
  //  ① 普通输入面（对话框 input/下拉）焦点时这枪不归编辑器——⛔ 双层 preventDefault 炸输入；
  //    Monaco 的输入面本身也是 <textarea>（IME inputarea）——认 .monaco-editor 放行（编辑器里的
  //    Ctrl+S 恰是主战场，让掉＝快捷键永远打不响）。
  //  ② 多源码格并存：只存**活动 tab**（props.api.isActive——⛔ 别格的枪这格接＝一键存两份）。
  //  Monaco 缺省没绑 Ctrl+S＝键冒得到 window；干净＝no-op（不写同文），脏＝存。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
      // R516·U6：Alt/Shift 修饰在枪上＝别的键（Ctrl+Alt+S＝Windows AltGr 出 S、Ctrl+Shift+S＝
      // 另存为位）——与注册表对齐 ⛔ 吃。AltGr 报 ctrl+alt 双修饰，只认纯 Ctrl/Cmd+S。
      if (e.altKey || e.shiftKey) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'SELECT')) return;
      if (tgt && tgt.tagName === 'TEXTAREA' && !tgt.closest('.monaco-editor')) return;
      if (!props.api.isActive) return;
      e.preventDefault();
      void saveDirtyNow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saveDirtyNow, props.api]);
  // 编辑器挂载：正文到手才建（Monaco 动态载入）；卸载即销毁（⛔ 编辑器挂后台）。
  // ⚠ deps 刻意⛔ path：改名 retarget（updateParameters 换 params.path）⛔ 重挂编辑器——未存改动
  //   与光标都在这颗实例上；语言重指走 [path] effect 的 setModelLanguage（改后缀改名）。
  useEffect(() => {
    if (body === null) return;
    let live = true;
    let ed: MonacoEditorInstance | null = null;
    let changeSub: { dispose(): void } | null = null;
    let markSub: { dispose(): void } | null = null;      // R415：配置档那条红线的重算订阅
    let cursorSub: { dispose(): void } | null = null;    // B1：光标→状态栏 Ln/Col 刷新拍
    let markTimer: ReturnType<typeof setTimeout> | null = null;
    let decoTimer: ReturnType<typeof setTimeout> | null = null;   // B68：脏差异防抖计时
    let decoSub: { dispose(): void } | null = null;               // B68：脏差异内容订阅
    let fsOffDeco: (() => void) | null = null;                    // B68：脏差异外部变动拍退订
    let wheelOff: (() => void) | null = null;                     // B71：Ctrl+滚轮缩放监听的拆卸臂
    let pasteKeyOff: (() => void) | null = null;                  // B79：粘贴接管 capture 键监听的拆卸臂
    let vsTimer: ReturnType<typeof setTimeout> | null = null;     // B80：viewState 记账防抖
    let scrollSub: { dispose(): void } | null = null;             // B80：滚动订阅（记账拍之一）
    void loadMonaco().then((monaco) => {
      const host = hostRef.current;
      if (!live || !host) return;
      // B78：model 按 path 命名 uri 台账复用——**干净关 tab 再开，Ctrl+Z 还回得去**（VS Code 语义：
      //  model 不随 tab 销毁，undo 栈挂在 model 上〔undoRedoService per-model〕）。旧形
      //  create(host, {value})＝editor owns model（Monaco standalone 源码 _ownsModel→dispose 链），
      //  关格即销 model＝undo 随毁、重开新 model 必空——「保存后关 tab 重开想撤销」这条 VS Code
      //  日常路整面没有。显式传 model ⇒ owns=false ⇒ 关格 cleanup 的 ed.dispose() ⛔ 连带销。
      //  命中但内容≠盘版（关期间外部改盘／脏关弃 buffer）＝setValue 跟盘（undo 重置＝弃语义正解）；
      //  换根整清在 applyRootSwap（旧根 model 全是死内容）。
      const uri = monaco.Uri.file(path);
      let textModel = monaco.editor.getModel(uri);
      if (textModel) {
        if (textModel.getValue() !== body) textModel.setValue(body);
      } else {
        textModel = monaco.editor.createModel(body, langOf(path), uri);
      }
      ed = monaco.editor.create(host, {
        model: textModel,
        theme: monacoThemeForDataset(document.documentElement.dataset.ideTheme),
        // R370 改判（旧钉「只读格」）：只读是 R367 的诚实中间态不是永久需求——写链（脏标记＋Ctrl+S
        // 落盘）接通后源码格＝真编辑器；改判 why 在 ideShell.test ⑤/⑩。
        // R415 那半格例外＝`.vv` 族三名（api.json／api.grants.json＋#148 那颗声明档——R416 扩入）：
        // 跳目录闸把**写侧**整棵 `.vv/` 挡着（审计账与授权档住在同一棵树，那颗闸保的是它自己——
        // R390 补闸的原文），所以这里给的是**看得懂、但存不回去**的一颗：⛔ 给一张按 Ctrl+S 才说
        // "存不了"的可编辑脸，一律呈成只读＋档头一句 why（写链要接进来＝先给那颗闸长出"调用方身份"
        // 的证据，登记在 #202 后半）。层表 `.verilogviz.json`（R416）⛔ 在这名单里——它不在被挡的
        // 树里，是真编辑器（"保存前校验"正主）。
        readOnly: isReadonlyConfigDoc(path),
        // R415 随行（读 Monaco 的选项默认值读出来的，⛔ 靠"线应该画得上"猜）：那颗默认是
        // `editable`＝只读格里**不画**校验波浪线。两颗配置档正好落在那张只读脸上，
        // 不写明这颗＝整条红线腿在真机上安静地什么都没画（本仓那一族："接线全绿而屏幕上没有"）。
        renderValidationDecorations: 'on',
        automaticLayout: true,
        // B7b：建格铺全局视觉档——字号＝基准 14＋缩放差（⛔ 写死 14）；缩略图档缺席＝开（VS Code 缺省）。
        // B77：设置族优先（editor.* 在场＝它，缺席＝档/壳缺省——设置是项目级显式）。
        fontSize: editorSettingsCurrent().fontSize ?? (BASE_FONT_SIZE + readFontZoom()),
        minimap: { enabled: editorSettingsCurrent().minimap ?? readMinimapPref() ?? true },
        lineHeight: editorSettingsCurrent().lineHeight ?? 19,
        fontFamily: editorSettingsCurrent().fontFamily?.trim() ? editorSettingsCurrent().fontFamily : "'Consolas', 'Cascadia Mono', 'JetBrains Mono', monospace",
        // B77：自动换行设置档（⛔ 吃 Monaco 缺省——设置族/切换臂两套对表）。
        wordWrap: editorSettingsCurrent().wordWrap ?? 'off',
        // B13：内核手感族**显式写死**（⛔ 吃 Monaco 缺省——版本升级改缺省＝手感悄悄漂移，钉在
        //   editorFeel.test）。全照 VS Code 缺省/手感：全行高亮（含行号槽＝'all'，Monaco 缺省
        //   只正文带）、彩色括号对＋括号对参考线、括号匹配、折叠（悬停出折钮）、选中词同文件
        //   其他出现高亮（occurrencesHighlight＝语义高亮的低配真源，Verilog 没语言服务器时这颗
        //   是「点信号名看全文件」的主力）、选区高亮、黏着滚动（长文件滚到底 module 头钉顶——
        //   档缺席＝开〔VS Code 1.70+ 缺省〕）。
        renderLineHighlight: 'all',
        bracketPairColorization: { enabled: true },
        guides: { indentation: readIndentGuidesPref() ?? true, bracketPairs: true },
        matchBrackets: 'always',
        folding: true,
        showFoldingControls: 'mouseover',
        occurrencesHighlight: 'singleFile',
        selectionHighlight: true,
        stickyScroll: { enabled: readStickyScrollPref() ?? true },
        // B71：多光标族显式钉（B13 同款纪律——⛔ 吃 Monaco 缺省漂移）：Alt+点击加光标＝缺省 'alt'
        //  显式写死；Ctrl+D 选下一个相同词／双击选词／三击选行／Shift+Alt+拖出列选择＝Monaco 原生
        //  绑定在册（multicursor.js/folding.js 实读锚在 editorBasics.test——原生件无配置面，
        //  钉的是「上游默认没改、也没被我们关掉」）。
        multiCursorModifier: 'alt',
        // B71：列选择模式铺档（缺省 false＝VS Code 缺省〔键盘列选 Ctrl+Shift+Alt+方向键按这颗闸〕）。
        columnSelection: readColumnSelectionPref() ?? false,
        // B47：显示空白字符铺档（缺省 false＝'selection'〔VS Code/Monaco 缺省〕；档真＝'all'）。
        // B77：editor.renderWhitespace 设置优先（同族对表）。
        renderWhitespace: ((editorSettingsCurrent().renderWhitespace ?? readRenderWhitespacePref() ?? false) ? 'all' : 'selection'),
      });
      editorRef.current = ed;
      // B71：Ctrl+滚轮＝编辑器字体缩放（VS Code editor.mouseWheelZoom 手感）。⛔ 用 Monaco 那颗原生
      //  option：它是 per-instance 缩放、与本壳全局 fontZoom 档（BASE_FONT_SIZE＋差）＝两颗真源必打架；
      //  这里在 host 捕获段拦 wheel 驱 fontZoom——一颗真源、全格同缩放、记档给未来格。
      //  capture＋stopPropagation：抢在 Monaco 内层滚动监听之前吞掉（冒泡段再拦＝缩放与滚动一起发生）。
      const onWheelZoom = (e: WheelEvent): void => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        fontZoom(e.deltaY < 0 ? 1 : -1);
      };
      host.addEventListener('wheel', onWheelZoom, { capture: true, passive: false });
      wheelOff = () => host.removeEventListener('wheel', onWheelZoom, true);
      // B66：F12（定义）／Shift+F12（引用）键位走自建 Peek 浮层（Monaco standalone 没 VS Code Peek——
      //  父会话第四件；addCommand 覆盖本格默认绑定）。provider 照旧在册：Ctrl+Click/右键菜单/菜单命令
      //  那路不动（⛔ 全接管——另一条成熟链）；采集/会话/跳卡住 peekView 同一颗（⛔ 壳里再写判据）。
      const edCreated = ed;   // const 捕获＝闭包里保住非空收窄（let 被捕获＝TS 交回 null 并集）
      ed.addCommand(monaco.KeyCode.F12, () => { void openPeekAtCursor('definition', props.api.id, edCreated, host, pathRef.current); });
      ed.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.F12, () => { void openPeekAtCursor('references', props.api.id, edCreated, host, pathRef.current); });
      // B79：编辑器粘贴整面接管（真机取证在案——wv2 的 clipboard-read 是 **prompt 悬挂态**〔Tauri
      //  侧没有 PermissionRequested 应答者＝readText 永不结算〕＋execCommand('paste')=false ⇒
      //  Monaco 内建 Ctrl+V 静默什么都不粘〔复制 writeText 是 granted＝能出不能进的半面〕）。
      //  接管形＝**host capture keydown**（⛔ addCommand 抢键：Monaco 内建 paste 的 keybinding 先
      //  注册先服务，addCommand 同键压不住——T3 真机取证）。Ctrl/Cmd+V（Shift 同吃——本壳粘贴只有
      //  纯文本一条链）拦下＝桥读系统剪贴板（t3 的 bridgeClipboardReadText——原生臂无权限病）＋
      //  executeEdits 一次插入（一次 undo 单位；顺带绕开 IME commit 链的大文本逐字符慢）。
      //  非桌面壳（浏览器/扩展宿主有自己的剪贴板链）⛔ 接管——Monaco 原链在那是通的。
      if (isDesktopShell()) {
        const onPasteKey = (e: KeyboardEvent): void => {
          if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
          if (e.key !== 'v' && e.key !== 'V') return;
          // R516·U3：Monaco 小部件输入面（find 框 input/rename 框/F2 改名）让路——
          //  ⛔ 桥读剪贴板＋executeEdits 落正文（压 undo stop＝下次 Ctrl+S 落盘带脏）；
          //  主输入面 textarea.inputarea 不让（要粘的那颗）。
          if (monacoWidgetInput(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
          void (async () => {
            try {
              const r = await bridgeClipboardReadText();
              if (!r.text) return;   // 空剪贴板＝VS Code 同款 no-op（⛔ 报错脸——没东西可粘不是错）
              const sel = edCreated.getSelection();
              if (!sel) return;
              edCreated.executeEdits('vvh-paste', [{ range: sel, text: r.text, forceMoveMarkers: true }]);
              edCreated.pushUndoStop();
            } catch (err) { showNotice(t('没能读出剪贴板：{msg}', { msg: errorText(err) }), { severity: 'error' }); }
          })();
        };
        host.addEventListener('keydown', onPasteKey, true);
        pasteKeyOff = () => host.removeEventListener('keydown', onPasteKey, true);
      }
      // B2b/B2c：建格铺记忆——语言覆盖（按文件）＋缩进缺省（全局），先铺后注册（臂现读 model＝读到真值）。
      const model0 = ed.getModel();
      // B80：viewState 持久回放（光标/滚动/折叠——VS Code 每文件记忆对照；挂起跳转〔R384〕优先
      //  ——带着 line 开格＝用户明确跳，⛔ 拿旧记忆盖）。关格 cleanup 里最后一存＋挪动防抖记在案。
      if (pendingLineRef.current === null) {
        const vsRoot = journalRootOf();
        const vs = vsRoot ? readViewState(vsRoot, path) : null;
        if (vs) ed.restoreViewState(vs as Parameters<typeof ed.restoreViewState>[0]);
      }
      // B80：记账防抖（光标/滚动两路戳——500ms 合并〔⛔ 每挪必写：localStorage 是同步 IPC〕；
      //  现读 editorRef（⛔ 快照 ed——关格 cleanup 先一步置 null 时这枪 no-op 最安全）。
      const scheduleViewStateSave = (): void => {
        if (vsTimer) clearTimeout(vsTimer);
        vsTimer = setTimeout(() => {
          vsTimer = null;
          const root = journalRootOf();
          const edNow = editorRef.current;
          if (!root || !edNow) return;
          const vs = edNow.saveViewState();
          if (vs) writeViewState(root, pathRef.current, vs);
        }, 500);
      };
      const langOv = readLangOverride(path);
      if (model0 && langOv) monaco.editor.setModelLanguage(model0, langOv);
      // B77：tab/单位——设置族优先（editor.tabSize/insertSpaces 在场＝它），缺席＝记忆档。
      const tsPref = editorSettingsCurrent().tabSize ?? readTabSizePref();
      if (model0 && tsPref !== null) model0.updateOptions({ tabSize: tsPref });
      // B21：单位缺省同点铺（tabSize 同族——档缺席＝Monaco 缺省〔空格〕原样，⛔ 写死第二份缺省）。
      const isPref = editorSettingsCurrent().insertSpaces ?? readInsertSpacesPref();
      if (model0 && isPref !== null) model0.updateOptions({ insertSpaces: isPref });
      // B77：detectIndentation（缺省开〔VS Code 同〕——**没有**显式宽度（设置或记忆）才猜；
      //  猜不出＝不动〔⛔ 拿猜的当真理乱动用户档〕）。
      if (model0 && (editorSettingsCurrent().detectIndentation ?? true)
        && editorSettingsCurrent().tabSize === undefined && tsPref === null) {
        const guess = guessIndentation(model0.getValue());
        if (guess) model0.updateOptions({ tabSize: guess.tabSize, insertSpaces: guess.insertSpaces });
      }
      // 块⑤：工作台焦点台账注册（AIPanel 发话时现问「当前文件/选区」；关格注销在本 effect 的 cleanup）。
      // path 现读 pathRef（改名 retarget ⛔ 快照）；空选区（光标没框字）＝null——「打开着」与「框了一段」分得开。
      // B1：台账扩三臂——cursor/lineCount 现读（状态栏 Ln/Col＋Go to Line 范围提示），revealLine
      //   ＝Go to Line 执行臂（跳完夺回编辑器焦点——用户从状态栏/面板点来，不回焦＝继续敲键打错地方）。
      // B2b/B2c：再扩四臂——language/setLanguage（语言模式读切）＋tabSize/setTabSize（缩进宽度读切），
      //   切完 notifyFocus＝状态栏读数当场换（⛔ 等下一拍）。
      registerSourceEditor(props.api.id, {
        path: () => pathRef.current,
        selection: () => {
          const sel = ed?.getSelection() ?? null;
          const model = ed?.getModel() ?? null;
          if (!sel || !model || sel.isEmpty()) return null;
          return clipSelectionText(model.getValueInRange(sel), sel.startLineNumber, sel.endLineNumber);
        },
        // 75-1：状态栏「选中 N」吃**原始长度**——⛔ 从 selection().text.length 量（那颗要么
        //  2000 帽截断、要么整段正文复制一遍）；Monaco 的计数臂不建字符串。
        selectionLength: () => {
          const sel = ed?.getSelection() ?? null;
          const model = ed?.getModel() ?? null;
          if (!sel || !model) return null;
          return sel.isEmpty() ? 0 : model.getValueLengthInRange(sel);
        },
        cursor: () => { const p = ed?.getPosition() ?? null; return p ? { line: p.lineNumber, column: p.column } : null; },
        lineCount: () => ed?.getModel()?.getLineCount() ?? null,
        revealLine: (ln, col) => {
          if (!ed) return;
          ed.focus();
          ed.setPosition({ lineNumber: ln, column: col ?? 1 });
          ed.revealLineInCenter(ln);
          notifyFocus();
        },
        language: () => ed?.getModel()?.getLanguageId() ?? null,
        setLanguage: (lang) => { const m = ed?.getModel(); if (m) { monaco.editor.setModelLanguage(m, lang); notifyFocus(); } },
        tabSize: () => ed?.getModel()?.getOptions().tabSize ?? null,
        setTabSize: (n) => { ed?.getModel()?.updateOptions({ tabSize: n }); notifyFocus(); },
        // B17：缩进单位与行尾两臂（状态栏右簇读切——setEOL 是全文档统一＝真编辑〔VS Code 同款标脏〕）。
        insertSpaces: () => ed?.getModel()?.getOptions().insertSpaces ?? null,
        // B21：单位切臂（只改选项〔后续输入按新档〕——⛔ 转写存量文档）。
        setInsertSpaces: (on) => { ed?.getModel()?.updateOptions({ insertSpaces: on }); notifyFocus(); },
        eol: () => { const e = ed?.getModel()?.getEOL(); return e === undefined || e === null ? null : e === '\r\n' ? 'CRLF' as const : 'LF' as const; },
        setEol: (next) => {
          const m = ed?.getModel();
          if (!m) return;
          // Monaco 分型：model.setEOL 吃 EndOfLineSequence（LF=0/CRLF=1——⛔ DefaultEndOfLine，
          //   那颗是 createModel 的建模型，TS 当场拒）。
          m.setEOL(next === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
          notifyFocus();
        },
        // B73：编码两臂（BOM＝正文首字符，**正文即真源**——⛔ 另养 per-panel 状态第二颗真源〔父会话
        //  第二件「别造假读数」：探测面只有 BOM，档只有两档，why 见 fileEncoding 头注〕）。
        //  切换＝一次真编辑（插/删首字符——标脏/可 Ctrl+Z 撤销/保存链与外部对账链自然接手，
        //  「保存时生效」由此免费成立）；applyEdits 是标准编辑路径（进 undo 栈）。
        encoding: () => {
          const m = ed?.getModel();
          if (!m) return null;
          return detectEncodingOf(m.getLineContent(1));
        },
        setEncoding: (next) => {
          const m = ed?.getModel();
          if (!m) return;
          const has = detectEncodingOf(m.getLineContent(1)) === 'utf-8-bom';
          if (next === 'utf-8-bom' && !has) m.applyEdits([{ range: new monaco.Range(1, 1, 1, 1), text: BOM_CHAR }]);
          else if (next === 'utf-8' && has) m.applyEdits([{ range: new monaco.Range(1, 1, 1, 2), text: '' }]);
          notifyFocus();
        },
        // B18：转到符号执行臂（palette 来路先回焦再 trigger——quickOutline 是 Monaco 内建命令）。
        quickOutline: () => {
          if (!ed) return;
          ed.focus();
          ed.trigger('keyboard', 'editor.action.quickOutline', null);
        },
        // B38：内建动作执行臂（foldAll/unfoldAll/jumpToBracket 族——getAction().run() 官方缝；
        //  动作不在（Monaco 版本差异）＝静默 no-op，「格有没有臂」由台账层分说）。
        runAction: (actionId) => { const a = ed?.getAction(actionId); if (a) void a.run(); },
        saveAs: () => saveAsNow(),   // R666c（c3）：workbench.saveAs 的落点（壳经 saveAsInFocus 摸这格）
        save: () => saveDirtyNow(),   // R666m（c10）：editor.save 菜单/palette 直呼臂＝Ctrl+S 同一颗主人（⛔ 抄第二份落盘链）
        // R531·U10（16 号档 P3）：夺回焦点臂——editor.find/replace 全局路的先决步（焦点在
        //  Monaco 内时 standalone 键位命中即 stopPropagation〔实读〕，命令表收到 Mod+F ＝
        //  焦点必在外〔侧栏/终端/树〕；不回焦＝查找框开进「上次焦点」而不是这颗格）。
        focus: () => { ed?.focus(); },
        // B6a：大纲解析的两臂（全文＋版本号——现读⛔ 快照）。
        text: () => ed?.getModel()?.getValue() ?? null,
        version: () => ed?.getModel()?.getVersionId() ?? null,
        // UI-38：错误边界整树卸载前的同步保命快照（只交脏缓冲；干净＝null）。
        dirtySnapshot: () => {
          const m = ed?.getModel();
          if (!m || m.getVersionId() === savedVersionIdRef.current) return null;
          return { path: pathRef.current, content: m.getValue() };
        },
        // B7b：渲染选项两臂（命令族读切——wordWrap 扁平化成 on/off：本壳只设这两档，
        //   wordWrapColumn/bounded 读不出＝按 off 念，诚实不编第三档）。
        readOptions: () => {
          if (!ed) return null;
          return {
            wordWrap: ed.getOption(monaco.editor.EditorOption.wordWrap) === 'on' ? 'on' as const : 'off' as const,
            minimap: ed.getOption(monaco.editor.EditorOption.minimap).enabled,
            fontSize: ed.getOption(monaco.editor.EditorOption.fontSize),
            // B13：两档现读（guides 是 object 型 option——读 .indentation 子键）。
            indentGuides: ed.getOption(monaco.editor.EditorOption.guides).indentation,
            stickyScroll: ed.getOption(monaco.editor.EditorOption.stickyScroll).enabled,
            // B47：空白字符档现读（'all'＝开——'selection'/'none'/'boundary' 都折成关〔族内只收两档〕）。
            renderWhitespace: ed.getOption(monaco.editor.EditorOption.renderWhitespace) === 'all',
            // B71：列选择模式档现读（布尔 option 直读）。
            columnSelection: ed.getOption(monaco.editor.EditorOption.columnSelection),
            // B77：行高/字体现读（标量 option 直读——设置族广播臂）。
            lineHeight: ed.getOption(monaco.editor.EditorOption.lineHeight),
            fontFamily: ed.getOption(monaco.editor.EditorOption.fontFamily),
          };
        },
        updateOptions: (o) => {
          if (!ed) return;
          ed.updateOptions({
            ...(o.wordWrap !== undefined ? { wordWrap: o.wordWrap } : {}),
            ...(o.minimap !== undefined ? { minimap: { enabled: o.minimap } } : {}),
            ...(o.fontSize !== undefined ? { fontSize: o.fontSize } : {}),
            // B13：object 型 option 整颗替换（⛔ 只传单键——bracketPairs 会掉回缺省 false＝
            //   「切缩进参考线把括号对参考线弄没了」的新病）。
            ...(o.indentGuides !== undefined ? { guides: { indentation: o.indentGuides, bracketPairs: true } } : {}),
            ...(o.stickyScroll !== undefined ? { stickyScroll: { enabled: o.stickyScroll } } : {}),
            // B47：布尔档 → Monaco 两档串（'all' / 'selection'——⛔ 把布尔直塞〔string 型 option〕）。
            ...(o.renderWhitespace !== undefined ? { renderWhitespace: o.renderWhitespace ? 'all' : 'selection' } : {}),
            // B71：布尔 option 直塞。
            ...(o.columnSelection !== undefined ? { columnSelection: o.columnSelection } : {}),
            // B77：标量 option 直塞（行高/字体——设置族广播）。
            ...(o.lineHeight !== undefined ? { lineHeight: o.lineHeight } : {}),
            ...(o.fontFamily !== undefined ? { fontFamily: o.fontFamily } : {}),
          });
          notifyFocus();
        },
      });
      // B1：光标挪动＝状态栏 Ln/Col 的刷新拍（⛔ 轮询）。
      // B19：同一拍顺带驱动面包屑符号段跟随（bumpCursor＝格内本地 tick，⛔ 拿全局台账读别格的光标＝错位）。
      // B80：同一拍戳 viewState 记账防抖（光标/滚动两路——⛔ 每挪必写〔localStorage 同步 IPC〕）。
      cursorSub = ed.onDidChangeCursorPosition(() => { notifyFocus(); bumpCursor(); scheduleViewStateSave(); });
      scrollSub = ed.onDidScrollChange(() => { scheduleViewStateSave(); });
      // 已存基线＝建格那一刻的版本号（正文刚从盘上读进来＝干净）；内容一动对基线重算 tab 前缀。
      // B6a：同一枪顺带给大纲发刷新拍（⛔ 第二处 onDidChangeModelContent 订阅）。
      const model = ed.getModel();
      savedVersionIdRef.current = model ? model.getVersionId() : null;
      // B76：恢复格＝基线不落（null ≠ 任何版本号＝恒脏——存盘那拍才落基线；restoreMark 消费即止）。
      if (restoreMarkRef.current) { savedVersionIdRef.current = null; restoreMarkRef.current = false; }
      changeSub = ed.onDidChangeModelContent(() => { syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync(); scheduleAutoSave(); });   // B19：内容变＝模块清单变＝符号段同拍换；B76：同拍驱日记防抖；B77：同拍驱自动保存防抖
      // B68：脏差异标记（gutter 色条＋行背景——当前 buffer ⇄ 磁盘版；LCS/装饰算子住 dirtyDiff 纯件）。
      //  刷新四拍：内容变（300ms 防抖）／保存成功／重载落盘（两臂尾调 ref）／外部变动拍（onFsTick——
      //  干净时整颗清空〔读盘在途存了＝赛回清空，不画旧账〕）。
      const refreshDirtyDeco = (): void => {
        const m2 = edCreated.getModel();
        if (!m2) return;
        if (m2.getVersionId() === savedVersionIdRef.current) {
          dirtyDecoRef.current = edCreated.deltaDecorations(dirtyDecoRef.current, []);
          return;
        }
        // B79：超帽文件⛔ 读盘——lineDiff 本来就拒（DIFF_LINE_CAP 档头在案），但 readDisk 是
        // 全文 IPC（500KB/300ms 防抖连发），大文件下边敲边空转；帽判前置，装饰清空与超帽语义同。
        if (m2.getLineCount() > DIFF_LINE_CAP) {
          dirtyDecoRef.current = edCreated.deltaDecorations(dirtyDecoRef.current, []);
          return;
        }
        void readDisk().then((disk) => {
          const m3 = edCreated.getModel();
          if (!live || !m3) return;
          if (m3.getVersionId() === savedVersionIdRef.current) {
            dirtyDecoRef.current = edCreated.deltaDecorations(dirtyDecoRef.current, []);
            return;
          }
          const decos = decorationsFromDiff(lineDiff(disk, m3.getValue()), m3.getLineCount()).map((d) => ({
            range: new monaco.Range(d.line, 1, d.line, 1),
            options: {
              isWholeLine: true,
              linesDecorationsClassName: `vv-dd-gutter-${d.kind}`,
              className: d.kind === 'delete' ? 'vv-dd-line-del-anchor' : `vv-dd-line-${d.kind}`,
            },
          }));
          dirtyDecoRef.current = edCreated.deltaDecorations(dirtyDecoRef.current, decos);
        }).catch(() => { /* 读不出＝上批原样（外部改动链已照实报） */ });
      };
      dirtyDecoRefreshRef.current = refreshDirtyDeco;
      decoSub = edCreated.onDidChangeModelContent(() => {
        if (decoTimer) clearTimeout(decoTimer);
        decoTimer = setTimeout(refreshDirtyDeco, 300);
      });
      fsOffDeco = onFsTick(() => {
        const m4 = edCreated.getModel();
        if (m4 && m4.getVersionId() !== savedVersionIdRef.current) dirtyDecoRefreshRef.current?.();
      });
      syncDirtyTitle();
      // R415／W4 前半→R416 扩全：四颗配置档（`.vv` 三名＋任意目录的层表 `.verilogviz.json`）一开格
      // 就画线，之后每敲 600ms 折一次——⛔ 每键一枪，也⛔ 等用户按保存才发现"我改的这句不会生效"。
      // 判据⛔ 在这里复写：宿主那颗 `checkConfigText` 交回的 notes 就是运行期读盘时同一批主人
      // （api/grants 那对 fold；层表的 bindings_chain／doc_role_of）算出来的句子；本格只管**落到
      // 哪一行**与多红（R416 起每句告警带自己的严重度，⛔ 在这再猜）。
      if (isCheckableConfigDoc(path)) {
        // 逐枪编号：600ms 那拍与上一拍的应答谁先到没有保证——按**旧正文**算出的行号画到**新正文**上
        // ＝把上一拍的话指给用户看（本仓那一族："报的是上一条的值"）。晚到的应答整颗丢掉，等下一拍。
        let chkSeq = 0;
        const runCheck = () => {
          const m = ed?.getModel();
          if (!m) return;
          const text = m.getValue();
          const myId = ++chkSeq;
          bridgeCheckConfigText(path, text)
            .then((r) => {
              const mm = ed?.getModel();
              if (!live || !mm || myId !== chkSeq) return;   // 卸载竞态／已有更新的一拍在途：⛔ 画旧读数的线
              // R417／W4 收尾：同一颗 marks 两处消费——问题面板的活账（configProblems 那本
              // store）先入账、Monaco 波浪线后画；面板⛔ 自己再发一枪 checkConfigText＝第二份判据。
              const marks = notesToMarks(text, r.notes);
              publishConfigProblems(path, marks);
              monaco.editor.setModelMarkers(mm, 'vv-config', marks.map((k) => ({
                severity: k.error ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
                message: k.message,
                startLineNumber: k.line,
                startColumn: k.column,
                endLineNumber: k.line,
                endColumn: k.endColumn,
              })));
              setCfgErr(null);
            })
            .catch((e) => { if (live && myId === chkSeq) setCfgErr(errorText(e)); });   // 失败脸同样只报**最新那一拍**的（旧拍的错顶掉新的红线＝假脸）
        };
        runCheck();
        markSub = ed.onDidChangeModelContent(() => {
          if (markTimer) clearTimeout(markTimer);
          markTimer = setTimeout(runCheck, 600);
        });
      }
      // R384：建格晚于跳转请求（正文异步装载）——挂起的那行在这里兑现（C1 起列号一起兑现）。
      if (pendingLineRef.current !== null) {
        const g = pendingLineRef.current;
        pendingLineRef.current = null;
        ed.revealLineInCenter(g.line);
        ed.setPosition({ lineNumber: g.line, column: g.column });
      }
    });
    return () => { live = false; changeSub?.dispose(); markSub?.dispose(); cursorSub?.dispose(); scrollSub?.dispose(); if (vsTimer) { clearTimeout(vsTimer); vsTimer = null; } if (markTimer) clearTimeout(markTimer); decoSub?.dispose(); fsOffDeco?.(); wheelOff?.(); pasteKeyOff?.(); if (decoTimer) clearTimeout(decoTimer); dirtyDecoRefreshRef.current = null; clearConfigProblems(path); unregisterSourceEditor(props.api.id); if (ed) { const rootF = journalRootOf(); const vsF = rootF ? ed.saveViewState() : null; if (rootF && vsF) writeViewState(rootF, pathRef.current, vsF); } ed?.dispose(); editorRef.current = null; if (journalTimerRef.current) { clearTimeout(journalTimerRef.current); journalTimerRef.current = null; } if (autoSaveTimerRef.current) { clearTimeout(autoSaveTimerRef.current); autoSaveTimerRef.current = null; } const jr = journalRootOf(); if (jr && pathRef.current && !keepJournalOnUnmount()) clearJournalEntry(jr, pathRef.current); };   // R417：tab 关掉＝那颗的告警行随之下架（没在账上＝no-op）；B76：格关＝日记摘账（缓冲已随格没了——暴毙不走这条路，日记留得住）；B80：格关＝viewState 最后一存（dispose 前——关 tab 重开回原地）
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect [body]：path 刻意不进 deps（改名 retarget ⛔ 重挂编辑器，why 见上）
  }, [body, syncDirtyTitle]);
  // R384：问题行点击→跳源码行——params.line 一变就 reveal（编辑器没建好＝挂起，建格那刻兑现）。
  // 批次 C1：搜索命中带 column（字符列，1 起；缺省 1＝老行跳形状）——column 进 deps：
  // 同一行两处命中，只变列也要重定位（⛔ 只盯 line 会把第二枪当重复吞掉）。
  const line = (props.params as { path?: string; line?: number; column?: number } | undefined)?.line ?? null;
  const column = (props.params as { path?: string; line?: number; column?: number } | undefined)?.column ?? 1;
  const pendingLineRef = useRef<{ line: number; column: number } | null>(null);
  useEffect(() => {
    if (line === null) return;
    const ed = editorRef.current;
    if (ed) {
      ed.revealLineInCenter(line);
      ed.setPosition({ lineNumber: line, column });
    } else {
      pendingLineRef.current = { line, column };
    }
  }, [line, column, body]);
  // R423：watch 拍对账（壳主 notifyFsTick 的消费端——每颗源码格自己读盘比基线指纹；推送不带路径，
  // 逐个问是唯一的办法）。抖动纪律：400ms 窗（shouldRunCheck）＋在途单腿（checkInFlightRef——在途
  // 那趟读天然读到最新盘态，连发不吃第二趟）＋弹窗在显⛔ 叠第二张（askOpenRef → recheckRef：答完
  // force 补核一拍）。干净缓冲＝直接重载（保光标/滚动）；脏缓冲＝三选一摆框。
  useEffect(() => {
    if (!path) return;
    let live = true;
    const checkDisk = async (force: boolean): Promise<void> => {
      if (!live) return;
      const ed = editorRef.current;
      const model = ed?.getModel();
      if (!ed || !model) return;                                        // 编辑器没建好/已卸＝没可对账
      if (askOpenRef.current || isCloseGuardDialogOpen()) { recheckRef.current = true; return; }   // ⛔ 叠第二张框（批次④：closeGuard dialog 在场＝模态互斥）——标「需再核实」
      if (checkInFlightRef.current) return;
      const now = Date.now();
      if (!force) {
        if (!shouldRunCheck(now, lastCheckAtRef.current)) return;
        lastCheckAtRef.current = now;
      }
      checkInFlightRef.current = true;
      let disk: string;
      try {
        disk = await readDisk();
      } catch (e) {
        checkInFlightRef.current = false;
        if (live) reportDiskGone(e);   // 批次④：三态实话＋latch（同态连拍⛔ 刷 toast，横幅常驻）
        return;                                                         // 基线不动：读不出来≠盘上变了
      }
      checkInFlightRef.current = false;
      if (!live) return;
      setDiskGone(null); diskGoneLatchedRef.current = null;             // 读回来了＝撤横幅撤 latch（下次再炸重新报）
      const fp = fingerprint(disk);
      const dirty = model.getVersionId() !== savedVersionIdRef.current;  // 脏态在读盘**之后**现读（读腿在途时用户敲了字＝⛔ 当干净整写盖掉）
      const action = decideExternalAction({ dirty, same: fp === baselineFpRef.current });
      if (action === 'none') { if (recheckRef.current) { recheckRef.current = false; void checkDisk(true); } return; }
      if (action === 'reload') await doReloadFromDisk(t('{name} 盘上已被外部修改，已重新加载。', { name: baseOf(path) }));
      else if (action === 'ask') {
        askOpenRef.current = true;
        let sel: QuickPickItem | undefined;
        try { sel = await showPick(conflictPickOptions(baseOf(path), 'watch')); }
        finally { askOpenRef.current = false; }
        if (!live) return;
        const outcome = resolveConflictChoice(sel?.id as ConflictChoice | undefined, 'watch');
        if (outcome === 'acknowledge') baselineFpRef.current = fp;      // 已知晓盘上这份：后续保存不再拦问
        else if (outcome === 'reload') await doReloadFromDisk(t('{name} 盘上已被外部修改，已重新加载。', { name: baseOf(path) }));
        // noop＝不动（下次拍再问）
      }
      if (recheckRef.current) { recheckRef.current = false; void checkDisk(true); }
    };
    const off = onFsTick(() => void checkDisk(false));
    return () => { live = false; off(); };
  }, [path, readDisk, doReloadFromDisk, reportDiskGone]);
  // R423：手动重载（editor.reload 命令→ack 总线）。只接活动格（Ctrl+S「⛔ 一键存两格」同款纪律）；
  // 干净＝静默重读，脏＝也摆三选一（keep＝noop——用户就是想看编辑器里这份；盘上有没有变都照实重载）。
  useEffect(() => {
    if (!path) return;
    let live = true;
    const off = onSourceReload((ack) => {
      if (!props.api.isActive) return;
      ack();
      const model = editorRef.current?.getModel();
      if (!model) return;
      if (model.getVersionId() === savedVersionIdRef.current) { void doReloadFromDisk(t('{name} 已重新加载。', { name: baseOf(path) })); return; }
      void (async () => {
        const sel = await showPick(conflictPickOptions(baseOf(path), 'manual'));
        if (!live) return;
        if (resolveConflictChoice(sel?.id as ConflictChoice | undefined, 'manual') === 'reload') {
          await doReloadFromDisk(t('{name} 已重新加载。', { name: baseOf(path) }));
        }
      })();
    });
    return () => { live = false; off(); };
  }, [path, props.api, doReloadFromDisk]);
  // 主题档位跟随：IdeShell 切 dataset，这里盯住属性变化跟着切 Monaco 主题（双主题同源）。
  useEffect(() => {
    const obs = new MutationObserver(() => {
      if (!editorRef.current) return;
      void loadMonaco().then((m) => m.editor.setTheme(monacoThemeForDataset(document.documentElement.dataset.ideTheme)));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ide-theme'] });
    return () => obs.disconnect();
  }, []);
  // B68：渲染期脏读数（bumpCursor 拍重渲染——⛔ React state 第二颗真源〔版本号才是真账〕）。
  const isDirtyNow = (() => {
    const m = editorRef.current?.getModel();
    return m ? m.getVersionId() !== savedVersionIdRef.current : false;
  })();
  // R415 只读域界读数（diff 动作条与只读横幅共用——⛔ 第三处调用点〔钉数着两颗〕）。
  const roDoc = isReadonlyConfigDoc(path);
  return (
    <div className="vv-source-pane">
      {/* B6b：面包屑（VS Code 编辑器顶的路径段条）——本体住 Breadcrumbs.tsx；path 随改名
          retarget 现读（段条跟文件走⛔ 快照）。
          B19：符号段数据**本格**现算（⛔ workbenchFocus 全局台账——那是活动格的读数，非活动格会错位）：
          清单＝outlineRowsMemo（本格 model 版本键）；当前符号＝activeSymbolIndex（与大纲节同判据一颗）；
          跳行＝本格 editor 直操（setPosition＋revealLineInCenter＋回焦——revealLine 台账臂同形）。
          B28：显隐档渲染期现读（toggle 广播拍＝subscribeFocus→bumpCursor——⛔ 档存 state＝第二颗真源）。 */}
      {(readBreadcrumbsPref() ?? true) && (
      <Breadcrumbs path={path}
        symbols={(() => {
          const m = editorRef.current?.getModel();
          return m ? outlineRowsMemo(`sym:${pathRef.current}`, m.getVersionId(), m.getValue()) : [];
        })()}
        activeSymbol={(() => {
          const m = editorRef.current?.getModel();
          const pos = editorRef.current?.getPosition();
          if (!m || !pos) return null;
          const rows = outlineRowsMemo(`sym:${pathRef.current}`, m.getVersionId(), m.getValue());
          const idx = activeSymbolIndex(rows, pos.lineNumber);
          return idx >= 0 ? rows[idx].name : null;
        })()}
        onPickSymbol={(line) => {
          const e = editorRef.current;
          if (!e) return;
          e.focus();
          e.setPosition({ lineNumber: line, column: 1 });
          e.revealLineInCenter(line);
          notifyFocus();
        }} />
      )}
      {/* ：工具条——「编译并查看电路」把这份源码送上壳内画布格（ideBus 事件，
          单 current 主人开格；⛔ location.href 整页跳拆壳）。
          R370：先存后编——编译吃的是盘上版本，脏不先存＝静默编旧文（「编译为什么不是我刚改的」
          那族谎的预防）；存败＝错误脸在源码格说真话，画布不叫。
          用户反馈③（2026-11-16）：编译钮＝VS Code 运行钮脸——icon-only 绿 ▶ play＋tooltip/aria 话术保留；
          🔒 DOM 首位＋.vv-source-act 类不动（r164/r370/p92 活闸点 .vv-source-head .vv-source-act 首匹配＝这颗）。 */}
      <div className="vv-source-head">
        {/* 体验走查卷五 U5a：编译▶ 只对可编译域长出（.v/.sv/.vh＋.djs/.gate 沙盒域）——
            旧形对 notes.md 也摆绿▶＝点了必败的假动作（用户截图点名）。DOM 首位纪律不变：
            可编译域打开时这颗仍是 .vv-source-act 首匹配（活闸 r164/r370/p92 锚安全）。 */}
        {(isVerilogPath(path) || isSandboxPath(path)) && (
        <button type="button" className="vv-source-act vv-source-run" data-workbench-source-run
          title={t('编译并查看电路')} aria-label={t('编译并查看电路')} onClick={async () => {
            if (await saveDirtyNow()) {
              // 用户反馈⑤（2026-11-16）：编译输出进底面板 Output tab（编译直播通道）——
              // 面板跟画布同拍打开（壳侧监听开面板切 output；存败不派——画布不叫伴开也不叫）。
              window.dispatchEvent(new CustomEvent('vv-panel-focus-output'));
              requestIdeOpen({ kind: 'canvas', src: path, name: path });
            }
          }}>
          <span className="codicon codicon-play" aria-hidden="true" />
        </button>
        )}
        {/* 用户反馈③：部件绑定显眼入口——原只有资源管理器右键组/命令面板（用户原话「完全不显眼」）。
            可绑域（.v/.sv/.vh＋.djs 沙盒档）才长；走 bindingMenu openBindingPicker 同一颗两级弹窗；
            表改动→宿主 fsChanged 推送→壳 300ms 防抖 reload＝树刷新主人（onChanged 本格无树缓存可失效）。 */}
        {(isVerilogPath(path) || isSandboxPath(path)) && (
          <button type="button" className="vv-source-act vv-source-bindings" data-workbench-source-bindings
            title={t('查看部件绑定')} aria-label={t('查看部件绑定')}
            onClick={() => {
              void openBindingPicker(path, {
                note: flashNote,
                openFile: (p: string) => requestIdeOpen({ kind: 'src', path: p }),
                onChanged: () => { /* 表改动＝宿主 fsChanged→壳 reload 主人；树缓存不在这层 */ },
              }).catch((e) => { flashNote(`⚠ ${t('打开部件绑定失败：{msg}', { msg: errorText(e) })}`); });
            }}>
            <span className="codicon codicon-link" aria-hidden="true" />{t('部件绑定')}
          </button>
        )}
        {/* B68：差异钮（脏或 diff 开着才画——干净时 buffer≡磁盘，差异视图没东西可看〔⛔ 空脸装饰〕）。 */}
        {(isDirtyNow || diffOpen) && (
          <button type="button" className="vv-source-act" data-workbench-source-diff title={diffOpen ? t('返回编辑') : t('查看与磁盘差异')}
            aria-label={diffOpen ? t('返回编辑') : t('查看与磁盘差异')}
            onClick={toggleDiff}>
            <span className="codicon codicon-diff" aria-hidden="true" />
          </button>
        )}
        {/* R370：存盘回执 transient（6s 自退——DocApp flashNote 同形）。 */}
        {note && <span role="status" data-workbench-source-note>{note}</span>}
      </div>
      {/* B68：差异动作条（diff 开着才画）——两臂走既有重载/保存主人（⛔ 第二条写链）；
          只读档 ⛔ 摆写动作（写侧闸挡着，摆了也是拒单〔R415 同族诚实脸〕）。 */}
      {diffOpen && (
        <div className="vv-diff-bar" data-workbench-diff-bar>
          <button type="button" className="vv-source-act" data-workbench-diff-back onClick={toggleDiff}>
            <span className="codicon codicon-arrow-left" aria-hidden="true" />{t('返回编辑')}
          </button>
          <span className="vv-diff-bar-gap" />
          {!roDoc && (
            <>
              <button type="button" className="vv-source-act" data-workbench-diff-revert onClick={revertFromDisk}>
                <span className="codicon codicon-discard" aria-hidden="true" />{t('放弃改动恢复磁盘版')}
              </button>
              <button type="button" className="vv-source-act" data-workbench-diff-save onClick={saveOverDisk}>
                <span className="codicon codicon-save" aria-hidden="true" />{t('保存覆盖磁盘')}
              </button>
            </>
          )}
          <button type="button" className="vv-source-act" data-workbench-diff-refresh title={t('刷新基准')} aria-label={t('刷新基准')}
            onClick={() => void refreshDiffBase()}>
            <span className="codicon codicon-refresh" aria-hidden="true" />
          </button>
        </div>
      )}
      {/* R370：保存失败错误脸（住到存成——基线与 tab 前缀同进退，⛔ 洗白）。 */}
      {saveErr && <IdeError error={saveErr} context="editor" title={t('没能保存（编辑器里这份还没落盘）')} action={t('编辑器里这份还在；检查磁盘空间和写入权限后，再按 Ctrl+S 重试。')} compact data-workbench-source-save-error="" />}
      {/* R415：读数腿炸了＝画不出红线，明说这一格（⛔ 把"我读不到"演成"你没有错"） */}
      {cfgErr && <IdeError error={cfgErr} context="editor" title={t('红线读不到')} compact data-workbench-source-config-error="" />}
      {/* 批次④：盘上这份读不回来了（删/目录/二进制）——常驻横幅（toast 会自退，这脸不撤到读回为止）。 */}
      {diskGone && <IdeError error={diskGone.msg} context="editor" title={t('盘上这份文件读不出来了')} compact data-workbench-source-disk-gone="" />}
      {/* R415：`.vv` 族三名在本壳只读（写侧那颗跳目录闸为的是同一棵树里的审计账与授权档——
          R416 声明档并入），先把这件事说明白再让人去按 Ctrl+S——指的那条路是树上已经有的那颗钮，
          ⛔ 编一条新机制。层表⛔ 在这（可编辑——"保存前校验"正主）。 */}
      {roDoc && <p className="d" data-workbench-source-config-readonly>{t('这颗档在桌面壳里只读：写那一侧的闸保护同一棵树里的审计账与授权档。红线照样画；要改就右键这颗→「在文件管理器里显示」。')}</p>}
      <div className="vv-source" data-workbench-source ref={hostRef} style={diffOpen ? { display: 'none' } : undefined}>
        {err
          ? <IdeError error={openErrMsg(err)} context="editor" title={t('文件打开失败')} data-workbench-source-error="" />
          : body === null
            ? <p className="d" role="status" aria-live="polite">{t('读取中…')}</p>
            : null}
      </div>
      {/* B68：差异宿主（diff 开着才挂——主编辑器 display:none 保住〔state/光标不丢〕；DiffEditor
          生命周期的进出走上面 effect）。 */}
      {diffOpen && <div className="vv-diff-host" data-workbench-diff-host ref={diffHostRef} />}
      {/* B66：Peek 浮层（按 originId 认领——锚点是 pane 坐标系，挂错格＝错位到别的分栏）。 */}
      <PeekOverlay panelId={props.api.id} />
    </div>
  );
}

/** R584：坞格标题的**翻新臂**。标题字串在 `addPanel`／布局回放那一刻算一次（`:1598/:2262/:2341/:2913/:2923`），
 *  而 t() 只在调用期读档 ⇒ 换语言后已挂的 tab 脸停在旧档（真窗实测：切 en 后菜单栏已 `File/View/Terminal/Help`，
 *  AI 坞 tab 照念「AI 面板」）——违 R245／#172「即时换语言、⛔ 重载、面板开合全保留」。
 *  两处同一把锁：① 标题字串只算一次；② 上游 tab 组件把 `messages` 存在 `init`（`dockview-react.js:12390`），
 *  只在 `init` 与 `onDidTitleChange` 时 `render()` 写 aria-label（`:12401/:12408`）⇒ 换档⛔ 重画。
 *  修＝换档一拍 setTitle：标题翻新顺带把第三方 aria-label 一起翻新（⛔ 自己摸 DOM 写属性＝第二份实现）。
 *  ⚠ **必须自己订阅换档**：坞格内容由 dockview 用 portal 挂在网格自己的 React 树里，⛔ 吃入口根
 *  `LocaleLive` 那次整树重渲染（第一版只有 `useEffect` 无订阅，真窗复验＝切 en 后 tab 脸照旧，实测证伪后补）。
 *  纪律＝标题主人只有格自己这颗臂（同 `:625`「⛔ 两处各写一遍 setTitle」）；每拍比一次、变了才写。 */
function useDockTitle(api: IDockviewPanelProps['api'] | undefined, title: string): void {
  useLocale();   // 换档⇒这颗坞格重渲染⇒下面的 title 是新档算出来的
  useEffect(() => {
    if (api && api.title !== title) api.setTitle(title);
  });
}

/** 欢迎格：Home 整颗复用（hero「打开工程文件夹…」等全在——欢迎页的锚一颗不少）。 */
function WelcomePanel(props: IDockviewPanelProps) {
  useDockTitle(props.api, t('欢迎'));
  return <div className="vv-welcome"><Home /></div>;
}

const canvasOpenFilesRef: { current: (() => void) | null } = { current: null };

/** 画布格（R367／#202）：CanvasApp 整颗进壳。⚠ 渲染体内**同步** setSrcOverride——嵌进面板的窗
 *  改不了自己的 location.search，编译目标由宿主塞内存覆盖值交（srcParam() 有覆盖直回）；父渲染体
 *  先于子 effect ⇒ 覆盖必须发生在渲染期（⛔ 塞 effect＝晚一拍，CanvasApp 首帧拿到旧 src）。
 *  key={src ?? ''}：换源＝旧画布整颗卸掉重挂→CanvasApp 自动重编译新 src；''＝空白画布。 */
function CanvasPanel(props: IDockviewPanelProps) {
  const src = (props.params as { src?: string | null } | undefined)?.src ?? null;
  // R473（#202 用户报障④）：nonce＝「编译并查看电路」每次派发的新值（openCanvas retarget 每次现造）
  // ——同 src 再按也强制重算闭包（绑定表改没改都现判），⛔ 旧图旧错挂着冒充编译结果。
  const nonce = (props.params as { nonce?: number } | undefined)?.nonce;
  setSrcOverride(src);
  // paneActive＝Ctrl+F 部件搜索的分流信号（isCanvasFindKey——⛔ 全窗口拦：本格不在活动时焦点在
  //  树/别格按 Ctrl+F 也弹部件搜索＝抢别格的枪；⇔ SourcePanel 的 isActive 同款房规）。
  return (
    <div className="ide-panel-host" data-workbench-panel-canvas>
      {/* R466（用户验收①⑥）：embedded＝壳内面板画布——画布自带的浮动 AI 球（agent-entry）与
          设置浮钮（SettingsDock）都是**独立页**的脸；进壳后 AI 走壳 AI 面板（活动栏/查看菜单/
          命令面板三路）、设置走顶部菜单（文件▸设置 Mod+,）与活动栏齿轮——⛔ 浮球/浮钮回潮。 */}
      <CanvasApp key={src ?? ''} paneActive={!!props.api.isActive} embedded compileNonce={nonce}
        onOpenSourcePicker={() => canvasOpenFilesRef.current?.()} />
    </div>
  );
}

/** 文档格（R367／#202）：DocApp 整颗进壳，装载走宿主原通道——effect [path] 调 bridgeOpenDoc
 *  （仅桌面壳：getVsCodeApiOrNull 在场才调），失败落错误句脸（why 原句上屏，⛔ 静默白格）。
 *  ⚠ 子（DocApp）effect 先于父（DocPanel）effect 挂监听 ⇒ 宿主推回的 init 信封接得住；
 *  StrictMode 双挂下重复调 bridgeOpenDoc 无害（宿主幂等）。 */
function DocPanel(props: IDockviewPanelProps) {
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const saveRef = useRef<(() => Promise<boolean>) | null>(null);
  const path = (props.params as { path?: string } | undefined)?.path ?? '';
  // host.openDoc 对同一路径重开时，updateParameters({path}) 与旧值相同，effect 不会重跑，
  // DocApp 会停在上一份（可能是空/失败）文档上。nonce 强制每次显式开档都重新走一遍 init。
  const openNonce = (props.params as { nonce?: number } | undefined)?.nonce;
  // UI-PENDING-61-2：DocApp 的脏态投影到 tab 标题（`● ` 前缀＝closeGuard 的通用判据），
  // 并把保存代理登记给 closeGuard（文档格没有 Monaco model，⛔ 走 Ctrl+S 合成）。
  const onDirtyChange = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);
  const onSaveReady = useCallback((save: (() => Promise<boolean>) | null) => {
    saveRef.current = save;
  }, []);
  useEffect(() => {
    const base = baseOf(path);
    props.api.setTitle((dirty ? '● ' : '') + base);
  }, [dirty, path, props.api]);
  useEffect(() => registerDocDirty(props.api.id, {
    dirty: () => dirtyRef.current,
    save: () => saveRef.current?.() ?? Promise.resolve(!dirtyRef.current),
  }), [props.api.id]);
  useEffect(() => {
    if (!path || !getVsCodeApiOrNull()) return;
    let live = true;
    setErr(null);
    bridgeOpenDoc(path).catch((e) => { if (live) setErr(errorText(e)); });
    return () => { live = false; };
  }, [path, openNonce]);
  return (
    <div className="ide-panel-host" data-workbench-panel-doc>
      {err && <IdeError error={err} context="editor" title={t('文档没能打开')} data-workbench-panel-doc-error="" />}
      {/* R466（用户验收⑥）：embedded＝壳内面板——DocApp 自带的设置浮钮（SettingsDock）是独立页的脸，
          进壳后设置走顶部菜单（文件▸设置）与活动栏齿轮，⛔ 浮钮回潮。 */}
      <DocApp embedded paneActive={!!props.api.isActive} onDirtyChange={onDirtyChange} onSaveReady={onSaveReady} />
    </div>
  );
}

/** AI 面板格（R407／I5 归位）：AIPanel 整颗进 dockview 右坞（data-workbench-ai 锚随面板走——
 *  r164 [16] 的 aux 诊断字段照读得到）；面板体满高（.ide-ai-dock），内容样式都住 AIPanel。
 *  R560：约束挂在**这颗组件的挂载臂**＝补开（addAuxPanel）与布局恢复（fromJSON）两条路都过这里；
 *  ⛔ 只钉 addAuxPanel 那一处＝拖窄窗口的用户走的正是恢复那条路，下限照旧不存在。 */
function AIPanelDock(props: IDockviewPanelProps) {
  useEffect(() => { props.api.group.api.setConstraints({ minimumWidth: AI_PANEL_MIN_WIDTH }); }, [props.api]);
  useDockTitle(props.api, t('AI 面板'));   // R584：换档翻新（tab 脸＋第三方关闭钮 aria-label）
  return (
    <div className="ide-ai-dock" data-workbench-ai>
      <AIPanel />
    </div>
  );
}

/** R407／I5：AI 面板右坞补开主人（onReady 常驻补齐与 toggleAux 补开共用——⛔ 两处各写一遍
 *  addPanel/setSize：落位（活动面板右侧）与组宽（320）漂了就是两种 AI 栏）。已在场＝no-op
 *  （关了重开走用户拖过的持久布局，⛔ 补开路径覆盖）。 */
const addAuxPanel = (dock: DockviewApi): void => {
  if (dock.getPanel(AI_PANEL_ID)) return;
  const anchor = dock.activePanel ?? dock.panels[0];
  // R1036：dock 空场（欢迎页与 AI 都关掉）没有 referencePanel——旧形在这里 return，
  // 点活动栏/AI 菜单永远打不开。dockview 的无 position 加格自带根组，空场照开。
  // initialWidth 代替「先挂再 setSize」第二拍：少一次布局提交，开面板不再先闪窄再撑开。
  const base = { id: AI_PANEL_ID, component: 'ai', title: t('AI 面板') };
  if (anchor) {
    dock.addPanel({ ...base, initialWidth: AI_PANEL_WIDTH, position: { referencePanel: anchor.id, direction: 'right' } });
    return;
  }
  // R1040（用户裁决：关欢迎页后 AI 该自动填充，⛔ 闪一下又缩回 320 留空）：
  // 空场没有编辑内容，AI 就是正文——不立空宿主组，直接让唯一组铺满编辑区。
  // 侧栏算式在 editorEmpty 档把 aiW 当 0（见 sideFit），不会再把整行当成右坞而误报窄窗。
  dock.addPanel({ ...base, initialWidth: AI_PANEL_WIDTH });
};

/** R584：快捷键页的坞格壳——本体照交 `KeybindingsView`（它⛔ 吃 dockview props），壳只补那颗标题翻新臂。 */
function KeybindingsDock(props: IDockviewPanelProps) {
  useDockTitle(props.api, t('键盘快捷键'));
  return <KeybindingsView />;
}

/** 帮助▸使用指南/README 的阅读格：正文来自 `helpDocs.ts` 的 `?raw` 内嵌档，Markdown 现场渲染。
 *  ⛔ 走 SourcePanel：那一格的读/写/watch/脏标记整条链都以当前工程根为锚，空工程必然 NOT_FOUND。 */
function DocsPanel(props: IDockviewPanelProps) {
  const meta = helpDocOf((props.params as { doc?: unknown } | undefined)?.doc);
  useDockTitle(props.api, t(meta.title));
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setHtml(null);
    // marked 只在第一次点帮助文档时载入（主包不背这颗渲染器）。
    void import('marked').then(({ marked }) => {
      if (!live) return;
      setHtml(addHeadingIds(tidyHelpHtml(marked.parse(meta.body, { async: false }) as string)));
    }).catch(() => {
      if (live) setHtml(`<p>${t('帮助文档读不出来。')}</p>`);
    });
    return () => { live = false; };
  }, [meta]);
  const openExternalLink = (e: ReactMouseEvent<HTMLDivElement>): void => {
    const anchor = (e.target as HTMLElement).closest('a');
    const href = anchor?.getAttribute('href');
    if (!href || href.startsWith('#')) return;
    if (/^https?:/i.test(href)) {
      e.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  };
  return (
    <div className="vv-doc-pane">
      <div className="vv-doc-head">
        <span className="codicon codicon-book" aria-hidden="true" />
        <span>{t(meta.title)}</span>
        <span className="vv-doc-badge" title={meta.source}>{t('应用内置文档')}</span>
      </div>
      <div className="vv-doc-scroll">
        {html === null
          ? <div className="vv-doc-loading">{t('正在载入文档…')}</div>
          : <article className="vv-doc-body" onClick={openExternalLink} dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  );
}

const components = { welcome: WelcomePanel, source: SourcePanel, canvas: CanvasPanel, doc: DocPanel, ai: AIPanelDock, keybindings: KeybindingsDock, docs: DocsPanel };
/**
 * R667pq：dockview 的 tab 是 role="tab"，其内又渲染 role="button" 的关闭叉（tabindex=-1）——
 * axe `nested-interactive` 判 serious（Tab 内嵌交互控件，读屏会在 tab 里再遇一颗钮）。
 * 第三方壳不给拆 DOM 的钩子；把关闭叉移出可访问树（鼠标点击照旧），关闭仍可 Ctrl+W／菜单。
 * 属性补丁只在 dockview 子树 childList 变化后一帧跑一次，⛔ 每颗 AI 消息都全页扫。
 */
function hideDockTabCloseFromAT(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.dv-tab .dv-default-tab-action').forEach((el) => {
    // 只 aria-hidden 不够：axe 仍按 role=button 判嵌套交互；去掉 role/tabindex 让它退回纯视觉叉。
    el.removeAttribute('role');
    el.removeAttribute('tabindex');
    el.setAttribute('aria-hidden', 'true');
  });
}

/** R422：画布命令派发＋没人接时明确反馈——requestCanvasCmd 同步回"有没有监听者"（CustomEvent
 *  派发是同步的，onCanvasCmd 收货当场 ack）。⛔ 无声失败，⛔ 自动开画布的黑魔法：先说清，开画布是用户自己的事。 */
const dispatchCanvasCmd = (cmd: CanvasCmd): void => {
  if (!requestCanvasCmd(cmd)) showNotice(t('当前没有打开的画布格——命令没人接。'), { severity: 'warn' });
};

// 批次 A1：名册装载即注册（幂等——StrictMode 双挂/重复 import 不重注；冲突/重复 id 首次即抛，⛔ 静默带病上岗）。
ensureCommandsRegistered();

export default function IdeShell() {
  // R1041：dockview 的 messages 必须是稳定引用。旧形每次 IdeShell 重渲染都新造一张表，
  // DockviewReact 的 props diff 会因此每帧 updateOptions → 全量 _layoutFromShell——拖分隔条
  // 与切主题的卡顿主因之一。语言变才换表（表内 t() 仍按调用期语言念）。
  const locale = useLocale();
  const dvMessages = useMemo(() => dockviewMessages(), [locale]);
  const [api, setApi] = useState<DockviewApi | null>(null);
  // 批次⑮：api 的渲染期镜像——root-swapped 事件腿（effect [] 挂一次）与换根挂钩都吃这颗，
  // ⛔ 把 api 焊进 [] 闭包（onReady 之前是 null、之后变了不重挂＝旧值漂移，ctxRef 同款手法）。
  const apiRef = useRef<DockviewApi | null>(null);
  apiRef.current = api;
  // UI-01：关窗统一守卫。窗口按钮/文件菜单走 requestWindowClose；Alt+F4 由宿主 CloseRequested
  // 拦截后也落同一颗，避免“页签守卫在、窗口关闭绕过”。allow 只在本窗确认完成后置真。
  const windowCloseBusyRef = useRef(false);
  const allowWindowCloseRef = useRef(false);
  const requestWindowClose = useCallback(async (): Promise<void> => {
    if (windowCloseBusyRef.current) return;
    windowCloseBusyRef.current = true;
    try {
      const dirty = apiRef.current ? apiRef.current.panels.filter(isDirtyPanel) : [];
      if (dirty.length > 0 && !(await confirmDirtyPanels(dirty))) return;
      allowWindowCloseRef.current = true;
      // 一次通行证带时限：宿主回 ok 却没真关窗（被外部否决/事件丢失）时，下一枪仍回到脏格守卫，
      // ⛔ 让一次确认变成永久绕过。
      window.setTimeout(() => { allowWindowCloseRef.current = false; }, 2000);
      // ⛔ 不能在 onCloseRequested 的同一拍里再 invoke Rust 的 window.close()：系统关窗已经把
      //   CloseRequested 送进这条回调，第二次 close 会被 Tauri 当重入吞掉（命令的 Promise 也
      //   可能等事件收尾而互锁）——窗就永远活着。延到下一拍，让第一次回调先返回；已确认关闭时
      //   用 destroy()（close() 在被 preventDefault 的关窗周期里不会再走一遍），allow 已置真，
      //   onCloseRequested 对本拍不再拦。按钮路径与 Alt+F4 同走这一颗。
      await new Promise<void>((resolve, reject) => {
        window.setTimeout(() => {
          getCurrentWindow().destroy().then(resolve).catch(reject);
        }, 0);
      });
    } catch (e) {
      allowWindowCloseRef.current = false;
      showNotice(t('关闭窗口失败：{msg}', { msg: errorText(e) }), { severity: 'error' });
    } finally {
      windowCloseBusyRef.current = false;
    }
  }, []);
  // Alt+F4 / 系统关窗也先走同一颗守卫；确认后第二次 CloseRequested 由 allow 放行。
  useEffect(() => {
    if (!isDesktopShell()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void Promise.resolve().then(() => getCurrentWindow().onCloseRequested((event) => {
      // allow 是一次性通行证：真放行就当场复位，关闭若被外部否决，下一次仍回到脏格守卫。
      if (allowWindowCloseRef.current) { allowWindowCloseRef.current = false; return; }
      event.preventDefault();
      void requestWindowClose();
    })).then((un) => {
      if (disposed) un(); else unlisten = un;
    }).catch(() => { /* 假宿主/无窗口内管：按钮路径仍走 requestWindowClose */ });
    return () => { disposed = true; unlisten?.(); };
  }, [requestWindowClose]);
  // R368：侧栏存整包（total/truncated 保留——节头真 total 计数与节尾诚实注的数据源；⛔ 压成 string[]）。
  const [sources, setSources] = useState<SourcesList | null>(null);
  const [docs, setDocs] = useState<DocsList | null>(null);
  const [status, setStatus] = useState<ShellStatus | null>(null);
  // R532·U8：status.projectRoot 的渲染期镜像——applyRootSwap（root-swapped 事件腿是 [] 闭包）关格潮前
  //   保写旧根布局要拿旧根分档键，⛔ 焊死首渲染的 null（apiRef 同款手法：每渲染期对齐）。
  const statusRootRef = useRef<string | null | undefined>(undefined);
  statusRootRef.current = status?.projectRoot;
  // R497 P0-8（wb34）：根到没到（bridgeStatus 结算即真——成败都算「到了」）。Dockview 挂载等它：
  // 布局键按工程根分档，根未到就回放＝读错档/回放别工程的格；无壳（纯 web 形）reload 放行时同置。
  const [statusKnown, setStatusKnown] = useState(false);
  // 批次②：fsChanged 拨脏——quick-open 缓存在下次开面板时重走（增量化：⛔ 每拍事件后台重走全树）。
  const quickDirty = useRef(true);
  const [sideErr, setSideErr] = useState<string | null>(null);
  // 侧栏显隐（活动栏「资源管理器」那颗点开/收起——VS Code 点同一颗图标折叠侧栏）。
  // B82：开合态记忆（chromeMemory——读档铺初值；用户收掉的重开别再弹出来）。
  const [sideOpen, setSideOpen] = useState(() => readChromeMemory().sideOpen ?? true);
  // 侧栏宽度可拖（夹紧 170–480）＋localStorage 记住（UI 临时态）；默认 300＝VS Code 持久化缺省（layout.ts:2879）。
  const [sideWidth, setSideWidth] = useState(300);
  // R455／报障单④⑤：侧栏视图档位六档（'explorer'＝工程文件／'search'＝全文搜索／'src'＝编译源码／
  // 'doc'＝沙盒文档／'outline'＝大纲）——档位记 localStorage（与侧宽同档分档；读档失败＝explorer，
  // ⛔ 拿异常炸框架＝theme 同款）。src/doc/ol 从"四节堆叠一屏挤"升为独立视图（VS Code 活动栏
  // 一档一满幅的形态＝用户点名"分离成编译源码和沙盒文件"+"完全没做到 vscode 的调节"）。
  const SIDE_VIEWS: readonly string[] = ['explorer', 'search', 'src', 'doc', 'outline'];
  const [sideView, setSideView] = useState<SideViewKind>(() => {
    try {
      const v = localStorage.getItem(SIDE_VIEW_KEY);
      return (v && SIDE_VIEWS.includes(v) ? v : 'explorer') as SideViewKind;
    } catch { return 'explorer'; }
  });
  useEffect(() => { try { localStorage.setItem(SIDE_VIEW_KEY, sideView); } catch { /* 临时态存不上＝算了（侧宽同款） */ } }, [sideView]);
  // ⑪（R466）：侧栏位置（VS Code workbench.sidePanel.location 同款）——false＝左（缺省）、
  // true＝右。右位实现＝.ide-body 翻 row-reverse（活动栏**跟着侧栏走**：侧栏在右＝活动栏也在右，
  // CSS 见 ide.css .ide-body-right 一族）；宽度记忆/拖拽换算随位换手（见 onResizeMove）。
  // 档位记 localStorage（侧视图同族 UI 临时态；读不出＝左，⛔ 拿异常炸框架）。
  const [sideRight, setSideRight] = useState(() => {
    try { return localStorage.getItem(SIDE_LOC_KEY) === 'right'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(SIDE_LOC_KEY, sideRight ? 'right' : 'left'); } catch { /* 临时态存不上＝算了 */ }
  }, [sideRight]);
  /** ⑪：切换侧栏位置（view.sidePanelLocation 命令与命令面板同吃这一颗主人）。 */
  const toggleSideLocation = () => setSideRight((v) => !v);
  // 搜索会话（输入/开关/回包/错误/busy）主人住这里——SearchView 随侧栏折叠与视图切换卸载重挂，
  // 状态若存视图本地＝每次展开丢输入和结果（用户点名要的那条纪律）。
  const [searchSession, setSearchSession] = useState<SearchSession>(EMPTY_SEARCH_SESSION);
  const searchPatch = (patch: Partial<SearchSession>) => setSearchSession((p) => ({ ...p, ...patch }));
  // 聚焦信号：search.focus 每按一次 +1（已在搜索面时再按也把光标拉回输入框——SearchView 认这颗）。
  const [searchFocusTick, setSearchFocusTick] = useState(0);
  // R895：窄到连 170px 下界都放不下时（sideFit.starved）侧栏不挂载，活动栏五颗却仍可点——
  // 旧形点下去零反馈（320/360 真窗：sidebar 仍 false、无 toast、aria-expanded 仍 false）。
  // 统一在开侧栏的三个入口先报到，别让用户以为按钮坏了。
  const notifySideStarved = (): boolean => {
    if (!sideFit.starved) return false;
    showNotice(t('窗口太窄，侧栏放不下；请把窗口拉宽后再打开。'), { severity: 'warn' });
    return true;
  };
  const openSearchView = () => {
    if (notifySideStarved()) return;
    setSideView('search'); setSideOpen(true); setSearchFocusTick((v) => v + 1);
  };
  // R455：活动栏多视图共用形（同 toggleSearchView 律：点已活动的同一颗＝收起侧栏＝VS Code 形）。
  const toggleSideView = (v: SideViewKind) => {
    if (notifySideStarved()) return;
    if (sideOpen && sideView === v) { setSideOpen(false); return; }
    setSideView(v);
    setSideOpen(true);
  };
  const toggleSearchView = () => {
    if (notifySideStarved()) return;
    if (sideOpen && sideView === 'search') { setSideOpen(false); return; }   // 点同一颗收起侧栏＝VS Code 形
    setSideView('search');
    setSideOpen(true);
  };
  // R407／I5（用户裁决「归位 dockview」）：AI 面板开合真源＝dockview 面板在场与否——⛔ 第二颗
  // React state（面板也能从 tab 关闭钮关＝state 必失同步）；onDidLayoutChange 的 tick 只是强制
  // 重渲染的拍子（面板增删都走它），真值每渲染从 api 现读。
  const [auxTick, setAuxTick] = useState(0);
  const auxOpen = auxTick >= 0 && !!api?.getPanel(AI_PANEL_ID);
  // R1040：编辑区是否只剩 AI（含全关）。AI 独占时它就是编辑正文，不再当右坞参与侧栏预算；
  // 文件一开（或欢迎页回来）立刻恢复右坞身份。⛔ 第二颗 state：面板真值照旧现读 api。
  const editorEmpty = !!api && api.panels.every((p) => p.id === AI_PANEL_ID);
  useEffect(() => {
    if (!api) return;
    // R1036：开/关一格会连发多条 layout 事件（add / size / active）；旧形每条都
    // setAuxTick，一次点击把整壳重渲染好几遍（空场开 AI 真窗量到 3~4 拍）。
    // 同一帧合并成一拍，panel 在场真值仍每渲染从 api 现读。
    let raf = 0;
    const bump = (): void => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; setAuxTick((n) => n + 1); });
    };
    const ev = api.onDidLayoutChange(bump);
    return () => { ev.dispose(); if (raf) cancelAnimationFrame(raf); };
  }, [api]);
  // R1040：关掉最后一个编辑面板后，dockview 会让 AI 唯一组铺满编辑区——这是用户要的
  // 「自动填充」，不再补空宿主组把它拉回 320。侧栏由 sideFit 的 editorEmpty 档单独保。
  // R592／#30：**一行里四列各拿多少**——真窗量到侧栏那颗 300 从 1920 到 400 纹丝不让（`--ide-side` 只吃
  //   用户的档＋`clampSide`，全仓⛔ 任何一处看过窗口宽），于是画布宿主＝1252／652／472／292／212／132／**100**、
  //   画布那格只剩 1012／412／232／256／176／~96／**64**，400 那档编辑区撞到自己 ~100px 下限后右缘 448
  //   **越出视口 48px**（整块切掉）。这颗治外层；R591 那颗（`sandboxSidebarFit`）治的是沙盒内部侧栏，
  //   两算式由 `EDITOR_HOST_MIN`＝200＋36＋3＝239 接成一条链（三颗常量正本都住内层那颗档＝单一主人）。
  // ⚠ 三量都**现读**（⛔ 拿常量猜）：AI 坞在 1920＝320、1440/1100＝被 R560 下限压到 240、<1080＝R392 沿判定
  //   整颗收掉＝0——一颗常数罩不住这三张脸。封顶只发生在**下发 CSS var 那一拍**：`sideWidth`（用户的档・
  //   落盘的那颗）一字不动（B11 禅模式同纪律＝渲染层覆盖，⛔ 动 state），窗变宽自动原样回来。
  const [rowMeasure, setRowMeasure] = useState({ iw: 0, abW: SIDE_ACTIVITYBAR_W, aiW: 0 });
  const measureRow = useCallback(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const ab = document.querySelector('[data-workbench-activitybar]');
    const ai = document.querySelector('[data-workbench-ai-panel]');
    const next = {
      iw: window.innerWidth,
      abW: ab ? ab.getBoundingClientRect().width : SIDE_ACTIVITYBAR_W,
      aiW: ai ? ai.getBoundingClientRect().width : 0,
    };
    // 同值不回写（resize 每拍都来＝⛔ 把整壳拖进无谓重渲染）。
    setRowMeasure((p) => (p.iw === next.iw && p.abW === next.abW && p.aiW === next.aiW ? p : next));
  }, []);
  useEffect(() => {
    measureRow();
    // 首帧布局还没落定（dockview 补开/AI 坞挂载都在之后）＝再问一拍；⛔ 上定时器轮询。
    const raf = requestAnimationFrame(measureRow);
    window.addEventListener('resize', measureRow);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measureRow); };
  }, [measureRow]);
  // 坞增删（auxTick）、侧栏开合与视图档位换了、底面板开合都可能改到实宽＝随手重量一次。
  // R619：补一拍 rAF——auxTick 同步量在 dockview 提交布局**之前**（真窗 560 幕字据：重开后 aiW 停 0
  // ⇒ 钳拍永不触发・坞赖在 320）；挂载腿同款两拍口径（:1743），⛔ 定时器轮询。
  useEffect(() => {
    measureRow();
    const raf = requestAnimationFrame(measureRow);
    return () => { cancelAnimationFrame(raf); };
  }, [measureRow, auxTick, sideOpen, sideView]);
  const aiUserWRef = useRef(AI_PANEL_WIDTH);
  const sideFit = useMemo(() => {
    // R1039：AI 向左拖过界时，先别让 fitSideColumn 看见那颗超宽——否则它会把侧栏先判成
    // starved（真窗 1920 档拖到 aiW 1542 时侧栏从 360 掉到 221），用户就只剩一条终端缝。
    // 这里只把**参与侧栏算式**的 aiW 封在「留出用户侧栏宽＋编辑宿主下限」的天花板；真实
    // aiW 由下面的 group maximumWidth 当场钳回，两拍收敛到同一颗数。
    const aiCeiling = rowMeasure.iw > 0
      ? Math.max(0, rowMeasure.iw - rowMeasure.abW - sideWidth - EDITOR_HOST_MIN)
      : Number.POSITIVE_INFINITY;
    // 天花板只拦「拖过界」的超宽，⛔ 连正常 320 档一起压：窄窗里 AI 仍是 320 优先、侧栏让位；
    // 否则侧栏会误以为 AI 只有 153，反把 AI 压到地板、宿主跌破 239。
    const aiCap = Math.max(AI_PANEL_WIDTH, aiCeiling);
    // R1040：编辑区只剩 AI 时，它是正文而不是右坞——参与侧栏预算的 aiW 记 0，
    // 否则「AI 自动填满」会被 fitSideColumn 当成占满整行，把侧栏判 starved 收掉。
    const aiObserved = editorEmpty ? 0 : rowMeasure.aiW > 0 ? Math.max(rowMeasure.aiW, aiUserWRef.current) : 0;
    return fitSideColumn({ iw: rowMeasure.iw, abW: rowMeasure.abW, aiW: Math.min(aiObserved, aiCap), userSide: sideWidth, sideMin: SIDE_MIN });
  }, [editorEmpty, rowMeasure, sideWidth]);
  // R619／#33 二段（2026-11-29 用户授权批裁：浮层案作废→坞宽三段钳制）：窄窗里坞让宽、宿主守 239。
  // sideW 吃 sideFit 的**渲染后**现值（starved 收起拍先在这里让出来，坞再据此定数——⛔ 环：setSize
  // 只影响下一拍 rowMeasure 的 aiW 现读，单向流）。userW 正本＝aiUserWRef：未钳每现存刷现读
  // （用户拖档照记），钳中⛔ 刷（别把钳值当用户意图），退窄回宽＝setSize 交回那颗。
  // dockview 布局**有**落盘腿（`:3046` 段 `api.toJSON()`＝X4 反钉亲抓，首发「零调用」误判已翻新）
  // ⇒ 咬中把守写腿（钳值⛔ 进分档键＝下次宽屏焊死），退咬交回原宽后补写真形（R532·U8 rootSwapGuard 同族）。
  // 同值⛔ 回写（否则 onDidLayoutChange→auxTick→measureRow 无休止对拍）。普通宽窗只记用户现读，
  // ⛔ 再按这颗记忆下发 setSize——那会把 320 与挂载约束的 240 互相当成用户意图，来回对拍。
  const aiClampGuardRef = useRef(false);
  const aiNudgeRef = useRef(false);
  // R1039：AI 组的动态约束账（min 随窄窗地板走、max 随「侧栏宽＋宿主下限」走）——同值⛔ 重设，
  // 否则 setConstraints 自己会发 layout 事件，配合 auxTick 变成无休止对拍。
  const aiConstraintRef = useRef<{ min: number; max?: number }>({ min: AI_PANEL_MIN_WIDTH });
  // R625 拖拽窗（真窗字据 .tmpbuild/r625-sash.out.log：sash＝.dv-sash 可钉・合成拖 320→680 有效）：
  // dockview 的 window resize 是**比例再分配**（r625-inflate2 字据 320→396→1113→513→1411 单调放大＝
  // R619 观察项「比例锁」主案）——坞宽必须绝对保。只有 sash 拖（pointer 或键盘 arrow）中的现读才是
  // 用户意图；窗外任何偏差＝setSize(userW) 拉回。
  const aiDragWindowRef = useRef(false);
  useEffect(() => {
    const inSash = (e: Event) => !!(e.target as Element | null)?.closest?.('.dv-sash');
    let keyTimer: ReturnType<typeof setTimeout> | null = null;
    const down = (e: PointerEvent) => { if (inSash(e)) aiDragWindowRef.current = true; };
    // 键盘 arrow 调宽＝连按（keyup 即放窗会掐断下一发）：每发续 400ms 延时窗，静默超时才收。
    const key = (e: KeyboardEvent) => {
      if (!inSash(e) || !e.key.startsWith('Arrow')) return;
      aiDragWindowRef.current = true;
      if (keyTimer) clearTimeout(keyTimer);
      keyTimer = setTimeout(() => { aiDragWindowRef.current = false; }, 400);
    };
    // 松手⛔ 即放窗：rowMeasure 是节流拍，快拖（down→up 短于拍距）时终值还没进 memory 窗就关了
    // ＝合法拖拽被拉回腿吃掉（真窗幕 r625-sash2 合成瞬拖实锤 680→320）——延 300ms 收窗。
    const up = () => { setTimeout(() => { aiDragWindowRef.current = false; }, 300); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (keyTimer) clearTimeout(keyTimer);
    };
  }, []);
  const layoutWriteRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const panel = api?.getPanel(AI_PANEL_ID);
    if (!panel) return;
    const aiW = rowMeasure.aiW;
    // R1040：编辑区只剩 AI ＝ AI 是正文，不是右坞。清掉右坞时代的 max（否则宽窗里仍被
    // 1273 一类旧上限截住，右侧留白），并让它铺满侧栏以外的编辑区；用户拖过的 aiUserWRef
    // 原样保留，等文件/欢迎页回来时再交还右坞宽度。
    if (editorEmpty) {
      if (aiConstraintRef.current.min !== AI_PANEL_MIN_WIDTH || aiConstraintRef.current.max !== Number.MAX_SAFE_INTEGER) {
        aiConstraintRef.current = { min: AI_PANEL_MIN_WIDTH, max: Number.MAX_SAFE_INTEGER };
        panel.api.group.api.setConstraints({ minimumWidth: AI_PANEL_MIN_WIDTH, maximumWidth: Number.MAX_SAFE_INTEGER });
      }
      const fullWidth = Math.max(AI_PANEL_MIN_WIDTH, rowMeasure.iw - rowMeasure.abW - sideFit.width);
      if (rowMeasure.iw > 0 && Math.abs(aiW - fullWidth) > 1) panel.api.group.api.setSize({ width: fullWidth });
      return;
    }
    const userW = aiUserWRef.current || aiW;
    const fit = fitAiDockWidth({ iw: rowMeasure.iw, abW: rowMeasure.abW, sideW: sideFit.width, userW, hostMin: EDITOR_HOST_MIN });
    // R1039：拖拽中的硬天花板——侧栏开着时给用户侧栏原宽留座（不是只留 170 下界），
    // 编辑宿主再留 EDITOR_HOST_MIN。dockview 的 sash 会在拖动每一帧读组约束，因此 AI 拖到
    // 这条线就停手；不会再出现「AI 越拖越宽→fitSideColumn 先把侧栏判死」的顺序病。
    const maxW = sideOpen
      ? aiDockMaxWidth({
        iw: rowMeasure.iw,
        abW: rowMeasure.abW,
        sideW: sideWidth,
        hostMin: EDITOR_HOST_MIN,
        minimum: AI_PANEL_MIN_WIDTH,
      })
      : undefined;
    const minW = fit.clamped ? AI_DOCK_FLOOR_W : AI_PANEL_MIN_WIDTH;
    // dockview 的约束合并只吃 number/function：`maximumWidth: undefined` 不会清掉旧上限（8.8 实读
    // gridviewPanel 的 onDidConstraintsChangeInternal）。侧栏关掉＝显式交回 MAX_SAFE_INTEGER。
    const maxConstraint = maxW ?? Number.MAX_SAFE_INTEGER;
    if (aiConstraintRef.current.min !== minW || aiConstraintRef.current.max !== maxConstraint) {
      aiConstraintRef.current = { min: minW, max: maxConstraint };
      panel.api.group.api.setConstraints({ minimumWidth: minW, maximumWidth: maxConstraint });
    }
    // R624 补拍腿（真窗判别字据正本＝.tmpbuild/r624-disc.out.log・noop 档：⛔ 改任何规则、只再发
    // 一拍 resize 就把 [308,170] 假稳态收回 240/238）——dockview 吃 resize 那一拍按**旧容器宽**做
    // 渲染步：setSize 进了 desired 却可能被后续拍落成「邻组旧 min＋坞地板」的假稳态。首发 nudge 只
    // 配双 rAF＝被 dockview 自己的迟到的 settle 重排盖回（r624-seq3 亲证：+32ms 拍无效・+4.3s 拍有效）
    // ⇒ 拍距覆盖整个 settle 窗（帧拍＋500/1500/3000ms）；态正常时后拍全空转（同值钳拍早退・⛔ 泵）。
    const nudge = () => {
      if (aiNudgeRef.current) return;
      aiNudgeRef.current = true;
      const beat = () => window.dispatchEvent(new Event('resize'));
      requestAnimationFrame(() => requestAnimationFrame(beat));
      setTimeout(beat, 500);
      setTimeout(beat, 1500);
      setTimeout(beat, 3000);
      setTimeout(() => { aiNudgeRef.current = false; }, 3100);
    };
    if (fit.clamped) {
      // 守卫必须先于 setSize：两者都会发 Dockview 事件，钳值不能抢在守卫前落盘。
      aiClampGuardRef.current = true;
      if (Math.abs(aiW - fit.width) <= 1) return;
      panel.api.group.api.setSize({ width: fit.width });
      nudge();
      return;
    }
    if (aiClampGuardRef.current) {
      aiClampGuardRef.current = false;
      panel.api.group.api.setSize({ width: userW });
      layoutWriteRef.current?.();
      nudge();
      return;
    }
    // R625 三态收官：拖窗内＝现读即用户意图（照记 memory）；窗外＝比例锁漂移当场拉回
    // （setSize(userW)＋nudge 同 R624 补拍腿——⛔ 只写不拉＝396 焊进 memory 留到下档）。
    if (aiDragWindowRef.current) { if (aiW > 0) aiUserWRef.current = aiW; return; }
    if (aiW > 0 && Math.abs(aiW - userW) > 1) {
      panel.api.group.api.setSize({ width: userW });
      nudge();
      return;
    }
    if (aiW > 0) aiUserWRef.current = aiW;
  }, [api, editorEmpty, rowMeasure, sideFit.width, sideOpen, sideWidth, auxTick]);
  // 块⑤：工作台焦点台账——活动格变化记进 workbenchFocus（AIPanel 上下文注入的「当前文件」
  // 真源；⛔ React state 第二颗——台账模块现读现问）。起手先记一颗（onReady 后活动格已在）。
  useEffect(() => {
    if (!api) return;
    setActiveSourcePanel(api.activePanel?.id ?? '');
    // dockview 8.8 事件形＝{panel, origin}（⛔ 直接给面板——那是不带 origin 的老形）
    // B1：活动格一切＝状态栏 Ln/Col 的刷新拍（切到非 src 格＝粘性读数照 VS Code 保留）。
    // B4b：激活推进历史台账（同格连击去重 no-op——导航回跳的激活不截 forward 栈，判据住 navHistory）。
    const ev = api.onDidActivePanelChange((e) => {
      setActiveSourcePanel(e.panel?.id ?? '');
      notifyFocus();
      if (e.panel) navRecord(e.panel.id);
      // B10：激活挪 MRU 栈顶（去重——Ctrl+Tab 切换器的序真源；落定 focus 也走这颗归位）。
      if (e.panel) mruRecord(e.panel.id);
      // B12：Explorer 自动 reveal（src/doc 格认 params.path——算子住 explorerReveal.ts；
      //  侧栏关/节收着＝请求自然落空〔组件没挂载/拍 1 ⛔ open 短路〕，⛔ 拦在这里判侧栏态＝第二份真源）。
      const rel = e.panel ? revealTargetOfPanel(e.panel.id, e.panel.params as Record<string, unknown> | undefined) : null;
      if (rel) setUReveal({ rel, tick: uRevealTick.current += 1 });
    });
    return () => ev.dispose();
  }, [api]);
  // B4a：已关格入栈（重开 Ctrl+Shift+T 的数据源——onDidRemovePanel 收端；编辑器族过滤在台账里）。
  useEffect(() => {
    if (!api) return;
    const ev = api.onDidRemovePanel((p) => {
      pushClosed({ id: p.id, params: p.params as Record<string, unknown> | undefined, title: p.title ?? undefined });
      if (p.id === 'doc') {
        const closedPath = (p.params as { path?: unknown } | undefined)?.path;
        docClosedRef.current = typeof closedPath === 'string' ? { path: closedPath, at: Date.now() } : null;
      }
      mruRemove(p.id);   // B10：死链⛔ 留 MRU 栈
      clearPreview(p.id);   // B32：预览格被关（中键/右键/换档）＝旗标随格走，⛔ 死旗留台账
      // R667s：鼠标关活动源码格后焦点落 body（关格链只记账不回焦）——下一拍把焦还给
      // 剩余活动源码格；⛔ 抢用户刚移走的焦点（只收 body/断链）。
      window.setTimeout(() => {
        const ae = document.activeElement;
        const lost = !ae || ae === document.body || ae === document.documentElement || !ae.isConnected;
        if (!lost) return;
        const active = api.activePanel;
        if (!active || !active.id.startsWith('src:')) return;
        setActiveSourcePanel(active.id);
        const path = (active.params as { path?: string } | undefined)?.path;
        focusActiveEditor(path);
      }, 0);
    });
    return () => ev.dispose();
  }, [api]);
  // R441／#205：工作台上下文上行（「现场是什么」三面随 dockview 事件防抖推给宿主——
  // sys.ctxSnapshot 的 activeEditor/lastTextUri/visibleTabs 数据源）。四条事件腿＋起手一推；
  // 卸载/换 api＝stop（取消挂起＋推清槽——旧上下文留宿主＝下一发 ctxSnapshot 过期假话）。
  // wbFireRef＝改名/换档那三点不发 dockview 事件的补拍口（updateParameters/setTitle 都⛅ 事件腿）。
  const wbFireRef = useRef<(() => void) | null>(null);
  // 2026-12-08 真机：doc 格点 X 后，DocPanel 卸载前已发出的 bridgeOpenDoc 回包会再推一发
  // `{vvh:'doc',op:'init'}`；旧链把它当新开档请求 → 格又被开回来（用户看到“要点好几次 X”）。
  // 记最近一次被关的 doc 路径/时刻，host init 对**同一路径**在短窗内只吞不重开；
  // ⛔ 按面板 id 一刀切（新路径/人主动再点仍照开）。
  const docClosedRef = useRef<{ path: string; at: number } | null>(null);
  useEffect(() => {
    if (!api) return;
    const reporter = createWorkbenchReporter(api);
    wbFireRef.current = () => reporter.fire();
    const evs = [
      api.onDidActivePanelChange(() => reporter.fire()),
      api.onDidAddPanel(() => reporter.fire()),
      api.onDidRemovePanel(() => reporter.fire()),
      api.onDidLayoutChange(() => reporter.fire()),
    ];
    reporter.fire();   // 起手推（onReady 后现场已在）
    return () => { for (const ev of evs) ev.dispose(); reporter.stop(); wbFireRef.current = null; };
  }, [api]);
  // B10：Ctrl+Tab MRU 切换器——有状态手势（按住 Ctrl 连击 Tab 循环／松开 Ctrl 落定／Esc 取消），
  //  ⛔ 塞命令注册表（那是 keydown 单发模型）。capture 阶段拦：Monaco 不消费这颗键，capture 是
  //  「webview 层默认行为（切 tab 那族）出现前就按住」的保险。会话状态住 mruSwitcher 模块，
  //  mruTick 只是弹层重渲染的拍子（⛔ 把 MRU 序/光标焊进 state＝第二颗真源）。
  const [mruTick, setMruTick] = useState(-1);
  // B12：Explorer 自动 reveal 请求（活动格切换发——tick 递增区分同 rel 连击；树侧编排全住 UnifiedTree）。
  const [uReveal, setUReveal] = useState<{ rel: string; tick: number } | null>(null);
  const uRevealTick = useRef(0);
  // B11：禅模式（四区 chrome 的渲染层覆盖——⛔ 拿 sideOpen/panelOpen 开刀〔退出后用户布局态丢〕）。
  //  档记 localStorage（侧宽同档 UI 临时态）；退出手势＝Esc Esc 连击（单击 Esc 是浮层既有语义，⛔ 抢）。
  const [zen, setZen] = useState(readZenPref);
  useEffect(() => { writeZenPref(zen); }, [zen]);
  const zenRef = useRef(zen);
  zenRef.current = zen;
  const lastZenEscRef = useRef(-1);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !zenRef.current) return;
      // R667wt：输入法组合态里的 Esc 先收候选窗，⛔ 进禅模式双击计票。
      if (imeComposing(e)) return;
      // R531·U7（16 号档 P3）：Esc 消费者在场让路——命令面板/设置页/通知中心/quickInput/
      //  右键菜单/审批卡/检查点对话框任一开着，这颗 Esc 恒不进双击计票（本监听是 window
      //  capture，先于一切消费者执行，defaultPrevented 判不到「将被谁吃」——只能判先验
      //  在场：keyboardGuards 的 Esc 台账）。MRU 循环展开（cycleIndex ≥ 0）同拍照让：
      //  那颗 Esc 归循环收口，进计票＝循环关掉后下一颗 Esc 凭旧时戳误退禅。
      if (!escUnclaimed() || cycleIndex() >= 0) return;
      const now = Date.now();
      if (isDoubleEsc(lastZenEscRef.current, now)) { setZen(false); lastZenEscRef.current = -1; }
      else lastZenEscRef.current = now;
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useEffect(() => {
    const settle = (): void => {
      const id = commitCycle();
      setMruTick(-1);
      if (id) apiRef.current?.getPanel(id)?.focus();   // 已关＝focus no-op（极端边角照实兜底）
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && cycleIndex() >= 0) { cancelCycle(); setMruTick(-1); e.preventDefault(); e.stopPropagation(); return; }
      if (e.key !== 'Tab' || !e.ctrlKey || e.metaKey || e.altKey) return;
      if (!apiRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      if (cycleIndex() < 0 && !beginCycle()) return;   // 栈 <2＝静默（VS Code 同款）
      setMruTick(cycleStep(e.shiftKey ? -1 : 1));
    };
    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.key !== 'Control' || cycleIndex() < 0) return;
      settle();
    };
    const onBlur = (): void => { if (cycleIndex() >= 0) settle(); };   // 失焦时 keyup 收不到——⛔ 悬挂会话
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
  // B5c：窗口标题真源——活动格标题＋脏点（标题栏念「● name - 工程名」）。刷新拍＝两路 tick：
  //  ①活动格切换（onDidActivePanelChange）；②活动格自己的标题变化（onDidTitleChange——
  //  SourcePanel 脏标记 syncDirtyTitle 的 setTitle 走这颗）。跟随订阅随活动格重挂（rewire），
  //  ⛔ 第二颗 state 存标题文本（渲染期 api.activePanel.title 现读）。
  const [, setTitleTick] = useState(0);
  useEffect(() => {
    if (!api) return;
    const bump = () => setTitleTick((n) => n + 1);
    let titleSub: { dispose(): void } | null = null;
    const rewire = (p: IDockviewPanel | undefined): void => {
      titleSub?.dispose();
      titleSub = p?.api.onDidTitleChange(bump) ?? null;
    };
    rewire(api.activePanel);
    const ev = api.onDidActivePanelChange((e) => { rewire(e.panel); bump(); });
    return () => { titleSub?.dispose(); ev.dispose(); };
  }, [api]);
  /** 开/合 AI 面板（活动栏/「查看」菜单/命令面板三路同一颗主人）：在场＝关（末块关掉＝dockview
   *  自动收组）；不在场＝右坞补开（addAuxPanel——onReady 常驻补齐同一颗）。 */
  const toggleAux = () => {
    if (!api) return;
    const existing = api.getPanel(AI_PANEL_ID);
    if (existing) { existing.api.close(); return; }
    addAuxPanel(api);
  };
  // R392 深度自检补（R407／I5 随归位改形）：窄窗（<1080px）收拢 AI 面板——侧栏 300＋AI 坞 320 会
  // 把编辑区挤扁（r164[16] 实测：空态溢出压诊断区）。一次性收拢（用户可手动重开）；⛔ 抢窄窗内
  // 用户的手动展开（收拢只在「变窄那一刻」关一次）。起窗缺省开不开由 onReady 的同判据定。
  useEffect(() => {
    if (!api) return;
    // R516·U4：沿判定——只在「宽→窄跨越那一刻」收拢一次（⛔ 窄窗内每次 resize 再关：用户
    // 手动重开的 AI 面板被下一次窗口微调拍回去）。起窗已窄＝收拢（onReady 的 >= 1080 才补开，
    // 两臂不冲突）。改窄后回宽 ⛔ 自动补开（R392 原「手动重开」语义保留）。
    let lastW = window.innerWidth;
    const close = (): void => { api.getPanel(AI_PANEL_ID)?.api.close(); };
    if (lastW < 1080) close();
    const onResize = (): void => {
      const w = window.innerWidth;
      if (w < 1080 && lastW >= 1080) close();
      lastW = w;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [api]);
  // R382：底面板（问题/输出）显隐＋高度——开合四路同一颗 panelOpen（活动栏「面板」钮／「查看」
  // 菜单「切换问题面板」／命令面板 view.panel／Ctrl+J 全局键位）；高度可拖 100–400（见 resizer）。
  // 首用收起空面板；诊断、输出与终端入口仍会主动展开。
  const [panelOpen, setPanelOpen] = useState(() => readChromeMemory().panelOpen ?? false);
  // P5-7 打磨：默认 200→260（真机验收①读数：200px 下终端只有 8 行〔15px 行高＋tab/term 两杠〕——
  //  终端主力 panel 的默认可用行数太薄；260px≈12 行。夹紧域/记忆/可拖原样，⛔ 为用户改语义）。
  const [panelHeight, setPanelHeight] = useState(260);
  // B2a：底面板 tab 受控上提（状态栏问题计数点击＝开面板切问题 tab；BottomPanel 只收 props）。
  const [panelTab, setPanelTab] = useState<BottomPanelTab>('problems');
  // R667j：状态栏问题计数的「焦点进面板」请求（+1 一次；BottomPanel 消费后归零）。
  const [panelFocusRequest, setPanelFocusRequest] = useState(0);
  /** B2a：状态栏问题计数点击——开底面板＋切问题 tab（VS Code 点 X/Y 同款）＋焦点进问题体。 */
  const openProblemsPanel = () => { setPanelOpen(true); setPanelTab('problems'); setPanelFocusRequest((n) => n + 1); };
  /** P5-7：Ctrl+` 开底面板＋切终端 tab（VS Code toggleTerminal 同款——已是终端 tab＝面板翻面〔VS Code 同款 toggle〕）。 */
  const toggleTerminalPanel = () => {
    if (panelOpen && panelTab === 'terminal') { setPanelOpen(false); return; }
    setPanelOpen(true);
    setPanelTab('terminal');
  };
  // R466（用户验收③⑤）：「终端(T)▸新建终端」执行臂——开底面板切终端 tab（boot 自己开第一颗＝
  // bridgeTermOpen 真通道，「面板开＝有终端」既有语义）；面板已在终端 tab＝派 vv-term-new 让
  // TerminalPanel 再开一颗（同一颗通道，⛔ 第二套开终端路）。禅模式下面板区不渲染＝只置态
  // （退出禅那一拍面板按记忆态回来——菜单点击不说谎，只是等面板在场）。
  const newTerminalPanel = () => {
    if (panelOpen && panelTab === 'terminal' && !zen) { window.dispatchEvent(new CustomEvent('vv-term-new')); return; }
    setPanelOpen(true);
    setPanelTab('terminal');
  };
  // R666q（c14）：「终端(T)▸杀死当前终端」——两拍同款（面板在场＝派 vv-term-kill 收活动会话；
  // 不在场＝先把终端开到幕上，⛔ 无人在场时静默「杀」＝说谎）。收口主人＝TerminalPanel
  // closeSession（活会话必确认〔宿主无「有前台进程」RPC——宁可多问一次〕，⛔ 第二套关终端路）。
  const killTerminalPanel = () => {
    if (panelOpen && panelTab === 'terminal' && !zen) { window.dispatchEvent(new CustomEvent('vv-term-kill')); return; }
    setPanelOpen(true);
    setPanelTab('terminal');
  };
  // 用户反馈⑤（2026-11-16）：源码格「运行」钮的底面板伴开——编译输出进 Output tab（编译直播
  // 通道：useHostCompile 发布→BottomPanel compile 臂流式；档案让位规则也在那侧）。开合主人
  // 同一颗（panelOpen/panelTab 受控态——⛔ 面板内第二颗真源）。
  useEffect(() => {
    const on = (): void => { setPanelOpen(true); setPanelTab('output'); };
    window.addEventListener('vv-panel-focus-output', on);
    return () => window.removeEventListener('vv-panel-focus-output', on);
  }, []);
  // R466（用户验收③）：「文件▸新建文件／新建文件夹」的外部触发信封——侧栏开到 explorer 档＋
  // 信封递 tree-u（UnifiedTree externalOp），树内 ExplorerOps openNamePrompt **同一颗主人**
  // （⛔ 第二套新建流程）。done 回执清信封（换档 remount ⛔ 重放旧信封再弹一次输入框）。
  const [explorerOp, setExplorerOp] = useState<{ direct: 'new-file' | 'new-folder'; tick: number } | null>(null);
  const explorerOpTick = useRef(0);
  const openExplorerOp = (direct: 'new-file' | 'new-folder') => {
    setSideOpen(true);
    setSideView('explorer');
    setExplorerOp({ direct, tick: (explorerOpTick.current += 1) });
  };
  // B8b：面板最大化（VS Code chevron 形——最大化＝吃满 PANEL_MAX，再按还原用户拖过的高；
  //  还原前的高度记 ref（⛔ state 第二颗——它不驱动渲染只驱动下次 set）。
  const panelPreMax = useRef(0);
  const [panelMaximized, setPanelMaximized] = useState(false);
  const togglePanelMaximize = () => {
    if (!panelMaximized) {
      panelPreMax.current = panelHeight;
      setPanelHeight(PANEL_MAX);
      setPanelMaximized(true);
      try { localStorage.setItem(PANEL_MAX_STATE_KEY, '1'); } catch { /* B29：写不进＝本窗内仍生效 */ }
    } else {
      setPanelHeight(clampPanel(panelPreMax.current > 0 ? panelPreMax.current : 200));
      setPanelMaximized(false);
      try { localStorage.setItem(PANEL_MAX_STATE_KEY, '0'); } catch { /* B29：写不进＝本窗内仍生效 */ }
    }
  };
  // R362：主题档位（'dark'＝缺省正本；读档失败＝dark——⛔ 拿异常炸框架）。
  // B74：档型＝ThemeId＋'system'（跟随系统——解析成 ThemeId 由 osDark 做）；
  //  hcDark 存档位名原样记档（'hcDark'——⛔ 记成 'dark'＝重启掉回深色）。
  const [theme, setTheme] = useState<ThemeId | 'system'>(() => {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return v === 'light' || v === 'hcDark' || v === 'system' ? v : 'dark';
    } catch { return 'dark'; }
  });
  // B74：跟随系统档的真监听（prefers-color-scheme——⛔ 只读一次快照：系统深浅切换要跟走）。
  //  恒挂一颗（⛔ 按档条件挂/摘＝档切回 system 时少一拍；matchMedia change 在『非 system 档』来了
  //  只是无人读的 state 更新，代价一颗监听）。
  const [osDark, setOsDark] = useState<boolean>(() =>
    typeof matchMedia === 'undefined' ? true : matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setOsDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  /** 解析后的真实档（system→osDark 现读——CSS/Monaco/终端只认这颗）。 */
  const resolved: ThemeId = theme === 'system' ? (osDark ? 'dark' : 'light') : theme;
  /** 活动栏主题钮的可访问名要说出「现在是哪一档」，否则盲点这颗只听见「切换主题」。 */
  const themeName = theme === 'dark' ? t('深色') : theme === 'light' ? t('浅色') : theme === 'hcDark' ? t('深色高对比') : t('跟随系统');
  // R367／#202：主题类双挂——'dark'/'light' 两档都把 'vscode-dark'/'vscode-light' 挂上
  // documentElement 与 body 两处（dockview 面板／子件 useVscodeTheme 认 body 的类；app.html
  // 垫片先按 OS 挂的那份要在这里被纠正成档位真值）。effect [theme] 挂载也跑＝垫片的类马上被纠。
  // 同一 effect 顺带置 body[data-ide-shell]='1' 壳标记（HomeLink／样式认壳），卸载清标记。
  // B74：按**解析档**挂（system 已折成 dark/light——dataset 是 token 管的档位真源〔themeTokens
  //  的 hcDark 块认 'hcDark'〕；vscode-dark/light 类 hcDark 随 dark）。
  // R1041：切档两帧内挂 `ide-theme-switching`——把全站颜色过渡关掉再翻 dataset，避免上千个
  // button/输入/列表行同时跑 120–150ms transition（切主题卡顿的体感主因）。主题落定即摘。
  const themeSwitchRaf = useRef(0);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('ide-theme-switching');
    // 先把「过渡已关」这版样式算出来，再改主题属性——同一帧里过渡不会先启动。
    void html.offsetWidth;
    const on = resolved === 'light' ? 'vscode-light' : 'vscode-dark';
    const off = resolved === 'light' ? 'vscode-dark' : 'vscode-light';
    if (resolved === 'light') html.dataset.ideTheme = 'light';
    else if (resolved === 'hcDark') html.dataset.ideTheme = 'hcDark';
    else delete html.dataset.ideTheme;
    html.classList.remove(off);
    html.classList.add(on);
    document.body.classList.remove(off);
    document.body.classList.add(on);
    document.body.dataset.ideShell = '1';
    if (themeSwitchRaf.current) cancelAnimationFrame(themeSwitchRaf.current);
    themeSwitchRaf.current = requestAnimationFrame(() => {
      themeSwitchRaf.current = requestAnimationFrame(() => {
        themeSwitchRaf.current = 0;
        html.classList.remove('ide-theme-switching');
      });
    });
    return () => {
      delete document.body.dataset.ideShell;
      if (themeSwitchRaf.current) {
        cancelAnimationFrame(themeSwitchRaf.current);
        themeSwitchRaf.current = 0;
      }
      html.classList.remove('ide-theme-switching');
    };
  }, [resolved]);
  // B76：崩溃恢复 boot 链——首次拿到工程根那拍：日记根挂档 → alive 快照（非本窗）→
  //  给一拍心跳窗（HEARTBEAT_MS+1s）让别窗自证，at 没涨的＝暴毙账 → 有未保存日记才摆确认
  //  （恢复＝逐颗开格灌日记版〔SourcePanel 装载消费〕；不恢复＝整本清〔留着＝下次还提〕）。
  //  ⚠ ⛔ 靠 STALE_MS 慢检：刚被杀的窗 at 还新鲜，15s 后才报太晚——快照+复点是秒级确证。
  //  只 boot 走一次（crashBootRef——换根不重提：恢复是启动语义）。
  const crashBootRef = useRef(false);
  useEffect(() => {
    const root = status?.projectRoot ?? '';
    setJournalRoot(root);
    if (!root || crashBootRef.current) return;
    // UI-37：先看日记，再看 alive。超过 15 秒重启时旧 alive id 可能已被 markAlive 当陈旧清扫；
    // “没有其他存活窗”不等于“没有崩溃日记”，不能因此把可恢复的未保存正文一起咽掉。
    const entries = planRestore(readJournal(root));
    if (entries.length === 0) { clearForcedRecovery(root); return; }       // 暴毙但没未保存账＝没话
    // UI-PENDING-64-1：本窗刚被错误边界冲账并 reload——这是本窗自己的保命账，不能被「另一窗仍
    // 存活」的心跳证明拦掉；sessionStorage 标记只在本标签页可见，别的窗口读不到。
    const forcedRecovery = peekForcedRecovery(root);
    const snap = nonSelfAliveSnapshot();
    // UI-37：快照里 at 已过 STALE_MS 的 id＝启动前就已暴毙。markAlive 会立刻把它们从 alive 集清掉，
    // 因此必须在定时器里用「启动时是否陈旧」区分「暴毙账」与「正常关窗」——不能只看 unchangedSince。
    const snapAt = Date.now();
    const staleAtBoot = new Set(Object.entries(snap).filter(([, at]) => snapAt - at > STALE_MS).map(([id]) => id));
    const timer = setTimeout(() => {
      // 有别的窗账时，给一拍心跳让活窗自证；没有别的窗账时直接进入恢复确认。
      const unchanged = unchangedSince(snap);
      const current = nonSelfAliveSnapshot();
      const freshSnap = Object.keys(snap).filter((id) => !staleAtBoot.has(id));
      if (!forcedRecovery) {
        // 启动时新鲜的窗现在仍在册＝活窗（哪怕这一拍没涨心跳，也先不抢它的日记）。
        if (freshSnap.some((id) => Object.prototype.hasOwnProperty.call(current, id))) return;
        // 新鲜窗在复点窗内消失＝正常关窗（它自己会摘日记）；没有陈旧暴毙账时不恢复。
        if (Object.keys(snap).length > 0 && staleAtBoot.size === 0 && Object.keys(unchanged).length === 0) return;
      }
      // R497 P0-5（wb34）：占旗挪进回调——旗在同步段打＝StrictMode 双跑「首跑占旗＋cleanup 杀表」，
      // 二跑被旗挡死，崩溃恢复确认**永不弹**。旗＝表活着跑完这拍才算 boot。
      crashBootRef.current = true;
      void (async () => {
        const ok = await showConfirm({
          title: t('恢复未保存的编辑'),
          message: t('发现 {n} 个未保存的文件来自上次异常退出。要恢复它们吗？恢复后进的是未保存版本，磁盘文件没有被改动。', { n: entries.length }),
          confirmLabel: t('恢复'),
          cancelLabel: t('不恢复'),
        });
        if (!ok) { clearJournal(root); clearForcedRecovery(root); return; }
        stageRestore(entries);
        for (const e of entries) requestIdeOpen({ kind: 'src', path: e.path });
      })();
    }, forcedRecovery ? 0 : HEARTBEAT_MS + 1000);
    return () => clearTimeout(timer);
  }, [status?.projectRoot]);
  // B77：设置族装载（boot 读档 → 外部改动跟拍重读〔fsTick 无负载，重读一颗小档；幂等闸挡自家回声〕）。
  useEffect(() => {
    const root = status?.projectRoot ?? '';
    if (!root) return;
    let live = true;
    const load = () => {
      bridgeReadAnyText('.vscode/settings.json')
        .then((r) => { if (live) setEditorSettingsCurrent(readEditorSettings(r.content)); })
        .catch(() => { if (live) setEditorSettingsCurrent({}); });   // 档不在/读不出＝空档照实缺省
    };
    load();
    const off = onFsTick(load);
    return () => { live = false; off(); };
  }, [status?.projectRoot]);
  // B77：生效广播（设置档变 → 在场的才广播〔undefined＝没写＝不动现有档/缺省〕——「改完立刻能看到
  //  行为变化」的正主；视觉族全格广播、模型族全模型广播，建格铺档走 editorSettingsCurrent 现读）。
  useEffect(() => subscribeEditorSettings((shape) => {
    const o: Partial<EditorOptions> = {};
    if (shape.fontSize !== undefined) o.fontSize = shape.fontSize;
    if (shape.lineHeight !== undefined) o.lineHeight = shape.lineHeight;
    if (shape.fontFamily !== undefined && shape.fontFamily.trim()) o.fontFamily = shape.fontFamily;
    if (shape.minimap !== undefined) o.minimap = shape.minimap;
    if (shape.wordWrap !== undefined) o.wordWrap = shape.wordWrap;
    if (shape.renderWhitespace !== undefined) o.renderWhitespace = shape.renderWhitespace;
    if (Object.keys(o).length > 0) updateAllEditorOptions(o);
    if (shape.tabSize !== undefined) updateAllModelOptions({ tabSize: shape.tabSize });
    if (shape.insertSpaces !== undefined) updateAllModelOptions({ insertSpaces: shape.insertSpaces });
  }), []);
  // B76：alive 心跳＋正常关闭摘账（暴毙＝没机会摘＝下次 boot 被点名；心跳保多窗不互相误报）。
  useEffect(() => {
    markAlive(Date.now());
    const timer = setInterval(() => heartbeat(Date.now()), HEARTBEAT_MS);
    const bye = () => clearAlive();
    window.addEventListener('pagehide', bye);
    window.addEventListener('beforeunload', bye);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', bye);
      window.removeEventListener('beforeunload', bye);
    };
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);
  // R667pq：dockview 新建/换组后补一次关闭叉的 AT 隐藏；一帧合并，避免消息流触发全树扫。
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    const patch = (): void => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        hideDockTabCloseFromAT(root);
      });
    };
    patch();
    const observer = new MutationObserver(patch);
    observer.observe(root, { childList: true, subtree: true });
    return () => { if (raf) cancelAnimationFrame(raf); observer.disconnect(); };
  }, []);
  // R385：dockview 编辑区容器 ref（TabMenu 的中键/右键事件委托挂点——只盖编辑区 tab，底面板
  //   自绘 tab 不吃这套；容器与 api 都递给 TabMenu，监听在那头挂/摘）。
  const editorHostRef = useRef<HTMLDivElement>(null);
  // R962：AI 坞开合/窗宽变化会把编辑区 tab 条压窄，dockview 不替活动 tab 补滚动——320/280 档
  // 只剩「Welcome」，当前文件 tab 被裁在条外。只滚 tab 条自身，⛔ scrollIntoView 带跑整页。
  useEffect(() => {
    const host = editorHostRef.current;
    if (!host) return;
    const reveal = () => {
      const tab = host.querySelector<HTMLElement>('.dv-tabs-container .dv-tab.dv-active-tab');
      const strip = tab?.closest<HTMLElement>('.dv-tabs-container');
      if (!tab || !strip) return;
      const tr = tab.getBoundingClientRect();
      const sr = strip.getBoundingClientRect();
      if (tr.width >= sr.width) strip.scrollLeft += tr.left - sr.left;
      else if (tr.left < sr.left) strip.scrollLeft -= sr.left - tr.left;
      else if (tr.right > sr.right) strip.scrollLeft += tr.right - sr.right;
    };
    reveal();
    const ro = new ResizeObserver(reveal);
    ro.observe(host);
    const mo = new MutationObserver(reveal);
    mo.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);
  // B32：预览旗 → tab 斜体 class 同步腿。认 .dv-tab[data-tab-panel-id]（dockview 8.8.0 tab.ts
  //  实读锚，TabMenu 委托同一颗）——⛔ 摸 view.tab.element（tab 元素随组移动重造，引用会陈）；
  //  台账拍（subscribePreview）与布局拍（onDidLayoutChange——tab 重造后 class 重铺）两腿驱动。
  const syncPreviewTabCls = useCallback(() => {
    editorHostRef.current?.querySelectorAll('.dv-tab[data-tab-panel-id]').forEach((el) => {
      if (!(el instanceof HTMLElement)) return;
      const pid = el.dataset.tabPanelId ?? '';
      el.classList.toggle('vv-tab-preview', isPreview(pid));
      // B56：tab tooltip＝全路径（label 收基名后全路径住这里——VS Code tab hover 同款）。
      //  src/doc＝params.path、canvas＝params.src；其余格（欢迎/AI/快捷键页）无路径不铺。
      //  dockview 8.8 tab 只铺 aria-label⛔ 不铺 title 属性（dist 实读）——tooltip 这里自铺。
      const params = api?.getPanel(pid)?.params as { path?: string; src?: string | null } | undefined;
      const tip = typeof params?.path === 'string' && params.path ? params.path
        : typeof params?.src === 'string' && params.src ? params.src : null;
      if (tip !== null && el.title !== tip) el.title = tip;
    });
  }, [api]);
  useEffect(() => subscribePreview(syncPreviewTabCls), [syncPreviewTabCls]);
  useEffect(() => {
    if (!api) return;
    const ev = api.onDidLayoutChange(() => syncPreviewTabCls());
    return () => ev.dispose();
  }, [api, syncPreviewTabCls]);
  // B58：tab 基名台账重算（面板集＝真源——布局拍〔加/关/移组〕驱动；改名拍在 onSourceRenamed 补枪
  //  〔updateParameters ⛔ 布局事件〕）。算子/台账住 tabLabels.ts（SourcePanel 订阅现读——
  //  ⛔ 这里直接 setTitle 成第二写手）。
  const syncTabBases = useCallback(() => {
    if (!api) return;
    const entries: TabPathEntry[] = [];
    for (const p of api.panels) {
      const params = p.params as { path?: string; src?: string | null } | undefined;
      if (p.id.startsWith('src:') && typeof params?.path === 'string') entries.push({ id: p.id, path: params.path });
      else if (p.id === 'doc' && typeof params?.path === 'string') entries.push({ id: p.id, path: params.path });
      else if (p.id === 'canvas' && typeof params?.src === 'string' && params.src) entries.push({ id: p.id, path: params.src });
    }
    setTabBases(computeTabBases(entries));
  }, [api]);
  useEffect(() => {
    if (!api) return;
    syncTabBases();
    const ev = api.onDidLayoutChange(() => syncTabBases());
    return () => ev.dispose();
  }, [api, syncTabBases]);
  useEffect(() => { // 读档：记过的宽度/面板高回放（隐私模式读不进＝用默认值，⛔ 抛出炸工作台）。
    try {
      const v = Number(localStorage.getItem(SIDE_WIDTH_KEY));
      if (Number.isFinite(v) && v > 0) setSideWidth(clampSide(v));
    } catch { /* localStorage 不可用＝默认宽 */ }
    try {
      const v = Number(localStorage.getItem(PANEL_HEIGHT_KEY));
      if (Number.isFinite(v) && v > 0) setPanelHeight(clampPanel(v));
    } catch { /* localStorage 不可用＝默认高 */ }
    // B29：最大化态铺档（在高度铺档**之后**——最大化起窗＝高吃 PANEL_MAX；「用户拖过的高」档不动，
    //  还原时 panelPreMax=0→落 200 夹紧〔起窗即最大化的会话里没有「上一次拖的高」可念，200＝缺省正本〕）。
    try {
      if (localStorage.getItem(PANEL_MAX_STATE_KEY) === '1') {
        setPanelMaximized(true);
        setPanelHeight(PANEL_MAX);
      }
    } catch { /* localStorage 不可用＝不最大化 */ }
  }, []);
  // R592／#30：下发的是**落位后**那颗（`sideFit.width`），⛔ 用户的档——旧钉「宽度经 CSS var 下发」判据
  // 不变，随本批改地换代（同 R466⑪ 那条先例）。宽窗 ceiling 远大于 300 ⇒ 值与旧形逐档相同（真窗已核）。
  // R1041：拖拽期由 pointermove 直改同一颗变量，effect ⛔ 抢回去（侧栏宽度/游标每帧都在变）。
  const sideDrag = useRef<{ startX: number; startW: number; nextW: number; raf: number } | null>(null);
  useEffect(() => {
    if (sideDrag.current) return;
    rootRef.current?.style.setProperty('--ide-side', `${Math.round(sideFit.width)}px`);
  }, [sideFit.width]);
  useEffect(() => { rootRef.current?.style.setProperty('--ide-panel-h', `${Math.round(panelHeight)}px`); }, [panelHeight]);
  // 拖宽（pointer capture——拖出侧栏外也跟手；实时夹紧）。
  // R1041：拖拽期只改 CSS 变量（rAF 合拍），松手才 setState/落盘。旧形每帧 setSideWidth
  // 都重渲染整壳（侧栏树＋dockview 面板），而 dockview 的 messages 旧形还是每帧新对象，
  // 会连带全量重排——这就是「只有 AI 坞 sash 顺滑、其它调节卡」的根。变量直改只触发布局，
  // React 树一帧都不跑；松开那拍再提交真值。
  const onResizeDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const measured = e.currentTarget.parentElement?.getBoundingClientRect().width ?? sideFit.width;
    sideDrag.current = { startX: e.clientX, startW: measured, nextW: measured, raf: 0 };
  };
  const onResizeMove = (e: RPointerEvent<HTMLDivElement>) => {
    const st = sideDrag.current;
    if (!st) return;
    // ⑪：换手随位——左位＝光标右移加宽；右位＝光标左移加宽（手柄在侧栏**左**缘）。
    const delta = sideRight ? st.startX - e.clientX : e.clientX - st.startX;
    st.nextW = clampSide(st.startW + delta);
    if (st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      rootRef.current?.style.setProperty('--ide-side', `${Math.round(st.nextW)}px`);
    });
  };
  const onResizeUp = () => {
    const st = sideDrag.current;
    if (!st) return;
    sideDrag.current = null;
    if (st.raf) cancelAnimationFrame(st.raf);
    const finalW = clampSide(st.nextW);
    rootRef.current?.style.setProperty('--ide-side', `${Math.round(finalW)}px`);
    setSideWidth(finalW);
    try { localStorage.setItem(SIDE_WIDTH_KEY, String(Math.round(finalW))); } catch { /* 写不进＝内存里还留着 */ }
  };
  // R667pk：分隔条过去只有 pointer 拖。键盘用户无法改侧栏宽/面板高（WCAG 2.1.1）。
  // role=separator + tabIndex=0 + 方向键；Shift 加速、Home/End 到夹紧边界，落盘与拖拽同键。
  const onSideResizeKeyDown = (e: RKeyboardEvent<HTMLDivElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    setSideWidth((w) => {
      const next = e.key === 'Home' ? SIDE_MIN : e.key === 'End' ? SIDE_MAX
        : clampSide(w + ((e.key === 'ArrowRight') !== sideRight ? (e.shiftKey ? 48 : 16) : -(e.shiftKey ? 48 : 16)));
      try { localStorage.setItem(SIDE_WIDTH_KEY, String(Math.round(next))); } catch { /* 内存里仍生效 */ }
      return next;
    });
  };
  // R382：底面板拖高（上缘横条・pointer capture 照侧栏 resizer 同款手法）。量法＝delta：高度＝
  // 起点高−（现 y−起点 y），往上拖＝加高——布局偏移变了也算得对（⛔ 再算一遍面板在窗口里的
  // 绝对几何，那套几何一改版就漂）；实时夹紧 100–400。
  // R1041：与侧栏同款——拖拽期只改 CSS var（rAF 合拍），松手才 setState/落盘，⛔ 每帧重渲染整壳。
  const panelDrag = useRef<{ startY: number; startH: number; nextH: number; raf: number } | null>(null);
  const onPanelResizeDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const measured = e.currentTarget.parentElement?.getBoundingClientRect().height ?? panelHeight;
    panelDrag.current = { startY: e.clientY, startH: measured, nextH: measured, raf: 0 };
  };
  const onPanelResizeMove = (e: RPointerEvent<HTMLDivElement>) => {
    const st = panelDrag.current;
    if (!st) return;
    st.nextH = clampPanel(st.startH - (e.clientY - st.startY));
    if (st.raf) return;
    st.raf = requestAnimationFrame(() => {
      st.raf = 0;
      rootRef.current?.style.setProperty('--ide-panel-h', `${Math.round(st.nextH)}px`);
    });
  };
  const onPanelResizeUp = () => {
    const st = panelDrag.current;
    if (!st) return;
    panelDrag.current = null;
    if (st.raf) cancelAnimationFrame(st.raf);
    const finalH = clampPanel(st.nextH);
    rootRef.current?.style.setProperty('--ide-panel-h', `${Math.round(finalH)}px`);
    setPanelHeight(finalH);
    try { localStorage.setItem(PANEL_HEIGHT_KEY, String(Math.round(finalH))); } catch { /* 写不进＝内存里还留着 */ }
  };
  const onPanelResizeKeyDown = (e: RKeyboardEvent<HTMLDivElement>): void => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    setPanelHeight((h) => {
      const next = e.key === 'Home' ? PANEL_MIN : e.key === 'End' ? PANEL_MAX
        : clampPanel(h + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 48 : 16));
      try { localStorage.setItem(PANEL_HEIGHT_KEY, String(Math.round(next))); } catch { /* 内存里仍生效 */ }
      return next;
    });
  };
  // 三节可折叠（VS Code 侧栏 section 形——节头点击折叠/展开）。R387 起三节：'u'＝资源管理器（全量
  // 文件树，**缺省展开**＝仿装扩展后的缺省视图）、'src'＝编译源码、'doc'＝沙盒文档。
  // B6a 起第四节 'ol'＝大纲（活动源码格的 Verilog 模块清单——缺省展开，收放进同一颗 secOpen）。
  const [secOpen, setSecOpen] = useState(() => {
    // B82：开合态记忆（sideOpen/panelOpen 同族——读档铺初值，缺键＝全真缺省）。
    const s = readChromeMemory().secOpen;
    return { u: s?.u ?? true, src: s?.src ?? true, doc: s?.doc ?? true, ol: s?.ol ?? true };
  });
  // R455：一档一视图后，树视图（explorer/src/doc）只留 UnifiedTree 节头一颗头；
  // 旧「工程文件/资源管理器」双顶栏与两套刷新/折叠钮退役（R667aj）。
  const treeSideView = sideView === 'explorer' || sideView === 'src' || sideView === 'doc';
  // B82：三族开合账同拍写档（一颗键一趟 IPC——⛔ 各 setter 处手写）。
  useEffect(() => { writeChromeMemory({ sideOpen, panelOpen, secOpen }); }, [sideOpen, panelOpen, secOpen]);
  // 「全部折叠」＝树本体 remount（key=treeEpoch 换代＝整颗重挂回缺省开合；清展开记忆档）。
  // 4-① 后三节统一树 openByDefault 恒 false＝全收。旧台账族随懒加载换代整族退役——
  // 统一树的开合态自持在 arborist store（重挂缓存不动、不重拉）。按钮住 UnifiedTree 节头。
  const [treeEpoch, setTreeEpoch] = useState(0);
  const collapseTree = () => {
    if (status?.projectRoot) clearTreeOpenBooks(status.projectRoot);
    setTreeEpoch((e) => e + 1);
  };
  // 主题切换（「查看」菜单与活动栏栏底那颗共用）：切完即落盘——下次开窗不闪。
  // B74：三档循环 dark→light→system（跟随系统是第三档〔父会话第三件〕；hcDark 走「颜色主题…」快选——
  //  循环里再塞一颗＝按四下才回头的旋钮手感，VS Code 也不把 HC 塞进 Ctrl+K T 循环）。
  const setThemePref = (v: ThemeId | 'system') => {
    try { localStorage.setItem(THEME_KEY, v); } catch { /* 写不进＝本窗内仍生效 */ }
    setTheme(v);
  };
  const toggleTheme = () => setTheme((v) => {
    const next = v === 'dark' ? 'light' : v === 'light' ? 'system' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch { /* 写不进＝本窗内仍生效 */ }
    return next;
  });
  // B74：「颜色主题…」快选（VS Code workbench.action.selectTheme 的最小面——四档全列、当前在档标
  //  「（当前）」；选中即 setThemePref 落盘。Esc＝撤〔⛔ 说话〕）。
  const pickColorTheme = () => {
    void (async () => {
      const items: QuickPickItem[] = [
        { id: 'dark', label: t('深色') },
        { id: 'light', label: t('浅色') },
        { id: 'hcDark', label: t('深色高对比') },
        { id: 'system', label: t('跟随系统') },
      ].map((it) => ({ ...it, description: it.id === theme ? t('（当前）') : undefined }));
      const sel = await showPick({ title: t('选择颜色主题'), placeHolder: t('颜色主题'), items });
      if (!sel) return;
      if (sel.id !== theme) setThemePref(sel.id as ThemeId | 'system');
    })();
  };
  // 桥读数的「卸载后⛔ setState」守卫（轮询与刷新钮共用一颗）。
  // ⚠ React 18 StrictMode（main.tsx 包着）开发态把 effect 走一遍模拟卸载再重挂——只挂 cleanup 的
  //   ref 守卫会被那次模拟卸载永久关死（alive.current=false 再没人拨回来，桥读数全部静默丢弃，
  //   侧栏永远「读取中…」）；effect 体里先复位＝重挂后守卫重新武装，真卸载照旧关死。
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // 乱序守卫底座（R500，wb34§4）：清单读数两入口（reload 全量／reloadCounts 树操作补读）都写
  // setSources/setDocs——共一颗序号，后发补读作废先发在途回包（慢回包旧清单 ⛔ 盖新）。
  const listSeq = useRef(0);
  // R532·U8：换根布局守卫＋status 读数序号（两颗都 ref——reload/applyRootSwap 是 [] 闭包消费端，⛔ state）。
  const rootSwapGuard = useRef(false);
  const statusReadSeq = useRef(0);
  /** R532·U8（回放臂——住 status 读数腿）：守卫在场＝本窗刚走过 applyRootSwap（旧根布局已在关格潮前同步
   *  保写落旧键）。新根读数到手当场揭守卫＋回放该根的分档布局（换根补的欢迎格被换掉；无档/坏档＝欢迎格
   *  照旧）；桥断（根 falsy）＝不回放只揭守卫（欢迎格照旧＝先在行为）。揭守卫 ⛔ 带条件——死守卫把后续
   *  所有布局写腿焊死。全 ref 形（apiRef/入参 root——⛔ 读 state：reload 是 [] 闭包）。 */
  const replayRootSwapLayout = (root: string | null | undefined): void => {
    if (!rootSwapGuard.current) return;   // 守卫不在场＝日常读数，⛔ 碰布局
    rootSwapGuard.current = false;        // 揭守卫（回放成败都揭）
    const a = apiRef.current;
    if (!root || !a) return;              // 桥断/格未挂＝保持欢迎格
    try {
      const saved = localStorage.getItem(layoutKeyFor(root));
      if (saved) {
        const layout = JSON.parse(saved);
        if (layout && typeof layout === 'object' && Array.isArray(layout.panels) && layout.panels.length > 0) a.fromJSON(layout);
      }
    } catch { /* 坏档＝保持换根补的欢迎格（onReady 回放同款纪律） */ }
  };
  /** 清单刷新的主人（轮询到位后与头部「刷新」钮共用——⛔ 两处各拉一遍）。R387：资源管理器节的
   *  「清缓存重取根」也汇到这颗（uReload 计数递增→UnifiedTree 的缓存 effect——⛔ 第二套刷新入口）。 */
  const [uReload, setUReload] = useState(0);
  const reload = () => {
    // R497 P0-8（wb34）：无壳＝根永远不会到——放行挂载（none 档），⛔ 卡死 Dockview。
    if (!getVsCodeApiOrNull()) { setStatusKnown(true); return; }
    setSideErr(null);
    setUReload((n) => n + 1);
    const g = ++listSeq.current;
    const myStatus = ++statusReadSeq.current;   // R532·U8：status 腿序号——换根窗内更早发出的旧根读数回包 ⛔ 竞写新根回放（listSeq 同款纪律）
    bridgeListSources().then((r: SourcesList) => { if (alive.current && g === listSeq.current) setSources(r); })
      .catch((e: { message?: string } | null) => { if (alive.current && g === listSeq.current) { setSources(EMPTY_SOURCES); setSideErr(errorText(e)); } });
    bridgeListDocs().then((r: DocsList) => { if (alive.current && g === listSeq.current) setDocs(r); })
      .catch((e: { message?: string } | null) => { if (alive.current && g === listSeq.current) { setDocs(EMPTY_DOCS); setSideErr(errorText(e)); } });
    bridgeStatus().then((s: ShellStatus) => {
      // R532·U8：序号守卫＋新根到手＝换根回放臂当场揭守卫回放（回放先于写效应重订——同一回包内同步完成）。
      if (alive.current && statusReadSeq.current === myStatus) { setStatus(s); setStatusKnown(true); replayRootSwapLayout(s.projectRoot); }
    })
      .catch(() => { if (alive.current && statusReadSeq.current === myStatus) { setStatus(null); setStatusKnown(true); replayRootSwapLayout(undefined); } });
  };
  /** 树内文件操作落了盘 ⇒ 状态栏颗数这条**树外读数**跟着刷（r369 [s1] 实证：R387 懒树换代后产品
   *  操作只失效树的目录缓存，sources/docs 停在 boot 拍——删完档状态栏照念旧数）。⛔  bump uReload
   *  ——树那半它自己已经精准失效过了，再 bump＝白拉一遍。 */
  const reloadCounts = () => {
    if (!getVsCodeApiOrNull()) return;
    const g = ++listSeq.current;
    bridgeListSources().then((r: SourcesList) => { if (alive.current && g === listSeq.current) setSources(r); }).catch(() => { /* 读数腿坏照旧静默——reload 全量那半照管 */ });
    bridgeListDocs().then((r: DocsList) => { if (alive.current && g === listSeq.current) setDocs(r); }).catch(() => { /* 同上 */ });
  };
  /**
   * 批次⑮／§6-B：同窗换根成功后的前端重置序列（root-swapped 事件腿摆这——布局/树/沙盒的主人在本壳，
   * ⛔ 让 openWindowDecision 隔空摸 dockview）。顺序与理由（设计 §5 第 5 步逐条落地）：
   *  1. **先关所有格**：旧格 params.path/src 指旧根——若先 reload/fsTick，外部改动对账会拿旧路径在新根下
   *     读盘＝假「已删除」三选一；脏格已在换根前被 closeGuard 处理（取消＝根本走不到这），这里直关⛔ 再弹。
   *  2. **补 welcome 格**：Home 重挂＝最近清单/根行/设置出处重拉（"最近项目"那步的载体），⛔ 留空白编辑区。
   *  3. **setSrcOverride(null)**：旧根的编译目标覆盖是桥模块级内存态——⛔ 漏进新根下一张画布。
   *  4. **搜索会话清零**：旧根命中路径⛔ 还能点（点出去＝新根下查无此档的假错误）。
   *  5. **quickDirty=true**：换根后 quick-open 缓存作废；status.projectRoot 变了会重走全树，
   *     同根重开（generation 变了路径没变）就靠这颗脏旗兜住。
   *  6. **reload()**：源/文档清单＋status（标题/状态栏读 projectRoot）——watcher 侧刷新那步；
   *     设置面板在场＝靠 key=projectRoot 重挂（getConfig 现读新根的 .vscode/settings.json）。
   */
  const applyRootSwap = () => {
    const a = apiRef.current;
    if (a) {
      // R532·U8（保写）：关格潮前把旧根布局同步冲账落旧键——关格＋补欢迎格会触发布局事件，放行防抖尾巴/
      //   pagehide/效应重订的首写＝「只欢迎格」的脸盖进旧键（旧工程存档被毁＝换根布局丢失的正主）。
      try { localStorage.setItem(layoutKeyFor(statusRootRef.current), JSON.stringify(a.toJSON())); } catch { /* 写不进＝保写尽力（write 同款容忍） */ }
      // R532·U8（守卫）：布守卫——到新根读数回包（replayRootSwapLayout 揭）之间所有布局写腿 return。
      rootSwapGuard.current = true;
      // B4：批量关格挂起入栈＋两本账（已关栈/导航史）清场——旧根的格在新根下是死链
      //（⛔ Ctrl+Shift+T／Alt+← 把旧根格叫回来＝开格即错误脸的新病）。
      suspendClosed(() => { for (const p of a.panels.slice()) p.api.close(); });
      clearClosed();
      clearNav();
      mruClear();   // B10：MRU 栈同清（旧根格全是死链——clearNav 同点纪律）
      setMruTick(-1);   // B10：换根时悬挂的循环会话也收（cancelCycle 已含在 mruClear）
      invalidateSymbolIndex();   // B25：换根＝索引整本失效（旧根模块全是死链）
      // R666g（F1）：explorer 剪贴板同清——板里的账是**根相对**路径，旧形七本账独漏这一本：
      // 换根后对同名 rel 一记 cut 粘贴＝把新工程那颗真档搬走（跨工程误删级危害，⛔ 只在新窗进程天然隔离）。
      resetExplorerClipboard();
      // B78：model 台账同清——旧根 model（uri＝path 命名）在新根全是死内容，留着还会被同 rel 的
      //  新格命中复用（拿旧根 buffer 当新根文件＝比 undo 丢失更坏的假脸）。格已随 suspendClosed
      //  全关（owns=false ⛔ 连带销——这里点名清）。
      void loadMonaco().then((m) => { for (const mm of m.editor.getModels()) mm.dispose(); });
      a.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎') });
    }
    setSrcOverride(null);
    setSearchSession(EMPTY_SEARCH_SESSION);
    // R498-A（微型机探针实证）：换根＝AI 线程清场——cachedRoot 失效重解析，根真变才抹档
    // ＋广播（AIPanel 订阅处清内存线程；同根重开〔generation 变路径不变〕＝不动）。
    void aiThreadStorage.resetForRootSwap();
    quickDirty.current = true;
    reload();
  };
  // 本地存储写失败（配额满/隐私模式）目前只在 sandboxStore 里 console + 派事件；
  // 全局没有消费者＝用户以为“已保存”，刷新后整份沙盒消失。壳级收口成一枚 sticky 错误回执。
  useEffect(() => {
    const onStorageError = (e: Event) => {
      const d = (e as CustomEvent<{ key?: string; message?: string }>).detail;
      showNotice(
        t('本地存储写入失败（{key}）：{msg}——这次改动可能没保存住。', {
          key: String(d?.key ?? ''),
          msg: String(d?.message ?? t('未知原因')),
        }),
        { severity: 'error', sticky: true },
      );
    };
    window.addEventListener('vv-storage-error', onStorageError);
    return () => window.removeEventListener('vv-storage-error', onStorageError);
  }, []);
  // 两处挂载型 effect（桥读数轮询／fsChanged 监听）只挂一次，但回调要打“挂载当下”的
  // reload/applyRootSwap；直接闭包会被 exhaustive-deps 要求把每次渲染都换身份的函数塞进
  // 依赖＝监听与轮询反复重挂。ref 只负责把这两个主人递进 effect，依赖仍留空。
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const applyRootSwapRef = useRef(applyRootSwap);
  applyRootSwapRef.current = applyRootSwap;
  // 桥面读数（与 Home 同款的有界轮询：垫片没亮就等，4 秒后回静态树）。
  useEffect(() => {
    const reload = reloadRef.current;
    // R516·U2：非桌面壳也拨 statusKnown——浏览器/扩展宿主侧 ⛔ 永挂「加载中」脸（放行枪：
    // reload 的无壳臂同款；静态树是终态不是过渡态）。
    if (!isDesktopShell()) { setSources(EMPTY_SOURCES); setDocs(EMPTY_DOCS); setStatusKnown(true); return; }
    const poll = setInterval(() => {
      if (!getVsCodeApiOrNull()) return;
      clearInterval(poll);
      reload();
    }, 120);
    // R516·U2：4 秒垫片没亮＝回静态树——kill 到点补一发 reload（无壳臂拨 statusKnown 放行；
    // 有壳但慢＝reload 自己的 bridgeStatus 腿终会拨）。⛔ 只 clearInterval 扬长而去＝
    // 「4 秒后回静态树」的承诺只兑了一半（statusKnown 永假＝加载脸挂死）。
    const kill = setTimeout(() => { clearInterval(poll); if (!getVsCodeApiOrNull()) reload(); }, 4000);
    return () => { clearInterval(poll); clearTimeout(kill); };
  }, []);
  // R371／#202：watch 事件链的壳侧接点（审查 P1-3「清单无 watcher」正主的消费端）——宿主
  // notify watcher 盯工程根（.vv/.git 已在那头滤掉），把外部改盘重整为一句
  // `{vvh:'push',op:'fsChanged'}` 推到 vvh-message（垫片转 window message，与 configChanged
  // 同通道）。这里照 R367 面板/doc 通道的过滤形状（DocApp 的 `d.vvh === 'push' && d.op ===
  // 'bindingsChanged'` 同族）只认这一张 → 300ms 防抖调**既有** reload 主人（⛔ 另写第二套
  // 清单拉取；已有轮询/手动刷新链不动）。宿主那头已有 400ms 合并窗，这 300ms 只垫 webview
  // 内连发的第二道；⛔ 动 doc 通道（revert 语义是 .djs 既有线——watch 链只报「工程变了」）。
  // 卸载摘监听与计时器（⛔ 泄漏监听）。
  useEffect(() => {
    if (!isDesktopShell()) return;
    const reload = reloadRef.current;
    const applyRootSwap = applyRootSwapRef.current;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onFsChanged = (e: MessageEvent) => {
      const d = e.data as { vvh?: string; op?: string; kind?: string } | null;
      if (!d || d.vvh !== 'push' || d.op !== 'fsChanged') return;
      // 批次⑮／§6-B：换根成功走专用重置序列（⛔ 进通用 debounce——notifyFsTick 会让旧格拿旧路径
      // 在新根下对账＝假「已删除」三选一；applyRootSwap 第一步先清关，之后才刷新）。
      if (d.kind === 'root-swapped') { applyRootSwap(); return; }
      // 换根失败＝旧根原样（Rust 已回滚），没什么要重置的；失败面由 openProjectWindow 的调用方摆。
      if (d.kind === 'root-swap-failed') return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(reload, 300);
      quickDirty.current = true;   // 批次②：走树缓存同拨脏（下次开 files 模重走）
      invalidateSymbolIndex();   // B25：改盘＝索引脏（⛔ 拿旧索引卖「文件删了还跳得过去」）
      notifyFsTick();   // R423：清单层刷清单，源码格层各自对账（推送不带路径——每格读盘比基线，抖动闸住在各格）
      // E12（19 号档·fs 事件链批）：搜索失效腿——fsChanged 扇出第五腿。外部改盘后命中集是
      // 旧盘面的照片（点陈旧行号/死档还挂清单），旧形只有换根才清会话。会话有回包才抬旗
      //（没结果＝无陈旧可言）；stale 只标记⛔ 清结果（SearchView 横幅照实说＋一键重搜；
      // 替换两路自有内容验证/宿主重扫守卫，不用禁）。
      setSearchSession((s) => (s.receipt && !s.stale ? { ...s, stale: true } : s));
    };
    window.addEventListener('message', onFsChanged);
    return () => {
      window.removeEventListener('message', onFsChanged);
      if (timer) clearTimeout(timer);
    };
    // effect []：reload 是渲染期闭包（alive/桥读数都是稳定件），挂一次
  }, []);
  const onReady = (e: DockviewReadyEvent) => {
    setApi(e.api);
    // R383：会话恢复（VS Code 基本功）——上次布局存 localStorage，重开窗原样回放（params 一并回＝
    // 源码格/画布格自动重编译重装载）。无档/坏档/空布局＝欢迎格缺省（⛔ 白屏）；⛔ 回放审计面板。
    let restored = false;
    try {
      // R497 P0-8（wb34）：分档键（layoutKeyFor）——全局单键＝冷启动回放别的工程的格（读盘失败横幅）。
      const saved = localStorage.getItem(layoutKeyFor(status?.projectRoot));
      if (saved) {
        const layout = JSON.parse(saved);
        if (layout && typeof layout === 'object' && Array.isArray(layout.panels) && layout.panels.length > 0) {
          e.api.fromJSON(layout);
          restored = true;
        }
      }
    } catch { restored = false; }   // 坏档＝当没存过（⛔ 抛出炸壳）
    if (!restored) e.api.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎') });
    // R407／I5：AI 面板归位 dockview——「常驻右栏」＝宽窗缺省开：归位前的旧布局档没这颗面板
    // （addAuxPanel 在场＝no-op 不会撞已恢复的 ai 格）、窄窗不补开（R392 同判据）。
    if (window.innerWidth >= 1080) {
      const mainPanel = e.api.activePanel ?? e.api.panels[0];   // addPanel 会把活动面板拨成 ai——先记编辑区那颗。
      addAuxPanel(e.api);
      // 起窗活动面回到编辑区（AI 坞是停靠面不是编辑面：键盘/新面板落位语义都该落在编辑区——
      // 留成 ai＝r164[2a] 那族「点卡开的格不在活动组」失守）。
      mainPanel?.focus();
    }
  };
  // R381／#202：命令面板＋文件快开（cmdk）——双模（Ctrl+Shift+P 命令／Ctrl+P 文件）；键表全走既有真通道。
  const [palette, setPalette] = useState<{ open: boolean; mode: PaletteMode }>({ open: false, mode: 'commands' });
  // 批次②：quick-open 文件域＝walkQuickOpenFiles（childrenOf 全树走＋四预算帽＋truncatedReason 点名）——
  // 旧数据源（listSources/listDocs 编译域两份清单）退役：帽咬 200 颗在面板脸上不吭声、域外文件快开查无此件。
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  // R667d（c26）：开单前的焦点主人——Esc/点外掀走时还给它（VS Code 快开同款）。
  //  原主已卸载（如上一格编辑器被换掉）⇒ 兜底交还活动编辑器；⛔ 任其落到 body 让键盘打空。
  const paletteReturnFocus = useRef<HTMLElement | null>(null);
  // R667pt：Radix 只给背景挂 aria-hidden，背景里的按钮/输入仍然 Tab 可达（axe aria-hidden-focus）。
  // 命令面板 portal 在 body，给 #root 补 inert 才真把背景从键盘/读屏两面摘掉；关单一并撤。
  useEffect(() => {
    const rootEl = document.getElementById('root');
    if (!rootEl) return;
    if (palette.open) rootEl.setAttribute('inert', '');
    else rootEl.removeAttribute('inert');
    return () => rootEl.removeAttribute('inert');
  }, [palette.open]);
  const quickRef = useRef<{ files: string[]; scan: QuickOpenScan | null }>({ files: [], scan: null });
  const quickRunId = useRef(0);
  const [quickTick, setQuickTick] = useState(0);   // 缓存版本号（onBatch 节流＋走树收口拨）
  const [mruList, setMruList] = useState<string[]>(() => { try { return parseMru(localStorage.getItem(QUICKOPEN_MRU_KEY)); } catch { return []; } });
  const recordMru = (id: string): void => setMruList((prev) => {
    const next = touchMruList(prev, id);
    try { localStorage.setItem(QUICKOPEN_MRU_KEY, JSON.stringify(next)); } catch { /* 写不进＝本窗内仍生效（THEME_KEY 同档） */ }
    return next;
  });
  const runQuickWalk = (): void => {
    const my = ++quickRunId.current;
    quickRef.current = { files: [], scan: null };
    quickDirty.current = false;
    let coalesce: ReturnType<typeof setTimeout> | null = null;
    void walkQuickOpenFiles((p) => bridgeChildrenOf(p), {
      onBatch: (b) => {
        if (my !== quickRunId.current) return;   // 换根/重走＝旧腿的回流照丢（⛔ 旧根清单灌新根）
        quickRef.current.files.push(...b);
        // 面板开着才拨 tick，且 150ms 合流（⛔ 每波全量重排——用户没在看时走树零渲染）。
        if (paletteRef.current.open && paletteRef.current.mode === 'files' && !coalesce) {
          coalesce = setTimeout(() => { coalesce = null; setQuickTick((n) => n + 1); }, 150);
        }
      },
      isCancelled: () => my !== quickRunId.current,
    }).then((scan) => {
      if (my !== quickRunId.current) return;
      quickRef.current.scan = scan;
      setQuickTick((n) => n + 1);
    });
  };
  // 预热走树：工程根就位即开走（VS Code 文件索引同款——按下 Ctrl+P 时清单已在；换根＝旧腿按 runId 自灭）。
  // R457 性能：旧形在挂载 effect 里**同步**起一棵全量走树，和首屏渲染/编辑器装载抢同一帧，
  //   大工程下这正是「启动窗口极慢」的一段。挪到浏览器空闲帧（timeout 2s 保底，空闲永远不来
  //   也要把清单备好），首屏先可交互；换根/卸载取消还没开跑的那一腿（已开跑的仍由 runId 自灭）。
  useEffect(() => {
    if (!isDesktopShell() || !status?.projectRoot) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const idleId = w.requestIdleCallback(() => runQuickWalk(), { timeout: 2000 });
      return () => { w.cancelIdleCallback?.(idleId); };
    }
    const timer = window.setTimeout(() => runQuickWalk(), 200);
    return () => window.clearTimeout(timer);
  }, [status?.projectRoot]);
  const openPalette = (mode: PaletteMode): void => {
    // 脏（fsChanged 来过）才重走——增量化刷新（⛔ 每次开面板都重走全树）。
    if (mode === 'files' && isDesktopShell() && status?.projectRoot && quickDirty.current) runQuickWalk();
    const a = document.activeElement;
    // R667pj：从标题栏下拉点进命令面板时，activeElement 是随菜单卸载的 menuitem；
    // 把归还目标上提到稳定的菜单触发钮，否则 Esc 后只能落到 body/编辑器兜底。
    const menu = a instanceof HTMLElement ? a.closest<HTMLElement>('[data-titlebar-menu]') : null;
    const menuId = menu?.getAttribute('data-titlebar-menu');
    const trigger = menuId ? document.querySelector<HTMLElement>(`[data-titlebar-menu-btn="${menuId}"]`) : null;
    paletteReturnFocus.current = trigger ?? (a instanceof HTMLElement ? a : null);
    setPalette({ open: true, mode });
  };
  // R667d（c26）：Esc／点外掀走——把焦点还给开单前的主（卸载了⇒活动编辑器）。
  //  setTimeout(0) 排在 Radix 关闭补焦（原主没了→body）之后，补的就是那条缺口。
  const dismissPalette = (): void => {
    setPalette((v) => ({ ...v, open: false }));
    window.setTimeout(() => {
      const prev = paletteReturnFocus.current;
      if (prev && prev.isConnected && prev !== document.body && prev !== document.documentElement) { prev.focus(); return; }
      focusActiveEditor();
    }, 0);
  };
  canvasOpenFilesRef.current = () => openPalette('files');
  // 批次 A2：设置面开合（settings.open 命令〔Mod+,〕／「文件」菜单／B8c 齿轮菜单里的「设置」项——三路同一颗）。
  const [settingsOpen, setSettingsOpen] = useState(false);
  // F12／U11：开壳预选族——齿轮「键盘快捷键」＝开**同一扇**设置壳并落在第九族那格（⛔ 再开一扇窗・
  //  ⛔ 第二套快捷键脸）。写这颗的唯一入口＝下面 ctx.openSettings（菜单路与命令路同源，⛔ 第二颗 setter）；
  //  每次开都现写（Mod+,／「文件」菜单那两路带 family 缺席＝回 'all'，⛔ 让上一族的预选偷偷跟回来）。
  const [settingsGroup, setSettingsGroup] = useState<SettingsGroupId | 'all'>('all');
  // B9：键盘快捷键开格主人的 ref 桥（ctx 构建早于 openKeybindings 定义——渲染期赋值现调，apiRef 同款）。
  const openKeybindingsRef = useRef<() => void>(() => {});
  // B8c：齿轮「管理」菜单开合（VS Code Manage 形——设置从单动作钮升成菜单主入口）。
  const [gearMenu, setGearMenu] = useState<{ x: number; y: number } | null>(null);
  // 批次⑭／§6-B：开窗决策那句上屏（诚实回退／记住没写成；取消＝⛔ 说话）。
  const reportOpenWindow = (r: OpenProjectOutcome): void => {
    if (r.canceled) return;
    // R589（C）：成句交共用那颗（每路一行，⛔ 在这里再列一遍 bits——两处各写一遍＝会漂）。
    const text = openOutcomeText(r);
    if (text) showNotice(text, { severity: r.swapError || r.openError ? 'error' : 'warn' });
  };
  // G13（22 号档）：决策臂整条 rejects＝⛔ unhandled rejection 静默——照实 toast。
  const reportOpenFailure = (e: unknown): void => {
    showNotice(t('打开工程没成：{msg}', { msg: errorText(e, 200) }), { severity: 'error' });
  };
  // R666i（c6・画布先占幕形・真核幕验定罪）：开 .v＝src＋画布联建，画布（params.src）或 doc
  //（params.path）抢激活＝activeId 缺席，可展示的文件明明在场——幕上 Ctrl+Shift+S/Ctrl+Z 吐
  // 「没有活动源码编辑器」＝假话（VS Code 的 active editor＝活动文件语义，⛔ 押 DOM 焦点时序）。
  // 这颗 helper 把「当前展示面板所属文件」递给 workbenchFocus 的 pickFocusEntry 兜底（查无＝
  // undefined 照旧走 B38 照实说，⛔ 猜格）。
  const activeDocPathForFallback = (): string | undefined => {
    const p = api?.activePanel;
    if (!p || p.id.startsWith('src:')) return undefined;
    const params = p.params as { path?: string; src?: string | null } | undefined;
    if (typeof params?.path === 'string' && params.path) return params.path;
    if (typeof params?.src === 'string' && params.src) return params.src;
    return undefined;
  };
  // 批次 A1：命令上下文——每渲染重建（壳态真源仍在本组件，注册表⛔ 反向 import 壳），ctxRef 持最新：
  // 全局 keydown 只挂一次，经 ctxRef 现读（⛔ 把 api/status 焊进闭包＝旧值漂移）。
  const ctx: CommandContext = {
    projectRoot: status?.projectRoot ?? null,
    sideOpen, auxOpen, panelOpen,
    terminalOpen: panelOpen && panelTab === 'terminal',   // 97-1：toggleTerminal 勾态（⛔ 问题/输出 tab 冒充）
    sideView,
    // ⑪（R466）：侧栏位置读数（view.sidePanelLocation 的勾态判据）＋换位主人。
    sideRight,
    toggleSideLocation,
    // B11：禅模式读数（view.zenMode 勾态判据）。
    zenMode: zen,
    // B28：面包屑显隐读数（渲染期现读档——toggle 广播拍带它换；⛔ 存 state＝第二颗真源）。
    // R666y（c22）：Appearance 族勾态读数＝**函数形**（菜单开的那刻现读真源——VS Code menu model 同款。
    //  ⛔ boolean 快照：IdeShell 主件没订 focus 广播（589 那颗 bumpCursor 住 SourcePanel＝光标每敲一枪
    //  必炸全壳重渲染＝格内本地 tick 的设计初衷），快照形＝toggle 后壳不重渲染＝勾态停旧账。
    //  breadcrumbsOn 同案转正（B28 旧快照＝本批连坐换形）。）
    breadcrumbsOn: () => readBreadcrumbsPref() ?? true,
    wordWrapOn: wordWrapState,
    minimapOn: minimapState,
    indentGuidesOn: indentGuidesState,
    stickyScrollOn: stickyScrollState,
    renderWhitespaceOn: renderWhitespaceState,
    columnSelectionOn: columnSelectionState,   // 88-1：R666y 勾态族第六颗
    // R497 P0-7（wb34）：模态层占线读数——palette/设置页两颗宿主 state 投影；quickInput 队列
    //  由 onKey 现读 getActiveRequest（notify 只催 Layer 重渲染，壳的 ctx 不跟着重算，⛔ 读旧账）。
    modalOpen: palette.open || settingsOpen,
    // 批次⑭／§6-B：开工程两臂走那颗共用决策（⛔ 直调 vvh_open_project 各开各的）；诚实回退那句上屏。
    openProject: () => { void openProjectWindow().then(reportOpenWindow).catch(reportOpenFailure); },
    reopenProject: () => { void openProjectWindow(status?.projectRoot ?? undefined).then(reportOpenWindow).catch(reportOpenFailure); },
    // B45：project.openRecent——快选最近清单（桌面宿主 vvh_recent_projects 直读⛔ 编历史；读不出/
    //  空账＝照实说）＋openProjectWindow 同一颗开窗决策（reportOpenWindow 同一颗上屏）。
    openRecent: () => {
      void (async () => {
        const recent = await desktopInvoke<string[]>('vvh_recent_projects').catch(() => null);
        if (!recent || recent.length === 0) {
          showNotice(t('没有最近打开的工程。'), { severity: 'info' });
          return;
        }
        const sel = await showPick({
          title: t('打开最近的工程…'),
          placeHolder: t('选择要打开的工程目录'),
          items: recentPickItems(recent),
        });
        if (!sel) return;   // Esc＝撤（⛔ 说话）
        const r = await openProjectWindow(plainPath(sel.id));
        reportOpenWindow(r);
      })();
    },
    newWindow: () => {
      // R666b（D3）：净态新窗（VS Code File>New Window）——语义与错面都住 Rust 腿（vvh_new_window）。
      void desktopInvoke('vvh_new_window').catch((e) => {
        showNotice(t('新窗口起不来：{msg}', { msg: errorText(e, 200) }), { severity: 'error' });
      });
    },
    initProject: () => {
      // R666b（D2）：initProject 从 Home 私藏按钮升格为正式命令——执行臂吃**同一颗** RPC 主人
      //（⛔ 第二套初始化流程・成功句与 Home 同文）；落完骨架 reload 刷新树面（.vv 新档要现身）。
      void bridgeInitProject().then((r) => {
        showNotice(t('.vv 骨架已就绪：新建 {c} 件，保留 {k} 件', { c: r.created.length, k: r.kept.length }), { severity: 'info' });
        reload();
      }).catch((e) => {
        // R1039：用户看不懂 `[API_SURFACE_DENIED] ... rpc 端点 ...`；这里与欢迎页共用同一颗人话翻译。
        const fail = initProjectFailure(errorText(e, 1000));
        showNotice(t('初始化没成：{msg}', { msg: fail.message }), { severity: 'error' });
      });
    },
    newDoc: () => { void bridgeNewDoc('circuit').then((r) => requestIdeOpen({ kind: 'doc', path: r.opened })); },
    toggleSide: () => setSideOpen((v) => !v),
    toggleAux,
    togglePanel: () => setPanelOpen((v) => !v),
    // P5-7：workbench.toggleTerminal〔Ctrl+`〕——开面板切终端 tab／已是＝翻面。
    toggleTerminal: toggleTerminalPanel,
    // R466（用户验收③⑤）：terminal.new——「终端(T)▸新建终端」执行臂（见 newTerminalPanel 注）。
    newTerminal: newTerminalPanel,
    killTerminal: killTerminalPanel,   // R666q（c14）：vv-term-kill 同通道两拍形
    // R466（用户验收③）：explorer.newFile/newFolder——「文件▸新建文件/新建文件夹」执行臂
    // （侧栏开到 explorer 档＋信封递 tree-u——树内 ExplorerOps openNamePrompt 同一颗主人）。
    explorerNewFile: () => openExplorerOp('new-file'),
    explorerNewFolder: () => openExplorerOp('new-folder'),
    // R466（用户验收③）：帮助(H) 族——开应用内置文档格（⛔ 不再拼工程根相对路径：空工程里没有这些文件）。
    openGettingStarted: () => requestIdeOpen({ kind: 'help', doc: 'getting-started' }),
    openReadme: () => requestIdeOpen({ kind: 'help', doc: 'readme' }),
    showAbout: () => showNotice(t('Verilog Visualizer {v} —— Verilog 学习与电路可视化工作台（桌面壳）。', { v: APP_VERSION }), { severity: 'info' }),
    // 检查更新：GitHub Releases 通道版本对账——新料上屏＋浏览器开下载页；离线/不可达走 error 臂说真话
    //（⛔ 把「没接通」报成「已是最新」）。升级动作本体仍是下载新包覆盖装（安装器无静默自替换）。
    checkUpdate: async () => {
      // R665：扩展壳 webview⛔ 报桌面账（版本线与安装包都不是用户手里的东西）——指回宿主那颗命令。
      // ⚠ 判据必须走 isDesktopShell()（__TAURI__ 主人）：app.html 的 Tauri 垫片同样装了
      //   acquireVsCodeApi（桥 RPC 复用同一条），拿 getVsCodeApiOrNull() 判壳会把桌面误判成扩展，
      //   「帮助 ▸ 检查更新」在桌面永远只弹扩展提示、从不发 Releases 请求。
      if (!isDesktopShell()) {
        showNotice(t('这里是扩展壳：请用命令面板「Verilog Visualizer: 检查扩展更新」对账扩展版本线。'), { severity: 'info' });
        return;
      }
      showNotice(t('正在检查更新…'), { severity: 'info' });
      const res = await checkForUpdates(APP_VERSION);
      if (res.state === 'newer') {
        const win = window.open(res.url, '_blank', 'noopener');
        showNotice(win
          ? t('发现新版本 {v}——已在浏览器打开下载页。', { v: res.latest })
          : t('发现新版本 {v}——下载页：{u}', { v: res.latest, u: res.url }), { severity: 'info' });
      } else if (res.state === 'latest') {
        showNotice(t('已是最新版本（{v}）。', { v: APP_VERSION }), { severity: 'info' });
      } else {
        showNotice(t('更新通道没接通（离线或 GitHub 不可达）——当前版本 {v}。', { v: APP_VERSION }), { severity: 'warn' });
      }
    },
    // 批次 C1：搜索视图两路（view.search 走 toggle＝收起/切档；search.focus 走 open＝开＋聚焦）。
    toggleSearchView,
    openSearchView,
    // R455／报障单⑤：三视图各一路（命令面板可直达；与活动栏钮同颗 toggleSideView）。
    'workbench.showSourceView': () => toggleSideView('src'),
    'workbench.showSandboxView': () => toggleSideView('doc'),
    'workbench.showOutlineView': () => toggleSideView('outline'),
    toggleTheme,
    // B74：workbench.colorTheme——「颜色主题…」快选（四档全列；同 setThemePref 落盘）。
    pickColorTheme,
    openBlankCanvas: () => requestIdeOpen({ kind: 'canvas', src: null }),
    closeActivePanel: () => { const ap = api?.activePanel; if (ap) void closePanelsGuarded([ap]); },   // R422：脏格走 closeGuard 确认链
    // R423：editor.reload——ack 总线形（没接住＝明确反馈，⛔ 无声失败）。
    reloadActiveSource: () => { if (!requestSourceReload()) showNotice(t('没有可重载的活动源码格。'), { severity: 'warn' }); },
    // R666m（c10）：菜单/palette 的「保存当前文件」直呼臂——台账摸格（画布先占幕形吃 c6 兜底同一把尺）；
    // 无格＝照实说（B38）；执行住格内主人 saveDirtyNow（干净 no-op・脏＝对账落盘・回执上屏全在那头）。
    saveActiveSource: () => { if (!saveInFocus(activeDocPathForFallback())) showNotice(t('没有活动源码编辑器。'), { severity: 'warn' }); },
    // B1：editor.gotoLine〔Ctrl+G〕——转到行流程与状态栏点击同一颗主人。
    gotoLine: () => { void gotoLineInteractive(); },
    // B18：editor.gotoSymbol——quickOutline 执行臂（无臂＝诚实拒⛔ 静默；keybinding 真拦截在 Monaco〔scope local〕）。
    gotoSymbol: () => { if (!quickOutlineInFocus(activeDocPathForFallback())) showNotice(t('没有可用的活动源码格。'), { severity: 'warn' }); },
    // B2b：editor.changeLanguageMode——语言模式快选与状态栏点击同一颗主人。
    changeLanguageMode: () => { void pickLanguageInteractive(); },
    // B21：editor.changeIndentKind——缩进单位快选（流程住 editorPrefs.ts）。
    changeIndentKind: () => { void pickIndentKindInteractive(); },
    // R1023：窄档状态栏藏掉的三颗读数，命令面板直呼同一颗流程。
    changeTabSize: () => { void pickTabSizeInteractive(); },
    changeEol: () => { void pickEolInteractive(); },
    changeEncoding: () => { void pickEncodingInteractive(); },
    // B25：workbench.gotoSymbolInWorkspace〔Ctrl+T〕——工程符号索引（触发时快照；走树＝quickOpen
    //  同一颗、读文件＝readSource、解析＝outlineVerilog——⛔ 第三套）；空索引＝快选空态说破。
    gotoSymbolInWorkspace: () => {
      void (async () => {
        const idx = await ensureSymbolIndex(async () => {
          const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
          return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
        });
        const items: QuickPickItem[] = idx.map((s) => ({
          id: `${s.path}:${s.line}`,
          label: s.name,
          description: `${s.path}:${s.line}`,
        }));
        const sel = await showPick({
          title: t('转到工程符号…'),
          placeHolder: idx.length === 0 ? t('工程里（Verilog 域）没有模块声明。') : t('输入以过滤模块名'),
          items,
        });
        if (!sel) return;
        const s = idx[items.indexOf(sel)];
        if (s) requestIdeOpen({ kind: 'src', path: s.path, line: s.line });
      })();
    },
    // B3：分栏/组聚焦/组间移动——编排住 editorGroups.ts；不可分栏照实拒（⛔ 静默失败）。
    splitEditor: (dir: SplitDirection) => {
      if (!api) return;
      const r = splitActiveEditor(api, dir);
      if (r === 'no-editor') showNotice(t('没有活动编辑器可分栏。'), { severity: 'warn' });
      else if (r === 'non-source') showNotice(t('只有源码格支持分栏。'), { severity: 'warn' });
    },
    focusGroup: (n: number) => { if (api) focusGroupByIndex(api, n); },
    moveActivePanel: (dir: MoveDirection) => { if (api) moveActivePanel(api, dir); },
    // B4a：workbench.reopenClosedEditor〔Ctrl+Shift+T〕——弹栈按 id 形分流重开（台账住 closedPanels.ts；
    //  重开走既有 open* 主人〔去重/retarget 一颗〕，⛔ 直接 addPanel 拼第二套）。
    reopenClosedEditor: () => {
      const e = popClosed();
      if (!e) { showNotice(t('没有可重新打开的编辑器。'), { severity: 'warn' }); return; }
      reopenEntry(e);
    },
    // B27：workbench.reopenClosedEditorPick——快选列已关栈（新→旧）＋选中重开（摘出那颗——
    //  重开后不再在栈〔VS Code 同款〕；空栈＝诚实拒，快选悬着期间被弹走＝照实拒）。
    reopenClosedEditorPick: () => {
      void (async () => {
        const entries = listClosed();
        if (entries.length === 0) { showNotice(t('没有可重新打开的编辑器。'), { severity: 'warn' }); return; }
        const items: QuickPickItem[] = entries.map((e) => ({
          id: e.id,
          label: e.title ?? e.id,
          description: e.id,
        }));
        const sel = await showPick({ title: t('打开最近关闭的编辑器…'), placeHolder: t('最近关闭（新→旧）'), items });
        if (!sel) return;
        const e = removeClosed(sel.id);
        if (!e) { showNotice(t('那颗已经被重开过了。'), { severity: 'warn' }); return; }
        reopenEntry(e);
      })();
    },
    // B4b：workbench.navigateBack/Forward〔Alt+←/→〕——台账弹目，已关格跳过（getPanel 现查⛔ 快照）。
    navigateBack: () => {
      if (!api) return;
      let e = navBack();
      while (e && !api.getPanel(e.panelId)) e = navBack();
      if (e) api.getPanel(e.panelId)?.focus();
    },
    navigateForward: () => {
      if (!api) return;
      let e = navForward();
      while (e && !api.getPanel(e.panelId)) e = navForward();
      if (e) api.getPanel(e.panelId)?.focus();
    },
    // B26：组内 tab 循环〔Ctrl+PageDown/PageUp〕——算子住 editorGroups.ts；单 tab 组/无活动格＝
    //  静默（VS Code 同款——无环可绕不是错误，⛔ 弹 notice 吵）。
    nextEditor: () => {
      const ap = api?.activePanel;
      if (!ap) return;
      cycleInGroup(ap.group.panels, ap, 1)?.focus();
    },
    previousEditor: () => {
      const ap = api?.activePanel;
      if (!ap) return;
      cycleInGroup(ap.group.panels, ap, -1)?.focus();
    },
    // B7b：编辑器命令族——流程住 editorActions.ts（⛔ 壳里各写一遍）。
    toggleWordWrap: () => toggleWordWrap(),
    toggleMinimap: () => toggleMinimap(),
    // B13：族扩两颗（缩进参考线/黏着滚动——同颗主人）。
    toggleIndentGuides: () => toggleIndentGuides(),
    toggleStickyScroll: () => toggleStickyScroll(),
    // B47：显示空白字符（流程住 editorActions.ts 同族——⛔ 壳里再写档真源）。
    toggleRenderWhitespace: () => toggleRenderWhitespace(),
    // B71：列选择模式（同族主人）。
    toggleColumnSelection: () => toggleColumnSelection(),
    fontZoomIn: () => fontZoom(1),
    fontZoomOut: () => fontZoom(-1),
    // B8a：F6 焦点环〔F6／Shift+F6〕——环序与执行住 focusRing.ts。
    focusNextPart: () => focusNextPart(false),
    focusPreviousPart: () => focusNextPart(true),
    // B11：view.zenMode——toggle 与 Esc Esc 手势同主人（进出都这颗）。
    toggleZen: () => setZen((v) => !v),
    // B28：view.toggleBreadcrumbs——流程住 editorActions.ts（写档＋notifyFocus 广播）。
    toggleBreadcrumbs: () => toggleBreadcrumbs(),
    // B16：关闭命令族——活动格为锚（无活动格＝诚实拒⛔ 静默；组界定/快照/守卫住 closePanels.ts）。
    closeOtherEditors: () => {
      const ap = api?.activePanel;
      if (!api || !ap) { showNotice(t('没有活动编辑器。'), { severity: 'warn' }); return; }
      closePanelsWithGuard(api, othersOfGroup(ap));
    },
    closeEditorsToTheRight: () => {
      const ap = api?.activePanel;
      if (!api || !ap) { showNotice(t('没有活动编辑器。'), { severity: 'warn' }); return; }
      closePanelsWithGuard(api, rightOfGroup(ap));
    },
    closeAllEditors: () => {
      if (!api) { showNotice(t('没有活动编辑器。'), { severity: 'warn' }); return; }
      closePanelsWithGuard(api, allPanels(api));
    },
    // B20：窗口缩放三臂——档与 DOM 是真源（⛔ React state：zoom 生效不靠重渲染）。
    windowZoomIn: () => { const z = stepZoom(readWindowZoom(), 1); writeWindowZoom(z); applyWindowZoom(z); },
    windowZoomOut: () => { const z = stepZoom(readWindowZoom(), -1); writeWindowZoom(z); applyWindowZoom(z); },
    windowZoomReset: () => { writeWindowZoom(1); applyWindowZoom(1); },
    // B24：workbench.reloadWindow——脏格现数（isDirtyPanel 投影）→ 守卫算子（有脏 danger 确认，
    //  无脏直载）；真源 reload＝location.reload（⛔ 静默丢脏——closeGuard 同族纪律）。
    reloadWindow: () => {
      const dirtyCount = api ? api.panels.filter(isDirtyPanel).length : 0;
      void reloadWindowGuarded({
        dirtyCount,
        confirm: (n) => showConfirm({
          title: t('重新加载窗口'),
          message: t('{n} 颗编辑器有未保存的改动——重载会丢掉它们。', { n }),
          confirmLabel: t('仍要重载'),
          cancelLabel: t('取消'),
          danger: true,
          anchor: 'reload-window',
        }),
        reload: () => window.location.reload(),
      });
    },
    // B37：workbench.saveAll——脏格现数（isDirtyPanel 投影）→ closeGuard 批量算子（同一颗保存臂
    //  串行逐颗；一颗失败中止＋如实报）。零脏＝静默 no-op（VS Code 同款——不是失败⛔ 刷通知）。
    saveAllEditors: () => {
      if (!api) return;
      void saveAllDirty(api.panels.filter(isDirtyPanel));
    },
    // R666c（c3）：workbench.saveAs——活动源码格的另存臂（台账直呼——⛔ 合成键轮询：原生另存框
    // 不在 getActiveRequest 账内，polling 会把「用户还在挑」误判成失败）。无格＝B38 同族照实说。
    saveAsActiveEditor: () => {
      if (!saveAsInFocus(activeDocPathForFallback())) showNotice(t('没有活动源码编辑器。'), { severity: 'warn' });
    },
    // B65：撤销上次跨文件改名（台账/盖回编排住 renameCrossFile 同一颗——⛔ 壳里再摸桥）。
    undoCrossFileRename: () => { void undoLastCrossFileRename(); },
    // B38：Monaco 内建动作（foldAll/jumpToBracket 族）——台账臂执行；无活动源码格＝照实说
    //  （palette 来路常见：焦点在 palette 输入框，「没接住的命令」⛔ 无声失败同族纪律）。
    runEditorAction: (actionId) => {
      if (!runActionInFocus(actionId, activeDocPathForFallback())) showNotice(t('没有活动源码编辑器。'), { severity: 'warn' });
    },
    // R531·U10（16 号档 P3）：editor.find/editor.replace〔Mod+F／Mod+H·mac Mod+Alt+F〕——
    //  先 focusActiveEditor 拉回活动格再开 Monaco 内建查找/替换框（动作 id 实读 findModel.js:49/57：
    //  actions.find／editor.action.startFindReplaceAction）；无活动格＝B38 同族纪律照实说，⛔ 无声失败。
    findReplace: (mode) => {
      const noEditor = t('没有活动源码编辑器。');
      const fb = activeDocPathForFallback();
      if (!focusActiveEditor(fb)) { showNotice(noEditor, { severity: 'warn' }); return; }
      if (!runActionInFocus(mode === 'find' ? 'actions.find' : 'editor.action.startFindReplaceAction', fb)) {
        showNotice(noEditor, { severity: 'warn' });
      }
    },
    canvasCmd: dispatchCanvasCmd,
    openPalette,
    openSettings: (family) => { setSettingsGroup(family ?? 'all'); setSettingsOpen(true); },
    // B9：workbench.openKeyboardShortcuts——开格主人在本组件（单例幂等）。
    openKeybindings: () => openKeybindingsRef.current(),
    windowControl: (op) => {
      if (op === 'close') { void requestWindowClose(); return; }
      void desktopInvoke('vvh_window_control', { op }).catch((e) => {
        showNotice(t('窗口操作失败：{msg}', { msg: errorText(e) }), { severity: 'error' });
      });
    },
  };
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  // 批次 A1：全局单一 keydown——键位解析走注册表（resolveKeybinding：global 作用域＋when 过滤＋
  // priority 裁决）。旧手写 if 链（R381/R422 的 7 键）退役：palette 展示的键位与真拦截从此同源
  //（⛔ 两套真相——「面板写着 Ctrl+B 却没人拦」那族病的根治）。editor.save 标 scope:'local'
  // 不在这里拦（真拦截＝SourcePanel 自己的 window keydown，closeGuard 合成派发依赖那颗）。
  useEffect(() => {
    const platform = currentPlatform();
    const onKey = (e: KeyboardEvent): void => {
      // R497 P0-7（wb34）：模态层占线＝全局键位不拦（palette/设置页/quickInput 自己管键盘）——
      // 否则面板开时 Ctrl+B/P/J 仍翻后台面板、quickInput 里 Ctrl+P 把文件面板叠到对话框上。
      if (ctxRef.current.modalOpen || getActiveRequest() !== null) return;
      const cmd = resolveKeybinding(e, ctxRef.current, platform);
      if (!cmd) return;
      // VS Code 口径：已绑定命令命中即 preventDefault（哪怕执行炸）；审查修：执行走 runCommand
      // 统一 catch＋error notice——⛔ 直调 cmd.run：异常时默认行为已被吃、命令没跑＝快捷键静默失灵。
      e.preventDefault();
      runCommand(cmd.id, ctxRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // B20：启动铺窗口缩放档（首挂载一次性——之后的切换走 ctx 三臂；⛔ React state＝DOM/档即真源）。
  //  p89：注册**真 webview zoom** 后端（桌面壳 setZoom——视口/dpr 跟随＝T5/T6 两病的根治；
  //  权限缺/扩展壳＝null→windowZoom 照旧 CSS 兜底）。
  useEffect(() => {
    registerZoomBackend(isDesktopShell() ? desktopSetZoom : null);
    applyWindowZoom(readWindowZoom());
  }, []);
  // 命令清单＝注册表投影（批次 A1：⛔ 硬编码数组——palette/菜单/键位三处消费同一张名册 definitions.ts；
  // 批次②：isChecked 上脸〔toPaletteItems 投影〕＋MRU 加权〔与文件同账——命令面板也抬「最近用过」〕）。
  const paletteCommands: PaletteItem[] = toPaletteItems(ctx).map((it) => ({
    ...it,
    weight: mruWeight(it.id, mruList),
    run: () => { recordMru(it.id); it.run(); },
  }));
  // 文件快开清单＝走树缓存（批次②：真实文件树——⛔ 编译域清单冒充完整；.djs 走 doc 档、
  // 其余走 src 档〔SourcePanel 域分流：域内 readSource／域外 readAnyText，R388 既有〕）。
  const paletteFiles: PaletteItem[] = useMemo(() => quickRef.current.files.map((rel) => {
    const id = 'file:' + rel;
    const isDoc = /\.djs$/i.test(rel);
    return {
      id,
      group: isDoc ? t('文档') : t('文件'),
      title: rel,
      weight: mruWeight(id, mruList),
      focusEditorAfter: true,   // R667d（c26）：快开开档＝焦点进编辑器（VS Code 同款；⛔ 停在 tab 条）
      run: () => { recordMru(id); requestIdeOpen(isDoc ? { kind: 'doc', path: rel, name: rel } : { kind: 'src', path: rel, name: rel }); },
    };
  }),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- quickTick＝缓存版本号（onBatch/走树收口拨），mruList＝台账版本
  [quickTick, mruList]);
  // 诚实注脚（search.rs 纪律的脸）：盘点中＝「已见几颗」；帽咬＝点名哪颗——⛔ 静默截断冒充完整。
  const quickScan = quickRef.current.scan;
  const quickNotice = !isDesktopShell() ? undefined
    : !quickScan ? (quickRef.current.files.length > 0 ? t('文件清单盘点中（已见 {n} 颗）…', { n: quickRef.current.files.length }) : undefined)
      : quickScan.truncated
        ? quickScan.truncatedReason === 'files' ? t('工程很大——快开清单只盘到前 {n} 个文件（上限 {cap}）。', { n: quickScan.files.length, cap: QUICKOPEN_FILE_CAP })
          : quickScan.truncatedReason === 'dirs' ? t('工程很大——快开清单只走了 {n} 个目录就停了（上限 {cap}）。', { n: quickScan.visitedDirs, cap: QUICKOPEN_DIR_CAP })
            : quickScan.truncatedReason === 'depth' ? t('有目录深过 {d} 层——快开清单没进那下面（达到深度上限）。', { d: SCAN_DEPTH })
              : t('有目录条目太多——快开清单里那层只读出前一部分。')
        : undefined;
  // R367／#202：单实例面板主人（openCanvas/openDoc/openWelcome）——canvas/doc 的面板 id 恒定
  // （字面量 'canvas'/'doc'，⛔ 变化 id 再开一格＝多 tab 回潮），已开＝retarget（panel.api.updateParameters
  // 换参数＋setTitle 换 tab 名）＋focus，面板⛔ 重开。
  // 单 current：宿主 {vvh:'doc'} 通道是单 current（Rust open_doc_at 只记一颗 current 文档），
  // 多 doc tab 会互相串台——单 current 语义钉死在这里，多 tab＝后续刀。
  /** R407／I5：编辑面板落位主人——AI 面板归位 dockview 后它所在的组是右坞停靠面，新编辑面板 ⛔
   *  落进去（AI 栏吞编辑 tab＝归位变形成「编辑区旁多一列编辑区」）。活动面板不是 ai ⇒ 照旧落
   *  活动组；是 ai ⇒ 落第一个非 ai 面板所在的组（welcome 优先——起窗形）；全空（只剩 AI 坞）⇒
   *  null（addPanel 不带 position，dockview 落唯一组）。 */
  const editorAnchorPanel = (): string | null => {
    if (!api) return null;
    const active = api.activePanel;
    if (active && active.id !== AI_PANEL_ID) return active.id;
    const fallback = api.getPanel('welcome') ?? api.panels.find((p) => p.id !== AI_PANEL_ID);
    return fallback ? fallback.id : null;
  };
  /** R516·U5：编辑面板落位**参数**主人——anchor 在场＝锚定；anchor 空但 AI 坞在场＝落 AI 坞
   *  左侧建新组（⛔ 不带 position 直落＝进 AI 320px 定宽组吞编辑 tab；⛔ 落 AI 右侧＝把 AI 栏
   *  挤进正文）；真零面板＝null（addPanel 不带 position——dockview 落唯一组）。 */
  const editorPanelPosition = (): { position: AddPanelPositionOptions } | null => {
    const anchor = editorAnchorPanel();
    if (anchor) return { position: { referencePanel: anchor } };
    // R1040：关欢迎页后 AI 是唯一组、铺满编辑区；新编辑面板在 AI 左侧建组，
    // 让 AI 回到右坞身份（宽度由上面的钳制臂收回用户档）。
    if (api?.getPanel(AI_PANEL_ID)) return { position: { referencePanel: AI_PANEL_ID, direction: 'left' } };
    return null;
  };
  const openCanvas = (src: string | null, name?: string, focus = true) => {
    if (!api) return;
    // R473（#202 用户报障④）：nonce 每次现造——retarget（同 src 再开）也强制 CanvasApp 重算闭包
    // （绑定表/源码现读现判）；key 仍＝src（不重挂、面板状态不丢），nonce 只拨重编译那一拍。
    const nonce = Date.now();
    const existing = api.getPanel('canvas');
    if (existing) {
      existing.api.updateParameters({ src, nonce });
      existing.api.setTitle(baseOf(name ?? t('电路画布')));   // B56：label＝基名
      // 2026-12-08 真机：AI compile.compileAndShow 每编一次都走这里，无条件 focus 会把用户
      // 正打字的格反复拽回画布（「无法点击其他区域」）。focus=false＝只换内容，不抢焦点。
      if (focus) existing.focus();
      wbFireRef.current?.();   // R441：retarget（updateParameters/setTitle）⛅ dockview 事件——上下文补拍
      return;
    }
    const pos = editorPanelPosition();
    api.addPanel({
      id: 'canvas', component: 'canvas', title: baseOf(name ?? t('电路画布')), params: { src, nonce },
      // dockview `inactive`＝加格但不设活动格（8.8 原生字段；⛔ 自造 setActive 二次抢焦点）
      ...(focus ? {} : { inactive: true }),
      ...(pos ?? {}),
    });
  };
  const openDoc = (path: string, name?: string, focus = true, fromHostInit = false) => {
    if (!api) return;
    const existing = api.getPanel('doc');
    // 关格后迟到的那一发 init（DocPanel 卸载前已发的 bridgeOpenDoc 回包）⛔ 把格开回来。
    // 只吞同路径短窗；不同路径（新建/换档）照旧开，人主动点（fromHostInit=false）也不受影响。
    const closed = docClosedRef.current;
    if (!existing && fromHostInit && closed && closed.path === path && Date.now() - closed.at < 1500) return;
    if (existing) {
      const currentPath = (existing.params as { path?: unknown } | undefined)?.path;
      // 宿主 init 的幂等闸：同一份文档的正文已经由 DocApp 的 window listener 吃了，
      // 这里再 updateParameters（新 nonce）只会让 DocPanel 重发 bridgeOpenDoc → 再收 init，
      // 无限刷屏（真机：新建 .djs 后点 X 关不掉、焦点被反复拽回）。同路径 = 只补标题/焦点，不拨 nonce。
      if (fromHostInit && currentPath === path) {
        if (focus) existing.focus();
        return;
      }
      const retarget = () => {
        existing.api.updateParameters({ path, nonce: Date.now() });
        existing.api.setTitle(baseOf(name ?? path));   // B56：label＝基名
        if (focus) existing.focus();
        wbFireRef.current?.();   // R441：retarget（updateParameters/setTitle）⛅ dockview 事件——上下文补拍
      };
      // UI-PENDING-61-2：换档会重建 DocApp，必须先走与关闭同一套脏格确认（保存/不保存/取消）；
      // 取消＝不换档，保存失败＝不换档。⛔ 让另一份 .djs 静默盖掉未保存画布。
      if (isDirtyPanel(existing)) {
        void (async () => { if (await confirmDirtyPanels([existing])) retarget(); })();
        return;
      }
      retarget();
      return;
    }
    const pos = editorPanelPosition();
    api.addPanel({
      id: 'doc', component: 'doc', title: baseOf(name ?? path), params: { path, nonce: Date.now() },
      ...(focus ? {} : { inactive: true }),
      ...(pos ?? {}),
    });
  };
  /** 帮助▸使用指南/README：单实例 docs 格；正文由 DocsPanel 从内嵌档取，⛔ 走 openSource 的工程根读盘。 */
  const openHelpDoc = (doc: HelpDocId) => {
    if (!api) return;
    const existing = api.getPanel('workbench:docs');
    if (existing) {
      const current = (existing.params as { doc?: unknown } | undefined)?.doc;
      if (current === doc) { existing.focus(); return; }
      existing.api.updateParameters({ doc });
      existing.api.setTitle(t(helpDocOf(doc).title));
      existing.focus();
      wbFireRef.current?.();   // retarget（updateParameters/setTitle）⛅ dockview 事件——上下文补拍
      return;
    }
    const pos = editorPanelPosition();
    api.addPanel({ id: 'workbench:docs', component: 'docs', title: t(helpDocOf(doc).title), params: { doc }, ...(pos ?? {}) });
  };
  // R377／#202：源码格打开主人（ideBus 第四档 kind:'src' 的收端）——侧栏激活与 AI 面板 file_edit
  // 工具卡的「在源码格打开」共用这一颗（⛔ 两处各写一遍格 id/去重＝迟早漂成两种开格）。
  // H 刀的格 id 逻辑原样搬：单实例不靠恒定 id（源码格可多开）而按 params.path 认格。
  const openSource = (path: string, line?: number, opts?: { preview?: boolean }) => {
    const protectedDir = integrityDirHit(path, false);
    if (protectedDir) {
      showNotice(t('「{dir}/」是工具完整性目录，不能当普通文档打开；请在对应功能页查看。', { dir: protectedDir }), { severity: 'warn' });
      return;
    }
    if (!api) return;
    // R370：去重按 params.path 认格（⛔ 只认面板 id）——改名 retarget 后面板 id 仍是旧
    // `src:<from>`（dockview 面板 id 只读），改名≠重开；旧名新建同颗文件时 id 撞车（react 层
    // onDidAddPanel 直接 throw）＝旧格已随改名迁走，新格 id 加序号后缀照开。
    const existing = api.panels.find((p) => p.id.startsWith('src:') && (p.params as { path?: string } | undefined)?.path === path);
    if (existing) {
      // R384：带 line 的跳转（问题行点击）——retarget params 让格内 Monaco reveal 到那行
      if (line !== undefined) existing.api.updateParameters({ path, line });
      existing.focus();
      // UI-128：恢复确认撞上布局已回放的同路径格——让格内把暂存日记灌进现有 model。
      requestRestoreIntoOpen(path);
      // B32：正式打开（双击/快开/搜索/问题行）撞上预览格＝转正（VS Code「打开即 Keep」）。
      if (!opts?.preview) pinPreview(existing.id);
      return;
    }
    const id = `src:${path}`;
    const freshId = api.getPanel(id) ? `${id}#${api.panels.length}` : id;
    // B32：预览换档——旧预览（必干净：编辑即转正）关掉再开新（VS Code single preview slot）。
    if (opts?.preview) {
      const closeId = planPreviewSwap(currentPreviewId(), freshId);
      if (closeId) api.getPanel(closeId)?.api.close();
    }
    // R407／I5：源码格同走 editorPanelPosition 落位主人（⛔ 落进 AI 坞的组）。
    const pos = editorPanelPosition();
    api.addPanel({ id: freshId, component: 'source', title: baseOf(path), params: { path, ...(line === undefined ? {} : { line }) }, ...(pos ?? {}) });   // B56：label＝基名（全路径住 tooltip）
    if (opts?.preview) markPreview(freshId);
  };

  // 批次 C1：搜索命中跳转＝行跳走 openSource 主人（⛔ 第二套格 id/去重逻辑），列由随后
  // 一颗**整包** updateParameters 补上（dockview 的 updateParameters 语义不押注合并/替换——
  // 每次都给全 {path,line,column} 三键，两种语义下落都成立）。格按 params.path 现找：
  // 上一行 openSource 已同步建好/认好格，这里必有所属面板。
  const jumpToHit = (path: string, line: number, column: number) => {
    openSource(path, line);
    if (!api) return;
    const p = api.panels.find((x) => x.id.startsWith('src:') && (x.params as { path?: string } | undefined)?.path === path);
    p?.api.updateParameters({ path, line, column });
  };
  // R421／批次⑫-A③：拖到编辑区＝打开（VS Code 同款）——正统接线＝编辑区 host 注册为 react-dnd
  // 真 drop target（accept:'NODE'＝react-arborist 缺省拖拽类型串）。根因（HTML5BackendImpl
  // .handleTopDragOver）：页内拖拽进行中，「脚下无 target」的区域会被它的 window 冒泡监听写
  // dropEffect='none'＝浏览器压根不发 drop（host 自己 preventDefault 挡不住——它写在后头）。
  // 注册真 target＝canDrop 真＝写 'move'，drop 链自然通；旧方案（window 泡尾 fixup 抢写
  // dropEffect）已废——抢一个字段不是设计契约，运行时读数还自相矛盾。
  // ⚠ DndProvider 上提 main.tsx 根：侧栏拖源与本 target 必须共用同一 manager（两颗 Provider
  //   的 monitor 互不通信；HTML5Backend 同一 root 第二实例直接 throw）。
  // ⚠ 三颗 Tree 都吃 dndManager＝根 Provider 那颗（useDragDropManager 现取）：react-arborist 的
  //   TreeProvider 内建 DndProvider（getDndProviderProps：无 dndManager 就 {backend:HTML5Backend}
  //   自造），而 react-dnd 的全局单例在 StrictMode 效应清理里会被 refCount 归零置 null——树比根
  //   Provider **晚挂载**（数据到位才渲染）时内建那颗就另造第二个 HTML5Backend 实例＝
  //   "Cannot have two HTML5 backends" 崩壳（探针实锤）。dndManager 共享＝arborist 自家测试
  //   文件认证的正统模式（"shared external DndProvider + dndManager prop"）。
  const dndManager = useDragDropManager();
  // 只认页内拖拽态（dragOpen 共享模块，UnifiedTree dragstart 写入）：外部文件拖入 leaves 空＝
  // canDrop false＝⛔ 抢那条链（原行为不变）。
  // ⚠ drop 落手用 ref 承载：openDoc/openSource 是普通函数（每渲染重建，首帧 api 还是 null）——
  //   useDrop deps [] 若锁死首帧闭包，落那一刻就是死链。
  const editorDropFnRef = useRef<() => void>(() => { });
  editorDropFnRef.current = () => {
    const rels = getDraggingLeaves();
    if (rels.length === 0) return;
    clearDraggingLeaves();
    for (const rel of rels) {
      if (isDocRel(rel)) openDoc(rel);
      else openSource(rel);
    }
  };
  const editorDropRef = useRef<HTMLDivElement>(null);
  const [{ isOver: editorDragOver }, editorDropTarget] = useDrop(() => ({
    accept: 'NODE',
    canDrop: () => getDraggingLeaves().length > 0,
    drop: () => { editorDropFnRef.current(); },
    collect: (m) => ({ isOver: m.isOver() && m.canDrop() }),
  }), []);
  editorDropTarget(editorDropRef);
  /* B72：外部 OS 文件拖进编辑器区＝拷进工程根**并打开**（VS Code「拖文件进窗口即打开」的工程域版——
   *  域界诚实注见 externalDrop 头注：工程外文件没有原地打开的桥，「打开」＝先拷进来再开格；
   *  .djs→文档格、其余→源码格〔isDocRel 一颗主人〕；汇报那句与资源管理器区同拼）。 */
  const dropOsFilesIntoEditor = async (files: File[]) => {
    const outcome = await copyOsFilesIntoProject('', files, makeDropWriter(bridgeCreateFile, bridgeWriteTextFile, bridgeChildrenOf));
    for (const c of outcome.copied) {
      if (isDocRel(c.path)) openDoc(c.path);
      else openSource(c.path);
    }
    const line = copyOutcomeLine(outcome, t('工程根'));
    if (line) showNotice(line, { severity: outcome.failed.length > 0 ? 'warn' : 'info' });
  };
  //  R370／#202：改名联动（收 H 刀已知局限）——explorer 重命名成功后（ExplorerOps onSourceRenamed
  // 回调）已开的格随迁，⛔ 留死路径：
  //  源码格 params.path 命中（文件夹改名＝前缀折行，remapDirs 同一套段界纪律）→ updateParameters
  //  （tab 标题与 savedVersionId 由格内脏标记链重算——IdeShell 盲 setTitle 会把脏前缀洗白）；
  //  画布格正编译该源（params.src 命中）→ updateParameters＋setTitle（画布无脏态，标题就是路径）；
  //  doc 格（.djs 单 current）同迁 params.path——DocPanel 的 effect 会按新路径重发 bridgeOpenDoc。
  // UI-PENDING-61-2：改名前的脏文档守卫——已开 .djs 有未保存画布时，先把它保存到**旧路径**
  //（文件此刻还在，写盘是真落盘），再允许 ExplorerOps 改名；保存失败/用户取消＝改名取消。
  // 否则改名后 DocPanel 按新路径重读盘面，画布里的未保存编辑被静默吞掉。
  const beforeSourceRename = async (from: string, _to: string): Promise<boolean> => {
    if (!api) return true;
    const panel = api.getPanel('doc');
    if (!panel || !isDirtyPanel(panel)) return true;
    const oldPath = (panel.params as { path?: string } | undefined)?.path ?? '';
    const fp = from + '/';
    const affected = oldPath === from || oldPath.startsWith(fp);
    if (!affected) return true;
    const ok = await showConfirm({
      title: t('文档有未保存的修改'),
      message: t('「{name}」还有未保存的画布修改。重命名会换掉文件路径；先保存到当前文件，再改名。', { name: baseOf(oldPath) }),
      confirmLabel: t('保存并重命名'),
      cancelLabel: t('取消重命名'),
    });
    if (!ok) return false;
    const saved = await saveDocPanel(panel.id);
    if (!saved) {
      showNotice(t('文档保存失败，重命名已取消。'), { severity: 'error' });
      return false;
    }
    return true;
  };
  const onSourceRenamed = (from: string, to: string) => {
    if (!api) return;
    const fp = from + '/';
    const retarget = (p: string) => (p === from ? to : p.startsWith(fp) ? to + p.slice(fp.length) : null);
    for (const panel of api.panels) {
      const params = panel.params as { path?: string; src?: string | null } | undefined;
      if (panel.id.startsWith('src:') && params?.path) {
        const next = retarget(params.path);
        if (next) panel.api.updateParameters({ path: next });
      } else if (panel.id === 'canvas' && params?.src) {
        const next = retarget(params.src);
        if (next) { panel.api.updateParameters({ src: next }); panel.api.setTitle(baseOf(next)); }   // B56/B58：label＝基名（B56 漏收这口）
      } else if (panel.id === 'doc' && params?.path) {
        const next = retarget(params.path);
        if (next) { panel.api.updateParameters({ path: next }); panel.api.setTitle(baseOf(next)); }
      }
    }
    syncTabBases();   // B58：改名拍补枪（updateParameters ⛔ 布局事件——消歧账不等人）
    wbFireRef.current?.();   // R441：改名折行 ⛅ dockview 事件——上下文补拍（页签名/粘滞文本随迁）
  };
  // 回欢迎格（HomeLink 的 requestIdeOpen({kind:'welcome'})）：已有欢迎 tab＝focus，没有＝照 onReady 同款补开。
  const openWelcome = () => {
    if (!api) return;
    const existing = api.getPanel('welcome');
    if (existing) { existing.focus(); return; }
    const pos = editorPanelPosition();
    api.addPanel({ id: 'welcome', component: 'welcome', title: t('欢迎'), ...(pos ?? {}) });
  };
  // B9：键盘快捷键面板开格主人（单例——在场聚焦、缺席开格；锚点与 openWelcome 同款）。
  //  ⚠ ctx 在本函数之前构建（依赖链 editorAnchorPanel 也在 ctx 后）——ctx.openKeybindings 经
  //    openKeybindingsRef 现调（apiRef/ctxRef 同款渲染期赋值，⛔ 把 api 焊进开格闭包＝旧值漂移）。
  const openKeybindings = () => {
    if (!api) return;
    const existing = api.getPanel('workbench:keybindings');
    if (existing) { existing.focus(); return; }
    const pos = editorPanelPosition();
    api.addPanel({ id: 'workbench:keybindings', component: 'keybindings', title: t('键盘快捷键'), ...(pos ?? {}) });
  };
  openKeybindingsRef.current = openKeybindings;
  // B27：已关格 → 重开分流（B4a 弹栈与 B27 快选同主人——⛔ 两份 id 形判据；
  //  ctx 引用走闭包延迟求值〔open* 主人定义在 ctx 后〕——与 openKeybindingsRef 的显式 ref 两形并存，
  //  这里选闭包形（分流不依赖 apiRef 之外的运行时值——open* 主人自身每渲染重建）。
  const reopenEntry = (e: ClosedPanelEntry): void => {
    if (e.id.startsWith('src:')) { const p = (e.params as { path?: string } | undefined)?.path; if (p) openSource(p); }
    else if (e.id === 'canvas') openCanvas((e.params as { src?: string | null } | undefined)?.src ?? null, e.title);
    else if (e.id === 'doc') { const p = (e.params as { path?: string } | undefined)?.path; if (p) openDoc(p, e.title); }
    else if (e.id === 'workbench:docs') {
      const doc = (e.params as { doc?: unknown } | undefined)?.doc;
      openHelpDoc(doc === 'readme' ? 'readme' : 'getting-started');
    }
    else if (e.id === 'welcome') openWelcome();
  };
  // R367／#202：ideBus 订阅（effect [api]——api 未挂时订阅也没处开格；发端都住在壳内的格里，
  // dockview ready 早于一切可点面）。卸载退订（onIdeOpen 回执原样交还 cleanup——⛔ 泄漏监听）。
  useEffect(() => {
    if (!api) return;
    return onIdeOpen((d) => {
      if (d.kind === 'canvas') openCanvas(d.src, d.name, d.focus !== false);
      else if (d.kind === 'doc') openDoc(d.path, d.name, d.focus !== false, d.fromHostInit === true);
      else if (d.kind === 'src') {
        // B66：带 column 的来件（peek 跳转）走 jumpToHit 主人（行跳＋列补枪同一颗）；⛔ 裸 openSource 丢列。
        // B67：preview 旗透传（问题面板单击＝预览、双击＝正式——openSource 预览格决策同一颗）。
        if (d.column !== undefined) jumpToHit(d.path, d.line ?? 1, d.column);
        else openSource(d.path, d.line, { preview: d.preview });
      }
      else if (d.kind === 'help') openHelpDoc(d.doc);
      else openWelcome();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect [api]：open* 是渲染期闭包，api 一变即重订
  }, [api]);
  // R383：布局变化→300ms 防抖写 localStorage（fromJSON 回放用；toJSON 全量含 params）。
  // R497 P0-8（wb34）：键按工程根分档（layoutKeyFor——全局单键＝窗 A 盖窗 B）；效应按根重订
  //  （换根换键）；防抖撞关窗（pagehide 前 timer 未到点）＝最后一改白摆——pagehide 冲账。
  useEffect(() => {
    if (!api) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const write = (): void => {
      // R532·U8：换根窗守卫——旧键已同步保写，窗内任何写＝「只欢迎格」的脸盖进分档键。
      if (rootSwapGuard.current) return;
      // R619／#33：坞钳咬中的布局⛔ 落盘——窄档钳值写进分档键＝下次宽屏 fromJSON 焊死（用户没拖过它）；
      // 退咬腿（clamp effect）交回原宽后补写真形，钳中别的布局变更由那一笔一并带上。
      if (aiClampGuardRef.current) return;
      try { localStorage.setItem(layoutKeyFor(status?.projectRoot), JSON.stringify(api.toJSON())); } catch { /* 写不进＝内存里还留着 */ }
    };
    layoutWriteRef.current = write;
    const flush = (): void => {
      if (timer) { clearTimeout(timer); timer = null; write(); }
    };
    const ev = api.onDidLayoutChange(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, 300);
    });
    window.addEventListener('pagehide', flush);
    write();
    return () => { window.removeEventListener('pagehide', flush); if (timer) clearTimeout(timer); ev.dispose(); };
    // status?.projectRoot＝键的分档维度（换根换键）
  }, [api, status?.projectRoot]);
  // R422：脏关闭守卫接线——dockview 8.8.0 ⛔ 可取消的关闭事件（工单原设想的 onWillClosePanel 实读
  //   dist 不存在；× ＝.dv-default-tab-action 的 click→api.close，tab 条键盘 Delete/Backspace 走
  //   _closeTab）⇒ 在编辑容器装捕获层拦截（installCloseGuard：脏格 preventDefault 转三选确认，
  //   干净格原样放行）。卸载摘监听；api 未就绪时不装（onReady 之后才有容器内 DOM）。
  useEffect(() => {
    const host = editorHostRef.current;
    if (!api || !host) return;
    return installCloseGuard(api, host);
  }, [api]);
  // 批次⑮／§6-B：同窗换根挂钩——openWindowDecision 的「本窗」臂换根前先走这颗。
  //  UI-138：这里只**问完**脏格（保存/丢弃/取消），⛔ 当场关格：宿主换根校验/起 watcher 失败时
  //  旧根与全部格原样还在（尤其「丢弃」选择也不会先丢）。真关格留给成功后的 applyRootSwap 清关潮。
  useEffect(() => {
    if (!api) { registerRootSwapHooks(null); return; }
    registerRootSwapHooks({
      guardDirtyClose: async () => {
        const dirty = api.panels.filter(isDirtyPanel);
        if (dirty.length === 0) return true;
        return await confirmDirtyPanels(dirty);
      },
    });
    return () => registerRootSwapHooks(null);
  }, [api]);

  const allEmpty = sources !== null && docs !== null && sources.sources.length === 0 && docs.docs.length === 0;
  // B5b：空编辑区显隐真源已在布局段声明（editorEmpty——auxTick 强制重渲染带它走）。
  // B8c：齿轮「管理」菜单真项（设置/键盘快捷键/命令面板/转到文件——全走 ctx 主人，⛔ 空枪装饰项）。
  //  B9：键盘快捷键入列（VS Code Manage 菜单同位——「首选项」族的键盘面入口）。
  const gearItems: ContextMenuItem[] = [
    { id: 'gear-settings', label: t('设置'), action: () => ctxRef.current.openSettings() },
    { id: 'gear-keybindings', label: t('键盘快捷键'), action: () => ctxRef.current.openSettings('keybindings') },
    { id: 'gear-palette', label: t('命令面板'), action: () => ctxRef.current.openPalette('commands') },
    { id: 'gear-files', label: t('转到文件'), action: () => ctxRef.current.openPalette('files') },
  ];
  // B5c：窗口标题读数（渲染期现读 api.activePanel.title——dockview 的事实，⛔ 存 state）；
  //  脏点认 `● ` 前缀（SourcePanel syncDirtyTitle 的既有契约——标题栏⛔ 再造一颗脏判据）。
  const activeRawTitle = api?.activePanel?.title ?? null;
  const activeDirty = !!activeRawTitle?.startsWith('● ');
  const activeTitle = activeRawTitle?.replace(/^● /, '') ?? null;
  // R667ag（c55）：状态栏只念工程根末两段（完整路径进 title）——旧形在 1600 窗口占掉左半行，
  // 而「工程目录」这颗读数的用途是认出当前工程，不是把整串盘符摊开。
  const projectRootLabel = status?.projectRoot
    ? status.projectRoot.split(/[\\/]/).filter(Boolean).slice(-2).join('\\')
    : '';
  // R853：320 档左簇只够 131px，末两段仍要省略；≤480 退到基名，目录名整颗可读。
  const projectRootBase = status?.projectRoot
    ? status.projectRoot.split(/[\\/]/).filter(Boolean).slice(-1)[0] ?? ''
    : '';
  // R892：starved（窄到连 170px 侧栏下界都放不下）时 fitSideColumn 交回 width=0，
  // 但 aside 仍留着 1px 边框、搜索内容还能从 width:0 的盒里漏出 16px 一条。
  // 统一用「真的在屏上」这颗判据：aside 不渲染，活动栏的 aria-expanded/controls 同步为假。
  const sideVisible = sideOpen && !zen && sideFit.width > 0;
  return (
    <div className="ide-shell" data-workbench-root data-workbench-zen={zen ? '' : undefined} ref={rootRef}>
      {/* R667me：键盘用户绕过标题栏/活动栏/侧栏几十个停靠点的第一颗跳转链接；
          平时视觉隐藏，Tab 到时浮出，落在已带 tabIndex=-1 的编辑区容器。 */}
      <a className="ide-skip-link" href="#vv-main-content"
        onClick={(e) => { e.preventDefault(); document.getElementById('vv-main-content')?.focus(); }}>{t('跳到主内容')}</a>
      {/* 批次 A1：菜单不再收八颗散装 props——TitleBar 拿 ctx，「文件/查看」两项由注册表派生。
          B5c：窗口标题读数两 prop（activeTitle/activeDirty——真源见上三行）。
          B11：禅模式＝四区 chrome（活动栏/侧栏/底面板/状态栏）渲染层覆盖——标题栏**保留**
          （窗口控制全住那行，隐了没法关窗；真全屏＋隐标题栏＝停手报区）。 */}
      <TitleBar ctx={ctx} activeTitle={activeTitle} activeDirty={activeDirty} />
      <div className={sideRight ? 'ide-body ide-body-right' : 'ide-body'} data-workbench-body data-side-location={sideRight ? 'right' : 'left'} inert={settingsOpen}>
        {/* 活动栏（48px・真功能钮）：资源管理器 toggle／AI 面板 toggle／栏底主题切换——⛔ 假装饰图标。
            B11：zen 时⛔ 渲染（⛔ 改 sideOpen 那套 state——退出 Zen 用户布局态要原样回来）。 */}
        {!zen && (
        <nav className="ide-activitybar" data-workbench-activitybar aria-label={t('活动栏')}>
          <button type="button" className={'ide-ab-btn' + (sideVisible && sideView === 'explorer' ? ' ide-ab-active' : '')} data-workbench-toggle-sidebar
            title={t('资源管理器')} aria-label={t('资源管理器')} aria-expanded={sideVisible && sideView === 'explorer'}
            aria-controls={sideVisible && sideView === 'explorer' ? 'vv-sidebar' : undefined}
            aria-current={sideVisible && sideView === 'explorer' ? 'true' : undefined}
            onClick={() => toggleSideView('explorer')}><span className="codicon codicon-files" aria-hidden="true" /></button>
          {/* 批次 C1：搜索视图真按钮（VS Code 同位同形）——点同一颗收起侧栏；search.focus〔Ctrl+Shift+F〕走 openSearchView（开＋聚焦）。 */}
          <button type="button" className={'ide-ab-btn' + (sideVisible && sideView === 'search' ? ' ide-ab-active' : '')} data-workbench-toggle-search
            title={t('搜索')} aria-label={t('搜索')} aria-expanded={sideVisible && sideView === 'search'}
            aria-controls={sideVisible && sideView === 'search' ? 'vv-sidebar' : undefined}
            aria-current={sideVisible && sideView === 'search' ? 'true' : undefined}
            onClick={toggleSearchView}><span className="codicon codicon-search" aria-hidden="true" /></button>
          {/* R455／报障单④⑤：编译源码／沙盒文档／大纲三颗独立视图钮（VS Code 活动栏同形——
              一档一满幅，退役"四节堆叠一屏挤"）。 */}
          <button type="button" className={'ide-ab-btn' + (sideVisible && sideView === 'src' ? ' ide-ab-active' : '')} data-workbench-toggle-srcview
            title={t('编译源码')} aria-label={t('编译源码')} aria-expanded={sideVisible && sideView === 'src'}
            aria-controls={sideVisible && sideView === 'src' ? 'vv-sidebar' : undefined}
            aria-current={sideVisible && sideView === 'src' ? 'true' : undefined}
            onClick={() => toggleSideView('src')}><span className="codicon codicon-file-code" aria-hidden="true" /></button>
          <button type="button" className={'ide-ab-btn' + (sideVisible && sideView === 'doc' ? ' ide-ab-active' : '')} data-workbench-toggle-docview
            title={t('沙盒文档')} aria-label={t('沙盒文档')} aria-expanded={sideVisible && sideView === 'doc'}
            aria-controls={sideVisible && sideView === 'doc' ? 'vv-sidebar' : undefined}
            aria-current={sideVisible && sideView === 'doc' ? 'true' : undefined}
            onClick={() => toggleSideView('doc')}><span className="codicon codicon-circuit-board" aria-hidden="true" /></button>
          <button type="button" className={'ide-ab-btn' + (sideVisible && sideView === 'outline' ? ' ide-ab-active' : '')} data-workbench-toggle-outlineview
            title={t('大纲')} aria-label={t('大纲')} aria-expanded={sideVisible && sideView === 'outline'}
            aria-controls={sideVisible && sideView === 'outline' ? 'vv-sidebar' : undefined}
            aria-current={sideVisible && sideView === 'outline' ? 'true' : undefined}
            /* R466④：codicon-symbol-outline 在 @vscode/codicons 0.0.46-24 名册里**不存在**（css 无
               `.codicon-symbol-outline:before`）⇒ 这颗钮从 R455 起一直渲染成空槽＝用户报「大纲
               完全看不到图标」的正主。换名册里真有的 codicon-list-tree（大纲树同款形）。 */
            onClick={() => toggleSideView('outline')}><span className="codicon codicon-list-tree" aria-hidden="true" /></button>
          <button type="button" className={'ide-ab-btn' + (auxOpen ? ' ide-ab-active' : '')} data-workbench-toggle-aux
            title={t('AI 面板')} aria-label={t('AI 面板')} aria-expanded={auxOpen}
            aria-controls={auxOpen ? 'vv-ai-panel' : undefined}
            onClick={toggleAux}><span className="codicon codicon-hubot" aria-hidden="true" /></button>
          {/* R382：底面板 toggle（codicon-layout-panel＝@vscode/codicons 真名——活动栏四路开关之一）。 */}
          <button type="button" className={'ide-ab-btn' + (panelOpen ? ' ide-ab-active' : '')} data-workbench-toggle-panel
            title={t('面板')} aria-label={t('面板')} aria-expanded={panelOpen}
            aria-controls={panelOpen ? 'vv-bottom-panel' : undefined}
            onClick={() => setPanelOpen((v) => !v)}><span className="codicon codicon-layout-panel" aria-hidden="true" /></button>
          <div className="ide-ab-spacer" />
          <button type="button" className="ide-ab-btn" data-ide-toggle-theme title={t('主题：{name}（点击切换）', { name: themeName })} aria-label={t('主题：{name}（点击切换）', { name: themeName })} onClick={toggleTheme}>
            <span className="codicon codicon-color-mode" aria-hidden="true" />
          </button>
          {/* B8c：齿轮「管理」菜单（VS Code 活动栏 Manage 形——设置/命令面板/转到文件三颗真项，
              ⛔ 直连设置的单动作钮）；菜单皮复用 ContextMenu（坐标/夹紧/Esc/外点关都在那颗）。 */}
          <button type="button" className={'ide-ab-btn' + (gearMenu ? ' ide-ab-active' : '')} data-workbench-open-gear
            title={t('管理')} aria-label={t('管理')} aria-haspopup="menu" aria-expanded={!!gearMenu}
            aria-controls={gearMenu ? 'vv-menu-ide-gear-menu' : undefined}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setGearMenu(gearMenu ? null : { x: r.left, y: r.top }); }}>
            <span className="codicon codicon-gear" aria-hidden="true" />
          </button>
        </nav>
        )}
        {sideVisible && (   /* B11：zen 时侧栏同收（布局态 sideOpen ⛔ 动——退出原样回来）；R892：starved→width 0 时不再留 1px 边/16px 搜索内容 */
          // R615／#33·R592 裁决：starved 档侧栏在渲染层收起（width=0）——收起态必须 `inert`：
          // width:0＋overflow:hidden 只管看不见，⛔ 管不住焦点，钮与树照旧进 Tab 环＝隐形键盘陷阱。
          <aside className="ide-sidebar" id="vv-sidebar" data-workbench-sidebar aria-label={t('侧栏')} inert={sideFit.width === 0}>
            {/* 搜索/大纲才有独立顶栏；树视图（explorer/src/doc）由 UnifiedTree 节头兼任头，
                ⛔ 再画一条「工程文件/资源管理器」双标题与两套刷新钮（R667aj）。 */}
            {!treeSideView && (
              <div className="ide-side-title">
                <span className="ide-side-name">{sideView === 'outline' ? t('大纲') : t('搜索')}</span>
              </div>
            )}
            {sideView === 'search' ? (
              <SearchView session={searchSession} onPatch={searchPatch} focusTick={searchFocusTick}
                onOpenHit={jumpToHit} />
            ) : sideView === 'src' ? (
              // R455 真机点验回归修正：三元分支同类型⛔ 无 key——React 复用同一实例，
              // 切档时 useMemo([cacheEpoch]) 不重算＝树停在旧档缓存（doc 视图念出 explorer
              // 全量、rootCount 未过滤＝真机实锤）。key 一档一颗＝缓存/展开记忆天然隔离。
              <UnifiedTree key="tree-src" open={secOpen.src} onToggleOpen={() => setSecOpen((v) => ({ ...v, src: !v.src }))} onCollapseAll={collapseTree}
                treeEpoch={treeEpoch} reloadSignal={uReload} onFsChanged={reloadCounts} projectRoot={status?.projectRoot ?? null}
                dndManager={dndManager}
                fileFilter={isVerilogPath} sectionName={t('编译源码')} sectionId="src"
                onOpenFile={(rel) => openSource(rel)} onOpenDoc={(rel) => openDoc(rel)}
                onPreviewFile={(rel) => openSource(rel, undefined, { preview: true })}
                onSourceRenamed={onSourceRenamed} beforeSourceRename={beforeSourceRename} />
            ) : sideView === 'doc' ? (
              <UnifiedTree key="tree-doc" open={secOpen.doc} onToggleOpen={() => setSecOpen((v) => ({ ...v, doc: !v.doc }))} onCollapseAll={collapseTree}
                treeEpoch={treeEpoch} reloadSignal={uReload} onFsChanged={reloadCounts} projectRoot={status?.projectRoot ?? null}
                dndManager={dndManager}
                fileFilter={(rel) => /\.djs$/i.test(rel)} sectionName={t('沙盒文档')} sectionId="doc"
                onOpenFile={(rel) => openSource(rel)} onOpenDoc={(rel) => openDoc(rel)}
                onPreviewFile={(rel) => openSource(rel, undefined, { preview: true })}
                onSourceRenamed={onSourceRenamed} beforeSourceRename={beforeSourceRename} />
            ) : sideView === 'outline' ? (
              // R455：大纲独立视图（一档一满幅；旧节头折叠随四节堆叠退役，区域锚保留）。
              <section className="ide-side-section" data-workbench-section="outline">
                <OutlineView />
              </section>
            ) : (
              <>
            {sideErr && <IdeError error={sideErr} context="explorer" title={t('清单没能读出来')} compact data-workbench-list-error="" />}
            {sources === null || docs === null
              ? <p className="d" role="status" aria-live="polite">{t('读取中…')}</p>
              : (
                <>
                  {/* R455／报障单④⑤：explorer 档只留①全量懒树一节——②编译源码③沙盒文档④大纲
                      升为活动栏独立视图（一档一满幅＝VS Code 形态；旧四节堆叠退役）。
                      R421／批次⑫-A③：DndProvider 上提 main.tsx 根（树拖源与编辑区落点共用 manager）。 */}
                  {allEmpty && <p className="d" data-workbench-empty>{t('工程目录里还没有可列的文件。')}</p>}
                  <UnifiedTree key="tree-u" open={secOpen.u} onToggleOpen={() => setSecOpen((v) => ({ ...v, u: !v.u }))} onCollapseAll={collapseTree}
                    treeEpoch={treeEpoch} reloadSignal={uReload} onFsChanged={reloadCounts} projectRoot={status?.projectRoot ?? null}
                    dndManager={dndManager} revealRequest={uReveal}
                    externalOp={explorerOp} onExternalOpDone={() => setExplorerOp(null)}
                    onOpenFile={(rel) => openSource(rel)} onOpenDoc={(rel) => openDoc(rel)}
                    onPreviewFile={(rel) => openSource(rel, undefined, { preview: true })}
                    onSourceRenamed={onSourceRenamed} beforeSourceRename={beforeSourceRename} />
                </>
              )}
              </>
            )}
            {/* 可拖宽度手柄（右缘 4px 竖条・pointer capture 跟手・170–480 夹紧＋localStorage 记住）。 */}
            <div className="ide-side-resizer" data-workbench-side-resizer
              role="separator" aria-orientation="vertical" aria-label={t('调整侧栏宽度')}
              aria-valuemin={SIDE_MIN} aria-valuemax={SIDE_MAX} aria-valuenow={Math.round(sideFit.width)}
              tabIndex={0} onKeyDown={onSideResizeKeyDown}
              onPointerDown={onResizeDown} onPointerMove={onResizeMove} onPointerUp={onResizeUp} onPointerCancel={onResizeUp} />
          </aside>
        )}
        {/* R382：编辑区变纵向 flex 列＝上半 dockview 编辑区＋下半底面板（panelOpen 收起时 main 独占；
            面板挂/卸即 BottomPanel 的①号触发——开＝读宿主留档）。resizer 是面板上缘 4px 横条。 */}
        {/* R421／批次⑫-A③：拖到编辑区＝打开（VS Code 同款）——host 是 react-dnd 真 target
            （useDrop 接线见上 editorDropFnRef；accept:'NODE'＝arborist 缺省拖拽类型串）。
            只认页内统一树拖拽态（dragOpen 共享模块，UnifiedTree dragstart 写入）：外部文件拖入
            leaves 空＝canDrop false＝⛔ 抢那条链（原行为不变）。落点整块 host＝标签区＋编辑区
            空白都收；.djs→文档格、其余→源码格（onActivate 同分流——isDocRel 一颗主人）；
            目录颗在源侧已滤（拖文件夹进编辑区＝no-op）。视觉提示＝isOver 时虚线描边轻提示。 */}
        <div className={editorDragOver ? 'ide-editor-host ide-editor-dropover' : 'ide-editor-host'}
          data-workbench-editor ref={editorDropRef} role="main" aria-label={t('编辑器')} id="vv-main-content" tabIndex={-1}
          style={{ '--ide-ai-w': `${Math.round(rowMeasure.aiW)}px` } as CSSProperties}
          onDragOver={(e) => {
            // B72：外部 OS 文件悬停＝可拷入光标（页内 arborist 拖拽 types 不含 Files——⛔ 抢链）。
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            const files = Array.from(e.dataTransfer.files) as File[];
            if (files.length > 0) void dropOsFilesIntoEditor(files);
          }}>
          <div className="ide-editor-main" ref={editorHostRef} tabIndex={-1}>
            {/* B8a：tabIndex=-1＝F6 环兜底落点（无 Monaco/tab 可聚焦时容器本体接——⛔ 焦点掉进虚空；
                -1＝只程序聚焦，不进 Tab 序）。 */}
            {/* pinnedTabs 探针（回归批 2026-11-08）：community 版 dockview 无 PinnedTabs module，
                开 pinnedTabs.enabled＝console 报错＋tab 渲染坏（r164 [2a]/[7b]/[26] 全红实证）——摘掉探因。 */}
            {/* R497 P0-8（wb34）：挂载等根到（statusKnown）——onReady 回放读 layoutKeyFor(根) 分档键；
                根未到就挂＝回放全局/none 档＝回放别工程的格（读盘失败横幅）。api 未挂期引导层照旧
                不闪（editorEmpty 的 !!api 守卫——B5b 既有行为）。 */}
            {/* R583：messages＝上游官方覆盖口（`resolveMessages` 部分合并）。表里每颗都在**调用期**跑 t()
                ⇒ 语言跟档走（⛔ 在表里缓存字串＝那才是第二份语言真源，useMemo 与否不影响这件事——
                R583 交账时我写成「冻在首帧＝仍念中文」＝未证实的推断，R584 实测后改口）。
                已挂载 tab 的 aria-label 由 `useDockTitle` 那一拍翻新（R584）。 */}
            {statusKnown && <DockviewReact className="dockview-theme-vs" components={components} messages={dvMessages} onReady={onReady} />}
            {/* B5b：空编辑区引导层（VS Code watermark 形——全关后不白茫茫；四颗按钮全真接 ctx 主人，
                ⛔ 装饰文字）。显隐真源＝api.panels.length===0（onDidLayoutChange→auxTick 强制重渲染
                带它走——⛔ 第二颗 state）。R1040：AI 独占时它是正文，⛔ 再把快捷键提示盖到它脸上。 */}
            {api?.panels.length === 0 && (
              <div className="ide-editor-empty" data-workbench-editor-empty>
                {/* R532·U9：键帽全走命令注册表投影（commandAcceleratorLabel——用户键位覆盖同面孔，
                    ⛔ 手写 'Ctrl+P' 平台串：mac 上显示 Ctrl＝假脸〔palette/菜单早同一把尺〕）。 */}
                <button type="button" className="ide-editor-empty-row" onClick={() => openPalette('files')}>
                  <span className="ide-editor-empty-key">{commandAcceleratorLabel('workbench.paletteFiles') ?? ''}</span>{t('转到文件')}
                </button>
                <button type="button" className="ide-editor-empty-row" onClick={() => openPalette('commands')}>
                  <span className="ide-editor-empty-key">{commandAcceleratorLabel('workbench.paletteCommands') ?? ''}</span>{t('命令面板')}
                </button>
                <button type="button" className="ide-editor-empty-row" onClick={() => ctxRef.current.gotoLine()}>
                  <span className="ide-editor-empty-key">{commandAcceleratorLabel('editor.gotoLine') ?? ''}</span>{t('转到行…')}
                </button>
                <button type="button" className="ide-editor-empty-row" onClick={() => ctxRef.current.reopenClosedEditor()}>
                  <span className="ide-editor-empty-key">{commandAcceleratorLabel('workbench.reopenClosedEditor') ?? ''}</span>{t('重新打开已关闭的编辑器')}
                </button>
              </div>
            )}
          </div>
          {panelOpen && !zen && (   /* B11：zen 时底面板同收（panelOpen 布局态⛔ 动） */
            <section className="ide-bottom-panel" id="vv-bottom-panel" data-workbench-panel-area aria-label={t('底部面板')}>
              {/* B8b：最大化/关闭两钮进面板头（props 下行——壳保持主人）。 */}
              <BottomPanel tab={panelTab} onTabChange={setPanelTab}
                focusRequest={panelFocusRequest} onFocusRequestHandled={() => setPanelFocusRequest(0)}
                maximized={panelMaximized} onMaximize={togglePanelMaximize}
                onClose={() => setPanelOpen(false)} />
              <div className="ide-panel-resizer" data-workbench-panel-resizer
                role="separator" aria-orientation="horizontal" aria-label={t('调整面板高度')}
                aria-valuemin={PANEL_MIN} aria-valuemax={PANEL_MAX} aria-valuenow={Math.round(panelHeight)}
                tabIndex={0} onKeyDown={onPanelResizeKeyDown}
                onPointerDown={onPanelResizeDown} onPointerMove={onPanelResizeMove} onPointerUp={onPanelResizeUp} onPointerCancel={onPanelResizeUp} />
            </section>
          )}
        </div>
        {/* R407／I5：AI 面板已归位 dockview 右坞（AIPanelDock——components 'ai'）；dockview 外的
            固定列（.ide-aux aside）随归位退役——⛔ 留着＝同一颗 AIPanel 两处各挂一份。 */}
      </div>      {/* 状态栏左右分区（VS Code 形）——左＝工程目录那句；右＝真颗数读数（宿主清单桥，⛔ 编静态数字）。
          B11：zen 时状态栏同收（第四区 chrome）。 */}
      {!zen && (
      <footer className="ide-statusbar" data-workbench-statusbar aria-label={t('状态栏')} inert={settingsOpen}>
        <div className="ide-status-left">
          <span className="ide-status-root" title={status?.projectRoot ?? undefined}>
            {status?.projectRoot && <span className="ide-status-root-prefix">{t('工程目录：')}</span>}
            {status?.projectRoot
              ? <><span className="ide-status-root-full">{projectRootLabel}</span><span className="ide-status-root-base">{projectRootBase}</span></>
              : t('没能问到工程目录（宿主那头没答）。')}
          </span>
          {/* B2a：问题计数读数（点击＝开面板问题 tab，VS Code 左簇 X/Y）——件簇住 StatusBar.tsx。 */}
          <StatusProblems onOpen={openProblemsPanel} />
        </div>
        <div className="ide-status-right">
          {/* B1：Ln/Col 光标读数（点击＝转到行，VS Code 右簇首颗）——件簇住 StatusBar.tsx。 */}
          <StatusCursor />
          {/* B2c：缩进宽度（VS Code「Spaces: 4」位）；B73：文件编码（「UTF-8」位）；B17：行尾序列（「LF/CRLF」位）；B2b：语言模式（右簇末颗）。 */}
          <StatusTabSize />
          <StatusEncoding />
          <StatusEol />
          <StatusLanguage />
          {/* 批次⑪-a 真实性复核（改判 R368 的「念列出数」口径）：状态栏念宿主 total——帽前真颗数、
              与节头计数同源。旧口径帽咬下去时少报（列出 2・真 5 却念 2），和最醒目的位置说工程规模的
              职责相抵；帽话由节尾诚实注说破（现成）。null＝两桥还没答＝⛔ 报 0 充「盘过了」，
              盘点中那张脸自己说（失败脸由 sideErr 说、落底 EMPTY 的 total 0 才是真 0）。活证＝r369 [s3]。 */}
          <span role="status" data-workbench-status-counts>{(sources === null || docs === null) ? t('正在盘点工程清单…') : statusCountsLabel(sources.total, docs.total)}</span>
          {/* B7a：通知中心铃铛（VS Code 状态栏末颗——徽章＝未读，开盖＝历史面板）——件簇住 StatusBar.tsx。 */}
          <StatusBell />
        </div>
      </footer>
      )}
      {/* 批次 A2：设置面——settings.open〔Mod+,〕／活动栏齿轮／「文件」菜单三路同一颗 settingsOpen。
          R466②：**SettingsWorkbench**（VS Code Settings 编辑器形壳——全幅居中＋左分类导航）包着
          SettingsPanel 整颗（children 组合——key=projectRoot 换代重挂＝getConfig 现读新根的
          .vscode/settings.json、applyHostConfig 桥接链都在面板自身，⛔ 壳侧重搭第二套设置真相）；
          点遮罩关闭，设置编辑器内点击不外泄。 */}
      {settingsOpen && (
        <div className="ide-settings-overlay" data-workbench-settings-overlay onClick={() => setSettingsOpen(false)}>
          <SettingsWorkbench onClose={() => setSettingsOpen(false)}>
            {/* F12／U11：快捷键作第九族＝把那颗主人组件递进面板活着的分类栏右栏（⛔ 第二套表・⛔ 死 TOC）。
                initialFocus＝齿轮「键盘快捷键」那一路的预选格；其余入口都带 'all' 回来。 */}
            <SettingsPanel key={status?.projectRoot ?? 'none'} onClose={() => setSettingsOpen(false)}
              initialFocus={settingsGroup} keybindingsFace={<KeybindingsView />}
              theme={theme} onThemeChange={setThemePref} />
          </SettingsWorkbench>
        </div>
      )}
      {/* R381：命令面板/文件快开（cmdk Dialog——Esc 关、上下导航自带） */}
      <CommandPalette open={palette.open} mode={palette.mode} commands={paletteCommands} files={paletteFiles} notice={quickNotice} onClose={() => setPalette((v) => ({ ...v, open: false }))} onDismiss={dismissPalette}
        // B39：「名:行」手势落锤——MRU 记账＋jumpToHit 同一颗（openSource＋整包 params〔path,line,column〕
        //  两语义下都成立，C1 搜索跳同源）；.djs 文档格无行概念＝只开不落（诚实分流）。
        onOpenFileLine={(rel, line, column) => {
          recordMru('file:' + rel);
          if (/\.djs$/i.test(rel)) { requestIdeOpen({ kind: 'doc', path: rel, name: rel }); return; }
          jumpToHit(rel, line, column ?? 1);
        }}
        // B54：「#工程符号」手势的索引臂——B25 台账链同一颗（⛔ 第二套扫盘）。
        loadWorkspaceSymbols={() => ensureSymbolIndex(async () => {
          const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});
          return buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content);
        })} />
      {/* B8c：齿轮「管理」菜单（ContextMenu 复用——坐标在齿轮上缘，夹紧/外点/Esc 关都在那颗）。 */}
      {gearMenu && <ContextMenu x={gearMenu.x} y={gearMenu.y} menuId="ide-gear-menu" items={gearItems} onClose={() => setGearMenu(null)} />}
      {/* R385：编辑器 tab 交互（中键关闭＋右键菜单四项——委托/菜单住 TabMenu）。关格全走
          panel.api.close() → dockview structure layout change → R383 既有 onDidLayoutChange
          防抖落盘链自动接住（dist 实读 onDidRemovePanel→"structure"）——⛔ 第二套写盘。
          B5a：复制路径族挂工程根（status 桥读数——TabMenu 拼绝对路径用）。 */}
      <TabMenu api={api} containerRef={editorHostRef} projectRoot={status?.projectRoot ?? null} />
      {/* B10：MRU 切换器弹层（纯键盘手势的瞬时指示器——松开 Ctrl 即灭；items 渲染期现组装：
          序/光标住 mruSwitcher 模块，标题从 dockview 现读〔⛔ 快照——循环期改名不漂〕）。 */}
      {mruTick >= 0 && (
        <MruOverlay index={mruTick} items={cycleList().map((id) => ({ id, title: api?.getPanel(id)?.title ?? id }))} />
      )}
      {/* B65：跨文件改名确认清单浮层（会话态/执行/撤销住 renameCrossFile 模块——纯皮）。 */}
      <RenameReview />
    </div>
  );
}
