//! 桌面壳的调用账（R163-A 第一阶）：与扩展壳 apiAudit 同一本格式——
//! 同目录（`<工程根>/.vv/audit/trace-YYYY-MM-DD.jsonl`）、同名一天一档、同字段名集合
//! （ts/traceId/tool/ref/subject/channel/verdict/ms/argsDigest/configHash[/note]）。
//! 字段名漂移＝两侧账本不能并读，由 cargo 测试与 vitest 的键集合对账各钉一头。
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};

static SEQ: AtomicU64 = AtomicU64::new(0);

/// 8 位十六进制流水号：毫秒时戳 xor 进程内计数（扩展壳是随机 4 字节 hex——两壳只要求"同形状可 grep"，⛔ 要求同算法）。
pub fn trace_id() -> String {
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let n = SEQ.fetch_add(1, Ordering::Relaxed);
    format!("{:08x}", (ms ^ (n << 21)) & 0xFFFF_FFFF) // ⚠ 必须折进低 32 位：2026 年的毫秒数是 41 位，`{:08x}` 会吐出 11 个字符
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// UTC ISO 串与日期（扩展壳 toISOString 的 Rust 手写替身，⛔ 为此拉 chrono）。
fn now_iso() -> (String, String) {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    let t = secs.rem_euclid(86_400);
    (
        format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", y, m, d, t / 3600, (t % 3600) / 60, t % 60),
        format!("{:04}-{:02}-{:02}", y, m, d),
    )
}

/// 当日日期串（UTC）——sys.readAudit 那类"读今天这本账"的工具要知道档名。
pub fn today() -> String {
    now_iso().1
}

/// argsDigest：⛔ 记原值（整段正文可能大且涉密）——只记键名＋形状（与扩展壳同底线）。
/// 形状词表是 Rust 侧自己的（`str:3`/`arr`/`num`…）——两壳只钉**字段名**同一套（上方模块头），串形不钉。
fn vshape(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "bool",
        Value::Number(_) => "num",
        Value::String(_) => "str",
        Value::Array(_) => "arr",
        Value::Object(_) => "obj",
    }
}

pub fn digest_of(args: &Value) -> String {
    match args.as_object() {
        Some(map) => {
            let mut ks: Vec<&String> = map.keys().collect();
            ks.sort();
            let parts: Vec<String> = ks
                .iter()
                .map(|k| {
                    let v = &map[*k];
                    let shape = if let Some(s) = v.as_str() { format!("str:{}", s.len()) } else { vshape(v).to_string() };
                    format!("{k}={shape}")
                })
                .collect();
            parts.join(",")
        }
        None => vshape(args).to_string(),
    }
}

/// 落一行账。写失败只 stderr 留痕——账本⛔ 能把主通道炸掉（扩展壳同款底线）。
/// `subject`/`channel` 两颗随通道变（R163-B）：RPC/Doc 线＝desktop/ui，MCP 桥线＝agent/mcp——
/// 与扩展壳 R154 定案同维（subject 永远是身份，channel 才是入口；两壳账本并读靠这两颗）。
pub fn log(root: &Path, tool: &str, verdict: &str, ms: u128, trace: &str, args: &Value, note: Option<&str>, subject: &str, channel: &str) {
    let (ts, day) = now_iso();
    let line = json!({
        "ts": ts, "traceId": trace, "tool": tool, "ref": tool,
        "subject": subject, "channel": channel, "verdict": verdict,
        "ms": ms as f64 / 1000.0, "argsDigest": digest_of(args),
        "configHash": "", "note": note.unwrap_or(""),
    });
    let dir = root.join(".vv").join("audit");
    if fs::create_dir_all(&dir).is_err() {
        eprintln!("[vv-audit] 账目录建不出来，这行丢了: {line}");
        return;
    }
    let path = dir.join(format!("trace-{day}.jsonl"));
    match OpenOptions::new().create(true).append(true).open(&path) {
        Ok(mut f) => {
            let _ = writeln!(f, "{line}");
        }
        Err(e) => eprintln!("[vv-audit] 写不进 {}: {e}", path.display()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audit_line_has_the_same_field_names_as_the_extension_shell() {
        let root = std::env::temp_dir().join(format!("vv-audit-test-{}", trace_id()));
        let args = json!({ "path": "a.v", "content": "module a; endmodule" });
        log(&root, "writeTextFile", "approved", 1_500, "deadbeef", &args, Some("t"), "desktop", "ui");
        let day = now_iso().1;
        let raw = fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).expect("账行没落盘");
        let line: Value = serde_json::from_str(raw.lines().last().unwrap()).unwrap();
        for k in ["ts", "traceId", "tool", "ref", "subject", "channel", "verdict", "ms", "argsDigest", "configHash"] {
            assert!(line.get(k).is_some(), "字段 {k} 缺席（与扩展壳账本分家了）");
        }
        assert_eq!(line["subject"], "desktop");
        assert!(line["argsDigest"].as_str().unwrap().contains("path=str:3"));
        assert!(!line["argsDigest"].as_str().unwrap().contains("module"), "⛔ 原值进账");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn trace_ids_are_eight_hex_and_move() {
        let a = trace_id();
        let b = trace_id();
        assert!(a.len() == 8 && a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }
}
