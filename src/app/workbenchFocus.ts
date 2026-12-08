/**
 * Agent 地基线·批②块⑤：**工作台焦点台账**——「当前打开的是哪颗源码格、选区在哪」的唯一真源。
 *
 * 为什么独立一颗模块（⛔ React state）：活动格是 dockview 的事实（onDidActivePanelChange），
 * 编辑器选区是 Monaco 的事实（getSelection）——两个真源都在 React 外，再养一颗 state ＝
 * 第二颗真源迟早失同步（R370 脏标记那一族的教训：基线与真源两处各说各话）。这里只做
 * 「登记→现问」的台账：SourcePanel 建格注册、关格注销；IdeShell 活动格变化记格 id；
 * AIPanel 发话那一刻 `currentFocus()` 现问（⛔ 缓存选区——用户拖到哪儿算哪儿）。
 *
 * 「当前文件」＝**最近聚焦的源码格**（粘住）：用户点进 AI 输入框时活动格是 AI 面板——
 * 若拿「活动格」直读，发话那一刻焦点永远不是源码格＝特性整颗哑掉。所以非 src 格抢焦点
 * **不清**台账（VS Code 状态栏同款粘性——焦点进 Output 也照念最后那颗编辑器）；
 * 关格注销才清（unregister 收走＝那颗文件真关掉了，焦点照实缺席）。
 *
 * 键＝**面板 id**（⛔ path）：改名 retarget 后 dockview 面板 id 只读照旧、params.path 换新——
 * path 必须现读（accessor），拿 path 当键＝改名后焦点指向已不存在的旧档（R370 改名族的坑）。
 *
 * 选区正文帽 2000 字（块⑤ §11.2）：⛔ 全文——全文进 prompt 是 token 洪水；
 * 咬了带 `truncated:true`，sidecar 排版时照实注（⛔ 静默截断冒充完整）。
 */
import type { FileEncoding } from './fileEncoding';   // B73：编码两臂的档型（判据主人 fileEncoding）

/** 选区正文帽（字符）。 */
export const FOCUS_SELECTION_CAP = 2000;

export interface FocusSelection {
  startLine: number;
  endLine: number;
  text: string;
  truncated: boolean;
}

export interface FocusInfo {
  /** 根相对正斜杠路径（SourcePanel params.path 现读——与事件面同形状）。 */
  path: string;
  /** 空选区（光标但没框字）＝null——「打开着」与「框了一段」分得开。 */
  selection: FocusSelection | null;
}

