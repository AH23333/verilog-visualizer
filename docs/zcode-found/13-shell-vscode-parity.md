# 审查⑬：Tauri 壳全方位对标 VS Code（只读深度审查）

- 审查快照：分支 `agent` · HEAD `ee5e6df`（R506+ 在飞）· 2026-11-19
- 口径：**绝对只读**（在岗代理 R507 在飞不受扰——untracked 半成品 ⛔ 审查对象）；全部结论盘上现读，行号可直接 grep 复现
- 方法：15 维逐维深审（窗口菜单/键位/编辑器/资源管理器/搜索/终端/底面板/状态栏/面板/设置/主题/持久化/性能/无障碍/工作区），每维＝现读证据 → VS Code 参照行为 → 差距定级
- 旧账核对：zcode-found 01/10/11/12 逐条对当前 HEAD 判「在/已修」；**已修台账核实**：01 三颗 P1 全部已修（R458）——终端串屏（TerminalPanel.tsx:212-215 世代闸）、符号索引毒化（quickOpen.ts:107＋projectSymbols.ts:65-72 inflight 复位）、新建按钮卡死（Home.tsx:186-190 finally 复位）；布局防抖丢尾已修（IdeShell.tsx:2809-2818 pagehide flush，R497 P0-8）
- **总计 37 条：P1 × 2，P2 × 11，P3 × 24**
- **存活复核（2026-11-19，R513 后）**：抽查 V2-1（chord 解析器仍单段——keybindings.ts 零 chord）·V1-1（菜单仍四组——TitleBar file/view/terminal/help）·V3-1（formatting provider 仍零注册）全存活；R507-R513 施工集中在 AI 链与画布，**未触及本档壳对标面**——37 条全部保持开放。

## 总评（一段话）

壳的地基已经是 VS Code 形：自绘标题栏＋真菜单键盘链、37 条键位三处同源可改绑、Monaco 七类 provider＋自建 Peek＋面包屑、多选拖拽树＋reveal、真 ConPTY 会话模型、三 tab 底面板＋行内过滤、MRU 手势面板、TOC 设置编辑器、三档主题单源。**形差集中在四块**：①键位 chord 整族缺席＋一撮标准跳转键缺（最直观的"手感不像"）；②菜单广度（四菜单 vs 九菜单）与键位提示列；③终端缺分屏/shell 选择、面板缺换位；④大电路主线程冻结的**残余半**（构造器本体——详见 V13-1 修正）。全部 37 条无一条 P0（壳没有"坏"的维度，只有"不像"的维度）。

## 一、P1（两颗）

### V13-1【P1·性能】大电路主线程冻结的**残余半**＝Circuit 构造器本体（8.4s/万器件）——displayOn 已分帧、布局引擎无罪

- **实测口径**（R473 场真窗 CDP 量化，synthetic 10k 器件）：`new digitaljs.Circuit(json)` 单 task **8461ms**（与 `layoutEngine:'elkjs'|false` 无关——对照实测 8738ms vs 8214ms，**布局引擎不是正主**）；`displayOn` 已被 R483 分帧根治（`src/lib/viewBatching.ts` installViewBatching/armViewBatch——大图才 arm）；仿真 tick 2s 窗无 longtask。
- **证据**：`src/components/Canvas.tsx:666-668`（`new window.digitaljs.Circuit(...)` 主线程同步构造）；`public/digitaljs.js` 单行 bundle 的 `_makeGraph`/引擎构造（万格 jointjs Cell 对象化，架构内 ⛔ 挪 worker——渲染必须在主线程）。
- **vs KNOWN_ISSUES_2026-11-08.md:24**「部分缓解…未复核」→ 应更新为：**displayOn 段已根治（R483）；构造段（约 0.84ms/器件）为架构内残余**，20k 器件 ≈ 17s 冻结。
- 参照：VS Code 图视图大布局走 worker＋进度占位。修法方向：①构建期把 compiling 脸拆成两段诚实文案（"yosys 完成——正在构建电路模型（大图约 N 器件，主线程需数秒）"）；②真正消除要 patch vendored digitaljs 的 `_makeGraph` 为分帧（三份 bundle 同步改，产品级决策）。

### V2-1【P1·键位】chord（组合键）整族不支持——VS Code 标准键位族 Ctrl+K ×* 全灭

- 证据：`src/app/commands/keybindings.ts:41-82` 解析器只有单段加速器；`definitions.ts:53` 注自认「解析器不支持 chord」；`keybindingsPage.ts:16` 同注。
- 参照：VS Code Ctrl+K Ctrl+S（键位编辑器）、Ctrl+K Ctrl+T（主题）、Ctrl+K S（全部保存）、Ctrl+K W（全部关闭）、Ctrl+K Z（禅模式）、Ctrl+K Ctrl+0/J（折叠）全族为标准缺省键。
- 修法：解析器增 pending-chord 状态机（首段 Ctrl+K 挂起 2s 窗），六颗命令按 VS Code 原键补挂。

