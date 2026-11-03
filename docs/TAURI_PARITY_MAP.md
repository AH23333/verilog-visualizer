# 桌面壳 ⇄ 扩展壳复刻对照表（#202 战役的查漏底图）

> **⚠ R396 信任模型修正（用户令）**：git log／CHANGELOG／交接档写的"已推进/已落/验毕"**一律⛔ 当真实**——本表唯一标准＝盘上实测，状态带证据级：#202 战役（主控分批 P0）已从 UI 面推进过 R39x（三栏资源管理器/cmdk 面板/tab/底部面板/dockview 会话恢复/跳源码行/diff 卡…）；本表＝从**扩展壳 contributes 全集**（31 命令·6 视图·5 菜单面·4 welcome·2 快捷键·jsonValidation）另一方向的穷举对照，专查主战役漏项。判据＝git grep 现读（2026-10-31 本表落盘时），⛔ 抄任何一侧的名册数。

## 命令 31 颗对照（✅ 桌面已有真身／🟡 面在入口不同形／❌ 缺）

| # | 命令 | 桌面现状 | 缺口与去处 |
|---|------|---------|-----------|
| 1 | compileAndShow | 🟡 Ctrl+F5 在 CanvasApp（画布格内）| 全局 Palette 无"编译并展示"条目（焦点不在画布时打不到）→ W1 |
| 2 | sim.togglePause | ✅B 画布格 | — |
| 3 | sim.stepOnce | 🟡 f7 键在 IdeShell 注释区，控件在画布 | 同 W1 顺带核 |
| 4 | exportSvg | ✅B 画布格 | — |
| 5 | newVerilogFile | 🟡 | 核 UnifiedTree 节头新建钮是否覆盖 .v 型 → W2 验 |
| 6 | newSandboxFile | 🟡 | 同 W2 |
| 7 | newSandboxFolder | ✅A（R404 活证）：资源管理器节头新建夹钮真枪 createFolder 被宿主应答（r402 闸 [5]）——MAP 旧判"查无"系只 grep 命令名没 grep 钮链，教训：命令名⊔功能面 |
| 8 | openExamples | ✅A（R411 桌面整链落，§8IN）：Home 示例画廊点一颗＝桌面本地臂 `open_examples_at` 写 `examples/`（落盘走现成主人 `write_text_at`＝六道拒单＋写前快照同一实现体；让位走 `unique_name`＝与 createFile／另存同一条规则）→ 源码格＋编译画布两档**现成**进路（⇔ 扩展壳 showTextDocument＋compileAndShow）；r402 闸 [8] 两张脸（失败腿＝注行说得出宿主那句；成功腿＝落点名上屏）。清单主人仍只有 `shared/examples.ts` 一颗（ideShell R411b 反钉⛔ 抄第二份）|
| 9 | refreshTrees | ✅B 刷新钮（r369 节头计数随行实跑部分）（侧栏+节头，R387 在册）| — |
| 10 | revealProjectDir | ✅A（R412 树里那颗＋R413 工程根那颗，§8IO／§8IP）| 路线改口兑现：机制⛔ 新写——`reveal_path_at` 交调用方指名的**根相对名**（判据＝现成的 `api_rel`，⛔ 用建议名那颗 `sanitize_rel`＝#112① 的分工）、`reveal_project_dir_at` **无实参**（root 归宿主拿，与 `revealLastExport` 同款更强的闸），效应都走 `explorer_select_arg`／裸路径＋`fx.open_path`（R212 那两条腿）。脸＝统一树与旧分节树各一颗「在文件管理器里显示」＋Home 一颗「打开工程目录」（多选灰掉，⛔ 默默只亮第一颗；`noProjectChosen` 那档两颗都收起＝⛔ 假入口）；活闸 r402 **[9]/[10]** 各两张脸。**屏幕上真开出那扇 OS 窗＝真机点验那一格**（假浏览器里没有 OS）。Cargo.toml／package.json 现读⛔ `plugin-opener`（ideShell R412b 反钉）|
| 11 | openDoc | ✅B 统一树点行开格（R390 在册）| — |
| 12-14 | rename/delete/duplicate | ✅A（r369 右键链实跑）ExplorerOps（R387 粘贴语义批）| — |
| 15 | togglePartRole | ✅A（R418 深验销，§8IU）：旧判「SandboxCanvas 右键有角色字样」系 R362 推翻前旧 grep——现读 SandboxCanvas 无角色入口，桌面脸＝统一树 .djs 右键**成对动词两颗**（设为部件/取消部件，R387 落）；**载体偏差＝在案裁决**（doc_role_of 头注：扩展壳存项目根表 `circuits` 排除名单・桌面存本层表 `roles` 正向 map，两壳各读各的字段互不串账，改回摆的改动点已标注）；形差在案（扩展壳一颗 toggle〔消互斥观测歧义〕・桌面两颗成对动词自释非互斥对）；证据＝cargo 两案（写 roles 段＋siblings 读回＋拒单四臂）＋单元名册（ideShell 桥・DESK_LOCAL_RPC 两份）＋活证 r402 [14]（.v 行反钉：只长固化 ⛔ 长角色）| — |
| 16 | bindParts | ✅B R387 绑定向导/菜单 | — |
| 17 | openModuleAt | ✅B 跳源码行（问题面板批）| — |
| 18 | openModuleItem | 🟡 modules 树在；点行开源码格待核 | W2 验 |
| 19 | openFile | ✅B Ctrl+P cmdk 双模（R383 命令面板批）| — |
| 20 | openBindingConfig | ✅B readAnyText 任意文本读批（R386）| — |
| 21 | materializeBindings | ✅A（R407/W3 整链六步落，§8IK）：protocol.rs materialize_bindings_at 生产本体（步①）＋桌面 vvh 名册 mcp 段 12 颗（步②）＋desktop.ts 桥 deskLocal（步③）＋统一树右键「固化自动绑定」菜单脸（步④）＋r402 闸 [6] 活证（步⑤）＋两壳成对翻对（步⑥，成对射程 7 颗）| — |
| 22 | duplicateFolder | ✅A（R419 销，§8IV）：旧判「❌ 查无」系过时 grep——扩展壳 duplicateFolder 一直在（extension.ts:328 命令→sandboxFiles.ts:393：`x`→`x 副本 (n)` 让名・fs.copy 递归・副本含 .djs 才 ensureDirMeta）；真缺口在宿主侧＝copy_path_at 长目录递归支（R419：to 已在整单拒 ⛔ merge・两段式验帽〔COPY_FILES_CAP/COPY_BYTES_CAP〕后落盘・逐颗 write_with_snapshot・夹内 .djs 推 siblings）；等价判据＝扩展壳命令脸「复制文件夹」⇔ 桌面 copy→paste（VS Code 形，conflictFreeCopyName 让位「x 副本」同效）；已知形差在案（扩展壳 ensureDirMeta 预铺空表 vs 桌面不预铺——X19 精神一致）；证据＝cargo 两案（旧案目录臂翻面＋`copy_path_duplicates_a_folder_…` 递归真值）＋写点名册 #14/#15（writeSites 随迁）＋活证 r402 [15]（复制粘贴整链到宿主边界＋副本夹行现形）| — |
| 23 | importFiles | 🟡 拖拽导入在（drag 落点）| 无系统文件框选取路 → W3 低优（桌面拖拽即正解）|
| 24 | importVerilogFiles | 🟡 同 | 同 |
| 25 | importSandboxFiles | 🟡 同 | 同 |
| 26 | moveTo | ✅B cut-paste＋拖拽（R387）| — |
| 27 | copyPath | ✅B R381 宿主 FS 批（字节复制）| — |
| 28 | revealInOS | ✅A（R412 桌面门落，§8IO：deskLocal 接现成 explorer 腿，⛔ 动契约・⛔ 引插件——旧句"这条路要动契约"⛔ 当事实念；⑧-4 回刷：本行曾滞后于 :49 波次账挂 ❌） | —（尾巴＝真机点验，候 r420 在途档） |
| 29 | auditBindings | 🟡 账在 audit 链；面板无入口 | W3 低优（AI 面板/输出 tab 提一笔即够）|
| 30 | completeBindings | ✅B 画布提示条那颗（"写全配置"）| — |
| 31 | initProject | ✅B R409 桌面整链：Home「初始化 .vv 骨架」入口＋宿主腿（§8IM）| — |

