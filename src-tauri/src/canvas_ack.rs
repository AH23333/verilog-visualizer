//! R502 A1：画布回执等待表（桌面壳）——sim.* 六颗的回程路。
//!
//! 路线：`TauriHost::write_tool` 的 sim.* 六臂 → `sim_push_tool` 同芯校验 →
//! ① `register(id)`（push **之前**——回执比注册先到＝永远等不到，那颗竞态在这颗表上闭合）
//! → ② 宿主 `emit` 出 `{vvh:'push', op:'canvasCmd', cmd, id, args}`（画布两侧
//! `parseCanvasPush` 只认这形状）→ ③ 画布执行完走 `acquireVsCodeApi().postMessage`
//! （桌面垫片＝`invoke('vvh_request')`）回 `{vvh:'res', op:'canvasAck', id, ok, payload}`
//! → ④ `protocol::route` 分进 `Route::CanvasAck` → 本表 `deliver` 按 id 配对唤醒等待者
//! → ⑤ `sim_push_tool` 拿到回执回包；到帽没等到＝TOOL_TIMEOUT（⛔ 永久挂骗调用方——
//! 扩展壳 `extension/src/canvasAck.ts` 同构，帽两壳同数由 tauriMirror ①-e11 钉）。
//!
//! 与 user_tools 的 vm 沙箱不同：等待者是 mcp 桥的 serve_conn 线程（阻塞式一问一答），
//! 所以这张表用 mpsc（每颗等待者一颗信道）而不是回调——线程醒来拿到的是完整 ack 回执本体。

use serde_json::Value;
use std::collections::HashMap;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, OnceLock};

/// 画布回执帽（毫秒）——扩展壳 `extension/src/canvasAck.ts::ACK_TIMEOUT_MS` 同数
/// （tauriMirror ①-e11 钉两壳同数；`sim_push_tool` 的 TOOL_TIMEOUT 拒单吃它）。
pub const CANVAS_ACK_TIMEOUT_MS: u64 = 5000;

/// UI-111：`host.copyToSandbox` 的画布模式要先等编译出图（画布预算 25s）再收集/写盘，
/// 5s 帽必然先判超时、而后台仍在写。此工具单独吃更长的端到端帽；两壳同数。
pub const COPY_ACK_TIMEOUT_MS: u64 = 30000;

/// 等待表：id → 递送端。递送一次即销账（mpsc 信道天然一次性——第二发递送在 `remove` 后
/// 拿不到 Sender＝静默丢，⛔ 回执双花）。
fn waiters() -> &'static Mutex<HashMap<String, Sender<Value>>> {
    static W: OnceLock<Mutex<HashMap<String, Sender<Value>>>> = OnceLock::new();
    W.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 一次画布等待（`register` 的回执——push 之前先 `register`，push 之后 `wait`）。
pub struct CanvasWait {
    id: String,
    rx: Receiver<Value>,
}

/// 等待侧开桌。⚠ 调用次序是这颗表的正确性本体：`register` → push → `wait`——
/// 先 push 后 register 的话，回执在注册前到达＝deliver 配不到对＝白等一颗帽。
pub fn register(id: &str) -> CanvasWait {
    let (tx, rx) = channel();
    waiters().lock().unwrap().insert(id.to_string(), tx);
    CanvasWait {
        id: id.to_string(),
        rx,
    }
}

impl CanvasWait {
    /// 等到回执＝Some(回执本体)；到帽没等到＝None（调用方拒 TOOL_TIMEOUT）。
    pub fn wait(&self) -> Option<Value> {
        self.wait_ms(CANVAS_ACK_TIMEOUT_MS)
    }
    /// UI-111：长任务（copyToSandbox 含编译等待）专用帽。
    pub fn wait_long(&self) -> Option<Value> {
        self.wait_ms(COPY_ACK_TIMEOUT_MS)
    }
    /// `wait` 的参数化内芯（帽仍吃 `CANVAS_ACK_TIMEOUT_MS`；这颗口只给本档测试用——
    /// 生产路径 ⛔ 折回字面量）。超时销账在这颗内芯里做＝**任何一条等帽的路**都 reap
    /// （⛔ 留僵尸等待者：迟到的 deliver 会把它配走——下一轮同 id 的 register 先被
    /// 旧条目挤占，等的人永远等不到）。
    fn wait_ms(&self, ms: u64) -> Option<Value> {
        let got = self
            .rx
            .recv_timeout(std::time::Duration::from_millis(ms))
            .ok();
        if got.is_none() {
            waiters().lock().unwrap().remove(&self.id);
        }
        got
    }
}

