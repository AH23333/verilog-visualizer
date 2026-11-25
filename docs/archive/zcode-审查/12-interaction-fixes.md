# R466 修复报告 C：交互四修（⑨注释双框／⑩右键偏移／⑪侧栏换位／⑫Ctrl+F 串台）

> 修复代理：R466-C · 分支 `agent` · 盘上现读（工作树含并行在岗代理的未提交改动，见 §五）
> 范围纪律：只动 `src/components/`、`src/app/` 的 UI 文件 ＋ `src/i18n/en.ts` ＋ `tests/unit/ideShell.test.ts`；⛔ src-tauri、⛔ docs/_openItems、⛔ 其他闸——全程未越。
> 闸随行：`tests/unit/ideShell.test.ts` 新增 `describe('R466：交互四修…')` 四格（源钉＋旧形红牌）。

## ⑨ 沙盒注释编辑时拖动界面出现两个文本框

**病根**（`src/components/SandboxCanvas.tsx`）：注释编辑 overlay 是一颗按当帧 `getBoundingClientRect` 落位的 HTML textarea（绝对定位盖在便签上，初始与 SVG 便签完全重叠所以看着只有一个）。拖画布（右键平移 `onPanMove`）、滚轮/Ctrl+滚轮（`onWheel`）、拖器件（cell 拖拽 `onMove`）走的都是 joint 的 `translate/scale`——**不触发 React 渲染**；而平移起手的 mousedown 被 `preventDefault`（`onPanDown`），焦点不迁移＝textarea 的 `blur` 压根不响。结果：便签跟着画布走、编辑框钉在原地＝「两个文本框」。

**修法**（同文件）：
- 拖动一开始就收编辑态：大 effect 里新增 `closeNoteOnDrag()`（走 `commitNoteRef.current()`，**提交草稿**而非丢弃），挂在三处移动起点——`onPanMove`（平移第一拍）、`onWheel`（先于缩放/平移分支）、拖器件 `onMove` 第一拍（含拖正在编辑的那颗便签本体）。
- 同步镜像＋同步闸：`noteEditRef`/`noteDraftRef` 让大 effect 闭包读得到每拍变的编辑态（零陈旧）；`commitNote` 改为 ref 驱动并**先清 ref 再动 state**——同一拍里「拖动关」与浏览器补发的 blur 两条路都到也只提交一次（⛔ 双 commit 双入撤销栈）。
- 同一时刻只有一个编辑实例＝`noteEdit` 单槽：`startNoteEdit` 再进编辑＝顶掉旧槽＋ref 同步置位。

**刻意没修的残余**（如实记录）：便签的 8 颗缩放手柄拖拽住在 `src/lib/annotationCell.ts`（本轮⛔范围），「编辑中拖手柄」一途 overlay 仍会不同步，直到下一次 blur——主报障路径（拖动界面）已闭环。

## ⑩ 沙盒画布右键菜单位置偏移

**病根**（`src/components/ContextMenu.tsx` × `src/app/ide.css`）：菜单 x/y 是 `clientX/Y`（**视口系**），但桌面壳 `.ide-panel-host` 带 `contain: layout`（ide.css 有意为之——让画布浮钮等 fixed 悬浮件锚回面板盒），而 `contain: layout` 会把 fixed 后代的**包含块**从视口拉回面板盒。菜单挂在面板里（沙盒/编译画布格）时 `left/top` 直接吃视口坐标＝差出「面板原点到视口原点」那一段（活动栏＋侧栏＋标题栏的偏移）。挂壳根的菜单（齿轮/TabMenu）没有 contain 祖先所以不偏——这就是「只有画布右键偏移」的原因。

**修法**（`ContextMenu.tsx`，全部挂载拍实测，⛔ 渲染期猜）：
- **包含块补偿**：`useLayoutEffect` 先按 x/y 原样落位一帧，量「渲染位 − 期望位」＝包含块视口原点（cb 偏移）；落位换算 `cssLeft = 视口期望位 − cb 偏移`。无 contain 祖先时 cb 偏移＝0，行为与普通 fixed 完全一致——四处调用方（SandboxCanvas/ExplorerOps/TabMenu/齿轮）零改动共享。
- **边界翻转（VS Code 同款）**：右溢出＝整块翻到光标左侧（`vx`），下溢出＝翻到光标上方（`vy`），翻完仍装不下夹回视口（8px 边距）。
- **超长菜单**：先把 maxHeight 放开到视口高度量自然高再落位（旧 `items.length × 52` 估算与 `MENU_W=280` 渲染期夹紧退役——后者就是本轮的偏移正主之一）。
- 测量期暂时压掉 `animate-scale-in` 入场动画（transform 会污染 `getBoundingClientRect`），量完放行；`useLayoutEffect` 先于上屏，无跳闪。
- 菜单键盘链（`menuKeys.nextMenuIndex`／焦点还原）原样保留（a11yKeyboard 闸继续咬）。

