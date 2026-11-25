# 审查㉑：扩展壳 UI 面逐行级深审——续 20 号档（只读深度审查）

- 审查快照：分支 `agent` · HEAD `dec67b7`（R513+）· 2026-11-20
- **本版更新：R520 销账注记（2026-11-21）**——在岗代理已把本档 **两颗 P2（W1/W2）一批施工销账**（R520 一批一提交 `c04fcdf`，变异三刀全红全还原；施工档＝wb-found 67 号）；本档 **P2 至此清零**
- **本版更新：R524 销账注记（2026-11-21）**——在岗代理已把本档 **七颗 P3「回执半环批」（W11/W13/W14/W15/W16/W17/W18）一批施工销账**（R524 一批一提交 `5b5ca31`，变异八刀全红全还原；施工档＝wb-found 71 号）；本档 **P3 余 9**（W3-W10＋W19）
- **本版更新：R525 销账注记（2026-11-21）**——在岗代理已把本档 **四颗 P3「刷新账批」（W3/W4/W9/W10）一批施工销账**（R525 一批一提交 `27cb5bd`，变异五刀全红全还原；施工档＝wb-found 72 号）；本档 **P3 余 5**（W5/W6/W7/W8＋W19）
- **本版更新：R526 销账注记（2026-11-21）**——在岗代理已把本档 **末五颗 P3「树导航收尾批」（W5/W6/W7/W8/W19）一批施工销账**（R526 一批一提交 `7f7ae74`，变异六刀全红全还原；施工档＝wb-found 73 号）；本档 **P3 至此清零——18 条全部销账收口**
- 口径：**绝对只读**；本档是 [20-extension-shell.md](./20-extension-shell.md) 的 **UI 半**——X1-X24 已报的 dispatch/tools 族/生命周期/manifest 项不重报（X18/X19 的 webview 侧证据行可深挖新层；X20 的新调用点、X12 的异行同族标注归属）
- 方法：trees.ts 482 行＋bindingPanel.ts＋userToolsView.ts＋examples.ts＋compilePanel webview 面＋html.ts/webviewAssets.ts（CSP/资产注入）＋i18n.ts/i18n.en.ts 覆盖＋package.json contributes.views/menus 段＋DocApp webview 消息协议侧；树现读实数＝**七棵**（codeFiles/modules/hierarchy/userTools＋sandboxFiles/sandboxParts/sandboxHierarchy，全走 createTreeView＋showCollapseAll，extension.ts:183-192）
- **总计 18 条：P2 × 2（R520 后全销：W1/W2），P3 × 16（R526 销 5 后全销——本档清零）**〔旧记「总计 17／P3 × 15」系档头计数误差：正文 P3 实数 16（W3-W11、W13-W19，**无 W12 条目**——总评 :13 与排期 :91 所提 W12 为幻条）；排期第 2 条漏列 W13/W18——R524 随「回执半环」主题顺收〕

## 总评（扩展 UI 总体判断）

这半圈的 **webview 组件面（DocApp/CanvasApp/SandboxCanvas）明显比宿主接线面（extension.ts/examples.ts/bindingPanel.ts）成熟一代**：前者有三脸分离（saveErr/saveRefused/bindFail）、诚实拒单（ok:false）、ready 握手、形状逐颗闸与两壳逐字对账；后者的病几乎全是同一族的——**「回执半环」**：写盘成/败都缺一张脸或给了张谎脸（W1 成功回执死支、W2 退回后画布不说真话、W11 吞错＋谎报成功句、W14/W16 零反馈、W17 裸崩）。正对得上 20 号档总评第三圈「账与闸的旁路半圈」——X 系修的是审计账的边，W 系修的是**用户脸**的边，同一刀的两半。

