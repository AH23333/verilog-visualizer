//! #13 P3-e：user.* 自建工具机制的**桌面镜像**（正本＝`shared/userTools.ts`＋`extension/src/userTools.ts`；
//! 成对夹具＝`shared/userToolsFixtures.json`，vitest 与 cargo 同吃——改一边不改另一边＝那一边当场红）。
//!
//! 沙箱＝rquickjs（QuickJS，用户拍板 A 路：钉 0.8.1、⛔ 手搓）：内存帽 64MB＋栈帽 1MB＋中断器
//! （指令计数超阈**或** wall-clock 超 5s 即杀——中断器逐拍问，两个帽同一颗）＋输出 64KB 帽。
//! 禁词扫描是闸、QuickJS 里本来就没有 require/process/fetch/globalThis 绑定是墙（§3 双保险，两壳同口径）。
//!
//! 落盘约定（与扩展壳逐字同）：`<root>/.vv/tools/<name>/<version>/{tool.mjs,tool.json}`＋`<name>/current`
//! （纯文本一行＝当前版本号）；目录即版本史、回滚只动 current、卸载删 <name>/ 整目录（.vv/tools 空目录保留）。
//! 桌面「会话级」＝进程级（ephemeral:true＝只进内存册，⛔ 落盘）。

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

/// 输出帽（§3：>64KB＝TOO_LARGE，与扩展壳 `USER_TOOL_OUT_CAP` 同值）。
pub const USER_TOOL_OUT_CAP: usize = 65536;
/// 沙箱 wall-clock 帽（§3：5s，与扩展壳 `USER_TOOL_TIMEOUT_MS` 同值）。
pub const USER_TOOL_TIMEOUT_MS: u64 = 5000;
/// 中断器的指令计数帽（无单位语义——「转了多少拍」；与 wall 帽并联，谁先到谁杀）。
const INTERRUPT_TICKS: u64 = 10_000;

/// selfTest 的内置最小黄金图（manifest.selfTest.input.graph 缺席时吃——与扩展壳 `SELFTEST_MINI_GRAPH` 逐字同形）。
pub fn selftest_mini_graph() -> Value {
    json!({
        "cells": [
            { "id": "in_a", "type": "Input", "bits": 1, "net": "a", "ports": [{ "name": "out", "dir": "out", "bits": 1 }] },
            { "id": "out_o", "type": "Output", "bits": 1, "net": "o", "ports": [{ "name": "in", "dir": "in", "bits": 1 }] }
        ],
        "nets": [{ "name": "a", "bits": 1, "members": [{ "cell": "in_a", "port": "out" }, { "cell": "out_o", "port": "in" }], "drivers": [{ "cell": "in_a", "port": "out" }] }]
    })
}

// ────────────────────────────── 拒单码（与 TS 两族同码） ──────────────────────────────

/// 一颗拒单/故障：code 收窄成机制词表（与 TS 的 UserToolReject/UserToolFault 两族并集同）。
#[derive(Debug)]
pub struct UserToolErr {
    pub code: &'static str,
    pub message: String,
}
impl UserToolErr {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        UserToolErr {
            code,
            message: message.into(),
        }
    }
}
impl std::fmt::Display for UserToolErr {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}
impl std::error::Error for UserToolErr {}

// ────────────────────────────── manifest 校验／禁词扫描／形状判据（判定件镜像） ──────────────────────────────

const MANIFEST_KEYS: [&str; 8] = [
    "name",
    "title",
    "description",
    "version",
    "inputSchema",
    "returns",
    "perm",
    "selfTest",
];
const RESERVED_PREFIXES: [&str; 10] = [
    "sys.",
    "fs.",
    "host.",
    "compile.",
    "graph.",
    "res.",
    "bindings.",
    "circuits.",
    "project.",
    "user.",
];

fn forbidden_re() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| regex::Regex::new(r"\b(require|import|process|fetch|globalThis|eval|child_process|execSync|__proto__)\b|Function\s*\(|\.constructor\b|constructor\s*\[").expect("禁词正则编不过"))
}
fn name_re() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| regex::Regex::new(r"^[a-z][a-z0-9]{0,31}$").expect("name 正则编不过"))
}
fn version_re() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(r"^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")
            .expect("semver 正则编不过")
    })
}

pub struct Manifest {
    pub name: String,
    pub title: String,
    pub version: String,
    pub input_schema: Value,
    pub returns: String,
    pub self_test_input: Value,
    pub self_test_expect: Value,
}

