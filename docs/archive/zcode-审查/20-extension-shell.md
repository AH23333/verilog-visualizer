# 审查⑳：扩展壳（VS Code extension）面逐行级深审（只读深度审查）

- 审查快照：分支 `agent` · HEAD `dec67b7`（R513+）· 2026-11-20
- **本版更新：R530 销账注记（2026-11-21）**——在岗代理已把本档「壳尾批」五颗 P3（X17/X20/X21/X23/X24）一批施工销账（R530 一批一提交 `7cf66de`，变异五刀全红全还原；施工档＝wb-found 77 号）；本档 **P3 全清——24 条全销**，20 号档闭卷
- **前版更新：R529 销账注记（2026-11-21）**——在岗代理已把本档「工具面批」四颗 P3（X4/X5/X7/X8）一批施工销账（R529 一批一提交 `a1d2e4f`，变异四刀全红全还原；施工档＝wb-found 76 号）；本档 **余 P3 × 5**
- **前版更新：R528 销账注记（2026-11-21）**——在岗代理已把本档「manifest 批」三颗 P3（X14/X15/X16）一批施工销账（R528 一批一提交 `74c8d5a`，变异三刀全红全还原；施工档＝wb-found 75 号）；本档 **余 P3 × 9**
- **前前版更新：R527 销账注记（2026-11-21）**——在岗代理已把本档「生命周期与回执小刀批」五颗 P3（X2/X10/X11/X12/X13）一批施工销账（R527 一批一提交 `900903f`，变异五刀全红全还原；施工档＝wb-found 74 号）；本档 **余 P3 × 12**
- 口径：**绝对只读**（在岗代理在飞不受扰）；两壳架构的另一半首度逐行级深审——17 号档做的是两壳对账（参数/默认值/拒单码同构），本档挖扩展壳自己的行级洞；防重复基线＝04/08/14/15/17 号档（基线四项：M2 sys.exec 浅防线缺臂/A-2 .djs 分歧/outside true→full/B-4 头注 24 颗——标「重复」不展开）
- 方法：dispatch.ts 1001 行＋toolsFs/toolsShell/toolsDomain/toolRegistry/sandboxFiles＋extension.ts 生命周期＋package.json manifest 对账＋compilePanel/customEditors/mcpBridge＋test-real 结构；dist 实读核对（@types/vscode CustomDocument 接口）
- **总计 24 条：P2 × 7（X1/X3/X6/X9/X18/X19/X22——R519 后全销），P3 × 17 全销（R527 五：X2/X10/X11/X12/X13；R528 三：X14/X15/X16；R529 四：X4/X5/X7/X8；R530 五：X17/X20/X21/X23/X24）——24 条全销，余 0**

## 总评（扩展壳总体判断）

扩展壳与桌面壳的**纪律密度同源**（四把名册锁、闸序、审批 fail-closed、审计 MAC 链、快照网两壳同构都在场），但本轮 24 条显示它的成熟度差集中在**三圈「执行器之外的半环」**：

①**镜像后修面**——桌面 R21（读面 junction）、R22（Job 收树）、N13（读帽）、base64 强校验、closureSignature 指纹这五件桌面已落的闸，扩展侧同位物**整族缺席**且不在任何两壳分歧名册上（X6/X22/X23/X1/X17——**R515 后 X1/X22 两族已补齐，R519 后 X6（taskkill /T 整树收）亦销，R530 后 X23/X17 双销——本圈清零**）——这是 E1「JS 先修 Rust 没跟」的镜像族：这次是「桌面先修、扩展没跟」，两壳对账尺（72/76 同构）量不到「半边没跟」这一形。

②**生命周期/时序面**——编译泵与 custom editor 的时序承诺（面板开着闸、save/backup 握手、dirty 真值）都没被断言钉住，是 F1/U1「时序前提没被断言钉住」同族在扩展壳的新巢（**R519 后本圈三颗 P2（X9/X18/X19）已全销**）。

③**账与闸的旁路半圈**——approvalWhen 前抛零账（X3）＋审计缓冲关窗丢（X11）＋受限模式两处写面旁路（X20），都在「闸门本体很硬、闸门边缘漏光」的位置（**R519 后 X3 已销、R527 后 X11 亦销，R530 后 X20 亦销——本圈清零**）。

**最脆一环＝X22（读面 junction 逃逸）**：免卡、零卡片、凭据闸可被段名绕过、agent 一发即得工程外任意文本——它与 M1（saveExportFile 种 .git/hooks）拼成「扩展壳版全免卡链」的读半边；其次是 X18/X9（保存链三脸＋画布重开抢焦点），是日常操作流里唯一直接打用户手感的两颗。修法密度都很低（多为一行级：钩子 try/audit、stat 帽、taskkill /T、flushAudit、isDirty 记账、面板在场闸、立即 postMessage），适合按「读面闸一批、生命周期一批」两刀清完。