树的刷新链（W3/W4/W9/W10/W12）是第二处系统差：六树七处刷新入口有四把不同的账（refreshAllTrees 六树/workspaceFolders 三树/watcher 两树/viewsWelcome 四视图），「谁该刷谁」没有一颗主人。**最脆一环＝W1**：唯一可从代码结构直接证明的「设计好的反馈回路被一行 return 架空」，两壳同病、修法一行；其次是 W2（VS Code 壳独有、桌面壳正常，revert 通道现成，属接线遗漏）。修法密度与 20 号档同档：两颗 P2 都是一行级接线，P3 大半是 `.catch` 补告示、`t()` 包一层、refresh 名单补两名——按「回执半环一批、刷新账一把、i18n 一把」三刀清完。

> **R520 注记**：两颗 P2 已收口——W1（bindingsWritten 分支挪进 vvh==='doc' 块＝clearAutoHits 死支复活，提示条自灭）＋W2（dispatch 'restoreSnapshot' 臂写盘后接 revert 通道·revertOpenDocByRel＝已开画布拉回盘上真值）一批落（`c04fcdf`，wb-found 67 号）；本档 P2 至此清零，17 条只剩 P3 尾巴（排期建议的三刀清单）。

## P2（2 颗）

### W1【P2·回执链死支】DocApp 的 `bindingsWritten` 分支永不可达：画布上「写全配置」成功后提示条永不消失

> ✅ **R520 销账**（提交 `c04fcdf`）：块外死支整颗删，分支挪进 vvh==='doc' 块内（bindingsWriteFailed 之后、init|revert 之前）——`if (d.op === 'bindingsWritten') { clearAutoHits(); return; }`。证人＝新册 r520docChain W1 源码钉（分支在块内＋clearAutoHits 恰一次调用＋块外死形 `d.vvh === 'doc' && d.op === 'bindingsWritten'` 不复辟）＋变异 M1 摘分支当场红。

- 证据：`src/doc/DocApp.tsx:158-210` 的 onMessage 里 `if (d.vvh === 'doc') { …; return; }`——**任何** `vvh==='doc'` 信封都在 :209 无条件 return；:232 `if (d.vvh==='doc' && d.op==='bindingsWritten') { clearAutoHits(); }` 落在 return 之后＝死代码。clearAutoHits 全仓唯一调用点就是这一行（grep 实证）；宿主侧 customEditors.ts:212 写表成功后确实推了 `{vvh:'doc',op:'bindingsWritten'}`。SandboxCanvas 自带监听只吃 parseCanvasPush（SandboxCanvas.tsx:3008-3010），`vvh:'doc'` 恒 null 丢弃。
- 触发：.djs 画布提示条点「写全配置」→ 宿主落表成功、broadcast 到 → 画布 autoHits 账不清、提示条常驻不灭→用户再点（幂等空写）或以为没生效。DocApp.tsx:229-231 的「清账即隐」注释与 R273/#188 给**失败**支修的 bindingsWriteFailed 红条，都被这颗死支架空了成功半边；桌面壳 DocPanel 复用同一组件同病。
- 参照：协议回执分支必须挂在能收到它的位置（与 X18「官方 sample 立即 postMessage」同一句教义）。修法：把 :232 挪进 vvh==='doc' 块内或改判序——一行。

### W2【P2·退回链断】VS Code 壳里 .djs 快照退回＝画布停留旧文：restoreSnapshot 后的 init 重推承诺只对桌面壳成立

> ✅ **R520 销账**（提交 `c04fcdf`）：dispatch 'restoreSnapshot' 臂写盘后接 revert 通道——customEditors 新 `revertDocFromDisk`（revert 本体一颗主人：读盘→isDirty=false→推 `{vvh:'doc',op:'revert',docName,content,siblings}`；契约面 revertCustomDocument 折进同一颗本体，⛔ 两份）＋`revertOpenDocByRel`（按根相对名查 openDocs 活册，命中才推；没开的静默空转）；dispatch 动态 import 防环（customEditors 静态 import 本档——vvProject 先例）。webview 快照坞与 agent 面 host.restoreSnapshot 两臂同收口（registerRpcTools 的 handler 同过 dispatchCore）。证人＝r520docChain W2 行为案（命中→信封带 docName＋content 回盘上真值＋脏标清＋名字对不上零推送＋契约面同封信封）＋dispatch 接线钉（写盘＜拉回＜回包三序）＋变异 M2/M3 当场红。