## ⑪ 侧栏要能换到右边

**修法**（`src/app/IdeShell.tsx` ＋ `src/app/ide.css` ＋ 命令表 ＋ en）：
- 状态：`sideRight`（缺省 false＝左），localStorage 记忆键 `vvh.wb.sidePanelLocation`（VS Code `workbench.sidePanel.location` 同款语义；读不出＝左，⛔ 异常炸壳）。
- 应用面：`.ide-body` 追加 `ide-body-right` 类 ＋ `data-side-location="left|right"` 数据锚；CSS（ide.css 新一族）`flex-direction: row-reverse` ＝ **活动栏跟着侧栏走**（VS Code 同款：侧栏在右＝活动栏也在右），侧栏/活动栏描边换边、宽度手柄换到侧栏**左**缘。
- 拖宽换手随位：`onResizeMove` 右位＝`window.innerWidth - clientX`（手柄在左缘、侧栏右缘贴窗缘），左位照旧 `clientX - 48`。宽度域（170–480）与记忆键两态共用。
- 命令面板／菜单：`view.sidePanelLocation`（「侧栏位置：切换左/右」，视图组，勾态＝侧栏在右）——`definitions.ts` 在册、`registry.ts` 的 `CommandContext` 加**可选** `sideRight`/`toggleSideLocation`（可选＝commandRegistry 单测的假 ctx 不必逐颗补）；主人＝壳内 `toggleSideLocation` 一颗。
- 状态栏/标题栏在 `.ide-body` 之外横贯全宽，两态通用，⛔ 另起炉灶。
- en 新键：`'侧栏位置：切换左/右': 'Side Bar Location: Toggle Left/Right'`。

## ⑫ .djs 关了搜索框，.v 里却出现搜索框

**病根**（`src/components/SandboxCanvas.tsx`，审查① #9/审查③ 的在册发现）：
1. **无 pane 门控**：`onKey` 是 document 级监听，Ctrl+F 直接 `setPartSearchOpen(true)`——沙盒格与源码格并存（分栏）时，焦点在别格按 Ctrl+F 弹的是沙盒部件搜索；而 `PartSearchDialog` 是 `fixed inset:0`、z-3000 的盖脸层＝「.v 里出现搜索框」。
2. **单例注册覆盖制**：`partSearchRegistry` 全局单例「最后注册者赢」——沙盒与编译画布并存时谁后挂载谁顶掉对方，弹窗经 `registry.get()` 就可能搜到**别的格的 paper**。

**修法**（`SandboxCanvas.tsx`，判定件复用 `partSearch.ts` 主人，⛔ 组件里再写 if）：
- Ctrl+F 臂改走 `isCanvasFindKey({…}, paneHereRef.current)`——判定不吃就不 `preventDefault`（Monaco/浏览器照旧）。审查① #9 的正主收口。
- **本格自管源**：`partSource` 挂 `partSourceRef`，弹窗 `getSource={() => partSourceRef.current}` 就近吃本格 paper；⛔ `partSearchRegistry` 全部退出这颗文件（注册与注销都摘——覆盖制的注册端拔掉，全局总线归编译模式 `Canvas.tsx`/`CanvasApp` 一族自用）。卸载时 `partSourceRef.current = null`（identity 纪律同 unregister）。
- **pane 门控的就近代理**：dockview 的 `api.isActive` 到不了这层（`DocApp` 是中转，⛔ 为一颗键位改它的形）——用 document 捕获段 `pointerdown`/`focusin` 探针记「最后一次落点在不在这颗沙盒根」（`paneRootRef`＝组件渲染根，含沙盒侧栏/工具条；纯记账 ⛔ stopPropagation）。初值 true＝扩展壳 webview 单文档（旧行为照旧，等价 `isCanvasFindKey` 的 undefined 档）。

## 改动文件清单

