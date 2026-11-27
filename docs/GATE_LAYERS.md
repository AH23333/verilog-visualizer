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
  ⇒ **批次⑧-3 现读销账（幽灵＝本节账面滞后，非盘上真有死引用）**：逐颗 grep 这 6 档
  `fileStore` = 0 命中——5 行预热早已不在盘上（随各档重锚摘除），r90 档头也已自注
  「当日读数、⛔ 拿历史名单当期望值」（r90 L8-10）。待办两笔照真身勾销。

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

- 六张脸逐颗钉：HITL 未点头＝`NOT_APPROVED` 且不落盘／弹窗那句必须含文件名与"字节"／点头后逐字相等＋回包三颗数／已在盘上不带 `overwrite` ＝**放行且覆写前自动留版**（2026-11-04 拍板摘闸：可回退 ⛔ 盲盖；2026-11-05 方向 A 桌面补齐同脸，快照槽非空由 `write_text_at_writes_and_snapshots` 钉）／五张射程脸各报对码并自带 hint／账上 `verdict:"approved"`。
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
 - ⚠ 顺手照出来、本批⛔ 动的那半：`returns` 仍⛔ 纳进对账（四颗分岔）＋`sys.listTools` **同名两义**（全册 92 颗（历史读数，非现读）对桌面 76 颗（历史读数，非现读））＝登记 §4#37／任务 #113。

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
  而**查无那份档**＝静默走默认账。把两者混成一句"读不到就放行"，下一步就有人拿它去放宽在册工具的端点；
  反过来把"没登记"读成"这扇关着"＝当场打死用户自己的应用。⇒ 两档各配一格证人（`rpc_surface_gate_follows_the_project_overlay`
  里两行断言：没档⛔ 拦、有档裁那颗必拒**且别那颗照旧通**）。
  ⚠ **R435／#204 把上面那句"没读到"拆开了**：它当时只涵盖"查无此档"，而代码把**在场而读不动**（权限／占用／IO 错）
  也折进了同一支 ⇒ 用户写下的收窄一句都不生效，屏幕上还说"没有档"＝fail-open 的谎。现在是三态：
  查无＝静默默认账／读到＝按档判／**在场而读不动＝`present:true`＋`readError` 事实句＋`narrowed:false`**（照默认账走，但**说出来**）。
  方向律＝**收窄只许因明说的理由失效，⛔ 因"我没读到"失效**（与 `approval_required` 的 fail-closed 同族）。
  分类主人一颗＝`shared/fsReadState.ts::isFileAbsent` ↔ Rust 的 `ErrorKind::NotFound`；口径全文住 `docs/CONFIG_PROTOCOL.md` §9.1。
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
  而且那颗尺的射程比我想的宽：**改英文表也会让 `docs/API_REFERENCE.md` 漂一次**（英文列是生成物的一部分，现读 `API_REFERENCE.md:1236` 就是 `i18n.en.ts` 那句）。⇒ 改契约文案＝`extension/api/vv-api.defaults.json`＋`i18n.en.ts`＋api:doc 重生成**三处同批**，少一处就是那把尺的红名。
- **反向活验那一格⛔ 能省**：`r195` [9]（注入 `lost:3`⇒角标出现"审计丢账 3 行"）之外补了 [10]（`lost:0` 且 `ready:false`⇒角标**不开口**）。只验正号抓不到"守卫写坏⇒每天起手一句假警报"，而警报一旦成噪声就等于这颗没做过。
- **本束读数（现跑）**：vitest **535/535（24 档）**；cargo **68/0** 且盘上 `#[test]`（整行形状）=68↔跑出 68 差=0；`node tests/r195-status-dock-gate.cjs` **9/0 rc=0**；`pnpm ext:check` rc=0；`api:doc` 首跑按设计红、再跑绿；台架 **M95–M102 全 OK・BAD=0・`judges=47`**（新四把尺同批进 `RED_PAT` 与 M0 名册，起手差集断言照过），跑毕三处被变异过的档针全部现读命中一次⇒⛔ 残留变异。
  ✅ **M0 pristine 整跑已照**（两批欠的那颗总账）：`python -u .tmpbuild/r171-bench.py M0` ⇒ `arms=1 BAD=0`、**47 把尺全 green**（含三颗 Playwright 活验 `gate`／`dockgate`／`r154` 各 FAIL=0）、`rc=0`；起手预检扫全部 94 臂的针，⛔ 报出一颗 NEEDLE-STALE＝针全在场（03:25~03:28 UTC）。⚠ 剩下的欠项只有：`writeln!` 失败那张脸的本机正件（登记未验证）。

### ⑤-补33 R200 束9（#150＋#151）：agent 读到的**元数据**也算运行真相——三处"抄第二遍"的话与那颗硬写的 `surfaces`（2026-10-24）

- **这一族的入口是一颗禁项尺差点⛔ 咬人**：`tauriMirror` ①-i 第一版把 hint 那一段切成 `split('API_NOT_REGISTERED]')[1]` 之后到**文件尾**（尾锚 `").to_string()"` 没命中——真代码里那是 `" }).to_string()`，中间隔着一颗花括号）。
  后果＝切片吃到了我自己那颗 cargo 测试的断言消息（里面逐字写着禁项字面量"真过浮卡"）⇒ 禁项尺恒红；反过来，如果那条断言写的是 `contains`，它就会**恒绿**。
  口径：**切片必有尾锚**，且尾锚要按代码的真实形状现读（⛔ 猜"应该长这样"）；同一条也补进了 cargo 那颗（`.split(';')` 改成 `.split("}).to_string()")`——原先能过是靠一句字符串里用的是全角 `；`＝**运气**，⛔ 是判据）。
- **"数由回包现报"⛔ 等于"数可以出现在描述里"**：`sys.listTools` 卡片 description 曾写"写面…恒为 0 颗"、`NOT_REGISTERED` 的 message 写"只读 8 颗"、hint 写"写面五颗…真过浮卡"，而 `mcp/mcp-server.cjs:85` 把它们**逐字**拼进 MCP `tools/list` 与报错＝这三句是 agent 的决策输入（不是注释）。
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
- **口径④：两壳同键、各报各的真值；认不到的枚举⛔ 折成"不知道"。** `projectRootSource` 桌面是三档之一、扩展壳是 `workspaceFolder`——同形⛔ 同义（#145 那族）靠**界面上那句跟着值走**来兜，而⛔ 认识的枚举静默折成默认文案（那会把新加的一档吃掉），本批选**照原文念**。⚠→✅ 那一支 R200 登记的「未验证」**R328 已收**：活闸 `r195` 新 **[20]**——注入将来才有的枚举值（`futureMode9`）照原文念上屏・五句已知文案一句不冒；变异单验＝回落折成「说不清来源」当场红（[14] 照绿＝钉的是那一维）。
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
- **口径①：判据一份主人，执行闸与预演同吃。** `argTypeOk(v, t)` 的新家＝`shared/apiProbe.ts`（扩展壳执行闸改 import，原那份本地 `typeOk` 摘掉）；Rust 镜像＝`gates.rs::arg_type_ok`。射程如实：只判 JSON Schema 的 `type` 那一字（含 `['string','null']` 数组形），⛔ 判范围／枚举／items——**两壳同窄**：预演判得比执行闸宽＝假 ready，执行闸判得比预演宽＝假 blocked，两头都⛔ 接受。（R315／#200 改口径：`properties`／`items` 那一层从此由那颗深判据走，⛔ 判的只剩范围／枚举——见 ⑤-补120）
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
- **口径④：负普查尺＝接线那天的闹钟，⛔ 是常驻禁令。** 新 vitest 格扫 `src/`＋`extension/src/`＋`src-tauri/src/` 三棵树（.ts/.tsx/.rs）的 `project.json` 提及，白名单＝写出点两处（扩展壳 vvProject.ts＋桌面壳 protocol.rs〔W3／R409 起 init_project_at 臂〕）＋「无需初始化」文案（extension.ts／i18n.en.ts），`last-project.json`（桌面 main.rs）显式豁免。阶段二接线＝这格红，红＝同批改 CONFIG_PROTOCOL §B 行／§5 条5／§9.1 三处口径并撤尺——与 gateAnchors 的 dismiss 禁令同一手法（静态抓「悄悄接线忘了改口径」）。
- **仪器账**：vitest extensionHost 档 236→237（+1 负普查尺；协议⑥两格改口＋夹具留老形状兼钉兼容）。⛔ 加新尺（run-all/CMDS）、零 `tests/*.cjs` 改动（台架 77 格不涉）。
- **读数**：收口链那几颗数记在 **CHANGELOG R207** 那节（本档⛔ 复述一遍会过期的数）。



### ⑤-补46 R208（#121）：契约旋钮 `timeoutMs`/`maxConcurrent` 落地真消费点——桥超时分档＋每工具并发帽，`narrowed` 口径同批翻正（2026-10-25）

- **形状**：两颗旋钮折进生效契约后**全仓零消费点**（说明书却教用户写它＝#136 先例「写了而没人管」的第三种脸），而 `mcp/mcp-server.cjs:118-119` 手抄 30000/600000＝#118 第三实例（名册外第二份真源）。#136 原则收口：**契约字段要么有读者、要么从说明书里摘掉**。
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
- **分帧那一拍（本批现读出的真缺陷）**：`shared/lineFraming.ts::frameLines`〔R270 更正：这颗主人原住 `extension/src/mcpBridge.ts`，R270 搬进 `shared/` 让跑 agent 那条（`extension/src/agentRuntime.ts`）也吃同一颗——旧形在那条路上每块各解码一次＝#186〕・`src-tauri/src/mcpserver.rs::take_lines`・`mcp/mcp-server.cjs`（正本＋`extension/mcp/` 镜像由 `pnpm -C extension webview:sync` 同步）一律**按字节攒、到 `0x0a` 才切、只解码完整一行**；那颗 `MAX_LINE` 由 `byteUnits` ④ 钉三处同值、那句拒单逐字同文 ⇒ 判法终于相同。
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
- **证人**：六格新臂——`apiGrants.test.ts` ④ 那一组三格・`extensionHost.test.ts` **闸③臂⑦**（同一进程内就地改档：拒→放行→再拒，两个方向都归下一枪；末记 `sys.describeTool` 的 `gates.granted` 跟着档走）・`gates.rs::grants_fail_open_sentence_is_the_ts_owner_verbatim`・`mcpserver.test.rs::bridge_rereads_the_grants_file_on_every_call`。⚠ 先前那批闸③格子（含桌面 `diskDeny` 那两循环）**每案期望都是"拒"**＝缓存了第一份也照绿（名册 411 恒真那一族），这一族量不到"改档之后放行"那一维——新臂把**下落反过来**才咬得住。臂的编号取现读：①②③④⑤⑤b⑥ 已在册⇒本格 **⑦**（⛔ 抢已占的号）。
- **读数**：vitest **718/718（48 档）**・cargo **114/0**（＋两颗 Rust 新臂，逐臂按名现读到 ok）・`ext:check` rc=0・根 `pnpm build` rc=0・`api:doc` 两跑同 sha（`cf3878d676c74693`＝与 R239 那颗相等⇒本批⛔ 动契约一字）・变异**六臂 BAD=0**（V1 尾巴不共用／V2 重启句回潮／V3 `freshGrants` 退回缓存／V4 预演写死 `granted:true`／C1 桌面常量各写一套／C2 桥把折结果缓在第一发；五档 sha 复称全等）。C2 另红两颗同族档＝同一颗进程缓存漏过去（**同一维度**，⛔ 第二种坏，已就地登记）。
- **新登记 #174**（同族还剩一头）：`.vv/api.json` 那份覆盖在扩展壳仍是 activate 落定（`apiSurface.loadApiContract` 返模块级 `merged`），桌面每次 `gates::effective(root)` 重折⇒改完那份档也是两壳两张脸。本批⛔ 顺手改的理由写在任务里（契约折结果参与闸①②④＋`api:doc` 生成路径，先现读那颗生成器的读取时机）。

### ⑤-补69 R255（#174 的账对齐）：改号要穷举・同一条判据⛔ 留两颗证人・补账要把证人**全列**（2026-10-26）

- **为什么这一刀存在**：本会话 10-25 落 #174 的代码＋四颗证人（qoder 原记 R241）；17 小时里接盘会话把整棵树合束提交（`7364acf`）并补账成 R242／R243——代码在场、号册已翻、而**账面与代码有三处对不上**。本刀零运行期改动，只把账对齐并消掉一份重复证人。
- **口径①：改号＝`git grep` 穷举，⛔ 只数手上记得的那几处**。R242 注账写"代码注释五处同批改号"——那五处真改了，同一批里另有四处没动（`extension.ts`・`toolRegistry.ts`・`mcpserver.rs` 两颗），外加测试两颗标题与 ⑧ 的 describe。⚠ 与名册 941（颗数复称）同族，只是这次漂的是**号**：一条陈述改号，射程由 grep 定义而⛔ 由记忆定义。
- **口径②：一条判据一份证人；并刀⛔ 直接删，先搬独有分支**。`extensionHost` 里 qoder 那颗「R241／#174」与 R243 那颗「#174 行为格」证同一件事（改 `.vv/api.json`→下一枪按新账判）＝以后改一颗忘一颗（483 族）。并法＝留按号册走的那颗，把它独有的两支搬过去：① **整份覆盖档撤掉**（读盘失败那一支，⛔ `{}` 走的是"读到但没内容"）；② 预演的**工具级**维度（`surfaceOpen`：裁光一颗要跟着翻、别颗⛔ 连坐；原那颗只问总闸 `surfaceGlobalOpen`）。
- **口径③：账面写"证人"要现读全部，⛔ 只写本刀新加的那颗**。R242 写"证人＝R243 那一格（欠，见下）"，而合束里 ⑧ 接线锚・文档通道格・cargo 桥格早已在场＝**已收的记成欠的**，下一个人会重做一遍（本次就是这么撞上的）。
- **读数**：vitest **736/736（49 档）**（＝ R254 的 737 减掉并掉那一颗）・cargo **116/0**・`ext:check` rc=0・根 `pnpm build` rc=0・⛔ 动契约一字・⛔ 新台架臂（并刀后由两颗行为格＋⑧ 那组接线锚各自在场背书）。

---

### ⑤-补70 R256（#178 第一件）：在册⛔ 可达・"取不到档"要先把尺量一遍・`Edit` 的转义与行尾会替你把档写坏（2026-10-26）

- **口径①：注册表加一颗工具＝链上每一跳都要同批补臂，颗名要逐颗问**（名册 466"下一跳还执行得到吗"第二次命中，这次栽在**别人**的束上而我方⛔ 有尺）。R250 落 `sys.exec` 补了 `TauriHost::write_tool` 那条臂，`handle_line` 外层 outcome match 的 or-list 没补 ⇒ 桌面（主发货形态）每一枪点头之后落进 `_`＝`HANDLER_ERROR 在册而⛔ 分发臂`。R254 那颗开关格三档全停在审批前后（没档／false＝ALLOW_CLOSED・true＋摇头＝NOT_APPROVED），**唯一会走进分发臂的那一档（true＋点头）从没摆过**＝静默全绿。新尺两面逐颗点名（`DESKTOP_TOOLS` 颗名 ↔ 那段 match ↔ `write_tool`），差集非空即红，切片颗数掉到阈值以下算**尺聋**；行为臂的 needle 用 FakeHost 新增的 `writes` 流水，⛔ 只看回包码（fake 那句自己也用 `NOT_REGISTERED`＝码相而归属不同，411 恒真族的又一副脸）。
- **口径②：拿不到的数＝没有读数，⛔ 是"零"**。新格第一次读审计日档就红在"摇头那一枪⛔ 有账"，真值却是这把尺自己瞎：那颗假内存盘存键只折**盘符**小写、目录名原样留着，而 `TextDecoder.decode(undefined)` 交回空串——我按 `uri.path.toLowerCase()` 造键去 `get`，在带大写字母的真临时目录（`D:/Visual Studio Code/…`）上必然取不到。修法＝**当场现读那颗键**（`[...files.keys()].find(endsWith)`；`extensionHost.test.ts` 里那颗按 `includes('/.vv/audit/')` 找键的格子早有先例，⛔ 抄一份行号当指针）＋另钉一颗"日档整颗在场"的断言，把"尺没找到"与"账上零行"分成两种下落（456／483 族）。
- **口径③：往单行 JSON 串里加句子＝`Edit` 的两颗脾气要认**（本批连踩两次）。参数里的 `\uXXXX` 会被解成真字符（拿它当锚点⇒匹配不到），而我敲的回车会**照原样**写进文件（JSON 字符串里出现裸换行＝整颗档坏掉，`JSON.parse` 当场抓住）。安全写法＝锚点挑纯 ASCII 片段、换行一律写成字面串 `\n`，改完立刻 `JSON.parse` 验一遍再走下一步。
- **口径④（成对夹具的第三份实现）**：那张表的期望串由**文档规则**手打，另用一颗⛔ import 任何一壳的小尺按规则重算六案（diff=0）——两份实现相等⛔ 等于规则对，三份相等才谈得上"这案不是抄渲染器抄出来的"（411／808 族；本批最后一案用 emoji 卡住"60＝码点而⛔ UTF-16 单位"）。
- **读数**：见 CHANGELOG R256（vitest 743／cargo 121／`api:doc` 两跑・`--numstat` 2/2・定点变异两臂各红在该红的那两颗，⛔ 跑全套台架）。

---

### ⑤-补71 R257（深度检查 API 层·名册可达性收口）：加证人前先现读有没有主人・偶发红要留案而⛔ 归责成"没发生"・面×壳的账要一次问全（2026-10-26）

- **口径①：新格落盘前先 `grep` 老主人**（本批自己差点造出第二份同维证人）。我先写的版本问「契约 `mcp` 面 ⇔ 扩展壳注册表」＋反向「注册表 ⇔ 契约」；写完才看见同档那颗 `孤儿双查·按族` 早已 `for (id of regIds) expect(contract.tools[id])`（反向）＋按 `sys.` 等六族比 `rg == ct`（正向）。**对照臂一次就验明**：MUT-C 摘掉 `registerShellTools()` 时两格同时红 ⇒ 我的第一版＝重复证人，撤。留下老格⛔ 覆盖的那一维＝**按 `surfaces` 问**（老格是手抄的六族名单，`host.`／`project.` 两族⛔ 在列，而 `host.*` 正是画布与 agent 都在打的那一族）。与名册 950「补账写证人要现读全部」同族，只是这次是**别给自己**写重复证人。
- **口径②：面×壳的账要一次问全，⛔ 攒着问**。这轮把"每一张名册的每一面有没有**颗名级**双向对账"问成一张表（四条线，各有主人）：`rpc`＝`tauriMirror` ①＋`rosterCounts` ②＋`vscodeShell`；`mcp`＝`registry_authorization_matches_the_contract`＋R256 的 `every_registry_tool_has_a_dispatch_arm`＋本批这颗；`doc`＝名册尺⑮＋漂移闸⑥；注册表⇄契约＝`孤儿双查·按族`。表一画，缺口只剩一处看得见：端点 **`cli`** 面——现读＝契约 7 颗工具声明 `surfaces` 含 `cli`（全 `sys.*` 诊断族）・`surfacesGlobal.cli` 默认 `false`・两壳⛔ 一处把 caller 的 `surface` 折成 `cli`（grep 空手）⇒ 声明得出／开关翻得动／⛔ 入口走得进去，而 §9 那张调用方表把「Headless CLI/脚本」列成一行活的类别＝用户照文档做一次没有效果的配置动作（#150 那族另一副脸），登记为观察项⛔ 顺手改（那颗要动的是词表与闸的语义，⛔ 是加一把尺）。
- **口径③：偶发红要留案**。插入新格后的**首跑**红过一次，而那次命令的过滤串没带出失败类名⇒ 消息丢失；此后 18 次连跑全绿（5＋3＋10，逐跑 rc=0）。归责⛔ 成"没发生"，也⛔ 顺手写成"时序 race"——现读 `activate()` 首段三颗 `register*Tools()` 全在同步前缀，race 的解释站不住 ⇒ 结论＝**未判定观察**，办法＝新格的失败消息自带差集颗名（下次再红能当场读到），红第二次才谈归责。与 456／458 那句「量外部状态的尺⛔ 有'读不到'分支＝要把没抓到的那格当一列读数收回来」同味，只是这次读不到的正是我自己那一次的输出。
- **读数**：vitest **744/744（50 档）**・cargo **121/121**（⛔ 动运行期码）・`ext:check` rc=0・`extension/src/extension.ts` `--numstat`＝1/1（MUT-C 那行已按原文逐字还原）。

---

### ⑤-补72 R258（#133 结案）：人写的名单要有**颗名级**差集尺・臂要逐臂造变异（"颗数仍等"那一颗才算隔离）・配尺必翻出 stale-open（2026-10-26）