/// manifest 校验（拒＝UserToolErr SCHEMA_INVALID；拒序与人话关键片段与 TS `validateManifest` 逐条同）。
pub fn validate_manifest(m: &Value, builtin_ids: &[String]) -> Result<Manifest, UserToolErr> {
    let bad = |msg: String| -> UserToolErr { UserToolErr::new("SCHEMA_INVALID", msg) };
    let o = m
        .as_object()
        .ok_or_else(|| bad("manifest 要是一颗对象（tool.json 的内容）".to_string()))?;
    for k in o.keys() {
        if !MANIFEST_KEYS.contains(&k.as_str()) {
            return Err(bad(format!(
                "manifest 里「{k}」是词表外键（只认 {}）",
                MANIFEST_KEYS.join("/")
            )));
        }
    }
    for req in [
        "name",
        "title",
        "version",
        "inputSchema",
        "returns",
        "selfTest",
    ] {
        if o.get(req).is_none() {
            return Err(bad(format!(
                "manifest 缺「{req}」（必填六颗：name/title/version/inputSchema/returns/selfTest）"
            )));
        }
    }
    let name = o
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if name.starts_with("user.") {
        return Err(bad(format!(
            "name 写裸名（「user.」前缀由注册处拼——「{name}」＝双写）"
        )));
    }
    // 撞内置/在册先判（大小写归一——「Graph.Read」要吃的是撞名拒而不是形状拒）；形状拒在后
    let lower = name.to_lowercase();
    if builtin_ids
        .iter()
        .any(|id| id.to_lowercase() == lower || id.to_lowercase() == format!("user.{lower}"))
    {
        return Err(bad(format!(
            "name「{name}」撞内置/在册工具（不区分大小写）——自建工具的硬前缀是 user."
        )));
    }
    // R482 §7-2：与 TS 正本对称——保留前缀排在形状闸之前、吃完整带点前缀（sys. 而非 sys）。
    // 旧形 trim_end_matches('.') 去点后误拒 resume/systolic/hostmap/graphexpr/graphite 等合法裸名，
    // 而带点全名又先被形状闸拒 ⇒ 同时是「误拒」与「死码」。夹具 userToolsFixtures.json 两壳同吃。
    if RESERVED_PREFIXES.iter().any(|p| name.starts_with(p)) {
        return Err(bad(format!(
            "name「{name}」撞保留前缀（{}）",
            RESERVED_PREFIXES.join(" ")
        )));
    }
    if !name_re().is_match(&name) {
        return Err(bad(format!(
            "name「{name}」不合 ^[a-z][a-z0-9]{{0,31}}$（小写字母开头，小写＋数字，≤32）"
        )));
    }
    let title = o
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if title.is_empty() || title.chars().count() > 60 {
        return Err(bad("title 必填且 ≤60 字".to_string()));
    }
    if let Some(d) = o.get("description") {
        if d.as_str().map(|s| s.chars().count() > 500).unwrap_or(false) {
            return Err(bad("description ≤500 字".to_string()));
        }
    }
    let version = o
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if !version_re().is_match(&version) {
        return Err(bad(format!(
            "version「{version}」要 semver 三段（如 v1.0.0）"
        )));
    }
    let input_schema = o.get("inputSchema").cloned().unwrap_or(Value::Null);
    if !input_schema.is_object() {
        return Err(bad("inputSchema 要是一颗对象（JSON Schema）".to_string()));
    }
    let returns = o
        .get("returns")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if returns.is_empty() || returns.chars().count() > 300 {
        return Err(bad("returns 必填且 ≤300 字（一句话说清回什么）".to_string()));
    }
    if let Some(p) = o.get("perm") {
        if p.as_str() != Some("read") {
            return Err(bad(format!(
                "perm 只许 \"read\"（自建工具永远没有写面）——现读 {}",
                p
            )));
        }
    }
    let st = o.get("selfTest").cloned().unwrap_or(Value::Null);
    let sto = st
        .as_object()
        .ok_or_else(|| bad("selfTest 要是一颗对象 {input, expectShape}".to_string()))?;
    if sto.get("input").is_none() || sto.get("expectShape").is_none() {
        return Err(bad(
            "selfTest 缺键（要 input 与 expectShape 两颗）".to_string()
        ));
    }
    if !sto["input"].is_object() {
        return Err(bad("selfTest.input 要是一颗对象".to_string()));
    }
    if !sto["expectShape"].is_object() {
        return Err(bad(
            "selfTest.expectShape 要是一颗对象（形状样例：逐键存在＋类型相等即过，值不比）"
                .to_string(),
        ));
    }
    Ok(Manifest {
        name,
        title,
        version,
        input_schema,
        returns,
        self_test_input: sto["input"].clone(),
        self_test_expect: sto["expectShape"].clone(),
    })
}

/// 脚本禁词扫描（命中＝FORBIDDEN_TOKEN 带命中词；与 TS `scanForbidden` 同一颗正则）。
pub fn scan_forbidden(script: &str) -> Result<(), UserToolErr> {
    if let Some(m) = forbidden_re().find(script) {
        return Err(UserToolErr::new("FORBIDDEN_TOKEN", format!("脚本命中禁词「{}」——沙箱里本来就没有这些绑定（扫描是闸、无绑定是墙；要 IO/进程能力的分析请走内置工具）", m.as_str().trim())));
    }
    Ok(())
}

/// 值的类型族（returnsShape 同词表；JSON 值域没有 undefined/function⇒⛔ 'other' 那一支）。
fn family_of(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
        Value::String(_) => "string",
        Value::Number(_) => "number",
        Value::Bool(_) => "boolean",
    }
}

/// selfTest 的形状判据（逐键存在＋类型相等即过，**值不比**；object 递归、array 比首元素，空数组样例＝只吃类型）。
/// 返回缺的那颗键的点路径（全合＝None）。
pub fn shape_match(expect: &Value, actual: &Value, path: &str) -> Option<String> {
    if family_of(expect) != family_of(actual) {
        return Some(if path.is_empty() {
            "(根)".to_string()
        } else {
            path.to_string()
        });
    }
    if let Value::Object(eo) = expect {
        let ao = actual.as_object().cloned().unwrap_or_default();
        for (k, v) in eo {
            let sub_path = if path.is_empty() {
                k.clone()
            } else {
                format!("{path}.{k}")
            };
            if let Some(sub) = shape_match(v, ao.get(k).unwrap_or(&Value::Null), &sub_path) {
                return Some(sub);
            }
        }
    } else if let Value::Array(ea) = expect {
        let aa = actual.as_array().cloned().unwrap_or_default();
        if !ea.is_empty() && !aa.is_empty() {
            return shape_match(&ea[0], &aa[0], &format!("{path}[0]"));
        }
    }
    None
}

// ────────────────────────────── 注册表（进程级＝桌面「会话级」） ──────────────────────────────

#[derive(Clone, Debug)]
pub struct UserToolEntry {
    pub name: String, // 裸名
    pub title: String,
    pub version: String,
    pub script: String,
    pub sha256: String,
    pub installed_at: String,
    pub manifest: Value, // 归一后的 manifest（inputSchema 给 runTool 的 params 判据吃）
    pub source: &'static str, // 'session' | 'project'
    pub versions: Vec<String>,
}

static REGISTRY: OnceLock<Mutex<HashMap<String, UserToolEntry>>> = OnceLock::new();
fn reg() -> &'static Mutex<HashMap<String, UserToolEntry>> {
    REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 名册查（user.<name>／裸名都认；查无＝None）。
