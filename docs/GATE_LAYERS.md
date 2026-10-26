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
⚠ 记两桩自坏：假宿主的编译域扩展名那份是**抄件**（产品主人＝`shared/verilogDomain.ts`，漂移闸⑩钉双壳同数，⛔ 顺带钉这颗抄件）；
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
- ⚠ **自己的重构打红自己的证人**两颗（漂移闸⑤、漂移闸⑬）：⑤ 钉的是 `sync-webview.js` 里那句 inline 拷贝的字面形状，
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
   TS 那一头归 `projectScan.test.ts`（它按非注释行扫），漂移闸⑯ 只管 Rust 那一头。
4. **块注释里的 `*/`**：文档注释里写 `'**/*.v'` 会把注释当场关掉，tsc 交回一串 TS1109/TS1127"未终止的字符串"——
   比静默改语义便宜（语法期就炸），但同样是**引用禁项字面串要放行注释里**。
5. **判红谓词按输出格式写**：`test result: FAILED. (\d+) failed` 抓不到 cargo 真形（`17 passed; 1 failed`，颗数在第二个数位），
   vitest 汇总行带 ANSI 色码 ⇒ 六臂里五臂被记成 `BENCH-BROKEN`。本台架把"`rc≠0` 而红名 0 颗"专门归成一档＝**先怀疑台架**，
   再怀疑产品。同档另一颗：win 上 `subprocess.run(list, shell=True)` 只认第一颗 token ⇒ 参数全丢，改 `pnpm.cmd`＋`shell=False`。
6. **needle 现读现抄**：M5 我凭记忆写的那条 old/new 一模一样（"改坏"＝没改）。靠 `mutate()` 里"needle 必须恰好出现 1 次"
   那颗守卫兜住——**可重入/唯一性守卫自己要有正件**（名册 479 那条同一形状）。

### ⑤-补16 R172：首页那颗 `slice(0, 12)` 才是真凶（r164 11→15 格＋cap 族成对判＋漂移闸⑯ 钉回包键名）
登记 §4#28 时我说的是"宿主截到 200 而不说"。现读更正：**首页自己只画 12 张卡**，而桌面壳打开 `.djs` 的唯一入口就是这张卡
⇒ 第 13 份文档在屏幕上等于不存在。这一批把两头的静默一起收：宿主回 `{list,total,truncated}`（`capInfo` 一颗判据，
`cap` 族 5 案 vitest↔cargo 成对判，边界钉"正好 `SCAN_CAP` 颗⛔ 算截断"），页面说三句真话＋一颗「展开其余 {n} 份」。

- 新档 `r164` [11]/[12]（本批跑：`PASS 15 / FAIL 0`）。读数：[11] 前 12 张／点后 15 张，那句是「共 15 份，这里列出 12 份」；
  [12] 假宿主 `capDocs:3` 演截断 ⇒「共 4 份，这里列出 3 份」＋「只读出前 3 份（清单帽）」两句同场。
- **两臂第一跑红在我的数法而⛔ 在产品**：`a.card` 把首页两张静态卡也数了进去（现读 14/17），改成 `a.card[href*="open="]`
  才是"工程文档"那一节。⇒ 数 DOM 的尺要先问「这一节之外还有谁戴这个 class」，与"数调用点次数⛔ 等于数主人"同一颗问法。
- **⛔ 为闸门把产品做成参数**：截断那一格用假宿主的 `capDocs` 演（200 颗空档演不起），
  真帽的语义由 `cap` 族夹具判——屏幕侧量的是"那句结构在场"，⛔ 拿它当"200 那颗数被量过"（已在 §4#28 与 §6 第 9 条第 3 小条写明）。
- 漂移闸⑯ 新增那一档问的是**那一颗 case 的体内有没有这两颗键**（抽取体＋颗数门槛），⛔ 钉整行字面量——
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
  ⚠ **R200／#150 现读改口（这一段今天是史料，⛔ 当成现状读）**：那把"零写面"的钉**已经翻过**且翻得正当——R163-C 上了在屏浮卡、R190 补了 `fs.writeTextFile`，现读注册表＝**8 颗（3 读＋5 写）**，其中只有 `fs.writeTextFile`／`host.importLegacyData` 两颗 `requiresApproval:true` 真经浮卡，其余三颗按契约档位＝写新文件/新键（与 `fs.createFile` 同档）。
  现行锁⛔ 再是"零写面"，而是⑬那三道（写面⊆拍板册＋审批颗⛔ 逃出四名单＋放行必经浮卡）＋cargo `registry_authorization_matches_the_contract`（授权四字段逐颗对契约）。
  这批同时把**同一颗坏话**从三处面向 agent 的字符串里摘掉（`mcpserver.rs` 文件头、`sys.listTools` 卡片 description、`NOT_REGISTERED` 的 message/hint）：颗数与写面下落一律由回包现报（`total`/`scope`），因为 `mcp/mcp-server.cjs:85` 会把这些串逐字送进 MCP `tools/list`。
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
 - ⚠ 顺手照出来、本批⛔ 动的那半：`returns` 仍⛔ 纳进对账（四颗分岔）＋`sys.listTools` **同名两义**（全册 60 颗（现读）对桌面 11 颗）＝登记 §4#37／任务 #113。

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
  `contributes.configuration`（16 颗：语言＋compile 五＋sandbox 八＋bindings 一＋agent 一；R200／#115 后半给"哪颗后端在答"补上那颗键）。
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

### ⑤-补29 R200 束3＋束4：桌面编译失败第一次有证人（r164 15→26 格），文档通道那颗坏信封第一次被拒在动盘之前（r154 10→11 格）

- **束3 加的那 11 格量的是同一族的三件事**（`tests/r164-desktop-compile-gate.cjs` [15]–[23]）：① 全文与短提示分家——
  宿主/上游那句话的**整段**要留在屏上（80 份 `long-detail ` ＋一颗 `<img src=x onerror=…>` 恶意字面量逐字读回、
  且 `window.__diagInjected` 不被点亮＝正文按文本渲染）；② 真 WASM 那两条下落各钉一格——真语法错要有**原始日志**可展开
  （⛔ 停在 `Unknown error`）、有名网多驱动要出图＋警告⛔ 冒充失败；③ 两壳分壳——VS Code 照旧上送原生 Problems、
  桌面⛔ 叠第二块面板。**为什么这些⛔ 能用静态尺替**：这一族四条红全是从真浏览器里读出来的（`r200e` 22/4），
  而同一批的 `tsc`＋vitest＋漂移闸全绿——缺陷住在"日志归属＋实例生命周期"这种只有真跑一次才暴露的形状上。
- **束3 的运行时证人**：`tests/unit/verilogRuntime.test.ts` 7 颗（⛔ 真综合，演的是控制流）：日志不串台／`callMain`
  异常后重建／并发等待者按实例身份复核／初始化失败可重试／初始化与两处转换失败都带**已捕获日志＋原始 `cause`**。
  后三颗是审查代理指出"证据仍会丢"之后**先复现成真红**（3 failed）再修的——顺序很重要：先让尺咬到，再改码。
- **束4 那一格（r154 [6d]）的形状**：坏信封经**该页真用得着的那条通道**注入（那颗页装的是 VS Code 形状 ⇒
  `acquireVsCodeApi().postMessage({vvh:'doc',op:'edit'})`；第一版我用了 `window.__TAURI__` 而那颗不在场＝仪器自坏），
  判据三颗一起看：盘上字节没动、画布没被清空、屏幕上那句说的是"没带正文"。假宿主 `tests/_dochost.cjs` 同步跟着拒——
  它一跟旧形状，闸门量的就是⛔ 真宿主的行为（名册尺⑮那一族）。
- **分工写死在这里**（#129 欠的那句正文）：浏览器那两格（r164 [13]/[14]）喂的是测试自己写的字面量 `config`，
  所以它们只证**"折叠结果→上屏"**；"读盘→折叠"那一环由 `cargo` 的 `get_config_reads_the_project_settings_file`／
  `get_config_says_where_its_values_came_from`（temp 工程根真档）＋ `tests/unit/hostConfig.test.ts`（≥15 案成对夹具）担住。
  ⛔ 再把"接进假宿主"当修法：那颗宿主是 `page.addInitScript` 注进页面的，⛔ 能 import 仓内 TS 模块（本批自己写的修法
  过不了可行性预检，已归 #129 更正）。
- **台架**：新增五把尺 `runtime`／`doccargo`／`doc134`／`r154`／`aclcargo`，`judges` 由 **31 → 43**（那颗数是仪器自己打印的：
  `python .tmpbuild/r171-bench.py MZZZ` 起手预检跑，顺带把全部 44 臂的针各数一遍＝零颗过期）；
  新臂 **M76–M88**（束3 八臂、束4 四臂、束5 一臂）目前 **BAD=0**，每臂起手现读"针命中恰一颗"。三臂的期望写成 `gate=red; runtime=green`
  这种**成对**形状，是为了让"改坏一处而旁证未动"这一形也留字。⚠ 束5 那臂（M88）与 `aclcargo` 那把尺**还没真跑过**——
  它依赖一次 `cargo test`，而本批全量链在途，跑完才把读数补进这一行（"臂定义了"⛔ 等于"臂跑过了"，见 ⑤-补28）。
- ⚠ 这一批欠的两项（⛔ 算已验）：① 桌面 `pnpm app` 真机点验（那块诊断区的脸＋#142 的菜单／选目录／多窗在途隔离）——归他跑；
  ② `useHostCompile` 的 `seqRef` 乱序防护**⛔ 一颗证人**（仓里没 jsdom／@testing-library，假宿主也⛔ "延迟交回编译单"那颗注入点）
  ＝登记未验证、⛔ 进发布说明。
- **三颗仪器课（都进名册 755～ 那一族）**：`+ FATAL` 那一跑会被 `(\d+) FAIL` 读成**绿**（r154 首跑 `9 PASS / 0 FAIL + FATAL`，
  少跑的那几格从此无声）⇒ 台架 `run()` 现在见 `+ FATAL` 就标 BENCH-BROKEN，并给 r154 补上 r164 同形的 `bad()`；
  cargo 按名筛的**命中集合只能数出来**（`--offline doc` 那跑 4 passed⛔ 含新证人＝假绿，改成 `--offline envelope` 才数到 23）；
  `Edit` 会整档翻行尾而 `core.autocrlf` 让 `git diff` 两向都看不见（四颗档 work 是 CRLF、HEAD 是 LF，按字节归一后 `numstat` 前后相等）。

### ⑤-补30 R200 束5~6：桌面那颗"授权⇔代码"的尺被**自家 crate 现读否掉**；`.vscode/settings.json` 改按编辑器的规矩读（#132／#147／#138 第三对）（2026-10-24）

- **束5 改口（我自己写坏的那半颗）**：那一版给 `src-tauri/capabilities/default.json` 补了 `dialog:default`，理由写着"桌面 `window.dialog()` 不吃授权＝真机选目录当场被 ACL 拒"。
  按 `Cargo.lock` 现读的那版插件源码（**2.8.3**；我第一次读到的 2.7.2 是另一面镜像里的旧副本）否掉：`src/desktop.rs:172 pick_folder` 把 rfd 直接扔进 `run_on_main_thread`，
  全程⛔ 进 IPC、⛔ 查授权（同 crate `lib.rs`／`desktop.rs` 现读 0 处 acl／ipc；授权只在 `commands.rs` 那一面生效＝只有 JS 侧调用会撞）。
  ⇒ 那颗授权既保不住 #142 的选目录，又白给 webview 一扇原生对话框的门（#167d 关的就是它）。**已摘回只剩 `core:default`**，
  证人换成**双向**对账 `tests::capabilities_grant_exactly_what_the_webview_can_reach`：扫仓库根所有 `*.html`＋`src/**.ts(x)` 的**调用形状** `tauri.<模块>.<方法>(`（⛔ 写死入口名册，⛔ 数注释里的散文），
  正件＝`core.invoke('vvh_request')`／`event.listen('vvh-message')` 两颗逐字在场；`#132` 那句"see PROOF below"同时换成可寻址依据（`PRODUCT_FORM` §2.3 的 2026-10-21 真编译实证）。
- **#147（`.vscode/settings.json`）**：这颗档的格式主人是**编辑器**，而桌面此前用严格 JSON 读它＝一句注释把 15 颗设置整份折回默认，扩展壳照生效＝同一工程两套真值。
  新增 `protocol.rs::strip_jsonc`（状态机：行注释／块注释／尾逗号／BOM；`"a//b"` 这种**字符串里的 `//`** 原样交回）。
  ⚠ 同批复正一颗旧证人：`get_config_says_where_its_values_came_from` 原本拿"带注释的那份"当**读不成**的夹具（`// VS Code 容注释而 serde 拒`）——修完之后那格红的就不是"读不成"了，
  换成真坏 JSON（括号没关），并加一拍钉**跨行块注释⛔ 能把报错行号折掉**（`assert … contains("line 4")`；这颗是 #141 那一族的邻居：诊断出口要说得出行号）。
  裁决口径：⛔ 把 JSONC 剥离器复制成 Rust＋TS 两份去伺候工程自己的档——`.vv/api.json`／`.vv/api.grants.json` 仍严格 JSON（两壳各自 `JSON.parse`／`serde_json::from_str` 现读同形，`grants` 两边都剥 BOM、`api.json` 两边都⛔ 剥＝**两壳一致**），
  代价＝`CONFIG_PROTOCOL` §9.1 补了那颗"读者会抄错"的规矩句（本文 `jsonc` 代码块里的 `//` 是写给读者看的，抄进档＝整份拒绝、那句进 `status` 回包的 `override.rejects`）。
- **#138 第三对**：原判"三对⛔ 进数字名册，其中写帽连主人都没有"现读推翻两对（①-c 钉 `TEXT_WRITE_CAP`、② 段钉 `SOURCE_READ_CAP_BYTES`）。真欠的是 `readAudit` 那两颗数——
  桌面把 50／200 塞在 `.unwrap_or(50).clamp(1, 200)` 一串字面量里（那颗文件头还记着上一次"帽 500 与 200 分家"的读数），两边都**改一边不会红**。
  已收成两边同名常数＋新闸 `tauriMirror` ①-e（四颗数两两成对＋**钉调用点整行字面量**，防"常数在而没人用"）＋台架 M90／M91 各打一头。
- **登记更正与新增**：`#145` **结案**（"pendingApprovals 是字面量"那句⛔ 成立——桌面 `approval::pending_count()`、扩展 `pendingApprovalCount()` 都数在途颗；只剩 `gatesPresent` 恒真而那是按设计，证人 `protocol.rs:1866`）；
  `#124` 成立（两壳 `errf`／`fail` 现读并集 **9** 颗码，生成的 agent 面文档只列 5 颗，缺 `BAD_REQUEST`／`HANDLER_ERROR`／`NOT_FOUND`／`TOO_LARGE`）；
  新登 `#148`（`.vv/project.json` 文档当配置而运行期**零读者**）与 `#149`（r60 那两炸——**同批内即复正**：是闸门裸读全局⛔ 等，⛔ 产品坏，见下面"归责"那条）。
- **本批收口读数（全部现读，2026-10-24 02:30~02:35）**：
  跑批 `node tests/run-all.cjs` ⇒ **77 格 GREEN=74／RED=3／ENVRED=0**；vitest 全量 **532 passed（24 档）**；cargo 全量 **63 passed / 0 failed**，
  且起手差集现数 `盘上 #[test]=63 ↔ 跑出 ok=63 差=0`（两颗新证人在场，⛔ 再让"按名筛"糊过去）；`pnpm api:doc` 两次 sha 相同（`44472cf595f1af78`）⇒ 生成器稳，那颗 `M docs/API_REFERENCE.md` 只是相对 HEAD 没重生成过；
  台架 `judges=43`（⛔ 新增尺名，故未变）、臂到 **M91**、`M88/M89/M90/M91 各红一头 BAD=0`；JSONC 预检 `.tmpbuild/r200-jsonc-probe.py` ⇒ `MISMATCH=0` ＋ `LINE-PRESERVE orig=4 cleaned=4`。
- **三格红的归责（同格两跑相反⇒只能靠单跑，名册 725/788）**：**三格全部复正为"时序／仪器坏"，⛔ 一颗产品回归**——
  `r164-desktop-compile-gate` 单跑 **26 PASS/0 FAIL rc=0**、`r53-fsm-gate` 单跑 **10 PASS/0 FAIL rc=0**（批内都是 `Execution context was destroyed` 或一行 FATAL 而 `fail=0`）；
  `r60-part-binding-gate` 我第一次单跑读到 **5 PASS/1 FATAL rc=1**，当场把它登记成"唯一产品红"（#149）——**那颗判断在同一个 20 分钟里被自己的复跑否掉了**：
  批内那次炸在**第 1 次** `cells()`（`pass=0`，取右键落点那句），单跑那次才走到 [5]＝同一 helper、**不同调用点**＝时序族而⛔ 产品族。
  闸门就地补上"有界的等"（`awaitPaper` 20 秒）＋现场四读数（`url`／`host`／`type`／`cells`）⇒ **7 PASS / 0 FAIL / 0 UNVERIFIED rc=0**，
  [5] 现在带着现场过：`基线 2 颗 → 之后 3 颗｜现场={"url":"/gates.html","host":true,"type":"object","cells":3}`（"删除定义不影响已放置实例"这条第一次是**带着证据**过的）。
