/**
 * opencode 后端的 Rust 管理面（Agent 地基线·批①）。
 *
 * 为什么独立成文件而⛔ 塞进 agent.rs 的 spawn 臂：claude/aider 臂是「每轮一进程、流完即弃」；
 * opencode 的会话（多轮上下文）活在 `opencode serve` 里，sidecar/server 每轮重建＝会话断——
 * 所以这里管一颗**长驻 sidecar 单例**（首 run ensure、崩溃下轮重建、窗口关随进程树收）。
 *
 * 链路：prompt → stdin NDJSON → sidecar/opencode-agent.mjs → opencode serve（HTTP/SSE）
 *       → sidecar 翻译成 AgentEvent 七型 → stdout NDJSON → 本文件读线程 → emit vvh-message。
 *
 * 纪律：
 *   · 事件**原样转发**（sidecar 已贴 sessionId；agent.rs:505-513 同款形状），⛔ 在这里再翻译；
 *   · `ready` 型是 sidecar↔Rust 的内部握手行，吞掉记日志，⛔ 上屏污染聊天流；
 *   · 崩溃诚实：sidecar EOF/退出 ⇒ 清单例＋error 事件上屏（可读原句），⛔ 静默重启假装没断；
 *   · stdin 写失败（EPIPE）⇒ error 事件＋清单例，下一轮 ensure 重建。
 */
use serde_json::Value;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Default, PartialEq, Eq)]
struct OcConnection {
    model: String,
    api_key: String,
    base_url: String,
    /// None＝默认；只有本窗明确选择的精确 bypassPermissions 才为 Some。
    /// 进缓存身份＝权限变化会重建 sidecar，不让长驻 server 继续用旧 OPENCODE_CONFIG_CONTENT。
    permission_mode: Option<String>,
}

impl OcConnection {
    fn from_config(cfg: &crate::agent::AgentConfig) -> Self {
        let api_key = cfg.api_key.clone().unwrap_or_default().trim().to_string();
        let base_url = cfg.base_url.clone().unwrap_or_default().trim().to_string();
        let model = if api_key.is_empty() && base_url.is_empty() {
            String::new()
        } else {
            cfg.model.clone().unwrap_or_default().trim().to_string()
        };
        let permission_mode = (cfg.permission_mode.as_deref() == Some("bypassPermissions"))
            .then(|| "bypassPermissions".to_string());
        Self {
            model,
            api_key,
            base_url,
            permission_mode,
        }
    }
}

struct OcSidecar {
    child: Child,
    stdin: std::process::ChildStdin,
    /// 进程树收口（审查线 P1-1·Rust 半）：sidecar 整树挂的 Job Object（KILL_ON_JOB_CLOSE）——
    /// exe 一死（关窗/崩溃），sidecar＋opencode serve 整树随收，⛔ 孤儿占口。guard 只是占位
    /// 持有（drop＝关 Job 句柄＝触发整树收），sidecar 自己的 stdin EOF 支是另一半保险。
    #[cfg(windows)]
    _job: Option<JobGuard>,
    /// 这颗 sidecar 看的是哪个工程根（换根后旧 sidecar 必须重建——⛔ 拿旧根的会话改新根）
    root: PathBuf,
    /// 连接配置只住内存；变更时换整颗 sidecar，会话仍由 opencode 磁盘存储恢复。
    connection: OcConnection,
    /// 当前/上一轮的前端 sessionId：读线程给**空 sid 事件**回填用——sidecar 启动期错误
    /// （server 起不来等）发生在它读到 prompt 之前，天然空 sid，而前端 run 过滤按 sid 收——
    /// 空 sid＝错误被整颗丢弃＝「聊天窗是哑的」的又一形（r423 真机批实锤）。Rust 知道
    /// 当前轮 sid，回填是它的事。
    last_sid: std::sync::Arc<Mutex<String>>,
    /// sidecar 里 server 会话的 id（ready 行带来，读线程填）——批②第二块：检查点名册
    /// 按它标「这颗检查点属不属于当前会话」（sidecar 重启＝新会话，旧检查点的会话回滚
    /// 必须可读地拒，⛔ 装能退）。
    oc_session: std::sync::Arc<Mutex<String>>,
    /// 每个 opencode 模型会话已预占到的 prompt 序号上限；本地会话切换不得共用一颗计数。
    prompt_counts: std::sync::Arc<Mutex<HashMap<String, u64>>>,
    /// 模型名册缓存（块④：ready 行随行的 server /provider 现读结果——面板 datalist 的
    /// 真源；agent_oc_models command 与 op:'agentModels' 推送都吃这份）。
    roster: std::sync::Arc<Mutex<OcRoster>>,
}

/// sidecar ready 行随行的名册段（块④；字段缺席＝默认空——老 sidecar 不带这段也能对上）。
#[derive(Debug, Clone, Default, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OcRoster {
    pub models: Vec<OcModelOption>,
    pub default_model: String,
    pub models_error: String,
}

/// 名册一颗（与 sidecar OcModelOption 同形——camelCase 一条线到前端；字段缺席默认兜住——
/// sidecar 是老版本/半截行时⛔ 整份名册陪葬，那颗缺的字段按 false 念）。
#[derive(Debug, Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OcModelOption {
    pub id: String,
    pub label: String,
    pub connected: bool,
    pub is_default: bool,
}

impl Default for OcModelOption {
    fn default() -> Self {
        OcModelOption {
            id: String::new(),
            label: String::new(),
            connected: false,
            is_default: false,
        }
    }
}

/// `agent_oc_models` 的交出形：缓存名册＋sidecar 在跑否（没在跑＝名册还没现读过，照实说）。
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcModelsView {
    pub models: Vec<OcModelOption>,
    pub default_model: String,
    pub models_error: String,
    pub sidecar_up: bool,
}

/// R12（15 号档·吞错）：ready 行名册段的收侧口径——形状坏 ⛔ 与缺席同折。缺席＝serde
/// default（Ok——老 sidecar 不带这段＝空名册，⛔ 当错误喊）；形状坏（models 对不上型等）
/// ＝Err ⇒ 旧形 `unwrap_or_default` 把「读坏了」整段折成默认（modelsError 空串——屏上
/// 与「没读过」不可分，对照 sidecar parseProviderRoster 正本自己的口径：形状不认＝error
/// 如实交回）。修＝Err 臂照正本口径交回：空名册＋models_error 如实带原因。纯函数供单测。
fn roster_from_ready(v: &serde_json::Value) -> OcRoster {
    match serde_json::from_value(v.clone()) {
        Ok(r) => r,
        Err(err) => {
            let msg = format!("名册段形状不认（按空名册继续）: {err}");
            OcRoster {
                models: Vec::new(),
                default_model: String::new(),
                models_error: msg.chars().take(200).collect(),
            }
        }
    }
}

/// R25（15 号档·重启断层）：ready 行 server 现存用户消息数的摘取（纯函数供单测）。
/// 病理：sidecar 重启续会话 ⇒ 新单例 prompt_count 归零，而 server 侧消息续存——下一条
/// prompt 的 ordinal 从 1 数起＝与现存消息撞号（检查点 user_ordinal 指错、revert 按号
/// 定位指错消息）。sidecar 现读用户消息数随 ready 行上行 ⇒ 读线程回拨到真实账面。
/// 缺席/非数＝None（老 sidecar 兼容——⛔ 回拨 0 覆盖，缺段＝不动账）。
fn prompt_count_from_ready(v: &serde_json::Value) -> Option<u64> {
    v.get("userMessageCount").and_then(|x| x.as_u64())
}

static OC: Mutex<Option<OcSidecar>> = Mutex::new(None);

/// 停止回执按前端 sessionId 等 sidecar 的明确应答，命令受理不等于轮次已死。
struct OcAbortAck {
    tx: std::sync::Mutex<Option<std::sync::mpsc::Sender<bool>>>,
    rx: std::sync::Mutex<std::sync::mpsc::Receiver<bool>>,
}

impl OcAbortAck {
    fn new() -> Arc<Self> {
        let (tx, rx) = std::sync::mpsc::channel();
        Arc::new(Self {
            tx: std::sync::Mutex::new(Some(tx)),
            rx: std::sync::Mutex::new(rx),
        })
    }
}

static OC_ABORT_ACKS: std::sync::LazyLock<Mutex<HashMap<String, Arc<OcAbortAck>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

fn abort_ack_insert(session_id: &str) -> Arc<OcAbortAck> {
    let ack = OcAbortAck::new();
    OC_ABORT_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(session_id.to_string(), ack.clone());
    ack
}

fn abort_ack_complete(session_id: &str) {
    let ack = OC_ABORT_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(session_id);
    if let Some(ack) = ack {
        if let Some(tx) = ack.tx.lock().unwrap_or_else(|p| p.into_inner()).take() {
            let _ = tx.send(true);
        }
    }
}

fn abort_ack_cancel(session_id: &str) {
    if let Some(ack) = OC_ABORT_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(session_id)
    {
        if let Some(tx) = ack.tx.lock().unwrap_or_else(|p| p.into_inner()).take() {
            let _ = tx.send(false);
        }
    }
}

struct OcPrepared {
    oc_session: String,
    user_message_count: u64,
}

struct OcPrepareAck {
    tx: std::sync::Mutex<Option<std::sync::mpsc::Sender<Result<OcPrepared, String>>>>,
    rx: std::sync::Mutex<std::sync::mpsc::Receiver<Result<OcPrepared, String>>>,
}

impl OcPrepareAck {
    fn new() -> Arc<Self> {
        let (tx, rx) = std::sync::mpsc::channel();
        Arc::new(Self {
            tx: std::sync::Mutex::new(Some(tx)),
            rx: std::sync::Mutex::new(rx),
        })
    }
}

static OC_PREPARE_ACKS: std::sync::LazyLock<Mutex<HashMap<String, Arc<OcPrepareAck>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

fn prepare_ack_insert(session_id: &str) -> Arc<OcPrepareAck> {
    let ack = OcPrepareAck::new();
    OC_PREPARE_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(session_id.to_string(), ack.clone());
    ack
}

fn prepare_ack_complete(session_id: &str, prepared: OcPrepared) {
    let ack = OC_PREPARE_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(session_id);
    if let Some(ack) = ack {
        if let Some(tx) = ack.tx.lock().unwrap_or_else(|p| p.into_inner()).take() {
            let _ = tx.send(Ok(prepared));
        }
    }
}