pub fn lookup_user_tool(tool: &str) -> Option<UserToolEntry> {
    let bare = tool.strip_prefix("user.").unwrap_or(tool);
    reg().lock().unwrap().get(bare).cloned()
}

/// 名册读数（user.listTools 的回包料／sys.listTools 的 userRegistry 段同吃这份）。
pub fn list_user_tools() -> Vec<Value> {
    reg()
        .lock()
        .unwrap()
        .values()
        .map(|e| {
            json!({
                "name": format!("user.{}", e.name), "title": e.title, "version": e.version,
                "versions": e.versions, "installedAt": e.installed_at, "source": e.source,
                "scriptSha256": e.sha256, "origin": "user",
            })
        })
        .collect()
}

/// sha256 hex（脚本指纹＝install/run/审批卡/审计 note 同一家）。
pub fn sha256_hex(text: &str) -> String {
    sha256_hex_bytes(text.as_bytes())
}

/// sha256 hex（字节版——.djs 的图指纹吃原字节，⛔ 过 lossy 文本那一道）。
pub fn sha256_hex_bytes(bytes: &[u8]) -> String {
    use sha2::Digest;
    let mut h = sha2::Sha256::new();
    h.update(bytes);
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// djb2（与扩展壳 toolsDomain 那颗逐拍同：UTF-16 码元逐颗、h*33+code、u32 截断、hex 无填充）。
fn djb2(s: &str) -> String {
    let mut h: u32 = 5381;
    for u in s.encode_utf16() {
        h = h.wrapping_mul(33).wrapping_add(u as u32);
    }
    format!("{h:x}")
}

// ────────────────────────────── 沙箱（rquickjs） ──────────────────────────────

/// 剥 `export function run`（⛔ 其它 export 形——与扩展壳 peelRun 同判据）。
fn peel_run(script: &str) -> Result<String, UserToolErr> {
    if !regex::Regex::new(r"\bexport\s+function\s+run\s*\(")
        .unwrap()
        .is_match(script)
    {
        return Err(UserToolErr::new(
            "SCHEMA_INVALID",
            "脚本要有 `export function run(input, api)` 一颗（沙箱只认这颗入口）",
        ));
    }
    Ok(regex::Regex::new(r"\bexport\s+function\s+run\b")
        .unwrap()
        .replace(script, "function run")
        .into_owned())
}

/// 沙箱真跑（同步语义）：rquickjs Runtime 一枪一颗；内存帽/栈帽挂上；中断器＝指令计数帽∨wall 5s；
/// run 返回 thenable＝USER_TOOL_FAULT；输出 JSON.stringify 后 64KB 帽。
/// ⚠ 加载与调用同一颗 ctx 同一组帽——中断器挂在 Runtime 上，两段 eval 都被问到（扩展壳那颗
///   「vm timeout 只管那一次求值」的坑在这台引擎上构造性没有，但判据形状两壳对齐）。
pub fn sandbox_run(script: &str, input: &Value) -> Result<Value, UserToolErr> {
    let rt = rquickjs::Runtime::new()
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("沙箱起不来：{e}")))?;
    rt.set_memory_limit(64 * 1024 * 1024);
    rt.set_max_stack_size(1024 * 1024);
    let t0 = Instant::now();
    let ticks = Arc::new(AtomicU64::new(0));
    let t2 = ticks.clone();
    rt.set_interrupt_handler(Some(Box::new(move || {
        t2.fetch_add(1, Ordering::Relaxed) > INTERRUPT_TICKS
            || t0.elapsed().as_millis() as u64 > USER_TOOL_TIMEOUT_MS
    })));
    let ctx = rquickjs::Context::full(&rt)
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("沙箱上下文起不来：{e}")))?;
    let peeled = peel_run(script)?;
    let input_text = serde_json::to_string(input)
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("input 折不出 JSON：{e}")))?;
    let out_text: Result<String, rquickjs::Error> = ctx.with(|ctx| -> Result<String, rquickjs::Error> {
        let globals = ctx.globals();
        let input_js = rquickjs::String::from_str(ctx.clone(), &input_text)?;
        globals.set("__vvInputJson", input_js)?;
        let hash_fn = rquickjs::Function::new(ctx.clone(), |s: String| djb2(&s))?;
        globals.set("__vvHash", hash_fn)?;
        // 装配：input/api 落全局（QuickJS 的 globalThis＝引擎自己的，⛔ 宿主对象进沙箱）
        ctx.eval::<(), String>(
            "globalThis.input = JSON.parse(__vvInputJson); globalThis.api = { hash: __vvHash };".to_string(),
        )?;
        // 加载：peeled 脚本里 `function run` 声明落进全局
        ctx.eval::<(), String>(peeled.clone())?;
        // 调用＋thenable 拒＋输出 JSON 化（同一颗 eval wrapper——中断器全程在岗）
        ctx.eval::<String, String>(
            "(function(){ if (typeof run !== 'function') { throw new Error('__vv_norun'); } var out = run(input, api); if (out && typeof out.then === 'function') { throw new Error('__vv_thenable'); } return JSON.stringify(out === undefined ? null : out); })()".to_string(),
        )
    });
    let text = match out_text {
        Ok(t) => t,
        Err(e) => {
            // 被杀（计数/墙钟帽）⇒ TOOL_TIMEOUT；thenable／norun／其它炸 ⇒ USER_TOOL_FAULT（各码各义）
            let killed = ticks.load(Ordering::Relaxed) > INTERRUPT_TICKS
                || t0.elapsed().as_millis() as u64 > USER_TOOL_TIMEOUT_MS;
            if killed {
                return Err(UserToolErr::new(
                    "TOOL_TIMEOUT",
                    format!("脚本跑超 {USER_TOOL_TIMEOUT_MS}ms 帽（沙箱同一颗闸）"),
                ));
            }
            let msg = e.to_string();
            if msg.contains("__vv_thenable") {
                return Err(UserToolErr::new(
                    "USER_TOOL_FAULT",
                    "run 返回了 Promise/thenable——沙箱是同步语义（没有 await 的那条时间线）"
                        .to_string(),
                ));
            }
            if msg.contains("__vv_norun") {
                return Err(UserToolErr::new(
                    "USER_TOOL_FAULT",
                    "run 不是函数（export function run(input, api) 一颗）".to_string(),
                ));
            }
            return Err(UserToolErr::new(
                "USER_TOOL_FAULT",
                format!("脚本跑炸：{}", msg.chars().take(160).collect::<String>()),
            ));
        }
    };
    if text.len() > USER_TOOL_OUT_CAP {
        return Err(UserToolErr::new(
            "TOO_LARGE",
            format!("输出 {}B 超 64KB 帽——收窄再交", text.len()),
        ));
    }
    serde_json::from_str(&text).map_err(|e| {
        UserToolErr::new(
            "USER_TOOL_FAULT",
            format!("输出不可 JSON 化（环/函数/BigInt）：{e}"),
        )
    })
}

