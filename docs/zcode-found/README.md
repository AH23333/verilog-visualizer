# zcode-found：全仓只读深度审查问题清单

- 审查快照：分支 `agent` · HEAD `c80c8fa`（R457+）· 2026-11-14
- 方法：四路并行只读深审（前端壳①/Rust 宿主②/基建桥层③/闸门与扩展壳④）＋主控跨层合并；**零修改、零构建**（在岗代理不受扰）
- 分区文件：[01-frontend-shell-canvas.md](./01-frontend-shell-canvas.md) · [02-host-rust.md](./02-host-rust.md) · [03-infra-bridge.md](./03-infra-bridge.md) · [04-gates-extension-mcp.md](./04-gates-extension-mcp.md) · [cross-cutting.md](./cross-cutting.md)

## 第二轮（2026-11-19，HEAD ee5e6df R506+ 在飞）：对标审查双档

- 方法：双路并行只读深审（**⑬ Tauri 壳全方位对标 VS Code** 15 维／**⑭ AI 面板对标主流 agent 产品** 12 面）＋主控修正整合（⑬V13-1 按主控真窗实测修正口径：布局引擎无罪、构造器本体 8.4s/万器件为残余、displayOn 已被 R483 分帧）；**零修改、零构建**（在岗代理 R507 在飞不受扰）
- 分区文件：[13-shell-vscode-parity.md](./13-shell-vscode-parity.md)（**37 条：P1×2 P2×11 P3×24**——两颗 P1＝大电路构造器残余冻结＋chord 键位族全缺）· [14-ai-panel-agent-parity.md](./14-ai-panel-agent-parity.md)（**40 条：P1×2 P2×17 P3×21**——两颗 P1＝claude 臂工具结果全盲＋todo/plan 面全缺；领先项＝审批纪律与 opencode 检查点）
- 总评：壳的差距集中在「不像」（键位 chord/菜单广度/终端分屏），AI 面板的差距集中在「看不见每一步」（工具结果/todo/上下文三面）＋「差一代际」（patch 编辑/变更汇总）；两轮共同结论＝地基已是 VS Code/agent 产品形，差距是广度与打磨

## 第三轮（2026-11-19，同快照续深）：AI 面板逐行级续审

- 方法：双路并行只读逐行深审（**甲·前端链** AIPanel/threadStore/agentContext/approvalClient/Checkpoint/ChatPanel/agentHost/渲染集成 dist 实读／**乙·Rust 栈** agent.rs 三臂/agent_oc/sidecar/approval.rs/agent_checkpoint.rs/mcpserver 分发面）；⛔ 与 14 号档重复（A1-A40 只深挖不重报）
- 分区文件：[15-ai-panel-line-level.md](./15-ai-panel-line-level.md)（**甲 24＋乙 23：P2×7**——F1 取消竞态无头执行窗/F2 file_edit 谎言收口卡/F3 错误双通道＋R1 result 错误文案盲/R2 claude 臂缺 --verbose 未真机/R14 opencode 臂 bash 全 allow/R21 读面 junction 逃逸）
- 两路总评：前端链最脆＝「取消竞态」（F1 abort 监听后注册＝无头执行窗，一颗修三症状）＋「配对键」（command 配对/file_edit 不配/错误双通道——toolCallId 真源未立）；Rust 栈最脆＝**claude 臂无真机 E2E**（R2 一发真机同时证/伪四颗）＋**成链攻击路径**（R21 读面 junction 逃逸 × R14 opencode bash 全免卡＝下载工程→注入→读外→送外全程零卡——两刀各自独立可修）；审批链一处一行修（R16 毒锁恢复三处）；两套账（影子检查点×快照网）核过不互踩，唯一撞面＝undo-edit 包跨 rewind 存活（R20 半颗对账刀）

## 第五轮（2026-11-20，HEAD 5a87f9b R513+）：画布引擎＋编译链双引擎＋fs 事件链三面

