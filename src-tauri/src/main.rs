#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent;
mod approval;
mod audit;
mod gates;
mod mcpserver;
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
    /// 桌面壳单窗口：此刻由 `doc.html` 编辑的那份文档的根相对名（`/` 分隔）。
    /// `openDoc`/`newDoc` 写它，`{vvh:'doc',op:'edit'}` 靠它才知道该落到哪颗文件——
    /// ⛔ 让"编辑"这条线没有主人（R161 的坏形状：doc 信封被当成未知 RPC 丢掉，改完即丢）。
    open_doc: Mutex<Option<String>>,
}

fn main() {
    let project_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));

    tauri::Builder::default()
        .manage(AppState {
            project_dir: Mutex::new(project_dir),
            open_doc: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![protocol::vvh_request])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