fn prepare_ack_cancel(session_id: &str) {
    let ack = OC_PREPARE_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(session_id);
    if let Some(ack) = ack {
        if let Some(tx) = ack.tx.lock().unwrap_or_else(|p| p.into_inner()).take() {
            let _ = tx.send(Err("opencode 模型会话准备失败".to_string()));
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct OcThreadMutationIdentity {
    request_id: String,
    session_id: String,
    local_thread_id: String,
    oc_session_id: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcThreadMutationResult {
    pub ok: bool,
    pub new_oc_session_id: Option<String>,
    pub already_missing: bool,
    pub user_message_count: u64,
    pub message: String,
}

impl OcThreadMutationResult {
    fn failure(message: impl Into<String>) -> Self {
        Self {
            ok: false,
            new_oc_session_id: None,
            already_missing: false,
            user_message_count: 0,
            message: message.into(),
        }
    }
}

struct OcThreadMutationAck {
    pid: u32,
    operation: &'static str,
    identity: OcThreadMutationIdentity,
    deadline: std::time::Instant,
    tx: std::sync::Mutex<Option<std::sync::mpsc::Sender<OcThreadMutationResult>>>,
    rx: std::sync::Mutex<std::sync::mpsc::Receiver<OcThreadMutationResult>>,
}

impl OcThreadMutationAck {
    fn new(pid: u32, operation: &'static str, identity: OcThreadMutationIdentity) -> Arc<Self> {
        Self::new_with_deadline(
            pid,
            operation,
            identity,
            std::time::Instant::now() + std::time::Duration::from_secs(25),
        )
    }

    fn new_with_deadline(
        pid: u32,
        operation: &'static str,
        identity: OcThreadMutationIdentity,
        deadline: std::time::Instant,
    ) -> Arc<Self> {
        let (tx, rx) = std::sync::mpsc::channel();
        Arc::new(Self {
            pid,
            operation,
            identity,
            deadline,
            tx: std::sync::Mutex::new(Some(tx)),
            rx: std::sync::Mutex::new(rx),
        })
    }
}

static OC_THREAD_MUTATION_ACKS: std::sync::LazyLock<
    Mutex<HashMap<String, Arc<OcThreadMutationAck>>>,
> = std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

fn thread_ack_insert(
    pid: u32,
    operation: &'static str,
    identity: OcThreadMutationIdentity,
) -> Result<Arc<OcThreadMutationAck>, String> {
    let ack = OcThreadMutationAck::new(pid, operation, identity.clone());
    let mut acks = OC_THREAD_MUTATION_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    if acks.contains_key(&identity.request_id) {
        return Err("整会话操作 requestId 重复".to_string());
    }
    acks.insert(identity.request_id.clone(), ack.clone());
    Ok(ack)
}

fn thread_ack_take(request_id: &str, pid: u32) -> Option<Arc<OcThreadMutationAck>> {
    let mut acks = OC_THREAD_MUTATION_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let matches = acks
        .get(request_id)
        .map(|ack| ack.pid == pid)
        .unwrap_or(false);
    if matches {
        acks.remove(request_id)
    } else {
        None
    }
}

fn thread_ack_send(ack: &OcThreadMutationAck, result: OcThreadMutationResult) {
    if let Some(tx) = ack.tx.lock().unwrap_or_else(|p| p.into_inner()).take() {
        let _ = tx.send(result);
    }
}

fn thread_ack_cancel(request_id: &str, pid: u32, message: &str) {
    if let Some(ack) = thread_ack_take(request_id, pid) {
        thread_ack_send(&ack, OcThreadMutationResult::failure(message));
    }
}

fn thread_ack_cancel_pid(pid: u32) {
    let acks: Vec<Arc<OcThreadMutationAck>> = OC_THREAD_MUTATION_ACKS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .iter()
        .filter(|(_, ack)| ack.pid == pid)
        .map(|(_, ack)| ack.clone())
        .collect();
    for ack in acks {
        if thread_ack_take(&ack.identity.request_id, pid).is_some() {
            thread_ack_send(
                &ack,
                OcThreadMutationResult::failure("opencode sidecar 连接中断，整会话操作未确认"),
            );
        }
    }
}

fn thread_event_matches(ack: &OcThreadMutationAck, e: &Value) -> bool {
    let field = |name: &str| e.get(name).and_then(|v| v.as_str()).unwrap_or("");
    e.get("type").and_then(|v| v.as_str()) == Some(ack.operation)
        && field("requestId") == ack.identity.request_id
        && field("sessionId") == ack.identity.session_id
        && field("localThreadId") == ack.identity.local_thread_id
        && field("ocSessionId") == ack.identity.oc_session_id
}

fn settle_thread_mutation_ack(pid: u32, root: &Path, e: &Value) {
    let request_id = e.get("requestId").and_then(|v| v.as_str()).unwrap_or("");
    let Some(ack) = thread_ack_take(request_id, pid) else {
        return;
    };
    if !thread_event_matches(&ack, e) {
        thread_ack_send(
            &ack,
            OcThreadMutationResult::failure("整会话操作回执身份不匹配"),
        );
        return;
    }
    if std::time::Instant::now() >= ack.deadline {
        thread_ack_send(
            &ack,
            OcThreadMutationResult::failure("整会话操作回执已超过确认期限，拒绝迟到结算"),
        );
        return;
    }
    let ok = e.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    let message = e
        .get("message")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if !ok {
        thread_ack_send(
            &ack,
            OcThreadMutationResult::failure(if message.is_empty() {
                "整会话后端操作失败".to_string()
            } else {
                message
            }),
        );
        return;
    }
    let already_missing = e
        .get("alreadyMissing")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if ack.operation == "thread-fork-ack" {
        let new_session = e
            .get("newOcSessionId")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let Some(count) = e.get("userMessageCount").and_then(|v| v.as_u64()) else {
            thread_ack_send(
                &ack,
                OcThreadMutationResult {
                    ok: false,
                    new_oc_session_id: (!new_session.is_empty()).then_some(new_session),
                    already_missing: false,
                    user_message_count: 0,
                    message: "fork 已建立，但回执缺少活跃消息数——需要补偿删除".to_string(),
                },
            );
            return;
        };
        if new_session.is_empty() {
            thread_ack_send(
                &ack,
                OcThreadMutationResult::failure("fork 已执行，但回执缺少新会话 id"),
            );
            return;
        }
        if let Err(err) = crate::agent_checkpoint::clone_checkpoints_for_thread_fork_through(
            root,
            &ack.identity.oc_session_id,
            &new_session,
            count,
        ) {
            thread_ack_send(
                &ack,
                OcThreadMutationResult {
                    ok: false,
                    new_oc_session_id: Some(new_session),
                    already_missing: false,
                    user_message_count: count,
                    message: format!("fork 已建立，但检查点复制失败：{err}——需要补偿删除"),
                },
            );
            return;
        }
        if let Ok(mut guard) = OC.lock() {
            if let Some(s) = guard.as_mut().filter(|s| s.child.id() == pid) {
                s.prompt_counts
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .insert(new_session.clone(), count);
            }
        }
        thread_ack_send(
            &ack,
            OcThreadMutationResult {
                ok: true,
                new_oc_session_id: Some(new_session),
                already_missing: false,
                user_message_count: count,
                message,
            },
        );
        return;
    }
    if let Err(err) =
        crate::agent_checkpoint::delete_checkpoints_for_session(root, &ack.identity.oc_session_id)
    {
        thread_ack_send(
            &ack,
            OcThreadMutationResult {
                ok: true,
                new_oc_session_id: None,
                already_missing,
                user_message_count: 0,
                message: format!("后端会话已删除，但检查点清理失败：{err}"),
            },
        );
        return;
    }
    if let Ok(mut guard) = OC.lock() {
        if let Some(s) = guard.as_mut().filter(|s| s.child.id() == pid) {
            let current = s
                .oc_session
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .clone();
            if current == ack.identity.oc_session_id {
                *s.oc_session.lock().unwrap_or_else(|p| p.into_inner()) = String::new();
                s.prompt_counts
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .remove(&ack.identity.oc_session_id);
            }
        }
    }
    thread_ack_send(
        &ack,
        OcThreadMutationResult {
            ok: true,
            new_oc_session_id: None,
            already_missing,
            user_message_count: 0,
            message,
        },
    );
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum OcRunPhase {
    Starting,
    Writing,
    Preparing,
    Running,
    Finished,
}

struct OcActiveRun {
    phase: Mutex<OcRunPhase>,
    cancelled: std::sync::atomic::AtomicBool,
    abort_sent: std::sync::atomic::AtomicBool,
    pid: std::sync::atomic::AtomicU32,
}

static OC_ACTIVE_RUNS: std::sync::LazyLock<Mutex<HashMap<String, Arc<OcActiveRun>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

fn oc_run_insert(session_id: &str) -> Arc<OcActiveRun> {
    let run = Arc::new(OcActiveRun {
        phase: Mutex::new(OcRunPhase::Starting),
        cancelled: std::sync::atomic::AtomicBool::new(false),
        abort_sent: std::sync::atomic::AtomicBool::new(false),
        pid: std::sync::atomic::AtomicU32::new(0),
    });
    OC_ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(session_id.to_string(), run.clone());
    run
}

fn oc_run_remove(session_id: &str, run: &Arc<OcActiveRun>) -> bool {
    let mut runs = OC_ACTIVE_RUNS.lock().unwrap_or_else(|p| p.into_inner());
    if runs.get(session_id).is_some_and(|r| Arc::ptr_eq(r, run)) {
        runs.remove(session_id);
        true
    } else {
        false
    }
}

fn oc_run_finish(session_id: &str) {
    let run = OC_ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .remove(session_id);
    if let Some(run) = run {
        *run.phase.lock().unwrap_or_else(|p| p.into_inner()) = OcRunPhase::Finished;
    }
    abort_ack_complete(session_id);
    prepare_ack_cancel(session_id);
}

fn oc_run_finish_pid(pid: u32) {
    let ids: Vec<String> = OC_ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .iter()
        .filter(|(_, r)| r.pid.load(std::sync::atomic::Ordering::Relaxed) == pid)
        .map(|(id, _)| id.clone())
        .collect();
    for id in ids {
        oc_run_finish(&id);
    }
}

fn oc_send_abort(run: &OcActiveRun, session_id: &str) -> Result<(), String> {
    if run
        .abort_sent
        .swap(true, std::sync::atomic::Ordering::SeqCst)
    {
        return Ok(());
    }
    write_running(&abort_line(session_id))
}

/// 会话回滚落定后要补的那一枪代码恢复（批②第二块）：opencode 的 revert 会连带还原文件
/// （它的快照语义 "restoring the previous state"），而我们要么保住现文（仅会话）、要么
/// 盖回检查点影子（两者）——恢复必须排在 revert **之后**，所以挂账等 rewound 事件落手。
/// `error(context="revert")` 到＝挂账清掉（⛔ 留到下一次 rewound 误补一枪）。
struct PendingRestore {
    /// 挂账属哪颗检查点（审查线 P1-2：单槽按号认领——rewound 对不上号⛔ 冒领；
    /// 在飞一枪时第二枪拒，⛔ 覆盖＝A 枪的恢复被 B 枪的落定拿走）。
    cp_id: u64,
    tree: String,
    root: PathBuf,
    /// R20（zcode-found 15 号档·两套账对账）：这枪挂账落定后**代码面是否真回滚**——
    /// both＝盖回检查点影子（真回滚 ⇒ `.vv/undo-edit` 撤销包台账一并清）；session＝
    /// T0 盖回现文（代码面净不动 ⇒ 撤销包仍连贯，不清——清了＝白丢一枪可撤）。
    rewinds_code: bool,
    /// R19（zcode-found 15 号档·回滚面）：pre-rewind 保全名册项 `(名册号, sha)`——both 档
    /// 读线程落定支 restore 半途失败时，失败句点名它（对第 N 号保全再发一次「仅代码」回滚＝
    /// 一步退回点头前）。session 档＝None（无保全——它的「点头前现文」锚＝挂账树 T0 本身）。
    safety: Option<(u64, String)>,
}
static PENDING_RESTORE: Mutex<Option<PendingRestore>> = Mutex::new(None);

/// 挂账按号取（纯函数）：rewound 的 cpId 对得上才交（⛔ 冒领——A 枪的恢复不许被 B 枪的落定拿走）。
fn pending_take_if_match(slot: &mut Option<PendingRestore>, cp_id: u64) -> Option<PendingRestore> {
    match slot {
        Some(p) if p.cp_id == cp_id => slot.take(),
        _ => None,
    }
}

/// R19（zcode-found 15 号档·回滚面）：读线程落定支 `restore_from_tree` 失败的诚实脸（纯函数
/// 供单测）。病理：checkout-index 盖到一半失败（Windows 独占锁等）＝工作树已盖一半留盘——
/// 裸 err 透传既不承认半盖也不指路。两臂：both 档点名 pre-rewind 保全名册项（一步退回点头
/// 前）；session 档无保全——点名挂账树 T0（它的「点头前现文」锚，⛔ 编一条不存在的名册退路）。
fn reader_restore_error_face(err: String, safety: &Option<(u64, String)>, t0_tree: &str) -> String {
    match safety {
        Some((sid, ssha)) => format!(
            "代码盖回半途失败——工作树可能已盖一半（不是「没动成」）：{err}。点头前的现文已保全成第 {sid} 号检查点（safety sha {ssha}）——对它再发一次「仅代码」回滚＝一步退回点头前"),
        None => format!(
            "把现文盖回 T0（点头前现文）半途失败——工作树可能停在半盖状态：{err}。点头前现文树 T0 sha＝{t0_tree}（在 git 对象库里）"),
    }
}

/// sidecar 脚本解析（纯函数两支路，注入 exists 供单测）：打包 resource 优先，dev 退仓内。
/// 形状照 agent.rs::mock_script 先例（resources/dev 两副脸）。
/// r495 AI E2E 实锤修：prefer_resource＝false（debug／tauri dev）时**仓内活脚本优先**——
/// tauri-build 连 dev 也把 resource 副本拷进 target\debug，老的「resource 在场用它」让 dev
/// 永不退仓内；sidecar 从副本位置推 repoRoot（＝target\debug）⇒ opencode 解析序第 2 档
/// （仓 node_modules）必 miss ⇒ spawn opencode ENOENT。release（打包）照旧 resource 优先。
pub fn sidecar_script_in(
    exists: impl Fn(&Path) -> bool,
    resource_dir: Option<PathBuf>,
    manifest_dir: &Path,
    prefer_resource: bool,
) -> PathBuf {
    if prefer_resource {
        if let Some(dir) = resource_dir {
            let p = dir.join("sidecar").join("opencode-agent.mjs");
            if exists(&p) {
                // resource_dir 在 Windows 是 verbatim（`\\?\D:\…`）；node CJS loader 不认这颗
                // 前缀，会把脚本名截成 `D:` 并 EISDIR（与 mock_script 同一颗主人）。
                return crate::strip_verbatim(p);
            }
        }
    }
    crate::strip_verbatim(
        manifest_dir
            .join("..")
            .join("sidecar")
            .join("opencode-agent.mjs"),
    )
}

/// 内部握手与停止回执不上屏，AgentEvent 原样转发。
pub fn should_forward(event_type: &str) -> bool {
    !matches!(
        event_type,
        "ready"
            | "session-ready"
            | "abort-ack"
            | "abort-failed"
            | "thread-fork-ack"
            | "thread-delete-ack"
    )
}

fn branched_session_matches(current: &str, old_session: &str) -> bool {
    !old_session.is_empty() && current == old_session
}

// ── 审查线 P1-1·Rust 半：Job Object 进程树收口 ─────────────────────────────────
// P5-7：JobGuard＋assign_kill_on_close_job 提成 `crate::process` 一颗主人（term.rs 同吃——
// ⛔ 抄第二份＝两份卫兵漂移起手式）。本档只留消费。
#[cfg(windows)]
use crate::process::{assign_kill_on_close_job, JobGuard};

/// spawn sidecar（node 解析＝agent::executable_for 的 Mock 臂——VV_NODE/node 同一颗主人）；
/// mcp 桥路径复用 agent.rs 的两支路（桥缺席＝空串，sidecar 配置里不挂 MCP——诚实降级，
/// server 照常起，只是没有 verilog 工具面，事件流里看得见工具名单短了）。
fn spawn_sidecar(
    app: &AppHandle,
    root: &Path,
    connection: &OcConnection,
) -> Result<OcSidecar, String> {
    use tauri::Manager;
    let resource_dir = app.path().resource_dir().ok();
    let script = sidecar_script_in(
        |p| p.exists(),
        resource_dir,
        Path::new(env!("CARGO_MANIFEST_DIR")),
        // debug 构建（tauri dev）＝仓内活脚本优先（repoRoot 推导对——见 sidecar_script_in 注）；
        // release（打包）＝resource 优先。
        !cfg!(debug_assertions),
    );
    let node =
        crate::agent::executable_for(&crate::agent::AgentBackend::Mock, |k| std::env::var(k).ok());
    let mcp_bridge = crate::agent::mcp_server_path(app)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    // RT-27①：sidecar 里的 mcp-server.cjs 也走本进程实例管（同工程双窗卡归本窗）
    // 本机信任域①：管名带每进程 nonce——nonce 缺席＝桥没起＝sidecar 无桥档（与 mcp_bridge 缺席同档）
    let mcp_pipe =
        crate::mcpserver::pipe_name_for_instance(&root.to_string_lossy(), std::process::id())
            .unwrap_or_default();
    // R14（15 号档）：verilogViz.agent.allowShell（.vscode/settings.json——protocol::get_config 同
    // 一颗主人，sys.exec 的 T3 闸同款读法）开了才经 --allow-shell 放行注入档的 bash；默认关＝
    // sidecar 注入 bash:'ask'（每枪审批浮卡）。开关读在 sidecar 起那刻——中途翻转要等 sidecar
    // 重建（换根/崩溃/宿主重启）才生效，如实注记（⛔ 每轮重读的假话）。
    let allow_shell = crate::protocol::get_config(root)
        .get("agent")
        .and_then(|a| a.get("allowShell"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let mut sidecar = Command::new(&node);
    sidecar
        .env_remove("VV_OC_API_KEY")
        .env_remove("VV_OC_BASE_URL")
        .env_remove("VV_OC_MODEL");
    if !connection.api_key.is_empty() {
        sidecar.env("VV_OC_API_KEY", &connection.api_key);
    }
    if !connection.base_url.is_empty() {
        sidecar.env("VV_OC_BASE_URL", &connection.base_url);
    }
    if !connection.model.is_empty() {
        sidecar.env("VV_OC_MODEL", &connection.model);
    }
    // AG-H3／卷七十五：同一句老规矩——node 是 console 型 exe，打包 GUI 壳不压
    // CREATE_NO_WINDOW ＝黑窗闪驻（mcpserver.rs 两处同款在案）；尺＝tests/unit/spawnFlags.test.ts。
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        sidecar.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = sidecar
        .arg(&script)
        .arg("--cwd")
        .arg(root)
        .arg("--node")
        .arg(&node)
        .arg("--mcp-bridge")
        .arg(&mcp_bridge)
        .arg("--mcp-pipe")
        .arg(&mcp_pipe)
        .arg("--allow-shell")
        .arg(if allow_shell { "true" } else { "false" })
        .arg("--permission-mode")
        .arg(connection.permission_mode.as_deref().unwrap_or("default"))
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            format!(
                "sidecar 起不来（node={}，script={}）：{e}",
                node,
                script.to_string_lossy()
            )
        })?;
    let stdin = child.stdin.take().ok_or("sidecar stdin 管道缺席")?;
    let stdout = child.stdout.take().ok_or("sidecar stdout 管道缺席")?;
    let stderr = child.stderr.take();
    let pid = child.id();
    // 审查线 P1-1·Rust 半：sidecar 整树挂 Job Object（KILL_ON_JOB_CLOSE——exe 一死整树随收）。
    // 挂不上只降保险丝（stdin EOF 支仍在），照实记日志，⛔ 为保险丝否掉 sidecar 本身。
    #[cfg(windows)]
    let job = match assign_kill_on_close_job(&child) {
        Ok(j) => Some(j),
        Err(e) => {
            eprintln!("[vv-agent-oc] Job Object 挂不上（保险丝缺，stdin EOF 支仍在）：{e}");
            None
        }
    };
    let last_sid = std::sync::Arc::new(Mutex::new(String::new()));
    let oc_session = std::sync::Arc::new(Mutex::new(String::new()));
    let prompt_counts = std::sync::Arc::new(Mutex::new(HashMap::new()));
    let roster = std::sync::Arc::new(Mutex::new(OcRoster::default()));

    // stderr 兜底：sidecar 的 console 噪声（⛔ 上屏——真错误它自己会走 error 事件）
    if let Some(mut err) = stderr {
        std::thread::spawn(move || {
            let mut s = String::new();
            use std::io::Read;
            let _ = err.read_to_string(&mut s);
            if !s.trim().is_empty() {
                eprintln!("[vv-agent-oc] sidecar stderr: {}", s.trim());
            }
        });
    }

    // stdout 读线程：逐行 NDJSON → ready 吞（握手读数＋摘 ocSession 进单例）→ branched 改当前会话/检查点
    // → rewound 补代码面 → 空 sid 回填 last_sid（见 OcSidecar 注）→ 其余原样 emit 上屏。EOF＝sidecar 断了：清单例
    // （**按 pid 对身份**——换根重建的新单例在场时⛔ 误清）＋error 事件（下一轮 ensure 重建，⛔ 静默重启）。
    let app2 = app.clone();
    let last_sid_reader = std::sync::Arc::clone(&last_sid);
    let oc_session_reader = std::sync::Arc::clone(&oc_session);
    let roster_reader = std::sync::Arc::clone(&roster);
    let root_reader = root.to_path_buf();
    std::thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            let line = match line {
                Ok(l) => l,
                Err(_) => break,
            };
            let t = line.trim();
            if t.is_empty() {
                continue;
            }
            match serde_json::from_str::<Value>(t) {
                Ok(mut e) => {
                    let etype = e
                        .get("type")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if matches!(etype.as_str(), "thread-fork-ack" | "thread-delete-ack") {
                        settle_thread_mutation_ack(pid, &root_reader, &e);
                        eprintln!("[vv-agent-oc] {}", t);
                        continue;
                    }
                    if !should_forward(&etype) {
                        // ready 握手：ocSession 摘进单例（检查点名册的「会话已断」判定数据源）
                        if etype == "ready" {
                            if let Some(id) = e.get("ocSession").and_then(|v| v.as_str()) {
                                *oc_session_reader.lock().unwrap_or_else(|p| p.into_inner()) =
                                    id.to_string();
                            }
                            // 块④：名册段摘进缓存＋推面板（datalist 现读——推送让「sidecar
                            // 后于面板起」的常态拿到名册；agent_oc_models 管「面板后开」的补握）。
                            // 老 sidecar 不带这段＝空名册（serde default），⛔ 当错误喊；
                            // R12：形状坏＝modelsError 如实带原因（⛔ 与缺席同折）。
                            let r = roster_from_ready(&e);
                            *roster_reader.lock().unwrap_or_else(|p| p.into_inner()) = r.clone();
                            let _ = app2.emit("vvh-message", serde_json::json!({
                                "vvh": "push", "op": "agentModels",
                                "models": r.models, "defaultModel": r.default_model, "modelsError": r.models_error,
                            }));
                            // R25（15 号档·重启断层）：ready 行带 server 现存用户消息数 ⇒ 回拨
                            // prompt_count（重启归零＝撞号源——检查点 user_ordinal/revert 定位都
                            // 指错）。pid 对上才动（别家单例的账 ⛔ 碰）；缺席＝不动（老 sidecar
                            // 兼容）。
                            if let Some(n) = prompt_count_from_ready(&e) {
                                let ready_session = e
                                    .get("ocSession")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("")
                                    .to_string();
                                if let Ok(mut g) = OC.lock() {
                                    if let Some(s) = g.as_mut() {
                                        if s.child.id() == pid && !ready_session.is_empty() {
                                            s.prompt_counts
                                                .lock()
                                                .unwrap_or_else(|p| p.into_inner())
                                                .insert(ready_session, n);
                                        }
                                    }
                                }
                            }
                        }
                        if etype == "session-ready" {
                            let sid = e
                                .get("sessionId")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let oc = e
                                .get("ocSessionId")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let local_thread = e
                                .get("localThreadId")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            let count = prompt_count_from_ready(&e).unwrap_or(0);
                            if oc.is_empty() {
                                prepare_ack_cancel(&sid);
                                let _ = app2.emit("vvh-message", serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                                    "sessionId": sid, "type": "error", "message": "opencode 会话回包里没有模型会话 id",
                                }}));
                            } else {
                                if let Ok(mut g) = OC.lock() {
                                    if let Some(s) = g.as_mut() {
                                        if s.child.id() == pid {
                                            *s.oc_session
                                                .lock()
                                                .unwrap_or_else(|p| p.into_inner()) = oc.clone();
                                            s.prompt_counts
                                                .lock()
                                                .unwrap_or_else(|p| p.into_inner())
                                                .insert(oc.clone(), count);
                                        }
                                    }
                                }
                                let _ = app2.emit("vvh-message", serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                                    "sessionId": sid, "localThreadId": local_thread, "ocSessionId": oc,
                                    "type": "session-bound",
                                }}));
                                prepare_ack_complete(
                                    &sid,
                                    OcPrepared {
                                        oc_session: oc,
                                        user_message_count: count,
                                    },
                                );
                            }
                            eprintln!("[vv-agent-oc] {}", t);
                            continue;
                        }
                        if etype == "abort-ack" {
                            let target = e.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
                            if e.get("stopped").and_then(|v| v.as_bool()).unwrap_or(false) {
                                abort_ack_complete(target);
                            } else {
                                abort_ack_cancel(target);
                            }
                        } else if etype == "abort-failed" {
                            abort_ack_cancel(
                                e.get("sessionId").and_then(|v| v.as_str()).unwrap_or(""),
                            );
                        }
                        eprintln!("[vv-agent-oc] {}", t);
                        continue;
                    }
                    // branched＝fork 已建立：新会话从目标用户消息之前开始，prompt_count 回到 ordinal-1。
                    // 只改当前这颗 pid 的单例账；检查点改绑失败⛔ 反称分支失败（server 侧分支已经存在）。
                    if etype == "branched" {
                        let old_session = e
                            .get("ocSessionId")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let new_session = e
                            .get("newOcSessionId")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let user_ord = e.get("userOrdinal").and_then(|v| v.as_u64()).unwrap_or(0);
                        if !new_session.is_empty() {
                            if let Ok(mut g) = OC.lock() {
                                if let Some(s) = g.as_mut() {
                                    let current_session =
                                        s.oc_session.lock().unwrap_or_else(|p| p.into_inner());
                                    if s.child.id() == pid
                                        && branched_session_matches(&current_session, &old_session)
                                    {
                                        drop(current_session);
                                        *s.oc_session.lock().unwrap_or_else(|p| p.into_inner()) =
                                            new_session.clone();
                                        s.prompt_counts
                                            .lock()
                                            .unwrap_or_else(|p| p.into_inner())
                                            .insert(
                                                new_session.clone(),
                                                user_ord.saturating_sub(1),
                                            );
                                    }
                                }
                            }
                        }
                        if let Err(err) = crate::agent_checkpoint::rebind_checkpoints_for_fork(
                            &root_reader,
                            &old_session,
                            &new_session,
                            user_ord,
                        ) {
                            eprintln!("[vv-agent-oc] 分支已建立（{old_session} → {new_session}），但检查点会话改绑失败：{err}；分支本身仍然有效");
                        }
                    }
                    // rewound＝会话回滚落定（批②第二块）：先补挂账的代码恢复（恢复必须排在
                    // revert 之后——opencode 会连带还原文件），回拨 prompt_count，再合并事件上屏。
                    if etype == "rewound" {
                        let user_ord = e.get("userOrdinal").and_then(|v| v.as_u64()).unwrap_or(0);
                        // 审查线 P1-2：挂账按号认领——rewound 的 cpId 对不上⛔ 冒领（留槽等它自己的落定）
                        let ev_cp = e.get("cpId").and_then(|v| v.as_u64()).unwrap_or(0);
                        let pend = {
                            let mut slot =
                                PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner());
                            let hit = pending_take_if_match(&mut slot, ev_cp);
                            if hit.is_none() {
                                if let Some(p) = slot.as_ref() {
                                    eprintln!("[vv-agent-oc] rewound #{ev_cp} 对不上挂账 #{}——留槽等它自己的落定（⛔ 冒领）", p.cp_id);
                                }
                            }
                            hit
                        };
                        if let Some(p) = pend {
                            // R669：空树＝非 git 工程的“仅会话”——OpenCode 没有文件快照可还原，
                            // revert 只退消息，代码面本来就没动。⛔ 再调 restore_from_tree("") 报假失败。
                            if !p.tree.is_empty() {
                                match crate::agent_checkpoint::restore_from_tree(&p.root, &p.tree) {
                                    Ok(rep) => {
                                        e["code"] = serde_json::json!({ "restored": rep.restored, "removed": rep.removed });
                                        // R20（zcode-found 15 号档）：both 档＝代码面真回滚 ⇒ `.vv/undo-edit`
                                        // 撤销包台账一并清——包在 .vv 里双道排除（is_vv_internal），rewind 后
                                        // 原样留盘＝stale 判据「包不在」说谎，回滚态×撤销态杂交盘面。
                                        // session 档（T0 盖回现文）代码面净不动＝包仍连贯，不清。
                                        if p.rewinds_code {
                                            crate::snapshots::consume_undo_edit(&p.root);
                                        }
                                    }
                                    Err(err) => {
                                        // R19（15 号档·回滚面）：⛔ 裸 err 透传——半盖既不是「没动成」
                                        // 也不是「回滚完成」，且点头前现文的退路锚要点名（both＝保全名册项／
                                        // session＝挂账树 T0）。
                                        e["codeError"] = Value::String(reader_restore_error_face(
                                            err, &p.safety, &p.tree,
                                        ));
                                    }
                                }
                            }
                        }
                        let rewound_session = e
                            .get("ocSessionId")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        if let Ok(mut g) = OC.lock() {
                            if let Some(s) = g.as_mut() {
                                if s.child.id() == pid && !rewound_session.is_empty() {
                                    s.prompt_counts
                                        .lock()
                                        .unwrap_or_else(|p| p.into_inner())
                                        .insert(rewound_session, user_ord.saturating_sub(1));
                                }
                            }
                        }
                        let _ = app2.emit(
                            "vvh-message",
                            serde_json::json!({ "vvh": "push", "op": "agent", "event": e }),
                        );
                        continue;
                    }
                    // revert 失败：挂账按号清掉（⛔ 留到下一次 rewound 误补一枪；cpId 对不上＝别家的账不动）
                    if etype == "error"
                        && e.get("context").and_then(|v| v.as_str()) == Some("revert")
                    {
                        let ev_cp = e.get("cpId").and_then(|v| v.as_u64()).unwrap_or(0);
                        let mut slot = PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner());
                        if slot.as_ref().map(|p| p.cp_id) == Some(ev_cp) {
                            slot.take();
                        }
                    }
                    // 空 sid 回填（sidecar 启动期错误的天然形状——见 OcSidecar::last_sid 注）
                    let sid_empty = e
                        .get("sessionId")
                        .and_then(|v| v.as_str())
                        .map(|s| s.is_empty())
                        .unwrap_or(true);
                    if sid_empty {
                        let cur = last_sid_reader
                            .lock()
                            .unwrap_or_else(|p| p.into_inner())
                            .clone();
                        if let Some(obj) = e.as_object_mut() {
                            obj.insert("sessionId".to_string(), Value::String(cur));
                        }
                    }
                    if matches!(etype.as_str(), "done" | "error") {
                        if let Some(target) = e.get("sessionId").and_then(|v| v.as_str()) {
                            oc_run_finish(target);
                        }
                    }
                    let _ = app2.emit(
                        "vvh-message",
                        serde_json::json!({ "vvh": "push", "op": "agent", "event": e }),
                    );
                }
                Err(_) => {
                    let mut cut = t.len().min(200); // R460：字符边界回退（CJK 行 200 落进多字节码点中间＝panic）
                    while cut > 0 && !t.is_char_boundary(cut) {
                        cut -= 1;
                    }
                    eprintln!("[vv-agent-oc] sidecar 坏行（截 200 字节）: {}", &t[..cut]);
                }
            }
        }
        oc_run_finish_pid(pid);
        thread_ack_cancel_pid(pid);
        // R499：报丧只由「尸检时单例还挂这具 pid」的读线程发——换根让位（retire 先摘
        // 后杀）与新单例已顶上（崩溃后 ensure 先重建）都不报：预期内断连报「连接中断」
        // ＝往刚清过场的面板塞噪声。
        let mut was_holder = false;
        if let Ok(mut guard) = OC.lock() {
            if guard.as_ref().map(|s| s.child.id()) == Some(pid) {
                *guard = None;
                was_holder = true;
            }
        }
        if was_holder {
            let last = last_sid_reader
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .clone();
            let _ = app2.emit(
                "vvh-message",
                serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                    "sessionId": last, "type": "error",
                    "message": "opencode sidecar 连接中断——下一轮会重新拉起（本轮上下文随进程丢失）",
                }}),
            );
        }
    });

    Ok(OcSidecar {
        child,
        stdin,
        #[cfg(windows)]
        _job: job,
        root: root.to_path_buf(),
        connection: connection.clone(),
        last_sid,
        oc_session,
        prompt_counts,
        roster,
    })
}

