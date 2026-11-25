# 59 · R512 施工——AIPanel 杂项族：F5-F9（15 号档甲 P3 批四）

> 施工第三十刀（wb-found 59 号档）· 2026-11-19。
> 轮令＝zcode-found 15 号档 P3 存量批四（「AIPanel 杂项」组五颗同文件一批）：
> F5（合成 toolCallId 跨重启撞号）→ F6（停止回执恒报 killed——诊断线被打穿）→
> F7（blur 无变化也发 configure）→ F8（内容卡展开无体量帽——窄栏卡死）→
> F9（审批指路线永久残留）。一提交（`a93f200`），十五刀变异全红全还原净。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R512 修了什么？ | 15 号档甲 P3 批四**五颗**：F5（nextToolCallId＝tc+UUID——三合成站同源，计数器撞号退役）＋F6（desktopAgentAbort 三态归一——桥缺席/失败＝false，「回执非真杀」诊断线复活）＋F7（blur dirty-check 对 status 真值——无变化不发）＋F8（EXPAND_RENDER_CAP=200000 同帽＋诚实截断句）＋F9（结算广播 onApprovalSettled＋指路线入账＋结算翻脸／killed 按拒翻转／两处退订） |
| 提交 | `a93f200`（F5-F9 一批，九文件 +500/−9，新册 aiPanelMisc.test.ts 19 案；四册 adapter 测试 mock 补 desktopAgentAbort） |
| 尺怎么落的？ | F5 四案（tool_use/shell/file_edit 三臂 UUID 形状＋randomUUID 不可用兜底）＋F6 三案行为级（停止＝desktopAgentAbort 一发＋desktopInvoke 退役／回执 false＝诊断线 no-channel 响／true＝静默）＋F9 五案行为级（结算翻脸不追加／收口退订 count 归零／killed 就地翻按拒／no-channel 不翻 ⛔ 谎称已结算／结算销账不覆盖）＋源码钉五案（F6 函数体切片钉、F7 dirty-check、F8 帽三件、F9 两端接线、退订 count==2）＋i18n 一案 |
| 变异验证？ | **十五刀全红全还原净**：MUT-F5A（tool_use 臂退旧形→①④红）/B（摘兜底→④红）、MUT-F6A（AIPanel 退旧形→四案红）/B（缺通道 true→钉红）/C（catch true→**首跑假绿**——全文件正则被 desktopSetZoom 同形 `catch { return false; }` 顶缸；收紧钉＝函数体切片→红）、MUT-F7A（退旧形→钉红）、MUT-F8A（摘分支→钉红）/B（帽值漂移→钉红）、MUT-F9A（settle.ok 摘广播→接线钉红）/B（摘 lastResponse→接线钉红）/C（摘入账→①③⑤红）/D（摘收口退订→②红＋count 钉红）/D2+E（摘 killed 翻转块＋abort 退订→③红＋count 钉红）/F（翻转脱 killed 闸→④红）、MUT-i18n（摘 en 键→i18n 案红） |
| 终验？ | cargo **462/0/1**（零 Rust 改动封印）＋vitest **254 册 2966/2966**（R511 基线 2947，+1 册 +19 案）＋web tsc 0＋ext tsc 0＋api:doc 零漂移 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| F5 | 模块级 `let toolSeq = 0` 起计数、三个合成站 `tc${++toolSeq}`——重开窗从 0 重新发号，灌回历史带旧窗 tc1..tcN；现无症状（pendingToolIndex 配对只查本消息内），启用全局索引即串卡 | nextToolCallId()＝`tc`+crypto.randomUUID（非安全上下文退 `tc<base36 时间戳>-<随机>`——crashRecovery.ts:32 同款兜底）；三合成站（tool_use/shell/file_edit）同源；`tc` 前缀保留（「合成」与「事件自带」肉眼可分） | 三臂形状案＋兜底案；MUT-F5A/B 两刀 |
| F6 | `desktopInvoke('agent_oc_abort').then(() => true)`——desktopInvoke 桥缺席＝`Promise.resolve(undefined)`（desktop.ts:507 `??` 兜底），then 恒真＝outcome 恒 'killed'，`if (outcome !== 'killed') console.debug(…)` 诊断线永远不响（屏上无谎、诊断编了一个 killed） | desktop.ts 新增 `desktopAgentAbort(): Promise<boolean>`——判据在通道本身：invoke 面不在＝false／invoke 失败＝false／resolve＝true；`__TAURI__` 只许这颗主人摸（R166 纪律；desktopSetZoom 先例：专用桌面操作收口具名函数）；AIPanel `abortRef.p ??= desktopAgentAbort()` | 三案行为级＋函数体切片钉；MUT-F6A/B/C 三刀（C 刀揪出假绿——见 §2） |
| F7 | 模型框 `onBlur={() => void applyModel()}`——blur 无变化也发 configure＋status refresh（Enter 路 R497 36§2 已收敛，blur 路没收）＝纯噪声 | blur＝`if (modelDraft.trim() !== (agent?.model ?? '')) void applyModel()`——对 status 真值 dirty-check；失败重试不伤：configure 失败后 agent.model 没动，草稿仍异于它，再 blur 照发 | 源码钉；MUT-F7A 一刀 |
| F8 | AgentToolCard 内容卡：`maxHeight: expanded ? 'none' : 120`＋detail 全文——200KB 帽只守 DiffReviewCard（old+content 合计守卫）不守内容卡；5MB 级展开进 300px 窄栏 pre-wrap＝整面板卡死 | `EXPAND_RENDER_CAP = 200000`（同帽）＋`overCap = expanded && detail.length > EXPAND_RENDER_CAP` 分支：渲染头 200K 字＋诚实截断句（「──超 200KB 渲染帽：全文 {n} 字…」）；⛔ 静默截＝R376「展开全文变假全文」同款病；帽内＝全文照旧零回归 | 源码钉三件（帽值/分支/截断句键）；MUT-F8A/B 两刀 |
| F9 | applyAgentEvent approval 臂推 `⚠ 等待审批：{title}…` 指路线＝普通 text 块落盘存档；应答后无人回收——重开窗满屏过期指路（参照 Claude Code 审批卡随结算态翻转） | approvalClient：`onApprovalSettled` 结算广播（fire 点＝settle.ok——应答回执落地那拍，带 lastResponse 捕获；fail 不广播——失败脸下「还在等」仍是真话）。AIPanel：指路线入账（approvalLines：approvalId→parts 落位＋标题）；结算＝原位翻「✓ 审批已应答」脸（结算即 Map.delete 销账）；停止真杀成＝未答指路线就地翻「按拒绝结算」（approval.rs:292 agent_oc_abort 时 PENDING 全表 deny 真源；共享引用改写——aborted 后 ⛔ 再 yield，已交付帧的元素照得见）；没杀成＝照旧「等待审批」（⛔ 谎称已结算）；两处退订（abort 支＋收口支——每条收场路都摘订阅） | 五案行为级＋两端接线钉＋退订 count 钉；MUT-F9A/B/C/D/D2+E/F 七刀 |

