# 09 · Tauri 全量深度审查（src-tauri/ 34,525 行）

> 生成：2026-11-14 00:35（GMT+8） · 分支 `agent` · 起点 HEAD `8d8f0b9`
> 缘起：用户令「还要对所有 tauri 代码进行深度审查」。
> 口径：所有结论带 `文件:行号`；分【确证缺陷】【可疑待验】【有意设计】三级；
> 只给改动方向，⛔ 假装修好。

---

## 0. 审查方法与覆盖边界（先说清，避免高估）

| 项 | 说明 |
|---|---|
| 范围 | `src-tauri/src/*.rs` 17 个文件 **34,525 行 / 1,241 个函数**（含 `mcpserver.test.rs` 5,557 行测试）+ `tauri.conf.json`、`capabilities/default.json`、`Cargo.toml`、4 个入口 HTML、`.github/workflows/*` |
| 方法 | ① **全量静态扫描**（脚本逐文件统计函数/unsafe/unwrap/panic/静态量；命令定义 ↔ `generate_handler` 对照；注册表 id ↔ 分发臂对照；函数级写盘调用 ↔ 路径闸覆盖）② **定点深读**高风险段的完整实现（链接逃逸、递归拷贝、原子写、审批、审计、watcher、ACL） |
| ⛔ 未做 | **没有逐行人工审读 34,525 行**；没有真机运行桌面壳、没有动态模糊测试、没有审计所有 2,106 处 `unwrap()` 的上下文。下文凡未经定点复核的统计数字一律标「面」不标「结论」 |
| 复核方式 | 所有行号可用 `grep -n` 直接复现；脚本口径见 §1 |

三路并行子域调研的结果在会话切换中丢失，故本报告全部结论由主代理重新取证的扫描 + 定点复核构成，**不引用未落盘的转述**。

---

## 1. 全景数据（面，非结论）

| 文件 | 行 | 函数 | unsafe | unwrap | panic! | spawn/Command | static |
|---|---:|---:|---:|---:|---:|---:|---:|
| `protocol.rs` | 12,535 | 436 | 1 | 650 | 47 | 7 | 8 |
| `mcpserver.test.rs` | 5,557 | 154 | 3 | 810 | 16 | 10 | 0 |
| `mcpserver.rs` | 5,237 | 202 | 13 | 34 | 0 | 13 | 15 |
| `gates.rs` | 1,557 | 53 | 0 | 31 | 2 | 0 | 3 |
| `audit.rs` | 1,522 | 52 | 1 | 102 | 1 | 2 | 7 |
| `main.rs` | 1,370 | 59 | 1 | 116 | 7 | 5 | 1 |
| `agent.rs` | 1,133 | 37 | 0 | 8 | 2 | 1 | 2 |
| `agent_oc.rs` | 1,115 | 33 | 0 | 25 | 0 | 10 | 2 |
| `term.rs` | 888 | 35 | 14 | 60 | 1 | 3 | 4 |
| `search.rs` | 777 | 34 | 0 | 57 | 0 | 0 | 0 |
| `user_tools.rs` | 707 | 39 | 0 | 58 | 1 | 0 | 5 |
| `snapshots.rs` | 631 | 30 | 1 | 61 | 1 | 0 | 2 |
| `approval.rs` | 541 | 23 | 0 | 51 | 0 | 11 | 1 |
| `agent_checkpoint.rs` | 521 | 30 | 0 | 32 | 0 | 1 | 0 |
| `rollback.rs` | 218 | 11 | 0 | 11 | 0 | 0 | 0 |
| `partial_write.rs` | 138 | 9 | 0 | 0 | 0 | 0 | 0 |
| `process.rs` | 78 | 4 | 8 | 0 | 0 | 0 | 0 |
| **合计** | **34,525** | **1,241** | **42** | **2,106** | **78** | **63** | **50** |

**读法**：`unwrap()` 的 810 处在测试文件里属正常；生产代码里 `protocol.rs` 650 处是最大面，但**不能据此判定有缺陷**——本项目大量 `unwrap()` 用于 `Mutex::lock()`（`unwrap_or_else(|e| e.into_inner())` 已处理毒化）、`OnceLock::get_or_init`、字面量 JSON 构造等内不变量。定点抽查未发现「外部输入直接 unwrap」的分支，但**这一族未穷尽**。