- 证据：useSnapshots.ts:78-88 restore→onRestored()；DocApp.tsx:127 `onRestored: () => bridgeOpenDoc(docNameRef.current)`→desktop.ts:15 rpc('openDoc')→dispatch.ts:595-609→extension.ts:233→sandboxFiles.ts:332-334 `vscode.openWith(uri,'verilogViz.doc')`。**已打开的 custom editor 对 openWith 只是 reveal，不重跑 resolveCustomEditor、不重走 ready→init 握手**；rollback.ts:118 restoreSnapshot 无任何 revert/pushToWebview/broadcast（grep 实证零命中）。DocApp.tsx:126 注释「交宿主重推一份 init＝画布现读盘上那一份」在 Rust 侧（protocol.rs open_doc）成立，扩展壳不成立。
- 触发：开 child.djs 画布→点「上一版」退回 seq N→磁盘已退回、.vv/snapshots 记账了，但**画布屏幕还是退回前那份**（真源两截）；用户以为没退成再画几笔→盘上退回版被旧视图下一步保存盖掉（写前快照网可救，事后翻账）。
- 参照：custom editor 外部改盘要么走 `revertCustomDocument` 推 revert（本仓自己的 revert 通道就在 customEditors.ts:255-258 现成），要么退回钮在已开文档上如实报「需重开页生效」。

## P3（16 颗·旧记 15 系计数误差，R524 对账更正）

### trees.ts（树提供器族）

**W3【P3·并发无闸＋竞窗】HierarchyTree._defIndex 重建：并发 getChildren＝N 次全工作区重扫；refresh() 置 null 的竞窗把 `this._defMap!` 打成 null**——trees.ts:217-220 await 前无 in-flight 标记（VS Code 恢复视图/多节点展开并发进 _instancesOf 每路各扫一遍）；refresh（:169-173）在飞期间置 null→`hierInstancesOf(…, this._defMap!)`（:213）拿到 null→TypeError 该次展开静默失败。修法：single-flight 共享＋本地变量钉住断言前提。

> ✅ **R525 销账**（提交 `27cb5bd`）：三颗病灶一把收——① 在飞共享：`rebuildDefIndex()` 改**交回 Map**（`_defIndexInFlight` 记 `{gen, build}`，同代并发 getChildren 共享同一次 `buildHierDefIndex`——恢复视图/多节点并发展开＝一次全仓扫）；② 世代守卫：refresh 先 `++_defIndexGen` 再打 null，扫完世代对得上才回写 `this._defMap`——在飞旧结果 ⛔ 顶掉 refresh 的失效标记（刷新不丢）；③ 本地钉：`_instancesOf` 用交回的 `defMap` 局部钉（`this._defMap!` 非空断言灭绝——null ⛔ 再递给 hierInstancesOf）。证人＝新册 r525refreshBatch W3 行为案 2（并发双路＝`readDirectory` 恰一次；gated 重扫在飞时 refresh：下钻照常出节点＋之后首查询重扫）＋源码钉 1；变异 M1/M2/M3（在飞共享摘/世代守卫摘/本地钉摘）当场红。

**W4【P3·事件风暴零合并】watcher 每发 onDidChange→模块树/层次树全量重读整个工作区，零防抖零指纹**——extension.ts:413-414；ModuleTree.getChildren（trees.ts:91-104）每枪 findVerilogUris 后**逐文件 readText 全文**再过滤。触发：autosave 500ms＋200 文件工程＝每 0.5s 200-400 次全文件读，空闲 CPU 常态占用。〔X17 是闭包指纹、X23 是 agent 读面——树 UI 这半边两档都未覆盖。〕

