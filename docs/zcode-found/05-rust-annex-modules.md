# 审查⑤：Rust 旁支模块全量深读（只读）

> 快照：分支 `agent` · HEAD `c898510`。**工作树含在岗代理在途改动，如实分列**：
>  - `src-tauri/src/protocol.rs` 未提交 diff（+32 行）：**审查② N3 的五处快照族写面正在补挂 `refuse_link_escape`**（doc:edit／newDoc／saveExportFile／copyToSandbox／importLegacyData 五处闸全在 diff 里，注释自标「R458 / zcode-found 02-N3」）——即 ② N3 在 HEAD 仍在、在工作树正在修；
>  - `src/app/TerminalPanel.tsx` 未提交 diff：本文 P1-1 引用的 seq 消费行（:107/:214）读自该在途版本（行号随提交可能漂移）；
>  - `agent.rs`、`Home.tsx`、`projectSymbols.ts` 同批在途（未深读，归 ②/① 线）。
> 覆盖：逐行深读 `term.rs`（887 行）、`search.rs`（776 行）、`user_tools.rs`（706 行）、`process.rs`（77 行）、`agent_oc.rs`（1114 行）、`agent_checkpoint.rs`（520 行）；交叉核对 `protocol.rs` 写面家族全部 `write_with_snapshot` 调用点、`snapshots.rs::write_with_snapshot` 本体、`rollback.rs` 全文、`approval.rs::request` 阻塞语义、`main.rs:781` 命令注册、前端 `TerminalPanel.tsx` 的 seq 消费。
> 边界：`mcpserver.rs`/`protocol.rs` 生产区只取与本审查交叉的切面（写面家族、dispatch），主体归 ②；未跑 cargo/build/test；零改动工作树文件，唯一写入＝本报告。
> 对齐声明：本报告⛔ 复报 ② 的 N1–N13。N2/N3/N5/N7/N9/N13 在文中只作**家族锚点**引用，每一条列的都是这些家族在旁支模块的**新实例/新位置**或旁支自查结论。

## 0. 快速结论

旁支六档的总质量不均匀：`process.rs`/`agent_checkpoint.rs`/`user_tools.rs` 安装链纪律良好（卫兵 drop 齐、字符安全切片、失败带 why），`term.rs` 的 Windows 主路径经三格生死证钉过但有两颗竞态窗和一颗 posix 平台镜像病，`agent_oc.rs` 是本批最弱的一档（四颗 P1/P2 全在这一档：N2 家族漏网点、跨阻塞持锁、无界 stderr、死亡不清槽），`search.rs` 的搜索面帽子齐但**替换面**漏了三颗（家族闸、单档展开帽、静默跳读）。

另有一颗**流程级发现**：在途 R458 的 N3 修批五处闸都挂上了，但**家族第 6 处（search.rs:419）不在批内**——见 P2-1，建议趁修批在手边一并收掉。

---

## 1. P1（数据丢失/用户可达 panic）

### P1-1【P1·竞态丢数据】termControl read 的 `to` 与 `data` 两次取锁：输出洪流下前端游标跳过未读字节
- 位置：`src-tauri/src/term.rs:488-490`
- 证据：read 支先 `s.ring.lock().unwrap().read_from(since)` 取数据（488），**随后**再一次 `s.ring.lock().unwrap().next_seq()` 取 `to`（490）——两锁之间读线程可自由 append（`spawn_reader` term.rs:319-322 与 RPC 并发跑）。窗口内 append 过 ⇒ 回包 `data` 覆盖 `[from, X)` 而 `to = Y > X`。前端**消费的就是 `to`**：`TerminalPanel.tsx:214` 排干循环 `seqRef.current = r.to`（attach 同款 :107）——游标直接跳到 Y，`[X, Y)` 一段字节既不在本次 data 里、下次 read 又从 Y 起拉＝**静默丢失**。term.rs 头注自钉的「数据本体零丢」（:18、:330-331 两处）被这颗竞态在洪流下打破——输出越快（`type` 大档、构建日志）窗口命中概率越高，且每次信号后的补拉都是一次掷骰。
- why：环形缓冲＋seq 游标整套设计的前提是「`to`＝本次 data 的终点」。修法一行：`read_from` 在同一把锁里连 `next_seq` 一起交回（或回包改 `"to": from + data.len()`）。同函数 push_term_data:321-322 还有一处同形双锁（append 后另取 next_seq 发信号）——信号语义无害（前端按游标补拉、按最新 seq 排干），但建议同刀收掉。
- 反向自证建议：夹具让读线程在 data 锁与 to 锁之间注入 append（Ring 可测），断言 `to == from + data.len()`。

