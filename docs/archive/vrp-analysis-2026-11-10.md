# vrp 项目分析报告：verilog-visualizer（2026-11-10）

> 分析工具：[vibe-restruct-pipe](../vibe-restruct-pipe/README.md)（vrp）全链管道。
> 分析工件（.vrp/、.code-atlas/）已在提取结论后清理，本文为留存产物。
> 注：盘点阶段曾按扩展名粗记为"Verilog 项目"，实为 **Tauri 桌面应用**（Rust + TypeScript/React），Verilog 是其处理的测试样本（`.v` 仅 53 符号），特此更正。

## 一、数据概览

| 指标 | 值 | 说明 |
|---|---|---|
| 符号 / 边 | 26851 / 90054 | 磁盘 65k 文件大部分是测试样本与缓存；git 跟踪 1036 个 |
| CA↔CBM 一致性 | agreement 65.6% | ca_calls 10347 vs cbm_calls 43367（悬殊来自压缩 bundle 符号） |
| similar_to（P2） | 14178 对 | 主体是 docs/arch-diagrams（archify 生成图）与测试样本 |
| 死代码候选 | 0 | — |
| 技术栈 | Tauri：src-tauri（Rust）+ src（React/TS）+ shared + extension（VSCode 扩展）+ digitaljs 电路仿真 | Verilog→电路图可视化 |

## 二、核心发现与建议（按优先级）

### A. `src-tauri/src/protocol.rs` 巨石（11299 行，最高优先级）

全项目最大源文件（484 符号），一个 `.rs` 文件承载 11k+ 行——大概率是 Tauri 的 IPC/命令层全部堆在一个文件里（`#[tauri::command]` 集合 + 协议类型）。Rust 社区惯例是按域拆 `mod`。

**建议**：按命令域拆分为 `protocol/` 模块目录（如 `protocol/compile.rs`（Yosys 调用）、`protocol/render.rs`（图数据生成）、`protocol/files.rs`（样本管理）、`protocol/mod.rs` 保持公共类型与 re-export）。机械移动 + `mod` 声明，编译器全程护航，行为零变化。

### B. `.git-broken-backup/` 目录被提交（高优先级，仓库卫生事故）

仓库里有一个**损坏 git 仓库的完整元数据目录备份**（`hooks/info/logs/objects/refs/COMMIT_EDITMSG`——即一个坏掉的 `.git`），且其中 34 个文件**被当前仓库 git 跟踪**。这会：
- 永久携带历史损坏对象（`objects/` 二进制）；
- 对一切工具（索引、搜索、grep）制造噪音；
- 极易误导（看起来像嵌套 git 仓库/子模块）。

**建议**：
1. 确认其中没有唯一未恢复的对象后（`git fsck` 该备份目录），`git rm -r --cached .git-broken-backup/` 并从磁盘删除；
2. 若其中有需保留的损坏历史对象，先打包归档到仓库外再清理。

### C. `public/digitaljs.js` 超压缩 bundle（3 行 / 5675 符号，中优先级）

数字电路仿真库以**单行压缩 bundle** 形态入仓（3 行、5675 个符号、`GD` fan-in 1084 霸榜）。压缩文件对代码工具完全不可读。

**建议**：
1. 若 digitaljs 有上游源（它本就是开源库），改为构建期从 npm/源码构建，仓库只留锁定版本号；
2. 若必须入仓（离线/补丁需求），保留 bundle 但将代码工具排除 `public/digitaljs.js`，并在 README 注明上游版本与本地补丁点。

### D. `docs/arch-diagrams/` 生成图 + 测试样本入索引（工具侧）

archify 生成的 9 张架构图（各 358 符号、页间 254 相似）与 `tests/` 的 `.sample`/`.v` 样本（tests/ 6676 符号）是索引噪音大头。文档与测试资产位置正确，无需移动；常驻代码工具排除 `docs/**`、`tests/**/*.sample`、`tests/**/*.v` 即可。

## 三、值得肯定的结构

