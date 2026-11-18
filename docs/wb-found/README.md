# WB 只读剖析报告 · 索引与结论

> **本目录是只读代码剖析产物，不含任何源码改动。**
> 生成时间：2026-11-13 17:20（GMT+8）· 追记 17:35
> 仓库根：`D:/Visual Studio Code/Something/verilog-visualizer`
> 快照口径：分支 `agent` · 剖析起点 HEAD `8a56e9d`（R454），**剖析终点 HEAD `12db950`（R455 批二）** · 工作树含大量未跟踪文件
> 用途：用户报障「Tauri 壳功能点极差 / 屎山」后，由独立只读视角做的深度剖析，供**当前在岗代理**与后续接手者对照。

---

## 0. 只读声明与快照纪律

- 本次**只读取** `src/`、`src-tauri/`、`extension/`、`shared/`、`docs/`、`package.json`、`tauri.conf.json` 等，**未修改任何源文件、配置或构建产物**；唯一写入是本目录下的 `.md`。
- ⚠ **另有代理在岗**：剖析期间 `src/app/openWindowDecision.ts`（16:58）、`src/app/UnifiedTree.tsx`（16:57）、`src/app/workbenchContextReport.ts` 等文件时间戳持续变化，说明这些文件正在被改动。本报告结论以**上述快照时刻盘上内容**为准，凡涉及活跃文件都标了「在修/未验证」。
- ⚠ `dist/` 构建产物时间戳（16:09）早于若干源码（16:57+）。若用户运行的是**未重新构建的产物**或生产包，屏幕上看到的可能与本文描述的源码现状不一致——这本身也是报障 ②⑦ 的可能成因之一，见 `02` 文档。
- 证据分级沿用仓库既有约定：**盘上现读**（有文件:行号 + 代码片段）＞ **仓库文档自述**（可能与实测脱节，见 `03`）＞ **推断**（明确标注）。

### ⚠ 0.1 剖析期间靶子移动了（17:35 追记，务必先读）

**在岗代理在本次剖析的 35 分钟内提交了两笔，恰好修掉本报告多条报障**：

| 提交 | 内容 | 命中报障 |
|---|---|---|
| `cd6e67e` R455 批一 | K1 `UnifiedTree` `indent={8}` → `{16}`（8px 被行内 codicon+chevron 视觉基座吞没＝**「完全没有缩进」的真因**）；K2 新增 `pick_project_folder` 让「在本窗口打开」真换根 | ①② |
| `12db950` R455 批二 | K3 侧栏四节堆叠 → **活动栏五视图、一档一满幅**（`sideView: 'explorer'\|'search'\|'src'\|'doc'\|'outline'`），同一时刻只挂载一棵 `UnifiedTree`；K4 双编译终端「非重复」定性与候选改词 | ④⑤⑧ |

其余路线写在 `12db950` 提交信息里：③⑥ 启动/打开慢 → R456「数字引擎按需化（yosys 22MB 冷拉）」；⑦ 右键绑定 →「MAP W 波对账」；⑨ 设置页 → R456/57。

**因此**：
- 本报告正文的「现状」描述以**剖析起点**为准，是**问题史与根因证据**，不是对当前 HEAD 的断言；
- 凡涉及上述 6 条，各文档已加「R455 期间修复」注记；
- `01` 的核心技术根因（三棵树同时挂载）**已被 K3 解决**，但治理根因（验收口径）与剩余 4 条（③⑥⑦⑨）**依旧成立**；
- 关键含义：本报告最有价值的产出已从「指出问题」转为「**解释为什么这 9 条会同时出现，以及还差什么**」。

---

## 1. 文档索引