export interface SourceEditorEntry {
  /** 现读路径（改名 retarget 后格 id 不变、path 换——⛔ 快照）。 */
  path: () => string;
  /** 现问选区（Monaco getSelection 的读数折成 FocusSelection；空选区/问不出＝null）。 */
  selection: () => FocusSelection | null;
  /** B17/75-1：现读选区**原始**字符数（⛔ 吃 selection().text.length——那颗已被
   *  FOCUS_SELECTION_CAP 截断，状态栏「选中 N」会封顶在 2000）。臂缺席 ⇒ 回退
   *  selection().text.length（旧假件兼容）。 */
  selectionLength?: () => number | null;
  /** B1：现读光标（Monaco getPosition 折成 1 基行列；问不出＝null）。 */
  cursor?: () => { line: number; column: number } | null;
  /** B1：现读行数（getLineCount；问不出＝null——Go to Line 的范围提示照实缺席，⛔ 编一颗）。 */
  lineCount?: () => number | null;
  /** B1：跳指定行列并夺回焦点（Go to Line／状态栏点击的执行臂——点状态栏时焦点不在编辑器上，跳完不回焦＝继续敲键打错地方）。 */
  revealLine?: (line: number, column?: number) => void;
  /** B2b：现读语言模式（Monaco model getLanguageId；问不出＝null）。 */
  language?: () => string | null;
  /** B2b：切语言模式（setModelLanguage＋notifyFocus——状态栏读数当场换）。 */
  setLanguage?: (lang: string) => void;
  /** B2c：现读缩进宽度（model resolved tabSize；问不出＝null）。 */
  tabSize?: () => number | null;
  /** B2c：切缩进宽度（model updateOptions＋notifyFocus）。 */
  setTabSize?: (n: number) => void;
  /** B17：现读缩进单位（model resolved insertSpaces；问不出＝null——true＝空格/false＝制表符）。 */
  insertSpaces?: () => boolean | null;
  /** B21：切缩进单位（model updateOptions＋notifyFocus——只改**选项**〔后续输入按新档〕，
   *  ⛔ 转写存量文档：那是 VS Code「Convert Indentation」的另一颗命令，本块不做）。 */
  setInsertSpaces?: (on: boolean) => void;
  /** B17：现读行尾序列（model getEOL——'\r\n'→'CRLF'、其余→'LF'；问不出＝null）。 */
  eol?: () => 'LF' | 'CRLF' | null;
  /** B17：切行尾序列（model setEOL＋notifyFocus——全文档行尾统一＝一次真编辑〔VS Code 同款标脏〕）。 */
  setEol?: (eol: 'LF' | 'CRLF') => void;
  /** B73：现读文件编码（model 首行首字符判 BOM——正文即真源〔判据主人 fileEncoding〕；问不出＝null）。 */
  encoding?: () => FileEncoding | null;
  /** B73：切文件编码（插/删 BOM 首字符＝一次真编辑〔标脏/可撤销/保存链自然接手〕＋notifyFocus）。 */
  setEncoding?: (enc: FileEncoding) => void;
  /** B18：触发 Monaco quickOutline（转到符号——ed.focus()＋trigger 内建命令；palette 来路焦点不在编辑器，先回焦）。 */
  quickOutline?: () => void;
  /** B38：在格内执行 Monaco 内建动作（ed.getAction(id).run()——foldAll/jumpToBracket 那族；
   *  动作缺席＝静默 no-op（壳侧反馈由 runActionInFocus 的 false 分说）。 */
  runAction?: (actionId: string) => void;
  /** R666c（c3）：另存为臂（格内本体：修剪同保存链 → 宿主原生另存框 → 根内 retarget／根外回执
   *  不挪格——落点与账全在这颗里收，⛔ 壳侧合成键轮询〔原生框不在 getActiveRequest 账内＝
   *  取消会被 polling 判成失败〕）。回执/失败句由臂自己上脸。 */
  saveAs?: () => Promise<void>;
  /** R666m（c10）：editor.save 的菜单/palette 直呼臂＝格内存盘主人（saveDirtyNow 同一颗——
   *  Ctrl+S 键路仍走局部监听⛔ 双触发，此臂只给没聚焦在格内的入口）。 */
  save?: () => Promise<unknown>;
  /** R531·U10（16 号档 P3）：夺回焦点（ed.focus()——editor.find/replace 的先决臂：
   *  全局键只在焦点不在 Monaco 内时收到〔Monaco standalone 键位命中即
   *  preventDefault＋stopPropagation——node_modules 实读〕，runAction 前不回焦＝
   *  查找框开进「上次焦点」而不是这颗格。 */
  focus?: () => void;
  /** B6a：现读全文（Monaco model getValue；问不出＝null——大纲解析的真源）。 */
  text?: () => string | null;
  /** UI-38：脏缓冲紧急快照（错误边界卸载整棵树前同步取走；干净/问不出＝null）。 */
  dirtySnapshot?: () => { path: string; content: string } | null;
  /** B6a：现读模型版本号（大纲解析的 memo 键；问不出＝null）。 */
  version?: () => number | null;
  /** B7b：现读渲染选项（wordWrap/minimap/fontSize——Monaco resolved options；问不出＝null）。 */
  readOptions?: () => EditorOptions | null;
  /** B7b：改渲染选项（updateOptions 增量形；改完 notifyFocus＝读数当场换）。 */
  updateOptions?: (o: Partial<EditorOptions>) => void;
}