### P1-2【P1·panic】agent_oc.rs:301 字节切片截断：sidecar 坏行带中文即 panic——N2 家族第二颗（agent.rs 已修、这颗漏网）
- 位置：`src-tauri/src/agent_oc.rs:301`：`eprintln!("[vv-agent-oc] 丢下 sidecar 的坏行: {}", &t[..t.len().min(200)]);`
- 证据：`t` 是 sidecar stdout 的非 JSON 行（trim 后 &str），`[..200]` 按**字节**截断——第 200 字节落在 CJK 多字节码点中间即 panic（纯中文日志行概率约 2/3）。可达链：sidecar 往 stdout 打了非 NDJSON 行（opencode serve 的横幅/告警、sidecar 自身 bug）→ 读线程进 Err 支 → panic **杀死读线程**。后果三连：① stdout 从此没人抽干 → 管道写满 → **sidecar 整体反堵假死**；② 读线程尾部的清单例＋error 事件（:306-318）永不执行 → 前端不知道断了 → 聊天窗哑（正是本档头注誓言要防的那族，「r423 真机批实锤」）；③ 兜底 emit 不发。对照：同族 N2（agent.rs:168 `format_context_block`）已在 R458 修掉（agent.rs:173 `while !block.is_char_boundary(end) { end -= 1; }` 修法＋:824 反向自证格在案）——修批只点了 agent.rs 一处，agent_oc.rs 这颗兄弟实例没跟上。
- why：修法照 agent.rs:173 现成形状抄（字符边界回退或 `chars().take(200)`）；建议同格补反向自证（构造 199 字节＋3 字节 CJK 的坏行）。

---

## 2. P2（安全闸缺口/死锁/资源）

### P2-1【P2·家族闸】replace 落盘 `write_with_snapshot` 无 `refuse_link_escape`——N3 家族第 6 处，且不在在途修批内
- 位置：`src-tauri/src/search.rs:419`
- 证据链：`replace_in_file` 末笔 `crate::snapshots::write_with_snapshot(root, &path, out.as_bytes())`——全档 grep 无一处 `refuse_link_escape`。`write_with_snapshot` 本体（snapshots.rs:85-108）只有词法 `strip_prefix(root)` 判内外：路径字面在根内、实际穿过 junction 时，① `fs::read(path)` 把**工程外文件**的旧字节读进 `.vv/snapshots` 槽（回退网污染，② N3 同款机制）；② `atomic_write` 穿 junction 落盘到工程外。**家族普查全集**（本轮 HEAD＋工作树现读）：
  - ✅ 在途 R458 已挂闸（工作树 diff 在场，未提交）：protocol.rs:324（doc:edit）、:668（newDoc）、:2026（saveExportFile）、:2307（copyToSandbox）、:2353（importLegacyData）——② N3 五处全在；
  - ❌ 仍无闸：**search.rs:419（replace）**、rollback.rs:100（restoreSnapshot，rel 过 api_rel 词法闸）、user_tools.rs:385/387/389/394（install_project_tool 四写点，name/version 过正则）、user_tools.rs:475（rollback current 指针）、protocol.rs:1181 `write_json` 族（绑定表/元表落盘，下游 rel 过 api_rel）；
  - ✅ 核实不属闸对象：protocol.rs:2051 save_export_ui_at（路径来自**原生另存对话框**，用户亲手选落点＝设计上就是工程外写，⛔ 归闸）；protocol.rs:6813 init_project_at（常量路径 `.vv/project.json`/`.vv/.gitignore`）；mcpserver.rs:2127 fs.createFile（上游 arg_uri_scope junction 复检罩住，② 在案）。
