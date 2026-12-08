/**
 * 批次 A1：命令注册表（桌面壳命令的唯一真源——纯逻辑，⛔ React/DOM 依赖，node 单测直跑）。
 *
 * 为什么有这颗文件：R422 之前命令散在三处真相——IdeShell 渲染期硬编码 17 条数组（keybinding
 * 只是展示文本）、TitleBar 手写两份 MenuEntry[]、真按键拦截又是第四份 if 链。加一条命令要改
 * 三处、删一条要改三处、键位漂了没人知道。这里收成一颗表：每条命令自带 id/标题/类别/键位/
 * when 条件/作用域/菜单位置/run，palette・菜单・全局键处理器全是它的投影——一份声明三处消费。
 *
 * i18n 口径：title/category 存**惰性 thunk**（`() => t('…')`），投影时当次翻译——语言档切完
 * 即换（⛔ 模块装载期冻结译文）；thunk 里的 t('字面量') 同时喂 i18n 完备性闸的字面量扫描。
 *
 * 作用域：'global'（缺省）＝全局 keydown 处理器会拦；'local'＝只登记键位（冲突账/palette
 * 展示算它一份），真拦截住在局部监听的主人手里（如 SourcePanel 的 Ctrl+S）——全局处理器
 * ⛔ 碰它（双触发＝一键两动作）。
 *
 * 冲突纪律：同平台解析后同键＋同 whenKey 且无优先级差＝注册即抛（⛔ 静默先到先得——那是
 * 「键位时灵时不灵」的温床）；要共存就显式给 priority，resolveKeybinding 按 priority 降序裁决。
 */
import type { CanvasCmd } from '../ideBus';
import type { PaletteMode } from '../CommandPalette';
// F12／U11：设置壳族名＝名册那颗主人的 id 型（⛔ 在这里手写字符串＝两份族名）。
import type { SettingsGroupId } from '../../canvas/settingsGroups';
import { t } from '../../i18n';
import { errorText } from '../errorText';
import { showNotice } from '../noticeService';
// B63：用户键位覆盖层台账（⛔ 环——userKeymap 只引 keybindings 纯件，不回头）。
import { readUserKeymap } from '../userKeymap';
// B78：命令 MRU 记账（⛔ 环——paletteMru 只引 quickOpen 纯件〔userKeymap 同款先例〕）。
import { bumpCmdMru } from '../paletteMru';
import {
  type KeyBindingSpec, type KeyEventLike, type Platform,
  effectiveAccelerators, parseAccelerator, matchesKeyEvent, formatAccelerator,
} from './keybindings';