/** B7b：渲染选项（Monaco EditorOption 的壳侧窄化形——只收本族消费的三颗；wordWrap 扁平化成 on/off
 *  （wordWrapColumn/bounded 本壳不设——flatten 的 why 见 SourcePanel 注册处注）。
 *  B13：再收两颗全局视觉档——indentGuides（缩进参考线）／stickyScroll（黏着滚动）。
 *  B71：再收一颗——columnSelection（列选择模式）。
 *  B77：再收两颗——lineHeight（行高）／fontFamily（字体）〔editorSettings 设置族〕。 */
export interface EditorOptions { wordWrap: 'on' | 'off'; minimap: boolean; fontSize: number; indentGuides: boolean; stickyScroll: boolean; renderWhitespace: boolean; columnSelection: boolean; lineHeight: number; fontFamily: string }

/** 台账：dockview 面板 id → 编辑器（⛔ path 当键——改名后 id 照旧 path 换，见头注）。 */
const editors = new Map<string, SourceEditorEntry>();
/** 活动 src 格的 id（''＝活动格不是源码格/还没有活动格）。 */
let activeId = '';
/** B1：焦点变化订阅（光标挪/活动格换/关格——状态栏 Ln/Col 的刷新拍；注册/注销路径里
 *  由 SourcePanel 与本模块注销点显式 notify，⛔ 订阅器里轮询）。 */
const focusListeners = new Set<() => void>();

/** SourcePanel 建格注册（关格注销）。 */
export function registerSourceEditor(id: string, entry: SourceEditorEntry): void {
  if (!id) return;
  editors.set(id, entry);
  // U13（体验走查卷五）：活动格的臂就绪那一刻补一发 notify——旧形只 unregister 发 notify，
  // register 不发＝"active 事件先于 Monaco 建好"的时序缝里状态栏读数永远缺席
  // （用户新开文件不点正文就看不到 Ln/Col/语言；探针 A/B 坐实）。
  if (id === activeId) notifyFocus();
}

/** SourcePanel 关格/卸载注销。 */
export function unregisterSourceEditor(id: string): void {
  editors.delete(id);
  // Monaco 重建是 cleanup→异步 register；活动身份不随注销清，免得注册晚一拍就被判成关格。
  // 在册缺席本身已让 currentFocus/revealInFocus 诚实返回空；真正换源码格由活动格事件改账。
  notifyFocus();   // B1：活动格被关＝Ln/Col 读数当场撤（⛔ 留在栏上装还活着）
}

/** UI-38：错误边界卸载整棵 IDE 前，同步取走所有脏缓冲（含未打开的后续编辑）。 */
export function dirtySourceSnapshots(): Array<{ path: string; content: string }> {
  const out: Array<{ path: string; content: string }> = [];
  for (const entry of editors.values()) {
    try {
      const snap = entry.dirtySnapshot?.();
      if (snap && snap.path) out.push(snap);
    } catch { /* 单格取不出＝不阻断其余格保命 */ }
  }
  return out;
}

/** B1：订阅焦点变化（状态栏件的 useSyncExternalStore 出向那半）；交回退订闭包。 */
export function subscribeFocus(l: () => void): () => void {
  focusListeners.add(l);
  return () => { focusListeners.delete(l); };
}

/** B1：派发焦点变化（SourcePanel 光标事件／IdeShell 活动格切换／revealLine 三处调）。 */
export function notifyFocus(): void {
  for (const l of focusListeners) l();
}

/** IdeShell onDidActivePanelChange 记活动格：**只认 src 格**（id 前缀约定＝壳 openSource 的
 *  `src:` 族）；非 src 格（AI 面板/欢迎/画布）抢焦点**不清**——「当前文件」粘住最近那颗源码格
 *  （点进 AI 输入框发话那一刻，活动格恒是 AI 面板——不粘性＝特性整颗哑掉，见头注）。 */
export function setActiveSourcePanel(id: string): void {
  if (!id) activeId = '';
  else if (id.startsWith('src:')) activeId = id;
}

