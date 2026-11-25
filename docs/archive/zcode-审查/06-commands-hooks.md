# 审查⑥：前端命令注册表与 hooks（只读深度审查）

- 审查快照：分支 `agent` · HEAD `c898510`；工作树含在岗代理在途改动（见「〇」节如实分列）
- 口径：绝对只读；全部结论盘上现读，行号可直接 `grep` 复现
- 复报线：`docs/zcode-found/01-frontend-shell-canvas.md` 的 20 条与 `03-infra-bridge.md` 全部不再立条；交叉处只注「在册」并补未覆盖面
- **总计新账 7 条：P0 × 0，P1 × 1（在册移交未接线，本轮补病形），P2 × 6**

## 〇、快照/覆盖/边界

### 在途改动核对（工作树 M 文件，如实分列）

| 盘上文件 | 内容 | 判定 |
|---|---|---|
| `M src/app/Home.tsx` | 01-P1-3 的修复：`createDoc` busy 复位挪进 `finally`（diff +6/-1） | 与 01 报告一致，未引入新病 |
| `M src/app/TerminalPanel.tsx` | 01-P1-1 的修复：drain 循环回包守卫补 `idRef.current !== id`（diff +5/-1，:213） | 同上 |
| `M src/app/projectSymbols.ts` | 01-P1-2 的**台账半**修复：`ensureSymbolIndex` 失败清 `inflight`（diff +6，:55-60） | 同上；注意 01-P1-2 还有**错误脸半**未动（`IdeShell.tsx:2256-2276` gotoSymbolInWorkspace 无 catch、`IdeShell.tsx:2954-2957` palette 的 loadWorkspaceSymbols 臂无 catch、`CommandPalette.tsx:161-167` wsIdx 收端无 catch）——本轮不另立条，只钉账：见下行走树半修复后拒单面已大收窄，但收端仍无脸 |
| `M src/app/quickOpen.ts` | 01-P1-2 的**走树半**修复（审查中途在岗代理落盘）：`Promise.all(wave.map((dir) => listChildren(dir).catch(() => null)))`＋空回包跳过（diff +5/-1） | 防毒化方向对；但**新代价在案**：单目录失败只跳过那一支，`truncatedReason` 没有任何一旗被立（failed ≠ 'entries'/'depth'）——盘上结果缺了一支却报 `done:true, truncated:false`，与本文件头注「⛔ 把没盘完演成没有更多」的纪律正面相抵。建议给失败支立一颗独立旗（如 `'failedDirs'`）让 `truncatedReason` 说出口，或至少复用 entriesSkipped |
| `M src-tauri/src/agent.rs`／`protocol.rs` | 02-N3 快照族链接闸家族（R458） | 不在本轮范围（02 在册） |

### 覆盖（逐文件深读）

- `src/app/commands/`：registry.ts / definitions.ts（78 颗命令逐一过）/ keybindings.ts / index.ts
- `src/hooks/`：useSnapshots.ts / useTransientNote.ts / useVscodeTheme.ts（含两个消费方 DocApp:143 / CanvasApp:201 与 SnapshotDialog 的闸）
- `src/app/` 台账：navHistory / closeGuard / notice / noticeService / quickOpen / projectSymbols / externalChange / openWindowDecision / bindingMenu（+调用方 ExplorerOps bindingGo）/ termSession / termSessions / workbenchFocus / workbenchContextReport / paletteMru / userKeymap / ideBus / editorGroups / zenMode（isDoubleEsc）
- UI 消费面：IdeShell 的 ctx 构造（:2196-2412）＋全局 keydown（:2417-2429）＋三处 window keydown（SourcePanel Ctrl+S :820-829、zen Esc Esc :1621-1631、MRU Ctrl+Tab :1633-1659）；TitleBar（ctx 投影 :142-143、menuAccessKey :64-70）；StatusBar 全件；CommandPalette 全文；TerminalPanel 全文（token 断链病形）；CanvasApp:292 / SandboxCanvas:313 两处 onCanvasCmd 收端；quickInputService 全文（closeGuard/命令流的依赖面）
- 交叉：`src-tauri/src/term.rs`（token 机制 ：84-86/:402-414/五臂 own_session）＋ `src/lib/host/desktop.ts`（:394-440 term 桥）＋ 99a9b8b2 提交文（移交注记）

### 边界（未做/浅读）

