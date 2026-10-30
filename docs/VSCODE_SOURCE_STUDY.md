# VSCODE_SOURCE_STUDY — VS Code 源码研读正本（UI＋文件系统）

- **批次**：R365（#202 研读批）
- **用户令（原文）**：「你先放下所有内容，仔细学习一遍vscodeUI以及文件系统的实现再说，你直接查源码，直接抄」
- **源码版本锚**：microsoft/vscode@`0d958c41dd9dbfb1da6cff3469d5990b46fa2212`（2026-10-30 14:52:45 +0100，main 浅克隆；sparse 范围：`src/vs/workbench/browser`、`src/vs/workbench/common`、`src/vs/platform/files`、`src/vs/workbench/contrib/files`、`src/vs/base/browser/ui`；快照本地位于 `%TEMP%\deveco\vscode-src`——快照亡佚时按 commit 重拉，本档自足）
- **研读方式**：partial clone（`--filter=blob:none --depth 1`＋sparse-checkout）＋三路并行解剖（①工作台六件 part ②platform/files 内核 ③explorer 全链）；全部结论带 `文件:行` 出处；三报告均声明「只报实读，禁止臆测」
- **许可**：vscode 源码 MIT（repo 根 LICENSE.txt）——结构/常量/样式照抄合规；照抄处注明上游出处
- **用法**：本档是后续 UI/文件系统开刀的「抄写正本」——动手前先对本档；本档与上游漂移时先修本档再动刀

---

## 一、工作台 UI 解剖（六件 part＋骨架）

### 〇、Layout 骨架

**(a) 装配链**：`Workbench.renderWorkbench()`（workbench.ts:300）在 `mainContainer`（`.monaco-workbench`）内按固定顺序创建 8 个 part 容器 div：TITLEBAR→BANNER→ACTIVITYBAR→SIDEBAR→EDITOR_PART→PANEL→AUXILIARYBAR→STATUSBAR（statusbar 用 `<footer>`），id 取 `Parts` 枚举、带 role 属性，随后 `getPart(id).create(partContainer)`（workbench.ts:350-360）。每个 Part 构造时经 `layoutService.registerPart(this)` 入注册表（part.ts:62）。尺寸引擎是 `base/browser/ui/grid` 的 `SerializableGrid`：`WorkbenchLayout` 用 `createGridDescriptor()` 产出的序列化树执行 `SerializableGrid.deserialize(viewMap, descriptor, {proportionalLayout:false})`（layout.ts:1676-1680），`viewMap` 映射 8 个 part（layout.ts:1664-1673）；窗口 resize 走 `grid.layout(w,h)`（layout.ts:1766）。

**(b) 布局实值**：根为 VERTICAL branch `[titleBar(height=minimumHeight), banner(初始隐藏), 中段branch, statusBar]`（layout.ts:2740-2762）。`arrangeMiddleSectionNodes`（layout.ts:2595）：panel 横向时 activityBar/sideBar/editor/auxBar/panel 平铺一行；panel 纵向（TOP/BOTTOM）时 panel 与 `editor+sideBar+auxBar` 的嵌套 branch 组成两行，editor 宽=可用宽−activityBar−旁侧 sideBar/auxBar（layout.ts:2628）。各节点尺寸来自 part 的 `minimumHeight/minimumWidth`（layout.ts:2676-2714）。**持久化默认值**：SIDEBAR_SIZE/PANEL_SIZE/AUXILIARYBAR_SIZE 均默认 300px（LayoutStateKeys，layout.ts:2879-2881）；窗口最小尺寸 `WindowMinimumSize={WIDTH:400, WIDTH_WITH_VERTICAL_PANEL:600, HEIGHT:270}`；空窗口默认 1200×800、含工作区 1440×900（platform/window/common/window.ts）。

**(c) 交互机制**：part 通过 `_onDidChange.fire(undefined)` 上抛 min/max 尺寸变化触发布局重算；可见性（WORKSPACE 级）、尺寸（PROFILE 级）、杂项（MACHINE 级）三级存储，全部经 StorageService 而非 localStorage。

**(d) 主题色**：布局本身不注册色，边框引用 `PANEL_BORDER/SIDE_BAR_BORDER/EDITOR_GROUP_BORDER`（theme.ts:625-671）。

### 一、Part 基类（part.ts）

**(a)**：`abstract Part extends Component implements ISerializableView`，提供 `createTitleArea/createContentArea/createFooterArea` 三工厂 + `create(parent)` 装配。
**(b)**：`PartLayout` 硬编码 `HEADER_HEIGHT=TITLE_HEIGHT=FOOTER_HEIGHT=35`（part.ts:219-223）；`layoutContents()` 按 title/header/footer/content 切分，content 高=总高−各区（part.ts:268）。`toJSON()` 序列化为 `{type:'leaf', size, visible}`。
**(c)**：`registerPart` 注册→`onDidLayout` 派发布局事件→Grid 归一化权重。
**(d)**：基类不直接注册色；`.part > .title` 背景由各子类 theming participant 注入。

### 二、Activity Bar