/// ensure 单例：在场且活着、同根且连接配置未变 ⇒ 复用；否则先收旧树再重建。
fn ensure(app: &AppHandle, root: &Path) -> Result<(), String> {
    let connection = OC
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .as_ref()
        .map(|s| s.connection.clone())
        .unwrap_or_default();
    ensure_with_connection(app, root, &connection)
}

fn ensure_with_connection(
    app: &AppHandle,
    root: &Path,
    connection: &OcConnection,
) -> Result<(), String> {
    let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(s) = guard.as_mut() {
        let alive = matches!(s.child.try_wait(), Ok(None));
        if alive && s.root == root && s.connection == *connection {
            return Ok(());
        }
        if alive {
            #[cfg(windows)]
            let had_job = s._job.is_some();
            #[cfg(windows)]
            let tree_dead = match s._job.take() {
                Some(job) => job.terminate_tree_and_wait(3000),
                None => false,
            };
            let _ = s.child.kill();
            let _ = s.child.wait();
            #[cfg(windows)]
            if had_job && !tree_dead {
                eprintln!("[vv-agent-oc] 重建 sidecar：整树未等死（Job 超时）——kill node 兜底，残树由 KILL_ON_JOB_CLOSE 收尾");
            }
        }
        *guard = None;
    }
    *guard = Some(spawn_sidecar(app, root, connection)?);
    // r428 实锤：spawn ≠ ready——ready 握手行（ocSession）要几百 ms 后才到读线程。若不等它，
    // 紧随其后的名册记账（run 的检查点段）读到的 oc_session 恒为空串 ⇒ 名册的 sessionAlive
    // 恒 false＝「会话断」假报（直驱探针证过 resume 链本身是通的）。等 ready 摘入再交还：
    // 帽 15s（GLM 名册现读有 4s 帽在 ready 前）；sidecar 早退/超时照交还——发话权比记账重要
    // （影子/名册失败的先例口径），那时 oc_session 空串＝「会话断」是实话。
    {
        let oc = guard.as_ref().unwrap().oc_session.clone();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(15);
        while std::time::Instant::now() < deadline {
            if !oc.lock().unwrap_or_else(|p| p.into_inner()).is_empty() {
                break;
            }
            let dead = guard
                .as_mut()
                .map(|s| matches!(s.child.try_wait(), Ok(Some(_))))
                .unwrap_or(true);
            if dead {
                break;
            } // 早退＝ready 永不到，空等不如直说（调用方拿到的是 spawn 失败之外的那支）
            drop(guard);
            std::thread::sleep(std::time::Duration::from_millis(100));
            guard = OC.lock().unwrap_or_else(|p| p.into_inner());
        }
    }
    Ok(())
}

/// R499／R498-B 后半：换根收尾——旧根的 opencode sidecar 让位。真机 A/B（r499 杀树
/// 前后对照）：旧根目录删不掉的第二颗持柄者就是这颗长驻 sidecar 的进程树（树死柄放；
/// cwd／fs.watch 两说已机制证排除，归因详见 46 号档）。「换根后旧 sidecar 必须重建」
/// 是既有裁断（见 OcSidecar::root 注），ensure 只是惰性重建（下一轮发话才杀旧）——这里
/// 把收树提前到换根当场：同根（A→B→A 中途没发过话）不作废；异根整树点名收＋等树死，
/// 旧根的柄当场放干净。单例先摘再杀：EOF 读线程按 pid 对身份报丧，摘空 ⇒ 预期内断连
/// ⛔ 上屏（线程已被换根清场，报「连接中断」＝往新根面板塞噪声）。
pub fn retire_sidecar_if_root_differs(new_root: &Path) {
    let victim = {
        let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
        match guard.take() {
            Some(s) if s.root == new_root => {
                *guard = Some(s); // 同根：这颗会话还作数，不作废
                None
            }
            other => other,
        }
    };
    if let Some(mut s) = victim {
        // 收树序：先 Job 点名整树（opencode 孙辈在内——node 死了它们还押着旧根），
        // 等 Job 信号＝全树退净；Job 挂不上（保险丝缺）或超时＝kill 兜底＋照实记，
        // ⛔ 卡死换根链。杀完等尸身冷（wait）——柄落了地，旧根目录才真删得掉。
        #[cfg(windows)]
        let tree_dead = match &s._job {
            Some(job) => job.terminate_tree_and_wait(3000),
            None => false,
        };
        let _ = s.child.kill();
        let _ = s.child.wait();
        #[cfg(windows)]
        if !tree_dead {
            eprintln!("[vv-agent-oc] 换根收 sidecar：整树未等死（Job 缺或超时）——kill node 兜底，残树由 KILL_ON_JOB_CLOSE 收尾");
        }
    }
}

/// 写一行命令进 sidecar stdin；写失败＝清单例（下轮重建）＋错句交调用方上屏。
fn write_locked(guard: &mut Option<OcSidecar>, line: &str) -> Result<(), String> {
    let s = guard.as_mut().ok_or("sidecar 未在跑（先发起一轮对话）")?;
    if let Err(e) = s
        .stdin
        .write_all(line.as_bytes())
        .and_then(|_| s.stdin.flush())
    {
        *guard = None;
        return Err(format!("sidecar stdin 写失败（进程可能已退）：{e}"));
    }
    Ok(())
}

fn write_line(app: &AppHandle, root: &Path, line: &str) -> Result<(), String> {
    ensure(app, root)?;
    let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
    write_locked(&mut guard, line)
}

/// 审批/abort 的写路：单例必然已在（permission 事件就是这颗 sidecar 发来的）⇒ ⛔ ensure
/// （ensure 要工程根，而根的正本在 protocol.rs 私有面——审批应答⛔ 为拿根去碰它）。
fn write_running(line: &str) -> Result<(), String> {
    let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
    write_locked(&mut guard, line)
}

#[derive(Debug)]
pub(crate) struct HostApprovalWait {
    session_id: String,
    wait_id: String,
}

fn host_approval_wait_line(session_id: &str, wait_id: &str, active: bool) -> String {
    serde_json::json!({
        "cmd": "host-approval-wait",
        "sessionId": session_id,
        "waitId": wait_id,
        "active": active,
    })
    .to_string()
        + "\n"
}

fn sidecar_running_session() -> Result<Option<String>, String> {
    let session_id = {
        let guard = OC.lock().unwrap_or_else(|p| p.into_inner());
        let Some(sidecar) = guard.as_ref() else {
            return Ok(None);
        };
        let session_id = sidecar
            .last_sid
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone();
        session_id
    };
    if session_id.is_empty() {
        return Ok(None);
    }
    let runs = OC_ACTIVE_RUNS.lock().unwrap_or_else(|p| p.into_inner());
    let running = runs.get(&session_id).is_some_and(|run| {
        *run.phase.lock().unwrap_or_else(|p| p.into_inner()) == OcRunPhase::Running
    });
    Ok(running.then_some(session_id))
}

pub(crate) fn begin_host_approval_wait(wait_id: &str) -> Result<Option<HostApprovalWait>, String> {
    let Some(session_id) = sidecar_running_session()? else {
        return Ok(None);
    };
    write_running(&host_approval_wait_line(&session_id, wait_id, true))?;
    Ok(Some(HostApprovalWait {
        session_id,
        wait_id: wait_id.to_string(),
    }))
}

pub(crate) fn end_host_approval_wait(wait: &HostApprovalWait) -> Result<(), String> {
    write_running(&host_approval_wait_line(
        &wait.session_id,
        &wait.wait_id,
        false,
    ))
}

/// 块⑤：context 注「最近改动」段（纯函数）：stat 空/缺席＝原样交回（段缺席＝诚实，⛔ 编「无改动」）。
pub fn with_recent_changes(mut ctx: Value, stat: Option<&str>) -> Value {
    if let Some(s) = stat {
        if !s.trim().is_empty() {
            ctx["recentChanges"] = Value::String(s.to_string());
        }
    }
    ctx
}

/// agent.rs 的 Opencode 臂入口：每轮 prompt＝ensure＋**记检查点**＋写一行（⛔ 阻塞 RPC——与 agent::run 同款 detach）。
/// 批②第二块：检查点必须抢在这轮发话**之前**落（影子罩的是「这轮之前的工作树」——agent 的
/// 编辑与 bash 的副作用都在其后）。影子/名册失败**不拦发话**（发话的权利比记账重要），
/// 但 why 记进名册＋日志喊出来（⛔ 静默——回滚时才说没有检查点＝迟到的谎）。
/// 块⑤：`args.context`（前端工作现场：当前文件/选区/工程树）在场 ⇒ 影子落定后补「最近改动」
/// 段（上一颗带 sha 检查点 → 新影子＝上一轮净账）随行；缺席（前端开关关）＝原样发——
/// 开关的唯一主人在前端（⛔ 这里硬塞＝用户关了还被带数据）。
/// R11（15 号档·竞态）：ordinal 预占＝读数＋进一＋last_sid 认领一把锁一步（旧形取数与进一
/// 分两次取锁、中间夹秒级 shadow_commit ⇒ 双轮落窗＝同 ordinal 两颗检查点＋last_sid 后写盖
/// 先写＝空 sid 事件回填错窗串窗）。预占步本体是纯函数（供单测），锁纪律由源码钉钉住。
fn reserve_ordinal(prompt_count: u64, last_sid: &mut String, sid: &str) -> u64 {
    let ord = prompt_count + 1;
    *last_sid = sid.to_string();
    ord
}

fn await_prepare(run: &OcActiveRun, ack: &OcPrepareAck) -> Result<OcPrepared, String> {
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(60);
    loop {
        if run.cancelled.load(std::sync::atomic::Ordering::SeqCst) {
            return Err("已停止".to_string());
        }
        let left = deadline.saturating_duration_since(std::time::Instant::now());
        if left.is_zero() {
            return Err("opencode 模型会话准备超时".to_string());
        }
        match ack
            .rx
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .recv_timeout(left)
        {
            Ok(result) => return result,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                return Err("opencode 模型会话准备超时".to_string())
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                return Err("opencode 模型会话准备通道已断开".to_string())
            }
        }
    }
}

pub fn run(app: AppHandle, cwd: PathBuf, args: Value, config: crate::agent::AgentConfig) {
    let connection = OcConnection::from_config(&config);
    let session_id = args
        .get("sessionId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let local_thread_id = args
        .get("localThreadId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let session_mode = match args
        .get("sessionMode")
        .and_then(|v| v.as_str())
        .unwrap_or("latest")
    {
        mode @ ("new" | "resume" | "latest") => mode.to_string(),
        _ => "latest".to_string(),
    };
    let target_session = args
        .get("ocSessionId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let prompt = args
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let active_run = oc_run_insert(&session_id);
    // 面板模型框的那颗（agent.rs 注入；空＝sidecar 走它自己的解析序）
    let model = args
        .get("ocModel")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    // 块⑤：工作现场整颗透传（⛔ 逐字段摘——字段表的主人是 agentContext.ts/formatContextBlock）
    let context = args.get("context").cloned().filter(|v| v.is_object());
    std::thread::spawn(move || {
        let mut abort_guard = AbortRunGuard {
            session_id: session_id.clone(),
            run: active_run.clone(),
            armed: true,
        };
        let mut cmd =
            serde_json::json!({ "cmd": "prompt", "sessionId": session_id, "text": prompt });
        if !model.is_empty() {
            cmd["model"] = Value::String(model);
        }
        // 检查点在发话前落：ensure（sidecar 起来才有 oc_session）→ 名册记账 → 写 prompt
        if let Err(e) = ensure_with_connection(&app, &cwd, &connection) {
            if active_run
                .cancelled
                .load(std::sync::atomic::Ordering::SeqCst)
            {
                abort_ack_complete(&session_id);
            } else {
                abort_ack_cancel(&session_id);
                let _ = app.emit(
                    "vvh-message",
                    serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                        "sessionId": session_id, "type": "error", "message": e,
                    }}),
                );
            }
            return;
        }
        let pid = OC
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
            .map(|s| s.child.id())
            .unwrap_or(0);
        active_run
            .pid
            .store(pid, std::sync::atomic::Ordering::Relaxed);
        if active_run
            .cancelled
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            abort_ack_complete(&session_id);
            return;
        }
        let mut prepare = serde_json::json!({
            "cmd": "prepare", "sessionId": session_id, "localThreadId": local_thread_id,
            "sessionMode": session_mode,
        });
        if !target_session.is_empty() {
            prepare["ocSessionId"] = serde_json::json!(target_session);
        }
        let preparing = {
            let mut phase = active_run.phase.lock().unwrap_or_else(|p| p.into_inner());
            if *phase != OcRunPhase::Starting
                || active_run
                    .cancelled
                    .load(std::sync::atomic::Ordering::SeqCst)
            {
                false
            } else {
                *phase = OcRunPhase::Writing;
                true
            }
        };
        if !preparing {
            abort_ack_complete(&session_id);
            return;
        }
        let prepare_ack = prepare_ack_insert(&session_id);
        if let Err(e) = write_line(&app, &cwd, &(prepare.to_string() + "\n")) {
            prepare_ack_cancel(&session_id);
            *active_run.phase.lock().unwrap_or_else(|p| p.into_inner()) = OcRunPhase::Finished;
            if active_run
                .cancelled
                .load(std::sync::atomic::Ordering::SeqCst)
            {
                abort_ack_complete(&session_id);
            } else {
                abort_ack_cancel(&session_id);
                let _ = app.emit(
                    "vvh-message",
                    serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                        "sessionId": session_id, "type": "error", "message": e,
                    }}),
                );
            }
            return;
        }
        let prepare_cancelled = {
            let mut phase = active_run.phase.lock().unwrap_or_else(|p| p.into_inner());
            *phase = OcRunPhase::Preparing;
            active_run
                .cancelled
                .load(std::sync::atomic::Ordering::SeqCst)
        };
        if prepare_cancelled {
            let _ = oc_send_abort(&active_run, &session_id);
            abort_ack_complete(&session_id);
            return;
        }
        let prepared = match await_prepare(&active_run, &prepare_ack) {
            Ok(prepared) => prepared,
            Err(e) => {
                prepare_ack_cancel(&session_id);
                if active_run
                    .cancelled
                    .load(std::sync::atomic::Ordering::SeqCst)
                {
                    abort_ack_complete(&session_id);
                } else {
                    let _ = oc_send_abort(&active_run, &session_id);
                    abort_ack_cancel(&session_id);
                    if e.contains("超时") || e.contains("断开") {
                        let _ = app.emit(
                            "vvh-message",
                            serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                                "sessionId": session_id, "type": "error", "message": e,
                            }}),
                        );
                    }
                }
                return;
            }
        };
        if active_run
            .cancelled
            .load(std::sync::atomic::Ordering::SeqCst)
        {
            let _ = oc_send_abort(&active_run, &session_id);
            abort_ack_complete(&session_id);
            return;
        }
        *active_run.phase.lock().unwrap_or_else(|p| p.into_inner()) = OcRunPhase::Writing;
        cmd["ocSessionId"] = Value::String(prepared.oc_session.clone());
        // 块⑤：diff 两端（上一颗带 sha 检查点 → 这轮新影子）顺手带出检查点块
        let mut diff_pair: Option<(String, String)> = None;
        {
            // R11（15 号档·竞态）：ordinal 预占＝**读数＋进一＋last_sid 认领一把锁一步**
            // （claim_pending_restore「查空＋占位一步」同款纪律）。旧形取数（只读 +1）与进一
            // （写成功后 `+= 1`）分两次取锁、中间夹秒级 shadow_commit（git 全仓 add）⇒ 双轮
            // 落窗＝同 ordinal 两颗检查点＋last_sid 后写盖先写（空 sid 事件回填错窗＝前端按
            // sid 过滤串窗）。预占压在慢工之前；写失败＝write_locked 清单例，烧掉的号随实例
            // 一起走（下一轮 ensure 重建、计数归零——不残留漂移）。
            let (oc_session, user_ordinal) = {
                let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
                match guard.as_mut() {
                    Some(s) => {
                        let mut counts = s.prompt_counts.lock().unwrap_or_else(|p| p.into_inner());
                        let count = counts
                            .get(&prepared.oc_session)
                            .copied()
                            .unwrap_or(prepared.user_message_count);
                        let mut lsid = s.last_sid.lock().unwrap_or_else(|p| p.into_inner());
                        let ord = reserve_ordinal(count, &mut *lsid, &session_id);
                        counts.insert(prepared.oc_session.clone(), ord);
                        (prepared.oc_session.clone(), ord)
                    }
                    None => (prepared.oc_session.clone(), prepared.user_message_count + 1),
                }
            };
            let list = crate::agent_checkpoint::load_checkpoints(&cwd);
            let id = crate::agent_checkpoint::next_id(&list);
            // 「最近改动」的旧端＝名册里最近一颗**带 sha** 的检查点（首条消息＝无对＝段照实缺席）
            let prev_sha = list
                .iter()
                .rev()
                .filter(|c| c.oc_session == oc_session)
                .filter(|c| c.user_ordinal < user_ordinal)
                .find_map(|c| c.sha.clone());
            let (sha, why) = match crate::agent_checkpoint::shadow_commit(
                &cwd,
                &format!("vv-agent checkpoint #{id}"),
            ) {
                Ok(s) => (Some(s), None),
                Err(e) => {
                    eprintln!("[vv-agent-oc] 检查点影子没落成（名册照记、发话照发）：{e}");
                    (None, Some(e.chars().take(160).collect()))
                }
            };
            if let (Some(p), Some(n)) = (prev_sha, sha.clone()) {
                diff_pair = Some((p, n));
            }
            let cp = crate::agent_checkpoint::Checkpoint {
                id,
                user_ordinal,
                oc_session,
                sha,
                why,
                at: std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0),
                prompt: prompt.chars().take(80).collect(),
            };
            if let Err(e) = crate::agent_checkpoint::append_checkpoint(&cwd, cp) {
                eprintln!("[vv-agent-oc] 检查点名册没记下（发话照发）：{e}");
            }
        }
        // 块⑤：context 在场 ⇒ 注「最近改动」段（diff 算炸＝照发、段缺席＋日志喊——⛔ 拦发话）
        if let Some(ctx) = context {
            let stat = match &diff_pair {
                Some((p, n)) => match crate::agent_checkpoint::shadow_diff_stat(&cwd, p, n) {
                    Ok(s) => Some(s),
                    Err(e) => {
                        eprintln!(
                            "[vv-agent-oc] 最近改动 diff 没算成（context 照发、段缺席）：{e}"
                        );
                        None
                    }
                },
                None => None,
            };
            cmd["context"] = with_recent_changes(ctx, stat.as_deref());
        }
        let should_write = {
            let mut phase = active_run.phase.lock().unwrap_or_else(|p| p.into_inner());
            *phase == OcRunPhase::Writing
                && !active_run
                    .cancelled
                    .load(std::sync::atomic::Ordering::SeqCst)
        };
        if !should_write {
            let _ = oc_send_abort(&active_run, &session_id);
            abort_ack_complete(&session_id);
            return;
        }
        let line = cmd.to_string() + "\n";
        if let Err(e) = write_line(&app, &cwd, &line) {
            *active_run.phase.lock().unwrap_or_else(|p| p.into_inner()) = OcRunPhase::Finished;
            let _ = oc_send_abort(&active_run, &session_id);
            if active_run
                .cancelled
                .load(std::sync::atomic::Ordering::SeqCst)
            {
                abort_ack_complete(&session_id);
            } else {
                abort_ack_cancel(&session_id);
                let _ = app.emit(
                    "vvh-message",
                    serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                        "sessionId": session_id, "type": "error", "message": e,
                    }}),
                );
            }
            return;
        }
        let send_abort = {
            let mut phase = active_run.phase.lock().unwrap_or_else(|p| p.into_inner());
            *phase = OcRunPhase::Running;
            active_run
                .cancelled
                .load(std::sync::atomic::Ordering::SeqCst)
        };
        if send_abort {
            if let Err(e) = oc_send_abort(&active_run, &session_id) {
                abort_ack_cancel(&session_id);
                let _ = app.emit(
                    "vvh-message",
                    serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                        "sessionId": session_id, "type": "error", "message": e,
                    }}),
                );
            }
        }
        abort_guard.armed = false;
        // R11：ordinal 与 last_sid 已在预占步一步拿下（写成功后无二次进一——旧形 `+= 1` 是撞号源）。
    });
}

