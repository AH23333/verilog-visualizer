# R466 A · UI chrome 三件套修复报告（用户验收①③⑤⑥）

- 代理：R466 修复代理 A（AI 球去除／设置钮重定位／顶部菜单扩展）
- 分支：agent（HEAD 盘上现读；同树有并行代理在岗，见「与并行刀的协作」节）
- 日期：2026-11-14
- 验证读数：`npx vitest run tests/unit/` 225 档 **2611/2611 全绿** · `npx tsc --noEmit` **rc=0** · `pnpm build` **rc=0**（✓ built in 26.59s）。⛔ run-all 未跑（按任务令）。

---

## 一、用户原话与落点

| 验收 | 用户原话 | 真身（盘上探明） | 本刀处置 |
| --- | --- | --- | --- |
| ① | 「AI球还是没有去掉」 | 画布格（壳内 CanvasPanel 挂的 CanvasApp）右上浮动圆形 AI 钮（`data-testid="agent-entry"`，点开 ChatPanel 浮层） | 壳内画布格**摘除**（`embedded` 门控）；AI 功能走壳 AI 面板（活动栏/「查看」菜单/命令面板三路同一颗） |
| ⑥ | 「左下角设置按钮点击后的功能栏被遮挡，建议把设置按钮放到顶部菜单栏」 | 左下角那颗＝**活动栏齿轮**（`data-workbench-open-gear`，活动栏底部）。遮挡根因＝齿轮贴窗底，菜单从锚点向下开、被底缘夹剩几十像素 | 三路收口：a) 顶部菜单首选项族摆全（「文件」组里 设置〔A2 既有〕＋**键盘快捷键入列〔本刀〕**）；b) 齿轮菜单遮挡由 **R466 交互四修⑩（并行刀）** 的翻转引擎收（下溢出＝翻到锚点上方），A 刀钉其消费面；c) 壳内画布/文档格自带的 SettingsDock 浮钮一并摘除（`embedded` 门控） |
| ⑤ | 「顶部菜单栏太简陋，缺少更多功能」 | 顶部只有 文件(F)/查看(V) 两颗 | 扩四颗：**终端(T)**／**帮助(H)** 新增；文件(F) 补 **新建文件／新建文件夹**；每颗都是真通道（见下） |
| （⑥ 附） | 设置面板样式向 VS Code Settings UI 靠 | 左栏分类＋行面 | SettingsPanel 增**左栏分类聚焦**（名册派生＋同一颗判官；与 R466② 的 SettingsWorkbench 三栏形壳按 `:has()` 让位协议组合，见「协作」节） |

## 二、修复内容（按文件）

### ① AI 球摘除
- `src/canvas/CanvasApp.tsx`：新增 `embedded?: boolean` prop（IdeShell CanvasPanel 递入）。三处门控——浮动 AI 球、ChatPanel 浮层、SettingsDock 浮钮全部 `!embedded` 才渲染：**壳内画布格不再有浮球/浮钮**；独立画布页（index.html 那扇，活闸 boot 面）两脸照旧。
- `src/app/IdeShell.tsx`（CanvasPanel）：`<CanvasApp … embedded />`。
- 为什么用 `embedded` 门控而非整段删除：`tests/unit/tauriMirror.test.ts ①-j` 的源钉要求 `CanvasApp.tsx` 内含 `data-testid="agent-entry"` 字面（R344 在案的在册钉），本刀任务令⛔ 碰其他闸——门控是既兑现用户验收（壳内看不见）又不断活闸锚纪律的合缝刀。反钉随行：`isDesktopShell() && chatOpen`（缺 embedded 的旧形）不得回潮。

### ⑥ 设置入口重定位
- `src/app/commands/definitions.ts`：`workbench.openKeyboardShortcuts` 入列「文件」组（`menu: { group: 'file', order: 41 }`）——与 `settings.open`（order 40，A2 既有）相邻＝**首选项族完整上顶栏**（VS Code File▸Preferences 形）。左下角齿轮不再是设置的唯一入口。
- `src/canvas/SettingsDock.tsx`：**本体零碰**（`data-testid="settings-entry"`＝r164/r195/r245/r339/r92 五道活闸的 boot marker/点击锚，gateAnchors 台账在册）；摘除动作全部发生在壳内挂载面（embedded 门控，见上）。
- `src/doc/DocApp.tsx`：同款 `embedded` 门控（`{!embedded && <SettingsDock top={56} />}`）；`src/app/IdeShell.tsx`（DocPanel）递 `embedded`。
- 齿轮菜单遮挡的正主修＝R466 交互四修⑩（并行刀已落盘：ContextMenu 挂载拍实测＋下溢出翻上方）；A 刀钉「齿轮菜单仍走同一张 ContextMenu 皮」（⛔ 另造菜单皮）。
- `src/canvas/SettingsPanel.tsx`：左栏分类聚焦（VS Code Settings 分类栏形）——`SETTINGS_GROUPS` 派生名册（真有行的组才摆，⛔ 空组冒充）＋ `settingsGroupOf` 同一颗判官过滤＋每族行数实数（窗口/编辑器两族念 `VV_WINDOW_OPEN_MODE`/`EDITOR_SETTING_SPECS` 名册长度）；聚焦窗口/编辑器时折叠表区让位、对应独立节亮起；ignored／姿态区只在「全部」档摆（问题清单⛔ 藏）。新锚一律 `data-workbench-settings-cats`／`data-workbench-settings-cat={id}`（⛔ data-testid 新增——TID_PIN 纪律）；既有活闸 testid 家族一颗未动。