- **第五颗仪器课（本批最该留的一条）**：helper **裸读**外部状态（`window.__sandboxPaper.model`）＝把"仪器没等到"报成"产品把页面搞崩"，代价是我据此登了一颗**假产品缺陷**。
  两条口径：① 判"产品红"之前先问这颗读数**等过没有**——要的是有界的等＋超时交回现场，⛔ 一个 TypeError 让整格变 FATAL；
  ② 崩也要数进 FAIL：`FATAL` 那行 `run-all` 的解析器⛔ 认，"少报的格数"就被读成"没问题"（r60 的 `catch` 现在走 `bad('[运行] 闸门自身炸', …)`，
  且那里⛔ 引用 `perr`——它 declare 在 `try` 里，仪器会在自己该说话的那一刻再炸一次，名册 734）；早退回 `process.exitCode = 1`＋`return`，⛔ 用 `process.exit` 跳过 `finally` 留孤儿 Edge/vite（名册 743/759）。
- **四颗仪器课（进名册 784~788）**：引外部 crate 的行为先按 `Cargo.lock` 现读**版本**（同盘两颗版本是常态）；ACL 类对账要按**调用方**分岔（"加固"与"开门"⛔ 写进同一句话）；
  一把尺的实现⛔ 可以宽过它文件头声明的射程——尺红时先问"它抓的对不对"再问"我写的对不对"（`contractSchemas` 的 id 对账扫整节而注释说⛔ 管散文，我在 §9.1 写的 `project.json` 被自己抓红；改法＝收窄到 fenced＋后台架 M92 钉住示例里的野 id 仍要红，防"收窄＝做哑"）；
  文档里"这几份文件都按 X 读"这种**全称句**要把每一项的读者现数一遍（正是那次数出了 #148）；`--reporter=basic` vitest 5 ⛔ 有这颗⇒被当成自定义 reporter 去 load，一整跑直接作废（新旗标先照仓里已经在跑的那颗形状）。

### ⑤-补31 R200 束7（#139）：桌面⛔ 工作区信任⇒把"可执行文件从线上来"整条路关掉，并给这颗不对称立一把尺（2026-10-24）

- **这颗闸为什么⛔ 是"再弹一张卡"**：扩展壳挡"未信任文件夹 spawn 外部进程"靠 `vscode.workspace.isTrusted`；桌面壳⛔ 这颗概念。
  两个候选里选了**收自由度**（可执行文件＝固定表，覆盖只走 `VV_NODE`／`VV_AIDER_BIN`／`VV_CLAUDE_BIN`），⛔ 选"每次跑 agent 弹一张审批卡"——后者与 #140 的裁定（用户自己按下的动作⛔ 再过一道闸）相反，也把"确认外部程序"变成每次要点负担（他明说过那是缺陷）。
  表定死三颗不是新造的规矩：mock 那一颗一直走 `VV_NODE`，因为**打包壳的 PATH ⛔ 赌**（那颗文件头早写着）。线上来的一句 `command`＝`[API_BAD_ARGS]` 当场拒＋说出替代路（⛔ 静默收下又⛔ 用它＝"写了没人吃"的反面：写了会出事而调用方不知道）。两壳同一刀，含前端 `AgentHost` 的类型（留一颗"能填而填了就报错"的键也是坏形状）。
- **新尺 `tauriMirror` ①-f 立的是"来路"而⛔ 是"字面量相等"**：两颗外部 CLI 的 env 键名两壳逐字同名；mock 那颗**有意不同**（扩展壳 `cmd = process.execPath`、桌面 `("VV_NODE", "node")`），于是各钉一颗调用点。台架 M93（桌面键名分家⇒红）／M94（扩展把拒单摘掉⇒红），本轮真跑各红一头。
- **我这束自己踩的两颗**：① `--reporter=basic` 又用了一次——名册 787 记的就是它，同一批内第二次犯；② ①-f 第一版拿 `expect(tsAgent).not.toMatch(/VV_NODE/)` 当"不对称"的证据，而那颗串在 TS 里合法出现两处（env 表＋注释）⇒**尺自己假红**（我第一次把"我没读到"写成了证据）。
  口径：**登记一条不对称，要写成"两边各自必须出现什么"，⛔ 写成"另一边⛔ 得出现什么"**。
- **本束读数（现跑）**：`pnpm build` rc=0（tsc＝"还有没有调用点读那颗"的尺）；vitest **533/533（24 档）**；cargo **65/0** 且 `盘上 #[test] ↔ 跑出 ok` 差=0；`pnpm api:doc` 首跑按设计红（"漂移＝再生成落盘＋当场红"）、再跑绿、两次 sha 同；台架 `judges=43`、起手预检全过、`M93`/`M94` `BAD=0`、跑完核盘⛔ 残留变异。

### ⑤-补32 R200 束8（#117＋#128）：账本那两颗数立了尺，四条仪器口径同时被这批逼出来（2026-10-24）

- **数数的尺⛔ 扫到描述它自己的字**（本批新形状）：我在 `audit.rs` 的注释里写了三遍 `#[test]`（讲"三张脸为何挤在同一颗测试"），那颗"盘上 `#[test]` ↔ 跑出 ok 差=0"的尺当场从 68 读成 70⇒看着像"两颗漏跑"。
  真数没变，坏的是尺的形状。修法＝按**整行形状**数（`^[[:space:]]*#\[test\][[:space:]]*$`）而⛔ 裸 substring；收口句把**两颗数**都写出来（行锚 68／裸串 70），读者才查得出差的那两颗是谁。与 ⑤ 记过的"禁项尺⛔ 吃到自己正文里那颗禁项"是同族，另一副脸。
- **同名字面⛔ 同语义⇒不对称要配一颗正向断言**：`channel_state` 与扩展壳 `auditChannelState` 四颗键名同一套，而桌面 `pending` 恒 0（一枪一行直写、⛔ 缓冲）、`ready` 两壳答**不同**问题（工程开户 vs 账目录在场）。
  先只写在注释里＝⛔ 用到了（⑤-补31 那句口径的补半）；现在 ①-h 钉 `/"pending": 0,/` 一颗**在场**断言，并在 `desktop.ts` 的类型注释里说清那颗恒 0 是口径而⛔ 漏填。反面形状＝拿 `not.toContain` 那种禁项当"不对称已登记"的证据。
- **一颗尺按"邻近"匹配＝它咬得住只靠距离**：①-h 第一版用 `create_dir_all(...).is_err()` 后 160 字符内找 `note_lost`。三张脸里摘掉任何一颗都能红，但**红得靠"下一支离得够远"**——把两条 eprintln 改短一点就静默假绿。
  改法＝按**支**切（`slice(from,to)`）再各自问那颗 `note_lost`，三臂（M97/M98/M99）各摘一支验一次。同一条口径也用在 ①-g：字段名册只取**函数体内**比，整档 `contains` 会把我自己那句对比注释当成证据（本批第一跑就是这么"绿"过一次）。
- **收口链的顺序是判据的一部分**：`pnpm build` → **`pnpm api:doc`** → `pnpm test`。我把 test 排在 api:doc 前⇒两颗红：一颗**真**（改契约 `description` 忘了同批改 `extension/src/i18n.en.ts` 的英文对照，那颗双向尺抓到），一颗**假**（文档漂移那格吃的是还没重生成的那份档）。
  而且那颗尺的射程比我想的宽：**改英文表也会让 `docs/API_REFERENCE.md` 漂一次**（英文列是生成物的一部分，现读 `API_REFERENCE.md:1236` 就是 `i18n.en.ts` 那句）。⇒ 改契约文案＝`defaults.json`＋`i18n.en.ts`＋api:doc 重生成**三处同批**，少一处就是那把尺的红名。
- **反向活验那一格⛔ 能省**：`r195` [9]（注入 `lost:3`⇒角标出现"审计丢账 3 行"）之外补了 [10]（`lost:0` 且 `ready:false`⇒角标**不开口**）。只验正号抓不到"守卫写坏⇒每天起手一句假警报"，而警报一旦成噪声就等于这颗没做过。
- **本束读数（现跑）**：vitest **535/535（24 档）**；cargo **68/0** 且盘上 `#[test]`（整行形状）=68↔跑出 68 差=0；`node tests/r195-status-dock-gate.cjs` **9/0 rc=0**；`pnpm ext:check` rc=0；`api:doc` 首跑按设计红、再跑绿；台架 **M95–M102 全 OK・BAD=0・`judges=47`**（新四把尺同批进 `RED_PAT` 与 M0 名册，起手差集断言照过），跑毕三处被变异过的档针全部现读命中一次⇒⛔ 残留变异。
  ✅ **M0 pristine 整跑已照**（两批欠的那颗总账）：`python -u .tmpbuild/r171-bench.py M0` ⇒ `arms=1 BAD=0`、**47 把尺全 green**（含三颗 Playwright 活验 `gate`／`dockgate`／`r154` 各 FAIL=0）、`rc=0`；起手预检扫全部 94 臂的针，⛔ 报出一颗 NEEDLE-STALE＝针全在场（03:25~03:28 UTC）。⚠ 剩下的欠项只有：`writeln!` 失败那张脸的本机正件（登记未验证）。

### ⑤-补33 R200 束9（#150＋#151）：agent 读到的**元数据**也算运行真相——三处"抄第二遍"的话与那颗硬写的 `surfaces`（2026-10-24）

- **这一族的入口是一颗禁项尺差点⛔ 咬人**：`tauriMirror` ①-i 第一版把 hint 那一段切成 `split('API_NOT_REGISTERED]')[1]` 之后到**文件尾**（尾锚 `").to_string()"` 没命中——真代码里那是 `" }).to_string()`，中间隔着一颗花括号）。
  后果＝切片吃到了我自己那颗 cargo 测试的断言消息（里面逐字写着禁项字面量"真过浮卡"）⇒ 禁项尺恒红；反过来，如果那条断言写的是 `contains`，它就会**恒绿**。
  口径：**切片必有尾锚**，且尾锚要按代码的真实形状现读（⛔ 猜"应该长这样"）；同一条也补进了 cargo 那颗（`.split(';')` 改成 `.split("}).to_string()")`——原先能过是靠一句字符串里用的是全角 `；`＝**运气**，⛔ 是判据）。
- **"数由回包现报"⛔ 等于"数可以出现在描述里"**：`sys.listTools` 卡片 description 曾写"写面…恒为 0 颗"、`NOT_REGISTERED` 的 message 写"只读 8 颗"、hint 写"写面五颗…真过浮卡"，而 `mcp-server.cjs:85` 把它们**逐字**拼进 MCP `tools/list` 与报错＝这三句是 agent 的决策输入（不是注释）。
  修法⛔ 把 0 改成 5：把数从话里拿掉，句中指回 `total`/`scope` 与档位名（`requiresApproval`）。⇒ 与⑤-补31 那条"登记不对称要写成正向断言"配成一对：**禁项必须自带正件**，否则"把话做哑"也算通过。
- **#151 的成对判落在"来源"而⛔ 在"值"**：桌面目录原先硬写 `surfaces:["mcp"]`——单看值永远"对"（本桥确实只有 mcp 面），错的是它⛔ 那份**生效**账。
  所以 ①-i 钉三颗：① 函数收 `contract: &Value`（签名）；② 调用点 `tools_list_json(&contract)`（⛔ 换成默认账——M104 就是打这一维，表对了而源断了＝还是两份真值）；③ 扩展壳那颗 `surfaces: ct?.surfaces`（成对的另一头）。
  再加 cargo 那颗把"目录说的"与"闸做的"放进**同一跑**：裁面后目录说 `["ui"]`、真打一枪得 `SURFACE_DENIED`——两个断言中间任何一处反了都会红。
- **契约那颗 ` | ` 分支表本轮被证明咬得住**：M107 把桌面那支改窄（摘掉新增两颗）⇒ ⑬ 当场红。
  先前它只在"整串相等"这一维上比过，这条臂是那张表**第一次**被反向验到（"有尺"⛔ 等于"尺验过能红"，本档反复记的那笔债在这里清了一格）。
- **本束读数（现跑 03:36~03:38 UTC）**：`pnpm build` rc=0・`pnpm ext:check` rc=0・`pnpm api:doc` 首跑按设计红／再跑绿（幂等）・vitest **536/536（24 档）**・cargo **70/0**（盘上 `#[test]` 整行形状＝70，差=0）・台架 **M103–M107 五臂各红一头・BAD=0・`judges` 47→49**（新两把同批进 `RED_PAT`＋M0 名册，起手两道差集全过）；跑毕三处被变异档的针现读各命中一次⇒⛔ 残留变异。
- ⚠ **照旧欠**：#151 只把目录接上生效契约，agent 仍⛔ 一颗不问也知道的预演（＝#146）；桌面真机点验（含束8 那颗角标）归他。

### ⑤-补34 R200 束10（#115 前半）：屏幕上那句"谁在答"改吃宿主真值——一颗仪器账是**台架自己抓到**的（2026-10-24）

- **这颗缺陷的形状不是崩，是假话**：面板抬头恒定"AI 助手"＋每行前缀逐字 `AI:`，而 `configure()` 在 `src/**` 零调用点＝两壳只能跑 mock。四颗入口现读全为 0（命令 31／配置键 15／menus／UI 调用点）。修法先把"名册与可用性"收成一份主人（`shared/agentBackends.json`＋纯函数判据），两壳才有一句话可念；⛔ 先在面板上写个"AI"再去找真值。
- **可用性判据⛔ 能 spawn 探路**：这颗挂在 `status` 上，而 `status` 每读必进账（§9.5）——探测一次＝灌一行账，打包壳还会弹控制台（他那条"⛔ 让用户重启／自己开外部程序"的规矩同样管到这里：程序要么自己搞定，要么就地摆出来说清楚）。所以只看"PATH 目录里有没有那个文件名"，跑不动的选项⛔ 藏起来而是**摆出来带原因**（`本机没找到 · node（或设 VV_NODE）`）。
- **⚠ 本批最该留字的一条：针过期是仪器自己报的**。改了 `dispatch.ts` 那行 status 返回值（补 `agent: agentReadout()`）⇒束8 的 M101 针（`, audit: await auditChannelState(context) };`）命中 0 次。
  起手预检在 ONLY 复称模式下**照旧出声**（那句 `NEEDLE-STALE（1 颗针过期，ONLY 复称不拦但要看清）`）——这条"只在整批才开口"的预检，用在复称单臂时本来会静默；靠的是"照样 print 那颗决定不拦"这一步（名册 734 那一族）。按新形状修针后复称 `M101 OK mirror=red(2)`。
  口径重申：**搬走/改写一段代码＝同批搬走指它的所有针**；"我改了实现而台架没报针过期"⛔ 等于"针还在"，只代表这一次改动没撞上锚点。
- **成对判又长一格**：`availabilityCases` 五案（空 PATH／PATH 命中／env 覆盖决定性／覆盖指空不回落 PATH／Windows 后缀）两壳各吃同一份。
  案里路径一律写成 `目录 + '/' + 文件名`——那是那颗主人的拼接形状；反斜杠版第一跑就把 Rust 判红（`C:\tools\node.exe` ↔ 程序拼出的 `C:\tools/node.exe`）＝**夹具违反了它自己那行的说明**，改案而⛔ 改拼接（两壳一致优先于"看起来像 Windows"）。
  另一处同理：`sep` 由案给（⛔ 由 `cfg!(windows)` 猜），否则同一份案在两壳跑出两种答案，那颗对账自己变成新的分家。
- **共享状态留给运行期，判据做成纯函数**：`readout_of(Option<&AgentConfig>)` 与 `availability_rows_with(env, path, exists, is_windows)`——cargo 各臂同进程并行，测试碰 `CURRENT`／碰真 PATH 就会互相顶掉（束8 那颗 `LOST` 同一副脸，这一次是**提前**按那条口径设计的，没再踩一遍）。
- **本束读数（现跑 03:53~03:59 本地，收口链一条串行）**：cargo 全量 **72/0**（盘上 `#[test]` 整行形状＝72 ⇒ 差 0）・vitest（`tauriMirror`＋`agentBackends`＋`i18n`）**45/45**・全量 vitest **541/541（25 档）**・`pnpm build`/`pnpm ext:check` rc=0・`api:doc` 首跑按设计红→再跑绿・台架 **M108–M113 六臂各红一头・BAD=0・`judges` 49→52**；105 臂的针预检（修完 M101 后）全命中一次。
- ⚠ **本束欠的一颗红**：收口链末端的台架 M0 pristine 交回 **`arms=1 BAD=1`**，红的只有 `gate` 一把（`r164-desktop-compile`＝`PASS 16 / FAIL 1`，那颗 FAIL 是"闸门自身炸"）。归责＝束10 我自己把 `title` 改名而那条活闸的 boot marker 还按 `button[title="AI 助手"]` 认元素 ⇒ 30 s 超时、后面 10 格⛔ 跑到。已在束11 结案（#153・成对钉 M114/M115）。**"pristine 全绿"这句本束⛔ 成立**，那颗数不许被下一批读成"上一批已绿过"。