| 文件 | 内容 | 先看给谁 |
|---|---|---|
| `README.md` | 本页：快照口径、一页结论、判定矩阵 | 所有人 |
| `01-贯穿性根因链.md` | **最重要**：一条根因如何同时引爆 5 条报障；以及「验收全绿但体验崩坏」的元问题 | 决策者 / 在岗代理 |
| `02-报障逐条剖析.md` | 用户 9 条抱怨逐条：现象 → 代码定位（文件:行号）→ 判定 → 根因 → 方向 | 修 bug 的人 |
| `03-架构与工程治理.md` | 「屎山」的结构性成因：单体文件、三树冗余、协议巨石、文档膨胀、验收口径失真、双壳语义漂移 | 决定重构顺序的人 |
| `04-优先级与验收建议.md` | P0/P1/P2 排序、建议的**用户可见行为**验收清单 | 排期 / 验收 |
| `05-VSCode插件独立打包与装包态核查.md` | **「能否单独打包出正常 VS Code 插件」原则核查**：双壳隔离性、清单/本地化/随包资源、实跑打包链、3 个打包风险、装包态真机验收步骤 | 发布 / 接手代理 |
| `06-MCP工具面审查.md` | **MCP 面齐全性 / 正确性 / 稳定性 / 测试覆盖**：UI 能力⊆MCP 差集、额外分析能力判定、5 个确证 bug、双壳分叉、端到端测试盲区、P0–P2 建议 | MCP 线 / 接手代理 |
| `07-R456余账收口与R457移交.md` | 挂账 7 条逐项状态、createFile 两颗契约判明、审计收了哪半/哪半在案、A1–A8 完整 R457 移交清单与分批建议 | 接手代理 / 排期 |
| `08-R457首批与后续可执行清单.md` | 首批真回归收口、画布指令回执协议、启动优化、工具注册批回退原因与下一批逐步落点（含第 0 步重录命令） | 接手代理 / 排期 |
| `09-Tauri全量深度审查.md` | src-tauri/ 34,525 行全量静态扫描 + 定点复核；CSP/ACL、CI Rust 测试缺口、递归拷贝丢链接、写面闸覆盖、命令注册对照、有意设计勿修清单 | 安全 / 接手代理 |
| `10-CSP真机点验清单.md` | 桌面壳 CSP 两阶段落地脚本（Report-Only 观测 → 收紧）、14 项真机点验表、B1/B2 nonce 方案、改完要同步的钉与文档 | 真机点验 / 安全 |
| `11-zcode清单收口.md` | `docs/zcode-found/` 497 行问题清单的收口状态：快照过期项、R458 已修 6 项、仍挂账 20+ 条与分批建议 | 排期 / 接手代理 |
| `12-R459真机点验结果与CSP开发交接.md` | CSP 阶段 A 真机实测（推翻 Report-Only meta 方案）、loose/strict 观测数据、真壳 CDP 状态、阶段 B 九步开发清单与要同步的钉 | 接手代理（CSP 收紧）/ 真机点验 |
| `13-R477真机点验结果与后续开发交接.md` | 真壳 CDP 链路跑通、R476 写面闸真机复验、elkjs 档大电路基线（displayOn 才是冻窗主因）、真壳 CSP strict/loose 对照、给其他代理的下一步 | 接手代理（CSP 阶段 B / 大电路根治）/ 真机点验 |
| `14-R478真机分段与方案册修正.md` | displayOn 真机分段归因（占 97.6%）、否决「合并后处理/引擎预热」两条伪根治、构建遮罩 bug 修复、valueLabel 大图降频、给接手代理的唯一根治线 | 接手代理（大电路根治）/ 真机点验 |
| `15-R479真机操控复检.md` | 遮罩整链真机 PASS（点示例→真编译→横幅摘除）、反事实自证 remove 是真证人、重新编译响应性、⚠ 单点快照采样陷阱方法论、14 项功能面剩余未点清单 | 接手代理 / 真机点验 |
| `16-R480审查对接与P0关洞.md` | 审查代理对接快报分诊、§7-1 user.* vm 沙箱 P0 宿主 RCE 关洞（空 realm＋realm 内重建＋先红后绿）、§7 P1 三颗立案 #222~#224、两问明文答复、P2·P3 分诊口径 | 安全 / 接手代理 / 名册分诊 |
| `17-R481三颗P1结案.md` | §7 P1 三颗（graphTiming 静默截断真因改正／graphDrc slice-gap 负载端分组／djsVerilog 向量门+归一化）两壳对称修、反向自证夹具、结案读数、Rust 编译环境缺口 | 接手代理 / graph 族内核 |
| `18-R482两颗P2与R475b定谳.md` | §7 余下两颗 P2（保留前缀误拒两壳对称／compileClosure 预填空串静默丢档）先红后绿；R475b 用反事实冷启动探针对「挂 5 批的半成品」定谳 NO_EFFECT ⇒ 按 R476 裁决回滚销账；含三次判据自我修正留痕 | 接手代理 / 配置半成品处置 |
| `19-R483大电路冻结根治.md` | 挂 8 批的 displayOn 8s 冻结根治：病根归因到 jointjs `Dh=1/0` 一次 batch 的 2103 次 updateView；纯应用层 hook `updateViewsBatch` 分帧（库零改动、小图零差异）；产品真码 headless Edge 反事实 2690→74.5ms、44 帧；含三条候选落刀点实测淘汰两条与边界 | 接手代理 / 大电路性能 |
| `20-R484真机点验与R483复测.md` | 真壳 WebView2（CDP 9222）真机点验：R483 分帧收益真机复现（25×／44 帧）、真编译整链 PASS＋小图零回归、13 §6 功能面 10/10；含起壳两坑、dev watcher 与工程根重叠的发现与换根绕法、三次判据自我修正、现场还原 | 接手代理 / 真机点验 |
| `21-R485真机功能面续点与系统对话框边界.md` | 20 号「仍未点」续点：人面导出真弹系统另存框＋取消臂零落盘（确认臂安全策略不可达）；综合探针 19/22（设置真落盘＋跨进程读回、doc 通道 7/7、审批浮卡双形态）；含 vite 33s 加载队列、写面触发 watcher、回包丢失≠没落盘等五条 dev 态坑与下一棒 MCP 桥可执行路径 | 接手代理 / 真机点验边界 |
| `22-R486词表扩展全元件库收口.md` | 施工第三刀：审查档 §4 施工版全量落地——`staticPorts` 十类→全元件库（Dff 九口/Mux 三型/Memory·FSM 口族/Bus·Arith·Compare·Reduce/IO 别名/Constant utf16），graph 族六工具两壳对称扩容（SEQUENTIAL_TYPES 三族、treeFor reaches 实算、CDC 本地锚集 {Dff}、drc known 真探针）；六册夹具 regen diff 逐行审毕＋lexicon_full（84 器件 unknown=0）/lexicon_seq 双新档；cargo 419/419（六册 parity）＋vitest 2707；含 remotion 渲染抢 CPU 的负载抖动分诊法 | 接手代理 / graph 族内核 / §4 后续刀 |
| `23-R487expr层原型验证.md` | 施工第四刀（纯验证批·零产品码改动）：§6.2 原型路径第 2 步——exprproto 原型工具经 user.installTool(ephemeral)/user.runTool 真打五颗黄金电路＋锥收窄两案；三件套格式验证可行（token＝折图 0.28–0.44≈⅓、逐行对 .djs 地面真值、omissions 抓到 drc_net5 内建病案）；九条发现（F1 折图丢参数类信息⇒§3.4 内核直吃 .djs 是硬要求／F2 §3.2 定案表缺 FSM·Arith·Compare·Shift·Reduce·Extend·Repeater 行／F3 cellMap 须随锥收窄等）喂产品刀；graph.expr 产品化放行 | 接手代理 / graph.expr 产品刀（§3.4） |
| `24-R488graph_expr产品化.md` | 施工第五刀：审查档 §3.4 产品化全量落地——内核 `shared/graphExpr.ts::exprReply` 直吃 .djs（envelopeCap:false 完整模型层）＋扩展壳臂（前批）＋桌面 Rust 镜像 `protocol.rs::graph_expr_reply`（~370 行逐格镜像）＋mcpserver 四处（schema/条目/臂/dispatch）；14 案成对判据两翼各吃（cargo graph_expr_fixture_parity 14/14×vitest graphExpr 14/14）；锥定点迭代＋64KB 拒单帽；颗数闸全棘轮（gates 79／注册表 57／读面 33／fired_normal 51）＋selfClaims 三 claim＋docs 现读五处同步；cargo 420/420＋vitest 2722/2722＋tsc 0；含编译修红三件留痕（Constant 旁注漏＝parity 首跑只红这一格，对拍尺真在咬） | 接手代理 / circuits.patchCell（§5） |
| `25-R489circuits_patchCell属性级回写.md` | 施工第六刀＝§6 原型路径最后一步：审查档 §5 全量落地（契约第 80 颗·两壳同臂）——内核 `shared/circuitsPatch.ts::patchCellCore`（set 四键/delete 摘 removedWires/expectedSha256 前置对账/unchanged 幂等跳写）＋扩展壳臂（per-rel 串行链 patchCellChains＝fs.appendTextFile 先例＋writeWithSnapshotFs＋broadcastBindingsChanged＋bindingsAudit）＋桌面镜像 `protocol.rs` circuits_patch_* 三函数＋mcpserver 四处（returns 只声明 ok 支）；26 案成对判据两翼各吃；HITL 每枪一张卡（approvalFacts 第 8 颗两壳＋夹具 8/8）；差分翼 NOT_APPROVED 案两翼基线重录；颗数闸全棘轮（gates 80／审批档 7／注册表 58）＋selfClaims 三 claim＋docs 现读五处同步＋vitest 名册联动九处修红留痕；cargo 422/422＋vitest 全绿（高负载假红两跑失败集不同＝零真回归分诊）＋tsc 0 | 接手代理 / §8 自修五步环／§7 余下 P2·P3 |
| `26-R490审查档清尾.md` | 施工第七刀＝审查档 §7 余下三段清尾（#229）：§7-5 cone 探针三漏两壳对称修（③io×depth 双命中探针记 'io'——修前两壳分岔＝Rust 照记/TS 不记、②探针不写 boundary、①帽外圈不进 cone.nets；else-if 陷阱形勘误）＋§7-8 三颗（drc dangling 分支内补判 dead-link 只对存在 id／timing 空汇细分＝无 reg 0·有 reg 全不可达 null ⛔ 0 冒充零级路／cdc 多驱动时钟网 root 不变形＋caveat 点名冲突归 drc）＋§7-9 两件（compileClosure shift→游标纯性能·verilogParse 宽度免检注案）；四夹具册新案七颗＋三新 golden（drc_dang_dead／timing_unreached／cdc_multi_clk）＋变异自证四轮红→绿＋防聋闸棘轮（21/8/5/7）；cargo 422/422＋vitest 2728/2728（零假红）＋tsc 0 | 接手代理 / §8 自修五步环 |
| `27-R491§8.4-3diff卡面.md` | 施工第八刀＝审查档 §8.4-3 diff 卡面增强（#230，AGENT_PRODUCT_GAP G10，§8 自修环前置）：fs.writeTextFile 写前审批看 diff 两壳落地——**jsdiff 唯一引擎，Rust 只运数据**（diff 走事件体独立键 `event["diff"]` ⛔ 进 facts，缺席＝键整颗消失⛔ null 冒充）；四态载荷（正常／新档 created:true／超帽 capped:true＝WRITE_DIFF_CAP=200KB 单侧／非 UTF-8·读失败 unreadable:true；unavailable:true；content 非串＝None）；桌面翼＝webview 审批卡内 diff 块（diffReview.ts FlatDiffLine＋APPROVAL_DIFF_RENDER_CAP=200＋clipFlatDiff＋approvalClient 接线＋i18n 五键——键名「行」与设计稿「行差」差一颗字）；扩展翼＝vscode.diff 原生编辑器两拍流（HITL viewDiff 分支＋diffLanguageOf＝.v/.vh→verilog·.sv/.svh→systemverilog·.md→markdown·else plaintext＋惰性 diffPreview 钩子——钮常在、内容点了才算，直接答的枪零读盘＋旧档非 UTF-8＝undefined＋说明条⛔ 替换符冒充＋i18n 三键）；钉随刀升＝callerIdentity ④窗 260→400（判据不变）＋i18n ②钉加 diffNoteLine；变异自证两轮红→绿；cargo 424/424＋vitest 2744/2744＋tsc 0 | 接手代理 / §8.4-1 sys.reloadHost／§8.4-2 sys.runTests |
| `28-R492§8.4-1宿主重启.md` | 施工第九刀＝审查档 §8.4-1 宿主重启（#231，§8 自修五步环第 4 步轨道，契约第 81 颗·两壳同臂）：sys.reloadHost——每枪一张 HITL 卡（approvalFacts 第 9 颗两壳＋夹具 12 案），零参，回包 {restarting:boolean}，**回包先走、重启垫后**（扩展壳＝400ms 垫片后 restartExtensionHost＋C7 预落账 auditToolCallNow 先落一行当场 flush——宿主重启带走内存审计缓冲；桌面壳＝write_tool 臂分离线程 750ms 垫片后 handle.restart()——本壳账一行一写无此忧）；**factsOf 盲票清账副案**（r422 同族病）：appendTextFile／patchCell／reloadHost 三卫兵一次补齐＋新格吃全 12 案夹具逐案过 factsOf（夹具自动长尺）；差分翼 sys.reloadHost.normal 两翼基线重录；desktopReplyFaces excluded 案（approved 支＝真重启拆台架打不得）；颗数闸全棘轮（gates 81／审批档 8／注册表 59／写面 26／差分 59 逐颗有案）＋selfClaims 三 claim＋docs 现读五处同步；变异自证一轮红→绿；cargo 424/424＋vitest 2758/2758＋tsc 0 | 接手代理 / §8.4-2 sys.runTests／fs.appendTextFile diff 延伸 |
| `29-R493§8.4-2测试窄门.md` | 施工第十刀＝审查档 §8.4-2 测试窄门（#232，§8 自修五步环第 4 步轨道，契约第 82 颗·两壳同臂）：sys.runTests——**⛔ 自由命令**（suite 枚举 vitest＝pnpm test 工程根／cargo＝cargo test src-tauri；无 allowShell 开关，窄门即替代非并列），每枪一张 HITL 卡（approvalFacts 第 10 颗两壳＋夹具 14 案），filter 三闸全在 spawn 前（字符集白名单＋分词级拒 `-` 开头防旗注入＋RT-08 浅防线照搬），帽 300s（测试比 exec 慢），回包与 sys.exec 同族 **⛔ rollback**（测试不改工程）；spawnFlags 棘轮 mcpserver creation_flags 2→3（黑窗规矩同罩窄门）；差分翼 sys.runTests.normal 两翼基线重录＋desktopReplyFaces excluded 案（approved 支＝真跑套件分钟级打不得）＋contractReturns EXCLUDED 同认；颗数闸全棘轮（gates 82／审批档 9／注册表 60／写面 27／approving 9／差分 60 逐颗有案）＋selfClaims 三 claim＋docs 现读五处同步＋api:doc regen；变异自证一轮红→绿（摘 factsOf runTests 卫兵→夹具格红 2）＋假红分诊一次（sys_get_status 并行竞态单跑绿）；cargo 425/425＋vitest 2762/2762＋tsc 0 | 接手代理 / fs.appendTextFile diff 延伸（R491 §7 遗） |
| `30-R494appendDiff延伸.md` | 施工第十一刀＝R491 §7 留后续的同族第二颗写工具（#233）：fs.appendTextFile 写前审批看 diff（两壳同臂，零新工具零颗数闸变动）——与 fs.writeTextFile 同一颗惰性钩子形，右档＝**合并预览**（盘上现文＋追加段＝appendSourceText/append_text_tool 读旧→拼接→覆写的同款算式）；四态与 R491 同形（正常/新档 created 预览——父目录不在的拒留给实体/超帽 capped——追加面最常见＝往大档上追/非 UTF-8 unreadable/坏路径 unavailable）；桌面＝write_diff_preview 扩 append 臂（root_rel_of 名随 tool 走）；扩展＝toolsFs.ts 补 diffPreview 惰性钩子（旧档非 UTF-8＝undefined ⛔ 替换符冒充）；证人＝cargo append_diff_preview_rides_the_approval 五案＋⑥预览 ⛔ 落笔＋vitest extensionHost 行为格（vscode.diff 两拍流：左＝盘上现文、右＝合并预览，第二拍点头＝真追加）；变异自证两轮红→绿（桌面摘 {old} 合并→cargo ①红；扩展摘 oldText 拼接→行为格红）；高负载假红两跑分诊（失败集跨跑不同＋5s 超时主导＋单档复跑全绿＋末跑空载全绿）；cargo 426/426＋vitest 2763/2763＋tsc 0 | 接手代理 / 队列候命清空——§8 自修环三缺口全收口，下一刀等用户令 |
| `31-R495用户反馈六连修.md` | 用户真实试用七连反馈①～⑥全修（零 Rust 改动、零新工具、零颗数闸变动）：①铃铛「点不开」＝面板被 .ide-statusbar overflow:hidden 裁掉——createPortal 到 body＋fixed z-950＋点外/Esc 关；②展开图被裁＝paper SVG 尺寸 fit 时一次性钉死——ResizeObserver 观察宿主 setDimensions 跟随（⛔ 回调 scaleContentToFit）＋卸载 disconnect；③SourcePanel 编译钮 icon-only 绿 ▶（保 vv-source-act＋DOM 首位活闸）＋新增部件绑定钮（codicon-link／openBindingPicker 接线／失败 flashNote）；④「树不要屏蔽文件」＝fetchDir catch 分流 classifyDiskError==='deleted'（判官唯一＝externalChange、根豁免）→摘缓存＋父层强制重读（parentDirOf r90 单主闸 ⛔ lastIndexOf）；⑤编译日志直播进 BottomPanel Output tab（真 PTY 不可行——编译在 web worker）——outputChannels 六函数台账（agentChannel 同形、关面板不丢流）＋useHostCompile 发布＋直播优先/档案让位＋运行钮存盘成功才派 vv-panel-focus-output；⑥AI 面板 Copilot Chat 拉齐——sparkle 题头＋空态居中欢迎面＋send 图标钮＋气泡尾角形；i18n 新键两颗；新增夹具 16 格（2763→2779）各刀先红后绿；vitest 2779/2779（35.06s）＋cargo 426/426（62.30s 零 Rust 改动）＋tsc 0 | 接手代理 / ⑦真实用户视角全面测试＋AI 端到端（待做） |
| `32-R495b七全面测试与AI端到端.md` | ⑦收口批：三探针全绿——综合 18 项 15 PASS/0 FAIL/3 UNPOINTED（①③④⑤⑥逐一点验；⑥空态＝线程积 12 条如实分流，本壳 16-PASS 轮已验绿）、r495ExpandProbe 6/6（②专项）、r495AiE2eProbe 8/8×2（⑦专项：AI 真机多轮 r1 构建 26.2s/245B→r2 改 16 位 22.9s/250B→r3 分析 9.5s，每轮 user +1）；**轮②③两跑败因复盘结案＝探针 bug 非产品缺陷**——trace 铁证 agentRun 只有两发（R2 从未发生＝探针在 R1 未收口时点禁用 Send 钮无 onClick 空操作；「240s 迟滞」＝R3 分析轮误记；「running 恒真」＝Cancel 恒渲染伪信号）；独立复现证 sidecar 层健康（session.idle ~1ms）；夹带修两颗：agent_oc.rs prefer_resource（换根/仓外 cwd ENONET——tauri 资源映射解析失败兜底序 release→dev 仓内→PATH）＋AIPanel L668 假注释纠错（误导探针 running 信号）＋AssistantMessage data 锚；探针纪律沉淀：@assistant-ui 真 running＝Cancel disabled 反相、发消息验证真吃掉（点前计数点后验增——点后取＝双发亲踩）、侧车独立复现法（spawn＋VV_OC_DEBUG）；cargo 426/426＋vitest/tsc 收尾全绿 | 接手代理 / AI 探针维护 / @assistant-ui 禁用语义 |
| `33-MCP面全量缺口分析.md` | ⚠**头部勘误先读**：原断言「两壳不对称 7 颗」不成立——比错了集合（扩展注册表静态抽取漏了 registerRpcTools 运行期 host.* 族）；真相＝两壳共吃同一份契约正本（vv-api.defaults.json，桌面 include_str! 同一份），**mcp 投影逐颗一致＝各 60 完全相同**（host.copyToSandbox/setDocBindings/saveExportFile/importLegacyData 两壳都在册）；真实剩项＝① fs.copyPath/fs.revealInOS/compile.auditBindings 三颗契约定 surfaces:["ui"]（两壳一致不在 MCP 面）升不升 mcp 是真裁决（升面施工面**二次勘误**：revealInOS＝干净孪生 reveal_path_at:2108／RPC revealPath:9249；copyPath＝桌面宿主无剪贴板写实体（仅 clipboard_read_text:7082 只读，用户动作在前端 webview），升面要新写 Rust SetClipboardData，且 ⚠ copy_path_at:8596 是 from/to 文件拷贝、与扩展 fs.copyPath **同名不同义**（跨壳名字碰撞留痕）；auditBindings＝与 bindings.audit **同核重复**（扩展 toolsDomain.ts:316/:1197 都是 collectInstanceHitsFull、桌面 bindings_audit_json:3022），audit 能力两壳 MCP 已有零缺口）② A 表缺口不受勘误影响仍成立——A1 仿真族两壳皆零（另立案）、A4 导航/A6 设置写/A7 快照皆缺；r495c 复杂场景探针待裁决 | 接手代理 / 三颗升面裁决 / A1 仿真族立案 |
| `34-UI全面深度审查.md` | 只读 UI 总审（2026-11-16 20:32 工作树，零修改零测试）：8 条 P0——①`old:''` 空串过 AIPanel:578 闸被当「全新文件」给删档钮（36/40 号更正前提：old:'' 是 sidecar 三态之一非凭空造，但病仍在前端判据）②审批允许/拒绝回执失败仅 console.error（approvalClient:308）③终端 tab 同屏双 tabpanel（BottomPanel:379/444）④影子令牌绕过三档主题（ide.css:1087 等）⑤崩溃恢复 StrictMode 下永不触发（IdeShell:1860 crashBootRef）⑥停止 agent 后订阅/Promise 悬挂＋空 sid error 串轮⑦全局快捷键穿透模态层⑧布局持久化全局单键多窗互覆；P1×14（审批卡无键盘路径/roving tabindex/双画布漂移等）＋P2×16；5 条 P0 主审已复核 | 接手代理 / P0 批 |
| `35-UI深入审查-浮层栈双画布与主题分档.md` | 深度发现三条：**A 无浮层栈**——审批卡 z-index 2300+stack（approvalClient:192）被 3000 搜索/4000 HomeLink/10000 检查点·改名·绑定·快照对话框**整体盖住**（HITL 安全卡被遮＝桥仍等 540s），Esc 各自监听无优先级一次 Esc 关所有层，修法＝overlayStack 统一栈＋层级常量＋唯一 capture Esc 路由器；**B 双画布语义漂移**——「导出 JSON」编译模式是 _circuit.json 电路数据、沙盒是 .djs 电路文档，同一词不同物，单步判据/速度量纲也两套；**C 主题表同值令牌**（⛔ 41 号 I-2 更正为有意设计冻结勿当 bug 改）；§0 撤回 34 号「双壳令牌未守卫」误报 | 接手代理 / 浮层栈改造 |
| `36-UI逐行深审-Agent线程链路与三处更正.md` | 三处更正（①34 P0-1 前提错但病在 ②35 双壳误报确认 ③自撤「必然丢数据」抢跑）＋两条坐实：**threadStore read-await-write 条件性丢写**（:64 read 在 :65 await 前、写回用旧快照；assistant-ui 父消息 update 与子消息 append 并行发不同 id ⇒ 偶发丢一条历史消息，与「关窗重开原样灌回」承诺冲突；测试全是串行 mock 抓不到）；**abort 分支 return 跳过 await done**（AIPanel:246-251）⇒ 非 opencode 后端订阅常挂、屏上「已停止」进程照跑；applyModel Enter+blur 双触发（:440-442） | 接手代理 / threadStore 竞态 |
| `37-UI逐行深审-回滚链与替换撤销.md` | 撤回×2（回滚时序安全/rewound 无实害）＋坐实：**全部替换的撤销快照集合 ⊂ 实际改动集合**——前端快照只遍历 receipt.results（SEARCH_MATCH_CAP=1000/200 文件截断），Rust replace_at 自己重走树跑到 REPLACE_MATCH_CAP=10000 ⇒ 替换改到快照外文件，撤销后部分文件仍是替换后内容而 UI 说「可撤销」；截断本身诚实上屏但「可撤销」三字覆盖过头；修法三选一（截断时禁全换/回包 files 集合现读快照/措辞改口）；附 wholeWord 下 JS/Rust 引擎差异未上屏＋undo 失败通知长鸣两小件 | 接手代理 / 替换撤销差集 |
| `38-全链路深审-第一册-外壳与编译.md` | 六链路（A 启动外壳/B 编译）第一册：撤回侧栏宽度记忆误判；坐实 A-2 布局全局键多窗互覆（同 34 P0-8）；**B-1 编译期旧图与 R160 清台注释自相矛盾**——四条失败/拦下路都清台（useHostCompile:108/134/200）但 compile() 开头（:79-82）与 cancelCompile()（:230-237）不清 ⇒ 编译中与取消后画布仍挂上一轮电路，R160 担心的「这破图是 broken.v 的？」照样发生，注释与行为各说各的；B-3 确认编译链乱序防护教科书级（seqRef 每 await 后比对四道闸齐全） | 接手代理 / 编译清台裁决 |
| `39-全链路深审-第二册-文件树沙盒文档终端.md` | 六链路（C 文件树/D 沙盒/E 设置/F 终端）第二册：撤回×3（缓存幽灵/commit 吞失败/undo 漂移——后两是 R468 已修记录）；坐实 **C-1 覆盖移动双份无提示**——copy+删安全选择正确（UnifiedTree:401-402 ⛔ 先删后移）但 copy 成功 delete 失败时 UI 只说「没能移动」，用户以为源还在原处实际目标已多一份拷贝；E-1 per-key 提交无序号（P2 待确认，Rust 侧 CONFIG_WRITE_LOCK 保盘上数据安全仅 UI 乱序）；F 终端链未发现新问题；SettingsPanel/SearchView 确认为对标级样板勿改坏 | 接手代理 / 移动双份提示 |
| `40-细分链路深审-G-Diff审阅采纳丢弃.md` | G 链（file_edit→diff 卡→丢弃→写盘）：**G-1 连点「丢弃这块」第二块必失败**——hunk 序号取初始 content（DiffReviewCard:66/148）但 revertHunk 对当前 baseline 重新编号（diffReview:65-67），丢一块后剩余 hunk 重排 ⇒ 原序号 1 对新长度 1 越界报「请刷新」，真实 diff 库实证；作者明确以连点为设计目标（r424 实锤注释）但 reindex 没配套，「逐块审阅」实际不可用；修法＝改基于原始 content＋已丢集合一次性合成（revertHunks），⛔ 动 translator；**G-2** old:'' 兜底被当全新文件（同 34 P0-1 病、更正前提），条件性真误删标待复现——assertLiveMatches 偶然挡住只因兜底 content 是 tool 输出非盘文 | 接手代理 / G-1 修法已给 |
| `41-细分链路深审-H快开键盘与I主题切换.md` | H 链（快开/键盘）：**H-1 全局键无模态守卫**（IdeShell:2518-2529 只查 resolveKeybinding，QuickInput/面板在场 Ctrl+B/P 照发；编码层成立、DOM 层待真机；修法＝onKey 开头 isModalLayerActive() 统一拦 ⛔ 逐命令加 when 两把尺）；H-2 每次按键同步读 localStorage＋JSON.parse（P2 待 profile）；H-3 确认 quickOpen 四预算帽/焦点陷阱/注册即抛等教科书级设计；I 链（主题）：**I-1 告警横幅三档对比度全 FAIL**——editorWarning fg/bg 配对用途错配，dark 1.84:1/light 1.00:1（完全同色字不可见）/hcDark 2.30:1，消费点 CanvasApp:688/SandboxCanvas:3572，fallback 反而可读但 installThemeTokens 注入令 fallback 永不触发；themeB74 测试恰漏 banner 对；修法＝消费点改自洽一对＋补三档断言；**I-2 更正 35§3「浅色档没做完」是误读**（同值令牌是有意设计冻结 ⛔ 当 bug 改） | 接手代理 / I-1 有 WCAG 实读 |
| `42-细分链路深审-J跳转定义与符号索引.md` | J 链（F12/Ctrl+T/Shift+F12/大纲）：**J-1 符号索引无代次**——ensureSymbolIndex 的 then 无条件写回（projectSymbols:51-53），扫索引途中改盘/换根（IdeShell:2130/2175 失效）后旧扫描慢返回污染新索引且 inflight 被提前清 ⇒ F12/Ctrl+T 跳到已删旧位置，最小脚本实证；修法＝generation 计数仅在当代写回；**J-2 两处全量 Promise.all 无并发帽**——buildSymbolIndex（projectSymbols:26）与 Shift+F12 引用搜索（IdeShell:389）把 walkQuickOpenFiles 的 2 万文件帽清单一次全发，与上游 QUICKOPEN_CONCURRENCY=8 纪律正面冲突；修法＝共享 mapWithConcurrency(8)；册尾汇总表 G/H/I/J 八项可执行修复项；gotoDefinition 注释置换/行账懒推进等边界诚实设计确认勿改坏 | 接手代理 / J-1+J-2 修法已给 |
| `43-R496fs拷贝路径与系统亮颗升mcp面.md` | 33 号档 §4 施工刀（用户终裁升 2 颗，compile.auditBindings 同核重复不升）：fs.copyPath／fs.revealInOS 两壳各 60→**62**——桌面新实体 clipboard_write_text（windows_sys SetClipboardData 全家；0.61.2 事实修正两处：GlobalFree 住 Win32::Foundation、返 HANDLE .is_null()）＋reveal_in_os_mcp（SpawnFx 针＋预检 BAD_ARGS/NOT_FOUND）＋生产 open_path 闭包改调抽取体（零行为变化）；语义钉死＝copyPath mcp 面是**剪贴板**（⛔ copy_path_at 文件拷贝同名不同义）／revealInOS 回包剥 path；名册四层（DESKTOP_TOOLS＋契约 surfaces＋apiRequired/apiArgTypes 手编两尺验＋desktopReplyFaces excluded unpaired）；差分两翼基线重录 118 行（＋2 blankuri 案、销 surface.fs.* 旧探针）；顺带三勘误留痕——闸② 总开关半边从没测到（载体空转补 .vv/api.json 种子真测）／selfClaims 两锚 60→62／unregistered ①臂换靶 compile.auditBindings；数钉全棘轮（读面 33→35、mcpBridge 62、API_REFERENCE regen）；vitest 2779/2779＋cargo 427＋tsc 0；**r495c 两壳依次错开测毕**——桌面轮（根管 nonce）62 在册＋拒单支全对＋copyToSandbox 沙盒轮 4/4、扩展轮（旧基名管，dist 编译期打包契约⇒先重建 extension.cjs）mcp 面 62/全册 80＋拒单支全对＋信任闸 fail-closed 顺带验讫＋沙盒轮 12/12（读数 .tmpbuild/r496-shells.json）；两壳退出＋临时件 19 件全清 | 接手代理 / A1 仿真族另立案 |
| `44-R497施工-UI深审P0P1全量落刀.md` | 施工第十二～十五刀合账（wb-found 34~42 九档 P0×8＋已实证 P1 全修，用户令「全修」，零 Rust 改动）：P0 八颗——old:'' 删档钮判据／approval 回执恰结算一次＋overlayStack 统一栈＋Esc 唯一 capture 路由／终端双 tabpanel hidden 一行修／影子令牌 themeTokens 别名层收编 6 颗（ide.css 未动，新令牌 --vv-link-hover）／crashBoot StrictMode 修复／停止 agent 悬挂清理／全局快捷键 modalOpen 守卫／layoutKeyFor＋statusKnown 多窗布局分键；P1 深审——G-1 revertHunks 一次性合成（⛔ 动 translator）／36§1 threadStore 写串行化＋36§2 abort 补 await／I-1 横幅成对令牌（0.95 橙底＋白字令牌，三档 ≥3，B74 纪律未动）／J-1 索引代次 generation／J-2 mapWithConcurrency 帽 8／39 C-1 覆盖移动 partials＋copyLanded 台账（「目标已是两份」说破句）／38 B-1 保旧图防闪烁裁决＋横幅说破／37§1 撤销差集纯前端诚实化（uncoveredReplaceCount＋说破句；完整宿主侧撤销＝新 RPC 另案）；**§9 假红大分诊方法论**——全套曾 122 败＝vitest 缓存损坏（删 node_modules/.vite 即愈，多代理共享机器并发互踩）＋高负载 5s testTimeout 假红（失败集每跑换脸＋零断言败＋单跑全绿）；**空载末跑全套整绿 2828/2828（29.1s）**＋241 文件逐文件全绿取证＋tsc 0；新 themeShadowAliases.test.ts＋七文件追加；i18n 新键七颗；M12 窗 4200→5200 追记调窗 | 接手代理 / 37§1 宿主侧撤销（新 RPC）另案 |
 | `45-R498微型机层级AI端到端.md` | AI 复杂场景升级（用户令）：真机探针 r498MicroMachineProbe.cjs 让 AI 从 0 按层级结构造微型机——四轮发话四文件全落盘（machine_alu/regfile/ctrl/top；top 纯连线 u_ctrl/u_rf/u_alu 三例化＋15 命名端口），末答 1239 字点名全层级，全程 approvals=0（设计内：opencode 项目内默认允许）；**R498-A（#234）换根线程冒充**——红轮实锤旧根 vv-ai-thread 原样冒充新工程会话（user=16 累计 17→20），修法两半一起清（threadStore.resetForRootSwap 抹盘半＋AIPanel 订阅灌空档清内存半）＋3 格单测＋真机红绿闭环；三件深究定案（写臂＝opencode 原生 write/file_edit/read/edit ⛔ MCP 写面；approvals=0 设计内 ⛔ 修；graph.* ×70 全在启动预热＝早期「模型用图工具自查」误读撤回）；**截切片教训**——绿② r4 伪红＝探针断言吃 600 字切片把点名句截丢（模型实际全对 1152 字），断言移页内全文算后绿③ 11/11；五跑读数件件留档；**R498-B 挂账**＝换根后旧根 audit trace 句柄未释放（证人目录删不掉，P2 随尾巴批）；vitest 2828＋3 假红组跑 18/18 绿＋tsc 0＋cargo 427/0/1（零 Rust 改动跑作封印） | 接手代理 / R498-B 挂账·截切片纪律钉 |
 | `46-R499换根让柄收口.md` | R498-B 挂账清偿（45§7 立案）：病根**两颗持柄者**——①audit.rs LIVE 静态活柄（share_mode(3) 守旗柄 DELETE ⛔ 让）→ `drop_root_handles(root)` 按根前缀整摘（同根换回现开新柄现认链尾，审计链不断）＋换根 Ok 臂接线；②opencode sidecar **整树**（ensure 惰性重建＝换根后没下一轮发话旧树带柄长活）→ `retire_sidecar_if_root_differs(new_root)` 单例**先摘再杀**（同根放回不作废；Job `terminate_tree_and_wait` 新口点名整树等死＋kill/wait 兜底）；③EOF 报丧 `was_holder` 认领门（换根断连 ⛔ 塞新根面板噪声）；**证伪留痕**——「cwd 押目录」「fs.watch 押目录」两假说被机制证实验证伪（Win10+ cwd 柄带 share-delete），真持柄＝树里无名柄，杀树 A/B 唯一实证，修法收整树不追单柄；真机三跑（冷壳活体验证 0/3→11/12 立案第二颗→**12/12 正身** witnessRemoved=true，%TEMP% 零残留）；探针 11→12 断言；vitest 2831/2831 零假红＋tsc 0＋cargo 434/0/1（＋7 格）；源码锚纪律沿 45（先切 mod 再 contains） | 接手代理 / 杀树 A/B 方法论·证伪留痕 |
 | `47-R500施工-P2尾巴十四颗全量落刀.md` | 施工第十八刀（wb-found 34~42 九档 P2 尾巴；全前端零 Rust，批前清点 14 颗、四批实落 15 刀位）：**A** 乱序守卫 4 颗（SettingsPanel cfgSeqRef／StatusBar seq／BottomPanel refreshSeq／IdeShell listSeq——慢回包 ⛔ 盖新回包）；**B** 面板打磨 5 颗（statusDock 退避先排枪再升档＋成功复位〔旧形首跑 6s 且到帽后永远 10s 起〕／markNoticesSeen 出 updater／不可跳行 aria-disabled／AIPanel 错误行尾换行／改草稿即清 modelErr）；**C** 键位＋搜索 3 颗（userKeymap 模块缓存——resolveKeybinding 每键热读变廉，写路径唯一失效点＋测试面复位钩／wholeWord 引擎差异归因 isBoundaryEngineMiss 分脸〔JS \b ASCII vs Rust \b Unicode——引擎差异指路「全部替换」、真对不上才说跳过〕／undo 重试收敛计次换句）；**D** 导出下拉 Esc＋hover 出 CSS 类／themeTokens 两颗浅档分色（--vv-fg-ai-approval light #b45309＝5.03:1、--vv-shadow-palette light 0.18；dark/hcDark ⛔ 动）／双画布导出互指说破（.json 电路数据快照 vs .djs 电路文档）；**跳过 9 项各有实据**（R497 已修×3／设计裁量×3／挪 R502 A1 两套量纲／diff 分档另裁缺真机走查）；夹具＋24 格先红后绿；vitest 2855/2855 零假红＋cargo 434/0/1 封印＋tsc 0；名册零票面变更 | 接手代理 / R501 37§1 宿主侧撤销（新 RPC）→ R502 A1 仿真族 |
 | `48-R501施工-宿主侧撤销批次落刀.md` | 施工第十九刀（37§1 完整宿主侧撤销收口；前端＋Rust 两面，R497 半刀的病根清算）：**方案裁决**——撤销捆绑包 `.vv/undo-batch/<id>/<rel>` 写前字节逐档在册（原子落盘、⛔ 受 KEEP_SNAPSHOTS=20 剪枝、新批顶旧批），否决快照槽 seq 台账（260 档批替换途中剪掉前 240 颗写前槽＝撤销射程空头；37§1.4「快照网能兜底」现读修正已追记进 37 号档顶部）；**A·Rust 面**——snapshots 三件套（begin_undo_batch/write_undo_bundle）＋replace_in_file 网写前进包＋replace_at 回包 batchId＋undo_replace_batch 逐档 write_with_snapshot 盖回（盖回自己走网＝撤销错了还能再退；failed 留包可重试）＋protocol 臂＋writeSites 两行＋tauriMirror 名册；**B·前端**——ReplaceUndoBatch 判别联合 local｜host、SearchView replaceAll 撤 O(N) 预读循环只记 batchId、undoLastReplace host 分支（NOT_FOUND＝引用出账＋stale 句指路「上一版」）、摘 uncoveredReplaceCount、desktop.ts 桥形、en.ts 摘 2 键添 2 键、vscodeShell 名册（与调用同批）；deskLocal 口径＝契约/rosterCounts/API_REFERENCE 零改动；夹具 10 格先红后绿（210 档主证人/字节级 CRLF/中途手改/NOT_FOUND/新批顶旧批等）；vitest 2857/2857 零假红＋cargo 442/0/1（＋8）＋tsc 0；孤儿包/failed 指路残余照实在册（§4） | 接手代理 / R502 A1 仿真族 |
 | `49-R502施工-A1仿真族与两套量纲收口.md` | 施工第二十刀（33§2 A1 仿真族正本＋47 号档挪入两套量纲同刀收；两壳＋前端＋契约名册语料全套）：**A1** sim.toggle/step/reset/speed/wave/inputs 六颗两壳同臂（契约 82→88、mcp 面 62→68、写面 27→33、corpus 118→125）；回程路＝canvas_ack 回执等待表（桌面 mpsc/扩展 deferred，帽 5000ms 两壳同数——tauriMirror ①-e11 钉）——先 register 后 push（回执比注册先到竞态闭合）、到帽 TOOL_TIMEOUT ⛔ 永久挂；BAD_ARGS register 前收口＝零挂等；**C** 速度量纲进 simClock 共享表（5–200ms/5ms 量化/翻转域右滑更快）两册工具栏同投影 ⛔ 各写一遍、单步判据两册同款（运行中禁＝「先暂停才能单步」）＋title 两态同键过 t()（编译侧硬编码英文与「单步执行」单键退役）；apiVerdicts TOOL_TIMEOUT 补表折 error＋夹具连档＋API_REFERENCE 重录 17 码；差分两翼 VV_DIFF_UPDATE=1 重录锁定；**测试竞态双修**＝sys.getStatus 两张脸两连红（u119 SKIPPED 改写/u120 conns 走字）——BRIDGE_TEST_COORD 入座＋conns 时变豁免（学 activation/uptimeMs 体例，结构性四键逐字相等）；**负载抖动方法论**＝渲染抢核时段 16 工人 5s 帽超时族假红——同档隔离绿＋--maxWorkers=2 全套全绿（⛔ 改帽躲尺）；三笔提交 c13ff86/068216c/9ed1397；vitest 2881/2881（247 册）＋cargo 447/0/1（＋5）＋tsc 0；单步引擎语义两册仍有别（收判据/i18n＝35§2 表射程，语义统一＝引擎层另案） | 回用户裁（open 仅 #161/#181 ⛔ 动） |
 | `50-R503施工-A7前半快照回退升mcp面.md` | 施工第二十一刀（33§2 A7 前半·R327 逃生门启用·全刀翻案；两壳＋名册语料全套）：host.listSnapshots/restoreSnapshot 升 rpc+mcp 两壳同臂——restore requiresApproval true（审批事实形第 11 颗＋restoreDiffPreview diff 预览＋approvalClient factsOf 第五卫兵臂）；契约 88 不变、mcp 面 68→70、写面 33→34、corpus 125→133（八新案）、差分两翼基线各 133 行、selfClaims 两 claim 翻 70；**文档句勘误**＝「rpc／画布面不走这道闸」在扩展壳与实测相反（画布走 dispatch caller surface `rpc`，own-UI 豁免只认 ui ⇒ 扩展壳画布人也弹卡；桌面 rpc 线才直通）——三主人同批修（契约描述/i18n 键值/生成档），踩坑留痕＝API_REFERENCE 生成档零漂移闸＋单引号字串插 ASCII 直引号当场炸（contractReturns 三红＋extensionHost 零收集）；全量新红四修（approvalCardCollapse/vscodeShell/twoShellRpcReplyFaces×2）；vitest 2890/2890（247 册）＋cargo 447/0/1＋tsc 0 | 接手代理 / A7 后半 CheckpointDock（R504 勘误：已在盘 `177aaeb`，误判销账） |
 | `51-R504施工-A4导航批升mcp面.md` | 施工第二十二刀（33§2 A4 行正本；两壳＋名册语料全套）：host.openDoc/host.jumpToSource 升 rpc+mcp 两壳同臂（read/none 零副作用免审批）——openDoc 校验半 open_doc_rel_of 与效应半 open_doc_effect 拆颗（生产 fx 与 TauriHost 同吃一颗 ⛔ 两份效应；台架 BridgeHost no-op）；jumpToSource 桌面＝jump_to_source_mcp 直调（reveal_in_os_mcp 同款 panic 针 SpawnFx，成功支真起 explorer ⛔ 台架打）＋扩展 dispatch 臂补 stat 预检 NOT_FOUND 两壳对齐；扩展翼零注册改动（executeTool 闸序既有臂即通）；契约 88 不变、mcp 面 70→72、读面 36→38、corpus 133→139（六新案＝差分语料只收拒单案：openDoc 正常案扩展翼撞 command not found〔差分台不 activate〕、跳源成功支两翼真起窗）、差分两翼基线各 139 行、deep_sweep fired_normal 54→55、apiCrossLine pairs 4→6、desktopReplyFaces openDoc=bridge/jumpToSource=excluded（fs.revealInOS 先例）；**A7 后半销账勘误四处**（CheckpointDock 已在盘 `177aaeb`——33 号档 A7 行/50 号档 §5/README 50 号行尾/CHANGELOG R503 末句）；全量新红一修＝selfClaims ③「L4 文件桥」命中数＋量词谓词删字避雷；vitest 2896/2896（247 册）＋cargo 447/0/1＋tsc 0 | R505 A6 设置写已落（52 号档；勘误：同代理续办非接手） |
 | `52-R505施工-A6设置写升mcp面.md` | 施工第二十三刀（33§2 A6 行正本）：host.setConfig 升 mcp 面两壳同臂——⛔ 给 updateConfig 直接翻面（rpc 线＝SettingsPanel 人面，requiresApproval 翻上去＝人被自己的设置页拦）⇒ agent 侧单开（mcp 单面、requiresApproval true，审批事实形第 12 颗：改哪颗键成什么值）；两壳同一颗本体＝扩展提炼 updateConfigBody 文件级函数（dispatchCore case 'updateConfig' 与 registerRpcTools 尾部 registerTool 各传面名同吃，⛔ 并 case——vscodeShell「名册⇄switch 双向」红）／桌面 TauriHost::write_tool 直调 update_config_at（写靶＝工程 .vscode/settings.json JSONC 保形，与扩展 Workspace 靶同一份店）；拒单同句 key 空 BAD_ARGS／名册外 NOT_FOUND／类型・名单・上下限 VALUE_REJECTED，回包＝新鲜 getConfig 同形；契约条目无 description（家＝registry 字面量）；契约 88→89、mcp 面 72→73、写面 34→35、审批颗 10→11、corpus 139→142（三拒单案）、差分两翼基线各 142 行、desktopReplyFaces bridge＋extPair:true、deep_sweep fired_normal 55→56、selfClaims 三 claim、API_REFERENCE 生成数 86→87；全量新红六修（vscodeShell／contractSchemas×2／i18n／tauriMirror／contractReturns）；vitest 2900/2900（247 册）＋cargo 447/0/1＋tsc 0 | R506 A8 initProject 已落（53 号档；同代理续办） |
 | `53-R506施工-A8工程初始化升mcp面.md` | 施工第二十四刀（33§2 A8 行正本）：host.initProject 升 mcp 面两壳同臂（file-write、零参、免审批〔fs.createFile 先例〕）——幂等建 .vv 骨架两件（工程档案协议模板＋.gitignore 规则表，已存在一颗不覆即 kept），回 {created,kept} 两列根相对名；语义主人不变＝vvProject.ts（命令 verilogViz.initProject），桌面 TauriHost::write_tool 直调 init_project_at（提 pub(crate)）／扩展 registerRpcTools 尾部 registerTool（动态 import vvProject 防环＋回包 uri.path 归一根相对名＝两翼同形）；契约条目 mcp-only 无 description（家＝registry 字面量）；契约 89→90、mcp 面 73→74、写面 35→36、审批颗 11 不动、corpus 142→143（一新案＝差分语料首颗写面 ok 支：两翼真落 .vv 两件）、差分两翼基线各 143 行、desktopReplyFaces bridge＋extPair:true（净根自建无种子）、deep_sweep fired_normal 56 不动（免审批颗不打②③④）、selfClaims 三 claim、contractReturns KNOWN 增 created 族（boolean 旗 vs array 清单，同 cells 先例）、API_REFERENCE 生成数 87→88；全量新红五修（contractReturns 同名异型／extensionHost #148 project.json 提及改口「工程档案」八处⛔ 放宽白名单／contractSchemas 颗数散文五处 89→90・73→74／Rust 格式串 {{}} 转义／api:doc 再生成）；vitest 2901/2901（247 册）＋cargo 447/0/1＋tsc 0 | 接手代理 / R507 A3 整图编辑 |

