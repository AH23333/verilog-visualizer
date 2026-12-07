<p align="center">
  <img src="./src-tauri/icons/128x128.png" width="96" height="96" alt="Verilog Visualizer 图标">
</p>

<h1 align="center">Verilog Visualizer</h1>

<p align="center"><strong>从 Verilog 源码到可交互电路，再到会动手的 AI 智能体。</strong></p>

<p align="center">
  <a href="https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.0"><img src="https://img.shields.io/github/v/release/AH23333/verilog-visualizer?style=flat-square" alt="Release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2f6f4e?style=flat-square" alt="Platform">
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/AH23333/verilog-visualizer?style=flat-square" alt="License"></a>
</p>

<p align="center">
  <a href="https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.0">下载</a> ·
  <a href="./docs/GETTING_STARTED.md">快速开始</a> ·
  <a href="./docs/USER_GUIDE.md">用户手册</a> ·
  <a href="./docs/ARCHITECTURE.md">架构</a> ·
  <a href="./docs/DEVELOPMENT.md">参与开发</a>
</p>

---

## 这是什么

Verilog Visualizer 是一个把 **数字逻辑设计** 和 **AI 智能体** 放进同一个工作台的桌面应用。

打开 `.v` 源码，Yosys 在本地现场综合出可点击、可仿真的电路图；也可以在自由沙盒里搭电路、存成可复用部件；右侧 AI 面板接真实大模型，能读工程、写文件、调用工具，并按权限等待你点头。

- **离线编译与仿真**：Yosys WASM + DigitalJS，不联网也能完成综合、波形和交互调试（模型推理需要外部额度）。
- **两个壳，一套判据**：Tauri 桌面壳是主形态；VS Code 扩展壳复用同一套前端、协议和工具契约。
- **工具不是摆设**：AI 面板背后是一张真实的工程工具面，读写文件、编译、图分析、仿真控制都走同一座 MCP 桥。
- **源码开放**：MIT 许可，第三方运行时义务见 [THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md)。

<p align="center">
  <img src="./docs/assets/readme/workbench.png" alt="Verilog Visualizer 工作台：电路画布、源码编辑器与 AI 面板" width="100%">
</p>

## 为什么做

数字逻辑课通常把三件事拆开：写代码、看波形、画电路。调一个时序问题时，人要在编辑器、仿真器和手绘图之间来回切换，AI 也只能在聊天窗口里给建议。

这个项目想把这条链路收进一个窗口：**源码、电路、仿真和 agent 共享同一份工程上下文**。AI 不是在旁边聊天，而是能直接编译、读图、改文件、跑仿真；每一个写操作都留在审计账上，重要动作先留快照。

## 核心能力

### 编译与可视化

- 打开 `.v` / `.sv`，点「编译并查看电路」，Yosys（WASM）现场综合。
- 交互式电路图：点输入看信号传播，悬停读线值，双击子模块钻取。
- 代码与电路双向高亮；编译失败给真实行号、原始日志和就地重编。
- 导出 SVG、电路 JSON 和综合网表。

<p align="center">
  <img src="./docs/assets/readme/diagnostics.png" alt="编译失败时显示真实行号诊断与原始 Yosys 日志" width="100%">
</p>

### 仿真与调试

- 编译画布与沙盒画布共用一套仿真控制：运行、暂停、单步、复位、节拍。
- 输入/输出面板直接改引脚值，波形面板看通道与采样。
- 多位总线、切片、拼接和常量折叠都在同一套语义里处理。
- AI 可以通过 `sim.snapshot` / `sim.setInputs` / `sim.readWave` 读取和驱动当前沙盒。

<p align="center">
  <img src="./docs/assets/readme/simulation.png" alt="输入/输出面板与波形调试" width="100%">
</p>

### 自由沙盒

- `.djs` 电路文档：自由画布、器件目录、右键配置、注释和自动布局。
- 支持门电路、选择器、算术、比较、总线、时序件和子电路。
- 布尔表达式直接生成电路；任何画布都能存成可复用部件。
- 部件引用环检测、绑定表、逐层 `.verilogviz.json` 配置。
- 写前快照：保存、覆盖、删除前自动留版，可从右键菜单逐颗恢复。

### AI Agent 与 MCP

- AI 面板支持 `opencode`、Claude Code、Aider 等 CLI 后端；没有 API key 时可用演示（mock）模式先走通界面。
- 工具面覆盖读源码、编译闭包、图分析、文件操作、配置、仿真和工程体检等 60+ 领域工具。
- 读写分档：默认写操作弹审批卡，超时即拒；工程可自设收窄档，每枪现读授权。
- 审计账、写前快照、工具契约由两个壳共用，不另抄第二份注册表。
- AI 面板自带上下文快照：当前文档、可见页签、编译状态和沙盒状态都可被工具读取。

### 双壳与工程协议