/** 命令执行上下文（每渲染由宿主重建——ctxRef 持最新；run/menu/when 都只经这一颗摸壳态，注册表本体⛔ import 壳）。 */
export interface CommandContext {
  projectRoot: string | null;
  sideOpen: boolean;
  auxOpen: boolean;
  panelOpen: boolean;
  /** 97-1：底面板当前停在终端 tab（workbench.toggleTerminal 勾态判据——panelOpen 单看会把
   *  问题面板/输出面板也当成终端开着）。 */
  terminalOpen?: boolean;
  /** 批次 C1：侧栏当前视图档位（搜索视图 toggle 勾态的判据）。 */
  // R455／报障单④⑤：档位随活动栏五视图扩（explorer 满幅资源树／src 编译源码／doc 沙盒文档／outline 大纲）。
  sideView: 'explorer' | 'search' | 'src' | 'doc' | 'outline';
  /** B11：禅模式开合（view.zenMode 的勾态判据）。 */
  zenMode: boolean;
  /** B28：面包屑显隐读数（view.toggleBreadcrumbs 勾态判据——R666y（c22）换现读函数形：
   *  旧 boolean＝壳渲染期快照・toggle 无壳拍＝停旧账，同案转正）。 */
  breadcrumbsOn: () => boolean;
  /** R497 P0-7（wb34）：模态层占线读数（palette/设置页开＝true）——全局 keydown 首行按它拦截：
   *  模态层自己管键盘，⛔ 后台命令键（Ctrl+B/P/J…）翻面板叠到对话框上。quickInput 队列 notify
   *  只催 Layer 重渲染、宿主 ctx 不跟着重算，那一路由 onKey 现读 getActiveRequest 补——这颗只装
   *  宿主 state 投影。可选＝commandRegistry 单测的假 ctx 不必逐颗补（同 sideRight 理由）。 */
  modalOpen?: boolean;
  /** ⑪（R466）：侧栏位置读数（view.sidePanelLocation 的勾态判据）。可选＝commandRegistry
   *  单测的假 ctx 不必逐颗补（该测不跑这条命令，勾态判据不进它的账）。 */
  sideRight?: boolean;
  openProject(): void;
  reopenProject(): void;
  /** R666b（D3）：window.new——净态新窗（vvh_new_window・⛔ 恢复上次工程）。可选理由同 sideRight。 */
  newWindow?(): void;
  /** R666b（D2）：project.init——在当前根落 .vv 骨架（initProject RPC 的命令面——此前只藏 Home 按钮）。 */
  initProject?(): void;
  newDoc(): void;
  toggleSide(): void;
  /** ⑪（R466）：侧栏位置切换（活动栏/命令面板 view.sidePanelLocation 同一颗主人）。可选理由同上。 */
  toggleSideLocation?(): void;
  toggleAux(): void;
  togglePanel(): void;
  /** P5-7：workbench.toggleTerminal〔Ctrl+`〕——开底面板切终端 tab／已是＝翻面。 */
  toggleTerminal(): void;
  /** 批次 C1：view.search——收起/切到搜索档（活动栏同一颗的键盘路）。 */
  toggleSearchView(): void;
  /** 批次 C1：search.focus〔Ctrl+Shift+F〕——开搜索档并把光标拉回输入框。 */
  openSearchView(): void;
  /** R455／报障单⑤：三视图直达命令（活动栏钮同颗 toggleSideView 的键盘/命令面板路）。 */
  'workbench.showSourceView'(): void;
  'workbench.showSandboxView'(): void;
  'workbench.showOutlineView'(): void;
  toggleTheme(): void;
  /** B74：workbench.colorTheme——「颜色主题…」快选（四档：深/浅/高对比/跟随系统）。 */
  pickColorTheme(): void;
  openBlankCanvas(): void;
  closeActivePanel(): void;
  /** R423：editor.reload——请求活动源码格重读盘上（ack 总线；没人接＝调用方给明确反馈）。 */
  reloadActiveSource(): void;
  /** R666m（c10）：editor.save 的菜单/palette 直呼臂——活动格存盘（与 Ctrl+S 局部监听同一颗主人
   *  saveDirtyNow；键路仍走 local⛔ 双触发，此臂只给「没聚焦在格内」的入口用）。 */
  saveActiveSource(): void;
  /** B1：editor.gotoLine〔Ctrl+G〕——转到行（状态栏 Ln/Col 点击同一颗主人）。 */
  gotoLine(): void;
  /** B18：editor.gotoSymbol〔Ctrl+Shift+O⧗local〕——转到符号（quickOutline 执行臂住 workbenchFocus）。 */
  gotoSymbol(): void;
  /** B25：workbench.gotoSymbolInWorkspace〔Mod+T〕——转到工程符号（索引台账住 projectSymbols.ts）。 */
  gotoSymbolInWorkspace(): void;
  /** B2b：editor.changeLanguageMode——更改语言模式（状态栏语言读数点击同一颗主人）。 */
  changeLanguageMode(): void;
  /** B21：editor.changeIndentKind——更改缩进单位（空格/制表符快选——流程住 editorPrefs.ts）。 */
  changeIndentKind(): void;
  /** R1023：窄档状态栏藏掉的三颗读数，补命令面板入口（同一颗 editorPrefs 流程）。 */
  changeTabSize(): void;
  changeEol(): void;
  changeEncoding(): void;
  /** B3：editor.splitRight/splitDown——分栏（编排住 editorGroups.ts）。 */
  splitEditor(dir: 'right' | 'down'): void;
  /** B3：workbench.focusGroup1..3〔Ctrl+1/2/3〕——聚焦第 N 编辑器组。 */
  focusGroup(n: number): void;
  /** B3：editor.moveToNext/PreviousGroup〔Ctrl+Alt+←/→〕——活动格移相邻组（不在场＝开新组）。 */
  moveActivePanel(dir: 'left' | 'right' | 'up' | 'down'): void;
  /** B4a：workbench.reopenClosedEditor〔Ctrl+Shift+T〕——重开最近关闭的编辑器。 */
  reopenClosedEditor(): void;
  /** B27：workbench.reopenClosedEditorPick——打开最近关闭的编辑器…（快选列栈＋选中重开）。 */
  reopenClosedEditorPick(): void;
  /** B26：workbench.nextEditor〔Ctrl+PageDown〕——组内下一编辑器（tab 序环绕）。 */
  nextEditor(): void;
  /** B26：workbench.previousEditor〔Ctrl+PageUp〕——组内上一编辑器。 */
  previousEditor(): void;
  /** B4b：workbench.navigateBack〔Alt+←〕——后退。 */
  navigateBack(): void;
  /** B4b：workbench.navigateForward〔Alt+→〕——前进。 */
  navigateForward(): void;
  /** B7b：editor.toggleWordWrap〔Alt+Z〕——自动换行（按编辑器）。 */
  toggleWordWrap(): void;
  /** B7b：editor.toggleMinimap——缩略图开关（全局视觉档）。 */
  toggleMinimap(): void;
  /** B13：editor.toggleIndentGuides——缩进参考线开关（全局视觉档）。 */
  toggleIndentGuides(): void;
  /** B13：editor.toggleStickyScroll——黏着滚动开关（全局视觉档）。 */
  toggleStickyScroll(): void;
  /** R666y（c22）：Appearance 族勾态读数＝**现读函数形**（menuDefs 投影开单那刻吃——⛔ boolean 快照：
   *  IdeShell 主件不订 focus 广播〔589 bumpCursor 住 SourcePanel·光标每敲一枪＝全壳重渲染炸弹〕，
   *  快照形＝toggle 后壳不渲染＝勾态停旧账〔同案连坐＝breadcrumbsOn 换形〕。真源＝editorActions
   *  五 state 函数＝toggle 同一颗主人；⛔ 假勾＝读数缺席按 false）。可选＝commandRegistry
   *  单测假 ctx 不必逐颗补（同 sideRight 理由）。 */
  wordWrapOn?: () => boolean;
  minimapOn?: () => boolean;
  indentGuidesOn?: () => boolean;
  stickyScrollOn?: () => boolean;
  renderWhitespaceOn?: () => boolean;
  /** 88-1：列选择模式勾态读数（同 R666y 五颗现读函数形；沿用 editorActions 同一颗主人）。 */
  columnSelectionOn?: () => boolean;
  /** B7b：editor.fontZoomIn——编辑器字体放大（全局视觉档）。 */
  fontZoomIn(): void;
  /** B7b：editor.fontZoomOut——编辑器字体缩小（全局视觉档）。 */
  fontZoomOut(): void;
  /** B8a：workbench.focusNextPart〔F6〕——焦点环正向。 */
  focusNextPart(): void;
  /** B8a：workbench.focusPreviousPart〔Shift+F6〕——焦点环反向。 */
  focusPreviousPart(): void;
  /** B11：view.zenMode——切换禅模式（布局级收四区 chrome；Esc Esc 手势同主人）。 */
  toggleZen(): void;
  /** B28：view.toggleBreadcrumbs——切换面包屑显隐（流程住 editorActions.ts）。 */
  toggleBreadcrumbs(): void;
  /** B16：workbench.closeOtherEditors——关闭其他编辑器（活动格所在组为界）。 */
  closeOtherEditors(): void;
  /** B16：workbench.closeEditorsToTheRight——关闭右侧编辑器（活动格所在组为界）。 */
  closeEditorsToTheRight(): void;
  /** B16：workbench.closeAllEditors——关闭所有编辑器（全窗跨组）。 */
  closeAllEditors(): void;
  /** B20：window.zoomIn〔Mod+=〕——窗口放大（webview 级，与编辑器字体缩放两层）。 */
  windowZoomIn(): void;
  /** B20：window.zoomOut〔Mod+-〕——窗口缩小。 */
  windowZoomOut(): void;
  /** B20：window.zoomReset〔Mod+0〕——重置窗口缩放。 */
  windowZoomReset(): void;
  /** B24：workbench.reloadWindow——重新加载窗口（脏守卫算子住 reloadWindow.ts）。 */
  reloadWindow(): void;
  /** B37：workbench.saveAll——全部保存（批量算子住 closeGuard.ts 同一颗保存臂）。 */
  saveAllEditors(): void;
  /** R666c（c3）：workbench.saveAs——另存为（臂住 workbenchFocus 台账——活动源码格的 saveAs）。 */
  saveAsActiveEditor?(): void;
  /** B65：workbench.undoCrossFileRename——撤销上次跨文件改名（台账住 renameCrossFile.ts）。 */
  undoCrossFileRename(): void;
  /** B45：project.openRecent——打开最近的工程…（快选＋openProjectWindow 决策同一颗）。 */
  openRecent(): void;
  /** B38：在活动源码格执行 Monaco 内建动作（editor.foldAll 族——臂住 workbenchFocus 台账）。 */
  runEditorAction(actionId: string): void;
  /** R531·U10（16 号档 P3）：editor.find/editor.replace——活动源码格开 Monaco 查找/替换框
   *  （focusActiveEditor 回焦＋runActionInFocus 内建动作；无活动格＝宿主照实说「没有活动源码编辑器」）。
   *  可选＝commandRegistry 单测的假 ctx 不必逐颗补（同 newTerminal 理由）。 */
  findReplace?(mode: 'find' | 'replace'): void;
  /** B47：editor.toggleRenderWhitespace——切换显示空白字符（档住 editorActions.ts）。 */
  toggleRenderWhitespace(): void;
  /** B71：editor.toggleColumnSelection——切换列选择模式（档住 editorActions.ts 同族）。 */
  toggleColumnSelection(): void;
  canvasCmd(cmd: CanvasCmd): void;
  openPalette(mode: PaletteMode): void;
  /** 开设置壳；`family`＝预选那一族（F12／U11：齿轮「键盘快捷键」＝开**同一扇**壳落在 keybindings 族——
   *  ⛔ 为某一项再写一颗 setter，菜单路与命令路必须汇在这条 ctx 主人上）。省略＝'all'。 */
  openSettings(family?: SettingsGroupId | 'all'): void;
  /** B9：workbench.openKeyboardShortcuts——开「键盘快捷键」面板（dockview 单例格）。 */
  openKeybindings(): void;
  windowControl(op: 'minimize' | 'maximize' | 'close'): void;
  /** R466（用户验收③⑤）：terminal.new——「终端(T)▸新建终端」执行臂（开底面板切终端 tab；
   *  已在终端 tab＝派 vv-term-new 让 TerminalPanel 再开一颗——bridgeTermOpen 既有通道）。
   *  可选＝commandRegistry 单测的假 ctx 不必逐颗补（该测不跑这条命令，不进它的账）。 */
  newTerminal?(): void;
  /** R666q（c14）：terminal.killCurrent——「终端(T)▸杀死当前终端」执行臂（派 vv-term-kill
   *  让 TerminalPanel 收——closeSession 同一颗主人〔活会话必确认〕，⛔ 第二套关终端路）。
   *  可选＝假 ctx 不炸（同 newTerminal 理由）。 */
  killTerminal?(): void;
  /** R466（用户验收③）：explorer.newFile/newFolder——「文件▸新建文件/新建文件夹」执行臂
   *  （侧栏开到 explorer 档＋信封递 UnifiedTree，树内 ExplorerOps openNamePrompt 同一颗主人）。可选理由同上。 */
  explorerNewFile?(): void;
  explorerNewFolder?(): void;
  /** R466（用户验收③）：帮助(H) 族——快速开根 README／docs/GETTING_STARTED.md（requestIdeOpen
   *  src 档同一颗 openSource 主人）＋关于（一句话上屏——⛔ 弹窗另起炉灶）。可选理由同上。 */
  openGettingStarted?(): void;
  openReadme?(): void;
  showAbout?(): void;
  checkUpdate?(): void;
}