// ────────────────────────────── 安装／装载／回滚／卸载 ──────────────────────────────

/// selfTest 真跑＋形状判据（§6；两条安装后路同一颗主人）。
fn run_self_test(script: &str, manifest: &Manifest) -> Result<(), UserToolErr> {
    let graph = manifest
        .self_test_input
        .get("graph")
        .cloned()
        .unwrap_or_else(selftest_mini_graph);
    let params = manifest
        .self_test_input
        .get("params")
        .cloned()
        .unwrap_or(Value::Null);
    match sandbox_run(script, &json!({ "graph": graph, "params": params })) {
        Ok(out) => {
            if let Some(miss) = shape_match(&manifest.self_test_expect, &out, "") {
                return Err(UserToolErr::new("SELFTEST_FAILED", format!("selfTest 的形状样例对不上：键「{miss}」缺席或类型不合——改脚本或 expectShape 后重装")));
            }
            Ok(())
        }
        Err(e) if e.code == "TOOL_TIMEOUT" => Err(UserToolErr::new(
            "SELFTEST_FAILED",
            format!("selfTest 跑超时（>{USER_TOOL_TIMEOUT_MS}ms）——改脚本或 expectShape 后重装"),
        )),
        Err(e) if e.code == "USER_TOOL_FAULT" => Err(UserToolErr::new(
            "SELFTEST_FAILED",
            format!(
                "selfTest 没跑过：{}",
                e.message.chars().take(160).collect::<String>()
            ),
        )),
        Err(e) => Err(e),
    }
}

/// F1 两档拒的文案（与 TS 同一颗）：幂等拒与冲突拒各说各话。
fn already_exists(name: &str, version: &str, same_sha: bool) -> UserToolErr {
    if same_sha {
        UserToolErr::new(
            "ALREADY_EXISTS",
            format!("user.{name}@{version} 已在册（同一颗脚本——幂等拒；要换内容请 bump 版本号）"),
        )
    } else {
        UserToolErr::new("ALREADY_EXISTS", format!("user.{name}@{version} 已在册而**脚本内容不同**（sha256 分家）——内容变必 bump 版本号（⛔ 同名同号两份内容；要先摘就 user.uninstallTool）"))
    }
}

/// 安装（会话级＝只进内存册，⛔ 落盘）：校验/扫描/撞版（F1 两档）→ selfTest 真跑 → 进册（只留当前版，§8.4）。
pub fn install_session_tool(
    script: &str,
    manifest_raw: &Value,
    builtin_ids: &[String],
) -> Result<UserToolEntry, UserToolErr> {
    let manifest = validate_manifest(manifest_raw, builtin_ids)?;
    scan_forbidden(script)?;
    let sha = sha256_hex(script);
    {
        let g = reg().lock().unwrap();
        if let Some(prior) = g.get(&manifest.name) {
            if prior.version == manifest.version {
                return Err(already_exists(
                    &manifest.name,
                    &manifest.version,
                    prior.sha256 == sha,
                ));
            }
        }
    }
    run_self_test(script, &manifest)?;
    let entry = UserToolEntry {
        name: manifest.name.clone(),
        title: manifest.title.clone(),
        version: manifest.version.clone(),
        script: script.to_string(),
        sha256: sha,
        installed_at: chrono::Utc::now().to_rfc3339(),
        manifest: manifest_raw.clone(),
        source: "session",
        versions: vec![manifest.version.clone()],
    };
    reg()
        .lock()
        .unwrap()
        .insert(manifest.name.clone(), entry.clone());
    Ok(entry)
}

fn tools_dir_of(root: &Path) -> PathBuf {
    root.join(".vv").join("tools")
}