> **R515 注记**：最脆一环已收口——X22（读面 20 点 refuseLinkRead 挂闸）＋X1（base64 强校验两壳同牙）＋M1（17 号档，同一批）三颗全落，「扩展壳版全免卡链」读写两半齐断；「读面闸一批」半刀已清，「生命周期一批」（X18/X9 等）仍候。
>
> **R519 注记**：「生命周期一批」半刀清完——X18/X19（保存链三脸＋真脏标）＋X9（面板在场闸）＋X3（钩子拒单落账）＋X6（超时整树收尸）五颗一批落（`65f2b3d`，wb-found 66 号）；本档 P2 至此清零，24 条只剩 P3 尾巴（排期建议 6 的归批清单）。

**阳性备案**：patchCell per-rel 链＋editGraph/undoEdit 全局手术链把 MCP 并发互踩收干净（toolsDomain.ts:984-1013/1110-1115）；snapshots.ts 凭据豁免/二进制探针/降级判据两壳同构；test-real 四档结构无新病；S2 的 publishProblems 半边已被 badTypePaths 嵌套递归闸（shared/apiProbe.ts:54-67）关死。

## dispatch.ts

**X1【P2·两壳分歧＋静默数据损坏】saveExportFile 的 base64 解码容错过宽：坏 base64 静默截断照写**

> ✅ **R515 销账**（提交 `5bfb0a7`）：扩展 dispatch.ts 换强校验解码——非法字节/缺键两拒且零落盘（BAD_ARGS 点名 base64）；空串合法＝显式交 `""` 写 0 字节（桌面同款）。证人＝vitest M1/X1 案（坏载荷四形两脸拒/缺键拒/零落盘/junction/对照过）＋变异刀摘校验当场红。

- 证据：dispatch.ts:357 `Uint8Array.from(Buffer.from(String(args.base64||''),'base64'))`——Node base64 解码**跳过一切非法字符**，解出多少写多少，回包照报成功。桌面对位 protocol.rs:7270-7271 强校验解码拒非法字节（BAD_ARGS）——同一发两壳两种下落，且 17 号档四处分歧名册没这格。
- 触发：agent（mcp 免卡）打 base64 被截断/混入换行的串→写出**半截档**还回 ok；换桌面同枪当场 BAD_ARGS。参照：传输层编码校验必须两壳同牙。

**X2【P3·静默不可见落盘】importLegacyData 把数字尾段当扩展名**——dispatch.ts:500 `/\.[A-Za-z0-9]+$/`：`adder.2` 命中「已有扩展名」判→原样落盘不带 .v→编译域静默少一员，迁移回包照报成功。

> ✅ **R527 销账**（提交 `900903f`）：正则收紧 `/\.[A-Za-z][A-Za-z0-9]*$/`（扩展名首字符须字母）——`adder.2` 补成 `adder.2.v` 落盘；`top.v`/`a.b2` 照旧原样。证人＝新册 r527lifecycleBatch X2 行为案（三形一批：数字尾段补 .v／真扩展名不动／字母起扩展名不动）＋变异 M1 复辟旧正则当场红。残余注记：桌面 `import_legacy_at` 同位用更宽的 `base.contains('.')`（protocol.rs:2439）——`adder.2` 两壳同病，桌面半边不在本档射程（20 号档＝扩展壳深审），候两壳对账批。

## toolRegistry.ts

**X3【P2·审计账洞】approvalWhen 钩子抛错＝整枪零账零 verdict（§9.5「每次调用必进账，含被拒」的唯一破口）**

> ✅ **R519 销账**（提交 `65f2b3d`）：:292 钩子调用进 try/catch——ToolError→verdictFor 落账＋非 ToolError→error 落账，落账后**照抛**（拒单脸不变）。证人＝extensionHost X3 案（agent 打 fs.rename 空串：BAD_ARGS 照拒＋账行 verdict=error＋note 带 `[API_BAD_ARGS]`「approvalWhen 钩子拒单透传」＋traceId）；变异 M1 摘审计当场红（账册整颗不在场）。

- 证据：toolRegistry.ts:292 `approvalWhen?.(context, args)` 在一切 try 之外（第一个 try 在 :327 审批块）；fs.rename/move/delete/duplicate×2/import 的钩子走 argUriScopeOf→argUri（:486 空串抛 BAD_ARGS）＋fs.delete 钩子走 statOrNotFound（toolsFs.ts:27 抛 NOT_FOUND）——ToolError 直接穿出 executeTool，`audit()`（:195-206）一次没跑。
- 对照：同一发空 uri 活到 handler（:430 try 内）→:456 audit('error') 照落账——同形状两样账，只差抛点在钩子还是本体。
- 触发：agent 打 `fs.rename {uri:"", newName:"x"}`→拒单照回，**.vv/audit 当日账上没有这一行**——「agent 试了什么」在账本上不存在，readAudit/selfCheck 的 denials 对账从此缺格。参照：dispatch.ts:227-231「拒单必进账」教义——钩子层需要同款 try/audit 兜底。

