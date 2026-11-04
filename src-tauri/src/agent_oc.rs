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
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

struct OcSidecar {
    child: Child,
    stdin: std::process::ChildStdin,
    /// 这颗 sidecar 看的是哪个工程根（换根后旧 sidecar 必须重建——⛔ 拿旧根的会话改新根）
    root: PathBuf,
    /// 当前/上一轮的前端 sessionId：读线程给**空 sid 事件**回填用——sidecar 启动期错误
    /// （server 起不来等）发生在它读到 prompt 之前，天然空 sid，而前端 run 过滤按 sid 收——
    /// 空 sid＝错误被整颗丢弃＝「聊天窗是哑的」的又一形（r423 真机批实锤）。Rust 知道
    /// 当前轮 sid，回填是它的事。
    last_sid: std::sync::Arc<Mutex<String>>,
}

static OC: Mutex<Option<OcSidecar>> = Mutex::new(None);

/// sidecar 脚本解析（纯函数两支路，注入 exists 供单测）：打包 resource 优先，dev 退仓内。
/// 形状照 agent.rs::mock_script 先例（resources/dev 两副脸）。
pub fn sidecar_script_in(
    exists: impl Fn(&Path) -> bool,
    resource_dir: Option<PathBuf>,
    manifest_dir: &Path,
) -> PathBuf {
    if let Some(dir) = resource_dir {
        let p = dir.join("sidecar").join("opencode-agent.mjs");
        if exists(&p) {
            return p;
        }
    }
    manifest_dir.join("..").join("sidecar").join("opencode-agent.mjs")
}

/// 事件行过滤（纯函数）：ready＝内部握手（吞），其余一律转发上屏。
pub fn should_forward(event_type: &str) -> bool {
    event_type != "ready"
}

/// spawn sidecar（node 解析＝agent::executable_for 的 Mock 臂——VV_NODE/node 同一颗主人）；
/// mcp 桥路径复用 agent.rs 的两支路（桥缺席＝空串，sidecar 配置里不挂 MCP——诚实降级，
/// server 照常起，只是没有 verilog 工具面，事件流里看得见工具名单短了）。
fn spawn_sidecar(app: &AppHandle, root: &Path) -> Result<OcSidecar, String> {
    use tauri::Manager;
    let resource_dir = app.path().resource_dir().ok();
    let script = sidecar_script_in(
        |p| p.exists(),
        resource_dir,
        Path::new(env!("CARGO_MANIFEST_DIR")),
    );
    let node = crate::agent::executable_for(&crate::agent::AgentBackend::Mock, |k| std::env::var(k).ok());
    let mcp_bridge = crate::agent::mcp_server_path(app)
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let mut child = Command::new(&node)
        .arg(&script)
        .arg("--cwd").arg(root)
        .arg("--node").arg(&node)
        .arg("--mcp-bridge").arg(&mcp_bridge)
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("sidecar 起不来（node={}，script={}）：{e}", node, script.to_string_lossy()))?;
    let stdin = child.stdin.take().ok_or("sidecar stdin 管道缺席")?;
    let stdout = child.stdout.take().ok_or("sidecar stdout 管道缺席")?;
    let stderr = child.stderr.take();
    let pid = child.id();
    let last_sid = std::sync::Arc::new(Mutex::new(String::new()));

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

    // stdout 读线程：逐行 NDJSON → ready 吞（握手读数）→ 空 sid 回填 last_sid（见 OcSidecar 注）
    // → 其余原样 emit 上屏。EOF＝sidecar 断了：清单例（**按 pid 对身份**——换根重建的新单例
    // 在场时⛔ 误清）＋error 事件（下一轮 ensure 重建，⛔ 静默重启）。
    let app2 = app.clone();
    let last_sid_reader = std::sync::Arc::clone(&last_sid);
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
                    let etype = e.get("type").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if !should_forward(&etype) {
                        eprintln!("[vv-agent-oc] {}", t);
                        continue;
                    }
                    // 空 sid 回填（sidecar 启动期错误的天然形状——见 OcSidecar::last_sid 注）
                    let sid_empty = e.get("sessionId").and_then(|v| v.as_str()).map(|s| s.is_empty()).unwrap_or(true);
                    if sid_empty {
                        let cur = last_sid_reader.lock().unwrap_or_else(|p| p.into_inner()).clone();
                        if let Some(obj) = e.as_object_mut() {
                            obj.insert("sessionId".to_string(), Value::String(cur));
                        }
                    }
                    let _ = app2.emit("vvh-message", serde_json::json!({ "vvh": "push", "op": "agent", "event": e }));
                }
                Err(_) => {
                    eprintln!("[vv-agent-oc] 丢下 sidecar 的坏行: {}", &t[..t.len().min(200)]);
                }
            }
        }
        if let Ok(mut guard) = OC.lock() {
            if guard.as_ref().map(|s| s.child.id()) == Some(pid) {
                *guard = None;
            }
        }
        let last = last_sid_reader.lock().unwrap_or_else(|p| p.into_inner()).clone();
        let _ = app2.emit(
            "vvh-message",
            serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": last, "type": "error",
                "message": "opencode sidecar 连接中断——下一轮会重新拉起（本轮上下文随进程丢失）",
            }}),
        );
    });

    Ok(OcSidecar { child, stdin, root: root.to_path_buf(), last_sid })
}

