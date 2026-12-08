//! 桌面壳的 HITL 上屏确认（R163-C）：桥线程把"agent 要写哪颗"递给人，人点头才放行。
//!
//! 通路：`request_blocking` 挂一颗 oneshot（tx 进 PENDING 表）→ `notify` 把事件发上屏
//! （生产路径＝app.emit 到全部窗）→ 阻塞等回执，**超时/断流＝拒**（fail-closed：
//! 没人看见＝没人批准，⛔ 把"没人答"读成"默认放行"）。人那边的回执走第 18 颗 RPC
//! `agentApproval` → `resolve` 摘 tx 送真值；摘不到＝这颗已结算（超时/已答过），回 NOT_FOUND 真话。
//!
//! 540s 的帽⛔ 拍脑袋：mcp-server.cjs 对 requiresApproval 工具给 600s 审批窗口——人这边
//! 必须先出结论，否则 agent 侧超时丢回包、弹窗却还挂在屏幕上骗人（R167d 抓过同族形状）。
//!
//! emit 与阻塞核分开（`request_blocking` 收 notify 闭包）：AppHandle 在台架里造不出来，
//! 真 emit 的接线归 Playwright 活验档（r163c），这里只量账与语义。
//!
//! R224／#143 下半＋#162：卡上那句「这次动的是什么」此前由 `mcpserver.rs` 的 `format!` 硬拼中文——
//! 切英文不翻译，且 `fs.writeTextFile` 那句漏了 `overwrite` 那颗事实（人在不知道会盖掉现有档的情况
//! 下点头）。现在桥上只送**事实**（`facts_for`），句子交回前端 `t()`；事实与扩展壳同吃
//! `shared/approvalFactsFixtures.json`（镜像正本＝`shared/approvalFacts.ts`）。

use crate::audit;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

/// 生产帽（秒）。测试走 `request_blocking` 自带短帽。
/// R227／#118：这颗数是**唯一正本**——两句面向人的话（`mcpserver` 的 `NOT_APPROVED`、`agent.rs`
/// 那句"桥已就位"）以前各自手抄一份 "540s"，改帽的人只会改一处。它与 agent 侧等待窗口的
/// **大小关系**（人窗口必须⊂客户端窗，否则就是 R167d 那颗"agent 已走、卡还挂着"）由
/// `approval_window_precedes_the_agent_wait` 钉，⛔ 只活在本档注释里。
pub const APPROVAL_TIMEOUT_SECS: u64 = 540;
pub const APPROVAL_TIMEOUT: Duration = Duration::from_secs(APPROVAL_TIMEOUT_SECS);

