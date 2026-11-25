# 75 · R528 施工——manifest 批：X14-X15-X16（zcode-found 20 号档 P3 第二批）

> 施工第四十六刀（wb-found 75 号档）· 2026-11-21。
> 轮令＝zcode-found 20 号档 P3 第二批「manifest 批」三颗（X14 activationEvents
> 激活面过宽／X15 agent.backend 死设置无注记／X16 ctrl+f5 键位劫持）。
> 代码批一提交（`74c8d5a`，5 文件 +73/−7），变异三刀全红全还原净。
> **20 号档三条销账——余 P3 × 9**。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R528 修了什么？ | **X14**（activationEvents 从 `onStartupFinished` 收窄到 `workspaceContains` 四条〔.v/.sv/.vh/.djs——与扩展自己的域判断同口径〕——任意工作区启动即全量 activate＋开 MCP 管道的旧形灭绝；命令/视图/自定义编辑器的激活事件由宿主按 contributes 自动生成〔engines ^1.100 ≥ 1.74〕，非 Verilog 工作区保持安静、Verilog 工作区照常启动即激活）＋**X15**（`verilogViz.agent.backend` 的 description 注「仅桌面版生效」双语各一〔en "only takes effect in the desktop app"／zh「这颗键仅桌面版生效」〕——扩展壳零消费的键至少说实话；⛔ 摘键，见权衡）＋**X16**（compileAndShow 键位改绑 `ctrl+alt+f5`〔宿主无缺省绑定〕——不再夺「运行而不调试」核心缺省键；命令与 when 原样随行） |
| 提交 | `74c8d5a`（代码批，5 文件 +73/−7：package.json〔X14 四条＋X16 键位〕＋package.nls.json/package.nls.zh-cn.json〔X15 双语注记〕＋extensionHost.test.ts〔两根旧钉翻新口径〕＋新册 tests/unit/r528manifestBatch.test.ts〔3 案〕） |
| 尺怎么落的？ | X14→r528manifestBatch X14 案（onStartupFinished 灭绝＋四条 workspaceContains 各在场＋非空守卫）；X15→X15 案（manifest 声明保留〔承 R344 登记〕＋en/zh 注记各 contain）；X16→X16 案（改绑＋when 原样＋全键位册无 ctrl+f5）。另：extensionHost.test.ts 两根旧钉翻新口径（X14 激活钉/X16 键位钉——旧钉钉的正是本批要修的旧形，翻钉＝把「有意保留」的口径换成新口径） |
| 变异验证？ | **三刀全红全还原净**：M1（activationEvents 复辟 onStartupFinished）→r528 X14 案红＋extensionHost X14 钉红（双红）；M2（摘 zh 侧注记）→r528 X15 案红；M3（键位复辟 ctrl+f5）→r528 X16 案红＋extensionHost 键位钉红（双红）。全部 Edit 工具进出、单刀单跑、还原后复绿 |
| 终验？ | vitest **271 册 3114/3114**（R527 基线 270 册 3111 → **+1 册 +3 案**）＋cargo **475/0/1**（平·本批纯扩展壳）＋`pnpm build` 0＋ext build 0＋api:doc 零漂移——五闸全绿 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| X14 | package.json `activationEvents: ["onStartupFinished"]`——随手开个文本工程→扩展激活七棵树＋`\\.\pipe\vv-mcp-<hash>` 开听；判据只有 workspaceFolders 非空，不判工程里有没有 Verilog | 收窄 `workspaceContains` 四条（.v/.sv/.vh/.djs）；contributes 的命令/视图/自定义编辑器激活事件宿主自动生成 | r528manifestBatch X14 案；MUT M1（双红） |
| X15 | `verilogViz.agent.backend` 扩展壳零消费（R344 摘 AI 面）但 manifest 声明还在＝「改了永远没反应」；同键桌面壳有效＝「同一设置两壳一个真一个假」 | description 注「仅桌面版生效」双语各一（档给的第二条路）；摘键不做——桌面壳读同一份工程设置，manifest 声明给 VS Code 侧留 enum 校验 | r528manifestBatch X15 案；MUT M2 |
| X16 | ctrl+f5 绑 compileAndShow——when 命中时扩展赢＝夺宿主核心缺省键「运行而不调试」；装了调试器的 .v 用户按 Ctrl+F5 想跑调试、弹出画布 | 改绑 `ctrl+alt+f5`（宿主无缺省绑定）；命令与 when 原样随行（改绑不是摘绑） | r528manifestBatch X16 案；MUT M3（双红） |

