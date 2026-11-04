# 新差距盘点 · backlog（批次⑦，2026-11-03 现读）

> 性质：**只出清单，先不动手**。来源＝既有盘点档（`UI_ISSUES_LEDGER.md`、`TAURI_PARITY_MAP.md`、`PROJECT_DEEP_REVIEW_2026-10-05.md`、`GATE_LAYERS.md`、`HANDOFF_NEXT.md`）里**尚未做**的条目 + 本轮实地抽查（每条带证据）。
> 排序尺＝**用户可感知 × 风险**（假功能最伤信任，排最前）。台账里已销行（✅/已修/R 号落）的一律**不再抄**；台账落后于现实的，单列在 §8。

## 1. 设置项有开关但代码没读（假功能面，最伤信任）★必盘项

设置页名册主人＝`shared/hostConfig.ts` 的 `VV_SPECS`（16 颗折叠项）+ `language`，共 **17 颗**；`SettingsPanel.tsx` 逐颗出控件。逐颗核生产读者后：

| 键 | 桌面壳 | 扩展壳 | 判 |
|---|---|---|---|
| `compile.yosysOptions` | ✅ ⑧-1 接线：画布 `useHostCompile` 现拉折叠 `compile` → `verilog.ts::parseYosysOptions` **白名单折成 argv**（只收 `-D 名[=值]` define），拼在脚本文件前交 `callMain`（数组进、不经 shell）；非法 token 丢弃并进诊断日志上屏 | ✅ 同左（两壳共用同一颗画布引擎 `compileVerilog`，yosys 调用路径都在 ⇒ 无壳需撤项） | **已接线**（证人：`verilogRuntime.test.ts` ⑧-1 组） |
| `compile.noFlatten` | ⏸ ⑧-1 挂方案：现流从不跑 `flatten` ⇒ true＝今天；要让它真会动，唯一诚实映射是 false⇒脚本追加固定 `flatten`，但这要求**默认翻面 false→true**（否则 1187 测基线与 subcircuits 下钻全翻）。翻默认要同步 `src-tauri/src/protocol.rs` 的 VV_SPECS Rust 镜像——该文件正被他人在途改动 ⇒ **撞车停手，待撞车解除或另裁**（2026-11-04 批次⑬开工复核：`protocol.rs` 仍 `M` 在途，本批未动，维持挂账） | 同左 | **待裁决（方案已列，本批复核仍 blocked）** |
| `compile.noOpt` | ✅ ⑧-1 接线：true ⇒ 旧流四颗 `opt` 全换**固定字面量** `opt_clean`（上游 yosys2digitaljs 对 `optimize:false` 的同款映射：不做优化、只清线）；默认 false＝逐字节同今天 | 同左 | **已接线**（同上证人） |
| `compile.autoRecompile` | ✅ ⑧-2 补通路：桌面侧 `src/canvas/autoRecompile.ts` 真读者（CanvasApp/useHostCompile/desktop.ts 接线，保存→去抖重编译） | ✅ 真读者 `compilePanel.ts:137` | **已接线**（证人：`tests/unit/autoRecompile.test.ts`，97758c0） |

其余 13 颗均有真读者（抽查证据在案）：`topModule`（verilog.ts:26／compilePanel.ts:61）、`gridSize/snapToGrid/defaultBits/autoStartSim`（SandboxCanvas.tsx:573-613）、`showGrid/wireStyle/simSpeedMs`（SandboxCanvas.tsx:1526-1551）、`foldConstants`（displayFold.ts:60）、`bindings.policy`（CanvasApp.tsx:205／DocApp.tsx:51）、`agent.backend`（agent.rs:150／ChatPanel.tsx:166）、`agent.allowShell`（mcpserver.rs:624／toolRegistry.ts:194）、`language`（webviewAssets.ts:43 + SettingsPanel applyLanguageSetting）。

**处置记录**（批次⑧ 用户裁决：接线、⛔ 删——删＝砍能力）：`yosysOptions`/`noOpt` 已接进 `verilog.ts` 拼装处（白名单/固定字面量，⛔ 自由文本入命令）；`noFlatten` 因需翻默认＋`protocol.rs` 在途撞车而挂方案（见上行）；`autoRecompile` 桌面侧走⑧-2 补通路。两壳共用画布引擎，均有 yosys 调用路径 ⇒ 无设置项需从壳撤。