/// ensure 单例：在场且活着且同根 ⇒ 复用；否则重建（旧那颗先杀——换根后⛔ 拿旧会话改新工程）。
fn ensure(app: &AppHandle, root: &Path) -> Result<(), String> {
    let mut guard = OC.lock().unwrap_or_else(|p| p.into_inner());
    if let Some(s) = guard.as_mut() {
        let alive = matches!(s.child.try_wait(), Ok(None));
        if alive && s.root == root {
            return Ok(());
        }
        if alive {
            let _ = s.child.kill(); // 换根：杀旧 sidecar（server 随进程树收）
        }
        *guard = None;
    }
    *guard = Some(spawn_sidecar(app, root)?);
    Ok(())
}

/// 写一行命令进 sidecar stdin；写失败＝清单例（下轮重建）＋错句交调用方上屏。
fn write_locked(guard: &mut Option<OcSidecar>, line: &str) -> Result<(), String> {
    let s = guard.as_mut().ok_or("sidecar 未在跑（先发起一轮对话）")?;
    if let Err(e) = s.stdin.write_all(line.as_bytes()).and_then(|_| s.stdin.flush()) {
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

/// agent.rs 的 Opencode 臂入口：每轮 prompt＝ensure＋写一行（⛔ 阻塞 RPC——与 agent::run 同款 detach）。
pub fn run(app: AppHandle, cwd: PathBuf, args: Value) {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let prompt = args.get("prompt").and_then(|v| v.as_str()).unwrap_or("").to_string();
    // 面板模型框的那颗（agent.rs 注入；空＝sidecar 走它自己的解析序）
    let model = args.get("ocModel").and_then(|v| v.as_str()).unwrap_or("").to_string();
    std::thread::spawn(move || {
        let mut cmd = serde_json::json!({ "cmd": "prompt", "sessionId": session_id, "text": prompt });
        if !model.is_empty() {
            cmd["model"] = Value::String(model);
        }
        let line = cmd.to_string() + "\n";
        if let Err(e) = write_line(&app, &cwd, &line) {
            let _ = app.emit("vvh-message", serde_json::json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": session_id, "type": "error", "message": e,
            }}));
            return;
        }
        // 写入成功＝当前轮归属这颗 sidecar（last_sid 是读线程给空 sid 事件回填的唯一数据源）
        if let Ok(mut guard) = OC.lock() {
            if let Some(s) = guard.as_mut() {
                *s.last_sid.lock().unwrap_or_else(|p| p.into_inner()) = session_id;
            }
        }
    });
}

/// tauri command：审批应答（浮卡按钮 → desktop.ts invoke）。response ∈ once/always/reject。
/// ⛔ 校验档位拼写——拼错原样递给 sidecar，server 拒单会比静默收下更容易找。
#[tauri::command]
pub fn agent_oc_reply(_app: AppHandle, approval_id: String, response: String) -> Result<(), String> {
    if !["once", "always", "reject"].contains(&response.as_str()) {
        return Err(format!("agent_oc_reply：response 只认 once/always/reject，交回的是 {response}"));
    }
    let line = serde_json::json!({ "cmd": "permission", "permissionId": approval_id, "response": response }).to_string() + "\n";
    write_running(&line)
}

/// tauri command：真停止（opencode 臂解开「停止＝停显示」的既有局限——POST abort 杀轮次）。
#[tauri::command]
pub fn agent_oc_abort(_app: AppHandle) -> Result<(), String> {
    let line = serde_json::json!({ "cmd": "abort" }).to_string() + "\n";
    write_running(&line)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// sidecar 脚本解析两支路：resource 在场用它，缺席退仓内 manifest_dir 相对位。
    #[test]
    fn sidecar_script_prefers_resource_then_falls_back_to_repo() {
        let res = PathBuf::from("C:/res");
        let man = PathBuf::from("D:/repo/src-tauri");
        let got = sidecar_script_in(|p| p.starts_with("C:/res"), Some(res.clone()), &man);
        assert_eq!(got, res.join("sidecar").join("opencode-agent.mjs"));
        let got = sidecar_script_in(|_| false, Some(res), &man);
        assert_eq!(got, man.join("..").join("sidecar").join("opencode-agent.mjs"));
        // resource_dir 缺席（dev 异常形）同样退仓内
        let got = sidecar_script_in(|_| true, None, &man);
        assert_eq!(got, man.join("..").join("sidecar").join("opencode-agent.mjs"));
    }

    /// ready 行是内部握手（吞），AgentEvent 七型一律转发——⛔ 让握手行上屏污染聊天流，
    /// 也⛔ 把真事件吞了（聊天窗哑的一半就是这族）。
    #[test]
    fn forward_filter_swallows_ready_and_passes_the_seven() {
        assert!(!should_forward("ready"));
        for t in ["text", "tool_use", "shell", "file_edit", "error", "done", "approval"] {
            assert!(should_forward(t), "{t} 该转发");
        }
    }
}