- **口径①：凡"人写的名单"都要有一颗名级差集尺**（#133 的处方，本轮才落地）。队列／看板／交接清单这一族一直是**写**出来的而⛔ **数**过的：R200 那次它漏了两颗开放项（#120・§4#2 下半颗），本轮它自己配了尺之后第一次运行就抓到三颗 stale-open。落法＝正本一份（`tests/_openItems.json`：`{id,state,title,owner,closedIn?}`）＋读者一把（`tests/unit/openItems.test.ts` 四格），判据按**颗名差集**正反各一遍＋两颗 guard（名册⛔ 空转／队列行要在最后一节内＋两处颗数相等）。**加一颗开放项＝两处都要落，只改一处必红**——这才是"队列当全集"能被证伪的形状。
- **口径②：臂要逐臂造变异，颗数相等那一颗才算隔离**（名册 745"臂定义了⛔ 等于臂跑过了"的又一次兑现）。MUT-D 只把队列里一颗换成已闭号＋多加一颗幽灵号 ⇒ 三格同时红，看不出"回潮"那条断言是不是真在跑（它可能只是被 ④ 的颗数差替着响）。MUT-E 于是专门造了**颗数仍等**的形状（把 `#180` 换成已闭的 `#133`）⇒ ② 红在"没进队列：#180"、③ 红在"回潮：#133"、**④ 绿**——这才算把"回潮"那一臂单独量到。推论：变异臂要按"哪一格该红、哪几格该绿"设计，⛔ 只数红了几格。
- **口径③：配尺翻出的 stale-open，翻牌要带文档原句**⛔ 凭记忆。#153 带「现读 40 颗三桶定性结案」、#146 带「D1＝§8AS・D2＝#156」、#136 带「R208 收一半＋本批升格常驻尺 `contractReaders`」＋改口径那一支随 #121（R226 按码复核）同判。⚠ 反面＝"看着像结了"⛔ 动它：#161 那次现读发现 `#167` 那把只管"现读 N 颗"计数句、管不到"假安全陈述"的真伪 ⇒ **仍开**，留在名册里排队。
- **口径④：⛔ 拿 tracker 或任务表当在册全集**。现读＝GitHub `AH23333/verilog-visualizer` 的 issues 两态都 0 颗 ⇒ 本仓 `#NNN` 是本地账本号；正本＝这份名册＋那把尺，任务表只是它的投影（漂过一次的证据：三颗文档早已结的，任务表还亮着）。
- **读数**：vitest **748/748（51 档）**・cargo 沿用 121/121（⛔ 动 Rust／契约）・`ext:check` rc=0・~~CHANGELOG 标题现读 134 颗（本批＋1）~~ ⚠ **R259 现读更正＝那句是二手账**：R258 落笔时真值 **137**（R255／R256／R257 三颗标题各＋1，那颗 134 是从更早一批的读数抄来的），R259 现读 **138**。⇒ 同一族第 N 次现形：**"现读"两个字要跟着真跑那把尺**，颗数抄不得（#167 那条纪律；`selfClaims` 尺的射程⛔ 覆盖 GATE_LAYERS 的读数行＝历史文档豁免，本颗靠手工抓回，正说明豁免落点要逐颗问）。

### ⑤-补73 R259（#133 的续刀）：手工名册的每一列要问"抄自哪颗正本"・结案宣告只吃结构形状那一条（2026-10-26）

- **口径①：一本手工名册里**每一列**都要有它自己的正本**。`tests/_openItems.json` 的 `state` 是从本地任务表抄来的，于是它**继承了任务表的过期方式**——R258 翻的三颗（#153／#146／#136）是"文档结了、任务表没翻"，本批这三颗（#172／#129／#108）是"任务表翻了（会话里标 completed）、抄出来的名册没翻"。同一颗病两张脸 ⇒ 修法⛔ 是"更勤快地抄"，而是**给那一列找一颗独立正本做双源对账**：结案宣告的正本＝`docs/CHANGELOG.md` 的批次标题行（形状 `^## … — R\d+（#N …结案…）`，号与批同格）。新维度⑤一落地就抓到三颗，且这三颗**只有**双源看得见（①～④ 全绿）。
- **口径②："结案"这类词⛔ 能在散文里当判据——同一颗词有两种相反下落**。现读第 889／1006 行那句「仍欠（#108 改**半颗**，⛔ 整颗结案）」讲的是**没结**；按"这一节里有没有『结案』"扫正文的尺会把它读成结过。⇒ 判据挂在**结构**上（标题行）而⛔ 挂在词上，这是"文案即判据"那族（#153）在文档腿上的同一刀。
- **口径③：新维度的非聋证明＝拿"改之前的数据"跑一次**，⛔ 拿"改完之后全绿"当"它会红"的证据（名册 411 恒真族的又一副脸）。本批顺序＝先写⑤⑥ → 用**旧名册**跑 → ⑤ 红在 `#108（R248）#129（R247）#172（R245）` 三颗而 ⑥ 全绿 → 才翻牌转绿。另配两臂隔离：**MUT-F** 把 #172 的 `state` 改回 `open` ⇒ 只红 ⑤（②③④ 全绿：那颗号仍排在队列里、两处颗数照等——**只有新维度看得见**）；**MUT-G** 把 `closedIn` 写成 `R999` ⇒ 只红 ⑥。
- **口径④：更正 ⑤-补72 口径④ 的半句**——那里写"任务表只是名册的投影（漂过一次的证据＝三颗文档结了任务表还亮着）"。本批现读：**方向是反的**，`state` 由任务表**抄进**名册，所以任务表⛔ 是投影而是**第二个写者**，两处各自漂。两种解法各有代价：把任务表变成只读生成物（本仓⛔ 工具链，且它住在会话档、仓库读不到）或**双源对账**（本批选的这条）。附带把队列行的新纪律落字：**已结的号⛔ 再写进队列行**——③ 要求该行每颗 #号都"在册且仍开放"，"顺手在同一条里叙述『#172 已结』"会被读成回潮；结案叙述住正文 bullets（⛔ 为迁就写法放宽尺）。
- **读数**：见 CHANGELOG R259（颗数一律由尺现算・#181 新立＝"名册的全集从哪来"⛔ 有主人那一族）。

### ⑤-补74 R260（#92 结案）：门面里"请用户自己动文件"那一族第三颗・仪器要走被探者同一颗 API・`|| echo` 会把失败洗成成功（2026-10-26）

- **口径①："要用户改仓库里的文件"算缺陷，这条在本仓已累计第三颗**（`updateConfig`＝#155・"请重启窗口"那句＝#116 余下半・基座路径写死＝#92）。共同修法一个形状：**给一颗可设的东西＋默认臂逐字不动**。⚠ 顺序很关键——先保住"这台机器上他每天那条命令一字不变"（那条"⛔ 扰正常使用"排在优雅之前），再谈配置法。
- **口径②：量外部进程怎么被折引号，仪器自己必须走被探者那颗 API**。第一版探针用 `spawnSync('cmd.exe',['/d','/s','/c',script])`，把覆盖臂读成**坏**（rc=1・报错里带 `\"`）——那是 node 给 argv 加的 MSVC 式折法；npm/pnpm 起脚本用 `windowsVerbatimArguments`，两者⛔ 同源。把同一臂写进一颗临时 `package.json` 的 scripts、再 `cmd /c pnpm run <key>` 走一遍 ⇒ **四档全对、结论翻转**（覆盖臂带空格也 rc=0）。⇒ 起手先问一句：**这一跑用的是谁的引号**（名册 724「环境探针要走被探者同一颗 API」在 Windows 命令行上的第五次兑现）。
- **口径③："失败时多说一句贴心话"⛔ 等于可以做——`|| echo` 那一形会把退出码洗掉**。现读：接在 `if …(A) else (B)` 行尾时 `||` 只绑 **B 臂**（变量指错那一档⛔ 响提示）；把整块括起来 `(…)|| echo 提示` 之后，**默认臂档不在**（新克隆那一档）的 **rc 从 1 变 0**＝"命令成功"而什么都没起＝比"没说清"更坏的一档。⇒ 已把 `) ||` 钉成新尺的禁字（`devEntry` ①），让下一个想加贴心话的人当场撞红。
- **口径④：中文别塞进 `.bat` 的 `echo`**——同一次跑量到输出在这条控制台上是 GBK 乱码；门面话的正本在文档与前端 `t()`，⛔ 第三条说话的路。
- **残留欠项（如实记，别读成"已办净"）**：变量指错时用户只看见 cmd 那句「系统找不到指定的路径。」＋pnpm 的 `ELIFECYCLE`，**没到"点名是哪颗变量、期望什么形状"那一档**——要补那句就得自写启动器（撞那颗逐字令），留给"要不要解禁启动器"那一次裁决。
- **读数**：见 CHANGELOG R260（`devEntry` 4/4・文档腿六档 32/32・vitest 全量 **754/754（52 档）**・三颗 build rc=0・⛔ 动 Rust／契约）。真机两格归他：默认臂起一次・设了那颗变量再起一次。

### ⑤-补75 R261（#180 结案）："声明得出＋闸认得"⛔ 等于"进得去"——可达性要问第三颗：有没有生产者（2026-10-26）

- **口径①：面×壳的账问到底＝三环，不是两环**。`cli` 这颗面：契约**声明**得出（7 颗 `sys.*`）、闸②**认得**这颗名（词表在册）、`sys.describeTool` 还答得出"按 cli 线判"——三环里前环全绿，第三环**⛔ 生产者**（两壳⛔ 任何把调用方折成 `cli` 的字面量）＝一道门都⛔ 开。文档把这种面与三面并排写成"活的类别"，读者就做一次**没有效果**的配置动作（#150 族另一副脸）。⇒ 判据形状＝**「有没有生产者」与「那一行标没标尚未接线」必须同文**，单向尺（只查"没接线却被说成活的"）会漏掉反向那头：通了的路被标成没通，下一批就没人敢信这张表。
- **口径②：尺要问默认值，就问正本那颗——⛔ 问词表**。第一次落笔去 `defaultsSchema.properties.surfacesGlobal.properties.cli.default` 拿默认值，那颗 schema 只声明**词表**、⛔ 带 `default` ⇒ 拿到 `undefined`，断言会把它读成"默认值掉了"＝**我造的尺自己发的假红**（名册 864 那族"拦我的常是现成那颗尺"的反面版）。换 `vv-api.defaults.json` 的 `surfacesGlobal.cli` 后绿。⇒ 写断言前先问：**这颗数住在哪颗档**，别问最近的那颗。
- **口径③：新写的注释里⛔ 手打颗数**——本批在测试注释里写了「声明得出（7 颗）」，被 `selfClaims` ③ 当场抓红（那颗数本就由同一把尺现算）。原则照 #167：**要么挂主人由尺现算、要么摘掉数字**。⚠ 同一批里尺抓了我两次（一次假红＝问错档、一次真红＝抄了数），两次都⛔ 靠"我记得"挡。
- **口径④：过期陈述有两种脸，"说欠而实已办"也是假安全陈述**。`webviewAssets.ts` 那句「那颗"点名上屏"仍欠（#158 下半）」早已随 R236／R245 兑现（面板 `set-lang-ignored`・`writeRoster` 钉着），而名册里那颗 #158 的标题是**抄这句注释**来的＝二手账换了一条路传下来。改口时要把**真身**写清：仍开的是另一维——扩展壳 `getConfig` 只遍历上屏那批键喂折叠、⛔ 读整份 `settings.json` ⇒ `why:'unknown'`（拼错／名单外）那一档在扩展壳**永不响**，桌面答得出＝两壳两张脸。⇒ 名册的 `title`/`owner` 只许来自**现读的代码形状**，⛔ 来自注释（R259 那句"按登记原句判"在这里同样成立）。
- **读数**：见 CHANGELOG R261（颗数一律由尺现算・⛔ 动运行期码／契约／Rust）。

### ⑤-补76 R262（#158 半收）：把只有一颗实现的规矩复刻出第二颗＝给老那半颗配证人・注释里的 `*/` 会关掉整块文档注释・负普查按落点而⛔ 按形状（2026-10-26）

- **口径①：同一族规矩只有一颗实现时，那颗实现⛔ 被对过**。本批把桌面那颗 `strip_jsonc` 复刻成 TS 的 `stripJsonc` 并逐案比对，**三处旧缺陷当场露脸**：摘尾逗号时连换行一起 trim（报错行号漂一格——正是那颗函数自己注释要防的事）、顶层非对象时两壳两张脸（Rust `as_object()` 当没档、JS 照数 `Object.keys('x')` 的字符下标）、整份是注释被报成"读不成"（替用户编的坏消息）。⇒ 与 ⑤-补73 口径③ 同一刀的另一副脸：**非聋证明⛔ 靠"改完之后全绿"**，而是"拿旧数据／旧实现跑新尺"——这里连旧数据都⛔ 用，只把老实现照着一个新写者的理解重讲一遍就红了。
- **口径②：注释里嵌 `` `*/` `` ＝把整块文档注释提前关掉**。写「`/*/` 那一臂就是这样漂的」进 `shared/jsonc.ts` 的 JSDoc，esbuild 当场报 `Expected ";" but found "\"url\""`——`*/` 那两颗字符**就是**块注释的结束符，报错位置却指在下一行（因为编译器认为那里开始是代码）。⇒ 措辞换成文字（"起始两颗斜杠夹一颗星号"），⛔ 靠记得检查；这是"注释里嵌 ASCII 形状炸语法"那族（名册 435／486）在 TS 文档注释上的第二次兑现。
- **口径③：反件要按**那一维**造，并且那一维得有断言**。第一版把"逐行删注释再 `join('\n')`"当成"吃换行"的反件——它⛔ 吃（join 把换行补回来了），期望当场红（名册 913／914：自己坏被重跑）。真正的反件是 `replace(/\/\*[\s\S]*?\*\//g,'')`（吃掉注释**内部**那颗换行）。本格把两件事钉在一起：`JSON.parse(旧修法产物)` **等于** `JSON.parse(正本)`（值完全一样）而 `line N` ⛔ 一样——⇒ 这一族只有"换行颗数不变量"那把尺看得见，"值对不对"的尺永远⛔ 响。
- **口径④：负普查⛔ 按形状发禁令，要按落点问**。第一版禁"生产域不许出现剥注释的正则"，当场抓到 `shared/verilogParse*.ts`——那两颗剥的是 **Verilog 正文**的注释，另一件事。改问法＝「这颗主人在生产域只许有一颗定义」＋「真去读那份档原文的落点都⛔ 绕开它」（并给后者配一颗"落点数 > 0"的反聋断言：⛔ 有人读＝整格恒真，同 ⑤-补75 口径① 那族）。
- **口径⑤：放宽一条判据之前，先现读哪颗尺钉着它的边界**。把「归这张表管」从"首段是域名"放宽到"带 `verilogViz.` 前缀／住在那颗容器里"之前，先量的事：`extension/package.json` 的说明书里**没进折叠表的键只有 `language` 一颗**（`hostConfig.test.ts` ② 那一格早就钉着）——namespace 是封闭的，所以放宽⛔ 会把任何合法键判成错字；再把写面名册（`VV_WRITE_ONLY`）并进"认得"那颗集合，`language` 免检。⚠ 顺序反了就危险：先放宽、再补边界尺，中间那一批假红会逼人去"放宽尺"（名册 864 那一族的反面）。
- **读数**：见 CHANGELOG R262 那节末段——vitest 全量 **798/798（53 档）**（新尺 `jsonc.test.ts` 32 格）・cargo **124/124**（本批动 Rust ⇒ 必跑）・三颗 build/typecheck rc=0・CHANGELOG 标题 141／GATE_LAYERS `###` 77／在册开放项 8 颗（#158 ⛔ 结＝改口径成余下半）。⚠ 台架照令⛔ 跑，非聋证明＝新尺自带的两族旧修法反件＋那颗换行不变量（它对桌面旧实现当场红＝本批三处旧缺陷的来源）。本批两次红都⛔ 是我自查的：一次 esbuild 语法（注释里嵌了注释结束符），一次 `selfClaims` ③ 抓我手打颗数。

### ⑤-补77 R263（#158 那一维补完・新立 #182）：收紧一条判据要沿同一条轴走完・形状猜归属的缝只在两头的**合取**上露脸・`Edit` 吞标题第十三犯仍靠那颗自指数抓回（2026-10-26）

- **口径①：上一批留下的"先登记再补"如果指明了方向，下一批就沿那条轴走完**。R262 把"归这张表管"从"首段是域名"放宽到"带前缀／住在容器里"，注释里同时写着「⚠ 域名容器**再往里**那一层两壳都还⛔ 点名（在册＝#158 余下半）」＝方向与边界都在纸上。本批走完那一层（报出来的相对名**带域名**＝面板上看到的那颗名，⛔ 是裸字段名），并顺着它挖出更深的一格（＝#182）。⇒ 形状值得记：**修一颗缝会露出另一颗缝**，而先有尺把缝量成一行字（注释里那句"declared 的窄"）才有下一刀的方向——⛔ 只登记"还欠一点"而不写欠在哪一维（那种登记本批就无从下手）。
- **口径②：同一条规则服务两种相反的调用方时，缝只在**合取**上成立——单看每一头都"对"**。扩展壳 `getConfig` 交的是**已剥到 `verilogViz`** 的点分相对名（`sandbox.gridSise` 归我们，判它 unknown 正当）；桌面 `get_config` 交的是**整份** `settings.json`（那颗档里顶层 `sandbox.*` 按编辑器的平名规矩属于**另一个 namespace**，判它 unknown＝误指控）。⇒ 而成对夹具**量不到这一格**：它比的是"两壳交回同一颗值"，两壳一起错也算对。原则：**归属／权限／射程那一类判据⛔ 能从键名形状反推，要让调用方把层声明进来**（同族＝R236「写进去的位置＝读得到的位置」・R262「免检集合由名册算」）。登记＝#182。
- **口径③：递归要配"只到这里"的形状证据，否则屏幕上那个数会成"一颗键两个名字"**。本批只钻域名容器这一层：钻进**已声明那颗叶子的值**里（`sandbox.gridSize` 写成 `{…}`）交回的是 `why:'type'`，若递归再报一颗 `unknown`＝同一颗键两个名字，面板那句「有 N 颗没认」就把一颗坏报成两颗。正件＝夹具里"叶子值坏＝只报 type 而⛔ 再报 unknown"那案＋"容器写成数组＝⛔ 钻"那案（Rust `as_object()` 取不到 ↔ TS 挡 `Array.isArray`＝两壳同形）。
- **口径④：`Edit` 吞标题第十三犯，还是那颗自指标题数抓回来的**。插 R263 这节时 `old_string` 停在 R262 的**标题行**上＝标题被吃掉而正文照留（读者会拿上一批的读数当本批的）。发现方式＝改完立刻数 `^## `：应为 142 而量到 **141**。⇒ 老规矩再钉一次：**动活档就当场数那颗自指的标题颗数**（名册 938～941 那一族第十三次兑现），⛔ 靠"我记得我写了标题"。
- **读数**：见 CHANGELOG R263 末段——CHANGELOG 标题／GATE_LAYERS `###`／在册开放项三颗数都由收口那一跑现读后落（名册 963）。

### ⑤-补78 R264（#182 撤下）：登记"待办"的那一句也是**陈述**，要过同一道现读——本批被否掉的是我自己上一批写的判词（2026-10-26）

- **口径①：假安全陈述有两种脸，"说欠而实已办"之外还有"说坏而实为**有意的取舍**"**。R263 收尾我登记 #182：「折叠主人靠键名形状猜归属，顶层裸 `sandbox.x` 可能是别人的 section＝误指控」。动手前按老规矩现读产那句话的守卫，两处证据直接否掉：`foldVVSettings` 候选表首位 `table[s.key]` 本来就**读**那一形（#154 有意放宽的四种在场形状之一），而 `get_config_reads_every_shape_an_editor_writes` 第四臂把 `{"sandbox.gridSize":32}` 写到盘上断言交回 32。⇒ 读得到就得点得名，两问同一颗口径；拆开收紧反而造新缝（用户照面板 `<code>sandbox.gridSize</code>` 抄进档里、打歪了我们不说＝#154 那一族回来）。
- **口径②：名册的 `title`/`owner` 与代码注释、门面文案同一种东西＝**陈述**，一律要现读**。同一条尺（⑤-补75 口径④"过期陈述两种脸"）判的是"写下来的那句有没有当下证据"；本批第一次以**我上一批刚写的登记**为对象，量出它⛔ 有证据。⇒ 落字顺序＝先跑那颗守卫（grep／读函数首行／跑现成的证人），后写"欠什么"；写"可能是别人的"这种**猜测句**尤其要现读，它读起来像事实而验证成本是一行 grep。
- **口径③：撤下⛔ 静默删行**。名册那颗留 `state:"closed"` ＋ `closedIn:"R264（按码复核：前提被现读否掉＝撤下）"`，`title` 里把**原判词与否掉它的证据一起留着**（同 #121／#130／#94 那批"按码复核"的写法）——后人问"这颗去哪了"，档上有一句真话而⛔ 一次删除。
- **口径④：零改动的收口也要报"哪几把尺没跑"**。本批⛔ 动运行期码／⛔ 动契约／⛔ 动 Rust ⇒ cargo、两颗 build、`api:doc` 都⛔ 在射程；跑的只有名册↔队列那颗差集尺与文档腿六档（改了 CHANGELOG／GATE_LAYERS／PRODUCT_FORM 的正文，`gateNaming` 与 `openItems` 在射程内）。
- **读数**：见 CHANGELOG R264 末段。

### ⑤-补79 R265（#161 收一维・新立 #183）：把"看起来⛔ 可机检"那一族切开——**指针在场**拿得到结构判据，「句子讲的事真不真」拿⛔ 到（2026-10-26）

- **口径①：一整族⛔ 尺的欠账，先问"哪一维取得到结构判据"**。#161 登记的是「假安全陈述⛔ 尺」；本批没去造"判断句子真伪"那种⛔ 存在的尺，而是切出**指针在场**那一维：句子写「主人住在 某档」，那颗档在不在仓库里＝纯结构问题。落＝`tests/unit/docPointers.test.ts` 七格＋名册 `shared/docPointers.json`。⛔ 管到的（行号那一族・同名多颗指认）当场立新册 #183，⛔ 让"加了一把尺"读成"这一族收了"。
- **口径②：候选语法按"被治形状"收窄，⛔ 按"看起来像名字"**。第一版把任何带点的反引号串都当指针 ⇒ 数出 92 颗"悬空"，逐条看全是 `read_to_string`／`from_utf8_lossy`／`unwrap_or_else` 这类**别人的 API 名**＋历史闸门名。收窄到「末段带仓库已知后缀」才得到真射程。**颗数从 92 掉到 16 的那一跳⛔ 是产品变好，是尺终于只问它问得起的那件事**（名册 864 那颗"拦我的常是现成尺"的镜像：这次拦我的是我自己的第一版候选语法）。
- **口径③：新尺的报错路径自己⛔ 被走过一遍，它就带着语法错交绿**。我把 vitest 的 `expect(actual, message)` 参数序写反成 `expect('说明句', 值)`，`.toEqual([])` 那几格于是**恒红**——当批就撞上（幸运）。同族更狠的一面是恒绿：名册 411／412 那一族问的正是"什么输入会让它响"，⇒ 每颗新尺自配**反件**格，且反件要红在"判据反了"那一处。
- **口径④：反件与正件的串⛔ 许住进被治语料**（同族第三副脸）。tier④「代码字面串替运行时档名作保」原本查 `basename`，于是**我自己反件里那颗假档名**被我自己在同一颗档里写的字面串作了保 ⇒ ⑥ 那格红在"反件⛔ 红"。修法＝该 tier 只认**裸档名与点开头相对名**，且本文件的反件串一律由 `String.fromCharCode(96)` 拼出，源文里⛔ 出现「反引号＋ASCII 档名」那颗形状。
- **口径⑤：覆盖盲区⛔ 等于"某档归零"——它只是看错了地方**。② 那格防的是"抽取静默停止匹配"（某档颗数归零即红），但 tier② 一开始⛔ 替唯一同名档作保符号那一维 ⇒ 带符号的指针**照数在场、符号⛔ 核**，颗数一颗没少而绝大多数符号指针在尺外空转。⇒ "② 那格绿"⛔ 等于"④ 那格测到了"，新尺落地当批要把**每一格的被测面**单独问一次（这一格靠 ④ 的正件＋tier 改写补上）。
- **读数**：见 CHANGELOG R265 末段。