> ✅ **R525 销账**（提交 `27cb5bd`）：三臂（增/删/改）全走 `refreshTreesDebounced`——trailing 250ms 防抖折流（单 `refreshTreesTimer` 闭包：窗内每发 `clearTimeout` 重挂，整批折成窗尾一发）；⛔ 命令路径的显式 `refreshAllTrees` 不防抖（单发用户动作立即反馈归它）；recompileOnExternalChange/broadcastBindingsChanged 保持逐发即时（各自带守卫面，风暴的另两半不受折流）。指纹未立——防抖已把风暴折成单发，余下读量属 lazy getChildren 本职。证人＝r525refreshBatch W4/W10 行为案 1（三连存盘 fake timers：防抖窗内六树零刷、`advanceTimersByTime(300)` 后各恰好一次）＋源码钉 1（`refreshTreesDebounced` 恰四处：定义＋三臂；`clearTimeout` 重挂；窗尾 `refreshAllTrees(); }, 250)`）；变异 M4（三臂直刷复辟）当场红。

**W5【P3·跳转前缀误配】openAtModule 用裸 indexOf：`module adder` 命中 `module adder16`、命中注释行**——trees.ts:51 无词边界无注释过滤；命中后 :53-54 reveal，找不到才静默不滚。修法：至少 `\b` 判定。

> ✅ **R526 销账**（提交 `7f7ae74`）：词边界正则 `\\bmodule\\s+${escape(module)}\\b`（防前缀同名与 endmodule）＋逐行剥注释后判定（行注释截断＋`/* … */` 跨行状态机——注释行⛔ 冒充定义行）。证人＝r526treeNavBatch W5 行为案 2（搜 adder 跳过 adder16/行注释/块注释三假行落真定义；搜 adder16 反向词边界；搜不存在零跳转；跨行块注释案）＋W6 端到端案连带；变异 M1（裸 indexOf 旧形复辟）当场红（4 案连带）。

**W6【P3·菜单实参形状错位】层次树右键「打开定义」拿实例名搜 `module <实例名>`：必然滚不到行**——树项点击带类型名 n.mod ?? n.label（trees.ts:177 正确）；view/item/context 菜单路径 extension.ts:210-215 只读 label（TreeItem 上 mod 已丢，:175-181 没塞）→实例「u0」右键＝搜 u0。参照：右键菜单与项点击必须同语义同参（menuUri 三形通吃规矩的 label 格漏了）。

> ✅ **R526 销账**（提交 `7f7ae74`）：HierarchyTree.getTreeItem 把 mod（模块类型名）搭 TreeItem 带出去（`n.uri` 项才带——提示节点⛔ 冒充）；命令侧 `openModuleItem` 优先读 `a.mod`（package.json 实锤：view/item/context 只递一颗 TreeItem＝实参 a，b 恒 undefined——旧代码 `b?.label ?? a?.label` 实际永远走 a.label）；ModuleTree 项无 mod（label 本就是模块名）⇒ 回落 label 旧行为零变化。证人＝r526treeNavBatch W6 行为案 2（getTreeItem 搭车＋右键单实参端到端跳定义行＋模块树回落零变化）；变异 M2（搭车摘）/M3（命令侧摘 a.mod）当场红。

**W7【P3·i18n 漏网·树】SandboxTree 的 TreeItem command title 直写中文**——trees.ts:395 `title:'打开电路画布'` 不走 t()；同文件 :304 SandboxPartsTree 走了 t()（i18n.en.ts:59 键在表）——同一句两处一走一不走。参照：i18n 完备性闸只钉「走了 t() 的键」，钉不住漏网（W7/W15/W19 同一教训）。

> ✅ **R526 销账**（提交 `7f7ae74`）：`title: t('打开电路画布')`（EN 键 :73 早在表）。证人＝r526treeNavBatch W7 行为案（en 下 'Open circuit canvas'／zh-CN 回中文）＋W19 闸臂②（渲染键位裸中文当场红）；变异 M4（直写复辟）双案当场红。

**W8【P3·粘滞越界】层次树粘滞兜底覆盖了「活动编辑器是别的文本文件」场景**——trees.ts:186-191：`editor && !isVerilogPath` 也落粘滞 uri；看 top.v→切 README.md→层次树仍亮 top.v 层次无提示。参照：VS Code outline 类视图跟随活动编辑器语言过滤。