- 方法：双路并行只读深审（**⑱ 画布引擎面**——SandboxCanvas 3804 行全读＋Canvas 1200＋九件 lib/canvas＋新内核五件〔graphModel/graphAnalysis/graphCdc/graphTiming/graphImpact/graphDrc/graphHierarchy/graphExpr/circuitsEdit/circuitsPatch〕＋protocol.rs 镜像／**⑲ 编译链双引擎＋fs 事件链**——compileClosure.ts × closure_job 逐行对账＋verilog.ts worker 管线＋autoRecompile 世代闸＋watcher 扇出＋懒装载）
- 分区文件：[18-canvas-engine.md](./18-canvas-engine.md)（**12 条：P2×5**——C1 空白右键导出三口冻结首帧闭包/C2 graph.cdc 同域 DFF 环链走挂死两翼同形/C3 Subcircuit mirror 不走还原链/C4 Annotation attrs 还原缺角＝faithful 链最后两缺角/C5 staticPorts Mux 行数 2^selw 烧穿帽假自认；总评＝最脆是 faithful 逐字节还原链的缺角不是主干，内核两翼「坏也一起坏」夹具网对挂死类结构性失明）· [19-compile-chain-event-chain.md](./19-compile-chain-event-chain.md)（**12 条：P2×3**——E1 closure_job 入口语义 R482 未随镜像/E2 .djs IO 变体归一化缺失两壳分叉/E10 recompute 窗 CompileBusy 两枪全丢画布清台；双引擎一致率 ≈80% 核心语义 100% 同构；最脆＝单车道 worker 客户机两颗脸）
- 第五轮销账对齐：15 号档现役 13 条开放未动；四+五两轮新增 26 条待施工——在岗代理施工队列续弹

## 第六轮（2026-11-20，HEAD dec67b7 R513+）：扩展壳面首度逐行深审

- 方法：单路只读深审（**⑳ 扩展壳**——dispatch.ts 1001 行＋toolsFs/toolsShell/toolsDomain/toolRegistry/sandboxFiles＋extension.ts 生命周期＋package.json manifest 对账＋compilePanel/customEditors/mcpBridge＋test-real 结构；@types/vscode CustomDocument dist 实读）
- 分区文件：[20-extension-shell.md](./20-extension-shell.md)（**24 条：P2×7 P3×17**——P2＝X1 base64 容错过宽半截档照写/X3 approvalWhen 钩子抛错整枪零账/X6 sys.exec 超时不收进程树/X9 自动重编缺面板在场闸重开抢焦点/X18 custom editor 300ms debounce 保存竞态三脸/X19 openDocs dirty 恒 false 状态谎报/X22 **读面 junction 逃逸整族缺席（桌面 R21 的扩展半边没跟）**）
- 总评：扩展壳与桌面壳纪律密度同源（四锁/闸序/fail-closed/MAC 链/快照网同构），成熟度差集中在三圈「执行器之外的半环」——①镜像后修面（桌面 R21/R22/N13/base64/指纹五件扩展侧整族缺席＝E1 镜像族的扩展版，两壳对账尺量不到「半边没跟」）②生命周期/时序面③账与闸的旁路半圈；最脆＝X22 读面 junction 逃逸（免卡零卡一发得工程外任意文本，与 M1 拼成扩展壳版全免卡链读半边）；修法密度低（多为行级）按「读面闸一批/生命周期一批」两刀清完

## 第六轮续（2026-11-20，同快照）：扩展壳 UI 面逐行深审