**(a)**：`ActivitybarPart extends Part`（activitybarPart.ts:45）；`createContentArea` 建 `.content`，`show()` 时实例化 `ActivityBarCompositeBar extends PaneCompositeBar`（activitybarPart.ts:425），内含底部 `GlobalCompositeBar`（Accounts/Settings）、compact 模式的 `CustomMenubarControl`（activitybarPart.ts:517-531）。单项 `CompositeBarActionViewItem`（compositeBarActions.ts:159），DOM=`.action-label`+`.badge>.badge-content`+`.active-item-indicator`（compositeBarActions.ts:277-281）。
**(b)**：`ACTIVITYBAR_WIDTH=48`、`ACTION_HEIGHT=48`、图标 24px、compact 36/28/16（activitybarPart.ts:47-71），落地为 CSS 变量 `--activity-bar-width/-action-height/-icon-size`（activitybarPart.ts:240-243）；`.part.activitybar{width:var(--activity-bar-width,48px)}`（activitybarpart.css:7）；**badge**：`top:24px;right:8px;font-size:9px;font-weight:600;min-width:8px;height:16px;line-height:16px;padding:0 4px;border-radius:20px`（activityaction.css:158-170）。
**(c)**：激活指示=`.action-item.checked .active-item-indicator:before` 画 2px 竖边线，左右布局分别 `left:0`/`right:0`（activityaction.css:79-88,112-118），色由 theming participant 注入 ACTIVITY_BAR_ACTIVE_BORDER（activitybarPart.ts:802-811）。**拖拽排序**：命中项加 `dragged-over(-head/-tail)` 类（compositeBar.ts:223-225），伪元素 `::before/::after`（宽 48px、高 2px、`transition-delay:100ms`）作插入线（activityaction.css:11-42）。溢出折叠进 `…` 菜单（activitybarPart.ts:147-149）。
**(d)**：ACTIVITY_BAR_BACKGROUND/FOREGROUND/INACTIVE_FOREGROUND/BORDER/ACTIVE_BORDER/ACTIVE_FOCUS_BORDER/ACTIVE_BACKGROUND/DRAG_AND_DROP_BORDER/BADGE_BACKGROUND/BADGE_FOREGROUND，及 TOP 系列与 MODERN_*（theme.ts:407-492）。

### 三、Title Bar + Menubar + Command Center

**(a)**：`BrowserTitlebarPart extends Part`（titlebarPart.ts:227）。`createContentArea`（:467-503）建 `.titlebar-container > .titlebar-left/.titlebar-center/.titlebar-right`，首插 `.titlebar-drag-region`（titlebarPart.ts:483）。左区：可选 `CustomMenubarControl extends MenubarControl`（menubarControl.ts:325/49）；中区：纯文本窗口标题或 `CommandCenterControl`（commandCenterControl.ts:31）；左缘 `.window-appicon`；右区：update 工具栏、`.action-toolbar-container`、`.window-controls-container`（三个 46px 宽 `.window-icon`，titlebarpart.css:369-377；Win/Linux 桌面容器 138px，:350-353）。
**(b)**：`minimumHeight`＝commandCenter/WCO 开启时 `DEFAULT_CUSTOM_TITLEBAR_HEIGHT=35`（platform/window/common/window.ts；本地 CSS `env(titlebar-area-height,35px)` 佐证，titlebarpart.css:332），否则 30（titlebarPart.ts:234-242）；容器 `line-height:22px`（titlebarpart.css:39-47）；**三段布局** `.has-center` 时 left 20%/flex-grow:2、center 60%/`max-width:fit-content`、right 20%（:75-98）；**命令中心胶囊** `height:22px;width:38vw;max-width:600px;margin:0 6px;border:1px solid var(--vscode-commandCenter-border);border-radius:var(--vscode-cornerRadius-medium)`（:172-184）；标题 `font-size:12px`（:117）；appicon 宽 35px（:287-294）。**menubar**：`.menubar{height:100%;flex-shrink:1;overflow:hidden}`（menubarControl.css:8-14），菜单标题 `padding:0 8px;border-radius:5px`（:54-57），下拉容器 `position:fixed;z-index:2000`（:59-64）。
**(c)**：drag-region `-webkit-app-region:drag`（titlebarpart.css:57-65），交互元素 `no-drag`；失焦整体 `opacity:0.6`（:150-152）；溢出保护：`scrollWidth>clientWidth` 时给工具栏加 `.overflowing` 隐藏（titlebarPart.ts:948-963）；窗口控制 hover 普通 `rgba(255,255,255,.1)`、关闭钮 `rgba(232,17,35,.9)`+白图标（:388-401）；macOS 红绿灯居中 `offset=floor((h−(Tahoe+?14:16))/2)`（上游 window.ts）。
**(d)**：TITLE_BAR_ACTIVE/INACTIVE_FOREGROUND、TITLE_BAR_ACTIVE/INACTIVE_BACKGROUND、TITLE_BAR_BORDER、MENUBAR_SELECTION_FOREGROUND/BACKGROUND/BORDER（theme.ts:767-817）；commandCenter-* 在 platform 层注册。

### 四、Status Bar

**(a)**：`StatusbarPart extends Part`（statusbarPart.ts:122）+ `StatusbarViewModel`（排序/隐藏/焦点）+ `StatusbarEntryItem`（DOM=`a.statusbar-item-label`+`.status-bar-item-beak-container`，statusbarItem.ts:70-82）。`createContentArea` 建 `.left-items.items-container` 与 `.right-items.items-container`（statusbarPart.ts:466-472）。
**(b)**：`HEIGHT=22`（statusbarPart.ts:124）；`.part.statusbar{height:22px;font-size:12px;display:flex}`（statusbarpart.css:6-14）；item `line-height:22px;max-width:40vw;font-variant-numeric:tabular-nums`（:57-64）；label `margin:0 3px;padding:0 5px`（:97-109）；首/末可见项外 padding 归 0、label padding 改 8px 贴角（:87-95,128-135）；compact 相邻项 `padding:0 3px;margin:5px`（:111-126）。
**(c)**：**优先级模型**：`addEntry(entry,id,alignment,priorityOrLocation)`，缺省 secondary=`hash(id)`（statusbarPart.ts:280-289）；排序「数值大者靠左，secondary 次之，LEFT 组排前」（statusbarModel.ts:293-322）；支持相对某 id 的 `location` 插入与 `compact` 合并。右容器 `flex-direction:row-reverse+wrap`，溢出换行（statusbarpart.css:49-52）。hover：`a:hover{background:var(--vscode-statusBarItem-hoverBackground)!important}`（:170-177）。item kind：warning/error/prominent/remote/offline 各带背景/hover 色（:181-243）。隐藏项持久化 `workbench.statusbar.hidden`（statusbarModel.ts:25）。
**(d)**：STATUS_BAR_FOREGROUND/BACKGROUND/INACTIVE_BACKGROUND/NO_FOLDER_BACKGROUND/NO_FOLDER_FOREGROUND/BORDER/FOCUS_BORDER、STATUS_BAR_ITEM_ACTIVE_BACKGROUND/HOVER_BACKGROUND/COMPACT_HOVER_BACKGROUND/FOCUS_*_BACKGROUND/FOCUS_*_BORDER、PROMINENT_ITEM_*、ERROR_ITEM_*、WARNING_ITEM_*、REMOTE_ITEM_*、OFFLINE_ITEM_*（theme.ts:294-402,593-612）。

