# 83 · R536 施工——agent_oc 竞态批：R11-R12（zcode-found 15 号档乙组批四）

> 施工第五十四刀（wb-found 83 号档）· 2026-11-22。
> 轮令＝zcode-found 15 号档乙组「agent_oc 竞态批」两颗（R11 run() 两次取锁夹秒级
> shadow_commit＝ordinal 撞号＋last_sid 串线／R12 roster 形状坏与缺席同折——同一副
> agent_oc 收侧面，天然同批）。
> 代码批一提交（`3a5f5bf`，1 文件 +115/−19——纯 Rust 批、零 TS 改动），变异四刀全红
> 全还原净。
> **15 号档乙组销账两颗——开放 4→2（R13/R15 在册）**。
> 插曲：本批代码批落库时并行审查代理已落 loomy-found 卷三（`4caa8d6`——纯散文：
> CHANGELOG＋loomy-found 新档；零文件冲突，R536 条目插其上）。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R536 修了什么？ | **R11**（竞态·ordinal 预占）：run() 旧形取数（`prompt_count + 1` 只读）与进一（写成功后 `+= 1`）分两次取 OC 锁、中间夹秒级 shadow_commit（git 全仓 add）⇒ 双轮落窗＝同 ordinal 两颗检查点（revert 定位错位）＋last_sid 后写盖先写（空 sid 事件回填错窗＝前端按 sid 过滤串窗）。修＝照 claim_pending_restore「查空＋占位一步」同款纪律做预占：新纯函数 `reserve_ordinal`（**读数＋进一＋last_sid 认领一次成形**），run 里 OC 锁整个包住、压在 shadow_commit 之前；写成功后的二次进一（撞号源）整段摘除。写失败＝write_locked 清单例，烧掉的号随实例走（下一轮 ensure 重建、计数归零——不残留漂移）。**R12**（吞错·roster 形状坏与缺席同折）：ready 行名册段旧形 `unwrap_or_default`——models 字段形状坏＝整段折默认＋modelsError 空串（「读坏了」屏上装「没读过」，两族不可分——对照 sidecar parseProviderRoster 正本自己的口径：形状不认＝error 如实交回）。修＝新 `roster_from_ready`（缺席＝serde default 空——老 sidecar ⛔ 当错误喊；形状坏＝Err 臂照正本口径交回：空名册＋models_error 如实带原因〔截 200 字〕），读线程 ready 臂换吃 |
| 提交 | `3a5f5bf`（代码批，1 文件 +115/−19：src-tauri/src/agent_oc.rs〔reserve_ordinal 纯函数＋run 预占块换形＋写成功后二次进一摘除＋roster_from_ready 纯函数＋读线程 ready 臂换吃＋prompt_count struct 注记更新＋三新案〕——纯 Rust 批，vitest/build/ext/api:doc 四闸零漂移） |
| 尺怎么落的？ | cargo 新三案：`reserve_ordinal_claims_sid_and_advances_in_one_step`（行为案：①认领即时——写成功前空 sid 事件已归本轮②接连两轮 ordinal 单调不撞〔旧形两轮都读 count+1＝撞〕③rewound 回拨后再预占从回拨点续）；`run_reserves_ordinal_atomically_before_the_slow_shadow_commit`（源码钉四钉：①预占在 OC 锁内②预占压在秒级 shadow_commit 之前③预占落账 `s.prompt_count = ord;`〔读数不落＝白占〕④写成功后二次进一 `s.prompt_count += 1` 已摘〔撞号源〕）；`roster_from_ready_distinguishes_broken_shape_from_absent_segment`（行为案三分：形状坏＝空名册＋modelsError 带原因／缺席＝全默认空〔老 sidecar 兼容〕／好形状照穿＋wiring 两钉：读线程吃 `roster_from_ready(&e)`＋旧形折叠已摘） |
| 变异验证？ | **四刀全红全还原净**：M1（复辟旧形取数——预占块换回 `guard.as_ref()` 只读形）→源码钉红（预占步没接）；M2（`reserve_ordinal` 摘 `*last_sid = sid` 认领行）→行为案红（认领即时断言）；M3（`roster_from_ready` Err 臂复辟 `OcRoster::default()` 吞错）→行为案红（modelsError 空串断言）；M4（读线程复辟 `unwrap_or_default` 旧形折叠）→行为案 wiring 钉红——单刀单跑、还原后复绿（三案单跑全绿） |
| 终验？ | cargo **486/0/1**（R535 基线 483/0/1 → **+3 案**）＋vitest **275 册 3183/3183**（平·零 TS 改动）＋`pnpm build` 0（36.65s）＋ext build 0＋api:doc 0——五闸全绿 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 尺＋变异 |
|---|---|---|---|
| R11 | run() 两次取锁夹秒级 shadow_commit：取数（`prompt_count+1` 只读，:526-535）→释放锁→git 全仓 add 秒级（:540）→write_line 再取锁→写成功后第三次取锁进一＋last_sid 认领（:589-594）。两轮落窗＝①两轮都读到同一 count ⇒ 同 user_ordinal 两颗检查点（revert 按序定位＝错位）②后写覆盖 last_sid ⇒ 先写轮的空 sid 事件（rewound/sidecar 启动期错误族）回填错窗——前端按 sid 过滤＝对话串窗 | 预占一步：`reserve_ordinal(prompt_count, last_sid, sid)` 纯函数（读数＋进一＋认领一次成形），run 里 OC 锁整个包住、压在慢工（shadow_commit）之前；写成功后的二次进一整段摘除（撞号源）；写失败＝write_locked 清单例＝烧掉的号随实例走，下一轮 ensure 重建计数归零——不残留漂移 | 行为案＋源码钉四钉；MUT M1/M2 |
| R12 | 读线程 ready 臂 `serde_json::from_value(e.clone()).unwrap_or_default()`：models 字段形状坏（如 `"models": "oops"`）＝serde Err ⇒ 整段折默认——models/defaultModel/modelsError 全空（「读坏了」与「没读过」屏上不可分；对照 sidecar parseProviderRoster:496-500 正本自己的口径：形状不认＝error 如实交回，Rust 收侧没接住） | `roster_from_ready(&v)`：Ok 照穿（缺席段＝serde default 空——老 sidecar 不带这段 ⛔ 当错误喊）；Err＝空名册＋`models_error` 如实带原因（「名册段形状不认（按空名册继续）: {err}」截 200 字——正本口径对齐） | 行为案三分＋wiring 两钉；MUT M3/M4 |