/** TitleBar 菜单归属（R466／用户验收⑤：文件/查看之外扩「终端」「帮助」两颗——项全由名册派生）。
 *  R666j(c7・VS Code 环对照)：八根环——Selection（全选/列选择/选择到括号在册没位）・
 *  Go（后退/前进/转到符号·行·括号/切格在册没位）・Run（重编译·仿真启停在册没位，
 *  本产品的「运行」＝画布域）三根入列。 */
export type MenuGroup = 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'terminal' | 'help';

/** 菜单位置（group＝TitleBar 菜单归属；order＝组内排序；separatorBefore＝项前分节线）。 */
export interface MenuPlacement { group: MenuGroup; order?: number; separatorBefore?: boolean }

/** 一颗命令的完整声明。 */
export interface CommandDef {
  id: string;
  /** 标题（惰性 i18n——投影时翻译）。 */
  title: () => string;
  /** 类别＝palette 分组名（惰性 i18n）。 */
  category: () => string;
  /** 键位声明（缺省＝无键）。 */
  keybinding?: KeyBindingSpec;
  /** 'local'＝键位真拦截住局部监听（本表只登记），缺省 'global'。 */
  scope?: 'global' | 'local';
  /** 不进 palette 清单（工作台内部件如「打开命令面板」本身）。 */
  hidden?: boolean;
  /** 上下文谓词（假＝不进 palette/菜单、键不触发）。 */
  when?: (ctx: CommandContext) => boolean;
  /** when 条件的身份串（冲突裁决用——同键同 whenKey 才算撞；不同 whenKey＝各管各的场景）。 */
  whenKey?: string;
  /** 同键冲突时的裁决（大者先；缺省 0）。 */
  priority?: number;
  /** 菜单勾态（toggle 类命令）。 */
  isChecked?: (ctx: CommandContext) => boolean;
  /** TitleBar 菜单位置（缺省＝不进菜单）。 */
  menu?: MenuPlacement;
  /** R667c(c25)：**同一颗命令的第二/第 N 根菜单位**（VS Code 一台命令多处挂的现实：命令面板
   *  同时在 查看 与 帮助、转到文件 同时在 文件? 与 转到）。⛔ 复制一份 id 造第二主人——id 是键位/
   *  palette/冲突裁决的主键，复制＝同键两条真源（R666k 复数键账的反面）。每根菜单各自吃自己的
   *  order/separatorBefore（投影按 group 取对位那份，⛔ 一律用 menu 那份）。 */
  menuAlso?: readonly MenuPlacement[];
  run: (ctx: CommandContext) => void;
}

