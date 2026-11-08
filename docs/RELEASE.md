# 发布与安装包 / Release Runbook

> 本档＝发布线的唯一操作手册：版本怎么跳、包怎么出、用户怎么装/升、哪些缺口还挂在别人线上。
> 发布线的门面闸：`tests/unit/releasePath.test.ts`（发版命令自带测试腿＋资源在场）、
> `tests/unit/releaseProse.test.ts`（README/PRODUCT_FORM 的发版叙述⇔真串）、
> `tests/unit/versionSync.test.ts`（版本号三处一致）。

## 1. 发布物一览（现读基线）

| 发布物 | 命令 | 产物 | 实测体积 | 版本号源 |
|---|---|---|---|---|
| 桌面壳安装包（Windows） | `pnpm app:build` | MSI＋NSIS 双包（`src-tauri/target/release/bundle/`） | MSI 9.84 MiB／NSIS 8.77 MiB（R375 实测） | 根 `package.json`＝`Cargo.toml [package]`＝`tauri.conf.json` 三处同值（现读 0.1.0） |
| 扩展壳安装包 | `pnpm ext:package` | `extension/verilog-visualizer-vscode-<ver>.vsix` | 7.03 MB（0.0.1 实测） | `extension/package.json`（独立版本线，现读 0.0.2） |

两条命令自带测试腿（R232／#165），红就⛔ 出货；要临时跳测试直接跑内层官方命令
（`pnpm tauri build`／`pnpm -C extension package`），⛔ 为此改 script。

**体积构成（审计 2026-11-08）**：安装包里的大头是必需运行时——yosys.wasm 15.66 MiB（WASM 综合器）、
yosys.browser.js 5.91、DigitalJS 2.28、Monaco 编辑器族 ~3、壳 exe 15.99（Rust 侧，PDB 调试符号 8.26 MiB
**不进包**，Tauri 只捆 exe＋resources）。无 .map、无测试件、无 node_modules 混入；
`public/vite.svg` 脚手架残留本批已清（此前会随 dist 进安装包与 vsix）。
Agent/MCP 三颗脚本（mock-agent.mjs／mcp-server.cjs／opencode-agent.mjs）经 `bundle.resources` 随包，
纯 Node 内置模块、零 npm 运行时依赖（releasePath 闸③逐颗钉存在性＋语法）。

## 2. 桌面壳发版流程

```text
① pnpm version:bump 0.2.0            # 三处版本号一处改（⛔ 手改单处＝versionSync 尺红）
② docs/CHANGELOG.md                  # 把「未发布 Unreleased」段归并到新版本段（该档以 R 批次为主键，
                                     #   归并时保留批次号；扩展壳的要点同步进 extension/CHANGELOG.md）
③ pnpm app:build                     # 本地全链（测试腿＋tauri build），产出 MSI/NSIS
④ 真机验收：装 MSI 或 NSIS → 首启 → 打开工程 → 编译一张图 → 关窗重装一遍（覆盖安装语义）
⑤ git tag v0.2.0 && git push --tags  # tag 版本号与 tauri.conf.json 对不上＝release.yml 当场红
⑥ CI（.github/workflows/release.yml）构建并上架 GitHub Release（MSI＋NSIS）
```

安装器行为（tauri.conf.json `bundle` 段现读）：
- **默认当前用户安装**（NSIS/MSI 均免 UAC，不写 Program Files）；桌面快捷方式＋开始菜单项默认创建。
- **WebView2**：`webviewInstallMode＝embedBootstrapper`——引导器随包，装机时若系统缺 WebView2 则
  静默拉取（仍需联网一次；完全离线的 `offlineBootstrapper` 会让包体 +~150 MiB，未采用）。
  Windows 10 1803+ 后期版本与 Windows 11 大多已预装，多数用户无感。
- **NSIS 安装界面**：跟随系统语言，中文系统出中文界面（languages: SimpChinese, English）。
- **覆盖安装＝升级**：NSIS 探测旧版先卸后装；MSI 按 UpgradeCode 链升级。用户数据（工程内 `.vv/`、
  `%APPDATA%/com.verilogviz.app` 的窗口状态）不在安装目录，升级不丢。

## 3. 扩展壳发版流程