## 2. 快捷键冲突未裁决（MAP #31）
- ~~`auditBindings`（`verilogViz.bindings.audit`）**至今从未真跑**~~ ⇒ **批次⑧-3 更正并真跑**：
  账面两处失真——①常驻证人早有：`extensionHost.test.ts:2761` 起整条宿主链（命令→executeTool→
  `collectInstanceHitsFull` BFS）并断言 hits＋写全落表，一直在跑；②`bindings.policy` 现读＝**两档**
  `auto|strict`（`gateSystem.ts:135-137`），⛔ "strict/warn/quiet 三档"。
  本批一次性真跑实际输出（内存假盘 top.djs：adder 已录／counter 未录）：
  `{"hits":[{"ctx":"top.djs","name":"counter","file":"parts/counter.djs"}],"truncated":false,"unexpanded":0}`
  ——已录不吃账、未录同名兜底进账，语义对。
  ~~**余留真差距**（照实挂账）：桌面壳无 audit 入口（MAP #29「面板无入口」）；strict 档行为分支
  （`gateSystem.ts:171`）只有 manual-notes 手点〔OK·A/D〕，⛔ 常驻单测证人。~~
  ⇒ **批次⑬ 销账**：桌面 audit 入口已随 a76b5ff 入账（`CanvasCmd:'auditBindings'` 走 R401 总线，
  命令面板 definitions.ts:170 可点）；strict 分支常驻证人已入 `tests/unit/lib.test.ts`（6aee687，五段断言＋反向自证：
  摘 `gateSystem.ts:171` 后断言①红 19/1、复原 20/20）。本条两尾全闭。
- 后果：冲突"已裁决"（#180 把 F5 让给运行活动件）只立了字据，没立证人。
- **处置候选**（键位快照那半仍成立）：落一份"当前键位表 + 冲突清单"快照进档。

## 3. 错误提示带可操作动作（action）——能力已具备、调用点没用上
- ~~`noticeService` 已支持 `action:{label,run}`（批次⑤加），但 `SandboxCanvas` 的 `showToast` 封装写死不带 action~~
  ⇒ **批次⑬ 现读核账：账面滞后，批次⑩ 已把主体做完**——
  ① 漏斗已透传 opts（现读 SandboxCanvas.tsx:297，action/sticky 全通）；
  ② SVG 导出失败→「重试」（sticky，:2524-2526）；③ 网表导出失败→「重试」（:2545-2547）；
  ④ 部件空/损坏→「打开部件」切档去修（:2637-2641）；⑤ 绑定审计→「写全配置」（audit 臂 :309-310
  ＋ doc 横幅 :3418 同源）。
  **余留真差距**（照实挂账）：「导出失败→**查看日志**」那半未做——现失败只把 `why` 截 60 字符塞 toast；
  底面板输出页真源＝**编译留档**（`BottomPanel.tsx:5,75` 读 `bridgeCompileLogSnapshot()`＝宿主 .vv/logs
  「上次编译」档），导出失败根本不在档里。补真「查看日志」先要裁日志落处：①宿主留档扩非编译通道
  （动 Rust 写档语义）或 ②壳内 in-memory 输出缓冲（刷新即丢，VS Code Output channel 其实也这样）——
  裁完才有「画布→壳开底面板切输出」频道（ideBus 现无）的接线对象。单挂钮⛔ 先落＝假功能，落处＋频道必须同批。**「绑定解析失败→打开配置档」判不成立**：沙盒模式绑定存 localStorage 文件档内
  （file.partBindings），没有"配置档"可开；doc 模式出路已是「写全配置」（⑤），不再另造。

## 4. 菜单/右键菜单 vs VS Code 对齐（MAP 残余）
- W0-W4 波次已收官（R407-R419），MAP 上仍挂的：
  - `importFile/importWiring/importNetlist` 走**系统文件选择器**（MAP:56-58，W3 低优）——与 VS Code 的原生文件对话框习惯有差，属"载体差"非"缺脸"。
  - `auditBindings` 面板入口（MAP:67）——见 §2。
- 右键菜单本体（画布/文件树/部件）r34/r17/r46 族有活闸看着，无未做条目。

## 5. 状态栏真反映状态
- I3（"姿态读数：问不出"）已销（R403 后一行 import 合上，HANDOFF:12）——**不再抄**。
- 现读余留：状态栏左＝工程目录或"没能问到工程目录"、右＝sources/docs 列出数（IdeShell.tsx:1416-1423），数据源为真 `bridgeStatus` 订阅，形状可信；**但"列出数"是否随编译/文件变更实时刷新**未证（更新触发链＝approval/agent done/error，statusDock.ts:64-90，⛔ 轮询）。
- **处置候选**：给"编译完成后状态栏数字变了"补一颗真机断言。