### ⑤-补35 R200 束11：活闸的锚点⛔ 吃上屏文案——一颗"⛔ 在射程的消费者"怎么把整批读数说成绿的（#153）（2026-10-24）

- **这一族的脸**：产品改一句上屏的文案（`title`），而 `tests/**.cjs` 里那串按文案找人的选择器⛔ 跟着改 ⇒ 活闸在 `waitForFunction` 上超时、档头写一句 `[运行] 闸门自身炸`，其后十格一格没跑。三批尺（vitest 45/45・cargo 72/0・全量 541/541）全绿——**它们的射程里没那串选择器**。
- **口径①（新）：改一句上屏文案＝同批问"哪串选择器按这句话找人"**。它是⑤-补31/33 那条"搬走一段代码＝同批搬走指它的所有针"的补半：针⛔ 只在测试档里，也住在**仪器的选择器**里。修法⛔ 把文案改回去（那是把假话留下），而是给元素配一颗与文案无关的锚（`data-testid`）＋**成对钉**：产品那颗锚在场・仪器那串钉死，两头各配一臂（M114/M115）——单写禁项（`⛔ 再出现旧文案`）＝把尺子做哑也算通过。
- **口径②：`PASS \d+ / FAIL \d+` 只数红，⛔ 数"跑到几格"**。那颗 FAIL 是"炸"而不是"少跑"，所以"16/1"读起来像小问题，实际是**十分之一的名册没被跑**。#108 欠的"格数名册"尺照旧开放（本批⛔ 顺手做——它要连 `run-all.cjs` 那颗 77 格一起设计，⛔ 让一颗只钉 r164 的假尺顶掉）。
- **口径③（兑现）：M0 pristine 整跑的价值＝它跑的是"没人指望会红"的尺**。束8 立这条时把它当"结旧账"，这一次它替我抓到**上一批已交付**的回归 ⇒ 每批收口照跑，⛔ 用"上批全绿"顶掉；而那颗红**归责顺序**＝先问"我这批改过哪句上屏的话/哪段被针住的实现"，再问"产品坏了"（这次两者都不是产品）。
- **在册（#153·⛔ 本批修）**：`tests/**.cjs` 里"按文案认元素"的选择器现读 **91 处／52 档／去重 21 句**。一次换成 `data-*`＝把一颗缺陷修成全仓清扫，且那些老闸本轮跑不到＝⛔ 验。走"谁改到那句文案，同批换那一颗锚"。
- **读数**：`vitest run tests/unit/tauriMirror.test.ts` **25/25**・台架 `M114 M115` **arms=2・BAD=0**（各红 `mirror` 一颗）・`node tests/r164-desktop-compile-gate.cjs` **PASS 26 / FAIL 0**（束10 少跑的十格回来）。收口链（build/ext:check/api:doc/全量/cargo/M0）的数记在 CHANGELOG 束11 那节，本档⛔ 复述一遍过期数。

### ⑤-补36 R200 束12（#115 后半）：一颗"能写而⛔ 有人读"的设置键被补上消费者——以及那颗**尺聋**的臂怎么逼出正确形状（2026-10-24）

- **缺陷的形状⛔ 崩也⛔ 假话，而是"摆设"**：#115 前半让屏幕上那句"谁在答"有了真值，但两壳的**选择**都活不过一次重启——扩展侧 `agentConfig` 只写内存（`current`），桌面侧 `CURRENT: Mutex<Option<AgentConfig>>` 是进程级。于是那颗键在 `contributes.configuration` 里在册、在文档里能写，而运行期⛔ 问它＝#121（`timeoutMs`／`maxConcurrent`）与 #136（`idempotent`）那一族的第三个表面。
- **落点（一份主人多一颗键）**：`agent.backend` 进 `shared/hostConfig.ts`＝**第 15 颗・第 4 个域**（`VV_SPECS`＋`VVFolded.agent`＋`DOMAINS`＋`vvDefaults` 四处同改）；Rust 镜像那张表与那句域名单同步；`extension/package.json` 第 16 颗键＋两份 NLS（英＋中）；契约 `host.getConfig.returns` 补 `agent:{backend:string}`；`README` 那句"那 15 颗"与本节里那句"15 颗：语言＋compile 五…"照真数改口（R199 那一段里"那 14 颗开关照样画""14 颗的类型"两句属**当时读数**，按口径⛔ 追改——历史段落要读成历史，或者就地注明，⛔ 让一条过期数继续冒充现状）。⚠ **`enumOf` 必须等于名册三颗 id**——这条等式由 `tauriMirror` **①-k** 钉（名册／折叠表／说明书三处同文，改一处当场红）。
- **两壳的应用点（各配一头臂）**：扩展＝启动一次＋`onDidChangeConfiguration` 一次（⛔ 让用户重启，他那条规矩）；桌面＝`effective(root)` 那颗优先级 **本窗口按过的 > 工程档点名的 > 内置 mock**，且 `readout(root)`（屏幕上那句）与 `run()`（真起的那颗进程）问的是**同一颗出口**——这一句是本批最要紧的形状：⛔ 两处各问各的，就会出现"抬头说 aider 而起的还是 mock"。
- **⛔ 为这一个键另写一份 JSON 读法**：`agent::backend_from_project` 复用那颗 `protocol::get_config`（#147 的容忍式＋`shared/hostConfig.ts` 的折叠镜像），为此把 `get_config` 升成 `pub(crate)`——那条边由 ①-k 钉住（`crate::protocol::get_config(root)` 在场）。
- **`set_config` 不再把拼错的后端名静默折回 mock**：交回 `BAD_ARGS` 并说出名单主人（#181 授权档里未知 id 静默接受的同族）。名单当闸门那一环拆成纯函数 `from_id_in(id, rows)`——**不是因为好看，是因为⛔ 这样那条臂才咬得动**：第一版 M121 改的是"`from_id` 查不查名册"，而两颗 cargo 格只看 id 名单与回落，读回 **green**＝**尺聋**（臂不红⛔ 等于尺没做对）。补一格"把资格表裁成两颗，第三颗就不该进得来"之后 M121 才红在该红的那一维。
- **同批被顶旧的两把针（照口径当场修，⛔ 留过期针）**：① 台架 M113 的针 `'"agent": crate::agent::readout(),'` 因签名加 `root` 命中 0 次；② `tauriMirror` 那颗 `AgentBackend 三向同源` 的 Rust 抽取写的是 `Some("aider") => AgentBackend::Aider` 那三臂，被 `from_id` 重构搬走⇒读回空集＝**一红是假红**（先归责尺、再把针搬到 `id()`／`from_id` 反查这两组臂上，并各加一条"两边同名单"的断言）。
- **仪器名册**：新增 cargo 判据 `agtprio`（筛 `agent_settings_precedence`，两颗格共用）⇒ **CMDS／`RED_PAT`／M0 名册三处同批登记**（漏一处就是那颗"pristine 全绿⛔ 代表名册全绿"）；`judges` 52→**53**・臂到 **M122**（束12 新八臂 M116–M122＋M113 复称）。
- ⚠ **未验证（⛔ 进发布说明）**：那颗「挑后端」命令**真的写进设置、写到哪一层**——`vscodeApiStub.update` 收下第三颗参数而⛔ 记流水，所以这一格目前只有类型层在场；归真机点验单（PRODUCT_FORM §8AN 那一格）。桌面面板那句"已切到 X（本窗口内有效）"照旧是真话，但**桌面上"固定这颗"仍要手写 `.vscode/settings.json`**＝#120 照旧开放。

### ⑤-补37 R200 束13（#154）：一颗设置键的**四种在场形状**归一份主人——"读盘→折叠"那条路在此合上（2026-10-24）

- **形状**：同一份 `.vscode/settings.json`，扩展壳照生效而桌面**整族读不到**、还一声不响。缺陷⛔ 住在折叠主人（它一直认平名与相对名），而住在**调用方**——旧桌面 `get_config` 先 `v.get("verilogViz")` 剥一层，于是只认「子对象里点分相对名」那一种；真 VS Code 落的是整颗点分平名（束12 我自己那颗 `update()` 命令正是这一种）。
- **口径①：放宽读法⛔ 等真机正件。** 只问两句：「这次改动⛔ 改变任何已生效行为吧」（是——只多认几种形状）与「有没有一种形状是**只有**桌面认、放宽后会坏」（④ 本仓历史形状：留在名单里并配案钉住）。那份"真 VS Code 写出的档"照旧欠，但⛔ 卡住这一刀。
- **口径②：形状取舍⛔ 两处。** 主人认四种只是一半，**两壳交同一层**才是另一半——`tauriMirror` ①-k 同时钉禁项（桌面⛔ 再先剥一层）与正件（交出整份＋主人那边 `sub[s.key]` 在场）。只钉禁项＝把话做哑也算通过（⑤-补33 那条的又一次落地）。
- **口径③：夹具证主人，文件证路线。** 那 29 案（本批 +5）喂的是 `fold*` 本身，⛔ 经过"读盘"那一跳（#129 记的正是这条分岔）；本批另立 cargo `get_config_reads_every_shape_an_editor_writes`，把四种形状各写进**盘上那份档**再问一次出口，并把"平名里打字错误点名／`verilogViz` 与域名容器⛔ 算没认"钉在同一颗里。
- **口径④：递归⛔ 顺手做。** 容器再往里那一层（`{"verilogViz":{"sandbox":{"gridSise":2}}}`）两壳都⛔ 点名，作为 **declared 的窄**登记（只认「域名.键名」这一层深度）；扩成递归会把一颗小刀变成一场重构。
- **仪器账**：`M123–M125` 三臂各红在 `hcfgg`／`mirror`＋`hcfgg`／`hcfgc`；立臂时**起手预检抓到 M117 的针命中 2 次**——我新写的那行同名域名单把旧针钉的那串字变成两处，针按新形状加长到整行（"新锚落盘前现读恰一颗"这一条救的这次，是被**我自己新写的代码**顶旧）。
- **读数**：`cargo test --offline` **75/0**・`vitest tauriMirror＋hostConfig` **60/60**・`hostConfig＋agentBackends＋sandboxHostConfig` **51/51**・`M123 M124 M125` **BAD=0**。收口链那颗数记在 CHANGELOG 束13 那节（本档⛔ 复述一遍过期数）。

### ⑤-补38 R200 束14（#120 前半）：**料在场而⛔ 脸**那一族——只读设置那块怎么切、怎么钉（2026-10-24）

- **形状**：桌面⛔ 一张"看得见设置"的脸。它⛔ 是"读不到"那一族：`getConfig` 早交了出处四颗＋整份当前值＋`ignored`，`status` 早交了 `agent`/`audit`/`override`/`grants`——**每一段都有主人，只是屏幕上没人聚**。用户脸上"改了没生效"与"根本没这颗设置"是同一张脸（#172 的配置版）。
- **口径①：一张脸按"⛔ 动 API 层"切两半。** 只读那一半零颗新 RPC；"就地改一颗设置"要开第 20 颗（写面＋闸②③④＋账＋契约＋schema）＝API 层一次真扩张 ⇒ 另立 **#120 后半**并让屏幕自述这个边界。⛔ 让"把已有读数聚到一处"顺手变成"新增一条写路"。
- **口径②：同一张脸挂几页＝共用件⛔ 复制。** 桌面有两块画布页（`index.html` 编译／`doc.html` 文档），只挂一页＝另一页"有脸而够不着"；两处各写按钮＝两份会漂的坐标与文案。收成 `SettingsDock` 一颗，反向臂 `M130`（把文档画布那颗挂载摘掉）钉住这一维——"少挂一页"⛔ 有别的尺会红。
- **口径③：屏幕下落几档就配几格，⛔ 把"打开了"当 ✅。** [11] 正件钉到具体字（出处／路径／两颗值／两颗没认各自的理由／后端那句／不可用那颗／丢账颗数）；[12] 反向钉"零颗没认⛔ 冒警报"（与 ⑤-补34 的 `lost==0` 同一条纪律：常开的警报＝没有警报）；[13] 钉"读不成"⛔ 被折成"没设置"。三档共用一句"面板打开了"＝只有第一格在测东西。
- **口径④：夹具形状要反映**主人**的折法。** 那颗越界的 `sandbox.simSpeedMs` 在屏上是**回落后的默认 10**＋名字进 `ignored`，⛔ 是坏值 500 大喇喇摆在当前值那一列——喂屏幕一份真宿主交不出的形状，量的结果就不算数（#129 那条分岔的同族）。
- **口径⑤：假宿主⛔ 比真宿主更能说。** `tests/_dochost.cjs` 此前**永远**答得出 `getConfig`，于是"读不成"那一档⛔ 可能演出来 ⇒ 补 `s.failConfig` 注入（#167e 同一族）。⚠ 那颗 `DEFAULT_CONFIG` 仍比真宿主交回的折叠结果瘦（缺 `agent`/`sourceKind`），本批⛔ 顺手补——它是 #129 的账，补它要连着看哪些档在按它比形状。
- **仪器账**：`tauriMirror` 新 **①-l**（面板键集⇄`VV_SPECS` 逐颗相等／面板问的那两颗出口／`WHY[i.why]` 在场／两块画布各一颗挂载／活闸那句 `p.click(...)` 的字面串成对）・台架 **`M126–M132`** 七臂（三臂打 `dockgate` 的三格下落，四臂打 `mirror` 的四颗结构锚）。⚠ ①-l 那条"活闸串"起初钉的是 `'button[data-testid="settings-entry"]'` 这一**片段**——文件里三处都有它，漂一处照旧绿 ⇒ 改成钉整句 `p.click(...)`；`M132` 就是为验这一维而存在（"尺自己咬得动"那颗老问法）。
- **读数**：活闸 `r195-status-dock` **PASS 12 / FAIL 0**（本批 +3 格）・台架 `M126–M132` **`arms=7・BAD=0`**（`dockgate` 三臂／`mirror` 四臂各红在该红的一维）・`tauriMirror` **27/27**・vitest 全量 **552/552**・cargo **75/0**・**M0 pristine（53 把尺）`arms=1・BAD=0`**・那块脸念的句数由 `.tmpbuild/setpanel-i18n-ruler.py` 出＝**`files=2 keys=33 en_missing=0`**（⛔ 手打）。收口链其余那颗数记在 CHANGELOG 束14 那节（本档⛔ 复述一遍过期数）。

### ⑤-补39 R200 束15（#140）：一条**不在词表里**的写路——闸②的"前半"与"整条线"怎么分（2026-10-24）

- **形状**：`{vvh:'doc'}`（画布保存 `.djs`／「写全配置」落绑定表）⛔ 在端点词表里。工程关掉 `rpc` 面之后，画布问宿主的一切被拒，而**动盘那颗照旧**＝闸②的声明在这条路上⛔ 兑现。两壳还各坏一半：桌面在 `fs::write` 之后把 verdict **写死成 `auto`**（#145「status 里那两颗字面量」同一族落到**账上**）；扩展壳对这条线**连一行账都⛔ 写**（同一次写盘两壳两种账，自检的 `denials` ⛔ 能対账）。
- **口径①：先问"这条线代表谁"，再决定用哪半颗闸。** 词表里原来那四颗（`ui`/`rpc`/`mcp`/`cli`）都是**工具**的线，判据＝`surfaceOpen(contract, id, surface)`（总闸 ∧ 那颗工具的 `surfaces`）。文档通道⛔ 代表任何一颗工具——名册里没有 `doc.edit` 这种 id，拿那颗问法问会**恒假**（`surfaceOpen` 第二行：⛔ 在册的 id＝拒），于是"加闸"写成"永远拒"。⇒ 闸②拆两半露出来：**前半** `channelOpen(contract, line)`（只看总闸）・**后半**才是 `surfaceOpen`。两颗都⛔ 读盘、住 `shared/apiOverlay.ts` 一份主人＋Rust `gates.rs` 镜像。
- **口径②：⛔ 一种"拒"共用一张脸。** `revert` 的语义是"拿磁盘真值盖回画布"，那是**写失败**那一支的修法；策略拒（这条线关着）时盘上⛔ 动过、用户画布上那份还在——复用 `revert`＝替用户把刚画的工作删了（数据丢失，比"没存上"重）。⇒ 出向名册长一颗 `editRefused`（四颗→**五颗**，尺⑮两个方向都判），前端分两张脸：红＝盘盖回・黄＝画布不动（`data-doc-refused`）。
- **口径③：一颗"永远拒"的守卫与一颗⛔ 在场的守卫同一张脸** ⇒ 正件格（`doc:true` 时照写并记 `auto`）与反向格（`doc:false` 时⛔ 动盘）同批立，**同一份档只差那颗字**（成对判优于"大于 0"；恒真/恒假判据本档记过十几次，这次落在"加闸"这一族）。
- **口径④：新增一颗词表要同批扫的四处**：`shared/apiOverlay.ts` 与 Rust `gates.rs` 两张表（各带一颗**颗数棘轮**，故意留成会红的）・`vv-api.defaults.json` 的总开关（`doc: true`＝⛔ 改变任何一份现有工程的运行档）・两份 schema（overlay 那颗带 `additionalProperties:false`，⛔ 补＝合法收窄被判非法＝#175 那一族）・`CONFIG_PROTOCOL.md` §9 那张调用方表与 §9.1 示例（示例里的键必须 ⊆ 词表＝`contractSchemas` 那把尺管）。
- **口径⑤：⛔ 行为证人的那一头要说出口。** 桌面 `doc_channel` 拿 `AppHandle`＋`State`，cargo 侧⛔ 可能驱动它 ⇒ 本批对"桌面真问闸"只有**静态成对锚**（⑮ 里两行 `toContain`＋台架 `M133` 摘掉调用即红）。这颗欠项照实挂在 CHANGELOG 束15「开放」，⛔ 写进发布说明。
- **仪器账**：`M133`（桌面摘问闸→`mirror` 红）・`M134`（扩展壳那颗被拒信封的 op 名漂了→扩展壳行为格红）・`M135`（桌面词表 `doc`→`dok`→`ovlcargo` 红，成对夹具那一案当场抓住）・尺⑮**第一跑红在自己身上**：新出的 `editRefused` 真宿主会发而假宿主从不演＝画布那段反应没证人 ⇒ 同批给假宿主补 `s.docClosed`（#167e 那族的第三面）。⚠ 立 `M134` 时先踩了一颗**⛔ 存在的针**：两处 `if (!channelOpen('doc')) {` 逐字相同＝命中 2 次，起手预检当场报出——"摘掉一处问闸"那一臂⛔ 写得出来，改打那颗 unique 的信封 op。
- **读数**：全量 vitest／cargo／`M133–M135`／M0 pristine 那几颗数记在 **CHANGELOG 束15** 那节（本档⛔ 复述一遍会过期的数——⑤-补38 起就定过这条口径）。这里只留一句：三臂各红在该红的那颗尺上（`mirror`×2／`ovlcargo`×1），⛔ 一臂读 green。

