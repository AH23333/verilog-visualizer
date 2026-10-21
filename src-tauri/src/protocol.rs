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
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

use crate::agent;
use crate::AppState;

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
fn errf(code: &str, msg: impl Into<String>) -> String {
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
    }
    Value::Object(m)
}

/// 名册上没有这颗方法（TS 侧同一维＝`executeTool` 的 `not-registered` + `[API_NOT_REGISTERED]`）。
fn unknown_method(method: &str) -> String {
    errf("NOT_REGISTERED", format!("未知方法: {method}"))
}

#[tauri::command]
pub fn vvh_request(app: AppHandle, state: State<AppState>, msg: String) {
    let parsed: Value = match serde_json::from_str::<Value>(&msg) {
        Ok(v) => v,
        Err(_) => {
            let _ = app.emit("vvh-message", failure_envelope("", &errf("BAD_ARGS", "信封不是合法 json")));
            return;
        }
    };
    match route(&parsed) {
        Route::Doc => doc_channel(&app, &state, &parsed),
        Route::Rpc => {
            let id = parsed.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let method = parsed.get("method").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let args = parsed.get("args").cloned().unwrap_or(Value::Null);
            let envelope = match dispatch(&app, &state, &method, args) {
                Ok(data) => json!({ "vvh": "res", "id": id, "ok": true, "data": data }),
                Err(e) => failure_envelope(&id, &e),
            };
            let _ = app.emit("vvh-message", envelope);
        }
        // 认不出的信封 kinds 要留痕（静默丢弃＝下一族"改了没反应"从这里长出来）
        Route::Other(kind) => eprintln!("[vv-host] 丢下不认识的信封: vvh={kind:?}"),
        // 画布 ready 握手：桌面壳此刻**没有**挂起的编译单要冲（源由画布自取，见 `listSources`/`readSource`），
        // 所以这一支什么都不做——与上面那句"不认识"分开写，宿主日志里只剩真异常。
        Route::Handshake => {}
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
    Other(String),
}
pub fn route(msg: &Value) -> Route {
    match msg.get("vvh").and_then(|v| v.as_str()).unwrap_or("") {
        "req" => Route::Rpc,
        "doc" => Route::Doc,
        "push" => Route::Handshake,
        other => Route::Other(other.to_string()),
    }
}

/// 文档信封的入向 op（纯函数）：`Edit` 带正文；`Ready`＝请宿主补推 init；其余交回原 op 名。
pub enum DocAct<'a> {
    Ready,
    Edit(&'a str),
    Other(&'a str),
}

pub fn doc_act(msg: &Value) -> DocAct<'_> {
    match msg.get("op").and_then(|v| v.as_str()).unwrap_or("") {
        "ready" => DocAct::Ready,
        "edit" => DocAct::Edit(msg.get("content").and_then(|v| v.as_str()).unwrap_or("")),
        other => DocAct::Other(other),
    }
}

/// 文档通道（`{vvh:'doc', ...}`），词汇与扩展壳 `customEditors.ts` 逐字同一套：
/// `ready`→宿主推 `init`；`edit`→写盘；写失败→回 `revert`（交磁盘真值，⛔ 让画布揣着一份存不下的内容）。
/// ⛔ 新增 op：DocApp 那侧一个字都不用改。
fn doc_channel(app: &AppHandle, state: &State<AppState>, msg: &Value) {
    match doc_act(msg) {
        DocAct::Ready => {
            let cur = state.open_doc.lock().unwrap().clone();
            if let Some(rel) = cur {
                send_init(app, state, &rel);
            }
        }
        DocAct::Edit(content) => {
            let rel = match state.open_doc.lock().unwrap().clone() {
                Some(r) => r,
                None => {
                    eprintln!("[vv-host] doc edit 到来时⛔ 打开的文档（不该发生：没有 init 就没有画布）");
                    return;
                }
            };
            let path = project_root(state).join(&rel);
            if let Some(parent) = path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            if let Err(e) = fs::write(&path, content) {
                // 回一份磁盘真值：画布据此重铺，用户看到的⛔ 是自己那份"其实没存进去"的假象
                eprintln!("[vv-host] 文档写入失败 {rel}: {e}");
                let back = fs::read_to_string(&path).unwrap_or_else(|_| r#"{"cells":[]}"#.to_string());
                let _ = app.emit("vvh-message", json!({ "vvh": "doc", "op": "revert", "content": back }));
            }
        }
        DocAct::Other(op) => eprintln!("[vv-host] doc 通道收到⛔ 认识的 op: {op}"),
    }
}

fn project_root(state: &State<AppState>) -> PathBuf {
    state.project_dir.lock().unwrap().clone()
}

/// 工程 .djs 文档盘点（跳过隐藏/node_modules/dist/target，≤200 收口，`/` 分隔相对名）。
fn scan_docs(root: &Path) -> Vec<String> { scan_by_exts(root, &["djs"]) }

/// 编译域源码清单（`listSources` 的数据源＝桌面画布"选一颗 .v 出图"的第一颗原语）。
fn list_sources(root: &Path) -> Vec<String> { scan_by_exts(root, &VERILOG_EXT) }

/// 按扩展名族递归盘点工程文件（文档与源码共用这一颗遍历：跳过规则、深度、收口颗数⛔ 两套）。
fn scan_by_exts(root: &Path, exts: &[&str]) -> Vec<String> {
    let mut out = Vec::new();
    scan_in(root, "", SCAN_DEPTH, exts, &mut out);
    out.sort();
    out.truncate(200);
    out
}
fn scan_in(dir: &Path, prefix: &str, depth: u8, exts: &[&str], out: &mut Vec<String>) {
    if depth == 0 || out.len() >= 200 {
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
            if !name.starts_with('.') && name != "node_modules" && name != "dist" && name != "target" {
                scan_in(&e.path(), &format!("{rel}/"), depth - 1, exts, out);
            }
        } else if exts.iter().any(|x| name.to_lowercase().ends_with(&format!(".{x}"))) {
            out.push(rel);
        }
    }
}

/// 域界（R164 桌面编译通路）。⚠ 这三行**是第二份**：`shared/verilogDomain.ts` 才是那颗主人，
/// Rust⛔ 吃 TS（没有共享编译器），所以由**漂移闸⑩**逐字钉住两边集合相等＋帽同数。
/// 改域界只改 TS 那一行 ⇒ 桌面壳当场红（而不是"桌面壳少认一颗 .svh"这种装机才发现的分岔）。
const VERILOG_EXT: [&str; 3] = ["v", "sv", "vh"];
const SANDBOX_EXT: [&str; 1] = ["djs"];
const LEGACY_PART_EXT: &str = "gate";
const SOURCE_READ_CAP_BYTES: u64 = 2 * 1024 * 1024;
const SCAN_DEPTH: u8 = 9;
/// 目录级绑定表的名字。R166 之前这是三处各写各的字面量（`copyToSandbox`/`getAllBindings`/
/// `setDocBindings`）——名字变了只会让桌面壳在同一份工程里读出一张空表。
/// 正本＝扩展壳 `sandboxFiles.META_FILE`，由漂移闸⑬钉两边逐字相等。
const META_FILE: &str = ".verilogviz.json";

/// 末段扩展名（小写，无扩展回空串）——与 `shared/verilogDomain.ts::extOf` 同口径（按 '/' 切末段）。
fn ext_of(rel: &str) -> String {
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
fn read_source(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf("BAD_ARGS", "readSource 缺 path"));
    }
    let rel = sanitize_rel(raw, "");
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
    let path = project_root(state).join(&rel);
    let meta = fs::metadata(&path).map_err(|e| errf("NOT_FOUND", format!("源码不存在: {rel}（{e}）")))?;
    if !meta.is_file() {
        return Err(errf("BAD_REQUEST", format!("{rel} 不是普通文件")));
    }
    if meta.len() > SOURCE_READ_CAP_BYTES {
        return Err(errf(
            "TOO_LARGE",
            format!("源码 {rel} 有 {} 字节，超过宿主文件桥上限 {SOURCE_READ_CAP_BYTES} 字节", meta.len()),
        ));
    }
    let content = fs::read_to_string(&path).map_err(|e| errf("HANDLER_ERROR", format!("读 {rel} 失败: {e}")))?;
    Ok(json!({ "name": rel, "content": content }))
}