/** 注册表本体（Map 保插入序——palette 分组首现序与菜单 order 排序都从这出发）。 */
let store = new Map<string, CommandDef>();

/** 一颗键位串的冲突分组键（平台解析后的全等指纹；R666k（c8）复数形——主键＋次键全进账，⛔ 次键漏网＝假无冲突）。 */
const bindingKeys = (def: CommandDef, platform: Platform): string[] => {
  if (!def.keybinding) return [];
  return effectiveAccelerators(def.keybinding, platform).map((acc) => {
    const b = parseAccelerator(acc, platform);
    return `${b.ctrl ? 'C' : ''}${b.meta ? 'M' : ''}${b.alt ? 'A' : ''}${b.shift ? 'S' : ''}:${b.key}`;
  });
};

/** 纯函数冲突扫描（注册时跑一遍，单测也直跑这颗）：同键＋同 whenKey 且 top-2 优先级不分离＝冲突。 */
export function detectConflicts(defs: readonly CommandDef[], platform: Platform): Array<{ key: string; ids: string[] }> {
  const groups = new Map<string, CommandDef[]>();
  for (const d of defs) {
    if (!d.keybinding) continue;
    for (const bk of bindingKeys(d, platform)) {
      const k = `${bk}|${d.whenKey ?? ''}`;
      const arr = groups.get(k);
      if (arr) arr.push(d); else groups.set(k, [d]);
    }
  }
  const out: Array<{ key: string; ids: string[] }> = [];
  for (const [k, arr] of groups) {
    if (arr.length < 2) continue;
    const sorted = [...arr].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    if ((sorted[0].priority ?? 0) === (sorted[1].priority ?? 0)) out.push({ key: k, ids: arr.map((d) => d.id) });
  }
  return out;
}

