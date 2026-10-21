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
#[tauri::command]
pub fn vvh_request(app: AppHandle, state: State<AppState>, msg: String) {
    let parsed: Value = match serde_json::from_str::<Value>(&msg) {
        Ok(v) => v,
        Err(_) => {
            let _ = app.emit("vvh-message", json!({ "vvh": "res", "id": Value::Null, "ok": false, "error": "bad json" }));
            return;
        }
    };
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

fn project_root(state: &State<AppState>) -> PathBuf {
    state.project_dir.lock().unwrap().clone()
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