> **18:30 追记**：`05` 里 3 个打包风险已按用户令**改掉并验证**（`extension/sync-webview.js` 逐文件同步 + `--verify`、`package` 脚本前置 verify、`.vscodeignore` 排除 `dist/soakLifecycle.cjs`、新增 `tests/unit/vsixWebviewParity.test.mjs` 9/9 绿 + 变异自证）。
>
> **19:40 追记 · 已接手在岗代理的剩余任务**（用户令「代理已中断，你直接接手」）：
> - 收口 R456 半成品（设置页 `updateConfig` 接线 + 侧栏切档 key），全量验证通过；
> - ③⑥ 数字引擎按需化：删 `index.html`/`doc.html` 的 8.6MB eager script + 动态注入借 nonce 过 CSP，旧契约随迁（`lazyEngines.test.ts` 4/4）；
> - ⑦ 桌面右键绑定组对齐扩展壳 5 项 + 两级弹窗（`bindingMenu.ts`/`bindingRows.ts`，`bindingMenu.test.ts` 8/8）；
> - ⑨ 设置页分类分组 + 加宽（`settingsGroups.ts`，`settingsGroups.test.ts` 4/4）；
> - MCP P0 三颗：扩展壳 junction 逃逸闸（`linkEscape.ts` 4/4）、桌面 compileAndShow 语义诚实化、`agent.rs` 真实退出码 + 失败发 error。
> - 详见 `06` §7。全部改动**未提交**，等用户令按 R456 落账。