### ⑤-补80 R266（#183 前半落地）：一族"⛔ 管"的欠账里常有一颗纯结构的那半维——把半维落成尺，另半维留名册，⛔ 让整族一起躺着（2026-10-26）

- **口径①：登记为"⛔ 吃"的那一族，要逐颗问"这一族里有没有哪半维已经拿得到判据"**。上一批的 `_射程` 写「⛔ 吃 `档名:行号` 那一族」，理由是"库外档名⛔ 会认"；但那一族里"解析得到的那颗档、行号却超档尾"这半维是纯结构问题（本仓 R240 真栽过一次＝§9.1 那颗 BOM 行号指针漂了⇒换符号名）。⇒ 半维落成 `docPointers` ⑧⑨（生产零越界＋正反对），另半维（解析⛔ 到的 41 颗该按哪一族认）照旧写在 #183 的 `owner` 里。**"这一族欠一把尺"⛔ 等于"这一族一颗格也落不了"**——名册 991（登记要写清欠在哪一维）的后续：写了维度之后，还要逐维问"今天能不能咬"。
- **口径②：行尾三族那颗尺⛔ 抽样**（名册 407／455 那一族第三次兑现）：数一颗档的行数用 `split(/\r\n|\r|\n/)`——同一份档按"只认 `\n`"读会把孤 CR 那族吞进行内，行数与读者看到的⛔ 同。⇒ "那颗档共 N 行"那颗读数⛔ 由任何一种读法随手算，要指名口径。
- **口径③：⑧ 那颗"⛔ 空跑"守卫的形状值得抄**：判"零越界"之前先断言**解析到真身的那批颗数 > 50**——否则一条静默失效的解析会让"越界 0 颗"变成一句假话（名册 485「数东西的尺要配 >0 断言」＋996「某档没归零⛔ 等于那一格测到了」）。正件＝指到最后一行；反件＝越界一颗・红名点名那颗行号・解析⛔ 到的那颗交回 `unresolved` 而⛔ 被折成"没问题"。
- **读数**：见 CHANGELOG R266 末段。

### ⑤-补81 R267（#184 新立）：反向证明⛔ 只证"证人⛔ 恒绿"，它那次还否掉了我写的**成因句**——"旧形也静默"其实是"旧形误诊"（2026-10-26）

- **口径①：叙述"旧代码为什么坏"＝一颗待证的陈述，要拿旧形状真跑一次**。本批修发进包里那颗桥的 `catch { continue; }`（⛔ 可解析的一行被静默丢，客户端等自己的 id 等到超时），我在补丁注释里顺手写"畸形 Request 那颗旧形也静默"。反向证明的做法是把正本复制成 `.tmpbuild/bridge-old-shape.cjs`、只还原那一段、喂同一串三行 ⇒ 量到 **2 颗回包**，那颗 `{"id":12}` 拿到的是 `-32601「方法不支持：undefined」`——**⛔ 静默，是误诊**（agent 会去改方法名，而该改的是信封）。⇒ 注释改口，并把这个读数写进 `docs/MCP_CONNECT.md` 那颗协议条目。名册 1003；与 993（登记的待办要现读）同一条轴的姊妹句。
- **口径②：多入口"同文"的收口＝一张表，而⛔ 三处散着的格**。三颗入口对同一类非法输入各有下落：`extension/src/mcpBridge.ts::handleMcpLine` 与桌面 `src-tauri/src/mcpserver.rs::handle_line` 用字符串码 `BAD_REQUEST`＋`hint`（后者证人 `handle_line_refuses_without_lying` 真喂 `"not json"`），而桥对 MCP 客户端说的是 JSON-RPC 数值码（-32700／-32600／-32601）。分层⛔ 混是成立的，但"哪一层用哪副词表・每类输入在哪颗入口有下落"目前靠三处各自的红名维持 ⇒ **新立 #184**＝一颗（层 × 非法输入类 → 期望回包）的名册，三颗消费者各吃同一张表（照 `shared/*Fixtures.json` 那族成对判）。
- **口径③：⛔ 合法输入那一族的证人要"真起进程真走管道"**。`vitest 直调⛔ 进桥的 stdio`（R227 那句"桥本体在真宿主进程里跑"）本批照它的解法复用：spawn 正本、写三行、按行读回包——坏行都在管子内回答，⛔ 摆假宿主也⛔ 碰命名管（省掉 8 秒的是那颗通知格自己声明"该回几颗"：`feed(lines, want)`，⛔ 让"⛔ 回包"这一维靠超时到点来"证明"）。反向臂另跑一次旧形状，⛔ 动工作树（名册 490/492 有界等满那条照用）。
- **读数**：见 CHANGELOG R267 末段。

### ⑤-补82 R268（#184 结案）：多入口「同文」的收口要一张表吃三颗消费者，而那张表**证得到**的只有「都有下落」——把「同一句话」写成绿灯＝尺替我撒谎（2026-10-26）

- **口径①：一张名册的射程＝它比的那颗维度，⛔ 超出半步**。`shared/agentEntryFailures.json` 把「同一类非法输入在三颗 agent 入口各有下落」落成正本（层 × 类 → 期望回包），三颗消费者各吃同一张表（`extension/src/mcpBridge.ts::handleMcpLine`・桌面 `src-tauri/src/mcpserver.rs::handle_line`・发进包里的 `mcp/mcp-server.cjs`）。首跑就抓到两处两壳不同文（桌面缺 `tool` 那一支⛔ 带 `hint`；扩展壳把调用方 `id` 折成 `null` 且收下 `tool: ""`）——这正是把散格并表的价值。**但**「回包＋账」vs「只回包」那一维它量不到：壳那一支没 `traceId`、也⛔ 上账，桌面有。这一维若也写成"通过"＝名册在替实现撒谎；处置＝**由表点名的维度才断言，其余维度写进 `_note` 并留成另一刀**。
- **口径②：成对判据只证「比的那一维」，两壳一致⛔ 等于两壳正确**（名册 990 的同一课在报错面重演）。两壳对同一颗非法输入交回同一个 `code` 只是必要条件；`hint` 有没有、`id` 还不还、上不上账是三颗不同的维度，每颗都要单独点名，否则并表这一步会把"三处散着的错"洗成"一处齐的错"。
- **口径③：尺自己也要过「下一拍还读得到吗」**（名册 466 那一族落到测试档头上）。R267 那颗 stdio 格在回包到齐那一拍就读 stderr，人读那条「丢弃一行」还在管道里飞⇒快机器绿・慢机器红，本批换个执行环境当场红一次。改＝有界等满那颗标志串（同一颗 fd 的写按序到，等到标志串＝等到了它之前写的一切），⛔ 靠"这次恰好绿"当确定性。台架的红名谓词同一拍也聋过一次：vitest 的红行带 ANSI 前缀，`^\s*[×✕]` 永不命中⇒判据＝「退出码≠0 **且** 红名非空」，两者缺一律如实报「RED无红名」。
- **读数**：见 CHANGELOG R268 末段。

### ⑤-补83 R269（#185 结案）：同一颗档里的两副口径——修好了**出站**分帧不等于**入站**也修好了；一条"每块各解码一次"的谓词把另一半抓出来（2026-10-26）

- **口径①：修一族要逐"方向"问，⛔ 按文件名问**。R238／#170 把「每来一块就解码一次」在两壳与那颗桥的 `callPipe`（桥→壳那一跳）扫净了，但同一颗 `mcp/mcp-server.cjs` 里**客户端→桥**那一跳用的是另一种写法（`process.stdin.setEncoding('utf8')` ＋字符串累加）＝语义完全相同、字形完全不同，普查谓词认不出⇒一路活到今天。⇒ 问法：**这条规矩在同一条链上有几个方向／几个入口？每个方向各被哪把谓词咬着？** 只按"那颗档改过没有"收口＝把"改过一处"当"改过全部"。
- **口径②：一行有帽这件事，⛔ 靠"看起来是 JSON 就没事"**。旧形对没换行的巨物无上限 `stdinBuf += chunk`＝那颗**发进包里的子进程**内存一路涨；而越帽的整行既⛔ 回包也⛔ 上账＝R267 那颗「点了没反应」的又一副脸。落＝`takeInbound(state, chunk)` 交回 `{lines, overs, stalled}`：整行越帽＝回 `-32600「单行超 …B 帽」`・没换行攒越两倍帽＝清缓冲＋回一句（下一行重新起头＝连接活得下来）。三处那颗 `MAX_LINE` 从此由 `byteUnits` ④ 同值同文案钉着（两壳＋桥）。
- **口径③：口径要先定再落，而定的那一句要留在账上**。#185 登记时写的待决口径是「桥能不能吃一颗共享的量长（造一份 `.cjs` 小主人／还是把帽挪到字节缓冲累计那一维）」。选后者＝**攒 Buffer 到 0x0a 才解码**，于是量长由 `Buffer.prototype.byteLength` 当场说得出，全仓⛔ 多一颗主人（多一份主人＝多一处漂移），普查尺恒绿。⚠ 那颗数没进 `shared/agentEntryFailures.json`＝**尺寸**那一族而⛔ 形状那一族，且 1MB 字面量会让 `include_str!` 那份 Rust 二进制跟着涨——理由写在名册 `owner` 里，⛔ 让下一位以为是漏了（名册 993／1014 同一课的两半：登记要写"为什么⛔ 做"）。
- **口径④：夹具的资格由"旧形状在同一张表上必坏"证明**。新证人先钉 `byteUnits` 的谓词红两颗（正本＋镜像）＝缺陷在场；再拿切点逐颗试（每个内部字节边界各喂两块）：新写法 0 颗拼不回，旧写法 **20／38 颗**读回坏文＝这张切点表真能咬（⛔ 拿"全绿"当证据，名册 411／492）。变异四臂 BAD=0（摘帽・改帽值・摘攒字节・越帽⛔ 回话各红一颗）。
- **读数**：见 CHANGELOG R269 末段。

### ⑤-补84 R270（#186 结案）：主人搬家要同批搬走指它的所有针；而一条"写法普查＝0"的尺⛔ 等于运行期那一维被证过（2026-10-26）

- **口径①：规矩的主人搬一次家＝三件事同批做完**（名册 735 的又一兑现）：① 所有 import 跟着改（`tests/unit/mcpBridge.test.ts` 四格・两处扩展壳消费者）；② 所有**指那颗档的指针**跟着改（`docs/GATE_LAYERS.md` 那句老指针「extension/src/mcpBridge.ts::frameLines」不改就正好被本仓自己那把 `docPointers` 尺判成悬空——⚠ 引用一颗⛔ 在场的旧指针时⛔ 用反引号，那把尺认的就是那个形状，名册 999 的又一兑现）；③ 那座尺自己的抽取点要改（`byteUnits` ④ 现在从 `shared/lineFraming.ts` 抽 `export const MAX_LINE`，⛔ 再问那颗已搬走的老住址）。本批 ④ 红过一次＝这第三件事我先漏了＝尺当场把我捞回。
- **口径②：为什么必须搬而不是"再实现一遍"**：`extension/src/agentRuntime.ts` 的文件头明写「⛔ 依赖 vscode（保持可被 Node 单测）」，而主人原先住在 `extension/src/mcpBridge.ts`（那颗 import `vscode`）⇒ 直接 import 会把 vscode 拖进那颗档，测试与那条路一起坏。⇒ 主人住 `shared/`（同 `shared/utf8Len.ts`／`shared/jsonc.ts` 那一族的既定位置）。**判"要不要搬"的根据是消费方的约束，而⛔ 是文件名的整齐**。
- **口径③：静态尺与行为尺各证一维，⛔ 互相顶替**。这一族现在有四把：普查谓词（写法在场＝0）・④ 的同值同文案与"两处消费者都吃主人"（结构）・`shared/lineFraming` 的切点格（纯函数）・**新增** `tests/unit/agentRuntime.test.ts` 那颗真子进程格（运行期：那颗三字节汉字真被切在两次写之间・隔 120ms）。变异一臂＝把 stdout 改回按块解码 ⇒ 那颗真子进程格红（＝① 那格⛔ 恒真）；② 那格是**夹具资格自证**（同一颗切点上旧形必须坏）。
- **口径④：改一句会上屏的话＝同批改 `i18n.en.ts` 的键＋值**（R235 那一课的第三次兑现）：越帽那句新拒单文案进 `t()` 后，i18n 完备闸当场红那颗「注册表／字面量双向」格——**⛔ 靠记得**，那颗尺就是为这一手准备的。
- **读数**：见 CHANGELOG R270 末段。

### ⑤-补85 R271（#179 前置闸）：手抄的射程⛔ 是射程——先给"谁往盘上写用户的东西"立名册，再谈回退网（2026-10-26）

- **口径①：一颗要建在"落点"上的功能，起手先问「这句颗数是谁算的」**：#179 在册那句（⛔ 人算＝手抄）把 `.vscode/settings.json` 的保形写算成用户作品，同时漏掉**画布保存**（doc 通道＝流量最大的一颗用户文档写）与**旧档迁移**。⇒ 照它建网＝**最大的洞在网外面，而网看起来是完整的**——比没网更坏。前置闸排在实现**之前**，⛔ 当实现的附赠（同一族老病＝把"改过一处"当"改过全部"）。
- **口径②：点名的键要由抽取器决定，⛔ 由读起来像什么决定**：「档::函数名」在 TS 的 `case` 块／箭头回调里取不出主人（实测漂成 `f`／`it`）＝把某颗写盘说成另一颗写的；换（档＋源内序号）后序号会随搬家错位 ⇒ **换一次键＝同批补一颗量新维度的尺**（每颗另钉一段"那一行"的字面锚，②′ 逐颗核对）。编号前先按**命中跨度合并重叠**：`workspace.fs.writeFile(` 与 `.fs.writeFile(` 是同一次调用，各数一遍＝一颗号记两次账。锚对的是**折叠空白后**的那一行，否则多缩进一级就报"名册死条目"＝尺在替排版报错。
- **口径③：「⛔ 罩」的道理写在**类别**上，⛔ 散在每行各写各的**：审计账／诊断留档／台架读数／姿态与临时／编辑器内置备份（宿主自己的 backup token＝回退机制已有一层）／内存盘各有一条理由，理由属于类别＝逐行复制会改一行漂一处、放宽时没人看得见。该罩的每一颗另外要**显式表态**网建没建（`net`＝planned／done／skip，skip 必带自己的 why）＝#179 落地那天逐颗翻牌，⛔ 靠默认值蒙过去。
- **口径④：新尺落地当批单验它自己那一颗**（2026-10-24 令后台架⛔ 列为收尾常项）：往桌面正本 `#[cfg(test)]` **之前**（＝被治域内，插在之后红的是"夹具进了射程"）插一颗没登记的写盘 ⇒ 只红差集那一格、红名恰是那颗新号，其余五格照绿；还原判据三数＝`sha256` 与插之前逐字相等・CR 计数不变・变异串在场数 0，复称 rc=0 后才继续动盘。
- **口径⑤：说明自己这张表的那一行，也在它自己射程里**：名册 `_口径` 里我新写的"这一跑抽到 0 颗"被自家 `selfClaims` ③ 当场抓红（保证词＋字面数＋量词＝现值陈述）⇒ **摘数字**，⛔ 放宽尺。
- **读数**：见 CHANGELOG R271 末段。

### ⑤-补86 R272（#187 结案・#188 新立）：一颗被吞掉的 I/O 错误＝三张脸同谎——回包、回执、账必须由**同一颗下落**算（2026-10-26）

- **口径①：问"这颗错在哪一层被丢掉"，⛔ 问"有没有报错"**。桌面 `write_json` 旧形 `let _ = fs::write(...)` 把错误吞在函数边界上，于是同一件事在三个读者面前各自说谎：RPC 回包 `Ok(表名)`（对话框以为写了）、出向回执 `bindingsWritten written:N`（画布据此**自灭提示条**）、账上 `auto`（自检与追责都以为成功）。⇒ 修法是让下落穿过边界（`Result`），再由**每一张脸各自把它说出来**，⛔ 一颗错误码顶三张脸。
- **口径②：改口径⛔ 顺手改契约**。那颗新交回的串复用既有码 `[API_HANDLER_ERROR]`（与 `write_text_at`／`save_export` 那颗同形），账上复用既有 verdict 词表（`auto`／`error`＋`why`），出向回执一颗⛔ 加长（那是 #188 那一格，要动的是**出向名册**而⛔ 这颗码）。⇒ 契约与 `docs/API_REFERENCE.md` 一字未动＝`api:doc` sha 当场可证。
- **口径③：正件格要读回盘**（名册 814／793 那一族）。"函数交回 Ok"⛔ 等于"用户拿得到那张表"。⇒ 成功那一格 `read_json` 回来并**按那颗键对值**；失败那一格另钉"那颗档位照旧是目录"＝⛔ 报错还顺手把盘顶掉（反向脸）。
- **口径④：普查只许咬可执行码——⛔ 连我自己写的说明**。这一族第一次跑就红在尺自己身上：我给 `write_json` 新写的文件头里嵌了「旧形是 `let _ = fs::write(...)`」，被 (档＋序号) 那把尺数成一颗真写盘⇒序号整体错位。②′ 那颗行锚**按设计把错位报了出来**（＝键的选择对了），但"抽取前先抹注释"是尺自己的缺口，同批补（名册 486／425 的又一兑现：同一颗档两种读法，读原文与读代码⛔ 是一回事）。
- **口径⑤：把"沉默的成功"改成"沉默的失败"算修了一半——剩下那一半要登记**。本批之后，落盘失败时屏幕上⛔ 再出现假回执，但也⛔ 出现"没写成"那句话（那条通道没有失败回执这一颗 op）。⇒ 在册 #188（补法＝新增出向失败回执，两壳＋假宿主＋那颗数出向名册的尺同批改；⛔ 复用 `revert`＝那是"盘盖回画布"那张脸，束15 口径②已定死，混用会替用户删掉刚画的工作）。⚠ 验不了的分支⛔ 进发布说明：这一格的"用户看得见"要真机才算得到，归他。
- **读数**：见 CHANGELOG R272 末段。

### ⑤-补87 R273（#188 结案・#189 新立）：一种下落一张脸——"没写成"⛔ 是"被盖回"，也⛔ 是"这条线关着"（2026-10-26）

- **口径①：同一颗错误有几张脸，取决于它对**谁**说话**。R272 之后那颗落盘失败已经"不谎"了（⛔ 成功回执・账记 `error`），但它还没"被看见"：桌面那条通道没有回包，扩展壳只有一颗宿主级 toast——画布自己那条提示条既⛔ 收到成功也⛔ 收到失败＝用户视角"按了没反应"。⇒ 修完"⛔ 骗"要接着问**"每一颗读者各自看到什么"**（屏幕／账／agent 回包是三个人）。
- **口径②：三张脸⛔ 混用**——`revert`＝"盖回磁盘真值、你改的没保住"（盘动过那一支）、`editRefused`＝"这条线被工程关了"（策略拒）、新那颗 `bindingsWriteFailed`＝"盘⛔ 动、你画的还在、这条没写成"。混用的代价本档已记过两次（束15 口径②＝复用 `revert` 会替用户删掉刚画的工作；这次是反过来：把"没写成"播报成"这条线关着"＝让用户去开一条本来就开着的线）。⇒ **新增一颗出向 op 是对的形状，复用一张脸是错的省法**。
- **口径③：一颗新出向 op 要同批改齐五处，缺⛔ 半颗就是"消息在半路没人领"**：桌面发（`inspect_err`＋`?`，⛔ `return Err(e)`＝尺⑮那条"前缀由构造保证"的禁项式会抓）・扩展壳发（catch 里 push）・画布接（第三张脸＋`data-` 稳定锚，⛔ 按上屏文案认元素＝#153 那条纪律）・**假宿主演得到**（`s.failBind`；真宿主会发而假宿主⛔ 演＝屏幕上那一档⛔ 有闸门量得到，R167e 的反向脸）・尺⑮清单加颗＋"失败那一支⛔ 照发成功回执"那颗正则针。行为证人另有成对两格（真把那颗表那一发挡下／拔掉钉子），正件格防的是"永远报坏"。
- **口径④：账在场是有条件的**（本批两格起手都红在"找不到那颗行"）：这颗桩对**没开过户**（无 `.vv/`）的工程⛔ 写一行账（`vvReady` 既有口径，R184 那一族）——证人要先摆出"账会落"的那颗前提（一份 `.vv/api.json`），否则读数落在"缺席"而⛔ 在"下落不对"。
- **口径⑤：禁项式先抹注释再扫**（名册 1036 的第二次兑现，这次砸在别人写的尺上）：尺⑮读原文，我在它文件头引用旧形的说明句被当成一颗真站点抓红。改法＝扫前抹注释＋两颗反件（真代码那一形照咬・注释里同一串⛔ 算）＝**⛔ 把放宽当修法**（放宽一条禁项式之前先问"它保护的那一维还在不在"＝名册 864）。
- **读数**：见 CHANGELOG R273 末段。

