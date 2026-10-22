/**
 * agent 运行时（对应 VS Code 扩展壳的 `extension/src/agentRuntime.ts`）。
 *
 * 「可插拔双后端」在桌面壳里同样成立：mock（默认，复用 extension/scripts/mock-agent.mjs，免依赖可演示）/
 * aider（开源免费模型）/ claude（Anthropic）。agent 子进程跑在 Rust 后端（原生拥有 OS 文件系统与 shell），
 * 吐出的 NDJSON 逐行解析成 AgentEvent，经 `vvh-message` 事件流回前端（ChatPanel 经 onAgentEvent 收）。
 *
 * ⚠ 与扩展壳同一份事件形状（AgentEvent.type ∈ text|tool_use|shell|file_edit|error|done）。
 * 子进程自己发了 done 就不再补终态（防双 done），逻辑照搬扩展壳的 `doneReceived` 守卫。
 */
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::thread;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone)]
pub enum AgentBackend {
    Mock,
    Aider,
    Claude,
}

#[derive(Clone)]
pub struct AgentConfig {
    pub backend: AgentBackend,
    pub model: Option<String>,
    pub api_key: Option<String>,
    pub command: Option<String>,
    pub permission_mode: Option<String>,
}

static CURRENT: Mutex<Option<AgentConfig>> = Mutex::new(None);

/// `--permission-mode` 认得的档位（与 `extension/src/agentRuntime.ts` 的 `PERMISSION_MODES` **同一份**，
/// 由 `tauriMirror.test.ts` 那把跨语言尺逐颗钉相等；2026-10-22 现读官方 docs/en/permission-modes）。
pub const PERMISSION_MODES: [&str; 6] = ["default", "acceptEdits", "plan", "auto", "dontAsk", "bypassPermissions"];

/// 有闸姿态摘掉的原生工具面（同上，与 TS 那颗 `NATIVE_WRITE_TOOLS` 逐颗相等）。
/// ⚠ `--disallowedTools` 收空格分隔的一串 token：拼成 `'Edit,Write'` 一坨＝一颗⛔ 存在的名字，一条都不命中＝fail-open。
pub const NATIVE_WRITE_TOOLS: [&str; 5] = ["Edit", "MultiEdit", "Write", "NotebookEdit", "Bash"];

pub struct Posture {
    pub mode: String,
    pub requested: String,
    pub unknown: bool,
    pub gated: bool,
}

/// 这一轮 agent 被给了多大面（桌面壳侧的那一份；与扩展壳同一判据）。
/// 名单外的档位回落 `default` 并如实说一句——⛔ 默默收下拼错＝那道闸其实不存在，
/// 而把拼错变成"整轮起不来"又是更坏的形状。
pub fn agent_posture(backend: &AgentBackend, cfg: &AgentConfig) -> Posture {
    let requested = cfg.permission_mode.clone().unwrap_or_else(|| "default".to_string());
    let known = PERMISSION_MODES.contains(&requested.as_str());
    let mode = if known { requested.clone() } else { "default".to_string() };
    match backend {
        AgentBackend::Claude => {
            let gated = mode != "bypassPermissions";   // 先算再交出 `mode`（结构体字段初始化里移动后再比＝E0382）
            Posture { mode, requested, unknown: !known, gated }
        }
        // aider 的 `--yes-always` 就是"改动全部自动同意"，且它⛔ 接我们的桥
        AgentBackend::Aider => Posture { mode: "--yes-always".to_string(), requested, unknown: !known, gated: false },
        AgentBackend::Mock => Posture { mode: "n/a".to_string(), requested, unknown: false, gated: true },
    }
}

/// 前端 `agentConfig`：选后端 + 填配置（model / apiKey / command / permissionMode 覆盖）。
pub fn set_config(args: Value) {
    let backend = match args.get("backend").and_then(|v| v.as_str()) {
        Some("aider") => AgentBackend::Aider,
        Some("claude") => AgentBackend::Claude,
        _ => AgentBackend::Mock,
    };
    let cfg = args.get("config").cloned().unwrap_or(Value::Null);
    let model = cfg.get("model").and_then(|v| v.as_str()).map(|s| s.to_string());
    let api_key = cfg.get("apiKey").and_then(|v| v.as_str()).map(|s| s.to_string());
    let command = cfg.get("command").and_then(|v| v.as_str()).map(|s| s.to_string());
    let permission_mode = cfg.get("permissionMode").and_then(|v| v.as_str()).map(|s| s.to_string());
    *CURRENT.lock().unwrap() = Some(AgentConfig { backend, model, api_key, command, permission_mode });
}

