# 93 · R546 施工——loomy 三卷收官批：F8 两壳「打开示例」对答案（P3·卷二）

> 施工第六十四刀（wb-found 93 号档）· 2026-11-22。
> 轮令＝loomy-found 卷二 F8（P3·三卷最后一颗）：「`openExample` 成功腿连开
> 两格（src＋canvas）——与扩展壳『打开示例』只开画布的行为是否一致，复刻
> 对齐面值得后任对一眼（⛔ 本轮定性，仅登记）」。
> **对答案定案：两边一致——扩展壳同样双开**（loomy 登记描述与盘上代码不符）。
> 行为一致·不改实现——落静态锚钉住两壳同构防漂移（r543 册第 5 案）。
> 代码批一提交（`4e91ee2`，1 文件 +16：r543homeRefresh.test.ts 头注补 F8 段
> ＋第 5 案静态源锚）。
> **loomy 三卷至此全清**（卷一收官〔R545〕·卷二 F1/F2/F8·卷三 F9）。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R546 修了什么？ | **F8（P3·两壳「打开示例」开格对齐·对答案批）**——loomy 卷二登记问「桌面壳 openExample 连开两格（src＋canvas）与扩展壳『打开示例』**只开画布**是否一致」。盘上对答案（读两边源码）：**扩展壳同样双开**——extension/src/examples.ts 的 openExamples 全链＝写盘 → `showTextDocument`（开文本编辑器）→ `compileAndShow`（开画布面板）；Home.tsx openExample 双开（requestIdeOpen src＋canvas 两发）。Home.tsx 注释本就自证同构对照（「源码格 ⇔ 扩展壳 showTextDocument／编译画布 ⇔ compileAndShow，CanvasApp 的 key={src} 首帧自动编译」）——**loomy「只开画布」的登记描述与代码不符**（showTextDocument 一直在场）。裁定：**行为一致·不改实现**——对齐面落静态锚防漂移（一边改单开另一边忘改＝对齐面破） |
| 静态锚怎么落的？ | r543homeRefresh 册加第 5 案（同册同域——openExample 行为族）：「F8 对答案：两壳『打开示例』双开同构」——Home openExampleBody 含 `requestIdeOpen({ kind: 'src'...})`＋`requestIdeOpen({ kind: 'canvas'...})` 两发 ⇔ extension/src/examples.ts 含 `showTextDocument(await vscode.workspace.openTextDocument(uri))`＋`await compileAndShow(uri);` 两开。案名全角引号（⛔ 嵌单引号）；全 toContain（无 not-match 靶字符串坑） |
| 变异刀 | M1（edit 工具通道）：`showTextDocument` 锚改 `showTextDocumentXX` → 案红（AssertionError 逐点名）→ 还原 → 5/5 绿 |
| 教训（本批两枚） | **①⑪ 咬注释**：`tests/unit` 在 docPointers 语料射程内（codeDirs 名册）——测试册注释里写行号指针必须带**目录前缀**；本批头注裸写 `examples.ts:63` 被 ⑪「同名多颗」当咬（extension/src/shared/src/lib 三颗同名候选）——首轮全量 1 红（docPointers ⑪），改 `extension/src/examples.ts` 前缀后绿。**②自犯规毁档**：变异刀用 PowerShell Get-Content/Set-Content 改 CJK 测试档 → GBK 读 UTF-8 全乱码（esbuild Unterminated string literal）——**CJK 档 ⛔ PS 读写**的纪律对**变异刀同样适用**：git checkout 还原后改用 edit 工具通道做刀 |
| 终验？ | vitest **279 册 3228/3228**（+1 案）＋cargo **493/0/1**（82.94s）＋build 0（59.86s）＋ext 0＋api:doc 0——五闸全绿（首轮 vitest 1 红＝⑪ 咬注释，修复后复跑全绿） |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 证 |
|---|---|---|---|
| F8 对答案 | loomy 登记「扩展壳只开画布」 vs Home 双开——对齐面存疑 | 读两边源码定案：**两边一致双开**——不改实现，落静态锚防两壳漂移 | r543 册第 5 案 5/5 绿 |
| 头注裸指针 | `examples.ts:63`（tests/unit 在 docPointers 语料射程）→ ⑪ 同名多颗红 | 头注改 `extension/src/examples.ts` 前缀（resolveSingle 精确命中） | docPointers 12/12 绿 |
| 变异刀通道 | PS 读写毁 CJK 档（GBK 乱码） | git checkout 还原＋edit 工具做刀 | 还原后 diff 净（+16） |

## 2. 设计权衡（本批特有）

- **对答案批不改实现**：F8 的问句是「是否一致」，不是「不一致要修」——
  定案一致后剩下的风险＝**将来漂移**（一边改单开另一边忘改）。静态锚
  正是把「对答案结论」固化成「漂移报警」的最小落点（对齐面那句
  loomy 原话「值得后任对一眼」——对完这一眼要留尺，⛔ 对完就散）。
- **同册加案 vs 新册**：F8 案与 r543 册四案同域（openExample 行为族）
  ——同册加案顺理成章；新册＝档案碎片化（一颗 P3 对答案不值得独立册）。
- **⑪咬注释的正读**：docPointers ⑪ 红不是尺的误伤——tests/unit 里的
  注释**就是给人读的语料**（后任读测试册靠注释理解案意），裸 `examples.ts`
  在三颗同名下读者真认不出是哪颗。改带前缀后语料**更准**——尺咬得对。
- **变异刀纪律扩界**：既有纪律「CJK 档 ⛔ PS Get-Content/Set-Content」
  原针对**编辑**——本批证明**变异刀的临时改动**同样要走 edit 工具通道
  （刀也是一次编辑；PS 通道一刀下去毁的是整档 CJK）。

## 3. 残余与边界（诚实账）

- **loomy 三卷全清**：卷一 ✅ 收官（R545·六枚全落定）／卷二 F1 ✅（R543）
  ·F2 ✅（R544）·F8 ✅（本批）／卷三 F9 ✅（R542）＋总览表全销。
  **loomy 审查线零挂账**。
- **F8 的 QuickPick vs 画廊入口差**：扩展壳走 QuickPick（命令面板选示例）
  桌面壳走画廊卡片（Home 点示例卡）——**入口形态**故意不同（两壳形态
  本就不同：VS Code 命令面板 vs 欢迎页画廊），本批只对答案**开格行为**
  （双开同构）；入口形态差不在 F8 问句射程内，不追。
- **后续队列**：15 号档 R9 watchdog 施工评估（对账后确认有效——挂点
  agent.rs:1002）＝下一批候选；loomy 线收官后回 writeSites/openItems
  常规巡检节奏。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| vitest | **279 册 3228/3228**（+1 案＝r543 册第 5 案） | +1 案（3227→3228） |
| cargo | **493/0/1**（82.94s） | 平 |
| web tsc（pnpm build） | 0 | 平（59.86s） |
| extension build | 0 | 平 |
| api:doc | 0 | 平 |
| docPointers ⑪（首轮全量 1 红） | 修复后 12/12 绿 | 尺咬得对（非误伤） |