## toolsFs.ts

**X4【P3·双份全量 IO】fs.delete 每枪两遍全量快照读**——toolsFs.ts:154（approvalWhen 内 collectDeleteSnapshot 全树读）＋:164（handler 内再来一遍）；isOwnUi 调用方照样双跑（toolRegistry.ts:292 不看豁免）。触发：树右键删 3000 文件目录＝IO/内存双倍。参照：桌面删面预检与落刀共享一次收集。

> ✅ **R529 销账**（提交 `a1d2e4f`）：单槽备忘——snapshots.ts 出口 `DeleteCollect` 形状＋`snapshotBeforeDelete(target, precollected?)`；toolsFs.ts 模块级 `fsDeletePrecheck` 槽（approvalWhen 收完按 `uri.toString()` 存槽，handler 键中即消费即清槽；键不中/无槽/直调＝现收集回退——并发与旁路下落照旧，⛔ 谎报快照）。免弹路径目标全量读 2 遍→1 遍（同一发 executeTool 毫秒级窗口，新鲜度无损）。证人＝r529toolFaceBatch X4 行为案（readFile spy：目标恰读 1 遍＋留版本体真落槽）＋回退臂案＋变异 M1 摘存槽当场红（读 2 遍）。

**X5【P3·注释谎】fs.import 的 exts CSV 容错支被自己的类型闸杀死（永不可达）**——toolsFs.ts:235 容错支 vs 契约 schema `exts:{type:'array'}`（:217）→字符串 exts 当场 BAD_ARGS；注释承诺的容错不存在。参照：R262「注释跟着实现走」。

> ✅ **R529 销账**（同批）：死支摘除——handler 改 `Array.isArray(a.exts) ? a.exts.map(String) : undefined`，注释改说实话（非数组形在进 handler 前已被 badTypePaths 类型闸拒成 BAD_ARGS）；⛔ 放宽 schema（契约翻动＝两壳分歧面）。证人＝r529toolFaceBatch X5 源码钉（CSV 支灭绝＋「或 csv 串」注释灭绝＋正形在场）＋变异 M2 复辟当场红。

## toolsShell.ts

**X6【P2·进程管理两壳差距】sys.exec/sys.runTests 超时只杀 cmd.exe 直接过，子进程树全部孤儿**——toolsShell.ts:104-110/186-192 `execFileP('cmd.exe',['/C',command],{timeout})`：Node Windows 只 TerminateProcess 直接过，`cmd /C` 起的孙进程无人收；sys.reloadHost 与窗口关闭同样不收在飞子进程。对照桌面：sys.exec 行明载「Job 整树收（R22）✓」。触发：`sys.exec "start /b myserver.exe"`→120s 超时回 timedOut，myserver.exe 永驻后台握端口/文件锁；反复几枪＝进程泄漏零脸。修法：`taskkill /T /F` 或 Job 对位。

> ✅ **R519 销账**（同批）：新 `execFileTreeP`（自管 timer＋`killTree`＝`taskkill /PID <pid> /T /F`，posix 退 process.kill；taskkill 失败→child.kill＋1s force 拒，settled 守卫防双 settle；超时拒形 `{killed:true, code?, stdout, stderr}` 保留部分输出）——sys.exec／sys.runTests 两调用点换用，probeRollback（git）不动。证人＝新册 processTreeKill.test.ts（真进程：成功/普通错/整树三臂，整树臂以 tasklist 查 PING.EXE 孤儿实证）；变异 M2 摘 `/T` 当场红在孤儿臂、对照臂照绿。残余注记：`start /b` 秒回脱管（父已退出）不在本刀射程；X8（maxBuffer 谎报）仍在册（P3）。

**X7【P3·错误脸归责反向】实参形状拒用裸 Error 抛→折成 HANDLER_ERROR＋「不是你的实参问题」**——toolsShell.ts:96/163/170/174 全裸抛；toolRegistry.ts:463-466 hint 明说「这颗工具内部炸了（不是你的实参问题）」；sys.exec schema 连 required:['command'] 都没有。触发：agent 打 `sys.exec {}`→收 HANDLER_ERROR，agent 顺着 hint 去报「人类工具缺陷」。参照：R187/S2 教义——三处换 ToolError。

> ✅ **R529 销账**（提交 `a1d2e4f`）：五处全换 `ToolError`（码按消息前缀：command 空/suite 白名单外/filter 字符集＝BAD_ARGS，filter 碰 .vv/无测试面＝BAD_REQUEST；消息原样——既有行为格的 /API_BAD_ARGS|API_BAD_REQUEST/ 消息钉零破坏；hint 指路各配一句）。⛔ 加 schema required（契约/桌面镜像翻动）。证人＝r529toolFaceBatch X7 源码钉（零裸 `throw new Error(`＋五脸逐张点名）＋变异 M3 复辟当场红。

