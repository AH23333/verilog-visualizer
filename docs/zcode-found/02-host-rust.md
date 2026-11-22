# 审查②：Rust 宿主全量深度审查（只读）

> 快照：分支 `agent` · HEAD `c80c8fa`（R457+）· 工作树含一处未提交改动（`src-tauri/src/mcpserver.rs`，+17/−7，系在岗代理正在修旧账的半成品）。
> 覆盖：逐行深读 `protocol.rs` 全 12,534 行（生产区 1–8257，测试区 8259+ 抽样）、`mcpserver.rs` 全 5,236 行、`main.rs`、`agent.rs`、`audit.rs`、`gates.rs`、`approval.rs`、`rollback.rs`、`snapshots.rs`、`partial_write.rs`、`Cargo.toml`、`capabilities/default.json`、`tauri.conf.json`；旁支 term/search/user_tools/agent_oc/agent_checkpoint/process 仅做 unwrap/panic 面快扫（边界如实声明）。
> 本审查零写入、零构建；唯一产出＝本报告。

## 0. 旧账核对（wb-found 06–09 号 vs 盘上现读）

### 0.1 仍在的旧账

| 旧账（出处） | 原级 | 本轮判定 | 现读证据 |
|---|---|---|---|
| 桌面 webview CSP 全缺 + `withGlobalTauri` + `vvh_request` 不受 ACL 管（09 §2） | P0 | **仍在** | `src-tauri/tauri.conf.json:13`（`"withGlobalTauri": true`）、`:29`（`"csp": null`）；四入口 HTML grep CSP 均零命中。RPC 线闸序已完整（`gate_rpc` 四闸 + `rpc_reply` catch_unwind），剩余风险＝webview 内任意脚本可调 `vvh_request` 打全部 deskLocal 臂，防线全押在 gates 层＋webview 不被注入 |
| CI 不跑任何 Rust 测试（09 §4） | P1 | **仍在，且风险当场兑现** | `.github/workflows/ci.yml:1-13` 明文豁免；本轮在工作树未提交改动里实测抓到一颗编译级错误（N1）——任何一棒没跑 `cargo check` 的 Rust 提交都能带编译错进分支，正是这格预言的形状 |
| `copy_entry_rec` 丢链接清单（09 §3/06） | P1 | **HEAD 仍在；工作树修复半成品带编译错** | HEAD 的 `mcpserver.rs::copy_entry_rec` 仍传临时 `&mut Vec::new()`；工作树 diff 已改签名但见 N1 |
| `agent.rs` 子进程 stderr 串行读＝管道死锁 | P1 | **仍在** | `agent.rs:730-767`：stdout 读到底 → 才 `read_to_string(stderr)` → 再 `wait()`。stderr 写满管道缓冲被阻塞、stdout 不再产出 ⇒ 父子互等。同仓正解在 `mcpserver.rs:5056-5057`（双读线程抽干）——agent.rs 没有该保护 |
| 巨型文件（09 §8 #7） | P3 | 仍在 | `protocol.rs` 12,534 行 / `mcpserver.rs` 5,236 行 |
| unwrap 生产面未穷尽（09 §8 #5） | P2 | 仍在 | 本轮补出 3 颗用户可达实例，见 panic 面 |
| 桌面无端到端真链门禁（09 §7/06 §5） | P2 | 仍在 | 真链仍只在红队手动台架 |

### 0.2 已修（逐格验证在位）

| 旧账 | 现读证据 |
|---|---|
| `refuse_link_escape` 非 ASCII 根 panic | ✅ `protocol.rs:6489-6493` `canon_under_root`（`str::get`＋逐字节比较）＋四格单测 :8265-8283 |
| `serve_one_pipe` 无并发帽 | ✅ `mcpserver.rs:47-52`（MAX_LIVE_CONNS=32＋ConnPermit Drop）、:4881-4887 |
| 换根退役 probe 无超时 | ✅ `mcpserver.rs:56-58` 常量化、:4547-4561 Instant 硬预算＋RETIRE_PROBE_FAILED 上账 |
| `agent.rs` 夭折硬报 `exitCode:0` | ✅ `agent.rs:774-791` 取真 status |
| `fs.import` 跳目录闸只查 destDir | ✅ `mcpserver.rs:2221-2229` 落点复检 |
| `fs.appendTextFile` 桌面臂缺失 | ✅ 注册表 :743-751＋实体 :1397-1425 |
| `res.searchProject` 桌面臂缺失 | ✅ :963-971＋分发臂 :4136 |
| `compile.compileAndShow` 假编译 | ✅ 语义诚实化（:1338 明说只发 ideOpen） |
| 09 §5「gates.rs 生产 panic」两格 | 定位有误：在 `#[cfg(test)]` 内非生产区 |
| 09 §5「protocol.rs:1121 unreachable」 | 复核真不可达（前置 continue） |
| 审计 R451/R452 竞态（H1/H2） | ✅ `audit.rs:69-87`、:384-460 |

