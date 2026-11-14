# R466 修复报告 B：底面板/侧栏四件套（②设置 VS Code 形／③编译输出进输出 tab／④大纲图标／⑦缩进／⑧全量列示）

> 修复代理：R466-B · 分支 `agent` · 盘上现读（工作树含并行在岗代理的未提交改动，见 §六）
> 范围纪律：只动 `src/app/`、`src/components/` 的 UI 文件 ＋ `src/i18n/en.ts` ＋ `tests/unit/ideShell.test.ts`；⛔ src-tauri、⛔ docs/_openItems、⛔ 其他闸——全程未越（`src/canvas/SettingsPanel.tsx` 一行未改，见 §二）。
> 闸随行：`tests/unit/ideShell.test.ts` 新增 `describe('R466·B：底面板/侧栏四件套…')` 五格（源钉＋全壳 codicon 名册审计尺）；en 新键两颗。

## ④ 侧边的大纲完全看不到图标

**病根（真机可复现的实锤）**：活动栏「大纲」钮用的是 `codicon-symbol-outline`——**这个 glyph 在本项目锁定的 `@vscode/codicons@0.0.46-24` 名册里根本不存在**（包 css 无 `.codicon-symbol-outline:before` 规则，`codicon.csv` 全表 grep 无 "outline"）。没有 `:before content` 的空 span ＝ 宽度为零的隐形按钮：R455 加上这颗活动栏钮起，它一直渲染成**空槽**——用户「侧边的大纲完全看不到图标」的正主。

取证链（三件独立证据）：① 包 css 755 条 `:before` 规则里逐名核对缺这一颗；② vite dev 起窗＋浏览器实点：`getComputedStyle(钮内 .codicon, '::before').content` 码点为 `[110,111,110,101]`（字面 "none"，即无规则命中）——同屏其余钮码点都是 PUA 区真 glyph（如 file-code＝U+EAE9）；③ 截屏活动栏：大纲槽位空白。图标字体本体（`@font-face codicon`＋ttf 资产）在 dev 与 build 产物里都完整在场（`document.fonts.check('16px codicon')`＝true、`dist/assets/app-*.css` 含 @font-face＋emit ttf）——**字体链没病，病的只是这一个名字**。

**修法**（`src/app/IdeShell.tsx`）：大纲钮换名册里真有的 `codicon-list-tree`（大纲树同形，BottomPanel 分组钮已在用），死名就地注 why。**加一道防复发尺**（ideShell.test ④格）：递归扫 `src/app`＋`src/components` 全部 ts/ts，把每一处**字面** `codicon-XXX` 逐一对照包 css 的 `:before` 规则——名册外 glyph（渲染空槽）当场红。本轮全壳审计结果：除这颗外**零缺名**（树行 file-code/folder/file/json/markdown/circuit-board、大纲行 symbol-module/function/method 全部在册）。

## ⑦ 左侧边栏文件的层级结构缩进依旧有问题

**病根**（`src/app/UnifiedTree.tsx` ＋ `src/app/ide.css`）——indent=16（R455 K1）本身在生效（arborist RowContainer 对每行落 `paddingLeft: indent*level` 内联样式，dist 实读），用户看到的「层级不清」是两件**视觉层**的事叠加：

1. **文件行不占折角列**：目录行渲染 `[chevron][folder 图标][名]`，文件行只有 `[文件图标][名]`——同一层里文件图标顶在 x=16*level（父行 chevron 的位置），文件夹图标却在 x=16*level+18。子文件图标比父文件夹图标**靠左**，层级看起来歪；
2. **没有缩进引导线**：VS Code explorer 每层一条 1px 竖线（indent guides），没有它，多层嵌套只剩空白距离，扫一眼分不清「第几层」。

**修法**（对照 VS Code explorer 形）：
- **叶行 twistie 占位**（UnifiedTree renderRow）：文件行在图标前渲染一颗 `ide-chevron ide-chevron-leaf` 占位 span（与真 chevron 同类同名同 margin，CSS `visibility:hidden`＝**空着但占位**）——文件图标与文件夹图标从此同列（VS Code 同款）。
- **缩进引导线**（renderRow＋ide.css `.ide-indent-guide`）：每行按自身层级渲染 `level` 条绝对定位 1px 竖线，`left = 16*i + 8`（i=0..level-1，即每层 16px 带的中央——与 VS Code 引导线落点同位）；`pointer-events:none`＋`position:relative` 挂 `.ide-node`。虚拟化树天然只画可见行，零额外账。
- `indent={16}` 原样在场（测试钉防回潮）。