### ⑤-补40 R200 束16（#146 D1）：把"这一枪打出去会撞哪颗闸"收成**一份主人**——闸**前**预演（2026-10-24）

- **形状**：`sys.describeTool`（agent 问"这颗 id 现在打出去会怎样"，⛔ 真执行）。同一条判序原本**住两处**：扩展壳 `toolsDomain.ts::probeTool` 那一串 `blockers.push('…')`・桌面拆在 `gates.rs::verdict_for` ＋ `mcpserver.rs` 各摊一半。⛔ 合并之前两壳的报错句子逐字不同 ⇒ agent 拿到的"为什么会被拒"随宿主变脸，自检的 `denials` ⛔ 能対话术（只能対形状）。
- **口径①：判据一份主人，宿主只交「本壳事实」。** 新档 `shared/apiProbe.ts::gateProbe(surfacesGlobal, input)` 收整串判序（闸①两半 → 闸② → 闸③ → 必填实参 → 要不要 HITL）；调用方只填四颗**本地事实**：`shell.registered`／`shell.required`／`contractTool`／`granted`。Rust `gates.rs::probe(…)` 是它的镜像，⛔ 读盘・⛔ 起名册。报错句子＝同一批字面串，由 `shared/apiProbeFixtures.json` **一份夹具**同时喂 vitest 与 cargo（成对判优于"两边各自测自己"）。
- **口径②：预演⛔ 等于放行，也⛔ 等于打过那一枪。** `gateProbe` 只答"会不会被挡・被哪颗挡"，`needsApproval` 只答"要不要问人"。`describe_tool` 全程⛔ 落盘・⛔ 起子进程・⛔ 写审计——审计那一列走**读路**（`read_audit(root, &Value::Null)`）拿给 agent 看。**诊断面⛔ 登记在调用方进不来的端点上**（名册 419～421 那一族在这条线上的落地）。
- **口径③：预演的射程要说清它⛔ 判的那一维。** `missingArgs` 只判**在场与否**（`a.get(**k)`），⛔ 判类型／范围／枚举 ⇒ 那句"缺必填实参"⛔ 等于"实参合法"。类型那一维还挂在 **#135**，本批⛔ 顺手扩（把两维混在一句话里＝给下一批埋一颗假绿）。
- **口径④：这颗桌面⛔ 需要 `AppHandle` ⇒ 本批有真行为正件，与束15 那颗欠项两种处置。** `describe_tool(root:&Path, args:&Value)` 只要工程根＋实参，cargo 侧 `handle_line` 四跑直接验（在册的／⛔ 在册的／关总闸的／缺实参的）；束15 的 `doc_channel` 拿 `AppHandle`＋`State`，⛔ 可能驱动，只能留静态成对锚。这条差别**必须写在档里**：⛔ 让读者把两批的"证人"读成同一档。
- **仪器账**：新尺三把 `probe`（vitest 那份主人）・`probecargo`（cargo 那份镜像）・`desctool`（桥上那颗真行为格），`judges` **53→56**（CMDS／`RED_PAT`／M0 名册三处同批）。台架 `M136–M139` 分别红在：主人那句改口・桌面⛔ 挂上桥・镜像句子漂・桥的注册表少那颗 id。⚠ `M136`／`M137` **第一跑 BAD=2，红的是我的期望**：两壳各存一份句子 ⇒ 摘宿主那一处⛔ 会让 `probe` 红（主人根本没动）——收窄成"每臂只钉它该红的那把尺"，并在臂里落一句"⛔ 的是哪一维"（名册 712～714：臂不红⛔ 等于尺聋，先问红的到底是不是被测那一维）。
- **读数**：收口链那几颗数（build／`ext:check`／`api:doc` 两跑／全量 vitest／cargo／`#[test]` 普查／台架四臂／M0 pristine）记在 **CHANGELOG 束16** 那节——⑤-补38 起定过"本档⛔ 复述一遍会过期的数"。这里只留一句：四臂各红在该红的那把尺上，⛔ 一臂读 green。

### ⑤-补41 R200 束17（#157＝#142 第二半）：账本那句"⛔ 有 X"过期了，而"双击即用"差的正是被它掩盖的那半颗（2026-10-24）

- **形状**：交接档**卷首第 21 行**写「桌面⛔ 任何'打开／换工程目录'入口，工程根＝启动 cwd（#142）」——现读 `src-tauri/src/main.rs` 是**菜单＋原生 `pick_folder`＋以选中目录为 cwd spawn 本 exe**，束6 就落了，同档 §8AF 也写着"#142 现状（已实现，⛔ 已判净）"。⇒ **同一颗档里两个相反断言**，而读者只会看到卷首那段。坏的不是指针（UL/UK 那两把管"指不指得到"），是**反面陈述随实现过期**：东西有了，话还说没有，会把下一位引去**重做已经存在的东西**（我这批就差点照那句话去造入口）。
- **口径①：⛔ 一把尺读的自指断言，改口要按项号 grep 全档。** 立完新东西后拿那颗项号（本批＝`#142`）在 `docs/*.md` 全档搜一遍，把"⛔ 有／⛔ 一处能／至今⛔"这类句子逐条问到"现在还真成立吗"——本批搜出两条：卷首（假，已改口"半兑现"）与 §8AF（真，已实现）。**记成"射程兑现"，⛔ 记成"闸门漏了"**（UN 那条口径在这族上的第二次落地）。
- **口径②：入口在场⛔ 等于"双击即用"。** 这一颗的真身是三件小事叠起来：记住（`last-project.json` 落 `app_config_dir`，⛔ 新依赖）・回落（`resolve_startup_root` 一颗**纯函数**，三档下落 `launchedWith`/`lastProject`/`noProjectChosen`，规矩＝**显式给的 cwd 永远优先**——否则换窗串根）・不自责（落盘失败**当面说**、那颗目录消失就**当作没记住**）。加上 `noProjectChosen` 那一档**直接把选目录框摆出来**——按"任何'请重启/去菜单里找'都算缺陷"那条，⛔ 让用户发现菜单栏那颗按钮就是缺陷本身。
- **口径③：屏幕上要一颗字，⛔ 等于要开一扇门。** 冲突摆在这里：#167d 关的就是"webview 能叫原生对话框"那扇门，而"就地给按钮"要求的正是它。解法＝**按钮只报事实**：把两颗读数（`projectRoot`/`projectRootSource`）挂到**已有的** `host.status` 回包上（首页 `data-home-root` 念），换工程那条动作**留在 Rust 侧**（菜单＋那颗自动摆出的框）。顺带⛔ 两件：⛔ 为这颗开第 20 颗 RPC（那是 #155 的规模）・⛔ 运行时改根（MCP 管名一次绑定＋`agentRun` 的 `ensure(cwd)` 会拿旧根失配 ⇒ 新进程才是对的路，`project_launch_uses_selected_root_without_changing_parent` 钉着）。
- **口径④：两壳同键、各报各的真值；认不到的枚举⛔ 折成"不知道"。** `projectRootSource` 桌面是三档之一、扩展壳是 `workspaceFolder`——同形⛔ 同义（#145 那族）靠**界面上那句跟着值走**来兜，而⛔ 认识的枚举静默折成默认文案（那会把新加的一档吃掉），本批选**照原文念**。⚠ 那一支这轮⛔ 活体证人（要第三颗注入页才演得到）＝登记**未验证**・⛔ 进发布说明。
- **口径⑤：新臂落盘前先现读 `CMDS[那颗读者]` 跑的命令原文。** 本批 `M142`/`M143` 第一跑 **BAD=2，红的是我的期望**：`cargo` 那把尺跑的是**过滤后的一格**（`cargo test --offline scan_rules_have_one_owner_across_shells`），我这批两颗新 Rust 证人⛔ 在它的射程里（它们由收口链 I5 全量跑证）。⇒ 分工写明：**行为级证据归收口链全量，字面锚归台架**；"臂红了"也要问红的⛔ 是不是被测那一维（712 那条的另一面）。同批还有一次 `NEEDLE-STALE`：改 `dispatch.ts` 把 `};` 挪位，`M101` 的针当场命中 0（搬代码要同批搬针，734 族）。
- **仪器账**：`_dochost` 的 `status` **默认形状**补那两键（假宿主比真宿主瘦＝活档证的⛔ 是宿主真交回的形状，#129／822 那一族）・活档 `r195` 新 **[14]** ＋台架 `M144`（摘掉首页那行 ⇒ `dockgate` 红）＝**这一张脸⛔ 留"只有静态锚"那笔欠项**（束15 `doc_channel` 的对照面）・台架 `FILES` 新键 `rsboot`（`src-tauri/src/main.rs`）。⚠ 那颗 `setpanel-i18n-ruler.py` 现读 `files=2 keys=33`——它只数设置面板那两档，**⛔ 覆盖首页这七句**（那颗数⛔ 能被读成"这批文案的尺"；首页那七句由 `i18n.test` 全量绿证）。
- **读数**：全量 vitest／cargo／普查／台架四臂＋`M144`／`api:doc` 两跑／M0 pristine／`r195`・`r164` 单跑那几颗数记在 **CHANGELOG 束17** 那节（本档⛔ 复述）。这里只留一句：`M0 pristine` 这跑 56 把尺全绿＝首页多那次 `bridgeStatus()` 没打断任何活档；`M144` 与 [14] 两颗互为正反（摘一行⇒活档红）。

### ⑤-补42 R200 束18（#144）：契约**演化轴**第一次有判据——点名一句走现成的出口，⛔ 为此把默认账变宽（2026-10-24）

- **形状**：`CONFIG_PROTOCOL.md` 两处（§0"可验证、可演化"与 §12.3"硬规则"）都写着"读到更高版本＝硬红引导升级／`apiVersion` 不兼容同报"；现读两壳的折叠主人＝`shared/apiOverlay.ts::foldApiOverlay` 与 `src-tauri/src/gates.rs` fold 收尾，都只是 `apiVersion = 工程的 ?: 内置的`——⛔ 比较・⛔ 红・⛔ 引导。⇒ 与 ⑤-补39 同一族（**话说了⛔ 兑现**），只是这条在"演化轴"上：一份声称 `9.9.9` 的工程档被完全照办，而"本程序认⛔ 得它声称的新能力"这句话谁都说不出。
- **口径①：⛔ 用"退回默认账"当拒绝的手段。** 覆盖层的三条铁律是**只许关／只许加严／只许降帽**⇒ 默认账比任何工程档都**宽**；把"读不懂的新档"折回默认＝替用户把他**显式关掉**的端点重新打开＝拿"版本不认得"当安全回退的口子（安全 > 稳定 那条在这颗上的取法）。所以这颗选的是**档照折＋点名一句**：收窄继续生效，话也说出口。
- **口径②：新读数⛔ 急着长新键。** 那句话走现成的 `override.rejects` ⇒ 角标（`statusDock.ts:42`）・只读面板（`SettingsPanel.tsx:142`）・`sys.selfCheck` 的 `verdict:'attention'` 三处**已经**会念（那颗聚合条件本就数 `override.rejects.length`）。新增一颗 readout 键的代价＝契约 `returns` ＋两份 schema ＋两壳实现 ＋ 面板一行 ＝ #155 那颗规模；小刀⛔ 顺带把它做掉（做了要同批 ⛔ 让 `rejects` 与那颗新键变成两份真值）。
- **口径③：死规则⛔ 能当判据写。** 文档那句是"**major** 才红"，而内置 `apiVersion` 现读 **`0.1.0`**（`vv-api.defaults.json:3`）——0.x 下 major 永不进位＝照那句话实现也是颗永不响的守卫。⇒ 比较取"整颗版本比内置新"那一维，并在注释里把"为什么⛔ 只比 major"写死；同批把 §0/§12.3 那两句改口（⛔ 把实现不上的话留在运行真相里，见 ⑤-补37 那条）。
- **口径④：改一颗旧案的期望时，写清"放宽的是哪一半、收紧的是哪一半"。** `9.9.9` 那案原名"只写 apiVersion＝只记账⛔ 拿它开面"、期望 `rejectCount:0`；新规则下它必然点名 ⇒ 期望改 `1` 并加 `rejectHas:["契约版本比本程序新"]`，而 **`narrowed:false` 保留**。⇒ 放宽的是**旧的沉默**（那句⛔ 再不说），收紧的是**新加的点名**（多一颗断言）；两维各留一条，⛔ "为了绿而放宽"（#349/#411 那一族的自查）。成对夹具同时补一颗**反案**（`0.0.1` ⇒ `rejectCount:0`）＝告警⛔ 是常驻噪音，一响必得有事由。
- **仪器账**：`M145`（桌面镜像摘掉那颗点名 ⇒ `ovlcargo` 红）・`M146`（扩展壳摘掉同一颗 ⇒ `ovlts` 红）——**同一张夹具两端各红一次**＝"两壳各写一遍句子"那条老族在这颗上的守卫；`judges` 仍 **56**（⛔ 加新尺＝⛔ 动 CMDS/`RED_PAT`/M0 名册三处）。另两条工具教训：① 台架臂的期望先读 `CMDS[那颗尺]` 跑的命令原文（束17 的 `M142`/`M143` 就栽在"`cargo` 那把尺只跑过滤后的一格"，名册 850）；② 批内红必须与"单跑"对照后才定性（`run-all` 里 `r32`/`r154` 红、单跑 `14/0`・`11/0` 全绿 ⇒ #160 结案为跑批时序族，⛔ 产品漂移，名册 725/836 又一次兑现）。
 - **读数**：定向（`apiOverlay.test.ts` 7/7・cargo 那颗 ok・两臂 BAD=0）与收口链（build／`ext:check`／`api:doc` 幂等／全量 vitest／cargo＋`#[test]` 普查／M0 pristine／标题尺）那几颗数记在 **CHANGELOG 束18** 那节（本档⛔ 复述一遍会过期的数）。


### ⑤-补43 R205（#135）：实参类型闸收成一份主人——预演与执行闸同吃 `argTypeOk`，两壳同尺（2026-10-24）