- 方法：单路只读深审（**㉑ 扩展壳 UI 半**——trees.ts 482 行七棵树提供器＋bindingPanel/userToolsView/examples＋compilePanel webview 面＋html.ts/webviewAssets CSP＋i18n 覆盖＋DocApp webview 消息协议侧；机械核查＝树现读七棵/i18n 298 键比对 0 缺〔产品壳〕＋扩展侧四处 t() 漏网实证/CSP 与官方 sample 同形无带触发病）
- 分区文件：[21-extension-ui.md](./21-extension-ui.md)（**17 条：P2×2 P3×15**——P2＝W1 DocApp bindingsWritten 回执死支〔一行 return 架空成功反馈半环，两壳同病〕/W2 VS Code 壳 .djs 快照退回链断〔openWith 对已开 editor 只是 reveal＝画布停留旧文，桌面壳正常〕；P3＝树刷新账四把不统一〔W3 并发重扫/W4 事件风暴/W9 换根漏刷两树/W10 尺寸副标陈旧〕＋回执半环〔W11 吞错＋谎报成功句/W15 零反馈/W16 无 catch/W17 裸崩〕＋Trust 闸第三处漏（W14）＋i18n lint 盲区〔W19〕）
- 总评：webview 组件面比宿主接线面成熟一代——后者病全是「回执半环」一族（X 系修审计账的边、W 系修用户脸的边，同一刀两半）；修法密度低按「回执半环一批/刷新账一把/i18n 一把」三刀清完

## 第七轮续（2026-11-21，同快照）：Rust 桌面臂复检＋graph 内核补完（主控亲审）

- 方法：主控亲审（子代理配额耗尽）——02 号档（R457-era）演进漂移复检＋graph 六颗未审内核同族扫描＋term/audit/capabilities 面
- 分区文件：[23-desktop-arm-drift.md](./23-desktop-arm-drift.md)（**D1-D5，无新 P1**）——D1 capabilities 最小化正面样本＋CSP null 在册重申；D2 graph 六颗内核逐行＝**无 C2/C5 族新洞**（expr 有界/timing 环 null/impact 走 cone 同芯/hierarchy 双帽/analysis Tarjan——修 C2/C5 一批即清整族）；D3 term 非双锁面阳性（ring drops-oldest 诚实脸有测试）；D4 audit roll 链 chainFrom 续链两壳同判；D5 **02 号档 15 格漂移表＝12 格已修、仍开放 3 格**（N3 残半 saveExportFile＝M1 同格/N8 保留名 ADS/N6 残半 R16——全是行级闸）
- 七轮累计：**约 380 条发现、P0×0**；在岗代理施工队列按六面存活状态持续续弹

## 第七轮（2026-11-20，HEAD a5c2e03 R513+）：组件层＋search.rs 替换引擎深审（Rust 桌面臂复检并行中）

- 方法：单路只读深审（**㉒ 组件层剩余＋search.rs 替换引擎本体**——SandboxFileTree/SandboxToolbar/SettingsDock＋annotationCell/sandboxCellMenu/sandboxCatalog/deviceParams＋DocApp 本体状态机＋Home/CommandPalette/KeybindingsView/RenameReview＋search.rs 替换引擎〔05-P2-2 深挖〕＋useTransientNote/noticeService 基建）
- 分区文件：[22-components-search-engine.md](./22-components-search-engine.md)（**16 条：P2×5 P3×11**——P2＝G1 替换半途写炸 Err 丢 batchId〔已改 N-1 档不可撤销〕/G2 from_utf8_lossy 写回静默毁档〔非 UTF-8 档全文件无效字节持久化成 U+FFFD〕/G5 行内改名初值全路径〔子文件夹文件静默再嵌一层〕/G6 reconfigureCell 先删后建失败＝器件连线凭空消失还 toast 谎成功/G11 改绑捕获态面板隐藏后全窗吞键〔键盘突然全坏〕）
- 总评：组件层比 IdeShell/树/推送链三面成熟一代——但两条结构性裂缝长在「删除/重建类不可逆动作」的排序上（G6/G1 同形状＝破坏性一步先走回执腿后走且失败时断）与「同语义两套入口双标」（G5/G7/G8 行内铅笔 vs 对话框/G11 dockview 背景页捕获态）；search.rs 替换引擎帽与撤销包设计是全仓写面最完整的一套，新抓三颗全是失败/并发半环
- Rust 桌面臂复检＋graph 六颗内核逐行＝并行路在飞（22 号档同批另落）