### ⑤-补88 R274（#189 结案・#190 新立）：同一颗失败有两根管子——"回得来"而⛔"接得住"是两种红（2026-10-26）

- **口径①：修完一条通路⛔ 等于修完那一族**。R273 把通道面（提示条「写全配置」）那颗落盘失败接上了屏，同一颗失败还有第二根管子在跑：对话框「部件绑定」走的是 RPC——宿主自 R272 起已把下落交进带码信封，可 `DocApp` 那一格用 `hostFire`（它文件头自己写着"尽力而为・不等结果・失败 `console.warn`"）＝**回包到得了画布、画布⛔ 听**。⇒ 判"这一族收口"要逐根管子各问一句"它的读者各自接得住吗"（束17 口径①的另一头：上次问的是三个人，这次问的是两条进路）。
- **口径②：一处坏⛔ 拆公共出口**。`hostFire` 的语义就是 fire-and-forget，其余尽力而为的调用点照旧是对的——改法＝那一颗调用自己改吃带回包的那条形（`getHost().then(…).catch(…)`），公共形状一颗参数⛔ 动。⚠ 这一侧也要有证人：尺⑮钉住 `export function hostFire(` 还在＝"我没顺手拆掉它"这件事本身⛔ 靠我记得（名册 862 那一族：报安全结论先找现成的那颗反钉）。
- **口径③：复用**脸**、各说各的句**。两张脸挂同一颗 `data-doc-bindfail`，句子各异——R273 那句写"这条提示条不会自灭"（通道面的事实），R274 那句写"重新打开这份文档就会丢"（RPC 面的事实）。共用一句＝向用户宣布一件没发生的事（名册 863 的同族：一种下落一张脸，反过来说＝两张脸⛔ 挤成一句）。
- **口径④：假宿主两形都要备**。`s.failBind`（R273・通道面）＋`s.failBindTable`（本批・RPC 面）＝同一颗落盘失败的两条进路都演得到；只备一条＝另一条的屏幕那一档⛔ 任何闸门量得到（R167e 的反向脸：真宿主会发而假宿主⛔ 演＝等于没验）。行为证人另带**拔掉钉子**那半格（照写照回表名）＝防"永远拒"那种假绿（名册 411 恒真族）。
- **口径⑤：这一族的最后一格归真机**。两张脸至今⛔ 浏览器腿证人——假宿主把形状备好了，缺一条活验档真去按：让那颗表落不下去→量 `[data-doc-bindfail]` 上屏→点「知道了」收条→⛔ 同时出现成功回执。⇒ 在册 #190；⚠ 没量过的分支⛔ 写进发布说明（这条纪律本仓已兑现过多次，这次是**新落的两张脸一进场就照它登记**，⛔ 等有人问）。
- **读数**：见 CHANGELOG R274 末段。

### ⑤-补89 R275（#190 结案）：从"我说看得见"到"有人真按到过"——浏览器腿的四条口径（2026-10-26）

- **口径①：静态针＋宿主级行为格⛔ 等于"那一维量过了"**。R273／R274 之后两张脸的**形状**都有证人，但**屏幕那一维**只有我的陈述在场（"改完之后应该看得见"）。判据要问到"这颗页真被执行过吗"（名册 466 那一族：恒不执行的臂＝静默全绿的反面）⇒ 本批补的是活闸那六格，⛔ 再往注释里加一句"已验证"。
- **口径②：能复用现成的活闸就⛔ 另造一颗**。`tests/r154-dochost-persist-gate.cjs` 早已是"doc 入口＋假宿主＋真 DOM 点击＋pageerror 普查"那一族的地板（R275 前基线 11 PASS／0 FAIL 现读过一次才动它）。另造一颗新档＝`GATES` 名册多一格＋README 那颗"现读 N 格"要跟着改＋新档自己的启动等位重写＝三处成本换零收益。⚠ 复用之前先跑一次基线＝⛔ 把自己种的坏归责给产品（名册 347／476 那一族）。
- **口径③：活闸的选择器只许吃锚，而锚本身要再配一颗静态针**。三颗锚（`[data-sb-bind-audit]` 已有・`[data-doc-fix-all]`・`[data-doc-bindfail-dismiss]` 新补）各钉进尺⑮＝摘掉锚时**静态那一跑当场响**，⛔ 等活闸在另一台机器上退化成按文案找元素（#153 的纪律由"人记得"搬进"尺盯着"）。⚠ 那颗摘除臂量的是"锚被摘时针响不响"，⛔ 等于"活闸真按得到"——两副口径要分开记（名册 1050）。
- **口径④：仪器交不出来的那一维，先分清"欠字段"还是"那一格本来⛔ 该存在"**。那颗假宿主把"表落到哪一层"记在 `hist.tables` 却没经 `fakeHostReadout` 交出来⇒我第一版只能写"盘上⛔ 有那张表"，而成功那一支假宿主本来⛔ 真写字节＝会把"没写字节"误读成"没落表"（＝把判据挂在一颗⛔ 存在的事实上）。改法＝读档补 `tables` 一颗＋给那颗字段配一颗针（摘字段＝尺红，⛔ 让活闸静默拿到 `undefined` 再炸成 FATAL）＝名册 1051。
- **口径⑤：正件是必需的一半**（名册 411 恒真族）——两形都关掉时那颗表真落而屏幕⛔ 出现任何失败脸。本批那颗"部件在库里"的 [8] 格还顺手挡下一次**尺的输入错**：按 `data-gate` 找用户部件量到 8 颗内置器件⇒现读 `SandboxSidebar` 那两颗分支（内置 `data-gate`／部件 `data-part-name`）才写对（名册 1048）。
- **读数**：见 CHANGELOG R275 末段。

### ⑤-补90 R276（#179 前一半）：先证明两份实现可并，再把进路收成一颗主人（2026-10-26）

- **口径①：并两份"看着一样"的实现之前先对拍**。把两颗函数体抽出来（抹注释・改函数名）逐行比＝一字不差才动刀。差异存在时"并"就是把其中一边的行为悄悄改掉（这一族本档记过多次：同词两相反下落・两把尺各按各口径数同一族）。对拍那颗探针是一次性只读脚本，落点写在 `shared/writeSites.json` 之外（⛔ 进被治语料＝给尺添料）。
- **口径②：归一这件事的可机检形状＝按类别问"同一颗档里挂了几条"**。`tests/unit/writeSites.test.ts` ⑦ 吃名册现算的 `写盘适配器` 那一族，⛔ 手抄颗数（④ 那句"射程颗数⛔ 由尺数"对新格同样成立）；三件事一起钉＝同档不重复・抄件那一形（`function vscodeFsLike`）⛔ 许回来・归一那颗调用点⛔ 被换回去。**摘除臂只证"针响"**（那一臂红在⑦ 而七格照绿・还原 sha 逐字相等），⛔ 等于"两份实现本来等价"＝那一维由口径① 那次对拍交。
- **口径③：一刀切在进点，⛔ 顺手扩到所有写面**。把 6 处直接 `workspace.fs.writeFile` 一起塞进同一颗出口会改动 6 组（档, 序号）键＝名册整族重排，而本批要证的命题只是"进路那颗主人不重复"。⇒ 切在进点、剩下的照旧逐颗在册由尺点名，并把这一格欠项写清（#179 仍开放的理由之一）。**"能多改一点"⛔ 等于"该多改一点"**（名册 863 那一族：测不出的失败模式⛔ 算测得到，改不动的范围⛔ 算改完了）。
- **口径④：抄件摘掉的两头都要留字**。原址一句"这里以前有一份逐字相同的抄件・为什么只许一颗"，主人那颗函数头一句"⛔ 在这里手抄颗数、要念就问那把尺"。摘掉代码而⛔ 留话＝下一轮有人按旧形状再抄一遍（同族＝搬代码要同批搬走指它的所有针）。
- **口径⑤：首跑那颗红是② 死条目**（册上有・盘上找不到）＝名册与代码同批的复发闸按设计响了一次，⛔ 靠我记得改表（名册 735）。
- **读数**：见 CHANGELOG R276 末段。

### ⑤-补91 R277（#183 结案）：分桶之后再定口径——"库外怎么认"由名册逐颗答，"同名多颗"由尺逼着指认（2026-10-26）

- **口径①：定口径之前先分桶**。#183 写的是"缺一条口径"，而⛔ 说得清缺给谁：一次只读探针（跑完即删）把解析⛔ 到的行号指针分成"末段完全⛔ 在场（库外）"与"末段有多颗（同名）"两桶，两桶的修法完全相反（前者**登记**、后者**改文**）。没有这一拍，"定口径"会写成一句大而空的规则。（⚠ 那颗登记里手抄的读数早已与语料不等＝同批改口成"由尺现算"。）
- **口径②：库外那一族判⛔ 行号，但必判"是谁家的"**。行号归上游那一版，本仓永远核不到；能核的是**那颗档名有没有被点名住在哪个仓／哪颗依赖**。⇒ 尺 ⑩ 只问两向差集（语料里未点名→红・名册里没人念→红）＋每行要有 where／why＝"在册⛔ 等于可达"那句的另一头。
- **口径③：同名多颗＝改文而⛔ 放宽规则**。两颗候选（`mcp/` 与 `extension/mcp/` 那颗桥）本批现读 sha256 相等，看着"指哪颗都行"——但那是**今天的巧合**，⛔ 同步尺盯着（R167h 那句）。⇒ 正确下落＝把指针换成带目录前缀的精确名，让尺 ⑪ 数 0 颗；⛔ 因"现在等价"就放过。
- **口径④：那颗反件串住在被治语料里**（`tests/unit` 是 codeDirs 之一）——字面那颗反件档名后面原本带着冒号加行号，被新格 ⑩ 数成一颗未登记的库外指针＝名册 993 那一族（守卫查的串进了正文／反串照数）。⇒ 运行时形状照留、字面形状拆掉（行号改成拼出来）。⚠ 本批第三次同一族：我写"它被数成站点"那句说明时照抄了同一个形状，被刚立的尺当场抓回＝**说明文也住在射程里**。通则＝新增判据后，被治语料里所有字面样本（含自己刚写的那句）都要重新问一遍"它会不会命中我自己"。
- **读数**：见 CHANGELOG R277 末段。

### ⑤-补92 R278（#179 桌面半颗）：写前快照＝"拒写保旧文"而不是"写完再说对不起"（2026-10-26）

- **口径①：网要先有"整颗拒写"这一支**。快照写不成而照写＝那一枪变得不可恢复，比没有网更坏（用户以为退得回去）。⇒ `write_with_snapshot` 的顺序是**先快照、后动盘**，快照失败直接把 `io::Error` 交回调用方，各自那句拒单话照旧说；cargo 那一格钉的是"**原档字节一个字没动**"（拿 `.vv/snapshots` 被一颗同名文件占住来演，与 R272 那颗"档位是目录"同一手法）。
- **口径②：写完之后的失败⛔ 许改写已经成立的下落**。index 追加与剪枝都在真写之后⇒只出声、⛔ `?` 上去（那正是 R272 修掉的谎的反面：**⛔ 把写成的一枪说成失败**）。这一维容易写错成"顺手用同一颗 Result 串起来"。
- **口径③：三条例外要点名，⛔ 让"网罩住了"这句话自己膨胀**。根外落点（原生另存框）・目标本来不存在・快照本体那一档 ⇒ 都落在代码分支＋名册行里。门面那句"自动回退网没做"过期后要改口成"网罩的是宿主写面、shell 那一枪还在网外"＝**⛔ 让新能力的话覆盖到它⛔ 够着的那条路**（#161 那族假安全陈述的反面：这次是" understatement 变 overstatement"）。两处 `ALLOW_CLOSED` 的拒单句照旧不动，因为它们说的正是逃生舱⛔ 在网里。
- **口径④：谓词一扩，先问"它会不会数到定义"**。给 `RUST_WRITE` 加 `write_with_snapshot(` 之后，函数**定义那一行**也被数成一颗写盘⇒序号整体错位（②′ 当场报）。改法＝`(?<!\bfn\s)` 挡定义，⛔ 把序号错位的红归责给产品（名册 982 那一族：抽取器的输入决定登记的可信度）。
- **读数**：见 CHANGELOG R278 末段。

### ⑤-补93 R289（#191 代码侧）：网要有读者——消费端的三张脸与"名册同张"十四处（2026-10-27）

- **口径①：能力交付的判据是"有人按得到"，⛔ 是"回包说得出"**。R284 让 `fs.writeTextFile` 交出 `snapshot: N` 之后，那张网在 API 层完整、在产品层仍然⛔ 存在：没有人能从那个数字走回文件。⇒ 本批的量法＝**列出（`present` 逐颗验槽）・退回（自己也走网）・两张脸（rpc 面两壳同名臂＋画布那颗 `data-snap-*`）**，缺一颗都算⛔ 交付（#191 登记原句"网都有了、按钮还没有"）。
- **口径②：读侧三条纪律各钉一格**。① 索引里的幽灵行必须看得见（`present:false`）而⛔ 被当成能退的一颗按钮；② 读不懂的行报 `unreadableRows`（⛔ `catch{continue}`＝#167 那一族"少报了还剩几颗"）；③ 退回这一枪自己走网 ⇒ "退错了"是可再退的一次操作，撤销⛔ 需要第二条通道（这条裁量省掉了一整颗 undo 工具）。
- **口径③：布局从"实现细节"升成"协议"的那一刻就要收主人**。`.vv/snapshots` 与 `index.jsonl` 此前只住在写侧的字面串里；消费端一出场它们就是**两壳两方向共读的协议**⇒ 收进 `shared/rollbackFacts.ts`（与 `KEEP_SNAPSHOTS` 同一颗主人），桌面 Rust 的同名两颗由新尺的 C② 同值钉管着。⚠ 本批同时把 R288 替 `snapshots.rs#6` 记的那颗锚点顶漂了（我把字面串换成 `INDEX_NAME`）＝**改口而⛔ 记账＝两者互相说谎**，②′ 当场红才是对的。
- **口径④：一颗新 op 的"五处同批"本批实测十四处**（比旧账更多，因为现在多了 i18n 扩展侧表与 §3.2 表体）：契约两支・`apiRequired` 三段・`RPC_METHODS`／case 臂／`RPC_SCHEMAS`・两壳臂・前端三层・`contractReturns` 两份名单・`PRODUCT_FORM §3.2` 标题＋表体・`CONFIG_PROTOCOL` 现读句＋四处历史「全册」句・**RPC 面颗数三处**（`dispatch.ts`／`apiRequired._说明`／`apiCrossLine._why`）・`gates.rs` 那颗 `tools.len()` assert・i18n 七条・`writeSites` 两颗新写点。判据＝这些红**全是尺响而⛔ 产品坏**；一张能力表漏一处，读者拿到的就是半张地图（名册 866／948 第五次兑现）。
- **读数**：见 CHANGELOG R289 末段。

### ⑤-补94 R290（#191 浏览器腿）：仪器也会说谎——假宿主学会那张网之后，四格才第一次量得到"退得回去"（2026-10-27）

- **口径①：静态尺全绿而浏览器腿缺席＝那格能力在屏幕上还没发生过**。R289 的十四格能证明"两壳同名、契约两支、名册同张"，却证明不了"用户按一颗钮，盘上正文真换回上一版"——因为假宿主⛔ 认得那两颗方法，那颗按钮在活闸里从来没有被按到过。这一族与 #190 互为对偶：**缺的不是产品码，是那一层的证人**；仪器不学会演，活闸就只能⛔ 演。
- **口径②：镜像宿主的行为要照抄判据，⛔ 照抄回包**。`snapshotWrite()` 里留版→落笔→记账→按 `KEEP` 剪是四步，第一版我只走了前两步＋记账：**新笔被吞进快照里，盘上永远停在旧正文**。拦住它的是**已在场**的 [3]/[4]（那两格问"盘上找不找得到刚画的那颗 And"），⛔ 是新臂自己红＝借来的尺照抓新改动（名册 872②那一族在此复现）。反面教训：若那颗假宿主先只有 `listSnapshots` 臂（读侧），[14]～[17] 会全绿而"落笔"那一维⛔ 任何证人。
- **口径③：注入故障才是"槽已剪掉"那一格的正文**。[17]⛔ 靠把 `total` 编大——它从 `localStorage['vv-fake-fs']` 里**删掉那一格目录的键**再重开那张脸，于是同一份索引里那一行变成幽灵：三行照列・那颗标"已剪掉"・按钮两颗。这条判据的形状（盘上少一颗 ⇄ 屏幕一颗⛔ 按）只有真按才能得到，静态尺永远量不出"按下去是空的"。
- **口径④：新尺当批自验一臂**。放宽 `SnapshotDialog.tsx:79` 的 `v.present` ⇒ **只有 [17] 红**（20 PASS／1 FAIL）＝那一臂射程恰好打它要打的那一维；改回后该档 sha 与改前逐字相同。⚠ 变异台架按令⛔ 列为批次常项，本批只在新尺落地当批单验所属那一颗。
- **口径⑤：改共享仪器要连坐数"谁吃它"**。`grep -rln "_dochost" tests/*.cjs` 现读 **10** 颗 ⇒ 定向复跑另 9 颗全绿（`GREEN=9・RED=0`）。⚠ 那颗 runner 顺手把七格⛔ 基线的档补进 `tests/_cellsBaseline.json`＝它自己记的账，随批如实上报而⛔ 当产品改动。
- **口径⑥：顺手量到名册缝⛔ 就地扩**。`tests/` 里以 `-gate` 结尾的活闸形状 46 颗 ⇄ `GATES` 78 颗，差集里 4 颗⛔ 在跑批射程（`qc-gate`／`r116-compile-flow-gate`／`r150-bundle-gate`／`r202-compile-log-restore-gate`）。本批只证 r202 单跑＋定向跑都绿（进名册无环境障碍），**"退役／故意排除／漏登"逐颗定性欠读数**＝归 #181（名册的"全集"⛔ 有主人），⛔ 本批顺手并入。
- **读数**：见 CHANGELOG R290 末段。

### ⑤-补95 R291（批次写面）：验证半颗修过≠写半颗修过——"失败"那张脸要说得出已经落了哪几颗（2026-10-27）

- **口径①：同一族病要逐方向问，⛔ 结案一颗就宣布整颗好**。R233 把"整批先验完再动盘"落进两壳（注释至今写在 `dispatch.ts` 那段上面），本批读到同一个循环才发现**写**那一圈仍然一颗一颗走、中途坏时已落的颗数完全说不出。⇒ 凡是"整批"操作，问过 ①验证是否原子 之后还要问 ②写入是否原子；②答不上来时**至少要看得见落了哪几颗**。
- **口径②：失败句的信息顺序是产品问题，⛔ 是排版问题**。屏幕上那两处把宿主原话截到 80 颗字；事实放句尾＝被切掉的恰好是最要紧那半颗。所以主人 `withPartialWrite` 定死"事实在前、原因在后"，并配一格判据（⑥＝截断之后仍然读得出落了哪颗）。这与 #166/#171 那一族"句子里的承诺要有读者"是同一条纪律的反面：**句子的头一颗字＝被截之后还活着的字**。
- **口径③：拦我的那颗尺是对的，修实现而⛔ 放宽尺**。桌面 `tauriMirror` 钉"每颗 `Err` 都经 `errf`"；我图省事在两处 `map_err` 里直接拼串，被当场抓红。正确修法＝加 `code_of`／`body_of` 把内层已有的 `[API_*]` 折出来再重贴一颗 `errf`——一次满足三件事：形状尺照绿、⛔ 双前缀、⛔ 把调用方要判的码洗成通用码（名册 864 的第三次兑现）。
- **口径④：真打那一格用的是桩上现成的钉子**。`tests/unit/vscodeApiStub.ts` 的 `state.failWrites`（R184 就在那儿）⇒ 不需要新造仪器就能把"第 N 颗被挡"摆出来；判据还**回读假盘**（落了的那颗真在、被挡的那颗⛔ 在），⛔ 只看屏幕那句。⇒ 加行为格之前先翻桩有没有那颗旋钮，别急着新造一颗（名册 734 第三犯的近亲：这次我自己差点又造一遍）。
- **口径⑤：一臂只打"主人被绕开"那一维**。`rewrapWithLanded(...)` 退回旧形 `throw e` ⇒ 红两颗且同维（⑦真打那格拿到旧句・⑩接线计数 3≠4），其余 11 格照绿；还原后 sha 逐字相等（`74b4bd59…b8cfab`）。
- **读数**：见 CHANGELOG R291 末段。

### ⑤-补96 R292（#181 仓库那一半）：名册的差集配上一把尺——"漏登"与"故意排除"从此两种下落各有凭据（2026-10-27）

- **口径①：登记欠项之前先把"能不能机检"问清楚**。R290 数出这颗缝时只写了一句"归 #181、⛔ 顺手并入"——那笔账本身是对的，但那一族**住仓库**，差集取得出、豁免验得了形状 ⇒ 它其实⛔ 属于"尺造不出"那一族。本批把它落成尺（`gateRosterGap` 五格），#181 剩下的就只有**任务表那一半**（住会话档，盘上没有那颗全集）。⇒ 每次登记"欠一把尺"之前先问：**那颗全集在盘上吗・在的话为什么还没造**。
- **口径②：豁免⛔ 是一句白名单**。两颗留在名册外的档各按**自己的形状**被验：复现档要真⛔ 打印判定（并恒 `process.exit(0)`）、SKIP 档要档头那句「不进 run-all GATES」在场。否则豁免名单会变成"把漏登改个名字就合法"的入口。
- **口径③：数只许有一处来源**。本批最值钱的一格红是**我自己上一段写的**：`gateAnchors` 里 `expect(GATES.length).toBe(78)` 把颗数在名册外复抄了一遍，而它上面两行注释正好写着「本闸⛔ 不复抄清单」。修法⛔ 是把 78 改成 80（那只会把复抄留下），而是改成"抽到了东西"的下界，把唯一主人留在 `selfClaims` 的 `gateRoster` ＋同值钉（＝#138／R235 那一族第五次兑现；也是 ⑥「清单的标题颗数与表体行数要同批动」的第三副脸）。
- **口径④：进名册前先定向跑一遍那两颗**（⛔ 靠"它单跑绿过"背书）：`node tests/run-all.cjs r150-bundle-gate r202-compile-log-restore-gate` 两颗 GREEN・rc=0，棘轮自己收下新基线＝仪器自账，随批上报而⛔ 算产品改动。
- **读数**：见 CHANGELOG R292 末段。