### 五、Side Bar + ViewPane 节模型

**(a)**：`SidebarPart extends AbstractPaneCompositePart`（sidebarPart.ts:42），构造传 `{hasTitle:true, borderWidth:()=>(SIDE_BAR_BORDER||contrastBorder)?1:0}`（:94）——35px Part 头+右缘 1px 边框。链为 `PaneComposite > ViewPaneContainer > ViewPane[]`；`ViewPane extends Pane`（viewPane.ts:311）。节头 DOM：`.pane>.pane-header`（含 `.twisty-container` 折叠箭头、`.icon`、标题、`.actions` 工具栏，viewPane.ts:455-496）。
**(b)**：`minimumWidth=170`（sidebarPart.ts:48）；初始宽 300（layout.ts:2879）；`.nosidebar>.part.sidebar{display:none!important}`（sidebarpart.css:6-9）；标题区背景 `--vscode-sideBarTitle-background`、h2 大写（:19-25）。**节头**：`DEFAULT_PANE_HEADER_SIZE=22`（paneview.ts:40）↔CSS `--pane-header-size:22px`（paneview.css:10，注释「KEEP IN SYNC WITH paneview.ts」）；`.pane-header{height/line-height:22px;font-size:11px;font-weight:bold}`、标题大写（paneview.css:25-43）；节头动作 `.actions{margin-left:auto;margin-right:8px}`、action-item margin-right 4px（:64-84）；`minimumBodySize` 默认 120（paneview.ts:133-161）。
**(c)**：**折叠**：`setExpanded()` 切 `.expanded` 类+换箭头图标+`onDidChangeExpansionState` 事件（viewPane.ts:437-444）；最小尺寸=headerSize+(展开? minimumBodySize:0)。节头动作默认 `display:none`，仅 hover/focus-within/.focused/.actions-always-visible 显示（paneview.css:64-84）。动画：`.monaco-pane-view.animated .split-view-view{transition-duration:0.15s;ease-out}`（:121-136）。视图切换 CompositeBar 顶置于 `.title`，激活项上边线 `--vscode-activityBarTop-activeBorder`（sidebarpart.css:90-100）。
**(d)**：SIDE_BAR_BACKGROUND/FOREGROUND/BORDER/TITLE_BACKGROUND/TITLE_FOREGROUND/TITLE_BORDER/DRAG_AND_DROP_BACKGROUND/SECTION_HEADER_FOREGROUND/SECTION_HEADER_BACKGROUND/SECTION_HEADER_BORDER/ACTIVE_LONGER_BORDER（sidebarPart.ts:16，theme.ts:625-671）。

### 六、Editor Tabs

**(a)**：`EditorTabsControl`（editorTabsControl.ts:99）→`MultiEditorTabsControl` 渲染 `.tabs-and-actions-container > (.monaco-scrollable-element > .tabs-container > .tab*) + .editor-actions`。
**(b)**：**高度** `EDITOR_TAB_HEIGHT={normal:35, compact:22, modernUI:32(24tab+8padding), modernUICompact:28, connected:28, connectedCompact:24}`（editorTabsControl.ts:105-115），写为 CSS 变量 `--editor-group-tab-height`（:636-638）；tab `height:var(--editor-group-tab-height);padding-left:10px`（multieditortabscontrol.css:115-124）；**宽度**：sizing-fit 定宽 120px（:211-215）、sizing-shrink min 80px（:234-239）、fixed 50-160px（:217-221）、sticky-compact 38px、sticky-shrink 80px（:257-275）；tab-actions 区 28px（:448-456）、close codicon 16px（:493-499）；editor-actions 容器 `padding:0 8px 0 4px`（:552-557）。
**(c)**：**脏点**：`.tab.dirty .tab-actions .action-label:not(:hover)::before` 用 `circle-filled` 字形（:508-513）；关闭钮 opacity 0→0.5（active/hover/dirty/sticky）→1（活动组，:480-487,515-525）；激活 tab `box-shadow:inset var(--vscode-shadow-active-tab)`、非激活 hover `var(--vscode-shadow-sm)`（:184-190）；顶/底边线容器 1px（激活）/2px（脏），z-index 6/10（:324-363）；拖拽 `.drop-target-left/right` 2px 竖线、色 `--vscode-tab-dragAndDropBorder`、z-index 11（:597-615）。**z-index 全表**（:6-40）：overlay 12>滚动条 11>活动底边 10>tabs 边框 9>sticky 8>活动顶边 6>组边框 5>tab 0。
**(d)**：TAB_ACTIVE_BACKGROUND/FOREGROUND/BORDER/TOP_BORDER、TAB_INACTIVE_*、TAB_UNFOCUSED_*、TAB_HOVER_*、TAB_ACTIVE/INACTIVE_MODIFIED_BORDER、TAB_DRAG_AND_DROP_BORDER、TAB_SELECTED_*、TAB_LAST_PINNED_BORDER、EDITOR_GROUP_EMPTY_BACKGROUND/FOCUSED_EMPTY_BORDER/HEADER_TABS_BACKGROUND/HEADER_TABS_BORDER/HEADER_NO_TABS_BACKGROUND/HEADER_BORDER/BORDER、EDITOR_DRAG_AND_DROP_BACKGROUND（theme.ts:32-247）。