// HashMap::new ⛔ const（要分配器）——LazyLock 首用建表（编译器提示的正解）。
// 2026-11-04 §2.3 第二梯队（工程外三档）：Sender 的载荷从 bool 泛化成 verdict 串——
// 二值卡照旧交 "allow"/"deny"（resolve(id,bool) 的映射，RPC #18 旧形不变）；
// 工程外 ask 档的三选一卡交 "session"/"permanent"/"deny"（resolve_choice，同一颗 RPC 的 choice 键）。
static PENDING: LazyLock<Mutex<HashMap<String, Sender<String>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// 卡上「这次动的是什么」的**事实**（R224）＝`shared/approvalFacts.ts::approvalFacts` 的 Rust 镜像：
/// 同吃 `shared/approvalFactsFixtures.json`，形状与颗数一颗不差。字节数（UTF-8＝`str::len`，与账本
/// `argsDigest` 同口径）照镜像正本。2026-11-08（RT-01/02/05/06 红队套件）：**产源供全量**——
/// 旧形名册帽 8 颗＋exec 截 160 字＝把夹藏/尾巴垫出视窗外（穿透实证）；截断只许留在显示层
/// （de74f44 折展兜 320 字——看不见折展开就看得见，产源掐掉＝折展够不到）。
/// ⚠ 这里⛔ 拼句子：句子归前端 `t()`，拼进 Rust 就是"切语言也不翻译"那颗病本身（#143）。
pub fn facts_for(tool: &str, args: &Value) -> Value {
    let text = |k: &str| {
        args.get(k)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string()
    };
    match tool {
        "fs.writeTextFile" => json!({
            "kind": "writeTextFile", "target": text("uri"),
            "bytes": args.get("content").and_then(|v| v.as_str()).map(|c| c.len()).unwrap_or(0),
            "overwrite": args.get("overwrite").and_then(|v| v.as_bool()).unwrap_or(false),
        }),
        // R456：桌面补上 fs.appendTextFile 的 MCP 臂后，这张静态审批卡必须有事实形
        // （目标＋本次追加字节数），否则＝一张看不见目标的盲批票。镜像 shared/approvalFacts.ts。
        "fs.appendTextFile" => json!({
            "kind": "appendTextFile", "target": text("uri"),
            "bytes": args.get("content").and_then(|v| v.as_str()).map(|c| c.len()).unwrap_or(0),
        }),
        "fs.delete" => json!({ "kind": "delete", "target": text("uri") }),
        // R489（设计稿 §5）：画布属性级回写的事实形——改哪颗档里的哪颗器件、动哪些键/删行。
        // 镜像 shared/approvalFacts.ts 的 'circuits.patchCell' 臂（键序进票＝批的是手术单不是档名）。
        "circuits.patchCell" => json!({
            "kind": "patchCell", "target": text("path"), "id": text("id"),
            "action": if args.get("delete").and_then(|v| v.as_bool()) == Some(true) { "delete" } else { "patch" },
            "setKeys": args.get("set").and_then(|v| v.as_object()).map(|o| o.keys().cloned().collect::<Vec<String>>()).unwrap_or_default(),
        }),
        // R507（33 号档 §2 A3）：整图编辑——手术批进票（目标＋颗数＋刀式名册；ops 非数组/散件
        // 如实交空串，形状拒单归内核）。镜像 shared/approvalFacts.ts 的 'circuits.editGraph' 臂。
        "circuits.editGraph" => {
            let ops = args
                .get("ops")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let op_kinds: Vec<String> = ops
                .iter()
                .map(|o| {
                    o.get("op")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string()
                })
                .collect();
            json!({ "kind": "editGraph", "target": text("path"), "opCount": ops.len(), "opKinds": op_kinds })
        }
        // R507：撤销票——要撤哪一枪（非数码如实交 0，数原样进票；文案拒单归内核 undoEditCore）。
        // 镜像 shared/approvalFacts.ts 的 'circuits.undoEdit' 臂。
        "circuits.undoEdit" => {
            let raw = args.get("batchId").cloned().unwrap_or_else(|| json!(0));
            let batch_id = if raw.is_number() { raw } else { json!(0) };
            json!({ "kind": "undoEdit", "batchId": batch_id })
        }
        "host.importLegacyData" => {
            let items = args
                .get("items")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let mut bytes = 0usize;
            let mut names: Vec<String> = Vec::new();
            for it in &items {
                bytes += it
                    .get("content")
                    .and_then(|v| v.as_str())
                    .map(|c| c.len())
                    .unwrap_or(0);
                // RT-05/06：名册全量进票（批的是货单不是数字——危险名垫帽外＝看不见那颗病）
                names.push(
                    it.get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                );
            }
            json!({ "kind": "importLegacy", "count": items.len(), "bytes": bytes, "names": names })
        }
        // RT-01/02：全量 command（chars/字节之争随灭）；截断归显示层（折展那颗）。
        "sys.exec" => json!({ "kind": "exec", "command": text("command") }),
        // R492 §8.4-1：宿主重启——零参事实（重启的就是本壳宿主，卡面句子归前端 t()）。
        "sys.reloadHost" => json!({ "kind": "reloadHost" }),
        // R493 §8.4-2：测试窄门——跑哪套＋过滤到哪（截断归显示层）。镜像 shared/approvalFacts.ts。
        // filter 空串＝键不在场（⇔ TS 侧 undefined 归一；成对判是全等——"filter":"" ⛔ 混进来）。
        "sys.runTests" => {
            let mut f = json!({ "kind": "runTests", "suite": text("suite") });
            let filt = text("filter");
            if !filt.is_empty() {
                f["filter"] = json!(filt);
            }
            f
        }
        // R503（#193·R327 逃生门启用）：回退网消费端上 mcp 面——退哪颗回哪版（与 fs.writeTextFile 同一套
        // 事实形；盖掉什么、盖回成什么归 write_diff_preview 的 diff 键）。seq 非整数码如实交 0（镜像 TS 侧）。
        "host.restoreSnapshot" => json!({
            "kind": "restoreSnapshot", "target": text("path"),
            "seq": args.get("seq").and_then(|v| v.as_u64()).unwrap_or(0),
        }),
        // R505（#193·A6 设置写）：agent 侧设置写——改哪颗键成什么值。value 原样进票
        //（string/number/boolean 之外如实交空串，镜像 shared/approvalFacts.ts 的 setConfig 臂；
        // 深验在点头之后的 update_config_at——facts 是纯函数实参折叠，⛔ 预判名册）。
        "host.setConfig" => {
            let raw = args.get("value").cloned().unwrap_or_else(|| json!(""));
            let value = if raw.is_string() || raw.is_number() || raw.is_boolean() {
                raw
            } else {
                json!("")
            };
            json!({ "kind": "setConfig", "key": text("key"), "value": value })
        }
        // #13 P3-e（USER_TOOLS §5）：user.* 两族——装一颗沙箱脚本（sha256 头＝脚本实算；字节＝str::len
        // 与 utf8Bytes 同口径）／卸一颗（在册版与指纹读 user_tools 名册；查无＝空串，拒单在名册闸先响）。
        "user.installTool" => {
            let script = text("script");
            let manifest = args.get("manifest").cloned().unwrap_or_else(|| json!({}));
            let in_props: Vec<String> = manifest
                .get("inputSchema")
                .and_then(|s| s.get("properties"))
                .and_then(|p| p.as_object())
                .map(|o| o.keys().cloned().collect())
                .unwrap_or_default();
            let expect_keys: Vec<String> = manifest
                .get("selfTest")
                .and_then(|s| s.get("expectShape"))
                .and_then(|p| p.as_object())
                .map(|o| o.keys().cloned().collect())
                .unwrap_or_default();
            let sha = crate::user_tools::sha256_hex(&script);
            json!({
                "kind": "userToolInstall",
                "name": manifest.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                "version": manifest.get("version").and_then(|v| v.as_str()).unwrap_or(""),
                "scriptBytes": script.len(),
                "scriptLines": if script.is_empty() { 0 } else { script.split('\n').count() },
                "sha256Head12": &sha[..12],
                "declaredInputs": in_props,
                "selfTestExpectKeys": expect_keys,
                "fullScriptAvailable": true,
            })
        }
        "user.uninstallTool" => {
            let bare = text("name");
            let full = if bare.starts_with("user.") {
                bare
            } else {
                format!("user.{bare}")
            };
            let e = crate::user_tools::lookup_user_tool(&full);
            json!({
                "kind": "userToolUninstall", "name": full,
                "version": e.as_ref().map(|x| x.version.clone()).unwrap_or_default(),
                "sha256Head12": e.as_ref().map(|x| x.sha256[..12].to_string()).unwrap_or_default(),
            })
        }
        // 不点头的工具＝无事实形（旧版给 copyToSandbox／setDocBindings 写的两句 detail 闭包走不到＝死文案，已摘）。
        _ => json!({ "kind": "none" }),
    }
}

/// 上屏并等结论（阻塞当前线程）。`notify` 收到完整事件体（approvalId/tool/facts/diff）——
/// 生产传"emit 到全窗"的闭包，测试传记录/触发回执的闭包。超时＝false（拒）。
/// `diff`＝写前 diff 预览载荷（R491 §8.4-3，fs.writeTextFile 的四态；其余颗 None）。
pub fn request_blocking(
    tool: &str,
    facts: &Value,
    diff: Option<&Value>,
    timeout: Duration,
    notify: &dyn Fn(&Value),
) -> bool {
    request_verdict_blocking(
        tool,
        facts,
        None,
        None,
        None,
        None,
        diff,
        timeout,
        notify,
        &|_| {},
    ) == "allow"
}

/// verdict 域的完全形（§2.3 第二梯队）：`outside`＝工程外目标显示串（纯路径标点，句子归卡的 t()）；
/// `choices`＝在场＝三选一卡（["session","permanent","deny"]——ask 档逃生舱授权）；
/// 缺席＝二值卡（auto 档破坏性警示卡也走它：outside 在场＋choices 缺席）。回 verdict 串；超时/断流＝"deny"（fail-closed）。
/// 首张卡重投拍（REDTEAM 横切观察①：boot 后 approvalClient 监听未挂时 emit 已发＝首张卡整颗丢，
/// 真机两连实证——boot 15s 内首张卡从不出现、监听挂上后立现）。等答期间按拍重投**同一颗**
/// approvalId：UI 侧按 approvalId 去重（`approvalClient.ts` 的 `[data-vv-approval=…]` 判），
/// 重投⛔ 叠卡；答过/超时即停（⛔ 把重投当"催"——它只是把丢在监听挂上之前的那一发补回来）。
const REEMIT_EVERY: Duration = Duration::from_secs(2);

/// R17（15 号档·节流半张）：重投节拍**衰减**——首段 2s×`REEMIT_FAST_BEATS` 拍罩 boot 竞态
/// （上面观察①的原始动机：监听挂上之前那一发丢失；真机实证 boot 15s 内监听挂上＝首段罩得住），
/// 其后退到 `REEMIT_SLOW`（webview 中途刷新的找回延迟上限——重投的本意是**补发丢失**：boot
/// 竞态与刷新恢复两扇窗，⛔ 是催人——答过/超时即停）。旧形固定 2s：540s 帽下单卡 ≤270 拍
/// 重发（diff 整包随发——R491 预览上卡后 200KB 级事件体 ×270 ≈54MB 成了真金白银）；
/// 衰减后 540s 窗 ≤26 发 ≈一成，刷新后卡回来 ≤30s。
const REEMIT_FAST_BEATS: u32 = 8;
const REEMIT_SLOW: Duration = Duration::from_secs(30);

