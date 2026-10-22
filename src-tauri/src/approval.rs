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

use crate::audit;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::mpsc::{Receiver, Sender};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

/// 生产帽（秒）。测试走 `request_blocking` 自带短帽。
pub const APPROVAL_TIMEOUT: Duration = Duration::from_secs(540);

// HashMap::new ⛔ const（要分配器）——LazyLock 首用建表（编译器提示的正解）。
static PENDING: LazyLock<Mutex<HashMap<String, Sender<bool>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// 上屏并等结论（阻塞当前线程）。`notify` 收到完整事件体（approvalId/tool/detail）——
/// 生产传"emit 到全窗"的闭包，测试传记录/触发回执的闭包。超时＝false（拒）。
pub fn request_blocking(tool: &str, detail: &str, timeout: Duration, notify: &dyn Fn(&Value)) -> bool {
    let id = audit::trace_id();
    let (tx, rx): (Sender<bool>, Receiver<bool>) = std::sync::mpsc::channel();
    if let Ok(mut m) = PENDING.lock() {
        m.insert(id.clone(), tx);
    }
    notify(&json!({ "approvalId": id, "tool": tool, "detail": detail }));
    let decision = match rx.recv_timeout(timeout) {
        Ok(approved) => Some(approved),
        Err(_) => None, // Timeout/Disconnected＝没人结算这颗
    };
    // 人答过＝resolve 已摘；超时/断流＝这里收尸，防 PENDING 攒僵尸（迟到的回执会吃 NOT_FOUND，正确）。
    if let Ok(mut m) = PENDING.lock() {
        m.remove(&id);
    }
    decision.unwrap_or(false)
}

/// 生产入口：经 tauri emit 把审批请求发到**全部窗**（agent 那轮从哪颗窗发起⛔ 赌——
/// ChatPanel 关了也要看得见；全窗都弹＝总有人看见，⛔ 定位"发起窗"是第三份状态）。
pub fn request(app: &tauri::AppHandle, tool: &str, detail: &str) -> bool {
    use tauri::Emitter;
    request_blocking(tool, detail, APPROVAL_TIMEOUT, &|event| {
        let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "approval", "event": event }));
    })
}

/// 第 18 颗 RPC 的实现：人点"允许/拒绝"后把结论送回。摘到＝结算成功；摘不到＝已超时/已答过。
pub fn resolve(id: &str, approved: bool) -> bool {
    match PENDING.lock() {
        Ok(mut m) => match m.remove(id) {
            Some(tx) => tx.send(approved).is_ok(),
            None => false,
        },
        Err(_) => false,
    }
}

/// 在途几颗（sys.getStatus 那族/status 指示用；#110 的数据源之一）。
pub fn pending_count() -> usize {
    PENDING.lock().map(|m| m.len()).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    #[test]
    fn resolve_unblocks_the_request_with_yes() {
        // 人答"允许"：request_blocking 该拿到 true，事件体三键在场（SPA 卡吃它们）。
        // id 经 notify 闭包交回主线程——⛔ 扫共享 PENDING 表（cargo 并行测试会互抢对家的颗）。
        let seen = std::sync::Arc::new(Mutex::new(Vec::<Value>::new()));
        let s = seen.clone();
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let h = thread::spawn(move || request_blocking("fs.writeTextFile", "写入 top.v，42 字节", Duration::from_secs(5), &move |ev| {
            idtx.send(ev["approvalId"].as_str().unwrap().to_string()).unwrap();
            s.lock().unwrap().push(ev.clone());
        }));
        let id = idrx.recv_timeout(Duration::from_secs(5)).expect("notify 没把事件交出来");
        assert!(resolve(&id, true), "在途颗该摘得中");
        assert!(h.join().unwrap(), "人点头＝放行");
        let ev = &seen.lock().unwrap()[0];
        assert_eq!(ev["tool"], json!("fs.writeTextFile"));
        assert_eq!(ev["approvalId"].as_str().unwrap().len(), 8, "approvalId＝账上那行的 traceId 同形");
    }

    #[test]
    fn denial_and_timeout_are_both_refusals() {
        let (idtx, idrx) = std::sync::mpsc::channel::<String>();
        let h = thread::spawn(move || request_blocking("host.copyToSandbox", "复制 2 颗 .djs 进沙盒", Duration::from_secs(5), &move |ev| {
            let _ = idtx.send(ev["approvalId"].as_str().unwrap().to_string());
        }));
        let id = idrx.recv_timeout(Duration::from_secs(5)).expect("notify 没交事件");
        assert!(resolve(&id, false), "人答拒绝也是结算");
        assert!(!h.join().unwrap(), "人摇头＝拒");
        // 超时＝没人结算＝fail-closed 拒（短帽测试口，生产 540s）
        let t0 = std::time::Instant::now();
        let quiet = request_blocking("fs.writeTextFile", "没人会看见这颗", Duration::from_millis(150), &|_| {});
        assert!(!quiet, "超时必须读成拒，⛔ 读成默认放行");
        assert!(t0.elapsed() >= Duration::from_millis(150));
    }

    #[test]
    fn late_or_unknown_resolve_is_not_found() {
        assert!(!resolve("deadbeef", true), "没这颗在途＝摘不到（SPA 迟到的点击＝NOT_FOUND 真话）");
    }
}