### 七、基底 style.css + part.css

**(b)**：`.monaco-workbench{font-size:13px;line-height:1.4em}`（style.css:48-49）、body `font-size:11px`（:43）；阴影变量 `--vscode-shadow-md:0 0 6px rgba(0,0,0,.08)`、`--vscode-shadow-active-tab:0 8px 12px rgba(0,0,0,.02)`（:58-62）；`.part{box-sizing:border-box;overflow:hidden}`（part.css:6-9）；`.part>.title{height:35px;padding:0 8px}`、title-label `line-height:35px;padding-left:12px`、h2 `font-size:11px;font-weight:normal`（part.css:30-62）。
**(c)**：全局焦点规则 `outline:1px solid var(--vscode-focusBorder);outline-offset:-1px`（style.css:268-284）；custom titlebar 内 `counter-zoom` 抵消整体 zoom（titlebarpart.css:33-35）。

### 复刻要点速记

1. 外层纵向 [titlebar+banner / 中段 / statusbar]，中段横向 [activityBar, sideBar, editor(+panel), auxBar]，用 CSS Grid+min/max 约束复刻 SerializableGrid，勿依赖文档流。
2. 六 part 统一「注册表+ISerializableView」模式：min/max 尺寸上抛→布局重算，而非浏览器自适应。
3. 高度速查：titlebar 35/30、statusbar 22、part 头 35、pane 节头 22、tab 35（compact 22/modernUI 32）、activitybar 宽 48、sidebar min 170/默认 300。
4. 持久化三级（WORKSPACE 可见性/PROFILE 尺寸/MACHINE 杂项），全部走存储服务。

---

## 二、文件系统架构（platform/files）

约定：`files.ts`＝`src/vs/platform/files/common/files.ts`，`fsvc`＝`common/fileService.ts`，`disk`＝`node/diskFileSystemProvider.ts`，`adisk`＝`common/diskFileSystemProvider.ts`，`w`＝`common/watcher.ts`，`pw`＝`node/watcher/parcel/parcelWatcher.ts`。

### (a) IFileService 接口面全清单（files.ts:28-270）

**注册/路由类**
- `onDidChangeFileSystemProviderRegistrations: Event<IFileSystemProviderRegistrationEvent>`（:35）— provider 增删事件
- `onDidChangeFileSystemProviderCapabilities: Event<...CapabilitiesChangeEvent>`（:40）— provider 能力变更事件
- `onWillActivateFileSystemProvider: Event<...ActivationEvent>`（:46）— provider 激活前事件，监听者可 `join(promise)` 参与激活
- `registerProvider(scheme, provider): IDisposable`（:51）— 按 scheme 注册（同 scheme 重复注册抛错，fsvc:53-55）
- `getProvider(scheme): IFileSystemProvider|undefined`（:56）
- `activateProvider(scheme): Promise<void>`（:61）— 触发激活事件并 join 所有参与者（fsvc:94-113）
- `canHandleResource(resource): Promise<boolean>`（:69）— 先激活再查有无 provider（fsvc:115-121）
- `hasProvider(resource): boolean`（:79）— 同步查（fsvc:123-125）
- `hasCapability(resource, capability): boolean`（:84）
- `listCapabilities(): Iterable<{scheme, capabilities}>`（:89）

**stat/resolve 类**
- `resolve(resource, options?): Promise<IFileStat>`（:118-119）
- `resolveAll(toResolve[]): Promise<IFileStatResult[]>`（:127-128）— 并行 resolve，单项失败不整体失败
- `stat(resource): Promise<IFileStatWithPartialMetadata>`（:134）— 不解析 children
- `realpath(resource): Promise<URI|undefined>`（:142）
- `exists(resource): Promise<boolean>`（:147）

**读/写类**
- `onDidFilesChange: Event<FileChangesEvent>`（:95）— 全局文件变更事件（仅未关联事件）
- `onDidRunOperation: Event<FileOperationEvent>`（:100）— 操作成功后事件
- `readFile(resource, options?, token?): Promise<IFileContent>`（:152）— 非缓冲读，value 为 VSBuffer
- `readFileStream(resource, options?, token?): Promise<IFileStreamContent>`（:157）— 流式读
- `writeFile(resource, bufferOrReadableOrStream, options?): Promise<IFileStatWithMetadata>`（:165）— 发 `FileOperation.WRITE`
- `createFile(resource, buffer?, options?): Promise<IFileStatWithMetadata>`（:211）— 发 CREATE
- `createFolder(resource): Promise<IFileStatWithMetadata>`（:225）— 发 CREATE
- `move(source, target, overwrite?)`（:174）— 发 MOVE；`canMove`（:180）只校验不落盘
- `copy(source, target, overwrite?)`（:188）— 发 COPY；`canCopy`（:194）
- `cloneFile(source, target): Promise<void>`（:201）— 原子克隆（reflink 类）
- `del(resource, options?): Promise<void>`（:234）— 发 DELETE；`canDelete`（:240）
- `canCreateFile(resource, options?)`（:217）

**watch 类**
- `onDidWatchError: Event<Error>`（:245）
- `createWatcher(resource, options&{recursive:false}): IFileSystemWatcher`（:255）— 相关联 watcher（correlated），事件只回自己的 `onDidChange`
- `watch(resource, options?): IDisposable`（:264）— 非关联 watcher，事件进全局 `onDidFilesChange`
- `dispose()`（:269）

