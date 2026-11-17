# 40 · 细分链路深审（G）：Diff 审阅 / 采纳 / 丢弃链

> 用户令「继续细分后深入」。本册把上一轮六链路（A–F）中的 AI 链再切一刀，专审
> **file_edit → diff 审阅卡 → 丢弃/删档 → 写盘** 这条用户任务链。
> 只读审查（审查代理正热：6 分钟前仍在写 `differentialDesktop.jsonl`，
> `protocol.rs` / `mcpserver.rs` / `extension/src` 均在改）——**不碰**它在写的任何文件，
> 报告用新编号 40，不碰 `wb-found/README.md` / `CHANGELOG.md`。
>
> 口径：逐行读完 `diffReview.ts`(145) 全文、`DiffReviewCard.tsx`(153) 全文、
> `AIPanel.tsx` 的 file_edit 构造段与渲染判据、`sidecar/opencode-agent.mjs`(869) 的
> old/diff/pending 关键行、`opencodeBridge.test.ts` 三态证人。**每条初判都用真实 diff 库
> 或测试证人实证**，未实证的一律标「待复现」。

---

## G-1【P1·已实证】连点「丢弃这块」第二块必失败：hunk 序号在 baseline 前移后重新编号

### 病链（逐步行号）

1. `DiffReviewCard.tsx:66`：`hunks = useMemo(() => hunksOf(oldText, content), [oldText, content])`
   —— hunk 序号来自**初始** `content`（props 固定，整个会话不变）。
2. `DiffReviewCard.tsx:148`：`onDiscard={() => discardHunk(h.index)}` —— UI 传的是**初始序号**。
3. `DiffReviewCard.tsx:98`：`discardHunk(idx)` 调 `revertHunk(oldText, baselineRef.current, idx)`。
4. `diffReview.ts:66-67`：`revertHunk` 内部对**当前 baseline** 重新 `diffLines`/`hunksOf`——
   丢掉一块后 baseline 前移，剩余 hunk **重新从 0 编号**。
5. `diffReview.ts:68`：`if (targetIndex >= hunks.length) return null` —— 原序号 1 对新长度 1 ⇒ 越界。
6. `DiffReviewCard.tsx:99`：`next===null` ⇒ 屏幕显示「这块已经拼不回去了（序号越界）——请刷新后再试」。

### 实证（真实 `diff` 包，逐字复刻 hunksOf/revertHunk）

造 2 处**不相邻**改动（AI 改文件多处的高频形态）：

```
初始 hunks 数: 2  UI 传给每块的 index = [0, 1]
丢第 0 块后 baseline 含 a 原文=true、含 e_new=true（写回正确）
此时 revertHunk 眼里的 hunks 数: 1，重新编号: [0]
丢第 1 块（UI 原序号 1）→ null —— 报「序号越界，请刷新后再试」
传新序号 0 → 成功
```

### 为什么这是真 bug 而不是测试夹具问题

`DiffReviewCard.tsx:67-69` 的注释明写 baseline 用 `ref` 而非 `useState` 的理由是
「**连点「丢弃」时**旧闭包会拿上一轮的 baseline 对质新盘文＝误判又被改过（r424 真机实锤）」。
作者**明确以支持连点丢弃为设计目标**，但 `revertHunk` 的 reindex 让连点从第二块起必然失效。
刷新页面虽能恢复初始 baseline，但**第一块的丢弃状态也一起丢了**——用户要么只丢一块，
要么全部重来，「逐块审阅」的核心交互实际不可用（仅有「全部丢弃」按钮可绕过）。

### 修法（一处纯逻辑改动，不动 translator）

把「逐块丢弃」改成**基于原始 content 的一次性合成**：`discardHunk` 不再把 `baselineRef` 当
`newText` 传给 `revertHunk`，而是把「原始 content + 已丢弃 index 集合」交给一个新的
`revertHunks(oldText, content, Set<number>)`，内部按**初始序号**一次合成所有目标块；
`baselineRef` 仍只用于 `assertLiveMatches` 的现文对质。这样每次重算都用原始 hunk 序列，
序号永不漂移。补测试：2 块不相邻改动，连点丢弃两块，断言最终全文 = 原始 old。

`tests/unit/` 现有 diff 相关测试**没有覆盖连点丢弃**——这是测试缺口，不是已有保护。

---

## G-2【P1·诚实性；误删为条件性待复现】`old:''` 被当成「全新文件」，删档提示与事实不符

### 生产端确实会发 `old:''`（不是「凭空造」）

- `sidecar/opencode-agent.mjs:175-177`：diff 未至时 `old:''`，`content:String(st.output??'')`
  —— **content 是 tool 输出（如 `"EDIT OK"`），不是文件内容**。
- `sidecar/opencode-agent.mjs:195-205`：`session.diff` 到后找补 `e.old=d.before; e.content=d.after`。
- `sidecar/opencode-agent.mjs:275-281` + `:748-750`：**300ms 超时兜底 `flushPending()` 直发
  `old=''`**，注释自称「诚实内容卡」。