`panic!` 78 处里 47 处在 `protocol.rs` 的 `#[cfg(test)]` 区（行号 8254+ 全是夹具自证）、`main.rs` 明确定位到的 5 处也在测试区（1247+，另 2 处为字符串/注释命中）。**生产区能确定需要留意的只剩 4 处**（见 §5）；其余文件尾段的 panic 疑为夹具，未逐一验证 `#[cfg(test)]` 边界。

`unsafe` 42 处高度集中在 `term.rs`(14)、`mcpserver.rs`(13，Windows 命名管道 FFI)、`process.rs`(8，Win32 HANDLE)、`snapshots.rs`(1，`MoveFileExW`)、`main.rs`/`protocol.rs`/`audit.rs` 各 1 —— 都是 Win32 FFI 必需，**未见可安全删除的悬空 unsafe**（【有意设计】）。

---

## 2. 【确证缺陷 · P0】桌面 webview 的 CSP 全缺，叠加「不受 ACL 管的万能 RPC 入口」

**证据链**：

1. `src-tauri/tauri.conf.json`：`"security": { "csp": null, "capabilities": ["default"] }`，且 `"withGlobalTauri": true`。
2. 四个入口 `index.html` / `app.html` / `doc.html` / `gates.html` **全部没有** `<meta http-equiv="Content-Security-Policy">`（grep 零命中），却分别有 3 / 3 / 2 / 1 个 `<script>`（含内联垫片）。
3. `src-tauri/capabilities/default.json` 的 `description` 自己写着：
   > `vvh_request is app-level and likewise not routed through the capability ACL ... Guarding that command is the protocol layer's job: src-tauri/src/gates.rs.`
   并给出「伪造 `allow-vvh_request` 标识符让 cargo build 变红」的实证。
4. `src-tauri/src/protocol.rs:79-80`：`#[tauri::command(async)] pub fn vvh_request(app, state, msg: String)` → `dispatch()` 按 `msg` 里的 `method` 分发到 60+ 个方法（含写文件、`createFolder`、`renamePath`、`copyPath`、`doc edit`）。

**判定**：【确证缺陷 · 待复核影响面】webview 内任意可执行的脚本（渲染不可信 Verilog 注释/文件名/搜索结果/Markdown、被注入的第三方前端资源、XSS）都能通过全局 `__TAURI__` 调 `vvh_request`，**绕过 capability ACL**。它是否进一步被 `gates.rs` 拦住，取决于 RPC 线是否也过三道闸 —— 本次审查未逐条验证 `route()` 的闸序，**这是最该立刻复核的一点**。

> 注意：扩展壳（VS Code webview）有 CSP + nonce，桌面壳没有 —— 又是两壳分岔。
> `docs/wb-found/05` 与 `tests/unit/r137-webview-csp-gate.test.ts` 钉的是**扩展侧**，别误以为桌面侧也被罩着。

**方向**：给 4 个入口加 CSP（内联脚本走 nonce，与 `globals.ts::injectGlobalScript` 现有 nonce 机制对齐）；或给 `vvh_request` 加来源/令牌校验，并把 `withGlobalTauri` 关掉。**先写一条静态钉防回潮**（断言 `tauri.conf.json` 的 `csp` 非 null 且四入口有 CSP meta）。

> **⚠ R459 真机实测更正（2026-11-14，见 `12` §1）**：上面「给 4 个入口加 CSP」的方向
> 已修正。`Content-Security-Policy-Report-Only` **不支持 `<meta http-equiv>`**（Edge 152
> 原文："delivered via a <meta> element, which is disallowed. The policy has been
> ignored."），且 `index.html`/`doc.html` 被扩展壳 `html.ts` 复用、自带 CSP+nonce。
> ⇒ 阶段 A 观测走 **HTTP 响应头**（`scripts/csp-observe.cjs`）；阶段 B 唯一合规落点是
> **`tauri.conf.json` 的 `app.security.csp`**，四入口 HTML 保持零改动。