### (b) IFileSystemProvider 接口面＋capabilities 位表

**接口成员**（files.ts:678-706）：必选 `capabilities`、`onDidChangeCapabilities`、`onDidChangeFile: Event<readonly IFileChange[]>`；方法 `watch(resource, opts): IDisposable`、`stat(resource): Promise<IStat>`、`mkdir`、`readdir: Promise<[string,FileType][]>`、`delete(resource, opts)`、`rename(from, to, opts)`；可选方法按能力：`copy?`、`readFile?`、`writeFile?`、`readFileStream?`、`open?/close?/read?/write?`（fd 式低层 IO）、`cloneFile?`。`IStat`（:498-524）= `{type: FileType, mtime, ctime, size, permissions?}`。

**capabilities 位表**（files.ts:598-676）：

| 位 | 含义 |
|---|---|
| `None = 0` | 无能力 |
| `FileReadWrite = 1<<1` | 支持非缓冲 read/write（readFile/writeFile） |
| `FileOpenReadWriteClose = 1<<2` | 支持 open/read/write/close 低层句柄操作 |
| `FileFolderCopy = 1<<3` | 支持 copy |
| `FileReadStream = 1<<4` | 支持流式读 readFileStream |
| `PathCaseSensitive = 1<<10` | 路径大小写敏感 |
| `Readonly = 1<<11` | 整个 provider 只读 |
| `Trash = 1<<12` | 支持删入回收站 |
| `FileWriteUnlock = 1<<13` | 支持写前解锁 |
| `FileAtomicRead = 1<<14` | 原子读（蕴含 FileReadWrite） |
| `FileAtomicWrite = 1<<15` | 原子写（蕴含 FileReadWrite） |
| `FileAtomicDelete = 1<<16` | 原子删 |
| `FileClone = 1<<17` | 原子克隆文件 |
| `FileRealpath = 1<<18` | 支持解析真实路径 |
| `FileAppend = 1<<19` | 支持追加写 |

**helper 类型守卫**（files.ts:708-811）：`hasReadWriteCapability` 等——全部 `!!(provider.capabilities & 位)`。`FileType`（:449-474）：`Unknown=0, File=1, Directory=2, SymbolicLink=64`（可组合）。`FilePermission`（:476-496）：`Readonly=1, Locked=2, Executable=4`。

### (c) resolve() 组装 IFileStat 树的完整数据流

入口 `resolve`（fsvc:190-205）→ `doResolveFile`（fsvc:207-244）：
1. `withProvider(resource)`（fsvc:137-157）：断言绝对路径（否则 `FILE_INVALID_PATH`）→ `activateProvider(scheme)` → 从 `provider` Map 取出，无则抛 ENOPRO。
2. `provider.stat(resource)` 拿根 `IStat`（fsvc:217）。
3. 构建 `TernarySearchTree` trie（fsvc:219-230）：放入根 resource + `resolveTo` 列表——`resolveTo` 语义＝「持续解析目录 children 直到遇到这些目标 URI」（files.ts:1423-1426）。
4. 递归判定 `recurse(stat, siblings)`（fsvc:221-243）：trie 命中→ true；`resolveSingleChildDescendants` 且是目录且 `siblings === 1` → true（单子目录自动下钻，files.ts:1429-1431）。
5. `toFileStat`（fsvc:246-297）把 `IStat` 转成 `IFileStat`：`isFile/isDirectory/isSymbolicLink` 由 type 位运算；`readonly` 合并 `FilePermission.Readonly` 与 provider 的 `Readonly` capability（fsvc:261）；`etag = mtime.toString(29)+size.toString(31)`（files.ts:1568-1576）。若是目录且 recurse 为 true → `provider.readdir(resource)`，对每个 `[name, type]`：`resolveMetadata` 为 true 时再 `provider.stat(child)`，否则直接用 readdir 给的 type（fsvc:275）；子项解析失败记 trace 返回 null 并 `coalesce` 剔除（fsvc:278-286）；readdir 整体失败则 `children = []` 容错（fsvc:287-291）。
6. `stat()` 变体（fsvc:315-321）：`toFileStat(..., resolveMetadata: true, recurse: () => false)`——永不展开 children。`resolveAll`（fsvc:299-313）逐项并行调 `doResolveFile`，失败返回 `{stat: undefined, success: false}`。

### (d) watch 全链

**consumer → service**：`fileService.watch(resource, options)`（fsvc:1176-1219）：`hash([comparisonKey(resource), options])` 在 `activeWatchers` Map 去重，相同请求只调一次 `provider.watch`，引用计数 +1，dispose 时 count-- 到 0 才真正销毁。`createWatcher`（fsvc:1164-1172）自动分配递增 `correlationId` 后走同一 `watch`，只把 `e.correlates(correlationId)` 的事件扇回自己的 `onDidChange`（fsvc:1201-1216）。

**service → provider**：`AbstractDiskFileSystemProvider.watch`（adisk:58-64）：`recursive` → `watchUniversal`（全量请求列表重放式同步而非增量，经 `ThrottledDelayer` 批量，adisk:66-128）。client 基类 `AbstractWatcherClient`（w:182-301）：错误时最多重启 5 次，EMFILE/ENOSPC 不可恢复不重启（w:254-262）。

**watcher 协议类型**（w:14-180）：`IWatchRequest = {path, recursive, excludes, includes?, correlationId?, filter?}`；`IWatcher`：`onDidChangeFile: Event<IFileChange[]>`、`watch(requests)` 全量重设、`stop`。