- 可达性如实说：search/replace 的 rel 由 `walk_files` 产出，走树两端不沾链接（search.rs:197-212 `file_type()` 对 symlink/junction 两支都不中＝跳过），故**直接**逃逸需要 TOCTOU（walk 与写盘之间该档被换成链接）或硬链接别名（refuse_link_escape 现判据也不查硬链接——全家族共同边界）。闸的价值在防御纵深＋快照污染面的封死＋与 N3 修法判据（A2：这批工具的契约就是工程内）对齐，且**修批正在手边**——五处挂了第六处不挂，下次普查又是「漏网家族」的起点。
- why：照在途 diff 同款一行挂闸（`refuse_link_escape(root, &path, "replaceInProject", "写", true)?`）＋protocol.rs:10427 那格反向自证族里补一颗。

### P2-2【P2·展开无帽】replace_in_file 单档替换产物无上限：一颗 2MB 档可放大 ~500×（≈1GB 内存＋盘写）
- 位置：`src-tauri/src/search.rs:384-422`（无帽本体）、`:484`（REPLACE_MATCH_CAP 事后检查）
- 证据：`replace_in_file` 对整档 `captures_iter` 逐处替换，`out` String 无上限增长。算术：单档帽 2MB（SEARCH_FILE_BYTES_CAP），query 最短 1 字符 ⇒ 每档最多 ~200 万处命中，replacement 帽 512 字符 ⇒ `out` ≈ 200万 × 512 ≈ **1GB**，随后 `write_with_snapshot` 同量落盘。`REPLACE_MATCH_CAP = 10_000` 只在**整档替换完成后**检查（:484 `if replacements >= REPLACE_MATCH_CAP { break; }`）——单文件内部的病态在检查发生前已经全额发生。对照：搜索面每行有 SEARCH_LINE_MATCHES_CAP=32（:245）、展示折帽 400 字符——同一档搜索侧有帽、替换侧漏。1GB 档（大仓产物）×全字面命中 `a` → `aaaa…` 一族＝一次手滑把内存顶到 OOM 边缘＋写一颗 1GB 档进工程（快照网还存一份旧版）。deskLocal 免审批（按钮那一击＝人），病态 query 是用户自己写的，属「自伤面」而非攻击面——但形状与 ② N5（copyPath 聚合帽）同族：**账累加了、帽没拦在发生之前**。
- why：replace_in_file 加单档展开字节数帽（如 out.len() 超 8MB 即 Err「这一档展开后太大，收窄 query/replacement」），帽咬要进回包（truncatedReason 或逐档错误）。

### P2-3【P2·死锁残留】agent_oc `write_locked` 持 OC 全局锁跨阻塞 stdin 写：sidecar 停止消费 ⇒ 整个子系统锁死、停止按钮失灵
- 位置：`src-tauri/src/agent_oc.rs:369-376`（write_locked 本体）、`:378-389`（write_line/write_running 先取 OC 锁再写）
- 证据：`write_line`/`write_running` 拿 `OC.lock()` 后把 `&mut Option<OcSidecar>` 递进 `write_locked`，后者做 `s.stdin.write_all(line).and_then(flush)`——**锁全程握着**。stdin 是匿名管（64KB 缓冲），sidecar（node）若停止消费（卡死、暂停、opencode serve 挂起）⇒ write_all 无限期阻塞 ⇒ OC 锁永持 ⇒ 所有排队者堵死：下一轮 `ensure`（:336）、`agent_oc_reply`（审批应答！:505-511）、`agent_oc_abort`（**停止按钮**：515-521 同走 write_running）、`agent_oc_models`、`agent_oc_checkpoints`。即「sidecar 卡住」升级成「审批应答不了＋停止按不了＋面板数据全死」，且 abort 本来是冲着解卡去的。对照同仓纪律：term.rs write（:469-473）**先把 stdin_w 句柄从锁里拷出来、锁落了再 WriteFile**——同一家族的正确形状就在隔壁档。agent.rs:730-767 的 stderr 串行读（② N4）是管道死锁的另一族；这颗是锁死锁，触发面更窄（需 sidecar 停止消费）但后果面更宽（审批/停止一起陪葬）。
- why：照 term.rs 形状把 `stdin` 句柄（ChildStdin 可 take/clone 或经 try_lock＋超时）与锁解耦；最低成本改法＝write 前先 `try_wait` 验活＋把写挪出锁（写失败再回锁清单例）。

