# 60 · R513 施工——ChatPanel 休眠脸族：F21/F22（15 号档甲 P3 批五）

> 施工第三十一刀（wb-found 60 号档）· 2026-11-19。
> 轮令＝zcode-found 15 号档 P3 存量批五（ChatPanel 休眠脸两颗一批）：
> F21（run 不可停、卸载不退订——关浮球放跑）→ F22（事件面对表落后·休眠 rot——
> cast 缺 opencode＋三分支全盲）。一提交（`3728c37`），十四刀变异全红全还原净。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R513 修了什么？ | 15 号档甲 P3 批五**两颗**：F21（runCtlRef 每轮新起 AbortController＋ctl.signal 进 host.run 第 4 参＋stopRun()＝abort 后真杀尽 desktopAgentAbort 三态 race＋⏹ 停止钮＋卸载即停＋⏹ 已停止收场行）＋F22（共用翻译件 agentEventLines.ts——两脸一份真源；cast 改 AgentBackend 真型；tool_use/approval/done 三分支补齐；顺刀 flush() 治工具边界丢字；AIPanel 三臂改接共用件） |
| 提交 | `3728c37`（F21/F22 一批，六文件 +214/−14，新册 chatPanelDormant.test.ts 10 案；aiPanelPolish ① 钉随刀改口） |
| 尺怎么落的？ | ①-③ 共用件行为级（errorLine 兜底／approvalPointerLine 尾换行＋title 缺席落 tool／doneFailureLine exitCode 闸——i18n 恒等 mock）＋④-⑥ F21 源码钉（signal 传参／停止钮＋卸载即停／三态 race＋诊断线＋⏹ 脸）＋⑦ cast 钉＋⑧ 三分支＋flush 钉＋⑨ i18n 新键钉＋⑩ AIPanel 两臂接线钉（④-⑩ 含 not-contains 反抄句钉：「等待审批：{title}」内联句与旧 cast 字面量） |
| 变异验证？ | **十四刀全红全还原净**：MUT-F21A（摘 signal 传参→④红）/B（摘停止钮→⑤红）/C（摘卸载 effect→⑤红）/D（stopRun 退裸 abort→⑥红）/E（摘 ⏹ 收场行→⑥红）、MUT-F22A（cast 退旧字面量→⑦红）/B（摘 tool_use 分支→⑧红）/C（摘 approval 分支→⑧红）/D（摘 done 分支→⑧红）/E（AIPanel approval 臂退内联→⑩红）/F（doneFailureLine 摘 exitCode 闸→③红）/G（errorLine 摘兜底→①红）、MUT-flush（flush 退旧形丢字→⑧红）、MUT-i18n（摘 en 键→⑨红＋i18n 完备闸红——双红） |
| 终验？ | cargo **462/0/1**（零 Rust 改动封印）＋vitest **255 册 2976/2976**（R512 基线 2966，+1 册 +10 案；首跑 userTools/mcpBridge 4 红＝全量负载时敏抖动，隔离重跑 100/100 绿、全量重跑净绿收账）＋web tsc 0＋ext tsc 0＋api:doc 零漂移 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| F21 | host.run 不传 abortSignal、订阅只在 done/error 摘——停止无柄、关浮球（卸载）＝闭包滞留到轮终（F10 悬挂则滞留到关窗）；本面板无线程持久化（重开即白纸），关门放跑＝这轮输出永久无头（F1 同款病） | `runCtlRef = useRef<AbortController \| null>(null)` 每轮新起＋`}, undefined, ctl.signal)` 进 host.run 第 4 参（停止/卸载当场摘订阅＋resolve ⛔ 悬挂到轮终）；`stopRun()`＝先 `ctl.abort()`（那拍起迟发事件不再进流）再真杀尽 desktopAgentAbort 三态 race（killed/no-channel/timeout，2s 帽⛔ 挂住收尾）＋`console.debug('[ai] agent_oc_abort 回执非真杀：', outcome)`（AIPanel 同句同帽）；busy 亮 ⏹ 停止钮；`useEffect(() => () => { void stopRun(); }, [])` 卸载即停；轮终 aborted＝⏹ 已停止收场行（停了不是失败了；AIPanel ⏹ 徽章同句同键） | ④-⑥ 源码钉；MUT-F21A/B/C/D/E 五刀 |
| F22 | cast `id as 'mock'\|'aider'\|'claude'` 缺 'opencode'（名册有、类型没有＝说谎的窄化）；tool_use/approval/done 三分支全盲（调了工具无行、审批无指路、失败轮零文案）——「两脸同源」注成空话；顺刀病理：旧形工具边界 `buf = ''` 直接蒸发 agent 先说的话（AIPanel parts 全保留，行面没理由丢字） | 新共用件 src/app/agentEventLines.ts——errorLine（`⚠ ${e.message ?? 'agent error'}` 兜底 ⛔ 渲染「⚠ undefined」）／approvalPointerLine（指路句＋尾 `\n`＝AIPanel 分行语义、ChatPanel pre-wrap 行尾换行不可见零代价）／doneFailureLine（`exitCode !== 0 && e.message` 才有字否则 null ⛔ 编一句冒充）；ChatPanel：cast 改 `id as AgentBackend`＋三分支补齐（句子主人＝共用件 ⛔ 内联抄句；未知 type 静默落过两脸同口径）＋flush() 流内增量落账；AIPanel error/approval/done 三臂改接共用件（句子搬家非语义变更）；en.ts 新键「调用工具 {tool}…」 | ①-③ 行为级＋④-⑩ 接线钉（⑦ cast／⑧ 三分支＋flush／⑩ AIPanel 两臂）；MUT-F22A-G 七刀＋flush/i18n 两刀 |