## 2. 设计权衡（本批特有）

- **MUT-F6C 假绿实锤＝MUT-F14B 同型教训再现**：首钉 `expect(dskCode).toMatch(/catch\s*\{\s*return false;\s*\}/)`
  跑全文件正则——desktop.ts 别处（desktopSetZoom）有同形 `catch { return false; }` 顶缸，
  摘掉 desktopAgentAbort 的 catch 归一照绿。收紧＝函数体切片钉（indexOf 函数头→slice 500 字
  →正则只咬本函数）。**变异不止验红还照出假绿**——两批两现（R510 的 MUT-F14B 是首例），
  全文件级源码钉一律切片，进本档立规。
- **F6 为什么不是「修 desktopInvoke 的返回」**：desktopInvoke 的 `?? Promise.resolve(undefined)`
  是**通用垫底语义**（调用方只画给桌面壳、空档静默——R355 立项时的故意设计），桥缺席返回
  undefined 本身不是病；病在**回执消费端**拿「任意 resolve」当「真杀」。修消费端＝三态归一
  具名函数；改通用层＝为一家改全楼（其余 desktopInvoke 调用点〔vvh_recent_projects 等〕的
  空档静默语义会跟着漂）。
- **F7 判据选 agent.model 而不是「上次发的值」**：agent.model 是 status 真源（R497 起的纪律
  ——「当前值念 status.agent.model，⛔ 本地 state 冒充」），blur 对它 dirty-check 与回执刷新
  同源闭环；「上次发的值」要另立台账，失败路径（发了没成）还得退账——多一套状态多一处漂移。
  失败重试由「agent.model 没动」天然保住。