### P2-4【P2·安全闸缺口】user_tools 回滚臂绕过 RT-16④ 指纹对账：换绑脚本经 rollback 免检换装进册
- 位置：`src-tauri/src/user_tools.rs:464-485`（rollback_project_tool）、对照闸本体 :441-448（load_project_tools）
- 证据：RT-16④ 的威胁模型＝「有盘写面的攻击者装后换 tool.mjs」，闸＝重载时对账 `tool.sha256`（装时批准的指纹），漂移＝拒载进 skipped（:444-448，反向自证格 :605-635 在案）。但**只有启动装载这一支挂了闸**：`rollback_project_tool` 读目标版 tool.mjs（:474）后直接 `reg().insert(...)`（:479-483），`sha256` 字段填的是**现算**的盘上指纹（:481 `sha256_hex(&script)`）——既不读 tool.sha256、更不比对。攻击者换掉 v1.0.0/tool.mjs 后，用户（或前端流）执行一次「回滚到 v1.0.0」＝换绑脚本免检进册，`user.runTool` 立即可跑。测试面也只钉了启动支（reload_refuses_swapped_tool_bits）——回滚支的洞没有格。
- why：rollback_project_tool 在换装前照 load_project_tools 同一颗对账（读 tool.sha256，缺席/漂移＝可读拒句）；两支共用一颗 `verify_fingerprint(vdir) -> Result<(), UserToolErr>` 主人。

### P2-5【P2·主线程阻塞】agent_oc_rewind 同步 command 在主线程跑全仓 git＋最长 540s 审批等待——N9 家族新实例
- 位置：`src-tauri/src/agent_oc.rs:687-824`（同步 `#[tauri::command]`）、`:615-644`（rewind_gate→approval::request）、`:750-766`（影子 commit）
- 证据：main.rs:781 注册为非 async command；本仓自钉纪律（protocol.rs:75-78，② N9 引）「不带 async 的命令在主线程执行」。`agent_oc_rewind` 主线程上依次跑：`rewind_touch_list`→`capture_tree`＝**全仓 `git add -A`**（大仓秒级到十秒级）＋ diff＋（点头后）又一次 `shadow_commit` 全仓 add＋可能 `restore_from_tree`（read-tree/checkout-index/status 三趟 git）——中间还隔着 `approval::request`＝`request_verdict_blocking`（approval.rs:167-172，APPROVAL_TIMEOUT 540s 阻塞等回执）。主线程事件泵冻结整个流程：秒级（小仓）到**最长 9 分钟**（人没答卡）。vvh_request 是 async（② N9 在案）故审批回执 RPC 不至于死锁，但窗口白屏／「未响应」逃不掉——比 ② N9 的对话框/换根（秒级）重一个量级。前端卡面渲染线移交在案（:613-614 自注「未接线前卡面落 none 空白支」）＝这条阻塞链**尚无真机点验记录**，R455 K2 的教训（折中未验＝最危险的一格）在此重演。
- why：改 async command（与 vvh_request 同列）或整颗挪 spawn 线程（agent_oc::run 的 detach 先例就在同档 :415）；审批等待必须离开主线程。