## 2. 设计权衡（本批特有）

- **共用件抽取面只抽「两脸字面同句」三句**：error/approval/done 三句两脸同文（尾 `\n`
  归共用件——AIPanel 分行语义、ChatPanel pre-wrap 零代价）；tool_use（⚙ 行面独有 emoji
  面）/shell（`$ command` 终端面）/file_edit（✎ 行面）是 ChatPanel 行面独有句——留内联。
  抽多了＝为抽象而抽象（AIPanel 卡面根本不产这三句）；抽少了＝分叉照旧。三句恰是两脸
  都要、且已分叉过的那三句。
- **F21 卸载即停（关浮球＝停轮）**：ChatPanel 无线程持久化——重开即白纸，关门放跑的
  输出**没有地方可看**（F1 同款病：跑完落闭包死账）。真杀尽 desktopAgentAbort（opencode
  臂）；claude/aider/mock 臂无杀通道＝只停显示（AIPanel 停止钮同款在册局限，⛔ 本批越界
  发明杀通道）。
- **stopRun 顺序＝先 abort 再等真杀回执**：abort 那拍起迟发事件不再进流（订阅摘了），
  desktopAgentAbort 是后端真杀——两件事一前一后不是二选一。AIPanel 同句同帽（2s）同
  诊断线，两脸修法对齐「同源」注。
- **error 兜底兜住 ChatPanel 旧病**：旧形 `⚠ ${e.message}` message 缺席渲染「⚠
  undefined」——共用件 `?? 'agent error'` 兜底同治两脸（AIPanel 旧形同病）。
- **flush 顺刀（工具边界丢字）**：旧形 shell/file_edit/error 分支 `buf = ''` 直接蒸发
  agent 先说的话——「先说一段再调工具」是 opencode 常态叙事流，那段话蒸发＝叙事断头。
  AIPanel parts 数组全保留，行面 buf 没理由单方面丢。flush() ＝落账再清，三分支＋收口
  四站同源。
- **改尺也是尺（沿用）**：aiPanelPolish ① 钉随刀改口（error 臂内联钉退役→
  `text: \`${errorLine(e)}\\n\``——一钉一主，语义没变、句子搬家）；r423 真机档只注
  ChatPanel 节奏不改；tauriMirror ChatPanel 四钉（speaker/configure/bridgeStatus/
  no-'AI:'）零触碰。

## 3. 残余与边界（诚实账）

- **R2/R23 真机一发双证挂起**（承 56/57/58/59 号档）：本机无 claude/opencode CLI——文档级
  闭合在案。
- **F21 杀通道边界**：desktopAgentAbort 只真杀 opencode 臂（agent_oc_abort）；claude/aider/
  mock 臂停止＝abort 摘订阅（显示停、进程自然跑完）——AIPanel 停止钮同款在册局限，两脸
  同口径。停止钮 title/收场行均不承诺「已杀进程」。
- **F22 分支粒度**：done 分支只在失败轮有字（doneFailureLine null＝成功轮静默）——
  ChatPanel 无「轮次摘要」卡面（usage/cost 不渲染），对齐 AIPanel done 收口防御的
  「文案缺席另给收口句」不由共用件代劳（档内注：⛔ 编一句冒充）。
- **i18n 恒等 mock 的占位符口径**（沿用）：chatPanelDormant ② 案断言只能咬键面子串
  （「等待审批：」），`{title}` 插值形不 mock——占位符语义归真 i18n 管辖，本册只钉
  句子主人与形状。
- 15 号档甲剩余未收：F16/F17/F23；乙剩余：R3-R13/R15（P3 存量）、R9（watchdog
  处方细化）、R18（设计注·A12 扩展位，非缺陷）。
- 本批零契约漂移：api:doc 闸每提交照跑零漂移；AgentEvent 契约零改动（三分支用既有
  事件面，⛔ 新事件类型）。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **462/0/1** | 平（零 Rust 改动——跑作封印） |
| vitest | **255 册 2976/2976** | R512 基线 2966 → **+10**（新册 chatPanelDormant 10 案） |
| web tsc | 0 | 平 |
| extension typecheck | 0 | 平 |
| api:doc | 零漂移 | 平 |