## ③ 编译输出信息也不在终端（底面板「输出」tab）

**现形（盘上逐环核过）**：数据链在 HEAD 已闭环——画布侧 `useHostCompile` 编译收口 `hostFire(appendOutput(result.yosysLog))`（桌面宿主 `append_output_at` 原文追加 `.vv/logs/compile.log`）＋同一收口 dispatch 窗口事件 `vv-compile-done`；BottomPanel「输出/编译」通道读 `bridgeCompileLogSnapshot().log`（`data-workbench-panel-log` 的 pre 渲染体在册）并在 `vv-compile-done` 时重读留档。缺的那口是**竞态保险**：留档 RPC（hostFire→动态 import vscodeHost 那拍）与完成枪事件同窗竞发，读档若赶在留档落盘前，「输出」tab 那一轮就还是旧档（首次编译＝空脸），直到手动刷新。

**修法**（`src/app/BottomPanel.tsx`）：完成枪处理器记下读档前后的 `archivedAt`（留档文件 mtime 秒），**没前进＝可能读早了 → 400ms 后单发补读一次**（`archivedRef` 判据；档已前进/用户手点刷新/再编译各有自己的一枪——单发非循环，⛔ 轮询纪律不破；计时器随 effect 收尾摘除）。增量流式更新（编译中的逐行 onLogLine）的推送源在 `src/canvas/useHostCompile.ts`（本刀⛔范围）——完成时整份日志落档进 tab 的链路已由本保险兜稳。
**边界如实记**：`#sb` 独立模式（browserHost）`appendOutput` 是显式 no-op、桥不在——该模式本来就没有 fs 留档，「输出」tab 空脸照实说（与本刀无关的产品边界）。

## ⑧ 资源管理器建议改成不屏蔽其他类型文件

**核尸结论：HEAD 已是全量，无筛可改**。三环证据：① 数据源＝`bridgeChildrenOf`（R387 懒树）——desktop.ts 契约注原话「全量不排除：.json／node_modules／隐藏档等一切照交（listSources 的编译域界在这颗**不适用**）」；② explorer 档（IdeShell `key="tree-u"` 挂载）**不带 `fileFilter`**（src/doc 两档才各筛编译域/.djs）；③ UnifiedTree 的 `fileFilter` 本身也只滤**文件**（目录恒显示）、缺省全量，且点击分流只按 `.djs` 分文档格/编辑器格——域外文件（.json/.md/无后缀）照列照开（正文走 R388 `readAnyText` 通道）。
**随行钉**（ideShell.test ⑧格）：childrenOf 桥＋全量契约注＋tree-u 无 fileFilter＋树侧目录恒显示/点击不拦，四处源钉防回潮。

## ② 设置面板也完全不像 vscode

**现形**：R456 后面板已有搜索框＋分类分组＋行级写回，但形态还是「右上角 480px 浮卡」——与 VS Code「设置开成一整面编辑器」的形差着最后一层。且并行在岗的 R466⑥ 刀正给 `src/canvas/SettingsPanel.tsx`（本刀⛔碰）长**面板自带的**左栏分类聚焦导航（`data-workbench-settings-cats`，过滤形＋计数）。

**修法**（新件 `src/app/SettingsWorkbench.tsx` ＋ IdeShell 挂载 ＋ ide.css）——**改形不改体**：
- **编辑器形**：设置打开＝一整面居中的「设置编辑器」（1060×700 壳，遮罩居中）——⛔ 右上浮卡。IdeShell 以 **children 组合**把画布侧 SettingsPanel 整颗递入（`key=status.projectRoot` 换代重挂语义**原地不动**——windowOpenMode ⑧ 钉的形态原样保住，那把尺没碰就绿）；
- **面板摊平**：ide.css 用 `position:static !important` 等 !important 覆写把面板自身的浮动内联盒（absolute right/top/width）在壳内就地摊平成右栏满幅——样式表 !important 赢内联非重要声明，**SettingsPanel 一行未改**（画布页 SettingsDock 两块脸原样）；
- **左分类导航（TOC）**：本壳出 VS Code Settings TOC 形（「全部」＋ settingsGroups 八族，族名渲染期 `t(g.label)`，图标全部取名册真 glyph）；点分类＝面板体内滚到该族组标题（`settings-group-*`/`set-window-open`/`eset-section` 现成 testid 就是锚，锚缺席＝诚实 no-op）；滚动跟拍高亮当前族（onScrollCapture——scroll 不冒泡，React 捕获段照收）；
- **双导航让位**：面板本体自带的左栏分类（⑥ 刀）在场时，本壳 TOC 由 CSS `:has([data-workbench-settings-cats])` **整栏让位**（滚动范式与过滤范式二选一，⛔ 两栏导航同屏打架）——CSS 探测零 JS，两刀的产物无论谁先落地都不打架；
- **活闸 testid 家族一颗不动**（p91/r195/r245/r339 的 `settings-panel`/`settings-search`/`set-*`/`eset-*` 活锚全在面板自身）——真机活闸照跑。
- en 新键：`'设置分类'`、`'全部设置'`。