**事件形状**：`IFileChange = {type: FileChangeType(UPDATED=0/ADDED=1/DELETED=2, files.ts:977-981), resource: URI, cId?: number}`（files.ts:986-1005）。

**parcel 递归 watcher**（pw）：请求去重合并（`removeDuplicateRequests`，pw:663-754——父路径已覆盖的子请求剔除）；事件映射 parcel `create/update/delete` → `ADDED/UPDATED/DELETED`（pw:143-149,435）；NFC/盘符路径归一（pw:518-539）；`RunOnceWorker` 75ms 聚合（pw:177）；`EventCoalescer` 合并（CREATE 后 DELETE 抵消、DELETE 后 CREATE 合并为 UPDATED；父目录已删则丢弃子 DELETE，w:378-470）；`ThrottledWorker` 500 条/批、200ms 节流、30000 上限扇出（pw:181-188）。

**回扇**：provider 的 `onDidChangeFile` 注册时被转发（fsvc:66-76）→ `FileChangesEvent`；关联事件不进全局通道（fsvc:1152-1155）。写操作成功 → `onDidRunOperation.fire(FileOperationEvent(CREATE/DELETE/MOVE/COPY/WRITE))`。

### (e) FileOperationResult 错误码分类表

`FileOperationResult`（files.ts:1485-1497）：`FILE_IS_DIRECTORY, FILE_NOT_FOUND, FILE_NOT_MODIFIED_SINCE, FILE_MODIFIED_SINCE, FILE_MOVE_CONFLICT, FILE_WRITE_LOCKED, FILE_PERMISSION_DENIED, FILE_TOO_LARGE, FILE_INVALID_PATH, FILE_NOT_DIRECTORY, FILE_OTHER_ERROR`。

映射链：provider 层抛 `FileSystemProviderError`（`FileSystemProviderErrorCode`，files.ts:813-824）→ `toFileOperationResult`（files.ts:896-922）：FileNotFound→FILE_NOT_FOUND、FileExists→**FILE_MOVE_CONFLICT** 等。Node 层错误映射（disk:898-951）：`ENOENT→FileNotFound, EISDIR→FileIsADirectory, ENOTDIR→FileNotADirectory, EEXIST→FileExists, EPERM/EACCES→NoPermissions`，其余 Unknown。

### (f) 数据流总图（文字版）

```
UI/编辑器/扩展
  │ fileService.resolve(uri, {resolveMetadata, resolveTo, resolveSingleChildDescendants})
  ▼
FileService (fsvc:26)  ── provider = Map<scheme, IFileSystemProvider> (fsvc:50)
  │ withProvider: activateProvider(scheme) → provider.get(scheme)  (fsvc:137-157)
  ▼
IFileSystemProvider（按 URI.scheme 路由；'file' → DiskFileSystemProvider, disk:28）
  │ stat() → IStat{type/mtime/ctime/size/permissions}  (disk:84-110)
  │ readdir() → [name, FileType]，symlink 子项再 stat 解目标类型  (disk:130-154)
  │ readFile: atomic 锁 → open('r') → fs.read → close  (disk:220-245)
  │ writeFile(atomic): 写 temp → rename 覆盖  (disk:264-325)
  ▼
返回 IFileStat 树（toFileStat 递归，fsvc:246-297）

watch 链（旁路）：
consumer.watch(uri, opts) → fsvc 去重(hash) → provider.watch
  → adisk: recursive? UniversalWatcherClient : NodeJSWatcherClient（全量请求批量重放）
  → parcelWatcher（请求去重/合并 → 递归订阅 → 事件映射 → 路径归一 → 75ms 聚合
     → coalesceEvents 合并 → ThrottledWorker 节流）
  → provider.onDidChangeFile → fsvc:66-76 FileChangesEvent
     ├─ internalOnDidFilesChange（全量，correlationId 定向订阅）
     └─ onDidFilesChange（仅无 correlation 事件）
写操作成功 → onDidRunOperation（CREATE/DELETE/MOVE/COPY/WRITE）
```

---

## 三、资源管理器全链（explorer）

**版本注记**：本快照（main@0d958c4）中 `fetchChildrenMemo`/`refreshCancellation`/`shouldRefreshItem` 已不存在（grep 0 命中），下述为实读实现。

### (a) ExplorerItem 模型全解

`ExplorerItem`（explorerModel.ts:89）是树节点，**与 URI 一一对应但持有远多于 URI 的状态**：

- **构造参数**（:97-112）：`resource: URI`（唯一标识，`getId()=root.uri+'::'+uri`，:192-200）、`_parent`、`_isDirectory`、`_isSymbolicLink`、`_readonly`、`_locked`、`_name`、`_mtime`、`_unknown`。
- **懒加载协议**：`children` 是 `@memoize` 的空 `Map<string,ExplorerItem>`（:181-183），key 为平台感知名（大小写不敏感盘 `toLowerCase()`，:415-417）。**未展开的目录不 fetch**；展开时 `fetchChildren(sortOrder)`（:312-379）：若 `!_isDirectoryResolved` 则 `fileService.resolve(resource,{resolveSingleChildDescendants:true,resolveMetadata:sortOrder==='modified'})`，结果经 `ExplorerItem.create`（递归建树，:210-233）+ `mergeLocalWithDisk`（磁盘态合并进本地态，:240-296）写回自身，置 `_isDirectoryResolved=true`。
- **isDirectoryResolved**：目录「是否已从磁盘解析过」标记——一切增量刷新的守门人。`forgetChildren()` 清 children+复位标记（:408-413）——全量刷新的原子操作。
- **错误态**：`public error: Error | undefined`（:91）。fetch 抛错记录并 rethrow（:330-333）；DataSource 捕获后根目录错误→占位 item（explorerViewer.ts:141-158）。
- **嵌套**：`nestedParent/nestedChildren`（:94-95），`ExplorerFileNestingTrie` 分组（:381-398）。
- **其它**：`move/rename` 递归重算子孙 URI（:422-456）；`find(resource)` 按路径逐段查 Map（:462-502）。`ExplorerModel`（:26）持有 roots＋`findClosest`（:71-81）。`NewExplorerItem`（:521）是新建文件临时占位。