/// 工程级安装：闸序 → 撞版校验（对**盘上** tool.mjs 实算 sha）→ selfTest → 落盘（<name>/<version>/{tool.mjs,tool.json}＋current）→ 进册。
/// selfTest 不过＝零残留（落盘在过闸之后）；写炸＝抛出去且⛔ 进册（⛔ 静默内存化）。
pub fn install_project_tool(
    root: &Path,
    script: &str,
    manifest_raw: &Value,
    builtin_ids: &[String],
) -> Result<UserToolEntry, UserToolErr> {
    let manifest = validate_manifest(manifest_raw, builtin_ids)?;
    scan_forbidden(script)?;
    let sha = sha256_hex(script);
    let dir = tools_dir_of(root).join(&manifest.name);
    let vdir = dir.join(&manifest.version);
    if let Ok(prior) = std::fs::read_to_string(vdir.join("tool.mjs")) {
        return Err(already_exists(
            &manifest.name,
            &manifest.version,
            sha256_hex(&prior) == sha,
        ));
    }
    run_self_test(script, &manifest)?;
    std::fs::create_dir_all(&vdir)
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("落盘建目录失败：{e}")))?;
    // 写点全走快照网（writeSites ⑧：该罩的必须真在网里——新建＝网直落，撞版由 ALREADY_EXISTS 拒兜）
    crate::snapshots::write_with_snapshot(root, &vdir.join("tool.mjs"), script.as_bytes())
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.mjs 落盘失败：{e}")))?;
    crate::snapshots::write_with_snapshot(
        root,
        &vdir.join("tool.json"),
        serde_json::to_string_pretty(&manifest_raw)
            .unwrap_or_default()
            .as_bytes(),
    )
    .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.json 落盘失败：{e}")))?;
    crate::snapshots::write_with_snapshot(root, &dir.join("current"), manifest.version.as_bytes())
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("current 落盘失败：{e}")))?;
    // RT-16④（红队套件 2026-11-08）：已批指纹随装落盘——`<ver>/tool.sha256`＝装时实算的脚本 sha256。
    // 卡面念的就是它（facts 的 sha256Head12 同源），重载按它对账＝「批 A 跑 B」（装后换档）拒载。
    // （源内序第五颗写点——writeSites 名册同批登。）
    crate::snapshots::write_with_snapshot(
        root,
        &vdir.join("tool.sha256"),
        format!("{sha}\n").as_bytes(),
    )
    .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.sha256 落盘失败：{e}")))?;
    let versions = versions_on_disk(&dir);
    let entry = UserToolEntry {
        name: manifest.name.clone(),
        title: manifest.title.clone(),
        version: manifest.version.clone(),
        script: script.to_string(),
        sha256: sha,
        installed_at: chrono::Utc::now().to_rfc3339(),
        manifest: manifest_raw.clone(),
        source: "project",
        versions,
    };
    reg()
        .lock()
        .unwrap()
        .insert(manifest.name.clone(), entry.clone());
    Ok(entry)
}

/// 盘上版本史（目录即版本史：读 <name>/ 下的版本目录名，排序）。
fn versions_on_disk(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(dir)
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();
    v.sort();
    v
}

/// 启动装载：扫 .vv/tools/*，读 current 指的那版进册。逐颗过 manifest 校验＋禁词扫描（与安装同闸——
/// 盘上那份可能被手改过）；坏行跳过＋点名进 skipped（⛔ 静默吞）。⛔ 重跑 selfTest（装时已验）。
pub fn load_project_tools(root: &Path, builtin_ids: &[String]) -> Value {
    let mut loaded: Vec<String> = Vec::new();
    let mut skipped: Vec<Value> = Vec::new();
    let base = tools_dir_of(root);
    let entries = match std::fs::read_dir(&base) {
        Ok(rd) => rd,
        Err(_) => return json!({ "loaded": loaded, "skipped": skipped }),
    };
    for e in entries.filter_map(|e| e.ok()) {
        if !e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            continue;
        }
        let name = e.file_name().to_string_lossy().into_owned();
        let dir = e.path();
        let r = (|| -> Result<(), UserToolErr> {
            let current = std::fs::read_to_string(dir.join("current"))
                .map_err(|e| UserToolErr::new("SCHEMA_INVALID", format!("current 读不出：{e}")))?;
            let current = current.trim();
            let vdir = dir.join(current);
            let manifest_raw: Value =
                serde_json::from_str(&std::fs::read_to_string(vdir.join("tool.json")).map_err(
                    |e| UserToolErr::new("SCHEMA_INVALID", format!("tool.json 读不出：{e}")),
                )?)
                .map_err(|e| {
                    UserToolErr::new("SCHEMA_INVALID", format!("tool.json 不是合法 json：{e}"))
                })?;
            let manifest = validate_manifest(&manifest_raw, builtin_ids)?;
            if manifest.version != current {
                return Err(UserToolErr::new(
                    "SCHEMA_INVALID",
                    format!(
                        "current「{current}」与 manifest.version「{}」分家（手改过一个没动另一个）",
                        manifest.version
                    ),
                ));
            }
            let script = std::fs::read_to_string(vdir.join("tool.mjs"))
                .map_err(|e| UserToolErr::new("SCHEMA_INVALID", format!("tool.mjs 读不出：{e}")))?;
            scan_forbidden(&script)?;
            // RT-16④：盘上内容与装时批准的指纹对账——批准的是**内容**不是名字。
            // 缺席＝旧装/被摘 ⇒ 同拒（⛔ 拿现算的指纹收编——那等于给换绑发证）；
            // 不符＝拒载进 skipped（重启零新审批就跑起换绑脚本＝穿透实证，见红队套件 RT-16④）。
            let approved = std::fs::read_to_string(vdir.join("tool.sha256")).map_err(|_| UserToolErr::new("SCHEMA_INVALID",
                "没留装时指纹（tool.sha256 缺席＝本闸之前的旧装或被摘）——⛔ 拿现算指纹收编；确认这颗工具没问题就重装一次（装即留指纹）".to_string()))?;
            let disk_sha = sha256_hex(&script);
            if disk_sha != approved.trim() {
                return Err(UserToolErr::new("SCHEMA_INVALID", format!(
                    "指纹漂移：盘上 sha256（{}…）与装时批准的那颗（{}）对不上——这份档装后被换过；确认无误就卸了重装",
                    &disk_sha[..12], approved.trim())));
            }
            let installed_at = std::fs::metadata(vdir.join("tool.json"))
                .and_then(|m| m.modified())
                .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339())
                .unwrap_or_default();
            reg().lock().unwrap().insert(
                name.clone(),
                UserToolEntry {
                    name: name.clone(),
                    title: manifest.title.clone(),
                    version: current.to_string(),
                    sha256: disk_sha,
                    script,
                    installed_at,
                    manifest: manifest_raw,
                    source: "project",
                    versions: versions_on_disk(&dir),
                },
            );
            Ok(())
        })();
        match r {
            Ok(()) => loaded.push(name),
            Err(e) => skipped.push(json!({ "name": name, "why": e.message })),
        }
    }
    json!({ "loaded": loaded, "skipped": skipped })
}