/// 节拍表（纯函数＝R17 那两格测试的口）：已投 `beats` 拍后下一拍隔多久。
fn reemit_delay_after(beats: u32) -> Duration {
    if beats < REEMIT_FAST_BEATS {
        REEMIT_EVERY
    } else {
        REEMIT_SLOW
    }
}

fn request_verdict_blocking(
    tool: &str,
    facts: &Value,
    outside: Option<&str>,
    warn: Option<&str>,
    choices: Option<&[&str]>,
    caller: Option<&str>,
    diff: Option<&Value>,
    timeout: Duration,
    notify: &dyn Fn(&Value),
    notify_settled: &dyn Fn(&Value),
) -> String {
    let id = audit::trace_id();
    let host_wait = match crate::agent_oc::begin_host_approval_wait(&id) {
        Ok(wait) => wait,
        Err(e) => {
            eprintln!("宿主审批等待信号写入失败，按拒收口：{e}");
            return "deny".to_string();
        }
    };
    let (tx, rx): (Sender<String>, Receiver<String>) = std::sync::mpsc::channel();
    // N6（02-host-rust）：毒锁⛔ 静默跳过——`if let Ok` 把中毒那一拍吞掉＝这颗审批永远等满 540s
    // 超时拒，而账上无一句原因（resolve 那头摘不到 tx 也只回 NOT_FOUND，两头都看不出为什么）。
    // 沿毒锁取表（先例＝snapshots.rs 的 SNAP_WRITE_LOCK／mcpserver.rs 的 WORKBENCH_CTX——
    // 这颗锁只护短临界区，毒源 panic 已在别处结算完，表内容照用）。
    PENDING
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(id.clone(), tx);
    let mut event = json!({ "approvalId": id, "tool": tool, "facts": facts });
    if let Some(o) = outside {
        event["outside"] = json!(o);
    }
    if let Some(w) = warn {
        event["warn"] = json!(w);
    }
    if let Some(c) = choices {
        event["choices"] = json!(c);
    }
    // 本机信任域②：卡面要分得出「哪颗进程在请求」——管道客户端的 pid＋进程名（数据键，
    // 句子归前端 t()；缺席＝老客户端/进程内直发，⛔ 编一颗）。
    if let Some(c) = caller {
        event["caller"] = json!(c);
    }
    // R491 §8.4-3：写前 diff 预览走**事件体独立键** `diff`（⛔ 进 facts——facts＝纯函数实参折叠，
    // 盘上旧文进不去）。缺席＝整颗键消失（与 caller 同形，⛔ null 冒充）。
    if let Some(d) = diff {
        event["diff"] = d.clone();
    }
    notify(&event);
    let deadline = Instant::now() + timeout;
    let mut reemit_beats: u32 = 0;
    let mut reemit_at = Instant::now() + reemit_delay_after(reemit_beats);
    let decision = loop {
        let now = Instant::now();
        if now >= deadline {
            break "deny".to_string(); // Timeout＝没人结算这颗
        }
        if now >= reemit_at {
            notify(&event);
            reemit_beats += 1;
            reemit_at = Instant::now() + reemit_delay_after(reemit_beats);
        }
        match rx.recv_timeout((deadline - now).min(reemit_at - now)) {
            Ok(v) => break v,
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break "deny".to_string(), // 断流＝没人结算这颗
        }
    };
    if let Some(wait) = host_wait {
        if let Err(e) = crate::agent_oc::end_host_approval_wait(&wait) {
            eprintln!("宿主审批等待恢复信号写入失败：{e}");
        }
    }
    // 人答过＝resolve 已摘；超时/断流＝这里收尸，防 PENDING 攒僵尸（迟到的回执会吃 NOT_FOUND，正确）。
    // N6：收尸同口径——毒锁静默跳过＝这颗 id 永远洗不掉（表攒僵尸）。
    PENDING
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(&id);
    notify_settled(&json!({ "approvalId": id, "response": decision }));
    decision
}

/// 生产入口：经 tauri emit 把审批请求发到**全部窗**（agent 那轮从哪颗窗发起⛔ 赌——
/// ChatPanel 关了也要看得见；全窗都弹＝总有人看见，⛔ 定位"发起窗"是第三份状态）。
/// `caller`＝这颗连接对面的进程脸（管道客户端 pid＋进程名；进程内直发/老客户端＝None⇒卡上⛔ 编一行）。
/// `diff`＝写前 diff 预览载荷（R491 §8.4-3——mcpserver 闸算好递进来；非写颗 None）。
pub fn request(
    app: &tauri::AppHandle,
    tool: &str,
    facts: &Value,
    diff: Option<&Value>,
    caller: Option<&str>,
) -> bool {
    use tauri::Emitter;
    request_verdict_blocking(
        tool,
        facts,
        None,
        None,
        None,
        caller,
        diff,
        APPROVAL_TIMEOUT,
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
    ) == "allow"
}

/// §2.3 第二梯队·工程外三档的生产入口：**同一颗 op、同一张浮卡、同一颗帽**，verdict 域扩到三选一。
/// `three_choice`＝true（ask 档）⇒ 事件带 `choices:["session","permanent","deny"]`；
/// false（auto 档破坏性逐枪）⇒ 二值卡带 `outside` 行（回 "allow"/"deny"）。
/// 回执走同一颗 RPC（`agentApproval` 的 choice 键）。⛔ 第三套审批＝这是既有链的 verdict 域扩展。
/// （这几颗工程外卡不供 diff 预览——本刀面只有 fs.writeTextFile 那颗主闸卡。）
pub fn request_outside(
    app: &tauri::AppHandle,
    tool: &str,
    facts: &Value,
    outside: &str,
    three_choice: bool,
    caller: Option<&str>,
) -> String {
    use tauri::Emitter;
    let choices: Option<&[&str]> = if three_choice {
        Some(&["session", "permanent", "deny"])
    } else {
        None
    };
    request_verdict_blocking(
        tool,
        facts,
        Some(outside),
        None,
        choices,
        caller,
        None,
        APPROVAL_TIMEOUT,
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
    )
}

/// §2.3 第二梯队·降级警示卡（fs.delete 的「快照不可用」支）：二值卡＋`warn` 行（数据＝降级原因串，
/// 句子归浮卡 t()）。与工程外卡同一张卡、同一颗帽——`warn` 与 `outside` 是两条独立的信息行。
pub fn request_warn(
    app: &tauri::AppHandle,
    tool: &str,
    facts: &Value,
    warn: &str,
    caller: Option<&str>,
) -> bool {
    use tauri::Emitter;
    request_verdict_blocking(
        tool,
        facts,
        None,
        Some(warn),
        None,
        caller,
        None,
        APPROVAL_TIMEOUT,
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
        &|event| {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "approval", "event": event }),
            );
        },
    ) == "allow"
}