/** 发话那一刻现问：活动格已注册 ⇒ {path, selection}（path 现读）；没开源码格/活动格不是 src/已注销 ⇒ null（照实缺席，⛔ 编一颗）。 */
export function currentFocus(): FocusInfo | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  if (!ed) return null;
  const path = ed.path();
  if (!path) return null;
  return { path, selection: ed.selection() };
}

/** R441／#205：按面板 id 现问源码格台账（工作台上下文的活动编辑器面——活动格是 dockview 的
 *  事实，台账按 id 现读 path/language；未注册/已注销 ⇒ null 照实缺席）。键＝面板 id ⛔ path
 *  （头注那把尺：改名 retarget 后 id 只读照旧、path 换新）。 */
export function sourceEditorById(id: string): SourceEditorEntry | null {
  return editors.get(id) ?? null;
}

/** B1：现问活动源码格光标（无源码格/臂缺席 ⇒ null 照实缺席）。 */
export function currentFocusCursor(): { line: number; column: number } | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.cursor?.() ?? null;
}

/** B1：现问活动源码格行数（臂缺席 ⇒ null——Go to Line 的 1..N 提示照实缺席）。 */
export function focusLineCount(): number | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.lineCount?.() ?? null;
}

/** B1：Go to Line 执行臂——活动格有 revealLine 才动并回 true（⛔ 无声失败：没臂时调用方给明确反馈）。 */
export function revealInFocus(line: number, column?: number): boolean {
  const ed = activeId ? editors.get(activeId) : undefined;
  if (!ed?.revealLine) return false;
  ed.revealLine(line, column);
  return true;
}

/** B2b：现读活动源码格语言模式（臂缺席 ⇒ null 照实缺席）。 */
export function currentFocusLanguage(): string | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.language?.() ?? null;
}

/** UI-144：捕获当前源码格的稳定 id（弹窗期间活动格可能被宿主换走；确认时按这颗落刀）。 */
export function currentFocusPanelId(): string {
  return activeId;
}

/** B2b：切活动源码格语言模式（有臂才动并回 true——⛔ 无声失败）。 */
export function setFocusLanguage(lang: string, panelId = activeId): boolean {
  const ed = panelId ? editors.get(panelId) : undefined;
  if (!ed?.setLanguage) return false;
  ed.setLanguage(lang);
  return true;
}

/** B2c：现读活动源码格缩进宽度（臂缺席 ⇒ null 照实缺席）。 */
export function currentFocusTabSize(): number | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.tabSize?.() ?? null;
}

/** B2c：切活动源码格缩进宽度（有臂才动并回 true——⛔ 无声失败）。 */
export function setFocusTabSize(n: number, panelId = activeId): boolean {
  const ed = panelId ? editors.get(panelId) : undefined;
  if (!ed?.setTabSize) return false;
  ed.setTabSize(n);
  return true;
}

/** B17：现问活动源码格选中字符数（无源码格/空选区 ⇒ 0——「(N selected)」的隐现判据与读数同源）。
 *  75-1：优先走 `selectionLength` 原始长度臂（状态栏 ⛔ 被 2000 正文帽截断）；
 *  臂缺席的旧假件/旧注册点才回退 `selection().text.length`。 */
export function currentFocusSelectionLength(): number {
  const ed = activeId ? editors.get(activeId) : undefined;
  const raw = ed?.selectionLength?.();
  if (raw !== null && raw !== undefined) return raw;
  return ed?.selection()?.text.length ?? 0;
}

/** B17：现读活动源码格缩进单位（臂缺席 ⇒ null 照实缺席）。 */
export function currentFocusInsertSpaces(): boolean | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.insertSpaces?.() ?? null;
}

/** B21：切活动源码格缩进单位（有臂才动并回 true——⛔ 无声失败）。 */
export function setFocusInsertSpaces(on: boolean, panelId = activeId): boolean {
  const ed = panelId ? editors.get(panelId) : undefined;
  if (!ed?.setInsertSpaces) return false;
  ed.setInsertSpaces(on);
  return true;
}