### ③⑤ 顶部菜单扩展（每颗真通道，⛔ 假菜单项——R359 教训）
- `src/app/TitleBar.tsx`：菜单扩四颗（文件(F)/查看(V)/**终端(T)**/**帮助(H)**）；`menuAccessKey` 扩 **Alt+T/Alt+H**（括注兑现腿，键位表 Alt 系无冲突）；←→ 对开扩到 terminal⇄help（file⇄view 旧钉原样保留——a11ySurface 源钉）；`MenuId` 类型出四组。
- `src/app/commands/registry.ts`：`MenuGroup = 'file' | 'view' | 'terminal' | 'help'`（`MenuPlacement.group`/`menuDefs`/`menuProjections` 同扩）；CommandContext 增六颗**可选**成员（`newTerminal`/`explorerNewFile`/`explorerNewFolder`/`openGettingStarted`/`openReadme`/`showAbout`——可选＝commandRegistry 单测假 ctx 不必逐颗补，R466⑪ 先例同款）。
- `src/app/commands/index.ts`：`toMenuEntries` 收 `MenuGroup`。
- `src/app/commands/definitions.ts` 新命令六颗：
  - `terminal.new`（终端组 order 10）→ IdeShell `newTerminalPanel`：开底面板切终端 tab（boot 自开第一颗＝**bridgeTermOpen 真通道**，「面板开＝有终端」既有语义）；面板已在终端 tab＝派 `vv-term-new` 窗口事件让 TerminalPanel 真开一颗（同一颗通道）。
  - `explorer.newFile` / `explorer.newFolder`（文件组 order 26/27，`when: !!ctx.projectRoot`——无工程时不摆死项）→ IdeShell `openExplorerOp`：侧栏开到 explorer 档＋信封递 tree-u；`src/app/UnifiedTree.tsx` 新 `externalOp`/`onExternalOpDone` 信封通道——树把**同一颗 opReq 主人**接走（节头动作钮同形，`ExplorerOps openNamePrompt` 复用，⛔ 第二套新建流程）；tick 挡重放（StrictMode 双 effect/换档 remount ⛔ 再弹一次输入框），落枪即回执清信封。
  - `help.gettingStarted` / `help.readme`（帮助组 order 10/11）→ `requestIdeOpen({ kind: 'src', path: 'docs/GETTING_STARTED.md' | 'README.md' })`（IdeShell openSource 同一颗主人，根上两份文档真在盘上）。
  - `help.about`（order 20，分隔线前）→ `showNotice` 一句话上屏，版本念根 `package.json` 真值（`import pkg`——版本唯一主人，⛔ 手抄一份再养漂移）。
- `src/app/TerminalPanel.tsx`：接 `vv-term-new`（ref 现读最新 `newSession`——闭包⛔ 焊旧 tabs）；面板刚挂载那拍收不到事件＝boot 自己开第一颗，两拍都真。
- `src/app/IdeShell.tsx`：ctx 六颗接线＋信封态＋`newTerminalPanel`。

### i18n
- `src/i18n/en.ts` 新键八颗（全部有使用点，完备性闸双向咬着）：`终端(T)`/`帮助(H)`/`帮助`/`使用指南`/`打开 README`/`关于`/`全部`/关于句（带 `{v}` 插值）。

## 三、闸随行（`tests/unit/ideShell.test.ts` 追加 describe「R466 A」四格）

