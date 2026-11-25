# 88 · R541 施工——SandboxCanvas 小件批：C6-C12（zcode-found 18 号档批二·P3 清零）

> 施工第五十九刀（wb-found 88 号档）· 2026-11-22。
> 轮令＝zcode-found 18 号档「SandboxCanvas 小件批」七颗 P3（C6 方向键陈旧闭包／
> C7 z 序不持久化／C8 memdata 256 字硬帽／C9 simSpeed 无钳制／C10 调试钩残留＋
> 日志无帽／C11 改名撞名静默半败／C12 patchCell set.type 词表洞）——画布引擎
> 面（产品心脏面）P3 七颗一颗一提交。
> 代码批一提交（`7811b5c`，13 文件 +314/−24——serialize 白名单 z＋loadCells
> 三分支还原＋bringToFront 尾补 commit＋abits 帽＋quantizeSimSpeedMs＋cleanup
> 七钩置空＋LOG_CAP/pushCappedLog＋改名撞名先查＋EDIT_CELL_TYPES 两翼借表＋
> 夹具重钉＋vitest/cargo 两翼）。
> 变异十一刀全红全还原净。
> **18 号档 P3 清零——12 条全销**（P2 × 5 R517 销；P3 × 7 R541 销）。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R541 修了什么？ | **C6**（陈旧闭包族第三条）：方向键微移 onKey 步长吃 effect 帧的 gridSize（settings 不在 big-effect deps）⇒ 改网格后步进仍旧值直到切档。修＝`const gs = gridSizeRef.current; const step = e.shiftKey ? gs * 4 : gs;`（ref 现值，当帧新鲜）。**C7 三面**（z 序不持久化）：serializeCellsOf 白名单无 z、loadCells 不还原、bringToFront 改 toFront/toBack 后连 commit 都不调 ⇒ 置顶/置底重开回潮＋undo 丢层序。修＝白名单带 `z: c.get('z')`；loadCells 三分支还原（Subcircuit/generic `if (c.z != null) try { cell.set('z', c.z); } catch {}`、wire `if (c.z != null) linkArgs.z = c.z;`——Wire 走构造参数非 set，joint.js 形状）；bringToFront 尾补 `commitRef.current();`（快照比对去重，无变更不推栈）。**C8**（memdata 序列化 256 字硬帽）：`Math.min(1<<abits, 256)` 静默截断——abits>8 的存储器第 256 字后内容在存盘/undo 快照里整段消失。修＝`const nWords = 1 << Math.min(16, Number(c.get('abits')) || 2);`（摘 256 硬帽；帽改 abits 上限 16＝UI 校验上限，防手改档恶值 1<<30 溢出——65536 字全量进快照）。**C9**（simSpeed 接线无钳）：canvas push 直写店无范围/量化校验，`{ms:0}`/负数照直进 setInterval。修＝simClock.ts 新 `export function quantizeSimSpeedMs(ms)`（round(ms/STEP)*STEP 量化＋min(MAX, max(MIN, q))——5–200ms/5ms 档位，与滑条投影同帖）；SandboxCanvas simSpeed case 校验 `typeof ms === 'number' && Number.isFinite(ms)` 后过尺落店。**C10**（残留两角）：window 级调试钩 cleanup 不置空（卸载后指向已 remove 的 paper＝QC 探针假读数）；sandboxCatalog 日志数组 push 永不收敛。修＝cleanup 块内置空七钩（`__sandboxPaper/__sandboxCircuit/__sandboxSelection/__sandboxExport/__sandboxGates/__sandboxHistory/__sandboxDrc = null;`）；sandboxCatalog.ts 新 `export const LOG_CAP = 200;`＋`pushCappedLog(log, entry)`（push 后 splice 超帽丢最旧），restoreMemoryData 四处＋flushStaleQueue 三处 `log.push` 全改收口。**C11**（改名撞名静默半败）：renamePartDef 先改写全库引用落盘、尾部才改文件名且撞名**静默跳过** ⇒ adder2 改名 adder＝原指 adder2 的实例全部静默改吃 adder 实现（全库改绑到别人的实现）。修＝撞名**先**查（`sandboxStore.list().some((o) => o.id !== id && o.name === fname)` 命中 `return -1`——引用一字不动），尾部 `sandboxStore.rename` 必行；调用方 `if (n < 0)` toast「部件「{name}」已存在——改名未执行，引用未动」（en.ts 对应英文键）。**C12 两翼**（patchCell set.type 词表洞）：两翼同形只拒 `''`/`'Wire'` ⇒ `set.type:'Bff'` 落盘、graph.read 里还在、画布 loadCells 对未知类型静默跳行＝器件消失而 agent 视角一切正常。修＝借 EDIT_CELL_TYPES 同一份词表（circuitsEdit.ts:25 正本 Input/Output/Constant/Clock，⛔ 抄第二份）：TS Wire 检查后补 `!EDIT_CELL_TYPES.includes(String(set.type))` → reject('BAD_ARGS', `set.type 词表外类型「{t}」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 第一期 ⛔）`)；protocol.rs patch_cell 同位同文案（`if let Some(Value::String(t)) = s.get("type")` + `!EDIT_CELL_TYPES.contains(&t.as_str())`——Rust 侧 const 本在 :9359） |
| 提交 | `7811b5c`（代码批，13 文件 +314/−24：src/lib/simClock.ts〔C9 quantizeSimSpeedMs〕＋src/lib/sandboxSerialize.ts〔C7 z 白名单＋C8 摘帽〕＋src/lib/sandboxLoad.ts〔C7 三分支还原〕＋src/lib/sandboxCatalog.ts〔C10 LOG_CAP/pushCappedLog 七处改造〕＋src/lib/gateSystem.ts〔C11 撞名先查〕＋src/components/SandboxCanvas.tsx〔C6/C7 commit/C9 接线/C10 cleanup 七钩/C11 调用方〕＋src/i18n/en.ts〔C11 键〕＋shared/circuitsPatch.ts＋src-tauri/src/protocol.rs〔C12 两翼〕＋shared/circuitsPatchFixtures.json〔重钉两案〕＋tests/unit/r541sandboxSmall.test.ts〔新 11 案〕＋tests/unit/simClock.test.ts＋tests/unit/circuitsPatch.test.ts〔补格〕） |
| 尺怎么落的？ | 新册 `tests/unit/r541sandboxSmall.test.ts` 11 案：C7 serialize z（serialize 白名单出 z）/loadCells z（mkCell/mkPaper 假件＋fake digitaljs.cells.Wire 记 args——Subcircuit/generic set('z') 臂＋wire 构造参数臂各证）；C8 两案（abits=10→1024 字全量、abits=20→65536 字封帽）；C10 pushCappedLog（帽 200 丢最旧）；C11 两案（memLS() stub localStorage：撞名 return -1 引用未改＋不撞名 n=1 落账）；静态锚四案（组件面 node 无 jsdom——C6 not-match 旧形 `\? gridSize \* 4 : gridSize`＋match `const gs = gridSizeRef\.current;`、C7 bringToFront 块段内 match commitRef、C9 match `quantizeSimSpeedMs\(ms\)`、C10 match `__sandboxPaper = null`）。simClock.test.ts 补 C9 describe（7 断言：三档位取整＋双界钳制＋NaN/Infinity 折地）。circuitsPatch.test.ts ② 补 Input→Output 写穿语义（IO 翻转＝正当用例）＋③ 补 r1b 'Bff'/r1c 'Or' 文案逐字锚。夹具重钉（circuitsPatchFixtures.json）：「patch 单键 type（Xor→Or）」ok 案改「BAD_ARGS：set.type=Or 词表外」reject 案＋新增「patch 单键 type（Input→Output·IO 翻转）」ok 案（receipt changed.type from Input to Output、counts 12/12/0、basis sha `e2a03359…`） |
| 变异验证？ | **十一刀全红全还原净**：M-C6（step 回裸 gridSize→静态锚红）；M-C7a（z 白名单 undefined→serialize 案红）；M-C7b（`&& false` 旁路 generic z set→load 案红）；M-C7c（摘 bringToFront commit→静态红——**初跑不红**，正则 `[\s\S]*?` 泄漏跨到 setProp 的 commitRef，收紧为块段 `const bringToFront = useCallback\(\(front: boolean\) => \{[\s\S]*?\}, \[\]\);` 先截块再断言后红）；M-C8（回 256 帽→两案红）；M-C9（quantize 直返 ms→simClock describe 红）；M-C10a（`if (false)` 旁路 splice→pushCappedLog 案红）；M-C10b（`__sandboxPaper = undefined`→静态锚红）；M-C11（撞名闸挪回尾部静默跳＝旧形完整复原→撞名案红）；M-C12（TS `&& false` 旁路→夹具①＋文案③红）；M-C12R（Rust `if false &&` 旁路→cargo parity FAILED）。单刀单跑、还原后复绿；组件面（无 jsdom）用静态源锚兜变异刀（r523p3Batch6 先例） |
| 终验？ | cargo **493/0/1**（88.98s，无新增测试函数——Rust C12 reject 面由既有 parity 夹具流验证）＋vitest **277 册 3215/3215**（+1 册 +12 案）＋`pnpm build` 0（57.97s）＋ext build 0＋api:doc 0——五闸全绿（首跑 build 红 TS6133：r541sandboxSmall.test.ts:50 spawnCell 未用参数 `type` 改 `_type` 后绿——tsc noUnusedParameters 咬测试文件） |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| C6 | onKey 捕获 effect 帧 gridSize（settings 不在 deps）⇒ 改网格后步进仍旧值 | `const gs = gridSizeRef.current`（ref 现值当帧新鲜） | 静态锚两钉（not-match 旧形＋match ref 形）；MUT M-C6 |
| C7 | serialize 白名单无 z＋loadCells 不还原＋bringToFront 不 commit ⇒ 层序不持久不进栈 | 白名单带 z＋三分支还原（Subcircuit/generic set、wire 构造参数——joint.js 形状）＋尾补 commitRef（快照去重无变更不推栈） | serialize/load 各一案（假件＋fake Wire 记 args）＋静态锚；MUT M-C7a/b/c |
| C8 | `Math.min(1<<abits, 256)` 静默截断——abits>8 第 256 字后存盘即丢 | `1 << Math.min(16, abits)`——摘 256 帽，帽改 abits 上限（UI 校验同值防手改档恶值） | abits=10→1024/abits=20→65536 两案；MUT M-C8 |
| C9 | canvas push 直写店无范围/量化——`{ms:0}` 照进 setInterval | 新 `quantizeSimSpeedMs`（round/STEP 量化＋5–200ms 钳制）＋接臂过尺 | simClock describe 7 断言＋接线静态锚；MUT M-C9 |
| C10 | 七调试钩 cleanup 不置空（QC 探针假读数）＋日志数组只增不减 | cleanup 置空七钩＋`LOG_CAP=200`/`pushCappedLog`（push 后 splice 丢最旧）——七处 push 全改 | pushCappedLog 案＋cleanup 静态锚；MUT M-C10a/b |
| C11 | 先改引用后改名且撞名静默跳 ⇒ 全库实例静默改绑别人实现 | 撞名**先**查 `return -1`（引用一字不动），尾部 rename 必行；调用方 n<0 toast | 撞名 -1 引用未改＋不撞名落账两案；MUT M-C11 |
| C12 | set.type 只拒 `''`/`'Wire'`——词表外类型落盘、graph.read 与画布两脸分裂 | 借 EDIT_CELL_TYPES 同一份词表（⛔ 抄第二份）两翼同位同文案 reject | 夹具重钉（Xor→Or 改 reject＋Input→Output ok）＋文案逐字锚；MUT M-C12/M-C12R |

