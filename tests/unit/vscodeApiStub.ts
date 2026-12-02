/**
 * `vscode` API 的**最小桩**，只为把 `extension/src/extension.ts` 拉进无头环境跑
 * （运行时靠 `vitest.config.ts` 的 alias，类型靠 `tsconfig.json` 的 paths——两处都⛔ 漏，
 * 漏一处就是"编辑器里 import 得到、跑起来找不到模块"那种红）。
 *
 * 为什么要有这颗桩：R139 之后每往 workbench 原生位置搬一层（片 3/4/5），改的都是
 * "宿主调用 ↔ 磁盘 ↔ webview 装载"这条链，而这条链原先**只有真开一颗 Extension Host 才看得见**
 * ⇒ 判据全被登记成"真机项"，用户的注意力成了测试台架。有了它，六件事变无头可判：
 * 项目根选哪颗、RPC 落不落对盘、webview HTML 装没装上、面板该不该自己弹、
 * 侧边栏三棵树长没长对、Problems/Output 落没落到 workbench。
 *
 * ⚠ 诚实的射程（**宽容度就是判据的射程**）：
 *  · `Uri` 只认 file scheme；`joinPath` **会**折叠 `..`（真宿主语义），⛔ 处理 query/fragment；
 *  · `workspace.fs` 是内存表，⛔ 权限、⛔ 编码猜谜（读回的就是写进去的那串字节）；
 *  · `window.createWebviewPanel` 回的是哑对象，`webview.html` 赋值**只记账、⛔ 渲染**；
 *  · `findFiles` 是"后缀匹配 + 排除 node_modules"的土实现，⛔ 真 glob 语义。
 * 所以这颗桩证明的是"我们这边的接线对"，⛔ 证明"VS Code 那边会这么干"——后者仍归
 * `tests/r137-webview-csp-gate.cjs`（真浏览器 + 真 CSP）与真机点验。
 *
 * `workspace.fs` 各方法**故意回 Thenable（⛔ Promise）**：真宿主就回 Thenable，而 extension.ts
 * 顶部那颗 `then()` 助手是**已知缺陷的修法**（拿 `as any` 糊过去时 ProjectStore 的 try/catch 收不到
 * rejection）。桩要是回 Promise，那颗助手就永远测不到。
 */

/** 与 vscode.FileType 同值（1＝File，2＝Directory，64＝SymbolicLink 位）：数值对上才有意义，⛔ 我们自创一套 */
export const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 } as const;

/** H1 角标（circuit-board）落进 TreeItem.iconPath 用的最小形状——⛔ 测试里 new 一颗真 ThemeIcon 等价物 */
export class ThemeIcon {
  static readonly File = new ThemeIcon('file');
  static readonly Folder = new ThemeIcon('folder');
  constructor(readonly id: string, public color?: unknown) { }
}
export const ViewColumn = { One: 1, Two: 2, Active: -1, Beside: -2 } as const;
export const StatusBarAlignment = { Left: 1, Right: 2 } as const;
export const ExtensionMode = { Production: 1, Development: 2, Test: 3 } as const;
/** 与 vscode.TreeItemCollapsibleState 同值（类型面也合并：trees.ts 把它当类型标注用） */
export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 } as const;
export type TreeItemCollapsibleState = 0 | 1 | 2;
/** 与 vscode.TextEditorRevealType 同值（只列 trees.ts 用得到的那族） */
export const TextEditorRevealType = { Auto: 0, AtTop: 1, InCenter: 2, InCenterIfOutsideViewport: 3 } as const;
/** 与 vscode.DiagnosticSeverity 同值 */
export const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 } as const;
/** R200／#115 后半：`ConfigurationTarget` 也是真宿主的公开面（那颗「挑后端」的命令要选写到工程还是用户全局）。
 *  ⚠ 这颗桩**暂时⛔ 记落点**（`update` 收下第三颗但不存）——"写进了哪一层"这一格目前只有类型层在场，
 *  行为层归真机点验单（束12）；下一批要证它，就给 `state` 补一颗 `configTargets` 流水，⛔ 悄悄当已验。 */
export const ConfigurationTarget = { Global: 0, Workspace: 1, WorkspaceFolder: 2 } as const;

/** 真宿主的 `Thenable` 更宽（onRejected 可选、回值可为 Thenable）；收成一种形状是为了让桩自己过 strict。
 *  ⚠ 这里的 cast 只住桩；被测代码那条通道由 `then()` 助手与它自己的判据守着。 */
type ThenableLike<T> = { then: (onOk: (v: T) => void, onErr?: (e: unknown) => void) => void };

/** 扩展源码里写的是真宿主的 `Thenable<T>`（@types/vscode），根程序里由这颗别名接住 */
export type Thenable<T> = ThenableLike<T>;

/** 真宿主把 `Thenable` 声明成**全局**类型（extension 源码里裸写 `Thenable<boolean>` 不带前缀），
 *  根程序里得由桩补上同一颗全局名——否则源码在两份 tsc 下形状不一致。 */
declare global {
  // eslint-disable-next-line no-var
  type Thenable<T> = ThenableLike<T>;
}

const settled = <T>(v: T): ThenableLike<T> => ({ then: (cb) => cb(v) });
const failed = (e: unknown): ThenableLike<any> => ({ then: (_cb?, err?) => { if (err) err(e); } });
/** 真宿主 `workspace.fs.*` 的失败那颗是 `FileSystemError`：`code` 分得开"查无此档"与"在场而读不动"。
 *  裸 `Error` 没有这颗码＝任何按 `code` 分档的判序在假宿主下⛔ 走得通（R434／#204；#129 同一课）。 */
const fsError = (code: string, msg: string): Error => Object.assign(new Error(msg), { name: 'FileSystemError', code });

/** 路径归一：反斜杠→正斜杠、压掉重复斜杠（与真宿主的 `uri.path` 同形：`/d:/x/y`） */
const normPath = (p: string) => '/' + String(p).replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
/** 折叠 `.`/`..`（真磁盘路径解析语义：key 层折了，seed 里写 `a/../b` 与 `b` 才是同一颗文件） */
const foldRel = (p: string): string => {
  const out: string[] = [];
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') { if (out.length > 1) out.pop(); continue; }    // 过根护栏
    out.push(s);
  }
  return `/${out.join('/')}`;
};

