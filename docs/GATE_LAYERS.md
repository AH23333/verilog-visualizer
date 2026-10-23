# 闸门分层账（GATE LAYERS）

> 这颗文件回答一句话：**一条判据现在该在哪一层里判**。
> 迁移（片 3a→C4：拆 Tauri → 旧 React 单页退役 → `.djs` 归工作区真文档 → 编译归宿主推送）
> 把好几颗"浏览器里的主人"删掉了。主人的位置一变，闸门只有三种正当下落：
> **换层重锚 / 就地删除并说明 / 登记未验证**。⛔ 第四种：把已删的主人复活一次只为了让老锚点继续绿。

---

## ① 为什么要有这份账

旧形态里，浏览器页（`index.html`）自己管文件：`src/store/fileStore.ts` 存 `.v` 源码库
（localStorage 键 `verilog-viz-files`），点一下「编译」在页内跑 yosys，结果写回同一颗 store。
于是 `tests/` 下大批闸门把这三件事当成空气：

1. `page.evaluate(() => import('/src/store/fileStore.ts'))` 塞源码文件；
2. 读 `status === 'compiled'` 当判定；
3. 点 `button[title*="复制到沙盒"]`，然后回头读 `localStorage['verilog-viz-sandbox-files']`。

现在这三件事的主人分别变成了：

| 旧主人（已删/已迁） | 现主人 | 证据 |
|---|---|---|
| `src/store/fileStore.ts`（浏览器 `.v` 库） | 工作区真文件 + 宿主算闭包 | `extension/src/compilePanel.ts` 推 `{vvh:'push',op:'compile',files,topModule,…}` |
| 页内编译按钮 | 宿主命令 Ctrl+F5 / 编辑器标题栏 | `extension/package.json` 的 keybinding + menus |
| 复制到沙盒 = 写 localStorage | `host.copyToSandbox` → 工作区 `.djs` | `extension/src/dispatch.ts` 的 `copyToSandbox` 分支 |

⇒ 第 1、2 条是**换层**问题（编译本来就还在 webview 里跑，只是喂法变了）；
第 3 条是**分层**问题（落盘归宿主，渲染归沙盒画布，一条老判据里其实混了两层）。

## ② 五层与各自的驱动配方

| 层 | 判的是谁 | 怎么驱动 | 判定读什么 | 现用证人 |
|---|---|---|---|---|
| **U** vitest 无头 | 纯函数（lib / extension 侧算法） | `pnpm test`（`tests/unit/*.test.ts`） | 断言返回值 | 域界主人 `verilogDomain`、`rootRel`、`legacyMigration`、宿主桩 `extensionHost.test.ts` |
| **X** 扩展宿主仿真 | `dispatch` 的 RPC、命令、TreeView、自定义编辑器 | `tests/unit/extensionHost.test.ts` 里的 `vscode` 桩 + `boot({folders,seed})` | 桩上的 `vscode.state`（文件表、诊断、输出） | X8/C2/X19/X20 那一族 |
| **W** 编译画布（浏览器 `index.html`） | `CanvasApp` + `useHostCompile` 的真渲染 | `pushCompile(page, job)` 发宿主那份推送单 | **屏幕**：`__djsDebug` 器件数、`[data-canvas-notice]` 文字 | r42 L1 |
| **H** 宿主 RPC 截获 | 「点按钮到底交出去什么载荷」 | 点击**前**注入 `window.acquireVsCodeApi` 桩：`copyToSandboxCapture(page)` | 桩记到的 `req.method/args`（字节级）+ 告示条 | r42 L2、r12-export [F] |
| **S** 沙盒画布（浏览器 `gates.html`） | `SandboxCanvas` / 展开弹窗的真渲染 | `seedSandboxStore(page, files)` 播种后 `boot(page, '/gates.html')` | `__sandboxPaper` / `__innerPaper` / DOM | r42 L3＋r60/r68/r84/r122/r123 那一族 |

三条硬规矩（都是这轮踩出来的）：

- **W 层判定只许读屏幕**。⛔ 读 store 的状态字段——用户看得见的就是画布和告示条，
  store 绿而画布空白正是这批缺陷的原形。
- **H 层的桩必须点击前注入**。`getHost()` 的宿主探测**每次现读** `window.acquireVsCodeApi`
  （`src/lib/host/host.ts` 文件头形状 1）；模块加载期求值会把判据变成永远测不到 vscode 分支。
- **S 层的播种只当"宿主已落盘"的替身**，并且要在判据注释里写明白：字节来自 H 层的真截获，
  夹具⛔ 自己算第二遍。宿主那一步（写文件、重名 `(n)`、建目录表）另有 X 层的证人。

## ③ 一条老判据混了两层时怎么拆（r42 的样板）

`tests/r42-verify.cjs` 原来的「复制到沙盒」那一段同时判：字节对不对（载荷层）+ 画布画得好不好（渲染层）。
拆完是四段，22 PASS / 0 FAIL，读数 `.tmpbuild/r42_R154.log`：

| 段 | 层 | 判据 | 备注 |
|---|---|---|---|
| [A] [4a] [B] [6] [6b] [9a] | W | 编译出图 / 编译模式展开 / 三层钻取 | 推送单仿真，`topModule` 由夹具定根 |
| [P] [1] [2] [3a] [5a] | H | 点一次＝一次 `copyToSandbox`；载荷里每颗 part 有真坐标、无叠放、引脚形态/`groups`/`order` 随行 | **[P] 是新加的**：⛔ 让这一族静默空转 |
| [3a0] [4c0] [3b] [4b] [4c] [5b] [2b] [7] | S | 部件能打开、同名多实例都有内图、沙盒展开==编译模式展开、盒体宽高比、缩放三按钮 | [3a0]/[4c0] 也是新加的（"打不开"不能糊在"画错了"里） |
| [8] [9b] [10] | S+U 同页 | 跨文件绑定逐颗可解析 / 缺模块走 `MissingModulesError` / 无 pageerror、无 NaN | |

新增三颗证人不是为了凑数：老的那一段一旦"点不到按钮"就直接 FATAL，整条闸门读不到任何判定；
现在 [P] 会红名点出"没走宿主 RPC"，[3a0]/[4c0] 会红名点出"沙盒库里没这颗部件"，
后面的渲染判据才有意义。

## ④ 名册：73 颗闸门里谁还引用已删的 store

现读口径（脚本 `node -e` 直接扫 `tests/run-all.cjs` 的 `GATES` 数组 + 各 `.cjs` 原文）：

- `GATES` 总颗数 = **73**，清单里文件全部存在（缺件 0 颗）。
- 文中提到 `store/fileStore.ts` 的 = **23** 颗。
- 其中**真会炸**的 = **17** 颗：既有 `const { fileStore } = await import('/src/store/fileStore.ts')`
  的解构，又有点号成员调用 ⇒ 模块 404 时 `page.evaluate` 当场抛 ⇒ 整颗 FATAL。
- **只剩死代码**的 = **6** 颗：`r60-part-binding-gate` `r65-numbase-gate` `r68-fanin-gate`
  `r71-abort-port-gate` `r76-sparse-mux-gate` `r90-single-owner-gate`。
  前 5 颗的那一行长这样：`await import('/src/store/fileStore.ts').then(() => 1).catch(() => 0)`
  —— 当年为 vite 依赖预热写的，`.catch` 把 404 吞了 ⇒ 闸门照旧跑，但**这颗死引用会骗下一个
  读代码的人**（"原来 fileStore 还在"）；`r90` 的第 10 行是注释里点了已删文件的行号。
  ⇒ 待办：摘掉这 5 行预热 + 改掉 r90 那条注释（不改判据，只清幽灵）。

> ⚠ 上一轮我说过「24 of 73」——那是把 `tests/**` 全树（47 处引用）和 `GATES` 清单混了。
> 现读以本节的 23/17/6 为准。

### 17 颗真炸的按"该搬去哪一层"分类

| 目标层 | 闸门 | 它拿 fileStore 干什么 | 重锚配方 |
|---|---|---|---|
| **W**（推送单） | r37-verify r40-verify r43e-verify r44-verify r46-menu-parity r50-ui-sim r83-errorcopy-gate r92-routing-gate r99-ui-unify-gate r115-sidebar-align-gate selfaudit2-sandbox | 塞 `.v` + 读 `status==='compiled'` | `startDesign()`/`pushCompile()` + `waitCompiled()` 读屏幕；r42 已有样板 |
| **W+S**（塞 `.v` 只为造出绑定式子部件） | r57-zoom-anchor-gate r61-dark-label-gate r62-sandbox-speed-gate r85-posfidelity-gate r135-svg-export-gate r135-part-search-gate | `createFile` + `setModuleBinding(...)` ⇒ 量的是子部件展开后的画布 | 编译走 W；子部件改由 H 截载荷 + S 播种（r42 L2→L3 那一段就是这条路） |

颗数对账：11 + 6 = 17。⛔ 把这张表读成"17 颗都红"——红不红以本轮跑批读数为准（第 ⑤ 节）。
分类用的是机械尺而非目测：那颗档里出现 `setModuleBinding` ⇒ 归「W+S」（它塞 `.v` 只是造出绑定式
子部件，量的仍是画布），否则归「W」。两族名单（现读，按那颗尺重跑一遍可复现）：
 · W（11）：r37-verify r40-verify r43e-verify r44-verify r46-menu-parity r50-ui-sim
   r83-errorcopy-gate r92-routing-gate r99-ui-unify-gate r115-sidebar-align-gate selfaudit2-sandbox
 · W+S（6）：r57-zoom-anchor-gate r61-dark-label-gate r62-sandbox-speed-gate r85-posfidelity-gate
   r135-svg-export-gate r135-part-search-gate

## ⑤ 本轮全量跑批读数（`node tests/run-all.cjs`，2026-10-18 03:46–04:12 UTC+8）

三态汇总：**73 格 ＝ GREEN 12 / RED 61 / ENVRED 0 / NOVERDICT 0**。
原始逐格输出在 `.tmpbuild/gates/`，父档汇总 `.tmpbuild/RUNALL_R154.log`；族谱由
`bin/C4/probe_gate_urls.cjs` 的入口分工 + 这份日志的第一条 FATAL/FAIL 行归族（脚本现读，⛔ 手点）。

GREEN 名单（12 颗）：`r12-export` `r13-custom-gate` `r42-verify` `r48-verify` `r49-parity`
`r56-conflict-gate` `r60-part-binding-gate` `r68-fanin-gate` `r90-single-owner-gate`
`r91-palette-coverage-gate` `r122-persist-gate` `r123-cycle-gate`。
⚠ 这 12 颗里只有 5 颗（r12/r13/r60/r68/r122/r123 那一族）本来就是走 `gates.html` 的夹具档，
`r42` 是本轮重锚的那颗——**其余红⛔ 是产品坏，而是"主人搬家后闸门还站在旧门口"**（下面四族）。

| 族 | 颗数 | 第一条读数形状 | 归责 | 下一步（每族一颗配方，⛔ 逐颗另写） |
|---|---|---|---|---|
| **C 等锚点超时** | 25 | `FATAL TimeoutError: page.waitForFunction: Timeout 30000ms` | 夹具 | 入口 `/` → `/gates.html`（`bin/C5/patch_gate_entry_wave1.py`，DRY 现读 31 颗候选，其中含本族 20 颗）；本族里 `qc-paused`/`qc-preview`/`qc-realuser` 三颗跑的是 **dist**，⛔ 换 gates.html（产物里没那颗入口）——它们要的是"生产构建 + 保存重开"，落点＝假宿主 + `doc.html`（见 ⑥） |
| **D 点不到锚点** | 13 | `FATAL locator.click: Timeout 30000ms` | 夹具 | 同一入口问题的另一半：换完入口后仍红的，就是它自己的私有死锚点（r30 那颗 `button.activity-btn[title=…]` 是已删活动栏的形状），逐颗改走 `tests/_ui.cjs` 的共用锚点 |
| **A fileStore 404** | 10 | `FATAL … Failed to fetch dynamically imported module: /src/store/fileStore.ts` | 夹具 | 编译侧改 `pushCompile` 仿真宿主推送单（r42 的 L1 就是样板）；为"造出绑定式子部件"而塞 `.v` 的那 6 颗（名册见 ④）改走 H 截载荷 + S 播种 |
| **B 活动栏⛔ 这一页** | 9 | `FATAL Error: newSandboxFile: 等不到活动栏「沙盒」按钮；当前可见的 data-activity = [(空)]` | 夹具 | 最干净的一族：那颗诊断句已经自报家门——换入口即可（`_ui.cjs` 无需改动） |
| **其它（逐颗）** | 4 | 各不重叠 | 见下 | |

四颗"其它"各自都要单独定案，⛔ 混进族谱里一键处理：

- `r87-esc-shape-gate`：`只扫到 10 处（下界 13）` + 点名册四颗文件已随旧 React 单页删除——
  **夹具烂⛔ 产品坏**（现读 `SandboxCanvas` 的 Esc 监听仍在，挂在
  `src/components/SandboxCanvas.tsx:2259`、卸于 `:2330`）。名册要按今天的扫描现读重写（工单已开）。