## 6. 多窗口/多标签
- I5（AI 面板独立 OS 浮窗）已按用户裁决结案＝归位 dockview 右坞（R408，HANDOFF:43）——**不再抄**。
- 未盘（本轮查无证据面）：①应用级多窗（开第二颗 IDE 窗）在桌面壳是否存在及其状态同步——现读只见 OS 资源管理器窗（revealInOS），**查无应用多窗**；②"同一文件⛔ 开两格"已有 r34 [7] 证人（沙盒 .djs）；③编译侧 .v 的 tab 防重、跨窗 tab 迁移——**无证人**。
- **处置候选**：先定产品口径（要不要多窗），再谈闸。
- **批次⑫-B「打开项目/文件询问」挂账 ⇒ 批次⑭ 已拆分（TS 侧入账、Rust 侧留设计）**：`openFoldersInNewWindow`/`openFilesInNewWindow` 三值＋询问＋记住选择在 TS 侧可做，但「本窗口打开」要求**同窗口换工作区根**——现读 `src-tauri/src/main.rs:466-472` 明注 project_dir 在本进程生命周期内不变（文件服务/协议根都从它派生），且 `spawn_project`（main.rs:74）永远新进程；真换根需 Rust 侧根交换机制，⛔ 只做壳（用户调性红线）。
  - **批次⑭ TS 侧已入账**（7b02b3d/b749722/f5d735c）：名册 `shared/hostConfig.ts::VV_WINDOW_OPEN_MODE`（两颗键住 VS Code 自家 `window.` 命名空间＝⛔ 进 verilogViz 折叠表，避开 tauriMirror/writeRoster 与 Rust 镜像的等式钉）；决策主人 `shared/windowOpenMode.ts`（3 值×remember×保形改写，证人 `tests/unit/windowOpenMode.test.ts` 6 段含源码钉：Home 3 处＋IdeShell 2 处全走共用臂、⛔ 再直调 `vvh_open_project`）；询问框 `showPickWithRemember`（「在新窗口打开/在本窗口打开」＋「记住我的选择，不再询问」复选框，Esc/遮罩＝取消＝不打开）；设置页 SettingsPanel「窗口」节（桌面壳独有，读写走 `readAnyText`/`writeTextFile` 直改 `.vscode/settings.json` 顶层）。
  - **诚实回退（本批红线兑现）**：桌面壳选中「本窗口打开」＝明示「本窗口打开暂未支持（同窗换根待宿主侧落地），已在新窗口打开」再走新窗——⛔ 静默退化成新开标签、⛔ 假装"已在本窗口打开"（`openWindowDecision.ts` 注释＋本节挂账＝待根交换落地后接真）。
  - **Rust 侧批次⑮ 已入账**（aef7b7f，照 `docs/RUST_ROOT_SWAP_DESIGN_2026-11-04.md`）：`swap_root_core` 原子换根（⛔ 半切换）＋`project_generation` 代数本体＋watcher 停起拆分＋四颗拒单小码＋command 面 `swap_project_root`（落 main.rs——设计 §8 原拟 protocol.rs，按 §4 command 形状与 vvh_open_project 先例落 command 面）；证人 root_swap_tests 8 颗（含 icacls 真拒读＋注入回滚）＋反向自证 5 红复原。
  - **前端接真批次⑮ 已入账**（本批，照设计 §7）：`openProjectWindow`「本窗」臂改调 `swap_project_root`（closeGuard 前置＝`registerRootSwapHooks` 挂钩由 IdeShell 注册、只拦脏格、取消＝不换根；诚实回退腿保留＝桥/命令不在场或弹框路径拿不到时明示再走新窗）；`fsChanged root-swapped` 事件腿＝`applyRootSwap`（先关所有格→补 welcome→`setSrcOverride(null)`→搜索清零→`quickDirty`→`reload()`＝清 dockview/重拉树/重置沙盒/重载设置〔SettingsPanel key=projectRoot〕/刷标题）；`root-swap-failed` 不重置＝旧根原样。失败四码→可操作文案映射住 `rootSwap.ts`（证人 `tests/unit/rootSwap.test.ts` 5 段＋`windowOpenMode.test.ts` ⑦⑧）。**待接**：① protocol.rs 各臂 generation 比对（§1 行4-5，protocol.rs 他人在途）；② 真机闸三腿（设计 §6/§7 复现步骤，本批⛔ 真机＝blocked）；③「打开工程文件夹」弹框路径 TS 拿不到＝需一颗回路径的选框 RPC 才能在本窗臂换根（现走诚实回退）。
  - **扩展壳真读者口径**：扩展壳查无自开窗口入口（开文件夹/开文件归 VS Code 宿主自家兑现这两颗键）＝⛔ 在扩展侧摆第二张脸（同名两义那族），桌面壳读者＝上述 5 处入口＋设置页。
  - **文件那一颗键（`openFilesInNewWindow`）桌面消费臂缺口**：桌面壳"从外部开一扇文件窗"归 Rust spawn 路（双击 .djs/命令行带参），TS 侧查无消费臂＝⛔ 假接线；决策函数照管 `kind:'file'`（单测在案），落地设计 §7 已列接真清单。

