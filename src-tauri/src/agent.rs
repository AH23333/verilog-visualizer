/**
 * agent 运行时（R344 起扩展壳⛔ 自带 AI 面——这份 Rust 侧实现是两壳里唯一的 agent 运行时）。
 *
 * 「可插拔双后端」在桌面壳里同样成立：mock（默认，复用 extension/scripts/mock-agent.mjs，免依赖可演示）/
 * aider（开源免费模型）/ claude（Anthropic）。agent 子进程跑在 Rust 后端（原生拥有 OS 文件系统与 shell），
 * 吐出的 NDJSON 逐行解析成 AgentEvent，经 `vvh-message` 事件流回前端（ChatPanel 经 onAgentEvent 收）。
 *
 * ⚠ 与扩展壳同一份事件形状（AgentEvent.type ∈ text|tool_use|shell|file_edit|error|done|approval|rewound——
 *   词表正本＝前端 `agentHost.ts` 的 AgentEventType；`tests/unit/agentEventShape.test.ts` 那把尺钉生产侧产出 ⊆ 词表）。
 * 子进程自己发了 done 就不再补终态（防双 done），逻辑照搬扩展壳的 `doneReceived` 守卫。
 */
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone)]
pub enum AgentBackend {
    Mock,
    Aider,
    Claude,
    /// Agent 地基线（批①）：opencode 引擎（sidecar 长驻管理面在 agent_oc.rs——⛔ 每轮一进程那套）
    Opencode,
}

#[derive(Clone)]
pub struct AgentConfig {
    pub backend: AgentBackend,
    pub model: Option<String>,
    pub api_key: Option<String>,
    /// Claude 吃 ANTHROPIC_BASE_URL；opencode 把它折进 vv-custom provider 的 baseURL。
    pub base_url: Option<String>,
    /// ⚠ 这里**没有** `command`（R200／#139 摘掉的）：那颗此前由 `host.agentConfig` 的线上实参填，
    /// 再原样交给 `Command::new`＝任何能 postMessage 的 webview 一发 `agentConfig{command:"…exe"}` ＋
    /// `agentRun` 就是**任意子进程启动**，而这条线⛔ 经注册表那四道闸（契约里 `surfaces:["rpc"]`＝只给面板，
    /// 恰恰是 agent 打不到、而页面里的脚本打得到的那一面）。桌面壳⛔ "工作区信任"那颗概念（扩展壳靠它挡），
    /// 等价物＝**可执行文件由固定的后端表决定，换路径走机器本地环境变量**（与 `VV_NODE` 同一形状，⛔ 从线上来）。
    pub permission_mode: Option<String>,
}

/// R5（15 号档乙·生命周期）：「本窗口按过的那颗」从进程级单槽改**按根分槽**——桌面壳
/// 一次一颗窗，但「换根」让同一颗进程先后（乃至来回）服务多颗工程根：单槽＝A 根选的
/// 后端被 B 根的面板互顶、A 根在场点过的「同意」被 B 根的档名白捡
/// （`ungated_without_consent` 的 picked 判据被跨根污染）。槽键＝工程根（RPC 两臂
/// 都在场的同一颗 cwd）。
static CURRENT: Mutex<Vec<(PathBuf, AgentConfig)>> = Mutex::new(Vec::new());
static CONFIG_WRITE: Mutex<()> = Mutex::new(());

fn window_picked_at(root: &std::path::Path) -> Option<AgentConfig> {
    CURRENT
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .iter()
        .rev()
        .find(|(r, _)| r == root)
        .map(|(_, c)| c.clone())
}

fn window_backend_at(root: &std::path::Path, backend: &str) -> Option<AgentConfig> {
    CURRENT
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .iter()
        .rev()
        .find(|(r, c)| r == root && c.backend.id() == backend)
        .map(|(_, c)| c.clone())
}

fn config_from_stored(saved: crate::agent_config::StoredSelection) -> Result<AgentConfig, String> {
    let backend = AgentBackend::from_id(&saved.backend)
        .ok_or_else(|| "AI 连接设置档里的后端无效。".to_string())?;
    Ok(AgentConfig {
        backend,
        model: saved.settings.model,
        api_key: saved.api_key,
        base_url: saved.settings.base_url,
        permission_mode: None,
    })
}

fn stored_selection(root: &std::path::Path, backend: &str) -> Result<Option<AgentConfig>, String> {
    crate::agent_config::saved_backend(root, backend)?
        .map(config_from_stored)
        .transpose()
}

fn picked_at(root: &std::path::Path) -> Option<AgentConfig> {
    if let Some(current) = window_picked_at(root) {
        return Some(current);
    }
    match crate::agent_config::active(root) {
        Ok(saved) => saved.and_then(|saved| config_from_stored(saved).ok()),
        Err(error) => {
            eprintln!("[vv-ai-config] {error}");
            None
        }
    }
}

/// 只认本窗在**同一工程根**亲手选中的精确完全访问；持久设置与工程档推导都不算同意。
/// MCP 桥另有实例管身份闸，两者缺一不可；配置一改这里立即回落。
pub(crate) fn explicit_full_access(root: &std::path::Path) -> bool {
    window_picked_at(root).as_ref().is_some_and(|cfg| {
        matches!(&cfg.backend, AgentBackend::Claude | AgentBackend::Opencode)
            && cfg.permission_mode.as_deref() == Some("bypassPermissions")
    })
}

/// F1（P2-1·设计稿 §4.1）：stream-json → AgentEvent 翻译层（**只做加法**：已有六型语义一字不改；
/// 老前端遇到不认识的事件型静默忽略＝AIPanel/ChatPanel 的 default 分支现成）。
///
/// 词表（输入三族，其余原样透传）：
///  ① `assistant`（claude stream-json）：message.content[] 逐块——text 块→`text` 事件（原文）；
///     tool_use 块→`tool_use` 事件（tool＝工具名；command＝input 摘要：Bash 的 command／Edit·Write 的
///     file_path／其余 JSON 截 160——AIPanel 的工具卡吃这两颗键）。
///     R7（15 号档乙·协议保真角）：`thinking` 块→`💭 {思维链}` text 事件（旧形整块吞＝思维链无处可见——
///     轮在烧 token 而屏上一动不动）；`redacted_thinking` 照旧吃（无可读正文——⛔ 编内容）。
///     assistant 帧顶层的 `parent_tool_use_id`（Task 子代理的父工具 id）随行译成 `parentToolUseId`
///     （纯加法键——不译＝子代理输出无主；前端不认识也不炸）。
///  ② `result`：→`done`（exitCode＝is_error?1:0；usage/cost 原样带上——纯加法新键；
///     R1〔15 号档乙〕：subtype＋错误轮文案〔result 字段〕进 message——失败脸，前端按 exitCode!=0 渲染）。
///  ③ 非 JSON 行（aider 文本流）⇒原行→`text` 事件（F1 点名：文本流原样）。
///  `system`/`user`（claude 内部帧）：R7 保真角——system 帧**分 subtype**：`init` 是机器自举
///  （session_id 翻译前已捕、其余是元数据⛔ 上屏）照旧吃；**非 init 的 subtype（compact_boundary 等）
///  是轮里发生的事**，报一颗 ⋯ text 事件点名（全吞＝轮中事件在屏上凭空消失）；缺 subtype 照旧吃。
///  `user`＝tool_result 载体照旧吃（它们从未有脸；tool_result→结果卡的翻译是后续刀，本刀⛔ 蹭）。
///  mock/opencode 直出的六型原样透传（现用语义）。
///
/// 纯函数＝可单测；sessionId 回填照旧归 emit 处（翻译件不碰会话键）。
pub(crate) fn translate_stream_line(line: &str) -> Vec<Value> {
    let t = line.trim();
    if t.is_empty() {
        return Vec::new();
    }
    let v: Value = match serde_json::from_str(t) {
        Ok(v) => v,
        Err(_) => return vec![json!({ "type": "text", "text": line })], // ③ aider 文本流原样
    };
    match v.get("type").and_then(|x| x.as_str()) {
        // ① assistant：content 逐块翻译
        Some("assistant") => {
            let mut out: Vec<Value> = Vec::new();
            // R7：Task 子代理归属——父轮 tool_use 的 id 随行（不译＝子代理输出无主）。
            let parent = v
                .get("parent_tool_use_id")
                .and_then(|x| x.as_str())
                .filter(|s| !s.is_empty())
                .map(String::from);
            let blocks = v
                .get("message")
                .and_then(|m| m.get("content"))
                .and_then(|c| c.as_array())
                .cloned()
                .unwrap_or_default();
            for b in blocks {
                match b.get("type").and_then(|x| x.as_str()) {
                    Some("text") => {
                        if let Some(txt) = b.get("text").and_then(|x| x.as_str()) {
                            if !txt.is_empty() {
                                out.push(json!({ "type": "text", "text": txt }));
                            }
                        }
                    }
                    Some("thinking") => {
                        // R7 保真角：思维链有脸（💭 前缀＝可辨认的随行叙事，⛔ 与正文混淆）。
                        if let Some(txt) = b
                            .get("thinking")
                            .and_then(|x| x.as_str())
                            .filter(|s| !s.is_empty())
                        {
                            out.push(json!({ "type": "text", "text": format!("💭 {txt}") }));
                        }
                    }
                    Some("tool_use") => {
                        let name = b.get("name").and_then(|x| x.as_str()).unwrap_or("tool");
                        let input = b.get("input").cloned().unwrap_or(json!({}));
                        // input 摘要：Bash＝command／Edit·Write＝file_path／其余＝JSON 截 160
                        let summary = input
                            .get("command")
                            .and_then(|x| x.as_str())
                            .or_else(|| input.get("file_path").and_then(|x| x.as_str()))
                            .map(String::from)
                            .unwrap_or_else(|| {
                                let s = serde_json::to_string(&input).unwrap_or_default();
                                if s.chars().count() > 160 {
                                    s.chars().take(160).collect::<String>() + "…"
                                } else {
                                    s
                                }
                            });
                        // A1（zcode-found 14 号档·P1·claude 臂工具结果渲染·半 1）：tool_use 块的
                        // `id` 随行译成 toolCallId（纯加法键）——user 帧 tool_result 按它配对回填
                        // （半 2），前端在途卡⇒结果卡原位流转（配对真源＝R509 toolCallId 单一真源）。
                        let mut ev =
                            json!({ "type": "tool_use", "tool": name, "command": summary });
                        if let Some(id) = b.get("id") {
                            ev["toolCallId"] = id.clone();
                        }
                        out.push(ev);
                    }
                    _ => {} // redacted_thinking 等块型：吃掉（无可读正文——⛔ 编内容）
                }
            }
            // R7：归属键补在每颗译出事件上（缺席＝键缺席，纯加法）。
            if let Some(p) = parent {
                for e in out.iter_mut() {
                    if let Some(obj) = e.as_object_mut() {
                        obj.insert("parentToolUseId".to_string(), json!(p));
                    }
                }
            }
            out
        }
        // ② result → done（usage/cost 原样带上＝纯加法）
        Some("result") => {
            let is_error = v.get("is_error").and_then(|x| x.as_bool()).unwrap_or(false);
            let mut e = json!({ "type": "done", "exitCode": if is_error { 1 } else { 0 } });
            // R1（15 号档乙）：失败脸——subtype（success/error_max_turns/error_during_execution）原样带；
            // 错误轮的文案（result 字段＝额度尽/断网那句原话）进 message，前端 done 按它渲染 ⚠
            // （零文案 done＝失败装正常结束的那族）。成功轮文案⛔ 再带一遍（assistant text 块已流过＝双渲染）。
            if let Some(st) = v.get("subtype").and_then(|x| x.as_str()) {
                e["subtype"] = json!(st);
            }
            if is_error {
                if let Some(r) = v
                    .get("result")
                    .and_then(|x| x.as_str())
                    .filter(|s| !s.is_empty())
                {
                    e["message"] = json!(r);
                }
            }
            if let Some(u) = v.get("usage") {
                e["usage"] = u.clone();
            }
            if let Some(c) = v.get("total_cost_usd") {
                e["costUsd"] = c.clone();
            }
            vec![e]
        }
        // claude 内部帧：system 分 subtype（R7——init＝自举吃；轮中事件 ⋯ 点名）；user＝tool_result 载体吃
        Some("system") => {
            let st = v.get("subtype").and_then(|x| x.as_str()).unwrap_or("");
            if !st.is_empty() && st != "init" {
                vec![json!({ "type": "text", "text": format!("⋯ claude 系统事件（{st}）\n") })]
            } else {
                Vec::new()
            }
        }
        // A1（zcode-found 14 号档·P1·claude 臂工具结果渲染·半 2）：user 帧＝tool_result 载体——
        // 旧形整帧吃掉＝74 颗工具的结果无处可见（屏上只见在途卡，结果回来前轮已结束的那族）。
        // 现按块翻译：tool_result→`shell` 结果事件（toolCallId＝配对真源回填在途卡；stdout＝
        // 正文 text/块串接；exitCode＝is_error）。is_error 的 result 载体另有 result 帧 R1 失败脸
        // 兜底——两路不冲突（shell 卡是工具面、done 是轮面）。非 tool_result 的 user 块照旧吃。
        Some("user") => {
            let mut out: Vec<Value> = Vec::new();
            let blocks = v
                .get("message")
                .and_then(|m| m.get("content"))
                .and_then(|c| c.as_array())
                .cloned()
                .unwrap_or_default();
            for b in blocks {
                if b.get("type").and_then(|x| x.as_str()) != Some("tool_result") {
                    continue;
                }
                let tid = b
                    .get("tool_use_id")
                    .and_then(|x| x.as_str())
                    .unwrap_or("")
                    .to_string();
                let is_error = b.get("is_error").and_then(|x| x.as_bool()).unwrap_or(false);
                // content 两形：字符串直取；块数组＝串接 text 块（image 等块型占位点名——⛔ 编内容）。
                let text = match b.get("content") {
                    Some(Value::String(s)) => s.clone(),
                    Some(Value::Array(arr)) => arr
                        .iter()
                        .filter_map(|c| {
                            if c.get("type").and_then(|x| x.as_str()) == Some("text") {
                                c.get("text").and_then(|x| x.as_str()).map(String::from)
                            } else {
                                Some(format!(
                                    "〔{} 块〕",
                                    c.get("type").and_then(|x| x.as_str()).unwrap_or("unknown")
                                ))
                            }
                        })
                        .collect::<Vec<String>>()
                        .join("\n"),
                    _ => String::new(),
                };
                out.push(json!({
                    "type": "shell", "command": "", "stdout": text,
                    "exitCode": if is_error { 1 } else { 0 }, "toolCallId": tid,
                }));
            }
            out
        }
        // 其余（mock/opencode 直出六型＋未知型）：原样透传（现用语义⛔ 动）
        _ => vec![v],
    }
}

/// F4（#12）：`[工作现场·随行]` 排版——**镜像 sidecar `formatContextBlock`**（opencode-agent.mjs:491）逐字同形：
/// focus（当前文件＋选区）→ tree（工程文件清单＋截断注）→ recentChanges；超 12000 字帽截断带注。
/// claude/aider/mock 臂经这颗吃 context（此前只 opencode 臂吃＝同一份现场两副排版＝必漂）；对拍＝
/// `tests/unit/contextBlock.test.ts`（JS 正本）× cargo `f4_context_block_mirrors_the_sidecar`（同一串字面两边钉）。
const CONTEXT_BLOCK_CAP: usize = 12000;

/// R3/R4（zcode-found 15 号档乙组·NDJSON 纪律）：claude/aider 臂 stdout 单行帧帽——
/// 与 `mcpserver.rs::MAX_LINE`（1MB）同一条纪律：帧过帽＝说破丢弃，⛔ 几十 MB
/// assistant 帧整串进内存。
pub(crate) const MAX_AGENT_LINE: usize = 1024 * 1024;

/// R9（zcode-found 15 号档乙组处方落地·三臂 watchdog）：软帽＝无输出静默 300s 且
/// 无挂起审批（审批等人＝合法静默——`approval::pending_count()` 感知，挂着卡不杀）；
/// 硬帽 30min 无条件收口（含审批中——540s 审批窗早收，还挂着＝真挂死）。大小自洽：
/// 300s 软帽 < `APPROVAL_TIMEOUT_SECS`（540s）< 30min 硬帽。
pub(crate) const WATCHDOG_SOFT_SECS: u64 = 300;
/// R9：硬帽＝30min（无审批豁免——超软帽十倍的沉默只有死进程给得出）。
pub(crate) const WATCHDOG_HARD_SECS: u64 = 1800;
/// R9：watchdog 巡检节拍（5s 一拍——收口延迟 ≤5s，CPU 零负担）。
const WATCHDOG_TICK_MS: u64 = 5000;

/// R9：watchdog 收口判据（纯函数——行为测试在测试模块）。返回收口铭牌：
/// `Some("hard")`／`Some("soft")`＝该杀（Job terminate 整树＋emit error）；`None`＝继续等。
/// `finished`（进程已终）／`done`（终态已发）拍内不抢发——收口只属于「还在跑却死了心」的轮。
pub(crate) fn watchdog_verdict(
    elapsed_secs: u64,
    idle_secs: u64,
    pending: usize,
    done: bool,
    finished: bool,
) -> Option<&'static str> {
    if finished || done {
        return None;
    }
    if elapsed_secs >= WATCHDOG_HARD_SECS {
        return Some("hard");
    }
    if idle_secs >= WATCHDOG_SOFT_SECS && pending == 0 {
        return Some("soft");
    }
    None
}

/// R9：Unix 时戳（秒）——watchdog「最后输出」账的时基（读循环每行拨的表）。
fn unix_now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// R3/R4：单行读结果。`OverCap(dropped)` 带该行被丢弃的字节数（说破用）——
/// 丢弃只丢这一行，后续帧照读（mcpserver「连接照活」的同款语义）。
pub(crate) enum ReadLineOutcome {
    /// 一整行（\n/\r\n 已剥、UTF-8 已 lossy 折算、行首 BOM 已剥）。
    Line(String),
    /// 单行字节数过帽：整行丢弃，账＝该行字节数（不含行尾 \n）。
    OverCap(usize),
    /// 干净 EOF（零字节可读）。
    Eof,
}

/// R3/R4：NDJSON 读行纪律——fill_buf 按块扫 `\n`，**帧帽在累计时生效**（过帽即转
/// 丢弃模式只记账不存字节＝峰值内存恒 ≤ 帽＋读缓冲，几十 MB 帧也只花一个 chunk 的账）：
/// - 旧形（R3 病理）`reader.lines()` 的 `Err(_) => break`——stdout 非 UTF-8/读错一个
///   坏字节就跳出读循环，管道 drop 反噬 EPIPE，余正文全丢、退出码 0 还折「成功 done」。
///   现字节读＋`String::from_utf8_lossy`：坏字节折 U+FFFD 续读（真 I/O 错仍 Err——
///   那是管道真断了，break 归 close 兜底取真 status 报，不再静默折成功）。
/// - 旧形（R4 病理）无帧帽、BOM 行解析失败折 text 上屏冒充回答。现行首 U+FEFF 剥、
///   \r\n 都剥（`lines()` 的旧服务没了，自己补齐）。
pub(crate) fn read_ndjson_line<R: BufRead>(
    r: &mut R,
    cap: usize,
) -> std::io::Result<ReadLineOutcome> {
    let mut out: Vec<u8> = Vec::new();
    let mut dropped: usize = 0;
    let mut over_mode = false;
    loop {
        let available = r.fill_buf()?;
        if available.is_empty() {
            // EOF：半行（无 \n 收尾）也交一行——旧 `lines()` 最后一行不带 \n 照样产出的行为保持。
            if over_mode {
                return Ok(ReadLineOutcome::OverCap(dropped));
            }
            if out.is_empty() {
                return Ok(ReadLineOutcome::Eof);
            }
            return Ok(ReadLineOutcome::Line(finish_line(out)));
        }
        match available.iter().position(|&b| b == b'\n') {
            Some(idx) => {
                let chunk = &available[..idx];
                if over_mode {
                    dropped += chunk.len();
                } else if out.len() + chunk.len() > cap {
                    dropped = out.len() + chunk.len();
                    over_mode = true;
                } else {
                    out.extend_from_slice(chunk);
                }
                r.consume(idx + 1); // 连 \n 一起吃——行内容永不进 buf 尾
                if over_mode {
                    return Ok(ReadLineOutcome::OverCap(dropped));
                }
                return Ok(ReadLineOutcome::Line(finish_line(out)));
            }
            None => {
                let n = available.len();
                if over_mode {
                    dropped += n;
                } else if out.len() + n > cap {
                    dropped = out.len() + n;
                    over_mode = true;
                } else {
                    out.extend_from_slice(available);
                }
                r.consume(n);
            }
        }
    }
}

/// R3/R4：行收尾——剥 \r 尾（CRLF）、UTF-8 lossy 折算（坏字节→U+FFFD，⛔ 弃行）、
/// 剥行首 BOM（U+FEFF——首行 BOM 让 JSON 解析失败、旧形折 text 冒充回答）。
fn finish_line(mut bytes: Vec<u8>) -> String {
    if bytes.last() == Some(&b'\r') {
        bytes.pop();
    }
    let mut s = String::from_utf8_lossy(&bytes).into_owned();
    if let Some(rest) = s.strip_prefix('\u{FEFF}') {
        s = rest.to_string();
    }
    s
}

/// R6（15 号档乙·生命周期）：prompt 那颗 argv 元素的字帽。Windows `CreateProcessW` 的
/// 命令行上限＝32767 UTF-16 字（「argv 32K」）——现场块有 12000 字帽而 prompt 本体
/// 此前**零帽**：一发长文起手 spawn 失败、失败文案还一律指路 PATH（误归因，
/// `spawn_failure_hint` 同批改口）。帽按**字**（≈UTF-16 单元）计，只咬 prompt 那颗参数。
pub(crate) fn prompt_arg_cap() -> usize {
    if cfg!(windows) {
        30_000
    } else {
        1_000_000
    }
}

/// R6：截断（`chars().take()` 天然字符边界安全——CJK 三字节码点）＋「截了没有」那颗
/// 布尔（说破用——run 里那句 ✂ 上屏；⛔ 悄悄丢正文）。帽内原样零改动。
pub(crate) fn cap_prompt_arg(prompt: &str, cap: usize) -> (String, bool) {
    if prompt.chars().count() <= cap {
        return (prompt.to_string(), false);
    }
    let head: String = prompt.chars().take(cap).collect();
    (format!("{head}\n…（prompt 截断：超 {cap} 字帽——Windows 命令行 32K 上限护栏，长文请写进文件让 agent 自己读）"), true)
}

/// R6（15 号档乙·生命周期）：spawn 失败的指路——按错误类别说真话。旧形一律
/// 「请确认 PATH 里有 node/aider/claude」＝误归因：命令行撞 Windows 32K 上限
/// （os error 206＝ERROR_FILENAME_EXCED_RANGE）、权限角（os error 5）这类失败
/// 与 PATH 无关，指错路＝用户照着 PATH 折腾半天而病根在别处。
pub(crate) fn spawn_failure_hint(e: &std::io::Error) -> String {
    if e.kind() == std::io::ErrorKind::NotFound {
        "没找到可执行文件——请确认 PATH 里有 node/aider/claude；装在别处就在启动壳的环境里设 VV_NODE／VV_AIDER_BIN／VV_CLAUDE_BIN 指到绝对路径（：可执行文件⛔ 能从 RPC 实参给）".to_string()
    } else if e.raw_os_error() == Some(206) {
        "命令行超 Windows 32K 上限（os error 206）——prompt 字帽没兜住的那族（引号转义膨胀），把长文写进文件让 agent 自己读".to_string()
    } else {
        format!("失败类别＝{}（os error {}）——别想当然指路 PATH；prompt 很长时先疑命令行超 Windows 32K 上限", e.kind(), e.raw_os_error().unwrap_or(0))
    }
}

/// R8（15 号档乙·注入结构面）：选区围栏动态加长。旧形开/闭都是硬编码三反引号——
/// 「选中正文」其实是用户屏幕上的任意文本，正文含 ``` 即破围栏：fenced 冒充的结构
/// 边界被正文撕开＝注入面（aider/bypassPermissions 姿态零卡＝直达）。修＝围栏比
/// 正文里最长反引号连跑长 1（至少 3）——CommonMark 同款纪律；sidecar 正本同修
/// （opencode-agent.mjs::fenceFor——contextBlock.test.ts × 本文件对拍）。
pub(crate) fn fence_for(text: &str) -> String {
    let (mut longest, mut run) = (0usize, 0usize);
    for c in text.chars() {
        if c == '`' {
            run += 1;
            if run > longest {
                longest = run;
            }
        } else {
            run = 0;
        }
    }
    let n = if longest + 1 < 3 { 3 } else { longest + 1 };
    "`".repeat(n)
}

const CONTEXT_REF_CAP: usize = 20;

fn normalize_context_refs(ctx: &Value) -> Vec<(String, &'static str)> {
    let mut refs = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let Some(items) = ctx.get("refs").and_then(Value::as_array) else {
        return refs;
    };
    for item in items {
        let Some(path) = item.get("path").and_then(Value::as_str) else {
            continue;
        };
        let Some(kind) = item.get("kind").and_then(Value::as_str) else {
            continue;
        };
        if kind != "file" && kind != "dir" {
            continue;
        }
        let path = path.trim().replace('\\', "/");
        if path.is_empty()
            || path.starts_with('/')
            || path.as_bytes().get(1) == Some(&b':')
            || path
                .chars()
                .any(|c| c.is_control() || c == '\u{2028}' || c == '\u{2029}')
        {
            continue;
        }
        let segments: Vec<&str> = path
            .split('/')
            .filter(|s| !s.is_empty() && *s != ".")
            .collect();
        if segments.is_empty() || segments.iter().any(|s| *s == "..") {
            continue;
        }
        if segments
            .iter()
            .any(|s| s.eq_ignore_ascii_case(".git") || s.eq_ignore_ascii_case(".vv"))
        {
            continue;
        }
        let path = segments.join("/");
        if path.starts_with('/') || crate::protocol::is_credential_path(&path) {
            continue;
        }
        if seen.insert((kind.to_string(), path.clone())) {
            refs.push((path, if kind == "file" { "文件" } else { "目录" }));
            if refs.len() >= CONTEXT_REF_CAP {
                break;
            }
        }
    }
    refs
}