> ✅ **R526 销账**（提交 `7f7ae74`）：getChildren 顶部「跟随语言过滤」分支——活动编辑器活着但非 .v/.sv/.vh → hint 如实说（新键「当前活动文件不是 Verilog 源码——……」）；粘滞只留 editor 不在的场景（webview/画布激活时 activeTextEditor＝undefined，R160 真机实锤的保留面）。证人＝r526treeNavBatch W8 行为案（top.v→README.md＝hint 且⛔ 带跳转目标；editor 不在→粘滞兜底照旧）；变异 M5（跟随过滤摘——回落粘滞冒充）当场红。

### extension.ts（宿主接线/manifest 消费）

**W9【P3·换根漏刷】onDidChangeWorkspaceFolders 只刷三棵树：codeFilesTree/sandboxPartsTree 换根后显示旧工程清单**——extension.ts:494-497 只刷 moduleTree/hierarchyTree/sandboxTree；对照 refreshAllTrees（:110-114）六树＋userTools 总闸账。两棵漏刷树的数据源 storeFactory（:71）按 projectRoot 现取新根——**数据源换了、显示没刷**。触发：多根窗口移除/重排第一颗夹→「文件」「部件」两视图列旧工程文件与 KB 副标。参照：换根＝树数据源整体换轨，六树一把刷（refreshAllTrees 自己立的账）。

> ✅ **R525 销账**（提交 `27cb5bd`）：换根处理器改过 `refreshAllTrees()`（六树＋userTools 一把刷——它自己立的账）。证人＝r525refreshBatch W9 行为案 1（换根事件后六棵树 onDidChangeTreeData 各恰好一次——旧形 codeFiles/sandboxFiles/sandboxParts/userTools 恒 0）；变异 M5（三树复辟 `moduleTree.refresh(); hierarchyTree.refresh(); sandboxTree.refresh();`）当场红。

**W10【P3·尺寸副标陈旧】watcher.onDidChange 不刷 codeFiles/sandboxFiles 树：保存 .v 后 KB 副标停在旧值**——extension.ts:413-414（只 module+hierarchy）vs trees.ts:246/:289（`{sizes:true}` desc 读盘现算 KB）。

> ✅ **R525 销账**（提交 `27cb5bd`）：随 W4 的防抖折流同刀收——onDidChange 的树刷走 `refreshAllTrees` 全账，codeFiles/sandboxFiles 的 KB 副标随存盘动。证人＝r525refreshBatch W4/W10 行为案 1 的六树计数（窗尾 codeFiles/sandboxFiles 各恰好一次——旧形两棵恒 0）＋源码钉（窗尾刷 `refreshAllTrees(); }, 250)`）；变异 M4 当场红。

**W11【P3·吞错双脸】树右键写命令 `.catch(() => undefined)` 吞 ToolError＝失败零反馈；materializeBindings 更把失败谎报成「没有需要固化」成功句**——extension.ts:241/:252/:264/:369/:202 全吞；:293-296 materialize 吞掉后走 else 支弹「没有需要固化的自动绑定…」＝工具明明 NOT_FOUND/BAD_ARGS、用户读到 success 语气。对照组：duplicateFile/:350 duplicateFolder/:374 copyPath/:307 auditBindings/:326 completeBindings **无 catch**——同一右键菜单一半有错脸一半全无声。〔与 X12 同族不同行；与 X7 邻位但这是 UI 层新行。〕参照：R177 教义（examples.ts:63-65 自己写的）——写面失败必须有脸且脸不能是成功句。