### ⑤-补98 R293（#192 的射程）：动手前先量"这颗键有没有读者"——回退网的一条规则让三颗写面恒 null（2026-10-27）

- **口径①：宽改之前先量前提**。`#192` 挂着"四颗裸形回包对象化"已几批，我按 52 处引用估出它是本轮最贵的刀，就在动刀前去读那颗键**谁会读到**——结果读到的是**登记本身错了**：`write_with_snapshot` 第②支（目标不存在＝没有上一版可留）遇上前面的 `unique_name` 让名，三颗写面放进去的 `snapshot` 会永远等于 null。⇒ 每一刀开工前先答"这颗键/这格能力的**读者**是谁"，答不出就可能压根⛔ 该切（与 1061「回包说得出⇄用户按得到」同一条纪律的另一端：⛔ 说得出而⛔ 有人读＝装饰）。
- **口径②：把"谁留版"做成读数而⛔ 推论**。四格全在同一张假盘上跑：让名的两颗（复制到沙盒／旧档迁移）＝0 槽；覆盖的两颗（`setDocBindings`／人面另存挑中已存在档）＝1 槽；取消＝0 槽也⛔ 写。文档里那句"哪几颗该有那颗键"从此由格报，⛔ 由我手推（名册 1077 那一族的正解）。
- **口径③：新写的辅助函数也要过"它数的是它说要数的吗"**。首跑我 ③④ 各多出一颗"槽"＝把 `.vv/snapshots/index.jsonl` 那本账本身数成了槽；② 红在闸④ 要点头（R291 同一颗坑我没预先想到）。⇒ 计数型 helper 落盘前先拿一颗"必然为 0"的正案（①就是那颗）试它一次。
- **口径④：对账尺的红要先问"是名册变了还是我的句子省了名号"**。收口这一跑先炸在 `tests/_openItems.json` 装载期（我在正文串里用了一对裸 ASCII 双引号 ⇒ JSON 断），修好后又炸在正向差集与颗数两格——因为 §8F5 那条队列行我把五颗真机项写成了"真机/归他五跑"。⇒ 两格红⛔ 一条是产品、两条都是我的措辞：**写进名册的句子必须逐颗报 id**（归并说法人读省力、尺读不到），**改完 JSON 必当场 `require` 一次**（这颗⛔ 靠"后面有测试会抓"——它抓到了但抓的是装载期，报错离我写错的那只手隔了一整档）。
- **读数**：见 CHANGELOG R293 末段。

### ⑤-补99 R294（#193 第一笔）：一名两脸的回包键集要按面各打一次——按名字配对的尺在这里天生瞎（2026-10-27）

- **口径①：同一颗实现体交两张脸时，"少说一颗"比"说错一颗"更难发现**。`fs.writeTextFile`（agent 面）与 `host.writeTextFile`（桥面）共用 `toolsFs.writeSourceText`，那颗函数算好了 `snapshot`；agent 面与桌面 Rust 都转发，只有扩展壳桥面手挑字段时把它丢了，而契约照抄那颗缺键的脸＝把分岔写成规矩。⇒ 凡**手挑字段组装回包**的地方都是这一族的产地（`return { a, b }` 而不是 `return { ...r, ... }`）；两壳同尺的普查要问"这颗键在**每张脸**都在吗"，⛔ 只问"契约里声明了吗"。
- **口径②：配对要按"面"而⛔ 按名字**。我第一版探针拿"契约 `ref` 尾名 ⇄ `dispatch.ts` 的 `case` 名"配对——两支的尾名同为 `writeTextFile`，于是同一颗 case 被认成两张脸，顺带把 `host.getConfig`／`host.status` 报成三处假分岔（那两颗的回包由别的函数拼，第一处 `return {…}` 不是全貌）。⇒ **行为尺按面各真打一次**比键集（⑦），静态尺只钉声明（⑥）；两者红法不同＝互补而⛔ 互相代替。
- **口径③：新尺的三格要先各自证明"它会为哪一刀红"**。变异一臂（把 `snapshot` 从桥面摘掉）＝⑤⑦红、⑥照绿——那颗尺钉的是契约，行为那两颗钉的是实现；⛔ 因为"三格都绿"就以为三格在守同一维。
- **口径④："扫出来是 0"要先证明那颗尺不是聋的**。我把同一族搬成静态普查（助手声明的键 ⇄ 调用点转发的键）跑完全仓＝**只剩零颗**。这种"0"本身没有说服力，直到我拿 HEAD 那份（我修之前的 `dispatch.ts`）喂同一把尺：它照旧点名 `writeSourceText` 少 `snapshot`＝那颗尺在这一族上咬得到。⇒ **每次"扫净了"的结论都要带一颗已知会响的正件**（这里现成＝版本库里那份旧文件，⛔ 再造一个变异体）。同颗尺的两处天生聋也点名在册（`...` 摊平的那颗・同一 case 里第二处 return 那颗），免得下一个人把"0"读成"整族有主"。
### ⑤-补100 R295（#194）：一条"谁先落盘"的病，只能由顺序判据守——并把两臂各验一把尺咬哪一维（2026-10-27）

- **口径①：debounce 与宿主侧动作抢同一条盘，红的是"看上去没反应"那一族**。画布正文走 300ms debounce 推送；退回直接写盘。两条写路没有一颗共同的闸（退回那一路⛔ 知道有一发在排队）。⇒ 凡"页面里有延迟推送、又有宿主侧就地改盘的动作"，都要问一句：**那一发延迟里的正文是谁的**？带的是动作之前的内容＝动作被悄悄撤销。
- **口径②：顺序判据要按"哪条语句把 RPC 发出去"钉，⛔ 按我喜欢的写法钉**。本格比 `clearTimeout` 与 `getHost().then(...)` 的位置——第一版我比的是 `h.restoreSnapshot(name, seq)` 那串字，于是**把取消挪到 `setSnapSeq` 之后**（运行时仍然正确）也被抓红＝我把自己的排版当判据（名册 864 那一族）。改成比"那条链起手"之后：良性挪位照绿、摘掉那一行独红。
- **口径③：一颗新尺的两臂各跑一次，才知道它守的是哪一维**。摘掉⇒⑤独红（它咬得住）；挪位⇒⑤照绿（它不误伤）。只跑前者＝下一位作者换个写法就被红牌拦下，然后他放宽这颗尺（名册 864 那句"拦我的常是现成那颗尺：按它保护那一维修"的反向应用：**我造的尺也要按那一维修**）。
- **口径④：验不了的分支登记而未验，⛔ 当作已验**。⑤读的是源码顺序；真浏览器里那颗 300ms 窗口没人按过（闸门那张页⛔ 画布交互进路）。⇒ #194 保持 open 并写明点验单，⛔ 把"已修"写成"已验"。
### ⑤-补101 R296（#195）：给 `ui` 标记配一具「真入口」的对账尺——⚠ 原判语「`ui` 是身份⛔ 是端点」已被 R311 现读更正（2026-10-27・R311 改口）

- **口径①：先读词表，再下判语**。这格的整个结论挂在 `ToolSurface = 'ui' | 'rpc' | 'mcp' | 'cli'` 与它旁边那句注释（RPC 路径上端点＝`rpc`、身份＝`ui`）上。如果我先入为主把 `ui` 当成"端点＝网页里能调"，就会去算"webview 有几颗可调"，量出 36/37 那种**看着更严重而全错**的数。⇒ 凡按某个词做分类判据，先读**它自己的定义与注释**，⛔ 按字面常识（与 名册 1055 定口径前先分桶同族）。
- **口径②：证据只用精确名字空间**。两颗声称层＝`contributes.commands` 里的命令 id、桌面 `fn dispatch` 的臂名。第三层候选"在 `src/**` 搜到这颗尾名"被**刻意排除**：尾名 `list`／`get`／`set`／`move`／`rename` 是通用词，一搜就撞进无关正文＝把⛔ 有的入口报成有。尺里只留一颗下界（controls 必须命中），那层⛔ 参与判决（名册 1088）。
- **口径③：从代码抽名册的尺，要自带能证伪它的那一列**。我第一版按缩进扫整档取"臂"，扫进文档通道 op 与扩展名分支；正是差集里那列怪名字（`svg`／`v`／`json`）让我发现切错块（名册 1087）。⇒ 本尺把它固化成两格：① controls 缺＝抽取聋；② **反钉**——这批怪名字出现在臂名册里就红。下次换写法（`match method` 改名、块嵌进别的函数）会被这两格当场抓住。
- **口径④：量出来⛔ 等于动手改**。那批「标 `ui` 而按两层声称层查无入口」＝闸②那张放行表白给了一条不存在的路；但"摘标记"是改安全表（要连契约两支＋桌面注册表＋`api:doc` 两遍同批），"补入口"是改产品。⇒ 这一批只落尺＋名册＋逐颗下落，改判排在尺站立之后，且⛔ 一刀切（诊断线该摘・`project.doctor` 那类该补）。
- **⚠ R311 更正（口径①那句判语⛔ 成立——本档留着它就是为了记下这次读错）**：`ToolSurface` 那四颗名字里 `ui` 就**是端点名**，`CALLER_UI = {surface:'ui', subject:'ui', interactive:true}` 有真生产者（`bindingPanel.ts:50`／`:237` 那颗面板、`extension.ts:275/289/296/308/225/236` 那批树命令 handler、`extension/src/examples.ts:91/106/118` 那颗输入框），闸② `canSurface(id, caller.surface)` 就按它放行；`toolRegistry.ts` 那句注释讲的只是 **RPC 那条线**（`dispatch.ts:235` 交 `{surface:'rpc', subject:'ui'}`）。⇒ 两笔后果：① 当年那批「⛔ 入口」里有几颗的判语是假的——入口就在扩展壳自己的面板与命令里，只因为它⛔ 注册命令名、也⛔ 桌面臂名，R296 那两层声称层天生看不见这条真路（今天的名单＝`shared/uiSurface.json` 的 `扩展壳UI入口`，颗数由尺现数）；② 更要紧＝**照那份读数去摘 `ui` 标记，闸②当场把那几条正在工作的 UI 路径拒成 `SURFACE_DENIED`**，而当时⛔ 任何尺盯着这一维。下限针与第三层见 ⑤-补116。
- **读数**：见 CHANGELOG R296 末段那格（那颗主人行）＋R311 更正（CHANGELOG R311・交接 §8FO）。

### ⑤-补102 R297（#191 第二张脸）：把一张脸搬进"唯一主人"＝同批要数三处指它的针（2026-10-27）

- **口径①：搬家是三件事而⛔ 一件**。代码（DocApp 的列版／退回 → `src/hooks/useSnapshots.ts`・那颗钮与单子 → `src/components/SnapshotEntry.tsx`）・指它的尺（`snapshotConsumer` ④⑤ 的抽取点）・指它的活档那句话（`#194` owner 的「落点＝DocApp 的 doRestore」、`#191` 对那张脸的描述）。只搬第一件＝留一份会说谎的账本（与 862／864 同族：改口一处要把念它的那几处一起改）。
- **口径②：第二张脸来了，才知道那条纪律该住哪儿**。R295 把 `clearTimeout` 写在页面的 `doRestore` 里；两张脸共用"退回那一枪"之后，「先掐再发」⛔ 由两个调用方各保证一次 ⇒ 挪进钩子＝由**结构**保证，页面只交"掐什么"。判据跟着换维：老尺钉"DocApp 正文里 clear 在 send 之前"，新尺钉两句＝「钩子里 `beforeRestore?.()` 排在 `getHost()` 那条链之前」＋「DocApp 交出的那颗函数里真有 clearTimeout」——一维一颗人守，⛔ 把它们合成一句钉我自己的排版。
- **口径③：等待桩的退出条件⛔ 能含"我要证明它之前发生过"那一维**（名册 **1090**）。`UI.waitCompiled` 的提前退出条件里有"屏上有提示条"，而 `r164` 新 [24] 这一格**起手就靠那条提示**确认"坏那一版编完了"⇒ 桩 0.7 s 交回 `cells=0`，把产品腿读成红（六颗其他读数全对＝一眼能看出红的是桩而⛔ 是电路）。修法＝本格改成只认电路颗数逐拍问；⛔ 顺手放宽那颗桩——别的腿要的就是那个提前退出。
- **口径④：新腿落盘前先 `node --check`**。本批两处自坏都被这把 0.2 s 的便宜尺拦下（对象字面量里的拼接键没加方括号＝语法错・我在多页活档里新写的 `const before` 与同档 364 行那颗同名＝重声明，名册 **861** 第二犯）；没跑它的那一跑白烧 4 分钟长跑并差点把红归给产品。
- **读数**：见 CHANGELOG R297 末段那格（那颗主人行）。

### ⑤-补103 R298（#196）：一条只在负载下响的事件⛔ 能当判据——把尺从"听它响"换成"问写法"（2026-10-27）

- **口径①：恒绿断言的证法＝变异臂当场问它**。我先写的那格是「装一颗 `process.on('unhandledRejection')` 听它响不响」；把 `probeRollback` 改回老形状重跑，**那颗格照绿**＝这条事件在这台机器的时序下不浮出来（名册 **1091**，与 411／412 同族：恒真断言必答"什么输入会让它红"，答不出就⛔ 交）。⇒ 换成结构判据：两颗 `git(...)` promise **创建那一拍**就带失败分支（第二颗参数或就地 `.catch`），另加一颗反钉⛔ 再出现 `await headP` 那种一句一句接；红名还点名是哪一颗（`headP`）。
- **口径②：⛔ 因为"我这把尺测不到"就否认那颗缺陷**。行为那一维的读数已经存在＝R297 那次全量 vitest 的实况（**887 颗全过而 rc=1**・stderr 那句 `fatal: invalid gitfile format …vv-rb-…/.git`）。这条**留作读数**而⛔ 留作尺；尺只管结构，测不到的两笔（全仓同写法普查・真机有没有抖到用户脸上）进 `#196`（与 863「一颗测不出的失败模式≠一颗测得到的」同一处置）。
- **口径③：两维分开报，别把它们混成一颗总闸**。同一次变异臂里两颗行为格绿・结构格红＝正是这把尺该咬的那一维；若三格一起红，我分不出是产品坏了还是我的写法坏了（名册 411 那个形状的反用）。
- **读数**：见 CHANGELOG R298 末段那格（那颗主人行）。

### ⑤-补104 R299（#192 掉一半）：一颗回包"没人读"有两种相反的脸——恒 null ⇄ 有真值而读者缺席（2026-10-27）

- **口径①：同一把判据要朝两个方向问**。R293 用「这颗新键的读者是谁」把三颗恒 null 的装饰键挡在门外；本批量到的是反面的同一件事——`host.setDocBindings` 早就交出真值（那张表的根相对名，契约 `returns` 明写着），而画布⛔ 念。⇒ 判据＝「这颗字段的读者是谁」＋「没有读者时这颗值本来可不可能为真」，两问缺一问就会得出"这颗没问题"的假结论。
- **口径②：一条写路要逐支问下落**。`handleBind` 里"宿主写失败"那一支 R274 已接上红条，而"文档还没落到盘上⇒**根本没尝试写**"那一支还是静默 `return`。同一次用户动作的两支下落差一颗"没写成"与"没写"，用户读到的是同一句沉默。⇒ 凡给一条写路补回执，先把这条路的**所有出口**数一遍（与 862「判调用点归属⛔ 按邻域距离」・823「按 API 层切刀⛔ 按页面切」同族）。
- **口径③：屏幕上那句要落在被问那一维**。新腿 `r154` [18] ⛔ 只断"屏上有那句话"，它比的是**句里的档名 ⇄ 宿主 `hist.tables` 真落的那颗**相等——把父层的表说成本档的表，形状全对而用户按那句去找档会找不到（名册 459／461 那一族的正用）。
- **口径④：长跑在途⛔ 碰仓——这条腿第一次就是被我碰坏的**。MUT-D 那一跑在 [15] FATAL（`page.evaluate: Execution context was destroyed, most likely because of a navigation`），而同一颗腿前一跑 22 格跑齐；差异只有我当时**并行跑着 vitest 并边跑边改文档**。停掉并发改动单独复跑 ⇒ 立刻正常。⇒ 那颗 FATAL 归 #160 负载／时序族（⛔ 产品红・也⛔ 判定"不会再响"），并发改动是我的仪器坏而⛔ 产品的（名册 745～752 的 verilog 副脸）。
- **读数**：见 CHANGELOG R299 末段那格（那颗主人行）。

### ⑤-补105 R300（#192 结案）：把回包对象化做成"三颗各说一件事"＝同一批要数清谁念它、谁钉着它、谁在演它（2026-10-27）

- **口径①：一颗值⛔ 兼说两件事——"用户没做"与"程序没说"要各占一颗字段**。`string|false` 里那颗 `false` 既当"取消"又当"落点是假值"，于是调用方把宿主失职播成用户的动作。判据问法＝「这颗值有没有**两种**来源？」有两种就⛔ 是形状缺了一维（与 ⑤-补104「恒 null ⇄ 有真值而读者缺席」互为姊妹：那把问读者，这把问值本身）。
- **口径②：普查"谁念这句话"要按**调用形状**筛，⛔ 按文案里的词筛**。按 `已导出：{path}` 那串字筛脸，第一跑量到三张——第三张是 `src/i18n/en.ts`（那颗串在那里是翻译表的**键**）。⇒ 任何"谁用了这句话"的尺，先问「命中那一处是**作为调用点**还是**作为数据**」＝名册 1088／422 的第三副脸；筛子改细（按 `t(...)` 的调用形状）而**⛔ 放宽期望颗数**。
- **口径③：动一行之前先看有没有**自家锚**只认那一行**。`writeSites` ②′ 给每颗写盘钉一段"那一行的字面锚"；我把 Rust 那颗 `write_with_snapshot(...).map_err(...)?` 折成两行⇒锚跨行当场红。正解＝**把行合回去**（本仓另一颗同形长行是现成先例），⛔ 把锚缩短来迁就改动＝放宽自己的尺。名册 735「搬家要同批改针」的"拆行"副脸。
- **口径④：回包形状一改，假宿主・桩・注释三处都在同一批改口**。`tests/_dochost.cjs` 那颗臂、`r12-export` 自注入的 `postMessage` 桩（回裸字符串＝红在桩上而⛔ 产品上）、`vscodeApiStub.ts` 那句「必须回 false」。⇒ ⛔ 为了让桩绿而给前端加"裸字符串也接受"的兼容支（＝把刚拆开的两颗假值又缝回去）。
- **口径⑤：豁免名单只挡它声明那一维，逐颗⛔ 整串免检**。`tauriMirror`／cargo 那颗 `known` 名单原本为"两壳本来不同形"设的，桌面 `sys.selfCheck` 少一颗 `schemaVersion` 就顺着整串不等一起免检了。⇒ 登记豁免时要写下**它豁免的是哪一维**，其余维度照旧逐颗问（本批只把这条读数交给 `#193`，⛔ 顺手修）。
- **口径⑥：编号轴是尺读的**。本批起手写作 `R29A`，而那颗账尺按 `R\d+` 取批次号⇒读成历史那颗 `R29`（`closedIn` 追账当场抓红）。⇒ 新批次号要先看"取号的正则吃得下什么"，⛔ 用字母后缀去挤一条纯数字轴（名册 419 同族）。
- **读数**：见 CHANGELOG R300 末段那格（那颗主人行）。

### ⑤-补106 R301（#193 三颗收）：一张牌⛔ 替两张脸说话——回包的**键名**要按调用那一面自己那张牌交（2026-10-27）

- **口径①：一具身体两张脸时，"回包交哪个名字"是**面**的事，⛔ 本体的事**。`protocol.rs::write_text_at` 同服务 rpc 面（`path`）与 mcp 面（`uri`），旧形把 rpc 面的名字与口径原样递给 agent ⇒ 契约声明那颗键⛔ 存在＋同一颗工具在两壳两种落点话。⇒ 凡"一颗本体多张脸"，投影要长在**脸上**（这里＝`uri_form`），⛔ 让某一面替另一面说话；值口径（绝对⇄根相对）与名字⛔ 只对齐一颗。
- **口径②：豁免只挡它声明的那一维**。`registry_authorization_matches_the_contract` 那颗 `known` 名单挡的是"整串 returns 不等"，于是"少一颗声明过的键"顺着一起免检（桌面 `sys.selfCheck` 缺 `schemaVersion` 就这么活过 R198→R300）。⇒ 登记豁免要写清**它豁免哪一维**，其余维度另配一颗逐键问的尺（本批＝cargo `desktop_replies_carry_the_keys_their_cards_declare`；与 ⑤-补105 口径⑤同一课的反面兑现）。
- **口径③：把牌改细了，同批要问"回包跟着改了吗"**。`bindings.get` 的 R198 注原文就是"旧版这颗写 `bindings:object`＝比契约宽"——那次只改了话（牌），交出去的仍是裸图＝名册 413「改了话而⛔ 改那件事」第三次、⑤-补105 口径④的近亲。
- **口径④：键集尺⛔ 拿"整串相等"当"键集相等"，也⛔ 忘记自己会不会数**。新尺判据三向＝契约声明 ⊆ 真打回包／回包多出的那颗要在登记名单／牌⛔ 吹回包没有的键，外加反向"名单里每颗现在确实还在"（过期名单＝把闸养瞎）。拆分器自带三颗正件（`a:b, c:d`＝两颗・`Record<string,string>`＝一颗・`+probe` 剥标记）＝⛔ 让尺自己静默停止匹配（名册 485／411）。
- **口径⑤：方向裁决（改回包 ⇄ 改契约）按"哪一侧是承诺"判**。牌与契约在两壳已同文＝承诺已发出 ⇒ ⛔ 把契约改细去迁就实现（那等于偷偷缩小已发出的话）；只有当契约那颗本身是错的设计（如一颗键兼两义）才动契约（＝R300 那批干的事）。
- **读数**：见 CHANGELOG R301 末段那格（那颗主人行）。