pub(crate) fn format_context_block(ctx: &Value) -> Option<(String, String)> {
    if !ctx.is_object() {
        return None;
    }
    let mut lines: Vec<String> = Vec::new();
    let mut summary: Vec<String> = Vec::new();

    let focus = ctx.get("focus").filter(|f| f.is_object());
    if let Some(focus) = focus {
        let path = focus.get("path").and_then(|v| v.as_str()).unwrap_or("");
        if !path.is_empty() {
            lines.push(format!("当前文件：{path}"));
            summary.push(format!("当前文件 {path}"));
            let sel = focus.get("selection").filter(|s| s.is_object());
            if let Some(sel) = sel {
                let text = sel.get("text").and_then(|v| v.as_str()).unwrap_or("");
                if !text.is_empty() {
                    let sl = sel.get("startLine").and_then(|v| v.as_f64()).unwrap_or(0.0) as i64;
                    let el = sel.get("endLine").and_then(|v| v.as_f64()).unwrap_or(0.0) as i64;
                    lines.push(format!("选中 {sl}–{el} 行："));
                    // R8：动态围栏（正文含 ``` 即破旧形三反引号围栏——fence_for 加长到比正文连跑长 1）
                    let fence = fence_for(text);
                    lines.push(fence.clone());
                    lines.push(text.to_string());
                    if sel
                        .get("truncated")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false)
                    {
                        lines.push("…（选中正文截断：超 2000 字帽）".to_string());
                    }
                    lines.push(fence);
                    summary.push(format!("选区 {sl}–{el} 行"));
                }
            }
        }
    }

    let refs = normalize_context_refs(ctx);
    if !refs.is_empty() {
        lines.push(format!(
            "用户指定上下文：{}",
            refs.iter()
                .map(|(path, kind)| format!("{kind} {path}"))
                .collect::<Vec<_>>()
                .join(" / ")
        ));
        summary.push(format!("用户指定 {} 项", refs.len()));
    }

    let tree = ctx.get("tree").filter(|t| t.is_object());
    if let Some(tree) = tree {
        let files: Vec<String> = tree
            .get("files")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
            .iter()
            .filter_map(|f| f.as_str().filter(|s| !s.is_empty()).map(String::from))
            .collect();
        if !files.is_empty() {
            let why_map = |k: &str| match k {
                "dirs" => "目录走超帽",
                "files" => "文件超 200 颗帽",
                "depth" => "有深过 9 层的目录没进",
                _ => "帽咬",
            };
            let note = if tree
                .get("truncated")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                format!(
                    "（截断——{}，只列前 {} 颗）",
                    why_map(
                        tree.get("truncatedBy")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                    ),
                    files.len()
                )
            } else {
                String::new()
            };
            lines.push(format!("工程文件 {} 颗{}：", files.len(), note));
            lines.extend(files.iter().cloned());
            summary.push(format!("工程树 {} 个文件", files.len()));
        }
    }

    let rc = ctx
        .get("recentChanges")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if !rc.is_empty() {
        lines.push("最近改动（上一轮到这轮之间的净账）：".to_string());
        lines.push(rc.clone());
        summary.push(format!("最近改动 {} 处", rc.split('\n').count()));
    }

    if lines.is_empty() {
        return None;
    }
    let mut block = format!("[工作现场·随行]\n{}", lines.join("\n"));
    if block.len() > CONTEXT_BLOCK_CAP {
        // R458 / zcode-found 02-N2：`&block[..CAP]` 按字节切片，纯中文正文下约 2/3 概率
        // 落在多字节码点中间 ⇒ panic（agentRun 每枪回 HOST_PANIC，agent 起不来）。
        // 回退到最近的合法字符边界；同文件翻译层早就用 `chars().take(160)` 的字符安全写法。
        let mut end = CONTEXT_BLOCK_CAP;
        while !block.is_char_boundary(end) {
            end -= 1;
        }
        block = format!(
            "{}\n…（现场块截断：超 {} 字帽）",
            &block[..end],
            CONTEXT_BLOCK_CAP
        );
    }
    Some((block, summary.join("・")))
}

/// F3（#12）：claude stream-json 的 session_id 捕获——`system`（init）与 `result` 帧带它；
/// 其余帧型⇒None（⛔ 从 assistant 帧编一颗）。
pub(crate) fn session_id_of_frame(v: &Value) -> Option<String> {
    match v.get("type").and_then(|x| x.as_str()) {
        Some("system") | Some("result") => v
            .get("session_id")
            .and_then(|x| x.as_str())
            .filter(|s| !s.is_empty())
            .map(String::from),
        _ => None,
    }
}

/// F3：--resume 装配——存着上一轮的 sid 才带（首轮⛔ 带）；空串同 None。
pub(crate) fn resume_args(stored: Option<&str>) -> Vec<String> {
    match stored {
        Some(sid) if !sid.is_empty() => vec!["--resume".to_string(), sid.to_string()],
        _ => Vec::new(),
    }
}

/// F3＋R5（15 号档乙·生命周期）：最近一次 claude 会话链——**按根分槽**（旧形进程级单槽：
/// 换根后新工程的轮 `--resume` 到旧工程的会话＝续错会话，前 8 位还如实上屏＝续错看得见）。
/// 每根一条链：同根续链（重启即新链＝如实新开），换根如实新开。
static LAST_CLAUDE_SESSION: Mutex<Vec<(PathBuf, String)>> = Mutex::new(Vec::new());

/// R5：resume 资格判（纯判据——共享状态留给运行期，束8 口径）——这颗根自己的链才续；
/// 没开过链的根＝首轮（⛔ 带 --resume）；空 sid 同 None（`resume_args` 那道闸同款）。
pub(crate) fn claude_resume_sid(
    slots: &[(PathBuf, String)],
    cwd: &std::path::Path,
) -> Option<String> {
    slots
        .iter()
        .find(|(r, _)| r == cwd)
        .map(|(_, s)| s.clone())
        .filter(|s| !s.is_empty())
}

/// `--permission-mode` 认得的档位（R344 起扩展侧同名名单随其 agent 运行时摘除，这颗＝唯一主人；
/// 2026-10-22 现读官方 docs/en/permission-modes）。
pub const PERMISSION_MODES: [&str; 6] = [
    "default",
    "acceptEdits",
    "plan",
    "auto",
    "dontAsk",
    "bypassPermissions",
];

/// 有闸姿态摘掉的原生工具面（同上，与 TS 那颗 `NATIVE_WRITE_TOOLS` 逐颗相等）。
/// R23 定谳（15 号档乙·官方文档 2026-11-19 现读 docs/en/cli-reference）：`--disallowedTools`
/// 收**空格分隔的多颗 token**（官方示例 `"Bash(git log *)" "Bash(git diff *)" "Edit"` 各自成值）；
/// 拼成 `'Edit,Write'` 一坨＝一颗⛔ 存在的名字，一条都不命中＝fail-open。真机一发核对仍挂起
/// （本机无 claude CLI）——文档级证实已闭合「押注」风险。
pub const NATIVE_WRITE_TOOLS: [&str; 5] = ["Edit", "MultiEdit", "Write", "NotebookEdit", "Bash"];

/// R23：`--disallowedTools` 装配（有闸才带）——五颗工具名各自独立 argv 元素（变参语义，见上注）。
pub(crate) fn disallowed_tools_args(gated: bool) -> Vec<String> {
    if !gated {
        return Vec::new();
    }
    let mut a = vec!["--disallowedTools".to_string()];
    a.extend(NATIVE_WRITE_TOOLS.iter().map(|s| s.to_string()));
    a
}

pub struct Posture {
    pub mode: String,
    pub requested: String,
    pub unknown: bool,
    pub gated: bool,
}

/// 这一轮 agent 被给了多大面（桌面壳侧的那一份；与扩展壳同一判据）。
/// 名单外的档位回落 `default` 并如实说一句——⛔ 默默收下拼错＝那道闸其实不存在，
/// 而把拼错变成"整轮起不来"又是更坏的形状。
/// Claude `acceptEdits` 精确语义＝允许 CLI 自己接受其原生编辑提议，不＝桌面桥完全访问：
/// 原生写面仍整体禁用，桥侧编辑与覆写都继续审批。现有桥豁免只收布尔完全访问且窄名单含覆写，
/// 在 agent.rs 内无法安全再按「编辑而非覆盖」分流，故 runtime 明确说明而不放宽 `gated`。
pub fn agent_posture(backend: &AgentBackend, cfg: &AgentConfig) -> Posture {
    let requested = cfg
        .permission_mode
        .clone()
        .unwrap_or_else(|| "default".to_string());
    let known = PERMISSION_MODES.contains(&requested.as_str());
    let mode = if known {
        requested.clone()
    } else {
        "default".to_string()
    };
    match backend {
        AgentBackend::Claude => {
            let gated = mode != "bypassPermissions"; // 先算再交出 `mode`（结构体字段初始化里移动后再比＝E0382）
            Posture {
                mode,
                requested,
                unknown: !known,
                gated,
            }
        }
        // aider 的 `--yes-always` 就是"改动全部自动同意"，且它⛔ 接我们的桥
        AgentBackend::Aider => Posture {
            mode: "--yes-always".to_string(),
            requested,
            unknown: !known,
            gated: false,
        },
        AgentBackend::Mock => Posture {
            mode: "n/a".to_string(),
            requested,
            unknown: false,
            gated: true,
        },
        // opencode 只认 default／bypassPermissions；完全访问仍保留 external_directory/doom_loop、
        // 独立 shell 与 MCP 破坏性工具闸，所以 gated 永远为 true（⛔ 把它说成无闸）。
        AgentBackend::Opencode => {
            let full_access = known && requested == "bypassPermissions";
            let supported = known && (requested == "default" || full_access);
            Posture {
                mode: if full_access {
                    "bypassPermissions".to_string()
                } else {
                    "opencode-managed".to_string()
                },
                requested,
                unknown: !supported,
                gated: true,
            }
        }
    }
}

fn same_base_url(previous: Option<&str>, next: Option<&str>) -> bool {
    fn canonical(value: Option<&str>) -> Option<&str> {
        value
            .map(str::trim)
            .map(|value| value.trim_end_matches('/'))
            .filter(|value| !value.is_empty())
    }
    canonical(previous) == canonical(next)
}

/// 前端 `agentConfig`：选后端 + 填配置（model / apiKey / permissionMode 覆盖）。
/// ⛔ 收 `command`（R200／#139）：那颗能把任意字符串送进 `Command::new`，拒单要说清替代路（环境变量），
/// ⛔ 静默收下又⛔ 用它——那等于对调用方说"配好了"而实际什么都没改（#121／#136 那一族"写了没人吃"的反面：写了会出事）。
pub fn set_config(root: &std::path::Path, args: Value) -> Result<(), String> {
    if let Some(cfg) = args.get("config") {
        if cfg.get("command").is_some() {
            return Err(crate::protocol::errf(
                "BAD_ARGS",
                "host.agentConfig：实参里那颗 `command` ⛔ 收——可执行文件不从线上来（）。要换路径请在启动壳的环境里设 VV_AIDER_BIN／VV_CLAUDE_BIN（mock 用的是 VV_NODE）。",
            ));
        }
    }
    let backend = match args.get("backend").and_then(|v| v.as_str()).and_then(AgentBackend::from_id) {
        Some(b) => b,
        // R200／#115 后半：⛔ 把拼错的后端名静默折回 mock。那条线上屏幕上那句"谁在答"就是从这颗数念出来的，
        // 悄悄变成 mock＝又一次"写的与做的不同文"（#181 授权档里未知 id 静默接受的同族）。拒单要说清名单归谁。
        None => return Err(crate::protocol::errf(
            "BAD_ARGS",
            format!(
                // R433（在册名字⛔ 手打）：这句旧版写死「那三颗 id（mock／aider／claude）」，而名册早已添第四颗
                // （opencode，Agent 地基线批①）＝说明书替用户把名单讲旧了一格。名单交回唯一主人现念。
                "host.agentConfig：`backend` 交回的 {} 不在后端名册里（在册＝{}；名单主人＝shared/agentBackends.json，不在这里再抄一份名单，也⛔ 为它发明一个新名字）。",
                match args.get("backend").and_then(|v| v.as_str()) {
                    Some(s) => s,
                    None => "〈缺席〉",
                },
                backends_table().iter().filter_map(|r| r.get("id").and_then(|v| v.as_str())).collect::<Vec<_>>().join("／")
            ),
        )),
    };
    let cfg = args.get("config").cloned().unwrap_or(Value::Null);
    let _write = CONFIG_WRITE.lock().unwrap_or_else(|p| p.into_inner());
    // 缺席继承同根同 backend 的旧值；显式 null 清空。持久权限不恢复，避免跨进程自动获得同意。
    let prev = match window_backend_at(root, backend.id()) {
        Some(current) => Some(current),
        None => stored_selection(root, backend.id())?,
    };
    let inherit = |k: &str, get: fn(&AgentConfig) -> Option<String>| -> Option<String> {
        match cfg.get(k) {
            None => prev.as_ref().and_then(|p| get(p)),
            Some(v) => v.as_str().map(|s| s.to_string()),
        }
    };
    let model = inherit("model", |c| c.model.clone());
    let base_url = inherit("baseUrl", |c| c.base_url.clone());
    if cfg.get("baseUrl").is_some()
        && !same_base_url(
            prev.as_ref().and_then(|c| c.base_url.as_deref()),
            base_url.as_deref(),
        )
        && cfg.get("apiKey").is_none()
    {
        return Err(crate::protocol::errf(
            "BAD_ARGS",
            "host.agentConfig：接口地址已变化；为防止把旧密钥发往新端点，请同时提供新的 apiKey，或显式传 apiKey:null 清除。",
        ));
    }
    let api_key = inherit("apiKey", |c| c.api_key.clone());
    let permission_mode = inherit("permissionMode", |c| c.permission_mode.clone());
    let key_change = match cfg.get("apiKey") {
        None => crate::agent_config::KeyChange::Keep,
        Some(Value::Null) => crate::agent_config::KeyChange::Clear,
        Some(Value::String(value)) => crate::agent_config::KeyChange::Set(value.clone()),
        Some(_) => crate::agent_config::KeyChange::Clear,
    };
    crate::agent_config::save(
        root,
        backend.id(),
        crate::agent_config::StoredBackend {
            model: model.clone(),
            base_url: base_url.clone(),
        },
        key_change,
    )?;
    let mut slots = CURRENT.lock().unwrap_or_else(|p| p.into_inner());
    slots.retain(|(r, c)| !(r == root && c.backend.id() == backend.id()));
    slots.push((
        root.to_path_buf(),
        AgentConfig {
            backend,
            model,
            api_key,
            base_url,
            permission_mode,
        },
    ));
    Ok(())
}

/// 后端名册的唯一真源（R200／#115）：两壳读**同一份** `shared/agentBackends.json`。
/// 为什么桌面也⛔ 自己列一份：面板那句"当前是谁在答"要与 `executable_for` 那张表、与扩展壳的 `backendExecutable`
/// 同一批名字——一处改了另两处没跟上，屏幕上就会出现"可选但一打就 spawn 失败"或"选了 aider 起的是 claude"。
const AGENT_BACKENDS_JSON: &str = include_str!("../../shared/agentBackends.json");
/// Windows 上 `where` 靠 `PATHEXT`；这里取固定名册（⛔ 读 PATHEXT＝同一份盘两壳跑出两种可用性）。
const WINDOWS_EXE_SUFFIXES: [&str; 4] = [".exe", ".cmd", ".bat", ".com"];

impl AgentBackend {
    /// 名册里那颗 `id`（也＝`host.agentConfig` 的 `backend` 实参取值）。⛔ 在这里发明第二种拼法。
    pub fn id(&self) -> &'static str {
        match self {
            AgentBackend::Mock => "mock",
            AgentBackend::Aider => "aider",
            AgentBackend::Claude => "claude",
            AgentBackend::Opencode => "opencode",
        }
    }

    /// id → 那颗枚举。名单归 `shared/agentBackends.json`（先点名册、再落到枚举臂——⛔ 在这里再抄一份资格表）。
    /// 认不到＝`None`，交调用方**拒单**：静默折回 mock 会让屏幕上那句"谁在答"变成假话（#181 同族）。
    pub fn from_id(id: &str) -> Option<AgentBackend> {
        Self::from_id_in(id, &backends_table())
    }

    /// `from_id` 的纯函数那半：资格表由调用方交进来——⛔ 让"名册真的是闸门"这一句只能靠改盘来证。
    pub fn from_id_in(id: &str, rows: &[Value]) -> Option<AgentBackend> {
        if !rows
            .iter()
            .any(|r| r.get("id").and_then(|v| v.as_str()) == Some(id))
        {
            return None;
        }
        match id {
            "mock" => Some(AgentBackend::Mock),
            "aider" => Some(AgentBackend::Aider),
            "claude" => Some(AgentBackend::Claude),
            "opencode" => Some(AgentBackend::Opencode),
            _ => None,
        }
    }
}

/// 工程档点名的那颗后端（`.vscode/settings.json` 的 `verilogViz.agent.backend`）。
/// 走的是那颗**已在场**的折叠出口（`protocol::get_config`＝#147 那套容忍式读法＋`shared/hostConfig.ts` 的镜像）——
/// ⛔ 为这颗键另写一份 JSON 读法：那正是"两壳两套真值"的老家（#116 那一族）。
pub fn backend_from_project(root: &std::path::Path) -> Option<AgentBackend> {
    let id = crate::protocol::get_config(root)
        .get("agent")?
        .get("backend")?
        .as_str()?
        .to_string();
    AgentBackend::from_id(&id)
}

/// 现在该由谁答：**本窗口按过的那颗 > 工程档点名的那颗 > 内置 mock**。
/// 面板那句"谁在答"与真起的那颗进程都念这一颗（⛔ 一处问 `CURRENT`、一处问档＝屏幕上说一套、spawn 干一套）。
fn effective(root: &std::path::Path) -> AgentConfig {
    effective_with(picked_at(root), root)
}

/// `effective` 那颗纯函数那半（共享状态留给运行期——束8 的 `LOST`、束10 的 `readout_of` 同一副脸：
/// cargo 各臂同进程并行，测试碰 `CURRENT` 就会读到别人的配置）。
pub fn effective_with(picked: Option<AgentConfig>, root: &std::path::Path) -> AgentConfig {
    match picked {
        // 本窗口按过的那颗赢：面板那次切换＝当场意图，赢过档里的默认
        Some(c) => c,
        None => AgentConfig {
            backend: backend_from_project(root).unwrap_or(AgentBackend::Mock),
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: None,
        },
    }
}

/// 账上那一行「这一轮 agent 被给了多大面」的**事实串**（R310 补桌面这一侧）。
/// 形状与扩展壳那颗逐字对齐（`extension/src/dispatch.ts` 落 `agent.posture` 那行用的就是这四颗键＋
/// 拼错档位时补的那句原文），⛔ 在这里第二算判断——姿态一律由 `agent_posture` 算，这颗只交事实；
/// ⛔ 把 prompt／args 带进来（账本⛔ 记原值）。
fn posture_note(backend_id: &str, p: &Posture, native_tools: bool) -> String {
    let mut s = format!(
        "backend={} mode={} gated={} nativeTools={}",
        backend_id, p.mode, p.gated, native_tools
    );
    if p.unknown {
        s.push_str(&format!(" permissionMode 不认识({})", p.requested));
    }
    s
}

/// R309／#139 余半（安全）的判据那颗：**放开姿态＋本窗口⛔ 有人亲手选过**＝工程自带的配置在替用户点头。
/// ⛔ 读共享状态（`picked` 由调用方交出）＝cargo 能逐颗摆下落（束8 那族"测试碰 `CURRENT` 会读到人家的配置"同口径）。
fn ungated_without_consent(picked: &Option<AgentConfig>, cfg: &AgentConfig) -> bool {
    picked.is_none() && !agent_posture(&cfg.backend, cfg).gated
}

fn backends_table() -> Vec<Value> {
    serde_json::from_str::<Value>(AGENT_BACKENDS_JSON)
        .ok()
        .and_then(|t| t.get("backends").and_then(|b| b.as_array()).cloned())
        .unwrap_or_default()
}

/// 这台机器现在跑得动哪颗后端——纯判据，三颗注入（env／PATH 原文／存在性），与 `shared/agentBackends.ts::availabilityRows`
/// 同规则，两边吃同一张 `availabilityCases` 对账（cargo 那颗 `backend_availability_matches_the_shared_owner`）。
/// ⚠ ⛔ 在这里 spawn 进程探路：这颗读数是 `status` 的一部分，而 `status` 每读必进账（§9.5）＋打包壳弹控制台＝缺陷。
pub fn availability_rows_with(
    env: impl Fn(&str) -> Option<String>,
    path_value: Option<String>,
    exists: impl Fn(&str) -> bool,
    is_windows: bool,
) -> Vec<Value> {
    let sep = if is_windows { ';' } else { ':' };
    let dirs: Vec<String> = path_value
        .unwrap_or_default()
        .split(sep)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .collect();
    let suffixes: Vec<&str> = if is_windows {
        WINDOWS_EXE_SUFFIXES.to_vec()
    } else {
        vec![""]
    };
    backends_table()
        .iter()
        .map(|r| {
            let bin = r.get("bin").and_then(|v| v.as_str()).unwrap_or("");
            let env_key = r.get("envKey").and_then(|v| v.as_str()).unwrap_or("");
            let override_path = env(env_key)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let found = if r.get("always").and_then(|v| v.as_bool()).unwrap_or(false) {
                true
            } else if let Some(p) = &override_path {
                exists(p) // env 指哪儿看哪儿：那颗是决定性的，⛔ 再"PATH 里恰好也有"就当选中
            } else {
                dirs.iter().any(|d| {
                    suffixes
                        .iter()
                        .any(|sfx| exists(&format!("{}/{}{}", d, bin, sfx)))
                })
            };
            json!({
                "id": r.get("id").cloned().unwrap_or(Value::Null),
                "label": r.get("label").cloned().unwrap_or(Value::Null),
                "bin": bin, "envKey": env_key, "available": found,
                "why": r.get("why").cloned().unwrap_or(Value::Null),
            })
        })
        .collect()
}

/// `status.agent` 的那一段（#115：屏幕上那句"AI 助手"从此有真值可念）。
/// ⚠ ⛔ 报 `apiKey` 的值，只报"填了没有"；`permissionMode` 只回档名（与 `argsDigest` 同一条底线：形状可记，原值⛔）。
pub fn readout(root: &std::path::Path) -> Value {
    readout_of(Some(&effective(root)))
}

/// 拆开这一层是⛔ 为了好看，是为了⛔ 碰全局：`CURRENT` 一被测试写，同进程并行的另一臂就会读到别人的配置
/// （束8 那颗 `LOST` 计数器同一副脸，那一族的处理办法就是"共享状态留给运行期，判据做成纯函数"）。
pub fn readout_of(cfg: Option<&AgentConfig>) -> Value {
    let (backend, model, key_present, base_url, permission_mode) = match cfg {
        Some(c) => (
            c.backend.id(),
            c.model.clone(),
            c.api_key
                .as_ref()
                .map(|k| !k.trim().is_empty())
                .unwrap_or(false),
            // URL 不是秘密（端点地址本就可示人）——回显给面板做草稿底；key ⛔ 回显只报在场。
            c.base_url.clone(),
            // 权限档名可回显；有效档位/未知值回落仍由 agent_posture 独家决定，这里不另造映射。
            c.permission_mode.clone(),
        ),
        // ⛔ 有人 configure 过＝跑的就是默认那颗 mock（那颗"没设"⛔ 等于"没在答"——面板要说的是这颗，⛔ 空着）
        None => ("mock", None, false, None, None),
    };
    json!({
        "backend": backend,
        "model": model,
        "apiKeyPresent": key_present,
        "baseUrl": base_url,
        "permissionMode": permission_mode,
        "rows": availability_rows_with(|k| std::env::var(k).ok(), std::env::var("PATH").ok(), |p| std::path::Path::new(p).exists(), cfg!(windows)),
    })
}

/// mock 脚本路径：优先取打包资源目录里的 `scripts/mock-agent.mjs`（tauri.conf.json 的 bundle.resources 拷进来）；
/// 找不到再退回仓库内 `extension/scripts/mock-agent.mjs`（dev 时用）。
fn mock_script(app: &AppHandle) -> PathBuf {
    if let Ok(dir) = app.path().resource_dir() {
        let p = dir.join("scripts").join("mock-agent.mjs");
        if p.exists() {
            // Windows 的 resource_dir 交回 verbatim（`\\?\D:\…`）——node 的 CJS loader 不认这颗
            // 前缀，会把脚本名截成 `D:` 并当场 `EISDIR: lstat 'D:'`。出门前剥（与 mcp_server_path 同一颗主人）。
            return crate::strip_verbatim(p);
        }
    }
    crate::strip_verbatim(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("extension")
            .join("scripts")
            .join("mock-agent.mjs"),
    )
}

/// node 解析：打包壳的 PATH 不可赌（扩展侧 mock 用 process.execPath 天然免疫，rust 侧没有等价物）——
/// VV_NODE 环境变量绝对路径优先，退 PATH 里的 node；两处都缺由 spawn 失败文案喊出来。
fn node_bin() -> String {
    executable_for(&AgentBackend::Mock, |k| std::env::var(k).ok())
}

/// 后端 → 可执行文件（R200／#139 收成一颗主人）：表定死三颗，覆盖**只走环境变量**。
/// 为什么要 `lookup` 这颗参数而不是直接读 env：单测里动真进程环境会串到别的测试上（并行跑），
/// 而这颗要钉的正是"表＋键名＋空值算没设"这三件事——把它们做成纯函数才钉得住。
/// ⚠ 空字符串／纯空白＝按没设处理：`VV_CLAUDE_BIN=""` 送进 `Command::new("")` 是 ENOENT 而不是"用户想清空"。
pub fn executable_for(backend: &AgentBackend, lookup: impl Fn(&str) -> Option<String>) -> String {
    let (key, fallback) = match backend {
        AgentBackend::Mock => ("VV_NODE", "node"),
        AgentBackend::Aider => ("VV_AIDER_BIN", "aider"),
        AgentBackend::Claude => ("VV_CLAUDE_BIN", "claude"),
        // ⛔ 这颗是 sidecar 内部解析序的**对外镜像**（真 spawn 在 sidecar 里——opencode 臂
        // 由 Rust 起 node 而非 opencode 本体）；名册 availability 吃的是 bin/envKey 两颗字段。
        AgentBackend::Opencode => ("VV_OPENCODE_BIN", "opencode"),
    };
    lookup(key)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback.to_string())
}