## 第四轮（2026-11-20，HEAD cc665bd R513+）：UI/MCP 双面逐行深审

- 方法：双路并行只读深审（**⑯ UI 逐行级**——IdeShell 3122 行全读＋11 件壳组件＋机械核查落钉〔i18n 298 键比对 0 缺/isComposing 全仓 0 命中/z-index 层谱/ARIA dist 实读〕／**⑰ MCP 全量逐颗**——名册 76 颗一颗不漏五问审计〔校验/confinement/审批/错误面/审计账〕＋协议层＋两壳镜像对账）
- 分区文件：[16-ui-line-level.md](./16-ui-line-level.md)（**14 条：P2×6 P3×8**——P2＝IME 组合键全壳零闸〔中文输入回车误触发写盘〕/statusKnown 非桌面壳死锁/粘贴接管不排 Monaco widget/AI 收拢无变窄沿/编辑锚 null 落 AI 坞/AltGr 存盘；质量最高＝树缓存失效链＋quickInput 服务层，最脆＝IdeShell SourcePanel effect 网〔四处省略 deps〕＋window 级键监听六路并存无浮层栈账）· [17-mcp-full-audit.md](./17-mcp-full-audit.md)（**9 条 M1-M9：P2×4**——M1 saveExportFile 唯一免卡写面无 integrity 闸可种 .git/hooks/M2 sys.exec 浅防线两壳不对称/M3 浅防线漏 .vv/api 两档/M5 出口面三颗无 junction 闸；名册 74→76 三处锁 76=76=76=76 全咬合＝纪律密度最高的一张表；两壳对账 72/76 逐字同构）
- 第四轮销账对齐：15 号档已被在岗代理施工消化 29/47（P2×7 全清，主控抽验六处全属实）——15 号档已重构为现役版（删已修正文留批号台账）；13/14 号档存活复核全开放（R507-R513 施工未触及）
- 四轮共同结论：**没有 P0**——壳/AI/MCP 三面的地基纪律密度都在线（世代闸/审批 fail-closed/名册四锁咬合/两壳 72/76 同构），差距集中在「家族普查的尺没扫到的旁路」（M1/M2/M3/M5＝同一族）、「时序前提没被断言钉住」（F1/U1 同族）与「功能广度」（13/14 号档）
- **施工消化（R507-R513，2026-11-19）**：在岗代理已把 15 号档 **29/47 条施工销账**（P2×7 全清——F1 取消闸/F2-F4 配对真源/R1 result 失败脸/R2 --verbose/R14 bash 默认 ask/R21 读面四枪闸/R16/R17/R19/R20/R22/F5-F15/F19-F22 全落刀，逐条变异验证钉）；主控抽验六处修复真实性全属实；15 号档已按用户令重构为**现役版**（删已修正文只留批号台账，开放余 13 条全 P3）——14/13 号档复核全存活（施工未触及），A1/A7 等 P1 双档未动
- 已修销账（R507，2026-11-19，同批顺刀）：**R16**（审批回执毒锁三处 into_inner，毒锁测试进 mcpserver.test.rs）／**R20**（rewind 真回滚清 undo-edit 包，桌面 only）——销账注记见 15 号档对应条目；其余各项（F1/F2/R1/R2/R14/R21 等）仍在册


## 总量