- **形状**：⑤-补40 口径③ 挂的那颗窄缺口本批收口。此前**执行闸**只有扩展壳有类型那一维（`toolRegistry.ts` 二波修：`path:42` 经 `String()` 强转谎报 ok、`readAudit limit:"abc"` 旁路行帽），桌面桥 `handle_line` 只判必填在场 ⇒ 同一颗枪在两壳一红一绿；**预演**（`shared/apiProbe.ts`／`gates.rs::probe`）更两头都只有 `missingArgs` ⇒ agent 照 describeTool 说 ready 打一枪仍被拦＝预演⛔ 能当证据那句话在类型这一维上整个悬空。
- **口径①：判据一份主人，执行闸与预演同吃。** `argTypeOk(v, t)` 的新家＝`shared/apiProbe.ts`（扩展壳执行闸改 import，原那份本地 `typeOk` 摘掉）；Rust 镜像＝`gates.rs::arg_type_ok`。射程如实：只判 JSON Schema 的 `type` 那一字（含 `['string','null']` 数组形），⛔ 判范围／枚举／items——**两壳同窄**：预演判得比执行闸宽＝假 ready，执行闸判得比预演宽＝假 blocked，两头都⛔ 接受。
- **口径②：两壳同串。** 执行闸那句 `实参类型不合：k（schema 声明的类型对不上）` 桌面桥逐字对齐扩展壳；预演 blocker＝同一句去码壳（`missingArgs` 那族的同形）。`sys.describeTool` 的 `gates` 交回加 `badTypes:string[]`（契约 `returns`＋桌面 `DESKTOP_TOOLS` 两份说明书同批动——tauriMirror:362 那把"returns 与契约不同文＝第四份说明书"的尺钉着）。
- **口径③：`null` 单判是 JS 的坑，Rust 那头是 serde_json 的便饭——两头各留一句"为什么长得不一样"。** JS：`typeof null==='object'` 必须 `s==='null'` 单判；Rust：`is_object()` 天然不含 null/数组＝与 JS 那颗三条件同形。未知类型名两边都＝false（镜像 `typeof v === s` 永假的同形——怪声明两头给同一个"⛔"）。成对夹具新两案钉死：`uri:42` 坏类型案＋`type:['string','null']` 交 null 过案（null 被『object ⛔ 含它』误伤那一臂两头都不许再犯）。
- **口径④：未声明 `type` 的键照旧容忍＝协议正当语义，⛔ 借收口铺全量校验。** 未知字段容忍（JSON-RPC）、未声明 type ⛔ 判、范围/枚举 ⛔ 判——三颗"⛔ 判"都写进两侧注释与 fixtures `_形状注意`（预演的射程要说清它⛔ 判的那一维＝⑤-补40 口径③ 的延续）。
- **仪器账**：成对夹具 9→11 案（vitest `apiProbe.test.ts` ↔ cargo `probe_matches_shared_fixtures` 同一张表，judged keys 加 `badTypes`）・cargo 新行为格 `bridge_rejects_present_but_mistyped_args`（桥上三格：坏类型拒／预演同句／合法枪照走）・vitest `mcpBridge` 新格（扩展桥 `doc:42` 同句拒）。⛔ 加新尺、⛔ 动 CMDS/judges。
- **读数**：收口链那几颗数记在 **CHANGELOG R205** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补44 R206（#143）：审批浮卡四颗 DOM 写入位改口 t()——差闸 v4→v5 补 `.textContent =` 真盲区（2026-10-25）

- **形状**：差闸 v4 声称"可见面四形全管"，而 `approvalClient.ts` 是**纯 DOM 浮层**（⛔ React 组件，桌面壳自己长脸）——JSX 属性/文本节点两把尺天然够不着，sink 清单里又没有 `.textContent =` 这一形 ⇒ 四颗硬中文（标题 :28／回落 :31／钮字 :47/:48）双把尺全漏，差闸标题那句"全管"在 DOM 写入位上＝话⛔ 等于尺。
- **口径①：盲区收口进 sink，泛实参 ⛔ 进。** SINKS 新增两形：`.(textContent|innerText|innerHTML) = '硬中文'`（字面直出）与 `… = x || '硬中文'`（回落直出）；收紧前全仓普查两形各恰 1 处＝本批自己那两行，零误伤。`mk('…')` 那类**泛实参含 zh** ⛔ 进 sink——名册数据 by design（`desktop.ts:62` 先例：`row.label`/`row.why` 是数据 ⛔ 由 t() 翻），泛化必炸合法用法 ⇒ 钮字那两颗由 i18n 证人 ① 的四颗锚点钉死（解开 t()＝当场红，差闸与锚点各管一半）。
- **口径②：宿主递来的人话＝数据照放，⛔ 塞进 t()。** `ev.detail` 是 Rust `detail()` 逐工具拼的中文句子，与扩展壳 `approvalDetail` 同形——两壳都是"卡上自家的字归前端 t()，宿主交回的照放"；Rust 侧那一族另立（§8AD「另成一族」口径，本批 ⛔ 越界去翻宿主）。证人 ② 用 `detail.textContent = ev.detail || t(` 那颗锚把这条边界也钉住（既钉"别翻宿主数据"，也钉"回落那句别忘了包"）。
- **口径③：t() 静态键换 {var} 插值，⛔ 拼接。** 原 `:28` 是 `'⚠ agent 请求执行：' + ev.tool` 字符串相加——直接包 t() 会把动态段锁进键里（template 键闸第 7 形当场红）；改 `t('⚠ agent 请求执行：{tool}', { tool: ev.tool })`。四键进 `src/i18n/en.ts`（查重实证 WEB_EN 此前一颗都没有）；前端 en.ts ⛔ api:doc 生成物（那是 `extension/src/i18n.en.ts`），api:doc 零漂移实证过。
- **仪器账**：vitest i18n 档 16→18（新 describe 两 it：①四锚点＋四键在场＋译文无 CJK；②宿主数据边界锚）。⛔ 加新尺、⛔ 动 CMDS/judges、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R206** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补45 R207（#148 就地裁决）：`.vv/project.json` 裁成**声明档**——零读者＝设计现况，工件迁到设计规则的顶层位，负普查尺钉住「接线那天要改口径」（2026-10-25）

- **形状**：#148 三种处置待裁（给读者／停写／改口径）。普查实证四张脸各说各话：文档 §5 条5（d6943f5，2026-10-17）说 resolution **顶层**、⛔ 藏进 `bindings.*`；工件（b64690e，同日更早）写 `bindings.defaults.resolution`＝**恰好写进规则禁的那个命名空间**；schema 跟工件；测试注释「↔ collectInstanceHits 常量」两头都假——**不存在那颗常量**（该维度无运行期实现：引擎只有 300 宿主预算／hasDjsUnder 的目录扫描护栏 8／walk 护栏 16，语义各不相干）。
- **口径①：裁给「声明档」，⛔ 是「补读者」。** 三案对号：**(a) 接线**＝给无人要的维度长配置管线，犯「字段随首个真消费者立项」（CONFIG_PROTOCOL §11 原则）与 ⑤-补42 口径②（⛔ 急着长新键）；**(b) 停写**＝白拆阶段二锚点＋§12.5 规则表＋init 契约零收益；**(c) 改口径**＝唯一与在册原则全数同向的那案。零读者从「登记待裁」改判「设计现况」：接线随 compileProfiles（首个真消费者）立项。
- **口径②：设计规则晚于工件 ⇒ 工件迁，⛔ 是规则让步。** d6943f5 的「顶层、⛔ bindings.*」有真实理由（与域 C 的 bindings 真源避名），b64690e 只是没回头对齐。**零读者时代＝迁移最便宜的时刻**：writer 模板／schema／测试断言三处从 `bindings.defaults.resolution` 迁顶层；老档（盘上已写的）兼容照验——schema 保留 `bindings` 分支标「已弃」，initProject 幂等 ⛔ 碰已存档（手编神圣），手编测试的夹具故意留老形状＝兼钉「老档不被迁移动」。
- **口径③：镜像句全灭。** 「maxDepth 唯一出处=8 对齐实现」「↔ collectInstanceHits 常量」两句都是「对齐了一颗不存在的实现」——文档 §5 条5 补「今日这颗 8 是声明值（零读者、无实现可对齐）」，代码/测试注释同批改口。接线那天起「唯一出处」才生效（§9.1 那句同步）。
- **口径④：负普查尺＝接线那天的闹钟，⛔ 是常驻禁令。** 新 vitest 格扫 `src/`＋`extension/src/`＋`src-tauri/src/` 三棵树（.ts/.tsx/.rs）的 `project.json` 提及，白名单＝写出点（vvProject.ts）＋「无需初始化」文案（extension.ts／i18n.en.ts），`last-project.json`（桌面 main.rs）显式豁免。阶段二接线＝这格红，红＝同批改 CONFIG_PROTOCOL §B 行／§5 条5／§9.1 三处口径并撤尺——与 gateAnchors 的 dismiss 禁令同一手法（静态抓「悄悄接线忘了改口径」）。
- **仪器账**：vitest extensionHost 档 236→237（+1 负普查尺；协议⑥两格改口＋夹具留老形状兼钉兼容）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R207** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补46 R208（#121）：契约旋钮 `timeoutMs`/`maxConcurrent` 落地真消费点——桥超时分档＋每工具并发帽，`narrowed` 口径同批翻正（2026-10-25）

- **形状**：两颗旋钮折进生效契约后**全仓零消费点**（说明书却教用户写它＝#136 先例「写了而没人管」的第三种脸），而 `mcp-server.cjs:118-119` 手抄 30000/600000＝#118 第三实例（名册外第二份真源）。#136 原则收口：**契约字段要么有读者、要么从说明书里摘掉**。
- **口径①：给真读者＝MCP 桥等待线，⛔ 弱暴露。** 超时三档＝契约折后 `timeoutMs` ＞审批 10 分钟窗（HITL 等人手）＞默认 30s；每工具 `maxConcurrent` 帽（FIFO 等位 ⛔ 拒——帽是排队纪律，闸仍在扩展侧 `executeTool`，桥零判断纪律不破）。⛔ 只做 `describeTool` 暴露（agent 得自己记＝弱读者）；⛔ 声明 defaults 实例（`gates.rs:770` 哨兵原样守住，产品判断留给工程 overlay）。
- **口径②：`narrowed` 名册与消费点同批动。** `effectiveShape`（TS＋Rust 镜像）加两旋钮＝改旋钮现在改的是真实等待与排队⇒算收窄；夹具 case 7/8 翻 `true`（`_narrowedNote` 留的哨兵格兑现）；`canon_contract`（configHash）照旧不含旋钮——「哪一份契约」与「动过闸读到的字段吗」两颗问各归各位（gates.rs 头注已分家）。
- **口径③：行只在有值时带键。** defaults 零实例＝行上零噪音（agent 分得清哪颗是真话）；工程写了才冒键，两壳 rows 同形（桌面 json! 条件插入），契约 returns 分支1 加 `timeoutMs?:number,maxConcurrent?:number`（分支2 粗形不动）；api:doc 首跑红＝再生成落盘（一行 diff）后复跑绿。
- **仪器账**：vitest 595（extensionHost 238：seed overlay→listTools 行带折后值＋没写的行零噪音；mcpBridge +1：桥接线锚——记账源＝`knobMap = new Map(tools.map(`、消费点＝`knob.timeoutMs || (approvalSet`、帽外圈＝`acquireSlot`/`finally { releaseSlot`）・cargo 89（`the_catalog_reports_the_effective_knobs`：默认零噪音＋折后上行）・夹具 22 案零增（case 7/8 改口）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R208** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补47 R209（#136 另半颗）：契约字段读者核对尺（census）常驻——`sources` 零读者摘除，「⛔ 盲重放非幂等写」进进路文本（2026-10-25）

- **形状**：#136 那族「写了而没人管」事故的收尾两件事：①把「契约字段要么有读者、要么从说明书里摘掉」从先例（R208 收旋钮那半）升格成**常驻尺**；②agent 进路文本欠的那半句（⛔ 重放非幂等写）落进 MCP_CONNECT §四第 6 条（describeTool `contract.idempotent`＋readAudit 按 `traceId` 查账）——执行层拒不成立（宿主从不重放工具调用，硬造 traceId 指纹＝#155 规模 ⛔ 混入）。
- **口径①：普查⛔ 预写诊断。** 普查前拟摘 `description`（17 颗带）——核对发现真读者在场（`dispatch.ts:764` `?.description || meta.title`，R194/#102 裁的 host 名册兜底；§⑤ 钉只准 rpc 面持有）＝⛔ 摘；真正零读者的是顶层 `sources`（两份 schema enum 承诺 builtin/project 之分，运行期从来折不出 "project"）。
- **口径②：摘除两壳同尺。** defaults 顶层行／两 schema enum／`VVApiContract.sources?`／TS+Rust `OVERLAY_TOP_KEYS`（7→6）／CONFIG_PROTOCOL 现读与账示例同批；工程 `.vv/api.json` 写 `sources` 从此吃点名告警（宽运行不变）。`description` ⛔ 摘但进 census 名册（读者锚＝dispatch 兜底那句）。
- **口径③：census 三格。** ①账里每颗键有读者条目（新键要么带读者进名册要么别写）；②每颗读者锚在源文件在场（锚消失＝读者没了）；③`sources` ⛔ 回潮（含 gates.rs 镜像 `OVERLAY_TOP_KEYS: [&str; 6]`）。零实例旋钮（timeoutMs/maxConcurrent）预登记——写进默认账那天立即要求读者。
- **仪器账**：vitest 598（30 档：+contractReaders 3 格；apiOverlay ③ 顶层名册 7→6 键改口）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R209** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补48 R210（#137 另半颗）：verdict 折叠收成一份主人（shared/apiVerdicts）＋成对夹具——fail() 的 verdict 从此是码的纯函数（2026-10-25）

- **形状**：#137 那族"两份真源靠读源文对账"的收尾。R200 束1 就地补桌面表（⑤-补28）之后，两壳各揣一份：扩展 `fail('CODE','verdict')` 调用点七处字面量、桌面 `verdict_for` match 表，靠 cargo 读 TS 源文单向对账——改一头另一头只有那把尺在盯，且尺本身脆（源文格式变＝抽取空转，"⛔ 等于没跑"那格哨兵兜的就是这）。
- **口径①：折叠加进主人队列，⛔ 新发明。** `shared/apiVerdicts.ts`＝apiOverlay／apiGrants／hostConfig 同款第四把：全表 11 码逐颗写死（两壳错误码并集——`IO_ERROR` 仅桌面、`VALUE_REJECTED` 两壳同用）＋未知码回落 `error`；verdict 词表正本仍是 `apiAudit.ts::AUDIT_VERDICTS`（主人只管折叠，⛔ 重抄词表）。
- **口径②：签名摘实参＝第二真源消。** `fail()` 不再收 verdict——#137 那颗坏就坏在"表对了一处、调用点折了另一处"；verdict 变码的纯函数＝只有一处可错。反面哨兵（vitest）：调用点再出现 `fail('CODE','verdict-literal'` 形＝当场红。
- **口径③：读回尺跟着搬，断言一条不少。** cargo `verdict_table_is_the_one_the_extension_logs` 改读主人表（旧尺解析的成对字面量已随签名退役）：fail 现场每颗码在主人表里且 `verdict_for` 同答、七值名册照旧、反面哨兵照旧、protocol.rs 整行调用点钉照旧。新增夹具臂 `verdicts_match_shared_fixtures`：12 案（含未知码回落臂）两壳同吃。
- **口径④：hint 半就地裁决（⛔ 压成一层）。** "共享 hint 主人"会把 #119／束2 已裁的两层分工（扩展每闸具体句＋桌面下限表 `hint_for`）压成一层＝UX 回退；夹具的 `hintRequired` 改钉"每码必有非空 hint"这颗全称命题（桌面侧 cargo 夹具臂断言；扩展侧照旧 extensionHost 行为格）。
- **仪器账**：vitest 602（31 档：+apiVerdicts 4 格）。cargo 90（+1 夹具臂；读回尺改写原断言零删）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R210** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补49 R211（§4#2 下半颗）：桌面人面的原生另存框——⑬ 加人面七钉；弹框只归人面、blocking 框⛔ 主线程（2026-10-25）

- **形状**：§4#2 上半颗（R166）交付时桌面不弹框、落工程根；本批 `protocol::save_export_ui` 接 `tauri-plugin-dialog` 的 `blocking_save_file`（与 #142 同一颗依赖，零新依赖零 ACL 改动）。分线照 R170 定的线：**弹框只归交互调用方**——扩展壳按 `caller.interactive` 分，桌面按调用面分（`vvh_request`＝人／`mcpserver` 直调 `save_export`＝agent，后者⛔ 弹框）。
- **口径①：线程这颗是暗礁，钉三层。** Tauri 文档明写不带 async 的命令在**主线程**执行（`vvh_request` 一直在主线程跑），`blocking_save_file` ⛔ 主线程（主线程上＝事件泵被堵死＝对话框永远不出，**无编译期诊断**）⇒ `vvh_request` 改 `#[tauri::command(async)]`。钉＝cargo 接线臂＋vitest ⑬ 的 `command(async)` 在场钉＋§6 第 10 条失败面预告。
- **口径②：⑬ 的人面七钉。** `fn save_export_ui` 函数体切片（收口取顶格 `\n}`）：`blocking_save_file` 在场（消失＝§4#2 下半颗复发）、取消＝`Ok(json!(false))`（取消被报成错＝画布把"用户取消"显示成"导出失败"）、⛔ `json!(true)`（上半颗复发）、`command(async)`、dispatch 臂路由 `save_export_ui`、mcpserver agent 面反钉（`"host.saveExportFile" => crate::protocol::save_export(`——agent 面也弹框＝R170 复发）。
- **口径③：词表与回值口径各一颗主人。** 过滤器＝扩展壳 `filtersFor` 词表镜像（`dialog_filter`：svg/json/v/djs 四档＋词表外大写＋没后缀＝无过滤器——⛔ 学 TS 旧版把整颗文件名当后缀）；落点显示名＝`export_display_name`（扩展壳 `rootRel` 同口径：根内＝根相对名／根外＝绝对路径，⛔ 把 `..` 折进相对名）。cargo 各一臂（四形／词表六案）。
- **口径④：KNOWN_DIV 照留、理由改口。** `host.saveExportFile` 那颗豁免钉的是**桌面 MCP 注册表**的 `returns:"string"`——弹框只发生在人面，MCP 面＝agent 直调 ⛔ 弹框 ⇒ `false` 那支在那张表里永不出现（两壳 MCP 面同形）；vitest 与 cargo 两把尺的理由串同批改口（"桌面壳不弹对话框"→"弹框只发生在人面"——人面现在弹了，旧句会把真话写成假话）。
- **顺手抓的**：漂移闸⑫ 第一跑即红——`save_export_ui` 首版把 `into_path` 失败写成 `IO_ERROR`，不在扩展壳 `toolRegistry` 码词表里（"码集⊆TS 词表"那格），改 `HANDLER_ERROR`。i18n 孤儿键（「已导出到工程目录：{path}」）随画布文案统一（两壳都是「已导出：{path}」，用户自己挑的下落）同批删——i18n 闸孤儿格守着。
- **仪器账**：vitest 602（31 档：⑬ 加七钉、零新档）。cargo 93（+3：display_name 四形／filter 词表／接线臂）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R211** 那节（本档⛔ 复述一遍会过期的数）。