/// 递送侧：只认 `vvh:'res'＋op:'canvasAck'＋非空 string id`（`protocol::route` 的
/// `Route::CanvasAck` 臂只递 vvh='res' 的信封，op/id 两道在此自滤——别家 res 回包
/// （RPC 应答走各自的等待者）⛔ 误吞）。无等待者＝静默丢（false，⛔ throw——
/// 画布迟到/重复回执是正常噪声）。
pub fn deliver(msg: &Value) -> bool {
    if msg.get("vvh").and_then(|v| v.as_str()) != Some("res") {
        return false;
    }
    if msg.get("op").and_then(|v| v.as_str()) != Some("canvasAck") {
        return false;
    }
    let id = match msg.get("id").and_then(|v| v.as_str()) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => return false, // 未点名的自报 ack：配不了对，静默丢
    };
    match waiters().lock().unwrap().remove(&id) {
        Some(tx) => tx.send(msg.clone()).is_ok(),
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// 配对主干：register → deliver → wait 拿到回执本体。
    #[test]
    fn deliver_pairs_the_registered_waiter() {
        let w = register("ack-a1");
        assert!(
            deliver(
                &json!({ "vvh": "res", "op": "canvasAck", "id": "ack-a1", "ok": true, "payload": {} })
            ),
            "合法回执要配得上"
        );
        let got = w.wait_ms(1_000).expect("配对后的 wait 立刻醒");
        assert_eq!(got["ok"], json!(true), "回执本体原样到（含 ok）");
        assert_eq!(got["id"], json!("ack-a1"));
    }

    /// 递送只认三件套：vvh=res＋op=canvasAck＋非空 string id——别家消息⛔ 误吞等待者。
    #[test]
    fn deliver_filters_foreign_envelopes() {
        let w = register("ack-a2");
        for bad in [
            json!({ "vvh": "req", "op": "canvasAck", "id": "ack-a2", "ok": true }),
            json!({ "vvh": "res", "op": "canvasAck", "ok": true }),
            json!({ "vvh": "res", "op": "canvasAck", "id": "", "ok": true }),
            json!({ "vvh": "res", "op": "canvasAck", "id": 42, "ok": true }),
            json!({ "vvh": "res", "op": "别的", "id": "ack-a2", "ok": true }),
        ] {
            assert!(!deliver(&bad), "这发要被滤掉：{bad}");
        }
        // 上面任何一发若误吞了等待者，这发真回执就只能拿到 false——配对性由这发反证。
        assert!(deliver(
            &json!({ "vvh": "res", "op": "canvasAck", "id": "ack-a2", "ok": false, "payload": { "reason": "不支持" } })
        ));
        let got = w.wait_ms(1_000).expect("等待者还活着");
        assert_eq!(got["ok"], json!(false), "诚实拒的回执也要原样到");
    }

    /// 超时：到帽没人回＝None＋销账（迟到回执再递＝false，⛔ 僵尸复配）。
    #[test]
    fn timeout_returns_none_and_reaps_the_stale_waiter() {
        let w = register("ack-a3");
        assert!(w.wait_ms(20).is_none(), "没人递＝到帽 None（⛔ 永久挂）");
        assert!(
            !deliver(&json!({ "vvh": "res", "op": "canvasAck", "id": "ack-a3", "ok": true })),
            "帽后销账＝迟到回执静默丢"
        );
        // 销账后同 id 重新开桌能配上（旧条目没占位）。
        let w2 = register("ack-a3");
        assert!(deliver(
            &json!({ "vvh": "res", "op": "canvasAck", "id": "ack-a3", "ok": true })
        ));
        assert!(w2.wait_ms(1_000).is_some());
    }

    /// 无等待者＝静默丢（画布自发的、迟到的回执都是正常噪声——⛔ throw）。
    #[test]
    fn deliver_without_waiter_drops_silently() {
        assert!(!deliver(
            &json!({ "vvh": "res", "op": "canvasAck", "id": "没人在等", "ok": true })
        ));
    }
}