/** B17：现读活动源码格行尾序列（臂缺席 ⇒ null 照实缺席）。 */
export function currentFocusEol(): 'LF' | 'CRLF' | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.eol?.() ?? null;
}

/** B17：切活动源码格行尾序列（有臂才动并回 true——⛔ 无声失败）。 */
export function setFocusEol(eol: 'LF' | 'CRLF', panelId = activeId): boolean {
  const ed = panelId ? editors.get(panelId) : undefined;
  if (!ed?.setEol) return false;
  ed.setEol(eol);
  return true;
}

/** B73：现读活动源码格文件编码（臂缺席 ⇒ null 照实缺席——⛔ 编一档〔父会话第二件〕）。 */
export function currentFocusEncoding(): FileEncoding | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.encoding?.() ?? null;
}

/** B73：切活动源码格文件编码（有臂才动并回 true——⛔ 无声失败）。 */
export function setFocusEncoding(enc: FileEncoding, panelId = activeId): boolean {
  const ed = panelId ? editors.get(panelId) : undefined;
  if (!ed?.setEncoding) return false;
  ed.setEncoding(enc);
  return true;
}

/** B18：活动源码格触发转到符号（有臂才动并回 true——⛔ 无声失败，调用方给明确反馈）。 */
export function quickOutlineInFocus(fallbackPath?: string): boolean {
  const ed = pickFocusEntry(fallbackPath);
  if (!ed?.quickOutline) return false;
  ed.quickOutline();
  return true;
}

/** B38：在活动源码格执行 Monaco 内建动作（foldAll/unfoldAll/jumpToBracket 族）——
 *  无活动格/格无臂＝false（命令侧照实说「没有活动源码编辑器」，⛔ 无声失败）。 */
export function runActionInFocus(actionId: string, fallbackPath?: string): boolean {
  const ed = pickFocusEntry(fallbackPath);
  if (!ed?.runAction) return false;
  ed.runAction(actionId);
  return true;
}

/** R666c（c3）：在活动源码格起「另存为」（无活动格/格无臂＝false——命令侧照实说「没有活动
 *  源码编辑器」，⛔ 无声失败同 B38 纪律）。回执/失败句子住格内臂（它才有 flashNote/基线账）。 */
export function saveAsInFocus(fallbackPath?: string): boolean {
  const ed = pickFocusEntry(fallbackPath);
  if (!ed?.saveAs) return false;
  void ed.saveAs();
  return true;
}

/** R666m（c10）：在活动源码格「保存」（VS Code File>Save 的菜单面）。主人＝格内 saveDirtyNow
 *  （干净 no-op・脏＝对账后落盘・回执句子全住格内——这里只搬运不重写）。无格/格无臂＝false
 *  命令侧照实说（B38 纪律，saveAsInFocus 同形）。 */
export function saveInFocus(fallbackPath?: string): boolean {
  const ed = pickFocusEntry(fallbackPath);
  if (!ed?.save) return false;
  void ed.save();
  return true;
}

/** R666i（c6・画布先占幕形・真核幕验定罪）：开 .v＝src＋doc 双面板联建，doc/canvas 抢激活
 *  （或关 tab 的 panel-undefined 拍清账）＝activeId 缺席，**可活动文件明明在场**——幕上
 *  Ctrl+Shift+S／Ctrl+Z 对 counter.v 吐「没有活动源码编辑器」＝假话（VS Code 的 active
 *  editor 语义＝活动文件，⛔ 押 DOM 焦点时序）。取格主人：activeId 命中＝老账（sticky 语义
 *  一字不动）；缺席＝按调用方递来的「当前展示文档 path」现查台账（同 path 的 src 格＝那颗
 *  文件的编辑面）。⛔ 猜格：查无＝undefined 照旧走各命令的 B38 照实说分支。 */
function pickFocusEntry(fallbackPath?: string): SourceEditorEntry | undefined {
  const byId = activeId ? editors.get(activeId) : undefined;
  if (byId) return byId;
  if (!fallbackPath) return undefined;
  for (const ed of editors.values()) {
    if (ed.path() === fallbackPath) return ed;
  }
  return undefined;
}