浏览器实点验证（dev 起窗）：壳 1060×672 居中、面板摊平满幅（static, 858px）、TOC 九项带图标渲染、当前族亮底；同屏确认活动栏大纲钮 glyph 已出（U+EB8E list-tree）。

## 闸随行（tests/unit/ideShell.test.ts 新 describe「R466·B」五格）

- **⑧格 全量列示钉**：childrenOf 桥＋全量契约注＋tree-u 无 fileFilter＋目录恒显示＋点击只按 .djs 分流。
- **④格 大纲图标钉**：`codicon-list-tree` 正主＋`codicon-symbol-outline` 死名反钉＋**全壳 codicon 名册审计尺**（递归扫 app/components 全部字面 glyph 逐一对照包 css——名册外图标当场红）。
- **⑦格 缩进/引导线钉**：indent=16 不回潮＋叶行占位＋引导线几何（left=16*i+8）＋css 三件（.ide-indent-guide／.ide-node position:relative／.ide-chevron-leaf）。
- **③格 输出数据源钉**：bridgeCompileLogSnapshot 数据源＋`data-workbench-panel-log` 渲染体＋完成枪监听＋archivedAt 判据＋400ms 单发补读＋链路上半段（useHostCompile 的 appendOutput/事件 dispatch 调用点源钉——画布文件本刀只读）。
- **②格 设置形钉**：children 组合＋TOC 名册驱动＋渲染期 t()＋window/editor 锚分流＋IdeShell 双挂载形态（Workbench 包面板、换代键原地）＋活闸 testid 在册＋css 三件＋:has 让位＋en 新键。

## 验证读数（本刀收口时，终跑）

- `npx vitest run tests/unit/`：**225 文件 / 2607 颗全绿**（含本刀新五格与被本次改形波及的 windowOpenMode ⑧——children 组合让其原钉不动即绿）。
- `npx tsc --noEmit`：**rc=0**。
- `pnpm build`（tsc && vite build）：**rc=0**；产物核验：app css 含 `.ide-indent-guide`/`.ide-settings-shell`/`.ide-chevron-leaf`/`:has([data-workbench-settings-cats])`，app js 含 `data-workbench-settings-shell` 与 `codicon-list-tree`。
- 浏览器实点（dev）：④图标/②设置形两刀已上屏核验（见各节）。
- 过程记录：收口中途并行在岗代理有两处红（`tests/unit/canvasPartSource.test.ts` 未跟踪新文件语法错、i18n 完备性格缺并行刀新句的英文项）——均为共享工作树上**并行刀的在途态**，本刀⛔代补（各刀随迁自己的 en 键＝项目纪律；代补撞键＝英文表重复键闸另红）；并行刀落笔后终跑已自愈，全程本刀未越界代修。

## §六 共享工作树并行在岗（如实记）

收口时工作树含多把并行 R466 刀的未提交改动（画布部件源、交互四修 C 刀、设置面板 ⑥ 左栏分类聚焦等）。本刀与 ⑥ 刀同面（设置页）的分工已在 §二「双导航让位」收拢：⑥ 的面板内建导航在场＝本壳 TOC 由 CSS `:has()` 让位，两范式⛔ 同屏打架；⑥ 若缺席，本壳 TOC 独立扛左栏分类导航。
本刀改动清单：`src/app/SettingsWorkbench.tsx`（新）、`src/app/IdeShell.tsx`、`src/app/BottomPanel.tsx`、`src/app/UnifiedTree.tsx`、`src/app/ide.css`、`src/i18n/en.ts`、`tests/unit/ideShell.test.ts`。