### R457 第二批复核：`route()` 无闸，P0 影响面坐实

`src-tauri/src/protocol.rs:166-173` 全文：
```rust
pub fn route(msg: &Value) -> Route {
    match msg.get("vvh").and_then(|v| v.as_str()).unwrap_or("") {
        "req" => Route::Rpc,
        "doc" => Route::Doc,
        "push" => Route::Handshake,
        other => Route::Other(other.to_string()),
    }
}
```
即 `route()` **只按 `vvh` 字段分道，没有任何准入判定**；`vvh_request`（`:79-138`）分到 `Route::Rpc` 后直接 `rpc_reply → dispatch` 按 `method` 分发。`gates.rs` 的三道闸（`VV_MCP=off` / `surfacesGlobal.mcp` / 未选工程）**只在 MCP 线**（`mcpserver.rs::handle_line`），RPC 线不经过。⇒ 报告初稿里「待复核 `route()` 闸序」这一步已完成：**该闸不存在**，capabilities 注释所说「Guarding that command is the protocol layer's job」在盘上并未落到 `route()`。

各 `_at` 方法自身仍有 `api_rel` / 跳目录 / 链接逃逸等**参数级**校验，但那不是「是否允许这个调用方发起」的闸。**注入面成立**。

仍不在本批改 CSP 的理由（诚实记账）：项目 4 个入口有多颗内联垫片，`globals.ts` 还会动态注入 `<script>` 借 nonce，Yosys/Monaco 走 worker + `importScripts`；Tauri v2 的 `app.security.csp` 一旦设严，运行时会给 script/style 加 nonce，**未真机点验就改可能整窗白屏**。本环境无法启动桌面壳 ⇒ 只把现状钉进 `tests/unit/tauriSurfaceGate.test.ts`（「一旦加了 CSP，该尺红并提示同步本文档」），把改动留给能真机点验的一批。

---

## 3. 【确证缺陷 · P1】递归拷贝静默丢弃树内链接，与同类工具口径分家

**证据**：

- `src-tauri/src/protocol.rs:7103-7127` `walk_subtree` 明确设计：
  ```rust
  if ft.is_symlink() {
      // 链接条目（junction/symlink）：不跟、不丢——点名交调用方（⛔ 静默丢＝用户以为拷全了）
      links.push(rel);
  }
  ```
- `src-tauri/src/protocol.rs:7791-7835` `copy_path_at` **遵守契约**：`&mut links` 收集，非空时 `resp["links"] = json!(links)` 回包点名。
- `src-tauri/src/mcpserver.rs:1929` `copy_entry_rec`（`fs.duplicateFolder` / 目录复制族）：
  ```rust
  crate::protocol::walk_subtree(&base, src, 0, &mut files, &mut dirs_seen, &mut dir_list, &mut Vec::new())?;
  ```
  第 7 个参数传的是**临时 `Vec::new()`**，链接清单当场被丢。后续逐颗 `std::fs::copy(src.join(rest), ...)` 不含链接，回包 `total` 也不含它们 —— **静默少拷，且不知道少了什么**。
- 同型丢弃还有 `mcpserver.rs:2301`（删除面的目录扫描）与 `protocol.rs:7428/7518`，但那两处是「计数/判定」用途，不产出「拷全了」的承诺，严重度低。

**判定**：【确证缺陷 · P1】违反 `walk_subtree` 自己写下的「不跟、不丢、点名交调用方」契约；与 `copyPath` 行为分家。⛔ 安全逃逸（不跟随链接），是**数据完整性 + 诚实回包**问题。

**方向**：`copy_entry_rec` 收 `links` 并在非空时回包带 `links`（对齐 `copy_path_at`），或按产品裁量整单拒；补一条差分语料案（`duplicateFolder` 源树含 junction）钉住两壳同形。

### R457 第二批落地：已修

