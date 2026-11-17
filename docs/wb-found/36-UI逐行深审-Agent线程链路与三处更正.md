# 36 · UI 逐行深审：Agent 线程链路与三处更正

> 2026-11-16，用户连续两次指出「仍不深入／分析过快」。本轮改变方法：
> **不靠分路摘要，主审自己逐行读完 `AIPanel.tsx`(749 行)、`agentHost.ts`(150 行)、
> `threadStore.ts`(102 行)、`threadStore.test.ts`(85 行)、`diffReview.ts`、`DiffReviewCard.tsx`，
> 并下钻 assistant-ui 的 `local-thread-runtime-core.js` 到 `_chainHistoryWrite`/`_persistSettled` 实现**，
> 再用最小脚本实证。每个结论都追到"是否真会被触发"才写。
>
> 产品代码零修改；只写本报告到新编号文件，未碰代理滚动中的 README/CHANGELOG。

---

## 0. 先更正前两批的三处判断（这是本轮最重要的产出）

深入的价值首先体现在**敢于撤回自己的结论**。以下三条前两批写过，本轮逐行读后必须改：

### 更正① 上批 `34` P0-1「凭空造 old 字段」——**前提错了，但病还在**

- 上批说「`AIPanel.tsx:137` 凭空造 `old:''`，事件只带新内容」。**错**。
- 生产端是有的：`opencodeBridge.test.ts:71-93` 明确钉了 translator 的行为——
  edit+diff 到齐时发 `old:'module top;'`；**diff 未至时故意发 `old:''`**，
  注释写「诚实内容卡——⛔ 伪造 diff」；`:524-536` 还钉了 resetRound 后 old 必须空。
  即 `old:''` 是**有意的三态之一**（真新文件 / diff 没到 / 跨轮重置），不是前端捏造。
- **但病仍成立，只是机理不同**：`AIPanel.tsx:578` 的判据是
  `typeof res.old === 'string' && typeof res.content === 'string' && 总长<=200000`——
  **空串照样满足**，于是 `DiffReviewCard.tsx:128-135` 把 `oldText===''` 渲染成
  「全新文件（N 块）」并给「丢弃这份新文件」钮，`:107-113` 走 `bridgeDeletePath(path)`。
- 结果：**diff 没赶上 / 跨轮重置的那一次 edit**，界面给出删档按钮。
  而 translator 原意恰恰是"这时只出内容卡、不画 diff"。`diffReview.ts:12-13` 的头注
  「old 缺席＝没有审阅面」被前端这个判据 circumvent 了。
- **正确修法**：区分「`old` 键缺席」与「`old===''`」。 translator 既然用空串表达"没有旧文"，
  审阅面就要显式排除它：`AIPanel.tsx:578` 加 `res.old.length > 0`（或传 `old===undefined` 哨兵），
  否则 `old:''` 只出内容卡。⛔ 照上批说的去改 translator——那会破坏 `opencodeBridge.test.ts` 的三态。

### 更正② 上批 `35`「双壳令牌未守卫」——**确认是误报**（本轮补上入口证据）

上批 `35` §0 已撤，本轮再次确认：`src/app/main.tsx:1-2,21` 是桌面壳唯一入口且
`installThemeTokens()`；`StatusBar/BottomPanel/IdeShell/AIPanel` 全在这个入口下，
扩展壳走 `index.html`(canvas/main.tsx) / `doc.html`(doc/main.tsx)，不挂这些组件。结论不变。

### 更正③ 我自己在上一轮回复里说「找到一处数据丢失 bug」——**抢跑，未坐实就下结论**

读完 runtime 后，那个判断被限定成**条件性竞态**（见 §1），不是"必然丢"。
这里明确撤回"必然数据丢失"的措辞。

---

## 1. 本轮真坐实的问题：AI 线程持久化的条件性丢写

### 1.1 代码事实

`src/app/threadStore.ts:63-71`：

```ts
const upsert = async (item) => {
  const s = read();              // ← 同步读 localStorage，拿到快照
  const root = await rootOf();   // ← await 让出事件循环
  const messages = (s?.repo.messages ?? []).filter(...)  // ← 用的是旧快照
  messages.push(item);
  write({ root, repo: { headId, messages } });            // ← 整份覆盖
};
```

