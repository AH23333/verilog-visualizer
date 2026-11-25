# 94 · R547 施工——15 号档乙组 R9 处方：三臂 watchdog＋Job Object（A39）

> 施工第六十五刀（wb-found 94 号档）· 2026-11-22。
> 轮令＝zcode-found 15 号档乙组 R9【A3 处方细化】（对账〔15 号档 :57〕确认
> 未实施仍有效）：「三臂 watchdog 落点——挂点 agent.rs spawn 后（先套
> `process::assign_kill_on_close_job`＝一并兑现 A39，再起 watchdog 线＋读循环
> 每行拨表）；软帽＝无输出 300s 且 `approval::pending_count()==0`（审批感知
> ——挂着卡等人是合法静默）；硬帽 30min；收口＝Job terminate 整树＋emit
> error。侧证：540s fail-closed 已在（approval.rs:31），帽须＞540s×2」。
> 代码批一提交（`74a1221`，1 文件 +161/−2：agent.rs 常量＋纯函数＋spawn Ok
> 臂施工＋两测试案）。
> **本批撞见并行代理**（git log 防撞车纪律生效）：R546 散文批后落了两笔
> `3cf0f02`（loomy 卷四 F10）＋`18e21b6`（卷四档）——vitest 3228→3230 的
> +2 案来自它们；本批全量 vitest＝**两批叠加后 3230/3230 全绿**（比孤立
> 验证更强）。

---

## 0. 一页结论

| 问 | 答 |
|---|---|
| R547 修了什么？ | **R9 处方（三臂 watchdog＋A39）落地**——claude/aider 臂（统一 spawn 点 agent.rs:1002 起）此前：无 Job Object（exe 死后 MCP stdio 子进程成孤儿＝A39 挂账）、无 watchdog（agent 挂死只能用户手停）。施工四件：**① Job 挂载**（spawn Ok 臂 `crate::process::assign_kill_on_close_job(&child)`——KILL_ON_JOB_CLOSE 整树随收；挂不上只降保险丝照实 eprintln，agent_oc.rs sidecar 臂同款纪律）；**② watchdog 线**（5s 一拍巡检）：**软帽**＝无输出 300s 且 `approval::pending_count()==0`（审批等人＝合法静默——挂着卡不杀）；**硬帽**＝30min 无条件（含审批中——540s 审批窗早收，30min 还挂着＝真挂死）；**③ 拨表**（读循环每行 `last_output.store(unix_now_secs())`——Line/OverCap 两臂都算活动证据）；**④ 收口**（`job.terminate_tree_and_wait(5000)` 整树点名＋等树死〔R499 臂——⛔ 只杀直子漏孙辈〕＋emit error 终态；`tripped` 旗拦 close 兜底——同一轮双 error ⛏；done/finished 终态拍收手 ⛏ 补刀） |
| 帽大小自洽？ | `WATCHDOG_SOFT_SECS=300 < APPROVAL_TIMEOUT_SECS=540 < WATCHDOG_HARD_SECS=1800`——软帽小于审批窗（审批静默期 ⛏ 误杀）；硬帽大于审批窗×2（处方侧证「帽须＞540s×2」——审批结束后的静默仍落在软硬帽射程内）。测试⑧断言钉死三个不等式 |
| 判据怎么落的？ | 纯函数 `watchdog_verdict(elapsed, idle, pending, done, finished) -> Option<&'static str>`（Some("hard")/Some("soft")/None）——**行为案八臂**（硬帽无条件/软帽触发/审批豁免/未到帽/done 拍/finished 拍/终态优先/大小自洽）＋**wiring 六钉**（include_str 源码钉：Job 挂载/拨表/done 置位/terminate_tree_and_wait 收口/pending_count 接线/tripped 拦 close 兜底——第七钉 finished 收摊压 wait 后） |
| 变异刀 | 三刀全红全还原净：**M2** 摘拨表（Line/OverCap 两臂 store 改 `let _ = &last_output`）→ 钉②红；**M4** 摘收口（terminate_tree_and_wait 改弃权 drop）→ 钉④红；**M6** 摘 tripped 拦（close 兜底还原旧形 `if !done`）→ 钉⑥红。**意外反证**：写测试时 doc 注释里裸写「行为测试在 mod tests」被 `split("mod tests")` 提前切断 → include_str 射程漏掉施工面 → 钉①假红——改措辞「测试模块」后复绿（**源码钉的切点串 ⛏ 出现在正文注释**——R543「not-match 靶字符串 ⛏ 注释」同族教训第三例） |
| 终验？ | cargo **495/0/1**（+2 案，88.87s）＋vitest **279 册 3230/3230**（并行 F10 批 +2 叠加后全绿）＋build 0（44.09s）＋ext 0＋api:doc 0——五闸全绿 |

