//! p98：host.copyToSandbox 无 files 的 MCP 编译画布模式（桌面壳）。
//! 回执在 push 闭包内同步递送，避免真实等待 5s；显式 files 仍由既有 protocol 写手负责。

use super::*;
use serde_json::json;

fn call_with_ack(ack: Value) -> Result<(Value, bool), String> {
    compile_copy_to_sandbox_tool(&|id| {
        let mut msg = ack.clone();
        msg["id"] = json!(id);
        assert!(
            crate::canvas_ack::deliver(&msg),
            "p98 回执要配得上 push 前注册的等待者"
        );
    })
}

#[test]
fn p98_success_unwraps_only_the_real_written_paths() {
    let (value, carded) = call_with_ack(json!({
        "vvh": "res", "op": "canvasAck", "ok": true,
        "payload": { "written": ["top/top_sandbox.djs", "top/adder.djs"] }
    }))
    .expect("真实落盘回执要成功");
    assert_eq!(value, json!(["top/top_sandbox.djs", "top/adder.djs"]));
    assert!(!carded, "这颗契约不要求审批");
}

#[test]
fn p98_malformed_success_never_becomes_a_fake_landed_result() {
    for payload in [
        json!({}),
        json!({ "written": [] }),
        json!({ "written": ["top/top_sandbox.djs", 42] }),
        json!({ "written": [""] }),
    ] {
        let err = call_with_ack(json!({
            "vvh": "res", "op": "canvasAck", "ok": true, "payload": payload
        }))
        .expect_err("坏回执必须拒");
        assert!(
            err.starts_with("[API_HANDLER_ERROR]"),
            "错误码要诚实：{err}"
        );
        assert!(err.contains("written:string[]"), "要说出坏在哪：{err}");
    }
}

#[test]
fn p98_canvas_failures_keep_the_real_reason_and_message() {
    let no_circuit = call_with_ack(json!({
        "vvh": "res", "op": "canvasAck", "ok": false,
        "payload": { "reason": "no-compiled-circuit", "message": "先编译出电路，再复制到沙盒。" }
    }))
    .expect_err("未编译要拒");
    assert!(no_circuit.starts_with("[API_NOT_FOUND]"), "{no_circuit}");
    assert!(no_circuit.contains("先编译出电路"), "{no_circuit}");

    let copy_failed = call_with_ack(json!({
        "vvh": "res", "op": "canvasAck", "ok": false,
        "payload": { "reason": "copy-failed", "message": "partially written: top/top_sandbox.djs" }
    }))
    .expect_err("写失败要拒");
    assert!(
        copy_failed.starts_with("[API_HANDLER_ERROR]"),
        "{copy_failed}"
    );
    assert!(
        copy_failed.contains("partially written: top/top_sandbox.djs"),
        "{copy_failed}"
    );
}

#[test]
fn p98_registry_stays_single_ledger_with_the_existing_write_labels() {
    let cards: Vec<&DesktopTool> = DESKTOP_TOOLS
        .iter()
        .filter(|t| t.id == "host.copyToSandbox")
        .collect();
    assert_eq!(cards.len(), 1, "⛔ 另造第二颗编译转沙盒工具");
    let card = cards[0];
    assert_eq!(card.returns, "string[]");
    assert_eq!(card.perm, "file-write");
    assert_eq!(card.side_effects, "file-write");
    assert!(!card.requires_approval);
    let schema = (card.schema)();
    assert!(
        schema.get("description").is_none(),
        "registry 原 schema ⛔ 改（API 生成文档的正本）"
    );
    let published = published_schema("host.copyToSandbox", schema);
    assert_eq!(published["description"], json!("MCP mode: omit files to copy the current compile canvas main graph and all subparts; explicit files (including []) writes the caller-supplied batch."));
    assert!(
        published["properties"].get("canvas").is_none(),
        "无 files 模式固定点名 compile，⛔ 新增 typed 参数破坏既有 schema 名册"
    );
}

#[test]
fn p98_dispatch_selects_canvas_mode_only_when_files_is_absent() {
    let src = include_str!("mcpserver.rs");
    assert!(
        src.contains("if args.get(\"files\").is_none()"),
        "显式 files（含 []）必须继续走原写手"
    );
    assert!(
        src.contains("\"cmd\": \"copyToSandbox\""),
        "MCP 要发既有 CanvasCommand 协议"
    );
    assert!(
        src.contains("\"args\": { \"canvas\": \"compile\" }"),
        "只能点名编译画布"
    );
    assert!(
        src.contains("crate::protocol::copy_to_sandbox(&self.app, &state, args.clone())"),
        "原写手仍在"
    );
}