> ✅ **R524 销账**（提交 `5b5ca31`）：toolRegistry 新 `toolErrText`（ToolError＝message＋hint 拼句；非 ToolError 取 message）＋`toolFailToast`（`{what}失败：{err}` 红字模板）两颗主人——⛔ 九处各拼各的；六处全上脸：:202 卸载自建分析工具/:241 重命名/:252 删除/:264 翻转部件角色/:369 移动到… 五吞单改 catch 上脸＋:293 materialize 拒后 `if (!r) return;` 早收——「没有需要固化」谎脸支死；:198 「拒＝NOT_APPROVED 静默正确」旧注随改：CALLER_UI 走 isOwnUi 豁免，NOT_APPROVED 根本到不了命令层——catch 所见皆该有脸。证人＝新册 r524receiptBatch W11 行为案 3（受限模式重命名上脸含 fs.rename 拒因/materialize 谎脸死/删除臂抽样）＋源码钉 2；变异 M1/M2 当场红。

**W13【P3·面板关闭误报错】wirePanel 异步装载竞：面板在 `await loadWebviewHtml` 期间被关→对已 dispose 的 webview 赋 html→弹「打不开 Verilog 可视化窗口」**——extension.ts:585-594 无 alive 判；onDidDispose（:579-583）先跑，赋值抛错落 :594 catch 给无辜用户一张错误脸。参照：异步完成回调先查 disposed（customEditors.ts:105-107 同一 webview getter 已立此纪律，panel 线没跟）。

> ✅ **R524 销账**（提交 `5b5ca31`）：`WebviewPanel` 公开面**无** `disposed` 属性（@types/vscode 实证——档文所引「先查 disposed」在 panel 线无现成属性可用）——本地旗 `panelDisposed` 挂 onDidDispose 置位（面板关闭唯一官方信号）；装载 IIFE `await` 后先看旗再写 html/setActiveCanvas/registerWebviewSink（死面板 ⛔ 僵尸 sink 登记）；catch 内同守卫——已关装载不弹「打不开」吓活人。证人＝r524receiptBatch W13 行为案 2（activate 后放干前关面板→html 恒空〔竞态窗＝IIFE 挂在第一颗 await、微任务未跑，同步 dispose 即入窗〕＋正常装载对照）＋旗序源码钉 1；变异 M3 当场红。

### examples.ts

**W14【P3·信任闸漏·X20 族新调用点】openExamples 无 Workspace Trust 前置拦：受限模式直写 examples/＋直开编译**——examples.ts:44-58 createDirectory＋writeWithSnapshotFs 直写全文件无 workspaceWriteTrusted；同文件 newSandboxFile:114/newSandboxFolder:130/newVerilogFile:143 都前置拦、initProject（extension.ts:338）也拦。触发：受限模式跑「打开示例」→不受信工程里新建 examples/adder.v＋.vv/snapshots 目录。〔X20 报的是 ensureDirsMeta/writeDropped 两点，本条同族第三处独立调用点。〕参照：写面闸罩所有写入口（X20 判词）。

> ✅ **R524 销账**（提交 `5b5ca31`）：openExamples 顶补 `if (!workspaceWriteTrusted(t('打开示例电路'))) return;`——与同文件三颗新建命令同形。证人＝r524receiptBatch W14 行为案 1（受限模式喂**真选中**看盘上 examples/ 零写盘——⚠ 判据重造：首版「quickPicks 空」判据被桩的 showQuickPick 缺省取消空转骗过＝刀 4 首跑假绿，改喂 `quickPickResult` 真选中才判得动闸）；变异 M4 当场红。

**W15【P3·吞错＋i18n 漏网】新建三命令 `.catch(() => undefined)` 把 BAD_REQUEST（消毒后为空等）吞成零下文；三颗 showInputBox prompt＋QuickPick placeholder 直写中文不走 t()**——examples.ts:121/137/150 三处吞（:112-114 注释只挡了信任档）；:47/:116/:131-134/:144-148 裸中文。触发：新建沙盒电路输入全标点→消毒为空→BAD_REQUEST 被吞→输入框关闭零反应（:113 注释说要防的形状）；英文宿主三个新建框永远中文。

> ✅ **R524 销账**（提交 `5b5ca31`）：三处 catch 改 `toolFailToast` 上脸（what 用既有键「新建沙盒电路/新建文件夹/新建 Verilog 文件」）；全部 CJK UI 字面量过 t()——prompt/value/placeHolder/Trust 标签（examples 段 9 新键；adder.djs/top.v/parts/gates 非 CJK 不包）。证人＝r524receiptBatch W15 行为案 1（消毒后为空 BAD_REQUEST 上脸含拒因）＋t() 源码钉 1；变异 M5 当场红。