- **Tauri 桌面壳**：Windows 主形态，macOS 提供 universal 预览包。
- **VS Code 扩展壳**：把同一套前端挂进 VS Code，文件、配置、剪贴板和终端走扩展宿主。
- 前端不直连宿主 API，一律经 `src/lib/host/`；Rust 端是 TS 端的手写镜像，由常驻漂移闸对账。
- 工程配置、工具契约和绑定表都是普通文件，能进 Git，也能被其他工具读取。

## 下载与安装

当前版本：**v0.2.0**。全部安装包在 [GitHub Releases](https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.0)。

| 平台 | 安装包 | 说明 |
|------|--------|------|
| Windows 10/11 x64 | [MSI](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_x64_en-US.msi) · [EXE](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_x64-setup.exe) | 主开发与验收平台，功能完整 |
| macOS 11+（Intel / Apple Silicon） | [DMG](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_universal_adhoc.dmg) · [APP.ZIP](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_universal_adhoc.app.zip) | universal 预览包；ad-hoc 签名、未公证；部分桌面能力仍以 Windows 为先 |
| 任意 VS Code | 源码打包 `.vsix` | 运行 `pnpm ext:package` 生成；开发启动脚本当前为 Windows 路径 |
| Linux | 源码构建 | 未提供官方安装包；桌面桥接能力按平台适配中 |

> macOS 包没有经过 Apple 公证。首次打开若被 Gatekeeper 拦截，请在 Finder 中右键应用选择「打开」，或到「系统设置 → 隐私与安全性」里允许。AI 凭据目前存在 Windows Credential Manager；macOS Keychain、MCP 命名管道桥、终端和剪贴板能力尚未接通。

## 平台支持

| 能力 | Windows | macOS | VS Code 扩展壳 |
|------|---------|-------|----------------|
| 编译、电路图、沙盒、仿真 | 完整 | 完整 | 完整（宿主能力走扩展） |
| 原生安装包 | MSI / EXE | DMG / APP.ZIP | `.vsix` |
| AI 面板与 MCP 工具面 | 完整 | 预览 | 完整（按扩展宿主能力） |
| 系统凭据存储 | Credential Manager | 未接 Keychain | VS Code SecretStorage |
| MCP 命名管道桥 | 支持 | 未接 | 扩展宿主通道 |
| 终端 / 系统剪贴板 | 支持 | 返回 `UNSUPPORTED` | 走 VS Code |
| 自动更新 | 发现新版并打开下载页 | 同左 | 由 VS Code 管理扩展 |

## 快速开始

### 用安装包

1. 从 [Releases](https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.0) 下载对应平台的安装包并安装。
2. 打开应用，选择「文件 → 打开工程文件夹」，指向一个包含 `.v` 或 `.djs` 的目录。
3. 打开一份 Verilog 源码，点编辑器标题栏的「编译并查看电路」。
4. 右侧 AI 面板可以直接用演示模式体验；要接真实模型，在「AI 服务」里选择后端并填入 API 配置。

### 从源码构建

前置条件：Node.js 20+、pnpm 10+、Rust stable，以及 Tauri 2 对应平台的系统依赖。

```bash
pnpm install
pnpm app          # Tauri 桌面壳（开发模式）
pnpm dev          # 纯浏览器预览（无宿主文件能力，端口 1420）
pnpm app:vscode   # VS Code 扩展兼容壳（Windows 启动脚本）
```

首次桌面构建需要拉取 Rust 依赖，冷编译通常是十几分钟量级。VS Code 扩展壳的开发启动脚本默认使用 `D:\vv-studio\vscode` 基座（Windows）；可用 `VV_STUDIO_HOME` 指向其他位置。

## 架构

```mermaid
flowchart TB
  subgraph Shells["两个壳"]
    Desktop["Tauri 2 桌面壳<br/>Windows / macOS"]
    VSCode["VS Code 扩展壳"]
  end

  UI["React 19 + TypeScript<br/>工作台 / 画布 / 文档 / 门电路"]

  subgraph Host["宿主抽象层"]
    Adapter["src/lib/host<br/>能力探测与 RPC"]
    Rust["Rust 宿主<br/>文件 / 编译 / MCP 桥 / 快照"]
    Node["Extension Host / sidecar<br/>文件 / opencode"]
  end

  Shared["shared/<br/>TS 纯逻辑 + JSON 契约"]
  Engine["Yosys WASM · DigitalJS<br/>JointJS · elkjs"]

  Desktop --> UI
  VSCode --> UI
  UI --> Adapter
  Adapter --> Rust
  Adapter --> Node
  UI --> Shared
  Rust --> Engine
  Node --> Engine
```

**设计约束：**