- 证人 `tests/unit/opencodeBridge.test.ts:90-94`：明确钉「flushPending 直发 old=空串」。

### 下游把它读成「全新文件」

- `AIPanel.tsx:137`：`old: (e as {old?:string}).old ?? ''` —— 空串照收。
- `AIPanel.tsx:578`：`typeof res?.old === 'string'` —— 空串是 string，**过闸**（注释 `:580`
  只挡 200KB 超大文件）。
- `diffReview.ts:109`：`if (oldText === '') return 'full'` —— 判「纯新增文件」。
- `DiffReviewCard.tsx:128-136`：`shape==='full'` ⇒ 渲染「全新文件（N 块）——要退就整份退」
  ＋「**丢弃这份新文件**」按钮 → `discardNewFile()` → `bridgeDeletePath(path)`。

### 已有保护与它为什么不够

`DiffReviewCard.tsx:110-113`：`assertLiveMatches(live.content, baselineRef.current)` 在删档前
对质盘文。在 `flushPending` 兜底场景下 `baselineRef.current = "EDIT OK"`（tool 输出），
与真实盘文必不匹配 ⇒ **拒动，不会误删**。这是**偶然**的保护（因为 content 恰好不是文件内容），
不是设计上的白名单——代码里没有任何「diff 未至 ⇒ 不渲染删档按钮」的判据。

三项实害：

1. **UI 假陈述**：diff 根本没拿到（兜底发的是 tool 输出），界面却说「全新文件」。
2. **错误提示假陈述**：用户点「丢弃这份新文件」后看到「这份文件在 AI 写入之后又被改过了
   （盘上 X 字节 ⇄ AI 写后 9 字节）」——真实原因是「我们没拿到内容」，不是「文件又被改过」。
   这与 `diffReview.ts:98-100` 自己立的「纯逻辑不拼人话、诚实闸」精神正面冲突。
3. **条件性真误删（待复现）**：若 `session.diff` 对**已存在文件**报告 `before:''`（sidecar 采旧文
   失败的一种），则 `content=d.after` = 真实盘文 ⇒ `assertLiveMatches` **通过** ⇒ `deletePath`
   删掉真实存在的文件（虽进回收站，但用户以为只是在退「新文件」）。需要真机构造
   `before:''` 且文件已存在的 diff 事件才能定级；本批**不写成已坐实**。

### 修法

在 `AIPanel.tsx:578` 的渲染判据加**语义哨兵**：仅当 `res.old` 非空**或者**事件显式携带
「这是新文件」标记时才渲染 `DiffReviewCard`；`old:''` 且来自 `flushPending` 兜底 ⇒ 退回
纯内容卡（`diffReview.ts:13` 的注释「old 缺席＝没有审阅面」本来就是这么写的，只是没实现）。
**不要**改 translator 的 `old:''` 三态——`opencodeBridge.test.ts:71-94` 钉死了 diff 未至/新文件/
跨轮重置三态，改它会破坏证人。

---

## G-3【设计确认·别改坏】这几处是真踩坑后的正确设计

- `DiffReviewCard.tsx:67-69`：baseline 住 ref 不住 state（r424 真机实锤的连点闭包问题）——
  思路对，G-1 只是 reindex 没配套。
- `diffReview.ts:62-64` + `:76-87`：`revertHunk` 按 jsdiff 段序合成而非按行号剪贴（diff 后行号
  已漂移）——正确。
- `DiffReviewCard.tsx:5-8`：写回前现读盘对质（AI 写后又被改 ⇒ 整组停用），写回走
  `writeTextFile(snapshot=true)`，删档走 `deletePath`（回收站）——退路设计完整。
- `diffReview.ts:98-100`：纯逻辑层只交字节数不拼人话，句子归卡层 `t()`——
  避免了「宿主拼人话切英文不翻译」那族问题（G-2 的假陈述是判据问题，不是这层的问题）。
- `diffReview.ts:137-144`：审批 diff 预览的 200 行渲染帽 + `clipFlatDiff` 明示 hidden 行数
  ——呈现不全必明示，符合大厂 agent 产品的诚实边界。

---

## 本册更正

- **更正上批 34 的 P0-1 前提**：上批说「`AIPanel:137` 凭空造 `old:''`」——错。
  `sidecar/opencode-agent.mjs:175-177/275-281` 确实生产 `old:''`，是三态之一。
  **但病仍在、机理不同**：空串照过 `:578` 的形状闸，被 `reviewShape` 读成「全新文件」
  ⇒ 渲染删档按钮（G-2）。修法在前端判据，不动 translator。

---

## 边界

- 静态只读审查，未跑真机。G-1 用真实 `diff` 包逐字复刻纯逻辑实证；G-2 的「生产端发
  `old:''`」由测试证人 + sidecar 源码坐实，「删档按钮被渲染」由源码链路坐实，
  「条件性真误删」**标为待复现**，未写成已发生。
- 没有改任何产品文件，也没有碰审查代理正在写的 shared/*.json / protocol.rs / mcpserver.rs /
  extension/src / docs 滚动账。