### ⑤-补107 R302（#193 桌面侧收口）：一把尺的**射程名单**要落成正本档，"打不了"要是一等下落而⛔ 是跳过（2026-10-27）

- **口径①：射程名单⛔ 手打在尺里**。R301 那把尺把三颗工具名写在测试体内＝同一族缺陷只要不在名单里就照旧混过去，而登记句"⛔ 全册普查"读起来像"已经收口"。⇒ 名单落成 `shared/desktopReplyFaces.json`，尺只吃档＋由注册表现算颗数（＝⑤-补105 口径②那条"颗数挂主人"的搬用）。
- **口径②：`excluded` 必带两格——「为什么单测里打不了」＋「那颗形状由谁钉」**。只写"跳过"＝把射程收缩藏在绿底下；写了"由谁钉"才能逐颗去追那颗针在不在（本批四颗宿主面要 `AppHandle`、`sys.exec` 要真起进程，各自指向 `r163c`／`extensionHost` 的行为格）。⚠ 与"⛔ 让某颗既⛔ 被测也⛔ 在名单上"配成一颗差集对账。
- **口径③：台架⛔ 落盘时，形状尺走本体直调，⛔ 为了走桥把写盘演进 fake**。`FakeHost::write_tool` 是**故意**⛔ 落盘的（"摇头不碰盘"由盘上没文件证）；若为了让尺走 `handle_line` 而给它加一条真写分支，就把生产链路的形状改成了测试链路的形状⇒ 尺量到的是自己的假件。本批＝写面走 `direct`（直调 `protocol::write_text_at` 再过 mcp 面投影），读面才走 `bridge`（连闸与信封那一跳一起在射程里）。
- **口径④：首跑就绿的尺先当嫌疑人**。本批扩完全册一次过——按名册 485／411 的规矩补一刀变异：摘掉刚修的那颗 `schemaVersion` ⇒ 必须红、必须点名 `sys.selfCheck`、必须交出实际键集。三样齐了才算这把尺咬得住。
- **口径⑤：接手状态核查不能从本地引用推断外部无人推进**。本批历史读数＝`HEAD 371701e`、`origin/agent` 最后更新在 2026-10-20 19:02、本地领先 155 颗。R307 更正：remote-tracking 只说明本地最后所知状态；会话活动另查，实时远端未查就写未查，⛔ 据此认定没人 push。⛔ 在几十颗未提交改动的树上 pull／merge。
- **读数**：见 CHANGELOG R302 末段那格（那颗主人行）。

### ⑤-补108 R303（#193 余半）：两壳成对要找**同一协议的镜像入口**，对照件由被比那侧自己的尺钉（2026-10-27）

- **口径①：成对的定义先问"哪两扇门是同一句话的两副嗓子"**。扩展壳 `mcpBridge.ts::handleMcpLine(context, line)` 与桌面 `mcpserver.rs::handle_line(root, line, host)` 吃**同一行 wire JSON**、回**同一个信封**⇒ 把同一行喂给两边比键集才叫成对；拿一具壳的 rpc 面（`executeTool` 直接回对象）配另一具壳的 mcp 面＝自己造一副"两面同名两义"，量的还是我摆的假件。
- **口径②：跨语言那侧的真值⛔ 手抄**。桌面那一翼（名册 `mcpKeys`／`mcpEnvelope`）由 cargo 那颗尺**两向**钉住（改回包⛔ 改名册＝它先红；改名册⛔ 改回包＝它也先红）。首跑就用它一次念出六颗真值——差集**攒着一起报**（Rust 逐颗 `assert!` 会在第一颗 panic 把其余五颗的读数一起吞掉）。
- **口径③：标记要一路带到判据最后一层**。`+键`（行首＝条件支）与 `键?`（**名字尾**＝可缺席）是两副脸；旧拆串器只 trim 行首 ⇒ 带 `?` 的声明名永远对不上回包＝把我的切错报成产品缺键。新维一律自带正件（`required_return_keys("a:b, +c:d, e?:f")==["a"]`・`top_return_keys("e?:f")==["e"]`）。
- **口径④：新尺第一跑的红，先问"是产品分岔还是我的谓词"**。新加的「声明类型 ⇄ 真值那一族」按"起点 `{` 判对象"写，被 `tools:{…}[]` 当场假红（那是**数组**）；判据要认后缀 `[]`／`Record<…>`／联合 `number|null`，认不出的（枚举字面串）＝**未判定＝免判**（⛔ 拿"看起来像"下结论＝⑤-补 里 346／347 那一刀的同一族）。
- **口径⑤：这一批量到的那颗是真缺陷，裁的是"改回包"**。桌面 `sys.selfCheck` 没请求预演也交 `probe: null`，而契约写 `+probe:{…}`＝条件支（R307 更正：不把契约字段误记为桌面牌字段）——两壳因此键集分家、且交出的值⛔ 是声明那一族。修法＝缺席改回**合法缺席**（⛔ 给扩展壳补一颗恒 null 的假键＝R293 那一课回来）。
- **读数**：见 CHANGELOG R303 末段那格（那颗主人行）。

### ⑤-补109 R304（新立 #197）：把**拒绝**也摆上成对尺——句子补在通用 fold 头上，号只许一处发（2026-10-27）

- **口径①：罩住一张脸不等于罩住那张脸的对面**。R303 成对的是成功回包；agent 实际最常吃到的是 `ok:false`。同一颗非法输入两壳交回不同键（一边有 `hint`／一边有 `traceId`）此前靠逐颗偶然发现（#119・#184）⇒ 成对尺的射程要按"**调用方会读到的每一张脸**"逐张问，⛔ 按"我先看到的那张"收口。
- **口径②：修句子优先修"那颗接句子的位置"，⛔ 逐颗补文案**。桌面 handler 抬出的拒单都从同一道 fold 出去（`Err((code, message))` 那一臂），所以 `hint` 补在 fold 头上＝一颗盖住现在与将来的所有臂；补在某一臂＝下一颗新增臂照旧漏。两处的取舍不同：闸臂（缺必填／`ALLOW_CLOSED`）在闸那一拍就 return，只能各自接 `gates::hint_for`＝**仍然**吃同一颗主人，⛔ 手抄。
- **口径③：一次调用的号⛔ 许有两处发**。扩展壳此前只有执行器 `randomBytes(4)` 一处，桥那两支（读不懂信封／执行器外层意外）自己没号＝交不出 `traceId`；把那颗提出来当唯一主人（`newTraceId`）并提交审计通道。R307 更正：扩展壳异步入队，不是同步落盘；回包有号不证明账可读，必须等待入队、flush 后按号查到本次记录，还要明确未开户和 IO 失败的边界。
- **口径④：登记表现在是空的，也要算一格读数**。`diverge` 空＝七案实测同形；这条⛔ 能写成"以后可以豁免"——名字为空才说明还没用到，一旦填了每行都要带理由并由反查钉着⛔ 过期。
- **读数**：见 CHANGELOG R304 末段那格。

### ⑤-补110 R305（#197 结案）：失败面成对尺罩齐十三案——兜底句一份主人两壳读，台架复刻签名会让锚变两颗（2026-10-27）

- **口径①：失败案要进得了尺，名册得先长出「种状态」的两个旋钮**。面／档／审批／父目录／超帽这五码各停在别的拍上，不种档・不预置答案就永远打不出那一颗码；种了不**先清上一案**＝档闸案种下的档让后面每一案都先撞同一道闸（尺当场聋成一颗码）。`seed`／`approve` 两个 per-case 字段＋两翼同语义的清场步骤，是这一族的形状。
- **口径②：兜底句一份主人两壳读**。`shared/hintTable.json`（12 码＋`_default`）是「那颗码没带 hint」那支的唯一正本：桌面 `src-tauri/src/gates.rs::hint_for` 用 `include_str!` 吃它，扩展壳 `shared/hintTable.ts::hintForCode` 吃它；语义＝**下限兜底**（各闸更具体的句子照旧优先）。两壳各抄一套＝下一颗新码只补了一侧，⛔。
- **口径③：台架复刻生产签名，会把静态锚复刻成两颗**。`every_registry_tool_has_a_dispatch_arm` 数的是「TauriHost 完整签名文本恰出现一颗」；测试台架 FacesHost 照抄那段签名 ⇒ 锚点两颗＝尺红，而生产域一点没坏。这一族的红先问「锚被谁复刻了」再动手（本批选让台架刻意差一截：实参名 `t`／`a`＋注释写明防未来「清理」），⛔ 先改生产。
- **口径④：配不齐的对照要照实登**。VALUE_REJECTED（只在 rpc 面键值验写出现）与 HANDLER_ERROR（执行器意外兜底）没有两壳同线样本可摆＝写「不配对」进账，⛔ 为了「全码配齐」这句话去摆拍样本。
- **读数**：见 CHANGELOG R305 末段那格。

### ⑤-补111 R306（#193 余四格收三格）：成对尺罩进写面与预演那一拍——条件支在场那一格要按全声明列豁免，两份排除名单互为证人（2026-10-27）

- **口径①：写面进成对尺，走生产写臂而⛔ 直调本体**。`fs.writeTextFile` 旧形 `direct`（直调 `write_text_at` 再手过 `uri_form`）拿不到 wire 信封＝两翼来源不同层，拿它配对等于拿两副假件互相当证据；升 `bridge` 的关键是台架宿主 FacesHost 的 `write_tool` 接**生产** `write_text_tool`（审批预置点头）＝闸与信封那一跳都进射程，且⛔ 在台架养出第二套写面（R305 ⑤-补110 口径③同一族）。旧 direct 臂删——账清了的死路留在尺里就是没人走的分支。
- **口径②：条件支「在场」的那一格，豁免要按全声明列算**。`bad_extras` 旧形只按**必带列**豁免登记外键：`+probe:{…}` 是条件支，probe 那一发真打时 probe 在场＝合规，旧形却把它报成「登记外的键」——那一发永远打不了绿的。修＝豁免列从必带改**全声明**（必带＋条件支）：在场即声明过，R307 反例推翻了原句「在场时必是声明那一族」：旧顶层联合切分把 probe 内部竖线也拆开，null 因此能绿；修复见⑤-补112，嵌套字段仍未逐键检查。
- **口径③：同一颗工具的第二种请求形＝名册 `variants`，⛔ 混进基础那发的读数**。请求预演那一拍（`sys.selfCheck` 的 probe）与不请求那一拍是**两格不同的回包**（条件支在场/缺席）：各自 args＋各自 mcpKeys/mcpEnvelope、单独一发真打与两向对账——并成一发＝两格证据并成一格，缺哪格都看不出来。
- **口径④：两份排除名单只做 ID 单向包含检查**。桌面名册 `extPair`≠true 的每颗必在扩展壳 `contractReturns` 的 EXCLUDED 在册。R307 更正：两处都可表示「未在本档测试」，不是宿主永远造不出；尺能抓住扩展侧遗漏桌面仍排除的 ID，不能保证任意一侧摘名都会红，更不验证理由真假或替代行为测试。
- **读数**：见 CHANGELOG R306 末段那格。

### ⑤-补112 R307：回包号要配得到账，类型尺先证自己不放过坏值（2026-10-28）

- **号与账分开验**：traceId 在场只是字段形状。两壳逐案读回唯一同号审计，再核 subject/channel/verdict；扩展壳先等入队再 flush。handler 带来的旧号不能替本次执行器发号。
- **诊断不复制原文**：JSON 解析异常可能带请求片段；桥的非法 JSON 和执行器外层兜底只交安全诊断，Rust 可保留行列数字。此处不承诺普通 handler 所有错误文本已全域脱敏。
- **拒绝业务写入不等于零落盘**：审计与夹具种档仍会写；通道未开户和 IO 失败不能由成功读回的用例代证。
- **联合只拆顶层**：对象字段里的枚举竖线不是外层分支；先用真实 probe 声明喂 null、数字、数组，再用字面枚举喂非法成员。TS 的枚举识别也须正件，不能让识别恒空变成跳过验证。
- **覆盖按身份核，不靠凑数**：重复 ID 必拒；probe 基础请求与变体、fs.writeTextFile 写面必须点名在场。成功面 extras/diverge 等于基础与变体的实际方向差集并集；失败面豁免同样反查过期。
- **排除理由要区分入口与辅助函数**：一具壳的 rpc 行为测试不能冒充另一具壳的桥回包证据；未接 AppHandle 路径不能说成无法测试，也不为测试另造一套生产实现。
- **读数与边界**：见 CHANGELOG R307；顶层值族与字面枚举不是嵌套字段全验，直调桥入口不是完整真宿主验收。

### ⑤-补113 R308（#193 余最后一格）：成对尺要打进**人面那张脸**，抽执行体⛔ 是把闸搬到测试里（2026-10-28）

- **两条线⛔ 是同一条**：mcp 桥（`{id,tool,args}`→`{id,ok,result}`）与 webview RPC（`{vvh:'req',method,args}`→`{vvh:'res',id,ok,data}`）共用闸与账，回包却是两张脸。R302～R306 三把尺全压在桥那一侧；桌面每天跑的是 RPC 那一侧。静态方法名对账⛔ 覆盖键集（R301 那笔 `path`⇄`uri` 就是名字都对而形状分家）。⇒ 每一张脸要自己的成对尺，且两翼要吃**同一颗请求**、走各自那侧的**生产入口**（`dispatchAndReply` ⇄ `rpc_reply`）。
- **抽执行体的唯一正当形状**：门禁→dispatch→账→信封留在同一颗函数里，测试直接打它；只有拿 `AppHandle`/`State` 的宿主动作经函数指针注入，生产当场执行原函数。⛔ 在测试里复刻一段 fold／gate／log（那是第二真源），也⛔ 为覆盖把整张方法表泛型化。那颗回调被调到＝红＝**不许拿假 `Ok` 冒充「原生窗口已验」**。
- **键集比到顶层，下落与号要同时比**：同一颗非法输入两壳都⛔ 点头且同码，才算形状配上——只比键集会把「两边都报错但报不同错」读成合格。`trace` 这类条件键的裁法看**读者**：扩展壳成功支⛔ 带号那半颗已被 `extensionHost` 逐字钉住，硬抹平＝拆真针去迁就名册。
- **台架的缺席⛔ 等于产品的分岔**：首跑报 `getConfig` 少一颗 `editorFontSize`，实为假宿主没答 `editor.fontSize`（真宿主会给）。先问「这颗缺席是谁造成的」再决定是改产品还是补输入；补完要在名册写清两壳**值的权威**本就不同（宿主字号 ⇄ 桌面恒 null），⛔ 把补出来的对称当已证一致。
- **射程要写成会红的册子**：⛔ 摆得出的臂逐颗点名带理由，并与名册正本（`RPC_METHODS`）两向对账——加一颗方法而这边⛔ 表态＝当场红；名单过期也红。散文里那句「共 N 颗」迟早会漂，颗数由尺现数。
- **读数与边界**：见 CHANGELOG R308。真 Tauri IPC 注册、`emit` 送达、notInScope 那批臂的成功支（真起窗／真写盘／真 spawn）仍欠；闸②③在两壳的**读取时机**本就分岔（#174），那条线归 #195 逐颗定裁。

### ⑤-补114 R309（#198 立・同批结案）：一具壳有闸⛔ 等于另一具壳有闸——放开姿态要**在场**点过头（2026-10-28）

- **缺陷的形状**：闸的清单写得齐全（通用四道＋「可执行文件⛔ 从线上来」），但它问的⛔ 是「这颗放开姿态是谁点的」。桌面后端优先级里有一条「**工程档点名的**」，而那份 `.vscode/settings.json` 跟着工程走（克隆／下载来的仓带得动它）⇒ 一颗「改动全自动同意、且⛔ 接我们的桥」的后端，可以被一颗我没打开过的档选好，第一次按「跑」就直起。
- **为什么兼容壳那道不算等价物**：扩展壳那一发撞的是工作区信任闸（未信任文件夹连 `agentConfig`/`agentRun` 都只回 `NOT_APPROVED`）。主发货形态⛔ 那颗概念 ⇒ **同一发在两壳一种下落**＝§4 老纪律反面。产品以 Tauri 为唯一形态时，这种"另一具壳关得住"的作保⛔ 成立。
- **三种诱人而⛔ 用的修法**：静默回落有闸后端（＝用户点的与他得到的分家，#115 后半的反例）・每轮追问（＝正常路径多一步，他那条「⛔ 请确认外部程序」的规矩）・只在文档写一句「注意 aider 是自动同意」（＝把安全决定交给读者注意力，#132 那一族）。落地的裁法＝**放开＋本窗口没人亲手选过＝⛔ 起**，并把就地可点的去处写进拒单那句。
- **闸要钉调用点**：判据写成纯函数好测，但「定义了＋被测过」⛔ 等于「接上了」——`tauriMirror` 那根新针钉的是 `run()` 里那颗 `if`，判据被删调用当场红（R296「声明得出／⛔ 生产者」同一族）。搬动实现＝同批改指它的所有旧针并重数红名（名册 735）。
- **读数与边界**：见 CHANGELOG R308／R309 与交接 §8FM。拒起那一发的**屏幕下落**（error 事件在 ChatPanel 怎么渲染・账上那行位置）＝真机点验欠一格；`agentConfig` 那颗信任闸的两壳分岔⛔ 在本刀射程，归 #195。

### ⑤-补115 R310（#199 立・同批结案）：屏幕上说过的那句「给了多大面」，账上要能读回来（2026-10-28）

- **缺的是那一维，不是那一行**：桌面每轮起进程前都朝屏幕推了一句姿态话术（后端・权限档・有没有闸・原生写工具），但他⛔ 落账。事后问「那一轮到底给了多大面」，只有内存里那句和一颗 `agentRun` 的开跑行——**说过＝没说过**在这一维等价。兼容壳那边同一条话本来就落账，于是又一处「一壳有证・一壳无痕」。
- **补账要复用主人，⛔ 另造本账**：走 `audit::log`／`log_ref` 同一条落盘路径（同一颗 `configHash`・同一颗目录・同一套三颗失败脸留痕），⛔ 为姿态另开一张 jsonl。开新 API 的那条线是 `ref` 列：`tool` 那格已被「这一发是哪个方法」占住，把 `agentRun` 再写成 `agent.posture`＝同一发两颗身份，读账的人分不清哪行是闸、哪行是面。
- **句子只许一个出处**：两壳那句 note 用同一条形状串起来（`backend=… mode=… gated=… nativeTools=…`），⛔ 手抄第二遍；未知权限档那句「⛔ 认识」由同一颗函数抬出。⚠ 这一维⛔ 靠读码保证——`tauriMirror` 钉的是**字面量整串**＋**调用点**，漂一个词或摘掉那次调用都红。
- **⛔ 把「一行」读成「一套证据」**：这行记的是**真起进程那一拍**的面；被 R309 那道拒掉的那发起不了进程，落的是 `NOT_APPROVED` 那行。两行各证各的下落，⛔ 拿姿态行去补拒起的账，也⛔ 因为两行都在就说「屏幕与账同源」——那要真机读回才算。
- **读数与边界**：见 CHANGELOG R310 与交接 §8FN。这里量的是账的形状与当场落盘（cargo 那一臂真读 `.vv/audit` 那行回来核对 tool/ref/subject/channel/note）；⛔ 证明屏幕那句与账上那句逐字相同，也⛔ 代替真机点验。

### ⑤-补116 R311（#195 改口径）：分类判据里那颗词的**生产者**没数过＝尺会把"有入口"读成"没入口"，而摘标记会打死真路径（2026-10-28）

- **犯的是判据自己**：R296 那把尺按"名字配对"认入口（`ref` ⇄ 注册命令 id、尾名 ⇄ 桌面臂），于是**换一条真存在的路它看不见**——扩展壳自己的面板与树命令 handler 直接 `executeTool(ctx, CALLER_UI, 'bindings.get')` 打那颗 id。名字都不匹配，名册就写下「⛔ 入口」。**"⛔ 有 X"那句反面陈述会随实现过期**（名册 849 那一课）在这里的第二副脸＝它从一开始就⛔ 问过生产者。
- **可达性要问三环，⛔ 只问两环**：R261／#180 给 `cli` 定过「声明得出／闸认得／⛔ 生产者」；同一把尺反过来问 `ui` 就露馅——`ui` 既有声明也有闸，**生产者就在扩展壳里**（那颗端点的调用点是产品代码）。⇒ 凡按某个标记做"这颗能不能给人用"的判语，先问**谁拿这个名字真打过枪**（形状匹配认得出入口，也认不出入口）。
- **假判语的最坏后果⛔ 是文档难看，是下一步**：#195 那条待裁项写的就是"逐颗定摘标记还是补入口"。照当年那份读数去摘，闸② `canSurface` 当场把正在工作的 UI 路径拒成 `SURFACE_DENIED`＝**一次清理动作造成真回归**，而全仓⛔ 一把尺盯"被 `ui` 端点调着的颗必带 `ui`"。⇒ 本批落那颗**下限针**（格⑥），并把调用点抽成名册可核对的第三层。
- **调用点由尺自己抽，⛔ 按名字在场发放行**：只认可执行形状 `executeTool(<ctx>, CALLER_UI, '<id>')`（抹掉"注释里也写着那颗 id"那一族假阳性）；每颗带调用点的档必须归到「产品 UI」或「真机套件」一档（新档拿这颗端点打枪＝当场红在归属格），真机套件那档**⛔ 算人类入口**——那是我的腿，把它当入口＝把验收当产品。
- **名册里两张表可以说相反的话**：同一颗 id 既进 `扩展壳UI入口` 又留在 `无入口`＝一份名册两句谎；格⑦钉互斥＋两向等式＋**证据句里那颗档要真含调用点**（写 `bindingPanel.ts:50` 就得在那颗档里读得到，编不出来）。
- **边界（照实登）**：本批改的是**尺与名册的口径**，⛔ 动契约・⛔ 动闸・⛔ 动产品代码；#195 的逐颗定裁照旧开放，射程从当年那批收窄到真⛔ 入口那批（颗数由尺现数）。桌面⛔ 任何调用方拿 `ui` 问过闸②（格⑧反钉＋两颗正件），所以"给人用"在主发货形态仍只由 `rpc` 那条线兑现。
- **读数与边界**：见 CHANGELOG R311 与交接 §8FO。四臂变异各红在自己那一格（摘标记→格⑥⑦／归属换档→格⑤／名册摘登记→格⑦／桌面凭空加一颗 ui 端点调用→格⑧），还原后三档 sha 与原件相等。