### ⑤-补50 R212（§4#2 收尾）：一键开目录——`revealLastExport` 第 22 颗 RPC；⑬ 加 reveal 链钉（2026-10-25）

- **形状**：导出成功告示条改 sticky＋「打开所在目录」按钮（`hostId()==='vscode'` 才长，浏览器档藏钮）。闸的形状＝**无实参**：账上那句「要先设计『只许开工程根以内』那道闸」收成更强的一颗——桥上根本不收路径，落点只在宿主手里（写盘成功那一刻记）；⛔ mcp 面（R170 反尺）。只有**人面**记落点（两壳同尺）：扩展 `saveExportFile` 交互臂 ↔ 桌面 `save_export_ui`；agent 面（`save_export`）⛔ 写。
- **口径①：⑬ 的 reveal 链钉。** `fn reveal_last_export` 函数体切片（收口取顶格 `\n}`）：`NOT_FOUND` 在场（空态真话，⛔ 编下落）、`.spawn()` 在场、⛔ `.wait(`（explorer 成功也常回 1，wait 会把成功误报成错）；`rsUi` 含记录点 `*state.last_export.lock().unwrap() = Some(path.clone());`、`rsSave`（agent 面）反钉 ⛮ `last_export`；`explorer_select_arg` 一颗主人（折反斜杠散写迟早分家）；dispatch 臂路由＋扩展壳三钉（记录点/`revealFileInOS`/case）。
- **口径②：颗数钉同账（四处全第一跑红）**：①-b `toBe(21)`→`toBe(22)`（写死颗数钉——加名册必须同批改）；cargo `gates::defaults_roster` 58→59；contractSchemas「全册/tools N 颗」散文尺抓五处 58→59；contractReturns「测到＋排除＝在册全部」抓新工具没登记（进排除名单：真 OS 文件管理器窗归真机）。
- **口径③：tsc 与 esbuild 的差**：`RPC_SCHEMAS.revealLastExport.schema.description` 不在 `ToolSchema` 接口上——vitest 绿（esbuild 不查型）而 `pnpm build`/`ext:check` 红。摘掉（真描述 `registerRpcTools` 从契约读），同批摘 i18n 译键（孤儿键那格）。教训入账：**RPC_SCHEMAS 的 schema 只收 `type/properties/required`**，散文进契约 `description`。
- **仪器账**：vitest 602（31 档：⑬ 加钉、零新档）。cargo 95（+2）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R212** 那节（本档⛔ 复述一遍会过期的数）。

### ⑤-补51 R213（§8BK 开放小口）：沙盒导出 toast 的「打开所在目录」——exportOutcome 加源钉（2026-10-25）

- **形状**：`SandboxCanvas` 的 toast 从 `string` 升 `{ text; sticky?; action? }`（`showToast` 签名不变，60+ 调用点零改动）；导出成功那条 sticky＋「打开所在目录」（`hostId()==='vscode'` 门），点击走 R212 的 `revealLastExport`。
- **口径**：exportOutcome 新 describe 两格——接线四件（`sticky: true`／`h.revealLastExport()`／`hostId() === 'vscode'`／`if (!toast || toast.sticky) return;`，后一颗＝sticky 门丢了按钮跟着 2.8s 消失）＋网表臂切片（`a.download` 在场、`revealLastExport` 反钉——`<a download>` 没有宿主落点，挂了＝揭示上一次 SVG 的落点）。
- **仪器账**：vitest 604（31 档，+2 格、零新档）。cargo 95（零改动照链复跑）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R213** 那节（本档⛔ 复述一遍会过期的数）。
### ⑤-补52 R224（#143 下半＋#162）：审批事实成对判＋"要点头⇔有事实形"等式（2026-10-25）

- **形状**：桥的事件体从 `{approvalId, tool, detail}` 换成 `{approvalId, tool, facts}`；`mcpserver` 登记表摘掉 `detail: fn(&Value) -> String` 字段与 `no_detail`；浮卡与扩展弹窗各自 `renderApprovalFacts(facts, t)`。新主人＝`shared/approvalFacts.ts`（名册三颗＋事实折法＋渲染器），Rust 镜像＝`approval.rs::facts_for`。
- **口径①：成对判颗数一颗不差**。`shared/approvalFactsFixtures.json` 六档（写正文 ASCII／中文＋overwrite、删除、搬旧档三颗含无名、十颗过帽、不点头的工具＝none）；vitest `approvalFactsPair.test.ts` 与 cargo `facts_for_matches_shared_fixtures` 各吃同一颗 `expect.facts`（与 argsShape 那把尺不同：这里⛔ "串形不钉"，交的是结构化 JSON）。
- **口径②：等式两向**。cargo `approval_needs_and_facts_shapes_agree` 遍历 `DESKTOP_TOOLS`：`requires_approval == (facts_for(id) 的 kind != "none")`——正向挡盲批（要点头而⛔ 事实形），反向挡死文案（⛔ 点头却有文案）；在册要点头颗数棘轮 2。扩展壳那头由 `approvalFactsPair` ③ 拿契约×`listTools()` 钉同一颗等式（三颗全在册）。
- **口径③：可见面＋非空洞**。⑤ 拿 `setLocaleForTest('en')` 逐形扫 CJK（⛔ 残留中文＝#143 的正件），⑥ 拿中文档名钉"数据照放⛔ 被翻译"，④ 拿 `withFlag !== without` 钉那颗事实没被抹平，活闸 [7] 在同一维量屏幕。
- **仪器账**：vitest 647（39 档，+1 档 +7 格）。cargo 99（+2 臂）。活闸 `r163c` 7→9 格（两颗新格＝overwrite 两档／importLegacy 列名颗数）＋两处旧场景换成真会点头的颗。`r195` 改一颗 push 形状（19/19 照基线）。⛔ 新加变异台架臂（用户 2026-10-24 令），⛔ 动契约⇒`api:doc` 零变更。
- **读数**：收口链那几颗数记在 **CHANGELOG R224** 那节（本档⛔ 复述一遍会过期的数）。

### ⑤-补53 R225（#163・#161 还一半）：调用方身份的名册＋"⛔ 从消息体取身份"反钉（2026-10-25）

- **形状**：新档 `tests/unit/callerIdentity.test.ts`（六格）。它守的是闸④ 的一条**前提**而⛔ 那条闸本身：UI/RPC 线免点头之所以安全，全靠身份由传输层构造（`dispatch.ts`／`mcpBridge.ts`／`toolRegistry.ts` 三颗＝名册），⛔ 一处从消息体／实参取 `subject`/`surface`/`interactive` 再交给执行器。
- **口径①：名册按"字面构造点"数而⛔ 按调用次数数**。一颗调用点复用常量（`CALLER_UI`）算合法；多出一颗**内联字面** caller ⇒ ①当场红并列出四档名（变异针已验：往 `examples.ts` 塞一颗内联字面＝只红①）。
- **口径②：反钉按代码形状判，判前抹掉行注释**。②扫的判据串（`subject`/`surface`/`interactive` 从入参取）本来就出现在我自己写的注释与文档里——先 `replace(/^\s*(\/\/|\/\/\/|::).*$/, '')` 再比，否则那颗反钉对**在场即正常**的注释恒红（483／877 那一族，这次提前避）。
- **口径③：两维分开咬**。①认引号字面量、②认 `String(`/`msg.` 一类取值形状 ⇒ 同一批两针各红一格（往 `bindingPanel.ts` 塞 `subject: String(docRel)`＝只红②，①认不出来＝分得出维度，837 族）。⑥再自带"已知坏形状"自证②⛔ 聋。
- **口径④：预演⇄执行分界各有锚**。桌面 `describe_tool` 解析 `surface`/`subject` 入参（预演，#146）与 `handle_line` 的常量 caller（执行）在同一份文件里，⑤把两颗都钉住；⛔ 拿预演的 `needsApproval:false` 当放行凭据。
- **仪器账**：vitest 653（40 档，+1 档 +6 格）。`ext:check` rc=0。⛔ 动 Rust・⛔ 动契约⇒cargo／`api:doc` 不在射程；⛔ 加台架臂（用户 2026-10-24 令），两针是手动单验并各自还原＋`git diff --numstat` 核盘⛔ 残留。
- **读数**：收口链那几颗数记在 **CHANGELOG R225** 那节（本档⛔ 复述一遍会过期的数）。

### ⑤-补54 R226（#123 结案）：必填名册键＝（线×工具）＋"搬走字段要同批搬走指它的针"（2026-10-25）

- **形状**：`shared/apiRequired.json` 两段（`required`＝RPC 线／`mcp`＝MCP 线全名），Rust 读者 `gates::mcp_required`＋对账出口 `gates::mcp_roster_keys`（⚠ 这颗⛔ 省：`mcp_required` 对「不在册」与「在册但空必填」都交空片，名册⇔登记表那颗尺要分得开这两种，否则退化成数颗数＝341 族）。
- **口径①：一份档、按线分段**。两线实参名可不同（`uri ↔ path`），并成"每颗工具一份"＝打死一条线（346）；分段后**每线一个读者**，两线对照归 `apiCrossLine`。
- **口径②：发布的 schema 由名册注入**（`published_schema`）。旧形状＝闸吃 `DesktopTool.required`、`schema_*` 里再手写一遍 `"required"` 给 agent 看——两份真值各漂各的静默（#123 原文）。空必填＝不带那颗键（与旧行为一致，⛔ 给 agent 多一颗噪音键）。
- **口径③：同批搬针**。`required: &[]` 是两把尺的切片尾锚（cargo `agent_facing_strings…`・vitest `tauriMirror` ①-i）⇒ 字段一摘两针都漂，①-i 第一跑交假红（切到文件尾、吞邻颗的"0 颗"）。改按 `returns:` 收口并各留一句理由。⚠ 新登记的通用问法：**动手拆字段之前先 grep 谁按它的字面串切档**。
- **口径④：self-scan 的禁项尺先剥注释**（今天第四、五犯：`contains("required: &[")` 抓红自己写的注释与 assert 文案）。TS 侧同法＝`callerIdentity.test.ts` 的 ②。
- **仪器账**：cargo 101（+2 臂：roster 双向・缺实参行为正件）。vitest 653（40 档，`apiCrossLine` 重指＋加一格"对照册⛔ 抄漂"）。`ext:check` rc=0。⛔ 动契约⇒`api:doc` 零变更（`API_REFERENCE` 那颗 1/1 现读仍＝R219 那行错误标签）。⛔ 跑变异台架（用户 2026-10-24 令）。
- **读数**：收口链那几颗数记在 **CHANGELOG R226** 那节（本档⛔ 复述一遍会过期的数）。

### ⑤-补55 R227（#118 结案＋#152 结案）：发进包里的脚本要有"它开不开得了"那一维——12 处文本针 vs 0 颗解析器（2026-10-25）

- **形状**：`node --check` 两颗（正本＋镜像）・真 spawn 问 `initialize`／`ping`／无基座时的 `tools/list`・同进程命名管答 `sys.listTools` 后看**清单真发到 agent 手里**（`surfaces` 过滤＋卡片正文逐字＋`inputSchema` 原样）。
- **口径①：读源码文本⛔ 等于那档跑得起来。** 三把尺 12 处针全绿的同时，那颗可执行文件从 `25b8fa3`（R208）起就 `SyntaxError`——它既⛔ 进 bundle（esbuild 管不到），唯一 require 它的 `tests/integration/suite.cjs` 又⛔ 在任何官方命令里。**"谁解析过它"要按命令原文数，⛔ 按"有尺读它"数。**
- **口径②：跨语言的窗口不变式要有一把尺双向钉**（540s 人窗 ⊂ 600s agent 窗），且**从消费者那颗档现读**那颗数——写两遍字面量的注释⛔ 是判据。
- **口径③：禁项尺按代码形状数**（名册 877 第五次）：抹整行注释后再扫，否则"这里以前手抄过那颗数"的说明正文自己被抓红；同一刀顺手暴露**正件断言恒真**（原先整档扫，光靠注释就满足）。
- **搬走的针**：R208 那颗超时 needle 按新串重钉（`max(契约, 窗口)` ＋非审批分支照旧），同一维加严。
- **读数**：`node --check` 两颗 rc=0・cargo **102/0**・vitest **656/656（40 档）**・`ext:check` 0。#118・#152 结案。

### ⑤-补56 R228（#127 后半结案）：一颗闸⛔ 有两个号——串号落成一条＋"按出现位置取窗口"的那把尺（2026-10-25）

- **形状**：`gateNaming.test.ts` ⑤ 把总体定义成"每一次 `闸<圈>` 出现 ±30 字窗口里有端点那一族的词，且⛔ 有别道闸的名字"；⑥ 是那颗非空正件（串号里 ② 确实贴着 `surfaces`）。⇒ 判据⛔ 是"这一行提过端点"，而是一颗号**指的是谁**。
- **口径①：登记一颗欠项要带口径**——#127 原话"PRODUCT_FORM 44 处裸写"是把"所有 `闸<圈>`"数进去了；现读＝46 处总・属第三套 18・**裸写 1**。按 44 干活＝四十倍白工（853 那一族：颗数差只是线索，⛔ 结论）。
- **口径②：新尺的第一跑红要分两半问**——我这把尺第一版按"同一行"判，把串号那句四个号全数进去（**假红 4 颗＝我的判据错**）；改完按出现位置，红只剩 308/443 两颗（**真红＝文档错**）。同一跑的两副读数，归责完全相反。
- **口径③：说明正文⛔ 能抄被禁的形状**（877 族的文档版）——重写 §9.4 时我那句"旧稿注释写 `闸①`"会让⑤当场咬我自己；改成"按串号首位／第二位"，禁项照旧严而正文⛔ 带那颗逐字。
- **射程边界**：单颗裸圈号（"复查 ⑫"那类）与"号-道映射"住在 CHANGELOG／源码注释的那批，本批只补注⛔ 尺 ⇒ 入 **#166**。
- **读数**：vitest **658/658（40 档）**・`gateNaming` 4→6 格・⛔ 动 Rust／契约／`package.json`。#127 结案。

### ⑤-补57 R229（#125 结案）：自称量过的颗数＝`现读 N 颗` 那一族，逐颗拿去对真值；数东西的探针交 0 时先问它聋没聋（2026-10-25）

- **形状**：新臂 `registry_read_write_split_is_measured_not_narrated` 从 `DESKTOP_TOOLS` 的 `perm` **现算**切分（5 读＋5 写）＋禁词表外的 `perm`；那颗"九颗＝4 读＋5 写"的快照改成指尺。
- **口径①：定性用"这句现在还说不说得出真话"分两档**——**历史／反事实**（明写"上一版／旧版／两处坏"）⛔ 追改；**现在时**（"现读"）要么有尺、要么类型层背书，要么改口。八颗里四颗属前者、三颗已背书、一颗是死数字。
- **口径②：先窄口径再逐颗**——全仓注释里"N 颗"666 处⛔ 是人读的量；收到"自称量过"那一族＝**8 颗**，才可逐颗对账（853 那一族的正面用法：拿口径把队列折成可做完的题）。
- **口径③：探针交 0 或对不上时，第一假设是它聋**（本批两次）：驼峰 vs 蛇形数出 3（真值 2）・名词表凭应该有写出"可对账 0 颗"。⇒ 每次对账前先拿**一颗已知在场**的数当正件。
- **读数**：cargo **103/0**・vitest **658/658**・#125 结案・新立 #167（这一族整体⛔ 自动尺）。

### ⑤-补58 R230（#131 结案）：折错的粒度——一次整档 stringify 把整行形状带走；"⛔ 记原值"⛔ 需要靠丢整行来守（2026-10-25）

