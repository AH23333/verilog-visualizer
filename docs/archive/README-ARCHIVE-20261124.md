<div align="center">

# Verilog Visualizer

**Verilog 编译 + 可交互电路图 + 自由逻辑沙盒 —— 基于 Tauri 的离线桌面应用（开发中）**
**Verilog compilation, interactive circuit diagrams & a free-form logic sandbox — an offline Tauri desktop app (in development)**

[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](#-快速开始--quick-start)
[![License MIT](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[Tauri desktop](./src-tauri/)
[![React 19](https://img.shields.io/badge/React-19-61dafb)](https://react.dev/)
[![Gates](https://img.shields.io/badge/regression%20gates-82-brightgreen)](./docs/DEVELOPMENT.md)

中文 · [English](#introduction-english) ｜ 📚 全部文档见 [docs/README.md](./docs/README.md)

</div>

---

## 宿主 / Host（2026-10-24：桌面优先，准绳＝[PRODUCT_FORM_AND_HANDOFF](./docs/PRODUCT_FORM_AND_HANDOFF.md)）

**Tauri 独立桌面是先发的唯一主形态；VS Code 扩展保留为协议/闸序正本与兼容壳。** 两壳复用同一份前端。
自带 Code-OSS fork 的独立产品路线已废止；`studio/` 留作历史参考，不再基于它开发。

- **桌面壳（Tauri，`src-tauri/`）** — 每个工程独立进程，窗口标题显示工程路径；标题栏自绘菜单「文件(F) → 打开工程文件夹…」选择目录（原生菜单已随无边框窗退役——R361 在册；`Ctrl+Shift+O` 一说过期），原窗口及在途工作保留。R367 起：电路画布与 .djs 文档以 dockview 面板进工作台（壳内换格，⛔ 整页跳转），Yosys/DigitalJS 全局脚本惰性加载。日常一条 `pnpm app`（官方 `tauri dev`），
  出安装包 `pnpm app:build`（R232／#165 起这条先跑 `pnpm test` ＋ `cargo test` 再 `tauri build`；R375 起整条真跑通＝MSI 9.84 MiB＋NSIS 8.77 MiB 双包产出，bundle 腿 UNVERIFIED 摘牌；打开工程的原生界面点验仍待完成）。
- **扩展壳（VS Code，`extension/`）** — 兼容入口，原生 Explorer／Outline／TreeView／custom editor 能力由 VS Code 提供，
  日常 `pnpm app:vscode`（`pnpm build` + 编扩展 + 基座官方 `code.bat --extensionDevelopmentPath`），
  或 `pnpm ext:package` 出 `.vsix` 装进任意一份 VS Code。

**agent 进路两壳同闸同账**（R163 三刀＋R240／R242 时机收口）：VS Code 壳由宿主自 spawn 的 MCP 桥服务，桌面壳**自带**同一座桥
（Windows 命名管道，工具注册表现报）——agent 打的每一枪过同一套四道闸（登记／端点／白名单／必填形状），要求人批准的写面在桌面
弹**屏上审批卡**（人不在场超时＝拒，fail-closed），两边合写同一本 `.vv/audit/trace-*.jsonl`；工程自设的收窄档
（`.vv/api.json`／`.vv/api.grants.json`）**两壳每一枪现读**——改完下一发就按新账判，⛔ 重启、⛔ "桌面先VS Code后"两副面孔。
逃生舱 `sys.exec`（在工程根跑命令）另有一道**正主开关**：`verilogViz.agent.allowShell` 默认关——关着连审批卡都不弹、当场拒（`ALLOW_CLOSED`）；
开着也只是走进"每一枪都要人点头"的审批——**两道都过才起进程**，开关本身同样每枪现读。
每一枪在动盘**之前**先把回退点记进那本账（`rollback head=<sha> dirty=<true|false|unknown>`，句子主人＝`shared/rollbackFacts.ts`，两壳逐字同文）：
它说得出"这一枪之前仓库在哪"，⛔ 替你把工作树还原回去——**shell 那一枪仍然没有自动回退**（要回去得自己按那行 sha 走；R278 落的那张快照网罩的是**宿主自己的写面**：文档／绑定表／导出落盘之前会先把上一版留在
`.vv/snapshots/`，见 §10 与 `docs/PRODUCT_FORM_AND_HANDOFF.md`；被罩的那颗写回包从此说得出留的是**第几版**（`snapshot` 那颗键，没留版＝null，R284）。那颗按钮也建好了：文档画布右上角「上一版」列出这一档留过的版本、点一行就换回来——退回这一枪自己也走网，所以退错了还能再退（R289 落代码侧／#191；R290 起那颗钮在浏览器活闸里被真按到过＝假宿主学会演那张网，见 §8F1）），
所以这颗开关默认关着；逃生舱⛔ 在网里时把它打开＝你自担这笔账。

两壳吃**同一份线协议**（`vvh` 信封：RPC ⇄ res，加一条 `{vvh:'doc'}` 文档通道），
Rust 端是 TS 端的手写镜像 ⇒ 由常驻漂移闸 [`tests/unit/tauriMirror.test.ts`](./tests/unit/tauriMirror.test.ts) 逐字对账（对多少门由那颗档自己数，⛔ 在门面抄一份颗数——R239 登记：这句原本写死一个数，早已过期）
（名册等式／信封词表／文档通道／`newDoc` 种子／域界与字节帽…；只覆盖"画布与文档两颗入口"那一版已扩到**三颗入口**，见 §4#16）。

**版本线**（同日裁定）：`main` ＝ **无 agent 功能**那份，已推到 `819563d`（R135）；往后的提交都走**新分支 `agent`**（本地，⛔ 未推；他令分支名⛔ 带中文 ⇒ 口径名「agent版」落到 ref 上叫 `agent`）。

诚实版进度：
- ✅ **桌面壳可见 UI 已推翻重做成类 VS Code 六区工作台**（R362–R366／#202）：自绘标题栏＋真功能菜单（文件/查看）＋活动栏＋可拖侧栏＋dockview 编辑区＋AI 栏＋状态栏，Dark/Light Modern 双主题；R366 照 microsoft/vscode 源码实测值校准像素（sidebar 300/min 170・tab 35 等，出处见 `docs/VSCODE_SOURCE_STUDY.md`）。
- ✅ **画布与文档已进工作台**（R367）：dockview 单实例面板承载电路画布与 .djs 文档——点 .v「编译并查看电路」、点 .djs 装载、回欢迎格全部壳内换格完成（`src/app` 整页跳转清零，闸门反钉）；Yosys/DigitalJS ≈8.6MB 全局脚本改惰性加载，壳启动零增量。浏览器冒烟已过；**真机点验单待走**（源码卡出图／文档装载／主题跟随）。
- ✅ **侧栏已是真层级树**（R368）：`explorerTree.ts` 由平铺 relpath 合成文件夹节点（叶子 id 契约不变），文件夹优先排序、折叠/展开、真 total 计数＋清单帽诚实注。
- ✅ **宿主文件操作族四颗 RPC 已落**（R368）：`createFile`/`createFolder`/`renamePath`/`deletePath`（confinement/白名单/写前快照网/审计全纪律；.djs 改名删除**绑定表随迁不孤儿**）——桥面已通，**explorer 右键/新建等 UI 消费是下一刀**；watch 事件链未动。
- ⬜ **类 VS Code 文件系统还欠两件**（R365 抄表在册）：文件操作的 UI 消费面（右键菜单/新建/重命名/删除接上那四颗 RPC）、watch 事件链（外部改文件侧栏不自动刷新）；另 `.djs` 之外扩展名域界（宿主只列 4 种）待 fileService 抽象层统一。
- ⬜ **AI 面板 assistant-ui 全套＝P2 顺延**（R354 裁决②在册）：当前 AI 栏给出的是去画布的真通道，不是常驻对话面。
- ✅ **两颗壳都跑得起来（各自有真机读数）**：桌面壳 dev 链 2026-10-21 实测通
  （`pnpm dev` → Vite ready :1420 → `cargo run Finished` → `target\debug\verilog-visualizer.exe` 拉起、无报错输出）；
  扩展壳走基座官方启动脚本，2026-10-13 真跑通（窗口标题 `Verilog Visualizer - demo - Verilog Visualizer Dev`）。
- ✅ **桌面壳里"选一份 `.v` 就出图"这条主路径已在**（R164：`listSources`/`readSource` 两颗原语＋画布自取源＋首页选源卡），
  浏览器侧假宿主 26 格全绿（R200 第三束实跑，含编译诊断那一族九格）；**真机那一半还欠**（`PRODUCT_FORM` §6 点验单第 5 条）。
- ✅ **桌面壳的编译失败现在有出口**（R200·#141）：画布底部一块常驻「编译诊断」——问题逐条（真行号；给不出行的显式落在文件级）
  ＋可展开的原始 yosys 日志＋失败态就地「重新编译」；Yosys WASM 异常后自动重建实例，不再一次失败毒死整轮会话。
  VS Code 壳照旧走原生 Problems，⛔ 叠第二块面板。
- ✅ **宿主中立层已跑通**：官方 flag `--extensionDevelopmentPath` 能把本扩展挂到任意一份 VS Code / 我们自己的二进制上。
  ⚠ 那是**开发用入口，⛔ 产品本身**。
- ⬜ **基座已就位并跑通过一次**（仓库外 `D:\vv-studio\vscode`，Code - OSS 1.143.0）：`pnpm studio:brand` 把品牌
  合进基座 `product.json` 并把我们的扩展装成它的内置扩展；基座 `npm install` + `compile-client` + `electron`
  本轮真跑通，起的是**我们自己的二进制**（`.build/electron/Verilog Visualizer.exe`，239,129,088 字节），
  内置扩展在里头激活并自动把画布弹出来（含在**未信任的工作区**里——那颗坑见 `studio/README.md` §1c）。
  ⚠ 这条是**扩展壳的一种载体**，⛔ 再当产品形态。
- ✅ **片 3a/4-C1/4-A/5 已落**：项目根＝打开的那个文件夹；`.djs` 成工作区真文档（customEditors）；绑定系统搬到壳的文件系统；
  旧 React 全功能 UI 退役（文件管理归原生 Explorer、配置归 `contributes.configuration`）。
- 前端⛔ 直连宿主 API：配置/另存为/Problems/沙盒落盘全部从 `src/lib/host/` 进出，按运行时探测 `vscodeHost` / `browserHost`
  （桌面壳复用 `vscodeHost` 那颗——垫片把 `acquireVsCodeApi` 伪装出来）。

## 简介

**Verilog Visualizer** 是一个完全离线运行的数字逻辑桌面工具，把两条工作流合于一窗：

- **编译模式** — 打开 `.v` 文件，Yosys（WASM）现场综合，电路图交互式渲染：点开关、看信号传播、悬停读线值、双击子模块钻取；代码 ↔ 电路双向高亮联动，接口预检把问题逐条钉在源码行上（拿不到行的那几类——缺绑定、宿主拒绝——明确落在文件级，⛔ 伪造行号）；编译失败时画布底部常驻一份诊断（问题＋原始日志＋就地重编）。
- **沙盒模式** — 自由画布逻辑设计器：自带 `.djs` 文件系统（含文件夹）、9 组器件库、逐器件右键配置器、表达式生成器（布尔式 → 电路，支持多位总线/切片/拼接/常量）、波形调试、画布注释便签。任何画布可「保存为部件」被实例化复用，部件文件之间按名绑定、自动检测循环依赖。

两种模式可互通：编译出的电路一键「复制到沙盒」（含构造期参数与递归部件迁移），沙盒仿真行为与编译模式对齐。

## Introduction (English)

**Verilog Visualizer** is a fully offline digital-logic desktop tool that unifies two workflows in one window:

- **Compile mode** — open a `.v` file, synthesize on the fly with Yosys (WASM), and explore the rendered circuit interactively: click switches, watch signals propagate, hover wires for values, double-click subcircuits to drill in. Code ↔ circuit cross-highlighting, and an interface pre-check that pins every problem to a real source line (problems with no line to give — a missing binding, a host refusal — stay at file level instead of faking one). A failed compile leaves a persistent panel below the canvas: problems, the raw log, and an in-place recompile.
- **Sandbox mode** — a free-form logic designer: its own `.djs` file system (folders included), a 9-family device library, per-device right-click reconfiguration, an expression generator (Boolean equations → circuit, with multi-bit buses / slices / concatenation / constants), a waveform debug panel, and sticky notes. Any canvas can be saved as a reusable *part*; parts bind to files by name with automatic circular-dependency detection.

The two modes interoperate: one click copies a compiled circuit (constructor-time parameters and recursive parts included) into the sandbox, where it simulates identically.

## 核心特性 / Key Features

| 领域 Area | 能力 Capability |
|-----------|-----------------|
| 综合 Synthesis | Yosys WASM 双流（默认流 + 实验流）；接口预检分级：无名冲突拒编、具名冲突出图标红 |
| 渲染 Rendering | DigitalJS 交互电路；深浅主题全链路（器件/线名/注释随主题，非刷黑） |
| 沙盒 Sandbox | `.djs` 文件树 + 文件夹；9 组器件；逐器件右键重建式配置（端口表/极性/位宽/分组/转移表…） |
| 部件 Parts | 画布 → 可编辑部件文件；作用域感知绑定 + 文件级换绑；循环依赖检测与断环渲染 |
| 表达式 Expr | 多语句布尔式 → 电路；`a[3:0]` 切片、`{A,B}` 拼接、常量、CSE 共享、直接存部件 |
| 调试 Debug | 波形面板（通道/缩放/跟随仿真速度）；单步；输入面板；诊断出口：扩展壳跳原生 PROBLEMS，桌面壳画布底部常驻诊断＋原始日志 |
| 注释 Notes | 双击空白建便签（正向编辑、旋转/镜像保持）；自动换行贴字；边/角手柄缩放；展开图原位叠加 |
| 导出 Export | SVG（深度重绘无 foreignObject）/ 电路 JSON / 综合网表 / `.djs`（含部件闭包） |
| 质量 Quality | 70+ Playwright 验收闸门 + 变异台架；三态判定（pass/fail/未验证）；每能力必配闸门 |

## 工作区信任（受限模式）/ Workspace Trust (Restricted Mode)

**只在 VS Code 扩展壳生效**（桌面壳是独立应用，无「工作区信任」概念）。扩展声明了在受限模式下运行
（`restrictedUntrustedWorkspaces`），因此在工作区**未受信任**时按下表自我设防（「只读＋不执行」）：

| 受限模式禁用（拦下并明说） | 照常可用（只读面） |
|---------------------------|---------------------|
| 一切写操作：`fs.*` 写族（新建/改名/移动/删除/复制/导入/整写/追加）、绑定表写入（`bindings.set/complete/materialize`、`circuits.toggle`）、装/卸/回滚自建工具（`user.installTool/uninstallTool/rollbackTool`） | 只读工具全族：`res.*`（读文件/列清单/工程内搜索）、`graph.*`（电路图分析）、`bindings.get/audit/explain`、`res.readBindingTables`、`compile.closure/hierarchy/auditBindings` |
| 一切执行：`sys.exec`（命令逃生舱）、`user.runTool`（**沙箱跑脚本——工作区里预置的 `.vv/tools/` 在不受信任时同样拦**） | 编译查看（`compile.compileAndShow`——解析是只读分析，**不执行**工程代码）与全部诊断（`sys.ping/selfCheck/describeTool/readAudit/getStatus/ctxSnapshot`） |

被拦时能看到什么（三层亮话，⛔ 静默拒绝）：
- **回话**：`BAD_REQUEST`＋「当前工作区未受信任，写操作与执行已禁用（受限模式）」，hint 指路「在 VS Code 里信任此工作区后重试」（agent 经 MCP 拿到的信封同样带这句）；
- **首次被拦通知**：每个会话亮一次（⛔ 每枪一条），带「管理工作区信任」直达按钮；
- **状态栏常驻牌**：`$(shield) 受限模式`，tooltip 说明原因、点击直达管理页；授予信任后即时摘除，工具随即放行（无需重启）。

解除方式：命令面板 → 「工作区：管理工作区信任」（Workspaces: Manage Workspace Trust）把本工程标为受信任。
另：工程内预置的 `.vv/api.json`／`.vv/api.grants.json`／`.vscode/settings.json`（含工程外逃生舱三档）在受限模式下**不生效**——它们只作用于非只读工具，而那些工具已被一律拦下。

## 快速开始 / Quick Start

**两颗壳各一条命令**（⚠ 现读 `package.json`，本节此前把 `pnpm app` 的内容写成了扩展壳那条——那是 R141 之前的形状）：

```bash
pnpm install         # 在本仓库安装依赖
pnpm app             # 桌面壳：官方 tauri dev，启动 Vite 与桌面窗口
pnpm app:vscode      # 兼容壳：pnpm build + 编扩展 + 基座官方 code.bat --extensionDevelopmentPath
```

两条都是 **npm script**（npm 官方的组合机制，⛔ 我们自写的 `.mjs` 包装），里面每一颗命令都是官方框架命令：

```
app          = tauri dev
app:vscode   = pnpm build && pnpm -C extension build && <基座>\scripts\code.bat "--extensionDevelopmentPath=%CD%\extension" "--user-data-dir=<与基座同级的 profile>"
               （<基座>＝ if defined VV_STUDIO_HOME 那一档：设了就用 %VV_STUDIO_HOME%\vscode，没设就用 D:\vv-studio\vscode——两颗臂都还是官方 code.bat，⛔ 自写启动器）
```

- 桌面壳要多装一次性的东西：Rust 工具链（本机用 rsproxy 镜像，配置在 `src-tauri/.cargo/config.toml`，已 gitignore）。
  首次 `cargo build` 编译依赖是十几分钟量级；`pnpm app:build` 出安装包（这条现在自带 `pnpm test` ＋ `cargo test` 两腿，红就⛔ 出货；R375 起整条真跑通＝MSI/NSIS 双包产出）。
- 扩展壳要那份基座代码：基座位置由一颗环境变量 `VV_STUDIO_HOME` 说（指到装着 `vscode\scripts\code.bat` 的那颗目录，profile 落在同级的 `profile\`）；**没设就用默认的 `D:\vv-studio`**，⛔ 要谁去改仓库里的文件（R260／#92）。⚠ 基座自己那份克隆仍⛔ 落在带空格的路径里（上游 `preinstall` 的坑，与这颗变量无关）。
  拉它只要一次：`git clone --depth 1 --filter=blob:none https://github.com/microsoft/vscode.git D:\vv-studio\vscode`（想放别处就 clone 到别处，再设那颗变量）
- **基座那"一次性的一大堆"不用你敲**：官方 `code.bat` 自己会跑 `build/lib/preLaunch.ts`
  ⇒ 缺 `node_modules` 就 `npm ci`、缺 Electron 就 `npm run electron`、缺 `out/` 就 `npm run compile`，
  还会把基座需要的内置扩展拉下来（首次几十分钟，之后直接就开）。
- **打开工程**：在本仓运行 `pnpm app` 后，点标题栏菜单「文件(F) → 打开工程文件夹…」（原生菜单已随无边框窗退役，`Ctrl+Shift+O` 说法过期）。不需要把本项目的包管理命令带到用户工程里运行。
  R200／#157 起：挑过的那颗工程会记在系统应用配置目录的 `last-project.json` 里，下次**双击桌面程序**直接开在它上面；什么都没记住时（安装目录里没有工程）程序**直接把选目录框摆出来**，不需要你先发现那条菜单。那颗档消失／读不成＝当作没记住（不会开在一个不存在的路径上），记不进去时会当面说一句、这一窗照开。首页那一行「工程目录：… （上次挑的那颗／启动时带的这颗目录／还没选过工程）」念的是**绝对路径**，两颗读数都由宿主交（扩展壳那边报工作区文件夹）。
  新窗口使用所选目录，旧窗口不换根、不迁移未完成操作；取消选择不改变任何工程。开发构建在原窗关闭后为仍在运行的新工程保留监管进程，最后一个新工程退出后释放（原生点验待完成）；主动停止开发服务仍会影响全部开发窗口，不能视作安装版行为。扩展壳使用 `File → Open Folder`。
- **设置放哪儿（R199：两颗壳读同一份，桌面壳⛔ 再交回一份写死的默认值）**：那 16 颗 `verilogViz.*`（顶层模块、
  yosys 选项、展平/优化、网格/走线/位宽/自动仿真/仿真速度/常量折叠、绑定策略、后端、界面语言）的真源是
  `extension/package.json` 的 `contributes.configuration`。扩展壳照旧问 `vscode.workspace.getConfiguration`（含用户级）；
  **桌面壳读工程根的 `.vscode/settings.json`**（就是 VS Code「工作区设置」落盘的那颗文件，两边⛔ 两套键名）。
  那份档里一颗键的**四种写法都认**（R200／#154）：`{"verilogViz.agent.backend":"aider"}`（VS Code 落的整颗点分平名）／
  `{"verilogViz":{"agent":{"backend":"aider"}}}`（人手写的真嵌套）／`{"verilogViz":{"agent.backend":"aider"}}`（本仓历史形状）／
  以及已剥到子对象里的相对名——取舍只住 `shared/hostConfig.ts` 那一份主人，两壳交**同一层**（⛔ 在调用方各写一套剥法）。
  首页会把出处说出来：`设置来自 .vscode/settings.json`／`工程里没有那份文件，这轮用的都是默认值`／
  `那份文件读不成（原因）`，并且**认不下的键逐颗点名**（类型不合／上下限外／名单外／拼错）。
  ✅ 桌面壳也有**设置面板**了（R216／#120 只读面结案＋R236／#155 就地改）：首页与画布的「⚙ 设置」开只读面板（逐颗键念现值＋出处），
  界面语言一颗可直接在面板里改（走 `updateConfig` 第 22 颗 RPC 写回那颗文件，写档与当屏措辞同发换档——R245／#172）；
  其余键改仍走文件，面板上那颗键点名"想改它去这份文件里改"（⛔ 面板装得出所有键都能改的假象）。

**别的入口**

```bash
pnpm dev                 # 纯浏览器预览 → http://localhost:1420（⛔ 宿主落盘，导出退化为 <a download>）
pnpm -C extension check  # tsc + esbuild（改 extension/src/** 后先看它）
node tests/run-all.cjs   # 全量回归闸门（headless Edge，名册现读 100 格）
# ⛔ 再用基座那条 gulp 打包线（`npm run gulp vscode-win32-x64-min`）——它属于已废止的 fork 路线（§4#10）；
#    桌面安装包＝`pnpm app:build`（先 `pnpm test` ＋ `cargo test`，再官方 tauri build），扩展壳安装物＝`pnpm ext:package` 出 .vsix（同样先 typecheck ＋ 测试）。
```

## 文档 / Documentation

| 文档 Doc | 内容 |
|----------|------|
| [📖 文档地图 Docs Index](./docs/README.md) | 全部文档导航（diátaxis 分区） |
| [🚀 入门指南 Getting Started](./docs/GETTING_STARTED.md) | 第一个电路 → 沙盒 → 部件（双语教程） |
| [📖 用户指南 User Guide](./docs/USER_GUIDE.md) | 两模式全部操作（双语 how-to） |
| [🏗 架构 Architecture](./docs/ARCHITECTURE.md) | 模块图、数据流、关键决策（双语） |
| [🧪 开发与测试 Development](./docs/DEVELOPMENT.md) | 环境、闸门体系、提交规范（双语） |
| [📜 变更日志 CHANGELOG](./docs/CHANGELOG.md) | R37 → R282 逐批台账（keep-a-changelog；每批＝结案账＋读数） |
| [🔌 VS Code 套壳迁移台账](./docs/MIGRATION_VSCODE.md) | 宿主真值：已落地层、CSP 实测结论、步骤射程、**真机点验单** |
| [⚖️ 第三方许可 Third-Party Notices](./docs/THIRD_PARTY_NOTICES.md) | MPL-2.0 / BSD-2 / EPL-2.0 等义务声明 |
| [🔧 沙盒实现细节 SANDBOX_DEV](./docs/SANDBOX_DEV.md) | 活文档：沙盒管线与探针教训 |
| [🗂 历史归档 Archive](./docs/archive/) | 评审/交接/可行性等历史快照 |

## 回归闸门 / Regression Gates

`tests/` 内是 Playwright 驱动的验收闸门（headless Edge 对本地 Vite 服务）。

```bash
pnpm test                         # lib 层单测（vitest，tests/unit/**：解析/冲突分级/电路后处理/宿主调用层的实测行为）
node tests/run-all.cjs              # 全量跑批：三态判定 pass / fail / 未验证
node tests/r84-binding-gate.cjs     # 单跑一个闸门
node tests/r84-mutate.cjs --check   # 变异台架：验证闸门在功能坏掉时确实会红
```

约定：**新能力必配新闸门**，闸门先过变异检查才计入覆盖面。详见 [DEVELOPMENT.md](./docs/DEVELOPMENT.md)。
宿主能力（文件/配置/另存为/剪贴板）只从 `src/lib/host/` 进出——UI 里 ⛔ 直连任何宿主 API；VS Code 套壳迁移的执行台账见 [MIGRATION_VSCODE.md](./docs/MIGRATION_VSCODE.md)。
导出面：两个模式各给 **SVG / 电路 JSON / 综合网表**（PNG 已按裁决全线砍掉）；沙盒导出的 SVG 是
自包含图形（计算样式内联、底色跟随主题、按模型包围盒取景），编译模式走同一份构建器。

## 技术栈 / Tech Stack

Tauri 2（Rust 宿主，独立桌面＝先发主形态）· VS Code 扩展壳（WebviewPanel + esbuild，兼容壳）· React 19 · TypeScript (strict) · Vite 7 · Monaco Editor（源码格）· dockview（工作台编辑区）· @vscode/codicons · DigitalJS · Yosys WASM · yosys2digitaljs · JointJS(@joint/core) · elkjs

## 许可 / License

本项目源码以 **MIT** 许可发布（见 [LICENSE](./LICENSE)）。捆绑的第三方运行时（JointJS **MPL-2.0**、DigitalJS/yosys2digitaljs/3vl **BSD-2-Clause**、elkjs **EPL-2.0** 等）各自保留其许可义务，全文清单见 [docs/THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md)。

## 致谢 / Acknowledgments

[DigitalJS](https://github.com/tilk/digitaljs) · [Yosys](https://github.com/YosysHQ/yosys) · [yosys2digitaljs](https://github.com/tilk/yosys2digitaljs) · [JointJS](https://www.jointjs.com/) · [VS Code Extension API](https://code.visualstudio.com/api)