- 未做：真机起窗、pnpm test（任务令 ⛔）；未追 Monaco 侧键位表全量（scope:'local' 的判定采信 definitions.ts 注释的「内建绑定实读」）
- 浅读：quickInputService 只审到「只 resolve 不 reject＋队列单例」的调用契约层（未审 QuickInputLayer 皮）；`IdeShell.tsx` 只下到命令消费面相关行（01 已深读其余）

---

## 一、P1（在册移交未接线，本轮从 hooks/状态机角度补病形）

### 1. 终端 token 断链的前端半——六条腿全断，其中四张脸移交注没说

- **在册定性**：99a9b8b2（RT-32②）宿主侧上了归属凭证，提交文明确「移交前端线：desktop.ts TermOpenReceipt 加 token＋bridgeTerm* 各 op 带 token＋TerminalPanel 存/带」并自注「接线前终端面板读/写被拒＝预期破窗」。前端半至今未动：`desktop.ts` 全文零 token，`TermOpenReceipt`（`src/lib/host/desktop.ts:396`）不含 token，五颗桥（:412 write/:416 read/:420 resize/:424 close/:438 interrupt）全不带 token。Rust 侧 `term.rs:402-411` `own_session` 对 write/read/resize/close/interrupt 五臂全部要凭证（:457/:487/:501/:517/:552），缺＝`NOT_APPROVED`。
- **基本病形（移交注已知）**：开成功（open 臂不查 token，term.rs:427-449）→ 第一枪 read 即拒 → 面板 `phase:'dead'`（`TerminalPanel.tsx:289-294` boot catch）。终端功能在 `terminal.enabled` 开启后整体不可用。
- **本轮补出的四张新脸（移交注的「预期破窗」没说的）**：
  1. **closeSession 把 NOT_APPROVED 当 NOT_FOUND 的同义词＝孤儿 shell＋用户被骗**：`TerminalPanel.tsx:382` `await bridgeTermClose(id).catch(() => { /* 不在册＝NOT_FOUND 真话——本地已清，算同义 */ })`——注释的前提已假，实际拒码恒为 NOT_APPROVED；catch 后本地照样 `rtRef.delete`＋摘 tab（:383-385）。后果＝**宿主真 shell（可能正跑 build）继续活着**，tab 却消失了；用户以为杀掉了，实际占着 `TERM_SESSION_CAP=8`（term.rs:35）的一颗槽直到 app 重启。
  2. **newSession/respawnGhost 的错误永不上屏＋tab 假活**：`newSession`（:354-366）里 `bridgeTermOpen` 成功（真 shell 已 spawn）、`attach` 的 read 拒单后 `setErr(why(e))`——但 `err` 只在 `phase === 'dead'` 渲染（:477-482），此时 phase 仍是 `'ready'` ⇒ **err 是个永远看不见的 state**；tab 已进 `tabs`（:361），点它走 `switchTo`（:340-351）——`switchTo` 无 try/catch，onClick `void switchTo(m.id)`（:426）＝unhandled rejection，屏面纹丝不动。respawnGhost（:395-405）同形。
  3. **boot 死态无重试路，且每轮 boot 泄一颗真 shell**：死态门脸（:477-482）只有图标＋文案，没有按钮（重试钮只长在 `'gated'` 门脸 :472）；boot effect deps `[bootTick, root]`（:306）——`bootTick` 只有 `reopen()`（:408-413）能翻，而 `reopen` 只挂在 gated 门脸的「重试」钮上 ⇒ **dead 后本窗内无自愈路**（只能换根或重启）。更糟的是「名册空」路径（:277-284）先 `bridgeTermOpen`（成功、真 shell 落地）后 `attach`（拒）——每次触发 boot 都泄一颗宿主 shell；连续换根/重挂若干轮后 CAP 塞满，此后 open 恒 `TOO_MANY`。
  4. **「窗口重载＝真会话全在、标题照贴」的设计承诺在凭证制下不可达，旧会话永锁**：`termSessions.ts` 持久档头注与 `term.rs:528` list 注（「凭证不在这颗回包里」）合起来读：token 只在 open 回包出现一次、前端没存（接线后就算存了也⛔ 该进 localStorage——凭证落盘本身是另一道题），窗口重载后 `restoreTabs` 把 list 里的 id 贴成活 tab，attach 必拒。且这些**重载前的会话从此无法 close**（close 也要凭证）＝本窗重启前既读不了也关不了，只能看着它们占帽。接线时要回答的设计缺口：重载语义要么「无凭证会话墓碑化」（进 ghosts 不进活 tab），要么宿主给「本页面的旧会话」一条回收通道——现状的 reconcile（`termSessions.ts:43-54` 把 list 行全当可 attach 的活会话）与凭证制正面矛盾。