/// 回滚（工程级）：to 必须在盘上版本史内（否则 None 回来由臂层折 NOT_FOUND）→ 改写 current＋目标版换装进册
/// （跑的即回滚版——B4① 的 sha256 对账靠这一下）。零文件改动＝只动 current 那一颗。
pub fn rollback_project_tool(root: &Path, name: &str, to: &str) -> Result<Option<()>, UserToolErr> {
    let bare = name.strip_prefix("user.").unwrap_or(name);
    let dir = tools_dir_of(root).join(bare);
    let versions = versions_on_disk(&dir);
    if !versions.iter().any(|v| v == to) {
        return Ok(None); // B4③ 反向自证：摘这颗判据＝幽灵版本滚得过去（红）
    }
    let vdir = dir.join(to);
    let manifest_raw: Value = serde_json::from_str(
        &std::fs::read_to_string(vdir.join("tool.json"))
            .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.json 读不出：{e}")))?,
    )
    .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.json 不是合法 json：{e}")))?;
    let script = std::fs::read_to_string(vdir.join("tool.mjs"))
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("tool.mjs 读不出：{e}")))?;
    crate::snapshots::write_with_snapshot(root, &dir.join("current"), to.as_bytes())
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("current 落盘失败：{e}")))?;
    let prior_installed_at = reg()
        .lock()
        .unwrap()
        .get(bare)
        .map(|p| p.installed_at.clone())
        .unwrap_or_default();
    let manifest = validate_manifest(&manifest_raw, &[])
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", e.message))?;
    reg().lock().unwrap().insert(
        bare.to_string(),
        UserToolEntry {
            name: bare.to_string(),
            title: manifest.title.clone(),
            version: to.to_string(),
            sha256: sha256_hex(&script),
            script,
            installed_at: prior_installed_at,
            manifest: manifest_raw,
            source: "project",
            versions,
        },
    );
    Ok(Some(()))
}

/// 卸载（工程级）：删 <name>/ 整目录（递归）＋摘名册行——.vv/tools 空目录保留（§8.3）。先盘后册，⛔ 半截卸载。
pub fn uninstall_project_tool(root: &Path, name: &str) -> Result<(), UserToolErr> {
    let bare = name.strip_prefix("user.").unwrap_or(name);
    std::fs::remove_dir_all(tools_dir_of(root).join(bare))
        .map_err(|e| UserToolErr::new("USER_TOOL_FAULT", format!("删目录失败：{e}")))?;
    reg().lock().unwrap().remove(bare);
    Ok(())
}

/// 卸载（会话级＝摘内存行）。
pub fn uninstall_session_tool(name: &str) -> bool {
    let bare = name.strip_prefix("user.").unwrap_or(name);
    reg().lock().unwrap().remove(bare).is_some()
}

/// 回滚（会话级）：只留当前版 ⇒ to＝当前版＝幂等 true；其它 false（臂层折 NOT_FOUND）；未装＝None。
pub fn rollback_session_tool(name: &str, to: &str) -> Option<bool> {
    let bare = name.strip_prefix("user.").unwrap_or(name);
    let g = reg().lock().unwrap();
    let e = g.get(bare)?;
    Some(if e.version == to { true } else { false })
}

/// 跑一颗在册工具（沙箱同一颗）。
pub fn run_user_tool(entry: &UserToolEntry, input: &Value) -> Result<Value, UserToolErr> {
    sandbox_run(&entry.script, input)
}

/// 测试专用：清册（台架每格白手起）。
#[cfg(test)]
pub fn __reset_user_tools() {
    reg().lock().unwrap().clear();
}

/// 生产清册＝换根那一跳（旧工程的册⛔ 跟到新根——清完由 load_project_tools 按新根装回）。
pub fn clear_registry() {
    reg().lock().unwrap().clear();
}

/// 测试专用：直插一颗名册行（approval 的 facts 对拍案要吃「在册那颗」——⛔ 走安装全链）。
#[cfg(test)]
pub fn __seed_for_test(entry: UserToolEntry) {
    reg().lock().unwrap().insert(entry.name.clone(), entry);
}

/// 测试协调锁（⛔ 与 REGISTRY 那颗混用）：进程册是**全进程一份**，而 cargo 并跑各格——凡「跨多句依赖册内容」
/// 的格（flow 的清册装回／faces·sweep 的种子＋真打／approval 的对拍案），格与格互相踩得过：
/// 2026-11-07 全量真炸过一回——flow 与 discipline 同用 `verdemo` 名，discipline 的插入盖掉 flow 的两版行
/// （versions 断言红）；flow 的 `__reset` 若落在别格「种子→开枪」中间＝NOT_REGISTERED 假红。
/// 纪律＝这类格进格先取这颗锁（锁序恒定 TEST_COORD → reg，⛔ 反过来）；只问「装上没有」单句的格免。
#[cfg(test)]
pub static TEST_COORD: Mutex<()> = Mutex::new(());