## 1. P0（数据损坏/编译断）

### N1【P0·工作树】未提交改动含编译错误：`fs_duplicate_file_tool` 引用未定义的 `links`
- 位置：`src-tauri/src/mcpserver.rs:1984`+`:1989`（工作树 diff，未提交）
- 证据：diff 里 `let _ = copy_entry_rec(&src, &copy)?;` 整颗丢弃返回的 `(u64, Vec<String>)`，两行后却写 `if !links.is_empty()`——本作用域无 `links` 绑定 ⇒ E0425，`cargo check` 必红。同文件 :2041（duplicateFolder 支）修法是对的——只有 duplicateFile 这支是半成品（就算补绑定，单文件支 links 恒空，正确形状是删掉那两行）。
- why：在岗代理修 09 号旧账 #3 时的中间态。三事实叠加：① CI 不跑 cargo；② 本机重编译滞留；③ 若按当前工作树落提交，桌面壳二进制编不出来。

## 2. P1（功能坏/安全闸缺口）

### N2【P1·panic】`format_context_block` 字节切片截断：CJK 正文可命中非字符边界 panic
- 位置：`src-tauri/src/agent.rs:168-170`
- 证据：`&block[..CONTEXT_BLOCK_CAP]`（12000 字节）在字节落在多字节码点中间时 panic（纯 CJK 场景概率约 2/3）。可达性：agentRun RPC → run() → :588 同步调用（thread::spawn 之前）⇒ panic 被 catch_unwind 接住折成 HOST_PANIC ⇒ **用户表现＝agentRun 每次都回「宿主处理这枪时 panic」**，agent 起不来。同文件 :85 翻译层用 `chars().take(160)`（字符安全）证明作者知道这族坑，唯独这颗帽漏了。修法一行：字符边界回退。

### N3【P1·安全闸覆盖缺口】「快照族写面」五处落笔绕过 `refuse_link_escape`——含 agent 可达、免审批卡的 `host.saveExportFile`
- 位置（全部走 `write_with_snapshot` 直写、无链接逃逸闸）：
  - `protocol.rs:323`（doc 通道 edit，画布自动保存）
  - `protocol.rs:651`（new_doc_at）
  - `protocol.rs:2282`（copy_to_sandbox_at，MCP host.copyToSandbox）
  - `protocol.rs:2324`（import_legacy_at，MCP host.importLegacyData）
  - `protocol.rs:2005`（save_export_at，MCP host.saveExportFile——agent 面）
- 证据链：链接逃逸闸只挂 6 处（write_text_at:6569、create_file_at:6697、create_folder_at:6714、rename_path_at:7412、copy_path_at:7764/7766）；MCP `fs.*` 八颗另经 arg_uri_scope junction 复检也罩住了。但上面五处是**第二种写原语**（write_with_snapshot 直写），词法层只有 `sanitize_rel`——工程内一颗 junction（linkout → D:\somewhere）在字面路径全在根内的前提下，落盘写到工程外。以 saveExportFile 最重：requires_approval:false 且 facts_for 落 none＝**零事实、免点头的出根写**。快照支还会把工程外文件的旧字节读进 .vv/snapshots（fs::read 跟链接），污染回退网。
- why：A2 修法判据「这批工具的契约就是工程内」对快照族写面同样成立，闸没跟上。修法：五处落笔前各挂一次 refuse_link_escape。

### N4【P1·死锁残留】agent.rs 子进程 stderr 串行读
- 位置：`src-tauri/src/agent.rs:730-767`
- 补充触发面：claude/aider 长轮次向 stderr 吐警告与进度（aider 的 diff 提示、claude 的 MCP 握手日志），64KB 不算难到；命中后症状＝「agent 卡死无输出、也无 done/error」——与「点了没反应」家族最难归因的形状同款，宿主 panic hook 不响（纯互等）。

## 3. P2（质量债/边界缺陷）

### N5【P2·资源】copyPath 目录支无聚合字节帽：两段式整夹读进内存，上限 ≈ 25.6GB
- 位置：`protocol.rs:7788-7809`
- 证据：目录支先 walk_subtree 收清单，逐颗验单文件帽 64MB，然后每颗文件**全部字节**堆进内存（:7805-7808），全读完后才落盘。颗数帽 400 × 64MB = 25.6GB 上限；total 变量累加了却从不比较帽（:7798）。对比删面有聚合帽 64MB——同族裁量，拷面漏了。