## 2. 设计权衡（本批特有）

- **C12 借词表而非新写白名单**：EDIT_CELL_TYPES 现成（circuitsEdit.ts:25）——正当
  用例（IO 翻转 Input↔Output、Constant↔Clock）恰被覆盖；改门类型（Xor→Or）走
  circuits.edit（有整链语义），patchCell 第一期 ⛔。夹具「钉现行语义」——语义
  本批有意变更，夹具随刀重钉（Xor→Or ok 案改 reject 案＋补 Input→Output ok
  案），不是夹具迁就代码，是语义裁决的文档化。
- **C11 返回 -1 sentinel 而非改签名/throw**：调用方单点、语义「未做任何改动」
  清晰；⛔ 半做（先改引用后跳改名）是病根——先查后动，引用一字不动才是诚实
  的失败脸。
- **C9 量化先钳后取整**：round(ms/STEP)*STEP 贴档，非 floor——与滑条投影一致
  （用户拖到什么档就落什么档）；先钳后量化保证恶值（0/负/Infinity）不进店。
- **C8 帽改 abits 上限而非摘帽**：`1 << Math.min(16, abits)`——UI 校验上限 16
  防手改档恶值（1<<30 溢出/OOM），同时 abits≤16 的 65536 字全量进快照。完全
  摘帽＝把 UI 闸当唯一防线，不是序列化面的性格。