### bindingPanel.ts

**W16【P3·点了没反应】QuickPick onDidAccept 的写回 IIFE 无 try：bindings.set 失败＝unhandled rejection，弹窗停在二级清单零反馈**——✅ **已修（R524，在岗代理销账注记在案）**：IIFE catch → showErrorMessage（绑定未写入：{err}）——bindingPanel.ts:231-246 全臂无 catch（对照 validateBindingTarget 失败路径 :234 有 showErrorMessage）；executeTool 失败抛 ToolError（20 号档 X3 实证）。触发：绑定写回撞盘错/表锁/只读→选完部件回车→picker 原地不动零反馈。参照：交互回执闭环——成功回清单、失败留原级＋一句人话（:234 现成同款）。

> ✅ **R524 销账**（提交 `5b5ca31`）：IIFE 尾 `.catch((e) => void showErrorMessage(t('绑定未写入：{err}', { err: toolErrText(e) })))`——单数 err 新键与 validateBindingTarget 的 `{errs}` 复数键**两键分立**（⛔ 复用 toolFailToast 会拼「绑定未写入失败」病句）。证人＝r524receiptBatch W16 行为案 1（装载后转受限驱动写回拒单→红字含 bindings.set——两级 QuickPick 真驱动：一级选实例 accept 进二级、二级选部件 accept 起写回 IIFE）＋源码钉 1；变异 M6 当场红。

**W17【P3·坏档裸崩】bindingDataFor 对坏 .djs JSON.parse 裸抛：右键「部件绑定」＝原生 toast 念 SyntaxError 内部串**——bindingPanel.ts:57 无 try（对照 customEditors.ts:36-41 同解析有 try）；命令层 extension.ts:272-285 也无 catch。参照：UI 入口对**用户数据**先形状判再进链——H2（customEditors.ts:200 hitsShapeError）现成同款。

> ✅ **R524 销账**（提交 `5b5ca31`）：bindingDataFor 包 try——`let cells: unknown = null; try { cells = JSON.parse(content)?.cells; } catch { cells = null; }`，坏档 cells=null→零实例下落（subcircuitsOf 同款静默降级）：弹窗照开、实例栏空，⛔ 裸抛炸整个弹窗。证人＝r524receiptBatch W17 行为案 1（坏 .djs→instances 空、⛔ 抛）；变异 M7 当场红。

### customEditors.ts

**W18【P3·无帽累积】VvCircuitDocument._history 每次编辑压一张全量序列化串，无上限**——customEditors.ts:52/57-75 pushEdit 每发 push previous（相邻重复早退只挡相邻）；整个绘制会话不清（dispose 才释放）。触发：大电路连画两小时→宿主内存线性涨无 cap。参照：快照栈设帽/字节预算剪枝（snapshots.ts KEEP_SNAPSHOTS 本仓先例形状）。

> ✅ **R524 销账**（提交 `5b5ca31`）：`HISTORY_CAP = 50`＋pushEdit push 后超帽 `splice(0, length - CAP)` 剪最老（redo 是闭包捕获不读栈——剪枝不影响；盘上 KEEP_SNAPSHOTS=20 同款纪律的会话内孪生）。证人＝r524receiptBatch W18 行为案 1（60 步→undo 50 步回第 10 版、第 51 步空转〔⛔ undefined 填空〕）＋帽序钉 1；变异 M8 当场红。

### i18n.ts / i18n.en.ts

**W19【P3·闸的盲区】扩展侧 i18n 主人本身健康（语言跟随 vscode.env.language、override 键 manifest:832-846 真实存在、缺译回落原文），但完备性闸只钉「已走 t() 的键」——t() 漏网（W7/W15）无任何闸能红**——i18n.ts:38-43＋i18n.en.ts:1 头注；grep 实证 trees.ts:395、examples.ts:47/116/131/145 四处绕过 t()。修法：完备性测试反向扫「含 CJK 的 UI 字面量未过 t()」——一把 lint 关死的闸。