---

## 2. 一页结论

**核心判断：用户体验崩坏不是 9 个独立 bug，主要由 1 条技术根因 + 1 条工程治理根因叠加造成。**

1. **技术根因（贯穿 5 条报障）**：侧栏把同一个 `UnifiedTree` 实例化了 **3 次**（全量 / 编译源码 / 沙盒文档），每棵都带一个自制的 `useElementSize`（ResizeObserver 回喂取整尺寸）。三棵树与 `overflow:auto` 同盒叠加引发 **≈174 次/秒重渲染级联自旋**（`src/app/UnifiedTree.tsx:65` 注释原文实测），后果是：树行 DOM 高频拆装 → **Chromium 吞掉真实点击**、渲染进程被拖到 ~27Hz 直至楔死。
   → 直接解释：**启动慢、打开 .v 慢、右键菜单点不中/绑定像没做、文件夹点不开**。R454 已改 `contentRect` 保亚像素断自旋，但**三树冗余本身未动**，且在岗代理仍在改该文件。
2. **治理根因**：验收体系测的是「内部账本」（名册/闸门/变异自证/命令是否注册），**不是用户可见的交互结果**。`docs/TAURI_PARITY_MAP.md` 判 31 个命令全 ✅，判据是「命令在**某处**存在」；而用户要的是「右键 .v 文件时，菜单长得像装了插件的 VS Code」。命令存在 ≠ 入口对得上 → 报障 ⑦ 的 ✅ 与实感完全脱节。该文档开头自己也写了「git log／CHANGELOG／交接档写的『已推进/已落/验毕』一律⛔ 当真实」，形成自我否认。