### P2-6【P2·资源】agent_oc stderr `read_to_string` 无界积累：长驻 sidecar 的 stderr 全量进内存，读失败即弃管
- 位置：`src-tauri/src/agent_oc.rs:194-203`
- 证据：stderr 线程 `err.read_to_string(&mut s)`——读到 EOF 为止，**全部输出积在一张 String 里**，只在 sidecar 死后打印。sidecar 是长驻单例（多轮会话），opencode serve／桥的告警若多话（MCP 握手日志、请求错误逐轮累加）⇒ 内存随会话时长单调涨、无帽无滚动。对照：agent.rs 的 stderr 串行读是「先 stdout 后 stderr」的死锁族（② N4），mcpserver.rs:5056-5057 的正解是双读线程**抽干**；这颗抽干了但**无帽**——同一条纪律的两半各缺一角。次生：`read_to_string` 遇非 UTF-8 即 Err 退出线程 ⇒ stderr 从此没人读 ⇒ 管满后 sidecar 写 stderr 阻塞 ⇒ 与 P2-3 同形的假死。
- why：循环 `read(&mut buf[8KB])` 逐块丢（或逐行 eprintln 折行）＋总量帽（如 1MB 后只计数留尾）。

### P2-7【P2·状态机】sidecar 死亡不清 PENDING_RESTORE 槽：会话回滚永久拒到重启
- 位置：`src-tauri/src/agent_oc.rs:100`（槽）、`:306-318`（EOF 清理——只清 OC 不清槽）、`:650-659`（claim）
- 证据：`claim_pending_restore` 占位后，槽的释放只有三条路：rewound 落定取走（:252-261）、revert error 按 cpId 清（:283-289）、rewind 流程自身 Err 收尾（:820-822）。**sidecar 硬死**（kill/崩溃/换根杀旧）发不出 rewound 也发不出 error——读线程 EOF 清理（:306-318）清了 OC 单例，`PENDING_RESTORE` 原样留着。下一轮 prompt 重建 sidecar 后，用户再点会话/两者回滚＝`claim_pending_restore` 恒拒「上一颗会话回滚还没落定（#N）」——**直到应用重启**。恰好 sidecar 崩溃是最可能让 revert 落定事件丢失的场景（上下文随进程丢），错误恢复路径自己被上一枪的槽锁死。
- why：读线程 EOF 收尾里，若槽的 cp_id 属于死掉的这颗 sidecar（或无条件——槽本来就是单会话语义）就清槽并 eprintln 留痕；`ensure` 重建 sidecar 处（:347）同位兜一道。

### P2-8【P2·平台镜像】term.rs posix `new_token` 用 `fs::read("/dev/urandom")`＝永不返回——N7 家族第二颗
- 位置：`src-tauri/src/term.rs:115`
- 证据：`std::fs::read("/dev/urandom")` 读到 EOF 才回，urandom 永不 EOF ⇒ 非 Windows 构建上**首次开会话即无限读＋内存无限涨**——与 ② N7（audit.rs:145）逐字同病、逐字同源（都写在「凭证发生器」里，audit 修判时这颗没跟上）。同文件同函数的 Windows 支（:107 BCryptGenRandom）正确。桌面仅 Windows 发货 ⇒ P2（同 ② N7 的裁量）；一行修法照 mcpserver.rs:212（`read_exact`）。
- why：`File::open("/dev/urandom")?.read_exact(&mut buf)`——与 audit.rs 修批同刀同序收掉。

### P2-9【P2·竞态】term.rs open 帽 TOCTOU：len 检查与 insert 之间隔整段 spawn——并发开可 9 颗过闸
- 位置：`src-tauri/src/term.rs:431-433`（帽检查）、`:445`（insert）
- 证据：`sessions().lock().unwrap().len() >= TERM_SESSION_CAP` 的锁是 if 条件里的临时卫兵，语句末即落——从检查到 `insert`（:445）中间隔着 cols/rows 解析＋`spawn_conpty` 全套（两对管、CreatePseudoConsole、CreateProcessW、Job 挂接——毫秒到几十毫秒）。vvh_request 是 async command ⇒ 两枪 termControl 可并发跑在两个 tokio worker 上 ⇒ 双双过帽检查、双双 insert ＝ 8 帧放进了 9 颗 shell。帽的使命（「一颗 UI 病起一屏 shell」）在并发脸下软化。前端正常单发，属契约级竞态而非现实高频——P2 尾档。
- why：检查＋占位一步（预占 id＋插占位条目再 spawn，spawn 失败回拔），或整段 spawn 持锁（spawn 已是非阻塞 API 集合，持锁代价可接受——但注意 CreateProcessW 毫秒级持锁会顶住 list/close，取舍随修者）。