/** 注册一批命令（boot 调；重复 id 或同平台冲突＝抛——⛔ 静默覆盖/先到先得）。
 *  原子性：先对着「现有＋新批」的假想表验完（id/冲突）才落账——抛了⛔ 留半张名册带病上岗。 */
export function registerCommands(defs: readonly CommandDef[]): void {
  const next = new Map(store);
  for (const d of defs) {
    if (next.has(d.id)) throw new Error(`命令 id 重复：${d.id}`);
    next.set(d.id, d);
  }
  const all = [...next.values()];
  for (const p of ['win32', 'darwin', 'linux'] as Platform[]) {
    const conflicts = detectConflicts(all, p);
    if (conflicts.length > 0) {
      throw new Error(`键位冲突（平台 ${p}）：${conflicts.map((c) => `${c.key} ← ${c.ids.join(', ')}`).join('；')}`);
    }
  }
  store = next;
}

/** 测试面：清空注册表（⛔ 生产路径调用）。 */
export function resetCommandsForTest(): void { store = new Map(); }

export function getCommand(id: string): CommandDef | undefined { return store.get(id); }

export function allCommands(): CommandDef[] { return [...store.values()]; }

/** 该命令此刻在此上下文是否可用（when 缺省＝恒真）。 */
export function isEnabled(def: CommandDef, ctx: CommandContext): boolean {
  return def.when ? def.when(ctx) : true;
}