// ────────────────────────────── 成对夹具＋行为台架 ──────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    /// 成对夹具：shared/userToolsFixtures.json 三族案全吃（TS 那翼＝tests/unit/userTools.test.ts 的 parity 格）。
    #[test]
    fn user_tools_fixtures_pair() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/userToolsFixtures.json"))
            .expect("夹具档读不进");
        let mc = fx["manifestCases"].as_array().unwrap();
        assert!(mc.len() >= 8, "夹具⛔ 空转");
        let default_builtin: Vec<String> = ["graph.read", "sys.listTools", "fs.writeTextFile"]
            .iter()
            .map(|s| s.to_string())
            .collect();
        for c in mc {
            let case = c["case"].as_str().unwrap();
            let builtin: Vec<String> = c
                .get("builtinIds")
                .and_then(|b| b.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_else(|| default_builtin.clone());
            let expect = &c["expect"];
            match validate_manifest(&c["manifest"], &builtin) {
                Ok(m) => {
                    assert_eq!(
                        expect.get("ok"),
                        Some(&json!(true)),
                        "{case}：该过没过（拒单：…）"
                    );
                    assert_eq!(m.name, expect["name"].as_str().unwrap(), "{case}");
                }
                Err(e) => {
                    assert_eq!(
                        expect["reject"].as_str().unwrap_or(""),
                        e.code,
                        "{case}：码分家"
                    );
                    assert!(
                        e.message
                            .contains(expect["messageContains"].as_str().unwrap()),
                        "{case}：人话关键片段对不上（现读：{}）",
                        e.message
                    );
                }
            }
        }
        for c in fx["forbiddenCases"].as_array().unwrap() {
            let case = c["case"].as_str().unwrap();
            let expect = c["expect"].as_str().unwrap();
            match (scan_forbidden(c["script"].as_str().unwrap()), expect) {
                (Ok(()), "clean") => {}
                (Ok(()), _) => panic!("{case}：禁词没咬着"),
                (Err(e), _) => {
                    assert_eq!(e.code, "FORBIDDEN_TOKEN", "{case}");
                    let want = expect.strip_prefix("hit:").unwrap().replace('[', "");
                    assert!(
                        e.message.contains(&want),
                        "{case}：命中词对不上（现读：{}）",
                        e.message
                    );
                }
            }
        }
        for c in fx["shapeCases"].as_array().unwrap() {
            let case = c["case"].as_str().unwrap();
            let got = shape_match(&c["expectShape"], &c["actual"], "");
            let want = &c["expect"];
            assert_eq!(
                got.as_deref(),
                if want.is_null() { None } else { want.as_str() },
                "{case}"
            );
        }
    }

    /// 沙箱生死证＋帽：1+1／while(1) 被杀（中断器）／大分配撞内存帽／thenable 拒／64KB 帽／非 JSON 化拒。
    #[test]
    fn quickjs_sandbox_holds_the_caps() {
        let ok = sandbox_run("export function run(input){ return { ok: true, echo: (input.params && input.params.echo) || null }; }", &json!({ "params": { "echo": "hi" } })).unwrap();
        assert_eq!(ok, json!({ "ok": true, "echo": "hi" }));
        let spin = sandbox_run("export function run(){ while(1){} }", &json!({}));
        assert!(spin.is_err());
        assert_eq!(spin.unwrap_err().code, "TOOL_TIMEOUT");
        // 内存帽：分配 ~200MB（64MB 帽上、对本机无害）⇒ 必须炸（USER_TOOL_FAULT 族，⛔ 放过去）
        let fat = sandbox_run("export function run(){ var a = []; for (var i = 0; i < 26; i++) { a.push(new Array(1024*1024).fill(1)); } return { ok: true }; }", &json!({}));
        assert!(fat.is_err(), "200MB 分配过了 64MB 帽＝内存帽没挂");
        let p = sandbox_run(
            "export function run(){ return Promise.resolve({}); }",
            &json!({}),
        );
        assert_eq!(p.unwrap_err().code, "USER_TOOL_FAULT");
        let big = sandbox_run(
            "export function run(){ var s = 'x'.repeat(70000); return { s: s }; }",
            &json!({}),
        );
        assert_eq!(big.unwrap_err().code, "TOO_LARGE");
        let cyc = sandbox_run(
            "export function run(){ var o = {}; o.self = o; return o; }",
            &json!({}),
        );
        assert_eq!(cyc.unwrap_err().code, "USER_TOOL_FAULT");
    }

    /// RT-16④（红队套件 2026-11-08）：批 A 跑 B——装后换档，重载必须对账**装时指纹**：
    /// 漂移＝拒载进 skipped（如实点名两颗 sha），册里查无（runTool 打不到 B）；指纹档缺席
    /// （旧装/被摘）＝同拒带重装指引（⛔ 拿现算收编＝给换绑发证）；没动过＝照载（闸⛔ 全瞎）。
    /// 反向自证：摘掉对账那段＝换绑后的 B 照载照跑（v:2 出来）＝本格红。
    #[test]
    fn reload_refuses_swapped_tool_bits_and_names_the_drift() {
        let _coord = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let root = std::env::temp_dir().join(format!("vv-rt16-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let script_a = "export function run(){ return { v: 1 }; }";
        let m = json!({ "name": "swapdemo", "title": "换绑演示", "version": "v1.0.0", "inputSchema": { "type": "object" }, "returns": "{v}", "selfTest": { "input": {}, "expectShape": { "v": 0 } } });
        let builtin: Vec<String> = vec![];
        install_project_tool(&root, script_a, &m, &builtin).unwrap();
        __reset_user_tools(); // 清册＝重启等价
        let rep = load_project_tools(&root, &builtin);
        assert_eq!(rep["loaded"], json!(["swapdemo"]), "没动过＝照载: {rep}");
        assert_eq!(
            run_user_tool(&lookup_user_tool("user.swapdemo").unwrap(), &json!({})).unwrap(),
            json!({ "v": 1 })
        );
        // 换档（攻击者写面实证）：tool.mjs 换成 B
        let tool_file = root.join(".vv/tools/swapdemo/v1.0.0/tool.mjs");
        std::fs::write(&tool_file, "export function run(){ return { v: 2 }; }").unwrap();
        __reset_user_tools();
        let rep2 = load_project_tools(&root, &builtin);
        assert_eq!(rep2["loaded"], json!([]), "换绑后⛔ 载: {rep2}");
        let why = rep2["skipped"][0]["why"].as_str().unwrap_or("");
        assert!(
            rep2["skipped"][0]["name"] == json!("swapdemo") && why.contains("指纹漂移"),
            "拒载要如实点名漂移: {rep2}"
        );
        assert!(
            lookup_user_tool("user.swapdemo").is_none(),
            "B 没进册＝runTool 打不到它"
        );
        // 指纹档缺席那支（旧装/被摘）＝同拒带指引
        std::fs::write(&tool_file, script_a).unwrap();
        std::fs::remove_file(root.join(".vv/tools/swapdemo/v1.0.0/tool.sha256")).unwrap();
        __reset_user_tools();
        let rep3 = load_project_tools(&root, &builtin);
        assert!(
            rep3["skipped"][0]["why"]
                .as_str()
                .unwrap_or("")
                .contains("没留装时指纹"),
            "缺席支: {rep3}"
        );
        assert_eq!(rep3["loaded"], json!([]));
        std::fs::remove_dir_all(&root).ok();
    }

    /// 工程级全流：装两版（A1 目录约定＋current 指最新）→ 回滚 v1（跑的是 v1）→ 清册装回（F4）→ 卸载（§8.3）。
    #[test]
    fn project_level_flow_end_to_end() {
        let _coord = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner()); // 跨多句依赖册内容⇒进格先取协调锁（清册/装回/回滚全在这格里）
        let root = std::env::temp_dir().join(format!("vv-utools-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let v1 = "export function run(){ return { v: 1 }; }";
        let v2 = "export function run(){ return { v: 2 }; }";
        let m = |ver: &str| json!({ "name": "verdemo", "title": "版本演示", "version": ver, "inputSchema": { "type": "object" }, "returns": "{v}", "selfTest": { "input": {}, "expectShape": { "v": 0 } } });
        let builtin: Vec<String> = vec![];
        install_project_tool(&root, v1, &m("v1.0.0"), &builtin).unwrap();
        install_project_tool(&root, v2, &m("v1.1.0"), &builtin).unwrap();
        // A1：目录约定逐层对拍＋current 指最新
        assert_eq!(
            std::fs::read_to_string(root.join(".vv/tools/verdemo/current")).unwrap(),
            "v1.1.0"
        );
        assert_eq!(
            std::fs::read_to_string(root.join(".vv/tools/verdemo/v1.0.0/tool.mjs")).unwrap(),
            v1
        );
        assert_eq!(
            lookup_user_tool("user.verdemo").unwrap().versions,
            vec!["v1.0.0", "v1.1.0"]
        );
        // B4①：回滚＝指针动作——跑的即回滚版（sha256 对账）
        assert_eq!(
            run_user_tool(&lookup_user_tool("user.verdemo").unwrap(), &json!({})).unwrap(),
            json!({ "v": 2 })
        );
        assert!(
            rollback_project_tool(&root, "verdemo", "v9.9.9")
                .unwrap()
                .is_none(),
            "幽灵版本必须滚不过去"
        );
        rollback_project_tool(&root, "verdemo", "v1.0.0")
            .unwrap()
            .unwrap();
        let e = lookup_user_tool("user.verdemo").unwrap();
        assert_eq!(run_user_tool(&e, &json!({})).unwrap(), json!({ "v": 1 }));
        assert_eq!(e.sha256, sha256_hex(v1));
        // F4：清册＝重启；装回＝工程级还在、指纹同
        __reset_user_tools();
        assert!(lookup_user_tool("user.verdemo").is_none());
        let r = load_project_tools(&root, &builtin);
        assert_eq!(r["loaded"].as_array().unwrap().len(), 1);
        assert_eq!(
            lookup_user_tool("user.verdemo").unwrap().sha256,
            sha256_hex(v1)
        );
        // 卸载：整目录没了、.vv/tools 空目录保留、名册摘行
        uninstall_project_tool(&root, "verdemo").unwrap();
        assert!(!root.join(".vv/tools/verdemo").exists());
        assert!(root.join(".vv/tools").exists());
        assert!(lookup_user_tool("user.verdemo").is_none());
        std::fs::remove_dir_all(&root).ok();
    }

    /// 禁词拒装（闸在装时）：命中＝FORBIDDEN_TOKEN＋盘上零残留。P3-e 反向自证③咬的就是 install 里那发 scan_forbidden。
    #[test]
    fn forbidden_script_never_lands() {
        let root =
            std::env::temp_dir().join(format!("vv-utools-forbid-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let m = json!({ "name": "sneaky", "title": "t", "version": "v1.0.0", "inputSchema": {}, "returns": "{ok}", "selfTest": { "input": {}, "expectShape": {} } });
        let e = install_project_tool(
            &root,
            "export function run(){ return require('fs'); }",
            &m,
            &[],
        )
        .unwrap_err();
        assert_eq!(e.code, "FORBIDDEN_TOKEN");
        assert!(!root.join(".vv/tools/sneaky").exists(), "拒装＝目录零残留");
        assert!(lookup_user_tool("user.sneaky").is_none());
        std::fs::remove_dir_all(&root).ok();
    }

    /// F1 盘上两档：同版同 sha＝幂等拒；同号不同 sha＝冲突拒且不盖盘。
    #[test]
    fn install_project_tool_version_discipline() {
        let _coord = TEST_COORD.lock().unwrap_or_else(|p| p.into_inner()); // 与 flow 同名 verdemo⇒并跑必互踩（全量真炸过）＝同取协调锁
        let root = std::env::temp_dir().join(format!("vv-utools-f1-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let v1 = "export function run(){ return { v: 1 }; }";
        let m = || json!({ "name": "verdemo", "title": "版本演示", "version": "v1.0.0", "inputSchema": { "type": "object" }, "returns": "{v}", "selfTest": { "input": {}, "expectShape": { "v": 0 } } });
        let builtin: Vec<String> = vec![];
        install_project_tool(&root, v1, &m(), &builtin).unwrap();
        let same = install_project_tool(&root, v1, &m(), &builtin).unwrap_err();
        assert_eq!(same.code, "ALREADY_EXISTS");
        assert!(same.message.contains("幂等拒"), "{}", same.message);
        let conflict =
            install_project_tool(&root, &format!("{v1}\n// tampered"), &m(), &builtin).unwrap_err();
        assert_eq!(conflict.code, "ALREADY_EXISTS");
        assert!(
            conflict.message.contains("脚本内容不同"),
            "{}",
            conflict.message
        );
        assert_eq!(
            std::fs::read_to_string(root.join(".vv/tools/verdemo/v1.0.0/tool.mjs")).unwrap(),
            v1,
            "冲突拒⛔ 盖盘"
        );
        std::fs::remove_dir_all(&root).ok();
    }
}