**最该先做的三件事**：① 把三棵树收敛成一棵 + 侧栏改真实分栏容器；② 补齐桌面侧右键绑定菜单与两级绑定弹窗；③ 建立「用户可见行为」验收清单，替代/补强现有内部闸门。

> **⚠ 17:35 修正**：其中 ① 的「三树收敛 + 侧栏形态」已由 R455 批二 K3 落地（改成**活动栏五视图、同刻只挂一棵树**）——
> 这条技术根因在剖析期间被消除了。剩余重点因此收敛为：**③⑥ 性能（yosys 22MB 冷拉）、⑦ 右键绑定形态、
> ⑨ 设置页骨架与两区写回接线，以及贯穿始终的验收口径问题**。另外注意：K3 用「一档一满幅」替代堆叠，
> 解决了「挤」，但用户原话里的「**调节和拖拽**」现在失去作用对象（互斥视图之间已无可调分栏），这一点仍需产品裁决。

---

## 3. 九条报障 · 判定矩阵

| # | 用户报障 | 起点判定 | 一句话根因 | R455 期间状态 |
|---|---|---|---|---|
| 1 | 「在本窗口打开新文件夹」却开新窗 | 历史属实 | 宿主选框回调吞掉路径 → TS 拿不到原料 → `honestFallback()` 一律开新窗 | ✅ **已修未验**（`cd6e67e` K2，`pick_project_folder`） |
| 2 | 展开文件夹后文件无缩进层级 | 与源码矛盾 | **真因＝`indent={8}` 被行内 codicon+chevron 视觉基座吞没**（提交信息原文）；本报告读到的是已改 16 的版本 | ✅ **已修未验**（`cd6e67e` K1，8→16） |
| 3 | `pnpm app` 启动窗口极慢 | 属实，多因叠加 | `tauri dev` 双编译 + setup 同步 watcher/MCP 桥 + 首屏重依赖 + 自旋 | ⏳ 在册续刀（R456「数字引擎按需化／yosys 22MB 冷拉」） |
| 4 | 四节挤在一起，没有调节与拖拽 | 属实，结构性 | `ide.css:115` 四节等分；仅 2 条 resizer，section 间无 sash | ✅ **已修形态**（K3 五视图一档一满幅）；⚠「拖拽调节」诉求需产品重新裁决 |
| 5 | 「面板」要分离成编译源码和沙盒文件 | 已分离但感知不到 | 两个 section 共用同一数据源 + 等分高度 + 内容三重冗余 | ✅ **已修**（K3 升为独立视图，同刻只挂一棵树） |
| 6 | 打开 .v 要加载好久 | 属实 | `SourcePanel`（约 900 行）挂载长串 effect + 全量符号索引 + 自旋 | ⏳ 在册续刀（归 R456，与 ③ 同族） |
| 7 | 右键绑定系统完全没按 VS Code 做 | **属实且最严重** | 桌面侧零两级 picker；右键只有「固化自动绑定」一颗，扩展侧有 5 命令 + `5_binding@1..5` | ⏳ 在册续刀（「MAP W 波对账」）；**仍是最大缺口** |
| 8 | 当前有两套编译终端，确定对吗 | 不是重复实现 | IDE 输出＝`compile.log` 留档；**另一套是沙盒画布 RStudio 四象限仿真控制台**（K4 定性），语义不同 | ✅ **已定性非重复**（K4 在册，候选改词「仿真输出」另刀） |
| 9 | 设置页未学习 VS Code 样式 | 部分属实 | 380px 浮层平铺表单 + 诊断块，无分类树/非编辑器 tab；且「编辑器」「窗口」两区走 `writeTextFile` 被写面闸拒 → **改不动** | ⏳ 在册续刀（R456/57）；**功能断仍是硬伤** |

> 详细定位、代码片段与逐条结论见 `02-报障逐条剖析.md`。
> **一句话现状**：9 条里 6 条在剖析期间被修/定性（其中均未见真机点验），**剩余硬骨头是 ⑦⑨ 与 ③⑥ 性能，以及验收口径本身**。

---

## 4. 与仓库既有文档的关系

- 本报告**不替代** `docs/KNOWN_ISSUES_2026-11-08.md`、`docs/TAURI_PARITY_MAP.md`、`docs/HANDOFF_2026-11-09.md`；而是从「用户实际看到什么」这一侧做交叉复核，并标出既有文档的**乐观判定与体感差距**。
- 凡本报告与既有「✅ 验毕」结论冲突处，一律以**盘上现读 + 用户报障**为准，并在正文中点名冲突。
- 本报告不新增任务票、不改名册、不动 `CHANGELOG`（那是项目自身的流程，留给在岗代理）。
