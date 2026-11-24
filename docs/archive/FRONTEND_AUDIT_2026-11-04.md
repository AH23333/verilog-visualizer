# 前端全面审查报告（2026-11-04）

审查方式：四轮只读静态深读（本人 + 4 路分区探查），关键条目全部由本人亲自复核行号。**本轮未跑测试/构建/dev server/Playwright**（机器刚出过并发资源耗尽事故）——性能条目为静态分解，标"未实测"。

## 结论先行

前端整体质量高：关闭守卫、外部改动对账、命令注册表、i18n 闸、拖拽拦截等近期批次都有真防护。本轮新确证仅 **1 颗**（P3），另有 6 颗前轮已报仍未修的尾巴（P2×1、P3×5）。无 P0/P1。

---

## 一、本轮新确证

### N1｜剪切粘贴文件夹到自己的后代目录：UI 不拦，报错是宿主原始 OS 错【P3】

- **位置**：[ExplorerOps.tsx L284-294](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/app/ExplorerOps.tsx#L284-L294)
- **证据**：cut 支只挡原位（`if (to === p) continue;`），没有后代判据。`clip={cut:['a']}` 粘进 `a/b` → `to='a/b/a'` → `bridgeRenamePath('a','a/b/a')` → 宿主 `fs::rename` 在 Windows 上以 OS 错失败 → 进 failures 汇总闪脸，用户读到的是原始系统错误（"renamePath 没改：a → a/b/a（…）"）。
- **复现**：资源管理器剪切文件夹 `a` → 展开 `a` → 右键子目录 `b` → 粘贴。
- **后果**：操作安全失败（数据无损），但文案是错归因（像"移动失败"而非"不能移进自己里面"）。对比：拖拽路径已有 isDescendantTarget 拦截（含大小写护栏），粘贴路径没有同款判据。
- **修法**：cut 支加 `to === p || to.startsWith(p + '/')`（大小写不敏感，与 explorerTree.isDescendantTarget 同一颗主人）→ 跳过并计入一句人话（「不能移进它自己里面」i18n 键已存在，沙盒侧在用）。

## 二、前轮已报、本轮复核仍开着的尾巴

| # | 严重度 | 位置 | 一句话 | 复现 |
|---|---|---|---|---|
| C1 | P2（疑似/未验证） | [dragOpen.ts L7](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/app/dragOpen.ts#L7) | 注释承诺的「desk 侧 files 事件」全仓不存在；外部 OS 文件拖入无 window 级 `dragover/drop` preventDefault 兜底，`dragDropEnabled:false` 下行为取决于 WebView2 缺省（可能整窗导航＝状态全丢，**未验证**） | 从资源管理器拖一个文件到 IDE 窗口非落点区域 |
| C2 | P3（疑似） | [closeGuard.ts L55-62](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/app/closeGuard.ts#L55-L62) | `whenQuickInputIdle` 无超时：quickInput 队首若永不结算（渲染崩溃等极端形），`dialogQueue` 卡死＝后续脏格关闭守卫静默失效 | 极端：QuickInputLayer 渲染异常时点 × 关脏格 |
| C3 | P3 | protocol.rs L2871/L3577/L3960 | 三处 `as_bool().unwrap_or(false)` 坏类型静默吞（与 search.rs arg_bool 拒 BAD_ARGS 的自家纪律不一致；方向安全但报错错归因） | RPC 调 `writeTextFile` 传 `overwrite:"yes"` |
| C4 | P3 | protocol.rs L3578 | copyPath 只挡 `from==to`，目录可拷进自己子树（plan 预收集不死循环，但造出 `a/copy-of-a` 嵌套副本；VS Code 拒） | 资源管理器复制 `a` 粘贴进 `a/b`（copy 模式） |
| C5 | P3 | [i18n/index.ts L87](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/i18n/index.ts#L87) | 动态键登记制缺反向闸：闸只查 `SHARED_VOCAB ⊆ EN`，没有「CN_NAME/PALETTE/SANDBOX_PANEL_TITLE/WHY/SOURCE 值 ⊆ SHARED_VOCAB」——新增器件忘登记＝英文面静默露中文且全闸常绿 | 将来加器件时漏登记（现行键抽查齐全） |
| C6 | ~~P2~~→实测降级（不改码） | [SandboxCanvas.tsx L3192-3210](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/components/SandboxCanvas.tsx#L3192-L3210)、[SandboxFileTree.tsx L104](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/components/SandboxFileTree.tsx#L104) | 渲染期全量重建无 memo——**实测（2026-11-04 本机夹具）**：buildFolderTree(2000档/50夹) 0.667ms/次、hierarchyTree(500器件) 0.018ms/次，亚毫秒级 ⇒ 加 memo 不值得；留 tests/unit/sandboxPerf.test.ts 作量级哨兵（O(n²) 劣化当场红） | 沙盒每次 setState 都重算，但算力档远低于一帧预算 |

修法：C1 window 级兜底一行＋注释改正；C2 加超时（如 30s 放行并如实报）；C3 统一走 arg_bool 判法；C4 加段界前缀拒单；C5 i18n.test.ts 补五张表⊆SHARED_VOCAB 断言；C6 memo 键挂 commit 版本号或按面板可见惰性算。

## 三、本轮核实「已入账」清单（一行一条，不再展开）

拖拽批：假落点/拖后代拦截/大小写护栏/批量同名预检（c919633、c30b81d、9016a7e、r421 在册）｜sticky 挤帽（60d9964）｜去重三承诺（69f615e＋d0bda56 断言迁移）｜search 深度帽（775c595）｜ConfirmView Enter 死码（1ef6752）｜closeGuard 前缀剥离（c6c2cfa）｜recheckRef 消费（在途补）｜**commands run 异常兜底**（[registry.ts L168-178](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/app/commands/registry.ts#L168-L178) try/catch＋error notice，菜单 L201/palette 均收敛 runCommand，本轮亲核）｜closureOf strict 两面接线（6aee687）｜R420 explorer 引号修复收编（2acfda3，本线接管）。

## 四、分区排除清单（核查过、无问题）

- **编辑器区**：TabMenu 中键关闭过 closeGuard（[L71-72](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/app/TabMenu.tsx#L71-L72)）；菜单四项全走守卫（L105-115）；会话恢复坏 JSON/空布局→欢迎格兜底；脏标题 mount 自愈；外部改动三选一与模态互斥齐全；Monaco 大文件 2MB 帽诚实拒。
- **资源管理器**：拖拽多选/冲突预检/失败收集/原位 no-op 齐全；粘贴落点 childrenOf 现读；cut 成后清剪贴板；删除走宿主快照网（可经 listSnapshots/restoreSnapshot 找回）。
- **命令/搜索/通知**：keydown 命中才 preventDefault（VS Code 口径）；搜索视图空/忙/错/截断四态齐；notice 渲染层 aria-live＋role 分级、textContent 天然转义；BottomPanel tab 键盘导航有。
- **沙盒画布**：撤销/重做存在（Ctrl+Z/Y＋commit 撤销栈，[L2298-2320](file:///d:/Visual%20Studio%20Code/Something/verilog-visualizer/src/components/SandboxCanvas.tsx#L2298-L2320)）；主效应清理面齐（keydown/wheel/pan/RO/drcTimer）；autoRecompile 有 debounce＋pending 竞态处理；删除部件定义有诚实 toast＋快照兜底＋RebindDialog。
- **i18n 现行键**：近期批次（closeGuard/notice/拖拽/搜索）抽查全在 en.ts；完备性闸本体双向＋孤儿＋CJK＋DOM 写入全管（盲区＝C5 动态键反向）。

## 五、性能静态分解（未实测）

| 场景 | 路径 | 静态判断 |
|---|---|---|
| 首屏 | 会话恢复 fromJSON＋各格重载（每源码格一次 readSource RPC） | 格数多时 RPC 串发；localStorage 读同步快。风险低 |
| 大文件打开 | readSource/readAnyText 2MB 帽→诚实拒 | 不会卡死，帽外无预览（设计裁量） |
| 树展开 | childrenOf 懒加载单层＋DIR_CHILDREN_CAP 截断诚实 | 大目录单次 readdir，无递归，OK |
| 沙盒切换/编辑 | commit() 全图序列化＋hierarchyTree 渲染期全扫（C6） | 大画布下每击键/选中一次全图 serialize——**唯一值得实测的点** |
| 搜索 | Rust 侧四帽＋深度帽（truncatedReason 点名） | 有界，前端只渲染回包 |

**实测建议**（单开一轮、一次一个）：dev server＋Playwright 测 500 器件画布的选中/拖放帧时，验证 C6 是否到 P1。