- `r114-const-fold-gate`：`ENOENT: no such file or directory` 且 `pass=11 fail=1`——
  11 格真绿、唯读文件那一格红，⛔ 是产品常量折叠坏；要先看它开的是哪颗档（多半是被搬走的夹具）。
- `r137-webview-csp-gate`：`[0] CSP 之下应用挂载 — 没挂载 ⇒ 整页判据作废`（`pass=5 fail=2 fatal=1`）。
  ⚠ **这颗要当回事**：它判的是"构建产物在真 CSP 里挂不挂得上"，而产品今天真发的就是那颗产物。
  红因两种可能：R153 之后 `dist` 的入口形状变了（旧探针找的是退役单页的标记），
  或者挂载在 CSP 下真坏了。下一批第一件事＝在 pristine HEAD 与本档各跑一次分清归责（记忆里的
  「闸门变红先跑 pristine」）。
- `r35-verify`：日志里 `pass=0 fail=0` 而抓不到 FATAL/FAIL 行——**跑批自己那把"取第一条判定行"的尺瞎了**，
  不等于这格没判定。要么它打的是别的字样（判据行格式漂了），要么它静默退出。这颗先取原始档
  `.tmpbuild/gates/r35-verify.log` 定性，再决定归族。

> 口径提醒（写给自己）：以上 61 颗红里，**目前没有一颗被证实是产品缺陷**；同样，⛔ 有 61 颗"安全"。
> 每换一次入口/锚点都要重跑那颗闸门拿新读数，⛔ 用这张族谱替读数背书。

### ⑤-补 这一跑之后入册的一颗新证人


`tests/r154-dochost-persist-gate.cjs`（**7 格全绿**，`tests/run-all.cjs` 的 `GATES` 现读 **74** 颗＝73+1）。
它补的是这批迁移里最大的一块**覆盖真空**：`.djs` 成为工作区真文档后，
"编辑 → 保存 → 刷新 → 重开不丢"这条用户承诺在自动化里一度⛔ 任何一层覆盖
（`qc-realuser`/`qc-paused` 那一族量的是已退役的旧单页 + localStorage 沙盒库，真机点验我又⛔ 逐格替用户打勾）。
落点＝`tests/_dochost.cjs` 那颗假宿主（照 `dispatch.ts` 的 9 颗 `req` 与 `customEditors.ts` 的
`{vvh:'doc'}` init/revert ⇄ ready/edit 说话，文件表落 `localStorage['vv-fake-fs']` 跨 reload 存活）
＋被测的**产品本体两颗**：`src/doc/DocApp.tsx` 与 `src/components/SandboxCanvas.tsx`。
七格：挂载 / 点部件库真放置 / commit 走 `doc/edit` 且落盘正文含那颗 / 正文是 `{cells:[]}` 形状 /
刷新重开还在 / **反向臂**（盘上正文换回空档 ⇒ 画布跟着变空，这颗专门防"同页内存冒充磁盘"的假绿）/ 无 pageerror。
⚠ 一颗假宿主⛔ 等于真宿主：`fs.delete`、watcher 自刷、真 Uri、回收站那几处仍归 `pnpm test:real` 与 X 层。

### ⑤-补2 那三颗 `vite preview` 档的裁决（qc-paused / qc-preview / qc-realuser）

它们⛔ 能像其余 32 颗那样一行换入口：跑的是 **dist 产物**，而 `gates.html` 有意⛔ 进构建输入
（`src/gates/main.tsx` 文件头那句"⛔ 不进构建产物"），换过去当场 404。三档今天真正剩下的意图是两条：

- **产物挂载/CSP 能跑** → 主人是 `r137-webview-csp-gate`（它本轮也红，见 ⑤ 的"逐颗"表；先定它，⛔ 让两条路各修各的）；
- **生产构建上的「保存→刷新→重开」** → 这条⛔ 退役：假宿主那颗（`tests/_dochost.cjs`）用的是 `addInitScript`，
  同一招在 `vite preview` 下同样成立，把 `r154-dochost-persist-gate` 的入口从 dev 换成 dist 就是它的**升级版**
  （今天测的是源码，换过去测的是发出去的那份）。裁决＝**做**，排在 `r137` 定案之后，⛔ 之前先把这三档
  从名册里静默删掉（今天它们＝三颗"地板已拆"的红，删掉＝丢覆盖）。

### ⑤-补3 波次一之后的第二次全量跑批（同 74 格名册，`node tests/run-all.cjs`，2026-10-18 04:35–05:16 UTC+8）

**成对读数（这一句是本节的目的）**：波次一把 35 颗沙盒侧档的入口从 `/` 一行换到 `/gates.html`，
换之前 73 格＝**GREEN 12 / RED 61**，换之后 74 格＝**GREEN 30 / RED 44 / ENVRED 0 / NOVERDICT 0**。
净进 18 颗绿＝**19 颗红转绿**减**2 颗绿转红**（`r42-verify`、`r48-verify`——现读两份日志的集合差，
⚠ 我第一版在这里写的是"⛔ 一颗由绿转红"，那是没算集合差就发的榜）。两颗都要单跑定案：

- `r42-verify`：**本轮已单跑过＝22 PASS / 0 FAIL**（它正是波次一里被重写成四层的那颗）
  ⇒ 批跑那发的 `[4a] 展开图=null` + `locator.click 超时`属**跑批时序**（同批 8 个 node 进程抢 CPU，
  而它的等待上限是 30s），⛔ 产品红。
- `r48-verify`：批跑读数是 `FATAL Execution context was destroyed, most likely because of a navigation`
  ⇒ 页面导航与 `page.evaluate` 抢拍。**这颗⛔ 单跑过**（R48/R49 那一族从 R1 起就没判成过），
  列入波次三第一格。

红的 44 格按**原因**分族（分类⛔ 按记账写：每颗都回到它自己那行日志或它自己的源码）：

| 族 | 颗数 | 名单 | 这一族的真值 |
|---|---|---|---|
| 编译侧种子死了（源码里仍 `import('/src/store/fileStore.ts')`） | **17** | r37 r40 r43e r44 r46 r50 r57 r61 r62 r83 r85 r92 r99 r115 r135-svg r135-part selfaudit2 | 那颗 store 随旧 React UI 整颗删除 ⇒ 浏览器侧 404、闸门 FATAL 早退。**波次二**逐颗换 `tests/_ui.cjs` 的 `pushCompile/waitCompiled/canvasReadout`（编译本来就跑在 webview 里）。⚠ 只死这一颗平面：`localStorage['verilog-viz-sandbox-files']`（`src/store/sandboxStore.ts`）**仍是活的**，沙盒侧断言⛔ 跟着改。 |
| 等锚点/条件超时（`waitForFunction` 20–30s） | 7 | r76 r81 r113 r121 qc-paused qc-preview qc-realuser | 单跑判：见下面"单跑对照"那一格 |
| 点不到锚点（`locator.click` 超时） | 5 | r18 r30 r32 r34 r42 | 同上 |
| 活动栏⛔这一页（`data-activity` 空） | 2 | r23 r137 | 入口页换了但那颗闸门自己还在按"编译域活动栏"走 `newSandboxFile`（波次一的射程⛔ 盖到它） |
| 沙盒工具条锚点（`setSandboxToggle` 找不到「打开设置面板」） | 2 | qc-audit qc-audit2 | 工具条那颗钮改名/移位过一次，harness 的锚点没跟上 |
| 静态形状档读到已删组件（`ENOENT …/SettingsPanel.tsx`） | 1 | r114 | 与 `r87` 同族（档的名册还停在被删的那批组件上）＝任务 #69 |
| 读不到画布 `model`（`reading 'model'`） | 2 | r17 r120 | `window.__djsDebug` 那颗调试出口在编译模式下没挂上／或页面根本没挂载 |
| 执行上下文被导航打掉 | 1 | r48 | 页面导航与 `page.evaluate` 抢拍（老账：R48/R49 至今仍未判成） |
| 其余逐颗（内容级红，⛔ 归入环境） | 7 | r14 r19 r21 r31 r35 r87 r118 | 每颗都要单独定案：r19＝汉化漏网（8 颗器件名 + 命令面板）⚠**此判已改，见 ⑤-补4 的"r19 改判"**／r21＝移位输出 `Vector3vl xxxx`／r31＝沙盒"退出"那颗钮⛔ 在／r87＝Esc 名册下界／r14·r118＝画布读数分岔 |

**单跑对照（跑批刚结束就逐颗单跑，2026-10-18 05:17–05:21 UTC+8）——这一格推翻了我自己的假设**：
我原本打算把"等锚点/点不到锚点"这 12 颗归给**跑批超载**（批跑时机器上同时挂着 8 个 node 进程，
而超时上限只有 20–30s）。挑 4 颗单跑之后读数如下，⇒ **这族⛔ 能整体归环境**：

| 颗 | 批跑 | 单跑 | 单跑读数给的定性 |
|---|---|---|---|
| r76-sparse-mux | FATAL `waitForFunction` 超时（0 格跑完） | **7 PASS / 1 FAIL** | 部分复元＝批跑确实慢；但剩下那 1 格是真红（不是超载） |
| r81-line | FATAL `waitForFunction` 30s | **照样 FATAL 30s** | 真红：等的条件今天⛔ 会出现 |
| r30-verify | `locator.click` 30s | **照样超时** | 真红：死锚点 |
| r18-verify | `locator.click` 30s（`[7] 设置面板打开`） | **照样红** | 真红且已归责到底：它等 `input[data-setting="网格间距"]`，而 `data-setting` 这个属性在 `src/` 里**现读 0 处**，「网格间距」只剩 `settingsStore.ts:13` 那句注释——设置 UI 早已换成原生 `contributes.configuration` |

⇒ 结论改写：**"等锚点/点不到锚点"这 12 颗＝波次三的死锚点名册**（与第 ④ 节的已删 store 名册并列，
每颗都要按"现在用户看得见什么"重写锚点），⛔ 写进"环境红"里放过；
唯一带超载色彩的是 r76 那一格（0 格跑完 → 7 格跑完），那颗归到"跑批时序"另议。
⚠ 这条自我更正值得留着：假设（超载）比真相（死锚点）省一半工，所以我差点按它发榜。

**这一跑学到的一条台架教训（判"红名册"的读法）**：按**日志文本**给红归族会把族归错——
我这把尺取的是"表头之后固定四行"，而 `r42` 那格的红只有两行（`[4a] 展开图=null` + `locator.click 超时`），
第三、四行吃进了**下一颗档** `r43e` 的 `fileStore 404` ⇒ `r42` 被错归进编译侧那一族（17 颗写成 18 个名字，
颗数与名单当场对不上，这也是同一把尺自己暴露的）。现读核对：`tests/r42-verify.cjs` 里 `fileStore` 出现 **0 次**，
它的日志块（转储第 39–41 行）里也⛔ 那颗字样。
⇒ 归族一律**回到那颗档自己的源码**判（`src.includes("'/src/store/fileStore.ts'")`），
日志只当**症状**看且窗口按"到下一颗表头为止"切；这与名册 341（可重入守卫查的那颗串⛔ 进正文）是同一颗坑的两面：
**尺读的层错了**。⚠ 顺带一条自我更正：我第一版把原因写成"把转储贴进了 CHANGELOG"——那是⛔ 查过的猜测，
现读之后改成上面那句（预写诊断的代价在自家台架也一样贵）。




### ⑤-补4 波次二（17 颗编译侧档削皮）之后的第三次全量跑批（74 格，2026-10-18 05:20–07:07 UTC+8）

**差集读数（按 ⑤-补3 那条教训：方向性断言只认集合差，⛔ 由总量倒推）**：
GREEN 30 → **54**，RED 44 → **20**，ENVRED 0。逐颗比 = **24 颗红转绿、0 颗绿转红**。
24 颗的来历分三档，⛔ 混成一句"削皮见效"：

| 档 | 颗数 | 名单 | 这一档说的是谁 |
|---|---|---|---|
| 波次二削皮（fileStore 播种 → 宿主推送单） | **17** | r37 r40 r43e r44 r46 r50 r57 r61 r62 r83 r85 r92 r99 r115 r135-svg r135-part selfaudit2 | 这一批的账 |
| 波次一之后重写的四层版 | 1 | r42 | 上一节那批（本轮第一次在**跑批**里绿，此前只单跑绿过） |
| 本轮没动它而自己绿的 | 6 | r21 r48 r76 r118 r120 r121 | ⚠ **flaky 嫌疑**：同一份源码，批 2 红、批 3 绿。要么承认它们是时序判据（等 `model`/等展开图那一族），要么连跑两遍定族——已列进波次三，⛔ 把"自己好了"记成收益 |

**其中 r135-part-search-gate 的绿⛔ 是削皮给的**：削完仍 0 pass / 2 fail，真因是一颗产品缺陷
（`PartSearchDialog` 整颗没被挂载，Ctrl+F 两台画布都"按了没反应"）⇒ 见 `8c114a7` 与下面的 X24。