### ⑤-补117 R312（#194 结案）：顺序尺钉得住「谁先谁后」，钉不住「那一发真存在过」——抢盘那一拍要有**正件＋对照臂**的活闸（2026-10-28）

- **欠的是行为而⛔ 是规则**：R297 的修法（退回起手先 `clearTimeout`）当时配的是静态顺序尺，那句欠账在册上写了三批：「没人在真浏览器里于 300ms 窗口内点过那颗按钮」。顺序尺能证「掐排在发枪之前」，证⛔ 两件事——① 那一刻真有一发被排着（否则掐的是空气）・② 掐完之后正常自动保存照旧工作（否则＝为了这一拍把功能掐死）。
- **窗口⛔ 靠两次点击去赌**：把「放一颗门」与「点退回」塞进**同一次** `page.evaluate`，两拍之间只剩微秒（现读 `dt`＝14／27ms）；面板要在放置**之前**开好——`listSnapshots` 那一趟往返会把整个 300ms 吃掉（我第一版就是栽在「现场压根摆不出」：清单里没有那颗行）。
- **夹具⛔ 新造，先问那条出口是不是同一颗**：欠账原文说「要先有可拖的夹具」，但真正要紧的是**谁排了那一发**。现读 `src/doc/DocApp.tsx` 的 `debounceRef.current = setTimeout(` 全档只一处⇒ 放一颗门与拖一颗门共用同一颗排程出口，用前者就量到同一拍；「拖」那一支的几何本身⛔ 在本刀射程（照实登记，⛔ 冒充覆盖）。
- **对照臂是正件的一半**：[20]（同动作、⛔ 点退回⇒那一发照旧落盘）缺了它，[19] 的绿分不清「掐住了」与「那一发从没排上过」＝静默 vacuous（R293 那课「正件自己也要问它坏时响吗」的同一副形状）。
- **期望值一律由盘上现读**：退回去该是哪份正文，从假盘 `.vv/snapshots/<seq>/<doc>` 那颗槽取；「那一发没落地」读的是 `lastEdit` 里⛔ 出现那颗部件（⛔ 只比 `edits` 颗数——颗数会把「退回自己写的那一发」也算进去＝两种相反下落读数相同那一族，名册 480）。
- **变异要红在闸而⛔ 在夹具**：把 `beforeRestore` 掏空 ⇒ [19] 红句直接说出失败模式的名字（「动作成功又被撤销」）而 [20] 照旧绿；还原按 sha 复称。
- **读数与边界**：见 CHANGELOG R312 与交接 §8FP（活闸 `node tests/r154-dochost-persist-gate.cjs` 24 PASS / 0 FAIL）。真人手点那一格仍挂在 §6 点验单（浏览器腿吃的是假宿主）。

### ⑤-补118 R313（#196 结案）：按名字形状的普查⛔ 是普查——把「晚一拍才接」那族落成 AST 判据，并让"判不出"那一列会红（2026-10-28）

- **形状判据的越权是结构问题，⛔ 是准头问题**：R298 那把筛子按「const 某名 + P」找同类落点＝用**命名的巧合**代替**语义**。它⛔ 命中意味着「没找到」而⛔ 意味着「没有」；改一个变量名就消失的那条红线⛔ 是红线（名册 1088／864 那一族的终点站）。⇒ 判据要吃三件结构事：创建与 await 的**先后**、创建式里**有没有失败分支**、链上**有没有兜过**。
- **正件必须用"已知坏过的那一副"**：普查交零颗时，唯一的证据是**把历史缺陷的形状喂回同一颗判据还响**（本档①格＝R298 那副两步接法，两颗都须被抓住）。我第一版没这条⇒ 它交 0，我以为全仓干净；实际是**只从 children 下探、⛔ 过创建式自己**，最外层那颗 `.then` 永远看不见（名册 809「数东西的尺要在已知非零的档上非零」的第四次）。
- **"判不出"要交成一列并断言为空**：跨文件的 callee 解析不到＝async 与否判不出。第一版⛔ 报（跳过）＝把射程外套现成绿；现在交进 `射程外` 那列并断言它为空⇒ 新样本冒出来就红，由人决定「改进判据」还是「点名放行」（名册 1055／953「在册⛔ 可达要逐颗问」同维）。
- **合规形状要按语义认，⛔ 按关键字**：`.then(成, 败)` 是本仓那颗适配器写法，最初⛔ 被当兜过⇒ 会把 R298 的**修法**判成本族、还会把「跨文件」那列灌水。`await Promise.all([a, b])` 同理放行＝combinator 创建当场就给两颗输入挂了反应，⛔ 存在无主窗口（这一维靠读语义撑，⛔ 靠跑批）。
- **超时⛔ 是判据坏，也⛔ 靠调大它蒙过去**：普查格首跑 `Test timed out in 5000ms`——我为每颗变量整档重扫一次 await（O(n²)）。修＝**先一次收集全档 await 位置**再按名查（558ms）。⚠ 长跑里"慢"与"错"两种症状相同，先量自己的那跑再归因。
- **读数与边界**：见 CHANGELOG R313 与交接 §8FQ（语料 79 颗档・命中零颗・射程外零颗；变异臂把 `toolsShell.ts::probeRollback` 回位成老写法⇒普查格红并点名那颗，还原按 sha 复称）。真机那一跑仍归 #177 那条 `sys.exec` 点验。

### ⑤-补119 R314（新立 #200）：说明书写到第几层，闸就得跟到第几层——schema 的**嵌套** `type` 两壳都⛔ 验（2026-10-28）

- **先问现成的尺比到哪一层，再造新尺**：这一维我先是自行派了两把抓取（正则一把・一次性 AST 一把），两把互相矛盾、也与仓里既有那颗尺不符。⇒ **自制探针⛔ 是证据**（名册 736 那一课），停下来问「仓里管这颗的尺读到哪一层」——答案就写在 `argTypesRoster` 卷首：「只比顶层」。省掉的是一把会常年交假数的第二尺。
- **"声明"与"执行"之间那一层没人接＝说明书在指一条不存在的门**：`sys.describeTool` 与 `API_REFERENCE.md` 把**整份** schema 交给调用方，两壳那颗形状闸却都只读顶层（扩展壳 `def.schema.properties`・桌面 `check_arg_types` 的扁平名册）⇒ 递 `items[].line:"17"` 这类坏形状今天⛔ 被拦，坏值直接进 handler。这颗尺（`argTypesRoster` ⑤）把"欠多少颗"钉成现读数，⛔ 手打。
- **安全味最重的一颗**：`agentConfig.config.command`——#139 已裁定可执行文件由固定表决定、⛔ 从线上来，schema 里那颗键还留着＝向 agent 继续点名一条已被关掉的入口。**修法⛔ 是把它从 schema 里抹掉来"对齐"**（那是把说明书写得更少而⛔ 把闸补齐，正是本项目一直在清的相反方向）；要补的是两壳同一颗**递归**形状闸，判据收进既有那颗主人 `argTypeOk`（三条线一颗尺，⛔ 第二份抄本）。
- **反钉要写成会过期的一句**：那颗格同时断言「这些嵌套键⛔ 许出现在顶层名册里」——一旦将来它们真被顶层闸管住，本格当场红并说「#200 那句过期」＝**自我撤销式判据**（R296「⛔ 有 X」那句反面陈述会随实现过期 的另一副脸：这次把过期做成会响的一格）。
- **手改文件的规矩又破了一次（记档）**：我用 python 修剪那颗尺档，把**已存在的一格整段吞掉**——vitest 照绿，是根 `pnpm build` 的 TS6133（那颗 import 变未用）才露馅。⇒ ① 改文件一律 `Edit`/`Write`；② 修剪完要拿 `git diff` 数「删了什么」，⛔ 拿"跑测全绿"当"没删掉东西"的证据（名册 428／471 那一族再犯）。
- **读数与边界**：见 CHANGELOG R314 与交接 §8FR（颗数与名单由 `argTypesRoster` ⑤ 现数；#200 的**产品那一半**未动＝两壳递归验＋名册形状，排 #193 之后）。本批只落尺与账，⛔ 动产品代码。

### ⑤-补120 R315（#200 结案）：把一层「只声明」补成真判据＝同批要逐颗问「那一层原本由谁答」（2026-10-28）

- **口径①：「哪一层先答」是读数而⛔ 是假设**。通用闸往下走一层之后，实现体自己那颗嵌套形状检查（`needStr`／`optStr`／Rust `arg_str_or` 的类型支）就**抢不到了**——全量跑批里 `extensionHost` 那一格当场红（旧断言等的是实现体那句「的 `key` 要字符串，交来数字」，现在交回的是闸那句 `实参类型不合：items[].key`）。⇒ 补一层判据的那一批，必须把**原有说法的证人**逐颗问一遍归属；跑之前我不知道哪一层先答，也没把这句话当已测写进任何文档（名册「⛔ 拿预写的诊断当读数」那一族）。
- **口径②：路径词法只许一颗主人**。执行闸・那张名册・成对尺三处各拼一次字符串＝同一颗错交出三种话（`key`／`items.key`／`items[0].key`）。⇒ 词法住 `shared/apiProbe.ts`（`declaredTypePaths` 与 `badTypePaths` 走同一层，`config.model`／`items[].name`），Rust 与尺各镜像它；⛔ 再造第二张册（旧册的**值形状没动**，只是键允许带点＝桌面那条线的读者一处改，改错当场红）。
- **口径③：「⛔ 带下标」要说出付掉了什么**。报第几颗元对调试有用，但同一份输入在两壳・在两跑可能交出不同句子，账⛔ 能并读、反钉⛔ 好写。⇒ 折法＝路径去重（`items[].name` 一条），坏值由哪一颗元带出来的留给实现体与账上的 `argsDigest` 去说。
- **口径④：先加深等式、后补名册＝省掉一次变异台架**。把 ①②③ 那颗成对判据改成比整条路径而名册还没补那 15 颗时，它当场红并逐颗点名——这就是它咬合「册漏嵌套」那一维的证据（⛔ 事后用「应该会红」叙述：那次红的名单我照读了，也正是它成为落盘的在册读数）。
- **口径⑤：「⛔ 往里钻」是给报错用的，⛔ 是给覆盖率用的**。`{config:42}` 只报 `config`，⛔ 同时报 `config.model`——一次只说真正坏的那一层，否则调用方会去改一颗本来没坏的键（与 #100／#145「归责要说准」同族）。这条在三处都有钉：TS 那颗尺・Rust 新格・桌面 `agentConfig` 那一档。
- **读数**：见 CHANGELOG R315（cargo 153/153・三档定向 282/282・在册那 15 颗由尺现数；⛔ 动契约・⛔ 动 schema・⛔ 提交）。

### ⑤-补121 R316：读账的证人自己得先会"开户"——两跑红都归我的仪器，⛔ 产品（2026-10-28）

- **口径①：往一颗只读屏幕与盘的格里加"读账"那一维＝同批要把它搬进"已开户"的工程**。`apiAudit.auditToolCall` 头上写着 `if (!await vvReady(context)) return`——没有 `.vv/` 的工程里**一行都⛔ 落**（设计如此），所以旧版那颗 #134 格（只看回包与画布）从没碰过这一层。我第一版直接在原格上加账断言 ⇒ 量到的是"文件是空的"。⇒ 新维要落进旧格，先问**旧格的夹具满不满足新维的前置**（这里是开户＋那条线开着）；照仓里已绿的邻格抄前置，比自造一套便宜且不脆。
- **口径②：fire-and-forget 的账，flush 之前要等那一拍**。邻那颗格写得很明白：`await new Promise(r => setTimeout(r, 5))`「审计 fire-and-forget：等入缓冲再收」。我省了那一拍 ⇒ `Unexpected end of JSON input`（空文件被 `trim().split('\n')` 切成一颗空串再 `JSON.parse`）。⚠ 顺带一条：读 JSONL 用 `.split('\n').filter(Boolean)` 而⛔ `.trim().split('\n')`——后者把"整档是空"读成"有一行坏 JSON"，报错形状会把**没数据**说成**数据坏**（与名册 456/458「量外部状态⛔ 有读不到分支」同族）。
- **口径③：⛔ 变异臂的那一批，就要把"咬合证据是结构性的"写死**。本批的正件是"改前该支零 `auditToolCall`＋改后账上两行"，而我第二跑量到的"0 行"**不同因**（是没开户，⛔ 是没上账）⇒ 文档里两处分开写，⛔ 拿前者冒充后者（与名册「⛔ 把'我这轮跑过 X'当'我证得了 X'」同一颗规矩）。
- **口径④：一条⛔ 过通用闸的线，两壳同话只能逐支对**。`doc` 通道⛔ 走 `executeTool`（闸②前半自己问），所以必填／形状／进账这三维都⛔ 会被通用闸顺手带上——本批就是三维里"进账"那一维的空缺被逐支读出来（桌面记、扩展壳只弹 toast）。⛔ 用"这条线有闸"推"这条线的账齐"。
- **读数**：见 CHANGELOG R316（`pnpm ext:check` rc=0・定向 1/1・全量 917/917・两格负读数照实登：`API_REFERENCE` 那句仍然真・坏信封两壳都⛔ 折空串）。

### ⑤-补122 R318（#193 ①写盘族）：射程排除是欠账清单而⛔ 免检牌——排除理由会随架构漂移过期；回包成 null 也是一张要成对的脸（2026-10-28）

- **口径①：「要 State」那类排除理由，在共用执行体拿到 root 那一刻就过期**。R308 名册把七臂排除在成对射程外，理由是「写盘要 State」；R318 普查量出生产 `vvh_request` 交进 `rpc_reply` 的 root 就是 `project_root(state)` ⇒ State 壳是纯转发（零行为差），dispatch 化 root 直调后成功支真写盘/真读盘两壳成对。⇒ `notInScope` 每行是一颗**待办**（等一条让它过期的架构改动），⛔ 永久豁免；理由句里写依赖（「要 State」）的好处是重审时能机械判——这条还成立吗（GATE_LAYERS ⑤ 那条「豁免要自带声明」的推论）。
- **口径②：两壳同交 null 也是成对——「漏验＝绿」是假绿**。`publishProblems`／`appendOutput` 两案 data 恒 null：若尺只比键集，`deskData` 空列＋data null 天然过 ⇒ 尺量了「都没说」而冒充「说的一致」。⇒ 新族 `dataShape:"null"`：两翼都**显式**断言 data 真 null（cargo `is_null`・vitest `out.data === null`），同批给非 null 成功案补「data 该是对象」的显式断言——一维的判据要写在**值域**上，⛔ 写在「差集为空」的副作用上。
- **口径③：键级偏的方向照 R301 裁（改回包对齐牌），但先问「有没有人读那颗数」**。桌面 `appendOutput` 旧交 `{written}`：契约/扩展壳/webview 类型全写 null 且无调用方读过 ⇒ 单方偏离，改回包；扩展壳 `restoreSnapshot` 少交契约声明的 `path`（webview 侧类型早写着）⇒ 补键；`compileLogSnapshot` 的 `note`＝扩展壳真话（R202/#159）⇒ 登 diverge 而⛔ 抹平。同一批三颗键三种裁法，判据都是「契约＋读者面」，⛔ 是「看起来更整齐」。
- **读数**：见 CHANGELOG R318（vitest 917/917・cargo 153/153・`build`／`ext:check` rc=0・api:doc 零漂移；its 颗数不动＝尺数据驱动，名册 13→20 案靠 `cases` 驱动）。


### ⑤-补123 R319（#193 ②回包嵌套）：顶层键集成对≠嵌套键集成对——嵌套那维要真走到那颗对象再比；「没说」的归一语义住在折叠层管值，管不到 wire 上的键在场（2026-10-28）

- **口径①：新维度＝新路径，⛔ 在旧判据上加例外**。回包嵌套键集此前零尺：折叠层成对（hostConfigFixtures）的比较语义是「没说」dialect——``expect:null`` 在 cargo 走路径索引（省键与 null 同归 ``is_null``）、在 TS 断 undefined——两翼在那一层**天生**量不到键在场性。名册新维 ``deskNested``（点路径→键集・``path[]``＝数组元素）把判据写在**装配后的 wire 脸**上，与折叠层分层而⛔ 重复（R319 与 hostConfigFixtures 各量一层）。
- **口径②：``[]`` 那族⛔ 空数组过闸**。数组元素键集若容许空数组，种档没种出元素也绿＝「漏验＝绿」那族；两翼都断言数组真非空才比元素（dataShape:null 族的嵌套版同一条理：一维的判据写在值域上，⛔ 写在「差集为空」的副作用上）。
- **口径③：嵌套分岔的裁法照旧问「谁在说谎」，两个方向都裁过**。桌面 ``compile.topModule``／``yosysOptions`` 未设恒交 null 在场——契约 ``?:string``・webview 类型・扩展壳三方同读「省键」⇒ 桌面单方旧脸，R301 方向改桌面（fold 默认跳过 blank_unset 插值，真设了值才落键）；反过来 ``agent.allowShell``＝两壳都交而契约欠声明 ⇒ 补契约（getConfig／updateConfig 共用 returns 同批）。同刀两颗偏两个方向，判据都是「契约＋读者面」，⛔ 是「往哪边抹更省事」。
- **读数**：见 CHANGELOG R319（vitest 917/917・cargo 153/153・``build``／``ext:check`` rc=0・api:doc 零漂移；its 颗数不动＝尺数据驱动，名册 20→22 案靠 ``cases`` 驱动）。

### ⑤-补124 R320（#193 ①第二批·写盘族四臂）：推送拆成回调后「写完必推」自己要有一维证人（写完静默＝R167b 重演）；值即形状的臂别拿键集冒充；配对⛔ 成为松闸的理由——审批那一拍预置点头而不是放行（2026-10-28）

- **口径①：「写完必推」是成功支的一半，⛔ 是回包的装饰**。写盘族四臂的推送半（emit ``configChanged``/``bindingsChanged``＋``push_siblings``）拆成 ``push: &dyn Fn(&str)`` 回调后，cargo 尺带 push 记录器逐案断言 op 序列（``deskPush`` 两向对）——R167b 那颗事故（壳溶解顺手把推送丢了）的形状就是「回包绿、推送静默」，这一维专抓它。⚠ **桌面翼单侧纪律**：扩展壳的推送走 watcher/sinks（vitest 翼不可观测），⛔ 在那翼冒充成对脸——单侧有尺好过两侧都瞎。
- **口径②：值即形状的臂（``dataShape:"array"/"string"``），键集那一维天生聋**。copyToSandbox/importLegacyData 回字符串数组、setDocBindings 回字符串——没有顶层键集可比；判据写在值上（``deskDataExact`` 保序逐字两向），数组案断非空字符串列、字符串案连 ``''`` 也是真话（无名文档那张脸）。两翼的尺都显式比，缺 ``deskDataExact``＝「⛔ 漏验」红——⛔ 靠 deskData 空列的副作用放行。
- **口径③：配对撞上安全闸时，裁的是**测试姿势**而⛔ 是闸**。``host.importLegacyData`` 契约 ``requiresApproval:true``——扩展壳 rpc 线被闸④拦（``NOT_APPROVED``＝realSuite 钉着的设计行为），桌面 rpc 线无审批闸。裁成 ``extModal`` 预置点头（R306 ``modalChoice`` 先例）：弹窗那一拍的分岔由它自己的尺（realSuite D1/D2＋approvalFacts）钉着，本册配**过闸后**的回包脸；isOwnUi 豁免三条件是 R167d 刻意收的，⛔ 为配对松它。自证两向：写了 ``extModal`` 而契约 false＝养瞎键；契约 true 而成功案⛔ 点头＝先红点名。
- **口径④：失败信封的 ``hint`` 键也是成对的脸**。桌面失败信封恒带 ``gates::hint_for``；扩展壳臂抛两参 ``ToolError`` 不带 hint ⇒ 键集分岔当场量到（updateConfig 三抛）。补法＝arm 具体句（needStr/needArray 先例），桌面下限表照旧兜底——两壳各闸更具体句照旧优先（hintTable 的 _说明 早写着）。
- **读数**：见 CHANGELOG R320（vitest 917/917・cargo 153/153・``build``／``ext:check`` rc=0・api:doc 零漂移；名册 22→32 案・``notInScope`` 10→6）。

### ⑤-补125 R321（#193 ①第三批·闸前拒单）：真起窗/spawn 那族的拒单皮不靠真机——必填闸排在宿主动作之前＝拒单可成对；必填表空的臂连这片皮都没有，照实留在 notInScope（2026-10-28）

- **口径①：「成功支要真机」⛔ 淹没「拒单支可单测」**。真起窗/spawn 四臂（saveExportFile/jumpToSource/agentRun/openDoc）的必填表非空，缺必填在两壳都在摸到窗/进程之前拒（桌面 ``gate_rpc``→``check_required``・扩展壳 ``executeTool`` 必填闸，硬序同源）——拒单那一支两壳成对而成功支照旧真机。先例＝newDoc 那颗（R308 起就在册），本批把这条路修进真起窗那族。desktop 回调被摸到＝cargo 当场红 ⇒ 闸前拒单案顺带证明**拒单真的先于宿主动作**（⛔ 用假 Ok 糊「原生窗口已验」那条禁令还站着）。
- **口径②：notInScope 的理由要跟着必填表走**。revealLastExport／agentConfig 必填表空＝闸放行后直达臂，连闸前拒单这片皮都摆不出——留在 notInScope 且理由写明这层（「必填表空，闸放行后直达臂」），⛔ 让读者以为还有一片没试的拒单皮。
- **口径③：纯名册批是数据驱动尺的红利，⛔ 是省验证的借口**。两翼的尺都吃同一份名册（vitest 走 ``dispatchAndReply``、cargo 走 ``rpc_reply``），加案零测试代码改动——但验证链照跑全量（vitest 917・cargo 153・build/ext:check・api:doc），首跑全绿照实登「零分岔」（闸本就成对＝R200 束2 硬序＋apiRequired⇄RPC_SCHEMAS 对账的既成果实，本批只是把覆盖伸进去）。
- **读数**：见 CHANGELOG R321（vitest 917/917・cargo 153/153・``build``／``ext:check`` rc=0・api:doc 零漂移；名册 32→36 案・``notInScope`` 6→2）。