- **形状**：`digestOf` 的总字节那颗数改由**独立 try** 折（量不到交 `?B`），形状逐颗照旧；`unreadable` 那一支管"连形状都取不到"（取键值就抛），由 ⑧ 那颗正件证它⛔ 死。
- **口径①：脱敏的粒度⛔ 等于失败的粒度**。旧写法把"整档序列化失败"当成"这颗实参不可描述"，于是整行只剩一个词；真正不可描述的只有那颗值。改后一次失败只吃一颗键＋那颗总字节。
- **口径②：两壳一样⛔ 是目标，"各自都别把话丢掉"才是**。桌面 `digest_of` 本来就逐颗折且⛔ 做整档序列化 ⇒ ⛔ 同修；两壳字面写法有意不同（R221 那条"串形不钉"）——为对齐而把更稳的那头改差＝反向统一（346 那一族）。
- **口径③：可达性要按通道形状说**——`postMessage` 发对象⇒structured clone 收 BigInt／环；MCP／JSON 文本收⛔ 到。⚠ 真机那一格⛔ 量过 ⇒ 登记未验证（⛔ 进发布说明）。
- **仪器账**：期望那颗字节数我第一版照字数眼看写成 `string(10B)`，按 UTF-8 数过才改 `string(8B)`（`电源.v`＝3+3+1+1）——877／R224 同族，颗数额现算。
- **读数**：vitest **660/660**・`argsDigest` 6→8・`ext:check` 0・⛔ 动 Rust。#131 结案。

### ⑤-补59 R231（#166 结案）：号-道-码落成一颗名册（两头有尺）＋"放宽一把尺"要连总体与非空正件一起放宽（2026-10-25）

- **形状**：`shared/gateOrder.json`＝正本（`no`／`key`／`label`／`codes`／`sep`）；`shared/gateOrder.ts` 只当读者并渲染说明书那句；消费者＝`apiDoc.ts`（生成物）、`tests/unit/gateOrder.test.ts`（六格）、cargo `gate_order_codes_are_emitted_by_the_desktop`（同一颗 `include_str!`）。
- **口径①：搬正本的验收＝生成物一字不变**。名册串与旧手写串⛔ 逐字节相等，就说明我"顺手改写"了 agent 读的那句话（那是另一刀，得有另一刀的读数与批准）。这颗判据比"测试全绿"硬。
- **口径②：放宽字符类＝同时放宽总体＋给新轴配非空正件**。R222 那把尺只到 ⑬，而漂移闸已排到 ⑯ ⇒ 三处**那种写法**（号指第十六颗漂移闸，本档⛔ 抄那颗逐字——抄回来尺就咬我自己）漏网；`DEVELOPMENT.md` 未纳入 ⇒ 两颗没人管。放宽后立刻抓到 5 颗（都补「漂移」限定），并加一格"在册档里『漂移闸⑭+』至少出现一次"——否则类宽了而总体⛔ 宽＝尺自己骗自己（411／485 那一族）。
- **口径③：⛔ 机判的要明写⛔ 机判**。"单颗裸圈号"按谓词数＝349 处，抽样读下来绝大多数是节号／测试格号／范围解释（另一套命名空间）。真歧义只有那 5 颗。⇒ 那一族的判据挪到 #167（号必须连得到一个 owner 档），⛔ 拿正则当覆盖率。
- **仪器账**：新尺第一版⑥格"TS 名册 ⇔ JSON 名册"是恒真（TS 就 import 那颗 JSON）⇒ 换成 `gates.rs` 里那颗 `include_str!` 在场的接线钉；变异对照逐颗报出开火的是哪一格（⛔ 只看 rc＝分不出维度，411 那一族）。
- **读数**：vitest **666/666（41 档）**・`gateOrder` 6・`gateNaming` 6・cargo **104/0**・`api:doc` 零漂移。#166 结案。

### ⑤-补60 R232（#165 结案）：出货那条腿第一次自己踩测试——首跑就抓到四批收口没看见的三处类型错（2026-10-25）

- **形状**：发版链＝`package.json` 的两颗 script（`app:build`＝`pnpm test` ＋ `cargo test --manifest-path src-tauri/Cargo.toml` 接在 `tauri build` 前；`ext:package`＝`pnpm -C extension typecheck` ＋ `pnpm test` 接在原链前）；尺＝`tests/unit/releasePath.test.ts` 七格；文档同批改口＝`DEVELOPMENT.md` 两行写全腿（第六格按逐字相等钉它）。
- **口径①：负项尺要自带"咬得动"的正件**。`⛔ 自废词`那一格现读一颗都不命中——那正是它该长的样子，也正是它最容易变聋的地方。⇒ 同一格里把一句真自废的命令喂回**同一颗谓词**，命中颗数钉死（现读三颗）。词表日后加宽／改写法，那一格先红。
- **口径②：一条链的腿可以住在另一颗档里——那也要钉**。桌面那条发版命令的根 tsc 腿⛔ 写在 `package.json`，而住在 `tauri.conf.json` 的 `beforeBuildCommand`（＝`pnpm build`＝`tsc && vite build`）。谁把它换成 `vite build`，桌面发版就不再有任何类型闸——第七格钉的正是这颗跨档接线（M7 那条臂验证它真会红）。
- **口径③：清单-driven ⊃ 手点名**。旧那格按名字钉 `mock-agent.mjs`／`mcp-server.cjs` 两颗；新格改成读 `bundle.resources` 自己那张名册逐颗问"在场吗・JS 的话解析得过吗"，并如实报没为哪几颗⛔ 准备判据（`skipped` 名单非空即红）。加一颗资源＝自动多量一颗，⛔ 再靠有人记得来改尺。
- **这批改口抓到的实坏**（三处都在我这几批的工作树里，根 `pnpm build` 首跑报出）：`approvalClient.ts` 一颗 dead import・`callerIdentity.test.ts` 未用的 `join`・`i18n.test.ts` 把消息实参传给 `not.toMatch`（那颗匹配器只收一参）。
- **仪器账（记给我自己的那条）**：`ext:check` 那颗 tsc 只覆盖 `extension/`，而 `src/`＋`tests/` 的类型闸长在根 `pnpm build` 里。我连续四批报"ext:check rc=0"，说的其实是**半个射程**——与"判据兑现⛔ 等于射程兑现"（名册 853／854）同形。⇒ 收口常项加一颗根 `pnpm build`。
- **读数**：`pnpm ext:package` 整条 rc=0・vsix 45 颗文件／7.12 MB・vitest **673/673（42 档）**・变异九臂 BAD=0・`app:build` 的 bundle 腿⛔ 跑（UNVERIFIED 在册）。#165 结案。

### ⑤-补61 R233（#135 大半收・残余另立 #169）：桌面用户面第一次有写面形状闸——「没说」与「说了是空的」从此两颗东西（2026-10-25）

- **形状**：`protocol.rs` 的 `arg_str`／`arg_str_or`／`arg_arr` ＋三颗共用解析器 `export_args`（人面与 agent 面同一颗）／`sandbox_files`／`legacy_items`；`dispatch.ts` 的 `needArray`／`needStr`／`optStr`。两壳各一份实现（RPC 线本就是两套实现体），**句子三句配对**、尺在 `tauriMirror`。
- **口径①：拒单要把"没说"与"说了是空的"分开写**。旧形 `and_then(as_str).unwrap_or("")` 把「缺键」「null」「数字」「显式空串」四颗折成同一颗，最坏那格⛔ 是报错而是**出货**：`base64` 折成 `""` → 解码成功 → 0 字节档 + 把档名当成功交回。新句子里带"真要一串空的就显式交 `""`，⛔ 凭空缺着"＝把正当下落写在拒单里，调用方一眼看得出自己错在哪一维。
- **口径②：批量写面要两段式（整批验完再动盘）**。边验边写的脸＝第一颗已落盘、第二颗被拒，回包说失败而用户工程里多了一份"迁移了一半"的档。两颗壳同一改法（`map` 出形状再进写循环／Rust 解析器返回 `(name, content)` 列表）。
- **口径③：⛔ 配的那一句要明写⛔ 配**。顶层实参错类型在两壳由不同层拦：扩展壳＝执行器②′（句子来自 schema 模板），桌面＝实现体（句子是我写的形状句）。同一颗 `BAD_ARGS`、都点名那颗键，⛔ 逐字相同 ⇒ 这条改用**行为**判据各钉一格，⛔ 拿文本尺假装同文（假装的后果＝尺永远绿而用户看到两种话）。
- **仪器账（这一批最值的一条）**：变异臂 M4 抓到**我的句子尺真的聋**——它读整颗 `protocol.rs`，而生产改口之后，那颗档自己测试模块里的三份 needle 替旧话顶了包 ⇒ 配对尺改成只读**生产域**（切在行首 `#[cfg(test)]`，⛔ 按裸子串切：注释里也写着这几个字，切错了扫描域只剩 126 行）。同一跑里 M2 那条臂的变异体编不过（`Vec::new()` 推不出型）＝红名空，那⛔ 是"尺没咬到"而是**臂自己坏** ⇒ 变异体也要"能编译"这一维。名册 902／905 的第三次现身，这次是新的那把尺被抓。
- **读数**：vitest **676/676（42 档）**・cargo **106/0**・变异对照五臂 BAD=0（M2／M4 重跑两臂）・真机欠一格：桌面人面 `host.saveExportFile` 把 `base64` 交成数字，预期拒单点名那颗键且⛔ 多出 0 字节档。#135 → 大半收，通用名册那一刀＝#169。

### ⑤-补62 R234（#169 结案）：三条线共用一颗实参形状判据——成对判据改吃运行时真身（2026-10-25）

- **形状**：`shared/apiRequired.json` 第三段 `argTypes`（现读 16 方法／26 键，键＝RPC 线的裸方法名）→ 读者两头＝桌面 `protocol.rs::arg_types_table` ＋ `check_arg_types`（接在 `check_required` 之后），和 `tests/unit/argTypesRoster.test.ts`（⇔ 扩展壳 `dispatch.ts::RPC_SCHEMAS` 运行时真身）。判据主人仍是一颗：`shared/apiProbe.ts::argTypeOk` ↔ `gates::arg_type_ok`。
- **口径①：同一档判据⛔ 能有三条线三种口径**。②′ 这一维原本 MCP 线两壳都有、扩展壳用户面由执行器代做、桌面用户面⛔ ——差的那条恰好是**手写实现体**那条（每条 `as_str().unwrap_or("")` 各自兜底）。补齐后三条线同一句拒单文案（`实参类型不合：{键}（schema 声明的类型对不上）`），差集只剩"哪一层拦的"，⛔ 两种说法。
- **口径②：presence 与 shape 是同一条闸的两维，两句各说一件事**。形状闸排在必填闸**之后**且⛔ 重复拒"没说的那颗"——否则同一颗缺实参的枪拿到两种话，用户被支去改本来没错的那一维（`CONFIG_PROTOCOL` 硬序那句的正本含义）。
- **口径③：成对判据宁可要运行时真身，⛔ 第二颗正则**。R226 对 `required` 用文本锚，是因为那张表当时⛔ 出口；这次给 `RPC_SCHEMAS` 加了 `export` 直接吃对象。理由＝文本解析器与"由它生成册子"的探针共用同一颗正则时，两边一起错就永远绿（我把册子先从真身 dump 出来，再让尺独立比真身，正是为了不让两者同源）。
- **口径④：死条目守卫是一档，⛔ 是"顺手加的"**。册里的方法名打错一个字母＝闸⛔ 再管不到那颗方法（fail-open 且零信号）。与 #181（档案里未知工具 id 静默接受）同形，那颗尺这里配了一格：册里的名字必须在 `methods` 名册里；cargo 侧同一颗（两边各咬一头）。
- **仪器账**：K3 臂报 BAD＝**我的期望表错**（改名那一颗还会让"逐颗比 type"陪红，尺是对的）⇒ 修期望表⛔ 放宽尺。另：一次 `Edit` 的 `old` 停在行尾、`new` 少带一段，把 `gate_rpc` 的两行文档注释并成一行（StarMark 名册 908 那一族在本仓第二现）——靠读现场发现，就地拆开并把"两道闸"改口成"三道闸"。
- **读数**：cargo **107/0**・vitest **681/681（43 档）**・四臂变异 BAD=0・`api:doc` 零新漂移・根 `pnpm build` rc=0。#169 结案。

### ⑤-补63 R235（#114 结案）：「被截了」从此说得出哪一层・少几颗・哪顶帽真的绑住了它——顺带堵掉一顶可以被绕过的字节帽（2026-10-25）

- **形状**：正本＝`extension/src/toolsDomain.ts` 的 `BINDING_TABLE_BYTES_CAP = 32 * 1024`／`BINDING_TABLE_KEY_CAP = 200` ＋ 纯函数 `capBindingTable()`（交回 `kept／totalKeys／includedKeys／bytes／capHit`）。回包每一层（在场者）带 `bindingsTotal`／`bindingsIncluded`／`bindingsBytes`／`capHit`，顶层带 `truncated`／`droppedKeys`。证人＝`tests/unit/bindingTableCaps.test.ts` 六格；契约 `extension/api/vv-api.defaults.json` 的 `res.readBindingTables.returns` 同批改口（说明句同步进 `i18n.en.ts`）。
- **口径①：说明句里那顶帽就是契约，代码⛔ 绑不住它＝说谎**（#114 现读的第二格）。旧形 `JSON.stringify(bindings).length > 32768` 命中后只 `slice(0, 200)`——200 颗长值照样越过 32KB，且量的是 UTF-16 位而文案写 KB。修法是**先键帽、仍超就折半**，`capHit` 报最后真绑住它的那顶；量长一律 `Buffer.byteLength(…, 'utf8')`。「登记了但⛔ 兑现」比「没登记」坏：前者让用户以为回包有界。
- **口径②：截断要交到"哪一层"那一维，⛔ 一颗总布尔**。多层链只报 `truncated: true`＝调用方拿半份表当全份做判断（#101 那一族）。`droppedKeys` 是整条链的少报颗数，层内 `bindingsTotal - bindingsIncluded` 是那一层的——两颗各说一件事，顶层那颗⛔ 能替层内说话。
- **口径③：缺档那层⛔ 被发明一份形状**。`bindingsTotal: 0` 把"没读到"说成"读到空的"，与 #135 那族"吞实参而形状全正常"同形；证人第⑤格专打这一格（层缺席时回包⛔ 出现那四颗键）。
- **口径④：新加的一档尺＝「说明句承诺的键名 ⊆ 真回包键名」**（第⑥格）。既有契约那颗尺只比**顶层**键名，嵌套体内部⛔ 在它的射程里（它档头自己写着）——所以层内四颗由这颗档打真枪验，⛔ 把"契约里加了"当成"回包里有"。
- **仪器账**：红行谓词 `"×" in ln` 被**测试标题里的乘号**顶包（一条臂报了根本不存在的红）⇒ 谓词收成"先脱 ANSI、行首是 `×`"，且标题⛔ 再用 `×`；臂的期望红名两次凭印象列错（漏"②③也读 `droppedKeys`"、红名键写成 `④说出` 而标题是 `④说得出`）⇒ 逐颗现读，⛔ 放宽尺（名册 411／853 那一族）。
- **读数**：vitest **687/687（44 档）**・cargo **107/0**（本批⛔ 动 Rust，颗数与上批相等＝现读）・五臂变异 BAD=0・`api:doc` 两跑 rc=0（生成物稳定差 3/3）。#114 结案；新登记 **#170**（"标 B 却数 UTF-16"那一族，`capLists256` 的 `capBytes` 同形）。

### ⑤-补64 R236（#171 结案・#155/#158 改口）：写面名册与折叠名册分职——"能读"与"能写"⛔ 是同一张表，而两壳共吃第三张夹具（2026-10-25）