`delete()`（`:81-91`）同构：`read()` 在 `await` 前，写回用旧快照。这是典型
**read–await–write 竞态**：两个写操作若在 `await` 处交错，后写的那份带着旧快照，
先写的结果被整份覆盖。

### 1.2 是否真会并发？——追到 assistant-ui 实现

`node_modules/.pnpm/@assistant-ui+core@.../dist/runtimes/local/local-thread-runtime-core.js`：

- `:127-163 _chainHistoryWrite(id, write)`：串行化键是 **message.id**（`:149 pending = this._historyWrites.get(id)`）。
  ⇒ **同一条消息的多次 update 安全**，不同消息之间**不排队**。
- `:605` 新消息 append、`:603` 父消息 settledWrite、`:610` `Promise.all([settledWrite, messageWrite])`
  ——**一条新消息落盘时，父消息的 update 与子消息的 append 是并行发出的，两个不同 id**。
  这正是本产品最高频的路径：用户发话（user append）→ agent 回复（assistant append）。
- `:111-125 _writeHistory` 只做 try/catch，无串行。

### 1.3 实证

最小脚本复刻 `rootOf()` 异步 + `upsert` 的 read/await/write 时序：

```
首次 rootOf 未缓存、两分支并发: {"messages":["a1"]}          <- 期望 ["u1","a1"]，丢了 u1
已缓存 root、两分支并发:        {"messages":["seed","a1"]}    <- 期望 ["seed","u1","a1"]，丢了 u1
同 id 两次 update:              {"messages":["m"]}            <- 正确（runtime 已串行）
```

### 1.4 触发条件与边界（⛔ 夸大成"必然丢"）

必须同时满足：① 两条**不同 id** 的写入重叠；② 重叠期 `rootOf()` 尚未 resolve
（面板生命周期内首轮时 `bridgeStatus()` 真在飞；`cachedRoot` 填充后 `await` 仍让出微任务，
概率大幅降低但非零）。`rootOf` 缓存后窗口很窄，所以这更像"偶发丢一条历史消息"，
不是"每次都丢"。但后果是**用户以为会话还在、刷新后少一条**，与 `threadStore.ts:6-8`
立的「关窗重开原样灌回」承诺直接冲突。

### 1.5 修法

把 read 挪到 await **之后**，或对写操作整体加队列：

```ts
const upsert = async (item) => {
  const root = await rootOf();     // 先等唯一异步
  const s = read();                // 再读最新快照
  ...
};
```

`delete()` 同样调整。`saveNow()`（`:92-96`）是同步全量写、本身无竞态，
但它读 `cachedRoot`——若 CheckpointDock 在 `load/append` 从未发生时就回滚
（`:76` 直接调 `saveNow`），`cachedRoot` 为 null 会**静默不写**；建议改为 `await rootOf()` 的异步版本。

### 1.6 测试缺口

`tests/unit/threadStore.test.ts:38-83` 四格全是 `await s.append(...)` **串行**，
`bridgeStatus` mock 又同步 resolve（`:10`），把竞态的两条件都消掉了 ⇒ 全绿也抓不到。
应补一格：可控延迟的 `bridgeStatus` + `Promise.all([append(u1), append(a1)])`。

---

## 2. 逐行读 AIPanel 后确认的另外两处真问题

### 2.1 停止分支与正常收口用两套不同的"在途卡结算"写法，其中一套会留下僵尸卡

`AIPanel.tsx:238-245`（abort 分支）：

```ts
for (const p of parts) {
  if (p.type === 'tool-call' && p.result === undefined) {
    const w = p as { result?: unknown; isPreliminary?: boolean };
    w.result = {...};            // 就地改已交付对象的引用
    w.isPreliminary = false;
  }
}
dead = true;
return;                          // ← 直接返回
```

`AIPanel.tsx:251-260`（正常收口）：

```ts
await done;
for (let i = 0; i < parts.length; i++) {
  if (...result === undefined) parts[i] = { ...p, result: {...}, isPreliminary: false };  // 替换元素
}
if (parts.length === 0) parts.push({ type:'text', text: t('（这轮没有输出。）') });
yield { ... status complete };
```