- **C7 静态锚收紧教训**：`[\s\S]*?` 跨函数泄漏会匹配到别处的 commitRef——
  bringToFront 案初跑变异**不红**（正则泄漏跨到 setProp 的 commitRef）；静态源
  锚必须先截块段（match 到块内）再断言内容。此后组件面静态锚一律先定块再
  断言。
- **C10 pushCappedLog 而非各处手写 splice**：七处 push 一颗函数收口——下次
  第八处 push 落进来时帽语义自动继承，不靠人记。

## 3. 残余与边界（诚实账）

- **18 号档 12 条全销结案（P3 清零）**：P2 × 5（C1-C5）R517 `eb5a071` 一批；
  P3 × 7（C6-C12）R541 `7811b5c` 一批。画布引擎面（产品心脏面——历史回归
  最多发区）审查档至此清账。
- **R2/R23 真机 E2E 挂起**（承 56-87 号档同注记）：本机无 claude/opencode
  CLI——文档级闭合挂起（AGENT_PRODUCT_GAP）；E11 真机溢出（ReadDirectoryChangesW
  缓冲）无本机复现路径——行为案手搓通道直喂（同注记）。
- **C12 的改门类型用例仍走 circuits.edit**：patchCell 第一期只认四类——用户
  要改 Xor→Or 有正当通道（circuits.edit 整链语义），本批只是把「旁路落坏盘」
  的口关上，不是砍功能。
- 后续队列：15 号档 R9/R18 对账；loomy-found F1/F2/F9 系另一战线审查分诊在
  案，⛔ 盲改。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **493/0/1** | 平（88.98s——Rust C12 reject 面由既有 parity 夹具流验证，无新增测试函数） |
| vitest | **277 册 3215/3215** | 276 册 3203/3203 基线 → **+1 册 +12 案** |
| web tsc（pnpm build） | 0 | 平（57.97s——首跑 TS6133 未用参数 `_` 前缀收口后绿） |
| extension build | 0 | 平 |
| api:doc | 0 | 平 |