- **Tauri 前后端分层清楚**：`src/`（React/TS 2584 符号）+ `shared/`（前后端共享类型 1824）+ `src-tauri/`（Rust）+ `extension/`（VSCode 扩展 1293）各自独立；
- **i18n 门面集中**：`src/i18n/index.ts` 的 `t`（fan-in 223）单点出口；
- **架构文档意识好**：9 张 archify 架构图覆盖 layers/forms/compile/agent/rpc/gates 全景。

## 四、方法说明

- 数据来自 vrp facts.db 与 `git ls-files` 交叉核实；
- 分析工件已清理（.vrp/、.code-atlas/）；复现：`python -m vrp run <repo>`。

---

## 五、盘上复核与裁决（2026-11-10 深审会话，逐条实测）

> 复核方法：全部结论出自当回合亲手执行（zlib 验尸 / git alternates 复活体检 / 引用面 grep），不采信转述。

| 案 | 裁决 | 实测依据 |
|---|---|---|
| A protocol.rs 拆分 | **关切成立、方案不适用、缓议** | 11840 行属实；但 `#[tauri::command]`=0——它是 **vvh 线协议分发层**（文件头自白：与扩展壳 dispatch.ts 同一份 RPC_methods 方法名表、"加一颗方法三处一起改"纪律+漂移闸）。拆分轴得按 vvh 方法域来，且牵动三壳一致性与漂移闸——外部粗粒度 compile/render/files 切法会砍在关节上。列入择期专项，按 R126 拆分先例节奏走。 |
| B .git-broken-backup 清理 | **采纳但方式改写（事故→文物）** | 并非"意外提交"：8b75165 disaster-recovery 留档，且 .gitignore 已写忽略条目=当时本意清理只差 `rm --cached`。验尸反转价值：6 个 loose object 全部完好，含 **R32 时代孤儿 commit 壳**（其 tree 全网已失=内容不可复活，与"R33-R36 对象丢失"自白相符），但 **commit message 元数据完好在档**（见下抢救节）。处置：目录整体移出仓库外归档（不删除）+ 解除跟踪。 |
| C public/digitaljs.js | **驳回（建议已过期）** | 是活的刻意 vendoring：globals.ts 载明 8.6MB 大资源不入 bundle 的理由与 BASE_URL 路径口径、CSP 白名单在案、THIRD_PARTY_NOTICES 早已含上游+0.14.2+BSD-2-Clause+LICENSE 保留条款——文档的方案 2 项目已做且更完备。npm dep 为版本锚并存。 |
| D 工具索引排除 | **工具侧事项，项目侧 no-op** | .npm-cache/.npm-local-cache/.tmpbuild/.vv 均已 ignore（实测 .gitignore）；docs/tests 排除应在 vrp 自身配置，非仓库变更。 |

### 附：备份抢救的失落时代证物（本目录解除跟踪前自对象库直读）

```text
commit 00678e9cb51c243ece5ab8fdd39c7c4691a9b956
tree   b83b7cbd7c0ddfcc335c81914f7fdfc57e20e964（已全网缺失——内容不可复活）
parent 55e5695649c7a9faef37357ee4cd5a279ad6c92b
author AH <3469726343@qq.com> 1791013437 +0800

    test(sandbox): R32 验收 14 项全绿；R25/R27/R30/R31 适配折叠面板与面板语境

    - 新增 tests/r32-verify.cjs：侧栏拖宽持久化 / 面板语境保持 / 自定义门保存+二级菜单放置
      + 放大镜展开 / 折叠分组 / 主模式电路一键复制到沙盒并二次编辑 / 无页面异常
    - R32 起沙盒按 IDE 语境落「文件」面板 + 部件库分组默认折叠：
      R25/R27 补切「部件」面板，R25/R27/R30/R31 统一加「展开全部分组」步骤
    - R31 [2] 改为断言二级分类菜单（9 个分类，不再平铺 20+ 器件）
```

另 5 对象：4 blob（含 React 组件×2、R35 验收脚本文本、内部电路查看弹窗组件）+1 tree（639B 根树，gitignore/vscode 等条目名可读）。
它们佐证：当年重建时"丢失"声明属实的是**内容链**（tree 缺失），而散件元数据与部分 blob 幸存于本备份——归档移存后仍可在仓库外完整取得。
