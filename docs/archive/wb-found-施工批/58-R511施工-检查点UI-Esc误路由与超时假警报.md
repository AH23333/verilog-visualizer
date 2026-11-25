# 58 · R511 施工——检查点 UI：Esc 误路由＋超时假警报（15 号档甲 P3 批三）

> 施工第二十九刀（wb-found 58 号档）· 2026-11-19。
> 轮令＝zcode-found 15 号档 P3 存量批三（排期建议第 6 条「F19/F20 检查点 UI」组）：
> **F19**（Esc 误路由——审批卡含焦点时 Esc 同时 deny 在途审批）→ **F20**（15s 假警报
> ＋迟到 rewound 被丢＝屏幕线程与 server 会话分叉）。一提交（`1560bdb`），七刀变异
> 全红全还原净。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R511 修了什么？ | 15 号档甲 P3 批三**两颗**：F19（Esc 路由按浮层栈顶归属——escRouteFor 纯函数＋CheckpointDialog 进栈注册＋approvalReplyFace 路由钉随刀改口）＋F20（落定以事件为准——15s 只喊一声不撤 pending/busyId＋rewound 按 cpId 对账＋句改「还在等」） |
| 提交 | `1560bdb`（F19/F20 一批，六文件 +154/−21，新册 checkpointEscRoute.test.ts） |
| 尺怎么落的？ | escRouteFor 行为级五案（F19 本案：卡在下含焦点＋对话框在上＝归对话框；常态；palette 不抢；空栈/target null；三层各就各位）＋接线源码钉两案＋F20 源码钉两案（timer 块内 ⛔ 撤 pending/busyId、cpId 对账行）＋i18n 一案——共 10 案新册；approvalReplyFace 旧「只归含焦点者」钉退役改口 |
| 变异验证？ | **七刀全红全还原净**：MUT-F19A（escRouteFor 退「归焦点所在」→两案红）/B（摘焦点闸→palette 案红）/C（对话框不进栈→钉红）/D（路由器退内联旧形→钉红）、MUT-F20A（timer 退旧形→钉红）/B（摘 cpId 对账→钉红）/C（摘 en 新键→i18n 使用点闸＋④案双红） |
| 终验？ | cargo **462/0/1**（零 Rust 改动封印）＋vitest **253 册 2947/2947**（R510 基线 2937，+1 册 +10 案）＋web tsc 0＋ext tsc 0＋api:doc 零漂移 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| F19 | capture 路由「从顶往下找**含焦点**浮层」＋审批卡挂卡即 focus 主钮（approvalClient.ts:405）＋CheckpointDialog 裸 document 监听——「回滚审批卡在屏＋对话框后开＋按 Esc」＝路由吃掉 Esc 把卡 deny 掉（stopPropagation），对话框自己的监听拦死＝「deny 被点＋对话框关不上」，回滚枪无声被拒 | **路由按栈顶归属**：escRouteFor 纯函数——焦点落在**任一**在册浮层＝归**栈顶**（最新一层）⛔ 焦点所在那颗；焦点全不在册（palette/quickInput/编辑器——未在册层）＝null 不抢（审批卡非模态——原语义保留）；CheckpointDialog 进浮层栈注册（pushOverlay/popOverlay 同 id 一进一出，面板＝焦点锚）；裸 document 监听留作兜底（焦点全不在册时本层自己关得上——一层 Esc 只关一层的另一半） | escRouteFor 五案＋接线钉两案；MUT-F19A/B/C/D 四刀全红 |
| F20 | 15s timer 判负：撤 pending＋busyId＋「没等到落定」定负话术；大会话 revert >15s＝假警报；迟到 rewound 进 handler 时 pending 已空＝被丢——线程不截枝、屏幕与 server 分叉、后续回滚 userOrdinal 对账错位 | **落定以事件为准**：timer 只喊一声「还在等（慢回滚不是失败，落定以事件为准）」（⛔ 无声保留），pending/busyId 都不撤（迟到 rewound 照收——截枝/读数/存档全走）；rewound 按 cpId 对账（他枪/迟到他枪 ⛔ 冒领；cpId 缺席＝旧 sidecar 形状照收——对账是加固不是新门槛） | F20 源码钉两案（timer 块内 ⛔ `pending.current = null`／⛔ `setBusyId(null)`；cpId 对账行在场）＋i18n 一案；MUT-F20A/B/C 三刀全红 |

## 2. 设计权衡（本批特有）

- **F19 为什么不是「摘挂卡抢焦点」**：挂卡 focus 主钮是键盘可达性（wb34 P1#2）的正资产；
  病在路由判据（焦点归属）不在焦点本身。摘焦点＝丢 a11y 治不了本（对话框后开仍有别路
  误路由）。
- **F19 栈顶 vs 焦点的边界**：焦点在册即归栈顶——「对话框开着、卡后挂（栈顶）」时 Esc
  关的是卡（视觉最上层 11000>10000，语义＝最新一层先退）；焦点全不在册＝不抢（palette/
  quickInput 自己收——原语义保留）。两层判据合起来＝「用户在跟在册浮层打交道时，一层
  Esc 只关最新一层；没在打交道时不抢」。
- **F20 stuck 边界**：server 真死（sidecar 崩、无 error 事件）时 pending 永不落定＝busyId
  常驻、回滚按钮全停用——接受：15s 那句已如实说「还在等」，重启可复位；对比旧形「假警报
  定负＋分叉」是更大的恶。error(context=revert) 支照收（真失败有脸）。
- **改尺也是尺**：approvalReplyFace 的路由钉（「只归含焦点」）是 R497 时代的正确钉——
  F19 刻意改语义，钉随刀改口（⛔ 留着旧钉＝下一批假红；⛔ 静默删＝丢底账）——同提交里
  改钉＋改口（新钉含 F19 判据）。

## 3. 残余与边界（诚实账）

- **R2/R23 真机一发双证挂起**（承 56/57 号档）：本机无 claude/opencode CLI——文档级闭合在案。
- 15 号档甲剩余未收：F5/F6/F7/F8/F9/F16/F17/F21/F22/F23；乙剩余：R3-R13/R15（P3 存量）、
  R9（watchdog 处方细化）、R18（设计注·A12 扩展位，非缺陷）。
- overlayStack 注册制仍是两颗在册（审批卡＋CheckpointDialog）；其余 modal（SnapshotDialog
  等）未注册——它们的 Esc 仍走各自裸监听（未在册＝路由不抢，行为不变；迁移属后续轮，
  wb35 §1「⛔ 本轮全量重排」的原裁不变）。
- F20 的 rewound cpId 对账只对「本坞在途枪」；code 档（同步路）不带 pending、rewound 只
  读数上屏——原设计（不当在途枪等它）不变。
- 本批零契约漂移：api:doc 闸每提交照跑零漂移；颗数散文零改动（除本档）。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **462/0/1** | 平（零 Rust 改动——跑作封印） |
| vitest | **253 册 2947/2947** | R510 基线 2937 → **+10**（新册 checkpointEscRoute 10 案） |
| web tsc | 0 | 平 |
| extension typecheck | 0 | 平 |
| api:doc | 零漂移 | 平 |