**X8【P3·退出码谎报】stdout 超 8MB maxBuffer→ENOBUFS 被当普通失败→exitCode:1、timedOut:false**——toolsShell.ts:114-126 catch 支 `e2.code` 字符串判型失败→exitCode:1；partial stdout 照常交回。触发：`type huge.log`（命令 exit 0）→回包说失败，agent 按失败分支重试/改道。参照：capOut 头注「⛔ 悄悄掐尾巴＝#133 同族」。

> ✅ **R529 销账**（同批）：抽共享 `execFailReply(err, t0)`（sys.exec/sys.runTests 两 catch 支共吃——顺带 DRY）：ENOBUFS（code 串形＋killed:true）→`exitCode:null`（没走到退出码那一步——null 也是真话）＋`timedOut:false`（溢出杀⛔ 念成超时）＋`truncated:true`；真超时（killTree 收树）/普通失败形状原样保留。⛔ 加 bufferOverflow 字段（契约 returns 串两壳同文＝镜像纪律；exitCode:null＋timedOut:false＋truncated:true 组合唯一可辨）。证人＝r529toolFaceBatch X8 三形直测（溢出/真超时/普通失败）＋两 catch 支共吃源码钉＋rollbackFacts ④ 失败面钉翻新口径＋变异 M4 摘 overflow 支当场红。

## extension.ts（生命周期/manifest）

**X9【P2·承诺闸未落实现】保存/外部改盘自动重编译缺「面板开着」闸：闭包内文件一存就重开已关画布并抢焦点**
- 证据：compilePanel.ts:3 头注自钉「**面板开着**且保存的文件在闭包里→重算重推」；实现（:210-225）四闸无面板在场检查；enqueueCompile→runCompilePump:126 ensurePanel→extension.ts:556-567 `createWebviewPanel({preserveFocus:false})`。
- 触发：编译一次→关画布→之后每次 Ctrl+S 闭包内 .v（或 agent fs.writeTextFile 改盘触发 watcher）→画布窗**无邀请重开且抢焦点**——agent 每改一轮源码，用户正在打的字被抢焦点一次。参照：桌面 autoRecompile 四闸里「画布在不在」是第一性前提；扩展壳把「不在」变成「拉回来」。

> ✅ **R519 销账**（同批）：recompileOnSave 补第五闸 `if (!hostState.panelOpen) return;`（hostState＝extension.ts wirePanel/onDidDispose 维护的 panelOpen 唯一主人）——外部改盘路（recompileOnExternalChange→recompileOnSave）自动覆盖；compileAndShow **不挂闸**（用户亲手点的那枪要开面板）。证人＝compilePump ④（面板关：ensure 零叫＋零推单＋外部改盘同闸；开回来照走）＋beforeEach 立旗（①②③ 老判据继续量「面板开着」的世界）；变异 M3 摘闸当场红在「关了还排」。

**X10【P3·未捕获 rejection】编译泵三个 void 调用点无 .catch**——extension.ts:417/514/599 裸 void；ensurePanel 造板失败→unhandledRejection 进扩展宿主零感知。参照：toolsShell.ts:61-63 同族已修先例。

> ✅ **R527 销账**（提交 `900903f`）：三颗 void 逐颗补 `.catch`（watcher 改盘臂／保存臂／画布 ready 补推臂）——失败经 toolErrText 拼因上脸（重编译两臂共用 `自动重编译失败：{err}`、补推臂 `补推挂起的编译单失败：{err}`）。证人＝r527lifecycleBatch X10 源码钉（三臂 .catch＋共用键两现＋toolErrText 三臂在场）＋变异 M2 摘 watcher 臂 catch 当场红。

**X11【P3·审计丢失窗】deactivate 空体：内存审计缓冲（30 行/5s）不 flush，关窗即丢**——✅ **已修（R524±，2026-11-22 行级验证）**：deactivate(): Thenable<number> { return flushAudit().catch(() => 0); }——extension.ts:550 空体；apiAudit 头注「内存缓冲＋批量整写」；C7 预落账只兜 sys.exec/sys.reloadHost 两颗。触发：agent 打一发 fs.writeTextFile→5s 内关窗→**那次写盘没有账**（审计纪律最在乎的「写了没留证」）。修法：deactivate 补一发 flushAudit（一行）。

> ✅ **R527 销账**（提交 `900903f`）：deactivate 不再空体——返回 `flushAudit().catch(() => 0)` 的 thenable（宿主会等＝写入窗口争取到），30 行/5s 阈值内的缓冲行关窗前催落盘。证人＝r527lifecycleBatch X11 行为案（auditToolCall 一行进缓冲→盘上无档→deactivate 返回 1→trace-*.jsonl 里落的就是那颗 res.ping）＋变异 M3 复辟空体当场红。