### N6【P2·吞错】PENDING 审批表毒锁静默吞＋裸 unwrap 混用
- 位置：`approval.rs:129-131`、:158-160（`if let Ok(mut m) = PENDING.lock()` 毒锁时静默跳过）；对照 main.rs:171、protocol.rs:373（裸 unwrap，毒化后每枪 HOST_PANIC）。
- why：前者违反「失败要说出口」——审批卡永远等满 540s 超时拒而账上无一句原因。两处应统一 `unwrap_or_else(|p| p.into_inner())`（仓内先例：snapshots.rs:87、mcpserver.rs:3792）。

### N7【P2·平台】audit.rs posix 支 random_32 用 fs::read("/dev/urandom")＝永不返回
- 位置：`src-tauri/src/audit.rs:145`
- 证据：fs::read 读到 EOF 为止，/dev/urandom 永不 EOF ⇒ 非 Windows 构建上首用 MAC 钥匙即无限读＋内存无限涨。同仓 mcpserver.rs:212 用 read_exact（正确）——一正一误。桌面仅 Windows 发货，降 P2；一行修法。

### N8【P2·路径】api_rel 不拒 Windows 保留设备名与 NTFS ADS 冒号——✅ **已修（接手批一，2026-11-22）**：api_rel 补两角闸（保留设备名逐段 stem 拒含带扩展名边界＋段内 ADS 冒号拒，大小写不敏；正向防误伤钉四案）；专属测试在册
- 位置：`protocol.rs:783-827`
- 证据：词法闸挡了 ../盘符/绝对/空白/尾空格点/格式字符/混写，但没挡：① 保留名 CON/NUL/AUX/COM1..9/LPT1..9（含 NUL.txt 边界）——writeTextFile {"path":"NUL"} 会「成功写 0 处」回 ok:true；② 段内冒号 top.v:ads ＝ NTFS 备用数据流，写进 ADS 不产生可见文件而回包报成功。
- why：都是「回包说成功、盘上没那颗」的谎话家族。sanitize_rel 已把 : 换 _，api_rel（API 面）反而没挡，两道闸方向反了。

### N9【P2·阻塞点】同步 command 在主线程跑重活：pick_project_folder / swap_project_root
- 位置：`main.rs:622-631`（blocking_pick_folder 在同步 command）、:636-699（换根：校验+watcher 重起+mcpserver::ensure〔含 1s 退役 probe〕+term::close_all+user_tools 重装）
- 证据：本仓自己的注释钉了纪律——protocol.rs:75-78「不带 async 的命令在主线程执行」「blocking 族⛔ 主线程（事件泵堵死）」。vvh_request 因此标了 async，而这两颗恰好违反：对话框/换根期间主线程事件泵停摆，vvh-message 推送排队延迟。R336 的「rfd 异线程 owner 永挂」教训又使不能简单改 async——两个约束打架，现状是未验证的折中（R455 K2 落地后无真机点验记录）。

### N10【P2·吞错】claude_mcp_args 临时配置写失败＝静默裸跑
- 位置：`agent.rs:508-511`
- 证据：`if fs::write(&file, cfg).is_err() { return Vec::new(); }`——claude 在无桥裸模式起跑，且无 eprintln（对照同函数 :489/:497 两支都有留痕）。

### N11【P2·并发】快照索引跨进程剪枝竞态：prune 的整档重写不拿 append.lock
- 位置：`snapshots.rs:297-336`
- 证据：追加侧有跨进程锁（append_index_line:265-294）；剪枝的读-改-写全程不取锁。两壳同工程时：A 壳 prune 在读→写窗口里，B 壳 append 的整行被重写抹掉（槽在盘上、索引行没了＝孤儿槽）。文件头自承裁决兜的是追加单点原子，没兜 prune 的 RMWA。

### N12【P2·资源】审计账只增不剪
- 位置：`audit.rs` 全文（写侧 log_digest:670-776 无滚动/剪枝；读侧只处理扩展壳写的 audit.roll）。
- 证据：忙日账档几十 MB 后 sys.selfCheck 每次全量扫盘（mcpserver.rs:4334-4358）。

### N13【P2·资源】res.parseFile 无读帽＋Vec<char> 内存放大 ~10×
- 位置：`mcpserver.rs:3112-3164`（res_read_project_file 有 2MB 帽，res_parse_file 无）+ `protocol.rs:3731-3740`（同时持两份 Vec<char>＝8 字节/字符）。
- 证据：agent 可点名工程内任何 .v——100MB 档 ⇒ fs::read 100MB + lossy String 100MB + 两份 Vec<char> ≈ 1.6GB。回包帽（256KB）收得住出口、收不住解析期内存。

## 4. P3（屎山指标/治理）