```text
① pnpm version:bump --ext 0.0.3      # 扩展壳独立版本线（⛔ 与桌面壳拉齐，两线节奏不同）
② extension/CHANGELOG.md             # 市场面用户可读要点（docs/CHANGELOG.md 是仓库级全账）
③ pnpm ext:package                   # 自带 typecheck＋测试腿；产出 extension/*.vsix
④ 真机验收：code --install-extension <vsix> 装一遍（装包态≠开发态，两壳对齐那批的教训）
⑤ git tag ext-v0.0.3 && git push --tags
⑥ CI 构建并上架 GitHub Release（.vsix）
```

上架 VS Code Marketplace 是另一条路：`vsce publish`（需 publisher `AH233` 的 PAT，
`pnpm-workspace.yaml` 里 `@vscode/vsce-sign` 的 postinstall 现为 false，上架前要改 true 并重签）。
本仓现只做本地/Release 分发，⛔ 默认上架。

## 4. 用户侧：装、用、升

**装**：从 GitHub Release 下载 `Verilog Visualizer_<ver>_x64-setup.exe`（NSIS，推荐）或 `.msi`。
首次安装若系统无 WebView2 会静默联网拉一次。⚠ **安装包当前未做代码签名**，Windows SmartScreen
会亮「未知发布者」警告——属预期（见 §5 缺口 R-2），点「仍要运行」即可。

**用**：桌面壳本体零外部依赖。⚠ **Agent 面板的后端（mock/aider/claude/opencode）依赖机器上的
Node.js/对应 CLI**——mock 也要 `node`（`VV_NODE` 环境变量可指定绝对路径，缺省找 PATH）；
面板里「可用性」行会如实显示哪颗后端跑得动，缺依赖不会静默坏。

**升**：当前**无应用内自动更新**（见 §5 R-1）——用户升级＝到 Release 页下载新包覆盖安装
（NSIS/MSI 都认旧版，设置与工程数据保留）。版本号可在「设置→关于」或安装包文件名读。

## 5. 已知缺口与交接清单

本批发布线只动打包配置/构建脚本/CI/文档；以下缺口需落到对应源码线，**按脸分流**：

| # | 缺口 | 影响 | 该改哪（交接给 Rust/前端线） |
|---|---|---|---|
| R-1 | **无自动更新** | 用户只能手工下载覆盖安装；发新版触达率低 | `src-tauri/Cargo.toml` 加 `tauri-plugin-updater`；`main.rs`/`lib.rs` 注册插件；`capabilities/` 加 `updater:default`；`tauri.conf.json` 配 `plugins.updater.endpoints`（GitHub Release 的 latest.json）＋`pubkey`；release.yml 加 `TAURI_SIGNING_PRIVATE_KEY`/`_PASSWORD` secrets 并上传 latest.json；前端加「检查更新」入口。Tauri v2 官方文档 §Updater 全链可走通。 |
| R-2 | **安装包无代码签名** | SmartScreen「未知发布者」警告，企业策略严格的机器装不上 | 需购 OV/EV 证书；打包侧在 `bundle.windows` 配 `signCommand`（signtool 调用）；CI 走 secrets。⛔ 自签证书（与用户自制的假安全无差）。 |
| R-3 | **Agent 后端依赖系统 Node.js** | 无 Node 的机器上 Agent 面板全不可用（UI 如实显示，非静默坏） | 若要把「开箱可用」做满：把 Node 运行时随包（`bundle.resources` 加便携 node，+~30 MiB，spawn 指向包内路径）；或 mock-agent.mjs 编译成单 exe（Node SEA）。属产品取舍，需拍板。 |
| R-4 | **docs/CHANGELOG.md 全挂 Unreleased** | 首发版前无版本段可读 | 首次发版执行 §2 第②步时归并即可，非缺陷。 |

## 6. CI 分工（ci.yml ⇔ release.yml）

- `ci.yml`＝每 push/PR 的轻量门禁（Linux：tsc＋lint 棘轮＋vitest），故意不背 cargo（见该档头注）。
- `release.yml`＝出货那一下：tag `v*`→Windows 构建桌面安装包；tag `ext-v*`→Linux 构建 vsix；
  `workflow_dispatch` 两线都构建只传 Artifacts（试包用）。两个 job 都有**tag⇔版本号对账**闸，
  对不上当场红。⚠ 本工作流写成后尚未在 GitHub 真跑过（本地等价链 R375 已通）——
  首次 tag 发布后把该句摘牌并回填实测读数。
