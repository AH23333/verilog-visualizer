#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent;
mod protocol;

use std::path::PathBuf;
use std::sync::Mutex;

/**
 * Tauri 桌面壳的入口（对应 VS Code 扩展壳的 `extension/`）。
 *
 * 设计要点（与 `docs/TAURI_PORT_PLAN.md` P2 一致）：
 *  - SPA 几乎零改动：前端 `index.html` 注入垫片，把 `acquireVsCodeApi().postMessage(...)`
 *    路由到 Rust 的 `vvh_request` 命令；Rust 把回包 / 推送经 `vvh-message` 事件派发回 window message。
 *  - 本文件只搭骨架 + 持有「工程目录」状态；真正的协议实现在 `protocol.rs`，agent 在 `agent.rs`。
 *  - 工程目录默认＝进程启动时的 cwd（即你运行 `pnpm app` 的那个目录）。后续可加「选择文件夹」对话框扩展。
 */
struct AppState {
    project_dir: Mutex<PathBuf>,
}

fn main() {
    let project_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));

    tauri::Builder::default()
        .manage(AppState {
            project_dir: Mutex::new(project_dir),
        })
        .invoke_handler(tauri::generate_handler![protocol::vvh_request])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