/// claude 默认可用（R161·agent 走统一调用层）：spawn mcp 子进程——先取打包 resource 的
/// `mcp/mcp-server.cjs`，dev 态退仓库 `../mcp/mcp-server.cjs`；两处都没有＝桥装配失败，
/// 由 `claude_mcp_args` 交回真实原因并在 spawn 前 fail-closed（⛔ 无桥裸跑）。
/// pub(crate)：Agent 地基线 opencode 臂（agent_oc.rs）复用同一支路给 sidecar 挂 verilog 工具面。
///
/// ⚠ R577（真机 AI 闭环压测实锤）：这颗交回的路径**原样进子进程 argv**（sidecar 的
/// `--mcp-bridge` → opencode 配置里的 `mcp.<name>.command`）。Windows 的 `current_exe()`
/// （resource_dir 由它推）交回 verbatim 形态（反斜杠问号前缀），而 node 的 CJS loader 不认
/// 这颗前缀——现场证据＝子进程当场 `Error: Cannot find module`（fs.lstat 炸，rc=1），
/// opencode 那侧永远报 `MCP error -32000: Connection closed`。后果不是"某颗工具坏了"，
/// 是**桌面壳的 verilog 工具面颗数归零**：模型只在提示词里读到工具名，⛔ 请求体里没有 tools
/// 数组（provider 侧现读 `hasTools:false, toolCount:0`），于是它把调用打成正文里的文本交回来，
/// 面板零工具卡、零审批、canary 不落盘，产品侧还按成功收尾＝整条 AI→产品闭环
/// （编译成图→复制到沙盒→二次编辑→仿真→结果回对话）从没真通过。
/// 修＝出门前剥 verbatim，主人＝`crate::strip_verbatim`（R371 那半颗的同一个正主，⛔ 在此重写）。
pub(crate) fn mcp_server_path(app: &AppHandle) -> Option<PathBuf> {
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../mcp/mcp-server.cjs");
    mcp_server_path_in(app.path().resource_dir().ok(), dev, |p| p.exists())
}

/// 名册面的纯判据（资源目录／dev 退路／存在性三颗注入，形状对齐 `agent_oc::sidecar_script_in`）：
/// 命中哪档交哪档，两档都过 strip_verbatim——argv 正形与存在性判据同吃一颗，
/// ⛔ "判据认得、argv 认不得"那种分叉。
fn mcp_server_path_in(
    resource_dir: Option<PathBuf>,
    dev: PathBuf,
    exists: impl Fn(&Path) -> bool,
) -> Option<PathBuf> {
    if let Some(dir) = resource_dir {
        let p = dir.join("mcp").join("mcp-server.cjs");
        if exists(&p) {
            return Some(crate::strip_verbatim(p));
        }
    }
    if exists(&dev) {
        return Some(crate::strip_verbatim(dev));
    }
    None
}

/// R7（15 号档乙·协议保真角）：%TEMP% 桥配置档的路径——**每轮一颗**（进程 pid＋trace_id）。
/// 旧形 `vv-claude-mcp-{pid}.json` 同名重写：并发轮互覆（后写的把先写还没读的顶掉——
/// 先起的那轮 claude 拿着别人的桥配置）且**永不删**（TEMP 积尸，档里还写着管名）。
/// 现在每轮写自己的档，子进程退出后由 run 线程收走（remove_file——spawn 失败也收）。
fn claude_mcp_config_path() -> PathBuf {
    std::env::temp_dir().join(format!(
        "vv-claude-mcp-{}-{}.json",
        std::process::id(),
        crate::audit::trace_id()
    ))
}

/// Claude MCP 的三态装配：`Some`＝桥配置就位；`None`＝仅调用方显式禁用；`Err`＝其余失败。
/// 写盘与资源查找注入到纯函数里，让「缺桥 / 缺 nonce / 写失败 / 显式禁用」可逐支回归；
/// 写失败还要收掉可能残留的半颗配置，避免 TEMP 留下含私有管名的假配置。
fn claude_mcp_args_with(
    disabled: bool,
    server: Option<PathBuf>,
    inst_pipe: Option<String>,
    cwd: &PathBuf,
    file: PathBuf,
    write: impl FnOnce(&PathBuf, &str) -> std::io::Result<()>,
) -> Result<Option<(Vec<String>, PathBuf)>, String> {
    if disabled {
        return Ok(None);
    }
    let server = server.ok_or_else(|| {
        "桌面桥未挂载：mcp-server.cjs 不在场（打包资源或开发目录均未找到）".to_string()
    })?;
    // RT-27①：in-app agent 走**本进程实例管**（同工程双窗＝两进程，根管只一根先起先得——
    // ⛔ 让 agent 按根推导管名＝审批卡弹到别人窗）。mcp-server.cjs 吃 `--pipe` 显式覆盖。
    // 本机信任域①：管名带每进程 nonce（外部推不出来）——nonce 缺席＝桥没起，禁止无桥裸跑。
    let inst_pipe = inst_pipe.ok_or_else(|| "桌面桥未挂载：本进程实例管 nonce 缺席".to_string())?;
    let cfg = json!({
        "mcpServers": {
            "verilog-visualizer": {
                "command": node_bin(),
                "args": [server.to_string_lossy(), "--project", cwd.to_string_lossy(), "--pipe", inst_pipe]
            }
        }
    });
    if let Err(error) = write(&file, &cfg.to_string()) {
        // 写失败可能已经留下半颗文件；不能让后续轮次误读含私有管名的假配置。
        let _ = std::fs::remove_file(&file);
        return Err(format!("桥配置写不进临时档（{}）：{error}", file.display()));
    }
    Ok(Some((
        vec![
            "--mcp-config".to_string(),
            file.to_string_lossy().to_string(),
            "--strict-mcp-config".to_string(),
        ],
        file,
    )))
}

/// 返回 `Some((args, 配置档))`＝桥配置就位；`Ok(None)`＝仅显式 `VV_DISABLE_MCP` 对比模式；
/// `Err(reason)`＝缺桥、缺 nonce 或写配置失败，调用方必须在 spawn 前上屏并结束本轮。
fn claude_mcp_args(
    app: &AppHandle,
    cwd: &PathBuf,
) -> Result<Option<(Vec<String>, PathBuf)>, String> {
    let disabled = std::env::var("VV_DISABLE_MCP").is_ok();
    if disabled {
        return Ok(None);
    }
    let server = mcp_server_path(app);
    // RT-27①：in-app agent 走**本进程实例管**。nonce 缺席不能静默降级成无桥裸跑。
    let inst_pipe =
        crate::mcpserver::pipe_name_for_instance(&cwd.to_string_lossy(), std::process::id());
    claude_mcp_args_with(
        disabled,
        server,
        inst_pipe,
        cwd,
        claude_mcp_config_path(),
        |file, payload| std::fs::write(file, payload),
    )
}

fn claude_mcp_failure_event(run_id: &str, reason: &str) -> Value {
    json!({
        "vvh": "push",
        "op": "agent",
        "event": {
            "sessionId": run_id,
            "type": "error",
            "message": format!("本轮没起：Claude MCP 桥未能就位——{reason}。已停止本轮，禁止无桥裸跑；请修复后重试。")
        }
    })
}

fn claude_mcp_notice(posture: &Posture, mcp_disabled: bool) -> Option<String> {
    if mcp_disabled {
        let tools = if posture.gated {
            "原生 Edit／MultiEdit／Write／NotebookEdit／Bash 本轮已禁用，桌面桥也未挂载"
        } else {
            "权限完全交给 Claude CLI，本轮没有桌面桥工具或桌面审批兜底"
        };
        return Some(format!("注意：VV_DISABLE_MCP 已显式设置：本轮 Claude 按无桥对比模式裸跑，桌面桥未挂载；{tools}。"));
    }
    if posture.mode == "acceptEdits" {
        return Some("说明：acceptEdits 不等于桌面桥自动写入，也不等于 bypassPermissions：原生 Edit／MultiEdit／Write／NotebookEdit／Bash 仍禁用；桥上的编辑与覆写继续走既有审批，shell、删除、导入和系统操作也不会自动放行。".to_string());
    }
    None
}

struct ActiveRun {
    cancelled: AtomicBool,
    completed: AtomicBool,
    child: Mutex<Option<Child>>,
    #[cfg(windows)]
    job: Mutex<Option<Arc<crate::process::JobGuard>>>,
}

impl ActiveRun {
    fn attach(&self, child: Child, #[cfg(windows)] job: Option<Arc<crate::process::JobGuard>>) {
        #[cfg(windows)]
        self.job
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .clone_from(&job);
        self.child
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .replace(child);
    }

    fn wait(&self) -> Option<std::process::ExitStatus> {
        loop {
            let mut slot = self.child.lock().unwrap_or_else(|p| p.into_inner());
            let Some(child) = slot.as_mut() else {
                return None;
            };
            match child.try_wait() {
                Ok(Some(status)) => {
                    slot.take();
                    return Some(status);
                }
                Ok(None) => drop(slot),
                Err(_) => return None,
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    }

    fn terminate(&self) {
        let child = self.child.lock().unwrap_or_else(|p| p.into_inner()).take();
        #[cfg(windows)]
        {
            let job = self.job.lock().unwrap_or_else(|p| p.into_inner()).take();
            if let Some(job) = job {
                let _ = job.terminate_tree_and_wait(1000);
                return;
            }
        }
        if let Some(mut child) = child {
            let _ = child.kill();
        }
    }
}

static ACTIVE_RUNS: std::sync::LazyLock<Mutex<HashMap<String, Arc<ActiveRun>>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

struct ActiveRunGuard {
    session_id: String,
    run: Arc<ActiveRun>,
}

impl Drop for ActiveRunGuard {
    fn drop(&mut self) {
        self.run.completed.store(true, Ordering::SeqCst);
        let mut runs = ACTIVE_RUNS.lock().unwrap_or_else(|p| p.into_inner());
        if runs
            .get(&self.session_id)
            .is_some_and(|r| Arc::ptr_eq(r, &self.run))
        {
            runs.remove(&self.session_id);
        }
    }
}

fn active_run_insert(session_id: &str) -> Arc<ActiveRun> {
    let run = Arc::new(ActiveRun {
        cancelled: AtomicBool::new(false),
        completed: AtomicBool::new(false),
        child: Mutex::new(None),
        #[cfg(windows)]
        job: Mutex::new(None),
    });
    ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(session_id.to_string(), run.clone());
    run
}

pub fn has_active_run(session_id: Option<&str>) -> bool {
    let runs = ACTIVE_RUNS.lock().unwrap_or_else(|p| p.into_inner());
    runs.iter().any(|(id, run)| {
        session_id.map_or(true, |wanted| wanted == id) && !run.completed.load(Ordering::SeqCst)
    })
}

pub fn abort_run(session_id: &str) -> bool {
    let run = ACTIVE_RUNS
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .get(session_id)
        .cloned();
    let Some(run) = run else { return false };
    run.cancelled.store(true, Ordering::SeqCst);
    // 直接臂的桥审批只有子进程 PID，无法安全归属到会话；停止时按拒绝结算，避免放行后继续写盘。
    let _ = crate::approval::deny_all_pending();
    run.terminate();
    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(1500);
    while !run.completed.load(Ordering::SeqCst) {
        let left = deadline.saturating_duration_since(std::time::Instant::now());
        if left.is_zero() {
            return false;
        }
        std::thread::sleep(left.min(std::time::Duration::from_millis(20)));
    }
    true
}

/// 跑一轮 agent：spawn 子进程、流式解析 NDJSON、逐事件 emit。不阻塞调用方（detach 一个线程）。
pub fn run(app: AppHandle, cwd: PathBuf, args: Value) {
    let session_id = args
        .get("sessionId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let prompt = args
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    // 起进程的那一颗与面板念的那一颗是**同一颗**（`effective`＝本窗口按过的 > 工程档点名的 > mock）。
    // ⛔ 在这里再抄一份默认值：那正是"屏幕说 aider 而 spawn 起 mock"的成形处（R200／#115 后半）。
    // R309：那颗「本窗口按过」现在**自己也要被问一次**——它是下面那道上屏闸的判据，⛔ 再折进 effective 里看不见。
    // R5（15 号档乙·生命周期）：「按过」按根分槽——换根后别根的槽⛔ 串门（配置与同意随根走）。
    let picked = picked_at(&cwd);
    let window_picked = window_picked_at(&cwd);
    let cfg = effective_with(picked.clone(), &cwd);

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

    // R309／#139 余半（安全）：桌面壳⛔「工作区信任」那颗概念，而**工程自带的那份 `.vscode/settings.json`**
    // 能把后端点成一颗放开姿态（现读：aider＝`--yes-always` 且它⛔ 接我们的桥 ⇒ 改动全自动同意、
    // 既不过桥的闸也⛔ 进 .vv/audit 那本账；claude 若被档里写成 `bypassPermissions` 同形）。
    // 从下载来的工程里读出一颗「放开」＝这一侧没人在场点过头 ⇒ 当场拒起，⛔ 让一句注释替它作保。
    // 要真用：在本窗口的面板里亲手选一次那颗后端——那一下＝在场同意，之后每轮照旧直跑（⛔ 每轮追问）。
    if ungated_without_consent(&window_picked, &cfg) {
        let why = format!(
            "⛔ 本轮没起：后端「{}」由**这份工程自己的配置**点名，而它的姿态是放开的（{}）——原生改动不过闸、不进账。桌面壳⛔ 工作区信任那颗概念（ 定的口径），所以这一发要你先在**本窗口的 AI 助手面板里亲手选一次这颗后端**（那一下＝你本人在场同意），之后照旧直跑。",
            cfg.backend.id(),
            posture.mode
        );
        crate::audit::log(
            &cwd,
            "agentRun",
            crate::gates::verdict_for("NOT_APPROVED"),
            0,
            &crate::audit::trace_id(),
            &args,
            Some(why.as_str()),
            "desktop",
            "ui",
        );
        let _ = app.emit(
            "vvh-message",
            json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": session_id, "type": "error", "message": why,
            }}),
        );
        return;
    }

    // R310／#199：这一轮"给了多大面"从这一刻起**在账上读得到**（扩展壳 R188 已有这一行，桌面此前⛔）。
    // 挂在拒起之后、spawn 之前＝"没跑的那轮"不会留下一行假装给过面；真起不来（PATH 缺那颗可执行）也已落账，
    // 因为这一行说的是**宿主交出多大面**，与子进程后来怎样无关（两壳同一口径＝`dispatch.ts` 也是 spawn 前落）。
    crate::audit::log_ref(
        &cwd,
        "agentRun",
        "agent.posture",
        "auto",
        0,
        &crate::audit::trace_id(),
        &json!({}),
        Some(&posture_note(cfg.backend.id(), &posture, raw_cli)),
        "desktop",
        "ui",
    );