## 2. 设计权衡（本批特有）

- **预占在发话前、失败不回滚**：ordinal 烧在预占后写失败时**不回拨**——写失败＝
  write_locked 清单例＝prompt_count 随实例蒸发，下一轮 ensure 重建计数归零；回拨反而
  引入「回拨撞后到轮」的二次竞态（A 回拨时 B 已预占下一号＝A 把 B 的号偷走）。实例
  生命周期就是回滚边界。
- **认领即时而非写后**：last_sid 在预占步认领（写还没发生就已是本轮的）——sidecar
  启动期空 sid 错误（server 起不来族）发生在它读到 prompt 之前，写后才认领＝这族错误
  回填空串被前端整颗丢弃（r423 病形复发）。认领提前＝这族错误有主。
- **预占步抽纯函数＋锁纪律归源码钉**：`reserve_ordinal` 本体可单测（行为案三分），但
  「一把锁包住」没法在纯函数里测（锁在 run 里）——锁纪律用源码钉钉住（预占在锁内＋
  压在慢工前＋落账＋二次进一已摘四钉），与 claim_pending_restore「占位一步＋源码钉」
  同款分工。
- **R12 不做半份抢救**：形状坏时只交空名册＋错句，不抢救 defaultModel 等幸存字段——
  serde 是整段对形没有半份口径，手拆字段＝第二套解析逻辑与正本漂移；「空＋如实说」
  与 sidecar parseProviderRoster 正本口径一致（它也是 error ⇒ models 空串＋error 文案）。
- **纯 Rust 批零 TS 改动**：R11/R12 病理全在 Rust 收侧（sidecar 正本自己的 parse/口径
  是对照物不是病体）——vitest/build/ext/api:doc 四闸应零漂移，实测全平（预期即结果）。

## 3. 残余与边界（诚实账）

- **15 号档乙组余 2**：R13（sidecar permission.updated 与 asked 同译＝pending 名册回灌
  已答 id）＋R15（roles Map 只增不灭——缓涨）——「sidecar 批」候选。
- **预占顺序≠写入顺序的固有边界**：真并发两轮 A 先预占 B 后预占，若 B 的 write 先入
  stdin，server 消息序与 ordinal 反置——该面要求双轮真并发（单窗 app 发话钮 busy 门＋
  同根双窗不可达＝现实不可达），last_sid 单槽语义同理（最新预占轮 owns 空 sid 回填）。
  留档注记：真修需 per-round sid 通道（sidecar 事件已带 sessionId——空 sid 仅启动期/
  rewound 族），成本收益不配，不做。
- **重启续会话后 prompt_count 归零 vs server 消息续存的潜在断层**（本批摸底新观察，
  未修）：sidecar 重启 ensure 重建＝prompt_count 从 0 起，但 opencode 会话从磁盘续回
  （消息还在）⇒ 重启后首轮检查点 user_ordinal=1 而 server 已有 N 条用户消息——revert
  定位 `pickRevertUserMessage` 按第 ord 条用户消息点名＝重启后回滚会指错消息。**登记
  15 号档候选新案（R25），不在本批射程**（需 ready 行带 server 现存用户消息数回拨
  prompt_count——sidecar 侧配合，与 R13/R15 同批做合适）。
- **loomy-found F1/F2 两真红**（画廊上屏/面板行——审查代理分诊在案，⛔ 盲改）＋F9
  （空 catch 分桶——sandboxLoad 14 处 P2 候选）系另一战线，不在本批射程。
- **R2/R23 真机一发双证挂起**（承 56-82 号档）：本机无 claude/opencode CLI——文档级
  闭合在案（AGENT_PRODUCT_GAP 注记）。
- 本批零契约漂移（不动 vv-api.defaults.json/schema/工具描述）；api:doc 闸零漂移。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **486/0/1** | R535 基线 483/0/1 → **+3 案**（agent_oc.rs 三新案；既有 23 案零破坏） |
| vitest | **275 册 3183/3183** | 平（零 TS 改动） |
| web tsc（pnpm build） | 0 | 平（build 36.65s） |
| extension build | 0 | 平 |
| api:doc | 0（1 passed） | 平 |