**剩下的 20 颗红按症状分族**（每颗都回到自己那行日志；⛔ 再按日志窗口归族）：

| 族 | 颗数 | 名单 |
|---|---|---|
| 点不到锚点（`locator.click` 30s） | 5 | r17 r18 r30 r32 r34 |
| 等锚点/条件超时（`waitForFunction`） | 5 | r81 r113 qc-paused qc-preview qc-realuser |
| 沙盒工具条锚点（`setSandboxToggle` 找不到「打开设置面板」） | 2 | qc-audit qc-audit2 |
| 静态形状档读到已删组件（`ENOENT …/SettingsPanel.tsx`） | 1 | r114 |
| ⚠ 汉化漏网（快捷键面板 8 颗器件名 + 命令面板）——**此族名已改判，见下面"r19 改判"** | 1 | r19 |
| 逐颗内容级（⛔ 归环境） | 6 | r14（缩放位移）r23（活动栏空）r31（沙盒退出钮）r35（提取器疑盲）r87（Esc 名册下界）r137（CSP 挂载） |

**r19 改判（波次三的第一颗，2026-10-18 现读）**：上表把 r19 归成"汉化漏网"⛔ 成立——那两格读的是**已删表面**。
`ShortcutsHelpDialog.tsx` 随旧 React 应用一起删除（`git log --diff-filter=D -- '*ShortcutsHelpDialog*'` → `95df75d`），
Ctrl+/ 与 Ctrl+Shift+P 在今天的 webview 里⛔ 有主人 ⇒ 批跑日志（`.tmpbuild/gates/r19-verify.log` 第 7–10 行）
真实读数是 `hasTitle:false` + `placeholder:null`＝**面板根本不存在**；而那 8 个字样
（Nand/Xnor/Repeater/Clock/Lamp/Input/Output/Constant）来自"找不到面板就退到 `document.body`"的兜底尺，
它们在调色板里本就是「与非门 / Nand」这种**双语行的副标签**。⇒ 旧判据把"锚点没了"与"文案没汉化"混进了同一格，
红得不带信息量。重写后判两块**活面**：
`[2a]` 原生命令面（`extension/package.json` 的 `contributes.commands` 31 颗标题全含中文 + 2 条 `keybindings` 都指向在册命令，
现读 `badTitles=[]` / `orphanKeys=[]`）；`[2b]` 画布调色板每一行（每颗 `button[data-gate]` 的整行文本必须含中文）。
⇒ **`[2b]` 第一跑就抓到一颗真产品缺口**：`UnaryPlus` 整行裸英文——`src/lib/sandboxCatalog.ts` 的 `CN_NAME`
里有 `Negation: '取负'` 却⛔ `UnaryPlus` ⇒ 补 `UnaryPlus: '正号器'`。现读 `node tests/r19-verify.cjs` =
**11 pass / 0 fail / 0 unverified**（`裸英文行: []`／`50 行`）。
⇒ 台架教训（与⑤-补3"尺读的层错了"同族）：**判据报红先问"它读的那块表面今天还在不在"**——
`hasTitle:false`、`placeholder:null` 这类"锚点为空"的读数⛔ 不能证明文案缺，它只证明尺够不着；
且**按行判（整行裸英文）优于按词判**（`[A-Za-z]{4,}`），后者天然把双语行的副标签算成缺陷。

**波次二的 UNVERIFIED 清单（16 格，各档都按"够不着就单列，⛔ 拿假对照充绿"登记）**：
r92 [1][2][3][4] ／ r83 [2b][4b][6][7][7b] ／ r115 [setup][1][3][4][6][7] ／ r135-part [5]。
逐颗三选一（换宿主侧真判据／退役留话／登记成产品缺口）写在任务 #74；
其中 r92 的"全局一份设置"那一格已核实＝**R150 路标③ 的既定裁定**
（`src/store/settingsStore.ts:1-6`：真源在宿主 `contributes.configuration`，片 5 起不再持久化），⛔ 再当缺陷挂着。

### ⑤-补5 波次三第一批：qc 那一族五颗（2026-10-18 09:20–10:56，单跑逐颗）

⑤-补4 那张"剩下的 20 颗红"名册里，`qc-*` 五颗是**同一族**（五颗都起自己的 vite、都在同一条老入口上），
所以这一批按族削，⛔ 逐颗打补丁。削完的现读：

| 颗 | 现读 | 根因（三族各一颗） |
|---|---|---|
| qc-audit | **5 PASS / 0 FAIL** | `setSandboxToggle` 点的是**已删的沙盒设置面板** |
| qc-audit2 | **4 PASS / 0 FAIL** | 同上（两颗共用一份夹具 helper） |
| qc-paused | **10 PASS / 0 FAIL** | 入口＝dist 根路径（旧 React 单页），`boot()` 等 `button[data-activity]` 等到 30s 超时 |
| qc-realuser | **6 PASS / 0 FAIL** | 同上 |
| qc-preview | **3 PASS / 0 FAIL** | 同上 |

**三族根因逐条（都能复用成一句问法）**：

1. **设置面板那一族（qc-audit/audit2）**：面板随 R150 路标③ 整块删除（`src/` 里 `data-sandbox-settings`
   现读 **0 处**，只剩测试在点），而**回读真值那把尺跟着一起瞎**——沙盒偏好从片 5 起不再持久化，
   `localStorage['verilog-viz-sandbox-settings']` 恒为 null，于是旧日志里那句
   `默认 snapToGrid = (未写入，用默认 true)` 是**尺读不到自己**，⛔ 是产品没写。
   正解＝翻转与回读都走 `settingsStore` 本体（那颗 store 文件头就写着 `setSandboxSettings` 供"闸门驱动"），
   收成 `_ui.cjs` 的 `sandboxPref/readSandboxPref/setSandboxPref` 一份；⚠ 契约＝**只认 vite dev 的源模块**，
   跑 dist 时 `import('/src/store/settingsStore.ts')` 会**响亮地抛**（这颗守卫当场拦住了 qc-paused，见下面第 4 条）。
   翻转后必须**当场回读**并让调用方按 `landed` 作废结论：`landed:true` 的现读＝`{"from":true,"to":false}`。
2. **入口那一族（三颗 preview 档）**：它们量的是**构建产物**，⛔ 能为了跑通退到 dev 的 `gates.html`——
   因为 `gates.html` **根本⛔ 在 `vite build` 的 inputs 里**（正本 `vite.config.ts:19-25`：main/doc/binding），
   `dist/gates.html` 现读不存在 ⇒ 生产包里的沙盒**只有一颗主人＝`doc.html`**（custom editor）。
   ⇒ 入口搬到 `doc.html` + `tests/_dochost.cjs` 那颗同协议假宿主（seedId 一次跑一个：同 seedId 的 reload＝磁盘⛔ 重铺，
   这正是"保存→刷新→重开"要的语义），并在每颗前面加一格 `[0]` **入口自证**（画布＋侧栏＋工具条的屏幕读数）。
   ⚠ 这一段与 `r154-dochost-persist-gate.cjs:25-26` 那条"被波次回写脚本把 URL 扫成 gates.html"是同一颗坑：
   **批量改入口的脚本⛔ 能整行匹配 `const URL =`**，每颗档的入口主人要逐颗认。
3. **`ensurePalette` 假设了活动栏**：doc 入口没有活动栏（侧栏随画布挂载），于是每颗 `clickGate`
   都抛"等不到活动栏『部件』按钮"。helper 的职责是"让部件库可见且分组全展开"，
   入口形状那一层交回各自的前置 ⇒ 现在两条形都有（有活动栏＝点 `modules`；没有＝等 `button[data-gate]` 出现，等不到才报挂载问题）。
4. **顺手抓到一颗产品缺陷（X25）**：qc-paused 迁到 dist 后，前置"关掉 `autoStartSim`"没生效——
   画布开局只问过 `getConfig` 却从没把它落进 `settingsStore`（`applyHostConfig` 过去只有编译侧 `CanvasApp` 调过，
   `DocApp` 只取 `bindings.policy`）⇒ **用户在 VS Code 设置里改的整套 `verilogViz.sandbox.*`
   在 `.djs` 编辑器里整块失效**，而 `.djs` 编辑器正是生产包里沙盒的唯一入口。修法与读数见 CHANGELOG R156；
   ⚠ 这一颗是靠"把闸门搬到真入口"才露出来的 ⇒ 老闸门停在死入口上时，它判的东西早已⛔ 是产品。
5. **我自己写错的一把新尺（同批自我更正）**：为了在 dist 里判"引擎没起"，第一版写成"灯上没有 `Vector3vl` 读数"。
   现读 `{"in":"Vector3vl 0"}` 当场把它否掉——`commit` 里那句 `seedGateOutputs` 会在引擎从没跑过时就把输出播成
   `Vector3vl 0`，它测的是"**播过种**"，⛔ 是"在跑"。正解＝读用户看得见的那两个字：
   工具条那颗钮 `running ? 「暂停」 : 「运行」`（正本 `src/components/SandboxToolbar.tsx:72`）。
   ⇒ 复用问法：**替一把死尺时，新尺也要问"它读的到底是不是我要测的那一维"**（名册 348 那一族的 JS 版）。

**改完的名册算术（⛔ 等于跑批读数）**：20 颗红 − 本批 5 颗 − r19（⑤-补5 之前那颗）＝**还剩 14 颗**
（r14 r17 r18 r23 r30 r31 r32 r34 r35 r81 r87 r113 r114 r137）。
这颗数只是**名册相减**，下一轮全量跑批仍要按"差集"复核（⑤-补3 那条教训：⛔ 由总量倒推，也⛔ 由相减前进）。
另外本批只单跑过这五颗，`_ui.cjs` 的 `ensurePalette`/`sandboxPref` 是**共用夹具**，
下一批必须重跑吃这两颗 helper 的全部档（r14-coords/r18/r92 还拿着 `data-sandbox-settings` 那把死锚，`?.click()` 空转中）。

### ⑤-补6 R164 桌面编译通路与假宿主的第三形状（2026-10-21）
新增常驻档 `tests/r164-desktop-compile-gate.cjs`（11 格，`run-all` 名册 **74 → 75**，端口 1568）。
它量的正是本项目"看起来做完了"那一族的解药：引擎搬进 `shared/` 之后，桌面壳还欠 fs 原语、画布接线与入口三根线，
少任何一根，症状都是"点了没反应"，而其余三根的见证下都能"看起来做完了"（漂移闸⑨钉的就是这四根一起在场）。
判据形状（每格都可复用的问法）：
- **屏幕身份⛔ 拿文案**：首页那颗卡最初按 `.t` 文字比，红在"卡面逐字 `examples/alu_top.v推荐`"——「推荐」徽标长在同一个 `<b>` 里。
  改成比 `href="index.html?src=<encodeURIComponent(rel)>"`（那颗交接契约本身就是判据）＝身份由控件的**动作目标**给。
- **挂载标记要选常驻的那颗**：`[data-canvas-toolbar]` 只在 `hasCircuit` 时渲染 ⇒ 拿它当"画布挂出来了"会把"还没出图"读成"没挂载"。
  桌面壳改用 `a[href="app.html"]`（HomeLink，只认桌面形状）。
- **⛔ 停在"画布上还有图"**：`waitCompiled` 一进门就满足（图是上一轮留的），按「重新编译」那一格会**假绿**。
  判据改钉"这一按重新读了整轮闭包"（宿主侧新增 reads ≥ 夹具文件数）。
- **成对判据**：同一批源，新路（画布自取闭包）与老路（宿主 `push op:'compile'`）出的器件数**逐颗相等**（两条都是 58）。
- **反件与正件同码**：绑定表清空 ⇒ 同一颗新路必须画布清台，且那句 `[BINDING_MISSING]` **既上送宿主、又上屏画布**
  （桌面壳的 `publishProblems` 是 no-op ⇒ 只钉上送就等于没判）。
- **豁免要自带声明**：`[8]` 唯一免的是浏览器**隐式**去要 `/favicon.ico` 的那条形（`isImplicitFavicon` 逐条筛，
  其余 4xx/pageerror 照旧红），PASS 行里把"豁免 N 条"念出来。
共用夹具 `tests/_dochost.cjs` 本批改了三处，都影响别档：① 出向通道按壳分岔（`seed.tauri` ⇒ 走 `index.html`/`doc.html` 里
那段**真垫片**的 `event.listen`，VS Code 形状照旧直发 window message）；② 新增 `listSources`/`readSource`/`listDocs` 三臂；
③ `hist.reads`/`problemItems` 两列读数。⇒ 复跑吃它的五颗：`r137(12)`/`r154(7)`/`qc-paused(10)`/`qc-preview(3)`/`qc-realuser(6)`
＝ **GREEN 5 格 · RED 0 · ENVRED 0**（正本 `.tmpbuild/gates/r164_final_harnessgates.log`）。
⚠ 记两桩自坏：假宿主的编译域扩展名那份是**抄件**（产品主人＝`shared/verilogDomain.ts`，闸⑩钉双壳同数，⛔ 顺带钉这颗抄件）；
`[5]` 第一版在 `else` 块里写 `const c2 = …`，把外层那颗盖掉，`[6]` 于是拿到 `-1`——**同一颗名字在一格里出现两次声明**，
判据自己不响，只有下一格读数变负数才露出来（下一档写读数依赖的变量时，先在文件里数一遍这颗名字被声明了几次）。