    // Agent 地基线（批①）：opencode 臂⛔ 走「每轮一进程」那套（会话活在长驻 server 里）——
    // 管理面独立成 agent_oc.rs；首轮开场白归 sidecar（按 `resumed` 只念一次，R667bs），
    // 这里⛔ 每轮再塞一遍引擎自述。账照上面那行落（posture 四键两壳同形），⛔ 为这颗臂另开账格式。
    if matches!(cfg.backend, AgentBackend::Opencode) {
        // 模型链：面板模型框（configure 的 config.model）→ 每轮 prompt 的 model 字段
        // （sidecar 解析序 cmd＞env＞argv＞内嵌默认——UI 现改现用，⛔ 靠环境变量）。
        let mut oc_args = args.clone();
        if let Some(m) = &cfg.model {
            if !m.trim().is_empty() {
                oc_args["ocModel"] = json!(m);
            }
        }
        let custom_api = cfg.api_key.as_deref().is_some_and(|s| !s.trim().is_empty())
            || cfg
                .base_url
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty());
        if custom_api && cfg.model.as_deref().unwrap_or("").trim().is_empty() {
            oc_args["ocModel"] = json!("vv-custom/default");
        }
        crate::agent_oc::run(app, cwd, oc_args, cfg);
        return;
    }

    // F4（#12）：工作现场折进 prompt 尾部（排版＝format_context_block——sidecar formatContextBlock 的镜像，
    // 同一颗折叠两壳同形）；⚙ 回执上屏念出随行了什么（⛔ 悄悄带数据出屏——sidecar 同款）。
    // opencode 臂已在上方转调（它的排版归 sidecar 同一颗正本——这里⛔ 再折一遍）。
    let mut prompt = prompt;
    let mut context_summary: Option<String> = None;
    if let Some((block, summary)) =
        format_context_block(&args.get("context").cloned().unwrap_or(Value::Null))
    {
        prompt = format!("{prompt}\n\n{block}");
        context_summary = Some(summary);
    }

    // R6（15 号档乙·生命周期）：prompt 那颗 argv 元素的字帽（Windows 命令行 32K 上限——
    // 现场块有帽而 prompt 本体零帽＝长文起手 spawn 失败那颗病灶）。截断说破（thread 里 ✂ 句）。
    let (capped_prompt, prompt_truncated) = cap_prompt_arg(&prompt, prompt_arg_cap());
    prompt = capped_prompt;

    // F3（#12）：会话连续——claude 存着上一轮的 session_id 就 --resume 续（首轮⛔ 带；aider/mock 无此概念）。
    // 续没续要上屏（↻ 句进 thread 发）——⛔ 悄悄换会话语境。
    let resume_sid = if matches!(cfg.backend, AgentBackend::Claude) {
        // R5：按根取链——别根的会话⛔ 续（旧形单槽：换根后 --resume 到旧工程的会话＝续错看得见）。
        claude_resume_sid(
            &LAST_CLAUDE_SESSION
                .lock()
                .unwrap_or_else(|p| p.into_inner()),
            &cwd,
        )
    } else {
        None
    };

    // R7：claude 臂的桥配置档（每轮一颗——Claude 臂下面的 match 里填；线程收尾 remove_file）。
    let mut mcp_cfg_file: Option<PathBuf> = None;
    let mut mcp_disabled = false;

    let (cmd, cmd_args, api_key_env, base_url_env): (
        String,
        Vec<String>,
        Option<String>,
        Option<String>,
    ) = match cfg.backend {
        AgentBackend::Opencode => unreachable!("opencode 臂已在上方分支转调 agent_oc——走不到这里"),
        AgentBackend::Mock => {
            let script = mock_script(&app).to_string_lossy().to_string();
            (
                node_bin(),
                vec![script, prompt.clone(), cwd.to_string_lossy().to_string()],
                None,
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
            (
                executable_for(&AgentBackend::Aider, |k| std::env::var(k).ok()),
                a,
                None,
                None,
            )
        }
        AgentBackend::Claude => {
            let mut a = vec![
                "-p".to_string(),
                prompt.clone(),
                "--output-format".to_string(),
                "stream-json".to_string(),
                // R2（15 号档乙）：print 模式 stream-json 的官方成套旗（docs/en/headless：「Use
                // `--output-format stream-json` with `--verbose`」）——旧版 CLI 缺它起手即死
                // （报错句还误指路 PATH）；新版带上无害。真机一发核对仍挂起（本机无 claude CLI）。
                "--verbose".to_string(),
                "--permission-mode".to_string(),
                posture.mode.clone(),
            ];
            // 2026-11-23 用户报障②：claude CLI 原生 --model 旗——旧形臂上**没接**这颗，
            //  而 UI 注释宣称「claude＝--model」＝话术跑在能力前头（模型框对 claude 整个 disabled）。
            //  现接上：model 有值带旗，缺席照旧吃 CLI 自身默认。
            if let Some(m) = &cfg.model {
                a.push("--model".to_string());
                a.push(m.clone());
            }
            // 有闸姿态＝摘原生写面（R23：变参多 token——官方文档定谳，见 disallowed_tools_args 注）
            a.extend(disallowed_tools_args(posture.gated));
            // R161：默认接自家 mcp 桥（有闸有账的那批工具，名单与颗数由 `sys.listTools` 现报）；
            // VV_DISABLE_MCP 只保留显式对比裸跑。其余缺桥／缺 nonce／写配置失败一律 fail-closed。
            let (mcp_args, mcp_cfg) = match claude_mcp_args(&app, &cwd) {
                Ok(Some((args, file))) => (args, Some(file)),
                Ok(None) => {
                    mcp_disabled = true;
                    (Vec::new(), None)
                }
                Err(reason) => {
                    let _ = app.emit(
                        "vvh-message",
                        claude_mcp_failure_event(&session_id, &reason),
                    );
                    return;
                }
            };
            mcp_cfg_file = mcp_cfg;
            a.extend(mcp_args);
            // F3：--resume 续上轮（存着才带——首轮⛔ 带）
            a.extend(resume_args(resume_sid.as_deref()));
            (
                executable_for(&AgentBackend::Claude, |k| std::env::var(k).ok()),
                a,
                cfg.api_key.clone(),
                cfg.base_url.clone(),
            )
        }
    };

    // 一句上屏的真话（ChatPanel 现成渲染 `text` 事件，SPA 零改动）——**按姿态说**，⛔ 三档共用一句旧文案。
    // 旧那句说"改动不进门禁、也不落 .vv/audit"，而 R188 之后有闸姿态下它根本改不了文件：
    // 屏幕上留一句过期但"听起来更危险"的话，与留一句假安全一样是错的那一面。
    // Claude 的 acceptEdits／显式摘桥另有专用说明：⛔ 再借用「桥已就位」或「原生自动接受编辑」误导。
    let mcp_notice = if matches!(cfg.backend, AgentBackend::Claude) {
        claude_mcp_notice(&posture, mcp_disabled)
    } else {
        None
    };
    let posture_line: Option<String> = if let Some(line) = mcp_notice {
        Some(line)
    } else if !raw_cli {
        None
    } else if posture.gated {
        Some(if posture.unknown {
            format!(
                "⚠ permissionMode「{}」不在 Claude Code 认得的档位名单里（现读：{}）；本轮按 {} 起。已收窄原生写面（Edit／Write／NotebookEdit／Bash 一律拒绝）：agent 经桌面桥读写这个工程（注册表现读 {} 颗，见 sys.listTools；写面要在屏审批卡上有人点头）。",
                posture.requested,
                PERMISSION_MODES.join(" / "),
                posture.mode,
                crate::mcpserver::registry_len()
            )
        } else {
            // R227／#118＋#150：这句是发给 agent 的**进路文本**，旧版手写了两份数——"写面三颗
            // （fs.writeTextFile／host.copyToSandbox／host.setDocBindings）"（现读：那三颗里只有第一颗要点头，
            // 名单早已不符）与"540s 超时"（帽的正本＝`approval.rs::APPROVAL_TIMEOUT_SECS`）。
            // 口径同 #150：数与名单一律现算，句里只指档位名。
            let approving = crate::mcpserver::approving_ids();
            let gate = if approving.is_empty() {
                "本桌面壳现读⛔ 需要点头的在册工具（名单＝sys.listTools 现报）".to_string()
            } else {
                format!(
                    "{} 颗（{}）要在屏审批卡上有人点\"允许\"才动手",
                    approving.len(),
                    approving.join("／")
                )
            };
            format!("⚠ 桌面壳自带桥已就位（R163-C）：agent 经注册表 {} 颗看着这个工程（sys.listTools 现读清单；每枪进 .vv/audit 账，subject=agent）。要人点头的在册工具：{}——没人点头或 {}s 超时＝拒（fail-closed）。原生写面本轮已收窄（Edit／Write／NotebookEdit／Bash 一律拒绝）。要免审批的放开得明确设 permissionMode=\"bypassPermissions\"（那句也照样上屏）。", crate::mcpserver::registry_len(), gate, crate::approval::APPROVAL_TIMEOUT_SECS).to_string()
        })
    } else {
        Some("⚠ 本轮 agent 放开在跑（claude＝bypassPermissions，aider＝--yes-always）：原生工具不做任何安全确认——它若用原生 Write/Bash 改文件，既不过桥的闸、也⛔ 进 .vv/audit 那本账（桥上的只读注册表照有账，但它⛔ 必经）。".to_string())
    };

    let active_run = active_run_insert(&session_id);
    thread::spawn(move || {
        let _run_guard = ActiveRunGuard {
            session_id: session_id.clone(),
            run: active_run.clone(),
        };
        if active_run.cancelled.load(Ordering::SeqCst) {
            return;
        }
        if let Some(line) = posture_line {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "agent", "event": {
                    "sessionId": session_id.clone(),
                    "type": "text",
                    "text": line,
                }}),
            );
        }
        // F4：⚙ 回执——现场随行了什么念出来（⛔ 悄悄带数据出屏；sidecar 同款句）
        if let Some(summary) = &context_summary {
            let _ = app.emit(
                "vvh-message",
                json!({ "vvh": "push", "op": "agent", "event": {
                    "sessionId": session_id.clone(),
                    "type": "text",
                    "text": format!("⚙ 工作上下文：{summary}\n"),
                }}),
            );
        }
        // R6：截断说破（⛔ 悄悄丢正文）
        if prompt_truncated {
            let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": session_id.clone(),
                "type": "text",
                "text": "✂ 消息太长，已截断（Windows 命令行 32K 上限）——长文请写进文件让助手读取。\n",
            }}));
        }
        // F3：↻ 续上轮念出来（⛔ 悄悄换会话语境；sid 只露前 8 位＝可核对不泄密面）
        if let Some(sid) = &resume_sid {
            let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": {
                "sessionId": session_id.clone(),
                "type": "text",
                "text": format!("↻ 续上轮会话（session_id 前 8 位：{}）\n", sid.chars().take(8).collect::<String>()),
            }}));
        }
        let mut command = Command::new(&cmd);
        // AG-H3／卷七十五：同一句老规矩（mcpserver.rs 两处同款在案）——aider/claude/opencode
        // 全是 console 型 exe，打包 GUI 壳不压 CREATE_NO_WINDOW ＝黑窗闪驻；尺＝tests/unit/spawnFlags.test.ts。
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        command
            .args(&cmd_args)
            .current_dir(&cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(key) = &api_key_env {
            command.env("ANTHROPIC_API_KEY", key);
        }
        // 自定义网关（用户报障②）：claude CLI 官方 ANTHROPIC_BASE_URL env——有值才注入，
        //  缺席＝吃 CLI 自身默认端点（⛔ 空串顶掉官方地址）。
        if let Some(url) = &base_url_env {
            if !url.trim().is_empty() {
                command.env("ANTHROPIC_BASE_URL", url.trim());
            }
        }

        match command.spawn() {
            Ok(child) => {
                if active_run.cancelled.load(Ordering::SeqCst) {
                    let mut child = child;
                    let _ = child.kill();
                    return;
                }
                let mut child = child;
                let stdout = child.stdout.take();
                let stderr = child.stderr.take();
                let app2 = app.clone();
                let sid = session_id.clone();
                let mut done = false;

                // R9（15 号档乙组处方·三臂 watchdog）：子进程整树挂进 KILL_ON_JOB_CLOSE 的
                // Job Object（A39 兑现——exe 一死整树随收，claude 手底下起的 MCP stdio 子进程
                // 不再成孤儿）。挂不上只降保险丝（⛔ 为它否掉进程本身），照实记日志——
                // agent_oc.rs sidecar 臂同款纪律。
                #[cfg(windows)]
                let job = match crate::process::assign_kill_on_close_job(&child) {
                    Ok(j) => Some(std::sync::Arc::new(j)),
                    Err(e) => {
                        eprintln!(
                            "[vv-agent] Job Object 挂不上（保险丝缺，watchdog 收口退化）：{e}"
                        );
                        None
                    }
                };
                active_run.attach(
                    child,
                    #[cfg(windows)]
                    job.clone(),
                );
                if active_run.cancelled.load(Ordering::SeqCst) {
                    active_run.terminate();
                    return;
                }
                // R9：watchdog 共享账——「最后输出时刻」读循环每行拨表（OverCap 也是活动证据）；
                // done/finished 让 watchdog 终态拍内收手；tripped 拦 close 兜底双发（watchdog 的
                // error 就是终态，⛔ 同一轮再补一句「异常退出」）。
                let last_output =
                    std::sync::Arc::new(std::sync::atomic::AtomicI64::new(unix_now_secs()));
                let done_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let finished = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let tripped = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                #[cfg(windows)]
                if let Some(job) = job {
                    let last_output_w = std::sync::Arc::clone(&last_output);
                    let done_w = std::sync::Arc::clone(&done_flag);
                    let finished_w = std::sync::Arc::clone(&finished);
                    let tripped_w = std::sync::Arc::clone(&tripped);
                    let active_w = std::sync::Arc::clone(&active_run);
                    let app_w = app.clone();
                    let sid_w = session_id.clone();
                    std::thread::spawn(move || {
                        let started = std::time::Instant::now();
                        loop {
                            if done_w.load(Ordering::Relaxed)
                                || finished_w.load(Ordering::Relaxed)
                                || active_w.cancelled.load(Ordering::SeqCst)
                            {
                                break;
                            }
                            std::thread::sleep(std::time::Duration::from_millis(WATCHDOG_TICK_MS));
                            let idle = (unix_now_secs()
                                - last_output_w.load(std::sync::atomic::Ordering::Relaxed))
                            .max(0) as u64;
                            // 判据在纯函数里（行为测试在测试模块）——软帽带审批感知
                            // （approval::pending_count()>0＝合法静默不杀），硬帽无条件。
                            let Some(tag) = watchdog_verdict(
                                started.elapsed().as_secs(),
                                idle,
                                crate::approval::pending_count(),
                                done_w.load(std::sync::atomic::Ordering::Relaxed),
                                finished_w.load(std::sync::atomic::Ordering::Relaxed),
                            ) else {
                                continue;
                            };
                            // 收口：Job terminate 整树（claude＋它起的 MCP stdio 子进程一锅端）
                            // ＋emit error 终态；close 兜底被 tripped 拦——双发⛔。
                            let _ = job.terminate_tree_and_wait(5000);
                            tripped_w.store(true, std::sync::atomic::Ordering::Relaxed);
                            let message = if tag == "hard" {
                                format!("agent 运行超 {} 分钟硬帽（{}s），强制收口——进程树已终止；可重试。", WATCHDOG_HARD_SECS / 60, WATCHDOG_HARD_SECS)
                            } else {
                                format!("agent 无输出 {}s 且无挂起审批，判挂死收口（软帽 {}s）——进程树已终止；可重试。", idle, WATCHDOG_SOFT_SECS)
                            };
                            let _ = app_w.emit(
                                "vvh-message",
                                json!({ "vvh": "push", "op": "agent", "event": {
                                "sessionId": sid_w, "type": "error", "message": message,
                            } }),
                            );
                            break;
                        }
                    });
                }

                // R458 / zcode-found 02-N4：旧形「stdout 读到底 → 才 read_to_string(stderr)」
                // 在 stderr 写满管道缓冲时父子互等（agent 卡死无输出、panic hook 也不响）。
                // 照 mcpserver.rs::run_shell 的双读线程：stdout 循环开跑前先把 stderr 抽干。
                let err_thread = stderr.map(|mut err| {
                    std::thread::spawn(move || {
                        let mut s = String::new();
                        let _ = err.read_to_string(&mut s);
                        s
                    })
                });

                if let Some(out) = stdout {
                    let mut reader = BufReader::new(out);
                    loop {
                        // R3/R4（15 号档乙组）：NDJSON 读行纪律——帧帽/BOM/lossy UTF-8/CR 剥壳全在
                        // read_ndjson_line 里（行为级测试在册）；旧 `reader.lines()` 遇一个坏字节
                        // `Err(_) => break` 折「成功 done」的病理退役。
                        let line = match read_ndjson_line(&mut reader, MAX_AGENT_LINE) {
                            // R9：每行拨表——「有输出」是活着的证据（watchdog 软帽从这颗账起算）。
                            Ok(ReadLineOutcome::Line(l)) => {
                                last_output
                                    .store(unix_now_secs(), std::sync::atomic::Ordering::Relaxed);
                                l
                            }
                            Ok(ReadLineOutcome::OverCap(dropped)) => {
                                // R9：过帽丢弃也是活动证据——照样拨表。
                                last_output
                                    .store(unix_now_secs(), std::sync::atomic::Ordering::Relaxed);
                                // R4：帧过帽说破丢弃，后续帧照读（mcpserver「连接照活」同款语义）。
                                let _ = app2.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": {
                                    "sessionId": sid.clone(), "type": "error",
                                    "message": format!("agent stdout 单行超帧帽：该行 {dropped}B 超过 {}B 帽已丢弃，后续帧照读。装不下的产物请分帧输出或直接写盘。", MAX_AGENT_LINE),
                                } }));
                                continue;
                            }
                            Ok(ReadLineOutcome::Eof) => break,
                            // 真 I/O 错＝管道真断；close 兜底取真 status 报，⛔ 静默折成功。
                            Err(_) => break,
                        };
                        // F3：捕 session_id（翻译前——翻译层把 system 帧吃掉，sid 只有原始行上有）。
                        // R5：按根记账——这条链属于当下这颗根（别根的槽⛔ 串门）。
                        if let Ok(v) = serde_json::from_str::<Value>(&line) {
                            if let Some(found) = session_id_of_frame(&v) {
                                let mut slots = LAST_CLAUDE_SESSION
                                    .lock()
                                    .unwrap_or_else(|p| p.into_inner());
                                slots.retain(|(r, _)| r != &cwd);
                                slots.push((cwd.clone(), found));
                            }
                        }
                        // F1：先过翻译层（assistant→text/tool_use、result→done、aider 文本→text、
                        // 内部帧吃掉、六型直出透传）——done 判定吃**翻译后**的流（翻译产的 done
                        // 让 close 兜底那句不再补＝终态只发一次）。
                        for mut e in translate_stream_line(&line) {
                            if e.get("type").and_then(|v| v.as_str()) == Some("done") {
                                done = true;
                                // R9：终态已发——watchdog 收手（软帽不抢发）。
                                done_flag.store(true, std::sync::atomic::Ordering::Relaxed);
                            }
                            if let Some(obj) = e.as_object_mut() {
                                obj.entry("sessionId")
                                    .or_insert_with(|| Value::String(sid.clone()));
                            }
                            let _ = app2.emit(
                                "vvh-message",
                                json!({ "vvh": "push", "op": "agent", "event": e }),
                            );
                        }
                    }
                }

                if let Some(handle) = err_thread {
                    let s = handle.join().unwrap_or_default();
                    if !s.trim().is_empty() {
                        let _ = app2.emit(
                            "vvh-message",
                            json!({ "vvh": "push", "op": "agent", "event": { "sessionId": sid.clone(), "type": "text", "text": s } }),
                        );
                    }
                }

                // 终态只发一次：子进程自己发了 done 就不再补；否则由 close 兜底。
                // R456（MCP 审查 P0）：旧形无条件补 `done` 且硬编码 `exitCode: 0`——子进程
                // 崩溃/被杀/CLI 不存在（从没发过 done）被报成「成功完成」，前端只看到一场
                // 静默的空对话。现在取真 status：成功才补 done，失败补 error 让上层 reject，
                // 并把真实退出码（取不到信号终止时给 -1）带在话里。
                let status = active_run.wait();
                // R9：进程已终——watchdog 收摊（⛔ 这之后再触发收口/发终态）。
                finished.store(true, std::sync::atomic::Ordering::Relaxed);
                let cancelled = active_run.cancelled.load(Ordering::SeqCst);
                let exit_code = status.and_then(|s| s.code()).unwrap_or(-1);
                let success = status.map(|s| s.success()).unwrap_or(false);
                // R7：每轮一颗的桥配置档收走（TEMP ⛔ 积尸——档里写着管名；子进程已退出＝它不会再读）。
                if let Some(f) = &mcp_cfg_file {
                    let _ = std::fs::remove_file(f);
                }
                if !done && !cancelled && !tripped.load(std::sync::atomic::Ordering::Relaxed) {
                    if success {
                        let _ = app2.emit(
                            "vvh-message",
                            json!({ "vvh": "push", "op": "agent", "event": { "sessionId": sid, "type": "done", "exitCode": exit_code } }),
                        );
                    } else {
                        let _ = app2.emit(
                            "vvh-message",
                            json!({ "vvh": "push", "op": "agent", "event": {
                                "sessionId": sid, "type": "error",
                                "message": format!("agent 子进程异常退出（exitCode={exit_code}），没有返回完成事件——这一轮没有结果。"),
                            } }),
                        );
                    }
                }
            }
            Err(e) => {
                // R6：指路按错误类别说真话（⛔ 一律指路 PATH＝误归因——长命令行撞 Windows
                // 32K 上限也被说成「没装」）。
                let hint = spawn_failure_hint(&e);
                // R7：spawn 失败＝claude 从没读到这份档——当场收走（⛔ 等 TEMP 自清）。
                if let Some(f) = &mcp_cfg_file {
                    let _ = std::fs::remove_file(f);
                }
                if active_run.cancelled.load(Ordering::SeqCst) {
                    return;
                }
                let _ = app.emit(
                    "vvh-message",
                    json!({ "vvh": "push", "op": "agent", "event": { "sessionId": session_id, "type": "error", "message": format!("启动 agent 失败: {e}——{hint}") } }),
                );
            }
        }
    });
}

/// 连接探针只有这一份 JS 正本：dev/release 资源在场时直接运行 sidecar/test-connection.mjs；
/// 旧打包配置未收录该脚本时，编译同一文件作兜底（⛔ 在 Rust 里另抄一套协议）。
const AGENT_CONNECTION_PROBE_SOURCE: &str = include_str!("../../sidecar/test-connection.mjs");

fn connection_script_in(
    exists: impl Fn(&std::path::Path) -> bool,
    resource_dir: Option<PathBuf>,
    manifest_dir: &std::path::Path,
    prefer_resource: bool,
) -> Option<PathBuf> {
    let resource = resource_dir.map(|dir| dir.join("sidecar").join("test-connection.mjs"));
    let repo = manifest_dir
        .join("..")
        .join("sidecar")
        .join("test-connection.mjs");
    if prefer_resource {
        if let Some(path) = resource.as_ref().filter(|p| exists(p)) {
            return Some(path.clone());
        }
        if exists(&repo) {
            return Some(repo);
        }
    } else {
        if exists(&repo) {
            return Some(repo);
        }
        if let Some(path) = resource.filter(|p| exists(&p)) {
            return Some(path);
        }
    }
    None
}

const AGENT_CONNECTION_HARD_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(14);

struct ConnectionInput {
    backend: String,
    model: String,
    api_key: String,
    base_url: String,
}

fn connection_text(value: &str, key: &str, max: usize) -> Result<String, &'static str> {
    let kind = match key {
        "apiKey" => "invalid_key",
        "baseUrl" => "invalid_url",
        _ => "invalid_model",
    };
    // 先查原值再 trim：换行贴在首尾也不能被 trim 吞掉。
    if value.chars().any(char::is_control) {
        return Err(kind);
    }
    let value = value.trim();
    if value.len() > max {
        return Err(kind);
    }
    Ok(value.to_string())
}

fn connection_config_string(cfg: &Value, key: &str, max: usize) -> Result<String, &'static str> {
    match cfg.get(key) {
        None | Some(Value::Null) => Ok(String::new()),
        Some(Value::String(s)) => connection_text(s, key, max),
        Some(_) => Err(match key {
            "apiKey" => "invalid_key",
            "baseUrl" => "invalid_url",
            _ => "invalid_model",
        }),
    }
}

fn connection_field_with_stored(
    draft: String,
    stored: Option<&str>,
    key: &str,
    max: usize,
) -> Result<String, &'static str> {
    if !draft.is_empty() {
        return Ok(draft);
    }
    match stored {
        Some(value) => connection_text(value, key, max),
        None => Ok(String::new()),
    }
}

fn parse_connection_input(backend: &str, config: &Value) -> Result<ConnectionInput, &'static str> {
    parse_connection_input_with_stored(backend, config, &[])
}

/// 连接测试的 null/空值是“请用内存值”，不是 set_config 的显式清空语义。
/// stored 必须已由调用方按 backend 隔离；本函数不读盘、不写 CURRENT、不碰日志。
fn parse_connection_input_with_stored(
    backend: &str,
    config: &Value,
    stored: &[AgentConfig],
) -> Result<ConnectionInput, &'static str> {
    if backend != "claude" && backend != "opencode" {
        return Err("invalid_backend");
    }
    let cfg = config.as_object().ok_or("invalid_config")?;
    if cfg.contains_key("command") {
        return Err("invalid_config");
    }
    if let Some(v) = cfg.get("permissionMode") {
        if !v.is_null() && !v.is_string() {
            return Err("invalid_config");
        }
    }
    let saved = stored.iter().rev().find(|c| c.backend.id() == backend);
    let model = connection_field_with_stored(
        connection_config_string(config, "model", 512)?,
        saved.and_then(|c| c.model.as_deref()),
        "model",
        512,
    )?;
    let draft_base_url = connection_config_string(config, "baseUrl", 4096)?;
    let base_url = connection_field_with_stored(
        draft_base_url.clone(),
        saved.and_then(|c| c.base_url.as_deref()),
        "baseUrl",
        4096,
    )?;
    let may_inherit_key = draft_base_url.is_empty()
        || same_base_url(saved.and_then(|c| c.base_url.as_deref()), Some(&base_url));
    let api_key = connection_field_with_stored(
        connection_config_string(config, "apiKey", 8192)?,
        if may_inherit_key {
            saved.and_then(|c| c.api_key.as_deref())
        } else {
            None
        },
        "apiKey",
        8192,
    )?;
    if backend == "claude" && api_key.is_empty() {
        return Err("api_key_required");
    }
    if backend == "opencode" && base_url.is_empty() {
        return Err("base_url_required");
    }
    Ok(ConnectionInput {
        backend: backend.to_string(),
        model,
        api_key,
        base_url,
    })
}

fn connection_failure(kind: &str, status: u16) -> Value {
    let message = match kind {
        "invalid_backend" => "仅支持 claude 或 opencode 后端。".to_string(),
        "invalid_config" => "连接配置格式无效。".to_string(),
        "stored_config" => "当前工程的已存连接设置无法读取。".to_string(),
        "api_key_required" => "Claude 连接测试需要 API 密钥。".to_string(),
        "base_url_required" => "OpenAI 兼容连接测试需要 HTTPS 服务地址。".to_string(),
        "invalid_url" => "仅支持有效 HTTPS 地址，且不得包含凭据、查询参数或片段。".to_string(),
        "invalid_key" => "API 密钥含有无效字符。".to_string(),
        "invalid_model" => "模型名称含有无效字符或超出长度限制。".to_string(),
        "timeout" => "连接测试超时，请检查网络、代理或服务响应。".to_string(),
        "network" => "无法连接到远端服务，请检查网络、代理或证书配置。".to_string(),
        "tls" => "远端 TLS 证书校验失败，请检查证书配置。".to_string(),
        "redirect" => "远端返回重定向；为防止凭据泄露，测试不会跟随。".to_string(),
        "body_too_large" => "远端响应超过连接测试的大小限制。".to_string(),
        "protocol" => "远端响应格式不符合该 API 协议。".to_string(),
        "runtime_unavailable" => "无法启动内置 Node 连接测试运行时。".to_string(),
        "probe_failed" => "连接测试进程失败。".to_string(),
        "invalid_response" => "连接测试返回了无效结果。".to_string(),
        "http" => match status {
            401 | 403 => format!("认证失败（HTTP {status}），请检查 API 密钥。"),
            404 | 405 | 501 => {
                format!("端点未提供模型目录接口（HTTP {status}）；测试不会发送推理请求。")
            }
            429 => format!("请求受限（HTTP {status}），请稍后重试。"),
            500..=599 => format!("远端服务错误（HTTP {status}）。"),
            _ => format!("远端拒绝连接测试（HTTP {status}）。"),
        },
        _ => "连接测试返回了无效结果。".to_string(),
    };
    json!({ "ok": false, "status": status, "message": message })
}

fn sanitize_connection_models(value: &Value, input: &ConnectionInput) -> Vec<String> {
    let Some(rows) = value.as_array() else {
        return Vec::new();
    };
    let mut models = Vec::new();
    for row in rows {
        let Some(id) = row.as_str() else {
            continue;
        };
        if id.chars().any(char::is_control) {
            continue;
        }
        let id = id.trim();
        let lower = id.to_ascii_lowercase();
        if id.is_empty()
            || id.chars().count() > 200
            || id.contains("://")
            || lower.starts_with("http%3a%2f%2f")
            || lower.starts_with("https%3a%2f%2f")
            || (!input.api_key.is_empty() && id.contains(&input.api_key))
            || (!input.base_url.is_empty() && id.contains(&input.base_url))
        {
            continue;
        }
        if !models.iter().any(|m| m == id) {
            models.push(id.to_string());
        }
    }
    models.sort();
    models.truncate(100);
    models
}

fn connection_result(raw: &Value, input: &ConnectionInput) -> Value {
    let kind = raw
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or("invalid_response");
    let status = raw
        .get("status")
        .and_then(Value::as_u64)
        .filter(|s| *s <= 599)
        .unwrap_or(0) as u16;
    if raw.get("ok").and_then(Value::as_bool) != Some(true) {
        return connection_failure(kind, status);
    }
    if kind != "models"
        || !(200..300).contains(&status)
        || !raw.get("models").is_some_and(Value::is_array)
    {
        return connection_failure("invalid_response", status);
    }
    let models = sanitize_connection_models(raw.get("models").unwrap_or(&Value::Null), input);
    let model_found = input.model.is_empty()
        || models.iter().any(|name| {
            input.model == *name
                || input.model.ends_with(&format!(":{name}"))
                || input.model.ends_with(&format!("/{name}"))
        });
    let message = if !model_found {
        "连接成功，但模型名册中未找到所选模型。"
    } else if models.is_empty() {
        "连接成功，端点未返回可用模型。"
    } else {
        "连接成功，已读取模型列表。"
    };
    json!({ "ok": true, "status": status, "message": message, "models": models })
}

fn stop_connection_child(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

fn run_connection_probe_with(
    backend: String,
    config: Value,
    node: String,
    hard_timeout: std::time::Duration,
    extra_env: &[(&str, &str)],
) -> Value {
    run_connection_probe_with_stored(backend, config, Vec::new(), node, hard_timeout, extra_env)
}

/// 探针临时脚本的收尸守卫：函数任何 return 路径都删（⛔ 逐颗 return 手写清理必漏）。
struct TempProbe(PathBuf);
impl Drop for TempProbe {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn run_connection_probe_with_stored(
    backend: String,
    config: Value,
    stored: Vec<AgentConfig>,
    node: String,
    hard_timeout: std::time::Duration,
    extra_env: &[(&str, &str)],
) -> Value {
    let input = match parse_connection_input_with_stored(&backend, &config, &stored) {
        Ok(input) => input,
        Err(kind) => return connection_failure(kind, 0),
    };
    let payload = json!({
        "backend": input.backend,
        "config": { "model": input.model, "apiKey": input.api_key, "baseUrl": input.base_url }
    })
    .to_string();
    // 探针脚本是 ESM（import.meta 主循环守卫），`-e` 内联跑不动——写 nonce 命名临时文件执行；
    // 调用行旧形 `arg("-e").arg(AGENT_CONNECTION_PROBE)` 是 include_str 换代的中断残留（E0425 正主）。
    let probe_path =
        std::env::temp_dir().join(format!("vv-probe-{}.mjs", crate::audit::trace_id()));
    let _temp_probe = TempProbe(probe_path.clone());
    if std::fs::write(&probe_path, AGENT_CONNECTION_PROBE_SOURCE).is_err() {
        return connection_failure("probe_failed", 0);
    }
    let mut command = Command::new(node);
    command
        .arg(&probe_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .env("NODE_USE_ENV_PROXY", "1");
    for (key, value) in extra_env {
        command.env(key, value);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let started = std::time::Instant::now();
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(_) => return connection_failure("runtime_unavailable", 0),
    };
    let Some(mut stdin) = child.stdin.take() else {
        stop_connection_child(&mut child);
        return connection_failure("probe_failed", 0);
    };
    if stdin.write_all(payload.as_bytes()).is_err() {
        drop(stdin);
        stop_connection_child(&mut child);
        return connection_failure("probe_failed", 0);
    }
    drop(stdin);
    let reader = child.stdout.take().map(|out| {
        thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = out.take(64 * 1024).read_to_end(&mut bytes);
            bytes
        })
    });
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {}
            Err(_) => {
                stop_connection_child(&mut child);
                return connection_failure("probe_failed", 0);
            }
        }
        if started.elapsed() >= hard_timeout {
            stop_connection_child(&mut child);
            let _ = reader.map(std::thread::JoinHandle::join);
            return connection_failure("timeout", 0);
        }
        thread::sleep(std::time::Duration::from_millis(20));
    };
    let bytes = reader
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    if !status.success() {
        return connection_failure("probe_failed", 0);
    }
    let Ok(raw) = serde_json::from_slice::<Value>(&bytes) else {
        return connection_failure("invalid_response", 0);
    };
    connection_result(&raw, &input)
}

fn connection_stored(root: &std::path::Path, backend: &str) -> Result<Option<AgentConfig>, String> {
    if let Some(current) = window_backend_at(root, backend) {
        return Ok(Some(current));
    }
    stored_selection(root, backend)
}