/// 第 18 颗 RPC 的实现：人点"允许/拒绝"后把结论送回。摘到＝结算成功；摘不到＝已超时/已答过。
pub fn resolve(id: &str, approved: bool) -> bool {
    resolve_choice(id, if approved { "allow" } else { "deny" })
}

/// 三选一卡的回执（§2.3 第二梯队）：词表外的一律⛔ 结算（那颗挂在屏上超时按拒——⛔ 把垃圾串当答案）。
pub fn resolve_choice(id: &str, choice: &str) -> bool {
    if !["allow", "deny", "session", "permanent"].contains(&choice) {
        return false;
    }
    // R16（zcode-found 15 号档·毒锁恢复半脸）：N6 只修了请求侧，这里旧形 `match PENDING.lock()`
    // 的 `Err(_) => false`＝毒一次（毒源 panic 已在别处结算完）人点「允许」每枪返回 false
    // （NOT_FOUND 假话），审批应答静默失效直到重启。沿毒锁取表（N6 同口径先例——这颗锁只护
    // 短临界区，表内容照用）。
    match PENDING.lock().unwrap_or_else(|p| p.into_inner()).remove(id) {
        Some(tx) => tx.send(choice.to_string()).is_ok(),
        None => false,
    }
}

/// 在途几颗（sys.getStatus 那族/status 指示用；#110 的数据源之一）。
pub fn pending_count() -> usize {
    // R16：沿毒锁读表（旧形 `.map(..).unwrap_or(0)`＝毒一次计数归零装死）。
    PENDING.lock().unwrap_or_else(|p| p.into_inner()).len()
}

/// abort 收尸（2026-11-08 T5 桌面半颗，与 sidecar `rejectPendingPermissions` 同机制）：
/// agent_oc_abort 时把 PENDING 全表按 "deny" 结算——「已停止」之后尸卡点了＝摘不到＝
/// NOT_FOUND＝点不动盘子（旧形只杀 opencode 轮次，桥线程挂着的这颗照活，尸卡点「允许」
/// 照样把它唤醒、写盘照走）。方向 fail-closed：误伤一颗别窗在途卡＝它吃一颗拒（可重发），
/// 漏伤＝「已停止」之后盘照写（安全语义宁偏拒）。返回结算颗数（钉与日志用）。
pub fn deny_all_pending() -> usize {
    // R16：沿毒锁取表（旧形 `Err(_) => return 0`＝毒一次收尸装死，表攒僵尸）。
    let senders: Vec<Sender<String>> = PENDING
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .drain()
        .map(|(_, tx)| tx)
        .collect();
    let n = senders.len();
    for tx in senders {
        let _ = tx.send("deny".to_string()); // 桥线程若已先死（超时收尸间隙）＝安静落过
    }
    n
}