/** R531·U10：夺回活动源码格焦点（ed.focus()——editor.find/replace 的先决步：
 *  有 focus 臂才动并回 true；无活动格/无臂＝false（命令侧照实说，⛔ 无声失败）。 */
export function focusActiveEditor(fallbackPath?: string): boolean {
  const ed = pickFocusEntry(fallbackPath);
  if (!ed?.focus) return false;
  ed.focus();
  return true;
}

/** B6a：活动源码格的全文读数（大纲解析的入料——path＋text＋version 同拍现读）。 */
export interface FocusDocument { path: string; text: string; version: number | null }
/** 现问活动源码格全文（无源码格/无 text 臂 ⇒ null 照实缺席）。 */
export function currentFocusDocument(): FocusDocument | null {
  return currentFocusDocumentSince(null);
}

/** 85-1：同一份文档的**版本感知**现读——调用方递上回账，版本与路径都没变＝原样复用
 *  （⛔ 再走 text() 的 Monaco getValue 全文拷贝）。大纲节每敲一键/挪一次光标都会被
 *  focus 广播叫醒；旧形先 getValue 再进 outlineRowsMemo，memo 只挡解析不挡拷贝。
 *  version 缺席（null）＝无法判同版，照旧现读全文（诚实降级，⛔ 拿旧文冒充新文）。 */
export function currentFocusDocumentSince(cached: FocusDocument | null): FocusDocument | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  if (!ed?.text) return null;
  const path = ed.path();
  if (!path) return null;
  const version = ed.version?.() ?? null;
  if (cached && version !== null && cached.path === path && cached.version === version) return cached;
  const text = ed.text();
  if (text === null) return null;
  return { path, text, version };
}

/** B7b：现读活动源码格渲染选项（臂缺席 ⇒ null）。 */
export function currentFocusOptions(): EditorOptions | null {
  const ed = activeId ? editors.get(activeId) : undefined;
  return ed?.readOptions?.() ?? null;
}

/** B7b：改活动源码格渲染选项（有臂才动并回 true——⛔ 无声失败）。 */
export function updateFocusOptions(o: Partial<EditorOptions>): boolean {
  const ed = activeId ? editors.get(activeId) : undefined;
  if (!ed?.updateOptions) return false;
  ed.updateOptions(o);
  return true;
}

/** B7b：改**所有**注册源码格的渲染选项（minimap/字体缩放＝全局视觉档，VS Code 同款——
 *  回执＝真改了几颗（0 也照实回，调用方记档给未来格用）。 */
export function updateAllEditorOptions(o: Partial<EditorOptions>): number {
  let n = 0;
  for (const ed of editors.values()) {
    if (ed.updateOptions) { ed.updateOptions(o); n += 1; }
  }
  return n;
}

/** B77：改**所有**注册源码格的**模型**选项（tabSize/insertSpaces——editorSettings 设置族广播；
 *  回执＝真改了几颗〔臂缺席的那颗照实跳过〕）。 */
export function updateAllModelOptions(o: { tabSize?: number; insertSpaces?: boolean }): number {
  let n = 0;
  for (const ed of editors.values()) {
    let hit = false;
    if (o.tabSize !== undefined && ed.setTabSize) { ed.setTabSize(o.tabSize); hit = true; }
    if (o.insertSpaces !== undefined && ed.setInsertSpaces) { ed.setInsertSpaces(o.insertSpaces); hit = true; }
    if (hit) n += 1;
  }
  return n;
}

/** Monaco 选区读数 → FocusSelection（纯函数——行列 1 基照 Monaco 原数；空选区＝null；超帽截断＋truncated）。 */
export function clipSelectionText(text: string, startLine: number, endLine: number): FocusSelection | null {
  if (!text) return null;
  const truncated = text.length > FOCUS_SELECTION_CAP;
  return {
    startLine,
    endLine,
    text: truncated ? text.slice(0, FOCUS_SELECTION_CAP) : text,
    truncated,
  };
}