> ✅ **R526 销账**（提交 `7f7ae74`）：i18n.test.ts 完备性闸新增「W19 反向闸」——**UI 渲染位正扫**九文件（extension/trees/examples/bindingPanel/customEditors/userToolsView/html/webviewAssets/sandboxFiles）：臂①消息/Trust 闸调用（show*Message/setStatusBarMessage/workspaceWriteTrusted）首个实参＝裸 CJK 字面量、臂②渲染键位（title/prompt/value/placeHolder/label/detail/description/tooltip/text/message）的值＝裸 CJK 字面量——`t('…')` 形天然不中（'(' 后跟的是 t 不是引号）；机读面（ToolError 信封/审计 note/工具注册表元数据——:192 注册表闸罩）不在扫描清单。修前基线实锤恰 4 处真违例（W7＋三颗 workspaceWriteTrusted feature 漏网：extension.ts:352/bindingPanel.ts:167/sandboxFiles.ts:288——W15 只清了 examples.ts 段），同批顺收全包 t()＋补 EN 键（'初始化 .vv/ 工程骨架'/'打开绑定配置（缺表自动建）'；W8 新 hint 键同批）。证人＝变异 M4（W7 复辟→臂②红）/M6（Trust feature 复辟→臂①红＋孤儿键臂连带双红）。

## 阳性备案（空检查申报，防下轮重复开挖）

- **CSP 面（html.ts:45-56）**：img-src https:、style-src unsafe-inline、Math.random nonce——三件均与微软官方 webview sample 同形＋repo 自带 r137 真浏览器变异闸；无「webview 渲染外链图片」实路——无带触发病可报。localResourceRoots 含 ../dist 死根可顺手收紧不立条。
- **webview→host 消息协议**：panel/doc 两线信封闸齐（vvh 分流→doc:edit 类型闸＋审计→completeBindings 逐颗形状闸与桌面逐字同串）；sim.* canvasAck 回程两画布都有诚实 ok:false 臂（比 X24 卡面问题健康）。
- **QuickPick/Input 流**：扩展侧零 validateInput 使用——16 号档 U1 的 IME 族在扩展侧无落点（无校验函数＝无竞态面）；bindingPicker 单例顶替（bindingPanel.ts:142/172/248）是阳性件。

## 修复排期建议

1. ~~**W1/W2（P2·回执与退回两链）**：各一行级接线——:232 挪进 vvh==='doc' 块＋restore 走 revert 通道（customEditors.ts:255-258 现成）~~ ✅ 销（R520 `c04fcdf`，wb-found 67 号）
2. ~~**W11/W14/W15/W16/W17（P3·回执半环批）**：.catch 补告示＋Trust 拦＋t() 包装＋JSON.parse 形状判——同一刀~~ ✅ 销（R524 `5b5ca31`——本条漏列 W13/W18，两颗随「回执半环」主题顺收；施工档＝wb-found 71 号）
3. ~~**W3/W4/W9/W10/W12（P3·刷新账一把）**：树刷新主人（single-flight＋debounce＋六树一把刷＋viewsWelcome 补齐）~~ ✅ 销（R525 `27cb5bd`——W12 系幻条无条目可销、「viewsWelcome 补齐」无对应条目不在射程；施工档＝wb-found 72 号）
4. ~~**W19（P3·i18n lint）**：完备性闸反向扫 CJK 字面量——W7/W15 一批连带关死~~ ✅ 销（R526 `7f7ae74`——UI 渲染位正扫两臂落闸（挂 i18n.test.ts 完备性闸），W7＋三颗 Trust feature 漏网同批顺收；施工档＝wb-found 73 号）
5. ~~**W5/W6/W7/W8（P3·树导航尾批）**：openAtModule 词边界/菜单实参补 mod/title t()/粘滞越界~~ ✅ 销（R526 `7f7ae74`，同批；施工档＝wb-found 73 号）
