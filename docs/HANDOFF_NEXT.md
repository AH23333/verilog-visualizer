# 接手文档 · 桌面复刻战役（R395–R405 会话 consolidated）

> 给下一任的一页全貌。**接手纪律先读这段**：账面（git log/CHANGELOG/交接档）里的"已推进/已验毕"一律⛔ 当真实——本会话两次实锤账面骗人（I1 假销、MAP"缺脸"实为缺宿主）。开工前跑本文 §3 基线复测，一切以盘上实测为准。

## 1. 会话链（HEAD 起算，全部未 push）
`a2ee91e`(R249 deveco 现读)→`31f6f47`/`27d9fd8`(R250 sys.exec 两壳)→`24e76fa`(R251 #153 销)→`d6d25c9`/`4d00b79`(R252 allowShell 开关)→`1b6b56d`(R255–R278 qoder 24 捆合束入库)→`cd923c9`(R279 刀书)→`0dad387`(R280 两壳回退网)→`d21102e`/`83ed7f5`/`5f8597d`(R281–R283 ⑧′/名册收口)→`39e18ed`(R284 snapshot 键回包)→`371701e`/`6f61c10`/`c56459e`(R285 信任模型切换)→`2a31491`/`95081e1`(R397 W0 真窗巡检)→`a8e295d`/`b2955d1`(R398–R400 问题台账)→`4fc11fa`/`5475ac2`/`a20f079`(R401–R402 击破束+假绿案)→`068708f`(R403 I1 真根治 SandboxCanvas)→`8ef3fa1`/`8283bce`(R404 W2 新建夹活证)→`0507fc8`/`a43652e`(R405 W3 侦察停刀)＝**HEAD**。

## 2. 问题台账（正本 `docs/UI_ISSUES_LEDGER.md`，11 条）
| 条 | 状态 | 一句话 |
|---|---|---|
| I1/I2 | ✅ 真销（R403 r402 活证） | 双击开文档必崩＝SandboxCanvas 裸调引擎；门闸三处补齐，r402 [1][2][3] 活证 |
| I3 | ✅ 销 | 状态栏"问不出"＝宿主窗没挂 desktop.ts 应答环（R367 遗留断线），一行 import 合上 |
| I4 | ✅ 销 | 命令面板零业务命令→电路组六颗（VV_CANVAS_CMD 广播缝） |
| I7 | ✅ | 测试残骸清场钩子＋现存档已删 |
| I9 | 🔶 半 | 错误页"重新加载窗口"已上屏（诊断 dump 亲见）；构造崩溃级活闸候补 |
| I11 | ✅ 结案 | 破案＝非姿势问题是 overlay 挡＋漏网根因；转正 r402 |
| **I5** | ☐ **等你一句话** | AI 面板独立 OS 浮窗 vs dockview 布局区——故意还是归位？ |
| **I8** | 🔶 尾巴 | W3 三颗缺脸整链收官（materializeBindings R407・initProject R409・openExamples R411）＋reveal 两颗都落（R412/R413）＋W4 收官（R415/R416 4 颗 schema 编辑器红线——判据＝运行期主人 ⛔ 静态 schema，回执 per-note；R417 问题面板落行——「问题」tab 长出配置档告警的行，模块级活账 store〔configProblems.ts〕与 Monaco 波浪线同一颗 marks，行可点跳档，§8IT）＋R418 togglePartRole 深验销（MAP #15——桌面脸＝统一树 .djs 右键两颗・载体偏差在案〔doc_role_of 头注〕・活证 r402 [14]，§8IU）＋R419 duplicateFolder 目录分支销（MAP #22——宿主 copy_path_at 长目录递归支〔⛔ merge・两段式验帽・逐颗过快照网〕・活证 r402 [15]，§8IV）；剩：reveal 那两扇 OS 窗的**真机点验**那一格 |
| I6/I10 | 📋 方法论 | 真窗自动化必先置顶；`start /min` 直 spawn＝僵尸态，headless 假宿主是正道 |

## 3. 基线（每波开工前重跑这几条，⛔ 抄上表当现状）
```
node .tmpbuild/run_vitest.cjs        # 账面 1005/1005（67 档）
cd src-tauri && cargo test           # 209/209
pnpm -s build && pnpm ext:check      # rc=0
node tests/r401-live-window-gate.cjs # 2/2（角标+面板六颗）
node tests/r402-open-doc-gate.cjs    # 15/15（开格/无崩/svg≥10/零pageerror/新建夹/固化/initProject/示例画廊/reveal 两颗/配置档红线两张脸/层表可编辑脸+声明档只读脸/问题面板落行+点行开档/角色两颗 setDocRole 真发+.v 行反钉/目录复制粘贴 copyPath 递归+副本夹行现形）
```
GATES 名册现读 **84 格**（README 门面/selfClaims 三处咬合）。

## 4. W3 整链刀——R405 备料・四颗已收官（本节留作该族形状记录，⛔ 再当主菜开刀）
**真测结论**（R405 当时的读数，⛔ 当现状念）：materializeBindings/initProject/openExamples 三颗"缺脸"实为**缺宿主实现**（`bindings.materialize` 不在桌面 vvh 名册——apiRequired mcp 段当时现读 11 颗，R407 落料后为 12；desktop.ts 桥当时 18 函数无）。**现读**：三颗整链各自收官（materializeBindings R407・initProject R409・openExamples R411，逐颗见 PF §8IK／§8IM／§8IN）⇒ 本节六步序**⛔ 再当主菜开刀**，只作同形图案的参考；下一颗同形题＝revealInOS 桌面门（R412）——MAP #10 旧句「这条路要动契约」已被现读否掉（`explorer_select_arg`＋`SpawnFx.open_path` 早在房内），交接档那句⛔ 当事实念。
**起步必读**（动手前先精读）：`extension/src/toolsDomain.ts` 的 `bindings.materialize` handler（djs 支＝Subcircuit celltype 扫描＋同目录/根同名打分＋`materializeBindings` helper 写目录表；v 支＝`closureOf` 依赖闭包＋`parseVerilogInstances` 实例集）＋`extension/src/sandboxFiles.ts::setBindingInDir`。
**六步序**（一颗一停，全链绿再下一颗）：① protocol.rs 实现（含 helper/parse-lite 移植）→② apiRequired mcp 段＋契约颗＋两壳注册表（R216 对账尺自咬）→③ desktop.ts bridge→④ ExplorerOps 菜单脸＋i18n 两本→⑤ 活闸（r402 加断言或转正诊断版）→⑥ 门面随迁（README/claims）。
**预算判断**：中大型刀——新会话开，别在余量里硬启（本会话侦察后诚实停刀的实录在 §8IJ）。

## 5. 关键位置图
契约颗＝`shared/apiRequired.json`＋`extension/api/vv-api.defaults.json`｜闸序＝`extension/src/toolRegistry.ts`⇄`src-tauri/src/mcpserver.rs` handle_line｜码表＝`shared/apiVerdicts.ts`（12 码）⇄`gates.rs::verdict_for/hint_for`｜逃生舱＝`toolsShell.ts`⇄`mcpserver.rs::run_shell`＋开关 `verilogViz.agent.allowShell`（主人 `shared/hostConfig.ts`）｜回退网＝`extension/src/snapshots.ts`⇄`snapshots.rs`（帽 `shared/rollbackFacts.ts::KEEP_SNAPSHOTS`）｜引擎缝＝`src/lib/globals.ts::ensureDigitalJS`（门闸在 `Canvas.tsx`＋`SandboxCanvas.tsx` 两处）｜桥面＝`src/lib/host/desktop.ts`（app/main.tsx 挂回）｜名册＝`tests/_openItems.json`⇔交接档末条队列行（两处只改一处必红）。

## 6. 本会话踩坑清单（自查表）
① 账面"已推进"≠真实（I1 假销案：修错组件＋假绿闸双案）→ 断言对象必须真发生；② 命令名⊔功能面（MAP"查无"只 grep 命令名）；③ 同形脚本一通不通＝抄工作形不修差异（r402 转正法）；④ 卷号/号列先现读全档（8FB 撞号被幂等预检静默跳过＝改了等于没改；#183 被占改立 #191）；⑤ 队列行字头是尺正则的一部分（⛔ 前缀弄坏一次）；⑥ PS 禁内嵌引号内容、消息落盘走 -F、`\m` 转义吞路径；⑦ 桩 resetMachine 的 workspaceFolders 要 uri 对象形；⑧ 全局 split/join 会打过界（NET 常量被顺手改）；⑨ 新文案先包 t() 再进表（孤儿键）；⑩ 起窗复验走 headless 假宿主，别碰用户前台。

## 7. 在册开放四题面
**#202** 主战役（照主控节奏）｜**#203**＝本文 I8/MAP 波次（W3→W4）｜**#161** 正文真伪维＝人工逐批口径（机器读不动人话，R285 预演定案）｜**#181** 任务表手工核＝每会话接手跑一遍｜**I5** 已按用户裁决结案（R408「归位 dockview 右坞」，⛔ 再当待答项念）。⛔ push 等明令。