## 二、P2（11 颗）

### V1-1【P2·菜单】菜单栏缺四颗标准菜单

- 证据：`src/app/TitleBar.tsx:147-150,226-230` 仅 文件/查看/终端/帮助 四组。参照：VS Code Windows 菜单栏为 文件/编辑/选择/查看/转到/运行/终端/窗口/帮助。
- 修法：registry 增 `edit`/`selection`/`go`/`window` 四个 MenuGroup（撤销/重做/查找/转到定义族/运行编译族都有现成命令可挂；「转到」组现寄居在查看）。

### V1-2【P2·菜单】下拉菜单项无键位提示列

- 证据：`TitleBar.tsx:33`（MenuEntry 只有 label/action/separator/checked）＋`:195-202`（渲染体只画勾态＋文字）。参照：VS Code 每个菜单项右侧灰显快捷键。修法：menuProjections 带 formatAccelerator，`.tb-menu-item` 加右对齐 kbd。

### V2-2【P2·键位】Ctrl+N 错误引用 chord 借口而缺席

- 证据：`definitions.ts:53` 注「VS Code 原键 Ctrl+N 是 chord 族」——**事实错误**：VS Code「New Untitled File」＝单段键。修法：`explorer.newFile` 或 `doc.new` 挂 `Mod+N`（顺手更正注释）。✅ **已修（接手批二 9d073e7）**：explorer.newFile 补 Mod+N＋旧注释在册更正。

### V2-3【P2·键位】视图跳转键族缺

- 证据：definitions.ts 37 条无 Ctrl+Shift+E（Explorer）/M（Problems）/U（Output）/Y（Debug Console）/D/G/X。参照：VS Code 侧栏与面板视图 focus 键标准缺省。修法：五视图 toggle 命令各补 `Mod+Shift+<字母>`（M/U 挂 BottomPanel 切 tab）。〔仍开放〕

### V2-4【P2·键位】替换进文件/新终端/打开最近无键