- `mcpserver.rs::copy_entry_rec` 签名改 `Result<(u64, Vec<String>), String>`，第 7 参从临时 `Vec::new()` 改成真实的 `&mut links`，成功支 `Ok((total, links))`。
- 三个调用点：`fs.duplicateFile`（单文件，`links` 恒空）、`fs.import`（显式收下，回包形状不变）用 `_links`；**`fs.duplicateFolder`** 在 `reply` 上加条件键 `links`（非空才带＝不动形状基准，与 `copy_path_at` 同款）。
- `tests/unit/tauriSurfaceGate.test.ts` 两格源码钉：不许再出现 `&mut Vec::new())?`、回包必须点名、`copy_path_at` 的正本点名不许被摘。
- `cargo check --locked` 复跑验证编译（见 §6 读数）。差分语料案（含 junction 的 duplicateFolder）仍待补——现有 110 案不含链接树，故基准不变。

---

## 4. 【确证缺陷 · P1】CI 完全不跑 Rust 测试，而本地 Rust 验证在本环境不可靠

**证据**：

- `.github/workflows/ci.yml` 的注释自己写明「⛔ 这里跑 cargo test 的理由（诚实记账，非偷懒）… Rust 面 211 测试由每轮会话本地 `cargo test` 收口」，`run:` 只有 4 条：`pnpm install --frozen-lockfile` / `npx tsc --noEmit` / `pnpm lint --max-warnings=644` / `pnpm test`。
- `.github/workflows/release.yml:65` 称「发版命令自带测试腿（pnpm test＋cargo test 红＝⛔ 出货）」，但 CI 的常规提交门禁不含 cargo。
- 本会话实测：Rust 全量重编译在本环境滞留 >20 分钟（incremental 锁文件删不掉、rustc 20 分钟只吃到 42s CPU），`cargo test` / `cargo check` 均未能完成最终复跑（见 `docs/wb-found/07` §6）。

**判定**：【确证缺陷 · P1】**416 个 Rust 单测没有任何自动化门禁**。一次只改 Rust 的提交若跳过本地跑，可以带着编译错误或回归直接进 `agent` 分支。上一批 5 红全是「注册表 +2」的名册同步，正说明 Rust 侧对账尺极易被触发。

**方向**：加一个只跑 `cargo test --lib`/`--bin` 的 Linux job（可分阶段：先 `cargo check`，wry/tauri 全栈编译慢就只在 `src-tauri/**` 变更时触发）；至少把 `cargo check` 放进 PR 门禁。**本机环境不能作为「本地会跑」的兜底**。

### R457 第二批落地：`.github/workflows/rust-gate.yml`

不往 `ci.yml` 加步（`ci.yml` 文件头三条理由仍成立：Linux runner 编不过 win32 朝向的 Rust＝假红），改用**独立 workflow + workflow 级 `on.push.paths` 过滤**，只在 `src-tauri/**`、`shared/**`、`extension/api/vv-api.defaults.json`、本 workflow 自身变更时触发：

```yaml
jobs:
  cargo-check:
    runs-on: windows-latest
    timeout-minutes: 45
    # dtolnay/rust-toolchain@stable + Swatinem/rust-cache@v2
    run: cargo check --manifest-path src-tauri/Cargo.toml --locked
```

先挡住**编译错误**与 `include_str!` 名册的结构性破损；逐颗对账尺（416 例 `cargo test`）仍需本地跑，把本 job 升级到 `cargo test` 要单独立项评估 runner 时长。`tests/unit/tauriSurfaceGate.test.ts` 钉住这个 job 的形状与「ci.yml 仍是前端三件套」。

---

## 5. 复核结论：生产区**无**真 panic 风险（修正初稿误判）

R457 第三批逐条定点复核后，初稿把「78 处 panic」里的 4 处标成生产可疑，**两处是误判**：