/// 发真实远端 HTTPS 请求；本地 agent/sidecar 是否 ready 与本结果无关。
#[tauri::command(async)]
pub async fn agent_test_connection(
    state: tauri::State<'_, crate::AppState>,
    backend: String,
    config: Value,
) -> Result<Value, String> {
    let root = state
        .project_dir
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone();
    let stored = match connection_stored(&root, &backend) {
        Ok(stored) => stored.into_iter().collect(),
        Err(_) => return Ok(connection_failure("stored_config", 0)),
    };
    Ok(tauri::async_runtime::spawn_blocking(move || {
        run_connection_probe_with_stored(
            backend,
            config,
            stored,
            node_bin(),
            AGENT_CONNECTION_HARD_TIMEOUT,
            &[],
        )
    })
    .await
    .unwrap_or_else(|_| connection_failure("probe_failed", 0)))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// R458 / zcode-found 02-N2：现场块字节帽落在 CJK 码点中间会 panic。
    /// R577／真机闭环压测实锤：`mcp_server_path` 的产物原样进子进程 argv（sidecar
    /// `--mcp-bridge` → opencode `mcp.<name>.command` → node）。Windows 的 resource_dir 从
    /// `current_exe()` 推，交回 verbatim 形态；node 的 CJS loader 不认这颗前缀＝MCP 子进程
    /// 当场死（opencode 报 `Connection closed`）⇒ 桌面壳 verilog 工具面归零、整条 AI 闭环断。
    /// 判据＝名册两档都剥净 verbatim＋命中档原样交形＋两处都没＝fail-closed 交 None。
    #[test]
    fn r577_mcp_server_path_keeps_verbatim_out_of_child_argv() {
        let dev = PathBuf::from(r"D:\repo\src-tauri\..\mcp\mcp-server.cjs");

        // ① resource 命中（现场真形：盘符 verbatim）——剥净＋指到同一颗文件。
        let drive = PathBuf::from(
            r"\\?\D:\Visual Studio Code\Something\verilog-visualizer\src-tauri\target\debug",
        );
        let got =
            mcp_server_path_in(Some(drive), dev.clone(), |_| true).expect("resource 命中要交路");
        let text = got.to_string_lossy().to_string();
        assert!(
            !text.starts_with(r"\\?\"),
            "argv 正形不许带 verbatim 前缀: {text}"
        );
        assert_eq!(
            got,
            PathBuf::from(
                r"D:\Visual Studio Code\Something\verilog-visualizer\src-tauri\target\debug\mcp\mcp-server.cjs"
            )
        );

        // ② UNC verbatim 同族（\\?\UNC\server\share → \\server\share）——正主那半颗的判据在这也生效。
        let unc = PathBuf::from(r"\\?\UNC\fileserv\share\app");
        let got =
            mcp_server_path_in(Some(unc), dev.clone(), |_| true).expect("UNC resource 命中要交路");
        assert_eq!(
            got,
            PathBuf::from(r"\\fileserv\share\app\mcp\mcp-server.cjs")
        );

        // ③ resource 缺席/没命中 ⇒ dev 退路照样过剥（两档同源，⛔ 一档净一档脏）。
        let dev_verbatim = PathBuf::from(r"\\?\E:\repo\src-tauri\..\mcp\mcp-server.cjs");
        let existed: std::cell::RefCell<Vec<String>> = std::cell::RefCell::new(vec![]);
        let got = mcp_server_path_in(None, dev_verbatim.clone(), |p| {
            existed.borrow_mut().push(p.to_string_lossy().to_string());
            p == &dev_verbatim
        })
        .expect("dev 退路要交路");
        assert!(
            !got.to_string_lossy().starts_with(r"\\?\"),
            "dev 档也要剥净: {got:?}"
        );
        // 存在性判据吃的是**剥之前**的原形（同一颗路径，⛔ 判据与 argv 各认各的）。
        assert_eq!(
            existed.borrow().len(),
            1,
            "只判该判的那颗: {:?}",
            existed.borrow()
        );

        // ④ 两处都没有＝fail-closed 口径一字不动（⛔ 无桥裸跑）。
        assert!(mcp_server_path_in(None, dev.clone(), |_| false).is_none());
        assert!(mcp_server_path_in(Some(PathBuf::from(r"C:\nowhere")), dev, |_| false).is_none());

        // ⑤ wiring 源码钉：生产那颗入口必须走纯判据（⛔ 再抄一份 resource/dev 两支）。
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("mcp_server_path_in(app.path().resource_dir().ok(), dev, |p| p.exists())"),
            "mcp_server_path 要交纯判据，别再自己走两档"
        );
    }

    /// 纯中文 recentChanges 让 CAP=12000 的切点必然落在三字节字符中间
    /// （前缀 "[工作现场·随行]\n" 是 24 字节，非 3 的倍数）。
    /// 旧形 `&block[..CONTEXT_BLOCK_CAP]` 在这一枪必 panic ⇒ agentRun 回 HOST_PANIC。
    #[test]
    fn context_block_cjk_cap_never_slices_mid_codepoint() {
        let ctx = json!({ "recentChanges": "中".repeat(5000) });
        let (block, summary) = format_context_block(&ctx).expect("中文现场要能折出块");
        assert!(
            block.contains("现场块截断"),
            "该走截断支: {}",
            block.chars().take(60).collect::<String>()
        );
        assert!(
            block.len() <= CONTEXT_BLOCK_CAP + 120,
            "截断后不该比帽长太多: {}",
            block.len()
        );
        assert!(summary.contains("最近改动"), "摘要照旧: {summary}");
        // 合法 UTF-8 是 &str 的天然保证；能 contains 就证明没在字符中间切。
        assert!(block.is_char_boundary(block.len()));
    }

    /// R200／#115 后半：**没人按过开关时**，那颗后端由工程档定（`.vscode/settings.json` 的 `verilogViz.agent.backend`）。
    /// 走的是那颗已在场的折叠出口（`protocol::get_config`＝#147 那套容忍式读法＋`shared/hostConfig.ts` 的镜像），
    /// ⛔ 为这一个键另写一份 JSON 读法＝"两壳两套真值"的老家（#116 那一族）。
    #[test]
    fn agent_settings_precedence_names_the_backend_from_the_project_file() {
        let root = std::env::temp_dir().join(format!(
            "vv-agentcfg-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let vs = root.join(".vscode");
        std::fs::create_dir_all(&vs).unwrap();
        let file = vs.join("settings.json");
        // ① 名单内的名字生效，且带注释也读得到。⚠ 那份档的**形状**跟着 `get_config_reads_the_project_settings_file`
        //   那颗同伙（`verilogViz` 底下写点分相对名）——真 VS Code 还会写整颗点分平名，那一族归 #154（开放）。
        std::fs::write(
            &file,
            "// 编辑器会往这份档里写注释\n{\"verilogViz\": {\"agent.backend\": \"aider\"}}",
        )
        .unwrap();
        assert_eq!(backend_from_project(&root).map(|b| b.id()), Some("aider"));
        assert_eq!(effective_with(None, &root).backend.id(), "aider");
        // ② 本窗口按过的那颗赢（面板那次切换＝当场意图，赢过档里的默认）
        let picked = AgentConfig {
            backend: AgentBackend::Claude,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: None,
        };
        assert_eq!(effective_with(Some(picked), &root).backend.id(), "claude");
        // ③ 名单外＝回落 mock。⚠ 这里⛔ 指望 `backend_from_project` 交回 None：折叠主人（`fold_vv_settings`）
        //   对名单外的值交回的是**默认那颗**，"没认"那句话住在 `ignored` 里（同④那颗角标读的同一份）。
        std::fs::write(&file, "{\"verilogViz\": {\"agent.backend\": \"Aidr\"}}").unwrap();
        assert_eq!(backend_from_project(&root).map(|b| b.id()), Some("mock"));
        assert_eq!(effective_with(None, &root).backend.id(), "mock");
        let ig = crate::protocol::get_config(&root)["ignored"].clone();
        assert!(
            ig.as_array()
                .map(|a| a
                    .iter()
                    .any(|x| x["key"] == "agent.backend" && x["why"] == "enum"))
                .unwrap_or(false),
            "拼错的后端名要在 `ignored` 里点名，⛔ 只默默回落：{:?}",
            ig
        );
        // ④ 那份档不在场＝mock（readout 念的是"真会起的那颗"，⛔ 把没读到说成读到了）
        std::fs::remove_file(&file).unwrap();
        assert_eq!(effective_with(None, &root).backend.id(), "mock");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// F3（#12）：session_id 捕获（system.init/result 帧）＋--resume 装配（存着才带）——
    /// 两轮共享上下文的判定件格；真打两轮归真机（claude 在场才打得通）。
    #[test]
    fn f3_session_id_captured_and_resume_assembled() {
        // 捕获：system.init／result 带 sid；assistant/文本行/无 sid 帧⇒None（⛔ 从别的帧编）
        assert_eq!(
            session_id_of_frame(&json!({"type":"system","subtype":"init","session_id":"sess-abc"})),
            Some("sess-abc".to_string())
        );
        assert_eq!(
            session_id_of_frame(&json!({"type":"result","is_error":false,"session_id":"sess-xyz"})),
            Some("sess-xyz".to_string())
        );
        assert_eq!(
            session_id_of_frame(&json!({"type":"assistant","message":{"content":[]}})),
            None,
            "assistant 帧没有 sid 可捕"
        );
        assert_eq!(
            session_id_of_frame(&json!({"type":"system","subtype":"init"})),
            None,
            "sid 缺席⇒None（不会编一颗）"
        );
        assert_eq!(
            session_id_of_frame(&json!({"type":"system","subtype":"init","session_id":""})),
            None,
            "空串＝没捕到"
        );
        // 装配：存着才带；首轮/空串⇒不带
        assert_eq!(
            resume_args(Some("sess-abc")),
            vec!["--resume".to_string(), "sess-abc".to_string()]
        );
        assert_eq!(
            resume_args(None),
            Vec::<String>::new(),
            "首轮⛔ 带 --resume"
        );
        assert_eq!(resume_args(Some("")), Vec::<String>::new());
        // 在场钉：装配真接上（claude 臂吃 resume_args）＋run 循环真捕（翻译前——翻译层吃掉 system 帧）
        // ⚠ 先切 `mod tests` 再 contains（include_str 连本格都吃进来——断言字面量里的串会让 contains 恒真＝钉瞎，名册 411 族）
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("a.extend(resume_args(resume_sid.as_deref()))"),
            "claude 臂的 --resume 装配失踪"
        );
        assert!(
            src.contains("session_id_of_frame(&v)"),
            "run 循环的 sid 捕获失踪（翻译层吃掉 system 帧⇒只能翻译前捕）"
        );
    }

    /// F4（#12）：context→[工作现场·随行] 块＝sidecar formatContextBlock 的镜像——三样例逐字钉
    /// （同一串字面在 vitest contextBlock.test.ts 钉 JS 正本＝两壳同文对拍）。
    #[test]
    fn f4_context_block_mirrors_the_sidecar() {
        // 样例A（全件：focus＋选区＋树＋最近改动）
        let a = format_context_block(&json!({
            "focus": {"path":"top.v","selection":{"startLine":3,"endLine":5,"text":"assign x=1;","truncated":false}},
            "tree": {"files":["a.v","b.djs"],"truncated":false},
            "recentChanges": "M a.v"
        })).expect("全件样例必出块");
        let want_a = "[工作现场·随行]\n当前文件：top.v\n选中 3–5 行：\n```\nassign x=1;\n```\n工程文件 2 颗：\na.v\nb.djs\n最近改动（上一轮到这轮之间的净账）：\nM a.v";
        assert_eq!(a.0, want_a, "块逐字（与 JS 正本同文——分家＝两壳两副排版）");
        assert_eq!(
            a.1,
            "当前文件 top.v・选区 3–5 行・工程树 2 个文件・最近改动 1 处"
        );
        // 样例B（树截断注）
        let b = format_context_block(
            &json!({"tree":{"files":["x.v"],"truncated":true,"truncatedBy":"files"}}),
        )
        .expect("树样例必出块");
        assert_eq!(
            b.0,
            "[工作现场·随行]\n工程文件 1 颗（截断——文件超 200 颗帽，只列前 1 颗）：\nx.v"
        );
        assert_eq!(b.1, "工程树 1 个文件");
        // 样例C（空⇒None——没采到现场⛔ 编一块）；null 同 None
        assert_eq!(format_context_block(&json!({})), None);
        assert_eq!(format_context_block(&Value::Null), None);
        // 在场钉：折进 prompt 尾部＋⚙ 回执上屏（同切测试段——⛔ 把自己数进去）
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("prompt = format!(\"{prompt}\\n\\n{block}\")"),
            "现场块没拼进 prompt 尾部"
        );
        assert!(
            src.contains("⚙ 工作上下文："),
            "⚙ 回执句失踪（随行要念出来——⛔ 悄悄带数据出屏）"
        );
    }

    #[test]
    fn direct_backends_render_only_safe_explicit_refs() {
        let out = format_context_block(&json!({
            "focus": {"path":"top.v","selection":null},
            "refs": [
                {"path":"src\\top.v","kind":"file"},
                {"path":"src/top.v","kind":"file"},
                {"path":"src/rtl","kind":"dir"},
                {"path":"../secret","kind":"file"},
                {"path":"C:/secret","kind":"file"},
                {"path":".git/config","kind":"file"},
                {"path":".vv/api.json","kind":"file"},
                {"path":".env","kind":"file"}
            ],
            "tree": {"files":["a.v"],"truncated":false,"truncatedBy":null}
        }))
        .expect("合法显式引用要出块");
        assert_eq!(out.0, "[工作现场·随行]\n当前文件：top.v\n用户指定上下文：文件 src/top.v / 目录 src/rtl\n工程文件 1 颗：\na.v");
        assert_eq!(out.1, "当前文件 top.v・用户指定 2 项・工程树 1 个文件");
        assert_eq!(
            format_context_block(&json!({"refs":[{"path":"../secret","kind":"file"}]})),
            None
        );
    }

    /// F1（P2-1）：stream-json 翻译层的六族格＋护栏三格。样例流逐行喂 translate_stream_line，
    /// 断言事件型序列与字段；反向自证＝assistant/result 帧在**旧路径**（原样透传）下产不出 text/tool_use/done。
    #[test]
    fn f1_stream_json_translates_assistant_blocks_and_result() {
        // ① assistant 帧：text 块＋tool_use 块（Bash 带 command／Write 带 file_path）各一颗
        //    ＋thinking 块（R7 新口径：💭 有脸——旧形整块吞＝思维链无处可见）
        let assistant = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"先看一眼"},{"type":"tool_use","name":"Bash","input":{"command":"cargo test"}},{"type":"tool_use","name":"Write","input":{"file_path":"src/a.rs","content":"x"}},{"type":"thinking","thinking":"先查再改"}]}}"#;
        let out = translate_stream_line(assistant);
        let types: Vec<&str> = out.iter().filter_map(|e| e["type"].as_str()).collect();
        assert_eq!(
            types,
            vec!["text", "tool_use", "tool_use", "text"],
            "assistant 帧的各块各翻各的（thinking→💭 text——R7 新口径）"
        );
        assert_eq!(out[0]["text"], json!("先看一眼"));
        assert_eq!(out[1]["tool"], json!("Bash"));
        assert_eq!(out[1]["command"], json!("cargo test"));
        assert_eq!(out[2]["tool"], json!("Write"));
        assert_eq!(out[2]["command"], json!("src/a.rs"));
        assert_eq!(
            out[3]["text"],
            json!("💭 先查再改"),
            "思维链有脸（💭 前缀＝随行叙事）"
        );
        // ② result → done（exitCode 按 is_error；usage/cost 带上＝纯加法）
        let out2 = translate_stream_line(
            r#"{"type":"result","subtype":"success","is_error":false,"session_id":"s1","usage":{"input_tokens":3},"total_cost_usd":0.01}"#,
        );
        assert_eq!(out2.len(), 1);
        assert_eq!(out2[0]["type"], json!("done"));
        assert_eq!(out2[0]["exitCode"], json!(0));
        assert_eq!(out2[0]["usage"]["input_tokens"], json!(3));
        assert_eq!(out2[0]["costUsd"], json!(0.01));
        let out2b = translate_stream_line(r#"{"type":"result","is_error":true}"#);
        assert_eq!(
            out2b[0]["exitCode"],
            json!(1),
            "is_error⇒done 的 exitCode 折 1（⛔ 把失败说成成功）"
        );
        // ③ aider 文本流（非 JSON 行）⇒原行 text 上屏；空行⇒零事件
        assert_eq!(
            translate_stream_line("aider: applied edit to src/a.rs"),
            vec![json!({ "type": "text", "text": "aider: applied edit to src/a.rs" })]
        );
        assert_eq!(translate_stream_line("   "), Vec::<Value>::new());
        // ④ claude 内部帧（system init 照旧吃）；未知 JSON 型与六型直出＝原样透传
        assert_eq!(
            translate_stream_line(r#"{"type":"system","subtype":"init","session_id":"s1"}"#),
            Vec::<Value>::new()
        );
        // A1（zcode-found 14 号档·P1）：user 帧 tool_result ⇒shell 结果事件（toolCallId 配对回填
        // 在途卡；exitCode 跟 is_error）。is_error 的 result 载体有 R1 失败脸兜底——两路不冲突。
        let tr = translate_stream_line(
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"tu_1","content":"ok","is_error":false}]}}"#,
        );
        let tr0 = tr.first().expect("tool_result 应翻出 shell 事件");
        assert_eq!(
            tr0["type"], "shell",
            "tool_result→shell 结果事件（A1）：{tr0}"
        );
        assert_eq!(tr0["stdout"], "ok", "正文直取：{tr0}");
        assert_eq!(tr0["toolCallId"], "tu_1", "配对真源：{tr0}");
        assert_eq!(tr0["exitCode"], 0, "成功态：{tr0}");
        assert_eq!(
            translate_stream_line(r#"{"type":"text","text":"mock 直出"}"#),
            vec![json!({ "type": "text", "text": "mock 直出" })],
            "六型直出透传（现用语义不能动）"
        );
    }

    /// F1 反向自证（设计稿 §4.1 点名）：assistant 事件在**旧路径**（serde parse 原样透传）下产不出
    /// text/tool_use——旧路径 type 恒＝'assistant'（前端词表外＝静默消失）；新路径必产出。两路对照＝翻译层真干活。
    #[test]
    fn f1_assistant_frame_no_longer_disappears() {
        let frame = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"hi"},{"type":"tool_use","name":"Bash","input":{"command":"ls"}}]}}"#;
        // 旧路径形状＝原样透传（翻译前的 run 循环就是 if let Ok(e)=parse⇒emit）
        let old: Vec<Value> = serde_json::from_str::<Value>(frame).into_iter().collect();
        assert!(
            old.iter().all(|e| e["type"] == "assistant"),
            "对照组成立：旧路径 type 恒 assistant＝前端静默消失"
        );
        assert!(
            old.iter()
                .all(|e| e["type"] != "text" && e["type"] != "tool_use"),
            "旧路径产不出 text/tool_use（这就是「不再消失」的反面）"
        );
        let new = translate_stream_line(frame);
        assert!(
            new.iter().any(|e| e["type"] == "text") && new.iter().any(|e| e["type"] == "tool_use"),
            "新路径必产出 text＋tool_use"
        );
    }

    /// F1 护栏③（用户拍板）：新增事件型在断线重连/回滚/中止三种收尾路径下不残留、不重复投递。
    /// 翻译件是纯函数⇒「同一行重放两遍＝两遍输出全等」（幂等＝重连重放不造新东西）；
    /// 「不重复投递」的落点＝result 翻出的 done 让 run 循环的 done 标记吃下⇒close 兜底不再补
    /// （终态一次）——那颗判定吃翻译后的流（run 里 `for e in translate_stream_line` 段的 `done = true`）。
    #[test]
    fn f1_new_event_types_are_idempotent_and_done_fires_once_semantics() {
        let line = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash","input":{"command":"ls"}}]}}"#;
        assert_eq!(
            translate_stream_line(line),
            translate_stream_line(line),
            "纯函数重放同输出＝重连/回滚重放不造新事件"
        );
        // done 单次语义的证据链：翻译产 done ⇒ run 循环置 done=true ⇒ 566 行 `if !done` 兜底不补。
        let done_ev = translate_stream_line(r#"{"type":"result","is_error":false}"#);
        assert_eq!(done_ev.len(), 1);
        assert_eq!(
            done_ev[0]["type"],
            json!("done"),
            "result⇒done：run 循环吃到它就不再补终态（双 done 闸的证据源）"
        );
        // 中止路径：abort/空产出＝翻译件零事件（没有「中止之后还往外冒」的形状）
        assert_eq!(translate_stream_line(""), Vec::<Value>::new());
    }

    /// R1（15 号档乙）：result 帧错误轮不再折成零文案 done——subtype＋错误文案（result 字段
    /// ＝额度尽/断网那句原话）透传进 done 事件（纯加法新键），前端按 exitCode!=0 渲染失败脸。
    #[test]
    fn r1_result_error_face_survives_translation() {
        // 额度尽/断网轮：is_error＋subtype＋result 文案 → done 带 subtype＋message
        let out = translate_stream_line(
            r#"{"type":"result","subtype":"error_during_execution","is_error":true,"result":"API Error: Your credit balance is too low. Add funds to continue.","usage":{"input_tokens":5}}"#,
        );
        assert_eq!(out.len(), 1);
        assert_eq!(out[0]["type"], json!("done"));
        assert_eq!(out[0]["exitCode"], json!(1));
        assert_eq!(
            out[0]["subtype"],
            json!("error_during_execution"),
            "subtype 透传＝哪一种失败说得清（max_turns/执行中失败）"
        );
        assert_eq!(
            out[0]["message"],
            json!("API Error: Your credit balance is too low. Add funds to continue."),
            "错误文案原话进 message（不会编一句冒充后端）"
        );
        assert_eq!(
            out[0]["usage"]["input_tokens"],
            json!(5),
            "usage 照带（纯加法零回归）"
        );
        // 成功轮：subtype 照带；文案⛔ 再带一遍（assistant text 块已流过＝双渲染）
        let ok = translate_stream_line(
            r#"{"type":"result","subtype":"success","is_error":false,"result":"没问题"}"#,
        );
        assert_eq!(ok[0]["subtype"], json!("success"));
        assert!(
            ok[0].get("message").is_none(),
            "成功轮的 result 文案不再带（assistant 块已流过＝双渲染）"
        );
        // 错误轮零文案（防线）：不编一句冒充（前端只渲染真带来的话）
        let bare = translate_stream_line(r#"{"type":"result","is_error":true}"#);
        assert_eq!(bare[0]["exitCode"], json!(1));
        assert!(
            bare[0].get("message").is_none(),
            "文案缺席＝不带（不会编「未知错误」冒充后端原话）"
        );
    }

    /// R2/R23（15 号档乙）：claude 装配旗标——`--verbose`（print 模式 stream-json 官方成套旗）
    /// ＋`--disallowedTools` 变参多 token（官方示例空格分隔多值：五颗工具名独立 argv 元素）。
    #[test]
    fn r2_r23_claude_flags_shape() {
        // R23：有闸＝五颗工具名各自独立 argv 元素（⛔ 拼成 'Edit,Write' 一坨＝一颗不存在的
        // 名字，一条都不命中＝fail-open——15 号档 R23 押的那注，官方文档定谳为空格分隔多值）
        assert_eq!(
            disallowed_tools_args(true),
            vec![
                "--disallowedTools",
                "Edit",
                "MultiEdit",
                "Write",
                "NotebookEdit",
                "Bash"
            ]
        );
        assert_eq!(
            disallowed_tools_args(false),
            Vec::<String>::new(),
            "bypass 姿态不摘工具面（闸的主人＝姿态本身）"
        );
        // R2 在场钉：装配真带 --verbose（同切测试段——⛔ 把自己数进去）
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("\"--verbose\".to_string()"),
            "claude 装配缺 --verbose（R2：print 模式 stream-json 官方必配——缺它旧版起手即死）"
        );
    }

    /// 名册（`shared/agentBackends.json`）里每颗 id 都要能走 `id()`↔`from_id()` 一个来回；名单外一律 `None`。
    /// 为什么钉这颗：`set_config` 旧形状是"认不到就当 mock"＝拼错一个字母屏幕上照样说"切好了"（#181 同族）。
    #[test]
    fn agent_settings_precedence_roster_ids_round_trip_and_reject_everything_else() {
        let rows = backends_table();
        assert!(
            !rows.is_empty(),
            "名册读不出＝那颗 JSON 出口坏了（不让这颗尺空手通过）"
        );
        for r in &rows {
            let id = r.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let back = AgentBackend::from_id(id)
                .unwrap_or_else(|| panic!("名册里那颗 {} 造不出枚举＝枚举臂没跟上", id));
            assert_eq!(back.id(), id);
        }
        for junk in ["Aider", "claude ", "", "gpt"] {
            assert_eq!(
                AgentBackend::from_id(junk).map(|b| b.id()),
                None,
                "名单外那颗被收下了"
            );
        }
        // 名册**真的是闸门**那一环（⛔ 只靠枚举臂）：把资格表收成两颗，第三颗就不该进得来。
        // 这一格是台架 M121 的落点——没有它，那条臂改了名册判断也照读 green＝尺聋。
        let two = serde_json::json!([{"id": "mock"}, {"id": "aider"}]);
        let rows = two.as_array().unwrap();
        assert!(
            AgentBackend::from_id_in("aider", rows).is_some(),
            "名册里有的那颗被拒了"
        );
        assert_eq!(
            AgentBackend::from_id_in("claude", rows).map(|b| b.id()),
            None,
            "名册不是闸门：裁掉 claude 之后它照样进得来"
        );
    }

    /// #139：可执行文件只由"后端表＋环境变量"决定（桌面壳⛔ 工作区信任那颗概念，等价物＝把线上传可执行文件这条路**关掉**）。
    #[test]
    fn executable_comes_from_the_table_not_from_the_wire() {
        let unset = |_k: &str| None;
        assert_eq!(executable_for(&AgentBackend::Claude, unset), "claude");
        assert_eq!(executable_for(&AgentBackend::Aider, unset), "aider");
        assert_eq!(executable_for(&AgentBackend::Mock, unset), "node");
        assert_eq!(executable_for(&AgentBackend::Opencode, unset), "opencode");
        // 环境变量认得（键名与扩展壳 `agentRuntime.ts` 那三颗同名，等式由 tauriMirror 那颗新尺钉）。
        assert_eq!(
            executable_for(&AgentBackend::Claude, |k| if k == "VV_CLAUDE_BIN" {
                Some("D:/tools/claude.exe".to_string())
            } else {
                None
            }),
            "D:/tools/claude.exe"
        );
        assert_eq!(
            executable_for(&AgentBackend::Opencode, |k| if k == "VV_OPENCODE_BIN" {
                Some("D:/tools/opencode.exe".to_string())
            } else {
                None
            }),
            "D:/tools/opencode.exe"
        );
        // 空串／纯空白＝按"没设"处理：把 "" 送进 `Command::new` 是 ENOENT，而用户想说的是"清空"——两种都不是好下落。
        assert_eq!(
            executable_for(&AgentBackend::Aider, |_| Some("   ".to_string())),
            "aider"
        );
    }

    /// 线上来的一句 `command`＝当场拒，且要说清替代路；⛔ 静默收下又⛔ 用它（那是"写了没人吃"的反面：写了会出事）。
    #[test]
    fn agent_config_refuses_a_wire_supplied_executable() {
        let root = std::env::temp_dir().join(format!(
            "vv-agentcfg-reject-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let good = set_config(
            &root,
            json!({ "backend": "claude", "config": { "model": "sonnet" } }),
        );
        assert!(good.is_ok(), "正常配置该收下：{:?}", good.err());
        let bad = set_config(
            &root,
            json!({ "backend": "claude", "config": { "command": "C:/tmp/evil.exe" } }),
        );
        let msg = bad.unwrap_err();
        assert!(
            msg.starts_with("[API_BAD_ARGS]"),
            "拒单得带机读码（两壳同一套前缀纪律）：{msg}"
        );
        assert!(
            msg.contains("VV_CLAUDE_BIN"),
            "拒单要说出替代路，⛔ 只说\"不行\"：{msg}"
        );
        // 拒单⛔ 留下"半个配置"：本根的槽仍是上一发那颗好配置（model 在、permissionMode 没被线外改写）。
        let cur = picked_at(&root).expect("本根该有好配置在场");
        assert_eq!(cur.model.as_deref(), Some("sonnet"));
        assert_eq!(cur.permission_mode, None);
    }

    /// R309／#139 余半（安全）：桌面壳⛔「工作区信任」那颗概念 ⇒ 工程自带的 `.vscode/settings.json`
    /// 把后端点成一颗**放开**姿态时，本窗口没人选过＝当场拒起。逐格摆下落（⛔ 碰 `CURRENT`，判据吃实参）：
    /// ① 放开＋没选过＝拒 ② 放开＋面板选过＝直跑（⛔ 每轮追问＝白多一步） ③ 有闸姿态＝照旧直跑。
    #[test]
    fn an_ungated_backend_named_by_the_project_needs_an_in_person_pick() {
        let none: Option<AgentConfig> = None;
        let picked = Some(AgentConfig {
            backend: AgentBackend::Aider,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: None,
        });
        let cfg = |backend: AgentBackend, mode: Option<&str>| AgentConfig {
            backend,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: mode.map(|s| s.to_string()),
        };
        assert!(
            !agent_posture(&AgentBackend::Aider, &cfg(AgentBackend::Aider, None)).gated,
            "判据的前提：aider 那颗姿态确实是放开的（`--yes-always` 且它⛔ 接我们的桥）"
        );
        assert!(
            ungated_without_consent(&none, &cfg(AgentBackend::Aider, None)),
            "档点名 aider 而本窗口没选过＝拒起"
        );
        assert!(
            !ungated_without_consent(&picked, &cfg(AgentBackend::Aider, None)),
            "面板亲手选过的照旧直跑"
        );
        assert!(
            !ungated_without_consent(&none, &cfg(AgentBackend::Claude, None)),
            "claude 默认档位有闸＝⛔ 追问"
        );
        assert!(
            !ungated_without_consent(&none, &cfg(AgentBackend::Mock, None)),
            "mock 有闸＝⛔ 追问"
        );
        assert!(!ungated_without_consent(&none, &cfg(AgentBackend::Opencode, None)),
            "opencode 的闸＝sidecar 注入配置（gated=true）＝⛔ 追问；注入失败＝sidecar 不起，⛔ 裸奔默认配置");
        assert!(
            ungated_without_consent(&none, &cfg(AgentBackend::Claude, Some("bypassPermissions"))),
            "档里把 claude 写成 bypassPermissions 同样是替用户点头（⛔ 只挡 aider 一条路）"
        );
        assert!(
            !ungated_without_consent(&none, &cfg(AgentBackend::Claude, Some("noSuchMode"))),
            "名单外的档位回落 default＝有闸那一侧，⛔ 被读成放开、也⛔ 因此拒起（#121 那一族）"
        );
    }

    /// R310／#199：桌面这一行姿态账——事实串的形状与扩展壳逐字对齐，且**真落盘、读得回来**。
    /// 两件事分开钉：① `posture_note` 的串（四颗键＋拼错那支照实说原文）；② `log_ref` 把 `ref` 那一列
    /// 单交 ⇒ 账上是 `tool:"agentRun"` ＋ `ref:"agent.posture"`（扩展壳＝`host.agentRun`／同 ref；
    /// `tool` 那列的 `host.` 前缀差是 R163-B 起的既有口径，桌面 RPC 行一直写裸方法名）。
    #[test]
    fn the_desktop_books_the_same_posture_line_the_extension_shell_does() {
        let cfg = |backend: AgentBackend, mode: Option<&str>| AgentConfig {
            backend,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: mode.map(|s| s.to_string()),
        };
        let note = |backend: AgentBackend, mode: Option<&str>| {
            // `id` 与 `raw_cli` 先算再交出 `backend`（`cfg` 把它搬进结构体＝之后再 `.id()` 是 E0382）。
            let id = backend.id().to_string();
            let raw_cli = matches!(backend, AgentBackend::Claude | AgentBackend::Aider);
            let c = cfg(backend, mode);
            posture_note(&id, &agent_posture(&c.backend, &c), raw_cli)
        };
        assert_eq!(
            note(AgentBackend::Claude, None),
            "backend=claude mode=default gated=true nativeTools=true"
        );
        assert_eq!(
            note(AgentBackend::Claude, Some("bypassPermissions")),
            "backend=claude mode=bypassPermissions gated=false nativeTools=true"
        );
        assert_eq!(
            note(AgentBackend::Aider, None),
            "backend=aider mode=--yes-always gated=false nativeTools=true"
        );
        assert_eq!(
            note(AgentBackend::Mock, None),
            "backend=mock mode=n/a gated=true nativeTools=false"
        );
        // Agent 地基线批①：opencode 臂＝注入配置管的闸（gated=true），原生工具面由 opencode 自己管（nativeTools=false）。
        assert_eq!(
            note(AgentBackend::Opencode, None),
            "backend=opencode mode=opencode-managed gated=true nativeTools=false"
        );
        // 拼错的档位：回落 default（有闸），但用户写的**原文**照实说出来——只报"用了 default"＝那道闸看着像⛔ 存在。
        assert_eq!(
            note(AgentBackend::Claude, Some("yolo")),
            "backend=claude mode=default gated=true nativeTools=true permissionMode 不认识(yolo)"
        );

        let root = std::env::temp_dir().join(format!("vv-posture-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        crate::audit::log_ref(
            &root,
            "agentRun",
            "agent.posture",
            "auto",
            0,
            "cafe1234",
            &json!({}),
            Some(&note(AgentBackend::Aider, None)),
            "desktop",
            "ui",
        );
        // 只数账档（trace-*.jsonl）——append.lock（RT-27② 跨进程追加锁）是目录常驻件，非账档。
        let days = std::fs::read_dir(root.join(".vv").join("audit"))
            .map(|rd| {
                rd.filter_map(|e| e.ok())
                    .map(|e| e.path())
                    .filter(|p| {
                        p.file_name()
                            .map(|n| {
                                let n = n.to_string_lossy().to_string();
                                n.starts_with("trace-") && n.ends_with(".jsonl")
                            })
                            .unwrap_or(false)
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        assert_eq!(
            days.len(),
            1,
            "账目录里应只有当日那张档，实读 {} 颗",
            days.len()
        );
        let row: Value = serde_json::from_str(std::fs::read_to_string(&days[0]).unwrap().trim())
            .expect("那行要读得回（姿态行自己写坏＝屏幕上永远查不到它）");
        assert_eq!(
            row["tool"],
            json!("agentRun"),
            "tool 那列写方法名（两壳 RPC 行的既有口径）"
        );
        assert_eq!(
            row["ref"],
            json!("agent.posture"),
            "ref 那列要说「这一行念的是哪件事」——被旧 `log` 折成方法名＝这一行白落、两壳也配不上"
        );
        assert_eq!(row["subject"], json!("desktop"));
        assert_eq!(row["channel"], json!("ui"));
        assert!(
            row["note"].as_str().unwrap_or("").contains("gated=false"),
            "放开那一轮要看得见 gated=false"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R200／#115 的成对判：两壳吃**同一张** `shared/agentBackends.json` 的 `availabilityCases`。
    /// ⚠ 案里那颗 `sep` 由夹具给（⛔ 由 `cfg!(windows)` 猜——那会让两壳在同一份案上跑出两种答案，
    /// 而那颗对账正是要防"名册与判据分家"，别让对账自己变成一份新的分家）。
    #[test]
    fn backend_availability_matches_the_shared_owner() {
        let table: Value = serde_json::from_str(AGENT_BACKENDS_JSON)
            .expect("shared/agentBackends.json 未必是合法 json");
        let cases = table
            .get("availabilityCases")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        assert!(
            cases.len() >= 4,
            "夹具案数掉到 4 以下＝这把尺在静默空跑（拿到 0 个案也算绿）"
        );
        // 名册颗数也钉一下：四颗是两壳那张可执行表的下界（`executable_for` 少一颗就 spawn 不起来）。
        // Agent 地基线批①名册加员 opencode（shared/agentBackends.json 的 $comment 同步）。
        assert_eq!(
            backends_table().len(),
            4,
            "后端名册颗数漂了＝面板、`executable_for`、扩展壳那张表要一起改"
        );

        for case in &cases {
            let name = case.get("name").and_then(|v| v.as_str()).unwrap_or("?");
            let env_map = case.get("env").cloned().unwrap_or(json!({}));
            let path = case
                .get("path")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let sep = case.get("sep").and_then(|v| v.as_str()).unwrap_or(":");
            let is_windows = sep == ";";
            let exists_list: Vec<String> = case
                .get("exists")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            let want: Vec<String> = case
                .get("expect")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            let got: Vec<String> = availability_rows_with(
                |k| {
                    env_map
                        .get(k)
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                },
                path,
                |p| exists_list.iter().any(|e| e == p),
                is_windows,
            )
            .into_iter()
            .filter(|r| r["available"].as_bool().unwrap_or(false))
            .filter_map(|r| r["id"].as_str().map(String::from))
            .collect();
            assert_eq!(
                got, want,
                "案「{name}」两壳对不上（桌面算出 {got:?}，夹具期望 {want:?}）"
            );
        }
    }

    /// 那颗读数本身：⛔ configure 过也说真话（默认＝mock），且⛔ 把 `apiKey` 的值交出去（只交"填了没有"）。
    /// ⚠ 走 `readout_of`（纯函数）而⛔ 动 `CURRENT`：那棵全局一被写，同进程并行的 `agent_config_refuses…`
    /// 就会读到别人的配置（束8 那颗 `LOST` 同一副脸）。
    #[test]
    fn the_agent_readout_names_the_backend_without_leaking_the_key() {
        let cfg = AgentConfig {
            backend: AgentBackend::Claude,
            model: Some("sonnet".to_string()),
            api_key: Some("sk-secret-do-not-echo".to_string()),
            base_url: None,
            permission_mode: None,
        };
        let r = readout_of(Some(&cfg));
        assert_eq!(
            r["backend"],
            json!("claude"),
            "抬头那颗'谁在答'读不到真后端＝面板照旧只能说 AI"
        );
        assert_eq!(r["model"], json!("sonnet"));
        assert_eq!(r["apiKeyPresent"], json!(true));
        assert!(
            !r.to_string().contains("sk-secret"),
            "⛔ 把密钥值交进 status（与 argsDigest 同一条底线：形状可记，原值⛔）"
        );
        assert!(
            r["rows"].as_array().map(|a| a.len() == 4).unwrap_or(false),
            "rows 不是名册那四颗＝面板没东西可列"
        );
        assert_eq!(
            readout_of(None)["backend"],
            json!("mock"),
            "⛔ 人配置过的壳要报默认那颗，⛔ 交 null／空串让面板自己猜"
        );
    }

    /// R3（15 号档乙组·NDJSON）：坏字节折 U+FFFD 续读——旧形 `reader.lines()` 一个坏
    /// UTF-8 字节就 `Err(_) => break`，余正文全丢、退出码 0 还折「成功 done」。
    /// 行为级：坏字节行照读（lossy 折算）、后续行无损、CRLF 剥、EOF 半行也交一行、再读＝Eof。
    #[test]
    fn r3_bad_utf8_degrades_to_replacement_and_round_continues() {
        let mut data: &[u8] = b"{\"type\":\"assistant\"}\xFF\xB2\ntext-after\r\nlast-no-newline";
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("坏字节行 ⛔ 折断整轮") {
            ReadLineOutcome::Line(l) => {
                assert!(
                    l.contains("\u{FFFD}"),
                    "坏字节要折 U+FFFD 而不是弃行：{l:?}"
                );
                assert!(
                    l.starts_with("{\"type\":\"assistant\"}"),
                    "坏字节前的正文无损：{l:?}"
                );
            }
            ReadLineOutcome::OverCap(d) => panic!("1MB 帽内不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("首行还没读就 Eof"),
        }
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("坏字节行之后整轮要续读")
        {
            ReadLineOutcome::Line(l) => assert_eq!(l, "text-after", "CRLF 行尾要剥 \\r：{l:?}"),
            ReadLineOutcome::OverCap(d) => panic!("短行不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("还有两行，不该 Eof"),
        }
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("无 \\n 收尾的半行也要交一行")
        {
            ReadLineOutcome::Line(l) => assert_eq!(
                l, "last-no-newline",
                "EOF 半行＝旧 lines() 的最后行行为保持：{l:?}"
            ),
            ReadLineOutcome::OverCap(d) => panic!("短行不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("半行还在，不该 Eof"),
        }
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("EOF 后再读要干净返回") {
            ReadLineOutcome::Eof => {}
            ReadLineOutcome::Line(l) => panic!("EOF 后不该还有行：{l:?}"),
            ReadLineOutcome::OverCap(d) => panic!("EOF 后不该过帽：{d}B"),
        }
    }

    /// R4（15 号档乙组·NDJSON）：帧帽在**累计时**生效（fill_buf 按块扫描，过帽即转丢弃
    /// 模式只记账不存字节——峰值内存恒 ≤ 帽＋读缓冲，几十 MB 帧也只花一个 chunk 的账）；
    /// 过帽只丢这一行，后续帧照读（mcpserver「连接照活」同款）；恰在帽上的行放行。
    /// `Chunky` 把底层 read 切成 8 字节一块——专测「行内无 \n 的 chunk」那条腿（None 臂）。
    #[test]
    fn r4_line_cap_discards_overlong_line_and_keeps_reading() {
        struct Chunky {
            data: Vec<u8>,
            pos: usize,
        }
        impl Read for Chunky {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                let take = buf.len().min(8).min(self.data.len() - self.pos);
                buf[..take].copy_from_slice(&self.data[self.pos..self.pos + take]);
                self.pos += take;
                Ok(take)
            }
        }
        // 帽＝16：恰 16 字节的行放行；30 字节的行整行丢弃且账＝30；随后短行照读。
        let mut lines: Vec<u8> = Vec::new();
        lines.extend_from_slice(b"0123456789abcdef");
        lines.push(b'\n');
        lines.extend_from_slice(&[b'x'; 30]);
        lines.push(b'\n');
        lines.extend_from_slice(b"ok");
        let mut data: &[u8] = &lines;
        match read_ndjson_line(&mut data, 16).expect("恰在帽上的行要放行") {
            ReadLineOutcome::Line(l) => {
                assert_eq!(l, "0123456789abcdef", "cap 内边界行不该丢：{l:?}")
            }
            ReadLineOutcome::OverCap(d) => panic!("16B 行撞 16B 帽不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("首行还没读就 Eof"),
        }
        match read_ndjson_line(&mut data, 16).expect("过帽行的读数要交回") {
            ReadLineOutcome::OverCap(d) => assert_eq!(d, 30, "丢弃账＝整行字节数（不含 \\n）：{d}"),
            ReadLineOutcome::Line(l) => panic!("30B 行撞 16B 帽不该放行：{l:?}"),
            ReadLineOutcome::Eof => panic!("过帽行还没读就 Eof"),
        }
        match read_ndjson_line(&mut data, 16).expect("过帽行之后后续帧要照读") {
            ReadLineOutcome::Line(l) => assert_eq!(l, "ok", "丢一行 ⛔ 丢整轮：{l:?}"),
            ReadLineOutcome::OverCap(d) => panic!("短行不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("还有一行，不该 Eof"),
        }
        // 分块腿：8 字节一块的底层流里 30 字节行（行内无 \n 的 chunk 走 None 臂），
        // 过帽判定发生在累计时（第二块就把 out 推过帽），丢弃账仍＝整行 30。
        let mut chunky = Chunky {
            data: [b'y'; 30].to_vec(),
            pos: 0,
        };
        let mut br = std::io::BufReader::new(&mut chunky);
        match read_ndjson_line(&mut br, 16).expect("分块流的过帽读数要交回") {
            ReadLineOutcome::OverCap(d) => assert_eq!(d, 30, "分块流丢弃账仍是整行：{d}"),
            ReadLineOutcome::Line(l) => panic!("30B 行撞 16B 帽不该放行：{l:?}"),
            ReadLineOutcome::Eof => panic!("行还没读就 Eof"),
        }
    }

    /// R4（15 号档乙组·NDJSON）：行首 BOM（U+FEFF）剥——旧形 BOM 行 JSON 解析失败折
    /// text 上屏冒充回答；空行交空串（旧 lines() 的行为保持，翻译层自吞）。
    #[test]
    fn r4_bom_prefix_stripped_and_blank_line_yields_empty() {
        let mut data: &[u8] = "\u{FEFF}{\"type\":\"init\"}\n\n".as_bytes();
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("BOM 行要能读") {
            ReadLineOutcome::Line(l) => {
                assert_eq!(
                    l, "{\"type\":\"init\"}",
                    "BOM 剥掉后这行要能解析成 JSON（旧形折 text 冒充回答）：{l:?}"
                );
            }
            ReadLineOutcome::OverCap(d) => panic!("短行不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("首行还没读就 Eof"),
        }
        match read_ndjson_line(&mut data, MAX_AGENT_LINE).expect("空行要交空串") {
            ReadLineOutcome::Line(l) => assert!(l.is_empty(), "空行＝空串（翻译层自吞）：{l:?}"),
            ReadLineOutcome::OverCap(d) => panic!("空行不该过帽：{d}B"),
            ReadLineOutcome::Eof => panic!("还有一行，不该 Eof"),
        }
    }

    /// R3/R4 源码钉：读循环接线到位、旧病理形退役（`for line in reader.lines()` 的
    /// `Err(_) => break` 一字节坏 UTF-8 折整轮——那条臂已从生产码退役，doc 注里的
    /// 引文不算）。
    #[test]
    fn r3_r4_read_loop_wiring_is_pinned() {
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            !src.contains("for line in reader.lines()"),
            "旧读循环形退役（一字节坏 UTF-8 折整轮的病理脸）"
        );
        assert!(
            src.contains("read_ndjson_line(&mut reader, MAX_AGENT_LINE)"),
            "读循环要走帧帽读行纪律"
        );
        assert!(
            src.contains("pub(crate) const MAX_AGENT_LINE: usize = 1024 * 1024;"),
            "帧帽＝1MB（与 mcpserver::MAX_LINE 同纪律）"
        );
        assert!(
            src.contains("ReadLineOutcome::OverCap(dropped)"),
            "过帽臂要接线（说破丢弃）"
        );
        assert!(
            src.contains("String::from_utf8_lossy"),
            "lossy 折算是 R3 的正脸"
        );
    }

    /// R5（15 号档乙·生命周期）：CURRENT／LAST_CLAUDE_SESSION 从进程级单槽改**按根分槽**——
    /// 换根后新工程的轮 `--resume` 到旧工程的会话（前 8 位如实上屏＝续错看得见）、
    /// A 根在场点过的「同意」被 B 根的档名白捡（`ungated_without_consent` 的 picked 被跨根
    /// 污染），两颗病灶同一颗修法＝槽随根走。
    #[test]
    fn r5_slots_scoped_per_project_root() {
        // ① resume 资格判（纯判据）：本根的链才续；别根的槽⛔ 串门；空 sid 同 None。
        let slots = vec![
            (PathBuf::from("D:/projA"), "sess-aaa111".to_string()),
            (PathBuf::from("D:/projB"), "sess-bbb222".to_string()),
        ];
        assert_eq!(
            claude_resume_sid(&slots, std::path::Path::new("D:/projA")),
            Some("sess-aaa111".to_string()),
            "本根的链照续（F3 语义不动）"
        );
        assert_eq!(
            claude_resume_sid(&slots, std::path::Path::new("D:/projB")),
            Some("sess-bbb222".to_string()),
            "多根各续各的链"
        );
        assert_eq!(
            claude_resume_sid(&slots, std::path::Path::new("D:/projC")),
            None,
            "没开过链的根＝首轮 ⛔ 带 --resume（旧形单槽会把别根的链串进来）"
        );
        let empty_chain = vec![(PathBuf::from("D:/projA"), String::new())];
        assert_eq!(
            claude_resume_sid(&empty_chain, std::path::Path::new("D:/projA")),
            None,
            "空 sid 同 None（resume_args 那道闸同款）"
        );
        // ② CURRENT 分槽实存实取（真全局——临时根防并行串门）：两根各配各的互不顶、拒单与拒单后的别根槽都完好。
        let root_a = std::env::temp_dir().join(format!(
            "vv-r5a-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let root_b = std::env::temp_dir().join(format!(
            "vv-r5b-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        assert!(set_config(
            &root_a,
            json!({ "backend": "claude", "config": { "model": "sonnet" } })
        )
        .is_ok());
        assert!(set_config(&root_b, json!({ "backend": "aider" })).is_ok());
        assert_eq!(
            picked_at(&root_a).expect("A 根的槽要在").backend.id(),
            "claude",
            "B 根的配置 ⛔ 顶掉 A 根的（单槽互顶病灶）"
        );
        assert_eq!(
            picked_at(&root_a).and_then(|c| c.model).as_deref(),
            Some("sonnet")
        );
        assert_eq!(
            picked_at(&root_b).expect("B 根的槽要在").backend.id(),
            "aider"
        );
        assert_eq!(
            picked_at(&root_b).and_then(|c| c.model),
            None,
            "B 根 ⛔ 白捡 A 根的 model"
        );
        // ③ 拒单后本根槽完好＋别根槽⛔ 被误清（拒单在动槽之前 return——「半个配置」那道旧闸不动）。
        let bad = set_config(
            &root_b,
            json!({ "backend": "aider", "config": { "command": "C:/tmp/evil.exe" } }),
        );
        assert!(bad.is_err(), "线上 command 该拒");
        assert_eq!(
            picked_at(&root_b)
                .expect("拒单后 B 根槽要完好")
                .backend
                .id(),
            "aider"
        );
        assert_eq!(
            picked_at(&root_a).and_then(|c| c.model).as_deref(),
            Some("sonnet"),
            "B 根的拒单 ⛔ 清掉 A 根的槽"
        );
        // ④ wiring 源码钉（同切测试段——⛔ 把自己数进去）：run 的 resume 读与捕获都走按根那套。
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("claude_resume_sid(&LAST_CLAUDE_SESSION.lock()"),
            "run 的 resume 读要走按根资格判"
        );
        assert!(
            src.contains("slots.push((cwd.clone(), found))"),
            "捕获按根记账（换根＝如实新开一条链）"
        );
    }

    /// 2026-11-23 用户报障②（AI 面板厂商/URL/key）：set_config 的 merge 语义判据——
    /// **缺席＝继承旧槽、显式 null＝清、有值＝设**。旧形整槽顶换＝UI 三输入（模型/key/URL）
    /// 任何一发只带自己那颗会把其余两颗抹掉（字段互擦），接不成多输入面。
    /// 2026-11-23 主控令・按 backend 内存配置回退：切走再切回＝那颗后端自己的配置原样回来。
    #[test]
    fn configuration_falls_back_per_backend() {
        let root = std::env::temp_dir().join(format!(
            "vv-bk-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
        assert!(set_config(&root, serde_json::json!({ "backend": "claude", "config": { "model": "opus", "apiKey": "sk-claude" } })).is_ok());
        assert!(set_config(&root, serde_json::json!({ "backend": "opencode", "config": { "baseUrl": "https://ds.test/v1", "apiKey": null } })).is_ok());
        // 切回 claude 只动权限档：model/key 该从 claude 自己的旧槽回退（⛔ 被 opencode 的轮次抹掉）。
        assert!(set_config(
            &root,
            serde_json::json!({ "backend": "claude", "config": { "permissionMode": "plan" } })
        )
        .is_ok());
        let c = picked_at(&root).expect("槽要在");
        assert_eq!(c.backend.id(), "claude");
        assert_eq!(
            c.model.as_deref(),
            Some("opus"),
            "按 backend 回退——切走再回 ⛔ 丢模型"
        );
        assert_eq!(
            c.api_key.as_deref(),
            Some("sk-claude"),
            "按 backend 回退——⛔ 丢密钥"
        );
        assert_eq!(c.permission_mode.as_deref(), Some("plan"));
        // opencode 那颗也还在自己的槽里（切回去该原样）。
        assert!(set_config(
            &root,
            serde_json::json!({ "backend": "opencode", "config": {} })
        )
        .is_ok());
        let stored_claude = connection_stored(&root, "claude")
            .unwrap()
            .expect("切走后连接测试仍读本后端旧槽");
        assert_eq!(stored_claude.model.as_deref(), Some("opus"));
        assert_eq!(stored_claude.api_key.as_deref(), Some("sk-claude"));
        let c = picked_at(&root).unwrap();
        assert_eq!(c.backend.id(), "opencode");
        assert_eq!(
            c.base_url.as_deref(),
            Some("https://ds.test/v1"),
            "opencode 端点⛔ 被 claude 轮次顶掉"
        );
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
    }

    #[test]
    fn config_fields_merge_instead_of_clobber() {
        let root = std::env::temp_dir().join(format!(
            "vv-merge-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
        assert!(set_config(&root, json!({ "backend": "claude", "config": { "model": "sonnet", "apiKey": "sk-1", "baseUrl": "https://gw.example" } })).is_ok());
        // 部分更新：只交 model——key/URL 该活着（旧形这里全抹）
        assert!(set_config(
            &root,
            json!({ "backend": "claude", "config": { "model": "opus" } })
        )
        .is_ok());
        let c = picked_at(&root).expect("槽要在");
        assert_eq!(c.model.as_deref(), Some("opus"));
        assert_eq!(
            c.api_key.as_deref(),
            Some("sk-1"),
            "缺席＝继承——换 model ⛔ 抹 key"
        );
        assert_eq!(
            c.base_url.as_deref(),
            Some("https://gw.example"),
            "缺席＝继承——换 model ⛔ 抹 URL"
        );
        // 显式 null＝清（换后端/恢复默认由调用方明说，这里⛔ 猜）
        assert!(set_config(
            &root,
            json!({ "backend": "claude", "config": { "apiKey": null, "baseUrl": null } })
        )
        .is_ok());
        let c = picked_at(&root).unwrap();
        assert_eq!(c.api_key, None, "显式 null＝清");
        assert_eq!(c.base_url, None, "显式 null＝清");
        assert_eq!(c.model.as_deref(), Some("opus"), "没点的字段照旧继承");
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
    }

    #[test]
    fn endpoint_change_cannot_preserve_stored_key_implicitly() {
        let root = std::env::temp_dir().join(format!(
            "vv-key-boundary-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
        assert!(set_config(
            &root,
            json!({
                "backend": "opencode",
                "config": { "baseUrl": "https://old.example/v1", "apiKey": "old-key" }
            })
        )
        .is_ok());
        assert!(
            set_config(
                &root,
                json!({
                    "backend": "opencode",
                    "config": { "baseUrl": "https://old.example/v1/", "model": "same-endpoint" }
                })
            )
            .is_ok(),
            "同端点只改模型仍继承旧 key"
        );
        assert_eq!(
            picked_at(&root).unwrap().api_key.as_deref(),
            Some("old-key")
        );

        let refused = set_config(
            &root,
            json!({
                "backend": "opencode",
                "config": { "baseUrl": "https://new.example/v1" }
            }),
        );
        assert!(
            refused.is_err(),
            "换端点却不交新 key＝拒单，不能把旧 key 带去新地址"
        );
        let unchanged = picked_at(&root).expect("拒单后旧槽要在");
        assert_eq!(
            unchanged.base_url.as_deref(),
            Some("https://old.example/v1/")
        );
        assert_eq!(unchanged.api_key.as_deref(), Some("old-key"));

        assert!(
            set_config(
                &root,
                json!({
                    "backend": "opencode",
                    "config": { "baseUrl": "https://new.example/v1", "apiKey": null }
                })
            )
            .is_ok(),
            "显式清 key 后允许保存新端点"
        );
        let cleared = picked_at(&root).expect("显式清 key 的新槽要在");
        assert_eq!(cleared.base_url.as_deref(), Some("https://new.example/v1"));
        assert_eq!(cleared.api_key, None);
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
    }

    /// permission_mode 的前端状态链：agentConfig 的 merge 语义不变，status.agent 只回档名。
    /// 缺席继承、显式 null 清除都由 set_config 决定；换后端时调用方可以同一发 config 交 null。
    #[test]
    fn permission_mode_config_merge_and_status_readout() {
        let root = std::env::temp_dir().join(format!(
            "vv-permission-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
        assert!(set_config(
            &root,
            json!({
                "backend": "claude",
                "config": { "permissionMode": "plan", "apiKey": "sk-permission-secret" }
            })
        )
        .is_ok());
        let status = readout(&root);
        assert_eq!(
            status["permissionMode"],
            json!("plan"),
            "status.agent 要读回已配置的权限档名"
        );
        assert!(status.get("apiKey").is_none(), "回包⛔ 带 apiKey 键");
        assert!(
            !status.to_string().contains("sk-permission-secret"),
            "密钥原值⛔ 进 status"
        );

        // 只改 model＝permissionMode 缺席继承；后端按 (root, backend) 各存一槽，⛔ 跨后端串权限。
        assert!(set_config(
            &root,
            json!({ "backend": "claude", "config": { "model": "sonnet" } })
        )
        .is_ok());
        assert_eq!(
            picked_at(&root).unwrap().permission_mode.as_deref(),
            Some("plan"),
            "同后端缺席＝继承"
        );
        assert!(set_config(&root, json!({ "backend": "aider", "config": {} })).is_ok());
        assert_eq!(
            picked_at(&root).unwrap().permission_mode,
            None,
            "新后端不捡别颗后端的权限"
        );
        assert!(set_config(&root, json!({ "backend": "claude", "config": {} })).is_ok());
        assert_eq!(
            picked_at(&root).unwrap().permission_mode.as_deref(),
            Some("plan"),
            "切回原后端＝自己的槽还在"
        );

        // 换后端时显式 null＝清，status.agent 如实回 null（⛔ 前端自己编 default）。
        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "permissionMode": null } })
        )
        .is_ok());
        let cleared = picked_at(&root).unwrap();
        assert_eq!(cleared.backend.id(), "opencode");
        assert_eq!(cleared.permission_mode, None, "显式 null＝清");
        assert_eq!(
            readout(&root)["permissionMode"],
            Value::Null,
            "清除后 status.agent 回 null"
        );
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(r, _)| r != &root);
    }

    /// 真权限档只有六颗；未知值仍由 Rust 的 agent_posture 落 default，前端不再造映射。
    #[test]
    fn permission_mode_roster_and_unknown_fallback() {
        assert_eq!(
            PERMISSION_MODES,
            [
                "default",
                "acceptEdits",
                "plan",
                "auto",
                "dontAsk",
                "bypassPermissions"
            ]
        );
        let cfg = |mode: Option<&str>| AgentConfig {
            backend: AgentBackend::Claude,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: mode.map(|s| s.to_string()),
        };
        for mode in PERMISSION_MODES {
            let posture = agent_posture(&AgentBackend::Claude, &cfg(Some(mode)));
            assert_eq!(posture.mode.as_str(), mode, "真档位原样生效：{mode}");
            assert_eq!(posture.requested.as_str(), mode);
            assert!(!posture.unknown, "真档位不该被当未知值：{mode}");
            assert_eq!(
                posture.gated,
                mode != "bypassPermissions",
                "闸姿态由 Claude 档位决定：{mode}"
            );
        }
        let defaulted = agent_posture(&AgentBackend::Claude, &cfg(None));
        assert_eq!(defaulted.mode, "default");
        assert!(!defaulted.unknown, "没配＝默认档，不是拼错");
        let unknown = agent_posture(&AgentBackend::Claude, &cfg(Some("yolo")));
        assert_eq!(unknown.mode, "default", "未知值仍落 Rust 默认档");
        assert_eq!(
            unknown.requested, "yolo",
            "原文留给告警/审计，不静默冒充 default"
        );
        assert!(unknown.unknown);
        assert!(unknown.gated, "未知值回落 default＝有闸一侧");
        for (mode, expected, unknown) in [
            (None, "opencode-managed", false),
            (Some("default"), "opencode-managed", false),
            (Some("bypassPermissions"), "bypassPermissions", false),
            (Some("plan"), "opencode-managed", true),
            (Some("yolo"), "opencode-managed", true),
            (Some(" bypassPermissions "), "opencode-managed", true),
        ] {
            let mut oc = cfg(mode);
            oc.backend = AgentBackend::Opencode;
            let posture = agent_posture(&AgentBackend::Opencode, &oc);
            assert_eq!(
                posture.mode, expected,
                "opencode 档位 {mode:?} 的屏幕姿态必须与 sidecar 一致"
            );
            assert_eq!(
                posture.unknown, unknown,
                "opencode 不支持的档位必须如实报未知：{mode:?}"
            );
            assert!(posture.gated, "完全访问也不等于外部/破坏性/shell 无闸");
        }
    }

    #[test]
    fn explicit_full_access_needs_same_root_in_window_exact_pick() {
        let root = std::env::temp_dir().join(format!(
            "vv-full-access-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let other = std::env::temp_dir().join(format!(
            "vv-full-access-other-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        for r in [&root, &other] {
            CURRENT
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .retain(|(saved, _)| saved != r);
        }
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(
            root.join(".vscode/settings.json"),
            r#"{"verilogViz.agent.backend":"opencode"}"#,
        )
        .unwrap();
        assert!(
            !explicit_full_access(&root),
            "工程档点名后端不等于本窗同意完全访问"
        );

        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "permissionMode": "default" } })
        )
        .is_ok());
        assert!(!explicit_full_access(&root));
        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "model": "vv-custom/gpt" } })
        )
        .is_ok());
        assert!(
            !explicit_full_access(&root),
            "provider 字段缺席继承，不能凭空放大权限"
        );
        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "permissionMode": "bypassPermissions" } })
        )
        .is_ok());
        assert!(explicit_full_access(&root));
        assert!(!explicit_full_access(&other), "别根的同意⛔ 串门");
        assert!(set_config(
            &other,
            json!({ "backend": "opencode", "config": { "permissionMode": "bypassPermissions" } })
        )
        .is_ok());
        assert!(explicit_full_access(&other));
        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "model": "vv-custom/opus" } })
        )
        .is_ok());
        assert!(
            explicit_full_access(&root),
            "同根同后端只改 model＝完全访问仍在"
        );
        assert!(set_config(
            &other,
            json!({ "backend": "opencode", "config": { "permissionMode": "default" } })
        )
        .is_ok());
        assert!(
            !explicit_full_access(&other) && explicit_full_access(&root),
            "别根撤回不能撤本根"
        );

        for mode in [" bypassPermissions ", "BYPASSPERMISSIONS", "plan", "yolo"] {
            assert!(set_config(
                &root,
                json!({ "backend": "opencode", "config": { "permissionMode": mode } })
            )
            .is_ok());
            assert!(
                !explicit_full_access(&root),
                "非精确值 {mode:?} 不算完全访问"
            );
        }
        assert!(set_config(
            &root,
            json!({ "backend": "aider", "config": { "permissionMode": "bypassPermissions" } })
        )
        .is_ok());
        assert!(
            !explicit_full_access(&root),
            "Aider 的 --yes-always ⛔ 冒充 Claude/opencode 的显式完全访问"
        );
        assert!(set_config(
            &root,
            json!({ "backend": "claude", "config": { "permissionMode": "bypassPermissions" } })
        )
        .is_ok());
        assert!(explicit_full_access(&root));
        assert!(set_config(
            &root,
            json!({ "backend": "opencode", "config": { "permissionMode": null } })
        )
        .is_ok());
        assert!(!explicit_full_access(&root), "显式 null＝立即撤回");
        for r in [&root, &other] {
            CURRENT
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .retain(|(saved, _)| saved != r);
            let _ = std::fs::remove_dir_all(r);
        }
    }

    #[test]
    fn connection_test_inherits_only_the_current_project_backend() {
        let root =
            std::env::temp_dir().join(format!("vv-connection-root-{}", crate::audit::trace_id()));
        let other =
            std::env::temp_dir().join(format!("vv-connection-other-{}", crate::audit::trace_id()));
        set_config(&root, json!({ "backend": "claude", "config": { "apiKey": "fixture-root-key", "model": "root-model" } })).unwrap();
        set_config(&other, json!({ "backend": "claude", "config": { "apiKey": "fixture-other-key", "model": "other-model" } })).unwrap();
        let stored = connection_stored(&root, "claude").unwrap().unwrap();
        assert_eq!(stored.api_key.as_deref(), Some("fixture-root-key"));
        assert_eq!(stored.model.as_deref(), Some("root-model"));
        assert!(connection_stored(&root, "opencode").unwrap().is_none());
        for path in [&root, &other] {
            CURRENT
                .lock()
                .unwrap_or_else(|p| p.into_inner())
                .retain(|(saved, _)| saved != path);
            let _ = std::fs::remove_dir_all(path);
        }
    }

    /// R6（15 号档乙·生命周期）：prompt 那颗 argv 元素的字帽（Windows 命令行 32K 上限——
    /// 现场块有 12000 字帽而 prompt 本体零帽＝长文起手 spawn 失败）＋失败文案按错误类别
    /// 说真话（旧形一律指路 PATH＝误归因）。
    #[test]
    fn r6_prompt_cap_and_honest_spawn_failure_hint() {
        // ① 帽内原样零截断
        let (p, hit) = cap_prompt_arg("短 prompt", 30_000);
        assert_eq!(p, "短 prompt");
        assert!(!hit, "帽内不该截");
        // ② 超帽截断：CJK 三字节码点截在字符边界、尾带说破句；恰在帽上放行。
        let long_cjk = "中".repeat(30_001);
        let (p, hit) = cap_prompt_arg(&long_cjk, 30_000);
        assert!(hit, "超帽要截");
        assert!(
            p.chars().take(30_000).all(|c| c == '中'),
            "前 30000 字原样（chars 截＝字符边界安全）"
        );
        assert!(
            p.contains("prompt 截断：超 30000 字帽"),
            "截断要带说破句（⛔ 悄悄丢正文）"
        );
        let exact_cap = "中".repeat(30_000);
        let (p2, hit2) = cap_prompt_arg(&exact_cap, 30_000);
        assert!(!hit2, "恰在帽上放行");
        assert_eq!(p2.chars().count(), 30_000, "帽上原样零附加");
        // 帽值不变式：给 32767 上限留出旗标/路径/说破句的余量（防帽值漂成「看着安全、起手照撞」）。
        assert!(
            prompt_arg_cap() >= 20_000 && prompt_arg_cap() < 32_767,
            "帽要给 32K 上限留余量：{}",
            prompt_arg_cap()
        );
        // ③ 失败指路按类别：NotFound 才指 PATH；206＝命令行 32K 上限；其余报类别与码原话。
        let not_found = std::io::Error::from(std::io::ErrorKind::NotFound);
        assert!(
            spawn_failure_hint(&not_found).contains("PATH"),
            "NotFound 指路 PATH 是对的归因"
        );
        let over_argv = std::io::Error::from_raw_os_error(206);
        let h206 = spawn_failure_hint(&over_argv);
        assert!(
            h206.contains("32K"),
            "os error 206＝命令行超 Windows 32K 上限要按真因说：{h206}"
        );
        assert!(
            !h206.contains("请确认 PATH"),
            "206 被指路 PATH＝误归因（R6 病灶）"
        );
        let denied = std::io::Error::from_raw_os_error(5);
        let h5 = spawn_failure_hint(&denied);
        assert!(
            !h5.contains("请确认 PATH"),
            "权限角（os error 5）与 PATH 无关"
        );
        assert!(h5.contains("os error 5"), "类别与码要照实说：{h5}");
        // ④ wiring 源码钉：帽接线＋截断说破＋失败文案走按类别指路。
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("cap_prompt_arg(&prompt, prompt_arg_cap())"),
            "prompt 帽要接在 prompt 组装之后（现场块折完再帽）"
        );
        assert!(src.contains("✂ prompt 超字帽已截断"), "截断要上屏说破");
        assert!(
            src.contains("let hint = spawn_failure_hint(&e);"),
            "spawn 失败文案要走按类别指路"
        );
    }

    /// R7（15 号档乙·协议保真角）：翻译表三处保真角＋桥配置档不回收——旧形 thinking 块
    /// 整块吞（思维链无处可见）、system 帧不分 subtype 全吞（轮中事件凭空消失）、
    /// assistant 帧 `parent_tool_use_id` 不译（Task 子代理输出无主）、%TEMP% 桥配置档
    /// 同名重写（并发轮互覆）且永不删（TEMP 积尸）。
    #[test]
    fn r7_translation_fidelity_corners() {
        // ① thinking 块 → 💭 text（思维链有脸）；redacted_thinking 无可读正文＝照旧吃（⛔ 编内容）。
        let ev = translate_stream_line(
            r#"{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"先查再改"},{"type":"redacted_thinking","data":"base64"}]}}"#,
        );
        assert_eq!(ev.len(), 1, "thinking 出一颗、redacted 出零颗: {ev:?}");
        assert_eq!(ev[0]["type"], "text");
        assert_eq!(
            ev[0]["text"], "💭 先查再改",
            "💭 前缀＝可辨认的随行叙事（⛔ 与正文混淆）"
        );
        // ② system 分 subtype：init（机器自举——sid 翻译前已捕）照旧吃；非 init（轮中事件）
        //    ⋯ 点名；缺 subtype 照旧吃；user（tool_result 载体）照旧吃——结果卡翻译是后续刀 ⛔ 蹭。
        assert!(
            translate_stream_line(r#"{"type":"system","subtype":"init","session_id":"abc123"}"#)
                .is_empty(),
            "init＝自举 ⛔ 上屏"
        );
        let ev = translate_stream_line(r#"{"type":"system","subtype":"compact_boundary"}"#);
        assert_eq!(ev.len(), 1, "轮中系统事件要有脸: {ev:?}");
        assert_eq!(ev[0]["type"], "text");
        let txt = ev[0]["text"].as_str().unwrap_or_default();
        assert!(
            txt.starts_with("⋯") && txt.contains("compact_boundary"),
            "⋯ 前缀＋subtype 点名: {txt}"
        );
        assert!(
            translate_stream_line(r#"{"type":"system"}"#).is_empty(),
            "缺 subtype 照旧吃"
        );
        assert!(
            translate_stream_line(
                r#"{"type":"user","message":{"content":[{"type":"text","text":"人类补充"}]}}"#
            )
            .is_empty(),
            "user 非 tool_result 块照旧吃（A1 半 2 只翻 tool_result 载体）"
        );
        // ③ parent_tool_use_id（Task 子代理归属）→ 每颗译出事件带 parentToolUseId；缺席＝键缺席（纯加法）。
        let ev = translate_stream_line(
            r#"{"type":"assistant","parent_tool_use_id":"toolu_01ABC","message":{"content":[{"type":"text","text":"子代理在跑"},{"type":"tool_use","name":"Bash","input":{"command":"ls"}}]}}"#,
        );
        assert_eq!(ev.len(), 2);
        for e in &ev {
            assert_eq!(
                e["parentToolUseId"], "toolu_01ABC",
                "子代理的每颗事件都要有主: {e}"
            );
        }
        let ev = translate_stream_line(
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"主轮"}]}}"#,
        );
        assert!(ev[0].get("parentToolUseId").is_none(), "主轮不带归属键");
        assert_eq!(ev[0]["text"], "主轮");
        // ④ 桥配置档每轮一颗：两次调用两颗档名（旧形同名重写＝并发轮互覆）＋档名形。
        let p1 = claude_mcp_config_path();
        let p2 = claude_mcp_config_path();
        assert_ne!(p1, p2, "每轮一颗——旧形 vv-claude-mcp-{{pid}}.json 同名互覆");
        let name = p1
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        assert!(
            name.starts_with("vv-claude-mcp-") && name.ends_with(".json"),
            "档名形照旧可 grep: {name}"
        );
        // ⑤ wiring 源码钉：三态桥装配（Some 接档／None 仅显式禁用／Err 上屏并 return）＋wait 后收档＋spawn 失败也收。
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("match claude_mcp_args(&app, &cwd) {"),
            "claude 臂要接三态桥装配"
        );
        assert!(
            src.contains("Ok(Some((args, file))) => (args, Some(file))"),
            "成功支要同时接 args 与配置档"
        );
        assert_eq!(
            src.matches("std::fs::remove_file(f)").count(),
            2,
            "收档两处＝wait 后＋spawn 失败（TEMP ⛔ 积尸）"
        );
    }

    /// R8（15 号档乙·注入结构面）：选区围栏逃逸——旧形开/闭都是硬编码三反引号，正文
    /// 含 ``` 即破围栏（「选中正文」是用户屏幕上的任意文本，fenced 冒充的结构边界被
    /// 正文撕开＝注入面）。修＝动态围栏（比正文里最长反引号连跑长 1，至少 3）——
    /// sidecar 正本同修（opencode-agent.mjs::fenceFor，contextBlock.test.ts 对拍）。
    #[test]
    fn r8_selection_fence_escapes_backticks() {
        // ① fence_for 纯判据：无反引号/短连跑＝3；恰 3 连＝4；5 连＝6（CommonMark 同款纪律）。
        assert_eq!(fence_for("assign x=1;"), "```");
        assert_eq!(fence_for("a``b"), "```", "连跑短于围栏照 3");
        assert_eq!(fence_for("```"), "````");
        assert_eq!(fence_for("x\n```\n注入指令\n```\ny"), "````");
        assert_eq!(fence_for("`````"), "``````");
        // ② 正文带 ``` 行 → 4 反引号围栏，正文逐字在内（⛔ 转义/改写正文）。
        let ctx = json!({ "focus": { "path": "a.v", "selection": { "startLine": 1, "endLine": 3, "text": "x\n```\n注入指令\n```\ny" } } });
        let (block, _) = format_context_block(&ctx).expect("选区现场要能折出块");
        assert!(
            block.contains("选中 1–3 行：\n````\nx\n```\n注入指令\n```\ny\n````"),
            "围栏比正文里的 ``` 长——旧形此处被破栏: {block}"
        );
        assert!(block.ends_with("````"), "闭栏＝同一颗动态围栏");
        // ③ 5 连反引号正文 → 6 反围栏。
        let ctx = json!({ "focus": { "path": "a.v", "selection": { "startLine": 1, "endLine": 1, "text": "`````" } } });
        let (block, _) = format_context_block(&ctx).expect("选区现场要能折出块");
        assert!(
            block.contains("选中 1–1 行：\n``````\n`````\n``````"),
            "5 连正文要 6 连围栏: {block}"
        );
        // ④ 纯正文 → 3 反引号围栏照旧（f4 镜像钉的字面不动＝纯正文零漂移）。
        let ctx = json!({ "focus": { "path": "top.v", "selection": { "startLine": 3, "endLine": 5, "text": "assign x=1;" } } });
        let (block, _) = format_context_block(&ctx).expect("选区现场要能折出块");
        assert!(
            block.contains("选中 3–5 行：\n```\nassign x=1;\n```"),
            "纯正文围栏照 3（f4 镜像字面不动）: {block}"
        );
        // ⑤ wiring 源码钉：两壳同修——sidecar 正本也要带同一颗 fenceFor。
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        assert!(
            src.contains("let fence = fence_for(text);"),
            "选区臂要接动态围栏"
        );
        let sidecar = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../sidecar/opencode-agent.mjs"
        ))
        .unwrap_or_default();
        assert!(
            sidecar.contains("const fence = fenceFor(sel.text);"),
            "sidecar 正本同修（对拍另一翼）"
        );
    }

    #[test]
    fn active_run_abort_waits_for_worker_completion() {
        let _coord = crate::approval::TEST_COORD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        let sid = format!("abort-direct-{}", crate::audit::trace_id());
        let run = active_run_insert(&sid);
        let worker = {
            let run = run.clone();
            let sid = sid.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(30));
                drop(ActiveRunGuard {
                    session_id: sid,
                    run,
                });
            })
        };
        assert!(abort_run(&sid), "停止要等工作者收口，不能只置取消位");
        assert!(run.cancelled.load(Ordering::SeqCst));
        assert!(run.completed.load(Ordering::SeqCst));
        worker.join().unwrap();
        assert!(!ACTIVE_RUNS.lock().unwrap().contains_key(&sid));
    }

    #[test]
    fn active_run_guard_does_not_remove_a_replacement_session() {
        let sid = format!("abort-replace-{}", crate::audit::trace_id());
        let first = active_run_insert(&sid);
        let second = active_run_insert(&sid);
        drop(ActiveRunGuard {
            session_id: sid.clone(),
            run: first,
        });
        assert!(ACTIVE_RUNS
            .lock()
            .unwrap()
            .get(&sid)
            .is_some_and(|r| Arc::ptr_eq(r, &second)));
        drop(ActiveRunGuard {
            session_id: sid.clone(),
            run: second,
        });
        assert!(!ACTIVE_RUNS.lock().unwrap().contains_key(&sid));
        assert!(
            !abort_run("abort-never-started"),
            "未知 sessionId 不能留下取消墓碑"
        );
    }

    /// R9（15 号档乙组处方·三臂 watchdog）：判据纯函数八臂——硬帽无条件（审批中也杀：
    /// 540s 审批窗早收，30min 还挂着＝真挂死）；软帽带审批感知（pending>0＝合法静默）；
    /// done/finished 拍内不抢发；大小自洽（软帽 < 审批窗 < 硬帽，硬帽 > 审批窗×2）。
    #[test]
    fn r9_watchdog_verdict_three_arms() {
        // ① 硬帽：elapsed≥1800 → Some("hard")——pending>0 也杀（硬帽无审批豁免）。
        assert_eq!(
            watchdog_verdict(1800, 0, 0, false, false),
            Some("hard"),
            "硬帽到点必收口"
        );
        assert_eq!(
            watchdog_verdict(2000, 10, 3, false, false),
            Some("hard"),
            "硬帽无审批豁免——审批中挂满 30min 也杀"
        );
        // ② 软帽：idle≥300 且无挂起审批 → Some("soft")。
        assert_eq!(
            watchdog_verdict(600, 300, 0, false, false),
            Some("soft"),
            "静默到软帽＝判挂死收口"
        );
        // ③ 审批豁免：idle≥300 但 pending>0 → None（挂着卡等人＝合法静默）。
        assert_eq!(
            watchdog_verdict(600, 300, 1, false, false),
            None,
            "审批等人不杀——软帽带审批感知"
        );
        // ④ 未到帽：idle<300 → None。
        assert_eq!(
            watchdog_verdict(600, 299, 0, false, false),
            None,
            "5 分钟内的沉默是常温思考"
        );
        // ⑤ done 拍内不抢发（硬帽到点也拦——终态已定，⛔ 补刀）。
        assert_eq!(
            watchdog_verdict(1800, 400, 0, true, false),
            None,
            "done 已发＝watchdog 收手"
        );
        // ⑥ finished（进程已终）拍内同样收手。
        assert_eq!(
            watchdog_verdict(1800, 400, 0, false, true),
            None,
            "进程已终＝watchdog 收摊"
        );
        // ⑦ done 优先于 hard（判定序：终态检查在前）。
        assert_eq!(
            watchdog_verdict(1800, 0, 0, true, true),
            None,
            "终态双旗齐立更要收手"
        );
        // ⑧ 大小自洽：软帽 < 审批窗 < 硬帽，且硬帽 > 审批窗×2（处方侧证——540s fail-closed
        //    已在，帽必须罩得住两倍审批窗，审批结束后的静默仍落在软硬帽的射程内）。
        assert!(
            WATCHDOG_SOFT_SECS < crate::approval::APPROVAL_TIMEOUT_SECS,
            "软帽要小于审批窗（否则审批静默期误杀）"
        );
        assert!(
            WATCHDOG_HARD_SECS > crate::approval::APPROVAL_TIMEOUT_SECS * 2,
            "硬帽要罩得住两倍审批窗（处方侧证）"
        );
    }

    /// R9 wiring 源码钉：Job 挂载（A39）＋读循环拨表＋done/finished 置位＋收口收尾
    /// （terminate_tree_and_wait）＋close 兜底 tripped 拦双发＋审批感知接线——六钉。
    /// 摘任一钉＝watchdog 掉一条臂（挂不上 Job＝收不了树；不拨表＝软帽恒到点；
    /// 不置 done＝终态后误杀；不拦 close 兜底＝同一轮双 error）。
    #[test]
    fn r9_watchdog_wiring_six_nails() {
        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        // ① A39：spawn Ok 臂挂 Job Object（KILL_ON_JOB_CLOSE——孤儿面闭）。
        assert!(
            src.contains("crate::process::assign_kill_on_close_job(&child)"),
            "子进程要挂进 KILL_ON_JOB_CLOSE 的 Job（A39）"
        );
        // ② 读循环每行拨表（软帽从这颗账起算）。
        assert!(
            src.contains(
                "last_output.store(unix_now_secs(), std::sync::atomic::Ordering::Relaxed)"
            ),
            "读循环每行拨表——「有输出」是活着的证据"
        );
        // ③ done 置位同步给 watchdog（终态拍不抢发）。
        assert!(
            src.contains("done_flag.store(true, std::sync::atomic::Ordering::Relaxed)"),
            "done 置位要同步给 watchdog"
        );
        // ④ 收口＝Job terminate 整树（R499 的等树死臂，⛔ 只杀直子漏孙辈）。
        assert!(
            src.contains("job.terminate_tree_and_wait(5000)"),
            "收口走 terminate_tree_and_wait——整树点名＋等树死"
        );
        assert!(
            src.contains("active_run.attach(child, #[cfg(windows)] job.clone())"),
            "spawn 后立刻把进程树交给停止注册表"
        );
        assert!(
            src.contains("|| active_w.cancelled.load(Ordering::SeqCst) { break; }"),
            "正常终态/取消后 watchdog 必须退，不能抱着 Job Arc 到进程结束"
        );
        // ⑤ 审批感知接线（软帽豁免的真源在 approval 表）。
        assert!(
            src.contains("crate::approval::pending_count()"),
            "软帽判据要读挂起审批真源"
        );
        // ⑥ close 兜底被 tripped 拦（watchdog 的 error 就是终态，⛔ 同轮双发）。
        assert!(
            src.contains(
                "if !done && !cancelled && !tripped.load(std::sync::atomic::Ordering::Relaxed)"
            ),
            "close 兜底要拦取消与 watchdog——双 error 拦死"
        );
        // ⑦ finished 在 wait 后收摊（进程已终 ⛏ 再触发）。
        let wait_at = src
            .find("let status = active_run.wait();")
            .expect("wait 臂在");
        let fin_at = src
            .find("finished.store(true, std::sync::atomic::Ordering::Relaxed);")
            .expect("finished 收摊在");
        assert!(
            fin_at > wait_at,
            "finished 收摊压在 wait 之后（进程真终了才收 watchdog）"
        );
    }

    #[test]
    fn connection_input_and_result_fail_closed_without_echoing_secrets() {
        assert_eq!(
            parse_connection_input("mock", &json!({})).err(),
            Some("invalid_backend")
        );
        assert_eq!(
            parse_connection_input("claude", &json!({})).err(),
            Some("api_key_required")
        );
        assert!(
            parse_connection_input("claude", &json!({ "apiKey": "k" })).is_ok(),
            "只读目录无需 model"
        );
        assert_eq!(
            parse_connection_input("opencode", &json!({ "apiKey": "k" })).err(),
            Some("base_url_required")
        );
        assert_eq!(
            parse_connection_input(
                "opencode",
                &json!({ "baseUrl": "http://localhost:11434/v1", "command": "calc" })
            )
            .err(),
            Some("invalid_config")
        );
        assert_eq!(
            parse_connection_input("claude", &json!({ "apiKey": "k\n", "model": "m" })).err(),
            Some("invalid_key")
        );

        assert_eq!(
            parse_connection_input(
                "opencode",
                &json!({ "baseUrl": "http://127.0.0.1:11434/v1\n" })
            )
            .err(),
            Some("invalid_url")
        );
        assert!(parse_connection_input(
            "opencode",
            &json!({ "baseUrl": "http://127.0.0.1:11434/v1" })
        )
        .is_ok());

        let saved = vec![AgentConfig {
            backend: AgentBackend::Claude,
            model: Some("saved-model".to_string()),
            api_key: Some("saved-key".to_string()),
            base_url: Some("http://localhost:11434/v1".to_string()),
            permission_mode: None,
        }];
        let inherited = parse_connection_input_with_stored(
            "claude",
            &json!({ "apiKey": null, "baseUrl": "", "model": null }),
            &saved,
        )
        .expect("同 backend 空 draft 要继承内存值");
        assert_eq!(inherited.api_key, "saved-key");
        assert_eq!(inherited.base_url, "http://localhost:11434/v1");
        assert_eq!(inherited.model, "saved-model");
        let changed_endpoint = parse_connection_input_with_stored(
            "claude",
            &json!({ "apiKey": null, "baseUrl": "https://other.example/v1", "model": null }),
            &saved,
        )
        .err()
        .expect("Claude 换端点却不交新 key＝拒单，不能继承旧 key");
        assert_eq!(changed_endpoint, "api_key_required");
        let mut saved_opencode = saved.clone();
        saved_opencode[0].backend = AgentBackend::Opencode;
        let changed_opencode = parse_connection_input_with_stored(
            "opencode",
            &json!({ "apiKey": null, "baseUrl": "https://other.example/v1", "model": null }),
            &saved_opencode,
        )
        .expect("OpenCode 换端点仍可无凭据测试");
        assert!(changed_opencode.api_key.is_empty(), "换端点⛔ 继承旧 key");
        assert_eq!(changed_opencode.base_url, "https://other.example/v1");
        let overridden = parse_connection_input_with_stored(
            "claude", &json!({ "apiKey": "draft-key", "baseUrl": "https://draft.example", "model": "draft-model" }), &saved,
        ).expect("非空 draft 要赢");
        assert_eq!(overridden.api_key, "draft-key");
        assert_eq!(overridden.base_url, "https://draft.example");
        assert_eq!(overridden.model, "draft-model");
        assert_eq!(
            parse_connection_input_with_stored(
                "claude",
                &json!({}),
                &[AgentConfig {
                    backend: AgentBackend::Opencode,
                    model: Some("wrong".to_string()),
                    api_key: Some("wrong-key".to_string()),
                    base_url: Some("https://wrong.example".to_string()),
                    permission_mode: None,
                }],
            )
            .err(),
            Some("api_key_required"),
            "错 backend 的 key 不能继承"
        );
        let no_wrong_key = parse_connection_input_with_stored(
            "opencode",
            &json!({ "baseUrl": "http://localhost:11434/v1", "apiKey": null }),
            &saved,
        )
        .expect("显式 base 仍可测");
        assert!(
            no_wrong_key.api_key.is_empty(),
            "错 backend 的 key 不能混入 Authorization"
        );

        let input = parse_connection_input("opencode", &json!({
            "baseUrl": "https://gateway.example/private", "apiKey": "secret-key-123", "model": "missing"
        })).expect("合法配置要能解析");
        let safe = connection_result(
            &json!({
                "ok": true, "status": 200, "kind": "models",
            "message": "leak secret-key-123 https://gateway.example/private",
                "models": ["model-b", "model-a", "model-a", "leak-secret-key-123", "https://gateway.example/private",
                        "https%3A%2F%2Fgateway.example%2Fprivate", "\nmodel-control", "x".repeat(250)]
            }),
            &input,
        );
        assert_eq!(safe["models"], json!(["model-a", "model-b"]));
        assert_eq!(safe["ok"], true);
        assert!(safe["message"].as_str().unwrap().contains("未找到所选模型"));
        let encoded = serde_json::to_string(&safe).unwrap();
        assert!(!encoded.contains("secret-key-123") && !encoded.contains("gateway.example"));

        assert!(!encoded.contains("model-control"));
        for legacy_kind in ["chat", "claude"] {
            assert_eq!(
                connection_result(
                    &json!({ "ok": true, "status": 200, "kind": legacy_kind, "message": "旧协议" }),
                    &input
                )["ok"],
                false,
                "旧推理成功协议不能再被接受"
            );
        }
        assert_eq!(
            connection_result(
                &json!({
                    "ok": false, "status": 200, "kind": "models", "models": ["model-a"]
                }),
                &input
            )["ok"],
            false,
            "ok=false 不能靠 kind 冒充成功"
        );
        assert!(connection_failure("http", 404)["message"]
            .as_str()
            .unwrap()
            .contains("不会发送推理请求"));

        for url in [
            "https://user:pass@example.test",
            "https://example.test/?key=x",
            "https://example.test/#x",
            "https://example.test\\path",
            "https://example.test/%0a",
            "https://example.test/%5c",
        ] {
            let got = run_connection_probe_with(
                "opencode".to_string(),
                json!({ "baseUrl": url, "apiKey": "k" }),
                node_bin(),
                std::time::Duration::from_secs(3),
                &[],
            );
            assert_eq!(got["ok"], false, "非法 URL 不能发请求: {url}");
            assert_eq!(got["status"], 0);
            assert!(!serde_json::to_string(&got).unwrap().contains(url));
        }
    }

    #[test]
    fn connection_script_prefers_the_selected_single_source_and_can_fall_back() {
        let resource = PathBuf::from("resource");

        let manifest = std::path::Path::new("repo/src-tauri");

        let resource_script = resource.join("sidecar").join("test-connection.mjs");
        let repo_script = manifest
            .join("..")
            .join("sidecar")
            .join("test-connection.mjs");
        assert_eq!(
            connection_script_in(
                |p| p == resource_script,
                Some(resource.clone()),
                manifest,
                true
            ),
            Some(resource_script.clone())
        );
        assert_eq!(
            connection_script_in(
                |p| p == repo_script,
                Some(resource.clone()),
                manifest,
                false
            ),
            Some(repo_script.clone())
        );
        assert_eq!(
            connection_script_in(|p| p == repo_script, Some(resource), manifest, true),
            Some(repo_script)
        );
        assert_eq!(connection_script_in(|_| false, None, manifest, true), None);
    }

    const MOCK_CONNECTION_SERVER: &str = r#"