/** palette 数据源：非 hidden 且 when 通过（顺序＝注册序，分组由消费端 groupPaletteItems 按首现序聚）。 */
export function listVisible(ctx: CommandContext): CommandDef[] {
  return allCommands().filter((d) => !d.hidden && isEnabled(d, ctx));
}

/** 全局键处理器数据源：keydown → 命令（只 global 作用域、when 通过；同键按 priority 降序裁决，无匹配＝null）。
 *  B63：用户覆盖层现读（覆盖赢默认——⛔ 只看静态表追认；档读不出＝空表〔userKeymap 兜底〕）。 */
export function resolveKeybinding(e: KeyEventLike, ctx: CommandContext, platform: Platform): CommandDef | null {
  const overrides = readUserKeymap();
  const hits: CommandDef[] = [];
  for (const d of store.values()) {
    if (d.scope === 'local') continue;
    const accs = overrides[d.id] !== undefined ? [overrides[d.id]]
      : (d.keybinding ? effectiveAccelerators(d.keybinding, platform) : []);
    if (accs.length === 0) continue;
    let hit = false;
    for (const acc of accs) {
      let parsed: ReturnType<typeof parseAccelerator>;
      try { parsed = parseAccelerator(acc, platform); } catch { continue; }   // 覆盖串坏了＝那颗当没绑（档可手工清）
      if (matchesKeyEvent(parsed, e)) { hit = true; break; }
    }
    if (!hit) continue;
    if (!isEnabled(d, ctx)) continue;
    hits.push(d);
  }
  if (hits.length === 0) return null;
  hits.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  return hits[0];
}