## 1. 落刀分面

| 条目 | 病理 | 修法 | 证 |
|---|---|---|---|
| A39（孤儿面） | claude 手底 MCP stdio 子进程无 Job——exe 死后成孤儿 | `assign_kill_on_close_job`（KILL_ON_JOB_CLOSE） | 钉①＋cargo 编译（terminate_tree_and_wait 方法名对上 R499） |
| 挂死面（R9 主体） | agent 挂死无输出只能用户手停 | watchdog 三臂（软帽审批感知/硬帽/收口 emit error） | 行为案八臂＋wiring 六钉 |
| 双发面 | watchdog 收口后 close 兜底再补一句「异常退出」＝同轮双 error | `tripped` 旗拦（`if !done && !tripped.load(...)`） | M6 变异红 |
| 误杀面 | done 已发/进程已终时 watchdog 补刀 | done_flag/finished 终态拍收手（finished 压 wait 后——进程真终才收 watchdog） | 行为案⑤⑥⑦＋钉⑦ |

## 2. 设计权衡（本批特有）

- **审批感知是软帽的灵魂**：无它的 300s 帽会把「挂卡等人答」的合法轮杀掉
  （540s 审批窗 >> 300s）——`pending_count()==0` 才判挂死。硬帽无豁免
  （30min 连审批也杀——540s 审批早超，还挂着＝死的）。
- **tripped 双发拦**：watchdog 收口 emit error 后进程被杀 → close 兜底
  `!done` 臂会再发「异常退出」——同一轮两个终态 error。tripped 让
  watchdog 的 error 成为唯一终态（close 兜底整个跳过）。
- **finished 压 wait 后而非读循环后**：读循环 EOF 后进程可能还活着
  （stdout 先关）——此时 watchdog 停摆会漏杀 wait 卡住场景。压到
  `child.wait()` 返回后＝进程真终了才收 watchdog，全程无防护空窗。
- **watchdog 整段 cfg(windows)**：Job Object 是 Windows 面（处方原语境）；
  非 Windows 无 Job 也无 watchdog（本仓主平台 Windows——非 Windows 留档
  注记，与「能力不可用优雅降级」同理）。共享原子量跨平台定义（拨表在
  非 Windows 无读者，无害）。
- **并行代理叠加验证**：本批 vitest 全量在并行 F10 批（+2 案）之上跑——
  两批叠加 3230/3230 全绿＝比各批孤立验证更强的整合证。

## 3. 残余与边界（诚实账）

- **watchdog 实战首验未发生**：三臂收口要真 agent 挂死才触发（本批只有
  判据纯函数＋wiring 钉）；首个 30min 硬帽实战案例留观察。
- **非 Windows 无 watchdog**（cfg 切面）：非 Windows 用户 agent 挂死仍需
  手停——平台门注记在案。
- **loomy 卷五挂账在册**（并行代理 `18e21b6` 档：「r402 16/16 复验观察挂
  卷五——F1/F2 疑已被修待三连定性」）——那是并行代理的战场，本批不碰。
- **15 号档乙组余量**：R10（重复标注·write_locked 时序）、R18（设计注）
  待续；阳性备案 F18/F24 照旧。

## 4. 读数

| 闸 | 读数 | 对基线 |
|---|---|---|
| cargo | **495/0/1**（88.87s） | +2 案（493→495） |
| vitest | **279 册 3230/3230** | 并行 F10 批 +2（3228→3230），叠加全绿 |
| web tsc（pnpm build） | 0 | 平（44.09s） |
| extension build | 0 | 平 |
| api:doc | 0 | 平 |