export class Uri {
  private constructor(readonly scheme: string, readonly path: string) { }
  static file(fsPath: string): Uri { return new Uri('file', normPath(fsPath)); }
  // R665：外链臂吃 parse（只拆 scheme，测试腿⛔ 走真开）
  static parse(v: string): Uri { const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$/.exec(String(v)); return m ? new Uri(m[1], m[2]) : new Uri('https', String(v)); }
  static joinPath(base: Uri, ...segs: string[]): Uri {
    const raw = [base.path.replace(/\/+$/, ''), ...segs.map((s) => s.replace(/^\/+/, ''))].join('/');
    // **规范化折叠 `..`**（真 Uri.joinPath 的语义）。上一版只做字符串拼接，害得
    // `Uri.joinPath(uri, '..')` 取父目录的规范写法在台架上连环踩雷（副本/导入/新建族）。
    return new Uri(base.scheme, foldRel(raw));
  }
  /** 真宿主在 Windows 上给的是反斜杠（`d:\x\y`）：`revealProjectDir` 抄进剪贴板的就是它 */
  get fsPath(): string { return this.path.replace(/^\/([a-zA-Z]:)/, '$1').replace(/\//g, '\\'); }
  toString(): string { return `${this.scheme}://${this.path.replace(/^\//, '')}`; }
  with(change: { scheme?: string, path?: string }): Uri {
    return new Uri(change.scheme ?? this.scheme, change.path ?? this.path);
  }
}

/* ================= 树（片 4：侧边栏三板块） ================= */

export type Event<T> = (listener: (e: T) => any, thisArgs?: any, disposables?: Disposable[]) => Disposable;
export type ProviderResult<T> = T | undefined | null | ThenableLike<T>;

export interface Command { readonly title: string; readonly command: string; readonly arguments?: any[] }

/** R147：webview view 的类型形状（registerWebviewViewProvider 用）——台架只跑最小面 */
export interface WebviewView {
  viewType: string;
  name: string;
  visible: boolean;
  title?: string;
  description?: string;
  webview: {
    options: any;
    html: string;
    cspSource: string;
    asWebviewUri(u: Uri): Uri;
    postMessage(m: any): ThenableLike<boolean>;
    onDidReceiveMessage(fn: (m: any) => any): Disposable;
  };
  show?(preserveFocus?: boolean): void;
}
export interface WebviewViewProvider {
  resolveWebviewView(webviewView: WebviewView, context?: unknown, token?: unknown): void | Promise<void>;
}

export class TreeItem {
  readonly label: string;
  readonly collapsibleState: number;
  description?: string | boolean;
  resourceUri?: Uri;
  command?: Command;
  /** H1 角标（ThemeIcon 或 {light,dark}）——形状对真宿主逐字，桩里只当透明载荷 */
  iconPath?: unknown;
  /** 右键菜单分流（contributes.menus view/item/context 的 when 子句读它） */
  contextValue?: string;
  /** 悬浮人话（真宿主 string | MarkdownString；桩只记账⛔ 渲染——userToolsView 那行 tooltip 的落点） */
  tooltip?: string;
  constructor(label: string, collapsibleState?: number) {
    this.label = label;
    this.collapsibleState = collapsibleState ?? TreeItemCollapsibleState.None;
  }
}

export interface TreeDataProvider<T> {
  /** 与 @types/vscode 逐字同形：`T | T[] | undefined | null | void` 这个放宽正是为了
   *  `EventEmitter<void>.event`（Event<void>）能落进来——Event 的参数逆变要靠它兜住。 */
  onDidChangeTreeData?: Event<T | T[] | undefined | null | void>;
  getTreeItem(element: T): TreeItem | ThenableLike<TreeItem>;
  getChildren?(element?: T): ProviderResult<T[]>;
}

/* ============ F 族拖拽（批次B 2026-10-17）：最小类型面 ============
 * 根 tsc 把 extension 源码也按本桩编译（vscode alias 指这），桩⛔ 缺 TypeExport 就编译炸。
 * 形状贴 @types/vscode 1.140 的 TreeDragAndDropController/DataTransfer 家族（够 trees.ts 用）。 */
export class DataTransferItem {
  constructor(public value: any) { }
  asString(): string { return String(this.value); }
}
export class DataTransfer {
  private _items = new Map<string, DataTransferItem>();
  get(mimeType: string): DataTransferItem | undefined { return this._items.get(mimeType); }
  set(mimeType: string, value: DataTransferItem): void { this._items.set(mimeType, value); }
  has(mimeType: string): boolean { return this._items.has(mimeType); }
  *[Symbol.iterator](): IterableIterator<[string, DataTransferItem]> { for (const [k, v] of this._items) yield [k, v]; }
}
export interface TreeDragAndDropController<T> {
  dropMimeTypes: readonly string[];
  dragMimeTypes?: readonly string[];
  handleDrag?(source: readonly T[], dataTransfer: DataTransfer, token?: unknown): void;
  handleDrop(target: T | undefined, dataTransfer: DataTransfer, token?: unknown): void | Promise<void>;
}

/** 事件源：真宿主同名 API 的最小形状——fire 顺序调用在册监听器（树刷新判据靠它） */
export class EventEmitter<T> {
  private _listeners: Array<(e: T) => any> = [];
  readonly event: Event<T> = (listener) => {
    this._listeners.push(listener);
    return { dispose: () => { this._listeners = this._listeners.filter((f) => f !== listener); } };
  };
  fire(e: T): void { for (const fn of [...this._listeners]) fn(e); }
  dispose(): void { this._listeners = []; }
}

export interface FileSystemWatcher {
  readonly onDidCreate: Event<Uri>;
  readonly onDidChange: Event<Uri>;
  readonly onDidDelete: Event<Uri>;
  dispose(): void;
}

/** 流水账里的那颗监听器（真宿主没这些，测试靠 `fireCreate` 等触发"树该刷新了"） */
export interface FakeWatcher {
  glob: string;
  fireCreate: (u: Uri) => void;
  fireChange: (u: Uri) => void;
  fireDelete: (u: Uri) => void;
}

/* ================= Problems / Output（片 4：workbench 接管） ================= */

export class Range {
  constructor(readonly startLine: number, readonly startCharacter: number, readonly endLine: number, readonly endCharacter: number) { }
}

export class Diagnostic {
  source?: string;
  constructor(readonly range: Range, readonly message: string, readonly severity: number) { }
}

export interface DiagnosticCollection {
  readonly name: string;
  set(uri: Uri, diagnostics: Diagnostic[]): void;
  get(uri: Uri): Diagnostic[] | undefined;
  delete(uri: Uri): void;
  clear(): void;
  dispose(): void;
}

export interface OutputChannel {
  readonly name: string;
  append(value: string): void;
  appendLine(value: string): void;
  show(): void;
  dispose(): void;
}

/* ================= 编辑器（层次树的根、模块树的跳转落点） ================= */

export interface TextDocumentLike {
  readonly uri: Uri;
  readonly fileName: string;
  /** 真宿主恒有（R160 四-3 片0 追根 tsc 现形补齐）；桩的 makeDoc 暂不填＝undefined——ctxSnapshot 臂如实读到 undefined 也是真话 */
  readonly languageId?: string;
  getText(): string;
  positionAt(offset: number): { line: number; character: number };
}

/** 扩展源码里的 `vscode.TextDocument`（桩里与 TextDocumentLike 同一颗） */
export type TextDocument = TextDocumentLike;

export interface TextEditorLike {
  readonly document: TextDocumentLike;
  readonly viewColumn?: number;
  /** dispatch.jumpToSource 会写它（真宿主是 Selection；桩里只当值收着） */
  selection?: unknown;
  revealRange(range: Range, revealType?: number): void;
}

/* ================= Custom Editor（片 5：.djs 电路文档） ================= */

export interface CancellationToken { readonly isCancellationRequested: boolean }
export const CancellationToken = { None: { isCancellationRequested: false } as CancellationToken };

export interface CustomDocument {
  readonly uri: Uri;
  dispose(): void;
}

export interface CustomDocumentEditEvent<T extends CustomDocument = CustomDocument> {
  readonly document: T;
  readonly label?: string;
  undo(): void | ThenableLike<void>;
  redo(): void | ThenableLike<void>;
}

export interface CustomDocumentBackupContext { readonly destination: Uri }
export interface CustomDocumentBackup { readonly id: string, delete(): void | ThenableLike<void> }

export interface Webview {
  options: { enableScripts?: boolean, localResourceRoots?: Uri[] };
  html: string;
  cspSource: string;
  asWebviewUri(uri: Uri): { toString(): string };
  onDidReceiveMessage(handler: (message: any) => any, thisArgs?: any, disposables?: Disposable[]): Disposable;
  postMessage(message: any): ThenableLike<boolean>;
}

export interface CustomEditorProvider<T extends CustomDocument = CustomDocument> {
  onDidChangeCustomDocument?: Event<CustomDocumentEditEvent<T>>;
  resolveCustomEditor(document: T, webviewPanel: WebviewPanel, token?: CancellationToken): void | ThenableLike<void>;
  openCustomDocument(uri: Uri, openContext?: unknown, token?: CancellationToken): T | ThenableLike<T>;
  saveCustomDocument(document: T, token?: CancellationToken): ThenableLike<void> | void;
  saveCustomDocumentAs(document: T, destination: Uri, token?: CancellationToken): ThenableLike<void> | void;
  revertCustomDocument(document: T, token?: CancellationToken): ThenableLike<void> | void;
  backupCustomDocument(document: T, context: CustomDocumentBackupContext, token?: CancellationToken): ThenableLike<CustomDocumentBackup> | CustomDocumentBackup;
}

/** 资源管理器双击 `.djs` 时活动 Tab 的形状（compilePanel 退路用的那颗判别） */
export class TabInputText {
  constructor(readonly uri: Uri, readonly viewId?: string) { }
}

export class Selection {
  constructor(readonly anchorLine: number, readonly anchorCharacter: number, readonly activeLine: number, readonly activeCharacter: number) { }
}

export interface FakePanel {
  viewType: string; title: string; html: string; disposed: boolean; revealCount: number;
  roots: Uri[]; messageLog: any[]; fired: Array<(m: any) => void>;
  webview: {
    cspSource: string; asWebviewUri: (u: Uri) => string; html: string;
    onDidReceiveMessage: (fn: (m: any) => void) => { dispose: () => void };
    postMessage: (m: any) => ThenableLike<boolean>;
  };
  onDidDispose: (fn: () => void) => { dispose: () => void };
  reveal: () => void; dispose: () => void;
}

/** 桩自己的类型面（`extension.ts` 里那些 `vscode.X` 标注要靠它过 tsc；成员只列我们用到的那些） */
export interface Disposable { dispose(): any }
export interface ExtensionContext {
  subscriptions: Array<Disposable>;
  extensionUri: Uri;
  extensionPath: string;
  globalStorageUri: Uri;
  extensionMode: number;
  // R665：宿主命令读自身版本（updateCheckExt 吃 packageJSON.version 现值）
  extension?: { packageJSON?: { version?: string } };
}
export interface WebviewPanel {
  readonly webview: {
    options: { enableScripts?: boolean, localResourceRoots?: Uri[] };
    html: string;
    cspSource: string;
    asWebviewUri(uri: Uri): { toString(): string };
    onDidReceiveMessage(handler: (message: any) => any, thisArgs?: any, disposables?: Disposable[]): Disposable;
    postMessage(message: any): ThenableLike<boolean>;
  };
  readonly viewType: string;
  title: string;
  readonly viewColumn: number;
  reveal(viewColumn?: number, preserveFocus?: boolean): void;
  onDidDispose(listener: () => void, thisArgs?: any, disposables?: Disposable[]): Disposable;
  dispose(): void;
}
/** 窗口重启恢复面板那一档（真宿主同名）：**这颗接口是⛔ 省的一半**——
 *  写成 `_serializer: any` 时 `deserializeWebviewPanel(panel)` 的参数就没上下文类型，
 *  根 tsc 在 strict 下当场报 TS7006（这颗桩⛔ 让被测文件变红，红得⛔ 是它自己的错）。 */
export interface WebviewPanelSerializer {
  deserializeWebviewPanel(webviewPanel: WebviewPanel, state?: any): Promise<void> | ThenableLike<void>;
}

/** R157⑥ QuickInput 类型面（bindingPanel 弹窗会话用；字段与真 vscode.d.ts 同形）。
 *  ⚠ 扩展侧 tsc 的 `vscode` 类型走的就是这颗桩（tsconfig paths）——桩缺类型＝被测文件红。 */
export interface QuickPickItem {
  label: string;
  description?: string;
  detail?: string;
  picked?: boolean;
  alwaysShow?: boolean;
}
export interface QuickPick<T extends QuickPickItem> extends Disposable {
  title: string | undefined;
  placeholder: string | undefined;
  value: string;
  items: T[];
  activeItems: T[];
  matchOnDescription: boolean;
  matchOnDetail: boolean;
  show(): void;
  hide(): void;
  readonly onDidAccept: Event<void>;
  readonly onDidHide: Event<void>;
  dispose(): void;
}

/** 流水账字段（真宿主没这些，测试靠它们看"到底发生了什么"）——用交叉类型接上 */
export type PanelWithLedger = WebviewPanel & FakePanel;

/** TreeDataProvider 的流水账形状：**独立类型**（⛔ 与 TreeDataProvider 交叉——那边 getChildren 可选，
 *  交叉回来返回值并进 undefined，测试侧全变"possibly null"；侧边栏三棵树都实现完整，按这个事实收窄） */
export type TreeProviderLike = {
  onDidChangeTreeData?: Event<any>;
  getTreeItem(el: any): any;
  getChildren(el?: any): Promise<any[]> | any[];
  /** 六树类的自挂刷新钮（非 vscode 接口面，真身全在场——R160 四-3 片0 类型面补齐） */
  refresh?: () => void;
};

/** 一次测试里的"这台机器"：内存盘 + 面板/消息/对话框/树/诊断的流水账 */
export interface FakeMachine {
  files: Map<string, Uint8Array>;
  dirs: Set<string>;
  treeViews: Array<{ id: string; showCollapseAll: boolean }>;
  workspaceFolders: Array<{ uri: Uri, name: string, index: number }> | undefined;
  /** agent 信任闸测试口：trusted=false ⇒ host.agentRun/agentConfig 拒。 */
  workspace: { trusted?: boolean };
  appRoot: string;
  panels: Array<PanelWithLedger>;
  infoMessages: string[];
  errorMessages: string[];
  statusBarItems: Array<{ text: string; tooltip?: string; command?: string; shown: boolean }>;
  clipboard: string;
  commands: Map<string, (...a: any[]) => any>;
  serializerViewTypes: string[];
  /** ⛔ 给＝用户按了取消（R300／#192 起由 `dispatch.ts` 折算成 `{savedAs:null, cancelled:true, snapshot:null}` 三颗，
   *  ⛔ 报错、⛔ 再让调用方拿一颗假值去猜"是用户放弃还是宿主没落点"） */
  saveDialogResult: Uri | undefined;
  /** R144：showOpenDialog（导入文件）的预设答案（undefined/[]＝取消） */
  openDialogResult: Uri[] | undefined;
  /** 片 4：侧边栏三板块的注册流水账（id → provider） */
  treeProviders: Record<string, TreeProviderLike>;
  /** R147：registerWebviewViewProvider 的流水账（viewId → {provider, view}，测试拿 view 判装载/发消息） */
  webviewViews: Record<string, { provider: any; view: any }>;
  /** 片 4：createFileSystemWatcher 的流水账（测试拿它 fire 增删改） */
  watchers: FakeWatcher[];
  /** 片 4：DiagnosticCollection 的落盘（uri.path → 那一组诊断；collection 全局只有一颗） */
  diagnostics: Map<string, Diagnostic[]>;
  /** 片 4：OutputChannel 的落盘（append 的累计文本） */
  outputText: string;
  /** 片 4：showTextDocument 的流水账（层次树/模块树点击跳转判据） */
  editors: TextEditorLike[];
  /** R150：executeCommand('vscode.openWith') 流水账（左键开画布判据） */
  openWithCalls: string[][];
  /** 片 4：活动编辑器（层次树的根跟随它；测试直接赋值） */
  activeEditor: TextEditorLike | undefined;
  /** 片 4：两颗变化事件的监听器流水账（测试 fire 用） */
  workspaceFolderListeners: Array<(e: any) => void>;
  activeEditorListeners: Array<(e: any) => void>;
  /** 片 5：配置仓库（键＝`section.key` 全名；getConfiguration().get 读这里） */
  configValues: Record<string, unknown>;
  /** R203/#155：`update()` 的流水账（section/key/value/**靶**）——"写到工程还是用户全局"那一维的行为层证人。 */
  configUpdateCalls: Array<{ section: string, key: string, value: unknown, target: unknown }>;
  /** 片 5：onDidChangeConfiguration 的监听器流水账（update() 会 fire 一颗 affectsConfiguration=>true） */
  configListeners: Array<(e: any) => void>;
  /** 片 5：onDidSaveTextDocument 的监听器流水账 */
  saveListeners: Array<(doc: TextDocumentLike) => void>;
  /** R160（问题X）：onDidRenameFiles / onDidDeleteFiles 的监听器流水账（测试 fire 用） */
  renameListeners: Array<(e: any) => void>;
  deleteFileListeners: Array<(e: any) => void>;
  /** 片 5：registerCustomEditorProvider 的流水账（viewType → provider + 注册选项） */
  customEditorProviders: Record<string, { provider: CustomEditorProvider<any>, options: any }>;
  /** 片 5：showQuickPick / showInputBox 的预设答案（undefined＝用户取消）。
   *  ⚠ 多级 QuickPick（bindParts：选实例 → 选部件）用 **队列**：shift 逐个消费，空了回落 quickPickResult */
  quickPickResult: any;
  quickPickQueue: any[];
  /** R157⑥：createQuickPick 假件的创建台账（按序；测试从这拿会话驱动 accept/hide） */
  quickPicks: any[];
  inputBoxResult: string | undefined;
  /** 片 5-B：showWarningMessage 模态确认的预设答案（undefined＝关掉） */
    /** 模态确认（showWarningMessage）的预设答案：非模态用法（audit 的三钮）也从这颗拿；undefined＝关掉 */
  modalChoice: string | undefined;
  /** #13 P3-d：多拍模态的答案队列（先 shift 队列、空了回落 modalChoice）——「查看脚本全文→再点头」这类两拍流 */
  modalQueue: string[];
  /** 2026-11-07（审批超时格）：模态答案的**延迟**毫秒——0＝立即答（旧行为）；>0＝人比审批帽慢，
   *  打「modal 永久挂＝agent 超时丢包」的 fail-closed 帽。 */
  modalDelayMs: number;
  /** #13 P3-d：openTextDocument({content}) 无标题档的正文台账（C1「查看脚本全文」的人证） */
  openedContents: string[];
  /** #13 P3-d：showWarningMessage 的钮组台账（C1「只装卡带查看全文钮」的判据面） */
  warnItems: string[][];
  /** b552774（审批帽 540s 格）：showWarningMessage 非模态用法的正文台账（⚠ 句面判据） */
  warnMessages: string[];
  /** R491 §8.4-3：`executeCommand('vscode.diff', left, right, title)` 的流水账（审批卡「查看改动」
   *  两拍流的人证）——left/right 记实参 URI 路径、title 记标题；两侧正文另有 openedContents（左先右后）。 */
  diffCalls: Array<{ left: string; right: string; title: string }>;
  /** R492 §8.4-1：`executeCommand('workbench.action.restartExtensionHost')` 的流水账
   *  （sys.reloadHost 点头后那颗 400ms 垫片到点按下的命令——记按下时刻的人证；桩里无工作台＝不真重启）。 */
  restartHostCalls: number[];
  /** X1 钉子：workspace.fs.delete 的参数流水账（recursive/useTrash 必须对） */
  deleteCalls: Array<{ path: string; recursive?: boolean; useTrash?: boolean }>;
  /** 落盘流水（R169）：判"一次动作写了几次盘"用——`seedText` 自己也算一次，断言侧要先清或只数目标文件。 */
  writeCalls: Array<{ path: string; bytes: number }>;
  /** R184 钉子：路径含这些片段的那一发 `writeFile` 当场抛（验"落盘失败时那批账⛔ 丢、自检要说得出丢了"）。 */
  failWrites: string[];
  /** R434／#204 钉子：路径含这些片段的那一发 `readFile` 当场抛，且带 `failReadCode` 那颗码——
   *  真宿主那句是 `FileSystemError`（`code` 分得开"查无此档"与"读不动"），旧桩只抛裸 `Error`＝
   *  任何按 `code` 分档的判序在假宿主下⛔ 走得通（#129 同一课：假宿主要把真宿主的形状补齐）。 */
  failReads: string[];
  failReadCode: string;
  /** E20⑧ 钉子：路径含这些片段的那一发 `stat` 当场抛且带 `failReadCode` 那颗码——
   *  旧桩 stat 只抛裸 `ENOENT`（无 code）＝「权限不足⫦不在盘上」那张脸在假宿主下演不出来
   *  （真宿主 `FileSystemError` 的 NoPermissions 走得到）。 */
  failStats: string[];
  /** showSaveDialog 的出弹窗数与实参（R167d 的证人：agent 那一发必须量到"零颗弹窗"）。 */
  saveDialogCalls: Array<any>;
  /** 片 5：活动 Tab（compilePanel 的退路判别用） */
  activeTab: { input: any } | undefined;
}

export const state: FakeMachine = {
  files: new Map(), dirs: new Set(), treeViews: [], workspace: {}, workspaceFolders: undefined, appRoot: '', panels: [],
  infoMessages: [], errorMessages: [], clipboard: '', commands: new Map(), statusBarItems: [],
  serializerViewTypes: [], saveDialogResult: undefined, openDialogResult: undefined,
  treeProviders: {}, webviewViews: {}, watchers: [], diagnostics: new Map(), outputText: '',
  editors: [], openWithCalls: [], activeEditor: undefined, workspaceFolderListeners: [], activeEditorListeners: [],
  configValues: {}, configUpdateCalls: [], configListeners: [], saveListeners: [], renameListeners: [], deleteFileListeners: [], customEditorProviders: {},
  quickPickResult: undefined, quickPickQueue: [], quickPicks: [], inputBoxResult: undefined, modalChoice: undefined, modalQueue: [],   modalDelayMs: 0, openedContents: [], warnItems: [], warnMessages: [], diffCalls: [], restartHostCalls: [], deleteCalls: [], writeCalls: [], failWrites: [], failReads: [], failReadCode: 'NoPermissions', failStats: [], saveDialogCalls: [], activeTab: undefined,
};

export function resetMachine(patch: Partial<FakeMachine> = {}) {
  state.files = new Map();
  state.dirs = new Set('/');
  state.treeViews = [];
  state.workspaceFolders = undefined;
  state.appRoot = 'D:\\vv-studio\\vscode';
  state.panels = [];
  state.infoMessages = [];
  state.errorMessages = [];
  state.statusBarItems = [];
  state.clipboard = '';
  state.commands = new Map();
  state.serializerViewTypes = [];
  state.saveDialogResult = undefined;
  state.openDialogResult = undefined;
  state.treeProviders = {};
  state.webviewViews = {};
  state.watchers = [];
  state.diagnostics = new Map();
  state.outputText = '';
  state.editors = [];
  state.openWithCalls = [];
  state.activeEditor = undefined;
  state.workspaceFolderListeners = [];
  state.activeEditorListeners = [];
  state.configValues = {};
  state.configUpdateCalls = [];
  state.configListeners = [];
  state.saveListeners = [];
  state.customEditorProviders = {};
  state.quickPickResult = undefined;
  state.quickPickQueue = [];
  state.quickPicks = [];
  state.inputBoxResult = undefined;
  state.modalChoice = undefined;
  state.modalQueue = [];
  state.modalDelayMs = 0;
  state.openedContents = [];
  state.warnItems = [];
  state.warnMessages = [];
  state.diffCalls = [];
  state.restartHostCalls = [];
  state.deleteCalls = [];
  state.writeCalls = [];
  state.failWrites = [];
  state.failReads = [];
  state.failReadCode = 'NoPermissions';
  state.failStats = [];
  state.saveDialogCalls = [];
  state.activeTab = undefined;
  Object.assign(state, patch);
  // 工作区文件夹**在盘上存在**＝假盘也该登记那颗目录（真宿主的废话，桩此前漏了：无种子的空工程
  // `stat(根)` 竟 ENOENT——2026-11-07 块一 fs.createFile 的「目标目录在场判」当场咬出这张脸）。
  // 显式类型局部：上一行 Object.assign 后 CFA 把 workspaceFolders 窄成 undefined ⇒ `?? []`＝never[]（f:never）。
  const wf: NonNullable<FakeMachine['workspaceFolders']> = state.workspaceFolders ?? [];
  for (const f of wf) {
    const k = key(f.uri);
    state.dirs.add(k);
    markParents(k);
  }
}

/** 内存盘的键：只折**盘符**大小写（win 上 `d:/p` 与 `D:/p` 是同一颗根），路径本体照真宿主**保留大小写**。
 *  ⚠ 旧形状整串 `toLowerCase()` ⇒ `readDirectory` 交出 `A.v`→`a.v` 这种被抹平的名字，
 *  于是"清单里的大小写/字节序"这类判据在假宿主里根本判不了（R171 的 tree 族当场抓到）。
 *  真宿主：`Uri.file` 只归一盘符，`readDirectory` 回的是盘上原名的字形。 */
const key = (u: Uri) => foldRel(u.path.replace(/(^|\/)([A-Za-z]):/, (_m, lead, d) => `${lead}${d.toLowerCase()}:`).replace(/\/+$/, ''));

/** 写盘时把父目录全登记上（真宿主的 createDirectory 是递归的；ProjectStore 也自己补，两处都对才长得起来） */
function markParents(k: string) {
  let p = k.replace(/\/[^/]+$/, '');
  while (p && !state.dirs.has(p)) { state.dirs.add(p); p = p.replace(/\/[^/]+$/, ''); }
}

/** 真宿主保真度：任一祖先段是**现存文件**＝那一发 ENOTDIR（文件底下长不出孩子）。
 *  旧桩只登记不查 ⇒ "blocker.v 是文件还往里写 blocker.v/x.v"假盘点头、真盘拒（VS Code 盘供 ENOTDIR）
 *  ＝同一把枪两壳两种结果（twoShellFailureFaces「父目录被文件占用」案抓的就是这张脸）。
 *  ⛔ 顺路查"父目录在不在"——那是调用方自己的闸该问的；桩历来宽收，勒紧会掀翻一仓既有台架。 */
function blockedByFile(k: string): string | null {
  let p = k.replace(/\/[^/]+$/, '');
  while (p.includes('/')) {
    if (state.files.has(p)) return p;
    p = p.replace(/\/[^/]+$/, '');
  }
  return null;
}

export const workspace = {
  get workspaceFolders() { return state.workspaceFolders; },
  /** 真宿主的归属查询（R284 补：回退网的 rootFor 要吃这颗）——按 path 前缀最长匹配。 */
  getWorkspaceFolder: (u: Uri) => {
    const up = (u && u.path ? u.path : '').toLowerCase();
    let best: { uri: Uri, name: string, index: number } | undefined;
    for (const w of (state.workspaceFolders || [])) {
      const wp = (w.uri.path || '').replace(/\/+$/, '').toLowerCase();
      if ((up === wp || up.startsWith(wp + '/')) && (!best || wp > (best.uri.path || '').replace(/\/+$/, '').toLowerCase())) best = w;
    }
    return best;
  },
  /** 真宿主公开面（1.57+）：agent 信任闸读它；测试经 state.workspace.trusted 配置。 */
  get isTrusted() { return state.workspace.trusted !== false; },
  /** 授权事件（生产＝信任授予后摘状态牌；工具闸逐枪现读 isTrusted 本即放行）：桩最小实现＝登记不可触发（要演授予直接改 state.workspace.trusted）。 */
  onDidGrantWorkspaceTrust: (_fn: () => any): Disposable => ({ dispose: () => { /* 桩不触发 */ } }),
  /** 每一颗都回 Thenable；失败走 rejection 通道（⛔ 回 `{ error }` 那种假形状） */
  fs: {
    readFile: (u: Uri): ThenableLike<Uint8Array> => {
      const k = key(u);
      // R434／#204：命中 `failReads` 的那一发＝**在场而读不动**（那颗码⛔ 是 FileNotFound），查无＝FileNotFound。
      // 两颗分得开，按 `code` 分档的判序（`shared/fsReadState.ts`）才在假宿主下真走得通——旧桩一律抛裸
      // `Error`＝真宿主会带的那颗码在这里⛔ 存在，任何"缺席／读不动"分档的测试都会退化成"两种都说没那份档"。
      if (state.failReads.some((frag) => key(u).includes(frag.toLowerCase()))) return failed(fsError(state.failReadCode, `stub: 读盘被挡 ${u.path}`));
      return state.files.has(k) ? settled(state.files.get(k)!) : failed(fsError('FileNotFound', `ENOENT ${u.path}`));
    },
    writeFile: (u: Uri, d: Uint8Array): ThenableLike<void> => {
      // R184 钉子：路径命中 failWrites 里任一片段的那一发＝当场失败（真宿主对应盘满/只读/被占用）。
      if (state.failWrites.some((frag) => key(u).includes(frag.toLowerCase()))) return failed(new Error(`stub: 写盘被挡 ${u.path}`));
      const k = key(u);
      const blocker = blockedByFile(k);
      if (blocker !== null) return failed(fsError('FileNotADirectory', `ENOTDIR: not a directory, open '${u.path}'（祖先「${blocker}」是文件）`));
      state.files.set(k, d); markParents(k);
      state.writeCalls.push({ path: k, bytes: d.byteLength });
      return settled(undefined);
    },
    createDirectory: (u: Uri): ThenableLike<void> => {
      const k = key(u);
      const blocker = blockedByFile(k);
      if (blocker !== null) return failed(fsError('FileNotADirectory', `ENOTDIR: not a directory, mkdir '${u.path}'（祖先「${blocker}」是文件）`));
      if (state.files.has(k)) return failed(fsError('FileExists', `EEXIST: file already exists, mkdir '${u.path}'`));
      // 真宿主的 createDirectory 递归造父（mkdir -p 语义）——旧形只登记末段：造完 tb/units 后 tb 在桩里"不在盘"，
      // 任何先 stat 父目录的链（fs.move 的 destDir 在盘判那一族）在桩上必假 NOT_FOUND（2026-11-07 序列面实锤）。
      state.dirs.add(k); markParents(k); return settled(undefined);
    },
    delete: (u: Uri, o?: { recursive?: boolean, useTrash?: boolean }): ThenableLike<void> => {
      const k = key(u);
      state.deleteCalls.push({ path: k, recursive: o?.recursive, useTrash: o?.useTrash });
      if (state.files.has(k)) state.files.delete(k);
      if (o?.recursive) for (const f of [...state.files.keys()]) if (f.startsWith(`${k}/`)) state.files.delete(f);
      for (const d of [...state.dirs]) if (d === k || d.startsWith(`${k}/`)) state.dirs.delete(d);
      return settled(undefined);
    },
    rename: (from: Uri, to: Uri, _o?: { overwrite?: boolean }): ThenableLike<void> => {
      const f = key(from), t = key(to);
      if (state.files.has(f)) { state.files.set(t, state.files.get(f)!); state.files.delete(f); }
      else for (const k of [...state.files.keys()]) if (k === f || k.startsWith(`${f}/`)) { state.files.set(t + k.slice(f.length), state.files.get(k)!); state.files.delete(k); }
      return settled(undefined);
    },
    /** ⚠ copy＝**复制不删源**（真宿主语义）；上一版这里删了源——那是 rename 的形状混进来的 */
    copy: (from: Uri, to: Uri, _o?: { overwrite?: boolean }): ThenableLike<void> => {
      const f = key(from), t = key(to);
      // writeCalls 照记（writeFile 同口径）——旧形只落 files 不记账：duplicateFile/Folder 的副本写在
      // 副作用面上凭空消失（2026-11-07 差分台序列面实锤：桌面翼记副本写、扩展翼一颗没有＝桩差，⛔ 产品差）
      const put = (dst: string, bytes: Uint8Array) => { state.files.set(dst, bytes); markParents(dst); state.writeCalls.push({ path: dst, bytes: bytes.byteLength }); };
      if (state.files.has(f)) put(t, state.files.get(f)!);
      else for (const k of [...state.files.keys()]) if (k === f || k.startsWith(`${f}/`)) put(t + k.slice(f.length), state.files.get(k)!);
      for (const d of [...state.dirs]) if (d === f || d.startsWith(`${f}/`)) { const nd = t + d.slice(f.length); state.dirs.add(nd); markParents(nd); }
      return settled(undefined);
    },
    stat: (u: Uri): ThenableLike<{ type: number, size: number, mtime: number }> => {
      const k = key(u);
      if (state.failStats.some((p) => k.includes(p))) {
        return failed(Object.assign(new Error(`FileSystemError: stat 被挡（failStats 夹具）`), { code: state.failReadCode }));
      }
      if (state.files.has(k)) return settled({ type: FileType.File, size: state.files.get(k)!.length, mtime: 1700000000000 });
      if (state.dirs.has(k) || k === '') return settled({ type: FileType.Directory, size: 0, mtime: 0 });
      return failed(new Error(`ENOENT ${u.path}`));
    },
    readDirectory: (u: Uri): ThenableLike<Array<[string, number]>> => {
      const k = key(u), prefix = k ? `${k}/` : '';
      const out: Array<[string, number]> = [];
      for (const f of state.files.keys()) if (f.startsWith(prefix) && !f.slice(prefix.length).includes('/')) out.push([f.slice(prefix.length), FileType.File]);
      for (const d of state.dirs) {
        if (!d.startsWith(prefix) || d === k) continue;
        const rest = d.slice(prefix.length);
        if (rest && !rest.includes('/')) out.push([rest, FileType.Directory]);
      }
      return settled(out);
    },
  },
  /** 土 glob：后缀匹配 + 排除 node_modules（树的数据源形状：星星斜杠星点v、星星斜杠星点花括号v,sv 这两种，够判） */
  findFiles: (include: string, exclude?: string): ThenableLike<Uri[]> => {
    const m = /^\*\*\/\*\.\{?([A-Za-z0-9,]+)\}?$/.exec(include);
    const exts = m ? m[1].split(',').map((e) => '.' + e) : [];
    const skip = exclude ? exclude.replace(/\*\*\//g, '').replace(/\*\*/g, '') : '';
    const out: Uri[] = [];
    for (const k of state.files.keys()) {
      if (!exts.some((e) => k.toLowerCase().endsWith(e))) continue;
      if (skip && k.includes(skip)) continue;
      out.push(Uri.file(k.slice(1)));                       // 键是 `/d:/...`，还原成可 `Uri.file` 的 `d:/...`
    }
    return settled(out);
  },
  /** 监听器收进流水账（`state.watchers`），测试拿 `fireCreate/fireChange/fireDelete` 触发 */
  createFileSystemWatcher: (glob: string): FileSystemWatcher => {
    const created = new EventEmitter<Uri>();
    const changed = new EventEmitter<Uri>();
    const deleted = new EventEmitter<Uri>();
    state.watchers.push({
      glob,
      fireCreate: (u) => created.fire(u),
      fireChange: (u) => changed.fire(u),
      fireDelete: (u) => deleted.fire(u),
    });
    return {
      onDidCreate: created.event,
      onDidChange: changed.event,
      onDidDelete: deleted.event,
      dispose: () => { created.dispose(); changed.dispose(); deleted.dispose(); },
    };
  },
  onDidChangeWorkspaceFolders: (fn: (e: any) => any): Disposable => {
    state.workspaceFolderListeners.push(fn);
    return { dispose: () => { state.workspaceFolderListeners = state.workspaceFolderListeners.filter((f) => f !== fn); } };
  },
  openTextDocument: (u: any): ThenableLike<TextDocumentLike> => {
    // #13 P3-d：{content, language} 无标题形（C1 查看脚本全文）——正文进台账（⛔ 读盘）
    if (u && typeof u === 'object' && typeof u.content === 'string') {
      state.openedContents.push(u.content);
      const text = u.content;
      return settled({ uri: Uri.file('untitled/user-tool-script'), fileName: 'untitled:user-tool-script', getText: () => text } as TextDocumentLike);
    }
    const doc = makeDoc(u as Uri);
    return doc ? settled(doc) : failed(new Error(`ENOENT ${(u as Uri).path}`));
  },
  /** 配置仓库：键＝`section.key` 全名；update() 存进去并 fire 一颗 affectsConfiguration=>true */
  getConfiguration: (section?: string) => ({
    get: <T>(key: string): T | undefined => state.configValues[`${section ?? ''}.${key}`] as T | undefined,
    update: async (key: string, value: unknown, target?: unknown) => {
      // R203/#155：靶也记流水——"写到工程（Workspace）还是用户全局"这一维的行为层证人（束12 点验单欠的那格）。
      state.configUpdateCalls.push({ section: section ?? '', key, value, target });
      state.configValues[`${section ?? ''}.${key}`] = value;
      for (const fn of [...state.configListeners]) fn({ affectsConfiguration: () => true });
    },
  }),
  onDidChangeConfiguration: (fn: (e: any) => any): Disposable => {
    state.configListeners.push(fn);
    return { dispose: () => { state.configListeners = state.configListeners.filter((f) => f !== fn); } };
  },
  onDidSaveTextDocument: (fn: (doc: TextDocumentLike) => any): Disposable => {
    state.saveListeners.push(fn);
    return { dispose: () => { state.saveListeners = state.saveListeners.filter((f) => f !== fn); } };
  },
  /** R160（问题X）：Explorer 改名/删除走 workbench 原生编辑 ⇒ 扩展监听这两颗补 G1 账。
   *  桩里只登记流水（测试可手动 fire），形状照真宿主 {files:[{oldUri,newUri}]/[uri]}。 */
  onDidRenameFiles: (fn: (e: any) => any): Disposable => {
    state.renameListeners.push(fn);
    return { dispose: () => { state.renameListeners = state.renameListeners.filter((f) => f !== fn); } };
  },
  onDidDeleteFiles: (fn: (e: any) => any): Disposable => {
    state.deleteFileListeners.push(fn);
    return { dispose: () => { state.deleteFileListeners = state.deleteFileListeners.filter((f) => f !== fn); } };
  },
  // ⛔ 桩上不得出现 extHost 公开面没有的 API（R160 onDidFilesChange 案：假件补了颗不存在的
  //   workspace.onDidFilesChange，台架全绿而真宿主 activate 当场炸——假件自证的现行犯）。
};

/** 放一份文本进内存盘（测试的 Arrange） */
export function seedText(absPath: string, text: string) { workspace.fs.writeFile(Uri.file(absPath), new TextEncoder().encode(text)); }

/** 内存盘里那份文本 → 文档形状（openTextDocument / showTextDocument(Uri) 共用） */
function makeDoc(u: Uri): TextDocumentLike | null {
  const f = state.files.get(key(u));
  if (!f) return null;
  const text = new TextDecoder().decode(f);
  return {
    uri: u, fileName: u.fsPath,
    getText: () => text,
    positionAt: (offset: number) => {
      const before = text.slice(0, offset);
      return { line: before.split('\n').length - 1, character: 0 };
    },
  };
}

function pushEditor(doc: TextDocumentLike): ThenableLike<TextEditorLike> {
  const editor: TextEditorLike = {
    document: doc, viewColumn: 1,
    revealRange: (range) => { (editor as any).revealed = [...((editor as any).revealed ?? []), range]; },
  };
  state.editors.push(editor);
  return settled(editor);
}

export const window = {
  get activeTextEditor() { return state.activeEditor; },
  createWebviewPanel(viewType: string, title: string, _opts: any, wvOpts: any): PanelWithLedger {
    const panel: any = {
      viewType, title, html: '', disposed: false, revealCount: 0,
      roots: (wvOpts?.localResourceRoots ?? []) as Uri[], messageLog: [] as any[], fired: [] as Array<(m: any) => void>,
      webview: {
        options: {},
        cspSource: 'vscode-webview://fake',
        asWebviewUri: (u: Uri) => `vscode-webview://fake${u.path}`,
        onDidReceiveMessage: (fn: (m: any) => void) => { panel.fired.push(fn); return { dispose() { } }; },
        postMessage: (m: any) => { panel.messageLog.push(m); return settled(true); },
        get html() { return panel.html; },
        set html(v: string) { panel.html = v; },
      },
      onDidDispose: (fn: () => void) => { panel.disposeFn = fn; return { dispose() { } }; },
      reveal() { panel.revealCount++; },
      dispose() { panel.disposed = true; panel.disposeFn?.(); },
      viewColumn: 1,
    };
    state.panels.push(panel);
    return panel as PanelWithLedger;
  },
  registerWebviewPanelSerializer(viewType: string, _serializer: WebviewPanelSerializer) {
    state.serializerViewTypes.push(viewType);
    return { dispose() { } };
  },
  /** 片 4：三板块的注册流水账（测试直接从 `state.treeProviders` 拿 provider 驱动 getChildren） */
  registerTreeDataProvider: (id: string, provider: TreeDataProvider<any>): Disposable => {
    state.treeProviders[id] = provider as unknown as TreeProviderLike;
    return { dispose() { } };
  },
  /** 树视图的**真 API**（registerTreeDataProvider 是它的缩水形）：台账记 showCollapseAll——
   *  基座 TreeViewPane 自带的「折叠全部」标题按钮就靠这颗开关点亮（⛔ 给了＝按钮永不出）。 */
  createTreeView: (viewId: string, options: { treeDataProvider: TreeDataProvider<any>; showCollapseAll?: boolean }): any => {
    state.treeViews.push({ id: viewId, showCollapseAll: !!options.showCollapseAll });
    state.treeProviders[viewId] = options.treeDataProvider as unknown as TreeProviderLike;   // 树驱动格子照旧从这取
    // F 族（拖拽控制器）：本仓 @types/vscode(1.140) 走 **TreeViewOptions.dragAndDropController** 构造参数
    // （⛔ TreeView 可写属性，TS2339 实测）——台账从 options 记到 treeViews 条目，测试按 id 取。
    const rec = state.treeViews[state.treeViews.length - 1] as any;
    rec.dragAndDrop = (options as any).dragAndDropController;
    const view: any = { dispose() { } };
    Object.defineProperty(view, 'dragAndDropController', {
      set(c: unknown) { rec.dragAndDrop = c; },
      get() { return rec.dragAndDrop; },
    });
    return view;
  },
  /** R147：webview view 的注册流水账——立即 resolve（台架把"视图显示"这一步压成同步，测试直接拿 view 判 html/发消息） */
  registerWebviewViewProvider: (viewId: string, provider: any, _o?: any): any => {
    const view: any = {
      viewId, name: viewId, visible: true,
      webview: {
        options: {}, html: '', _out: [] as any[], _msg: [] as Array<(m: any) => any>,
        postMessage: (m: any) => { view.webview._out.push(m); return Promise.resolve(true); },
        onDidReceiveMessage: (fn: (m: any) => any) => { view.webview._msg.push(fn); return { dispose() { } }; },
        asWebviewUri: (u: Uri) => u, cspSource: 'vscode-webview:',
      },
    };
    state.webviewViews[viewId] = { provider, view };
    provider.resolveWebviewView(view);
    return { dispose() { } };
  },
  /** 片 5：custom editor 的注册流水账（测试从 state.customEditorProviders 拿 provider 驱动全生命周期） */
  registerCustomEditorProvider: (viewType: string, provider: CustomEditorProvider<any>, options?: any): Disposable => {
    state.customEditorProviders[viewType] = { provider, options };
    return { dispose() { } };
  },
  /** 片 5：QuickPick/输入框/模态确认的预设答案（undefined＝用户取消/关闭）。
   *  R144 收紧：**队列值必须是 items 的成员**（真宿主⛔ 允许选中列表外的东西——
   *  bindParts 的部件清单按模式分家后，非成员 fixture 会假绿放过断链回归）。 */
  showQuickPick: (items: any, _o?: any): Promise<any> => {
    const queued = state.quickPickQueue.shift();
    const sel = queued !== undefined ? queued : state.quickPickResult;
    if (sel === undefined) return Promise.resolve(undefined);
    const members = new Set(((items || []) as any[]).map((it) => (typeof it === 'string' ? it : it?.label)));
    const want = typeof sel === 'string' ? sel : (sel?.label ?? sel);
    return Promise.resolve(members.has(want) ? sel : undefined);
  },
  /** 活动标签（compilePanel 的退路判别；测试直接赋 state.activeTab） */
  get tabGroups() { return { activeTabGroup: { activeTab: state.activeTab } }; },
  /** R157⑥ 弹窗会话的**有状态假件**（真 API 同形：items/activeItems/show/hide/dispose/onDidAccept/onDidHide）。
   *  每颗都进 state.quickPicks 台账（按创建序）；测试替用户行动：置 activeItems 后 accept()，Esc＝hide()。
   *  ⚠ **真实语义已补全**（真宿主集成测试实锤）：show() 会顶没**先前所有可见颗**（触发其 onDidHide）——
   *   真 VS Code 同一时刻只显示一颗 QuickPick。假件⛔ 补这条，"叠第二颗"的写法就只配真机炸（R158 教训）。 */
  createQuickPick: <T extends QuickPickItem>(): QuickPick<T> => {
    const qp: any = {
      title: undefined, placeholder: undefined, value: '', matchOnDescription: false, matchOnDetail: false,
      items: [] as any[], activeItems: [] as any[],
      shown: false, hidden: false, disposed: false,
      _onAccept: [] as any[], _onHide: [] as any[],
      show() {
        for (const other of state.quickPicks) { if (other !== qp && other.shown && !other.hidden) other.hide(); }
        qp.shown = true;
      },
      hide() { if (!qp.hidden) { qp.hidden = true; for (const f of qp._onHide) f(); } },
      dispose() { qp.disposed = true; },
      onDidAccept(f: any) { qp._onAccept.push(f); return { dispose() { } }; },
      onDidHide(f: any) { qp._onHide.push(f); return { dispose() { } }; },
      /** 测试驱动：模拟用户在当前 activeItems 上按回车 */
      accept() { for (const f of qp._onAccept) f(); },
    };
    state.quickPicks.push(qp);
    return qp;
  },
  showTextDocument: (docOrUri: TextDocumentLike | Uri, _o?: any): ThenableLike<TextEditorLike> => {
    if (docOrUri instanceof Uri) {
      const doc = makeDoc(docOrUri);
      return doc ? pushEditor(doc) : failed(new Error(`ENOENT ${docOrUri.path}`));
    }
    return pushEditor(docOrUri);
  },
  onDidChangeActiveTextEditor: (fn: (e: any) => any): Disposable => {
    state.activeEditorListeners.push(fn);
    return { dispose: () => { state.activeEditorListeners = state.activeEditorListeners.filter((f) => f !== fn); } };
  },
  createOutputChannel: (name: string): OutputChannel => ({
    name,
    append: (v: string) => { state.outputText += v; },
    appendLine: (v: string) => { state.outputText += v + '\n'; },
    show: () => { },
    dispose: () => { },
  }),
  showSaveDialog: (_o: any): Promise<Uri | undefined> => { state.saveDialogCalls.push(_o); return Promise.resolve(state.saveDialogResult); },
  /** R144 导入文件：state.openDialogResult 预设多选结果（undefined/空＝取消） */
  showOpenDialog: (_o?: any): Promise<Uri[] | undefined> => Promise.resolve(state.openDialogResult && state.openDialogResult.length ? state.openDialogResult : undefined),
  showInformationMessage: (m: string, ..._items: string[]) => { state.infoMessages.push(m); return Promise.resolve(undefined as any); },
  showErrorMessage: (m: string) => { state.errorMessages.push(m); return Promise.resolve(undefined as any); },
  /** 模态确认（sandboxFiles.deleteFile）：state.modalChoice 预设答案（undefined＝关掉）；R146 起顺手记流水账；
   *  #13 P3-d：modalQueue 优先逐拍消费（多拍流），空了回落 modalChoice */
  showWarningMessage: (m: string, _o?: any, ..._items: string[]) => {
    state.warnMessages.push(m); state.warnItems.push(_items);
    const answer = state.modalQueue.length ? state.modalQueue.shift() : state.modalChoice;
    // modalDelayMs＝人比审批帽慢（2026-11-07 审批超时格）：延迟那颗才 resolve，让 race 的帽有机会先响。
    return state.modalDelayMs > 0
      ? new Promise<string | undefined>((r) => setTimeout(() => r(answer), state.modalDelayMs))
      : Promise.resolve(answer);
  },
  showInputBox: (_o?: any): Promise<string | undefined> => Promise.resolve(state.inputBoxResult),
  /** Workspace Trust 可见性（2026-11-08）：状态栏项最小实现——属性直存、show/hide 记 shown、台账进 state.statusBarItems。 */
  createStatusBarItem: (_alignment?: number, _priority?: number) => {
    const item = {
      text: '', tooltip: '' as string | undefined, command: '' as string | undefined, shown: false,
      show() { this.shown = true; },
      hide() { this.shown = false; },
      dispose() { this.shown = false; state.statusBarItems = state.statusBarItems.filter((i) => i !== item); },
    };
    state.statusBarItems.push(item);
    return item;
  },
};

export const languages = {
  createDiagnosticCollection: (name: string): DiagnosticCollection => ({
    name,
    set: (uri: Uri, diags: Diagnostic[]) => { state.diagnostics.set(key(uri), diags); },
    get: (uri: Uri) => state.diagnostics.get(key(uri)),
    delete: (uri: Uri) => { state.diagnostics.delete(key(uri)); },
    clear: () => { state.diagnostics.clear(); },
    dispose: () => { state.diagnostics.clear(); },
  }),
};

export const commands = {
  registerCommand: (id: string, fn: (...a: any[]) => any) => { state.commands.set(id, fn); return { dispose() { } }; },
  executeCommand: (id: string, ...a: any[]): any => {
    // 真宿主里 `revealFileInOS` 归工作台自己，桩里直接放过（扩展那侧本来就 try/catch 兜着）
    if (id === 'revealFileInOS') return Promise.resolve(undefined);
    // 同族：`vscode.openWith` 也是工作台的内置命令（按贡献表选编辑器开文件）；桩里没有编辑器选择器——
    // R150 起记流水账（行为不变，左键开画布判据可见）
    if (id === 'vscode.openWith') { state.openWithCalls.push(a.map((x) => (x && typeof x === 'object' && 'path' in x ? String((x as Uri).path) : String(x)))); return Promise.resolve(undefined); }
    // R491 §8.4-3：`vscode.diff` 同是工作台内置命令（原生 diff 编辑器）；桩里没有编辑器——记流水账
    // （左/右实参 URI 路径＋标题）；两侧正文由 openTextDocument({content}) 的 openedContents 作证（左先右后）。
    if (id === 'vscode.diff') { state.diffCalls.push({ left: String((a[0] as Uri | undefined)?.path ?? a[0]), right: String((a[1] as Uri | undefined)?.path ?? a[1]), title: String(a[2] ?? '') }); return Promise.resolve(undefined); }
    // R492 §8.4-1：`workbench.action.restartExtensionHost` 同是工作台内置命令（桩里没有工作台）——
    // 记流水账（按下的时刻）；真宿主里它重启扩展宿主进程（sys.reloadHost 的实臂）。
    if (id === 'workbench.action.restartExtensionHost') { state.restartHostCalls.push(Date.now()); return Promise.resolve(undefined); }
    const fn = state.commands.get(id);
    return fn ? fn(...a) : Promise.reject(new Error(`command not found: ${id}`));
  },
};

export const env = {
  get appRoot() { return state.appRoot; },
  clipboard: {
    writeText: (t: string) => { state.clipboard = t; return Promise.resolve(); },
    readText: () => Promise.resolve(state.clipboard),
  },
  // R665：检查更新新料臂走 openExternal（台架⛔ 真开外链，收下即真）
  openExternal: (_u: Uri) => Promise.resolve(true),
};

export const Disposable = { from: (..._d: any[]) => ({ dispose() { } }) };