问题在 abort 分支 `return`（`:247`）之后：**`await done`（`:251`）永不执行**。
而 `done`（`:202-218`）是 `.run().then/.catch`——订阅 `off()` 只在这个 Promise 的
then/catch 里发生（`agentHost.ts:123-128`）。对**非 opencode 后端**（mock/aider/claude，
头注 `:28-29` 明说没有 abort 通道、只停显示），子进程照旧跑完并继续发事件，
但因为 `dead=true`（`:246`）事件被 `:205` 丢弃，`done` 的 settle 又要等子进程自然结束——
这期间订阅一直挂着。**表现**：StoppedBadge 说"已停止"（`:608-629`），进程却还在跑，
屏上已停止而实际在写盘。头注诚实承认了"只停显示"，但**没有把"进程仍在写"这件事告诉你**。

**修法**：abort 分支 `return` 前 `void done`（别丢 Promise），并在 `AgentHost.run` 加
`AbortSignal` 支持，abort 时 `off()` + settle，让"停止"对两臂语义一致，或至少在
StoppedBadge 的 title 里把"进程照旧跑完"从 tooltip 提到屏面。

### 2.2 `applyModel()` 被 Enter 与 blur 双触发

`AIPanel.tsx:440-442`：

```tsx
onBlur={() => void applyModel()}
onKeyDown={(e) => { if (e.key === 'Enter') void applyModel(); }}
```

按 Enter 时 `applyModel()` 触发一次，随后 input 失焦又触发第二次 ⇒ 两次 `agentConfig` RPC
（`:366-374`），两次 `flashNote`，两次 refresh。这个上批 P2 提过，本轮逐行确认属实，
且 `:441` 的 `onBlur` 还会把"用户只是点了别处"误当成"确认改模型"——VS Code Settings
的输入框不会这样，它要么失焦提交、要么 Enter 提交，二选一。

**修法**：Enter 分支 `e.preventDefault(); (e.target as HTMLInputElement).blur()`，只让 blur 提交；
并用 `useRef` 记录已提交的 draft 值，避免 blur 重复。

---

## 3. 本轮确认"做得对、别改坏"的细节（逐行读出来的）

1. **`threadStore.ts:66` 的根守卫**：`if (!root) return`——`rootOf()` 读不到工程根时
   ⛔ 写一颗没归属的档；`:76` load 时根不符诚实清空。这个设计对"换根误灌线程"很关键。
2. **`threadStore.ts:52-54` 坏档当没有**、`:58-61` 写失败只 warning 不炸面板——失败分脸纪律到位。
3. **`agentHost.ts:109-112 acceptsRunEvent`**：只收本轮 sid，唯一例外是**空 sid 的 error**
   （sidecar 启动期夭折、天然无 sid），注释把为什么放行、为什么 text 型空 sid 仍丢
   讲得很清楚，且有 `agentHostFilter.test.ts` 反向自证钉。这是"为了说真话而有意放宽"的范例。
4. **`AIPanel.tsx:189-191 dead` 旗**：轮次死亡后迟发事件一律不收，注释点名"垂死进程/
   管道缓冲里的迟发 tool_use 落进共享 parts＝没人再折它＝新僵尸卡"——这是真踩过坑才写得出的。
5. **`AIPanel.tsx:234-243` 就地改对象引用**：abort 后 yield 被 runtime 丢弃，
   但已交付的 content 数组与 `parts` 共享元素引用，所以就地改才能让屏上那张卡从
   "运行中"变成"这一轮在结果回来前就结束了"。注释还标了"破例走显式可变视图"。
6. **`diffReview.ts:5-10`** 把"AI 改动已落盘、审阅是事后裁决、现文不符拒动"讲透，
   这是大厂 agent 产品该有的权力边界。

---

## 4. 边界

- 静态只读 + 最小脚本实证，**未跑项目测试、未改产品文件**；结论基于 2026-11-16 21:xx 工作树。
- §1 是**条件性竞态**：触发窗口窄，我用脚本复刻证明机理，但**未在真机复现丢消息**；
  接手者应先按 §1.6 补测试/真机复现，再定级。
- §2.1 的"进程仍在写"依赖后端是否发 done/error，非 opencode 臂应真机确认。
- 代理活动持续中，行号可能漂移；复核以符号名 + 上下文为准。