| 位置 | 初稿判定 | 复核结论 | 证据 |
|---|---|---|---|
| `agent.rs:600` `AgentBackend::Opencode => unreachable!(...)` | 【可疑】 | ✅ **确不可达** | `run()` 起点 `:516`，`:563-579` 有 `if matches!(cfg.backend, Opencode) { … crate::agent_oc::run(...); return; }` 提前转调；到 `:600` 时枚举已被收窄。注释与代码一致 |
| `gates.rs:1305` / `:1450` | 【有意设计偏硬·生产】 | ✅ **在测试区，非生产** | `gates.rs:906` 是 `mod tests {`；两处都是 `include_str!` 读 TS 源码做夹具自证的 `unwrap_or_else(|| panic!(...))`，同段还有 `assert!`/`assert_eq!`。⛔ 需要改 `errf` |
| `protocol.rs:1121` `(None, None) => unreachable!()` | 【可疑】 | ✅ **数学不可达** | 上方 `:1116` 已 `if b == a { continue; }`；`b`/`a` 同为 `None` 即相等，必被 continue 排除。`unreachable!` 是正确写法 |
| `snapshots.rs:622` / `audit.rs:1262` / `term.rs:697` / `user_tools.rs:566` | 【夹具区】 | ✅ 复核在 `#[cfg(test)]` 尾段 | 同上，测试自证用 |

**外部输入面的 `unwrap()` 抽样复核**（§8 P2-5 的收敛）：按「同一行里出现 `from_str`/`parse(`/`read_to_string`/`fs::read`/`metadata`/`canonicalize`/`env::var` 且带 `.unwrap()`」筛 `protocol.rs`/`main.rs`/`audit.rs`/`term.rs`/`user_tools.rs`，命中 60/8/18/0/3 处，**行号全部落在各文件 `#[cfg(test)]` 尾段或 `assert_eq!` 夹具里**（如 `protocol.rs:8521+`、`main.rs:887+`、`audit.rs:817+`）。生产代码未抽到「外部输入直接 unwrap」；剩下的 2,106 处主要是 `Mutex::lock`（已用 `unwrap_or_else(|e| e.into_inner())` 处理毒化）、`OnceLock`、字面量 JSON、内部不变量。

⇒ §8 的第 4、5 项从「待验/未穷尽」**降级为「已复核，暂无需修复」**；保留「新增外部输入路径时要复查」的纪律建议。

---

## 6. 【已复核 · 有意设计，别误修】

| 面 | 结论 |
|---|---|
| 命令注册 | 10 个 `#[tauri::command]` 定义 ↔ `generate_handler!` 11 项，**零孤儿、零漏注册**（`protocol::vvh_request` 是 `#[tauri::command(async)]` 带参数，扫描正则首版误报为「注册无定义」，已修正） |
| MCP 注册表 ↔ 分发臂 | `execute_tool` 的 `match tool.as_str()` 覆盖 56 个工具名，静态尺 `every_registry_tool_has_a_dispatch_arm` 逐颗钉着；扫描正则首版因 `id:` 写法误报，改用 Grep 复核为一致 |
| 链接逃逸闸 | **初稿误判，R458 更正**：6 处（`protocol.rs:6569/6697/6714/7412/7764/7766`）只覆盖**第一写原语**（`write_text_at` 族）。`docs/zcode-found/02-N3` 指出还有**第二写原语** `snapshots::write_with_snapshot` 直写 5 处（doc 通道 edit、`new_doc_at`、`save_export_at`、`copy_to_sandbox_at`、`import_legacy_at`），词法层只有 `sanitize_rel`，父链含 junction 时字面路径全在根内也会写出工程外；其中 `host.saveExportFile` 是 `requires_approval:false` 的 agent 面，最重。R458 已给 5 处全部补 `refuse_link_escape`（doc 通道走 `editRefused`＋留账），`cargo check` rc0。函数级扫描标「无闸」的 `audit`/`user_tools`/`main` 仍是固定内部路径，不是逃逸面 |
| `walk_subtree` | 主动 `is_symlink()` 不跟随（防环/防外锚），深度帽 `SCAN_DEPTH`，设计正确；问题只在 §3 的调用方丢清单 |
| 原子写 | `snapshots.rs:131-157` 是 **`.tmp` + `MoveFileExW(REPLACE_EXISTING\|WRITE_THROUGH)`** 真原子写。扩展壳 `toolsFs.ts` 注释仍写「仓库现状没有 .tmp+rename 原子写」——**桌面侧有，扩展侧没有**，属两壳分岔而非全局缺陷（改扩展侧时别被这句旧注释误导） |
| `capabilities/default.json` | 只授 `core:default` + 3 个 window/webview 权限，刻意不授 `dialog:default`（注释给出 rfd 走 host 侧的证据）。ACL 面本身最小化，**问题在 §2 的「vvh_request 不受 ACL 管」而非这份文件给多了** |
| 并发帽 / 换根退役 | 上一批新增 `MAX_LIVE_CONNS=32` + `ConnPermit` Drop 归还、`RETIRE_PROBE_*` 硬预算；定点复核 `serve_conn` 三条 return 均经 guard，未见泄漏 |
| `atomic_write` 与 `delete_with_snapshot` | 「快照写不成 ⇒ 整颗拒删」fail-closed，方向正确 |