### P2-10【P2·吞错】replace 静默跳读：读失败/独占锁的档不计数不点名，「部分替换」演成「完整完成」
- 位置：`src-tauri/src/search.rs:386-391`（Ok(None) 六路静默出口）、`:477-479`（None＝不计不报）
- 证据：`replace_in_file` 的 metadata 失败/非文件/超帽/读失败/二进制探针/UTF-8 档全折 `Ok(None)`，`replace_at` 对 None 只 `=> {}`——回包 `filesChanged`/`replacements`/`truncated:false` 对用户呈现完整成功。Windows 现实面：另一进程独占打开的档（IDE 持锁、Word 开着的 md）`fs::read` 当场 sharing violation ⇒ **用户点名要全仓替换，恰恰改不动的那些档一声不吭被跳过**。搜索面同形跳读是降噪（回包没骗人——「没搜到」与「搜不动」对只读语义等价）；替换面是写语义，「跳过的档」本身就是用户必须知道的事实。对照本仓其它写面的口径：save_export_at 写失败整单 Err 说人话、replace 半路写炸也 Err＋点名（:383 注释自钉「写炸⛔ 静默」）——唯独「读不动」这条路静默。
- why：回包加 `skipped` 计数（或 skippedFiles 明细帽 50）＋truncatedReason 家族添 `"skip"`；跳读原因（读失败 vs 二进制 vs 超帽）至少计数分桶。

---

## 3. P3（边界缺陷/保真角/普查登记）

- **P3-1** term.rs:276 `token: new_token()?` 在进程/PTY/管全套起完之后才失败——Err 路径漏 hpc、in_w、out_r、pi.hProcess 四柄（Job 随 JobGuard drop 收树＝cmd 会死，柄成死账）。BCryptGenRandom 失败概率极低；修法＝token 生成提前到 spawn 前。
- **P3-2** term.rs:453 `b64d` 先全量解码后验 TERM_WRITE_CAP：1GB base64 实参先分配 ~750MB 再拒 TOO_LARGE。入口先按 4/3 估长再解码即免（deskLocal 本机信任域，自伤面）。
- **P3-3** term.rs:629-636 interrupt BFS：进程快照→逐颗杀之间存在 **PID 复用窗**（后代死了、pid 被新进程接走＝误杀无关进程）——Windows 平台固有，建议注释钉一句（本档「语义差照实说」纪律的同类）。
- **P3-4** search.rs:360-367 `expand_js_replacement` 的 `$0` 落进 `caps.get(0)`＝展开成整颗命中——JS 词表外应原样留 `$0`（词表钉子 :343-345 自称「$1..$99＝捕获组」，$0 不在册）；保真角，改 `t >= 1` 一处即齐。
- **P3-5** user_tools.rs:417-460 load_project_tools 两角：① 注册键＝**目录名**（readdir）而 validate_manifest 只验 manifest.name——两者分家时可让工程夹带目录 `sys.listTools/` 注册成 `user.sys.listTools`（真 dispatch 只在 user.* 臂查册、builtins 各走各的 RPC，影子面窄＝P3）；② `current` 指针未验证（:427-429），内容为绝对径/`..` 时 `dir.join(current)` 直跳工程外读 tool.json/tool.mjs——sha 指纹闸仍在同一 vdir（攻击者全控才有意义），实际可达性低，但「工程内」契约破了一角。
- **P3-6** user_tools.rs:286-297 append_checkpoint 读-改-写非原子、无跨进程锁——两 prompt 线程并发（或双窗同工程）＝丢检查点行。对照 snapshots 的 append_index_line 有 append.lock；名册行丢失＝少一个可退点（不损坏已有行）。加进程内 Mutex＋跨进程锁同款即齐。
- **P3-7** agent_checkpoint.rs:89+147-156 `GIT_INDEX_FILE` 固定 `.vv/agent-cp.index`——prompt 线程的影子与 rewind（主线程，P2-5）的影子并发＝两套 `git add -A`/`write-tree` 写**同一个**索引档（损坏/错树）。每枪唯一索引名（带 pid＋序号，照 atomic_write 的 tmp_name_of 形状）即免。
- **P3-8** mcpserver.rs:3491-3496 user.runTool 的 graphPath 先 `fs::read` 全量后由 graph_model_json 验帽——1GB `.djs` 全进内存才被 TOO_LARGE 拒（N13 同族现行；res_read_project_file 的先验帽形是正解）。
- **P3-9** agent_oc.rs:175-176 spawn 后 `stdin/stdout.take().ok_or(...)` 失败路径漏杀 child（理论不可达——Stdio::piped() 恒成——但泄漏形状在）。
- **P3-10** 家族普查总登记（与 P2-1 同批修）：rollback.rs:100、user_tools.rs:385/387/389/394/475、protocol.rs:1181（write_json 族，下游 api_rel）——词法闸都在位（api_rel/名字正则），junction 闸缺；六处各一行。协议面 ADS 冒号/保留名角归 ② N8，不重报。