- 超长函数热点（>120 行）：`mcpserver.rs::handle_line_inner`（232 行——五道闸+分发+对账一体，改一颗闸全档红的放大器）；`protocol.rs::project_doctor_json`（198 行）；`graph_model_json`（179 行）；`copy_path_at`（133 行）；`delete_path_at`（125 行）。
- 重复实现（大多有钉、物理并存）：err_code 两份（mcpserver.rs:3686 注释自认「⛔ 值得共享」）；三棵走树器并存（scan_rels/project_store_walk/sandbox_rover，各自头注声明「⛔ 互借」）；根规范化两份；绑定链读侧两处 dir-chain 逆推。
- 死代码面干净：测试专用件全部正确挂 #[cfg(test)]；唯一新增死代码风险＝N1 那支。
- watcher 事件风暴内存面：合并窗固定尾窗正确，但 notify→mpsc 通道无界，噪声过滤只挡五段——用户在别的目录连跑构建时事件堆积无上界（观察项）。
- emoji/多字节跨块：take_lines 修正在位；路径比较 lossy 损失仅限非法 UTF-8 文件名（Windows 少见）。无新发现。

## 5. 深度清单逐条小结（无新患的维度给结论）

1. **锁序与死锁**：三把进程内锁序恒定无环——TABLE → SNAP → append.lock → LIVE；CONFIG_WRITE_LOCK 与 TABLE/SNAP 零互调（四臂逐个核对）。watcher 线程只读事件+emit、不碰任何锁（纪律成立）。async command 上的阻塞点＝N5/N9；唯一死锁残留＝N4（跨进程管道，非锁）。**无锁序倒置新患。**
2. **panic 面**：生产区可确定清单＝N2（新，用户可达）、N7（平台）、claim_bridge 的 CUR/SKIPPED.lock().unwrap()（概率极低列观察）；编入资产 JSON 的 expect 全吃 include_str! 仓库档＝fail-fast 设计。
3. **错误吞噬**：snapshots/audit 的 eprintln 族全带下落语义，纪律良好。新抓＝N6（PENDING 毒锁）、N10（claude 无桥静默）；另 mcpserver.rs:3379（graph.impact 读不动的档「它坏它的」）与 :2233（fs.import 丢 _links 与 duplicateFolder 两种诚实度，随 N1 定夺）。
4. **路径与平台**：api_rel 词法闸是本仓最硬的一段（N8 是仅剩两角）；strip_verbatim 修在位。拷面 walk_subtree 不跟链接（环安全）、删面 delete_tree_with_snapshot 先逐档 fs::read 快照——若树内是**指向树外的文件符号链接**，快照会把目标内容拷进槽（restore 时把工程外内容写回工程内＝窄面），建议与 N3 同批给删面 links 清单消费起来（现在传 &mut Vec::new() 丢弃）。
5. **并发**：channel 满塞/断线（RT-13 在位）；线程泄漏（ConnPermit+ConnGuard 双 guard 兜住）；notify 重入（合并窗正确）；多字节跨块（take_lines 正确）。
6. **资源**：句柄无泄漏面；快照网 claim_seq_slot 原子占位＋prune 卡 stuck（R433 在位；跨进程缝隙＝N11）；审计账（N12）。
7. **屎山**：见 §4。

## 6. 修复优先级建议

| 序 | 条 | 建议批次 |
|---|---|---|
| 1 | N1 工作树编译错（在岗代理手边，两行内修掉） | **立即**（落提交前必须过 cargo check） |
| 2 | N2 format_context_block 字符边界 | R458 首批（一行修＋CJK 夹具格） |
| 3 | N3 快照族写面挂 refuse_link_escape（5 处＋删面 links 消费） | R458 首批（A2 收尾刀，带 junction 真夹具） |
| 4 | N4 agent.rs stderr 双线程抽干 | R458（照 run_shell 现成形状抄） |
| 5 | N5 copyPath 聚合帽；N7 urandom；N8 保留名/ADS；N10 eprintln | R458 第二批（全部小刀） |
| 6 | N6 锁统一、N9 主线程阻塞真机点验、N11 prune 进锁、N12 审计 roll、N13 parseFile 帽 | R459（各自独立小批） |
| 7 | 旧账 CSP（#1）与 CI cargo（#2） | 需产品/基建裁决，非单刀 |

**一句话总评**：这套 Rust 宿主的闸面、账面、回滚面纪律密度远高于常见桌面壳（旧账 15 格里 9 格真修且修法带反向自证测试），但「第二写原语」（快照族）是整套防线建成时漏点名的一整族、agent.rs 是唯一没跟上「双读线程抽干」纪律的子进程线——加上 CI 不跑 cargo 的旧地基，本轮抓到的 P0/P1 恰好全部落在「防线之外的第三条路」上。修完 N1–N4 四刀，宿主面没有已知的用户可达致命路径。
