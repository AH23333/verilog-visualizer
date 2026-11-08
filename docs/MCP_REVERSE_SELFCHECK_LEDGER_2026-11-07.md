# 反向自证有效性扫查台账（2026-11-07）

> 由来：1319 颗 it 块的假绿扫描 0 真阳性后，调度线下令**换尺**——不查「有没有断言」，查「断言的东西是不是真能红」。
> 方法：挑 20 颗最关键判据（双壳契约、审批事实、工具名册、路径闸、夹具、接线六族），每颗做一次**故意破坏**（删键/翻值/摘臂/塞野词），跑对应尺，走「注入 → 必红 → 复原 → 复绿」全环。
> 纪律：注入后当场读文件验落再跑尺（两次锚没落的假警报都是流程坑：CRLF 行尾吃掉跨行锚、`node -e` 引号被 PowerShell 吃）。

## 一、20 颗判据台账（全数真红）

| # | 判据（族） | sabotage | 咬住的尺 | 结果 |
|---|---|---|---|---|
| 1 | 审批名册等式（契约要点头⇔有事实形） | 删 APPROVAL_FACT_TOOLS 一颗 | approvalFactsPair ③ | 红→复原绿 ✓ |
| 2 | argTypes 册⇔RPC_SCHEMAS 真身 | 删 argTypes.writeTextFile | argTypesRoster ①② | ✓ |
| 3 | i18n 孤儿闸（扩展侧） | en 表塞野键 | i18n 扩展侧孤儿闸 | ✓ |
| 4 | mcpArgTypes 册⇔注册表真身 | 删 fs.writeTextFile.overwrite 键 | mcpArgTypes drift 格 | ✓ |
| 5 | 回包面册（MCP 键集） | 删 sys.readAudit mcpKeys[total] | twoShellReplyFaces ② | ✓ |
| 6 | rollback 成对夹具 | 翻 cases[0].dirty→true | rollbackFacts ① | ✓ |
| 7 | required 名册⇔契约 rpc 面 | 删 required.getConfig | rosterCounts ②③ | ✓ |
| 8 | 契约 requiresApproval 旗 | 摘 fs.writeTextFile 的旗 | approvalFactsPair ③ | ✓ |
| 9 | 沙箱禁词表（vm 逃逸闸） | 摘 FORBIDDEN_RE 的 globalThis | userTools A3 逃逸探针 | ✓ |
| 10 | 受力路径接线（审计 noteBits） | 摘 targetNoteOf 调用 | rollbackFacts ③ | ✓ |
| 11 | verdict 成对夹具 | 翻 denied→error | apiVerdicts ① | ✓ |
| 12 | 失败面名册（两壳信封码） | 翻 expectCode BAD_ARGS→SURFACE_DENIED | twoShellFailureFaces ② | ✓ |
| 13 | readAudit 帽/缺省两壳同数 | AUDIT_CAP 200→201 | tauriMirror ①-e | ✓ |
| 14 | schema 词表（overlay 白名单） | pattern 塞 `evil|` | contractSchemas ① | ✓ |
| 15 | 收窄合并夹具（下限语义） | 翻 narrowed→false | apiOverlay | ✓ |
| 16 | 审计脱敏（argsDigest） | 数字分支改记原值 | argsDigest ②⑥⑦（3 格咬） | ✓ |
| 17 | 写面名册夹具 | 翻 ok→false | writeRoster ③ | ✓ |
| 18 | grants 档案夹具 | 翻 active→false | apiGrants ① | ✓ |
| 19 | RPC 回包册（deskData 键） | 摘 languageRaw | twoShellRpcReplyFaces | ✓ |
| 20 | 形状字节钉（UTF-8 口径） | 18B→19B | argsShapePair ② | ✓ |

## 二、假绿真收获（射程缺口，已修）

**argUriScoped 的 ask 兜底拒臂**（toolRegistry.ts）——整臂摘成恒放行，mcpBridge 44 格**全绿**。
根因：主路 approvalWhen 弹窗遮蔽兜底；extensionHost 只钉接线颗数（`argUriScoped(` ×9）不打行为；
isOwnUi 豁免审批弹窗后，handler 内这条臂是工程外路径唯一的门。
修：补 D1③ 格（CALLER_UI 直调工程外⇒ask 档 BAD_ARGS，auto 档对照放行）——`0c18888`。摘臂⇒恰该格红。

## 三、流程教训（扫查方法论自身的账）

1. **注入必先验落**：sabotage 脚本「先备份后查键」时，查键失败 exit 1 但 `;` 链照跑后续＝一次无效绿（④ 第一次）。
   规矩落成：注入后当场 `node -e` 读文件打印确认，再跑尺。
2. **CRLF 行尾**：跨行锚（`\n`）在 Windows 工作区必中坑——锚一律单行。
3. **PowerShell 吃引号**：`node -e` 内联 JSON 必踩——脚本一律写 `%TEMP%/*.cjs` 再跑。
4. **restore 的 .bak 未建**：sabotage 没落时 restore 炸 ENOENT＝读数噪音——脚本加 `existsSync(BAK)` 守卫。
5. **TO ⛔ 带行注释**（vv-toggle40 首版）：替换串里的 `//` 把同行后半（`? 'attention' : 'ready',`）整段吃掉＝语法炸、
   整文件没跑。TO 一律纯替换串，标注放脚本头注。
6. **锚必须唯一**（vv-toggle42 首版）：短锚多处命中时 `String.replace` 只打**第一处**——摘 denials 行 traceId
   误中 describeTool 的 recent 同款行，目标尺（selfCheck 格）照绿＝无效自证被抓现行。注入前强制 `occurrences===1`；
   同款行存在时锚加长到含分叉段（如 `ref: l.ref` 只长在 selfCheck）。
7. **钉先咬作者**（E20③ 现形）：新写的 `await vscode.workspace.fs.stat(...).catch(() => null)` 当场 HANDLER_ERROR——
   vscode Thenable 只保 `.then()`（真宿主同形，⛔ 是桩的怪癖）。一律 `try/catch await`（或 `then()` 包）。
   这枚不是扫查出的旧账，是新格上岗第一天咬的新代码＝格的射程证真。

## 四、移交账（需 Rust 线配合，本侧填不了）

1. **HANDLER_ERROR 案**进 `shared/twoShellFailureFaces.json`——desktopKeys 列要 cargo `failure_envelopes_pair_across_the_two_shells` 真量抄回（尺有「待量占位」红闸，⛔ 预填）。
2. **desktopReplyFaces variants 两颗**：`fs.delete` 的 snapshotDegraded 支、`fs.move` 的 outsideProject 支——条件支两壳键集对账（扩展壳单侧已由 mcpBridge E4／extensionHost 3821 罩）。
3. **graphReadFixtures 补 PARSE_ERROR 案**——夹具形状要加「hint 前缀比」（两壳 parse 原文不同文：JS `Unexpected token` ⇔ Rust `expected value at…`），cargo 臂比对算法同步改（⛔ 本侧单改＝cargo 红）。
4. **sys.selfCheck 嵌套层对账**：twoShellReplyFaces 只比顶层键集——`audit` 段共有键（date/exists/total/byVerdict/denials）与 `denials` 行内 7 键（ts/ref/verdict/subject/channel/note/traceId，现读两壳逐字同）无人对账；扩展壳 audit 段多 ready/pending/lost/lastError 四颗＝已声明分歧（缓冲落盘族，桌面无此机制）✓ 在册。**扩展壳侧基准已钉**（mcpBridge E12：顶层 12 键／audit 段 9 键／denials 行 7 键／drift 2 键／caller 3 键，`e4f8ca5`）；桌面翼键集仍要 cargo 真量（借 rpcReplyFaces 的 deskNested 机制或 variants）。
5. **桌面 selfCheck 的 verdict 折法缺 `lost>0` 维**（mcpserver.rs L3919-3920）：丢账>0 仍 ready＝R184「把丢了说成没事」在桌面侧没进 verdict（扩展壳侧含此维 ✓ 方向已对）。桌面补 `|| lost > 0`＋cargo 格。另：`!exists`（桌面）⇔ `!ch.ready`（扩展壳）同维 ✓；扩展壳缓冲族的「日档不在」不进 verdict＝合理差异（还没 flush＝正常），⛔ 对齐。
6. **桌面 describeTool 的 recent 召回窗＝50 ⫦ 扩展壳 200**（mcpserver.rs L3819 `read_audit(root, &Value::Null)` 顺手套了缺省 50，疑非有意——那句注释保的是「日档读法一颗主人」，⛔ 是在选窗）：日档 60 行而目标行全在尾 50 之外时，桌面一颗都召不回、扩展壳召回 5 行＝同一颗账两壳两种「最近」。扩展壳窗 200 召回更全**不动**（行为钉＝mcpBridge E16，`c8d6976`），⛔ 向下对齐；桌面升到 200（`read_audit` 加 limit 实参或带帽调用）＋cargo 格。
7. **桌面 fs.createFolder 的名字消毒缺段级 trim**（protocol.rs `sanitize_single_name` L6418 只整串 trim ⫦ 扩展壳 examples.ts L72 逐段 `.trim()`）：name「 a / b 」⇒扩展壳落 `a/b`、桌面落 `a / b`＝同一实参两壳两棵树（尾空格目录在 Windows 是脏物，Explorer 难删）。扩展壳不动（行为钉＝mcpBridge E17，`96fa9a4`）；桌面在 `sanitize_single_name` 补逐段 trim＋cargo 格（⚠ 那颗主人还喂 fs.createFile／fs.rename——补全族要同批跑三颗的现格）。
8. **fs.import 的 destDir 跳目录闸两壳同缺**（E18 族口径不齐：create 族两壳都有 refuse_excluded_dirs／import 族两壳都没有——destDir='dist' 两壳照导＝幽灵档同族）。⛔ 本侧单改（单改＝再造一条分岔）：双壳同批补（扩展壳 `importFromUris` 臂＋桌面 `fs_import_tool` 臂＋两边格），判据复用 `refuse_excluded_dirs`／`assertNotExcludedDirs` 那两颗主人。
9. **桌面 roles 段（目录层 roles 映射＝R386 三栏族）在扩展壳 rename/move 后失同步**：~~要设计拍板~~ **已裁定（用户原话）**：
   「以 `shared/` 契约为唯一主人，两壳都从契约读，不许各自维护一份」——roles 段的格式与随迁归契约层统一，
   ⛔ 两壳各自维护。执行归 Rust 线（桌面 `roles_follow_rename`＝protocol.rs L6425 那半步按契约主人重接）。

## 五、同批顺带落的修与钉（本扫查直接产物）

真修：审批帽 540s（b552774）／junction 分域（ee72d3a）／会话旗根绑（651508e）／userTools 换工程清场（adbde5f）／
compilePanel 清场（9c45809）／R414 空白闸（cd554c1）／argUri 摘 trim（13df75a）／超时拒单句面同形（246ad4b）／
审计 note 摘 200 截断（63e73dc）／readAudit limit 收编域对齐桌面 as_u64（负数/小数⇒缺省 50，9653c37）／
fs 写族跳目录闸七臂（createFile/createFolder＝e14d54f；rename/move/delete/duplicateFile/duplicateFolder＝aedba7e——
段级判据收口 `shared/projectScan.excludedDirHit`，幽灵档全族收口＝桌面 refuse_excluded_dirs 全臂镜像）／
fs 写族在场与形态判（rename/move/delete/duplicateFile/duplicateFolder 缺源＝NOT_FOUND 如实说、destDir 非目录同码指路建夹、
duplicate 拿错形态＝BAD_REQUEST 指路对家——三族谎报收口，006becf；夹具修五处：缺源当降级支的旧证人全换二进制档）。
对账钉：tauriMirror ①-e3（user.* 帽）／①-e4（sys.exec 护栏＋登记截断单位差）／①-e5（灾难黑名单）／
①-e6（graph.read 三帽）／①-e7（cone/paths/hierarchy 帽）／①-e9（MCP 信封 id 回声＋args 归一，4588736）／
①-e10（跳目录闸臂集两壳同账＝臂数漂移锁，baceec2）。
行为钉（selfCheck 专族）：mcpBridge E7（丢账进 verdict，R184 方向钉）／E8-E11（verdict 七维折法逐维钉：
此前只罩 rejects/notes/lost 三维＋readError 的 findings 半，补未开户/覆盖档读不动/授权档案读不动/契约外注册四维，
每维反向自证单摘恰该格红）／E12（嵌套层形状单侧钉，见移交④）。
行为钉（边界行为族）：E13（id 回声）／E14（describeTool recent 形状；夹具资格＝ref⫦id）／E15（readAudit 行数闸）／
E16（describeTool 召回窗 200，见移交⑥）／E17（createFolder 段级 trim，见移交⑦）／E18（跳目录闸·create 族五臂）／
E19（跳目录闸·写族五臂六拒臂＋正件）／E20（在场与形态下落七臂：缺源＝NOT_FOUND、拿错形态＝BAD_REQUEST 指路对家）。

## 六、对账面全景（55 颗 mcp 面工具，本扫查后各落在哪一层）