---

## 4. 已核无新患（审查清单逐维结论）

1. **panic 面**：search.rs 全部切片安全（`line[..m.start()]` 靠 regex crate 的字符界保证、`&piece[body.len()..]` 靠 ASCII strip 注释自证 ：398）；user_tools/agent_checkpoint 的截断全走 `chars().take`（clip :67-69、:309、:448、:464）；process.rs 无算术/切片面。**唯一用户可达 CJK panic＝P1-2**（agent_oc.rs:301，N2 家族漏网）。expand_js_replacement 的 `d.to_digit(10).unwrap()`（:360）前置 `is_ascii_digit` 守卫＝安全。agent_checkpoint `clip(err,200)` 字符安全。
2. **锁序与并发**：term.rs 五锁序恒定无环（sessions → inner/ring/emit/exit_code，逐臂核对；close 的 let-else 卫兵在语句末落、shutdown 不持 sessions）；user_tools REGISTRY 单锁、selfTest 在锁外跑（并发装同版＝后写赢，良性）；agent_oc OC→PENDING_RESTORE 单向（rewound 支先取 PENDING 再取 OC，:252-278 顺序恒定）；snapshots SNAP_WRITE_LOCK 串行写面。**持锁跨阻塞全旁支唯一实例＝P2-3**（agent_oc write_locked）。channel 面：approval PENDING 有 540s 超时兜底；term 事件推用线程＋50ms 窗不用 channel；无满塞面。线程泄漏：term 读/等线程随管道 EOF 落（生死证③ 50 轮格钉住句柄不涨——但注意 close 关 process_h 时 waiter 仍可能等在旧柄值上＝句柄值复用竞态，触发概率与后果（≤8 线程挂起）双低，记观察项）；agent_oc 每 prompt 一线程短命。
3. **路径与平台**：term 无用户路径面（COMSPEC env、cwd＝工程根）；search walk 两端不沾链接＋点档/排除目录（is_excluded_dir_name=点前缀∪node_modules/dist/target，:460 与清单同尺）——**符号链接跳过在 replace 支成立**（同一棵 walk_files 伺候两臂，P5-5 测试在案）；user_tools 安装路径 name/version 双正则（:62-69）无穿越空间；rollback/restore 的 rel 过 api_rel（protocol.rs:8021）＝`..`/绝对径/盘符拒。ADS 冒号/保留名角归 ② N8（api_rel 两角），旁支消费方连带、不另立。include/exclude 闸在 replace 支覆盖（同一 apply_globs，:464＋测试 :625-634 在案）。
4. **写面纪律**：见 P2-1 全家族普查——HEAD 上无闸点＝search.rs:419＋rollback.rs:100＋user_tools×5＋write_json 族；工作树在途 R458 已收 ② N3 五处；save_export_ui_at/init_project_at/fs.createFile 核实不属闸对象。write_with_snapshot 本体纪律良好（SNAP 锁串行、原子写＋tmp 双序号、快照写不成整颗拒写）。
5. **错误吞噬**：好样本——load_project_tools 坏行进 skipped 点名（⛔ 静默吞，:417 头注自钉）、checkpoint 失败 eprintln＋why 进名册（agent_oc.rs:447-467）、rollback 名册坏行挪 .corrupt 留证（agent_checkpoint.rs:274-279）、rewind 全失败脸落补偿账行（rewind_fail，R452/M3 格在案）。**新抓＝P2-10**（replace 静默跳读）＋小角：agent_oc.rs:493 `if let Ok(mut guard) = OC.lock()` 毒锁时静默跳过 prompt_count 记账（对照同档其它处都用 `unwrap_or_else(|p| p.into_inner())`——一行不齐）。
6. **资源**：process.rs JobGuard/HandleGuard drop 齐全、失败路径关柄（assign_handle 三支）；term 生死证③（50 轮开合句柄不涨）在案；agent_checkpoint git() 用 `output()` 双管全收（无 agent.rs N4 形的管道死锁）；影子面 `.vv/agent-cp.index` 残留一个索引档（无害、可顺手收）。**新抓＝P2-4/P2-6/P2-7**（指纹闸缺口、stderr 无界、槽不清）。
7. **JSON 解析**：agent_oc 逐行 `serde_json::from_str::<Value>` 坏行进日志支（该支带 P1-2 的切片 panic——修掉后此维无患）；OcRoster/OcModelOption serde default 兜老 sidecar（测试 :919-938 在案）；checkpoint 名册 corrupt 挪档不静默。

