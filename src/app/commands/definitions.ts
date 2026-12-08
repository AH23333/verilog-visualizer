/**
 * 批次 A1／A2：桌面壳命令名册（唯一真源——palette 清单、TitleBar 两级菜单、全局键位三处消费都从这张表派生）。
 *
 * 为什么是表而不是散数组：R422 之前「展示键位」（IdeShell 17 条数组的 keybinding 字段）与
 * 「真拦截」（手写 if 链）是两套真相，加一条命令要改三处。这里一条声明带齐 id/标题/类别/键位/
 * when/作用域/菜单位置/run，展示与执行共用同一颗——键位从「写着好看」变「真按得动」。
 *
 * ⚠ title/category 是惰性 thunk（投影时 t() 翻译，语言档切完即换）；thunk 里的 t('字面量')
 *   同时喂 i18n 完备性闸的字面量扫描——⛔ 改成存变量再过 t()（闸扫不到＝孤儿键红闸）。
 * ⚠ run 只经 ctx 摸壳态（本文件⛔ import desktop/ideBus 运行时——注册表住纯层，node 单测直跑）。
 * ⚠ editor.save＝scope:'local'：真拦截住 SourcePanel 自己的 window keydown（closeGuard 的
 *   合成 Ctrl+S 派发依赖那颗监听）——这里登记键位只为冲突账与「局部作用域」在册，全局处理器⛔ 碰它。
 */
import { t } from '../../i18n';
import type { CommandDef } from './registry';