- 证据：`search.focus` 有 Mod+Shift+F（:121）但 Ctrl+Shift+H（Replace in Files）无命令；`terminal.new`（:172-178）无键位（VS Code Ctrl+Shift+`）；`project.openRecent`（:38-44）无键位。修法：补 `Mod+Shift+H`／`Mod+Shift+Backquote`／`Mod+R` 系。✅ **部分已修（接手批二 9d073e7）**：terminal.new 补 Mod+Shift+Backquote；替换进文件 Mod+Shift+H 与打开最近仍缺。

### V2-2/V2-4 原注（接手批二前存档）

- 证据（原）：`definitions.ts:53` 注「…诚实不挂」；`terminal.new` 无键位——见上两条销账。

### V2-5【P2·键位】键位编辑器缺 VS Code 进阶面

- 证据：`KeybindingsView.tsx:34-172` 有搜索/改绑/冲突报名/恢复默认/复制命令 ID；缺：chord 录制、右键菜单（移除键位/改 when/按按键排序/同键组）、when 列编辑（keybindingsPage.ts:9-12 只显身份串）。修法：先补右键四项，when 编辑后置。

### V3-1【P2·编辑器】无格式化 provider（Shift+Alt+F 哑）

- 证据：全仓 grep `registerDocumentFormattingEditProvider` 零命中；`IdeShell.tsx:310-497` 注册七类 provider 独缺 formatting。参照：VS Code Shift+Alt+F 标配（Verilog 至少缩进整理兜底）。修法：挂一颗 detectIndentation 文档级缩进整理 provider。

### V4-1【P2·资源管理器】树键盘流无 F2/Del/Ctrl+C/X/V

- 证据：`UnifiedTree.tsx:525-535` onKeyDown 仅 ContextMenu/Shift+F10。参照：VS Code 树焦点下 F2 重命名/Del 删除/剪贴板全可用。修法：renderRow onKeyDown 补五键（同一颗 opReq 主人）。〔与 V2-6 同源〕

### V5-1【P2·搜索】缺「保留大小写」替换选项

- 证据：`SearchView.tsx:213-231` 替换框仅全部替换钮；`searchReplace.ts` 全档无 preserveCase。参照：VS Code 替换框右缘 Aa toggle。修法：replaceOne/replaceAll 增 preserveCase 变换臂。

### V5-2【P2·搜索】无搜索历史

- 证据：`SearchView.tsx:191-200` 输入框无 history/datalist，SearchSession（:30-64）无 history 字段。参照：VS Code 搜索框聚焦下拉列最近搜索。修法：localStorage 按根记 10 条＋datalist。

### V6-1【P2·终端】无分屏终端

- 证据：`TerminalPanel.tsx:68-146` 单 xterm 实例单 host；「终端(T)」菜单仅新建（10 §五自注遗留）。参照：VS Code 分屏（Ctrl+Shift+5）＋多窗格。修法：面板内双 host flex＋split 钮（term.rs:34 会话帽兜着）。

### V6-2【P2·终端】无 shell profile 选择

- 证据：`src-tauri/src/term.rs:244-246` 恒 `%COMSPEC%`；bridgeTermOpen 无 shell 参数。参照：VS Code terminal.integrated.defaultProfile.windows＋profile picker。修法：term_open 增可选 shell 参数＋设置键 `verilogViz.terminal.profile`。

### V14-1【P2·无障碍】ContextMenu 容器无 role="menu"/menuitem

- 证据：`src/components/ContextMenu.tsx:175` 仅 separator 有 role，容器/行零 role。**与 zcode-found 01 #16 重复（在册未修）**。参照：VS Code 右键菜单 role 全套。修法：容器 menu＋行 menuitem（该皮四处共用＝一处修四处得）。

## 三、P3（24 颗，按维归组）

**维1 菜单**：V1-3 View/首选项族无子菜单层级（registry.ts:310-334 平铺；VS Code Appearance/Editor/Views 子菜单）· V1-4 文件菜单缺「另存为」「自动保存」toggle（definitions.ts:697-706 scope:'local' 无 saveAs；editorSettings.ts:37 autoSave 有 enum 无 toggle）· V1-5 `doc.new` 无菜单位（definitions.ts:46-50 palette-only）· V1-6 齿轮菜单缺「颜色主题」「重新加载窗口」（IdeShell.tsx:2851-2856 仅 4 颗；workbench.colorTheme/reloadWindow 在册未挂）。

**维2 键位**：V2-6 树行无 F2/Del/剪贴板键（见 V4-1 同源）。

**维3 编辑器**：V3-2 编辑器右键为 Monaco 英文内建（SourcePanel 无 contextmenu 定制；中文壳显英文菜单）· V3-3 tab 右键缺「拆分」「在资源管理器中显示」（TabMenu.tsx:140-175 仅关闭族/复制路径；editor.splitRight 命令在册）· V3-4 无 code lens/inlay hints（模块行例化计数/端口提示——产品裁决）。

**维4 资源管理器**：V4-2 右键缺「从磁盘打开/Open With」（ExplorerOps.tsx:374-411 菜单 10 项）· V4-3 重命名/新建不拦路径分隔符（ExplorerOps.tsx:427——**与 01 #14 重复在册未修**）。

**维5 搜索**：V5-3 文件组头无「组内全部替换」钮（SearchView.tsx:320-329）· V5-4 无「边输边搜」（SearchView.tsx:199 仅 Enter 发枪；VS Code searchOnType 缺省开）· V5-5 无右键「在文件夹中查找」（树右键无搜索路由）。

**维6 终端**：V6-3 无手动重命名会话（TerminalPanel.tsx:95-99 仅 OSC/cwd 兜底）· V6-4 无终端内查找（无 SearchAddon——TerminalPanel.tsx:25-27 只 FitAddon）· V6-5 cwd 不跟随活动文件（term.rs:247 恒工程根；VS Code `${fileDirname}`）· V6-6 编译输出不进终端（Output tab＋.vv/logs 已闭环；VS Code 任务模型——产品裁决二选一）。

**维7 底面板**：V7-1 无 Debug Console tab（BottomPanel.tsx:77 三 tab；无调试器＝诚实缺席可裁决）· V7-2 面板位置固定底部（无 panelPosition；VS Code 可 bottom/right/left）。

**维8 状态栏**：V8-1 无 SCM/git 指示（StatusBar.tsx 七颗读数无分支）· V8-2 问题计数不含打开格 Monaco 标记（StatusBar.tsx:73 只计两源；源码格波浪线 IdeShell.tsx:902 不入——VS Code 计全部 editor markers）。

**维9 面板**：V9-1 commands 模无「最近使用」独立分组（paletteMru.ts:11-13 MRU 权重烘排序；VS Code 空查询顶部单列）· V9-2 混排 3×300 帽观感（CommandPalette.tsx:16-19 自注）。

**维10 设置**：V10-1 无每颗设置 scope 徽章（SettingsPanel.tsx 行形无 scope 槽）· V10-2 设置是遮罩模态非真 tab（SettingsWorkbench.tsx:6-9 居中 1060×700；VS Code 开编辑器格）· V10-3 设置行无 gear 上下文菜单（复制 ID/JSON/重置）。

**维11 主题**：V11-1 缺 hcLight 第四档（themeTokens.ts:22-23 三档）· V11-2 语法高亮仅四色（themeTokens.ts:266-285 comment/keyword/number/string；VS Code Verilog 扩展全族着色）。

**维12 持久化**：V12-1 无 hotExit onExit 静默备份形（closeGuard 确认链 IdeShell.tsx:27；crashRecovery.ts:20-22 日记帽 512KB/2MB 超帽不记；VS Code 缺省关窗不问静默备份）。

**维13 性能**：V13-2 Monaco 无大文件挡位（读取链帽诚实拒单——mcpserver.rs:1120 2MB/:1159 256KB；VS Code >50MB 确认弹层；低危可后置）。

**维14 无障碍**：V14-2 Sandbox/Canvas 工具条图标钮无 aria-label（两 Toolbar 仅 title——**与 01 #16 重复**）。

**维15 工作区**：V15-1 无多根工作区对应物（单根＋原子换根 rootSwap.ts；VS Code 多根——产品边界裁决）。

## 四、已核对齐面（防重复报）

- **编辑器**：F12/Shift+F12 自建 Peek（IdeShell.tsx:955-956＋peekView.ts）· 面包屑 · 折叠族（:285）· 多光标钉（:927-933）· 查找替换含正则（:280）· 拆分编辑器 Ctrl+\（editorGroups.ts）· 脏差异装饰 B68（:1147-1181）· viewState 持久 B80（:989-1006）· undo 跨关格台账（:870-886）。
- **资源管理器**：多选（arborist Ctrl/Shift/Ctrl+A）· 拖拽 Ctrl=复制/Shift=移动＋非法目标禁光标 · OS 拖入 · reveal in explorer · 全量列示＝用户明令（11 ⑧ 已核）· 节头新建×2＋侧栏头刷新/折叠四钮齐。
- **搜索**：三开关＋globs＋替换预览＋防错位闸＋撤销（替换安全面扎实）。
- **终端**：多会话/墓碑/OSC 命名/Ctrl+C 整树 interrupt/合并推送台账（真 ConPTY 语义）。
- **状态栏**：7 颗读数全可点＋隐现语义同 VS Code。
- **设置**：搜索/@modified/改动指示条/重置钮/枚举下拉/布尔开关/TOC 分类。
- **主题**：三档单源＋hcDark 对比度实测闸；亮色档旧债已修（R497/R500，themeTokens.ts:73-76/104-117 在案）。
- **持久化**：布局分根键＋pagehide flush · viewState · 崩溃恢复日记 · 关闭守卫 · 树台账 · 终端元数据 · MRU · 键位覆盖。

## 五、与在册账目核对

| 在册项 | 现状 | 处置 |
|---|---|---|
| 01 P1-1 终端串屏 | 已修（R458） | 不计 |
| 01 P1-2 符号索引毒化 | 已修（R458） | 不计 |
| 01 P1-3 新建按钮卡死 | 已修（R458） | 不计 |
| 01 #7 布局防抖丢尾 | 已修（R497 P0-8） | 不计 |
| 01 #14 重命名不拦分隔符 | 在册未修 | 记 V4-3 重复 |
| 01 #16 ContextMenu role/工具条 aria | 在册未修 | 记 V14-1/V14-2 重复 |
| 11 ⑧ explorer 全量列示 | 有意设计已核 | 不计 |
| KNOWN_ISSUES 大电路冻结 | **半解**：displayOn 段已根治（R483 分帧）；构造器残余 8.4s/万器件（R473 场实测） | 记 V13-1（修正版口径） |
| 10 §五 切分终端遗留 | 在册 | 并入 V6-1 |

## 六、修复排期建议

1. **V13-1 残余半**：构建期两段诚实文案（立即可做）＋ patch _makeGraph 分帧（产品级决策，三份 bundle 同步）
2. **V2-1 chord 状态机**：解锁 VS Code 键位全族（Ctrl+K ×*）＋顺手修 V2-2（Ctrl+N）
3. **V1-1/V1-2**：四菜单＋键位提示列（最直观形差）
4. **P2 归批**：键位跳转族 V2-3/4 → 搜索 V5-1/2 → 终端 V6-1/2 → 格式化 V3-1 → 无障碍 V14-1（一处修四处）
5. **P3 按随手修归批**：V1-6/V3-3/V5-4/V6-4 等小件先行；V15-1/V7-1 产品裁决