### ⑤-补7 R164 之后的全量跑批（名册 75 格，2026-10-21 08:45–09:36 UTC，正本 `.tmpbuild/gates/r164_full_batch.log`）
**GREEN 69 / RED 6 / ENVRED 0 / NOVERDICT 0**（`FULLBATCH_RC=0`；跑批期间 src 全程冻结，只动 docs）。
六颗红逐颗单跑判完＝**全部跑批时序族，本批⛔ 一颗产品回归**：
`r18`／`r20`／`r26`／`r27`／`r37` 五颗单跑立刻绿（`SOLO_RC=0`）；`r11-sim-control` 第一次单跑仍崩在 `[B]`（`SOLO_RC=2`）、
**第二次单跑 16 pass / 0 fail**——三次样本崩点会挪（跑批 `[A]` → 单跑一 `[B]` → 单跑二 不崩）
⇒ 归责成那颗档自己的 race：`newSandboxFile` 之后⛔ 等画布重新挂上就去读 `window.__sandboxPaper.model`。
⚠ 问法入册：**"崩点会挪"本身就⛔ 是确定性回归的形状**——这一条能把"我改坏了"与"机器今天挤"分开创实，
配合另一半证据（`git show --stat 4ca2ad6`／`6f3cfdf` 两步的文件集⛔ 含沙盒侧一颗）才敢这样定案。
上一批（R162）纪律行写的是 74 格 ⇒ 本批名册 **75**（新增 `r164-desktop-compile-gate`，纪律行已按现读改口）。

### ⑤-补8 R165：第⑤层下面补了一档"引擎单元闸"（`tests/unit/compileClosure.test.ts`，9 格）
分层口径里这属**第②层（lib 纯函数）**，但它管的对象特殊：`shared/compileClosure.ts` 自 R164 起是两颗壳共用的
主路径发动机，而它此前只有第⑤层的两颗（浏览器档量接线与屏幕、`tauriMirror` ⑨量源码文本在场）——
**语义判断一颗单元档都没问过**。补上的九格＝缺绑定（点名模块+文件、锚点与错误逐条等长、行号由夹具自己复称）／
全绑定闭包集合与跨目录链合并／`.djs` 部件合成文件与 `synthSeen` 去重／顶层名三级兜底／环守卫／
R160"引用即记账"／`normalizeRel`／**入口读不到（R165 修的那半颗）+ 反向臂"文件在而正文为空"**。
造档时抓到的两件事都写进断言与注释，⛔ 只写在聊天里：
① 引擎对每颗依赖的**校验读是按"哪颗文件例化了它"各来一次**（被两颗文件例化＝读 3 次），去重只在入队那一维；
② 目录级绑定的假身必须自己做**链合并**（照 `bindingsForFile` 语义），否则"每层各用各表"这判据是空的
   ——我第一版把 `gates` 只录在 `src/_`，于是"全绑定"那格红成"缺绑定"，红的是夹具而⛔ 产品。
本批配套：漂移闸⑫（两壳 `[API_*]` 码集等式＋每颗 `Err` 走 `errf`＋前端三键挂回 Error，
配「Rust 侧至少 4 颗码」正件防禁项式空跑）、`host.test` 一臂（含"宿主没发键⇒键缺"反件）、`cargo test` 两臂。
定向复跑（改的是 `vscodeHost`/`CanvasApp`/引擎，吃它们的档全数过）：
`r164-desktop-compile-gate 11`／`r154 7`／`r137 12` 全绿＋vitest **367/367**＋`cargo test` **11/11**＋`ext:check`／`build` rc=0。
全量跑批（75 格，正本 `r165_full_batch.log`）＝**GREEN 73 / RED 2 / ENVRED 0 / NOVERDICT 0**：
两颗红 `r7-p1a-wire`／`r12-export` 同一签名（`ensurePalette` 侧栏那一支 15 秒等不到 `button[data-gate]`，
读数是 `{"sidebar":true,"gates":0}`），两颗**单跑立刻绿**（5／28 PASS）⇒ 时序族（上一批同签名的是 `r20-verify`，这次它绿）。
⚠ 这条"每次都单跑判绿"已⛔ 再当结案用：任务在册＝把当时能观察到的（pageerror／最后几条 console／URL／侧栏里 `button` 总颗数）
补进那颗 helper 的失败路径，让下一次红直接可定案；⛔ 第一步就把 15 秒改大（那只会把"没长出来"藏得更深）。

## ⑥ 挂账


- ~~**X18**：`src/canvas/legacyMigration.ts` 迁移时只带走 `name` + 正文，**丢了 `role:'part'` 与
  `partBindings`**~~ → **已闭（R154，两半各配证人）**：迁移现在交出 `key/role/bindings` 三颗，
  宿主按**同一颗批内 key** 连到落盘名并逐颗写进所在目录的 `.verilogviz.json`（解不到＝只记 Output，
  ⛔ 落一条悬空绑定）。证人＝`extensionHost.test` 的「X18 两半接得上」＋`legacyMigration.test.ts` 名册，
  台架＝`bin/C4` 之外另加的 seam 臂（见 CHANGELOG R154）。
- `.vh`/`.sv` 那半颗（X8/X17 的续集）：编译入口已三通，`examples/` 里仍⛔ 一颗 `.sv/.vh` 样例，
  所以域判定的正件靠 X 层的合成夹具——真机点验时要看两块板（模块/层次）真的列得出来。
- 6 颗"只剩死代码"的幽灵引用清理（第 ④ 节），一次提交带过。

### ⑤-补9 R166：落点那一维（`tests/unit/exportOutcome.test.ts` 4 格）＋漂移闸⑬
第⑤层又补一档的理由与 ⑤-补8 同一句：**这句话能在浏览器外面判，就该在浏览器外面判**。
R166 改的是宿主**做完之后**交回什么，而这一维此前⛔ 任何一档量过——`host.test` 量"发出去的消息形状"，
闸门量"按了按钮屏幕上有电路"，中间那颗"回值 → 用户看得见的那句话"是空的。

新档四格（假 webview 桥上说话，⛔ 调内部 API）：
① 宿主回**落点** ⇒ `savedAs` 里逐字是那颗路径；② 回 `false` ⇒ `cancelled`（⛔ 再报成"画布上没有电路"）；
③ 拒单 ⇒ `failed` 且 `why` 带着宿主那句 `[API_*]`（修前 `catch {}` 吞成一颗 false＝点了没反应那一族）；
④ 没电路 ⇒ **短路**：断言 `sent` 为空（⛔ 拿空内容去调写面）。
④ 那一格配的是"什么都不许发生"，① ② ③ 配的是"同一句话要说对"——三颗下落共用一颗 bool 就是这颗档存在的全部理由。

台架抓到的两件事都写进注释，⛔ 只写在聊天里：
① `getHost()` 先惰性 import 宿主那一档 ⇒ `setTimeout(0)` 赌一拍拿不到 `sent[0].id`，
   应答没人认领 ⇒ 那颗 it 挂到自己 5 秒超时（读起来像"产品慢"，其实是**尺等错东西**）；改成轮询到出现或超时。
② 变异台架自己坏两次：`execFileSync('pnpm', …)` 在本机拿 `rc=-1`（spawn 看不见 `.cmd`）⇒
   **四臂"没红"其实是"没跑到"**；判红谓词又⛔ 剥 ANSI（现读 `Tests <esc>12 passed`）⇒ 全绿时数不到那颗数。
   补 M0 起跑件（⛔ 变异地必须"跑到而且全绿"）之后 M0+M1~M4 五臂 BAD=0，每臂按字节还原＋sha 核对。
漂移闸⑬问三件事：两壳回值形状同源（TS `rootRel`／Rust `final_name`＋`table_rel`，且⛔ `json!(true)`）、
绑定表名一颗主人（TS `META_FILE` ↔ Rust 常量逐字相等）、壳探测一颗主人（三处入口⛔ 再自摸 `__TAURI__`）。
Rust 函数体抽取第一版用 `\n {4}\}` 收口，被 `else { … }` 那一格截断⇒假红（改 `\n}`＝顶格那颗，尺坏而⛔ 产品坏）。

定向读数：`r12-export` **29 pass / 0 fail**（新增 [F4]＝落点逐字上屏，现读 `SVG 已导出：C:/tmp/r12-fake.svg`）·
vitest **373/373**（16 档）·`cargo test` **13/13**·`pnpm build`／`ext:check` rc=0（build 第一跑 2＝少 import 那颗类型错）。
⚠ `pnpm api:doc` 报"零漂移"而 `docs/API_REFERENCE.md` 确实⛔ 变——这次改的是**回值**，
而生成本⛔ 渲染回值（§4#21）。这颗闸门的"绿"在此处只证明"请求侧没漂"，⛔ 证明"文档说全了"。

**收口读数与一颗尺坏补记**：全量跑批 75 格＝**GREEN 74 / RED 1 / ENVRED 0 / NOVERDICT 0**，
那颗红 `r123-cycle-gate`＝`FATAL page.waitForFunction: Timeout 20000ms exceeded`（`pass=0 fail=0 exit=1`＝整档⛔ 出判定），
**单跑立刻 6 PASS／rc=0** ⇒ 时序族第三颗样本（正本 `.tmpbuild/gates/r166_full_batch.log`＋`.tmpbuild/r123_solo1.txt`）。
现读定位：那颗 20 秒等待⛔ 在 r123 自己里，住在共用 harness `_ui.cjs:83`/`:129`，两行等的都是 `window.__sandboxPaper`
（`newSandboxFile` 之后画布重挂）＝与任务 #80 同一颗等待；现场要求并进 #82，⛔ 把超时改大糊过去。
上一批跑批里红的 `r7`/`r12` 这一轮**都在跑批里绿**（`r12-export` 29/29，含本批新增 [F4]）。

等跑批期间复查 ⑫ 还抓到**那颗尺自己漏了一形**：Rust 码抽取原写 `errf\("`（只认单行），
而 `errf(\n  "TOO_LARGE",` 这种换行写法（rustfmt 风格，本仓合法）整颗漏掉 ⇒ "Rust 码集 ⊆ TS 词表"那一格
对 TOO_LARGE **恒不提问**（＝名册 480/483 那族：一把尺静默停止匹配时交回空集，而空集过一切子式检查）。
已改成 `errf\(\s*"`，并补一颗正件"TOO_LARGE 必须在抽到的集合里"＋下限从 4 抬到 5，改后 12/12 绿。

### ⑤-补10 R167b：成对判据第一次跨语言（`shared/bindingsFixtures.json` 被 vitest 与 cargo 各吃一遍）
第⑤层以前的档都只判**一颗壳**（vitest 判扩展壳、cargo 判桌面壳），于是"两壳一致"这句永远靠文档说——
本批把它变成一把尺：**同一份 JSON 夹具**（normalize 4＋write 4＋fold 4 案，一案一输入一期望）
由 `tests/unit/bindingsLayer.test.ts` 与 `protocol.rs::bindings_fixtures_are_the_same_table_on_both_shells` 各自读、各自比。
一边改了规则，另一边必红；这就是台架 M1/M2（改 Rust）红在 cargo、M6（改 TS）红在 vitest 各自证明的那件事。

三处要留在档里的形状错（都是本批当场响的，⛔ 只写在对话里）：
① `export { x } from '…'` 只对外转交、⛔ 在本地绑名字 ⇒ 搬完四把尺后 `sandboxFiles` 内部四处调用点当场炸 79 格
   （`ReferenceError: dirChain is not defined`）。re-export 那行下面必须再来一行 import。
② 夹具的期望由我先手写，三处写错了（入站前缀键的宿主段＝**根相对** `docRel`；折叠视图里键与值**都**折回根相对）。
   实现是 faithful 的 ⇒ 红起来先问"成品缺数还是清单多数"，⛔ 为了让臂绿去放宽实现（那等于把 R158 修掉的污染主源写回去）。
③ 台架自坏两处：`cargo test` 在仓库根跑（⛔ `Cargo.toml`）拿 rc=101，被读成"这一臂没红"；
   变异锚点我拿 Rust 那串（`!host.is_empty()`）去命中 TS 那行（`if (host && …)`）＝命中 0 次。
   ⇒ 新增一条口径：**跨语言台架每条臂的命令要带它自己的 cwd**，锚点要先在目标文件里数一次（本批 M0a/b/c 三颗起跑件就是为这个）。

