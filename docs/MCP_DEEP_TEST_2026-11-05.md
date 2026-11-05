# MCP 面深度测试报告（桌面壳）2026-11-05

范围：桌面壳 MCP 名册 40 颗（`src-tauri/src/mcpserver.rs::DESKTOP_TOOLS` 现算）。方法：真 wire 入口（`handle_line`＝桥上一枪一回的生产函数）＋真盘 temp 工程根＋台架宿主（预置审批答案，写面臂全部生产实现体）。复现命令四件齐：每格给出**入口 / 入参 / 期望 / 实测**。

复现总入口：

```powershell
cargo test --manifest-path src-tauri/Cargo.toml -- mcpserver:: approval::     # 87/87
cargo test --manifest-path src-tauri/Cargo.toml -- mcpserver::tests::deep_sweep --nocapture   # 面① SWEEP 行
```

---

## 面① 全工具面端到端＋边界三连（`deep_sweep_boundary_trio_all_tools`）

名册驱动机械扫射（args/seed 取自 `shared/desktopReplyFaces.json` 正本，类型路径取自 `mcpArgTypes` 册）。每颗：正常枪 → 类型打歪枪（第一颗 string 声明塞 `42`）→ 必填缺参枪；`outside_targets_of` 在册颗补工程外 deny 枪。

读数汇总（实测全绿，单枪耗时括注）：

| 维度 | 枪数 | 期望 | 实测 |
|---|---|---|---|
| 正常枪 | 36（40 − host.* 四颗 AppHandle 绑定，名册在册排除） | `ok:true`＋`result` 在场 | 36/36 ok（2–10ms/枪；sys.exec 真跑 echo 196ms） |
| 类型打歪 | 36 | `BAD_ARGS`＋信封 `code/message/hint/traceId` 齐 | 36/36（含嵌套 `probe.subject`、数组元 `files[].content`/`items[].content`） |
| 必填缺参 | 21 | `BAD_ARGS`「缺必填实参」 | 21/21 |
| 工程外 deny | 8（fs 八颗写类） | `NOT_APPROVED`＋盘不动 | 8/8 |

- 无 string 声明路径（13 颗零参/纯 object/array 颗）类型枪豁免如实记 `n/a`；零必填（19 颗）缺参枪豁免。
- 完整逐行 SWEEP 读数由 `--nocapture` 打印（`SWEEP|<id>|<枪>|<码>|<µs>`），上面是汇总。
- 反向自证：② 的判据与 `mcpArgTypes` 尺同族——摘声明那发的三红已在本批 P1 包验过。

## 面② 权限三档 × 危险动作矩阵（真值表）

`verilogViz.mcp.allowOutsideProject` 三档 × 目标分域 × 破坏性。每格是**真打读数**（行为格：`fs_rename_*`/`fs_move_*`/`fs_delete_*`/`fs_duplicate_file_*`/`fs_duplicate_folder_*`/`fs_create_file_*`/`fs_create_folder_*`/`fs_import_*`＋`outside_gate_three_tiers_behave`＋面① ④枪）。

| 档 | 工程内 | 工程外·非破坏（duplicateFile/duplicateFolder/createFile/createFolder 及 import 源） | 工程外·破坏（rename/move/delete/import 的 destDir） | 灾难级（C:/Windows 等） |
|---|---|---|---|---|
| ask（缺省） | 直做免卡 | 三选一卡：deny=NOT_APPROVED／session=放行＋记会话旗＋`outsideProject` | 同左（同一张三选一卡） | BAD_ARGS（⛔ 进弹窗） |
| auto | 直做 | 直做（⛔ 弹票，审计 auto） | **逐枪二值警示卡**：deny=NOT_APPROVED／allow=落 | BAD_ARGS |
| full | 直做 | 直做只记审计 | 直做只记审计 | **放行**（用户原话「完全无限制」）＋审计留痕 |

- 会话旗生命周期：`session` 只对**本根**记（P1-① 修后），换根必重弹（`outside_session_grant_does_not_leak_across_roots`：A 根放行→B 根 deny=NOT_APPROVED）；重启即消（进程内存态，与扩展壳 `outsideSessionEscalated` 同构）；`permanent` 写入 settings 升 auto，下一枪现读生效（`outside_gate_three_tiers_behave` 读数），写失败=HANDLER_ERROR 且本次也不放。
- junction/symlink：根内链接指向根外的**已存在目标**按真路径重判（P1-②，真 junction 注入四枪全绿）；写面（目标不在盘上）保持现判据。

## 面③ 审批与取消生命周期（approval.rs 三新格＋既有格）