**X12【P3·零反馈】树拖拽移动失败被静默吞：三颗全失败＝一次消息都没有**——extension.ts:148-153 catch 不计数不告示、:154 只有 moved||skipped 才弹；OS 拖 3 文件全失败＝屏幕零反应文件没动。参照：同文件 doImport（:133-134）对零写入有专句。

> ✅ **R527 销账**（提交 `900903f`）：catch 改计数留因（`failed++`＋`lastErr = toolErrText(e)`）——部分败尾注 `；{count} 项移动失败：{err}`、全败警示专句 `没有移动任何项：{count} 项移动全失败：{err}`（参照 doImport 零写入专句）。证人＝r527lifecycleBatch X12 源码钉（计数留因／尾注／全败专句三臂）＋变异 M4 复辟静默吞当场红。

**X13【P3·manifest 缺登】verilogViz.auditFlush 代码注册而 contributes.commands 没有→命令面板永远找不到**——extension.ts:333 注册；package.json commands 全表无此条；sys.selfCheck findings 提示「催一下 auditFlush」→用户照提示搜→查无此命令。

> ✅ **R527 销账**（提交 `900903f`）：manifest commands 补 `verilogViz.auditFlush`（category "Verilog Visualizer"＝面板聚得住）＋nls 双语三向（en "Flush Pending Audit Entries"／zh-cn "催落待写审计账"）——selfCheck 提示的用户照提示搜得到。证人＝r527lifecycleBatch X13 三向案（manifest／nls×2／注册面另一半）＋i18n.test.ts 三向闸照绿＋变异 M5 摘 manifest 条当场红。

**X14【P3·激活面过宽】activationEvents=onStartupFinished：任意工作区启动即全量 activate＋起 MCP 命名管道**——package.json:39-41＋extension.ts:449-459 判据只有 workspaceFolders 非空＋surfacesGlobal.mcp，不判工程里有没有 Verilog。触发：随手开文本工程→扩展激活七棵树＋`\\.\pipe\vv-mcp-<hash>` 开听。参照：VS Code 惯例 workspaceContains 收窄。

> ✅ **R528 销账**（提交 `74c8d5a`）：activationEvents 收窄 `workspaceContains` 四条（.v/.sv/.vh/.djs——与扩展自己的域判断同口径）——非 Verilog 工作区不再全量激活、不再开 MCP 管道；命令/视图/自定义编辑器的激活事件由宿主按 contributes 自动生成（engines ^1.100 ≥ 1.74），Verilog 工作区照常启动即激活、非 Verilog 工作区点活动栏图标/命令面板仍可达。证人＝r528manifestBatch X14 案（onStartupFinished 灭绝＋四条各在场）＋extensionHost 旧钉翻新口径＋变异 M1 复辟当场红（r528＋extensionHost 双红）。

**X15【P3·死设置】verilogViz.agent.backend 在扩展 manifest 还在但 R344 已摘掉本壳唯一消费者→改了永远没反应**——package.json:948-964 对照 extension.ts:43-45/509-511；同键桌面壳有效→「同一设置两壳一个真一个假」。修法：manifest 同步摘键或 description 注「仅桌面版生效」。

> ✅ **R528 销账**（同批）：走档给的第二条路——description 注「仅桌面版生效」双语各一（en "only takes effect in the desktop app"／zh「这颗键仅桌面版生效」）；⛔ 摘键——桌面壳读同一份工程设置，manifest 声明给 VS Code 侧留 enum 校验（R344 的零消费登记是有意保留，tauriMirror「名单三处同文」那颗钉不动）。证人＝r528manifestBatch X15 案（声明保留＋双语注记各钉）＋变异 M2 摘中文注记当场红。

**X16【P3·键位劫持】ctrl+f5 绑 compileAndShow 覆盖 VS Code 内建「运行而不调试」**——package.json:817-822 when 命中时扩展赢；用户在 .v 工程按 Ctrl+F5 想跑调试→弹画布面板。参照：扩展惯例不夺核心缺省键——至少键位冲突账登记。

> ✅ **R528 销账**（同批）：改绑 `ctrl+alt+f5`（宿主无缺省绑定）——不再夺核心缺省键；命令与 when（限定 .v/.sv/.vh 焦点）原样随行，可发现性保留（改绑不是摘绑）。键位冲突账随刀清零：改绑后无冲突在册。证人＝r528manifestBatch X16 案（改绑＋全键位册无 ctrl+f5）＋extensionHost 键位钉翻新口径＋变异 M3 复辟当场红（双红）。

**X17（extension/src/compilePanel.ts）【P3·两壳差距】扩展壳重编译无指纹闸：同一闭包重复保存＝每次全价闭包＋全单重推**——recompileOnSave（:210-225）四闸无「与上一张比对」；桌面 closureSignature 是 19 号档明载阳性件。触发：2400 器件工程连按 Ctrl+S 三次＝三次全价闭包＋画布闪三遍。修法：指纹半搬到扩展泵（低风险）。

