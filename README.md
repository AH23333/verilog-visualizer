<p align="center">
  <img src="./src-tauri/icons/128x128.png" width="96" height="96" alt="Verilog Visualizer 图标">
</p>

<h1 align="center">Verilog Visualizer</h1>

<p align="center"><strong>从 Verilog 源码到可交互电路，再到能动手的 AI 工程助手。</strong></p>

<p align="center">面向数字逻辑学习、电路调试与教学演示的本地优先桌面工作台。</p>

<p align="center">
  <a href="https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.1"><img src="https://img.shields.io/github/v/release/AH23333/verilog-visualizer?style=flat-square" alt="Release"></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-2f6f4e?style=flat-square" alt="Platform">
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/AH23333/verilog-visualizer?style=flat-square" alt="License"></a>
  <img src="https://img.shields.io/badge/status-active%20development-2f6f4e?style=flat-square" alt="Status">
  <a href="https://github.com/AH23333/verilog-visualizer/pulls"><img src="https://img.shields.io/badge/PRs-welcome-2f6f4e?style=flat-square" alt="PRs Welcome"></a>
</p>

<p align="center">
  <a href="#下载与安装">下载</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="./docs/USER_GUIDE.md">用户手册</a> ·
  <a href="./docs/ARCHITECTURE.md">架构</a> ·
  <a href="./docs/DEVELOPMENT.md">参与开发</a> ·
  <a href="./docs/PRODUCT_ROADMAP.md">路线图</a>
</p>

---

> **项目状态**：活跃开发中，当前版本 **v0.2.1**。Windows 是主要验收平台，macOS 提供 universal 预览包；工程协议与界面仍可能随版本调整。

## 目录