## 7. 闸面可信度余债（批次⑥顺带盘出）
- **在册判定档恒 `process.exit(0)` 共 7 颗** ⇒ **批次⑧-3 全修（零退役）**：r18-r22 退出码改随 fail 下落
  （r18 的 NOVERDICT 腿 fail=0 照旧回 0 不误伤）；r16（名册外测量档）加 fatal 旗标——FATAL 落 exit=1；
  r99 的 :86 实为不可达死线（:85 已 fail-based exit），摘线即清。**反向自证七颗全真红**：逐颗指错
  浏览器目标真跑（r16/r18 走 `EDGE_PATH` 环境变量、r19-r22/r99 临时改 EDGE 常量跑完即原），当场 FATAL/FAIL
  且 exit=1，临时改动全部还原（git diff 复核只剩退出码 hunk）。r17 先例 48773e1。
- **GATE_LAYERS §④ 幽灵清理** ⇒ **批次⑧-3 现读销账**：盘上逐颗 grep，那 5 行预热死引用**早已不在**
  （r60/r65/r68/r71/r76 档内 `fileStore` = 0 命中）、r90 注释也已自注「当日读数」——幽灵＝文档账面滞后，
  非盘上真有死引用；GATE_LAYERS.md §④ 待办两笔照真身勾销。
- **全量 run-all 净读数**：本窗只真跑了 4 把 + 定向；84 格全量跑批（约半小时）未做——GATE_LAYERS 的 61 RED 族谱是 2026-10-18 旧账，现状⛔ 当事实念。
- **vitest 文件数差** ⇒ **⑧-5 查清，无档漏跑**：
  ①现读＝名册与实跑完全一致——vitest `--reporter=json` 实收集 83 档，与树 `tests/unit/*.test.ts|.mjs`
  做差集为空（逐档比对，非只比总数）。
  ②82→83 的差＝⑧-2 新建 `autoRecompile.test.ts`（97758c0）；批次⑦当时树就是 82 档，读数没错。
  ③**"批次②汇总记 83 文件"本身是账面误记**：批次②末档（8f46be5）树实测 79 档——a11ySurface/diskDegrade/
  sandboxToast 是批次③④⑤逐个出生的，83 档当时不可能存在；1187 测也是⑤/⑥期账面。批次②汇总原文
  文档与会话记忆两头都寻不到出处。＝"账面骗人"案再发一笔，照实记档。

## 8. 台账滞后于现实（账面收口面）
- ~~I5 仍挂 ☐~~ ⇒ **⑧-4 现读：本笔即账面骗人**——`UI_ISSUES_LEDGER.md` I5 行（现读 :11）早已写
  **已修（R408）**、击破顺序行也已划掉；批次⑦抄的是过期行号（:16 现属 I6）。无账可改，照实销。
- `UI_ISSUES_LEDGER.md` I8 ⇒ **⑧-4 已销行**：处置列回刷为波次全收官（openExamples R411／revealInOS R412／
  jsonValidation R415-417／togglePartRole R418／duplicateFolder R419），唯一尾巴＝reveal 真机点验（候 r420）。
- `TAURI_PARITY_MAP.md:34` #28 revealInOS ⇒ **⑧-4 已回刷**：❌"并 W3 #10"→ ✅A（R412 §8IO），
  尾巴（真机点验候 r420）写进处置列，与 :49 波次账对齐。
- `PROJECT_DEEP_REVIEW` 欠账册：T-2/T-1 已闭；**T-3**（HierarchyViewer/ModulePanel 把外部模块清单当实例清单用）现状未复核；**T-4** 跨模式绑定弹窗双档**等他裁决**（DEEP_REVIEW:158）；**T-5** 导出"永远白底浅器件"供贴文档的调色映射**等他裁决**（DEEP_REVIEW:159-160）。

## 9. 排序总览（用户可感知 × 风险，高→低）
1. §1 设置假功能 3 颗 + 半接线 1 颗（看得见、点得动、没效果＝信任直伤）
2. §2 auditBindings 从未真跑（快捷键"已裁决"无证人）
3. §7 闸面余债（假绿面，工程可信度地基；exit-0 七颗是现成的同款裂口）
4. §3 错误提示无出路（可感知，但多数路径有文案，痛感次一档）
5. §8 台账销行收口（骗下一个读档的人，HANDOFF §6① 已立过案）
6. §5 状态栏刷新证人 / §6 多窗口口径（先定产品口径再动）
7. §4 MAP 残余低优（载体差，非缺功能）