> ✅ **R530 销账**（提交 `7cf66de`）：closureSignature 整颗搬 `shared/compileClosure.ts`（两壳共主；R473「bindingErrors/anchors 必须进指纹」注随迁）——桌面 autoRecompile 改 import＋原路 re-export（既有 import 面零动）；扩展泵 runCompilePump 挂闸「同面板＋同指纹＝零重推」（lastJob 照更、done 照结）；flushPendingCompile/resetCompilePanelForRootSwitch 前置清指纹＋面板（ready 握手＝空画布同指纹必重推；换根新根首单必推）。只省重推不省重算（判「有没有变」唯一诚实办法＝把闭包再算一遍，桌面同法）。compilePump ①③/extensionHost 保存案按新口径翻新（未改内容的保存＝零重推）。证人＝r530shellTailBatch X17 五案（零重推/换面板/flush/reset/源码钉）＋变异 M1 摘闸当场红。

## customEditors.ts（webview 面板面）

**X18【P2·保存竞态三脸】300ms debounce edit 无 save/backup/close 握手：Ctrl+S 存旧文、热退出备旧文、窗内关页静默丢最后一批笔划**
- 证据：宿主 customEditors.ts:247-264 save/backup 都写 `document.content`（最后**收到**的那批）；webview DocApp.tsx:130-138「commit→300ms debounce→edit 推送」且卸载 clearTimeout 丢弃未发的 edit；宿主无「保存前请 webview 冲账」消息（onDidReceiveMessage 只认 ready/edit/completeBindings/res/req）。
- 触发：①画一笔 300ms 内 Ctrl+S→盘上少最后一批、脏标 300ms 后又亮；②热退出 backup 同取旧文；③画完立刻关页→dirty=false→VS Code 不弹确认→最后一批笔划**无提示永久丢**。
- 参照：官方 custom-editor-sample 的编辑是**立即** postMessage（防的就是这族）；debounce 想留就得配 save/backup 前 flush 请求。

> ✅ **R519 销账**（同批）：debounce 整颗摘除——handleCommit 改 commit 即推（微软 custom-editor-sample 正典），删 debounceRef/beforeRestore 掐发钩/卸载 cleanup；粒度本就是撤销栈变更级（⛔ mousemove 级）。四处注释随刀（DocApp 线协议头注/handleCommit 注/SandboxCanvas 两处/customEditors 头注）。证人＝新册 docSaveChain X18 源码钉（handleCommit 立即形＋debounceRef 不复辟＋setTimeout 不回潮）＋snapshotConsumer ⑤ 随刀重钉（useSnapshots 的 beforeRestore 顺序纪律保留——钩子恒先于发枪；DocApp 臂改钉「不再交 beforeRestore」）；变异 M4 debounce 回潮当场红。残余注记：r154 cjs 活闸 [19]-[20] 的 debounce 前提随本刀消亡（X18 后「未推的那发」不存在，该活闸退役归散文批注记）。

**X19【P2·状态谎报】openDocsSnapshot 的 dirty 恒 false：vscode.CustomDocument 接口根本没有 isDirty 属性**
- 证据：customEditors.ts:295 `dirty: !!(d as any).isDirty`；@types/vscode `CustomDocument = {uri, dispose()}` 无 isDirty；VvCircuitDocument 本体不记。消费方＝sys.ctxSnapshot（toolsDomain.ts:1883）与 sys.getStatus openDocs 段。
- 触发：画布改了没存→agent 打 ctxSnapshot→`dirty:false`→agent 判「盘上最新」跳过保存或读盘比对→读到旧文。参照：ctxSnapshot 头注「null 也是真话」——恒 false 是永不真话；VvCircuitDocument 在 pushEdit/save 两点自己记即可。

> ✅ **R519 销账**（同批）：VvCircuitDocument 加真属性 `isDirty`——pushEdit 过同串早退后置位、save/saveAs 写盘成功后清零、revert 后清零、**backup ⛔ 清**（热退出备份≠保存）；openDocsSnapshot 改 `dirty: d.isDirty`（去 `as any` 强转）。证人＝docSaveChain X19 全链行为案（打开净→pushEdit 脏→save 清→backup 仍脏→saveAs 清→revert 清→snapshot 全程说真话→dispose 出册）；变异 M5 摘置位当场红在「pushEdit 后＝脏」。残余注记：undo/redo 不动脏标（快照栈另有账，下一手活是真值）。

**X20【P3·受限模式旁路】打开 .djs 画布即写表（ensureDirsMeta）与 OS 拖入写盘（writeDropped）都不过 Workspace Trust 闸**——customEditors.ts:312 ensureDirsMeta 无条件跑→sandboxFiles.ts:269-275 writeMeta 直写 .verilogviz.json；extension.ts:160-173 writeDropped 直写。对照同族：normalizeBindingsDisk 在 :486 显式 `if (isTrusted)` 且注释写明理由——同一条判词没罩这两处。触发：受限模式下打开敌工程 .djs→扩展在工程里新建表＋快照目录；设防姿态两处自破格。