- **F9 翻在 settle.ok 而不是点钮那拍**：点钮＝钮全灭但回执未落地（R497 P0-2 的结算句柄语
  义），回执可能失败（桥死）——那时翻「已应答」是提前说谎。settle.ok＝应答真落地，指路线
  翻脸与浮卡收卡同一拍。fail 路浮卡转失败脸、桥侧等超时自拒——「还在等」对那颗仍是真话。
- **F9 结算即销账（Map.delete）**：停止翻转只碰真没答过的指路线——已结算的「✓ 已应答」脸
  ⛔ 被后到的 killed 翻转覆盖成「按拒绝结算」（一发审批两张收场脸）。⑤案钉死这条。
- **F5 撞号「现无症状」也修**：配对今天只查本消息内，但「跨重启撞号」是**形状层负债**（存档
  里已有 tc 前缀 id，任何未来按 id 建全局索引的消费〔React key/审计链/去重〕都会踩）。UUID
  一刀成本极低、退货风险零（等值配对不挑形状），属「拆引信」性质——⛔ 等「启用全局索引」
  那天连本带利。

## 3. 残余与边界（诚实账）

- **R2/R23 真机一发双证挂起**（承 56/57/58 号档）：本机无 claude/opencode CLI——文档级闭合在案。
- **F9 退订边界**：轮次收口（done/error）后退订——之后迟到的结算不翻已存档的指路线（存档
  里留「⚠ 等待审批」句）。接受：opencode 流里 done 在审批应答之后才来（agent 阻塞在
  permission 上），收口前未结算的审批＝后端超时自拒族（540s），指路线那句对那颗保持「还在
  等」不构成谎（超时自拒那一刻前端无事件——R163-C 协议在案）。
- **F8 虚拟化未做**：档内处方「同帽＋虚拟化」——同帽已落，行级虚拟化（只渲染可视行）留后
  续轮：帽内 200K pre-wrap 可渲染（一次性排版成本有界），帽上有明示截断句，卡死面已封；
  虚拟化是优化不是止血。15 号档 F8 销账注已注明。
- **F6 诊断语义**：VS Code 扩展壳本无 agent 臂（R344 摘除）——desktopAgentAbort 在扩展壳
  webview 返回 false＝「no-channel」诊断照发，这是**真话**（那壳确实没有可杀的通道）；桌面
  壳本地窗（Tauri 垫片 acquireVsCodeApi）才是 agent 的活壳——两壳分家语义不因本刀漂移。
- 15 号档甲剩余未收：F16/F17/F21/F22/F23；乙剩余：R3-R13/R15（P3 存量）、R9（watchdog
  处方细化）、R18（设计注·A12 扩展位，非缺陷）。
- 本批零契约漂移：api:doc 闸每提交照跑零漂移；AgentEvent 契约零改动（F9 用既有 approval 事件
  面＋前端订阅，⛔ 新事件类型）。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **462/0/1** | 平（零 Rust 改动——跑作封印） |
| vitest | **254 册 2966/2966** | R511 基线 2947 → **+19**（新册 aiPanelMisc 19 案；四册 adapter 测试各 +1 mock 行） |
| web tsc | 0 | 平 |
| extension typecheck | 0 | 平 |
| api:doc | 零漂移 | 平 |