1. **① AI 球摘除钉**：三处 embedded 门控＋壳侧两格递入＋独立页两锚照旧（`agent-entry` 源钉〔tauriMirror ①-j 同口径〕＋`settings-entry` 活闸锚）＋旧形反钉（`isDesktopShell() && chatOpen` 缺 embedded＝红牌）。
2. **⑥ 设置入口钉**：首选项族两颗都在「文件」组（40/41）＋齿轮钮锚/aria 原样（a11ySurface 源钉不破）＋齿轮菜单与全壳同一张菜单皮。
3. **③⑤ 菜单新项钉**：四组菜单型（registry/index/TitleBar 三处投影面）＋六颗命令 id＋组位＋Alt 访问键＋三条真通道腿（`vv-term-new` 派发/接听两端、explorer 信封递入/落枪/回执、帮助两档 requestIdeOpen 路径、`APP_VERSION = pkg.version`）。
4. **⑥ 设置面板分类栏钉**：`settingsGroupOf` 同一颗判据＋`SETTINGS_GROUPS` 派生＋聚焦态＋`data-workbench-settings-cats` 锚（亦是 R466② `:has()` 让位机制的探测面）＋⛔ data-testid 新增反钉＋既有活闸 testid 一颗不动＋en 新键。

## 四、与并行刀的协作（同树多代理，零冲突收口）

- **R466②（SettingsWorkbench）**：盘上在岗——壳级设置已挂三栏形壳（`src/app/SettingsWorkbench.tsx`，IdeShell `settingsOpen` 遮罩改挂它、面板整颗 children 组合）。其头注与 ide.css 都为「R466⑥ 并行刀」的**面板自带左栏分类**预留了 `:has()` 让位协议（探测面＝`data-workbench-settings-cats`）——A 刀的分类聚焦正是那颗 anticipated 面，两范式按协议二选一（壳内本壳 TOC 让位、聚焦过滤在场），零打架。
- **R466 交互四修（⑨⑩⑪⑫，另 describe）**：⑩ 的 ContextMenu 挂载拍实测＋下溢出翻转＝齿轮菜单遮挡的正主修；A 刀撤回了自建的 `above` prop 初版（与其钉死的 `const vy = …` 字面冲突），钉「齿轮消费同一张皮」为界。
- **R465（部件绑定全链）**：CanvasApp/DocApp 的盘上未提交改动（partSource 挂载）原样保留，A 刀 surgical 编辑不碰其面。
- **代笔修复三处**（并行代理 WIP 阻塞全绿闸，最小修复＋留注，语义逐字不变）：
  1. `tests/unit/canvasPartSource.test.ts` L101：多出一颗 `)`（TS1005/TS1128＝整档解析失败）——摘一颗括号；
  2. 同档 `readText`/`readMetaTable` 假桥：`boom()` 的 never 收窄在 async 箭头返回位不生效（TS2322）——内联 `throw new Error('host bridge absent')`（同句报错）；
  3. `src/app/SettingsWorkbench.tsx`：`onClose` 收下未用（TS6133）——接 **Esc 关设置编辑器**（真实消费，VS Code 同款键盘出口）。

## 五、边界与遗留（下一刀候选）

- 独立画布页（index.html）的浮球/浮钮仍在（活闸 boot 面＋tauriMirror 源钉在册）——若要**全量**摘除，需先与 tauriMirror ①-j 源钉改判联动（本刀任务令⛔ 碰其他闸，故走门控）。
- SettingsPanel 仍为浮层盒（画布页 480→640 宽）；完整「设置编辑器 tab 形态」的最终归宿＝R466② 三栏形壳的下一刀（壳内已到位）。
- 帮助族现三颗（使用指南/README/关于）；「检查更新」一类需要宿主真通道（⛔ 编假链接）。
- 顶部菜单「终端(T)」现一颗（新建终端）——后续可挂「切分终端 `」等宿主已有的真通道项。

## 六、修改文件清单（全绝对路径）

源码：
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\TitleBar.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\commands\registry.ts`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\commands\index.ts`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\commands\definitions.ts`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\IdeShell.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\UnifiedTree.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\TerminalPanel.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\app\SettingsWorkbench.tsx`（代笔：Esc 接线）
- `D:\Visual Studio Code\Something\verilog-visualizer\src\canvas\CanvasApp.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\canvas\SettingsPanel.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\doc\DocApp.tsx`
- `D:\Visual Studio Code\Something\verilog-visualizer\src\i18n\en.ts`

闸与代笔：
- `D:\Visual Studio Code\Something\verilog-visualizer\tests\unit\ideShell.test.ts`（追加 R466 A describe 四格）
- `D:\Visual Studio Code\Something\verilog-visualizer\tests\unit\canvasPartSource.test.ts`（代笔：语法/型面两处最小修复，R465 WIP）

⛔ 未碰：`src-tauri/**`、`docs/_openItems`、其他闸档（tauriMirror/gateAnchors/uiConsistency/a11ySurface/commandRegistry/uiSurface 等全部原样绿）。
