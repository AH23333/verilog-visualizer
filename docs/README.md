# 文档地图 / Documentation Index

> 本目录按 [diátaxis](https://diataxis.fr/) 框架组织：**教程**（学习导向）→ **操作指南**（任务导向）→ **参考**（信息导向）→ **解释**（理解导向）。
> Docs are organized with the [diátaxis](https://diataxis.fr/) framework: **tutorials** (learning) → **how-to guides** (tasks) → **reference** (information) → **explanation** (understanding).

## 活文档 / Living Docs

| 象限 Quadrant | 文档 Doc | 读者 |
|---------------|----------|------|
| ⭐ **接手入口** | [HANDOFF_2026-11-09.md](./HANDOFF_2026-11-09.md) **冷启动先读这颗**：今日现状／HEAD 与四批未提交改动的归责／环境站两条 export／已验与未验的分界／在册十颗队列＋**册外欠账**（名册尺射程外那族，含另一路代理留下的观察项）／硬纪律／会咬人的尺 | 另一路代理接手时（先读这颗，再读下一行） |
| 🔍 评审（当日快照） | [CODE-REVIEW-2026-11-09.md](./archive/CODE-REVIEW-2026-11-09.md) 另一路代理的十五轮深检（九处修复＋十五条回归＋观察项一批）——**码已由 R437 自己验树核过**；它那两处残留差集、一处举证错看接手入口第 3A／6B 节，观察项（**可定位九颗**＋⑥ 号轴缺口）看第 6A 节。⚠ 按 `docPointers` 口径「带日期的评审档⛔ 吃」⇒刻意**⛔ 登记**进 `liveDocs`（叙述当时，⛔ 承诺今日在场） | 接手者／质检（⛔ 当现状账，现状以接手入口为准） |
| ⭐ **准绳** | [PRODUCT_FORM_AND_HANDOFF.md](./PRODUCT_FORM_AND_HANDOFF.md) **今天的产品形态＝一份 `dist/` 两颗壳**（Tauri 桌面壳＋VS Code 扩展壳）；§3 线协议名册、§4 在册未修名册、§6 真机点验单、§7/§8 工作树与会话快照 | 所有接手者（⛔ 整档读，按交接档第 9 节挑节） |
|  教程 Tutorial | [GETTING_STARTED.md](./GETTING_STARTED.md) 入门指南 | 新用户（双语） |
| 🔧 指南 How-to | [USER_GUIDE.md](../docs/USER_GUIDE.md) 用户指南 | 使用者（双语） |
| 🔧 指南 How-to | [DEVELOPMENT.md](./DEVELOPMENT.md) 开发与测试 | 贡献者（双语） |
| 🚀 指南 How-to | [RELEASE.md](./RELEASE.md) 发布与安装包（发版流程／装·用·升／体积基线／缺口交接清单） | 发布者 |
| 📖 参考 Reference | [ARCHITECTURE.md](./ARCHITECTURE.md) 架构总览 | 开发者（双语） |
| 📖 参考 Reference | [API_REFERENCE.md](./API_REFERENCE.md) 统一调用层工具表（**生成物**：`pnpm api:doc`，手改无效） | 集成方 / agent |
| 🏗 协议 Reference | [CONFIG_PROTOCOL.md](./CONFIG_PROTOCOL.md) 配置与 API 层协议（§9 三闸/审计，§9.7 agent 深度四档 D0–D3） | 架构 |
| 📖 解释 Explanation | [AGENT_PRODUCT_ARCHITECTURE.md](./AGENT_PRODUCT_ARCHITECTURE.md) Agent 产品架构与逐项可行性（含 R155 落地进度） | 架构 |
| 🧪 参考 Reference | [GATE_LAYERS.md](./GATE_LAYERS.md) 闸门分层与跑批读数 ｜ [FILESYSTEM_CHECKLIST.md](./FILESYSTEM_CHECKLIST.md) 两模式文件系统点验单 ｜ [REAL_HOST_E2E.md](./REAL_HOST_E2E.md) 真宿主 E2E 台架 | 开发/质检 |
| 📖 参考 Reference | [SANDBOX_DEV.md](./SANDBOX_DEV.md) 沙盒实现细节与探针教训 | 沙盒开发者 |
| 📖 参考 Reference | [FEATURES_BEYOND_PLAN.md](./FEATURES_BEYOND_PLAN.md) 超越 OpenCircuits 特性对照 | 产品 |
| 🧾 用户向盘点（11-08 快照） | [KNOWN_ISSUES_2026-11-08.md](./archive/KNOWN_ISSUES_2026-11-08.md) 已知问题总账（四档证据口径）｜[ACCEPTANCE_2026-11-08.md](./archive/ACCEPTANCE_2026-11-08.md) 逐条验收步骤｜[USER_GUIDE_2026-11-08.md](./archive/USER_GUIDE_2026-11-08.md) 上手指南｜[BACKLOG_SPECS_2026-11-08.md](./archive/BACKLOG_SPECS_2026-11-08.md) 待实现项产品口径｜[NIGHT_WORKORDER_2026-11-08.md](./archive/NIGHT_WORKORDER_2026-11-08.md) 当夜各线交付 | 用户／接手者（**快照**：现状以卷首那颗接手入口为准；已知问题与验收两份已加 2026-11-09 同步注记） |
| 🗂 交接（历史） | [HANDOFF.md](./HANDOFF.md)（10-20）｜[HANDOFF_NEXT.md](./HANDOFF_NEXT.md)（11-02）｜[HANDOFF_LOW_BATTERY_2026-11-04.md](./archive/HANDOFF_LOW_BATTERY_2026-11-04.md)（11-05）——**⛔ 当现状引用** | 考古 |
| 🗂 台账（历史） | [MIGRATION_VSCODE.md](./MIGRATION_VSCODE.md) VS Code 套壳迁移台账（R136–R141 读数照留；"扩展壳⛔ 是终点"那句已被三次定形取代，看它卷首 banner） | 贡献者 |
| ⛔ **废止路线** | [../studio/README.md](../studio/README.md) 自带 Code - OSS 分支出独立二进制——**已废止**（`PRODUCT_FORM` §4#10：那份 fork 留着但⛔ 再基于它开发；日常起扩展壳用 `pnpm app:vscode`） | 考古 |
| 📜 解释 Explanation | [CHANGELOG.md](./CHANGELOG.md) 变更日志 | 所有人 |
| 📜 解释 Explanation | [AGENT_ARCH_DECISION.md](./AGENT_ARCH_DECISION.md) Agent 集成架构决策（ADR） | 架构 |
| ⚖️ 合规 Legal | [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) 第三方许可声明 | 法务/发布 |
| 🧾 账本 Ledger | [PROJECT_DEEP_REVIEW_2026-10-05.md](./archive/PROJECT_DEEP_REVIEW_2026-10-05.md) 审查与整改账本（卷一~卷四十四） | 开发/质检 |

## 归档 / Archive

[archive/](./archive/) 内为**历史快照**（可行性分析、交接文档、阶段评审、QC 指令链等）——
反映的是当时状态，结论可能已被后续批次推翻；**不要**作为现状依据引用。
Historical snapshots. They reflect the state at the time of writing; later batches may
have overturned their conclusions — do not cite them as current truth.

## 账本阅读法 / How to read the ledger

`PROJECT_DEEP_REVIEW_2026-10-05.md` 是持续追加的整改账本：卷一~五为初始深度审查
（P0~P3 分级发现），卷六起为逐批次开发/质检记录（每卷 = 一个 R 批次或一次用户报障
的「根因 → 修复 → 闸门读数」全链）。检索方式：按 `R<编号>` 或报障原文关键词全文搜索。