/// 并行台架协调锁（`pub(crate)`＝agent_oc 的 abort 装线钉也拿它——PENDING 是全局表，
/// `deny_all_pending` 全表结算，凡「在途颗活着」的测试都要先取它；user_tools::TEST_COORD 同款纪律）。
#[cfg(test)]
pub(crate) static TEST_COORD: Mutex<()> = Mutex::new(());

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    #[test]
    fn resolve_unblocks_the_request_with_yes() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        // 人答"允许"：request_blocking 该拿到 true，事件体三键在场（SPA 卡吃它们）。
        // id 经 notify 闭包交回主线程——⛔ 扫共享 PENDING 表（cargo 并行测试会互抢对家的颗）。
        let seen = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
        let s = seen.clone();
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let facts = facts_for(
            "fs.writeTextFile",
            &json!({ "uri": "top.v", "content": "// 42" }),
        );
        let h = thread::spawn(move || {
            request_blocking(
                "fs.writeTextFile",
                &facts,
                None,
                Duration::from_secs(5),
                &move |ev| {
                    idtx.send(ev["approvalId"].as_str().unwrap().to_string())
                        .unwrap();
                    s.lock().unwrap().push(ev.clone());
                },
            )
        });
        let id = idrx
            .recv_timeout(Duration::from_secs(5))
            .expect("notify 没把事件交出来");
        assert!(resolve(&id, true), "在途颗该摘得中");
        assert!(h.join().unwrap(), "人点头＝放行");
        let ev = &seen.lock().unwrap()[0];
        assert_eq!(ev["tool"], json!("fs.writeTextFile"));
        assert_eq!(
            ev["approvalId"].as_str().unwrap().len(),
            8,
            "approvalId＝账上那行的 traceId 同形"
        );
        // 桥上送的是**事实**而⛔ 句子（句子归前端 t()＝#143 那半颗的病根）
        assert_eq!(
            ev["facts"]["kind"],
            json!("writeTextFile"),
            "事件体交的是 facts.kind"
        );
        assert_eq!(ev["facts"]["target"], json!("top.v"));
        assert!(
            ev.get("detail").is_none(),
            "不再在桥上拼人话（detail 那族已摘）"
        );
    }

    #[test]
    fn denial_and_timeout_are_both_refusals() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let facts = facts_for(
            "host.importLegacyData",
            &json!({ "items": [{ "name": "a.v" }, { "name": "b.v" }] }),
        );
        let h = thread::spawn(move || {
            request_blocking(
                "host.importLegacyData",
                &facts,
                None,
                Duration::from_secs(5),
                &move |ev| {
                    let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id = idrx
            .recv_timeout(Duration::from_secs(5))
            .expect("notify 没交事件");
        assert!(resolve(&id, false), "人答拒绝也是结算");
        assert!(!h.join().unwrap(), "人摇头＝拒");
        // 超时＝没人结算＝fail-closed 拒（短帽测试口，生产 540s）
        let t0 = std::time::Instant::now();
        let quiet = request_blocking(
            "fs.writeTextFile",
            &facts_for("fs.writeTextFile", &json!({})),
            None,
            Duration::from_millis(150),
            &|_| {},
        );
        assert!(!quiet, "超时必须读成拒，⛔ 读成默认放行");
        assert!(t0.elapsed() >= Duration::from_millis(150));
    }

    #[test]
    fn settlement_broadcast_covers_allow_deny_timeout_and_abort() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        for action in ["allow", "deny", "timeout", "abort"] {
            let requests = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
            let settlements = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
            let req_seen = requests.clone();
            let settled_seen = settlements.clone();
            let (idtx, idrx) = std::sync::mpsc::channel::<String>();
            let timeout = if action == "timeout" {
                Duration::from_millis(60)
            } else {
                Duration::from_secs(5)
            };
            let h = thread::spawn(move || {
                request_verdict_blocking(
                    "fs.delete",
                    &json!({ "kind": "delete", "target": "x.v" }),
                    None,
                    None,
                    None,
                    None,
                    None,
                    timeout,
                    &move |ev| {
                        req_seen.lock().unwrap().push(ev.clone());
                        let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                    },
                    &move |ev| {
                        settled_seen.lock().unwrap().push(ev.clone());
                    },
                )
            });
            let id = idrx
                .recv_timeout(Duration::from_secs(5))
                .expect("审批请求没上屏");
            match action {
                "allow" => assert!(resolve(&id, true)),
                "deny" => assert!(resolve(&id, false)),
                "abort" => assert_eq!(deny_all_pending(), 1, "abort 该收掉这一颗在途"),
                _ => {}
            }
            let expected = if action == "allow" { "allow" } else { "deny" };
            assert_eq!(h.join().unwrap(), expected, "{action} 的结论");
            let requests = requests.lock().unwrap();
            assert!(!requests.is_empty(), "请求流⛔ 空");
            assert!(
                requests
                    .iter()
                    .all(|ev| ev["approvalId"] == json!(id) && ev.get("response").is_none()),
                "结算不得污染请求流：{requests:?}"
            );
            drop(requests);
            let settlements = settlements.lock().unwrap();
            assert_eq!(settlements.len(), 1, "{action} 只能广播一次结算");
            assert_eq!(
                settlements[0],
                json!({ "approvalId": id, "response": expected }),
                "{action} 的结算必须同 id、同结论"
            );
            assert!(
                !PENDING
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .contains_key(&id),
                "结算后不得留尸"
            );
        }
    }

    /// REDTEAM 横切观察①（首张卡丢失竞态）：boot 后 approvalClient 监听未挂时 emit 已发＝首张卡整颗丢。
    /// 修＝等答期间按拍重投**同一颗** approvalId（UI 侧按 approvalId 去重，⛔ 叠卡）。
    /// 反向自证：摘掉重投臂 ⇒ 第二发等不到（本格红）。
    #[test]
    fn unanswered_card_is_reemitted_until_the_listener_mounts() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let emits = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let n = emits.clone();
        let facts = facts_for("sys.exec", &json!({ "command": "echo hi" }));
        let h = thread::spawn(move || {
            request_blocking(
                "sys.exec",
                &facts,
                None,
                Duration::from_secs(4),
                &move |ev| {
                    n.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                    let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let first = idrx
            .recv_timeout(Duration::from_secs(2))
            .expect("首投没上屏");
        let again = idrx
            .recv_timeout(Duration::from_secs(3))
            .expect("重投臂不见了：监听挂上之前那一发丢着就永不回来");
        assert_eq!(
            again, first,
            "重投必须同一颗 approvalId（换 id＝UI 叠两张卡且回执找不到原颗）"
        );
        assert!(
            emits.load(std::sync::atomic::Ordering::SeqCst) >= 2,
            "至少补投了一发"
        );
        assert!(resolve(&first, true), "在途颗该摘得中");
        assert!(h.join().unwrap(), "人点头＝放行");
    }

    /// R17（15 号档·节流半张）：重投节拍衰减——首段 2s×8 拍罩 boot 竞态（观察①：boot 15s 内
    /// 监听挂上＝首段罩得住），其后退 30s（webview 中途刷新的找回上限）。反面自证＝摘掉退坡臂
    /// （恒 2s）⇒ 节拍表与拍数帽两格红（540s 窗 271 发 ≈54MB 那颗病回来）。
    #[test]
    fn reemit_schedule_decays_after_the_boot_window() {
        // 首段：boot 竞态窗内每 2s 一拍
        for b in 0..REEMIT_FAST_BEATS {
            assert_eq!(
                reemit_delay_after(b),
                REEMIT_EVERY,
                "首段第 {b} 拍该是 2s（boot 竞态窗——丢了首段的密拍＝观察①的原始动机没了）"
            );
        }
        let fast_span = REEMIT_FAST_BEATS as u64 * REEMIT_EVERY.as_secs();
        assert!(
            fast_span >= 15,
            "首段总长 {fast_span}s 罩不住 boot 15s 竞态窗（真机实证那颗窗）"
        );
        // 退坡：其后每 30s 一拍（慢拍帽＝刷新后卡回来的延迟上限，⛔ 无限拉长）
        for b in REEMIT_FAST_BEATS..REEMIT_FAST_BEATS + 3 {
            assert_eq!(
                reemit_delay_after(b),
                REEMIT_SLOW,
                "第 {b} 拍该退到慢拍（旧形恒 2s＝540s 窗 ≤270 拍 ≈54MB）"
            );
        }
        assert!(
            REEMIT_SLOW <= Duration::from_secs(30),
            "慢拍超 30s＝刷新后找回延迟没人管了"
        );
        // 拍数帽（生产 540s 帽全仿真，纯算术）：总发数 ≤27（首发＋首段 8＋慢拍）；旧形＝271
        let mut t = 0u64;
        let mut beats: u32 = 0;
        let mut sent = 1u64; // 首发也是流量
        while t + reemit_delay_after(beats).as_secs() <= APPROVAL_TIMEOUT_SECS {
            t += reemit_delay_after(beats).as_secs();
            beats += 1;
            sent += 1;
        }
        assert!(
            sent <= 27,
            "540s 窗总投发 {sent} 超 27——退坡臂没接上（旧形 271 发 ≈54MB）"
        );
        assert!(
            sent >= 20,
            "540s 窗只剩 {sent} 发＝掐过头（重投的补发本意丢了）"
        );
    }

    /// R227／#118：那条"人窗口必须⊂客户端窗"的不变式从此⛔ 只活在注释里。
    /// 三问：① 从**那颗消费者档**（`mcp/mcp-server.cjs`）现读出审批窗口毫秒数，`540×1000 < 它`；
    /// ② 消费者那侧要人点头的分支必须取 `max(配置 timeoutMs, 窗口)`——否则工程把 `timeoutMs`
    ///   配成 30s 就把 agent 的等待剪到人还没答完（＝R167d 那颗"agent 已走、卡还挂着"由配置请回来）；
    /// ③ 帽的秒数⛔ 再被抄进任何一句文案（两句都引本常量）。
    #[test]
    fn approval_window_precedes_the_agent_wait() {
        let shim = include_str!("../../mcp/mcp-server.cjs");
        let at = shim
            .find("APPROVAL_WINDOW_MS = ")
            .expect("桥那侧的审批窗口那颗常量没了＝本尺的锚要跟着改");
        let digits: String = shim[at + "APPROVAL_WINDOW_MS = ".len()..]
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        let agent_ms: u64 = digits.parse().expect("审批窗口不是纯数字");
        assert!(
            agent_ms > APPROVAL_TIMEOUT_SECS * 1000,
            "人那边等 {}s，agent 只等 {}ms——人会来不及答而 agent 已丢回包（R167d 那颗病灶）",
            APPROVAL_TIMEOUT_SECS,
            agent_ms
        );
        assert!(
            shim.contains("Math.max(knob.timeoutMs || 0, APPROVAL_WINDOW_MS)"),
            "桥那侧让工程的 timeoutMs 压过了等人的窗口＝把配置变成静默的 fail-open"
        );
        let msgs = include_str!("mcpserver.rs").to_string() + include_str!("agent.rs");
        // ③ 帽的秒数⛔ 再被抄进**文案**（两句都引本常量）。扫描先抹掉整行注释：记录"这里以前手抄过
        // 那颗数"的说明正文照例要引用被禁的那串字（名册 877／483：禁项尺按代码形状数，⛔ 把自己写的
        // 说明也数进去——本臂第一跑就是被 `agent.rs` 那句注释抓红的）。
        let code = msgs
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(
            !code.contains("540s"),
            "报错文案里又出现手抄的帽秒数（正本＝APPROVAL_TIMEOUT_SECS）"
        );
        assert!(
            code.contains("APPROVAL_TIMEOUT_SECS"),
            "正件：两句文案该引那颗常量"
        );
    }

    #[test]
    fn late_or_unknown_resolve_is_not_found() {
        assert!(
            !resolve("deadbeef", true),
            "没这颗在途＝摘不到（SPA 迟到的点击＝NOT_FOUND 真话）"
        );
    }

    /// 深度测试·面③格一（迟到响应不冒头·全周期）：请求 60ms 超时 ⇒ deny 收尸；超时后**再**答「允许」
    /// ⇒ 不结算（false）且判决不翻——迟到的票改不了已经落下的拒。
    #[test]
    fn late_resolve_after_timeout_changes_nothing() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let facts = facts_for("fs.rename", &json!({ "uri": "a.v", "newName": "b.v" }));
        let h = thread::spawn(move || {
            request_blocking(
                "fs.rename",
                &facts,
                None,
                Duration::from_millis(60),
                &move |ev| {
                    let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id = idrx
            .recv_timeout(Duration::from_secs(5))
            .expect("notify 没交事件");
        assert!(!h.join().unwrap(), "没人答＝超时拒（fail-closed）");
        assert!(!resolve(&id, true), "迟到的允许票⛔ 结算（PENDING 已收尸）");
        assert!(
            PENDING
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .get(&id)
                .is_none(),
            "这颗的尸收干净（全局计数在并行台架下含别家在途，⛔ 拿它当判据）"
        );
    }

    /// 深度测试·面③格二（取消截胡）：发起方/桥断＝传输层把 tx 丢掉（生产等价形＝管道断开没人结算这颗）——
    /// recv 当场 Disconnected＝**立即**拒（⛔ 等满超时）；事后补答也不冒头。
    #[test]
    fn cancelled_channel_settles_as_refusal_immediately() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let facts = facts_for("fs.delete", &json!({ "uri": "x.v" }));
        let h = thread::spawn(move || {
            request_blocking(
                "fs.delete",
                &facts,
                None,
                Duration::from_secs(30),
                &move |ev| {
                    let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id = idrx
            .recv_timeout(Duration::from_secs(5))
            .expect("notify 没交事件");
        let t0 = std::time::Instant::now();
        // 取消的传输层等价：发起方消失＝没人再会结算这颗（把 tx 从 PENDING 摘掉＝通道对端消失）
        PENDING
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&id);
        assert!(!h.join().unwrap(), "取消/断流必须读成拒");
        assert!(
            t0.elapsed() < Duration::from_secs(5),
            "断流要当场拒，⛔ 等满 30s 超时（agent 被晾在线上）"
        );
        assert!(!resolve(&id, true), "取消后再答不冒头");
    }

    /// 深度测试·面③格三（连发多枪不串行卡死）：两颗请求同时在途，逆序结算各回各家、互不吃错。
    #[test]
    fn concurrent_requests_settle_independently() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let mk = |tool: &'static str| {
            let (tx, rx) = std::sync::mpsc::channel::<String>();
            let facts = facts_for(tool, &json!({}));
            let h = thread::spawn(move || {
                request_blocking(tool, &facts, None, Duration::from_secs(5), &move |ev| {
                    let _ = tx.send(ev["approvalId"].as_str().unwrap().to_string());
                })
            });
            (h, rx)
        };
        let (h1, rx1) = mk("fs.writeTextFile");
        let (h2, rx2) = mk("sys.exec");
        let id1 = rx1
            .recv_timeout(Duration::from_secs(5))
            .expect("枪一没上屏");
        let id2 = rx2
            .recv_timeout(Duration::from_secs(5))
            .expect("枪二没上屏");
        assert_ne!(id1, id2, "两枪共用一颗 id＝结算必串");
        assert!(resolve(&id2, false), "枪二先拒");
        assert!(!h2.join().unwrap(), "枪二＝拒");
        assert!(resolve(&id1, true), "枪一后放");
        assert!(h1.join().unwrap(), "枪一＝放（互⛔ 吃错答案）");
        let g = PENDING.lock().unwrap_or_else(|p| p.into_inner());
        assert!(
            g.get(&id1).is_none() && g.get(&id2).is_none(),
            "两枪的尸都收干净（全局计数含别家在途，⛔ 拿它当判据）"
        );
    }

    /// §2.3 第二梯队：三选一卡（工程外 ask 档）的 verdict 域——事件体带 choices 与 outside；
    /// 三颗词各归各的答案；词表外的串⛔ 结算（挂在屏上超时按拒）；同一颗 RPC 的二值旧形照走。
    #[test]
    fn outside_three_choice_carries_choices_and_settles_per_word() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let seen = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
        let s = seen.clone();
        let h = thread::spawn(move || {
            request_verdict_blocking(
                "fs.rename",
                &json!({ "kind": "none" }),
                Some("D:/scratch/x.v"),
                None,
                Some(&["session", "permanent", "deny"]),
                None,
                None,
                Duration::from_secs(5),
                &move |ev| {
                    // 顺序是判据的一部分：**先把事件记下，再交出 approvalId**。
                    // 反过来的话主线程收到 id 就能读 `seen[0]`，而那颗 push 可能还没落＝`len is 0 but the index is 0`
                    // （R434 那一跑的全量里真炸到过；同一形状⛔ 当"产品坏了"，也⛔ 当"运气好"）。
                    s.lock().unwrap().push(ev.clone());
                    idtx.send(ev["approvalId"].as_str().unwrap().to_string())
                        .unwrap();
                },
                &|_| {},
            )
        });
        let id = idrx
            .recv_timeout(Duration::from_secs(5))
            .expect("notify 没把事件交出来");
        let ev = &seen.lock().unwrap()[0];
        assert_eq!(
            ev["choices"],
            json!(["session", "permanent", "deny"]),
            "三选一卡的词表: {ev}"
        );
        assert_eq!(
            ev["outside"],
            json!("D:/scratch/x.v"),
            "工程外目标行＝纯路径串（句子归卡的 t()）: {ev}"
        );
        assert!(
            !resolve_choice(&id, "maybe"),
            "词表外的串⛔ 结算（那颗卡还在等）"
        );
        assert!(resolve_choice(&id, "session"), "本会话允许＝结算成功");
        assert_eq!(h.join().unwrap(), "session");
        // 二值旧形照走：resolve(id,bool) 映射进同一域
        let (idtx2, idrx2) = std::sync::mpsc::channel::<String>();
        let h2 = thread::spawn(move || {
            request_verdict_blocking(
                "fs.delete",
                &json!({}),
                Some("D:/x"),
                None,
                None,
                None,
                None,
                Duration::from_secs(5),
                &move |ev| {
                    let _ = idtx2.send(ev["approvalId"].as_str().unwrap().to_string());
                },
                &|_| {},
            )
        });
        let id2 = idrx2.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(resolve(&id2, true), "二值旧形（RPC #18 不变）");
        assert_eq!(h2.join().unwrap(), "allow");
        // 超时＝deny（fail-closed，三选一同一颗帽）
        let quiet = request_verdict_blocking(
            "fs.move",
            &json!({}),
            Some("D:/y"),
            None,
            Some(&["session", "permanent", "deny"]),
            None,
            None,
            Duration::from_millis(150),
            &|_| {},
            &|_| {},
        );
        assert_eq!(quiet, "deny", "超时必须读成拒，⛔ 读成默认放行");
    }

    /// 本机信任域②（R436 接完中断的那半）：调用方脸这颗**数据键**真随事件上屏，而缺席时⛔ 编一颗
    /// （`None` ⇒ 整颗键消失，⛔ `null`／空串——前端那条 `typeof e.caller === 'string' && e.caller`
    /// 守卫认的就是这个形状；递 null 会让卡面多念一行空话）。两臂各跑一发＝⛔ 只钉"在场"那支。
    #[test]
    fn caller_face_rides_the_event_and_absence_invents_nothing() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let seen = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
        for face in [Some("node.exe(pid 4321)"), None] {
            let s = seen.clone();
            let v = request_verdict_blocking(
                "fs.writeTextFile",
                &json!({ "kind": "none" }),
                None,
                None,
                None,
                face,
                None,
                Duration::from_millis(150),
                &move |ev| {
                    s.lock().unwrap().push(ev.clone());
                },
                &|_| {},
            );
            assert_eq!(
                v, "deny",
                "没人点头＝超时按拒（本格量的是事件体，⛔ 量放行）"
            );
            let ev = seen.lock().unwrap().pop().expect("notify 没把事件交出来");
            match face {
                Some(f) => assert_eq!(
                    ev["caller"],
                    json!(f),
                    "调用方脸没上事件＝卡上永远念不出是谁: {ev}"
                ),
                None => assert!(
                    ev.get("caller").is_none(),
                    "缺席编了一颗（null／空串）＝卡面多一行假话: {ev}"
                ),
            }
        }
    }

    /// R491 §8.4-3：写前 diff 预览走**事件体独立键** `diff`（⛔ 进 facts——facts＝纯函数实参折叠，
    /// 盘上旧文进不去）；缺席＝整颗键消失（与 caller 同形，⛔ null 冒充）。四态载荷由 mcpserver 的
    /// `write_diff_preview` 供（那翼的台架在 mcpserver.test.rs），这里钉事件体这半。
    #[test]
    fn diff_preview_rides_the_event_and_absence_invents_nothing() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let seen = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
        for diff in [
            Some(json!({ "old": "a\n", "new": "b\n", "created": false })),
            None,
        ] {
            let s = seen.clone();
            let v = request_verdict_blocking(
                "fs.writeTextFile",
                &json!({ "kind": "writeTextFile" }),
                None,
                None,
                None,
                None,
                diff.as_ref(),
                Duration::from_millis(150),
                &move |ev| {
                    s.lock().unwrap().push(ev.clone());
                },
                &|_| {},
            );
            assert_eq!(v, "deny", "没人点头＝超时按拒（本格量事件体，⛔ 量放行）");
            let ev = seen.lock().unwrap().pop().expect("notify 没把事件交出来");
            match &diff {
                Some(d) => assert_eq!(
                    ev["diff"], *d,
                    "diff 没上事件＝卡面永远看不见改动预览: {ev}"
                ),
                None => assert!(
                    ev.get("diff").is_none(),
                    "缺席编了一颗（null）＝卡面多一行假话: {ev}"
                ),
            }
            // facts 纯度：diff 的键渗不进 facts（渗进去了＝成对夹具那把尺聋掉一半）
            assert!(
                ev["facts"].get("old").is_none() && ev["facts"].get("new").is_none(),
                "diff 键渗进 facts＝facts 纯函数实参折叠被破: {ev}"
            );
        }
    }

    /// R224／#143 下半＋#162：审批事实的**成对判**——同一份 `shared/approvalFactsFixtures.json`
    /// 喂两头（扩展壳那头＝`tests/unit/approvalFactsPair.test.ts`）。与 argsShape 那把尺不同，
    /// 这里交的是结构化 JSON ⇒ 形状与颗数必须**一颗不差**（⛔ "串形不钉"那种宽松）。
    #[test]
    fn facts_for_matches_shared_fixtures() {
        let fx: Value =
            serde_json::from_str(include_str!("../../shared/approvalFactsFixtures.json"))
                .expect("shared/approvalFactsFixtures.json 读不进（JSON 坏了？）");
        let cases = fx["cases"].as_array().expect("夹具该有 cases 数组");
        assert!(cases.len() >= 6, "夹具⛔ 空转（至少六档）：{}", cases.len());
        for c in cases {
            let name = c["case"].as_str().unwrap_or("?");
            let got = facts_for(c["tool"].as_str().unwrap(), &c["args"]);
            assert_eq!(got, c["expect"]["facts"], "{name}：事实与镜像正本对不上");
        }
        // 名册那一头（"要不要点头 ⇔ 有没有事实形"）钉在 `mcpserver.rs` 的登记表测试里——那张表住它自己
        // 的模块（`DESKTOP_TOOLS` 是私有的），这里⛔ 手写一份 id 名单当第二份主人。
    }

    /// #13 P3-e：user.* 两族的成对判＝`shared/userToolFactsFixtures.json`（vitest 那翼＝
    /// `approvalFactsPair.test.ts` 的 ②b 格）。uninstall 案先往名册喂一颗（facts 读在册版/指纹）；
    /// install 案的 sha256Head12＝本侧对脚本实算（与夹具里 pre.scriptSha256 的头 12 位同值＝现算互证）。
    #[test]
    fn user_tool_facts_match_shared_fixtures() {
        let _coord = crate::user_tools::TEST_COORD
            .lock()
            .unwrap_or_else(|p| p.into_inner()); // 喂册/清册跨案多句⇒协调锁（user_tools.rs 那颗）
        let fx: Value =
            serde_json::from_str(include_str!("../../shared/userToolFactsFixtures.json"))
                .expect("shared/userToolFactsFixtures.json 读不进（JSON 坏了？）");
        let cases = fx["cases"].as_array().expect("夹具该有 cases 数组");
        assert!(cases.len() >= 4, "夹具⛔ 空转：{}", cases.len());
        for c in cases {
            let name = c["case"].as_str().unwrap_or("?");
            if c["tool"].as_str().unwrap() == "user.uninstallTool" {
                // pre.installedVersion/installedSha256＝名册里那颗的样子——先喂再量（⛔ 拿空册当证据）
                if let (Some(ver), Some(sha)) = (
                    c["pre"]["installedVersion"].as_str(),
                    c["pre"]["installedSha256"].as_str(),
                ) {
                    crate::user_tools::__seed_for_test(crate::user_tools::UserToolEntry {
                        name: "netcount".to_string(),
                        title: "数 net".to_string(),
                        version: ver.to_string(),
                        script: String::new(),
                        sha256: sha.to_string(),
                        installed_at: String::new(),
                        manifest: json!({}),
                        source: "project",
                        versions: vec![ver.to_string()],
                    });
                }
            }
            let got = facts_for(c["tool"].as_str().unwrap(), &c["args"]);
            assert_eq!(got, c["expect"]["facts"], "{name}：事实与镜像正本对不上");
            crate::user_tools::__reset_user_tools();
        }
    }

    /// T5 桌面半颗（2026-11-08）：abort 收尸——在途颗被 deny_all_pending 按 deny 结算、
    /// 尸卡事后补答「允许」不冒头（NOT_FOUND）、表收干净；空表＝零开销；收尸后新请求照常结算。
    #[test]
    fn deny_all_pending_settles_corpses_and_late_clicks_are_not_found() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        // 两族各挂一颗：二值卡（fs.writeTextFile）与三选一卡（工程外 ask 档）——同一机制罩全家。
        let (idtx1, idrx1) = std::sync::mpsc::channel::<String>();
        let f1 = facts_for("fs.writeTextFile", &json!({ "uri": "a.v", "content": "x" }));
        let h1 = thread::spawn(move || {
            request_blocking(
                "fs.writeTextFile",
                &f1,
                None,
                Duration::from_secs(30),
                &move |ev| {
                    let _ = idtx1.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id1 = idrx1
            .recv_timeout(Duration::from_secs(5))
            .expect("二值卡没上屏");
        let (idtx2, idrx2) = std::sync::mpsc::channel::<String>();
        let h2 = thread::spawn(move || {
            request_verdict_blocking(
                "fs.move",
                &json!({ "kind": "none" }),
                Some("D:/scratch/y.v"),
                None,
                Some(&["session", "permanent", "deny"]),
                None,
                None,
                Duration::from_secs(30),
                &move |ev| {
                    let _ = idtx2.send(ev["approvalId"].as_str().unwrap().to_string());
                },
                &|_| {},
            )
        });
        let id2 = idrx2
            .recv_timeout(Duration::from_secs(5))
            .expect("三选一卡没上屏");

        assert_eq!(deny_all_pending(), 2, "两颗在途都该被收尸结算");
        assert!(!h1.join().unwrap(), "二值卡＝deny（abort 后⛔ 放行）");
        assert_eq!(
            h2.join().unwrap(),
            "deny",
            "三选一卡＝deny（abort 后⛔ 放行）"
        );
        // 尸卡点「允许/本会话允许」＝摘不到＝NOT_FOUND（点不动盘子）
        assert!(!resolve(&id1, true), "尸卡补答允许⛔ 结算");
        assert!(
            !resolve_choice(&id2, "session"),
            "尸卡补答本会话允许⛔ 结算"
        );
        let g = PENDING.lock().unwrap_or_else(|p| p.into_inner()); // R16：测试站同口径（毒一次后这里 unwrap 会炸＝测试自身先红）
        assert!(
            g.get(&id1).is_none() && g.get(&id2).is_none(),
            "两颗尸都收干净"
        );
        drop(g);
        // 空表＝零开销；收尸后新请求照常结算（⛔ 收尸把表收死）
        assert_eq!(deny_all_pending(), 0, "空表零开销");
        let (idtx3, idrx3) = std::sync::mpsc::channel::<String>();
        let h3 = thread::spawn(move || {
            request_blocking(
                "fs.delete",
                &json!({ "kind": "delete", "target": "z.v" }),
                None,
                Duration::from_secs(5),
                &move |ev| {
                    let _ = idtx3.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id3 = idrx3.recv_timeout(Duration::from_secs(5)).unwrap();
        assert!(resolve(&id3, true), "收尸后新请求照常结算");
        assert!(h3.join().unwrap(), "新请求人点头＝放行（表没被收死）");
    }

    /// R16（zcode-found 15 号档·毒锁恢复半脸）：N6 只修了请求侧（request_verdict_blocking 的
    /// 挂卡/收尸两处沿毒锁），回执三处（resolve_choice/pending_count/deny_all_pending）旧形在
    /// `Err(_)` 上硬败——毒一次＝人点「允许」每枪返回 false（NOT_FOUND 假话）、收尸装死、计数
    /// 归零，审批应答静默失效直到重启，两头无一句原因。本格**真毒**：catch_unwind 里持锁 panic
    /// 把 PENDING 毒实，然后回执面照常结算在途卡。反向自证：任一处退回 `Err(_) => …` 硬败＝本格红。
    #[test]
    fn poisoned_lock_still_settles_the_reply_side() {
        let _g = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        // 在途一颗（30s 帽——本格内人答）
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let facts = facts_for("fs.writeTextFile", &json!({ "uri": "p.v", "content": "x" }));
        let h = thread::spawn(move || {
            request_blocking(
                "fs.writeTextFile",
                &facts,
                None,
                Duration::from_secs(30),
                &move |ev| {
                    let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
                },
            )
        });
        let id = idrx.recv_timeout(Duration::from_secs(5)).expect("卡没上屏");
        // 毒实：持锁 panic（「毒源在别处结算完、表内容本来完好」的现场重演）；
        // 毒源的 panic 印刷静音（本格自己的断言说话，不让 std 的红字抢屏）。
        let prev_hook = std::panic::take_hook();
        std::panic::set_hook(Box::new(|_| {}));
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = PENDING.lock().unwrap_or_else(|p| p.into_inner());
            panic!("poison source");
        }));
        std::panic::set_hook(prev_hook);
        // 回执面照常：人点「允许」结算在途卡（旧形＝每枪 false＝NOT_FOUND 假话）
        assert!(
            resolve(&id, true),
            "毒一次后回执仍要结算在途卡（R16——旧形 Err 硬败＝审批应答静默失效直到重启）"
        );
        assert!(h.join().unwrap(), "人点头＝放行（卡真被摘到，⛔ 装绿）");
        assert_eq!(
            pending_count(),
            0,
            "计数沿毒锁读表（旧形 Err 归零＝装死；TEST_COORD 在握＝此刻表该空）"
        );
        assert_eq!(
            deny_all_pending(),
            0,
            "空表收尸照常零开销（旧形 Err return 0 是碰巧对，口径要同源）"
        );
    }
}