/// tauri command：审批应答（浮卡按钮 → desktop.ts invoke）。response ∈ once/always/reject。
/// ⛔ 校验档位拼写——拼错原样递给 sidecar，server 拒单会比静默收下更容易找。
#[tauri::command]
pub fn agent_oc_reply(
    _app: AppHandle,
    approval_id: String,
    response: String,
    oc_session_id: Option<String>,
) -> Result<(), String> {
    if !["once", "always", "reject"].contains(&response.as_str()) {
        return Err(format!(
            "agent_oc_reply：response 只认 once/always/reject，交回的是 {response}"
        ));
    }
    let mut command = serde_json::json!({
        "cmd": "permission",
        "permissionId": approval_id,
        "response": response,
    });
    if let Some(id) = oc_session_id.filter(|id| !id.is_empty()) {
        command["ocSessionId"] = serde_json::json!(id);
    }
    let line = command.to_string() + "\n";
    write_running(&line)
}

struct AbortRunGuard {
    session_id: String,
    run: Arc<OcActiveRun>,
    armed: bool,
}

impl Drop for AbortRunGuard {
    fn drop(&mut self) {
        if self.armed && oc_run_remove(&self.session_id, &self.run) {
            *self.run.phase.lock().unwrap_or_else(|p| p.into_inner()) = OcRunPhase::Finished;
            abort_ack_cancel(&self.session_id);
            prepare_ack_cancel(&self.session_id);
        }
    }
}

/// tauri command：停止指定轮次。opencode 等 sidecar 的 abort-ack；直接臂交回进程注册表。
/// 回 false＝没找到/没杀成，调用方不得把「已脱订阅」说成「进程已停」。
#[tauri::command]
pub fn agent_oc_abort(_app: AppHandle, session_id: String) -> Result<bool, String> {
    if session_id.trim().is_empty() {
        return Ok(false);
    }
    if crate::agent::abort_run(&session_id) {
        return Ok(true);
    }
    abort_oc_session(&session_id)
}

#[tauri::command]
pub fn agent_oc_run_state(session_id: Option<String>) -> Result<&'static str, String> {
    let wanted = session_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty());
    if crate::agent::has_active_run(wanted) {
        return Ok("active");
    }
    let runs = OC_ACTIVE_RUNS.lock().unwrap_or_else(|p| p.into_inner());
    let active = runs.iter().any(|(id, run)| {
        wanted.map_or(true, |wanted| wanted == id)
            && *run.phase.lock().unwrap_or_else(|p| p.into_inner()) != OcRunPhase::Finished
    });
    Ok(if active { "active" } else { "clear" })
}

fn abort_oc_session(session_id: &str) -> Result<bool, String> {
    let run = OC_ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .get(session_id)
        .cloned();
    let Some(run) = run else { return Ok(false) };
    run.cancelled
        .store(true, std::sync::atomic::Ordering::SeqCst);
    let ack = abort_ack_insert(session_id);
    let phase = *run.phase.lock().unwrap_or_else(|p| p.into_inner());
    if phase == OcRunPhase::Finished {
        abort_ack_cancel(session_id);
        return Ok(false);
    }
    if matches!(phase, OcRunPhase::Preparing | OcRunPhase::Running) {
        if let Err(e) = oc_send_abort(&run, session_id) {
            abort_ack_cancel(session_id);
            return Err(e);
        }
    }
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(15);
    loop {
        let left = deadline.saturating_duration_since(std::time::Instant::now());
        if left.is_zero() {
            abort_ack_cancel(session_id);
            return Ok(false);
        }
        match ack
            .rx
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .recv_timeout(left)
        {
            Ok(killed) => return Ok(killed),
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                abort_ack_cancel(session_id);
                return Ok(false);
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => return Ok(false),
        }
    }
}

fn abort_line(session_id: &str) -> String {
    serde_json::json!({ "cmd": "abort", "sessionId": session_id }).to_string() + "\n"
}

/// tauri command（块④）：模型名册的**补握**——sidecar ready 时名册已推送（op:'agentModels'），
/// 但面板可能比 sidecar 后开（或推送漏在重载间隙），起手照 invoke 一次拿缓存。sidecar 没在跑
/// ＝名册还没现读过：sidecarUp=false＋全空，前端照实说「发第一条消息后现读」（⛔ 编一份）。
#[tauri::command]
pub fn agent_oc_models() -> OcModelsView {
    let guard = OC.lock().unwrap_or_else(|p| p.into_inner());
    match guard.as_ref() {
        Some(s) => {
            let r = s.roster.lock().unwrap_or_else(|p| p.into_inner()).clone();
            OcModelsView {
                models: r.models,
                default_model: r.default_model,
                models_error: r.models_error,
                sidecar_up: true,
            }
        }
        None => OcModelsView::default(),
    }
}

/// tauri command（2026-11-23 DDL 批・供应商/自定义模型配置）：连接测试——
/// 一次性 node 脚本（sidecar/test-connection.mjs）替前端 GET {base}/models。
/// 安全：key ⛔ 走 argv（进程表人人可见）——只经 stdin 递交；同步执行（tauri command
/// 跑线程池，UI ⛔ 卡）；8s 超时在脚本内 AbortSignal 兜住。缺脚本/起不来＝诚实报错，⛔ 假绿。
#[tauri::command]
pub fn agent_oc_test_connection(
    app: AppHandle,
    base_url: String,
    api_key: String,
    model: String,
) -> Value {
    use std::io::Write;
    use tauri::Manager;
    let script_dir = sidecar_script_in(
        |q| q.exists(),
        app.path().resource_dir().ok(),
        Path::new(env!("CARGO_MANIFEST_DIR")),
        !cfg!(debug_assertions),
    )
    .parent()
    .map(|p| p.to_path_buf())
    .unwrap_or_default();
    let script = script_dir.join("test-connection.mjs");
    if !script.exists() {
        return serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": "连接测试脚本不在场（sidecar/test-connection.mjs）" });
    }
    let node =
        crate::agent::executable_for(&crate::agent::AgentBackend::Mock, |k| std::env::var(k).ok());
    let mut cmd = Command::new(&node);
    cmd.arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        // 同一颗老规矩：console 型 exe 不压 CREATE_NO_WINDOW＝黑窗闪驻（spawn_sidecar／mcpserver 同款）。
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": format!("测试进程起不来：{e}") })
        }
    };
    {
        let si = match child.stdin.as_mut() {
            Some(si) => si,
            None => {
                return serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": "测试进程没有 stdin 面" })
            }
        };
        let payload = serde_json::json!({ "baseUrl": base_url, "apiKey": api_key, "model": model })
            .to_string();
        if let Err(e) = si
            .write_all(payload.as_bytes())
            .and_then(|_| si.write_all(b"\n"))
        {
            return serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": format!("递交测试参数失败：{e}") });
        }
    }
    match child.wait_with_output() {
        Ok(o) if o.status.success() => {
            let line = String::from_utf8_lossy(&o.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .to_string();
            serde_json::from_str::<Value>(&line).unwrap_or_else(|_| {
                serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": format!("测试脚本答的不是 JSON：{}", line.chars().take(120).collect::<String>()) })
            })
        }
        Ok(o) => serde_json::json!({
            "ok": false, "status": 0, "modelFound": false,
            "message": format!("测试脚本退出（{:?}）：{}", o.status.code(), String::from_utf8_lossy(&o.stderr).chars().take(160).collect::<String>()),
        }),
        Err(e) => {
            serde_json::json!({ "ok": false, "status": 0, "modelFound": false, "message": format!("等测试进程失败：{e}") })
        }
    }
}

// ── 批②第二块：checkpoint 名册与三档回滚 ─────────────────────────────────────

/// 名册一颗给前端的脸（内部 sha/ocSession 不出面——前端只要「能不能退、为什么」）。
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointView {
    pub id: u64,
    pub user_ordinal: u64,
    pub at: u64,
    pub prompt: String,
    /// 代码档可退（影子 commit 在场；false 时 why 带原因——非 git／影子失败两族）
    pub code_available: bool,
    pub why: Option<String>,
    /// 会话档可退（检查点属于当前 sidecar 的 server 会话；重启换会话＝false）
    pub session_alive: bool,
    /// sidecar 在跑否（批②第三块：不在跑时名册仍读得到——会话档按钮标题照实说
    /// 「点下现场拉起并续上」，而不是装死）
    pub sidecar_up: bool,
}

/// tauri command：检查点名册（新→旧）。`root`＝前端从 status.projectRoot 带来的工程根
/// （批②第三块：sidecar 没起时名册也读得到——sidecar 单例不在就按给的根读盘；
/// 都不给＝空名册）。session_alive 只在 sidecar 在跑且同根时可判（否则如实 false＋sidecar_up=false）。
#[tauri::command]
pub fn agent_oc_checkpoints(
    root: Option<String>,
    session_mode: Option<String>,
    oc_session_id: Option<String>,
) -> Vec<CheckpointView> {
    let (side_root, cur_oc) = {
        let guard = OC.lock().unwrap_or_else(|p| p.into_inner());
        match guard.as_ref() {
            Some(s) => (
                Some(s.root.clone()),
                s.oc_session
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .clone(),
            ),
            None => (None, String::new()),
        }
    };
    let root = root
        .map(PathBuf::from)
        .or(side_root.clone())
        .unwrap_or_else(|| PathBuf::from(""));
    if root.as_os_str().is_empty() {
        return vec![];
    }
    let sidecar_up_here = side_root.as_ref().map(|r| r == &root).unwrap_or(false);
    let target_session = oc_session_id.filter(|id| !id.is_empty());
    if session_mode.as_deref() == Some("new") && target_session.is_none() {
        return vec![];
    }
    if session_mode.as_deref() == Some("resume") && target_session.is_none() {
        return vec![];
    }
    let compare_session = target_session.clone().unwrap_or(cur_oc);
    let mut list = crate::agent_checkpoint::load_checkpoints(&root);
    if let Some(target) = &target_session {
        list.retain(|c| &c.oc_session == target);
    }
    list.sort_by(|a, b| b.id.cmp(&a.id));
    list.iter()
        .map(|c| CheckpointView {
            id: c.id,
            user_ordinal: c.user_ordinal,
            at: c.at,
            prompt: c.prompt.clone(),
            code_available: c.sha.is_some(),
            why: c.why.clone(),
            session_alive: sidecar_up_here
                && !c.oc_session.is_empty()
                && c.oc_session == compare_session,
            sidecar_up: sidecar_up_here,
        })
        .collect()
}

/// tauri command：从目标用户消息之前 fork 出新会话（Edit/Regenerate 的安全分支路）。
/// 只确保 sidecar 在场并写 fork；⛔ 占 run 槽／审批／revert／恢复文件。分支落定与检查点改绑由
/// 读线程处理 branched 事件，本命令的 Ok 仅表示命令已写入 sidecar。
#[tauri::command(async)]
pub async fn agent_oc_branch(
    app: AppHandle,
    root: Option<String>,
    local_thread_id: String,
    oc_session_id: String,
    user_ordinal: u64,
    session_id: String,
) -> Result<(), String> {
    let local_thread_id = local_thread_id.trim();
    let oc_session_id = oc_session_id.trim();
    let session_id = session_id.trim();
    if local_thread_id.is_empty() || oc_session_id.is_empty() || session_id.is_empty() {
        return Err(
            "agent_oc_branch：localThreadId／ocSessionId／sessionId 均不能为空".to_string(),
        );
    }
    if user_ordinal == 0 {
        return Err("agent_oc_branch：userOrdinal 必须大于 0".to_string());
    }
    let root = root
        .filter(|r| !r.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            OC.lock()
                .unwrap_or_else(|p| p.into_inner())
                .as_ref()
                .map(|s| s.root.clone())
        })
        .ok_or_else(|| "opencode 还没跑起来，也没给工程根——先发起一轮对话".to_string())?;
    let line = format!(
        "{}\n",
        serde_json::json!({
            "cmd": "fork",
            "sessionId": session_id,
            "localThreadId": local_thread_id,
            "ocSessionId": oc_session_id,
            "userOrdinal": user_ordinal,
        })
    );
    write_line(&app, &root, &line)
}

fn thread_mutation_root(root: Option<String>) -> Result<PathBuf, String> {
    root.filter(|r| !r.trim().is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            OC.lock()
                .unwrap_or_else(|p| p.into_inner())
                .as_ref()
                .map(|s| s.root.clone())
        })
        .ok_or_else(|| "opencode 还没跑起来，也没给工程根——先发起一轮对话".to_string())
}

fn thread_mutation_identity(
    request_id: String,
    session_id: String,
    local_thread_id: String,
    oc_session_id: String,
) -> Result<OcThreadMutationIdentity, String> {
    let identity = OcThreadMutationIdentity {
        request_id: request_id.trim().to_string(),
        session_id: session_id.trim().to_string(),
        local_thread_id: local_thread_id.trim().to_string(),
        oc_session_id: oc_session_id.trim().to_string(),
    };
    if identity.request_id.is_empty()
        || identity.session_id.is_empty()
        || identity.local_thread_id.is_empty()
        || identity.oc_session_id.is_empty()
    {
        return Err("整会话操作缺少 requestId／sessionId／localThreadId／ocSessionId".to_string());
    }
    Ok(identity)
}

fn thread_mutation_blocking(
    app: AppHandle,
    root: PathBuf,
    operation: &'static str,
    identity: OcThreadMutationIdentity,
    line: String,
) -> Result<OcThreadMutationResult, String> {
    ensure(&app, &root)?;
    let (ack, pid) = {
        let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
        let pid = guard
            .as_ref()
            .map(|s| s.child.id())
            .ok_or("sidecar 未在跑")?;
        let ack = thread_ack_insert(pid, operation, identity.clone())?;
        if let Err(err) = write_locked(&mut guard, &line) {
            thread_ack_cancel(&identity.request_id, pid, &err);
            return Err(err);
        }
        (ack, pid)
    };
    let left = ack
        .deadline
        .saturating_duration_since(std::time::Instant::now());
    let received = match ack
        .rx
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .recv_timeout(left)
    {
        Ok(result) => Ok(result),
        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
            thread_ack_cancel(
                &identity.request_id,
                pid,
                "整会话后端操作确认超时；结果可能尚未落定",
            );
            Err("整会话后端操作确认超时；结果可能尚未落定".to_string())
        }
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
            thread_ack_cancel(&identity.request_id, pid, "整会话操作回执通道已断开");
            Err("整会话操作回执通道已断开".to_string())
        }
    };
    received
}

fn thread_mutation_deadline_at() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
        + 20_000
}

/// 整线程 fork：等真实新会话 id 与检查点复制落定后才交还。
#[tauri::command(async)]
pub async fn agent_oc_fork_thread(
    app: AppHandle,
    root: Option<String>,
    request_id: String,
    session_id: String,
    local_thread_id: String,
    oc_session_id: String,
) -> Result<OcThreadMutationResult, String> {
    let identity =
        thread_mutation_identity(request_id, session_id, local_thread_id, oc_session_id)?;
    let root = thread_mutation_root(root)?;
    let line = format!(
        "{}\n",
        serde_json::json!({
            "cmd": "fork-thread",
            "requestId": identity.request_id,
            "sessionId": identity.session_id,
            "localThreadId": identity.local_thread_id,
            "ocSessionId": identity.oc_session_id,
            "deadlineAt": thread_mutation_deadline_at(),
        })
    );
    tauri::async_runtime::spawn_blocking(move || {
        thread_mutation_blocking(app, root, "thread-fork-ack", identity, line)
    })
    .await
    .map_err(|e| format!("整会话 fork 任务没跑完：{e}"))?
}