- 前端不直连宿主 API；所有文件、配置、剪贴板、终端能力都从 `src/lib/host/` 进出。
- `shared/` 是两壳共用的判据层：TS 纯逻辑和 JSON 契约名册由单测与漂移闸逐字对账。
- 桌面壳把 MCP 桥内嵌在进程里；扩展壳由宿主 spawn 同一座桥。agent 看到的能力面一致。
- 综合与仿真都在本地完成：Yosys 编译成 WASM，DigitalJS 以 UMD bundle 装载。

## 项目结构

```text
src/           React 前端：工作台、画布、文档、门电路与宿主抽象层
src-tauri/     Tauri 2 Rust 宿主：文件、编译、MCP 桥、快照与系统集成
extension/     VS Code 扩展壳：Webview、命令、文件与配置适配
sidecar/       opencode agent 长驻进程与会话桥
shared/        跨壳 TS 纯逻辑与 JSON 契约
public/        Yosys WASM、DigitalJS 等运行时资产
tests/         vitest 单测与 Playwright 验收闸门
docs/          用户、架构、API、配置、发布与演示文档
```

## 开发与测试

| 命令 | 作用 |
|------|------|
| `pnpm dev` | Vite 开发服务器，纯浏览器预览 |
| `pnpm app` | Tauri 桌面壳开发模式 |
| `pnpm app:build` | 桌面安装包：扩展构建 → 单测 → Rust 测试 → `tauri build` |
| `pnpm app:vscode` | 启动 VS Code 扩展兼容壳（Windows 脚本） |
| `pnpm build` | `tsc && vite build`，提交前必过 |
| `pnpm lint` | ESLint 检查 `src` |
| `pnpm test` | vitest 单测 |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Rust 宿主测试 |
| `pnpm ext:check` | 扩展壳 tsc + esbuild |
| `pnpm ext:package` | 生成 `.vsix` |
| `node tests/run-all.cjs` | 全量 Playwright 验收闸门（耗时，按需跑） |

质量纪律：

- 新能力必须配新闸门；闸门要进 `tests/run-all.cjs` 的名册才算存在。
- 判定只有三态：通过、失败、未验证。「环境没跑成」不冒充绿灯。
- 断言读模型与 DOM 读数，不硬编码 toast 文案。
- 闸门红了先归因：脚本前置错误、断言语义错误、真回归；禁止放宽断言放行。
- 改动面小的变更跑定向测试和 `tsc`，不每次拉全量回归。

## 文档

| 想了解 | 去哪里 |
|--------|--------|
| 全部文档索引 | [docs/README.md](./docs/README.md) |
| 安装与第一个电路 | [GETTING_STARTED.md](./docs/GETTING_STARTED.md) |
| 操作手册 | [USER_GUIDE.md](./docs/USER_GUIDE.md) |
| 架构与关键决策 | [ARCHITECTURE.md](./docs/ARCHITECTURE.md) |
| 开发环境与闸门 | [DEVELOPMENT.md](./docs/DEVELOPMENT.md) |
| API 与工具契约 | [API_REFERENCE.md](./docs/API_REFERENCE.md) |
| 配置协议 | [CONFIG_PROTOCOL.md](./docs/CONFIG_PROTOCOL.md) |
| 发布与安装包 | [RELEASE.md](./docs/RELEASE.md) |
| 变更记录 | [CHANGELOG.md](./docs/CHANGELOG.md) |
| 现场演示手册 | [docs/demo/现场演示手册.md](./docs/demo/现场演示手册.md) |
| 历史 README 归档 | [README-ARCHIVE-20261124.md](./docs/archive/README-ARCHIVE-20261124.md) |

更细的工程记录按来源分档：`docs/wb-found/`、`docs/zcode-found/`、`docs/loomy-found/`。

## 贡献

欢迎 Issue、Pull Request 和真实使用反馈。提交前建议：

1. 先开 Issue 描述场景和预期，避免大改方向返工。
2. 保持改动面聚焦；不要顺手重排无关文件。
3. 跑 `pnpm lint`、`pnpm build`、`pnpm test`，涉及宿主时再跑对应的 Rust 测试。
4. 新能力补测试或闸门；修 bug 尽量附一个能复现的最小样例。
5. 提交信息写清「为什么改」和「怎么验证」，小步提交优于一次性大提交。

## 安全

- AI 工具默认按权限分档：写文件、改配置、跑命令等敏感操作需要审批；审批超时即拒绝。
- 重要写操作前自动留快照，审计账记录每次调用的工具、参数摘要、结果和 trace id。
- Windows 凭据存在系统 Credential Manager；不要把 API key 写进仓库或截图。
- 发现安全问题请不要公开敏感细节，优先通过仓库 Security 页的私密报告联系维护者。

## 许可

源码以 [MIT](./LICENSE) 发布。

捆绑的第三方运行时（JointJS MPL-2.0、DigitalJS / yosys2digitaljs BSD-2、elkjs EPL-2.0、Yosys ISC 等）各保留其许可义务，完整清单见 [THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md)。