### (b) 树装配链

`explorerViewlet.ts:258-274` 注册 ViewContainer（Sidebar，`Ctrl+Shift+E`）。`registerViews()`（:63-105）注册三个视图描述符：**OPEN EDITORS**（order 0，hideByDefault）、**FILES**（`SyncDescriptor(ExplorerView)`，order 1）或 **EMPTY VIEW**。

`ExplorerView.renderBody→createTree`（explorerView.ts:502-658）组装 **`WorkbenchCompressibleAsyncDataTree<ExplorerItem|ExplorerItem[], ExplorerItem, FuzzyScore>`**（:528-579），五大件：

- **ExplorerDelegate**（explorerViewer.ts:75-86）：固定行高 `ITEM_HEIGHT=22`（CSS `.explorer-item{height:22px;line-height:22px}`，explorerviewlet.css:17-21）。
- **ExplorerDataSource**（:89-167）：`hasChildren = Array.isArray(el) || el.hasChildren(filter)`（:112-115）；`getChildren`：否则调 `fetchChildren`，promise 挂 `ProgressLocation.Explorer`（:160-165）。
- **FilesRenderer**（:822-1145）：`renderElement`：有 `editableData` → `InlineEditInputBox`（F2 循环切换选区，:1057-1093）；否则 renderStat（icon/装饰/模糊高亮/嵌套对齐，:988-1025）。
- **FileDragAndDrop** 见 (d)。
- 其它 option：`identityProvider`、`filter:FilesFilter`（files.exclude 三叉树，:1156-1365）、`sorter:FileSorter`（type/filesFirst/foldersNestsFiles/mixed/modified 六种，:1368-1497）、`findProvider:ExplorerFindProvider`（:276-631）。
- 树的 Input：`doSetTreeInput`（explorerView.ts:840-907）——单 folder input=roots[0]，多根 input=roots 数组；展开/折叠持久化 storage key `workbench.explorer.treeViewState`（:180,856-864,1064-1074）。

### (c) Refresh 全流程

- **触发源**：① 手动刷新钮→`explorerService.refresh()`；② 配置变化（:640-673）；③ **watch 事件**：`fileService.onDidFilesChange` 推入 `fileChangeEvents`，`RunOnceScheduler` **500ms 防抖**（explorerService.ts:50,116-169）；调度：DELETED→`doesFileEventAffect` 递归查已解析子树；ADDED→`model.findClosest(dirname(resource))`，**父已解析且模型不知道该新增项才刷新**（:135-152）；④ 窗口重获焦点补偿刷新（:190-198）。
- **explorerService.refresh**（:406-423）：无取消令牌——直接 `roots.forEach(r=>r.forgetChildren())` → `view.refresh(true)`。串行化在 view 侧：`setTreeInput` 走 `setTreeInputSequencer`（explorerView.ts:206,836-838）。
- **原子操作不走全刷**：`fileService.onDidRunOperation`（explorerService.ts:501-616）：CREATE→`addChild`+刷新父；MOVE→区分 rename/move（源父/目标父分别刷新）；DELETE→`removeChild`+刷新父。定位全靠 `model.findAll/findClosest`。
- **watcher 建立**：`WorkspaceWatcher`（workspaceWatcher.ts:20-212）对每个 workspace folder 调 `fileService.watch(folder.uri,{recursive:true,excludes})`；ENOSPC 弹通知（:73-131）。

### (d) 拖放（FileDragAndDrop，explorerViewer.ts:1499-1997）

- **copy/move 判据**：**纯修饰键，无同盘/跨盘检测**——`isCopy = (ctrlKey && !isMacintosh) || (altKey && isMacintosh)`（:1570）。
- **三类源**（`handleDragOver`，:1569-1677）：native 外源必须含 FILES 类型；树内拖：拖到自身/移动到同父/父拖进子孙→拒绝；readonly 拒绝。
- **drop**（:1711-1762）：`handleExplorerDrop`：确认（`explorer.confirmDragAndDrop`）→ copy 复用粘贴的 `findValidPasteFileTarget`+增量命名；move 冲突时收集已存在项弹确认后 overwrite 重试。**全部经 `explorerService.applyBulkEdit`→bulkEditService**（可撤销，:259-289）。

### (e) 命令清单（谁调哪个 service）

| 命令 | 键 | handler 落点 |
|---|---|---|
| `explorer.newFile/newFolder` | — | `NewExplorerItem` 占位→inline 输入→`applyBulkEdit([ResourceFileEdit(undefined,newUri,{folder})])`（fileActions.ts:901-995） |
| `renameFile` | F2 | `setEditable`→`ResourceFileEdit(old,new)`（fileActions.ts:997-1034） |
| `moveFileToTrash`/`deleteFile` | Delete/Shift+Delete | 确认链→`applyBulkEdit(ResourceFileEdit(...,{recursive,skipTrashBin}))`（fileActions.ts:87-253） |
| `filesExplorer.cut/copy/paste` | Ctrl+X/C/V | cut/copy 写 clipboardService（cut 态行加 `.cut` 半透明）；paste=`findValidPasteFileTarget`+`incrementFileName` 增量命名（fileActions.ts:321-472,1122-1299） |
| `copyFilePath`/`copyRelativeFilePath` | Shift+Alt+C / Ctrl+K Ctrl+Shift+C | labelService→clipboardService（fileCommands.ts:233-301） |
| `explorer.openToSide` | Ctrl+Enter | `openEditors(..., SIDE_GROUP)`（fileCommands.ts:84-120） |
| selectForCompare/compareSelected | — | diff（fileCommands.ts:189-231） |
| `addRootFolder`/`removeRootFolder` | — | workspaceEditingService（fileCommands.ts:600-619） |