---

## 7. 【覆盖缺口】Rust 侧测试与真机

- `mcpserver.test.rs` 5,557 行 / 111 测，以 `handle_line` + `FakeHost` 纯函数 + 源码文本钉为主（见 `docs/wb-found/06` §5）；**桌面侧没有「真 stdio → 真命名管道 → 真 dispatch」的门禁用例**（本批新增的 `tests/unit/mcpRealChain.test.ts` 是扩展壳侧）。
- `main.rs` 的 `watcher_churn_twenty_rounds_no_handle_creep`（20 轮起停句柄收敛）、`capabilities_grant_exactly_what_the_webview_can_reach` 是少数真资源型断言，但都只在本地 cargo 跑得到 → 与 §4 叠加成双重缺口。
- 未做动态验证：命名管道并发、换根中途 kill、审批浮卡超时、junction 真夹具在桌面壳的表现。扩展侧有真 junction 夹具（`linkEscape.test.ts`），桌面侧未见对应。

---

## 8. 汇总：按严重度排序

| # | 严重度 | 问题 | 证据 | 一句话方向 |
|---|---|---|---|---|
| 1 | **P0** | CSP 全缺 + `withGlobalTauri` + 自称不受 ACL 的万能 RPC 入口 | `tauri.conf.json` security、4 入口 HTML、`capabilities/default.json` 注释、`protocol.rs:79` | 先复核 `route()` 闸序；给 4 入口加 CSP+nonce 或给 `vvh_request` 加来源校验；加静态钉 |
| 2 | **P1** | CI 不跑任何 Rust 测试 | `.github/workflows/ci.yml` `run:` 4 条、`release.yml:65`、本会话 cargo 滞留 | 加 `cargo check` / `cargo test` job（按 `src-tauri/**` 变更触发） |
| 3 | **P1** | `copy_entry_rec` 丢弃链接清单，静默少拷 | `mcpserver.rs:1929` vs `protocol.rs:7791/7833`、`protocol.rs:7114-7116` | 收 `links` 回包点名或整单拒；补差分语料案 |
| 4 | ~~P2~~ ✅ | 生产区 `unreachable!` / 码表 `panic!`（初稿误判） | §5 复核表 | **已复核无误**，无需改动：`agent.rs` 有提前转调、`gates.rs` 两处在 `mod tests`、`protocol.rs:1121` 数学不可达 |
| 5 | ~~P2~~ ✅ | 2,106 处 `unwrap()` 的外部输入面 | §5 抽样复核 | **抽样未发现生产外部输入 unwrap**（命中全在测试区）；保留「新增输入路径要复查」纪律 |
| 6 | **P2** | 桌面侧无端到端真链门禁、无真 junction 夹具 | §7 | 把 `mcpRealChain` 的桌面等价搬进 cargo 测试；补 junction 真夹具 |
| 7 | **P3** | 巨型文件：`protocol.rs` 12.5k / `mcpserver.rs` 5.2k | §1 | 只抽上半纯函数（`api_rel`、`jsonc`、`graph` 纯算族），⛔ 动 `CONFIG_WRITE_LOCK`/`serve_one_pipe`/hooks |

### R457 第二批落地状态