- [项目简介](#项目简介) · [功能特性](#功能特性) · [界面预览](#界面预览)
- [技术栈](#技术栈) · [下载与安装](#下载与安装) · [快速开始](#快速开始)
- [使用流程](#使用流程) · [架构设计](#架构设计) · [项目结构](#项目结构)
- [开发与测试](#开发与测试) · [构建与发布](#构建与发布) · [路线图](#路线图)
- [常见问题](#常见问题) · [贡献](#贡献) · [安全](#安全)
- [许可与致谢](#许可与致谢) · [更多文档](#更多文档)

## 项目简介

Verilog Visualizer 是一个本地优先的数字逻辑工作台，面向数字逻辑课程、电路调试与教学演示。它把 Verilog 源码编辑、Yosys 综合、交互式电路图、DigitalJS 仿真和 AI Agent 收进同一个工程上下文，减少在编辑器、波形工具、手绘图和聊天窗口之间来回切换。

应用提供两个壳：**Tauri 2 桌面应用**（主形态）和 **VS Code 扩展**。两者复用同一套 React 前端、宿主抽象层、工具契约以及审计/快照机制。综合与仿真在本地完成；AI 推理可接外部模型服务，也可使用内置演示模式先走通界面。

## 功能特性

| 能力 | 说明 |
|------|------|
| **编译与可视化** | 打开 `.v` / `.sv` 源码，Yosys（WASM）在本地综合出可交互电路图；支持信号传播、悬停读线值、子模块钻取、源码与电路双向高亮，以及 SVG、电路 JSON 和综合网表导出。 |
| **仿真与调试** | 编译画布与自由沙盒共用一套仿真控制：运行、暂停、单步、复位和节拍；输入/输出面板可直接改引脚值，波形面板查看通道与采样，多位总线、切片、拼接和常量折叠使用同一套语义。 |
| **自由沙盒** | 使用 `.djs` 电路文档在自由画布上搭建电路，覆盖门电路、选择器、算术、比较、总线、时序件和子电路；支持布尔表达式生成电路、子电路复用、引用环检测、绑定表和逐层工程配置。 |
| **AI Agent** | 支持 `opencode`（Windows 安装包内置运行时）、Claude Code、Aider 和 mock 演示后端；通过 MCP 暴露 60+ 领域工具，可读源码、编译闭包、分析电路图、操作文件和驱动仿真。 |
| **权限与审计** | 写文件、改配置、执行命令等敏感操作默认弹出审批卡，超时即拒绝；重要写操作前自动留快照，审计账记录工具、参数摘要、结果和 trace id。 |
| **双壳与工程协议** | 桌面壳与 VS Code 扩展壳复用同一套前端、协议和工具契约；前端不直连宿主 API，文件、配置、剪贴板、终端等能力统一经 `src/lib/host/` 抽象。 |

## 界面预览

<p align="center">
  <img src="./docs/assets/readme/workbench.png" alt="Verilog Visualizer 工作台：电路画布、源码编辑器与 AI 面板" width="100%">
</p>

<p align="center"><sub>工作台：源码、电路画布和 AI 面板共享同一工程上下文</sub></p>

| 编译诊断 | 仿真与波形 |
|----------|------------|
| <img src="./docs/assets/readme/diagnostics.png" alt="编译失败时显示真实行号诊断与原始 Yosys 日志" width="100%"> | <img src="./docs/assets/readme/simulation.png" alt="输入输出面板、波形通道与采样控制" width="100%"> |
| 编译失败时显示真实行号、原始日志和就地重编 | 输入/输出面板、波形通道与采样控制 |

## 技术栈

| 层次 | 主要技术 |
|------|----------|
| 前端 | React 19、TypeScript、Vite、Tailwind CSS、assistant-ui、dockview、Monaco Editor |
| 桌面壳 | Tauri 2、Rust、WebView2（Windows）/ WebKit（macOS） |
| 电路与仿真 | Yosys WASM、yosys2digitaljs、DigitalJS、JointJS、elkjs |
| Agent | opencode、MCP、Claude Code、Aider、Node.js sidecar |
| 扩展壳 | VS Code Extension API、esbuild |
| 质量保障 | Vitest、Playwright、ESLint、cargo test、GitHub Actions |

## 下载与安装

当前版本：**v0.2.1**。全部安装包、校验信息和发布说明以 [GitHub Releases](https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.1) 为准。

| 平台 | 安装包 | 说明 |
|------|--------|------|
| Windows 10/11 x64 | [MSI](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.1/Verilog.Visualizer_0.2.1_x64_en-US.msi?v=202612082030) · [EXE](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.1/Verilog.Visualizer_0.2.1_x64-setup.exe?v=202612082030) | 主开发与验收平台，功能完整；当前包内置 opencode 运行时 |
| macOS 11+（Intel / Apple Silicon） | [DMG](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_universal_adhoc.dmg) · [APP.ZIP](https://github.com/AH23333/verilog-visualizer/releases/download/v0.2.0/Verilog.Visualizer_0.2.0_universal_adhoc.app.zip) | universal 预览包（仍为 v0.2.0）；ad-hoc 签名、未公证；部分桌面能力仍以 Windows 为先 |
| 任意 VS Code | 源码打包 `.vsix` | 运行 `pnpm ext:package` 生成；开发启动脚本当前为 Windows 路径 |
| Linux | 源码构建 | 未提供官方安装包；桌面桥接能力按平台适配中 |

> **Windows 包体积**：当前 Windows 构建（v0.2.1，2026-12-08）内置 opencode 运行时，MSI 约 **91.0 MiB**，EXE 约 **69.6 MiB**。
>
> **macOS 首次打开**：安装包没有经过 Apple 公证。若被 Gatekeeper 拦截，请在 Finder 中右键应用选择「打开」，或到「系统设置 → 隐私与安全性」里允许。AI 凭据目前存在 Windows Credential Manager；macOS Keychain、MCP 命名管道桥、终端和剪贴板能力尚未接通。

### 系统要求

| 用途 | 要求 |
|------|------|
| 运行安装包 | Windows 10/11 x64；macOS 11+（Intel / Apple Silicon） |
| 从源码构建 | Node.js 20+、pnpm 10+、Rust stable、Tauri 2 对应平台的系统依赖 |
| Windows 源码构建 | MSVC Build Tools、WebView2 Runtime |
| macOS 源码构建 | Xcode Command Line Tools |

## 快速开始

### 使用安装包

1. 从 [Releases](https://github.com/AH23333/verilog-visualizer/releases/tag/v0.2.1) 下载对应平台的安装包并安装。
2. 打开应用，选择「文件 → 打开工程文件夹」，指向一个包含 `.v`、`.sv` 或 `.djs` 的目录。
3. 打开一份 Verilog 源码，点编辑器标题栏的「编译并查看电路」。
4. 在画布上点击输入、悬停连线，或打开仿真面板运行、暂停和单步。
5. 右侧 AI 面板可直接用演示模式体验；要接真实模型，在「AI 服务」里选择后端并填写 API 配置。

### 从源码运行

```bash
git clone https://github.com/AH23333/verilog-visualizer.git
cd verilog-visualizer
pnpm install
pnpm app          # Tauri 桌面壳（开发模式）
```

首次桌面构建需要拉取 Rust 依赖，冷编译通常是十几分钟量级。

其他开发入口：

```bash
pnpm dev          # 纯浏览器预览（无宿主文件能力，端口 1420）
pnpm app:vscode   # VS Code 扩展兼容壳（Windows 启动脚本）
```

`pnpm app:vscode` 默认使用 `D:\vv-studio\vscode` 基座；可通过 `VV_STUDIO_HOME` 指向其他位置。

## 使用流程

### 1. 打开工程

支持打开包含 Verilog 源码或 `.djs` 电路文档的目录。工程配置、工具契约和绑定表都是普通文件，可随工程进入 Git。

### 2. 编译并查看电路

打开 `.v` / `.sv` 后点击「编译并查看电路」。Yosys 在本地综合，编译失败会给出真实行号、原始日志和就地重编入口；成功后进入交互式电路画布。

### 3. 仿真与调试

在画布或沙盒中使用运行、暂停、单步、复位和节拍控制；通过输入/输出面板改引脚值，用波形面板观察通道和采样。多位总线、切片、拼接和常量折叠按同一套语义处理。

### 4. 使用 AI 助手

在右侧 AI 面板选择后端：

- `opencode`：Windows 安装包已内置运行时，可直接使用；也可在「API 配置」中填写模型、API Key 和 Base URL。
- `Claude Code` / `Aider`：使用本机已安装的对应 CLI。
- `mock`：不连接真实模型，用于先走通界面和工具卡。

默认情况下，写文件、改配置、执行命令等敏感操作会弹出审批卡，超时即拒绝；重要写操作前会自动留快照。API Key 在 Windows 上存入 Credential Manager，在 VS Code 扩展壳中走 SecretStorage，不要写进仓库或截图。

## 架构设计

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

核心设计约束：

1. **宿主抽象**：前端不直连宿主 API；文件、配置、剪贴板、终端等能力统一从 `src/lib/host/` 进出。
2. **单一契约**：`shared/` 是两壳共用的判据层，TS 纯逻辑和 JSON 契约名册由单测与漂移闸逐字对账。
3. **本地优先**：综合与仿真在本地完成；Yosys 编译为 WASM，DigitalJS 以 bundle 装载，不依赖云端编译。
4. **双壳同源**：桌面壳与 VS Code 扩展壳复用同一套前端、协议和工具面，避免维护两份注册表。
5. **Agent 可审计**：审批、审计账、写前快照和工具契约由两个壳共用；敏感操作必须经过权限闸。

## 项目结构

| 路径 | 说明 |
|------|------|
| `src/` | React 前端：工作台、画布、文档、门电路与宿主抽象层 |
| `src-tauri/` | Tauri 2 Rust 宿主：文件、编译、MCP 桥、快照与系统集成 |
| `extension/` | VS Code 扩展壳：Webview、命令、文件与配置适配 |
| `shared/` | 跨壳 TS 纯逻辑与 JSON 契约 |
| `sidecar/` | opencode Agent 长驻进程与会话桥 |
| `mcp/` | MCP 工具桥：stdio ↔ 扩展命名管道 |
| `public/` | Yosys WASM、DigitalJS 等运行时资产 |
| `examples/` | 示例 Verilog 工程 |
| `tests/` | Vitest 单测与 Playwright 验收闸门 |
| `docs/` | 用户、架构、API、配置、发布与演示文档 |
| `scripts/` | 版本同步、发布辅助与工程脚本 |

## 开发与测试

### 常用命令

| 命令 | 作用 |
|------|------|
| `pnpm dev` | Vite 开发服务器，纯浏览器预览 |
| `pnpm app` | Tauri 桌面壳开发模式 |
| `pnpm app:build` | 桌面安装包：扩展构建 → 单测 → Rust 测试 → `tauri build` |
| `pnpm app:vscode` | 启动 VS Code 扩展兼容壳（Windows 脚本） |
| `pnpm build` | `tsc && vite build`，提交前必过 |
| `pnpm lint` | ESLint 检查 `src` |
| `pnpm test` | Vitest 单测 |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Rust 宿主测试 |
| `pnpm ext:check` | 扩展壳 tsc + esbuild |
| `pnpm ext:package` | 扩展壳安装包：typecheck → 单测 → 构建 → 扩展同步 → vsce 打包 |
| `node tests/run-all.cjs` | 全量 Playwright 验收闸门（耗时，按需跑） |

### 质量纪律

- 全量验收闸门名册现读 100 格（以 `tests/run-all.cjs` 的 `GATES` 为准）。
- 新能力必须配新闸门；闸门要进 `tests/run-all.cjs` 的名册才算存在。
- 判定只有三态：通过、失败、未验证；「环境没跑成」不冒充绿灯。
- 断言读模型与 DOM 读数，不硬编码 toast 文案。
- 闸门红了先归因：脚本前置错误、断言语义错误、真回归；禁止放宽断言放行。
- 改动面小的变更跑定向测试和 `tsc`，不每次拉全量回归。

提交前最小检查：

```bash
pnpm lint
pnpm build
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## 构建与发布

### 桌面安装包

```bash
pnpm app:build
```

产物位于：

```text
src-tauri/target/release/bundle/msi/
src-tauri/target/release/bundle/nsis/
```

版本号通过 `pnpm version:bump` 同步；发布 tag 的版本必须与 `src-tauri/tauri.conf.json` 一致，否则发布工作流会拒绝出包。

### VS Code 扩展

```bash
pnpm ext:package
```

该命令依次执行 typecheck、单测、前端构建、扩展同步和 `vsce` 打包，生成 `.vsix`。

### 持续集成

| 工作流 | 作用 |
|--------|------|
| `ci.yml` | 前端门禁：`tsc`、ESLint warn 棘轮、Vitest；在 Windows runner 上执行 |
| `rust-gate.yml` | Rust 面 `cargo check`，只在 `src-tauri/`、`shared/` 等路径变化时触发 |
| `release.yml` | tag 发布：`v*` 构建桌面安装包，`ext-v*` 构建扩展包；`workflow_dispatch` 只出 Artifacts |

工作流定义见 [`.github/workflows/`](./.github/workflows/)，运行记录见 [Actions](https://github.com/AH23333/verilog-visualizer/actions)。

## 路线图

产品方向、已完成项与已知缺口维护在 [PRODUCT_ROADMAP.md](./docs/PRODUCT_ROADMAP.md)。当前版本仍以 Windows 桌面壳为主要验收平台，macOS、Linux 和扩展壳能力按平台逐步补齐。

## 常见问题

### 编译和仿真需要联网吗？

不需要。Yosys 综合与 DigitalJS 仿真都在本地完成。只有 AI 推理需要连接模型服务；没有配置模型时可使用 mock 演示模式。

### 为什么 Windows 安装包这么大？

当前 Windows 包内置了 opencode 运行时，因此 MSI 约 91.0 MiB、EXE 约 69.6 MiB。这样安装后不需要额外配置 opencode 路径；如果不需要内置运行时，也可以从源码构建。

### macOS 打开时提示无法验证开发者？

macOS 包使用 ad-hoc 签名，未经过 Apple 公证。在 Finder 中右键应用选择「打开」，或到「系统设置 → 隐私与安全性」里允许。部分桌面能力（Keychain、MCP 命名管道桥、终端、剪贴板）仍在适配中。

### 有 Linux 安装包吗？

暂未提供官方 Linux 安装包。可以从源码构建；桌面桥接能力按平台适配中。

## 贡献

欢迎 Issue、Pull Request 和真实使用反馈。提交前建议：

1. 先开 Issue 描述场景、复现步骤和预期，避免大改方向返工。
2. 保持改动面聚焦，不要顺手重排无关文件。
3. 跑 `pnpm lint`、`pnpm build`、`pnpm test`，涉及宿主时再跑对应的 Rust 测试。
4. 新能力补测试或闸门；修 bug 尽量附一个能复现的最小样例。
5. 提交信息写清「为什么改」和「怎么验证」，采用小步提交；建议格式为 `type(scope): summary`。
6. 不要提交 API Key、私有工程数据或本机凭据。

更完整的开发环境、目录约定和闸门说明见 [DEVELOPMENT.md](./docs/DEVELOPMENT.md)。

## 安全

- AI 工具默认按权限分档：写文件、改配置、跑命令等敏感操作需要审批；审批超时即拒绝。
- 重要写操作前自动留快照，审计账记录每次调用的工具、参数摘要、结果和 trace id。
- Windows 凭据存在系统 Credential Manager；VS Code 扩展壳使用 SecretStorage。不要把 API Key 写进仓库或截图。
- 发现安全问题请不要公开敏感细节，优先通过仓库 Security 页的私密报告联系维护者。

## 许可与致谢

源码以 [MIT](./LICENSE) 发布。

捆绑的第三方运行时保留各自许可义务：JointJS（MPL-2.0）、DigitalJS / yosys2digitaljs（BSD-2）、elkjs（EPL-2.0）、Yosys（ISC）等，完整清单见 [THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md)。

感谢 Yosys、DigitalJS、JointJS、elkjs、Monaco Editor、Tauri、assistant-ui、opencode 以及所有贡献者。

## 更多文档

| 想了解 | 去哪里 |
|--------|--------|
| 全部文档索引 | [docs/README.md](./docs/README.md) |
| 安装与第一个电路 | [GETTING_STARTED.md](./docs/GETTING_STARTED.md) |
| 操作手册 | [USER_GUIDE.md](./docs/USER_GUIDE.md) |
| 架构与关键决策 | [ARCHITECTURE.md](./docs/ARCHITECTURE.md) |
| 开发环境与闸门 | [DEVELOPMENT.md](./docs/DEVELOPMENT.md) |
| API 与工具契约 | [API_REFERENCE.md](./docs/API_REFERENCE.md) |
| 配置协议 | [CONFIG_PROTOCOL.md](./docs/CONFIG_PROTOCOL.md) |
| MCP 接入 | [MCP_CONNECT.md](./docs/MCP_CONNECT.md) |
| 发布与安装包 | [RELEASE.md](./docs/RELEASE.md) |
| 产品路线图 | [PRODUCT_ROADMAP.md](./docs/PRODUCT_ROADMAP.md) |
| 变更记录 | [CHANGELOG.md](./docs/CHANGELOG.md) |
| 第三方许可 | [THIRD_PARTY_NOTICES.md](./docs/THIRD_PARTY_NOTICES.md) |
