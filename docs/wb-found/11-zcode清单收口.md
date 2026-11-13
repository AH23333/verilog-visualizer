# 11 · `docs/zcode-found/` 问题清单收口状态

> 生成：2026-11-14 03:00 · 分支 `agent` · 用户令「注意查看 docs\zcode-found 的问题清单」
> 来源：`docs/zcode-found/` 6 份 / 497 行（四路并行只读深审），快照 **HEAD `c80c8fa`**。
> ⚠ 该快照早于本仓后面的提交，读它时先把「在/已修」按本文状态表折一遍。

---

## 1. 快照过期项（不要按原清单再修一遍）

| 原条目 | 原判定 | 现读 |
|---|---|---|
| 02-N1 工作树 Rust 编译错（`fs_duplicate_file_tool` 引用未定义 `links`） | P0·立即 | ✅ **已修**：`cargo check --locked` rc0；全量 `cargo test` 413 通过（余 2 条句柄噪音单跑绿） |
| P0 CSP 全缺 + `vvh_request` 不受 ACL | P0 | 🟡 复核坐实（`route()` 无闸），**仍未改**；真机脚本见 `10-CSP真机点验清单.md` |
| 09 §4 CI 零 Rust 门禁 | P1·仍在 | ✅ 已加 `.github/workflows/rust-gate.yml`（Windows + paths 过滤 + `cargo check --locked`） |
| 09 §3 `copy_entry_rec` 丢 links | P1 | ✅ 已修 + 真 junction 单测（`docs/wb-found/09` §3 落地小节） |
| 09 §5 生产 panic / unwrap 面 | P2 待验 | ✅ 复核为 0 处真风险（`09` §5 已更正） |
| 04-§四「wb-found 目录未入库」 | 流程 D-4 | ✅ 已入库（自 `590fe82` 起），CHANGELOG 引用不再指向空路径 |
| 04-B-1「`links` 条件键逃出 face 名册」 | B 级 | 🟡 仍在案（条件键按 `copy_path_at` 先例「非空才带＝不动形状基准」，夹具种子无链接 ⇒ 量不到；补 junction 语料案归下一批） |

---

## 2. 本批（R458）已修：不依赖真机的确证 P1

| 条目 | 问题 | 修法 | 验证 |
|---|---|---|---|
| **02-N2** | `agent.rs:168` `&block[..CONTEXT_BLOCK_CAP]` 按字节切片，纯 CJK 正文约 2/3 概率落在码点中间 ⇒ panic，`agentRun` 每枪回 HOST_PANIC | `while !block.is_char_boundary(end) { end -= 1; }` 回退到合法边界 | `agent::tests::context_block_cjk_cap_never_slices_mid_codepoint` 真判据（5000 个「中」） |
| **02-N3** | 快照族 5 处**第二写原语** `write_with_snapshot` 直写绕过 `refuse_link_escape`（含免审批的 `host.saveExportFile`） | 4 个 `Result` 函数落笔前 `?` 挂闸；`doc_channel` 走 `editRefused` + `log` 拒写留账 | `cargo check --locked` rc0；结构钉 6/6 |
| **02-N4** | `agent.rs:730-767` stdout 读到底才读 stderr ⇒ stderr 写满管道时父子互等（卡死无输出、panic hook 不响） | 照 `mcpserver.rs::run_shell` 双读线程：stdout 循环前起 stderr 抽干线程，之后 `join()` | 结构钉 6/6 |
| **01-P1-3** | `Home.tsx` 新建电路文档成功路径不复位 `busy` ⇒ 建一次后三颗按钮永久 disabled | 统一 `finally { setBusy(false); }` | 结构钉 + 根 `tsc` 0 |
| **01-P1-1** | `TerminalPanel` drain 在途回包只查 `disposed`、不查会话 id ⇒ 切 tab 后旧会话序号/输出写进新屏 | `if (disposed \|\| idRef.current !== id) return;` | 结构钉 + 根 `tsc` 0 |
| **01-P1-2** | `projectSymbols` build 失败后 `inflight` 停在 rejected promise ⇒ Ctrl+T/#/F12 永远「盘点中」；`quickOpen` 单目录拒单 reject 整条 `Promise.all` | `inflight` 失败清空并重抛；`listChildren(dir).catch(() => null)` + `if (!r) continue;` | 结构钉 + 根 `tsc` 0 |

新增 `tests/unit/r458P1.test.ts`（6 格源码钉，防一行回潮）+ `agent.rs` 的 cargo 真判据单测。

---

## 3. 仍挂账（按原清单分区，均未实施）