配套：漂移闸⑭（`tauriMirror`，问"这套规则⛔ 再长出第二份"：两半壳都点名同一份夹具＋`sandboxFiles` 只许 re-export＋
Rust 接 `doc_layer_write`/`layer_fold`＋`bindingsChanged` emit 在场＋整段替换老形状⛔ 回来）。
读数：cargo **15/15**・vitest **380/380**（17 档，+7 格）・`ext:check`／`build` rc=0・台架 `M0a/b/c + M1~M6 BAD=0`。
⚠ 一颗已知盲区：假宿主 `tests/_dochost.cjs` 的 `setDocBindings` 只回表名、⛔ 复刻合并规则（复刻＝在注入脚本里写第三份实现），
所以 doc 那一层闸门的绿**只**证明"页面接得住"，判"合并算得对不对"的只有上面那对夹具。

### ⑤-补11 R167a：假宿主"比真宿主更能说"当场制造过一次假绿（r164 11→13 格）
新臂 [10] 要演的是"桌面点卡进来、宿主回 `[API_NOT_FOUND] 文档不存在`"。第一跑它绿得可疑——
查下去是**假宿主自己把那一形盖掉了**：收到 `ready` 时无条件推 `init`（画布于是拿到一份凭空来的文档，永远走不到失败分支），
而 Rust 只在 `state.open_doc` 真有一颗档时才推（`protocol.rs:137-142`）。
⇒ 改法＝假宿主照真宿主那一维来（`if (s.docName) sendDoc('init')`），并补 `openDoc` 那颗臂（在盘上⇒`{opened}`+init；不在⇒NOT_FOUND）。
这条的通用问法（进 #88 与口径）：**给假宿主加一颗臂时，要逐颗问"真宿主发得出这句吗"**；
闸门侧迟早要补一颗**假⊆真**的名册尺（假宿主能发的 op 集合 ⊆ Rust 实际会发的 op 集合），
否则"页面接得住"与"宿主说得出"这两件事会一直被同一颗绿混在一起。
另一臂 [9] 的反向半颗也留档：断的是"屏幕上出现『清单没能读出来』**且**⛔ 同时出现『还没有 Verilog 源码』"——
只断前一句会放过"两句都说"的坏形状。

### ⑤-补12 R168：一颗证人验错了层（变异台架替我指出来）
`openDoc` 实现体那道 `if (!rawPath)`，我第一版拿 `{}` 去验——台架 M2 把守卫整个拆掉，`pnpm test` 仍 **203/203 绿**。
分层现读：缺键那一形被**注册表**按 `RPC_SCHEMAS.required` 先拦（`dispatch.ts:581` 的 `required: ['path']`），
根本走不到实现体；而 `{path:''}`（键在、值为空）注册表放行 ⇒ 只有第二形量得到实现体那道门
（＝Rust `raw.is_empty()` 的对应物）。⇒ 改成两形各钉一层后 M2 才红在该红的那一格。
通用问法：**写"拒单"一类臂之前先问这道拒是哪一层发的**——只喂"缺键"这一形，实现体的空值守卫永不被量到，
而两壳对这一道的处理恰恰是 R168 要修的（旧 TS 把空串消毒成工程根去开 custom editor，还回 `{opened:''}`）。
配套台架：`.tmpbuild/bench_r168.cjs` **M0 + M1~M3，BAD=0**
（M1 退回裸抛→红在归因那一格；M3 丢掉副本最终名→红在"说的＝动的"那一格；每臂字节还原＋sha 核对）。

### ⑤-补13 R169：名册尺⑮ 立起来，两颗旧证人被自己的重构打红（r154 7→10 格）
这批把 §4#22（桌面「写全配置」是哑按钮）与"假宿主比真宿主更能说"那族一次收口：
- **漂移闸⑥ 扩射程**＝文档通道从"两条入向＋两条出向"升到**三条入向（ready/edit/completeBindings）＋四条出向（init/revert/siblings/bindingsWritten）**，
  并且每颗出向都问三个读者：Rust 发得出、扩展壳发得出、`DocApp` 那一头**接得住**（"发了没人领"＝R161 的 `id=""` 黑洞同族）。
- **新立漂移闸⑮＝假宿主出向名册 ⇔ Rust 逐颗双向相等**。单方向不够：只判"假⊆真"，画布对 `bindingsChanged` 的反应
  就从来没被演过（R167b 那句广播当时只有产品码有）；只判"真⊆假"，假宿主自己多编一句就绿了。两颗方向各钉一条，
  并加**抽取颗数门槛**（假≥3・真≥4）——不是形式主义：第一跑我用 `proto.split('#[cfg(test)]')[0]` 切正文，
  而 `protocol.rs` 第 96 行**那句注释里就写着 `#[cfg(test)]`** ⇒ 切出 3955 字符、抽出 0 颗、两把空 Set 相等＝假绿。
  是那颗"颗数⊆门槛"断言把瞎掉的尺当场打红的（名册 483~485 那条"数东西的尺要配 >0 断言"再次兑现）。
- `r154` 新增三格 [6]/[6b]/[6c]（写盘失败那一形）：屏上那句要含宿主交回的 `why`、盘上 12B 一个字不动、画布必须折回磁盘那颗、
  「知道了」点得掉。**[6b] 第一跑就是红的**（`点前 0 → 点后 1`），当场抓到 §4#26 那颗真缺陷：
  `doc.content` 停在 init 那份 ⇒ `initialJson` 逐字相等 ⇒ SandboxCanvas 的重载 effect ⛔ 跑。
  也就是说：我先写好了那句"画布已回到磁盘上的那一份"，再被自己的证人证明它当时是**假话挂在屏幕上**。
  ⚠ 修法没有放宽判据那一手——加 `revertToken` 让 revert 这一形自己带一颗换代的数。
- 变异台架 `.tmpbuild/bench_r169.cjs`：**C1~C4 四颗起跑件＋M1~M8，BAD=0**。两臂值得单说：
  M4（把夹具一颗期望改错）**vitest 与 cargo 两跑都红**＝跨语言成对判据第一次被反向证明"确实成对"；
  M2（Rust 那颗出向 op 改名）红**两颗**（⑥＋⑮）——现场复跑核过，⛔ 凭"应该有两颗会红"写进账本（名册 466~470 那条）。
- ⚠ **自己的重构打红自己的证人**两颗（闸⑤、闸⑬）：⑤ 钉的是 `sync-webview.js` 里那句 inline 拷贝的字面形状，
  ⑬ 钉的是 `set_doc_bindings` 里 `Ok(json!(table_rel))`——同步步收成 `sync-mcp.js`、表名主人搬进 `write_doc_table` 之后
  两处字面串都不在了。按"新形状重新问同一个问题"改写（⑬ 现在问 `rsTable` 那颗函数体回不回 `Ok(table_rel)`），
  ⛔ 顺手删断言、也⛔ 放宽成子串（名册 422~425：判红谓词要按"那一行指的是谁"写）。
- ⚠ 另有一笔**登记本身是错的**要更正：#91 写的是"桥有两颗逐字相同的副本、⛔ 同步步⛔ 闸"。现读 `git check-ignore` 与
  `.gitignore` 才发现 `extension/mcp/` 一直是生成物、`sync-webview.js` 一直在拷它——**同步步存在，缺的是"开发态那条路不跑它"**。
  通用问法：把上一批的登记当现场读一遍再动手；那颗登记的**后果**（两壳可能跑不同版本）是真的，**机理**写错了，
  照原机理去修（删根那颗、改四份文档）就会打扰已配好 MCP 路径的用户。

### ⑤-补14 R170：真宿主档一跑就交出三颗死锚点（vitest 那 391 颗一颗都量不到）
`pnpm test:real` 拉起本机源码构建的真 VS Code 跑 `extension/src/test-real/realSuite.ts`。这批为了 #87 跑了它，
收到三颗红——**全是证人过期，没有一颗是产品**：
1. `pendingHandlers` 还钉"≥3 颗挂账"，而真宿主报 0（批次六收尾后契约挂账全落地）。同一颗问题在 vitest 那半颗
   （`extensionHost.test.ts` 的 `toEqual([])`）答案相反 ⇒ **一句话有两档证人时，两档要同批改口径**（名册 443~446"同一格两种读法"的新脸）。
2. `sys.getStatus` 那句 `includes('vv-real-e2e')` 钉的是**临时目录的名字**。本批把仪器现场从 `%TEMP%`(C:) 挪进仓内
   `.tmpbuild/real-e2e/`(D:) ⇒ 改名即红。修法⛔ 把名字改回去，而是改成与 `VV_REAL_WORKSPACE` **逐字相等**（更强的判据，且从此随便改名）。
3. 卡标题钉死中文 `'旧档一次性搬运'`，实收英文（真宿主 `vscode.env.language`＝en）⇒ **本地化字面串⛔ 当判据**；
   同一步里 `fs.move 自环拒` 的正则还留着 R168 我自己换掉的旧措辞（`/移动失败|子目录/` → 现为 `[API_BAD_REQUEST] fs.move 没执行`）
   ⇒ **改工具错误串的批次要连真机档一起扫**，那颗只有真机走得到，vitest 拦不住。
- ⚠ 三颗是**串在一颗 step 里被前一颗挡住**的：修完第 1 颗才看见第 2、3。⇒ "这档今天绿"⛔ 等于"每一格今天被跑到过"，
  结案要按"这一格今天响过没有"问；写档时能一格一 step 就别把多格串进同一颗断言链。
- 自己踩到的第二条：`assert.rejects(fn, /^\[API_BAD_REQUEST\] …/)` 恒不匹配——Node 拿正则比的是 `String(error)`，
  带 `Error: ` 前缀 ⇒ 锚 `^` 等于造一颗永远响不了的尺。这条与本仓"判红谓词⛔ 按'那一行出没出现'写"同源：**先现读被比的那串长什么样**。
- 本批新证人的形状（可复用）：`extensionHost.test` 那颗**弹窗归类尺**扫三处实现体（`dispatch`/`toolsFs`/`toolsDomain`），
  每颗 `vscode.window.show*` 必须归"会挂人"或"不挂人"两堆之一（没归类＝红），"会挂人"那堆前面 25 行内要有字面 `if (!caller.interactive)`
  （`if (false && …)` 这种死守卫骗不过去＝台架 M1 验过）；再加**颗数门槛＋种类名册**两把尺，防射程静默缩水。

