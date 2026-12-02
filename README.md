# Verilog Visualizer

**Verilog 编译 + 可交互电路图 + 自由逻辑沙盒 + 真实大模型智能体 —— 离线双壳工作台**

一个把数字逻辑设计和 AI 智能体放进同一个工作台的桌面应用。打开 `.v` 源码，现场综合出可点击、可仿真的电路图；或者在自由沙盒里搭电路、存成可复用部件；AI 面板接真实大模型，能读工程、写文件、按权限被审批。

- 离线运行，不需联网即可编译与仿真（模型推理需外部额度）
- 两个壳共用一套前端与工具判据：**Tauri 桌面**（主形态）与 **VS Code 扩展**（兼容壳）
- 源码以 MIT 发布

## 快速开始

```bash
pnpm install
pnpm app          # 桌面壳（Tauri）
pnpm app:vscode   # VS Code 扩展兼容壳
pnpm dev          # 纯浏览器预览（无宿主落盘）
```

首次跑桌面壳需要 Rust 工具链，首次编译依赖约十几分钟。扩展壳需要一份 VS Code 基座（默认 `D:\vv-studio\vscode`，或用 `VV_STUDIO_HOME` 指到别处）。打开工程：桌面壳点标题栏「文件 → 打开工程文件夹」，扩展壳用 `File → Open Folder`。

## 能做什么

| 场景 | 能力 |
|------|------|
| **编译模式** | 打开 `.v`，Yosys（WASM）现场综合 → 交互式电路图：点开关、看信号传播、悬停读线值、双击子模块钻取；代码 ↔ 电路双向高亮；编译失败给真行号诊断＋原始日志＋就地重编 |
| **沙盒模式** | 自由画布逻辑设计：`.djs` 文件树、9 组器件、逐器件右键配置、布尔表达式 → 电路（支持总线/切片/拼接）、波形调试、画布注释；任何画布可存成可复用部件，自动检测循环依赖 |
| **互通与导出** | 编译出的电路一键复制到沙盒；两种模式都导出 SVG / 电路 JSON / 综合网表 |
| **AI 智能体** | 面板接真实大模型（opencode / claude / aider 等），能读工程、写文件、按需弹审批卡；写面走「人点头才落盘，超时即拒」；审计账与写前快照两壳共用 |
| **MCP 工具面** | 60+ 领域工具（读源、编译、图分析、文件、设置等）经两壳同一座桥暴露给 agent，工程可自设收窄档，每枪现读 |

## 故意不做什么（设计取舍）

- **不内置 git 集成**：版本面走自研**写前快照网**（`.vv/snapshots`——保存/覆盖/删除前自动留版，界面可从右键「从快照恢复…」逐颗拿回）。git 需要仓库初始化、身份配置与冲突语义，对「打开就画电路」的课件定位是负担；要完整版本管理就把工程目录用 VS Code/Git 客户端打开，与本产品的文件布局互不碍事。
- **检查更新＝发现与指路，不是静默升级**：应用内只负责发现新版并打开下载页；替换安装包的动作留给用户点头（自动静默升级需签名更新链，在册未落）。

## 架构一眼看懂

```
两个壳（Tauri 桌面 / VS Code 扩展）
        ↓ 共用
React 19 前端（4 个入口：工作台 / 画布 / 文档 / 门电路）
        ↓ 判据单一真源
shared/  （TS 纯逻辑 + JSON 契约名册，两壳逐字对账）
        ↓
Rust 宿主 / 扩展宿主 → Yosys WASM · DigitalJS · opencode sidecar
```

前端不直连宿主 API，一律经 `src/lib/host/` 进出。桌面壳把 MCP 桥内嵌在进程里（Windows 命名管道），扩展壳由宿主 spawn 同一座桥——agent 看到的能力面一致。Rust 端是 TS 端的手写镜像，由 `tests/unit/tauriMirror.test.ts` 常驻对账。

## 演示

准备结课/对外演示的，直接看 [演示材料目录](./docs/demo/)：

- **[现场演示手册](./docs/demo/现场演示手册.md)** — 真实大模型从零造四文件微型机的完整任务、四轮可复制 prompt、三个测试案例、讲稿与故障兜底。

## 文档导航

| 想了解 | 去哪里 |
|--------|--------|
| 全部文档索引 | [docs/README.md](./docs/README.md) |
| 安装与第一个电路 | [GETTING_STARTED.md](./docs/GETTING_STARTED.md) |
| 操作手册（双语） | [USER_GUIDE.md](./docs/USER_GUIDE.md) |
| 架构与关键决策 | [ARCHITECTURE.md](./docs/ARCHITECTURE.md) |
| 开发环境与闸门 | [DEVELOPMENT.md](./docs/DEVELOPMENT.md) |
| API 与工具契约 | [API_REFERENCE.md](./docs/API_REFERENCE.md) |
| 配置协议 | [CONFIG_PROTOCOL.md](./docs/CONFIG_PROTOCOL.md) |
| 变更台账（逐批） | [CHANGELOG.md](./docs/CHANGELOG.md) |
| 完整版 README（历史台账） | [archive/README-完整版-2026-11-24.md](./docs/archive/README-ARCHIVE-20261124.md) |

更细的工程记录按来源分档：`docs/wb-found/`（审查与施工）、`docs/zcode-found/`、`docs/loomy-found/`。

## 验证

```bash
pnpm test                 # vitest 单测
node tests/run-all.cjs    # 全量回归闸门（headless Edge，名册现读 100 格）
pnpm -C extension check   # 扩展壳 tsc + esbuild
```

新能力必须配新闸门，闸门要过变异检查才算数。详见 [DEVELOPMENT.md](./docs/DEVELOPMENT.md)。

**发版**：桌面安装包＝`pnpm app:build`（先 `pnpm ext:build` ＋ `pnpm test` ＋ `cargo test`，再官方 tauri build）；出安装包 `pnpm app:build`（R232／#165 起这条先跑测试腿再 `tauri build`；这条现在自带 `pnpm ext:build` ＋ `pnpm test` ＋ `cargo test` 三腿——宿主产物是测试装载前提，R663c 起明写）；扩展壳安装物＝`pnpm ext:package` 出 .vsix（同样先 typecheck ＋ 测试）。⛔ 再用基座那条 gulp 打包线（已废止的 fork 路线）。

## 技术栈

Tauri 2 (Rust) · VS Code Extension API · React 19 · TypeScript strict · Vite 7 · Monaco Editor · dockview · DigitalJS · Yosys WASM · yosys2digitaljs · JointJS · elkjs · @assistant-ui/react · cmdk

## 许可

源码 [MIT](./LICENSE)。捆绑的第三方运行时（JointJS MPL-2.0、DigitalJS/yosys2digitaljs BSD-2、elkjs EPL-2.0 等）各保留其义务，清单见 [THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md)。