> 比到哪一层是分层注记的：声明面（名册⇔契约锁）⇔ 源文本对账（tauriMirror）⇔ 成对夹具（shared/*Fixtures 两壳同吃）
> ⇔ 行为格（真打真回包）⇔ 反向自证（摘实现尺必红）。「深读」＝本扫查逐臂读桌面 Rust 对扩展壳 TS。

| 族 | 颗 | 覆盖 |
|---|---|---|
| sys.* | 7 | **深读全收**：verdict 七维逐维钉（E7-E11）＋嵌套层形状（E12）＋id 回声/args 归一（E13＋①-e9）＋recent 形状/召回窗（E14/E16）＋行数闸收编域真修（E15）；移交④⑤⑥ |
| fs.* | 9 | **深读全收**：跳目录闸七臂真修（E18/E19）＋在场与形态判真修（E20）＋段级 trim（E17）；审批帽/junction/会话旗/R414/argUri trim 五真修（前批）；移交⑦⑧⑨ |
| user.* | 5 | 夹具成对（userToolsFixtures／userToolFacts）＋帽钉 ①-e3＋审批事实成对（approvalFactsPair ③）＋禁词表反向自证（§一-9） |
| graph.* | 9 | shared 单主人（⛔ 镜像可漂点）＋fixtures 成对＋帽钉 ①-e6/e7 |
| res.* | 6 | N2 搜索语义九常量钉＋api_rel 成对夹具（pathFixtures 13 案）＋R235/byteUnits 帽钉 |
| bindings.* | 6 | 扩展壳共享主人（sandboxFiles 同一颗，UI 与 API 同路）＋G1 随迁族格＋bindingsFixtures |
| circuits.* 2／compile.* 5 | 7 | 桌面口径在册（L1005 族）／api_rel 成对夹具＋closure 共享主人＋①-e7 帽钉 |
| host.* 5／sys.exec／project.doctor | 7 | deskLocal 在册（R368 族）＋approvalFactsPair＋①-e4（120s/4096×2＋截断单位差登记）＋三帽钉（64KB/128KB/256KB） |

**核查无差册**（摸过而未立项，防后人重摸）：审批永久允许两壳同写 `.vscode/settings.json` 同键同值＋会话旗两壳都根绑；
args 非对象两壳同归 {}（数组/null/标量）；createFile 模板逐字同（stem/后缀补全/子目录创建两壳同臂）；
sanitize 字符集与 `..` 摘法两壳同；duplicateFile/Folder 工程外不落表（在册窄面）；fs.delete 桌面无 2MB 降级预检（桌面注释在册）；
桌面 getStatus「10 键」注释是文档腐（实 9 键两壳同集）；pendingApprovals 增减平衡；hostState 单布尔两写一读；
cjs takeInbound 空行丢弃 vs shared frameLines 空行留行（BAD_REQUEST 回话）——「空行算不算一枪」两读，影响面＝空行噪音（协议栈⛔ 发空行），登记不裁。

## 七、30 颗判据反向自证大扫（2026-11-07 第二批，调度线 queue-1）

> 方法：从 mcpBridge 65＋tauriMirror 43＋extensionHost 270 三套件挑 30 颗关键判据（闸链/审批/名册/帽/契约旋钮/审计六族），
> 驱动器逐颗「验锚唯一 → 备份 → 注入 → 当场验落 → 跑目标格 → finally 复原」。⛔ 碰 src-tauri（他线在途）。

**结果：23 颗直接真红；7 颗待查——2 颗是我方锚/模式错位（复扫红），5 颗假绿真收获（全数已修）：**

| # | 假绿（判据） | 根因 | 修 |
|---|---|---|---|
| ① | R238 分帧三格 | 只吃 shared 主人；桥 cjs `takeInbound` 手移植**零行为尺**（改坏它三格全绿实锤） | 补 cjs 同夹具臂（`09ae451`） |
| ② | R208 契约旋钮格 | 只钉消费（knob 怎么吃）⛔ 钉记账（timeoutMs 提取臂摘了照绿） | 补记账维断言（`09ae451`） |
| ③ | 读帽 2MB（真缺陷） | res.readProjectFile 与 snapshots 各藏一颗 `2*1024*1024` **字面抄本**，主人一改静默漂 | 两处收口 `SOURCE_READ_CAP_BYTES`（`ed0f703`） |
| ④ | KEEP_SNAPSHOTS 同值钉 | 子串判：`usize = 2` 是 `usize = 20` 的子串⇒TS 帽 20→2 照绿（前缀碰撞族） | 右边界正则 `(?!\d)`（`90abd28`） |
| ⑤ | vvReady 开户缓存 | 「开户须重启」语义**零行为尺**（摘缓存每调重判，三颗开户格全绿） | E21 行为钉（`f6f0e93`） |

错位复扫红（判据无恙，首轮我方锚/模式错）：H25（破坏方向错：帽缩到 1024 时 2MB 夹具照样越帽；换放大 64MB⇒红）／
H26（-t 模式 `结构化产物` 零格中；换 `R190`⇒红）／H23（模式零格中；换 `KEEP_SNAPSHOTS` 钉＝④那格⇒红）。

**23 颗直接真红名册**：ask 三选一／盘符根黑名单／烂行必回话／listTools 按面过滤／镜像逐字节／管道名双源锁／
原文截 300／hint 恒带兜底／RPC 方法集等式／N2 搜索常量／configHash 名册／线词表四值／审批帽 540／user 沙箱帽 5000／
灾难名单结构／graph 三帽／闸③白名单判／收窄只许关／三态读不动／闭包递归拉依赖／结构化产物黑名单／note 不截断／滚动标记上账。

顺带记：`cancelled 命中在途枪`（真进程时序格）全量下抖过一发 -32800 未结算，单跑二连绿＝既有抖动，非本批引入（⛔ 替修）。

## 八、错误路径体验审计（2026-11-07，调度线 queue-2）

**三面结论：码族分得清、原文透出有界、一处同脸已登记。**

- **码族（agent 回包面）**：BAD_ARGS（实参形）／BAD_REQUEST（业务矩）／NOT_FOUND（现场缺席）／TOO_LARGE（目标超帽）／
  NOT_APPROVED（人没点头）／SURFACE_DENIED（面闸）／NOT_GRANTED（档闸）／HANDLER_ERROR（兜底）——
  钉：「三码归位」格（穿越/查无/过大各归各码）＋apiDocCodes 双向闸（每颗码在主人表内、表外新码当场红）＋R187 族
  （调用方错⛔ 让 HANDLER_ERROR 顶缸——E20 真修把 fs 写族三族谎报全收进 NOT_FOUND）。
- **原文透出＝有意且有界**（⛔ 是泄漏）：HANDLER_ERROR 的回包＝笼统句＋内部原文**截 300**＋traceId＋「不是你的实参问题，
  sys.readAudit 查账」——E1 逐件钉住（截断上限/归因句/号在场）；桌面 `errf` 同口径（两壳同一张脸，谁掐断谁红）。
  RPC/UI 线同一颗 ToolError 折法（⛔ 第二套）。
- **EPERM（权限不足）⫦ NOT_FOUND 同脸**（本 queue 点名的「混在一起」的那一处）：stat 层权限错两壳都折「不在盘上」
  （桌面 `Path::exists()` 对一切 IO 错交 false）——**两壳同形**，已登记（E20⑧ 行为钉＋桩补 failStats 钉子）；
  想分脸分脸＝双壳同批的事，⛔ 单边。读侧那对工程档（api.json/grants）⫅ 已分三态（R434：不存在/读不动/默账——那族是好的）。
- **人看的面（UI）**：审批三选一/二值卡（句面走 t() 两档宿主同口径）＋UI 命令路失败 toast（`重命名失败：{reason}`——
  原文上人读面，与 agent 面截断同族）；审计 traceId 一号到底（回包⇔账行⇔`sys.readAudit` 反查链已钉）。

## 九、性能基线（2026-11-07，调度线 queue-3；桩内下界口径，⛔ 当线上数读）

> 尺＝`tests/unit/perfBaseline.test.ts`（**只打数⛔ 断言**——分布随机器漂，断言必成 CI 抖动源；C6 同款纪律）。
> 口径：桩内内存 fs＝**算法侧下界**（零磁盘/IPC/webview）；激活冷 import 含 vitest transform（生产 esbuild bundle 快得多）。

**激活构成**：activate() 本体 0.7-14.7ms（5 发）；模块 import 冷 890ms／温 8-11ms——激活耗时是**模块图装载**主导，activate 逻辑本身廉价。

**工具往返（handleMcpLine 进程内，40 发/颗）**：十颗代表全在 **p50 ≤ 0.66ms、p95 ≤ 1.85ms、max ≤ 3.65ms**。
最重 sys.describeTool（p50 0.66＝读日档＋闸前预演）；compile.closure max 3.65＝首拍解析冷启动；尾巴都是暖机噪声形，无结构性长尾。

**大工程扫描（3000 档/500 目录）**：res.listProject p50 97ms（p95/max 112）／res.searchProject p50 96ms（匹配帽 1000 兜底）
／sys.selfCheck 0.18ms（与树规模无关——审计/契约两读）。走树 ≈33µs/档＝线性，交互域无感。
**无红旗**：分布紧、尾巴是暖机形；扫描帽族（200 颗/深度 9/搜索四帽）在位（N2/①-e 族钉着）。

## 十、死代码普查（2026-11-07，调度线 queue-4）

> 尺：机械普查（extension/src 37 颗 TS × 导出符号 × extension/+tests/ 全树外部引用），候选逐颗人工复核。

**真死码 2 颗（已删）**：
- `sandboxFiles.setPartRole`——togglePartRole 的**合并前双钮旧形**（L245 注释自证「合并成一颗命令」后零调用）；
  语义被 togglePartRole 全包。⚠ 桌面 protocol.rs 两处注释以它为正本点名（`L622/L6932`）——名字 dangling 归 Rust 线一句话跟着换
  （语义没死，死的是这颗双钮变体；注释指 togglePartRole 即活）。
- `toolRegistry.__resetRegistryForTest`——零调用的测试口（测试全走 `vi.resetModules()` 整颗重载模块图，名册天然归零）；
  原位留一行指向（⛔ 留第二颗清场口）。

**过度导出 21 颗（报告⛔ 裁）**：零**外部**引用但文件内在用——类型 16（ApiContract/ToolDef/ScopedUri/GrantsSnapshot/
SearchTruncatedReason…）与函数 5（appendSourceText/searchProjectAt/findEntryHtml/vscodeUserToolsFs/toolsDirOf/USER_TOOL_OUT_CAP）。
过度导出＝API 面宽（⛔ 死码）；收窄导出是模块契约决策，⛔ 大扫除式裁（churn > 收益）。

## 十一、双壳差分台（2026-11-07，调度线：手工行为差 → 机器）——`39e0385`

> 三件套入库：语料 `shared/differentialCorpus.json`（110 案）＋跑手 `tests/unit/differentialRig.test.ts`（六格 119 测）
> ＋扩展翼基线 `shared/differentialBaseline.ext.jsonl`（110 行漂移锁）。
> 比对字段：ok／code／形状键（点路拍平两层）／文案族（十六进制号·路径·数字归一）／副作用写盘（根·home 归一）。

**语料面**：56/56 mcp 面工具逐颗有案（格一硬闸——新工具入库漏案当场红）＋3 颗面闸探针
（compile.auditBindings／fs.copyPath／fs.revealInOS 注册但不在 mcp 面 ⇒ 两壳同 SURFACE_DENIED）＋协议七案
（空名/查无/缺必填/错型/args 数组·null 归一/灾难双案）。正常/边界/错误三类齐。

**首跑即收成（锚修 9 颗，全是台子抓的现行）**：
- fs.writeTextFile／appendTextFile ×6：契约静态 requiresApproval ⇒ 闸序 ②′→④ 先于 handler，六案全该 NOT_APPROVED
  （旧锚猜 ok/BAD_REQUEST＝把闸序想反了——审批先于业务矩）；
- compile.compileAndShow.missing：path 是可选（缺省＝活动编辑器）⇒ ok:true——顺手补上台架缺口：跑手照 extension.ts:194
  注入 compileRunner 记录桩（旧形 HANDLER_ERROR「执行体未注入」是台架没走完 activate，⛔ 当行为）＋registerShellTools 入注册面
  （旧形 sys.exec NOT_REGISTERED＝漏注册，⛔ 当闸）。

**自证（调度线硬验收）三箭齐**：
1. 格四纯函数：改 code/摘键/单翼缺席/写盘差——逐颗点名到案＋字段，豁免颗落合理差 ⛔ 漏进真差；
2. 格五集成：sys.ping 真回包塞 `evilKey` ⇒ 全链（跑台→rowOf→diffWings）必报且**只**报 `sys.ping.normal:keys.evilKey`；
3. 源码级 sabotage（vv-toggle51）：fs.rename handler 回包塞 evilKey ⇒ 格三红，**点名 `fs.rename.normal:keys.evilKey`** ⇒
   复原复绿（注入验落／锚唯一／.bak 纪律照旧）。

**判定不了清单（移交 Rust 线）**：桌面翼全族 110 案——`shared/differentialDesktop.jsonl` 不在场时格六列清单 ⛔ 当红。
喂法：同一语料逐案打桌面 `handle_line`，按 `{id,tool,ok,code,keys,msgFamily,writes}` 行式落盘（keys 点路两层、
写盘根相对），在场即比：真差必零、合理差只许语料 `_豁免` 在册族、msgFamily 软比对（句面合理分岔落判定不了给人看）。

**以后每加一颗工具**：语料补案（格一漏案红）→ 跑一遍 ⇒ 基线漂移点名（有意变更＝VV_DIFF_UPDATE=1 重录＋提交说明）。

## 十二、扩展壳作为 VS Code 扩展的完备性（2026-11-07，调度线 Block-2）——`4bae543`

> 问题：装进真实 VS Code 是「像个正经扩展」还是「能跑而已」。口径：manifest 静态面逐项对账 ⇔ 源码真身。

**结论：正经扩展，静态面全绿；四颗漂移锁上岗（extensionHost「扩展完备性对账」），两处登记不裁。**

| 面 | 账 |
|---|---|
| activationEvents | 只 `onStartupFinished`——**正当**：MCP 桥要活着等 agent（零用户手势也要激活），既有钉罩着；隐式激活（1.74+ onCommand/onView/onLanguage/onCustomEditor）被它全覆盖 |
| commands | 声明 32 ⇔ 注册 33 双向零缺口（声明未注册＝用户点了吃 `command not found`）；唯一注册未声明＝`verilogViz.auditFlush`（调试枪，面板隐身有意——进钉①豁免册） |
| menus/keybindings | 30 颗引用零悬空；`when` 里 view id 全在声明 views 内（恒假 when＝菜单永不出那一族） |
| viewItem contextValue | 菜单要的 9 颗树里全设（`dirItemOf` 参数形＋三元形都在——审计正则差点误报，捞法落成钉③的值位三族） |
| package.nls | 78 键 en/zh-cn 双向零缺零腐（i18n.test 三向闸**早已罩**，本块不重钉） |
| configuration | 18 键全有消费方（host 读 4＋webview SettingsDock 束 14——「声明没人读」初判 14 颗假阳性，全仓扫描还清白）；`editor.fontSize`＝内建段正常读 |
| 引用资产 | icon/grammars×2/schemas×4/媒体全在盘 |
| 输出通道与日志 | `Verilog Visualizer` 通道**惰性单主**（dispatch `out()`——模块加载期建＝桩下炸，文件头教训在注）；Problems 面板由 `diag()` 同形惰性接管；`appendHostLog` 归 user.* 装载日志 |
| 错误呈现 | §八已账：agent 面带码带号、人读面 toast 在机械层（命令层 `.catch` 只吞「已 toast 过」的那颗）、审批 modal、工程外告示条 |
| 生命周期 | 桥 dispose 进 subscriptions（毁连接＋关 server＋unix 摘 sock）；空 `deactivate()`＝成语（subscriptions 自动处置） |

**登记不裁**：① `extensionKind` 未声明（缺省 ui+workspace 双栖——fs/webview 密集，远端 SSH 下默认形可接受）；
② 未用 `LogOutputChannel`（1.74+ 分级日志 API——现行通道靠行内前缀分级，升级是改善⛔ 缺陷）。

**反向自证（vv-toggle52 双发）**：manifest 塞幻影命令 ⇒ 钉① 红点名 `ghostNoSuchCmd`；trees 摘 `'module'` 值 ⇒
钉③ 红点名缺 `'module'`（首版捞法把 === 条件位也捞进＝假绿被抓现行，收成值位三族正则后才真红——**钉自身也过了一遍假绿筛**）。

## 十三、差分台扩面（2026-11-07，调度线第二轮：事件面／错误面／i18n／接日常）——`8f6fabf`＋`cb36c26`

> 调度线口径：回包面之外，**事件序列、错误文案、同译**这三族更易漂也更没人看；差分台不许是「想起来才跑」的东西。

### ① 事件面（vvh 广播族上台）

跑手挂探针 sink 进 dispatch 广播名册，逐案捕 `{vvh,op}`——WingRow 增 `events` 字段硬比对。
首捕即谱系：`bindings.set／host.setDocBindings／compile.completeBindings／fs.rename／fs.delete` 五案全推 `push.bindingsChanged`
（G1 随迁族与绑定写族的活画布信号）；`sys.ping` 等读族零事件（对的）。
源码级自证（vv-toggle54）：摘 fs.rename 的广播 ⇒ 格三红**恰点名 `fs.rename.normal:events` 一颗** ⇒ 复原绿。
射程登记：命令层 `pushToActiveCanvas`（sim/export 族）不走工具路，归 extensionHost 钉；`vvh:'doc'` 族（init/revert/editRefused…）
长在 customEditors 文档通道，不归工具语料——两族都⛔ 在本台面射程（防后人重摸）。

### ② 错误码族与文案族（hintFamily＋格七）

- WingRow 增 `hintFamily`（R305 恒带位的可操作性提示族；基线档硬比对、双壳档软比对落判定不了）。
- **格七 hintTable 主人健康**（新格）：表键 ⊆ ToolError code 联合（现读 19 码）∪ 桌面 IO_ERROR（在册）＋`_default` 必须在场
  ＋句子非空无占位残留——**键打错＝死条目静默落 _default**，此前零闸。
- **假漂移真修**：traceId＝8 位 hex（`randomBytes(4)`）过不了归一表的 12+ hex 规则，数字归一把 `f3c9→f<n>c<n>`、
  `a1b2→a<n>b<n>c<n>`＝每跑一族新句（NOT_APPROVED 族十连假漂移）。修：`traceId=<id>` 先摘再归数字，三连跑零漂移。

### ③ 两壳同译（棘轮上岗，首跑 9 颗真分译）

交集 38 键（同一中文句两壳都翻）。**首跑量到 9 颗既有分译**——「两壳两套话」字面级实锤：

| 键 | 桌面 | 扩展 | 移交建议 |
|---|---|---|---|
| 新建文件／新建文件夹 | New file/folder | Create file/folder | 桌面形（VS Code 菜单成语） |
| 工程 | Project | project | 扩展形（句中小写） |
| 追加到…末尾 | Appending to… | Append to… | 扩展形（祈使句同风） |
| 复制路径 | Copy Path | Copy path | 桌面形（标题位成语） |
| 永久允许 | Allow permanently | Always allow | 扩展形（权限钮成语） |
| 目标在工程外… | …outside the project… | …OUTSIDE the project… | 桌面形（不加 EM 强调） |
| API 工具…已在工程外执行 | ran | was executed | 桌面形（告示条一寸一金） |
| 快照不可用… | deleting this one | deleting this | 桌面形（回指「这颗」） |

**裁定归双壳同批**（单边改＝再造分岔；两表眼下他线在途）——`KNOWN_DIVERGENT` 在册棘轮：
新增分译当场红／**任何一侧再改当场红**（名册⛔ 是随便漂通行证——首版只判「仍分岔」被 vv-toggle53 抓假绿，
收成名册四句⇔现场四句全对才绿）／修好或键没必须往下收（selfClaims 新主人 `i18nDivergentRoster` 现读颗数，两处说法同账）。

### ④ 接进日常（已在门禁里，实测上账）

- **接线核账**：vitest include（`tests/unit/**/*.test.ts`）⇒ `pnpm test` 全量必跑；`app:build` 前置闸＝`pnpm test`；
  CI（.github/workflows/ci.yml）`Unit tests (vitest)`＝`pnpm test`。**差分台零额外接线就在三条日常链上**。
  `run-all.cjs` GATES＝活浏览器闸层（无头纯逻辑台⛔ 进那层，与 qc-gate「无判定⛔ 混」同一条纪律）。
- **实测**：差分台单跑 **3.3s**（124 测：110 案＋语料闸 2＋基线 1＋自证 6＋双壳 1＋格七 3＋同译在 i18n 3）；
  全量 154 文件 1922 测 ≈2min——离「几十秒上增量」的红线远，全量直跑即可。
- **selfClaims 清扫抓自家两行**（差分台 56 面闸句＋同译 9 颗句）——owner 登记收编（contractMcp＋i18nDivergentRoster），
  自家账自家收，没走豁免。
- 全量 9 红核账：apiDocCodes R219／i18n R194／ideShell R409-R415×5／outputWrap B43——**全是他线在途中间态**（⛔ 替修），
  我方四套件（差分台 124／同译 3／完备性 4／selfClaims 4）全绿。

### ⑤ 真机 VS Code（`pnpm test:real`，桩保真度债族）——`a5907ca`

真宿主（D:/vv-studio 源码构建 exe）＋真盘临时工程，13 步全绿。**两发陈年红现形——都是静态对账照不到的缝**：

1. **realSuite 注册面抄漏 `registerShellTools`**（R250 sys.exec 在契约、在 activate，独缺真机单）⇒ 真机 selfCheck
   挂账「契约上账而 handler 未收编」。桩内各套件按自己夹具注册（不差这颗），activate 本体又有——**这颗缝只有真机单照得出**。
   修：补上；并上岗 **extensionHost 完备性⑤**（realSuite ⇔ activate 的 `registerXxxTools` 集对账）——抄漏一族此后桩内就有锁，
   ⛔ 再等真机。
2. **fs.move 自环拒现场过期**（E20 在场与形态判 `006becf` 改闸序：destDir 不在盘先于自环判）⇒ 旧现场没种 `gates/sub`，
   从此先响 `NOT_FOUND 指路建夹`。修：先补 missing-dst 腿（真宿主同码钉），`mkdir` 后才轮到自环 `BAD_REQUEST`——
   这档注释自己当年就写了「⛔ 钉中文措辞」，E20 是把码也改对的那类改法，真机单照账跟上。

真机读数（本机）：13/13 全绿约 1.2s 测试本体（宿主启动另计）；工作区留 `.tmpbuild/real-e2e/` 可翻。

## 十四、序列面＋真机长跑（2026-11-07 调度线第三轮）——`06c5308`＋`155a2ef`＋`2e9037a`

### ① 差分台：单调用 → 写副作用与序列（`06c5308`）

语料新增 4 条操作序列（`seq.file-lifecycle`／`seq.bindings-migration`（G1 随迁账）／`seq.folder-tree`／`seq.meta-rename`）：
同一宿主顺序跑（状态延续是本意），逐步钉回包锚，**终态比整棵树**（路径＋内容归一＋目录集）。
新件：`compareSeqState` 纯函数（缺/多/内容差/目录差五族点名到路径）＋基线 `shared/differentialBaseline.seq.json`＋
桌面翼 `differentialDesktop.seq.json` 对账位（不在场＝判定不了列清单）。
语料闸两条：**审批族⛔ 进序列**（桩里无人点头串不起来）；每条 ≥3 步。
自证三箭：纯函数／集成摘文件点名路径／**源码级 vv-toggle55**（fs.delete 摘真删 ⇒ 格八红，恰点名
`seq.file-lifecycle:多 <root>/life2 (2).v` 与 `seq.bindings-migration:多 <root>/demo/counter.djs` 各一颗该删未删 ⇒ 复原绿）。

**序列面上岗第一天抓的三发（两发是我方的，一发是桩的）**：
1. **桩保真度债（真修）**：stub `createDirectory` 不造父——`tb/units` 造完 `tb` 在桩里"不在盘"⇒任何 stat 父目录的链
   （fs.move destDir 在盘判那族）桩上必假 NOT_FOUND。补 `markParents`（对齐真宿主 mkdir -p；writeFile 那条早就有，
   两颗不对称正是债）。全量回归零伤（他线在途红与既有抖动照旧，无新伤）。
2. **normWrite 丢斜杠**（我方的）：`<root>x.v`⇒`<root>/x.v`，两基线同批重录。
3. **快照账时钟面**（设计内真修）：`.vv/snapshots/index.jsonl` 的 `"at":epoch` 每跑必新——内容归一摘 13 位 epoch 与
   `"at":N` 成 `<ms>`（mtime 关系本身归 真机/桌面两翼，桩内无时钟面，语料 `_序列说明` 登记⛔ 当桩内已罩）。

### ② 同译棘轮往下收一格（`155a2ef`）

前端线 `657560b` 收编 3 颗归扩展形（工程/追加/永久允许，9→6）——我侧照约收名册：注释锚改「收编 3 颗后现读 6」、
claims 9→6、「首跑量到 9 颗」转**豁免**（历史首跑读数＝证据，与 §十三-③ 互文，⛔ 随名册降改字）。
剩 6 颗归桌面形（等扩展线同批；名册读数与现场四句逐颗在位）。

### ③ 真机长跑稳定性（`pnpm test:soak`，`2e9037a`）

新 harness：soakSuite（真宿主内逐窗采样 RSS/heap/句柄/资源/定时器＋逐窗 p50/max）＋ soak-launch（曲线逐窗打印＋句柄帽 +50 即红）。
**三发读数**（全绿零失败枪）：

| 发 | 枪数 | 句柄 | 定时器 | p50 | RSS 形 |
|---|---|---|---|---|---|
| 混合 3000 | 9s | 3→4 恒住 | 0 | 4→2ms | +33MB（暖机跳后 +1.5MB/千枪） |
| 混合 20000 | 52s | 恒 4 | 0 | 2ms 平 | +61MB（heapUsed 锯齿活着、heapTotal 91.6→150.1 跟爬） |
| sys.ping 单枪 12000 | 18s | 恒 4 | 0 | 1ms 平 | +40MB（同速率 ⇒ 与工具载荷无关） |

**结论**：句柄／定时器／事件监听**零泄漏签名**（首窗 +1 恒住＝一颗长活，此后 19k 枪零增长）；延迟零退化（max≤65ms 全冷启动族）。
**诚实账**：RSS/heapTotal 缓爬 0.4-1MB/千枪且 heapUsed 地板跟爬（73→95MB/20k）——`sys.ping` 裸枪同速率 ⇒ 归**执行器帧**
（每枪现读契约/审批折/审计闸那串小对象）的滞留或 V8 碎片，两者此仪器分不开。**移交项**：heap snapshot 对比探针
（`--expose-gc`＋v8.getHeapSnapshot 逐千枪一颗，看 Retained Size 前三名）——量级小（百万枪级才成气候）但方向是真的。
附带佐证：未开户工程 `vvReady` 闸 ⇒ 审计零落账、缓冲与 flush timer 零增长（与本读数一致）。
环境注：`process.getActiveResources()` 在这颗宿主构建上恒空（handles 走 `_getActiveHandles`——读数口径诚实记）。

## 十五、同译收零＋heap snapshot 深查（2026-11-07，调度线三件之①②）——`3338691`

### ① 同译 9 颗全收编（9→6→0）

扩展侧 6 颗归桌面形（New file/New folder/Copy Path/outside the project〔常态句〕/ran/deleting this one——§十三-③ 裁定方向），
`KNOWN_DIVERGENT` **名册到零**；`i18nDivergentRoster` 主人随名册到零一并退役（selfClaims② 要主人>0）＋claims 摘除＋
「首跑量到 9 颗」转豁免留档（历史读数＝证据）。同译闸常绿：交集 38 键零分译，新增分译当场红的机制原样在岗。

### ② heap snapshot 深查（§十四移交项，本线收回做）——结论先行

**结论：无真泄漏。RSS 缓爬 ≈8 成是碎片＋V8 页面保留，快照差分只见 V8 字节码暖机对象，应用面零聚集。⛔ 改任何东西。**

- **判据②（碎片⇔真滞留判别法）**：`--js-flags=--expose-gc` 进宿主，逐窗采 `heapUsed(gc 前)` 与 `heapUsedGc(全 gc 后)`——
  **地板平而总量爬＝短命对象卡碎片；地板同速率爬＝真滞留**。实测 12000 枪：RSS 净 +22.1MB ⇔ gc 地板净 **+4.5MB**
  （地板 ≈ 总量 2 成，且含 JIT 暖机）⇒ **碎片主导**。
- **判据①（快照对差分）**：iter 2000 与 12000 各一颗 `.heapsnapshot`（gc 后取），按 (type,name) 聚合 selfSize 差值 Top 榜——
  前两名＝V8 内建（InstructionStream +0.14MB／TrustedByteArray +0.08MB＝字节码暖机），**应用面对象零上榜**。
  执行器帧（契约现读/审批折/审计闸）那批小对象**不在滞留**——③ 的缓存设想因此不成立：没有可省的滞留，
  缓存契约反而引入陈旧风险（R242「每枪现读」是刻意的，⛔ 为纸片节约换正确性）。
-  harness 沉淀：`test:soak` 现在自带 expose-gc＋快照对＋差分榜打印（VV_SOAK_SNAP_AT 控快照位）。

## 十六、桌面翼首跑对账＋真差名册（2026-11-07，本轮顺手账）——`2db702a`

Rust 线 `b91d5c6` 交付 `differentialDesktop.jsonl`（102 行）⇒ 格六首跑真比：**7 真差逐颗核**——
①-③ duplicateFile/duplicateFolder/copyToSandbox writes 三颗＝**桩保真度债第二发**（stub `copy()` 只落 files 不记
writeCalls，副本写在副作用面凭空消失＝桩差⛔ 产品差，补记即收）；剩 4 颗真分岔入 `_真差在册`（名册读数逐字抄两翼）：
桌面 `.djs` 落盘族多推 `push.siblings`（createFile.sandbox／circuits.toggle／copyToSandbox——扩展壳同臂只在 doc 通道）、
`circuits.toggle` 写**目录层**表 ⇔ 扩展壳根层。**裁定归双壳同批**。
名册三判（新真差红／名册读数与现场分家红／差已消死条目红——只许降），自证 vv-toggle56（桌面翼改第三形⇒红点名
名册漂移 fs.createFile.sandbox:events⇒复原绿）。
另有 8 颗缺案＝桌面翼没跑（appendTextFile/searchProject×3/compileAndShow.missing/面闸探针×3）——Rust 线补案或答口径。

### 补：序列翼也活了（`a97284f`）

Rust 线 `809a397` 交付 `differentialDesktop.seq.json`（四条全）⇒ 格八首跑真比 **12 真分岔三族**：
**快照政策×8**（index.jsonl 内容差/缺、seq 号骨架、快照内嵌表文）／**绑定表内容×3**（G1 随迁表文——移交⑨ roles 契约主人在途区）／
**空目录 copy×1**（扩展壳 `fs.copy` 连空目录拷、桌面跳过——`tb 副本/units`）。
`_序列真差在册`上岗（粒度＝案 id＋差类＋路径，内容逐字归两侧专格；名册外新差红/差已消死条目红——只许降）。
两壳两翼（110 案回包＋4 序列终态）至此全活全绿 133/133。

## 十七、用户旅程走查（2026-11-07，调度线③）——头条是渲染面的雷，不是命令层的

> 尺＝`pnpm test:journey`（双腿：CDP 渲染面探针＋journeySuite 车内驱动 19 颗命令真执行）。
> 报告＝`.tmpbuild/journey/report.md`（报告制，⛔ 闸门——它不是测试）。

### 头条发现：真宿主 workbench 渲染面在本机起不来（⛔ 产品源码缺陷——vv-studio 构建树本机状态）

- 症状：raw exe 能开 `workbench.html`（readyState complete），但 **body 空、`.monaco-workbench` 120s 永不挂载、零 console 错**。
  CDP 页清单只有 devtools 壳＋这颗空壳页。
- 根因链（逐环实锤）：① `out/` 半编译——`workbench.desktop.main.css` **缺**（宿主日志 `ERR_FILE_NOT_FOUND`）、
  `workbench.desktop.main.js` 只有 10KB（存根非真 bundle）→ ② `preLaunch` 增量编译判「没事」（exit 0 秒过）→
  ③ 全量 `gulp compile` 被 **tsgo OOM** 连杀两回（16GB 机：首回 code 2、重试 SIGABRT 134）——`fatal error: out of memory`。
- 影响面：`app:vscode`（code.bat 通道）在同一棵 out/ 上 ⇒ 本机 F5 起渲染面同样空窗；
  `extensionTestsPath` 面（test:real／soak）**不受影响**（它不需要 workbench DOM——这也解释了为什么这颗雷能活到今日：
  两条腿从来只走无 DOM 那条）。**传话 vv-studio 维护方**：构建树要么删 `out/` 全量重编（要更大内存的机器），要么接受现状。
- NLS 顺带：`out/nls.messages.json` 缺（宿主日志有，非致命）。

### 命令层：19/19 真执行全绿

`initProject`（盘上 .vv 在场）／`compileAndShow` 244ms／`sim.togglePause`/`stepOnce`/`exportSvg`／`refreshTrees`／
`revealProjectDir`／`duplicateFile`（盘上 `top (2).v` 在场）／`copyPath`／`revealInOS`／`togglePartRole`／`bindParts`／
`auditBindings`／`completeBindings`／`materializeBindings`／`openBindingConfig` 611ms／`openDoc`／
`duplicateFolder`（盘上 `demo 副本` 在场）／`auditFlush` 714ms——零报错零挂起，盘侧证据逐颗在册。

### 判据教训（走查方法论自身的账）

1. **车内驱动把交互枪误报成挂起**：`openExamples` 首跑吃 12s 超时红——它是 `showQuickPick` 示例卡（用户位等人），
   ⛔ 当缺陷。交互族一律进 skipped 名册（输入框/modal/原生对话框/QuickPick），⛔ 硬等。
2. **CDP attach 窗口期不稳**：`extensionTestsPath` 通道的 workbench.html 页出现时机漂移（30s 窗有时挂不上）——
   渲染面修好后双腿版 probe 要加长等窗或复跑；journey-launch.mjs 双腿版留档即插即用。
3. **渲染面的雷为什么能活到今日**：test:real/soak 不查 DOM（body 空也能全绿）——「窗口弹了」≠「窗口渲染了」，
   以后真机类 harness 的报告要写清「DOM 挂载未验」。

---

## §十八 渲染面收官：workbench 真渲染＋真用户旅程＋一颗 P1 产品雷真修（2026-11-07 02:20–10:50）

### ① 头条翻案：渲染面从来起得来——是探针在等错的页面

- 真机 workbench **渲染真身在册**：`.monaco-workbench` 挂载＋五部件尺寸齐（titlebar 1440×35／activitybar 44×833／sidebar 300×833／editor 788×833／statusbar 1440×28）＋截图（.tmpbuild/verify-mount.png）。零网络失败、零 console 错。
- 之前「body 空」的三层真相：①dev 模式页面真身是 `workbench-dev.html`，探针全在等 `workbench.html` 子串（后者不含）；②`--extensionTestsPath` 通道本来就是无 DOM 壳窗（测试全绿与渲染无关）；③`workbench.desktop.main.css` 404 只是 `<link>` 失败，⛔ 拖死模块图（dev 模式 CSS 走 `[CSS_DEV]` 运行时束，486 模块 144ms）。**gulp 全量 OOM 与渲染面无关，那条线不用再追。**
- dev 扩展（AH233.verilog-visualizer-vscode 0.0.2）激活 86ms 在册（Running Extensions 面板实证）。

### ② 真·用户旅程（UI 驱动 20+ 颗，逐颗截图，.tmpbuild/journey2-9/final-verify）

- **我方两容器七视图全渲染**：活动栏 #5＝Code Compile（Files/Modules/Hierarchy/User Tools），#6＝Sandbox（Files/Parts/Hierarchy）——自定义 SVG 图标无 codicon 类（v1-v3 枚举扑空的根因）。
- **电路真渲染**：top.v（两 adder 实例带真门）→ Ctrl+F5 → webview cells=6 svgs=8，截图＝u1/u2 器件盒＋连线＋a/b 输入钮＋s1/s2 红灯＋Pause/Speed/Waveform/Inputs/Copy to Sandbox/Export 工具条全在（.tmpbuild/final-verify/circuit-final.png）。Problems 徽章干净。
- **沙盒画布真渲染**：demo/mini.djs 双击 → paper:true svgs:16 侧栏部件库在（v5）。
- **绑定配置**＝`.verilogviz.json` 文本编辑器（状态栏自述），**示例卡**＝五颗真示例带描述（与门/半加器/多路/计数器/全加器），**新建两族**输入框真填落盘（hello_journey.v／newsand.djs），**树右键**创建副本/复制路径/重命名/删除逐颗盘侧证据（top (2).v／top_renamed.v 改回／删除 modal 真点）。
- 命令层 19/19（§十七）＋渲染面本卷＝扩展界面部分的真机证据**首次齐套**。

### ③ 抓到的 P1 产品雷（真修，不是登记）

- **雷**：`module adder; endmodule`（无端口模块，合法 Verilog）经 `validateModuleInterfaces` 预检时**定义整颗蒸发**——`parseModulePorts` 的正则要求端口括号组，无括号 ⇒ 定义册没这颗 ⇒ 实例侧假阳性「模块 adder 未定义」⇒ **整类设计的编译被拦死在预检，画布永远 No circuit yet**。真机旅程首跑即现形（Problems 面板 2 红，行 1 列 1）。
- **修**：`shared/verilogParse.ts` parseModulePorts 端口组改可选（与 parseVerilogModules 的 `[#(;]` 终结判据同权）。夹具按正路重生成（gen-parse-main-fixtures.cjs 补 lite 依赖解析＋新专案），parseMain＋lib 21/21 绿。
- **跨壳信号**：夹具是 cargo parity 臂同一份——Rust 镜像若不收无端口模块，parity 臂会红，归 Rust 线对齐（差分台的本职信号，⛔ 我这侧改回去）。
- **存量雷区一并现形**：全量 vitest 有 4 族预存红（apiDocCodes②／rustProd③／writeSites②②′／i18n×2），均与本次改动域无关（并行线在途编辑），登记⛔ 顺手修。

### ④ 次要观察（在册，⛔ 当缺陷）

- dev-host 下命令/菜单显示英文标题（package.nls.zh-cn 未被 dev 通道应用）；内置 0.0.1 菜单同形英文。产品打包态的 zh 面归打包线核。
- exportSvg 走宿主保存对话框（原生用户位，与 importFiles 同族）——命令着火、对话框等人，⛔ 算无响应。
- Ctrl+F5 键绑 `when: resourceExtname`：活动标签是自定义编辑器/面板时资源缺省 ⇒ 静默（设计如此；真用户路径＝文本编辑器活动或 Explorer 右键编译项）。

### ⑤ harness 留档

- `.tmpbuild/vv-ui-journey.cjs`（v4 定稿：26 步 UI 驱动）／`vv-final-verify.cjs`（电路渲染终验，cells>0 即绿）／`vv-netprobe.cjs`（Network 全域失败清单）——渲染面回归三件套，与 journey-launch 双腿版互补（后者负责命令层）。

---

## §十九 AI 面板端到端（桌面宿主真后端）——9 步 0 红，沿途抓修三颗真雷（2026-11-07 11:00–14:05）

### ① 旅程本体（七判据全过，逐颗有证据）

- 场景：真桌面宿主（debug exe＋vite dev）＋真工程（top→adder×2→xor2 三层）＋真后端（opencode 1.19.5→zen 免费档）。harness＝`.tmpbuild/vv-ai-e2e.cjs`（9 步，r423 同款 CDP 接法）。
- ✅ 基线编译（cells=6 截图在册）→ ✅ AIPanel 重开 → ✅ 后端切 opencode → ✅ 人话需求「给 adder 加 enable，en 低保持」→ ✅ **工具卡真出现**（`read $ adder.v`／`read $ top.v` 带退出码）→ ✅ **批准卡真出现真点**（两张：「edit 写入 adder.v…overwrite＝目标已在盘上会被盖掉」，钮＝拒绝/本会话不再问/仅这次，逐张点「仅这次」）→ ✅ **盘上真变**（adder.v 85→239B en 在场、top.v 132→160B）→ ✅ **电路跟着变**（en 针脚上画布 cells=7，watcher 自动重编译，⛔ 手动刷新）→ ✅ **拒绝真不落地**（「a 改 in_a」点【拒绝】→ adder.v 逐字未动）。
- 证据：`.tmpbuild/ai-e2e/` 截图组（05-tool-cards／06-approval-0／07-approval-1／09-circuit-with-en／10-reject-card）＋adder-before/after.v、top-before/after.v 留档。

### ② 三颗真雷（全是这条链才照得出来的）

- **P0·OutlineView hooks 违例整窗崩**：[OutlineView.tsx](src/app/OutlineView.tsx) 三颗诚实脸早退长在 follow/sortMode/listRef 四颗 hooks **前面**——空态 2 hooks → 开任意 .v 出模块行 6 hooks ⇒「Rendered more hooks than during the previous render」整窗崩。**开 .v 文件必崩＝桌面壳最基本动作不可用**（此前浏览器闸门全走 doc.html 沙盒线，app.html 的 OutlineView 从没被真开过）。修＝hooks 全提到早退前（rows 防御计算），outline 单测 17/17 绿＋四轮 Monaco＋agent 复验零崩。
- **P1·sidecar 权限内嵌档压死工程档**：`buildOpencodeConfig` 硬编码 edit/write/bash=allow 经 OPENCODE_CONFIG_CONTENT 注入，**工程 opencode.json 亲宣的 permission 规则永远输**（直测 /config 实证）——审批闸对工程内编辑形同死代码。修＝工程档合并盖内嵌（缺省自治照旧），opencodeBridge 补三案（未宣不动/宣 ask 赢/坏档落默认）41/41 绿。
- **P1·问询事件名听错**：sidecar 只听 `permission.updated`，**opencode 1.19.5 真名＝`permission.asked`**（绕壳直测抓到 permission.asked＋edit 真被拦下、不批不动）——问询全漏 ⇒ 审批浮卡永死。修＝两型同收＋字段两形并取（permission/type、patterns[]/pattern、filepath/filePath），补 asked 真形测试 41/41 绿。

### ③ 判据教训（方法论账）

- 「画布顶满全窗」会收走 AIPanel——回工作台走 `location.href=app.html` 直航（HomeLink 有壳/锚两形，单锚点猜文案必漏）；ChatPanel（画布轻脸）**没有**工具卡/DiffReview/状态行，⛔ 代打 AIPanel。
- 后端是窗口内有效：整页导航后必须重切 opencode，否则悄悄落回 mock（mock 罐头事件族会骗过「工具卡出现了」这格的尺）。
- 审批链三处断点任一都装活：配置压死（②2）⇒ 不问；事件名错（②3）⇒ 问了不上屏；超时静默 ⇒ 以为批了。以后验审批族 harness 必须三读数齐：配置有效值＋事件流真名＋卡面真点。

### ④ 磁盘纪律（调度线 13:05 插单）

- 两轮清理：profiles 档案 1886+311.5MB、堆快照 151.6MB、过期截图 4MB、oc-perm 现场——**合计释放 2353MB**。保留：harness 脚本族、台账证据图（verify-mount／circuit-final／ai-e2e 十一颗）、shared/ 基线。

---

## §二十 三档权限真机走查（块一）——v3 假红翻案＋三颗真修，20/20 绿（2026-11-07 15:00–16:20）

### ① 翻案：v3 那句「回包面死」七分是 harness 自造

- **工具选错**：v3 全矩阵用 fs.writeTextFile——它契约 `requiresApproval:true`（每枪静态卡＝设计，覆写留版族），
  且**物理出不了根**（root_rel_of→api_rel 对 `..` 当场 BAD_ARGS）。「工程内不问」「工程外写」两格的
  正主是 fs.createFile（静态 false、dir 是工程外靶）。三档闸的正主是 fs.delete 族。
- **点卡点错**：`clickCardBtn` 全局找**第一颗**允许钮＝旧卡吃新卡的点击（inside 静态卡被后续步骤点掉、
  文件晚落盘＝「执行了但没回包」的假相；真因是 harness 30s 自设超时 < 静态卡 540s 人窗）。
- **真 P1 只有一颗**：三选一卡的 `{approvalId,choice}` 回执被名册误杀（下②-1）。sys.ping 30ms 回包、
  二值卡（静态/警示）唤醒链 0.4-1.2s 全通——「回包面」从没死过，死的是 choice 那条名册缝。

### ② 三颗真修（一件一提交）

1. **P1·名册误杀**（`2b1d809`）：`shared/apiRequired.json` 的 `required.agentApproval=[approvalId,approved]`
   ⇒ choice 回执枪枪 BAD_ARGS、前端 .catch 吞掉、审批挂 540s、桥 30s 丢回包——§2.3 第二梯队给 dispatch
   加了 choice 分路，名册没跟上。修＝required 只留 approvalId、argTypes 补 choice；钉＝cargo gate_rpc 两形放行。
2. **fs.createFile 缺目录顶缸**（`0f3f202`）：auto/full 工程外写撞 HANDLER_ERROR「os error 3」＝R187 那族。
   修＝落笔前在场判，NOT_FOUND 同 fs.move「不在盘上（建夹是 fs.createFolder 的活）」（两壳同句同码）；
   桩修一颗（工作区文件夹在盘上＝假盘登记目录）。
3. **dynamicApproval 上桌**（`a136d6d`）：桥的分档超时只吃静态 requiresApproval——动态卡（工程外三档/
   降级警示）人读卡超 30s 就丢回包而卡照活、点照落＝R167d 借尸还魂。修＝listTools 行给 outside_gate 八颗
   标 `dynamicApproval:true`（扩展按 approvalWhen 在场），桥 approvalSet 静态∥动态都收（审批窗 600s）。

### ③ 走查矩阵 20/20（vv-perm-tiers v4：三档×{新建/改写/穿越写/工程外写/破坏删}＋会话旗＋审计账）

- **ask**：新建不问直建✓；改写静态卡每枪（设计）允许→落盘✓、拒绝→盘不动✓；穿越写允许后仍 BAD_ARGS✓；
  工程外写三选一卡[拒绝/本会话允许/永久允许] permanent→落盘✓；破坏删三选一 拒→不删、重打 permanent→真删✓；
  **会话旗**：session 点后下一枪免问直写✓。
- **auto**：工程外写免问直写✓（重点格）；破坏删**仍逐枪**二值警示卡 拒→不删、重打允许→真删✓（重点格）。
- **full**：工程外写/破坏删全免问直落✓、**静态改写卡不免**（full 只放开工程外三档，静态闸是另一道）✓。
- **审计对账**：full删=auto（只记录不拦）⏐ auto删=approved（卡过的枪）⏐ auto写=auto ✓（89 行账现读）。
- 证据：`.tmpbuild/perm-tiers/` 截图 5 颗（静态改写卡／三选一写卡／三选一删卡／二值警示删卡）＋steps.json。

### ④ 闸口回归

- cargo 全量 **333/333 绿**（新增三颗钉：名册闸两形／createFile 档五两案／dynamicApproval 标族+桥消费）；
  vitest 五套件（tauriMirror/argTypesRoster/apiCrossLine/mcpBridge/extensionHost）绿——途中抓修：注册表
  sys.listTools 的 returns 忘了同步入册（tauriMirror 当场红）、桩 fidelity 两颗旧用例靠补种子（③2 同因）。

### ⑤ 磁盘纪律

- 清：perm-tiers 的 WebView2 profiles（harness finally 自清）＋pick-hunks 补丁档＋zz-debug 探针＋msg-*.txt 随用随删。
- 留：vv-perm-tiers.cjs（闸外脚本，.tmpbuild 不入库——三修的回归已进 cargo/vitest 闸，照「进闸别只留脚本」办）。

---

## §二十一 打断恢复＋批量疲劳＋规模（块二~四，2026-11-07 16:30–22:00）

### ① 块二：中途打断与失败恢复 5/5（vv-interrupt-e2e）

- **① 改到一半点停止**：已改的完整（endmodule 在、⛔ 半截行）、未改的逐字未动、⏹ 徽章在场、30s 内收尾 ✓。
- **② 杀模型进程（taskkill opencode.exe 于真在跑时）**：⚠ 人话进流、不挂死、重试落盘 ✓。
- **③ 杀 app 重开（同 profile）**：聊天线程续上（localStorage aiThreadStorage，7 颗历史工具卡在）、检查点名册
  现读 2-3 颗（rewind 能力活）、新会话落盘 ✓。注：.tmpbuild 内工程被仓 gitignore 挡住 ⇒ 检查点**影子**
  永不落（git add -A 必拒）＝回滚的代码档恢复在这类工程位不可用（产品已照实降级提示，留观）。
- **④ 配错模型**：⚠ 人话＋「一键换回默认」出路钮＋换回后落盘 ✓。
- **三颗真修**（各一件一提交）：
  1. `6d2dbfe` abort 收尾三颗「运行中…」僵尸——在途卡 abort 支**就地**结算（共享引用，⛔ 换新元素）＋
     迟发事件死亡旗（垂死进程/管道缓冲的迟发 tool_use 不再产新僵尸）＋空壳 Empty 提示挂 running 真源。
  2. `e052c30` 工程 opencode.json 的 `model` 同 §19 permission 那族——注入档在场时被静默无视；合并面收 model。
  3. `665acae` 模型错误出路钮认不到 1.19.5 真形——直测抓包 name:'UnknownError'＋data.message 模板前缀；
     isModelErrorShape 认前缀（⛔ 拿 provider 自由文本猜）。
- **方法论账**：①「假闲」两族——发话后指示器还没亮的窗口＋流式 token 间隙，waitDone 会 1.9s 收工判死；
  闲判正主＝**停止钮在场否**（runtime canCancel 原生态，⛔ 文本代理）；②**debug exe 的 sidecar/mcp 桥
  吃 resource_dir 拷贝而 cargo build 不刷新内容**——sidecar 修了两轮没生效才追到这层，harness 起服前
  自同步三颗 resource（`target/debug/{sidecar,mcp,scripts}/`）＝dev-loop 陷阱在册。

### ② 块三：多文件批量改造＋审批疲劳（vv-batch-e2e，8 文件改名 ×4 轮）

- **疲劳读数**：edit:ask 下 8 文件统一改名——卡总数 **1-2 张**（首张点「本会话不再问」后 7 颗免问全改净；
  另一轮模型走 bash 换名＝2 张 bash 卡）。出路设计的答案＝**有，且真管用**。
- **会话续忆**：opencode 按目录存会话——重跑同工程免问记录还在（「会话长驻」那句是真话）。
- **根因（vv-oc-permidle 直测抓原句）**：摘要早出而 turn 永不收＝zen 免费档 **429「余额不足」** isRetryable:true
  ⇒ server 进 status.retry 长跑静默 ⇒ session.idle 永缺 ⇒ 屏上永转圈（活早干完了）。**修**（`8951b20`）：
  sidecar retry 封顶闸——连续 retry 超 300s 零进展⇒判死一颗诚实 error（「按死处理，不是还在跑」）。
- **未决在册**：exe 两次中途死（@94s code -1／@690s code 1，**无 WER 无 Rust panic**——怀疑
  ProjectLaunch 的「零 webview⇒exit」链或渲染面先死拖宿主，未抓到铁证；harness 两次被外部力量 kill -1
  （疑巡检侧看门狗误杀长命令），两轮之间无共性到能开刀的程度。

### ③ 块四：2403 文件规模读数（vv-scale-e2e，预算全过）

| 格 | 读数 | 评 |
|---|---|---|
| 首屏（spawn→body 有字） | 43-64s | vite 冷编译占大头；工程扫描叠加 |
| 树：顶层渲染＋展开 src | 1.5s 展开；DOM 13 节点 | 树是真路径，不卡 |
| 全局搜索（2403 文件真走盘） | 6.5-11s（命中 2） | 无索引形，可接受 |
| compile.compileAndShow 回包 | 36-46ms | 工具本身只推画布（fire-and-forget） |
| **画布真出 cells** | 小工程 **2.85s**；2403 文件 **>300s 零 cells** | **规模真雷：画布编译的工程扫描不随规模走** |
| 欢迎页卡列表 | 150s 没出 top.v 卡（2403 卡列表渲染） | 欢迎页在大工程不可用（树是正路） |
| RSS 全程 | 76-80MB | 内存健康（预算 ≤2GB 余量大） |

- **④ 的翻案**：两次「编译卡死」先是 harness 错进路（树行双击＝开档不是编译；欢迎页卡 2403 颗出不来），
  换 MCP 正主后真相是「推图秒回、**画布自己的编译**在规模下起不来」。小工程对照同链 2.85s ✓。

### ④ 磁盘纪律（本轮）

- 清：errshape/zen/permidle/cs-probe 探针现场与 profile 若干（harness finally 自清为主）＋批注档 msg-*.txt。
- 留：harness 六件（vv-perm-tiers／vv-interrupt-e2e／vv-batch-e2e／vv-scale-e2e／vv-ai-e2e／vv-zen-health 族）
  与台账引用截图（perm-tiers 卡面 5 颗、interrupt 5 颗、scale canvas-after）。

---

## §二十二 四颗复核（2026-11-08）——P1 翻案（种子没录绑定）、P2 双帽设计、P3 未复现、P4 冷/热分解

### ① P1「2403 文件画布 >600s 零 cells」＝**种子自造，不是产品雷**（翻案定案）

- 关键证据当日就在屏上：画布页正文挂着「…用工具条「部件绑定」弹窗录入（VS Code 里还可右键「写全绑定配置」）」
  ——那是 `BINDING_MISSING` 原文尾巴。我的规模种子 top.v **例化了 blk00_m0 而 .verilogviz.json 绑定表为空**，
  撞 R152「绑定即权威：所有被例化模块必须显式绑定，⛔ 同名兜底」⇒ 编译照设计拦下红字，不是链慢。
- 复跑证：top.v 换自包含（⛔ 例化）后同链 **3.25s 出 44 颗 cells**（compileAndShow 回包 57ms）。
  小工程 2.85s 的对照、推图 36-46ms 的回包、600s 零 cells——三件拼起来当时就该往「拦下了」想而不是「卡死了」。
- 方法论账：**「零结果」先读屏上那句红字再怀疑性能**；规模种子的入口文件必须自包含（规模题测的是
  文件数对扫描/搜索的压力，不是绑定链）。

### ② P2「欢迎页卡列表 150s 不出 top.v」＝**双帽设计下的排序后果**（定案：设计如此，后果在册）

- 两道帽都是白纸黑字的设计：`listSources` 走树后 `SCAN_CAP=200`（带 total/truncated，页面照实说
  「共 2402 份，这次只读出前 200 份」）；欢迎页初始视口 `CARDS_MAX=12`（「展开其余 N 份」钮看全部已加载项）。
- 排序＝`scan_rels` 字典序 ⇒ `src/blk…` 全在 `top.v` 前 ⇒ 2402 颗时 top.v 排第 2402，**双帽外**——
  永不出现（连「展开其余」也够不着，它只展开已加载的 200）。探针实测：卡恒 12 颗（＝CARDS_MAX），
  12→0→12 是工程重扫刷新；top.v 一开二开都没来。
- 后果一句：大工程里**根层文件从欢迎页够不到**（树是正路）。给桌面线的接口建议（裁决，不动手）：
  排序把「根层文件」提前，或欢迎页在 truncated 时给「前 200 里没有它」的一句实话之外的直达（树/搜索）。

### ③ P3「exe 两次中途死」＝**今日未复现**（照实记，⛔ 猜成结论）

- 昨日两次：@94s code -1（0xFFFFFFFF）、@690s code 1——均无 WER、无 Rust panic、stderr 无异常。
  假设（ProjectLaunch「零 webview⇒exit」链：渲染面先死→ExitRequested code None→宿主跟着退）当时成立候选。
- 今日同形复现（deathwatch：进程树 5s 一拍＋退出码＋stderr 尾）：8 文件批量改名 **699s 正常收尾、宿主健在**。
  期间进程线 exe=2→1（先前排位的孤儿自然退出）、wv2 24→18 平缓。**抓不到铁证就如实记**：
  现况＝「昨日两次、今日零次」的 flaky；链上 main.rs:704-712 的 prevent_exit 形状与假设已对读存档，未开刀。

### ④ P4「首屏 43-64s」＝**冷启一次性，不是每次开工程**（冷/热分解定案）

- 同工程同日三读：64s（首跑，vite 冷＋OS 冷）→ 43s → 14s；P2 探针再两读：一开 11.3s、二开 6.8s。
  贵的是 vite dev 冷编译与系统缓存，**与工程大小无关**（2403 与小工程同量级）。
- 工程侧单价实测：listSources 二发 **145-222ms**（2403 文件走树，SCAN_CAP=200 帽前全量）、
  searchInProject 446ms（热）/6.5-11s（冷）、树展开 1.5s、RSS 38-80MB。结论：每次开工程不贵；
  唯一冷项是 vite（首跑一次性），工程扫描本身毫秒级。

### ⑤ 交办件

- **绑定能力对照清单**（插件侧，转桌面两线当对照尺）：[docs/BINDING_CAPABILITY_INVENTORY_2026-11-08.md](BINDING_CAPABILITY_INVENTORY_2026-11-08.md)
  ——固化绑定（弹窗/写全/materialize/手改）｜总览（生效表/完整性核查/层次树）｜呈现｜跨文件跳转｜
  冲突与失败提示｜外部改动行为（重编译/广播/随迁/同葬警告）｜agent 工具面｜边界自知，逐格带触发点与源文件。

## §二十三 审批异常路径深测＋打包态验证（2026-11-08 凌晨，调度线新重心①②）

### ① 审批与 agent 运行时异常路径五族（vv-approval-edge.cjs＋vv-t5-recheck.cjs，真宿主）

| 族 | 读数 | 判 |
|---|---|---|
| 并发审批（两桥两卡） | 两卡各自结算、回包⛔ 串号 | 绿 ✓ |
| 重复回执（同卡点两次） | 第二发 NOT_FOUND 静默、零双写 | 绿 ✓（照设计吞） |
| 畸形回执（词表外 choice） | approval.rs resolve_choice 词表外一律⛔ 结算（fail-closed） | 绿 ✓（读码定案非 bug） |
| 断线重连（桥死→卡活→批→新桥） | 旧桥死卡照样批落盘、新桥 ping 通 | 绿 ✓ |
| **审批中途被杀（T5）** | **真 BUG 实锤**：⏹已停止徽章节在，尸卡点「仅此次」**照样写盘**（初跑冤案排掉：探针先证真停再点卡） | **真修 `085e952`** |

**T5 根与修**：sidecar `abort` 支只 POST /abort＝杀轮次**不收尸**——opencode server 侧挂起的 permission
照活，尸卡回执一到照走编辑。修＝挂起名册随 permission.asked 上账／用户回执销账，abort 前先
`rejectPendingPermissions` 全册拒（best-effort，单笔拒不动⛔ 挡 abort 主路）——尸卡点了＝查无此卡＝点不动盘子。
判据＝opencodeBridge 三格（全册 reject＋id 编码／单笔失败续收销账／空册零 POST），47/47 绿；
**真机复验**：修后同探针 written=false（尸卡点不动盘子）。另：超时族（540s 人窗⊂600s 桥窗）已有 cargo 单测在册，⛔ 重测。

### ② 打包态验证（release exe 3:10 新鲜构建，vv-pack-menu.cjs 真窗 CDP）

- **菜单中文**：标题「文件(F)」「查看(V)」＋文件 6 颗／查看 9 颗条目**全中文、零英文泄漏**（专名白名单 AI/VS/Monaco/Verilog 不算泄漏）。
- **命令齐不齐**：命令面板 **74 颗，release ⫦ debug 逐颗等式**（菜单两族亦零差）＝打包面零缺失。
- **「开发宿主显示英文」真实影响面**：locale 唯一来源＝宿主注入 `<meta name="vv-locale">`（initLocale 定档，⛔ 回落 navigator——
  账本第十一节那课）；扩展壳 html.ts 另注 `vv-host-locale`＝vscode.env.language。桌面打包形态没这颗 meta ⇒ **落 zh-CN 缺省**——
  所以英文面只在「英文 VS Code 里跑扩展」时出现，那是**跟宿主走的设计**（I18N_DESIGN §一），对桌面打包面影响＝零（本探针实证全中文）。

### ③ 顺带类型面收口（本批前置解锁）

- `378b55a` 桩类型债两连（warnMessages 声明漏补＋CFA never 窄化）；`e6456c4` sidecar 类型皮同步三颗欠账
  （isModelErrorShape/now+retryStallMs/rejectPendingPermissions＋buildOpencodeConfig 回型收窄——a17cbd1 起 tsc 红 4 颗，
  vitest 不型检一直没咬＝「闸在跑但聋」又一例）。

### ④ 移交裁决单（他线档，本侧⛔ 越域改，照实记）

- **tsc 余红 24 颗**（10 档全他线域：extension/src/userToolsView.ts『tooltip 不在 UserToolItem』a032911 起；
  commandRegistry/keybindingsPage/settingsSearch/editorActions/graphHierarchy/differentialRig/contextBlock/userTools/userToolsResidue
  九颗测试档＝UI 拉齐线 B45-B47 族 mock 与源漂移）。`pnpm build`（tsc && vite build）被此挡；本侧验证走 vite build 直产（绿）。
- **vitest 余红 8 颗**（全量 2225/2233）：rollbackFacts＋vscodeShell R192＝pathFixtures A3 尾空格族**合同信号**
  （ec2ee41 自注「扩展壳那半归前端线，夹具在他们侧亮红」——等前端线收编，⛔ 本侧代擦）；selfClaims 4 颗＝3338691
  i18n 名册收编后 claims 漂移；docPointers ④＝failure_envelopes 符号指针指不到 mcpserver.rs（Rust 线搬了没回登记）；
  mcpBridge cancelled -32800＝既有抖动（§七末在册，⛔ 替修）；zz-hier-probe.test.ts＝他线留在工作区的探针档（untracked，套件自炸）。
- **接口约定一句**：pathFixtures 的 refuse 族要两壳同拒才算合同闭合——扩展壳 sanitizeRel 补段尾空格/点段判之前，
  那两颗红**不许摘**（摘＝把合同信号灭成假绿）。

### ⑤ code review 自家面（调度线新重心③，静默失败与被吞异常专扫）

**扫面**：AIPanel／approvalClient／agentHost／desktop／vscodeHost／sidecar／mcp-server／agentContext／extension 审批链
（toolRegistry/dispatch/mcpBridge），逐 catch 核「吞了谁知道」。

**真修一颗（`63fab8e`）**：approvalClient 审批回执两路全吞——`.catch(() => {})` 把 NOT_FOUND（照设计）与
桥死/面闸/兜底（事故）一锅端；oc 应答 `void desktopInvoke(...)` 裸抛＝unhandled rejection 且屏上无声。
后果形：人点了「允许」而回执没落，桥线程干等 540s 才自拒——屏上 9 分钟零真话（教科书级静默失败）。
修＝判吞算子 `shouldSwallowApprovalReplyError` 上提纯函数（只 NOT_FOUND 吞，其余 console 留痕 traceId 同族）＋
oc 应答补 catch 留痕。钉＝approvalCardCollapse ③两格（NOT_FOUND 吞／其余六形⛔ 吞）＋②接线钉四锚（防回潮）。

**复查无恙在册**：AIPanel:199 abort `.catch(() => false)`＝诚实通道（'no-channel' 下落「没杀成不许装杀成」）；
sidecar 四 catch（收尸 best-effort/坏档落默认/killTree/坏命令行照实 error）皆有档；mcp-server 三 catch
（候选序/坏行必回话 R267/元数据拉不到退默认）皆有档；extension 族（uri 解码坏原样/写面重判 stat/
dispatch NOT_FOUND 谎报收口 E20 族/mcpBridge 三处）皆有档——**空吞零颗，留痕全有下落**。

## §二十四 「已停止后照样写盘」全入口收口（2026-11-08 凌晨第二批，调度线 T1）

**扩面实锤与修**：T5 只收了 sidecar（opencode permission）那半；**桌面半颗同洞**——approval.rs PENDING
挂着的桥侧审批（静态卡/工程外三选一/降级警示卡/批量导入卡）在 abort 后照活，尸卡点「允许/本会话允许/永久允许」
照样唤醒桥线程写盘、永久授权照落账。修（`0d12a21`）＝同机制一人一半：
`approval::deny_all_pending` 全表按 deny 结算（fail-closed：误伤别窗在途卡＝它吃拒可重发，漏伤＝停后照写）；
`agent_oc_abort` 装线 `abort_with`——**write_running 真递到 sidecar 才收尸**（写败⛔ 收尸：别家的卡不许误杀）。
钉＝approval 三格（二值＋三选一两族尸卡补答 NOT_FOUND／空表零开销／收尸后新请求照常）＋agent_oc 装线钉
（写败不误杀／先写后收／abort 命令形）＋并行台架协调锁 TEST_COORD 升 crate 级（PENDING 全局表防互杀）。

**真机 E2E（vv-t6-corpse-all.cjs，12/12 绿）**：sidecar 拉起 → 三桥三枪齐挂三族卡
（静态 fs.writeTextFile 二值／host.importLegacyData 二值／fs.delete 工程外三选一 session-permanent）
→ `__TAURI_INTERNALS__.invoke('agent_oc_abort')` 真递 → 三枪桥回全 NOT_APPROVED → 逐尸卡点批准词
（允许×2＋永久允许）＝**零落盘＋grants 零新增** → 收尸后新枪照常出卡、点「允许」真放行真落盘（表没死）。
探针教训一条：MCP 桥单连接串行——三枪要走三桥三连，否则第三枪排在审批后面假死（不是产品病）。

**全入口对账**：oc 三钮（once/always/reject）＝sidecar 收尸（085e952，T5 已验）；MCP 静态卡/工程外三选一/
批量导入卡/降级警示卡＝同一张 PENDING 表＝本修全罩（降级警示卡走 request_warn 同一颗
request_verdict_blocking，机制同源⛔ 单列 E2E）；会话旗/永久授权＝尸卡 NOT_FOUND⇒根本走不到落账臂。

**cargo 全量负载抖动（先在，非本修引入）**：全量两跑红名换着来（real_pipe_answers／hmac_sha256／
desktop_replies_carry_keys／user_tools×2），摘掉本修复跑照红 4 颗＝先在负载抖动族
（C8 自注「LOST 全进程共享＝邻居染红」同族）；本修定向族 approval 11/11＋agent_oc 6/6 稳绿。
移交 Rust 线一句：hmac 纯函数在负载下红过一次，值得查它是不是真纯（要么共享态、要么台架环境污染）。

## §二十五 tsc/vitest 红逐档认领单（2026-11-08 第二批 T2）

**我档已修（`ad10ad18`）**：桩 TreeItem 补 `tooltip`（userToolsView.ts:13 用在先）／userTools.test A3-b
entry 补 `source/versions`（名册扩容夹具没跟上）／userToolsResidue 摘死 import——修后我档 tsc 零红、
userTools 族 19/19（并发负载红＝抖动，单跑复验全绿）。**vitest 我档**：mcpBridge cancelled 那颗
`a03221d`（他线同方子抓药，锚钉服务端实收）已修——认领复核单跑二连绿，**销账**。

**他线清单（逐档逐条，照此修；本侧⛔ 越域）**：

| 档 | 红 | 该改什么 |
|---|---|---|
| src/app/IdeShell.tsx | 9 颗（TS6133 死 import×5、TS2304 找不到 setOpenDirs/srcTree/docTree×3、treeOpen 未读） | UI 拉齐线 refactor 半途——要么把删掉的三颗声明补回，要么把消费点摘完；死 import 顺手摘。**在烧档，先收这个** |
| tests/unit/commandRegistry.test.ts:37 | mock CommandContext 缺 `toggleTerminal`（B 批终端线把类型改成必填，mock 没跟） | mock 里补 `toggleTerminal: () => {}`（或类型面改回可选＝设计拍板） |
| tests/unit/contextBlock.test.ts:6,16,17,22,23 | ①`@ts-expect-error` 已失效（sidecar 有 .d.mts 类型皮）②`a.block` 未窄化 null | 摘指令；`expect(a).not.toBeNull()` 后 `a!.block`（或 if 窄化） |
| tests/unit/differentialRig.test.ts:71,109,203 | `CORPUS` 值当类型用 | 三处 `: typeof CORPUS` |
| tests/unit/editorActions.test.ts:168 | readOptions mock 回 `renderWhitespace: boolean`，EditorOptions 已是 string 族（B47 改的源） | mock 改 `'selection'`（或 `'all'`），与 B47 的档↔Monaco 映射同口径 |
| tests/unit/graphHierarchy.test.ts:109 | TS2362/2363/2769——it 标题单引号串里内嵌 `'/'` 把串提前掐断，`'…（' / ' 分隔…'` 被解析成字符串除法 | 标题内层引号换「/」或转义（一行的事） |
| tests/unit/keybindingsPage.test.ts:42-44 | KeybindingRow 新增 `overridden/hasDefault/rebindable` 三键，夹具没跟 | 三行夹具各补三键（false/true/可重绑按义填） |
| tests/unit/settingsSearch.test.ts:57,94,99,100,106 | `h.row.spec` 推成 `never`——夹具 `spec: {…} as never` 把泛型 T 锚死 | 摘 `as never`（或整列夹具显式标注 SpecRow 型），让 `spec.key` 有型可读 |
| tests/unit/mcpServerPipe.test.ts:33,110,112／mcpServerCancel.test.ts:58／mcpServerKnobs.test.ts(未跟踪档):47 | `d` 被推出 `string \| NonSharedBuffer`——sock.on('data') 形参没标型又没 setEncoding | `sock.setEncoding('utf8')` 后按 string 处理，或形参标 `Buffer` 用 `d.indexOf(0x0a)`/`d.subarray`（Buffer 面） |
| tests/unit/zz-hier-probe.test.ts | 套件自炸（untracked 遗留探针） | 删档或挪出 tests/unit（探针不归闸） |

**vitest 余红（他线）**：
- `selfClaims`×4＝Rust 线把 mcpserver 测试拆进 `mcpserver.test.rs` 后没回登记：`shared/selfClaims.json`
  的 claims/exempts 里 file 还是 `mcpserver.rs`（① anchor `assert_eq!(tools.len(), 54,` 已漂到 test.rs:892；
  ② owner desktopRegistryAssert 读到 -1＝锚文件搬家；④ exempts「R201 第 10 颗 sys.selfCheck」「TOO_LARGE 20001」
  两颗锚同漂）。修法＝名册 file 改指 `mcpserver.test.rs`＋owner 锚同步，⛔ 改断言迁就。
- `docPointers`④＝`failure_envelopes_pair_across_the_two_shells` 同漂（mcpserver.rs → mcpserver.test.rs）；
  修法＝`shared/docPointers.json` 那颗指针改指新档。
- `rollbackFacts`＋`vscodeShell R192`＝pathFixtures A3 尾空格族**合同信号**（ec2ee41 自注扩展壳那半归前端线）——
  **不许摘**（摘＝把合同信号灭成假绿），等前端线 sanitizeRel 补段尾空格/点段判。
- cargo 侧负载抖动（§二十四末）：Rust 线自查 hmac 纯函数那颗。

## §二十六 自家面 code review 续扫（2026-11-08 第二批 T3：裸 void / 无兜底 promise 链专扫）

**扫面**：src/app/AIPanel、src/lib/host 五档、src/app/agentContext、extension 审批/桥/userTools 五档、
sidecar 主循环——逐 `void`／`.then` 无 `.catch` 尾核「这颗 reject 了谁知道」。

**结论：真病零颗，不变式补档一颗。**

- `mcpBridge.ts:195` 裸 `void handleMcpLine(...)`——**证过安全**：handleMcpLine 恒 resolve（try/catch 两支皆回信封；
  catch 臂内 auditToolCall＝enqueue 全 try 兜、loadApiContract＝内存合并件，都抛不出）。不变式原本是隐性的，
  已补注（注释：打破它＝客户端永挂无回包；行为钉＝mcpBridge E1 await 泛型兜底支，一 reject 钉当场红）。
- AIPanel 四颗被 void 的 async（refresh/switchBackend/applyModel/revertModel）——**体内全 try/catch 自兜**
  （失败一律 holdNote/ setFailed 上屏），裸 void 安全在案；`getAgentHost().then(...)`（:707）＝纯同步决策永不 reject。
- dispatch.ts:116/120 `void w.postMessage`——失败形＝「窗死了没收尸」才 reject；sinks 有 unregister 钩，
  丢失后果＝死窗丢一发刷新通知（无害）。在案不动（⛔ 为不能证的失败写代码）。
- sidecar `rl.on('line')` 的 async IIFE——体内全 try/catch（坏命令行照实 error 上屏）；
  catch 臂自身若连 stdout 都写不动（Rust 已死）＝进程该死（killTree 语义同向），在案。
- toolRegistry.ts:380 showInformationMessage 裸 void——宿主 API 实践上⛔ reject，在案。

## §二十七 层次树两颗真病真修（2026-11-08 第二批 T4，前端线复核移交）

**病① `ext u0/u1` 只出一行**：类型级 `parseVerilogInstances` 的 `!instances.includes(mod)` 按**类型**去重，
把「实例清单」压成「类型清单」；层次树（与 compile.hierarchy 工具）拿它当实例行＝冒充。
**病② `counter counter()` 撞名被误杀**：类型级的 m[2] 滤臂（实例名 ∈ 本文件已定义模块 ⇒ 跳过）是
「滤声明形」的错位代理——撞名例化是**合法实例**，被株连杀掉（夹具里那条「sub sub 被挡」钉的就是这颗病本身，
对依赖闭包消费面无害、对显示面是病）。

**修（一件一提交）**：
- `shared/verilogParseLite.ts` 新增 **`parseVerilogInstanceRows`**（实例级新函数，⛔ 复用类型级结果）：
  每颗例化一行 `{name,type,line}`；滤臂＝**声明形状精确判**——原语表 ∪ function/task/endfunction/endtask
  （⛔ 株连实例名；module 头由原语表收；lite 原语表是共享面，为它加词动全族判据故函数/task 词自立小表）。
  类型级三颗照旧（消费面＝依赖闭包：撞名例化在「类型定义在同文件」时被滤＝闭包无害，分治⛔ 互相迁就）。
- `extension/src/trees.ts`：`hierInstancesOf` 走实例级（label＝实例名、`mod`＝类型、`line`＝例化自己的行、
  desc＝「类型 · 定义文件」）；环守卫照旧按**类型**链；跳转第二参改喂 `mod`（实例名喂进去找不到 module 头）。
- `extension/src/toolsDomain.ts` compile.hierarchy：`instance`＝实例名（旧形塞类型＝实例栏冒充）、
  `module`＝类型、`line`＝那颗例化自己的行（旧形按类型查首现行＝同类型第二颗张冠李戴）。

**钉与反向自证**：parseLite 新 describe 五格（u0/u1 两行＋逐颗行号／counter counter() 照收／function/task
声明⛔ 记例化＝类型级今天的活假阳性族／参数化·数组·多行·generate 族／字符串掩码与 defparam 不算）——
断言写法自带对照证人（类型级同输入压一行）；extensionHost 389 格升级到实例级＋两复现形（dup.v/collide.v）、
4984 一致性格改「树 label ⫾ 工具 instance」。反向自证实录：摘实现层三档（trees/toolsDomain/verilogParseLite）
⇒ parseLite 5/6 红＋extensionHost 389 格红；复原 ⇒ parseLite 6/6＋extensionHost 276/276＋contractReturns/
contractSchemas 全绿；tsc 我档零红。

**移交裁决（Rust 线，⛔ 越域改）**：桌面 `compile.hierarchy` 镜像（mcpserver.rs:3304 `compile_hierarchy_json`
＋ protocol.rs:2604 `parse_verilog_instances_with_lines`）**同两颗病在身**——instance 栏塞类型、line 按类型
查首现行、m[2] 株连滤杀撞名例化。接口约定：镜像 `parseVerilogInstanceRows`（实例级 {name,type,line}，
声明形状精确判），nodes 三栏语义对齐扩展壳（instance=实例名／module=类型／line=那颗例化自己的行）；
protocol.rs 的类型级函数照旧（闭包消费面无害）。差别面现有罩：returns 形状两壳同（字段名未变），
语义分岔暂无成对尺——桌面镜像落地后建议补一颗两壳同夹具（hierarchy fixtures）。


## §二十八 发布面体检＋兼容体检＋深测续扫（2026-11-08 第三批）

### ① 发布面体检（`0b9a71d`，vsce 实包验证）

- **元数据补欠**：keywords 八颗＋categories 加 Visualization＋homepage/bugs（旧形只有 repository）。
- **README 假指引真修**：步骤 3 写的命令「打开画布」**查无此命令**——改真名「编译并查看电路」＋补 Ctrl+F5/右键入口。
- **CHANGELOG.md 新建**（市场面 0.0.1/0.0.2 用户可读要点，指针归 docs/CHANGELOG.md 批次账——批次账是仓级主账，市场页只抄要点）。
- **.vscodeignore 收口**：dev 套件三颗（dist/journeySuite/soakSuite/test-real.cjs 各 ~640KB **此前照打进包**）＋
  launch 脚本＋构建工具（esbuild/tsconfig/sync×2）＋`scripts/**`（mock-agent＝桌面壳资产，扩展 src/dist 零引用实证）。
- **排雷两颗实证**：`api/**` 挡了**安全**（契约经 esbuild JSON import 内联进 dist——重编验证 dynamicApproval 在场；
  若误放行进包＝旧契约与代码漂移）；`mcp/mcp-server.cjs` 是 agent 参考实现**要随包发**（运行时零耦合，但用户
  agent 配置指它）。
- **activationEvents 留 `onStartupFinished`**＝最小必要（MCP 桥要常驻听外部 agent，与 UI 交互解耦；
  extensionHost manifest 钉 143 行已把这颗钉死＝既有判据同口径）。
- **体积诚实账**：vsce 实包 **49 档 8.52MB**。未压 29.7MB 几乎全在 webview/（yosys.wasm 16.4M＋
  yosys.browser.js 6.2M＋monaco 2.7M＋digitaljs 2.4M＋app 1.8M＝运行时载荷）；dist/ 单档 713KB（无套件无 map）。

### ② 兼容体检（判据 `5d1a1a4`，extensionHost 278/278）

| 场景 | 结论 | 证据 |
|---|---|---|
| 旧版 VS Code | engines `^1.100.0` 诚实 | 现用 API 上限 tabGroups 1.67／drag-drop 1.66／webviewView 1.50／enumItemLabels 1.85／untrustedWorkspaces 1.57——全 ≤1.100（@types/vscode ^1.100 锁） |
| 无工作区打开 | ⛔ 炸⛔ 静默死 | 新钉：activate⛔炸、modules/codeFiles 空榜、层次树提示节点、无编辑器 compileAndShow 照实说「先打开源码」 |
| 只读工作区 | 写失败面上屏族在案 | R184/E20 既有钉：failWrites 故障注入＋E1（截断原文＋traceId＋审计缓冲 lost 进 selfCheck verdict） |
| 超长路径 | 低风险在案 | workspace.fs（libuv）面；审计 note 不截断（63e73dc）＝全路径可查 |
| 非 UTF-8（GBK） | 替换符降级⛔ 静默死 | 新钉：GBK 字节直存 → res.parseFile 照出不炸、ASCII 模块名照认 |

### ③ 深测续扫（`c6ccc37`）——T5 收尸机制的竞窗补钉

abort 装线的名册快照与 abort POST 之间存在**一问一杀竞窗**：SSE 在 abort 在途期间仍可能把新问询
挂上名册（T5 同洞的小窗）。修＝abort 确认后**二扫**（轮次死透后 server 生不出新问询；空册零 POST 的价，
竞窗收到毫秒级）。opencodeBridge 47/47＋真机 T5 复验 written=false 不回归。
⚠ 记录在案的相邻边界（⛔ 本批动）：busy 看门狗 120s 与人读卡 540s 的帽差——人读卡超 120s 会收
「这轮没有进展」的判死句而卡仍活（预先存在的口径，归设计线裁决）。

## §二十九 装包态真机（2026-11-08 第四批 T1，vv-vsix-e2e.cjs **12/12 全绿**）

**方法**：vsix 手解装进干净 `extensions-dir`＋干净 `user-data-dir` 起真 VS Code 1.105.1（与开发宿主零共享）。
**探路两枚废票在案**：`--remote-debugging-port` 被 VS Code 吞（两次实证，workbench UI CDP 路断）；
`--inspect-extensions` 的 inspector 里 `require('vscode')` 拿不到（createRequire 也不通——loader 只认扩展上下文）。
⇒ 证据链全走**进程外可核物**。

**读数（逐项活）**：
- **激活**：exthost.log 见 `AH233.verilog-visualizer-vscode` 激活、零异常行。
- **MCP 桥**：管道**首次连接直接通**（`onStartupFinished` 激活即起，⛔ 要先起过一次 agent——
  那句「管道懒起」是**桌面壳**的形，扩展壳没这病）；`sys.listTools` 现读 **76 颗**（fs.writeTextFile／
  user.installTool／compile.compileAndShow 全在）。
- **工具层全链真打**：res.listProject 照出 top.v、res.parseFile（kind=verilog）、
  compile.closure files=1/bindingErrors=[]。
- **审计链**：pipe 五枪 → `.vv/audit` 日档落 5 行（调用方→落账全链活）。
- **探针自身两枚错在案**：compile.closure 实参名是 `uri`（⛔ path——BAD_ARGS 是探针自己写错）；
  审计缓冲是 5s 定时落盘（读早了＝假零行，等 7s 再读）。
- 画布「渲出来」那一跳的诚实射程：本链证到 compile 闭包与名册；webview 资产在包（T1 体检五脏核过），
  真渲染归桌面壳既有 harness（workbench UI CDP 被吞⇒装包态画布截图暂⛔ 无人证）。

## §三十 大工程装包态真机（2026-11-08 第四批 T2，2403 颗 .v，真机＋桩双侧读数）

**靶场**（`.tmpbuild/bigproj-*`，scratch 未入库）：2403 颗 .v／1.14MB——真链 top→3×c1→9×c2→27×c3→81×c4
（闭包 121，120 颗类型全录根绑定表）＋blk 2280 颗散 24 目录＋aux×2；稀有令牌种 3 颗（搜索正确性证人）。
真机侧＝T1 同款干净 ud/ed 起真 VS Code；桩侧＝内存盘 2403 颗量纯 JS（`.tmpbuild/vitest.probe.config.ts` 单格绿）。

**真机读数（vsix 0.0.2 装包态，全绿）**：

| 操作 | 冷 | 热 | 注 |
|---|---|---|---|
| res.listProject（2403 stat） | 2897ms | 9059ms | 冷热倒挂＝OS 层噪声（见下） |
| res.searchProject 稀有词全扫 | 18935ms | 23561ms | hits=3 / scanned=2403 全中 |
| res.searchProject 常见词 | 1200ms | — | 命中帽截断（truncatedReason=file，scanned=201） |
| compile.closure（121 链） | 647ms | 732ms | bindingErrors=0（R152 权威表全录） |
| 全扫在飞时 sys.ping ×5 | 4-5ms | — | **事件循环没被拖死**（重活 9.5s 期间恒毫秒） |
| 进程内存（Code 全族 WS） | 基线 1601MB | 全操作后 1370MB | Δ=-230.7MB＝GC/trim 噪声，**无增长** |

审计 ms（handler 内真计时）与墙钟逐颗贴合（list 2885/9056、search 18930/23556、closure 645/731）
⇒ 时间烧在 handler 的 IO 上，⛔ 管道/IPC 开销。

**桩读数（纯 JS 下界）**：模块树根层（2403 读+parse）98ms／层次 defIndex 81ms／下钻 1.3ms／
listTree 33ms／搜索全扫 71ms／闭包 10ms／heapΔ=12.9MB。

**判（照实，⛔ 拍脑袋）**：
1. **宿主不会被拖垮**——全链异步（真机并发探针：9.5s 全扫期间 ping 恒 4-5ms），事件循环零阻塞；
   内存无增长（Δ 为负）；帽链诚实（搜索四预算 truncatedReason 点名）。
2. **绝对时延秒级～二十秒级**（2403 颗逐颗 `vscode.workspace.fs` 往返），瓶颈是 IO 路径不是算法
   （桩侧全项 <100ms 实证）。无缓存＝每枪全价（在册设计：「源码是用户正在编辑的东西，⛔ 缓存陈旧定义」）。
3. **方差大**（同一工作区两跑：list 热 9s vs 前一跑 1.7s；search 5s→19-24s）——OS 层
   Defender/缓存/监视器噪声，读数照实记账，⛔ 抹成单值。
4. 树展开真机形＝与全扫同 IO 剖面（逐颗读+parse）⇒ 量级秒级～二十秒级、不阻塞（getChildren 异步，
   VS Code 自转圈）；`ModuleTree`/`listTree` 无截帽＝2403 行照出（「不截帽」注释在案）。

**探针自身三病在案**（首轮三红全是我方错，产品无恙）：
- 种子链模板漏加 `k`（`c2_{3i}` 撞名三颗）⇒ 类型级去重把 121 闭胎压成 13——反向实证了
  parseVerilogInstances 类型级去重的存在（T4 那族的活证人）；修＝`c{L+1}_{3i+k}`。
- 稀有令牌下标 2299 越 n 域（0..2279）⇒ 只种 2 颗；搜索如实报 2＝正确，期望写错。
- memSnapshot：`-like` 通配符语法里反斜杠多重转义＝0 命中假绿；改 `.Contains()` 后又撞上
  本环境 `Win32_Process.WorkingSet64` 恒 null（WMI 视野受限）⇒ WS 走 `Get-Process -Id` 补。

## §三十一 桌面壳 MCP 桥懒起（2026-11-08 第四批 T3，裁决＋接口约定——Rust 线档，本侧⛔ 越域改）

**病灶实锤（逐行读数）**：`mcpserver::ensure` 全仓**唯一生产调用点**＝protocol.rs:134 `run_agent`
SpawnFx 闭包——管道随「壳里起过一次 agent」懒起。外部 agent（mcp-server.cjs 指桌面管名）在
零壳内 agent 时直连 ⇒ `CreateFileW` 吃「不存在」（ERROR_FILE_NOT_FOUND）。扩展壳无此病
（activate 即起桥，§二十九 T1 真机「首次连接直接通」实证）——**同一颗体验两壳两张脸**。

**现状三面已齐（暖桥零新机制）**：双开让位在 serve_loop 头（probe_alive——扩展壳在服务同根管
⇒桌面让位，账＝YIELDED 旗）；逐枪闸②现读生效契约（handle_line_inner 的 `gates::effective`——
工程裁 mcp 面⇒下一枪 SURFACE_DENIED，⛔ 重启）；`ensure` 幂等（STARTED 全进程一次）。

**裁决·最省修法＝setup 暖桥**（main.rs setup 根落定后，L673 `note_panic_root` 一带）：
```
if source != RootSource::NoProjectChosen
   && gates::effective(&root).contract["surfacesGlobal"]["mcp"] != json!(false) {
    mcpserver::ensure(root.clone(), app.handle().clone());
}
```
三道闸逐颗对齐扩展壳 activate 口径（mcpBridge.ts `startMcpBridge`）：
① `NoProjectChosen`（双击 exe 什么都没记住＝exe 目录不是工程）⇒ **不起**——对齐扩展壳
  「无工作区文件夹⛔ 听」。该臂开目录选择框，选完走 `spawn_project`＝**新进程**（cwd＝新工程），
  新进程的 setup 暖桥自然接住——这条链零补码。
② 生效契约 `surfacesGlobal.mcp===false` ⇒ **不起**——对齐扩展壳「关闸＝零监听面（门压根不开）」。
  读法走 `gates::effective` 同一颗折账主人（⛔ 手抄第二份 surfacesGlobal 折法）；工程事后开回
  mcp 面＝下次开机才建管（与扩展壳「管子要到下次开机才再建」逐字同口径，文档账）。
③ protocol.rs run_agent 臂的 ensure **保留**＝幂等双保险（零改动）。

**⚠ 同批必带（⛔ 只上半颗）——换根粘住**：`swap_project_root`（main.rs:580）现读**零 mcpserver
触碰**；ensure 幂等键＝进程（STARTED 布尔）＋serve_loop 捕获根 ⇒ 管道永远服务「ensure 那一刻
的根」。今日懒起下同形（swap 前起过 agent 即粘旧根），但「swap 前从没起过 agent」这条今日
**正确**——只上 setup 暖桥会把它回退成必粘。修法（省档，与暖桥同批上）：
`swap_project_root` 成功臂补 `mcpserver::ensure(new_root, app)`＋ensure 幂等键改**按根**
（STARTED: AtomicBool ⇒ OnceCell<Mutex<HashSet<PathBuf>>>，同根二连＝一轮、异根＝两轮；
`ensure_with` 台架臂同改）。旧根管道活到进程尾＝与今日同形的面（⛔ 扩大）；要收掉＝彻底档
（serve_loop 加按根停止旗，swap 停旧轮＋旧管关闭）＝中等手术，归 Rust 线排期另议。
腐注释顺手收：mcpserver.rs `ensure` 头注「项目根在进程生命周期内不变」自 §6-B（根可变）起已腐。

**判据（配钉清单，交 Rust 线）**：
- cargo：ensure 幂等键＝根（同根二连＝一轮 serve_loop；异根＝两轮）；`NoProjectChosen`／契约
  mcp 关 ⇒ LISTENING 旗不起（台架可判）；既有 `ensure_brings_the_bridge_up_for_real` 不回归。
- 真机（桌面 exe harness 既有 CDP 路）：外部 agent 零壳内 agent 直连 ⇒ sys.ping 即通；
  契约关 mcp 的工程 ⇒ 管不在（门不开）；双开（扩展壳先服务同根）⇒ 桌面让位账照落。
- 反向自证：摘掉 setup 暖桥 ⇒「零壳内 agent 直连」格红。

## §三十二 深测续扫 T4：编译泵（重编译竞窗与保存风暴真修，2026-11-08 第四批）

**病灶（compilePanel.ts 旧形）**：compileAndShow／recompileOnSave／flushPendingCompile 三颗入口各自
`await closureOf → postMessage`，**零串行零合并**。判据先行（tests/unit/compilePump.test.ts 三格，
对旧码全红＝反向自证）：

| 格 | 复现形 | 旧码实锤 |
|---|---|---|
| ① 竞窗 | 两发重编译重叠，A 抓到 a.v 旧字节后被 80ms 慢尾拖住，B（改盘后）秒完 | **A 的旧单最后盖回**——面板停在陈旧电路（msgs[2]＝V2 ⫦ 期望 V3） |
| ② 风暴 | 连发 20 发重编译触发（watcher/保存连发） | **20 份全价闭包重叠跑**（21 张推单；2403 工程每发 121 读 ≈0.65s＝纯浪费） |
| ③ 换入口 | 旧入口重编译在飞 + 用户点新入口 compileAndShow | **旧入口盖回新入口**（msgs[2].entryName＝top.v ⫦ 期望 b.v） |

**修（编译泵，`compilePanel.ts`）**：三入口统一走 `enqueueCompile`——
- **串行**：同一时刻最多一发在飞，推单序＝请求入队序（FIFO），**最后一发恒是最新请求**；
- **合并**：同入口**待发**旧单被新单顶替（在飞单不动——它抓的是改盘前真实现场，顶替只在
  还没开跑的单上）；被顶单调用方按「已被更新的单接续」结算（done），⛔ 永挂；
- **异入口不合并且保序**（compileAndShow 换入口不被旧入口重编译盖回）；
- 换根清场同族：`resetCompilePanelForRootSwitch` 连泵队一起清（⛔ 旧根待发单在新根跑出
  「入口读不到」的误导空单）；
- 竞窗的小号同款顺手收：recompileOnSave 的 `lastJob.entry` 读一次进本地（旧形守卫读一遍、
  目标再读一遍＝可被泵里并发 compileAndShow 换成两颗不同入口）。

**复验**：compilePump 3/3 绿；extensionHost 278/278（含 compileAndShow 端到端与保存自动重编译
既有格）；mcpBridge/contractReturns/contractSchemas 98/98；tsc 我档零红。
**全量 18 红非我引入**（stash 我的改动复跑那 9 套件＝10 红照旧；余 8＝§二十五 在册他线族
selfClaims×4/docPointers/rollbackFacts/vscodeShell/zz-hier-probe——pathFixtures 两颗合同信号
照旧不许摘）。⚠ 他线正烧 src-tauri/src/{audit,mcpserver}.rs（writeSites/tauriMirror/selfClaims
那几颗红是他们的在途态，⛔ 替修）。

**顺带发现（在案，⛔ 本批动）**：buildClosure 每轮编译把**被绑档读两遍**（defMods 检查一遍、
队列内容又一遍——2403 工程的 121 闭包＝121 次白读 IO）。优化面（defText 复用给队列）归
后续专项，与桌面镜像同改（⛔ 单边改＝两壳 IO 计数分岔）。

## §三十三 buildClosure 双读收口（2026-11-08 第五批 T1，调度线点单「自己收掉」）

**修（shared/compileClosure.ts）**：`defCache`（按档名小写）——defMods 检查与队列取正文同吃一份缓存，
**每颗实档每轮闭包只读一次**；队列项预填正文（⛔ 再进读路径）。同颗烂档多实例引用只读一遍、
每颗引用点各报各的错（错误计数语义不变）；同档被两条不同实例名绑定只读一遍而 defMods **逐实例**照判
（缓存的是「正文+模块清单」⛔ 缓存「这档算合法」的结论）。

**顺带收编旧形暗病（TOCTOU）**：两读之间文件被改写 ⇒ 旧形检查见旧、内容见新的**混编**；
现在正文与检查同一份快照。

**前后读数（121 链实测，`defCache` 前后 stash 对照）**：readText 调用 **241 → 121 次**（恰半）；
墙钟 6.8→6.3ms（内存 fs 几乎不动＝预料中，win 在真盘 IO——真机 2403 工程 closure 单价 647ms/121 颗
≈2.7ms 每读，省 121 读≈**预期砍半**）。

**判据**：compileClosure.test.ts [1][7] 读数钉随语义翻篇（旧钉钉的就是双读本身——half 2→1、gates 3→1、
环 a/b 各 2→1，注释翻篇记账）；新增 [10] TOCTOU 快照钉（首读 V1 再读 V2 ⇒ 闭包恒为 V1 快照）
＋[11] 同档多实例绑定钉（一读＋逐实例照判＋负面缺名照报）。**反向自证实录**：compilePump ① 竞窗格
在本修后当场红——注入锚的是旧双读序（aReads===2 才是内容读）＝判据网把读序变化**咬住**了；
按新读序（每档一遍：aReads===1 捕获、cReads===1 慢尾）重校准后三格对 fa9ff82^（无泵版）全红、
对修复版全绿。extensionHost 278/278、compilePump 3/3、契约族 98/98（合计 321/321）、tsc 我档零红。

**移交（Rust 线，⛔ 越域改）**：桌面镜像 `closure_job`（protocol.rs:5547）**同双读**——
L5591 校验读（defMods）＋L5564 队列重读，Node 结构无 content 字段。同法修＝队列节点带
content（或等价 def_cache）；判据＝mcpserver.test.rs `compile_closure_reports_the_five_error_families`
族加读数钉（Rust 侧读盘经 fs::read_to_string，计数钩注 read_text 包装）。两壳引擎语义同步纪律同前。

## §三十四 扩展宿主生命周期长跑（2026-11-08 第五批 T2，调度线点单「挂 8 小时」）

**射程诚实账**：既有 soakSuite（2026-11-07 基建）只打**工具层**（executeTool 混合枪）；调度线点的
「watcher／定时器／MCP 桥／agent 会话／反复开关工程」需要**生命周期层**——新装 `soakLifecycle`
（extension/src/test-real/，VV_SOAK_SUITE 选择，默认旧闸不动）。⛔ 走 activate 的理由：activate 拉
webview 造板（headless 测试宿主的非泄漏面噪音）；watcher 的「事件→handler」接线是 VS Code 的事，
泄漏面在我们的 handler 链——套件逐枪直调生产原班函数（recompileOnExternalChange＝watcher handler、
ModuleTree.getChildren＝树刷新重读、resetProjectTools＋resetCompilePanelForRootSwitch＋
loadUserToolsAtStartup＝换工程监听原班序列、startMcpBridge＋逐枪 client 连/断＝agent 会话在扩展壳的
真身——R344 起扩展壳无 agent 运行时）。

**首跑白跑实证（审计面）**：种子没 `.vv/` ⇒ `enqueueAuditLine` 门口 `vvReady` 全丢（不缓冲不落盘）＝
审计写面零覆盖。种子补 `.vv/project.json` 开户后真跑：**滚动帽反复触发**——日档 bounded 418 行，
滚动标记上账「累计 lost=6059」（入队 ≈3000 executeTool＋3000 桥枪＋428 tick≈6400，账平）。

**读数（3000 枪×2 跑，窗 150，真扩展宿主 dev-host＋expose-gc＋快照对）**：

| 轴 | 读数 | 判 |
|---|---|---|
| 失败枪 | 0/3000 ×2 | 绿 |
| handles | 4→4（+0）／6→4 | 绿（帽 50） |
| resources／timers | +0／0 | 绿（审计定时器＝一次性再装，窗间自灭） |
| RSS／gc 地板 | -20.5MB／-0.2MB | **零爬升**（首跑碎片主导形 +5.6/-0.2 同判） |
| 桥 conns 尾 | 0（3000 连/断全收尸） | 绿 |
| userTools（20 轮换工程清场重装） | 0→0（⛔ 叠） | 绿 |
| 快照对差分（1800↔3000 枪） | 差值全在阈下 | 滞留物种不显著 |

**判**：生命周期四面**无泄漏签名**（句柄平、gc 地板平、连接收尸全回、清场不叠）。8h 压缩诚实账：
墙钟 ~31s/跑；压缩语义＝每枪等价一拍用户操作（3000 枪 ≈ 8h 中频使用 1 枪/10s 的操作量），
字面 8h 挂机归机器后台另议（本闸拦的是「慢爬」——单调爬在 20 窗内必然现形）。

**顺带修**：发射器「地板跟爬＝真滞留主导」判词在 RSS/地板**双负**时误标（首跑撞上）→只在真有
爬升时判；soakSuite.ts TS2322（filter 宽化）补 type predicate＝`pnpm -C extension typecheck` 解锁零红。

## §三十五 深测续扫 T3：扩展壳无换行巨物收口（RT-13 同族，2026-11-08 第五批）

**病灶（两壳分岔实锤）**：桌面 RT-13 已修「没有换行的巨物＝**回拒单**＋连接照活」（丢弃模）；
扩展壳 `mcpBridge.ts` 同一输入＝`sock.destroy()` **掐线零回包**——客户端（mcp-server.cjs callPipe
一发一等）干等到自己的超时才拿到「连接被重置」，那颗 BAD_REQUEST 永送不出。且
shared/lineFraming 的设计契约本就明写「**掐线并说一句**」——旧形只掐不说＝违反自家契约。
同一颗输入两壳两种下落（挂起/重置 ⇔ 机读拒单＋连接照活）。

**修（mcpBridge.ts）**：连接级分帧/派发抽成 `makeMcpConnHandler`（socket 无关＝台架可喂 Buffer），
实装桌面同族**丢弃模**：越帽进丢弃模只扫 `\n`（超限内容⛔ 再进内存）→见到＝巨物终结＝回
OVERFLOW_REPLY（与桌面同形同文「单行超帽…无换行巨物…连接照活」）＋出模；`\n` 后尾巴还给分帧器；
尾巴又越帽＝回丢弃模。生产接线零变化（createServer 一行 `sock.on('data', makeMcpConnHandler(...))`）。
有换行的单行超帽臂照旧（词面两种下落分得开）。

**判据（mcpBridge.test.ts 四格新钉，73/73 绿）**：①丢弃模拒单＋下一枪照答②终结与正常一枪同拍＝
拒单在前尾巴照派③连第二颗巨物＝回丢弃模（⛔ 出模假活）④有换行超帽照旧逐行拒（词面分家）。
**反向自证**：摘修复跑四格全红。mcpBridge＋extensionHost 两跑 350/350（首跑 cancelled 那颗抖一发＝
§七末在册既有抖动，二连绿复证非本批）；extension typecheck 零红。
**在案相邻面（⛔ 本批动）**：桌面拒单句无审计行（传输层拒单两壳同⛔ 上账——协议还没成立到
「一枪」；想上账＝双壳同批的事，⛔ 单边）。

## §三十六 多根工作区与远程场景（2026-11-08 第六批 T1，调度线点单）

**认根账（一致面，判据钉住）**：`projectRootDomain`＝只服务**第一颗**文件夹（在册取舍）。multiRoot.test.ts
四格钉防漂：res.listProject／buildHierDefIndex／ModuleTree／compile.closure 全只认第一颗（第二颗在
工具面不可见＝如实窄面）；compile.hierarchy 按根相对名收，根外路径（`../p2/…`／绝对形）在
`relOrBadArgs` 就是机读 BAD_ARGS（⛔ 静默按第一颗解）。

**误导面两枚真修（先红后绿）**：
- `compileAndShow` 点开第二颗根的 .v＝旧形报 `[ENTRY_UNREADABLE] 可能刚被改名或删掉`——文件明明在，
  把多根说成坏档。修＝≥2 颗文件夹且入口根外 ⇒ 如实句「只服务第一颗文件夹「X」——这颗在另一颗里
  （单开窗口或调序）」，⛔ 推编译单（空单子＝装编译了）。
- 层次树跟着第二颗根的编辑器＝实例定义**误解析到第一根同名档**（跳转跳错文件＝静默错，不是
  confusing 是 wrong——bindingUriOf 对根外文档交 null ⇒ 回落第一根同名索引）。修＝提示节点如实说
  （⛔ 带跳转目标＝不冒充找到定义）。
- ⚠ 闸只挂**真·多根**（≥2 颗）：无文件夹（根退 globalStorage 旧家）与单文件夹根外 fsPath 照旧走
  老形状（首版误伤「无文件夹面板照开」在册格＝extensionHost 面板释放格当场咬红）。

**远程/虚拟工作区（声明钉）**：`extensionKind: ["workspace"]`——远程（SSH/WSL/容器）随**远程扩展宿主**
确定性运行（缺省＝按 API 试探，行为飘）；`capabilities.virtualWorkspaces: false`＋nls 人话
（`vv.virtualWorkspaces`）——github.dev/vscode.dev 无 Node 运行时（MCP 命名管道桥/本机 IO）如实禁用
⛔ 装坏；SSH/WSL/容器照常（桥在远程机 socket，agent 须同机）。踩坑在案：nls 键名带连字符
（`vv.virtual-workspaces`）被孤儿闸的字符集（`[A-Za-z0-9_.]`）漏匹配＝白注册一颗，改 camelCase。

**顺手收编三颗 en 债（i18n 闸全绿 27/27）**：①自己的 T4 旧账——6b3d465 改了 compile.hierarchy
描述（实例级三栏）没同步英文键（闸红至本批）；②他线 ef5d17e（RT-21②）凭据档描述句的英文键代收
（闸红着没人能推＝机械名册活，attribution 在案）；③mcpBridge OVERFLOW_REPLY 补 i18n-exempt
（协议机器面——a0af744 该带没带）。

**台账在案**：沙盒画布（custom editor）对第二颗根的 .djs＝文档直读可用而绑定/兄弟解析按第一根折——
多根下行为未检，登记窄面⛔ 装检过。

## §三十七 编辑面深测（2026-11-08 第六批 T2，调度线点单四面）

**编码往返＝本批唯一真病（fail-closed 闸，`toolsFs.ts`）**：非 UTF-8 在档（GBK/UTF-16）被
`fs.writeTextFile` 整写／`fs.appendTextFile` 追加＝**静默毁档族**——agent 读档走 TextDecoder 降级
（替换符），读-改-写回把原字节换成替换符形态；append 保旧字节＝造混编码文件。回退网（快照）兜
「写错能回」挡不住「没人知道写坏了」。修＝`assertUtf8Target`（fatal 解码器判，⛔ 手抄第二套）：
在档且非法 ⇒ BAD_REQUEST 指路「状态栏编码→以编码保存」，**盘字节原封**；UTF-8 BOM 合法照过、
UTF-16（有/无 BOM）照拒＝对的。editSurfaces.test.ts 六格（GBK 整写/UTF-16 整写/GBK 追加＋
UTF-8 中文/纯 ASCII/BOM+新建/UTF-8 追加三正件族⛔ 误杀）——**反向自证**：摘闸三负件格全红、
正件照绿。extensionHost＋mcpBridge＋snapshotsFs＋vscodeShell 383/383、i18n 27/27、typecheck 零红。

**移交（Rust 线，⛔ 越域改）**：桌面 `write_text_file_at`（protocol.rs:6206）同病——写面无编码闸
（读面 `from_utf8_lossy` 同族降级）。接口约定：同判据（fatal 解码失败＝拒）＋同码 BAD_REQUEST＋
同指路句；判据＝cargo 格（GBK 字节夹具拒＋盘字节原封＋UTF-8 正件过）。双壳同批纪律，⛔ 单边。

**其余三面＝既有钉覆盖引证（⛔ 重测，防后人重复摸）**：
- **拖拽**：F1/F3/G3（树内拖入目录：多选移动＋域外拦下＋绑定随迁＋广播）＋F4（OS 拖入：
  DataTransferFile 读字节落盘、(n) 去重、域外跳过）＋C9/C10/C11/D7 拖拽控制器在册。
- **重命名随迁**：G1 文件路（跨目录表层 `../` 引用随移动随迁）＋G1 目录路（目录改名前缀族群随迁；
  随盘搬走的表⛔ 二次改写）＋G1 目录删（值/circuits 清）＋Explorer F2 走 workbench 原生（onDidRenameFiles
  补账＝真机实锤过的那格）＋fs.move agent 路。OS 层改名（壳外 mv）＝delete+create 事件⇒悬空引用由
  compile 的 BINDING_UNRESOLVED 与 bindings.audit 报（设计内可检测面，在册）。
- **超大文件**：写 2MB TOO_LARGE（fs.writeTextFile/appendTextFile）＋读 2MB TOO_LARGE
  （res.readProjectFile）＋res.parseFile 256KB 截标＋searchProject 超 2MB 跳读——帽链全有钉。

## §三十八 sys.readAudit 缓冲合并（2026-11-08 第六批 T3·hunt，与前端线在途交接缠）

**病灶**：`readAuditDay` 只读日**档**——审计缓冲（30 行/5s 窗）里的行对「最近」视图不可见：
agent 刚打完一枪读账看不到自己那枪＝「调用没留账」的假信号（describeTool 的 recent 同病）。

**修（已实装并验证）**：`apiAudit.pendingAuditLines` 只读副本（⛔ 写口——read 工具带写副作用＝
破幂等只读契约）＋ `readAuditDay` 合并今日缓冲行（缓冲行比档行新⇒追加尾部，total/lines 同口径；
换日查询⛔ 混入——缓冲的去处是今日档，apiAudit 写端同一颗 `auditDay()`）。判据 E22（四支：缓冲行
进「最近」尾部／flush 后⛔ 双算／换日⛔ 混入／档未开 exists:false 而缓冲有行形状自洽）——
**反向自证**：摘合并 E22 当场红（total 2⫦4）。

**时间敏感性的成对判据重校准（两枚）**：合并后「连读两次」之间第一枪自己的审计行也进第二枪的
结果（桌面同步落盘旧来同形）——E15 帽格尾部最新行＝上一枪的缓冲行（total 250→251、尾部
e15249 退居次尾）；extensionHost 日归一成对格剥「两枪间自产的 sys.readAudit 行」再比
（stripSelf——判的是日归一，⛔ 把时间敏感判成归一破）。

**缠（照实记，⛔ 替修⛔ 回滚）**：本修在 toolsDomain.ts 落地后，**前端线 RT-08⑤ 封签验证在途烧**
把 `readAuditDay` 整颗接走（`readAuditDayVerified`＝先迁移封档再读＋integrity 段——**已把本合并
嵌进他们的版本**：merged = [...f.served, ...pending]）。在途态 readAuditDayVerified 未导出＝
sys.readAudit/describeTool 暂时 HANDLER_ERROR（他们烧完自复）。本批因此**只提交
apiAudit.ts 副本口＋本台账**——接线与判据（E22/E15 重校准/extensionHost stripSelf）**在工作区
待命**，随他们的落地一起生效（⛔ 把工作区回滚成 HEAD＝毁他们在途烧，⛔ 提交含半成品＝把
HEAD 打红）。E22 的两枚 setTimeout(0) 稳定钉已就位（审计行是 void 异步落——await vvReady 后才
push，flush 前给一拍⛔ 拿竞态当判据）。


## §三十九 RT-08⑤ 落地三连账（2026-11-08 续：一虫已被自收、一组隔离、一枚裁决移交）

**① stripMacFromLine off-by-one（前端线已自收，本侧留证据链）**：E15/E22 复跑首红时探针实锤——
`auditMac.stripMacFromLine` 中键族（`,"mac":"<16hex>",`）把**尾随逗号一起吃进删除段**，余文
`"configHash":"h""ms":1` 缺逗号 ⇒ 重算 mac 恒不等 ⇒ **封档后全档判 bad**（验签面自我否定，
RT-08⑤ 命门虫；独立 HMAC 探针两式对不上为证）。桌面 `audit.rs::verify_day` **无此面**（parse 后
`o.remove("mac")` 从对象重算 canonical，serde 保数字形——不走文本抠除）。归属＝前端线在途档
（auditMac.ts untracked、其自家 auditMacChain 当时 5/8 红）⇒ 按车道纪律只出证据不越域。
他们 09:50 自收（文件连改三拍），探针复验 canonical 逐字节一致、mac 对得上，auditMacChain 8/8 绿。

**② 封签迁移的判据隔离组（本侧债，已落）**：RT-08⑤ 后「首枪审计读/写」触发存量补签＋
`audit.seal` 账行落缓冲——凡 seed 无签日档又数行数的格全被这行染红（与判的口径无关）。
隔离法三格同式：**先催迁移（readAuditDayVerified 或一发空 readAudit）再 `__resetAuditForTest()`**
——标记档已落⇒本轮 sealMarkerOk 短路不再重迁，缓冲清场，判的本体才上手术台。落点：
mcpBridge E15（行数闸）／E22（缓冲合并）／extensionHost X17（date 归一成对格，stripSelf 仍留
剥两枪间自产的 sys.readAudit 行）。E14/E16 天然免疫（recent 按 ref 聚合，seal 行 ref=audit.seal
被滤出射程）；argsDigest／twoShell 两族不 seed 无签档⇒零迁移行（doFlush 自签新行，无存量可迁）。

**③ 裁决移交（前端线，⛔ 越域改）——`ensureSealed` 缺未开户闸**：doFlush 的迁移先行**在
vvReady 判之前**，未开户工程（无 .vv/）里一次 auditFlush／sys.readAudit 就落 `.vv/audit-seal.json`
＝「未开户＝通道静默」（apiAudit 文件头铁律）破。证据＝extensionHost `审计臂①-a` 红
（`k.includes('/.vv/')` 期望 false 实得 true；根不在 .vv/audit/ 而在 .vv/audit-seal.json 这颗
标记本身）。修法一指：`ensureSealed` 在封前 `if (!await vvReady(context)) return;`（读面
readAuditDayVerified 同路同愈）。桌面侧**无此概念**（audit.rs 文件头在案：桌面无「未开户」档，
log_digest 每行自建目录）⇒ 扩展壳特有臂，⛔ 两壳分岔问题。补签/标记两壳对账钉不受影响。

**待命清单（随 ③ 变绿即提交，一件）**：toolsDomain.ts 接线（readAuditDayVerified＋缓冲合并）
＋E15/E22/X17 三格隔离校准——当前 mcpBridge 74/74 绿、auditMacChain 8/8 绿、extensionHost
277/278（仅 ③ 红）。③ 一绿全绿。

> **§三十九 补记（10:15）**：接线由 ff1d34b **代交**（前端线 RT-08⑤ 正式落地批，含 toolsDomain.ts
> 合并接线＋auditMac.ts＋auditMacChain 8/8 绿）——待命清单就此消解。本侧随交＝判据校准组
> （E15/E22/X17 三格迁移隔离）＋本台账。**③ 未开户静默仍开**：ff1d34b 未含 vvReady 闸
> （extensionHost 审计臂①-a 续红 277/278），裁决原文如上，归前端线。

## §四十 裁决移交（前端线，⛔ 越域改）——审计缓冲跨根漏（写面错档＋读面错并）

**病灶（机制链）**：`pending` 缓冲与 `dirState`（vvReady 缓存）都是**进程级单颗、不带根**——
多根工作区里「移除/重排第一颗文件夹」⇒ projectRoot 换根（host ⛔ 重启），而缓冲里旧根 A 的行
在换根后的下一次 flush（5s 定时/30 行触发/auditFlush 命令）写进**新根 B** 的日档＝A 的账错档进 B
（账行无根标记，事后查账两本都谎）；dirState 缓存还拿旧根的判答新根（A 有 .vv 而 B 没有 ⇒
往未开户的 B 建 .vv/audit/＝§三十九③ 同族静默破的第二诱发点）。**读面同病**：
`toolsDomain` 的合并拿 `pendingAuditLines()` 全量并进当前根视图——换根后 B 的 sys.readAudit/
describeTool「最近」把 A 的缓冲行也念出来（f1c0e28 落地的那颗合并的射程缺口，⛔ 是合并本身的病）。
**诱发面窄而真**：加文件夹（projectRoot 不变）无此病；单根 Open Folder＝host 重启无此病；
只有「第一颗文件夹被移除/重排」且缓冲窗内有行才发——多根流⛔ 罕见但是常态工作流。
**桌面无此面**：桌面无缓冲（每行当场 append，channel_state pending 恒 0＝构造免疫）；
其换根走专用重置序列（windowOpenMode ⑧，Rust 线在烧）——两壳各治各，⛔ 对账问题。

**修法一指（数据结构级，⛔ 事件钩）**：`pending` 改带根 `{root, line}`（enqueue 时捕
projectRoot.fsPath）＋ `dirState` 改 per-root Map＋ doFlush 按根分组逐根写（mac 链/滚动帽本来
就逐档＝天然自洽）＋ `pendingAuditLines(root)` 按根过滤（toolsDomain 传当前根）。落成后
A 的行必落 A 档、B 的视图只见 B 行——换根清场钩与 lost 记帐都用不上（无丢失无错档），
extension.ts 的 onDidChangeWorkspaceFolders 序列零新增。判据方向：换根后 flush⇒A 行在 A 档／
B 的 readAudit 合并不见 A 行／dirState 逐根重判（B 无 .vv⇒B 面静默、A 面照写）。
**缠**：apiAudit.ts 现由前端线在烧（doFlush 尾段重构在途）——本裁决只登记，⛔ 撞车。

## §四十一 换根口径对账（2026-11-08 调度线批次：审计账/绑定表/缓存串味普查＋桥粘住真修）

**普查结论（全维度在案，防后人重摸）**：
| 维度 | 换根下落 | 状态 |
|---|---|---|
| 审计缓冲/开户判定 | b1b2320 按根分账（pendingByRoot/dirStateByRoot＋ensureSealed 补 vvReady 静默闸）＝§四十/§39③ 两裁决**已收** | ✅ 绿（auditMacChain 9/9、extensionHost ①-a 复绿） |
| 绑定表/circuits | readMetaAt/getCircuitsSet 逐调现读（零缓存）＋写面经 projectRoot 现折 | ✅ 构造免疫 |
| 模块 defIndex | buildHierDefIndex 每调重建（HierarchyTree 缓存随 refresh 作废） | ✅ |
| 契约/grants | executeTool 每枪现读（R240/R242 在案） | ✅ |
| 编译态 | resetCompilePanelForRootSwitch（lastJob/lastTextUri/泵队全清） | ✅ 在册（§三十二同族第四颗） |
| 工程级 user.* | resetProjectTools＋按新根重装 | ✅ 在册（P1-① 同族） |
| **MCP 桥** | **旧形 activate 一起定终身＝换根粘住**（移除/重排第一颗文件夹后旧管照听照答而 handler 现读新根＝老管替新根回话；新管「管道不存在」） | 🔴→✅ 本批真修 |

**真修（本批，与桌面 `claim_bridge` 同一颗口径）**：`restartMcpBridgeForRootSwitch`——
旧桥先放柄（旧管关＝退役）、契约按新根重折（loadApiContract 缓存只配 activate 那拍）、
三闸（env/契约 mcp 关/占管探活）新根重判（换到关闸工程＝门不开＝⇔ 桌面摘牌）、幂等键按根
（加第二颗文件夹＝空转）。挂进 onDidChangeWorkspaceFolders 序列（同族第五颗）。
**口径对账表**：桌面 swap_project_root→ensure（幂等键按根＋GEN 退役旧环）⇔ 扩展壳换根事件
→restart（放柄＋重判）；桌面审计无缓冲＝构造免疫 ⇔ 扩展壳缓冲按根分账（b1b2320）——
两壳各按其构造落到**同一句话**：「账与桥只服务此刻那颗根」。
**判据 E25 三支**：换根换管＋旧管连不上＋新管握手答 ping／幂等空转 skip 台不被自家探活
clobber／关闸根摘牌。反向自证：restart 置空转 ⇒ E25① 当场红（桥粘旧管），复原 356/356 绿。

## §四十二 bindings 族根闸（2026-11-08 第七批 hunt·E23 同族更大半径，已收）

**病灶（读写面七颗，全在 mcp 面）**：bindings 族 doc/dir 实参零消毒——dirChain 把 `..`
段逐层带去**根外**：读面四颗（audit/explain/readBindingTables/get）读根外
`.verilogviz.json` 原文（bindings.get 更把根外键并进合并生效表＝影响解析行为本身）；
写面三颗（set/complete/materialize）直写根外表＝改别人的仓库。
**收口（⇔ 桌面逐颗同码同域）**：五颗 relOrBadArgs（⇔ api_rel⇒BAD_ARGS）；bindings.set
dir 双闸（api_rel＋refuseExcludedDirsRel⇒BAD_REQUEST——「这颗没有工程外面，三档⛔ 消费」）；
bindings.get＝R192 同支退回根折＋OutputChannel 真话（bindingsForFile 一颗主人，画布同路）。
**判据 E26 五支＋反向自证 A/B**（摘 set 闸⇒①红；摘回退⇒③红且漏出物 outside-marker
现形并进合并表）。
**腐注释顺手收（移交 Rust 线，⛔ 越域改）**：`protocol.rs:2215`「扩展壳没拦＝它侧松弛」
自本收起已腐——扩展壳 a5ccca9 起 dir 双闸全在（api_rel＋refuseExcludedDirsRel⇔ 同一颗
excludedDirHit 主人），桌面那句「它侧松弛」删掉或改「两壳同闸在册」。
**核查无差册（同族防重摸）**：celltype 含 `::`＝**设计内**（schema 写明「实例/键名」——
前缀键是深目录绑定的正当写法）；part 值含 `..`＝**两壳同形**（桌面 layer_value 同不收——
跨层 `../` 是绑定值的设计语义；值折出根外两壳同下落，要收＝双壳同批裁决，⛔ 单边）；
circuits.toggle 桌面收紧两处（只认在盘 .djs）＝既有登记（§六 L1005 族）⛔ 翻案。

## §四十三 Workspace Trust 全景（2026-11-08 第八批：设防→可见性→诊断面，四提交全收）

| 层 | 下落 | 判据 |
|---|---|---|
| 设防（eb0e259） | executeTool 一颗闸（perm 税目 file-write/config-write 拦；sys.exec/host.agentRun 执行面拦；compile.compileAndShow 放行＝只读分析；user.runTool 显式拦）＋直调写函数 workspaceWriteTrusted 补闸＋M7 激活清扫受限跳过＋togglePartRole 命令改走工具层 | Trust 格八支＋E24 四支；摘闸两格俱红 |
| 可见性（ff300d3） | 回话 canonical 句＋hint 指路；首拦通知每会话一次（带「管理工作区信任」直达钮，ui/rpc/mcp 同达）；状态栏常驻牌（activate 挂、点击直达、授予即摘）＋桩补 createStatusBarItem/onDidGrantWorkspaceTrust（初挂错 window 挪正 workspace） | 「五枪一次」「三枪一次」；摘通知/摘牌各红 |
| 文档（8f28c92） | README「工作区信任（受限模式）」节——禁用/可用两栏表＋三层亮话＋解除方式＋预置配置档不生效明示 | 用户面文档（⛔ 只留台账） |
| 诊断面（39eeb11） | describeTool gates 尾挂信任臂（⇔ 执行闸同规则；blockers 首插⇒blocked）——旧形照报 ready＝「预演说能打、真打被拦」分叉；selfCheck verdict 进信任维＋findings 点名——旧形把「写不了」说成没事（R184 同族谎） | ⑥b/⑥c；⚠ ⑥c 夹具资格实锤：dirState 缓存曾把 attention 顶包＝摘维反向自证假绿，重置后摘维必红 |

**在册边界**：桌面壳无 Workspace Trust（独立 IDE）＝全族扩展壳特有臂，⛔ 对账问题、
⛔ 进 shared 主人；对抗面在案——敌工程预置 .vv/api(.grants).json、.vscode/settings.json
（逃生舱三档）、.vv/tools/ 脚本在受限下全拦死（只作用于非 read 工具）。

## §四十四 「声称可用」普查（2026-11-08 第九批：预演说能打、真打被拦族全点核）

| 声称点 | 判据同源？ | 下落 |
|---|---|---|
| sys.describeTool（D1 预演） | **三处分叉**：① Workspace Trust 闸（39eeb11 已收）② sys.exec 的 allowShell 运行期闸（预演照报 ready）③ 写族工程外条件审批（静表 requiresApproval=false 看不见 ask 档弹窗） | 🔴→✅ 本批收口（probeTool 两臂：同一颗配置现读＋同一对纯算子 argUriScopeOf/outsidePermNow——⚠ approvalWhen 钩子**带副作用**（delete 支读盘抛 NOT_FOUND）⛔ 直调，预演零副作用戒） |
| sys.selfCheck（D2 自检） | trust 维已收（39eeb11）；余维（drift/rejects/notes/readError/审计/lost）与执行闸同读一份档（R240/E8-E11 钉） | ✅ |
| project.doctor | 体检各段用真判据（audit 内核/explain 终点/parseFile 同式）；probe 段＝同一颗 probeTool（本批后含运行期臂） | ✅（nextTool 是处方面非可用性声明——受限模式下修复工具被拦时由执行闸回话兜底，⛔ 过度工程不加标注） |
| sys.listTools（D0 能力清单） | **能力册≠可用态**——分层设计在案（D0 浅档→D1 深档预演→D2 自检）；可用态唯一权威＝describeTool/selfCheck | ✅ 在册（⛔ 加 trust 键＝两壳键集钉破） |
| 状态栏 | 受限牌只在受限时挂（ff300d3）＝如实 | ✅ |
| viewsWelcome 欢迎语 | 静态介绍语非可用性声明；受限下命令被拦有 workspaceWriteTrusted 提示＋状态牌兜底 | ✅ 在册无差 |
| 设置页 | VS Code 原生渲染配置项（无「已启用」字样面）；verilogViz.* 全是行为旋钮 | ✅ 在册无差 |
| sys.getStatus/ping/ctxSnapshot/桥 snapshot | 如实转述运行期状态（listening/skipped/pending/lost 全真） | ✅ 在册无差 |

**三病对号**：①判据抄副本＝describeTool 三处（本批收）；②只看配置不看运行期＝同①（运行期臂补齐）；
③异常默认报没事＝目录扫描过一轮零新阳（selfCheck/doctor 的 catch 全落 findings/verdicts 在案）。
判据 E27 四支＋摘②摘③反向自证各红（负载期钩超时抖≠断言红——宽限 30s 复验全绿 360/360）。

> **§四十一 补记（窄竞窗在案）**：换根瞬间**在途枪**（旧管上已进来还没打完的请求）的实参按
> **新根**现折（projectRoot 现读）——窗＝换根动作与在途写枪的毫秒级重叠，两壳同形（桌面 GEN
> 退役旧环也在途照跑）。下落＝连接断、调用方见断线重试（重试落新根＝显式口径）。在案不修的
> 理由：换根是人的低频动作、agent 断线即知重试，修＝每枪捕根快照的架构改动⛔ 为这扇窗。

## §四十五 双壳同批候选区（2026-11-08 边界/异常 hunt——两壳同形的缺口，⛔ 单边修）

探针五连（zz 一次性件，验完即删）：P1 缺失入口 closure/hierarchy＝两壳逐字同形
（ENTRY_UNREADABLE 与 NOT_FOUND 各归各的设计面）✓；P2 目录名带空格＝BAD_ARGS 段尾空格拒
（E17 族闸照咬）、中文档名列出正常 ✓；P3 空工程无入口＝BAD_ARGS 缺 path 必填指路 ✓；
P4 空实参族＝search/readFile/graph 三颗 BAD_ARGS 指路句齐 ✓。三颗真缺口全两壳同形：

1. **路径被文件挡住**（如 createFile 'a/b.v' 而 a 是颗文件）：两壳都落 HANDLER_ERROR
   且句面说「不是你的实参问题」——恰恰**是**实参问题（E20 谎报族在错误归因这一维的残余）。
   诚实下落一指：BAD_REQUEST「路径上有文件挡着」。桌面侧 write_with_snapshot 的 IO 错也兜进
   同一颗 HANDLER_ERROR——要分脸得两壳同批（扩展壳 createDirectory 的 EEXIST 支＋桌面写盘臂
   的 NotFound/AlreadyExists 细分）。
2. **createFile 父目录缺失的两壳分岔**（⛔ 同形，设计分岔待裁决）：扩展壳**隐式建父目录**
   （schema 写明「父目录不存在时一并创建」＋幂等在建档前）⫦ 桌面 create_file_at
   **拒**（NOT_FOUND「建夹是 createFolder 的活，⛔ 隐式建夹」）——同一实参两壳两种树。
   哪边是正本要拍板：桌面保守（⛔ 隐式动作）在案在先，扩展壳的便利是后加的设计——
   拍板后一侧对齐（若保扩展壳形：桌面补隐式建夹；若保桌面形：扩展壳摘隐式臂＋改 schema 句）。
3. **bindings.set 空/纯空白 celltype**：两壳都照写 `{"": "..."}`＝惰性垃圾键（永不命中解析，
   只污表）。BAD_ARGS 拒空键要两壳同批（桌面 arg_str 无判、扩展壳 setBindingInDir 无判）。

> **§四十五 收编态更新（同日晚）**：①隐式建父目录分岔＝桌面 1c05b03 钉死拒侧、扩展壳保 schema
> 在册的隐式建夹——**拍板仍开**（E28-②d 把本壳形钉成正件对照）。②文件挡路＋③空 celltype：
> 桌面 1c05b03 落桌面侧并点名移交 ⇒ 扩展壳同批追平（toolsFs createFile 分脸＋分段点名、
> toolsDomain bindings.set 拒空/空白键，句面与桌面逐字同）＋判据 E28 七支＋反向自证两掐
> （摘点名支⇒HANDLER_ERROR 顶缸脸现形、摘空串判⇒ok:true 谎现形）。**复核教训**：探针截断输出
> 曾把「part 空串」误读成收垃圾——真文是 falsy→null→删键链本就合规（契约三态两壳同形）；**
> 读探针输出要看到底，半截话不配当证据**（zz-probe2 的 Q3 误报由此销案）。