### Rust 宿主（02）
| 条 | 级 | 一句话 | 建议批次 |
|---|---|---|---|
| N5 | P2 | `copyPath` 目录支无**聚合**字节帽（400×64MB≈25.6GB 内存上限，`total` 累加了从不比帽） | R459 第一批（小刀） |
| N6 | P2 | `approval.rs` PENDING 毒锁 `if let Ok` 静默吞（卡等 540s 超时且账上无原因），与裸 `unwrap` 混用 | 同上 |
| N7 | P2 | `audit.rs:145` posix 支 `fs::read("/dev/urandom")` 永不 EOF ⇒ 无限读；改 `read_exact` | 同上 |
| N8 | P2 | `api_rel` 不拒 Windows 保留设备名（CON/NUL/COM1…）与 NTFS ADS 冒号 ⇒ 「回 ok 而盘上没那颗」 | 同上 |
| N10 | P2 | `claude_mcp_args` 临时配置写失败静默裸跑（同函数另两支都有留痕） | 同上 |
| N9 | P2 | `pick_project_folder`/`swap_project_root` 同步 command 跑重活，与「blocking 不上主线程」纪律冲突；R336 的异线程 rfd 永挂又使不能简单改 async ⇒ **需真机裁决** | 真机批 |
| N11 | P2 | 快照 `prune` 整档 RMWA 不取 append.lock ⇒ 两壳同工程丢索引行（孤儿槽） | R459+ |
| N12 | P2 | 审计账只增不剪，忙日几十 MB 后 `sys.selfCheck` 全量扫盘 | R459+ |
| N13 | P2 | `res.parseFile` 无读帽 + 两份 `Vec<char>` ⇒ 100MB 档解析期约 1.6GB | R459+ |
| 删面 links | P2 | `delete_tree_with_snapshot` 把 tree 内文件符号链接的目标字节读进槽（restore 时写回工程内）；调用方仍传 `&mut Vec::new()` 丢弃 links | 与 N3 同族，下一批 |

### 前端（01）P2 17 条（择要）
- #4/#5 主题/网格设置触发整图重建（丢缩放/undo 栈）；#6 CommandPalette 关着也两遍 2 万文件排序；#7 布局防抖卸载丢最后一次写（改 flush）。
- #8 沙盒卸载落盘绕过 `stripBoundInlineJson`；#9 SandboxCanvas Ctrl+F 无 `paneActive` 门控；#10 三处硬编码英文未过 `t()`。
- #17 800×600 最小窗双列卡/底面板动作槽溢出（**用户可见**，与 `04`/cross-cutting 的 r164[16] 同族）。
- #13 `IdeShell` 双 `outlineRowsMemo` IIFE + `main.tsx` `bootLocale().finally(render)` 两条在册性能项（需确认 `initLocale` 时序再动）。

### 闸门/流程（04 + cross-cutting）
| 条 | 级 | 说明 |
|---|---|---|
| A-1 / D-1 | A | 全量活闸 run-all 断档约 13 天，`r427/r429/r430/r431/r432/r442` 六颗从未进棘轮；`package.json` 无 run-all/redteam 入口 ⇒ 94 颗活闸「养着没遛」 |
| A-2 | A | `fs.writeTextFile` 对 `.djs`/`.verilogviz.json`：桌面放行、扩展壳拒，且**未登记进任何差分名册**；桌面 `create_file_at` 又明拒 `.djs` ⇒ 需产品裁决（补黑名单 or 落 `_豁免`＋预置审批语料案） |
| B-2 / D-3 | B | R457 画布推送「监听→执行→回执→卸载」接线层零行为证人（只有 18 格纯函数） |
| C-4 | C | `mcp-server.cjs` 的 `DESTRUCTIVE_TOOLS` 是契约外第二份静态名单，新增破坏性工具会漏 annotation |
| E | 体感 | watcher 事件风暴→reload 洪流（工程根递归含 `target`/`node_modules`，审计实测每秒 3-4 行）＝「点了没反应」根因链；修法＝事件降噪跳构建产物 + reload 防抖 |
| r164[16] | 前端 | 最小窗空态溢出压诊断区（编辑区 152px ＋空态列溢出；工具条已修，重叠源在空态列） |

---

## 4. 结论

`zcode-found` 这轮最有价值的贡献是**点出我 `09` 里「链接逃逸闸 6 处覆盖到位」的误判**：那 6 处只是第一写原语，快照族是整套防线建成时漏点名的第二族。本批把 N2/N3/N4 + 前端三条 P1 修完（6 格结构钉 + 1 格 cargo 真判据），并把我 `09` §6、§8 的对应结论更正。

剩余 20+ 条按 §3 分了批；其中 **A-2（两壳语义分歧）与 N9（主线程阻塞）需要产品/真机裁决**，E（watcher 风暴）与 #17（最小窗）是用户体感最直接的下一刀。

> 本报告不改 `docs/zcode-found/` 原件（它是另一路审查的原始快照，按「快照不追改历史句」的纪律保留）；状态以本文为准。