| 分区 | P0 | P1 | P2/P3 | 备注 |
|---|---|---|---|---|
| ① 前端壳/画布/组件 | 0 | 3 | 17 | 含 SandboxCanvas 3699 行全读；旧账 10 格核对 9 已修 |
| ② Rust 宿主 | **1（工作树编译错）** | 3 | 5+P3 | protocol.rs 12,534 行逐行；旧账 15 格 9 格真修+2 格定位有误 |
| ③ 基建/桥层（紧凑版） | 0 | 0 | 6 | RPC 名册对账 ✅ 无缺臂；两小口 |
| ④ 闸门/扩展壳/MCP | 0 | 2（A级） | 5+ | 94 颗活闸判卷：85 健康/0 死闸/0 假闸 |
| ⑤ Rust 旁支 | 0 | 2 | 10（P3×10 另计） | term 双锁丢数据/agent_oc 字节 panic/agent_oc 锁跨阻塞；search.rs:419=N3 家族第 6 处确认 |
| ⑥ 命令注册表/hooks | 0 | 1 | 6 | 终端 token 断链前端半（四张脸）；死命令零 |
| ⑦ DocApp/推送链 | 0 | 0 | 9（P3×3 另计） | R457 推送链=断头路（宿主接收腿两壳都不存在）＋双格串台无门 |
| ⑧ shared/扩展壳 | 0 | 0 | 12（P3×5 另计） | S1 读逃逸/S4 词法闸族/S7-S8 快照网两壳不等高/S12 迁移半途态 |
| 跨层/横切 | — | — | — | 两壳分歧 A-1/A-2 + 流程层 D-1~D-4 |

## 修复优先级（合并排期建议）

| 序 | 问题 | 出处 | 批次建议 |
|---|---|---|---|
| 1 | **N1：工作树未提交的 Rust 编译错**（fs_duplicate_file_tool 引用未定义 links——在岗代理的半成品，落提交前必须过 cargo check） | 02-N1 | 立即（在岗代理手边） |
| 2 | **r164[16] 最小窗空态溢出压诊断区**（编辑区被挤到 152px＋空态列溢出；工具条已修，重叠源在空态列） | cross-cutting + 04 | 下一刀（AI 栏窄窗收拢＋空态 overflow） |
| 3 | **watcher 事件风暴→reload 洪流**（右键/拖拽「点了没反应」体感来源；审计实测每秒 3-4 行连发） | cross-cutting E | 同刀（事件降噪跳构建产物，列示分治） |
| 4 | N2 agent.rs 字节截断 CJK panic（agentRun 稳定断） | 02-N2 | R458 首批 |
| 5 | N3 快照族写面 5 处＋search.rs:419 挂 refuse_link_escape | 02-N3 + 03-② | R458（带 junction 夹具） |
| 6 | N4 agent.rs stderr 管道死锁 | 02-N4 | R458 |
| 7 | A-1 全量 run-all 断档 13 天＋6 颗新闸从未进棘轮＋CI 不跑 cargo | 04-A1 | 流程裁决（一次定版全量跑批是本审查的例外授权建议） |
| 8 | 前端 P1 四条（终端串屏 01-1／符号索引毒化 01-2／新建按钮卡死 01-3〔在岗代理修复中〕／term token 断链 06-P1〔接线裁决〕） | 01+06 | R459 |
| 8b | Rust 旁支 P1 两条（term 双锁丢数据 05-P1-1／agent_oc 字节 panic 05-P1-2〔并 N2 修批〕） | 05 | R458 顺手 |
| 9 | N5-N13 + A-2 两壳 .djs 分歧登记 + B-1/B-2 名册与接线证人 | 02/04 | R459+ |
| 10 | 04 闸门收口（qc 双闸并/退役、r14 降级、C 级残档） | 04 | 闸门卫生批 |

## 深度自检纠错记录（本审查过程自身）

- 审查③两次撞并发限额未跑成——主控以靶向 grep 补紧凑版（覆盖 1/2/5/6 项），逐文件深读版待并发空出可补。
- 本审查与在岗代理并行：全程零写入零构建（除本目录），agent 的 mcpserver.rs 半成品编译错（N1）按「盘上现读」口径如实分列、未代改。

## 与既有审查报告的关系

- docs/wb-found/01-09：前一轮审查——本轮逐条核对了「在/已修」（①②报告各附核对表）；**wb-found 目录本体未入库**（CHANGELOG 三处引用指向不存在的路径，见 04-§四）。
- docs/09-Tauri全量深度审查.md 等：其 P0（CSP 缺失）现读仍真；其 P1（copy_entry_rec 丢 links）已在 HEAD 修掉——引用它时注意过期。