- **形状**：`shared/hostConfig.ts` 从此有两张册——**折叠名册** `VV_SPECS`（15 颗，画布读得到的那些，进 `VVFolded`）＋**写面名册** `VV_WRITEABLE = [...VV_SPECS, ...VV_WRITE_ONLY]`（16 颗，多出来那颗＝`verilogViz.language`：有真读者⛔ 进画布那份值）。唯一写前验证主人 `validateVVWrite()`（`why` 小码沿用 `type/range/enum/unknown`）＋ `writableLanding()`（"这颗住在回包哪一层"）。成对判据＝**新夹具 `shared/hostWriteFixtures.json`**：roster 逐颗（含顺序）＋20 案（收／拒／`normText` 三列），TS 半颗 `tests/unit/writeRoster.test.ts`・Rust 半颗 `protocol.rs::write_roster_matches_shared_fixtures`。接线两头＝`dispatch.ts::updateConfig` 与 `protocol.rs::{write_target, validate_setting, setting_value_span, verify_spliced, raw_language}`。
- **口径①：一张册⛔ 能同时回答"读得到吗"与"改得了吗"**。旧形状只有前者，于是那颗有读者的键在写面缺席（用户改语言只能手改档）；把两颗塞进一张表则反过来坏——画布那份值会多出一颗它⛔ 读的"语言"（那张 ⚠ 注释保护的正是这一格）。⇒ **两职两册、差集显式列出来**，并由 `writeRoster②` 钉"差集恰等于 `VV_WRITE_ONLY`"（多一颗少一颗都红）。
- **口径②：拿折叠规则验一颗"只写不折"的键＝恒放行**（本批现读的第二格，比登记那颗更坏）。`foldVVSettings` 对认⛔ 的键交回 `ignored` 空——那是"没说"的意思，而调用方读成了"合法"。⇒ 写面必须有**自己的**验证主人；`validateVVWrite` 的 `unknown` 那一支就是为此存在（⛔ 把"折叠没意见"当"验证通过"）。与 R234「册子在册而实现体⛔ 问」是同一族的两副脸。
- **口径③：写进去的位置必须正是读得到的位置**（#154 那族的另一头）。桌面臂把语言键的读法抽成 `raw_language()` 一颗函数，`get_config`・`setting_value_span`・`verify_spliced` 三处共用 ⇒ 两处形状都在场时改**容器内**那颗（读者先问它），都不在场才插顶层点分平名，⛔ 认顶层裸 `language`（那颗⛔ 我们的）。写回自检问的是**读者自己**，⛔ 问折叠——问折叠＝那颗自检对只写那颗恒真。
- **口径④：句子里的颗数由名册自己报**。旧那句在两壳＋契约＋英文表各手打一遍数字；本批改 `${VV_WRITEABLE.length}`／`writable_count()`，并由 `writeRoster⑤`＋`tauriMirror` 那颗"两壳同口径"格钉住（两壳共用的半句逐字同文，差集只剩"哪一层拦的"）。**禁项尺的说明正文⛔ 能引用那颗禁项的逐字**（这次抓到的是我自己的注释，名册 483 那一族在本仓第三现）。
- **口径⑤：重构把旧尺弄瞎时要换问法，⛔ 删也⛔ 放宽**。`tauriMirror` ①-l 原按"手列 15 行字面量"的正则抽 rows，派生之后抽到 0 颗——它保护的那一维（每颗设置都在屏上有脸）改由"面板必须逐颗走名册＋写面名册⊇ 折叠表"两问接手。
- **读数**：cargo **110/0**・vitest **695/695（45 档）**・六臂变异 BAD=0・`ext:check` rc=0・根 `pnpm build` rc=0・`api:doc` 两跑 rc=0（生成物稳定差 6/6）。#171 结案・#155 结案（登记⛔ 过期：`updateConfig` 与 grants 上屏早在 R203／束14 都在场）・#158 两格改口；新登记 **#172**（应用内即时换语言，前置＝#153 那族按文案的选择器先离开文案）。

### ⑤-补65 R237（#167 结案）：活档"现读 N 颗"这一族配上自动尺——名册两头判（登记的必须等于主人・新添的必须登记）（2026-10-25）

- **形状**：名册＝`shared/selfClaims.json`（`claims` 11 条＋`exempts` 26 条＋`domains`），尺＝`tests/unit/selfClaims.test.ts` 四格。owner 是一本**配方**（契约／`shared/apiRequired.json`／`shared/hostConfig.ts` 运行时真身／`extension/package.json`／`mcpserver.rs` 生产域），⛔ 第二份数字。
- **口径①：一颗⛔ 有主人的数，只许两种下落**——要么挂到 owner（由它现算）、要么摘掉数字并写明"谁现报"。把 `56` 改成 `59`⛔ 是修法：那只是买下一次漂移（本批普查一次量到 13 处这种数，跨 6 档）。
- **口径②：历史陈述与现行陈述要分得开**。`第 20 颗·…`＝引入序号・"立项那时（R200／#115 现读）"＝当时的读数・真机那次实测＝现场数——这些⛔ 能机判，也⛔ 能改；名册里以 `exempts`＋逐字 anchor＋理由登记，④ 那颗死条目守卫保证**话被改掉而豁免还留着**这件事会红。历史账本（`CHANGELOG`／`PRODUCT_FORM` 各 §8N）整档⛔ 在射程内＝毁证据。
- **口径③：清扫那一格自带非空正件**。域内一颗命中都没量到＝射程或谓词漂了（名册 900／915 那一族：交 0 的尺最像一把好尺）。命中数⩾20、claims⩾8、exempts⩾15、owner 每颗>0——四道聋探测都写在断言里。
- **口径④：文本尺的扫描域先切干净再数**（本批现场第二犯）：`desktopRegistry` 第一版全文数 `DesktopTool {`（把 struct 定义与注释里提到的名字一起算）；收成"行首缩进＋行尾正好 `{`"＋切 `"\n#[cfg(test)]"` 生产域，再与那颗 assert 的字面数互为 redundancy。
- **仪器账三条**：① 根 `pnpm build` 又抓到我的新测试档（`reduce` 回调签名不兼容・一颗未用 import）＝R232 把根 build 列进收口常项后第二现（名册 904）；② `echo rc=$?` 排在 `| tail` 之后那颗 rc 属于 `tail`——本批一条链里 cargo 的 rustc 崩（`STATUS_ACCESS_VIOLATION`）被打印成 `rc=0`＝名册 408／854 第四现，改法＝重定向到档再取 `$?`，复跑干净＝**环境噪音**登记而⛔ 记成产品红；③ 普查脚本自己⛔ 动盘（只读探针先量，再决定改哪几颗）。
- **读数**：vitest **699/699（46 档）**・cargo **110/0**・`ext:check` rc=0・根 `pnpm build` rc=0・`api:doc` 零新漂移・五臂变异 BAD=0（B1 产品账 assert 漂一颗・B2 新陈述⛔ 登记・B3 豁免那句被改・B4 名册死 anchor・B5 桌面桥 assert⇔在册表分家）。#167 结案。

### ⑤-补66 R238（#170 结案）：「标 B 却数 UTF-16」那一族一次扫净——单位收成一颗主人，顺带堵掉两壳＋桥脚本的"按块解码坏字"（2026-10-25）

- **落点**：新主人 `shared/utf8Len.ts`（`utf8Bytes`／`jsonUtf8Bytes`）；调用点＝`extension/src/toolsDomain.ts`（五顶帽：`capBindingTable`・`capLists256`・`compile.hierarchy`・`sys.selfCheck`・`res.parseFile` 的 `bytes` 改交盘上那颗 `raw.byteLength`）・`extension/src/customEditors.ts`（`doc:edit` 两行账）・`extension/src/apiAudit.ts`（R221 留下的第三份 `Buffer.byteLength` 抄本并回）・`extension/src/mcpBridge.ts`（那句 `单行超 NB 帽`）・`shared/approvalFacts.ts`（原来自己那份 `utf8Bytes` 搬进主人）。⚠ ⑤-补63 那句"量长一律 `Buffer.byteLength(…, 'utf8')`"的**落点自本批起是 `shared/utf8Len`**（口径没变，抄本没了——生产域现读 `Buffer.byteLength` 剩 0 颗）。
- **分帧那一拍（本批现读出的真缺陷）**：`extension/src/mcpBridge.ts::frameLines`・`src-tauri/src/mcpserver.rs::take_lines`・`mcp/mcp-server.cjs`（正本＋`extension/mcp/` 镜像由 `pnpm -C extension webview:sync` 同步）一律**按字节攒、到 `0x0a` 才切、只解码完整一行**；两壳那颗 `MAX_LINE` 同值、那句拒单逐字同文 ⇒ 判法终于相同。
- **口径①：单位谎是"抄本"病，不是"算错"病**。同一句话在八处各数各的（`.length`／`Buffer.byteLength`／`str::len()`），没有一处单独看是错的——修法是**只留一颗主人**并让普查（谓词七）盯"第二份抄本回来"。
- **口径②：一顶帽要量**交回的那一份**形状**。旧形三处都是"量完才补旗标"（`truncated`／`capBytes`／`note` 进包后再没量过）⇒ 现在旗标/note 先进形状再量；`sys.selfCheck` 那顶旧形固定切 100 条⛔ 保证装得下＝⑤-补63 那一格的第二次现，改二分"装得下的最多条数"。
- **口径③：只在"载荷恰好跨块"时显形的缺陷⛔ 任何尺跑过**——三处按块解码活了几百提交没人碰；补的三颗尺都把**切点逐颗试**写进断言（⛔ 只挑一颗顺眼的＝名册 804 侥幸尾锚那一族），并各自带一条"旧形在这一格里当场坏"的夹具资格断言。
- **证人**：新尺 `tests/unit/byteUnits.test.ts` 五格（① 七把谓词各配一颗旧形状正件・② 普查＝0・③ 每顶帽与每处规模都吃主人・④ 两壳 `MAX_LINE` 同值＋帽话同文・⑤ 主人按标签的单位数）＋`extensionHost` 两格（CJK 夹具先自证"单位≤帽而字节>帽"）・`mcpBridge` 三格（`frameLines`）・cargo 两格。
- **读数**：vitest **709/709（47 档）**・cargo **112/0**（＋两颗 Rust 新臂）・`ext:check` rc=0・根 `pnpm build` rc=0（第一跑 rc=2＝我新测试档两颗类型错，名册 904 第三现）・`api:doc` 两跑同 sha（生成物差仍 6/6＝⛔ 动契约一字）・变异**七臂 BAD=0**（A1／A2／A3／A4／A5／A7 vitest・A6 cargo；逐臂还原＋五档 sha 复称全等）。#170 结案。

### ⑤-补67 R239（#168 结案）：发版叙述第一次有尺——准绳是 `package.json` 那颗真串，配尺同一拍量到门面上三颗过期颗数（2026-10-25）

- **落点**：新尺 `tests/unit/releaseProse.test.ts` 五格（准绳＝`package.json` 的 `app:build`／`ext:package` 真串；**② 正向**每颗腿都要被活叙述点名・**③ 反向**活叙述点名的命令片段必须真在串里・① 射程与腿数下界・④ 「⛔ 再用基座 gulp 线」⇒ 所有 scripts ⛔ 含 `gulp`・⑤ 别名覆盖正件）＋`shared/selfClaims.json` 新增 owner `gateRoster`（＝`tests/run-all.cjs` 里 `GATES` 的颗数）并把 **`README.md` 收进扫描域**（`scanFiles` 现读 `isFile()`：域可以是目录，也可以是门面那一颗档）。
- **口径①：叙述与命令之间要有"谁抄谁"的方向**。此前发版叙述由我手抄（R232 那批就是手抄改的），抄漏一次没人响。现在**命令是正本、叙述是抄本**，两头对不上＝红：加了腿而文档没说（②）・文档写了一条不存在的腿（③）。
- **口径②：只扫锚点那一小句，⛔ 扫整行**。同一行常有别的话（"首次 `cargo build` 编译依赖是十几分钟"讲的是冷编译，⛔ 是 `app:build` 的一条腿）——整行扫＝假红（名册 915"谓词太宽"那一族的本批第二现）。
- **口径③：一颗名同时是腿与脚本名时，判据要分派**。③ 放行 `pnpm test` 是刻意的（它确实存在＝文档提它⛔ 谎）；删掉它那一臂由 ① 的**腿数下界**接住；"换一条腿"另设一臂专咬 ②∧③。⚠ 台架的期望表要按**尺真实的分派**写，⛔ 按我以为的那一格（本批第一跑 BAD=1 就是这么来的，与名册 923 同一族）。
- **三处改口**（#167 两条原则的落地）：README 与 DEVELOPMENT 那句漂移闸「十对」＝真值 32 颗 `it(` ⇒ **摘掉数字**并写明谁数（"对多少门由那颗档自己数"）；README「名册现读 75 格」＝真值 77 ⇒ **挂主人**（`gateRoster`）；PRODUCT_FORM 纪律句里那颗 75 ⇒ 改为指向正本并留一句"这句曾写死 75"。⚠ 历史节里的 75／74 全是**当时读数**，⛔ 动。
- **读数**：vitest **714/714（48 档）**・cargo **112/0**（本批⛔ 动 Rust＝与上批相等）・`ext:check` rc=0・根 `pnpm build` rc=0・`api:doc` 两跑同 sha・变异**五臂 BAD=0**（C1 删腿／C5 换腿／C2 加腿⛔ 改叙述／C3 gulp 回官方命令／C4 死锚；两档 sha 复称全等）。#168 结案；新登记 **#173**＝真管打一枪跨块中文长正文（R238 那一族只有真机能证的那一格）。

### ⑤-补68 R240（#116 余下半结案）：闸③那份档从此**两壳每一枪现读**——坏档那句告警⛔ 再叫用户重启，两份坏档的句子收成一颗常量（2026-10-25）

- **落点**：`extension/src/apiGrants.ts`（`loadProjectGrants`→**`freshGrants(context)`**：读盘→折→留档→**把折结果交回判定方**）・`extension/src/toolRegistry.ts`（`executeTool` 闸链头上那一发；闸③ 改判 `grantAllows(grants, subject, id)`）・`extension/src/toolsDomain.ts`（预演那颗 `granted` 同换）・`extension/src/extension.ts`（activate 那一拍只留"开机把坏档说给用户听"）・`shared/apiGrants.ts` ↔ `src-tauri/src/gates.rs`（两颗句子共用常量 `GRANTS_FAIL_OPEN_TAIL`）＋`shared/apiGrantsFixtures.json`（两颗坏档案子的 `noteHas` 各补三颗片段）。
- **口径①：读取时机是**安全档**的一部分，⛔ 只比语义**。桌面 `gates::grants_effective` 从 R200 落地起就逐枪读盘，扩展壳折一次留到进程结束——两份折叠器**语义全同**（成对夹具逐案对过；案数由 `apiGrants.test.ts` 那颗下界格现读，⛔ 手抄进本档＝名册 418 自指那一族），而"哪一刻的盘算数"不同＝同一份工程在两壳得到两种放行结果。R200 那次修的是"桌面⛔ 问这份档"，本批修的是"扩展壳问得太早"——**同一族病的另一头**（⛔ 因为夹具全绿就以为时机也对得上）。
- **口径②：判定入口⛔ 再包一层隐式缓存**。旧的 `checkGrant(subject, id)` 把"吃的是哪份折结果"藏进模块级变量：调用方⛔ 记得重读、也⛔ 发现自己用过期档。现在判法只认主人那颗纯函数（`grantAllows`／`grant_allows`），折结果由**执行器头上**那一发现读后传下去＝只有一处可错；而一颗刷新点盖住所有读者，靠的是本仓既有那条"闸与账都在 `executeTool`"（`dispatch()` 每条 RPC 都从它进去，预演与姿态读数因此同读本这一枪那份档）。
- **口径③："请重启"算缺陷**这句第一次用在闸③的告警上。那份句子在两壳都写的是"请修好后再重启窗口"——桌面那句本来就是**假话**（桌面⛔ 需要重启），扩展壳那句是把产品承诺写成用户作业。改后那句＝「这道自设的闸当作未设置（白名单⛔ 生效，闸①②④照旧）——每一枪现读这份档，改好即生效」，两种坏法（解析失败／形状不对）**共用这一颗常量**（旧形前者多说一句"（授权闸不生效）"、后者连下落都没说＝同一道闸的两种坏，一种说清一种没说）；尺侧禁字＝`重启／重载／reload／restart`，两壳各一臂。
- **证人**：六格新臂——`apiGrants.test.ts` ④ 那一组三格・`extensionHost.test.ts` **闸③臂⑦**（同一进程内就地改档：拒→放行→再拒，两个方向都归下一枪；末记 `sys.describeTool` 的 `gates.granted` 跟着档走）・`gates.rs::grants_fail_open_sentence_is_the_ts_owner_verbatim`・`mcpserver.rs::bridge_rereads_the_grants_file_on_every_call`。⚠ 先前那批闸③格子（含桌面 `diskDeny` 那两循环）**每案期望都是"拒"**＝缓存了第一份也照绿（名册 411 恒真那一族），这一族量不到"改档之后放行"那一维——新臂把**下落反过来**才咬得住。臂的编号取现读：①②③④⑤⑤b⑥ 已在册⇒本格 **⑦**（⛔ 抢已占的号）。
- **读数**：vitest **718/718（48 档）**・cargo **114/0**（＋两颗 Rust 新臂，逐臂按名现读到 ok）・`ext:check` rc=0・根 `pnpm build` rc=0・`api:doc` 两跑同 sha（`cf3878d676c74693`＝与 R239 那颗相等⇒本批⛔ 动契约一字）・变异**六臂 BAD=0**（V1 尾巴不共用／V2 重启句回潮／V3 `freshGrants` 退回缓存／V4 预演写死 `granted:true`／C1 桌面常量各写一套／C2 桥把折结果缓在第一发；五档 sha 复称全等）。C2 另红两颗同族档＝同一颗进程缓存漏过去（**同一维度**，⛔ 第二种坏，已就地登记）。
- **新登记 #174**（同族还剩一头）：`.vv/api.json` 那份覆盖在扩展壳仍是 activate 落定（`apiSurface.loadApiContract` 返模块级 `merged`），桌面每次 `gates::effective(root)` 重折⇒改完那份档也是两壳两张脸。本批⛔ 顺手改的理由写在任务里（契约折结果参与闸①②④＋`api:doc` 生成路径，先现读那颗生成器的读取时机）。