/** 按 id 执行（run 前的 when 检查由调用方投影保证；这颗给「程序化触发」用——菜单/palette 的 action 走它）。
 *  审查修：run 抛异常 ⛔ 裸奔——keydown 路径 preventDefault 已先执行，异常＝默认行为被吃、命令没跑、
 *  错误只落控制台＝用户视角「快捷键静默失灵」。这里统一 catch 住上报 error notice（带命令 id 便于定位），
 *  返回 false。VS Code 口径：已绑定命令命中即 preventDefault（哪怕执行炸），未命中/未注册才放过默认行为
 *  ——消费端三处（菜单 action／palette run／全局 keydown）⛔ 各写 try/catch，全收敛到这颗。 */
export function runCommand(id: string, ctx: CommandContext): boolean {
  const def = store.get(id);
  if (!def || !isEnabled(def, ctx)) return false;
  bumpCmdMru(id);   // B78：命令 MRU（「用过」＝记账点——执行炸也算用过〔VS Code 同款〕）
  try {
    def.run(ctx);
    return true;
  } catch (err) {
    showNotice(t('命令 {id} 执行出错：{msg}', { id, msg: errorText(err, 200) }), { severity: 'error' });
    return false;
  }
}

/** 菜单投影项（TitleBar 的 MenuEntry 形状——label 已翻译，action 闭包含 ctx；separator 项无 action）。 */
export interface MenuProjection { label: string; action?: () => void; separator?: boolean; checked?: boolean; accelerator?: string }

/** R667c(c25)：这颗命令在某根菜单里的位（menu 主位优先，再查 menuAlso）。无位＝undefined。 */
export function menuPlacementOf(d: CommandDef, group: MenuGroup): MenuPlacement | undefined {
  if (d.menu?.group === group) return d.menu;
  return d.menuAlso?.find((p) => p.group === group);
}

/** 某根菜单（八根全族——见 MenuGroup）的项：when 过滤＋order 升序（同 order 保注册序）＋separatorBefore 透传。 */
export function menuDefs(group: MenuGroup, ctx: CommandContext): CommandDef[] {
  return allCommands()
    .filter((d) => menuPlacementOf(d, group) !== undefined && isEnabled(d, ctx))
    .sort((a, b) => (menuPlacementOf(a, group)?.order ?? 0) - (menuPlacementOf(b, group)?.order ?? 0));
}

export function menuProjections(group: MenuGroup, ctx: CommandContext, platform: Platform = 'win32'): MenuProjection[] {
  const out: MenuProjection[] = [];
  const overrides = readUserKeymap();   // R666p（c13）：菜单键位窗吃用户覆盖——与 palette 键位腿/resolveKeybinding 同一颗主人（⛔ 第二份格式化链）
  for (const d of menuDefs(group, ctx)) {
    // 分节线＝独立投影项（TitleBar 的 menu() 把 separator 项画成 .tb-sep——⛔ 挂在命令项自身）。
    // 首项的 separatorBefore 跳过（顶部分节线是悬空线）；连续两条折叠（when 滤空中间项后的毛边）。
    // R667c(c25)：分节线吃**本根那份位**（menuAlso 的第二根各带自己的 separatorBefore）。
    if (menuPlacementOf(d, group)?.separatorBefore && out.length > 0 && !out[out.length - 1].separator) {
      out.push({ label: '', separator: true });
    }
    // R666p（c13）：accelerator 列（VS Code 菜单行右对齐键位窗）——覆盖单串赢不变，
    // 展示＝主键一幅面孔（also 次键⛔ 渗，r532 纪律与 palette 同尺）。
    const spec: KeyBindingSpec | null = overrides[d.id] !== undefined ? { base: overrides[d.id] } : (d.keybinding ?? null);
    out.push({
      label: d.title(),
      // 审查修：收敛 runCommand——run 抛异常统一 catch＋error notice（⛔ 直调 d.run 裸奔）。
      action: () => runCommand(d.id, ctx),
      ...(d.isChecked ? { checked: d.isChecked(ctx) } : {}),
      ...(spec ? { accelerator: formatAccelerator(spec, platform) } : {}),
    });
  }
  // 尾分节线摘除（when 滤掉了线后的项＝悬空线）。
  while (out.length > 0 && out[out.length - 1].separator) out.pop();
  return out;
}