/** 名册（注册序＝palette 分组首现序；菜单序走 menu.order）。 */
export const IDE_COMMANDS: CommandDef[] = [
  // ── 工程 ──
  // R666b（D3・IDE 基线）：新窗口入册——VS Code File>New Window 同位同键（Mod+Shift+N 原属空位；
  // ⛔ 复用 Mod+N＝那是 explorer.newFile）。净态语义住 Rust 腿（VV_STARTUP_BLANK・⛔ 恢复上次工程）。
  {
    id: 'window.new',
    title: () => t('新建窗口'),
    category: () => t('工程'),
    keybinding: { base: 'Mod+Shift+N' },
    menu: { group: 'file', order: 5 },
    run: (ctx) => ctx.newWindow?.(),
  },
  {
    id: 'project.open',
    title: () => t('打开工程文件夹…'),
    category: () => t('工程'),
    menu: { group: 'file', order: 10 },
    run: (ctx) => ctx.openProject(),
  },
  // R666b（D2・IDE 基线）：初始化工程入册——「建空目录→打开→初始化」第一公民流的命令面
  //（此前 initProject 只藏 Home 按钮・palette/菜单不可达）。执行臂＝Home 同一颗 RPC 主人
  //（⛔ 第二套初始化流程）；无工程时 when 滤掉（同 explorer.newFile 判据——没根初始化个寂寞）。
  {
    id: 'project.init',
    title: () => t('初始化 .vv 工程骨架…'),
    category: () => t('工程'),
    when: (ctx) => !!ctx.projectRoot,
    whenKey: 'projectRoot',
    menu: { group: 'file', order: 12 },
    run: (ctx) => ctx.initProject?.(),
  },
  {
    id: 'project.reopen',
    title: () => t('在新窗口打开当前工程'),
    category: () => t('工程'),
    when: (ctx) => !!ctx.projectRoot,
    whenKey: 'projectRoot',
    menu: { group: 'file', order: 20 },
    run: (ctx) => ctx.reopenProject(),
  },
  // ── B45：打开最近的工程…（VS Code File: Open Recent 的最小面——快选最近清单＋openProjectWindow
  //    同一颗开窗决策；⛔ 键位〔VS Code Ctrl+R 但那是 editors 域的最近，工程最近无默认键〕）──
  {
    id: 'project.openRecent',
    title: () => t('打开最近的工程…'),
    category: () => t('工程'),
    menu: { group: 'file', order: 25 },
    run: (ctx) => ctx.openRecent(),
  },
  {
    id: 'doc.new',
    title: () => t('新建电路文档'),
    category: () => t('工程'),
    run: (ctx) => ctx.newDoc(),
  },
  // ── R466（用户验收③）：文件(F) 补「新建文件／新建文件夹」——VS Code File 菜单同位（Open Recent
  //    之后）。执行臂＝explorer 信封递 UnifiedTree，树内 ExplorerOps openNamePrompt **同一颗主人**
  //    （⛔ 第二套新建流程）；无工程时 when 滤掉（菜单不摆点不动的死项）。
  //    V2-2（zcode-found 13 号档·2026-11-20）：Mod+N 落地——VS Code 原键「New Untitled File」是
  //    **单段键**非 chord 族（旧注释误判在册更正）；Chord 族（Ctrl+K ×*）仍缺席在册。──
  {
    id: 'explorer.newFile',
    title: () => t('新建文件'),
    category: () => t('工程'),
    keybinding: { base: 'Mod+N' },
    when: (ctx) => !!ctx.projectRoot,
    whenKey: 'projectRoot',
    menu: { group: 'file', order: 26 },
    run: (ctx) => ctx.explorerNewFile?.(),
  },
  {
    id: 'explorer.newFolder',
    title: () => t('新建文件夹'),
    category: () => t('工程'),
    when: (ctx) => !!ctx.projectRoot,
    whenKey: 'projectRoot',
    menu: { group: 'file', order: 27 },
    run: (ctx) => ctx.explorerNewFolder?.(),
  },
  // ── 视图（toggle 三颗带勾态；键位全真绑）──
  {
    id: 'view.explorer',
    title: () => t('切换资源管理器'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+B' },
    isChecked: (ctx) => ctx.sideOpen,
    menu: { group: 'view', order: 10 },
    run: (ctx) => ctx.toggleSide(),
  },
  // ── 批次 C1：全局搜索（view.search＝菜单/面板的切档路；search.focus＝Ctrl+Shift+F 开＋聚焦）──
  {
    id: 'view.search',
    title: () => t('切换搜索视图'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.sideOpen && ctx.sideView === 'search',
    menu: { group: 'view', order: 12 },
    run: (ctx) => ctx.toggleSearchView(),
  },
  // R455／报障单⑤：编译源码／沙盒文档／大纲三视图直达（与活动栏三钮同颗；菜单同位）。
  {
    id: 'workbench.showSourceView',
    title: () => t('显示编译源码视图'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.sideOpen && ctx.sideView === 'src',
    menu: { group: 'view', order: 13 },
    run: (ctx) => ctx['workbench.showSourceView'](),
  },
  {
    id: 'workbench.showSandboxView',
    title: () => t('显示沙盒文档视图'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.sideOpen && ctx.sideView === 'doc',
    menu: { group: 'view', order: 14 },
    run: (ctx) => ctx['workbench.showSandboxView'](),
  },
  {
    id: 'workbench.showOutlineView',
    title: () => t('显示大纲视图'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.sideOpen && ctx.sideView === 'outline',
    menu: { group: 'view', order: 15 },
    run: (ctx) => ctx['workbench.showOutlineView'](),
  },
  {
    id: 'search.focus',
    title: () => t('在文件中查找'),
    category: () => t('搜索'),
    keybinding: { base: 'Mod+Shift+F' },
    // R667c(c25)：VS Code 编辑(Edit) 根**倒数第二颗**是「在文件中查找」——本颗 Ctrl+Shift+F 在册却无门
    // （键位党可打、鼠标党摸不到）。edit32＝替换(31)之后、收尾线前；⛔ 挂 go 根（go 是导航不是搜索）。
    menu: { group: 'edit', order: 32 },
    run: (ctx) => ctx.openSearchView(),
  },
  // ── B25：转到工程符号（VS Code Ctrl+T 同款——跨文件模块索引；global 作用域：Monaco 不绑这颗键）──
  {
    id: 'workbench.gotoSymbolInWorkspace',
    title: () => t('转到工程符号…'),
    category: () => t('搜索'),
    keybinding: { base: 'Mod+T' },
    menu: { group: 'go', order: 21 },
    run: (ctx) => ctx.gotoSymbolInWorkspace(),
  },
  {
    id: 'view.aux',
    title: () => t('切换 AI 面板'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.auxOpen,
    menu: { group: 'view', order: 20 },
    run: (ctx) => ctx.toggleAux(),
  },
  // ── ⑪（R466 用户验收）：侧栏位置切换（VS Code workbench.sidePanel.location 同款——
  //    勾态＝侧栏在右；右位＝活动栏跟着侧栏走，.ide-body 翻 row-reverse）。无键位（VS Code 亦无缺省）。──
  {
    id: 'view.sidePanelLocation',
    title: () => t('侧栏位置：切换左/右'),
    category: () => t('视图'),
    isChecked: (ctx) => !!ctx.sideRight,
    menu: { group: 'view', order: 16 },
    run: (ctx) => ctx.toggleSideLocation?.(),
  },
  {
    id: 'view.panel',
    title: () => t('切换问题面板'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+J' },
    isChecked: (ctx) => ctx.panelOpen,
    menu: { group: 'view', order: 30 },
    run: (ctx) => ctx.togglePanel(),
  },
  // ── P5-7：切换终端（VS Code Ctrl+` 同款——已是终端 tab＝翻面收面板；global〔Monaco 不绑 `〕）──
  {
    id: 'workbench.toggleTerminal',
    title: () => t('切换终端'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+`' },
    isChecked: (ctx) => ctx.panelOpen && ctx.terminalOpen === true,   // 97-1：视图组 toggle 勾态族补漏颗
    menu: { group: 'view', order: 31 },
    run: (ctx) => ctx.toggleTerminal(),
  },
  // ── R466（用户验收③⑤）：「终端(T)」菜单——新建终端（VS Code Terminal▸New Terminal 同位）。
  //    执行臂＝开底面板切终端 tab（boot 自己开第一颗＝bridgeTermOpen 真通道，「面板开＝有终端」）；
  //    面板已在终端 tab＝派 vv-term-new 让 TerminalPanel 再开一颗（同一颗通道）。「切换终端」
  //    留在「查看」组（勾态 toggle 的旧位——两颗语义不同：开新 vs 翻面收）──
  {
    id: 'terminal.new',
    title: () => t('新建终端'),
    category: () => t('终端'),
    // V2-4（zcode-found 13 号档）：VS Code 标准缺省键 Ctrl+Shift+`（新终端）；toggleTerminal
    // 的 Mod+` 与之并存——开新 vs 翻面收两颗语义各占一键（13 号档 V2-4）。
    keybinding: { base: 'Mod+Shift+Backquote' },
    menu: { group: 'terminal', order: 10 },
    run: (ctx) => ctx.newTerminal?.(),
  },
  // R666q（c14）：VS Code 终端根标准行 Kill Terminal——此前菜单面只有新建孤颗，
  // 关会话唯一入口＝tab 内小 x（看不见摸不着）。无缺省键（⛔ 抢键——面板 x 钮照旧）。
  // split/clear＝面板无真力 ⛔ 假菜单列（在册观察待面板改造，同 R359 纪律）。
  {
    id: 'terminal.killCurrent',
    title: () => t('杀死当前终端'),
    category: () => t('终端'),
    menu: { group: 'terminal', order: 20, separatorBefore: true },
    run: (ctx) => ctx.killTerminal?.(),
  },
  {
    id: 'editor.close',
    title: () => t('关闭当前编辑器'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+W' },
    // R666c（c5・IDE 基线）：close 族此前只 palette 可达——VS Code File 菜单有 Close Editor
    //（脏格关闭确认＝closeGuard 同一颗守卫，菜单来路与键位来路同闸⛔ 两套）。
    menu: { group: 'file', order: 50, separatorBefore: true },
    run: (ctx) => ctx.closeActivePanel(),
  },
  // ── B16：关闭命令族（活动格为锚；与 TabMenu 右键项同一颗主人 closePanels.ts——⛔ 两份实现。
  //    键位照 VS Code 原样：「关闭其他/右侧」无默认键、「全部关闭」是 Ctrl+K W 的 chord＝不支持，诚实不挂）──
  {
    id: 'workbench.closeOtherEditors',
    title: () => t('关闭其他编辑器'),
    category: () => t('视图'),
    run: (ctx) => ctx.closeOtherEditors(),
  },
  {
    id: 'workbench.closeEditorsToTheRight',
    title: () => t('关闭右侧编辑器'),
    category: () => t('视图'),
    run: (ctx) => ctx.closeEditorsToTheRight(),
  },
  {
    id: 'workbench.closeAllEditors',
    title: () => t('关闭所有编辑器'),
    category: () => t('视图'),
    menu: { group: 'file', order: 51 },   // R666c（c5）：同上——VS Code File>Close All Editors 位
    run: (ctx) => ctx.closeAllEditors(),
  },
  {
    id: 'view.theme',
    title: () => t('切换主题'),
    category: () => t('视图'),
    menu: { group: 'view', order: 50, separatorBefore: true },
    run: (ctx) => ctx.toggleTheme(),
  },
  // ── B74：颜色主题快选（VS Code workbench.action.selectTheme 同款——四档全列；⛔ 键位〔VS Code Ctrl+K Ctrl+T 是 chord〕）──
  {
    id: 'workbench.colorTheme',
    title: () => t('颜色主题…'),
    category: () => t('视图'),
    menu: { group: 'view', order: 51 },
    run: (ctx) => ctx.pickColorTheme(),
  },
  // ── B11：禅模式（VS Code 原键 Ctrl+K Z 是 chord——解析器不支持，诚实不挂键位；
  //    palette／「查看」菜单两路进，退出还有 Esc Esc 手势〔算子住 zenMode.ts〕）──
  {
    id: 'view.zenMode',
    title: () => t('切换禅模式'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.zenMode,
    menu: { group: 'view', order: 40 },
    run: (ctx) => ctx.toggleZen(),
  },
  // ── B28：面包屑显隐（VS Code breadcrumbs.enabled 的 toggle 面——档住 editorActions.ts；
  //  ⛔ 键位〔VS Code 也没给〕）──
  {
    id: 'view.toggleBreadcrumbs',
    title: () => t('切换面包屑'),
    category: () => t('视图'),
    isChecked: (ctx) => ctx.breadcrumbsOn?.(),   // R666y（c22）：现读函数形（⛔ 快照停旧账・缺席＝无 checkbox 形干净）
    menu: { group: 'view', order: 42 },
    run: (ctx) => ctx.toggleBreadcrumbs(),
  },
  {
    id: 'view.canvas',
    title: () => t('打开空白画布'),
    category: () => t('视图'),
    run: (ctx) => ctx.openBlankCanvas(),
  },
  // ── 窗口 ──
  {
    id: 'window.minimize',
    title: () => t('最小化'),
    category: () => t('窗口'),
    run: (ctx) => ctx.windowControl('minimize'),
  },
  {
    id: 'window.maximize',
    title: () => t('最大化/还原'),
    category: () => t('窗口'),
    run: (ctx) => ctx.windowControl('maximize'),
  },
  {
    id: 'window.close',
    title: () => t('关闭窗口'),
    category: () => t('窗口'),
    menu: { group: 'file', order: 60, separatorBefore: true },
    run: (ctx) => ctx.windowControl('close'),
  },
  // ── B20：窗口缩放三颗（VS Code zoomIn/Out/Reset 同款键位——webview 级，与编辑器字体缩放两层；
  //    档位/夹紧/档读写住 windowZoom.ts）──
  {
    id: 'window.zoomIn',
    title: () => t('放大'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+=' },
    menu: { group: 'view', order: 70, separatorBefore: true },   // R666l（c9）：外观缩放族入 View 根（VS Code View>Appearance Zoom——键在册菜单失踪）
    run: (ctx) => ctx.windowZoomIn(),
  },
  {
    id: 'window.zoomOut',
    title: () => t('缩小'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+-' },
    menu: { group: 'view', order: 71 },
    run: (ctx) => ctx.windowZoomOut(),
  },
  {
    id: 'window.zoomReset',
    title: () => t('重置缩放'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+0' },
    menu: { group: 'view', order: 72 },
    run: (ctx) => ctx.windowZoomReset(),
  },
  // ── B24：重新加载窗口（VS Code Developer: Reload Window——⛔ 默认键〔VS Code 也没给〕；
  //    有脏必拦〔danger 确认〕无脏直载——算子住 reloadWindow.ts）──
  {
    id: 'workbench.reloadWindow',
    title: () => t('重新加载窗口'),
    category: () => t('窗口'),
    run: (ctx) => ctx.reloadWindow(),
  },
  // ── R666c（c3・IDE 基线）：另存为——VS Code File>Save As… 同位同键（Mod+Shift+S 正是格内
  //    Ctrl+S 硬编码让出的那颗位〔R516 注「另存为位——与注册表对齐 ⛔ 吃」〕。执行臂走
  //    workbenchFocus 台账（无活动源码格＝照实说，B38 纪律）；落点＝宿主原生另存框
  //    （⇔ 画布导出同一颗 saveExportFile 腿——两壳同形・写前快照网照罩）。
  //    ⛔ 学 editor.save 的 scope:'local'：那颗的局部监听养着 closeGuard 合成 Ctrl+S，这颗没这依赖
  //    ＝菜单/键/palette 单路一处真相）。──
  {
    id: 'workbench.saveAs',
    title: () => t('另存为…'),
    category: () => t('工程'),
    keybinding: { base: 'Mod+Shift+S' },
    menu: { group: 'file', order: 29 },
    run: (ctx) => ctx.saveAsActiveEditor?.(),
  },
  // ── B37：全部保存（VS Code File: Save All——原键 Ctrl+K S 是 chord＝解析器不支持，
  //    诚实不挂；「文件」菜单＋palette 两路进。批量算子住 closeGuard 同一颗保存臂）──
  {
    id: 'workbench.saveAll',
    title: () => t('全部保存'),
    category: () => t('工程'),
    menu: { group: 'file', order: 30 },
    run: (ctx) => ctx.saveAllEditors(),
  },
  // ── B65：撤销上次跨文件改名（B65 确认清单的回滚口——台账一层快照住 renameCrossFile；
  //    ⛔ 键位〔VS Code 也没有这颗的默认键〕；没账时 run 内部照实念，⛔ 无声失败）──
  {
    id: 'workbench.undoCrossFileRename',
    title: () => t('撤销上次跨文件改名'),
    category: () => t('工程'),
    run: (ctx) => ctx.undoCrossFileRename(),
  },
  // ── 电路（画布广播缝——没人接时 ctx.canvasCmd 内部 showNotice，⛔ 无声失败）──
  {
    id: 'canvas.compile',
    title: () => t('编译并展示'),
    category: () => t('电路'),
    keybinding: { base: 'Mod+F5' },
    menu: { group: 'run', order: 10 },
    run: (ctx) => ctx.canvasCmd('compile'),
  },
  {
    id: 'canvas.simToggle',
    title: () => t('仿真：暂停/继续'),
    category: () => t('电路'),
    menu: { group: 'run', order: 20, separatorBefore: true },
    run: (ctx) => ctx.canvasCmd('simToggle'),
  },
  {
    id: 'canvas.simStep',
    title: () => t('仿真：步进一拍'),
    category: () => t('电路'),
    keybinding: { base: 'F7' },
    menu: { group: 'run', order: 21 },
    run: (ctx) => ctx.canvasCmd('simStep'),
  },
  {
    id: 'canvas.exportSvg',
    title: () => t('导出 SVG'),
    category: () => t('电路'),
    menu: { group: 'run', order: 30, separatorBefore: true },   // R666w（c20）：VS Code 无此根＝本壳画布域住 Run——导出族尾段入列（此前仅右键/工具条可达，菜单栏失踪）
    run: (ctx) => ctx.canvasCmd('exportSvg'),
  },
  {
    id: 'canvas.exportJson',
    title: () => t('导出电路 JSON'),
    category: () => t('电路'),
    menu: { group: 'run', order: 31 },   // R666w（c20）：导出族
    run: (ctx) => ctx.canvasCmd('exportJson'),
  },
  {
    id: 'canvas.exportNetlist',
    title: () => t('导出网表 Verilog'),
    category: () => t('电路'),
    menu: { group: 'run', order: 32 },   // R666w（c20）：导出族尾
    run: (ctx) => ctx.canvasCmd('exportNetlist'),
  },
  // backlog §2 尾巴：部件绑定按需审计（doc/沙盒画布接收臂——0 颗＝正面确认、N 颗＝warn sticky＋doc 模式带「写全配置」；
  // 编译画布＝诚实拒单；画布格没开＝IdeShell ack-less warn——同族纪律 ⛔ 无声失败）
  {
    id: 'bindings.audit',
    title: () => t('审计部件绑定'),
    category: () => t('电路'),
    run: (ctx) => ctx.canvasCmd('auditBindings'),
  },
  // ── A2：设置入口（VS Code 习惯 Mod+,；菜单落「文件」组底＝Win/Linux 的 File▸Preferences 形）──
  {
    id: 'settings.open',
    title: () => t('设置'),
    category: () => t('首选项'),
    keybinding: { base: 'Mod+,' },
    menu: { group: 'file', order: 40, separatorBefore: true },
    run: (ctx) => ctx.openSettings(),
  },
  // ── B9：键盘快捷键只读页（VS Code 原键是 Ctrl+K Ctrl+S 的 chord——解析器不支持 chord，
  //    诚实不挂键位；palette／B8c 齿轮菜单／「文件」菜单三路进；面板＝注册表第四处消费，行投影住 keybindingsPage.ts）
  //    R466（用户验收⑥）：入列「文件」组（设置项旁＝VS Code File▸Preferences 形——顶部菜单把
  //    首选项族摆全，左下角齿轮不再是唯一入口）──
  {
    id: 'workbench.openKeyboardShortcuts',
    title: () => t('键盘快捷键'),
    category: () => t('首选项'),
    menu: { group: 'file', order: 41 },
    run: (ctx) => ctx.openKeybindings(),
  },
  // ── R466（用户验收③）：「帮助(H)」菜单——快速开根 README／docs/GETTING_STARTED.md（requestIdeOpen
  //    src 档同一颗 openSource 主人，真通道）＋关于（一句话上屏——版本念 package.json 真值）。──
  {
    id: 'help.gettingStarted',
    title: () => t('使用指南'),
    category: () => t('帮助'),
    menu: { group: 'help', order: 10 },
    run: (ctx) => ctx.openGettingStarted?.(),
  },
  {
    id: 'help.readme',
    title: () => t('打开 README'),
    category: () => t('帮助'),
    menu: { group: 'help', order: 11 },
    run: (ctx) => ctx.openReadme?.(),
  },
  {
    id: 'help.about',
    title: () => t('关于'),
    category: () => t('帮助'),
    menu: { group: 'help', order: 20, separatorBefore: true },
    run: (ctx) => ctx.showAbout?.(),
  },
  {
    id: 'help.checkUpdate',
    title: () => t('检查更新'),
    category: () => t('帮助'),
    menu: { group: 'help', order: 21 },
    run: (ctx) => ctx.checkUpdate?.(),
  },
  // ── 工作台内部件（palette 不列自身；键位真绑走全局处理器）──
  {
    id: 'workbench.paletteCommands',
    title: () => t('命令面板'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+Shift+P', also: 'F1' },   // R666k（c8）：F1＝VS Code 命令面板传统键（次键同拦，主键照旧展示）
    hidden: true,   // palette ⛔ 列自身（:339 钉）；菜单面照列——menuDefs 只吃 when⛔ 吃 hidden
    // R666o（c12）：VS Code Help▸「显示所有命令」常备行在册失踪——鼠标党（尤其学生 F1 失忆时）
    // 菜单面摸不到命令面板入口。落 help15（使用指南/README 之后、关于 sep 组之前）。
    // R667c(c25)：VS Code 查看(View) 根**首行**就是「命令面板…」——补第二根位（view5，⛔ 从 help 挪走：
    // c12 的鼠标可达性是在册承诺）。
    menu: { group: 'help', order: 15 },
    menuAlso: [{ group: 'view', order: 5 }],
    run: (ctx) => ctx.openPalette('commands'),
  },
  {
    id: 'workbench.paletteFiles',
    title: () => t('转到文件'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+P' },
    hidden: true,
    // R667c(c25)：VS Code 转到(Go) 根在 后退/前进 之后列「转到文件…」（Ctrl+P）——本颗在册无门，
    // 补 go19（10 后退/11 前进 之后、20 转到符号 之前；⛔ 挤现有 10~51 排位）。
    menu: { group: 'go', order: 19 },
    run: (ctx) => ctx.openPalette('files'),
  },
  // ── R423：手动重载（palette-only⛔ 键位——给「重新加载」配键位撞谁都不值当；路由走 ack 总线，
  //    没接住＝ctx.reloadActiveSource 内部 showNotice，⛔ 无声失败——canvasCmd 同族纪律）──
  {
    id: 'editor.reload',
    title: () => t('重新加载当前文件'),
    category: () => t('编辑器'),
    menu: { group: 'file', order: 31 },   // R666m（c10）：VS Code File>Revert File 同位（此前只 palette 可达）
    run: (ctx) => ctx.reloadActiveSource(),
  },
  // ── R666c（c4・IDE 基线）：Edit 菜单族六颗——审计在册轻罪「Edit 菜单族⛔」兑现（此前撤销/重做/
  //    剪贴板/全选只在编辑器内键位可达，菜单栏无 Edit 根）。执行全走 runEditorAction（台账臂——
  //    无活动源码格＝照实说，B38 纪律）。action id 实读 node_modules：undo/redo/selectAll＝
  //    editorExtensions.js:412/437/464，clipboard 三颗＝clipboard/browser/clipboard.js:32 同族。
  //    ⛔ 给这六颗挂全局键＝新病：焦点在树/搜索面时 Alt 无关的 Ctrl+Z 会把「活动格」撤销了——
  //    VS Code 里 explorer 焦点按 Ctrl+Z 无 undo 上下文＝不动；本壳键位真相住 monaco 原生（编辑器
  //    内直接按即可），菜单行不带键面＝诚实（⛔「面板写着却没人拦」R422 病根反向）。find/replace
  //    两颗键（Mod+F/H）另有 R531 裁量：monaco 内 standalone 命中即吞＝零双触发，在外拉回格开框。──
  {
    id: 'editor.undo',
    title: () => t('撤销'),
    category: () => t('编辑器'),
    menu: { group: 'edit', order: 10 },
    run: (ctx) => ctx.runEditorAction('undo'),
  },
  {
    id: 'editor.redo',
    title: () => t('重做'),
    category: () => t('编辑器'),
    menu: { group: 'edit', order: 11 },
    run: (ctx) => ctx.runEditorAction('redo'),
  },
  {
    id: 'editor.cut',
    title: () => t('剪切'),
    category: () => t('编辑器'),
    menu: { group: 'edit', order: 20, separatorBefore: true },
    run: (ctx) => ctx.runEditorAction('editor.action.clipboardCutAction'),
  },
  {
    id: 'editor.copy',
    title: () => t('复制'),
    category: () => t('编辑器'),
    menu: { group: 'edit', order: 21 },
    run: (ctx) => ctx.runEditorAction('editor.action.clipboardCopyAction'),
  },
  {
    id: 'editor.paste',
    title: () => t('粘贴'),
    category: () => t('编辑器'),
    menu: { group: 'edit', order: 22 },
    run: (ctx) => ctx.runEditorAction('editor.action.clipboardPasteAction'),
  },
  {
    id: 'editor.selectAll',
    title: () => t('全选'),
    category: () => t('编辑器'),
    menu: { group: 'selection', order: 10 },
    run: (ctx) => ctx.runEditorAction('editor.action.selectAll'),
  },
  // ── R531·U10（16 号档 P3）：查找/替换（VS Code Mod+F／Mod+H〔mac 替换＝Mod+Alt+F〕同款）。
  //    全局形：焦点在 Monaco 内时 standalone 键位命中即 preventDefault＋stopPropagation
  //    （standaloneServices.js 实读）＝本表收不到、零双触发；焦点在外（侧栏/终端/树/搜索面）＝
  //    这条先 focusActiveEditor 拉回活动格再 runAction 开框。动作 id 实读（findModel.js:49/57）：
  //    actions.find／editor.action.startFindReplaceAction。
  //    R666c（c4）：两颗补落 edit 菜单（此前只有 palette/键可达——Edit 根入列它们该在场）。──
  {
    id: 'editor.find',
    title: () => t('查找'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+F' },
    menu: { group: 'edit', order: 30, separatorBefore: true },
    run: (ctx) => ctx.findReplace?.('find'),
  },
  {
    id: 'editor.replace',
    title: () => t('替换'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+H', mac: 'Mod+Alt+F' },
    menu: { group: 'edit', order: 31 },
    run: (ctx) => ctx.findReplace?.('replace'),
  },
  // ── B1：转到行（VS Code Ctrl+G 同款；流程住 gotoLine.ts——状态栏 Ln/Col 点击同一颗主人）──
  {
    id: 'editor.gotoLine',
    title: () => t('转到行…'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+G' },
    menu: { group: 'go', order: 22 },
    run: (ctx) => ctx.gotoLine(),
  },
  // ── B18：转到符号（VS Code Ctrl+Shift+O 同款）——scope:'local'：真拦截在 Monaco 内建
  //    quickOutline（焦点在编辑器时 Monaco 自己吃——全局拦＝双触发弹两层）；登记为冲突账与
  //    palette 入口（数据源＝documentSymbolProvider 接 B6a 大纲解析）──
  {
    id: 'editor.gotoSymbol',
    title: () => t('转到符号…'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+Shift+O' },
    scope: 'local',
    menu: { group: 'go', order: 20, separatorBefore: true },
    run: (ctx) => ctx.gotoSymbol(),
  },
  // ── B38：Monaco 内建动作三颗（执行臂＝workbenchFocus 台账 runAction——⛔ 壳里再摸 editor）。
  //    jumpToBracket＝scope:'local'（Monaco 已绑 Ctrl+Shift+\〔bracketMatching.js 实读〕——全局拦＝双触发；
  //    登记为冲突账与 palette/快捷键页呈现）；fold 两颗的原键是 chord（Ctrl+K Ctrl+0/J）＝诚实不挂）──
  {
    id: 'editor.jumpToBracket',
    title: () => t('转到括号'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+Shift+\\' },
    scope: 'local',
    menu: { group: 'go', order: 30, separatorBefore: true },
    run: (ctx) => ctx.runEditorAction('editor.action.jumpToBracket'),
  },
  // ── B52：选择到括号（VS Code「Select to Bracket」）——同族 scope:'local'（bracketMatching.js
  //    实读：selectToBracket 已绑 Shift+Alt+\——全局拦＝双触发；登记为冲突账与 palette 呈现）──
  {
    id: 'editor.selectToBracket',
    title: () => t('选择到括号'),
    category: () => t('编辑器'),
    keybinding: { base: 'Shift+Alt+\\' },
    scope: 'local',
    menu: { group: 'selection', order: 30 },
    run: (ctx) => ctx.runEditorAction('editor.action.selectToBracket'),
  },
  {
    id: 'editor.foldAll',
    title: () => t('全部折叠'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.runEditorAction('editor.foldAll'),
  },
  {
    id: 'editor.unfoldAll',
    title: () => t('展开全部'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.runEditorAction('editor.unfoldAll'),
  },
  // ── B71：折叠/展开当前区（VS Code 原键 Ctrl+Shift+[/]——Monaco 内建绑定在册〔folding.js 实读：
  //    fold=Ctrl+Shift+BracketLeft、unfold=Ctrl+Shift+BracketRight〕，scope local 只登记冲突账与
  //    palette/快捷键页呈现，⛔ 全局双绑＝按一次折两次）──
  {
    id: 'editor.fold',
    title: () => t('折叠'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+Shift+[' },
    scope: 'local',
    run: (ctx) => ctx.runEditorAction('editor.fold'),
  },
  {
    id: 'editor.unfold',
    title: () => t('展开'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+Shift+]' },
    scope: 'local',
    run: (ctx) => ctx.runEditorAction('editor.unfold'),
  },
  // ── B71：列选择模式（VS Code「Toggle Column Selection Mode」同款——⛔ 默认键〔VS Code 也没给〕）──
  {
    id: 'editor.toggleColumnSelection',
    title: () => t('切换列选择模式'),
    category: () => t('编辑器'),
    isChecked: (ctx) => ctx.columnSelectionOn?.() === true,   // 88-1：R666y 勾态族补漏颗
    menu: { group: 'selection', order: 20 },
    run: (ctx) => ctx.toggleColumnSelection(),
  },
  // ── B44：转到下一个/上一个问题（VS Code F8/Shift+F8 同款）——scope:'local'：Monaco 已内建绑定
  //    （gotoError.js 实读：F8＝nextInFiles、Shift+F8＝prevInFiles），全局拦＝双触发；登记为冲突账
  //    与 palette/快捷键页呈现。无标记文件＝Monaco 自说「无问题」（⛔ 壳侧再编反馈）──
  {
    id: 'editor.nextProblem',
    title: () => t('转到下一个问题'),
    category: () => t('编辑器'),
    keybinding: { base: 'F8' },
    scope: 'local',
    menu: { group: 'go', order: 50, separatorBefore: true },   // R666v（c19）：VS Code Go▸Problems 族（菜单直呼不吃全局键路＝c10 editor.save 同案）
    run: (ctx) => ctx.runEditorAction('editor.action.marker.nextInFiles'),
  },
  {
    id: 'editor.prevProblem',
    title: () => t('转到上一个问题'),
    category: () => t('编辑器'),
    keybinding: { base: 'Shift+F8' },
    scope: 'local',
    menu: { group: 'go', order: 51 },   // R666v（c19）：Go▸Problems 族
    run: (ctx) => ctx.runEditorAction('editor.action.marker.prevInFiles'),
  },
  // ── B2b：更改语言模式（VS Code「Change Language Mode」同款；状态栏语言读数点击同一颗主人）──
  {
    id: 'editor.changeLanguageMode',
    title: () => t('更改语言模式'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.changeLanguageMode(),
  },
  // ── B21：更改缩进单位（VS Code「Change Indentation」的单位半；状态栏 TabSize 读数点击的同族主人，
  //    ⛔ 转写存量＝「Convert Indentation」另一块）──
  {
    id: 'editor.changeIndentKind',
    title: () => t('更改缩进单位…'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.changeIndentKind(),
  },
  // ── R1023：窄档状态栏把缩进宽度/行尾/编码三颗读数 display:none 后，原本只有那颗钮可达的
  //    快选流程会一起消失（语言模式另有 changeLanguageMode）。这里补命令面板入口，走同一颗主人。 ──
  {
    id: 'editor.changeTabSize',
    title: () => t('更改缩进宽度…'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.changeTabSize(),
  },
  {
    id: 'editor.changeEol',
    title: () => t('更改行尾序列…'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.changeEol(),
  },
  {
    id: 'editor.changeEncoding',
    title: () => t('更改文件编码…'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.changeEncoding(),
  },
  // ── B3：分栏与组间移动（编排住 editorGroups.ts——dockview 8.8 API 实读锚在档头）──
  {
    id: 'editor.splitRight',
    title: () => t('向右拆分编辑器'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+\\' },
    menu: { group: 'view', order: 60, separatorBefore: true },   // R666l（c9）：编辑器布局族入 View 根（VS Code View>Editor Layout——键在册菜单失踪）
    run: (ctx) => ctx.splitEditor('right'),
  },
  {
    id: 'editor.splitDown',
    title: () => t('向下拆分编辑器'),
    category: () => t('编辑器'),
    menu: { group: 'view', order: 61 },
    run: (ctx) => ctx.splitEditor('down'),
  },
  {
    id: 'workbench.focusGroup1',
    title: () => t('聚焦第 1 编辑器组'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+1' },
    menu: { group: 'view', order: 62 },
    run: (ctx) => ctx.focusGroup(1),
  },
  {
    id: 'workbench.focusGroup2',
    title: () => t('聚焦第 2 编辑器组'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+2' },
    menu: { group: 'view', order: 63 },
    run: (ctx) => ctx.focusGroup(2),
  },
  {
    id: 'workbench.focusGroup3',
    title: () => t('聚焦第 3 编辑器组'),
    category: () => t('视图'),
    keybinding: { base: 'Mod+3' },
    menu: { group: 'view', order: 64 },
    run: (ctx) => ctx.focusGroup(3),
  },
  {
    id: 'editor.moveToNextGroup',
    title: () => t('把编辑器移到下一组'),
    category: () => t('视图'),
    keybinding: { base: 'Ctrl+Alt+ArrowRight' },
    menu: { group: 'view', order: 65 },
    run: (ctx) => ctx.moveActivePanel('right'),
  },
  {
    id: 'editor.moveToPreviousGroup',
    title: () => t('把编辑器移到上一组'),
    category: () => t('视图'),
    keybinding: { base: 'Ctrl+Alt+ArrowLeft' },
    menu: { group: 'view', order: 66 },
    run: (ctx) => ctx.moveActivePanel('left'),
  },
  // ── B4：重开已关编辑器＋前进/后退（两本台账各住 closedPanels.ts／navHistory.ts）──
  {
    id: 'workbench.reopenClosedEditor',
    title: () => t('重新打开已关闭的编辑器'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+Shift+T' },
    run: (ctx) => ctx.reopenClosedEditor(),
  },
  // ── B27：打开最近关闭的编辑器…（快选列栈——VS Code「Open Recent」的最小面；⛔ 键位〔VS Code 也没给〕）──
  {
    id: 'workbench.reopenClosedEditorPick',
    title: () => t('打开最近关闭的编辑器…'),
    category: () => t('编辑器'),
    run: (ctx) => ctx.reopenClosedEditorPick(),
  },
  // ── B26：组内 tab 循环（VS Code nextEditor/previousEditor 同款键位——算子住 editorGroups.ts；
  //    Monaco 不绑这两颗键＝global 安全）──
  {
    id: 'workbench.nextEditor',
    title: () => t('下一个编辑器'),
    category: () => t('视图'),
    keybinding: { base: 'Ctrl+PageDown' },
    menu: { group: 'go', order: 41 },
    run: (ctx) => ctx.nextEditor(),
  },
  {
    id: 'workbench.previousEditor',
    title: () => t('上一个编辑器'),
    category: () => t('视图'),
    keybinding: { base: 'Ctrl+PageUp' },
    menu: { group: 'go', order: 40, separatorBefore: true },
    run: (ctx) => ctx.previousEditor(),
  },
  {
    id: 'workbench.navigateBack',
    title: () => t('后退'),
    category: () => t('视图'),
    keybinding: { base: 'Alt+ArrowLeft' },
    menu: { group: 'go', order: 10 },
    run: (ctx) => ctx.navigateBack(),
  },
  {
    id: 'workbench.navigateForward',
    title: () => t('前进'),
    category: () => t('视图'),
    keybinding: { base: 'Alt+ArrowRight' },
    menu: { group: 'go', order: 11 },
    run: (ctx) => ctx.navigateForward(),
  },
  // ── B7b：编辑器命令族（流程住 editorActions.ts——读当前→算下一档→写回→记档）──
  {
    id: 'editor.toggleWordWrap',
    title: () => t('切换自动换行'),
    category: () => t('编辑器'),
    keybinding: { base: 'Alt+Z' },
    menu: { group: 'view', order: 52 },   // R666v（c19）：VS Code View▸Appearance 族入列（键在册菜单失踪・普查定罪）
    isChecked: (ctx) => ctx.wordWrapOn?.() === true,   // R666y（c22）：c19「state-reader 另批」转正——开单那刻现读（⛔ 缺席假勾按 false）
    run: (ctx) => ctx.toggleWordWrap(),
  },
  {
    id: 'editor.toggleMinimap',
    title: () => t('切换缩略图（Minimap）'),
    category: () => t('视图'),
    menu: { group: 'view', order: 53 },   // R666v（c19）：Appearance 族
    isChecked: (ctx) => ctx.minimapOn?.() === true,   // R666y（c22）：开单那刻现读
    run: (ctx) => ctx.toggleMinimap(),
  },
  // ── B13：内核手感两颗（全局视觉档——流程住 editorActions.ts；VS Code 原命令无默认键位，同形不挂）──
  {
    id: 'editor.toggleIndentGuides',
    title: () => t('切换缩进参考线'),
    category: () => t('视图'),
    menu: { group: 'view', order: 54 },   // R666v（c19）：Appearance 族
    isChecked: (ctx) => ctx.indentGuidesOn?.() === true,   // R666y（c22）
    run: (ctx) => ctx.toggleIndentGuides(),
  },
  {
    id: 'editor.toggleStickyScroll',
    title: () => t('切换黏着滚动'),
    category: () => t('视图'),
    menu: { group: 'view', order: 55 },   // R666v（c19）：Appearance 族
    isChecked: (ctx) => ctx.stickyScrollOn?.() === true,   // R666y（c22）
    run: (ctx) => ctx.toggleStickyScroll(),
  },
  // ── B47：显示空白字符（VS Code editor.renderWhitespace——⛔ 默认键〔VS Code 也没给〕）──
  {
    id: 'editor.toggleRenderWhitespace',
    title: () => t('切换显示空白字符'),
    category: () => t('视图'),
    menu: { group: 'view', order: 56 },   // R666v（c19）：Appearance 族尾（checked 态——c22 已转正，见下）
    isChecked: (ctx) => ctx.renderWhitespaceOn?.() === true,   // R666y（c22）：c19「读数臂不在册⛔ 假勾」照预告反转
    run: (ctx) => ctx.toggleRenderWhitespace(),
  },
  {
    id: 'editor.fontZoomIn',
    title: () => t('编辑器字体放大'),
    category: () => t('视图'),
    run: (ctx) => ctx.fontZoomIn(),
  },
  {
    id: 'editor.fontZoomOut',
    title: () => t('编辑器字体缩小'),
    category: () => t('视图'),
    run: (ctx) => ctx.fontZoomOut(),
  },
  // ── B8a：F6 焦点环（环序与执行住 focusRing.ts）──
  {
    id: 'workbench.focusNextPart',
    title: () => t('聚焦下一部件'),
    category: () => t('视图'),
    keybinding: { base: 'F6' },
    run: (ctx) => ctx.focusNextPart(),
  },
  {
    id: 'workbench.focusPreviousPart',
    title: () => t('聚焦上一部件'),
    category: () => t('视图'),
    keybinding: { base: 'Shift+F6' },
    run: (ctx) => ctx.focusPreviousPart(),
  },
  // ── 局部作用域登记（真拦截＝SourcePanel 的 window keydown 主人；closeGuard 合成 Ctrl+S 依赖那颗）──
  {
    id: 'editor.save',
    title: () => t('保存当前文件'),
    category: () => t('编辑器'),
    keybinding: { base: 'Mod+S' },
    scope: 'local',   // 键路照旧走格内局部监听（closeGuard 合成 Ctrl+S 依赖）——⛔ 全局派发双触发
    // R666n（c11）：unhide——旧 hidden 是「palette 行 no-op 假臂」时代的遮羞布；直呼臂真了
    //（saveInFocus），VS Code palette 就有 File: Save 这行（F1 搜「保存」摸得到＝肌肉记忆出口）。
    menu: { group: 'file', order: 28 },   // R666m（c10）：VS Code File>Save 第一公民位入菜单（此前 Save 菜单面失踪）
    run: (ctx) => ctx.saveActiveSource(),   // R666m（c10）：菜单/palette 直呼臂＝台账摸格（saveInFocus 主人），⛔ 假菜单 no-op
  },
];
