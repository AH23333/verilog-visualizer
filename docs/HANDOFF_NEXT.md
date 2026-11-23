# 接手文档 · 2026-11-23 consolidated（R395–R406 → R535–R547 → 体验轨卷七~十一・现位 R553）

> 给下一任的一页全貌。**接手纪律先读这段**：账面（git log/CHANGELOG/交接档）里的"已推进/已销"一律⛔ 当真实——开工前跑 §3 基线复测，一切以盘上实测为准。本文 2026-11-23 由档主（Loomy）并账刷新：qoder 已连吃 U16/U17/U7b/U11・F12/U13 六案（R548–R553・卷七~十一），旧版 §4 那份开放清单已作废。

## 1. 会话链（三段，全部未 push・⛔ push 等用户明令）
- **R395–R406**：W0 真窗巡检→UI 台账 I1–I11（现已全销）→W3 缺脸整链五颗→W4 配置档四颗＋问题面板落行。
- **R535–R547**（后任链・逐颗见 CHANGELOG/wb-found 82–94）：翻译保真→agent_oc 竞态→sidecar→编译 worker 链→fs 事件链→闭包镜像→SandboxCanvas 小件 C6-C12→**loomy 卷一~三销账批**（F9 LoadLoss R542・F1 刷新拍 R543・F2 幻觉锚定案 R544・卷一落定 R545・F8 对答案 R546）→R9 三臂 watchdog（R547）。
- **体验轨卷七~十一（qoder・2026-11-22 夜~23 凌晨）**：U16 命令面板 Enter 空转（R551）・U17 `#` 索引假动作（R552）・**U7b 欢迎页卡区列级归零**（R553・container query 双判据＋r402 [17][18] 两臂互反钉）。
- **loomy 体验轨（本线）**：卷四 F10 绑定缺表救助→卷五/六 U1–U14 十四案走查＋落刀（HEAD 侧 `8933a98`→`9530c48` 十五束）→卷七~十一由 qoder 续笔。

## 2. 账本体系（四线并行・各归各家⛔ 混号）
| 线 | 位置 | 现态（2026-11-23 并账时点） |
|---|---|---|
| 体验轨案卷 | `docs/loomy-found/audit-2026-11-22{,b,c,d,e,f,i,j}.md`＋`audit-2026-11-23.md`（卷一~十一） | 卷一~三 F1–F9 全销（R542-R546）・卷四 F10 ✓・卷五/六 U1–U14 **全销**（U7b/U11・F12/U13 由 qoder 收官）・卷七~十一＝qoder 三案收官＋仪器课多则 |
| 后任施工账 | zcode/wb-found 02–94 号＋CHANGELOG | R553 现位；15 号档乙组余 R10/R18 |
| 问题台账 | `docs/UI_ISSUES_LEDGER.md` | I1–I11 全销/结案 |
| 结案队列 | `tests/_openItems.json`（75 条）⇔ 队列行两处同值尺 | #161 人工逐批/#181 每会话手工核 口径不变 |

## 3. 基线（每波开工前重跑，⛔ 抄本节当现状——读数＝R553 交付时点）
```
npx vitest run                          # 281 files / 3240 全绿（32s 级；红先按 §4.2 并发定性）
cd src-tauri && cargo test              # R547 时点 495 过（+2 watchdog）——现读为准
npx tsc --noEmit -p tsconfig.json       # 0 error
node tests/r402-open-doc-gate.cjs       # 18/18（[17][18]＝U7b 两臂互反钉）
node tests/r-f11-bindwatch-gate.cjs     # 11/11（U2/F11 三处出声）
node tests/r-f12-keybindings-gate.cjs   # 25（U11・F12 快捷键第九族）
node tests/r195-status-dock-gate.cjs    # 21/21（chip 换串随迁后）
node tests/r135-part-search-gate.cjs    # 9/9（U14 夹具已修）
```
GATES 名册现读 **99 格**（R557 现读＝`node tests/gates-count.cjs` 99・run-all⇄selfClaims 句子＋数字⇄README 四处同值＝gateRosterGap ⑤。原句那句 97＝卷十二时点的快照，97→98 由谁顶上来本刀⛔ 归责・只按今天现读改口）。