/// mock 脚本路径：优先取打包资源目录里的 `scripts/mock-agent.mjs`（tauri.conf.json 的 bundle.resources 拷进来）；
/// 找不到再退回仓库内 `extension/scripts/mock-agent.mjs`（dev 时用）。
fn mock_script(app: &AppHandle) -> PathBuf {
    if let Ok(dir) = app.path().resource_dir() {
        let p = dir.join("scripts").join("mock-agent.mjs");
        if p.exists() {
            return p;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("extension")
        .join("scripts")
        .join("mock-agent.mjs")
}

/// node 解析：打包壳的 PATH 不可赌（扩展侧 mock 用 process.execPath 天然免疫，rust 侧没有等价物）——
/// VV_NODE 环境变量绝对路径优先，退 PATH 里的 node；两处都缺由 spawn 失败文案喊出来。
fn node_bin() -> String {
    std::env::var("VV_NODE").unwrap_or_else(|_| "node".to_string())
}

/// claude 默认可用（R161·agent 走统一调用层）：spawn mcp 子进程——先取打包 resource 的
/// `mcp/mcp-server.cjs`，dev 态退仓库 `../mcp/mcp-server.cjs`；两处都没有＝无桥裸跑（console 留痕，不上屏）。
fn mcp_server_path(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(dir) = app.path().resource_dir() {
        let p = dir.join("mcp").join("mcp-server.cjs");
        if p.exists() {
            return Some(p);
        }
    }
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../mcp/mcp-server.cjs");
    if dev.exists() {
        return Some(dev);
    }
    None
}

fn claude_mcp_args(app: &AppHandle, cwd: &PathBuf) -> Vec<String> {
    if std::env::var("VV_DISABLE_MCP").is_ok() {
        return Vec::new();
    }
    let server = match mcp_server_path(app) {
        Some(p) => p,
        None => {
            eprintln!("[vv-agent] mcp-server 不在场，claude 以无桥裸模式运行");
            return Vec::new();
        }
    };
    let cfg = json!({
        "mcpServers": {
            "verilog-visualizer": {
                "command": node_bin(),
                "args": [server.to_string_lossy(), "--project", cwd.to_string_lossy()]
            }
        }
    });
    let file = std::env::temp_dir().join(format!("vv-claude-mcp-{}.json", std::process::id()));
    if std::fs::write(&file, cfg.to_string()).is_err() {
        return Vec::new();
    }
    vec!["--mcp-config".to_string(), file.to_string_lossy().to_string(), "--strict-mcp-config".to_string()]
}

/// 跑一轮 agent：spawn 子进程、流式解析 NDJSON、逐事件 emit。不阻塞调用方（detach 一个线程）。
pub fn run(app: AppHandle, cwd: PathBuf, args: Value) {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let prompt = args.get("prompt").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let cfg = CURRENT.lock().unwrap().clone().unwrap_or(AgentConfig {
        backend: AgentBackend::Mock,
        model: None,
        api_key: None,
        command: None,
        permission_mode: None,
    });

    // 桌面壳的 agent 面**当下没有闸与账**（PRODUCT_FORM §4#14，现读证据：MCP 桥那根命名管道只有
    // 扩展宿主会 `net.createServer`，src-tauri 里 grep pipe 零命中 ⇒ mcp-server 一起来就连不上并退出，
    // claude 带着 --strict-mcp-config 面对的是一份死 server＝只剩原生工具，而原生工具又是
    // bypassPermissions（§4#13））。Rust 侧闸账（A 案）还没落地之前，先把这句话上屏——
    // ⛔ 让产品继续说"两壳同源、agent 有闸有账"，那是一句假安全。
    // R188（§4#13 那颗安全账）：正因这里⛔ 有闸可挂，默认档位⛔ 再是 `bypassPermissions`——
    // 有闸姿态直接把原生写面摘掉（这一轮它只能读），要放开得由用户明确写 `permissionMode:"bypassPermissions"`，
    // 那句放开照样上屏（下面 raw_cli 那一格按 posture 说真话）。
    let posture = agent_posture(&cfg.backend, &cfg);
    let raw_cli = matches!(cfg.backend, AgentBackend::Claude | AgentBackend::Aider);

    let (cmd, cmd_args, api_key_env): (String, Vec<String>, Option<String>) = match cfg.backend {
        AgentBackend::Mock => {
            let script = mock_script(&app).to_string_lossy().to_string();
            (
                node_bin(),
                vec![script, prompt.clone(), cwd.to_string_lossy().to_string()],
                None,
            )
        }
        AgentBackend::Aider => {
            let mut a = Vec::new();
            if let Some(m) = &cfg.model {
                a.push("--model".to_string());
                a.push(m.clone());
            }
            a.push("--yes-always".to_string());
            a.push("--no-auto-commits".to_string());
            a.push("--message".to_string());
            a.push(prompt.clone());
            (cfg.command.clone().unwrap_or_else(|| "aider".to_string()), a, None)
        }
        AgentBackend::Claude => {
            let mut a = vec![
                "-p".to_string(),
                prompt.clone(),
                "--output-format".to_string(),
                "stream-json".to_string(),
                "--permission-mode".to_string(),
                posture.mode.clone(),
            ];
            // 有闸姿态＝摘原生写面（一颗一个 token，`--disallowedTools` 收空格分隔的表）
            if posture.gated {
                a.push("--disallowedTools".to_string());
                for tool in NATIVE_WRITE_TOOLS {
                    a.push(tool.to_string());
                }
            }
            // R161：默认接自家 mcp 桥（47 颗有闸有账的工具）；VV_DISABLE_MCP=1 摘桥对比
            a.extend(claude_mcp_args(&app, &cwd));
            (
                cfg.command.clone().unwrap_or_else(|| "claude".to_string()),
                a,
                cfg.api_key.clone(),
            )
        }
    };

    // 一句上屏的真话（ChatPanel 现成渲染 `text` 事件，SPA 零改动）——**按姿态说**，⛔ 三档共用一句旧文案。
    // 旧那句说"改动不进门禁、也不落 .vv/audit"，而 R188 之后有闸姿态下它根本改不了文件：
    // 屏幕上留一句过期但"听起来更危险"的话，与留一句假安全一样是错的那一面。
    let posture_line: Option<String> = if !raw_cli {
        None
    } else if posture.gated {
        Some(if posture.unknown {
            format!(
                "⚠ permissionMode「{}」⛔ 在 Claude Code 认得的档位名单里（现读：{}）；本轮按 {} 起。已收窄原生写面（Edit／Write／NotebookEdit／Bash 一律拒绝）：agent 经桌面桥读写这个工程（注册表现读 {} 颗，见 sys.listTools；写面要在屏审批卡上有人点头）。",
                posture.requested,
                PERMISSION_MODES.join(" / "),
                posture.mode,
                crate::mcpserver::registry_len()
            )
        } else {
            format!("⚠ 桌面壳自带桥已就位（R163-C）：agent 经注册表 {} 颗看着这个工程（sys.listTools 现读清单；每枪进 .vv/audit 账，subject=agent）。写面三颗（fs.writeTextFile／host.copyToSandbox／host.setDocBindings）要在屏审批卡上有人点\"允许\"才动手——没人点头或 540s 超时＝拒（fail-closed）。原生写面本轮已收窄（Edit／Write／NotebookEdit／Bash 一律拒绝）。要免审批的放开得明确设 permissionMode=\"bypassPermissions\"（那句也照样上屏）。", crate::mcpserver::registry_len()).to_string()
        })
    } else {
        Some("⚠ 本轮 agent 放开在跑（claude＝bypassPermissions，aider＝--yes-always）：原生工具不做任何安全确认——它若用原生 Write/Bash 改文件，既不过桥的闸、也⛔ 进 .vv/audit 那本账（桥上的只读注册表照有账，但它⛔ 必经）。".to_string())
    };

    thread::spawn(move || {
        if let Some(line) = posture_line {
            let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": session_id.clone(),
                "type": "text",
                "text": line,
            }}));
        }
        let mut command = Command::new(&cmd);
        command
            .args(&cmd_args)
            .current_dir(&cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(key) = &api_key_env {
            command.env("ANTHROPIC_API_KEY", key);
        }

        match command.spawn() {
            Ok(mut child) => {
                let stdout = child.stdout.take();
                let stderr = child.stderr.take();
                let app2 = app.clone();
                let sid = session_id.clone();
                let mut done = false;

                if let Some(out) = stdout {
                    let reader = BufReader::new(out);
                    for line in reader.lines() {
                        let line = match line {
                            Ok(l) => l,
                            Err(_) => break,
                        };
                        let t = line.trim();
                        if t.is_empty() {
                            continue;
                        }
                        if let Ok(mut e) = serde_json::from_str::<Value>(t) {
                            if e.get("type").and_then(|v| v.as_str()) == Some("done") {
                                done = true;
                            }
                            if let Some(obj) = e.as_object_mut() {
                                obj.entry("sessionId").or_insert_with(|| Value::String(sid.clone()));
                            }
                            let _ = app2.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": e }));
                        }
                    }
                }

                if let Some(mut err) = stderr {
                    let mut s = String::new();
                    let _ = err.read_to_string(&mut s);
                    if !s.trim().is_empty() {
                        let _ = app2.emit(
                            "vvh-message",
                            json!({ "vvh": "push", "op": "agent", "event": { "sessionId": sid.clone(), "type": "text", "text": s } }),
                        );
                    }
                }

                let _ = child.wait();
                // 终态只发一次：子进程自己发了 done 就不再补；否则由 close 兜底。
                if !done {
                    let _ = app2.emit(
                        "vvh-message",
                        json!({ "vvh": "push", "op": "agent", "event": { "sessionId": sid, "type": "done", "exitCode": 0 } }),
                    );
                }
            }
            Err(e) => {
                let _ = app.emit(
                    "vvh-message",
                    json!({ "vvh": "push", "op": "agent", "event": { "sessionId": session_id, "type": "error", "message": format!("启动 agent 失败: {e}——请确认 PATH 里有 node/aider/claude（或用 VV_NODE 指定 node 绝对路径、config.command 覆盖命令）") } }),
                );
            }
        }
    });
}