- **附带过期契约**：`desktop.ts:398` `TermSessionRow { id; pid; cols; rows; exited }`——99a9b8b2 已把 list 瘦身成 `{id, exited[, emitted, supTotal]}`（term.rs:525-547），接口里 `pid/cols/rows` 三字段现在恒 undefined（消费方 reconcileTabs 只吃 id/exited 所以没炸，但类型在撒谎；`emitted/supTotal` 遥测两字段 TS 面反而没接）。
- **输入/中断腿的静默**（接线前）：onData 写腿 `.catch(() => {})`（`TerminalPanel.tsx:173`）、Ctrl+C interrupt 腿注释假设「NOT_FOUND/已退场」（:161）——实际恒 NOT_APPROVED，键击与中断全部无声蒸发；resize 腿同（:254）。
- **why**：移交线挂着不接，影响面虽被 `terminal.enabled` 默认关兜住，但四张新脸里两张（孤儿 shell、泄 shell）是**资源泄漏＋欺骗性 UI**，一张（永锁会话）是**接线时必须先裁决的设计矛盾**——不应等接线那批一起顺手修，closeSession 的假码同义与新门脸的路标要先钉进移交单。

---

## 二、P2（质量债，按影响排序）

### 2. `runCommand` 的错误脸只接同步 throw；ctx 的 async 腿自成无声空腔

- `src/app/commands/registry.ts:267-278`：`try { def.run(ctx) } catch` ——`def.run` 返回的 Promise 拒单不经过这里。IdeShell ctx（`src/app/IdeShell.tsx:2196-2410`）里 `void promise()` 系列腿的 rejection 全部绕过 error notice，直接 unhandled rejection：
  - **最实的一颗**：`newDoc`（:2226）`void bridgeNewDoc('circuit').then((r) => requestIdeOpen(...))` 无 catch——宿主拒单（盘满/根失效/桥断）＝palette 里点「新建电路文档」零反应。对照同窗的 `Home.tsx` 同颗（01-P1-3 在途修复已带 catch＋err 脸），同一件事两张脸只有一张有错误脸。
  - `saveAllEditors`（:2393-2396）`void saveAllDirty(...)`——`closeGuard.ts:196-209` 的批量算子对 `saveOne` 返回 false 有脸，对 `saveOne` **throw**（panel.focus/合成派发炸）无兜：一颗 throw＝整批静默中止，已存的颗数也没人念。
  - `windowControl`（:2409）`desktopInvoke('vvh_window_control', { op })` 无 catch——`desktopInvoke`（`desktop.ts:490-493`）在 Tauri 在场但命令缺席/拒单时 reject，无声；浏览器档回 `undefined` 无事。
  - `openProject`/`reopenProject`（:2205-2206）`void openProjectWindow().then(reportOpenWindow)` 无 catch——`openWindowDecision.ts` 内部兜了大头（loadWindowOpenModes :51-62 try/catch、swap 腿全包），残余面＝quickInput 层异常与 `desktopInvoke('vvh_open_project')` fire-and-forget（`openWindowDecision.ts:77/:129`，同样无 catch）。
- why：注册表的「审查修」注释自称「消费端三处⛔ 各写 try/catch 全收敛到这颗」——同步面确实收敛了，但 78 颗命令里所有 async 腿的契约实际是「各腿自理、自理欠账」。修法不必逐腿包：`runCommand` 兜一层 `Promise.resolve(def.run(ctx)).catch(...)`＋ctx 各腿补 `.catch`（newDoc 优先）。

### 3. 用户键位覆盖层与 TitleBar 菜单助记键是两本账——冲突账看不见注册表外的键，覆盖成 Alt+F/V＝一键两动作