/// 整线程 delete：后端 200/404 都落定后才允许本地删除。
#[tauri::command(async)]
pub async fn agent_oc_delete_thread(
    app: AppHandle,
    root: Option<String>,
    request_id: String,
    session_id: String,
    local_thread_id: String,
    oc_session_id: String,
) -> Result<OcThreadMutationResult, String> {
    let identity =
        thread_mutation_identity(request_id, session_id, local_thread_id, oc_session_id)?;
    let root = thread_mutation_root(root)?;
    let line = format!(
        "{}\n",
        serde_json::json!({
            "cmd": "delete-thread",
            "requestId": identity.request_id,
            "sessionId": identity.session_id,
            "localThreadId": identity.local_thread_id,
            "ocSessionId": identity.oc_session_id,
            "deadlineAt": thread_mutation_deadline_at(),
        })
    );
    tauri::async_runtime::spawn_blocking(move || {
        thread_mutation_blocking(app, root, "thread-delete-ack", identity, line)
    })
    .await
    .map_err(|e| format!("整会话删除任务没跑完：{e}"))?
}

/// 回滚确认卡闸（本机信任域③，2026-11-08 指挥派单）：`agent_oc_rewind` 挂在 invoke 面上——页内
/// 任意 JS 能直调它全量盖工作树 ⇒ 动代码面之前必须过人这关。卡面事实＝现文↔检查点影子的全量
/// 差册（会动哪几颗档）＋回滚前自动保全承诺（保全落不成＝本枪拒动＝卡上那句永远真）。
/// 清单算不出＝如实拒动（⛔ 拿说不清盖什么的卡问人）；人拒/超时＝一颗档没动。两结论都落账。
/// `ask`＝生产（approval::request 的 emit 闭包）／测试（预置答案）的可测缝。
/// ⚠ facts.kind="rewind" 的**卡面句子上屏归前端线**（approvalClient.factsOf 卫兵臂＋renderApprovalFacts
/// 渲染臂＋两壳字典——移交在案；未接线前卡面落 `none` 空白支但闸本身已 fail-closed 在位）。
fn rewind_gate(
    root: &Path,
    id: u64,
    mode: &str,
    prompt: &str,
    cp_sha: &str,
    ask: &dyn Fn(&serde_json::Value) -> bool,
) -> Result<(), String> {
    let files = crate::agent_checkpoint::rewind_touch_list(root, cp_sha)
        .map_err(|e| format!("回滚确认卡的覆盖清单算不出来，本枪没动：{e}"))?;
    let n = files.len();
    // L4 清单折叠帽：卡面事实里的 files 折成前 50 颗＋省略行（大回滚＝几十颗路径全量进卡面
    // 事实＝渲染/审批流吞全量）；fileCount 恒全量真数（⛔ 把真数也折小＝卡面谎报规模）。
    let files_for_card: Vec<String> = if files.len() > 50 {
        let mut capped: Vec<String> = files.iter().take(50).cloned().collect();
        capped.push(format!("……（还有 {} 颗……）", files.len() - 50));
        capped
    } else {
        files.clone()
    };
    let facts = serde_json::json!({
        "kind": "rewind", "mode": mode, "checkpointId": id, "prompt": prompt,
        "files": files_for_card, "fileCount": n,
        "preRewindSnapshot": true,   // 回滚前现文必落自动保全（下方 shadow_commit 拒动支＝这句的兑现保证）
    });
    let t0 = std::time::Instant::now();
    let approved = ask(&facts);
    crate::audit::log(
        root,
        "agent.ocRewind",
        if approved { "approved" } else { "denied" },
        t0.elapsed().as_millis(),
        &crate::audit::trace_id(),
        &serde_json::json!({ "mode": mode, "checkpointId": id, "fileCount": n }),
        Some(if approved {
            "回滚确认卡：人点头"
        } else {
            "回滚确认卡：人拒/超时——一颗档没动"
        }),
        "desktop",
        "ui",
    );
    if !approved {
        return Err(format!(
            "回滚没获点头（第 {id} 号检查点／{mode} 档）——一颗档没动（人拒了或 9 分钟没答）"
        ));
    }
    Ok(())
}

/// R452/#220・L5（R451 审查批）：会话回滚单槽的**原子认领**——旧形查槽在批前、置槽在批后
/// （九分钟人答窗内第二枪查槽＝空照样进，两枪都批后槽被后到者覆盖，先到者的恢复树丢失＝
/// 恢复错位）。认领＝查空＋占位一步（tree 空串占位——revert 只有点头后才发，读线程在
/// 占位期没有可消费的事件）；真 tree 由批后的填充步单向补进；人拒/超时/失败＝释放回可发。
fn claim_pending_restore(id: u64, root: &Path) -> Result<(), String> {
    let mut slot = PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(p) = slot.as_ref() {
        return Err(format!(
            "上一颗会话回滚还没落定（#{}）——落定或失败后再发",
            p.cp_id
        ));
    }
    // 占位一步（tree 空串）：revert 只有点头后才发 ⇒ 读线程在占位期没有可消费的事件；
    // 真 tree 由批后的填充步按 cp_id 对号单向补进。rewinds_code 占位恒 false（真值归填充步——
    // 占位期不会有 rewound 来消费它）。
    *slot = Some(PendingRestore {
        cp_id: id,
        tree: String::new(),
        root: root.to_path_buf(),
        rewinds_code: false,
        safety: None,
    });
    Ok(())
}

/// R452/#220・L5：认领的释放（人拒/超时/失败＝占位回收，槽回到可发）。
fn release_pending_restore() {
    *PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner()) = None;
}

/// R452/#220・M3（R451 审查批）：人点头**之后**的每一张失败脸（保全落不成／名册没记下／
/// 会话边界拒／恢复落不成）都要落一颗补偿账行——旧形只落 approved，失败静默 return ⇒
/// 账面说批了、读账的人以为动了（approved 的下文断篇）。failed 行＝「这枪没动成」的诚实
/// 下文；why 进 note（人话短因，⛔ 原值）。
fn rewind_fail(root: &Path, mode: &str, id: u64, why: String) -> String {
    // 补偿账行（approved/认领的下文）：failed 行交回原错误串（调用方的 Err 面⛔ 被吃）。
    crate::audit::log(
        root,
        "agent.ocRewind",
        "failed",
        0,
        &crate::audit::trace_id(),
        &serde_json::json!({ "mode": mode, "checkpointId": id }),
        Some(&format!("回滚确认卡：人点头后没动成——{why}")),
        "desktop",
        "ui",
    );
    why
}

/// R19（zcode-found 15 号档·回滚面）：`restore_from_tree` 半途失败的诚实脸——checkout-index
/// 盖到一半失败（Windows 独占锁等）＝工作树已盖一半留盘，「没动成」话术在半盖现场是说谎
/// （半盖既不是没动也不是「回滚完成」）；且回滚前的现文保全已在名册——失败句点名它
/// （对第 N 号保全再发一次「仅代码」回滚＝一步退回点头前）。补偿账行照落（M3 纪律），
/// note 同步承认半盖（读账的人⛔ 从账上读出「没动」）。
fn rewind_half_fail(
    root: &Path,
    mode: &str,
    id: u64,
    why: String,
    safety_id: u64,
    safety_sha: &str,
) -> String {
    crate::audit::log(root, "agent.ocRewind", "failed", 0, &crate::audit::trace_id(),
        &serde_json::json!({ "mode": mode, "checkpointId": id, "safetyCheckpointId": safety_id }),
        Some(&format!("回滚确认卡：人点头后代码盖回半途失败——工作树可能已盖一半：{why}；点头前现文已保全成第 {safety_id} 号检查点（safety sha {safety_sha}），对它再发一次「仅代码」回滚＝一步退回点头前")),
        "desktop", "ui");
    format!("代码盖回半途失败——工作树可能已盖一半（不是「没动成」）：{why}。点头前的现文已保全成第 {safety_id} 号检查点（safety sha {safety_sha}）——对它再发一次「仅代码」回滚＝一步退回点头前")
}

/// tauri command：三档回滚。`mode` ∈ session（仅会话）／code（仅代码）／both（两者）。
///  · 仅代码＝同步恢复（工作树盖回检查点影子），结果随 rewound 事件上屏＋返回值报数；
///  · 仅会话／两者＝先挂账（PENDING_RESTORE）再发 revert——恢复必须排在 revert **之后**
///    （opencode 会连带还原文件），落定由读线程合并 rewound 事件上屏，所以返回值是「已发出」。
/// 仅会话的挂账树＝现捕 T0（保现文）；两者的挂账树＝检查点影子 sha。
/// 批②第三块：`root` 由前端带（status.projectRoot）；会话档需要 sidecar 时**现场拉起**
/// （ensure——sidecar 启动即从 opencode 磁盘存储续上同一会话，重启后回滚照样成立）。
#[tauri::command(async)]
pub async fn agent_oc_rewind(
    app: AppHandle,
    root: Option<String>,
    id: u64,
    mode: String,
    session_mode: Option<String>,
    oc_session_id: Option<String>,
    local_thread_id: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        agent_oc_rewind_blocking(
            app,
            root,
            id,
            mode,
            session_mode,
            oc_session_id,
            local_thread_id,
        )
    })
    .await
    .map_err(|e| format!("会话回滚任务没跑完：{e}"))?
}

