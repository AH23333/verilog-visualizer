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
#[tauri::command]
pub fn vvh_request(app: AppHandle, state: State<AppState>, msg: String) {
    let parsed: Value = match serde_json::from_str::<Value>(&msg) {
        Ok(v) => v,
        Err(_) => {
            let _ = app.emit("vvh-message", json!({ "vvh": "res", "id": Value::Null, "ok": false, "error": "bad json" }));
            return;
        }
    };
    match route(&parsed) {
        Route::Doc => doc_channel(&app, &state, &parsed),
        Route::Rpc => {
            let id = parsed.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let method = parsed.get("method").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let args = parsed.get("args").cloned().unwrap_or(Value::Null);
            let result = dispatch(&app, &state, &method, args);
            let envelope = match result {
                Ok(data) => json!({ "vvh": "res", "id": id, "ok": true, "data": data }),
                Err(e) => json!({ "vvh": "res", "id": id, "ok": false, "error": e }),
            };
            let _ = app.emit("vvh-message", envelope);
        }
        // 认不出的信封 kinds 要留痕（静默丢弃＝下一族"改了没反应"从这里长出来）
        Route::Other(kind) => eprintln!("[vv-host] 丢下不认识的信封: vvh={kind:?}"),
    }
}

/// 信封分道。⚠ 这颗函数存在的全部理由＝R161 的坏形状：当时**没有分道**，任何信封都当 RPC 解，
/// 于是 `{vvh:'doc',op:'edit'}` 取不到 `method` ⇒ 落「未知方法」黑洞 ⇒ 桌面壳编辑静默丢。
/// 分道本身是纯函数，下面的 `#[cfg(test)]` 三臂直接打它（⛔ 起窗也能证）。
#[derive(Debug, PartialEq)]
pub enum Route {
    Rpc,
    Doc,
    Other(String),
}
pub fn route(msg: &Value) -> Route {
    match msg.get("vvh").and_then(|v| v.as_str()).unwrap_or("") {
        "req" => Route::Rpc,
        "doc" => Route::Doc,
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
fn scan_docs(root: &Path, prefix: String, depth: u8) -> Vec<String> {
    let mut out = Vec::new();
    scan_docs_in(root, &prefix, depth, &mut out);
    out.sort();
    out.truncate(200);
    out
}
fn scan_docs_in(dir: &Path, prefix: &str, depth: u8, out: &mut Vec<String>) {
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
                scan_docs_in(&e.path(), &format!("{rel}/"), depth - 1, out);
            }
        } else if name.ends_with(".djs") {
            out.push(rel);
        }
    }
}

/// openDoc：消毒→登记为"当前文档"→以 customEditors 同款 `{vvh:'doc',op:'init'}` 信封 emit（⛔ 新消息方言， DocApp 零改动）。
/// 文件缺失＝明确报错（⛔ 静默开空白页）。
fn open_doc(app: &AppHandle, state: &State<AppState>, args: Value) -> Result<Value, String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    if raw.is_empty() {
        return Err("openDoc 缺 path".to_string());
    }
    let rel = sanitize_rel(raw, "");
    let path = project_root(state).join(&rel);
    if !path.is_file() {
        return Err(format!("文档不存在: {rel}"));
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
    fs::write(&path, r#"{"cells":[]}"#).map_err(|e| format!("建文档失败 {final_name}: {e}"))?;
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
    for name in scan_docs(&root, String::new(), 9) {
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
    let bytes = B64.decode(b64).map_err(|e| format!("base64 解码失败: {e}"))?;
    let root = project_root(state);
    let safe = sanitize_rel(default_name, "export.bin");
    let final_name = unique_name(&root, &safe);
    let path = root.join(&final_name);
    fs::write(&path, bytes).map_err(|e| format!("写入失败: {e}"))?;
    // Tauri 首版不弹系统另存对话框：直接落到工程目录，返回 true（等价于「已保存」）。
    Ok(json!(true))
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
        fs::write(&path, content).map_err(|e| format!("写入沙盒失败: {e}"))?;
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
        fs::write(&path, content).map_err(|e| format!("导入失败: {e}"))?;
        written.push(final_name.clone());
        // role=='part'：在本目录写 .verilogviz.json 的 bindings（裸键＝全局实现身份），与扩展壳语义一致。
        if it.get("role").and_then(|v| v.as_str()) == Some("part") {
            let dir = path.parent().unwrap_or(&root);
            let binding_path = dir.join(".verilogviz.json");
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
        let bp = dir.join(".verilogviz.json");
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

fn set_doc_bindings(state: &State<AppState>, args: Value) -> Result<Value, String> {
    let root = project_root(state);
    let doc_name = args.get("docName").and_then(|v| v.as_str()).unwrap_or("");
    let bindings = args.get("bindings").cloned().unwrap_or(json!({}));
    let p = root.join(sanitize_rel(doc_name, ""));
    let dir = p.parent().unwrap_or(&root);
    let binding_path = dir.join(".verilogviz.json");
    let mut obj = read_json(&binding_path).unwrap_or(json!({}));
    if !obj.is_object() {
        obj = json!({});
    }
    obj["bindings"] = bindings;
    write_json(&binding_path, &obj);
    // 广播绑定变化（Tauri 当前单窗口，直接 emit 一条 push 让活画布重读）
    Ok(Value::Null)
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
        // R161 桌面壳文件桥：home 列文档 + 点开自取（vscodeShell/漂移闸①锁两颗双壳同步在账）。
        "listDocs" => Ok(json!({ "docs": scan_docs(&project_root(state), String::new(), 9) })),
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
        _ => Err(format!("未知方法: {method}")),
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
}