- `src/app/TitleBar.tsx:64-70` `menuAccessKey`：Alt+F/Alt+V 开 file/view 菜单，window keydown 常挂（:118-130，`preventDefault` 先行）——这颗键**不进命令注册表**，`detectConflicts`（registry.ts:190-205）与 `userKeymap.conflictsWith` 的冲突账都只扫注册表名册。
- 后果：键位页（B63）给任意命令绑 `Alt+F`（`setKeybindingOverride` 不拦，registry.ts:249 覆盖赢默认）后，Alt+F 同时触发菜单开启（TitleBar :119-130）与命令执行（IdeShell :2417-2429 全局 handler）——`preventDefault` 挡不住两颗都在 window 层的真监听。
- why：R422 收编时「第四份 if 链」的说法对命令成立，对菜单助记键不成立——它是注册表外的第二键位真源。最小修＝menuAccessKey 纳入冲突账（或 userKeymap 拒绑 Alt+F/Alt+V 并在页上说明）。

### 4. useVscodeTheme：首拍 `data-theme` 缺席（首画一帧默认 token）＋ theme 每翻面拆挂重挂 observer

- `src/hooks/useVscodeTheme.ts:14-23`：`data-theme` 在 effect 里设（首画前一拍 documentElement 无该属性＝index.css 走缺省 token，深色档下可能闪浅）；effect deps `[theme]`——每次主题翻面 disconnect/reconnect MutationObserver（重挂窗口内 body class 再变＝丢一拍，概率极低但存在）。
- why：`theme` state 本身只是 observer 的回声（observer 回调里 `setTheme(t)` 触发 effect 重跑），effect 的实质工作（setAttribute＋observe）与 theme 值无关——deps 应为 `[]`（回调内现读），首拍设值可下沉到 useState 初始化旁（`typeof document !== 'undefined'` 守卫）。

### 5. navHistory 的勾态读数零消费——注释宣称的「UI 勾态」不存在

- `src/app/navHistory.ts:49-50` `canNavBack/canNavForward` 注释写「现读能不能退/进（UI 勾态／测试）」——全仓 grep 零消费（无导航钮，Alt+←/→ 纯键位路）。非死码（单测与调用方语义还用 `navBack` 返回值），但两颗导出目前是死导出；若后续补导航钮，注意台账是模块级变量，勾态要自己接 notify 通道（navHistory 没有订阅机制，`navBack` 跳过死格也不发拍）。
- why：与 01-P2-11 死导出家族同族，如实入账。

### 6. walkQuickOpenFiles 的深度帽判定在取包之后——帽边界一波白读 8 枪

- `src/app/quickOpen.ts:81-97`：`Promise.all(wave.map(listChildren))` 先取，`:89` 才判 `dir.split('/').length >= SCAN_DEPTH` 跳过——深度恰在帽上的目录照付一枪 RPC、取回即弃（帽外更深目录不入队所以只浪费这一层）。1 目录 1 枪的预算纪律在这层边界打折。
- why：把深度判定挪到入队时（父层收 dirs 时按段数滤）即可零成本；不影响正确性（truncatedReason='depth' 照报）。

### 7. closeGuard 的「30 秒」文案与常量硬耦合

- `src/app/closeGuard.ts:59/:84`：`QUICK_INPUT_IDLE_TIMEOUT_MS = 30_000` 与 warn 文案「另一个对话框 30 秒没回应…」各写各的——调常量不改文案＝对用户撒谎。同文件 `savePanelViaCtrlS` 的 5s/120s（:173-190）倒是常量化了，这处是漏网。
- why：一句话的事，属于「文案引常量」纪律的补漏（同族先例：QUICK_INPUT_WEDGE_CAP_MS 的文案就没写死数字）。

---

## 三、已核无新患（复核过，勿误修）