> ✅ **R530 销账**（同批）：双闸形——ensureDirMeta 加**静默**闸 `if (!vscode.workspace.isTrusted) return null;`（自动路径＝打开文档/RPC 导入臂，与 normalizeBindingsDisk 同款静默跳过，⛔ 每次开档弹噪音）；writeDropped 顶部**有声**闸 `workspaceWriteTrusted(t('拖入导入'))`（用户亲手发起的直调写面＝该族先例；i18n.en 补英文项）。证人＝r530shellTailBatch X20 两案（受限直调 null＋零写盘＋信任恢复照建／源码钉）＋变异 M2 摘闸当场红。

## mcpBridge.ts

**X21【P3·注释谎＋并发无闸】「逐枪串行回包」注释与 void 并发派发实现不符；同靶写面并发无闸＋无连接数帽**——✅ **部分已修（行级验证，2026-11-21 R524±批）**：并发连接帽落地（MAX_LIVE_CONNS=32 桌面同数＋到帽 destroy＋stderr 如实——mcpBridge.ts:200-233 注引用 X21）；注释谎半（串行回包句）与写面补链半仍开放——mcpBridge.ts:162-163/228-229 注释 vs :175 `void handleMcpLine(...).then(write)` 每枪独立并发（慢审批 540s 不挡快枪、回包可乱序）；append/patchCell 有 per-rel 链而 fs.writeTextFile 无链＝同连接两枪写同档并发 last-wins；liveConns 无帽（桌面 MAX_LIVE_CONNS=32 在册）。修法：注释改实话＋写面补链或串行＋连接数帽。

> ✅ **R530 销账**（同批）：三面——①两处注释改实话（逐枪**并发**派发、慢审批 ⛔ 挡快枪、回包不保序、配对靠 id ⛔ 行序——吞吐不被一颗慢卡绑架是特性）；②`MAX_LIVE_CONNS = 32`（桌面 R456 同数）＋createServer 回调首行到帽 `sock.destroy()`＋stderr 记；③toolsFs writeSourceText 包 per-rel `writeChains`（appendChains 同形：prev.catch 接棒、finally 链尾才摘——同档两枪写各自完整零丢失；dispatch.ts 桌面桥写臂同受益）。残余注记：append 与 write 各持各的链（本批只补 write，⛔ 顺手并链改 append 既有行为面）——同档混发仍可能互踩，两壳对账批候选。证人＝r530shellTailBatch X21 两案（并发双写完整落笔／源码钉）＋变异 M3 摘接棒当场红。

## toolsDomain.ts

**X22【P2·读面 junction 逃逸整族缺席（桌面 R21 的扩展半边没跟）】**

> ✅ **R515 销账**（同批）：新包装 `refuseLinkRead(root, rel, toolId)`（toolsDomain.ts:552-558——joinPath 形与各读点 readFile 完全一致；内存桩宿主 realOf 失败自动放行＝既有测试零破坏）挂读面 20 点：readBindingTables/explain×2/parseFile/graph 十颗/user.runTool/doctor×2/readProjectFile/compile.closure。证人＝新册 linkReadEscape.test.ts（单元钉＋真 junction 判据＋20 颗读点接线钉）＋extensionHost X22 端到端案（真根真 junction：res.readProjectFile 拒＋根内对照照读）；变异两刀（readProjectFile 摘→红/X22 包装摘→红）全还原净。

- 证据：扩展壳 detectLinkEscape 全仓只有 toolsFs.ts:461 一处（写面）。读面全部裸读：res.readProjectFile（:1705-1732，有凭据段闸＋2MB 帽**无链接闸**）、res.parseFile（:591）、graph 九颗（:665-967）、res.readBindingTables（:436）、bindings.explain（:461/517/525）、user.runTool graphPath（:1284）、project.doctor（:1551/1585）。桌面对位四枪有 R21 闸。凭据闸是**段名**判——链接路径的段名是干净的，拦不住。
- 触发：工程内预置 junction `cfg`→`C:\Users\x\.ssh`：agent 打 `res.readProjectFile {path:"cfg/id_rsa"}`→**工程外私钥正文整段进回包**，零审批零卡片（免卡读工具）；parseFile/graph.read 同通。附带 compile.closure 的 readText 链同面（S1 词法半边已报；junction 半边并入本条射程）。
- 参照：15 号档 R21 桌面落刀时只挂桌面四枪——「同一把刀的扩展半边」未登记未落，17 号档「四处真实分歧」漏数的第五处。