// 审批与 git 恢复会阻塞；必须在后台线程，主线程才收得到「允许」回执。
fn agent_oc_rewind_blocking(
    app: AppHandle,
    root: Option<String>,
    id: u64,
    mode: String,
    session_mode: Option<String>,
    oc_session_id: Option<String>,
    local_thread_id: Option<String>,
) -> Result<String, String> {
    if !["session", "code", "both"].contains(&mode.as_str()) {
        return Err(format!(
            "agent_oc_rewind：mode 只认 session/code/both，交回的是 {mode}"
        ));
    }
    let root = root
        .map(PathBuf::from)
        .or_else(|| {
            OC.lock()
                .unwrap_or_else(|p| p.into_inner())
                .as_ref()
                .map(|s| s.root.clone())
        })
        .ok_or_else(|| "opencode 还没跑起来，也没给工程根——先发起一轮对话".to_string())?;
    let requested_session = oc_session_id.filter(|id| !id.is_empty());
    if matches!(session_mode.as_deref(), Some("new" | "resume")) && requested_session.is_none() {
        return Err(
            "这个本地会话还没有绑定 opencode 模型会话——不能拿别的会话的检查点回滚".to_string(),
        );
    }
    // 在飞拒第二枪（审查线 P1-2：单槽——A 枪的恢复不许被 B 枪覆盖/冒领；⛔ 排队＝恢复顺序会错位）
    // L5：认领（查空＋占位一步）压在人答窗**之前**——旧形批前只查不占、批后才置槽，九分钟人答窗内
    // 第二枪查槽＝空照样进，批后置槽把先到者的挂账树覆盖＝恢复错位。占位期 tree 空串，批后填充。
    let claimed = mode != "code";
    if claimed {
        claim_pending_restore(id, &root)?;
    }
    // 主体（ensure 起）包进闭包＝单一出口收尾：认领在握而结局 Err ⇒ 占位必回收（不漏支）；
    // 点头前后的失败脸全走 rewind_fail 落补偿账行（M3：approved 的下文⛔ 断篇）。
    let outcome = (|| -> Result<String, String> {
        // 代码档不依赖 sidecar；会话档需要它（现场拉起＝批③ 的 resume 会把同一会话续回来）
        if claimed {
            ensure(&app, &root)?;
        }
        let sidecar_session = {
            let guard = OC.lock().unwrap_or_else(|p| p.into_inner());
            match guard.as_ref() {
                Some(s) => {
                    if s.root != root {
                        return Err(format!(
                            "sidecar 在看另一个工程（{}）——先在那个窗口里发一句话把 sidecar 换过来",
                            s.root.display()
                        ));
                    }
                    s.oc_session
                        .lock()
                        .unwrap_or_else(|p| p.into_inner())
                        .clone()
                }
                None => String::new(), // 仅代码档：sidecar 不在也照样退（git 影子面自足）
            }
        };
        let cur_oc = requested_session.clone().unwrap_or(sidecar_session);
        let list = crate::agent_checkpoint::load_checkpoints(&root);
        let cp = list
            .iter()
            .find(|c| c.id == id)
            .ok_or_else(|| {
                format!(
                    "没有第 {id} 号检查点（名册共 {} 颗——名册帽 {}）",
                    list.len(),
                    50
                )
            })
            .map_err(|e| rewind_fail(&root, &mode, id, e))?;
        if let Some(target) = &requested_session {
            if !cp.oc_session.is_empty() && &cp.oc_session != target {
                return Err(rewind_fail(
                    &root,
                    &mode,
                    id,
                    format!("第 {id} 号检查点不属于当前本地会话——不能拿别的会话的检查点回滚"),
                ));
            }
        }
        let needs_code = mode != "session";
        let needs_session = mode != "code";
        if needs_code && cp.sha.is_none() {
            return Err(rewind_fail(
                &root,
                &mode,
                id,
                format!(
                    "第 {id} 号检查点没有代码影子（{}）——代码回滚不可用；会话档不受影响",
                    cp.why.clone().unwrap_or_else(|| "原因没记下".to_string())
                ),
            ));
        }
        // 回滚确认卡（本机信任域③）：动代码面之前先过人——页内 JS 直调这颗命令就能全量盖工作树的
        // 洞在此焊死。仅会话档不碰工作树＝免卡。⚠ 先批后动：这行与下面 shadow_commit 的先后是安全
        // 语义（源码钉在案）；清单算不出/人没点头＝一颗档没动。
        if needs_code {
            rewind_gate(
                &root,
                id,
                &mode,
                &cp.prompt,
                cp.sha.as_deref().unwrap_or_default(),
                &|f| crate::approval::request(&app, "agent.ocRewind", f, None, None),
            )?; // 页内 JS 直调＝没有管道客户端脸：缺席⛔ 编一颗
        }
        // 「回滚本身可再回滚」：动代码面之前，先把**现文**保全成一颗影子 commit 并记进名册
        // （user_ordinal=0＝纯代码保全哨兵——不代表任何消息前态，会话档对它恒停用）。
        // 保全没落成 ⇒ 本枪拒动（丢了现文的回滚＝不可回滚的回滚，比不回滚更坏；⛔ 静默放行）。
        // R19（15 号档·回滚面）：名册号＋sha 接出来（safety_ref）——restore 半途失败的
        // 失败句点名它（一步退回点头前）；记账成后才接出（名册里查得到的才是可指路的锚）。
        let mut safety_ref: Option<(u64, String)> = None;
        if needs_code {
            let safety_sha = crate::agent_checkpoint::shadow_commit(
                &root,
                &format!("vv-agent pre-rewind safety before #{id}"),
            )
            .map_err(|e| {
                rewind_fail(
                    &root,
                    &mode,
                    id,
                    format!("回滚前的现文保全没落成，本枪没动：{e}"),
                )
            })?;
            let safety_id = crate::agent_checkpoint::next_id(&list);
            let safety = crate::agent_checkpoint::Checkpoint {
                id: safety_id,
                user_ordinal: 0,
                oc_session: cur_oc.clone(),
                sha: Some(safety_sha.clone()),
                why: None,
                at: std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0),
                prompt: format!("（回滚 #{id} 前的自动保全——只能退代码）"),
            };
            crate::agent_checkpoint::append_checkpoint(&root, safety).map_err(|e| {
                rewind_fail(
                    &root,
                    &mode,
                    id,
                    format!("回滚前的保全名册没记下，本枪没动：{e}"),
                )
            })?;
            safety_ref = Some((safety_id, safety_sha));
        }
        if needs_session {
            if cp.user_ordinal == 0 {
                return Err(rewind_fail(
                    &root,
                    &mode,
                    id,
                    format!("第 {id} 号是回滚前的自动保全（纯代码）——没有会话边界可退，只能退代码"),
                ));
            }
            if cp.oc_session.is_empty() || cp.oc_session != cur_oc {
                return Err(rewind_fail(&root, &mode, id, format!(
                    "第 {id} 号检查点属于上一个 opencode 会话（sidecar 重启过，会话随进程走了）——只能回滚代码"
                )));
            }
            // 挂账树的取法：两者＝检查点影子（盖回当时）；仅会话＝现捕 T0（保住现文，
            // ⛔ 让 opencode 的 revert 把文件连带还原了而我们看着不管——那是「仅会话」的反面）
            let tree = if mode == "both" {
                cp.sha.clone().unwrap_or_default()
            } else {
                // R669：非 git 工程交 None——OpenCode 的文件快照只在 git worktree 里采，
                // 它没有可连带还原的文件面。旧形硬捕 T0，`fatal: not a git repository`
                // 把“仅会话”整枪拦住（用户有 .vv/snapshots 却连会话都退不了）。
                crate::agent_checkpoint::session_guard_tree(&root)
                    .map_err(|e| {
                        rewind_fail(
                            &root,
                            &mode,
                            id,
                            format!("仅会话回滚要先兜住代码面（git 捕 T0），兜不住：{e}"),
                        )
                    })?
                    .unwrap_or_default()
            };
            // L5 批后填充步：认领占位在批前（tree 空串），真 tree 在此按 cp_id 对号单向补进；
            // 不符/None＝防御性重置完整值（挂账树⛔ 半颗、也⛔ 占着别人的位）。
            // R20：rewinds_code 同步按档补——both＝真回滚（落定后清撤销包台账），session＝T0 盖回现文（不清）。
            {
                let mut slot = PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner());
                let mine = slot.as_ref().map(|p| p.cp_id == id).unwrap_or(false);
                if mine {
                    if let Some(p) = slot.as_mut() {
                        p.tree = tree;
                        p.rewinds_code = mode == "both";
                        p.safety = safety_ref.clone(); // R19：both 档带上保全名册项——落定支失败句点名
                    }
                } else {
                    *slot = Some(PendingRestore {
                        cp_id: id,
                        tree,
                        root: root.clone(),
                        rewinds_code: mode == "both",
                        safety: safety_ref.clone(),
                    });
                }
            }
            let mut command = serde_json::json!({
                "cmd": "revert", "cpId": id, "userOrdinal": cp.user_ordinal,
                "ocSessionId": cur_oc, "sessionId": format!("rewind-{id}"),
            });
            if let Some(local_thread_id) = local_thread_id.as_ref() {
                command["localThreadId"] = serde_json::json!(local_thread_id);
            }
            let line = command.to_string() + "\n";
            if let Err(e) = write_running(&line) {
                *PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner()) = None; // 原地清槽（收尾再清＝幂等兜底）
                return Err(rewind_fail(&root, &mode, id, e));
            }
            return Ok(format!(
                "会话回滚已发出（退到第 {} 条用户消息之前），落定后聊天流里报读数——{}。",
                cp.user_ordinal,
                if mode == "both" {
                    "代码面随后盖回检查点影子"
                } else {
                    "代码面保住现文不动"
                }
            ));
        }
        let rep = crate::agent_checkpoint::restore_from_tree(
            &root,
            cp.sha.as_deref().unwrap_or_default(),
        )
        .map_err(|e| match safety_ref.as_ref() {
            // R19（15 号档·回滚面）：checkout-index 盖到一半失败＝工作树已盖一半留盘——
            // 「没动成」话术在半盖现场是说谎；失败句点名 pre-rewind 保全（一步退回点头前）。
            Some((sid, ssha)) => rewind_half_fail(&root, &mode, id, e, *sid, ssha),
            None => rewind_fail(&root, &mode, id, e), // 防御兜底：code 档必先保全，此臂不可达
        })?;
        // R20（zcode-found 15 号档·两套账对账）：代码面真回滚 ⇒ `.vv/undo-edit` 撤销包台账一并清
        // ——包双道排除（is_vv_internal）永不进影子/恢复，rewind 后原样留盘＝stale 判据「包不在」
        // 说谎；回滚后点撤销＝「回滚态×撤销态」杂交盘面。包一并清＝撤销面如实回 NOT_FOUND。
        crate::snapshots::consume_undo_edit(&root);
        let mut event = serde_json::json!({
            "type": "rewound", "cpId": id, "sessionId": format!("rewind-{id}"),
            "ocSessionId": cur_oc,
            "code": { "restored": rep.restored, "removed": rep.removed },
        });
        if let Some(local_thread_id) = local_thread_id.as_ref() {
            event["localThreadId"] = serde_json::json!(local_thread_id);
        }
        let _ = app.emit(
            "vvh-message",
            serde_json::json!({ "vvh": "push", "op": "agent", "event": event }),
        );
        Ok(format!(
            "代码已回滚到第 {id} 号检查点：盖回 {} 颗档、摘掉 {} 颗「检查点之后新建」档（会话不动）。",
            rep.restored, rep.removed
        ))
    })();
    if claimed && outcome.is_err() {
        release_pending_restore(); // 占位回收（人拒/超时/失败——不漏支）
    }
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 结构锚只认 token 邻接，不认 rustfmt 的换行／缩进。
    fn compact(src: &str) -> String {
        src.chars().filter(|c| !c.is_whitespace()).collect()
    }

    #[test]
    fn rewind_command_offloads_blocking_work() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("pub async fn agent_oc_rewind")
            .nth(1)
            .expect("rewind 命令没了");
        let body = body.split("fn agent_oc_rewind_blocking").next().unwrap();
        let body = compact(body);
        assert!(
            body.contains("tauri::async_runtime::spawn_blocking"),
            "回滚仍在 Tauri 主线程等审批"
        );
        assert!(
            body.contains("agent_oc_rewind_blocking("),
            "后台任务没接上回滚本体"
        );
    }

    /// 源码钉（本机信任域③）：命令体里 rewind_gate 必须先于 shadow_commit——先批后动。
    /// 闸被整颗摘掉／挪到保全之后（人还没点头影子先落）＝本钉当场红。
    #[test]
    fn rewind_command_gates_before_snapshotting() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("fn agent_oc_rewind_blocking")
            .nth(1)
            .expect("rewind 命令没了");
        let body = body.split("mod tests").next().unwrap();
        let body = compact(body);
        let gate = body
            .find("rewind_gate(&root")
            .expect("回滚确认卡闸被摘——页内 JS 又能无声盖工作树");
        let snap = body
            .find("crate::agent_checkpoint::shadow_commit(")
            .expect("回滚前保全调用没了");
        assert!(
            gate < snap,
            "先批后动：卡闸必须压在保全之前（挪后＝人未点头先动影）"
        );
    }

    /// 源码钉（R14·15 号档）：spawn_sidecar 必须先读 verilogViz.agent.allowShell（get_config 同
    /// 一颗主人——sys.exec 的 T3 闸同款读法）再把 `--allow-shell` 下传给 sidecar，且两步都在
    /// spawn 之前。摘掉读点或下传＝注入档 bash 回到无开关的 'ask'（开关失效）或永远 'allow'
    /// （工程内 shell 零事前人审）——两头本钉当场红。
    #[test]
    fn spawn_sidecar_reads_allow_shell_and_passes_it_down_before_spawn() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("fn spawn_sidecar")
            .nth(1)
            .expect("spawn_sidecar 没了");
        let body = body.split("mod tests").next().unwrap();
        let read = body
            .find("get_config(root)")
            .expect("R14：allowShell 读点没了（开关失效——sidecar 永远按关注入）");
        let arg = body
            .find("\"--allow-shell\"")
            .expect("R14：--allow-shell 下传没了（读了的值没接线）");
        let spawn = body.find(".spawn()").expect("spawn 调用没了");
        assert!(
            read < spawn && arg < spawn,
            "开关先读先传、spawn 后行（挪后＝这轮永远按旧值跑）"
        );
        let permission = body
            .find(".arg(\"--permission-mode\")")
            .expect("完全访问参数没下传");
        assert!(permission < spawn, "权限必须先交给 Command 再 spawn");
        assert!(
            body.contains("connection.permission_mode.as_deref().unwrap_or(\"default\")"),
            "缺省/未知权限必须落默认"
        );
    }

    #[test]
    fn connection_configuration_is_trimmed_and_model_only_pins_custom_provider() {
        let cfg =
            |model: Option<&str>, key: Option<&str>, url: Option<&str>| crate::agent::AgentConfig {
                backend: crate::agent::AgentBackend::Opencode,
                model: model.map(str::to_string),
                api_key: key.map(str::to_string),
                base_url: url.map(str::to_string),
                permission_mode: None,
            };
        let custom = OcConnection::from_config(&cfg(
            Some(" vv-custom/gpt "),
            Some(" sk-memory "),
            Some(" https://api.example/v1 "),
        ));
        assert_eq!(custom.model, "vv-custom/gpt");
        assert_eq!(custom.api_key, "sk-memory");
        assert_eq!(custom.base_url, "https://api.example/v1");
        let ordinary = OcConnection::from_config(&cfg(Some("anthropic/claude"), None, None));
        assert!(
            ordinary.model.is_empty(),
            "无自定义 API 时模型走每轮 prompt，⛔ 为换模型重启 sidecar"
        );
        let blank = OcConnection::from_config(&cfg(Some("openai/gpt"), Some("  "), Some("")));
        assert_eq!(ordinary.model, blank.model);
        assert_eq!(ordinary.api_key, blank.api_key);
        assert_eq!(ordinary.base_url, blank.base_url);
        assert_eq!(ordinary.permission_mode, None);

        let mut full = cfg(None, None, None);
        full.permission_mode = Some("bypassPermissions".to_string());
        let full = OcConnection::from_config(&full);
        assert_eq!(full.permission_mode.as_deref(), Some("bypassPermissions"));
        assert!(
            ordinary != full,
            "完全访问必须进 sidecar 缓存身份，否则长驻 server 仍用旧权限"
        );
        for value in [
            None,
            Some("default"),
            Some(" bypassPermissions "),
            Some("plan"),
            Some("BYPASSPERMISSIONS"),
        ] {
            let mut other = cfg(None, None, None);
            other.permission_mode = value.map(str::to_string);
            assert_eq!(
                OcConnection::from_config(&other).permission_mode,
                None,
                "未知/非精确值 {value:?} 必须回默认"
            );
        }
    }

    #[test]
    fn sidecar_credentials_use_child_env_and_configuration_changes_force_rebuild() {
        let src = include_str!("agent_oc.rs");
        let spawn = src
            .split("fn spawn_sidecar")
            .nth(1)
            .unwrap()
            .split("mod tests")
            .next()
            .unwrap();
        let spawn_at = spawn.find(".spawn()").unwrap();
        for wiring in [
            ".env_remove(\"VV_OC_API_KEY\")",
            ".env_remove(\"VV_OC_BASE_URL\")",
            "sidecar.env(\"VV_OC_API_KEY\", &connection.api_key)",
            "sidecar.env(\"VV_OC_BASE_URL\", &connection.base_url)",
        ] {
            let at = spawn
                .find(wiring)
                .unwrap_or_else(|| panic!("连接配置接线没了：{wiring}"));
            assert!(at < spawn_at, "连接配置必须先交给 Command 再 spawn");
        }
        let remove = spawn.find(".env_remove(\"VV_OC_API_KEY\")").unwrap();
        let set = spawn.find("sidecar.env(\"VV_OC_API_KEY\"").unwrap();
        assert!(
            remove < set,
            "先摘继承来的旧环境再写本窗口配置——反序＝env_remove 把刚设的 key 摘掉"
        );
        let ensure = src
            .split("fn ensure_with_connection")
            .nth(1)
            .unwrap()
            .split("mod tests")
            .next()
            .unwrap();
        assert!(
            ensure.contains("s.connection == *connection"),
            "连接配置变化必须换 sidecar，不能继续用旧 provider"
        );
        assert!(
            ensure.contains("spawn_sidecar(app, root, connection)?"),
            "新连接必须落到新 sidecar"
        );
    }

    /// 卡闸行为格（真 git 夹具）：deny 桩＝Err 如实「没动」＋账上 denied；allow 桩＝放行＋账上
    /// approved；卡面事实全量形（kind/mode/checkpointId/files/fileCount/preRewindSnapshot 一颗不少）。
    /// 反向自证：闸里摘掉 `if !approved` 拒单支＝deny 桩照过＝本格红。
    #[test]
    fn rewind_gate_blocks_unapproved_and_books_both_verdicts() {
        let have_git = std::process::Command::new("git")
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !have_git {
            eprintln!("git 不在 PATH，跳过真 git 格");
            return;
        }
        let root = std::env::temp_dir().join(format!(
            "vv-rewgate-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let git = |args: &[&str]| {
            let o = std::process::Command::new("git")
                .current_dir(&root)
                .args(args)
                .output()
                .unwrap();
            assert!(o.status.success(), "git {:?} 失败", args);
        };
        git(&["init", "-q"]);
        git(&["config", "user.email", "vv@test"]);
        git(&["config", "user.name", "vv"]);
        std::fs::write(root.join("a.v"), "A1").unwrap();
        git(&["add", "."]);
        git(&["commit", "-q", "-m", "init"]);
        let sha = crate::agent_checkpoint::shadow_commit(&root, "cp1").expect("影子 commit");
        std::fs::write(root.join("a.v"), "A2").unwrap(); // 影子后改一颗＝差册 [a.v]

        // deny：闸拒＝Err 说人话；事实照录供验
        let seen = std::cell::RefCell::new(serde_json::Value::Null);
        let err = rewind_gate(&root, 7, "code", "改回初版", &sha, &|f| {
            *seen.borrow_mut() = f.clone();
            false
        })
        .unwrap_err();
        assert!(
            err.contains("没获点头") && err.contains("没动"),
            "拒单说人话: {err}"
        );
        let f = seen.borrow();
        assert_eq!(f["kind"], serde_json::json!("rewind"));
        assert_eq!(f["checkpointId"], serde_json::json!(7));
        assert_eq!(f["mode"], serde_json::json!("code"));
        assert_eq!(f["prompt"], serde_json::json!("改回初版"));
        assert_eq!(
            f["files"],
            serde_json::json!(["a.v"]),
            "覆盖清单＝真差册: {}",
            f["files"]
        );
        assert_eq!(f["fileCount"], serde_json::json!(1));
        assert_eq!(f["preRewindSnapshot"], serde_json::json!(true));
        drop(f);
        // allow：放行
        rewind_gate(&root, 7, "code", "改回初版", &sha, &|_| true).expect("点头放行");
        // 账：denied→approved 两行都在当日档（账档只认 trace-*.jsonl——append.lock 是常驻锁档）
        let dir = root.join(".vv").join("audit");
        let day_file = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| {
                let n = p.file_name().unwrap().to_string_lossy().to_string();
                n.starts_with("trace-") && n.ends_with(".jsonl")
            })
            .collect::<Vec<_>>();
        assert_eq!(day_file.len(), 1, "当日账档一颗: {day_file:?}");
        let text = std::fs::read_to_string(&day_file[0]).unwrap();
        let verdicts: Vec<String> = text
            .lines()
            .filter(|l| !l.trim().is_empty())
            .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
            .filter(|v| v["tool"] == serde_json::json!("agent.ocRewind"))
            .map(|v| v["verdict"].as_str().unwrap_or("").to_string())
            .collect();
        assert_eq!(
            verdicts,
            vec!["denied".to_string(), "approved".to_string()],
            "两结论都落账: {verdicts:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// sidecar 脚本解析两档优先级＋两支路（r495 AI E2E 探针实锤修）：release＝resource 优先、
    /// 缺席退仓内；debug（tauri dev）＝仓内活脚本优先——tauri-build 连 dev 也把 resource 拷进
    /// target\debug，「resource 在场用它」让 dev 永不退仓内，而 sidecar 从副本位置推 repoRoot
    /// （＝target\debug）⇒ opencode 解析序第 2 档（仓 node_modules）必 miss ⇒ spawn opencode
    /// ENOENT。dev 用仓内活脚本，repoRoot 推导才对得上「仓 node_modules」那档。
    #[test]
    fn sidecar_script_prefers_resource_in_release_and_repo_in_debug() {
        let res = PathBuf::from("C:/res");
        let man = PathBuf::from("D:/repo/src-tauri");
        // release：resource 在场用它
        let got = sidecar_script_in(|p| p.starts_with("C:/res"), Some(res.clone()), &man, true);
        assert_eq!(got, res.join("sidecar").join("opencode-agent.mjs"));
        // release：resource 缺席退仓内 manifest_dir 相对位
        let got = sidecar_script_in(|_| false, Some(res), &man, true);
        assert_eq!(
            got,
            man.join("..").join("sidecar").join("opencode-agent.mjs")
        );
        // resource_dir 缺席（dev 异常形）同样退仓内
        let got = sidecar_script_in(|_| true, None, &man, true);
        assert_eq!(
            got,
            man.join("..").join("sidecar").join("opencode-agent.mjs")
        );
        // debug：resource 副本在场也用仓内活脚本（repoRoot 推导要对——ENOENT 那族的根）
        let got = sidecar_script_in(|_| true, Some(PathBuf::from("C:/res")), &man, false);
        assert_eq!(
            got,
            man.join("..").join("sidecar").join("opencode-agent.mjs")
        );
        // release 的 resource_dir 在 Windows 是 verbatim；交回 node 前必须剥成普通盘形，
        // 否则 CJS loader 把 `\\?\D:\…` 截成 `D:` 并 EISDIR（真机 packaged 安装实锤）。
        let got = sidecar_script_in(
            |_| true,
            Some(PathBuf::from(r"\\?\D:\Verilog Visualizer")),
            &man,
            true,
        );
        assert_eq!(
            got,
            PathBuf::from(r"D:\Verilog Visualizer\sidecar\opencode-agent.mjs")
        );
    }

    #[test]
    fn forward_filter_swallows_internal_frames_and_passes_agent_events() {
        for t in [
            "ready",
            "session-ready",
            "abort-ack",
            "abort-failed",
            "thread-fork-ack",
            "thread-delete-ack",
        ] {
            assert!(!should_forward(t), "{t} 是内部帧");
        }
        for t in [
            "text",
            "tool_use",
            "shell",
            "file_edit",
            "error",
            "done",
            "approval",
            "rewound",
            "branched",
            "session-bound",
        ] {
            assert!(should_forward(t), "{t} 该转发");
        }
    }

    #[test]
    fn thread_ack_requires_full_identity_and_the_owning_pid() {
        let identity = OcThreadMutationIdentity {
            request_id: "req-identity".into(),
            session_id: "run-identity".into(),
            local_thread_id: "thread-identity".into(),
            oc_session_id: "ses-identity".into(),
        };
        let (tx, rx) = std::sync::mpsc::channel();
        let ack = OcThreadMutationAck {
            pid: 41,
            operation: "thread-fork-ack",
            identity: identity.clone(),
            deadline: std::time::Instant::now() + std::time::Duration::from_secs(25),
            tx: std::sync::Mutex::new(Some(tx)),
            rx: std::sync::Mutex::new(rx),
        };
        let event = serde_json::json!({
            "type": "thread-fork-ack",
            "requestId": identity.request_id,
            "sessionId": identity.session_id,
            "localThreadId": identity.local_thread_id,
            "ocSessionId": identity.oc_session_id,
            "ok": true,
        });
        assert!(thread_event_matches(&ack, &event));
        for field in [
            "type",
            "requestId",
            "sessionId",
            "localThreadId",
            "ocSessionId",
        ] {
            let mut wrong = event.clone();
            wrong[field] = serde_json::json!("wrong");
            assert!(
                !thread_event_matches(&ack, &wrong),
                "{field} 错身份不得结算"
            );
        }

        let request_id = identity.request_id.clone();
        thread_ack_insert(41, "thread-delete-ack", identity).unwrap();
        assert!(
            thread_ack_take(&request_id, 42).is_none(),
            "别家 PID 不得摘回执"
        );
        assert!(
            thread_ack_take(&request_id, 41).is_some(),
            "owner PID 才能取回执"
        );
    }

    #[test]
    fn expired_thread_ack_does_not_delete_checkpoints() {
        let identity = OcThreadMutationIdentity {
            request_id: "req-late-delete".into(),
            session_id: "run-late-delete".into(),
            local_thread_id: "thread-late-delete".into(),
            oc_session_id: "ses-late-delete".into(),
        };
        let root = std::env::temp_dir().join(format!(
            "vv-oc-late-ack-{}-{}",
            std::process::id(),
            identity.request_id
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let records = root.join(".vv").join(crate::agent_checkpoint::RECORDS_NAME);
        std::fs::write(
            &records,
            serde_json::json!({
                "version": 1,
                "checkpoints": [{
                    "id": 1,
                    "userOrdinal": 1,
                    "ocSession": identity.oc_session_id,
                    "sha": null,
                    "why": null,
                    "at": 1,
                    "prompt": "late ack"
                }]
            })
            .to_string(),
        )
        .unwrap();
        let ack = OcThreadMutationAck::new_with_deadline(
            41,
            "thread-delete-ack",
            identity.clone(),
            std::time::Instant::now() - std::time::Duration::from_millis(1),
        );
        OC_THREAD_MUTATION_ACKS
            .lock()
            .unwrap()
            .insert(identity.request_id.clone(), ack);
        let event = serde_json::json!({
            "type": "thread-delete-ack",
            "requestId": identity.request_id,
            "sessionId": identity.session_id,
            "localThreadId": identity.local_thread_id,
            "ocSessionId": identity.oc_session_id,
            "ok": true,
            "message": "late"
        });
        settle_thread_mutation_ack(41, &root, &event);
        let after = std::fs::read_to_string(records).unwrap();
        let preserved = after.contains(&identity.oc_session_id);
        let _ = std::fs::remove_dir_all(root);
        assert!(preserved, "过期回执不得清检查点：{after}");
    }

    #[test]
    fn branched_event_only_switches_the_session_it_left() {
        assert!(branched_session_matches("ses-old", "ses-old"));
        assert!(!branched_session_matches("ses-new", "ses-old"));
        assert!(!branched_session_matches("ses-old", ""));
        let production = include_str!("agent_oc.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(production.contains("branched_session_matches(&current_session, &old_session)"));
    }

    /// ready 名册段（块④）的 serde 对形：camelCase 全段对得上；老 sidecar 不带这段＝全默认
    /// （⛔ 当错误喊）；单颗缺字段（connected/isDefault 缺席）也按默认兜住。
    #[test]
    fn ready_roster_parses_and_absent_segment_defaults_empty() {
        let v = serde_json::json!({
            "type": "ready", "ocSession": "ses_1",
            "models": [
                { "id": "opencode/deepseek-v4.1-flash-free", "label": "opencode / DeepSeek V4.1 Flash", "connected": true, "isDefault": true },
                { "id": "openai/gpt-5.2", "label": "OpenAI / GPT-5.2" },
            ],
            "defaultModel": "opencode/deepseek-v4.1-flash-free",
            "modelsError": "",
        });
        let r: OcRoster = serde_json::from_value(v).unwrap_or_default();
        assert_eq!(r.models.len(), 2);
        assert_eq!(r.models[0].id, "opencode/deepseek-v4.1-flash-free");
        assert!(r.models[0].connected && r.models[0].is_default);
        assert!(!r.models[1].connected && !r.models[1].is_default); // 缺席字段默认 false
        assert_eq!(r.default_model, "opencode/deepseek-v4.1-flash-free");
        // 老 sidecar：ready 里压根没有名册段 ⇒ 全默认空（⛔ 当错误——面板会说「还没现读过」）
        let old: OcRoster =
            serde_json::from_value(serde_json::json!({ "type": "ready", "ocSession": "ses_1" }))
                .unwrap_or_default();
        assert!(
            old.models.is_empty() && old.default_model.is_empty() && old.models_error.is_empty()
        );
    }

    /// 块⑤：context 注「最近改动」段——stat 在场注入；空/全白/缺席＝原样（段缺席＝诚实，
    /// ⛔ 编「无改动」）；前端若误带 recentChanges＝覆盖（这段的主人在 Rust——它摸不着 git）。
    #[test]
    fn with_recent_changes_injects_only_when_stat_present() {
        let ctx = serde_json::json!({ "focus": { "path": "a.v" }, "tree": { "files": ["a.v"] } });
        let got = with_recent_changes(ctx.clone(), Some(" a.v | 2 +-\n 1 file changed"));
        assert_eq!(
            got["recentChanges"],
            serde_json::json!(" a.v | 2 +-\n 1 file changed")
        );
        assert_eq!(got["focus"]["path"], serde_json::json!("a.v"), "其余段原样");
        // 空/全白/None＝原样
        assert_eq!(with_recent_changes(ctx.clone(), None), ctx);
        assert_eq!(with_recent_changes(ctx.clone(), Some("   ")), ctx);
        assert_eq!(with_recent_changes(ctx.clone(), Some("")), ctx);
        // 前端误带＝覆盖（⛔ 两份「最近改动」口径并存）
        let dirty = serde_json::json!({ "recentChanges": "前端编的" });
        let fixed = with_recent_changes(dirty, Some("真影子 diff"));
        assert_eq!(fixed["recentChanges"], serde_json::json!("真影子 diff"));
    }

    #[test]
    fn targeted_abort_waits_for_a_receipt_and_ignores_unknown_sessions() {
        let unknown = format!("abort-unknown-{}", crate::audit::trace_id());
        assert!(
            !abort_oc_session(&unknown).unwrap(),
            "旧号/空闲号不能误停当前轮"
        );

        let stopped = format!("abort-stopped-{}", crate::audit::trace_id());
        let run = oc_run_insert(&stopped);
        let waiter = {
            let sid = stopped.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(30));
                abort_ack_complete(&sid);
            })
        };
        assert!(
            abort_oc_session(&stopped).unwrap(),
            "发话前取消要等启动窗明确收口"
        );
        assert!(run.cancelled.load(std::sync::atomic::Ordering::SeqCst));
        waiter.join().unwrap();
        oc_run_finish(&stopped);

        let failed = format!("abort-failed-{}", crate::audit::trace_id());
        let _run = oc_run_insert(&failed);
        let waiter = {
            let sid = failed.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(30));
                abort_ack_cancel(&sid);
            })
        };
        assert!(!abort_oc_session(&failed).unwrap(), "失败回执不能冒充真杀");
        waiter.join().unwrap();
        oc_run_finish(&failed);
    }

    #[test]
    fn run_state_tracks_only_the_target_unfinished_run() {
        let session = format!("run-state-{}", crate::audit::trace_id());
        assert_eq!(agent_oc_run_state(Some(session.clone())).unwrap(), "clear");
        let _run = oc_run_insert(&session);
        assert_eq!(agent_oc_run_state(Some(session.clone())).unwrap(), "active");
        oc_run_finish(&session);
        assert_eq!(agent_oc_run_state(Some(session)).unwrap(), "clear");
    }

    #[test]
    fn abort_command_names_only_the_target_session() {
        let line: Value = serde_json::from_str(abort_line("s-target").trim()).unwrap();
        assert_eq!(line["cmd"], "abort");
        assert_eq!(line["sessionId"], "s-target");
        assert_eq!(line.as_object().unwrap().len(), 2, "⛔ 混进全局停止开关");
    }

    /// 审查线 P1-2：挂账按号认领——cpId 对得上才交出；对不上留槽（⛔ 冒领）；空槽恒 None。
    #[test]
    fn pending_restore_takes_only_matching_cp_id() {
        let mk = |cp: u64| PendingRestore {
            cp_id: cp,
            tree: "t".to_string(),
            root: PathBuf::from("/tmp/x"),
            rewinds_code: true,
            safety: None,
        };
        let mut slot = Some(mk(3));
        // 对不上号：留槽不动
        assert!(pending_take_if_match(&mut slot, 4).is_none());
        assert_eq!(slot.as_ref().map(|p| p.cp_id), Some(3));
        // 对得上：交出并清槽
        let got = pending_take_if_match(&mut slot, 3);
        assert_eq!(got.map(|p| p.cp_id), Some(3));
        assert!(slot.is_none());
        // 空槽恒 None
        assert!(pending_take_if_match(&mut slot, 3).is_none());
    }

    /// R452/#220・L5 功能尺（R451 审查批）：单槽认领的原子性——两枪并发认领恰一成一拒
    /// （病形＝查而不占：都过「空槽」检查＝都 Ok＝红）；认领在握时第三枪拒；释放后回到可发。
    #[test]
    fn pending_restore_slot_is_claimed_atomically_before_the_answer_window() {
        *PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner()) = None; // 全局槽清零（测试隔离）
        let root = PathBuf::from("C:/vv-r452l5-placeholder");
        let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
        let handles: Vec<_> = (0..2)
            .map(|_| {
                let tx = tx.clone();
                let root = root.clone();
                std::thread::spawn(move || {
                    let _ = tx.send(claim_pending_restore(9, &root));
                })
            })
            .collect();
        drop(tx);
        let (mut oks, mut errs) = (0usize, 0usize);
        for r in rx {
            if r.is_ok() {
                oks += 1;
            } else {
                errs += 1;
            }
        }
        for h in handles {
            let _ = h.join();
        }
        assert_eq!(
            (oks, errs),
            (1, 1),
            "两枪并发认领＝恰一成一拒（占位原子，九分钟人答窗内第二枪不再进）"
        );
        // 认领在握：第三枪串行再发＝拒（人答窗内并发脸的串行版）
        assert!(
            claim_pending_restore(10, &root).is_err(),
            "占位在握时后到枪拒"
        );
        // 释放后可再认领
        release_pending_restore();
        assert!(claim_pending_restore(10, &root).is_ok(), "释放后槽回到可发");
        release_pending_restore();
        *PENDING_RESTORE.lock().unwrap_or_else(|p| p.into_inner()) = None; // 收尾清（全局态隔离）
    }

    /// R452/#220・M3 功能尺（R451 审查批）：人点头后的失败要落**补偿账行**（verdict=failed、
    /// cpId 对得上）——旧形只落 approved，失败静默 return＝approved 的下文断篇（读账的人
    /// 以为动了）。反向自证：rewind_fail 摘掉落账（病形空壳）＝账上无 failed 行＝本格红。
    #[test]
    fn rewind_fail_books_the_compensation_line() {
        let root = std::env::temp_dir().join(format!(
            "vv-r452m3-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let msg = rewind_fail(
            &root,
            "both",
            12,
            "回滚前的现文保全没落成，本枪没动：影子 commit 失败".to_string(),
        );
        assert!(
            msg.contains("没落成"),
            "交回原错误串（调用方的 Err 面⛔ 被吃）: {msg}"
        );
        // 账上补偿行：failed verdict 在场（读账的人能对上「批了→没动成」的因果）
        let dir = root.join(".vv").join("audit");
        let text =
            std::fs::read_to_string(dir.join(format!("trace-{}.jsonl", crate::audit::today())))
                .unwrap();
        let hit = text
            .lines()
            .filter(|l| !l.trim().is_empty())
            .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
            .find(|v| {
                v["tool"] == serde_json::json!("agent.ocRewind")
                    && v["verdict"] == serde_json::json!("failed")
            });
        assert!(
            hit.is_some(),
            "failed 补偿行要落账（approved 的下文⛔ 断篇）: {text}"
        );
        let h = hit.unwrap();
        assert_eq!(h["ref"], serde_json::json!("agent.ocRewind"));
        assert!(
            h["argsDigest"]
                .as_str()
                .unwrap_or("")
                .contains("checkpointId"),
            "args 摘要带 checkpointId 维: {}",
            h["argsDigest"]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R19（zcode-found 15 号档·回滚面）功能尺：restore 半途失败的诚实脸——承认「工作树
    /// 可能已盖一半」（⛔「没动成」话术——checkout-index 盖到一半失败＝半盖既不是没动
    /// 也不是「回滚完成」）；点名 pre-rewind 保全的名册号＋safety sha（对它再发一次
    /// 「仅代码」回滚＝一步退回点头前）；补偿账行照落（M3）且 note 同步承认半盖。
    /// 反向自证：脸摘「可能已盖一半」退回旧话术＝半盖断言红；摘保全点名＝名册号断言红。
    #[test]
    fn rewind_half_fail_admits_half_cover_and_names_the_safety_anchor() {
        let root = std::env::temp_dir().join(format!(
            "vv-r19half-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let msg = rewind_half_fail(
            &root,
            "code",
            7,
            "git checkout-index 断在第 3 颗（Windows 独占锁）".to_string(),
            8,
            "abc123def",
        );
        assert!(
            msg.starts_with("代码盖回半途失败"),
            "脸开头就承认半途失败: {msg}"
        );
        assert!(
            msg.contains("可能已盖一半"),
            "半盖要如实说（⛔「没动成」——半盖既不是没动也不是完成）: {msg}"
        );
        assert!(
            !msg.contains("人点头后没动成"),
            "「没动成」话术在半盖现场是说谎: {msg}"
        );
        assert!(
            msg.contains("第 8 号"),
            "点名保全名册号（可执行的退路把手）: {msg}"
        );
        assert!(msg.contains("abc123def"), "点名 safety sha: {msg}");
        assert!(
            msg.contains("「仅代码」回滚"),
            "指路下一步（对保全再发一次仅代码回滚＝一步退回点头前）: {msg}"
        );
        // 补偿账行（M3 纪律）：failed verdict＋note 承认半盖＋点名保全（读账的人⛔ 从账上读出「没动」）
        let dir = root.join(".vv").join("audit");
        let text =
            std::fs::read_to_string(dir.join(format!("trace-{}.jsonl", crate::audit::today())))
                .unwrap();
        let hit = text
            .lines()
            .filter(|l| !l.trim().is_empty())
            .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
            .find(|v| {
                v["tool"] == serde_json::json!("agent.ocRewind")
                    && v["verdict"] == serde_json::json!("failed")
            });
        assert!(
            hit.is_some(),
            "半盖失败也要落补偿账行（approved 的下文⛔ 断篇）: {text}"
        );
        let h = hit.unwrap();
        assert!(
            h["note"].as_str().unwrap_or("").contains("半途失败"),
            "账行 note 承认半盖: {}",
            h["note"]
        );
        assert!(
            h["note"].as_str().unwrap_or("").contains("第 8 号"),
            "账行 note 点名保全: {}",
            h["note"]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R19 功能尺（纯函数）：读线程落定支 restore 失败的两臂——both 档点名 pre-rewind 保全
    /// （名册里可退一步回点头前）；session 档无保全——点名挂账树 T0（它的「点头前现文」锚，
    /// ⛔ 编一条不存在的名册退路）。两臂都承认半盖（⛔ 裸 err 透传＝既不承认半盖也不指路）。
    /// 反向自证：摘保全点名＝名册号断言红；摘 T0 点名＝sha 断言红。
    #[test]
    fn reader_restore_face_names_the_way_back_for_both_arms() {
        // both 档：点名保全名册项（一步退回点头前）
        let both = reader_restore_error_face(
            "checkout-index 断了".to_string(),
            &Some((11, "deadbeef99".to_string())),
            "cafe0000",
        );
        assert!(both.contains("可能已盖一半"), "both 档半盖要如实说: {both}");
        assert!(both.contains("第 11 号"), "both 档点名保全名册号: {both}");
        assert!(
            both.contains("deadbeef99"),
            "both 档点名 safety sha: {both}"
        );
        assert!(both.contains("「仅代码」回滚"), "both 档指路下一步: {both}");
        // session 档：无保全——点名 T0 树（点头前现文锚）
        let sess = reader_restore_error_face("checkout-index 断了".to_string(), &None, "cafe0000");
        assert!(
            sess.contains("半途失败"),
            "session 档也承认半途失败: {sess}"
        );
        assert!(
            sess.contains("cafe0000"),
            "session 档点名 T0 树 sha（点头前现文锚——⛔ 裸 err 不指路）: {sess}"
        );
        assert!(
            !sess.contains("「仅代码」回滚"),
            "session 档没有名册保全可指（不会编一条不存在的退路）: {sess}"
        );
    }

    /// R19 源码钉：两条恢复支的失败脸都要指路——同步支（mode=code）restore 失败必须走
    /// `rewind_half_fail`（点名 pre-rewind 保全——旧形 `rewind_fail` 的「没动成」话术在
    /// 半盖现场是说谎）；读线程落定支（mode=both）restore 失败必须走 `reader_restore_error_face`
    /// （⛔ 裸 err 透传＝既不承认半盖也不指路）；保全名册项（safety_ref）先接住才点得出名。
    /// 反向自证：任一支摘回旧脸＝本钉红。
    #[test]
    fn restore_failure_faces_name_the_way_back() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("fn agent_oc_rewind_blocking")
            .nth(1)
            .expect("rewind 命令没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        // 保全名册项先接住（保全块内）——失败句点得出名的前提
        let capture = body
            .find("safety_ref=Some(")
            .expect("R19：保全名册项没接住（safety_ref）——失败脸点不出名");
        // 同步支：restore 失败接手 rewind_half_fail（半盖脸＋点名保全）
        let sync_restore = body
            .find("crate::agent_checkpoint::restore_from_tree(&root")
            .expect("同步代码回滚支没了");
        let half = body
            .find("rewind_half_fail(&root")
            .expect("R19：同步支恢复失败脸没走半盖脸（退回「没动成」话术＝半盖现场说谎）");
        assert!(
            capture < sync_restore,
            "保全先记（safety_ref 先接住）——没记下就点不出名"
        );
        assert!(sync_restore < half, "半盖脸接在恢复调用之后");
        // 读线程支：restore 失败走诚实脸（⛔ 裸 err 透传）
        let reader = src.split("stdout 读线程").nth(1).expect("读线程没了");
        let reader = compact(reader);
        let reader_restore = reader
            .find("restore_from_tree(&p.root,&p.tree)")
            .expect("读线程恢复支没了");
        let reader_face = reader
            .find("reader_restore_error_face(err,&p.safety")
            .expect("R19：读线程恢复失败脸没走诚实脸（裸 err＝不承认半盖也不指路）");
        assert!(reader_restore < reader_face, "诚实脸接在恢复调用之后");
    }

    /// R452/#220・L4 功能尺（R451 审查批）：facts.files 无帽——大树回滚＝几十颗路径全量进卡面
    /// 事实（卡面渲染/审批流吞全量）。修＝清单折叠帽：前 50 颗＋省略行；fileCount 恒全量真数
    /// （⛔ 把真数也折小＝卡面谎报规模）。反向自证：摘折叠＝files 长度＝60＝本格红。
    #[test]
    fn rewind_gate_folds_large_file_lists_for_the_card() {
        let have_git = std::process::Command::new("git")
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if !have_git {
            eprintln!("git 不在 PATH，跳过真 git 格");
            return;
        }
        let root = std::env::temp_dir().join(format!(
            "vv-r452l4-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let git = |args: &[&str]| {
            let o = std::process::Command::new("git")
                .current_dir(&root)
                .args(args)
                .output()
                .unwrap();
            assert!(o.status.success(), "git {:?} 失败", args);
        };
        git(&["init", "-q"]);
        git(&["config", "user.email", "vv@test"]);
        git(&["config", "user.name", "vv"]);
        for i in 0..60u32 {
            std::fs::write(root.join(format!("f{i:02}.v")), "A1").unwrap();
        }
        git(&["add", "."]);
        git(&["commit", "-q", "-m", "init"]);
        let sha = crate::agent_checkpoint::shadow_commit(&root, "cp1").expect("影子 commit");
        for i in 0..60u32 {
            std::fs::write(root.join(format!("f{i:02}.v")), "A2").unwrap(); // 影子后全改＝差册 60 颗
        }
        let seen = std::cell::RefCell::new(serde_json::Value::Null);
        rewind_gate(&root, 3, "code", "改回初版", &sha, &|f| {
            *seen.borrow_mut() = f.clone();
            false
        })
        .unwrap_err();
        let f = seen.borrow();
        assert_eq!(
            f["fileCount"],
            serde_json::json!(60),
            "fileCount 恒全量真数（⛔ 谎报规模）"
        );
        let files = f["files"].as_array().expect("files 在场");
        assert_eq!(
            files.len(),
            51,
            "清单折叠帽＝前 50 颗＋省略行: {}",
            files.len()
        );
        assert!(
            files[50].as_str().unwrap_or("").contains("还有 10 颗"),
            "省略行说人话: {}",
            files[50]
        );
        drop(f);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R452/#220 源码钉（R451 审查批）：认领压在人答窗**之前**＋approved 后的失败脸全走补偿行。
    /// 反向自证：认领挪到批后（旧形）＝claim 位置翻过 gate＝本钉红；失败支摘 rewind_fail＝计数红。
    #[test]
    fn rewind_claims_before_asking_and_books_every_post_approval_failure() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("fn agent_oc_rewind_blocking")
            .nth(1)
            .expect("rewind 命令没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        let claim = body
            .find("claim_pending_restore")
            .expect("单槽须原子认领（#220 L5——九分钟人答窗内第二枪不许再进）");
        let gate = body.find("rewind_gate(&root").expect("卡闸在");
        assert!(
            claim < gate,
            "认领压在人答窗之前（批前占位——查在批前置在批后＝竞窗，#220 L5）"
        );
        assert!(
            body.contains("release_pending_restore"),
            "认领后的失败要回收占位（#220 L5）"
        );
        assert!(
            body.matches("rewind_fail(").count() >= 6,
            "人点头后的失败脸都要补偿行（#220 M3）——现接 {} 处",
            body.matches("rewind_fail(").count()
        );
    }

    /// R507·R20（zcode-found 15 号档·两套账对账）源码钉：代码面**真回滚**的两条支（mode=code
    /// 的同步支＋mode=both 的读线程落定支）在 `restore_from_tree` 成功后必清 `.vv/undo-edit`
    /// 撤销包台账——包在 .vv 里双道排除（`is_vv_internal`）永不进影子/恢复，跨 rewind 原样
    /// 留盘＝stale 判据「包不在」说谎（回滚后点撤销＝「回滚态×撤销态」杂交盘面）。session 档
    /// （T0 盖回现文）代码面净不动＝不清（清了＝白丢一枪可撤——`rewinds_code` 旗分档）。
    /// 反向自证：摘任一处 consume_undo_edit＝本钉红。
    #[test]
    fn code_rewind_clears_undo_edit_ledger() {
        let src = include_str!("agent_oc.rs");
        // ① 同步支（mode=code）：restore 之后紧跟清台账
        let body = src
            .split("fn agent_oc_rewind_blocking")
            .nth(1)
            .expect("rewind 命令没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        let sync_restore = body
            .find("crate::agent_checkpoint::restore_from_tree(&root")
            .expect("同步代码回滚支没了");
        let sync_clear = body
            .find("crate::snapshots::consume_undo_edit(&root)")
            .expect("同步支真回滚后要清撤销包台账（R20——旧包跨 rewind 存活＝stale 判据说谎）");
        assert!(sync_clear > sync_restore, "同步支：清台账接在真回滚之后");
        // ② 读线程落定支（mode=both）：恢复 Ok 支按旗清台账
        let reader = src.split("stdout 读线程").nth(1).expect("读线程没了");
        let reader = compact(reader);
        let reader_restore = reader
            .find("restore_from_tree(&p.root,&p.tree)")
            .expect("读线程恢复支没了");
        let reader_clear = reader
            .find("crate::snapshots::consume_undo_edit(&p.root)")
            .expect("读线程 both 档真回滚后要清撤销包台账（R20）");
        assert!(
            reader_clear > reader_restore,
            "读线程支：清台账接在真回滚之后"
        );
        assert!(
            reader.contains("p.rewinds_code"),
            "读线程支要按 rewinds_code 旗分档（session 档白丢一枪可撤）"
        );
    }

    /// R499／R498-B 后半 源码锚①：换根让位口「先摘后杀」——EOF 读线程按 pid 对身份
    /// 报丧，单例先出册 ⇒ 换根断连的「连接中断」⛔ 上屏（线程已被换根清场，报丧＝噪声）；
    /// 反序（先杀后摘）＝报丧支看见挂名尸体 ⇒ 每次 swap 往新根面板塞假错。同根放回
    /// （A→B→A 中途没发话的会话不作废）。先切 `mod tests` 再 contains（本格那课）。
    #[test]
    fn retire_sidecar_takes_singleton_before_killing_child() {
        let src = include_str!("agent_oc.rs");
        let body = src.split("mod tests").next().unwrap_or("");
        let region = body
            .split("pub fn retire_sidecar_if_root_differs")
            .nth(1)
            .expect("换根让位口没了（第二颗持柄者——sidecar 整树押着旧根，杀树 A/B 实证）");
        assert!(
            region.contains("s.root == new_root"),
            "同根放回：A→B→A 中途没发话的会话不作废"
        );
        let take = region.find("guard.take()").expect("先摘：单例先出册再动手");
        let kill = region
            .find("s.child.kill()")
            .expect("后杀：进程点名接在摘册之后");
        assert!(take < kill, "先摘后杀——反序＝换根断连被误报「连接中断」");
    }

    /// R499／R498-B 后半 源码锚②：报丧只由「尸检时单例还挂这具 pid」的读线程发——
    /// EOF 交「连接中断」前要过 pid 身份这关（换根让位＝摘空后杀 ⇒ 不报；新单例已
    /// 顶上 ⇒ 不报）。
    #[test]
    fn eof_death_notice_only_from_record_holder() {
        let src = include_str!("agent_oc.rs");
        let body = src.split("mod tests").next().unwrap_or("");
        assert!(
            body.contains("was_holder = true"),
            "身份核对通过才记报丧权（按 pid 认领）"
        );
        assert!(
            body.contains("if was_holder {"),
            "只有认领者报丧——预期内断连 ⛔ 塞新根面板"
        );
    }

    /// R499 行为格（windows）：换根让位——异根 sidecar 摘杀（wait 落地＝尸身冷），
    /// 同根留着不作废。持柄归因记录：cwd／fs.watch 两说经 r499 机制证**排除**
    /// （Win10+ 进程 cwd 柄带 share-delete；node fs.watch 的目录柄同样不挡删——
    /// u53 红跑＋v499 实拍双证），真持柄是 sidecar 树里某颗无名柄，杀树 A/B 是
    /// 唯一实证（树死柄放）——故修法收整树、不追单柄，归因详见 46 号档。夹具＝真
    /// 进程假 sidecar（ping 自灭兜底；retire 只看 root 与进程死活）。清场铁律：
    /// 留下的也要收尸，⛔ 漏进程。
    #[test]
    #[cfg(windows)]
    fn retire_sidecar_if_root_differs_prunes_foreign_root_keeps_same_root() {
        fn fake_oc(root: &str) -> OcSidecar {
            let mut child = Command::new("ping")
                .args(["-n", "20", "127.0.0.1"])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()
                .unwrap();
            let stdin = child.stdin.take().expect("ping stdin 管道缺席");
            OcSidecar {
                child,
                stdin,
                _job: None,
                root: PathBuf::from(root),
                connection: OcConnection::default(),
                last_sid: std::sync::Arc::new(Mutex::new(String::new())),
                oc_session: std::sync::Arc::new(Mutex::new(String::new())),
                prompt_counts: std::sync::Arc::new(Mutex::new(HashMap::new())),
                roster: std::sync::Arc::new(Mutex::new(OcRoster::default())),
            }
        }
        // 异根 → 摘＋杀
        {
            *OC.lock().unwrap_or_else(|p| p.into_inner()) = Some(fake_oc("C:/r499-old"));
        }
        retire_sidecar_if_root_differs(Path::new("C:/r499-new"));
        assert!(
            OC.lock().unwrap_or_else(|p| p.into_inner()).is_none(),
            "异根 sidecar 要摘"
        );
        // 同根 → 留
        {
            *OC.lock().unwrap_or_else(|p| p.into_inner()) = Some(fake_oc("C:/r499-new"));
        }
        retire_sidecar_if_root_differs(Path::new("C:/r499-new"));
        let kept = OC.lock().unwrap_or_else(|p| p.into_inner()).is_some();
        // 清场：留下的收尸（⛔ 漏 ping 进程）
        if let Some(mut s) = OC.lock().unwrap_or_else(|p| p.into_inner()).take() {
            let _ = s.child.kill();
            let _ = s.child.wait();
        }
        assert!(kept, "同根 sidecar 不作废（A→B→A 中途没发话的会话还作数）");
    }

    #[test]
    fn host_approval_wait_line_carries_run_identity_and_explicit_state() {
        let start: Value =
            serde_json::from_str(host_approval_wait_line("front-1", "wait-1", true).trim_end())
                .unwrap();
        assert_eq!(
            start,
            serde_json::json!({
                "cmd": "host-approval-wait", "sessionId": "front-1", "waitId": "wait-1", "active": true,
            })
        );
        let end: Value =
            serde_json::from_str(host_approval_wait_line("front-1", "wait-1", false).trim_end())
                .unwrap();
        assert_eq!(
            end,
            serde_json::json!({
                "cmd": "host-approval-wait", "sessionId": "front-1", "waitId": "wait-1", "active": false,
            })
        );
    }

    /// R11（15 号档·竞态）功能尺：ordinal 预占的纯步——**读数＋进一＋last_sid 认领一次
    /// 成形**。旧形取数（prompt_count+1 只读）与进一（写成功后 `+= 1`）分两步 ⇒ 双轮
    /// 落窗＝同 ordinal 两颗检查点＋last_sid 后写盖先写（空 sid 事件回填错窗串窗）。
    /// 预占后：接连两轮 ordinal 单调不撞；认领即时（⛔ 等写成功才认——sidecar 启动期
    /// 空 sid 事件在写之前就该归本轮）；rewound 回拨后再预占从回拨点续。
    #[test]
    fn reserve_ordinal_claims_sid_and_advances_in_one_step() {
        let mut last_sid = String::new();
        // 首轮：count 0 ⇒ ordinal 1；last_sid 认领即时（写还没发生就已是本轮的）
        assert_eq!(reserve_ordinal(0, &mut last_sid, "ses-a"), 1);
        assert_eq!(
            last_sid, "ses-a",
            "认领即时——写成功前的空 sid 事件（sidecar 启动期错误族）已归本轮"
        );
        // 次轮：count 已进到 1 ⇒ ordinal 2——接连两轮不撞号（旧形：两轮都读 count+1＝撞）
        assert_eq!(reserve_ordinal(1, &mut last_sid, "ses-b"), 2);
        assert_eq!(
            last_sid, "ses-b",
            "后轮认领盖前轮（单槽语义——最新轮 owns 空 sid 回填）"
        );
        // rewound 读线程回拨（prompt_count = user_ord-1 = 1）后再预占：从回拨点续
        assert_eq!(reserve_ordinal(1, &mut last_sid, "ses-c"), 2);
        assert_eq!(last_sid, "ses-c");
    }

    /// R11 源码钉：预占一把锁＋压在慢工之前，且按模型会话分账。钉四面：①预占步
    /// （reserve_ordinal）在 run 里被 OC 锁包住；②预占压在秒级 shadow_commit 之前；
    /// ③预占落进当前模型会话的 prompt_counts；④写成功后的二次进一已摘。反向自证：
    /// 复辟旧形（取数与进一分两次取锁／全局计数）＝本格红。
    #[test]
    fn run_reserves_ordinal_atomically_before_the_slow_shadow_commit() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("pub fn run(app: AppHandle")
            .nth(1)
            .expect("run 没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        let lock = body.find("OC.lock()").expect("预占要持 OC 锁");
        let reserve = body
            .find("reserve_ordinal(")
            .expect("R11：预占步没接（ordinal 撞号源还在——取数与进一仍分两次取锁）");
        assert!(
            lock < reserve,
            "预占在锁内（读数＋进一＋认领一把锁——分两次取锁＝竞窗）"
        );
        let commit = body
            .find("crate::agent_checkpoint::shadow_commit(&cwd")
            .expect("影子 commit 没了");
        assert!(
            reserve < commit,
            "预占压在慢工（秒级 shadow_commit）之前——夹在中间＝双轮落窗撞号"
        );
        assert!(
            body.contains("counts.insert(prepared.oc_session.clone(),ord);"),
            "R11：预占要按模型会话落账（读数不落＝白占／全局计数＝跨会话撞号）"
        );
        // 按标识符边界认旧字段，别把合法的复数 prompt_counts 一并误判。
        let old_global_count = body.match_indices("s.prompt_count").any(|(at, hit)| {
            let before_ok = body[..at]
                .chars()
                .next_back()
                .map_or(true, |c| c != '_' && !c.is_alphanumeric());
            let after_ok = body[at + hit.len()..]
                .chars()
                .next()
                .map_or(true, |c| c != '_' && !c.is_alphanumeric());
            before_ok && after_ok
        });
        assert!(
            !old_global_count,
            "R11：旧全局 prompt_count 已摘（不得复活）"
        );
    }

    /// 会话隔离源码钉：prepare 必须先于检查点与 prompt；准备窗取消要当场收场，不能留下
    /// 「模型会话已建／检查点已记／prompt 却发出去」的无头轮。反向自证：把 checkpoint 或
    /// write_line 挪到 await_prepare 之前＝本格红。
    #[test]
    fn run_prepares_model_session_before_checkpoint_and_prompt() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("pub fn run(app: AppHandle")
            .nth(1)
            .expect("run 没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        let prepare = body.find("\"cmd\":\"prepare\"").expect("prepare 命令没了");
        let wait = body
            .find("await_prepare(&active_run,&prepare_ack)")
            .expect("prepare 握手没了");
        let commit = body
            .find("crate::agent_checkpoint::shadow_commit(&cwd")
            .expect("检查点影子没了");
        let write = body
            .find("write_line(&app,&cwd,&line)")
            .expect("prompt 写出没了");
        assert!(
            prepare < wait && wait < commit && commit < write,
            "先备模型会话→再记检查点→最后发 prompt"
        );
        let after_wait = &body[wait..];
        let writing = after_wait
            .find("OcRunPhase::Writing")
            .expect("准备后的写作相没了");
        let cancel = after_wait[..writing]
            .find("ifactive_run.cancelled.load(")
            .expect("准备后取消闸没了");
        let returned = after_wait[cancel..writing]
            .find("return;")
            .expect("取消必须当场 return");
        assert!(
            cancel < returned && cancel + returned < writing,
            "准备窗取消不得继续落检查点／发 prompt"
        );
    }

    /// 会话隔离源码钉：ordinal 与「最近改动」都按模型会话分账；session-bound 必须带本地
    /// 线程与模型会话两颗身份。反向自证：复活全局 prompt_count／去掉 prev_sha 过滤＝红。
    #[test]
    fn run_scopes_ordinals_and_recent_changes_to_model_session() {
        let src = include_str!("agent_oc.rs");
        let body = src
            .split("pub fn run(app: AppHandle")
            .nth(1)
            .expect("run 没了")
            .split("mod tests")
            .next()
            .unwrap();
        let body = compact(body);
        assert!(
            body.contains("counts.get(&prepared.oc_session)"),
            "ordinal 从本模型会话账面取数"
        );
        assert!(
            body.contains("counts.insert(prepared.oc_session.clone(),ord);"),
            "ordinal 落回本模型会话账面"
        );
        assert!(
            body.contains("filter(|c|c.oc_session==oc_session)"),
            "最近改动只能取同模型会话的上一颗影子"
        );
        let reader = src
            .split("stdout 读线程")
            .nth(1)
            .expect("读线程没了")
            .split("mod tests")
            .next()
            .unwrap();
        let reader = compact(reader);
        let bound = reader
            .split("ifetype==\"session-ready\"{")
            .nth(1)
            .expect("session-ready 臂没了");
        assert!(
            bound.contains("\"type\":\"session-bound\""),
            "准备回包要转成前端绑定事件"
        );
        assert!(
            bound.contains("\"localThreadId\":local_thread")
                && bound.contains("\"ocSessionId\":oc"),
            "绑定事件两颗身份缺一不可"
        );
    }

    /// 会话隔离源码钉：检查点列表与回滚都必须认请求的模型会话；未绑定新会话不得借
    /// latest／全局当前会话的检查点。反向自证：摘 retain／摘目标相等闸＝红。
    #[test]
    fn checkpoints_and_rewind_reject_cross_session_targets() {
        let src = include_str!("agent_oc.rs");
        let list = src
            .split("pub fn agent_oc_checkpoints")
            .nth(1)
            .expect("检查点命令没了")
            .split("mod tests")
            .next()
            .unwrap();
        let list = compact(list);
        assert!(
            list.contains(
                "ifsession_mode.as_deref()==Some(\"new\")&&target_session.is_none(){returnvec![];}"
            ),
            "未绑定新会话不借别家检查点"
        );
        assert!(list.contains("ifsession_mode.as_deref()==Some(\"resume\")&&target_session.is_none(){returnvec![];}"), "未绑定续会话不借别家检查点");
        assert!(
            list.contains("list.retain(|c|&c.oc_session==target);"),
            "列表按目标模型会话过滤"
        );
        let rewind = src
            .split("fn agent_oc_rewind_blocking")
            .nth(1)
            .expect("回滚命令没了")
            .split("mod tests")
            .next()
            .unwrap();
        let rewind = compact(rewind);
        let guard = rewind
            .find("matches!(session_mode.as_deref(),Some(\"new\"|\"resume\"))")
            .expect("未绑定回滚闸没了");
        let load = rewind
            .find("load_checkpoints(&root)")
            .expect("回滚读名册没了");
        assert!(guard < load, "先确认绑定再读／动检查点");
        assert!(
            rewind.contains("if!cp.oc_session.is_empty()&&&cp.oc_session!=target"),
            "⛔ 拿 A 会话 id 配 B 会话检查点（仅代码档也要拦）"
        );
        assert!(
            rewind.contains("\"ocSessionId\":cur_oc"),
            "revert 命令显式带目标模型会话"
        );
    }

    /// R12（15 号档·吞错）功能尺：ready 名册段**形状坏与缺席不同折**。缺席（老 sidecar
    /// 不带这段）＝全默认空——⛔ 当错误喊；形状坏（models 对不上型）＝modelsError 如实
    /// 带原因（旧形 `unwrap_or_default` 整段折默认——「读坏了」屏上装「没读过」，两族
    /// 不可分）。好形状照穿。wiring：读线程 ready 臂吃 roster_from_ready、旧形折叠已摘。
    /// 反向自证：Err 臂复辟 unwrap_or_default＝形状坏断言红。
    #[test]
    fn roster_from_ready_distinguishes_broken_shape_from_absent_segment() {
        // 形状坏：models 对不上型 ⇒ 空名册＋modelsError 带原因（对照 sidecar parseProviderRoster 正本口径）
        let broken = roster_from_ready(
            &serde_json::json!({ "type": "ready", "ocSession": "ses_1", "models": "oops" }),
        );
        assert!(
            broken.models.is_empty(),
            "形状坏＝空名册继续（⛔ 半份名册上屏）"
        );
        assert!(
            !broken.models_error.is_empty(),
            "形状坏要如实说（⛔ modelsError 空串＝装「没读过」）: {}",
            broken.models_error
        );
        assert!(
            broken.models_error.contains("形状不认"),
            "口径与 sidecar 正本对齐: {}",
            broken.models_error
        );
        // 缺席（老 sidecar）＝全默认空——⛔ 当错误喊
        let old = roster_from_ready(&serde_json::json!({ "type": "ready", "ocSession": "ses_1" }));
        assert!(
            old.models.is_empty() && old.default_model.is_empty() && old.models_error.is_empty(),
            "缺席段＝默认空（老 sidecar 兼容——别当错误喊）"
        );
        // 好形状照穿
        let ok = roster_from_ready(&serde_json::json!({
            "type": "ready", "ocSession": "ses_1",
            "models": [ { "id": "m1", "label": "M1", "connected": true } ],
            "defaultModel": "m1",
        }));
        assert_eq!(ok.models.len(), 1);
        assert_eq!(ok.models[0].id, "m1");
        assert!(ok.models_error.is_empty(), "好形状不带错（⛔ 无病呻吟）");
        // wiring：读线程 ready 臂吃 roster_from_ready；旧形折叠已摘
        let src = include_str!("agent_oc.rs");
        let reader = src
            .split("stdout 读线程")
            .nth(1)
            .expect("读线程没了")
            .split("mod tests")
            .next()
            .unwrap();
        assert!(
            reader.contains("let r = roster_from_ready(&e);"),
            "R12：读线程 ready 臂要吃 roster_from_ready（形状坏如实交回）"
        );
        assert!(
            !reader.contains("serde_json::from_value(e.clone()).unwrap_or_default()"),
            "R12：旧形折叠（读坏了装没读过）已摘"
        );
    }

    /// R25（15 号档·重启断层）功能尺：ready 行 server 现存用户消息数的摘取。病理：sidecar
    /// 重启续会话 ⇒ 新单例 prompt_count 归零，而 server 侧消息续存——下一条 prompt 的
    /// ordinal 从 1 数起＝与现存消息撞号（检查点 user_ordinal 指错、revert 按号定位指错
    /// 消息）。修＝sidecar 现读用户消息数随 ready 行上行、读线程回拨。缺席/非数＝None
    /// （老 sidecar 兼容——⛔ 回拨 0 覆盖，缺段＝不动账）。
    /// 反向自证：摘掉读线程回拨（或复辟 `unwrap_or(0)` 当缺段回 0）＝wiring 钉红。
    #[test]
    fn prompt_count_from_ready_rewinds_the_restarted_sidecar_to_server_truth() {
        // 在场＝Some(n)：重启续会话回拨到真实账面（server 现存 7 条用户消息 ⇒ 下一条从 8 数起）
        assert_eq!(
            prompt_count_from_ready(&serde_json::json!({ "type": "ready", "userMessageCount": 7 })),
            Some(7)
        );
        // 缺席（老 sidecar）＝None——不动账（⛔ 当 0 回拨：新会话之外的现账全被 0 覆盖）
        assert_eq!(
            prompt_count_from_ready(&serde_json::json!({ "type": "ready", "ocSession": "ses_1" })),
            None
        );
        // 非数（坏形）＝None——同缺席，⛔ 崩 ⛔ 瞎猜
        assert_eq!(
            prompt_count_from_ready(
                &serde_json::json!({ "type": "ready", "userMessageCount": "seven" })
            ),
            None
        );
        // wiring：读线程 ready 臂回拨 prompt_count（pid 对上才动——别家单例的账 ⛔ 碰）
        let src = include_str!("agent_oc.rs");
        let reader = src
            .split("stdout 读线程")
            .nth(1)
            .expect("读线程没了")
            .split("mod tests")
            .next()
            .unwrap();
        let reader = compact(reader);
        // 明确夹在相邻的 ready / session-ready 两臂之间——后者的 prepare 回包允许 count 缺省 0。
        let ready_branch = reader
            .split("ifetype==\"ready\"{")
            .nth(1)
            .expect("ready 臂没了")
            .split("ifetype==\"session-ready\"{")
            .next()
            .unwrap();
        assert!(
            ready_branch.contains("prompt_count_from_ready(&e)"),
            "R25：ready 臂要吃 prompt_count_from_ready（重启断层回拨源）"
        );
        assert!(
            ready_branch.contains("insert(ready_session,n)"),
            "R25：回拨要落进 ready 会话自己的账（读数不落＝白回拨／全局计数＝覆盖别会话）"
        );
        assert!(
            ready_branch.contains("!ready_session.is_empty()"),
            "R25：模型会话 id 缺席不得覆盖任何账"
        );
        assert!(
            ready_branch.contains("s.child.id()==pid"),
            "R25：回拨 pid 对上才动（别家单例的账 ⛔ 碰）"
        );
        // 反向钉：回拨 ⛔ 无条件——老 sidecar 缺段时不得拿 0 覆盖现账
        assert!(
            !ready_branch.contains("unwrap_or(0)"),
            "R25：缺段＝不动账（⛔ unwrap_or(0) 当缺段回 0＝覆盖现账）"
        );
    }
}