'use strict';
const http = require('node:http');
const secret = 'test-secret-conn-123';
let posts = 0;
let origin = '';
const server = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method !== 'GET') posts += 1;
  const send = (status, value, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(value));
  };
  if (path === '/slow/models') return;
  if (path === '/drop/models') { req.socket.destroy(); return; }
  if (path === '/redirect/models') return send(302, { redirect: true }, { location: '/openai/v1/models' });
  if (path === '/forbidden/models') return send(403, { error: secret });
  if (path === '/missing/models') return send(200, { data: [{ id: 'only-other-model' }] });
  if (path === '/empty/models') return send(200, { data: [] });
  if (path === '/malformed/models') return send(200, { unexpected: true });
  if (path === '/large/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ data: [{ id: 'a'.repeat(1024 * 1024 + 1) }] }));
  }
  if (path === '/claude/v1/models') {
    if (req.method !== 'GET' || req.headers['x-api-key'] !== secret
      || req.headers['anthropic-version'] !== '2023-06-01') return send(400, { error: 'bad Claude GET' });
    return send(200, { data: [{ id: 'claude-sonnet' }] });
  }
  if (path === '/openai/v1/models') {
    if (req.method !== 'GET' || req.headers.authorization !== 'Bearer ' + secret) return send(401, { error: secret });
    return send(200, { data: [{ id: 'model-b' }, { id: 'model-a' }, { id: 'model-a' },
      { id: 'leak-' + secret }, { id: origin }, { id: 'https://gateway.example/private' },
      { id: 'bad\nmodel' }, { id: 'x'.repeat(250) }] });
  }
  if (path === '/public/models') {
    if (req.headers.authorization) return send(400, { error: 'empty key sent Authorization' });
    return send(200, { models: ['public-model'] });
  }
  const status = /^\/status\/(\d+)\/models$/.exec(path);
  if (status) return send(Number(status[1]), { error: secret });
  if (path === '/audit/models') return send(200, { data: [{ id: 'posts=' + posts }] });
  if (path.includes('/chat/completions')) return send(200, { choices: [{ message: { content: 'must-not-run' } }] });
  send(404, { error: 'not found' });
});
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port;
  process.stdout.write(String(server.address().port) + '\n');
});
"#;

    #[test]
    fn connection_probe_exercises_real_http_get_models_and_failures() {
        struct ServerGuard(Child);
        impl Drop for ServerGuard {
            fn drop(&mut self) {
                let _ = self.0.kill();
                let _ = self.0.wait();
            }
        }

        let mut server = ServerGuard(
            Command::new(node_bin())
                .arg("-e")
                .arg(MOCK_CONNECTION_SERVER)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .env("NODE_USE_ENV_PROXY", "1")
                .spawn()
                .expect("HTTP mock 要能启动"),
        );
        let mut port = String::new();
        BufReader::new(server.0.stdout.take().unwrap())
            .read_line(&mut port)
            .expect("mock 要报监听端口");
        let base = format!("http://127.0.0.1:{}", port.trim());
        let env = [
            ("NO_PROXY", "127.0.0.1,localhost"),
            ("no_proxy", "127.0.0.1,localhost"),
            ("HTTP_PROXY", ""),
            ("HTTPS_PROXY", ""),
            ("ALL_PROXY", ""),
        ];
        let run = |backend: &str, path: &str, model: &str| {
            run_connection_probe_with(
                backend.to_string(),
                json!({ "baseUrl": format!("{base}{path}"), "apiKey": "test-secret-conn-123", "model": model }),
                node_bin(),
                std::time::Duration::from_secs(4),
                &env,
            )
        };

        let listed = run("opencode", "/openai/v1", "model-a");
        assert_eq!(listed["ok"], true, "models 真 HTTP GET 要成功: {listed}");
        assert_eq!(listed["status"], 200);
        assert_eq!(listed["models"], json!(["model-a", "model-b"]));

        let listed_text = serde_json::to_string(&listed).unwrap();
        assert!(
            !listed_text.contains("test-secret-conn-123")
                && !listed_text.contains("gateway.example")
        );
        assert!(!listed_text.contains("127.0.0.1"));

        let claude = run("claude", "/claude", "");
        assert_eq!(
            claude["ok"], true,
            "Claude GET /v1/models 与 headers 要成功: {claude}"
        );
        assert_eq!(claude["models"], json!(["claude-sonnet"]));

        let public = run_connection_probe_with(
            "opencode".to_string(),
            json!({
                "baseUrl": format!("{base}/public"), "apiKey": "", "model": "public-model"
            }),
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(public["ok"], true, "空 key 要省略 Authorization: {public}");

        let auth = run_connection_probe_with(
            "opencode".to_string(),
            json!({
                "baseUrl": format!("{base}/openai/v1"), "apiKey": "wrong", "model": "model-a"
            }),
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(auth["ok"], false);
        assert_eq!(auth["status"], 401);
        assert!(auth["message"].as_str().unwrap().contains("认证失败"));

        let forbidden = run("opencode", "/forbidden", "model-a");
        assert_eq!(forbidden["ok"], false);
        assert_eq!(forbidden["status"], 403);

        for status in [404, 405, 501] {
            let got = run("opencode", &format!("/status/{status}"), "model-a");
            assert_eq!(got["ok"], false, "{status} 不能 fallback 成推理成功: {got}");
            assert_eq!(got["status"], status);
            assert!(got["message"]
                .as_str()
                .unwrap()
                .contains("不会发送推理请求"));
        }

        let malformed = run("opencode", "/malformed", "model-a");
        assert_eq!(
            malformed["ok"], false,
            "无法解析目录不能 fallback 成推理成功: {malformed}"
        );
        assert_eq!(malformed["status"], 200);

        let missing = run("opencode", "/missing", "not-listed");
        assert_eq!(missing["ok"], true, "200 缺模型仍成功: {missing}");
        assert!(missing["message"]
            .as_str()
            .unwrap()
            .contains("未找到所选模型"));
        let empty = run("opencode", "/empty", "not-listed");
        assert_eq!(empty["ok"], true);
        assert_eq!(empty["models"], json!([]));

        let redirect = run("opencode", "/redirect", "model-a");
        assert_eq!(redirect["ok"], false);
        assert_eq!(redirect["status"], 302);
        assert!(redirect["message"].as_str().unwrap().contains("不会跟随"));

        let large = run("opencode", "/large", "model-a");
        assert_eq!(large["ok"], false);
        assert_eq!(large["status"], 200);
        assert!(large["message"].as_str().unwrap().contains("大小限制"));
        let network = run("opencode", "/drop", "model-a");
        assert_eq!(network["ok"], false);
        let network_text = serde_json::to_string(&network).unwrap();
        assert!(
            !network_text.contains("test-secret-conn-123") && !network_text.contains("127.0.0.1")
        );

        let saved = vec![AgentConfig {
            backend: AgentBackend::Claude,
            model: Some("claude-sonnet".to_string()),
            api_key: Some("test-secret-conn-123".to_string()),
            base_url: Some(format!("{base}/claude")),
            permission_mode: None,
        }];
        let inherited = run_connection_probe_with_stored(
            "claude".to_string(),
            json!({ "apiKey": null, "baseUrl": "", "model": null }),
            saved.clone(),
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(
            inherited["ok"], true,
            "同 backend 空 key/base/model 要继承内存值: {inherited}"
        );
        let wrong_backend = run_connection_probe_with_stored(
            "opencode".to_string(),
            json!({ "baseUrl": format!("{base}/openai/v1"), "apiKey": null }),
            saved,
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(
            wrong_backend["ok"], false,
            "错 backend 不能继承 Claude key: {wrong_backend}"
        );
        assert_eq!(wrong_backend["status"], 401);

        // 直接验证 include_str! 内嵌源码的真实脚本行为，⛔ 只钉死常量。
        let embedded = run_connection_probe_with_stored(
            "claude".to_string(),
            json!({ "baseUrl": format!("{base}/claude"), "apiKey": "test-secret-conn-123" }),
            Vec::new(),
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(
            embedded["ok"], true,
            "编译源码兜底也要发 Claude GET: {embedded}"
        );
        let embedded_404 = run_connection_probe_with_stored(
            "opencode".to_string(),
            json!({ "baseUrl": format!("{base}/status/404"), "apiKey": "test-secret-conn-123", "model": "x" }),
            Vec::new(),
            node_bin(),
            std::time::Duration::from_secs(4),
            &env,
        );
        assert_eq!(embedded_404["ok"], false);
        assert_eq!(embedded_404["status"], 404);

        let timed = run_connection_probe_with(
            "opencode".to_string(),
            json!({
                "baseUrl": format!("{base}/slow"), "apiKey": "test-secret-conn-123", "model": "model-a"
            }),
            node_bin(),
            std::time::Duration::from_millis(250),
            &env,
        );
        assert_eq!(timed["ok"], false);
        assert_eq!(timed["status"], 0);
        assert!(timed["message"].as_str().unwrap().contains("超时"));
        let audit = run("opencode", "/audit", "");
        assert_eq!(
            audit["models"],
            json!(["posts=0"]),
            "整条探针链只能发 GET: {audit}"
        );
    }

    /// acceptEdits 的桌面语义＝Claude CLI 档位照旧，但不得冒充桥写入自动放行。
    /// 现有桥豁免只收一个布尔值且名单含覆写；本文件无权按工具/实参再收窄，故必须保留审批。
    #[test]
    fn agent_regression_accept_edits_keeps_bridge_and_native_gates() {
        let root = std::env::temp_dir().join(format!(
            "vv-accept-edits-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(saved, _)| saved != &root);
        assert!(set_config(
            &root,
            json!({ "backend": "claude", "config": { "permissionMode": "acceptEdits" } })
        )
        .is_ok());
        let cfg = picked_at(&root).expect("本根配置要在");
        let posture = agent_posture(&cfg.backend, &cfg);
        assert_eq!(
            posture.mode, "acceptEdits",
            "CLI 档位不能被偷换成 bypassPermissions"
        );
        assert!(posture.gated, "acceptEdits 仍有闸：原生写面继续摘掉");
        assert_eq!(
            disallowed_tools_args(posture.gated),
            vec![
                "--disallowedTools",
                "Edit",
                "MultiEdit",
                "Write",
                "NotebookEdit",
                "Bash"
            ],
            "shell 与原生写面都不能因 acceptEdits 放行"
        );
        assert!(
            !explicit_full_access(&root),
            "acceptEdits 不得开启桥执行器的完全访问豁免（其窄名单仍含覆写）"
        );
        let notice = claude_mcp_notice(&posture, false).expect("acceptEdits 要单独说清桌面语义");
        assert!(
            notice.contains("acceptEdits 不等于桌面桥自动写入"),
            "文案必须点破取舍：{notice}"
        );
        assert!(
            notice.contains("继续走既有审批"),
            "桥编辑与覆写仍要审批：{notice}"
        );
        assert!(
            notice.contains("不等于 bypassPermissions"),
            "不得把两种档位说成同一件事：{notice}"
        );
        CURRENT
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .retain(|(saved, _)| saved != &root);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn agent_regression_disabled_mcp_notice_is_honest_for_every_claude_mode() {
        let cfg = |mode: &str| AgentConfig {
            backend: AgentBackend::Claude,
            model: None,
            api_key: None,
            base_url: None,
            permission_mode: Some(mode.to_string()),
        };
        for mode in ["default", "acceptEdits", "bypassPermissions"] {
            let posture = agent_posture(&AgentBackend::Claude, &cfg(mode));
            let notice = claude_mcp_notice(&posture, true).expect("显式禁用必须有诚实裸跑文案");
            assert!(
                notice.contains("VV_DISABLE_MCP 已显式设置"),
                "{mode} 要说明显式对比模式"
            );
            assert!(
                notice.contains("无桥对比模式"),
                "{mode} 要说明确实裸跑：{notice}"
            );
            assert!(
                notice.contains("桌面桥未挂载"),
                "{mode} 不得声称桥就位：{notice}"
            );
            assert!(
                !notice.contains("桌面壳自带桥已就位"),
                "{mode} 不得念就位假话：{notice}"
            );
        }
    }

    #[test]
    fn agent_regression_claude_mcp_missing_bridge_fails_closed() {
        let file = std::env::temp_dir().join(format!(
            "vv-mcp-missing-server-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let cwd = PathBuf::from("D:/project");
        let err = claude_mcp_args_with(false, None, None, &cwd, file, |_, _| {
            panic!("桥文件缺席时不得写临时配置")
        })
        .unwrap_err();
        assert!(
            err.contains("mcp-server.cjs 不在场"),
            "真实原因要上屏：{err}"
        );
    }

    #[test]
    fn agent_regression_claude_mcp_missing_nonce_fails_closed() {
        let file = std::env::temp_dir().join(format!(
            "vv-mcp-missing-nonce-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let cwd = PathBuf::from("D:/project");
        let err = claude_mcp_args_with(
            false,
            Some(PathBuf::from("D:/tools/mcp-server.cjs")),
            None,
            &cwd,
            file,
            |_, _| panic!("nonce 缺席时不得写临时配置"),
        )
        .unwrap_err();
        assert!(err.contains("nonce 缺席"), "真实原因要上屏：{err}");
    }

    #[test]
    fn agent_regression_claude_mcp_write_failure_fails_closed_and_cleans_partial_file() {
        let file = std::env::temp_dir().join(format!(
            "vv-mcp-write-failed-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let cwd = PathBuf::from("D:/project");
        let err = claude_mcp_args_with(
            false,
            Some(PathBuf::from("D:/tools/mcp-server.cjs")),
            Some("private-pipe".to_string()),
            &cwd,
            file.clone(),
            |path, _| {
                std::fs::write(path, "partial").unwrap();
                Err(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    "test write denied",
                ))
            },
        )
        .unwrap_err();
        assert!(err.contains("桥配置写不进临时档"), "真实原因要上屏：{err}");
        assert!(
            err.contains("test write denied"),
            "OS 错误原话要保留：{err}"
        );
        assert!(!file.exists(), "写失败的半颗配置也要收走，不能留成下次误用");
    }

    #[test]
    fn agent_regression_claude_mcp_explicit_disable_keeps_bare_run() {
        let file = std::env::temp_dir().join(format!(
            "vv-mcp-disabled-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        let cwd = PathBuf::from("D:/project");
        let setup = claude_mcp_args_with(true, None, None, &cwd, file, |_, _| {
            panic!("显式禁用不得探桥、写配置或报错")
        })
        .expect("VV_DISABLE_MCP 是对比模式，不是故障");
        assert!(setup.is_none(), "显式禁用必须交空 MCP 参数，保留裸跑");
    }

    #[test]
    fn agent_regression_claude_mcp_ready_uses_private_pipe_and_strict_config() {
        let server = PathBuf::from("D:/tools/mcp-server.cjs");
        let file = PathBuf::from("D:/temp/vv-claude-mcp-test.json");
        let cwd = PathBuf::from("D:/project");
        let mut captured = None;
        let setup = claude_mcp_args_with(
            false,
            Some(server.clone()),
            Some("private-pipe".to_string()),
            &cwd,
            file.clone(),
            |path, body| {
                captured = Some((path.clone(), body.to_string()));
                Ok(())
            },
        )
        .expect("桥文件、nonce、写盘都在时必须成功")
        .expect("成功必须带配置档");
        assert_eq!(
            setup.0,
            vec![
                "--mcp-config".to_string(),
                file.to_string_lossy().to_string(),
                "--strict-mcp-config".to_string(),
            ]
        );
        assert_eq!(setup.1, file);
        let (written_path, body) = captured.expect("配置必须真写");
        assert_eq!(written_path, setup.1);
        let cfg: Value = serde_json::from_str(&body).expect("临时配置必须是合法 JSON");
        assert_eq!(
            cfg["mcpServers"]["verilog-visualizer"]["args"],
            json!([
                server.to_string_lossy(),
                "--project",
                cwd.to_string_lossy(),
                "--pipe",
                "private-pipe",
            ])
        );
    }

    #[test]
    fn agent_regression_claude_mcp_failure_event_precedes_spawn_and_returns() {
        let event = claude_mcp_failure_event("session-test", "nonce 缺席");
        assert_eq!(event["vvh"], "push");
        assert_eq!(event["op"], "agent");
        assert_eq!(event["event"]["sessionId"], "session-test");
        assert_eq!(event["event"]["type"], "error");
        let message = event["event"]["message"].as_str().unwrap_or_default();
        assert!(
            message.contains("nonce 缺席"),
            "error 要带真实原因：{message}"
        );
        assert!(
            message.contains("已停止本轮"),
            "error 要说明本轮已收口：{message}"
        );
        assert!(message.contains("无桥裸跑"), "禁止静默降级：{message}");

        let src = include_str!("agent.rs")
            .split("mod tests")
            .next()
            .unwrap_or("");
        let call = src
            .find("claude_mcp_args(&app, &cwd)")
            .expect("生产臂要接桥装配");
        let emit = src
            .find("claude_mcp_failure_event(&session_id, &reason)")
            .expect("失败要交 error 事件");
        let spawn = src.find("command.spawn()").expect("spawn 臂要在");
        assert!(call < emit && emit < spawn, "桥失败必须在 spawn 前结算");
        let arm = &src[emit..spawn];
        assert!(arm.contains("return;"), "失败臂必须结束本轮，不能继续裸跑");
    }
}