键盘补充：Enter=打开、空区双击=新建文件（explorerView.ts:645-652）、粘贴事件劫持→paste（:401-408）。**View 标题按钮**：newFile/newFolder/refresh/collapse（:1106-1207）。

### (f) 打开链

树上选中→`tree.onDidOpen`（explorerView.ts:600-622）：目录点击只折叠不响应；文件→`editorService.openEditor({resource, options:{preserveFocus, pinned, source:USER}}, sideBySide?SIDE_GROUP:ACTIVE_GROUP)`。**explorer 不自己决定编辑器类型**，editorResolverService 按 resource 分流。反向链：activeEditor 变化→`explorerService.select(activeFile, reveal)`（受 `explorer.autoReveal` 控制）→ findClosest 缺失则 `resolveTo` 补解析再 reveal。

### 给 Tauri 重造的核心启示

① 节点=URI+懒解析标记（`isDirectoryResolved` 是一切增量刷新的守门人）；② 全刷三步 `forgetChildren→updateChildren→autoReveal`，增量一律「先改模型再 `updateChildren(受影响父)`」；③ watch 事件 500ms 防抖＋「父已解析才关心 ADD」判定；④ 所有文件操作收敛 bulkEdit 通道，顺带获得 undo；⑤ copy/move 只看修饰键。

---

## 四、抄表——我方现状 vs 上游正本：偏差清单与开刀次序

我方现状（R364 后）：IdeShell 六区 grid（35px titlebar/48px activitybar/sidebar clamp 180–480 默认 240/dockview 编辑区/22px statusbar，双主题 ide.css 令牌）；侧栏＝react-arborist 两节**平铺假树**（源码/文档清单＝纯字符串数组）；数据链＝三条平铺 Tauri command（listSources/listDocs/readSource）＋轮询 reload；Monaco 已上（R364）。

### 偏差清单

| # | 上游正本实值 | 我方现状 | 判定 |
|---|---|---|---|
| 1 | sidebar 默认 300/min 170（layout.ts:2879；sidebarPart.ts:48） | 默认 240/clamp 180–480 | CSS 校准刀 |
| 2 | pane 节头 22px/11px bold/大写（paneview.css:25-43；paneview.ts:40） | 侧栏节头非此值 | CSS 校准刀 |
| 3 | tab 高 35/padding-left 10px/fit 定宽 120/min 80（editorTabsControl.ts:105-115；multieditortabscontrol.css:115-124,211-239） | dockview-theme-vs 自带 | 覆写校准 |
| 4 | statusbar：优先级模型/tabular-nums/12px/首末贴角 | 静态左右分区 | 可后置 |
| 5 | 文件树＝URI 节点＋isDirectoryResolved 懒解析守门＋forgetChildren 全刷协议＋findClosest 定位 | 平铺字符串数组假树 | **重造（大头）** |
| 6 | IFileService：scheme→provider Map＋capabilities 位＋resolve 三选项＋错误码三层规范化 | 三平铺命令无抽象 | **重造（大头）** |
| 7 | watch：递归去重合并＋IFileChange{ADDED/UPDATED/DELETED}＋500ms 防抖＋findClosest 定位进树 | 轮询 reload | **重造（大头）** |
| 8 | 文件操作收敛 bulkEdit＋undo（applyBulkEdit） | 无写操作面 | 后置（只读壳先行） |
| 9 | copy/move 只看修饰键（Win: Ctrl＝copy） | 无拖放 | 后置 |
| 10 | badge/激活指示 2px 竖线/z-index 全表/脏点机制（activityaction.css:79-88；multieditortabscontrol.css:6-40,508-513） | 已有部分等价物 | 对照微调 |

### 开刀次序（拟，等裁决）

1. **fileService 抽象层**：TS 侧 IFileService/IFileSystemProvider/capabilities 位/IFileStat/IFileChange/错误码三层照 §二(a)(b)(c)(e) 立；Tauri provider 落 `stat/readdir/readFile`＋capabilities（Readonly＋FileReadWrite）；resolve() 三选项（resolveMetadata/resolveTo/resolveSingleChildDescendants）；listSources/listDocs 退役走 provider。Rust command 面新只读三件（⛔ 碰 RPC 名册须同步名册与 tauriMirror 尺）。
2. **explorer 层级树**：照 §三(a)(b) 立 ExplorerItem 懒模型（URI 节点/isDirectoryResolved/forgetChildren/findClosest）退役平铺假树；react-arborist 喂真层级＋懒 getChildren；节头 22px 校准；打开链照 (f)（目录点击只折叠）。
3. **watch 事件链**：Rust 递归 watch→Tauri event→TS 侧 IFileChange 映射→500ms 防抖→findClosest→只 updateChildren(受影响父)；「父已解析才关心 ADD」判定；轮询 reload 降级兜底。
4. **CSS 校准刀**：sidebar 默认 300/min 170、pane 节头 22/11px bold、tab 35/padding 10/fit 120/min 80、statusbar tabular-nums＋优先级模型。
5. 每刀死标准照旧：vitest 基线（随尺增）/cargo/build/ext:check/api:doc/探针/双主题截图；⛔ 动 RPC 名册必须名册＋tauriMirror 尺随行。

---

*研读正本由三路并行解剖汇编；三报告均「只报实读」且带 文件:行 出处。上游行号锚定 main@0d958c41dd9dbfb1da6cff3469d5990b46fa2212——重拉后行号漂移属正常，以选择器/标识符名为准。*