| 文件 | 内容 |
|---|---|
| `src/components/SandboxCanvas.tsx` | ⑨ 关编辑三钩＋同步镜像/同步闸＋单槽；⑫ Ctrl+F 门控＋本格自管源＋pane 探针（`partSearchRegistry` 退出本文件） |
| `src/components/ContextMenu.tsx` | ⑩ 挂载拍定位三件套（包含块补偿/边界翻转/自然高实测），旧估算夹紧退役 |
| `src/app/IdeShell.tsx` | ⑪ `sideRight` 状态＋持久化＋`ide-body-right` 类＋数据锚＋拖宽换手＋ctx 两字段 |
| `src/app/ide.css` | ⑪ `.ide-body-right` 一族（row-reverse/描边换边/手柄换边） |
| `src/app/commands/definitions.ts` | ⑪ `view.sidePanelLocation` 在册 |
| `src/app/commands/registry.ts` | ⑪ `CommandContext` 可选 `sideRight`/`toggleSideLocation` |
| `src/i18n/en.ts` | ⑪ 新键 `'侧栏位置：切换左/右'` |
| `tests/unit/ideShell.test.ts` | 闸随行：R466 四格（⑨⑩⑪⑫ 源钉＋红牌）；⑤ 旧锚「拖拽实时夹紧」随 ⑪ 原地改判（why 就地注） |

## 验证（2026-11-14 盘上实录）

- **vitest**：`npx vitest run tests/unit/` → 2597/2599 过；`ideShell.test.ts` **126/126 全绿**（含本批 R466 四格）。3 个失败文件**全部是并行在岗代理的未完成工作，与本地无关**（证据与移交见 §五）。
- **tsc**：`npx tsc --noEmit` 仅余 §五 所列两处并行代理错误；**本批八颗文件零报错**（把在岗代理那颗语法坏档临时排除后实测，本批改动全部干净）。
- **vite build**：`npx vite build` rc=0（35.8s 成包）。`pnpm build`＝`tsc && vite build`，tsc 腿被 §五 的在档错误挡住——那两颗修掉即整链 rc=0。
- ⛔ run-all（按令未跑）。

## 五、并发撞车实录（移交主控对账，⛔ 本代理越界代修）

工作树内有**两组并行在岗改动**（均非本代理所出，全部未提交）：

1. **R465／#202 ⑯（partSource 挂载批，动 `src/canvas/CanvasApp.tsx`、`src/doc/DocApp.tsx`、未跟踪 `src/canvas/partSourceMount.ts`）**：其未跟踪测试档 `tests/unit/canvasPartSource.test.ts:101` 有**语法错**（`}), 'top.v'));` 多一颗右括号，应为 `}), 'top.v');`）——esbuild/tsc 直接拒解析，该档 0 test 可跑，`vitest tests/unit/` 与 `pnpm build` 的 tsc 腿都被它挡红。**一颗字的修法已给出，归该批代理自己收口**（本代理⛔碰其他闸）。
   与本批 ⑫ 的关系＝正交：他们挂的是 gateSystem 的「部件文件源」，本批摘的是 partSearch 的「搜索总线注册」——两颗源互不沾，`CanvasApp` 侧无需再动。
2. **R466②（设置三栏壳批，动 `src/app/IdeShell.tsx`〔SettingsWorkbench 挂装〕、`src/app/TitleBar.tsx`、未跟踪 `src/app/SettingsWorkbench.tsx`）**：
   - `TitleBar.tsx:149-150` 两个 tsc 错（`openPalette('terminal'/'help')` 实参型未随其菜单扩档收窄）；
   - 其新串「终端(T)」「帮助(H)」「设置分类」「全部设置」还没进 `src/i18n/en.ts` → i18n 完备性闸红；
   - `windowOpenMode.test.ts:129` 旧钉还认 IdeShell 里的 `SettingsPanel key={…}`（已被其换成 SettingsWorkbench）→ 该闸红。
   三处都归 ② 号批代理随批收口；本批与 ② 在 `IdeShell.tsx` 的同文件共写在盘上核过——两边改动都在（本批锚 ：1537/:1936/:2752，② 的挂装 ：110-113/:2960-2965），无互相覆盖。

## 六、「有意设计勿误修」边界重申

- `.ide-panel-host { contain: layout }` 是**有意设计**（fixed 悬浮件锚回面板盒）——本批 ⑩ 没有动它，改的是 ContextMenu 的坐标换算；撤掉 contain 反而会让画布浮钮浮出壳外。
- `partSearchRegistry` 本体（`src/lib/partSearch.ts`）与 `isCanvasFindKey` 判定件**一字未动**（⛔ lib 范围）；沙盒侧是「退出单例」而不是「改单例」——编译模式一族照旧走总线。
- 沙盒注释的「双击创建/二次编辑/贴字/缩放」语义全部保持（`startNoteEdit`/`commitNote` 的对 outline 的行为一字未改，只换了真源与闸位）。