## 2. 设计权衡（本批特有）

- **X14 为什么四条而不止 .v**：与扩展自己的域判断同口径——菜单/键位的 when 用
  `\.(v|sv|vh)$`，.djs 是自定义编辑器的 selector（filenamePattern `*.djs`）。
  只收 .v 一条＝SystemVerilog/头文件/电路文档工程漏在域外；四条＝「这是本域
  工程」的判据与扩展自己认文件的判据一致。
- **X14 旧钉为什么敢翻**：extensionHost 旧钉的理据「没人调命令时扩展根本不激活，
  面板也不自己弹」守住的是「不能整颗摘激活」；本批收窄不是摘——workspaceContains
  在 Verilog 工作区启动即触发，contributes 自动激活事件（onCommand/onView/
  onCustomEditor，engines ^1.100 ≥ 1.74）罩住非 Verilog 工作区里的手动可达面。
  新口径两头都钉：onStartupFinished 灭绝＋四条在场。
- **X15 走注记不走摘键**：tauriMirror.test.ts:582 那颗钉「名单三处同文」把
  manifest 声明钉成 R344 的**有意保留**（桌面壳消费同一份工程设置；manifest
  声明给 VS Code 侧留 enum 校验与设置 UI）。摘键＝翻一颗有意钉＋翻 r195 桌面闸
  的引用面；注记＝零翻钉、把「改了没反应」变成「改了知道自己为什么没反应」。
  档明载两条路，取破坏面小的那条。
- **X16 改绑不是摘绑**：摘绑＝可发现性归零（没人知道有这颗快捷键）；改绑
  ctrl+alt+f5＝同一语义族（「跑一把」）、宿主无缺省绑定＝零冲突。键位冲突账
  随刀清零——改绑后无冲突在册，册上不再需要「冲突登记」条目。

## 3. 残余与边界（诚实账）

- **20 号档余 P3 × 9**：X4/X5/X7/X8/X17/X20/X21/X23/X24（排期第 6 条清单即此）。
- **X14 激活半边只动扩展壳**：桌面壳（Tauri）无 activationEvents 概念，无对位。
  workspaceContains 的时序边界＝宿主异步扫（超大工作区首激活略迟），属宿主
  行为不属本批射程。
- **X15 注记是诚实不是接线**：扩展壳仍零消费这颗键（R344 设计如此）；若日后
  扩展壳长回 AI 面，注记要跟着撤。
- **X16 旧肌肉记忆**：习惯了 ctrl+f5 的老用户要重新学 ctrl+alt+f5——CHANGELOG
  R528 条目明载；命令面板/编辑器标题按钮入口不变。
- **R2/R23 真机一发双证挂起**（承 56-74 号档）：本机无 claude/opencode CLI——
  文档级闭合在案（AGENT_PRODUCT_GAP 注记）。
- **后续 P3 队列**：20 号 P3 × 9、16 号 U7-U14、15 号余乙、18 号 C6-C12、
  19 号 E3-E9/E11/E12。
- 本批零契约漂移（manifest 的 activationEvents/keybindings/configuration
  description 不进契约 JSON）；api:doc 闸零漂移。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **475/0/1** | 平（本批纯扩展壳） |
| vitest | **271 册 3114/3114** | R527 基线 270 册 3111 → **+1 册 +3 案**（新册 r528manifestBatch 3 案） |
| web tsc（pnpm build） | 0 | 平 |
| extension build | 0 | 平 |
| api:doc | 零漂移 | 平 |