### ⑤-补126 R322（#195 ui 宣称与可达入口逐颗定裁）：宣称层的标记⛔ 靠胆量动——三声称层全绿的尺站着才敢摘；给测试腿换 caller 前先查那颗 caller 的**真放行表**（默认关的总闸＋只许关的 overlay＝cli 证伪）；requiresApproval 颗配非交互 caller＝把 NOT_APPROVED 误读成 BAD_ARGS（2026-10-28）

- **口径①：「标了 ui」是一张可兑现的宣称，摘/留都要证人**。R296/R311 先把尺立齐（三颗声称层＋下限针＋八格），R322 才落裁——顺序⛔ 反：尺没站住就动标记，摘完连「谁当场红」都不知道。裁毕后 ``无入口`` 册清空＝**常态**而非失职：它再长出条目＝有人标了 ui 而⛔ 入口又⛔ 说理由，格③当场红——空册是活着的哨，⛔ 是废弃的表。
- **口径②：换 caller 腿之前，先读那颗 caller 要过的每一道闸的**生产真相**，⛔ 从词表推**。cli-caller 方案证伪全程：``surfacesGlobal.cli`` 默认 false（契约默认档）＋overlay ``surfacesGlobal`` **只许关**（``apiOverlay.ts`` 只折 false，想开写不进）⇒ cli caller 一律 SURFACE_DENIED——词表里有 ``cli`` ⛔ 等于生产里开得进来。真闸探针要选**那一刻真的对谁都关着**的面（R322 的裁法：seed 关 rpc＋问 rpc 面），「真闸半」与「预演半」才同一发两读数。
- **口径③：requiresApproval 颗的测试腿，caller 选错＝拒因错位**。fs.writeTextFile 挂 ``requiresApproval:true``：空 uri 过闸②′（在场＋类型）但 CALLER_AGENT 非交互⇒闸④ modal⇒NOT_APPROVED——「args 校验在 HITL 前」只对闸②′成立，⛔ 对 handler 侧的空串检查成立。要验 BAD_ARGS 那张脸就得配能过 HITL 的腿（isOwnUi 豁免＝CALLER_UI），⛔ 指望拒因排序替你选腿。
- **口径④：helper 的默认 caller 是一颗隐性契约**。``caller ?? CALLER_UI`` 翻成 ``caller ?? CALLER_AGENT`` 前先数清默认腿落在哪几颗 id 上（R322 数清＝默认腿全 17 族、seed 的 grants 绑 'ui'/'mcp:agent' 均不阻 'agent'）——翻转本身零风险的前提是默认腿清单**封闭**，⛔ 是「跑了没红就行」。
- **读数**：见 CHANGELOG R322（vitest 917/917・cargo 153/153・``build``／``ext:check`` rc=0・api:doc 零漂移；契约 17 行净删・selfClaims 新 claim「20 颗」）。

### ⑤-补127 R323（#201 doc 线必填与形状两维）：「折成没给」是 doc 通道最会撒的谎——两支都当场拒、上账、给画布一张分得出键的脸；「照收」的那半也要问盘面（零张＝零写）；⛔ 走 executeTool 的线每加一颗写面就要自己重扛三维（2026-10-29）

- **口径①：「给了但形状不合」⛔ 读成「这批没有」**。`hits` 非数组被 `unwrap_or_default()`／`Array.isArray()?…:[]` 折成空批 ⇒ 回 `bindingsWritten:0` 而账记 auto——调用方的枪被记成成功（#178 那族「报成功而零行」）。修法两件套：坏形拒单要**分得出哪颗键错**（reason＝badDocName/badHits，⛔ 让用户猜），拒单要**上账＋上屏**（editRefused，⛔ 静默 no-op——屏幕没脸＝用户视角"按了没反应"）。
- **口径②：消毒＝把坏输入改写成"另一颗看起来像的"再写盘**。`String(123)` → "123" 怪名写表（扩展壳）、`as_str().unwrap_or("")` 退回当前文档（桌面）＝同一份坏信封两种下落。类型不合＝当场拒，⛔ 消毒也⛔ 悄悄退回；「缺键」与「类型不合」分开裁（缺 docName＝没指名＝当前文档，是调用方说得出的真话；给了但不是字符串＝拒）。
- **口径③：「照收」的那半也要问盘面**。显式 `[]` 照收＝回执 `written:0`＋账 auto——但扩展壳旧形顺手 `writeMeta` 落一颗空表档而桌面不落＝同一发 [] 两种盘面。零张＝零写：落表那步要 `if (plan.length)` 守；「回执对」⛔ 掩盖「盘面分岔」。
- **口径④：⛔ 走 executeTool 的线，每加一颗写面＝三维（必填/形状/进账）自己重扛一遍**。doc 通道的通用闸不存在——`channelOpen` 只答「线开没开」（闸②前半），形状那维每颗 op 逐支补（R316 edit 支、本批 completeBindings 支）；判据收纯函数（cargo ⛔ 起窗就钉），上账/发脸留在通道臂＝判据可测而副作用可数。
- **口径⑤：断言「⛔ 动盘」前先问清**谁**会动盘**。`openDoc` 开画布即 `ensureDirsMeta` 建空根表 ⇒ 「文件不存在」是断言不出的（开画布那步就建了）——证**表内容一颗键都没多**（`Object.keys(bindings)` 空），⛔ 证文件存在性。仪器前置（谁先建了什么）写进测试注释，⛔ 让下一颗 # 重踩。
- **读数**：见 CHANGELOG R323（vitest 918/918・cargo 154/154・``build``／``ext:check`` rc=0・api:doc 零漂移；两壳新格各一）。

### ⑤-补128 R324（#193 ①真起窗/spawn 五臂成功支）：「无头量不到」的宿主效应要拆成效应缝才有得成对——真身一处构造（零行为差）＋尺里记录器/预置答案；闭包按契约交裸串时，审计的合法产地要写明而⛔ 绕尺（2026-10-29）

- **口径①：宿主效应（起窗/spawn/落点记账）拆掉效应那一半，成功支就能两翼真打**。SpawnFx 六字段一处构造（生产＝`vvh_request`，零行为差），`_at` 臂只吃 fx；成对尺里＝记录器（reveal/jump/agent/openDoc）与预置答案（saveExportFile 的 deskPick）。真窗/spawn 本体仍归真机——效应缝量的是「臂对效应的用法」，⛔ 冒充「窗真开了」。
- **口径②：有状态的案要案间隔离**。revealLastExport 空态案与上一案的导出落点共享一颗会话变量——`__resetLastExportForTest()` 每案起打前清回初始，否则空态案量了个寂寞（上一案刚导出的落点顺着漏下来）；pre 前置（先真打一发导出才有得亮）失败即 fail＋skip 主案，⛔ 让主案吃别人的前置。
- **口径③：闭包契约（交裸串）与「每颗 Err 走 errf」审计相撞时，写明裸串产地而⛔ 绕尺**。SpawnFx 闭包按契约交裸串（errf 包装在 `_at` 臂，防双前缀）⇒ 闭包内 `.map_err(|e| format!…` 会被 ⑫ 点名；修＝改 match 交裸串＋注释写明「裸串契约唯一合法产地」——审计的意图（失败串都带码）仍由臂上那层 errf 兑现。
- **口径④：签名一改，字面锚要同批跟**。`root: &Path` 化之后 writeSites #6 的 `(&root, &path` 锚指错行——②′ 的设计（序号错位当场红）兑现；修锚⛔ 改尺。
- **读数**：见 CHANGELOG R324（vitest 918/918・cargo 155/155・``build``／``ext:check`` rc=0・api:doc 零漂移）。

### ⑤-补129 R325（#193 ①newDoc 的 AppHandle 臂成功支）：最后一颗宿主壳臂拆进效应缝后，「回调被摸到就红」那颗哨兵随参数整颗退役——残留参数比残留臂更会撒谎；「在场但为空」的形状闸抓不住，值级口径要另配钉（2026-10-29）

- **口径①：效应缝收满之后，为最后一颗用户保留的参数要整颗拆掉**。`desktop: &dyn Fn(DesktopCall, …)` 在 newDoc 溶解后失去全部用户——留着它＝「还有一片射程靠哨兵看着」的假象（dispatch 里已无宿主壳臂，编译期保证）；`touched` 哨兵、`type DesktopCall`、生产闭包一起退役，读代码的人再数不出「还有几颗臂没拆」。
- **口径②：必填闸只管在场，「在场但为空」的形状归臂——空串那颗要在普查时两壳同问**。`newDoc {name:""}`：扩展壳 `|| 'circuit'` 落 circuit.djs，桌面旧形把空串补成 `".djs"` 在工程根造点缀档。闸（在场）抓不住它，键集比对也抓不住（两壳都回 `{opened}`）——靠的是臂级对齐＋tauriMirror 两壳源钉（updateConfig 空串 key、空串 name 同族：必填闸的「在场」≠「合用」）。
- **口径③：键集成对＝形状的尺，值的口径要另配钉**。ok 对象案两翼只比 `data` 键集——`opened` 的值分岔（`"born.djs"` vs `".djs"`）键集照绿；值级口径收在两处＝翼内各自钉值（cargo ⑧ 逐字）＋tauriMirror 源钉两壳同串。别把键集绿读成「值也成对」。
- **读数**：见 CHANGELOG R325（vitest 918/918・cargo 155/155・``build``／``ext:check`` rc=0・api:doc 零漂移）。

### ⑤-补130 R326（R325 后深测轮）：全文件 `toContain` 的源钉在**多产地**时无牙——同串另产地会替本体「答到」；新钉必须变异单验（把实现改坏看它红不红），绿没有牙就是没有牙（2026-10-29）

- **口径①：全文件 toContain＝在场钉，不是落点钉**。`expect(proto).toContain('r#"{"cells":[]}"#')` 在 protocol.rs 里有 5 处产地（read 回落臂×3＋newDoc 本体＋pair 测试种子）——本体那处漂移时另 4 处替它答到，钉永远绿。落点钉要圈进本体切片（`fn new_doc_at` 唯一定义锚 → 下一顶层 `fn `），切片内逐字钉。
- **口径②：每颗新钉都要过一次变异单验**。R325 的 ⑦ 四钉没做变异单验就提交，种子钉无牙当场漏网；深测三发（A 空串回落拆／B open_doc 摘／C 种子掺空格）才现形。「测试绿了」只证明钉没被现有代码打破，不证明钉能抓住未来的漂移——牙要靠变异红来证。
- **口径③：变异单验顺带实测盲区记录的真伪**。A 发（空串回落拆掉）下 pair 测试照绿——⑤-补129 口径③写的「键集照绿抓不住值分岔」实测为真；文档写的盲区用变异验一遍，落账才不只是叙述。
- **读数**：见 CHANGELOG R326（vitest 918/918・cargo 155/155・``build``／``ext:check`` rc=0・api:doc 零漂移）。

### ⑤-补131 R331（R326 教训·全仓普查轮）：无牙钉不止「同串多产地」一族——**自检文本影子**（`#[cfg(test)]` 区自检 assert 引用同文：cargo 自检 own 切生产区自查＝那侧有牙，vitest 读全档被自检文本替答）与**注释影子**（注释/文档叙述提同一名）都替生产本体「答到」；普查存量钉时负向哨兵（`.not.toContain`）要剔除、测试变量跨 it 重赋值要按 toContain 位置就近取最近赋值（2026-10-29）

- **口径①：三层病型**。①自检文本影子——vitest 钉与 cargo 自检读同一颗档，cargo 自检先剥 cfg(test) 再查（`own` 切生产区）＝有牙；vitest 读全档，cfg(test) 区的 assert 文本成了第二产地替生产本体答到（R331 六颗：async・saveExportFile 臂・revealLastExport 臂・jumpToSource 臂・projectRootSource・名册句）。修＝vitest 钉与 cargo 自检同一剥法（protoProd 切生产区）或窗切片。②注释影子——注释/文档叙述提同一名（夹具名・接线名・JSX 属性）替真产地答到（R331 七颗，含 include_str 的注释形）。修＝改钉「吃档形」整行（include_str!・join）／JSX 整形／接线整行。③同文双机制——同一字面量住在两处真机制里（开窗补播 vs 写后广播），钉其中一处时另一处替答（R331 一颗）。修＝圈本体切片（fn 锚→下一顶层 fn）。
- **口径②：在场钉 vs 落点钉判读**。宣称＝「这机制存在」且任一真实码产地满足＝在场钉，多产地无害（doc:edit 三路 log・customEditors 三路账/拒因・envelope 词表全判✅）；宣称＝「落在那一处」而别处能替答＝无牙须修。comment-presence 宣称（注释本身就是宣称产地）单产地即有牙✅（argsDigest:75「与扩展壳同底线」先例）。
- **口径③：普查方法论**。存量普查脚本三要件：`.not.toContain` 负向哨兵剔除；测试变量跨 it 重赋值按 toContain 出现位置就近取最近一次赋值（否则大量 0/0/0 假行）；产地分「码/注/测」三层标注（cfg(test) 区标测）后再逐颗人工判读——脚本数数、人判「宣称」。
- **口径④：edit 组合锚教训**。同文件两行文本完全相同（describe 顶部与 it 内的 `const proto`）时，edit 会命中其一且未必是想要的那颗——helper 落错作用域当场三 it 红 `ReferenceError`；修＝多行组合锚（把相邻行拼进 oldString 保唯一）再插。
- **读数**：见 CHANGELOG R331（vitest 918/918・cargo 155/155・``build``／``ext:check`` rc=0・api:doc 零漂移）。

### ⑤-补132 R414（W3⑤ 那三批的收尾轮）：调用方**指名**的路径实参⛔ 用「建议名」那颗消毒——三形读数定案：`.` 靠跳目录集 incidental 挡住／`"   "` 现读 `exists()`＝true 一路走进删树机械还把实参错报成内部炸／`""` 早有闸。判据交回 `api_rel` 一份（两壳＋同一张 `pathFixtures` 表加一颗 refuse 案），登记尺⛔ 钉名单尾巴字面（2026-11-02）

- **口径①：路径实参按"谁在指名"选主人，⛔ 按"它长什么样"选**。`api_rel`＝调用方点名要读／写／开／删哪一颗（坏形状当场拒）；`sanitize_rel`＝输入框里的**建议名**（丢段＋fallback＋`(n)` 让位才是对的）。R412 那颗桌面 reveal 臂初稿拿错了后者，R413 探针量出同一族在 `deletePath` 上的后果：整串空白那颗过了 `exists()`（Windows 把路尾空格当规范化丢掉⇒ `root.join("   ")` 折回**工程根本身**），一路走到删树机械，只靠 `walk_subtree` 报错才没端掉整棵工程——而报错形状是 `[API_HANDLER_ERROR] 读 失败`＝把调用方的实参错报成"工具内部炸了"（R177 那一族的错归因）。修＝中央那颗 `api_rel` 加 `rel.trim().is_empty()` 拒（两壳同改＋`shared/pathFixtures.json` 加一颗 `refuse` 案，成对判两遍各绿）。
- **口径②：`path:"."` 那颗现在是跳目录集顺手挡的（读数是 `[API_BAD_REQUEST] …「./」在被跳过的目录集里`），⛔ 把这当成"根安全"的根据**——那条集按**名字**认，换一颗不在集里的写法就穿过。真要"不许点名整棵工程"，得专门一颗闸；本批⛔ 顺手扩射程（探针已把这层写成账，下一刀接手时有读数可依，⛔ 从零猜）。
- **口径③：登记类尺⛔ 钉名单的尾巴字面**。`'initProject', 'openExamples']` 那种串，每追加一颗就红一次（R409→R411→R412→R413 共三次为追加而红，其中一次只隔一个批次——新立的尺自己也犯）。判据本来的意思是"两处登记同一份名单"⇒ 换成按名问（`deskRoster(want)`／`deskHostRoster(want)`：正则取出名单→两份逐字比对→问那颗在不在）。**写一颗新尺时先问：它会不会被我下一刀顶红？** `在册？` 活得过追加，`尾巴长什么样？` 活不过。

### ⑤-补133 R432（闸④・工程那句加严在桌面桥没人读）：「折进生效契约」⛔ 等于「消费线读的是契约」——同一道闸两壳相反答案的又一副脸（2026-11-05）

- **坏在哪**：`gates.rs::fold_api_overlay` 早把 `requiresApproval` 按 `base || overlay` 折进**生效契约**（`只许加严` 那一行），扩展壳 `toolRegistry.executeTool` 读的就是折后的 `ct.requiresApproval`；而桌面桥 `handle_line` 的审批臂吃的是**静态** `DESKTOP_TOOLS` 那颗 `dt.requires_approval`。⇒ 用户在 `.vv/api.json` 写下「这颗写面也要人点头」，VS Code 里弹窗，独立桌面上 agent 的枪**直接落盘**，连成功那行的账都写着 `auto`。同一道闸两壳相反答案＝本档 Top 级那一族（#116／#198 各记过一笔），而这一颗收紧的那一档正是用户**写给 agent 的防线**——严重度⛔ 是"元数据不一致"。
- **第二张脸长在目录的同一颗行上**：`tools_list_json` 的 `surfaces` 自 R200／#151 起吃生效契约，**同一行**的 `requiresApproval` 却吃静态表＝目录自己两张脸；`mcp/mcp-server.cjs` 还拿那颗键给"等人手点"的工具分超时档，谎会改掉 agent 的等待档。`sys.listTools` 卡片 description 那句「写面按契约的 `requiresApproval` 放行」此前是**假话**（写面按静态表放行）。
- **修法＝把问法收成一颗 helper，⛔ 再折第二遍**：`gates::approval_required(contract, id, default)`（与 `surface_open` 并排、同一种读法）答 `default || 契约折后那颗`。⚠ 它的缺省方向与 `surface_open` **相反**且是刻意的：那颗「⛔ 在册的 id＝拒」（端点⛔ 谁能替工程许诺），这颗「查无此颗＝照静态档走」（审批档的正本＝注册表＋随包默认账，工程档只在上面**加严**）。`default` 那一道 `||` 是**下限**：契约那本账哪天抄漂了也⛔ 变成绕审的路（工程写 `false` 想把静态 `true` 那颗放开＝照旧要点头）。三处消费同一颗源：审批臂、成功那行的 `approved/auto` 判据、目录那一格。
- **证人＝行为臂 `mcpserver::tests::bridge_follows_the_project_overlay_approval_tightening`（四臂，⛔ 是读源钉）**。靶心选 `fs.delete`：静态 `requires_approval:false`・契约里那颗键缺席（折出来＝false）・mcp 面在册・且 `approval::facts_for` 给它配了事实形（`kind:'delete'`）⇒ 加严后弹的是**看得见目标**的卡（换一颗没事实形的工具来演＝量到"盲批"那一族，与本档要证的维⛔ 同一颗）。臂 A（⛔ 那份档）＝⛔ 问人而一路走进分发臂；臂 B（有档＋摇头）＝问过人才拒・`NOT_APPROVED`・账上 `denied`——**两臂的差值只可能来自那份档**（名册 939 那一族：只摆"有档⇒问人"那一臂，一把恒真的尺也绿）；臂 C（有档＋点头）走 **FacesHost 的生产 fs 臂**真删掉那颗并钉账上 `approved`（FakeHost 的实体故意 `NOT_REGISTERED`，成功行走不到＝那一维就没证人）；臂 D＝反方向（⛔ 放宽）。
- **变异单验三发各红一次**（⑤-补130 那颗纪律）：审批臂改回 `dt.requires_approval` ⇒ 红在臂 B 的"问过人才动盘"；目录那格改回静态 ⇒ 红在目录那颗 `requiresApproval:true`；成功那行改回静态 ⇒ 红在账上 `approved`。三处三牙，⛔ 一颗钉替另两颗答。
- **口径**：**闸的"加严维"落地时，要逐条消费线问一遍「它读的是折后那颗，还是自己那本表」**。本仓已有的两把对账尺（cargo `registry_authorization_matches_the_contract`・vitest `tauriMirror` ①-e）比的是**静态表⇔随包默认账**，那份等式在"没工程档"的世界里恒真，天然照不到 overlay 那一档 ⇒ **加严维的证人只能是打一枪的行为臂**（#151 当年收 `surfaces` 时同一课，那颗是端点轴、这颗是审批轴）。
- **还欠的（⛔ 装成收口）**：① `sys.describeTool` 与 `gates::probe` 那两处读的是契约那颗而**没带**静态下限（今天与静态表相等＝两把对账尺钉着，默认账与注册表一旦分岔它们会说"不用点头"）——同一颗 helper 就能收，归下一刀；② 成功那发的信封⛔ 带 `traceId`（R307 记着的旧账），所以臂 C 取账只按"最近一颗 `fs.delete` 那一行"读；③ 桌面 RPC 线（webview→`protocol.rs`）本来⛔ 审批闸（人自己按下的动作⛔ 再过一道闸＝#140 裁定，⑤-补124 口径③也写过"桌面 rpc 线无审批闸"），本批⛔ 动那颗——工程档若哪天想对用户面加严，那是一条要另立裁定的轴而⛔ 顺手接线。
- **读数**：见 CHANGELOG R414（cargo 206/206・`build`／`ext:check` rc=0・tauriMirror＋vscodeShell＋extensionHost＋ideShell 定向 395/395）。