- **注册表核心**：原子注册（registry.ts:209-223 先验后落账）、三平台冲突检测＋priority 裁决、`resolveKeybinding` 对坏覆盖串的 try/catch 兜底（:252）——实。`whenKey` 分景＋priority 的运行时潜在死角（同键异 whenKey 同时为真时按注册序静默裁决）在现名册无实例（唯一 whenKey 的 project.reopen 没绑键），只作观察。
- **三路收口**：palette（index.ts:46）/菜单（registry.ts:301）/全局键（IdeShell.tsx:2425）全走 `runCommand`——MRU 记账口径唯一、同步异常统一 error notice——实。
- **ctx 无过期闭包**（清单第 4 项）：ctx 每渲染重建＋`ctxRef.current` 渲染期赋值（IdeShell.tsx:2411-2412），keydown [] 挂一次经 ref 现读；TitleBar 每渲染重投影（:142-143）、齿轮菜单走 ctxRef（:2713-2716）、openKeybindingsRef 渲染期赋值（:2185）——全实。
- **closeGuard**：串行 dialogQueue、quickInput 互斥（30s 兜底继续弹＋如实 warn）、保存腿 120s 楔死帽＋quickInput 在场时 deadline 延展、Tab 焦点陷阱、焦点归还前查 `document.contains`、`panelName` 前缀限位剥（防文件名合法含「● 」）——实（01 §三点过 30s 兜底为正面，本轮复核 120s 帽与延展逻辑同实）。
- **notice 双层**：service 去重键 text+severity（N2 修复在盘，:178-186）、action/sticky 重入只显式覆盖、挤帽优先非 sticky（:206-208）、action 快照守卫 no-op＋dismiss 摘捕获、历史账＋未读水位＋公开记账臂 `recordNoticeHistory`；渲染层逐 id 对齐、空栈 early-return 的残留节点由下一次非空 sync 的对账循环清（同一同步遍内，无可见窗）——实。
- **externalChange**：纯判据三分、OS 错误码分类（`\b` 定界防 os error 21 串咬 os error 2）、FNV 指纹＋长度、ack 总线（`requestSourceReload` false → IdeShell:2245 warn）——实。
- **openWindowDecision**：取消语义（Esc＝整件事没发生）、三分诚实回退各说各话、swap 拒码映射（isSwapRejection 防「命令缺席」冒充换根失败）——实。
- **bindingMenu**：调用方统一 `bindingGo` catch（ExplorerOps.tsx:286-288）；`loadBindingData` 三读各自 catch 诚实回落——实。
- **termSessions 纯函数**（reconcile/persist/restore/activeAfterClose/dedupTitle）：去重/墓碑/活动位回落判据自洽——病在 token 层（见 P1-1），不在台账层。
- **workbenchFocus/workbenchContextReport**：键＝面板 id 现读 path、粘性焦点语义、reporter 防抖＋stop 清槽、StrictMode 双挂安全——实。
- **StatusBar**：五件订阅/退订齐、问题计数「读不出＝—」诚实降级（:64）、铃铛外点/Esc 关与徽章水位——实。
- **CommandPalette**：防抖落定、四手势首字符互斥、截断诚实注与走路同源（?? 链选路防两张嘴）、`#` 手势收端 live 旗——排序/重算税在 01-P2-6 在册，不再立。
- **hooks**：useTransientNote（重入重计时、卸载摘计时、holdNote 语义）；useSnapshots（restore 链序 beforeRestore→枪→onRestored→pull、`path()` 现读；hook 本体无重入门，但唯一 UI `SnapshotDialog.tsx:80` `disabled={busySeq !== null}` 盖住了双击）——实。
- **quickInputService**：只 resolve 不 reject（调用方 await 无炸面）、finishRequest 出队先 notify 后结算、showConfirm.update 已结算 no-op——实。
- **paletteMru/userKeymap**：坏档兜底、写不进＝内存仍生效——实。
- **换根清理链**（IdeShell.tsx:2040-2043）：clearNav＋mruClear＋invalidateSymbolIndex 同点齐发——实。
- **死命令盘点**：78 颗中无真死命令——palette 列全部非 hidden（listVisible 只滤 hidden＋when），hidden 三颗各有主人（paletteCommands/paletteFiles 有键位＋TitleBar 中框路；editor.save 的真拦截在 SourcePanel window keydown，是登记为冲突账的有意形差）。**重复语义**：无真重复——close 族与 TabMenu 共用 closePanels.ts（definitions.ts:143 注在案）、bindings.audit 与 ExplorerOps 右键「检查绑定完整性」是两域各管（画布域/文件域，规格 §8 在案有意形差）。
- **键位 vs Monaco 双触发防线**：scope:'local' 族（gotoSymbol/F8/fold/jumpToBracket/selectToBracket/editor.save）真拦截都留给 Monaco/局部监听，global 名册逐键核对无 Monaco 内建撞车——实。

## 四、复核方法自述

- 逐行深读范围见「覆盖」；78 颗命令的 run 逐颗过 `ctx` 臂＋错误脸。
- 交叉证据（token 断链）下到了 Rust 臂级与提交文移交注，前端桥/TerminalPanel/termSessions 三层对账。
- 未做真机与测试（任务令 ⛔）；01/03 在册 20+6 条全部先读后划线，新账 7 条均可 grep 复现。
