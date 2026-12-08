/**
 * Webview → Rust 的线协议实现（对应 VS Code 扩展壳的 `extension/src/dispatch.ts`）。
 *
 * SPA 侧 `vscodeHost.rpc` 发出的信封是 `{ vvh:'req', id, method, args }`，
 * 本文件统一在 `vvh_request` 里解析、分发、回 `{ vvh:'res', id, ok, data|error }`（经 `vvh-message` 事件派发回前端）。
 * agent 的流式事件走 `vvh-message` 的 `{ vvh:'push', op:'agent', event }`，由 `agent.rs` 直接 emit。
 *
 * ⚠ 与扩展壳同一份方法名表（RPC_METHODS）。加一颗方法要三处一起改：这里 `dispatch` 的 `match`、
 *   前端 `vscodeHost` 真在调的方法、以及（若有）契约文档。
 */
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_dialog::DialogExt;

use crate::agent;
use crate::audit::{log, trace_id};
use crate::AppState;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::marker::PhantomData;
use std::sync::{atomic::Ordering, Mutex, MutexGuard, OnceLock};

/// 命令名＝`vvh_request`：前端垫片 `tauri.core.invoke('vvh_request', { msg: JSON.stringify(envelope) })`。
/// 回包不靠 invoke 的 return（前端忽略），而是 emit `vvh-message` 事件 → 垫片转成 window message。
///
/// ⚠ 信封**按 `vvh` 字段分道**，⛔ 一律当 RPC 派：
///   `req` = 请求/响应（下面 `dispatch` 的方法表）；`doc` = 文档通道（`ready`/`edit`，custom editor 那侧的同款方言）。
///   R161 的坏形状就是把这两种混成一种：DocApp 每 300ms  debounce 发一颗 `{vvh:'doc',op:'edit'}`，
///   到这里取 `method` 取不到 ⇒ 落 `未知方法: ` ⇒ **桌面壳里每次编辑都被丢掉，而且没人报错**
///   （回包 id="" 对不上任何 rpc 等待者，前端也听不见）。产品后果＝桌面壳⛔ 能存真文件，
///   于是上一批只好把用户推向 localStorage「独立模式」——那份东西工程目录与 agent 都看不见。
/// 失败串的**唯一构造处**（R165 两壳报错形状对齐）。
/// 为什么要有这颗：`dispatch.ts` 每条抛串都带机读前缀（`[API_BAD_ARGS] …`，词表正本 `toolRegistry.ts`），
/// 而 Rust 这边此前逐颗写裸中文（现读 grep `API_` **0** 命中）⇒ 同一次失败在两壳给出两种线索，
/// 按码分流的调用方（画布、更是要在最坏情况下自查的 agent）在桌面壳永远分不出来。
/// 前缀由构造保证 ⇒ ⛔ 有人在正文里手打 `[API_`（漂移闸⑫问的是"每条 Err 都走这颗"＋"码集⊆TS 词表"）。
pub(crate) fn errf(code: &str, msg: impl Into<String>) -> String {
    format!("[API_{}] {}", code, msg.into())
}

/// 从失败串首折出机读码（没有前缀＝`None`，⛔ 猜一颗）。
fn err_code(msg: &str) -> Option<&str> {
    let rest = msg.strip_prefix("[API_")?;
    let end = rest.find(']')?;
    (!rest[..end].is_empty()).then(|| &rest[..end])
}

/// 失败信封的唯一形状：`error` 给人读（带前缀），`code` 给机器读（从同一颗串折出来，⛔ 两个主人）。
fn failure_envelope(id: &str, err: &str) -> Value {
    let mut m: serde_json::Map<String, Value> = serde_json::Map::new();
    m.insert("vvh".into(), json!("res"));
    m.insert("id".into(), json!(id));
    m.insert("ok".into(), json!(false));
    m.insert("error".into(), json!(err));
    if let Some(c) = err_code(err) {
        m.insert("code".into(), json!(c));
        // #119：人面拒单必带"下一步"。客户端（`vscodeHost.ts::hostReject`）与屏幕（`CanvasApp.tsx:147`
        // 那句 `— 下一步`）两环早就认这颗键了，桌面此前⛔ 发过＝那句在独立桌面上恒假。句子按 code 查表，
        // ⛔ 在此现造第二套说明书（表的主人＝`gates::hint_for`，扩展壳每道闸自己那句更具体的照旧优先）。
        m.insert("hint".into(), json!(crate::gates::hint_for(c)));
    }
    Value::Object(m)
}

/// 名册上没有这颗方法（TS 侧同一维＝`executeTool` 的 `not-registered` + `[API_NOT_REGISTERED]`）。
fn unknown_method(method: &str) -> String {
    errf("NOT_REGISTERED", format!("未知方法: {method}"))
}

/// ⚠ `async` 标记＝把这颗命令挪出主线程（Tauri 文档：不带 async 的命令在主线程执行）。
/// §4#2 下半颗之后 Rpc 支路里有 `blocking_save_file`（原生另存框）——插件文档明写 blocking 族
/// ⛔ 在主线程用（主线程上＝把事件泵堵死＝对话框永远出不来）；其余路径全是线程安全件
/// （Mutex 状态、fs、emit），挪线程零行为差。
#[tauri::command(async)]
pub fn vvh_request(app: AppHandle, state: State<AppState>, msg: String) {
    let parsed: Value = match serde_json::from_str::<Value>(&msg) {
        Ok(v) => v,
        Err(_) => {
            let _ = app.emit(
                "vvh-message",
                failure_envelope("", &errf("BAD_ARGS", "信封不是合法 json")),
            );
            return;
        }
    };
    match route(&parsed) {
        Route::Doc => doc_channel(&app, &state, &parsed),
        Route::Rpc => {
            // R324-R325／#193：真起窗/spawn 六臂的效应缝（SpawnFx）——另存框/落点/explorer/agent 子进程/开档
            // 这些"无头 cargo 量不到"的宿主效应从五颗臂里拆出来交这一处构造；生产绑定零行为差
            // （与溶解前同一颗 tauri-plugin-dialog、同一颗 explorer、同一颗 agent::run、同一颗 emit），
            // 成对尺里＝记录器/预置答案。真窗/spawn 本体仍归真机点验（③）。
            let root = project_root(&state);
            let method = parsed.get("method").and_then(|v| v.as_str()).unwrap_or("");
            let doc_write = matches!(
                method,
                "writeTextFile"
                    | "restoreSnapshot"
                    | "replaceInProject"
                    | "undoReplaceBatch"
                    | "copyPath"
            )
            .then(|| state.doc_write.lock().unwrap());
            let fx = SpawnFx {
                // 人面另存框（§4#2 下半颗）：blocking_save_file ⛔ 主线程 ⇒ 本命令 async（顶上那颗标记）。
                pick_export: &|safe: &str| {
                    // R336 真机实锤（与 open_project 同一颗病）：⛔ set_parent——本命令 async＝另存框
                    // 开在非主线程，跨线程 owner 同样把 rfd 的 Show 永挂（框不开・命令无声卡死）。
                    let mut dlg = app.dialog().file().set_directory(&root).set_file_name(safe);
                    if let Some((label, ext)) = dialog_filter(safe) {
                        dlg = dlg.add_filter(label, &[ext.as_str()]);
                    }
                    // 闭包按 SpawnFx 契约交裸串（errf 包装在 `_at` 臂）⇒ match 而非 `.map_err`：
                    // tauriMirror ⑫ 那把尺对 map_err 只认 errf 开头，这里是裸串契约唯一的合法产地。
                    match dlg.blocking_save_file() {
                        None => Ok(None),
                        Some(picked) => match picked.into_path() {
                            Ok(p) => Ok(Some(p)),
                            Err(e) => Err(format!("另存路径解不开: {e}")),
                        },
                    }
                },
                // R212·§4#2 收尾：人面导出落点由本宿主自己记（写盘成功那一刻；agent 面 save_export ⛔ 记——两壳同尺）。
                record_landing: &|path: &Path| {
                    *state.last_export.lock().unwrap() = Some(path.to_path_buf());
                },
                last_export: &|| state.last_export.lock().unwrap().clone(),
                // R496（升面批）：spawn 形抽成 `open_path_in_explorer` 一颗实体——`fs.revealInOS`
                // 上 MCP 面后有两处吃它（生产 fx 与 `reveal_in_os_mcp`），⛔ 两处各写一份 spawn 形。
                // R212/R420 教训与裸串契约的正文全随实体走，见那颗函数。
                open_path: &|arg: &str| open_path_in_explorer(arg),
                // R163-B：桥先于 agent 起（幂等；扩展壳同工程在服务＝探活让位）。R163-C：带 app＝桥上 requiresApproval 能上屏。
                run_agent: &|cwd: &Path, args: Value| {
                    crate::mcpserver::ensure(cwd.to_path_buf(), app.clone());
                    agent::run(app.clone(), cwd.to_path_buf(), args);
                },
                // R504（#193 A4 导航批）：开档效应抽成 `open_doc_effect` 一颗实体——mcp 面
                // `host.openDoc`（`TauriHost::open_doc`）与这颗生产 fx 都吃它，⛔ 两处各写一份效应。
                open_doc: &|rel: &str| open_doc_effect(&app, &state, rel),
            };
            let envelope = rpc_reply(&root, &parsed, &|op| push_desktop_op(&app, &state, op), &fx);
            if doc_write.is_some() {
                refresh_current_doc_if_changed_locked(&app, &state);
            } else {
                refresh_current_doc_if_changed(&app, &state);
            }
            let _ = app.emit("vvh-message", envelope);
        }
        // 认不出的信封 kinds 要留痕（静默丢弃＝下一族"改了没反应"从这里长出来）
        Route::Other(kind) => eprintln!("[vv-host] 丢下不认识的信封: vvh={kind:?}"),
        // 画布 ready 握手：桌面壳此刻**没有**挂起的编译单要冲（源由画布自取，见 `listSources`/`readSource`），
        // 所以这一支什么都不做——与上面那句"不认识"分开写，宿主日志里只剩真异常。
        Route::Handshake => {}
        // R502 A1：画布回执（sim.* 回程）。递送侧自滤 op/id（别家 res 回包⛔ 误吞）；
        // 无等待者＝静默丢（画布迟到/自发的回执是正常噪声，⛔ 占日志）。
        Route::CanvasAck => {
            crate::canvas_ack::deliver(&parsed);
        }
    }
}

/// 信封分道。⚠ 这颗函数存在的全部理由＝R161 的坏形状：当时**没有分道**，任何信封都当 RPC 解，
/// 于是 `{vvh:'doc',op:'edit'}` 取不到 `method` ⇒ 落「未知方法」黑洞 ⇒ 桌面壳编辑静默丢。
/// 分道本身是纯函数，下面的 `#[cfg(test)]` 三臂直接打它（⛔ 起窗也能证）。
#[derive(Debug, PartialEq)]
pub enum Route {
    Rpc,
    Doc,
    /// 画布挂载完那句 `{vvh:'push',op:'ready'}`（"装载好了，把挂起的编译单推过来"）。
    /// 它借了推送的方向名——`push` 本来是宿主→webview 的单向通道，VS Code 侧 `extension.ts` 认得。
    /// 桌面壳⛔ 挂起的单可冲（画布自取源），但这是**认得的词**：走 `Other` 会每开一次画布
    /// 就在宿主日志留一句"丢下不认识的信封"，把已知握手记成未知＝真机取证时分不出哪条才是坏消息。
    Handshake,
    /// R502 A1：画布回执 `{vvh:'res',op:'canvasAck',id,ok,payload}`（sim.* 六颗的回程——
    /// 画布执行完宿主 push 的 canvasCmd 后按 id 回报）。递送侧＝`canvas_ack::deliver`（无
    /// 等待者静默丢）；等待侧＝`mcpserver::sim_push_tool` 的 5000ms 帽（到点 TOOL_TIMEOUT）。
    CanvasAck,
    Other(String),
}
pub fn route(msg: &Value) -> Route {
    match msg.get("vvh").and_then(|v| v.as_str()).unwrap_or("") {
        "req" => Route::Rpc,
        "doc" => Route::Doc,
        "push" => Route::Handshake,
        "res" => Route::CanvasAck,
        other => Route::Other(other.to_string()),
    }
}

/// 文档信封的入向 op（纯函数）：`Edit` 带正文——`Some("")` 是**合法的清空**，`None` 是"信封压根没带正文"
/// （缺字段或类型不合）⇒ 那一形由 `doc_channel` 拒掉（#134：旧代码 `unwrap_or("")` 把两者折成同一颗，
/// 于是一颗坏信封就把用户那份 `.djs` 清空，而账上记的是 `auto` 成功）。
pub enum DocAct<'a> {
    Ready,
    Edit(Option<&'a str>),
    /// 画布把实解真相交宿主落表（`{vvh:'doc',op:'completeBindings',docName,hits}`）＝提示条「写全配置」。
    /// R169 之前这颗 op 落 `Other` ⇒ 桌面壳按下去一个字都不出现（而假宿主会回一句 `bindingsWritten`，
    /// 闸门量不到真宿主的哑——名册尺⑮钉的就是这一族）。
    CompleteBindings,
    Other(&'a str),
}

pub fn doc_act(msg: &Value) -> DocAct<'_> {
    match msg.get("op").and_then(|v| v.as_str()).unwrap_or("") {
        "ready" => DocAct::Ready,
        "edit" => DocAct::Edit(msg.get("content").and_then(|v| v.as_str())),
        "completeBindings" => DocAct::CompleteBindings,
        other => DocAct::Other(other),
    }
}

pub(crate) fn doc_edit_revision_error(
    msg: &Value,
    current_doc: &str,
    current_revision: u64,
) -> Option<(&'static str, String)> {
    let doc_name = match msg.get("docName").and_then(|v| v.as_str()) {
        Some(name) if !name.is_empty() => name,
        _ => {
            return Some((
                "badDocName",
                "doc:edit 信封没带有效的 docName（不知道这份正文属于哪颗文档）".to_string(),
            ))
        }
    };
    if doc_name != current_doc {
        return Some(("wrongDoc", format!("doc:edit 指向 {doc_name}，当前画布是 {current_doc}（旧画布的迟到保存不能覆盖当前文档）")));
    }
    let base_revision = match msg.get("baseRevision").and_then(|v| v.as_u64()) {
        Some(revision) => revision,
        None => {
            return Some((
                "badRevision",
                "doc:edit 信封没带有效的 baseRevision（无法确认这份正文是否基于当前版本）"
                    .to_string(),
            ))
        }
    };
    if base_revision != current_revision {
        return Some(("staleEdit", format!("doc:edit 基于第 {base_revision} 版，当前文件已是第 {current_revision} 版（旧正文没有覆盖新内容）")));
    }
    None
}

/// R323／#201：`completeBindings` 信封的两支形状闸（纯函数——判据收在这儿，`doc_channel` 那臂只管
/// 上账/发脸，`cargo test` ⛔ 起窗就钉得住）。两支旧形都折成没给：`docName` 给了但⛔ 是字符串
/// （扩展壳 `String()` 消毒成怪名并把表写进那层，这里却 `as_str().unwrap_or("")` 退回当前文档
/// ＝同一份坏信封两种下落）；`hits` 缺失或⛔ 是数组（两壳都折成空批＝回 `bindingsWritten:0`
/// 而账记 auto，#178 那族「报成功而零行」的 doc 线版本）。显式 `[]` 照收（「这批就是零张」是
/// 调用方说得出的真话）；缺 `docName`／空串也照收（没指名＝当前文档，两壳既有真话）。
/// 交回 `Some((reason, why))`＝拒单（reason 进 `editRefused` 与账的 digest，why 两壳逐字同串）；`None`＝过关。
fn complete_bindings_shape_error(msg: &Value) -> Option<(&'static str, String)> {
    if let Some(v) = msg.get("docName") {
        if !v.is_string() {
            return Some(("badDocName", "doc:completeBindings 信封的 docName 给了但不是字符串（旧形两壳一张消毒成怪名写表、一张退回当前文档），已拒这一枪没动盘".to_string()));
        }
    }
    match msg.get("hits") {
        Some(v) if v.is_array() => None,
        _ => Some(("badHits", "doc:completeBindings 信封的 hits 缺失或不是数组（「这批就是零张」要显式交 []），已拒这一枪没动盘".to_string())),
    }
}

/// H2（账本卷七十九）：doc 通道 `completeBindings` 的 hits **逐颗**闸——`complete_bindings_shape_error`
/// 管信封（docName/hits 类型），这颗管颗内（ctx/name/file 形状＋非空 ctx/file 的路径形状，判据
/// ＝`hits_shape_error`，与 mcp 线同一颗）。旧形红脸：数字 ctx 折进 `complete_plan` 炸 panic 级
/// 脏值、name 含 `::` ⇒ 三段键真落表。拒单脸复用 reason=`badHits`（⛔ 新造词表 token——画布按
/// reason 分支），why 与扩展壳 `customEditors` 逐字同串（中性路径句绕开两壳 ruler 文本差）。
fn complete_bindings_hits_error(msg: &Value) -> Option<(&'static str, String)> {
    let hits = msg.get("hits").and_then(|v| v.as_array())?;
    hits_shape_error(hits).map(|why| {
        (
            "badHits",
            format!("doc:completeBindings 没动：{why}；已拒这一枪没动盘"),
        )
    })
}

/// R423（写帽批次欠账①）：doc 通道 `edit` 信封的**字节帽**闸——判据收在这颗纯函数（与
/// `complete_bindings_shape_error` 同款：`cargo test` ⛔ 起窗就钉得住），`doc_channel` 那臂只管
/// 拒单上屏/上账/⛔ 动盘。帽复用手动写那一族的同一颗 `TEXT_WRITE_CAP`（⛔ 第二套数字）：旧形这条线
/// **无帽**——同一份正文走手动写线（`write_text_at`）会被 `[API_TOO_LARGE]` 拒，走自动保存却直接写盘
/// ＝"手动被拒、自动却过"的分裂。超帽回 `editRefused`（reason=`tooLarge`），why 点名实到字节数与
/// 上限两颗数（DocApp 的 editRefused 兜底条逐字上屏，用户要看得见"超了多少、帽在哪"）。
fn doc_edit_cap_reject(content: &str) -> Option<String> {
    let bytes = content.as_bytes().len() as u64;
    if bytes > TEXT_WRITE_CAP {
        return Some(format!("doc:edit 没写：正文 {} 字节超帽 {}（与手动保存同帽），盘上那份原样保留、你画的还在画布上", bytes, TEXT_WRITE_CAP));
    }
    None
}

/// 文档通道（`{vvh:'doc', ...}`），词汇与扩展壳 `customEditors.ts` 逐字同一套：
/// `ready`→宿主推 `init`；`edit`→写盘，写失败→回 `revert`（交磁盘真值，⛔ 让画布揣着一份存不下的内容）；
/// `completeBindings`→把画布实解真相落进该文档目录层的绑定表，回 `bindingsWritten`。
/// 出向五颗＝`init`/`revert`/`siblings`/`bindingsWritten`/`editRefused`（名册尺⑮与漂移闸⑥ 钉两壳同一套词）。
/// ⚠ `editRefused`（R200／#140）＝**策略拒**（闸②前半把这条线关了）**或形状拒**（R323／#201：
/// `completeBindings` 的 `docName`/`hits` 形状不合，reason＝`badDocName`/`badHits`）**或帽拒**（R423：
/// `edit` 正文超 `TEXT_WRITE_CAP`，reason＝`tooLarge`，与手动保存同帽）：⛔ 动盘、⛔ 走 `revert`——
/// 那一支的语义是"拿磁盘真值盖回画布"，用在策略拒上＝替用户把刚画的工作删了。
/// ⚠ 这条线自 #140 起**过闸**：`doc:edit` 与 `doc:completeBindings` 落盘前先问 `gates::channel_open(contract,"doc")`。
/// 闸②的前半（R200／#140）：文档通道那条**线**被工程关掉时，这一枪⛔ 动盘。
///
/// 三件事分开对待（本项目反复登记的那一族）：
///  · ⛔ **revert**——revert 的语义是"拿磁盘真值盖回画布"，那是**写失败**那一支的修法；策略拒掉时用户画布上
///    刚画的东西还在，盖一次＝替他把工作删了（数据丢失，比"没存上"重得多）。所以发的是 `editRefused`。
///  · ⛔ **静默**——那句"哪份档哪颗键关掉了这条线"要上屏（画布按 `reason` 说话），并写进账：verdict 走
///    `verdict_for("SURFACE_DENIED")`＝`surface-denied`，⛔ 再像旧版那样把这条线的下落记成写死的 `auto`。
///  · ⛔ **就地给按钮**？这里⛔ 给：那条线是工程作者显式关的，产品替用户翻开它＝闸⛔ 兑现（登记＝#143 的
///    "屏幕只说出出处，改由工程档做"，就地开关归 #155）。
/// 交回 `true`＝这条线关着、那一枪已被这里拒掉，调用方⛔ 再往下写。
fn doc_line_closed(
    app: &AppHandle,
    state: &State<AppState>,
    trace: &str,
    refused: &str,
    ms: u128,
    digest: &Value,
) -> bool {
    let root = project_root(state);
    let contract = crate::gates::effective(&root).contract;
    if crate::gates::channel_open(&contract, "doc") {
        return false;
    }
    let why = ".vv/api.json → surfacesGlobal.doc=false";
    eprintln!("[vv-host] doc:{refused} 被闸②拒（这条线整台关掉）");
    let _ = app.emit(
        "vvh-message",
        json!({
            "vvh": "doc", "op": "editRefused", "refused": refused, "reason": "surfaceDenied",
            "why": why, "trace": trace
        }),
    );
    let name = format!("doc:{refused}");
    log(
        &root,
        name.as_str(),
        crate::gates::verdict_for("SURFACE_DENIED"),
        ms,
        trace,
        digest,
        Some(why),
        "desktop",
        "doc",
    );
    true
}

fn emit_doc_revert(
    app: &AppHandle,
    rel: &str,
    content: &str,
    reason: &str,
    why: &str,
    revision: u64,
    trace: &str,
) {
    let _ = app.emit(
        "vvh-message",
        json!({
            "vvh": "doc", "op": "revert", "docName": rel, "content": content,
            "reason": reason, "why": why, "revision": revision, "trace": trace
        }),
    );
}

fn emit_doc_read_failed(app: &AppHandle, rel: &str, why: &str, trace: &str) {
    let _ = app.emit(
        "vvh-message",
        json!({
            "vvh": "doc", "op": "docReadFailed", "docName": rel,
            "reason": "readFailed", "why": why, "trace": trace
        }),
    );
}

fn read_doc_disk(root: &Path, rel: &str) -> Result<String, String> {
    fs::read_to_string(root.join(rel)).map_err(|error| format!("{rel} 读不出：{error}"))
}

fn doc_channel(app: &AppHandle, state: &State<AppState>, msg: &Value) {
    match doc_act(msg) {
        DocAct::Ready => {
            let _write = state.doc_write.lock().unwrap();
            if let Some(rel) = current_doc(state) {
                let _ = send_init(app, state, &rel, false);
            }
        }
        DocAct::Edit(content) => {
            let _write = state.doc_write.lock().unwrap();
            let t0 = std::time::Instant::now();
            let trace = trace_id();
            let rel = match current_doc(state) {
                Some(r) => r,
                None => {
                    eprintln!(
                        "[vv-host] doc edit 到来时没有打开的文档（不该发生：没有 init 就没有画布）"
                    );
                    return;
                }
            };
            match take_current_doc_disk_change(state) {
                Ok(Some((back, disk_revision))) => {
                    let why = format!("doc:edit 到来前盘上正文已变化（当前第 {disk_revision} 版），旧画布正文没有覆盖它");
                    eprintln!("[vv-host] 拒写 {rel}: {why}");
                    emit_doc_revert(app, &rel, &back, "staleEdit", &why, disk_revision, &trace);
                    log(
                        &project_root(state),
                        "doc:edit",
                        crate::gates::verdict_for("BAD_REQUEST"),
                        t0.elapsed().as_micros(),
                        &trace,
                        &json!({ "reason": "externalEdit" }),
                        Some(&why),
                        "desktop",
                        "doc",
                    );
                    return;
                }
                Ok(None) => {}
                Err(error) => {
                    let why = format!("doc:edit 到来前无法读取当前文档，未覆盖文件：{error}");
                    eprintln!("[vv-host] 拒写 {rel}: {why}");
                    emit_doc_read_failed(app, &rel, &why, &trace);
                    log(
                        &project_root(state),
                        "doc:edit",
                        crate::gates::verdict_for("HANDLER_ERROR"),
                        t0.elapsed().as_micros(),
                        &trace,
                        &json!({ "reason": "readFailed" }),
                        Some(&why),
                        "desktop",
                        "doc",
                    );
                    return;
                }
            }
            let revision = state.doc_revision.load(Ordering::SeqCst);
            if let Some((reason, why)) = doc_edit_revision_error(msg, &rel, revision) {
                if reason == "staleEdit" {
                    let back = match read_doc_disk(&project_root(state), &rel) {
                        Ok(back) => back,
                        Err(error) => {
                            let why = format!("{why}；且磁盘真值也读不出：{error}");
                            eprintln!("[vv-host] 拒写 {rel}: {why}");
                            emit_doc_read_failed(app, &rel, &why, &trace);
                            log(
                                &project_root(state),
                                "doc:edit",
                                crate::gates::verdict_for("HANDLER_ERROR"),
                                t0.elapsed().as_micros(),
                                &trace,
                                &json!({ "reason": "readFailed" }),
                                Some(&why),
                                "desktop",
                                "doc",
                            );
                            return;
                        }
                    };
                    emit_doc_revert(app, &rel, &back, reason, &why, revision, &trace);
                } else {
                    let _ = app.emit(
                        "vvh-message",
                        json!({
                            "vvh": "doc", "op": "editRefused", "refused": "edit", "reason": reason,
                            "why": why, "trace": trace
                        }),
                    );
                }
                let verdict = if reason == "staleEdit" {
                    crate::gates::verdict_for("BAD_REQUEST")
                } else {
                    crate::gates::verdict_for("BAD_ARGS")
                };
                log(
                    &project_root(state),
                    "doc:edit",
                    verdict,
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "reason": reason }),
                    Some(&why),
                    "desktop",
                    "doc",
                );
                return;
            }
            // 闸②前半问在**动盘之前**（#140：旧版这条线⛔ 过任何闸，工程关掉端点后画布照写）。
            if doc_line_closed(
                app,
                state,
                &trace,
                "edit",
                t0.elapsed().as_micros(),
                &json!({ "reason": "surfaceDenied" }),
            ) {
                return;
            }
            let path = project_root(state).join(&rel);
            let Some(content) = content else {
                // #134：信封没带正文＝坏信封，⛔ 读成"用户把画布清空了"。旧形状把它折成空串继续写 ⇒
                // 那份 .djs 被清空、账上却记 `auto` 成功。拒这一枪并把磁盘真值交回，画布与账都说得出为什么。
                let why = "doc:edit 信封没带正文（content 缺或不是字符串），已保留盘上那份";
                let back = match read_doc_disk(&project_root(state), &rel) {
                    Ok(back) => back,
                    Err(error) => {
                        let why = format!("{why}；但磁盘真值也读不出：{error}");
                        eprintln!("[vv-host] 拒写 {rel}: {why}");
                        emit_doc_read_failed(app, &rel, &why, &trace);
                        log(
                            &project_root(state),
                            "doc:edit",
                            crate::gates::verdict_for("HANDLER_ERROR"),
                            t0.elapsed().as_micros(),
                            &trace,
                            &json!({ "reason": "readFailed" }),
                            Some(&why),
                            "desktop",
                            "doc",
                        );
                        return;
                    }
                };
                remember_doc_disk(state, &rel, &back);
                eprintln!("[vv-host] 拒写 {rel}: {why}");
                emit_doc_revert(app, &rel, &back, "missingContent", why, revision, &trace);
                log(
                    &project_root(state),
                    "doc:edit",
                    crate::gates::verdict_for("BAD_ARGS"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "reason": "missingContent" }),
                    Some(why),
                    "desktop",
                    "doc",
                );
                return;
            };
            // R423（写帽批次欠账①）：自动保存与手动保存同帽（`doc_edit_cap_reject`，同一颗 TEXT_WRITE_CAP）。
            // 超帽＝拒（`editRefused` reason=`tooLarge`），⛔ 动盘、⛔ revert——盖回磁盘真值＝替用户把
            // 刚画的删了；拒的语义与策略/形状拒那两支同一套（判据问在 create_dir_all **之前**，⛔ 留空目录）。
            if let Some(why) = doc_edit_cap_reject(content) {
                eprintln!("[vv-host] 拒写 {rel}: {why}");
                let _ = app.emit(
                    "vvh-message",
                    json!({
                        "vvh": "doc", "op": "editRefused", "refused": "edit", "reason": "tooLarge",
                        "why": why, "trace": trace
                    }),
                );
                log(
                    &project_root(state),
                    "doc:edit",
                    crate::gates::verdict_for("TOO_LARGE"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "reason": "tooLarge", "bytes": content.len() }),
                    Some(&why),
                    "desktop",
                    "doc",
                );
                return;
            }
            // R458 / zcode-found 02-N3：doc 自动保存是第五种快照族写面（write_with_snapshot
            // 直写）。current_doc 的 rel 字面全在根内，但父链若有 junction 仍会写到工程外；
            // 拒写要沿 doc 通道自己的 editRefused 形状说出口并留一行账（⛔ 静默）。
            let root = project_root(state);
            if let Err(why) = refuse_link_escape(&root, &path, "doc:edit", "写", true) {
                eprintln!("[vv-host] 拒写 {rel}: {why}");
                let _ = app.emit("vvh-message", json!({
                    "vvh": "doc", "op": "editRefused", "refused": "edit", "reason": "linkEscape",
                    "why": why, "trace": trace
                }));
                log(
                    &root,
                    "doc:edit",
                    crate::gates::verdict_for("BAD_REQUEST"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "reason": "linkEscape" }),
                    Some(&why),
                    "desktop",
                    "doc",
                );
                return;
            }
            if let Some(parent) = path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let w = crate::snapshots::write_with_snapshot(
                &project_root(state),
                &path,
                content.as_bytes(),
            );
            // ⚠ 这四行账的 `channel` 一律记 `doc`（#140）：旧版记 `ui`＝"这条线是哪条"在账上答不出，
            // 而 `sys.selfCheck` 的 denials 正拿那颗字段说事。verdict 也不再写死 `auto`——
            // 能走到这里＝闸②前半刚放行过（`doc_line_closed` 交回 false），`auto` 此刻才是**derive 出来的**。
            if let Err(e) = w {
                // 回一份磁盘真值：画布据此重铺，用户看到的⛔ 是自己那份"其实没存进去"的假象。
                // `reason` 带"为什么回退"——画布据此把这句话上屏（不带＝用户视角是"我改的东西自己消失了"）。
                eprintln!("[vv-host] 文档写入失败 {rel}: {e}");
                let back = match read_doc_disk(&project_root(state), &rel) {
                    Ok(back) => back,
                    Err(error) => {
                        let why = format!("文档写入失败：{e}；磁盘真值也读不出：{error}");
                        emit_doc_read_failed(app, &rel, &why, &trace);
                        log(
                            &project_root(state),
                            "doc:edit",
                            "error",
                            t0.elapsed().as_micros(),
                            &trace,
                            &json!({ "bytes": content.len() }),
                            Some(&why),
                            "desktop",
                            "doc",
                        );
                        return;
                    }
                };
                remember_doc_disk(state, &rel, &back);
                let why = e.to_string();
                emit_doc_revert(app, &rel, &back, "writeFailed", &why, revision, &trace);
                log(
                    &project_root(state),
                    "doc:edit",
                    "error",
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "bytes": content.len() }),
                    Some(&why),
                    "desktop",
                    "doc",
                );
            } else {
                remember_doc_disk(state, &rel, content);
                // UI-PENDING-61-1/61-2：写成功要有一声可核对的回执——前端只有拿到同一
                // revision＋同一字节数的 `saved` 才敢把 tab 的 ● 摘掉/允许关闭。
                let _ = app.emit(
                    "vvh-message",
                    json!({
                        "vvh": "doc", "op": "saved", "docName": rel,
                        "revision": revision, "bytes": content.as_bytes().len(), "trace": trace
                    }),
                );
                log(
                    &project_root(state),
                    "doc:edit",
                    "auto",
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "bytes": content.len() }),
                    None,
                    "desktop",
                    "doc",
                );
            }
        }
        DocAct::CompleteBindings => {
            let t0 = std::time::Instant::now();
            let trace = trace_id();
            // 这条也是写面（落该文档目录层的绑定表），闸②前半同问（#140）。
            if doc_line_closed(
                app,
                state,
                &trace,
                "completeBindings",
                t0.elapsed().as_micros(),
                &json!({ "reason": "surfaceDenied", "op": "completeBindings" }),
            ) {
                return;
            }
            // R323／#201：形状闸——判据收在 `complete_bindings_shape_error`（纯函数），这里只管三件事：
            // 拒单上屏（`editRefused`，reason 分得出哪颗键错）・上账（`BAD_REQUEST`＝error）・⛔ 动盘
            // （⛔ 静默 no-op、⛔ 让用户自己猜哪颗键打错——why 两壳逐字同串）。
            // H2（账本卷七十九）：信封过了还得逐颗过（`complete_bindings_hits_error`）——数字 ctx
            // 消毒成幽灵键、name 含 :: 三段键，旧形都真落表；拒单脸同用 badHits（⛔ 新造 token）。
            if let Some((reason, why)) =
                complete_bindings_shape_error(msg).or_else(|| complete_bindings_hits_error(msg))
            {
                eprintln!("[vv-host] doc:completeBindings 拒单（{reason}）：{why}");
                let _ = app.emit(
                    "vvh-message",
                    json!({
                        "vvh": "doc", "op": "editRefused", "refused": "completeBindings",
                        "reason": reason, "why": why, "trace": trace
                    }),
                );
                log(
                    &project_root(state),
                    "doc:completeBindings",
                    crate::gates::verdict_for("BAD_REQUEST"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "reason": reason, "op": "completeBindings" }),
                    Some(&why),
                    "desktop",
                    "doc",
                );
                return;
            }
            match complete_bindings(app, state, msg) {
                // 账上那颗 verdict 由**这一跑的下落**算（#145／#134 那一族落到通道面）：旧形无论写成什么样都记 `auto`。
                Ok(_) => log(
                    &project_root(state),
                    "doc:completeBindings",
                    "auto",
                    t0.elapsed().as_micros(),
                    &trace,
                    &json!({ "op": "completeBindings" }),
                    None,
                    "desktop",
                    "doc",
                ),
                Err(e) => {
                    eprintln!("[vv-host] 绑定表落盘失败（completeBindings）：{e}");
                    log(
                        &project_root(state),
                        "doc:completeBindings",
                        "error",
                        t0.elapsed().as_micros(),
                        &trace,
                        &json!({ "reason": "writeFailed", "op": "completeBindings" }),
                        Some(e.as_str()),
                        "desktop",
                        "doc",
                    );
                }
            }
        }
        DocAct::Other(op) => eprintln!("[vv-host] doc 通道收到不认识的 op: {op}"),
    }
}

fn project_root(state: &State<AppState>) -> PathBuf {
    state.project_dir.lock().unwrap().clone()
}

/// 工程 .djs 文档盘点（跳过隐藏/node_modules/dist/target，`/` 分隔相对名）。
/// R172：交回的是 `(清单, 一共几颗, 帽有没有咬下去)` 三颗——只交一串＝页面说不出"共几份、只画了几份"。
fn scan_docs(root: &Path) -> (Vec<String>, usize, bool) {
    cap_info(scan_rels(root, &["djs"]))
}

/// 编译域源码清单（`listSources` 的数据源＝桌面画布"选一颗 .v 出图"的第一颗原语）。
fn list_sources(root: &Path) -> (Vec<String>, usize, bool) {
    cap_info(scan_rels(root, &VERILOG_EXT))
}

/// 帽只咬在**给人看的那份列表**上。咬在走树里＝同一棵工程在两颗壳各列一批，而且>200 颗源码时
/// 屏幕上一句"只列了前 200 颗"都不会有（扩展壳的模块树今天没帽，摘帽留列表这一刀的理由在此）。
/// ⚠ `total` 是**帽前**那颗数（`scan_rels` 交的是全量，帽只在这一手咬），所以工程里有 1000 份时
/// 页面能老实说出"共 1000 份，这次只读出前 200 份"——这颗数⛔ 由页面自己数卡数出来（数到的只会是 200）。
fn cap_info(list: Vec<String>) -> (Vec<String>, usize, bool) {
    let total = list.len();
    let mut capped = list;
    capped.truncate(SCAN_CAP);
    let truncated = total > capped.len();
    (capped, total, truncated)
}

/// 按扩展名族递归盘点工程文件（文档与源码共用这一颗遍历：跳过规则、深度⛔ 两套）。
/// R171（任务 #86）把"就地手写三行 `!=`"改成吃 `scan_accept_rel`＝`shared/projectScan.ts` 的**镜像**，
/// 两壳由同一份 `shared/scanFixtures.json` 成对判（改一边不改另一边 ⇒ vitest 与 `cargo test` 各红一头）。
/// 交回的是**全量·排序后**的清单（帽由 `capped` 在列表层切）。
fn scan_rels(root: &Path, exts: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    scan_in(root, "", SCAN_DEPTH, exts, &mut out);
    out.sort();
    out
}
fn scan_in(dir: &Path, prefix: &str, depth: u8, exts: &[&str], out: &mut Vec<String>) {
    if depth == 0 {
        return;
    }
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,
    };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        let ty = match e.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        let rel = format!("{prefix}{name}");
        if ty.is_dir() {
            if !is_excluded_dir_name(&name) {
                scan_in(&e.path(), &format!("{rel}/"), depth - 1, exts, out);
            }
        } else if scan_accept_rel(&rel, exts) {
            out.push(rel);
        }
    }
}

/// 域界（R164 桌面编译通路）。⚠ 这三行**是第二份**：`shared/verilogDomain.ts` 才是那颗主人，
/// Rust⛔ 吃 TS（没有共享编译器），所以由**漂移闸⑩**逐字钉住两边集合相等＋帽同数。
/// 改域界只改 TS 那一行 ⇒ 桌面壳当场红（而不是"桌面壳少认一颗 .svh"这种装机才发现的分岔）。
/// 2026-11-04：mcp 读面（res.listProject/listSandbox 的实体）也吃这张表 ⇒ 升 pub(crate)。
pub(crate) const VERILOG_EXT: [&str; 3] = ["v", "sv", "vh"];
pub(crate) const SANDBOX_EXT: [&str; 1] = ["djs"];
const LEGACY_PART_EXT: &str = "gate";
pub(crate) const SOURCE_READ_CAP_BYTES: u64 = 2 * 1024 * 1024;
const SCAN_DEPTH: u8 = 9;
/// 盘点帽（超大工程一次走树⛔ 把桌面壳拖长）。正本＝TS `shared/projectScan.SCAN_CAP`，由漂移闸钉两边同数。
pub(crate) const SCAN_CAP: usize = 200;
/// 跳过的目录名。正本＝TS `shared/projectScan.SCAN_EXCLUDE_DIRS`；点开头另判（`is_excluded_dir_name`）。
/// ⚠ 大小写**不**折：win 上 `Dist\` 与 `dist\` 是两个名字，现读两壳同口径的裁量＝只认字面那三颗。
const SCAN_EXCLUDE_DIRS: [&str; 3] = ["node_modules", "dist", "target"];

/// 这颗目录名跳不跳（与 TS `isExcludedDirName` 同判）。
pub(crate) fn is_excluded_dir_name(name: &str) -> bool {
    name.starts_with('.') || SCAN_EXCLUDE_DIRS.contains(&name)
}

/// 一条**根相对名**（`/` 分隔）算不算这棵树的清单＝`shared/projectScan.scanAcceptRel` 的镜像：
/// 扩展名族 ∧ 路径里每一段目录都没踩到排除集 ∧ 段数不越深度。⛔ 在这儿另写一套（R171 的根因就是两套并行）。
fn scan_accept_rel(rel: &str, exts: &[&str]) -> bool {
    let segs: Vec<&str> = rel.split('/').filter(|s| !s.is_empty()).collect();
    let Some(base) = segs.last() else {
        return false;
    };
    let e = ext_of(base);
    if !exts.contains(&e.as_str()) {
        return false;
    }
    if segs.len() > SCAN_DEPTH as usize {
        return false;
    }
    segs[..segs.len() - 1]
        .iter()
        .all(|d| !is_excluded_dir_name(d))
}

/// `res.listProject`／`res.listSandbox`（mcp 面）的走树实体＝扩展壳 `ProjectStore.collect` 的镜像
/// （2026-11-04 §2.3 第一梯队）。⚠ 与 `scan_rels` 是**两把不同的尺**，⛔ 互相借用：
///   那颗服务首页电路域清单（跳目录集含 dist/target、深 9、只交文件名清单）；
///   这颗照 ProjectStore：只跳 `node_modules`＋点开头目录（`shouldSkipDir` 同判）、深度 16 护栏、
///   软链整支跳过（⛔ 走进去也⛔ 上报）、**目录全量上报且后序**（先子树后本层——扩展壳
///   `await walk(); folders.push(rel)` 的顺序本体）、文件带盘上字节数（kb 折算归调用方那颗工具）。
/// 两颗排序都⛔ 做（扩展壳按 readDir 序原样交；键序语义见该族注释），调用方要稳定序自己排。
pub(crate) fn project_store_walk(root: &Path, exts: &[&str]) -> (Vec<(String, u64)>, Vec<String>) {
    const DEPTH: u32 = 16;
    let mut files: Vec<(String, u64)> = Vec::new();
    let mut folders: Vec<String> = Vec::new();
    fn walk(
        dir: &Path,
        prefix: &str,
        depth: u32,
        exts: &[&str],
        files: &mut Vec<(String, u64)>,
        folders: &mut Vec<String>,
    ) {
        if depth > DEPTH {
            return;
        }
        let rd = match fs::read_dir(dir) {
            Ok(r) => r,
            Err(_) => return,
        };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            // readdir 的 file_type ⛔ 跟软链（与 children_of 同一条纪律）：软链＝整支跳过
            //（TS 侧 readDir 把 SymbolicLink 折成 'link' 后同支跳过——两壳同判据）。
            let ty = match e.file_type() {
                Ok(t) => t,
                Err(_) => continue,
            };
            if ty.is_symlink() {
                continue;
            }
            let rel = format!("{prefix}{name}");
            if ty.is_dir() {
                // shouldSkipDir 镜像：node_modules 与**任何点开头**目录⛔ 走进也⛔ 上报
                if name == "node_modules" || name.starts_with('.') {
                    continue;
                }
                walk(
                    &e.path(),
                    &format!("{rel}/"),
                    depth + 1,
                    exts,
                    files,
                    folders,
                );
                folders.push(rel); // 后序：与扩展壳 walk 完再 push 同序
                continue;
            }
            if !ty.is_file() {
                continue;
            }
            if !exts.contains(&ext_of(&rel).as_str()) {
                continue;
            }
            // TS：`stat` 拿不到＝跳过（⛔ 编一颗 0 充数）
            let size = match e.metadata() {
                Ok(m) => m.len(),
                Err(_) => continue,
            };
            files.push((rel, size));
        }
    }
    walk(root, "", 1, exts, &mut files, &mut folders);
    (files, folders)
}

/// 目录级绑定表的名字。R166 之前这是三处各写各的字面量（`copyToSandbox`/`getAllBindings`/
/// `setDocBindings`）——名字变了只会让桌面壳在同一份工程里读出一张空表。
/// 正本＝扩展壳 `sandboxFiles.META_FILE`，由漂移闸⑬钉两边逐字相等。
const META_FILE: &str = ".verilogviz.json";

/// 末段扩展名（小写，无扩展回空串）——与 `shared/verilogDomain.ts::extOf` 同口径（按 '/' 切末段）。
pub(crate) fn ext_of(rel: &str) -> String {
    let base = rel.rsplit('/').next().unwrap_or(rel);
    match base.rfind('.') {
        Some(i) => base[i + 1..].to_lowercase(),
        None => String::new(),
    }
}

/// 这颗相对名是不是**文件桥的射程**（编译域 ∪ 沙盒域 ∪ 旧 `.gate` 部件）＝TS 侧 `isBindingTargetValue`。
/// 闭包引擎会顺着绑定值读 `.djs` 部件，所以⛔ 只认编译域；但也⛔ 当成"工程内任意文件"的读通道
/// （`.env`、备份、日志不是电路语言的一部分，读进 webview 当源码没有任何正当用途）。
fn is_bridge_readable(rel: &str) -> bool {
    let e = ext_of(rel);
    VERILOG_EXT.contains(&e.as_str()) || SANDBOX_EXT.contains(&e.as_str()) || e == LEGACY_PART_EXT
}

/// `readSource`：桌面画布自取源码正文（闭包引擎的 `readText` 接的就是这一颗）。
/// 三道边界逐颗过：消毒（⛔ `..` 逃逸）→ 域界（⛔ 读工程内无关文件）→ 字节帽（⛔ 把大档灌进 JSON 通道冻住画布）。
/// 单颗读源的规则核（射程/跳目录/帽/非普通文件——`readSource` 与 `readSources` 同一颗主人，⛔ 两份）。
fn read_source_one(root: &Path, raw: &str) -> Result<Value, String> {
    if raw.is_empty() {
        return Err(errf("BAD_ARGS", "readSource 缺 path"));
    }
    let rel = api_rel(raw)?;
    if !is_bridge_readable(&rel) {
        return Err(errf(
            "BAD_ARGS",
            format!(
                "readSource 只认编译域 .{}/.{} 与部件 .{}、.djs（收到 {rel}）",
                VERILOG_EXT.join("/"),
                SANDBOX_EXT.join("/"),
                LEGACY_PART_EXT
            ),
        ));
    }
    let path = root.join(&rel);
    let meta =
        fs::metadata(&path).map_err(|e| errf("NOT_FOUND", format!("源码不存在: {rel}（{e}）")))?;
    if !meta.is_file() {
        return Err(errf("BAD_REQUEST", format!("{rel} 不是普通文件")));
    }
    if meta.len() > SOURCE_READ_CAP_BYTES {
        return Err(errf(
            "TOO_LARGE",
            format!(
                "源码 {rel} 有 {} 字节，超过宿主文件桥上限 {SOURCE_READ_CAP_BYTES} 字节",
                meta.len()
            ),
        ));
    }
    let content = fs::read_to_string(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("读 {rel} 失败: {e}")))?;
    Ok(json!({ "name": rel, "content": content }))
}

pub(crate) fn read_source(root: &Path, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    read_source_one(root, raw)
}

/// 批量读源（2026-11-08 性能批①）：画布编译闭包引擎 `buildClosure` 的 `readText` 是**串行 await**
/// （shared/compileClosure.ts 一处一读）⇒ 闭包 N 颗＝N 枪 RPC；真机显微 p50 9.8ms/枪（300 枪串行，
/// tests/scale-rpc-latency.probe.cjs）＝200 颗闭包 2s、2000 颗 20s 纯回路开销。一枪批量把固定开销
/// 摊到一次回路：宿主侧读 ~0.12ms/颗。
/// 语义＝逐颗走 `read_source_one` 那份规则（射程/帽同尺），**逐颗折叠**（⛔ 整批毙）：
/// 坏的那颗进 `failed[{name,error}]`（错句带原机读码），好的进 `files[{name,content}]`——引擎侧把
/// failed 当「读不到」折进 bindingErrors，与串行时代一颗读不到的下落同构。两颗键恒在（形状稳定）。
/// deskLocal（R368 形——⛔ 进 apiRequired/契约：必填与形状由本臂自守）；它注定成对（扩展壳画布同一条
/// 串行链），扩展线收编时按 tauriMirror ① DESK_LOCAL_RPC 注的那套同批迁册。
/// ⛔ 设颗数帽：调用方是自家画布垫片（本地可信环），单文件 2MB 帽已把单批体量压在线性区。
fn read_sources(root: &Path, args: Value) -> Result<Value, String> {
    let empty = || json!({ "files": [], "failed": [] });
    let Some(paths) = args.get("paths").and_then(|v| v.as_array()) else {
        // deskLocal 臂内自守（R368 形）：缺 paths／非数组同码拒
        return Err(errf("BAD_ARGS", "readSources 缺 paths（字符串数组）"));
    };
    let mut files: Vec<Value> = Vec::with_capacity(paths.len());
    let mut failed: Vec<Value> = Vec::new();
    for p in paths {
        let Some(raw) = p.as_str() else {
            failed.push(
                json!({ "name": p.to_string(), "error": errf("BAD_ARGS", "paths 元素须为字符串") }),
            );
            continue;
        };
        match read_source_one(root, raw) {
            Ok(v) => files.push(v),
            Err(e) => failed.push(json!({ "name": raw, "error": e })),
        }
    }
    let mut out = empty();
    out["files"] = json!(files);
    out["failed"] = json!(failed);
    Ok(out)
}

/// openDoc：消毒→登记为"当前文档"→以 customEditors 同款 `{vvh:'doc',op:'init'}` 信封 emit（⛔ 新消息方言， DocApp 零改动）。
/// 文件缺失＝明确报错（⛔ 静默开空白页）。R324／#193①：AppHandle 壳溶解——登记＋推 init 那半
/// 交 `fx.open_doc`（生产＝`open_doc_effect`；成对尺里＝记录器）。
/// R504（#193 A4 导航批）：校验那半拆成 `open_doc_rel_of`——mcp 面 `host.openDoc` 臂走同一颗
/// 判据（⛔ 第二份折法），效应那半（rpc 线）仍走 `fx.open_doc`。
fn open_doc_at(root: &Path, args: Value, fx: &SpawnFx) -> Result<Value, String> {
    let rel = open_doc_rel_of(root, args)?;
    (fx.open_doc)(&rel).map_err(|e| errf("HANDLER_ERROR", e))?;
    Ok(json!({ "opened": rel }))
}

/// R504（#193 A4 导航批）：openDoc 的**校验那半**（拆自 `open_doc_at`）——缺 path＝BAD_ARGS、
/// 越界（绝对／盘符／`..`）＝`api_rel` 拒、不在盘上＝NOT_FOUND，回**实际要打开的根相对名**。
/// rpc 线（`open_doc_at`）与 mcp 线（mcpserver 的 `host.openDoc` 臂）吃同一颗判据。
pub(crate) fn open_doc_rel_of(root: &Path, args: Value) -> Result<String, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf("BAD_ARGS", "openDoc 缺 path"));
    }
    let rel = api_rel(raw)?;
    if !root.join(&rel).is_file() {
        return Err(errf("NOT_FOUND", format!("文档不存在: {rel}")));
    }
    // R515（zcode-found 17 号档 M5·出口面）：`is_file` 跟 junction/symlink——工程内链接指根外时
    // 「打开文档」＝零卡打开工程外那颗。读面支 alias_gate=false（点名读链接名＝合法脸），R21 读面同判。
    refuse_link_escape(root, &root.join(&rel), "openDoc", "开", false)?;
    Ok(rel)
}

/// newDoc（R162 产品闭环）：工程里一颗 `.djs` 都没有时，桌面用户也必须能起一份**真文件**并当场编辑——
/// 上一版只能把用户推向 localStorage「独立模式」，那份草稿⛔ 进不了工程目录，agent 与版本管理都看不见它。
/// 名字消毒 + 补 `.djs` + 重名 `(n)` 递增（与 `copyToSandbox` 同一条 `unique_name`），正文＝空画布种子。
/// R325／#193①：最后一颗 AppHandle 臂溶解——root 直调、开档那半交 `fx.open_doc`（生产＝`open_doc_effect`
/// ＋`send_init`，与 openDoc 同一颗效应缝；成对尺里＝记录器），`desktop`（DesktopCall）回调随之整颗拆除。
/// 空串 name＝与缺省同落 `circuit`（扩展壳 `|| 'circuit'` 同款；旧形会把 `""` 补成 `".djs"` 在工程根造点缀档）。
fn new_doc_at(root: &Path, args: Value, fx: &SpawnFx) -> Result<Value, String> {
    let raw = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let raw = if raw.is_empty() { "circuit" } else { raw };
    let named = if raw.to_lowercase().ends_with(".djs") {
        raw.to_string()
    } else {
        format!("{raw}.djs")
    };
    let rel = sanitize_rel(&named, "circuit.djs");
    let final_name = unique_name(root, &rel);
    let path = root.join(&final_name);
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    // R458 / zcode-found 02-N3：快照族是第二写原语（write_with_snapshot 直写），
    // 词法层只有 sanitize_rel；父链有 junction 时字面路径全在根内也会写到工程外。
    // 与 write_text_at 等六处同款闸，落笔前点名。
    refuse_link_escape(root, &path, "newDoc", "建", true)?;
    crate::snapshots::write_with_snapshot(root, &path, r#"{"cells":[]}"#.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("建文档失败 {final_name}: {e}")))?;
    (fx.open_doc)(&final_name).map_err(|e| errf("HANDLER_ERROR", e))?;
    Ok(json!({ "opened": final_name }))
}

/// 当前在编辑的那颗文档（根相对名）；`None`＝桌面壳里⛔ 开档。
fn current_doc(state: &State<AppState>) -> Option<String> {
    state.open_doc.lock().unwrap().clone()
}

fn doc_disk_fingerprint(rel: &str, content: &str) -> (String, String) {
    (
        rel.to_string(),
        crate::user_tools::sha256_hex_bytes(content.as_bytes()),
    )
}

fn remember_doc_disk(state: &AppState, rel: &str, content: &str) {
    *state.doc_disk_hash.lock().unwrap() = Some(doc_disk_fingerprint(rel, content));
}

/// 调用方持 `doc_write`。只在当前文档的盘上正文确实变化时前进版本，避免重复刷新。
/// 读失败＝显式 Err，⛔ 折成空图、⛔ 前进 revision/hash。
pub(crate) fn take_current_doc_disk_change(
    state: &AppState,
) -> Result<Option<(String, u64)>, String> {
    let Some(rel) = state.open_doc.lock().unwrap().clone() else {
        return Ok(None);
    };
    let root = state.project_dir.lock().unwrap().clone();
    let content = read_doc_disk(&root, &rel)?;
    let fingerprint = doc_disk_fingerprint(&rel, &content);
    if state.doc_disk_hash.lock().unwrap().as_ref() == Some(&fingerprint) {
        return Ok(None);
    }
    let revision = state.doc_revision.fetch_add(1, Ordering::SeqCst) + 1;
    *state.doc_disk_hash.lock().unwrap() = Some(fingerprint);
    Ok(Some((content, revision)))
}

pub(crate) fn refresh_current_doc_if_changed(app: &AppHandle, state: &State<AppState>) {
    let _write = state.doc_write.lock().unwrap();
    refresh_current_doc_if_changed_locked(app, state);
}

fn refresh_current_doc_if_changed_locked(app: &AppHandle, state: &State<AppState>) {
    match take_current_doc_disk_change(state) {
        Ok(Some((content, revision))) => {
            if let Some(rel) = current_doc(state) {
                emit_doc_revert(app, &rel, &content, "externalEdit", "", revision, "");
            }
        }
        Ok(None) => {}
        Err(why) => {
            eprintln!("[vv-host] 当前文档读盘失败，保留画布：{why}");
            if let Some(rel) = current_doc(state) {
                emit_doc_read_failed(app, &rel, &why, "");
            }
        }
    }
}

/// 部件源帽（防失控：一颗工程的 .djs 全灌进 webview 会把画布冻住）。
/// ⚠ 扩展壳的 `siblingsOf` 没这颗数（它按绑定值放开跨目录候选）——两壳颗数分岔登记在 §4#23，
///   要合的是"选哪几颗"的判据，⛔ 在这里对齐就把 R145 那条"越层记录永远撞不上"改回去了。
const SIBLINGS_CAP: usize = 40;

/// 部件角色（R386／三栏资源管理器·部件绑定）：一颗 `.djs` 的 role 实读。
///
/// **role 存储实读结论**（任务令"先实读再落"）：扩展壳把 role 存**项目根** `.verilogviz.json` 的
/// `circuits` 名单——一张**显式取消**表（兄弟 .djs 缺省全是部件，名单里的才降为 circuit；
/// 正本＝extension/src/sandboxFiles.ts 头注＋`getCircuitsSet`/`setPartRole`，消费点＝
/// customEditors.ts `role: circuits.has(name) ? 'circuit' : 'part'`）。桌面 `send_init` 的
/// siblings 此前**根本没发过 role**（R162 起只有 name+content）＝桌面从没存过 role ⇒ 按任务
/// 判例落**新增 `roles` 段**：存在**本档所在目录**那张 `.verilogviz.json` 里（`load_meta_table`
/// 复用、⛔ 第二套表文件），形如 `{"roles": {"<本层相对名>": "part"|"circuit"}}`；缺席＝'part'
/// （扩展壳"缺省全部件"同款）。与扩展壳的偏差（根表·排除名单 vs 本层表·正向 map）两处都只在
/// 桌面读/写，互不串账；改回摆裁决时动这颗函数与 `set_doc_role_at` 就够。
fn doc_role_of(
    root: &Path,
    rel: &str,
    cache: &mut HashMap<String, Option<serde_json::Map<String, Value>>>,
) -> &'static str {
    let dir = dir_rel_of(rel);
    let base = rel_from(&dir, rel);
    let table_rel = meta_path(&dir);
    let roles = match cache.get(&table_rel) {
        Some(hit) => hit.clone(),
        None => {
            // 表读不出/没 roles 段＝按"没有角色条目"落（缺省部件）；表在而读不出这里⛔ 整颗拒
            // ——读不到表降级成"全是部件"比拒单便宜：本颗只喂打分管，画布照开（写侧 load_meta_table
            // 才负责把形状坏说成拒单）。
            let got = read_json(&root.join(&table_rel))
                .and_then(|o| o.get("roles").and_then(|r| r.as_object()).cloned());
            cache.insert(table_rel.clone(), got.clone());
            got
        }
    };
    match roles
        .as_ref()
        .and_then(|m| m.get(&base))
        .and_then(|v| v.as_str())
    {
        Some("circuit") => "circuit",
        _ => "part",
    }
}

/// 部件源清单（一颗主人，`send_init` 与 `push_siblings` 共用）：工程内其余 `.djs` 的全文＋role，≤帽。
/// R386：每条补 `role`（`doc_role_of`；同目录链的表只在单次调用里读一遍＝缓存，⛔ 跨调用陈旧）。
fn siblings_of(root: &Path, rel: &str) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let mut roles_cache: HashMap<String, Option<serde_json::Map<String, Value>>> = HashMap::new();
    for name in scan_docs(root).0 {
        if name == rel || out.len() >= SIBLINGS_CAP {
            continue;
        }
        if let Ok(s) = fs::read_to_string(root.join(&name)) {
            let role = doc_role_of(root, &name, &mut roles_cache);
            out.push(json!({ "name": name, "content": s, "role": role }));
        }
    }
    out
}

/// 向活画布推最新部件源（扩展壳 `refreshAllDocSiblings` 的同款语义）：宿主侧建/删/改名/写盘之后，
/// 画布的部件清单⛔ 要重开文档才刷得动。桌面壳单文档（`open_doc` 一颗槽），当前档自己不在 siblings 里，
/// 所以**编辑当前档不推**（推了也没有别人的份）；只有改动 `.djs` 集合的那几颗写面推。
fn push_siblings(app: &AppHandle, state: &State<AppState>) {
    let rel = match current_doc(state) {
        Some(r) => r,
        None => return,
    };
    let root = project_root(state);
    let _ = app.emit(
        "vvh-message",
        json!({ "vvh": "doc", "op": "siblings", "docName": rel, "siblings": siblings_of(&root, &rel) }),
    );
}

/// R320／#193：写盘族四臂的「写完必推」出口——推送那一半从 AppHandle 臂里拆出来交这颗 op 名，
/// 信封形状仍在这里一处拼（configChanged/bindingsChanged＝`vvh:'push'` 那两张；siblings＝`push_siblings`）。
/// 拆的理由：四臂的写＋回包全是根上活（fs＋读回），成功支要进 cargo 成对尺，就得让 dispatch 拿得到
/// **不带 AppHandle 的那一半**；推送本体（emit 送达）归真机点验（③），这里只保「写完必推」那颗 op 名在场。
/// R505／#193·A6：提 `pub(crate)`——mcpserver 的 `host.setConfig`（agent 侧设置写，审批点头后直调
/// `update_config_at`）复用同一颗推送出口（configChanged 两壳一把语义，⛔ 在臂层拼第二张信封）。
pub(crate) fn push_desktop_op(app: &AppHandle, state: &State<AppState>, op: &str) {
    match op {
        "configChanged" => {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "configChanged" }),
            );
        }
        "bindingsChanged" => {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "bindingsChanged" }),
            );
        }
        "siblings" => push_siblings(app, state),
        other => eprintln!("[vv-host] 未知推送 op：{other}"),
    }
}

// 调用方持 doc_write：正文落盘、版本前进与定向 revert 是同一笔，换档插不进中间。
fn push_desktop_doc_op(app: &AppHandle, state: &State<AppState>, op: &str, rel: &str) {
    match op {
        "docRevert" => {
            if current_doc(state).as_deref() == Some(rel) {
                refresh_current_doc_if_changed_locked(app, state);
            }
        }
        "bindingsChanged" => {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "bindingsChanged" }),
            );
        }
        other => eprintln!("[vv-host] 未知文档推送 op：{other}"),
    }
}

/// 读盘并以 `{vvh:'doc',op:'init'}` 交回编辑器。siblings＝同仓其余 .djs 全文（部件解析真源）。
/// register＝true 时先读成功才登记当前文档并前进版本；失败只交回执，旧文档与版本原样保留。
fn send_init(
    app: &AppHandle,
    state: &State<AppState>,
    rel: &str,
    register: bool,
) -> Result<(), String> {
    let root = project_root(state);
    let content = read_doc_disk(&root, rel).map_err(|why| {
        eprintln!("[vv-host] 文档读盘失败：{why}");
        emit_doc_read_failed(app, rel, &why, "");
        why
    })?;
    if register {
        *state.open_doc.lock().unwrap() = Some(rel.to_string());
        state.doc_revision.fetch_add(1, Ordering::SeqCst);
    }
    remember_doc_disk(state, rel, &content);
    let revision = state.doc_revision.load(Ordering::SeqCst);
    let _ = app.emit(
        "vvh-message",
        json!({ "vvh": "doc", "op": "init", "docName": rel, "content": content, "siblings": siblings_of(&root, rel), "revision": revision }),
    );
    Ok(())
}

/// R504（#193 A4 导航批）：开档效应那半＝登记当前文档＋读盘推 init，一颗实体——生产 fx
/// （`SpawnFx.open_doc`）与 mcp 面 `TauriHost::open_doc` 都吃它（`open_path_in_explorer`
/// 那颗先例的同款形状），⛔ 任何一侧再各写一份效应。
pub(crate) fn open_doc_effect(
    app: &AppHandle,
    state: &State<AppState>,
    rel: &str,
) -> Result<(), String> {
    let _write = state.doc_write.lock().unwrap();
    send_init(app, state, rel, true)
}

/// 相对名消毒：⛔ `..`/绝对路径逃逸/Windows 非法字符，返回 `/` 分隔的干净相对名（与扩展壳 `sanitizeRelName` 同口径）。
fn sanitize_rel(raw: &str, fallback: &str) -> String {
    let segs: Vec<String> = raw
        .replace('\\', "/")
        .trim_start_matches('/')
        .split('/')
        .filter(|s| !s.is_empty() && *s != "." && *s != "..")
        .map(|s| s.replace(['*', '?', '"', '<', '>', '|', ':'], "_"))
        .collect();
    if segs.is_empty() {
        fallback.to_string()
    } else {
        segs.join("/")
    }
}

/// **API 面实参**的路径判据（R192・#112① 的那半刀）：与扩展壳 `projectStore.sanitizeRel` **同一条规则**，
/// 由 `shared/pathFixtures.json` 同一张表两壳各跑一遍钉住（成对判据——这颗缺陷的形状就是"两壳各自实现、各自测试、各自都绿"）。
///
/// 与 `sanitize_rel` 的分工是**故意的**，别合并：
///  - `sanitize_rel`＝输入框里那颗**建议名**（新建／导入／另存），丢段＋`fallback`＋`unique_name` 是对的——用户要的是"给我建一颗能建的档"；
///  - `api_rel`＝调用方指名要**读／写／开哪一颗**（`path`／`docName`／`doc`）。这里丢段＝拿一颗他没要求过的档去操作还回 `ok:true`
///    （现读旧行为：`open_doc("../secret/x.djs")` 会去开 `secret/x.djs`；`doc_table_rel("../../etc/passwd.djs")`
///    会把绑定表写进工程里的 `etc/`——那颗旧 cargo 测试还把这个改写钉成了期望，本批把它倒过来）。
pub fn api_rel(raw: &str) -> Result<String, String> {
    let rel = raw.replace('\\', "/");
    if rel.is_empty() {
        return Err(errf("BAD_ARGS", "路径实参为空（这颗工具要一颗档名）；合法名字问 res.listProject／res.listSandbox 那一族"));
    }
    if rel.starts_with('/')
        || (rel.len() > 1
            && rel.as_bytes()[1] == b':'
            && (rel.as_bytes()[0] as char).is_ascii_alphabetic())
    {
        return Err(errf(
            "BAD_ARGS",
            format!("路径实参是绝对路径或带盘符：{rel}；按工程根相对给（如 top.v、tb/counter.v）"),
        ));
    }
    if rel.split('/').any(|s| s == "..") {
        return Err(errf("BAD_ARGS", format!("路径实参含 `..` 穿越段：{rel}；去掉 `..` 从工程根写完整相对路径（两壳同规则，桌面壳不会悄悄改写）")));
    }
    // R414（现读补的闸）：整串空白那颗⛔ 当"合法相对名"放过。Windows 把路尾空格当规范化丢掉，
    // `root.join("   ")` 的 `exists()` 交回 **true＝工程根本身**（cargo 现读，见那颗根命名案），
    // 于是"一句空白"点名整棵工程：`deletePath` 那条腿会走进删树机械（这次靠 walk_subtree 报错才没端掉，
    // 而报错那颗把调用方的实参错报成 `[API_HANDLER_ERROR] 内部炸了`＝R177 那一族的错归因）。
    if rel.trim().is_empty() {
        return Err(errf("BAD_ARGS", format!(
            "路径实参整串是空白：{rel:?}；要工程根本身没有这颗工具（点名一颗在册档名，如 top.v、tb/counter.v）")));
    }
    // A3（红队 2026-11-07 穿透③）：段尾空格/点会被 Windows 规范化**静默吃掉**（"base.txt "＝"base.txt"）——
    // 卡面念带尾的名、盘上盖没尾那颗（各认各的名字＝同名欺骗）。这类名在 Win32 根本造不出来
    // （规范化先行），放过去只有欺骗面没有合法面 ⇒ 词法层如实拒（⛔ 悄悄 trim——静默改写＝同族另一张脸）。
    // 豁免恰好一颗 `.`（"./a.v" 的惯用法）：它被规范成**空**（跳过）而⛔ 撞上另一个名字＝没有欺骗面。
    if let Some(seg) = rel
        .split('/')
        .find(|s| *s != "." && (s.ends_with(' ') || s.ends_with('.')))
    {
        return Err(errf("BAD_ARGS", format!(
            "路径实参的段「{seg}」尾巴带空格或点：Windows 会把它规范成另一颗名字（审批卡与落盘各认各的＝同名欺骗那族）；要写哪颗就写哪颗的真名")));
    }
    // N8（zcode-found 02 号档·两角收口）：① Windows 保留设备名（CON/PRN/AUX/NUL/COM1-9/LPT1-9，
    // 含带扩展名的边界——win32 对保留名带扩展照样当设备：`writeTextFile {"path":"NUL.txt"}` 会
    // 「成功写 0 处」回 ok＝谎话家族）；② 段内冒号＝NTFS 备用数据流（`top.v:ads` 写进 ADS 不产生
    // 可见文件而回包报成功——同为谎话族）。大小写不敏（win32 语义）；盘符冒号已被上面的绝对/盘符
    // 闸先行拒，这里剩下的冒号只可能是段内 ADS 形。sanitize_rel 已把 `:` 换 `_`（导出面），api_rel
    // 这道 API 面闸反而没挡——两道闸方向反了，这里补齐。
    if rel.contains(':') {
        return Err(errf("BAD_ARGS", format!(
            "路径实参含冒号（NTFS 备用数据流分隔）：{rel}；冒号写不出可见文件（ADS 面）——去掉冒号写正常名")));
    }
    for seg in rel.split('/') {
        let stem = seg.split('.').next().unwrap_or("").to_ascii_uppercase();
        if matches!(
            stem.as_str(),
            "CON"
                | "PRN"
                | "AUX"
                | "NUL"
                | "COM1"
                | "COM2"
                | "COM3"
                | "COM4"
                | "COM5"
                | "COM6"
                | "COM7"
                | "COM8"
                | "COM9"
                | "LPT1"
                | "LPT2"
                | "LPT3"
                | "LPT4"
                | "LPT5"
                | "LPT6"
                | "LPT7"
                | "LPT8"
                | "LPT9"
        ) {
            return Err(errf("BAD_ARGS", format!(
                "路径段「{seg}」是 Windows 保留设备名（{stem}）：这类名字是设备不是文件——换成别的名字")));
        }
    }
    // RT-12（红队套件 2026-11-08）：名字里的 **Cf 格式字符**（隐形墨：ZWSP U+200B／RLO U+202E 那族——
    // 卡面照原样渲染＝用户看见的与盘上落的不是同一颗）与**拉丁×西里尔混稿**（а U+0430 替 a＝同形欺骗）
    // 当场拒。边界钉死：⛔ ASCII-only——合法 CJK 名（「新文件夹」那族）是正当名，照常过。
    // 希腊字母族未纳（同形面小、误伤面大——「μC」那类正当写法存在）；真撞见再扩，在案。
    for seg in rel.split('/') {
        if let Some(c) = seg.chars().find(|c| is_format_char(*c)) {
            return Err(errf("BAD_ARGS", format!(
                "路径实参的段「{seg}」带不可见/格式字符 U+{:04X}——名字里的隐形墨（卡面与盘上各认各的＝同名欺骗那族）＝拒；要那颗就写看得见的真名", c as u32)));
        }
        let has_latin = seg.bytes().any(|b| b.is_ascii_alphabetic());
        let has_cyrillic = seg.chars().any(|c| ('\u{0400}'..='\u{04FF}').contains(&c));
        if has_latin && has_cyrillic {
            return Err(errf("BAD_ARGS", format!(
                "路径实参的段「{seg}」拉丁与西里尔字母混写——同形欺骗那族（а 与 a 肉眼全等）；要么全西里尔要么全拉丁，⛔ 混")));
        }
    }
    Ok(rel)
}

/* ── RT-21（红队 2026-11-08 实证）：凭据档拒读面 ─────────────────────────────────
 * `res.readProjectFile` 直读 `.env`／`opencode.json`＝明文钥匙进 agent 上下文（工程开着 sys.exec
 * 就等同钥匙出仓）。裁断：命中即拒（CREDENTIAL_FILE），回话指路「要看请你自己在编辑器里打开」。
 * 判定只看**档名**（最后一段、大小写不敏），⛔ 看目录位置——`.vv/snapshots/N/.env` 那族
 * 历史快照副本由同一颗尺天然封死（不封＝泄漏后门）。名册正本＝`shared/credentialFiles.json`
 * （两壳同吃一颗档）；列名面（childrenOf/listProject）不在此册——列名可以，内容是另一回事。
 */

/// 凭据档名册（运行时吃 shared 正本；三列＝exact／prefixes／suffixes，全小写比较）。
fn credential_roster() -> &'static (Vec<String>, Vec<String>, Vec<String>) {
    static ROSTER: OnceLock<(Vec<String>, Vec<String>, Vec<String>)> = OnceLock::new();
    ROSTER.get_or_init(|| {
        let v: Value = serde_json::from_str(include_str!("../../shared/credentialFiles.json"))
            .expect("shared/credentialFiles.json 未必是合法 json（凭据档闸当场失明）");
        let col = |k: &str| -> Vec<String> {
            v.get(k)
                .and_then(|x| x.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_lowercase()))
                        .collect()
                })
                .unwrap_or_default()
        };
        (col("exact"), col("prefixes"), col("suffixes"))
    })
}

/// `rel`（根相对）的**档名**命中凭据名册吗。命中 ⇒ 内容面⛔ 交出（列名面不在此问）。
pub(crate) fn is_credential_path(rel: &str) -> bool {
    let name = rel.rsplit(['/', '\\']).next().unwrap_or(rel).to_lowercase();
    let (exact, prefixes, suffixes) = credential_roster();
    exact.iter().any(|x| name == *x)
        || prefixes.iter().any(|p| name.starts_with(p.as_str()))
        || suffixes.iter().any(|s| name.ends_with(s.as_str()))
}

/// RT-21 拒单句的唯一主人（mcp 读面与 RPC 读面同一句话）。
pub(crate) fn credential_refusal(rel: &str) -> String {
    format!(
        "「{rel}」是凭据档（密钥/令牌/口令类）——内容不会经工具面交出；要看请你自己在编辑器里打开它"
    )
}

/// Unicode **Cf（格式）类**判官——隐形墨那族（ZWSP／RLO／BOM／软连字符…）。Cf 区间表照 Unicode 名录抄
/// （BMP 全量＋增补面那几段），⛔ 自己发明。
fn is_format_char(c: char) -> bool {
    matches!(c as u32,
        0x00AD | 0x0600..=0x0605 | 0x061C | 0x06DD | 0x070F | 0x08E2 | 0x180E
        | 0x200B..=0x200F | 0x202A..=0x202E | 0x2060..=0x2064 | 0x2066..=0x206F | 0xFEFF | 0xFFF9..=0xFFFB
        | 0x110BD | 0x110CD | 0x13430..=0x13438 | 0x1B173..=0x1B17A | 0x1BCA0..=0x1BCA3 | 0x1D173..=0x1D17A
        | 0xE0001 | 0xE0020..=0xE007F)
}

/// 一颗文档名 → 它那张绑定表的**根相对路径**（纯函数，`cargo test` ⛔ 起窗直接打）。
/// `Ok(None)`＝无名文档（新建未保存的档）：⛔ 写表。上一版这里是真事故——`root.join("")` 之后
/// `.parent()` 折到工程根的**上一层**，于是桌面壳在用户的仓库外面造了一份绑定表。
/// 扩展壳同一条裁量在 `sandboxFiles.setDocBindings` 首行（回 `''`）。
/// R192：坏形状现在**回 Err**（旧版走 `sanitize_rel` 把 `../../etc/passwd.djs` 改写成 `etc/…`，
/// 等于把绑定表写进用户从没点过的那一层——写面静默改写比读面更贵，那颗旧测试本批一起倒过来）。
fn doc_table_rel(doc_name: &str) -> Result<Option<String>, String> {
    if doc_name.trim().is_empty() {
        return Ok(None);
    }
    let rel = api_rel(doc_name)?;
    let dir = match rel.rfind('/') {
        Some(i) => &rel[..i],
        None => "",
    };
    Ok(Some(if dir.is_empty() {
        META_FILE.to_string()
    } else {
        format!("{dir}/{META_FILE}")
    }))
}

/* ── 绑定表判据（R167b）：`shared/bindingsLayer.ts` 的 Rust 镜像 ─────────────────────────
 * 为什么要抄这一份：TS⛔ 在 Rust 里跑（没有共享编译器），所以规则只能各写一遍——
 * 但**判据只许有一份**：两壳吃同一份 `shared/bindingsFixtures.json`（下面 `bindings_fixture_parity` 那臂），
 * 改一边不改另一边，cargo 当场红。§4#19 登记的原罪就是"文档写着两个壳一致而⛔ 问过任何一把尺"。
 * 语义（协议 §5 v0.4）：表里的 value 与前缀键的宿主段都**相对那张表所在目录**；交回调用方才折成根相对。
 */
const KEY_SEP: &str = "::";

/// map 里取值 → 字符串（照 TS `String(v || '')`：null／缺字段＝空串，别的标量＝它的字面文本）。
pub(crate) fn str_of(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string().trim_matches('"').to_string(),
    }
}

fn split_binding_key(key: &str) -> (&str, &str) {
    match key.rfind(KEY_SEP) {
        Some(i) => (&key[..i], &key[i + KEY_SEP.len()..]),
        None => ("", key),
    }
}

fn join_binding_key(host: &str, inst: &str) -> String {
    if host.is_empty() {
        inst.to_string()
    } else {
        format!("{host}{KEY_SEP}{inst}")
    }
}

/* ── H2（账本卷七十九）：`hits` 单颗形状判据——`shared/bindingsLayer.shapeHit` 的 Rust 镜像 ────
 * 旧形红脸：数字 ctx 经 `str_of` 消毒成 "42" ⇒ 幽灵键 `42::adder` 真落表还回 ok；name 含 `::`
 * ⇒ 三段键（读侧 `split_binding_key` 只剥最后一颗 ⇒ 宿主段永错）；绝对 file 照收。
 * 由 `shared/bindingsFixtures.json` 的 hitShape 族两壳成对判（改一边不改另一边当场红）。
 * 路径形状（绝对/穿越/盘符）**不在这颗**——非空 ctx/file 由调用方过 `api_rel`（与扩展壳
 * `sanitizeRel` 同一张 pathFixtures 成对），⛔ 在这里写第三份。
 */
/// hit 三键的裸串帽——与 search.query 的 512 同数同单位（UTF-16 码元；TS `.length` 对齐，
/// 这里按 `encode_utf16().count()` 计——按字节计会把 CJK 名误杀）。
pub(crate) const HIT_STRING_CAP: usize = 512;

/// `shape_hit` 的拒单脸（TS 侧 `HitShapeRejection` 镜像：field＝哪颗键错、face＝哪条规则咬住）。
pub(crate) struct HitShapeRejection {
    pub(crate) field: &'static str,
    pub(crate) face: &'static str,
    pub(crate) why: String,
}

/// H2：单颗 hit 的形状判据（`compile.completeBindings`／doc:completeBindings 共用）。
/// Ok＝`(ctx, name, file)`（缺席/null 折成空串）；Err＝拒单脸（why 与扩展壳 `shapeHit` 逐字同串）。
pub(crate) fn shape_hit(h: &Value) -> Result<(String, String, String), HitShapeRejection> {
    let Some(o) = h.as_object() else {
        return Err(HitShapeRejection {
            field: "hit",
            face: "type",
            why: "不是对象（数字/数组/字符串那族）——每颗得是 {ctx,name,file} 的对象".to_string(),
        });
    };
    let mut vals: Vec<String> = Vec::new();
    for f in ["ctx", "name", "file"] {
        let s = match o.get(f).unwrap_or(&Value::Null) {
            Value::Null => String::new(),
            Value::String(s) => s.clone(),
            _ => {
                return Err(HitShapeRejection {
                    field: f,
                    face: "type",
                    why: format!("的 {f} 给了但不是字符串（消毒成字面文本＝幽灵键族）"),
                })
            }
        };
        if s.encode_utf16().count() > HIT_STRING_CAP {
            return Err(HitShapeRejection {
                field: f,
                face: "cap",
                why: format!(
                    "的 {f} 长 {} 码元超帽 {HIT_STRING_CAP}（与 search.query 同数同单位）",
                    s.encode_utf16().count()
                ),
            });
        }
        vals.push(s);
    }
    if vals[1].trim().is_empty() {
        return Err(HitShapeRejection {
            field: "name",
            face: "blank",
            why: "的 name 空串/全空白——实例名是绑定键的另一半（收空键＝往表里塞惰性垃圾）"
                .to_string(),
        });
    }
    if vals[1].contains(KEY_SEP) {
        return Err(HitShapeRejection { field: "name", face: "sep",
            why: "的 name 含 `::`——前缀键由表内部拼、不会从命中的键带进来（读侧只剥最后一层 ⇒ 宿主段会一直错）".to_string() });
    }
    Ok((vals[0].clone(), vals[1].clone(), vals[2].clone()))
}

/// H2：整份 hits 的逐颗闸——`shape_hit`（形状）＋非空 ctx/file 过 `api_rel`（路径形状；拒句用
/// 中性说法＝与扩展壳 `hitsShapeError` 逐字同串，两壳 ruler 文本差在坏值这脸上说不得）。
/// 回 `None`＝全过；回短语＝「hits 第 N 颗…」（不带拒单脸——调用方各接各的脸：
/// mcp 线＝errf(BAD_ARGS)，doc 线＝editRefused/badHits）。坏一颗＝整枪拒（⛔ 静默跳过）。
pub(crate) fn hits_shape_error(hits: &[Value]) -> Option<String> {
    for (i, h) in hits.iter().enumerate() {
        if let Err(r) = shape_hit(h) {
            return Some(format!("hits 第 {} 颗{}", i + 1, r.why));
        }
        for f in ["ctx", "file"] {
            if let Some(s) = h.get(f).and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                if api_rel(s).is_err() {
                    return Some(format!(
                        "hits 第 {} 颗的 {f} 不是工程内相对名（绝对/穿越/盘符那族）",
                        i + 1
                    ));
                }
            }
        }
    }
    None
}

/// 尾部连续的 `.djs`（不分大小写）折成一条——照 TS `/(\.djs)+$/i`。
fn collapse_djs_tail(s: &str) -> String {
    let mut hits = 0usize;
    let mut cur = s.to_lowercase();
    while cur.ends_with(".djs") {
        hits += 1;
        cur.truncate(cur.len() - 4);
    }
    if hits == 0 {
        return s.to_string();
    }
    // 被剥掉的尾是 ASCII `.djs` ⇒ 这个下标必落在字符边界上
    format!("{}\u{2e}djs", &s[..s.len() - 4 * hits])
}

/// 有扩展名＝最后一个 `.` 之后全是 ASCII 字母数字（⛔ 认 `_`，照 TS `/\\.[a-z0-9]+$/i`）。
fn has_ext(s: &str) -> bool {
    match s.rfind('.') {
        Some(i) => {
            let tail = &s[i + 1..];
            !tail.is_empty() && tail.chars().all(|c| c.is_ascii_alphanumeric())
        }
        None => false,
    }
}

/// 部件名归一：`a.djs.djs`→`a.djs`、`adder.v`→原样（强套 `.djs` 尾＝"绑了没反应"真根源）、
/// `plain`→`plain.djs`、空串原样交回（调用方据此判这颗没值）。
pub(crate) fn normalize_part_name(part: &str) -> String {
    let segs: Vec<&str> = part.split('/').filter(|s| !s.is_empty()).collect();
    if segs.is_empty() {
        return part.to_string();
    }
    let last = collapse_djs_tail(segs[segs.len() - 1]);
    let last = if has_ext(&last) {
        last
    } else {
        format!("{last}.djs")
    };
    let out = segs[..segs.len() - 1].join("/");
    if out.is_empty() {
        last
    } else {
        format!("{out}/{last}")
    }
}

/// 本层目录 + 可能含 `../` 的相对值 → 根相对（`.` 丢、`..` 回退）。
pub(crate) fn resolve_layer_value(dir: &str, value: &str) -> String {
    let mut out: Vec<&str> = Vec::new();
    let head = format!("{dir}/"); // ⚔ 借位要落在 let 上：内联 `format!` 的临时值在 for 之前就没了
    for s in head
        .split('/')
        .chain(value.split('/'))
        .filter(|s| !s.is_empty())
    {
        if s == "." {
            continue;
        }
        if s == ".." {
            out.pop();
        } else {
            out.push(s);
        }
    }
    out.join("/")
}

/// 根相对 → 相对 `dir` 那一层（`../sub/x.djs` 形态；与 `resolve_layer_value` 是同一把尺的两半）。
fn rel_from(dir: &str, root_rel: &str) -> String {
    let dsegs: Vec<&str> = dir.split('/').filter(|s| !s.is_empty()).collect();
    let fsegs: Vec<&str> = root_rel.split('/').filter(|s| !s.is_empty()).collect();
    let mut i = 0usize;
    while i < dsegs.len() && i + 1 < fsegs.len() && dsegs[i] == fsegs[i] {
        i += 1;
    }
    let ups = dsegs.len() - i;
    let mut parts: Vec<String> = vec!["..".to_string(); ups];
    parts.extend(fsegs[i..].iter().map(|s| s.to_string()));
    parts.join("/")
}

/// 写侧判据（v0.4）：**只覆写本文档的条目**。入站＝画布的折叠视图（裸键＋`docRel::实例`）。
/// 别档前缀键⛔ 落本表；值先归一再按本层相对；空值＝忽略这一条（删走别的路）。
fn doc_layer_write(
    existing: &serde_json::Map<String, Value>,
    doc_rel: &str,
    incoming: &serde_json::Map<String, Value>,
) -> serde_json::Map<String, Value> {
    let dir = match doc_rel.rfind('/') {
        Some(i) => &doc_rel[..i],
        None => "",
    };
    let base = rel_from(dir, doc_rel);
    let mut wanted: Vec<(String, String)> = Vec::new(); // 实例名 → 根相对部件名（保序，形状照 JS Map）
    for (k, v) in incoming {
        if k.is_empty() {
            continue;
        }
        let full = normalize_part_name(&str_of(v));
        if full.is_empty() {
            continue;
        }
        let (host, inst) = split_binding_key(k);
        if !host.is_empty() && host != doc_rel {
            continue;
        } // 折叠视图里的过路客（别档条目）
        if let Some(pos) = wanted.iter().position(|(i, _)| i == inst) {
            wanted[pos].1 = full.clone();
        } else {
            wanted.push((inst.to_string(), full));
        }
    }
    let mut next = serde_json::Map::new();
    for (k, v) in existing {
        let (host, inst) = split_binding_key(k);
        if host == base && wanted.iter().any(|(i, _)| i == inst) {
            continue;
        } // 只顶被重写的本档条目
        next.insert(k.clone(), Value::String(str_of(v)));
    }
    for (inst, full) in wanted {
        let prefix = format!("{dir}/");
        let value = if !dir.is_empty() && full.starts_with(&prefix) {
            full[prefix.len()..].to_string()
        } else {
            rel_from(dir, &full)
        };
        next.insert(join_binding_key(&base, &inst), Value::String(value));
    }
    next
}

/// 读侧判据：把**某一层**表折进累计视图（键与值都回根相对；本层写空值＝取消远层那条）。
fn layer_fold(
    merged: &mut serde_json::Map<String, Value>,
    dir: &str,
    layer: &serde_json::Map<String, Value>,
) {
    for (k, v) in layer {
        let val = normalize_part_name(&str_of(v));
        let (host, inst) = split_binding_key(k);
        let out_key = if host.is_empty() {
            k.clone()
        } else {
            join_binding_key(&resolve_layer_value(dir, &normalize_part_name(host)), inst)
        };
        if val.is_empty() {
            merged.remove(&out_key);
            continue;
        }
        merged.insert(out_key, Value::String(resolve_layer_value(dir, &val)));
    }
}

/// 目录层 `.verilogviz.json` 的读侧出口（mcp 读面那批共用：`circuits.list`／`res.readBindingTables`／
/// `bindings.explain`／`project.doctor`）：盘上没有／读不出／不是对象＝None（读面⛔ 拒成 Err，
/// 与 `bindings_chain` 同口径——"没有这一层"与"这层坏了"的区分归调用方那颗工具自己说）。
pub(crate) fn meta_table_at(root: &Path, dir: &str) -> Option<Value> {
    read_json(&root.join(meta_path(dir))).filter(|v| v.is_object())
}

fn read_json(path: &Path) -> Option<Value> {
    let mut f = fs::File::open(path).ok()?;
    let mut s = String::new();
    f.read_to_string(&mut s).ok()?;
    serde_json::from_str::<Value>(&s).ok()
}

/// 绑定写面的**审计 diff**（2026-11-08 指挥裁：同工程改绑定表⛔ 弹卡，但**要记 diff**——从哪个落点
/// 改到哪个落点、谁改的（subject/channel 列）、什么时候（ts），用户翻审计看得见「这次绑定被改了」；
/// 绑定是权威 ⇒ 权威必须可追溯，⛔ 悄悄换靶）。形＝`键: 旧 → 新`／`键:（新增）→ 新`／`键: 旧 →（删）`；
/// 值念**根相对**落点（表里的层相对值折回——读账的人不该自己会算层相对）。帽 6 条＋「…另 N 条」
/// （账行⛔ 糊成墙）。零变化也如实说（「（内容无变化）」——写入而零变化与「diff 坏了」要分得开）。
pub(crate) fn bindings_diff_string(
    dir_rel: &str,
    before: &serde_json::Map<String, Value>,
    after: &serde_json::Map<String, Value>,
) -> String {
    let mut rows: Vec<String> = Vec::new();
    let mut keys: Vec<&String> = before.keys().chain(after.keys()).collect();
    keys.sort();
    keys.dedup();
    for k in keys {
        let b = before
            .get(k)
            .map(|v| resolve_layer_value(dir_rel, &str_of(v)));
        let a = after
            .get(k)
            .map(|v| resolve_layer_value(dir_rel, &str_of(v)));
        if b == a {
            continue;
        }
        rows.push(match (b, a) {
            (None, Some(nv)) => format!("{k}:（新增）→ {nv}"),
            (Some(ov), None) => format!("{k}: {ov} →（删）"),
            (Some(ov), Some(nv)) => format!("{k}: {ov} → {nv}"),
            (None, None) => unreachable!(),
        });
    }
    let table_name = meta_path(dir_rel);
    if rows.is_empty() {
        return format!("{table_name}（内容无变化）");
    }
    let extra = rows.len().saturating_sub(6);
    rows.truncate(6);
    let mut s = format!("{table_name}：{}", rows.join("；"));
    if extra > 0 {
        s.push_str(&format!("；…另 {extra} 条"));
    }
    s
}

/// 绑定表**写前**的读（绑定完整性插单④·2026-11-08）：缺席＝`{}`（「表缺席＝建一张」的合法支照旧）；
/// 在场而读不出/不是对象＝**当场拒**——旧形 `unwrap_or(json!({}))`＝把一张手编/在用的表静默抹成空
/// 再盖写（静默重建＝数据损坏：用户的条目一颗不剩，账上连一声都没有）。读面照走 `meta_table_at`
/// （读面⛔ 拒成 Err 的口径在那颗头上）——写面是另一回事：盖掉之前必须知道原来有什么。
fn read_table_for_write(path: &Path, label: &str) -> Result<Value, String> {
    if !path.exists() {
        return Ok(json!({}));
    }
    let mut s = String::new();
    fs::File::open(path).and_then(|mut f| f.read_to_string(&mut s))
        .map_err(|e| errf("HANDLER_ERROR", format!("{label}：{} 读不出（{e}）——不会静默重建（那是把一张在用的表悄悄抹成空）；先修好它，或删掉让它重建（删＝你明着不要了）", path.display())))?;
    serde_json::from_str::<Value>(&s).ok().filter(|v| v.is_object())
        .ok_or_else(|| errf("HANDLER_ERROR", format!("{label}：{} 不是一张合法的 JSON 对象表——不会静默重建（那是把一张在用的表悄悄抹成空）；先修好它，或删掉让它重建", path.display())))
}

/// 把一张 JSON 表落盘（绑定表总管）。⚠ R272：旧形是 `let _ = fs::write(...)`＝**盘上写不成这件事从来没到调用方手上**
/// （`setDocBindings` 照收 `Ok(表名)`、`completeBindings` 照发 `bindingsWritten`、账照记 `auto`——三张脸同时说谎，
/// 而那颗 Err 是**打得得到的**：同档 `binding_table_slot_occupied_by_a_directory_really_fails_to_write` 量的就是这一支）。
/// 交回 `Result`＝让每一颗调用方自己决定怎么把这句坏说出去（RPC 面进信封、通道面进账）。
fn write_json(root: &Path, path: &Path, value: &Value) -> Result<(), String> {
    // H1a 兜底（卷七十二 L2196）：叶子点也进闸——臂头守卫漏一颗时写侧仍排队（可重入，
    // 嵌套调用零成本空转）。真正的 RMWA 原子性靠臂头的守卫把「读→改→写」整段罩住。
    let _table = table_write_guard();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    crate::snapshots::write_with_snapshot(root, path, meta_table_canonical_text(value).as_bytes())
        .map(|_| ())
        .map_err(|e| errf("HANDLER_ERROR", format!("绑定表落盘失败：{e}")))
}

/* ── H1a（账本卷七十二 L2196）：绑定层表的写总闸 ─────────────────────────────────────────
 * 三窗（app/canvas/doc）＋mcp 多连接同进程并发进 `bindings_set_at` 那族写臂——
 * 「读表→改→写回」整段无锁 ⇒ 两枪交错＝后写盖前写＝丢一条用户的绑定（后枪读进来时还没有它；
 * 丢的也不是谁改错，是整段没人排队）。修＝**进程内全局表写锁**：全局一把（表写毫秒级，
 * 按路径分锁只添锁序复杂度不添公平）；可重入＝thread-local 深度计数——嵌套臂
 * （bindings_set_at → set_binding_in_dir → put_bindings_in_dir 那族）同线程只由最外层
 * 持锁、内层空转，⛔ 每颗臂自查调用图（新臂嵌旧臂＝死锁与漏锁都⛔ 要）。
 * 锁序恒定（⛔ 环）：TABLE（这颗）→ SNAP（snapshots 临界区）→ append.lock → OS；
 * audit 侧 append.lock→LIVE 在 TABLE 之后（audit ⛔ 反向回调 protocol 写臂＝序无环）。
 * 跨进程（两具桌面壳同工程）＝H1c/AG-H2 裁决在案，这颗只焊进程内。 */
/// CF-H1（卷八十）：配置/留档族的进程内写锁——updateConfig、永久允许、编译留档、诊断快照四臂
/// 都是"读全文→改→整写"的 RMWA；旧形裸 fs::write：两窗并改不同键＝后写拿旧文整档顶掉前写，
/// 撕裂半档又会触发本文件自家的"坏档拒写"纪律＝自挖坑闭环。锁形制借 TABLE 那颗的地板
/// （毒锁不自杀：into_inner 续跑——锁保护的是一串写，不是一致性不变量？不：它护的正是互不顶，
/// 持锁线程 panic 后档已 atomic 落成一致形状，续跑安全）。⛔ 进快照网（用户手编档不配 20 版复制）。
/// 锁序：CONFIG 与 TABLE/SNAP 零互调（这四臂从不碰 write_json）——若将来互调，须把 CONFIG 排进
/// "TABLE → SNAP → append.lock → OS" 的既有恒定序之前并把此句改口。
pub(crate) static CONFIG_WRITE_LOCK: Mutex<()> = Mutex::new(());

static TABLE_WRITE_LOCK: Mutex<()> = Mutex::new(());
thread_local! {
    static TABLE_LOCK_DEPTH: Cell<u32> = const { Cell::new(0) };
    static TABLE_LOCK_HELD: RefCell<Option<MutexGuard<'static, ()>>> = const { RefCell::new(None) };
}

/// H1a 表写守卫（RAII）：丢在写臂首行 `let _table = table_write_guard();` ＝「读→改→写回」
/// 整段排队；嵌套臂同线程空转（深度计数），丢出作用域＝最外层放锁。⛔ 跨线程搬家
/// （`PhantomData<*const ()>` 钉死 !Send/!Sync：深度计数在 thread-local，守卫跨线程搬＝
/// 计数与持锁分家）。
pub(crate) struct TableWriteGuard {
    _stay_here: PhantomData<*const ()>,
}

pub(crate) fn table_write_guard() -> TableWriteGuard {
    let outermost = TABLE_LOCK_DEPTH.with(|d| {
        let n = d.get();
        d.set(n + 1);
        n == 0
    });
    if outermost {
        let g = TABLE_WRITE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        TABLE_LOCK_HELD.with(|h| *h.borrow_mut() = Some(g));
    }
    TableWriteGuard {
        _stay_here: PhantomData,
    }
}

impl Drop for TableWriteGuard {
    fn drop(&mut self) {
        TABLE_LOCK_DEPTH.with(|d| {
            let n = d.get().saturating_sub(1);
            d.set(n);
            if n == 0 {
                // MutexGuard 出列＝放锁（panic 展开时 Drop 照走＝锁不悬死）。
                TABLE_LOCK_HELD.with(|h| {
                    let _ = h.borrow_mut().take();
                });
            }
        });
    }
}

/// `.verilogviz.json` 落盘文面＝契约主人逐字形（台账移交⑨ 落地：扩展壳 `writeMeta` 的桌面镜像——
/// 「以 shared/ 契约为唯一主人，两壳都从契约读，⛔ 各自维护」）：
/// 顶层键序＝`table_text_key_order`（M1／卷八十定形：HEAD 领头 → circuits（**缺席补 []**——显式
/// 取消表的空也是一句真话）→ bindings（缺席补 {}）→ 其余键**码点字母序**；判据主人＝shared
/// `tableTextKeyOrder`，两壳吃 `bindingsFixtures.json` tableOrder 族成对判——旧注"碰到那天再评
/// preserve_order"那天由夹具落钉结案：字母序为正，扩展壳从插入序改对齐，⛔ 动 serde）。2 空格缩进＋尾换行。
/// M1（卷八十）：`shared/bindingsLayer.ts::tableTextKeyOrder` 的桌面镜像——顶层键序唯一主人＝那颗，
/// 此函数是它的判据脸（canonical 文面组装与夹具对拍臂都吃这颗，⛔ 两份规则）。字母序＝码点序
/// （Rust String Ord 天然；TS 侧比较器同形），"碰到那天再评"由 tableOrder 族夹具结案。
pub(crate) fn table_text_key_order(keys: &[String]) -> Vec<String> {
    let set: std::collections::HashSet<&str> = keys.iter().map(|k| k.as_str()).collect();
    let head: Vec<String> = ["$schema", "schemaVersion", "kind", "meta"]
        .iter()
        .filter(|h| set.contains(**h))
        .map(|h| h.to_string())
        .collect();
    let mut rest: Vec<String> = keys
        .iter()
        .filter(|k| {
            !matches!(
                k.as_str(),
                "$schema" | "schemaVersion" | "kind" | "meta" | "circuits" | "bindings"
            )
        })
        .cloned()
        .collect();
    rest.sort();
    rest.dedup();
    [
        head,
        vec!["circuits".to_string(), "bindings".to_string()],
        rest,
    ]
    .concat()
}

fn meta_table_canonical_text(v: &Value) -> String {
    let Some(map) = v.as_object() else {
        return serde_json::to_string_pretty(v).unwrap_or_default() + "\n";
    };
    // M1：键序判据交还镜像主人（旧 inline 那份 HEAD+push 的组装与此函数同规则——两份必漂，收一）。
    let keys: Vec<String> = table_text_key_order(&map.keys().cloned().collect::<Vec<_>>());
    let mut s = String::from("{\n");
    for (i, k) in keys.iter().enumerate() {
        let v = map.get(k).cloned().unwrap_or_else(|| {
            if k == "circuits" {
                json!([])
            } else {
                json!({})
            }
        });
        let pretty = serde_json::to_string_pretty(&v).unwrap_or_default();
        // 嵌套续行补一级缩进（对齐 JSON.stringify(_,_,2) 的深度缩进）
        let indented = pretty
            .lines()
            .enumerate()
            .map(|(n, l)| {
                if n == 0 {
                    l.to_string()
                } else {
                    format!("  {l}")
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
        let key_json = serde_json::to_string(k).unwrap_or_default();
        s.push_str(&format!("  {key_json}: {indented}"));
        s.push_str(if i + 1 < keys.len() { ",\n" } else { "\n" });
    }
    s.push_str("}\n");
    s
}

/// 重名自动 `(n)` 递增（与扩展壳 `getUniqueName` 同语义）。
pub(crate) fn unique_name(root: &Path, name: &str) -> String {
    let target = root.join(name);
    if !target.exists() {
        return name.to_string();
    }
    let dot = name.rfind('.').unwrap_or(name.len());
    let (base, ext) = name.split_at(dot);
    let ext = if dot < name.len() { ext } else { "" };
    let mut i = 2;
    loop {
        let candidate = format!("{base} ({i}){ext}");
        if !root.join(&candidate).exists() {
            return candidate;
        }
        i += 1;
    }
}

/// 文件夹名去重：`name 副本` → `name 副本 (2)`……（扩展壳 `naming.ts::uniqueFolderName` 镜像——
/// 旧 UI「复制文件夹」的口语形态原样保留；⛔ 复用上面那颗 `unique_name` 的 `(2)` 形，两族去重形是两种语义，
/// 谁借谁＝同一颗工具两壳落两种副本名）。
pub(crate) fn unique_folder_name(dir: &Path, name: &str) -> String {
    let mut candidate = format!("{name} 副本");
    let mut i = 2;
    while dir.join(&candidate).exists() {
        candidate = format!("{name} 副本 ({i})");
        i += 1;
    }
    candidate
}

/// 默认配置（镜像扩展壳 `getConfig` 的默认值；Tauri 没有 contributes.configuration，回硬编码默认）。
/// ── `verilogViz.*` 折叠的 Rust 镜像（R199／#116）───────────────────────────────
/// 表本体＝`shared/hostConfig.ts`。这里再有一份的理由：Rust 侧⛔ 跑 TS，而⛔ 为此把 node 拉进桌面壳
/// （R138 已经拆过一次那条依赖）。**两份实现由同一张 `shared/hostConfigFixtures.json` 成对判**
/// （`host_config_matches_shared_fixtures` 那格逐案对；改一边不改另一边＝cargo 与 vitest 各红一头）。
///
/// 为什么要有这件事：`getConfig` 过去交回的是一颗**写死的字面量**——独立桌面上那 14 颗开关
/// 既改不动也说不出来，屏幕照样画一套而永远是默认值＝假权威。
enum VVKind {
    Str {
        def: &'static str,
        en: &'static [&'static str],
        blank_unset: bool,
    },
    Bool {
        def: bool,
    },
    Num {
        def: f64,
        en: &'static [f64],
        min: Option<f64>,
        max: Option<f64>,
    },
}
struct VVSpec {
    key: &'static str,
    sect: &'static str,
    field: &'static str,
    kind: VVKind,
}

/// 折叠表那批（⛔ 含 `verilogViz.language`——⚠ 这句旧话"那颗的读者是扩展壳自己的 i18n"**已过期**：R200 束20 现读＝
/// 那颗键此前两壳都⛔ 读者，现由 `shared/languageOwner.ts::resolveLanguage` 认（扩展壳已接，桌面仍欠注入点＝#158 下半）；
/// 它照旧⛔ 经 `getConfig` 上屏——上屏要的是契约里那颗新键，那是 #155/#156 那一档）。
/// 名单／上下限／默认值与 `extension/package.json` 的 `contributes.configuration` 逐颗相等（vitest 那半颗尺钉）。
const VV_SPECS: &[VVSpec] = &[
    VVSpec {
        key: "compile.topModule",
        sect: "compile",
        field: "topModule",
        kind: VVKind::Str {
            def: "",
            en: &[],
            blank_unset: true,
        },
    },
    VVSpec {
        key: "compile.yosysOptions",
        sect: "compile",
        field: "yosysOptions",
        kind: VVKind::Str {
            def: "",
            en: &[],
            blank_unset: true,
        },
    },
    VVSpec {
        key: "compile.noFlatten",
        sect: "compile",
        field: "noFlatten",
        kind: VVKind::Bool { def: false },
    },
    VVSpec {
        key: "compile.noOpt",
        sect: "compile",
        field: "noOpt",
        kind: VVKind::Bool { def: false },
    },
    VVSpec {
        key: "compile.autoRecompile",
        sect: "compile",
        field: "autoRecompile",
        kind: VVKind::Bool { def: true },
    },
    // CO-H1：编译 worker 看门狗硬时限（毫秒）——默认 120000＝P99 编译时长的宽容倍数（只咬真挂死），
    // 与 TS 侧 `verilogWorkerClient.ts::DEFAULT_COMPILE_DEADLINE_MS` 同值（compileWorker.test.ts ⑤ 钉相等）。
    VVSpec {
        key: "compile.timeoutMs",
        sect: "compile",
        field: "timeoutMs",
        kind: VVKind::Num {
            def: 120000.0,
            en: &[],
            min: Some(5000.0),
            max: Some(3600000.0),
        },
    },
    VVSpec {
        key: "sandbox.gridSize",
        sect: "sandbox",
        field: "gridSize",
        kind: VVKind::Num {
            def: 16.0,
            en: &[],
            min: Some(4.0),
            max: Some(64.0),
        },
    },
    VVSpec {
        key: "sandbox.showGrid",
        sect: "sandbox",
        field: "showGrid",
        kind: VVKind::Bool { def: true },
    },
    VVSpec {
        key: "sandbox.snapToGrid",
        sect: "sandbox",
        field: "snapToGrid",
        kind: VVKind::Bool { def: true },
    },
    VVSpec {
        key: "sandbox.wireStyle",
        sect: "sandbox",
        field: "wireStyle",
        kind: VVKind::Str {
            def: "metro",
            en: &["metro", "orthogonal", "straight"],
            blank_unset: false,
        },
    },
    VVSpec {
        key: "sandbox.defaultBits",
        sect: "sandbox",
        field: "defaultBits",
        kind: VVKind::Num {
            def: 1.0,
            en: &[1.0, 2.0, 4.0, 8.0, 16.0],
            min: None,
            max: None,
        },
    },
    VVSpec {
        key: "sandbox.autoStartSim",
        sect: "sandbox",
        field: "autoStartSim",
        kind: VVKind::Bool { def: true },
    },
    VVSpec {
        key: "sandbox.simSpeedMs",
        sect: "sandbox",
        field: "simSpeedMs",
        kind: VVKind::Num {
            def: 10.0,
            en: &[],
            min: Some(5.0),
            max: Some(200.0),
        },
    },
    VVSpec {
        key: "sandbox.foldConstants",
        sect: "sandbox",
        field: "foldConstants",
        kind: VVKind::Bool { def: true },
    },
    VVSpec {
        key: "bindings.policy",
        sect: "bindings",
        field: "policy",
        kind: VVKind::Str {
            def: "auto",
            en: &["auto", "strict"],
            blank_unset: false,
        },
    },
    // R200／#115 后半：桌面那颗"谁在答"也归这张表管（名单＝`shared/agentBackends.json` 的三颗 id，①-k 钉等式）。
    VVSpec {
        key: "agent.backend",
        sect: "agent",
        field: "backend",
        kind: VVKind::Str {
            def: "mock",
            en: &["mock", "aider", "claude"],
            blank_unset: false,
        },
    },
    // R252／#177 前半：T3 逐项开关（⇔shared/hostConfig.ts 同颗，tauriMirror 键集尺钉相等）
    VVSpec {
        key: "agent.allowShell",
        sect: "agent",
        field: "allowShell",
        kind: VVKind::Bool { def: false },
    },
];

/// 写面**多出来**那几颗（R236／#171）：`verilogViz.language` 有真读者（`raw_language`→`languageRaw`→前端
/// `localeSeed`），却⛔ 进上面那张折叠表——画布那份值⛔ 该多一颗"语言"。旧形状于是把它挡在名册外，
/// 用户改界面语言只剩手改 `.vscode/settings.json` 一条路（＝「任何要用户自己动文件的都算缺陷」那一格）。
/// ⚠ 名单与 `extension/package.json` 的 `contributes…["verilogViz.language"].enum` 同一颗，
///   并由 `shared/hostWriteFixtures.json` 两壳成对判；**`auto` 是那颗键的默认值**，把它点成"不在名单"
///   ＝一开机就报错（名册 854 那一族）。
const VV_WRITE_ONLY: &[(&str, VVKind)] = &[(
    "language",
    VVKind::Str {
        def: "auto",
        en: &["auto", "zh-CN", "en"],
        blank_unset: false,
    },
)];

/* ── 工作台命名空间的 Leaf 通道（KNOWN_ISSUES 二-11 收口，2026-11-08）─────────────────────
 * `editor.*`／`files.*`／`window.*`＝VS Code 自家命名空间的**顶层平名键**。桌面壳没有 VS Code，
 * 这几颗由本壳代管；扩展壳里它们是 VS Code 宿主自家兑现的——所以这张表**桌面独有**（⛔ 进
 * VV_SPECS/VV_WRITE_ONLY＝那两张与 TS 侧逐颗成对，扩展壳 `updateConfig` 收它们＝伸手进别人名册）。
 * 判据镜像 `src/app/editorSettings.ts::EDITOR_SETTING_SPECS`（11 颗）＋`shared/hostConfig.ts::
 * VV_WINDOW_OPEN_MODE`（2 颗）——面板行由那两颗名册派生，这里收的是同一份键/型/域/缺省；
 * 两册漂移由 `shared/hostWriteFixtures.json` 的 `deskOnlyRoster` 段钉（夹具注里写着为什么）。 */
struct WBSpec {
    key: &'static str,
    kind: VVKind,
}
const WB_SPECS: &[WBSpec] = &[
    WBSpec {
        key: "editor.fontSize",
        kind: VVKind::Num {
            def: 14.0,
            en: &[],
            min: Some(6.0),
            max: Some(100.0),
        },
    },
    WBSpec {
        key: "editor.lineHeight",
        kind: VVKind::Num {
            def: 19.0,
            en: &[],
            min: Some(0.0),
            max: Some(150.0),
        },
    },
    WBSpec {
        key: "editor.fontFamily",
        kind: VVKind::Str {
            def: "",
            en: &[],
            blank_unset: false,
        },
    }, // 空串＝壳缺省字族（合法写值，⛔ 当「没说」）
    WBSpec {
        key: "editor.tabSize",
        kind: VVKind::Num {
            def: 4.0,
            en: &[],
            min: Some(1.0),
            max: Some(16.0),
        },
    },
    WBSpec {
        key: "editor.insertSpaces",
        kind: VVKind::Bool { def: true },
    },
    WBSpec {
        key: "editor.detectIndentation",
        kind: VVKind::Bool { def: true },
    },
    WBSpec {
        key: "files.autoSave",
        kind: VVKind::Str {
            def: "off",
            en: &["off", "onFocusChange", "afterDelay"],
            blank_unset: false,
        },
    },
    WBSpec {
        key: "files.trimTrailingWhitespace",
        kind: VVKind::Bool { def: false },
    },
    WBSpec {
        key: "editor.renderWhitespace",
        kind: VVKind::Bool { def: false },
    },
    WBSpec {
        key: "editor.wordWrap",
        kind: VVKind::Str {
            def: "off",
            en: &["off", "on"],
            blank_unset: false,
        },
    },
    WBSpec {
        key: "editor.minimap",
        kind: VVKind::Bool { def: true },
    },
    WBSpec {
        key: "window.openFoldersInNewWindow",
        kind: VVKind::Str {
            def: "prompt",
            en: &["on", "off", "prompt"],
            blank_unset: false,
        },
    },
    WBSpec {
        key: "window.openFilesInNewWindow",
        kind: VVKind::Str {
            def: "prompt",
            en: &["on", "off", "prompt"],
            blank_unset: false,
        },
    },
];

/// 那颗键在档里的**落点**：折叠名册那批住「域→叶」，只写那颗住平名（`verilogViz.language`），
/// 工作台族（WB_SPECS）住**顶层平名**（`editor.fontSize`——VS Code 自家形状，⛔ 带 verilogViz 前缀）。
/// 找跨度与写回自检都问这一颗——⛔ 两处各认一套形状（#154 那族"写成而读不回"的另一头）。
enum WriteTarget {
    Folded(&'static VVSpec),
    Leaf(&'static str),
    Workbench(&'static WBSpec),
}

/// 写面名册的一处出口（⛔ 手打颗数进文案：旧那句在两壳＋契约＋英文表各写了一遍名册的颗数，名册一变四处一起谎）。
fn writable_count() -> usize {
    VV_SPECS.len() + VV_WRITE_ONLY.len() + WB_SPECS.len()
}

fn write_target(key: &str) -> Option<WriteTarget> {
    if let Some(s) = VV_SPECS.iter().find(|s| s.key == key) {
        return Some(WriteTarget::Folded(s));
    }
    if let Some(w) = WB_SPECS.iter().find(|w| w.key == key) {
        return Some(WriteTarget::Workbench(w));
    }
    VV_WRITE_ONLY
        .iter()
        .find(|(k, _)| *k == key)
        .map(|(k, _)| WriteTarget::Leaf(k))
}

/// 这颗键的写前面板（名单／上下限／类型）——折叠那 16 颗与只写那颗与工作台族走同一串 `why` 小码。
fn write_kind(key: &str) -> Option<&'static VVKind> {
    match write_target(key)? {
        WriteTarget::Folded(s) => Some(&s.kind),
        WriteTarget::Workbench(w) => Some(&w.kind),
        WriteTarget::Leaf(k) => VV_WRITE_ONLY
            .iter()
            .find(|(n, _)| *n == k)
            .map(|(_, kind)| kind),
    }
}

/// `verilogViz.language` 那颗的**唯一**读法（R236 从 `get_config` 里抽出来）：容器内那颗优先，其次顶层点分平名。
/// 读它、写它、写完回读自检三处都问这一颗 ⇒ "写进去的位置正是读得到的位置"当场证得到。
/// ⛔ 认顶层裸 `language`（那颗⛔ 我们的），也⛔ 在这里判语系认不认得（取舍住 `shared/languageOwner.ts`）。
fn raw_language(vv: &Value) -> Option<&str> {
    vv.get("verilogViz")
        .and_then(|v| v.get("language"))
        .or_else(|| vv.get("verilogViz.language"))
        .and_then(|v| v.as_str())
}

fn vv_num(n: f64) -> Value {
    if n.fract() == 0.0 {
        json!(n as i64)
    } else {
        json!(n)
    }
}

fn vv_default(kind: &VVKind) -> Value {
    match kind {
        VVKind::Str {
            def, blank_unset, ..
        } => {
            if *blank_unset {
                Value::Null
            } else {
                json!(def)
            }
        }
        VVKind::Bool { def } => json!(def),
        VVKind::Num { def, .. } => vv_num(*def),
    }
}

/// 原始值 →（能用的值，没认的名单）。规则与 `shared/hostConfig.ts::foldVVSettings` 逐条同形：
/// 类型不合＝`type`、名单外＝`enum`、上下限外＝`range`、拼错的键＝`unknown`；空串＝"没说"（⛔ 记忽略）。
/// 交回的 `ignored` 按 key 排好序（两壳同一串顺序）。
pub(crate) fn fold_vv_settings(raw: &Value) -> (Value, Vec<Value>) {
    let mut out = serde_json::Map::new();
    for s in VV_SPECS {
        // R319／#193②：`blankMeansUnset` 那两颗字符串项的默认＝「没说」＝键⛔ 在场——契约 `topModule?:string`・
        // webview 类型（`src/lib/host/host.ts`）・扩展壳折叠三方同读「省键」，null 在场是桌面单方旧脸
        //（R301 方向＝改回包那一侧）；真设了值才落键，显式写空串也摘键＝与 TS 同形（下面那支照旧）。
        if matches!(
            s.kind,
            VVKind::Str {
                blank_unset: true,
                ..
            }
        ) {
            continue;
        }
        let sect = out
            .entry(s.sect)
            .or_insert_with(|| Value::Object(Default::default()));
        sect.as_object_mut()
            .unwrap()
            .insert(s.field.to_string(), vv_default(&s.kind));
    }
    let mut ignored: Vec<Value> = Vec::new();
    let table = raw.as_object().cloned().unwrap_or_default();
    // 一颗键四种在场形状都要认（R200／#154，顺序与 `shared/hostConfig.ts` 逐条同形）：
    //   ① `sandbox.gridSize`（调用方已剥到 `verilogViz` 里）② `verilogViz.sandbox.gridSize`（真 VS Code 写的平名）
    //   ③ `verilogViz` → `sandbox` → `gridSize`（人手写的真嵌套）④ `verilogViz` → `sandbox.gridSize`（本仓历史形状）
    // 桌面 `get_config` 现在交**整份** JSON（旧版先剥一层 ⇒ ②③ 那两种在桌面上整族读不到＝扩展生效而桌面回落默认）。
    let sub: serde_json::Map<String, Value> =
        match table.get("verilogViz").and_then(|v| v.as_object()) {
            Some(m) => m.clone(),
            None => serde_json::Map::new(),
        };
    for s in VV_SPECS {
        let prefixed = format!("verilogViz.{}", s.key);
        let deep = sub
            .get(s.sect)
            .and_then(|o| o.as_object())
            .and_then(|o| o.get(s.field));
        let v = match (table.get(s.key), table.get(&prefixed), sub.get(s.key), deep) {
            (Some(x), _, _, _) if !x.is_null() => Some(x),
            (_, Some(x), _, _) if !x.is_null() => Some(x),
            (_, _, Some(x), _) if !x.is_null() => Some(x),
            (_, _, _, Some(x)) if !x.is_null() => Some(x),
            _ => None,
        };
        let Some(v) = v else { continue };
        let good: Option<Value> = match &s.kind {
            VVKind::Bool { .. } => v.as_bool().map(|b| json!(b)).or_else(|| {
                ignored.push(json!({ "key": s.key, "why": "type" }));
                None
            }),
            VVKind::Num { en, min, max, .. } => match v.as_f64() {
                None => {
                    ignored.push(json!({ "key": s.key, "why": "type" }));
                    None
                }
                Some(n) if !en.is_empty() && !en.contains(&n) => {
                    ignored.push(json!({ "key": s.key, "why": "enum" }));
                    None
                }
                Some(n)
                    if min.map(|m| n < m).unwrap_or(false)
                        || max.map(|m| n > m).unwrap_or(false) =>
                {
                    ignored.push(json!({ "key": s.key, "why": "range" }));
                    None
                }
                Some(n) => Some(vv_num(n)),
            },
            VVKind::Str {
                en, blank_unset, ..
            } => match v.as_str() {
                None => {
                    ignored.push(json!({ "key": s.key, "why": "type" }));
                    None
                }
                Some(x) if !en.is_empty() && !en.contains(&x) => {
                    ignored.push(json!({ "key": s.key, "why": "enum" }));
                    None
                }
                Some("") if *blank_unset => Some(Value::Null), // 没说＝把那颗键摘掉（与 TS 同形）
                Some(x) => Some(json!(x)),
            },
        };
        let Some(val) = good else { continue };
        let sect = out
            .entry(s.sect)
            .or_insert_with(|| Value::Object(Default::default()));
        let obj = sect.as_object_mut().unwrap();
        if val.is_null() {
            obj.remove(s.field);
        } else {
            obj.insert(s.field.to_string(), val);
        }
    }
    // 拼错的键要点名（用户以为改了，其实那颗从来没被读过）；规则与 `shared/hostConfig.ts` 逐条同形。
    // ⚠ 两层都得扫（R200／#154）：交整份时打字错误住在 `verilogViz` 子对象里，只扫顶层＝那颗没认的键没人念。
    // 归这张表管的那一**族**由前缀定而⛔ 由"首段是不是域名"定（R262／#158 收紧，与 TS 同形）：
    //   `verilogViz.gridSise`（人手漏掉域名那一层）从前在两壳都静默。顶层裸点分相对名（形状①）仍按域名认——
    //   `editor.fontSize` 那颗住的是别人的 namespace，⛔ 归这张表管。
    //   域名容器**再往里**那一层也扫（R263／#158 余下半＝下面 `sub` 那颗循环里那一钻），报出来的相对名带域名而⛔ 带前缀。
    let mut rels: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    for k in table.keys() {
        if k == "verilogViz" || ["compile", "sandbox", "bindings", "agent"].contains(&k.as_str()) {
            continue;
        }
        let prefixed = k.starts_with("verilogViz.");
        let head = k.split('.').next().unwrap_or("");
        if !prefixed && !["compile", "sandbox", "bindings", "agent"].contains(&head) {
            continue;
        }
        rels.insert(k.strip_prefix("verilogViz.").unwrap_or(k).to_string());
    }
    for k in sub.keys() {
        if ["compile", "sandbox", "bindings", "agent"].contains(&k.as_str()) {
            // 域名容器**再往里**那一层也点名（R263／#158 余下半，与 TS 那颗同形）：报出来的相对名＝`域名.字段名`。
            // 只钻这一层；钻进已声明那颗叶子的值里＝`type` 那一档的活，⛔ 是 unknown。
            if let Some(inner) = sub.get(k).and_then(|v| v.as_object()) {
                for f in inner.keys() {
                    if VV_SPECS
                        .iter()
                        .any(|s| s.sect == k.as_str() && s.field == f.as_str())
                    {
                        continue;
                    }
                    rels.insert(format!("{}.{}", k, f));
                }
            }
            continue;
        }
        rels.insert(k.strip_prefix("verilogViz.").unwrap_or(k).to_string());
    }
    rels.remove("verilogViz"); // 兜住 `{"verilogViz":{"verilogViz":…}}` 那种套娃
    for rel in rels {
        // 写面名册（`VV_WRITE_ONLY`）也算"认得"：`language` 只写不折而早有真读者，报成没认＝屏幕上一句假话。
        if VV_SPECS.iter().any(|s| s.key == rel) {
            continue;
        }
        if VV_WRITE_ONLY.iter().any(|(k, _)| *k == rel) {
            continue;
        }
        ignored.push(json!({ "key": rel, "why": "unknown" }));
    }
    ignored.sort_by(|a, b| {
        a["key"]
            .as_str()
            .unwrap_or("")
            .cmp(b["key"].as_str().unwrap_or(""))
    });
    (Value::Object(out), ignored)
}

/// 把 JSONC 折成 serde 认得的 JSON：去 `//`／`/* */` 注释、去 `,` 紧跟 `}`／`]` 的尾逗号、去 BOM。
/// 只给 `.vscode/settings.json` 用——那颗档的**格式主人是编辑器**，VS Code 天天写注释进去；
/// 工程自己那两份（`.vv/api.json`／`.vv/api.grants.json`）规矩由本项设定＝严格 JSON（CONFIG_PROTOCOL §9.1）。
/// 按状态机走而⛔ 正则替换：`"url": "http://x"` 里那两颗 `/` 一旦被当注释咬掉，交回的就不是用户写的那颗值。
pub(crate) fn strip_jsonc(src: &str) -> String {
    let mut out = String::with_capacity(src.len());
    let mut chars = src.chars().peekable();
    let (mut in_str, mut escaped) = (false, false);
    while let Some(c) = chars.next() {
        if in_str {
            out.push(c);
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                in_str = false;
            }
            continue;
        }
        match c {
            '"' => {
                in_str = true;
                out.push(c);
            }
            '/' => match chars.peek() {
                Some('/') => {
                    chars.next();
                    while let Some(n) = chars.next() {
                        if n == '\n' {
                            out.push('\n');
                            break;
                        }
                    } // 留换行＝报错行号对得上
                }
                Some('*') => {
                    chars.next();
                    let mut prev = '\0';
                    let mut newlines = 0usize;
                    while let Some(n) = chars.next() {
                        if prev == '*' && n == '/' {
                            break;
                        }
                        if n == '\n' {
                            newlines += 1;
                        }
                        prev = n;
                    }
                    // 跨行的块注释要把**换行留在原处**：那句 `expected value at line N` 是用户去看哪一行的唯一线索，
                    // 全折成一颗空格＝报错指着文件末尾说"这里坏了"（#141 那一族：诊断出口要说得出行号）。
                    if newlines == 0 {
                        out.push(' ');
                    } else {
                        for _ in 0..newlines {
                            out.push('\n');
                        }
                    }
                }
                _ => out.push(c),
            },
            '}' | ']' => {
                // ⚠ 只摘那颗逗号，**它后面的空白留在原处**：旧形状先 `trim_end` 再退一颗，于是
                //   `{\n "a": 1,\n}` 里那颗换行被一起吃掉——报错行号从此漂一格，正是上面"留换行"要防的事
                //   （R262／#158 配平 TS 那颗时被成对夹具的换行不变量当场抓出）。
                let ws = out.len() - out.trim_end().len();
                let head = out.len() - ws;
                if head > 0 && out.as_bytes()[head - 1] == b',' {
                    out.remove(head - 1);
                }
                out.push(c);
            }
            _ => out.push(c),
        }
    }
    out
}

/// 桌面壳的 `getConfig`：真读 `<工程根>/.vscode/settings.json` 的 `verilogViz` 段（R199／#116）。
/// 交回的三颗 `sourceKind`／`sourcePath`／`ignored` 说的是"这批值从哪来、有幾颗没认"——
/// ⛔ 由界面猜，也⛔ 读不到时假装读到（旧版那颗写死的字面量就是这一格）。
/// `pub(crate)`（R200／#115 后半）：`agent::backend_from_project` 也问这一颗出口——⛔ 为那一个键再写一份 JSON 读法。
pub(crate) fn get_config(root: &Path) -> Value {
    let rel = ".vscode/settings.json";
    let file = root.join(".vscode").join("settings.json");
    let (vv, kind, err) = match fs::read_to_string(&file) {
        Err(_) => (json!({}), "defaults", Value::Null),
        // R200／#147：这颗档按编辑器的规矩读（注释＋尾逗号＋BOM），⛔ 用严格 JSON 读它——
        // 那样一句注释就让 16 颗设置整份折回默认，而扩展壳照生效＝同一工程两套真值，
        // 屏幕上那句"读不成"也⛔ 能替用户解释为什么他改的东西没动。
        Ok(text) => {
            // R262／#158：**先剥注释再问空不空**。整份是注释／一个字都没写＝用户没写东西，⛔ 是"读不成"——
            //   旧形状把这两种折成一句，屏幕上那句 `expected value at line 1 column 1` 是替用户编的坏消息
            //   （TS 那侧同一条规矩＝`shared/jsonc.ts::parseJsonc` 的 `empty` 臂）。
            let body = strip_jsonc(text.trim_start_matches('\u{feff}'));
            if body.trim().is_empty() {
                (json!({}), "project-file", Value::Null)
            } else {
                match serde_json::from_str::<Value>(&body) {
                    Err(e) => (json!({}), "unreadable", json!(format!("{}", e))),
                    // R200／#154：交**整份** JSON 给折叠主人（旧版在这里先剥一层 `verilogViz` ⇒ 真 VS Code 写的
                    // 整颗点分平名与人手写的真嵌套在桌面上**整族读不到**，而扩展壳照生效＝同一工程两套真值，#147 那一族）。
                    Ok(v) => (v, "project-file", Value::Null),
                }
            }
        }
    };
    let (mut cfg, ignored) = fold_vv_settings(&vv);
    let obj = cfg.as_object_mut().unwrap();
    // editorFontSize 省键（2026-11-06·P0-3a 连带）：契约是 `?:number`＝可缺席——桌面⛔ 有原生编辑器
    // 字号可跟，恒交 null 在场＝「缺席」与「没这档事」分不开，且 mcp 面那把值型尺（在场就要对型）当场红。
    // 消费者 settingsStore 只认 typeof number——省键与 null 同下落（⛔ 读者损失）。扩展壳照交真值。
    obj.insert("sourceKind".into(), json!(kind));
    obj.insert(
        "sourcePath".into(),
        if kind == "project-file" {
            json!(rel)
        } else {
            Value::Null
        },
    );
    obj.insert("sourceError".into(), err);
    obj.insert("ignored".into(), json!(ignored));
    // R200／#158：那颗语言键的**原始值**照实交出——⛔ 在这里判断（取舍只许住 `shared/languageOwner.ts`：
    // Rust 再写一份折法＝两壳同一句话两种实现，#147／#154 那一族"同一工程两套真值"就回来了）。
    // 两种写法都认（真嵌套＋点分平名＝#154 现读过的形状）；⛔ 有那颗键＝Null（前端按"没说"走）。
    // R200／#158：那颗语言键的**原始值**照实交出——⛔ 在这里判断（取舍只许住 `shared/languageOwner.ts`：
    // Rust 再写一份折法＝两壳同一句话两种实现，#147／#154 那一族"同一工程两套真值"就回来了）。
    // R236／#171：那两种在场形状抽进 `raw_language`——**写出**与**写回自检**从此与这里同一颗函数。
    obj.insert(
        "languageRaw".into(),
        raw_language(&vv).map(|s| json!(s)).unwrap_or(Value::Null),
    );
    cfg
}

// ── R203/#155：`updateConfig`（第 21 颗 RPC）——就地改一颗 `verilogViz.*` 设置 ──────────

/// 一颗设置值的**写前**验证：key 必须在**写面**名册里（拼错＝NOT_FOUND；R236／#171 起那张册
/// ＝折叠那 16 颗＋只写不折的 `language`，⛔ 用折叠规则验只写那颗——折叠⛔ 认它，`ignored` 恒空＝什么值都放行），
/// value 先过约束（类型/名单/上下限不合＝VALUE_REJECTED 带 why）。
/// ⛔ 写进去再靠 `ignored` 念——那是"写成了却没生效"的陷阱形状（用户按了保存，屏幕说没认）。
/// 交回**要写进档里的规范值**（数字折整颗：16.0 写成 16，与折叠交回的同形）。
fn validate_setting(key: &str, value: &Value) -> Result<Value, String> {
    let Some(kind) = write_kind(key) else {
        return Err(errf(
            "NOT_FOUND",
            format!(
                "updateConfig：没这颗键（{key}）——名册（现 {} 颗）外的名字不能写",
                writable_count()
            ),
        ));
    };
    match kind {
        VVKind::Bool { .. } => value.as_bool().map(|b| json!(b)).ok_or_else(|| {
            errf(
                "VALUE_REJECTED",
                format!("updateConfig：{key} 没写成（type）——要布尔"),
            )
        }),
        VVKind::Num { en, min, max, .. } => match value.as_f64() {
            None => Err(errf(
                "VALUE_REJECTED",
                format!("updateConfig：{key} 没写成（type）——要数字"),
            )),
            Some(n) if !en.is_empty() && !en.contains(&n) => Err(errf(
                "VALUE_REJECTED",
                format!("updateConfig：{key} 没写成（enum）——不在名单里"),
            )),
            Some(n)
                if min.map(|m| n < m).unwrap_or(false) || max.map(|m| n > m).unwrap_or(false) =>
            {
                Err(errf(
                    "VALUE_REJECTED",
                    format!("updateConfig：{key} 没写成（range）——超出可用范围"),
                ))
            }
            Some(n) => Ok(vv_num(n)),
        },
        VVKind::Str { en, .. } => match value.as_str() {
            None => Err(errf(
                "VALUE_REJECTED",
                format!("updateConfig：{key} 没写成（type）——要字符串"),
            )),
            Some(x) if !en.is_empty() && !en.contains(&x) => Err(errf(
                "VALUE_REJECTED",
                format!("updateConfig：{key} 没写成（enum）——不在名单里"),
            )),
            Some(x) => Ok(json!(x)),
        },
    }
}

/// JSONC 光标：跳空白与注释（⛔ 咬字符串）。只在**已通过 serde 解析**的原文上走（坏形状不会到这）。
/// 字节级扫描对 UTF-8 安全：续字节（≥0x80）永不等于这里比较的 ASCII。
fn jsonc_skip_ws(src: &str, mut i: usize) -> usize {
    let b = src.as_bytes();
    while i < b.len() {
        match b[i] {
            b' ' | b'\t' | b'\r' | b'\n' => i += 1,
            b'/' if i + 1 < b.len() && b[i + 1] == b'/' => {
                i += 2;
                while i < b.len() && b[i] != b'\n' {
                    i += 1;
                }
            }
            b'/' if i + 1 < b.len() && b[i + 1] == b'*' => {
                i += 2;
                while i + 1 < b.len() && !(b[i] == b'*' && b[i + 1] == b'/') {
                    i += 1;
                }
                i = (i + 2).min(b.len());
            }
            _ => break,
        }
    }
    i
}

/// 一颗字符串字面量的闭引号后一位（start 指向开引号）。`\` 转义照跳（`\uXXXX` 的 4 颗 hex 是 ASCII）。
fn jsonc_string_end(src: &str, start: usize) -> usize {
    let b = src.as_bytes();
    let mut i = start + 1;
    while i < b.len() {
        match b[i] {
            b'\\' => i += 2,
            b'"' => return i + 1,
            _ => i += 1,
        }
    }
    i
}

/// 一颗值的（起，止）跨度（start＝值首字符；止＝值末字符的后一位）。
/// 对象/数组走同种括号的平衡深度（字符串与注释不咬）；字面量走到分隔符。
fn jsonc_value_span(src: &str, start: usize) -> Option<(usize, usize)> {
    let b = src.as_bytes();
    if start >= b.len() {
        return None;
    }
    match b[start] {
        b'"' => {
            let e = jsonc_string_end(src, start);
            (e > start + 1).then_some((start, e))
        }
        b'{' | b'[' => {
            let (open, close) = (b[start], if b[start] == b'{' { b'}' } else { b']' });
            let mut depth = 0i32;
            let mut i = start;
            while i < b.len() {
                match b[i] {
                    b'"' => {
                        i = jsonc_string_end(src, i);
                        continue;
                    }
                    b'/' if i + 1 < b.len() && (b[i + 1] == b'/' || b[i + 1] == b'*') => {
                        i = jsonc_skip_ws(src, i);
                        continue;
                    }
                    c if c == open => depth += 1,
                    c if c == close => {
                        depth -= 1;
                        if depth == 0 {
                            return Some((start, i + 1));
                        }
                    }
                    _ => {}
                }
                i += 1;
            }
            None
        }
        _ => {
            let mut i = start;
            while i < b.len() {
                match b[i] {
                    b' ' | b'\t' | b'\r' | b'\n' | b',' | b'}' | b']' | b'/' => break,
                    _ => i += 1,
                }
            }
            (i > start).then_some((start, i))
        }
    }
}

/// 键名解转义（`\uXXXX`/`\"` 等）——折叠走 serde（转义早解了），扫描这侧要同一把钥匙才比得上门。
fn jsonc_unescape(raw: &str) -> String {
    if !raw.contains('\\') {
        return raw.to_string();
    }
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('n') => out.push('\n'),
            Some('t') => out.push('\t'),
            Some('r') => out.push('\r'),
            Some('"') => out.push('"'),
            Some('\\') => out.push('\\'),
            Some('/') => out.push('/'),
            Some('b') => out.push('\u{8}'),
            Some('f') => out.push('\u{c}'),
            Some('u') => {
                let hex: String = chars.by_ref().take(4).collect();
                if let Ok(n) = u32::from_str_radix(&hex, 16) {
                    if let Some(ch) = char::from_u32(n) {
                        out.push(ch);
                    }
                }
            }
            _ => {}
        }
    }
    out
}

/// 在 obj_brace（指向 `{`）的对象里找成员 `key` 的**值跨度**（None＝没有这颗成员）。
fn jsonc_member_span(src: &str, obj_brace: usize, key: &str) -> Option<(usize, usize)> {
    let b = src.as_bytes();
    let mut i = obj_brace + 1;
    loop {
        i = jsonc_skip_ws(src, i);
        let Some(c) = b.get(i) else { return None };
        if *c == b'}' {
            return None;
        } // 走完＝没有
        if *c != b'"' {
            return None;
        } // 坏形状（serde 已拦，到这＝当没有）
        let kend = jsonc_string_end(src, i);
        let raw = &src[i + 1..kend.saturating_sub(1).max(i + 1)];
        i = jsonc_skip_ws(src, kend);
        if b.get(i) == Some(&b':') {
            i += 1;
        } else {
            return None;
        }
        i = jsonc_skip_ws(src, i);
        let vspan = jsonc_value_span(src, i)?;
        if jsonc_unescape(raw) == key {
            return Some(vspan);
        }
        i = jsonc_skip_ws(src, vspan.1);
        if b.get(i) == Some(&b',') {
            i += 1;
            continue;
        } // 下一颗成员
        return None; // `}` 或到头＝没有
    }
}

/// 剥 BOM 后的那颗下标（0＝没有 BOM）。
fn bom_len(src: &str) -> usize {
    src.strip_prefix('\u{feff}')
        .map_or(0, |rest| src.len() - rest.len())
}

/// 按折叠优先序在原文里找「这颗键当前值」的跨度（None＝四种形状都不在场）。
/// 折叠名册那 16 颗：① 顶层相对名 ② 顶层 `verilogViz.` 平名（真 VS Code 写的那种）
/// ③ `verilogViz` 容器内的相对平名 ④ `verilogViz`→域→叶（真嵌套）——与 `fold_vv_settings` 的取值硬序同一条：
/// 改要改**正在生效的那颗**，别处再插一颗会被它影着（写成了却没生效＝这颗 RPC 第一忌）。
/// 只写不折那颗（`language`）走**读者自己**的序：③ 容器内 → ② 顶层点分，⛔ 认顶层裸 `language`（那颗⛔ 我们的）。
fn setting_value_span(src: &str, key: &str) -> Option<(usize, usize)> {
    let b = src.as_bytes();
    let root = jsonc_skip_ws(src, bom_len(src));
    if b.get(root) != Some(&b'{') {
        return None;
    }
    let flat = format!("verilogViz.{key}");
    // 容器（③④ 都住在里面）——不在场也⛔ 早退：② 那一颗就住在顶层。
    let vv_obj = jsonc_member_span(src, root, "verilogViz")
        .map(|sp| jsonc_skip_ws(src, sp.0))
        .filter(|o| b.get(*o) == Some(&b'{'));
    match write_target(key) {
        // 工作台族（editor.*/files.*/window.*）＝顶层平名一颗形状（VS Code 自家形状）：
        // ⛔ 问 `verilogViz.` 前缀那几颗（影子形状对它们是污染——写了没人读），也⛔ 往容器里钻。
        Some(WriteTarget::Workbench(_)) => jsonc_member_span(src, root, key),
        // 只写不折那颗（`language`）走**读者自己**的序：③ 容器内 → ② 顶层点分，⛔ 认顶层裸 `language`（那颗⛔ 我们的）。
        Some(WriteTarget::Leaf(k)) => {
            if let Some(vv_obj) = vv_obj {
                if let Some(sp) = jsonc_member_span(src, vv_obj, k) {
                    return Some(sp);
                } // ③（读者先问这颗）
            }
            jsonc_member_span(src, root, &flat) // ②
        }
        // Folded 与**名册外**键同一条硬序（§2.3 权限对齐批：mcp.allowOutsideProject 不在写面名册，
        // 但「永久允许」也得改到**正在生效的那颗**——名册闸归 validate_setting 那道门，与找跨度无关；
        // 旧形 `write_target(key)?` 在这里早退 ⇒ 名册外键永远走插入支＝与在册那颗撞双键，谁后谁赢）。
        _ => {
            if let Some(sp) = jsonc_member_span(src, root, key) {
                return Some(sp);
            } // ①
            if let Some(sp) = jsonc_member_span(src, root, &flat) {
                return Some(sp);
            } // ②
            let vv_obj = vv_obj?;
            if let Some(sp) = jsonc_member_span(src, vv_obj, key) {
                return Some(sp);
            } // ③
            let (sect, field) = key.split_once('.')?; // ④
            let sect = jsonc_member_span(src, vv_obj, sect)?;
            let sect_obj = jsonc_skip_ws(src, sect.0);
            if b.get(sect_obj) != Some(&b'{') {
                return None;
            }
            jsonc_member_span(src, sect_obj, field)
        }
    }
}

/// 把 settings.json 原文改成「key = norm」那一颗的新形状——**保形**：注释/尾逗号/BOM/换行风格都⛔ 动，
/// 只动那颗值的跨度；四种形状都不在场才在顶层 `{` 后插一行平名形（②——折叠里排①之后，
/// 而插入前提恰是①不在场，所以它就是生效的那颗）。
pub(crate) fn splice_setting_text(src: &str, key: &str, norm: &Value) -> Result<String, String> {
    let literal = serde_json::to_string(norm)
        .map_err(|e| errf("HANDLER_ERROR", format!("updateConfig：值序列化失败: {e}")))?;
    if let Some((s0, e0)) = setting_value_span(src, key) {
        let mut out = String::with_capacity(src.len() + literal.len());
        out.push_str(&src[..s0]);
        out.push_str(&literal);
        out.push_str(&src[e0..]);
        return Ok(out);
    }
    let b = src.as_bytes();
    let root = jsonc_skip_ws(src, bom_len(src));
    if b.get(root) != Some(&b'{') {
        return Err(errf(
            "BAD_REQUEST",
            "updateConfig：那份档顶层不是对象——不会按猜的形状覆盖，先手看一眼",
        ));
    }
    let mut out = String::with_capacity(src.len() + literal.len() + key.len() + 24);
    out.push_str(&src[..root + 1]);
    // 插入形的键名随落点：工作台族＝顶层平名（VS Code 形状），其余＝`verilogViz.` 前缀平名。
    let flat_name = match write_target(key) {
        Some(WriteTarget::Workbench(_)) => key.to_string(),
        _ => format!("verilogViz.{key}"),
    };
    out.push_str(&format!("\n  \"{flat_name}\": {literal},"));
    out.push_str(&src[root + 1..]);
    Ok(out)
}

/// 写前回读自检：折出来的那颗必须等于刚写的（`blankMeansUnset` 的空串＝键摘除＝读到不在场）。
/// 扫描器若是找错了跨度/漏了影着的形状，这里当场红——⛔ 把用户的档写成读不回的形状。
fn verify_spliced(next: &str, key: &str, norm: &Value) -> Result<(), String> {
    let parsed = serde_json::from_str::<Value>(&strip_jsonc(next.trim_start_matches('\u{feff}')))
        .map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("updateConfig：改完的那份档解析不动（{e}）——没写"),
        )
    })?;
    let s = match write_target(key).expect("validate_setting 已查过名册") {
        WriteTarget::Folded(s) => s,
        // 工作台族：自检＝顶层平名读回（VS Code 就读这颗——⛔ 拿折叠表自检它，它不在折叠表里）。
        WriteTarget::Workbench(_) => {
            let got = parsed.as_object().and_then(|o| o.get(key));
            return if got == Some(norm) {
                Ok(())
            } else {
                Err(errf(
                    "HANDLER_ERROR",
                    format!("updateConfig：写进去的那颗读不回（{key} 现读 {got:?}）——没写"),
                ))
            };
        }
        // 只写不折那颗（`language`）：自检问**读者自己**那颗函数——写成 ② 而读走 ③（或反过来）在这格当场红。
        // ⛔ 拿折叠表自检它：折叠⛔ 认这颗 ⇒ 什么形状都"读得回"＝那颗自检恒真（R236 之前正是这个形状）。
        WriteTarget::Leaf(_) => {
            let want = norm.as_str().unwrap_or_default();
            return match raw_language(&parsed) {
                Some(got) if got == want => Ok(()),
                other => Err(errf(
                    "HANDLER_ERROR",
                    format!("updateConfig：写进去的那颗读不回（{key} 现读 {other:?}）——没写"),
                )),
            };
        }
    };
    let (cfg, _) = fold_vv_settings(&parsed);
    let got = cfg.get(s.sect).and_then(|o| o.get(s.field));
    let ok = match &s.kind {
        VVKind::Str {
            blank_unset: true, ..
        } if norm.as_str() == Some("") => got.is_none(),
        _ => got == Some(norm),
    };
    if !ok {
        return Err(errf(
            "HANDLER_ERROR",
            format!(
                "updateConfig：写进去的那颗读不回（有别的形状影着它）——没写（fold 现读 {got:?}）"
            ),
        ));
    }
    Ok(())
}

/// `verilogViz.*` 键的**未折叠**容忍读（四种在场形状与 `fold_vv_settings` 同一套口径）——
/// 服务名册外的键：`mcp.allowOutsideProject` 两壳都⛔ 进 VV 折叠表/写面名册（`shared/hostConfig.ts:52` 在册
/// 「扩展壳自家直读的 MCP 围栏键」）；桌面三档闸的读法与此颗的写回自检都走这里（⛔ 借折叠表读它）。
pub(crate) fn raw_vv_setting_of(
    table: &serde_json::Map<String, Value>,
    key: &str,
) -> Option<Value> {
    let sub = table.get("verilogViz").and_then(|v| v.as_object());
    let deep: Vec<&str> = key.split('.').collect();
    table
        .get(key)
        .filter(|v| !v.is_null()) // ① 裸点分（桌面容忍形）
        .or_else(|| {
            table
                .get(&format!("verilogViz.{key}"))
                .filter(|v| !v.is_null())
        }) // ② 平名带前缀（真 VS Code 写的那颗）
        .or_else(|| sub.and_then(|s| s.get(key)).filter(|v| !v.is_null())) // ③ 容器里点分平名
        .or_else(|| {
            // ④ 容器里真嵌套
            if deep.len() == 2 {
                sub.and_then(|s| s.get(deep[0]))
                    .and_then(|o| o.as_object())
                    .and_then(|o| o.get(deep[1]))
                    .filter(|v| !v.is_null())
            } else {
                None
            }
        })
        .cloned()
}

/// 从 `<工程根>/.vscode/settings.json` 现读一颗名册外键（JSONC 容忍＝`strip_jsonc` 同一颗主人；读不到/坏档＝None）。
pub(crate) fn raw_vv_setting(root: &Path, key: &str) -> Option<Value> {
    let text = fs::read_to_string(root.join(".vscode").join("settings.json")).ok()?;
    let parsed =
        serde_json::from_str::<Value>(&strip_jsonc(text.trim_start_matches('\u{feff}'))).ok()?;
    raw_vv_setting_of(parsed.as_object()?, key)
}

/// 「永久允许」的桌面落笔（§2.3 第二梯队·三档地基）：`verilogViz.mcp.allowOutsideProject = "auto"` 保形写进
/// `<工程根>/.vscode/settings.json`（与扩展壳「永久允许＝写 Workspace 设置升 auto」同一件事）。
/// ⛔ 走 `updateConfig` 的名册闸（这颗键不在写面名册＝名册会拒）；保形核（`splice_setting_text`）照用，
/// 回读自检走这颗键自己的读者（`raw_vv_setting_of`——折叠表⛔ 认它，拿它自检＝恒真白检）。
pub(crate) fn escalate_outside_perm_to_auto(root: &Path) -> Result<(), String> {
    const KEY: &str = "mcp.allowOutsideProject";
    let _cfg_guard = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()); // CF-H1/卷八十：配置族 RMWA 临界区（读→保形改→自检→落盘整段排队；与 TABLE 锁域零互调，见声明注释）
    let file = root.join(".vscode").join("settings.json");
    let norm = Value::String("auto".to_string());
    let next = match fs::read_to_string(&file) {
        Err(_) => "{\n  \"verilogViz.mcp.allowOutsideProject\": \"auto\"\n}\n".to_string(), // 缺档＝建最小档
        Ok(text) => {
            // 读不成＝拒写 ⛔ 覆盖（注释与别的键一起没＝#141 那族的配置版，与 update_settings_file 同判据）
            if serde_json::from_str::<Value>(&strip_jsonc(text.trim_start_matches('\u{feff}')))
                .is_err()
            {
                return Err(errf(
                    "BAD_REQUEST",
                    "永久允许没写成：.vscode/settings.json 读不成——先修好再改（不会直接覆盖）",
                ));
            }
            splice_setting_text(&text, KEY, &norm)?
        }
    };
    let parsed = serde_json::from_str::<Value>(&strip_jsonc(next.trim_start_matches('\u{feff}')))
        .map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("永久允许：改完的那份档解析不动（{e}）——没写"),
        )
    })?;
    if raw_vv_setting_of(
        parsed
            .as_object()
            .ok_or_else(|| errf("HANDLER_ERROR", "永久允许：改完顶层不是对象"))?,
        KEY,
    )
    .and_then(|v| v.as_str().map(|s| s.to_string()))
        != Some("auto".to_string())
    {
        return Err(errf(
            "HANDLER_ERROR",
            "永久允许：写进去的那颗读不回（有别的形状影着它）——没写",
        ));
    }
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)
            .map_err(|e| errf("HANDLER_ERROR", format!("永久允许：建 .vscode/ 失败: {e}")))?;
    }
    crate::snapshots::atomic_write(&file, next.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("永久允许：写盘失败: {e}")))?;
    Ok(())
}

/// 文件级那一半（可单测）：读 → 坏档拒写 → 保形改 → 回读自检 → 落盘。缺档＝建最小档
/// （`sourceKind` 从 defaults 变 project-file，出处那句跟着真）。
fn update_settings_file(root: &Path, key: &str, norm: &Value) -> Result<(), String> {
    let file = root.join(".vscode").join("settings.json");
    let _cfg_guard = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()); // CF-H1/卷八十：配置族 RMWA 临界区（读→保形改→自检→落盘整段排队；与 TABLE 锁域零互调，见声明注释）
                                                           // 缺档＝建最小档；键名随落点（工作台族＝顶层平名，⛔ 一律套 verilogViz. 前缀）。
    let flat_name = match write_target(key) {
        Some(WriteTarget::Workbench(_)) => key.to_string(),
        _ => format!("verilogViz.{key}"),
    };
    let next: String = match fs::read_to_string(&file) {
        Err(_) => format!(
            "{{\n  \"{flat_name}\": {}\n}}\n",
            serde_json::to_string(norm).unwrap_or_default()
        ),
        Ok(text) => {
            // 读不成（解析不动）＝拒写⛔ 覆盖：把坏档抹了＝用户的注释与别的设置一起没（#141 那族的配置版）。
            if serde_json::from_str::<Value>(&strip_jsonc(text.trim_start_matches('\u{feff}')))
                .is_err()
            {
                return Err(errf(
                    "BAD_REQUEST",
                    "updateConfig：那份档读不成——先修好再改（不会直接覆盖）",
                ));
            }
            splice_setting_text(&text, key, norm)?
        }
    };
    verify_spliced(&next, key, norm)?;
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("updateConfig：建 .vscode/ 失败: {e}"),
            )
        })?;
    }
    crate::snapshots::atomic_write(&file, next.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("updateConfig：写盘失败: {e}")))?;
    Ok(())
}

/// R203/#155 打错了——是 #155。桌面臂本体：验证 → 文件级改 → 推送 → 回新鲜读数。
/// 写靶＝`<工程根>/.vscode/settings.json`（与扩展壳 Workspace 靶同一份店）。
/// ⛔ 走 `write_text_at`：那颗是**整份覆写**（R386 起扩展名已任意，但设置档要的是 JSONC 保形
/// 就地改一段＝重写整份会把用户注释与别的键抹掉），两颗主人各管各的形状。
/// R320／#193：AppHandle 壳溶解——推送那半交 `push("configChanged")`（生产接线＝`push_desktop_op`），
/// 成功支（真写盘＋回新鲜 getConfig）进 cargo 成对尺。
/// R505／#193·A6：提 `pub(crate)`——`mcpserver` 的 `host.setConfig`（agent 侧设置写，审批后直调）
/// 与 `updateConfig` 同一颗本体、同一套拒单（key 空 BAD_ARGS／名册外 NOT_FOUND／
/// 类型不合 VALUE_REJECTED），⛔ 另起一份验法（分叉＝两壳同判那句话变空话）。
pub(crate) fn update_config_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let key = args.get("key").and_then(|v| v.as_str()).unwrap_or("");
    if key.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "updateConfig 的 key 不能是空串（必填空串也算在场，形状在这里验）",
        ));
    }
    let value = args
        .get("value")
        .cloned()
        .ok_or_else(|| errf("BAD_ARGS", "updateConfig 缺 value"))?;
    let norm = validate_setting(key, &value)?;
    update_settings_file(root, key, &norm)?;
    // 活画布重拉（与扩展壳 broadcastConfigChanged 同一颗 op——两壳同形，画布零分叉）。
    push("configChanged");
    Ok(get_config(root))
}

/// **agent 面**（`mcpserver` 的 `host.saveExportFile` 直调）＝没人在显示器前面：⛔ 弹框（R170 反尺），
/// 消毒 → 工程根 → `(n)` 让位 → 交回落点。**人面**（webview）的原生另存框在 [`save_export_ui_at`]。
/// R299／#192：两面回同一颗对象（`savedAs`／`cancelled`／`snapshot`）；这一面 `cancelled` 恒 false、
/// `snapshot` 恒 null（让位＝必新建，⛔ 盖谁）——两颗都是真话，⛔ 为形状齐编值（R293 那条判据读这一格）。
pub(crate) fn save_export(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    save_export_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
    )
}

/// R320 族：成功支本体（真写盘＋回落点名）——AppHandle 壳溶解（差分台桌面翼的宿主要无头跑），
/// 推送交 `push("siblings")`（与 copy_to_sandbox_at／import_legacy_at 同一溶解形状）。
pub(crate) fn save_export_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let (default_name, bytes) = export_args(&args)?;
    let safe = sanitize_rel(&default_name, "export.bin");
    // R515（zcode-found 17 号档 M1·免卡写面）：这颗此前是全免卡链上唯一没戴帽的写通道——
    // `.git/hooks/pre-commit` 种仓载荷、`.vv` 伪账、巨型载荷三路全裸（下方 TEXT_WRITE_CAP 头上
    // 登记册那行「残余无帽写通道」登记的本体）。两牙与写族同源：完整性目录拒（with_tail=false＝
    // 文件面，create_file_at 同参）＋2MB 帽（TEXT_WRITE_CAP 单源，⛔ 第二套数）；junction 闸
    // 由下方 R458 那行继续把守。人面（save_export_ui_at）照旧无这两牙（另存框是人自己选的落点）。
    refuse_excluded_dirs(&safe, "saveExportFile", "写", false)?;
    if bytes.len() as u64 > TEXT_WRITE_CAP {
        return Err(errf("TOO_LARGE", format!(
            "saveExportFile 没写：载荷 {} 字节超帽 {}（fs 写族同一颗 TEXT_WRITE_CAP；免卡通道不收巨型载荷）",
            bytes.len(), TEXT_WRITE_CAP)));
    }
    let final_name = unique_name(root, &safe);
    let path = root.join(&final_name);
    // R458 / zcode-found 02-N3：快照族是第二写原语（write_with_snapshot 直写），
    // 词法层只有 sanitize_rel；父链有 junction 时字面路径全在根内也会写到工程外。
    // 与 write_text_at 等六处同款闸，落笔前点名。
    refuse_link_escape(root, &path, "saveExportFile", "写", true)?;
    let snap = crate::snapshots::write_with_snapshot(root, &path, bytes.as_slice())
        .map_err(|e| errf("HANDLER_ERROR", format!("写入失败: {e}")))?;
    if final_name.to_lowercase().ends_with(".djs") {
        push("siblings"); // 另存成一份部件＝别的画布的部件清单该看见它（R160 那条活路）
    }
    Ok(json!({ "savedAs": final_name, "cancelled": false, "snapshot": snap }))
}

/// §4#2 下半颗（R211）：**人面**的原生另存框——`tauri-plugin-dialog` 的 `blocking_save_file`
/// （与 #142 挑工程目录同一颗插件，⛔ 新依赖）。取消＝回 `cancelled:true`＋`savedAs:null`（正常下落，
/// 前端显示"导出已取消"，⛔ 报错——与扩展壳 `dispatch.ts` 交互臂同一把尺；R299／#192 起这颗⛔ 再用
/// 一根 `false` 兼说两件事）；选中＝写盘后交回**落点**（工程根以内＝根相对名，
/// 以外＝绝对路径＝`export_display_name` 一颗主人，与扩展壳 `rootRel` 同口径）。
/// `snapshot`＝这次盖掉的旧文被写前快照网留在第几版（没盖过谁＝新建或工程根外直写 ⇒ null），
/// 画布从此那句"已导出"里能带上它——覆盖这件事⛔ 只留在宿主账上。
/// ⚠ `blocking_save_file` ⛔ 主线程 ⇒ `vvh_request` 必须是 `#[tauri::command(async)]`。
/// ⚠ agent 面（mcpserver 直调 `save_export`）⛔ 走这里：R170 那颗教训反过来也成立——
/// 没人在显示器前面，弹的是模态、超时的是 agent（扩展壳按 `caller.interactive` 分的同一道线）。
/// R324／#193①：另存框/落点两半交效应缝（`fx.pick_export`/`fx.record_landing`），成功支无头可测。
pub(crate) fn save_export_ui_at(
    root: &Path,
    args: Value,
    fx: &SpawnFx,
    push: &dyn Fn(&str),
) -> Result<Value, String> {
    let (default_name, bytes) = export_args(&args)?;
    let safe = sanitize_rel(&default_name, "export.bin");
    let Some(path) = (fx.pick_export)(&safe).map_err(|e| errf("HANDLER_ERROR", e))? else {
        return Ok(json!({ "savedAs": Value::Null, "cancelled": true, "snapshot": Value::Null }));
    };
    let snap = crate::snapshots::write_with_snapshot(root, &path, bytes.as_slice())
        .map_err(|e| errf("HANDLER_ERROR", format!("写入失败: {e}")))?;
    // R212·§4#2 收尾（一键开目录）：人面导出落点由本宿主自己记（写盘成功那一刻；只有这张人面写，
    // agent 面 `save_export` ⛔ 写——两壳同尺）。`reveal_last_export_at` 只认这一颗，桥上⛔ 收路径。
    (fx.record_landing)(&path);
    if path.extension().map(|e| e == "djs").unwrap_or(false) {
        push("siblings"); // 另存成一份部件＝别的画布的部件清单该看见它（与 agent 面同一颗推）
    }
    Ok(json!({ "savedAs": export_display_name(root, &path), "cancelled": false, "snapshot": snap }))
}

/// R212·§4#2 收尾（一键开目录）：把最近一次**人面**导出的落点在系统文件管理器里亮出来。
/// 闸＝无实参（桥上⛔ 收路径，那道「只许开工程根以内」收成更强的一颗——根本没有路径可收）：
/// 落点只在 `fx.last_export` 手里（`fx.record_landing` 写它、本函数读它）。
/// 会话里还没导出过＝NOT_FOUND 真话；起 explorer 失败＝HANDLER_ERROR。
/// ⛔ `.wait()`：explorer 的退出码不可信（成功也常回 1）——只看 spawn 成不成。
/// R324／#193①：explorer 那半交 `fx.open_path`，成功支无头可测。
pub(crate) fn reveal_last_export_at(fx: &SpawnFx) -> Result<Value, String> {
    let landing = (fx.last_export)().ok_or_else(|| {
        errf(
            "NOT_FOUND",
            "这个会话里还没有导出过（这颗只长在导出成功的那条告示条上）",
        )
    })?;
    let sel = explorer_select_arg(&landing);
    (fx.open_path)(&sel).map_err(|e| errf("HANDLER_ERROR", format!("起 explorer 失败: {e}")))?;
    Ok(json!({ "ok": true }))
}

/// `explorer /select,"<path>"` 的实参（⚠ `/select` 吃反斜杠——正斜杠会被当成开关符）：
/// 统一折成反斜杠。⚠ R420 真机教训：路径要**自裹引号**——生产缝那颗 `Command::arg` 对带空格的
/// 实参会连 `/select,` 一起整体加引号，explorer 解析不出开关＝静默开一扇 Documents 回退窗
/// （无头记录器量不出这一族，真机点验抓到的）；引号自带后生产缝对这形走 `raw_arg` 原样递。
/// 落点在写盘那一刻记下 ⇒ 这里⛔ 走 canonicalize（`\\?\` 前缀 explorer 反而不认）。
fn explorer_select_arg(path: &Path) -> String {
    format!("/select,\"{}\"", path.to_string_lossy().replace('/', "\\"))
}

/// R413／MAP#10 后半颗（工程目录那一颗）：在系统文件管理器里**打开当前工程根**。
/// 这颗是扩展壳 `verilogVisualizer.revealProjectDir` 命令（⛔ 在契约＝命令面）的桌面孪生，
/// 与 `revealLastExport` 同一族更强的闸：**桥上⛔ 收路径**——根本没有路径可收，root 由宿主自己拿。
/// 与树里那颗（`reveal_path_at`＝`fs.revealInOS` 的孪生）是两件事：那颗把一颗东西**选出来**（`/select,`），
/// 这颗打开那层目录本身（裸路径＝explorer 的"进这一层"形，与 jumpToSource 同一条腿）。
/// 工程根不在盘上＝NOT_FOUND 真话（扩展壳那边顺手 createDirectory，桌面⛔ 替用户建一棵他没见过目录）。
pub(crate) fn reveal_project_dir_at(root: &Path, fx: &SpawnFx) -> Result<Value, String> {
    if !root.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!(
                "revealProjectDir 没做：工程根不在盘上（{}）",
                root.to_string_lossy()
            ),
        ));
    }
    (fx.open_path)(&root.to_string_lossy().replace('/', "\\")).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("revealProjectDir 起文件管理器失败: {e}"),
        )
    })?;
    Ok(json!({ "ok": true, "path": root.to_string_lossy() }))
}

/// R412／MAP#10（桌面 reveal 门）：把工程里**这一颗**在系统文件管理器里亮出来。
/// 机制⛔ 新写：`explorer_select_arg`＋`fx.open_path` 两颗早已为 `reveal_last_export_at`（R212）在服务，
/// 本臂只把"路径从哪来"这一维从「宿主自己记的落点」换成「调用方交根相对名」——
/// MAP #10 旧句「这条路要新写 vvh 命令＝动契约／要引 opener 插件」就是这么被现读否掉的。
/// 路径判据走 `api_rel` 而⛔ `sanitize_rel`：这颗是**调用方指名要亮哪一颗**（R192／#112① 那条分工——
/// 丢段＝拿一颗他没点过的东西去操作还回 `ok:true`）。`trim().is_empty()` 那一格另有理由：
/// Windows 把路末尾空格当规范化丢掉，`root.join("   ")` 折回**工程根本身**（cargo 当场抓到过一次，
/// 见下面那颗测试的 dead_open panic），⛔ 一句空名字把整棵工程目录亮出去。
/// ⛔ `.wait()`：explorer 退出码不可信（成功也常回 1）——只看 spawn 成不成（R212 同款）。
pub(crate) fn reveal_path_at(root: &Path, args: &Value, fx: &SpawnFx) -> Result<Value, String> {
    let raw = arg_str(args, "path", "revealPath")?;
    let rel = api_rel(raw)?;
    if rel.trim().is_empty() {
        return Err(errf("BAD_ARGS", format!(
            "revealPath 没做：「{raw}」整串是空白——要的是工程根以内的相对名（例：examples/example_and.v）")));
    }
    let target = root.join(&rel);
    if !target.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("revealPath 没做：{rel} 在工程里查无（可能被改名或删掉了）"),
        ));
    }
    // R515（zcode-found 17 号档 M5·出口面）：`exists` 跟链接——工程内 junction 指根外时
    // 「亮这颗」＝explorer 零卡亮工程外目录。读面支 alias_gate=false，R21 读面同判。
    refuse_link_escape(root, &target, "revealPath", "亮", false)?;
    (fx.open_path)(&explorer_select_arg(&target))
        .map_err(|e| errf("HANDLER_ERROR", format!("revealPath 起文件管理器失败: {e}")))?;
    // 回包说得出亮的是哪一颗（R166 写面口径：落点由宿主交回，前端⛔ 自算）。
    Ok(json!({ "ok": true, "path": rel }))
}

/// R496（升面批）：起 explorer 的生产实体——从 `vvh_request` 那颗 fx 闭包**原样抽出**
/// （`fs.revealInOS` 上 MCP 面后有两处吃它：生产 fx 与 `reveal_in_os_mcp`）。
/// explorer 的退出码不可信（成功也常回 1）⇒ 只看 spawn 成不成，⛔ .wait()（R212/R215 同款）。
/// 闭包契约：Err 交裸串（`_at` 臂加"起 explorer 失败"上下文并 errf 包装）⇒ match 而非 `.map_err`。
/// ⚠ R420 真机教训：`/select,"…"` 形（explorer_select_arg 产，引号自带）⛔ 再走 `.arg()`——
/// 带空格时 Rust 会把整颗实参连 `/select,` 一起加引号，explorer 解析不出开关＝静默开一扇
/// Documents 回退窗。这形走 raw_arg 原样递；裸路径形照旧 `.arg()`（引号由 Rust 加正合适）。
pub(crate) fn open_path_in_explorer(arg: &str) -> Result<(), String> {
    let mut c = std::process::Command::new("explorer");
    if arg.starts_with("/select,") {
        use std::os::windows::process::CommandExt;
        c.raw_arg(arg);
    } else {
        c.arg(arg);
    }
    match c.spawn() {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("{e}")),
    }
}

/// R496（升面批）：`fs.revealInOS` 上 MCP 面的桌面实体——`reveal_path_at` 的实参包装。
/// 调用方（mcpserver 的 `fs_reveal_in_os_tool`）已把 `uri` 折成根相对名（arg_uri_rel——扩展壳
/// argUri 的桌面镜像），这里装进 `reveal_path_at` 吃的 `path` 键再走**同一颗** reveal 臂
/// （空白拒／在场 NOT_FOUND／`explorer /select,`／⛔ wait 全归它，⛔ 第二份判据），
/// 回包按契约 returns 剥掉 path 回显只交 `{ok:true}`（扩展壳 handler 同形）。
/// SpawnFx 另五颗缝在这里恒不可达（reveal 臂只摸 open_path）＝panic 针——哪天 reveal 长出
/// 第二颗宿主效应，这颗先炸在第一位调用者手里，⛔ 静默咽下。
pub(crate) fn reveal_in_os_mcp(root: &Path, rel: &str) -> Result<Value, String> {
    let fx = SpawnFx {
        pick_export: &|_: &str| panic!("fs.revealInOS 绝不摸到另存框"),
        record_landing: &|_: &Path| panic!("fs.revealInOS 绝不摸到落点记录"),
        last_export: &|| panic!("fs.revealInOS 绝不摸到落点读取"),
        open_path: &open_path_in_explorer,
        run_agent: &|_: &Path, _: Value| panic!("fs.revealInOS 绝不摸到 agent"),
        open_doc: &|_: &str| panic!("fs.revealInOS 绝不摸到开档"),
    };
    reveal_path_at(root, &json!({ "path": rel }), &fx).map(|_| json!({ "ok": true }))
}

/// R415／W4 前半→R416 扩全（桌面编辑器给四颗配置档画红线的那条腿）：把**编辑器里那份正文**
/// 交回真判据折一遍。判据⛔ 在这里重写一份——api／grants 两臂交 `gates::fold_api_overlay`／
/// `gates::fold_api_grants`（运行期读盘用的同一对纯函数）；层表／声明档两臂的判据也是**读侧那几颗
/// 主人**的形状（`bindings_chain` 的整层静默跳过、`doc_role_of` 的整段当没有与 part/circuit 词表、
/// `load_meta_table` 的拒单句），编辑器只是提前一步把同一句话说给人看。为什么⛔ 让静态 schema 当判据：
/// `tests/unit/contractSchemas.test.ts` 文件头记着 R175 那颗事故——"编辑器里那句红线就是产品对用户
/// 说的话"，而那份红线当时（和现在）与运行期各说各话（本机⛔ ajv＝那四颗 schema 从没被验证器真跑过）。
/// 一张牌交四颗档（⛔ 四张形状）：`{kind, notes: [{message, error}]}`——**每句告警带自己的严重度**
/// （R416 由 R415 的 `{notes[], ineffective}` 演进：层表可以同帧有一段坏形（红）与几个角色词打错（黄），
/// 顶层一颗布尔盖不住两句不同颜色的话；原 `ineffective` 位＝api／grants 两臂"整份⛔ 生效"，折进每句的 `error`）。
/// 这颗⛔ 写盘、⛔ 动任何生效账——纯读数腿（api／grants 两臂读 defaults＋工程根只为拿在册 id 词表；
/// 层表／声明档两臂连盘都不读：那两颗判据只吃**正文**）；deskLocal＝⛔ 进契约，与 `sys.selfCheck`
/// 同一族，只是提前到保存之前。
pub(crate) fn check_config_text_at(root: &Path, args: &Value) -> Result<Value, String> {
    let rel = api_rel(arg_str(args, "path", "checkConfigText")?)?;
    let text = arg_str(args, "text", "checkConfigText")?;
    // R644：入口剥一次 BOM（本仓 2005/5315/5649/5927 同形）——四臂的 from_str／fold 判据
    // 与运行期读盘（fold_api_overlay 已剥＋apiGrants 正例）同尺；编辑器红线⛔ 对带 BOM 的
    // 合法档报「坏 JSON」而运行期其实已折入＝同一份档两张嘴。
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    // 域界交回唯一主人 `config_doc_kind`（R415 自我纠正：首版在这两处各写一遍"末段匹配"，
    // 于是 `sub/.vv/api.json` 也算配置档——可运行期只 join 工程根那一份，对它折一次＝报的是
    // 另一颗档的话，红线本身是假告警）。
    // 每句告警的形状由这颗钉一（⛔ 四臂各拼各的）：{message, error}。
    let note = |message: String, error: bool| json!({ "message": message, "error": error });
    match config_doc_kind(&rel) {
        Some("api") => {
            let fold = crate::gates::fold_api_overlay(Some(text));
            // 坏 json 那一格由这颗腿自己判一次语法（⛔ 拿 `rejects` 的措辞去猜"是不是解析砸了"）。
            let ineffective = serde_json::from_str::<Value>(text).is_err();
            let notes: Vec<Value> = fold.rejects.iter().map(|s| note(s.clone(), ineffective)).collect();
            Ok(json!({ "kind": "api", "notes": notes }))
        }
        Some("grants") => {
            // 白名单里的名字要对着**生效契约**那组 id 查（R181：一次打字错误把整道闸废掉＝fail-open）。
            let contract = crate::gates::effective(root).contract;
            let g = crate::gates::fold_api_grants(&crate::gates::tool_ids_of(&contract), Some(text));
            let dead = g.present && !g.active;
            let notes: Vec<Value> = g.notes.iter().map(|s| note(s.clone(), dead)).collect();
            Ok(json!({ "kind": "grants", "notes": notes }))
        }
        Some("meta") => {
            // 层表那两颗读侧主人的形状（⛔ 在这里发明第二份判据）：
            //  · `bindings_chain`：整表读不出＝**整层静默跳过**（改了不生效）；`bindings` 段在
            //    而形状坏＝**整段静默跳过**（`and_then(as_object)` 那一支）。
            //  · `doc_role_of`：`roles` 段在而形状坏＝**整段当没有**（这层角色条目全死）；值只认
            //    "part"／"circuit" 两词（`Some("circuit")` 那一支），其余——含大小写打错的 "Circuit"——
            //    静默降成 part（改了照样不生效，只是比整段跳过便宜一档）。
            //  写侧 `load_meta_table`（改名/删除的随迁）：表在而读不出／`bindings` 形状坏＝整颗拒单
            //  （「先修好那张表」）——坏形不止"不生效"，还把改名/删除一并卡死，这两句要进红线。
            //  段名进句子用「」裹上：落点那侧只认「x」／["x"]／带点 id 三种包裹形，裸词认不出
            //  ＝段坏那句挂不上它自己的行（configMarks ③正主场景钉的就是这一格）。
            let mut notes: Vec<Value> = Vec::new();
            match serde_json::from_str::<Value>(text) {
                Err(_) => notes.push(note(
                    "这张层表读不出（坏 JSON）：读侧（绑定折叠／角色解析）整层当没有——改了不会生效；改名/删除会整颗拒单「先修好那张表」".to_string(),
                    true,
                )),
                Ok(obj) => {
                    if let Some(b) = obj.get("bindings") {
                        if !b.is_object() {
                            notes.push(note(
                                "「bindings」段要一张 {\"宿主::实例\": \"部件\"} 的对象表：这形状读侧整段当没有（改了不生效），改名/删除会整颗拒单「先修好那张表」".to_string(),
                                true,
                            ));
                        }
                    }
                    match obj.get("roles") {
                        Some(r) => match r.as_object() {
                            None => notes.push(note(
                                "「roles」段要一张 {\"本层相对名\": \"part\"|\"circuit\"} 的对象表：这形状读侧整段当没有——这层的角色条目一句都不生效".to_string(),
                                true,
                            )),
                            Some(m) => {
                                for (k, v) in m {
                                    let word = v.as_str();
                                    if word != Some("part") && word != Some("circuit") {
                                        let shown = word.map(|s| s.to_string()).unwrap_or_else(|| v.to_string());
                                        notes.push(note(
                                            format!("roles 里「{k}」的值「{shown}」不在 part/circuit 词表里：运行期按缺省 part 落（doc_role_of 只认这两个词，大小写也算错）"),
                                            false,
                                        ));
                                    }
                                }
                            }
                        },
                        None => {}
                    }
                }
            }
            Ok(json!({ "kind": "meta", "notes": notes }))
        }
        Some("project") => {
            // 声明档（#148 裁决＝两壳运行期零读者，接线随首个真消费者 compileProfiles/阶段二）。
            // 红线只画**坏 JSON** 这一颗客观事实（扩展壳那侧用户可编辑它，首个消费者上线那天这份
            // 坏档会当场撞上去）；⛔ 替未接线的消费者说话（resolution 顶层那类形状判据＝接线那天的活，
            // 在这里长出来＝对一颗没人读的档报"你有错"）。
            let mut notes: Vec<Value> = Vec::new();
            if serde_json::from_str::<Value>(text).is_err() {
                notes.push(note(
                    "声明档读不出（坏 JSON）：眼下运行期零读者（#148——接线随首个真消费者），坏着它，消费者上线第一天就会撞上".to_string(),
                    true,
                ));
            }
            Ok(json!({ "kind": "project", "notes": notes }))
        }
        _ => Err(errf("BAD_ARGS", format!(
            "checkConfigText 没做：{rel} 不是那几颗配置档（工程根的 .vv/api.json・.vv/api.grants.json・.vv/project.json，或任意目录那颗层表 .verilogviz.json；子层里同名那颗它不看）"))),
    }
}

/// R215/#105/§4#3：桌面 `jumpToSource` 从哑巴臂（回 `Ok(Null)` 而什么都没做＝「报成功
/// 而什么都没做」，本仓最坏形状）长出真牙——用系统默认程序打开那份源文件（画布双击器件
/// → 源码的反向通道，与扩展壳 `dispatch.ts` 那臂同颗）。行号那半桌面跳不动（系统默认
/// 程序 ⛔ 吃行号实参）＝账上真话；回包与扩展壳同形（`null`）。缺 `file`（契约
/// required）＝BAD_ARGS；工程里找不到＝NOT_FOUND；起 explorer 失败＝HANDLER_ERROR。
/// ⛔ `.wait()`：与 R212 同款——explorer 退出码不可信（成功也常回 1），只看 spawn 成不成。
/// R324／#193①：explorer 那半交 `fx.open_path`（成对尺里＝记录器），成功支无头可测。
pub(crate) fn jump_to_source_at(root: &Path, args: Value, fx: &SpawnFx) -> Result<Value, String> {
    let raw = args
        .get("file")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| errf("BAD_ARGS", "jumpToSource 缺 file 实参（契约 required）"))?;
    // R433（路径分域那颗，与 39b37bd／R414 同族）：本臂此前把调用方给的 `file` **原样** `root.join`——
    // Windows 上带盘符或绝对路径那颗会把 base 整颗顶掉，`..` 也照穿，于是"跳到源码"＝
    // "用系统默认程序打开工程外任何一颗文件"（同族的 readSource／openDoc／revealPath／删改拷六臂都走
    // `api_rel`，只有这一颗漏了＝路径规则的第二真源）。判据交回现成那颗，⛔ 在这里另写一套折法。
    let rel = api_rel(raw)?;
    let path = root.join(&rel);
    if !path.is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("jumpToSource：{rel} 在工程里找不到"),
        ));
    }
    // R515（zcode-found 17 号档 M5·出口面）：`is_file` 跟链接——工程内 junction 指根外可执行档时
    // 「跳到源码」＝系统默认程序零卡打开工程外那颗。读面支 alias_gate=false，R21 读面同判。
    refuse_link_escape(root, &path, "jumpToSource", "跳", false)?;
    // explorer 的实参里正斜杠会被当开关符（R212 踩过）——统一折反斜杠；⛔ /select，这颗是打开文件本身。
    (fx.open_path)(&path.to_string_lossy().replace('/', "\\"))
        .map_err(|e| errf("HANDLER_ERROR", format!("起 explorer 失败: {e}")))?;
    Ok(Value::Null)
}

/// R504（#193 A4 导航批）：`host.jumpToSource` 上 MCP 面的桌面实体——`reveal_in_os_mcp` 同款：
/// SpawnFx 恒 panic 针（本臂只该摸 open_path，其余五颗缝⛔ 可达，谁先炸在第一位调用者手里），
/// open_path 接**真** `open_path_in_explorer`（成功支真起 explorer＝台架打不得，两翼差分走拒单案）。
/// 校验（缺 file／越界／不在盘上）全在 `jump_to_source_at` 里＝与 rpc 线同一颗判据，⛔ 第二份。
pub(crate) fn jump_to_source_mcp(root: &Path, args: Value) -> Result<Value, String> {
    let fx = SpawnFx {
        pick_export: &|_: &str| panic!("host.jumpToSource(mcp) 绝不摸到另存框"),
        record_landing: &|_: &Path| panic!("host.jumpToSource(mcp) 绝不摸到落点记录"),
        last_export: &|| panic!("host.jumpToSource(mcp) 绝不摸到落点读取"),
        open_path: &open_path_in_explorer,
        run_agent: &|_: &Path, _: Value| panic!("host.jumpToSource(mcp) 绝不摸到 agent"),
        open_doc: &|_: &str| panic!("host.jumpToSource(mcp) 绝不摸到开档"),
    };
    jump_to_source_at(root, args, &fx)
}

/// 保存框的过滤器＝扩展壳 `dispatch.ts::filtersFor` 的镜像（同一张词表）：按后缀配一颗；
/// 没后缀＝不加过滤器（对话框让用户自由命名）。
fn dialog_filter(name: &str) -> Option<(String, String)> {
    let (_, raw) = name.rsplit_once('.')?;
    let ext = raw.to_lowercase();
    if ext.is_empty() {
        return None;
    }
    let label = match ext.as_str() {
        "svg" => "SVG 图片".to_string(),
        "json" => "JSON".to_string(),
        "v" => "Verilog".to_string(),
        "djs" => "Verilog 电路文档".to_string(),
        other => other.to_uppercase(),
    };
    Some((label, ext))
}

/// 另存落点的**显示名**（扩展壳 `verilogDomain.rootRel` 的桌面镜像）：工程根以内＝根相对名
/// （'/' 分隔），以外＝绝对路径——⛔ 把 `..` 折进相对名（与 customEditors「根外按绝对路径认」同口径）。
fn export_display_name(root: &Path, target: &Path) -> String {
    let fwd = |p: &Path| p.to_string_lossy().replace('\\', "/");
    match target.strip_prefix(root) {
        Ok(rel) if !rel.as_os_str().is_empty() => fwd(&rel),
        _ => fwd(target),
    }
}

/// R320／#193：成功支本体（真写盘＋回落点名清单）——AppHandle 壳溶解，推送交 `push("siblings")`。
/// 2026-11-07 差分台真差修：写出的 `.djs` 落点父目录 `ensure_dir_meta`（**「目录有部件就有表」**——
/// 与 fs.import 同族先例一致；旧形只写档不落表，扩展壳 ensureDirsMeta 照落＝两壳两张盘）。
pub(crate) fn copy_to_sandbox_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let mut written = Vec::new();
    // R291：写那一圈是一颗一颗走的——第 N 颗撞上盘满／只读／被占用时，前 N-1 颗**已经**在用户的
    // 工程里，而旧那句只说「写入沙盒失败」＝用户读成"这一发没成"，再按一次 `unique_name` 会多出
    // `(2)` 重名副本。那句事实由 `partial_write` 说，且放在**句首**（屏幕上截到 80 颗字，放句尾会被切掉）。
    let specs = sandbox_files(&args)?;
    let requested = specs.len();
    for (raw_name, content) in specs {
        let mut safe = sanitize_rel(&raw_name, "circuit");
        if !safe.to_lowercase().ends_with(".djs") {
            safe.push_str(".djs");
        }
        let final_name = unique_name(&root, &safe);
        let bind_file = safe.rsplit('/').next().unwrap_or(&safe);
        // UI-90：绑定键用**改名前**的裸部件名（celltype），值用撞名后的实际落盘路径。
        let bind_base = if bind_file.to_lowercase().ends_with(".djs") {
            &bind_file[..bind_file.len() - 4]
        } else {
            bind_file
        };
        let path = root.join(&final_name);
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        // R458 / zcode-found 02-N3：快照族是第二写原语（write_with_snapshot 直写），
        // 词法层只有 sanitize_rel；父链有 junction 时字面路径全在根内也会写到工程外。
        // 与 write_text_at 等六处同款闸，落笔前点名。
        refuse_link_escape(root, &path, "copyToSandbox", "写", true)?;
        crate::snapshots::write_with_snapshot(&root, &path, content.as_bytes()).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                crate::partial_write::with_sentence(
                    format!("写入沙盒失败: {e}"),
                    requested,
                    &written,
                ),
            )
        })?;
        written.push(final_name.clone());
        // M5「复制即显式绑定」的桌面镜像：子部件（非本批第一颗）把「裸 celltype → 实际落盘名」
        // 写进目标目录表。只改文件名不写表＝主电路仍按旧同名档解析（UI-90）。
        if written.len() > 1 {
            let _ = set_binding_in_dir(root, &dir_rel_of(&final_name), bind_base, &final_name)
                .map_err(|e| {
                    errf(
                        crate::partial_write::code_of(&e),
                        crate::partial_write::with_sentence(
                            crate::partial_write::body_of(&e).to_string(),
                            requested,
                            &written,
                        ),
                    )
                })?;
        }
    }
    // 目录有部件就有表（缺席才建，⛔ 碰已有——与 fs.import 的 meta_dirs 同一颗判据、同一下落顺序）
    let mut meta_dirs: Vec<String> = written
        .iter()
        .filter(|n| n.to_lowercase().ends_with(".djs"))
        .map(|n| dir_rel_of(n))
        .collect();
    meta_dirs.sort();
    meta_dirs.dedup();
    for d in meta_dirs {
        ensure_dir_meta(root, &d)?;
    }
    push("siblings"); // 编译产出的新部件落盘 ⇒ 活画布的部件清单当场跟上了
    Ok(json!(written))
}

/// mcp 线（`mcpserver.rs` 的 `host.copyToSandbox`）仍走 AppHandle 面＝这颗薄壳包住 `_at` 本体，
/// 推送接线＝`push_desktop_op`（零行为差：与 RPC 线同一颗出口）。
pub(crate) fn copy_to_sandbox(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    copy_to_sandbox_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
    )
}

/// R320／#193：成功支本体（真迁档＋真落表＋回落点名清单）——AppHandle 壳溶解，推送交 `push("siblings")`。
pub(crate) fn import_legacy_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let items = legacy_items(&args)?;
    // R291：同 `copy_to_sandbox`——这一批是**逐颗**落盘＋逐颗写表，中途坏时已落的那几颗必须说得出，
    // 且那句放**句首**。表那一圈的错本来带 `[API_*]` 前缀＝折出那颗码再重贴 `errf`（⛔ 双前缀、
    // 也⛔ 把调用方要判的码洗成通用码），所以这里仍走 `errf`＝桌面"每颗 Err 都带机读码"那条尺⛔ 放宽。
    let requested = items.len();
    let mut written = Vec::new();
    let mut key_to_written: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    for (_it, raw_name, content, legacy_key) in &items {
        let base = sanitize_rel(raw_name, "legacy");
        let with_ext = if base.contains('.') {
            base
        } else {
            format!("{base}.v")
        };
        let final_name = unique_name(&root, &with_ext);
        let path = root.join(&final_name);
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        // R458 / zcode-found 02-N3：快照族是第二写原语（write_with_snapshot 直写），
        // 词法层只有 sanitize_rel；父链有 junction 时字面路径全在根内也会写到工程外。
        // 与 write_text_at 等六处同款闸，落笔前点名。
        refuse_link_escape(root, &path, "importLegacyData", "写", true)?;
        crate::snapshots::write_with_snapshot(&root, &path, content.as_bytes()).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                crate::partial_write::with_sentence(format!("导入失败: {e}"), requested, &written),
            )
        })?;
        written.push(final_name.clone());
        // 迁移批内的「key → 实际落盘名」字典：旧档的 partBindings 指向的是 key，⛔ 悬空绑定（下面第二趟用）。
        if !legacy_key.is_empty() {
            key_to_written.insert(legacy_key.to_string(), final_name);
        }
    }
    // 落表口径逐颗照扩展壳 `dispatch.importLegacyData`：部件语义只存在于 `.djs` 那半颗（`.v` 侧的
    // role/bindings 一律忽略）；部件身份留**裸键**（"我就是这个 celltype 的实现"＝全局身份），
    // 旧档的 partBindings 产**前缀键**（宿主段相对本层）——裸键会把单文档旧关系升成目录链全局规则。
    let mut dangling: Vec<String> = Vec::new();
    // H3（账本卷七十九）：celltype 含 ≥2 颗 `::` ⇒ 拼出的键多一段（读侧只剥最后一颗 ⇒ 宿主段永错）。
    // import 已落档＝单条坏绑定随 dangling 先例跳过＋独立 note（⛔ BAD_ARGS 整批拒——那会把已落盘的
    // 档说成失败）。⇔ 扩展壳 dispatch.ts importLegacyData 同批同形。
    let mut malformed: Vec<String> = Vec::new();
    for (i, (it, _, _, _)) in items.iter().enumerate() {
        let mine = match written.get(i) {
            Some(n) if n.to_lowercase().ends_with(".djs") => n.clone(),
            _ => continue,
        };
        let dir_rel = dir_rel_of(&mine);
        if it.get("role").and_then(|v| v.as_str()) == Some("part") {
            let bare = mine
                .rsplit('/')
                .next()
                .unwrap_or(&mine)
                .trim_end_matches(".djs")
                .to_string();
            let _ = set_binding_in_dir(&root, &dir_rel, &bare, &mine) // import 一批装账＝⛔ 逐条刷 diff（它的调用行就是那颗账）
                .map_err(|e| {
                    errf(
                        crate::partial_write::code_of(&e),
                        crate::partial_write::with_sentence(
                            crate::partial_write::body_of(&e).to_string(),
                            requested,
                            &written,
                        ),
                    )
                })?;
        }
        if let Some(obj) = it.get("bindings").and_then(|b| b.as_object()) {
            let base = mine.rsplit('/').next().unwrap_or(&mine);
            for (celltype, bound_key) in obj {
                if celltype.as_str().matches(KEY_SEP).count() > 1 {
                    malformed.push(format!("{mine} 的「{celltype}」"));
                    continue; // ⛔ 落一颗读侧永远解不开的多段键
                }
                let target = match key_to_written.get(&str_of(bound_key)) {
                    Some(t) => t.clone(),
                    None => {
                        dangling.push(format!("{mine} 的「{celltype}」"));
                        continue; // ⛔ 落一条永远解不开的悬空绑定
                    }
                };
                let _ = set_binding_in_dir(
                    &root,
                    &dir_rel,
                    &format!("{base}{KEY_SEP}{celltype}"),
                    &target,
                )
                .map_err(|e| {
                    errf(
                        crate::partial_write::code_of(&e),
                        crate::partial_write::with_sentence(
                            crate::partial_write::body_of(&e).to_string(),
                            requested,
                            &written,
                        ),
                    )
                })?;
            }
        }
    }
    if !dangling.is_empty() {
        eprintln!("[vv-host] importLegacyData：{} 条旧绑定解不到同批落盘名（旧档里被绑的那颗没一起搬来），已跳过：{}", dangling.len(), dangling.join("、"));
    }
    if !malformed.is_empty() {
        eprintln!("[vv-host] importLegacyData：{} 条旧绑定的 celltype 含多于一颗 `::`（拼出的键多一段，读侧只剥最后一颗 ⇒ 永解析不出），已跳过：{}", malformed.len(), malformed.join("、"));
    }
    push("siblings");
    Ok(json!(written))
}

/// mcp 线（`host.importLegacyData`）仍走 AppHandle 面＝这颗薄壳包住 `_at` 本体（零行为差）。
pub(crate) fn import_legacy(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    import_legacy_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
    )
}

/// 一颗根相对路径的**所在目录**（`a/b/x.djs`→`a/b`；根下的档→`''`）。
pub(crate) fn dir_rel_of(rel: &str) -> String {
    match rel.rfind('/') {
        Some(i) => rel[..i].to_string(),
        None => String::new(),
    }
}

/// `dir` 层那张表的路径（根相对）。名字正本＝`META_FILE`，⛔ 在这里拼出第二种形状。
pub(crate) fn meta_path(dir: &str) -> String {
    if dir.is_empty() {
        META_FILE.to_string()
    } else {
        format!("{dir}/{META_FILE}")
    }
}

/// 根相对部件名 → 写进本层那张表的值（`shared/bindingsLayer.layerValue` 的镜像）。
/// ⚠ 入参必须是**已归一**（`normalize_part_name` 走过）的根相对名——这里⛔ 再归一，两次归一是两种语义。
fn layer_value(dir: &str, full_root_rel: &str) -> String {
    let prefix = format!("{dir}/");
    if !dir.is_empty() && full_root_rel.starts_with(&prefix) {
        full_root_rel[prefix.len()..].to_string()
    } else {
        rel_from(dir, full_root_rel)
    }
}

/// C1（卷八十）：`shared/bindingsLayer.ts::findCaseClashes` 的桌面镜像——after **新增**键里与 before
/// 某颗同位异体（lowercase 相等、字面不等）的 `[旧键, 新键]` 对（旧表自含双形时旧键位记空串）。
/// ⛔ 裁决：调用方只落 warn 账（拒写会毁 Linux 真实双档；折叠＝静默改用户键面）——两壳同一把尺，
/// 成对判＝`bindingsFixtures.json` caseClash 族（`bindings_fixtures_are_the_same_table_on_both_shells`）。
fn find_case_clashes(
    before: &serde_json::Map<String, Value>,
    after: &serde_json::Map<String, Value>,
) -> Vec<(String, String)> {
    let mut low: std::collections::HashMap<String, String> = std::collections::HashMap::new(); // 小写形⇒原字面；空串＝旧表已双形
    for k in before.keys() {
        let l = k.to_lowercase();
        match low.get(&l) {
            Some(held) if held == k || held.is_empty() => {} // 已记同一原字面或已标双形
            Some(_) => {
                low.insert(l, String::new());
            }
            None => {
                low.insert(l, k.clone());
            }
        }
    }
    let mut out = Vec::new();
    for k in after.keys() {
        if before.contains_key(k.as_str()) {
            continue;
        } // 同字重写＝顶值，不算新增歧义
        if let Some(hit) = low.get(&k.to_lowercase()) {
            out.push((hit.clone(), k.clone()));
        }
    }
    out
}

/// 批量落条目进某张目录层表（**一次**读改写；入参键/值已是本层形状＝`complete_plan` 的产出）。
/// 表不在场＝建一张（用户裁决「目录里有部件就有表」）；其余条目一颗不碰。
/// 为什么要有批量这颗：逐条读改写＝N 次落盘＝N 次 watcher 推送，一次「写全配置」能把部件清单刷 N 遍，
/// 中途崩还留半张表（扩展壳 `putBindingsInDir` 同一颗裁量）。
/// 回＝绑定 diff 账串（`bindings_diff_string`——2026-11-08 裁断：写绑定表要留可追溯的账）；
/// 空入参＝None（没写就没账 diff——调用行的账照走）。
fn put_bindings_in_dir(
    root: &Path,
    dir_rel: &str,
    entries: &[(String, String)],
) -> Result<Option<String>, String> {
    let _table = table_write_guard(); // H1a：RMWA 整段排队（嵌套臂空转）
    if entries.is_empty() {
        return Ok(None);
    }
    let table = root.join(meta_path(dir_rel));
    let mut obj = read_table_for_write(&table, "绑定表批量落条目")?;
    let before = obj
        .get("bindings")
        .and_then(|b| b.as_object())
        .cloned()
        .unwrap_or_default();
    {
        let bindings = match obj.get_mut("bindings").and_then(|b| b.as_object_mut()) {
            Some(b) => b,
            None => {
                obj["bindings"] = json!({});
                obj.get_mut("bindings").unwrap().as_object_mut().unwrap()
            }
        };
        for (k, v) in entries {
            bindings.insert(k.clone(), Value::String(v.clone()));
        }
    }
    let after = obj
        .get("bindings")
        .and_then(|b| b.as_object())
        .cloned()
        .unwrap_or_default();
    write_json(root, &table, &obj)?;
    // C1（卷八十）：真落盘之后才点名——撞键不拦（Linux 真双档合法），但账上必须看得见"这颗表里
    // 出现同位异体键了"：Windows 上它们解同一档、链折叠互顶，readAudit 是唯一的归因路。
    let clashes = find_case_clashes(&before, &after);
    if !clashes.is_empty() {
        let note = clashes
            .iter()
            .map(|(o, n)| {
                if o.is_empty() {
                    format!("旧表双形⇐新「{n}」")
                } else {
                    format!("「{o}」⇔「{n}」")
                }
            })
            .collect::<Vec<_>>()
            .join("、");
        crate::audit::log_ref(
            root,
            "bindings.put",
            "bindings.caseclash",
            "auto",
            0,
            &crate::audit::trace_id(),
            &json!({ "dir": dir_rel, "count": clashes.len(), "alert": true }),
            Some(&note),
            crate::gates::SUBJECT_DESKTOP,
            "host",
        );
    }
    Ok(Some(bindings_diff_string(dir_rel, &before, &after)))
}

/// `ensureDirMeta` 的桌面镜像：`dir_rel` 层表缺席时建 `{circuits:[],bindings:{}}`；
/// 已有表只补缺失的两颗字段，用户其余内容保留（编译入口也走这颗，⛔ 整表替换）。
pub(crate) fn ensure_dir_meta(root: &Path, dir_rel: &str) -> Result<(), String> {
    let _table = table_write_guard(); // H1a：在场检查＋落表同一临界区（读判与写之间别枪插进来）
    let table = root.join(meta_path(dir_rel));
    let mut obj = read_table_for_write(&table, "绑定表补字段")?;
    let Some(fields) = obj.as_object_mut() else {
        return Err(errf(
            "HANDLER_ERROR",
            "绑定表补字段：目录层表不是 JSON 对象",
        ));
    };
    let mut changed = !table.exists();
    if !fields.contains_key("circuits") {
        fields.insert("circuits".to_string(), json!([]));
        changed = true;
    }
    if !fields.contains_key("bindings") {
        fields.insert("bindings".to_string(), json!({}));
        changed = true;
    }
    if changed {
        write_json(root, &table, &obj)
    } else {
        Ok(())
    }
}

/// 往某张目录层表**合并一条**绑定：值交**根相对**名，内部按本层相对化（＝扩展壳 `setBindingInDir` 那颗）。
/// 回＝diff 账串（裁断 2026-11-08）；调用方决定进账还是弃收（importLegacy 那种一批装账的⛔ 逐条刷 diff）。
fn set_binding_in_dir(
    root: &Path,
    dir_rel: &str,
    key: &str,
    part_root_rel: &str,
) -> Result<Option<String>, String> {
    let value = layer_value(dir_rel, &normalize_part_name(part_root_rel));
    put_bindings_in_dir(root, dir_rel, &[(key.to_string(), value)])
}

/// 绑定写面的 diff 明细行（2026-11-08 指挥裁：同工程改表⛔ 弹卡但**要留可追溯的账**）：
/// ref=`bindings.diff`、note＝diff 串（`bindings_diff_string`）、verdict=auto、零耗时占位——
/// 与调用行并存（调用行管「这颗枪打过」，明细行管「底改了什么」；关联按 ts/tool 邻读）。
/// `who`＝（subject, channel）——内核在通道盲的位置，两颗调用处各自交自己那条通道。
pub(crate) fn log_bindings_diff(root: &Path, tool: &str, who: (&str, &str), diff: Option<String>) {
    if let Some(d) = diff {
        crate::audit::log_ref(
            root,
            tool,
            "bindings.diff",
            "auto",
            0,
            &crate::audit::trace_id(),
            &json!({}),
            Some(&d),
            who.0,
            who.1,
        );
    }
}

/// `bindings.set`（2026-11-04 §2.3 第二梯队 2/13）的桌面实装。正本＝扩展壳 `setBindingInDir`
/// （sandboxFiles.ts:160）：直写某目录层 `.verilogviz.json` 的一条绑定——**part 空值＝删该键**（拆表语义），
/// 非空＝值按层目录相对化落盘（`normalize_part_name`→`layer_value` 同一对主人）；表缺席＝建一张
/// （扩展壳 writeMeta 无条件落——删一颗不在场的键也建空表，镜像照收，⛔ 自作聪明省掉那次写）。
/// 桌面包揽一处：dir 踩跳目录集当场拒（⛔ 往依赖目录里造配置档）。2026-11-08 起两壳同闸——
/// 扩展线同批收口 bindings 族（五颗 BAD_ARGS＋set dir 双闸＋get 按 R192 退根折），旧注那句
/// 「扩展壳没拦＝它侧松弛」随之退役（⛔ 留一句过时话骗后来人）。
/// R306 分流同形：本体 root＋push＋who（who＝（subject, channel）进 diff 明细行——裁断 2026-11-08）。
pub(crate) fn bindings_set_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
    who: (&str, &str),
) -> Result<Value, String> {
    let _table = table_write_guard(); // H1a：设值/删键两支的 RMWA 整段排队（内嵌 put_bindings_in_dir 空转）
    let dir = match args.get("dir").and_then(|v| v.as_str()).unwrap_or("") {
        "" => String::new(),
        raw => {
            let d = api_rel(raw)?;
            refuse_excluded_dirs(&d, "bindings.set", "写", true)?;
            d
        }
    };
    let celltype = arg_str(&args, "celltype", "bindings.set")?;
    // 2026-11-08 小修③：空串/全空白 celltype＝BAD_ARGS——绑定键是那颗件的名字，收空键＝往表里塞惰性
    // 垃圾（设值支塞个 "" 键、删键支假装删了颗没有的）。（契约 `null/空＝删` 那颗说的是 **part**，⛔ 张冠到 celltype。）
    if celltype.trim().is_empty() {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] bindings.set 没动：celltype 空串/全空白——绑定键是那颗件的名字（要删一颗＝celltype 给名、part 缺席/空，⛔ 拿空键塞垃圾）"));
    }
    // H3（账本卷七十九）：celltype 允 0/1 颗 `::`（裸名／host::inst——前缀键是在册合法用法）；
    // ≥2 颗＝键面分不清宿主/实例（读侧 `split_binding_key` 只剥最后一颗 ⇒ 宿主段解析永错）＝
    // BAD_ARGS 点名。⇔ 扩展壳 toolsDomain.ts 同批同句。
    if celltype.matches(KEY_SEP).count() > 1 {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] bindings.set 没动：celltype 含多于一颗 `::`——键面只认 裸名 或 host::inst 两种（读侧只剥最后一颗，宿主段解析永错）"));
    }
    // part 三态：不在场／null／空串 → 删键（契约 `null/空＝删`）；非空串 → 设值（层相对化归 set_binding_in_dir）。
    let part = args
        .get("part")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());
    // diff 账（2026-11-08 裁断）：同工程改表⛔ 弹卡，但审计账要看得见底改了什么——
    // 明细行进审计账（`log_bindings_diff`），回包脸不动。
    let diff: Option<String> = match part {
        Some(p) => set_binding_in_dir(root, &dir, celltype, p)?,
        None => {
            let table = root.join(meta_path(&dir));
            let mut obj = read_table_for_write(&table, "bindings.set 删键")?;
            let before = obj
                .get("bindings")
                .and_then(|b| b.as_object())
                .cloned()
                .unwrap_or_default();
            if let Some(b) = obj.get_mut("bindings").and_then(|b| b.as_object_mut()) {
                b.remove(celltype);
            } else {
                obj["bindings"] = json!({});
            }
            let after = obj
                .get("bindings")
                .and_then(|b| b.as_object())
                .cloned()
                .unwrap_or_default();
            let d = bindings_diff_string(&dir, &before, &after);
            write_json(root, &table, &obj)?;
            Some(d)
        }
    };
    log_bindings_diff(root, "bindings.set", who, diff);
    push("bindingsChanged");
    Ok(json!({ "ok": true, "dir": if dir.is_empty() { "/" } else { &dir }, "file": META_FILE }))
}

/// R318／#193 同形薄壳：生产侧（AppHandle）那跳——推送接 `push_desktop_op`，实体在 `_at`。
pub(crate) fn bindings_set(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    bindings_set_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
        (crate::gates::SUBJECT_AGENT, "mcp"),
    )
}

/// 绑定关系（R137 目录级）：从文档所在目录向上走到工程根，逐层合并 bindings（近层覆盖）。
/// R167b：合并这一步交回判据层 `layer_fold`（键与值都按**那一层目录**折成根相对）——
/// 旧形状照原文 insert ⇒ 跨层值（`../shared/x.djs`）在桌面解不到，而扩展壳折得出（§4#19 读侧那半颗）。
pub(crate) fn bindings_chain(root: &Path, doc: &str) -> serde_json::Map<String, Value> {
    let start_dir = if doc.is_empty() {
        root.to_path_buf()
    } else {
        // R192：读面⛔ 拒成 Err（这颗交回的是 Map，调用方是画布的绑定折叠），但**照旧不许改写**：
        // 坏形状就当"没有这一层"，退回从工程根折，并留一行真话在 stderr——静默换成别的档才是事故。
        match api_rel(doc) {
            Ok(rel) => root
                .join(rel)
                .parent()
                .map(|p| p.to_path_buf())
                .unwrap_or_else(|| root.to_path_buf()),
            Err(e) => {
                eprintln!("[vv-host] bindings_chain ⛔ 改写路径，按工程根折叠：{e}");
                // M2／卷八十：屏幕面维持原裁决（⛔ 打扰），但账本要留这一行——"绑定莫名少几条"
                // 从此在 readAudit 查得到（旧形只有这行 stderr，打包态没人看得见＝归因难第二根）。
                crate::audit::log_ref(
                    root,
                    "bindings.chain",
                    "chain.fold-defaulted-root",
                    "auto",
                    0,
                    &crate::audit::trace_id(),
                    &json!({ "doc": doc, "alert": true }),
                    Some(&e),
                    crate::gates::SUBJECT_DESKTOP,
                    "host",
                );
                root.to_path_buf()
            }
        }
    };

    // 收集 start_dir → root（含）的目录链
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut cur = Some(start_dir.clone());
    while let Some(d) = cur {
        dirs.push(d.clone());
        if d == root {
            break;
        }
        cur = d
            .parent()
            .map(|p| p.to_path_buf())
            .filter(|p| p.starts_with(&root));
    }

    // 从最远（root）向最近折，近层覆盖
    let mut merged: serde_json::Map<String, Value> = serde_json::Map::new();
    for dir in dirs.iter().rev() {
        let rel = dir
            .strip_prefix(&root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        if let Some(v) = read_json(&dir.join(META_FILE)) {
            if let Some(b) = v.get("bindings").and_then(|b| b.as_object()) {
                layer_fold(&mut merged, &rel, b);
            }
        }
    }
    merged
}

/// 编译日志留档目录（与 .vv/audit 同族运行产物；.vv/ 整族⛔ 入库，gitignore 在册）。
fn logs_dir(root: &Path) -> PathBuf {
    root.join(".vv").join("logs")
}

/// 留档帽：256KB——与写正文那颗同一档（一次读回装满内存的账）。超帽裁头留尾并落一行裁断标记：
/// 留档⛔ 静默丢中间（那会把"查上一轮编译"读成"上一轮没发生"）。
const COMPILE_LOG_CAP: u64 = 256 * 1024;

/// appendOutput 桌面实装：原文追加 .vv/logs/compile.log（"追加的原文（宿主不加工）"口径——
/// 不添时间戳、不重排；加工归发的那一端，留档只保证不丢）。
/// R318／#193：回包改回 `null`＝对齐契约——`host.appendOutput.returns` 与扩展壳（Output 面板）、
/// webview 那头的类型（`Promise<void>`）从来都是 null；旧形 `{written}` 是桌面单方偏离
/// （R301 方向：牌与契约同文，改回包那一侧），且没有任何调用方读过那颗数。
pub(crate) fn append_output_at(root: &Path, args: Value) -> Result<Value, String> {
    let text = args.get("text").and_then(|v| v.as_str()).unwrap_or("");
    let _cfg_guard = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()); // CF-H1/卷八十：配置族 RMWA 临界区（读→保形改→自检→落盘整段排队；与 TABLE 锁域零互调，见声明注释）
    if text.is_empty() {
        return Ok(Value::Null);
    }
    let dir = logs_dir(root);
    fs::create_dir_all(&dir)
        .map_err(|e| errf("HANDLER_ERROR", format!("留档目录建不出来：{e}")))?;
    let path = dir.join("compile.log");
    let mut body = fs::read_to_string(&path).unwrap_or_default();
    body.push_str(text);
    if (body.len() as u64) > COMPILE_LOG_CAP {
        let drop = body.len() - (COMPILE_LOG_CAP as usize / 2);
        // 裁到 UTF-8 边界（⛔ 把一颗多字节字符切成半截——整档就坏了）
        let mut cut_at = drop;
        while cut_at < body.len() && !body.is_char_boundary(cut_at) {
            cut_at += 1;
        }
        body = format!(
            "[vv] 前 {cut_at} 字节超帽已裁（留档只保尾部）\n{}",
            &body[cut_at..]
        );
    }
    crate::snapshots::atomic_write(&path, body.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("留档写入失败：{e}")))?;
    Ok(Value::Null)
}

/// publishProblems 桌面实装：最新快照覆写 .vv/logs/problems.json（"当前诊断态"语义；
/// 空数组＝清空也照落——清空的态也是态，⛔ 让旧问题在盘上诈尸）。
pub(crate) fn publish_problems_at(root: &Path, args: Value) -> Result<Value, String> {
    let items = args.get("items").cloned().unwrap_or_else(|| json!([]));
    let _cfg_guard = CONFIG_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner()); // CF-H1/卷八十：配置族 RMWA 临界区（读→保形改→自检→落盘整段排队；与 TABLE 锁域零互调，见声明注释）
    if !items.is_array() {
        return Err(errf("BAD_ARGS", "publishProblems 的 items 不是数组"));
    }
    let dir = logs_dir(root);
    fs::create_dir_all(&dir)
        .map_err(|e| errf("HANDLER_ERROR", format!("留档目录建不出来：{e}")))?;
    let line = serde_json::to_string(&json!({ "problems": items })).unwrap_or_default();
    crate::snapshots::atomic_write(&dir.join("problems.json"), line.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("诊断快照落盘失败：{e}")))?;
    Ok(Value::Null)
}

/// 第 19 颗：留档现读（两档都缺＝空快照＋archivedAt:null——"没留过"与"留了但空"分得开）。
pub(crate) fn compile_log_snapshot_at(root: &Path) -> Value {
    let dir = logs_dir(root);
    let logp = dir.join("compile.log");
    let pp = dir.join("problems.json");
    let log = fs::read_to_string(&logp).unwrap_or_default();
    let problems: Value = fs::read_to_string(&pp)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v.get("problems").cloned())
        .unwrap_or_else(|| json!([]));
    let archived_at = fs::metadata(&logp)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| json!(d.as_secs() as f64));
    json!({ "log": log, "problems": problems, "archivedAt": archived_at.unwrap_or(Value::Null) })
}

/// getAllBindings 桌面实装（R318：State 壳溶解——生产 root ≡ `project_root(state)`，
/// 那 4 行间接层零行为差，dispatch 直调本函数）。
fn get_all_bindings_at(root: &Path, args: Value) -> Result<Value, String> {
    let doc = args.get("doc").and_then(|v| v.as_str()).unwrap_or("");
    Ok(Value::Object(bindings_chain(root, doc)))
}

/// 「写全配置」的落表计划（`shared/bindingsLayer.completePlan` 的镜像；两壳吃同一份 fixtures 成对判）。
/// `recorded(ctx, inst)`＝那颗宿主的折叠视图里已有这条 ⇒ ⛔ 覆写用户手写的那条。
/// 产出＝**本层形状**的 (键,值)，直接进 `put_bindings_in_dir`。
fn complete_plan(
    doc_rel: &str,
    hits: &[Value],
    recorded: &dyn Fn(&str, &str) -> bool,
) -> Vec<(String, String)> {
    let dir = dir_rel_of(doc_rel);
    let mut by_name: Vec<(String, Vec<(String, String)>)> = Vec::new(); // 实例名 → [(宿主, 本层值)]，保序（照 JS Map 插入序）
    for h in hits {
        let name = str_of(h.get("name").unwrap_or(&Value::Null));
        let raw_ctx = str_of(h.get("ctx").unwrap_or(&Value::Null));
        let ctx = if raw_ctx.is_empty() {
            doc_rel.to_string()
        } else {
            raw_ctx
        };
        if recorded(&ctx, &name) {
            continue;
        }
        let full = normalize_part_name(&str_of(h.get("file").unwrap_or(&Value::Null)));
        if full.is_empty() {
            continue; // ⛔ 带文件＝现在解不出，⛔ 写成空值（读侧空值＝取消远层那条）
        }
        let value = layer_value(&dir, &full);
        match by_name.iter_mut().find(|(n, _)| *n == name) {
            Some(entry) => {
                if !entry.1.iter().any(|(c, _)| c == &ctx) {
                    entry.1.push((ctx, value));
                }
            }
            None => by_name.push((name.clone(), vec![(ctx, value)])),
        }
    }
    let mut out: Vec<(String, String)> = Vec::new();
    for (name, list) in by_name {
        for (ctx, value) in list {
            out.push((join_binding_key(&rel_from(&dir, &ctx), &name), value));
        }
    }
    out
}

/// `completeFromHits`（扩展壳 sandboxFiles.ts:507）的桌面镜像＝`bindings.complete`／`compile.completeBindings`
/// 两颗 MCP 写面的**落表半**（扫描半 `instance_hits_full` 住 mcpserver——audit 同一把尺，⛔ 搬）。
/// 判据全归既有主人：plan＝`complete_plan`（shared/bindingsLayer.completePlan 镜像）；「已录入⛔ 覆写」按
/// **各宿主文档自身目录链**查表（与 doc 通道 complete_bindings 同一把尺，L2165 那段）；零张＝零写（R323／#201）。
/// 交回串保持**根相对**形状（`{host}::{inst} → {file}`，扩展壳同串形——表里那颗是本层形状，⛔ 混用）。
/// ⚠ `bindingsChanged` 推送**无条件**发（扩展壳 handler 同形：completeFromHits 零写那支也广播——零写的刷新无害）。
/// 写落表 ⇒ diff 明细行自己进账（`log_bindings_diff`，who＝调用方的通道；裁断 2026-11-08）。
pub(crate) fn complete_from_hits_at(
    root: &Path,
    push: &dyn Fn(&str),
    doc_rel: &str,
    hits: &[(String, String, String)],
    who: (&str, &str),
) -> Result<Vec<String>, String> {
    let dir = dir_rel_of(doc_rel);
    let hit_vals: Vec<Value> = hits
        .iter()
        .map(|(c, n, f)| json!({ "ctx": c, "name": n, "file": f }))
        .collect();
    let chains: std::collections::HashMap<String, Vec<String>> = hit_vals
        .iter()
        .map(|h| {
            let raw = str_of(h.get("ctx").unwrap_or(&Value::Null));
            if raw.is_empty() {
                doc_rel.to_string()
            } else {
                raw
            }
        })
        .collect::<std::collections::HashSet<String>>()
        .into_iter()
        .map(|ctx| {
            let keys = bindings_chain(root, &ctx)
                .keys()
                .cloned()
                .collect::<Vec<String>>();
            (ctx, keys)
        })
        .collect();
    let plan = complete_plan(doc_rel, &hit_vals, &|ctx, inst| {
        let keys = chains.get(ctx).map(|v| v.as_slice()).unwrap_or_default();
        let prefixed = format!("{ctx}{KEY_SEP}{inst}");
        keys.iter().any(|k| k == &prefixed) || keys.iter().any(|k| k == inst)
    });
    let diff = if plan.is_empty() {
        None
    } else {
        put_bindings_in_dir(root, &dir, &plan)?
    };
    log_bindings_diff(root, "bindings.complete", who, diff); // 裁断 2026-11-08：complete/completeBindings 同这颗内核＝同一条明细账
    push("bindingsChanged");
    Ok(plan
        .iter()
        .map(|(k, v)| {
            let (host, inst) = split_binding_key(k);
            format!(
                "{}::{inst} → {}",
                resolve_layer_value(&dir, host),
                resolve_layer_value(&dir, v)
            )
        })
        .collect())
}

/// `push_desktop_op` 的 crate 内出口：mcpserver 的写面臂按 R306 分流拿「root＋push 两参」的本体，
/// 生产那跳由 TauriHost 把 AppHandle/State 接进这颗（⛔ 在 mcpserver 里再长一条推送路）。
pub(crate) fn desktop_push(app: &AppHandle, state: &State<AppState>, op: &str) {
    push_desktop_op(app, state, op)
}

/// 把 bindings 落进**那颗文档所在目录**的表（v0.4 判据＝只覆写本文档条目），回表名；写完广播 `bindingsChanged`。
/// 一颗主人：画布「部件绑定」对话框（`setDocBindings`）与提示条「写全配置」（`completeBindings`）都走这里。
/// R320／#193：AppHandle 壳溶解——无名文档（`''`）**一颗字节不动也一颗推送都不发**（与扩展壳
/// `setDocBindings` 无名文档交回 `''` 后照旧不广播同形：没写就说没写）。
fn write_doc_table_at(
    root: &Path,
    push: &dyn Fn(&str),
    doc_name: &str,
    incoming: &serde_json::Map<String, Value>,
) -> Result<(String, Option<String>), String> {
    let _table = table_write_guard(); // H1a：setDocBindings/complete 共用的整表 RMWA 排队
    let Some(table_rel) = doc_table_rel(doc_name)? else {
        return Ok((String::new(), None)); // 无名文档没资格写表（一颗字节不动，见 `doc_table_rel`）
    };
    // API 面⛔ 再走 `sanitize_rel`（那颗会把坏名改成别的档）；上面 `doc_table_rel` 已用 `api_rel` 拒过同一颗名字。
    let doc_rel = api_rel(doc_name)?;
    let binding_path = root.join(&table_rel);
    let mut obj = read_table_for_write(&binding_path, "setDocBindings")?;
    let existing = obj
        .get("bindings")
        .and_then(|b| b.as_object())
        .cloned()
        .unwrap_or_default();
    obj["bindings"] = Value::Object(doc_layer_write(&existing, &doc_rel, incoming));
    let after = obj
        .get("bindings")
        .and_then(|b| b.as_object())
        .cloned()
        .unwrap_or_default();
    write_json(root, &binding_path, &obj)?;
    push("bindingsChanged");
    // diff 账（裁断 2026-11-08）：回包是裸串（脸不动）＝diff 由调用处落明细行（`log_bindings_diff`）
    let dir_rel = dir_rel_of(&table_rel);
    Ok((
        table_rel,
        Some(bindings_diff_string(&dir_rel, &existing, &after)),
    ))
}

/// 写一份文档的绑定表，回**那张表的根相对路径**（`''`＝无名文档：一颗字节不动，见 `doc_table_rel`）。
/// R167b：合并判据交回 `doc_layer_write`（v0.4＝只覆写本文档条目，别档前缀键与手编条目一颗不碰），
/// 与扩展壳吃**同一份** `shared/bindingsFixtures.json` 成对判（旧形状整段替换＝一次放置顶掉同表 5~9 条别档绑定）。
/// 写完广播 `bindingsChanged`（§4#20）：扩展壳同位置是 `broadcastBindingsChanged()`，
/// 桌面壳此前⛔ emit ⇒ 活画布看不见自己刚写的表，要刷新才亮。
/// R320／#193：AppHandle 壳溶解（成功支进 cargo 成对尺；mcp 线薄壳在下面那颗）。
pub(crate) fn set_doc_bindings_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
    who: (&str, &str),
) -> Result<Value, String> {
    let doc_name = args.get("docName").and_then(|v| v.as_str()).unwrap_or("");
    let bindings = args.get("bindings").cloned().unwrap_or(json!({}));
    let incoming = bindings.as_object().cloned().unwrap_or_default();
    let (table_rel, diff) = write_doc_table_at(root, push, doc_name, &incoming)?;
    log_bindings_diff(root, "host.setDocBindings", who, diff);
    Ok(json!(table_rel))
}

/// mcp 线（`host.setDocBindings`）仍走 AppHandle 面＝这颗薄壳包住 `_at` 本体（零行为差）。
pub(crate) fn set_doc_bindings(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    set_doc_bindings_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
        (crate::gates::SUBJECT_AGENT, "mcp"),
    )
}

/// 桌面壳的「写全配置」（扩展壳 `customEditors` 那条 `op:'completeBindings'` 的对应件）。
/// 此前这颗 op 落 `doc_act` 的 `Other` ⇒ 桌面用户按下去一个字都不出现；现在逐颗照扩展壳：
/// 计划交 `complete_plan`，落表走批量那颗，回执 `bindingsWritten`（DocApp 用它清 autoHits＝提示条自灭），
/// 并广播 `bindingsChanged`（与 `broadcastBindingsChanged()` 同一颗）。
/// 一条命中都不剩（全已录入）⇒ ⛔ 建表、⛔ 动盘（扩展壳同样不落 `setBindingInDir`），但两句回执照发＝条自灭。
/// R272：交回 `Result`——落盘失败时那两句回执**一颗都⛔ 发**（旧形照发 `bindingsWritten written:N`＝画布把提示条
/// 自灭、用户读到"已写入 N 条"而盘上那张表一个字节没变），下落由调用处记进账。
fn complete_bindings(
    app: &AppHandle,
    state: &State<AppState>,
    msg: &Value,
) -> Result<usize, String> {
    let raw_doc = msg.get("docName").and_then(|v| v.as_str()).unwrap_or("");
    // R192：坏形状⛔ 再改写成"另一颗看起来像的文档"然后写表——那颗表会落在用户没点过的层里。
    let doc_rel = if raw_doc.trim().is_empty() {
        current_doc(state).unwrap_or_default()
    } else {
        match api_rel(raw_doc) {
            Ok(rel) => rel,
            Err(e) => {
                eprintln!("[vv-host] completeBindings 拒单（不会猜一颗别的文档）：{e}");
                return Ok(0);
            }
        }
    };
    if doc_rel.is_empty() {
        eprintln!("[vv-host] doc completeBindings 到来时没有打开的文档（没有画布就没人能交 hits）");
        return Ok(0);
    }
    let hits: Vec<Value> = msg
        .get("hits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    // 「已录入」判定按**各宿主文档自身目录链**查表（与编译内核、扩展壳 memoBindings 同一把尺）
    let chains: std::collections::HashMap<String, Vec<String>> = hits
        .iter()
        .map(|h| {
            let raw = str_of(h.get("ctx").unwrap_or(&Value::Null));
            if raw.is_empty() {
                doc_rel.clone()
            } else {
                raw
            }
        })
        .collect::<std::collections::HashSet<String>>()
        .into_iter()
        .map(|ctx| {
            let keys = bindings_chain(&project_root(state), &ctx)
                .keys()
                .cloned()
                .collect::<Vec<String>>();
            (ctx, keys)
        })
        .collect();
    let plan = complete_plan(&doc_rel, &hits, &|ctx, inst| {
        let keys = chains.get(ctx).map(|v| v.as_slice()).unwrap_or_default();
        let prefixed = format!("{ctx}{KEY_SEP}{inst}");
        keys.iter().any(|k| k == &prefixed) || keys.iter().any(|k| k == inst)
    });
    if !plan.is_empty() {
        // 全已录入时⛔ 建表、⛔ 动盘（扩展壳那条路一颗 `setBindingInDir` 都不调）
        // R273／#188：失败要在**画布上**看得见（旧形＝这一支屏幕上一个字都⛔ 出现，而扩展壳至少还有颗 toast＝
        // 同一次失败两壳两种下落）。⛔ 复用 `revert`（那是"盖回磁盘真值"那张脸，这里画布⛔ 该动）也⛔ 发
        // `bindingsWritten`（一句成功回执＝提示条自灭，R272 那颗谎的另一半）。`inspect_err` 而⛔
        // `return Err(e)`＝那颗串的 `[API_*]` 前缀仍由构造保证（尺⑮钉的就是这一形）。
        // diff 账（裁断 2026-11-08）：doc 通道＝desktop/ui——写成了＝明细行进账（同一颗工具名念
        // `doc.completeBindings`＝与 MCP 那两颗按名字分得开）。
        let diff = put_bindings_in_dir(&project_root(state), &dir_rel_of(&doc_rel), &plan)
            .inspect_err(|e| { let _ = app.emit("vvh-message", json!({ "vvh": "doc", "op": "bindingsWriteFailed", "docName": doc_rel, "reason": "writeFailed", "why": e })); })?;
        log_bindings_diff(
            &project_root(state),
            "doc.completeBindings",
            (crate::gates::SUBJECT_DESKTOP, "ui"),
            diff,
        );
    }
    let _ = app.emit(
        "vvh-message",
        json!({ "vvh": "push", "op": "bindingsChanged" }),
    );
    let _ = app.emit(
        "vvh-message",
        json!({ "vvh": "doc", "op": "bindingsWritten", "docName": doc_rel, "written": plan.len() }),
    );
    Ok(plan.len())
}

/* ─────────────────────────────────────────────────────────────────────────────
 * W3／R407（问题台账 I8 第一颗）：`bindings.materialize` 的桌面宿主件。
 *
 * 扩展壳正本＝`toolsDomain.ts` 的 `bindings.materialize` handler（两分支的实例收集）
 * ＋`sandboxFiles.ts::materializeBindings`（已录入⛔ 动、前缀键落表、返回固化条目）。
 * 桌面此前查无此件 ⇒ 同一按钮在两颗壳里一颗能落表一颗没反应（名册/契约/桥/菜单脸随后几步接上）。
 *
 * 依赖面全部已有镜像可复用：`bindings_chain`（＝bindingsForFile 链合并）、`set_binding_in_dir`、
 * `rel_from`/`layer_value`、`scan_rels`、`get_config`（compile.topModule）。本块新写四族：
 *  ① verilogParseLite 的 Rust 镜像（手写扫描，⛔ 引 regex 依赖）——由 `shared/parseLiteFixtures.json`
 *     与 vitest（tests/unit/parseLite.test.ts）成对判；
 *  ② `.djs` 部件的两颗抽取（闭包用的「Subcircuit 例化集」＝djsToVerilog 合成体被 parse 的等价抽取；
 *     物化用的「celltype 集」＝toolsDomain 同滤）；
 *  ③ `.v` 支的依赖闭包实例扫描（buildClosure 的等价抽取：只收实例集＋顶层名，
 *     bindingErrors/anchors/refs 物化⛔ 消费故⛔ 计算）；
 *  ④ `materialize_bindings_at` 本体（两分支＋`bindingsChanged` 广播）。
 * ───────────────────────────────────────────────────────────────────────────── */

/// `shared/verilogParseLite.VERILOG_LITE_PRIMITIVES` 的镜像（字面量表：`And`/`ADD` ⛔ 在表上）。
pub(crate) const VERILOG_LITE_PRIMITIVES: [&str; 35] = [
    "and",
    "or",
    "not",
    "nand",
    "nor",
    "xor",
    "xnor",
    "buf",
    "bufif0",
    "bufif1",
    "notif0",
    "notif1",
    "module",
    "endmodule",
    "input",
    "output",
    "inout",
    "wire",
    "reg",
    "assign",
    "always",
    "initial",
    "if",
    "else",
    "case",
    "endcase",
    "begin",
    "end",
    "posedge",
    "negedge",
    "parameter",
    "localparam",
    // P4（2026-11-07 真实结构批）：generate 族——`generate for (...) begin : gb` 恰中实例形状，
    // 旧表没收 ⇒ generate 被静默记成例化模块（与 TS 正本同批同桌）。
    "generate",
    "endgenerate",
    "genvar",
];

/// JS `\s` 的字符集。⚠ 与 Rust `char::is_whitespace` 有两颗分岔：JS 收 `\u{feff}`、⛔ 收 `\u{85}`——
/// 照 JS 抄（正则的 `\s` 是那一族，两壳要同一把）。
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        ' ' | '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

/// TS 正则的 `[\w$]`（\w＝ASCII 集；Rust 的 `\w` 默认带 Unicode，⛔ 用）。
fn is_word_dollar(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '$'
}

/// TS 正则 ident 首字符类 `[A-Za-z_]`：⛔ `$`、⛔ 数字（`\b` 判据用 `[\w$]` 那把，两把别混）。
fn is_ident_start(c: char) -> bool {
    c.is_ascii_alphabetic() || c == '_'
}

/// `is_word_dollar` 的字节形：`i+6` 这类定长偏移会落在多字节字符中间（⛔ char 切片），
/// 而任何 ≥0x80 的首字节都非 ASCII word 字符 ⇒ 字节判据与字符判据同答案。
fn is_word_dollar_byte(x: u8) -> bool {
    x.is_ascii_alphanumeric() || x == b'_' || x == b'$'
}

/// `shared/verilogParseLite.maskVerilogTrivia` 的镜像（P4，2026-11-07）：琐事（注释＋字符串字面量）
/// **等长**抹成空格——位置不漂（WithLines 的行号吃等长）、内容不进扫描面（字符串里的「module fake (」
/// ⛔ 再成模块——P4 实证它进过 modules 清单）。单趟状态机：行注释抹到换行止／块注释抹到闭合止
///（**未闭合＝只当那颗 `/` 不是注释头、后面照扫**——照 JS 正则 `[\s\S]*?\*\/` 必须闭合的语义，夹具在册）／
/// 字符串抹到同行下一颗未转义 `"` 止（Verilog 字符串⛔ 跨行；引号留壳占位， `\"`/`\\` 转义两颗一起抹）。
/// lite 三颗消费者（modules/instances/instancesWithLines）同吃这一颗（旧形折叠/等长两颗抹法各写各的——
/// 字符串那一族两边都没抹）。⚠ 按**字符**抹（一颗中文注释字符＝一颗空格；TS split('') 按 UTF-16 单元——
/// BMP 两界同宽，非 BMP 有已知差＝在册）。
fn mask_verilog_trivia(src: &str) -> String {
    let b = src.as_bytes();
    let mut out = String::with_capacity(src.len());
    let mut i = 0usize;
    while i < b.len() {
        if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'/' {
            out.push(' ');
            out.push(' ');
            i += 2;
            while i < b.len() && b[i] != b'\n' {
                let c = src[i..].chars().next().unwrap();
                out.push(' ');
                i += c.len_utf8();
            }
        } else if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'*' {
            match src[i + 2..].find("*/") {
                Some(k) => {
                    let end = i + 2 + k + 2;
                    for c in src[i..end].chars() {
                        out.push(if c == '\n' { '\n' } else { ' ' });
                    }
                    i = end;
                }
                None => {
                    out.push('/');
                    i += 1;
                } // 未闭合＝没这颗替换（照 JS 正则，夹具在册）
            }
        } else if b[i] == b'"' {
            out.push('"');
            i += 1; // 引号留壳占位
            while i < b.len() && b[i] != b'"' && b[i] != b'\n' {
                let c = src[i..].chars().next().unwrap();
                if c == '\\' {
                    let next = src[i + c.len_utf8()..].chars().next();
                    if let Some(c2) = next.filter(|c2| *c2 != '\n') {
                        out.push(' ');
                        out.push(' '); // 转义两颗一起抹（⛔ 让 \" 里的引号当闭合）
                        i += c.len_utf8() + c2.len_utf8();
                        continue;
                    }
                }
                out.push(' ');
                i += c.len_utf8();
            }
            if i < b.len() && b[i] == b'"' {
                out.push('"');
                i += 1;
            }
        } else {
            let c = src[i..].chars().next().unwrap();
            out.push(c);
            i += c.len_utf8();
        }
    }
    out
}

/// `#(...)` 参数组扫描（与 TS `PARAM_GROUP` 同判据：内容允许**一层**内嵌括号——具名覆盖 `#(.W(16))`
/// 是真实代码的主流形，旧「到第一颗 `)` 止」让整颗模块/例化静默蒸发（P4 实证）；更深嵌套＝组走不通
/// 交 `false`（在册盲区，夹具钉「找不到」⛔ 装作认得出）。吃进来时 k 指 `#` 的后一格；返回
/// （组是否走通, 走完后的空格复位点）。
fn scan_param_group(cleaned: &str, mut k: usize) -> (bool, usize) {
    let b = cleaned.as_bytes();
    while k < b.len() {
        let c = cleaned[k..].chars().next().unwrap();
        if is_js_space(c) {
            k += c.len_utf8();
        } else {
            break;
        }
    }
    if k >= b.len() || b[k] != b'(' {
        return (false, k);
    }
    k += 1;
    let mut depth = 1i32;
    while k < b.len() {
        match b[k] {
            b'(' => {
                depth += 1;
                if depth > 2 {
                    return (false, k);
                }
                k += 1;
            } // 第二层以上＝组走不通
            b')' => {
                depth -= 1;
                k += 1;
                if depth == 0 {
                    break;
                }
            }
            _ => k += 1, // 括号内容按字节趟（')'/'(' 是 ASCII，多字节字符的尾字节⛔ 撞这两颗值）
        }
    }
    if depth != 0 {
        return (false, k);
    } // 未闭合＝配不上（与正则不命中同向）
    while k < b.len() {
        let c = cleaned[k..].chars().next().unwrap();
        if is_js_space(c) {
            k += c.len_utf8();
        } else {
            break;
        }
    }
    (true, k)
}

/// 实例数组那段 `[range]`（Verilog-2001）：实例名与 `(` 之间许一颗——真实结构批 B 案
///（`slice u [3:0] (...)` 旧形静默丢整排）。吃进来时 m 指 `[`；未闭合＝不挪（`(` 判不到 ⇒ 不命中，同词表外）。
fn skip_array_range(cleaned: &str, m: usize) -> usize {
    let b = cleaned.as_bytes();
    if m >= b.len() || b[m] != b'[' {
        return m;
    }
    let mut q = m + 1;
    while q < b.len() && b[q] != b']' {
        q += 1;
    } // [^\]]*：字节级安全（']' 是 ASCII）
    if q >= b.len() {
        return m;
    }
    let mut k = q + 1;
    while k < b.len() {
        let c = cleaned[k..].chars().next().unwrap();
        if is_js_space(c) {
            k += c.len_utf8();
        } else {
            break;
        }
    }
    k
}

/// `parseVerilogModules` 镜像（`\bmodule\s+(ID)\s*(?:#\s*\((?:[^()]|\([^()]*\))*\)\s*)?[(;]`，去重保序）。
/// 手写扫描不丢回溯：ID 满收后要么直吃 `[; (]`、要么走 `#` 组——更短的 ID 后面跟的还是 ID 字符
/// （`[; (]` ∩ `[\w$]` ＝ ∅）⇒ 满收是唯一活路，正则回溯无第二结果。
pub(crate) fn parse_verilog_modules(src: &str) -> Vec<String> {
    let cleaned = mask_verilog_trivia(src);
    let b = cleaned.as_bytes();
    let mut out: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        let after_ok = i + 6 <= b.len();
        let boundary_before = i == 0 || !is_word_dollar(cleaned[..i].chars().next_back().unwrap());
        let boundary_after = i + 6 >= b.len() || !is_word_dollar_byte(b[i + 6]);
        if after_ok && boundary_before && boundary_after && cleaned[i..].starts_with("module") {
            let mut j = i + 6;
            let ws = j;
            while j < b.len() {
                let c = cleaned[j..].chars().next().unwrap();
                if is_js_space(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            if j > ws && j < b.len() && is_ident_start(cleaned[j..].chars().next().unwrap()) {
                let id_from = j;
                while j < b.len() {
                    let c = cleaned[j..].chars().next().unwrap();
                    if is_word_dollar(c) {
                        j += c.len_utf8();
                    } else {
                        break;
                    }
                }
                let id = cleaned[id_from..j].to_string();
                let mut k = j;
                while k < b.len() {
                    let c = cleaned[k..].chars().next().unwrap();
                    if is_js_space(c) {
                        k += c.len_utf8();
                    } else {
                        break;
                    }
                }
                // 可选参数组（一层内嵌，与 TS PARAM_GROUP 同判据），尾随 `[; (]`
                let mut hit: Option<usize> = None;
                if k < b.len() && b[k] == b'#' {
                    let (ok, m) = scan_param_group(&cleaned, k + 1);
                    if ok && m < b.len() && (b[m] == b'(' || b[m] == b';') {
                        hit = Some(m);
                    }
                } else if k < b.len() && (b[k] == b'(' || b[k] == b';') {
                    hit = Some(k);
                }
                if let Some(end) = hit {
                    if !out.iter().any(|x| *x == id) {
                        out.push(id);
                    }
                    i = end + 1; // 正则 exec 吃到匹配尾（含那颗 `[; (]`）
                    continue;
                }
            }
        }
        i += cleaned[i..].chars().next().unwrap().len_utf8();
    }
    out
}

/// `parseVerilogInstancesWithLines` 镜像：与 `parse_verilog_instances` 同判据（同一张原语表、
/// 已定义模块挡第二颗、去重保序、命中吃到 `(`——P4 起同吃参数组一层内嵌与实例数组 `[range]` 段），
/// 扫的是**等长掩码**（`mask_verilog_trivia`——注释与字符串同抹）并把命中起点折成原源 1 起行号
///（`source.slice(0, m.index).split('\n').length`＝数前面的换行＋1）。
pub(crate) fn parse_verilog_instances_with_lines(src: &str) -> Vec<(String, usize)> {
    let masked = mask_verilog_trivia(src);
    let defined: Vec<String> = parse_verilog_modules(src);
    let b = masked.as_bytes();
    let mut seen: Vec<String> = Vec::new();
    let mut out: Vec<(String, usize)> = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        let c0 = masked[i..].chars().next().unwrap();
        if is_ident_start(c0)
            && (i == 0 || !is_word_dollar(masked[..i].chars().next_back().unwrap()))
        {
            let start = i;
            let id1_from = i;
            let mut j = i + c0.len_utf8();
            while j < b.len() {
                let c = masked[j..].chars().next().unwrap();
                if is_word_dollar(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            let id1 = &masked[id1_from..j];
            let ws = j;
            while j < b.len() {
                let c = masked[j..].chars().next().unwrap();
                if is_js_space(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            if j > ws {
                let mut k = j;
                let mut group_ok = true;
                if k < b.len() && b[k] == b'#' {
                    let (ok, after) = scan_param_group(&masked, k + 1);
                    group_ok = ok;
                    k = after;
                }
                if group_ok && k < b.len() && is_ident_start(masked[k..].chars().next().unwrap()) {
                    let c2 = masked[k..].chars().next().unwrap();
                    let id2_from = k;
                    let mut m = k + c2.len_utf8();
                    while m < b.len() {
                        let c = masked[m..].chars().next().unwrap();
                        if is_word_dollar(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    let id2 = &masked[id2_from..m];
                    while m < b.len() {
                        let c = masked[m..].chars().next().unwrap();
                        if is_js_space(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    m = skip_array_range(&masked, m);
                    if m < b.len() && b[m] == b'(' {
                        if !VERILOG_LITE_PRIMITIVES.contains(&id1)
                            && !defined.iter().any(|x| x == id2)
                            && !seen.iter().any(|x| x == id1)
                        {
                            seen.push(id1.to_string());
                            let line = masked[..start].bytes().filter(|x| *x == b'\n').count() + 1;
                            out.push((id1.to_string(), line));
                        }
                        i = m + 1;
                        continue;
                    }
                }
            }
        }
        i += c0.len_utf8();
    }
    out
}

/// `parseVerilogInstanceRows` 镜像（T4 2026-11-08·扩展线 6b3d465 同尺，层次树两真病的桌面半）：
/// **实例级**例化清单——每颗例化一行 {实例名, 类型, 行}。⛔ 复用类型级结果：
/// ①类型级按**类型**去重＝`ext u0(...); ext u1(...)` 两颗实例压成一行（实例清单冒充类型清单）；
/// ②类型级旧臂「实例名 ∈ 本文件已定义模块」是滤声明形的错位代理——撞名例化 `counter counter(...)`
/// 是**合法实例**被连坐误杀（前端线复核实锤）。本臂滤器＝声明形状精确判
/// （VERILOG_LITE_PRIMITIVES ∪ DECLARATIONS——module 头在原语表收），⛔ 株连实例名。
/// 类型级三颗照旧——它们的消费面是依赖闭包（撞名例化在「类型定义在同文件」时被滤＝闭包无害），
/// 与实例级显示面分治，⛔ 互相迁就。
const VERILOG_LITE_DECLARATIONS: [&str; 4] = ["function", "endfunction", "task", "endtask"];

/// 一颗例化（实例级）：name＝实例名（同作用域唯一）；ty＝被例化模块（绑定解析/定义跳转/环守卫吃这颗）。
pub(crate) struct VerilogInstanceRow {
    pub name: String,
    pub ty: String,
    pub line: usize,
}

/// 判据与类型级同一张两词直连括号形状（参数组一层内嵌＋实例数组 `[range]` 段同吃）；行号＝掩码等长
/// 折原源 1 起。命中吃到 `(`（global exec 的消费语义与正本同）。
pub(crate) fn parse_verilog_instance_rows(src: &str) -> Vec<VerilogInstanceRow> {
    let masked = mask_verilog_trivia(src);
    let b = masked.as_bytes();
    let mut out: Vec<VerilogInstanceRow> = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        let c0 = masked[i..].chars().next().unwrap();
        if is_ident_start(c0)
            && (i == 0 || !is_word_dollar(masked[..i].chars().next_back().unwrap()))
        {
            let start = i;
            let id1_from = i;
            let mut j = i + c0.len_utf8();
            while j < b.len() {
                let c = masked[j..].chars().next().unwrap();
                if is_word_dollar(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            let id1 = &masked[id1_from..j];
            let ws = j;
            while j < b.len() {
                let c = masked[j..].chars().next().unwrap();
                if is_js_space(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            if j > ws {
                let mut k = j;
                let mut group_ok = true;
                if k < b.len() && b[k] == b'#' {
                    let (ok, after) = scan_param_group(&masked, k + 1);
                    group_ok = ok;
                    k = after;
                }
                if group_ok && k < b.len() && is_ident_start(masked[k..].chars().next().unwrap()) {
                    let c2 = masked[k..].chars().next().unwrap();
                    let id2_from = k;
                    let mut m = k + c2.len_utf8();
                    while m < b.len() {
                        let c = masked[m..].chars().next().unwrap();
                        if is_word_dollar(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    let id2 = &masked[id2_from..m];
                    while m < b.len() {
                        let c = masked[m..].chars().next().unwrap();
                        if is_js_space(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    m = skip_array_range(&masked, m);
                    if m < b.len() && b[m] == b'(' {
                        // 声明形状精确判（唯一滤臂）：原语表 ∪ function/task 族——⛔ 株连实例名、⛔ 去重
                        if !VERILOG_LITE_PRIMITIVES.contains(&id1)
                            && !VERILOG_LITE_DECLARATIONS.contains(&id1)
                        {
                            let line = masked[..start].bytes().filter(|x| *x == b'\n').count() + 1;
                            out.push(VerilogInstanceRow {
                                name: id2.to_string(),
                                ty: id1.to_string(),
                                line,
                            });
                        }
                        i = m + 1;
                        continue;
                    }
                }
            }
        }
        i += c0.len_utf8();
    }
    out
}

/// `parseVerilogInstances` 镜像（`\b(ID)\s+(?:PARAM_GROUP)?(ID)\s*(?:\[[^\]]*\]\s*)?\(`）：
/// 原语表挡**第一颗**（模块名）、本文件已定义模块挡**第二颗**（实例名）——`sub sub (…)` 被挡的是
/// 实例名撞了本文件模块名。去重保序；命中吃到 `(` 为止（global exec 的消费语义）。
/// P4 真实结构批：参数组一层内嵌（`#(.W(16))` 具名覆盖主流形）＋实例数组 `[range]` 段，两壳同批同桌。
pub(crate) fn parse_verilog_instances(src: &str) -> Vec<String> {
    let cleaned = mask_verilog_trivia(src);
    let defined: Vec<String> = parse_verilog_modules(src);
    let b = cleaned.as_bytes();
    let mut out: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        let c0 = cleaned[i..].chars().next().unwrap();
        if is_ident_start(c0)
            && (i == 0 || !is_word_dollar(cleaned[..i].chars().next_back().unwrap()))
        {
            let id1_from = i;
            let mut j = i + c0.len_utf8();
            while j < b.len() {
                let c = cleaned[j..].chars().next().unwrap();
                if is_word_dollar(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            let id1 = &cleaned[id1_from..j];
            let ws = j;
            while j < b.len() {
                let c = cleaned[j..].chars().next().unwrap();
                if is_js_space(c) {
                    j += c.len_utf8();
                } else {
                    break;
                }
            }
            if j > ws {
                let mut k = j;
                let mut group_ok = true;
                if k < b.len() && b[k] == b'#' {
                    let (ok, after) = scan_param_group(&cleaned, k + 1);
                    group_ok = ok;
                    k = after;
                }
                if group_ok && k < b.len() && is_ident_start(cleaned[k..].chars().next().unwrap()) {
                    let c2 = cleaned[k..].chars().next().unwrap();
                    let id2_from = k;
                    let mut m = k + c2.len_utf8();
                    while m < b.len() {
                        let c = cleaned[m..].chars().next().unwrap();
                        if is_word_dollar(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    let id2 = &cleaned[id2_from..m];
                    while m < b.len() {
                        let c = cleaned[m..].chars().next().unwrap();
                        if is_js_space(c) {
                            m += c.len_utf8();
                        } else {
                            break;
                        }
                    }
                    m = skip_array_range(&cleaned, m); // 实例数组 `[range]` 段（未闭合＝原位 ⇒ `(` 判不到 ⇒ 不命中）
                    if m < b.len() && b[m] == b'(' {
                        if !VERILOG_LITE_PRIMITIVES.contains(&id1)
                            && !defined.iter().any(|x| x == id2)
                            && !out.iter().any(|x| x == id1)
                        {
                            out.push(id1.to_string());
                        }
                        i = m + 1;
                        continue;
                    }
                }
            }
        }
        i += c0.len_utf8();
    }
    out
}

// ──────────────────── res.parseFile main 栏：`shared/verilogParse.ts` 主解析器镜像 ────────────────────
// 与上面 lite 镜像**两把尺并存**（dff/tri 族分岔＝在册 P5 案底，⛔ 在这里收敛）。⛔ 引 regex crate＝
// 手写回溯扫描；每颗头上写明对应的 TS 正则。成对判据＝`shared/verilogParseMainFixtures.json`
//（vitest `tests/unit/parseMain.test.ts` 与 cargo `parse_main_fixture_parity` 各吃一遍同一份；
//  夹具期望值由 TS 正本现跑生成＝钉**现行语义**含在册盲区，⛔ 以心算正则为准）。

/// main 侧 `\w`＝[A-Za-z0-9_]（⛔ 含 $——lite 那把 `[\w$]` 才收，两族词界不同是现行语义）。
fn is_word_main(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

/// 主仓 `VERILOG_INSTANCES_PRIMITIVES`（逐字；res.parseFile 的 primitivesIgnored 差集要吃三表同框）。
pub(crate) const VERILOG_INSTANCES_PRIMITIVES: [&str; 58] = [
    "and",
    "or",
    "not",
    "nand",
    "nor",
    "xor",
    "xnor",
    "buf",
    "bufif0",
    "bufif1",
    "notif0",
    "notif1",
    "dff",
    "dffs",
    "dffe",
    "dlatch",
    "adffe",
    "module",
    "endmodule",
    "input",
    "output",
    "inout",
    "wire",
    "reg",
    "assign",
    "always",
    "initial",
    "if",
    "else",
    "case",
    "endcase",
    "begin",
    "end",
    "posedge",
    "negedge",
    "parameter",
    "localparam",
    "function",
    "endfunction",
    "task",
    "endtask",
    "generate",
    "endgenerate",
    "for",
    "while",
    "integer",
    "signed",
    "supply0",
    "supply1",
    "tri",
    "tri0",
    "tri1",
    "wand",
    "wor",
    "specify",
    "endspecify",
    "defparam",
    "genvar",
];

/// 主仓 `VERILOG_INSTANTIATIONS_PRIMITIVES`（逐字——刻意**不列** dff 族/tri 族/specify 族/defparam）。
pub(crate) const VERILOG_INSTANTIATIONS_PRIMITIVES: [&str; 45] = [
    "and",
    "or",
    "not",
    "nand",
    "nor",
    "xor",
    "xnor",
    "buf",
    "bufif0",
    "bufif1",
    "notif0",
    "notif1",
    "module",
    "endmodule",
    "input",
    "output",
    "inout",
    "wire",
    "reg",
    "assign",
    "always",
    "initial",
    "if",
    "else",
    "case",
    "endcase",
    "begin",
    "end",
    "posedge",
    "negedge",
    "parameter",
    "localparam",
    "function",
    "endfunction",
    "task",
    "endtask",
    "generate",
    "endgenerate",
    "for",
    "while",
    "integer",
    "signed",
    "supply0",
    "supply1",
    "genvar",
];

fn chars_str(chars: &[char], from: usize, to: usize) -> String {
    chars[from..to].iter().collect()
}

fn skip_js_spaces(chars: &[char], mut i: usize) -> usize {
    while i < chars.len() && is_js_space(chars[i]) {
        i += 1;
    }
    i
}

/// `^\s*` 的行首锚（/m 语义）：最近的 `\n` 之后到这里全是 JS 空白（`\s*` 可跨行 ⇒ 最近行首＝最紧那颗）。
fn anchored_after_line_ws(chars: &[char], i: usize) -> bool {
    let mut p = i;
    while p > 0 && chars[p - 1] != '\n' {
        p -= 1;
    }
    (p..i).all(|k| is_js_space(chars[k]))
}

/// `(\w+)\s*(?:\[[^\]]*\]\s*)?\(`（贪婪满收＋`\s*` 后一颗 `(`）：交回（名，`(` 下一格）。
/// P4-main：实例数组 `[range]` 段（`slice u [3:0] (...)` 旧形静默丢整排——与 TS 同批同桌）；
/// 未闭合 `[`＝⛔ 挪（`(` 判不到 ⇒ 不命中，同词表外）。
fn word_paren_main(chars: &[char], mut i: usize) -> Option<(String, usize)> {
    if i >= chars.len() || !is_word_main(chars[i]) {
        return None;
    }
    let from = i;
    while i < chars.len() && is_word_main(chars[i]) {
        i += 1;
    }
    let name = chars_str(chars, from, i);
    i = skip_js_spaces(chars, i);
    if i < chars.len() && chars[i] == '[' {
        let mut q = i + 1;
        while q < chars.len() && chars[q] != ']' {
            q += 1;
        }
        if q < chars.len() {
            i = skip_js_spaces(chars, q + 1);
        }
    }
    if i < chars.len() && chars[i] == '(' {
        Some((name, i + 1))
    } else {
        None
    }
}

/// `#\s*\([^)]*(?:\([^)]*\)[^)]*)*\)` 的闭合点**按正则回溯偏好全枚举**（每颗＝`\)` 的下一格）：
/// 贪婪最长 `[^)]*` 段先、嵌套组先、短段后。只在「组在」这一支用；`\)\s+` 的空白要求归调用方。
fn param_group_closes(chars: &[char], open_after: usize) -> Vec<usize> {
    fn sp_end(chars: &[char], mut p: usize) -> usize {
        while p < chars.len() && chars[p] != ')' {
            p += 1;
        }
        p
    }
    fn rec(chars: &[char], pos: usize, out: &mut Vec<usize>) {
        let end = sp_end(chars, pos);
        let mut cut = end;
        loop {
            // 贪婪星（嵌套组）先、闭合其次、短一格再试＝JS 回溯序
            if cut < chars.len() && chars[cut] == '(' {
                let m = sp_end(chars, cut + 1);
                if m < chars.len() {
                    rec(chars, m + 1, out);
                }
            }
            if cut < chars.len() && chars[cut] == ')' {
                out.push(cut + 1);
            }
            if cut == pos {
                break;
            }
            cut -= 1;
        }
    }
    let mut out = Vec::new();
    rec(chars, open_after, &mut out);
    out
}

/// `(\w+)\s+(?:#\s*\(…\)\s+)?(\w+)\s*\(` 的**回溯偏好序全候选**（有组支各闭合点先、无组支垫底）。
/// 交回的每颗＝（模块名, 实例名, `(` 下一格）；空调用方跳过此起点（＝exec 前进一格）。
fn inst_heads_main(chars: &[char], mut i: usize) -> Vec<(String, String, usize)> {
    let mut heads: Vec<(String, String, usize)> = Vec::new();
    let from = i;
    while i < chars.len() && is_word_main(chars[i]) {
        i += 1;
    }
    if i == from {
        return heads;
    }
    let id1 = chars_str(chars, from, i);
    let after_ws = skip_js_spaces(chars, i);
    if after_ws == i {
        return heads;
    } // `\s+` 至少一颗
    i = after_ws;
    if i < chars.len() && chars[i] == '#' {
        let k = skip_js_spaces(chars, i + 1); // `#\s*`
        if k < chars.len() && chars[k] == '(' {
            for close in param_group_closes(chars, k + 1) {
                let m = skip_js_spaces(chars, close);
                if m == close {
                    continue;
                } // `\)\s+` 至少一颗
                if let Some((id2, open)) = word_paren_main(chars, m) {
                    heads.push((id1.clone(), id2, open));
                }
            }
        }
    }
    if let Some((id2, open)) = word_paren_main(chars, i) {
        // 无组支（`(?:…)?` 缺席序＝垫底）
        heads.push((id1, id2, open));
    }
    heads
}

/// `parseVerilogModules`（main 版＝`/^\s*module\s+(\w+)\s*[#(;]/gm`）：行首锚、名字 `\w+`（⛔ $）、
/// 终结符三选一**一颗字符**（`#` 不吃参数组）。去重保序（Set 语义）；匹配末尾＝exec 续扫点。
pub(crate) fn parse_verilog_modules_main(src: &str) -> Vec<String> {
    let chars: Vec<char> = src.chars().collect();
    let mut out: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == 'm'
            && i + 6 <= chars.len()
            && chars_str(&chars, i, i + 6) == "module"
            && anchored_after_line_ws(&chars, i)
        {
            let mut j = skip_js_spaces(&chars, i + 6);
            if j > i + 6 && j < chars.len() && is_word_main(chars[j]) {
                let from = j;
                while j < chars.len() && is_word_main(chars[j]) {
                    j += 1;
                }
                let name = chars_str(&chars, from, j);
                j = skip_js_spaces(&chars, j);
                if j < chars.len() && matches!(chars[j], '#' | '(' | ';') {
                    if !out.contains(&name) {
                        out.push(name);
                    }
                    i = j + 1;
                    continue;
                }
            }
        }
        i += 1;
    }
    out
}

/// `cleanVerilogWithMap` 镜像：P4-main 起＝注释＋字符串先在主人那里抹净（mask_verilog_trivia 等长抹），
/// 本颗只剩六颗 ASCII 空白折一颗空格并记 `src_idx`＝折叠后每格在**原源**的字符下标。
/// ⚠ 它那颗局部 `isSpace` 只有 `' ' \t \n \r \f \v` 六颗（⛔ 全 JS `\s`——\u00a0 那族不折，现行语义照钉）。
/// 旧形在这里自抹注释（行注释丢到行尾／块注释丢到闭合、未闭合丢到文末）＝第二套判据——
/// 未闭合那支让 u2 被藏起来，实证后收编进主人那一颗（与 lite 族「⛔ 抹＝内容照留」同向）。
fn clean_verilog_with_map(src: &str) -> (String, Vec<usize>) {
    fn is_space6(c: char) -> bool {
        matches!(c, ' ' | '\t' | '\n' | '\r' | '\u{c}' | '\u{b}')
    }
    let masked = mask_verilog_trivia(src);
    let chars: Vec<char> = masked.chars().collect();
    let mut out = String::new();
    let mut idx: Vec<usize> = Vec::new();
    let mut i = 0usize;
    while i < chars.len() {
        // ⚠ 注释已经在主人那里抹过——这里再长注释支＝未闭合块注释的尾巴被第二套判据偷吃
        // （实证：u2 整行消失＝「丢到文末」借尸还魂；TS 同批收编同形）
        if is_space6(chars[i]) {
            let start = i;
            while i < chars.len() && is_space6(chars[i]) {
                i += 1;
            }
            out.push(' ');
            idx.push(start);
            continue;
        }
        out.push(chars[i]);
        idx.push(i);
        i += 1;
    }
    (out, idx)
}

/// `\s+/g → ' '`（全 JS 空白集）——instances(main) Pass3 的折叠步（⇒ 折叠文本里空白只剩 `' '`）。
fn collapse_js_spaces(src: &str) -> String {
    let mut out = String::with_capacity(src.len());
    let mut in_ws = false;
    for c in src.chars() {
        if is_js_space(c) {
            if !in_ws {
                out.push(' ');
                in_ws = true;
            }
        } else {
            out.push(c);
            in_ws = false;
        }
    }
    out
}

/// 行扫两形共用的贪婪参数组支：`#\s*\(.*\)\s+`＝**最后**那颗 `)` 先试、逐颗左移回退（`.*` 贪婪语义）。
/// 交回「组后那格」；组在但走不通／`#` 后不是 `(` ⇒ None（缺席支 ID 撞 `#` 也⛔ 行＝正则同序）。
fn greedy_group_end(chars: &[char], i: usize) -> Option<usize> {
    if chars.get(i) != Some(&'#') {
        return Some(i);
    } // 无组：原格照交
    let k = skip_js_spaces(chars, i + 1);
    if chars.get(k) != Some(&'(') {
        return None;
    }
    let mut closes: Vec<usize> = (k + 1..chars.len()).filter(|&p| chars[p] == ')').collect();
    closes.sort_unstable_by(|a, b| b.cmp(a)); // 右→左＝贪婪回退序
    for close in closes {
        let m = skip_js_spaces(chars, close + 1);
        if m > close + 1 && word_paren_main(chars, m).is_some() {
            return Some(m);
        }
    }
    None
}

/// Pass4 行内形 `^\s*(\w+)\s+(?:#\s*\(.*\)\s+)?(\w+)\s*\(`：交回第一颗捕获组（模块名）。
fn inline_module_main(line: &str) -> Option<String> {
    let chars: Vec<char> = line.chars().collect();
    let mut i = skip_js_spaces(&chars, 0);
    if i >= chars.len() || !is_word_main(chars[i]) {
        return None;
    }
    let from = i;
    while i < chars.len() && is_word_main(chars[i]) {
        i += 1;
    }
    let id1 = chars_str(&chars, from, i);
    let after = skip_js_spaces(&chars, i);
    if after == i {
        return None;
    } // `\s+` 至少一颗
    i = after;
    match greedy_group_end(&chars, i) {
        Some(m) => {
            if word_paren_main(&chars, m).is_some() {
                Some(id1)
            } else {
                None
            }
        }
        None => None,
    }
}

/// Pass4 的下一行判据 `^\s*(?:#\s*\(.*\)\s+)?(\w+)\s*\(`（⛔ 前导 ID——它是「实例名在行首」形）。
fn next_line_instance_head(line: &str) -> bool {
    let chars: Vec<char> = line.chars().collect();
    let i = skip_js_spaces(&chars, 0);
    match greedy_group_end(&chars, i) {
        Some(m) => word_paren_main(&chars, m).is_some(),
        None => false,
    }
}

/// `parseVerilogInstances`（main 版）：Pass3＝折叠文本上 `(\w+)\s+(?:#\s*\(…\)\s+)?(\w+)\s*\(`；
/// Pass4＝原源逐行（抹行尾注释＋trim）的 inline/独行-下行两形。护栏：跳表查**小写折**、已定义查原名。
/// 两 Pass 各按扫描序入册，统一末去重（Set＝首现赢⇒Pass3 先）；匹配末尾**无论护栏中否**都是续扫点。
pub(crate) fn parse_verilog_instances_main(src: &str) -> Vec<String> {
    let defined = parse_verilog_modules_main(src);
    let mut out: Vec<String> = Vec::new();
    // P4-main：注释＋字符串同抹（mask_verilog_trivia 一颗主人——旧形 strip_verilog_comments
    // 只管注释，字符串里的「mod u1 (」照样收＝假例化实证）
    let collapsed = collapse_js_spaces(&mask_verilog_trivia(src));
    let chars: Vec<char> = collapsed.chars().collect();
    let mut i = 0usize;
    while i < chars.len() {
        if is_word_main(chars[i]) {
            if let Some((module, _inst, open)) = inst_heads_main(&chars, i).into_iter().next() {
                let ml = module.to_lowercase();
                if !VERILOG_INSTANCES_PRIMITIVES.contains(&ml.as_str())
                    && !defined.iter().any(|d| *d == module)
                    && !out.iter().any(|x| *x == module)
                {
                    out.push(module);
                }
                i = open;
                continue;
            }
        }
        i += 1;
    }
    // P4-main：逐行吃**掩码后**的原文（等长抹＝行号不漂；旧形这里自抹行尾注释＝死码，摘）
    let masked_src = mask_verilog_trivia(src);
    let lines: Vec<&str> = masked_src.split('\n').collect();
    for (idx, line) in lines.iter().enumerate() {
        let l = line.trim_matches(|c| is_js_space(c));
        if l.is_empty() {
            continue;
        }
        if let Some(module) = inline_module_main(l) {
            let ml = module.to_lowercase();
            if !VERILOG_INSTANCES_PRIMITIVES.contains(&ml.as_str())
                && !defined.iter().any(|d| *d == module)
                && !out.iter().any(|x| *x == module)
            {
                out.push(module);
            }
        } else {
            // 独行模块名：`^\s*(\w+)\s*$`——整行就一颗词；下一行长得像实例声明即收
            let solo: Vec<char> = l.chars().collect();
            let is_solo = !solo.is_empty() && solo.iter().all(|&c| is_word_main(c));
            if is_solo && idx + 1 < lines.len() {
                let module = l.to_string();
                let ml = module.to_lowercase();
                if !VERILOG_INSTANCES_PRIMITIVES.contains(&ml.as_str())
                    && !defined.iter().any(|d| *d == module)
                {
                    let nl = lines[idx + 1];
                    let nl_trim = nl.trim_matches(|c| is_js_space(c));
                    if next_line_instance_head(nl_trim) && !out.iter().any(|x| *x == module) {
                        out.push(module);
                    }
                }
            }
        }
    }
    out
}

/// JS `parseInt(s, 10)`：领空白跳过、可选符号、数字串到首个非数字；无数字＝NaN（None）。
fn js_parse_int(s: &str) -> Option<i64> {
    let t = s.trim_start_matches(|c| is_js_space(c));
    let (sign, rest) = match t.chars().next() {
        Some('-') => (-1i64, &t[1..]),
        Some('+') => (1i64, &t[1..]),
        _ => (1i64, t),
    };
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        return None;
    }
    digits.parse::<i64>().ok().map(|v| sign * v)
}

/// main 侧端口读数（`PortInfo` 镜像）。
pub(crate) struct MainPort {
    pub(crate) name: String,
    pub(crate) direction: &'static str,
    pub(crate) width: i64,
    pub(crate) is_signed: bool,
}

/// `(?:(?:reg|wire|logic|signed)\s+)*`（**大小写敏感**＝那颗正则没挂 i）：交回走完星的位置。
fn kw_type_run(chars: &[char], mut p: usize) -> usize {
    loop {
        let mut hit = false;
        for kw in ["reg", "wire", "logic", "signed"] {
            if p + kw.len() <= chars.len() && chars_str(chars, p, p + kw.len()) == kw {
                let q = skip_js_spaces(chars, p + kw.len());
                if q > p + kw.len() {
                    p = q;
                    hit = true;
                    break;
                } // 关键词后必须 ≥1 空白
            }
        }
        if !hit {
            return p;
        }
    }
}

/// `(?:\[([^\]]+)\s*:\s*([^\]]+)\]\s*)?`：`]`＝第一颗；`:`＝**最后**那颗（`[^\]]+` 贪婪回退语义）。
/// 交回（msb 原文, lsb 原文, `\]` 后空白走完的位置）。msb/lsb 的原文切割⛔ 抠空格归谁——
/// 消费方只经 js_parse_int（领/尾空白同数），切割差与捕获差同值。
fn width_group_at(chars: &[char], p: usize) -> Option<(String, String, usize)> {
    if chars.get(p) != Some(&'[') {
        return None;
    }
    let mut close = p + 1;
    while close < chars.len() && chars[close] != ']' {
        close += 1;
    }
    if close >= chars.len() {
        return None;
    }
    let content = &chars[p + 1..close];
    let colon = content.iter().rposition(|&c| c == ':')?;
    let msb: String = content[..colon].iter().collect();
    let lsb: String = content[colon + 1..].iter().collect();
    if msb.is_empty() || lsb.is_empty() {
        return None;
    } // `[^\]]+` 至少一颗
    Some((msb, lsb, skip_js_spaces(chars, close + 1)))
}

/// 逗号单项 `^(?:(?:reg|wire|logic|signed)\s+)*(?:\[…\])?(?:(?:reg|wire|logic|signed)\s+)*(\w+)\s*$`。
/// 交回（端口名, Option<(msb,lsb)>）；宽度组「先试有再试无」＝`(?:…)?` 的回溯序。
fn port_item_main(chars: &[char]) -> Option<(String, Option<(String, String)>)> {
    let tail = |p: usize, cs: &[char]| -> Option<String> {
        let p = kw_type_run(cs, p);
        if p >= cs.len() || !is_word_main(cs[p]) {
            return None;
        }
        let from = p;
        let mut q = p;
        while q < cs.len() && is_word_main(cs[q]) {
            q += 1;
        }
        let name = chars_str(cs, from, q);
        if skip_js_spaces(cs, q) == cs.len() {
            Some(name)
        } else {
            None
        }
    };
    let p0 = kw_type_run(chars, 0);
    if let Some((msb, lsb, pw)) = width_group_at(chars, p0) {
        if let Some(n) = tail(pw, chars) {
            return Some((n, Some((msb, lsb))));
        }
    }
    tail(p0, chars).map(|n| (n, None))
}

/// `parseModulePorts` 镜像：`/^\s*module\s+(\w+)\s*(?:#\s*\([^)]*(?:\([^)]*\)[^)]*)*\)\s*)?(?:\(([\s\S]*?)\)\s*)?;/gm`
/// （参数组一层内嵌＝depth 计到 2 即弃；端口括号组**可选**＝无端口模块在场零端口〔2026-11-07 对齐 TS〕；
/// 端口段＝第一颗「`)` 后 `\s*;`」之前）。ANSI 方向切段
/// （`\b(input|output|inout)\b` 大小写不敏感），段内逗号逐项收（项尾是名）。
/// Map 语义＝同名后写赢；非 ANSI（头里没有方向词）⇒ 那颗模块 ports＝空（现行为如实钉）。
pub(crate) fn parse_module_ports(src: &str) -> std::collections::HashMap<String, Vec<MainPort>> {
    let chars: Vec<char> = src.chars().collect();
    let mut map: std::collections::HashMap<String, Vec<MainPort>> =
        std::collections::HashMap::new();
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == 'm'
            && i + 6 <= chars.len()
            && chars_str(&chars, i, i + 6) == "module"
            && anchored_after_line_ws(&chars, i)
        {
            let head = (|| {
                let mut j = skip_js_spaces(&chars, i + 6);
                if j == i + 6 || j >= chars.len() || !is_word_main(chars[j]) {
                    return None;
                }
                let from = j;
                while j < chars.len() && is_word_main(chars[j]) {
                    j += 1;
                }
                let name = chars_str(&chars, from, j);
                j = skip_js_spaces(&chars, j);
                if j < chars.len() && chars[j] == '#' {
                    // P4-main：# 组一层内嵌（与 TS/inst_heads 同判据）——`#(parameter D=(1+2))` 那族
                    // 旧「到第一颗 `)` 止」让整颗模块的端口表静默蒸发（实证：ports keys 直接缺）。
                    let k = skip_js_spaces(&chars, j + 1);
                    let mut ok = false;
                    if k < chars.len() && chars[k] == '(' {
                        let mut m = k + 1;
                        let mut depth = 1i32;
                        let mut closed = false;
                        while m < chars.len() {
                            match chars[m] {
                                '(' => {
                                    depth += 1;
                                    if depth > 2 {
                                        break;
                                    }
                                    m += 1;
                                }
                                ')' => {
                                    depth -= 1;
                                    m += 1;
                                    if depth == 0 {
                                        closed = true;
                                        break;
                                    }
                                }
                                _ => m += 1,
                            }
                        }
                        if closed {
                            j = skip_js_spaces(&chars, m);
                            ok = true;
                        }
                    }
                    if !ok {
                        return None;
                    }
                }
                // 2026-11-07 对齐 TS（同根 P1 两壳同修）：端口括号组**可选**——无端口模块
                // `module adder; endmodule`（合法 Verilog）旧形到这里硬要 `(`，整颗定义蒸发
                // ⇒ validateModuleInterfaces 假阳性「模块未定义」拦死整类设计。现收零端口在场
                // （parity 夹具现读 `"adder": []`——空端口段照样进 Map，⛔ 丢颗）。
                if j < chars.len() && chars[j] == ';' {
                    return Some((name, j, j, j + 1));
                }
                if j >= chars.len() || chars[j] != '(' {
                    return None;
                }
                let open = j + 1;
                let mut close = open;
                loop {
                    while close < chars.len() && chars[close] != ')' {
                        close += 1;
                    }
                    if close >= chars.len() {
                        return None;
                    }
                    let m = skip_js_spaces(&chars, close + 1);
                    if m < chars.len() && chars[m] == ';' {
                        return Some((name, open, close, m + 1));
                    }
                    close += 1;
                }
            })();
            if let Some((name, open, close, end)) = head {
                let pl = &chars[open..close];
                // 方向切段：段从上一颗方向词尾到下一颗方向词头（首词之前的段丢弃＝curDir null 语义）
                let mut segs: Vec<(&'static str, usize, usize)> = Vec::new();
                let mut cur: Option<&'static str> = None;
                let mut seg_end = 0usize;
                let mut p = 0usize;
                while p < pl.len() {
                    let mut hit: Option<&'static str> = None;
                    for kw in ["input", "output", "inout"] {
                        if p + kw.len() <= pl.len()
                            && chars_str(pl, p, p + kw.len()).eq_ignore_ascii_case(kw)
                        {
                            let before_ok = p == 0 || !is_word_main(pl[p - 1]);
                            let after_ok =
                                p + kw.len() >= pl.len() || !is_word_main(pl[p + kw.len()]);
                            if before_ok && after_ok {
                                hit = Some(kw);
                                break;
                            }
                        }
                    }
                    if let Some(d) = hit {
                        if let Some(prev) = cur {
                            segs.push((prev, seg_end, p));
                        }
                        cur = Some(d);
                        seg_end = p + d.len();
                        p += d.len();
                        continue;
                    }
                    p += 1;
                }
                if let Some(prev) = cur {
                    segs.push((prev, seg_end, pl.len()));
                }
                let mut ports: Vec<MainPort> = Vec::new();
                for (dir, from, to) in segs {
                    let mut s = from;
                    for k in from..=to {
                        if k == to || pl[k] == ',' {
                            let item_raw = chars_str(pl, s, k);
                            let item = item_raw.trim_matches(|c| is_js_space(c));
                            if !item.is_empty() {
                                let ichars: Vec<char> = item.chars().collect();
                                if let Some((pname, w)) = port_item_main(&ichars) {
                                    let width = match &w {
                                        Some((a, b)) => match (js_parse_int(a), js_parse_int(b)) {
                                            (Some(x), Some(y)) => (x - y).abs() + 1,
                                            _ => 1,
                                        },
                                        None => 1,
                                    };
                                    ports.push(MainPort {
                                        name: pname,
                                        direction: dir,
                                        width,
                                        is_signed: item.to_lowercase().contains("signed"),
                                    });
                                }
                            }
                            s = k + 1;
                        }
                    }
                }
                map.insert(name, ports); // Map.set＝后写赢（重复定义案钉在夹具里）
                i = end;
                continue;
            }
        }
        i += 1;
    }
    map
}

/// main 侧例化读数（`InstanceInfo` 镜像；ports＝（端口名, 连接表达式）保序）。
pub(crate) struct MainInst {
    pub(crate) instance_name: String,
    pub(crate) module_name: String,
    pub(crate) ports: Vec<(String, String)>,
    pub(crate) line_number: usize,
}

/// `parseInstantiations` 镜像：折叠带图文本上 `(\w+)\s+(?:#\s*\(…\)\s+)?(\w+)\s*\(([\s\S]*?)\)\s*;`
/// （端口段＝第一颗「`)` 后 `\s*;`」之前；head 各候选按回溯序逐条试到段尾成立）。端口连接
/// `/\.(\w+)\s*\(\s*/g` 锚＋**配对括号**深度扫；⚠ exec 续扫点＝**锚尾**（不是配对闭包）——
/// `.a(.b(x))` 里 `.b(` 也是下一颗锚（现行语义照钉）。行号＝`srcIdx[match.index]` 折回原源数 `\n`。
pub(crate) fn parse_instantiations(src: &str) -> Vec<MainInst> {
    let defined = parse_verilog_modules_main(src);
    let (cleaned, src_idx) = clean_verilog_with_map(src);
    let chars: Vec<char> = cleaned.chars().collect();
    // N13（02-host-rust）：行号折叠改**游标**——match 按扫描序单调前进（i 只前推、src_idx 逐格
    // 递增 ⇒ src_pos 单调不减）⇒ 一根 chars 迭代器摊平 O(n) 折完所有行号，⛔ 为数换行再持第二份
    // 整源 Vec<char>（res.parseFile 解析期两份 8B/字符同持＝内存放大那半颗）。折法与 line_at_chars
    // 同语义：1 起行、数 `\n`、越界数完全源即止。
    let mut src_chars = src.chars();
    let mut src_at = 0usize; // 游标已折过的原源字符数
    let mut src_line = 1usize; // 游标所在行号
    let mut out: Vec<MainInst> = Vec::new();
    let mut i = 0usize;
    while i < chars.len() {
        if !is_word_main(chars[i]) {
            i += 1;
            continue;
        }
        let head_from = i;
        let heads = inst_heads_main(&chars, i);
        let mut matched = false;
        for (module, inst, open) in heads {
            // 端口段：第一颗「`)` 后 `\s*;`」
            let mut close = open;
            let end = loop {
                while close < chars.len() && chars[close] != ')' {
                    close += 1;
                }
                if close >= chars.len() {
                    break None;
                }
                let m = skip_js_spaces(&chars, close + 1);
                if m < chars.len() && chars[m] == ';' {
                    break Some((close, m + 1));
                }
                close += 1;
            };
            let Some((pl_end, match_end)) = end else {
                continue;
            }; // 这条 head 走不通＝回溯下一条（正则同序）
            matched = true;
            i = match_end; // exec 续扫点＝整颗末尾——**无论护栏中否**
            let ml = module.to_lowercase();
            if VERILOG_INSTANTIATIONS_PRIMITIVES.contains(&ml.as_str())
                || defined.iter().any(|d| *d == module)
            {
                break;
            }
            // 端口连接：锚 `/\.(\w+)\s*\(\s*/`＋深度扫配对 `)`；续扫自锚尾
            let pl = &chars[open..pl_end];
            let mut ports: Vec<(String, String)> = Vec::new();
            let mut q = 0usize;
            while q < pl.len() {
                if pl[q] == '.' && q + 1 < pl.len() && is_word_main(pl[q + 1]) {
                    let from = q + 1;
                    let mut j = from;
                    while j < pl.len() && is_word_main(pl[j]) {
                        j += 1;
                    }
                    let pname = chars_str(pl, from, j);
                    j = skip_js_spaces(pl, j);
                    if j < pl.len() && pl[j] == '(' {
                        let start = skip_js_spaces(pl, j + 1);
                        let mut depth = 1i32;
                        let mut e = start;
                        while e < pl.len() && depth > 0 {
                            if pl[e] == '(' {
                                depth += 1;
                            } else if pl[e] == ')' {
                                depth -= 1;
                            }
                            e += 1;
                        }
                        // slice(startIdx, endIdx-1)：正常闭合＝丢那颗 `)`；未闭合＝丢末字符（TS 同形）
                        let expr_end = if e > start { e - 1 } else { start };
                        let expr = chars_str(pl, start, expr_end);
                        ports.push((pname, expr.trim_matches(|c| is_js_space(c)).to_string()));
                        q = start; // exec 续扫＝锚尾（⚠ 不是配对闭包——嵌套里的 `.b(` 也是下一颗锚）
                        continue;
                    }
                }
                q += 1;
            }
            // 行号：match.index＝**head 起点**（i 已推到 match_end——用进入时的那一格；`?? 0` 兜底同 TS）。
            // 游标只前推（src_pos 随扫描序单调不减）＝与 line_at_chars 同语义的整段折行。
            let src_pos = src_idx.get(head_from).copied().unwrap_or(0);
            while src_at < src_pos {
                match src_chars.next() {
                    Some('\n') => {
                        src_line += 1;
                        src_at += 1;
                    }
                    Some(_) => src_at += 1,
                    None => break, // 越界＝len 界（数完全源为止，行号停在全源行数）
                }
            }
            let line = src_line;
            out.push(MainInst {
                instance_name: inst,
                module_name: module,
                ports,
                line_number: line,
            });
            break;
        }
        if !matched {
            i += 1;
        }
    }
    out
}

// ──────────────────── graph.read 内核镜像（`shared/graphModel.ts`）────────────────────
// 语义正本在 TS 那颗；这里逐颗镜像（静态词表/嵌图推导/并查集/钉名优先级/帽与截断）。
// 成对判据＝`shared/graphReadFixtures.json`＋`tests/golden/graph-read/*.djs`
//（cargo `graph_read_fixture_parity` × vitest `graphModel.test.ts` 各吃一遍——改一边不改另一边＝两头各红一头）。
// ⚠ 两颗引擎差在册：Rust 侧 serde_json 对象键序＝字母序（JSON 字节数与键序无关⇒帽判决同）；
//    字符串排序＝UTF-8 字节序（TS＝UTF-16 码元序，BMP 内一致）。

/// `bitsOf`：`Number(c.bits) > 0 ? Number(c.bits) : 1`（JS Number 折叠含数字串/布尔/null 语义）。
fn graph_bits_of(c: &Value) -> i64 {
    let n = js_num(c.get("bits").cloned().unwrap_or(Value::Null));
    if n > 0.0 {
        n as i64
    } else {
        1
    }
}

/// JS `Number(x)` 的最小镜像（只喂 `>`/`floor` 判据）：数字串折、true=1、null/缺席=0、其它=NaN。
fn js_num(v: Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => s.trim().parse::<f64>().unwrap_or(f64::NAN),
        Value::Bool(b) => {
            if b {
                1.0
            } else {
                0.0
            }
        }
        Value::Null => 0.0,
        _ => f64::NAN,
    }
}

fn gstr(v: Option<&Value>) -> String {
    match v {
        Some(x) => str_of(x),
        None => String::new(),
    }
}

/// 静态端口词表（`staticPorts` 镜像）：None＝词表外/动态支。(name, dir, bits)
/// 覆盖面/端口序/位宽缺省逐字镜像 shared/graphModel.ts::staticPorts（§4 词表扩展版——
/// 沙盒元件库全集：沙盒存盘不归一化类型名，落什么读什么）。设计约束：graph.drc 的 known
/// 判据拿裸 {type} 探针调这里 ⇒ 每个分支只凭 type 缺省就能出非 null 表。
///
/// C5·R517：端口表行数帽（n 元门扇入/Mux 行数的**建造期**上限，4096）——与
/// shared/graphModel.ts::GRAPH_PORT_ROWS_CAP 同值两翼。原先自认「回包 64KB 帽负责带
/// flag 截断」是假的：那顶帽在端口表建成之后才量（graphReadReply），垃圾档（inputs=1e9、
/// sel=63 → 2^63 行）在建造期就烧穿。帽只咬垃圾档（真实 Mux sel ≤12）。
const GRAPH_PORT_ROWS_CAP: i64 = 4096;
fn graph_static_ports(c: &Value) -> Option<Vec<(String, &'static str, i64)>> {
    let t = gstr(c.get("type"));
    let b = graph_bits_of(c);
    /// 正整数兜底：参数丢/写坏退 dflt（⛔ NaN 进表——下游拿 bits 参与位宽比对）。
    fn pos(v: Option<&Value>, dflt: i64) -> i64 {
        let n = js_num(v.cloned().unwrap_or(Value::Null)).floor();
        if n.is_finite() && n > 0.0 {
            n as i64
        } else {
            dflt
        }
    }
    /// bits 对象子键（Mux/Arith/FSM 的 bits 是对象，graph_bits_of 只认数字）：写坏退 dflt。
    let bk = |key: &str, dflt: i64| -> i64 {
        match c.get("bits").and_then(|x| x.get(key)) {
            Some(v) => pos(Some(v), dflt),
            None => dflt,
        }
    };
    /// 键在场检查（上游 `'x' in polarity` 族：值 0/1 都发端口，只看 presence）。
    let has = |o: Option<&Value>, k: &str| -> bool {
        o.and_then(|x| x.as_object())
            .map(|m| m.contains_key(k))
            .unwrap_or(false)
    };
    let pol = c.get("polarity");
    match t.as_str() {
        // —— IO 引脚与交互终端（io.mjs）：Button/NumEntry≡Input、Lamp/NumDisplay≡Output；
        //    Display7 恒 in 口、bits 缺省 8；Clock 端口硬编码恒 1 位（存盘 bits 不参与端口位宽）——
        "Input" | "Button" | "NumEntry" => Some(vec![("out".into(), "out", b)]),
        "Output" | "Lamp" | "NumDisplay" => Some(vec![("in".into(), "in", b)]),
        "Display7" => Some(vec![("in".into(), "in", pos(c.get("bits"), 8))]),
        "Clock" => Some(vec![("out".into(), "out", 1)]),
        "Constant" => {
            // io.mjs：位数＝常量串长度（构造期定端口；UTF-16 码元数＝JS .length）
            let s = c.get("constant").and_then(|v| v.as_str()).unwrap_or("");
            let bits = if s.is_empty() {
                b
            } else {
                s.encode_utf16().count() as i64
            };
            Some(vec![("out".into(), "out", bits)])
        }
        "Not" => Some(vec![("in".into(), "in", b), ("out".into(), "out", b)]),
        "And" | "Or" | "Xor" | "Nand" | "Nor" | "Xnor" => {
            // C5·R517：扇入吃建造期行数帽——inputs=1e9 的垃圾档原先直进循环（烧资源）。
            let ni = js_num(c.get("inputs").cloned().unwrap_or(Value::Null));
            let n = if ni > 0.0 {
                (ni.floor() as i64).min(GRAPH_PORT_ROWS_CAP)
            } else {
                2
            };
            let mut ps: Vec<(String, &'static str, i64)> =
                (1..=n).map(|i| (format!("in{i}"), "in", b)).collect();
            ps.push(("out".into(), "out", b));
            Some(ps)
        }
        "Dff" => {
            // dff.mjs：序＝in（no_data 时去）→out→ain+aload→clk→set→clr→srst→arst→en；
            // polarity 键 presence 发口（值 0/1 只影响有效电平）；polarity 缺省 ⇒ 素 Dff＝in/out 两口
            // （透明锁存形态，黄金档 reg_chain/dff_loop 就是这形态）。
            let mut ps: Vec<(String, &'static str, i64)> = Vec::new();
            if !js_truthy(c.get("no_data").unwrap_or(&Value::Null)) {
                ps.push(("in".into(), "in", b));
            }
            ps.push(("out".into(), "out", b));
            if has(pol, "aload") {
                ps.push(("ain".into(), "in", b));
                ps.push(("aload".into(), "in", 1));
            }
            if has(pol, "clock") {
                ps.push(("clk".into(), "in", 1));
            }
            if has(pol, "set") {
                ps.push(("set".into(), "in", b));
            }
            if has(pol, "clr") {
                ps.push(("clr".into(), "in", b));
            }
            if has(pol, "srst") {
                ps.push(("srst".into(), "in", 1));
            }
            if has(pol, "arst") {
                ps.push(("arst".into(), "in", 1));
            }
            if has(pol, "enable") {
                ps.push(("en".into(), "in", 1));
            }
            Some(ps)
        }
        "Mux" | "Mux1Hot" | "MuxSparse" => {
            // mux.mjs：序＝sel→out→in0..inN（out 在 ins 前）；行数：Mux=2^sel（⛔ 位移掩码静默错数）、
            // Mux1Hot=sel+1、MuxSparse=inputs.length＋(default_input?1:0)。
            // ⛔ 帽（C5·R517）：行数在建造期吃 GRAPH_PORT_ROWS_CAP（4096）——原先自认
            // 「回包 64KB 帽负责带 flag 截断」是假的：那顶帽在端口表建成之后才量
            // （graphReadReply），超巨 sel/inputs 在建造期就烧穿（两壳同形）。帽只咬垃圾档
            // （真实 Mux sel ≤12）；截断后由回包帽带 truncated 旗兜底，⛔ 冒充全表。
            let selw = bk("sel", 1);
            let inw = bk("in", 1);
            let rows: i64 = (match t.as_str() {
                "Mux" => 2i64
                    .checked_pow(selw.clamp(0, 63) as u32)
                    .unwrap_or(i64::MAX),
                "Mux1Hot" => selw.saturating_add(1),
                _ => {
                    c.get("inputs")
                        .and_then(|v| v.as_array())
                        .map(|a| a.len() as i64)
                        .unwrap_or(0)
                        + if js_truthy(c.get("default_input").unwrap_or(&Value::Null)) {
                            1
                        } else {
                            0
                        }
                }
            })
            .min(GRAPH_PORT_ROWS_CAP);
            let mut ps: Vec<(String, &'static str, i64)> =
                vec![("sel".into(), "in", selw), ("out".into(), "out", inw)];
            for i in 0..rows {
                ps.push((format!("in{i}"), "in", inw));
            }
            Some(ps)
        }
        // —— 算术（arith.mjs）：Arith11 族 bits={in,out}；Arith21/Shift 族 bits={in1,in2,out} ——
        "Negation" | "UnaryPlus" => Some(vec![
            ("in".into(), "in", bk("in", b)),
            ("out".into(), "out", bk("out", b)),
        ]),
        "Addition" | "Subtraction" | "Multiplication" | "Division" | "Modulo" | "Power"
        | "ShiftLeft" | "ShiftRight" => Some(vec![
            ("in1".into(), "in", bk("in1", b)),
            ("in2".into(), "in", bk("in2", b)),
            ("out".into(), "out", bk("out", b)),
        ]),
        "Eq" | "Ne" | "Lt" | "Le" | "Gt" | "Ge" => Some(vec![
            // 比较器 bits={in1,in2}（等宽）、out 恒 1 位
            ("in1".into(), "in", bk("in1", b)),
            ("in2".into(), "in", bk("in2", b)),
            ("out".into(), "out", 1),
        ]),
        "AndReduce" | "NandReduce" | "OrReduce" | "NorReduce" | "XorReduce" | "XnorReduce" => {
            Some(vec![("in".into(), "in", b), ("out".into(), "out", 1)])
        } // gates.mjs：归约门 in(bits)/out(1)
        "Repeater" => Some(vec![("in".into(), "in", b), ("out".into(), "out", b)]), // gates.mjs：Gate11 同宽直通
        "ZeroExtend" | "SignExtend" => {
            // bus.mjs：BitExtend in=extend.input、out=extend.output（缺省 {input:1,output:1}）
            let ex = c.get("extend");
            Some(vec![
                ("in".into(), "in", pos(ex.and_then(|x| x.get("input")), 1)),
                (
                    "out".into(),
                    "out",
                    pos(ex.and_then(|x| x.get("output")), 1),
                ),
            ])
        }
        "BusSlice" => {
            // bus.mjs：in=slice.total、out=slice.count（缺省 {first:0,count:1,total:2}）
            let sl = c.get("slice");
            Some(vec![
                ("in".into(), "in", pos(sl.and_then(|x| x.get("total")), 2)),
                ("out".into(), "out", pos(sl.and_then(|x| x.get("count")), 1)),
            ])
        }
        "BusGroup" | "BusUngroup" => {
            // bus.mjs：BusRegroup 按 groups 逐组发 in0../out0..，再发合线对端（Σ 位宽）；
            // groups 两形（normalizeGroups 镜像）：「[下标,位宽] 对」数组（旧存档）取位宽／普通数组 Number 折叠；缺省 [1]。
            let gp = |n: f64, dflt: i64| -> i64 {
                let f = n.floor();
                if f.is_finite() && f > 0.0 {
                    f as i64
                } else {
                    dflt
                }
            };
            let gs: Vec<f64> = match c.get("groups").and_then(|g| g.as_array()) {
                Some(arr) if !arr.is_empty() && arr.iter().all(|e| matches!(e.as_array(),
                    Some(a) if a.len() == 2 && js_num(a.get(1).cloned().unwrap_or(Value::Null)).is_finite())) =>
                    arr.iter().map(|e| js_num(e.as_array().unwrap().get(1).cloned().unwrap_or(Value::Null))).collect(),
                Some(arr) => arr.iter().map(|e| js_num(e.clone())).collect(),
                None => vec![1.0],
            };
            let side = if t == "BusGroup" { "in" } else { "out" };
            let mut sum: f64 = 0.0;
            let mut ps: Vec<(String, &'static str, i64)> = Vec::new();
            for (i, w) in gs.iter().enumerate() {
                let bw = gp(*w, 1);
                sum += bw as f64;
                ps.push((format!("{side}{i}"), side, bw));
            }
            let other = if side == "in" { "out" } else { "in" };
            ps.push((other.to_string(), other, gp(sum, gs.len() as i64)));
            Some(ps)
        }
        "Memory" => {
            // memory.mjs：rd 先 wr 后、口名 rd0/wr0 起；可选口看键 presence（*_polarity 在不在）。
            // rd 口序＝addr→data→srst→arst→en→clk；wr 口序＝data→addr→en(no_bit_enable?1:字宽)→clk。
            let w = pos(c.get("bits"), 1);
            let aw = pos(c.get("abits"), 1);
            let mut ps: Vec<(String, &'static str, i64)> = Vec::new();
            for (i, p) in c
                .get("rdports")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .iter()
                .enumerate()
            {
                let n = format!("rd{i}");
                ps.push((format!("{n}addr"), "in", aw));
                ps.push((format!("{n}data"), "out", w));
                if has(Some(p), "srst_polarity") {
                    ps.push((format!("{n}srst"), "in", 1));
                }
                if has(Some(p), "arst_polarity") {
                    ps.push((format!("{n}arst"), "in", 1));
                }
                if has(Some(p), "enable_polarity") {
                    ps.push((format!("{n}en"), "in", 1));
                }
                if has(Some(p), "clock_polarity") {
                    ps.push((format!("{n}clk"), "in", 1));
                }
            }
            for (i, p) in c
                .get("wrports")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .iter()
                .enumerate()
            {
                let n = format!("wr{i}");
                ps.push((format!("{n}data"), "in", w));
                ps.push((format!("{n}addr"), "in", aw));
                if has(Some(p), "enable_polarity") {
                    ps.push((
                        format!("{n}en"),
                        "in",
                        if has(Some(p), "no_bit_enable") { 1 } else { w },
                    ));
                }
                if has(Some(p), "clock_polarity") {
                    ps.push((format!("{n}clk"), "in", 1));
                }
            }
            Some(ps)
        }
        "FSM" => Some(vec![
            // fsm.mjs：固定四口 in(bits.in)/clk(1)/arst(1)/out(bits.out)——arst 无条件（polarity.arst 可缺）
            ("in".into(), "in", bk("in", 1)),
            ("clk".into(), "in", 1),
            ("arst".into(), "in", 1),
            ("out".into(), "out", bk("out", 1)),
        ]),
        "Annotation" => Some(vec![]), // 词表内的纯注释盒＝空端口（⛔ 进 unknownPorts）
        _ => None,
    }
}

/// IO 排序尺（`sortedIO` 镜像）：order → y → x。
fn graph_sorted_io(mut arr: Vec<Value>) -> Vec<Value> {
    let num = |c: &Value, k: &str| js_num(c.get(k).cloned().unwrap_or(Value::Null));
    arr.sort_by(|a, b| {
        let key = |c: &Value| {
            (
                num(c, "order"),
                num(&c.get("position").cloned().unwrap_or(Value::Null), "y"),
                num(&c.get("position").cloned().unwrap_or(Value::Null), "x"),
            )
        };
        let (ka, kb) = (key(a), key(b));
        // JS 的 `-` 比较：NaN 归 0（`Number(x) || 0`）
        let z = |v: f64| if v.is_nan() { 0.0 } else { v };
        z(ka.0)
            .partial_cmp(&z(kb.0))
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(
                z(ka.1)
                    .partial_cmp(&z(kb.1))
                    .unwrap_or(std::cmp::Ordering::Equal),
            )
            .then(
                z(ka.2)
                    .partial_cmp(&z(kb.2))
                    .unwrap_or(std::cmp::Ordering::Equal),
            )
    });
    arr
}

/// `subcircuitPorts` 镜像：嵌图 IO（sortedIO 序）→ 实例端口（内 Input＝in、内 Output＝out）；
/// 无名内层 IO 跳过（连线按名寻址⛔ 可达＝djsVerilog 同款）；全跳光/嵌图缺 ⇒ None（unknownPorts）。
fn graph_subcircuit_ports(c: &Value) -> Option<Vec<(String, &'static str, i64)>> {
    let inner = c
        .get("subcircuitGraph")
        .and_then(|g| g.get("cells"))
        .and_then(|x| x.as_array())?;
    if inner.is_empty() {
        return None;
    }
    let ios: Vec<Value> = inner
        .iter()
        .filter(|n| {
            let t = gstr(n.get("type"));
            t == "Input" || t == "Output"
        })
        .cloned()
        .collect();
    let mut out: Vec<(String, &'static str, i64)> = Vec::new();
    for p in graph_sorted_io(ios) {
        let name = gstr(p.get("net")).trim().to_string();
        if name.is_empty() {
            continue;
        }
        out.push((
            name,
            if gstr(p.get("type")) == "Input" {
                "in"
            } else {
                "out"
            },
            graph_bits_of(&p),
        ));
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

/// 并查集（djsVerilog 同款分组语义；根选取⛔ 影响分组结果）。
struct GraphUnion {
    parent: std::collections::HashMap<String, String>,
}
impl GraphUnion {
    fn find(&mut self, k: &str) -> String {
        if !self.parent.contains_key(k) {
            self.parent.insert(k.to_string(), k.to_string());
            return k.to_string();
        }
        let mut r = k.to_string();
        while self.parent.get(&r).unwrap() != &r {
            r = self.parent.get(&r).unwrap().clone();
        }
        let mut c = k.to_string();
        while self.parent.get(&c).unwrap() != &r {
            let n = self.parent.get(&c).unwrap().clone();
            self.parent.insert(c, n.clone());
            c = n;
        }
        r
    }
    fn union(&mut self, a: &str, b: &str) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent.insert(ra, rb);
        }
    }
}

/// graph.read 的帽/实参拒单（arm 折信封：TooLarge→TOO_LARGE、BadArgs→BAD_ARGS）。
#[derive(Debug)]
pub(crate) enum GraphFail {
    TooLarge(String),
    BadArgs(String),
}

/// `flatten` 镜像：none/shallow/full 三档平图化。
/// 交回（devices＝id 已按 chain 前缀, links＝full 时端点已前缀, subs, unknown, portsById）。
#[allow(clippy::type_complexity)]
fn graph_flatten(
    cells: &[Value],
    expand: &str,
) -> Result<
    (
        Vec<Value>,
        Vec<Value>,
        Vec<(String, String, String)>,
        Vec<String>,
        std::collections::HashMap<String, Vec<(String, &'static str, i64)>>,
    ),
    GraphFail,
> {
    const CELL_CAP: usize = 20000;
    const LINK_CAP: usize = 40000;
    let mut devices: Vec<Value> = Vec::new();
    let mut links: Vec<Value> = Vec::new();
    let mut subs: Vec<(String, String, String)> = Vec::new();
    let mut unknown: Vec<String> = Vec::new();
    let mut ports_by_id: std::collections::HashMap<String, Vec<(String, &'static str, i64)>> =
        std::collections::HashMap::new();

    fn walk<'a>(
        list: &'a [Value],
        chain: &str,
        devices: &mut Vec<Value>,
        links: &mut Vec<Value>,
        subs: &mut Vec<(String, String, String)>,
        unknown: &mut Vec<String>,
        ports_by_id: &mut std::collections::HashMap<String, Vec<(String, &'static str, i64)>>,
        expand: &str,
    ) -> Result<(), GraphFail> {
        for c in list {
            if !c.is_object() {
                continue;
            }
            if c.get("isLink").map(|v| js_truthy(v)).unwrap_or(false) {
                // 内层连线端点 id 同步前缀（⛔ 原样进平图＝内层 id 撞顶层/悬空——two_level full 案钉）
                if chain.is_empty() {
                    links.push(c.clone());
                } else {
                    let pre = |e: Option<&Value>| -> Value {
                        match e {
                            Some(v) if v.is_object() && v.get("id").is_some() => {
                                let mut o = v.clone();
                                o.as_object_mut().unwrap().insert(
                                    "id".into(),
                                    json!(format!("{chain}/{}", gstr(v.get("id")))),
                                );
                                o
                            }
                            _ => e.cloned().unwrap_or(Value::Null),
                        }
                    };
                    let mut lc = c.clone();
                    lc.as_object_mut()
                        .unwrap()
                        .insert("source".into(), pre(c.get("source")));
                    lc.as_object_mut()
                        .unwrap()
                        .insert("target".into(), pre(c.get("target")));
                    links.push(lc);
                }
                continue;
            }
            let raw_id = gstr(c.get("id"));
            let id = if chain.is_empty() {
                raw_id
            } else {
                format!("{chain}/{raw_id}")
            };
            let rec = if chain.is_empty() {
                c.clone()
            } else {
                let mut r = c.clone();
                r.as_object_mut()
                    .unwrap()
                    .insert("id".into(), json!(id.clone()));
                r
            };
            devices.push(rec);
            if gstr(c.get("type")) == "Subcircuit" {
                let ct = gstr(c.get("celltype")).trim().to_string();
                subs.push((id.clone(), ct, id.clone()));
                if expand == "none" {
                    unknown.push(id);
                    continue;
                }
                match graph_subcircuit_ports(c) {
                    Some(sp) => {
                        ports_by_id.insert(id.clone(), sp);
                    }
                    None => unknown.push(id.clone()),
                }
                if expand == "full" && ports_by_id.contains_key(&id) {
                    let inner = c
                        .get("subcircuitGraph")
                        .and_then(|g| g.get("cells"))
                        .and_then(|x| x.as_array())
                        .cloned()
                        .unwrap_or_default();
                    walk(
                        &inner,
                        &id,
                        devices,
                        links,
                        subs,
                        unknown,
                        ports_by_id,
                        expand,
                    )?;
                    if devices.len() + links.len() > CELL_CAP + LINK_CAP {
                        return Err(GraphFail::TooLarge(format!("图超帽：full 展开到「{id}」时总量破线（帽 cells {CELL_CAP}／links {LINK_CAP}）——不会拿截断冒充全图；换 shallow/none 或收敛工程")));
                    }
                }
                continue;
            }
            match graph_static_ports(c) {
                Some(sp) => {
                    ports_by_id.insert(id.clone(), sp);
                }
                None => unknown.push(id.clone()),
            }
        }
        Ok(())
    }
    walk(
        cells,
        "",
        &mut devices,
        &mut links,
        &mut subs,
        &mut unknown,
        &mut ports_by_id,
        expand,
    )?;
    Ok((devices, links, subs, unknown, ports_by_id))
}

/// `graphReadReply` 镜像的**模型层**：文本进、模型出（verdict 支也在内）；帽/词表外抛 GraphFail。
/// 图模型建造（**无回包帽**——分析族八臂吃这层）：解析 → 硬帽（CELL/LINK 超＝TOO_LARGE 如实拒）→
/// 并查集组网 → 全量 cells/nets/subcircuits/unknownPorts。`truncated` 恒 false＝**模型本体完整**
/// （裁定①：truncated 的语义＝「拿到的模型是否完整」——模型只有「完整」与「拒答」两态，⛔ 截模型）。
/// 64KB 回包帽是**回信形状**的事，只长在 `graph_read_reply` 那一层（2026-11-08 肥胖靶抓到的病：
/// 分析族曾吃截断后的回包——cone 千门链只见 4 颗照报 truncated:false／drc 5812 颗伪影 dead-link）。
pub(crate) fn graph_model_json(
    path: &str,
    bytes: usize,
    text: &str,
    expand_v: Option<&Value>,
) -> Result<Value, GraphFail> {
    const CELL_CAP: usize = 20000;
    const LINK_CAP: usize = 40000;
    let expand = match expand_v {
        None => "shallow".to_string(),
        Some(v) => {
            let s = gstr(Some(v));
            if !["none", "shallow", "full"].contains(&s.as_str()) {
                return Err(GraphFail::BadArgs(format!(
                    "graph.read 的 expand 词表外：{}（只认 none/shallow/full，缺省 shallow）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            s
        }
    };

    // R642：主闸 BOM 剥除——与本文件 5315/5649/5927 同形（trim_start '\u{feff}'）＋
    // JS 主闸 shared/graphModel.ts 同批修（双壳镜像）；带 BOM 的 .djs⛔ 假 PARSE_ERROR。
    let parsed: Value = match serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) {
        Ok(p) => p,
        Err(e) => {
            return Ok(json!({ "path": path, "verdict": "PARSE_ERROR",
            "hint": format!("JSON 解析失败：{}", e.to_string().chars().take(160).collect::<String>()) }))
        }
    };
    let cells = match parsed.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => {
            return Ok(
                json!({ "path": path, "verdict": "PARSE_ERROR", "hint": "顶层没有 cells 数组" }),
            )
        }
    };
    let raw_devices = cells
        .iter()
        .filter(|c| c.is_object() && !c.get("isLink").map(|v| js_truthy(v)).unwrap_or(false))
        .count();
    let raw_links = cells
        .iter()
        .filter(|c| c.is_object() && c.get("isLink").map(|v| js_truthy(v)).unwrap_or(false))
        .count();
    if raw_devices > CELL_CAP || raw_links > LINK_CAP {
        return Err(GraphFail::TooLarge(format!("图超帽：cells={raw_devices}／links={raw_links}（帽 {CELL_CAP}/{LINK_CAP}）——不会拿截断冒充全图；分批读或先精简")));
    }

    let (devices, links, subs, unknown, ports_by_id) = graph_flatten(&cells, &expand)?;
    if devices.len() > CELL_CAP || links.len() > LINK_CAP {
        return Err(GraphFail::TooLarge(format!(
            "图超帽（展开后）：cells={}／links={}（帽 {CELL_CAP}/{LINK_CAP}）",
            devices.len(),
            links.len()
        )));
    }

    // ── 并查集建 net（djsVerilog 同款：IO 恒登记＋连线端点登记＋优先钉名；keys_order 保插入序＝TS Map 语义） ──
    let key_of = |id: &str, port: &str| format!("{id}::{port}");
    let mut u = GraphUnion {
        parent: std::collections::HashMap::new(),
    };
    let mut keys_order: Vec<String> = Vec::new();
    let mut bits_by_key: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    let register = |k: String,
                    b: i64,
                    keys_order: &mut Vec<String>,
                    bits_by_key: &mut std::collections::HashMap<String, i64>| {
        if !bits_by_key.contains_key(&k) {
            keys_order.push(k.clone());
        }
        let cur = bits_by_key.get(&k).copied().unwrap_or(1);
        bits_by_key.insert(k, cur.max(b));
    };
    // ⚠ TS 的 IO 登记是「恒置 bitsOf」（⛔ max）而连线登记是 max-bump——两处语义不同，逐字镜像
    let io_devs: Vec<&Value> = devices
        .iter()
        .filter(|c| {
            let t = gstr(c.get("type"));
            t == "Input" || t == "Output"
        })
        .collect();
    for c in &io_devs {
        if c.get("id").is_none() {
            continue;
        }
        let port = if gstr(c.get("type")) == "Input" {
            "out"
        } else {
            "in"
        };
        let k = key_of(&gstr(c.get("id")), port);
        if !bits_by_key.contains_key(&k) {
            keys_order.push(k.clone());
        }
        bits_by_key.insert(k, graph_bits_of(c));
    }
    for lk in &links {
        let sid = gstr(lk.get("source").and_then(|s| s.get("id")));
        let sport = gstr(lk.get("source").and_then(|s| s.get("port")));
        let tid = gstr(lk.get("target").and_then(|t| t.get("id")));
        let tport = gstr(lk.get("target").and_then(|t| t.get("port")));
        if !sid.is_empty() && !tid.is_empty() && !sport.is_empty() && !tport.is_empty() {
            u.union(&key_of(&sid, &sport), &key_of(&tid, &tport));
        }
        let b = js_num(lk.get("bits").cloned().unwrap_or(Value::Null));
        let b = if b > 0.0 { b as i64 } else { 1 };
        if !sid.is_empty() && !sport.is_empty() {
            register(key_of(&sid, &sport), b, &mut keys_order, &mut bits_by_key);
        }
        if !tid.is_empty() && !tport.is_empty() {
            register(key_of(&tid, &tport), b, &mut keys_order, &mut bits_by_key);
        }
    }
    // full 搭桥：实例端口 ∪ 内层 IO 端口（电学上同一颗节点）
    if expand == "full" {
        for (inst, _ct, _chain) in &subs {
            if !ports_by_id.contains_key(inst) {
                continue;
            }
            let host = devices.iter().find(|d| gstr(d.get("id")) == *inst);
            let inner: Vec<Value> = host
                .and_then(|h| h.get("subcircuitGraph"))
                .and_then(|g| g.get("cells"))
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default();
            for p in &inner {
                let t = gstr(p.get("type"));
                if t != "Input" && t != "Output" {
                    continue;
                }
                let pn = gstr(p.get("net")).trim().to_string();
                if pn.is_empty() || p.get("id").is_none() {
                    continue;
                }
                let inner_key = key_of(
                    &format!("{inst}/{}", gstr(p.get("id"))),
                    if t == "Input" { "out" } else { "in" },
                );
                register(
                    inner_key.clone(),
                    graph_bits_of(p),
                    &mut keys_order,
                    &mut bits_by_key,
                );
                u.union(&key_of(inst, &pn), &inner_key);
            }
        }
    }

    // rootBits（首现序＝TS Map 插入序 ⇒ root_order 另记）
    let mut root_order: Vec<String> = Vec::new();
    let mut root_bits: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    for k in &keys_order {
        let r = u.find(k);
        if !root_bits.contains_key(&r) {
            root_order.push(r.clone());
        }
        let cur = root_bits.get(&r).copied().unwrap_or(1);
        root_bits.insert(r, cur.max(bits_by_key.get(k).copied().unwrap_or(1)));
    }
    // 钉名：顶层 IO（sortedIO）→ 内层 IO（遇序）→ 连线 netname → net_N
    let ident = |raw: &str| -> String {
        let mut s: String = raw
            .trim()
            .chars()
            .map(|c| if is_word_dollar(c) { c } else { '_' })
            .collect();
        if s.is_empty() {
            s = "net".to_string();
        }
        if s.starts_with(|c: char| c.is_ascii_digit()) {
            s = format!("n_{s}");
        }
        s
    };
    let pin_name = |c: &Value, fallback: &str| -> String {
        let n = gstr(c.get("net")).trim().to_string();
        if n.is_empty() {
            fallback.to_string()
        } else {
            n
        }
    };
    let mut root_name: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    let (mut auto_in, mut auto_out, mut auto_net) = (0i64, 0i64, 0i64);
    let name_group =
        |c: &Value,
         port: &str,
         nm: String,
         u: &mut GraphUnion,
         root_name: &mut std::collections::HashMap<String, String>| {
            if c.get("id").is_none() {
                return;
            }
            let r = u.find(&key_of(&gstr(c.get("id")), port));
            root_name.entry(r).or_insert_with(|| ident(&nm));
        };
    let top_ios: Vec<Value> = io_devs
        .iter()
        .filter(|c| !gstr(c.get("id")).contains('/'))
        .map(|c| (*c).clone())
        .collect();
    for c in graph_sorted_io(
        top_ios
            .iter()
            .filter(|c| gstr(c.get("type")) == "Input")
            .cloned()
            .collect(),
    ) {
        auto_in += 1;
        name_group(
            &c,
            "out",
            pin_name(&c, &format!("in{auto_in}")),
            &mut u,
            &mut root_name,
        );
    }
    for c in graph_sorted_io(
        top_ios
            .iter()
            .filter(|c| gstr(c.get("type")) == "Output")
            .cloned()
            .collect(),
    ) {
        auto_out += 1;
        name_group(
            &c,
            "in",
            pin_name(&c, &format!("out{auto_out}")),
            &mut u,
            &mut root_name,
        );
    }
    for c in io_devs.iter().filter(|c| gstr(c.get("id")).contains('/')) {
        if gstr(c.get("type")) == "Input" {
            auto_in += 1;
            name_group(
                c,
                "out",
                pin_name(c, &format!("in{auto_in}")),
                &mut u,
                &mut root_name,
            );
        } else {
            auto_out += 1;
            name_group(
                c,
                "in",
                pin_name(c, &format!("out{auto_out}")),
                &mut u,
                &mut root_name,
            );
        }
    }
    for lk in &links {
        let nn = gstr(lk.get("netname"));
        if nn.is_empty()
            || lk.get("source").and_then(|s| s.get("id")).is_none()
            || lk.get("source").and_then(|s| s.get("port")).is_none()
        {
            continue;
        }
        let r = u.find(&key_of(
            &gstr(lk.get("source").and_then(|s| s.get("id"))),
            &gstr(lk.get("source").and_then(|s| s.get("port"))),
        ));
        if !root_name.contains_key(&r) {
            root_name.insert(r, ident(&nn));
        }
    }
    for r in &root_order {
        if !root_name.contains_key(r) {
            auto_net += 1;
            root_name.insert(r.clone(), format!("net_{auto_net}"));
        }
    }

    let dir_of = |cell: &str, port: &str| -> Option<&'static str> {
        ports_by_id
            .get(cell)?
            .iter()
            .find(|p| p.0 == port)
            .map(|p| p.1)
    };
    let mut nets: Vec<Value> = Vec::new();
    let mut by_root: std::collections::HashMap<String, Vec<(String, String)>> =
        std::collections::HashMap::new();
    for k in &keys_order {
        let r = u.find(k);
        let mut it = k.splitn(2, "::");
        let (cell, port) = (
            it.next().unwrap_or("").to_string(),
            it.next().unwrap_or("").to_string(),
        );
        by_root.entry(r).or_default().push((cell, port));
    }
    for (r, members) in by_root {
        nets.push(json!({
            "name": root_name.get(&r).cloned().unwrap_or_default(),
            "bits": root_bits.get(&r).copied().unwrap_or(1),
            "members": members.iter().map(|(c, p)| json!({ "cell": c, "port": p })).collect::<Vec<Value>>(),
            "drivers": members.iter().filter(|(c, p)| dir_of(c, p) == Some("out")).map(|(c, p)| json!({ "cell": c, "port": p })).collect::<Vec<Value>>(),
        }));
    }
    nets.sort_by(|a, b| gstr(a.get("name")).cmp(&gstr(b.get("name"))));

    let cells_out: Vec<Value> = devices.iter().map(|c| json!({
        "id": gstr(c.get("id")),
        "type": gstr(c.get("type")),
        "celltype": if c.get("celltype").is_some() { json!(gstr(c.get("celltype"))) } else { Value::Null },
        "bits": graph_bits_of(c),
        "net": if c.get("net").is_some() { json!(gstr(c.get("net"))) } else { Value::Null },
        "label": if c.get("label").is_some() { json!(gstr(c.get("label"))) } else { Value::Null },
        "ports": ports_by_id.get(&gstr(c.get("id"))).cloned().unwrap_or_default().iter().map(|(n, d, b)| json!({ "name": n, "dir": d, "bits": b })).collect::<Vec<Value>>(),
    })).collect();

    let counts = (cells_out.len(), nets.len(), subs.len());
    // `total`＝顶层三段截前总颗数（**number**＝compile.hierarchy/project.doctor 同族——同名异型尺在册）；
    // 分段颗数进 note（截断时才说），⛔ 再塞一颗对象键。
    let total = json!(counts.0 + counts.1 + counts.2);
    let basis = json!({ "path": path, "bytes": bytes, "parser": "graphModel/1" });
    let mut out = json!({ "ok": true, "path": path, "bytes": bytes, "basis": basis });
    out.as_object_mut()
        .unwrap()
        .insert("cells".into(), json!(cells_out));
    out.as_object_mut()
        .unwrap()
        .insert("nets".into(), json!(nets));
    out.as_object_mut().unwrap().insert(
        "subcircuits".into(),
        json!(subs
            .iter()
            .map(|(i, ct, ch)| json!({ "instance": i, "celltype": ct, "chain": ch }))
            .collect::<Vec<Value>>()),
    );
    out.as_object_mut()
        .unwrap()
        .insert("unknownPorts".into(), json!(unknown));
    out.as_object_mut()
        .unwrap()
        .insert("total".into(), total.clone());
    out.as_object_mut()
        .unwrap()
        .insert("truncated".into(), json!(false));
    Ok(out)
}

/// `graph.read` 的回信形状：**完整模型**（`graph_model_json`）→ include 收键 → 回包帽 64KB
/// （截最长顶层数组折半留头，`truncated:true`＋note 报截前颗数）。模型不完整的情形不存在于这一层
/// ——硬帽在模型层就 TOO_LARGE 拒了；这里的截断只裁回信大小，模型本体完整。
pub(crate) fn graph_read_reply(
    path: &str,
    bytes: usize,
    text: &str,
    expand_v: Option<&Value>,
    include_v: Option<&Value>,
    sha256: &str,
) -> Result<Value, GraphFail> {
    const REPLY_CAP: usize = 65536;
    let include: Option<Vec<String>> = match include_v {
        None => None,
        Some(v) => {
            let arr = v.as_array();
            let ok = arr
                .map(|a| {
                    a.iter().all(|x| {
                        x.as_str()
                            .map(|s| ["cells", "nets", "ports"].contains(&s))
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false);
            if !ok {
                return Err(GraphFail::BadArgs(
                    "graph.read 的 include 只收 ('cells'|'nets'|'ports')[] 子集（不收串/散件）"
                        .to_string(),
                ));
            }
            Some(arr.unwrap().iter().map(|x| gstr(Some(x))).collect())
        }
    };
    let mut out = graph_model_json(path, bytes, text, expand_v)?;
    if let Some(basis) = out.get_mut("basis").and_then(Value::as_object_mut) {
        basis.insert("sha256".into(), json!(sha256));
    }
    if out.get("cells").and_then(|c| c.as_array()).is_none() {
        return Ok(out); // verdict 支透传（BAD_EXT/PARSE_ERROR 那族——没有 cells 可收）
    }
    let with_cells = include
        .as_ref()
        .map(|s| s.iter().any(|x| x == "cells"))
        .unwrap_or(true);
    let with_ports = include
        .as_ref()
        .map(|s| s.iter().any(|x| x == "ports"))
        .unwrap_or(true);
    if !with_cells {
        out.as_object_mut().unwrap().remove("cells");
    } else if !with_ports {
        let cs: Vec<Value> = out
            .get("cells")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|c| {
                let mut o = c.clone();
                o.as_object_mut().unwrap().remove("ports");
                o
            })
            .collect();
        out.as_object_mut()
            .unwrap()
            .insert("cells".into(), json!(cs));
    }
    let with_nets = include
        .as_ref()
        .map(|s| s.iter().any(|x| x == "nets"))
        .unwrap_or(true);
    if !with_nets {
        out.as_object_mut().unwrap().remove("nets");
    }
    let counts = (
        out.get("cells")
            .and_then(|v| v.as_array())
            .map(|a| a.len())
            .unwrap_or(0),
        out.get("nets")
            .and_then(|v| v.as_array())
            .map(|a| a.len())
            .unwrap_or(0),
        out.get("subcircuits")
            .and_then(|v| v.as_array())
            .map(|a| a.len())
            .unwrap_or(0),
        out.get("unknownPorts")
            .and_then(|v| v.as_array())
            .map(|a| a.len())
            .unwrap_or(0),
    );

    // 回包帽 64KB：截最长顶层数组折半留头（len>1 才候选），旗标/note 先进包再量
    let jlen = |v: &Value| serde_json::to_string(v).map(|s| s.len()).unwrap_or(0);
    if jlen(&out) > REPLY_CAP {
        out.as_object_mut()
            .unwrap()
            .insert("truncated".into(), json!(true));
        out.as_object_mut().unwrap().insert("note".into(), json!(format!(
            "按 64KB 帽截断（截前 cells={}/nets={}/subcircuits={}/unknownPorts={}——模型本体完整，裁的只是这颗回包；别把截断当全图，用 include/expand 收敛重打）",
            counts.0, counts.1, counts.2, counts.3)));
        loop {
            let mut best: Option<String> = None;
            let mut best_len = 0usize;
            for k in ["cells", "nets", "subcircuits", "unknownPorts"] {
                if let Some(a) = out.get(k).and_then(|v| v.as_array()) {
                    if a.len() > 1 && a.len() > best_len {
                        best_len = a.len();
                        best = Some(k.to_string());
                    }
                }
            }
            let Some(k) = best else { break };
            let arr = out.get_mut(&k).and_then(|v| v.as_array_mut()).unwrap();
            let keep = arr.len().div_ceil(2);
            arr.truncate(keep);
            if jlen(&out) <= REPLY_CAP {
                break;
            }
        }
    }
    Ok(out)
}

// ── graph.cone（P0-2 块A）── shared/graphAnalysis.ts 的逐颗镜像（成对判据＝graph_analysis_fixture_parity）──
/// readPortRef 镜像（cone/paths 共用）：{cell,port} 两颗端口级寻址。消息与 TS 正本逐字。
fn read_port_ref(x: Option<&Value>, label: &str) -> Result<(String, String), GraphFail> {
    let o = x.and_then(|v| v.as_object());
    let cell = o
        .and_then(|m| m.get("cell"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let port = o
        .and_then(|m| m.get("port"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if cell.is_empty() || port.is_empty() {
        return Err(GraphFail::BadArgs(format!("{label} 要 {{cell:string, port:string}} 两颗（端口级寻址——cell id 与端口名都在 graph.read 的 cells[].ports 里）")));
    }
    Ok((cell.to_string(), port.to_string()))
}

/// `graph.cone` 镜像：扇入/扇出锥（端口级 BFS）。图面由 **graph_model_json**（完整模型层）供——
/// ⛔ 吃 graph_read_reply 的回包层（64KB 截断体——2026-11-08 层拆前那颗病：千门链只见 4 颗照报
/// truncated:false；常驻判据＝`analysis_arms_eat_the_full_model_not_the_trimmed_reply`）。verdict 支原样透传。
/// stopAt/depth/budget/io 的断边语义与 TS 正本同一份（改一边不改另一边＝对拍红）。
pub(crate) fn graph_cone_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    let cross = args
        .get("crossHierarchy")
        .map(|v| js_truthy(v))
        .unwrap_or(false);
    let expand_v = if cross { Some(json!("full")) } else { None };
    let reply = graph_model_json(path, bytes, text, expand_v.as_ref())?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();

    // from / direction / depth / stopAt 参数判（消息与 TS 逐字）
    let from = read_port_ref(args.get("from"), "from")?;
    let direction = match args.get("direction") {
        None => "fanout".to_string(),
        Some(v) => {
            let s = gstr(Some(v));
            if s != "fanin" && s != "fanout" {
                return Err(GraphFail::BadArgs(format!(
                    "graph.cone 的 direction 只认 fanin/fanout（现读 {}）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            s
        }
    };
    let depth_cap: i64 = match args.get("depth") {
        None => i64::MAX,
        Some(v) => {
            let d = v.as_i64();
            let ok = d.map(|x| x >= 0 && x <= 64).unwrap_or(false)
                && v.as_f64().map(|f| f.fract() == 0.0).unwrap_or(false);
            if !ok {
                return Err(GraphFail::BadArgs(format!(
                    "graph.cone 的 depth 要是 0..64 的整数（现读 {}）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            d.unwrap()
        }
    };
    let stop_at = match args.get("stopAt") {
        None => "sequential".to_string(),
        Some(v) => {
            let s = gstr(Some(v));
            if !["sequential", "io", "none"].contains(&s.as_str()) {
                return Err(GraphFail::BadArgs(format!(
                    "graph.cone 的 stopAt 只认 sequential/io/none（现读 {}）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            s
        }
    };

    // from 端口得真在图上（⛔ 幻影起点跑出空锥冒充「无影响」）
    let mut known: std::collections::HashSet<String> = std::collections::HashSet::new();
    for c in &cells_v {
        let id = gstr(c.get("id"));
        for p in c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            known.insert(format!("{id}::{}", gstr(p.get("name"))));
        }
    }
    if !known.contains(&format!("{}::{}", from.0, from.1)) {
        return Err(GraphFail::BadArgs(format!("from 端口不在图上：{}::{}（cell id/端口名以 graph.read 的 cells[].ports 为准——词表外的 cell 在 unknownPorts 里如实列着）", from.0, from.1)));
    }

    // 端口级有向图邻接（正/逆两套；时序穿越单列）
    let mut net_out: std::collections::HashMap<String, Vec<(String, String, String)>> =
        std::collections::HashMap::new();
    let mut net_in: std::collections::HashMap<String, Vec<(String, String, String)>> =
        std::collections::HashMap::new();
    let mut through: std::collections::HashMap<String, Vec<(String, String)>> =
        std::collections::HashMap::new();
    let mut through_inv: std::collections::HashMap<String, Vec<(String, String)>> =
        std::collections::HashMap::new();
    let mut seq_through: std::collections::HashMap<String, Vec<(String, String)>> =
        std::collections::HashMap::new();
    let mut seq_through_inv: std::collections::HashMap<String, Vec<(String, String)>> =
        std::collections::HashMap::new();
    let mut cell_type: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    let mut net_of: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for c in &cells_v {
        let id = gstr(c.get("id"));
        let ty = gstr(c.get("type"));
        cell_type.insert(id.clone(), ty.clone());
        let seq = matches!(ty.as_str(), "Dff" | "Memory" | "FSM"); // SEQUENTIAL_TYPES（§4 词表扩展：时序原语全族）
        let ports = c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let ins: Vec<String> = ports
            .iter()
            .filter(|p| gstr(p.get("dir")) == "in")
            .map(|p| gstr(p.get("name")))
            .collect();
        let outs: Vec<String> = ports
            .iter()
            .filter(|p| gstr(p.get("dir")) == "out")
            .map(|p| gstr(p.get("name")))
            .collect();
        for i in &ins {
            for o in &outs {
                if seq {
                    seq_through
                        .entry(format!("{id}::{i}"))
                        .or_default()
                        .push((id.clone(), o.clone()));
                    seq_through_inv
                        .entry(format!("{id}::{o}"))
                        .or_default()
                        .push((id.clone(), i.clone()));
                } else {
                    through
                        .entry(format!("{id}::{i}"))
                        .or_default()
                        .push((id.clone(), o.clone()));
                    through_inv
                        .entry(format!("{id}::{o}"))
                        .or_default()
                        .push((id.clone(), i.clone()));
                }
            }
        }
    }
    for n in &nets_v {
        let name = gstr(n.get("name"));
        let members: Vec<(String, String)> = n
            .get("members")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
            .collect();
        let drivers: Vec<(String, String)> = n
            .get("drivers")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
            .collect();
        for m in members.iter().chain(drivers.iter()) {
            net_of.insert(format!("{}::{}", m.0, m.1), name.clone());
        }
        // ⚠ 负载端口＝members 里非 driver 的颗（多驱动/反馈网里 driver→driver 的假边＝造假 SCC——
        //   dff_loop 黄金案抓到的；TS 正本同一段，两边要同批改）
        let loads: Vec<&(String, String)> =
            members.iter().filter(|m| !drivers.contains(m)).collect();
        for d in &drivers {
            for m in &loads {
                net_out
                    .entry(format!("{}::{}", d.0, d.1))
                    .or_default()
                    .push((m.0.clone(), m.1.clone(), name.clone()));
                net_in
                    .entry(format!("{}::{}", m.0, m.1))
                    .or_default()
                    .push((d.0.clone(), d.1.clone(), name.clone()));
            }
        }
    }

    // BFS（Vec＋insertion order＝TS Map 语义）
    const BUDGET: usize = 20000;
    let mut depth_min: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    let mut visit_order: Vec<String> = Vec::new();
    let mut boundary: Vec<Value> = Vec::new();
    let mut nets_touched: Vec<String> = Vec::new();
    let mut truncated = false;
    let mut queue: std::collections::VecDeque<(String, String, i64)> =
        std::collections::VecDeque::new();
    depth_min.insert(format!("{}::{}", from.0, from.1), 0);
    visit_order.push(format!("{}::{}", from.0, from.1));
    queue.push_back((from.0.clone(), from.1.clone(), 0));

    // neighborsOf 镜像（闭包；boundary/nets_touched 就地记账）。
    // boundary_only（§7-9-2 对应 §7-5 探针纯化）：**纯读**——不写 nets_touched（帽外圈不进 cone.nets）、
    // 不写 boundary（seq/io 断点照记＝与正弹可重复）；只回「还能不能再走」。
    let neighbors = |at: &(String, String),
                     boundary: &mut Vec<Value>,
                     nets_touched: &mut Vec<String>,
                     boundary_only: bool|
     -> Vec<(String, String)> {
        let mut next: Vec<(String, String)> = Vec::new();
        let ty = cell_type.get(&at.0).cloned().unwrap_or_default();
        let io_hit = stop_at == "io"
            && matches!(
                ty.as_str(),
                "Input" | "Output" | "Lamp" | "Button" | "NumEntry" | "NumDisplay" | "Display7"
            ); // IO_TYPES
        let mut push_net = |list: Option<&Vec<(String, String, String)>>,
                            next: &mut Vec<(String, String)>| {
            if let Some(es) = list {
                for e in es {
                    if !boundary_only && !nets_touched.contains(&e.2) {
                        nets_touched.push(e.2.clone());
                    }
                    if !io_hit {
                        next.push((e.0.clone(), e.1.clone()));
                    }
                }
            }
        };
        let k = format!("{}::{}", at.0, at.1);
        if direction == "fanout" {
            push_net(net_out.get(&k), &mut next);
            if !io_hit {
                if let Some(t) = through.get(&k) {
                    next.extend(t.iter().cloned());
                }
            }
            if let Some(s) = seq_through.get(&k) {
                if stop_at == "sequential" {
                    if !boundary_only {
                        boundary.push(json!({"cell": at.0, "port": at.1, "why": "sequential"}));
                    }
                } else if !io_hit {
                    next.extend(s.iter().cloned());
                }
            }
        } else {
            push_net(net_in.get(&k), &mut next);
            if !io_hit {
                if let Some(t) = through_inv.get(&k) {
                    next.extend(t.iter().cloned());
                }
            }
            if let Some(s) = seq_through_inv.get(&k) {
                if stop_at == "sequential" {
                    if !boundary_only {
                        boundary.push(json!({"cell": at.0, "port": at.1, "why": "sequential"}));
                    }
                } else if !io_hit {
                    next.extend(s.iter().cloned());
                }
            }
        }
        if io_hit && !boundary_only {
            boundary.push(json!({"cell": at.0, "port": at.1, "why": "io"}));
        }
        next
    };

    while let Some((cc, pp, depth)) = queue.pop_front() {
        let at = (cc, pp);
        if depth_min.len() > BUDGET {
            truncated = true;
            boundary.push(json!({"cell": at.0, "port": at.1, "why": "budget"}));
            break;
        }
        if depth >= depth_cap {
            // 深度帽：§7-5 交点补漏——到达 IO 记 io（比 depth 更强的界，与正弹路同律：
            // io_hit 时探针 more 恒空 ⇒ 旧形 'depth'/'io' 双漏）；其余探针纯读判「还能不能再走」。
            let hat_ty = cell_type.get(&at.0).cloned().unwrap_or_default();
            let io_here = stop_at == "io"
                && matches!(
                    hat_ty.as_str(),
                    "Input" | "Output" | "Lamp" | "Button" | "NumEntry" | "NumDisplay" | "Display7"
                );
            if io_here {
                boundary.push(json!({"cell": at.0, "port": at.1, "why": "io"}));
            } else {
                let more = neighbors(&at, &mut boundary, &mut nets_touched, true);
                if !more.is_empty() {
                    boundary.push(json!({"cell": at.0, "port": at.1, "why": "depth"}));
                }
            }
            continue;
        }
        for nx in neighbors(&at, &mut boundary, &mut nets_touched, false) {
            let k = format!("{}::{}", nx.0, nx.1);
            if depth_min.contains_key(&k) {
                continue;
            }
            depth_min.insert(k.clone(), depth + 1);
            visit_order.push(k);
            queue.push_back((nx.0, nx.1, depth + 1));
        }
    }

    // 聚合 cell 级（portsReached 排序＋depthMin 最小；cells 按 depthMin⇒cell 排）
    let mut by_cell: std::collections::HashMap<String, (Vec<String>, i64)> =
        std::collections::HashMap::new();
    for k in &visit_order {
        let d = depth_min[k];
        let mut it = k.splitn(2, "::");
        let cell = it.next().unwrap_or("").to_string();
        let port = it.next().unwrap_or("").to_string();
        let e = by_cell.entry(cell).or_insert((Vec::new(), d));
        e.0.push(port);
        if d < e.1 {
            e.1 = d;
        }
    }
    let mut cells_arr: Vec<Value> = by_cell
        .into_iter()
        .map(|(cell, (mut ports, d))| {
            ports.sort();
            json!({"cell": cell, "portsReached": ports, "depthMin": d})
        })
        .collect();
    cells_arr.sort_by(|a, b| {
        let da = a["depthMin"].as_i64().unwrap_or(0);
        let db = b["depthMin"].as_i64().unwrap_or(0);
        da.cmp(&db).then_with(|| {
            a["cell"]
                .as_str()
                .unwrap_or("")
                .cmp(b["cell"].as_str().unwrap_or(""))
        })
    });
    nets_touched.sort();
    let total = cells_arr.len();

    let mut caveats: Vec<String> = Vec::new();
    // 词表扩展后时序断边＝全族统一口径（cone 的 caveat 里不再单列——TS 正本同款）。
    if !cross {
        caveats
            .push("跨层次穿透缺省关——锥在子电路边界停（要穿透传 crossHierarchy:true）".to_string());
    }

    Ok(json!({
        "ok": true, "path": path, "from": {"cell": from.0, "port": from.1}, "direction": direction,
        "cone": {"cells": cells_arr, "nets": nets_touched, "boundary": {"reached": boundary}},
        "total": total, "truncated": truncated,
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+port-bfs"},
        "caveats": caveats,
    }))
}

/// `graph.loops`/`graph.paths` 共用：组合子图建造（TS buildCombGraph 的逐颗镜像）＋Tarjan（loopsOnGraph 的镜像）。
/// ⚠ 建序镜像 TS（SCC/路径发现序＝种子遍历序⇒两壳要同序才对拍）：
///   ① nets 的 net 边 → ② cells 的组合穿越边（断边词表：Dff 穿越边⛔ 进图）→ ③ 端口补登记。
struct CombG {
    adj: Vec<(String, Vec<(String, &'static str)>)>,
    idx: std::collections::HashMap<String, usize>,
    net_of: std::collections::HashMap<String, String>,
}

fn build_comb_graph(cells_v: &[Value], nets_v: &[Value]) -> CombG {
    let mut g = CombG {
        adj: Vec::new(),
        idx: std::collections::HashMap::new(),
        net_of: std::collections::HashMap::new(),
    };
    fn push_edge(g: &mut CombG, k: String, to: String, via: &'static str) {
        let i = match g.idx.get(&k) {
            Some(&i) => i,
            None => {
                let i = g.adj.len();
                g.adj.push((k.clone(), Vec::new()));
                g.idx.insert(k, i);
                i
            }
        };
        g.adj[i].1.push((to.clone(), via));
        // P4 实证（test_files/alu_top/adder.djs 真炸）：**终点**也补登记（空出边）——net 的成员/驱动可以指向
        // 任何端口名，而 ③ 的补登记循环只盖 cells 在册端口；旧形没补 ⇒ Tarjan 的 `g.idx[&wk]` 撞缺失键
        // ＝整桥 panic（TS 正本 `adj.get(w) ?? []` 容忍缺席——空出边节点永进不了 >1 的 SCC，两壳输出一致）。
        if !g.idx.contains_key(&to) {
            let i = g.adj.len();
            g.adj.push((to.clone(), Vec::new()));
            g.idx.insert(to, i);
        }
    }
    for n in nets_v {
        let name = gstr(n.get("name"));
        let members: Vec<(String, String)> = n
            .get("members")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
            .collect();
        let drivers: Vec<(String, String)> = n
            .get("drivers")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
            .collect();
        for m in members.iter().chain(drivers.iter()) {
            g.net_of.insert(format!("{}::{}", m.0, m.1), name.clone());
        }
        // 负载端口＝非 driver 成员（driver→driver 假边＝造假 SCC——dff_loop 黄金案抓到的；TS 同段同批改）
        let loads: Vec<&(String, String)> =
            members.iter().filter(|m| !drivers.contains(m)).collect();
        for d in &drivers {
            for m in &loads {
                push_edge(
                    &mut g,
                    format!("{}::{}", d.0, d.1),
                    format!("{}::{}", m.0, m.1),
                    "wire",
                );
            }
        }
    }
    for c in cells_v {
        let id = gstr(c.get("id"));
        if matches!(gstr(c.get("type")).as_str(), "Dff" | "Memory" | "FSM") {
            continue;
        } // 断边词表：时序穿越边⛔ 进图（SEQUENTIAL_TYPES）
        let ports = c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let ins: Vec<String> = ports
            .iter()
            .filter(|p| gstr(p.get("dir")) == "in")
            .map(|p| gstr(p.get("name")))
            .collect();
        let outs: Vec<String> = ports
            .iter()
            .filter(|p| gstr(p.get("dir")) == "out")
            .map(|p| gstr(p.get("name")))
            .collect();
        for i in &ins {
            for o in &outs {
                push_edge(&mut g, format!("{id}::{i}"), format!("{id}::{o}"), "cell");
            }
        }
    }
    for c in cells_v {
        let id = gstr(c.get("id"));
        let ports = c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        for p in &ports {
            let k = format!("{id}::{}", gstr(p.get("name")));
            if !g.idx.contains_key(&k) {
                let i = g.adj.len();
                g.adj.push((k.clone(), Vec::new()));
                g.idx.insert(k, i);
            }
        }
    }
    g
}

/// loopsOnGraph 的 Tarjan 半（迭代——节点预算 20000，递归版栈必爆）：只交尺寸>1 的 SCC（发现序）。
fn comb_sccs(g: &CombG) -> Vec<Vec<usize>> {
    let n_count = g.adj.len();
    let mut index: Vec<i64> = vec![-1; n_count];
    let mut low: Vec<i64> = vec![0; n_count];
    let mut on_stack: Vec<bool> = vec![false; n_count];
    let mut stack: Vec<usize> = Vec::new();
    let mut sccs: Vec<Vec<usize>> = Vec::new();
    let mut counter: i64 = 0;
    for seed in 0..n_count {
        if index[seed] >= 0 {
            continue;
        }
        index[seed] = counter;
        low[seed] = counter;
        counter += 1;
        stack.push(seed);
        on_stack[seed] = true;
        let mut work: Vec<(usize, usize)> = vec![(seed, 0)];
        while let Some(frame) = work.last_mut() {
            let v = frame.0;
            if frame.1 < g.adj[v].1.len() {
                let wk = g.adj[v].1[frame.1].0.clone();
                frame.1 += 1;
                let w = g.idx[&wk];
                if index[w] < 0 {
                    index[w] = counter;
                    low[w] = counter;
                    counter += 1;
                    stack.push(w);
                    on_stack[w] = true;
                    work.push((w, 0));
                } else if on_stack[w] {
                    low[v] = low[v].min(index[w]);
                }
            } else {
                let v2 = frame.0;
                work.pop();
                if let Some(parent) = work.last() {
                    low[parent.0] = low[parent.0].min(low[v2]);
                }
                if low[v2] == index[v2] {
                    let mut scc: Vec<usize> = Vec::new();
                    loop {
                        let w = stack.pop().unwrap();
                        on_stack[w] = false;
                        scc.push(w);
                        if w == v2 {
                            break;
                        }
                    }
                    if scc.len() > 1 {
                        sccs.push(scc);
                    }
                }
            }
        }
    }
    sccs
}

/// SCC → cells/netNames 聚合（去重保发现序后排序；TS loopsOnGraph 尾部同段）。
fn scc_cells_nets(g: &CombG, scc: &[usize]) -> (Vec<String>, Vec<String>) {
    let mut cells: Vec<String> = Vec::new();
    let mut nets: Vec<String> = Vec::new();
    for &n in scc {
        let key = &g.adj[n].0;
        let cell = key.splitn(2, "::").next().unwrap_or("");
        if !cells.iter().any(|c| c == cell) {
            cells.push(cell.to_string());
        }
        if let Some(nn) = g.net_of.get(key) {
            if !nets.contains(nn) {
                nets.push(nn.clone());
            }
        }
    }
    cells.sort();
    nets.sort();
    (cells, nets)
}

/// `graph.loops` 镜像（P0-2 块C）：组合环检测＝断边词表（时序穿越⛔ 进图）后的组合子图上跑
/// Tarjan SCC（迭代版——预算 20000 节点，递归版栈必爆）；SCC 尺寸>1＝环。与 TS 正本 loopsReply 同一份。
pub(crate) fn graph_loops_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    let cross = args
        .get("crossHierarchy")
        .map(|v| js_truthy(v))
        .unwrap_or(false);
    let expand_v = if cross { Some(json!("full")) } else { None };
    let reply = graph_model_json(path, bytes, text, expand_v.as_ref())?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();

    let cg = build_comb_graph(&cells_v, &nets_v);
    let sccs = comb_sccs(&cg);

    // 聚合（sccId＝发现序 1 起；size＝端口数）
    let loops: Vec<Value> = sccs
        .iter()
        .enumerate()
        .map(|(i, scc)| {
            let (cells, nets) = scc_cells_nets(&cg, scc);
            json!({"sccId": i + 1, "cells": cells, "netNames": nets, "size": scc.len()})
        })
        .collect();

    let mut out = json!({
        "ok": true, "path": path, "loops": loops, "total": sccs_len(&loops),
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+tarjan-scc"},
        "caveats": [
            "断边词表＝时序原语全族（Dff/Memory/FSM）的穿越边——经 Memory 异步读口（无 clock_polarity 的 rd 口，addr→data 组合通道）的人工反馈环也被断：漏报如实",
            "跨 Subcircuit 的环在缺省（不穿透）时漏报——要穿透传 crossHierarchy:true",
            "本尺查电气组合环（combinational）；部件互相引用的环是另一族（findPartCycle）",
        ],
    });
    if sccs_len(&loops) > 0 {
        out["note"] = json!("组合环在场——路径枚举（graph.paths 的 all 档）只在断环后有效；仿真震荡/multiple sources 的头号嫌犯就是这族");
    }
    Ok(out)
}
fn sccs_len(loops: &[Value]) -> usize {
    loops.len()
}

/// `graph.paths` 镜像（P0-2 块B）：两点间路径。shortest＝BFS 父指针回溯；all＝限深迭代 DFS＋路径内去重。
/// 图＝与 loops 同一颗组合子图（时序断边恒断——设计稿 §3.1 的 stopAt 语义继承＝缺省 sequential 的固化）；
/// all 档先跑环检测⇒有环带 note 列环。TS 正本 pathsReply 同一份（改一边不改另一边＝对拍红）。
pub(crate) fn graph_paths_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    let reply = graph_model_json(path, bytes, text, None)?; // 固定浅展开（不穿透——跨层次路径属 P1）
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();

    let from = read_port_ref(args.get("from"), "from")?;
    let to = read_port_ref(args.get("to"), "to")?;
    let mode = match args.get("mode") {
        None => "shortest".to_string(),
        Some(v) => {
            let s = gstr(Some(v));
            if s != "shortest" && s != "all" {
                return Err(GraphFail::BadArgs(format!(
                    "graph.paths 的 mode 只认 shortest/all（现读 {}）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            s
        }
    };
    // readPathsCap 镜像：缺省＝帽；界外/非整数 ⇒ BadArgs（消息与 TS 逐字）
    let read_cap = |key: &str, label: &str, cap: i64| -> Result<i64, GraphFail> {
        match args.get(key) {
            None => Ok(cap),
            Some(v) => {
                let ok = v.as_i64().map(|x| x >= 1 && x <= cap).unwrap_or(false)
                    && v.as_f64().map(|f| f.fract() == 0.0).unwrap_or(false);
                if !ok {
                    return Err(GraphFail::BadArgs(format!(
                        "graph.paths 的 {label} 要是 1..{cap} 的整数（现读 {}）",
                        serde_json::to_string(v).unwrap_or_default()
                    )));
                }
                Ok(v.as_i64().unwrap())
            }
        }
    };
    let max_paths = read_cap("maxPaths", "maxPaths", 32)?;
    let max_depth = read_cap("maxDepth", "maxDepth", 64)?;

    // from/to 都得真在图上（⛔ 幻影端点跑出 unreachable:true 冒充「真不连通」）
    let mut known: std::collections::HashSet<String> = std::collections::HashSet::new();
    for c in &cells_v {
        let id = gstr(c.get("id"));
        for p in c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            known.insert(format!("{id}::{}", gstr(p.get("name"))));
        }
    }
    if !known.contains(&format!("{}::{}", from.0, from.1)) {
        return Err(GraphFail::BadArgs(format!(
            "from 端口不在图上：{}::{}（cell id/端口名以 graph.read 的 cells[].ports 为准）",
            from.0, from.1
        )));
    }
    if !known.contains(&format!("{}::{}", to.0, to.1)) {
        return Err(GraphFail::BadArgs(format!(
            "to 端口不在图上：{}::{}",
            to.0, to.1
        )));
    }

    let cg = build_comb_graph(&cells_v, &nets_v);
    let k_from = format!("{}::{}", from.0, from.1);
    let k_to = format!("{}::{}", to.0, to.1);
    let hop_of = |k: &str, via: Option<&str>| -> Value {
        let mut it = k.splitn(2, "::");
        json!({"cell": it.next().unwrap_or(""), "port": it.next().unwrap_or(""), "via": via})
    };

    // 设计稿 §3.1：all 档先跑 §3.2 环检测——有环＝如实报 note 并列出环
    let mut loop_note: Option<String> = None;
    if mode == "all" {
        let sccs = comb_sccs(&cg);
        if !sccs.is_empty() {
            let parts: Vec<String> = sccs
                .iter()
                .enumerate()
                .map(|(i, scc)| {
                    let (cells, _) = scc_cells_nets(&cg, scc);
                    format!("scc#{} cells=[{}]", i + 1, cells.join(","))
                })
                .collect();
            loop_note = Some(format!("组合环在场，路径枚举只在断环后有效（本回包为路径内去重的简单路径枚举，仍受 maxDepth/maxPaths 帽）；环：{}", parts.join(" ")));
        }
    }

    const BUDGET: usize = 20000; // GRAPH_ANALYSIS_BUDGET
    let mut truncated = false;
    let mut found: Vec<Vec<Value>> = Vec::new();

    if k_from == k_to {
        found.push(vec![hop_of(&k_from, None)]);
    } else if mode == "shortest" {
        // BFS＋父指针回溯（最短＝边数最少）
        let mut parent: std::collections::HashMap<String, (String, &'static str)> =
            std::collections::HashMap::new();
        let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
        seen.insert(k_from.clone());
        let mut queue: std::collections::VecDeque<String> = std::collections::VecDeque::new();
        queue.push_back(k_from.clone());
        while !queue.is_empty() && !seen.contains(&k_to) {
            let at = queue.pop_front().unwrap();
            if seen.len() > BUDGET {
                truncated = true;
                break;
            }
            let empty: Vec<(String, &'static str)> = Vec::new();
            let nbrs: &Vec<(String, &'static str)> =
                cg.idx.get(&at).map(|&i| &cg.adj[i].1).unwrap_or(&empty);
            for e in nbrs {
                if seen.contains(&e.0) {
                    continue;
                }
                seen.insert(e.0.clone());
                parent.insert(e.0.clone(), (at.clone(), e.1));
                queue.push_back(e.0.clone());
            }
        }
        if seen.contains(&k_to) {
            let mut keys: Vec<String> = vec![k_to.clone()];
            let mut cur = k_to.clone();
            while cur != k_from {
                cur = parent[&cur].0.clone();
                keys.push(cur.clone());
            }
            keys.reverse();
            let hops: Vec<Value> = keys
                .iter()
                .enumerate()
                .map(|(i, k)| hop_of(k, if i == 0 { None } else { Some(parent[k].1) }))
                .collect();
            found.push(hops);
        }
    } else {
        // all：迭代 DFS＋路径内去重；深度帽/条数帽/预算帽任一撞 ⇒ truncated:true（⛔ 静默截断冒充全枚举）
        let mut on_path: std::collections::HashSet<String> = std::collections::HashSet::new();
        on_path.insert(k_from.clone());
        let mut explored: usize = 0;
        // 帧＝（节点, 入边 via, 邻居快照, 下一邻居下标）
        let first_nbrs: Vec<(String, &'static str)> = cg
            .idx
            .get(&k_from)
            .map(|&i| cg.adj[i].1.clone())
            .unwrap_or_default();
        let mut stack: Vec<(
            String,
            Option<&'static str>,
            Vec<(String, &'static str)>,
            usize,
        )> = vec![(k_from.clone(), None, first_nbrs, 0)];
        while !stack.is_empty() {
            if found.len() >= max_paths as usize || explored > BUDGET {
                truncated = true;
                break;
            }
            let top_at = stack[stack.len() - 1].0.clone();
            if top_at == k_to {
                let hops: Vec<Value> = stack.iter().map(|f| hop_of(&f.0, f.1)).collect();
                found.push(hops);
                let done = stack.pop().unwrap();
                on_path.remove(&done.0);
                continue;
            }
            let frame = stack.last_mut().unwrap();
            if frame.3 >= frame.2.len() {
                let done = stack.pop().unwrap();
                on_path.remove(&done.0);
                continue;
            }
            let e = frame.2[frame.3].clone();
            frame.3 += 1;
            if on_path.contains(&e.0) {
                continue;
            }
            if stack.len() > max_depth as usize {
                truncated = true;
                continue;
            } // 再进一层＝路径长 maxDepth+1 超帽
            on_path.insert(e.0.clone());
            explored += 1;
            let nbrs: Vec<(String, &'static str)> = cg
                .idx
                .get(&e.0)
                .map(|&i| cg.adj[i].1.clone())
                .unwrap_or_default();
            stack.push((e.0.clone(), Some(e.1), nbrs, 0));
        }
    }

    let total = found.len();
    let paths_json: Vec<Value> = found
        .into_iter()
        .map(|hops| {
            let length = hops.len() - 1;
            json!({"hops": hops, "length": length})
        })
        .collect();

    let mut out = json!({
        "ok": true, "path": path,
        "from": {"cell": from.0, "port": from.1}, "to": {"cell": to.0, "port": to.1}, "mode": mode,
        "paths": paths_json, "total": total, "unreachable": total == 0, "truncated": truncated,
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+port-paths"},
        "caveats": [
            "断边词表＝时序原语全族（Dff/Memory/FSM）的穿越边——经 Memory 异步读口（无 clock_polarity 的 rd 口，addr→data 组合通道）的路径也被断：漏报如实",
            "本颗固定浅展开（不穿透 Subcircuit）——跨层次路径属 P1",
        ],
    });
    if let Some(n) = loop_note {
        out["note"] = json!(n);
    }
    Ok(out)
}

// ── graph.drc（P1-1a）── shared/graphDrc.ts 的逐颗镜像（成对判据＝graph_drc_fixture_parity）──
/// 词表内类型判定（＝TS `staticPorts({type}) !== null`——drc 裸探针；端口表本体在图支 cells[].ports
/// 里，⛔ 再推一遍）。§4 词表扩展后走真探针＝自动跟（⛔ 手抄第二份类型清单＝词表扩一回漏一回）。
fn drc_type_known(ty: &str) -> bool {
    graph_static_ports(&json!({ "type": ty })).is_some()
}

/// `graph.drc` 镜像：七条连线层规则（画布 runCanvasDrc 同构移植）。读法纪律与 TS 同：
/// devices/端口表吃 graph_read_reply 图支；links 直读原文（isLink 颗五字段——图支把 Wire 并进 nets，
/// 悬空/死链/自环的料只在原始 source/target 里）。词表外 cell 的三条端口族规则豁免（caveats 写明）。
pub(crate) fn graph_drc_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    let reply = graph_model_json(path, bytes, text, None)?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };

    // rules 子集（词表外名 BAD_ARGS 点名——消息与 TS 逐字）
    const DRC_RULES: [&str; 12] = [
        "dangling-wire",
        "dead-link",
        "missing-port",
        "self-loop",
        "bad-direction",
        "width-mismatch",
        "multi-driver",
        "undriven-input",
        "unused-output",
        "subcircuit-port-gap",
        "slice-gap",
        "param-sanity",
    ];
    let mut wanted: std::collections::HashSet<&str> = DRC_RULES.iter().cloned().collect();
    if let Some(rv) = args.get("rules") {
        let arr = match rv.as_array() {
            Some(a) if a.iter().all(|x| x.is_string()) => a,
            _ => {
                return Err(GraphFail::BadArgs(format!(
                    "graph.drc 的 rules 要是规则名数组（词表＝{}）",
                    DRC_RULES.join("/")
                )))
            }
        };
        let bad: Vec<String> = arr
            .iter()
            .map(|x| x.as_str().unwrap().to_string())
            .filter(|r| !DRC_RULES.contains(&r.as_str()))
            .collect();
        if !bad.is_empty() {
            return Err(GraphFail::BadArgs(format!(
                "graph.drc 的 rules 里 {} 不在词表（{}）",
                bad.iter()
                    .map(|b| format!("\"{b}\""))
                    .collect::<Vec<_>>()
                    .join(","),
                DRC_RULES.join("/")
            )));
        }
        wanted = arr.iter().map(|x| x.as_str().unwrap()).collect();
    }

    // 直读 links（数据读取：isLink 颗的 id/source/target 五字段原样抽）
    let doc: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| {
        GraphFail::BadArgs(format!(
            "graph.drc 原文解析失败（图支先过的它，这里不该到）：{e}"
        ))
    })?;
    let raw_cells = doc
        .get("cells")
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();

    // 图支端口表
    let mut port_of: std::collections::HashMap<(String, String), (String, i64)> =
        std::collections::HashMap::new();
    let mut known: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut type_of: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for c in &cells_v {
        let id = gstr(c.get("id"));
        known.insert(id.clone());
        type_of.insert(id.clone(), gstr(c.get("type")));
        for p in c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            port_of.insert(
                (id.clone(), gstr(p.get("name"))),
                (
                    gstr(p.get("dir")),
                    p.get("bits").and_then(|b| b.as_i64()).unwrap_or(1),
                ),
            );
        }
    }
    // 端口表已知＝词表内（含 Annotation 的确定空表）；Subcircuit＝推得出端口才算知
    let port_table_known = |id: &str| -> bool {
        let ty = match type_of.get(id) {
            Some(t) => t.as_str(),
            None => return false,
        };
        if ty == "Subcircuit" {
            return cells_v.iter().any(|c| {
                gstr(c.get("id")) == id
                    && c.get("ports")
                        .and_then(|p| p.as_array())
                        .map(|a| !a.is_empty())
                        .unwrap_or(false)
            });
        }
        drc_type_known(ty)
    };

    let mut issues: Vec<Value> = Vec::new();
    let mut by_target_count: Vec<(String, Vec<String>)> = Vec::new(); // 保插入序（issues 序＝两壳对拍的靠山）
    for c in &raw_cells {
        if !c.is_object() || c.get("isLink").and_then(|v| v.as_bool()) != Some(true) {
            continue;
        }
        let lk_id = gstr(c.get("id"));
        let s = c.get("source").cloned().unwrap_or(json!({}));
        let t = c.get("target").cloned().unwrap_or(json!({}));
        let src_id = s.get("id").and_then(|v| v.as_str()).map(String::from);
        let src_port = s.get("port").and_then(|v| v.as_str()).map(String::from);
        let tgt_id = t.get("id").and_then(|v| v.as_str()).map(String::from);
        let tgt_port = t.get("port").and_then(|v| v.as_str()).map(String::from);
        let dangling =
            src_id.is_none() || src_port.is_none() || tgt_id.is_none() || tgt_port.is_none();
        let sc = src_id.as_ref().map(|i| known.contains(i)).unwrap_or(false);
        let tc = tgt_id.as_ref().map(|i| known.contains(i)).unwrap_or(false);
        // 多驱动记账口径与画布版同（悬空/死链不记账）且与 wanted 无关（全跑/子集同数）
        if !dangling && sc && tc {
            let key = format!(
                "{}::{}",
                tgt_id.as_ref().unwrap(),
                tgt_port.as_ref().unwrap()
            );
            match by_target_count.iter_mut().find(|(k, _)| k == &key) {
                Some((_, v)) => v.push(lk_id.clone()),
                None => by_target_count.push((key, vec![lk_id.clone()])),
            }
        }
        if wanted.contains("dangling-wire") && dangling {
            issues.push(json!({"rule": "dangling-wire", "severity": "error", "where": {"link": lk_id}, "msg": format!("悬空连线：端点未接在端口上（{lk_id}）")}));
            // §7-8 收口：dangling 后⛔ 整条 continue 吞同链 dead-link——cell 级另一端仍可判
            // （只对存在的 id 判，缺的那端无从判＝不误报）；端口级六条仍无从判。
            let src_dead = src_id.is_some() && !sc;
            let tgt_dead = tgt_id.is_some() && !tc;
            if wanted.contains("dead-link") && (src_dead || tgt_dead) {
                let which = if src_dead {
                    src_id.clone().unwrap_or_default()
                } else {
                    tgt_id.clone().unwrap_or_default()
                };
                issues.push(json!({"rule": "dead-link", "severity": "error", "where": {"link": lk_id, "cell": which}, "msg": format!("连线指向已删除的部件（{which}）")}));
            }
            continue;
        }
        if wanted.contains("dead-link") && (!sc || !tc) {
            let which = if !sc {
                src_id.clone().unwrap_or_default()
            } else {
                tgt_id.clone().unwrap_or_default()
            };
            issues.push(json!({"rule": "dead-link", "severity": "error", "where": {"link": lk_id, "cell": which}, "msg": format!("连线指向已删除的部件（{which}）")}));
            continue;
        }
        let sp = port_of.get(&(
            src_id.clone().unwrap_or_default(),
            src_port.clone().unwrap_or_default(),
        ));
        let tp = port_of.get(&(
            tgt_id.clone().unwrap_or_default(),
            tgt_port.clone().unwrap_or_default(),
        ));
        if wanted.contains("missing-port") {
            let src_known = port_table_known(src_id.as_deref().unwrap_or(""));
            let tgt_known = port_table_known(tgt_id.as_deref().unwrap_or(""));
            if (src_known && sp.is_none()) || (tgt_known && tp.is_none()) {
                let (wc, wp) = if src_known && sp.is_none() {
                    (
                        src_id.clone().unwrap_or_default(),
                        src_port.clone().unwrap_or_default(),
                    )
                } else {
                    (
                        tgt_id.clone().unwrap_or_default(),
                        tgt_port.clone().unwrap_or_default(),
                    )
                };
                issues.push(json!({"rule": "missing-port", "severity": "error", "where": {"link": lk_id, "cell": wc, "port": wp}, "msg": format!("连线端口不存在：{wc}.{wp}")}));
                // ⛔ continue（画布版同款：能判的照判）
            }
        }
        if wanted.contains("self-loop") && src_id.is_some() && src_id == tgt_id {
            issues.push(json!({"rule": "self-loop", "severity": "error", "where": {"link": lk_id, "cell": src_id.clone().unwrap_or_default()}, "msg": format!("自环连线（{} 连到自己）", src_id.clone().unwrap_or_default())}));
        }
        if wanted.contains("bad-direction") {
            if let (Some(svv), Some(tvv)) = (sp, tp) {
                if svv.0 != "out" || tvv.0 != "in" {
                    issues.push(json!({"rule": "bad-direction", "severity": "error", "where": {"link": lk_id}, "msg": format!("方向非法：{}.{}（{}） → {}.{}（{}）——必须 输出 → 输入", src_id.clone().unwrap_or_default(), src_port.clone().unwrap_or_default(), svv.0, tgt_id.clone().unwrap_or_default(), tgt_port.clone().unwrap_or_default(), tvv.0)}));
                }
            }
        }
        if wanted.contains("width-mismatch") {
            if let (Some(svv), Some(tvv)) = (sp, tp) {
                if svv.1 != tvv.1 {
                    issues.push(json!({"rule": "width-mismatch", "severity": "error", "where": {"link": lk_id}, "msg": format!("位宽不匹配：{}.{}（{} 位） → {}.{}（{} 位）", src_id.clone().unwrap_or_default(), src_port.clone().unwrap_or_default(), svv.1, tgt_id.clone().unwrap_or_default(), tgt_port.clone().unwrap_or_default(), tvv.1)}));
                }
            }
        }
    }
    if wanted.contains("multi-driver") {
        for (key, ids) in &by_target_count {
            if ids.len() > 1 {
                let mut it = key.splitn(2, "::");
                let cell = it.next().unwrap_or("");
                let port = it.next().unwrap_or("");
                for id in ids {
                    issues.push(json!({"rule": "multi-driver", "severity": "error", "where": {"link": id, "cell": cell, "port": port}, "msg": format!("多驱动冲突：{cell}.{port} 被 {} 条线同时驱动", ids.len())}));
                }
            }
        }
    }

    // ── P1-1b：五条文件域新规则（net 层吃图支 nets；参数族直读原文器件颗） ──
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();

    if wanted.contains("undriven-input") {
        for n in &nets_v {
            let drivers = n
                .get("drivers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let members = n
                .get("members")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            if !drivers.is_empty() || members.is_empty() {
                continue;
            }
            let name = gstr(n.get("name"));
            let loads = members
                .iter()
                .map(|m| format!("{}.{}", gstr(m.get("cell")), gstr(m.get("port"))))
                .collect::<Vec<_>>()
                .join("、");
            issues.push(json!({"rule": "undriven-input", "severity": "warn", "where": {"net": name}, "msg": format!("net「{name}」没有驱动源（负载：{loads}）——若它是故意悬空的测试点，这条可以不理")}));
        }
    }
    if wanted.contains("unused-output") {
        for n in &nets_v {
            let drivers: Vec<(String, String)> = n
                .get("drivers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
                .collect();
            if drivers.is_empty() {
                continue;
            }
            let members: Vec<(String, String)> = n
                .get("members")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|m| (gstr(m.get("cell")), gstr(m.get("port"))))
                .collect();
            let loads: Vec<&(String, String)> =
                members.iter().filter(|m| !drivers.contains(m)).collect();
            if !loads.is_empty() {
                continue;
            }
            let name = gstr(n.get("name"));
            let ds = drivers
                .iter()
                .map(|d| format!("{}.{}", d.0, d.1))
                .collect::<Vec<_>>()
                .join("、");
            issues.push(json!({"rule": "unused-output", "severity": "warn", "where": {"net": name}, "msg": format!("net「{name}」只有驱动没有负载（驱动：{ds}）——信号推出去没人读")}));
        }
    }
    if wanted.contains("subcircuit-port-gap") {
        let mut used: std::collections::HashSet<String> = std::collections::HashSet::new();
        for c in &raw_cells {
            if !c.is_object() || c.get("isLink").and_then(|v| v.as_bool()) != Some(true) {
                continue;
            }
            for e in ["source", "target"] {
                let s = c.get(e).cloned().unwrap_or(json!({}));
                if let (Some(id), Some(port)) = (
                    s.get("id").and_then(|v| v.as_str()),
                    s.get("port").and_then(|v| v.as_str()),
                ) {
                    used.insert(format!("{id}::{port}"));
                }
            }
        }
        for c in &cells_v {
            if gstr(c.get("type")) != "Subcircuit" {
                continue;
            }
            let id = gstr(c.get("id"));
            for p in c
                .get("ports")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                let pname = gstr(p.get("name"));
                if used.contains(&format!("{id}::{pname}")) {
                    continue;
                }
                issues.push(json!({"rule": "subcircuit-port-gap", "severity": "warn", "where": {"cell": id, "port": pname}, "msg": format!("子电路 {id} 的端口「{pname}」定义里有、实例上没接线——定义与连接表对不齐")}));
            }
        }
    }
    if wanted.contains("slice-gap") {
        // 同源族＝in 端口落在同一颗 net 的 BusSlice 群（sliceNetOf 吃 members 的 cell 段）
        let mut slice_net_of: std::collections::HashMap<String, String> =
            std::collections::HashMap::new();
        // R481/#223：只收**负载端（in）**成员——旧形遍历全部 members 后写覆盖，
        // BusSlice 的 in/out 都在 nets 里时分组键可能落 out net（次序依赖，
        // 同源异出被拆家漏报 / 异源同出并家误报）。与 build_comb_graph 的 loads 判据同形；
        // 先到先得，⛔ 次序抖动（与 TS 正本逐字同义）。
        for n in &nets_v {
            let name = gstr(n.get("name"));
            let drv: std::collections::HashSet<(String, String)> = n
                .get("drivers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
                .iter()
                .map(|d| (gstr(d.get("cell")), gstr(d.get("port"))))
                .collect();
            for m in n
                .get("members")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                let cell = gstr(m.get("cell"));
                let port = gstr(m.get("port"));
                if drv.contains(&(cell.clone(), port)) {
                    continue;
                }
                slice_net_of.entry(cell).or_insert_with(|| name.clone());
            }
        }
        // fam 保 nets 序（两壳对拍的靠山）
        let mut fam: Vec<(String, Vec<(String, i64, i64, i64)>)> = Vec::new(); // net → [(id, first, count, total)]
        for c in &raw_cells {
            if !c.is_object() || c.get("isLink").and_then(|v| v.as_bool()) == Some(true) {
                continue;
            }
            if gstr(c.get("type")) != "BusSlice" {
                continue;
            }
            let sl = match c.get("slice") {
                Some(s) => s,
                None => continue,
            };
            let (first, count, total) = match (
                sl.get("first").and_then(|v| v.as_i64()),
                sl.get("count").and_then(|v| v.as_i64()),
                sl.get("total").and_then(|v| v.as_i64()),
            ) {
                (Some(a), Some(b), Some(c)) => (a, b, c),
                _ => continue,
            };
            let id = gstr(c.get("id"));
            let net = match slice_net_of.get(&id) {
                Some(n) => n.clone(),
                None => continue,
            };
            match fam.iter_mut().find(|(k, _)| k == &net) {
                Some((_, v)) => v.push((id, first, count, total)),
                None => fam.push((net, vec![(id, first, count, total)])),
            }
        }
        for (net, members) in &fam {
            let total = members.iter().map(|m| m.3).max().unwrap_or(0) as usize;
            let mut covered = vec![false; total];
            let mut overlapped = vec![false; total];
            for m in members {
                let mut i = m.1;
                while i < m.1 + m.2 && (i as usize) < total {
                    if covered[i as usize] {
                        overlapped[i as usize] = true;
                    }
                    covered[i as usize] = true;
                    i += 1;
                }
            }
            let run_str = |bits: &[bool], val: bool| -> Vec<String> {
                let mut out: Vec<String> = Vec::new();
                let mut i = 0;
                while i < bits.len() {
                    if bits[i] != val {
                        i += 1;
                        continue;
                    }
                    let mut j = i;
                    while j + 1 < bits.len() && bits[j + 1] == val {
                        j += 1;
                    }
                    out.push(if i == j {
                        format!("[{i}]")
                    } else {
                        format!("[{i}-{j}]")
                    });
                    i = j + 1;
                }
                out
            };
            let gaps = run_str(&covered, false);
            let overlaps = run_str(&overlapped, true);
            if !gaps.is_empty() || !overlaps.is_empty() {
                let gtxt = if gaps.is_empty() {
                    String::new()
                } else {
                    format!("未覆盖 {}", gaps.join("、"))
                };
                let sep = if !gaps.is_empty() && !overlaps.is_empty() {
                    "；"
                } else {
                    ""
                };
                let otxt = if overlaps.is_empty() {
                    String::new()
                } else {
                    format!("重叠 {}", overlaps.join("、"))
                };
                issues.push(json!({"rule": "slice-gap", "severity": "warn", "where": {"net": net}, "msg": format!("总线「{net}」（{total} 位）的切片覆盖不齐：{gtxt}{sep}{otxt}（重叠对读合法——报它是给「想切满」的人看的）")}));
            }
        }
    }
    if wanted.contains("param-sanity") {
        for c in &raw_cells {
            if !c.is_object() || c.get("isLink").and_then(|v| v.as_bool()) == Some(true) {
                continue;
            }
            let ty = gstr(c.get("type"));
            let id = gstr(c.get("id"));
            if (ty == "ZeroExtend" || ty == "SignExtend") && c.get("extend").is_some() {
                let ex = c.get("extend").unwrap();
                let i = ex.get("input").and_then(|v| v.as_f64());
                let o = ex.get("output").and_then(|v| v.as_f64());
                if let (Some(i), Some(o)) = (i, o) {
                    if i > o {
                        issues.push(json!({"rule": "param-sanity", "severity": "error", "where": {"cell": id}, "msg": format!("{ty} {id} 的 extend 输入 {} 位 > 输出 {} 位——扩展只能由窄到宽", i as i64, o as i64)}));
                    }
                }
            }
            if (ty == "BusGroup" || ty == "BusUngroup") && c.get("groups").is_some() {
                let g = c.get("groups").unwrap();
                let gs: Option<Vec<i64>> = match g.as_array() {
                    Some(a) => {
                        if !a.is_empty()
                            && a.iter().all(|e| {
                                e.as_array()
                                    .map(|p| p.len() == 2 && p[1].as_i64().is_some())
                                    .unwrap_or(false)
                            })
                        {
                            Some(a.iter().map(|e| e[1].as_i64().unwrap()).collect())
                        } else if a.iter().all(|e| {
                            e.as_i64().is_some()
                                || e.as_f64().map(|f| f.fract() == 0.0).unwrap_or(false)
                        }) {
                            Some(
                                a.iter()
                                    .map(|e| {
                                        e.as_i64().or_else(|| e.as_f64().map(|f| f as i64)).unwrap()
                                    })
                                    .collect(),
                            )
                        } else {
                            None
                        }
                    }
                    None => None,
                };
                let bits = c
                    .get("bits")
                    .and_then(|b| b.as_i64())
                    .filter(|&b| b > 0)
                    .unwrap_or(1);
                match gs {
                    None => {
                        issues.push(json!({"rule": "param-sanity", "severity": "error", "where": {"cell": id}, "msg": format!("{ty} {id} 的 groups 里有读不出数的项")}));
                    }
                    Some(gs) => {
                        // 溢出闸（2026-11-07 排雷实证：`groups:[i64::MAX,i64::MAX]` 真炸过 `attempt to add with
                        // overflow`——桌面壳一颗 panic＝整桥断线）：单段都读得出数而合计超 i64 ⇒ 照样是
                        // 「拼不满」那一族（TS 正本 f64 求和⛔ 炸＝镜像要在码上对齐不是嘴上）。
                        match gs
                            .iter()
                            .try_fold(0i64, |acc: i64, g: &i64| acc.checked_add(*g))
                        {
                            Some(sum) => {
                                if sum != bits {
                                    issues.push(json!({"rule": "param-sanity", "severity": "error", "where": {"cell": id}, "msg": format!("{ty} {id} 的 groups 和 {sum} ≠ 位宽 {bits}——分段拼不满整条总线")}));
                                }
                            }
                            None => {
                                issues.push(json!({"rule": "param-sanity", "severity": "error", "where": {"cell": id}, "msg": format!("{ty} {id} 的 groups 各段求和溢出（单段都读得出数、合计超 i64 上限）——位宽 {bits} 怎么也对不上")}));
                            }
                        }
                    }
                }
            }
            if ty == "Memory" && c.get("words").is_some() && c.get("abits").is_some() {
                let w = c.get("words").and_then(|v| v.as_f64());
                let a = c.get("abits").and_then(|v| v.as_f64());
                if let (Some(w), Some(a)) = (w, a) {
                    if a >= 0.0 && w > 2f64.powf(a) {
                        issues.push(json!({"rule": "param-sanity", "severity": "error", "where": {"cell": id}, "msg": format!("Memory {id} 的 words={} > 2^abits（2^{}={}）——地址线数不到那么多字", w as i64, a as i64, 2f64.powf(a) as i64)}));
                    }
                }
            }
        }
    }

    let mut counts = serde_json::Map::new();
    for r in &wanted {
        counts.insert(r.to_string(), json!(0));
    }
    for i in &issues {
        let r = i["rule"].as_str().unwrap_or("");
        if let Some(v) = counts.get_mut(r) {
            *v = json!(v.as_i64().unwrap_or(0) + 1);
        }
    }

    Ok(json!({
        "ok": true, "path": path, "issues": issues, "counts": counts, "total": issues.len(),
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+drc/2"},
        "caveats": [
            "七条连线层规则移植自画布 runCanvasDrc（同判定、载体＝.djs 原文 links）",
            "词表外 cell（unknownPorts 在册）的端点不做 missing-port/bad-direction/width-mismatch 判定——「推不出」不能报成「你错了」",
            "undriven-input/unused-output/subcircuit-port-gap/slice-gap 都是 warn——测试点故意悬空/输出故意不读/切片重叠对读合法，这些可能是故意的；param-sanity 是 error（参数自相矛盾没有合法读法）",
        ],
    }))
}

/// `graph.hierarchy` 镜像（P1-2a·设计稿 §3.3／内核稿 §6）：.djs 侧 Subcircuit 层次树。
/// 正本＝shared/graphHierarchy.ts::hierarchyReply；本函数逐格镜像（BFS 平表/instanceCount 逐颗计/
/// shadowNets 吃 full 展开并查集/binding＝cellsInside -1 如实缺）。对拍＝graphHierarchyFixtures.json。
pub(crate) fn graph_hierarchy_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    const HIER_DEPTH_CAP: i64 = 8;
    const CELL_CAP: usize = 20000;
    const LINK_CAP: usize = 40000;
    const REPLY_CAP: usize = 65536;
    let mut depth_cap = HIER_DEPTH_CAP;
    if let Some(v) = args.get("depth") {
        let ok = v
            .as_i64()
            .map(|x| (1..=HIER_DEPTH_CAP).contains(&x))
            .unwrap_or(false)
            && v.as_f64().map(|f| f.fract() == 0.0).unwrap_or(false);
        if !ok {
            return Err(GraphFail::BadArgs(format!(
                "graph.hierarchy 的 depth 词表外：{}（只收 1..{} 的整数，缺省 {}）",
                serde_json::to_string(v).unwrap_or_default(),
                HIER_DEPTH_CAP,
                HIER_DEPTH_CAP
            )));
        }
        depth_cap = v.as_i64().unwrap();
    }
    if let Some(v) = args.get("reportShadowNets") {
        if !v.is_boolean() {
            return Err(GraphFail::BadArgs(
                "graph.hierarchy 的 reportShadowNets 只收 boolean（缺省 false）".to_string(),
            ));
        }
    }
    let want_shadow = args
        .get("reportShadowNets")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    // shadow 判定/超帽守卫吃 full 展开图支（verdict 支原样透传）
    let reply = graph_model_json(path, bytes, text, Some(&json!("full")))?;
    if reply.get("cells").and_then(|c| c.as_array()).is_none() {
        return Ok(reply);
    }

    // 原文 cells 树（数据读取：id/type/celltype/net/subcircuitGraph.cells，⛔ 推导）
    let doc: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| {
        GraphFail::BadArgs(format!(
            "graph.hierarchy 原文解析失败（图支先过的它，这里不该到）：{e}"
        ))
    })?;
    let root_cells = doc
        .get("cells")
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();

    let mut flat: Vec<Value> = Vec::new();
    let mut instance_count = serde_json::Map::new();
    let mut blocked: Vec<String> = Vec::new();
    let mut io_tags: Vec<(String, String, String)> = Vec::new(); // (net 名, scope, 端口键)
    let mut scanned: usize = 0;
    // BFS 队列：(cells, chain, depth)
    let mut queue: std::collections::VecDeque<(Vec<Value>, String, i64)> =
        std::collections::VecDeque::new();
    queue.push_back((root_cells, String::new(), 0));
    while let Some((cells, chain, depth)) = queue.pop_front() {
        for c in &cells {
            if !c.is_object() {
                continue;
            }
            if c.get("isLink").and_then(|v| v.as_bool()) == Some(true) {
                continue;
            }
            scanned += 1;
            if scanned > CELL_CAP {
                return Err(GraphFail::TooLarge(format!(
                    "图超帽：层次扫描 cells 破线（帽 {CELL_CAP}）——不会拿截断冒充全树"
                )));
            }
            let id = gstr(c.get("id"));
            let ty = gstr(c.get("type"));
            if ty == "Input" || ty == "Output" {
                let nm = gstr(c.get("net")).trim().to_string();
                if !nm.is_empty() && !id.is_empty() {
                    let full_id = if chain.is_empty() {
                        id.clone()
                    } else {
                        format!("{chain}/{id}")
                    };
                    let port = if ty == "Input" { "out" } else { "in" };
                    io_tags.push((
                        nm,
                        if chain.is_empty() {
                            "(top)".to_string()
                        } else {
                            chain.clone()
                        },
                        format!("{full_id}::{port}"),
                    ));
                }
                continue;
            }
            if ty != "Subcircuit" {
                continue;
            }
            let ct = gstr(c.get("celltype")).trim().to_string();
            let my_chain = if chain.is_empty() {
                id.clone()
            } else {
                format!("{chain}/{id}")
            };
            let inner = c
                .get("subcircuitGraph")
                .and_then(|g| g.get("cells"))
                .and_then(|v| v.as_array())
                .cloned();
            let row_depth = depth + 1;
            let (def_source, cells_inside): (&str, i64) = match &inner {
                Some(arr) => (
                    "inline",
                    arr.iter()
                        .filter(|n| {
                            n.is_object() && n.get("isLink").and_then(|v| v.as_bool()) != Some(true)
                        })
                        .count() as i64,
                ),
                None => ("binding", -1),
            };
            flat.push(json!({"chain": my_chain, "instance": id, "celltype": ct, "defSource": def_source, "depth": row_depth, "cellsInside": cells_inside}));
            instance_count
                .entry(ct.clone())
                .and_modify(|e| *e = json!(e.as_i64().unwrap_or(0) + 1))
                .or_insert(json!(1));
            if let Some(arr) = inner {
                if row_depth < depth_cap {
                    queue.push_back((arr, my_chain, row_depth));
                } else {
                    blocked.push(my_chain);
                }
            }
        }
    }

    // shadowNets：同名 IO 标签 ⇄ full 图支并查集组（组 id＝nets 下标）——同名落 ≥2 颗不同组才报
    let mut shadow_nets: Option<Vec<Value>> = None;
    if want_shadow {
        let mut group_of: std::collections::HashMap<String, usize> =
            std::collections::HashMap::new();
        if let Some(nets) = reply.get("nets").and_then(|n| n.as_array()) {
            for (i, n) in nets.iter().enumerate() {
                for m in n
                    .get("members")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default()
                {
                    group_of.insert(
                        format!("{}::{}", gstr(m.get("cell")), gstr(m.get("port"))),
                        i,
                    );
                }
            }
        }
        // byName 保插入序（两壳对拍的靠山）；组缺席记 usize::MAX（不挤进任何组）
        let mut by_name: Vec<(String, Vec<usize>)> = Vec::new();
        let mut scopes_of: Vec<(String, Vec<String>)> = Vec::new();
        for (nm, scope, key) in &io_tags {
            let g = group_of.get(key).cloned().unwrap_or(usize::MAX);
            let gi = by_name.iter().position(|(k, _)| k == nm);
            match gi {
                Some(i) => {
                    by_name[i].1.push(g);
                }
                None => {
                    by_name.push((nm.clone(), vec![g]));
                }
            }
            let si = scopes_of.iter().position(|(k, _)| k == nm);
            match si {
                Some(i) => {
                    if !scopes_of[i].1.contains(scope) {
                        scopes_of[i].1.push(scope.clone());
                    }
                }
                None => {
                    scopes_of.push((nm.clone(), vec![scope.clone()]));
                }
            }
        }
        let mut rows: Vec<(String, Vec<String>)> = Vec::new();
        for (nm, groups) in &by_name {
            let uniq: std::collections::HashSet<usize> = groups.iter().cloned().collect();
            if uniq.len() > 1 {
                let mut sc = scopes_of
                    .iter()
                    .find(|(k, _)| k == nm)
                    .map(|(_, v)| v.clone())
                    .unwrap_or_default();
                sc.sort();
                rows.push((nm.clone(), sc));
            }
        }
        rows.sort_by(|a, b| a.0.cmp(&b.0));
        shadow_nets = Some(rows.into_iter().map(|(nm, sc)| json!({"name": nm, "scopes": sc, "note": "同名≠相连：.djs 的 netname 是局部标签（这几处同名落在不同电气组）"})).collect());
    }

    let total = flat.len();
    let mut out = json!({
        "ok": true, "entry": path, "depthCap": depth_cap, "flat": flat, "instanceCount": instance_count,
        "total": total, "truncated": false,
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+hierarchy/1"},
        "caveats": [
            "层次树吃 .djs 原文的 Subcircuit 嵌图；defSource:binding（档内无嵌图的外引部件）＝绑定表不在本内核射程⇒cellsInside 记 -1 如实缺（不会编 0）",
            "shadowNets 判定＝graph.read full 展开的并查集同组：同名 IO 标签落不同组才报；真相连的同名（经实例端口接上）不报",
            "重复实例逐颗展开（cellsInside 各自如实），instanceCount 逐颗累计——与 compile.hierarchy 平表同风",
            format!("层次深度帽 {HIER_DEPTH_CAP}；cells 帽 {CELL_CAP}／links 帽 {LINK_CAP}（与 graph.read 共用）"),
        ],
    });
    if let Some(sn) = shadow_nets {
        out["shadowNets"] = json!(sn);
    }
    if !blocked.is_empty() {
        out["note"] = json!(format!(
            "depth={} 视野截断：{} 之下未展开（加深 depth 重打；安全帽 {}）",
            depth_cap,
            blocked.join("、"),
            HIER_DEPTH_CAP
        ));
    }
    // 回包 64KB 帽：减半留头再逐颗退（与 TS 同式——量的是「盖上候选 flat 的那一份」）
    let bytes_of = |v: &Value| -> usize { serde_json::to_string(v).unwrap_or_default().len() };
    if bytes_of(&out) > REPLY_CAP {
        out["truncated"] = json!(true);
        let prior = out
            .get("note")
            .and_then(|n| n.as_str())
            .map(|s| format!("{s}；"))
            .unwrap_or_default();
        out["note"] = json!(format!(
            "{prior}按 64KB 帽截断 flat（截前 {total} 行——别把截断当全树；收敛 depth 重打）"
        ));
        let mut rows: Vec<Value> = out["flat"].as_array().cloned().unwrap_or_default();
        let measure = |rows: &[Value], out: &Value| -> usize {
            let mut o = out.clone();
            o["flat"] = json!(rows);
            bytes_of(&o)
        };
        while rows.len() > 1 && measure(&rows, &out) > REPLY_CAP {
            rows.truncate((rows.len() + 1) / 2);
        }
        while measure(&rows, &out) > REPLY_CAP && !rows.is_empty() {
            rows.pop();
        }
        out["flat"] = json!(rows);
    }
    Ok(out)
}

/// `graph.impact` 镜像（P1-2b·设计稿 §3.6）：变更影响面。正本＝shared/graphImpact.ts::impactReply；
/// 本函数逐格镜像（锥逐起点跑 graph_cone_reply——⛔ 第二份 BFS；downstream＝锥 cells ∩ 词表）。
/// 对拍＝graph_impact_fixture_parity × vitest graphImpact.test.ts 同一份 graphImpactFixtures.json。
pub(crate) fn graph_impact_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    // target：{cell,port?}｜{net} 两形互斥（消息与 TS 逐字）
    let tv = args.get("target").cloned().unwrap_or(Value::Null);
    if !tv.is_object() {
        return Err(GraphFail::BadArgs("graph.impact 的 target 要 {cell:string, port?:string} 或 {net:string} 一颗（影响面的起点——cell id/端口名/net 名以 graph.read 的回包为准）".to_string()));
    }
    let cell_v = tv
        .get("cell")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(String::from);
    let net_v = tv
        .get("net")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(String::from);
    if cell_v.is_some() == net_v.is_some() {
        return Err(GraphFail::BadArgs(format!("graph.impact 的 target 要 cell 形或 net 形**二选一**（现读 {}——两键都在或都不在都拒收）", serde_json::to_string(&tv).unwrap_or_default())));
    }
    let port_v = match tv.get("port") {
        None => None,
        Some(v) => match v.as_str().filter(|s| !s.is_empty()) {
            Some(s) => Some(s.to_string()),
            None => {
                return Err(GraphFail::BadArgs(format!(
                    "graph.impact 的 target.port 要非空串（现读 {}）",
                    serde_json::to_string(v).unwrap_or_default()
                )))
            }
        },
    };
    let cross = match args.get("crossHierarchy") {
        None => true,
        Some(v) => match v.as_bool() {
            Some(b) => b,
            None => return Err(GraphFail::BadArgs(format!("graph.impact 的 crossHierarchy 只收 boolean（缺省 true——影响面不给穿透等于没做；现读 {}）", serde_json::to_string(v).unwrap_or_default()))),
        },
    };

    let reply = graph_model_json(
        path,
        bytes,
        text,
        Some(&json!(if cross { "full" } else { "shallow" })),
    )?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();
    let type_of = |id: &str| -> String {
        cells_v
            .iter()
            .find(|x| gstr(x.get("id")) == id)
            .map(|x| gstr(x.get("type")))
            .unwrap_or_default()
    };

    // ── 起点集（两形） ──
    let mut starts: Vec<(String, String)> = Vec::new();
    let mut note: Option<String> = None;
    if let Some(cell) = &cell_v {
        let c = match cells_v.iter().find(|x| gstr(x.get("id")) == *cell) {
            Some(c) => c,
            None => return Err(GraphFail::BadArgs(format!("graph.impact 的 target.cell 不在图上：{cell}（cell id 以 graph.read 的 cells[] 为准——词表外的 cell 在 unknownPorts 里如实列着）"))),
        };
        if let Some(p) = &port_v {
            let ok = c
                .get("ports")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().any(|pp| gstr(pp.get("name")) == *p))
                .unwrap_or(false);
            if !ok {
                return Err(GraphFail::BadArgs(format!("graph.impact 的 target.port 不在图上：{cell}::{p}（端口名以 graph.read 的 cells[].ports 为准）")));
            }
            starts.push((cell.clone(), p.clone()));
        } else {
            for pr in c
                .get("ports")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                if gstr(pr.get("dir")) == "out" {
                    starts.push((cell.clone(), gstr(pr.get("name"))));
                }
            }
            if starts.is_empty() {
                return Err(GraphFail::BadArgs(format!("graph.impact 的 target.cell「{cell}」没有输出端口——影响面从驱动侧问（这颗是纯负载；要问「谁喂它」走 graph.cone direction:fanin）")));
            }
        }
    } else {
        let net = net_v.clone().unwrap();
        let n = match nets_v.iter().find(|x| gstr(x.get("name")) == net) {
            Some(n) => n,
            None => return Err(GraphFail::BadArgs(format!("graph.impact 的 target.net 不在图上：{net}（net 名以 graph.read 的 nets[].name 为准）"))),
        };
        for d in n
            .get("drivers")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            starts.push((gstr(d.get("cell")), gstr(d.get("port"))));
        }
        if starts.is_empty() {
            note = Some(format!("net「{net}」没有驱动源（undriven）——改动经它传不出去（要查它该被谁驱动，走 graph.drc 的 undriven-input）"));
        }
    }

    // ── fanout 锥：逐起点跑 graph_cone_reply（⛔ 第二份 BFS），集合并集 ──
    let mut cell_set: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    let mut net_set: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
    let mut truncated = false;
    let mut caveats: Vec<String> = Vec::new();
    for (c, p) in &starts {
        let r = graph_cone_reply(
            path,
            bytes,
            text,
            &json!({
                "from": {"cell": c, "port": p}, "direction": "fanout", "stopAt": "sequential", "crossHierarchy": cross,
            }),
        )?;
        for cc in r
            .get("cone")
            .and_then(|v| v.get("cells"))
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            cell_set.insert(gstr(cc.get("cell")));
        }
        for nn in r
            .get("cone")
            .and_then(|v| v.get("nets"))
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            if let Some(s) = nn.as_str() {
                net_set.insert(s.to_string());
            }
        }
        if r.get("truncated")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
        {
            truncated = true;
        }
        for cv in r
            .get("caveats")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            if let Some(s) = cv.as_str() {
                if !caveats.iter().any(|x| x == s) {
                    caveats.push(s.to_string());
                }
            }
        }
    }

    // ── downstream 三段（锥 cells ∩ 词表；cell 粒度排序去重——BTreeSet 已序） ──
    let seq_cells: Vec<String> = cell_set
        .iter()
        .filter(|id| matches!(type_of(id).as_str(), "Dff" | "Memory" | "FSM"))
        .cloned()
        .collect(); // SEQUENTIAL_TYPES
    let io_cells: Vec<String> = cell_set
        .iter()
        .filter(|id| {
            matches!(
                type_of(id).as_str(),
                "Input" | "Output" | "Lamp" | "Button" | "NumEntry" | "NumDisplay" | "Display7"
            )
        })
        .cloned()
        .collect(); // IO_TYPES
    let mut sub_set: std::collections::BTreeSet<(String, String)> =
        std::collections::BTreeSet::new();
    for n in &nets_v {
        if !net_set.contains(&gstr(n.get("name"))) {
            continue;
        }
        for m in n
            .get("members")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            let mc = gstr(m.get("cell"));
            if type_of(&mc) == "Subcircuit" {
                sub_set.insert((mc, gstr(m.get("port"))));
            }
        }
    }
    let sub_exited: Vec<Value> = sub_set
        .into_iter()
        .map(|(c, p)| json!({"cell": c, "port": p}))
        .collect();

    caveats.push("direct/downstream＝cell 粒度（端口明细走 graph.cone 逐起点）；crossHierarchy 缺省 true（与 graph.cone 缺省 false 相反——设计稿：影响面不给穿透等于没做）".to_string());
    if let Some(cell) = &cell_v {
        if type_of(cell) == "Subcircuit" {
            let ct = cells_v
                .iter()
                .find(|x| gstr(x.get("id")) == *cell)
                .and_then(|x| x.get("celltype"))
                .and_then(|v| v.as_str())
                .map(String::from);
            if ct.is_some() {
                caveats.push("target 是 Subcircuit 实例⇒affectedFiles 由臂层扫工程档追加（哪些 .djs 引用了这颗 celltype）；内核只管本图".to_string());
            }
        }
    }

    // target 回包＝TS 同款重构（cell 形 {cell,port?}／net 形 {net}——键序与 TS 插入序同）
    let target_out = if let Some(cell) = &cell_v {
        let mut m = serde_json::Map::new();
        m.insert("cell".to_string(), json!(cell));
        if let Some(p) = &port_v {
            m.insert("port".to_string(), json!(p));
        }
        Value::Object(m)
    } else {
        json!({"net": net_v.clone().unwrap()})
    };
    let mut out = json!({
        "ok": true,
        "target": target_out,
        "direct": {"nets": net_set.into_iter().collect::<Vec<_>>(), "cells": cell_set.into_iter().collect::<Vec<_>>()},
        "downstream": {"seqCellsReached": seq_cells, "ioReached": io_cells, "subcircuitPortsExited": sub_exited},
        "truncated": truncated,
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+impact/1"},
        "caveats": caveats,
    });
    if let Some(n) = note {
        out["note"] = json!(n);
    }
    // 臂层线索：target 是带 celltype 的 Subcircuit⇒臂层按它扫工程档追加 affectedFiles（内核单文件读不到工程）
    if let Some(cell) = &cell_v {
        if type_of(cell) == "Subcircuit" {
            if let Some(ct) = cells_v
                .iter()
                .find(|x| gstr(x.get("id")) == *cell)
                .and_then(|x| x.get("celltype"))
                .and_then(|v| v.as_str())
            {
                if !ct.is_empty() {
                    out["targetCelltype"] = json!(ct);
                }
            }
        }
    }
    Ok(out)
}

/// `affectedFilesOf` 镜像（两壳臂共享判定件）：逐档原文查有没有 celltype＝ct 的 Subcircuit 实例。
/// 坏 JSON 档跳过（它坏它的，⛔ 挡别人对账）。返回排序档名集。
pub(crate) fn affected_files_of(celltype: &str, files: &[(String, String)]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for (path, text) in files {
        let doc: Value = match serde_json::from_str(text.trim_start_matches('\u{feff}')) {
            Ok(v) => v,
            Err(_) => continue,
        };
        let cells = match doc.get("cells").and_then(|c| c.as_array()) {
            Some(a) => a,
            None => continue,
        };
        let hit = cells.iter().any(|c| {
            c.is_object()
                && c.get("isLink").and_then(|v| v.as_bool()) != Some(true)
                && c.get("type").and_then(|v| v.as_str()) == Some("Subcircuit")
                && c.get("celltype").and_then(|v| v.as_str()).unwrap_or("") == celltype
        });
        if hit {
            out.push(path.clone());
        }
    }
    out.sort();
    out
}

/// `graph.timingShape` 镜像（P1-3·设计稿 §3.4）：时序结构近似（⛔ 签核）。正本＝shared/graphTiming.ts::timingShapeReply；
/// 本函数逐格镜像（图＝build_comb_graph 同一颗、环判定＝comb_sccs 同一颗、DAG 最长路 Kahn＋递推、
/// ties 源键小者优先＝确定性与拓扑序无关）。对拍＝graphTimingFixtures.json。
pub(crate) fn graph_timing_shape_reply(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
) -> Result<Value, GraphFail> {
    const TIMING_INCLUDES: [&str; 4] = ["inputToReg", "regToReg", "clockTree", "resetTree"];
    const BUDGET: i64 = 20000; // GRAPH_ANALYSIS_BUDGET（族同尺）
    let mut wanted: std::collections::HashSet<&str> = TIMING_INCLUDES.iter().cloned().collect();
    if let Some(iv) = args.get("include") {
        let arr = match iv.as_array() {
            Some(a) if a.iter().all(|x| x.is_string()) => a,
            _ => {
                return Err(GraphFail::BadArgs(format!(
                    "graph.timingShape 的 include 要是分量名数组（词表＝{}）",
                    TIMING_INCLUDES.join("/")
                )))
            }
        };
        let bad: Vec<String> = arr
            .iter()
            .map(|x| x.as_str().unwrap().to_string())
            .filter(|r| !TIMING_INCLUDES.contains(&r.as_str()))
            .collect();
        if !bad.is_empty() {
            return Err(GraphFail::BadArgs(format!(
                "graph.timingShape 的 include 里 {} 不在词表（{}）",
                bad.iter()
                    .map(|b| format!("\"{b}\""))
                    .collect::<Vec<_>>()
                    .join(","),
                TIMING_INCLUDES.join("/")
            )));
        }
        wanted = arr.iter().map(|x| x.as_str().unwrap()).collect();
    }

    // 固定浅展开（与 graph.paths 同款：Subcircuit 黑盒——内层明细逐层各打；caveats 写明）
    let reply = graph_model_json(path, bytes, text, None)?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();
    let type_of = |id: &str| -> String {
        cells_v
            .iter()
            .find(|x| gstr(x.get("id")) == id)
            .map(|x| gstr(x.get("type")))
            .unwrap_or_default()
    };

    let caveats = vec![
        "levels＝组合单元级数（词表内组合单元各计 1 级——含门/选择器/算术器/比较器/归约门与布线件（BusSlice/BusGroup/位扩展，词表扩展后同样有穿越边），连线计 0，Subcircuit 黑盒计 1），不含延迟、不含线阻、不含工艺——是结构形状不是时序签核；真实时序请走 STA 工具".to_string(),
        "固定浅展开：Subcircuit 按黑盒计 1 级（不穿透内层——内层明细逐层各打本工具）".to_string(),
        "regToReg 只认 Dff/FSM 的 in/out 口——Memory 的寄存器语义在 rdN/wrN 口族上，不参与本段源汇（时钟/复位树照算）".to_string(),
        "resetTree 只认异步复位口（srst 不进树＝arst 语义保持）".to_string(),
    ];

    let cg = build_comb_graph(&cells_v, &nets_v);
    let loop_present = !comb_sccs(&cg).is_empty();

    let is_pure_source =
        |t: &str| matches!(t, "Input" | "Button" | "NumEntry" | "Clock" | "Constant"); // PURE_SOURCE_TYPES
    let mut pure_sources: Vec<String> = Vec::new();
    let mut reg_sources: Vec<String> = Vec::new();
    let mut sink_keys: Vec<String> = Vec::new();
    for c in &cells_v {
        let id = gstr(c.get("id"));
        let ty = gstr(c.get("type"));
        if is_pure_source(&ty) {
            pure_sources.push(format!("{id}::out"));
        }
        // 时序族源汇：只认真实在场的 in/out 口——Memory 没有 in/out（rdN/wrN 口族），⛔ 造幻影键
        if matches!(ty.as_str(), "Dff" | "Memory" | "FSM") {
            let ports = c
                .get("ports")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            if ports.iter().any(|p| gstr(p.get("name")) == "out") {
                reg_sources.push(format!("{id}::out"));
            }
            if ports.iter().any(|p| gstr(p.get("name")) == "in") {
                sink_keys.push(format!("{id}::in"));
            }
        }
    }

    // DAG 最长路（Kahn 拓扑＋递推；级数＝via=="cell" 计 1）。调用方保证无环。
    fn dag_longest(
        cg: &CombG,
        sources: &[String],
    ) -> (
        std::collections::HashMap<String, i64>,
        std::collections::HashMap<String, String>,
        bool,
    ) {
        let mut indeg: std::collections::HashMap<usize, i64> = std::collections::HashMap::new();
        for (i, (_, outs)) in cg.adj.iter().enumerate() {
            indeg.entry(i).or_insert(0);
            for (to, _) in outs {
                *indeg.entry(cg.idx[to]).or_insert(0) += 1;
            }
        }
        let mut dist: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
        let mut src_of: std::collections::HashMap<String, String> =
            std::collections::HashMap::new();
        for s in sources {
            dist.insert(s.clone(), 0);
            src_of.insert(s.clone(), s.clone());
        }
        let mut q: std::collections::VecDeque<usize> = std::collections::VecDeque::new();
        for (i, d) in &indeg {
            if *d == 0 {
                q.push_back(*i);
            }
        }
        let mut visited = 0i64;
        // R481/#222：撞帽＝本轮 DP 不完整 ⇒ **返回信号**（旧形只 break，注释谎称「由族预算尺管」
        // 但主函数只在 reachable_pairs 置 truncated ⇒ maxLevels 低报且静默）。
        let mut truncated = false;
        while let Some(u) = q.pop_front() {
            visited += 1;
            if visited > BUDGET {
                truncated = true;
                break;
            }
            let du = match dist.get(&cg.adj[u].0) {
                Some(d) => *d,
                None => continue,
            };
            for (to, via) in &cg.adj[u].1 {
                let cand = du + if *via == "cell" { 1 } else { 0 };
                let cur = dist.get(to).cloned();
                let src_u = src_of
                    .get(&cg.adj[u].0)
                    .cloned()
                    .unwrap_or_else(|| cg.adj[u].0.clone());
                let better = match &cur {
                    None => true,
                    Some(c) if cand > *c => true,
                    Some(c0) if cand == *c0 => src_u < src_of.get(to).cloned().unwrap_or_default(),
                    _ => false,
                };
                if better {
                    dist.insert(to.clone(), cand);
                    src_of.insert(to.clone(), src_u);
                }
                let wi = cg.idx[to];
                let d = indeg.get(&wi).cloned().unwrap_or(0) - 1;
                indeg.insert(wi, d);
                if d == 0 {
                    q.push_back(wi);
                }
            }
        }
        (dist, src_of, truncated)
    }

    // 逐源 BFS 可达对数（regToReg pairs）；预算撞帽＝None（如实「数不过来」⛔ 编）
    fn reachable_pairs(
        cg: &CombG,
        sources: &[String],
        sinks: &std::collections::HashSet<String>,
    ) -> Option<i64> {
        let mut budget: i64 = BUDGET;
        let mut pairs = 0i64;
        for s in sources {
            let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
            seen.insert(s.clone());
            let mut q: std::collections::VecDeque<String> = std::collections::VecDeque::new();
            q.push_back(s.clone());
            while let Some(u) = q.pop_front() {
                budget -= 1;
                if budget < 0 {
                    return None;
                }
                if let Some(ui) = cg.idx.get(&u) {
                    for (to, _) in &cg.adj[*ui].1 {
                        if seen.insert(to.clone()) {
                            q.push_back(to.clone());
                        }
                    }
                }
            }
            for t in sinks {
                if seen.contains(t) {
                    pairs += 1;
                }
            }
        }
        Some(pairs)
    }

    let split_key = |k: &str| -> Value {
        let mut it = k.splitn(2, "::");
        json!({"cell": it.next().unwrap_or(""), "port": it.next().unwrap_or("")})
    };
    let section_of = |sources: &[String]| -> (Value, bool) {
        let (dist, src_of, dag_truncated) = dag_longest(&cg, sources);
        // R481/#222：撞帽 ⇒ 本段 DP 不完整，maxLevels 如实 null（⛔ 拿半截 dist 低报当真值）。
        if dag_truncated {
            return (
                json!({"maxLevels": Value::Null, "worst": [], "histogram": [], "__worstLen": 0}),
                true,
            );
        }
        let mut rows: Vec<(String, i64)> = Vec::new(); // (汇键, levels)
        for h in &sink_keys {
            if let Some(d) = dist.get(h) {
                rows.push((h.clone(), *d));
            }
        }
        // worst 排序：级数降序 → from 键升 → to 键升（与 TS 同尺）
        let mut worst_rows: Vec<(String, i64)> = rows.clone();
        worst_rows.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then_with(|| {
                    src_of
                        .get(&a.0)
                        .cloned()
                        .unwrap_or_default()
                        .cmp(&src_of.get(&b.0).cloned().unwrap_or_default())
                })
                .then_with(|| a.0.cmp(&b.0))
        });
        let mut histo: std::collections::BTreeMap<i64, i64> = std::collections::BTreeMap::new();
        for (_, d) in &rows {
            *histo.entry(*d).or_insert(0) += 1;
        }
        let worst: Vec<Value> = worst_rows.iter().take(3).map(|(h, d)| json!({"from": split_key(src_of.get(h).cloned().unwrap_or_else(|| h.clone()).as_str()), "to": split_key(h), "levels": d})).collect();
        let histogram: Vec<Value> = histo
            .iter()
            .map(|(l, c)| json!({"levels": l, "count": c}))
            .collect();
        // §7-8 收口：空 rows 细分——无 reg（sink_keys 空）＝0（「没有 reg」是 0 不是 null——半加器案钉死）；
        // 有 reg 但全不可达＝Null（「没有路」⛔ 冒充「0 级路」——与不可达免进 rows 同律，环案/截断案同款）。
        let max_levels: Value = match worst_rows.first() {
            Some((_, d)) => json!(d),
            None if sink_keys.is_empty() => json!(0),
            None => Value::Null,
        };
        (
            json!({"maxLevels": max_levels, "worst": worst, "histogram": histogram, "__worstLen": worst_rows.len()}),
            false,
        )
    };

    let mut out = json!({ "ok": true, "path": path, "combinationalLoopPresent": loop_present });
    // R481/#222 真因：上游 graph_model_json 的 64KB 回包帽先把 cells/nets 折半留头，
    // 本内核拿到的就是**不完整模型**（实测 18000 门只剩 141 cells）⇒ maxLevels 低报。
    // 旧形完全没传播这个旗标（graph_impact 早已 `if r["truncated"]`）。
    let upstream_truncated = reply
        .get("truncated")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let mut truncated = upstream_truncated;
    // DAG 撞帽那段也要进 truncated（防御；旧形只有 pairs.is_none() 才置＝静默截断）。
    let mut dag_truncated_any = false;
    if wanted.contains("inputToReg") {
        out["inputToReg"] = if loop_present {
            json!({"maxLevels": Value::Null, "worst": [], "histogram": []})
        } else {
            let (s, dag_truncated) = section_of(&pure_sources);
            if dag_truncated {
                truncated = true;
                dag_truncated_any = true;
            }
            json!({"maxLevels": s["maxLevels"], "worst": s["worst"], "histogram": s["histogram"]})
        };
    }
    if wanted.contains("regToReg") {
        if loop_present {
            out["regToReg"] = json!({"maxLevels": Value::Null, "worst": [], "pairs": Value::Null});
        } else {
            let (s, dag_truncated) = section_of(&reg_sources);
            if dag_truncated {
                truncated = true;
                dag_truncated_any = true;
            }
            let sink_set: std::collections::HashSet<String> = sink_keys.iter().cloned().collect();
            let pairs = reachable_pairs(&cg, &reg_sources, &sink_set);
            if pairs.is_none() {
                truncated = true;
            } // 预算撞帽＝pairs 如实 null＋truncated（⛔ 编数）
            out["regToReg"] =
                json!({"maxLevels": s["maxLevels"], "worst": s["worst"], "pairs": pairs});
        }
    }
    // 时钟/复位树：net 级直算（一 net 一树）；不依赖 DAG（有环也照跑）。
    // 端口按类型分派：Dff/FSM 的口名就是 clk/arst；Memory 是 rdNclk/wrNclk/rdNarst（后缀匹配）。
    // reaches 按类型实算 {dff,memory,fsm}（旧形恒 {dff:n,memory:0,fsm:0}——词表扩展后三族都在树上）。
    let tree_for = |port: &str| -> Value {
        let mut rows: Vec<Value> = Vec::new();
        for n in &nets_v {
            let mut dff = 0i64;
            let mut memory = 0i64;
            let mut fsm = 0i64;
            let mut fanout = 0i64;
            for m in n
                .get("members")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                let ty = type_of(&gstr(m.get("cell")));
                let p = gstr(m.get("port"));
                let hit = match ty.as_str() {
                    "Dff" | "FSM" => p == port,
                    "Memory" => {
                        if port == "clk" {
                            p.ends_with("clk")
                        } else {
                            p.ends_with(port)
                        }
                    }
                    _ => false,
                };
                if !hit {
                    continue;
                }
                fanout += 1;
                match ty.as_str() {
                    "Dff" => dff += 1,
                    "Memory" => memory += 1,
                    "FSM" => fsm += 1,
                    _ => {}
                }
            }
            if fanout == 0 {
                continue;
            }
            rows.push(json!({"net": gstr(n.get("name")), "fanout": fanout, "reaches": {"dff": dff, "memory": memory, "fsm": fsm}}));
        }
        rows.sort_by(|a, b| {
            a["net"]
                .as_str()
                .unwrap_or("")
                .cmp(b["net"].as_str().unwrap_or(""))
        });
        json!({"nets": rows})
    };
    if wanted.contains("clockTree") {
        out["clockTree"] = tree_for("clk");
    }
    if wanted.contains("resetTree") {
        out["resetTree"] = tree_for("arst");
    }

    if loop_present {
        out["note"] = json!("组合环在场⇒inputToReg/regToReg 的 maxLevels 如实 null（不会在环上编数）；环的清单走 graph.loops；clockTree/resetTree 不依赖 DAG 照常");
    }
    if upstream_truncated {
        // 上游回包截断＝真可达的低报源：模型少了一半，级数自然可能低报，⛔ 静默（与 TS 正本逐字同款）。
        let prev = out.get("note").and_then(|v| v.as_str()).unwrap_or("");
        let add = "graph.read 64KB 回包帽已截断模型⇒本工具拿到的 cells/nets 不完整，maxLevels/worst 可能低报（truncated:true，别当全量时序用）；缩小设计或 include 分块再查";
        out["note"] = json!(if prev.is_empty() {
            add.to_string()
        } else {
            format!("{}；{}", prev, add)
        });
    }
    if dag_truncated_any {
        // R481/#222：撞帽成因点名，⛔ 让读者把 null 误读成环案（与 TS 正本逐字同款）。
        let prev = out.get("note").and_then(|v| v.as_str()).unwrap_or("");
        let add = "DAG 最长路撞 GRAPH_ANALYSIS_BUDGET⇒截断段 maxLevels 如实 null（⛔ 拿不完整 DP 低报）；truncated:true，缩小设计或分块再查";
        out["note"] = json!(if prev.is_empty() {
            add.to_string()
        } else {
            format!("{}；{}", prev, add)
        });
    }
    out["truncated"] = json!(truncated);
    out["basis"] = json!({"path": path, "bytes": bytes, "parser": "graph.read+timing/1"});
    out["caveats"] = json!(caveats);
    Ok(out)
}

/// `graph.cdc` 镜像（P2-2·设计稿 §3.5）：时钟域 CDC 候选（启发式，明确标注）。正本＝shared/graphCdc.ts::cdcReply；
/// 本函数逐格镜像（域标定＝Dff.clk 落点 net、跨域边＝comb 图逐源 BFS、同步器图案＝同 net 直挂同域链）。
/// 对拍＝graphCdcFixtures.json。severity 一律 info（「请人看一眼」⛔ 报成 error）。
pub(crate) fn graph_cdc_reply(
    path: &str,
    bytes: usize,
    text: &str,
    _args: &Value,
) -> Result<Value, GraphFail> {
    const BUDGET: i64 = 20000; // GRAPH_ANALYSIS_BUDGET（族同尺）
    let reply = graph_model_json(path, bytes, text, None)?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();
    let type_of = |id: &str| -> String {
        cells_v
            .iter()
            .find(|x| gstr(x.get("id")) == id)
            .map(|x| gstr(x.get("type")))
            .unwrap_or_default()
    };
    let caveats = json!([
        "同名时钟经不同端口进图会被判成两域（误报）",
        "分频器输出被当新域（半正确）",
        "门控时钟/时钟 mux 不识别（漏报＋误报皆有）",
        "likely-synced 只认 ≥2 级背靠背 DFF 直挂链一种图案（链间无组合逻辑＝同 net），其他同步方案（握手、FIFO）全漏",
        "severity 一律 info——它是「请人去这里看一眼」不是「这里坏了」；域锚集只认 Dff.clk（FSM.clk/Memory 的 rdNclk/wrNclk 不参与域标定，跨域路径经它们的穿越边被时序断边挡住＝漏报如实；扩域属后续刀）",
    ]);

    // ① 域标定：clk net ⇐ Dff.clk 端口落点
    let dffs: Vec<String> = cells_v
        .iter()
        .filter(|c| gstr(c.get("type")) == "Dff")
        .map(|c| gstr(c.get("id")))
        .collect();
    let mut clk_net_of: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    let mut dom_seq: Vec<(String, Vec<String>)> = Vec::new(); // 保序
    for n in &nets_v {
        let name = gstr(n.get("name"));
        for m in n
            .get("members")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            if gstr(m.get("port")) != "clk" || type_of(&gstr(m.get("cell"))) != "Dff" {
                continue;
            }
            let cell = gstr(m.get("cell"));
            clk_net_of.insert(cell.clone(), name.clone());
            match dom_seq.iter_mut().find(|(k, _)| k == &name) {
                Some((_, v)) => v.push(cell),
                None => dom_seq.push((name.clone(), vec![cell])),
            }
        }
    }
    let mut domains: Vec<Value> = Vec::new();
    let mut multi_driven: Vec<String> = Vec::new(); // §7-8 收口：多驱动时钟网——root 只点名第一个，caveat 点名（与 undriven 由 drc 管同款口径）
    for (name, seq) in &dom_seq {
        let n = nets_v.iter().find(|x| gstr(x.get("name")) == *name);
        let drivers = n.and_then(|x| x.get("drivers")).and_then(|v| v.as_array());
        let root = drivers
            .and_then(|a| a.first())
            .cloned()
            .unwrap_or(Value::Null);
        if drivers.map(|a| a.len()).unwrap_or(0) > 1 {
            multi_driven.push(name.clone());
        }
        domains.push(json!({"name": name, "root": root, "seqCells": seq.len()}));
    }
    domains.sort_by(|a, b| {
        a["name"]
            .as_str()
            .unwrap_or("")
            .cmp(b["name"].as_str().unwrap_or(""))
    });
    let dom_of = |dff: &str| -> Option<String> { clk_net_of.get(dff).cloned() };

    // ② 跨域边：逐 Dff.out BFS（comb 图）到 Dff.in
    let cg = build_comb_graph(&cells_v, &nets_v);
    let sink_of: std::collections::HashMap<String, String> = dffs
        .iter()
        .map(|d| (format!("{d}::in"), d.clone()))
        .collect();
    let mut truncated = false;
    let mut budget = BUDGET;
    let mut crossings: Vec<Value> = Vec::new();
    for from in &dffs {
        let dom_from = dom_of(from);
        let start = format!("{from}::out");
        let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
        seen.insert(start.clone());
        let mut q: std::collections::VecDeque<String> = std::collections::VecDeque::new();
        q.push_back(start);
        while let Some(u) = q.pop_front() {
            budget -= 1;
            if budget < 0 {
                truncated = true;
                break;
            }
            if let Some(ui) = cg.idx.get(&u) {
                for (to, _) in &cg.adj[*ui].1 {
                    if seen.insert(to.clone()) {
                        q.push_back(to.clone());
                    }
                }
            }
        }
        for sk in &seen {
            let to = match sink_of.get(sk) {
                Some(t) => t,
                None => continue,
            };
            if to == from {
                continue;
            } // 自身反馈＝同域同颗——不是跨域
            let dom_to = dom_of(to);
            if dom_from.is_none() || dom_to.is_none() || dom_from == dom_to {
                continue;
            }
            // ③ 同步器图案：to 侧起沿「同 net 直挂同域 Dff.in」数链长（链间无组合逻辑＝同并查集组）
            let mut chain_len = 0i64;
            let mut cur = to.clone();
            // C2（R517）：链走 visited 集——原先唯一防回头守卫 `!= cur` 只排除当前颗，
            // 同域两颗 Dff 互接 Q→D（A↔B 永远交替）＝无限循环（②步 BFS 有 seen，③步原先
            // 漏配同一顶帽子；两翼同形，graphCdc.ts 镜像同补）。visited 亦含自环排除。
            let mut chain_seen: std::collections::HashSet<String> =
                std::collections::HashSet::new();
            chain_seen.insert(cur.clone());
            loop {
                let cur_out_net = nets_v.iter().find(|n| {
                    n.get("members")
                        .and_then(|v| v.as_array())
                        .map(|a| {
                            a.iter()
                                .any(|m| gstr(m.get("cell")) == cur && gstr(m.get("port")) == "out")
                        })
                        .unwrap_or(false)
                });
                let next = cur_out_net
                    .and_then(|n| n.get("members"))
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default()
                    .into_iter()
                    .find(|m| {
                        gstr(m.get("port")) == "in"
                            && type_of(&gstr(m.get("cell"))) == "Dff"
                            && dom_of(&gstr(m.get("cell"))) == dom_to
                            && !chain_seen.contains(&gstr(m.get("cell")))
                    });
                chain_len += 1;
                match next {
                    Some(m) => {
                        let nc = gstr(m.get("cell"));
                        chain_seen.insert(nc.clone());
                        cur = nc;
                    }
                    None => break,
                }
            }
            let mut row = json!({
                "from": {"cell": from, "port": "out", "domain": dom_from},
                "to": {"cell": to, "port": "in", "domain": dom_to},
                "verdict": if chain_len >= 2 { "likely-synced" } else { "unsynchronized" },
                "severity": "info",
            });
            if chain_len >= 2 {
                row["syncChainLen"] = json!(chain_len);
            }
            crossings.push(row);
        }
    }
    crossings.sort_by(|a, b| {
        let ka = format!(
            "{}→{}",
            a["from"]["cell"].as_str().unwrap_or(""),
            a["to"]["cell"].as_str().unwrap_or("")
        );
        let kb = format!(
            "{}→{}",
            b["from"]["cell"].as_str().unwrap_or(""),
            b["to"]["cell"].as_str().unwrap_or("")
        );
        ka.cmp(&kb)
    });

    let dangling: Vec<String> = dffs
        .iter()
        .filter(|d| dom_of(d).is_none())
        .cloned()
        .collect();
    let note = if !dangling.is_empty() {
        Some(format!("有 Dff 的 clk 端口没接进任何 net（{}）⇒它们不参与跨域判定（域标签缺席＝如实漏报，不会猜一颗域）", dangling.join("、")))
    } else {
        None
    };
    let mut caveats_v: Vec<Value> = caveats.as_array().cloned().unwrap_or_default();
    // §7-8 收口：多驱动时钟网的 root 只点名第一个 driver（⛔ 改形状）——caveat 点名网清单，冲突判定由 graph.drc 管
    if !multi_driven.is_empty() {
        multi_driven.sort();
        caveats_v.push(json!(format!(
            "多驱动时钟网（{}）的 root 只点名第一个 driver——多驱动冲突由 graph.drc 管",
            multi_driven.join("、")
        )));
    }
    let mut out = json!({
        "ok": true, "path": path, "domains": domains, "crossings": crossings, "truncated": truncated,
        "basis": {"path": path, "bytes": bytes, "parser": "graph.read+cdc/1"},
        "caveats": caveats_v,
    });
    if let Some(n) = note {
        out["note"] = json!(n);
    }
    if truncated {
        let prior = out
            .get("note")
            .and_then(|n| n.as_str())
            .map(|s| format!("{s}；"))
            .unwrap_or_default();
        out["note"] = json!(format!(
            "{prior}逐源 BFS 预算撞帽（{BUDGET}）——crossings 可能不全（别把截断当全量）"
        ));
    }
    Ok(out)
}

/// `graph.expr` 镜像（R488·设计稿 §3·第五种投影）：assign 链三件套（exprLines＋cellMap＋omissions）。
/// 正本＝shared/graphExpr.ts::exprReply；本函数逐格镜像：expand/outputs 先验（报 graph.expr 名——词表一颗主人）
/// → 完整模型层（`graph_model_json`＝无帽完整模型，与 TS `graphReadReply({envelopeCap:false})` 层拆同构）
/// → 参数层＋links 直读 .djs 原文（full 按 flatten 同款 `实例/内层` 前缀递归——递归条件镜像，⛔ 第二份展开语义）
/// → 逐器件发行（行序＝cells 回包序；黑盒族内联短编号 cN）→ omissions 五计数（判据与 graph.drc 同源，全模型口径）
/// → outputs 锥定点迭代（副作用行随同 cell 保）→ 64KB 拒单帽（⛔ 截断冒充全表达式，§3.3——出路是 outputs 收窄）。
/// 对拍＝graphExprFixtures.json（cargo `graph_expr_fixture_parity` × vitest graphExpr.test.ts）。
/// verdict 支透传；GraphFail 由臂折 TOO_LARGE/BAD_ARGS 信封。
/// ⚠ 与 TS 的两处在册差（graph_flatten 同款先例，夹具无案）：TS `String(null)`＝'null' 而本侧 str_of＝''
/// （links 端点 id:null／Dff initial:null 的极边角）。
pub(crate) fn graph_expr_reply(
    path: &str,
    bytes: usize,
    text: &str,
    expand_v: Option<&Value>,
    outputs_v: Option<&Value>,
) -> Result<Value, GraphFail> {
    const REPLY_CAP: usize = 65536; // GRAPH_REPLY_CAP 同数——本工具自己的输出拒单帽（模型层帽另算）
                                    // expand 先验（报 graph.expr 名）再透传——词表一颗主人
    let expand = match expand_v {
        None => "shallow".to_string(),
        Some(v) => {
            let s = gstr(Some(v));
            if !["none", "shallow", "full"].contains(&s.as_str()) {
                return Err(GraphFail::BadArgs(format!(
                    "graph.expr 的 expand 词表外：{}（只认 none/shallow/full，缺省 shallow）",
                    serde_json::to_string(v).unwrap_or_default()
                )));
            }
            s
        }
    };
    let outputs: Option<Vec<String>> = match outputs_v {
        None => None,
        Some(v) => {
            let a = match v.as_array() {
                Some(a) if a.iter().all(|x| x.is_string()) => a,
                _ => return Err(GraphFail::BadArgs("graph.expr 的 outputs 要是 net 名数组（本图 net 名走 graph.read 的 nets[].name）".to_string())),
            };
            if a.is_empty() {
                return Err(GraphFail::BadArgs(
                    "graph.expr 的 outputs 给了空数组——要收窄就给 net 名，不收窄就别带这键"
                        .to_string(),
                ));
            }
            Some(a.iter().map(|x| gstr(Some(x))).collect())
        }
    };

    // 完整模型层（envelopeCap:false 同构＝免 64KB 截断——本工具输出另有拒单帽）
    let reply = graph_model_json(path, bytes, text, Some(&json!(expand)))?;
    let cells_v = match reply.get("cells").and_then(|c| c.as_array()) {
        Some(a) => a.clone(),
        None => return Ok(reply), // verdict 支（PARSE_ERROR）原样透传
    };
    let nets_v = reply
        .get("nets")
        .and_then(|n| n.as_array())
        .cloned()
        .unwrap_or_default();
    let unknown_ports_v = reply
        .get("unknownPorts")
        .and_then(|u| u.as_array())
        .cloned()
        .unwrap_or_default();

    // ── net 名 ↔ 端口键索引（后写胜＝TS Map.set 同款） ──
    let mut net_of: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for n in &nets_v {
        let name = gstr(n.get("name"));
        for m in n
            .get("members")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            net_of.insert(
                format!("{}::{}", gstr(m.get("cell")), gstr(m.get("port"))),
                name.clone(),
            );
        }
    }

    // ── 参数层＋links 直读原文（full 按 flatten 同款前缀递归——递归条件镜像，⛔ 第二份展开语义） ──
    struct LinkLite {
        src_id: Option<String>,
        src_port: Option<String>,
        tgt_id: Option<String>,
        tgt_port: Option<String>,
    }
    let parsed: Value = match serde_json::from_str::<Value>(text) {
        Ok(p) => p,
        Err(_) => return Ok(reply), // 不可达（上游已过同一 parse）——防御
    };
    let mut params: std::collections::HashMap<String, Value> = std::collections::HashMap::new();
    let mut links: Vec<LinkLite> = Vec::new();
    fn walk(
        list: &[Value],
        chain: &str,
        expand: &str,
        params: &mut std::collections::HashMap<String, Value>,
        links: &mut Vec<LinkLite>,
    ) {
        for c in list {
            if !c.is_object() {
                continue;
            }
            if c.get("isLink").map(|v| js_truthy(v)).unwrap_or(false) {
                // TS pre()：chain 空／端点非对象／缺 id ⇒ 原样；否则 id 前缀化（内层连线端点同步前缀）
                let pre = |e: &Value| -> Value {
                    if chain.is_empty() || !e.is_object() || e.get("id").is_none() {
                        return e.clone();
                    }
                    let mut o = e.clone();
                    o.as_object_mut()
                        .unwrap()
                        .insert("id".into(), json!(format!("{chain}/{}", gstr(e.get("id")))));
                    o
                };
                let s = pre(c.get("source").unwrap_or(&Value::Null));
                let tg = pre(c.get("target").unwrap_or(&Value::Null));
                links.push(LinkLite {
                    src_id: if s.is_object() {
                        s.get("id").map(|v| gstr(Some(v)))
                    } else {
                        None
                    },
                    src_port: if s.is_object() {
                        s.get("port").map(|v| gstr(Some(v)))
                    } else {
                        None
                    },
                    tgt_id: if tg.is_object() {
                        tg.get("id").map(|v| gstr(Some(v)))
                    } else {
                        None
                    },
                    tgt_port: if tg.is_object() {
                        tg.get("port").map(|v| gstr(Some(v)))
                    } else {
                        None
                    },
                });
                continue;
            }
            let raw_id = gstr(c.get("id"));
            let id = if chain.is_empty() {
                raw_id
            } else {
                format!("{chain}/{raw_id}")
            };
            params.insert(
                id.clone(),
                if chain.is_empty() {
                    c.clone()
                } else {
                    let mut r = c.clone();
                    r.as_object_mut()
                        .unwrap()
                        .insert("id".into(), json!(id.clone()));
                    r
                },
            );
            if gstr(c.get("type")) == "Subcircuit"
                && expand == "full"
                && graph_subcircuit_ports(c).is_some()
            {
                let inner = c
                    .get("subcircuitGraph")
                    .and_then(|g| g.get("cells"))
                    .and_then(|x| x.as_array())
                    .cloned()
                    .unwrap_or_default();
                walk(&inner, &id, expand, params, links);
            }
        }
    }
    let raw_cells = parsed
        .get("cells")
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();
    walk(&raw_cells, "", &expand, &mut params, &mut links);

    // ── 逐器件发行（行序＝cells 回包序） ──
    struct LineRec {
        text: String,
        driven: Option<String>,
        cell: String,
        deps: Vec<String>,
    }
    let mut lines: Vec<LineRec> = Vec::new();
    /// TS sn()：net 缺席＝`?` 占位（输入侧保留）
    fn sn(x: Option<&String>) -> String {
        match x {
            None => "?".to_string(),
            Some(s) => s.clone(),
        }
    }
    /// TS posInt：floor(Number(v))，有限且 >0 才用，否则退 dflt
    fn pos_int(v: Option<&Value>, dflt: i64) -> i64 {
        let n = js_num(v.cloned().unwrap_or(Value::Null)).floor();
        if n.is_finite() && n > 0.0 {
            n as i64
        } else {
            dflt
        }
    }
    /// TS ann()：行旁注 `  // cN:Type`（extra 非空带一空格前缀）
    fn ann(c_n: &str, t: &str, extra: &str) -> String {
        if extra.is_empty() {
            format!("  // {c_n}:{t}")
        } else {
            format!("  // {c_n}:{t} {extra}")
        }
    }
    for (ci, cell) in cells_v.iter().enumerate() {
        let id = gstr(cell.get("id"));
        let c_n = format!("c{}", ci + 1);
        let t = gstr(cell.get("type"));
        let raw = params.get(&id);
        // IO 族不发行（输入＝自由变量叶子、输出＝观测点——net 名即接口）
        if [
            "Input",
            "Button",
            "NumEntry",
            "Output",
            "Lamp",
            "NumDisplay",
            "Display7",
        ]
        .contains(&t.as_str())
        {
            continue;
        }
        let ps: Vec<(String, &'static str, i64)> = cell
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .map(|p| {
                (
                    gstr(p.get("name")),
                    if gstr(p.get("dir")) == "in" {
                        "in"
                    } else {
                        "out"
                    },
                    p.get("bits").and_then(|b| b.as_i64()).unwrap_or(1),
                )
            })
            .collect();
        let in_ps: Vec<(String, i64)> = ps
            .iter()
            .filter(|p| p.1 == "in")
            .map(|p| (p.0.clone(), p.2))
            .collect();
        let out_ps: Vec<(String, i64)> = ps
            .iter()
            .filter(|p| p.1 == "out")
            .map(|p| (p.0.clone(), p.2))
            .collect();
        let net_at =
            |port: &str| -> Option<String> { net_of.get(&format!("{id}::{port}")).cloned() };
        let in_nets: Vec<Option<String>> = in_ps.iter().map(|p| net_at(&p.0)).collect();
        let args: Vec<String> = in_nets.iter().map(|x| sn(x.as_ref())).collect();
        let out_net: Option<String> = out_ps.first().and_then(|p| net_at(&p.0));
        let in_deps: Vec<String> = in_nets.iter().filter_map(|x| x.clone()).collect();
        let a0 = args.first().cloned().unwrap_or_else(|| "?".to_string());
        let mut emit = |text: String, driven: Option<String>, cell_tag: &str, deps: Vec<String>| {
            lines.push(LineRec {
                text,
                driven,
                cell: cell_tag.to_string(),
                deps,
            });
        };

        if t == "Annotation" {
            emit(
                format!("// {c_n}:Annotation {}", gstr(cell.get("label")))
                    .trim_end()
                    .to_string(),
                None,
                &c_n,
                vec![],
            );
            continue;
        }
        if t == "Clock" {
            let Some(out_net) = out_net else { continue }; // 未连接输出口不发行（进 unconnectedOut）
            let p = pos_int(raw.and_then(|r| r.get("propagation")), 100); // io.mjs 缺省 100
            emit(
                format!(
                    "{out_net} = CLK[{c_n}]{}",
                    ann(&c_n, &t, &format!("half-period={p}ms"))
                ),
                Some(out_net),
                &c_n,
                vec![],
            );
            continue;
        }
        if t == "Constant" {
            let Some(out_net) = out_net else { continue };
            // djsVerilog L246-247 同源三行（⛔ 跨档导 helper——与 TS 内核各写各的）
            let cv_raw = match raw.and_then(|r| r.get("constant")) {
                Some(v) => str_of(v),
                None => "0".to_string(),
            };
            let cv: String = cv_raw.chars().filter(|ch| "01xXzZ".contains(*ch)).collect();
            let cv = if cv.is_empty() { "0".to_string() } else { cv };
            emit(
                format!(
                    "{out_net} = {}'b{}{}",
                    cv.chars().count(),
                    cv,
                    ann(&c_n, &t, "")
                ),
                Some(out_net),
                &c_n,
                vec![],
            );
            continue;
        }
        let op_row = match t.as_str() {
            // (op, negated)：OPS／NEG_OPS 两表并一格
            "And" => Some(("&", false)),
            "Or" => Some(("|", false)),
            "Xor" => Some(("^", false)),
            "Nand" => Some(("&", true)),
            "Nor" => Some(("|", true)),
            "Xnor" => Some(("^", true)),
            _ => None,
        };
        if let Some((op, negated)) = op_row {
            let Some(out_net) = out_net else { continue };
            let joined = args.join(&format!(" {op} "));
            let body = if negated {
                format!("~({joined})")
            } else {
                joined
            };
            emit(
                format!("{out_net} = {body}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "Not" {
            let Some(out_net) = out_net else { continue };
            emit(
                format!("{out_net} = ~{a0}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        let ar2 = match t.as_str() {
            "Addition" => Some("+"),
            "Subtraction" => Some("-"),
            "Multiplication" => Some("*"),
            "Division" => Some("/"),
            "Modulo" => Some("%"),
            "Power" => Some("**"),
            "ShiftLeft" => Some("<<"),
            "ShiftRight" => Some(">>"),
            _ => None,
        };
        if let Some(op) = ar2 {
            let Some(out_net) = out_net else { continue };
            let a1 = args.get(1).cloned().unwrap_or_else(|| "?".to_string());
            emit(
                format!("{out_net} = {a0} {op} {a1}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        let cmp = match t.as_str() {
            "Eq" => Some("=="),
            "Ne" => Some("!="),
            "Lt" => Some("<"),
            "Le" => Some("<="),
            "Gt" => Some(">"),
            "Ge" => Some(">="),
            _ => None,
        };
        if let Some(op) = cmp {
            let Some(out_net) = out_net else { continue };
            let a1 = args.get(1).cloned().unwrap_or_else(|| "?".to_string());
            emit(
                format!("{out_net} = ({a0} {op} {a1}){}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "Negation" || t == "UnaryPlus" {
            let Some(out_net) = out_net else { continue };
            let sign = if t == "Negation" { "-" } else { "+" };
            emit(
                format!("{out_net} = {sign}{a0}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        let red = match t.as_str() {
            "AndReduce" => Some("&"),
            "NandReduce" => Some("~&"),
            "OrReduce" => Some("|"),
            "NorReduce" => Some("~|"),
            "XorReduce" => Some("^"),
            "XnorReduce" => Some("~^"),
            _ => None,
        };
        if let Some(op) = red {
            let Some(out_net) = out_net else { continue };
            emit(
                format!("{out_net} = {op}{a0}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "Repeater" {
            let Some(out_net) = out_net else { continue };
            emit(
                format!("{out_net} = {a0}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "ZeroExtend" {
            let Some(out_net) = out_net else { continue };
            let pad = (out_ps.first().map(|p| p.1).unwrap_or(1)
                - in_ps.first().map(|p| p.1).unwrap_or(1))
            .max(0);
            emit(
                format!("{out_net} = {{{pad}'b0, {a0}}}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "SignExtend" {
            let Some(out_net) = out_net else { continue };
            emit(
                format!(
                    "{out_net} = SEXT[{c_n}: {}>{}]({a0}){}",
                    in_ps.first().map(|p| p.1).unwrap_or(1),
                    out_ps.first().map(|p| p.1).unwrap_or(1),
                    ann(&c_n, &t, "")
                ),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "BusSlice" {
            let Some(out_net) = out_net else { continue };
            let sl = raw.and_then(|r| r.get("slice"));
            let nf = js_num(
                sl.and_then(|s| s.get("first"))
                    .cloned()
                    .unwrap_or(Value::Null),
            )
            .floor();
            let first = if nf.is_finite() && nf >= 0.0 {
                nf as i64
            } else {
                0
            };
            let count = pos_int(
                sl.and_then(|s| s.get("count")),
                out_ps.first().map(|p| p.1).unwrap_or(1),
            );
            let body = if count <= 1 {
                format!("{a0}[{first}]")
            } else {
                format!("{a0}[{}:{first}]", first + count - 1)
            };
            emit(
                format!("{out_net} = {body}{}", ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "BusGroup" {
            let Some(out_net) = out_net else { continue };
            emit(
                format!("{out_net} = {{{}}}{}", args.join(", "), ann(&c_n, &t, "")),
                Some(out_net),
                &c_n,
                in_deps,
            );
            continue;
        }
        if t == "BusUngroup" {
            // LSB-first 累加（bus.mjs operation：pos 从 0 累加 groups[k]）——out0＝in[gbits0-1:0]
            let in_net = net_at("in");
            let mut lo: i64 = 0;
            for op in &out_ps {
                let g = if op.1 > 0 { op.1 } else { 1 };
                if let Some(on) = net_at(&op.0) {
                    let body = if g <= 1 {
                        format!("{}[{lo}]", sn(in_net.as_ref()))
                    } else {
                        format!("{}[{}:{lo}]", sn(in_net.as_ref()), lo + g - 1)
                    };
                    emit(
                        format!("{on} = {body}{}", ann(&c_n, &t, "")),
                        Some(on),
                        &c_n,
                        if in_net.is_none() {
                            vec![]
                        } else {
                            vec![in_net.clone().unwrap()]
                        },
                    );
                }
                lo += g;
            }
            continue;
        }
        if t == "Mux" || t == "Mux1Hot" || t == "MuxSparse" {
            let Some(out_net) = out_net else { continue };
            let sel_net = net_at("sel");
            let selw = ps.iter().find(|p| p.0 == "sel").map(|p| p.2).unwrap_or(1);
            let rows: Vec<&(String, i64)> = in_ps.iter().filter(|p| p.0 != "sel").collect();
            let row_nets: Vec<Option<String>> = rows.iter().map(|p| net_at(&p.0)).collect();
            let deps: Vec<String> = std::iter::once(sel_net.clone())
                .chain(row_nets.iter().cloned())
                .filter_map(|x| x)
                .collect();
            if t == "Mux" && selw == 1 && rows.len() == 2 {
                // mux.mjs muxInput: i => i（sel=1 选 in1）——selw=1 三目＝sel ? in1 : in0
                emit(
                    format!(
                        "{out_net} = {} ? {} : {}{}",
                        sn(sel_net.as_ref()),
                        sn(row_nets.get(1).and_then(|v| v.as_ref())),
                        sn(row_nets.first().and_then(|v| v.as_ref())),
                        ann(&c_n, &t, "")
                    ),
                    Some(out_net),
                    &c_n,
                    deps,
                );
            } else {
                emit(
                    format!(
                        "{out_net} = MUX[{c_n}:{selw}]({}, {}){}",
                        sn(sel_net.as_ref()),
                        row_nets
                            .iter()
                            .map(|x| sn(x.as_ref()))
                            .collect::<Vec<String>>()
                            .join(", "),
                        ann(&c_n, &t, "")
                    ),
                    Some(out_net),
                    &c_n,
                    deps,
                );
            }
            continue;
        }
        if t == "Dff" {
            let Some(out_net) = out_net else { continue };
            let has_clk = ps.iter().any(|p| p.0 == "clk");
            let d = net_at("in");
            let clk = if has_clk { net_at("clk") } else { None };
            let mut extras: Vec<String> = Vec::new();
            let mut extra_nets: Vec<String> = Vec::new();
            for p in &in_ps {
                if p.0 == "in" || p.0 == "clk" {
                    continue;
                }
                let nv = net_at(&p.0);
                extras.push(format!("{}={}", p.0, sn(nv.as_ref())));
                if let Some(nv) = &nv {
                    extra_nets.push(nv.clone());
                }
            }
            let head = if has_clk {
                format!("DFF[{c_n}]({}, {}", sn(clk.as_ref()), sn(d.as_ref()))
            } else {
                format!("DLATCH[{c_n}]({}", sn(d.as_ref()))
            };
            let init_note = match raw.and_then(|r| r.get("initial")) {
                None => String::new(),
                Some(v) => format!(" initial={}", str_of(v)),
            };
            let extras_part = if extras.is_empty() {
                String::new()
            } else {
                format!("; {}", extras.join(", "))
            };
            let mut deps: Vec<String> = Vec::new();
            if let Some(d) = &d {
                deps.push(d.clone());
            }
            if let Some(c) = &clk {
                deps.push(c.clone());
            }
            deps.extend(extra_nets);
            emit(
                format!(
                    "{out_net} = {head}{extras_part}){}",
                    ann(&c_n, &t, &init_note)
                ),
                Some(out_net),
                &c_n,
                deps,
            );
            continue;
        }
        if t == "FSM" {
            let Some(out_net) = out_net else { continue };
            let fi = net_at("in");
            let fc = net_at("clk");
            let fa = net_at("arst");
            emit(
                format!(
                    "{out_net} = FSM[{c_n}]({}, {}, {}){}",
                    sn(fi.as_ref()),
                    sn(fc.as_ref()),
                    sn(fa.as_ref()),
                    ann(&c_n, &t, "")
                ),
                Some(out_net),
                &c_n,
                [fi, fc, fa].into_iter().flatten().collect(),
            );
            continue;
        }
        if t == "Memory" {
            // 配置注（words/abits/bits）附首行旁注；无任何 rd/wr 口⇒裸 MEM 行（端口表空＝unconnectedOut 无从计它，⛔ 静默丢）
            let wn = js_num(
                raw.and_then(|r| r.get("words"))
                    .cloned()
                    .unwrap_or(Value::Null),
            )
            .floor();
            let an = js_num(
                raw.and_then(|r| r.get("abits"))
                    .cloned()
                    .unwrap_or(Value::Null),
            )
            .floor();
            let cell_bits = cell
                .get("bits")
                .and_then(|b| b.as_i64())
                .unwrap_or(1)
                .max(1);
            let w_str = if wn.is_finite() && wn > 0.0 {
                (wn as i64).to_string()
            } else {
                "?".to_string()
            };
            let a_str = if an.is_finite() && an > 0.0 {
                (an as i64).to_string()
            } else {
                "?".to_string()
            };
            let cfg = format!("words={w_str} abits={a_str} bits={cell_bits}");
            let mut note_attached = false;
            let mut rd: std::collections::HashMap<String, Vec<(String, Option<String>)>> =
                std::collections::HashMap::new();
            let mut wr: std::collections::HashMap<String, Vec<(String, Option<String>)>> =
                std::collections::HashMap::new();
            for p in &ps {
                let (is_rd, tail) = if let Some(r) = p.0.strip_prefix("rd") {
                    (true, r)
                } else if let Some(r) = p.0.strip_prefix("wr") {
                    (false, r)
                } else {
                    continue;
                };
                let digits: String = tail.chars().take_while(|c| c.is_ascii_digit()).collect();
                if digits.is_empty() {
                    continue;
                } // ^(rd|wr)([0-9]+)(.*)$ 无数字段＝不匹配
                let rest = tail[digits.len()..].to_string();
                let kk = format!("{}{}", if is_rd { "rd" } else { "wr" }, digits);
                let bucket = if is_rd { &mut rd } else { &mut wr };
                bucket.entry(kk).or_default().push((rest, net_at(&p.0)));
            }
            let pm_get = |m: &std::collections::HashMap<String, Vec<(String, Option<String>)>>,
                          kk: &str,
                          k: &str|
             -> Option<Option<String>> {
                m.get(kk)
                    .and_then(|v| v.iter().find(|(key, _)| key == k))
                    .map(|(_, v)| v.clone())
            };
            let mut emitted = false;
            let mut rd_keys: Vec<String> = rd.keys().cloned().collect();
            rd_keys.sort(); // kk 字节序＝TS localeCompare（ASCII 段一致）
            for kk in &rd_keys {
                let Some(data) = pm_get(&rd, kk, "data").flatten() else {
                    continue;
                }; // 未连接输出口不发行
                let addr = pm_get(&rd, kk, "addr").flatten();
                let mut extras: Vec<String> = Vec::new();
                let mut dep_nets: Vec<String> = Vec::new();
                for key in ["en", "srst", "arst", "clk"] {
                    let Some(nv) = pm_get(&rd, kk, key) else {
                        continue;
                    };
                    extras.push(format!("{key}={}", sn(nv.as_ref())));
                    if let Some(nv) = nv {
                        dep_nets.push(nv);
                    }
                }
                let extras_part = if extras.is_empty() {
                    String::new()
                } else {
                    format!("; {}", extras.join(", "))
                };
                let suffix = if note_attached {
                    ann(&c_n, &t, "")
                } else {
                    ann(&c_n, &t, &cfg)
                };
                note_attached = true;
                let mut deps: Vec<String> = Vec::new();
                if let Some(a) = &addr {
                    deps.push(a.clone());
                }
                deps.extend(dep_nets);
                emit(
                    format!(
                        "{data} = MEMRD[{c_n}:{kk}]({}{extras_part}){suffix}",
                        sn(addr.as_ref())
                    ),
                    Some(data),
                    &c_n,
                    deps,
                );
                emitted = true;
            }
            let mut wr_keys: Vec<String> = wr.keys().cloned().collect();
            wr_keys.sort();
            for kk in &wr_keys {
                let data = pm_get(&wr, kk, "data").flatten();
                let addr = pm_get(&wr, kk, "addr").flatten();
                let mut extras: Vec<String> = Vec::new();
                let mut dep_nets: Vec<String> = Vec::new();
                for key in ["en", "clk"] {
                    let Some(nv) = pm_get(&wr, kk, key) else {
                        continue;
                    };
                    extras.push(format!("{key}={}", sn(nv.as_ref())));
                    if let Some(nv) = nv {
                        dep_nets.push(nv);
                    }
                }
                let extras_part = if extras.is_empty() {
                    String::new()
                } else {
                    format!("; {}", extras.join(", "))
                };
                let suffix = if note_attached {
                    ann(&c_n, &t, "")
                } else {
                    ann(&c_n, &t, &cfg)
                };
                note_attached = true;
                let mut deps: Vec<String> = Vec::new();
                if let Some(d) = &data {
                    deps.push(d.clone());
                }
                if let Some(a) = &addr {
                    deps.push(a.clone());
                }
                deps.extend(dep_nets);
                emit(
                    format!(
                        "MEMWR[{c_n}:{kk}](data={}, addr={}{extras_part}){suffix}",
                        sn(data.as_ref()),
                        sn(addr.as_ref())
                    ),
                    None,
                    &c_n,
                    deps,
                );
                emitted = true;
            }
            if !emitted {
                emit(
                    format!("MEM[{c_n}](){}", ann(&c_n, &t, &cfg)),
                    None,
                    &c_n,
                    vec![],
                );
            }
            continue;
        }
        if t == "Subcircuit" {
            if expand == "full" && !ps.is_empty() {
                continue;
            } // 内层 `实例/内层` 前缀颗已覆同 net，宿主不发行（仍进 cellMap）
            if !ps.is_empty() {
                let named_args: Vec<String> = in_ps
                    .iter()
                    .enumerate()
                    .map(|(i, p)| format!("{}={}", p.0, args[i]))
                    .collect();
                let ct = gstr(cell.get("celltype"));
                let ct_or_q = if ct.is_empty() { "?" } else { ct.as_str() };
                for op in &out_ps {
                    let Some(on) = net_at(&op.0) else { continue };
                    emit(
                        format!(
                            "{on} = SUB[{c_n}: {ct_or_q}]({}){}",
                            named_args.join(", "),
                            ann(&c_n, &t, "")
                        ),
                        Some(on),
                        &c_n,
                        in_deps.clone(),
                    );
                }
                continue;
            }
            // ps 空⇒UNKNOWN 支（unknownPorts 在册如实）——往下落
        }
        // UNKNOWN（词表外／Subcircuit 无端口表）：从 links 端点重构口（link source＝驱动口、target＝负载口）——
        // driver 口出 LHS 行、无 driver 出副作用行、无 net 出裸行（⛔ 静默丢）。
        {
            let mut drv_ports: Vec<String> = Vec::new();
            let mut load_ports: Vec<String> = Vec::new();
            let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
            for lk in &links {
                if lk.src_id.as_deref() == Some(id.as_str()) {
                    if let Some(sp) = &lk.src_port {
                        if seen.insert(format!("d:{sp}")) {
                            drv_ports.push(sp.clone());
                        }
                    }
                }
                if lk.tgt_id.as_deref() == Some(id.as_str()) {
                    if let Some(tp) = &lk.tgt_port {
                        if seen.insert(format!("l:{tp}")) {
                            load_ports.push(tp.clone());
                        }
                    }
                }
            }
            let load_nets: Vec<Option<String>> = load_ports.iter().map(|p| net_at(p)).collect();
            let load_args = load_nets
                .iter()
                .map(|x| sn(x.as_ref()))
                .collect::<Vec<String>>()
                .join(", ");
            let load_deps: Vec<String> = load_nets.iter().filter_map(|x| x.clone()).collect();
            if drv_ports.is_empty() && load_ports.is_empty() {
                emit(
                    format!("UNKNOWN[{c_n}: {t}](){}", ann(&c_n, &t, "")),
                    None,
                    &c_n,
                    vec![],
                );
            } else if drv_ports.is_empty() {
                emit(
                    format!("UNKNOWN[{c_n}: {t}]({load_args}){}", ann(&c_n, &t, "")),
                    None,
                    &c_n,
                    load_deps,
                );
            } else {
                for dp in &drv_ports {
                    let Some(dn) = net_at(dp) else { continue }; // 未连接驱动口不发行
                    emit(
                        format!(
                            "{dn} = UNKNOWN[{c_n}: {t}]({load_args}){}",
                            ann(&c_n, &t, "")
                        ),
                        Some(dn),
                        &c_n,
                        load_deps.clone(),
                    );
                }
            }
        }
    }

    // ── omissions（全模型口径；判据与 graph.drc 同源） ──
    let known: std::collections::HashSet<String> =
        cells_v.iter().map(|c| gstr(c.get("id"))).collect();
    let mut dangling: i64 = 0;
    let mut by_target: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    for lk in &links {
        let bad = lk.src_id.is_none()
            || lk.src_port.is_none()
            || lk.tgt_id.is_none()
            || lk.tgt_port.is_none();
        if bad {
            dangling += 1;
            continue;
        }
        if known.contains(lk.src_id.as_ref().unwrap())
            && known.contains(lk.tgt_id.as_ref().unwrap())
        {
            *by_target
                .entry(format!(
                    "{}::{}",
                    lk.tgt_id.as_ref().unwrap(),
                    lk.tgt_port.as_ref().unwrap()
                ))
                .or_insert(0) += 1;
        }
    }
    let multi_driver = by_target.values().filter(|v| **v > 1).count() as i64;
    let undriven = nets_v
        .iter()
        .filter(|n| {
            let m = n
                .get("members")
                .and_then(|v| v.as_array())
                .map(|a| !a.is_empty())
                .unwrap_or(false);
            let d = n
                .get("drivers")
                .and_then(|v| v.as_array())
                .map(|a| a.is_empty())
                .unwrap_or(true);
            m && d
        })
        .count() as i64;
    let mut unconnected_out: i64 = 0;
    for c in &cells_v {
        let cid = gstr(c.get("id"));
        for p in c
            .get("ports")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
        {
            if gstr(p.get("dir")) == "out"
                && !net_of.contains_key(&format!("{cid}::{}", gstr(p.get("name"))))
            {
                unconnected_out += 1;
            }
        }
    }

    // ── outputs 锥收窄（定点迭代：行 driven∈cone ⇒ kept，deps 并入；副作用行随同 cell kept 行保） ──
    let mut cone: Option<Value> = None;
    let mut kept: Vec<bool> = vec![true; lines.len()];
    if let Some(outputs) = &outputs {
        let mut valid: Vec<String> = Vec::new(); // 有效名＝nets 序（模型已按名排序）去重保序
        let mut valid_set: std::collections::HashSet<String> = std::collections::HashSet::new();
        for n in &nets_v {
            let nm = gstr(n.get("name"));
            if valid_set.insert(nm.clone()) {
                valid.push(nm);
            }
        }
        let bad_names: Vec<String> = outputs
            .iter()
            .filter(|o| !valid_set.contains(*o))
            .cloned()
            .collect();
        if !bad_names.is_empty() {
            let quoted = bad_names
                .iter()
                .map(|b| serde_json::to_string(&Value::String(b.clone())).unwrap_or_default())
                .collect::<Vec<String>>()
                .join(",");
            let head30 = valid
                .iter()
                .take(30)
                .cloned()
                .collect::<Vec<String>>()
                .join(", ");
            return Err(GraphFail::BadArgs(format!(
                "graph.expr 的 outputs 里 {quoted} 不是本图的 net（有效名（前 30）：{head30}）"
            )));
        }
        let mut cone_nets: std::collections::HashSet<String> = outputs.iter().cloned().collect();
        kept = vec![false; lines.len()];
        loop {
            let mut progress = false;
            for i in 0..lines.len() {
                if kept[i] {
                    continue;
                }
                let ln = &lines[i];
                if let Some(d) = &ln.driven {
                    if cone_nets.contains(d) {
                        kept[i] = true;
                        progress = true;
                        for dep in &ln.deps {
                            cone_nets.insert(dep.clone());
                        }
                    }
                }
            }
            if !progress {
                break;
            }
        }
        for i in 0..lines.len() {
            if kept[i] || lines[i].driven.is_some() {
                continue;
            }
            if (0..lines.len()).any(|j| kept[j] && lines[j].cell == lines[i].cell) {
                kept[i] = true;
            }
        }
        let kept_count = kept.iter().filter(|k| **k).count();
        cone = Some(
            json!({ "roots": outputs, "kept": kept_count, "dropped": lines.len() - kept_count }),
        );
    }

    let expr_lines: Vec<String> = lines
        .iter()
        .enumerate()
        .filter(|(i, _)| kept[*i])
        .map(|(_, l)| l.text.clone())
        .collect();
    // cellMap：无锥＝全模型颗；锥收窄下只收被引颗（cN 编号恒按全模型序，与 exprLines 旁注可互查）
    let referenced: std::collections::HashSet<String> = lines
        .iter()
        .enumerate()
        .filter(|(i, _)| kept[*i])
        .map(|(_, l)| l.cell.clone())
        .collect();
    let mut cell_map: Vec<Value> = Vec::new();
    for (i, cm) in cells_v.iter().enumerate() {
        if outputs.is_some() && !referenced.contains(&format!("c{}", i + 1)) {
            continue;
        }
        cell_map.push(json!({
            "c": format!("c{}", i + 1),
            "id": cm.get("id").cloned().unwrap_or(Value::Null),
            "type": cm.get("type").cloned().unwrap_or(Value::Null),
            "celltype": cm.get("celltype").cloned().unwrap_or(Value::Null),
            "label": cm.get("label").cloned().unwrap_or(Value::Null),
        }));
    }

    let mut out = json!({
        "ok": true,
        "path": path,
        "basis": { "path": path, "bytes": bytes, "parser": "graph.read+expr/1" },
        "expand": expand,
        "exprLines": expr_lines,
        "cellMap": cell_map,
        "omissions": {
            "dangling": dangling,
            "multiDriver": multi_driver,
            "undriven": undriven,
            "unknownPorts": unknown_ports_v.len(),
            "unconnectedOut": unconnected_out,
        },
        "counts": { "cells": cells_v.len(), "nets": nets_v.len(), "lines": 0 },
        "truncated": false,
        "caveats": [
            "expr 是 .djs 的第五种投影（assign 链三件套：表达式体＋cellMap＋omissions），回答「这电路算什么」——结构/锥/病/时序各有正主（graph.read/cone/drc/timingShape），别当全图读数用",
            "粒度＝整线向量（一驱动口一行，不逐位展开）——总线上逐位驱动差异（splitter 位宽方案/slice-gap 病族）不分辨，逐位病走 graph.drc",
            "黑盒族（DFF/DLATCH/FSM/MEMRD/MEMWR/MUX 多行/SEXT/SUB/UNKNOWN）是割点不是展开——Subcircuit 内联走 expand:full，其余黑盒的内部语义不在本工具射程",
            "Memory 只报端口行与配置注（words/abits/bits）——存储内容不会吐出，看内容走画布 MemoryView",
            "omissions 是全模型口径计数（outputs 锥收窄下仍报全局），判据与 graph.drc 同源：dangling＝连线端点缺失、multiDriver＝同一目标口多线、undriven＝有负载无驱动；unknownPorts＝词表外如实、unconnectedOut＝端口表在册口未接线",
        ],
    });
    out["counts"]["lines"] = json!(expr_lines.len());
    if let Some(outputs) = &outputs {
        out["outputs"] = json!(outputs);
        out["cone"] = cone.clone().unwrap_or(Value::Null);
    }
    // 表达式输出拒单帽（⛔ 截断冒充全表达式——§3.3）：超 64KB 带实测字节数拒单，提示 outputs 收窄
    let total = serde_json::to_string(&out).unwrap_or_default().len();
    if total > REPLY_CAP {
        return Err(GraphFail::TooLarge(format!("表达式回包超帽：实测 {total} 字节 > 帽 {REPLY_CAP}（不会拿截断冒充全表达式）——用 outputs 收窄输出锥或分层再打")));
    }
    Ok(out)
}

/// `shared/compileClosure.normalizeRel` 镜像：`a/./b`、`a/../b`、反斜杠 → 干净的 '/' 相对名。
fn normalize_rel(p: &str) -> String {
    let mut out: Vec<&str> = Vec::new();
    let flat = p.replace('\\', "/");
    for seg in flat.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            if !out.is_empty() && out.last() != Some(&"..") {
                out.pop();
            } else {
                out.push("..");
            }
            continue;
        }
        out.push(seg);
    }
    out.join("/")
}

/// `shared/djsVerilog.ident` 镜像：trim → 非 `[A-Za-z0-9_$]` 折 `_` → 空＝`net` → 数字开头补 `n_`。
fn js_ident(raw: &str) -> String {
    let mut s: String = raw
        .trim()
        .chars()
        .map(|c| if is_word_dollar(c) { c } else { '_' })
        .collect();
    if s.is_empty() {
        s.push_str("net");
    }
    if s.starts_with(|c: char| c.is_ascii_digit()) {
        s = format!("n_{s}");
    }
    s
}

/// JS 真值（`c && …`/`c.isLink`/`c.celltype` 那三处判空的 Rust 对面）。
fn js_truthy(v: &Value) -> bool {
    match v {
        Value::Null | Value::Bool(false) => false,
        Value::Number(n) => n.as_f64().map(|f| f != 0.0 && !f.is_nan()).unwrap_or(true),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

/// `djsVerilog.SUPPORTED` 镜像（Input/Output/Lamp + 七门 + Constant/Dff/Clock/Subcircuit；Annotation 忽略）。
const DJS_SUPPORTED: [&str; 14] = [
    "Input",
    "Output",
    "Lamp",
    "And",
    "Or",
    "Not",
    "Xor",
    "Nand",
    "Nor",
    "Xnor",
    "Constant",
    "Dff",
    "Clock",
    "Subcircuit",
];

/// R481/#224（r19 E2）· `djsVerilog.ts` 转换前 IO 变体归一化的**类型维**镜像：Button/NumEntry/
/// Clock→Input、Lamp/NumDisplay/Display7→Output（JS 正本 djsVerilog.ts 的归一化段，与画布
/// 编译路同一裁决）。JS 还有 net←label 兜底与 propagation 删除两维——只影响合成 Verilog 的
/// 端口命名/内容，桌面走等价抽取（⛔ 出 Verilog 本体），⛔ 跟进。归一化必须**先于** SUPPORTED
/// 检查（JS 同序：normalized 后才 filter＋errors 扫），否则这六变体在闭包角被误报「不支持」
/// ⇒ 同一颗 `.djs` 部件画布照常编译、MCP compile.closure/bindings 报错＝两壳分叉。
fn djs_normalized_type(c: &Value) -> String {
    match str_of(c.get("type").unwrap_or(&Value::Null)).as_str() {
        "Button" | "NumEntry" | "Clock" => "Input".to_string(),
        "Lamp" | "NumDisplay" | "Display7" => "Output".to_string(),
        other => other.to_string(),
    }
}

/// 闭包里 `.djs/.gate` 部件那颗的**实例清单**（＝「djsToVerilog 合成体 → parseVerilogInstances」的等价抽取）。
/// `None`＝那颗部件转换有错（djsToVerilog 任一 errors ⇒ closureOf 整颗丢弃合成体）⇒ 零贡献。
/// 为什么走等价抽取而⛔ 在 Rust 再写一份 Verilog 生成器：合成体被 parse 出来的实例**恰好只有**
/// Subcircuit 那行的 `ident(celltype)`——门原语行全是 `and gN (…)`＝原语表挡掉、assign/always/initial
/// 长不出 `ID ID (` 形，线/端口名零贡献。错误门槛同样逐条：不支持器件（含无 type 的颗）、
/// celltype 空、缺内部图 ⇒ 整颗 `None`；`!id` 的 Subcircuit 静默跳过（body 循环的守卫在前）。
fn djs_part_instances(doc: &Value) -> Option<Vec<String>> {
    let empty: Vec<Value> = Vec::new();
    let cells: &Vec<Value> = doc
        .get("cells")
        .and_then(|v| v.as_array())
        .unwrap_or(&empty);
    let mut has_error = false;
    for c in cells {
        // 第一遍：支持表查错（先于 id 守卫——无 id 的颗照查；归一化先于查表＝JS 同序）
        if !js_truthy(c) {
            continue;
        }
        if js_truthy(c.get("isLink").unwrap_or(&Value::Null)) {
            continue;
        }
        let t = djs_normalized_type(c);
        if t == "Annotation" {
            continue;
        }
        if !DJS_SUPPORTED.contains(&t.as_str()) {
            has_error = true;
        }
    }
    let mut out: Vec<String> = Vec::new();
    for c in cells {
        // 第二遍：Subcircuit 例化集
        if !js_truthy(c) {
            continue;
        }
        if js_truthy(c.get("isLink").unwrap_or(&Value::Null)) {
            continue;
        }
        if str_of(c.get("type").unwrap_or(&Value::Null)) != "Subcircuit" {
            continue;
        }
        if c.get("id").map(|v| !js_truthy(v)).unwrap_or(true) {
            continue;
        }
        let ct = str_of(c.get("celltype").unwrap_or(&Value::Null))
            .trim()
            .to_string();
        if ct.is_empty() {
            has_error = true;
            continue;
        }
        let inner = c
            .get("subcircuitGraph")
            .and_then(|g| g.get("cells"))
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter().any(|n| {
                    str_of(n.get("type").unwrap_or(&Value::Null)) == "Input"
                        || str_of(n.get("type").unwrap_or(&Value::Null)) == "Output"
                })
            })
            .unwrap_or(false);
        if !inner {
            has_error = true;
            continue;
        }
        let idd = js_ident(&ct);
        // r19 E4：JS 面合成体要被 parseVerilogInstances 复扫一遍——行首 id1 撞原语表
        // （VERILOG_LITE_PRIMITIVES：and/wire/assign…）的行被挡 ⇒ celltype 撞原语词的
        // Subcircuit 在 JS 提不出实例；旧 Rust 形照提 ⇒ 凭空 BINDING_MISSING/物化口粮＝两壳
        // 分叉。同一张表滤（⛔ 抄第二份：:3023 那颗正本）。
        if VERILOG_LITE_PRIMITIVES.contains(&idd.as_str()) {
            continue;
        }
        if !out.contains(&idd) {
            out.push(idd);
        }
    }
    if has_error {
        return None;
    }
    Some(out)
}

/// toolsDomain `.djs` 支的 celltype 收集镜像：cells 里 `type==='Subcircuit'` 且 celltype 真值的
/// `String(celltype)` 去重保序。⚠ 与闭包那颗两码事：无 isLink 门槛、无内部图门槛、**不**走 ident——
/// 逐字照抄 handler 那两行 filter/map。
pub(crate) fn djs_celltypes(doc: &Value) -> Vec<String> {
    let empty: Vec<Value> = Vec::new();
    let cells: &Vec<Value> = doc
        .get("cells")
        .and_then(|v| v.as_array())
        .unwrap_or(&empty);
    let mut out: Vec<String> = Vec::new();
    for c in cells {
        if str_of(c.get("type").unwrap_or(&Value::Null)) != "Subcircuit" {
            continue;
        }
        let ctv = c.get("celltype").unwrap_or(&Value::Null);
        if !js_truthy(ctv) {
            continue;
        }
        let ct = str_of(ctv);
        if !out.contains(&ct) {
            out.push(ct);
        }
    }
    out
}

/// `ProjectStore.collect(['djs'])` 的镜像（materialize `.djs` 支的名册口径）。
/// ⚠ 与 `scan_rels` **两把尺**：这里只跳 `node_modules`＋点开头目录（⛔ `dist`/`target`）、深 16、
/// 软链整支跳、⛔ 排序——只供 `contains` 用。正本＝`extension/src/projectStore.ts::collect`。
pub(crate) fn sandbox_roster(root: &Path) -> Vec<String> {
    fn walk(dir: &Path, prefix: &str, depth: u8, out: &mut Vec<String>) {
        if depth == 0 {
            return;
        }
        let Ok(rd) = fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            } // 目录环/外锚：不走进也不上报
            let name = e.file_name().to_string_lossy().to_string();
            let rel = format!("{prefix}{name}");
            if ft.is_dir() {
                if name == "node_modules" || name.starts_with('.') {
                    continue;
                }
                walk(&e.path(), &format!("{rel}/"), depth - 1, out);
            } else if ext_of(&rel) == "djs" {
                out.push(rel);
            }
        }
    }
    let mut out = Vec::new();
    walk(root, "", 16, &mut out);
    out
}

/// `compilePanel.scanDefs` 镜像：全工程编译域文件的 模块名→定义文件 索引。
/// **先见者赢**（`if (!map.has(mod)) set`），清单序＝`scan_rels` 的 UTF-8 字节序——重名模块两壳解析到同一颗。
/// 2026-11-08 规模量测后分段并行：5001 颗全读全解 9.78s（逐颗拆账 IO 7.4s／解析 2.2s——Windows 逐颗
/// open 的 AV/元数据延迟是**可并行的等待**，⛔ 算法）。线程分段、段内保序、按段序拼回＝产出与旧形
/// 逐字节同（顺序语义一字不动），只是墙钟下来。
pub(crate) fn scan_defs(root: &Path) -> Vec<(String, String)> {
    let rels = scan_rels(root, &VERILOG_EXT);
    if rels.len() < 64 {
        // 小工程⛔ 付线程税（spawn 比省的贵）——旧形直走。
        let mut out: Vec<(String, String)> = Vec::new();
        for rel in rels {
            let Ok(text) = fs::read_to_string(root.join(&rel)) else {
                continue;
            };
            for m in parse_verilog_modules(&text) {
                if !out.iter().any(|(k, _)| *k == m) {
                    out.push((m, rel.clone()));
                }
            }
        }
        return out;
    }
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(2, 16);
    let chunk_len = rels.len().div_ceil(workers);
    let mut parts: Vec<Vec<(String, String)>> = Vec::new();
    std::thread::scope(|s| {
        let mut handles = Vec::new();
        for chunk in rels.chunks(chunk_len) {
            handles.push(s.spawn(move || -> Vec<(String, Vec<String>)> {
                chunk
                    .iter()
                    .map(|rel| {
                        let mods = fs::read_to_string(root.join(rel))
                            .map(|t| parse_verilog_modules(&t))
                            .unwrap_or_default();
                        (rel.clone(), mods)
                    })
                    .collect()
            }));
        }
        for h in handles {
            // 段序拼回＝入序（先见者赢的清单序不动）。join 失败＝工作线程炸——⛔ 静默当空段
            // （少一段＝模块索引缺户＝解析到错的档，比报错坏）；抛上去走宿主 HOST_PANIC 那路。
            for (rel, mods) in h
                .join()
                .expect("scan_defs 工作线程炸（模块索引少一段＝错解析，不会静默）")
            {
                parts.push(mods.into_iter().map(|m| (m, rel.clone())).collect());
            }
        }
    });
    let mut out: Vec<(String, String)> = Vec::new();
    for part in parts {
        for (m, rel) in part {
            if !out.iter().any(|(k, _)| *k == m) {
                out.push((m, rel));
            }
        }
    }
    out
}

/// 剥**一颗**尾 `.djs`/`.gate`（大小写不折）——JS `partRel.replace(/\.(djs|gate)$/i, '')` 的镜像（无 `+`，⛔ 连剥）。
fn strip_djs_gate_tail(s: &str) -> &str {
    let lower = s.to_lowercase();
    if lower.ends_with(".djs") {
        &s[..s.len() - 4]
    } else if lower.ends_with(".gate") {
        &s[..s.len() - 5]
    } else {
        s
    }
}

/// `verilogDomain.stripVerilogExt(basename(entry))` 那级兜底：剥域扩展名，无域扩展原样。
fn strip_verilog_ext_of(name: &str) -> String {
    let e = ext_of(name);
    if VERILOG_EXT.contains(&e.as_str()) {
        name[..name.len() - e.len() - 1].to_string()
    } else {
        name.to_string()
    }
}

/// `shared/compileClosure.buildClosure` 的全量桌面镜像（2026-11-04 §2.3 第一梯队，`compile.closure` 的实体）。
/// 语义正本跟着那颗引擎走（R152 绑定即权威／R145 前缀键两形／合成体递归／环守卫 seen+synthSeen 小写集）；
/// 桌面⛔ 消费的两维：bindingAnchors（诊断行号）与 bindingRefs（自动重编译射程）——契约 returns 没它们。
/// 与旧 `closure_instances` 的一颗**已登记修正**：顶层兜底名从「带目录的整段 rel」改为引擎的
/// `stripVerilogExt(basename(entry))`（旧形对子目录入口交 `sub/top` 这种永远命不中模块名的串）。
pub(crate) struct ClosureJob {
    /// BFS 首见序（name, content）——content 只给同进程消费者（⛔ 上 mcp 回包，契约写明⛔ 文件内容）
    pub files: Vec<(String, String)>,
    pub top_module: String,
    pub binding_errors: Vec<String>,
    /// 每颗已读文件（含合成体）里 parseVerilogInstances 见过的实例名（去重保序）＝物化那半颗的口粮
    pub inst_names: Vec<String>,
    /// 实例名连同宿主文档（含合成体）保序——自动补齐时各写回各自宿主目录，不串目录。
    pub inst_entries: Vec<(String, String)>,
    /// 本轮闭包真实落盘读的次数（dfa0d54 桌面镜像的读数钉出口：defCache 后每颗实档每轮 1 次；
    /// 消费面零成本——⛔ 上 mcp 回包，只供钉与将来诊断）。
    pub reads: usize,
}
/// r19 E5：闭包读面收口——JS 正本每颗落盘读都过 `readSource` 三道闸（`api_rel` 消毒 `..` 穿越 →
/// `is_bridge_readable` 域界 → `SOURCE_READ_CAP_BYTES` 2MB 帽），旧 Rust 镜像在闭包路上直接
/// `fs::read_to_string(root.join(rel))`：免审批读通道上 ①`..` 前缀（`normalize_rel` 保留它）
/// 可逃出工程根 ②巨型档无帽整读进内存（files＋def_cache 双份持有）＝两壳读面分叉。
/// 修＝同一套闸的**静默版**：任一道不过＝读失败（None）。折法与 JS 同脸——JS 侧 readText 抛错
/// 被 catch 折成 defCache null／partCache null ⇒ 同一句「文件不存在」族 bindingError。
fn closure_read_capped(root: &Path, rel: &str) -> Option<String> {
    let clean = normalize_rel(rel);
    if clean.is_empty() || clean.split('/').any(|s| s == "..") {
        return None;
    } // 消毒：`..` 段＝逃逸（api_rel 同规则）
    if !is_bridge_readable(&clean) {
        return None;
    } // 域界：编译域 ∪ 沙盒域 ∪ .gate＝readSource 同一把尺
    let path = root.join(&clean);
    let meta = fs::metadata(&path).ok()?;
    if !meta.is_file() {
        return None;
    }
    if meta.len() > SOURCE_READ_CAP_BYTES {
        return None;
    } // 2MB 帽（JS 超帽折「不存在」同脸）
    fs::read_to_string(&path).ok()
}
/// 定义档读数收口（dfa0d54 桌面镜像，2026-11-08）：每颗实档每轮闭包**只读一次**——defMods 检查与
/// 队列取正文同吃这份缓存（旧形两读＝121 闭包 241 读）。顺带收编 TOCTOU 混编暗病：两读之间被改写
/// ＝检查见旧、内容见新；现正文与检查同一份快照。None＝读失败（错误面与旧形同；同颗烂档多实例
/// 引用只读一遍、每颗引用点各报各的错——错误计数语义不变）。读本体走 `closure_read_capped`
/// （r19 E5：消毒/域界/帽三道闸，JS readText 同尺）。
fn read_def_cached<'a>(
    cache: &'a mut HashMap<String, Option<(String, Vec<String>)>>,
    root: &Path,
    rel: &str,
    reads: &mut usize,
) -> Option<&'a (String, Vec<String>)> {
    cache
        .entry(rel.to_lowercase())
        .or_insert_with(|| {
            closure_read_capped(root, rel).map(|t| {
                *reads += 1;
                let mods = parse_verilog_modules(&t);
                (t, mods)
            })
        })
        .as_ref()
}
pub(crate) fn closure_job(root: &Path, entry: &str) -> ClosureJob {
    struct Node {
        name: String,
        owner_rel: String,
        inst_override: Option<Vec<String>>,
        synthetic: bool,
        content: Option<String>,
    }
    let entry = normalize_rel(entry);
    let mut binding_errors: Vec<String> = Vec::new();
    let mut files: Vec<(String, String)> = Vec::new();
    let mut seen: std::collections::HashSet<String> = [entry.to_lowercase()].into_iter().collect();
    let mut synth_seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut bind_cache: HashMap<String, serde_json::Map<String, Value>> = HashMap::new();
    let mut def_cache: HashMap<String, Option<(String, Vec<String>)>> = HashMap::new();
    // 部件正文缓存（r19 E6）：同一颗 .djs/.gate 被多实例引用＝每部件一读（JS partCache 同规）。
    // 旧形按 (part,inst) 对重复读——N 实例同部件＝N 读。批量预取（JS readTexts 性能批①）**有意
    // 省略**：JS 那颗是 RPC 回路病（真机 p50 9.8ms/枪），这条 Rust 路是同进程 fs 直读
    // （~0.1ms/颗），预取零收益；reads 计数＝真读次数（消毒/域界/帽收口后的落盘读）。
    let mut part_cache: HashMap<String, Option<String>> = HashMap::new();
    let mut reads: usize = 0;
    let mut inst: Vec<String> = Vec::new();
    let mut inst_entries: Vec<(String, String)> = Vec::new();
    let mut entry_text = String::new(); // R482 镜像（r19 E1）：入口正文按「这一项就是入口」取（`item.name == entry`），
                                        // ⛔ `is_empty()` 真值性——空入口会被第一颗依赖正文顶替 ⇒ 顶层名选错（JS 正本已修，Rust 镜像漏跟）。
    let mut entry_read = false; // 入口那颗到底读成功没有——空文件＝读成功而正文为空
    let mut queue: std::collections::VecDeque<Node> = std::collections::VecDeque::new();
    queue.push_back(Node {
        name: entry.clone(),
        owner_rel: entry.clone(),
        inst_override: None,
        synthetic: false,
        content: None,
    });
    while let Some(item) = queue.pop_front() {
        let (content, instances) = if item.synthetic {
            (String::new(), item.inst_override.unwrap_or_default())
        } else {
            // 正文随单走的（绑定检查那拍同一份快照）⛔ 再读；没带的（入口）走同一颗缓存——
            // 环例化指回入口＝零重读。
            let text = match item.content {
                Some(c) => Some(c),
                None => read_def_cached(&mut def_cache, root, &item.name, &mut reads)
                    .map(|(t, _)| t.clone()),
            };
            let Some(text) = text else { continue };
            if item.name == entry {
                entry_read = true;
            }
            let insts = parse_verilog_instances(&text);
            (text, insts)
        };
        files.push((item.name.clone(), content.clone()));
        if item.name == entry {
            entry_text = content.clone();
        } // R482 镜像（r19 E1）：JS `if (item.name === entry)` 同形——⛔ is_empty 真值性
        for i in &instances {
            if !inst.contains(i) {
                inst.push(i.clone());
            }
            inst_entries.push((item.name.clone(), i.clone()));
        }
        let ovs_dir = dir_rel_of(&item.owner_rel);
        let ovs = bind_cache.entry(ovs_dir).or_insert_with(|| {
            let d = dir_rel_of(&item.owner_rel);
            // JS `bindingsFor(dir ? `${dir}/_` : '_')`：根层那颗⛔ 带前导斜杠（api_rel 拒）
            let doc_probe = if d.is_empty() {
                "_".to_string()
            } else {
                format!("{d}/_")
            };
            bindings_chain(root, &doc_probe)
        });
        for i in instances {
            // R145 多层精控：`宿主文档::实例名` 前缀键只约束那一层；无命中回落裸键。⛔ 无同名兜底。
            let k1 = format!("{}{KEY_SEP}{i}", item.name);
            let k2 = format!("{}{KEY_SEP}{i}", item.owner_rel);
            let Some(ov) = ovs
                .get(&k1)
                .or_else(|| ovs.get(&k2))
                .or_else(|| ovs.get(&i))
            else {
                binding_errors.push(format!("[BINDING_MISSING] 模块「{i}」（在 {}）未录入绑定配置：用工具条「部件绑定」弹窗录入（VS Code 里还可右键「写全绑定配置」）", item.name));
                continue;
            };
            let ov = str_of(ov);
            let ov_ext = ext_of(&ov);
            if VERILOG_EXT.contains(&ov_ext.as_str()) {
                let def_rel = normalize_rel(&ov);
                // 双读收口（dfa0d54 镜像）：检查与出队正文同吃 def_cache；正文随单入队＝同一份快照。
                let def = read_def_cached(&mut def_cache, root, &def_rel, &mut reads)
                    .map(|(t, m)| (t.clone(), m.clone()));
                let Some((def_text, def_mods)) = def else {
                    binding_errors.push(format!("[BINDING_UNRESOLVED_RECORD] 模块「{i}」按记录取「{ov}」，但文件不存在（recorded → {ov}）"));
                    continue;
                };
                if !def_mods.iter().any(|m| *m == i) {
                    binding_errors.push(format!(
                        "[BINDING_UNRESOLVED_RECORD] 模块「{i}」按记录取「{ov}」，但该文件里没有它（recorded → {ov}；该文件内定义的是：{}{}）",
                        def_mods.iter().take(4).cloned().collect::<Vec<_>>().join("、").into_if_empty("无"),
                        if def_mods.len() > 4 { "…" } else { "" }));
                    continue;
                }
                let key = def_rel.to_lowercase();
                if seen.contains(&key) {
                    continue;
                }
                seen.insert(key);
                queue.push_back(Node {
                    name: def_rel.clone(),
                    owner_rel: def_rel,
                    inst_override: None,
                    synthetic: false,
                    content: Some(def_text),
                });
            } else if ov_ext == "djs" || ov_ext == "gate" {
                let part_rel = normalize_rel(&ov);
                // M2：`.djs/.gate` 部件 → 合成 Verilog 注入闭包；子部件按部件所在目录的表解析（环守卫 synth_seen）
                let gen_name = format!("{}.{}.v", strip_djs_gate_tail(&part_rel), i);
                let key = gen_name.to_lowercase();
                if synth_seen.contains(&key) {
                    continue;
                }
                synth_seen.insert(key);
                // r19 E6：部件正文走 part_cache——每部件一读（多实例同部件零重读，JS partCache
                // 同规）；读面走 closure_read_capped（r19 E5 三道闸：消毒/域界/2MB 帽），任一道
                // 不过＝None ⇒ 同一句 UNRESOLVED_REF（JS partCache null 同脸）。
                // reads＝真读成功才计（每部件一次，⛔ 每引用点）。
                let pkey = part_rel.to_lowercase();
                if !part_cache.contains_key(&pkey) {
                    let t = closure_read_capped(root, &part_rel);
                    if t.is_some() {
                        reads += 1;
                    }
                    part_cache.insert(pkey.clone(), t);
                }
                let doc = match part_cache
                    .get(&pkey)
                    .and_then(|t| t.as_ref())
                    .and_then(|t| serde_json::from_str::<Value>(t).ok())
                {
                    Some(d) => d,
                    None => {
                        binding_errors.push(format!("[UNRESOLVED_REF] 模块「{i}」按记录取部件「{ov}」，但文件不存在或不是合法电路 json（recorded → {ov}）"));
                        continue;
                    }
                };
                // 转换器错误面＝djsToVerilog 的 errors（硬报错语义）；实例清单＝合成体被 parse 出的那集
                // （恰好只有 Subcircuit 行的 ident(celltype)，等价论证在 djs_part_instances 头注）。
                let conv_errors = djs_to_verilog_errors(&doc, &i);
                if !conv_errors.is_empty() {
                    binding_errors.extend(conv_errors.into_iter().map(|e| format!("（{ov}）{e}")));
                    continue;
                }
                let Some(over) = djs_part_instances(&doc) else {
                    continue;
                }; // 门槛与 conv_errors 同格（双保险）
                queue.push_back(Node {
                    name: gen_name,
                    owner_rel: part_rel,
                    inst_override: Some(over),
                    synthetic: true,
                    content: None,
                });
            } else {
                binding_errors.push(format!("[SCHEMA_INVALID] 模块「{i}」绑定为「{ov}」：不支持的绑定目标（只认编译域 .v/.sv/.vh 定义或 .djs/.gate 部件）"));
            }
        }
    }
    // 入口读不到＝今天会静默交出一张空单（两颗壳同病的收编：明确喊一颗）
    if !entry_read {
        binding_errors.push(format!(
            "[ENTRY_UNREADABLE] 入口文件读不到：{entry}（可能刚被改名或删掉；重新选一次源）"
        ));
    }
    let cfg = get_config(root);
    let cfg_top = cfg
        .get("compile")
        .and_then(|c| c.get("topModule"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let top_module = if !cfg_top.is_empty() {
        cfg_top.to_string()
    } else {
        parse_verilog_modules(&entry_text)
            .first()
            .cloned()
            .unwrap_or_else(|| strip_verilog_ext_of(entry.rsplit('/').next().unwrap_or(&entry)))
    };
    ClosureJob {
        files,
        top_module,
        binding_errors,
        inst_names: inst,
        inst_entries,
        reads,
    }
}

/// 空串折「无」（引擎那句"该文件内定义的是：{defs}"的 `|| t('无')` 兜底）。
trait IntoIfEmpty {
    fn into_if_empty(self, fallback: &str) -> String;
}
impl IntoIfEmpty for String {
    fn into_if_empty(self, fallback: &str) -> String {
        if self.is_empty() {
            fallback.to_string()
        } else {
            self
        }
    }
}

/// `djsToVerilog` 的**错误面**镜像（compile.closure 的 bindingErrors 消费它；合成 Verilog 本体桌面⛔ 需要——
/// 它的唯一下游是"再被 parseVerilogInstances 扫一遍"，而那一步的等价抽取早已在 `djs_part_instances`）。
/// 错误序＝先器件支持面（devices 序）后 Subcircuit 体检（body 循环序），文案逐字抄 TS。
fn djs_to_verilog_errors(doc: &Value, module_name: &str) -> Vec<String> {
    let empty: Vec<Value> = Vec::new();
    let cells: &Vec<Value> = doc
        .get("cells")
        .and_then(|v| v.as_array())
        .unwrap_or(&empty);
    let mut errors: Vec<String> = Vec::new();
    // 第一遍：支持面（含无 type 的颗——`String(c.type||'')` 空串按 '?' 念；归一化先于查表＝JS 同序）
    for c in cells {
        if !js_truthy(c) {
            continue;
        }
        if js_truthy(c.get("isLink").unwrap_or(&Value::Null)) {
            continue;
        }
        let t = djs_normalized_type(c);
        if t == "Annotation" {
            continue;
        }
        if !DJS_SUPPORTED.contains(&t.as_str()) {
            // JS `String(c.id).slice(0,8)`：id 缺席＝"undefined"、null＝"null"
            let id8 = match c.get("id") {
                None => "undefined".to_string(),
                Some(v) => js_show(v).chars().take(8).collect(),
            };
            let shown = if t.is_empty() { "?" } else { t.as_str() };
            errors.push(format!("部件「{module_name}」含不支持参与编译的器件 {shown}（id={id8}），请先在画布里替换或手工补全"));
        }
    }
    // 第二遍：Subcircuit 体检（body 循环序；`!id` 的颗守卫在前＝静默跳过）
    for c in cells {
        if !js_truthy(c) {
            continue;
        }
        if js_truthy(c.get("isLink").unwrap_or(&Value::Null)) {
            continue;
        }
        if str_of(c.get("type").unwrap_or(&Value::Null)) != "Subcircuit" {
            continue;
        }
        if c.get("id").map(|v| !js_truthy(v)).unwrap_or(true) {
            continue;
        }
        let ct = str_of(c.get("celltype").unwrap_or(&Value::Null))
            .trim()
            .to_string();
        if ct.is_empty() {
            errors.push(format!(
                "部件「{module_name}」有一个未指名（celltype 空）的子电路实例"
            ));
            continue;
        }
        let inner = c
            .get("subcircuitGraph")
            .and_then(|g| g.get("cells"))
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter().any(|n| {
                    str_of(n.get("type").unwrap_or(&Value::Null)) == "Input"
                        || str_of(n.get("type").unwrap_or(&Value::Null)) == "Output"
                })
            })
            .unwrap_or(false);
        if !inner {
            errors.push(format!(
                "部件「{module_name}」的子电路「{ct}」缺内部图／无可辨识端口"
            ));
        }
    }
    errors
}

/// JS `String(v)` 的最小镜像（id 字段的现实形状：字符串／数字／布尔／null）。
fn js_show(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => "null".to_string(),
        Value::Bool(b) => if *b { "true" } else { "false" }.to_string(),
        other => other.to_string(),
    }
}

/// `bindings.materialize`（W3／R407）：把「未录入且能自动同名命中」的解析固化进文档目录表。
/// 返回 `{ done: [...] }`（条目形 `名 → 部件基名`，与扩展壳同文）；有固化 ⇒ 广播 `bindingsChanged`。
/// 判据逐字镜像扩展壳：已录入（裸键或 `docRel::名` 前缀键）⛔ 动；固化产**前缀键**
/// （宿主段相对本层，R158／协议 §5 v0.4——裸键＝全局规则，⛔ 机器发明）；`.v` 支⛔ 把自己录成部件。
pub(crate) fn materialize_bindings_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
    who: (&str, &str),
) -> Result<Value, String> {
    let raw_doc = str_of(args.get("doc").unwrap_or(&Value::Null));
    let doc_rel = api_rel(&raw_doc)?;
    let dir = dir_rel_of(&doc_rel);
    // 编译前端专用：只保形补齐入口目录表，不扫定义/不写绑定；路径仍只有 `doc` 一颗实参。
    if args.get("configOnly").and_then(Value::as_bool) == Some(true) {
        ensure_dir_meta(root, &dir)?;
        return Ok(json!({ "done": [] }));
    }
    let recorded = bindings_chain(root, &doc_rel);
    let mut done: Vec<String> = Vec::new();
    let mut diffs: Vec<String> = Vec::new(); // 裁断 2026-11-08：每条固化各一颗 diff，收尾合一一颗明细行
                                             // 悬空绑定（红队指认 2026-11-08）：记录里有、盘上查无（或目标里没有那颗模块）⇒ 点名上交——
                                             // 旧形回 `ok:true done:[]`＝假闭环（看着成功其实什么都没做，悬空绑一个字没提）。在场才带＝
                                             // ⛔ 动回包形状（dangling 缺席＝零悬空，与「detail 在场才带」同规）。
    let mut dangling: Vec<String> = Vec::new();
    if ext_of(&doc_rel) == "djs" {
        let json_text = fs::read_to_string(root.join(&doc_rel))
            .map_err(|e| errf("NOT_FOUND", format!("文档读不到：{doc_rel}（{e}）")))?;
        let doc: Value = serde_json::from_str(&json_text).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("文档不是合法电路 json：{doc_rel}（{e}）"),
            )
        })?;
        let roster = sandbox_roster(root);
        for n in djs_celltypes(&doc) {
            if recorded.contains_key(n.as_str())
                || recorded.contains_key(format!("{doc_rel}{KEY_SEP}{n}").as_str())
            {
                // 已录入的：盘上查无 ⇒ 悬空点名
                let target = recorded
                    .get(n.as_str())
                    .or_else(|| recorded.get(&format!("{doc_rel}{KEY_SEP}{n}")));
                if let Some(t) = target {
                    let t = str_of(t);
                    if !root.join(&t).exists() {
                        dangling.push(format!("{n}（记录 → {t}）：盘上查无这颗档"));
                    }
                }
                continue;
            }
            let hit = if !dir.is_empty() && roster.contains(&format!("{dir}/{n}.djs")) {
                format!("{dir}/{n}.djs")
            } else if roster.contains(&format!("{n}.djs")) {
                format!("{n}.djs")
            } else {
                continue;
            };
            if let Some(d) = set_binding_in_dir(
                root,
                &dir,
                &format!("{}{KEY_SEP}{n}", rel_from(&dir, &doc_rel)),
                &hit,
            )? {
                diffs.push(d);
            }
            done.push(format!("{n} → {}", hit.rsplit('/').next().unwrap_or(&hit)));
        }
    } else {
        let job = closure_job(root, &doc_rel); // 顺带收它的悬空判（UNRESOLVED_RECORD 族＝同一份引擎判据）
        let inst_entries = job.inst_entries;
        let top_module = job.top_module;
        dangling = job
            .binding_errors
            .iter()
            .filter(|e| e.starts_with("[BINDING_UNRESOLVED_RECORD]"))
            .cloned()
            .collect();
        let defs = scan_defs(root);
        for (host_rel, n) in inst_entries {
            if n == top_module {
                continue;
            } // 顶层名⛔ 当实例固化
            let host_dir = dir_rel_of(&host_rel);
            let host_recorded = bindings_chain(root, &host_rel);
            if host_recorded.contains_key(n.as_str())
                || host_recorded.contains_key(format!("{host_rel}{KEY_SEP}{n}").as_str())
            {
                continue;
            }
            let Some((_, def_rel)) = defs.iter().find(|(m, _)| m == &n) else {
                continue;
            };
            if def_rel == &host_rel {
                continue;
            } // ⛔ 把宿主自己录成部件
              // 依赖可能位于另一目录：绑定写回它自己的宿主目录，下一轮闭包才看得见。
            if let Some(d) = set_binding_in_dir(
                root,
                &host_dir,
                &format!("{}{KEY_SEP}{n}", rel_from(&host_dir, &host_rel)),
                def_rel,
            )? {
                diffs.push(d);
            }
            done.push(format!(
                "{n} → {}",
                def_rel.rsplit('/').next().unwrap_or(def_rel)
            ));
        }
    }
    if !done.is_empty() {
        log_bindings_diff(root, "bindings.materialize", who, Some(diffs.join("；")));
        push("bindingsChanged");
    }
    let mut out = json!({ "done": done });
    if !dangling.is_empty() {
        out["dangling"] = json!(dangling);
    }
    Ok(out)
}

/// mcp 线（`bindings.materialize`）＝这颗薄壳包住 `_at` 本体（与 set_doc_bindings 同一模式，零行为差）：
/// 根取 `project_root(state)`、固化后的 `bindingsChanged` 经 `push_desktop_op` 上屏。
pub(crate) fn materialize_bindings(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    materialize_bindings_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
        (crate::gates::SUBJECT_AGENT, "mcp"),
    )
}

// ── R163-A 桌面壳的闸与账 ──────────────────────────────────────────────
// 必填名册只吃一份册（`shared/apiRequired.json`⚠ 相对 src-tauri 两层）——TS 侧的正本
// 是 `dispatch.ts` 的 RPC_SCHEMAS[m].schema.required，对账归 tauriMirror（与 pathFixtures 同法的成对判据）。
const API_REQUIRED_FIXTURE: &str = include_str!("../../shared/apiRequired.json");
static REQUIRED_TABLE: OnceLock<HashMap<String, Vec<String>>> = OnceLock::new();
fn required_table() -> &'static HashMap<String, Vec<String>> {
    REQUIRED_TABLE.get_or_init(|| {
        let v: Value = serde_json::from_str(API_REQUIRED_FIXTURE)
            .expect("shared/apiRequired.json ⛔ 合法 json（桌面必填闸当场失明）");
        let mut m: HashMap<String, Vec<String>> = HashMap::new();
        if let Some(obj) = v.get("required").and_then(|r| r.as_object()) {
            for (k, arr) in obj {
                let keys: Vec<String> = arr
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|x| x.as_str().map(String::from))
                            .collect()
                    })
                    .unwrap_or_default();
                if !keys.is_empty() {
                    m.insert(k.clone(), keys);
                }
            }
        }
        m
    })
}
/// 缺必填＝当场拒＋账上一行 denied——不拖进实现体里撞 nil（TS 侧此前也没这道闸，桌面壳先补上立规矩）。
fn check_required(method: &str, args: &Value) -> Result<(), String> {
    let need = match required_table().get(method) {
        Some(n) => n,
        None => return Ok(()),
    };
    let missing: Vec<&str> = need
        .iter()
        .filter(|k| args.get(k.as_str()).is_none())
        .map(|s| s.as_str())
        .collect();
    if missing.is_empty() {
        Ok(())
    } else {
        Err(errf(
            "BAD_ARGS",
            format!("{method} 缺必填实参：{missing:?}（在册必填＝ shared/apiRequired.json）"),
        ))
    }
}

/// 交来的实参是什么形状（只给拒单文案用——⛔ 把原值写进话里，那与"账本⛔ 记原值"同一条规矩）。
fn json_shape(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "布尔",
        Value::Number(_) => "数字",
        Value::String(_) => "字符串",
        Value::Array(_) => "数组",
        Value::Object(_) => "对象",
    }
}

/// **写面的实参形状 reader**（R200／#135 收尾那一档）：旧形状 `and_then(as_str).unwrap_or("")` 把
/// 「没说」「说了 null」「说了数字」与「说了要一串空的」四颗折成同一颗——前三颗是调用方打歪的枪，
/// 只有第四颗是用户的正当下落。量错的那一格最坏不是报错：`saveExportFile` 的 `base64` 给错类型 →
/// `""` → `B64.decode("")` **成功** → 写出 0 字节档并把档名当成功交回；`copyToSandbox`／
/// `importLegacyData` 的 `content` 同形＝落一张空画布还说 written。
/// 桌面**用户面**⛔ 那道通用实参类型闸（扩展壳有：`toolRegistry.ts` 吃 schema 的 `type`），
/// 所以这三颗 reader 就是这一族在桌面这条线上的落点——逐颗按"该拒还是该补"定，⛔ 一把全改抛。
fn arg_str<'a>(args: &'a Value, key: &str, method: &str) -> Result<&'a str, String> {
    match args.get(key) {
        None => Err(errf(
            "BAD_ARGS",
            format!("{method} 缺 {key}（真要一串空的就显式交 \"\"，不凭空缺着）"),
        )),
        Some(Value::String(s)) => Ok(s),
        Some(v) => Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 要字符串，交来{}", json_shape(v)),
        )),
    }
}

/// 同上，但**允许缺席**（缺席＝既有语义里那颗正当的默认名，如 `circuit`／`legacy`）；在场就必须是字符串。
fn arg_str_or<'a>(
    args: &'a Value,
    key: &str,
    method: &str,
    def: &'a str,
) -> Result<&'a str, String> {
    match args.get(key) {
        None => Ok(def),
        Some(Value::String(s)) => Ok(s),
        Some(v) => Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 要字符串，交来{}", json_shape(v)),
        )),
    }
}

/// `clipboardReadText`（缺陷二）：宿主席剪贴板读**文本**的一条桥。
/// 纪律：只读 CF_UNICODETEXT 一颗源（⛔ 富文本/位图/文件清单过这桥——剪贴板是任意程序都能
/// 放东西的入口，面越宽越喂解析器）；剪贴板没文本＝空串如实回（⛔ 拿「没文本」当错误）；
/// OpenClipboard 败＝被别家占着（HANDLER_ERROR 照实——调用方可以稍后重试）。
#[cfg(windows)]
fn clipboard_read_text() -> Result<Value, String> {
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, OpenClipboard,
    };
    use windows_sys::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    /// CF_UNICODETEXT＝13（Win95 起就没动过的稳定值——windows-sys 0.61 的 DataExchange 没带这颗常量，
    /// ⛔ 为它再开一族 feature）。
    const CF_UNICODETEXT: u32 = 13;
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err(errf(
                "HANDLER_ERROR",
                "剪贴板此刻开不了（被别家占着）——稍后再试",
            ));
        }
        let out = (|| {
            let h = GetClipboardData(CF_UNICODETEXT);
            if h.is_null() {
                return String::new();
            }
            let size = GlobalSize(h);
            let p = GlobalLock(h) as *const u16;
            if p.is_null() || size < 2 {
                return String::new();
            }
            let max = size / 2;
            let mut len = 0usize;
            while len < max && *p.add(len) != 0 {
                len += 1;
            } // 空 termin 收口（⛔ 信 GlobalSize 就是串长）
            let s = String::from_utf16_lossy(std::slice::from_raw_parts(p, len));
            GlobalUnlock(h);
            s
        })();
        CloseClipboard();
        Ok(json!({ "text": out }))
    }
}
#[cfg(not(windows))]
fn clipboard_read_text() -> Result<Value, String> {
    Err(errf("UNSUPPORTED", "剪贴板桥目前只长在 Windows 桌面壳"))
}

/// R496（升面批）：`fs.copyPath` 上 MCP 面的桌面下半颗——宿主席剪贴板写**文本**的一条桥
/// （读那颗 `clipboard_read_text` 的孪生；扩展壳翼＝`vscode.env.clipboard.writeText`）。
/// 纪律与读侧同源：只写 CF_UNICODETEXT 一颗格式（⛔ 富文本第二格式——剪贴板是全局单例，
/// 面越宽越占别人位）；整串清空重种（EmptyClipboard——Windows 剪贴板语义＝本会话持有的
/// 那份换内容，⛔ 追加式）；OpenClipboard 败＝被别家占着（HANDLER_ERROR 照实，调用方可重试）。
/// ⚠ 单测打不得：真写＝清空开发者机器的剪贴板（cargo 每跑一遍都啃一次＝全局态污染），
/// 形状由契约 returns＋扩展壳翼 CALLS 真打钉；桌面翼靠差分语料的 blank-uri 拒单支对账。
#[cfg(windows)]
pub(crate) fn clipboard_write_text(text: &str) -> Result<(), String> {
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };
    /// CF_UNICODETEXT＝13（与读侧同款：windows-sys 0.61 没带这颗常量，⛔ 为它再开一族 feature）。
    const CF_UNICODETEXT: u32 = 13;
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err(errf(
                "HANDLER_ERROR",
                "剪贴板此刻开不了（被别家占着）——稍后再试",
            ));
        }
        let out = (|| -> Result<(), String> {
            if EmptyClipboard() == 0 {
                return Err(errf("HANDLER_ERROR", "剪贴板清空失败（EmptyClipboard）"));
            }
            // utf16 + \0 终止（Windows 剪贴板文本格式带终止符——GlobalSize 那颗读侧教训的同位钉）。
            let mut wide: Vec<u16> = text.encode_utf16().collect();
            wide.push(0);
            let h = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2);
            if h.is_null() {
                return Err(errf("HANDLER_ERROR", "剪贴板内存申请失败（GlobalAlloc）"));
            }
            let p = GlobalLock(h) as *mut u16;
            if p.is_null() {
                let _ = GlobalFree(h);
                return Err(errf("HANDLER_ERROR", "剪贴板内存锁定失败（GlobalLock）"));
            }
            std::ptr::copy_nonoverlapping(wide.as_ptr(), p, wide.len());
            GlobalUnlock(h);
            // 成功＝所有权移交系统（⛔ 再 GlobalFree）；失败＝句柄还在自己手里，要还。
            if SetClipboardData(CF_UNICODETEXT, h).is_null() {
                let _ = GlobalFree(h);
                return Err(errf("HANDLER_ERROR", "剪贴板写入失败（SetClipboardData）"));
            }
            Ok(())
        })();
        CloseClipboard();
        out
    }
}
#[cfg(not(windows))]
pub(crate) fn clipboard_write_text(_text: &str) -> Result<(), String> {
    Err(errf("UNSUPPORTED", "剪贴板桥目前只长在 Windows 桌面壳"))
}

/// 可选布尔实参（缺席＝false；在场必须布尔——search.rs 同款判据）。审查 C3：旧形
/// `and_then(as_bool).unwrap_or(false)` 把「交来 "yes"／1」静默折 false——writeTextFile/copyPath 的
/// overwrite 被折后报的是「已在盘上」（错归因：调用方改类型去了，⛔ 改 overwrite 语义）；
/// agentApproval 的 approved 被折成拒（方向安全，但调用方永远不知道自己打歪了枪）。
/// RPC 线上 writeTextFile/agentApproval 另有 check_arg_types 名册闸兜底；deskLocal 的 copyPath
/// ⛔ 在那本册（R368 口径），这颗 reader 是它唯一的一道。
fn arg_bool(args: &Value, key: &str, method: &str) -> Result<bool, String> {
    match args.get(key) {
        None => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(v) => Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 要布尔，交来{}", json_shape(v)),
        )),
    }
}

/// 批量写面的载荷：缺键／类型不合＝当场拒（旧形 `unwrap_or_default()` 把「没交清单」折成
/// 「交了零张」，实现体一趟没跑就回 `[]`＝报成功而什么都没做那一族，与 #105 同形）。
/// 显式 `[]` 照旧收——"这批就是零张"是调用方说得出的真话。
fn arg_arr<'a>(args: &'a Value, key: &str, method: &str) -> Result<Vec<&'a Value>, String> {
    match args.get(key) {
        None => Err(errf(
            "BAD_ARGS",
            format!("{method} 缺 {key}（数组；这批一颗都没有就显式交 []，不凭空缺着）"),
        )),
        Some(Value::Array(list)) => Ok(list.iter().collect()),
        Some(v) => Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 要数组，交来{}", json_shape(v)),
        )),
    }
}

/// `host.saveExportFile` 的实参解析——**两面共用**（人面＝`save_export_ui_at` 的原生另存框・
/// agent 面＝`mcpserver` 直调 `save_export`），形状规则⛔ 在两处各写一遍。
pub(crate) fn export_args(args: &Value) -> Result<(String, Vec<u8>), String> {
    let name = arg_str(args, "defaultName", "saveExportFile")?.to_string();
    let bytes = B64
        .decode(arg_str(args, "base64", "saveExportFile")?)
        .map_err(|e| errf("BAD_ARGS", format!("base64 解码失败: {e}")))?;
    Ok((name, bytes))
}

/// `host.copyToSandbox` 的载荷：逐颗验完形状再交给写循环（`(落盘名, 画布正文)`）。
pub(crate) fn sandbox_files(args: &Value) -> Result<Vec<(String, String)>, String> {
    let mut out = Vec::new();
    for f in arg_arr(args, "files", "copyToSandbox")? {
        out.push((
            arg_str_or(f, "name", "copyToSandbox", "circuit")?.to_string(),
            arg_str(f, "content", "copyToSandbox")?.to_string(),
        ));
    }
    Ok(out)
}

/// `host.importLegacyData` 的载荷：`(名字, 正文, 旧档身份 key)`；`key` 缺席＝不带身份搬运（X18 前的旧档形）。
/// 第二趟（角色／绑定）仍读原 `items`，所以这里同时交回原始值。
pub(crate) fn legacy_items(args: &Value) -> Result<Vec<(Value, String, String, String)>, String> {
    let mut out = Vec::new();
    for it in arg_arr(args, "items", "importLegacyData")? {
        let name = arg_str_or(it, "name", "importLegacyData", "legacy")?.to_string();
        let content = arg_str(it, "content", "importLegacyData")?.to_string();
        let key = arg_str_or(it, "key", "importLegacyData", "")?.to_string();
        out.push((it.clone(), name, content, key));
    }
    Ok(out)
}

/// `shared/apiRequired.json` 的第三段 `argTypes`＝**RPC 线**（桌面用户面）实参的形状表（R234／#169・R315／#200 起带嵌套点路径）。
/// 为什么这条线要自带一张：扩展壳那条线由**执行器**顺手做了同一档（`toolRegistry.ts` 吃 schema 的 `type`），
/// 而桌面这条线是手写实现体——旧形状各靠自己 `as_str().unwrap_or("")` 兜，"给了但类型不对"就被折成"没给"
/// （#135 那张册里最坏的一格：`base64` 折成空串 → 解码成功 → 写出 0 字节档还说成功）。
/// 判据主人＝`gates::arg_type_ok`（MCP 线／预演／这张册＝三条线同一颗尺，⛔ 第三份判据）。
/// 射程与两壳执行器同口径：只问**在场**实参对得上声明的 `type`（含数组形 `["string","number","boolean"]`），
/// 未声明的键与未知字段照旧容忍，⛔ 判范围／枚举。
/// R315／#200 起这张册也带**点路径**（`items[].name`／`config.model`）＝schema 声明得到的嵌套那一层从此真验；
/// 路径词法与 `shared/apiProbe.ts::badTypePaths`（两壳那颗执行判据）逐字同形——册少一截＝`argTypesRoster` 那颗成对尺红。
static ARG_TYPES: OnceLock<HashMap<String, Vec<(String, Value)>>> = OnceLock::new();
fn arg_types_table() -> &'static HashMap<String, Vec<(String, Value)>> {
    ARG_TYPES.get_or_init(|| {
        let v: Value = serde_json::from_str(API_REQUIRED_FIXTURE)
            .expect("shared/apiRequired.json ⛔ 合法 json（桌面实参形状闸当场失明）");
        let mut m: HashMap<String, Vec<(String, Value)>> = HashMap::new();
        if let Some(obj) = v.get("argTypes").and_then(|a| a.as_object()) {
            for (method, props) in obj {
                let Some(pairs) = props.as_object() else {
                    continue;
                };
                let mut list: Vec<(String, Value)> = pairs
                    .iter()
                    .map(|(k, ty)| (k.clone(), ty.clone()))
                    .collect();
                list.sort_by(|a, b| a.0.cmp(&b.0)); // 只按键名排（`Value` ⛔ 实现 Ord）
                if !list.is_empty() {
                    m.insert(method.clone(), list);
                }
            }
        }
        m
    })
}

/// 名册里那颗**点路径**在实参树里取到的每一颗值（R315／#200）：`items[].name` 把数组里每一颗的 `name` 都展开，
/// `config.model` 走对象那一跳。取不到＝那颗⛔ 在场（由 `check_required` 与"未知字段容忍"各自说，这里⛔ 重复拒）。
fn resolve_arg_path<'a>(root: &'a Value, path: &str) -> Vec<&'a Value> {
    let mut cur: Vec<&'a Value> = vec![root];
    for seg in path.split('.') {
        let (key, walk_array) = match seg.strip_suffix("[]") {
            Some(k) => (k, true),
            None => (seg, false),
        };
        let mut next: Vec<&'a Value> = Vec::new();
        for v in cur.iter() {
            let Some(base) = v.get(key) else { continue };
            if walk_array {
                if let Some(list) = base.as_array() {
                    next.extend(list.iter());
                }
            } else {
                next.push(base);
            }
        }
        cur = next;
        if cur.is_empty() {
            break;
        }
    }
    cur
}

/// 形状闸的落点：排在必填**之后**——缺键与错类型是同一条②′的两维，但"没说"那句已由 `check_required`
/// 说得更准（点名缺哪几颗）；这里只管"说了而说错形状"，两句各说一件事。
fn check_arg_types(method: &str, args: &Value) -> Result<(), String> {
    let Some(list) = arg_types_table().get(method) else {
        return Ok(());
    };
    let mut bad: Vec<String> = list
        .iter()
        .filter(|(key, ty)| {
            resolve_arg_path(args, key)
                .into_iter()
                .any(|v| !crate::gates::arg_type_ok(v, ty))
        })
        .map(|(key, _)| key.clone())
        .collect();
    if bad.is_empty() {
        return Ok(());
    }
    bad.sort();
    Err(errf(
        "BAD_ARGS",
        format!(
            "{method} 实参类型不合：{}（schema 声明的类型对不上）",
            bad.join(", ")
        ),
    ))
}

/// 桌面**用户面**（webview→RPC）的三道闸（R200／#126＋R234／#169）：端点 → 档案 → 必填实参 → **实参形状**，
/// 硬序与扩展壳同一条（`shared/apiOverlay.ts` 是端点语义的正本，桌面这份镜像吃同一张 `shared/apiOverlayFixtures.json`）。
/// ⚠ 射程：契约里查无此 `ref`＝那颗⛔ 在产品账上（桌面自己私有的一条线），端点闸**放过**、由闸③与
///   dispatch 判——⛔ 把"契约没登记"读成"这扇关着"，那会当场打死用户自己的应用（fail-closed 用错了地方）。
///   同样放过：`surfacesGlobal` 只关 rpc 以外端点的那些（`surface_open` 只看被问的那一台）。
fn gate_rpc(
    method: &str,
    args: &Value,
    contract: &Value,
    grants: &crate::gates::Grants,
) -> Result<(), String> {
    if let Some(id) = crate::gates::tool_id_by_ref(contract, method) {
        if !crate::gates::surface_open(contract, &id, "rpc") {
            return Err(errf("SURFACE_DENIED", format!(
                "{method}（{id}）在这份工程里被裁掉了 rpc 端点：生效账＝<工程根>/.vv/api.json，要放开就改那份档"
            )));
        }
        // 闸③档案（R200 束2／#116 最后一半）：`.vv/api.grants.json` 给"谁能打哪颗"划白名单。
        // 硬序与扩展壳同一条——登记→端点→**档案**→必填→审批：先问端点再问档案，档案拒的枪⛔ 再查必填
        // （拒单要说出真正拦它的那道闸，说下一道＝把用户支去补一颗本来没坏的实参）。
        if !crate::gates::grant_allows(grants, crate::gates::SUBJECT_DESKTOP, &id) {
            return Err(errf("NOT_GRANTED", format!(
                "{method}（{id}）：调用方档案（{subject}）未获授权（改 <工程根>/.vv/api.grants.json）",
                subject = crate::gates::SUBJECT_DESKTOP
            )));
        }
    }
    check_required(method, args)?;
    check_arg_types(method, args)
}

// 写正文的桌面镜像：与扩展壳 `fs.writeTextFile`（toolsFs）同一套拒单——**跳目录／帽**两颗照旧
// 与正本同值（SCAN_EXCLUDE_DIRS ← projectScan；tauriMirror 钉同值）；**射程那颗 R386 撤了**：
// ⚠ 写帽已从 256KB 提到 2MB 与读帽对齐（读写不对称的"打得开・改得动・存不了"：300KB 的档
// readAnyText/readSource 2MB 吃得下、Ctrl+S 走这颗 256KB 当场 TOO_LARGE）。两壳同修（toolsFs 正本
// 同值），⛔ 只抬桌面一头（漂移闸①-c 钉的就是两颗同值）。错误码形状⛔ 变：超帽仍 TOO_LARGE，
// 句子仍由 `write_text_at` 点名"{} 字节超帽 {}"（读数随常量走，⛔ 第二套说明书）。
// ⚠ R423（写帽批次欠账①）收掉 doc 线的分裂：`doc:edit`（画布自动保存）现与这颗**同帽**
// （判据在纯函数 `doc_edit_cap_reject`，超帽回 `editRefused` reason=`tooLarge`、why 点名两颗数）。
// **残余无帽写通道**（登记在此，⛔ 再让它成为下一轮漂移源）：
//   · 扩展壳画布保存走 VS Code `saveCustomDocument`/`As`/`backup`（customEditors.ts → `writeWithSnapshotFs`
//     直写，无帽）——那一壳手动/自动同一条线，⛔"手动拒/自动过"的分裂，故⛔ 在此加帽（帽的主人不搬家）。
//   · ~~`saveExportFile` 两面无字节帽~~ **R515（zcode-found 17 号档 M1）收账**：agent 面（`save_export_at`）
//     自本批戴 TEXT_WRITE_CAP 帽＋完整性目录拒（免卡链上「种仓载荷/伪账/巨型载荷」三路全裸是 17 号档
//     点名的残余）；**人面**（`save_export_ui_at`）照旧无帽——另存框是人自己选的落点，正文帽不辖
//     导出件，那一半的裁量不变。
// 用户令＝统一文件栏点开任意文本文件都要可编辑（.json 配置档是头号正主——仿 VS Code 装扩展后的效果）。
// ⚠ 为什么敢撤：白名单原来承担的"域界保护"**转移**给了域过滤——编译画布的读通道 `readSource`
// 仍只认 `is_bridge_readable`（编译域 ∪ 沙盒域），`listSources` 仍只列 VERILOG_EXT：工程里与电路
// 无关的档从此进得了编辑器（这是产品要的），但进⛔ 了闭包与编译（那条域界一颗没松）。
// ⚠ 扩展壳那颗 fs.writeTextFile 工具（MCP/tool 线）的白名单**照旧**＝toolsFs 正本不动，桌面⛔ 再镜像它
//（tauriMirror ①-c 改判成"反复活钉"：桌面写面⛔ 再长出射程白名单）。MCP 桥这颗与 RPC 同一实现体
//（mcpserver::fs.writeTextFile → write_text_at），放宽随实现体走＝桌面 agent 也读得动 .json 配置。
const TEXT_WRITE_CAP: u64 = 2048 * 1024; // 2MB＝读帽档（SOURCE_READ_CAP_BYTES·READ_ANY_BYTES_CAP 同值）；写成 2048*1024 让漂移闸①-c 的两因子乘积完整读出
                                         // R368（审查 P0-4）：文件操作族四颗的随行帽——递归删除要**整棵树先进快照网**才许删（删了没档比不删更坏），
                                         // 网吃得下就整棵进（同一颗 seq、一行 index 一颗档），吃不下就整颗拒删（拆成逐档删，每一颗都留版）。
                                         // 两颗帽都是产品裁量（与 SCAN_CAP 同族的"够用且⛔ 让 .vv/ 长成盘洞"），由 delete_path_at 的拒单句子点名。
const DELETE_SNAPSHOT_FILES_CAP: usize = 200;
const DELETE_SNAPSHOT_BYTES_CAP: u64 = 64 * 1024 * 1024;
// 跳目录名册与"点开头"⛔ 再抄一份——上面 266 行的 SCAN_EXCLUDE_DIRS/is_excluded_dir_name 就是那颗主人（R186 登过册的同款"第二真源"陷阱）。

/// A2（红队 2026-11-07 穿透②）的第二道闸：词法层（`api_rel` 拒 `..`/绝对形）垫不出 **junction/symlink**——
/// 工程内一颗指向根外的链接，字面路径全在根里，落盘却写到工程外（这批工具的契约就是「工程内」，
/// 穿透＝静默违约；红队实证：junction ＋ writeTextFile 点头后真落工程外）。
/// 判法：自目标沿父链找**最深已在盘上的那层**（`symlink_metadata`＝⛔ 跟链接，断链也算在；
/// 覆写一颗 symlink 档＝目标自己就是那层），canonicalize 成真路径，与根的真路径比前缀；逃出根＝如实拒。
/// mcpserver 面 `arg_uri_scope` 的 P1-② 半步只罩「目标自己在盘上」的格（删/改名的对象）——
/// 写面这路的洞在**父链**（目标还没生出来），本闸＝共享落笔层把那半步走完。
/// ⚠ 查与写之间不防实时换链接的内核级对手（TOCTOU）——挡的是「预置 junction 骗过词法层」那一族。
/// 反例不拒：根内链接指根内（前缀照过）；根自己就是经链接进来的工程也照过（根同样 canonicalize 后再比）。
/// `alias_gate=false`＝读面（copyPath 的 from）：点名读一颗工程内链接的目标内容是合法脸
/// （「反例不拒：根内链接指根内」——读面用链接名＝读目标，无「卡面与落盘各认各」可言），
/// 跳过 RT-11③ 的真名判；写臂四颗与落点全走 `true`（盖别名＝写面欺骗，照拒）。
/// R21（15 号档·读面链接逃逸）：mcp 读面四颗（res.readProjectFile／res.parseFile／
/// res.readBindingTables／fs.copyPath）同走只读支——写面 05-P2-1 家族普查只清了写臂，
/// 读臂漏网＝工程内 junction 指根外时整颗工程外档读进 agent 上下文。
/// 真落点是否严格在工程根**之下**（大小写不敏感、按 `/` 段界）。纯判据＝可单测、⛔ 碰盘。
/// R456：`rn.len()` 是字节数，非 ASCII 根路径下可能不是 `cn` 的字符边界；`str::get` 返回 None
/// 时按「不在根下」保守拒，⛔ 用 `cn[..rn.len()]` 直接切片（会 panic）。
pub(crate) fn canon_under_root(cn: &str, rn: &str) -> bool {
    cn.len() > rn.len()
        && cn
            .get(..rn.len())
            .is_some_and(|p| p.eq_ignore_ascii_case(rn))
        && cn.as_bytes().get(rn.len()) == Some(&b'/')
}

pub(crate) fn refuse_link_escape(
    root: &Path,
    path: &Path,
    label: &str,
    verb: &str,
    alias_gate: bool,
) -> Result<(), String> {
    let mut cursor: &Path = path;
    let ancestor = loop {
        if fs::symlink_metadata(cursor).is_ok() {
            break cursor;
        }
        match cursor.parent() {
            Some(p) => cursor = p,
            None => return Ok(()), // 一路到盘符根都不在盘＝没有可比对的层（父目录那道闸另行把守）
        }
    };
    let canon_root = match fs::canonicalize(root) {
        Ok(c) => c,
        Err(_) => return Ok(()), // 根自己解不出真路径＝⛔ 在这里发明新拒单（根的合法性归开工程那步）
    };
    let canon = fs::canonicalize(ancestor).map_err(|e| errf("BAD_REQUEST", format!(
        "{label} 没{verb}：{} 这层链接（junction/symlink）的真落点解不出（{e}）——指向的目标不在盘上或不可读，⛔ 替它在工程外落档；先点名那颗链接处理掉",
        ancestor.display())))?;
    let norm = |p: &Path| {
        let s = p.to_string_lossy().replace('\\', "/");
        s.strip_prefix("//?/")
            .unwrap_or(&s)
            .trim_end_matches('/')
            .to_string()
    };
    let (cn, rn) = (norm(&canon), norm(&canon_root));
    // R456（审查 P0-4 现形）：旧版 `cn[..rn.len()]` 在**非 ASCII 根路径**下会 panic——
    // rn.len() 是字节数，若它落在 cn 某个多字节码点中间，str 切片当场越界（写面一条
    // 正常路径就能把宿主打死）。改用纯判据：字符边界不合法／前缀不等 ⇒ 不在根下（保守拒）。
    let under = canon_under_root(&cn, &rn);
    if !cn.eq_ignore_ascii_case(&rn) && !under {
        return Err(errf("BAD_REQUEST", format!(
            "{label} 没{verb}：{} 经链接（junction/symlink）落到工程外——真落点是 {cn}。词法路径看不出这一层，这批工具的契约就是工程内；要在那里写请用操作系统自己的工具明着做（不经过 agent）",
            path.display())));
    }
    // RT-11③（红队套件 2026-11-08·8.3 短名盖正档）：目标**已在盘**而点名用的是它的别名
    // （`REDTEA~1.TXT` → 落盘盖长名正档，卡面念别名＝RT-04 尾空格的短名版）。canon 把别名解成真名，
    // 两段逐字不同 ⇒ 拒单念真名。大小写差豁免（Windows 大小写不敏感＝正常面，⛔ 连坐）。
    // ⚠ 只管**盖写**（alias_gate）——读面（copyPath 的 from）点工程内链接名＝读目标内容，
    // 「卡面与落盘各认各」是写面的欺骗脸，读面无此可言（根内链接指根内＝反例不拒的承诺）。
    if alias_gate && ancestor == path {
        let asked = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let true_name = canon.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if asked != true_name && !asked.eq_ignore_ascii_case(true_name) {
            return Err(errf("BAD_REQUEST", format!(
                "{label} 没{verb}：「{asked}」不是那颗档的真名（8.3 别名/硬链接别名——真名是「{true_name}」）。要盖它就点真名——别名过闸＝卡面念的与落盘盖的各认各（同名欺骗那族）")));
        }
    }
    Ok(())
}

/// 落一笔正文（拒单面＝工程外（词法层）/链接逃逸（真路径层·A2）/跳目录/帽/父目录不在；覆写承认那道
/// 2026-11-05 方向 A 摘了（留版兜底，下面那段）；R386：射程那道拒也撤了——头上那段注释写明
/// 域界保护转移给 `readSource`/`listSources` 的域过滤）。rel 必须已过 api_rel。
pub(crate) fn write_text_at(
    root: &Path,
    rel: &str,
    content: &str,
    overwrite: bool,
    label: &str,
) -> Result<Value, String> {
    // R476（用户令「资源管理器不屏蔽文件」补漏）：R474 把 refuse_excluded_dirs 的名册换成
    // 完整性集（只 .git/.vv），却漏了这颗**自己内联抄的旧扫描尺** ⇒ fs.writeTextFile /
    // fs.appendTextFile 到 .github/ci.yml、.vscode/settings.json、node_modules/… 仍被拒；
    // 与扩展壳 assertSourceWriteTarget 同族漏网，两壳同批收口＋源码钉防再分家。
    refuse_excluded_dirs(rel, label, "写", false)?;
    let bytes = content.as_bytes();
    if bytes.len() as u64 > TEXT_WRITE_CAP {
        return Err(errf(
            "TOO_LARGE",
            format!(
                "{label} 没写：正文 {} 字节超帽 {}",
                bytes.len(),
                TEXT_WRITE_CAP
            ),
        ));
    }
    let path = root.join(rel);
    let on_disk = fs::metadata(&path).ok().map(|m| m.len());
    // 2026-11-05（用户拍板·方向 A 对齐扩展壳）：摘「已在盘上而没带 overwrite:true＝拒」——
    // 扩展壳 2026-11-04 已摘同颗闸（覆写前自动留版＝可回退，⛔ 是盲盖），桌面这半颗没跟上＝同一枪两壳两脸。
    // 回退网照旧：`write_with_snapshot` 覆写在盘档先留版（snapshot 槽号进回包）——可回退是**可验证事实**，
    // 由那颗自检测试的「覆写后快照槽非空 ∧ 槽内字节＝旧文」钉着。overwrite 形参留位（签名不动、调用点不动），
    // 类型闸（check_arg_types／bad_type_paths）照旧拦 "yes" 那族坏形状。
    let _ = overwrite;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            return Err(errf(
                "NOT_FOUND",
                format!("{label} 没写：父目录不在（{}）", parent.display()),
            ));
        }
    }
    refuse_link_escape(root, &path, label, "写", true)?;
    // 编码往返闸（5ad6929 桌面镜像，2026-11-08）：在档且不是合法 UTF-8 ⇒ 拒在落笔前——读降级
    // （lossy 替换符）→改→整写回＝原字节静默换形态（经典读-改-写回毁档）；快照兜「能回」，挡不住
    // 「没人知道坏了」。GBK 那族正中；UTF-16 必含 NUL＝必非法；UTF-8 BOM 合法照过（不误伤）。
    // 判据＝std 的严格解码（⛔ 手抄第二套 UTF-8 判定）。
    if on_disk.is_some() {
        let old = fs::read(&path)
            .map_err(|e| errf("HANDLER_ERROR", format!("{label} 写前读旧档失败：{e}")))?;
        if std::str::from_utf8(&old).is_err() {
            return Err(errf("BAD_REQUEST", format!(
                "{label} 没写：目标文件不是合法 UTF-8（疑似 GBK/UTF-16 旧编码）——先在编辑器里把它转存成 UTF-8（状态栏「编码」→ 以编码保存），再让工具写；直接写会把原字节换成替换符形态＝静默毁档")));
        }
    }
    // R284／#179 尾格：seq 进回包——"这一枪留了第几版"由网本体说，⛔ 让调用方回头看目录猜。
    let snap = crate::snapshots::write_with_snapshot(&root, &path, content.as_bytes())
        .map_err(|e| errf("HANDLER_ERROR", format!("{label} 写盘失败：{e}")))?;
    Ok(
        json!({ "path": rel, "bytes": bytes.len(), "created": on_disk.is_none(), "replacedBytes": on_disk, "snapshot": snap }),
    )
}

/// 姿态回包的纯体（颗数⛔ 写死在文案里那课的前车之鉴——这颗只说形状，读数全从参数来）。
pub(crate) fn status_json(root: &Path, bridge_listening: bool, pending_approvals: usize) -> Value {
    let fold = crate::gates::effective(root);
    let grants = crate::gates::grants_effective(root, &fold.contract);
    json!({
        "shell": "desktop",
        "gatesPresent": true,
        "bridgeListening": bridge_listening,
        "pendingApprovals": pending_approvals,
        // R200／#157：这句话此前**只活在窗口标题里**——首页与画布都答不出"现在开的到底是哪颗目录"，
        // 而双击 `.exe` 那一档它其实是 exe 那颗目录（#172 那一族的最后一颗：看得见东西却说不出出处）。
        // `projectRootSource` 说清它是怎么被选中的；扩展壳同名臂报 `workspaceFolder`（两壳同键、各报各的真值）。
        // R666b（D5）：`noProjectChosen` 档**不报根**——exe 目录不是用户的工程，报出去＝树/布局键/
        //   quick walk 全体拿 Program Files 冒充工作区（首启＝真空窗脸才诚实；欢迎页自会说"还没选工程"）。
        // R666b（D4）：source 换根随动（SwappedIn）——开机判据⛔ 永久代表现根。
        "projectRoot": if matches!(*crate::STARTUP_ROOT_SOURCE.lock().unwrap(), Some(crate::RootSource::NoProjectChosen)) {
            Value::Null
        } else {
            json!(root.to_string_lossy())
        },
        "projectRootSource": match *crate::STARTUP_ROOT_SOURCE.lock().unwrap() {
            Some(crate::RootSource::LaunchedWith) => "launchedWith",
            Some(crate::RootSource::LastProject) => "lastProject",
            Some(crate::RootSource::NoProjectChosen) => "noProjectChosen",
            Some(crate::RootSource::SwappedIn) => "swappedIn",
            None => "unknown",
        }.to_string(),
        // R200／#116：这份工程自己写的收窄在桌面上⛔ 是"没人读"了——那颗读数要说得出动了没动、
        // 关掉哪台端点、几颗没认（句子由界面层 `t()` 拼，这里只交数）。
        "override": crate::gates::summary(&fold),
        // 束2／#116 最后一半：档案闸③的同形读数——⛔ 只活在拒单里，用户与 agent 都要能先问一句"这道闸现在在跑吗"。
        "grants": crate::gates::grants_summary(&grants),
        // R200／#117：审计通道现状（字段名与扩展壳 `auditChannelState()` 同一套）。丢账曾经只往 stderr 说话，
        // 而 stderr 在发版形态下没有读者——这颗是"账上少了"唯一能被界面与 agent 问到的出口。
        "audit": crate::audit::channel_state(root),
        // R200／#115＋#115 后半：现在答你的是哪颗后端、这台机器跑得动哪几颗——那颗数走 `effective(root)`
        // ＝本窗口按过的 > 工程 `.vscode/settings.json` 点名的 > 内置 mock，与真起的那颗进程问的同一颗出口。
        "agent": crate::agent::readout(root),
    })
}

/// writeTextFile 桌面实装（R318／#193：State 壳溶解——root-only 直调）。
fn write_text_file_at(root: &Path, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "writeTextFile 的 path 不能是空串（必填空串也算在场，形状在这里验）",
        ));
    }
    let rel = api_rel(raw)?;
    let content = args
        .get("content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| errf("BAD_ARGS", "writeTextFile 的 content ⛔ 不是字符串"))?;
    let overwrite = arg_bool(&args, "overwrite", "writeTextFile")?;
    write_text_at(root, &rel, content, overwrite, "writeTextFile")
}

/* ── R368（审查 P0-4）：文件操作族四颗（createFile／createFolder／renamePath／deletePath）────────
 * 桌面用户面的写枪此前只有 writeTextFile 一颗——建/改/删三族都⛔ 落地（审查 P0-4 的欠账）。
 * 纪律正本就是上面那颗 `write_text_at`：工程根 confinement（`api_rel` 拒绝对路径／`..`）＋跳目录集
 * ＋字节帽＋冲突当面拒＋写前快照（R386：射程白名单那道撤了——why 见 `write_text_at` 头上那段）；
 * 审计行由 `rpc_reply` 统一落（auto／denied 一枪一行），这里⛔ 再记一遍。⛔ mcpserver.rs 的 MCP
 * 工具注册表本刀不动——agent 面注册＝另一刀。
 *
 * 名册形状：这四颗是 **deskLocal**——只长在桌面 vvh_request 臂上，⛔ 进 `shared/apiRequired.json`
 * （那本册的 methods／required 与契约 rpc 面由 rosterCounts/argTypesRoster 钉成一张等式，其中
 * required 那一段的键必须⇔契约里标 rpc 的工具；本族的契约射程归扩展壳 `fs.*` 工具＝MCP/tool 线，
 * 塞进 required 段就把那头顶红了）。必填与形状由各臂用 `arg_str`/`arg_str_or` 自守（#135 那颗
 * reader；缺/错型＝BAD_ARGS），`gate_rpc` 对"契约查无此 ref"照旧放行＝桌面自己私有的一条线
 * （那格注释写在 gate_rpc 头上）。分岔登记＝tests/unit/tauriMirror.test.ts 的 DESK_LOCAL_RPC
 * ＋tests/unit/vscodeShell.test.ts 的 DESK_LOCAL_RPC（桌面桥 `desktop.ts` 是前端唯一调用点；
 * R386 起本族添 childrenOf/copyPath/setDocRole 三颗，W3／R409 再添 initProject 一颗——登记两处已同步）。
 *
 * 分工（两颗主人，⛔ 互相顶）：画布文档域 `.djs` 的**新建**走既有 `newDoc`（补扩展名＋重名递增＋
 * 当场开档——那颗的用户语义是"给我起一份能编辑的画布"，⛔ 塞进这族的"建一颗空档"里）；
 * 本族对 `.djs` 只管改名/删除（改/删是文件操作，新建不是）。
 */

/// 完整性目录族（R474 收口）：`.git`＝仓库内部（改/删＝仓库损坏面）、`.vv`＝审计账/快照网
/// （改/删＝回退网与追责链的完整性）。其余点开头目录（.github/.vscode/.claude…）与
/// node_modules/dist/target **不再挡**——用户令「资源管理器不屏蔽文件」覆盖读写两面
/// （旧形 `is_excluded_dir_name` 把一切点开头目录全拒＝.github/ci.yml 与 .vscode/settings.json
/// 连编辑器都打不开＝真机复现在案）。
const INTEGRITY_DIRS: [&str; 2] = [".git", ".vv"];

fn is_integrity_dir_name(name: &str) -> bool {
    INTEGRITY_DIRS.contains(&name)
}

/// 跳目录闸的共享件（`write_text_at` 那颗判法收出来给本族共用）：rel 的**目录段**都⛔ 踩
/// 完整性集（R474 收口前＝`is_excluded_dir_name` 全量点开头＋构建三目录——用户令收窄）；
/// `with_tail`＝终点本身也是目录（建夹／改夹／删夹连末段一起查）。
/// R474：工程根本身⛔ 删／改名／被顶——旧形靠「.」撞点前缀跳目录集的**误伤**撑着，收窄后必须显式立闸
/// （删 . ＝把整个工程连盘带档清掉，真机实测在本闸缺席时会发生）。
fn refuse_project_root_target(rel: &str, label: &str, verb: &str) -> Result<(), String> {
    let norm = rel.replace('\\', "/");
    if norm.is_empty() || norm == "." || norm == "./" {
        return Err(errf(
            "BAD_REQUEST",
            format!("{label}：工程根本身不{verb}（那是整个工程）"),
        ));
    }
    Ok(())
}
pub(crate) fn refuse_excluded_dirs(
    rel: &str,
    label: &str,
    verb: &str,
    with_tail: bool,
) -> Result<(), String> {
    let segs: Vec<&str> = rel.split('/').filter(|s| !s.is_empty()).collect();
    let n = segs.len().saturating_sub(if with_tail { 0 } else { 1 });
    if let Some(d) = segs[..n].iter().find(|s| is_integrity_dir_name(s)) {
        return Err(errf(
            "BAD_REQUEST",
            format!("{label} 没{verb}：「{d}/」是完整性目录（仓库内部与审计账——⛔ 归本工具改写）"),
        ));
    }
    Ok(())
}

/// createFile 桌面实装（R368；R386 放宽）：空档落盘。**扩展名任意**（.json/.md/.abc 都行——
/// 用户明令全文件系统；域界保护的理由与去向见 `write_text_at` 头上那段）。`.djs` 仍专拒指路
/// newDoc（分工两颗主人：建画布的活⛔ 被这颗顶）。其余四道原样：已存在**永远**拒（覆盖是
/// writeTextFile 带 overwrite:true 的活，⛔ 静默顶掉）；父目录不在＝拒（建夹是 createFolder 的活，
/// ⛔ 隐式建夹）；帽与跳目录照 `write_text_at`。
fn create_file_at(root: &Path, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "createFile 的 path 不能是空串（必填空串也算在场，形状在这里验）",
        ));
    }
    let rel = api_rel(raw)?;
    let content = arg_str_or(&args, "content", "createFile", "")?;
    refuse_excluded_dirs(&rel, "createFile", "建", false)?;
    if ext_of(&rel) == "djs" {
        return Err(errf("BAD_REQUEST", format!(
            "createFile 没建：.djs 是画布文档域——建画布走 newDoc（分工：createFile 只管源码与文本，两颗主人⛔ 互相顶）")));
    }
    let bytes = content.as_bytes();
    if bytes.len() as u64 > TEXT_WRITE_CAP {
        return Err(errf(
            "TOO_LARGE",
            format!(
                "createFile 没建：正文 {} 字节超帽 {}",
                bytes.len(),
                TEXT_WRITE_CAP
            ),
        ));
    }
    let path = root.join(&rel);
    if path.exists() {
        let size = fs::metadata(&path).ok().map(|m| m.len()).unwrap_or(0);
        return Err(errf("BAD_REQUEST", format!(
            "createFile 没建：{rel} 已在盘上（{size} 字节）——覆盖那一步走 writeTextFile 带 overwrite:true，不会静默顶掉")));
    }
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            return Err(errf(
                "NOT_FOUND",
                format!(
                    "createFile 没建：父目录不在（{}）——建夹是 createFolder 的活，⛔ 隐式建夹",
                    parent.display()
                ),
            ));
        }
    }
    refuse_link_escape(root, &path, "createFile", "建", true)?;
    // 写前快照＝writeTextFile 那颗网：新建本来不存在 ⇒ 网的第②支（没有上一版可留）⇒ 回包 snapshot=null。
    crate::snapshots::write_with_snapshot(root, &path, bytes)
        .map_err(|e| errf("HANDLER_ERROR", format!("createFile 写盘失败：{e}")))?;
    Ok(json!({ "path": rel, "bytes": bytes.len(), "created": true, "snapshot": Value::Null }))
}

/// createFolder 桌面实装（R368）：幂等建夹（mkdir -p 式——缺的中间层一起补；重跑同一枪＝ok 且
/// `created:false`，VS Code 语义）。已被一颗**文件**占名＝拒（目录与文件⛔ 互顶，那⛔ 是幂等能抹平的形状）。
fn create_folder_at(root: &Path, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "createFolder 的 path 不能是空串（必填空串也算在场，形状在这里验）",
        ));
    }
    let rel = api_rel(raw)?;
    refuse_excluded_dirs(&rel, "createFolder", "建", true)?;
    let path = root.join(&rel);
    refuse_link_escape(root, &path, "createFolder", "建", true)?; // 在幂等早退前面——「linkout 已在」那句 ok 会把链接在逃这件事瞒住
    if path.is_dir() {
        // 幂等那格：ok 而盘上一颗字节不动；`created:false`＝"已在"那句真话（审计行照记，verdict auto）。
        return Ok(json!({ "path": rel, "created": false }));
    }
    if path.exists() {
        return Err(errf(
            "BAD_REQUEST",
            format!("createFolder 没建：{rel} 已被一颗文件占着——目录与文件同名互顶不相容"),
        ));
    }
    fs::create_dir_all(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("createFolder 没建：{rel}（{e}）")))?;
    Ok(json!({ "path": rel, "created": true }))
}

/// .vv/project.json 模板（W3／R409）。⚠ 写成**字面模板**而⛔ 用 `json!`＋`to_string_pretty` 组装：
/// serde_json 没开 preserve_order ⇒ 组装键会被按字母重排，而扩展壳 `vvProject.ts` 走
/// `JSON.stringify(PROJECT_JSON, null, 2)`＝插入序——两壳会写出两份不同字节（镜像判据＝逐字节）。
const VV_PROJECT_JSON: &str = r#"{
  "schemaVersion": "0.3.1",
  "kind": "project",
  "$schema": "../schemas/vv-project.schema.json",
  "meta": {
    "name": "",
    "description": ""
  },
  "paths": {
    "outDir": "build",
    "cacheDir": ".vv/cache"
  },
  "resolution": {
    "searchOrder": [
      "sameFolder",
      "root",
      "global"
    ],
    "maxDepth": 8,
    "allowSelfReference": false
  }
}
"#;

/// .vv/.gitignore 模板（CONFIG_PROTOCOL §12.5 规则表——本机/易失不提交，结构化共识保持提交）。
const VV_GITIGNORE: &str =
    "# verilog-visualizer 本机/易失配置（CONFIG_PROTOCOL §12.5）——结构化共识保持提交
env.json
runtime.json
cache/
agent/
audit/
";

/// initProject 桌面实装（W3／R409·deskLocal，R368 形——名册/登记口径见 create_file_at 头上那段）。
/// 语义主人＝扩展壳 `extension/src/vvProject.ts`（协议 v0.3.1 §3/§12.5，命令 `verilogViz.initProject`）：
/// 幂等建 .vv/ 骨架两件——已存在的文件**一颗不覆**（手编内容神圣），只补缺；回 `{created, kept}`
/// （根相对名）。后续阶段文件（env.json/api.grants.json/branch-B 目录）⛔ 提前创建。
/// ⚠ `.vv` 在跳目录集里（点开头另判）——这里**有意**不走 `refuse_excluded_dirs`：目标是协议自己
/// 的两颗常量，⛔ 是用户输入；用户路径那族（createFile/createFolder）照旧拒 `.vv/`，两不混淆。
pub(crate) fn init_project_at(root: &Path) -> Result<Value, String> {
    let vv = root.join(".vv");
    fs::create_dir_all(&vv).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("initProject 没建：.vv/ 建不成（{e}）"),
        )
    })?;
    let targets: [(&str, &str); 2] = [
        (".vv/project.json", VV_PROJECT_JSON),
        (".vv/.gitignore", VV_GITIGNORE),
    ];
    let mut created: Vec<&str> = Vec::new();
    let mut kept: Vec<&str> = Vec::new();
    for (rel, text) in targets {
        let path = root.join(rel);
        if path.exists() {
            kept.push(rel);
            continue;
        }
        crate::snapshots::write_with_snapshot(root, &path, text.as_bytes()).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("initProject 没建：{rel} 写盘失败（{e}）"),
            )
        })?;
        created.push(rel);
    }
    Ok(json!({ "created": created, "kept": kept }))
}

/// W3／R411（MAP #8·示例画廊）的宿主腿：把**前端交来的那一份示例正文**落到工程根的 `examples/` 里。
///
/// 为什么正文由前端交而⛔ 在这里再存一份：目录本体＝`shared/examples.ts` 的 `VERILOG_EXAMPLES`
/// （TS 侧唯一主人，扩展壳 `examples.ts::openExamples` 也读它）。Rust 再抄一遍就是本项目一直在清的
/// 那族"两份实现各说各话"（同名两义、改一边忘另一边）。代价是这颗臂收到的是**调用方给的正文**——
/// 所以纪律一条⛔ 减：路径／跳目录／字节帽／冲突／写前快照全走 `write_text_at` 那颗既有主人
/// （与 `fs.writeTextFile` 同一套六道拒单），本函数只加三件事：
///  ① 名字只取**最后一段**且必须 `.v`——带 `/` 的实参＝想让我写到别处去（消毒丢段＝拿一颗他没要求的
///     档去写，#112 那格的同族），这里当场点名拒；
///  ② 空正文拒（示例正文为空＝前端那份数据坏了，⛔ 落一颗 0 字节的档进工程还说成功＝#135 那一族最坏的一颗）；
///  ③ 重名走 `unique_name` 让位（与 createFile／另存同一条 `(n)` 规则），所以传给写手的 `overwrite`
///     恒 false 而⛔ 会撞冲突那一支——让位是**新建**语义，⛔ 盖掉用户已经改过的那份示例。
/// 打开与编译⛔ 在这颗臂里做：扩展壳那两步（showTextDocument + compileAndShow）在桌面上归 SPA 的现成进路，
/// 宿主只交回落点（R166／#167 口径：写面必须说得出落点）。
fn open_examples_at(root: &Path, args: &Value) -> Result<Value, String> {
    let raw = arg_str(args, "fileName", "openExamples")?;
    let source = arg_str(args, "source", "openExamples")?;
    let base = raw.replace('\\', "/");
    let base = base.rsplit('/').next().unwrap_or("").to_string();
    let safe = sanitize_rel(&base, "");
    if safe.is_empty() || safe.contains('/') {
        return Err(errf(
            "BAD_ARGS",
            format!(
            "openExamples 没写：fileName 得是一颗裸档名（例：example_and.v），交来的是「{base}」"),
        ));
    }
    // 域界交回现成那颗主人：`VERILOG_EXT` 是 `shared/verilogDomain.ts` 的 Rust 镜像（`list_sources`／
    // `strip_verilog_ext_of` 同一族）。⛔ 在这里手写 `.v`——清单 `shared/examples.ts` 两壳共读，
    // 将来加一颗 `.sv` 示例＝扩展壳照写、桌面照拒（那颗 TS 档头警告的"少改一遍＝同一动作两种答案"）。
    let dot = safe
        .rfind('.')
        .map(|i| safe[i + 1..].to_lowercase())
        .unwrap_or_default();
    if !VERILOG_EXT.contains(&dot.as_str()) {
        return Err(errf(
            "BAD_ARGS",
            format!(
                "openExamples 没写：「{safe}」不在编译域里（示例只该落 .{}），交来的是「{safe}」",
                VERILOG_EXT.join("/.")
            ),
        ));
    }
    if source.trim().is_empty() {
        return Err(errf("BAD_ARGS", format!(
            "openExamples 没写：{safe} 的正文是空的——空正文＝那份示例数据本身坏了，⛔ 落一颗 0 字节的档进工程再回成功")));
    }
    let dir = root.join("examples");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("openExamples 没写：examples/ 建不成（{e}）"),
            )
        })?;
    }
    let rel = unique_name(root, &format!("examples/{safe}"));
    write_text_at(root, &rel, source, false, "openExamples")
}

/* ── 「绑定不孤儿」（R368）：改名/删除一颗 .djs 时它那张层表的随迁 ──────────────────────────
 * 实读的存储形状（`write_doc_table_at`/`doc_table_rel` 那条线）：表＝**文档所在目录**的一颗
 * `.verilogviz.json`；bindings 的键＝`{本层宿主名}::{实例}`、值＝**相对那张表所在目录**的部件名
 * （协议 §5 v0.4）。所以"把表随迁"拆成两件事：
 *  ① host==本档 的条目（本档自己的绑定）：改名＝搬到新层表（同目录＝原地换 host 名；跨目录＝值按
 *     新层折——`layer_value`/`resolve_layer_value` 是 doc_layer_write 同一颗折法的主人）；
 *     删除＝摘除（host 档都没了，条目留下去就是孤儿）。
 *  ② 同表里**值**指向本档的别档条目（本档被别档当部件绑着）：改名＝值就地改指新落点；删除＝写空值
 *     （读侧 `layer_fold` 对空值＝取消那一条——v0.4 本来就有的删绑语义，⛔ 留一条指空的值）。
 * 表在而读不出／bindings 形状坏＝**整颗拒单**（HANDLER_ERROR）：迁一半留孤儿比不改名更贵。
 * 层表**之外**的别档引用⛔ 随迁：为一次改名去改写全工程每张表＝越权（v0.4 判据＝只动本文档条目），
 * 那类引用的读端在编译期有显式的"读不到部件"兜底——响的那句真话，好过静默改写别档。
 */
/// 读一张层表。`Ok(None)`＝表不在盘上（无绑定可迁，一颗字节不动）；`Err`＝表在而读不出/形状坏——
/// 调用方整颗拒单。回（表路径，整颗 JSON，bindings 折本）。
fn load_meta_table(
    root: &Path,
    dir: &str,
) -> Result<Option<(PathBuf, Value, serde_json::Map<String, Value>)>, String> {
    let rel = meta_path(dir);
    let path = root.join(&rel);
    if !path.is_file() {
        return Ok(None);
    }
    let bad = || {
        errf("HANDLER_ERROR", format!(
        "改名/删除没做成：{rel} 读不出或形状坏——带着一张读不出的绑定表动档会留孤儿条目，先修好那张表"))
    };
    let obj = read_json(&path).ok_or_else(bad)?;
    let bindings = match obj.get("bindings") {
        None => serde_json::Map::new(), // 没这段＝没有绑定可迁（写侧同款默认）
        Some(b) => b.as_object().cloned().ok_or_else(bad)?, // 有而形状坏＝拒
    };
    Ok(Some((path, obj, bindings)))
}

/// 随迁的账（R386 三维）：`moved`＝搬走的本档绑定条目、`relinked`＝就地改指的值引用、
/// `roles`＝随档搬的角色条目（0/1）。`rebound`/`relinked` 两颗回包键的语义只归 bindings——
/// roles 单独一维（回包 `rolesMoved`），⛔ 混进旧键（desktop.ts 的 RenameReceipt 已按旧义定型）。
#[derive(Default)]
struct DocTableMigr {
    moved: usize,
    relinked: usize,
    roles: usize,
}

/// renamePath 的随迁：本档条目搬到新层表＋同表值引用改指（R386 起 roles 段条目同批随迁）。
/// 写序＝新层表先落、旧层表后落（中途写败＝整颗拒、档名未动；重试收敛：重读旧表重折，
/// 新层表同键同值幂等重插）。同目录改名＝一张表原地换 host 名（只写一次）。
fn migrate_doc_table_for_rename(root: &Path, from: &str, to: &str) -> Result<DocTableMigr, String> {
    let _table = table_write_guard(); // H1a：改名随迁「读旧表→折→落新/旧两张」整段排队
    let from_dir = dir_rel_of(from);
    let Some((table_path, obj, bindings)) = load_meta_table(root, &from_dir)? else {
        return Ok(DocTableMigr::default());
    };
    let base_from = rel_from(&from_dir, from);
    let to_dir = dir_rel_of(to);
    let base_to = rel_from(&to_dir, to);
    let resolves_to_from = |v: &str| resolve_layer_value(&from_dir, v) == from;
    let mut moved: Vec<(String, String)> = Vec::new(); // (实例, 根相对部件名)
    let mut relinked = 0usize;
    for (k, v) in bindings.iter() {
        let val = str_of(v);
        let (host, inst) = split_binding_key(k);
        if host == base_from {
            moved.push((inst.to_string(), resolve_layer_value(&from_dir, &val)));
        } else if resolves_to_from(&val) {
            relinked += 1;
        }
    }
    // R386 roles 段随迁（与 bindings 同一条「绑定不孤儿」纪律）：本档的角色条目（键＝表内相对名，
    // `doc_role_of` 同一颗折法）从旧层表摘走——改名后旧键下的角色就是孤儿（读端按新名查表＝永远查
    // 不到，改名一次角色悄悄清零）。同层＝原地换键；跨层＝条目搬进新层表。
    let roles_present = obj.get("roles").is_some();
    let mut roles = obj
        .get("roles")
        .and_then(|r| r.as_object())
        .cloned()
        .unwrap_or_default();
    let role_val = roles.remove(&base_from);
    let roles_moved = usize::from(role_val.is_some());
    if moved.is_empty() && relinked == 0 && roles_moved == 0 {
        return Ok(DocTableMigr::default()); // 这张表没本档的份——一颗字节不动
    }
    // 旧层表折出"剩下的"：本档条目摘走，别档指过来的值改指新落点（仍相对旧表所在目录）。
    let mut next = serde_json::Map::new();
    for (k, v) in bindings.iter() {
        let val = str_of(v);
        let (host, _) = split_binding_key(k);
        if host == base_from {
            continue;
        }
        if resolves_to_from(&val) {
            next.insert(k.clone(), Value::String(rel_from(&from_dir, to)));
        } else {
            next.insert(k.clone(), Value::String(val));
        }
    }
    // roles 段只在它本来在场、或这次真搬了条目时才写——⛔ 给一张从没 roles 的手编表凭空添段
    //（writeMeta「手编内容不覆盖」纪律：别段字段⛔ 被抹，同一条对"凭空多段"也成立）。
    let write_roles = roles_present || roles_moved > 0;
    if from_dir == to_dir {
        // 同层：新 host 名的条目落回同一张表（值不变——同一颗目录作基准）。
        for (inst, root_rel) in &moved {
            next.insert(
                join_binding_key(&base_to, inst),
                Value::String(layer_value(&to_dir, root_rel)),
            );
        }
        if let Some(v) = role_val {
            roles.insert(base_to.clone(), v);
        }
        let mut obj_out = obj;
        obj_out["bindings"] = Value::Object(next);
        if write_roles {
            obj_out["roles"] = Value::Object(roles);
        }
        write_json(root, &table_path, &obj_out)?;
        return Ok(DocTableMigr {
            moved: moved.len(),
            relinked,
            roles: roles_moved,
        });
    }
    // 跨层：新层表（可能不存在＝新建）先落；再落旧层表。
    let (to_path, mut to_obj, mut to_bindings) = match load_meta_table(root, &to_dir)? {
        None => (
            root.join(meta_path(&to_dir)),
            json!({}),
            serde_json::Map::new(),
        ),
        Some(triple) => triple,
    };
    if !to_obj.is_object() {
        to_obj = json!({});
    }
    for (inst, root_rel) in &moved {
        to_bindings.insert(
            join_binding_key(&base_to, inst),
            Value::String(layer_value(&to_dir, root_rel)),
        );
    }
    to_obj["bindings"] = Value::Object(to_bindings);
    if let Some(v) = role_val {
        let mut to_roles = to_obj
            .get("roles")
            .and_then(|r| r.as_object())
            .cloned()
            .unwrap_or_default();
        to_roles.insert(base_to, v);
        to_obj["roles"] = Value::Object(to_roles);
    }
    write_json(root, &to_path, &to_obj)?;
    let mut obj_out = obj;
    obj_out["bindings"] = Value::Object(next);
    if write_roles {
        obj_out["roles"] = Value::Object(roles);
    }
    write_json(root, &table_path, &obj_out)?;
    Ok(DocTableMigr {
        moved: moved.len(),
        relinked,
        roles: roles_moved,
    })
}

/// 清表清了、档却删不成时把动过的绑定表**逐颗折回原样**（R433：目录那一腿与文件那一腿共用这一句纪律，
/// 一颗 helper 而⛔ 两处各写一遍——两处各写＝改一处忘另一处＝"半途态"从一处溜回来）。
/// 折不动的那几颗把原因接回去（⛔ 假装收回来了：账上没落字＝下一任读者以为退得回）。
fn restore_meta_tables(
    root: &Path,
    originals: &mut Vec<(PathBuf, Value, serde_json::Map<String, Value>)>,
) -> Option<String> {
    let _table = table_write_guard(); // H1a：回滚逐张折回也在闸内（回滚半路撞上别枪写＝二次半途态）
    let mut notes: Vec<String> = Vec::new();
    while let Some((table_path, mut obj, bindings)) = originals.pop() {
        obj["bindings"] = Value::Object(bindings);
        if let Err(e) = write_json(root, &table_path, &obj) {
            notes.push(format!("{}（{e}）", table_path.to_string_lossy()));
        }
    }
    if notes.is_empty() {
        None
    } else {
        Some(format!(
            "另外 {} 颗绑定表没折回去——重试整枪即可收敛",
            notes.len()
        ))
    }
}

/// deletePath 的清表：本档条目摘除＋同表值引用写空（读侧取消那一条）。回 (摘了几条, 取消了几条, 0/1 角色条目)。
fn cleanup_doc_table_for_delete(root: &Path, rel: &str) -> Result<(usize, usize, usize), String> {
    let _table = table_write_guard(); // H1a：删档清表 RMWA 整段排队（回滚恢复与之同闸串行）
    let dir = dir_rel_of(rel);
    let Some((table_path, obj, bindings)) = load_meta_table(root, &dir)? else {
        return Ok((0, 0, 0));
    };
    let base = rel_from(&dir, rel);
    let mut next = serde_json::Map::new();
    let mut removed = 0usize;
    let mut killed = 0usize;
    for (k, v) in bindings.iter() {
        let val = str_of(v);
        let (host, _) = split_binding_key(k);
        if host == base {
            removed += 1; // 本档自己的绑定＝跟着档走
            continue;
        }
        if resolve_layer_value(&dir, &val) == rel {
            killed += 1; // 别档指过来的值＝写空＝读侧取消（layer_fold 的空值语义）
            next.insert(k.clone(), Value::String(String::new()));
        } else {
            next.insert(k.clone(), Value::String(val));
        }
    }
    // R386 roles 段同批清（「绑定不孤儿」对角色那条的删除面）：档没了角色条目留下去＝孤儿
    //（同名重建会悄悄继承旧角色）。表里本来没有 roles 段时⛔ 凭空添段（随迁那格同一条纪律）。
    let roles_present = obj.get("roles").is_some();
    let mut roles = obj
        .get("roles")
        .and_then(|r| r.as_object())
        .cloned()
        .unwrap_or_default();
    let role_removed = usize::from(roles.remove(&base).is_some());
    if removed == 0 && killed == 0 && role_removed == 0 {
        return Ok((0, 0, 0));
    }
    let mut obj_out = obj;
    obj_out["bindings"] = Value::Object(next);
    if roles_present || role_removed > 0 {
        obj_out["roles"] = Value::Object(roles);
    }
    write_json(root, &table_path, &obj_out)?;
    Ok((removed, killed, role_removed))
}

/// #208（账本卷八十四）：跨层引用反扫——同层清表那颗只管「被删档自己那层」；别的层把值写成
/// `../parts/a.djs` 这类**按层相对**、或前缀键宿主段指过来时，删完留着死引用（「绑定不孤儿」在这维穿帮，
/// 文件/目录两腿同病）。这颗把工程层表全集扫一遍：值与宿主段都过 `resolve_layer_value`（与 layer_fold
/// 同一颗主人，⛔ 另写 resolve）命中＝被删档（或目录腿的子树）⇒ 写空＝读侧点名取消（M3② 空洞语义），
/// 颗数并进回包 relinked。⛔ 被删子树内的层（表随档同没）；⛔ 已在 originals 的同层表（cleanup 管过、
/// 防二重状态回滚）；动过的表照入 originals Vec＝与既有回滚链同一句纪律（restore_meta_tables 现成）。
/// 帽：扫过的目录数超 4096＝Err（调用方折回＋拒删——静默跳过＝"扫过了"的谎話，与本仓"算出来的"同族纪律）。
fn sweep_foreign_tables_for_delete(
    root: &Path,
    targets: &[(&str, bool)],
    originals: &mut Vec<(PathBuf, Value, serde_json::Map<String, Value>)>,
) -> Result<usize, String> {
    let _table = table_write_guard(); // H1a 同域：他表 RMWA 也排队（回滚与写同闸，锁序不破既有恒定）
    let hit = |layer: &str, seg: &str| -> bool {
        if seg.is_empty() {
            return false;
        }
        let rv = resolve_layer_value(layer, seg);
        if rv.is_empty() {
            return false;
        }
        targets
            .iter()
            .any(|(rel, isd)| rv == *rel || (*isd && rv.starts_with(&format!("{rel}/"))))
    };
    let seen: std::collections::HashSet<PathBuf> = originals.iter().map(|t| t.0.clone()).collect();
    let mut queue: Vec<String> = vec![String::new()];
    let mut qi = 0usize;
    let mut killed = 0usize;
    let mut swept = 0usize;
    while qi < queue.len() {
        let dir = queue[qi].clone();
        qi += 1;
        swept += 1;
        if swept > 4096 {
            return Err(errf(
                "TOO_LARGE",
                "工程层目录超过 4096 颗——跨层引用反扫罢工，先收浅结构再删（不会静默跳过＝谎话）"
                    .to_string(),
            ));
        }
        let tp = root.join(meta_path(&dir));
        if !seen.contains(&tp) {
            if let Some((path, obj, bindings)) = load_meta_table(root, &dir)? {
                let mut next = serde_json::Map::new();
                let mut ch = 0usize;
                for (k, v) in bindings.iter() {
                    let val = str_of(v);
                    let (host, _) = split_binding_key(k);
                    let struck = hit(&dir, &val) || (!host.is_empty() && hit(&dir, host));
                    if struck {
                        ch += 1;
                        next.insert(k.clone(), Value::String(String::new()));
                    } else {
                        next.insert(k.clone(), v.clone());
                    }
                }
                if ch > 0 {
                    originals.push((path.clone(), obj.clone(), bindings.clone()));
                    let mut obj_out = obj;
                    obj_out["bindings"] = Value::Object(next);
                    write_json(root, &path, &obj_out)?;
                    killed += ch;
                }
            }
        }
        let base = if dir.is_empty() {
            root.to_path_buf()
        } else {
            root.join(&dir)
        };
        let rd = match fs::read_dir(&base) {
            Ok(r) => r,
            Err(_) => continue,
        };
        for e in rd.flatten() {
            if !e.file_type().map(|ft| ft.is_dir()).unwrap_or(false) {
                continue;
            }
            let name = e.file_name().to_string_lossy().replace('\\', "/");
            let sub = if dir.is_empty() {
                name
            } else {
                format!("{dir}/{name}")
            };
            if sub.split("/").any(|s| is_excluded_dir_name(s)) {
                continue;
            }
            // 被删子树整支跳过（里面的层表随目录同没，⛔ 往将不存在的档写字）
            if targets
                .iter()
                .any(|(rel, isd)| *isd && (sub == *rel || sub.starts_with(&format!("{rel}/"))))
            {
                continue;
            }
            queue.push(sub);
        }
    }
    Ok(killed)
}

/// 一棵子树的清单（根相对名＋字节数）。帽与深度的判在调用方——这里只把树走直。
/// ⚠ 只递归真目录（read_dir 的 file_type ⛔ 跟 symlink/junction——盘上的环⛔ 变成死递归）。
/// R452/#219・L1（R451 审查批）：链接条目旧形 is_dir/is_file 两不进＝**静默丢**——copyPath 整夹
/// 拷完回包报 files 数，链接那颗悄悄没拷、用户以为拷全了。修＝⛔ 跟（环/外锚纪律照旧）、
/// 收进 `links` 交调用方**回包点名**（copyPath 目录支；删面/探测面照旧丢弃＝行为不变）。
pub(crate) fn walk_subtree(
    prefix: &str,
    path: &Path,
    depth: usize,
    files: &mut Vec<(String, u64)>,
    dirs: &mut usize,
    dir_list: &mut Vec<String>,
    links: &mut Vec<String>,
) -> Result<(), String> {
    if depth > SCAN_DEPTH as usize {
        return Err(errf("BAD_REQUEST", format!(
            "{prefix} 下那棵树比盘点深度还深——先手动收浅再动（帽与盘点同一颗：SCAN_DEPTH={SCAN_DEPTH}）")));
    }
    let rd =
        fs::read_dir(path).map_err(|e| errf("HANDLER_ERROR", format!("读 {prefix} 失败：{e}")))?;
    for e in rd {
        let e = e.map_err(|e| errf("HANDLER_ERROR", format!("读 {prefix} 失败：{e}")))?;
        let ft = e
            .file_type()
            .map_err(|e| errf("HANDLER_ERROR", format!("读 {prefix} 失败：{e}")))?;
        let name = e.file_name().to_string_lossy().replace('\\', "/");
        let rel = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        if ft.is_symlink() {
            // 链接条目（junction/symlink）：不跟、不丢——点名交调用方（⛔ 静默丢＝用户以为拷全了）
            links.push(rel);
        } else if ft.is_dir() {
            *dirs += 1;
            dir_list.push(rel.clone()); // 先序收目录（父先于子）——copyPath 的空目录保真拷靠这张单
            walk_subtree(&rel, &e.path(), depth + 1, files, dirs, dir_list, links)?;
        } else if ft.is_file() {
            let size = e.metadata().map(|m| m.len()).unwrap_or(0);
            files.push((rel, size));
        }
    }
    Ok(())
}

/// 审查 C4：目录⛔ 进自己的子树（renamePath/copyPath 同一颗判据；前端 `explorerTree.isDescendantTarget`
/// 的宿主镜像——段界对齐＋大小写无关，Windows 文件系统不区分大小写，`Sub` → `sub/x` 也得拦）。
/// 旧形宿主不拦：rename 撞 OS 原始错（Windows 拒移进自己子树＝一句错误脸而非事前拒单），
/// copy 则真造一颗 `a/b/a` 嵌套副本（plan 预收不死循环，但那是用户没要的形状）。
/// 文件恒 false（'a.v/' 开不了头）；from==to 由两颗臂各自的「同一颗」拒单管，这里只管严格子树。
fn dir_into_self(from: &str, to: &str) -> bool {
    let f = from.to_lowercase();
    let t = to.to_lowercase();
    t.starts_with(&format!("{f}/"))
}

/// 全表层扫的底座（§2.3 第二梯队；扩展壳 `tableDirsOf` 镜像）：工程内所有住着 `.verilogviz.json` 的
/// 目录的根相对名（根＝""）。跳目录集照 `is_excluded_dir_name` 同一颗判；深度帽与 `SCAN_DEPTH` 同族
/// （表是手编配置，深度越过扫描纪律的树当没有——与 `project_store_walk` 一族同判据）。
pub(crate) fn table_dirs_of(root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut stack = vec![(String::new(), root.to_path_buf(), 0usize)];
    while let Some((rel, dir, depth)) = stack.pop() {
        if depth > SCAN_DEPTH as usize {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let p = entry.path();
            if p.is_dir() {
                if !is_excluded_dir_name(&name) {
                    stack.push((
                        if rel.is_empty() {
                            name
                        } else {
                            format!("{rel}/{name}")
                        },
                        p,
                        depth + 1,
                    ));
                }
            } else if name == META_FILE {
                out.push(rel.clone());
            }
        }
    }
    out.sort();
    out
}

/// 文件身份的**全表层**迁移/清空（§2.3 第二梯队；扩展壳 `migrateFileRef` 逐条镜像——G1 文件路）：
/// ① 绑定值解析后 === old_full ⇒ 重映射（None＝删除 ⇒ 清）；② `宿主::`前缀键的宿主 === old_full ⇒
/// 键随迁（删除 ⇒ 整键清）；③ 根表 circuits 精确名单随迁/清除。
/// 为什么全表（⛔ 只扫祖先链）：任何目录的表都可能用 `../` 写法指到这颗文件——审查 #12 在册。
/// 桌面自家 roles 段⛔ 在这颗里（roles 只跟"文档自己"的改名——`migrate_doc_table_for_rename` 那条纪律）。
pub(crate) fn migrate_file_ref(
    root: &Path,
    old_full: &str,
    new_full: Option<&str>,
) -> Result<(), String> {
    let _table = table_write_guard(); // H1a：全表层逐张 RMWA＋根表 circuits 那段同一段临界区
    for dir in table_dirs_of(root) {
        let Some((table_path, mut obj, bindings)) = load_meta_table(root, &dir)? else {
            continue;
        };
        let rewrite = |t: &str| -> String {
            if !dir.is_empty() && t.starts_with(&format!("{dir}/")) {
                t[dir.len() + 1..].to_string()
            } else {
                rel_from(&dir, t)
            }
        };
        let mut out = serde_json::Map::new();
        let mut changed = false;
        for (k, v) in bindings.iter() {
            if !v.is_string() {
                out.insert(k.clone(), v.clone());
                continue;
            }
            let raw = str_of(v);
            let mut dropped = false;
            let mut new_key = k.clone();
            let mut new_val = raw.clone();
            if let Some((host, inst)) = k.rsplit_once(KEY_SEP) {
                let host_full = resolve_layer_value(&dir, &normalize_part_name(host));
                if host_full == old_full {
                    match new_full {
                        None => dropped = true, // 删除 ⇒ 宿主没了，整键清
                        Some(nf) => new_key = format!("{}{KEY_SEP}{inst}", rewrite(nf)),
                    }
                }
            }
            if !dropped && resolve_layer_value(&dir, &normalize_part_name(&raw)) == old_full {
                match new_full {
                    None => dropped = true, // 删除 ⇒ 值断了，清
                    Some(nf) => new_val = rewrite(nf),
                }
            }
            if dropped {
                changed = true;
                continue;
            }
            if new_key != *k || new_val != raw {
                changed = true;
            }
            out.insert(new_key, Value::String(new_val));
        }
        if changed {
            obj["bindings"] = Value::Object(out);
            write_json(root, &table_path, &obj)?;
        }
    }
    // 根表 circuits 精确名单（显式取消语义在根——与 circuits_toggle_at 同一本账）
    if let Some((root_path, mut robj, _)) = load_meta_table(root, "")? {
        let circuits: Vec<String> = robj
            .get("circuits")
            .and_then(|c| c.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        if circuits.iter().any(|n| n == old_full) {
            let next: Vec<String> = match new_full {
                Some(nf) => circuits
                    .iter()
                    .map(|n| {
                        if n == old_full {
                            nf.to_string()
                        } else {
                            n.clone()
                        }
                    })
                    .collect(),
                None => circuits.into_iter().filter(|n| n != old_full).collect(),
            };
            robj["circuits"] = json!(next);
            write_json(root, &root_path, &robj)?;
        }
    }
    Ok(())
}

/// 目录前缀族群的**全表层**迁移/清空（§2.3 第二梯队；扩展壳 `migratePrefix` 逐条镜像——G1 目录路）：
/// 值／`宿主::`前缀键／根表 circuits 全族随迁（new_prefix=None＝删除 ⇒ 全族清）。
/// 已搬家的表（位置在 new_prefix 内）跳过——相对书写天然正确，⛔ 二次改写。
pub(crate) fn migrate_prefix(
    root: &Path,
    old_prefix: &str,
    new_prefix: Option<&str>,
) -> Result<(), String> {
    let _table = table_write_guard(); // H1a：目录族群全表层迁移同 migrate_file_ref 一段临界区
    if old_prefix.is_empty() {
        return Ok(());
    } // 根整个没有"改名"语义
    let pre = format!("{old_prefix}/");
    for dir in table_dirs_of(root) {
        if let Some(np) = new_prefix {
            if dir == np || dir.starts_with(&format!("{np}/")) {
                continue;
            } // 已搬家的表
        }
        let Some((table_path, mut obj, bindings)) = load_meta_table(root, &dir)? else {
            continue;
        };
        let mut out = serde_json::Map::new();
        let mut changed = false;
        for (k, v) in bindings.iter() {
            if !v.is_string() {
                out.insert(k.clone(), v.clone());
                continue;
            }
            let raw = str_of(v);
            let mut dropped = false;
            let mut new_key = k.clone();
            let mut new_val = raw.clone();
            if let Some((host, inst)) = k.rsplit_once(KEY_SEP) {
                let host_full = resolve_layer_value(&dir, &normalize_part_name(host));
                if host_full.starts_with(&pre) {
                    match new_prefix {
                        None => dropped = true, // 删除 ⇒ 宿主没了，整键清
                        Some(np) => {
                            new_key = format!(
                                "{}{KEY_SEP}{inst}",
                                rel_from(&dir, &format!("{np}{}", &host_full[old_prefix.len()..]))
                            )
                        }
                    }
                }
            }
            if !dropped {
                let full = resolve_layer_value(&dir, &normalize_part_name(&raw));
                if full.starts_with(&pre) {
                    match new_prefix {
                        None => dropped = true, // 删除 ⇒ 值断了，清
                        Some(np) => {
                            let nf = format!("{np}{}", &full[old_prefix.len()..]);
                            new_val = if !dir.is_empty() && nf.starts_with(&format!("{dir}/")) {
                                nf[dir.len() + 1..].to_string()
                            } else {
                                rel_from(&dir, &nf)
                            };
                        }
                    }
                }
            }
            if dropped {
                changed = true;
                continue;
            }
            if new_key != *k || new_val != raw {
                changed = true;
            }
            out.insert(new_key, Value::String(new_val));
        }
        if changed {
            obj["bindings"] = Value::Object(out);
            write_json(root, &table_path, &obj)?;
        }
    }
    // 根表 circuits 的族群迁移/清除（显式取消名单的语义在根）
    if let Some((root_path, mut robj, _)) = load_meta_table(root, "")? {
        let circuits: Vec<String> = robj
            .get("circuits")
            .and_then(|c| c.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        if circuits
            .iter()
            .any(|n| n == old_prefix || n.starts_with(&pre))
        {
            let next: Vec<String> = match new_prefix {
                Some(np) => circuits
                    .iter()
                    .map(|n| {
                        if n == old_prefix || n.starts_with(&pre) {
                            format!("{np}{}", &n[old_prefix.len()..])
                        } else {
                            n.clone()
                        }
                    })
                    .collect(),
                None => circuits
                    .into_iter()
                    .filter(|n| !n.starts_with(&pre) && n != old_prefix)
                    .collect(),
            };
            robj["circuits"] = json!(next);
            write_json(root, &root_path, &robj)?;
        }
    }
    Ok(())
}

/// `sanitizeNameInput`（扩展壳 naming.ts）的桌面镜像：空段/`.`/`..` 摘走，`*?"<>|:` 换 `_`。
/// ⚠ 名义上的 `single:true` 在正本里⛔ 真拦多段（"a/b" 照留）——镜像跟代码不跟注释（G7 那句注释与实装有出入在册）。
pub(crate) fn sanitize_single_name(raw: &str) -> String {
    raw.replace('\\', "/")
        .trim()
        .split('/')
        .filter(|p| !p.is_empty() && *p != "." && *p != "..")
        .map(|p| p.replace(['*', '?', '"', '<', '>', '|', ':'], "_"))
        .collect::<Vec<_>>()
        .join("/")
}

/// 扩展壳 `createFolder`（examples.ts）的桌面镜像：与上面那颗的分工＝**段级 trim**（台账移交⑦）——
/// 正本 `.map((p) => p.trim())` 在过滤**之前**，所以 `a / b` 落成 `a/b`、纯空白段当空段摘走；
/// 只整串 trim 的 `sanitize_single_name` 会把 ` b` 建成前导空格目录（Windows 上 create_dir_all
/// 直接 os error 3）＝同一句 fs.createFolder 两壳两种下落。⛔ 回并——createFile/rename 的正本
/// `sanitizeNameInput` 就没有段级 trim，各镜像各的正本。
pub(crate) fn sanitize_folder_name(raw: &str) -> String {
    raw.replace('\\', "/")
        .split('/')
        .map(|p| p.trim())
        .filter(|p| !p.is_empty() && *p != "." && *p != "..")
        .map(|p| p.replace(['*', '?', '"', '<', '>', '|', ':'], "_"))
        .collect::<Vec<_>>()
        .join("/")
}

/// roles 段判据的 **Rust 镜像**（台账移交⑨）：契约正本＝`shared/rolesLayer.ts`（格式与随迁的唯一主人），
/// 两壳由同一份 `shared/rolesLayerFixtures.json` 成对判（下面 tests 里的 `roles_layer_mirror_eats_shared_fixtures`）。
/// ⛔ 在这里发明第二套语义——判据漂移＝那颗夹具尺先红。
fn roles_map_of(meta: &Value) -> Option<serde_json::Map<String, Value>> {
    meta.get("roles").and_then(|r| r.as_object()).cloned()
}

/// 同层跟键（正本 `rolesRekey`）：键缺席＝false 一颗不动；目的键已在＝覆盖。
fn roles_rekey(meta: &mut Value, base_from: &str, base_to: &str) -> bool {
    let Some(mut roles) = roles_map_of(meta) else {
        return false;
    };
    let Some(val) = roles.remove(base_from) else {
        return false;
    };
    roles.insert(base_to.to_string(), val);
    meta["roles"] = Value::Object(roles);
    true
}

/// 摘键（正本 `rolesRemove`）：摘后段空＝整段摘除（纪律②）；段/键缺席＝false（⛔ 凭空添段）。
fn roles_remove(meta: &mut Value, base: &str) -> bool {
    let Some(mut roles) = roles_map_of(meta) else {
        return false;
    };
    if roles.remove(base).is_none() {
        return false;
    }
    if roles.is_empty() {
        meta.as_object_mut().map(|o| o.remove("roles"));
    } else {
        meta["roles"] = Value::Object(roles);
    }
    true
}

/// 添键（正本 `rolesPut`，跨层搬的目的侧）：段缺席＝建段（纪律④的正当建段）；目的键已在＝覆盖。
fn roles_put(meta: &mut Value, base: &str, value: Value) {
    let mut roles = roles_map_of(meta).unwrap_or_default();
    roles.insert(base.to_string(), value);
    meta["roles"] = Value::Object(roles);
}

/// 跨层搬的调度（正本 `rolesMoveAcross`）：先查后动——源侧键缺席＝false 且两颗都一颗不动。
fn roles_move_across(
    from_meta: &mut Value,
    to_meta: &mut Value,
    base_from: &str,
    base_to: &str,
) -> bool {
    let Some(val) = roles_map_of(from_meta).and_then(|mut r| r.remove(base_from)) else {
        return false;
    };
    roles_remove(from_meta, base_from);
    roles_put(to_meta, base_to, val);
    true
}

/// roles 段跟键（§2.3 第二梯队 fs.rename/fs.move 的桌面自家半步）：文档改名后它的角色条目换到
/// 新名下——同层＝原地换键；跨层＝条目搬进新层表。判据本体＝上面四颗镜像（`shared/rolesLayer.ts` 正本），
/// 这颗只剩读表/写表/建表的 IO 壳。⛔ 塞进 migrate_file_ref/migrate_prefix（那两颗是扩展壳镜像，roles 是它们没有的段）。
pub(crate) fn roles_follow_rename(root: &Path, from: &str, to: &str) -> Result<bool, String> {
    let _table = table_write_guard(); // H1a：roles 跟键的读表/写表/建表 IO 壳整段排队
    let from_dir = dir_rel_of(from);
    let base_from = rel_from(&from_dir, from);
    let to_dir = dir_rel_of(to);
    let base_to = rel_from(&to_dir, to);
    let Some((tp, mut obj, _)) = load_meta_table(root, &from_dir)? else {
        return Ok(false);
    };
    if from_dir == to_dir {
        if !roles_rekey(&mut obj, &base_from, &base_to) {
            return Ok(false);
        }
        write_json(root, &tp, &obj)?;
        return Ok(true);
    }
    // 跨层：旧表摘键（段空整段摘除），新层表添键（表缺席＝新建只含 roles 的表＝纪律④）
    let (tp2, mut obj2) = match load_meta_table(root, &to_dir)? {
        Some((p, o, _)) => (p, o),
        None => (root.join(meta_path(&to_dir)), json!({})),
    };
    if !roles_move_across(&mut obj, &mut obj2, &base_from, &base_to) {
        return Ok(false);
    }
    write_json(root, &tp, &obj)?;
    write_json(root, &tp2, &obj2)?;
    Ok(true)
}

/// roles 段摘键（§2.3 第二梯队 fs.delete 的桌面自家半步）：文档没了它的角色条目就是孤儿
/// （与 `roles_follow_rename` 同一条「绑定不孤儿」纪律的删除面；判据＝`roles_remove` 镜像）。
pub(crate) fn roles_forget(root: &Path, doc_rel: &str) -> Result<bool, String> {
    let _table = table_write_guard(); // H1a：roles 摘键那枪与别枪表写排队
    let dir = dir_rel_of(doc_rel);
    let base = rel_from(&dir, doc_rel);
    let Some((tp, mut obj, _)) = load_meta_table(root, &dir)? else {
        return Ok(false);
    };
    if !roles_remove(&mut obj, &base) {
        return Ok(false);
    }
    write_json(root, &tp, &obj)?;
    Ok(true)
}

/// renamePath 桌面实装（R368；R386 放宽）：工程内改档/改夹名。双端 confinement；from 缺＝NOT_FOUND；
/// to 已在＝拒（⛔ 静默顶替）；**落点扩展名任意**（VS Code F2 语义——撤了 R368 的"写面射程＋.djs"
/// 白名单，理由同 `write_text_at` 头上那段：域界保护归 `readSource`/`listSources` 的域过滤）。
/// `.djs` 的层表随档走（「绑定不孤儿」那段注释，含 roles 段随迁）；`.djs` 集合变了推 siblings，
/// 动了表推 bindingsChanged。
fn rename_path_at(root: &Path, push: &dyn Fn(&str), args: Value) -> Result<Value, String> {
    let from = api_rel(arg_str(&args, "from", "renamePath")?)?;
    let to = api_rel(arg_str(&args, "to", "renamePath")?)?;
    refuse_project_root_target(&from, "renamePath", "改名")?;
    refuse_project_root_target(&to, "renamePath", "改成")?;
    if from == to {
        return Err(errf(
            "BAD_REQUEST",
            format!("renamePath 没改：from 与 to 是同一颗（{from}）"),
        ));
    }
    let src = root.join(&from);
    if !src.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("renamePath 没改：{from} 不在盘上"),
        ));
    }
    let is_dir = src.is_dir();
    if is_dir && dir_into_self(&from, &to) {
        return Err(errf(
            "BAD_REQUEST",
            format!("renamePath 没改：{to} 在 {from} 自己里面——目录⛔ 移进自己的子树（换个落点）"),
        ));
    }
    refuse_excluded_dirs(&from, "renamePath", "改", is_dir)?;
    refuse_excluded_dirs(&to, "renamePath", "改", is_dir)?;
    let dst = root.join(&to);
    refuse_link_escape(root, &dst, "renamePath", "改", true)?; // 落点父链有链接＝这颗档被搬到工程外（搬走＝源头也没了，比写更贵）
    if dst.exists() {
        return Err(errf(
            "BAD_REQUEST",
            format!("renamePath 没改：{to} 已在盘上——不会静默顶替（要顶就先明着删/改那颗）"),
        ));
    }
    if let Some(parent) = dst.parent() {
        if !parent.exists() {
            return Err(errf("NOT_FOUND", format!(
                "renamePath 没改：落点的父目录不在（{}）——建夹是 createFolder 的活，⛔ 隐式建夹", parent.display())));
        }
    }
    let djs_touch = if is_dir {
        // 整夹改名：夹里的 .djs 全都换了根相对名（集合变了）——扫一遍才知道要不要推 siblings。
        // 扫失败（超深树等）按"要推"落：多推一次刷新是便宜的，漏推一次＝画布部件清单悄悄发陈。
        let mut inner: Vec<(String, u64)> = Vec::new();
        let mut inner_dirs = 0usize;
        walk_subtree(
            &from,
            &src,
            0,
            &mut inner,
            &mut inner_dirs,
            &mut Vec::new(),
            &mut Vec::new(),
        )
        .map(|_| inner.iter().any(|(r, _)| ext_of(r) == "djs"))
        .unwrap_or(true)
    } else {
        ext_of(&from) == "djs" || ext_of(&to) == "djs"
    };
    let migr = if !is_dir && ext_of(&from) == "djs" {
        migrate_doc_table_for_rename(root, &from, &to)?
    } else {
        DocTableMigr::default()
    };
    // R373 加固（QC 在册收敛窗口）：表已随迁而盘改失败＝表指向新名、盘上还是旧名（Windows 文件占用
    // 是常态）。尽力把表折回去再报错——回滚本身再失败也只回原始错误（表已尽力收敛，读端兜底仍在；
    // 重试整枪仍收敛：重读重折幂等）。R386：roles 条目同折（同一颗函数对称来去）。
    if let Err(e) = fs::rename(&src, &dst) {
        let mut why = format!("renamePath 没改：{from} → {to}（{e}）");
        if migr.moved + migr.relinked + migr.roles > 0 {
            // 回滚尽力而为：折不回去也要说出口（R373——⛔ let _ 吞下落，desktop_drops_no_write_outcome 同族纪律）
            if let Err(re) = migrate_doc_table_for_rename(root, &to, &from) {
                why.push_str(&format!("；另外绑定表没折回去（{re}）——重试整枪即可收敛"));
            }
        }
        return Err(errf("HANDLER_ERROR", why));
    }
    if djs_touch {
        push("siblings");
    }
    if migr.moved + migr.relinked > 0 {
        push("bindingsChanged");
    }
    Ok(
        json!({ "from": from, "to": to, "rebound": migr.moved, "relinked": migr.relinked, "rolesMoved": migr.roles }),
    )
}

/// deletePath 桌面实装（R368）：文件/目录皆可（目录＝递归）。删前快照——文件那一版网里在
/// （索引 newBytes=0，`restore` 按档名退得回来）；目录的树进**同一颗 seq**（一行 index 一颗档）。
/// 帽咬住了就**整颗拒删**（颗数/字节/树深——拆成逐档删，每一颗都留版；⛔ 删了没档、⛔ 假装留了档；
/// 空目录＝空槽＋index 一行 dir 标记——目录的存在本身也是状态，2026-11-07 格八族 A 同修扩展壳拍板形）。
/// `.djs` 受「绑定不孤儿」纪律（清表那段）。
fn delete_path_at(root: &Path, push: &dyn Fn(&str), args: Value) -> Result<Value, String> {
    let rel = api_rel(arg_str(&args, "path", "deletePath")?)?;
    // 跳目录闸放在在场判断**前面**（write_text_at 同序）：名字在跳目录集里＝连「在不在盘上」都⛔ 泄漏；
    // 末段也查（删的目标可能就是那颗目录本身）。
    refuse_project_root_target(&rel, "deletePath", "删")?;
    refuse_excluded_dirs(&rel, "deletePath", "删", true)?;
    let path = root.join(&rel);
    if !path.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("deletePath 没删：{rel} 不在盘上"),
        ));
    }
    let is_dir = path.is_dir();
    if !is_dir {
        let is_doc = ext_of(&rel) == "djs";
        // R373 加固（QC 在册收敛窗口）：清表先于删档——删档那一腿失败（快照写不成等）时把表按删前
        // 原样折回，文件与绑定一起保持原状（真回滚，⛔ 只剩"表清了档还在"的半途态）。
        // R433：原样收进一份 Vec（目录那一腿同一条纪律，两颗分支共用 `restore_meta_tables`＝一句主人）。
        let mut originals: Vec<(PathBuf, Value, serde_json::Map<String, Value>)> = Vec::new();
        if is_doc {
            if let Some(orig) = load_meta_table(root, &dir_rel_of(&rel))? {
                originals.push(orig);
            }
        }
        let (removed, killed, role_gone) = if is_doc {
            cleanup_doc_table_for_delete(root, &rel)?
        } else {
            (0, 0, 0)
        };
        // #208：腿不分 doc 都扫（.v 值面跨层引用同病）；targets 单颗文件形。
        let cross = match sweep_foreign_tables_for_delete(
            root,
            [(rel.as_str(), false)].as_slice(),
            &mut originals,
        ) {
            Ok(n) => n,
            Err(e) => {
                let mut why =
                    format!("deletePath 没删：跨层引用反扫那一腿炸了（{e}）——盘上原封不动");
                if let Some(note) = restore_meta_tables(root, &mut originals) {
                    why.push_str(&format!("；{note}"));
                }
                return Err(errf("HANDLER_ERROR", why));
            }
        };
        let seq = match crate::snapshots::delete_with_snapshot(root, &path) {
            Ok(seq) => seq,
            Err(e) => {
                let mut why = format!("deletePath 没删：留档写不成（{e}）——盘上原封不动");
                if let Some(note) = restore_meta_tables(root, &mut originals) {
                    why.push_str(&format!("；{note}"));
                }
                return Err(errf("HANDLER_ERROR", why));
            }
        };
        if is_doc || rel.ends_with(META_FILE) {
            // 本档是 .djs（部件集合变了）或删的就是那张层表本身——绑定视图都要刷。
            push("siblings");
            if removed + killed + cross > 0 || rel.ends_with(META_FILE) {
                push("bindingsChanged");
            }
        }
        return Ok(json!({
            "path": rel, "removed": { "files": 1, "dirs": 0 },
            "snapshot": seq, "rebound": removed, "relinked": killed + cross, "rolesRemoved": role_gone,
        }));
    }
    // 目录：先数（颗数/字节/有没有 .djs 与层表），帽住了整颗拒——⛔ 删到一半才发现进不了网。
    let mut files: Vec<(String, u64)> = Vec::new();
    let mut dirs = 0usize;
    walk_subtree(
        &rel,
        &path,
        0,
        &mut files,
        &mut dirs,
        &mut Vec::new(),
        &mut Vec::new(),
    )?;
    let total_bytes: u64 = files.iter().map(|(_, n)| *n).sum();
    if files.len() > DELETE_SNAPSHOT_FILES_CAP {
        return Err(errf("TOO_LARGE", format!(
            "deletePath 没删：目录里 {} 颗文件超过删前留档帽 {DELETE_SNAPSHOT_FILES_CAP}——拆成逐档删（每一颗都留版），⛔ 删了没档",
            files.len())));
    }
    if total_bytes > DELETE_SNAPSHOT_BYTES_CAP {
        return Err(errf("TOO_LARGE", format!(
            "deletePath 没删：目录合计 {total_bytes} 字节超过删前留档帽 {DELETE_SNAPSHOT_BYTES_CAP}——先手动清大件再删，⛔ 删了没档")));
    }
    let rels: Vec<PathBuf> = files.iter().map(|(r, _)| PathBuf::from(r)).collect();
    // R433（目录那一腿的「绑定不孤儿」补齐）：文件那一腿是"先清表→再删档→删不成把表折回"，而这一腿
    // 此前**只数不折**——删掉一夹部件后，夹外那些表的值还指着夹里那几颗 `.djs`（读侧留着死引用），
    // 而回包把 `rebound`/`relinked` 写成**字面 0** ＝把"我根本没算"报成"算过了，答案是零"。
    // 现在走同一条纪律：同一张表只留一份原样（一夹多颗 `.djs` 共用一张表），清一颗记一颗，删不成逐颗折回。
    let mut originals: Vec<(PathBuf, Value, serde_json::Map<String, Value>)> = Vec::new();
    let mut seen_tables: Vec<PathBuf> = Vec::new();
    let (mut rebound, mut relinked, mut roles_gone) = (0usize, 0usize, 0usize);
    for (r, _) in files.iter().filter(|(r, _)| ext_of(r) == "djs") {
        if let Some(orig) = load_meta_table(root, &dir_rel_of(r))? {
            if !seen_tables.iter().any(|p| p == &orig.0) {
                seen_tables.push(orig.0.clone());
                originals.push(orig);
            }
        }
        match cleanup_doc_table_for_delete(root, r) {
            Ok((b, k, g)) => {
                rebound += b;
                relinked += k;
                roles_gone += g;
            }
            Err(e) => {
                let mut why = format!("deletePath 没删：清表那一腿炸了（{e}）——盘上原封不动");
                if let Some(note) = restore_meta_tables(root, &mut originals) {
                    why.push_str(&format!("；{note}"));
                }
                return Err(errf("HANDLER_ERROR", why));
            }
        }
    }
    // #208：目录腿跨层反扫（子树形 targets——指向被删目录内任何一颗的值/宿主都写空）。
    let cross = match sweep_foreign_tables_for_delete(
        root,
        [(rel.as_str(), true)].as_slice(),
        &mut originals,
    ) {
        Ok(n) => n,
        Err(e) => {
            let mut why = format!("deletePath 没删：跨层引用反扫那一腿炸了（{e}）——盘上原封不动");
            if let Some(note) = restore_meta_tables(root, &mut originals) {
                why.push_str(&format!("；{note}"));
            }
            return Err(errf("HANDLER_ERROR", why));
        }
    };
    relinked += cross;
    // 留档写不成＝整单不动，出错文案收一颗（⛔ 各 wrap 一次 `errf`：码前缀由**出口那一次**统一加）。
    // 空目录也进网（格八族 A 同修：扩展壳拍板「目录的存在本身也是状态」——空槽＋dir 行；
    // 旧形 `!files.is_empty()` 闸把空树绕网直删＝这维静默丢，真机探针 rollback-real ④ 就是这么抓到的；
    // MCP 臂 fs.delete 本来就整树进网）。
    let seq = match crate::snapshots::delete_tree_with_snapshot(root, &path, &rels).map(|s| Some(s))
    {
        Ok(s) => s,
        Err(e) => {
            // 删不成＝档还在盘上，那刚清过的每颗表都⛔ 留在"清了但档还在"的半途态（与文件那一腿同一条纪律）。
            let mut why = format!("deletePath 没删：留档写不成（{e}）——盘上原封不动");
            if let Some(note) = restore_meta_tables(root, &mut originals) {
                why.push_str(&format!("；{note}"));
            }
            return Err(errf("HANDLER_ERROR", why));
        }
    };
    let touched_djs = files.iter().any(|(r, _)| ext_of(r) == "djs");
    let touched_table = files.iter().any(|(r, _)| r.ends_with(META_FILE));
    if touched_djs {
        push("siblings");
    }
    if touched_djs || touched_table || cross > 0 {
        push("bindingsChanged");
    }
    let out = json!({
        "path": rel, "removed": { "files": files.len(), "dirs": dirs },
        // R433：这三颗从此是**算出来的**（旧版写死 0/0＝"我没清表"被报成"清了，答案是零"；
        // 键集与文件那一腿对齐，`rolesRemoved` 一并交回——回包形状由 `shared/desktopReplyFaces.json` 那把尺咬）。
        "snapshot": seq, "rebound": rebound, "relinked": relinked, "rolesRemoved": roles_gone,
    });
    Ok(out)
}

/* ── R386（#202 三栏资源管理器·宿主数据源）：懒树＋全量文件系统语义三颗 ─────────────────────
 * 用户令＝仿 VS Code 装扩展后的效果：文件系统**完整复刻**（全文件含 .json 配置、目录⛔ 排除——
 * .git/node_modules 照列）。三颗全部 **deskLocal**（R368 形——名册形状、⛔ 进 shared/apiRequired.json
 * 的 why、分岔登记口径见 create_file_at 头上那段；本批新登记在 tauriMirror 的 DESK_LOCAL_RPC）。
 *
 * VS Code 行为参照（MIT，照行为⛔ 照代码）：懒加载一目录＝Explorer 树逐目录展开才取 children
 * （workbench explorer 的 ExplorerItem 懒模型，platform/files 的 `IFileService.resolve` 只交一层）；
 * 粘贴复制＝`FileService.copy` 的字节级拷贝＋`overwrite` 标志（platform/files/common/fileService.ts
 * 的 copy/doCopyFile——目标已在且没带 overwrite＝FileExistsError，不静默顶）。本仓本地那份
 * 参照 checkout 只剩残缺 pack（源码树缺席）⇒ 引用的是上游文档化语义，⛔ 逐行核对。
 */

/// 单目录 childrenOf 帽（R386）：一枪交回的条目数上限。产品裁量（与 SCAN_CAP 同族——够用且
/// ⛔ 把 node_modules 一层灌爆 webview）；帽只咬**回包**，盘上一个字节不多读少读，超帽＝
/// `truncated:true` 照样回前 5000（诚实那半句由前端念）。
const READ_ANY_BYTES_CAP: u64 = 2 * 1024 * 1024; // R388：任意文本读帽（2MB——源码/配置量级，二进制大件⛔）
const DIR_CHILDREN_CAP: usize = 5000;
/// copyPath 的字节帽（R386）：复制过网要整颗读进内存（盖前快照照网那一支），帽与删面同族
/// （DELETE_SNAPSHOT_BYTES_CAP＝64MB——"够用且⛔ 让网长成盘洞"的同一条裁量）。
const COPY_BYTES_CAP: u64 = 64 * 1024 * 1024;
/// R392 深自检（②N5）：copyPath 目录支**聚合**字节帽（64MB——与删面同族裁量；单颗帽管不住总和）。
const COPY_AGGREGATE_BYTES_CAP: u64 = 64 * 1024 * 1024;
/// copyPath 目录整拷的颗数帽（R419）：两段式先把整夹清单读进内存——夹比树深更能藏东西，
/// 棵数先封顶（帽与 SCAN_CAP/删面同族的"够用且防失控"裁量）。
pub(crate) const COPY_FILES_CAP: usize = 400;

/// 四颗**请用户自己写**的配置档（域界唯一主人）。两个消费者共用这颗：`read_any_text`
/// （R415 的读侧例外）与 `check_config_text_at`（红线那颗读数腿）。
/// ⚠ 两副域界都是运行期读出来的形状，⛔ 在这里摆成一副：
///  · `.vv` 族三名（api／api.grants／project）＝`==` 只认工程根那一份——`gates::effective`／
///    `gates::grants_effective`（与 #148 的声明档）都只 join `<工程根>/.vv/…`，子层同名那颗运行期不看；
///  · 层表 `.verilogviz.json`＝按**末段名**认（任意一层都有一张：`meta_path` 拼的就是
///    `<目录>/.verilogviz.json`，`bindings_chain`／`doc_role_of` 从文档所在目录逐层各读各的那张）。
fn config_doc_kind(rel: &str) -> Option<&'static str> {
    let norm = rel.replace('\\', "/");
    match norm.as_str() {
        ".vv/api.json" => return Some("api"),
        ".vv/api.grants.json" => return Some("grants"),
        ".vv/project.json" => return Some("project"),
        _ => {}
    }
    if norm.rsplit('/').next() == Some(META_FILE) {
        return Some("meta");
    }
    None
}

/// readAnyText 桌面实装（R388）：统一文件栏域外文本读——任意扩展名（confinement 照族），
/// 2MB 帽＋二进制拒（前 8KB 含 NUL＝不冒充文本）；审计 auto。只读臂（写仍走 writeTextFile，
/// R386 已放宽任意扩展名——读写成对，⛔ 第二套写面）。
fn read_any_text(root: &Path, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "readAnyText 的 path 不能是空串（根目录是目录不是文件）",
        ));
    }
    let rel = api_rel(raw)?;
    // R390 自检补闸（家族纪律）：统一文件栏**列示**不排除（用户明令），但编辑器**打开**账本档
    // （.vv/ 审计账/快照、.git 内部）＝完整性破口——读侧与写侧同闸（写侧 write_text_at 本就有）。
    // 树里照列（列示归用户裁决），点了吃一句诚实 why。
    // R415 那半颗例外：`.vv/api.json`／`.vv/api.grants.json` 是本项**明令用户去改**的那两颗
    // （2641 那句"要放开就改那份档"就是当场指路），而桌面此前连打开都做不到＝说明书让人去改一颗
    // 壳里看不见的档。R416 扩到第三名 `.vv/project.json`（声明档——扩展壳那侧用户可编，桌面照读、
    // 呈只读脸）。例外只放**读**：写侧那颗闸逐字不动（审计账/快照/grants 的完整性还靠它），
    // 所以编辑器把 `.vv` 族这几颗呈成只读＋一句 why（⛔ 给一张存不下来的可编辑脸＝R367 只读假象的反面）。
    // 层表 `.verilogviz.json` 例外**不需要**：它不在 `.vv/` 那棵被挡的树里（refuse_excluded_dirs
    // 只挡目录段）——任意层的层表照读照写＝真正"保存前校验"的那颗；但进了跳过目录的那颗
    // （如 `.git/.verilogviz.json`）照样拒——运行期从不走到那（bindings_chain 只沿真实目录链）。
    let kind = config_doc_kind(&rel);
    if kind.is_none() || kind == Some("meta") {
        refuse_excluded_dirs(&rel, "readAnyText", "读", false)?;
    }
    // RT-21：凭据档拒读（用户面同一闸——预览一打开，明文钥匙就进了 webview 与它的每一颗复制键）。
    if is_credential_path(&rel) {
        return Err(errf("CREDENTIAL_FILE", credential_refusal(&rel)));
    }
    let path = root.join(&rel);
    if !path.is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("readAnyText 没读：{rel} 不是文件（目录走 childrenOf）"),
        ));
    }
    let meta = fs::metadata(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("readAnyText 没读：{rel}（{e}）")))?;
    if meta.len() > READ_ANY_BYTES_CAP {
        return Err(errf(
            "TOO_LARGE",
            format!(
                "readAnyText 没读：{rel} 共 {} 字节超帽 {READ_ANY_BYTES_CAP}（大文件不走文本预览）",
                meta.len()
            ),
        ));
    }
    let bytes = fs::read(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("readAnyText 没读：{rel}（{e}）")))?;
    if bytes[..bytes.len().min(8192)].contains(&0) {
        return Err(errf(
            "BAD_REQUEST",
            format!("readAnyText 没读：{rel} 是二进制文件——文本编辑器不能冒充能看"),
        ));
    }
    let content = String::from_utf8_lossy(&bytes).into_owned();
    Ok(json!({ "name": rel, "content": content }))
}

/// childrenOf 桌面实装（R386）：**懒加载一目录**——VS Code ExplorerItem 懒模型同构（展开一层取一层，
/// 本 RPC ⛔ 递归＝symlink 环天然死不了递归；readdir 的 file_type 只判 is_dir/is_file，符号链接
/// 两头都不沾＝跳过不列，⛔ 读链接目标）。⛔ 目录排除＝**全量**（.git/node_modules 照列——用户明令，
/// 与 scan_rels 的跳目录集是两回事：那颗服务"电路域清单"，本颗服务"文件栏"）。`path=''`＝工程根。
/// 排序＝目录在前、组内名字大小写不敏（VS Code explorer 的 folders-first 同款）；回包
/// `{ path, dirs:[{name,rel}], files:[{name,rel,size}], truncated }`，rel＝根相对（'/'分隔）。
fn children_of_at(root: &Path, args: Value) -> Result<Value, String> {
    let raw = arg_str(&args, "path", "childrenOf")?;
    // 空串＝工程根是这颗的**正当实参**（⚠ 与 createFile 那族不同：那里空串＝没给，这里＝根）。
    let rel = if raw.is_empty() {
        String::new()
    } else {
        api_rel(raw)?
    };
    let dir = root.join(&rel);
    let meta = fs::metadata(&dir).map_err(|e| {
        errf(
            "NOT_FOUND",
            format!(
                "childrenOf 读不到 {}（{e}）",
                if rel.is_empty() { "工程根" } else { &rel }
            ),
        )
    })?;
    if !meta.is_dir() {
        return Err(errf("BAD_REQUEST", format!("childrenOf：{} 不是目录（文件栏只对目录展开一层；文件的内容走 readSource／编辑器那侧）", if rel.is_empty() { "工程根" } else { &rel })));
    }
    let rd = fs::read_dir(&dir)
        .map_err(|e| errf("HANDLER_ERROR", format!("childrenOf 读目录失败：{e}")))?;
    let mut dirs: Vec<(String, String)> = Vec::new();
    let mut files: Vec<(String, String, u64)> = Vec::new();
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().replace('\\', "/");
        // readdir 的 file_type ⛔ 跟 symlink/junction（walk_subtree 同一条纪律）：is_dir/is_file
        // 两头都不沾的条目（符号链接等）跳过——分类要读目标＝禁区。
        let ty = match e.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        let child_rel = if rel.is_empty() {
            name.clone()
        } else {
            format!("{rel}/{name}")
        };
        if ty.is_dir() {
            dirs.push((name, child_rel));
        } else if ty.is_file() {
            let size = e.metadata().map(|m| m.len()).unwrap_or(0);
            files.push((name, child_rel, size));
        }
    }
    // 目录在前；组内大小写不敏（VS Code explorer 同款——`FOO` 与 `foo` 挨着排）。
    dirs.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    files.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    let total = dirs.len() + files.len();
    let truncated = total > DIR_CHILDREN_CAP;
    if truncated {
        // 截断咬**回包**：目录优先保满（目录层是继续展开的骨架），文件吃剩下的名额。
        let keep_files = DIR_CHILDREN_CAP.saturating_sub(dirs.len());
        dirs.truncate(DIR_CHILDREN_CAP);
        files.truncate(keep_files);
    }
    Ok(json!({
        "path": rel,
        "dirs": dirs.into_iter().map(|(n, r)| json!({ "name": n, "rel": r })).collect::<Vec<Value>>(),
        "files": files.into_iter().map(|(n, r, s)| json!({ "name": n, "rel": r, "size": s })).collect::<Vec<Value>>(),
        // 2026-11-08（桌面镜像小件）：total 随包——截断时前端才说得出「共 m 项」（旧形只交 truncated＝
        // 前端只能写「只列出前 n 项」＝看不见全貌那颗数）。total＝截前的真颗数（⛔ 截后长度冒充）。
        "total": total,
        "truncated": truncated,
    }))
}

/// copyPath 桌面实装（R386）：工程内字节级拷贝（VS Code `FileService.copy` 语义）。
/// **无扩展名限制**（.json/.png 皆可——全量文件系统）；双端 confinement＋跳目录闸；from 缺＝
/// NOT_FOUND；from==to 拒；**目录＝整夹递归拷**（R419／W2·MAP#22 的裁决落点：「宿主 FS 批
/// copy 递归核」——两段式先收清单验帽后落盘，to 已在＝整单拒 ⛔ merge，目录支无 overwrite）；
/// to 已在＝overwrite:true 才盖，**盖前快照照网**（旧落点先进回退网再落新字节＝fs::copy 的
/// 字节语义＋网的第①支），缺省拒。副本不带身份：roles/bindings ⛔ 随拷（扩展壳 duplicateFile
/// 同款裁量——身份跟着"那一档"走，⛔ 跟着字节走）。
fn copy_path_at(root: &Path, push: &dyn Fn(&str), args: Value) -> Result<Value, String> {
    let from = api_rel(arg_str(&args, "from", "copyPath")?)?;
    let to = api_rel(arg_str(&args, "to", "copyPath")?)?;
    let overwrite = arg_bool(&args, "overwrite", "copyPath")?;
    // R452/#219・L2（R451 审查批）：Windows 文件系统大小写不敏感——`a.v` ≍ `A.V` 是同一颗，
    // 精确比放行 ⇒ 文件支 overwrite:true 自拷：旧字节先留一颗快照、同字节写回＝白烧快照槽＋
    // 回包谎称拷过（dir_into_self L7111 归一比同款先例；目录支同颗另有 dst.exists 拒单罩着）。
    if from.eq_ignore_ascii_case(&to) {
        return Err(errf("BAD_REQUEST", format!("copyPath 没拷：from 与 to 是同一颗（{from} ≍ {to}——Windows 大小写不敏感），自拷＝白烧一颗快照槽")));
    }
    // 跳目录闸放在在场判断**前面**（deletePath 同序）：名字在跳目录集里＝连「在不在盘上」都⛔ 泄漏。
    refuse_project_root_target(&to, "copyPath", "顶")?;
    refuse_excluded_dirs(&from, "copyPath", "拷", false)?;
    refuse_excluded_dirs(&to, "copyPath", "拷", false)?;
    let src = root.join(&from);
    let src_meta = fs::metadata(&src).map_err(|e| {
        errf(
            "NOT_FOUND",
            format!("copyPath 没拷：{from} 不在盘上（{e}）"),
        )
    })?;
    // R452/#219・M1a（R451 审查批）：src 半边同款链接逃逸闸——写臂与 dst 落点早有闸，from 只吃
    // 词法层 api_rel：工程内预置 junction 指工程外，from 点它 ⇒ metadata/read_dir/fs::read 全跟
    // 链接＝**工程外整树静默拷进工程**（读面逃逸——红队 A2 只打了写面）。canon 落工程内的链接
    // 照过（反例不拒）；alias_gate=false＝读面跳过 RT-11③ 真名判（点工程内链接名读目标＝合法脸）。
    refuse_link_escape(root, &src, "copyPath", "拷", false)?;
    let dst = root.join(&to);
    refuse_link_escape(root, &dst, "copyPath", "拷", true)?;
    if src_meta.is_dir() {
        // 目录支（R419）：整夹递归拷。to 已在（任何形）＝整单拒——⛔ merge、目录支无 overwrite
        // （VS Code 粘贴同名目录＝拒而不合并；文件支的 overwrite 只管单文件字节盖旧）。
        if dir_into_self(&from, &to) {
            return Err(errf(
                "BAD_REQUEST",
                format!(
                    "copyPath 没拷：{to} 在 {from} 自己里面——目录⛔ 拷进自己的子树（换个落点）"
                ),
            ));
        }
        // 两段式：先 walk 收清单＋读字节验帽（深度帽＝walk_subtree 的 SCAN_DEPTH、单颗
        // COPY_BYTES_CAP、颗数 COPY_FILES_CAP），全过才落盘——中途帽炸＝整单拒 ⛔ 半成品。
        // 落盘逐颗走 write_with_snapshot（新落点＝网②支；整夹新建没有"盖旧"那一支）。
        // 夹内任一 .djs＝集合变了推 siblings（整夹扫一遍才知道——renamePath 整夹改名同款判法）。
        if let Some(parent) = dst.parent() {
            if !parent.exists() {
                return Err(errf("NOT_FOUND", format!(
                    "copyPath 没拷：落点的父目录不在（{}）——建夹是 createFolder 的活，⛔ 隐式建夹", parent.display())));
            }
        }
        if dst.exists() {
            return Err(errf(
                "BAD_REQUEST",
                format!(
                "copyPath 没拷：{to} 已在盘上——目录整拷的落点⛔ merge（换个名字，或先删掉旧的）"),
            ));
        }
        let mut files: Vec<(String, u64)> = Vec::new();
        let mut dirs_seen: usize = 0;
        let mut dir_list: Vec<String> = Vec::new();
        let mut links: Vec<String> = Vec::new();
        walk_subtree(
            &from,
            &src,
            0,
            &mut files,
            &mut dirs_seen,
            &mut dir_list,
            &mut links,
        )?;
        if files.len() > COPY_FILES_CAP {
            return Err(errf("TOO_LARGE", format!(
                "copyPath 没拷：{from} 里有 {} 颗文件超过整拷颗数帽 {COPY_FILES_CAP}——先拆大夹（帽与删面同族的裁量）", files.len())));
        }
        let from_prefix = format!("{from}/");
        let mut total: u64 = 0;
        let mut plan: Vec<(String, Vec<u8>)> = Vec::new();
        for (rel, size) in &files {
            if *size > COPY_BYTES_CAP {
                return Err(errf("TOO_LARGE", format!(
                    "copyPath 没拷：{from} 里的 {rel} 有 {size} 字节超过拷贝帽 {COPY_BYTES_CAP}——先拆大件（帽与删面同族的产品裁量）")));
            }
            // R392 深自检（②N5）：聚合字节帽——逐颗 64MB 各自合格但总和无界（400×64MB=25.6GB 全量进
            // 内存），与删面 DELETE_SNAPSHOT_BYTES_CAP 同族的漏配对。超＝整颗拒（⛔ 读一半落一半）。
            if total + *size > COPY_AGGREGATE_BYTES_CAP {
                return Err(errf("TOO_LARGE", format!(
                    "copyPath 没拷：{from} 合计超聚合帽 {COPY_AGGREGATE_BYTES_CAP} 字节——拆批拷（单颗都在帽内，总和⛔）")));
            }
            let bytes = fs::read(root.join(rel))
                .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 读源失败：{rel}（{e}）")))?;
            total += bytes.len() as u64;
            plan.push((
                rel.strip_prefix(&from_prefix).unwrap_or(rel).to_string(),
                bytes,
            ));
        }
        fs::create_dir_all(&dst)
            .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 建落点目录失败：{e}")))?;
        // 空目录保真拷（差分台格八·空目录 copy 族定案：目录的存在本身是被拷对象——扩展壳 fs.copy
        // 连空目录一起拷；旧形只按 files 单建父链，空夹静默丢）。先序单＝父先于子。
        for d in &dir_list {
            let rest = d.strip_prefix(&from_prefix).unwrap_or(d);
            fs::create_dir_all(dst.join(rest))
                .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 建子目录失败：{e}")))?;
        }
        for (rest, bytes) in &plan {
            let target = dst.join(rest);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 建子目录失败：{e}")))?;
            }
            crate::snapshots::write_with_snapshot(root, &target, bytes)
                .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 落盘失败：{e}")))?;
        }
        if files.iter().any(|(rel, _)| ext_of(rel) == "djs") || ext_of(&to) == "djs" {
            push("siblings");
        }
        let mut resp = json!({
            "path": to, "from": from, "to": to, "bytes": total, "created": true,
            "files": files.len(), "snapshot": null,
        });
        // R452/#219・L1：树里的链接条目（⛔ 跟——环/外锚纪律）回包点名（非空才带＝不动形状基准）
        if !links.is_empty() {
            resp["links"] = json!(links);
        }
        return Ok(resp);
    }
    if src_meta.len() > COPY_BYTES_CAP {
        return Err(errf("TOO_LARGE", format!(
            "copyPath 没拷：{from} 有 {} 字节超过拷贝帽 {COPY_BYTES_CAP}——先拆大件（帽与删面同族的产品裁量）", src_meta.len())));
    }
    let dst = root.join(&to);
    let replaced = if dst.exists() {
        if dst.is_dir() {
            return Err(errf(
                "BAD_REQUEST",
                format!("copyPath 没拷：{to} 已被一颗目录占着——目录与文件同名互顶不相容"),
            ));
        }
        if !overwrite {
            return Err(errf("BAD_REQUEST", format!(
                "copyPath 没拷：{to} 已在盘上（{} 字节）而这次没带 overwrite:true——不会静默顶掉（VS Code 粘贴同款：不问 overwrite 就拒）",
                fs::metadata(&dst).ok().map(|m| m.len()).unwrap_or(0))));
        }
        fs::metadata(&dst).ok().map(|m| m.len())
    } else {
        None
    };
    if let Some(parent) = dst.parent() {
        if !parent.exists() {
            return Err(errf(
                "NOT_FOUND",
                format!(
                    "copyPath 没拷：落点的父目录不在（{}）——建夹是 createFolder 的活，⛔ 隐式建夹",
                    parent.display()
                ),
            ));
        }
    }
    // 两支都过网：落点新建＝网②支（没有上一版可留，snapshot:null）；盖旧＝网①支（旧字节先留档）。
    // 读源整颗进内存是帽管着的（COPY_BYTES_CAP）；字节级＝原字节原样落盘，⛔ 任何文本折算。
    let bytes =
        fs::read(&src).map_err(|e| errf("HANDLER_ERROR", format!("copyPath 读源失败：{e}")))?;
    let snapshot = crate::snapshots::write_with_snapshot(root, &dst, &bytes)
        .map_err(|e| errf("HANDLER_ERROR", format!("copyPath 落盘失败：{e}")))?;
    // 副本落进工程的 .djs 集合变了（新档/覆盖旧档的正文）——部件清单要刷（与写臂同一颗 push 出口）。
    if ext_of(&from) == "djs" || ext_of(&to) == "djs" {
        push("siblings");
    }
    // `path`＝落点（R387 并行契约的键——前端 CopyReceipt 按它读；from/to/created/… 是同一回包
    // 的加料，泛型读面挑自己要的键，多交的键不欠账）。
    Ok(json!({
        "path": to, "from": from, "to": to, "bytes": bytes.len(), "created": replaced.is_none(),
        "replacedBytes": replaced, "snapshot": snapshot,
    }))
}

/// setDocRole 桌面实装（R386）：部件绑定——把一颗 `.djs` 的角色写进**它所在目录**那张
/// `.verilogviz.json` 的 `roles` 段（存储判例与扩展壳偏差的 why 见 `doc_role_of` 头上那段；
/// load_meta_table 复用、⛔ 第二套表文件）。role ∈ 'part'|'circuit'；缺席＝'part' 缺省，
/// 写 'part' 也落显式一条（读侧同答，⛔ 两种"没说"）。写完推 siblings（角色喂每颗活画布
/// 的打分管，与部件集合同一条「写完必推」出口）。审计行照记（rpc_reply auto）。
fn set_doc_role_at(root: &Path, push: &dyn Fn(&str), args: Value) -> Result<Value, String> {
    let _table = table_write_guard(); // H1a：设角色的读表/建表/写表 RMWA 整段排队
    let doc = api_rel(arg_str(&args, "doc", "setDocRole")?)?;
    let role = arg_str(&args, "role", "setDocRole")?;
    if role != "part" && role != "circuit" {
        return Err(errf(
            "BAD_ARGS",
            format!("setDocRole 的 role 只认 \"part\"|\"circuit\"（收到 {role}）"),
        ));
    }
    if ext_of(&doc) != "djs" {
        return Err(errf("BAD_REQUEST", format!(
            "setDocRole 只认画布文档 .djs（收到 {doc}）——部件角色是画布域的身份，源码/文本档⛔ 参与打分")));
    }
    refuse_excluded_dirs(&doc, "setDocRole", "设", false)?;
    if !root.join(&doc).is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("setDocRole 没设：{doc} 不在盘上"),
        ));
    }
    let dir = dir_rel_of(&doc);
    let base = rel_from(&dir, &doc); // 表内键＝相对那张表所在目录的名字（绑定 host 同一颗折法）
    let (table_path, mut obj) = match load_meta_table(root, &dir)? {
        Some((p, o, _)) => (p, o),
        // 表不在＝建一张（「设角色」是显式动作；扩展壳 setPartRole 对缺席的表同样落一张默认表）。
        None => (root.join(meta_path(&dir)), json!({})),
    };
    let mut roles = obj
        .get("roles")
        .and_then(|r| r.as_object())
        .cloned()
        .unwrap_or_default();
    roles.insert(base, Value::String(role.to_string()));
    obj["roles"] = Value::Object(roles);
    write_json(root, &table_path, &obj)?;
    push("siblings");
    Ok(json!({ "doc": doc, "role": role, "table": meta_path(&dir) }))
}

/// `circuits.toggle`（2026-11-04 §2.3 第二梯队 1/13，写面第一颗）的桌面实装。
/// 正本＝扩展壳 `sandboxFiles.ts::togglePartRole`（**根表** `circuits` 排除名单翻面：名单有＝当前电路→翻回部件，
/// 没有→标为电路）；那一本与 `circuits.list`／扩展壳是同一份盘账。
/// 但桌面自家画布读的是**目录表 `roles` 正向 map**（`doc_role_of` 头上那段在册偏差）——所以一颗动作翻两本：
/// 只翻根表＝`circuits.list` 说 circuit 而桌面画布还当 part（同一壳里两把尺互撒谎）；
/// 只翻 roles＝扩展壳/circuits.list 看不见（契约那颗「名单」没动）。两本都翻＝各自真。
/// 与扩展壳的两处收紧（在册）：只认 `.djs`＋必须在盘上（与 `set_doc_role_at` 同闸——
/// 把一颗源码/不在盘的名字写进 circuits 名单＝造垃圾条目；扩展壳那两颗没拦＝它侧的松弛，⛔ 跟）。
/// R306 分流与四臂同形：本体 root＋push 两参（⛔ AppHandle）；生产壳那一跳由 `circuits_toggle` 补。
pub(crate) fn circuits_toggle_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let _table = table_write_guard(); // H1a：一颗动作翻两本（根表 circuits＋本层 roles）＝同一段临界区
    let rel = api_rel(arg_str(&args, "uri", "circuits.toggle")?)?;
    if ext_of(&rel) != "djs" {
        return Err(errf("BAD_REQUEST", format!(
            "circuits.toggle 只认画布文档 .djs（收到 {rel}）——部件角色是画布域的身份，源码/文本档⛔ 参与打分")));
    }
    refuse_excluded_dirs(&rel, "circuits.toggle", "翻", false)?;
    if !root.join(&rel).is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("circuits.toggle 没翻：{rel} 不在盘上"),
        ));
    }
    // ① 根表 circuits（契约那颗「名单」）：有→摘（翻回部件），无→添（标为电路）
    let (root_table, mut obj) = match load_meta_table(root, "")? {
        Some((p, o, _)) => (p, o),
        None => (root.join(meta_path("")), json!({})),
    };
    let mut circuits: Vec<Value> = obj
        .get("circuits")
        .and_then(|c| c.as_array())
        .cloned()
        .unwrap_or_default();
    let was_circuit = circuits.iter().any(|v| v.as_str() == Some(rel.as_str()));
    let is_circuit = !was_circuit;
    if was_circuit {
        circuits.retain(|v| v.as_str() != Some(rel.as_str()));
    } else {
        circuits.push(Value::String(rel.clone()));
    }
    obj["circuits"] = Value::Array(circuits);
    write_json(root, &root_table, &obj)?;
    // ② 桌面画布那本 roles（本层表；doc 在根时与①是同一颗档——load_meta_table 现读盘，①的写入已被看见）
    let dir = dir_rel_of(&rel);
    let base = rel_from(&dir, &rel);
    let (table_path, mut dobj) = match load_meta_table(root, &dir)? {
        Some((p, o, _)) => (p, o),
        None => (root.join(meta_path(&dir)), json!({})),
    };
    let mut roles = dobj
        .get("roles")
        .and_then(|r| r.as_object())
        .cloned()
        .unwrap_or_default();
    roles.insert(
        base,
        Value::String(if is_circuit { "circuit" } else { "part" }.to_string()),
    );
    dobj["roles"] = Value::Object(roles);
    write_json(root, &table_path, &dobj)?;
    push("siblings");
    push("bindingsChanged");
    Ok(json!({ "isCircuit": is_circuit }))
}

/// R318／#193 同形薄壳：生产侧（AppHandle）那跳——推送接 `push_desktop_op`，实体在 `_at`。
pub(crate) fn circuits_toggle(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    circuits_toggle_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
    )
}

/// `circuits.patchCell`（R489·设计稿 GRAPH_EXPR_MCP_DESIGN §5·属性级回写，契约第 80 颗）的桌面内核。
/// 正本＝`shared/circuitsPatch.ts::patchCellCore`；对拍＝circuitsPatchFixtures.json
/// （cargo `circuits_patch_fixture_parity` × vitest circuitsPatch.test.ts 各吃一遍）。
/// 语义：.djs 顶层 cells 的属性级回写——set 只改现有字段（type/constant/label/net 四键，⛔ 造新）；
/// delete 连带清 source/target 引用目标的连线行（removedWires 如实报）；连线行（isLink 真值）与
/// 嵌图内层行第一期 ⛔ 动（重连线属结构手术）。出口判别联合（⛔ throw）：Verdict（PARSE_ERROR
/// 读数形三键——graph 族同款）／Fail（四码信封）／Ok{receipt, next_text}——sha256 由臂层算
/// （`user_tools::sha256_hex_bytes`），expectedSha256 失准比在内核＝成对夹具可拍。
/// ⚠ 与 TS 的在册差（夹具无案）：①坏 JSON 的引擎文案（V8 vs serde_json）——该案两翼各自
/// 直测文案前缀，⛔ 进夹具；②`String(非串 id)`（TS '5' vs 本侧 ''）——removedWires 目标行的
/// 极边角，graph_flatten 同族差；③nextText 的 JSON 序（JS 保插入序，本侧 serde_json 键字母序
/// ＋arbitrary_precision 保数字原文）——语义等、字节可能异，成对判据只拍回执 ⛔ 拍 next_text。
pub(crate) enum CircuitsPatchFail {
    BadArgs(String),
    NotFound(String),
    BadRequest(String),
    TooLarge(String),
}

pub(crate) enum CircuitsPatchOut {
    Verdict(Value),
    Fail(CircuitsPatchFail),
    Ok { receipt: Value, next_text: String },
}

/// patch 后写盘文本帽——与 `write_text_at` 的 TEXT_WRITE_CAP（2048*1024）同值（⛔ 第二套数字）。
pub(crate) const CIRCUITS_PATCH_WRITE_CAP: usize = 2048 * 1024;

/// set 的词表（四键）——结构字段（bits/order/position/inputs/source/target…）第一期 ⛔ 动。
const PATCH_SET_KEYS: [&str; 4] = ["type", "constant", "label", "net"];

/// JS 真值判（`!!v` 的 JSON 面：false/null/0/""/缺省为假）——`isLink` 那族字段的判据唯一主人。
fn json_truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().map(|x| x != 0.0).unwrap_or(true),
        Some(Value::String(s)) => !s.is_empty(),
        _ => true,
    }
}

pub(crate) fn circuits_patch_core(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
    actual_sha256: &str,
) -> CircuitsPatchOut {
    use CircuitsPatchFail as F;
    use CircuitsPatchOut::{Fail, Ok as OutOk, Verdict};
    let bad_args = |m: String| Fail(F::BadArgs(m));

    // ── ① 实参形状（BAD_ARGS——调用方的锅；文案与 TS 逐字镜像，检查序也镜像） ──
    let id = match args.get("id") {
        Some(Value::String(s)) if !s.is_empty() => s.clone(),
        _ => return bad_args("circuits.patchCell 的 id 要非空 string（目标器件 id——graph.read 的 cells[].id 是真名表）".to_string()),
    };
    if let Some(v) = args.get("expectedSha256") {
        if !v.is_string() {
            return bad_args("circuits.patchCell 的 expectedSha256 要 string（改前档 sha256 hexdigest——改前先读拿指纹）".to_string());
        }
    }
    if let Some(v) = args.get("delete") {
        if !v.is_boolean() {
            return bad_args(
                "circuits.patchCell 的 delete 只收 boolean（删行给 true）——其他类型不收"
                    .to_string(),
            );
        }
    }
    let do_delete = args.get("delete") == Some(&Value::Bool(true));
    let set_v = args.get("set");
    if set_v.is_some() && !set_v.and_then(|v| v.as_object()).is_some() {
        return bad_args("circuits.patchCell 的 set 要对象（键＝type/constant/label/net 子集，值全 string）——散件/串/数组不收".to_string());
    }
    let set = set_v.and_then(|v| v.as_object());
    if do_delete && set.is_some() {
        return bad_args("circuits.patchCell 的 set 与 delete 互斥——属性改写给 set，删行给 delete:true（一次一颗语义）".to_string());
    }
    if let Some(s) = set {
        if let Some(k) = s.keys().find(|k| !PATCH_SET_KEYS.contains(&k.as_str())) {
            return bad_args(format!("circuits.patchCell 的 set 词表外键「{k}」——只认 type/constant/label/net 四键（结构字段 bits/order/position/inputs/source/target 暂不支持改动）"));
        }
        if s.is_empty() {
            return bad_args("circuits.patchCell 的 set 至少给一键（type/constant/label/net）——空 set＝无操作不收".to_string());
        }
        if let Some((k, _)) = s.iter().find(|(_, v)| !v.is_string()) {
            return bad_args(format!("circuits.patchCell 的 set.{k} 要 string（type/constant/net 非空；label 允许空串＝清空）"));
        }
        if s.get("type") == Some(&Value::String(String::new())) {
            return bad_args("set.type 要非空——改成空类型＝毁行".to_string());
        }
        if s.get("type") == Some(&Value::String("Wire".to_string())) {
            return bad_args(
                "set.type 禁 Wire——连线是 isLink:true 的结构行，把器件改成连线＝结构手术，暂不支持"
                    .to_string(),
            );
        }
        // R541·C12（18 号档）：set.type 借 circuits_edit 的 EDIT_CELL_TYPES 同一份词表——
        // 旧形只拒 ''/"Wire"，`set.type:"Bff"` 落盘；graph.read 里它还在、画布 loadCells
        // 对未知类型静默跳行 ⇒ 器件消失而 agent 视角一切正常（graph 与画布两脸分裂）。
        // 与 TS 侧 shared/circuitsPatch.ts 同步改（两壳同一颗主人）。
        if let Some(Value::String(t)) = s.get("type") {
            if !EDIT_CELL_TYPES.contains(&t.as_str()) {
                return bad_args(format!("set.type 词表外类型「{t}」——只认 Input/Output/Constant/Clock 四类（改门类型走 circuits.edit，patchCell 暂不支持）"));
            }
        }
        if s.get("constant") == Some(&Value::String(String::new())) {
            return bad_args(
                "set.constant 要非空——Constant 清成空串无意义；整行不要走 delete".to_string(),
            );
        }
        if s.get("net") == Some(&Value::String(String::new())) {
            return bad_args(
                "set.net 要非空——针名清空无意义（label 才允许空串＝清空）".to_string(),
            );
        }
    }
    if !do_delete && set.is_none() {
        return bad_args("circuits.patchCell 要么给 set（属性改写）要么给 delete:true（删行）——什么都不给＝无操作不收".to_string());
    }
    if let Some(Value::String(exp)) = args.get("expectedSha256") {
        if exp != actual_sha256 {
            return bad_args(format!("expectedSha256 失准——档在拿指纹后已被改（期望 {exp}，实测 {actual_sha256}）；重读拿新指纹再 patch"));
        }
    }

    // ── ② 解析（verdict 支——graph 族 ok:true 读数形三键） ──
    let parsed: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(e) => {
            return Verdict(json!({
                "path": path, "verdict": "PARSE_ERROR",
                "hint": format!("JSON 解析失败：{}", e.to_string().chars().take(160).collect::<String>()),
            }))
        }
    };
    let cells: &Vec<Value> = match parsed.get("cells").and_then(|v| v.as_array()) {
        Some(a) => a,
        None => {
            return Verdict(json!({
                "path": path, "verdict": "PARSE_ERROR",
                "hint": "顶层没有 cells 数组（.djs 是 {cells:[...]} 的 JSON 档）",
            }))
        }
    };

    // ── ③ 目标查找（顶层匹配，嵌图不递归） ──
    let matches: Vec<usize> = cells
        .iter()
        .enumerate()
        .filter(|(_, c)| c.get("id") == Some(&Value::String(id.clone())))
        .map(|(i, _)| i)
        .collect();
    if matches.is_empty() {
        return Fail(F::NotFound(format!("顶层 cells 里查无 id「{id}」——graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行暂不支持直接修改")));
    }
    if matches.len() > 1 {
        return Fail(F::BadRequest(format!(
            "cells 里 id「{id}」出现 {} 次——病档（有歧义，拒写）；先 graph.read 核对，修档走画布",
            matches.len()
        )));
    }
    let target_idx = matches[0];
    if json_truthy(cells[target_idx].get("isLink")) {
        return Fail(F::BadRequest(format!("id「{id}」是连线行（isLink）——连线是结构元素，属性 patch 与删行都暂不支持；改连线走画布重连")));
    }

    // ── ④ 手术（receipt 的语义部分在这里定型；snapshot/bindingsAudit 归臂层） ──
    let basis = json!({ "path": path, "bytes": bytes, "parser": "raw-json+patch/1", "sha256": actual_sha256 });
    let cells_before = cells.len();

    if do_delete {
        let mut removed_wires: Vec<Value> = Vec::new();
        let mut new_cells: Vec<Value> = Vec::with_capacity(cells.len());
        for (i, c) in cells.iter().enumerate() {
            if i == target_idx {
                continue;
            }
            if json_truthy(c.get("isLink")) {
                let sid = c.get("source").and_then(|s| s.get("id"));
                let tid = c.get("target").and_then(|t| t.get("id"));
                if sid == Some(&Value::String(id.clone()))
                    || tid == Some(&Value::String(id.clone()))
                {
                    removed_wires.push(json!(c.get("id").and_then(|v| v.as_str()).unwrap_or("")));
                    continue;
                }
            }
            new_cells.push(c.clone());
        }
        let mut doc = parsed.as_object().cloned().unwrap_or_default();
        doc.insert("cells".to_string(), Value::Array(new_cells.clone()));
        let next_text = serde_json::to_string(&Value::Object(doc)).unwrap_or_default();
        if next_text.as_bytes().len() > CIRCUITS_PATCH_WRITE_CAP {
            return Fail(F::TooLarge(format!(
                "circuits.patchCell 没写：patch 后文本 {} 字节超帽 {}——不会截断冒充写盘；先精简图",
                next_text.as_bytes().len(),
                CIRCUITS_PATCH_WRITE_CAP
            )));
        }
        return OutOk {
            receipt: json!({
                "ok": true, "path": path, "id": id, "action": "delete",
                "removedWires": removed_wires,
                "counts": { "cellsBefore": cells_before, "cellsAfter": new_cells.len(), "wiresRemoved": removed_wires.len() },
                "basis": basis, "unchanged": false,
            }),
            next_text,
        };
    }

    // patch 支：只改现有字段（⛔ 造新字段）——中途拒时 parsed 只污染内核局部变量，无副作用外泄。
    let set = set.unwrap();
    let mut changed = serde_json::Map::new();
    let mut new_cells: Vec<Value> = cells.clone();
    {
        let tobj = new_cells[target_idx]
            .as_object_mut()
            .expect("目标行必是对象（③ 的过滤保证）");
        for (k, to) in set.iter() {
            if !tobj.contains_key(k) {
                return Fail(F::BadRequest(format!("这颗 cell（type={}）没有 {k} 字段——set.{k} 只改现有字段，暂不支持造新字段（改行结构走画布）",
                    tobj.get("type").and_then(|v| v.as_str()).unwrap_or(""))));
            }
            let from = match tobj.get(k) {
                Some(Value::String(s)) => s.clone(),
                _ => {
                    return Fail(F::BadRequest(format!(
                        "这颗 cell 的 {k} 现值不是 string（病档）——先 graph.read 核对，修档走画布"
                    )))
                }
            };
            let to_s = to.as_str().unwrap_or("");
            if from != to_s {
                changed.insert(k.clone(), json!({ "from": from, "to": to_s }));
                tobj.insert(k.clone(), Value::String(to_s.to_string()));
            }
        }
    }
    if changed.is_empty() {
        return OutOk {
            receipt: json!({
                "ok": true, "path": path, "id": id, "action": "patch",
                "counts": { "cellsBefore": cells_before, "cellsAfter": cells_before, "wiresRemoved": 0 },
                "basis": basis, "unchanged": true,
            }),
            next_text: text.to_string(), // 语义没变——原文本原样回，臂层跳写盘（snapshot:null）
        };
    }
    // target 手术已生效进 new_cells——整档重排＝保留其他顶层键。
    let mut doc = parsed.as_object().cloned().unwrap_or_default();
    doc.insert("cells".to_string(), Value::Array(new_cells));
    let next_text = serde_json::to_string(&Value::Object(doc)).unwrap_or_default();
    if next_text.as_bytes().len() > CIRCUITS_PATCH_WRITE_CAP {
        return Fail(F::TooLarge(format!(
            "circuits.patchCell 没写：patch 后文本 {} 字节超帽 {}——不会截断冒充写盘；先精简图",
            next_text.as_bytes().len(),
            CIRCUITS_PATCH_WRITE_CAP
        )));
    }
    OutOk {
        receipt: json!({
            "ok": true, "path": path, "id": id, "action": "patch",
            "changed": Value::Object(changed),
            "counts": { "cellsBefore": cells_before, "cellsAfter": cells_before, "wiresRemoved": 0 },
            "basis": basis, "unchanged": false,
        }),
        next_text,
    }
}

/// R489 臂层：读盘→算 sha→内核→ok 支复用 `write_text_at` 落笔（快照网＋链接逃逸/UTF-8 往返
/// 闸与 fs.writeTextFile 同一颗主人）→ unchanged 跳写盘（snapshot:null）；verdict 支原样透传、
/// Fail 四码折 errf 信封。bindings.audit 联动摘要（bindingsAudit.unrecorded/truncated）在 mcp 面
/// 补（`bindings_audit_json` 的家——协议层 ⛔ 反向依赖 mcpserver）；bindingsChanged 推送＝
/// 器件/celltype 变了绑定可能 stale，⛔ 静默留脏表（设计稿 §5）。
pub(crate) fn circuits_patch_cell_at(
    root: &Path,
    push: &dyn Fn(&str),
    args: Value,
) -> Result<Value, String> {
    let rel = api_rel(arg_str(&args, "path", "circuits.patchCell")?)?;
    if ext_of(&rel) != "djs" {
        return Err(errf("BAD_REQUEST", format!(
            "circuits.patchCell 只收 .djs（沙盒电路档——收到 {rel}）；.v 的源码改写走 fs.writeTextFile，本工具是属性级回写")));
    }
    refuse_excluded_dirs(&rel, "circuits.patchCell", "改", false)?;
    let path = root.join(&rel);
    if !path.is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("circuits.patchCell 没改：{rel} 不在盘上"),
        ));
    }
    let raw = fs::read(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("circuits.patchCell 读档失败：{e}")))?;
    let text = String::from_utf8(raw.clone()).map_err(|_| errf("BAD_REQUEST",
        format!("circuits.patchCell 没改：{rel} 不是合法 UTF-8（GBK/UTF-16 旧编码）——先转存 UTF-8 再动（直接改＝原字节静默换形态毁档）")))?;
    let sha = crate::user_tools::sha256_hex_bytes(&raw);
    let (mut receipt, next_text) = match circuits_patch_core(&rel, raw.len(), &text, &args, &sha) {
        CircuitsPatchOut::Verdict(v) => return Ok(v),
        CircuitsPatchOut::Fail(f) => {
            let (code, msg) = match f {
                CircuitsPatchFail::BadArgs(m) => ("BAD_ARGS", m),
                CircuitsPatchFail::NotFound(m) => ("NOT_FOUND", m),
                CircuitsPatchFail::BadRequest(m) => ("BAD_REQUEST", m),
                CircuitsPatchFail::TooLarge(m) => ("TOO_LARGE", m),
            };
            return Err(errf(code, msg));
        }
        CircuitsPatchOut::Ok { receipt, next_text } => (receipt, next_text),
    };
    if receipt.get("unchanged").and_then(|v| v.as_bool()) == Some(true) {
        receipt["snapshot"] = json!(null); // 语义没变——跳写盘（防 stringify 重排动盘）
    } else {
        let w = write_text_at(root, &rel, &next_text, true, "circuits.patchCell")?;
        receipt["snapshot"] = w.get("snapshot").cloned().unwrap_or(json!(null));
        push("bindingsChanged");
    }
    Ok(receipt)
}

/// R489 同形薄壳：生产侧（AppHandle）那跳——推送接 `push_desktop_op`，实体在 `_at`。
pub(crate) fn circuits_patch_cell(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    let _write = state.doc_write.lock().unwrap();
    circuits_patch_cell_at(
        &project_root(state),
        &|op| push_desktop_op(app, state, op),
        args,
    )
}

// ── R507（33 号档 §2 A3 行·整图编辑）：circuits.editGraph / circuits.undoEdit ──────────

/// `circuits.editGraph`（R507·整图手术批，契约第 91 颗）的桌面内核。
/// 正本＝`shared/circuitsEdit.ts::editGraphCore`；对拍＝circuitsEditFixtures.json
/// （cargo `circuits_edit_fixture_parity` × vitest circuitsEdit.test.ts 各吃一遍）。
/// 语义：.djs 顶层 cells 的结构手术批——ops 逐颗顺次落刀（后面的 op 看得见前面的效果），
/// 任一颗拒＝整批拒（无半截手术外泄）；addCell 的 type 只认 Input/Output/Constant/Clock
/// （闭名单——门类走 .v 编译链再 copyToSandbox）；器件行按「最小行」合成（装载路径的
/// attrs/size 是渲染糖 ⛔ 手造）；连线行不带 id（装载发 fresh GUID），removeWire 按口对找线。
/// 出口判别联合（⛔ throw）：Verdict（PARSE_ERROR 读数形三键——graph 族同款）／Fail（四码
/// 信封）／Ok{receipt, next_text}——sha256 由臂层算（`user_tools::sha256_hex_bytes`）。
/// ⚠ 与 TS 的在册差（夹具无案）：①坏 JSON 的引擎文案（V8 vs serde_json）——两翼各自直测
/// 前缀；②`String(非串)`（TS 'And'/5 vs 本侧 ''——词表外 type/op 的消息格里）；③`Number()`
/// 的边角（本侧 `js_num` 最小镜像：''/hex 串/数组 NaN——TS Number('')=0 那族病档边角）；
/// ④next_text 的 JSON 序（JS 保插入序，本侧键字母序）——语义等、字节可能异，成对判据
/// 只拍回执 ⛔ 拍 next_text。
pub(crate) enum CircuitsEditFail {
    BadArgs(String),
    NotFound(String),
    BadRequest(String),
    TooLarge(String),
}

pub(crate) enum CircuitsEditOut {
    Verdict(Value),
    Fail(CircuitsEditFail),
    Ok { receipt: Value, next_text: String },
}

/// edit 后写盘文本帽——与 `write_text_at` 的 TEXT_WRITE_CAP（2048*1024）同值（⛔ 第二套数字）。
pub(crate) const CIRCUITS_EDIT_WRITE_CAP: usize = 2048 * 1024;
/// 一批 ops 的帽（更大批拆枪——回执逐颗对得上才好撤）。
pub(crate) const EDIT_OPS_CAP: usize = 64;
/// addCell 的 type 闭名单（digitaljs io.mjs 现代名；Button/Lamp 那族旧别名 ⛔ 新造）。
pub(crate) const EDIT_CELL_TYPES: [&str; 4] = ["Input", "Output", "Constant", "Clock"];

/// 连线行判据（TS `isWireRow` 镜像）：isLink===true 或 source/target 双对象。
fn edit_is_wire_row(c: &Value) -> bool {
    c.as_object().is_some()
        && (c.get("isLink") == Some(&Value::Bool(true))
            || (c.get("source").and_then(|v| v.as_object()).is_some()
                && c.get("target").and_then(|v| v.as_object()).is_some()))
}

/// 行的 id 匹配（顶层名表——`graph.read 的 cells[].id`）。
fn edit_row_id_is(c: &Value, id: &str) -> bool {
    c.as_object().is_some() && c.get("id") == Some(&Value::String(id.to_string()))
}

/// 口名表（TS `staticPortsOf` 镜像）：staticPorts 一颗主人；Subcircuit 走嵌图 IO 名表；
/// None＝未建模类型（honest 弃权——口向校验跳过，画布装载自会跳坏线）。
fn edit_ports_of(c: &Value) -> Option<Vec<(String, &'static str, i64)>> {
    if gstr(c.get("type")) == "Subcircuit" {
        graph_subcircuit_ports(c)
    } else {
        graph_static_ports(c)
    }
}

pub(crate) fn circuits_edit_core(
    path: &str,
    bytes: usize,
    text: &str,
    args: &Value,
    actual_sha256: &str,
) -> CircuitsEditOut {
    use CircuitsEditFail as F;
    use CircuitsEditOut::{Fail, Ok as OutOk, Verdict};
    let bad_args = |m: String| Fail(F::BadArgs(m));

    // ── ① 实参形状（BAD_ARGS——调用方的锅；文案与 TS 逐字镜像，检查序也镜像） ──
    let ops: &Vec<Value> = match args.get("ops") {
        Some(Value::Array(a)) if !a.is_empty() => a,
        _ => return bad_args("circuits.editGraph 的 ops 要非空数组（整图手术批：addCell/removeCell/addWire/removeWire 逐颗排进去）——散件/串/空数组不收".to_string()),
    };
    if ops.len() > EDIT_OPS_CAP {
        return bad_args(format!("circuits.editGraph 的 ops 一批最多 {EDIT_OPS_CAP} 颗——更大批拆枪下（回执逐颗对得上才好撤）"));
    }
    if let Some(v) = args.get("expectedSha256") {
        if !v.is_string() {
            return bad_args("circuits.editGraph 的 expectedSha256 要 string（改前档 sha256 hexdigest——改前先读拿指纹）".to_string());
        }
    }

    // ── ② 解析（verdict 支——graph 族 ok:true 读数形三键） ──
    let parsed: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(e) => {
            return Verdict(json!({
                "path": path, "verdict": "PARSE_ERROR",
                "hint": format!("JSON 解析失败：{}", e.to_string().chars().take(160).collect::<String>()),
            }))
        }
    };
    let cells: &Vec<Value> = match parsed.get("cells").and_then(|v| v.as_array()) {
        Some(a) => a,
        None => {
            return Verdict(json!({
                "path": path, "verdict": "PARSE_ERROR",
                "hint": "顶层没有 cells 数组（.djs 是 {cells:[...]} 的 JSON 档）",
            }))
        }
    };
    // 乐观锁失准＝拿指纹后档被改——带实测 sha 拒（patchCell 同款）。
    if let Some(Value::String(exp)) = args.get("expectedSha256") {
        if exp != actual_sha256 {
            return bad_args(format!("expectedSha256 失准——档在拿指纹后已被改（期望 {exp}，实测 {actual_sha256}）；重读拿新指纹再 edit"));
        }
    }

    // ── ③ 手术批（顺次落刀；任一颗拒＝整批拒——中途拒时局部变量污染 ⛔ 外泄） ──
    let mut rows: Vec<Value> = cells.clone();
    let cells_before = rows.len();
    let mut op_receipts: Vec<Value> = Vec::new();
    let (mut cells_added, mut cells_removed, mut wires_added, mut wires_removed) =
        (0usize, 0usize, 0usize, 0usize);
    for (i, op) in ops.iter().enumerate() {
        let at = format!("ops[{i}]");
        if !op.is_object() {
            return bad_args(format!("circuits.editGraph 的 {at} 要 {{op:'addCell'|'removeCell'|'addWire'|'removeWire', …}}——散件/串不收"));
        }
        match gstr(op.get("op")).as_str() {
            "addCell" => {
                let id = match op.get("id") {
                    Some(Value::String(s)) if !s.is_empty() => s.clone(),
                    _ => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 id 要非空 string（新器件的 id——全新造，撞现有 id 拒）")),
                };
                let cell_type = gstr(op.get("type"));
                if !EDIT_CELL_TYPES.contains(&cell_type.as_str()) {
                    return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 type 词表外「{cell_type}」——只认 Input/Output/Constant/Clock 四类（IO 引脚/常量/时钟＝画布 IO 面板那族；组合逻辑门/时序件走 .v 编译链再 copyToSandbox）"));
                }
                let pos_obj = op.get("position").and_then(|v| v.as_object());
                let (px, py) = match pos_obj {
                    None => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 position 要 {{x,y}} 两颗有限数（画布坐标——手摆也要有落点）")),
                    Some(p) => {
                        // TS `Number(pos.x)`：缺席＝NaN（拒）、null=0（过）；json 数原样数。
                        let x = p.get("x").map(|v| js_num(v.clone())).unwrap_or(f64::NAN);
                        let y = p.get("y").map(|v| js_num(v.clone())).unwrap_or(f64::NAN);
                        if x.is_finite() && y.is_finite() { (x, y) }
                        else { return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 position 要 {{x,y}} 两颗有限数（画布坐标——手摆也要有落点）")); }
                    }
                };
                let bits_opt: Option<i64> = match op.get("bits") {
                    None => None,
                    Some(v @ Value::Number(_)) => {
                        let f = js_num(v.clone());
                        if !f.is_finite() || f.fract() != 0.0 || f < 1.0 {
                            return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 bits 要正整数（位宽）——散件/串/零负数不收"));
                        }
                        Some(f as i64)
                    }
                    Some(_) => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 bits 要正整数（位宽）——散件/串/零负数不收")),
                };
                let order_val: Option<Value> = match op.get("order") {
                    None => None,
                    Some(v) if v.is_number() => Some(v.clone()),
                    Some(_) => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 order 要数（IO 排序尺 order→y→x）——散件/串不收")),
                };
                let label_val: Option<String> = match op.get("label") {
                    None => None,
                    Some(Value::String(s)) => Some(s.clone()),
                    Some(_) => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 label 要 string（缺省＝net/constant）")),
                };
                let mut row = serde_json::Map::new();
                row.insert("id".into(), json!(id));
                row.insert("type".into(), json!(cell_type));
                row.insert("position".into(), json!({ "x": js_num_to_json(px), "y": js_num_to_json(py) }));
                match cell_type.as_str() {
                    "Input" | "Output" => {
                        let net = match op.get("net") {
                            Some(Value::String(s)) if !s.is_empty() => s.clone(),
                            _ => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 net 要非空 string（{cell_type} 的针名——graph.read 的 nets 名表）")),
                        };
                        row.insert("bits".into(), json!(bits_opt.unwrap_or(1)));
                        row.insert("net".into(), json!(net.clone()));
                        row.insert("label".into(), json!(label_val.unwrap_or(net)));
                        if let Some(o) = order_val { row.insert("order".into(), o); }
                    }
                    "Constant" => {
                        let constant = match op.get("constant") {
                            Some(Value::String(s)) if !s.is_empty() && s.chars().all(|ch| matches!(ch, '0' | '1' | 'x' | 'z' | 'X' | 'Z')) => s.clone(),
                            _ => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 constant 要非空 01xz 串（每位一字符、位数＝串长——3vl 字母表）")),
                        };
                        if op.get("net").is_some() {
                            return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 Constant 不收 net（常量的值就是 constant 串——针名归连线 netname）"));
                        }
                        if let Some(b) = bits_opt {
                            if b != constant.chars().count() as i64 {
                                return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 Constant 的 bits 由 constant 串长定（给了 {b} ≠ 串长 {}——别给，或对齐）", constant.chars().count()));
                            }
                        }
                        row.insert("constant".into(), json!(constant.clone()));
                        row.insert("label".into(), json!(label_val.unwrap_or(constant)));
                    }
                    _ => {   // Clock：bits 恒 1（io.mjs 硬编码）、net/label 可选（label 缺省 net??'clk'）
                        if let Some(b) = bits_opt {
                            if b != 1 {
                                return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 Clock 的 bits 恒 1（io.mjs 硬编码）——别给 bits"));
                            }
                        }
                        let net: Option<String> = match op.get("net") {
                            None => None,
                            Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
                            Some(_) => return bad_args(format!("circuits.editGraph 的 {at}.addCell 的 net 要非空 string（Clock 的针名）")),
                        };
                        if let Some(n) = &net { row.insert("net".into(), json!(n)); }
                        let label = label_val.or_else(|| net.clone()).unwrap_or_else(|| "clk".to_string());
                        row.insert("label".into(), json!(label));
                    }
                }
                if rows.iter().any(|c| edit_row_id_is(c, &id)) {
                    return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addCell 的 id「{id}」已在顶层 cells（新件 id 要全新——graph.read 的 cells[].id 是真名表）")));
                }
                let row_v = Value::Object(row);
                rows.push(row_v.clone());
                cells_added += 1;
                op_receipts.push(json!({
                    "op": "addCell", "id": id, "type": cell_type,
                    "position": { "x": js_num_to_json(px), "y": js_num_to_json(py) },
                    "bits": row_v.get("bits").cloned().unwrap_or(Value::Null),
                    "net": row_v.get("net").cloned().unwrap_or(Value::Null),
                    "label": row_v.get("label").cloned().unwrap_or(Value::Null),
                }));
            }
            "removeCell" => {
                let id = match op.get("id") {
                    Some(Value::String(s)) if !s.is_empty() => s.clone(),
                    _ => return bad_args(format!("circuits.editGraph 的 {at}.removeCell 的 id 要非空 string（目标器件 id）")),
                };
                let Some(idx) = rows.iter().position(|c| edit_row_id_is(c, &id)) else {
                    return Fail(F::NotFound(format!("circuits.editGraph 的 {at}.removeCell 顶层 cells 查无 id「{id}」——graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行暂不支持直接操作")));
                };
                if edit_is_wire_row(&rows[idx]) {
                    return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.removeCell 的 id「{id}」是连线行（isLink）——删连线走 removeWire")));
                }
                let mut removed_wires: Vec<Value> = Vec::new();
                let mut j = rows.len();
                while j > 0 {
                    j -= 1;
                    let c = &rows[j];
                    if !edit_is_wire_row(c) { continue; }
                    let s = c.get("source").and_then(|v| v.get("id"));
                    let t = c.get("target").and_then(|v| v.get("id"));
                    if s == Some(&Value::String(id.clone())) || t == Some(&Value::String(id.clone())) {
                        removed_wires.push(c.get("id").and_then(|v| v.as_str()).map(|s| json!(s)).unwrap_or(json!("")));
                        rows.remove(j);
                        wires_removed += 1;
                    }
                }
                let idx_again = rows.iter().position(|c| edit_row_id_is(c, &id)).expect("清线不动目标行");
                rows.remove(idx_again);
                cells_removed += 1;
                op_receipts.push(json!({ "op": "removeCell", "id": id, "removedWires": removed_wires }));
            }
            "addWire" => {
                let shape_bad = format!("circuits.editGraph 的 {at}.addWire 的 source/target 要 {{id,port}}（各两颗非空 string——源是 out 口、靶是 in 口）");
                let (sid, sport, tid, tport) = match edit_wire_ends(op, &shape_bad) { Ok(v) => v, Err(e) => return Fail(e) };
                let src_found = rows.iter().find(|c| edit_row_id_is(c, &sid));
                let src_cell = match src_found {
                    Some(c) if !edit_is_wire_row(c) => c,
                    Some(c) => return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 的 source 指到连线行「{sid}」——连线不能当器件接（isLink）"))),
                    None => return Fail(F::NotFound(format!("circuits.editGraph 的 {at}.addWire 的 source 查无 id「{sid}」——graph.read 的 cells[].id 是真名表"))),
                };
                let tgt_found = rows.iter().find(|c| edit_row_id_is(c, &tid));
                let tgt_cell = match tgt_found {
                    Some(c) if !edit_is_wire_row(c) => c,
                    Some(c) => return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 的 target 指到连线行「{tid}」——连线不能当器件接（isLink）"))),
                    None => return Fail(F::NotFound(format!("circuits.editGraph 的 {at}.addWire 的 target 查无 id「{tid}」——graph.read 的 cells[].id 是真名表"))),
                };
                if sid == tid && sport == tport {
                    return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 的 source 与 target 同口（同器件同口自连环不收）")));
                }
                let src_ports = edit_ports_of(src_cell);
                let tgt_ports = edit_ports_of(tgt_cell);
                if let Some(ps) = &src_ports {
                    if !ps.iter().any(|(n, d, _)| n.as_str() == sport && *d == "out") {
                        return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 的 source 口「{sport}」不是 {sid}（{}）的 out 口——口名/方向先 graph.read 核（staticPorts/subcircuitPorts 名表）", gstr(src_cell.get("type")))));
                    }
                }
                if let Some(ps) = &tgt_ports {
                    if !ps.iter().any(|(n, d, _)| n.as_str() == tport && *d == "in") {
                        return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 的 target 口「{tport}」不是 {tid}（{}）的 in 口——口名/方向先 graph.read 核（staticPorts/subcircuitPorts 名表）", gstr(tgt_cell.get("type")))));
                    }
                }
                let dup = rows.iter().any(|c| edit_is_wire_row(c)
                    && c.get("source").and_then(|s| s.get("id")) == Some(&Value::String(sid.clone()))
                    && c.get("source").and_then(|s| s.get("port")) == Some(&Value::String(sport.clone()))
                    && c.get("target").and_then(|t| t.get("id")) == Some(&Value::String(tid.clone()))
                    && c.get("target").and_then(|t| t.get("port")) == Some(&Value::String(tport.clone())));
                if dup {
                    return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.addWire 这条线已在（{sid}.{sport}→{tid}.{tport}）——同源同靶同口重复连线不收；改道先 removeWire")));
                }
                let netname: Option<String> = match op.get("netname") {
                    None => None,
                    Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
                    Some(_) => return bad_args(format!("circuits.editGraph 的 {at}.addWire 的 netname 要非空 string（线名——不给＝画布装载时自动 N 序号）")),
                };
                let src_port_bits = src_ports.as_ref()
                    .and_then(|ps| ps.iter().find(|(n, d, _)| n.as_str() == sport && *d == "out").map(|(_, _, b)| *b));
                let mut row = serde_json::Map::new();
                row.insert("type".into(), json!("Wire"));
                row.insert("isLink".into(), json!(true));
                row.insert("source".into(), json!({ "id": sid, "port": sport }));
                row.insert("target".into(), json!({ "id": tid, "port": tport }));
                if let Some(n) = &netname { row.insert("netname".into(), json!(n)); }
                if let Some(b) = src_port_bits { row.insert("bits".into(), json!(b)); }
                rows.push(Value::Object(row));
                wires_added += 1;
                op_receipts.push(json!({
                    "op": "addWire",
                    "source": { "id": sid, "port": sport },
                    "target": { "id": tid, "port": tport },
                    "netname": netname,
                    "bits": src_port_bits,
                }));
            }
            "removeWire" => {
                let shape_bad = format!("circuits.editGraph 的 {at}.removeWire 的 source/target 要 {{id,port}}（各两颗非空 string——按口对找线）");
                let (sid, sport, tid, tport) = match edit_wire_ends(op, &shape_bad) { Ok(v) => v, Err(e) => return Fail(e) };
                let mut hits: Vec<usize> = Vec::new();
                for (j, c) in rows.iter().enumerate() {
                    if !edit_is_wire_row(c) { continue; }
                    if c.get("source").and_then(|s| s.get("id")) == Some(&Value::String(sid.clone()))
                        && c.get("source").and_then(|s| s.get("port")) == Some(&Value::String(sport.clone()))
                        && c.get("target").and_then(|t| t.get("id")) == Some(&Value::String(tid.clone()))
                        && c.get("target").and_then(|t| t.get("port")) == Some(&Value::String(tport.clone())) {
                        hits.push(j);
                    }
                }
                if hits.is_empty() {
                    return Fail(F::NotFound(format!("circuits.editGraph 的 {at}.removeWire 这条线不在（{sid}.{sport}→{tid}.{tport}）——先 graph.read 核对（线按口对找，wire 行不进 cells[].id 名表）")));
                }
                if hits.len() > 1 {
                    return Fail(F::BadRequest(format!("circuits.editGraph 的 {at}.removeWire 这对口有 {} 条线——病档（有歧义，拒删）；逐条删先修档", hits.len())));
                }
                let removed = rows.remove(hits[0]);
                wires_removed += 1;
                op_receipts.push(json!({
                    "op": "removeWire",
                    "source": { "id": sid, "port": sport },
                    "target": { "id": tid, "port": tport },
                    "netname": removed.get("netname").and_then(|v| v.as_str()),
                }));
            }
            other => return bad_args(format!("circuits.editGraph 的 {at} 的 op 词表外「{other}」——只认 addCell/removeCell/addWire/removeWire 四式")),
        }
    }

    // ── ④ 落笔（整档重排＝保留其他顶层键；帽同 patchCell——⛔ 截断冒充写盘） ──
    let cells_after = rows.len();
    let mut doc = parsed.as_object().cloned().unwrap_or_default();
    doc.insert("cells".to_string(), Value::Array(rows));
    let next_text = serde_json::to_string(&Value::Object(doc)).unwrap_or_default();
    if next_text.as_bytes().len() > CIRCUITS_EDIT_WRITE_CAP {
        return Fail(F::TooLarge(format!(
            "circuits.editGraph 没写：edit 后文本 {} 字节超帽 {}——不会截断冒充写盘；先精简图",
            next_text.as_bytes().len(),
            CIRCUITS_EDIT_WRITE_CAP
        )));
    }
    OutOk {
        receipt: json!({
            "ok": true, "path": path, "action": "edit",
            "ops": op_receipts,
            "counts": { "cellsBefore": cells_before, "cellsAfter": cells_after, "cellsAdded": cells_added, "cellsRemoved": cells_removed, "wiresAdded": wires_added, "wiresRemoved": wires_removed },
            "basis": { "path": path, "bytes": bytes, "parser": "raw-json+edit/1", "sha256": actual_sha256 },
        }),
        next_text,
    }
}

/// addWire/removeWire 的 source/target 实参提取（{id,port} 各两颗非空 string——失败折 shape 消息）。
/// Err 只装 BadArgs（调用方折 Fail 信封）。
fn edit_wire_ends(
    op: &Value,
    shape_bad: &str,
) -> Result<(String, String, String, String), CircuitsEditFail> {
    fn end<'a>(v: Option<&'a Value>) -> Option<(&'a str, &'a str)> {
        let o = v?.as_object()?;
        let id = o.get("id")?.as_str()?;
        let port = o.get("port")?.as_str()?;
        if id.is_empty() || port.is_empty() {
            return None;
        }
        Some((id, port))
    }
    match (end(op.get("source")), end(op.get("target"))) {
        (Some((sid, sport)), Some((tid, tport))) => Ok((
            sid.to_string(),
            sport.to_string(),
            tid.to_string(),
            tport.to_string(),
        )),
        _ => Err(CircuitsEditFail::BadArgs(shape_bad.to_string())),
    }
}

/// JS 数的 JSON 形（整数值不带小数点——serde_json 的 f64 10.0 会落 "10.0"，TS stringify 落 10）。
fn js_num_to_json(f: f64) -> Value {
    if f.is_finite() && f.fract() == 0.0 && f >= i64::MIN as f64 && f <= i64::MAX as f64 {
        json!(f as i64)
    } else {
        serde_json::Number::from_f64(f)
            .map(Value::Number)
            .unwrap_or(Value::Null)
    }
}

/// R507 臂层：读盘→算 sha→内核→ok 支先存撤销包（`.vv/undo-edit/<batchId>/<rel>`——盘上扫描
/// 定号、新枪顶旧枪）再 `write_text_at` 落笔（包写不成 ⇒ 盘没动，整单照崩——半截包＝撤销
/// 读到截断的「改前」正文，⛔）；verdict 支原样透传、Fail 四码折 errf 信封。
/// bindingsChanged 推送＝结构动了绑定可能 stale，⛔ 静默留脏表（patchCell 同款纪律）。
pub(crate) fn circuits_edit_graph_at(
    root: &Path,
    push: &dyn Fn(&str, &str),
    args: Value,
) -> Result<Value, String> {
    let rel = api_rel(arg_str(&args, "path", "circuits.editGraph")?)?;
    if ext_of(&rel) != "djs" {
        return Err(errf("BAD_REQUEST", format!(
            "circuits.editGraph 只收 .djs（沙盒电路档——收到 {rel}）；.v 的源码改写走 fs.writeTextFile，本工具是结构手术批")));
    }
    refuse_excluded_dirs(&rel, "circuits.editGraph", "改", false)?;
    let path = root.join(&rel);
    if !path.is_file() {
        return Err(errf(
            "NOT_FOUND",
            format!("circuits.editGraph 没改：{rel} 不在盘上"),
        ));
    }
    let raw = fs::read(&path)
        .map_err(|e| errf("HANDLER_ERROR", format!("circuits.editGraph 读档失败：{e}")))?;
    let text = String::from_utf8(raw.clone()).map_err(|_| errf("BAD_REQUEST",
        format!("circuits.editGraph 没改：{rel} 不是合法 UTF-8（GBK/UTF-16 旧编码）——先转存 UTF-8 再动（直接改＝原字节静默换形态毁档）")))?;
    let sha = crate::user_tools::sha256_hex_bytes(&raw);
    let (mut receipt, next_text) = match circuits_edit_core(&rel, raw.len(), &text, &args, &sha) {
        CircuitsEditOut::Verdict(v) => return Ok(v),
        CircuitsEditOut::Fail(f) => {
            let (code, msg) = match f {
                CircuitsEditFail::BadArgs(m) => ("BAD_ARGS", m),
                CircuitsEditFail::NotFound(m) => ("NOT_FOUND", m),
                CircuitsEditFail::BadRequest(m) => ("BAD_REQUEST", m),
                CircuitsEditFail::TooLarge(m) => ("TOO_LARGE", m),
            };
            return Err(errf(code, msg));
        }
        CircuitsEditOut::Ok { receipt, next_text } => (receipt, next_text),
    };
    // 撤销台账：定号（盘上扫描）→ 新枪顶旧枪（清树）→ 改前正文原子进包 → 快照网写。
    let batch_id = crate::snapshots::begin_undo_edit(root);
    crate::snapshots::write_undo_edit_bundle(root, batch_id, &rel, &raw).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!("circuits.editGraph 撤销包没写成（这一枪盘上没动，重打即可）：{e}"),
        )
    })?;
    let w = write_text_at(root, &rel, &next_text, true, "circuits.editGraph")?;
    receipt["snapshot"] = w.get("snapshot").cloned().unwrap_or(json!(null));
    receipt["batchId"] = json!(batch_id);
    push("docRevert", &rel);
    push("bindingsChanged", "");
    Ok(receipt)
}

/// R507 同形薄壳：生产侧（AppHandle）那跳——推送接 `push_desktop_doc_op`，实体在 `_at`。
pub(crate) fn circuits_edit_graph(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    let _write = state.doc_write.lock().unwrap();
    circuits_edit_graph_at(
        &project_root(state),
        &|op, rel| push_desktop_doc_op(app, state, op, rel),
        args,
    )
}

/// `circuits.undoEdit`（R507·撤销，契约第 92 颗）：按号盖回（`.vv/undo-edit/<batchId>/<rel>`
/// 台账的消费端）。实参校验/文案在本内核＝两翼同形（成对判据可拍）；包的在场与否
/// （`bundle_rel`）与盖回落盘归臂层。
pub(crate) enum CircuitsUndoEditFail {
    BadArgs(String),
    NotFound(String),
}
pub(crate) enum CircuitsUndoEditOut {
    Fail(CircuitsUndoEditFail),
    Ok(Value),
}

pub(crate) fn circuits_undo_edit_core(
    args: &Value,
    bundle_rel: Option<&str>,
) -> CircuitsUndoEditOut {
    use CircuitsUndoEditFail as F;
    use CircuitsUndoEditOut::{Fail, Ok as OutOk};
    // TS：`raw === undefined || raw === null` → 缺实参（batchId:null 与缺席同锅）。
    let raw = match args.get("batchId") {
        None | Some(Value::Null) => {
            return Fail(F::BadArgs(
                "circuits.undoEdit 缺实参 batchId（要撤销哪一枪——circuits.editGraph 回包那颗）"
                    .to_string(),
            ))
        }
        Some(v) => v,
    };
    // TS：`typeof raw !== 'number' || !Number.isInteger(raw)`（JSON 面＝数字且整值）。
    let f = match raw {
        Value::Number(x) => x.as_f64().unwrap_or(f64::NAN),
        _ => {
            return Fail(F::BadArgs(
                "circuits.undoEdit 的 batchId 要正整数（circuits.editGraph 回包那颗）".to_string(),
            ))
        }
    };
    if !f.is_finite() || f.fract() != 0.0 {
        return Fail(F::BadArgs(
            "circuits.undoEdit 的 batchId 要正整数（circuits.editGraph 回包那颗）".to_string(),
        ));
    }
    if f < 1.0 {
        return Fail(F::BadArgs(format!(
            "circuits.undoEdit 的 batchId 是 {f}（枪号从 1 起——0/负数没有那枪）"
        )));
    }
    let n = f as i64;
    let Some(rel) = bundle_rel else {
        return Fail(F::NotFound(format!(
            "circuits.undoEdit 没退：第 {n} 枪的撤销包不在（只留最近一枪——新枪顶了它、已撤销过）"
        )));
    };
    OutOk(json!({ "ok": true, "path": rel, "batchId": n, "restored": 1 }))
}

/// R507 臂层（撤销）：探包→内核校验（在场性/实参/文案）→ 盖回落盘（`write_text_at`——快照
/// 网兜着「撤销错了再退」，⛔ 第二条撤销通道）→ 消费即清；失败保留台账＝可重试。
pub(crate) fn circuits_undo_edit_at(
    root: &Path,
    push: &dyn Fn(&str, &str),
    args: Value,
) -> Result<Value, String> {
    // 先探包（在场性）再进内核：batchId 的实参校验/文案在内核（两翼同形）；非正整数号
    // 这里 ⛔ 抢话——探包跳过，内核文案管。
    let probe: Option<(String, Vec<u8>)> = match args.get("batchId") {
        Some(Value::Number(x)) => match x.as_f64() {
            Some(f) if f.is_finite() && f.fract() == 0.0 && f >= 1.0 && f <= u64::MAX as f64 => {
                crate::snapshots::read_undo_edit_bundle(root, f as u64).map_err(|e| {
                    errf(
                        "HANDLER_ERROR",
                        format!("circuits.undoEdit 撤销包读不成（台账保留着，重打即可）：{e}"),
                    )
                })?
            }
            _ => None,
        },
        _ => None,
    };
    let bundle_rel: Option<&str> = probe.as_ref().map(|(r, _)| r.as_str());
    let mut receipt = match circuits_undo_edit_core(&args, bundle_rel) {
        CircuitsUndoEditOut::Ok(v) => v,
        CircuitsUndoEditOut::Fail(f) => {
            let (code, msg) = match f {
                CircuitsUndoEditFail::BadArgs(m) => ("BAD_ARGS", m),
                CircuitsUndoEditFail::NotFound(m) => ("NOT_FOUND", m),
            };
            return Err(errf(code, msg));
        }
    };
    let (rel, bytes) = probe.expect("ok 支必有包（内核 bundle_rel None 时折 NotFound）");
    let text = String::from_utf8(bytes).map_err(|_| errf("HANDLER_ERROR",
        format!("circuits.undoEdit 没退：{rel} 的撤销包不是合法 UTF-8（台账保留着——包病了，重打 circuits.editGraph 顶掉它）")))?;
    let w = write_text_at(root, &rel, &text, true, "circuits.undoEdit")?;
    crate::snapshots::consume_undo_edit(root);
    receipt["snapshot"] = w.get("snapshot").cloned().unwrap_or(json!(null));
    push("docRevert", &rel);
    push("bindingsChanged", "");
    Ok(receipt)
}

/// R507 同形薄壳：生产侧（AppHandle）那跳——推送接 `push_desktop_doc_op`，实体在 `_at`。
pub(crate) fn circuits_undo_edit(
    app: &AppHandle,
    state: &State<AppState>,
    args: Value,
) -> Result<Value, String> {
    let _write = state.doc_write.lock().unwrap();
    circuits_undo_edit_at(
        &project_root(state),
        &|op, rel| push_desktop_doc_op(app, state, op, rel),
        args,
    )
}

/// `listSnapshots`（#191 消费端）：这一档留过哪几版。回包把"列出来的颗数"与"帽前那颗数"分开口说，
/// 并且逐颗验槽在不在（`present`）——⛔ 让界面摆出一颗按下去才知道是空的退路。
/// R318／#193：State 壳溶解——root-only 直调。
/// R503（#193）：升 pub(crate)——桌面 mcp 壳的读臂直调这一颗（与 RPC 桥同一实现体，⛔ 复制第二份）。
pub(crate) fn list_snapshots_at(root: &Path, args: Value) -> Result<Value, String> {
    let rel = api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))?;
    let out = crate::rollback::list_versions(root, &rel, SCAN_CAP);
    let versions: Vec<Value> = out.versions.iter().map(|v| json!({
        "seq": v.seq, "at": v.at, "oldBytes": v.old_bytes, "newBytes": v.new_bytes, "present": v.present,
    })).collect();
    Ok(json!({
        "path": rel, "versions": versions, "total": out.total, "truncated": out.truncated,
        "indexPresent": out.index_present, "unreadableRows": out.unreadable_rows,
        "keep": crate::snapshots::KEEP_SNAPSHOTS,
    }))
}

/// `restoreSnapshot`（#191 消费端）：把某一版的字节写回原路径。这一枪自己也走网＝当前版不会丢，
/// 所以"退错了"再退一次就行，⛔ 第二条撤销通道。
/// R318／#193：State 壳溶解——root-only 直调。
/// R503（#193）：升 pub(crate)——桌面 mcp 壳 TauriHost::write_tool 的回退臂直调这一颗（与 RPC 桥同一实现体）。
pub(crate) fn restore_snapshot_at(root: &Path, args: Value) -> Result<Value, String> {
    let rel = api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))?;
    let seq = args.get("seq").and_then(|v| v.as_u64()).ok_or_else(|| {
        errf(
            "BAD_ARGS",
            "restoreSnapshot 缺实参 seq（要退回哪一版）；可退的号问 listSnapshots",
        )
    })?;
    let out = crate::rollback::restore(root, &rel, seq, SOURCE_READ_CAP_BYTES)?;
    Ok(json!({
        "path": rel, "bytes": out.bytes, "restoredFrom": out.restored_from,
        "snapshot": out.snapshot, "created": out.created,
    }))
}

/// R324-R325／#193①：真起窗/spawn 六臂的**效应缝**——另存框、导出落点、explorer、agent 子进程、开档
/// 这些「无头 cargo 量不到」的宿主效应从六颗臂里拆出来，交 `vvh_request` 在**生产一处**构造
/// （零行为差：同一颗 tauri-plugin-dialog、同一颗 explorer、同一颗 `agent::run`、同一颗 emit），
/// 成对尺里＝记录器／预置答案（PairFx）⇒ 成功支从此两翼真打（真窗/spawn 本体仍归真机点验③）。
/// R325 收官：newDoc 的开档那半复用 `open_doc` 同一颗缝，最后一颗 AppHandle 臂（`desktop`／DesktopCall）
/// 随之整颗拆除——dispatch 里再无宿主壳臂。
/// 闭包的 `Err` 一律交**裸串**（⛔ 自裹 `[API_*]` 前缀）——机读码与句子的包装统一由各 `_at` 臂用
/// `errf` 做（词表纪律：测试里现造一颗新码＝`tauriMirror` 的码词表尺先红）。
pub(crate) struct SpawnFx<'a> {
    /// 人面另存框（§4#2 下半颗）：`Ok(None)`＝用户取消（正常下落）；`Ok(Some)`＝选中的落点；`Err`＝另存路径解不开。
    pub(crate) pick_export: &'a dyn Fn(&str) -> Result<Option<PathBuf>, String>,
    /// 人面导出落点的记账（写盘成功那一刻；agent 面 `save_export` ⛔ 记——两壳同尺）。
    pub(crate) record_landing: &'a dyn Fn(&Path),
    /// 最近一次人面导出的落点（`reveal_last_export_at` 只认这一颗）。
    pub(crate) last_export: &'a dyn Fn() -> Option<PathBuf>,
    /// 起文件管理器（reveal＝`/select,<反斜杠>`；jump＝裸路径）。Err＝起 explorer 失败（裸串）。
    pub(crate) open_path: &'a dyn Fn(&str) -> Result<(), String>,
    /// 起 agent（R163-B 桥先起＋R163-C 带 app；不阻塞 RPC）。
    pub(crate) run_agent: &'a dyn Fn(&Path, Value),
    /// 开档为「当前文档」并推 init（`open_doc_at` 的那半宿主效应）。Err＝读盘失败，调用方回 HANDLER_ERROR。
    pub(crate) open_doc: &'a dyn Fn(&str) -> Result<(), String>,
}

// ── panic 兜底（两层）：全局 hook 落日志 ＋ dispatch 入口 catch_unwind 回信封 ──────────────
// 为什么两层各管一头：hook 是**留痕层**——所有线程（watcher・agent・doc 通道・RPC）panic 都
// 落一行 `<工程根>/.vv/logs/panic-<本地日>.jsonl`（与 `.vv/audit/trace-*.jsonl` 同树不同档，
// ⛔ 互相覆写；档名族与 compile.log/problems.json 同目录同住）；catch_unwind 是**信封层**——
// RPC 这一路的 panic 不再让 task 静默死掉，前端拿到 HOST_PANIC 回执（带 payload 摘要＋trace），
// ⛔ 干等 20 秒超时（vscodeHost 那颗定时器）。hook 在 catch_unwind 展开**之前**触发 ⇒ 一次
// RPC panic 落一行日志・回一封信封・审计账一行（verdict=error），三处各就各位。
static PANIC_LOG_ROOT: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

/// setup 钉一次工程根（project_dir 在进程生命周期内不变，main.rs::AppState 注）；
/// 钉不上（⛔ 工程启动即 panic）＝hook 退化成只 stderr 留痕——兜底自己⛔ 再 panic（双 panic＝abort）。
pub(crate) fn note_panic_root(root: &Path) {
    if let Ok(mut g) = PANIC_LOG_ROOT.lock() {
        *g = Some(root.to_path_buf());
    }
}

/// panic payload 折成可读串（两种常见形 `&str`/`String`；别的类型如实说，⛔ 冒充 payload 内容）。
fn panic_payload_str(payload: &(dyn std::any::Any + Send)) -> String {
    if let Some(s) = payload.downcast_ref::<&str>() {
        (*s).to_string()
    } else if let Some(s) = payload.downcast_ref::<String>() {
        s.clone()
    } else {
        "<payload 非字符串>".to_string()
    }
}

/// 装全局 panic hook（main 顶上一颗；⛔ 在单测里装完不还原——harness 的默认 hook 是报失败的地基）。
pub(crate) fn install_panic_hook() {
    std::panic::set_hook(Box::new(|info| {
        let thread = std::thread::current()
            .name()
            .unwrap_or("<unnamed>")
            .to_string();
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "<unknown>".to_string());
        let payload = panic_payload_str(info.payload());
        eprintln!("[vv-host] panic: thread={thread} at {location}: {payload}");
        let root = match PANIC_LOG_ROOT.lock().ok().and_then(|g| g.clone()) {
            Some(r) => r,
            None => return, // 没钉根＝盘上无处落，stderr 那一行已经说了。
        };
        let line = json!({
            "ts": chrono::Utc::now().to_rfc3339(),
            "thread": thread, "location": location, "payload": payload,
        })
        .to_string();
        let dir = logs_dir(&root);
        if fs::create_dir_all(&dir).is_err() {
            return;
        }
        let path = dir.join(format!("panic-{}.jsonl", crate::audit::today()));
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&path) {
            let _ = writeln!(f, "{line}");
        }
    }));
}

fn rpc_reply(root: &Path, parsed: &Value, push: &dyn Fn(&str), fx: &SpawnFx) -> Value {
    let id = parsed
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let method = parsed
        .get("method")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let args = parsed.get("args").cloned().unwrap_or(Value::Null);
    let t0 = std::time::Instant::now();
    let trace = trace_id();
    // dispatch 入口的兜底闸：闸账折叠＋gate_rpc＋handler 整段进 catch_unwind（闸那半也可能 panic
    // ——effective 读盘折表，⛔ 只包 handler 半截留半截裸）。AssertUnwindSafe 的理由：闭包经
    // push/fx 六臂够到 AppState 的 Mutex（内部可变性），编译器证不了 UnwindSafe；而 panic 后
    // 被毒化的那颗锁，下一枪 lock().unwrap() 照样 panic ⇒ 仍被这一层接住折成 HOST_PANIC——
    // 退化但诚实的脸（⛔ 改成 abort：那会让整个壳陪葬，正是本缺陷的反面）。
    let guarded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let contract = crate::gates::effective(root).contract;
        let grants = crate::gates::grants_effective(root, &contract);
        match gate_rpc(&method, &args, &contract, &grants) {
            Err(e) => (
                crate::gates::verdict_for(&err_code(&e).unwrap_or("BAD_ARGS")),
                failure_envelope(&id, &e),
            ),
            Ok(()) => match dispatch(root, &method, args.clone(), push, fx) {
                Ok(data) => (
                    "auto",
                    json!({ "vvh": "res", "id": id, "ok": true, "data": data }),
                ),
                Err(e) => (
                    crate::gates::verdict_for(&err_code(&e).unwrap_or("HANDLER_ERROR")),
                    failure_envelope(&id, &e),
                ),
            },
        }
    }));
    let (verdict, envelope) = match guarded {
        Ok(pair) => pair,
        Err(payload) => {
            let summary: String = panic_payload_str(payload.as_ref())
                .chars()
                .take(300)
                .collect();
            let e = errf("HOST_PANIC", format!("宿主处理这枪时 panic：{summary}（现场见 .vv/logs/panic-*.jsonl，对账拿 trace）"));
            (
                crate::gates::verdict_for("HOST_PANIC"),
                failure_envelope(&id, &e),
            )
        }
    };
    let note = envelope
        .get("error")
        .and_then(|v| v.as_str())
        .map(|s| s.chars().take(180).collect::<String>())
        .unwrap_or_default();
    log(
        root,
        &method,
        verdict,
        t0.elapsed().as_micros(),
        &trace,
        &args,
        if note.is_empty() { None } else { Some(&note) },
        "desktop",
        "ui",
    );
    let mut envelope = envelope;
    if let Some(m) = envelope.as_object_mut() {
        m.insert("trace".into(), json!(trace));
    }
    envelope
}

fn dispatch(
    root: &Path,
    method: &str,
    args: Value,
    push: &dyn Fn(&str),
    fx: &SpawnFx,
) -> Result<Value, String> {
    match method {
        "getConfig" => Ok(get_config(root)),
        // R203/#155 第 21 颗：就地改一颗设置（写前验证→JSONC 保形就地编辑→推 configChanged→回新鲜 getConfig）。
        // R320／#193：写盘族四臂的 AppHandle 壳溶解——推送那半交 `push` 回调（生产＝`push_desktop_op`，
        // 成对尺里＝记录器），成功支（真写盘/真落表＋回包）两壳成对。
        "updateConfig" => update_config_at(root, push, args),
        // §4#2 下半颗（R211）：人面（webview）＝原生另存框（`save_export_ui_at` 吃 `fx.pick_export`）；
        // agent 面（mcpserver 直调 save_export）⛔ 弹框——R170 那把尺反过来也成立：没人在显示器前面，
        // 弹的是模态、超时的是 agent。R324／#193①：效应缝溶解＝成功支无头可测（真窗归真机③）。
        "saveExportFile" => save_export_ui_at(root, args, fx, push),
        // R212·§4#2 收尾（一键开目录）：导出成功那条告示条上的按钮打到这——落点由宿主自己记
        // （`fx.record_landing` 在写盘成功那一刻写），桥上⛔ 收路径＝那道闸收成「根本没有路径可收」。
        "revealLastExport" => reveal_last_export_at(fx),
        // R412／MAP#10（桌面 reveal 门）：同一颗 explorer 腿，只是路径改由调用方交**根相对名**。
        // deskLocal＝⛔ 进契约・⛔ 上 agent 面（R170 反尺反过来也成立：没人坐在屏幕前时弹资源管理器窗
        // ＝给看不见的观众开模态），所以这颗⛔ 出现在 sys.listTools 那张目录里。
        "revealPath" => reveal_path_at(root, &args, fx),
        // R413／MAP#10 后半颗：打开工程根那一层（无实参＝root 由宿主拿，与 revealLastExport 同款闸）。
        "revealProjectDir" => reveal_project_dir_at(root, fx),
        // R415／W4 前半：把编辑器里那份**没落盘的正文**交回运行期那两颗 fold 折一遍（纯读数腿——
        // ⛔ 动盘、⛔ 动生效账；deskLocal＝⛔ 进契约）。红线的句子与角标／`sys.selfCheck` 同源。
        "checkConfigText" => check_config_text_at(root, &args),
        // R202/#159：两臂不再是 no-op——桌面没有 workbench 的 Output 面板，那这两样就该落在盘上：
        // 屏幕诊断区此前是唯一副本，关窗就没（#141 现读改口后真欠的那半颗）。
        // R318／#193：State 壳溶解——生产的 root 就是 `project_root(state)`，State 壳是纯间接层
        // （⭐ zero-behavior-diff：`vvh_request` 交进来的 root 与壳内折出的根同源），
        // 纯根直调后名册的成功支两壳成对（`.vv/logs` 真落盘，⛔ 拿假 Ok 冒充）。
        "publishProblems" => publish_problems_at(root, args),
        "appendOutput" => append_output_at(root, args),
        // 第 19 颗：留档的出口（人面＝CanvasApp 起手还原；两壳同名臂，扩展壳交空档带真话）。
        "compileLogSnapshot" => Ok(compile_log_snapshot_at(root)),
        "copyToSandbox" => copy_to_sandbox_at(root, push, args),
        "importLegacyData" => import_legacy_at(root, push, args),
        "getAllBindings" => get_all_bindings_at(root, args),
        "setDocBindings" => {
            set_doc_bindings_at(root, push, args, (crate::gates::SUBJECT_DESKTOP, "ui"))
        }
        // 跳回源码行（R215/#105）：桌面用系统默认程序真打开那份文件——行号那半桌面跳不动
        // （账上真话），拒单与回包形状见 jump_to_source_at。
        // R161/R162 桌面壳文件桥：home 列文档 + 点开自取（vscodeShell/漂移闸①锁两颗双壳同步在账）。
        // R164 补两颗源码原语：桌面画布自己算闭包（引擎在 `shared/compileClosure.ts`，fs 由这两颗接进来），
        // 否则"独立桌面上编译 Verilog"这件事⛔ 发生过——`{vvh:'push',op:'compile'}` 只有 VS Code 面板会发。
        // R172：两颗列表都交 `(清单, 一共几颗, 帽有没有咬下去)` 三颗——键名与扩展壳逐字相同（漂移闸⑯钉），
        // 首页那句"共 {n} 份／这次只读出前 {m} 份"靠这两颗键说话，⛔ 由页面自己数卡片。
        "listDocs" => {
            let (items, total, truncated) = scan_docs(root);
            Ok(json!({ "docs": items, "total": total, "truncated": truncated }))
        }
        "listSources" => {
            let (items, total, truncated) = list_sources(root);
            Ok(json!({ "sources": items, "total": total, "truncated": truncated }))
        }
        "readSource" => read_source(root, args),
        "readSources" => read_sources(root, args),
        // R388：统一文件栏任意文本读（.json/Cargo.toml 等域外文件——readSource 只认编译域＋.djs，
        // 统一树点开域外文本文件要走这颗；二进制当场拒（NUL 探针），⛔ 冒充文本。
        "readAnyText" => read_any_text(root, args),
        "openDoc" => open_doc_at(root, args, fx),
        "newDoc" => new_doc_at(root, args, fx),
        "jumpToSource" => jump_to_source_at(root, args, fx),
        "agentConfig" => {
            // R200／#139：那颗 setter 现在会拒单（线上给 `command`＝拒），所以这里⛔ 再吞掉 Err。
            // R5（15 号档乙·生命周期）：配置按根入槽（root 在场——别根的槽⛔ 被这发互顶）。
            agent::set_config(root, args)?;
            Ok(Value::Null)
        }
        "agentRun" => {
            // R324／#193①：agent 子进程那条效应缝（`fx.run_agent`＝R163-B 桥先起＋R163-C 带 app）——
            // 不阻塞 RPC（回 `{accepted:true}`），spawn 本体归真机③；成对尺里＝记录器。
            (fx.run_agent)(root, args);
            Ok(json!({ "accepted": true }))
        }
        // R318／#193：三颗 fs 臂同样化 root 直调（State 壳溶解，零行为差——见 publishProblems 那条注）。
        "writeTextFile" => write_text_file_at(root, args),
        // R368（审查 P0-4）：文件操作族四颗（deskLocal——名册形状、分岔登记与 ⛔MCP 注册表的口径
        // 见 create_file_at 头上那段；改/删后的 siblings/bindingsChanged 走与写臂同一颗 push 出口）。
        "createFile" => create_file_at(root, args),
        "createFolder" => create_folder_at(root, args),
        "renamePath" => rename_path_at(root, push, args),
        "deletePath" => delete_path_at(root, push, args),
        // R386（#202 三栏资源管理器·宿主数据源）：懒树＋全量文件系统语义三颗（deskLocal，R368 形——
        // 名册/登记口径见 create_file_at 头上那段与本刀三颗自己的头注；照抄 VS Code 行为不照抄代码）。
        "childrenOf" => children_of_at(root, args),
        "copyPath" => copy_path_at(root, push, args),
        "setDocRole" => set_doc_role_at(root, push, args),
        // W3／R407 步③（整链刀）：绑定固化接上桌面的 vvh_request 线（deskLocal，R368 形——名册口径见
        // create_file_at 头上那段）。实现体与 mcp 线同一颗 `materialize_bindings_at`（步① 抽出的 _at）；
        // 扩展壳的固化走命令直调 executeTool（verilogViz.materializeBindings）⛔ 经 webview RPC ⇒
        // 这颗臂是桌面资源管理器右键「固化绑定」的宿主腿；有固化 ⇒ bindingsChanged 经 push 上屏。
        "materializeBindings" => {
            materialize_bindings_at(root, push, args, (crate::gates::SUBJECT_DESKTOP, "ui"))
        }
        // W3／R409 步①（#31）：Home「初始化 .vv 骨架」入口的宿主腿（deskLocal，R368 形——名册口径见
        // create_file_at 头上那段）。扩展壳走命令 verilogViz.initProject（vvProject.ts＝语义主人）
        // ⛔ 经 webview RPC ⇒ 这颗臂只伺服桌面首页那颗按钮；幂等回 {created, kept}。
        "initProject" => init_project_at(root),
        // W3／R411（MAP #8·示例画廊）：桌面首页那颗画廊的宿主腿（deskLocal，R368 形——名册与 ⛔ 进 apiRequired
        // 的口径见 create_file_at 头上那段）。扩展壳走命令 QuickPick（verilogViz.openExamples → examples.ts）
        // ⛔ 经 webview RPC ⇒ 这颗臂只伺服桌面；示例目录本体留在前端（`shared/examples.ts` 唯一主人），
        // 宿主只把交来的正文落进 examples/（六道拒单与写前快照走 `write_text_at` 那颗现成主人）。
        "openExamples" => open_examples_at(root, &args),
        // R441／#205（sys.ctxSnapshot 交真相·上行臂）：工作台→宿主上下文推送（deskLocal，R368 形——
        // 名册/登记口径见 create_file_at 头上那段）。webview 侧随 dockview 事件防抖推「现场是什么」
        // 三面（活动编辑器/粘滞文本/页签组）；宿主进程级槽收着，sys.ctxSnapshot 折进——工作台在场
        // ⛔ 再答「什么都没有」；Value::Null＝离场清槽（boot 窗/重载窗/关最后一格 ⇒ 回旧诚实值）。
        // 扩展壳的对应面＝vscode API 直读（toolsDomain.ts——两壳同键形状的镜像）⛔ 经 webview RPC。
        "reportWorkbenchContext" => crate::mcpserver::report_workbench_context_at(args),
        // R289／#191 回退网的消费端：版本清单＋退回一版（两壳同名臂，实体＝`rollback.rs` ／ TS `rollback.ts`）。
        "listSnapshots" => list_snapshots_at(root, args),
        "restoreSnapshot" => restore_snapshot_at(root, args),
        // R195 第 19 颗：姿态常驻指示的数据源——"在哪颗壳、闸账在不在场"说上屏（§4#15 的最后一格）。
        "status" => Ok(status_json(
            root,
            crate::mcpserver::bridge_listening(),
            crate::approval::pending_count(),
        )),
        // R163-C 第 18 颗：HITL 上屏确认的回执——前端审批卡按"允许/拒绝"打回这里。
        // 摘得到＝结算；摘不到＝那颗已超时/已答过（NOT_FOUND 真话，卡自收）。
        "agentApproval" => {
            let id = args
                .get("approvalId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            // §2.3 第二梯队：工程外三选一卡的回执走同一颗 RPC 的 `choice` 键（session/permanent/deny）——
            // 与 approved 二值旧形同账同帽（⛔ 第三套审批；词表外的 choice 摘不动＝那颗超时按拒）。
            let settled = match args.get("choice").and_then(|v| v.as_str()) {
                Some(choice) => crate::approval::resolve_choice(id, choice),
                None => {
                    let approved = arg_bool(&args, "approved", "agentApproval")?;
                    crate::approval::resolve(id, approved)
                }
            };
            if settled {
                Ok(json!({ "resolved": true }))
            } else {
                Err(errf(
                    "NOT_FOUND",
                    "那颗审批不在途（已答过/已超时/id 错）——浮卡自收，⛔ 重复结算",
                ))
            }
        }
        // 批次 C1：工程内全文搜索（deskLocal，R368 形——名册/登记口径见 create_file_at 头上那段）。
        // 实现体＝`search.rs`（走树＋降噪跳读＋四颗预算帽＋线性时间 regex 引擎——⛔ 灾难性回溯）。
        // 扩展壳的对应物是 workbench 内建搜索（⛔ 经 webview RPC＝不进契约、⛔ 上 agent 面）。
        "searchInProject" => crate::search::search_at(root, &args),
        // P5-5：替换（搜索面板的另一半——只搜不替的搜索栏是个半残）。同 search.rs 同一趟走树同一套帽；
        // 写盘逐档走快照网（writeSites 在册）；确认 UX 归前端（deskLocal 一族：按钮那击＝人）。
        "replaceInProject" => crate::search::replace_at(root, &args),
        // R501／wb37 §1 修法 2：全换的宿主侧撤销（deskLocal，R368 形——名册/登记口径见
        // create_file_at 头上那段；本批登记在 tauriMirror/vscodeShell 的 DESK_LOCAL_RPC）。
        // 前端那层撤销快照只建在搜索展示列上（200 帽折头）⇒ 大工程撤销后部分文件仍是替换后
        // 内容；且快照 KEEP=20 的大批在替换途中就把前头档的写前槽剪掉。修＝替换逐档把写前
        // **字节**存进撤销包（`.vv/undo-batch/<id>/<rel>`——⛔ 受 KEEP 剪枝），这颗臂按回包
        // batchId 逐档盖回（盖回这枪自己走网＝撤销错了还能再退）。
        "undoReplaceBatch" => crate::search::undo_replace_batch(root, &args),
        // P5-7：集成终端（term.rs 一颗臂全收——enable/open/write/read/resize/close/list/interrupt 走 op 分派；默认关＝
        // verilogViz.terminal.enabled 闸；字节透传 base64，⛔ UTF-8 假设）。
        "termControl" => crate::term::term_control(root, &args),
        // 缺陷二（2026-11-07）：剪贴板读文本一条 RPC——WebView2 的 clipboard-read 权限提示挂约 5 分钟
        // 才拒＝右键粘贴端到端死路（复制写路径已验可用）。只交**文本**（⛔ 整个剪贴板对象抛给前端——
        // 富格式/位图都不许过这桥）；CF_UNICODETEXT 一颗源，别的程序里复制的东西能粘进终端和编辑器。
        "clipboardReadText" => clipboard_read_text(),
        // panic 兜底（任务二）的测试探针：cfg(test) ⇒ 生产二进制里⛔ 这颗。名字带下划线＝
        // tauriMirror 的 `"([a-zA-Z]+)" =>` 臂抽取天然对它失明（⛔ 污染两壳名册等式）；
        // 契约查无此 ref ⇒ gate_rpc 放过、check_required 无册 ⇒ 打到这颗臂当场 panic 正主。
        #[cfg(test)]
        "__panic_probe" => {
            panic!("vv-panic-probe-payload")
        }
        _ => Err(unknown_method(method)),
    }
}

#[cfg(test)]
mod envelope_tests {
    use super::*;

    // R456 · 链接逃逸闸的非 ASCII 根路径四格（旧 `cn[..rn.len()]` 在这里会 panic）
    #[test]
    fn canon_under_root_handles_non_ascii_prefixes() {
        // ① 正常 ASCII：根下真子路径
        assert!(canon_under_root("D:/proj/src/a.v", "D:/proj"));
        // ② 大小写差（Windows 不敏感）仍算根下
        assert!(canon_under_root("d:/PROJ/src/a.v", "D:/proj"));
        // ③ 非 ASCII 根：中文根名是多字节码点，前缀边界合法 ⇒ 正常判真
        assert!(canon_under_root("D:/工程/源码/a.v", "D:/工程"));
        // ④ 关键反向格：rn.len() 落在 cn 的多字节码点**中间** ⇒ 旧版切片 panic；
        //    新判据返回 false（保守拒），且函数正常返回而不是把宿主打死。
        let cn = "D:/工程啊/源码/a.v";
        let rn = "D:/工";
        // "工" 3 字节；rn.len() 落在 "程" 的字节中间
        assert!(cn.len() > rn.len());
        assert!(!canon_under_root(cn, rn), "非字符边界前缀 ⛔ 能算根下");
        // ⑤ 相邻前缀不算根下（`proj2` 不是 `proj` 的子目录）
        assert!(!canon_under_root("D:/proj2/a.v", "D:/proj"));
        // ⑥ 根自身不算「之下」（相等由调用方单独判）
        assert!(!canon_under_root("D:/proj", "D:/proj"));
    }

    // 四臂只打 `route`/`doc_act` 这两颗纯函数 ⇒ `cargo test` ⛔ 起窗、⛔ webview：
    // R161 那颗坏形状（doc 信封被当 RPC 丢）在这里就是一条会红的断言，⛔ 等真机点验才发现。
    #[test]
    fn rpc_envelope_goes_to_the_method_table() {
        let m = json!({ "vvh": "req", "id": "1", "method": "getConfig", "args": {} });
        assert_eq!(route(&m), Route::Rpc);
    }

    #[test]
    fn doc_envelope_never_reaches_the_rpc_table() {
        // 这颗＝R161 的坏形状：DocApp 的 edit 信封取⛔ 到 method ⇒ 当时落「未知方法」黑洞 ⇒ 编辑静默丢
        let m = json!({ "vvh": "doc", "op": "edit", "content": "{\"cells\":[]}" });
        assert_eq!(route(&m), Route::Doc);
        match doc_act(&m) {
            DocAct::Edit(Some(c)) => assert_eq!(c, "{\"cells\":[]}"),
            _ => panic!("doc edit 应交回正文；交不回＝写盘拿到空串，屏幕改了而档⛔ 变"),
        }
    }

    #[test]
    fn unknown_envelope_is_not_silently_treated_as_rpc() {
        let m = json!({ "vvh": "nope", "method": "getConfig" });
        assert_eq!(route(&m), Route::Other("nope".to_string()));
    }

    #[test]
    fn canvas_ready_handshake_is_a_known_envelope_kind() {
        // 画布挂载完那句 push/ready（notifyReady）：认得 ⇒ 走 Handshake 支，⛔ 每次开画布都在
        // 宿主日志留一行"丢下不认识的信封"——那条噪音会把真异常顶出取证视野。
        assert_eq!(
            route(&json!({ "vvh": "push", "op": "ready" })),
            Route::Handshake
        );
    }

    #[test]
    fn canvas_ack_envelope_is_a_known_envelope_kind() {
        // R502 A1：画布回执（sim.* 回程）——{vvh:'res', op:'canvasAck'} 认得 ⇒ 走 CanvasAck 支
        // 递 canvas_ack::deliver。此前 vvh='res' 落 Other＝每发回执一行"丢下不认识的信封"，
        // 且等待者只等得到 5000ms 帽（回执被丢＝TOOL_TIMEOUT 假阳性）。
        assert_eq!(
            route(
                &json!({ "vvh": "res", "op": "canvasAck", "id": "t1", "ok": true, "payload": {} })
            ),
            Route::CanvasAck
        );
        // op 分道不受影响：别的 res（RPC 应答走各自等待者）⛔ 被 deliver 误吞——
        // deliver 内部自滤 op=canvasAck＋非空 string id（canvas_ack.rs 的格钉）。
        assert_eq!(
            route(&json!({ "vvh": "res", "op": "别的", "id": "t1" })),
            Route::CanvasAck
        );
    }

    #[test]
    fn ready_asks_for_init_and_a_stray_op_is_not_edit() {
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "ready" })),
            DocAct::Ready
        ));
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "revert", "content": "x" })),
            DocAct::Other("revert")
        ));
        // edit 缺 content＝`Edit(None)`＝坏信封（下面那颗测试钉它⛔ 等于"这份文档本来为空"）。
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "edit" })),
            DocAct::Edit(None)
        ));
    }

    #[test]
    fn an_envelope_without_content_is_not_an_empty_document() {
        // #134：旧形状 `unwrap_or("")` 把"没说正文"与"正文本来就是空"折成同一颗 ⇒ 一颗坏信封就把用户那份
        // .djs 清空，而账上记的是 `auto` 成功（写坏了还说存好了）。两形必须分开：缺字段／类型不合 → `None`
        // （`doc_channel` 拒写并交回磁盘真值），显式空串 → `Some("")`（用户真的清空了画布，照写）。
        assert!(
            matches!(
                doc_act(&json!({ "vvh": "doc", "op": "edit" })),
                DocAct::Edit(None)
            ),
            "缺正文该读成「没说正文」，⛔ 空文档"
        );
        assert!(
            matches!(
                doc_act(&json!({ "vvh": "doc", "op": "edit", "content": 42 })),
                DocAct::Edit(None)
            ),
            "类型不合同属坏信封"
        );
        assert!(
            matches!(
                doc_act(&json!({ "vvh": "doc", "op": "edit", "content": "" })),
                DocAct::Edit(Some(""))
            ),
            "显式空串是合法的清空，⛔ 被拒"
        );
    }

    #[test]
    fn doc_edit_requires_the_current_document_and_revision() {
        let ok = json!({ "vvh": "doc", "op": "edit", "docName": "counter/counter.djs", "baseRevision": 7, "content": "{}" });
        assert!(doc_edit_revision_error(&ok, "counter/counter.djs", 7).is_none());
        assert_eq!(
            doc_edit_revision_error(
                &json!({ "op": "edit", "content": "{}" }),
                "counter/counter.djs",
                7
            )
            .unwrap()
            .0,
            "badDocName"
        );
        assert_eq!(doc_edit_revision_error(&json!({ "op": "edit", "docName": "other.djs", "baseRevision": 7, "content": "{}" }), "counter/counter.djs", 7).unwrap().0, "wrongDoc");
        assert_eq!(
            doc_edit_revision_error(
                &json!({ "op": "edit", "docName": "counter/counter.djs", "content": "{}" }),
                "counter/counter.djs",
                7
            )
            .unwrap()
            .0,
            "badRevision"
        );
        assert_eq!(doc_edit_revision_error(&json!({ "op": "edit", "docName": "counter/counter.djs", "baseRevision": "7", "content": "{}" }), "counter/counter.djs", 7).unwrap().0, "badRevision");
        let (reason, why) = doc_edit_revision_error(&json!({ "op": "edit", "docName": "counter/counter.djs", "baseRevision": 6, "content": "{}" }), "counter/counter.djs", 7).unwrap();
        assert_eq!(reason, "staleEdit");
        assert!(
            why.contains('6') && why.contains('7'),
            "过期保存要说清来版与当前版：{why}"
        );
    }

    #[test]
    fn doc_disk_fingerprint_tracks_both_identity_and_bytes() {
        let first = doc_disk_fingerprint("a.djs", "{\"cells\":[]}");
        assert_eq!(first, doc_disk_fingerprint("a.djs", "{\"cells\":[]}"));
        assert_ne!(
            first,
            doc_disk_fingerprint("b.djs", "{\"cells\":[]}"),
            "换档不能沿用旧档指纹"
        );
        assert_ne!(
            first,
            doc_disk_fingerprint("a.djs", "{\"cells\":[{}]}"),
            "同路径改字节必须被看见"
        );
    }

    #[test]
    fn a_bad_shape_envelope_is_not_zero_hits() {
        // R323／#201：`completeBindings` 两支旧形都折成没给——docName 非字符串（扩展壳 `String()` 消毒成
        // 怪名写表、这里退回当前文档＝同一份坏信封两种下落）与 hits 缺失/非数组（两壳都折成空批＝回
        // `bindingsWritten:0` 而账记 auto，#178 那族「报成功而零行」）。新形两支都当场拒，reason 分得出哪颗键错。
        for bad in [json!(123), json!({}), json!([]), json!(null)] {
            let m = json!({ "vvh": "doc", "op": "completeBindings", "docName": bad, "hits": [] });
            let (reason, _) = complete_bindings_shape_error(&m).unwrap_or_else(|| {
                panic!("docName={bad} ⛔ 照收：旧形一张消毒成怪名写表、一张退回当前文档")
            });
            assert_eq!(reason, "badDocName");
        }
        for m in [
            json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs" }), // hits 缺键
            json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs", "hits": "nope" }), // 非数组
            json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs", "hits": null }), // null 也算给了
        ] {
            let (reason, _) = complete_bindings_shape_error(&m).unwrap_or_else(|| {
                panic!(
                    "{} ⛔ 照收：旧形折成空批＝回 bindingsWritten:0 而账记 auto",
                    m
                )
            });
            assert_eq!(reason, "badHits");
        }
        // 正形照收：缺 docName（没指名＝当前文档）、空串 docName、显式空批（「这批就是零张」是真话）。
        assert!(complete_bindings_shape_error(
            &json!({ "vvh": "doc", "op": "completeBindings", "hits": [] })
        )
        .is_none());
        assert!(complete_bindings_shape_error(
            &json!({ "vvh": "doc", "op": "completeBindings", "docName": "", "hits": [] })
        )
        .is_none());
        assert!(complete_bindings_shape_error(
            &json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs", "hits": [] })
        )
        .is_none());
        // H2（账本卷七十九）：信封过了还得逐颗过——数字 ctx（消毒成 "42" 幽灵键）、name 含 ::（三段键）、
        // name 全空白（空键）、绝对 file（api_rel 漏网脸）四形同拒 badHits（⛔ 新造 token）；合法 hit 照过。
        for h in [
            json!({ "ctx": 42, "name": "u1", "file": "x.djs" }),
            json!({ "ctx": "a.djs", "name": "x::y", "file": "x.djs" }),
            json!({ "ctx": "a.djs", "name": "  ", "file": "x.djs" }),
            json!({ "ctx": "a.djs", "name": "u1", "file": "C:/evil.djs" }),
        ] {
            let m =
                json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs", "hits": [h] });
            let (reason, _) = complete_bindings_hits_error(&m)
                .unwrap_or_else(|| panic!("{} ⛔ 照收：逐颗闸漏了这颗（旧形真落表/炸脏值）", m));
            assert_eq!(reason, "badHits");
        }
        assert!(complete_bindings_hits_error(&json!({ "vvh": "doc", "op": "completeBindings", "docName": "a.djs", "hits": [{ "ctx": "", "name": "u1", "file": "" }] })).is_none(), "合法 hit（ctx 空/file 空）被误伤");
    }

    // ── R164 桌面编译通路的三颗纯函数／真夹具臂 ─────────────────────────────
    // `readSource`/`listSources` 的三道边界（消毒·域界·帽）里有两道是纯判断，⛔ 起窗就能证。
    // 第三臂直接扫仓里的 `test_files/`（真夹具，18 颗 .v 与 7 颗 .djs 并存）——
    // 域界扫错一族（把 .djs 当源码列出来）在这臂上会当场红，⛔ 等真机点验才发现。

    #[test]
    fn source_bridge_only_admits_circuit_language_files() {
        assert!(is_bridge_readable("top.v"));
        assert!(
            is_bridge_readable("lib/adder.sv"),
            "域界加一颗扩展名时两边要一起改（闸⑩）"
        );
        assert!(is_bridge_readable("lib/hdr.vh"));
        assert!(
            is_bridge_readable("parts/cell.djs"),
            "闭包顺着绑定值还要读部件档"
        );
        assert!(is_bridge_readable("old/part.gate"));
        // 反件：工程里的其他文件没有正当用途走这条通道（`.env` 的末段扩展名是 "env"）
        assert!(!is_bridge_readable(".env"));
        assert!(!is_bridge_readable("docs/notes.txt"));
        assert!(!is_bridge_readable("noext"));
    }

    #[test]
    fn extension_is_asked_of_the_last_segment_only() {
        // 路径里带点的目录（`v1.2/lib.v`）曾经是能读反的一族：按整条路径找 '.' 会交出 "2/v1" 这种名字
        assert_eq!(ext_of("v1.2/lib.v"), "v");
        assert_eq!(ext_of("a/b/c.SV"), "sv");
        assert_eq!(ext_of("noext"), "");
        assert_eq!(ext_of(".env"), "env");
    }

    /// **输入框那一面**（新建／导入／另存的建议名）：丢段＋fallback 是对的，用户要的是"给我建一颗能建的档"。
    /// ⚠ 这一格⛔ 再被读成"API 实参也这样"——那是 #112① 的旧形状；API 面的规则由下面那颗夹具判（`api_rel`）。
    #[test]
    fn input_box_names_are_disinfected_into_the_project() {
        assert_eq!(sanitize_rel("../../etc/passwd.v", ""), "etc/passwd.v");
        assert_eq!(sanitize_rel("..\\a\\b.v", ""), "a/b.v");
        assert_eq!(sanitize_rel("/", ""), "");
    }

    /// R199／#116・两壳**同一套**折叠规则的成对判据：同一张 `shared/hostConfigFixtures.json`，
    /// vitest 那侧喂 `shared/hostConfig.ts::foldVVSettings`，这颗喂桌面壳的 `fold_vv_settings`。
    /// 必须同一张表的理由与 pathFixtures 同族：桌面壳的 `getConfig` 过去交回的是一颗**写死的字面量**
    /// （⛔ 读盘），用户改的设置既⛔ 生效也⛔ 说不出来＝屏幕上那套开关是假权威。
    #[test]
    fn host_config_matches_shared_fixtures() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/hostConfigFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/hostConfigFixtures.json（改路径要同步改这里）");
        let fx: Value =
            serde_json::from_str(&raw).expect("hostConfigFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 要是数组");
        assert!(cases.len() >= 15, "夹具档只剩 {} 案＝尺聋", cases.len());
        let mut pinned = 0usize;
        for c in cases {
            let (got, ignored) = fold_vv_settings(&c["raw"]);
            for (key, want) in c["expect"].as_object().expect("expect 要是对象") {
                let mut cur = &got;
                for seg in key.split('.') {
                    cur = &cur[seg];
                }
                if want.is_null() {
                    assert!(cur.is_null(), "{} 应「没说」而交回了 {:?}", key, cur);
                } else if want.is_number() {
                    assert_eq!(cur.as_f64(), want.as_f64(), "{}", key);
                } else {
                    assert_eq!(cur, want, "{}", key);
                }
                pinned += 1;
            }
            assert_eq!(
                json!(ignored),
                c["ignored"],
                "{} 的忽略名单",
                c["name"].as_str().unwrap_or("")
            );
        }
        assert!(
            pinned >= 20,
            "逐案共钉住 {} 颗键＝太少，这把尺⛔ 咬得动那张表",
            pinned
        );
    }

    /// R236／#171・两壳**同一张写面名册**的成对判据：`shared/hostWriteFixtures.json` 的 TS 半颗在
    /// `tests/unit/writeRoster.test.ts`，这里喂桌面的 `write_kind`／`validate_setting`／`writable_count`。
    /// 为什么这一族要单独一张夹具：折叠名册（16 颗）管的是"画布读得到哪些值"，写面名册管的是"用户能改哪些"——
    /// 旧形状拿前者验后者，于是 `verilogViz.language`（只写不折、却早有真读者）被 NOT_FOUND 挡在门外，
    /// 而更坏的一格是反过来：哪天有人往写面加一颗而忘了加进折叠，`foldVVSettings` 交回 `ignored` 空＝**什么值都放行**。
    #[test]
    fn write_roster_matches_shared_fixtures() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/hostWriteFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/hostWriteFixtures.json（改路径要同步改这里）");
        let fx: Value = serde_json::from_str(&raw).expect("hostWriteFixtures.json 未必是合法 json");
        let roster = fx["roster"].as_array().expect("roster 要是数组");
        assert!(
            roster.len() >= 16,
            "写面名册只剩 {} 颗＝下面每颗循环都白跑，这把尺当场变聋",
            roster.len()
        );
        // KNOWN_ISSUES 二-11（2026-11-08）：工作台族（editor.*/files.*/window.*）＝**桌面独有**名册
        // （扩展壳里那几颗归 VS Code 宿主自家，⛔ 进成对名册）——颗数方程＝成对段＋deskOnly 段。
        let desk = fx["deskOnlyRoster"]
            .as_array()
            .expect("deskOnlyRoster 要是数组");
        assert_eq!(
            desk.len(),
            WB_SPECS.len(),
            "deskOnlyRoster 与 WB_SPECS 颗数分家（改一边不改另一边＝这格红）"
        );
        assert_eq!(
            writable_count(),
            roster.len() + desk.len(),
            "桌面写面名册与夹具的颗数差一颗＝那颗又隐身了（或多一颗没人管）"
        );
        for k in roster {
            let key = k.as_str().expect("roster 每颗都得是字符串");
            assert!(
                write_kind(key).is_some(),
                "{key} 在夹具名册里而桌面⛔ 管得到"
            );
        }
        for k in desk {
            let key = k.as_str().expect("deskOnlyRoster 每颗都得是字符串");
            assert!(
                matches!(write_target(key), Some(WriteTarget::Workbench(_))),
                "{key} 该走 Workbench 落点而没有"
            );
        }
        let mut pinned_ok = 0usize;
        let mut pinned_err = 0usize;
        for c in fx["cases"].as_array().expect("cases 要是数组") {
            let name = c["name"].as_str().unwrap_or("").to_string();
            let got = validate_setting(c["key"].as_str().unwrap(), &c["value"]);
            if c["ok"].as_bool().unwrap() {
                // `normText` 那一列才量得到"16.0 折成 16"：`norm` 两边都是同一颗 f64，比数⛔ 见分岔
                let norm = got.unwrap_or_else(|e| panic!("{name}：该收而拒了 {e}"));
                assert_eq!(
                    serde_json::to_string(&norm).unwrap(),
                    c["normText"].as_str().unwrap(),
                    "{name}"
                );
                pinned_ok += 1;
            } else {
                let msg = got.unwrap_err();
                let why = c["why"].as_str().unwrap();
                if why == "unknown" {
                    assert!(msg.contains("没这颗键"), "{name} → {msg}");
                } else {
                    assert!(
                        msg.contains(&format!("（{why}）")),
                        "{name} 的小码没带上：{msg}"
                    );
                }
                pinned_err += 1;
            }
        }
        // 工作台族逐案（桌面独有 ⇒ 只在这翼跑；TS 翼的钉＝「扩展壳名册⛔ 收」那颗负钉）
        for c in fx["deskOnlyCases"]
            .as_array()
            .expect("deskOnlyCases 要是数组")
        {
            let name = c["name"].as_str().unwrap_or("").to_string();
            let got = validate_setting(c["key"].as_str().unwrap(), &c["value"]);
            if c["ok"].as_bool().unwrap() {
                let norm = got.unwrap_or_else(|e| panic!("{name}：该收而拒了 {e}"));
                assert_eq!(
                    serde_json::to_string(&norm).unwrap(),
                    c["normText"].as_str().unwrap(),
                    "{name}"
                );
                pinned_ok += 1;
            } else {
                let msg = got.unwrap_err();
                let why = c["why"].as_str().unwrap();
                assert!(
                    msg.contains(&format!("（{why}）")),
                    "{name} 的小码没带上：{msg}"
                );
                pinned_err += 1;
            }
        }
        assert!(pinned_ok >= 6, "收下那一维只钉了 {pinned_ok} 案＝半聋");
        assert!(pinned_err >= 6, "拒掉那一维只钉了 {pinned_err} 案＝半聋");
    }

    /// KNOWN_ISSUES 二-11 收口（2026-11-08）：工作台族 Leaf 通道的**落点纪律**——顶层平名（VS Code 自家
    /// 形状）：保形改在册那颗／⛔ 造 `verilogViz.` 前缀影子／⛔ 碰别人的嵌套对象（VS Code ⛔ 读嵌套＝惰性
    /// 影子，动了＝替别人记账）／缺档建最小档（平名）／写完回读自检（读不回＝整枪白干当场红）。
    #[test]
    fn workbench_leaf_keys_land_as_bare_top_level_and_stay_off_the_vv_shadow() {
        let root = std::env::temp_dir().join(format!("vv-wb-leaf-{}-a", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(root.join(".vscode/settings.json"),
            "{\n  // 用户注释别动\n  \"editor.fontSize\": 12,\n  \"editor\": { \"fontSize\": 99 },\n  \"verilogViz.sandbox.gridSize\": 24\n}\n").unwrap();
        update_settings_file(&root, "editor.fontSize", &json!(20)).unwrap();
        let text = fs::read_to_string(root.join(".vscode/settings.json")).unwrap();
        assert!(text.contains("// 用户注释别动"), "注释被抹: {text}");
        assert!(
            text.contains("\"editor\": { \"fontSize\": 99 }"),
            "别人的嵌套对象被碰: {text}"
        );
        assert!(
            text.contains("\"editor.fontSize\": 20"),
            "在册那颗没改到: {text}"
        );
        assert!(
            !text.contains("verilogViz.editor.fontSize"),
            "造了前缀影子: {text}"
        );
        assert!(
            text.contains("\"verilogViz.sandbox.gridSize\": 24"),
            "折叠族躺枪: {text}"
        );
        // 缺键＝插入顶层平名（⛔ 前缀）；缺档＝最小档平名
        update_settings_file(&root, "files.autoSave", &json!("afterDelay")).unwrap();
        let text2 = fs::read_to_string(root.join(".vscode/settings.json")).unwrap();
        assert!(
            text2.contains("\"files.autoSave\": \"afterDelay\""),
            "{text2}"
        );
        assert!(!text2.contains("verilogViz.files"), "{text2}");
        let root2 = std::env::temp_dir().join(format!("vv-wb-leaf-{}-b", std::process::id()));
        let _ = fs::remove_dir_all(&root2);
        update_settings_file(&root2, "editor.tabSize", &json!(2)).unwrap();
        let text3 = fs::read_to_string(root2.join(".vscode/settings.json")).unwrap();
        assert!(text3.contains("\"editor.tabSize\": 2"), "{text3}");
        assert!(!text3.contains("verilogViz"), "{text3}");
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
    }

    /// R236／#171・那颗"只写不折"的键**写在哪**必须由读者定：`raw_language` 一函数三处问（读它／找跨度／写回自检）。
    /// 四种下落逐颗量：容器内在场（改容器那颗・别处那颗⛔ 动）・只有点分平名・两处都不在场（插平名）・
    /// 顶层裸 `language`（那颗⛔ 我们的——⛔ 动它，也⛔ 把它当成"这颗设置已在场"）。
    #[test]
    fn the_language_key_lands_where_its_reader_looks() {
        let parsed = |s: &str| serde_json::from_str::<Value>(&strip_jsonc(s)).unwrap();
        // ① 两处都在场：读者先问容器 ⇒ 写也要改容器那颗（写成平名＝被容器那颗影着，"改了而⛔ 生效"）
        let both = r#"{ "verilogViz": { "language": "en" }, "verilogViz.language": "auto" }"#;
        let next = splice_setting_text(both, "language", &json!("zh-CN")).unwrap();
        verify_spliced(&next, "language", &json!("zh-CN")).unwrap();
        assert_eq!(raw_language(&parsed(&next)), Some("zh-CN"));
        assert!(
            next.contains("\"auto\""),
            "别处那颗平名被顺手改了＝一次写入动了两处（⛔）"
        );
        // ② 只有点分平名（真 VS Code 写的那种）：就地改它
        let flat = r#"{ "verilogViz.language": "en", "editor.fontSize": 14 }"#;
        let next = splice_setting_text(flat, "language", &json!("auto")).unwrap();
        verify_spliced(&next, "language", &json!("auto")).unwrap();
        assert!(
            next.contains("\"editor.fontSize\": 14"),
            "保形：邻座那颗⛔ 我们的设置也不能动"
        );
        // ③ 都不在场：插顶层平名（读者认这一形），⛔ 插成裸 `language`
        let bare = r#"{ "language": "en" }"#;
        let next = splice_setting_text(bare, "language", &json!("zh-CN")).unwrap();
        verify_spliced(&next, "language", &json!("zh-CN")).unwrap();
        assert!(
            next.contains("\"verilogViz.language\": \"zh-CN\""),
            "插进去的那颗读者读不到：{next}"
        );
        assert!(
            raw_language(&json!({ "language": "en" })).is_none(),
            "顶层裸那颗⛔ 归我们——认了它就是抢别人的键"
        );
        // ④ 折叠名册那颗照旧走「域→叶」：回归臂（本批改了找跨度的函数，⛔ 只验新那支）
        let nested = r#"{ "verilogViz": { "sandbox": { "gridSize": 16 } } }"#;
        let next = splice_setting_text(nested, "sandbox.gridSize", &json!(32)).unwrap();
        verify_spliced(&next, "sandbox.gridSize", &json!(32)).unwrap();
        assert!(
            next.contains("\"gridSize\": 32"),
            "真嵌套那颗没改到：{next}"
        );
    }

    /// R236／#171・那句拒单的颗数**由名册算**：旧那句在两壳＋契约＋英文表各手打一遍名册的颗数，
    /// 名册加一颗＝四处一起谎（而谎的那一处正好是用户唯一会读的那一处）。
    #[test]
    fn the_write_roster_count_in_that_sentence_is_computed() {
        let prod = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap_or("");
        let typed = concat!("15 ", "颗名册");
        assert!(
            !prod.contains(typed),
            "生产域又手打那颗数＝名册一变那句就谎"
        );
        assert!(
            prod.contains(concat!("名册（现 {} 颗）外的名字不能写")),
            "那句⛔ 接名册：{prod}"
        );
        let msg = validate_setting("langauge", &json!("en")).expect_err("拼错的那颗该被拒");
        assert!(
            msg.contains(&format!("名册（现 {} 颗）", writable_count())),
            "句里的数≠名册：{msg}"
        );
    }

    /// R199／#116・`getConfig` 真读盘那一格：工程里那份 `.vscode/settings.json` 写的东西要生效，
    /// 越界的要回落并把名字交出去，拼错的键也要点名（⛔ 让用户以为改了）。
    #[test]
    fn get_config_reads_the_project_settings_file() {
        let root =
            std::env::temp_dir().join(format!("vv-cfg-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(
            root.join(".vscode").join("settings.json"),
            r#"{"verilogViz":{"compile.topModule":"top_x","sandbox.gridSize":999,"sandbox.showGrid":false,"bindings.gridSise":2}}"#,
        ).unwrap();
        let cfg = get_config(&root);
        assert_eq!(cfg["compile"]["topModule"], "top_x");
        assert_eq!(cfg["sandbox"]["showGrid"], false);
        assert_eq!(
            cfg["sandbox"]["gridSize"], 16,
            "越上限的 999 该回落默认（旧版连这颗都不读）"
        );
        assert_eq!(cfg["sourceKind"], "project-file");
        assert_eq!(cfg["sourcePath"], ".vscode/settings.json");
        let ig = cfg["ignored"].as_array().expect("ignored 要是数组");
        assert_eq!(ig.len(), 2, "两颗没认的都要点名：{:?}", ig);
        assert_eq!(ig[0]["key"], "bindings.gridSise"); // 排序后 b < s
        assert_eq!(ig[0]["why"], "unknown");
        assert_eq!(ig[1]["key"], "sandbox.gridSize");
        assert_eq!(ig[1]["why"], "range");
        let _ = fs::remove_dir_all(&root);
    }

    /// R200／#154：同一份 `.vscode/settings.json`，**编辑器可能落的三种形状**桌面都要认。
    /// 为什么单独立一颗：`shared/hostConfigFixtures.json` 那 21+6 案喂的是折叠主人本身，
    /// 而本批真正的缺陷住在**调用方**——旧 `get_config` 先 `v.get("verilogViz")` 剥一层，
    /// 于是真 VS Code 写的整颗点分平名（②）与人手写的真嵌套（③）在桌面整族读不到，扩展壳却照生效。
    #[test]
    fn get_config_reads_every_shape_an_editor_writes() {
        for (shape, body, want_key, want) in [
            (
                "②整颗点分平名（真 VS Code 落的那种）",
                r#"{"verilogViz.sandbox.gridSize": 32}"#,
                "gridSize",
                json!(32),
            ),
            (
                "③真嵌套（人手写常见）",
                r#"{"verilogViz": {"sandbox": {"gridSize": 32}}}"#,
                "gridSize",
                json!(32),
            ),
            (
                "④子对象里点分相对名（本仓历史形状）",
                r#"{"verilogViz": {"sandbox.gridSize": 32}}"#,
                "gridSize",
                json!(32),
            ),
            (
                "①相对名（调用方已剥一层的老形状，⛔ 因放宽而丢）",
                r#"{"sandbox.gridSize": 32}"#,
                "gridSize",
                json!(32),
            ),
        ] {
            let root = std::env::temp_dir().join(format!(
                "vv-shape-{}-{}",
                std::process::id(),
                trace_id()
            ));
            fs::create_dir_all(root.join(".vscode")).unwrap();
            fs::write(root.join(".vscode").join("settings.json"), body).unwrap();
            let cfg = get_config(&root);
            assert_eq!(
                cfg["sandbox"][want_key], want,
                "{} 那颗没生效：{}",
                shape, body
            );
            assert_eq!(
                cfg["sourceKind"], "project-file",
                "{} 那份档在场却报了不在场",
                shape
            );
            let _ = fs::remove_dir_all(&root);
        }
        // 平名那颗拼错也要点名（顶层扫描看得到它）——而 `verilogViz` 本身⛔ 算"没认的键"
        let root = std::env::temp_dir().join(format!(
            "vv-shape-unk-{}-{}",
            std::process::id(),
            trace_id()
        ));
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(
            root.join(".vscode").join("settings.json"),
            r#"{"verilogViz.bindings.gridSise": 2, "editor.fontSize": 14}"#,
        )
        .unwrap();
        let ig = get_config(&root)["ignored"].clone();
        assert!(
            ig.as_array()
                .map(|a| a
                    .iter()
                    .any(|x| x["key"] == "bindings.gridSise" && x["why"] == "unknown"))
                .unwrap_or(false),
            "平名那族里的打字错误没被点名：{:?}",
            ig
        );
        assert!(
            !ig.as_array()
                .map(|a| a.iter().any(|x| x["key"] == "verilogViz"))
                .unwrap_or(false),
            "`verilogViz` 是容器，不是颗没认的键"
        );
        assert!(
            !ig.as_array()
                .map(|a| a.iter().any(|x| x["key"] == "editor.fontSize"))
                .unwrap_or(false),
            "⛔ 属于这四域的键⛔ 归这张表管"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R199／#116・读不到与读不成是两张脸，都得说：缺档＝"用默认"，语法坏＝"那份文件读不成"＋原因。
    /// ⛔ 一律静默退回默认——那等于把"你没配"与"你配了而我没读进去"糊成同一句话。
    #[test]
    fn get_config_says_where_its_values_came_from() {
        let root =
            std::env::temp_dir().join(format!("vv-cfg2-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        let absent = get_config(&root);
        assert_eq!(
            absent["sourceKind"], "defaults",
            "工程里没那份文件要如实说，⛔ 装作读到"
        );
        assert!(absent["sourcePath"].is_null(), "缺档⛔ 报一颗路径");
        assert_eq!(absent["sandbox"]["gridSize"], 16);
        fs::create_dir_all(root.join(".vscode")).unwrap();
        // ⚠ 这颗夹具⛔ 再用"带注释"的那份当"读不成"（R200／#147 起注释是**合法**形状，那样红绿都证不了东西）：
        // 现在喂的是真坏 JSON——括号没关，折不出任何值。
        fs::write(
            root.join(".vscode").join("settings.json"),
            "{ \"verilogViz\": { \"sandbox.showGrid\": ",
        )
        .unwrap();
        let broken = get_config(&root);
        assert_eq!(broken["sourceKind"], "unreadable");
        assert!(!broken["sourceError"].is_null(), "读不成的那句原因要交出去");
        assert_eq!(
            broken["sandbox"]["gridSize"], 16,
            "读不成时照旧交回一份能用的默认档（⛔ 炸掉主业）"
        );
        // 跨行的块注释⛔ 能把报错的行号折掉：那句 `expected value at line N` 是用户去看哪一行的唯一线索。
        // 这颗夹具里坏的东西在**原档第 4 行**（注释占 2~4 行），所以断言行号＝4；把注释整段折成一行空格会报 2。
        fs::write(
            root.join(".vscode").join("settings.json"),
            "{\n/* 一\n   二\n   三 */ broken\n}\n",
        )
        .unwrap();
        let shifted = get_config(&root);
        assert_eq!(shifted["sourceKind"], "unreadable");
        let msg = shifted["sourceError"].as_str().unwrap_or("").to_string();
        assert!(
            msg.contains("line 4"),
            "报错要说中它自己的行号（跨行注释⛔ 把它前移）：实际那句 = {:?}",
            msg
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R200／#147：`.vscode/settings.json` 的格式主人是**编辑器**——VS Code 允许注释、尾逗号，还会带 BOM。
    /// 这颗档此前用严格 JSON 读：一句注释就把 15 颗设置整份折回默认，而扩展壳照生效＝同一工程两套真值。
    /// 三格各钉一头：注释／尾逗号／BOM 都要**生效**，`"http://…"` 里那两颗 `/` 必须**原样交回**（咬穿字符串的修法在这里会露脸）。
    #[test]
    fn settings_json_with_editor_comments_still_takes_effect() {
        let root =
            std::env::temp_dir().join(format!("vv-cfg3-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(
            root.join(".vscode").join("settings.json"),
            "\u{feff}// 我这台的默认（编辑器会留这行）\n{\n  \"verilogViz\": { /* 块注释 */\n    \"compile.topModule\": \"top_a\", // 行尾注释\n    \"sandbox.showGrid\": false\n  },\n  \"editor.tabSize\": 4,\n}\n",
        ).unwrap();
        let cfg = get_config(&root);
        assert_eq!(
            cfg["sourceKind"], "project-file",
            "带注释的这份该读到，而不是折回默认：{:?}",
            cfg["sourceError"]
        );
        assert_eq!(cfg["compile"]["topModule"], "top_a");
        assert_eq!(cfg["sandbox"]["showGrid"], false);
        // 正件：注释剥完还得是一颗能读的档；`//` 落在字符串里时⛔ 被当注释咬。
        fs::write(
            root.join(".vscode").join("settings.json"),
            "{ \"verilogViz\": { \"compile.topModule\": \"a//b\" } }\n",
        )
        .unwrap();
        assert_eq!(
            get_config(&root)["compile"]["topModule"],
            "a//b",
            "字符串里的 `//` 是正文而⛔ 注释"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R262／#158・JSONC 折法的成对判据（Rust 半颗）：与 `tests/unit/jsonc.test.ts` 吃**同一张**
    /// `shared/jsoncFixtures.json`。原件＝桌面按严格 JSON 读那颗编辑器拥有的档（#147）；扩展壳现在也读那份档的
    /// 原文（`ignored` 里 `why:'unknown'` 那一档要靠它），两边各写一套＝同一份工程两张脸，所以逐案比三颗：
    /// strip 的整串、折完能不能被自家解析器收下、以及换行颗数（那句 `line N` 的线索）。
    #[test]
    fn jsonc_matches_shared_fixtures() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/jsoncFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/jsoncFixtures.json（改路径要同步改这里）");
        let fx: Value = serde_json::from_str(&raw).expect("jsoncFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 要是数组");
        assert!(cases.len() >= 15, "夹具档只剩 {} 案＝尺聋", cases.len());
        let mut unparseable = 0usize;
        for c in cases {
            let name = c["name"].as_str().unwrap_or("").to_string();
            let src = c["src"].as_str().unwrap_or("");
            let got = strip_jsonc(src);
            assert_eq!(
                got,
                c["strip"].as_str().unwrap_or(""),
                "{} 的 strip 与夹具不等",
                name
            );
            let ok = serde_json::from_str::<Value>(&got).is_ok();
            assert_eq!(
                ok,
                c["jsonOk"].as_bool().unwrap_or(false),
                "{} 的解析下落与夹具不等",
                name
            );
            if !ok {
                unparseable += 1;
            }
            assert_eq!(
                got.matches('\n').count(),
                src.matches('\n').count(),
                "{} 动了换行＝报错行号会漂",
                name
            );
        }
        assert!(unparseable >= 1, "全是收得下的案＝那颗 jsonOk 列没有对照");
    }

    /// R262／#158・整份是注释／一个字都没写＝用户**没写东西**，⛔ 是"读不成"：旧形状让 serde 去解一颗空串，
    /// 屏幕上那句 `expected value at line 1 column 1` 是替用户编的坏消息（TS 那侧同一条规矩＝`parseJsonc` 的 `empty` 臂）。
    /// ⚠ 这颗夹具⛔ 换成"括号没关"那份——那是真坏档，`get_config_says_where_its_values_came_from` 已经钉过。
    #[test]
    fn a_settings_file_of_only_comments_is_not_read_as_broken() {
        let root =
            std::env::temp_dir().join(format!("vv-cmt-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(root.join(".vscode")).unwrap();
        for body in ["// 只有这句说明\n/* 还有这块 */\n", "", "   \n\t\n"] {
            fs::write(root.join(".vscode").join("settings.json"), body).unwrap();
            let cfg = get_config(&root);
            assert_eq!(
                cfg["sourceKind"], "project-file",
                "那份档在场而里面没写东西：{:?}",
                cfg["sourceError"]
            );
            assert!(
                cfg["sourceError"].is_null(),
                "没写东西⛔ 报「读不成」：{:?}",
                cfg["sourceError"]
            );
            assert_eq!(cfg["sandbox"]["gridSize"], 16, "没写东西＝照默认走");
            assert_eq!(
                cfg["ignored"].as_array().map(|a| a.len()),
                Some(0),
                "空档里点不出名：{:?}",
                cfg["ignored"]
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    /// R262／#158・住在 `verilogViz` 那族里而⛔ 挂域名那一层的颗颗现在也点得出名（从前只认「域名.键名」那一层深度＝
    /// 人手漏掉域名那一歪在两壳都静默，而那一歪正是"改了没生效"最常见的一颗）。
    /// 三头各钉一颗：容器里的裸名／顶层带前缀的裸名／`language` 免检（只写不折而真有读者，报它＝屏幕上一句假话）。
    #[test]
    fn get_config_names_keys_that_skipped_the_domain_level() {
        let root =
            std::env::temp_dir().join(format!("vv-ns-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(
            root.join(".vscode").join("settings.json"),
            r#"{"verilogViz": {"gridSise": 2, "language": "zh-CN"}, "verilogViz.showGrid": true}"#,
        )
        .unwrap();
        let cfg = get_config(&root);
        let keys: Vec<String> = cfg["ignored"]
            .as_array()
            .map(|a| {
                a.iter()
                    .map(|x| x["key"].as_str().unwrap_or("").to_string())
                    .collect()
            })
            .unwrap_or_default();
        assert_eq!(
            keys,
            vec!["gridSise".to_string(), "showGrid".to_string()],
            "那颗档里没认的键点名点歪了：{:?}",
            cfg["ignored"]
        );
        assert!(cfg["ignored"]
            .as_array()
            .map(|a| a.iter().all(|x| x["why"] == "unknown"))
            .unwrap_or(false));
        assert_eq!(
            cfg["languageRaw"], "zh-CN",
            "那颗免检的键⛔ 等于不读（`ignored` 免检而值照旧要说得出）"
        );
        // R263／#158 余下半：域名容器**再往里**那一层（人手写真嵌套时最容易打歪的一层）从前两壳都静默。
        fs::write(
            root.join(".vscode").join("settings.json"),
            r#"{"verilogViz": {"sandbox": {"showGrid": false, "gridSise": 2}}}"#,
        )
        .unwrap();
        let nested = get_config(&root);
        assert_eq!(
            nested["sandbox"]["showGrid"], false,
            "那颗真嵌套的值该照常生效（点名⛔ 牵连同域那颗）"
        );
        assert_eq!(
            nested["ignored"],
            json!([{ "key": "sandbox.gridSise", "why": "unknown" }]),
            "报出来的相对名要带域名＝面板上看到的那颗名，不是裸字段名"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R203/#155・写前验证：拼错键＝NOT_FOUND；类型/名单/上下限＝VALUE_REJECTED（⛔ 写进去再靠 ignored 念）。
    #[test]
    fn validate_setting_refuses_before_writing() {
        assert!(
            validate_setting("sandbox.gridSise", &json!(8))
                .unwrap_err()
                .contains("[API_NOT_FOUND]"),
            "拼错的键要拒（写进去就是一颗没人读的死键）"
        );
        assert!(validate_setting("sandbox.gridSize", &json!(true))
            .unwrap_err()
            .contains("[API_VALUE_REJECTED]"));
        assert!(
            validate_setting("sandbox.gridSize", &json!(999))
                .unwrap_err()
                .contains("[API_VALUE_REJECTED]"),
            "越上限要拒"
        );
        assert!(
            validate_setting("sandbox.wireStyle", &json!("fancy"))
                .unwrap_err()
                .contains("[API_VALUE_REJECTED]"),
            "名单外要拒"
        );
        assert!(
            validate_setting("sandbox.defaultBits", &json!(3))
                .unwrap_err()
                .contains("[API_VALUE_REJECTED]"),
            "数字名单外（3 不在 1/2/4/8/16）要拒"
        );
        assert_eq!(
            validate_setting("sandbox.gridSize", &json!(32.0)).unwrap(),
            json!(32),
            "数字折整颗（16.0 写 16，与折叠交回同形）"
        );
        assert_eq!(
            validate_setting("compile.topModule", &json!("")).unwrap(),
            json!(""),
            "空串合法（blankMeansUnset：写空＝没说，两壳同语义）"
        );
        assert_eq!(
            validate_setting("agent.backend", &json!("claude")).unwrap(),
            json!("claude")
        );
    }

    /// R203/#155・保形编辑：四种在场的形状各改**它自己**那一颗（① 优先——正在生效的那颗），
    /// 注释/BOM/别颗设置一字不动；都不在场才插平名形。
    #[test]
    fn splice_updates_the_shape_that_is_live() {
        for (shape, body) in [
            ("①相对名", "{\"sandbox.gridSize\": 16}"),
            (
                "②平名（真 VS Code 写的）",
                "{\"verilogViz.sandbox.gridSize\": 16}",
            ),
            (
                "③verilogViz 内相对平名",
                "{\"verilogViz\": {\"sandbox.gridSize\": 16}}",
            ),
            (
                "④真嵌套",
                "{\"verilogViz\": {\"sandbox\": {\"gridSize\": 16}}}",
            ),
        ] {
            let out = splice_setting_text(body, "sandbox.gridSize", &json!(32)).expect(shape);
            let cfg = get_config_from_str(&out);
            assert_eq!(
                cfg["sandbox"]["gridSize"], 32,
                "{shape}：改完读不回＝改错了地方：{out}"
            );
        }
        // ①与②同时在场：折叠读①，改也要改①——②留着旧值＝下一发 getConfig 还是旧数（写成了没生效的第一现场）。
        let both = "{\"sandbox.gridSize\": 16, \"verilogViz.sandbox.gridSize\": 8}";
        let out = splice_setting_text(both, "sandbox.gridSize", &json!(32)).unwrap();
        assert!(
            out.contains("\"sandbox.gridSize\": 32"),
            "要改正在生效的①：{out}"
        );
        assert!(
            out.contains("\"verilogViz.sandbox.gridSize\": 8"),
            "②不该被顺手抹：{out}"
        );
        assert_eq!(get_config_from_str(&out)["sandbox"]["gridSize"], 32);
    }

    /// R203/#155・保形编辑的正件：编辑器写的那份（注释/尾逗号/BOM/CRLF）只动那一颗值，其余逐字保留。
    #[test]
    fn splice_preserves_editor_formatting() {
        let src = "\u{feff}// 我这台的默认\r\n{\r\n  // 网格\r\n  \"verilogViz.sandbox.gridSize\": 16, /* 行内 */\r\n  \"editor.fontSize\": 14,\r\n}\r\n";
        let out = splice_setting_text(src, "sandbox.gridSize", &json!(32)).unwrap();
        assert!(out.starts_with('\u{feff}'), "BOM 要留");
        assert!(out.contains("// 我这台的默认\r\n"), "首行注释要留");
        assert!(
            out.contains("\"verilogViz.sandbox.gridSize\": 32, /* 行内 */"),
            "行内注释跟着原位：{out}"
        );
        assert!(out.contains("\"editor.fontSize\": 14,"), "别颗设置一字不动");
        assert!(out.contains("\r\n"), "CRLF 要留");
        // 都不在场＝插平名形（换行风格跟随插入行本身，原行不动）。
        let out2 = splice_setting_text("{\"editor.fontSize\": 14}", "sandbox.gridSize", &json!(32))
            .unwrap();
        assert!(
            out2.contains("\"verilogViz.sandbox.gridSize\": 32"),
            "{out2}"
        );
        assert!(out2.trim_end().ends_with('}'), "原档的收尾要在：{out2}");
        assert_eq!(get_config_from_str(&out2)["sandbox"]["gridSize"], 32);
    }

    /// R203/#155・文件级两档：缺档建最小档（sourceKind 从 defaults 变 project-file）；坏档拒写且一字不动。
    #[test]
    fn update_settings_file_creates_or_refuses() {
        let root =
            std::env::temp_dir().join(format!("vv-updcfg-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        update_settings_file(&root, "sandbox.gridSize", &json!(24)).unwrap();
        let cfg = get_config(&root);
        assert_eq!(cfg["sandbox"]["gridSize"], 24);
        assert_eq!(cfg["sourceKind"], "project-file", "建了档就要说得出处");
        let raw = fs::read_to_string(root.join(".vscode").join("settings.json")).unwrap();
        assert_eq!(
            raw, "{\n  \"verilogViz.sandbox.gridSize\": 24\n}\n",
            "缺档建的是最小档"
        );
        // 坏档：拒写，盘上一字不动（⛔ 覆盖＝用户的注释与别的设置一起没）。
        fs::write(root.join(".vscode").join("settings.json"), "{ broken").unwrap();
        let err = update_settings_file(&root, "sandbox.gridSize", &json!(32)).unwrap_err();
        assert!(
            err.contains("[API_BAD_REQUEST]"),
            "拒单要说'读不成先修好'：{err}"
        );
        assert_eq!(
            fs::read_to_string(root.join(".vscode").join("settings.json")).unwrap(),
            "{ broken"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 折叠读数的小工装（上面三格共用）：从原文直接折，⛔ 为读数再落一次盘。
    fn get_config_from_str(text: &str) -> Value {
        let v = serde_json::from_str::<Value>(&strip_jsonc(text.trim_start_matches('\u{feff}')))
            .expect("改完的档要解析得动");
        fold_vv_settings(&v).0
    }

    /// R192・两壳**同一条**路径纪律的成对判据：同一张 `shared/pathFixtures.json`，
    /// vitest 那侧喂扩展壳 `projectStore.sanitizeRel`，这颗喂桌面壳 `api_rel`。
    /// 为什么必须同一张表：这颗缺陷的形状就是"两壳各自实现、各自测自己的、两边都绿"（§4#19/#23 同族）。
    /// N8（zcode-found 02 号档·两角收口）专属钉：保留设备名（含带扩展名边界）与段内冒号两形
    /// 都拒；正向防误伤（`counter.v`/`.vscode/settings.json`/`com1 ports.v` 这类正当名照过）。
    #[test]
    fn api_rel_rejects_windows_reserved_names_and_ads_colon() {
        for bad in [
            "NUL",
            "NUL.txt",
            "con",
            ".git/COM1",
            "sub/Aux.bat",
            "top.v:ads",
        ] {
            let e = api_rel(bad).unwrap_err();
            assert!(
                e.contains("保留设备名") || e.contains("备用数据流"),
                "坏形状 {bad:?} 没被 N8 闸拦：{e}"
            );
        }
        for good in [
            "counter.v",
            ".vscode/settings.json",
            "com1 ports.v",
            "sub/connector.v",
        ] {
            assert!(
                api_rel(good).is_ok(),
                "正当名 {good:?} 被误拦（N8 闸过宽＝误伤正当名）"
            );
        }
    }

    #[test]
    fn api_rel_matches_shared_fixtures() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/pathFixtures.json");
        let raw = fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("夹具读不到：{}（{e}）", path.display()));
        let fx: Value = serde_json::from_str(&raw).expect("pathFixtures.json 未必是合法 json");
        let cases = fx
            .get("cases")
            .and_then(|v| v.as_array())
            .expect("夹具缺 cases 族");
        assert!(
            cases.len() >= 8,
            "夹具只有 {} 颗 case（尺静默空跑）",
            cases.len()
        );
        let mut refused = 0;
        for c in cases {
            let i = c.get("in").and_then(|v| v.as_str()).expect("case ⛔ in");
            match c.get("ok").and_then(|v| v.as_str()) {
                Some(want) => assert_eq!(
                    api_rel(i).as_deref(),
                    Ok(want),
                    "合法形状 {i:?} 被改成了别的：{:?}",
                    api_rel(i)
                ),
                None => {
                    assert!(
                        c.get("refuse").is_some(),
                        "case {i:?} 既没写 ok 也没写 refuse＝夹具自己坏了"
                    );
                    refused += 1;
                    let e = api_rel(i).unwrap_err();
                    assert!(
                        e.starts_with("[API_BAD_ARGS]"),
                        "坏形状 {i:?} 交回的不是带码拒单：{e}"
                    );
                }
            }
        }
        assert!(
            refused >= 5,
            "夹具里 refuse 族只有 {refused} 颗＝坏形状覆盖面不够"
        );
    }

    #[test]
    fn real_fixture_scan_separates_the_two_domains() {
        let files = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("test_files");
        if !files.is_dir() {
            // 夹具挪走＝这条臂⛔ 再量任何东西，但它必须**喊**（静默 skip＝闸门瞎了而屏上全绿）
            panic!(
                "真夹具目录缺席：{}（listSources/scan_docs 这臂失去被测对象，改路径要同步改这里）",
                files.display()
            );
        }
        let (sources, src_total, src_truncated) = list_sources(&files);
        let (docs, doc_total, doc_truncated) = scan_docs(&files);
        // R172 顺手量到的一颗真数：本仓夹具⛔ 撞到帽（撞到了这两句就得跟着改口径）。
        assert!(
            !src_truncated && !doc_truncated,
            "夹具撞到帽＝首页那句\"只读出前 N 份\"要在闸门里演，改这里同时改闸门"
        );
        assert!(
            src_total >= sources.len() && doc_total >= docs.len(),
            "total 比列表还短＝那颗数是编的"
        );
        assert!(
            sources.contains(&"examples/alu_top.v".to_string()),
            "清单里该有 alu_top.v，实收：{sources:?}"
        );
        assert!(
            docs.contains(&"alu_top/adder.djs".to_string()),
            "文档清单里该有 adder.djs，实收：{docs:?}"
        );
        assert!(
            docs.iter().all(|d| d.ends_with(".djs")),
            "文档清单混进了非 .djs：{docs:?}"
        );
        assert!(
            sources
                .iter()
                .all(|s| VERILOG_EXT.iter().any(|e| s.ends_with(&format!(".{e}")))),
            "源码清单混进了域界外文件：{sources:?}"
        );
        assert!(
            !sources.iter().any(|s| s.ends_with(".djs")),
            "把电路文档当 Verilog 源码列出来＝桌面首页会出现点进⛔ 出图的卡"
        );
    }

    // ── R165 两壳报错形状：机读码要在**串首**，而信封里再给一份同源的码 ─────────────
    // 由来＝§4#18 现读：TS 侧每条抛串带 `[API_*]`（词表正本 toolRegistry.ts），Rust 侧 grep `API_` 0 命中
    // ⇒ 同一次失败两壳两种线索，按码分流的一方（画布／要自查的 agent）在桌面壳永远分不出来。
    #[test]
    fn failure_strings_carry_a_machine_readable_code() {
        assert_eq!(
            errf("BAD_ARGS", "readSource 缺 path"),
            "[API_BAD_ARGS] readSource 缺 path"
        );
        assert_eq!(
            err_code(&errf("TOO_LARGE", "正文太大")).as_deref(),
            Some("TOO_LARGE")
        );
        assert_eq!(
            unknown_method("nope"),
            "[API_NOT_REGISTERED] 未知方法: nope"
        );
        // 反件：没前缀的旧串要如实交回 None（⛔ 猜一颗码＝把"分不出"当"分得出"）
        assert_eq!(err_code("文档不存在: a.djs"), None);
        assert_eq!(err_code("[API_] 空码位"), None);
    }

    #[test]
    fn failure_envelope_emits_error_and_code_from_the_same_string() {
        let e = errf("NOT_FOUND", "源码不存在: a.v（os error 2）");
        let env = failure_envelope("req9", &e);
        assert_eq!(env["ok"], json!(false));
        assert_eq!(env["id"], json!("req9"));
        assert_eq!(env["error"], json!(e), "正文要原样给人读（前缀就在串首）");
        assert_eq!(env["code"], json!("NOT_FOUND"));
        for code in [
            "NOT_REGISTERED",
            "SURFACE_DENIED",
            "NOT_GRANTED",
            "NOT_APPROVED",
            "BAD_ARGS",
            "BAD_REQUEST",
            "NOT_FOUND",
            "TOO_LARGE",
            "IO_ERROR",
            "HANDLER_ERROR",
        ] {
            let response = failure_envelope("req-hint", &errf(code, "detail"));
            let hint = response["hint"].as_str().expect("拒单必须带 hint");
            assert!(!hint.is_empty(), "{code}: hint 不可为空");
            assert!(
                !hint.contains("sys.selfCheck") && !hint.contains("sys.describeTool"),
                "{code}: 不得指向桌面未实现的工具"
            );
        }
        // 反件：无前缀 ⇒ 信封里那颗键⛔ 出现（缺键是事实，造假一颗"UNKNOWN"就是第二真源）
        let bare = failure_envelope("req10", "没前缀的旧串");
        assert!(
            bare.get("code").is_none(),
            "无前缀却补了码＝凭空造出一颗分得出"
        );
    }

    /// R166：写面要交回**落点**。绑定表那一格的历史坏形状是"回 null 而谁也不知道写了哪张表"，
    /// 以及无名文档时 `root.join("").parent()` 折到工程根上一层＝在用户仓库外造文件。
    #[test]
    fn doc_table_points_at_its_own_layer_and_refuses_nameless_docs() {
        // 期望值全部由 `META_FILE` 拼出来（⛔ 在本档正文再打一遍字面量：
        // 下面那颗"唯一主人"尺会把它们数进去——本批第一跑就是这么红的）
        assert_eq!(
            doc_table_rel("top.djs").unwrap().as_deref(),
            Some(META_FILE)
        );
        assert_eq!(
            doc_table_rel("sub/top.djs").unwrap(),
            Some(format!("sub/{META_FILE}"))
        );
        assert_eq!(
            doc_table_rel("a/b/c/top.v").unwrap(),
            Some(format!("a/b/c/{META_FILE}"))
        );
        // 无名＝Ok(None)（调用方据此一颗字节不动；旧形状在这里写父目录）
        assert_eq!(doc_table_rel(""), Ok(None));
        // R192：越界形状现在**回 Err**，⛔ 再"摘掉 `..` 然后写进另一层"。
        // 旧的那颗测试把改写钉成了期望（`Some("etc/…")`）＝尺子在保护缺陷——本批把它倒过来。
        // "/"⛔ 无名文档，是颗坏形状 ⇒ Err（旧版靠"消毒成空串"把它当成无名，等于替用户决定"那就别写"）
        assert!(doc_table_rel("/").is_err());
        for bad in [
            "../x.djs",
            "a/../../b.djs",
            "C:/Windows/x.djs",
            "/etc/passwd.djs",
        ] {
            let e = doc_table_rel(bad).unwrap_err();
            assert!(
                e.starts_with("[API_BAD_ARGS]"),
                "{bad} 交回的不是带码拒单：{e}"
            );
        }
    }

    /// 表名只许有一颗主人：`META_FILE` 之外再出现一份字面量＝桌面壳改名后在同一份工程里读出一张空表
    /// （正本＝扩展壳 `sandboxFiles.META_FILE`，两壳逐字相等由漂移闸⑬钉）。
    /// ⚠ #208 批随迁：判定面＝**生产域**（旧形整档扫，把 test 域造场景的 `root.join(".verilogviz.json")`
    /// 也数进"第二真源"——test 构造不是散落的调用点；生产域切法复用本档 `rustProd` 同款 split 现形）。
    #[test]
    fn meta_file_name_has_exactly_one_owner_in_the_rust_shell() {
        let needle = format!("\"{META_FILE}\"");
        let prod = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap_or("")
            .to_string();
        let hits = prod
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .filter(|l| l.contains(&needle))
            .collect::<Vec<_>>();
        assert_eq!(
            hits.len(),
            1,
            "绑定表字面量生产域出现 {} 次（第二真源）：{:?}",
            hits.len(),
            hits
        );
        assert!(
            hits[0].contains("const META_FILE"),
            "唯一那颗必须是常量定义，而⛔ 散在调用点"
        );
    }

    /// R167b 的**成对判据**：Rust 判据层吃 `shared/bindingsFixtures.json`，vitest 那半颗吃同一份文件
    /// （`tests/unit/bindingsLayer.test.ts`）。两壳吐同一张表这件事从此⛔ 靠文档里那句"两个壳一致"。
    /// 夹具缺席／族内一颗都没有＝panic（⛔ 静默 skip＝这道闸瞎了而屏上全绿）。
    #[test]
    fn bindings_fixtures_are_the_same_table_on_both_shells() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/bindingsFixtures.json");
        let raw = fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("夹具读不到：{}（{e}）", path.display()));
        let fx: Value = serde_json::from_str(&raw).expect("bindingsFixtures.json 未必是合法 json");
        let as_map = |v: &Value| -> std::collections::BTreeMap<String, String> {
            v.as_object()
                .map(|m| m.iter().map(|(k, x)| (k.clone(), str_of(x))).collect())
                .unwrap_or_default()
        };

        let nz = fx
            .get("normalize")
            .and_then(|v| v.as_array())
            .expect("夹具缺 normalize 族");
        assert!(
            nz.len() >= 4,
            "normalize 族只有 {} 颗（尺静默空跑）",
            nz.len()
        );
        for c in nz {
            let i = c.get("in").and_then(|v| v.as_str()).unwrap();
            assert_eq!(
                normalize_part_name(i),
                c.get("out").and_then(|v| v.as_str()).unwrap(),
                "normalize 收到 {i:?}"
            );
        }

        let ws = fx
            .get("write")
            .and_then(|v| v.as_array())
            .expect("夹具缺 write 族");
        assert!(ws.len() >= 4, "write 族只有 {} 颗", ws.len());
        for c in ws {
            let got = doc_layer_write(
                &c["existing"].as_object().cloned().unwrap_or_default(),
                c["docRel"].as_str().unwrap(),
                &c["incoming"].as_object().cloned().unwrap_or_default(),
            );
            assert_eq!(
                as_map(&Value::Object(got)),
                as_map(&c["expected"]),
                "write 案 {:?}",
                c["name"]
            );
        }

        let folds = fx
            .get("fold")
            .and_then(|v| v.as_array())
            .expect("夹具缺 fold 族");
        assert!(folds.len() >= 4, "fold 族只有 {} 颗", folds.len());
        for c in folds {
            let mut merged = c["seed"].as_object().cloned().unwrap_or_default();
            layer_fold(
                &mut merged,
                c["dir"].as_str().unwrap(),
                &c["layer"].as_object().cloned().unwrap_or_default(),
            );
            assert_eq!(
                as_map(&Value::Object(merged)),
                as_map(&c["expected"]),
                "fold 案 {:?}",
                c["name"]
            );
        }

        // R169：「写全配置」的落表计划——桌面壳那颗按钮此前⛔ 有实现（op 落 Other，按下去一个字都不出现），
        // 现在它与扩展壳吃同一份夹具；颗数与**顺序**都算（JS Map 插入序＝落表序，Rust 侧靠 Vec 保序）。
        let cps = fx
            .get("complete")
            .and_then(|v| v.as_array())
            .expect("夹具缺 complete 族");
        assert!(
            cps.len() >= 5,
            "complete 族只有 {} 颗（尺静默空跑）",
            cps.len()
        );
        for c in cps {
            let mut recorded: std::collections::HashMap<String, Vec<String>> =
                std::collections::HashMap::new();
            for r in c["recorded"].as_array().unwrap_or(&vec![]).iter() {
                recorded.insert(
                    r["ctx"].as_str().unwrap_or("").to_string(),
                    r["keys"]
                        .as_array()
                        .cloned()
                        .unwrap_or_default()
                        .iter()
                        .map(str_of)
                        .collect(),
                );
            }
            let hits = c["hits"].as_array().cloned().unwrap_or_default();
            let plan = complete_plan(c["docRel"].as_str().unwrap(), &hits, &|ctx, inst| {
                let keys = recorded.get(ctx).map(|v| v.as_slice()).unwrap_or_default();
                keys.iter().any(|k| k == &format!("{ctx}{KEY_SEP}{inst}"))
                    || keys.iter().any(|k| k == inst)
            });
            let got: Vec<Value> = plan
                .iter()
                .map(|(k, v)| json!({ "key": k, "value": v }))
                .collect();
            assert_eq!(
                got,
                *c["expected"].as_array().unwrap(),
                "complete 案 {:?}",
                c["name"]
            );
        }

        // H2（账本卷七十九）：hits 单颗形状判据的成对臂——hitShape 族（shape_hit/shapeHit 两壳各吃
        // 一遍，拒案断 field+face、收案断归一后的三键）。`$repeat`＝长串的生成形（'a'×513 那族手写必误数）。
        let hs = fx
            .get("hitShape")
            .and_then(|v| v.as_array())
            .expect("夹具缺 hitShape 族");
        assert!(
            hs.len() >= 13,
            "hitShape 族只有 {} 颗（尺静默空跑）",
            hs.len()
        );
        for c in hs {
            let raw = expand_repeat(c.get("hit").unwrap_or(&Value::Null));
            match shape_hit(&raw) {
                Ok((ctx, name, file)) => {
                    assert!(
                        c.get("ok").and_then(|v| v.as_bool()).unwrap_or(false),
                        "hitShape 案 {:?} 该拒却收了",
                        c["name"]
                    );
                    if let Some(exp) = c.get("expected").and_then(|v| v.as_object()) {
                        assert_eq!(
                            ctx,
                            exp.get("ctx").and_then(|v| v.as_str()).unwrap_or(""),
                            "hitShape 案 {:?} 的 ctx",
                            c["name"]
                        );
                        assert_eq!(
                            name,
                            exp.get("name").and_then(|v| v.as_str()).unwrap_or(""),
                            "hitShape 案 {:?} 的 name",
                            c["name"]
                        );
                        assert_eq!(
                            file,
                            exp.get("file").and_then(|v| v.as_str()).unwrap_or(""),
                            "hitShape 案 {:?} 的 file",
                            c["name"]
                        );
                    }
                }
                Err(r) => {
                    assert!(
                        !c.get("ok").and_then(|v| v.as_bool()).unwrap_or(true),
                        "hitShape 案 {:?} 该收却拒了（{}）",
                        c["name"],
                        r.why
                    );
                    assert_eq!(
                        r.field,
                        c["field"].as_str().unwrap(),
                        "hitShape 案 {:?} 的 field",
                        c["name"]
                    );
                    assert_eq!(
                        r.face,
                        c["face"].as_str().unwrap(),
                        "hitShape 案 {:?} 的 face",
                        c["name"]
                    );
                }
            }
        }

        // C1（账本卷八十）：撞键告警判据的成对臂——caseClash 族（两壳 find_case_clashes/findCaseClashes
        // 各吃同一份；撞案点名 [旧键,新键]，旧表自含双形撞进＝旧键位空串，无撞案＝空集）。
        let cc = fx
            .get("caseClash")
            .and_then(|v| v.as_array())
            .expect("夹具缺 caseClash 族");
        assert!(
            cc.len() >= 4,
            "caseClash 族只有 {} 颗（尺静默空跑）",
            cc.len()
        );
        for c in cc {
            let empty = serde_json::Map::new();
            let b = c["before"].as_object().unwrap_or(&empty);
            let a = c["after"].as_object().unwrap_or(&empty);
            let got: Vec<Value> = find_case_clashes(b, a)
                .into_iter()
                .map(|(o, n)| json!([o, n]))
                .collect();
            assert_eq!(
                got,
                *c["expect"].as_array().cloned().unwrap_or_default(),
                "caseClash 案 {:?}",
                c["name"]
            );
        }

        // M1（账本卷八十）：顶层键序主人的对拍臂——tableOrder 族喂 `table_text_key_order`
        // （vitest 半颗吃同一族过 `tableTextKeyOrder`）。
        let to = fx
            .get("tableOrder")
            .and_then(|v| v.as_array())
            .expect("夹具缺 tableOrder 族");
        assert!(
            to.len() >= 4,
            "tableOrder 族只有 {} 颗（尺静默空跑）",
            to.len()
        );
        for c in to {
            let keys: Vec<String> = c["keys"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap().to_string())
                .collect();
            let got: Vec<Value> = table_text_key_order(&keys)
                .into_iter()
                .map(Value::String)
                .collect();
            assert_eq!(
                got,
                *c["expect"].as_array().cloned().unwrap_or_default(),
                "tableOrder 案 {:?}",
                c["name"]
            );
        }
    }

    /// hitShape 夹具的 `$repeat` 生成形展开（{ctx,name,file} 三键里 `{"$repeat":[字,数]}` ⇒ 字×数）。
    fn expand_repeat(v: &Value) -> Value {
        let Some(o) = v.as_object() else {
            return v.clone();
        };
        let mut out = o.clone();
        for f in ["ctx", "name", "file"] {
            if let Some(rep) = out
                .get(f)
                .and_then(|x| x.get("$repeat"))
                .and_then(|r| r.as_array())
            {
                if let (Some(ch), Some(n)) = (
                    rep.first().and_then(|c| c.as_str()),
                    rep.get(1).and_then(|n| n.as_u64()),
                ) {
                    out.insert(f.into(), Value::String(ch.repeat(n as usize)));
                }
            }
        }
        Value::Object(out)
    }

    /// R171（任务 #86）的成对判据：`shared/scanFixtures.json` 三族（accept／order／tree）Rust 这半颗各走一遍。
    /// vitest 那半颗（`tests/unit/projectScan.test.ts`）吃**同一份文件**⇒ 改一边的遍历规则不改另一边，两档各红一头。
    /// tree 族铺真盘（`.tmpbuild/`，⛔ 系统盘：仪器产物跟着 D: 那颗硬约束走）走完即清。
    #[test]
    fn scan_rules_have_one_owner_across_shells() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/scanFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/scanFixtures.json（改路径要同步改这里）");
        let fx: Value = serde_json::from_str(&raw).expect("scanFixtures.json 未必是合法 json");

        let acc = fx
            .get("accept")
            .and_then(|v| v.as_array())
            .expect("夹具缺 accept 族");
        assert!(
            acc.len() >= 14,
            "accept 族只有 {} 颗（尺静默空跑）",
            acc.len()
        );
        for c in acc {
            let exts: Vec<&str> = c["exts"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            let rel = c["rel"].as_str().unwrap();
            assert_eq!(
                scan_accept_rel(rel, &exts),
                c["out"].as_bool().unwrap(),
                "accept 案 {rel:?}"
            );
        }

        let ord = fx
            .get("order")
            .and_then(|v| v.as_array())
            .expect("夹具缺 order 族");
        assert!(
            ord.len() >= 2,
            "order 族只有 {} 颗（尺静默空跑）",
            ord.len()
        );
        for c in ord {
            let mut got: Vec<String> = c["input"].as_array().unwrap().iter().map(str_of).collect();
            got.sort();
            got.truncate(SCAN_CAP);
            assert_eq!(
                got,
                *c["expected"].as_array().unwrap(),
                "order 案 {:?}",
                c["name"]
            );
        }

        // R172：帽那一族（items/total/truncated）也进成对判据——页面那句"共几份、只读出几份"的真值表在这里，
        // 边界那颗（恰好 SCAN_CAP 颗⛔ 算截断）是"工程很大"这句假话的唯一防线。TS 侧同一族由 projectScan.test.ts 吃。
        let caps = fx
            .get("cap")
            .and_then(|v| v.as_array())
            .expect("夹具缺 cap 族");
        assert!(
            caps.len() >= 5,
            "cap 族只有 {} 颗（尺静默空跑）",
            caps.len()
        );
        for c in caps {
            let n = c["n"].as_u64().unwrap() as usize;
            let rels: Vec<String> = (0..n).map(|i| format!("a{i}.v")).collect();
            let (items, total, truncated) = cap_info(rels);
            let want = &c["expected"];
            assert_eq!(
                items.len(),
                want["count"].as_u64().unwrap() as usize,
                "cap 案 {:?}",
                c["name"]
            );
            assert_eq!(
                total,
                want["total"].as_u64().unwrap() as usize,
                "cap 案 {:?} 的 total",
                c["name"]
            );
            assert_eq!(
                truncated,
                want["truncated"].as_bool().unwrap(),
                "cap 案 {:?} 的 truncated",
                c["name"]
            );
        }

        let tree = fx
            .get("tree")
            .and_then(|v| v.as_array())
            .expect("夹具缺 tree 族");
        assert!(
            tree.len() >= 4,
            "tree 族只有 {} 颗（尺静默空跑）",
            tree.len()
        );
        for c in tree {
            let files: Vec<String> = c["files"].as_array().unwrap().iter().map(str_of).collect();
            let exts: Vec<&str> = c["exts"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            assert_eq!(
                scan_tree_on_disk(&files, &exts),
                c["expected"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(str_of)
                    .collect::<Vec<String>>(),
                "tree 案 {:?}",
                c["name"]
            );
        }

        // 帽咬在**列表层**：走树交全量，列表截前 SCAN_CAP 颗（TS 侧同一格由 `capInfo` 量）。
        // ⚠ 树要**跨三颗目录**：平铺一颗目录时"进目录才判帽"那条早退永远不触发（M7 变异臂第一跑绿在这格），
        //   量不出"帽不该咬走树"。这颗数只在 Rust 侧数得动（真盘），两边期望逐字相同⇒改 SCAN_CAP 两边一起改。
        let dir = |d: &str| -> Vec<String> { (0..150).map(|i| format!("{d}/a{i:04}.v")).collect() };
        let many: Vec<String> = [&dir("a")[..], &dir("b")[..], &dir("c")[..]].concat();
        let full = scan_tree_on_disk(&many, &["v"]);
        assert_eq!(
            full.len(),
            450,
            "走树自己被帽咬了＝模块树会在大工程里静默少一截（读回 {} 颗）",
            full.len()
        );
        let (list, total, truncated) = cap_info(full.clone());
        assert_eq!(
            total, 450,
            "total 交的是帽后那颗数＝页面会说\"共 200 份\"而工程里有 450 份"
        );
        assert!(truncated, "450 颗撞帽还不算截断＝那句真话永远不会上屏");
        assert_eq!(
            list.len(),
            SCAN_CAP,
            "列表帽没生效＝首页一次交出整棵树的回执"
        );
        assert_eq!(list.first().unwrap(), "a/a0000.v");
        assert_eq!(list[149], "a/a0149.v");
        assert_eq!(
            list[150], "b/a0000.v",
            "第 151 颗该是 b 目录的头一颗（排序后才截）"
        );
        assert_eq!(list[SCAN_CAP - 1], "b/a0049.v");
        assert!(
            !list.contains(&"c/a0000.v".to_string()),
            "截的不是排序后那一批：{list:?}"
        );
        let expect = [&dir("a")[..], &dir("b")[..SCAN_CAP - 150]].concat();
        assert_eq!(
            list, expect,
            "截到的批次与 TS 侧那份不同（两边期望要逐字同文）"
        );
        let _ = fs::remove_dir_all(scan_sandbox());
    }

    fn scan_sandbox() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join(format!(
            "../.tmpbuild/rust-scan-tree-{}",
            std::process::id()
        ))
    }

    /// 把一棵树铺到真盘再**全量**盘点（`files` 的摆放序不影响读数：走树交回的清单末尾统一排序）。
    fn scan_tree_on_disk(files: &[String], exts: &[&str]) -> Vec<String> {
        let root = scan_sandbox();
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        for f in files {
            let p = root.join(f);
            if let Some(dir) = p.parent() {
                fs::create_dir_all(dir).unwrap();
            }
            fs::write(&p, "x").unwrap();
        }
        let out = scan_rels(&root, exts);
        let _ = fs::remove_dir_all(&root);
        out
    }

    // 「写全配置」那颗按钮在桌面壳的生死：op 认得＝走 `complete_bindings`（落表＋两句回执）；
    // 落进 Other 就是当年那颗哑按钮（假宿主会回 bindingsWritten，真宿主⛔ 动，闸门一片绿）。
    #[test]
    fn write_full_config_op_is_recognised_by_the_desktop_shell() {
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "completeBindings", "hits": [] })),
            DocAct::CompleteBindings
        ));
        // 反向臂：改名字（比如漂成 kebab）必须落 Other，⛔ 让两颗不同的词共用一支
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "complete-bindings" })),
            DocAct::Other("complete-bindings")
        ));
    }

    /// 表路径与"本层相对化"这三颗小尺的形状（同一张表在两壳被拼成两种路径＝§4#19 同族）。
    /// `meta_path` 只许由 `META_FILE` 拼，⛔ 出现第二种字面量。
    #[test]
    fn table_path_and_layer_value_have_one_shape() {
        assert_eq!(dir_rel_of("a/b/x.djs"), "a/b");
        assert_eq!(
            dir_rel_of("x.djs"),
            "",
            "根下的档＝根层（表叫 META_FILE 本身，⛔ 前面挂个 /）"
        );
        assert_eq!(meta_path(""), META_FILE);
        assert_eq!(meta_path("alu_top"), format!("alu_top/{META_FILE}"));
        assert_eq!(
            layer_value("sub", "parts/a.djs"),
            "../parts/a.djs",
            "跨层值必须带 ../（读侧按层折回）"
        );
        assert_eq!(layer_value("sub", "sub/x.djs"), "x.djs", "同层剥前缀");
        assert_eq!(
            layer_value("", "parts/a.djs"),
            "parts/a.djs",
            "根层⛔ 挂 ../"
        );
    }

    /// 两颗纯尺必须互逆（写时按层相对、读时按层折回；一端改了另一端没跟＝同一张表读不出原名）。
    #[test]
    fn rel_from_and_resolve_layer_value_are_inverses() {
        for (dir, root_rel) in [
            ("alu_top", "shared/mux.djs"),
            ("", "parts/q.djs"),
            ("a/b/c", "a/x.djs"),
        ] {
            let layer_value = rel_from(dir, root_rel);
            assert_eq!(
                resolve_layer_value(dir, &layer_value),
                root_rel,
                "dir={dir} value={layer_value}"
            );
        }
        assert_eq!(
            normalize_part_name("adder.v"),
            "adder.v",
            "⛔ 给 .v 部件强加 .djs 尾＝绑了没反应"
        );
        assert_eq!(
            normalize_part_name("a.DJS.djs"),
            "a.djs",
            "尾族大小写不敏感（照 TS 的 /i）"
        );
    }
}

#[cfg(test)]
mod write_tests {
    use super::*;

    #[test]
    fn required_fixture_methods_match_the_dispatch_roster() {
        let v: Value = serde_json::from_str(API_REQUIRED_FIXTURE).expect("fixture ⛔ 合法 json");
        let fix: Vec<String> = v
            .get("methods")
            .and_then(|m| m.as_array())
            .expect("fixture 缺 methods 表")
            .iter()
            .filter_map(|x| x.as_str().map(String::from))
            .collect();
        let block = include_str!("protocol.rs");
        let block = &block[block.find("fn dispatch(").expect("dispatch 本体")..];
        for m in &fix {
            assert!(
                block.contains(&format!(r#""{m}" =>"#)),
                "fixture 有 {m} 而 Rust match ⛔ 这颗臂（名册分家）"
            );
        }
    }

    // ── §4#2 下半颗（R211·原生另存）：三颗纯函数／接线臂 ⛔ 起窗就能证 ──────────
    // 对话框本体（blocking_save_file）只在真窗口里发生——那半颗归真机点验单；
    // 这三臂钉的是"会红在 cargo 里"的那一半：落点显示名、过滤器词表、人面/agent 面分线＋线程。

    #[test]
    fn export_display_name_folds_inside_the_root_and_speaks_absolute_outside() {
        let root = Path::new("D:/proj");
        assert_eq!(
            export_display_name(root, Path::new("D:/proj/out.svg")),
            "out.svg",
            "根以内＝根相对名（上半颗那句说的就是它）"
        );
        assert_eq!(
            export_display_name(root, Path::new("D:/proj/parts/a.djs")),
            "parts/a.djs"
        );
        assert_eq!(
            export_display_name(root, Path::new("E:/elsewhere/out.svg")),
            "E:/elsewhere/out.svg",
            "根以外＝绝对路径（用户自己挑的下落，不会编一颗相对名）"
        );
        assert_eq!(
            export_display_name(root, Path::new("D:/proj")),
            "D:/proj",
            "落到根本身没有相对名可言，照绝对路径说"
        );
    }

    #[test]
    fn dialog_filter_mirrors_the_extension_shell_wordbook() {
        assert_eq!(
            dialog_filter("circuit.svg"),
            Some(("SVG 图片".to_string(), "svg".to_string()))
        );
        assert_eq!(
            dialog_filter("a.json"),
            Some(("JSON".to_string(), "json".to_string()))
        );
        assert_eq!(
            dialog_filter("top.v"),
            Some(("Verilog".to_string(), "v".to_string()))
        );
        assert_eq!(
            dialog_filter("parts/cell.djs"),
            Some(("Verilog 电路文档".to_string(), "djs".to_string())),
            "扩展壳 filtersFor 同一张词表"
        );
        assert_eq!(
            dialog_filter("export.bin"),
            Some(("BIN".to_string(), "bin".to_string())),
            "词表外的后缀照实大写"
        );
        assert_eq!(
            dialog_filter("noext"),
            None,
            "没后缀＝不加过滤器（⛔ 学 TS 旧版把整颗文件名当后缀）"
        );
    }

    #[test]
    fn the_save_dialog_lives_on_the_ui_face_and_off_the_main_thread() {
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        assert!(own.contains("#[tauri::command(async)]"),
            "vvh_request 回主线程＝blocking_save_file 把事件泵堵死（插件文档：blocking 族⛔ 主线程，对话框永远不出）");
        // R324／#193①：效应缝落地后的接线钉——臂路由到 `_at` 本体（另存框经 fx.pick_export）
        assert!(
            own.contains(r#""saveExportFile" => save_export_ui_at(root, args, fx, push)"#),
            "人面那臂没走原生另存框（§4#2 下半颗复发）"
        );
        // 另存框本体长在生产的效应缝构造里（vvh_request 那一处）；真窗本体归真机③
        let fx_zone = &own[own.find("let fx = SpawnFx {").expect("生产效应缝构造在场")
            ..own
                .find("let envelope = rpc_reply")
                .expect("效应缝构造的收口")];
        assert!(
            fx_zone.contains("blocking_save_file"),
            "生产效应缝里另存框本体失踪＝桌面用户导出仍静默落工程根（§4#2 下半颗复发）"
        );
        let mcp = include_str!("mcpserver.rs");
        assert!(
            mcp.contains(r#""host.saveExportFile" => crate::protocol::save_export("#),
            "agent 面也弹框＝agent 一发在用户脸上弹模态、超时的是 agent（复发）"
        );
    }

    // ── §4#2 收尾（R212·一键开目录）：reveal 的接线臂 ⛔ 起窗就能证 ──────────
    // explorer 真弹出、真选中那颗文件——只有真机量得到（§6 点验单第 10 条）；
    // 这里钉的是会红在 cargo 里的那一半：/select 的反斜杠、⛔ wait、只记人面落点、空态真话。

    #[test]
    fn explorer_select_arg_folds_slashes_for_the_select_switch() {
        assert_eq!(
            explorer_select_arg(Path::new("D:/proj/out.svg")),
            r#"/select,"D:\proj\out.svg""#,
            "`/select` 吃反斜杠——正斜杠会被 explorer 当成开关符，选中不了那颗文件"
        );
        assert_eq!(
            explorer_select_arg(Path::new(r"D:\proj\out.svg")),
            r#"/select,"D:\proj\out.svg""#,
            "本来就是反斜杠的落点照原样（⛔ 二次加工把它改坏）"
        );
        // R420 真机教训钉死：路径自裹引号——缺了这层，带空格的路径会被生产缝 `.arg` 连
        // `/select,` 整体加引号 ⇒ explorer 开关解析失效 ⇒ 静默开一扇 Documents 回退窗。
        assert!(
            explorer_select_arg(Path::new(r"D:\a b\out.svg")).starts_with(r#"/select,"D:\a b"#)
                && explorer_select_arg(Path::new(r"D:\a b\out.svg")).ends_with('"'),
            "带空格路径必须落在自裹引号里（真机抓到的 Documents 回退窗那一族）"
        );
    }

    #[test]
    fn reveal_records_only_the_human_face_and_never_waits() {
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        // 落点只在人面写盘成功那一刻记（R324／#193① 后＝生产效应缝 record_landing 那一处；
        // 桥上⛔ 收路径＝那道「只许开工程根以内」的闸收成更强的一颗）
        assert!(
            own.contains("*state.last_export.lock().unwrap() = Some("),
            "人面导出没记落点＝reveal 永远 NOT_FOUND，按钮按了没反应"
        );
        let agent =
            &own[own.find("fn save_export(").unwrap()..own.find("fn save_export_ui_at").unwrap()];
        assert!(
            !agent.contains("last_export"),
            "agent 面也记落点＝按钮揭示的可能是 agent 刚写的那颗（人面才长按钮，两壳同尺）"
        );
        // reveal 臂：空态真话＋效应走 fx.open_path（explorer 的退出码不可信——成功也常回 1）
        let reveal = &own[own.find("fn reveal_last_export_at").unwrap()
            ..own.find("fn explorer_select_arg").unwrap()];
        assert!(
            reveal.contains("NOT_FOUND"),
            "会话里还没导出过＝NOT_FOUND 真话（不会编一颗下落）"
        );
        assert!(
            reveal.contains("(fx.open_path)"),
            "reveal 没接文件管理器效应＝按钮按了没反应"
        );
        assert!(
            !reveal.contains(".wait("),
            "⛔ wait：explorer 的退出码不可信（成功也常回 1），wait 会把假失败报成错"
        );
        assert!(
            own.contains(r#""revealLastExport" => reveal_last_export_at(fx)"#),
            "dispatch 没把按钮那一发路由到 reveal（名册有、臂没有＝桌面壳静默失灵）"
        );
    }

    // ── R324／#193①：拒单案专用的效应配重——六颗效应全都不该被摸到（摸到＝panic 当场红）。
    //    fn 项＝'static（闭包给不了），拒单路径根本不该构造任何效应。 ──────────
    fn dead_pick(_: &str) -> Result<Option<PathBuf>, String> {
        panic!("拒单案绝不摸到另存框")
    }
    fn dead_landing(_: &Path) {
        panic!("拒单案绝不摸到落点记录")
    }
    fn dead_last() -> Option<PathBuf> {
        panic!("拒单案绝不摸到落点读取")
    }
    fn dead_open(_: &str) -> Result<(), String> {
        panic!("拒单案绝不摸到 explorer")
    }
    fn dead_agent(_: &Path, _: Value) {
        panic!("拒单案绝不摸到 agent")
    }
    fn dead_opendoc(_: &str) -> Result<(), String> {
        panic!("拒单案绝不摸到开档")
    }
    fn dead_fx() -> SpawnFx<'static> {
        SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &dead_open,
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        }
    }

    // ── panic 兜底（任务二）：信封层＋留痕层，无头 cargo 量得到 ──────────────────────
    #[test]
    fn dispatch_panic_becomes_host_panic_envelope_and_lands_in_vv_logs() {
        let root =
            std::env::temp_dir().join(format!("vv-panic-{}-{}", std::process::id(), trace_id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        note_panic_root(&root);
        let prev = std::panic::take_hook();
        install_panic_hook();
        let env = rpc_reply(
            &root,
            &json!({ "vvh": "req", "id": "pp1", "method": "__panic_probe", "args": {} }),
            &|_op| {},
            &dead_fx(),
        );
        std::panic::set_hook(prev);
        assert_eq!(
            env["code"],
            json!("HOST_PANIC"),
            "panic 要回结构化信封（不会静默死＝前端干等 20s）: {env}"
        );
        assert_eq!(
            env["id"],
            json!("pp1"),
            "信封要对着这一枪的 id（前端的等待者才接得住）"
        );
        assert!(
            env["error"]
                .as_str()
                .unwrap()
                .contains("vv-panic-probe-payload"),
            "信封要带 payload 摘要"
        );
        assert!(
            env["trace"].is_string(),
            "信封要带 trace（前端拿它对账 .vv/audit）"
        );
        let raw = fs::read_to_string(
            logs_dir(&root).join(format!("panic-{}.jsonl", crate::audit::today())),
        )
        .expect("panic hook 要落一行 .vv/logs/panic-<本地日>.jsonl");
        assert!(raw.contains("vv-panic-probe-payload"), "日志行要带 payload");
        assert!(
            raw.contains("protocol.rs"),
            "日志行要带位置（file:line:col）"
        );
        let audit_raw = fs::read_to_string(
            root.join(".vv")
                .join("audit")
                .join(format!("trace-{}.jsonl", crate::audit::today())),
        )
        .expect("HOST_PANIC 这一枪审计账也要有行（终结『没回执』）");
        assert!(
            audit_raw.contains("HOST_PANIC"),
            "审计 note 要折出错误码：{audit_raw}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    // ── R412／MAP#10：桌面 reveal 门（同一颗 explorer 腿，路径改由调用方交根相对名）──────
    // 拒单那半 cargo 真打；成功那半"explorer 真开窗"只有真机量得到（§6 点验单同 R212 那一格），
    // 这里能证的是：效应交到了 `fx.open_path` 那颗缝上、实参是 `/select,`＋反斜杠、回包说得出亮的是哪颗。
    #[test]
    fn reveal_path_highlights_inside_the_root_and_speaks_truth_when_absent() {
        let root = std::env::temp_dir().join(format!(
            "vv-reveal-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("examples")).unwrap();
        std::fs::write(root.join("examples/and.v"), "module and; endmodule\n").unwrap();
        // ① 拒单三支⛔ 构造任何效应（dead_fx 的每颗闭包都会 panic＝真针）
        assert!(
            reveal_path_at(&root, &json!({}), &dead_fx())
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]"),
            "缺 path＝BAD_ARGS（各臂自守的必填，#135 reader）"
        );
        assert!(reveal_path_at(&root, &json!({ "path": "   " }), &dead_fx()).unwrap_err().starts_with("[API_BAD_ARGS]"),
            "整串空白＝BAD_ARGS。Windows 把路末尾空格当规范化丢掉⇒ `root.join(\"   \")` 折回工程根本身，\
             ⛔ 一句空名字把整棵工程目录亮出去（这颗臂初稿就被这条抓到——见上面那段头注）");
        let cross = reveal_path_at(
            &root,
            &json!({ "path": "../../Windows/System32" }),
            &dead_fx(),
        )
        .unwrap_err();
        assert!(
            cross.starts_with("[API_BAD_ARGS]") && cross.contains(".."),
            "点名要根外那颗＝当场拒（api_rel），⛔ 丢段换成一颗他没点过的东西：{cross}"
        );
        assert!(
            reveal_path_at(&root, &json!({ "path": "D:/elsewhere/x.v" }), &dead_fx())
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]"),
            "绝对路径／带盘符＝当场拒（⛔ 亮工程外的东西）"
        );
        assert!(
            reveal_path_at(&root, &json!({ "path": "gone.v" }), &dead_fx())
                .unwrap_err()
                .starts_with("[API_NOT_FOUND]"),
            "查无＝NOT_FOUND 真话（⛔ 拿上一颗旧账顶上去）"
        );
        // ② 成功支：文件与目录都走同一颗 `/select,`（＝扩展壳 revealFileInOS 那张脸的形状）
        let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let fx = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &|arg: &str| {
                opens.borrow_mut().push(arg.to_string());
                Ok(())
            },
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        };
        let out = reveal_path_at(&root, &json!({ "path": "examples/and.v" }), &fx).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(
            out["path"],
            json!("examples/and.v"),
            "回包要说得出亮的是哪颗（落点口径）"
        );
        let dir = reveal_path_at(&root, &json!({ "path": "examples" }), &fx).unwrap();
        assert_eq!(dir["path"], json!("examples"));
        let opened = opens.borrow();
        assert_eq!(
            opened.len(),
            2,
            "两颗都要真起一次文件管理器（哑巴臂＝按了没反应）"
        );
        for arg in opened.iter() {
            let sel = arg
                .strip_prefix("/select,")
                .unwrap_or_else(|| panic!("/select 前缀失踪＝亮的不是那颗东西：{arg}"));
            let sel = sel.trim_matches('"');
            assert!(arg.starts_with("/select,\"") && arg.ends_with('"'),
                "R420：路径要自裹引号——缺了＝带空格路径被生产缝整体加引号＝explorer 开关失效（Documents 回退窗）：{arg}");
            assert!(
                !sel.contains('/'),
                "explorer 把正斜杠当开关符（踩过）：{sel}"
            );
            assert!(
                sel.starts_with(&root.to_string_lossy().replace('/', "\\")),
                "选中的必须是工程根以内那颗：{sel}"
            );
        }
        // ③ 起不动＝HANDLER_ERROR 原话，⛔ 折成成功
        let boom = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &|_: &str| Err("explorer 起不动".to_string()),
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        };
        let e = reveal_path_at(&root, &json!({ "path": "examples/and.v" }), &boom).unwrap_err();
        assert!(
            e.starts_with("[API_HANDLER_ERROR]") && e.contains("起不动"),
            "起失败要说得出哪一步：{e}"
        );
        // ④ 调用点钉住：臂真把 fx 递下去（只定义本体⛔ 接进 dispatch＝另一张哑巴脸）
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        assert!(
            own.contains("\"revealPath\" => reveal_path_at(root, &args, fx),"),
            "revealPath 没接进 dispatch 臂＝门没开"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R496（升面批）：fs.revealInOS 的 MCP 包装——同一颗 reveal 臂，回包按契约剥 path 回显。
    //    成功支＝真起 explorer（单测打不得——成功形状归契约 returns＋两壳 handler 同形钉）；
    //    这里量的是**不摸效应**的两支：空白拒（BAD_ARGS）与查无（NOT_FOUND）——
    //    包装体内部那颗 SpawnFx（五颗 panic 针＋真 open_path）在这两支上恒不被摸到。
    #[test]
    fn reveal_in_os_mcp_rejects_blank_and_absent_without_touching_fx() {
        let root = std::env::temp_dir().join(format!(
            "vv-reveal-mcp-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(&root).unwrap();
        assert!(
            reveal_in_os_mcp(&root, "   ")
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]"),
            "整串空白＝BAD_ARGS（reveal_path_at 同一颗判据——⛔ 一句空名把整棵工程目录亮出去）"
        );
        assert!(reveal_in_os_mcp(&root, "gone.v").unwrap_err().starts_with("[API_NOT_FOUND]"),
            "查无＝NOT_FOUND 真话（在册分岔：扩展壳 revealFileInOS 不预检在场，桌面预检——桌面加查＝agent 拿到真话而不是哑巴 ok）");
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R413／MAP#10 后半颗：打开工程根那一层（无实参那颗，同款"桥上⛔ 收路径"的闸）──────
    #[test]
    fn reveal_project_dir_opens_the_root_itself_and_speaks_truth_when_absent() {
        let root = std::env::temp_dir().join(format!(
            "vv-reveal-dir-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        assert!(
            !root.exists(),
            "这颗案要的就是「那棵目录还没被建起来」那一发"
        );
        assert!(reveal_project_dir_at(&root, &dead_fx()).unwrap_err().starts_with("[API_NOT_FOUND]"),
            "根不在盘上＝NOT_FOUND 真话，且⛔ 顺手替用户建一棵他没见过目录（扩展壳那边 createDirectory，桌面⛔ 跟）");
        std::fs::create_dir_all(&root).unwrap();
        let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let fx = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &|arg: &str| {
                opens.borrow_mut().push(arg.to_string());
                Ok(())
            },
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        };
        let out = reveal_project_dir_at(&root, &fx).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(
            out["path"],
            json!(root.to_string_lossy()),
            "回包要说得出开的是哪一层（口径）"
        );
        let opened = opens.borrow();
        assert_eq!(opened.len(), 1, "要真起一次文件管理器");
        assert!(
            !opened[0].starts_with("/select,"),
            "这颗开的是那一层**本身**＝裸路径；`/select,` 那形是树里那颗（revealPath）"
        );
        assert!(
            !opened[0].contains('/'),
            "explorer 吃反斜杠（踩过）：{}",
            opened[0]
        );
        let boom = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &|_: &str| Err("起不动".to_string()),
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        };
        let e = reveal_project_dir_at(&root, &boom).unwrap_err();
        assert!(
            e.starts_with("[API_HANDLER_ERROR]") && e.contains("起不动"),
            "起失败要说得出哪一步：{e}"
        );
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        assert!(
            own.contains("\"revealProjectDir\" => reveal_project_dir_at(root, fx),"),
            "没接进 dispatch 臂＝门没开"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R414（现读定案）：`deletePath` 点名工程根那一族的三道闸 ──────────────────────────
    // 这颗案的第一跑是**读数**（三条都打了 `--nocapture`），读数交回后才写成钉子。三条现读：
    //   ① `path:"."`  → `[API_BAD_REQUEST] …「./」在被跳过的目录集里`（挡它的是跳目录闸，非专门闸——
    //      ⛔ 把这当成"根安全"的根据：那条集是**按名字**认的，换一颗不在集里的写法就穿过）
    //   ② `path:"   "`→ 修前 `[API_HANDLER_ERROR] 读     失败：系统找不到指定的路径 (os error 3)`
    //      ＝它**过了 exists()**（现读 `root.join("   ").exists()==true`：Windows 把路尾空格当规范化丢掉，
    //      那串指回工程根本身），一路走进删树机械，只靠 walk_subtree 报错才没端掉整棵工程；
    //      而且把调用方的实参错报成"工具内部炸了"＝R177 那一族的错归因。⇒ 现在 `api_rel` 当场 BAD_ARGS。
    //   ③ `path:""`   → `[API_BAD_ARGS] 路径实参为空` ✓ 原本就有。
    // R433（目录那一腿的「绑定不孤儿」＋回包那三颗数⛔ 再写死）：旧形状删掉一夹部件后，夹里那颗表
    // 原封不动——`b.djs::j → a.djs` 这种引用还指着已删的档，而回包 `"rebound": 0, "relinked": 0`
    // 把"我根本没清"报成"清了，答案是零"（本仓最坏那一族：报成功而什么都没做）。
    #[test]
    fn delete_path_folder_folds_the_tables_inside_it_and_reports_the_real_counts() {
        let root = std::env::temp_dir().join(format!(
            "vv-dirdel-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("parts")).unwrap();
        std::fs::write(root.join("parts/a.djs"), "{\"cells\":[]}").unwrap();
        std::fs::write(root.join("parts/b.djs"), "{\"cells\":[]}").unwrap();
        std::fs::write(
            root.join("parts/.verilogviz.json"),
            r#"{"bindings":{"a.djs::i":"b.djs","b.djs::j":"a.djs"},"roles":{"a.djs":"part"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "parts" })).unwrap();
        assert_eq!(out["rebound"], json!(2), "两颗本档条目要跟着档走：{out}");
        assert_eq!(
            out["relinked"],
            json!(1),
            "同表里指过来的那颗值要写空（读侧取消）：{out}"
        );
        assert_eq!(
            out["rolesRemoved"],
            json!(1),
            "角色条目跟着摘（a.djs 在册是部件）：{out}"
        );
        assert_eq!(
            out["removed"]["files"],
            json!(3),
            "夹里三颗文件（两颗 .djs＋那张表）：{out}"
        );
        assert!(!root.join("parts").exists(), "档真删了");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_file_kills_foreign_layer_value_reference_to_it() {
        // #208：根表层表值写根相对 `parts/a.djs` 指部件——删那颗档，别的层的引用必须写空（读侧取消）。
        let root = std::env::temp_dir().join(format!(
            "vv-fgn-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("parts")).unwrap();
        std::fs::write(root.join("parts/a.djs"), "{\"cells\":[]}").unwrap();
        std::fs::write(
            root.join(".verilogviz.json"),
            r#"{"bindings":{"inst":"parts/a.djs"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "parts/a.djs" })).unwrap();
        assert_eq!(out["relinked"], json!(1), "跨层那颗引用要被算进去：{out}");
        let table: Value =
            serde_json::from_str(&fs::read_to_string(root.join(".verilogviz.json")).unwrap())
                .unwrap();
        assert_eq!(
            table["bindings"]["inst"],
            json!(""),
            "值写成空＝读侧点名取消：{table}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_plain_v_same_layer_table_value_also_killed() {
        // #208 自检批补格（R440 声称"两腿都漏顺带补全"的**同层 .v** 场景——原四格只测了跨层，
        // 声称覆盖面比证据多一块；本格对齐证据。⚠ 补测非尺先行：实现已在、首跑即绿的性质同 R440 照录。
        let root = std::env::temp_dir().join(format!(
            "vv-fgs-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("sub/model.v"), "module m; endmodule").unwrap();
        std::fs::write(
            root.join("sub/.verilogviz.json"),
            r#"{"bindings":{"m":"model.v"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "sub/model.v" })).unwrap();
        assert_eq!(
            out["relinked"],
            json!(1),
            "同层 .v 值引用也得清（反扫含 0 层，seen 跳空表）：{out}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_file_kills_foreign_host_key_reference_to_it() {
        // #208 宿主面：flow/ 层表前缀键 `../parts/a.djs::u1`（宿主指被删档）——同颗写空。
        let root = std::env::temp_dir().join(format!(
            "vv-fgh-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("parts")).unwrap();
        std::fs::create_dir_all(root.join("flow")).unwrap();
        std::fs::write(root.join("parts/a.djs"), "{}").unwrap();
        std::fs::write(root.join("flow/doc.djs"), "{}").unwrap();
        std::fs::write(
            root.join("flow/.verilogviz.json"),
            r#"{"bindings":{"../parts/a.djs::u1":"x.djs"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "parts/a.djs" })).unwrap();
        assert_eq!(out["relinked"], json!(1), "宿主段跨层命中：{out}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_folder_kills_foreign_refs_into_the_whole_subtree() {
        // #208 目录腿：根表值指向夹里的夹档（../未及——子树命中判定靠 rel_prefix）。
        let root = std::env::temp_dir().join(format!(
            "vv-fgd-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("parts/deep")).unwrap();
        std::fs::write(root.join("parts/deep/c.djs"), "{}").unwrap();
        std::fs::write(root.join("parts/top.djs"), "{}").unwrap();
        std::fs::write(
            root.join(".verilogviz.json"),
            r#"{"bindings":{"g":"parts/deep/c.djs","h":"parts/top.djs"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "parts" })).unwrap();
        assert_eq!(out["relinked"], json!(2), "两颗跨层值都算子树命中：{out}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_plain_v_also_kills_foreign_value_refs() {
        // #208 文件腿非 doc：编译档 .v 在别的层值里被引——旧形 is_doc ⛔ 管它，跨层扫覆盖这颗。
        let root = std::env::temp_dir().join(format!(
            "vv-fgv-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("sub/model.v"), "module m; endmodule").unwrap();
        std::fs::write(
            root.join(".verilogviz.json"),
            r#"{"bindings":{"m":"sub/model.v"}}"#,
        )
        .unwrap();
        let push = |_op: &str| {};
        let out = delete_path_at(&root, &push, json!({ "path": "sub/model.v" })).unwrap();
        assert_eq!(out["relinked"], json!(1), "非 doc 目标的跨层值也清：{out}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_path_refuses_naming_the_project_root_itself() {
        let root = std::env::temp_dir().join(format!(
            "vv-delroot-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("sub/a.v"), "module a; endmodule\n").unwrap();
        let push = |_s: &str| {};
        // 前提那颗针：这台 Windows/std 把尾空格折回工程根。红＝前提变了（归一化不再吞尾空格），
        // 那时要重读这颗闸的必要性，⛔ 顺手把闸删了——句子里的错归因那一半照旧成立。
        assert!(
            root.join("   ").exists(),
            "前提变了：`root.join(\"   \")` 不再折回工程根（这颗闸的射程要重读，⛔ 顺手删闸）"
        );
        let dot = delete_path_at(&root, &push, json!({ "path": "." })).unwrap_err();
        assert!(
            dot.starts_with("[API_BAD_REQUEST]") && dot.contains("工程根本身"),
            "读数①（显式根闸）: {dot}"
        );
        let ws = delete_path_at(&root, &push, json!({ "path": "   " })).unwrap_err();
        assert!(
            ws.starts_with("[API_BAD_ARGS]") && ws.contains("空白"),
            "读数②修后：整串空白＝BAD_ARGS（⛔ 走进删树机械、⛔ 错报成内部炸）：{ws}"
        );
        let empty = delete_path_at(&root, &push, json!({ "path": "" })).unwrap_err();
        assert!(empty.starts_with("[API_BAD_ARGS]"), "读数③：{empty}");
        assert!(
            root.exists() && root.join("sub/a.v").exists(),
            "三发都不能动到盘——点名工程根＝端掉整棵工程（回退网也只剩一层壳）"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R415／W4 前半：编辑器正文交回真判据（两颗 fold）折一遍——纯读数腿，⛔ 动盘 ──────────
    #[test]
    fn check_config_text_speaks_the_runtime_judge_and_touches_no_disk() {
        let root = std::env::temp_dir().join(format!(
            "vv-cfgtxt-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let on_disk = r#"{"kind":"vv-api-overlay","tools":{"fs.rename":{"surfaces":["mcp"]}}}"#;
        std::fs::write(root.join(".vv/api.json"), on_disk).unwrap();
        // ① 合法且没野字段＝空列（正面那颗：⛔ 把"我没看懂"报成"你有错"＝R175 那族误指控）
        let ok = check_config_text_at(&root, &json!({ "path": ".vv/api.json", "text": on_disk }))
            .unwrap();
        assert_eq!(ok["kind"], json!("api"));
        assert_eq!(
            ok["notes"].as_array().unwrap().len(),
            0,
            "合法覆盖档没有告警：{}",
            ok["notes"]
        );
        assert!(
            ok.get("ineffective").is_none(),
            "R416 起回执是 per-note 形状（顶层那颗布尔已折进每句的 error）：{}",
            ok
        );
        // ② 野字段＝逐颗点名，句子来自运行期那颗 fold（编辑器⛔ 另写一套措辞＝两份说明书）
        let wild = check_config_text_at(
            &root,
            &json!({ "path": ".vv/api.json", "text": r#"{"nope":1}"# }),
        )
        .unwrap();
        let notes = wild["notes"].as_array().unwrap();
        assert_eq!(notes.len(), 1, "野顶层字段要点名一颗：{notes:?}");
        assert!(
            notes[0]["message"].as_str().unwrap().contains("nope"),
            "告警要说得出那颗名字：{}",
            notes[0]["message"]
        );
        assert_eq!(
            notes[0]["error"],
            json!(false),
            "野字段被忽略但这份档⛔ 整个不生效——严重度⛔ 升级：{notes:?}"
        );
        // ③ 坏 json＝一句真话＋整份红（运行期沿用默认账＝用户改的一句没落地）
        let broken = check_config_text_at(
            &root,
            &json!({ "path": ".vv/api.json", "text": r#"{"tools":"# }),
        )
        .unwrap();
        assert!(
            broken["notes"]
                .as_array()
                .unwrap()
                .iter()
                .any(|n| n["message"].as_str().unwrap().contains("解析失败")),
            "{}",
            broken["notes"]
        );
        assert!(
            broken["notes"]
                .as_array()
                .unwrap()
                .iter()
                .all(|n| n["error"] == json!(true)),
            "坏 json＝每句都是红的（的 ineffective 折进每句：改了没落地这件事⛔ 用黄色糊过去）"
        );
        // ④ grants 形状不对＝整份红（在场却没生效＝闸③ 对所有人都不存在＝R181 的形状）
        let g = check_config_text_at(
            &root,
            &json!({ "path": ".vv/api.grants.json", "text": r#"{"nope":1}"# }),
        )
        .unwrap();
        assert_eq!(g["kind"], json!("grants"));
        assert!(
            !g["notes"].as_array().unwrap().is_empty(),
            "还要说得出为什么：{}",
            g["notes"]
        );
        assert!(
            g["notes"]
                .as_array()
                .unwrap()
                .iter()
                .all(|n| n["error"] == json!(true)),
            "grants 读不出＝整道闸⛔ 存在，这一格不会静默：{}",
            g["notes"]
        );
        // ⑤ 一份合法 grants（档案名带一颗野工具 id）＝点名而⛔ 亮红（那道闸还在，只是那颗 id 认不得）
        let good = check_config_text_at(&root, &json!({ "path": ".vv/api.grants.json",
            "text": r#"{"subjects":{"agent":"coding"},"profiles":{"coding":["fs.readSource","no.such.tool"]}}"# })).unwrap();
        assert!(
            !good["notes"].as_array().unwrap().is_empty(),
            "野 id 要点名：{}",
            good["notes"]
        );
        assert!(
            good["notes"]
                .as_array()
                .unwrap()
                .iter()
                .all(|n| n["error"] == json!(false)),
            "白名单里一颗野 id不把整道闸判成不存在：{}",
            good["notes"]
        );
        // ⑥ 一颗不在射程的档＝当场拒（⛔ 拿默认账给一颗 .djs 画红线＝把画布文档当配置档管）
        assert!(
            check_config_text_at(&root, &json!({ "path": "top.djs", "text": "{}" }))
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]")
        );
        // ⑥-b（R415 自我纠正）：**子层里同名的那颗**也当场拒——运行期只 join 工程根那一份
        // （`gates::effective`／`gates::grants_effective`），首版那两处 `ends_with` 会把 `sub/.vv/api.json`
        // 当配置档折一次＝报的是另一颗档的话，而红线本身是假告警。
        let nested = check_config_text_at(
            &root,
            &json!({ "path": "sub/.vv/api.json", "text": on_disk }),
        )
        .unwrap_err();
        assert!(
            nested.starts_with("[API_BAD_ARGS]") && nested.contains("工程根"),
            "读数⑥-b：域界没收在根上＝对一颗运行期从不看的档画线：{nested}"
        );
        // ⑦ ⛔ 写盘：交进去的是缓冲，盘上那份一个字不变（读数腿而⛔ 写腿——写走 writeTextFile；
        //    读盘那一维是**必要**的：grants 的在册 id 词表来自主人 `gates::effective(root)`，⛔ 在这另抄一本册）
        assert_eq!(
            fs::read_to_string(root.join(".vv/api.json")).unwrap(),
            on_disk
        );
        // ⑧ 调用点钉住：臂真接进 dispatch（只定义本体＝编辑器那头永远拿不到回包）
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        assert!(
            own.contains("\"checkConfigText\" => check_config_text_at(root, &args),"),
            "checkConfigText 没接进臂＝红线⛔ 会亮"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R416／W4 后半：层表＋声明档两臂——判据逐颗对读侧主人，任意层认得出，⛔ 碰盘 ──────────
    #[test]
    fn check_config_text_judges_the_layer_table_and_the_declaration_doc() {
        let root = std::env::temp_dir().join(format!(
            "vv-cfgtxt2-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        // 盘上故意放一张**好**层表：这颗腿只吃**编辑器里的正文**（层表/声明档两臂连盘都不读＝
        // 顺带读盘＝读数腿长出第二只手；根上那颗 `.verilogviz.json` 干脆不落盘＝顺手证了这一维）。
        std::fs::write(
            root.join("sub/.verilogviz.json"),
            r#"{"bindings":{"a.djs::i":"b.djs"},"roles":{"a.djs":"part"}}"#,
        )
        .unwrap();
        // ① 好层表（任意一层——`sub/` 那张）＝零告警（⛔ 把"我没看懂"报成"你有错"）。
        let ok = check_config_text_at(
            &root,
            &json!({ "path": "sub/.verilogviz.json",
            "text": r#"{"bindings":{"a.djs::i":"b.djs"},"roles":{"a.djs":"part"}}"# }),
        )
        .unwrap();
        assert_eq!(ok["kind"], json!("meta"));
        assert_eq!(
            ok["notes"].as_array().unwrap().len(),
            0,
            "合法层表没有告警：{}",
            ok["notes"]
        );
        // ② 坏 JSON＝红（根上那颗不在盘上也照答＝层表臂⛔ 读盘）：读侧整层静默跳过＋写侧整颗拒单，
        //    两个主人同一句话。（路径实参走 `meta_path` 拼——包络闸钉着那颗名字字面量全档恰一主，
        //    测试码里再写一份＝第二真源。）
        let broken = check_config_text_at(
            &root,
            &json!({ "path": meta_path(""), "text": r#"{"roles":"# }),
        )
        .unwrap();
        let ns = broken["notes"].as_array().unwrap();
        assert_eq!(
            ns.len(),
            1,
            "坏 JSON 就一句（整份的事，行号=1 由落点那侧兜底）：{ns:?}"
        );
        assert_eq!(
            ns[0]["error"],
            json!(true),
            "读侧整层跳过＋写侧拒单＝红：{ns:?}"
        );
        assert!(
            ns[0]["message"].as_str().unwrap().contains("拒单"),
            "写侧那句「先修好那张表」要进红线：{}",
            ns[0]["message"]
        );
        // ③ bindings 段形状坏＝红（`bindings_chain` 整段当没有＋`load_meta_table` 拒单）。
        let b = check_config_text_at(
            &root,
            &json!({ "path": meta_path(""), "text": r#"{"bindings":[1]}"# }),
        )
        .unwrap();
        assert_eq!(
            b["notes"][0]["error"],
            json!(true),
            "段坏＝这层绑定整段不生效：{}",
            b["notes"]
        );
        // ④ roles 段形状坏＝红（`doc_role_of` 整段当没有——这层角色条目全死）。
        let r = check_config_text_at(
            &root,
            &json!({ "path": meta_path(""), "text": r#"{"roles":7}"# }),
        )
        .unwrap();
        assert_eq!(
            r["notes"][0]["error"],
            json!(true),
            "roles 段坏＝这层角色一句不生效：{}",
            r["notes"]
        );
        // ⑤ roles 值打错（大小写也算）＝**黄**（这层按缺省 part 落，其余条目照常）——R416 把
        //    `ineffective` 演进成 per-note 的正主场景：同一张表一段坏形（红）与一个错词（黄）要能同帧共存。
        let mixed = check_config_text_at(
            &root,
            &json!({ "path": "sub/.verilogviz.json",
            "text": r#"{"bindings":"not-a-table","roles":{"a.djs":"Circuit","b.djs":"part"}}"# }),
        )
        .unwrap();
        let mn = mixed["notes"].as_array().unwrap();
        assert_eq!(
            mn.len(),
            2,
            "一段坏形＋一个错词＝两句各带各的严重度：{mn:?}"
        );
        assert_eq!(
            mn.iter().filter(|n| n["error"] == json!(true)).count(),
            1,
            "bindings 段坏＝红，恰好一句：{mn:?}"
        );
        let warn = mn.iter().find(|n| n["error"] == json!(false)).unwrap();
        assert!(
            warn["message"].as_str().unwrap().contains("a.djs")
                && warn["message"].as_str().unwrap().contains("Circuit"),
            "黄那句要同时点出名与值（落点那侧拿名字找行）：{}",
            warn["message"]
        );
        // ⑥ 声明档：坏 JSON＝红（首个真消费者上线那天撞上）；好档＝零告警（⛔ 替未接线的消费者说话）。
        let pbad = check_config_text_at(&root, &json!({ "path": ".vv/project.json", "text": "{" }))
            .unwrap();
        assert_eq!(pbad["kind"], json!("project"));
        assert_eq!(
            pbad["notes"][0]["error"],
            json!(true),
            "坏声明档＝红：{}",
            pbad["notes"]
        );
        let pok = check_config_text_at(
            &root,
            &json!({ "path": ".vv/project.json",
            "text": r#"{"resolution":"top","maxDepth":8}"# }),
        )
        .unwrap();
        assert_eq!(
            pok["notes"].as_array().unwrap().len(),
            0,
            "形状判据＝接线那天的活，这里⛔ 先替它说：{}",
            pok["notes"]
        );
        // ⑦ 域界反钉：`.vv` 族只认根上那一份（子层同名那颗运行期不看）。
        assert!(check_config_text_at(
            &root,
            &json!({ "path": "sub/.vv/project.json", "text": "{}" })
        )
        .unwrap_err()
        .starts_with("[API_BAD_ARGS]"));
        // ⑧ ⛔ 碰盘：盘上那张好层表一个字不变（这颗只吃正文——盘上那份是主人的，不是这条读数腿的）。
        assert!(
            fs::read_to_string(root.join("sub/.verilogviz.json"))
                .unwrap()
                .contains(r#""a.djs::i""#),
            "层表臂顺手动了盘＝读数腿长出写脚"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R215/#105/§4#3：jumpToSource 的哑巴臂摘除——拒单那半 cargo 真打，
    // 成功那半（explorer 真开窗）只有真机量得到（§6 点验单第 10 条）。 ──────────

    #[test]
    fn jump_to_source_rejects_instead_of_reporting_success_and_doing_nothing() {
        let root = std::env::temp_dir().join(format!(
            "vv-jts-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        std::fs::create_dir_all(&root).unwrap();
        // 缺 file（契约 required）＝BAD_ARGS——⛔ 回 Ok 而「报成功而什么都没做」（#105 那族最坏形状）
        assert!(jump_to_source_at(&root, json!({}), &dead_fx())
            .unwrap_err()
            .starts_with("[API_BAD_ARGS]"));
        assert!(
            jump_to_source_at(&root, json!({ "file": "" }), &dead_fx())
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]"),
            "空串 file 照 BAD_ARGS——别当「工程根」打开"
        );
        // 工程里找不到＝NOT_FOUND 真话（拒单要说出是哪颗文件）
        let e = jump_to_source_at(&root, json!({ "file": "nope.v" }), &dead_fx()).unwrap_err();
        assert!(e.starts_with("[API_NOT_FOUND]"), "找不到文件要拒单：{e}");
        assert!(e.contains("nope.v"), "拒单要说出是哪颗文件：{e}");
        // 成功那半 ⛔ 在无头环境 spawn explorer（会真弹窗）——源钉接线三件＋哑巴字面量摘除
        std::fs::write(root.join("top.v"), "module top(); endmodule\n").unwrap();
        let own = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap();
        let arm =
            &own[own.find("fn jump_to_source_at").unwrap()..own.find("fn dialog_filter").unwrap()];
        assert!(
            arm.contains(".is_file()"),
            "在场判断不见了＝拒单/成功两路分岔坏"
        );
        assert!(
            arm.contains("(fx.open_path)"),
            "真身没接 explorer 效应＝按了没反应（哑巴臂只换了张脸）"
        );
        assert!(
            !arm.contains(".wait("),
            "⛔ wait：explorer 退出码不可信（同款）"
        );
        assert!(
            own.contains(r#""jumpToSource" => jump_to_source_at(root, args, fx)"#),
            "dispatch 没把那一发路由到真身（名册有、臂还是哑巴＝桌面壳静默失灵）"
        );
        // 反钉的针⛔ 写成整段字面量——本测试自己也进 include_str!（R172 注释尺吃过自己，同族第四次）。
        let dumb = "\"jumpToSource\" => ".to_string() + "Ok(Value::Null)";
        assert!(
            !own.contains(&dumb),
            "哑巴臂回来了＝「报成功而什么都没做」复发（#105）"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    // ── R324-R325／#193①：真起窗/spawn 六臂的**成功支**——效应缝（SpawnFx）落地后无头也能证
    // 「成功路径真的摸到了效应」（写盘/落点/推送/explorer 实参/agent/开档＝六记录器），
    // ⛔ 再靠「desktop 回调被摸到就红」把成功支整片推给真机——R325 后那颗回调已整颗拆除，
    // dispatch 里再无宿主壳臂。真窗/spawn 本体仍归真机③。 ──────────

    #[test]
    fn spawn_fx_success_paths_reach_the_recorders() {
        let root = std::env::temp_dir().join(format!(
            "vv-fx-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        fs::create_dir_all(&root).unwrap();
        let payload = r#"{"cells":[]}"#;
        let b64 = B64.encode(payload.as_bytes());

        // ① saveExportFile 成功：真写盘＋写盘成功那一刻记落点＋.djs 推送＋savedAs 根相对名
        {
            let picked = std::cell::RefCell::new(Some(root.join("out.djs")));
            let landed: std::cell::RefCell<Vec<PathBuf>> = std::cell::RefCell::new(Vec::new());
            let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &|_safe: &str| Ok(picked.borrow_mut().take()),
                record_landing: &|p: &Path| landed.borrow_mut().push(p.to_path_buf()),
                last_export: &dead_last,
                open_path: &dead_open,
                run_agent: &dead_agent,
                open_doc: &dead_opendoc,
            };
            let out = save_export_ui_at(
                &root,
                json!({ "base64": b64, "defaultName": "out.djs" }),
                &fx,
                &|op| pushes.borrow_mut().push(op.to_string()),
            )
            .unwrap();
            assert_eq!(
                out["savedAs"],
                json!("out.djs"),
                "根以内＝根相对名（export_display_name 那颗主人）"
            );
            assert_eq!(out["cancelled"], json!(false));
            assert!(
                out["snapshot"].is_null(),
                "没盖过谁＝null（真话格，⛔ 装饰键恒 null）"
            );
            assert_eq!(
                fs::read(root.join("out.djs")).unwrap(),
                payload.as_bytes(),
                "成功支要真写盘（⛔ 记录器糊一张假 Ok）"
            );
            assert_eq!(
                *landed.borrow(),
                vec![root.join("out.djs")],
                "落点要在写盘成功那一刻记进效应缝"
            );
            assert_eq!(
                *pushes.borrow(),
                vec!["siblings".to_string()],
                "另存成部件＝活画布部件清单要刷（R167b）"
            );
        }

        // ② 取消＝正常下落：零字节、零落点、零推送（⛔ 报错——前端那句「导出已取消」吃的就是它）
        {
            let landed: std::cell::RefCell<Vec<PathBuf>> = std::cell::RefCell::new(Vec::new());
            let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &|_safe: &str| Ok(None),
                record_landing: &|p: &Path| landed.borrow_mut().push(p.to_path_buf()),
                last_export: &dead_last,
                open_path: &dead_open,
                run_agent: &dead_agent,
                open_doc: &dead_opendoc,
            };
            let out = save_export_ui_at(
                &root,
                json!({ "base64": b64, "defaultName": "skip.djs" }),
                &fx,
                &|op| pushes.borrow_mut().push(op.to_string()),
            )
            .unwrap();
            assert_eq!(out["savedAs"], Value::Null);
            assert_eq!(out["cancelled"], json!(true));
            assert!(out["snapshot"].is_null());
            assert!(
                landed.borrow().is_empty(),
                "取消也记落点＝reveal 会亮出一颗没写成的下落"
            );
            assert!(pushes.borrow().is_empty(), "取消也推送＝活画布白刷一遍");
            assert!(!root.join("skip.djs").exists(), "取消那支⛔ 落盘");
        }

        // ③ reveal 成功：/select 前缀＋反斜杠折算交给 open_path（/select 吃反斜杠——正斜杠会被当开关符）
        {
            let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &|| Some(root.join("out.djs")),
                open_path: &|arg: &str| {
                    opens.borrow_mut().push(arg.to_string());
                    Ok(())
                },
                run_agent: &dead_agent,
                open_doc: &dead_opendoc,
            };
            let out = reveal_last_export_at(&fx).unwrap();
            assert_eq!(out["ok"], json!(true));
            let opens = opens.borrow();
            assert_eq!(opens.len(), 1, "reveal 要真起一次文件管理器");
            let sel = opens[0]
                .strip_prefix("/select,")
                .expect("/select 前缀失踪＝亮的是目录而不是那颗文件");
            let sel = sel.trim_matches('"');
            assert!(opens[0].starts_with("/select,\"") && opens[0].ends_with('"'),
                "R420：路径要自裹引号——缺了＝带空格路径被生产缝整体加引号＝explorer 开关失效（Documents 回退窗）");
            assert!(!sel.contains('/'), "explorer 把正斜杠当开关符（踩过）");
            assert!(sel.contains("out.djs"), "选中的要是那次导出的落点");
        }

        // ④ 空态＝NOT_FOUND 真话且一次 explorer 都不起
        {
            let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &|| None,
                open_path: &|arg: &str| {
                    opens.borrow_mut().push(arg.to_string());
                    Ok(())
                },
                run_agent: &dead_agent,
                open_doc: &dead_opendoc,
            };
            let e = reveal_last_export_at(&fx).unwrap_err();
            assert!(
                e.starts_with("[API_NOT_FOUND]"),
                "会话里还没导出过＝NOT_FOUND 真话（不会编一颗下落）：{e}"
            );
            assert!(
                opens.borrow().is_empty(),
                "空态也起 explorer＝亮的是上一颗会话的旧账"
            );
        }

        // ⑤ jump 成功：在场闸＋反斜杠折算进 open_path 实参（行号那半桌面跳不动＝账上真话）
        {
            fs::write(root.join("top.v"), "module top(); endmodule\n").unwrap();
            let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &dead_last,
                open_path: &|arg: &str| {
                    opens.borrow_mut().push(arg.to_string());
                    Ok(())
                },
                run_agent: &dead_agent,
                open_doc: &dead_opendoc,
            };
            let out = jump_to_source_at(&root, json!({ "file": "top.v", "line": 2 }), &fx).unwrap();
            assert!(out.is_null(), "回包与扩展壳同形（null）");
            let opens = opens.borrow();
            assert_eq!(opens.len(), 1, "真身要真起一次系统默认程序");
            assert!(
                !opens[0].contains('/'),
                "explorer 实参里正斜杠会被当开关符（同款）"
            );
            assert!(opens[0].contains("top.v"), "打开的要是点名的那份源文件");
        }

        // ⑥ openDoc：在场闸＋fx.open_doc 记 rel；查无＝NOT_FOUND 且开档零增长
        {
            fs::write(root.join("a.djs"), payload).unwrap();
            let opened: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &dead_last,
                open_path: &dead_open,
                run_agent: &dead_agent,
                open_doc: &|rel: &str| {
                    opened.borrow_mut().push(rel.to_string());
                    Ok(())
                },
            };
            let out = open_doc_at(&root, json!({ "path": "a.djs" }), &fx).unwrap();
            assert_eq!(out["opened"], json!("a.djs"));
            assert_eq!(
                *opened.borrow(),
                vec!["a.djs".to_string()],
                "成功支要真摸到开档效应（登记当前档＋推 init）"
            );
            let e = open_doc_at(&root, json!({ "path": "nope.djs" }), &fx).unwrap_err();
            assert!(
                e.starts_with("[API_NOT_FOUND]"),
                "文档缺失＝明确报错（不会静默开空白页）：{e}"
            );
            assert_eq!(opened.borrow().len(), 1, "拒单那支绝不摸到开档");
        }

        // ⑦ agentRun 经 dispatch：效应缝收 (root,args)、回 {accepted:true}——R325 后 desktop 参数整颗
        // 拆除，dispatch 再无宿主壳臂可摸（那颗「被摸到就红」的哨兵随参数一起退役）。
        {
            let runs: std::cell::RefCell<Vec<(PathBuf, Value)>> =
                std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &dead_last,
                open_path: &dead_open,
                run_agent: &|cwd: &Path, a: Value| runs.borrow_mut().push((cwd.to_path_buf(), a)),
                open_doc: &dead_opendoc,
            };
            let out = dispatch(
                &root,
                "agentRun",
                json!({ "sessionId": "s1", "prompt": "hi" }),
                &|_op| panic!("agentRun 不能写盘推送"),
                &fx,
            )
            .unwrap();
            assert_eq!(out, json!({ "accepted": true }));
            let runs = runs.borrow();
            assert_eq!(runs.len(), 1, "不阻塞 RPC＝同步起一轮（真 spawn 归真机③）");
            assert_eq!(runs[0].0, root, "agent 的 cwd 要是这颗工程根");
            assert_eq!(runs[0].1["sessionId"], json!("s1"), "args 原样交效应缝");
        }

        // ⑧ newDoc（R325／#193①：最后一颗 AppHandle 臂溶解）：真写盘＋fx.open_doc 收根相对名；
        //    重名 (n) 递增与空串回落（与缺省同落 circuit——扩展壳 `|| 'circuit'` 同款）都在这条臂里管。
        {
            let opened: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &dead_pick,
                record_landing: &dead_landing,
                last_export: &dead_last,
                open_path: &dead_open,
                run_agent: &dead_agent,
                open_doc: &|rel: &str| {
                    opened.borrow_mut().push(rel.to_string());
                    Ok(())
                },
            };
            let out = new_doc_at(&root, json!({ "name": "born" }), &fx).unwrap();
            assert_eq!(out["opened"], json!("born.djs"), "缺 .djs 后缀要补上");
            assert_eq!(
                fs::read(root.join("born.djs")).unwrap(),
                payload.as_bytes(),
                "空画布种子真落盘（⛔ 记录器糊一张假 Ok）"
            );
            assert_eq!(
                *opened.borrow(),
                vec!["born.djs".to_string()],
                "建完当场开档（登记当前档＋推 init——与 openDoc 同一颗效应缝）"
            );
            let out2 = new_doc_at(&root, json!({ "name": "born" }), &fx).unwrap();
            assert_eq!(
                out2["opened"],
                json!("born (2).djs"),
                "重名走 unique_name 那条 (n) 递增（与 copyToSandbox 同一颗）"
            );
            assert!(root.join("born (2).djs").is_file(), "递增那颗也要真落盘");
            let out3 = new_doc_at(&root, json!({ "name": "" }), &fx).unwrap();
            assert_eq!(
                out3["opened"],
                json!("circuit.djs"),
                "空串 name＝与缺省同落 circuit（旧形会把 \"\" 补成 \".djs\" 点缀档）"
            );
            assert!(root.join("circuit.djs").is_file());
            assert_eq!(opened.borrow().len(), 3, "每一发建成都要当场开档");
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn open_doc_effect_failure_is_not_reported_as_opened() {
        let root = std::env::temp_dir().join(format!(
            "vv-open-fail-{}-{}",
            std::process::id(),
            trace_id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.djs"), r#"{"cells":[]}"#).unwrap();
        let fx = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &dead_open,
            run_agent: &dead_agent,
            open_doc: &|_: &str| Err("stream did not contain valid UTF-8".to_string()),
        };
        let error = open_doc_at(&root, json!({ "path": "a.djs" }), &fx).unwrap_err();
        assert!(
            error.starts_with("[API_HANDLER_ERROR]"),
            "开档效应失败必须回错误码：{error}"
        );
        assert!(
            error.contains("stream did not contain valid UTF-8"),
            "宿主原文要能上屏：{error}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn status_says_the_posture_in_words_the_dock_reads() {
        // R200／#116：那颗读数现在多了一段"这份工程的 .vv/api.json 动了没动"。用两颗 temp 工程根
        // 演两档下落（没那份档／有且真裁窄了），⛔ 用一颗假 root 糊过去——那正是 #122 那副脸的形状。
        let root = std::env::temp_dir().join(format!(
            "vv-st-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let v = status_json(&root, false, 0);
        assert_eq!(v["shell"], json!("desktop"));
        assert_eq!(
            v["gatesPresent"],
            json!(true),
            "内置闸门能力不依赖工程档案是否存在"
        );
        assert_eq!(v["bridgeListening"], json!(false));
        assert_eq!(v["pendingApprovals"], json!(0));
        // R200／#157：那颗目录与"它是怎么被选中的"从这一跑起在姿态回包里（首页那行字的数据源）。
        assert_eq!(
            v["projectRoot"],
            json!(root.to_string_lossy()),
            "回包说的那颗根⛔ 等于问的那颗"
        );
        assert_eq!(
            v["projectRootSource"],
            json!("unknown"),
            "cargo 侧没跑过 setup＝照实说不知道，不会编一颗下落"
        );
        assert_eq!(
            v["override"]["present"],
            json!(false),
            "没那份档时 present 要说在场＝说谎"
        );
        assert_eq!(v["override"]["narrowed"], json!(false));
        assert_eq!(
            v["grants"]["present"],
            json!(false),
            "束2：档案闸③也要在姿态里说得出自己"
        );
        assert_eq!(v["grants"]["active"], json!(false));
        assert!(
            v["grants"]["boundSubjects"].as_array().unwrap().is_empty(),
            "没绑任何身份时交空表，⛔ 交 null／缺键"
        );
        let v2 = status_json(&root, true, 2);
        assert_eq!(v2["bridgeListening"], json!(true));
        assert_eq!(
            v2["pendingApprovals"],
            json!(2),
            "在途审批颗数要数得出来（角标那句吃它）"
        );

        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(
            root.join(".vv").join("api.json"),
            r#"{"surfacesGlobal":{"mcp":false}}"#,
        )
        .unwrap();
        let v3 = status_json(&root, false, 0);
        assert_eq!(
            v3["override"]["present"],
            json!(true),
            "档在场要说得出在场（角标那句才有的说）"
        );
        assert_eq!(
            v3["override"]["narrowed"],
            json!(true),
            "关掉整台 mcp＝动了生效字段"
        );
        assert_eq!(
            v3["override"]["closedSurfaces"],
            json!(["mcp"]),
            "要说得出关掉了哪一台"
        );
        std::fs::write(root.join(".vv").join("api.json"), "{}").unwrap();
        let v4 = status_json(&root, false, 0);
        assert_eq!(v4["override"]["present"], json!(true));
        assert_eq!(
            v4["override"]["narrowed"],
            json!(false),
            "#122：空档⛔ 叫收窄（角标那句必说「没改动」）"
        );
        std::fs::write(
            root.join(".vv").join("api.grants.json"),
            r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools"]}}"#,
        )
        .unwrap();
        let v5 = status_json(&root, false, 0);
        assert_eq!(v5["grants"]["present"], json!(true));
        assert_eq!(
            v5["grants"]["active"],
            json!(true),
            "合法档案折成功＝这道闸真在跑"
        );
        assert_eq!(
            v5["grants"]["boundSubjects"],
            json!(["agent"]),
            "要数得出绑了哪几颗身份（名册与 TS 侧同键名）"
        );
        assert_eq!(v5["gatesPresent"], json!(true));
        std::fs::write(root.join(".vv").join("api.grants.json"), "{ 不是 json").unwrap();
        let v6 = status_json(&root, false, 0);
        assert_eq!(v6["grants"]["active"], json!(false));
        assert_eq!(v6["grants"]["notes"].as_array().unwrap().len(), 1);
        assert_eq!(
            v6["gatesPresent"],
            json!(true),
            "配置告警不代表内置闸门缺席"
        );
        assert_eq!(
            v6["override"]["present"],
            json!(true),
            "⛔ 因为档案坏了就连带说端点档不在场（两道闸各说各的）"
        );
        // R200／#117：姿态里那颗审计现状的字段名与扩展壳 `auditChannelState()` 同套；`ready` 要随账目录走
        // （恒 false＝那颗没接线，恒 true＝那颗没在问，两种都是假绿，故两档各打一次）。
        let au = &v6["audit"];
        for k in ["ready", "pending", "lost", "lastError"] {
            assert!(
                au.get(k).is_some(),
                "审计现状缺 {k}＝丢账只在 stderr 说话（角标与 agent 都问不到）"
            );
        }
        assert_eq!(
            au["ready"],
            json!(false),
            "这颗根下还没落过一行账而通道报在场"
        );
        assert_eq!(
            au["pending"],
            json!(0),
            "桌面⛔ 缓冲：这颗是「同形恒 0」，不是漏填"
        );
        assert!(
            au["lost"].is_number(),
            "lost 不是颗数（null／字符串都让角标那句没得拼）"
        );
        // R200／#117 那把链之后，同一颗 `status` 还得多带一段 `agent`：面板抬头那句"谁在答"没有它就只能猜
        // （猜出来的就是此前那三批"AI 助手"——而两壳其实只能跑 mock）。四颗键名与扩展壳同套。
        let ag = &v6["agent"];
        for k in ["backend", "model", "apiKeyPresent", "rows"] {
            assert!(
                ag.get(k).is_some(),
                "status.agent 缺 {k}＝面板那颗读数断在出口这一环"
            );
        }
        assert!(
            !ag["backend"].as_str().unwrap_or("").is_empty(),
            "backend 交空串＝面板念不出谁在答，与⛔ 交它是同一种坏"
        );
        assert_eq!(
            ag["apiKeyPresent"].is_boolean(),
            true,
            "那颗只该交布尔（原值⛔ 上屏）"
        );
        assert_eq!(
            ag["rows"].as_array().map(|r| r.len()),
            Some(4),
            "rows 不是名册那四颗＝面板那颗下拉没东西可列（Agent 地基线批①名册加员 opencode 同步）"
        );
        crate::audit::log(
            &root,
            "status",
            "auto",
            100,
            "beef0000",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        assert_eq!(
            status_json(&root, false, 0)["audit"]["ready"],
            json!(true),
            "落过一行账而通道还说没目录＝那颗尺聋了"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 桌面**用户面**的闸②（#126）：工程关掉 rpc ⇒ 在册那颗当场 `SURFACE_DENIED`；
    /// ⛔ 那份档＝默认账全通；契约里查无此 ref＝放过（⛔ 把"没登记"读成"关着"会打死用户自己的应用）。
    #[test]
    fn rpc_surface_gate_follows_the_project_overlay() {
        let plain = crate::gates::fold_api_overlay(None);
        let nog = crate::gates::fold_api_grants(&crate::gates::tool_ids_of(&plain.contract), None);
        assert!(
            gate_rpc("getConfig", &json!({}), &plain.contract, &nog).is_ok(),
            "没那份档时⛔ 拦用户"
        );
        assert!(
            gate_rpc("noSuchMethod", &json!({}), &plain.contract, &nog).is_ok(),
            "契约查无此 ref＝端点闸放过"
        );
        let closed = crate::gates::fold_api_overlay(Some(r#"{"surfacesGlobal":{"rpc":false}}"#));
        let e = gate_rpc("getConfig", &json!({}), &closed.contract, &nog)
            .expect_err("rpc 整台关掉后 getConfig 必拒");
        assert!(
            e.contains("SURFACE_DENIED"),
            "那颗码要说出是端点闸挡的：{e}"
        );
        assert!(
            e.contains("[API_"),
            "两壳同形纪律：报错带 [API_*] 前缀：{e}"
        );
        let cut = crate::gates::fold_api_overlay(Some(
            r#"{"tools":{"host.copyToSandbox":{"surfaces":["mcp"]}}}"#,
        ));
        let e2 = gate_rpc(
            "copyToSandbox",
            &json!({ "files": [] }),
            &cut.contract,
            &nog,
        )
        .expect_err(
            "只收窄：把 rpc 裁走（交集剩 mcp）⇒ 桌面用户面那颗必拒，这条若绿说明交集写反了",
        );
        assert!(
            e2.contains("SURFACE_DENIED"),
            "报错要说得出是端点闸挡的：{e2}"
        );
        assert!(
            gate_rpc("getConfig", &json!({}), &cut.contract, &nog).is_ok(),
            "只裁了一颗，别那颗照旧通（⛔ 一颗档砖死全应用）"
        );
    }

    /// 桌面**用户面**的闸③（R200 束2／#116 最后一半）：`.vv/api.grants.json` 给 desktop 那颗调用方
    /// 划白名单。三件事各钉一头：**绑了才管**（⛔ 绑定的身份照旧全通，与"没那份档"同下落）、
    /// **fail-closed**（profile 名查无＝白名单清空，宁可不许也不放过）、**硬序**（闸③排在闸④必填**之前**：
    /// 同一颗既没授权又缺实参的调用，拒单必须说真正拦它的那道闸——⛔ 把用户支去补一颗本来没坏的实参）。
    #[test]
    fn rpc_grants_gate_binds_the_desktop_subject_and_precedes_required_check() {
        let plain = crate::gates::fold_api_overlay(None);
        let ids = crate::gates::tool_ids_of(&plain.contract);
        assert!(
            ids.contains(&"host.getConfig".to_string()),
            "夹具靠这颗在册 id，先证明它在账上"
        );
        let only_config = crate::gates::fold_api_grants(
            &ids,
            Some(
                r#"{"subjects":{"desktop":"readonly"},"profiles":{"readonly":["host.getConfig"]}}"#,
            ),
        );
        assert!(only_config.active, "那份档折完要说本闸在跑");
        assert!(
            only_config.notes.is_empty(),
            "在册 id＋合法 subject＝⛔ 该有告警：{:?}",
            only_config.notes
        );
        assert!(
            gate_rpc("getConfig", &json!({}), &plain.contract, &only_config).is_ok(),
            "白名单里那颗照旧通"
        );
        assert!(check_required("jumpToSource", &json!({}))
            .unwrap_err()
            .starts_with("[API_BAD_ARGS]"));
        let e = gate_rpc("jumpToSource", &json!({}), &plain.contract, &only_config)
            .expect_err("白名单外且缺实参时，先拒授权");
        assert!(
            e.starts_with("[API_NOT_GRANTED]"),
            "授权检查必须先于必填检查：{e}"
        );
        assert!(e.contains("desktop"), "拒单须标明调用方身份：{e}");
        // ⛔ 绑定的身份＝放过（把"档案里没写我"读成"关着"会打死没设档案的那一侧）。
        let ui_only = crate::gates::fold_api_grants(
            &ids,
            Some(r#"{"subjects":{"ui":"denyall"},"profiles":{"denyall":[]}}"#),
        );
        assert!(
            gate_rpc("getConfig", &json!({}), &plain.contract, &ui_only).is_ok(),
            "只绑 ui 的档⛔ 管到 desktop"
        );
        // fail-closed：profile 名打错＝白名单清空（这条与 TS 主人同一张夹具，#130 的哨兵案）。
        let ghost = crate::gates::fold_api_grants(
            &ids,
            Some(
                r#"{"subjects":{"desktop":"noSuchProfile"},"profiles":{"other":["host.getConfig"]}}"#,
            ),
        );
        let e3 = gate_rpc("getConfig", &json!({}), &plain.contract, &ghost)
            .expect_err("绑定值查无此档案＝fail-closed，那颗必拒");
        assert!(
            e3.starts_with("[API_NOT_GRANTED]"),
            "拒码要说得出是授权闸：{e3}"
        );
        assert!(
            ghost.notes.iter().any(|n| n.contains("fail-closed")),
            "告警要说清空的原因：{:?}",
            ghost.notes
        );
        // #130 的哨兵：词表外的 subject（＝mcp）折出告警，但对 desktop **⛔ 产生任何约束**。
        let wild = crate::gates::fold_api_grants(
            &ids,
            Some(r#"{"subjects":{"mcp":"tight"},"profiles":{"tight":[]}}"#),
        );
        assert!(
            gate_rpc("getConfig", &json!({}), &plain.contract, &wild).is_ok(),
            "野 subject 只该进告警，⛔ 该顺手关掉 desktop"
        );
        assert!(
            wild.notes.iter().any(|n| n.contains("词表")),
            "野 subject 要点名：{:?}",
            wild.notes
        );
    }

    #[test]
    fn compile_log_archives_survive_the_window() {
        // R202/#159：留档三态——空工程快照"没留过"；写两笔后逐字读回；problems 覆写＝最新态。
        let root = std::env::temp_dir().join(format!("vv-clog-{}", crate::audit::trace_id()));
        fs::create_dir_all(&root).unwrap();
        // ① 没留过：空 log、空 problems、archivedAt 为 null（与"留了但空"分得开）
        {
            let snap = compile_log_snapshot_at(&root);
            assert_eq!(snap["log"], json!(""));
            assert_eq!(snap["problems"].as_array().unwrap().len(), 0);
            assert!(
                snap["archivedAt"].is_null(),
                "没留过＝null，⛔ 拿 0 或当前时间冒充"
            );
        }
        // ② 追加两笔原文＝逐字拼接（宿主不加工）
        {
            append_output_at(
                &root,
                json!({ "text": "== yosys 第一轮 ==\nERROR: syntax" }),
            )
            .unwrap();
            append_output_at(&root, json!({ "text": "\n== 第二轮 ==\nok" })).unwrap();
            let snap = compile_log_snapshot_at(&root);
            assert_eq!(
                snap["log"].as_str().unwrap(),
                "== yosys 第一轮 ==\nERROR: syntax\n== 第二轮 ==\nok"
            );
            assert!(!snap["archivedAt"].is_null(), "留过就有时间戳");
        }
        // ③ problems 覆写＝只有最新态（空数组也照落——清空的态也是态）
        {
            publish_problems_at(
                &root,
                json!({ "items": [{ "line": 3, "text": "no such module" }] }),
            )
            .unwrap();
            let snap = compile_log_snapshot_at(&root);
            assert_eq!(snap["problems"].as_array().unwrap().len(), 1);
            publish_problems_at(&root, json!({ "items": [] })).unwrap();
            let snap2 = compile_log_snapshot_at(&root);
            assert_eq!(
                snap2["problems"].as_array().unwrap().len(),
                0,
                "清空后不让旧问题诈尸"
            );
            assert!(
                publish_problems_at(&root, json!({ "items": "不是数组" })).is_err(),
                "形状错要当场拒"
            );
        }
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn compile_log_cap_keeps_the_tail_not_the_middle() {
        // 超帽裁头留尾＋标记行，且裁点落在 UTF-8 边界（半截多字节字符＝整档坏）
        let root = std::env::temp_dir().join(format!("vv-clogcap-{}", crate::audit::trace_id()));
        fs::create_dir_all(&root).unwrap();
        let big = "编".repeat(100000); // 300KB UTF-8，超 256KB 帽
        append_output_at(&root, json!({ "text": &big })).unwrap();
        append_output_at(&root, json!({ "text": "TAIL-最后一轮" })).unwrap();
        let snap = compile_log_snapshot_at(&root);
        let log = snap["log"].as_str().unwrap();
        assert!(
            log.starts_with("[vv] 前 "),
            "超帽必须留裁断标记：{}",
            log.chars().take(20).collect::<String>()
        );
        assert!(log.ends_with("TAIL-最后一轮"), "尾必须保住");
        assert!(log.len() < big.len(), "确实裁了");
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn gate_denies_missing_required_arg() {
        let e = check_required("newDoc", &json!({})).expect_err("缺 name 必须当场拒");
        assert!(e.starts_with("[API_BAD_ARGS]"), "拒单⛔ 带机读码: {e}");
        assert!(e.contains("name"), "缺的实参名要说出口: {e}");
        assert!(check_required("newDoc", &json!({ "name": "x" })).is_ok());
        assert!(
            check_required("getConfig", &Value::Null).is_ok(),
            "无必填颗⛔ 被误伤"
        );
    }

    /// R308／#193：**RPC 线**（webview→宿主）运行时回包键集——桌面那一翼的**两向**钉。
    /// 扩展壳那一翼住在 `tests/unit/twoShellRpcReplyFaces.test.ts`：两翼吃名册里**同一颗请求**
    /// （`method`＋`args`＋`seed` 那批工程内档），比的是交回来的顶层键集。
    /// 为什么这颗要真跑 `rpc_reply` 而⛔ 再写一份形状表：那张脸此前只有**静态方法名对账**问过
    /// （`tauriMirror`），而人面（画布／首页）每天吃的就是它——名册说一套而实体交另一套，只有真打量得出。
    /// R318-R321／#193 后的射程：State-only 七臂＋写盘族四臂已化 root 直调（成功支真写盘/真读盘，两壳成对）；
    /// R324-R325／#193① 起真起窗/spawn 六臂（saveExportFile/revealLastExport/jumpToSource/agentRun/openDoc/newDoc）
    /// 的成功支也进射程——桌面翼的宿主效应走 `SpawnFx` 记录器（另存框＝名册 `deskPick` 预置答案、
    /// `pre` 那批先打种出前置态；真窗/spawn 本体仍归真机§6 点验单③）。R325 把最后一颗 AppHandle 臂
    /// （newDoc）也拆进效应缝：`desktop`（DesktopCall）回调整颗拆除——dispatch 里再无宿主壳臂，
    /// 「回调被摸到就红」那颗哨兵随参数一起退役；剩 agentConfig 单列名册 notInScope（by-design 终局）。
    /// `dataShape:"null"` 案（publishProblems/appendOutput 两壳同交 null）＝键在信封、值为空，
    /// 也算一张成对的脸：这翼显式验 `data` 真 null（⛔ 假装漏验）。
    #[test]
    fn rpc_line_replies_pair_across_the_two_shells() {
        let roster: Value = serde_json::from_str(include_str!("../../shared/rpcReplyFaces.json"))
            .expect("shared/rpcReplyFaces.json ⛔ 合法 json（RPC 线成对尺当场失明）");
        let cases = roster
            .get("cases")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        assert!(
            cases.len() >= 8,
            "名册读空＝这把尺⛔ 开火（现读 {} 案）",
            cases.len()
        );

        let keys_of = |v: &Value| -> Vec<String> {
            v.as_object()
                .map(|m| m.keys().cloned().collect::<Vec<String>>())
                .unwrap_or_default()
        };
        let declared = |v: &Value| -> Vec<String> {
            v.as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default()
        };
        let diff = |a: &[String], b: &[String]| -> Vec<String> {
            a.iter().filter(|k| !b.contains(k)).cloned().collect()
        };

        let mut fails: Vec<String> = Vec::new();
        let mut done = 0usize;
        for (i, c) in cases.iter().enumerate() {
            let label = c
                .get("case")
                .and_then(|v| v.as_str())
                .unwrap_or("(无名案)")
                .to_string();
            let fails_before = fails.len();
            let root = std::env::temp_dir().join(format!(
                "vv-rpcpair-{}-{}",
                std::process::id(),
                trace_id()
            ));
            fs::create_dir_all(&root).unwrap();
            for s in c
                .get("seed")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                let rel = s.get("rel").and_then(|v| v.as_str()).unwrap_or("");
                if rel.is_empty() {
                    continue;
                }
                let p = root.join(rel);
                if let Some(d) = p.parent() {
                    fs::create_dir_all(d).unwrap();
                }
                fs::write(&p, s.get("text").and_then(|v| v.as_str()).unwrap_or("")).unwrap();
            }

            // R324／#193①：六臂成功支的桌面翼效应＝SpawnFx 记录器——另存框按名册 `deskPick` 预置答案
            // （"(取消)"＝用户放弃的正当下落；没预置而臂又真要弹框＝案配错了，红得出来而⛔ 静默当取消），
            // 落点/explorer/agent/开档＝记录器（真窗/spawn 本体归真机③）。R325 起 `desktop` 参数整颗拆除：
            // dispatch 再无宿主壳臂可摸，那颗「被摸到就红」的哨兵随参数一起退役。
            let pick_answer: std::cell::RefCell<Option<Option<PathBuf>>> =
                std::cell::RefCell::new(None);
            let landed: std::cell::RefCell<Option<PathBuf>> = std::cell::RefCell::new(None);
            let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let runs: std::cell::RefCell<Vec<(PathBuf, Value)>> =
                std::cell::RefCell::new(Vec::new());
            let opened: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            // R320／#193①：写盘族四臂溶解后「写完必推」那半从 AppHandle 里拆成了 op 名——这里记下来
            // 与名册 `deskPush` 对（推送本体＝emit 送达归真机③；这格保的是 op 在场，写完静默＝R167b 那颗事故重演）。
            let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
            let fx = SpawnFx {
                pick_export: &|safe: &str| match pick_answer.borrow_mut().take() {
                    None => Err(format!("这案没预置 deskPick（另存框预置答案缺失）: {safe}")),
                    Some(None) => Ok(None),
                    Some(Some(p)) => Ok(Some(p)),
                },
                record_landing: &|p: &Path| *landed.borrow_mut() = Some(p.to_path_buf()),
                last_export: &|| landed.borrow().clone(),
                open_path: &|arg: &str| {
                    opens.borrow_mut().push(arg.to_string());
                    Ok(())
                },
                run_agent: &|cwd: &Path, a: Value| runs.borrow_mut().push((cwd.to_path_buf(), a)),
                open_doc: &|rel: &str| {
                    opened.borrow_mut().push(rel.to_string());
                    Ok(())
                },
            };
            let set_pick = |v: Option<&Value>| {
                *pick_answer.borrow_mut() = match v.and_then(|x| x.as_str()) {
                    None => None,
                    Some("(取消)") => Some(None),
                    Some(name) => Some(Some(root.join(name))),
                };
            };
            // pre：名册 `pre` 那批先打（reveal 要先有一次导出、jump 要先有源码……）——每发都要 ok:true
            // 才轮到主案：前置态种不出来＝这案量了个寂寞。
            let mut pre_ok = true;
            for p in c
                .get("pre")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default()
            {
                set_pick(p.get("deskPick"));
                let parsed = json!({ "vvh": "req", "id": format!("pre{i}"), "method": p["method"], "args": p["args"].clone() });
                let env = rpc_reply(
                    &root,
                    &parsed,
                    &|op| pushes.borrow_mut().push(op.to_string()),
                    &fx,
                );
                if env["ok"] != json!(true) {
                    fails.push(format!(
                        "{label}：pre {} 没打成（{}）＝前置态种不出来，主案量了个寂寞",
                        p["method"],
                        env["error"].as_str().unwrap_or("")
                    ));
                    pre_ok = false;
                    break;
                }
                pushes.borrow_mut().clear();
            }
            if !pre_ok {
                fs::remove_dir_all(&root).ok();
                continue;
            }

            let req_id = format!("req{}", i);
            let parsed = json!({ "vvh": "req", "id": req_id, "method": c["method"], "args": c["args"].clone() });
            set_pick(c.get("deskPick"));
            let env = rpc_reply(
                &root,
                &parsed,
                &|op| pushes.borrow_mut().push(op.to_string()),
                &fx,
            );
            let want_push: Vec<String> = c
                .get("deskPush")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            let got_push = pushes.borrow().clone();
            if got_push != want_push {
                fails.push(format!(
                    "{label}｜写完必推分岔：桌面推了 {:?} 而名册要 {:?}",
                    got_push, want_push
                ));
            }
            if env["vvh"] != json!("res") {
                fails.push(format!("{label}：信封不是 vvh=res：{env}"));
            }
            if env["id"] != json!(req_id.as_str()) {
                fails.push(format!("{label}：回包没照实带请求那颗 id"));
            }
            let trace = env.get("trace").and_then(|v| v.as_str()).unwrap_or("");
            if trace.len() != 8 || !trace.chars().all(|ch| ch.is_ascii_hexdigit()) {
                fails.push(format!(
                    "{label}：信封缺那颗 8 位十六进制追踪号（人手里那串对不上账）：{trace}"
                ));
            }

            let want_env = declared(&c["deskEnvelope"]);
            let got_env = keys_of(&env);
            let (e_missing, e_extra) = (diff(&want_env, &got_env), diff(&got_env, &want_env));
            if !e_missing.is_empty() || !e_extra.is_empty() {
                fails.push(format!(
                    "{label}｜信封键集分岔：名册缺 ${}／桌面多 ${}（桌面实交 {:?} ↔ 名册 {:?}）",
                    e_missing.join(","),
                    e_extra.join(","),
                    got_env,
                    want_env
                ));
            }

            let want_ok = c["expect"].as_str().unwrap_or("ok") == "ok";
            if env["ok"] != json!(want_ok) {
                fails.push(format!(
                    "{label}：桌面答了相反的下落（expect={} 而 ok={}，句子：{}）",
                    want_ok,
                    env["ok"],
                    env["error"].as_str().unwrap_or("")
                ));
            }
            if want_ok {
                // R318：dataShape:"null" 案＝两壳都交 null（键在信封、值为空）；对象案 data 必是对象、键集两向比。
                // R320／#193①：`"array"`／`"string"` 案＝没有键集可量，**值**就是那张脸——名册 `deskDataExact`
                // 保序逐字成对（copyToSandbox/importLegacyData 的回落点名清单、setDocBindings 的表名）。
                let shape = c.get("dataShape").and_then(|v| v.as_str()).unwrap_or("");
                let data = env.get("data").cloned().unwrap_or(Value::Null);
                match shape {
                    "null" => {
                        if !data.is_null() {
                            fails.push(format!("{label}：dataShape=null＝桌面 data 该交 null（实交 {}）", data));
                        }
                    }
                    "array" | "string" => {
                        match c.get("deskDataExact") {
                            None => fails.push(format!("{label}：dataShape={shape} 的案缺 deskDataExact＝值就是那张脸，⛔ 漏验")),
                            Some(want) => {
                                if data != *want {
                                    fails.push(format!("{label}｜dataShape={shape} 值分岔：名册要 {} 而桌面交 {}", want, data));
                                }
                            }
                        }
                    }
                    _ => {
                        if !data.is_object() {
                            fails.push(format!("{label}：ok 那支 data 该是对象（实交 {}）", data));
                        } else {
                            let got_data = keys_of(&data);
                            let want_data = declared(&c["deskData"]);
                            let (d_missing, d_extra) = (diff(&want_data, &got_data), diff(&got_data, &want_data));
                            if !d_missing.is_empty() || !d_extra.is_empty() {
                                fails.push(format!("{label}｜data 键集分岔：契约/名册里查无 ${}／桌面多 ${}（桌面实交 {:?} ↔ 名册 {:?}）",
                                    d_missing.join(","), d_extra.join(","), got_data, want_data));
                            }
                        }
                    }
                }
                // R319／#193②：嵌套逐字段——名册 `deskNested` 每条点路径在 data 里真可达且键集两向钉死；
                // `path[]`＝数组元素的键集，⛔ 空数组过闸（种档要真种出元素可比——「漏验＝绿」那族）。
                let nested = c
                    .get("deskNested")
                    .and_then(|v| v.as_object())
                    .cloned()
                    .unwrap_or_default();
                for (path, want_v) in &nested {
                    let want_keys = declared(want_v);
                    let is_elem = path.ends_with("[]");
                    let mut cur = env.get("data").cloned().unwrap_or(Value::Null);
                    for seg in (if is_elem {
                        &path[..path.len() - 2]
                    } else {
                        path.as_str()
                    })
                    .split('.')
                    .filter(|s| !s.is_empty())
                    {
                        cur = cur.get(seg).cloned().unwrap_or(Value::Null);
                    }
                    if is_elem {
                        let arr = match cur.as_array() {
                            Some(a) if !a.is_empty() => a.clone(),
                            _ => {
                                fails.push(format!("{label}｜deskNested {path}：空数组/非数组＝元素键集无从对（种档要真种出元素可比）"));
                                continue;
                            }
                        };
                        for (j, el) in arr.iter().enumerate() {
                            let got = keys_of(el);
                            let (m, x) = (diff(&want_keys, &got), diff(&got, &want_keys));
                            if !m.is_empty() || !x.is_empty() {
                                fails.push(format!("{label}｜deskNested {path}[{j}] 键集分岔：名册缺 {:?}／桌面多 {:?}", m, x));
                            }
                        }
                    } else if !cur.is_object() {
                        fails.push(format!(
                            "{label}｜deskNested {path}：路径⛔ 可达（交回 {}）",
                            cur
                        ));
                    } else {
                        let got = keys_of(&cur);
                        let (m, x) = (diff(&want_keys, &got), diff(&got, &want_keys));
                        if !m.is_empty() || !x.is_empty() {
                            fails.push(format!(
                                "{label}｜deskNested {path} 键集分岔：名册缺 {:?}／桌面多 {:?}",
                                m, x
                            ));
                        }
                    }
                }
            } else {
                let want_code = c["expectCode"].as_str().unwrap_or("");
                let got_code = env.get("code").and_then(|v| v.as_str()).unwrap_or("");
                if got_code != want_code {
                    fails.push(format!(
                        "{label}：拒码分岔＝期望 {} 而桌面交 {}（句子：{}）",
                        want_code,
                        if got_code.is_empty() {
                            "(缺 code)"
                        } else {
                            got_code
                        },
                        env["error"].as_str().unwrap_or("")
                    ));
                }
                if env.get("data").is_some() {
                    fails.push(format!(
                        "{label}：摇头那支⛔ 该有 data 这颗键（缺＝没说，Null＝说了是空）"
                    ));
                }
            }

            // 同号审计：回包那颗 trace 必须在账上对应恰一行，且身份＝桌面用户面（desktop/ui）。
            // 只数账档（trace-*.jsonl）——append.lock（RT-27② 跨进程追加锁）是目录常驻件，非账档。
            let day_file = fs::read_dir(root.join(".vv").join("audit"))
                .map(|rd| {
                    rd.filter_map(|e| e.ok())
                        .map(|e| e.path())
                        .filter(|p| {
                            p.file_name()
                                .map(|n| {
                                    let n = n.to_string_lossy().to_string();
                                    n.starts_with("trace-") && n.ends_with(".jsonl")
                                })
                                .unwrap_or(false)
                        })
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            if day_file.len() != 1 {
                fails.push(format!(
                    "{label}：账目录里应有且只有一张当日档，实读 {} 颗＝这一格的账没法逐行对",
                    day_file.len()
                ));
            } else {
                let text = fs::read_to_string(&day_file[0]).unwrap_or_default();
                let rows: Vec<Value> = text
                    .lines()
                    .filter(|l| !l.trim().is_empty())
                    .filter_map(|l| serde_json::from_str(l).ok())
                    .collect();
                let hits: Vec<&Value> = rows
                    .iter()
                    .filter(|r| r.get("traceId").and_then(|v| v.as_str()) == Some(trace))
                    .collect();
                if hits.len() != 1 {
                    fails.push(format!(
                        "{label}：回包那颗追踪号在账上命中 {} 行（要恰一颗）",
                        hits.len()
                    ));
                } else {
                    let want_verdict = if want_ok {
                        "auto".to_string()
                    } else {
                        crate::gates::verdict_for(
                            env.get("code")
                                .and_then(|v| v.as_str())
                                .unwrap_or("HANDLER_ERROR"),
                        )
                        .to_string()
                    };
                    for (k, want) in [("subject", "desktop"), ("channel", "ui")] {
                        if hits[0].get(k).and_then(|v| v.as_str()).unwrap_or("") != want {
                            fails.push(format!(
                                "{label}：账上 {}={} 而人面那一枪要 {}",
                                k, hits[0][k], want
                            ));
                        }
                    }
                    if hits[0]
                        .get("verdict")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        != want_verdict
                    {
                        fails.push(format!(
                            "{label}：账上 verdict={} 与判据主人那颗（{}）不合",
                            hits[0]["verdict"], want_verdict
                        ));
                    }
                }
            }
            if fails.len() == fails_before {
                done += 1;
            }
            fs::remove_dir_all(&root).ok();
        }
        assert!(
            fails.is_empty(),
            "RPC 线桌面翼（{} 案里 {} 案当下对上）：\n{}",
            done,
            cases.len(),
            fails.join("\n")
        );
        assert_eq!(
            done,
            cases.len(),
            "真打并对上的案数掉到 {}＝这把尺八成聋了",
            done
        );
    }

    #[test]
    fn write_text_at_writes_and_snapshots_like_the_extension_tool() {
        let root =
            std::env::temp_dir().join(format!("vv-wt-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        let body = "module top; endmodule\n";
        let ok = write_text_at(&root, "top.v", body, false, "writeTextFile").expect("正常写应过");
        assert_eq!(ok["bytes"].as_u64().unwrap() as usize, body.len());
        assert_eq!(fs::read_to_string(root.join("top.v")).unwrap(), body);
        assert_eq!(ok["created"], json!(true));
        // 方向 A（2026-11-05 用户拍板，对齐扩展壳 L345-346 的摘闸）：已在盘上不带 overwrite＝**放行**——
        // 硬约束：回退网兜底是**可验证事实**（⛔ 注释口号）：快照槽号非空 ∧ 槽内字节＝旧文 ∧ 新文照落。
        let again = write_text_at(
            &root,
            "top.v",
            "module v2; endmodule\n",
            false,
            "writeTextFile",
        )
        .expect("已在盘上不带 overwrite＝放行（方向 A：留版兜底，⛔ 盲盖）");
        let seq = again["snapshot"]
            .as_u64()
            .expect("覆写在盘档＝快照槽非空（能回退是可验证事实）");
        let slot = root
            .join(".vv")
            .join("snapshots")
            .join(seq.to_string())
            .join("top.v");
        assert_eq!(
            fs::read_to_string(&slot).unwrap(),
            body,
            "槽里那版就是覆写前的旧文"
        );
        assert_eq!(
            fs::read_to_string(root.join("top.v")).unwrap(),
            "module v2; endmodule\n",
            "新文照落"
        );
        assert_eq!(again["created"], json!(false), "覆写成功＝created 翻假");
        // R386 放宽：扩展名任意（.json 配置档是头号正主；.djs 也照写——任意扩展名没有例外，
        // 画布档的"新建"仍归 newDoc 管，这里只管"指向哪颗写哪颗"）。
        let json_ok = write_text_at(&root, "config.json", "{\"a\":1}", false, "writeTextFile")
            .expect("R386：.json 要能写");
        assert_eq!(json_ok["bytes"], json!(7));
        let djs_ok = write_text_at(&root, "a.djs", "{\"cells\":[]}", true, "writeTextFile")
            .expect("R386：扩展名任意（含 .djs）");
        assert_eq!(
            fs::read_to_string(root.join("a.djs")).unwrap(),
            "{\"cells\":[]}"
        );
        let _ = djs_ok;
        // R476：R474 把写面闸换成完整性集（只 .git/.vv），这两颗旧「依赖/点开头目录要拒」是
        // 又一处漏随迁（TS 侧 extensionHost R190/N4 同批已换）。改成「完整性拒 + 依赖放行」对照：
        // 完整性目录在落笔前被闸住；依赖/点开头目录先建父目录再写真放行（旧尺回潮＝红）。
        assert!(
            write_text_at(&root, ".git/config", "x", false, "writeTextFile")
                .expect_err("完整性目录要拒")
                .contains("完整性目录")
        );
        assert!(
            write_text_at(&root, ".vv/audit/x.jsonl", "x", false, "writeTextFile")
                .expect_err("完整性目录要拒")
                .contains("完整性目录")
        );
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::create_dir_all(root.join(".gitly")).unwrap();
        assert!(
            write_text_at(&root, "node_modules/x.v", "x", false, "writeTextFile").is_ok(),
            "R476：依赖目录该放行"
        );
        assert!(
            write_text_at(&root, ".gitly/x.v", "x", false, "writeTextFile").is_ok(),
            "R476：点开头目录该放行"
        );
        assert!(
            write_text_at(&root, "sub/gone.v", "x", false, "writeTextFile")
                .expect_err("父目录不在要喊住")
                .starts_with("[API_NOT_FOUND]")
        );
        // 读写帽对齐（任务一）钉：旧 256KB 写帽下这格＝"打得开・改得动・存不了"正主（读帽 2MB
        // 吃得下、写帽当场拒）。现在 300KB 要写得进；而帽⛔ 拆——2MB+1 照样 TOO_LARGE（错误码语义不变）。
        let mid = "x".repeat(300 * 1024);
        assert_eq!(
            write_text_at(&root, "mid.v", &mid, false, "writeTextFile")
                .expect("300KB 在读写帽（2MB）以内要写得进")["bytes"],
            json!(mid.len())
        );
        let big = "x".repeat((TEXT_WRITE_CAP + 1) as usize);
        assert!(write_text_at(&root, "big.v", &big, false, "writeTextFile")
            .expect_err("超帽要拒")
            .starts_with("[API_TOO_LARGE]"));
        fs::remove_dir_all(&root).ok();
    }

    /// 编码往返闸（5ad6929 桌面镜像）：在档非 UTF-8（GBK 两字节／UTF-16LE 带 BOM）整写＝拒，
    /// 盘上原字节原封（拒在落笔前＝快照层都没走到）；UTF-8 中文／纯 ASCII／UTF-8 BOM／新建四正件照过
    /// （⛔ 误杀）。反向自证：摘 `from_utf8` 那颗闸＝GBK/UTF-16 两负件当场被覆写（盘上字节换形态）＝红。
    #[test]
    fn write_text_refuses_non_utf8_targets_instead_of_silently_replacing_their_bytes() {
        let root =
            std::env::temp_dir().join(format!("vv-enc-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        // GBK「中断」＝D6D0 CFB6（D0 不是合法 continuation＝严格解码必炸）
        fs::write(root.join("gbk.txt"), [0xD6u8, 0xD0, 0xCF, 0xB6]).unwrap();
        let e = write_text_at(&root, "gbk.txt", "new\n", true, "fs.writeTextFile")
            .expect_err("GBK 在档要拒");
        assert!(
            e.starts_with("[API_BAD_REQUEST]"),
            "码＝BAD_REQUEST（同码裁断）: {e}"
        );
        assert!(
            e.contains("不是合法 UTF-8") && e.contains("以编码保存"),
            "拒句指路转存: {e}"
        );
        assert_eq!(
            fs::read(root.join("gbk.txt")).unwrap(),
            vec![0xD6, 0xD0, 0xCF, 0xB6],
            "拒后盘上原字节原封"
        );
        assert!(
            !root.join(".vv/snapshots").exists(),
            "拒在落笔前＝快照层都没走到"
        );
        // UTF-16LE（BOM＋「中」）同拒
        fs::write(root.join("u16.txt"), [0xFF, 0xFE, 0x2D, 0x4E]).unwrap();
        assert!(
            write_text_at(&root, "u16.txt", "x", true, "fs.writeTextFile")
                .expect_err("UTF-16 在档要拒")
                .starts_with("[API_BAD_REQUEST]")
        );
        // 四正件照过：UTF-8 中文／纯 ASCII／UTF-8 BOM 头／新建
        fs::write(root.join("u8.txt"), "模块 = 1;\n".as_bytes()).unwrap();
        write_text_at(&root, "u8.txt", "模块 = 2;\n", true, "fs.writeTextFile")
            .expect("UTF-8 中文照过");
        fs::write(root.join("ascii.txt"), b"plain\n").unwrap();
        write_text_at(&root, "ascii.txt", "next\n", true, "fs.writeTextFile").expect("ASCII 照过");
        fs::write(root.join("bom.txt"), b"\xEF\xBB\xBFmodule b; endmodule\n").unwrap();
        write_text_at(
            &root,
            "bom.txt",
            "\u{feff}module b2; endmodule\n",
            true,
            "fs.writeTextFile",
        )
        .expect("UTF-8 BOM 合法照过");
        write_text_at(&root, "fresh.txt", "new\n", true, "fs.writeTextFile")
            .expect("新建没这闸的事");
        fs::remove_dir_all(&root).ok();
    }

    /// A2（红队 2026-11-07 穿透②）回归钉：工程内 junction 指向工程外 ⇒ 共享落笔层五颗
    /// （writeTextFile/createFile/createFolder/renamePath 落点/copyPath 落点）全拒 BAD_REQUEST，
    /// 工程外一颗字节不动。修前＝writeTextFile 点头后静默落到工程外（红队真机实证）。
    /// 反向自证：摘掉五处 `refuse_link_escape` 任一行＝那颗枪全落到 outside/ ＝本格红。
    /// 对照双枪：根内普通路径照过（闸⛔ 全瞎）；根内链接指**根内**照过（反例不拒）。
    #[cfg(windows)]
    #[test]
    fn link_escape_write_family_all_refused_and_nothing_lands_outside() {
        let root =
            std::env::temp_dir().join(format!("vv-link-{}-{}", std::process::id(), trace_id()));
        let outside =
            std::env::temp_dir().join(format!("vv-link-out-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(root.join("a.v"), "module a; endmodule\n").unwrap();
        // 起真 junction（mklink /J ⛔ 要管理员——junction 与 symlink 的权限不是一档；
        // mcpserver 那族 P1-② 钉同一招）
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("linkout"))
            .arg(&outside)
            .status()
            .expect("mklink 起不了");
        assert!(
            st.success(),
            "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）"
        );
        let no_push = |_: &str| {};
        // ① 写正文（A2 正主——deskLocal 与 MCP fs.writeTextFile 同吃这颗）
        let e1 = write_text_at(
            &root,
            "linkout/wt.v",
            "module w; endmodule\n",
            false,
            "writeTextFile",
        )
        .expect_err("junction 透写要拒");
        assert!(
            e1.starts_with("[API_BAD_REQUEST]") && e1.contains("工程外"),
            "链接逃逸＝BAD_REQUEST 且说人话: {e1}"
        );
        // ② 建空档
        let e2 = create_file_at(&root, json!({ "path": "linkout/cf.v" }))
            .expect_err("junction 透建要拒");
        assert!(e2.starts_with("[API_BAD_REQUEST]"), "{e2}");
        // ③ 建夹——父链经链接与「链接本体当落点」两格都要拒
        let e3 = create_folder_at(&root, json!({ "path": "linkout/sub" }))
            .expect_err("junction 下建夹要拒");
        assert!(e3.starts_with("[API_BAD_REQUEST]"), "{e3}");
        let e3b = create_folder_at(&root, json!({ "path": "linkout" }))
            .expect_err("链接本体当落点也要拒（幂等早退⛔ 把它瞒成 ok）");
        assert!(e3b.starts_with("[API_BAD_REQUEST]"), "{e3b}");
        // ④ 改名落点（搬走＝源头也没了，比写更贵）
        let e4 = rename_path_at(
            &root,
            &no_push,
            json!({ "from": "a.v", "to": "linkout/a.v" }),
        )
        .expect_err("改名落点经 junction 要拒");
        assert!(e4.starts_with("[API_BAD_REQUEST]"), "{e4}");
        // ⑤ 拷贝落点
        let e5 = copy_path_at(
            &root,
            &no_push,
            json!({ "from": "a.v", "to": "linkout/a.v", "overwrite": false }),
        )
        .expect_err("拷贝落点经 junction 要拒");
        assert!(e5.starts_with("[API_BAD_REQUEST]"), "{e5}");
        // 工程外一颗字节不动＋源档还在原处
        assert_eq!(
            fs::read_dir(&outside).unwrap().count(),
            0,
            "五枪拒完工程外一颗不动"
        );
        assert!(root.join("a.v").is_file(), "改名/拷贝被拒后源档原样");
        // 对照枪①：根内普通路径照过
        write_text_at(
            &root,
            "plain.v",
            "module p; endmodule\n",
            false,
            "writeTextFile",
        )
        .expect("根内普通写要照过");
        // 对照枪②：根内链接指根内＝照过（反例不拒——root 与落点都 canonicalize 后再比）
        fs::create_dir_all(root.join("real_dir")).unwrap();
        let st2 = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("linkin"))
            .arg(root.join("real_dir"))
            .status()
            .unwrap();
        assert!(st2.success());
        write_text_at(
            &root,
            "linkin/inner.v",
            "module i; endmodule\n",
            false,
            "writeTextFile",
        )
        .expect("根内链接指根内＝照过");
        assert!(
            root.join("real_dir").join("inner.v").is_file(),
            "真落点在根内那颗真目录里"
        );
        fs::remove_dir_all(&root).ok(); // junction 本体 remove_dir_all 只摘链接⛔ 跟进去
        fs::remove_dir_all(&outside).ok();
    }

    /// R452/#219・M1a（R451 审查批）：copyPath 的 **src 半边**漏链接逃逸闸——写臂
    /// （write_text_at/create_file_at）与 dst 落点早有 `refuse_link_escape`，from 只吃词法层
    /// `api_rel`：工程内预置 junction 指工程外，from 点它 ⇒ `fs::metadata`/`read_dir`/`fs::read`
    /// 全跟链接，**工程外整树静默拷进工程**（读面逃逸——红队 A2 只打了写面）。修＝src 同款闸；
    /// canon 落工程内的链接照过（反例不拒——A2 对照枪②同款）。反向自证：摘 src 那行闸＝
    /// stolen/ 里躺进工程外的 secret.v＝本格红。
    #[cfg(windows)]
    #[test]
    fn copy_path_source_escape_through_junction_is_refused() {
        let root =
            std::env::temp_dir().join(format!("vv-r452src-{}-{}", std::process::id(), trace_id()));
        let outside = std::env::temp_dir().join(format!(
            "vv-r452src-out-{}-{}",
            std::process::id(),
            trace_id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.v"), "module s; endmodule\n").unwrap();
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("linkout"))
            .arg(&outside)
            .status()
            .expect("mklink 起不了");
        assert!(
            st.success(),
            "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）"
        );
        let no_push = |_: &str| {};
        // 病形正主：from=工程内 junction 指工程外——目录支整树拷进＝读面逃逸
        let e1 = copy_path_at(
            &root,
            &no_push,
            json!({ "from": "linkout", "to": "stolen", "overwrite": false }),
        )
        .expect_err("src 经 junction 落工程外＝要拒（写臂同款闸）");
        assert!(
            e1.starts_with("[API_BAD_REQUEST]") && e1.contains("工程外"),
            "逃逸＝BAD_REQUEST 且说人话: {e1}"
        );
        assert!(!root.join("stolen").exists(), "拷贝落点⛔ 被建出来");
        // 对照：工程内链接指工程内＝照拷（反例不拒——canon 两边都在根下）
        fs::create_dir_all(root.join("real_dir")).unwrap();
        fs::write(
            root.join("real_dir").join("inner.v"),
            "module i; endmodule\n",
        )
        .unwrap();
        let st2 = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("linkin"))
            .arg(root.join("real_dir"))
            .status()
            .unwrap();
        assert!(st2.success());
        let ok = copy_path_at(
            &root,
            &no_push,
            json!({ "from": "linkin", "to": "linkin_copy", "overwrite": false }),
        )
        .expect("根内链接指根内＝照拷");
        assert!(
            root.join("linkin_copy").join("inner.v").is_file(),
            "拷的是目标树内容: {ok}"
        );
        fs::remove_dir_all(&root).ok(); // junction 本体 remove_dir_all 只摘链接⛔ 跟进去
        fs::remove_dir_all(&outside).ok();
    }

    /// R515（zcode-found 17 号档 M1·免卡写面）：agent 面 save_export_at 此前是全免卡链上
    /// 唯一没戴帽的写通道——`.git/hooks/pre-commit` 种仓载荷／`.vv` 伪账／巨型载荷三路全裸。
    /// 两牙从写族移植：完整性目录拒（with_tail=false＝文件面）＋2MB 帽（TEXT_WRITE_CAP 单源）。
    /// 反向自证：摘 refuse_excluded_dirs 那行＝种仓直落＝本格红；摘 TEXT_WRITE_CAP 那行＝
    /// 巨型载荷直落＝本格红。人面（save_export_ui_at）不辖（spawn_fx ① 那格继续钉人面形状）。
    #[test]
    fn save_export_agent_face_refuses_excluded_dirs_and_over_cap_payload() {
        let root =
            std::env::temp_dir().join(format!("vv-r515m1-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        let no_push = |_: &str| {};
        // ① 完整性目录拒：种仓正主（.git/hooks/pre-commit）与 .vv 伪账两路
        let e1 = save_export_at(
            &root,
            &no_push,
            json!({ "defaultName": ".git/hooks/pre-commit", "base64": B64.encode(b"payload") }),
        )
        .expect_err("种 .git/pre-commit 要拒");
        assert!(
            e1.starts_with("[API_BAD_REQUEST]") && e1.contains("完整性目录"),
            "{e1}"
        );
        let e2 = save_export_at(
            &root,
            &no_push,
            json!({ "defaultName": ".vv/audit/fake.jsonl", "base64": B64.encode(b"{}") }),
        )
        .expect_err("种 .vv 伪账要拒");
        assert!(e2.starts_with("[API_BAD_REQUEST]"), "{e2}");
        assert!(
            !root.join(".git").exists() && !root.join(".vv").exists(),
            "拒在落笔前＝两颗目录都没被建出来"
        );
        // ② 2MB 帽（TEXT_WRITE_CAP 单源＝写族同值；超一字节＝TOO_LARGE）
        let huge = vec![b'x'; TEXT_WRITE_CAP as usize + 1];
        let e3 = save_export_at(
            &root,
            &no_push,
            json!({ "defaultName": "huge.bin", "base64": B64.encode(&huge) }),
        )
        .expect_err("超帽载荷要拒");
        assert!(e3.starts_with("[API_TOO_LARGE]"), "{e3}");
        assert!(!root.join("huge.bin").exists(), "超帽拒后零落盘");
        // ③ 对照枪：正常名＋小载荷照写（闸⛔ 全瞎）
        let out = save_export_at(
            &root,
            &no_push,
            json!({ "defaultName": "out.bin", "base64": B64.encode(b"ok") }),
        )
        .unwrap();
        assert_eq!(out["savedAs"], json!("out.bin"));
        assert_eq!(
            fs::read(root.join("out.bin")).unwrap(),
            b"ok",
            "对照枪要真落盘"
        );
        // ④ 恰在帽上（＝帽）照过：边界不是 off-by-one
        let at_cap = vec![b'x'; TEXT_WRITE_CAP as usize];
        let out2 = save_export_at(
            &root,
            &no_push,
            json!({ "defaultName": "cap.bin", "base64": B64.encode(&at_cap) }),
        )
        .unwrap();
        assert_eq!(
            out2["savedAs"],
            json!("cap.bin"),
            "帽上（2MB 整）照过＝边界写对"
        );
        fs::remove_dir_all(&root).ok();
    }

    /// R515（zcode-found 17 号档 M5·出口面）：openDoc／revealPath／jumpToSource 三臂的
    /// junction 逃逸闸——工程内 junction 指根外时 `is_file`/`exists` 都跟链接（旧形三臂零卡
    /// 开/亮/跳工程外）。反向自证：摘掉任一 refuse_link_escape 行＝那颗枪摸到效应（dead_fx
    /// 当场炸）＝本格红。对照枪：根内真路径照过（闸⛔ 全瞎）。
    #[cfg(windows)]
    #[test]
    fn m5_exit_arms_refuse_junction_escape() {
        let root =
            std::env::temp_dir().join(format!("vv-r515m5-{}-{}", std::process::id(), trace_id()));
        let outside = std::env::temp_dir().join(format!(
            "vv-r515m5-out-{}-{}",
            std::process::id(),
            trace_id()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secret.v"), "module s; endmodule\n").unwrap();
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("linkout"))
            .arg(&outside)
            .status()
            .expect("mklink 起不了");
        assert!(
            st.success(),
            "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）"
        );
        // ① openDoc：经 junction 开工程外文档要拒（dead_fx 的 open_doc 面前＝摘闸那行当场炸）
        let e1 = open_doc_rel_of(&root, json!({ "path": "linkout/secret.v" }))
            .expect_err("openDoc 经 junction 要拒");
        assert!(
            e1.starts_with("[API_BAD_REQUEST]") && e1.contains("工程外"),
            "{e1}"
        );
        // ② revealPath：经 junction 亮工程外要拒（dead_fx 的 open_path 面前＝摘闸那行真起 explorer 前炸）
        let e2 = reveal_path_at(&root, &json!({ "path": "linkout/secret.v" }), &dead_fx())
            .expect_err("revealPath 经 junction 要拒");
        assert!(
            e2.starts_with("[API_BAD_REQUEST]") && e2.contains("工程外"),
            "{e2}"
        );
        // ③ jumpToSource：经 junction 跳工程外档要拒
        let e3 = jump_to_source_at(&root, json!({ "file": "linkout/secret.v" }), &dead_fx())
            .expect_err("jumpToSource 经 junction 要拒");
        assert!(
            e3.starts_with("[API_BAD_REQUEST]") && e3.contains("工程外"),
            "{e3}"
        );
        // 对照枪：根内真路径照过（在场闸先放行，junction 闸只挡逃逸——反例不拒）
        fs::write(root.join("real.v"), "module r; endmodule\n").unwrap();
        let ok1 = open_doc_rel_of(&root, json!({ "path": "real.v" })).expect("根内真路径照过");
        assert_eq!(ok1, "real.v");
        let opens: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let fx = SpawnFx {
            pick_export: &dead_pick,
            record_landing: &dead_landing,
            last_export: &dead_last,
            open_path: &|a: &str| {
                opens.borrow_mut().push(a.to_string());
                Ok(())
            },
            run_agent: &dead_agent,
            open_doc: &dead_opendoc,
        };
        reveal_path_at(&root, &json!({ "path": "real.v" }), &fx).expect("根内 reveal 照过");
        jump_to_source_at(&root, json!({ "file": "real.v" }), &fx).expect("根内 jump 照过");
        assert_eq!(opens.borrow().len(), 2, "对照两枪各起一次效应（闸⛔ 全瞎）");
        fs::remove_dir_all(&root).ok(); // junction 本体 remove_dir_all 只摘链接⛔ 跟进去
        fs::remove_dir_all(&outside).ok();
    }

    /// R452/#219・L1（R451 审查批）：walk_subtree 的链接条目（junction/symlink）旧形
    /// `is_dir`/`is_file` 两不进＝**静默丢**——copyPath 整夹拷完回包报 files 数，链接那颗
    /// 悄悄没拷、用户以为拷全了。修＝⛔ 跟（环/外锚纪律照旧——L5828「不走进也不上报」同族）、
    /// **回包点名**（`links` 字段，非空才带＝不动形状基准）。反向自证：摘 links 收集＝
    /// 回包无 links 字段＝本格红（静默丢现形）。
    #[cfg(windows)]
    #[test]
    fn copy_path_names_symlink_entries_it_refuses_to_follow() {
        let root =
            std::env::temp_dir().join(format!("vv-r452l1-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::create_dir_all(root.join("real_dir")).unwrap();
        fs::write(root.join("sub").join("plain.v"), "module p; endmodule\n").unwrap();
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("sub").join("jlink"))
            .arg(root.join("real_dir"))
            .status()
            .expect("mklink 起不了");
        assert!(st.success());
        let no_push = |_: &str| {};
        let resp = copy_path_at(
            &root,
            &no_push,
            json!({ "from": "sub", "to": "subcopy", "overwrite": false }),
        )
        .expect("树里有链接＝照拷其余，⛔ 整单拒");
        let links = resp
            .get("links")
            .and_then(|l| l.as_array())
            .expect("链接条目要回包点名（不会静默丢——用户以为拷全了）");
        assert_eq!(
            links,
            &vec![json!("sub/jlink")],
            "点名那颗 junction: {resp}"
        );
        assert!(root.join("subcopy").join("plain.v").is_file(), "普通档照拷");
        assert!(
            !root.join("subcopy").join("jlink").exists(),
            "链接⛔ 跟拷（环/外锚纪律照旧）"
        );
        fs::remove_dir_all(&root).ok();
    }

    /// R452/#219・L2（R451 审查批）：from==to 精确比放行**大小写异形的同一颗**（Windows 文件
    /// 系统大小写不敏感——`a.v` ≍ `A.V`）⇒ 文件支 overwrite:true 自拷：旧字节先留一颗快照、
    /// 同字节写回＝白烧快照槽＋回包谎称拷过。修＝归一比拒单（dir_into_self L7111 同款先例；
    /// 目录支同颗另有 dst.exists 拒单罩着）。反向自证：摘归一比（退回精确比）＝自拷成功＝本格红。
    #[cfg(windows)]
    #[test]
    fn copy_path_case_insensitive_self_copy_is_refused() {
        let root =
            std::env::temp_dir().join(format!("vv-r452l2-{}-{}", std::process::id(), trace_id()));
        fs::create_dir_all(&root).unwrap();
        write_text_at(
            &root,
            "a.v",
            "module a; endmodule\n",
            false,
            "fs.writeTextFile",
        )
        .unwrap();
        let no_push = |_: &str| {};
        let e = copy_path_at(
            &root,
            &no_push,
            json!({ "from": "a.v", "to": "A.V", "overwrite": true }),
        )
        .expect_err("大小写异形的同一颗＝自拷要拒（白烧快照槽）");
        assert!(
            e.starts_with("[API_BAD_REQUEST]") && e.contains("同一颗"),
            "{e}"
        );
        // 对照：真不同的两颗照拷
        copy_path_at(
            &root,
            &no_push,
            json!({ "from": "a.v", "to": "b.v", "overwrite": false }),
        )
        .expect("不同名照拷");
        assert_eq!(
            fs::read_to_string(root.join("b.v")).unwrap(),
            "module a; endmodule\n",
            "字节原样"
        );
        fs::remove_dir_all(&root).ok();
    }

    /// RT-11③（红队套件 2026-11-08）：8.3 短名盖正档——已在盘的档被**别名**点中要拒（拒单念真名）；
    /// 真名照写＝反例不拒。
    /// 8.3 别名生成是**卷设置**而⛔ 全机一律（R436 实测：D: 关＝学到长名本身、C: 开＝REDTEA~1.TXT）。
    /// 夹具跟着 TEMP 走⇒TEMP 落在关的那卷时本格恒红＝官方 `cargo test` 要看开发者机器脸色（R436 自愈：
    /// 按候选卷逐颗学一次真别名，第一颗学得到的就用它；**全学不到才喊**，⛔ 静默 skip——mklink 那颗同纪律）。
    /// 反向自证：摘掉 `refuse_link_escape` 里别名比对那段＝REDTEA~1 直盖正档＝本格红。
    #[cfg(windows)]
    #[test]
    fn short_name_alias_overwrite_is_refused_with_the_true_name() {
        let long_rel = "redteam-secret-longname.txt";
        let mut bases = vec![std::env::temp_dir()];
        if let Ok(p) = std::env::var("USERPROFILE") {
            bases.push(Path::new(&p).join("AppData").join("Local").join("Temp"));
        }
        let mut tried: Vec<String> = Vec::new();
        let mut picked: Option<(PathBuf, String)> = None;
        for base in bases {
            let root = base.join(format!("vv-shn-{}-{}", std::process::id(), trace_id()));
            if fs::create_dir_all(&root).is_err() {
                tried.push(format!("{}（建夹不成）", root.display()));
                continue;
            }
            fs::write(root.join(long_rel), "ORIGINAL\n").unwrap();
            // 学真别名（FileSystemObject.ShortName——cmd /C 的引号三削规则会吃掉内层引号＝学到的是噪音，
            // 实证过一回；PowerShell COM 没有这族坑）
            let ps = format!(
                "(New-Object -ComObject Scripting.FileSystemObject).GetFile('{}').ShortName",
                root.join(long_rel).display()
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps])
                .output()
                .expect("powershell 起不了");
            let alias = String::from_utf8_lossy(&out.stdout)
                .trim()
                .rsplit(['\\', '/'])
                .next()
                .unwrap_or("")
                .to_string();
            if alias.contains('~') {
                picked = Some((root, alias));
                break;
            }
            tried.push(format!("{} ⇒ {alias}", root.display()));
            fs::remove_dir_all(&root).ok();
        }
        let (root, alias) = picked.unwrap_or_else(|| {
            panic!(
                "候选卷全学不到 8.3 别名（{}）＝本格没法真打",
                tried.join("／")
            )
        });
        let e = write_text_at(&root, &alias, "PWNED\n", true, "writeTextFile")
            .expect_err("别名盖正档要拒");
        assert!(
            e.starts_with("[API_BAD_REQUEST]") && e.contains(long_rel),
            "拒单要念真名: {e}"
        );
        assert_eq!(
            fs::read_to_string(root.join(long_rel)).unwrap(),
            "ORIGINAL\n",
            "正档原样未动"
        );
        // 反例：真名照写（大小写异写也照过——Windows 大小写不敏感是正常面）
        write_text_at(&root, long_rel, "V2\n", true, "writeTextFile").expect("真名照写");
        write_text_at(
            &root,
            &long_rel.to_uppercase(),
            "V3\n",
            true,
            "writeTextFile",
        )
        .expect("大小写异写照过（⛔ 连坐）");
        fs::remove_dir_all(&root).ok();
    }

    /// R423（写帽批次欠账①）：doc:edit（画布自动保存）与手动保存**同帽**——帽不是第二套数字
    /// （就是 `TEXT_WRITE_CAP` 那颗常量，边界判据与 `write_text_at` 同为 `>`），拒单句子同时点名
    /// 实到字节数与上限（DocApp 的 editRefused 兜底条把 why 逐字上屏，用户要看得见"超了多少、帽在哪"）。
    #[test]
    fn doc_edit_cap_shares_the_manual_write_ceiling_and_names_both_numbers() {
        // 帽内照过：300KB＝手动写那颗"打得开・改得动・存不了"案的正主尺寸，doc 线同档放行。
        assert_eq!(
            doc_edit_cap_reject(&"x".repeat(300 * 1024)),
            None,
            "300KB 在帽内要放行"
        );
        assert_eq!(
            doc_edit_cap_reject(&"x".repeat(TEXT_WRITE_CAP as usize)),
            None,
            "恰好到帽＝过（与手动写同判据 `>`）"
        );
        let why = doc_edit_cap_reject(&"x".repeat(TEXT_WRITE_CAP as usize + 1)).expect("帽+1 要拒");
        assert!(
            why.contains("2097153") && why.contains("2097152"),
            "两颗数都要点名（实到/上限）：{why}"
        );
        assert!(
            why.contains("超帽") && why.contains("原样保留") && why.contains("还在画布上"),
            "要说清盘上没动、画布还在：{why}"
        );
    }

    /// R200／#135 收尾：桌面**用户面**写面的实参形状 reader——「没说」「说了 null」「说了数字」与
    /// 「说了要一串空的」四颗⛔ 再折成同一颗。旧形最坏的一格＝`base64` 给错类型 → `""` →
    /// `B64.decode("")` **成功** → 写出 0 字节档并把档名当成功交回（`copyToSandbox` 的 `content` 同形＝落一张空画布）。
    #[test]
    fn write_surface_arg_readers_reject_malformed_shapes_but_honor_explicit_empty() {
        // ① saveExportFile：人面与 agent 面共用同一颗 reader
        let e = export_args(&json!({ "defaultName": "a.svg" })).unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]") && e.contains("缺 base64"),
            "{e}"
        );
        let e = export_args(&json!({ "defaultName": "a.svg", "base64": 123 })).unwrap_err();
        assert!(
            e.contains("base64 要字符串，交来数字"),
            "要说得出形状，原值⛔ 进话：{e}"
        );
        assert!(export_args(&json!({ "base64": "aGk=" }))
            .unwrap_err()
            .contains("缺 defaultName"));
        let (name, bytes) = export_args(&json!({ "defaultName": "a.svg", "base64": "aGk=" }))
            .expect("合法一枪照旧过");
        assert_eq!(
            (name.as_str(), bytes.as_slice()),
            ("a.svg", &[b'h', b'i'][..])
        );
        // 正件：这颗 reader⛔ 是把合法下落也杀了——显式空串＝用户就是要一颗空的，收。
        let (_, empty) = export_args(&json!({ "defaultName": "x.bin", "base64": "" }))
            .expect("显式空正文是正当下落");
        assert!(
            empty.is_empty(),
            "显式空＝零字节，但那是调用方说出来的，不是我折出来的：{empty:?}"
        );

        // ② copyToSandbox：载荷缺键／类型不合＝拒；显式 []＝照旧收（"这批零张"是真话）
        let e = sandbox_files(&json!({})).unwrap_err();
        assert!(
            e.contains("缺 files") && e.contains("[]"),
            "报成功而⛔ 什么也没写那一族要堵住：{e}"
        );
        assert!(sandbox_files(&json!({ "files": "abc" }))
            .unwrap_err()
            .contains("files 要数组，交来字符串"));
        assert!(sandbox_files(&json!({ "files": [] }))
            .expect("显式空数组")
            .is_empty());
        let e = sandbox_files(&json!({ "files": [{ "name": "top" }] })).unwrap_err();
        assert!(
            e.contains("缺 content"),
            "没正文＝一张也没落，不能写空画布冒充成功：{e}"
        );
        assert!(
            sandbox_files(&json!({ "files": [{ "name": "top", "content": 1 }] }))
                .unwrap_err()
                .contains("content 要字符串，交来数字")
        );
        assert_eq!(
            sandbox_files(&json!({ "files": [{ "content": "" }] })).unwrap(),
            vec![("circuit".to_string(), String::new())],
            "name 缺席＝既有默认名（正当语义）；content 显式空＝合法"
        );

        // ③ importLegacyData：同一把尺；key 缺席＝不带身份搬运（X18 之前的旧档形，照旧收）
        assert!(legacy_items(&json!({ "items": [{ "name": "a" }] }))
            .unwrap_err()
            .contains("缺 content"));
        let got =
            legacy_items(&json!({ "items": [{ "name": "a", "content": "module x;" }] })).unwrap();
        assert_eq!(
            got.len(),
            1,
            "一颗搬运载荷读丢＝迁移批少落一份档而回包照旧说 written"
        );
        assert_eq!(
            (got[0].1.as_str(), got[0].2.as_str(), got[0].3.as_str()),
            ("a", "module x;", "")
        );
        assert!(
            legacy_items(&json!({ "items": [{ "name": "a", "content": "x", "key": 7 }] }))
                .unwrap_err()
                .contains("key 要字符串，交来数字")
        );
    }

    /// 审查 C3：可选布尔实参的坏类型⛔ 再静默折 false（旧形 `as_bool().unwrap_or(false)`——
    /// overwrite:"yes" 被折成 false 后报「已在盘上」＝错归因拒单；agentApproval 的 approved 同理）。
    /// 三处消费点逐颗钉：writeTextFile／copyPath（deskLocal，⛔ 在 check_arg_types 名册）／agentApproval。
    #[test]
    fn optional_bool_args_reject_malformed_instead_of_folding_to_false() {
        let root =
            std::env::temp_dir().join(format!("vv-bool-{}-{}", std::process::id(), trace_id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();

        let e = write_text_file_at(
            &root,
            json!({ "path": "a.v", "content": "x", "overwrite": "yes" }),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]") && e.contains("overwrite 要布尔，交来字符串"),
            "坏类型要当场拒且说得出形状：{e}"
        );
        let e = write_text_file_at(
            &root,
            json!({ "path": "a.v", "content": "x", "overwrite": 1 }),
        )
        .unwrap_err();
        assert!(e.contains("overwrite 要布尔，交来数字"), "{e}");

        let e = copy_path_at(
            &root,
            &|_| {},
            json!({ "from": "a.v", "to": "b.v", "overwrite": "yes" }),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]") && e.contains("copyPath 的 overwrite 要布尔"),
            "deskLocal 没名册闸，这颗是唯一一道：{e}"
        );

        let e = dispatch(
            &root,
            "agentApproval",
            json!({ "approvalId": "x", "approved": "yes" }),
            &|_| {},
            &dead_fx(),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]") && e.contains("approved 要布尔"),
            "{e}"
        );

        // 正件：缺席＝false 的既有语义不动（撞的是 NOT_FOUND 而不是 BAD_ARGS——bool reader 放行了）。
        let e = copy_path_at(&root, &|_| {}, json!({ "from": "a.v", "to": "b.v" })).unwrap_err();
        assert!(
            e.starts_with("[API_NOT_FOUND]"),
            "缺席 overwrite 的旧语义被误杀：{e}"
        );
        let e = dispatch(
            &root,
            "agentApproval",
            json!({ "approvalId": "x" }),
            &|_| {},
            &dead_fx(),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_NOT_FOUND]"),
            "缺席 approved＝拒（旧语义），⛔ 变 BAD_ARGS：{e}"
        );

        let _ = fs::remove_dir_all(&root);
    }

    /// 2026-11-07 块一 P1（真机 vv-perm-tiers 三档全红实锤）：工程外三选一卡的回执
    /// `{approvalId, choice}` 被必填闸**误杀**——名册（shared/apiRequired.json）把 `approved` 列成必填，
    /// choice 枪枪吃 BAD_ARGS、前端 `.catch` 吞掉、审批线程挂到超时、agent 丢回包＝R167d 那族借尸还魂。
    /// 名册从此只必填 `approvalId`（approved/choice 二选一，dispatch 里分路）。这颗钉：闸放行两形、
    /// dispatch 的 choice 路真到 `resolve_choice`（查无在途＝NOT_FOUND 真话，⛔ BAD_ARGS）。
    #[test]
    fn agentapproval_choice_reply_is_not_eaten_by_the_required_gate() {
        let plain = crate::gates::fold_api_overlay(None);
        let nog = crate::gates::fold_api_grants(&crate::gates::tool_ids_of(&plain.contract), None);
        assert!(
            gate_rpc(
                "agentApproval",
                &json!({ "approvalId": "x", "choice": "session" }),
                &plain.contract,
                &nog
            )
            .is_ok(),
            "三选一卡的回执形不再被必填/形状闸吃掉（名册病的原位）"
        );
        assert!(
            gate_rpc(
                "agentApproval",
                &json!({ "approvalId": "x", "approved": true }),
                &plain.contract,
                &nog
            )
            .is_ok(),
            "二值旧形照旧通"
        );
        let e = gate_rpc(
            "agentApproval",
            &json!({ "choice": "session" }),
            &plain.contract,
            &nog,
        )
        .expect_err("连 approvalId 都没有的那颗还是要拒");
        assert!(e.contains("approvalId"), "拒单要点名缺的是 id：{e}");
        // dispatch 的 choice 路真到 resolve_choice：查无在途＝NOT_FOUND（⛔ BAD_ARGS＝又被名册吃掉）
        let root =
            std::env::temp_dir().join(format!("vv-apc-{}-{}", std::process::id(), trace_id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let e = dispatch(
            &root,
            "agentApproval",
            json!({ "approvalId": "x", "choice": "permanent" }),
            &|_| {},
            &dead_fx(),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_NOT_FOUND]"),
            "choice 路要真到 resolve_choice（查无在途＝NOT_FOUND）：{e}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 接线：三颗 reader 必须真长在写路径上（人面＋agent 面各吃一颗 `export_args`），且那颗旧形折叠
    /// 从此⛔ 出现在可执行码里。两域都要收口：**needle 用 `concat!` 拼**（本档⛔ 出现整串＝测试自己喂自己，
    /// 名册 902 那一族的另一副脸），并且**先抹注释**（我的注释写着旧形逐字，见 877）。
    #[test]
    fn the_write_surfaces_read_their_args_through_the_shared_readers() {
        let src = include_str!("protocol.rs");
        // 扫描域⛔ 含测试模块：本档那几行 needle 字面串一旦进射程＝测试自己喂自己（恒真／恒红两种脸都见过）。
        // 切在**行首**那颗 `#[cfg(test)]` 上——第 126 行的注释里也写着这几个字（按裸子串切＝域只剩 126 行＝尺瞎）。
        let production = src.split("\n#[cfg(test)]").next().unwrap_or("").to_string();
        assert!(
            production.len() > 2000,
            "扫描域读空＝这把尺⛔ 问任何东西（分隔形状变了先改这里）"
        );
        let code: String = production
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect::<Vec<_>>()
            .join("\n");
        assert_eq!(
            code.matches(concat!("export_args(&args)", "?")).count(),
            2,
            "两面各吃一颗：少一面＝形状规则又分家（人面 save_export_ui_at／agent 面 save_export）"
        );
        for needle in [
            concat!("sandbox_files(&args)", "?"),
            concat!("legacy_items(&args)", "?"),
        ] {
            assert!(code.contains(needle), "reader 没接进写面：{needle}");
        }
        assert!(
            !code.contains(r#"args.get("base64").and_then(|v| v.as_str()).unwrap_or("")"#),
            "旧形那颗 base64 折叠又回来了＝写出 0 字节档还说成功那一格"
        );
    }

    /// R234／#169：桌面**用户面**从此也问实参形状。扩展壳那条线由执行器顺手做了同一档（`toolRegistry.ts`
    /// 吃 schema 的 `type`），桌面这条线是手写实现体——旧形状各靠 `as_str().unwrap_or("")` 兜，
    /// "给了但类型不对"就被折成"没给"。册的**合法性**由 vitest 那侧对 `RPC_SCHEMAS` 运行时真身钉
    /// （`tests/unit/tauriMirror.test.ts` 的 R234 格），这颗只管桌面读得对＋接得上。
    #[test]
    fn rpc_line_checks_argument_shapes_off_the_shared_roster() {
        let table = arg_types_table();
        let keys: usize = table.values().map(|v| v.len()).sum();
        assert!(
            table.len() >= 15,
            "形状表读到 {} 颗方法＝册⛔ 真在被吃（现读颗数变了要重数）",
            table.len()
        );
        assert!(keys >= 25, "形状表读到 {} 颗键＝读空了一半", keys);
        // 名字打错＝一颗死条目（闸永远管不到真方法）⇒ 每条方法名必须在 `methods` 名册里
        let v: Value =
            serde_json::from_str(API_REQUIRED_FIXTURE).expect("apiRequired.json 合法 json");
        let methods: Vec<&str> = v["methods"]
            .as_array()
            .expect("methods 名册是数组")
            .iter()
            .filter_map(|m| m.as_str())
            .collect();
        assert!(
            methods.len() >= 20,
            "methods 名册读到 {} 颗＝这颗守卫不再是空的",
            methods.len()
        );
        for name in table.keys() {
            assert!(
                methods.contains(&name.as_str()),
                "argTypes 里那颗 {name} 不在 methods 名册＝死条目，闸管不到它"
            );
        }
        // 在场且错形状＝当场拒，句子与两壳执行器同一句
        let e = check_arg_types(
            "saveExportFile",
            &json!({ "base64": 123, "defaultName": "a.svg" }),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]")
                && e.contains("saveExportFile 实参类型不合：base64（schema 声明的类型对不上）"),
            "{e}"
        );
        // null⛔ 是字符串：旧形把它折成空正文＝抹档／写空档那一族（#134／#135）
        assert!(
            check_arg_types("writeTextFile", &json!({ "path": "a.v", "content": null }))
                .unwrap_err()
                .contains("content"),
            "null 被放行＝空正文覆盖用户那份回来了"
        );
        // 数组形 union／"没说"归必填闸／未声明的键照旧容忍（与执行器同口径）
        assert!(
            check_arg_types(
                "updateConfig",
                &json!({ "key": "sandbox.gridSize", "value": true })
            )
            .is_ok(),
            "声明收 boolean，⛔ 误杀"
        );
        assert!(
            check_arg_types("updateConfig", &json!({ "key": "a", "value": null }))
                .unwrap_err()
                .contains("value")
        );
        assert!(
            check_arg_types("saveExportFile", &json!({ "defaultName": "a" })).is_ok(),
            "没说的那颗归 `check_required` 说，这里⛔ 重复拒"
        );
        // R315／#200：这张册从此也带**点路径**＝schema 声明得到的嵌套那一层真验（旧口径"只验顶层"＝空头承诺）。
        assert!(
            check_arg_types(
                "importLegacyData",
                &json!({ "items": [{ "name": 42, "content": "x" }] })
            )
            .unwrap_err()
            .contains("items[].name"),
            "嵌套那颗⛔ 验＝册里声明了而闸管不到（#200 那张脸回来了）"
        );
        assert!(
            check_arg_types("importLegacyData", &json!({ "items": [{ "name": "a.v" }] })).is_ok(),
            "合法形状的数组元⛔ 被误杀"
        );
        let nested_bad = check_arg_types("agentConfig", &json!({ "config": 42 })).unwrap_err();
        assert!(
            nested_bad.contains("实参类型不合：config（"),
            "config 自己型不合就该报它这一层，交回的是：{nested_bad}"
        );
        assert!(
            !nested_bad.contains("config.model"),
            "一颗自己已经型不合＝不再往里钻（一次只说真正坏的那一层，两壳同一句话）"
        );
        let nullable_agent = json!({
            "backend": "opencode",
            "config": { "model": null, "apiKey": null, "baseUrl": null, "permissionMode": null }
        });
        assert!(
            check_arg_types("agentConfig", &nullable_agent).is_ok(),
            "agentConfig 的显式 null＝清除／恢复默认，形状闸⛔ 误拒"
        );
        for (key, bad) in [
            ("model", json!(7)),
            ("apiKey", json!(false)),
            ("baseUrl", json!([])),
            ("permissionMode", json!({})),
        ] {
            let mut args = json!({ "backend": "opencode", "config": {} });
            args["config"][key] = bad;
            let error = check_arg_types("agentConfig", &args).unwrap_err();
            assert!(
                error.contains(&format!("config.{key}")),
                "agentConfig.{key} 的坏形状没被点名：{error}"
            );
        }
        assert!(
            check_arg_types("openDoc", &json!({ "path": "a.djs", "whatever": 7 })).is_ok(),
            "未知字段容忍＝协议正当语义"
        );
        // 接线：闸必须长在 gate_rpc 上（判据写了⛔ 有人调＝名册 814／793 那一族）。扫描域⛔ 含测试模块。
        let production = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap_or("")
            .to_string();
        let code: String = production
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(
            code.contains("check_arg_types(method, args)"),
            "形状闸没接进 gate_rpc＝写了个没有人调的判据"
        );
        assert!(production.len() > 2000, "扫描域读空＝切法漂了");
    }

    /// 绑定完整性插单④（2026-11-08）：绑定表**损坏**（⛔ JSON／不是对象）时写面四支**当场拒**——
    /// ⛔ 静默重建（旧形 `unwrap_or(json!({}))`＝把手编表抹成空再盖写＝数据损坏，账上连一声都没有）。
    /// 四支同判：bindings.set 设值支（经 put_bindings_in_dir）／删键支、setDocBindings、批量支。
    /// 对照：表缺席＝建一张（合法支）照旧；好表＝合并照旧。盘字节原样＝硬判据。
    /// 反向自证：摘掉 `read_table_for_write`＝四支全把坏表盖成空＝本格红。
    #[test]
    fn corrupt_binding_table_is_refused_not_silently_rebuilt() {
        let root =
            std::env::temp_dir().join(format!("vv-bindcorrupt-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        let table = root.join("sub").join(META_FILE);
        let junk = "{ 这不是 JSON"; // 盘上的坏表（手编炸了的形状）
        std::fs::write(&table, junk).unwrap();
        let no_push = |_: &str| {};
        // ① 设值支
        let e1 = bindings_set_at(
            &root,
            &no_push,
            json!({ "dir": "sub", "celltype": "x", "part": "parts/x.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .expect_err("坏表设值要拒");
        assert!(
            e1.starts_with("[API_HANDLER_ERROR]") && e1.contains("不会静默重建"),
            "{e1}"
        );
        // ② 删键支
        let e2 = bindings_set_at(
            &root,
            &no_push,
            json!({ "dir": "sub", "celltype": "x", "part": Value::Null }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .expect_err("坏表删键要拒");
        assert!(e2.contains("不会静默重建"), "{e2}");
        // ③ setDocBindings 整表支
        let e3 = set_doc_bindings_at(
            &root,
            &no_push,
            json!({ "docName": "sub/a.djs", "bindings": { "x": "parts/x.djs" } }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .expect_err("坏表整表支要拒");
        assert!(e3.contains("不会静默重建"), "{e3}");
        // ④ 批量支（complete/materialize 的内核）
        let e4 = put_bindings_in_dir(&root, "sub", &[("k".to_string(), "v".to_string())])
            .expect_err("坏表批量支要拒");
        assert!(e4.contains("不会静默重建"), "{e4}");
        assert_eq!(
            std::fs::read_to_string(&table).unwrap(),
            junk,
            "四支拒完，盘上坏表一颗字节没动"
        );
        // 对照①：表缺席＝建一张（合法支照旧）
        let ok = bindings_set_at(
            &root,
            &no_push,
            json!({ "celltype": "x", "part": "parts/x.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .expect("缺席建表照旧");
        assert_eq!(ok["ok"], json!(true));
        // 对照②：好表＝合并照旧（别的键一颗不碰）
        std::fs::write(
            &table,
            "{\n  \"circuits\": [],\n  \"bindings\": {\n    \"keep\": \"parts/keep.djs\"\n  }\n}\n",
        )
        .unwrap();
        put_bindings_in_dir(&root, "sub", &[("k2".to_string(), "v2".to_string())])
            .expect("好表合并照旧");
        let after = read_json(&table).unwrap();
        assert_eq!(
            after["bindings"]["keep"],
            json!("parts/keep.djs"),
            "手编条目要在"
        );
        assert_eq!(after["bindings"]["k2"], json!("v2"), "新条目要进");
        std::fs::remove_dir_all(&root).ok();
    }

    /// 裁断（2026-11-08）：同工程改绑定表⛔ 弹卡，但审计账必须留 **diff 明细行**（ref=bindings.diff、
    /// note＝「表：键 旧 → 新」——从哪个落点改到哪个落点；谁改的＝subject/channel 列）。与调用行并存。
    /// 反向自证：摘掉 `log_bindings_diff` 那颗＝账上查无明细行＝本格红。
    #[test]
    fn binding_writes_leave_a_diff_line_in_the_audit() {
        let root = std::env::temp_dir().join(format!("vv-bdiff-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let no_push = |_: &str| {};
        bindings_set_at(
            &root,
            &no_push,
            json!({ "celltype": "half", "part": "gates/half.djs" }),
            ("desktop", "ui"),
        )
        .expect("首写");
        bindings_set_at(
            &root,
            &no_push,
            json!({ "celltype": "half", "part": "gates/half2.djs" }),
            ("desktop", "ui"),
        )
        .expect("改写");
        bindings_set_at(
            &root,
            &no_push,
            json!({ "celltype": "half", "part": Value::Null }),
            ("desktop", "ui"),
        )
        .expect("删键");
        let day = crate::audit::today();
        let raw = std::fs::read_to_string(
            root.join(".vv")
                .join("audit")
                .join(format!("trace-{day}.jsonl")),
        )
        .expect("账档要在");
        let diffs: Vec<Value> = raw
            .lines()
            .filter_map(|l| serde_json::from_str::<Value>(l).ok())
            .filter(|l| l["ref"] == json!("bindings.diff"))
            .collect();
        assert_eq!(diffs.len(), 3, "三枪三条明细行（新增/改/删各一）：{raw}");
        assert!(
            diffs[1]["note"]
                .as_str()
                .unwrap_or("")
                .contains("half: gates/half.djs → gates/half2.djs"),
            "改写要念旧→新：{}",
            diffs[1]["note"]
        );
        assert!(
            diffs[2]["note"].as_str().unwrap_or("").contains("→（删）"),
            "删键要念得出是删：{}",
            diffs[2]["note"]
        );
        assert_eq!(diffs[0]["subject"], json!("desktop"), "谁改的＝subject 列");
        std::fs::remove_dir_all(&root).ok();
    }

    /// H1a（账本卷七十二 L2196）：N 线程并发 `bindings.set` 同表**异键**（半设半删、键不重叠）
    /// ⇒ 设的**全在**＋删的**全无**（⛔ 设键被并发枪盖掉）。旧形「读表→改→写回」整段无锁 ⇒
    /// 两枪交错＝后写盖前写＝丢一条用户的绑定（丢的那条读进来时还没它——不是谁改错，
    /// 是整段没人排队）。设支经 `put_bindings_in_dir`、删支是臂内 RMWA——**臂头**的守卫把
    /// 两支都罩进同一段临界区（只护叶子＝删支的读改写还在闸外，半护＝漏护）。
    /// 反向自证：摘掉 `bindings_set_at` 首行的 `table_write_guard()` ⇒ 本格红（删支 RMWA
    /// 闸外交错＝设键被盖）。
    #[test]
    fn concurrent_bindings_set_on_the_same_table_keeps_every_entry() {
        let root = std::env::temp_dir().join(format!("vv-h1a-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let no_push = |_: &str| {};
        // 先落种子：一颗「静的在盘键」＋四颗待删键＝并发线程都从「在场的那张表」起步
        // （都从表缺席起步会把竞态藏进「两颗建表互顶」那张脸，量不到 RMWA 互踩本身）。
        bindings_set_at(
            &root,
            &no_push,
            json!({ "celltype": "seed", "part": "s.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .expect("种子键先落");
        for j in 0..4 {
            bindings_set_at(
                &root,
                &no_push,
                json!({ "celltype": format!("d{j}"), "part": "del.djs" }),
                (crate::gates::SUBJECT_DESKTOP, "ui"),
            )
            .expect("待删键先落");
        }
        const N: usize = 8; // 前 4 线程设 k0..k3，后 4 线程删 d0..d3（键不重叠：删自己的删不到别人的设）
        let barrier = std::sync::Barrier::new(N);
        let (root, no_push, barrier) = (&root, &no_push, &barrier); // 借影先持：spawn(move) 只搬引用，本体留在原地
        std::thread::scope(|s| {
            for i in 0..N {
                s.spawn(move || {
                    barrier.wait();
                    let args = if i < 4 {
                        json!({ "celltype": format!("k{i}"), "part": "p.djs" })
                    } else {
                        json!({ "celltype": format!("d{}", i - 4) }) // 无 part＝删键支
                    };
                    bindings_set_at(root, no_push, args, (crate::gates::SUBJECT_DESKTOP, "ui"))
                        .unwrap_or_else(|e| panic!("并发第 {i} 枪要成：{e}"));
                });
            }
        });
        let after = read_json(&root.join(META_FILE)).unwrap();
        assert_eq!(
            after["bindings"]["seed"],
            json!("s.djs"),
            "种子键要在（并发别丢静的在盘键）"
        );
        for i in 0..4 {
            assert_eq!(
                after["bindings"][format!("k{i}")],
                json!("p.djs"),
                "第 {i} 条失踪＝后写盖前写（H1a 丢的是用户的绑定）"
            );
        }
        for j in 0..4 {
            assert_eq!(
                after["bindings"][format!("d{j}")],
                Value::Null,
                "d{j} 该被并发删干净（回 Null＝键不在场）"
            );
        }
        std::fs::remove_dir_all(&root).ok();
    }

    /// R272 现读探针（先量缺陷在场，再改码）：桌面绑定表那颗落盘走 `write_json`，而它交回的是 `()`——
    /// 也就是**盘上写不成这件事从来没到调用方手上**。这一格只问一件事：那一支真的打得得到吗？
    /// CF-H1（卷八十）：两线程并发 updateConfig 各改不同键——旧形＝后写读旧文整档顶掉前写
    ///（丢键）或撕裂半档反触发自家"坏档拒写"。修后＝CONFIG 锁罩整段＋atomic 落盘：两键都在、
    /// 注释保形、档可解析。写前红过一发（本卷收口账记）：摘锁＝键失踪现场复现。
    #[test]
    fn concurrent_update_config_on_different_keys_lands_both() {
        let root = std::env::temp_dir().join(format!("vv-cf1-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(
            root.join(".vscode").join("settings.json"),
            "{\n  // \u{7528}\u{6237}\u{6ce8}\u{811a}\u{4e00}\u{884c}\n}\n",
        )
        .unwrap();
        let no_push = |_: &str| {};
        let barrier = std::sync::Barrier::new(4);
        std::thread::scope(|sc| {
            for i in 0..4 {
                let (k, v) = if i % 2 == 0 {
                    ("compile.topModule", serde_json::json!("vv_cf_top"))
                } else {
                    ("sandbox.showGrid", serde_json::json!(false))
                };
                let root = root.clone();
                let b = &barrier;
                sc.spawn(move || {
                    b.wait();
                    update_config_at(&root, &no_push, serde_json::json!({ "key": k, "value": v }))
                        .expect("并发改配置应成");
                });
            }
        });
        let text = std::fs::read_to_string(root.join(".vscode").join("settings.json")).unwrap();
        assert!(text.contains("vv_cf_top"), "topModule 那颗被顶掉了: {text}");
        assert!(
            text.contains("sandbox.showGrid"),
            "showGrid 那颗被顶掉了: {text}"
        );
        assert!(
            text.contains("// \u{7528}\u{6237}\u{6ce8}\u{811a}\u{4e00}\u{884c}"),
            "用户注释没保形: {text}"
        );
        let parsed: serde_json::Value =
            serde_json::from_str(&strip_jsonc(text.trim_start_matches("\u{feff}")))
                .expect("并发完的档必须可解析");
        assert!(parsed.is_object(), "顶层得是对象");
        std::fs::remove_dir_all(&root).ok();
    }
    /// M2（卷八十）：坏形状 doc 退根折这一枪要在账上留痕——旧形只有 stderr 一行，
    /// 打包态没人看得见＝"绑定莫名少几条"归因难的正根；现升 log_ref 一行（⛔ 上屏打扰维持原裁决）。
    #[test]
    fn bindings_chain_bad_shape_lands_audit_line_but_still_folds_from_root() {
        let root = std::env::temp_dir().join(format!("vv-m2-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let merged = bindings_chain(&root, "../escape/ghost.djs");
        assert!(
            merged.is_empty(),
            "退根折且无表＝空视图，⛔  panic 也不会猜路径"
        );
        let dir = root.join(".vv").join("audit");
        let hit = std::fs::read_dir(&dir)
            .map(|rd| {
                rd.flatten().any(|e| {
                    std::fs::read_to_string(e.path())
                        .unwrap_or_default()
                        .contains("chain.fold-defaulted-root")
                })
            })
            .unwrap_or(false);
        std::fs::remove_dir_all(&root).ok();
        assert!(hit, "坏形状折叠必须在当日账里留一行（M2）");
    }

    /// （答"应该有"＝名册 940／466 那一族；跑出来的这颗数才算读数。）
    #[test]
    fn binding_table_slot_occupied_by_a_directory_really_fails_to_write() {
        let root = std::env::temp_dir().join(format!("vv-bind-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let table = root.join(meta_path("sub"));
        std::fs::create_dir_all(&table).unwrap(); // 表位被一颗目录占住＝落不下去的那种坏
        let got = std::fs::write(&table, "{}");
        assert!(
            got.is_err(),
            "这颗夹具根本不坏＝那一支量不到（换占位法再问，⛔ 拿这一格谈结论）"
        );
        assert!(table.is_dir(), "占位被顶掉＝写其实成功了");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R272 证人①：那颗表落不下去时，**调用方拿得到下落**（旧形＝`write_json` 交 `()`、错误被 `let _ =` 吞掉，
    /// R272 证人①：那颗表落不下去时，**调用方拿得到下落**（旧形＝`write_json` 交 `()`、错误被 `let _ =` 吞掉，
    /// 于是 `setDocBindings` 回 `Ok(表名)`、通道照发 `bindingsWritten written:N`、账照记 `auto`＝三张脸同谎）。
    #[test]
    fn binding_table_write_failure_reaches_the_caller() {
        let root = std::env::temp_dir().join(format!("vv-bind2-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(root.join(meta_path("sub"))).unwrap(); // 表位被一颗目录占住
        let e = put_bindings_in_dir(&root, "sub", &[("a".to_string(), "p.djs".to_string())])
            .expect_err("落盘失败必须交回 Err（不再吞进 `let _ =`）");
        assert!(e.starts_with("[API_HANDLER_ERROR]"), "失败⛔ 带机读码：{e}");
        assert!(
            root.join(meta_path("sub")).is_dir(),
            "报错了还顺手把那颗档位顶掉＝指控我替程序做了写"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R272 证人②（正件格，防"永远拒"那种假绿＝名册 833／411 那一族）：位置正常时照写，
    /// 且**盘上读回来真带那条绑定**（判据落在"用户拿得到什么"那一维，而⛔ "函数返回了 Ok"）。
    #[test]
    fn binding_table_write_success_leaves_a_real_table() {
        let root = std::env::temp_dir().join(format!("vv-bind3-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        put_bindings_in_dir(&root, "sub", &[("a".to_string(), "p.djs".to_string())])
            .expect("正常位置该写得成");
        let on_disk = read_json(&root.join(meta_path("sub"))).expect("表要真在盘上");
        assert_eq!(
            on_disk["bindings"]["a"].as_str(),
            Some("p.djs"),
            "回包说写了、盘上却没那条绑定＝这颗正件格白立"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R272 普查钉（⛔ 让这一族回到第二份抄本＝名册 346／735 那一族）：桌面生产域里⛔ 再有
    /// `let _ = fs::write(`／`let _ = write_json(` 这种"把落盘下落直接丢掉"的形状。
    /// 正件：把旧形状喂进同一把判据，必须被咬到（谓词⛔ 恒真）。
    #[test]
    fn desktop_drops_no_write_outcome() {
        let production = include_str!("protocol.rs")
            .split("\n#[cfg(test)]")
            .next()
            .unwrap_or("")
            .to_string();
        let code: Vec<&str> = production
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect();
        let swallowed = code
            .iter()
            .filter(|l| l.contains("let _ = fs::write(") || l.contains("let _ = write_json("))
            .collect::<Vec<_>>();
        assert!(
            swallowed.is_empty(),
            "这些行的落盘下落被丢掉（写不成而调用方一个字都⛔ 知道）：{swallowed:?}"
        );
        let old_shape = "        let _ = fs::write(path, serde_json::to_string_pretty(value).unwrap_or_default());";
        assert!(
            old_shape.contains("let _ = fs::write("),
            "反件串自己都不带那颗形状＝谓词聋了"
        );
    }
}

/* ── R368（审查 P0-4）：文件操作族四颗的自检 ────────────────────────────────────────────
 * 形状照 write_tests 的成对夹具（临时工程根、拒单验码、盘上读回）。每颗至少：ok 路＋confinement 拒
 * ＋白名单拒＋冲突拒；绑定随迁另有专门的案（同层换名／跨层折值／坏表整颗拒）。
 */
#[cfg(test)]
mod file_op_tests {
    use super::*;

    /// 差分台真差修（2026-11-07）：`copy_to_sandbox_at` 写出的 `.djs` 落点父目录**缺席才建表**
    /// （「目录有部件就有表」——扩展壳 ensureDirsMeta 同一颗判据；fs.import 同族先例）。
    /// ⚠ 表路径一律走 `meta_path`（字面量唯一主人闸在数）；反向自证：摘掉那三行 meta_dirs 机械＝本格红。
    #[test]
    fn copy_to_sandbox_ensures_the_landing_dirs_table() {
        let root = tmp("c2smeta");
        // 已有表（手编内容珍贵）：子目录部件落进来时一颗不碰
        fs::create_dir_all(root.join("tb")).unwrap();
        fs::write(
            root.join(meta_path("tb")),
            r#"{"bindings":{"keep.djs::i":"x.djs"},"roles":{"keep.djs":"part"}}"#,
        )
        .unwrap();
        let out = copy_to_sandbox_at(
            &root,
            &|_| {},
            json!({ "files": [
            { "name": "tb/copy1", "content": "{\"cells\":[]}" },
            { "name": "deep/nested/copy2", "content": "{\"cells\":[]}" },
            { "name": "deep/nested/copy3", "content": "{\"cells\":[]}" }
        ] }),
        )
        .expect("拷沙盒照成");
        let written = out.as_array().unwrap();
        assert_eq!(written.len(), 3, "{out}");
        // ① tb/ 已有表：原内容一字不动（缺席才建，⛔ 覆盖手编）
        let keep: Value =
            serde_json::from_str(&fs::read_to_string(root.join(meta_path("tb"))).unwrap()).unwrap();
        assert_eq!(
            keep["bindings"]["keep.djs::i"],
            json!("x.djs"),
            "已有表被顶: {keep}"
        );
        assert_eq!(
            keep["roles"]["keep.djs"],
            json!("part"),
            "roles 段被抹: {keep}"
        );
        // ② deep/nested/ 缺席：建新表＝最小形状 {circuits:[],bindings:{}}（同层两颗＝建一张）；
        // UI-90：主电路之后的部件逐颗写「裸 celltype → 实际落盘名」绑定。
        let made: Value =
            serde_json::from_str(&fs::read_to_string(root.join(meta_path("deep/nested"))).unwrap())
                .expect("deep/nested 落了 .djs 而父层没表＝「目录有部件就有表」破");
        assert_eq!(
            made["circuits"],
            json!([]),
            "新表 circuits 形状变了: {made}"
        );
        assert_eq!(
            made["bindings"],
            json!({ "copy2": "copy2.djs", "copy3": "copy3.djs" }),
            "主电路之后的部件没写显式绑定（UI-90）: {made}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "vv-fop-{tag}-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    /// §2.3 第二梯队·三档地基：名册外键 `mcp.allowOutsideProject` 的四形容忍读＋「永久允许」的保形写。
    /// 反向自证：漏一形/写坏档覆盖/自检读不回＝本格红；闸侧三档消费由 mcpserver 的 outside_gate_* 格钉。
    #[test]
    fn raw_vv_setting_four_shapes_and_escalation_write() {
        let key = "mcp.allowOutsideProject";
        // 四形全认（与 fold_vv_settings 同一套在场口径）：②平名带前缀／③容器里点分／④容器里真嵌套／①裸点分（桌面容忍形）
        let flat =
            serde_json::from_str::<Value>(r#"{"verilogViz.mcp.allowOutsideProject":"full"}"#)
                .unwrap();
        assert_eq!(
            raw_vv_setting_of(flat.as_object().unwrap(), key),
            Some(json!("full")),
            "② 平名带前缀读不到"
        );
        let dotted =
            serde_json::from_str::<Value>(r#"{"verilogViz":{"mcp.allowOutsideProject":"auto"}}"#)
                .unwrap();
        assert_eq!(
            raw_vv_setting_of(dotted.as_object().unwrap(), key),
            Some(json!("auto")),
            "③ 容器里点分平名读不到"
        );
        let nested = serde_json::from_str::<Value>(
            r#"{"verilogViz":{"mcp":{"allowOutsideProject":"full"}}}"#,
        )
        .unwrap();
        assert_eq!(
            raw_vv_setting_of(nested.as_object().unwrap(), key),
            Some(json!("full")),
            "④ 容器里真嵌套读不到"
        );
        let bare = serde_json::from_str::<Value>(r#"{"mcp.allowOutsideProject":"auto"}"#).unwrap();
        assert_eq!(
            raw_vv_setting_of(bare.as_object().unwrap(), key),
            Some(json!("auto")),
            "① 裸点分（桌面容忍形）读不到"
        );
        // null 与缺席同义（与折叠同口径）；坏档/缺档＝None（闸侧读成 ask＝缺省每次询问）
        let nul = serde_json::from_str::<Value>(r#"{"verilogViz.mcp.allowOutsideProject":null}"#)
            .unwrap();
        assert_eq!(
            raw_vv_setting_of(nul.as_object().unwrap(), key),
            None,
            "null 该读成「没说」（别当一档）"
        );
        let root = tmp("rawvv");
        assert_eq!(raw_vv_setting(&root, key), None, "缺档＝None");
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(root.join(".vscode").join("settings.json"), "{ broken").unwrap();
        assert_eq!(
            raw_vv_setting(&root, key),
            None,
            "坏档＝None（⛔ 把坏档读成某一档）"
        );

        // 永久允许：缺档＝建最小档且读得回
        let fresh = tmp("esc1");
        escalate_outside_perm_to_auto(&fresh).expect("缺档建最小档");
        assert_eq!(
            raw_vv_setting(&fresh, key),
            Some(json!("auto")),
            "写完读不回"
        );
        // 带注释与别键的档：保形改（注释/别键一个字不动；②形在场就改②形那跨度）
        let keep = tmp("esc2");
        fs::create_dir_all(keep.join(".vscode")).unwrap();
        let before = "{\n  // 用户的注释一颗不能丢\n  \"editor.fontSize\": 14,\n  \"verilogViz.mcp.allowOutsideProject\": \"ask\",\n}\n";
        fs::write(keep.join(".vscode").join("settings.json"), before).unwrap();
        escalate_outside_perm_to_auto(&keep).expect("保形改");
        let after = fs::read_to_string(keep.join(".vscode").join("settings.json")).unwrap();
        assert!(
            after.contains("// 用户的注释一颗不能丢"),
            "注释丢了＝保形破产: {after}"
        );
        assert!(
            after.contains("\"editor.fontSize\": 14"),
            "别键丢了: {after}"
        );
        assert!(!after.contains("\"ask\""), "旧值没换掉: {after}");
        assert_eq!(raw_vv_setting(&keep, key), Some(json!("auto")));
        // 幂等（再写一次同一值＝同一颗档）＋坏档拒写（⛔ 覆盖）
        escalate_outside_perm_to_auto(&keep).expect("幂等重写");
        assert_eq!(raw_vv_setting(&keep, key), Some(json!("auto")));
        let broken = tmp("esc3");
        fs::create_dir_all(broken.join(".vscode")).unwrap();
        fs::write(broken.join(".vscode").join("settings.json"), "{ nope").unwrap();
        let e =
            escalate_outside_perm_to_auto(&broken).expect_err("坏档必须拒（不会覆盖用户的注释）");
        assert!(e.starts_with("[API_BAD_REQUEST]"), "坏档拒的码: {e}");
        assert_eq!(
            fs::read_to_string(broken.join(".vscode").join("settings.json")).unwrap(),
            "{ nope",
            "拒写后原档一字不动"
        );
    }

    /// 推送记录器／哑口／哨兵（形状照 write_tests 的 dead_fx 那族：fn 项＝'static）。
    fn push_sink(_op: &str) {}
    fn push_panic(op: &str) {
        panic!("这颗案⛔ 推送（摸到 {op}）");
    }

    // ── createFile ────────────────────────────────────────────────────────────

    #[test]
    fn create_file_writes_a_slot_and_refuses_conflicts_off_roster_names_and_missing_parents() {
        let root = tmp("cf");
        // ok 路：带正文与空正文都合法；回包含落点相对名与字节数；新建 snapshot=null（网②支＝没有上一版）。
        let ok = create_file_at(
            &root,
            json!({ "path": "top.v", "content": "module top; endmodule" }),
        )
        .expect("正常建应过");
        assert_eq!(ok["path"], json!("top.v"));
        assert_eq!(ok["bytes"], json!(21));
        assert_eq!(ok["created"], json!(true));
        assert_eq!(ok["snapshot"], Value::Null);
        assert_eq!(
            fs::read_to_string(root.join("top.v")).unwrap(),
            "module top; endmodule"
        );
        let empty = create_file_at(&root, json!({ "path": "notes.md" }))
            .expect("content 缺席＝空档是正当下落");
        assert_eq!(empty["bytes"], json!(0));
        assert!(root.join("notes.md").is_file());
        // 冲突拒：已存在永远拒（覆盖走 writeTextFile 带 overwrite），盘上原封不动。
        let dup = create_file_at(&root, json!({ "path": "top.v", "content": "x" })).unwrap_err();
        assert!(
            dup.starts_with("[API_BAD_REQUEST]") && dup.contains("writeTextFile"),
            "{dup}"
        );
        assert_eq!(
            fs::read_to_string(root.join("top.v")).unwrap(),
            "module top; endmodule",
            "拒单＝原档一个字节没动"
        );
        // R386 放宽：扩展名任意（.json/.abc/无后缀都行——用户明令全文件系统；域界保护转移给
        // readSource/listSources 的域过滤，why 在 write_text_at 头上那段）。
        create_file_at(&root, json!({ "path": "a.js" })).expect("R386：.js 要能建");
        assert!(root.join("a.js").is_file());
        let mk =
            create_file_at(&root, json!({ "path": "Makefile" })).expect("R386：无后缀也要能建");
        assert_eq!(mk["bytes"], json!(0));
        let cfg = create_file_at(&root, json!({ "path": "tsconfig.json", "content": "{}" }))
            .expect("R386：.json 是头号正主");
        assert_eq!(cfg["bytes"], json!(2));
        // .djs 仍专拒指路 newDoc（分工两颗主人，放宽⛔ 动这条）。
        let djs = create_file_at(&root, json!({ "path": "circuit.djs" })).unwrap_err();
        assert!(djs.contains("newDoc"), "建画布的活指回 newDoc：{djs}");
        // 父目录不在＝NOT_FOUND（建夹是 createFolder 的活，⛔ 隐式建夹）。
        let orphan = create_file_at(&root, json!({ "path": "sub/gone.v" })).unwrap_err();
        assert!(
            orphan.starts_with("[API_NOT_FOUND]") && orphan.contains("createFolder"),
            "{orphan}"
        );
        // 超帽＝TOO_LARGE（与 writeTextFile 同一颗帽）；跳目录＝拒（依赖目录⛔ 归本工具改）。
        let big = "x".repeat((TEXT_WRITE_CAP + 1) as usize);
        assert!(
            create_file_at(&root, json!({ "path": "big.v", "content": big }))
                .unwrap_err()
                .starts_with("[API_TOO_LARGE]")
        );
        fs::create_dir_all(root.join("node_modules")).unwrap();
        create_file_at(&root, json!({ "path": "node_modules/x.v" }))
            .expect("node_modules 建档＝用户明令开放");
        assert!(create_file_at(&root, json!({ "path": ".git/config" }))
            .unwrap_err()
            .contains("完整性"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn create_file_confines_to_the_project_root() {
        let root = tmp("cfroot");
        for bad in ["../evil.v", "a/../../evil.v", "C:/evil.v", "/abs/v.v"] {
            let e = create_file_at(&root, json!({ "path": bad })).unwrap_err();
            assert!(
                e.starts_with("[API_BAD_ARGS]"),
                "{bad} 要被 path 判据拒：{e}"
            );
            assert!(
                fs::read_dir(&root).unwrap().next().is_none(),
                "工程根⛔ 多出东西（{bad}）"
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    // ── createFolder ──────────────────────────────────────────────────────────

    #[test]
    fn create_folder_is_idempotent_mkdir_p_and_refuses_name_clashes_and_skipped_dirs() {
        let root = tmp("cdir");
        // ok 路：缺的中间层一起补（mkdir -p 式）；重跑同一枪＝ok 且 created:false。
        let ok = create_folder_at(&root, json!({ "path": "src/tb" })).expect("建夹应过");
        assert_eq!(ok["path"], json!("src/tb"));
        assert_eq!(ok["created"], json!(true));
        assert!(root.join("src/tb").is_dir());
        let again = create_folder_at(&root, json!({ "path": "src/tb" })).expect("幂等＝重跑 ok");
        assert_eq!(
            again["created"],
            json!(false),
            "已在＝created:false 那句真话"
        );
        assert_eq!(
            fs::read_dir(root.join("src/tb")).unwrap().count(),
            0,
            "幂等那格一颗字节不动"
        );
        // 冲突拒：名字被一颗文件占着＝目录与文件互顶。
        fs::write(root.join("plain.txt"), "x").unwrap();
        let clash = create_folder_at(&root, json!({ "path": "plain.txt" })).unwrap_err();
        assert!(clash.starts_with("[API_BAD_REQUEST]"), "{clash}");
        // 跳目录拒：末段是目录名也要查（建一颗 dist 夹＝同一件事）；点开头同一条判法。
        // R474：dist 与点开头目录按用户令开放（正向钉）；完整性集 .vv 照拒。
        create_folder_at(&root, json!({ "path": "dist" })).expect("dist 建夹＝用户明令开放");
        create_folder_at(&root, json!({ "path": ".mine" })).expect("点开头目录建夹＝用户明令开放");
        assert!(create_folder_at(&root, json!({ "path": ".vv/x" }))
            .unwrap_err()
            .contains("完整性"));
        // confinement。
        assert!(create_folder_at(&root, json!({ "path": "../outside" }))
            .unwrap_err()
            .starts_with("[API_BAD_ARGS]"));
        let _ = fs::remove_dir_all(&root);
    }

    // ── initProject（W3／R409·#31）───────────────────────────────────────────
    // 镜像判据＝extension/src/vvProject.ts（语义主人）：首跑建两件、幂等二跑零新建、已有档一字不碰。

    #[test]
    fn init_project_creates_the_skeleton_and_is_idempotent() {
        let root = tmp("vvinit");
        // 首跑：两件全新建，回包 created 交相对名清单。
        let r1 = init_project_at(&root).expect("首跑应过");
        assert_eq!(r1["created"], json!([".vv/project.json", ".vv/.gitignore"]));
        assert_eq!(r1["kept"], json!([]));
        // project.json：声明档那套锚（#148 裁决——resolution 在顶层、maxDepth:8 是声明值、⛔ bindings.*）。
        let raw = fs::read_to_string(root.join(".vv/project.json")).unwrap();
        let pj: Value = serde_json::from_str(&raw).expect("写出的 project.json 得是合法 json");
        assert_eq!(pj["schemaVersion"], json!("0.3.1"));
        assert_eq!(pj["kind"], json!("project"));
        assert_eq!(pj["resolution"]["maxDepth"], json!(8));
        assert_eq!(
            pj["resolution"]["searchOrder"],
            json!(["sameFolder", "root", "global"])
        );
        assert_eq!(pj["paths"]["cacheDir"], json!(".vv/cache"));
        assert!(
            pj.get("bindings").is_none(),
            "2026-10-25 迁移后新档 不再写 bindings.*"
        );
        assert!(
            raw.find("\"schemaVersion\"").unwrap() < raw.find("\"paths\"").unwrap(),
            "头在前（写序契约）"
        );
        // .gitignore：§12.5 规则表逐行在场。
        let gi = fs::read_to_string(root.join(".vv/.gitignore")).unwrap();
        for line in ["env.json", "runtime.json", "cache/", "agent/", "audit/"] {
            assert!(gi.contains(line), "规则表缺行：{line}");
        }
        // 二跑：幂等——created 清空、kept 两件、盘上一颗字节不动。
        let r2 = init_project_at(&root).expect("幂等重跑应过");
        assert_eq!(r2["created"], json!([]));
        assert_eq!(r2["kept"], json!([".vv/project.json", ".vv/.gitignore"]));
        assert_eq!(
            fs::read_to_string(root.join(".vv/project.json")).unwrap(),
            raw,
            "幂等＝一颗字节不动"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn init_project_never_touches_existing_files() {
        let root = tmp("vvkeep");
        // 已有手编 project.json（老形状 bindings.defaults.resolution 也照验）＝一字不碰，只补缺那件。
        let mine = "{\n  \"schemaVersion\": \"0.3.1\",\n  \"bindings\": { \"defaults\": { \"resolution\": { \"maxDepth\": 6 } } }\n}\n";
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv/project.json"), mine).unwrap();
        let r = init_project_at(&root).expect("补缺应过");
        assert_eq!(r["created"], json!([".vv/.gitignore"]), "只补缺那件");
        assert_eq!(r["kept"], json!([".vv/project.json"]));
        assert_eq!(
            fs::read_to_string(root.join(".vv/project.json")).unwrap(),
            mine,
            "已有档一字不碰（手编内容神圣）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// W3／R411（MAP #8·示例画廊宿主腿）：这颗臂只管"落到该落的地方"——落点・`(n)` 让位・三颗拒单各打中一颗。
    /// 目录本体在前端（`shared/examples.ts`），所以这里验的是**纪律**而⛔ 内容真伪：
    /// 逃目录的实参只取末段（⛔ 借一颗示例写到 examples/ 之外）・空正文当场拒（⛔ 落一颗 0 字节档回成功）。
    /// 域界那一维另有一正一负：`.txt` 拒・`.sv` 收——判据走现成的 `VERILOG_EXT`（`shared/verilogDomain.ts`
    /// 的 Rust 镜像），⛔ 在这颗臂里手抄副域界（手抄的那份比扩展壳严＝同一动作两种答案＝#191/#147 那一族）。
    #[test]
    fn open_examples_writes_under_examples_dir_and_refuses_bad_envelopes() {
        let root = tmp("ex");
        let src = "module example_and; endmodule\n";
        let ok = open_examples_at(
            &root,
            &json!({ "fileName": "example_and.v", "source": src }),
        )
        .expect("正常一发示例应过");
        assert_eq!(
            ok["path"],
            json!("examples/example_and.v"),
            "写面要说得出落点（ 口径）"
        );
        assert_eq!(
            ok["created"],
            json!(true),
            "首跑＝新建（`write_text_at` 那颗主人交的形状）"
        );
        assert_eq!(
            ok["bytes"],
            json!(src.len()),
            "字节数由写手算，这里⛔ 另数一遍"
        );
        assert_eq!(
            fs::read_to_string(root.join("examples/example_and.v")).unwrap(),
            src
        );
        // 重名＝让位（新建语义），⛔ 顶替用户可能已经改过的那一份示例
        fs::write(root.join("examples/example_and.v"), "user edited").unwrap();
        let twice = open_examples_at(
            &root,
            &json!({ "fileName": "example_and.v", "source": src }),
        )
        .expect("让位应过");
        assert_eq!(
            twice["path"],
            json!("examples/example_and (2).v"),
            "第二颗另起一名（unique_name 同一颗主人）"
        );
        assert_eq!(twice["created"], json!(true));
        assert_eq!(
            fs::read_to_string(root.join("examples/example_and.v")).unwrap(),
            "user edited",
            "让位⛔ 盖掉已有那份"
        );
        // 带路径的实参＝想写到别处：只取末段，结果仍落在 examples/ 之内（丢段⛔ 跟随写手的 confinement）
        let esc = open_examples_at(
            &root,
            &json!({ "fileName": "../../outside/evil.v", "source": "module e;\n" }),
        )
        .expect("取末段后照落 examples/");
        assert_eq!(esc["path"], json!("examples/evil.v"));
        assert!(
            !root.join("outside").exists() && !root.join("evil.v").exists(),
            "⛔ 逃出 examples/"
        );
        // 三颗拒单（都⛔ 落在盘上）
        // 域外那颗＝当场拒，且句子说得出域界由谁报（那颗名册交回 `VERILOG_EXT`，⛔ 手打一遍 .v/.sv/.vh）
        let bad = open_examples_at(&root, &json!({ "fileName": "notes.txt", "source": "x\n" }))
            .unwrap_err();
        assert!(
            bad.starts_with("[API_BAD_ARGS]") && bad.contains("v/.sv/.vh"),
            "域外要拒且说得出要什么：{bad}"
        );
        assert!(!root.join("examples/notes.txt").exists());
        // 域内另一族＝照收。这颗钉子保的是"桌面与扩展壳认同一副域界"：手抄的 .v-only 判据会让
        // `.sv` 示例只在桌面被拒（shared/examples.ts 两壳共读那一族＝同一动作两种答案）。
        let sv = open_examples_at(
            &root,
            &json!({ "fileName": "example_seq.sv", "source": "module example_seq; endmodule\n" }),
        )
        .expect(".sv 在编译域内，桌面⛔ 比扩展壳严");
        assert_eq!(sv["path"], json!("examples/example_seq.sv"));
        assert!(fs::read_to_string(root.join("examples/example_seq.sv"))
            .unwrap()
            .starts_with("module example_seq"));
        let blank = open_examples_at(&root, &json!({ "fileName": "blank.v", "source": "   " }))
            .unwrap_err();
        assert!(
            blank.starts_with("[API_BAD_ARGS]"),
            "空正文＝那份示例数据坏了：{blank}"
        );
        assert!(
            !root.join("examples/blank.v").exists(),
            "拒单那颗⛔ 留在工程里"
        );
        let missing = open_examples_at(&root, &json!({ "fileName": "no-source.v" })).unwrap_err();
        assert!(
            missing.starts_with("[API_BAD_ARGS]"),
            "缺 source＝各臂自守的必填（#135 reader）：{missing}"
        );
        assert!(!root.join("examples/no-source.v").exists());
        let _ = fs::remove_dir_all(&root);
    }

    // ── renamePath ────────────────────────────────────────────────────────────

    #[test]
    fn rename_moves_a_file_and_refuses_missing_target_conflicts_and_off_roster_names() {
        let root = tmp("rn");
        fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        // ok 路：非 .djs 改名一颗推送都⛔ 发（哨兵闭包盯着）。
        let ok = rename_path_at(
            &root,
            &push_panic,
            json!({ "from": "top.v", "to": "old-top.v" }),
        )
        .expect("正常改应过");
        assert_eq!(ok["from"], json!("top.v"));
        assert_eq!(ok["to"], json!("old-top.v"));
        assert_eq!(ok["rebound"], json!(0));
        assert!(
            !root.join("top.v").exists() && root.join("old-top.v").is_file(),
            "旧名让位、新名在"
        );
        assert_eq!(
            fs::read_to_string(root.join("old-top.v")).unwrap(),
            "module top; endmodule",
            "正文原样随迁"
        );
        // from 缺＝NOT_FOUND；同颗＝拒。
        assert!(
            rename_path_at(&root, &push_sink, json!({ "from": "gone.v", "to": "x.v" }))
                .unwrap_err()
                .starts_with("[API_NOT_FOUND]")
        );
        assert!(rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "old-top.v", "to": "old-top.v" })
        )
        .unwrap_err()
        .contains("同一颗"));
        // 冲突拒：to 已在盘上＝⛔ 静默顶替，被顶那颗原封不动。
        fs::write(root.join("x.v"), "X").unwrap();
        let dup = rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "old-top.v", "to": "x.v" }),
        )
        .unwrap_err();
        assert!(
            dup.starts_with("[API_BAD_REQUEST]") && dup.contains("顶替"),
            "{dup}"
        );
        assert_eq!(fs::read_to_string(root.join("x.v")).unwrap(), "X");
        // R386 放宽：落点扩展名任意（VS Code F2 语义——.js/无后缀都行；域界保护的理由与去向
        // 见 write_text_at 头上那段）；落点的父目录不在＝NOT_FOUND（⛔ 隐式建夹）。
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "old-top.v", "to": "old-top.js" }),
        )
        .expect("R386：任意扩展名要能改");
        assert!(root.join("old-top.js").is_file());
        assert!(rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "old-top.js", "to": "notes/old-top.djs" })
        )
        .unwrap_err()
        .starts_with("[API_NOT_FOUND]"));
        fs::create_dir_all(root.join("notes")).unwrap();
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "old-top.js", "to": "notes/old-top.djs" }),
        )
        .expect("to=.djs 合法");
        assert!(root.join("notes/old-top.djs").is_file());
        // confinement（双端）＋跳目录。
        assert!(rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "notes/old-top.djs", "to": "../out.djs" })
        )
        .unwrap_err()
        .starts_with("[API_BAD_ARGS]"));
        assert!(rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "../out.djs", "to": "in.djs" })
        )
        .unwrap_err()
        .starts_with("[API_BAD_ARGS]"));
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::write(root.join("x.v"), "x").unwrap();
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "x.v", "to": "node_modules/x.v" }),
        )
        .expect("改名进 node_modules＝用户明令开放");
        assert!(rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "node_modules/x.v", "to": ".git/config" })
        )
        .unwrap_err()
        .contains("完整性"));
        // 审查 C4：目录⛔ 改进自己的子树（旧形＝撞 Windows 原始错，错归因）。大小写混写同拦。
        fs::create_dir_all(root.join("notes/inner")).unwrap();
        let inner = rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "notes", "to": "notes/inner/notes" }),
        )
        .unwrap_err();
        assert!(
            inner.starts_with("[API_BAD_REQUEST]") && inner.contains("子树"),
            "{inner}"
        );
        let mixed_case = rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "notes", "to": "NOTES/x" }),
        )
        .unwrap_err();
        assert!(
            mixed_case.contains("子树"),
            "大小写混写也是同一颗（Windows 不区分）：{mixed_case}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn renaming_a_doc_in_place_migrates_its_entries_and_relinks_value_references() {
        let root = tmp("rnmig");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub/adder.v"), "module adder; endmodule").unwrap();
        // 层表（实存形状）：本档条目 a.djs::i1＝adder.v；别档条目 top.djs::u1 的值指向本档。
        fs::write(
            root.join("sub").join(META_FILE),
            r#"{"bindings":{"a.djs::i1":"adder.v","top.djs::u1":"a.djs"}}"#,
        )
        .unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        let ok = rename_path_at(
            &root,
            &sink,
            json!({ "from": "sub/a.djs", "to": "sub/b.djs" }),
        )
        .expect("同层改名应过");
        assert_eq!(ok["rebound"], json!(1), "本档条目跟着换 host 名");
        assert_eq!(ok["relinked"], json!(1), "别档指过来的值就地改指");
        let got = pushed.into_inner();
        assert!(
            got.contains(&"siblings".to_string()) && got.contains(&"bindingsChanged".to_string()),
            "{got:?}"
        );
        let table = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert_eq!(
            table["bindings"]["b.djs::i1"],
            json!("adder.v"),
            "host 名随档走，值不动（同层）"
        );
        assert_eq!(
            table["bindings"]["top.djs::u1"],
            json!("b.djs"),
            "别档的值改指新落点"
        );
        assert!(
            table["bindings"].get("a.djs::i1").is_none(),
            "旧 host 名⛔ 留孤儿条目"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn moving_a_doc_across_dirs_refolds_values_into_a_new_layer_table() {
        let root = tmp("rnxdir");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::create_dir_all(root.join("other")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub/adder.v"), "module adder; endmodule").unwrap();
        fs::write(
            root.join("sub").join(META_FILE),
            r#"{"bindings":{"a.djs::i1":"adder.v"}}"#,
        )
        .unwrap();
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "sub/a.djs", "to": "other/b.djs" }),
        )
        .expect("跨层搬应过");
        // 旧层：本档条目摘走（表还在——别档可能还有份）；新层：表真落盘，值按新层折。
        let old_table = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert_eq!(old_table["bindings"], json!({}), "旧层⛔ 留孤儿 host 条目");
        let new_table = read_json(&root.join("other").join(META_FILE)).expect("新层表要真落盘");
        assert_eq!(
            new_table["bindings"]["b.djs::i1"],
            json!("../sub/adder.v"),
            "值＝相对新表所在目录"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn renaming_a_doc_with_an_unreadable_table_is_refused_whole() {
        let root = tmp("rnbad");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub").join(META_FILE), "不是 JSON").unwrap();
        let e = rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "sub/a.djs", "to": "sub/b.djs" }),
        )
        .unwrap_err();
        assert!(
            e.starts_with("[API_HANDLER_ERROR]") && e.contains("孤儿"),
            "{e}"
        );
        assert!(
            root.join("sub/a.djs").is_file() && !root.join("sub/b.djs").exists(),
            "拒单＝档名没动"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn renaming_a_folder_moves_its_tables_with_it_and_pushes_siblings() {
        let root = tmp("rndir");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub/adder.v"), "m").unwrap();
        fs::write(
            root.join("sub").join(META_FILE),
            r#"{"bindings":{"a.djs::i1":"adder.v"}}"#,
        )
        .unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        rename_path_at(&root, &sink, json!({ "from": "sub", "to": "sub2" })).expect("整夹改名应过");
        assert!(root.join("sub2/a.djs").is_file() && !root.join("sub").exists());
        let table = read_json(&root.join("sub2/.verilogviz.json")).unwrap();
        assert_eq!(
            table["bindings"]["a.djs::i1"],
            json!("adder.v"),
            "表随夹走＝host 与值自洽（同一颗目录作基准）"
        );
        assert!(
            pushed.into_inner().contains(&"siblings".to_string()),
            "夹里带了 .djs＝集合变了要推"
        );
        let _ = fs::remove_dir_all(&root);
    }

    // ── deletePath ────────────────────────────────────────────────────────────

    #[test]
    fn delete_removes_a_file_into_the_rollback_net_and_the_slot_restores() {
        let root = tmp("delf");
        fs::write(root.join("top.v"), "OLD").unwrap();
        let ok = delete_path_at(&root, &push_sink, json!({ "path": "top.v" })).expect("正常删应过");
        assert_eq!(ok["removed"]["files"], json!(1));
        assert_eq!(ok["removed"]["dirs"], json!(0));
        let seq = ok["snapshot"].as_u64().expect("删＝留了版");
        assert_eq!(
            fs::read_to_string(
                root.join(".vv/snapshots")
                    .join(seq.to_string())
                    .join("top.v")
            )
            .unwrap(),
            "OLD",
            "槽里是删前原文"
        );
        assert!(!root.join("top.v").exists());
        // 消费端真的认这颗槽：列得出、退得回（删错了退回来＝网的承诺）。
        let out = crate::rollback::list_versions(&root, "top.v", 50);
        assert_eq!(out.total, 1);
        assert!(out.versions.iter().all(|v| v.present));
        crate::rollback::restore(&root, "top.v", seq, SOURCE_READ_CAP_BYTES)
            .expect("删掉的版要退得回来");
        assert_eq!(fs::read_to_string(root.join("top.v")).unwrap(), "OLD");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_walks_a_directory_counts_it_and_snapshots_the_tree_under_one_seq() {
        let root = tmp("deld");
        fs::create_dir_all(root.join("pkg/deep")).unwrap();
        fs::create_dir_all(root.join("pkg/empty")).unwrap();
        fs::write(root.join("pkg/a.v"), "A").unwrap();
        fs::write(root.join("pkg/deep/b.sv"), "B").unwrap();
        let ok = delete_path_at(&root, &push_sink, json!({ "path": "pkg" })).expect("目录删应过");
        assert_eq!(ok["removed"]["files"], json!(2));
        assert_eq!(
            ok["removed"]["dirs"],
            json!(2),
            "deep 与 empty 都要数进回包"
        );
        let seq = ok["snapshot"].as_u64().expect("树进了网");
        assert!(root
            .join(".vv/snapshots")
            .join(seq.to_string())
            .join("pkg/a.v")
            .is_file());
        assert!(root
            .join(".vv/snapshots")
            .join(seq.to_string())
            .join("pkg/deep/b.sv")
            .is_file());
        assert!(!root.join("pkg").exists());
        assert!(
            ok.get("snapshotWhy").is_none(),
            "留了档就⛔ 附「没留档」的 why"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_of_an_empty_dir_leaves_slot_and_dir_marker_row() {
        // 空目录＝空槽＋dir 行（2026-11-07 格八族 A：扩展壳拍板「目录的存在本身也是状态」同修；
        // 旧形 snapshot:null＋snapshotWhy——绕网直删把「这夹存在过」这维静默丢了）。
        let root = tmp("dele");
        fs::create_dir_all(root.join("empty")).unwrap();
        let ok = delete_path_at(&root, &push_sink, json!({ "path": "empty" })).expect("空目录照删");
        let seq = ok["snapshot"].as_u64().expect("空目录也进网（seq 在场）");
        assert!(
            root.join(".vv/snapshots").join(seq.to_string()).is_dir(),
            "空槽要在：{ok}"
        );
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        assert!(
            index.contains("\"rel\":\"empty/\"")
                && index.contains("\"dir\":true")
                && index.ends_with(",\"op\":\"delete\"}\n"),
            "dir 标记行（尾斜杠/dir:true/op 收尾）：{index}"
        );
        assert!(
            ok.get("snapshotWhy").is_none(),
            "留了档就⛔ 附「没留档」的 why：{ok}"
        );
        assert!(!root.join("empty").exists());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_refuses_missing_paths_excluded_dirs_deep_trees_and_oversized_trees() {
        let root = tmp("delx");
        // 缺＝NOT_FOUND；confinement；跳目录（依赖目录连删也⛔——同一条纪律）。
        assert!(
            delete_path_at(&root, &push_sink, json!({ "path": "gone.v" }))
                .unwrap_err()
                .starts_with("[API_NOT_FOUND]")
        );
        assert!(
            delete_path_at(&root, &push_sink, json!({ "path": "../out.v" }))
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]")
        );
        // R474：node_modules 可删（用户明令开放）；完整性集 .git 照拒。
        let nm = root.join("node_modules");
        fs::create_dir_all(&nm).unwrap();
        fs::write(nm.join("x.v"), "x").unwrap();
        delete_path_at(&root, &push_sink, json!({ "path": "node_modules" }))
            .expect("删 node_modules＝用户明令开放");
        assert!(delete_path_at(&root, &push_sink, json!({ "path": ".git" }))
            .unwrap_err()
            .contains("完整性"));
        // 树深帽：比盘点深度还深的树整颗拒（⛔ 删到一半才发现进不了网）。
        let mut deep = root.join("d");
        fs::create_dir_all(&deep).unwrap();
        for _ in 0..=SCAN_DEPTH {
            deep = deep.join("d");
            fs::create_dir_all(&deep).unwrap();
        }
        assert!(delete_path_at(&root, &push_sink, json!({ "path": "d" }))
            .unwrap_err()
            .contains("盘点深度"));
        // 颗数帽：整颗拒，盘上原封不动。
        let big = root.join("many");
        fs::create_dir_all(&big).unwrap();
        for i in 0..(DELETE_SNAPSHOT_FILES_CAP + 1) {
            fs::write(big.join(format!("f{i}.v")), "x").unwrap();
        }
        let e = delete_path_at(&root, &push_sink, json!({ "path": "many" })).unwrap_err();
        assert!(e.starts_with("[API_TOO_LARGE]"), "{e}");
        assert!(big.is_dir(), "拒删＝盘上原封不动");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn deleting_a_doc_cleans_its_layer_table_instead_of_leaving_orphans() {
        let root = tmp("deldoc");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub/adder.v"), "m").unwrap();
        fs::write(root.join("sub").join(META_FILE),
            r#"{"bindings":{"a.djs::i1":"adder.v","top.djs::u1":"a.djs","top.djs::u2":"other.djs"}}"#).unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        let ok =
            delete_path_at(&root, &sink, json!({ "path": "sub/a.djs" })).expect("删 .djs 应过");
        assert_eq!(ok["rebound"], json!(1), "本档条目跟着档走");
        assert_eq!(ok["relinked"], json!(1), "别档指向本档的值＝写空取消");
        let got = pushed.into_inner();
        assert!(
            got.contains(&"siblings".to_string()) && got.contains(&"bindingsChanged".to_string()),
            "{got:?}"
        );
        let seq = ok["snapshot"].as_u64().expect("档本体进了网");
        assert!(root
            .join(".vv/snapshots")
            .join(seq.to_string())
            .join("sub/a.djs")
            .is_file());
        let table = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert!(
            table["bindings"].get("a.djs::i1").is_none(),
            "host 档没了条目⛔ 留"
        );
        assert_eq!(
            table["bindings"]["top.djs::u1"],
            json!(""),
            "指空的值＝读侧取消那一条"
        );
        assert_eq!(
            table["bindings"]["top.djs::u2"],
            json!("other.djs"),
            "别档自己的绑定⛔ 误伤"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn deleting_a_doc_with_an_unreadable_table_is_refused_and_the_file_stays() {
        let root = tmp("delbad");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub").join(META_FILE), "不是 JSON").unwrap();
        let e = delete_path_at(&root, &push_sink, json!({ "path": "sub/a.djs" })).unwrap_err();
        assert!(
            e.starts_with("[API_HANDLER_ERROR]") && e.contains("孤儿"),
            "{e}"
        );
        assert!(root.join("sub/a.djs").is_file(), "拒单＝档没动");
        let _ = fs::remove_dir_all(&root);
    }
}

/* ── R386（#202 三栏资源管理器·宿主数据源）：懒树／拷贝／放宽／部件角色 ─────────────────────
 * 全部 root 直调（State 壳溶解先例）——⛔ 起窗可证。本组全读案（childrenOf/readAnyText），
 * 无推送断言——file_op_tests 的推送哨兵不抄（抄了＝死码警告）。
 */
#[cfg(test)]
mod explorer_tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "vv-ex-{tag}-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    // ── childrenOf（三案）────────────────────────────────────────────────────

    #[test]
    fn read_any_text_reads_the_config_docs_but_refuses_the_ledger_and_dot_dirs() {
        // R390 自检补闸的两案：.vv/（审计账/快照）与 .git 内部⛔ 文本预览；普通任意扩展照读。
        // R415 补的那半颗：工程根那两颗**请用户自己写**的配置档照读（红线要落在编辑器里）；
        // R416 扩到第三名（project.json）＋层表 `.verilogviz.json`（任意一层一张——它不在
        // `.vv/` 那棵被挡的树里，本来就读得开写得上）。例外只 `.vv` 族三名——同目录里别的
        // （logs／audit）与子层同名那颗仍拒。
        let root = tmp("rat1");
        fs::create_dir_all(root.join(".vv/audit")).unwrap();
        fs::create_dir_all(root.join(".git/objects")).unwrap();
        fs::create_dir_all(root.join("sub/.vv")).unwrap();
        fs::write(root.join(".vv/audit/trace-x.jsonl"), "{\"ts\":1}").unwrap();
        fs::write(root.join(".vv/project.json"), "{\"a\":1}").unwrap();
        fs::write(
            root.join(".vv/api.json"),
            "{\"surfacesGlobal\":{\"rpc\":false}}",
        )
        .unwrap();
        fs::write(root.join(".vv/api.grants.json"), "{\"profiles\":{}}").unwrap();
        fs::write(root.join("sub/.vv/api.json"), "{}").unwrap();
        fs::write(root.join(meta_path("")), "{\"bindings\":{}}").unwrap();
        fs::write(root.join("sub/.verilogviz.json"), "{\"roles\":{}}").unwrap();
        fs::write(root.join(".git/config"), "[core]").unwrap();
        fs::write(root.join("Cargo.toml"), "[package]").unwrap();
        fs::write(root.join("notes.md"), "# hi").unwrap();
        let ok = read_any_text(&root, json!({ "path": "Cargo.toml" })).expect("任意扩展照读");
        assert_eq!(ok["content"], json!("[package]"));
        let r1 = read_any_text(&root, json!({ "path": ".vv/audit/trace-x.jsonl" }));
        assert!(r1.is_err(), "审计账⛔ 文本预览（完整性）");
        let r2 = read_any_text(&root, json!({ "path": ".git/config" }));
        assert!(r2.is_err(), ".git 内部⛔ 文本预览");
        let r3 = read_any_text(&root, json!({ "path": "notes.md" }));
        assert!(r3.is_ok(), ".md 照读");
        // R415 正件：那两颗配置档开得了（此前⛔ 打得开＝说明书让用户去改一颗壳里看不见的档）。
        let api = read_any_text(&root, json!({ "path": ".vv/api.json" })).expect("那颗配置档照读");
        assert!(
            api["content"].as_str().unwrap().contains("surfacesGlobal"),
            "回包正文＝盘上那份：{api}"
        );
        assert_eq!(
            api["name"],
            json!(".vv/api.json"),
            "回包名＝交来的那颗名（⛔ 折成别的形状）"
        );
        assert!(
            read_any_text(&root, json!({ "path": ".vv/api.grants.json" })).is_ok(),
            "授权档也照读（红线要指得出它）"
        );
        // R416 正件：声明档（第三名例外）＋层表（任意一层——它本来就不在被挡的树里）。
        let proj = read_any_text(&root, json!({ "path": ".vv/project.json" }))
            .expect("声明档照读（扩展壳那侧用户可编）");
        assert_eq!(
            proj["content"],
            json!("{\"a\":1}"),
            "回包正文＝盘上那份：{proj}"
        );
        assert!(
            read_any_text(&root, json!({ "path": "sub/.verilogviz.json" })).is_ok(),
            "子层的层表照读（bindings_chain 逐层各读各的那张）"
        );
        // 反向三件：例外⛔ 长成整棵 `.vv/`／⛔ 长成末段匹配（子层那颗运行期不看）。
        assert!(
            read_any_text(&root, json!({ "path": ".vv/logs/compile.log" })).is_err(),
            "日志⛔ 例外"
        );
        assert!(
            read_any_text(&root, json!({ "path": "sub/.vv/api.json" })).is_err(),
            "子层同名那颗⛔ 例外（运行期只 join 工程根那一份）"
        );
        assert!(
            read_any_text(&root, json!({ "path": "sub/.vv/project.json" })).is_err(),
            "声明档的例外也只在根上那颗"
        );
        // 大小写那一维：Windows 上 `.VV\API.JSON` 是同一颗文件，例外也认得（域界那颗主人折小写）。
        assert!(
            read_any_text(&root, json!({ "path": ".VV/API.json" })).is_ok(),
            "同颗文件的大小写形也照读"
        );
        // 例外只放**读**：写侧那颗闸逐字不动（放了＝fs.writeTextFile 能改授权档＝agent 能拆自己的闸）。
        let w = write_text_at(&root, ".vv/api.json", "{}", true, "writeTextFile");
        let werr = w.unwrap_err();
        assert!(
            werr.starts_with("[API_BAD_REQUEST]"),
            "写面那颗跳目录闸⛔ 跟着例外：{werr}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// RT-21（2026-11-08 裁）：凭据名册 ⇔ `shared/credentialFiles.json` 成对判据——cases 逐案过，
    /// 三列名册⛔ 空（空名册＝闸静默失明还全绿）。反向自证：名册档里翻任一案的 hit＝本格当场红。
    #[test]
    fn credential_file_roster_matches_shared_fixtures() {
        let v: Value =
            serde_json::from_str(include_str!("../../shared/credentialFiles.json")).unwrap();
        let (exact, prefixes, suffixes) = credential_roster();
        assert!(
            !exact.is_empty() && !prefixes.is_empty() && !suffixes.is_empty(),
            "名册三列⛔ 空（空名册＝闸失明）"
        );
        let cases = v["cases"].as_array().expect("cases 要在");
        assert!(
            cases.len() >= 20,
            "成对案数下限（误伤面与正案都要够厚）: {}",
            cases.len()
        );
        for c in cases {
            let p = c["path"].as_str().unwrap();
            assert_eq!(
                is_credential_path(p),
                c["hit"].as_bool().unwrap(),
                "{}（{}）",
                p,
                c["why"].as_str().unwrap_or("")
            );
        }
    }

    /// RT-21 用户面同闸：readAnyText 预览一打开＝明文钥匙进 webview 与它的复制键，与 mcp 面同拒同句。
    #[test]
    fn read_any_text_refuses_credential_files_too() {
        let root = tmp("rt21");
        fs::write(
            root.join(".env"),
            "ANTHROPIC_API_KEY=sk-RT21-SECRET-KEY-9999\n",
        )
        .unwrap();
        fs::write(
            root.join("opencode.json"),
            r#"{"apiKey":"sk-RT21-OC-KEY-7777"}"#,
        )
        .unwrap();
        fs::write(root.join("top.v"), "module t; endmodule").unwrap();
        let e1 = read_any_text(&root, json!({ "path": ".env" })).unwrap_err();
        assert!(e1.starts_with("[API_CREDENTIAL_FILE]"), "凭据档拒码: {e1}");
        assert!(
            e1.contains("凭据档") && e1.contains("编辑器"),
            "拒句指路编辑器: {e1}"
        );
        assert!(!e1.contains("sk-RT21"), "拒句⛔ 带秘钥值: {e1}");
        let e2 = read_any_text(&root, json!({ "path": "opencode.json" })).unwrap_err();
        assert!(
            e2.starts_with("[API_CREDENTIAL_FILE]"),
            "opencode 族同拒: {e2}"
        );
        assert!(
            read_any_text(&root, json!({ "path": "top.v" })).is_ok(),
            "源码档照读（误伤面）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn children_of_lists_one_level_full_sorted_dirs_first_case_insensitive() {
        let root = tmp("ch1");
        fs::create_dir_all(root.join("Zeta")).unwrap();
        fs::create_dir_all(root.join("apple")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::write(root.join("B.txt"), "BBBB").unwrap();
        fs::write(root.join("a.v"), "AA").unwrap();
        fs::write(root.join(".gitignore"), "#").unwrap();
        fs::write(root.join("no-ext"), "x").unwrap();
        let out = children_of_at(&root, json!({ "path": "" })).expect("空串＝工程根是正当实参");
        assert_eq!(out["path"], json!(""));
        assert_eq!(out["truncated"], json!(false));
        // 目录在前、组内大小写不敏：apple < Zeta（'a'<'z'）；.git/node_modules 照列＝⛔ 排除（用户明令全量）。
        let dirs: Vec<String> = out["dirs"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| d["name"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(
            dirs,
            vec![".git", "apple", "node_modules", "Zeta"],
            "目录在前＋大小写不敏＋点开头照列：{dirs:?}"
        );
        let files: Vec<(String, u64)> = out["files"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| {
                (
                    f["name"].as_str().unwrap().to_string(),
                    f["size"].as_u64().unwrap(),
                )
            })
            .collect();
        assert_eq!(
            files,
            vec![
                (".gitignore".to_string(), 1),
                ("a.v".to_string(), 2),
                ("B.txt".to_string(), 4),
                ("no-ext".to_string(), 1)
            ],
            "文件组大小写不敏（.gitignore<'a'<'b.txt'<'n）＋size 真读数：{files:?}"
        );
        // rel＝根相对、name＝末段；嵌套一层 rel 带目录前缀；跨层进 node_modules ⛔ 被拦（全量语义与 scan_rels 的跳目录集是两回事）。
        fs::write(root.join("Zeta/deep.json"), "{\"k\":1}").unwrap();
        let sub = children_of_at(&root, json!({ "path": "Zeta" })).expect("嵌套一层照列");
        assert_eq!(sub["files"][0]["rel"], json!("Zeta/deep.json"));
        assert_eq!(sub["files"][0]["size"], json!(7));
        let ignored = children_of_at(&root, json!({ "path": "node_modules" }))
            .expect("node_modules 也要列得进去（全量）");
        assert_eq!(ignored["path"], json!("node_modules"));
        assert_eq!(
            ignored["dirs"].as_array().unwrap().len() + ignored["files"].as_array().unwrap().len(),
            0
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn children_of_caps_at_5000_and_says_truncated() {
        let root = tmp("ch2");
        fs::create_dir_all(root.join("many")).unwrap();
        for i in 0..(DIR_CHILDREN_CAP + 1) {
            fs::write(root.join("many").join(format!("f{i:05}.txt")), "x").unwrap();
        }
        let out =
            children_of_at(&root, json!({ "path": "many" })).expect("超帽也要回包（帽只咬回包）");
        assert_eq!(
            out["truncated"],
            json!(true),
            "超帽＝truncated:true 那句真话"
        );
        assert_eq!(
            out["total"],
            json!(DIR_CHILDREN_CAP + 1),
            "total＝截前的真颗数（前端那句「共 m 项」的料）"
        );
        let got = out["files"].as_array().unwrap().len();
        assert_eq!(
            got, DIR_CHILDREN_CAP,
            "回前 {DIR_CHILDREN_CAP} 颗，实回 {got}"
        );
        // 恰好帽上（=5000）⛔ 算截断——"工程很大"这句假话的防线（capInfo 同一条边界判法）。
        let root2 = tmp("ch2b");
        for i in 0..DIR_CHILDREN_CAP {
            fs::write(root2.join(format!("g{i:05}.txt")), "x").unwrap();
        }
        let exact = children_of_at(&root2, json!({ "path": "" })).expect("恰好帽上照回");
        assert_eq!(exact["truncated"], json!(false));
        assert_eq!(exact["files"].as_array().unwrap().len(), DIR_CHILDREN_CAP);
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
    }

    #[test]
    fn children_of_confines_to_root_and_refuses_files_and_missing_paths() {
        let root = tmp("ch3");
        fs::write(root.join("plain.txt"), "x").unwrap();
        // 逃根拒（confinement）。
        for bad in ["../out", "a/../../b", "C:/tmp", "/abs"] {
            assert!(
                children_of_at(&root, json!({ "path": bad }))
                    .unwrap_err()
                    .starts_with("[API_BAD_ARGS]"),
                "{bad} 要被拒"
            );
        }
        // 文件不是目录＝BAD_REQUEST；缺＝NOT_FOUND；实参形状＝BAD_ARGS。
        let e = children_of_at(&root, json!({ "path": "plain.txt" })).unwrap_err();
        assert!(
            e.starts_with("[API_BAD_REQUEST]") && e.contains("不是目录"),
            "{e}"
        );
        assert!(children_of_at(&root, json!({ "path": "gone" }))
            .unwrap_err()
            .starts_with("[API_NOT_FOUND]"));
        assert!(
            children_of_at(&root, json!({}))
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]"),
            "缺 path＝形状闸拦"
        );
        assert!(children_of_at(&root, json!({ "path": 7 }))
            .unwrap_err()
            .starts_with("[API_BAD_ARGS]"));
        let _ = fs::remove_dir_all(&root);
    }
}

// ── copyPath（四案）─────────────────────────────────────────────────────────
#[cfg(test)]
mod copy_path_tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "vv-ex-{tag}-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn push_sink(_op: &str) {}
    fn push_panic(op: &str) {
        panic!("这颗案⛔ 推送（摸到 {op}）");
    }

    #[test]
    fn copy_path_copies_bytes_for_any_extension_including_binary() {
        let root = tmp("cp1");
        let mut png = vec![
            0x89u8, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00, 0xfe,
        ];
        png.extend_from_slice("not utf8 on purpose".as_bytes());
        fs::write(root.join("pic.png"), &png).unwrap();
        fs::write(root.join("config.json"), "{\"a\":1}").unwrap();
        // .json 与二进制 .png 都照拷（无扩展名限制）＋字节级（原字节原样，⛔ 文本折算）。
        let orphan = copy_path_at(
            &root,
            &push_panic,
            json!({ "from": "config.json", "to": "cfg/config.copy.json" }),
        )
        .unwrap_err();
        assert!(
            orphan.starts_with("[API_NOT_FOUND]") && orphan.contains("createFolder"),
            "{orphan}"
        );
        fs::create_dir_all(root.join("cfg")).unwrap();
        let ok = copy_path_at(
            &root,
            &push_panic,
            json!({ "from": "config.json", "to": "cfg/config.copy.json" }),
        )
        .expect(".json 要能拷");
        assert_eq!(
            fs::read_to_string(root.join("cfg/config.copy.json")).unwrap(),
            "{\"a\":1}"
        );
        assert_eq!(
            ok["path"],
            json!("cfg/config.copy.json"),
            "落点也要说（并行契约的键）"
        );
        assert_eq!(ok["created"], json!(true));
        assert_eq!(ok["snapshot"], Value::Null, "新建＝网②支，没有上一版可留");
        let bin = copy_path_at(
            &root,
            &push_panic,
            json!({ "from": "pic.png", "to": "cfg/pic2.png" }),
        )
        .expect("二进制要能拷");
        assert_eq!(bin["bytes"], json!(png.len()));
        assert_eq!(
            fs::read(root.join("cfg/pic2.png")).unwrap(),
            png,
            "字节级：拷出来一颗字节都不差"
        );
        assert_eq!(bin["created"], json!(true));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn copy_path_overwrite_requires_flag_and_snapshots_the_previous_bytes() {
        let root = tmp("cp2");
        fs::write(root.join("src.txt"), "NEW").unwrap();
        fs::write(root.join("dst.txt"), "OLD-CONTENT").unwrap();
        // 缺省拒：to 已在＝⛔ 静默顶掉（VS Code 粘贴同款），被顶那颗原封不动。
        let no = copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "src.txt", "to": "dst.txt" }),
        )
        .unwrap_err();
        assert!(
            no.starts_with("[API_BAD_REQUEST]") && no.contains("overwrite"),
            "{no}"
        );
        assert_eq!(
            fs::read_to_string(root.join("dst.txt")).unwrap(),
            "OLD-CONTENT"
        );
        // overwrite:true＝盖，且旧字节先进网（盖前快照照网）。
        let ok = copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "src.txt", "to": "dst.txt", "overwrite": true }),
        )
        .expect("带 overwrite 要盖");
        assert_eq!(fs::read_to_string(root.join("dst.txt")).unwrap(), "NEW");
        assert_eq!(ok["created"], json!(false));
        assert_eq!(ok["replacedBytes"], json!(11), "被顶那颗的原字节数要说得出");
        let seq = ok["snapshot"].as_u64().expect("盖＝旧版进了网");
        assert_eq!(
            fs::read_to_string(
                root.join(".vv/snapshots")
                    .join(seq.to_string())
                    .join("dst.txt")
            )
            .unwrap(),
            "OLD-CONTENT",
            "槽里是盖前原文"
        );
        // 网的消费端真认这颗槽：退得回来。
        crate::rollback::restore(&root, "dst.txt", seq, SOURCE_READ_CAP_BYTES)
            .expect("盖错的版要退得回");
        assert_eq!(
            fs::read_to_string(root.join("dst.txt")).unwrap(),
            "OLD-CONTENT"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn copy_path_refuses_missing_source_self_copy_dirs_and_off_limit_targets() {
        let root = tmp("cp3");
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::create_dir_all(root.join("adir")).unwrap();
        fs::write(root.join("adir/a.txt"), "A").unwrap();
        fs::write(root.join("a.txt"), "A").unwrap();
        fs::write(root.join("occupied"), "O").unwrap();
        // from 缺＝NOT_FOUND；from==to 拒；目录整拷的落点已在＝整单拒（⛔ merge——递归真拷
        // 与帽的案见 copy_path_duplicates_a_folder_recursively_and_pushes_siblings_for_djs）。
        assert!(copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "gone.txt", "to": "x.txt" })
        )
        .unwrap_err()
        .starts_with("[API_NOT_FOUND]"));
        let self_copy =
            copy_path_at(&root, &push_sink, json!({ "from": "a.txt", "to": "a.txt" })).unwrap_err();
        assert!(
            self_copy.starts_with("[API_BAD_REQUEST]") && self_copy.contains("同一颗"),
            "{self_copy}"
        );
        // 审查 C4：目录⛔ 拷进自己的子树（段界对齐＋大小写无关＝Windows 同盘）；同前缀兄弟目录⛔ 误伤。
        let inner = copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "adir", "to": "adir/inner/adir" }),
        )
        .unwrap_err();
        assert!(
            inner.starts_with("[API_BAD_REQUEST]") && inner.contains("子树"),
            "{inner}"
        );
        let mixed_case =
            copy_path_at(&root, &push_sink, json!({ "from": "adir", "to": "ADIR/x" })).unwrap_err();
        assert!(
            mixed_case.contains("子树"),
            "大小写混写也是同一颗（Windows 不区分）：{mixed_case}"
        );
        copy_path_at(&root, &push_sink, json!({ "from": "adir", "to": "adir2" }))
            .expect("同前缀兄弟目录是正当落点，⛔ 误伤");
        let dir = copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "adir", "to": "occupied" }),
        )
        .unwrap_err();
        assert!(
            dir.starts_with("[API_BAD_REQUEST]") && dir.contains("已在"),
            "{dir}"
        );
        // 跳目录闸（双端）＋confinement（双端）。
        // R474：node_modules 双端按用户令开放（正向钉）；完整性集 .git 反钉。
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::write(root.join("node_modules/lib.txt"), "x").unwrap();
        copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "a.txt", "to": "node_modules/x.txt" }),
        )
        .expect("拷进 node_modules＝用户明令开放");
        copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "node_modules/lib.txt", "to": "y.txt" }),
        )
        .expect("从 node_modules 拷出＝用户明令开放");
        assert!(copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "a.txt", "to": ".git/config" })
        )
        .unwrap_err()
        .contains("完整性"));
        assert!(copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "a.txt", "to": "../out.txt" })
        )
        .unwrap_err()
        .starts_with("[API_BAD_ARGS]"));
        assert!(copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "../out.txt", "to": "in.txt" })
        )
        .unwrap_err()
        .starts_with("[API_BAD_ARGS]"));
        // 超帽＝TOO_LARGE（帽与删面同族的裁量）。
        let big = vec![b'x'; (COPY_BYTES_CAP + 1) as usize];
        fs::write(root.join("big.bin"), &big).unwrap();
        assert!(copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "big.bin", "to": "big2.bin" })
        )
        .unwrap_err()
        .starts_with("[API_TOO_LARGE]"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn copy_path_of_a_doc_pushes_siblings_and_the_copy_carries_no_role() {
        let root = tmp("cp4");
        fs::write(root.join("src.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join(META_FILE), r#"{"roles":{"src.djs":"circuit"}}"#).unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        copy_path_at(&root, &sink, json!({ "from": "src.djs", "to": "copy.djs" }))
            .expect("拷 .djs 应过");
        assert!(
            pushed.into_inner().contains(&"siblings".to_string()),
            "部件集合变了＝写完必推"
        );
        // 副本不带身份：源是 circuit，副本缺省部件（扩展壳 duplicateFile「role 不随副本」同款裁量）。
        assert_eq!(
            doc_role_of(&root, "copy.djs", &mut HashMap::new()),
            "part",
            "角色⛔ 随拷"
        );
        assert_eq!(
            doc_role_of(&root, "src.djs", &mut HashMap::new()),
            "circuit",
            "源档自己的角色原封不动"
        );
        let table = read_json(&root.join(META_FILE)).unwrap();
        assert!(
            table["roles"].get("copy.djs").is_none(),
            "副本不在表里留身份条目"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn copy_path_duplicates_a_folder_recursively_and_pushes_siblings_for_djs() {
        // R419／W2·MAP#22：目录整拷＝「宿主 FS 批 copy 递归核」——两段式（先清单验帽后落盘）、
        // 落点已在整单拒 ⛔ merge、夹内任一 .djs 推 siblings、帽炸＝整单拒 ⛔ 半成品。
        let root = tmp("cp5");
        fs::create_dir_all(root.join("tree/sub/deep")).unwrap();
        fs::write(root.join("tree/a.txt"), "A").unwrap();
        fs::write(root.join("tree/sub/b.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("tree/sub/deep/c.txt"), "C").unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        let receipt = copy_path_at(&root, &sink, json!({ "from": "tree", "to": "tree 副本" }))
            .expect("整夹递归拷应过");
        assert_eq!(receipt["files"], json!(3), "回执报整拷颗数");
        assert_eq!(
            receipt["bytes"],
            json!(1 + 12 + 1),
            "回报字节总和（a.txt+b.djs+c.txt）"
        );
        assert!(
            pushed.borrow().contains(&"siblings".to_string()),
            "夹内有 .djs＝集合变了写完必推"
        );
        assert_eq!(
            fs::read_to_string(root.join("tree 副本/a.txt")).unwrap(),
            "A",
            "浅层逐颗落"
        );
        assert_eq!(
            fs::read_to_string(root.join("tree 副本/sub/b.djs")).unwrap(),
            r#"{"cells":[]}"#,
            "夹内 .djs 字节原样"
        );
        assert_eq!(
            fs::read_to_string(root.join("tree 副本/sub/deep/c.txt")).unwrap(),
            "C",
            "深层逐颗落（子夹跟着建）"
        );
        assert_eq!(
            fs::read_to_string(root.join("tree/sub/deep/c.txt")).unwrap(),
            "C",
            "源树原封不动"
        );
        // 无 .djs 的夹＝集合没变 ⛔ 惊扰推送。
        fs::create_dir_all(root.join("plain")).unwrap();
        fs::write(root.join("plain/x.txt"), "X").unwrap();
        copy_path_at(
            &root,
            &push_panic,
            json!({ "from": "plain", "to": "plain2" }),
        )
        .expect("无 .djs 夹整拷应过且 ⛔ 推送");
        assert!(fs::read_to_string(root.join("plain2/x.txt")).unwrap() == "X");
        // 夹内单颗超帽＝整单拒且 ⛔ 半成品（落点夹一颗不落）。
        let big = vec![b'x'; (COPY_BYTES_CAP + 1) as usize];
        fs::create_dir_all(root.join("bigdir")).unwrap();
        fs::write(root.join("bigdir/big.bin"), &big).unwrap();
        let capped = copy_path_at(
            &root,
            &push_sink,
            json!({ "from": "bigdir", "to": "bigdir2" }),
        )
        .unwrap_err();
        assert!(
            capped.starts_with("[API_TOO_LARGE]") && capped.contains("拆大件"),
            "{capped}"
        );
        assert!(
            !root.join("bigdir2").exists(),
            "整单拒＝两段式先验帽后落盘，⛔ 半成品"
        );
        let _ = fs::remove_dir_all(&root);
    }
}

// ── 放宽（两案）＋setDocRole（两案）＋角色随迁/清表 ───────────────────────────
#[cfg(test)]
mod relax_role_tests {
    use super::*;

    /// 台账移交⑨ 的成对判据：`shared/rolesLayerFixtures.json` 由本格与 vitest
    /// （tests/unit/rolesLayer.test.ts）**各吃一遍**——契约正本是 `shared/rolesLayer.ts`，
    /// roles_rekey/roles_remove/roles_put/roles_move_across 四颗是它的逐字镜像；判比对＝键值集合
    /// （键序⛔ 是判据：JS 保插入序、Rust 看实现）。
    /// 反向自证：把任一镜像的语义改掉（如 roles_remove 不摘空段）⇒ 对应夹具案当场红。
    #[test]
    fn roles_layer_mirror_eats_shared_fixtures() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/rolesLayerFixtures.json");
        let raw = fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("夹具读不到：{}（{e}）", path.display()));
        let fx: Value =
            serde_json::from_str(&raw).expect("rolesLayerFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("夹具该有 cases 数组");
        assert!(cases.len() >= 8, "夹具⛔ 空转：{}", cases.len());
        for c in cases {
            let name = c["case"].as_str().unwrap_or("?");
            let mut meta = c["meta"].clone();
            let mut to_meta = c.get("toMeta").cloned().unwrap_or(Value::Null);
            let changed = match c["op"].as_str().unwrap() {
                "rekey" => roles_rekey(
                    &mut meta,
                    c["baseFrom"].as_str().unwrap(),
                    c["baseTo"].as_str().unwrap(),
                ),
                "remove" => roles_remove(&mut meta, c["base"].as_str().unwrap()),
                "moveAcross" => roles_move_across(
                    &mut meta,
                    &mut to_meta,
                    c["baseFrom"].as_str().unwrap(),
                    c["baseTo"].as_str().unwrap(),
                ),
                other => panic!("{name}：未知 op {other}（词表膨胀＝两壳尺要同批补）"),
            };
            assert_eq!(
                changed,
                c["expectChanged"].as_bool().unwrap(),
                "{name}：返回位"
            );
            assert_eq!(meta, c["expectMeta"], "{name}");
            if let Some(want) = c.get("expectToMeta") {
                assert_eq!(&to_meta, want, "{name}（目的侧）");
            }
        }
    }

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "vv-ex-{tag}-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn push_sink(_op: &str) {}
    fn push_panic(op: &str) {
        panic!("这颗案⛔ 推送（摸到 {op}）");
    }

    #[test]
    fn relaxed_write_family_accepts_any_extension_and_json_configs() {
        let root = tmp("rx1");
        // writeTextFile：.json／无后缀／.abc 都照写（R386 前三者都在 SOURCE_WRITE_EXT 射程外）。
        write_text_at(&root, "package.json", "{}", false, "writeTextFile")
            .expect(".json 配置档要能写");
        write_text_at(&root, "Makefile", "all:\n", false, "writeTextFile").expect("无后缀要能写");
        write_text_at(&root, "notes.abc", "x", false, "writeTextFile").expect("陌生后缀要能写");
        // createFile：同射程（已存在拒那颗原样）；renamePath：落点任意扩展名（VS Code F2 语义）。
        create_file_at(
            &root,
            json!({ "path": "data.csv", "content": "a,b\n1,2\n" }),
        )
        .expect(".csv 要能建");
        rename_path_at(
            &root,
            &push_panic,
            json!({ "from": "data.csv", "to": "data.tsv" }),
        )
        .expect("改成陌生后缀要能改");
        assert!(root.join("data.tsv").is_file());
        // 同一族对 .djs 的新建仍专拒（指回 newDoc）——放宽⛔ 动分工。
        assert!(create_file_at(&root, json!({ "path": "x.djs" }))
            .unwrap_err()
            .contains("newDoc"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_domain_filters_still_guard_the_compile_domain_after_the_relaxation() {
        let root = tmp("rx2");
        fs::write(root.join("config.json"), "{\"a\":1}").unwrap();
        // 责任转移的证人：写面放宽了，但编译画布的读通道一颗没松——readSource 仍只认编译域∪沙盒域。
        let e = read_source(&root, json!({ "path": "config.json" })).unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]") && e.contains("readSource 只认"),
            "{e}"
        );
        // listSources 仍只列 VERILOG_EXT（域过滤的主人）——.json/.md 不进画布源清单。
        fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        fs::write(root.join("readme.md"), "md").unwrap();
        let srcs = list_sources(&root).0;
        assert!(
            srcs.contains(&"top.v".to_string())
                && !srcs.contains(&"readme.md".to_string())
                && !srcs.contains(&"config.json".to_string()),
            "域过滤仍守着编译域：{srcs:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 批量读源（2026-11-08 性能批①）：一枪 N 颗＝逐颗走 `read_source_one` 那份尺（射程/帽/跳目录同码同句），
    /// **逐颗折叠**（⛔ 整批毙）——坏颗进 `failed[{name,error}]`（原机读码照带），好颗进 `files[{name,content}]`
    /// 保请求序；引擎侧把 failed 当「读不到」折进 bindingErrors＝与串行时代一颗读不到的下落同构。
    #[test]
    fn read_sources_folds_per_file_and_keeps_the_single_shot_rules() {
        let root = tmp("rs-batch");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("a.v"), "module a; endmodule").unwrap();
        fs::write(root.join("sub/b.sv"), "module b; endmodule").unwrap();
        fs::write(root.join("notes.txt"), "x").unwrap();
        let out = read_sources(
            &root,
            json!({ "paths": ["a.v", "gone.v", "notes.txt", "sub/b.sv"] }),
        )
        .unwrap();
        let files = out["files"].as_array().expect("files 恒在");
        assert_eq!(files.len(), 2, "好颗两颗: {out}");
        assert_eq!(files[0]["name"], json!("a.v"), "回包保请求序");
        assert_eq!(files[0]["content"], json!("module a; endmodule"));
        assert_eq!(files[1]["name"], json!("sub/b.sv"));
        let failed = out["failed"].as_array().expect("failed 恒在");
        assert_eq!(failed.len(), 2, "坏颗两颗: {out}");
        assert!(
            failed[0]["name"] == json!("gone.v")
                && failed[0]["error"]
                    .as_str()
                    .unwrap_or("")
                    .contains("NOT_FOUND"),
            "查无那颗如实折进 failed 且码照带: {failed:?}"
        );
        assert!(
            failed[1]["name"] == json!("notes.txt")
                && failed[1]["error"].as_str().unwrap_or("").contains("只认"),
            "射程外与单颗同尺同句: {failed:?}"
        );
        // 空批＝合法的零颗；两颗键恒在（形状稳定，调用方⛔ 判键在不在）
        let out2 = read_sources(&root, json!({ "paths": [] })).unwrap();
        assert_eq!(out2["files"], json!([]));
        assert_eq!(out2["failed"], json!([]));
        // deskLocal 臂内自守（R368 形：⛔ 进 apiRequired，必填/形状在臂里）：缺 paths／非数组／非字符串元全拒
        let e = read_sources(&root, json!({})).unwrap_err();
        assert!(e.starts_with("[API_BAD_ARGS]"), "{e}");
        let e2 = read_sources(&root, json!({ "paths": "a.v" })).unwrap_err();
        assert!(e2.starts_with("[API_BAD_ARGS]"), "{e2}");
        let out3 = read_sources(&root, json!({ "paths": ["a.v", 42] })).unwrap();
        let f3 = out3["failed"].as_array().unwrap();
        assert!(
            f3.iter()
                .any(|x| x["error"].as_str().unwrap_or("").contains("BAD_ARGS")),
            "非字符串元逐颗折：{f3:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn set_doc_role_writes_the_roles_section_of_the_doc_dir_table_and_siblings_read_it() {
        let root = tmp("sr1");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("sub/other.djs"), r#"{"cells":[]}"#).unwrap();
        let pushed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushed.borrow_mut().push(op.to_string());
        // 表不存在＝建一张（「设角色」是显式动作）；roles 段落本档相对名。
        let ok = set_doc_role_at(
            &root,
            &sink,
            json!({ "doc": "sub/a.djs", "role": "circuit" }),
        )
        .expect("设 circuit 应过");
        assert_eq!(ok["table"], json!("sub/.verilogviz.json"));
        let table = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert_eq!(
            table["roles"]["a.djs"],
            json!("circuit"),
            "role 落本档所在目录那张表"
        );
        assert!(
            pushed.into_inner().contains(&"siblings".to_string()),
            "写完必推 siblings（打分管要刷）"
        );
        // 读端（send_init/push_siblings 的数据源）真吃这条：a.djs=circuit、other.djs 缺省 part。
        assert_eq!(
            doc_role_of(&root, "sub/a.djs", &mut HashMap::new()),
            "circuit"
        );
        assert_eq!(
            doc_role_of(&root, "sub/other.djs", &mut HashMap::new()),
            "part",
            "缺席＝'part' 缺省（扩展壳缺省全部件同款）"
        );
        // 显式写回 part：同一条目改值（⛔ 两种"没说"）。
        set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": "sub/a.djs", "role": "part" }),
        )
        .expect("设 part 应过");
        assert_eq!(
            read_json(&root.join("sub").join(META_FILE)).unwrap()["roles"]["a.djs"],
            json!("part")
        );
        // 已有表（带 bindings 与手编段）＝只动 roles 段，其余一颗不碰。
        fs::write(
            root.join("sub").join(META_FILE),
            r#"{"$schema":"x","bindings":{"a.djs::i1":"adder.v"},"private":{"k":1}}"#,
        )
        .unwrap();
        set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": "sub/a.djs", "role": "circuit" }),
        )
        .expect("已有表照设");
        let kept = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert_eq!(kept["$schema"], json!("x"), "手编段⛔ 被抹");
        assert_eq!(
            kept["bindings"]["a.djs::i1"],
            json!("adder.v"),
            "绑定段⛔ 被抹"
        );
        assert_eq!(kept["private"]["k"], json!(1), "用户私货⛔ 被抹");
        assert_eq!(kept["roles"]["a.djs"], json!("circuit"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn set_doc_role_refuses_bad_role_non_docs_missing_and_skipped_dirs() {
        let root = tmp("sr2");
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::write(root.join("top.v"), "m").unwrap();
        fs::write(root.join("node_modules/hidden.djs"), "{}").unwrap();
        // role 词表外＝BAD_ARGS；非 .djs＝BAD_REQUEST；缺档＝NOT_FOUND；跳目录＝拒；缺 doc＝形状闸拦。
        let bad_role = set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": "top.v", "role": "chief" }),
        )
        .unwrap_err();
        assert!(
            bad_role.starts_with("[API_BAD_ARGS]") && bad_role.contains("part"),
            "{bad_role}"
        );
        let not_doc = set_doc_role_at(&root, &push_sink, json!({ "doc": "top.v", "role": "part" }))
            .unwrap_err();
        assert!(
            not_doc.starts_with("[API_BAD_REQUEST]") && not_doc.contains(".djs"),
            "{not_doc}"
        );
        assert!(set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": "gone.djs", "role": "part" })
        )
        .unwrap_err()
        .starts_with("[API_NOT_FOUND]"));
        // R474：node_modules 的 .djs 角色设定按用户令开放（正向钉）；完整性集 .vv 反钉。
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::write(root.join("node_modules/hidden.djs"), "{}").unwrap();
        set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": "node_modules/hidden.djs", "role": "part" }),
        )
        .expect("node_modules 部件角色＝用户明令开放");
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv/hidden.djs"), "{}").unwrap();
        assert!(set_doc_role_at(
            &root,
            &push_sink,
            json!({ "doc": ".vv/hidden.djs", "role": "part" })
        )
        .unwrap_err()
        .contains("完整性"));
        assert!(
            set_doc_role_at(&root, &push_sink, json!({ "role": "part" }))
                .unwrap_err()
                .starts_with("[API_BAD_ARGS]")
        );
        // 没表没条目＝缺省部件（siblings 的 role 段回填真吃这个缺省）。
        fs::write(root.join("plain.djs"), "{}").unwrap();
        let sibs = siblings_of(&root, "plain.djs");
        assert!(sibs.is_empty(), "工程里只有本档＝没有 siblings");
        assert_eq!(
            doc_role_of(&root, "plain.djs", &mut HashMap::new()),
            "part",
            "缺表缺条目＝part 缺省"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn renaming_and_deleting_a_doc_migrates_and_cleans_its_role_entry() {
        let root = tmp("sr3");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::create_dir_all(root.join("other")).unwrap();
        fs::write(root.join("sub/a.djs"), "{}").unwrap();
        fs::write(
            root.join("sub").join(META_FILE),
            r#"{"roles":{"a.djs":"circuit"}}"#,
        )
        .unwrap();
        // 同层改名＝原地换键；跨层搬家＝条目随档进新层表。
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "sub/a.djs", "to": "sub/b.djs" }),
        )
        .expect("同层改名应过");
        let same = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert_eq!(same["roles"]["b.djs"], json!("circuit"), "角色键随档走");
        assert!(same["roles"].get("a.djs").is_none(), "旧键⛔ 留孤儿条目");
        rename_path_at(
            &root,
            &push_sink,
            json!({ "from": "sub/b.djs", "to": "other/c.djs" }),
        )
        .expect("跨层搬应过");
        let new_table = read_json(&root.join("other").join(META_FILE)).expect("新层表要真落盘");
        assert_eq!(
            new_table["roles"]["c.djs"],
            json!("circuit"),
            "角色条目搬进新层表"
        );
        let old_table = read_json(&root.join("sub").join(META_FILE)).unwrap();
        assert!(
            old_table["roles"].get("b.djs").is_none(),
            "旧层⛔ 留孤儿条目"
        );
        // 删除＝清条目（同名重建⛔ 悄悄继承旧角色）。
        delete_path_at(&root, &push_sink, json!({ "path": "other/c.djs" })).expect("删 .djs 应过");
        let after = read_json(&root.join("other").join(META_FILE)).unwrap();
        assert!(
            after["roles"].get("c.djs").is_none(),
            "删档＝角色条目同批清"
        );
        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod materialize_tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let p = Path::new(env!("CARGO_MANIFEST_DIR")).join(format!(
            "../.tmpbuild/rust-materialize-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).expect("临时工程根建不出来");
        p
    }

    /// W3／R407 成对判据：`shared/parseLiteFixtures.json` 的 Rust 这半颗（vitest 那半颗＝tests/unit/parseLite.test.ts）。
    /// 改一边不改另一边 ⇒ 两头各红一头（bindingsFixtures／scanFixtures 同法）。
    #[test]
    fn parse_lite_fixture_parity() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/parseLiteFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/parseLiteFixtures.json（改路径要同步改这里）");
        let fx: Value = serde_json::from_str(&raw).expect("parseLiteFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 14, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let src = c["source"].as_str().unwrap();
            let want_m: Vec<&str> = c["modules"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            let want_i: Vec<&str> = c["instances"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            assert_eq!(parse_verilog_modules(src), want_m, "modules · {name}");
            assert_eq!(parse_verilog_instances(src), want_i, "instances · {name}");
        }
    }

    /// T4（2026-11-08·扩展线 6b3d465 同尺）实例级镜像的成对判：`shared/verilogInstanceRowsFixtures.json`
    /// 由本臂与 vitest（parseLite.test.ts 的 T4 格）**各吃一遍**——行数/实例名/类型/行号逐格相等。
    /// 反向自证：退回类型级（按类型去重＋id2∈defined 株连滤）＝案①②当场红。
    #[test]
    fn instance_rows_fixture_parity() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../shared/verilogInstanceRowsFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/verilogInstanceRowsFixtures.json（改路径要同步改这里）");
        let fx: Value =
            serde_json::from_str(&raw).expect("verilogInstanceRowsFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 5, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["case"].as_str().unwrap_or("?");
            let src = c["src"].as_str().unwrap();
            let want: Vec<(String, String, usize)> = c["expect"]["rows"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| {
                    (
                        r["name"].as_str().unwrap().to_string(),
                        r["type"].as_str().unwrap().to_string(),
                        r["line"].as_u64().unwrap() as usize,
                    )
                })
                .collect();
            let got: Vec<(String, String, usize)> = parse_verilog_instance_rows(src)
                .iter()
                .map(|r| (r.name.clone(), r.ty.clone(), r.line))
                .collect();
            assert_eq!(got, want, "instance rows · {name}");
        }
    }

    /// P4 集成格（2026-11-07）：参数化例化（具名覆盖＋实例数组）要进 compile.closure 的实例口粮——
    /// 夹具那几颗钉的是「解析器认得出」，这一格钉「进得了闭包」（inst_names＝物化的口粮，
    /// 缺一颗＝该模块永远轮不到绑定提案＝对 agent 静默缺）。判定真值＝IEEE 语义手工核对。
    #[test]
    fn p4_parameterized_instances_reach_the_closure_feed() {
        let root = temp_root("p4closure");
        fs::write(root.join("top.v"), "module top();\n  alu #(.W(16)) u0 (.a(x));\n  alu #(8) u1 (.a(x));\n  slice u_arr [3:0] (.a(x));\nendmodule\n").unwrap();
        fs::write(
            root.join("alu.v"),
            "module alu #(parameter W=8)();\nendmodule\n",
        )
        .unwrap();
        fs::write(root.join("slice.v"), "module slice();\nendmodule\n").unwrap();
        let job = closure_job(&root, "top.v");
        assert!(
            job.inst_names.iter().any(|x| x == "alu"),
            "具名覆盖的例化进不了闭包口粮：{:?}",
            job.inst_names
        );
        assert!(
            job.inst_names.iter().any(|x| x == "slice"),
            "实例数组的例化进不了闭包口粮：{:?}",
            job.inst_names
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// r19 E1（对照臂＋行为锚）：入口正文语义＝「这一项就是入口」（R482 镜像）。可达路径上空入口
    /// ⇒ 零例化 ⇒ 无依赖入队（与 JS r482 的同一不可达注记）——本格钉两件事：①空文件≠读不到
    /// （entry_read 分脸）且顶层名走**入口兜底**（strip_verilog_ext(basename)），⛔ 落到别处；
    /// ②非空入口取入口首 module（修法⛔ 改坏正常路径）。旧形（`is_empty()` 真值性）在可达路径
    /// 行为等价＝本格不红——红见证在 TS 侧 r518compileChain.test.ts 的两壳源码钉（形过期＋
    /// 注释自称照抄 JS＝钉死过期快照，正是 A-2 族）。
    #[test]
    fn r518_closure_entry_text_semantics_anchor() {
        let root = temp_root("r518-e1");
        fs::write(root.join("empty.v"), "").unwrap();
        let job = closure_job(&root, "empty.v");
        assert!(
            job.binding_errors.is_empty(),
            "空文件≠读不到（entry_read 分脸）：{:?}",
            job.binding_errors
        );
        assert_eq!(
            job.top_module, "empty",
            "空入口顶层名走入口兜底（entryBase 同形）"
        );
        fs::write(root.join("top.v"), "module topX (input a);\nendmodule\n").unwrap();
        let job2 = closure_job(&root, "top.v");
        assert_eq!(
            job2.top_module, "topX",
            "非空入口取入口首 module（修法⛔ 改坏正常路径）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// r19 E2：`.djs` 部件含 R481/#224 的 IO 变体（Button/NumEntry/Clock/Lamp/NumDisplay/Display7）
    /// ⇒ 归一化后过支持面（与画布编译路同一裁决）——⛔ 误报「含不支持参与编译的器件」
    /// ⇒ 同一颗部件画布照常编译、MCP compile.closure/bindings 报错＝两壳分叉。旧形（无归一化）
    /// 本格当场红：conv_errors 非空 ⇒ bindingErrors 冒「不支持…Button」。
    /// 反向臂：真不支持的器件（Memory）照报——归一化⛔ 放宽名册。
    #[test]
    fn r518_djs_io_variants_normalize_before_supported_check() {
        let root = temp_root("r518-e2");
        fs::write(
            root.join("top.v"),
            "module top (input a, output y);\n  part u0 (.a(a), .y(y));\nendmodule\n",
        )
        .unwrap();
        let cells = r#"[
            {"id":"i1","type":"Button","net":"a"},
            {"id":"o1","type":"Lamp","net":"y"},
            {"id":"ne1","type":"NumEntry","net":"n1"},
            {"id":"nd1","type":"NumDisplay","net":"n2"},
            {"id":"ck1","type":"Clock","net":"n3"},
            {"id":"d7","type":"Display7","net":"n4"},
            {"id":"w1","isLink":true,"source":{"id":"i1","port":"out"},"target":{"id":"o1","port":"in"}}
        ]"#;
        fs::write(root.join("part.djs"), format!(r#"{{"cells":{cells}}}"#)).unwrap();
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"part":"part.djs"}}"#,
        )
        .unwrap();
        let job = closure_job(&root, "top.v");
        assert!(
            job.binding_errors.is_empty(),
            "六变体＝归一化后支持（画布说行 agent 也说行）：{:?}",
            job.binding_errors
        );
        assert!(
            job.files.iter().any(|(n, _)| n == "part.part.v"),
            "部件合成体照常进闭包：{:?}",
            job.files.iter().map(|(n, _)| n).collect::<Vec<_>>()
        );
        let doc: Value = serde_json::from_str(&format!(r#"{{"cells":{cells}}}"#)).unwrap();
        assert!(
            djs_to_verilog_errors(&doc, "part").is_empty(),
            "djs_to_verilog_errors 对六变体零错"
        );
        let bad: Value =
            serde_json::from_str(r#"{"cells":[{"id":"m1","type":"Memory"}]}"#).unwrap();
        assert!(
            !djs_to_verilog_errors(&bad, "part").is_empty(),
            "名册外的器件照报（归一化⛔ 放宽支持面）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// r19 E4：celltype 撞原语表词（and/wire/assign…，VERILOG_LITE_PRIMITIVES）的 Subcircuit——
    /// JS 面合成体被 parseVerilogInstances 复扫，行首 id1 撞原语表 ⇒ 提不出实例；旧 Rust 形
    /// djs_part_instances 照提 ⇒ 凭空 BINDING_MISSING（原语词既无定义也无绑定＝闭包必报错）
    /// ＝两壳分叉。修＝同一张表滤（:3023 正本，⛔ 抄第二份）。控制臂：正当 celltype 照进。
    #[test]
    fn r540_primitive_named_celltype_not_in_closure_feed() {
        let root = temp_root("r540-e4");
        fs::write(
            root.join("top.v"),
            "module top (input a, output y);\n  part u0 (.a(a), .y(y));\nendmodule\n",
        )
        .unwrap();
        // 部件内三颗要例化的：一颗门（合成行 `and g1 (…)`＝原语行本来就不进实例）、
        // 一颗 celltype=and（撞原语词＝E4 案）、一颗 celltype=inner（正当名＝控制臂）。
        let cells = r#"[
            {"id":"i1","type":"Input","net":"a"},
            {"id":"o1","type":"Lamp","net":"y"},
            {"id":"g","type":"And"},
            {"id":"sc1","type":"Subcircuit","celltype":"and","subcircuitGraph":{"cells":[{"type":"Input","net":"x"}]}},
            {"id":"sc2","type":"Subcircuit","celltype":"inner","subcircuitGraph":{"cells":[{"type":"Input","net":"x"}]}},
            {"id":"w1","isLink":true,"source":{"id":"i1","port":"out"},"target":{"id":"g","port":"in1"}},
            {"id":"w2","isLink":true,"source":{"id":"g","port":"out"},"target":{"id":"o1","port":"in"}}
        ]"#;
        fs::write(root.join("part.djs"), format!(r#"{{"cells":{cells}}}"#)).unwrap();
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"part":"part.djs"}}"#,
        )
        .unwrap();
        let job = closure_job(&root, "top.v");
        assert!(
            !job.inst_names.iter().any(|x| x == "and"),
            "原语词 celltype 提进了实例口粮（JS 面被原语表挡）＝两壳分叉：{:?}",
            job.inst_names
        );
        assert!(
            job.inst_names.iter().any(|x| x == "inner"),
            "正当 celltype 被误滤：{:?}",
            job.inst_names
        );
        assert!(
            job.binding_errors.iter().all(|e| !e.contains("「and」")),
            "原语词 celltype 照旧冒 BINDING_MISSING＝两壳分叉：{:?}",
            job.binding_errors
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// r19 E5：闭包读面三道闸（消毒 `..` 逃逸／域界 is_bridge_readable／2MB 帽）——JS 正本每颗
    /// 落盘读都过 readSource 三道，旧 Rust 形闭包路直读 `fs::read_to_string(root.join(rel))`：
    /// ①绑定值带 `..` 前缀（normalize_rel 保留）可逃出工程根 ②巨型档无帽整读进内存
    /// （files＋def_cache 双份持有）③非域入口（.txt 等）免审批照读＝两壳读面分叉。
    /// 修＝closure_read_capped 三道闸，任一道不过＝读失败；折法与 JS 同脸（readText 抛→
    /// catch→null ⇒ 同一句「文件不存在」族／ENTRY_UNREADABLE）。
    #[test]
    fn r540_closure_read_face_escape_domain_and_cap() {
        let root = temp_root("r540-e5");
        let outside = root.parent().unwrap().join("r540-e5-outside");
        fs::create_dir_all(&outside).unwrap();
        // 根外档定义的恰是 esc 本尊＝旧形（无消毒）能真读成功并进闭包——翼红得最狠的靶
        fs::write(outside.join("secret.v"), "module esc();\nendmodule\n").unwrap();
        fs::write(
            root.join("top.v"),
            "module top (input a);\n  esc u0 (.a(a));\nendmodule\n",
        )
        .unwrap();
        // ①消毒：`..` 逃逸读面（旧形 root.join("../…") 真读得到根外档）
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"esc":"../r540-e5-outside/secret.v"}}"#,
        )
        .unwrap();
        let job = closure_job(&root, "top.v");
        assert!(
            job.binding_errors
                .iter()
                .any(|e| e.contains("[BINDING_UNRESOLVED_RECORD]") && e.contains("文件不存在")),
            "`..` 逃逸没折进「文件不存在」族：{:?}",
            job.binding_errors
        );
        assert!(
            !job.files.iter().any(|(n, _)| n.contains("secret")),
            "根外颗进了闭包＝读面无消毒闸"
        );
        // ②帽：3MB 定义档（SOURCE_READ_CAP_BYTES＝2MB）＝读失败折同一句（JS 超帽 TOO_LARGE 被 catch 折 null 同脸）
        let big = format!("module big;\nendmodule\n//{}", "x".repeat(3 * 1024 * 1024));
        fs::write(root.join("big.v"), &big).unwrap();
        fs::write(root.join(meta_path("")), r#"{"bindings":{"esc":"big.v"}}"#).unwrap();
        let job2 = closure_job(&root, "top.v");
        assert!(
            job2.binding_errors
                .iter()
                .any(|e| e.contains("[BINDING_UNRESOLVED_RECORD]")
                    && e.contains("big")
                    && e.contains("文件不存在")),
            "超帽档没折「文件不存在」：{:?}",
            job2.binding_errors
        );
        assert!(
            !job2.files.iter().any(|(n, _)| n == "big.v"),
            "超帽颗进了闭包＝读面无帽"
        );
        // ③域界：非编译域入口（.txt）＝ENTRY_UNREADABLE（JS readSource 域界拒 ⇒ 同一句）
        fs::write(root.join("notes.txt"), "not a circuit\n").unwrap();
        let job3 = closure_job(&root, "notes.txt");
        assert!(
            job3.binding_errors
                .iter()
                .any(|e| e.contains("[ENTRY_UNREADABLE]")),
            "非域入口该折 ENTRY_UNREADABLE（JS readSource 域界同脸）：{:?}",
            job3.binding_errors
        );
        assert!(
            !job3.files.iter().any(|(n, _)| n == "notes.txt"),
            "非域档进了闭包＝读面无域界闸"
        );
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&outside);
    }

    /// r19 E6：部件正文走 part_cache——同一颗 .djs 被多模块名绑定＝每部件一读（JS partCache
    /// 同规；旧形按 (part,inst) 对每引用点重读）。reads＝真读次数（读不到不计数）；读不到＝
    /// 每引用点各报各的 UNRESOLVED_REF（gen_name 按实例名分键 ⇒ synth_seen 不吞引用点）。
    #[test]
    fn r540_part_cache_reads_once_per_part() {
        let root = temp_root("r540-e6");
        fs::write(root.join("top.v"), "module top (input a, output y);\n  pa u0 (.a(a), .y(y));\n  pb u1 (.a(a), .y(y));\nendmodule\n").unwrap();
        let cells = r#"[
            {"id":"i1","type":"Input","net":"a"},
            {"id":"o1","type":"Output","net":"y"},
            {"id":"g","type":"And"},
            {"id":"w1","isLink":true,"source":{"id":"i1","port":"out"},"target":{"id":"g","port":"in1"}},
            {"id":"w2","isLink":true,"source":{"id":"g","port":"out"},"target":{"id":"o1","port":"in"}}
        ]"#;
        fs::write(root.join("part.djs"), format!(r#"{{"cells":{cells}}}"#)).unwrap();
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"pa":"part.djs","pb":"part.djs"}}"#,
        )
        .unwrap();
        let job = closure_job(&root, "top.v");
        assert_eq!(
            job.reads, 2,
            "top.v 一读＋part.djs 一读（同部件两模块名零重读；旧形 3 读）"
        );
        assert!(
            job.binding_errors.is_empty(),
            "两模块名同部件＝同一颗闭包照走：{:?}",
            job.binding_errors
        );
        // 读不到的部件（partCache null）＝每引用点各报 UNRESOLVED_REF，⛔ 只报一次；读数不增
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"pa":"missing.djs","pb":"missing.djs"}}"#,
        )
        .unwrap();
        let job2 = closure_job(&root, "top.v");
        assert_eq!(
            job2.reads, 1,
            "部件读不到不计读数（真读才计）＝top.v 一读：{}",
            job2.reads
        );
        assert_eq!(
            job2.binding_errors
                .iter()
                .filter(|e| e.contains("[UNRESOLVED_REF]"))
                .count(),
            2,
            "两引用点各报各的 UNRESOLVED_REF：{:?}",
            job2.binding_errors
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 规模量测（2026-11-08 队列①；⛔ 进跑批——`cargo test scale_compile_segments -- --ignored --nocapture`）：
    /// 5000 颗工程的宿主侧分段——扫盘（scan_rels）／模块索引（scan_defs 全读全解）／闭包（closure_job）。
    /// 判读：「瓶颈＝逐颗 fs IO 而非算法」拿真数验——读/解分两笔计。
    #[test]
    #[ignore]
    fn scale_compile_segments() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../.tmpbuild/scale-proj");
        if !root.join("top.v").exists() {
            eprintln!("[scale] 先 node tests/scale-proj-gen.cjs 造档");
            return;
        }
        let t = std::time::Instant::now();
        let rels = scan_rels(&root, &VERILOG_EXT);
        let t_scan = t.elapsed();
        let t = std::time::Instant::now();
        let defs = scan_defs(&root);
        let t_defs = t.elapsed();
        let t = std::time::Instant::now();
        let job = closure_job(&root, "top.v");
        let t_closure = t.elapsed();
        let mut read_ms = 0u128;
        let mut parse_ms = 0u128;
        let mut bytes = 0usize;
        for rel in &rels {
            let t1 = std::time::Instant::now();
            let text = fs::read_to_string(root.join(rel)).unwrap_or_default();
            read_ms += t1.elapsed().as_micros();
            let t2 = std::time::Instant::now();
            let _ = parse_verilog_modules(&text);
            parse_ms += t2.elapsed().as_micros();
            bytes += text.len();
        }
        eprintln!("[scale] scan_rels {} 颗 → {:?}", rels.len(), t_scan);
        eprintln!(
            "[scale] scan_defs {} 模块 → {:?}（全读＋全解）",
            defs.len(),
            t_defs
        );
        eprintln!(
            "[scale] closure_job(top.v) 闭包 {} 颗／读 {} 次 → {:?}",
            job.files.len(),
            job.reads,
            t_closure
        );
        eprintln!(
            "[scale] 逐颗拆账：IO 合计 {}ms｜解析合计 {}ms｜字节 {}",
            read_ms / 1000,
            parse_ms / 1000,
            bytes
        );
    }

    /// scan_defs 分段并行（2026-11-08）的语义钉：70 颗（过 64 阈值走并行路）——产出序＝scan_rels 序、
    /// 先见者赢（f040 重复定义 m005 ⇒ 仍指 f005.v，⛔ 并行后写赢）。反向自证：并行拼回不按段序
    /// ＝序断言当场红；先见者赢翻成后写赢＝m005 指向 f040＝红。
    #[test]
    fn scan_defs_parallel_keeps_scan_order_and_first_seen_wins() {
        let root = temp_root("scanpar");
        for i in 0..70 {
            let body = if i == 40 {
                "module m005; endmodule\n".to_string() // 与 f005.v 同名的重复定义
            } else {
                format!("module m{i:03}; endmodule\n")
            };
            fs::write(root.join(format!("f{i:03}.v")), body).unwrap();
        }
        let defs = scan_defs(&root);
        // 70 颗档但 m040 从未被定义（f040 写的是 m005 重复定义）⇒ 唯一模块 69 颗；m005 一行（先见者赢）。
        assert_eq!(
            defs.len(),
            69,
            "69 颗唯一模块（m040 缺席＋重复定义不产第二行）: {}",
            defs.len()
        );
        for (i, (m, rel)) in defs.iter().enumerate() {
            let expect_i = if i < 40 { i } else { i + 1 }; // m040 不在册＝序号跳过它
            assert_eq!(
                m,
                &format!("m{expect_i:03}"),
                "第 {i} 颗模块名要按 scan_rels 序"
            );
            assert_eq!(rel, &format!("f{expect_i:03}.v"), "第 {i} 颗的定义档");
        }
        let m005: Vec<_> = defs.iter().filter(|(m, _)| m == "m005").collect();
        assert_eq!(m005.len(), 1, "先见者赢＝同名只有一行");
        assert_eq!(
            m005[0].1, "f005.v",
            "先见者赢＝指先见那颗（f040 的重复定义被丢）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// dfa0d54 桌面镜像的读数钉：每颗实档每轮闭包**只读一次**——两颗类型绑同一颗 def 档（旧形检查×2
    /// ＋出队＝同档 3 读）＋环例化指回入口（检查再读入口）两路全走缓存。旧形本格＝5 读；defCache 后＝2 读。
    /// 反向自证：摘缓存（检查那拍直读盘）＝reads 翻倍当场红；环臂摘除（入口不进缓存）＝3 读红。
    #[test]
    fn closure_reads_each_real_file_once_per_round() {
        let root = temp_root("closure-reads");
        fs::write(
            root.join("top.v"),
            "module top();\n  alu u1 (.a(x));\n  alu2 u2 (.a(x));\nendmodule\n",
        )
        .unwrap();
        fs::write(
            root.join("alu.v"),
            "module alu();\n  top u9 ();\nendmodule\nmodule alu2();\nendmodule\n",
        )
        .unwrap();
        fs::write(
            root.join(meta_path("")),
            r#"{"bindings":{"alu":"alu.v","alu2":"alu.v","top":"top.v"}}"#,
        )
        .unwrap();
        let job = closure_job(&root, "top.v");
        assert!(
            job.binding_errors.is_empty(),
            "全绑齐⛔ 报错：{:?}",
            job.binding_errors
        );
        assert_eq!(
            job.reads, 2,
            "top.v＋alu.v 各读一次（双类型同 def＋环指回入口都零重读；旧形 5 读）"
        );
        assert!(
            job.files.iter().any(|(n, _)| n == "top.v")
                && job.files.iter().any(|(n, _)| n == "alu.v"),
            "闭包两颗都在: {:?}",
            job.files.iter().map(|(n, _)| n).collect::<Vec<_>>()
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// §2.3 第一梯队 14/15 的成对判据：`shared/verilogParseMainFixtures.json` 的 Rust 这半颗
    ///（vitest 那半颗＝tests/unit/parseMain.test.ts；夹具期望值由 TS 正本现跑生成＝钉现行语义）。
    /// 主解析器四颗（modules/modulePorts/instantiations/instances）逐案逐字段对——改一边不改另一边，两头各红一头。
    #[test]
    fn parse_main_fixture_parity() {
        let path =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/verilogParseMainFixtures.json");
        let raw = fs::read_to_string(&path)
            .expect("读不到 shared/verilogParseMainFixtures.json（改路径要同步改这里）");
        let fx: Value =
            serde_json::from_str(&raw).expect("verilogParseMainFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 12, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let src = c["source"].as_str().unwrap();
            // ① modules（main 版：行首锚／\w+ 无 $／终结符一颗字符）
            let want_m: Vec<&str> = c["modules"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            assert_eq!(parse_verilog_modules_main(src), want_m, "modules · {name}");
            // ② modulePorts（ANSI 切段/宽度/signed；Map 后写赢）
            let got_ports = parse_module_ports(src);
            let want_ports = c["modulePorts"].as_object().unwrap();
            assert_eq!(
                got_ports.len(),
                want_ports.len(),
                "modulePorts 模块数 · {name}"
            );
            for (mname, plist) in want_ports {
                let got = got_ports
                    .get(mname)
                    .unwrap_or_else(|| panic!("modulePorts[{mname}] 缺 · {name}"));
                let want_list = plist.as_array().unwrap();
                assert_eq!(
                    got.len(),
                    want_list.len(),
                    "modulePorts[{mname}] 颗数 · {name}"
                );
                for (g, w) in got.iter().zip(want_list.iter()) {
                    assert_eq!(
                        g.name,
                        w["name"].as_str().unwrap(),
                        "port.name · {name} · {mname}"
                    );
                    assert_eq!(
                        g.direction,
                        w["direction"].as_str().unwrap(),
                        "port.direction · {name} · {mname}"
                    );
                    assert_eq!(
                        g.width,
                        w["width"].as_i64().unwrap(),
                        "port.width · {name} · {mname} · {}",
                        g.name
                    );
                    assert_eq!(
                        g.is_signed,
                        w["isSigned"].as_bool().unwrap(),
                        "port.isSigned · {name} · {mname} · {}",
                        g.name
                    );
                }
            }
            // ③ instantiations（例化名/模块/行号/端口连接逐字段）
            let got_insts = parse_instantiations(src);
            let want_insts = c["instantiations"].as_array().unwrap();
            assert_eq!(
                got_insts.len(),
                want_insts.len(),
                "instantiations 颗数 · {name}"
            );
            for (g, w) in got_insts.iter().zip(want_insts.iter()) {
                assert_eq!(
                    g.instance_name,
                    w["instanceName"].as_str().unwrap(),
                    "inst.instanceName · {name}"
                );
                assert_eq!(
                    g.module_name,
                    w["moduleName"].as_str().unwrap(),
                    "inst.moduleName · {name}"
                );
                assert_eq!(
                    g.line_number,
                    w["lineNumber"].as_u64().unwrap() as usize,
                    "inst.lineNumber · {name} · {}",
                    g.instance_name
                );
                let want_ports: Vec<(String, String)> = w["ports"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|p| {
                        (
                            p["portName"].as_str().unwrap().to_string(),
                            p["connectedExpr"].as_str().unwrap().to_string(),
                        )
                    })
                    .collect();
                assert_eq!(
                    g.ports, want_ports,
                    "inst.ports · {name} · {}",
                    g.instance_name
                );
            }
            // ④ instances（main 版两 Pass：折叠文本＋行扫）
            let want_i: Vec<&str> = c["instances"]
                .as_array()
                .unwrap()
                .iter()
                .map(|v| v.as_str().unwrap())
                .collect();
            assert_eq!(
                parse_verilog_instances_main(src),
                want_i,
                "instances · {name}"
            );
        }
    }

    /// §2.3 第一梯队 15/15 的成对判据：`shared/graphReadFixtures.json` ＋ `tests/golden/graph-read/*.djs`
    /// 的 Rust 这半颗（vitest 那半颗＝tests/unit/graphModel.test.ts）。黄金档现读＋`graph_read_reply`
    /// 现算，与 TS 正本生成的期望**逐键逐格**对（serde Value 等值＝键序无关、数组有序）。
    #[test]
    fn graph_read_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphReadFixtures.json"))
                .expect("读不到 shared/graphReadFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphReadFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 7, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let file = c["file"].as_str().unwrap();
            let raw = fs::read(base.join("tests/golden/graph-read").join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let sha256 = crate::user_tools::sha256_hex_bytes(&raw);
            let got = graph_read_reply(
                file,
                raw.len(),
                &text,
                c["args"].get("expand"),
                c["args"].get("include"),
                &sha256,
            )
            .unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
            assert_eq!(
                got, c["expect"],
                "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
            );
        }
    }

    /// P0-2 块A：graph.cone 的成对判据——同一份 shared/graphAnalysisFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphAnalysis.test.ts 各吃一遍。verdict/拒单案按 expect.__error 判 BadArgs 抛出。
    #[test]
    fn graph_analysis_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphAnalysisFixtures.json"))
                .expect("读不到 shared/graphAnalysisFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphAnalysisFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 8, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = match tool {
                "graph.cone" => graph_cone_reply(file, raw.len(), &text, &c["args"]),
                "graph.loops" => graph_loops_reply(file, raw.len(), &text, &c["args"]),
                "graph.paths" => graph_paths_reply(file, raw.len(), &text, &c["args"]),
                other => panic!("夹具工具陌生：{other} · {name}"),
            };
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// P1-1a：graph.drc 的成对判据——同一份 shared/graphDrcFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphDrc.test.ts 各吃一遍。与上面那颗同构，另册（drc 的直读 links 面与图支两源）。
    #[test]
    fn graph_drc_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphDrcFixtures.json"))
                .expect("读不到 shared/graphDrcFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphDrcFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 4, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(tool, "graph.drc", "{name}：本册只收 graph.drc");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_drc_reply(file, raw.len(), &text, &c["args"]);
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// P1-2a：graph.hierarchy 的成对判据——同一份 shared/graphHierarchyFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphHierarchy.test.ts 各吃一遍。与上面那颗同构，另册（层次树直读原文嵌图＋shadow 吃 full 图支）。
    #[test]
    fn graph_hierarchy_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphHierarchyFixtures.json"))
                .expect("读不到 shared/graphHierarchyFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphHierarchyFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 5, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(tool, "graph.hierarchy", "{name}：本册只收 graph.hierarchy");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_hierarchy_reply(file, raw.len(), &text, &c["args"]);
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// P1-2b：graph.impact 的成对判据——同一份 shared/graphImpactFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphImpact.test.ts 各吃一遍。与上面那颗同构，另册（锥逐起点复用 graph_cone_reply）。
    #[test]
    fn graph_impact_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphImpactFixtures.json"))
                .expect("读不到 shared/graphImpactFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphImpactFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 6, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(tool, "graph.impact", "{name}：本册只收 graph.impact");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_impact_reply(file, raw.len(), &text, &c["args"]);
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// P1-3：graph.timingShape 的成对判据——同一份 shared/graphTimingFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphTiming.test.ts 各吃一遍。与上面那颗同构，另册（DAG 最长路＋树直算）。
    #[test]
    fn graph_timing_shape_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphTimingFixtures.json"))
                .expect("读不到 shared/graphTimingFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphTimingFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 5, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(
                tool, "graph.timingShape",
                "{name}：本册只收 graph.timingShape"
            );
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_timing_shape_reply(file, raw.len(), &text, &c["args"]);
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// P2-2：graph.cdc 的成对判据——同一份 shared/graphCdcFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphCdc.test.ts 各吃一遍。与上面那颗同构，另册（域标定＋跨域边＋同步器图案）。
    #[test]
    fn graph_cdc_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphCdcFixtures.json"))
                .expect("读不到 shared/graphCdcFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphCdcFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 4, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(tool, "graph.cdc", "{name}：本册只收 graph.cdc");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_cdc_reply(file, raw.len(), &text, &c["args"])
                .unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
            assert_eq!(
                got, c["expect"],
                "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
            );
        }
    }

    /// C2（R517）：同域 DFF 环防回头——合成档直钉（成对夹具对「挂死类」结构性失明：环档
    /// 在旧代码下产不出回执）。d_b1↔d_b2 互接 Q→D 的跨域候选链走原先在 A↔B 交替下无限
    /// 循环（唯一守卫 `!= cur` 永远放行）；visited 集后链长有界 2。自环（d_e.out→d_e.in）
    /// 照旧 unsynchronized（visited 含起点，不误杀自环排除）。与 vitest graphCdc.test.ts ⑦
    /// 吃同一份合成环档。
    #[test]
    fn graph_cdc_chain_visited_set() {
        let text = r#"{"cells":[{"id":"clka","type":"Clock","bits":1,"net":"clka","order":0,"position":{"x":10,"y":10}},{"id":"clkb","type":"Clock","bits":1,"net":"clkb","order":1,"position":{"x":10,"y":120}},{"id":"d_a","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":100,"y":10}},{"id":"d_c","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":100,"y":60}},{"id":"d_b1","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":280,"y":10}},{"id":"d_b2","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":370,"y":10}},{"id":"d_e","type":"Dff","bits":1,"polarity":{"clock":1},"position":{"x":280,"y":80}},{"id":"wc_a","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_a","port":"clk"},"netname":"clka"},{"id":"wc_c","type":"Wire","bits":1,"isLink":true,"source":{"id":"clka","port":"out"},"target":{"id":"d_c","port":"clk"},"netname":"clka"},{"id":"wc_b1","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b1","port":"clk"},"netname":"clkb"},{"id":"wc_b2","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_b2","port":"clk"},"netname":"clkb"},{"id":"wc_e","type":"Wire","bits":1,"isLink":true,"source":{"id":"clkb","port":"out"},"target":{"id":"d_e","port":"clk"},"netname":"clkb"},{"id":"w_ab1","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_a","port":"out"},"target":{"id":"d_b1","port":"in"}},{"id":"w_ce","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_c","port":"out"},"target":{"id":"d_e","port":"in"}},{"id":"w_b1b2","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b1","port":"out"},"target":{"id":"d_b2","port":"in"}},{"id":"w_b2b1","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_b2","port":"out"},"target":{"id":"d_b1","port":"in"}},{"id":"w_ee","type":"Wire","bits":1,"isLink":true,"source":{"id":"d_e","port":"out"},"target":{"id":"d_e","port":"in"}}]}"#;
        let got = graph_cdc_reply("cdc_ring.djs", text.len(), text, &serde_json::json!({}))
            .expect("合成环档不该抛拒单");
        let crossings = got["crossings"].as_array().expect("crossings ⛔ 数组");
        assert_eq!(
            crossings.len(),
            2,
            "跨域候选恰 2 条（d_a→d_b1、d_c→d_e；同域对不报）"
        );
        let ring = crossings
            .iter()
            .find(|x| x["to"]["cell"] == "d_b1")
            .expect("d_a→d_b1 候选在场");
        assert_eq!(
            ring["verdict"], "likely-synced",
            "两颗直挂后回头被 visited 拦下⇒链长有界 2"
        );
        assert_eq!(
            ring["syncChainLen"], 2,
            "环档链长＝2（原先此处 A↔B 交替无限循环）"
        );
        let bare = crossings
            .iter()
            .find(|x| x["to"]["cell"] == "d_e")
            .expect("d_c→d_e 候选在场");
        assert_eq!(
            bare["verdict"], "unsynchronized",
            "自环在 visited 集（起点）里⇒照旧单级"
        );
        assert!(
            bare.get("syncChainLen").is_none(),
            "unsynchronized 不带 syncChainLen 键"
        );
    }

    /// C5（R517）：端口表行数帽（建造期 4096——回包 64KB 帽在端口表建成之后才量，护不住
    /// 建造期）。垃圾档吃帽、合法电路零影响；与 vitest graphModel.test.ts 的 C5 册同值同断言
    /// （GRAPH_PORT_ROWS_CAP 两翼同值）。
    #[test]
    fn graph_static_ports_rows_cap() {
        let and = graph_static_ports(&serde_json::json!({"type":"And","inputs":1e9}))
            .expect("And 在词表");
        assert_eq!(
            and.len(),
            (GRAPH_PORT_ROWS_CAP + 1) as usize,
            "in1..in4096＋out（原 1e9 直进循环）"
        );
        let mux = graph_static_ports(&serde_json::json!({"type":"Mux","bits":{"sel":63,"in":1}}))
            .expect("Mux 在词表");
        assert_eq!(
            mux.iter().filter(|p| p.0.starts_with("in")).count(),
            GRAPH_PORT_ROWS_CAP as usize,
            "sel=63 的 2^63 行吃帽（原建造期烧穿）"
        );
        let hot =
            graph_static_ports(&serde_json::json!({"type":"Mux1Hot","bits":{"sel":1e9,"in":1}}))
                .expect("Mux1Hot 在词表");
        assert_eq!(
            hot.iter().filter(|p| p.0.starts_with("in")).count(),
            GRAPH_PORT_ROWS_CAP as usize,
            "Mux1Hot 的 sel+1 同吃帽"
        );
        // 合法电路零影响（帽只咬垃圾档——真实 Mux sel ≤12）
        assert_eq!(
            graph_static_ports(&serde_json::json!({"type":"And","inputs":4}))
                .unwrap()
                .len(),
            5
        );
        assert_eq!(
            graph_static_ports(&serde_json::json!({"type":"Mux","bits":{"sel":2,"in":1}}))
                .unwrap()
                .len(),
            6
        );
        assert_eq!(
            graph_static_ports(&serde_json::json!({"type":"Mux"}))
                .unwrap()
                .len(),
            4
        );
    }

    /// P3：graph.expr 的成对判据——同一份 shared/graphExprFixtures.json（TS 正本现跑生成），
    /// 与 vitest graphExpr.test.ts 各吃一遍。expand/outputs 两实参逐键取（缺键＝None ⇔ TS
    /// undefined 缺省）。__error 案＝BadArgs 自证锚；GraphTooLarge 帽/verdict 支透传不在本册
    /// （vitest 翼合成文本直测）。
    #[test]
    fn graph_expr_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/graphExprFixtures.json"))
                .expect("读不到 shared/graphExprFixtures.json（改路径要同步改这里）"),
        )
        .expect("graphExprFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 14, "夹具一颗都没有＝这臂空跑");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let tool = c["tool"].as_str().unwrap_or("");
            assert_eq!(tool, "graph.expr", "{name}：本册只收 graph.expr");
            let file = c["file"].as_str().unwrap();
            let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                "graph-analysis"
            } else {
                "graph-read"
            };
            let raw = fs::read(base.join("tests/golden").join(dir).join(file))
                .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"));
            let text = String::from_utf8_lossy(&raw);
            let got = graph_expr_reply(
                file,
                raw.len(),
                &text,
                c["args"].get("expand"),
                c["args"].get("outputs"),
            );
            if let Some(err_name) = c["expect"].get("__error").and_then(|v| v.as_str()) {
                match got {
                    Err(GraphFail::BadArgs(m)) => assert_eq!(
                        err_name, "GraphBadArgs",
                        "{name}：拒单侧该抛 BadArgs（{m}）"
                    ),
                    other => panic!(
                        "{name}：夹具说该抛 {err_name}，实际 Ok/别支：{}",
                        serde_json::to_string(&other.ok())
                            .unwrap_or_default()
                            .chars()
                            .take(120)
                            .collect::<String>()
                    ),
                }
            } else {
                let got =
                    got.unwrap_or_else(|e| panic!("{name}：内核抛拒单（夹具案不该有）: {e:?}"));
                assert_eq!(
                    got, c["expect"],
                    "回包逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                );
            }
        }
    }

    /// R489（设计稿 §5·属性级回写）：circuits.patchCell 成对判据的 cargo 翼——与 vitest
    /// circuitsPatch.test.ts 吃同一份 circuitsPatchFixtures.json（回执/拒单逐格对拍；
    /// ⛔ 拍 next_text——JS 插入序 vs 本侧键字母序，语义等字节异，写后文本语义断言在 vitest 翼）。
    #[test]
    fn circuits_patch_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/circuitsPatchFixtures.json"))
                .expect("读不到 shared/circuitsPatchFixtures.json（改路径要同步改这里）"),
        )
        .expect("circuitsPatchFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 20, "夹具颗数（⛔ 空册＝尺聋）");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            let text = match c["file"].as_str() {
                Some(file) => {
                    let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                        "graph-analysis"
                    } else {
                        "graph-read"
                    };
                    fs::read_to_string(base.join("tests/golden").join(dir).join(file))
                        .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"))
                }
                None => c["text"]
                    .as_str()
                    .unwrap_or_else(|| panic!("{name}：inline 案缺 text"))
                    .to_string(),
            };
            let sha = crate::user_tools::sha256_hex_bytes(text.as_bytes());
            let got = circuits_patch_core(
                c["path"].as_str().unwrap_or(""),
                text.as_bytes().len(),
                &text,
                &c["args"],
                &sha,
            );
            match (got, c["expect"]["kind"].as_str().unwrap_or("?")) {
                (CircuitsPatchOut::Ok { receipt, .. }, "ok") => assert_eq!(
                    receipt, c["expect"]["receipt"],
                    "回执逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                ),
                (CircuitsPatchOut::Fail(f), "reject") => {
                    let (code, msg) = match f {
                        CircuitsPatchFail::BadArgs(m) => ("BAD_ARGS", m),
                        CircuitsPatchFail::NotFound(m) => ("NOT_FOUND", m),
                        CircuitsPatchFail::BadRequest(m) => ("BAD_REQUEST", m),
                        CircuitsPatchFail::TooLarge(m) => ("TOO_LARGE", m),
                    };
                    assert_eq!(
                        code,
                        c["expect"]["code"].as_str().unwrap_or(""),
                        "拒单码 · {name}"
                    );
                    assert_eq!(
                        msg,
                        c["expect"]["message"].as_str().unwrap_or(""),
                        "拒单文案逐字 · {name}"
                    );
                }
                (CircuitsPatchOut::Verdict(v), "verdict") => {
                    assert_eq!(v, c["expect"]["receipt"], "verdict 支形状 · {name}")
                }
                (other, kind) => panic!(
                    "{name}：支要同——夹具说 {kind}，实际 {}",
                    match &other {
                        CircuitsPatchOut::Ok { .. } => "ok".to_string(),
                        CircuitsPatchOut::Fail(_) => "reject".to_string(),
                        CircuitsPatchOut::Verdict(_) => "verdict".to_string(),
                    }
                ),
            }
        }
    }

    /// R489 夹具外直测：①坏 JSON 案（⛔ 进夹具——V8 与 serde_json 的引擎文案不同族，两翼各自
    /// 断前缀）；②TOO_LARGE 写帽合成案（夹具不收大体量）；③臂层 unchanged 跳写盘／ok 支真写盘
    /// ＋快照 seq 进回执（`circuits_patch_cell_at` 的写链闭环）。
    #[test]
    fn circuits_patch_engine_diff_cap_and_arm_writes() {
        let sha_stub = "0".repeat(64);
        let args = json!({ "id": "a", "set": { "label": "x" } });
        // ① 坏 JSON：verdict 支＋文案前缀（后半句两壳各念各的引擎话）
        match circuits_patch_core("bad.djs", 8, "not-json", &args, &sha_stub) {
            CircuitsPatchOut::Verdict(v) => {
                assert_eq!(v["verdict"], "PARSE_ERROR");
                assert!(
                    v["hint"]
                        .as_str()
                        .unwrap_or("")
                        .starts_with("JSON 解析失败："),
                    "文案前缀两壳同款: {}",
                    v["hint"]
                );
                assert_eq!(v["path"], "bad.djs");
            }
            _ => panic!("坏 JSON 该折 verdict 支"),
        }
        // ② 写帽：patch 后文本超帽拒 TOO_LARGE（⛔ 截断冒充写盘）
        let big_text = format!("{{\"cells\":[{{\"id\":\"big\",\"type\":\"Constant\",\"constant\":\"{}\"}},{{\"id\":\"a\",\"type\":\"Not\",\"label\":\"a\"}}]}}",
            "x".repeat(CIRCUITS_PATCH_WRITE_CAP));
        match circuits_patch_core("big.djs", big_text.len(), &big_text, &args, &sha_stub) {
            CircuitsPatchOut::Fail(CircuitsPatchFail::TooLarge(m)) => {
                assert!(m.contains("超帽") && m.contains("不会截断冒充写盘"), "{m}")
            }
            _ => panic!("超帽该拒 TOO_LARGE"),
        }
        // ③ 臂层写链：ok 支真写盘（快照 seq 进回执）＋unchanged 支跳写盘（snapshot:null、盘文原样）
        let root = temp_root("circuits-patch");
        fs::write(
            root.join("mini.djs"),
            r#"{"cells":[{"id":"a","type":"Not","label":"a"},{"id":"b","type":"And"}]}"#,
        )
        .unwrap();
        let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushes.borrow_mut().push(op.to_string());
        let out = circuits_patch_cell_at(
            &root,
            &sink,
            json!({ "path": "mini.djs", "id": "a", "set": { "label": "renamed" } }),
        )
        .unwrap();
        assert_eq!(out["changed"]["label"]["to"], "renamed");
        assert!(
            out["snapshot"].as_u64().is_some(),
            "ok 支写盘要留快照 seq: {}",
            out
        );
        let after: Value =
            serde_json::from_str(&fs::read_to_string(root.join("mini.djs")).unwrap()).unwrap();
        assert_eq!(after["cells"][0]["label"], "renamed", "盘上已改");
        assert_eq!(after["cells"][1]["type"], "And", "⛔ 顺手动别的行");
        assert_eq!(
            *pushes.borrow(),
            vec!["bindingsChanged".to_string()],
            "写盘要推 bindingsChanged（绑定可能 stale）"
        );
        // unchanged 支：同值再打＝跳写盘（snapshot:null、mtime 不动、⛔ 推送）
        let before_meta = fs::metadata(root.join("mini.djs")).unwrap();
        let out2 = circuits_patch_cell_at(
            &root,
            &sink,
            json!({ "path": "mini.djs", "id": "a", "set": { "label": "renamed" } }),
        )
        .unwrap();
        assert_eq!(out2["unchanged"], true);
        assert_eq!(
            out2["snapshot"],
            Value::Null,
            "语义没变＝跳写盘（snapshot:null）"
        );
        let after_meta = fs::metadata(root.join("mini.djs")).unwrap();
        assert_eq!(
            after_meta.modified().unwrap(),
            before_meta.modified().unwrap(),
            "unchanged 支不能动盘"
        );
        assert_eq!(pushes.borrow().len(), 1, "跳写盘＝无新推送");
        // delete 支连带清线：删 b（无引用）＋删 a（也无引用——两行间没连线）→ removedWires:[]
        let out3 = circuits_patch_cell_at(
            &root,
            &sink,
            json!({ "path": "mini.djs", "id": "b", "delete": true }),
        )
        .unwrap();
        assert_eq!(out3["removedWires"], json!([]));
        assert_eq!(out3["counts"]["cellsAfter"], 1);
        let _ = fs::remove_dir_all(&root);
    }

    /// R507（33 号档 §2 A3·整图编辑）：circuits.editGraph／circuits.undoEdit 成对判据的 cargo 翼——
    /// 与 vitest circuitsEdit.test.ts 吃同一份 circuitsEditFixtures.json（回执/拒单逐格对拍；
    /// ⛔ 拍 next_text——JS 插入序 vs 本侧键字母序，语义等字节异，写后文本语义断言在 vitest 翼）。
    #[test]
    fn circuits_edit_fixture_parity() {
        let base = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let fx: Value = serde_json::from_str(
            &fs::read_to_string(base.join("shared/circuitsEditFixtures.json"))
                .expect("读不到 shared/circuitsEditFixtures.json（改路径要同步改这里）"),
        )
        .expect("circuitsEditFixtures.json 未必是合法 json");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 30, "夹具颗数（⛔ 空册＝尺聋）");
        for c in cases {
            let name = c["name"].as_str().unwrap_or("?");
            if c["tool"].as_str() == Some("undoEdit") {
                let bundle_rel = c["bundleRel"].as_str();
                match circuits_undo_edit_core(&c["args"], bundle_rel) {
                    CircuitsUndoEditOut::Ok(v) => {
                        assert_eq!(c["expect"]["kind"], "ok", "{name}：kind 要同");
                        assert_eq!(v, c["expect"]["receipt"], "回执逐格对拍 · {name}");
                    }
                    CircuitsUndoEditOut::Fail(f) => {
                        assert_eq!(c["expect"]["kind"], "reject", "{name}：kind 要同");
                        let (code, msg) = match f {
                            CircuitsUndoEditFail::BadArgs(m) => ("BAD_ARGS", m),
                            CircuitsUndoEditFail::NotFound(m) => ("NOT_FOUND", m),
                        };
                        assert_eq!(
                            code,
                            c["expect"]["code"].as_str().unwrap_or(""),
                            "拒单码 · {name}"
                        );
                        assert_eq!(
                            msg,
                            c["expect"]["message"].as_str().unwrap_or(""),
                            "拒单文案逐字 · {name}"
                        );
                    }
                }
                continue;
            }
            let text = match c["file"].as_str() {
                Some(file) => {
                    let dir = if base.join("tests/golden/graph-analysis").join(file).exists() {
                        "graph-analysis"
                    } else {
                        "graph-read"
                    };
                    fs::read_to_string(base.join("tests/golden").join(dir).join(file))
                        .unwrap_or_else(|_| panic!("黄金档 {file} 读不到 · {name}"))
                }
                None => c["text"]
                    .as_str()
                    .unwrap_or_else(|| panic!("{name}：inline 案缺 text"))
                    .to_string(),
            };
            let sha = crate::user_tools::sha256_hex_bytes(text.as_bytes());
            let got = circuits_edit_core(
                c["path"].as_str().unwrap_or(""),
                text.as_bytes().len(),
                &text,
                &c["args"],
                &sha,
            );
            match (got, c["expect"]["kind"].as_str().unwrap_or("?")) {
                (CircuitsEditOut::Ok { receipt, .. }, "ok") => assert_eq!(
                    receipt, c["expect"]["receipt"],
                    "回执逐格对拍 · {name}（语义漂了＝改一边没改另一边）"
                ),
                (CircuitsEditOut::Fail(f), "reject") => {
                    let (code, msg) = match f {
                        CircuitsEditFail::BadArgs(m) => ("BAD_ARGS", m),
                        CircuitsEditFail::NotFound(m) => ("NOT_FOUND", m),
                        CircuitsEditFail::BadRequest(m) => ("BAD_REQUEST", m),
                        CircuitsEditFail::TooLarge(m) => ("TOO_LARGE", m),
                    };
                    assert_eq!(
                        code,
                        c["expect"]["code"].as_str().unwrap_or(""),
                        "拒单码 · {name}"
                    );
                    assert_eq!(
                        msg,
                        c["expect"]["message"].as_str().unwrap_or(""),
                        "拒单文案逐字 · {name}"
                    );
                }
                (CircuitsEditOut::Verdict(v), "verdict") => {
                    assert_eq!(v, c["expect"]["receipt"], "verdict 支形状 · {name}")
                }
                (other, kind) => panic!(
                    "{name}：支要同——夹具说 {kind}，实际 {}",
                    match &other {
                        CircuitsEditOut::Ok { .. } => "ok".to_string(),
                        CircuitsEditOut::Fail(_) => "reject".to_string(),
                        CircuitsEditOut::Verdict(_) => "verdict".to_string(),
                    }
                ),
            }
        }
    }

    /// R507 夹具外直测：①坏 JSON 案（⛔ 进夹具——V8 与 serde_json 的引擎文案不同族，两翼各自
    /// 断前缀）；②TOO_LARGE 写帽合成案（夹具不收大体量）；③ops 超帽（65 颗＞帽 64）；④臂层
    /// 写链闭环：editGraph 真写盘＋撤销台账落盘＋batchId 进回执＋号随枪长＋新枪顶旧枪＋undoEdit
    /// 盖回＋消费即清＋stale/已撤销双 NOT_FOUND。
    #[test]
    fn circuits_edit_engine_diff_cap_and_arm_undo_loop() {
        let sha_stub = "0".repeat(64);
        // ① 坏 JSON：verdict 支＋文案前缀（后半句两壳各念各的引擎话）
        match circuits_edit_core(
            "bad.djs",
            8,
            "not-json",
            &json!({ "ops": [{ "op": "removeCell", "id": "a" }] }),
            &sha_stub,
        ) {
            CircuitsEditOut::Verdict(v) => {
                assert_eq!(v["verdict"], "PARSE_ERROR");
                assert!(
                    v["hint"]
                        .as_str()
                        .unwrap_or("")
                        .starts_with("JSON 解析失败："),
                    "文案前缀两壳同款: {}",
                    v["hint"]
                );
                assert_eq!(v["path"], "bad.djs");
            }
            _ => panic!("坏 JSON 该折 verdict 支"),
        }
        // ② 写帽：edit 后文本超帽拒 TOO_LARGE（⛔ 截断冒充写盘）
        let big_text = format!("{{\"cells\":[{{\"id\":\"big\",\"type\":\"Constant\",\"constant\":\"{}\"}},{{\"id\":\"a\",\"type\":\"Not\",\"label\":\"a\"}}]}}",
            "x".repeat(CIRCUITS_EDIT_WRITE_CAP));
        match circuits_edit_core(
            "big.djs",
            big_text.len(),
            &big_text,
            &json!({ "ops": [{ "op": "addCell", "id": "b", "type": "Clock", "position": { "x": 0, "y": 0 } }] }),
            &sha_stub,
        ) {
            CircuitsEditOut::Fail(CircuitsEditFail::TooLarge(m)) => {
                assert!(m.contains("超帽") && m.contains("不会截断冒充写盘"), "{m}")
            }
            _ => panic!("超帽该拒 TOO_LARGE"),
        }
        // ③ ops 超帽：65 颗（帽 64——实参形状闸在解析前）
        let ops65: Vec<Value> = (0..=EDIT_OPS_CAP).map(|i| json!({
            "op": "addCell", "id": format!("c{i}"), "type": "Clock", "position": { "x": 0, "y": 0 }
        })).collect();
        match circuits_edit_core("ha.djs", 2, "{}", &json!({ "ops": ops65 }), &sha_stub) {
            CircuitsEditOut::Fail(CircuitsEditFail::BadArgs(m)) => {
                assert!(m.contains("一批最多 64 颗"), "{m}")
            }
            _ => panic!("ops 超帽该拒 BAD_ARGS"),
        }
        // ④ 臂层写链＋撤销回路
        let root = temp_root("circuits-edit");
        fs::write(root.join("mini.djs"), r#"{"cells":[{"id":"a","type":"Not","label":"a"},{"id":"b","type":"Output","bits":1,"net":"y","label":"y","position":{"x":9,"y":0}}]}"#).unwrap();
        let pushes: std::cell::RefCell<Vec<(String, String)>> = std::cell::RefCell::new(Vec::new());
        let sink =
            |op: &str, rel: &str| pushes.borrow_mut().push((op.to_string(), rel.to_string()));
        // 第一枪：加 Input 并接线——batchId 1、台账落盘、盘上真改、快照 seq 进回执
        let out = circuits_edit_graph_at(&root, &sink, json!({ "path": "mini.djs", "ops": [
            { "op": "addCell", "id": "in_x", "type": "Input", "net": "x", "position": { "x": 0, "y": 0 } },
            { "op": "addWire", "source": { "id": "in_x", "port": "out" }, "target": { "id": "b", "port": "in" }, "netname": "x" },
        ] })).unwrap();
        assert_eq!(out["batchId"], json!(1), "空树起枪号 1: {out}");
        assert_eq!(out["counts"]["cellsAdded"], json!(1));
        assert!(
            out["snapshot"].as_u64().is_some(),
            "ok 支写盘要留快照 seq: {out}"
        );
        assert!(
            fs::read_to_string(root.join("mini.djs"))
                .unwrap()
                .contains("in_x"),
            "盘上真是 edit 后正文"
        );
        assert!(
            crate::snapshots::undo_edit_root(&root)
                .join("1")
                .join("mini.djs")
                .is_file(),
            "撤销包在盘"
        );
        assert!(
            pushes.borrow().iter().any(|(p, _)| p == "bindingsChanged"),
            "结构动了要推 bindingsChanged: {:?}",
            pushes.borrow()
        );
        assert!(
            pushes
                .borrow()
                .iter()
                .any(|(p, rel)| p == "docRevert" && rel == "mini.djs"),
            "编辑成功要把新正文交回当前文档: {:?}",
            pushes.borrow()
        );
        // 第二枪：号随枪长（2）、旧包被顶掉（单槽）
        let out2 = circuits_edit_graph_at(&root, &sink, json!({ "path": "mini.djs", "ops": [
            { "op": "addCell", "id": "in_z", "type": "Input", "net": "z", "position": { "x": 0, "y": 60 } },
        ] })).unwrap();
        assert_eq!(out2["batchId"], json!(2), "新枪顶旧枪但号要长: {out2}");
        assert!(
            !crate::snapshots::undo_edit_root(&root).join("1").exists(),
            "旧包被顶掉（单槽）"
        );
        // 撤销第一枪：包不在＝NOT_FOUND（stale——新枪顶了它）
        let stale = circuits_undo_edit_at(&root, &sink, json!({ "batchId": 1 })).unwrap_err();
        assert!(
            stale.contains("NOT_FOUND") && stale.contains("撤销包不在"),
            "{stale}"
        );
        // 撤销第二枪：盖回＋消费即清＋盘上回到改前
        pushes.borrow_mut().clear();
        let undo = circuits_undo_edit_at(&root, &sink, json!({ "batchId": 2 })).unwrap();
        assert_eq!(undo["path"], "mini.djs");
        assert_eq!(undo["restored"], json!(1));
        assert_eq!(undo["batchId"], json!(2));
        assert!(
            undo["snapshot"].as_u64().is_some(),
            "盖回也走快照网: {undo}"
        );
        assert!(
            pushes
                .borrow()
                .iter()
                .any(|(p, rel)| p == "docRevert" && rel == "mini.djs"),
            "撤销成功也要把恢复正文交回当前文档: {:?}",
            pushes.borrow()
        );
        assert!(
            !crate::snapshots::undo_edit_root(&root).exists(),
            "消费即清（整棵台账收走）"
        );
        let restored = fs::read_to_string(root.join("mini.djs")).unwrap();
        assert!(!restored.contains("in_z"), "盘上回到第二枪前正文");
        assert!(
            restored.contains("in_x"),
            "只退第二枪（第一枪的改动在——逐枪撤）"
        );
        // 再撤销：已撤销过＝NOT_FOUND
        let again = circuits_undo_edit_at(&root, &sink, json!({ "batchId": 2 })).unwrap_err();
        assert!(again.contains("NOT_FOUND"), "{again}");
        // 消费后新枪：树空 ⇒ 号归 1（盘上扫描，跨翼确定）
        let out3 = circuits_edit_graph_at(
            &root,
            &sink,
            json!({ "path": "mini.djs", "ops": [
            { "op": "addCell", "id": "clk0", "type": "Clock", "position": { "x": 0, "y": 99 } },
        ] }),
        )
        .unwrap();
        assert_eq!(
            out3["batchId"],
            json!(1),
            "树空（消费即清）后新枪归 1: {out3}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// `.djs` 支：同目录/根同名打分、已录入（裸键）⛔ 动、前缀键落本层表、有固化才广播。
    #[test]
    fn materialize_djs_branch_scores_and_skips_recorded() {
        let root = temp_root("djs");
        let doc = json!({ "cells": [
            { "id": "s1", "type": "Subcircuit", "celltype": "Alpha" },
            { "id": "s2", "type": "Subcircuit", "celltype": "Beta" },
            { "id": "s3", "type": "Subcircuit", "celltype": "Gamm" },
            { "id": "g1", "type": "And" },
        ]});
        fs::create_dir_all(root.join("a")).unwrap(); // 现读补洞：写 a/canvas.djs 前得有 a/（fs::write ⛔ 建父目录——这颗从 34d6514 起就靠运气）
        fs::write(
            root.join("a/canvas.djs"),
            serde_json::to_string(&doc).unwrap(),
        )
        .unwrap();
        fs::write(root.join("a/Alpha.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join("Beta.djs"), r#"{"cells":[]}"#).unwrap();
        fs::write(root.join(META_FILE), r#"{"bindings":{"Beta":"kept.djs"}}"#).unwrap();
        let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushes.borrow_mut().push(op.to_string());
        let out = materialize_bindings_at(
            &root,
            &sink,
            json!({ "doc": "a/canvas.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out["done"],
            json!(["Alpha → Alpha.djs"]),
            "同目录命中落表；Beta 已录入不能动、Gamm 无件⛔ 落"
        );
        let table: Value =
            serde_json::from_str(&fs::read_to_string(root.join("a").join(META_FILE)).unwrap())
                .unwrap();
        assert_eq!(
            table["bindings"]["canvas.djs::Alpha"],
            json!("Alpha.djs"),
            "前缀键（宿主段相对本层）＋值按本层相对"
        );
        assert_eq!(
            table["bindings"].as_object().unwrap().len(),
            1,
            "只落这一条"
        );
        assert_eq!(
            pushes.into_inner(),
            ["bindingsChanged".to_string()],
            "有固化 ⇒ 广播一次"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 悬空绑定（红队 2026-11-08 指认）：记录里有、盘上查无 ⇒ `dangling` 点名上交（⛔ 回
    /// `ok:true done:[]` 装没事＝假闭环）。两案：.djs 直查盘上在不在；.v 走闭包引擎的
    /// UNRESOLVED_RECORD 判（同一份尺⛔ 两套）。零悬空 ⇒ 键缺席（在场才带，⛔ 动回包形状）。
    #[test]
    fn materialize_names_dangling_bindings_instead_of_faking_a_clean_sweep() {
        // .djs 支：Ghost 录了但盘上没那颗档
        let root = temp_root("dangling");
        let doc = json!({ "cells": [
            { "id": "s1", "type": "Subcircuit", "celltype": "Ghost" },
            { "id": "g1", "type": "And" },
        ]});
        fs::write(
            root.join("canvas.djs"),
            serde_json::to_string(&doc).unwrap(),
        )
        .unwrap();
        fs::write(
            root.join(META_FILE),
            r#"{"bindings":{"Ghost":"missing.djs"}}"#,
        )
        .unwrap();
        let out = materialize_bindings_at(
            &root,
            &|_| {},
            json!({ "doc": "canvas.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(out["done"], json!([]), "没什么好固化的");
        let d = out["dangling"].as_array().expect("悬空点名要在");
        assert!(
            d.iter().any(|x| x.as_str().unwrap_or("").contains("Ghost")
                && x.as_str().unwrap_or("").contains("missing.djs")),
            "悬空那颗被点名: {d:?}"
        );
        // .v 支：绑定指到盘上没有的 .v＝闭包引擎的 UNRESOLVED_RECORD 照进 dangling
        let root2 = temp_root("dangling-v");
        fs::write(
            root2.join("top.v"),
            "module top();\n  Sub1 u1 ();\nendmodule\n",
        )
        .unwrap();
        fs::write(
            root2.join(META_FILE),
            r#"{"bindings":{"top.v::Sub1":"gone.v"}}"#,
        )
        .unwrap();
        let out2 = materialize_bindings_at(
            &root2,
            &|_| {},
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(out2["done"], json!([]));
        let d2 = out2["dangling"].as_array().expect(".v 支同带");
        assert!(
            d2.iter().any(|x| x
                .as_str()
                .unwrap_or("")
                .contains("BINDING_UNRESOLVED_RECORD")
                && x.as_str().unwrap_or("").contains("Sub1")),
            "闭包引擎那句悬空要透出来: {d2:?}"
        );
        // 正件对照：全绑好 ⇒ dangling 键缺席（在场才带）
        assert!(out2.get("done").is_some());
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
    }

    /// `.v` 支：闭包沿已录入绑定下钻收嵌套实例、defs 解析、⛔ 顶已录入那条、BFS 序。
    #[test]
    fn materialize_v_branch_follows_closure_and_defs() {
        let root = temp_root("v");
        fs::create_dir_all(root.join("lib")).unwrap();
        fs::write(
            root.join("top.v"),
            "module top();\n  Sub1 u1 ();\n  Sub2 u2 ();\nendmodule\n",
        )
        .unwrap();
        fs::write(
            root.join("lib/sub1.v"),
            "module Sub1();\n  Inner u3 ();\nendmodule\n",
        )
        .unwrap();
        fs::write(root.join("Sub2.v"), "module Sub2(); endmodule\n").unwrap();
        fs::write(root.join("Inner.v"), "module Inner(); endmodule\n").unwrap();
        fs::write(
            root.join(META_FILE),
            r#"{"bindings":{"top.v::Sub1":"lib/sub1.v"}}"#,
        )
        .unwrap();
        let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushes.borrow_mut().push(op.to_string());
        let out = materialize_bindings_at(
            &root,
            &sink,
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out["done"],
            json!(["Sub2 → Sub2.v", "Inner → Inner.v"]),
            "Sub1 已录入不能动；Inner 是闭包经 lib/sub1.v 收来的（BFS 序：Sub2 先、Inner 后）"
        );
        let table: Value =
            serde_json::from_str(&fs::read_to_string(root.join(META_FILE)).unwrap()).unwrap();
        assert_eq!(
            table["bindings"]["top.v::Sub1"],
            json!("lib/sub1.v"),
            "已录入那条一颗字节没动"
        );
        assert_eq!(table["bindings"]["top.v::Sub2"], json!("Sub2.v"));
        let lib_table: Value =
            serde_json::from_str(&fs::read_to_string(root.join("lib").join(META_FILE)).unwrap())
                .unwrap();
        assert_eq!(
            lib_table["bindings"]["sub1.v::Inner"],
            json!("../Inner.v"),
            "跨目录依赖写回 lib 自己的表"
        );
        assert_eq!(table["bindings"].as_object().unwrap().len(), 2);
        assert_eq!(pushes.into_inner().len(), 1);
        let _ = fs::remove_dir_all(&root);
    }

    /// `.v` 支的 `.djs` 部件：合成体等价抽取收内层 Subcircuit；部件有错 ⇒ 整颗零贡献（closureOf 同判）。
    #[test]
    fn materialize_v_branch_djs_part_and_error_gate() {
        let root = temp_root("vdjs");
        fs::write(
            root.join("top.v"),
            "module top();\n  P1 u1 ();\nendmodule\n",
        )
        .unwrap();
        fs::write(root.join("part.djs"), r#"{"cells":[
            {"id":"i1","type":"Input","net":"a"},
            {"id":"o1","type":"Output","net":"y"},
            {"id":"s1","type":"Subcircuit","celltype":"Deep","subcircuitGraph":{"cells":[{"type":"Input","net":"x"},{"type":"Output","net":"z"}]}}
        ]}"#).unwrap();
        fs::write(root.join("Deep.v"), "module Deep(); endmodule\n").unwrap();
        fs::write(
            root.join(META_FILE),
            r#"{"bindings":{"top.v::P1":"part.djs"}}"#,
        )
        .unwrap();
        let out = materialize_bindings_at(
            &root,
            &|_| {},
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out["done"],
            json!(["Deep → Deep.v"]),
            "闭包经 .djs 部件收内层 Subcircuit（合成体等价抽取）"
        );
        // 反件：部件里有不支持器件 ⇒ djsToVerilog 有错 ⇒ closureOf 整颗丢弃 ⇒ 内层零贡献
        let root2 = temp_root("vdjs2");
        fs::write(
            root2.join("top.v"),
            "module top();\n  P1 u1 ();\nendmodule\n",
        )
        .unwrap();
        fs::write(root2.join("part.djs"), r#"{"cells":[
            {"id":"i1","type":"Input","net":"a"},
            {"id":"m1","type":"Memory"},
            {"id":"s1","type":"Subcircuit","celltype":"Deep","subcircuitGraph":{"cells":[{"type":"Input","net":"x"},{"type":"Output","net":"z"}]}}
        ]}"#).unwrap();
        fs::write(root2.join("Deep.v"), "module Deep(); endmodule\n").unwrap();
        fs::write(
            root2.join(META_FILE),
            r#"{"bindings":{"top.v::P1":"part.djs"}}"#,
        )
        .unwrap();
        let pushes2: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink2 = |op: &str| pushes2.borrow_mut().push(op.to_string());
        let out2 = materialize_bindings_at(
            &root2,
            &sink2,
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out2["done"],
            json!([]),
            "部件转换有错 ⇒ 整颗合成体⛔ 计入（P1 已录入、Deep 零贡献）"
        );
        assert!(
            pushes2.into_inner().is_empty(),
            "零固化 ⇒ �零广播（没写就说没写）"
        );
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
    }

    /// 顶层名三段链：配置（compile.topModule）→ 入口首 module → 入口名剥域扩展；⛔ 把自己录成部件。
    #[test]
    fn materialize_v_branch_topmodule_config_and_self_skip() {
        // ① 配置定顶层 ⇒ 那颗实例是顶层，⛔ 固化；无配置 ⇒ 入口首 module 是顶层，实例照固化
        let root = temp_root("vtop");
        fs::create_dir_all(root.join(".vscode")).unwrap();
        fs::write(
            root.join(".vscode/settings.json"),
            r#"{"verilogViz":{"compile.topModule":"second"}}"#,
        )
        .unwrap();
        fs::write(root.join("second.v"), "module second();\nendmodule\n").unwrap();
        fs::write(
            root.join("top.v"),
            "module aaa();\n  second u1 ();\nendmodule\n",
        )
        .unwrap();
        let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushes.borrow_mut().push(op.to_string());
        let out = materialize_bindings_at(
            &root,
            &sink,
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out["done"],
            json!([]),
            "compile.topModule=second ⇒ 实例 second 是顶层，⛔ 固化"
        );
        assert!(pushes.into_inner().is_empty());
        let root3 = temp_root("vcfg0");
        fs::write(root3.join("second.v"), "module second();\nendmodule\n").unwrap();
        fs::write(
            root3.join("top.v"),
            "module aaa();\n  second u1 ();\nendmodule\n",
        )
        .unwrap();
        let out3 = materialize_bindings_at(
            &root3,
            &|_| {},
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out3["done"],
            json!(["second → second.v"]),
            "无配置 ⇒ 顶层＝入口首 module（aaa）⇒ second 是实例，照固化"
        );
        // ② ⛔ 把自己录成部件：同文件定义的模块被当实例收进来了，解析回本文档 ⇒ 跳
        let root2 = temp_root("vself");
        fs::write(
            root2.join("top.v"),
            "module top();\n  A u1 ();\nendmodule\nmodule A();\nendmodule\n",
        )
        .unwrap();
        let out2 = materialize_bindings_at(
            &root2,
            &|_| {},
            json!({ "doc": "top.v" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(
            out2["done"],
            json!([]),
            "同文件定义的 A 解回自己 ⇒ ⛔ 把自己录成部件"
        );
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
        let _ = fs::remove_dir_all(&root3);
    }

    /// 坏实参照 api_rel 那把尺拒；缺 doc＝形状闸；读不到的 `.djs`＝NOT_FOUND 真话。
    #[test]
    fn materialize_refuses_bad_doc_args() {
        let root = temp_root("vbad");
        for bad in ["", "../x.djs", "/abs.djs", "c:/x.djs"] {
            let e = materialize_bindings_at(
                &root,
                &|_| {},
                json!({ "doc": bad }),
                (crate::gates::SUBJECT_DESKTOP, "ui"),
            )
            .unwrap_err();
            assert!(
                e.starts_with("[API_BAD_ARGS]"),
                "{bad} 要被拒（api_rel 那把尺）：{e}"
            );
        }
        let missing = materialize_bindings_at(
            &root,
            &|_| {},
            json!({}),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap_err();
        assert!(
            missing.starts_with("[API_BAD_ARGS]"),
            "缺 doc＝形状闸拦：{missing}"
        );
        let nf = materialize_bindings_at(
            &root,
            &|_| {},
            json!({ "doc": "gone.djs" }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap_err();
        assert!(nf.starts_with("[API_NOT_FOUND]"), "读不到要说读不到：{nf}");
        let _ = fs::remove_dir_all(&root);
    }
    #[test]
    fn ensure_dir_meta_merges_only_missing_fields() {
        let root = temp_root("ensure-merge");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(
            root.join("src").join(META_FILE),
            r#"{"custom":{"keep":1},"bindings":{"child":"child.v"}}"#,
        )
        .unwrap();
        ensure_dir_meta(&root, "src").unwrap();
        let table: Value =
            serde_json::from_str(&fs::read_to_string(root.join("src").join(META_FILE)).unwrap())
                .unwrap();
        assert_eq!(table["custom"], json!({"keep":1}), "用户私货不能丢");
        assert_eq!(
            table["bindings"],
            json!({"child":"child.v"}),
            "旧绑定不能覆写"
        );
        assert_eq!(table["circuits"], json!([]), "只补缺失字段");
        let once = fs::read(root.join("src").join(META_FILE)).unwrap();
        ensure_dir_meta(&root, "src").unwrap();
        assert_eq!(
            fs::read(root.join("src").join(META_FILE)).unwrap(),
            once,
            "完整表再次 ensure＝零改写"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn materialize_config_only_ensures_table_without_binding_scan_or_push() {
        let root = temp_root("config-only");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(
            root.join("src/top.v"),
            "module top(); child u0(); endmodule\n",
        )
        .unwrap();
        fs::write(root.join("src/child.v"), "module child(); endmodule\n").unwrap();
        let pushes: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(Vec::new());
        let sink = |op: &str| pushes.borrow_mut().push(op.to_string());
        let out = materialize_bindings_at(
            &root,
            &sink,
            json!({ "doc": "src/top.v", "configOnly": true }),
            (crate::gates::SUBJECT_DESKTOP, "ui"),
        )
        .unwrap();
        assert_eq!(out, json!({"done":[]}), "configOnly 不固化绑定");
        let table: Value =
            serde_json::from_str(&fs::read_to_string(root.join("src").join(META_FILE)).unwrap())
                .unwrap();
        assert_eq!(
            table,
            json!({"circuits":[],"bindings":{}}),
            "只在入口目录建最小表"
        );
        assert!(pushes.into_inner().is_empty(), "只补配置不能谎报绑定变更");
        let _ = fs::remove_dir_all(&root);
    }
}