## 非命令面
- **视图 6 颗**：✅ 三栏批全落（code 三节 + 部件库 + 两 hierarchy 以 UnifiedTree＋两节合成——差"模块视图"以树内层呈现否＝W2 核）.
- **welcome 4 条**：✅ Home.tsx 自有形（桌面走首页卡而非节内嵌 welcome——形状不同形算完成）.
- **keybindings 2 颗**：✅ Ctrl+F5/f7 在；桌面自加 Ctrl+B/Ctrl+J/Ctrl+Shift+P/Ctrl+P ✓.
- **jsonValidation 4 条**：✅ 全落——4 颗 schema 的编辑器红线（R415 两颗 `.vv/api.json`／`.vv/api.grants.json`＋R416 两颗层表 `.verilogviz.json`〔任意层〕／project.json〔#148：只画坏 JSON〕——判据一律＝宿主 `checkConfigText` 交回的运行期主人读数 ⛔ 静态 schema，回执 per-note `{message,error}`）＋**问题面板落行**（R417——配置档告警长成「问题」tab 的行：模块级活账 store〔面板收着不丢账・tab 关掉行下架〕，与 Monaco 波浪线同一颗 marks 两处消费，行可点跳档；活证 r402 [11]＋[12]＋[13]）。
- **languages/grammars**：✅ 语法高亮自绘在（不依 monaco）。

## 波次（#203 的子账，逐波销）
- **W1 全局编译入口**：Palette 加 compileAndShow 颗（经统一总线派给活动画布格；无画布时置灰说真话）。
- **W2 树操作补齐**：新建文件夹节头钮＋"打开示例"面板可裁入 W3；顺带验 5/6/18 三项成色（#15 R418・#22 R419 已销）。
- **W3 缺脸的在册 RPC**：materializeBindings ✅（R407 整链六步落，§8IK）＋initProject ✅（R409 桌面整链落，§8IM）＋示例画廊 ✅（R411 桌面整链落，§8IN——「三颗缺脸实为缺宿主实现」那一族到此收官）＋revealInOS ✅（R412 桌面门落，§8IO——deskLocal 接现成 explorer 腿，⛔ 动契约・⛔ 引插件：MAP #10 那句"这条路要动契约"⛔ 当事实念）。
- **W4 jsonValidation 轻量档**：✅ 收官（R415 两颗＋R416 两颗＝4 颗 schema 的编辑器红线全落，回执 per-note 严重度；层表那张脸＝真编辑器「保存前校验」正主；R417 问题面板落行＝「问题」tab 的行与波浪线同一颗 marks——模块级活账 store，两源互不遮，行可点跳档）。

> ⚠ 本表随 #202 各批推进要**跟着重读**（判据＝grep 现读，⛔ 抄上表结论当现状）；每波落账在本表销行＋CHANGELOG 记 R 号。