/// openDoc：消毒→登记为"当前文档"→以 customEditors 同款 `{vvh:'doc',op:'init'}` 信封 emit（⛔ 新消息方言， DocApp 零改动）。
/// 文件缺失＝明确报错（⛔ 静默开空白页）。
fn open_doc(app: &AppHandle, state: &State<AppState>, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err(errf("BAD_ARGS", "openDoc 缺 path"));
    }
    let rel = sanitize_rel(raw, "");
    let path = project_root(state).join(&rel);
    if !path.is_file() {
        return Err(errf("NOT_FOUND", format!("文档不存在: {rel}")));
    }
    set_current_doc(state, &rel);
    send_init(app, state, &rel);
    Ok(json!({ "opened": rel }))
}

/// newDoc（R162 产品闭环）：工程里一颗 `.djs` 都没有时，桌面用户也必须能起一份**真文件**并当场编辑——
/// 上一版只能把用户推向 localStorage「独立模式」，那份草稿⛔ 进不了工程目录，agent 与版本管理都看不见它。
/// 名字消毒 + 补 `.djs` + 重名 `(n)` 递增（与 `copyToSandbox` 同一条 `unique_name`），正文＝空画布种子。
fn new_doc(app: &AppHandle, state: &State<AppState>, args: Value) -> Result<Value, String> {
    let raw = args.get("name").and_then(|v| v.as_str()).unwrap_or("circuit");
    let named = if raw.to_lowercase().ends_with(".djs") { raw.to_string() } else { format!("{raw}.djs") };
    let rel = sanitize_rel(&named, "circuit.djs");
    let root = project_root(state);
    let final_name = unique_name(&root, &rel);
    let path = root.join(&final_name);
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(&path, r#"{"cells":[]}"#).map_err(|e| errf("HANDLER_ERROR", format!("建文档失败 {final_name}: {e}")))?;
    set_current_doc(state, &final_name);
    send_init(app, state, &final_name);
    Ok(json!({ "opened": final_name }))
}

/// 把"此刻在编辑哪颗文档"交给状态（`doc edit` 靠它落盘；换文档/换窗口 reload 都走这条）。
fn set_current_doc(state: &State<AppState>, rel: &str) {
    *state.open_doc.lock().unwrap() = Some(rel.to_string());
}

/// 读盘并以 `{vvh:'doc',op:'init'}` 交回编辑器。siblings＝同仓其余 .djs 全文（部件解析真源；≤40 颗防失控）。
fn send_init(app: &AppHandle, state: &State<AppState>, rel: &str) {
    let root = project_root(state);
    let content = fs::read_to_string(root.join(rel)).unwrap_or_else(|_| r#"{"cells":[]}"#.to_string());
    let mut siblings: Vec<Value> = Vec::new();
    for name in scan_docs(&root) {
        if name == rel || siblings.len() >= 40 {
            continue;
        }
        if let Ok(s) = fs::read_to_string(root.join(&name)) {
            siblings.push(json!({ "name": name, "content": s }));
        }
    }
    let _ = app.emit(
        "vvh-message",
        json!({ "vvh": "doc", "op": "init", "docName": rel, "content": content, "siblings": siblings }),
    );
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

/// 一颗文档名 → 它那张绑定表的**根相对路径**（纯函数，`cargo test` ⛔ 起窗直接打）。
/// `None`＝无名文档（新建未保存的档）：⛔ 写表。上一版这里是真事故——`root.join("")` 之后
/// `.parent()` 折到工程根的**上一层**，于是桌面壳在用户的仓库外面造了一份绑定表。
/// 扩展壳同一条裁量在 `sandboxFiles.setDocBindings` 首行（回 `''`）。
fn doc_table_rel(doc_name: &str) -> Option<String> {
    let rel = sanitize_rel(doc_name, "");
    if rel.is_empty() {
        return None;
    }
    let dir = match rel.rfind('/') {
        Some(i) => &rel[..i],
        None => "",
    };
    Some(if dir.is_empty() { META_FILE.to_string() } else { format!("{dir}/{META_FILE}") })
}

fn read_json(path: &Path) -> Option<Value> {
    let mut f = fs::File::open(path).ok()?;
    let mut s = String::new();
    f.read_to_string(&mut s).ok()?;
    serde_json::from_str::<Value>(&s).ok()
}

fn write_json(path: &Path, value: &Value) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(path, serde_json::to_string_pretty(value).unwrap_or_default());
}

/// 重名自动 `(n)` 递增（与扩展壳 `getUniqueName` 同语义）。
fn unique_name(root: &Path, name: &str) -> String {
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

/// 默认配置（镜像扩展壳 `getConfig` 的默认值；Tauri 没有 contributes.configuration，回硬编码默认）。
fn get_config() -> Value {
    json!({
        "compile": { "topModule": null, "yosysOptions": null, "noFlatten": false, "noOpt": false, "autoRecompile": true },
        "sandbox": { "gridSize": 16, "showGrid": true, "snapToGrid": true, "wireStyle": "metro", "defaultBits": 1, "autoStartSim": true, "simSpeedMs": 10, "foldConstants": true },
        "bindings": { "policy": "auto" },
        "editorFontSize": null
    })
}

fn save_export(_app: &AppHandle, state: &State<AppState>, args: Value) -> Result<Value, String> {
    let default_name = args.get("defaultName").and_then(|v| v.as_str()).unwrap_or("export.bin");
    let b64 = args.get("base64").and_then(|v| v.as_str()).unwrap_or("");
    let bytes = B64.decode(b64).map_err(|e| errf("BAD_ARGS", format!("base64 解码失败: {e}")))?;
    let root = project_root(state);
    let safe = sanitize_rel(default_name, "export.bin");
    let final_name = unique_name(&root, &safe);
    let path = root.join(&final_name);
    fs::write(&path, bytes).map_err(|e| errf("HANDLER_ERROR", format!("写入失败: {e}")))?;
    // Tauri 首版不弹系统另存对话框：直接落到工程根。⚠ 正因为不弹，**这颗必须报出名字**——
    // 否则"导出"按下去屏幕上一个字都不出现，用户只能自己去翻目录（§4#2 的下半颗＝
    // 原生另存/一键开目录，还开放；上半颗＝把落点说出口，R166 收掉）。
    Ok(json!(final_name))
}

fn copy_to_sandbox(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let root = project_root(state);
    let files = args.get("files").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut written = Vec::new();
    for f in files {
        let raw_name = f.get("name").and_then(|v| v.as_str()).unwrap_or("circuit");
        let content = f.get("content").and_then(|v| v.as_str()).unwrap_or("");
        let mut safe = sanitize_rel(raw_name, "circuit");
        if !safe.to_lowercase().ends_with(".djs") {
            safe.push_str(".djs");
        }
        let final_name = unique_name(&root, &safe);
        let path = root.join(&final_name);
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(&path, content).map_err(|e| errf("HANDLER_ERROR", format!("写入沙盒失败: {e}")))?;
        written.push(final_name.clone());
    }
    Ok(json!(written))
}

fn import_legacy(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let root = project_root(state);
    let items = args.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let mut written = Vec::new();
    for it in items {
        let raw_name = it.get("name").and_then(|v| v.as_str()).unwrap_or("legacy");
        let content = it.get("content").and_then(|v| v.as_str()).unwrap_or("");
        let base = sanitize_rel(raw_name, "legacy");
        let with_ext = if base.contains('.') { base } else { format!("{base}.v") };
        let final_name = unique_name(&root, &with_ext);
        let path = root.join(&final_name);
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(&path, content).map_err(|e| errf("HANDLER_ERROR", format!("导入失败: {e}")))?;
        written.push(final_name.clone());
        // role=='part'：在本目录写绑定表（`META_FILE`）的 bindings（裸键＝全局实现身份），与扩展壳语义一致。
        if it.get("role").and_then(|v| v.as_str()) == Some("part") {
            let dir = path.parent().unwrap_or(&root);
            let binding_path = dir.join(META_FILE);
            let mut obj = read_json(&binding_path).unwrap_or(json!({}));
            if !obj.is_object() {
                obj = json!({});
            }
            let bare = final_name
                .rsplit('/')
                .next()
                .unwrap_or(&final_name)
                .trim_end_matches(".djs");
            let bindings = match obj.get_mut("bindings").and_then(|b| b.as_object_mut()) {
                Some(b) => b,
                None => {
                    obj["bindings"] = json!({});
                    obj.get_mut("bindings").unwrap().as_object_mut().unwrap()
                }
            };
            bindings.insert(bare.to_string(), Value::String(final_name.clone()));
            write_json(&binding_path, &obj);
        }
    }
    Ok(json!(written))
}

/// 绑定关系（R137 目录级）：从文档所在目录向上走到工程根，逐层合并 bindings（近层覆盖）。
fn get_all_bindings(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let root = project_root(state);
    let doc = args.get("doc").and_then(|v| v.as_str()).unwrap_or("");
    let start_dir = if doc.is_empty() {
        root.clone()
    } else {
        let p = root.join(sanitize_rel(doc, ""));
        p.parent().map(|p| p.to_path_buf()).unwrap_or(root.clone())
    };

    // 收集 start_dir → root（含）的目录链
    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut cur = Some(start_dir.clone());
    while let Some(d) = cur {
        dirs.push(d.clone());
        if d == root {
            break;
        }
        cur = d.parent().map(|p| p.to_path_buf()).filter(|p| p.starts_with(&root));
    }

    // 从最远（root）向最近合并，近层覆盖
    let mut merged: serde_json::Map<String, Value> = serde_json::Map::new();
    for dir in dirs.iter().rev() {
        let bp = dir.join(META_FILE);
        if let Some(v) = read_json(&bp) {
            if let Some(b) = v.get("bindings").and_then(|b| b.as_object()) {
                for (k, val) in b {
                    merged.insert(k.clone(), val.clone());
                }
            }
        }
    }
    Ok(Value::Object(merged))
}

/// 写一份文档的绑定表，回**那张表的根相对路径**（`''`＝无名文档：一颗字节不动，见 `doc_table_rel`）。
/// ⚠ 在册分岔（R166 现读登记）：这里仍是**整段替换** `bindings`，而扩展壳 v0.4 的
/// `sandboxFiles.setDocBindings` 只覆写**本文档**的条目（别档前缀键不落本表、手编条目一颗不碰）
/// 且值相对本层；桌面读侧 `get_all_bindings` 也照原文合并（⛔ 把每层值折成根相对，跨层解不到）。
/// 补齐要把读写两头一起搬（与 TS 成对判据），另案。
/// 另：函数尾⛔ 广播 `bindingsChanged`——旧注释写着"直接 emit 一条 push"而现读**没有那颗 emit**
/// ⇒ 桌面活画布看不见自己刚写的表（刷新才有）。同 §4 的"注释说的比代码做的多"那族。
fn set_doc_bindings(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let root = project_root(state);
    let doc_name = args.get("docName").and_then(|v| v.as_str()).unwrap_or("");
    let Some(table_rel) = doc_table_rel(doc_name) else {
        return Ok(json!(""));
    };
    let bindings = args.get("bindings").cloned().unwrap_or(json!({}));
    let binding_path = root.join(&table_rel);
    let mut obj = read_json(&binding_path).unwrap_or(json!({}));
    if !obj.is_object() {
        obj = json!({});
    }
    obj["bindings"] = bindings;
    write_json(&binding_path, &obj);
    Ok(json!(table_rel))
}

fn dispatch(app: &AppHandle, state: &State<AppState>, method: &str, args: Value) -> Result<Value, String> {
    match method {
        "getConfig" => Ok(get_config()),
        "saveExportFile" => save_export(app, state, args),
        // Problems/Output 在桌面壳里暂无 workbench 接管：no-op。
        "publishProblems" => Ok(Value::Null),
        "appendOutput" => Ok(Value::Null),
        "copyToSandbox" => copy_to_sandbox(state, args),
        "importLegacyData" => import_legacy(state, args),
        "getAllBindings" => get_all_bindings(state, args),
        "setDocBindings" => set_doc_bindings(state, args),
        // 跳回源码行：桌面壳用系统默认编辑器打开（首版简单处理：no-op，调用方忽略）。
        // R161/R162 桌面壳文件桥：home 列文档 + 点开自取（vscodeShell/漂移闸①锁两颗双壳同步在账）。
        // R164 补两颗源码原语：桌面画布自己算闭包（引擎在 `shared/compileClosure.ts`，fs 由这两颗接进来），
        // 否则"独立桌面上编译 Verilog"这件事⛔ 发生过——`{vvh:'push',op:'compile'}` 只有 VS Code 面板会发。
        "listDocs" => Ok(json!({ "docs": scan_docs(&project_root(state)) })),
        "listSources" => Ok(json!({ "sources": list_sources(&project_root(state)) })),
        "readSource" => read_source(state, args),
        "openDoc" => open_doc(app, state, args),
        "newDoc" => new_doc(app, state, args),
        "jumpToSource" => Ok(Value::Null),
        "agentConfig" => {
            agent::set_config(args);
            Ok(Value::Null)
        }
        "agentRun" => {
            let cwd = project_root(state);
            agent::run(app.clone(), cwd, args);
            Ok(json!({ "accepted": true }))
        }
        _ => Err(unknown_method(method)),
    }
}

#[cfg(test)]
mod envelope_tests {
    use super::*;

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
            DocAct::Edit(c) => assert_eq!(c, "{\"cells\":[]}"),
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
        assert_eq!(route(&json!({ "vvh": "push", "op": "ready" })), Route::Handshake);
    }

    #[test]
    fn ready_asks_for_init_and_a_stray_op_is_not_edit() {
        assert!(matches!(doc_act(&json!({ "vvh": "doc", "op": "ready" })), DocAct::Ready));
        assert!(matches!(
            doc_act(&json!({ "vvh": "doc", "op": "revert", "content": "x" })),
            DocAct::Other("revert")
        ));
        // edit 缺 content＝Edit("")：写盘会落一份空档。这条把"字段漏了"与"文档本来为空"混在一起，
        // 靠调用方那句 eprintln 上屏；此处只钉它⛔ 漂进 Ready／Other 那一支。
        assert!(matches!(doc_act(&json!({ "vvh": "doc", "op": "edit" })), DocAct::Edit("")));
    }

    // ── R164 桌面编译通路的三颗纯函数／真夹具臂 ─────────────────────────────
    // `readSource`/`listSources` 的三道边界（消毒·域界·帽）里有两道是纯判断，⛔ 起窗就能证。
    // 第三臂直接扫仓里的 `test_files/`（真夹具，18 颗 .v 与 7 颗 .djs 并存）——
    // 域界扫错一族（把 .djs 当源码列出来）在这臂上会当场红，⛔ 等真机点验才发现。

    #[test]
    fn source_bridge_only_admits_circuit_language_files() {
        assert!(is_bridge_readable("top.v"));
        assert!(is_bridge_readable("lib/adder.sv"), "域界加一颗扩展名时两边要一起改（闸⑩）");
        assert!(is_bridge_readable("lib/hdr.vh"));
        assert!(is_bridge_readable("parts/cell.djs"), "闭包顺着绑定值还要读部件档");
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

    #[test]
    fn escaping_path_is_clamped_back_inside_the_project() {
        assert_eq!(sanitize_rel("../../etc/passwd.v", ""), "etc/passwd.v");
        assert_eq!(sanitize_rel("..\\a\\b.v", ""), "a/b.v");
        assert_eq!(sanitize_rel("/", ""), "");
    }

    #[test]
    fn real_fixture_scan_separates_the_two_domains() {
        let files = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("test_files");
        if !files.is_dir() {
            // 夹具挪走＝这条臂⛔ 再量任何东西，但它必须**喊**（静默 skip＝闸门瞎了而屏上全绿）
            panic!("真夹具目录缺席：{}（listSources/scan_docs 这臂失去被测对象，改路径要同步改这里）", files.display());
        }
        let sources = list_sources(&files);
        let docs = scan_docs(&files);
        assert!(sources.contains(&"examples/alu_top.v".to_string()), "清单里该有 alu_top.v，实收：{sources:?}");
        assert!(docs.contains(&"alu_top/adder.djs".to_string()), "文档清单里该有 adder.djs，实收：{docs:?}");
        assert!(docs.iter().all(|d| d.ends_with(".djs")), "文档清单混进了非 .djs：{docs:?}");
        assert!(sources.iter().all(|s| VERILOG_EXT.iter().any(|e| s.ends_with(&format!(".{e}")))), "源码清单混进了域界外文件：{sources:?}");
        assert!(!sources.iter().any(|s| s.ends_with(".djs")), "把电路文档当 Verilog 源码列出来＝桌面首页会出现点进⛔ 出图的卡");
    }

    // ── R165 两壳报错形状：机读码要在**串首**，而信封里再给一份同源的码 ─────────────
    // 由来＝§4#18 现读：TS 侧每条抛串带 `[API_*]`（词表正本 toolRegistry.ts），Rust 侧 grep `API_` 0 命中
    // ⇒ 同一次失败两壳两种线索，按码分流的一方（画布／要自查的 agent）在桌面壳永远分不出来。
    #[test]
    fn failure_strings_carry_a_machine_readable_code() {
        assert_eq!(errf("BAD_ARGS", "readSource 缺 path"), "[API_BAD_ARGS] readSource 缺 path");
        assert_eq!(err_code(&errf("TOO_LARGE", "正文太大")).as_deref(), Some("TOO_LARGE"));
        assert_eq!(unknown_method("nope"), "[API_NOT_REGISTERED] 未知方法: nope");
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
        // 反件：无前缀 ⇒ 信封里那颗键⛔ 出现（缺键是事实，造假一颗"UNKNOWN"就是第二真源）
        let bare = failure_envelope("req10", "没前缀的旧串");
        assert!(bare.get("code").is_none(), "无前缀却补了码＝凭空造出一颗分得出");
    }

    /// R166：写面要交回**落点**。绑定表那一格的历史坏形状是"回 null 而谁也不知道写了哪张表"，
    /// 以及无名文档时 `root.join("").parent()` 折到工程根上一层＝在用户仓库外造文件。
    #[test]
    fn doc_table_points_at_its_own_layer_and_refuses_nameless_docs() {
        // 期望值全部由 `META_FILE` 拼出来（⛔ 在本档正文再打一遍字面量：
        // 下面那颗"唯一主人"尺会把它们数进去——本批第一跑就是这么红的）
        assert_eq!(doc_table_rel("top.djs").as_deref(), Some(META_FILE));
        assert_eq!(doc_table_rel("sub/top.djs"), Some(format!("sub/{META_FILE}")));
        assert_eq!(doc_table_rel("a/b/c/top.v"), Some(format!("a/b/c/{META_FILE}")));
        // 无名/纯斜杠/整条被消毒空的 ⇒ None（调用方据此一颗字节不动；旧形状在这里写父目录）
        assert_eq!(doc_table_rel(""), None);
        assert_eq!(doc_table_rel("/"), None);
        assert_eq!(doc_table_rel("../../"), None);
        // 越界交回⛔ 越界：`..` 段被 sanitize_rel 摘掉，表名仍锁在工程内
        assert_eq!(doc_table_rel("../../etc/passwd.djs"), Some(format!("etc/{META_FILE}")));
    }

    /// 表名只许有一颗主人：`META_FILE` 之外再出现一份字面量＝桌面壳改名后在同一份工程里读出一张空表
    /// （正本＝扩展壳 `sandboxFiles.META_FILE`，两壳逐字相等由漂移闸⑬钉）。
    #[test]
    fn meta_file_name_has_exactly_one_owner_in_the_rust_shell() {
        let needle = format!("\"{META_FILE}\"");
        let hits = include_str!("protocol.rs")
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .filter(|l| l.contains(&needle))
            .collect::<Vec<_>>();
        assert_eq!(hits.len(), 1, "绑定表字面量出现 {} 次（第二真源）：{:?}", hits.len(), hits);
        assert!(hits[0].contains("const META_FILE"), "唯一那颗必须是常量定义，而⛔ 散在调用点");
    }
}