| 场景 | 期望 | 实测（测试名） |
|---|---|---|
| 点允许 | 放行，事件体带 approvalId/tool/facts | `resolve_unblocks_the_request_with_yes` |
| 点拒绝 | 拒 | `denial_and_timeout_are_both_refusals` |
| 超时无人答 | fail-closed 拒，PENDING 收尸 | 同上＋`late_resolve_after_timeout_changes_nothing` |
| 迟到响应（超时后再答） | **不冒头**（resolve=false，判决不翻） | `late_resolve_after_timeout_changes_nothing` |
| 取消/断流（tx 被丢） | **立即拒**（Disconnected，⛔ 等满超时），事后补答不冒头 | `cancelled_channel_settles_as_refusal_immediately`（实测 <5s 即拒，帽 30s 未触及） |
| 连发两枪 | 各 id 独立，逆序结算互不吃错 | `concurrent_requests_settle_independently` |
| 三选一卡 | choices/outside 入事件体，词表外串不结算 | `outside_three_choice_carries_choices_and_settles_per_word` |

注：浮卡三钮（三选一/二值/降级 warn）的实际动作已由 fs 八颗行为格逐颗消费真打（桌面壳 `ask` 闭包＝生产 `approval::request_outside`/`request_warn`）。

## 面④ 审计可查性（`deep_audit_replay_reconstructs_who_did_what`）

五枪序列（createFile→rename→duplicateFile→delete→工程外 createFile/session）后回放 `.vv/audit/trace-<day>.jsonl`：

- 五行按序在场，行均合法 json；`ts/traceId(8)/subject:"agent"/channel:"mcp"/ms/argsDigest` 全键在场；
- verdict：工程内四行 `auto`，工程外卡放行那行 `approved`；
- 工程外行 `note` 含「工程外：{产物路径}」——**回放得出动了哪**。
- **缺口（如实登记，改进点）**：`argsDigest` 只是散列——**工程内动作动了哪个路径不在账里**（只有形状没有值）。能回放「哪颗工具/结果/耗时/哪条线/trace/工程外目标」，回放不出「工程内动了哪个文件」。改进建议：参照 outsideProject 的做法，把写面臂的产物路径（uri/written/snapshot 落点）作为 `note` 的第二颗登记键补进 `handle_line` 成功臂（一颗键的改动，账格式 ⛔ 变）。
- 反向自证：账目录不存在时本格第一行 read_dir 就 panic＝「可查性」本身有判据。

## 面⑤ 并发与韧性

- 入口并发：`deep_handle_line_reentrant_under_threads`——8 线程 × 5 枪读面同根并发，40/40 `ok:true`（`handle_line` 无共享可变态）。
- 桥级韧性（既有证据，本轮复核在册）：管道名三处同算法（`pipe_name_matches_the_node_side_algorithm`）；`\n` 字节分帧防 UTF-8 切断（`take_lines` 族）；让位三态（`LISTENING/YIELDED/CONNS` faces：listening/skipped/conns 键）；探活让位（`ensure` 幂等，扩展壳同工程在服务＝跳过）。
- junction 注入（P1-②）：真 `mklink /J` 四枪——deny=NOT_APPROVED、session 落真目标、链接本体 rename 也吃卡、指 C:\Windows=BAD_ARGS。

## 面⑥ 诚实性反查

- 空壳/null 字段（在册即诚实）：`sys.ctxSnapshot` 的 `activeEditor/lastTextUri/visibleTabs/compilePanel` 在桌面壳恒 null/[]（无文本编辑器/页签组——null 是真话，faces 条目 note 在册）；`sys.getStatus.activation.checkpoints` 恒 []（无 VS Code 式分段账）；`openDocs` 台架 []（单文档壳）。
- 故意假参数不静默成功（本批新证）：面① 36 颗类型打歪全 BAD_ARGS；P1 闭环 `overwrite:"yes"` 两壳同 BAD_ARGS；`sys.describeTool` 问未登记颗＝`blocked`+「未登记」blocker（`describe_tool_answers_without_firing_the_shot` 换 `compile.auditBindings` 样例后仍咬）。
- 会话旗诚实：重启即消（进程内存态）；`permanent` 写设置后重启仍生效＝settings 每枪现读（`outside_gate_three_tiers_behave`）；`full` 档黑名单也放行但审计留痕（同格读数）。

## 结论

六面全绿，发现真缺口一颗（面④ argsDigest 只有形状没有值——工程内路径不上账），已按「如实写 + 改进点」登记，不在本批顺手改（账格式改动需单列）。