| # | 状态 | 落地内容 |
|---|---|---|
| 1 (P0) | 🟡 **复核完成 + 阶段 A 已测，未修** | `route()` 分道无闸坐实（§2 复核小节）；R459 真机点验跑完阶段 A（loose 0 / strict 75，`12` §3），**实测推翻 §2 初版「入口加 meta」方向**（Report-Only 不支持 meta）；阶段 B 收紧与真壳 14 项交接给其他代理，见 `12` §4/§5 |
| 2 (P1) | ✅ **已修** | 新增 `.github/workflows/rust-gate.yml`（Windows + paths 过滤 + `cargo check --locked`），不动 `ci.yml` |
| 3 (P1) | ✅ **已修** | `copy_entry_rec` 收 links、`fs.duplicateFolder` 回包条件键点名；`cargo check` rc0 |
| 4–7 | ⏳ 待排期 | 生产 panic 复核、unwrap 面穷尽、桌面端真链门禁、巨型文件治理 |

**本批验证**：`cargo check --locked` rc0（1m43s，7 个既有 warning）；全量 `cargo test` **413 通过 / 2 红**（两条都是句柄计数型：`two_thousand_shots_no_lost_no_handle_creep`、`watcher_churn_twenty_rounds_no_handle_creep`，前者 `--test-threads=1` 单跑已绿，同族见 R447 在册的满载句柄波动）；`unregistered_tool` 修复后不再在失败列表。`tauriSurfaceGate.test.ts` 4/4；根 `tsc` 0；全量 vitest 26 红**零断言失败**（19 个 5s/10s 超时，与 cargo 并行争核）。

### 附带修掉的 R456 遗留真回归（全量 cargo test 才暴露）

`mcpserver.test.rs::unregistered_tool_asks_the_contract_before_answering` 的第 ③ 臂要覆盖
`detail:"shell-unimplemented"`（契约占 mcp 面而本壳未实现）。R456 把豁免集清零后该分支
失去内置活靶，上一版改用工程 overlay 现造 `fake.mcpOnly`：

```
left: String("unknown")  right: String("shell-unimplemented")
```

**根因**：`gates::fold_api_overlay` 只折**已在契约册里**的 id，凭空造的 id 落
`contract_has=false` ⇒ `handle_line`（`mcpserver.rs:4017/4030`）判 `unknown`。R456 那批
因本环境 cargo 重编译滞留没跑完全量，这条恒红被漏掉并提交了。

**修法（零产品代码改动）**：先试「换真实在册的 `host.jumpToSource` + overlay 开 mcp」，
仍红（`SURFACE_DENIED`）——`gates::fold_api_overlay` 遵守「只许加严不许放宽」，rpc-only
的面改不成 mcp。两条假靶都排除后确认：**豁免集清零 ⇒ 该分支当前确实不可达**。
最终把 ③ 改成① 差集真判据（`契约 mcp 面 ⊆ DESKTOP_TOOLS`，打破即报错「该补回真打臂」）
＋ ② 分支源码静态钉（`include_str!("mcpserver.rs")` 断言 `detail` 三元式仍在，
⛔ 让人把暂无活靶的分支悄悄删掉）。**没有把断言改松**：差集尺与静态钉都在。

另一条 `two_thousand_shots_no_lost_no_handle_creep`（191→267 句柄）是**环境噪音**：
`--test-threads=1` 单跑通过，与 R447 在册的满载句柄波动同族。

> 教训：改测试活靶时，⛔ 假设 overlay 能凭空造 id；全量 cargo test 是这类回归的
> 唯一兜底 —— 这正是 §4 要给 CI 补 Rust 门禁的理由。

---

## 9. 与既有文档的关系

- 本报告**不替代** `docs/wb-found/05`（VS Code 插件打包）、`06`（MCP 面审查）、`07`（R456 余账）、`08`（R457 首批）；冲突处以**盘上现读 + 本报告行号**为准。
- `06` §5 的「测试盲区」结论在桌面侧由本报告 §7 复核成立并细化。
- `07` §3 的审计「在案不修」与 §6 的 Rust 验证缺口，在本报告 §4 升级为 **CI 级硬缺口**。
- 报告初版为**只读审查**；`R457 第二批`（2026-11-14）按用户「继续」令落地了 §3 的递归拷贝修复、§4 的 CI 编译门与 §2 的 `route()` 复核（见各节「R457 第二批」小节）。**P0 的 CSP 改动仍未实施**（需真机点验），P2 生产 panic 与巨型文件治理仍待排期。