---

## 5. 修复排期建议

| 序 | 条 | 建议批次 |
|---|---|---|
| 1 | **P1-1 term read `to` 双锁**（一行修＋Ring 竞态格）＋ P1-2 agent_oc:301 字符边界（抄 agent.rs:173 现成形状） | **立即**（P1-2 顺手进在途的 N2 修批——同族同刀；P1-1 趁 TerminalPanel.tsx 也在途一起验） |
| 2 | **P2-1 search.rs:419 挂闸**——在途 R458 N3 修批正在手边，五处挂了第六处不挂＝下次普查的起点；同批收 P3-10 五处登记 | **立即**（并入 R458 收尾） |
| 3 | P2-3 write_locked 持锁跨写（照 term.rs:469 现成形状）＋ P2-6 stderr 抽干加帽（照 mcpserver.rs:5056 形状）——两刀同在 agent_oc 子进程线 | R458 第二批 |
| 4 | P2-4 回滚支指纹对账（抽 verify_fingerprint 共主）＋ P2-5 rewind 挪离主线程（改 async/挪线程，**改后真机点验审批卡全链**） | R459（各自带反向自证格） |
| 5 | P2-7 死亡清槽＋ P2-8 posix read_exact（与 audit.rs N7 修批同刀）＋ P2-9 open 占位步＋ P2-10 skipped 计数 | R459 第二批（全小刀） |
| 6 | P3 全档（$0 保真、$0..current 验证、append_checkpoint 锁、GIT_INDEX_FILE 唯一名、graphPath 先验帽、b64 先估长、句柄收尾） | R460（流水小批） |

**一句话总评**：旁支六档里 `agent_oc.rs` 独占四颗 P1/P2——它是唯一「长驻子进程＋全局单例锁＋挂账状态机」三件套齐活的档，三件套的既有纪律（term 的先取柄后写、snapshots 的锁、approval 的补偿账）每一条都在隔壁档现成写着，缺的只是搬过来；`search.rs` 则是「搜索面帽子齐全、替换面三处裸奔」的半成品形。最值的即时动作是把在途 R458 修批的闸刀顺势扫完家族第六处——修批在手边时漏网，是这批报告抓到的所有病里成本最低的一格。