**X23【P3·读面无帽】res.parseFile/graph 九颗/runTool graphPath 读档零字节帽（桌面 N13 帽的对位缺席）**——读点全部 readFile 后直接 decode 无 stat；res.readProjectFile 有帽（:1726）但 parseFile 只有回包 256KB 帽管回包不管读入。触发：agent 打 `res.parseFile {path:"巨型.v"}`→整档进内存＋正则全扫，扩展宿主事件循环卡死数秒到 OOM。修法：SOURCE_READ_CAP_BYTES 主人在隔壁（verilogDomain）——逐点补 stat 一行级。

> ✅ **R530 销账**（同批）：新判官 `assertReadCap(root, rel)`（stat 过帽即拒 ToolError TOO_LARGE——桌面 N13 同句式 `文件过大（{}B > 2MB）：⛔ 整读`；stat 失败吞＝交原 NOT_FOUND 支；挂 refuseLinkRead 之后、readFile 之前＝链接闸先咬）挂 **13 读点**：res.parseFile＋graph 十颗（read/cone/loops/paths/drc/hierarchy/impact×2/timingShape/cdc/expr——原档「九颗」系漏计 expr）＋user.runTool graphPath。帽下常态照走（⛔ 误杀）。project.doctor 批读（:1581）不进本批（残余注记）。证人＝r530shellTailBatch X23 四案（超帽 .v/.djs TOO_LARGE＋readFile spy 证零读入＋帽下常态＋13 点计数钉）＋变异 M4 摘 graph.read 闸当场红（行为＋计数双红）。

**X24【P3·卡面与行为不符】sim.* 六颗描述「缺省＝两画布广播——都开着就都执行」，实现只推单一活画布**——toolsDomain.ts:1471-1513 描述 vs :289 pushToActiveCanvas＋activeCanvas.ts:8-21 `current` 单槽（最后注册的 webview），无广播无分靶。触发：编译画布＋.djs 画布同开→agent 打 sim.toggle→只有后开的那颗翻转。参照：activeCanvas 头注「打进正在看的那颗」也同病（无焦点跟踪）。修法：真广播或卡面改单靶诚实句。

> ✅ **R530 销账**（同批）：走真广播（桌面 emit 本就是全 webview 广播——扩展是落后方，⛔ 改描述迁就落后）：activeCanvas 从单颗 current 升级**注册表** `Map<webview, kind>`＋新 `pushToAllCanvases`（全部注册画布各投一份，Promise.all 聚合任一成＝true；宿主零过滤——前端 CanvasApp/SandboxCanvas 按 args.canvas 自滤两壳同形）；`current`（最近注册那颗）保留——标题栏命令（仿真控制/导出）单发照旧（那族语义是「正在看的那颗」，广播会把命令发给后台画布）；头注补诚实句「无焦点跟踪」。回执单发即销账＝双画布双回执先到者赢（桌面同）。证人＝r530shellTailBatch X24 两案（双注册各收/单发只打最近/全清 false／源码钉）＋变异 M5 复辟单发当场红。

## 阳性备案

- **并发互踩收干净**：patchCell per-rel 链（toolsDomain.ts:984-1013）＋editGraph/undoEdit 全局手术链（:1110-1115）链尾摘除判据正确。
- **快照网两壳同构**：snapshots.ts 凭据豁免/二进制探针/降级判据。
- **test-real 结构**：四档真宿主通道＋CALLER_UI/CALLER_AGENT 豁免分流与 04 号档对账一致。
- **S2 半边关死**：publishProblems 的嵌套递归闸（shared/apiProbe.ts:54-67）。

## 修复排期建议

1. ✅（R515 已修）**X22（P2·读面 junction 整族）**：读面全点挂 detectLinkEscape——扩展壳版全免卡链的读半边（与 M1 对位）
2. ~~**X18/X19（P2·保存链三脸）**：edit 立即 postMessage（或 save/backup 前 flush 握手）＋isDirty 记账——日常操作流唯一直接打用户手感的两颗~~ ✅ 销（R519·`65f2b3d`）
3. ~~**X9（P2·面板在场闸）**：recompileOnSave 四闸补第五闸（面板开着）——抢焦点根治~~ ✅ 销（R519·`65f2b3d`）
4. ✅（R515 已修 X1 半）~~**X1/X6（P2·传输/进程）**：base64 强校验两壳同牙（X1 已销）＋taskkill /T 对位（X6 仍候）~~ ✅ X6 销（R519·`65f2b3d`·execFileTreeP 整树收）
5. ~~**X3/X11（P2/P3·账）**：approvalWhen try/audit 兜底~~ ✅ X3 销（R519·`65f2b3d`）＋✅ X11 销（R527·`900903f`·deactivate 返回 flushAudit thenable）
6. ~~**P3 归批**：X17/X20/X21/X23/X24~~ ✅ 全销（R530·`7cf66de`）——（~~X10/X12/X13~~ ✅ 销·R527·`900903f`；~~X14/X15/X16~~ ✅ 销·R528·`74c8d5a`；~~X4/X5/X7/X8~~ ✅ 销·R529·`a1d2e4f`）；**本档 24 条全销闭卷**