### ⑤-补15 R171：三族夹具＋漂移闸⑯ 立起来，两颗仪器自己被抓现行（402/402·cargo 18·M0~M7 BAD=0）
`shared/scanFixtures.json` 的 accept/order/**tree** 三族由 vitest 与 `cargo test` 各读一遍；tree 族在 Rust 侧**铺真盘**再走
（现场＝仓库 `.tmpbuild/rust-scan-tree-<pid>`，⛔ 系统盘），在 TS 侧铺进假盘并按**插入序**吐条目。
本批台架交出来的东西大半是**仪器自己的**：
1. **假宿主抹大小写**——`vscodeApiStub.key()` 整串 `toLowerCase()`，`readDirectory` 把 `A.v` 交回成 `a.v`、
   `sub/Counter.v` 交回成 `sub/counter.v`。tree 族第一跑就红在这里（红得像是产品排错序，其实是桩在撒谎）。
   改桩＝只折盘符后**全量 402 颗一颗没红**——这一句要说出来：动的是仪器⛔ 是产品，且它⛔ 影响过任何一颗既有证人。
2. **一颗臂量不到它声称的那一维**（同一格两次）：M3（摘掉遍历排序）第一跑**绿**——帽是"进一颗目录时才判"的，
   一颗平铺目录里 250 颗全被收进 out，末尾再排再截 ⇒ 摆放序怎么换都是同一批。换成**三颗目录 × 150** 才有牙齿；
   随后 M7（把帽塞回走树＝本批要修的自家回归）第一跑也是绿，同一颗原因，同一个修法。
   ⇒ 写"顺序/截断"那族判据前先问：**这颗帽在哪一步生效，我的输入跨得过它吗**。
3. **禁项尺抓到写它的人**：漂移闸⑯ 用 `not.toMatch(/findFiles\(/)` 扫整份 `verilogDomain.ts`，红在我新写那句
   "旧形状是 `workspace.findFiles(...)`"上（同族第三犯）。处置⛔ 放宽那把尺，而是**同一颗禁项只留一处主人**：
   TS 那一头归 `projectScan.test.ts`（它按非注释行扫），闸⑯ 只管 Rust 那一头。
4. **块注释里的 `*/`**：文档注释里写 `'**/*.v'` 会把注释当场关掉，tsc 交回一串 TS1109/TS1127"未终止的字符串"——
   比静默改语义便宜（语法期就炸），但同样是**引用禁项字面串要放行注释里**。
5. **判红谓词按输出格式写**：`test result: FAILED. (\d+) failed` 抓不到 cargo 真形（`17 passed; 1 failed`，颗数在第二个数位），
   vitest 汇总行带 ANSI 色码 ⇒ 六臂里五臂被记成 `BENCH-BROKEN`。本台架把"`rc≠0` 而红名 0 颗"专门归成一档＝**先怀疑台架**，
   再怀疑产品。同档另一颗：win 上 `subprocess.run(list, shell=True)` 只认第一颗 token ⇒ 参数全丢，改 `pnpm.cmd`＋`shell=False`。
6. **needle 现读现抄**：M5 我凭记忆写的那条 old/new 一模一样（"改坏"＝没改）。靠 `mutate()` 里"needle 必须恰好出现 1 次"
   那颗守卫兜住——**可重入/唯一性守卫自己要有正件**（名册 479 那条同一形状）。

### ⑤-补16 R172：首页那颗 `slice(0, 12)` 才是真凶（r164 11→15 格＋cap 族成对判＋闸⑯ 钉回包键名）
登记 §4#28 时我说的是"宿主截到 200 而不说"。现读更正：**首页自己只画 12 张卡**，而桌面壳打开 `.djs` 的唯一入口就是这张卡
⇒ 第 13 份文档在屏幕上等于不存在。这一批把两头的静默一起收：宿主回 `{list,total,truncated}`（`capInfo` 一颗判据，
`cap` 族 5 案 vitest↔cargo 成对判，边界钉"正好 `SCAN_CAP` 颗⛔ 算截断"），页面说三句真话＋一颗「展开其余 {n} 份」。

- 新档 `r164` [11]/[12]（本批跑：`PASS 15 / FAIL 0`）。读数：[11] 前 12 张／点后 15 张，那句是「共 15 份，这里列出 12 份」；
  [12] 假宿主 `capDocs:3` 演截断 ⇒「共 4 份，这里列出 3 份」＋「只读出前 3 份（清单帽）」两句同场。
- **两臂第一跑红在我的数法而⛔ 在产品**：`a.card` 把首页两张静态卡也数了进去（现读 14/17），改成 `a.card[href*="open="]`
  才是"工程文档"那一节。⇒ 数 DOM 的尺要先问「这一节之外还有谁戴这个 class」，与"数调用点次数⛔ 等于数主人"同一颗问法。
- **⛔ 为闸门把产品做成参数**：截断那一格用假宿主的 `capDocs` 演（200 颗空档演不起），
  真帽的语义由 `cap` 族夹具判——屏幕侧量的是"那句结构在场"，⛔ 拿它当"200 那颗数被量过"（已在 §4#28 与 §6 第 9 条第 3 小条写明）。
- 闸⑯ 新增那一档问的是**那一颗 case 的体内有没有这两颗键**（抽取体＋颗数门槛），⛔ 钉整行字面量——
  我这批就重构过那行，逐字钉的尺会红给我自己的手看（名册 467/471 那一族）。
- 台架补四臂（M9~M12）：TS 丢 `total`／Rust 丢 `truncated`／页面不说共几份／截断那句不上屏。
  M0 正件这跑第一次把 Playwright 档也纳进来，随即暴露分类器的第二副脸：**`FAIL 0` 被抓到颗数＝绿，
  而我上一版把"颗数==0"一律记成 BENCH-BROKEN**（名册 485 那条的反面：那次是"有红而红名空算台架坏"，这次是"绿被算成台架坏"）。

### ⑤-补17 R173②：契约第一次说得出"这颗交回什么"，而它由一把**真回包**尺守着（414 全绿·闸 8 格·台架 19 臂）

新档 `tests/unit/contractReturns.test.ts` 四把尺（①完备＋解析得动＋分支数读数 ②同名异型 allowlist 双向自查 ③**真回包对账** ④读者在场）。
第③把是这一刀的立身之本：假宿主里真打 **26** 颗只读工具（现读分布 `sys 7／host 5／bindings 3／circuits 1／compile 3／project 1／res 5／fs 1`），
把回包的顶层键名集对着契约那句比——声明里没的⛔ 许多出来一颗，声明里必带的⛔ 许少一颗。覆盖面⛔ 靠自觉：
`测过的 + 逐颗写明理由的排除名单 == 全表 52` 那一格先跑，⛔ 让一颗工具既⛔ 被测也⛔ 在名单上＝悄悄掉出射程（名册 461/485 那一族）。

- **射程要说得出**：③只比顶层键名与字面串枚举；嵌套体（`files:{name,kb}[]` 里那两颗）⛔ 在这一档＝登记未判定。
  `other` 族（混合联合如 `string|false`）只当"在场"，⛔ 当"类型对"。
- **现读两颗硬数**（钉进闸当期望，⛔ 凭记忆写）：同名异型＝`files`/`hits`/`written` 三颗（`Record<>` 折进 object 之后）；
  用 ` | ` 分下落的＝`res.parseFile`（3 格）与 `compile.hierarchy`（2 格）两颗。
- 台架补六臂 **M13~M18**：契约少一颗 `returns`／handler 多交一颗野键／声明改了键名而实现没改／新增同名异型键／
  `returns` 掉出 `INTRINSIC`（工程档改写回值形状变成静默忽略）／`sys.listTools` 行里丢掉 `returns`（读者掉线）。
- 三颗仪器课（本批踩的，名册 677～685）：粗糙 python 尺⛔ 数 `<>` 深度⇒把嵌套键拍平报出 24 颗"冲突"（真数 3）；
  修一颗括号时手打错成另一种括号⇒症状一模一样，**改完必重跑产生那条报错的同一把尺**；
  数栏目的尺被卷首说明里那句"成功回值形状"顶成 53⇒针改成行首标签。

### ⑤-补18 R176＋R177＋R184：报错归责、审计丢账，与**说明书自己教错**那一族（433 全绿·台架 27 臂 BAD=0）

这一批新增的不是"多一档闸门"，而是**一把读 `docs/` 的尺**——之前这个仓库⛔ 任何一颗测试看过 `docs/` 一眼（现读 grep），
所以文档里的字段名与工具 id 漂出真账后，五层闸全都沉默。R176② 修完 §9 之后，防漂这件事必须由尺接管：

- 落点＝`tests/unit/contractSchemas.test.ts` **⑤**（五格，切片自 `docs/CONFIG_PROTOCOL.md` 的 §9.1／§9.2）：
  ①§9.1 抽得出键（颗数门槛 ≥15，现读 20——**抽到 0 颗就是尺聋，⛔ 让它绿**）②示例里每颗键名 ⊆ 两份真账词表
  ③示例点名的每颗 id 都在契约 52 颗里 ④三颗⛔ 存在的旧字段⛔ 再以 `"键"` 的形状回示例 ⑤§9.2 那句域名单 == 契约现读八域（第五向：⛔ 只让三颗 schema 互相对，文档自己也要对）。
- **正负件**＝台架 M25（示例写回 `"ioSchema":` → `schemas=red(2)`：②与④各红一颗）／M26（域名单退回过期四域 → `schemas=red(1)`）。
  两颗⛔ 打在产品码上，⛔ 在测试自己身上——这一档第一次让"改文档"也进了回值归责的射程。
- ⚠ 射程（照 ⑤ 那档文件头写死）：只认代码块里的**键**与该节点名的 **id**，正文散文⛔ 管。
  这不是偷懒而是必须：本批要能在正文里逐字写"旧稿那颗 `ioSchema` ⛔ 存在"，按禁项逐字抓的尺会把自己写的说明判红（名册 483/485 那一格，这次预先避开）。

另两族新证人在原有层里（⛔ 新层）：`extensionHost.test.ts` 的自检·R177（三颗 create* 空名＝带因 `BAD_REQUEST`，⛔ 让执行器折成 `HANDLER_ERROR`）与
自检·R176（工程档未知字段逐颗点名"已忽略"而那颗调用照走）＋R184 两格（`failWrites` 旋钮演写失败回灌：`pending>0`→`lost==0`→`lastError` 在场→两行最终落盘；
日档滚动演标记行：`byVerdict` 合计 400、`total` 401、`lost` 121、`denials` ⛔ 把标记行算成一次拒绝）。台架 **M23/M24** 各打红一颗，红名逐颗是这两格本身（正本在 `.tmpbuild/r171-bench/M23-host.log`）。
⛔ 未量的那半颗照实在账上（任务 #107）：R184 ③"并发 flush 互相覆盖"在假宿主里⛔ 摆得出来——桩的 `writeFile` 同步完成，这条臂走不到；登记 UNVERIFIED，⛔ 进发布说明。

### ⑤-补19 R188：agent 的默认姿态进第⑤层——两壳＋RPC 名册三份名单逐颗相等（台架 31 臂 BAD=0・cargo 18/0）

这一族加的不是"多一格断言"，而是把**外部 CLI 的旗标**纳入对账：产品自己 spawn 的 agent 一直是四道闸最大的洞（§4#13），
而它只在**装了 claude 的机器**上才判得动——本机⛔ 装（现读 `claude: command not found`），所以这一刀把"能机检的那一维"全部机检掉，
把"只有真机能判的那一维"精确挂进 §6 第 10 条（UNVERIFIED，⛔ 进发布说明）。

- 新增两把尺：`posture`＝`vitest tests/unit/extensionHost.test.ts -t R188`（假宿主真打 `host.agentConfig`→`host.agentRun`，读日档里那行 `agent.posture`），
  `agent`＝`vitest tests/unit/agentMcp.test.ts`（纯函数＋argv 的 token 形状＋**跨语言三份名单**：TS `PERMISSION_MODES`／Rust `PERMISSION_MODES`／RPC 名册那颗 `enum`）。
- 四臂 M27–M30＝默认档回全开／不再摘原生写面／拼错不再回落／Rust 那颗旗标改名。**M28 的读法值得记**：`agent=red(1)` 而 `posture=green(None)`——
  账上那句与 argv 那颗**本就是两维**，只盯账的那把尺对"argv 没摘面"是聋的（一颗缺陷两种下落只量到一种＝名册 480 那一族）。
- M0 正件从九把尺加到**十一把**（本轮逐颗 `rc=0`）：两颗新尺都进正件，⛔ 让"新尺从没在改前跑过"混过去。
- 本批另抓到三颗仪器自坏（`CALLER_UI` 打 rpc-only 那颗／漏 `sessionId`／假宿主 `ctx()` 缺 `extensionPath`）与两处锚点漂（i18n 那颗孤儿键、漂移闸⑪钉的是被改掉的旧形状）。
  这几颗都不是产品缺陷，但**都是被闸抓出来的**——第⑤层的价值正在这里：改坏的那一行自己会说话。

### ⑤-补20 R190：那颗写正文的工具把"写面"这一维第一次量到盘上（441 全绿・35 臂 BAD=0）

R188 之后新加的第 12 把尺 `write`（`vitest tests/unit/extensionHost.test.ts -t R190`）与旧那批的区别在于**它落在盘上**：
mcp caller 真打一颗 `fs.writeTextFile`，然后按 `uri` 把内存盘的字节读回来逐字比——屏幕上说"写了"而盘上⛔ 变，在这一档⛔ 过得了。

- 六张脸逐颗钉：HITL 未点头＝`NOT_APPROVED` 且不落盘／弹窗那句必须含文件名与"字节"／点头后逐字相等＋回包三颗数／已在盘上不带 `overwrite:true`＝`BAD_REQUEST` 且原文件没被动／五张射程脸各报对码并自带 hint／账上 `verdict:"approved"`。
- 四臂 M31–M34＝四道关卡各关掉一次（HITL 不听契约／射程闸关掉／overwrite 守卫关掉／`approvalDetail` 摘掉），每臂 `write=red(1)`；M0 正件十二把尺逐颗 `rc=0`。
- **两颗锁各自抓到过我自己一次**：`contractReturns` ③ 的"既没测也没登记＝掉出射程"在新工具落地当场红（⇒ 排除名单必须带理由）；`vscodeShell` 的 `MCP_WRITE` 逐颗等式在加工具当场红（⇒ 那份拍板册是"写面放开到哪一颗了"的唯一事实源）。
- ⚠ 射程：这一档量的是**扩展壳**。桌面壳此刻⛔ 这颗工具（Rust 侧闸账未落地＝#78），那一批落地时要在这儿补一行"两壳写面同册"的对账，⛔ 让桌面那颗绕过 `MCP_WRITE` 那份等式。
- **R163-B 现状（2026-10-22）**：桌面桥注册表 v1＝**只读三颗**（sys.listTools/sys.readAudit/bindings.get），写面颗数＝0——"两壳写面同册"对账当下是空真（桌面⛔ 写面可绕）。tauriMirror 第六把尺钉死零写面：桥注册表冒出 sideEffects≠none 或 requiresApproval:true＝当场红。**翻这条钉的唯一正当路径**＝HITL 上屏确认那刀（桌面弹窗原语＋MCP_WRITE 等式连同桌面颗一起对账），⛔ 顺手放宽。
- **R163-C 兑现（2026-10-22 深夜）**：正当路径走完——HITL 上屏浮卡（approval.rs＋approvalClient.ts）＋桥上写面五颗（审批三颗逐名钉⊆扩展壳 requiresApproval 四名单，fs.delete 桌面⛔ 实现⛔ 入册）。第六把尺同批改写：零写面钉→**写面⊆MCP_WRITE 拍板册＋审批颗⊆四名单＋回执第 18 颗双壳接线**三对账（"两壳写面同册"从空真变实钉）；活验证人＝r163c-desktop-approval-gate（假宿主真协议 7 判据：卡上屏/允许/拒绝/去重/堆叠各结各的/迟到吞回执/全程干净）＋审批卡两态截图取证。

### ⑤-补21 R187：一把"禁裸抛"的静态尺进第⑤层（443 全绿・台架 37 臂 BAD=0・十三把尺）

第⑤层原来只在"报错发生之后"判形状（R165 两壳同形、四-4 九码满表）。R187 加一把**源码层**的尺：扫 11 颗工具层文件里的 `throw new Error(`，
命中即红，只放三颗**带理由**的豁免（`toolRegistry` 重复注册／`dispatch` 名册漂移＝启动期断言，没有"调用方"可告知；
`projectStore.readFile` 包的是真 IO 失败，九码表里没有对应码——硬贴一颗比裸抛更糟，这笔债在 #112）。

- 为什么必须有这把：R177→R187→R190 一路把裸抛收编成带码拒单，而**每一颗新工具都会重犯**——执行器兜底折出来的 `HANDLER_ERROR` 把"你递的实参不对"说成"工具内部炸了"，调用方据此做的事完全两样（改实参 vs 重试／回报障）。
- 台架第 13 把尺 `r187`（`extensionHost -t R187`）＋两臂 **M35/M36**：把两颗刚收编的守卫的**码**改回 `HANDLER_ERROR`。
  读数 `M35 r187=red(2)`（自检·R187 与"折码补号"那格同时响）、`M36 r187=red(1)`。⚠ 这两臂⛔ 打禁项尺（码改了而裸抛没复活）——
  **两把尺管两件事**：静态那根管"别裸抛"，行为那根管"归责归对码"。少任何一把，另一颗缺陷就静默过关。
- 同批改了两处**假指针**（`对齐 Rust sanitize_path`／测试名同一句）：那颗函数⛔ 存在，真名 `sanitize_rel` 且语义不同（丢段＋fallback vs 拒单带因）。
  这类"注释归责给不存在的东西"是 §8L 那一族（写"谁读得到"要指到那一行取值代码）的路径版，判据＝**注释里的函数名要能 grep 到**。

### ⑤-补22 R192：一颗路径纪律第一次由**同一张表**在两壳各打一遍（444 全绿・cargo 19/0・台架 39 臂 BAD=0・十五把尺）

R187 之后剩下的那句"两壳路径规则分岔"不是风格问题：桌面壳对 API 实参**丢段改写再报成功**（`open_doc("../secret/x.djs")` 去开 `secret/x.djs`，
`doc_table_rel("../../etc/passwd.djs")` 把绑定表写进 `etc/`）。R192 把桌面壳改成拒单（`api_rel()`），并把这条纪律的**判据**做成一张表：

- `shared/pathFixtures.json`（12 案＝5 `ok`＋7 `refuse`）＝两壳共用输入。vitest 那半喂扩展壳 `sanitizeRel`，cargo 那半喂桌面壳 `api_rel`。
  这是 R171（`projectScan`）与 R167b（`bindingsLayer`）已经验证过的**成对判据**第三次用：分岔类缺陷⛔ 靠"两边各写一份断言"守住——那样两边都绿。
- 夹具自带两颗门槛（`case ≥8`／`refuse ≥5`）＝防"尺静默空跑"（名册 485 那一族：数东西的尺要配">0"，否则文件被搬空也照样全绿）。
- ⚠ 形状取舍：`ok` 比**归一后的逐字**，`refuse` 只比**该不该拒＋是不是带 `[API_BAD_ARGS]` 码**。把两壳的**文案**钉进同一张表＝下一批改措辞必陪红，
  那是第⑤层该管的"同一句话"之外的东西（第⑤层管的是"同一颗输入有没有同一个下落"）。
- 台架第十四／十五把尺 `pathrust`／`shell` 进 M0 正件，两臂 **M37／M38** 各拆**自己那一头**的 `..` 闸，读数 `pathrust=red(1)`／`shell=red(2)`。
  ⚠ 为什么两臂而不是一臂：成对判据最容易骗人的地方＝其中一半压根没接上；只有"两边各自被打红过一次"才证得起"这张表真的喂到了两边"。

### ⑤-补23 R196：一颗同名键的型别之争，与"把声明写模糊来让尺闭嘴"那一条反路（456 全绿・cargo 38/0・台架 42 臂 BAD=0）

第⑤层里 `contractReturns` ② 那把尺管的是**一颗顶层键名在多颗工具里归成不同族**——它这轮抓到的不是别人的旧账，是**接手时盘上那版新代码**：
交接那一版把 300 预算的剩余颗数放在 `truncated` 这颗名字上，而 `truncated` 在产品里已经有八颗＝布尔（`res.listDocs`／`host.listSources`／`parseFile`／`project.doctor`…）。
读数 `truncated＝number:3 颗新 / boolean:8 颗既有`⇒ ② 判红。**这一步只有三种走法，其中两种是错的**：

- ⛔ 把 `truncated` 加进 ② 的 KNOWN 豁免名单＝下一次撞车还这么办，豁免名单长成"合理化分岔"的垃圾桶（这条名单本来就只许装**有意的历史分岔**，逐颗带理由）。
- ⛔ 把两边都改成 `hits:array`／`truncated:any` 这种糊形状＝尺当场安静了，而**契约的表达能力被削掉**，调用方拿不到形状。
  ⚠ 本批现读到的正是这一条：交接那一版把 `hits:{ctx,name,file}[]` 降级成 `hits:array`，唯一效果是让 ② 少报一颗。
- ✅ 名字归全家，新语义另起一名：`truncated:boolean` ＋ `unexpanded:number`（实现体与契约、描述、两壳文案一起改）。

同批加一把**跨语言之外、跨语言内部的第二维**尺（`contractReturns` ④）：**描述里"返回 {…}"点到的每一颗字段名，英文那句必须也点到**。
i18n 完备尺管"键在不在"，⛔ 管"这句有没有跟着改"——交接那一版就是 zh 加了 `truncated`、EN 值停在旧句子而全绿。
⚠ 这把尺自带族内颗数门槛（≥2），谓词一旦失配就红，⛔ 静默交回"零颗要查＝通过"（名册 485 那一族）。

**台架**：新增一把尺 `budget`（`extensionHost -t R196`），三臂 **M39**（EN 里那颗名字换掉→`returns` 红）／
**M40**（契约把 `truncated` 写回颗数→`returns` 红）／**M41**（实现体把布尔写成颗数→`budget` 红）。
⚠ 登记一笔**流程债**：R193／R194／R195 三批各自新立的尺**从未有变异臂**（M0 名册里没它们的格子）——"有尺"⛔ 等于"尺验过能红"。
（本批 R197 先收了下面那颗 fail-open，这笔债照旧欠着，排到 R198——⚠ 这句是**改过的**：补23 原文写"补臂排在 R197"，那句话没兑现，按文档＝运行真相的规矩就地更正。）

### ⑤-补24 R197：一份授权档位抄了五份，抓到一颗 **fail-open**（39/0・456 全绿・台架 45 臂）

第⑤层管的是"同一颗决定的真源有几份"。桌面桥接通（R163-A/B/C）之后多出那张 `DESKTOP_TOOLS` 注册表，
它带着 `perm`／`sideEffects`／`requiresApproval`——也就是**第二份"agent 能不能动手"的书**，而对账尺只管名字不管字段。
现读探针（`.tmpbuild/r197-probe.cjs`）量出四处分岔，最重的一颗＝`host.importLegacyData`：契约 `requiresApproval:true`，
桌面抄成 `false` ⇒ 同一发调用在扩展壳要人点头、在桌面壳直接放行＝**绕审的路**。另两颗是抄严了（`host.copyToSandbox`／`host.setDocBindings`
桌面 true／契约 false），一颗是标签抄错（`setDocBindings` 的 `file-write` 应为 `config-write`）。

- **裁定**：档位只由 `vv-api.defaults.json` 一处决定；要翻哪颗就改那一处，两壳同动，改错一边当场红。
  ⛔ 由我把产品收紧（那两颗写新文件的颗按现有口径与 `fs.createFile` 同档＝放开），也⛔ 让两壳各按各的抄本走。
- **两颗尺互为 redundancy**：cargo `registry_authorization_matches_the_contract`（吃**编译进程序**的表本体）＋
  vitest `tauriMirror` ①-e（旧版那里手抄了一份"四颗审批名单"＝第五份副本，且它自己已过期：漏 `host.importLegacyData`、多两颗 false）。
  为什么必须两颗：vitest 那把靠**正则切片**读 Rust 源码，字段形状一改就静默少抓（颗数门槛只拦到 <8）；cargo 那把读的是真值。
  两把都带**"读不到就红"**的门槛（`checked >= 8`／`fields.length >= 8`）——名册 485 那一族（数东西的尺要配 >0 断言）。
- ⚠ **探针自己先坏一次**：第一版按固定收尾切条目，**最后一条被截断** ⇒ `host.importLegacyData` 根本没进比对，我差点据此写"两边一致"。
  ⇒ 归责顺序＝先问"**我这把尺读得到那一行吗**"，再问产品。这条也是本批把 `M39` 那颗打偏的针挪正时第二次撞到的同一族。
- **台架**：第十七把尺 `authrust` 进 M0 正件（台架自报 `judges=17`），三臂 **M42**（桌面把该点头的写成放开）／**M43**（桌面标签抄错）／
  **M44**（**契约那侧先动**）——三臂都期望 `authrust` 与 `mirror` **一起红**＝两把尺都在岗。
- ⚠ 顺手照出来、本批⛔ 动的那半：`returns` 仍⛔ 纳进对账（四颗分岔）＋`sys.listTools` **同名两义**（全册 56 颗 vs 桌面 8 颗）＝登记 §4#37／任务 #113。

### ⑤-补25 R198：把 `returns` 纳进那两把尺——三颗串在说实现没做的事，顺带抓到一颗吞实参（41/0・456 全绿・77 格三零・台架 49 臂）

第⑤层这一刀问的不是"档位抄没抄对"，而是**"回值形状那句话有没有第二本书"**。R197 收的是 `perm`／`sideEffects`／`requiresApproval`
三颗；`returns` 当时故意留下（＝上面那颗 ⚠）。现在它进账了，而进来之后照出的东西比预期重：**`returns` 从来没有跨壳对账**——
cargo 那一格只验"键在场＋非空"，`contractReturns` ③ 只在扩展壳真打回包，于是桌面注册表里那句形状话⛔ 有任何东西比过。

- **三颗串在说实现没做过的事**：`host.copyToSandbox`／`host.importLegacyData` 桌面声明带一颗 `skipped:number`，实现体交回的是**裸数组**
  （那颗悬空计数只 `eprintln`）；`bindings.get` 桌面写 `bindings:object` 把契约的"名字→文件"抹平。三颗都按契约改回同串。
- **最重的一颗是吞实参**：`sys.readAudit` 桌面那颗**整个没读 `date`**——传 `2020-01-02` 拿到**今天**的账，回包还写 `ok:true`。
  ＝与 §4#37／#105"报成功而做的不是那颗"同族，只是这次吞的是一颗**具名实参**；那颗串还直拼文件名（自由文本＝可拿 `exists` 探工程树内
  任意 `.jsonl` 的在场性），现在形状不合当场 `BAD_ARGS`、帽从 500 收到与契约同书的 200、回包五颗 `{exists,date,total,lines,file}`。
- **比法⛔ 新造口径**：复用契约自己的分支语法（`shared/returnsShape.ts`：串里两侧带空格的竖线＝互斥下落），两壳各交一支即为对齐；
  豁免名单只剩一颗（`host.saveExportFile` 的取消那支＝桌面不弹框），且名单每颗**反向查"现在确实还分岔"**——`sys.listTools` 这一颗本批就这样销了账。
- **`sys.listTools` 学会说清自己交了什么**：两壳都加 `total`＋`scope`（`"contract"`／`"desktop-registry"`）。旧形状＝同一颗 id 回答两个问题，
  而外部 MCP client 吃同一份 `mcp-server.cjs`，数到 8 就写"这工程只有 8 颗工具"＝R172 那族"帽咬了而那句不上屏"的 API 版。
- **一条真通道证据**（R163-B 那句的射程修正）：新增 cargo 臂 `node_byte_stream_client_can_roundtrip_the_real_pipe`——旧腿是 Rust 客户端连 Rust
  服务端，而消费方是 Node 的**字节流**（当年就卡在 `PIPE_READMODE_MESSAGE` 对 Node 当场 error 87）。同语言往返⛔ 证得"另一语言那台连得上"。
  现在拿真 node 连真管发真协议，**首跑即绿**＝实测，⛔ 推断。
- **台架**：尺由 17 把增到 **19 把**（`pipenode`＋`rauth`，数由仪器自报 `judges=19`），新五臂 **M45**（服务端 pipe 模式改回 MESSAGE⇒只 `pipenode` 红）・
  **M46**（桌面把 `returns` 写回更糊那格⇒`authrust`+`mirror` 一起红）・**M47**（契约少声明一颗 `file`⇒三把红含 `returns`）・**M48**（`readAudit`
  又吞掉 `date`⇒只 `rauth` 红）・**M49**（文档名册颗数回退成那颗过期的 53⇒`schemas` 红，见下那颗 ⚠ 2）。`arms=50 BAD=0`，跑毕 `git diff --numstat` 与跑前逐行相等＝盘上⛔ 留变异体。
- **收官读数**：`cargo test --offline` **41/0**・`pnpm ext:check` rc=0・`pnpm test` **457/457（20 份档）**・`node tests/run-all.cjs` **77 格 GREEN 77／RED 0／
  ENVRED 0／NOVERDICT 0**・行尾三族尺：十一颗改动文件 HEAD↔WORK 全为纯 LF（CRLF=0／CR=0 未动）。
- ⚠ **环境红那颗判法照旧**：起手一轮 r95／r113／r117 三格红，**逐颗单跑 10／8／8 全绿**⇒判"机器撑不住"，⛔ 动闸、⛔ 把红记进产品账。
- ⚠ 1 **本批新长的第一颗形状**（名册 715 同族）：往 §4 表追加处置时在单元格里写了裸竖线，markdown 照竖线切列，那一行从 4 列变 7 列＝读者看到
  一张错位的表。当场补了一把尺（`.tmpbuild/r198-colcheck.cjs`：数未转义竖线切出的列数，⛔ 4 就红）。**自己往表里写字，必先过列数尺。**
- ⚠ 2 **第二颗形状＝名册颗数是从上一批散文里继承的**（收口之后才现读出来）：三处散文在"全册"后面跟的是那颗过期的 **53**，而契约现读 **56** 颗（`Object.keys(tools).length`）。
  ⚠ 我写这段正文的第一版**直接引用了那句旧串**，被这把新尺当场照红（实读 `1 failed`）＝尺真咬得动，也证明"引文⛔ 等于主张"这条口径要靠措辞回避、⛔ 靠放宽尺。
  旧数当年为真⇒⛔ 任何一把尺会响。修法＝`contractSchemas` 新格扫 `docs/*.md` 的 `全册 N 颗／tools N 颗` 逐颗对现读＋"命中 ≥2"防尺聋，臂 **M49** 验过能红。
  ⇒ 口径补一句：**凡是计数的措辞，出处只许是运行时读的那一颗数；从自家旧散文里读来的数字先当嫌疑人**（名册 722）。

### ⑤-补26 R199：设置这件东西的"真源"原来有两本——桌面壳那本是一颗写死的字面量

第⑤层这一刀问的是**"用户改的东西，宿主到底读不读"**。`getConfig` 这颗在两壳各自的写法：

- 扩展壳现读 `vscode.workspace.getConfiguration('verilogViz')`，说明书＝`extension/package.json` 的
  `contributes.configuration`（15 颗：语言＋compile 五＋sandbox 八＋bindings 一）。
- 桌面壳交回的是一颗**写死的 `json!` 字面量**；`api.json`／`verilogViz`／`settings.json` 三个词在
  `src-tauri/src/*.rs` 里**零命中**＝这条线整条没接盘。

这不是"桌面少个功能"，而是**假权威**：那 14 颗开关照样画在界面上，读的人（画布、也⛔ 用户）以为那是他配过的值。
顺带照出第二颗：类型写错或越界（`sandbox.gridSize: 999`）今天**两壳都⛔ 任何取舍**，直接进渲染层——
VS Code 的 `getConfiguration` 会把 `"8"` 这种字符串照原样交给 `get<number>()`。

- **取舍只许有一份**：新主人 `shared/hostConfig.ts`（14 颗的类型／名单／上下限／默认值＋"认不下的键逐颗点名"，
  四种下落各一码 `type`／`range`／`enum`／`unknown`）。`ignored` 按 key 排序，两壳交回同一串顺序。
- **成对判据那张表＝`shared/hostConfigFixtures.json`（20 案）**：vitest 吃 TS 的 `foldVVSettings`，
  cargo 吃 Rust 的 `fold_vv_settings`（`host_config_matches_shared_fixtures`）。⚠ 这里踩到一颗**仪器自己的坑**：
  台架的 `cargo` 判据是按**测试名筛**的（只筛 `scan_rules_have_one_owner_across_shells`），把新臂的期望写成
  `cargo=red` 会读到**假绿**——M52/M53/M54 第一跑就是这样"绿"过去的。⇒ 每把新尺配自己的判据
  （新增 `hcfgc`／`hcfgg`），⛔ 借别人的筛子当"跑过了"（名册 346 那颗"管道退出码⛔ 属于台架"的近亲）。
- **表本体还要与说明书对账**（第三本账）：`VV_SPECS` 的 type／enum／min／max／default 与 `extension/package.json`
  逐颗相等＋"说明书里没进表的键只许 `language` 一颗"（多一颗＝有新设置没接）。这颗是 R175 那族"schema 与真账漂移"的配置版。
- **桌面读哪颗文件**：`<工程根>/.vscode/settings.json`——就是 VS Code「工作区设置」落盘的那一份，⛔ 新造第二种格式；
  读不到＝`sourceKind:"defaults"`、语法坏＝`"unreadable"`＋原因，两句⛔ 糊成同一句。
- **上屏那一半**：回包补四颗 `sourceKind`／`sourcePath`／`sourceError`／`ignored`（契约 `host.getConfig` 的 `returns` 同批改，
  `contractReturns` ③ 真打回包比键名），首页把这句念出来。活验＝r164 桌面档新增 **[13]/[14]** 两格（15 格→17 格）。
- **台架**：判据由 19 把增到 **22 把**（`hostcfg`＋`hcfgc`＋`hcfgg`），六臂 **M50–M55** 各红在该红的一维，其中
  M50（TS 默认值漂走）期望 `hcfgc/hcfgg=green`、M52（Rust 默认值漂走）期望 `hostcfg=green`＝**成对方向也钉**，
  只有一边动的变异⛔ 能同时骗到两把尺。
- ⚠ **本批⛔ 做掉的那半颗**：桌面壳**没有一张能改设置的脸**——今天只有"在工程根放那份文件"这一条路，
  按在册纪律（"请手动"算缺陷・要就地给按钮）这⛔ 是终点。登记＝**#120**；README 那条已当场写明这一格（⛔ 把欠的写成做完了）。

### ⑤-补27 R200：`.vv/api.json` 收成一份主人、桌面两条线各接一道闸——含"跨语言⛔ 共用的判据长什么样"

第⑤层这一档补的是**成对判据的粒度**：两壳吃同一张夹具（`shared/apiOverlayFixtures.json` 19 案）已经是我仓的常规，
这次新学到的是**那颗夹具里哪些格⛔ 能两壳共用**。

- **顺序那颗⛔ 进成对判**：`serde_json::Map` 默认按键名字典序，JS 的 `Object.keys` 按文本序。于是"三条告警的先后"
  只在 TS 侧钉（`apiOverlay.test.ts` ⑥），Rust 侧只比颗数与集合。写反了的下场＝每跑必假红，而第一个来"修"的人
  会去开 `preserve_order`⇒ 给 `cargo test --offline` 添一颗⛔ 在缓存里的依赖（那是把官方命令弄坏，⛔ 是修尺）。
  口径＝**判据要落在消费它的那一维**：顺序的读者只有扩展壳 `sys.selfCheck.findings` 那一段散文。
- **一颗档里两份真源的另一种形状**：`apiSurface.ts` 此前既写"表"又写"折"，两件事挤在一颗文件里＝桌面镜像只能抄第二份。
  搬完之后三把读旧形状的尺各改问法（⛔ 删要求）：`contractSchemas` ② 改吃主人的合并块并加钉"壳侧只剩转发"、
  同档 ④ 从"apiSurface 里有 INTRINSIC"升级成三处同读（主人・壳・Rust 镜像）、`apiOverlay` ③ 钉"壳转出的就是主人那颗数组"
  （数组同一颗，⛔ 第二份名单——名册 341 那一族的正向版）。
- **fail-open 与 fail-closed 在同一颗闸里要分档写明**：桌面端点闸只放过"契约查无此 `ref`"那一格（桌面自己的一条线），
  而"没读到那份档"＝静默走默认账。把两者混成一句"读不到就放行"，下一步就有人拿它去放宽在册工具的端点；
  反过来把"没登记"读成"这扇关着"＝当场打死用户自己的应用。⇒ 两档各配一格证人（`rpc_surface_gate_follows_the_project_overlay`
  里两行断言：没档⛔ 拦、有档裁那颗必拒**且别那颗照旧通**）。
- **一颗新方法在两壳交回不同键集**＝§4 那条老纪律（同一颗工具两壳同形）自己咬到我身上：给桌面 `status` 加 `override` 的
  那一刻，扩展壳那颗就成了少一颗键的下落。修法⛔ 是"文档里注明桌面多一颗"，而是**两壳同批补上**＋契约
  `host.status`／`sys.selfCheck` 两处 `returns` 同改——兜住它的是 `contractReturns` ③（拿假宿主的**真回包**比键名），
  这颗尺在 R198 立、R199 抓到 `sourceError`、这一批抓到我自己。**一把尺能反复抓住写它的人**＝这颗尺是真的。
- 台架 M56–M63 八臂：TS 主人不做交集／Rust 镜像不做交集／`narrowed` 各自退回"文件在场"／摘桌面用户面那道闸／
  摘桥那道闸／让桌面⛔ 再真读盘（改档名）／摘角标那句。**每臂都点名"另一壳那把尺照旧绿"**——成对判的价值就在各红一头，
  ⛔ 用一颗全红蒙成"两边都响"（名册 722 那一族的反向用法）。

### ⑤-补28 R200：账上那颗 `verdict` 也是跨语言契约——折成一支笔＝两壳对同一枪各说一件事（#137，本批我自己写坏又当场补的那半颗）

- **坏在哪**：`src-tauri/src/protocol.rs` 的 Rpc 支路把 `gate_rpc` 交回的**所有**下落折成 `("denied", …)`，桥那条线的
  "缺必填"也落 `denied`。而扩展壳一颗 `fail()` 表是五档分明：`NOT_REGISTERED→not-registered`／`BAD_ARGS→error`／
  `SURFACE_DENIED→surface-denied`／`NOT_GRANTED→not-granted`／`NOT_APPROVED→denied`。**`denied` 在那套词里专指"人摇了头"**，
  桌面却拿它当"闸拦了"的万用词 ⇒ `audit.rs:88` 卷首那句"两壳账本并读靠 subject/channel 两颗"只兑现了一半——并读的另一半就是这颗词。
  束2 再往里加闸③（`not-granted`）的话，三档会并成一词，所以⛔ 等束2，本批收口前就地补。
- **为什么这⛔ 是文案问题**：`sys.readAudit` 的 description 明写着给 agent 自查"刚才那几枪的 verdict/traceId"；
  `NOT_APPROVED` 那句 hint 教它"人没点头＝⛔ 循环重试"，`SURFACE_DENIED` 那句教它"这是工程自己写的收窄＝⛔ 靠重试绕过"。
  两句话的下一枪不同，而账上现在⛔ 分得出是哪一个。
- **两颗新证人的形状**：`gates::verdict_table_is_the_one_the_extension_logs` 把"正本"读回来比——逐对现读
  `toolRegistry.ts` 的 `fail('CODE','verdict')`、再比 `apiAudit.ts` 那七值名册、**并钉调用点整行字面量**（⛔ 只比表：
  表对了而调用点折回字面量，就是本批那副脸）；`mcpserver::bridge_logs_bad_args_as_error…` 真打一枪（`fs.writeTextFile`
  缺 `uri/content`）后**从日档读那颗 verdict**。台臂 M64/M65 各打红一头，`judges=31・arms=66・BAD=0`。
- **顺带把这台仪器自己的两个洞堵上**：束1 挂的 7 把尺⛔ 配 `RED_PAT`（红名怎么数）⇒ 台架跑到那颗就 `KeyError` 崩在半路，
  于是起手加两把差集尺——`CMDS ⊖ M0 正件名册`、`CMDS ⊖ RED_PAT`，非空⛔ 起跑。**"臂定义了"⛔ 等于"臂跑过了"**：
  8AA 那句"新臂各打两壳独立红"从写下到真有读数隔了一整批，靠的只是 `py_compile` 过。
- ⚠ 同一批的环境读数作废过一次：本机 `node.exe` 于 19:06 掉出 PATH（`D:\NVM\nvm\nodejs` 目录还在、里面⛔ 那颗 exe），
  跑批 36 格 `exit=ENOENT`＋台架 pnpm `rc=1/red=0` 而 `red=0`＝**一把红名尺都没抓到，这种"红"⛔ 属于被测代码**；
  绕法只给自己那条命令 prepend 版本目录，⛔ 跑 `nvm use` 改全局状态。收口数全部来自重跑（见 8AB）。