## 4. 开放题面（现读至卷十二终・2026-11-23）
1. ~~`:580` 那一档的读数＋media-vs-panel 普查~~——**卷十二收官**（`minmax(min(240px,100%),92vw)` 闸对齐・700 档收敛 760 同形・普查清账：全仓仅剩欢迎页 2 颗 media，设置壳/键位表/面板零分岔）。
2. ~~r402 [8] 第四犯并跑洗红~~——**卷十二收官**（`6fb5498`：两枪预算 8s+24s・FAIL 行带 `loadOnRed=` 同机 node/msedge/chrome 抢窗读数・判据⛔ 放宽・quiet 窗 18/18）。
3. ~~settings 面遮挡判据升格~~——**卷十二 §五 收官**（扫台 B 谓词 byDesign 单列账——`hit.closest(MODAL_SEL)` 问命中者自己站的模态层⛔ 猜单一顶层・overlay/shell 父子两层现读坐实；30 组合 cov=0/inv=0/ovr=0・settings 49-57 颗正确归 byDesign）。
4. **I8 尾巴**：reveal 两扇 OS 窗**真机点验**（本机无 claude 类归他）。
5. **#202/#203/#161/#181**：旧账口径不变（#181＝每会话接盘跑一遍）。
6. ~~**新提（卷十二 §五 末）**：扫台三谓词"已全部诚实"＝卷七"升在册前置"满足，升格与否等主控拍板~~——**R557 收官**，但⛔ 照抄那句前提：B 面当时还拿 `!hit.contains(el)` 按 element 身份把「中心命中落在自己祖先上」整族洗成 self（一次性分类探针实测洗掉 palette 面 39~47 颗/组合＝命令面板把整窗置灰那一档）。R557 才改成**按可点主人判**＋两种模态机制（遮罩站在模态族里／模态把整窗 pointer-events 置灰）都归 byDesign＋十二格诚实性臂（M-a 塞回旧口径⇒B1・B3・B5b 三臂红；M-b 只抹置灰那一支⇒恰 B5b 红）⇒ 升在册 `tests/r-ux-sweep-gate.cjs` **42 格**・判据主人搬进仓 `tests/_sweepOracle.cjs`・名册现读 99・整跑 **103~106 秒**（上轮那句"约 4 分钟链时长代价"实测便宜）。
7. **体验轨题库③ 设置壳模态性＝R556 定案（半模态・⛔ 再回潮）**：遮罩 `inset` 让出标题栏那 35px＋标题栏档位 40→1100 越过遮罩＝开着设置面也关得掉窗口、开得出「文件」菜单；**工作区块（活动栏｜侧栏｜编辑区｜状态栏）照旧被遮**＝模态那面⛔ 散开。两半缺一不可（`[7b]` 钉顶边・`[7d]` 钉下拉浮得住・变异 M-a/M-b 各红一颗）。证人＝`r-f12` 25→**30 格**＋`ideShell.test.ts` 那颗"问关系"的档位针（`tbZ > ovZ`・⛔ 钉死数字）。**VS Code 全非模态（设置整颗进 dockview tab）⛔ 在本定案射程内**＝想做要另立工程。④ 那颗"升在册"跟着受益：settings 面 byDesign 噪声 49~58 → **41~50**（每档 −8＝四菜单＋command center＋三窗口钮）・⛔ 归零，剩下的正是"工作区块按设计被遮"这一档。

## 5. 关键位置图（增补至 R553）
旧 §5 全保留（契约/闸序/码表/逃生舱/回退网/引擎缝/桥面/名册）。体验轨半边：
- 绑定完整性＝`src/app/bindingWatch.ts`（懒扫引擎・判据真源 foldBindingRows）⇄树徽标 `UnifiedTree.tsx` ⇄面板 bind 源族 `problemsView.ts`（buildPanelRows 三源）⇄画布 hard 桶 `gateSystem.ts::getBindingAudit`（file:''＝无部件）；失效链＝fetchDir/onChanged/clearAndRefetch 三挂点。绑定救助＝`bindingMenu.ts::openBindingConfig`（缺表 create-only）。
- 主题双档铁律＝`themeTokens.ts` VSCODE_ALIASES（防复发尺 `themeVscodeAliasParity`）；语言读数＝`IdeShell::langOf`（json 手工 tokenizer・⛔ 服务件）；读数簇时序＝`workbenchFocus::registerSourceEditor` 发 notify（U13）。
- 快捷键第九族＝`SettingsWorkbench.tsx`（keybindings 族・同一颗主人组件嵌入＝U11・F12）；欢迎页列级自适应＝`ide.css` `@container vv-home (max-width:620px)`⇄`@media 860` 并存＋轨道 `min(240px,100%)`（U7b）。
- 体验走查工具＝`.tmpbuild/walk-ux1.cjs`（14 屏双主题批扫）・`probe-*`；巡检锁与报告＝`.tmpbuild/patrol/`（qoder 轮巡制）。

## 6. 踩坑清单（自查表）
旧①-⑩照搬（账面≠真实/命令名⊔功能面/抄工作形/卷号现读/尺正则字头/PS 内嵌引号落盘/uri 桩形/全局 split 过界/新文案先包 t()/headless 正道）＋体验轨五训（⑪文案刀镜像盘点 ⑫名册四处同涨 ⑬防复发尺咬自己新刀 ⑭PS `>` 产 UTF-16LE 日志先辨字节头 ⑮grid 1fr min-width:auto 与列级截半）。
**qoder 卷九~十一仪器课精华另立正本**（判长跑卡住前先现读"现在几点"・cat 滞后视图归责要旁证・探针档位变量写反＝会说谎的读数・一族两维两臂互当反件・旧尺射程没盖病灶时判据升格）——动手前精读 `audit-2026-11-23.md` §二~四。

## 7. 交接口令
接手先跑 §3 八连（约 15 分钟）→ 对 §4 序开刀（1 起手）→ 每刀边干边落盘（提交+记账）→ 动产品源跑全量＋r402＋r-f11＋r-f12，纯文档刀只跑对应尺。⛔ push 等明令；多代理共仓现读 `git status`，他人 M 文件不碰不代提交；巡检锁 `.tmpbuild/patrol/` 先占再动。
