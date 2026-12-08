//! 桌面壳的 MCP 桥服务端（R163-B 第二刀＝§4#14 通道本体）。
//!
//! 形状逐字对齐扩展壳 `extension/src/mcpBridge.ts`：Windows 命名管道上的 NDJSON，
//! 一枪一回 `{"id","tool","args"}` → `{"id","ok":true,"result"}` | `{"id","ok":false,"code","message","traceId","hint"?}`；
//! 一切异常折成 ok:false（连接活到下一枪）。`mcp/mcp-server.cjs`（claude spawn 的 stdio↔管道桥）
//! 零判断——它只吃 `sys.listTools` 现读并过滤 `surfaces∋mcp`，所以**注册表说什么，agent 就看到什么**。
//!
//! 管道名＝工程根规范化（`\`→`/`、去尾 `/`、lowercase）后的 SHA-1 前 12 hex——
//! 与 `mcpBridge.pipeNameFor`/`mcp-server.cjs` 三处各算一遍必须逐字同算法（cargo 测试钉 node 现算期望值）。
//!
//! 身份由传输层钉死（卷六十二纪律）：这条线上 subject="agent"、channel="mcp"（与扩展壳 CALLER_AGENT 同维，
//! R154 定案：subject 永远是身份，channel 才是入口——两壳账本并读靠这两颗）。
//!
//! ## 注册表现况：颗数⛔ 写在这句话里（本档头以前就漂过一次），由两处现报
//! 在册名单与颗数＝那颗 `assert_eq!(tools.len(), N)`（改一张表它就响）＋ `sys.listTools` 回包的 `total`；
//! 读／写的切分＝契约的 `requiresApproval` 档位，逐颗由 `registry_authorization_matches_the_contract` 对账。
//! 历史那一句照旧留档（v1 曾＝只读三颗、写面 0 颗——那时"有意的诚实"是：桌面壳⛔ 弹窗原语，
//! 桥上放行写面＝绕过审批＝§4#13/#14 要杀的假安全）。R163-C 装上 HITL 在屏浮卡、R190 补 `fs.writeTextFile`
//! 之后，写面按**契约档位**逐颗放开（在册写面的名单由 `registry_authorization_matches_the_contract` 逐颗对账，
//! ⛔ 在这里数一颗），其中 `requiresApproval:true` 的只有
//! `fs.writeTextFile`／`host.importLegacyData` 两颗真经浮卡，其余三颗按现有口径＝写新文件/新键
//! （与 `fs.createFile` 同档＝⛔ 点头）。
//! ⚠ 两纪纪律钉在这里：① "要不要人点头"只由 `extension/api/vv-api.defaults.json` 一处决定，桌面这张表是它的
//! 抄本，两颗尺互为 redundancy（cargo `registry_authorization_matches_the_contract` ＋ vitest `tauriMirror` ①-e/⑬）；
//! ② ⛔ 把**颗数或写面下落**抄进任何一句面向 agent 的话里（R200／#150：那颗 `sys.listTools` 的 description 与
//! `NOT_REGISTERED` 的 message/hint 都曾逐字写着"只读三颗／恒为 0 颗／写面五颗真过浮卡"，而 `mcp-server.cjs`
//! 把这些串原样拼进 MCP `tools/list`＝每个外部 agent 收到的目录是旧的）。颗数一律由回包现报（`total`／`scope`）。

use crate::audit;
use crate::protocol::errf;
use crate::user_tools; // #13 P3-e：user.* 五颗的实体主人（校验/沙箱/落盘/名册）
use serde_json::{json, Value};
use std::path::Path;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// 单行请求的硬帽（与 mcpBridge 同数：agent 塞 50MB 的 args 不是想伺候的调用方）。
/// 单位＝**字节**（`String::len()` 本来就是 UTF-8 字节）；扩展壳旧形数的是 UTF-16 位＝同一句
/// "单行超 1048576B 帽"两壳两种判法，中文正文最多差三倍（R238／#170）。
const MAX_LINE: usize = 1024 * 1024;

/// R456（审查 §4 稳定性残余②）：`serve_one_pipe` 每连接 `thread::spawn` 且旧形**无全局并发帽** ⇒
/// 恶意/失控客户端多连可无界涨线程与内存。到帽＝拒这一发（drop 已连接的柄＝客户端当场断），
/// 计数由 `ConnPermit` 的 Drop 归还（三条 return 路全兜，⛔ 手写多处减）。
const MAX_LIVE_CONNS: usize = 32;
static LIVE_CONNS: AtomicUsize = AtomicUsize::new(0);
struct ConnPermit;
impl Drop for ConnPermit {
    fn drop(&mut self) {
        LIVE_CONNS.fetch_sub(1, Ordering::SeqCst);
    }
}

/// R456（审查 §4 稳定性残余③）：换根退役 probe 的重试窗常量化＋硬预算；窗耗尽仍戳不醒旧环
/// ＝**上账可见**（⛔ 静默留一颗永挂的旧管继续接客）。
const RETIRE_PROBE_ATTEMPTS: usize = 20;
const RETIRE_PROBE_BUDGET_MS: u64 = 1000;
static RETIRE_PROBE_FAILED: AtomicBool = AtomicBool::new(false);

/// `\n` 分帧（R238／#170）：缓冲按**字节**攒，只对**完整的一行**做 UTF-8 解码。
/// 旧形每读一块就 `String::from_utf8_lossy(&buf[..n])` 再拼进 `pending`——一颗中文（3 字节）
/// 被两块管道写切开时两边各得一个 U+FFFD＝agent 交上来的中文正文被**静默改坏**，
/// 而 `fs.writeTextFile` 照落盘、照记 `approved`（桌面与扩展壳同形，两边一起修）。
/// 交回这一拍解出的完整行；`None`＝攒到两倍帽还没等到换行＝没有换行的巨物，调用方掐线。
#[cfg(any(windows, test))]
pub(crate) fn take_lines(pending: &mut Vec<u8>, chunk: &[u8]) -> Option<Vec<String>> {
    pending.extend_from_slice(chunk);
    let mut lines: Vec<String> = Vec::new();
    while let Some(pos) = pending.iter().position(|b| *b == b'\n') {
        let mut raw: Vec<u8> = pending.drain(..=pos).collect();
        raw.pop(); // 丢掉那颗分帧用的 \n——正文⛔ 吃进换行
        lines.push(String::from_utf8_lossy(&raw).into_owned());
    }
    if pending.len() > MAX_LINE * 2 {
        return None;
    }
    Some(lines)
}

/// 帧头捞调用方 id（超帽帧拒单的身份来源）：工整形参的 id 住在帧头几百字节内——手扫 `"id":` 后的
/// 数字/串两形（handle_line 的 id 取法同族；扫不到＝Null 照旧，⛔ 猜）。
fn salvage_frame_id(head: &[u8]) -> Value {
    let s = String::from_utf8_lossy(head);
    let Some(i) = s.find("\"id\":") else {
        return Value::Null;
    };
    let rest = s[i + 5..].trim_start();
    if let Some(q) = rest.strip_prefix('"') {
        if let Some(end) = q.find('"') {
            return json!(&q[..end]);
        }
        return Value::Null;
    }
    let digits: String = rest
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .take(20)
        .collect();
    if digits.is_empty() {
        Value::Null
    } else {
        digits
            .parse::<u64>()
            .map(|n| json!(n))
            .unwrap_or(Value::Null)
    }
}

/// 超帽帧拒单的唯一构造处（RT-13「回拒单⛔ 掐线」＋指挥定案「工具侧预量＋结构化拒＋上账」2026-11-08）：
/// 帧超帽＝工具永远看不见它（整帧都没进得来），所以预量落在**帧门卫**这层——
/// ① 报数：实量字节（丢弃模里逐拍累计——内容⛔ 进内存，数照记）；② 身份捞回（帧头扫 id＝客那边
///   等着的那个号能对上——不再干等 45s）；③ 指路：分批（多枪小帧）或直接写盘（大产物先
///   fs.writeTextFile 分批落进工程、再按名引）；④ 上账：denied 一笔（这族拒收此前连账都没有）。
#[cfg(windows)]
fn oversized_frame_refusal(root: &Path, head: &[u8], measured: usize) -> Value {
    let id = salvage_frame_id(head);
    let over = measured.saturating_sub(MAX_LINE);
    let msg = format!("请求帧超帽：实发 {measured}B（帽 {MAX_LINE}B，超 {over}B）。装不下的产物请分批发（多枪小帧，各 ≤1MB）或直接写盘（先 fs.writeTextFile 分批落进工程、再按名引）。连接照活。");
    audit::log(
        root,
        "(超帽帧)",
        crate::gates::verdict_for("TOO_LARGE"),
        0,
        &audit::trace_id(),
        &json!({ "frameBytes": measured, "capBytes": MAX_LINE, "idRecovered": !id.is_null() }),
        Some("帧级拒收：单帧超帽（内容未进内存/未分发，账只记颗数与尺寸）"),
        "agent",
        "mcp",
    );
    json!({ "id": id, "ok": false, "code": "TOO_LARGE", "message": msg })
}

// ────────────────────────────── SHA-1（手写）──────────────────────────────
// 离线构建⛔ 赌新 crate；先例＝audit.rs 手写 civil_from_days。
// 测试向量：FIPS 180-1 标准两颗＋node crypto 现算的规范化路径三案。
pub fn sha1_hex(data: &[u8]) -> String {
    let (mut h0, mut h1, mut h2, mut h3, mut h4): (u32, u32, u32, u32, u32) =
        (0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0);
    let ml = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&ml.to_be_bytes());
    for chunk in msg.chunks(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes(chunk[i * 4..i * 4 + 4].try_into().unwrap());
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for i in 0..80 {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5a827999u32),
                20..=39 => (b ^ c ^ d, 0x6ed9eba1),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8f1bbcdc),
                _ => (b ^ c ^ d, 0xca62c1d6),
            };
            let tmp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = tmp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }
    format!("{:08x}{:08x}{:08x}{:08x}{:08x}", h0, h1, h2, h3, h4)
}

/// 工程根 → 管道名**基名**。规范化三步与 `mcpBridge.pipeNameFor`/`mcp-server.cjs` 逐字同：
/// `\`→`/`、去尾 `/`（多颗）、lowercase；sha1 取前 12 hex。
/// ⚠ 基名⛔ 直接上桌起服（本机信任域①：按根可推导＝本机任意进程算得出就进得来）——
/// 真管名＝基名＋每进程 nonce（`pipe_name_live`／`pipe_name_for_instance`）。基名留着的唯一理由＝
/// 三处镜像算法的对账钉（node 侧现算）。
pub fn pipe_name_for(root_fs_path: &str) -> String {
    let norm = root_fs_path.replace('\\', "/");
    let norm = norm.trim_end_matches('/').to_lowercase();
    let h = &sha1_hex(norm.as_bytes())[..12];
    if cfg!(windows) {
        format!(r"\\.\pipe\vv-mcp-{}", h)
    } else {
        // posix 落 tmp 的 unix socket——std 的 UnixListener 虽能连但 mcp-server.cjs 吃的是
        // `\\.\pipe\` 形状的命名管道，两壳⛔ 各听一种管子。桌面壳 posix 构建＝桥不起（ensure 喊真话），
        // 这条路径进 §6 真机点验单，⛔ 假装支持。
        format!("{}/vv-mcp-{}.sock", std::env::temp_dir().display(), h)
    }
}

/// 管名 nonce（本机信任域①，2026-11-08 指挥派单）：管名从「按根可推导」改「基名＋每进程随机
/// nonce」——本机任意进程**算不出**门牌 ⇒ 连不上 ⇒ agent 工具面够不着（旧形：知道工程根路径＝
/// 门牌到手）。合法来路只有一条：我们起的进程在 argv/配置里**带着走**（--pipe／--mcp-pipe，
/// 每窗每轮现写现传）。外部手配 client 的发现口径＝应用界面读当前管名（状态面上屏＝前端线接线
/// 在案）——⛔ 落发现档到工程目录（落档＝任何同用户进程读到＝nonce 白造）。
/// 测试钩：`VV_MCP_NONCE` 在场＝用它（真机闸/红队台架起 exe 时自定一颗、两边算得齐——
/// ⛔ 生产设它＝推导性回潮）。随机源缺席＝None＝桥不起（fail-closed，⛔ 降级成可猜 nonce）。
fn pipe_nonce() -> Option<String> {
    if let Ok(n) = std::env::var("VV_MCP_NONCE") {
        let n: String = n
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
            .take(32)
            .collect();
        if !n.is_empty() {
            return Some(n);
        }
    }
    static RANDOM: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
    RANDOM
        .get_or_init(|| {
            #[cfg(windows)]
            {
                use windows_sys::Win32::Security::Cryptography::{
                    BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
                };
                let mut buf = [0u8; 8];
                let st = unsafe {
                    BCryptGenRandom(
                        std::ptr::null_mut(),
                        buf.as_mut_ptr(),
                        8,
                        BCRYPT_USE_SYSTEM_PREFERRED_RNG,
                    )
                };
                if st == 0 {
                    return Some(buf.iter().map(|b| format!("{b:02x}")).collect());
                }
                return None;
            }
            #[cfg(not(windows))]
            {
                use std::io::Read as _;
                let mut buf = [0u8; 8];
                if std::fs::File::open("/dev/urandom")
                    .and_then(|mut f| f.read_exact(&mut buf))
                    .is_ok()
                {
                    return Some(buf.iter().map(|b| format!("{b:02x}")).collect());
                }
                None
            }
        })
        .clone()
}

/// 活管名基座＝纯基名＋nonce（nonce 段只许从这里出——⛔ 各处自拼第二份）。None＝随机源缺席。
fn live_base(root_fs_path: &str) -> Option<String> {
    let base = pipe_name_for(root_fs_path);
    let n = pipe_nonce()?;
    Some(if cfg!(windows) {
        format!("{base}-{n}")
    } else {
        base.replace(".sock", &format!("-{n}.sock"))
    })
}

/// 活根管名（外部 agent 的门——先起先得的让位纪律照旧，但门牌外部推不出来）。
pub fn pipe_name_live(root_fs_path: &str) -> Option<String> {
    live_base(root_fs_path)
}

/// 实例管（RT-27① 收口）＋本机信任域① 加 nonce：`vv-mcp-<根哈希>-<nonce>-p<pid>`——**每颗桌面进程一根自己的管**。
/// 为什么要有它：同工程开两窗＝两进程，而根管全机只有一根 ⇒ 后到实例探活命中就让位，
/// 它的 in-app agent 被静默委托进先起那扇窗的桥——**审批卡弹在别人的窗**（人在 B 窗干活、
/// 卡在 A 窗冒头、A 窗的人替 B 窗的 agent 点头＝审批的用户归属错乱，红队 RT-27 五连灭直捕）。
/// 实例管让每扇窗的 agent 回自己的桥：卡上自己的窗、账进同一本（同根 ⇒ 同一本 .vv/audit，
/// 跨进程共写＝4981a92 链尾采纳在案）。
/// 分工：实例管**每窗必起**（⛔ 探活让位——它就是为本窗而生的）；根管照旧先起先得
/// （外部 agent 按根连＝落在主窗，这是文档口径不是 bug）。
/// 管名外部推不出来（nonce 段）；测试/台架的发现口径＝spawn 时给 exe 塞 `VV_MCP_NONCE` 后按同算法现算。
pub fn pipe_name_for_instance(root_fs_path: &str, pid: u32) -> Option<String> {
    let base = live_base(root_fs_path)?;
    Some(if cfg!(windows) {
        format!("{base}-p{pid}")
    } else {
        base.replace(".sock", &format!("-p{pid}.sock"))
    })
}

// ────────────────────────────── 注册表（真相＝这张表）──────────────────────────────

struct DesktopTool {
    id: &'static str,
    title: &'static str,
    description: &'static str,
    /// R226／#123：这张表⛔ 再带 `required`。必填的正本＝`shared/apiRequired.json` 的 `mcp` 段
    /// （读它＝`gates::mcp_required`）——旧形状是闸吃这张表的字面串、对外的 `inputSchema` 又手写一遍，
    /// 同一颗档里两份真值，漂了谁也不红。
    returns: &'static str,
    perm: &'static str,
    side_effects: &'static str,
    /// R163-C：requiresApproval 的颗先过人的浮卡（approval::request），点了头才落实现体。
    /// R224：这张表⛔ 再带"卡上那句怎么说"的闭包。旧 `detail` 字段 10 处＝7 颗空函数＋3 颗真闭包，
    /// 现读两处坏：① 两颗真闭包挂在 `requiresApproval:false` 的工具上（copyToSandbox／
    /// setDocBindings）＝永远走不到的死文案，读起来却像安全说明；② 真要点头的 `host.importLegacyData`
    /// 配的是空函数＝一张看不见目标的允许票（#162）。事实从此由 `approval::facts_for(id, args)`
    /// 按 `shared/approvalFacts.ts` 那份名册折，句子归前端 `t()`（#143 那半颗的病＝Rust 拼人话）。
    requires_approval: bool,
    schema: fn() -> Value,
}

fn schema_empty() -> Value {
    json!({ "type": "object", "properties": {} })
}
fn schema_read_audit() -> Value {
    json!({
        "type": "object",
        "properties": {
            "date": { "type": "string", "description": "YYYY-MM-DD（缺省今天）。与扩展壳同形：也收 8 位纯数字并归一；不合形状当场 BAD_ARGS（不拿 exists:true/false 探任意 .jsonl 的在场）" },
            "limit": { "type": "number", "description": "尾 N 行（缺省 50，帽 200＝与契约/扩展壳那颗 AUDIT_CAP 同值）" }
        }
    })
}
fn schema_write_text() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "目标文件（根相对或工程内 fsPath，且⛔ 工程外）" },
        "content": { "type": "string", "description": "整段新正文（覆写式；这颗工具⛔ diff／补丁语义）" },
        "overwrite": { "type": "boolean", "description": "覆写确认位（2026-11-05 方向 A 起两壳同形：覆写前自动留版可回退、⛔ 额外确认——这颗只作类型闸判据，overwrite:\"yes\" 那族坏形状当场 BAD_ARGS）" }
    } }) // R226／#123：`required` 归名册（`published_schema` 注入），这里⛔ 再手写第二份
}
fn schema_copy_sandbox() -> Value {
    json!({ "type": "object", "properties": { "files": { "type": "array", "description": "第 0 颗＝主电路；其余为子部件（逐颗落 <name>.djs 并写所在目录绑定表）",
        "items": { "type": "object", "properties": {
            "name": { "type": "string", "description": "`folder/name`，⛔ 带 .djs 后缀（宿主统一补）" },
            "content": { "type": "string", "description": "画布序列化串 {cells:[…]}" },
        } } } } })
    // 嵌套两条 2026-11-05 补齐（mcpArgTypes 对账：扩展壳 RPC_SCHEMAS 真身同位——⛔ 只声明不验的旧账）
}

const COMPILE_COPY_SANDBOX_USAGE: &str =
    "MCP mode: omit files to copy the current compile canvas main graph and all subparts; explicit files (including []) writes the caller-supplied batch.";
fn schema_set_bindings() -> Value {
    json!({ "type": "object", "properties": {
        "docName": { "type": "string", "description": "根相对文档路径；表落在它的目录层" },
        "bindings": { "type": "object", "description": "celltype → 部件文件" }
    } })
}
fn schema_save_export() -> Value {
    json!({ "type": "object", "properties": {
        "base64": { "type": "string", "description": "要写出去的字节（base64）" },
        "defaultName": { "type": "string", "description": "默认文件名（决定落盘名；重名 (n) 让位）" },
        "mime": { "type": "string", "description": "调用方语义标注（当前仅用于日志/文档）" },
    } }) // R226／#123：`required` 归名册；mime 2026-11-05 补齐（扩展壳 RPC_SCHEMAS 真身同位）
}
fn schema_shell_exec() -> Value {
    json!({ "type": "object", "properties": { "command": { "type": "string", "description": "要跑的命令整句（Windows＝cmd /C 语义）。审批卡上只念头 160 字，长句请自己拆短" } } })
}
/// R493 §8.4-2：测试窄门——suite 枚举两支（vitest＝`pnpm test`，cargo＝`cargo test`·workdir `src-tauri`）。
/// ⚠ 枚举两维闸②⛔ 判（名册 4241 那句「范围／枚举两维两壳都⛔ 判」）——判在 `run_tests` 本体。
fn schema_run_tests() -> Value {
    json!({ "type": "object", "properties": {
        "suite": { "type": "string", "enum": ["vitest", "cargo"], "description": "跑哪套测试：vitest＝pnpm test（工程根）、cargo＝cargo test（src-tauri）" },
        "filter": { "type": "string", "description": "可选过滤串（vitest＝档名子串；cargo＝测试名子串）。⛔ 以 - 开头（防旗注入），字符集限定字母/数字/_-:./ 与空格" },
    }, "required": ["suite"] })
}
fn schema_import_legacy() -> Value {
    json!({ "type": "object", "properties": { "items": { "type": "array", "description": "旧 localStorage 档条目（name/content，可带 key/role/bindings 身份三颗）",
        "items": { "type": "object", "properties": {
            "name": { "type": "string", "description": "无扩展名的条目按 `.v` 落盘" },
            "content": { "type": "string" },
            "key": { "type": "string", "description": "旧档批内 id——只当这批的连接键用" },
            "role": { "type": "string", "enum": ["part"], "description": "这颗是可编辑部件" },
            "bindings": { "type": "object", "description": "celltype → 同批里那颗部件的旧 id" },
        } } } } })
    // 嵌套五条 2026-11-05 补齐（mcpArgTypes 对账：扩展壳 RPC_SCHEMAS 真身同位）
}
/// R503（#193·A7 前半刀）：回退网消费端两颗升 mcp 面——schema 与扩展壳 RPC_SCHEMAS 同形
///（`required` 归名册 `published_schema` 注入，⛔ 手写第二份）。
fn schema_list_snapshots() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对档名（工程内；⛔ 绝对／盘符／`..`）" }
    } })
}
/// R503：同批——restore 那颗（seq＝问 listSnapshots 拿到的号）。
fn schema_restore_snapshot() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对档名（工程内；⛔ 绝对／盘符／`..`）" },
        "seq": { "type": "number", "description": "退回哪一版（可退的号问 host.listSnapshots 拿）" }
    } })
}
/// R504（#193·A4 导航批）：host.openDoc 的 schema——path 一颗（必填归名册 apiRequired.json 的 mcp 段）。
fn schema_open_doc() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs 路径（工程内；不在盘上＝NOT_FOUND）" }
    } })
}
fn schema_read_source() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对源码/部件路径；射程＝编译域 .v/.sv/.vh ∪ .djs/.gate" }
    } })
}
/// R504：host.jumpToSource 的 schema——file 必填归名册、line 选参（缺省 0）。
fn schema_jump_source() -> Value {
    json!({ "type": "object", "properties": {
        "file": { "type": "string", "description": "根相对源档（工程内；不在盘上＝NOT_FOUND）" },
        "line": { "type": "number", "description": "0-based（编辑器口径；桌面壳起系统默认程序——行号那半桌面跳不动＝账上真话）" }
    } })
}
/// R505（#193·A6 设置写）：agent 侧设置写通道——key/value 与 host.updateConfig 同形
/// （必填归名册 apiRequired.json 的 mcp 段；value 三型＝写面名册那排标量的并集，
/// 深验在 `validate_setting`——点头之后按名册逐颗判，schema 这里⛔ 预判）。
fn schema_set_config() -> Value {
    json!({ "type": "object", "properties": {
        "key": { "type": "string", "description": "要改的那颗键（写面名册内的相对名，如 sandbox.gridSize／language；名册外＝NOT_FOUND）" },
        "value": { "type": ["string", "number", "boolean"], "description": "新值——写前按写面名册逐颗验（类型/名单/上下限不合＝VALUE_REJECTED 拒单带 why）" }
    } })
}
fn schema_self_check() -> Value {
    json!({ "type": "object", "properties": {
        "probe": {
            "type": "object",
            "description": "可选：闸前预演一颗 {tool, args?}——与 sys.describeTool 同一把尺（gates::probe），⛔ 第二遍判序",
            "properties": {
                "tool": { "type": "string" },
                "args": { "type": "object" },
                "surface": { "type": "string", "enum": crate::gates::TOOL_SURFACE_NAMES.iter().map(|s| (*s).to_string()).collect::<Vec<String>>(), "description": "按哪条端点判（缺省＝调用方自己那条）" },
                "subject": { "type": "string", "description": "按哪个身份判闸③（缺省＝agent）" },
            },
        }
    } }) // 嵌套四条 2026-11-05 补齐（审计发现的声明欠账：扩展壳 toolsDomain.ts:1026-1035 同位）
}
fn schema_bindings_get() -> Value {
    json!({
        "type": "object",
        "properties": { "doc": { "type": "string", "description": "根相对文档路径＝走目录链合并（近层覆盖）；不给＝工程根表原文" } }
    })
}

fn schema_read_project_file() -> Value {
    json!({ "type": "object", "properties": { "path": { "type": "string", "description": "根相对路径" } } })
}

fn schema_read_binding_tables() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径" },
        "dir": { "type": "string", "description": "或只给目录（该目录到根的链）" },
    } })
}

fn schema_compile_closure() -> Value {
    json!({ "type": "object", "properties": { "uri": { "type": "string", "description": "入口 .v（根相对或工程内 fsPath/file: 形）" } } })
}

fn schema_circuits_toggle() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "待翻面的画布文档（根相对 .djs；桌面壳⛔ 收源码/文本档——部件角色是画布域身份）" } } })
}

/// R489（设计稿 §5·属性级回写）：`circuits.patchCell` 实参面——set 四键词表/delete 互斥/乐观锁
/// 与内核 `circuits_patch_core` 同源（词表主人＝shared/circuitsPatch.ts::PATCH_SET_KEYS）。
fn schema_circuits_patch_cell() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "目标画布文档（根相对 .djs）" },
        "id": { "type": "string", "description": "目标 cell 的 id（graph.read 的 cells[].id 是真名表）" },
        "set": { "type": "object", "description": "属性改写：{type?,constant?,label?,net?} 子集，值全 string；只改现有字段（⛔ 造新字段）；type 禁 Wire" },
        "delete": { "type": "boolean", "description": "true＝删这颗器件行（连带清 source/target 引用它的连线行，removedWires 如实报）" },
        "expectedSha256": { "type": "string", "description": "乐观锁：改前档的 sha256 hexdigest（失准＝BAD_ARGS 带实测值；改前先读拿指纹）" },
    } })
}

/// R507（33 号档 §2 A3·整图编辑）：`circuits.editGraph` 实参面——ops 批刀词表/乐观锁
/// 与内核 `circuits_edit_core` 同源（词表主人＝shared/circuitsEdit.ts）。
fn schema_circuits_edit_graph() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "目标画布文档（根相对 .djs）" },
        "ops": { "type": "array", "description": "手术批：[{op:'addCell',id,type:'Input|Output|Constant|Clock',position:{x,y},net?/constant?,bits?,order?,label?}|{op:'removeCell',id}|{op:'addWire',source:{id,port},target:{id,port},netname?}|{op:'removeWire',source:{id,port},target:{id,port}}]——顺次落刀、任一拒＝整批拒；一批最多 64 颗" },
        "expectedSha256": { "type": "string", "description": "乐观锁：改前档的 sha256 hexdigest（失准＝BAD_ARGS 带实测值；改前先读拿指纹）" },
    } })
}

/// R507（33 号档 §2 A3·整图编辑）：`circuits.undoEdit` 实参面——按号盖回
/// （.vv/undo-edit/<batchId>/<rel> 单槽台账；实参校验归内核 `circuits_undo_edit_core`）。
fn schema_circuits_undo_edit() -> Value {
    json!({ "type": "object", "properties": {
        "batchId": { "type": "number", "description": "要撤销的枪号（circuits.editGraph 回包那颗；只留最近一枪——新枪顶旧枪）" },
    } })
}

fn schema_bindings_set() -> Value {
    json!({ "type": "object", "properties": {
        "dir": { "type": "string", "description": "目录层（根相对；缺省=项目根表）" },
        "celltype": { "type": "string", "description": "实例/键名" },
        "part": { "type": ["string", "null"], "description": "部件文件（根相对或相对该目录；null/空＝删）" },
    } })
}

fn schema_bindings_complete() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径" } } })
}

fn schema_fs_rename() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "目标文件/目录（根相对或 fsPath/file: uri）" },
        "newName": { "type": "string", "description": "新名字（单段）" } } })
}

fn schema_fs_move() -> Value {
    json!({ "type": "object", "properties": {
        "src": { "type": "string", "description": "源文件/目录" },
        "destDir": { "type": "string", "description": "目标目录" } } })
}

fn schema_fs_delete() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "待删除的文件/目录" } } })
}

fn schema_fs_duplicate_file() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "待复制的文件" } } })
}

fn schema_fs_duplicate_folder() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "待复制的目录（递归拷；副本名＝`x 副本`/`x 副本 (n)`；副本含 .djs 时自动配绑定表）" } } })
}

/// R456 · 挂账销账②：`fs.appendTextFile` 桌面 MCP 臂。射程/帽/快照/链接逃逸全复用
/// `protocol::write_text_at` 那颗，⛔ 发明第二套写面。
fn schema_append_text() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "目标文件（根相对或 fsPath/file: uri，必须在工程内）" },
        "content": { "type": "string", "description": "追加的正文段（原样接到末尾；要换行自己带 \\n）" },
    } }) // required:["uri","content"] 归 shared/apiRequired.json 的 mcp 段
}

fn schema_fs_create_file() -> Value {
    json!({ "type": "object", "properties": {
        "dir": { "type": "string", "description": "落盘目录（缺省=项目根）" },
        "name": { "type": "string", "description": "文件名（可含子路径；后缀自动补）" },
        "kind": { "type": "string", "enum": ["verilog", "sandbox"], "description": "缺省 verilog（⚠ 枚举外值与正本同形＝静默走 verilog 支，类型闸射程⛔ 含枚举）" },
    } })
}

fn schema_fs_create_folder() -> Value {
    json!({ "type": "object", "properties": {
        "dir": { "type": "string", "description": "落盘目录（缺省=项目根）" },
        "name": { "type": "string", "description": "文件夹名（可含子路径，多段用 / 分隔；`..` 段会被丢掉＝⛔ 借目录名逃出工程根）" } } })
}

fn schema_fs_import() -> Value {
    json!({ "type": "object", "properties": {
        "destDir": { "type": "string", "description": "落盘目录" },
        "sources": { "type": "array", "items": { "type": "string" }, "description": "源文件（fsPath/file: uri 或根相对）列表；目录源＝递归拷（在册窄面）" },
        "exts": { "type": "array", "items": { "type": "string" }, "description": "放行扩展（缺省 v/sv/djs）" },
    } })
}

/// R496（升面批 1/2）：`fs.copyPath` 的 schema——`uri` 一颗（必填归名册：apiRequired.json 的 mcp 段）。
fn schema_fs_copy_path() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "要复制路径的那颗（根相对或 fsPath/file: uri，必须在工程内；无在场预检——路径照交）" },
    } })
}

/// R496（升面批 2/2）：`fs.revealInOS` 的 schema——`uri` 一颗（必填归名册，同上）。
fn schema_fs_reveal_in_os() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "要在文件管理器里亮出来的那颗（根相对或 fsPath/file: uri，必须在工程内；查无＝NOT_FOUND）" },
    } })
}

fn schema_compile_and_show() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .v/.sv/.vh；省略＝活动编辑器（⚠ 桌面壳读不到活动编辑器＝缺省支在这具壳诚实拒 BAD_ARGS，请显式给 path）" } } })
}

fn schema_compile_complete_bindings() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径（.v/.sv/.vh/.djs）" },
        "hits": { "type": "array", "items": { "type": "object" }, "description": "可选：预取命中对 [{ctx,name,file}]（一般省略＝宿主现扫；空数组＝照扫——调用方自担完整的那支是非空数组）" },
    } })
}

fn schema_bindings_explain() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对宿主文档" },
        "instance": { "type": "string", "description": "实例名/celltype" },
    } })
}

fn schema_bindings_audit() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径（.djs＝BFS 模拟画布链；.v＝闭包有限集）" } } })
}

fn schema_compile_hierarchy() -> Value {
    json!({ "type": "object", "properties": {
        "entry": { "type": "string", "description": "根相对 .v 入口" },
        "depth": { "type": "number", "description": "下钻深度（帽 4，缺省 4）" } } })
}

fn schema_project_doctor() -> Value {
    json!({ "type": "object", "properties": {
        "dir": { "type": "string", "description": "只体检这个目录子树（根相对；缺省全工程）" },
        "probe": { "type": "string", "description": "顺带预演一颗工具的闸（名字=sys.listTools；⛔ 执行＝零副作用）" },
        "deep": { "type": "boolean", "description": "true＝展开 info 级读数（默认只 error/warn）" },
    } }) // 三颗全可选（契约无 required 段）＝名册空数组钉着，这里⛔ 手写第二份
}

fn schema_parse_file() -> Value {
    json!({ "type": "object", "properties": { "path": { "type": "string", "description": "根相对 .v/.sv/.vh 或 .djs" } } })
    // R226／#123：`required: ["path"]` 归名册（apiRequired.json 的 mcp 段），这里⛔ 手写第二份
}

/// R456：`res.searchProject` 桌面 MCP 臂的入参表。语义正本＝`src-tauri/src/search.rs::search_at`
/// （桌面的 `searchInProject` RPC 一直在吃它，此前只是没挂到 MCP 注册表＝在册豁免）。
fn schema_search_project() -> Value {
    json!({ "type": "object", "properties": {
        "query": { "type": "string", "description": "要搜的串（必填、非空、长度帽 SEARCH_QUERY_MAX_CHARS）" },
        "caseSensitive": { "type": "boolean", "description": "大小写敏感（缺省 false）" },
        "regex": { "type": "boolean", "description": "按正则解释 query（缺省 false）" },
        "wholeWord": { "type": "boolean", "description": "全词匹配（缺省 false）" },
        "include": { "type": "array", "items": { "type": "string" }, "description": "只扫这些 glob" },
        "exclude": { "type": "array", "items": { "type": "string" }, "description": "跳过这些 glob" },
    } }) // required:["query"] 归 shared/apiRequired.json 的 mcp 段
}

fn schema_graph_read() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "expand": { "type": "string", "enum": ["none", "shallow", "full"], "description": "缺省 shallow：Subcircuit 由嵌图推端口但⛔ 内联；none＝不透明（进 unknownPorts）；full＝递归内联" },
        "include": { "type": "array", "items": { "type": "string", "enum": ["cells", "nets", "ports"] }, "description": "收窄回包段（缺省全交）；ports 管 cells 里的端口表" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_cone() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "from": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "锥的起点端口（graph.read 的 cells[].ports 里的真名）" },
        "direction": { "type": "string", "enum": ["fanin", "fanout"], "description": "缺省 fanout（顺信号流）；fanin＝逆推" },
        "depth": { "type": "integer", "description": "BFS 层数帽 0..64（缺省 ∞，撞帽记 boundary.why='depth'）" },
        "stopAt": { "type": "string", "enum": ["sequential", "io", "none"], "description": "缺省 sequential：时序单元（Dff）边界停；io＝IO 边界停；none＝全穿（预算仍会截）" },
        "crossHierarchy": { "type": "boolean", "description": "缺省 false＝锥在子电路边界停（要穿透传 true＝expand full）" },
    } }) // R226／#123：required:["path","from"] 归名册（apiRequired.json mcp 段；direction 有缺省⇒⛔ 必填）
}

fn schema_graph_loops() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "crossHierarchy": { "type": "boolean", "description": "缺省 false＝不穿透子电路（跨层环漏报，caveats 写明）；true＝expand full" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_paths() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "from": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "起点端口（graph.read 的 cells[].ports 里的真名）" },
        "to": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "终点端口" },
        "mode": { "type": "string", "enum": ["shortest", "all"], "description": "缺省 shortest＝BFS 一条最短；all＝限深简单路径全枚举（路径内去重）" },
        "maxPaths": { "type": "integer", "description": "all 档路径数帽 1..32（缺省 32，撞帽 truncated:true）" },
        "maxDepth": { "type": "integer", "description": "路径长帽 1..64 边（缺省 64）" },
    } }) // R226／#123：required:["path","from","to"] 归名册
}

fn schema_host_get_config() -> Value {
    json!({ "type": "object", "properties": {} }) // 无实参（R226／#123：required:[] 归名册 apiRequired.json）
}

fn schema_graph_drc() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "rules": { "type": "array", "items": { "type": "string", "enum": ["dangling-wire", "dead-link", "missing-port", "self-loop", "bad-direction", "width-mismatch", "multi-driver", "undriven-input", "unused-output", "subcircuit-port-gap", "slice-gap", "param-sanity"] }, "description": "只跑子集（缺省全十二条）；词表外名 BAD_ARGS 点名" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_hierarchy() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "depth": { "type": "number", "description": "展开深度（1..8，缺省 8＝安全帽）；帽外 BAD_ARGS" },
        "reportShadowNets": { "type": "boolean", "description": "true＝带 shadowNets 跨层同名对账（缺省 false）" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_impact() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "target": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" }, "net": { "type": "string" } }, "description": "{cell:string, port?:string} ｜ {net:string} 二选一（都在/都不在＝BAD_ARGS）" },
        "crossHierarchy": { "type": "boolean", "description": "穿透 Subcircuit（缺省 true——与 graph.cone 缺省相反）" },
    } }) // R226／#123：required:["path","target"] 归名册
}

fn schema_graph_timing_shape() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "include": { "type": "array", "items": { "type": "string", "enum": ["inputToReg", "regToReg", "clockTree", "resetTree"] }, "description": "只跑子集（缺省全四件）；词表外名 BAD_ARGS 点名" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_cdc() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
    } }) // R226／#123：required:["path"] 归名册
}

fn schema_graph_expr() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "expand": { "type": "string", "enum": ["none", "shallow", "full"], "description": "Subcircuit 展开档：none（不透明＝unknownPorts）/shallow（缺省，嵌图推端口不内联）/full（内层递归进平图，宿主不发行）" },
        "outputs": { "type": "array", "items": { "type": "string" }, "description": "按输出锥收窄（本图 net 名走 graph.read 的 nets[].name；空数组/未知名＝BAD_ARGS）" },
    } }) // R488／#227：required:["path"] 归名册
}

// #13 P3-e：user.* 五颗的 schema（required 归名册——apiRequired.json 的 mcp 段；类型路径与 mcpArgTypes 逐颗对账）
fn schema_user_install() -> Value {
    json!({ "type": "object", "properties": {
        "name": { "type": "string", "description": "裸名（⛔ 带 user. 前缀——注册处拼）；与 manifest.name 一致" },
        "script": { "type": "string", "description": "脚本全文：export function run(input, api) 一颗入口（同步语义）" },
        "manifest": { "type": "object", "description": "tool.json 内容（六必填：name/title/version/inputSchema/returns/selfTest）" },
        "ephemeral": { "type": "boolean", "description": "true＝只活本进程（桌面「会话级」＝进程级）；缺省＝落盘 .vv/tools/（工程级）" },
    } })
}
fn schema_user_run() -> Value {
    json!({ "type": "object", "properties": {
        "tool": { "type": "string", "description": "user.<name>（裸名也认）" },
        "params": { "type": "object", "description": "调用实参（过 manifest.inputSchema）" },
        "graphPath": { "type": "string", "description": "要分析的根相对 .djs（臂层预读折图进 input.graph）" },
    } })
}
fn schema_user_list() -> Value {
    json!({ "type": "object", "properties": {} })
}
fn schema_user_rollback() -> Value {
    json!({ "type": "object", "properties": {
        "name": { "type": "string", "description": "user.<name>（裸名也认）" },
        "to": { "type": "string", "description": "目标版本号（必须在 versions 表内）" },
    } })
}
fn schema_user_uninstall() -> Value {
    json!({ "type": "object", "properties": {
        "name": { "type": "string", "description": "user.<name>（裸名也认）" },
    } })
}

// R502 A1：sim.* 控制六颗的 schema。`canvas` 是六颗共享的点名参数（枚举只在此**声明**——
// 类型闸两壳都⛔ 判枚举，合法性在臂层 sim_push_tool／扩展壳 handler 同芯校验：
// 拿 'bogus' 点名＝BAD_ARGS「只认 compile/sandbox」）。required 归名册
// （apiRequired.json 的 mcp 段：五颗 []、sim.speed ["ms"]；观察三颗 path/inputs 另见下方），这里⛔ 手写第二份。
// sim.reset 单独用 sandbox 缺省语义，⛔ 改这把共享尺（其余五颗仍缺省广播）。
fn schema_sim_canvas() -> Value {
    json!({ "type": "object", "properties": {
        "canvas": { "type": "string", "enum": ["compile", "sandbox"], "description": "点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际具名；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）" },
    } })
}

fn schema_sim_reset_canvas() -> Value {
    json!({ "type": "object", "properties": {
        "canvas": { "type": "string", "enum": ["compile", "sandbox"], "description": "复位仅沙盒画布支持；缺省＝只投沙盒（避免编译画布先回 UNSUPPORTED）；显式 compile＝诚实拒；回执 ack payload.canvas＝实际具名；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT" },
    } })
}
fn schema_sim_speed() -> Value {
    json!({ "type": "object", "properties": {
        "canvas": { "type": "string", "enum": ["compile", "sandbox"], "description": "点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际具名；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）" },
        "ms": { "type": "number", "description": "仿真节拍毫秒（1..2000，含端点；越界＝BAD_ARGS）" },
    } })
}
fn schema_sim_observation() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "沙盒 .djs 根相对路径；必须等于当前打开文档" },
    } })
}
fn schema_sim_set_inputs() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "沙盒 .djs 根相对路径；必须等于当前打开文档" },
        "inputs": { "type": "object", "description": "输入 id 或唯一 label→取值的映射（如 {\"dev1\":1,\"en\":0}）；id 优先，重名 label 需改用 id；单位端口收 0/1，多位端口（bits>1）另收 0..2^bits-1 的整数或等长 01 位串；未知或非法取值整批拒绝" },
    } })
}

fn schema_materialize() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径（.djs＝同目录/根同名打分，.v＝依赖闭包）" }
    } }) // R407／W3：`required` 归名册（apiRequired.json 的 mcp 段＝["doc"]），这里⛔ 手写第二份
}

fn schema_describe_tool() -> Value {
    serde_json::json!({
        "type": "object",
        "properties": {
            "tool": { "type": "string", "description": "要预演的那颗工具 id" },
            "args": { "type": "object", "description": "拟交的实参（必填在场与声明类型都判——#135 起与执行闸同尺；范围/枚举两维仍⛔ 判）" },
            "surface": {
                "type": "string",
                "enum": crate::gates::TOOL_SURFACE_NAMES.iter().map(|s| (*s).to_string()).collect::<Vec<String>>(),
                "description": "按哪条端点判闸②（缺省＝调用方自己那条＝mcp）。这颗诊断工具挂在多条线上，所以从 agent 线问「画布那条线通不通」是正当问题；词表外的值不会静默采纳——回落并如实交回 `asked.surfaceFallback:true`。⚠ `doc` 不在这张表里：那条文档通道⛔ 代表任何一颗工具（#140 口径①），拿它问工具＝问错对象"
            },
            "subject": { "type": "string", "description": "按哪个身份判闸③（缺省＝agent）。⛔ 绕闸通道：只回一份判断，⛔ 执行" }
        }
    }) // R226／#123：`required` 归名册（`sys.describeTool` 那颗必填住在 apiRequired.json 的 mcp 段）
}

/// 注册表 v1：三颗只读，每颗都有桌面真实现（⛔ 挂扩展壳有而桌面没有的名字＝假同名牌子）。
/// id/字段形状与扩展壳同名颗对齐（`mcp-server.cjs` 的 tools/list 过滤就吃这些字段）。
static DESKTOP_TOOLS: &[DesktopTool] = &[
    DesktopTool {
        // R200／#146（D1）：主形态上 agent 从此能问"这颗我现在能打吗、被哪道闸拦"而⛔ 先打一枪。
        // 判断与句子⛔ 在这里第二遍写——住 `shared/apiProbe.ts`（Rust 镜像＝`gates::probe`），
        // 两边吃同一张 `shared/apiProbeFixtures.json`（cargo `probe_matches_shared_fixtures`）。
        id: "sys.describeTool",
        title: "单颗工具深档（含闸门预演）",
        description: "零副作用预演一颗工具：本壳在册与否·契约有账与否·闸②两半（总闸 vs 这颗的 surfaces）·闸③档案·缺哪颗必填实参·哪颗实参类型不合（#135）·要不要在屏审批，各点名一句（句子与扩展壳逐字同串）。`recent` 复用 `sys.readAudit` 那颗主人按 `ref` 取尾 5 行。⚠ 桌面只回答**桌面**能不能打：契约有账而本壳⛔ 实现体会明说「未登记」。",
        returns: "tool:string, ref:string, asked:{surface:string,subject:string,askedSurface:string,surfaceFallback:boolean}, caller:{subject:string,surface:string,interactive:boolean}, card:{id:string,title:string,description:string,schema:object}|null, contract:{perm:string,sideEffects:string,surfaces:string[],ref:string,requiresApproval:boolean,idempotent:boolean,since:string|null,returns:string}|null, gates:{id:string,surface:string,subject:string,surfaceOpen:boolean,surfaceGlobalOpen:boolean,surfaceInTool:boolean,granted:boolean,needsApproval:boolean,requiresApproval:boolean,missingArgs:string[],badTypes:string[],blockers:string[],verdict:'ready'|'blocked'}, recent:{ts:string,verdict:string,subject:string,channel:string,ms:number,note:string|null,traceId:string}[], auditDate:string, auditExists:boolean",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_describe_tool,
    },
    DesktopTool {
        id: "sys.listTools",
        title: "列桌面注册表",
        description: "现读本桌面壳 MCP 桥活着的工具清单（在册名单与颗数一律由这颗回包现报＝`total`＋`scope`＋`tools`，不在文案里抄第二遍）。每张卡的 `surfaces` 与 `requiresApproval` 同取**生效契约**（工程 `.vv/api.json` 折过的那份产品工具账），所以这个端点被关掉的那颗、以及被工程加严成「要人点头」的那颗，在这里都说得出；`apiVersion`／`surfacesGlobal` 同批交回。写面按契约的 `requiresApproval` 放行：true 的颗经在屏浮卡，false 的按档位直接写。",
        returns: "apiVersion:string, surfacesGlobal:Record<string,boolean>, tools:{id:string,title:string,description:string,schema:object,perm?:string,sideEffects?:string,surfaces?:string[],requiresApproval:boolean,dynamicApproval?:boolean,ref?:string,since?:string,returns?:string,timeoutMs?:number,maxConcurrent?:number}[], total:number, scope:string, userRegistry:{scope:string,tools:array}",   // #13 P3-e 收尾：userRegistry 段上桌 ⇒ 桌面回包＝契约**第一支**（旧宣第二支＝豁免期形状，user_tools.rs 上桌那天豁免期结束）
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        id: "sys.readAudit",
        title: "读调用审计",
        description: "读 .vv/audit/trace-<指名那一天>.jsonl 的尾部（缺省今天，帽 200 行）——agent 自查刚才那几枪的 verdict/traceId。回值形状逐字等于契约那颗（`file` 是本档根相对名，`total`＝整档行数：不把送来的尾 N 行读成\"这一天只有 N 笔\"）。",
        returns: "exists:boolean, date:string, total:number, lines:object[], file:string, integrity:object",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_read_audit,
    },
    DesktopTool {
        id: "bindings.get",
        title: "读绑定链",
        description: "目录级绑定链合并（近层覆盖；不给 doc＝工程根表原文）。折叠规则＝桌面 protocol::bindings_chain，与 RPC getAllBindings 同一颗主人。",
        returns: "bindings:Record<string,string>",   // R198：旧版这颗写 `bindings:object`＝比契约宽一格（agent 拿到的其实是"名字→文件"的映射，`object` 把这件事说糊了）
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_bindings_get,
    },
    DesktopTool {
        id: "sys.selfCheck",
        title: "调用层自检（agent 进门第一枪）",
        description: "深度 D2（）：一枪答「这套 API 现在能不能用、哪道闸在拦」——契约内嵌版本·桌面注册表⇔契约 mcp 面双向漂移（桌面天然是子集：差值只报数不报警）·工程 .vv/api.json 收窄结果·授权档案在不在跑·当日账 byVerdict＋最近拒单。可选 probe 顺带预演一颗（与 sys.describeTool 同一把尺）。⛔ 任何写操作。",
        returns: "shell:string, apiVersion:string, schemaVersion:string|null, surfacesGlobal:Record<string,boolean>, drift:{registeredOffContract:string[],contractMcpOffDesktop:number}, override:object, grants:object, audit:{date:string,exists:boolean,total:number,byVerdict:object,denials:object[],lost:number,lastError:string|null}, verdict:string, findings:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_self_check,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 11/15。这颗同时是**两壳互探的握手挑战**（扩展壳 mcpBridge::probePipe
        // D9 拿 sys.ping 验占管的是不是本桥——桌面臂上桌前它吃到的是 NOT_REGISTERED 信封， `'ok' in r`
        // 侥幸算 alive；现在回的是正经 ok:true）。
        id: "sys.ping",
        title: "活体探针",
        description: "L0 半毫秒探针：宿主活着没、活到哪一步、MCP 桥听没听、挂了多久。零实参零副作用，agent 进门第一枪。⚠ 桌面诚实值（在册）：activation 无 VS Code 式检查点账＝checkpoints 恒 []、done:true＝桥能应答即宿主已起、uptimeMs＝桥起表至今（OnceLock；台架直打＝首次读数起算）；bridge.pipe＝listening 时才报（与扩展壳「门在哪只在门开着时说」同义），conns＝serve_conn 实时进出计数，skipped＝双开让位时如实交原因否则 null。",
        returns: "alive:true, activation:{done:boolean,failedAfter:string|null,checkpoints:{stage:string,atMs:number,err?:string}[],uptimeMs:number}, bridge:{listening:boolean,pipe:string|null,conns:number,skipped:string|null}",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 12/15。activation/bridge 与 sys.ping 同一颗产地（activation_face/
        // bridge_face）；openDocs＝BridgeHost::current_doc 读面（桌面单文档壳 0/1 颗，dirty:false＝
        // 即改即落盘的实话）；lastCompile 恒 null（桌面无最近编译单内存态＝扩展壳零编译会话支，如实）。
        id: "sys.getStatus",
        title: "宿主状态",
        description: "契约版本/调用面/工具账规模/工程根＋活体三格（activation 检查点/bridge 桥态/openDocs 活画布/lastCompile 最近编译单）。幂等只读。⚠ 桌面读法在册：registeredTools＝本壳注册表颗数（与扩展壳各报各的册）；activation 无分段检查点账（恒 done:true＋checkpoints:[]＝桥能应答即宿主已起）；lastCompile 恒 null（桌面无此内存态）。",
        returns: "apiVersion:string, surfacesGlobal:Record<string,boolean>, contractTools:number, registeredTools:number, projectRoot:string, activation:object, bridge:object, openDocs:{name:string,dirty:boolean}[], lastCompile:{entry:string,files:number,refs:number}|null",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 13/15。activeSandboxDoc/openDocs＝BridgeHost::current_doc 读面；
        // R441／#205 交真相：activeEditor/lastTextUri/visibleTabs＝工作台上行真值（reportWorkbenchContext
        // 通道——webview 随 dockview 事件防抖推、宿主进程级槽收着折进；工作台缺席〔boot 窗/重载窗/台架〕
        // ⇒ null/[] 照实）；compilePanel 恒 {open:false,lastJob:null}（桌面无那颗 VS Code 面板——上行通道
        // 也 ⛔ 编它）。三面形状镜像扩展壳 toolsDomain（两壳同键同语义）。
        id: "sys.ctxSnapshot",
        title: "宿主隐式态快照（如实转述）",
        description: "L2「现场是什么」：活动编辑器/最后文本 uri/沙盒粘滞档/编译 Panel 与最近编译单/活画布清单/可见页签。专治 P3（隐式上下文劫持族）：agent 不会猜\"现在是谁\"——一切写操作的目标仍须显式实参，这颗只供**看见**。全字段可 null，null 也是真话。⚠ 桌面读法在册：activeEditor/lastTextUri/visibleTabs＝reportWorkbenchContext 通道上行真值（工作台在场随事件推、推入根相对折绝对斜杠形；缺席〔boot 窗/重载窗/台架〕＝null/[] 照实）；compilePanel 恒 {open:false,lastJob:null}（桌面无那颗 VS Code 面板）；activeSandboxDoc/openDocs＝当前画布档（单文档壳）。",
        returns: "activeEditor:{path:string|null,languageId:string}|null, lastTextUri:string|null, activeSandboxDoc:{name:string,role:'circuit'|'part'}|null, compilePanel:{open:boolean,lastJob:{entry:string,files:number,refs:number}|null}, openDocs:{name:string,dirty:boolean}[], visibleTabs:{label:string,kind:string,active:boolean}[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    // ── R163-C 写面五颗：id/required/perm/sideEffects/requiresApproval 逐颗**抄自**扩展壳契约。
    // ⚠ R197 的教训：这颗"抄"字第一次没有对账尺兜着——三颗字段抄漂了，其中
    // `host.importLegacyData` 抄成 requires_approval:false＝**契约要人点头而桌面直接放行**（fail-open），
    // 同一道审批在两壳给出相反答案。现在由两颗尺逐颗对账（cargo `registry_authorization_matches_the_contract`
    // ＋vitest tauriMirror ①-e），**档位只许契约一处定**：要改哪颗要不要点头，改 `vv-api.defaults.json`，两壳同动。
    // fs.delete 桌面⛔ 实现＝不入册，⛔ 为凑数造半颗。
    DesktopTool {
        id: "fs.writeTextFile",
        title: "写正文",
        description: "把整段 UTF-8 正文写进工程内任意文本档（覆写式，帽 2MB；R386 起扩展名不限——.json 配置档照写）；覆写前自动留版可回退（⛔ 额外确认，方向 A 两壳同形）；被跳过的目录（构建产物/依赖目录）仍拒。实体＝protocol::write_text_at（与 RPC 桥那颗同一实现体）。",
        returns: "uri:string, bytes:number, created:boolean, replacedBytes:number|null, snapshot:number|null",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_write_text,

    },
    DesktopTool {
        // R456 · 挂账销账②：桌面此前把「追加正文」挂在豁免集里（扩展壳独有）。实体＝本文件
        // append_text_tool（复用 protocol::write_text_at 同一套快照/帽/射程/链接逃逸）。
        id: "fs.appendTextFile",
        title: "追加正文",
        description: "把一段 UTF-8 正文追加到工程内目标文件末尾（不会覆盖既有内容；目标不在＝新建但父目录必须在；追加后总长帽 2MB；非 UTF-8 旧档拒＝⛔ 造混编码档）。读-拼-写三步在锁内串行＝并发两枪零丢失。非幂等⛔ 盲重放（重放＝同一段再追一遍）。被跳过目录/链接逃逸与 fs.writeTextFile 同一套闸。",
        returns: "uri:string, bytes:number, appended:number, created:boolean, snapshot:number|null",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_append_text,
    },
    DesktopTool {
        id: "host.copyToSandbox",
        title: "编译图落沙盒",
        description: "把画布编译图的第 0 颗＝主电路、其余＝子部件逐颗落 <name>.djs 并写所在目录绑定表。实体＝protocol::copy_to_sandbox。",
        returns: "string[]",   // R198：旧版这颗写的是 `written:string[], skipped:number`——实现体（protocol 那颗）交回的是**裸数组**，`skipped` 从未存在过（悬空计数只 eprintln）＝声明在说一件实现没做的事
        perm: "file-write",
        side_effects: "file-write",
        // R197：档位＝契约那颗 `requiresApproval` 的现读值（这张表⛔ 是第二份决定）。
        // 这颗旧版写 true＝与扩展壳相反（同一颗工具在两壳一个要点头一个不用）。
        requires_approval: false,
        schema: schema_copy_sandbox,
    },
    DesktopTool {
        id: "host.setDocBindings",
        title: "写一份文档的绑定表",
        description: "只覆写本文档的条目（v0.4 判据：别档前缀键不落本表、手编条目一颗不碰）。实体＝protocol::set_doc_bindings。",
        returns: "string",
        perm: "config-write",
        // R197：副作用标签也归契约（这颗写的是 `.verilogviz.json` 配置表＝config-write，
        // 旧版抄成 file-write＝agent 在两壳看到的副作用种类不同）。审批档同颗归契约＝放开（与 fs.createFile 同档）。
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_set_bindings,
    },
    DesktopTool {
        // R407·W3 步②（§8IJ）：bindings 族写面第二颗上桌——title/description 逐字抄扩展壳
        // toolsDomain 那颗，perm/sideEffects/requiresApproval/returns 逐颗抄契约
        // （`registry_authorization_matches_the_contract`＋tauriMirror ①-e 两把尺逐颗对）。
        id: "bindings.materialize",
        title: "固化自动绑定",
        description: "把「未录入且能自动同名命中」的解析写进文档目录表（.djs=同目录/根同名打分，.v=依赖闭包）；已记录不能动。返回固化条目。",
        returns: "done:string[]",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_materialize,
    },
    DesktopTool {
        id: "host.saveExportFile",
        title: "宿主另存为",
        description: "把 base64 字节落进工程（桌面 agent 面＝直接落工程根不弹框；人面＝原生另存框，见 protocol::save_export_ui_at；(n) 让位）。回包三颗各说一件事＝savedAs（落点，取消＝null）／cancelled／snapshot（这次盖掉的旧文留在第几版，没盖过谁＝null）。实体＝protocol::save_export。",
        returns: "savedAs:string|null, cancelled:boolean, snapshot:number|null",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_save_export,
    },
    DesktopTool {
        id: "host.importLegacyData",
        title: "旧档一次性搬运",
        description: "旧 localStorage 档搬成真文件（可带身份三颗跟着落目录绑定表）。实体＝protocol::import_legacy。",
        returns: "string[]",   // R198：旧版这颗写的是 `written:string[], skipped:number`——实现体（protocol 那颗）交回的是**裸数组**，`skipped` 从未存在过（悬空计数只 eprintln）＝声明在说一件实现没做的事
        perm: "file-write",
        side_effects: "file-write",
        // ⚠ R197 抓出的那颗 **fail-open**：契约 `requiresApproval:true`（与 fs.delete／fs.writeTextFile 同档＝
        // 会成批落真文件、可能盖掉用户手编内容），而桌面这张表旧版抄成 false ⇒ 桌面壳的 agent 直接搬旧档，
        // 扩展壳同名那一颗却要人点头。同一道审批在两壳给出相反答案＝最坏的一种"两壳同源"。
        requires_approval: true,
        schema: schema_import_legacy,
    },
    DesktopTool {
        // R503（#193·A7 前半刀·全刀翻案）：R327（#192）那颗「⛔ mcp 面」封条摘除——只读零副作用，
        // agent 列得清退路才谈得上回退；实体＝protocol::list_snapshots_at（与 RPC 桥同一实现体）。
        id: "host.listSnapshots",
        title: "列这一档留过的版本",
        description: "读 .vv/snapshots/index.jsonl 里属于这一档的行，按 seq 从新到旧交回（每颗 version 带 present＝槽此刻还在不在；indexPresent 分「从没留过」与「读不到」；unreadableRows 报读不懂的行）。只读、幂等。",
        returns: "path:string, versions:{seq:number,at:number,oldBytes:number,newBytes:number,present:boolean}[], total:number, truncated:boolean, indexPresent:boolean, unreadableRows:number, keep:number",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_list_snapshots,
    },
    DesktopTool {
        // R503：R327 的后半句「真要开＝单独立项＋同一套事实形＋审批」——本刀就是那次单独立项：
        // mcp 面（agent）每枪过 HITL 浮卡（approval::facts_for 的 restoreSnapshot 事实形＋
        // write_diff_preview 的 diff 键——与 fs.writeTextFile 同一套）；rpc／画布面照旧免闸（坐画布前的是自己人）。
        // 实体＝protocol::restore_snapshot_at（与 RPC 桥同一实现体——这一枪自己也走网，退错了再退一次就回来）。
        id: "host.restoreSnapshot",
        title: "退回某一版（这一枪自己也走网）",
        description: "把 .vv/snapshots/<seq>/ 下的那颗槽原样写回目标（覆写式）。⚠ 这一枪自己也走网＝当前版先留成新的一版，「退错了」再点一次就回得来。mcp 面（agent）每枪过 HITL 审批卡；槽不在＝NOT_FOUND（分「索引也没这一版」与「随保留帽剪掉」两说）；超读帽＝TOO_LARGE；被跳过的目录／`..` 穿越／绝对路径＝BAD_ARGS。",
        returns: "path:string, bytes:number, restoredFrom:number, snapshot:number|null, created:boolean",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_restore_snapshot,
    },
    DesktopTool {
        // R504（#193·A4 导航批）：host.openDoc 上 mcp 面——L4 文件桥的导航颗。校验半＝
        // protocol::open_doc_rel_of（与 RPC 桥同一实现体），效应半＝BridgeHost::open_doc
        //（生产 TauriHost＝protocol::open_doc_effect：登记当前文档＋推 init；台架默认 no-op）。
        id: "host.openDoc",
        title: "打开一份 .djs（桌面壳文件桥）",
        description: "按根相对路径打开 .djs（登记当前文档并推 init——编辑器/画布当场切过去）。缺 path／越界＝BAD_ARGS，不在盘上＝NOT_FOUND，回 opened＝实际打开的根相对名。只读零副作用免审批。",
        returns: "opened:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_open_doc,
    },
    DesktopTool {
        id: "host.readSource",
        title: "读一份源码正文（桌面壳文件桥）",
        description: "按根相对路径读编译域 .v/.sv/.vh 或部件 .djs/.gate 正文。越界 BAD_ARGS、缺档 NOT_FOUND、非普通文件 BAD_REQUEST、超 2 MiB TOO_LARGE；只读零副作用免审批，与画布 readSource RPC 共用同一实现体。",
        returns: "name:string, content:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_read_source,
    },
    DesktopTool {
        // R504：host.jumpToSource 上 mcp 面——反向导航的读臂。实体＝protocol::jump_to_source_mcp
        //（reveal_in_os_mcp 同款 panic 针 SpawnFx＋真 explorer；成功支真起窗＝台架打不得，
        // 深扫条目按 fs.revealInOS 先例走 excluded，拒单支仍被 deep_sweep ②③真打）。
        id: "host.jumpToSource",
        title: "跳到源码行",
        description: "画布双击器件 → 跳回源码行的 agent 侧出口：file＝根相对源档（越界＝BAD_ARGS，不在盘上＝NOT_FOUND），line＝要滚到的那一行（缺省 0；vscode 壳开编辑器滚过去，桌面壳起系统默认程序——行号那半桌面跳不动＝账上真话）。只读零副作用免审批。",
        returns: "null",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_jump_source,
    },
    DesktopTool {
        // R505（#193·A6 设置写）：agent 侧设置写通道。⚠ 为什么不直接给 host.updateConfig 翻
        // mcp 面：那颗的 rpc 线是 SettingsPanel／设置页的人面通道，而扩展壳 rpc 线与 mcp 线
        // 同过审批闸——requiresApproval 翻上去＝人被自己的设置页拦住。所以 agent 侧单开这颗：
        // requires_approval 恒真＝每枪过 HITL 浮卡（facts_for 的 setConfig 事实形＝改哪颗键成
        // 什么值）；实体＝protocol::update_config_at（与 RPC 桥的 updateConfig 同一颗本体、
        // 同一套拒单：key 空 BAD_ARGS／名册外 NOT_FOUND／类型不合 VALUE_REJECTED）。
        id: "host.setConfig",
        title: "改宿主配置（agent 面）",
        description: "就地改一颗 verilogViz 设置（agent 通道）：key＝写面名册内的相对名（空串＝BAD_ARGS，名册外＝NOT_FOUND）＋value（写前按名册逐颗验：类型/名单/上下限不合＝VALUE_REJECTED 拒单带 why）。写靶＝工程 .vscode/settings.json（JSONC 保形就地编辑——注释/尾逗号/BOM 不被抹，坏档拒写不会覆盖）；写完活画布收 configChanged 推送，回包＝新鲜 getConfig 同形。每枪过 HITL 审批卡，点头才落盘。幂等写面，只落 mcp 端点（rpc 面的人面走 host.updateConfig，免卡）。",
        returns: "compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean,timeoutMs:number}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: true,
        schema: schema_set_config,
    },
    DesktopTool {
        // R506（#193·A8）：工程初始化上 mcp 面。实体＝protocol::init_project_at（与桌面 rpc 桥
        // 同一实现体，语义主人＝扩展壳 vvProject.ts 的命令 verilogViz.initProject）：幂等建 .vv
        // 骨架两件（工程档案＋.gitignore 模板），已存在**一颗不覆**（手编内容神圣）只补缺，
        // 回 {created, kept}（根相对名）。零参（靶根＝工程根，无路径输入面）；免审批＝fs.createFile
        // 同款先例（建的是协议自己的两颗常量、无覆盖面——已存在即 kept）。
        id: "host.initProject",
        title: "初始化 .vv 工程骨架（幂等）",
        description: "幂等建 .vv 工程骨架两件：工程档案（协议模板）＋.gitignore（本机/易失不提交的规则表）。已存在的文件一颗不覆（手编内容神圣），只补缺；回 created/kept 两列根相对名。零参（靶根＝工程根）；免审批——建的是协议自己的两颗常量、无覆盖面。",
        returns: "created:string[], kept:string[]",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // R250／#176：T3 逃生舱（AGENT_ARCH_DECISION §10）。域落既有 sys（八域词表封闭，shell 新域要过协议 minor 评审，⛔ 插队）。
        // 与扩展壳 toolsShell.ts 同枪：requires_approval 恒真＝每枪过浮卡；perm process 在册枚举。
        id: "sys.exec",
        title: "跑一条命令（逃生舱）",
        description: "T3 逃生舱：工程根起一条命令（先开 verilogViz.agent.allowShell 开关，再每枪 HITL 点头；⛔ 常驻进程，超时帽 120s，输出回交尾 8KB；每一枪落账前先记回退点 rollback head/dirty＝只记位置、⛔ 自动还原）。",
        returns: "{exitCode,timedOut,exitMs,stdout,truncated,tail,rollback:{head:string|null,dirty:boolean|null,why:string|null}}",
        perm: "process",
        side_effects: "process",
        requires_approval: true,
        schema: schema_shell_exec,
    },
    DesktopTool {
        // R492 §8.4-1：宿主重启——「装了新工具/改了设置要人手重启才生效」的 agent 侧出口。
        // 与扩展壳 toolsShell.ts 同枪：每枪一张 HITL 卡（requires_approval 恒真）；perm process 与 sys.exec 同档。
        // 回包先走、重启垫后（750ms 垫片 → app.restart()，分离线程——restart 不回值）；本壳账一行一写
        // 无内存缓冲之忧（⇔ 扩展壳 C7 预落账那半）。
        id: "sys.reloadHost",
        title: "重启 MCP 宿主",
        description: "重启 MCP 宿主进程（装了新工具/改了设置后免手重启即生效）。每枪一张 HITL 卡；回包先走、重启垫后，中枪瞬间的内存缓冲由 C7 预落账兜着。",
        returns: "{restarting:boolean}",
        perm: "process",
        side_effects: "process",
        requires_approval: true,
        schema: schema_empty,
    },
    DesktopTool {
        // R493 §8.4-2：测试窄门——「agent 改完想自己跑测试」的窄出口（⛔ sys.exec 的并列替代：
        // 名单只放 pnpm test／cargo test 两族，无 allowShell 开关）。与扩展壳 toolsShell.ts 同枪：
        // 每枪一张 HITL 卡；帽 300s（测试比 exec 慢——本仓 cargo 全量 67s／vitest 高负载 133s）；
        // 输出回交头 4KB＋尾 4KB＋截断标记，与 sys.exec 同纪律；argv 直传无 shell 注入面，
        // filter 判首字符 ⛔ `-`（防旗注入）＋字符集白名单。
        id: "sys.runTests",
        title: "跑测试套件（窄门）",
        description: "跑本仓测试套件：suite=vitest→pnpm test（工程根）、suite=cargo→cargo test（src-tauri）。可选 filter 过滤（vitest＝档名子串、cargo＝测试名子串）。⛔ 自由命令——要 shell 找 sys.exec；无 allowShell 开关，窄门即替代。每枪一张 HITL 卡；超时帽 300s；输出回交头 4KB＋尾 4KB。",
        returns: "{exitCode,timedOut,exitMs,stdout,truncated,tail}",
        perm: "process",
        side_effects: "process",
        requires_approval: true,
        schema: schema_run_tests,
    },
    DesktopTool {
        // 2026-11-04 桌面读面收敛（MCP_DEEP_ANALYSIS_DESIGN §2.3 第一梯队，读面 15 颗的第 1 颗）。
        // id/title/description/perm/sideEffects/requiresApproval/returns 逐颗抄契约＋扩展壳 toolsDomain 那颗
        // （档位对账＝cargo `registry_authorization_matches_the_contract`＋vitest tauriMirror ⑬，⛔ 这张表抄漂）。
        id: "circuits.list",
        title: "读电路名单",
        description: "根表 circuits 显式名单（取消部件表）；名单外的 .djs 全是部件。幂等只读。实体＝根 `.verilogviz.json` 的 circuits 段现读（与扩展壳 getCircuitsSet 同一份盘账）。",
        returns: "circuits:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 2/15。实体＝protocol::project_store_walk（ProjectStore.collect 镜像：
        // 与桌面首页 scan_rels 是**两把尺**——跳目录集/深度/带不带字节数都不同，注释写在那颗头上）。
        id: "res.listProject",
        title: "列编译域文件",
        description: "工程树（编译域 .v/.sv/.vh + 全量目录，跳过 node_modules/点开头；深度 16 护栏）。幂等只读。实体＝protocol::project_store_walk（扩展壳 ProjectStore.listTree 镜像），kb＝字节按 102.4 折一位小数。",
        returns: "files:{name:string,kb:number}[], folders:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 5/15。实体＝capBindingTable 镜像＋meta_table_at 逐层读；
        // 穿越闸＝api_rel（扩展壳此颗漏 sanitizeRel＝`..` 可读工程外——桌面⛔ 跟着漏，分岔在册）。
        id: "res.readBindingTables",
        title: "逐层绑定表原文",
        description: "L3：给 doc（或 dir）＝从根到该目录链上每一层 `.verilogviz.json` 的**原文**（bindings.get 只给合并结果；这里看得见每层 circuits/bindings/协议外键）。单表帽 32KB／200 键：被截那一层如实交 bindingsTotal/bindingsIncluded/bindingsBytes/capHit（哪一顶帽真的绑住了它），顶层再给 truncated＋droppedKeys。幂等只读。",
        returns: "chain:{dir:string,path:string,exists:boolean,circuits?:string[],bindings?:Record<string,unknown>,bindingsTotal?:number,bindingsIncluded?:number,bindingsBytes?:number,capHit?:string,extraKeys?:string[]}[], truncated:boolean, droppedKeys:number",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_read_binding_tables,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 9/15。实体＝compile_hierarchy_json（trees.ts::hierInstancesOf 镜像＋
        // protocol::parse_verilog_instances_with_lines 行号＋64KB 二分截）。
        id: "compile.hierarchy",
        title: "实例层次树（与树同一把主人）",
        description: "L4（P3）：entry（根相对 .v）为根、depth（帽 4）全展开成平表——用的就是层次树的下钻主人（环守卫同一把 chain 尺；绑定权威先于同名索引）；line＝parseVerilogInstancesWithLines 首现行。树显示什么，agent 就问到什么。预算 500 颗＋回包 64KB 帽（truncated+total 如实）。幂等只读。",
        returns: "entry:string, root:string, depthCap:number, total:number, truncated:boolean, nodes:{chain:string,instance:string,module:string,defFile:string|null,line:number|null,depth:number}[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_compile_hierarchy,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 8/15。实体＝bindings_audit_json（collectInstanceHitsFull 镜像：
        // .djs 支 BFS＋打分名册；.v 支＝closure_job（同一颗引擎）＋scan_defs）。穿越闸＝api_rel。
        id: "bindings.audit",
        title: "审计绑定完整性",
        description: "枚举文档子部件实例中「表里没录、正靠同名兜底」的条目（盘上内容模拟画布解析链，BFS 带预算 300；耗尽＝truncated:true＋unexpanded 说还剩几颗宿主没展开，不把半份当全份）。幂等只读。",
        returns: "hits:{ctx:string,name:string,file:string}[], truncated:boolean, unexpanded:number",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_bindings_audit,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 7/15。实体＝bindings_explain_json（逐层轨迹＋终点检查；
        // 判据全走共享镜像件）。穿越闸＝api_rel（与 readBindingTables 同一条在册分岔）。
        id: "bindings.explain",
        title: "单实例解析轨迹",
        description: "L4 主枪：这颗实例**为什么**解析成这个文件（或为什么没解析成）。逐层轨迹＝与闭包同一把尺的镜像：前缀键先于裸键、近层压远层、键值都按层折叠；终点检查（文件在否/含不含该模块/djs 可不可解析/在不在 circuits 名单）；verdict＋hint（下一步打哪颗带什么实参）。幂等只读。",
        returns: "doc:string, instance:string, verdict:'resolved'|'DOC_UNREADABLE'|'NO_SUCH_INSTANCE'|'BINDING_MISSING'|'BINDING_UNRESOLVED_RECORD'|'UNRESOLVED_REF'|'SCHEMA_INVALID', +hint:string, +instances:string[], +defines:string[], +hit:{layer:string,key:string,keyKind:'prefix'|'bare',raw:string,folded:string}, +tried:{layer:string,key:string,keyKind:string,hit:boolean,foldedKey?:string}[], +via:'recorded', +file:string, +cells:number, +role:'circuit'|'part', +warn:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_bindings_explain,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 6/15。实体＝protocol::closure_job（buildClosure 全量镜像：
        // bindingErrors 五族文案逐字、合成体递归、ENTRY_UNREADABLE、topModule＝配置→入口第一颗 module→入口基名兜底）。
        id: "compile.closure",
        title: "依赖闭包",
        description: ".v 入口的编译依赖闭包（拓扑文件名单+顶层模块）。R152 绑定权威：未显式绑定的实例进 bindingErrors（配套 bindings.set 补录）。幂等只读；⛔ 文件内容（大）。实体＝protocol::closure_job（与物化/体检同一颗引擎，⛔ 第二份 BFS）。",
        returns: "topModule:string, files:string[], bindingErrors:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_compile_closure,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 4/15。三码归位与扩展壳同脸（穿越 BAD_ARGS〈api_rel，pathFixtures 成对〉、
        // 查无 NOT_FOUND、目录 BAD_ARGS、超帽 TOO_LARGE 2MB）；文案逐字抄扩展壳那颗（两壳同句＝账可并读）。
        id: "res.readProjectFile",
        title: "读工程文件",
        description: "读工程根下的文本文件（api_rel 拒 `..`/绝对路径穿越＝扩展壳 sanitizeRel 同一条规则；>2MB 拒）。幂等只读。⛔ 二进制探针（与扩展壳同——那半颗归统一文件栏 readAnyText 那条线）。",
        returns: "path:string, size:number, content:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_read_project_file,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 3/15。与 res.listProject 同一颗走树实体，域＝沙盒 .djs。
        id: "res.listSandbox",
        title: "列沙盒域文件",
        description: "工程树的沙盒那份（.djs）。幂等只读。实体＝protocol::project_store_walk（扩展壳 ProjectStore.listSandboxTree 镜像），kb＝字节按 102.4 折一位小数。",
        returns: "files:{name:string,kb:number}[], folders:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 10/15。实体＝project_doctor_json（判据全走共享镜像件：
        // instance_hits_full／bindings_chain／collect_table_dirs／gates::probe，聚合层⛔ 第三把尺）。
        // ⚠ 在册分岔一处：桌面没有「最近编译单」内存态 ⇒ closure 恒交**零编译会话那支**
        // （{entry:null,ok:true,bindingErrors:[]}——扩展壳没跑过编译时交的正是这颗，同支同形＝如实，⛔ 造假句柄）。
        id: "project.doctor",
        title: "工程语义体检（内核聚合）",
        description: "L5：一枪回答\"这份工程现在几处坏、各坏在哪、分别打哪颗修\"——聚合层⛔ 第三把尺：missing＝collectInstanceHits 原样；unresolved＝各层表值经链折叠后现场核实（与 explain 终点同判据）；tables＝盘上 .verilogviz.json 逐份 parse/形状判；closure＝最近编译单顺检（桌面无此内存态＝恒交零编译会话那支，如实）；probe＝D1 闸前预演（⛔ 执行）。verdicts 按 error→warn→info 排序；**info 级默认收拢，deep:true 显式展**（裁决 §8.3）。宿主预算 60、帽 128KB（truncated+total）。幂等只读。",
        returns: "files:{scanned:number,parseErrors:{path:string,msg:string,line:number|null}[]}, bindings:{hosts:{doc:string,missing:string[],unresolved:{key:string,value:string,why:string}[]}[],truncated:boolean}, tables:{malformed:{path:string,why:string}[]}, closure:{entry:string|null,ok:boolean,bindingErrors:string[]}|null, probe:{id:string,surface:string,subject:string,surfaceOpen:boolean,surfaceGlobalOpen:boolean,surfaceInTool:boolean,granted:boolean,needsApproval:boolean,requiresApproval:boolean,missingArgs:string[],blockers:string[],verdict:'ready'|'blocked'}|null, verdicts:{id:string,sev:'error'|'warn'|'info',what:string,where:string,nextTool:string,nextArgs:string}[], infoSuppressed:number, total:number, +truncated:true, +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_project_doctor,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 14/15。main 栏＝主仓解析器的 Rust 镜像（protocol::parse_verilog_*_main
        // 族＋parse_module_ports＋parse_instantiations，⛔ regex crate＝手写回溯扫描），成对判据＝
        // shared/verilogParseMainFixtures.json（vitest parseMain.test.ts 与 cargo parse_main_fixture_parity
        // 各吃一遍）。lite 栏＝既有 lite 镜像三颗。帽＝cap_lists_256（capLists256 镜像）。
        id: "res.parseFile",
        title: "解析器原样输出摊开（双栏并呈）",
        description: "L4（P5）：同一份文件字节喂**两颗解析器**——main 栏＝主仓 shared/verilogParse（模块端口 parseModulePorts、例化端口连接 parseInstantiations，编译校验血统）；lite 栏＝扩展侧 verilogParseLite（树/编译面板血统）。divergence 报两套输出差集、primitivesIgnored 报三张原语跳表的差——分岔（dff 族一颗表跳一颗不跳＝r80 案底）**如实并呈**⛔ 掩盖，收敛＝独立战役（裁决 §八.1）。.djs 单栏（cells/subcircuits/inputs/outputs＝审计族同词表）。帽 256KB（截数组标 truncated）。幂等只读。⚠ 桌面读法在册：穿越＝BAD_ARGS（api_rel）；查无/目录＝ok:true 的 NOT_FOUND verdict 支（这颗把「读不到」当读数交）；⛔ 2MB 读帽（契约没写＝两壳同）。",
        returns: "path:string, kind:'verilog', bytes:number, parsers:{main:{modules:{name:string,ports:{name:string,direction:string,width:number,isSigned:boolean}[],instances:{name:string,module:string,line:number,connections:{port:string,expr:string}[]}[]}[],lite:{modules:string[],instances:string[],instancesWithLines:{name:string,line:number}[]}}}, divergence:{modules:{onlyMain:string[],onlyLite:string[]},instances:{onlyMain:string[],onlyLite:string[]},mainSelfDiff:string[]}, primitivesIgnored:{onlyInstancesTable:string[],onlyInstantiationsTable:string[],liteVsMainInstances:{onlyLite:string[],onlyMain:string[]},note:string}, +truncated:true, +capBytes:number",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_parse_file,
    },
    DesktopTool {
        // R456 · 挂账销账①：搜索引擎本体 `search.rs::search_at` 一直在（RPC `searchInProject` 在吃），
        // 缺的只是 MCP 注册表这颗牌。此前挂在 DESKTOP_MCP_EXEMPT 里当「桌面未实现」，实为漏挂。
        id: "res.searchProject",
        title: "工程内全文搜索",
        description: "按 query 扫工程根内文件，回命中行（file/line/col/len/text）与 matchCount；regex/caseSensitive/wholeWord 三开关，include/exclude glob 收窄。四种截断（match/file/scan/bytes）各自点名 truncatedReason，不把没搜完折成一颗布尔。实体＝search.rs::search_at（与桌面 RPC searchInProject 同一颗），幂等只读。⚠ 空串/超长/非字符串 query＝BAD_ARGS；模式编译失败＝BAD_REQUEST。",
        returns: "results:[{file:string,hits:[{line:number,col:number,len:number,text:string,textTruncated:boolean}]}], matchCount:number, truncated:boolean, truncatedReason:'match'|'file'|'scan'|'bytes'|null, scannedFiles:number",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_search_project,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第一梯队 15/15（设计稿 §3.0 地基颗，契约第 65 颗——同批加行）。
        // 实体＝protocol::graph_read_reply（shared/graphModel.ts 的逐颗镜像；黄金样例对拍＝
        // cargo graph_read_fixture_parity × vitest graphModel.test.ts 同一份 graphReadFixtures.json）。
        id: "graph.read",
        title: "读电路图（结构化网表）",
        description: "把一颗 .djs 沙盒电路读成结构化图：cells（含推导端口）/nets（并查集分组＋drivers）/subcircuits（层次索引）/unknownPorts（词表外如实报，不会猜）。expand＝none/shallow(缺省)/full（full 把嵌图内层以前缀 id 内联进平图＋实例端口搭桥）；include 收窄 sections（cells/nets/ports）。帽：cells≤20000/links≤40000 超帽 TOO_LARGE 带实测数（不会截断冒充全图）；回包 64KB 二分截＋truncated/total/note。内核＝shared/graphModel.ts 与桌面 Rust 镜像同一份语义（黄金样例对拍在 tests/golden/graph-read/）。幂等只读。⚠ 拒单两族在册：BAD_EXT/NOT_FOUND/PARSE_ERROR＝ok:true 的 verdict 支（读面家族先例）；TOO_LARGE/穿越 BAD_ARGS＝错误信封（词表内码）。",
        returns: "ok:true, path:string, bytes:number, +cells:{id:string,type:string,celltype:string|null,bits:number,net:string|null,label:string|null,ports:{name:string,dir:'in'|'out',bits:number}[]}[], +nets:{name:string,bits:number,members:{cell:string,port:string}[],drivers:{cell:string,port:string}[]}[], subcircuits:{instance:string,celltype:string,chain:string}[], unknownPorts:string[], truncated:boolean, total:number, basis:{path:string,bytes:number,parser:string,sha256:string}, +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_read,
    },
    DesktopTool {
        // 2026-11-06 P0-2 块A（设计稿 §3.1）：扇入/扇出锥。内核＝shared/graphAnalysis.ts
        // （端口级有向图 BFS：net 边＋穿越边；时序断边 Dff／IO 边界／深度帽 64／预算 20000），
        // 桌面镜像＝protocol::graph_cone_reply；对拍＝graph_analysis_fixture_parity × vitest
        // graphAnalysis.test.ts 同一份 graphAnalysisFixtures.json（reg_chain.djs＝时序断边的正主样例）。
        id: "graph.cone",
        title: "扇入/扇出锥（影响面）",
        description: "从一颗端口出发算信号锥：fanout＝它推得到谁，fanin＝谁推得到它。端口级 BFS（net 边＋cell 穿越边），boundary 如实记断点（sequential/io/depth/budget——不会静默截断冒充完整锥）。缺省 sequential（时序原语全族 Dff/Memory/FSM 的穿越边断＝边界停）；crossHierarchy 缺省 false。幂等只读。拒单：幻影端口/词表外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, from:{cell:string,port:string}, direction:'fanin'|'fanout', cone:{cells:{cell:string,portsReached:string[],depthMin:number}[],nets:string[],boundary:{reached:{cell:string,port:string,why:'sequential'|'io'|'depth'|'budget'}[]}}, total:number, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_cone,
    },
    DesktopTool {
        // 2026-11-06 P0-2 块C（设计稿 §3.2）：组合环检测。内核＝shared/graphAnalysis.ts::loopsReply
        // （断边词表＝时序穿越边⛔ 进组合子图；迭代 Tarjan SCC，尺寸>1＝环）。镜像＝protocol::graph_loops_reply；
        // 对拍同一份 graphAnalysisFixtures.json（loop_and 互馈环／dff_loop 断边反件／half_adder 无环正件）。
        id: "graph.loops",
        title: "组合环检测",
        description: "查电气组合环（信号无寄存器打转——仿真震荡/multiple sources 的头号嫌犯）：断边词表（时序原语全族 Dff/Memory/FSM 的穿越边断）后的组合子图上跑 Tarjan SCC，尺寸>1 即环。与 findPartCycle（部件引用环）不同族。幂等只读。⚠ caveats 如实交代：经 Memory 异步读的人工反馈环按断边表处理；跨 Subcircuit 的环缺省漏报（crossHierarchy:true 穿透）。",
        returns: "ok:true, path:string, loops:{sccId:number,cells:string[],netNames:string[],size:number}[], total:number, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_loops,
    },
    DesktopTool {
        // 2026-11-06 P0-2 块B（设计稿 §3.1）：两点间路径。内核＝shared/graphAnalysis.ts::pathsReply
        // （组合子图＝与 loops 同一份建造，时序断边恒断；shortest＝BFS 父指针回溯／all＝限深迭代 DFS＋
        // 路径内去重，all 档先跑环检测带 note 列环）。镜像＝protocol::graph_paths_reply；
        // 对拍同一份 graphAnalysisFixtures.json（two_paths 双径／loop_and 环 note／reg_chain unreachable 钉）。
        id: "graph.paths",
        title: "两点间路径",
        description: "from→to 的端口级路径：shortest＝BFS 一条最短（length＝边数，hops 含起点、起点 via:null），all＝限深简单路径全枚举（maxDepth≤64／maxPaths≤32，撞帽 truncated:true——不会静默截断冒充全枚举）。跑在与 graph.loops 同一颗组合子图上：时序断边恒断（Dff 是端点不是通道——『到寄存器 D 有几级组合』的问法正主；要穿 Dff 的时序路径属 P1）；固定浅展开不穿透 Subcircuit。all 档先跑环检测：有环＝note 列环（路径枚举只在断环后有效）。幂等只读。拒单：幻影端点/词表外 mode/帽外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, from:{cell:string,port:string}, to:{cell:string,port:string}, mode:'shortest'|'all', paths:{hops:{cell:string,port:string,via:'wire'|'cell'|null}[],length:number}[], total:number, unreachable:boolean, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_paths,
    },
    DesktopTool {
        // 2026-11-06 P0-3a（§2.2「已实现＝默认暴露」收口）：host.getConfig 上桌面 mcp 名册。
        // 契约 mcp 面 N5 起在册（gates.rs 那颗钉）；RPC 臂 protocol::get_config 早就在跑（状态栏/角标吃它）——
        // 桌面 mcp 面独缺＝该补没补的劈叉（同族的 fs.appendTextFile/res.searchProject 是**未实现**豁免，这颗不是）。
        // 实体零新码＝dispatch 薄壳直调 get_config（每枪现读 .vscode/settings.json——改档下一枪即生效）。
        id: "host.getConfig",
        title: "读生效配置",
        description: "读当前工程根的生效配置（.vscode/settings.json 的 verilogViz.* 折叠结果＋出处四键 sourceKind/sourcePath/sourceError/ignored＋languageRaw 原值）。每枪现读——改完档下一枪就是新值。幂等只读。",
        returns: "compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean,timeoutMs:number}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_host_get_config,
    },
    DesktopTool {
        // 2026-11-06 P1-1a（设计稿 §3.2）：文件域 DRC 七条连线层（画布 runCanvasDrc 同构移植）。
        // 内核＝shared/graphDrc.ts（devices/端口表吃 graph.read 图支——解析语义一份；links 直读原文
        // isLink 颗——悬空/死链/自环的料图支没有），镜像＝protocol::graph_drc_reply；
        // 对拍＝graph_drc_fixture_parity × vitest graphDrc.test.ts 同一份 graphDrcFixtures.json
        // （drc_seven.djs 七病齐＋好件反例）。net 层五规则归 P1-1b。
        id: "graph.drc",
        title: "文件域 DRC（连线层七规则）",
        description: "吃 .djs 跑 DRC：连线层七规则（dangling-wire/dead-link/missing-port/self-loop/bad-direction/width-mismatch/multi-driver）＋文件域五规则（undriven-input/unused-output/subcircuit-port-gap/slice-gap/param-sanity）。rules 可收窄子集（词表外名 BAD_ARGS）。词表外 cell（unknownPorts 在册）的端点不做端口族判定（「推不出」不能报成「你错了」）。severity：连线层与 param-sanity＝error，net 层四条＝warn（故意悬空/不读/切片重叠有合法读法）。幂等只读。拒单：词表外 rules＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, issues:{rule:string,severity:'error'|'warn',where:{link:string,cell?:string,port?:string},msg:string}[], counts:Record<string,number>, total:number, basis:{path:string,bytes:number,parser:string}, caveats:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_drc,
    },
    DesktopTool {
        // 2026-11-06 P1-2a（设计稿 §3.3）：.djs 侧层次树（与 compile.hierarchy 源码级互补）。
        // 内核＝shared/graphHierarchy.ts（嵌图树直读原文；shadowNets 同组判定吃 graph.read full 图支——
        // 并查集一份主人），镜像＝protocol::graph_hierarchy_reply；
        // 对拍＝graph_hierarchy_fixture_parity × vitest graphHierarchy.test.ts 同一份 graphHierarchyFixtures.json
        // （hier_two 两层／hier_shadow 同名对账／hier_binding 外引缺失 cellsInside=-1）。
        id: "graph.hierarchy",
        title: ".djs 层次树（Subcircuit 递归）",
        description: "吃 .djs 展开 Subcircuit 递归树成平表：{chain（父/实例，与 compile.hierarchy 同形）、instance、celltype、defSource:inline|binding、depth、cellsInside}；instanceCount 按 celltype 逐颗累计（重复实例逐颗展开）。reportShadowNets:true＝跨层同名 IO 标签对账（同名但不同并查集组＝同名≠相连——netname 是局部标签）。defSource:binding＝绑定表不在内核射程⇒cellsInside 记 -1 如实缺（不会编 0）。深度帽 8；cells/links 帽与 graph.read 共用；回包 64KB 二分截。幂等只读。拒单：depth 帽外或 reportShadowNets 非 boolean＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, entry:string, depthCap:number, flat:{chain:string,instance:string,celltype:string,defSource:'inline'|'binding',depth:number,cellsInside:number}[], instanceCount:Record<string,number>, total:number, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +shadowNets:{name:string,scopes:string[],note:string}[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_hierarchy,
    },
    DesktopTool {
        // 2026-11-06 P1-2b（设计稿 §3.6）：变更影响面。内核＝shared/graphImpact.ts
        // （锥逐起点复用 coneReply——⛔ 第二份 BFS；downstream＝锥 cells ∩ 词表），
        // 镜像＝protocol::graph_impact_reply；绑定表反查＝臂层扫档＋protocol::affected_files_of
        // （判定件与扩展壳 affectedFilesOf 同一份语义）；对拍＝graphImpactFixtures.json。
        id: "graph.impact",
        title: "变更影响面（fanout 锥＋层次穿透＋绑定反查）",
        description: "「改这里谁会吃到变化」：target（{cell,port?}＝该 cell 的输出面（port 缺省＝全部 out 端口）｜{net}＝该 net 的 drivers）出发的 fanout 锥（graph.cone 同一颗内核，stopAt:sequential）。回包 direct:{nets,cells}＋downstream:{seqCellsReached（吃到的寄存器）, ioReached（推到的 IO）, subcircuitPortsExited（穿透/触边的实例端口）}。crossHierarchy 缺省 **true**（与 graph.cone 缺省 false 相反——影响面不给穿透等于没做）。target 是 Subcircuit 实例⇒affectedFiles＝工程内引用该 celltype 的 .djs 名单。幻影 cell/port/net＝BAD_ARGS；undriven net⇒空锥＋note 如实。幂等只读。拒单：target 两形互斥/幻影点名＝BAD_ARGS 信封；读面三支＝ok:true verdict 支透传。",
        returns: "ok:true, target:{cell:string,port?:string}|{net:string}, direct:{nets:string[],cells:string[]}, downstream:{seqCellsReached:string[],ioReached:string[],subcircuitPortsExited:{cell:string,port:string}[]}, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +targetCelltype:string, +affectedFiles:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_impact,
    },
    DesktopTool {
        // 2026-11-06 P1-3（设计稿 §3.4）：时序结构近似（⛔ 签核——文案闸：caveats 缺省在场断言）。
        // 内核＝shared/graphTiming.ts（图＝graph.loops 同一颗 build_comb_graph；DAG 最长路 Kahn＋递推；
        // 有环⇒maxLevels 如实 null＋note，⛔ 编数），镜像＝protocol::graph_timing_shape_reply；
        // 对拍＝graph_timing_shape_fixture_parity × vitest graphTiming.test.ts 同一份 graphTimingFixtures.json
        // （timing_pipeline 三级流水线 2/4/1 级＋clk 扇出 3／loop_and 环案／half_adder 无 reg 零级）。
        id: "graph.timingShape",
        title: "时序结构近似（⛔ 时序签核）",
        description: "吃 .djs 出时序结构形状：inputToReg/regToReg 的组合级数（DAG 最长路：词表内组合单元各计 1 级——含门/选择器/算术/比较/归约与布线件，连线计 0，Subcircuit 黑盒计 1；worst 前 3 条＋直方图；regToReg 带 pairs＝连通源汇对数，源汇只认 Dff/FSM 的 in/out 口——Memory 的寄存器语义在 rdN/wrN 口族）＋clockTree/resetTree（net 级：扇出与 reaches{dff,memory,fsm} 三族分布；时钟口＝Dff/FSM.clk 与 Memory 的 rdNclk/wrNclk，复位树只认 arst 族口——srst 不进树）。**levels 不含延迟/线阻/工艺——结构形状不是时序签核，真实时序请走 STA 工具**（caveats 每枪必带这句）。组合环在场⇒maxLevels 如实 null＋note（不在环上编数；环清单走 graph.loops）；clockTree/resetTree 不依赖 DAG 照常。固定浅展开（Subcircuit 黑盒计 1 级）。include 可收窄四分量子集（词表外名 BAD_ARGS）。幂等只读。拒单：词表外 include＝BAD_ARGS 信封；读面三支＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, combinationalLoopPresent:boolean, inputToReg:{maxLevels:number|null,worst:{from:{cell:string,port:string},to:{cell:string,port:string},levels:number}[],histogram:{levels:number,count:number}[]}, regToReg:{maxLevels:number|null,worst:[],pairs:number|null}, clockTree:{nets:{net:string,fanout:number,reaches:{dff:number,memory:number,fsm:number}}[]}, resetTree:{nets:[]}, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_timing_shape,
    },
    DesktopTool {
        // 2026-11-06 P2-2（设计稿 §3.5）：时钟域 CDC 候选（启发式，明确标注——severity 一律 info）。
        // 内核＝shared/graphCdc.ts（组合子图与 graph.loops 同一颗 build_comb_graph），
        // 镜像＝protocol::graph_cdc_reply；对拍＝graph_cdc_fixture_parity × vitest graphCdc.test.ts
        // 同一份 graphCdcFixtures.json（cdc_two 两域 likely-synced＋unsynchronized／单域空报／clk 悬空 note／无 Dff 双空）。
        id: "graph.cdc",
        title: "时钟域 CDC 候选（启发式）",
        description: "吃 .djs 找跨时钟域候选边：域标定（Dff.clk 端口落点 net＝时钟域，域名＝net 名、域根＝该 net 驱动）→ 跨域边（组合子图上 Dff.out→Dff.in 连通且两端域不同）→ 同步器图案（to 侧起 ≥2 级同 net 直挂同域 Dff 链＝likely-synced 带 syncChainLen，否则 unsynchronized）。**severity 一律 info——「请人去这里看一眼」不是「这里坏了」**。误报/漏报如实进 caveats（同名时钟不同端口判两域＝误报；分频器当新域；门控/时钟 mux 不识别；只认 DFF 直挂链一种同步图案——握手/FIFO 全漏；域锚集只认 Dff.clk（FSM.clk/Memory 的 rdNclk/wrNclk 不参与域标定，扩域属后续刀））。clk 悬空的 Dff 域标签缺席⇒不参与判定＋note 点名（如实漏报不会猜域）。幂等只读。拒单：读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, domains:{name:string,root:{cell:string,port:string}|null,seqCells:number}[], crossings:{from:{cell:string,port:string,domain:string},to:{cell:string,port:string,domain:string},verdict:'unsynchronized'|'likely-synced',severity:'info',syncChainLen?:number}[], truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_cdc,
    },
    DesktopTool {
        // 2026-11-15 R488（设计稿 §3·第五种投影）：表达式投影（assign 链三件套）。
        // 内核＝shared/graphExpr.ts（模型层＝graph.read 同一颗 graphReadReply（envelopeCap:false 拿完整模型）），
        // 镜像＝protocol::graph_expr_reply；对拍＝graph_expr_fixture_parity × vitest graphExpr.test.ts
        // 同一份 graphExprFixtures.json（lexicon_seq 时序全家福 12 行／lexicon_full 词表大案 43 行／
        // hier_shadow expand 三档／drc_net5 omissions＋裸 MEM／锥案 outputs 收窄／反向自证锚三颗）。
        id: "graph.expr",
        title: "表达式投影（assign 链三件套）",
        description: "吃 .djs 出 assign 链三件套：exprLines（每颗被驱动的 net 一行表达式——`n5 = n1 & n2` 款，行旁注 `  // cN:Type`；黑盒族内联短编号：DFF[cN](clk, d; extras 按端口表序)／无 clk＝DLATCH[cN](d)、FSM[cN](in, clk, arst) 三口恒全、Memory＝MEMRD[cN:rd0](addr; …)＋MEMWR[cN:wr0](data=…, addr=…; …) 无 LHS＋配置注 words/abits/bits、MUX[cN:selw](sel, rows)（selw=1 走三目 `sel ? in1 : in0`）、SEXT[cN: in>out]、SUB[cN: ct]、UNKNOWN[cN: Type]）＋cellMap（cN ↔ 真实 cell id/type/celltype/label——锥收窄下只收被引颗，cN 恒全模型序）＋omissions（dangling/multiDriver/undriven/unknownPorts/unconnectedOut 五计数，判据与 graph.drc 同源，全模型口径——outputs 收窄下仍报全局）。粒度＝整线向量（总线上逐位差异不分辨，逐位病走 graph.drc）；Memory 只报端口行与配置注（存储内容不吐出，看内容走画布 MemoryView）；Subcircuit 内联走 expand:full。**expr 是 .djs 的第五种投影，回答「这电路算什么」——结构/锥/病/时序各有正主（graph.read/cone/drc/timingShape），别当全图读数用**（caveats 每枪必带）。expand 三档（none/shallow/full，缺省 shallow）；outputs 按输出锥收窄（定点迭代：行 driven∈锥 kept、deps 并入，副作用行随同 cell 保）；表达式回包超 64KB＝TOO_LARGE 拒单带实测字节数（⛔ 截断冒充全表达式）——出路是 outputs 收窄。幂等只读。内核＝shared/graphExpr.ts（桌面镜像＝protocol::graph_expr_reply）。黄金样例 lexicon_seq.djs（12 行）／lexicon_full.djs（43 行）。拒单：expand/outputs 词表外＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, basis:{path:string,bytes:number,parser:string}, expand:'none'|'shallow'|'full', +outputs:string[], +cone:{roots:string[],kept:number,dropped:number}, exprLines:string[], cellMap:{c:string,id:string,type:string,celltype:string|null,label:string|null}[], omissions:{dangling:number,multiDriver:number,undriven:number,unknownPorts:number,unconnectedOut:number}, counts:{cells:number,nets:number,lines:number}, truncated:boolean, caveats:string[]",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_expr,
    },
    DesktopTool {
        // 2026-11-15 R489（设计稿 §5·配套刀②）：属性级回写——整文件覆写（fs.writeTextFile）与
        // 画布手术之间的中间粒度：AI 改单颗 cell 的属性或删行。内核＝shared/circuitsPatch.ts
        // ::patchCellCore，镜像＝protocol::circuits_patch_core；对拍＝circuits_patch_fixture_parity
        // × vitest circuitsPatch.test.ts 同一份 circuitsPatchFixtures.json（26 案成对判据）。
        id: "circuits.patchCell",
        title: "画布属性级回写",
        description: "改单颗器件行：set:{type?,constant?,label?,net?}（值全 string、只改现有字段 ⛔ 造新字段、type 禁 Wire、与 delete 互斥、空串规则 type/constant/net 非空·label 允许清空）或删行 delete:true（连带清 source/target 引用它的连线行——removedWires 如实报）。乐观锁 expectedSha256（失准＝BAD_ARGS 带实测值——改前先读拿指纹）；patch 后文本帽 2MB 超帽 TOO_LARGE（不会截断冒充写盘）。写盘＝write_text_at 同一颗（快照网可回退＋UTF-8 往返闸＋被跳目录拒）；unchanged（set 全键 from==to）＝跳写盘 snapshot:null（防 stringify 重排动盘）。成功后臂层自动跑 bindings.audit 把未录/悬空计数随回执交（bindingsAudit——改 celltype/删绑定宿主可能 stale 表，不会静默留脏表）。病档拒单：坏 JSON/顶层无 cells 数组＝ok:true verdict 支（graph 族读数形）；id 重复/现值非 string/连线行（isLink）＝BAD_REQUEST；查无 id＝NOT_FOUND；嵌图内层行暂不支持 直改。每枪发一张 HITL 卡（契约 requiresApproval——审批拒＝盘原样）。",
        returns: "ok:true, path:string, id:string, action:'patch'|'delete', +changed:Record<string,{from:string,to:string}>, +removedWires:string[], counts:{cellsBefore:number,cellsAfter:number,wiresRemoved:number}, basis:{path:string,bytes:number,parser:string,sha256:string}, unchanged:boolean, snapshot:number|null, bindingsAudit:{unrecorded:number,truncated:boolean}",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_circuits_patch_cell,
    },
    DesktopTool {
        // 2026-11-19 R507（33 号档 §2 A3）：整图编辑——patchCell（单颗属性级）与整文件覆写
        // （fs.writeTextFile）之间的结构粒度：ops 手术批增删器件/连线。内核＝
        // shared/circuitsEdit.ts::editGraphCore，镜像＝protocol::circuits_edit_core；
        // 对拍＝circuits_edit_fixture_parity × vitest circuitsEdit.test.ts 同一份
        // circuitsEditFixtures.json（34 案成对判据，⛔ 拍 nextText——引擎差在案）。
        id: "circuits.editGraph",
        title: "画布整图编辑",
        description: ".djs 顶层 cells 的结构手术批：ops 顺次落刀（addCell 只认 Input/Output/Constant/Clock 四类——组合逻辑门/时序件走 .v 编译链再 copyToSandbox）、removeCell 连带清引用它的连线行（removedWires 如实报）、addWire 口名/方向过 staticPorts/subcircuitPorts 名表（同口重复/自连环拒）、removeWire 按源靶口对找线（歧义多线＝病档拒）。任一 op 拒＝整批拒（⛔ 半截手术——receipt 不出、盘不动）。乐观锁 expectedSha256（失准＝BAD_ARGS 带实测值）；edit 后文本帽 2MB 超帽 TOO_LARGE。写盘＝write_text_at 同一颗（快照网可回退）；改前正文存 .vv/undo-edit/<batchId>/<rel>（单槽台账——新枪顶旧枪），batchId 进回包（circuits.undoEdit 按号盖回）。病档拒单：坏 JSON/顶层无 cells 数组＝ok:true verdict 支；嵌图内层行暂不支持 直动。成功后臂层自动跑 bindings.audit 把未录/悬空计数随回执交（bindingsAudit）。每发一张 HITL 卡（契约 requiresApproval——审批拒＝盘原样）。",
        returns: "ok:true, path:string, action:'edit', ops:{op:string,...}[], counts:{cellsBefore:number,cellsAfter:number,cellsAdded:number,cellsRemoved:number,wiresAdded:number,wiresRemoved:number}, basis:{path:string,bytes:number,parser:string,sha256:string}, batchId:number, snapshot:number, bindingsAudit:{unrecorded:number,truncated:boolean}",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_circuits_edit_graph,
    },
    DesktopTool {
        // 2026-11-19 R507（33 号档 §2 A3）：整图编辑的撤销面——.vv/undo-edit/<batchId>/<rel>
        // 单槽台账消费端（机制同 undo-batch：原子写、新枪顶旧枪、消费即清）。
        id: "circuits.undoEdit",
        title: "撤销画布整图编辑",
        description: "把 circuits.editGraph 的第 batchId 枪盖回去：读 .vv/undo-edit/<batchId>/<rel> 撤销包 → 改前正文原样写回（writeWithSnapshotFs 同一颗——快照网可回退）→ 清整棵台账。只留最近一枪：新枪顶旧枪、消费即清、撤销过的再撤＝NOT_FOUND（stale 判据＝包不在，与号大小无关）。batchId 从 1 起（0/负数/非整数＝BAD_ARGS）；台账空后下一枪归 1。回包 {ok, path, batchId, restored:1}。每发一张 HITL 卡（契约 requiresApproval——审批拒＝包与盘都原样，可重试）。",
        returns: "ok:true, path:string, batchId:number, restored:number, snapshot:number",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: true,
        schema: schema_circuits_undo_edit,
    },
    DesktopTool {
        // 2026-11-07 #13 P3-e（用户拍板 A 路：rquickjs 0.8.1，⛔ 抬 MSRV）：user.* 自建工具机制上桌——
        // 校验族/禁词扫描/沙箱（QuickJS：内存帽＋栈帽＋中断器＝指令计数∨wall 5s 同一颗）/落盘约定的正本＝
        // shared/userTools.ts＋extension/src/userTools.ts，桌面镜像＝user_tools.rs；成对夹具＝
        // shared/userToolsFixtures.json（cargo `user_tools_fixtures_pair` × vitest parity 格同吃）。
        id: "user.installTool",
        title: "装自建分析工具",
        description: "装一颗 user.* 分析工具（ephemeral:true＝只活本进程；缺省＝落盘 .vv/tools/ 工程级——目录即版本史、current 指针、启动装回）：manifest 校验 → 撞内置名册/保留前缀拒 → 脚本禁词扫描 → selfTest 沙箱真跑＋形状判据（不过＝SELFTEST_FAILED 零注册零残留）。同版本重装＝ALREADY_EXISTS（同版同 sha 幂等拒／同号不同内容＝冲突拒）。沙箱＝QuickJS（同步语义：thenable＝USER_TOOL_FAULT；5s 帽＝TOOL_TIMEOUT；输出 >64KB＝TOO_LARGE）。",
        returns: "ok:true, installed:string, version:string, sha256:string, ephemeral:boolean",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: true,
        schema: schema_user_install,
    },
    DesktopTool {
        id: "user.runTool",
        title: "跑自建分析工具",
        description: "跑一颗已装的 user.* 工具：{tool:\"user.<name>\", params?, graphPath?}。params 过 manifest.inputSchema（缺必填/类型不合＝BAD_ARGS 带键名）；graphPath＝要分析的 .djs（臂层预读折图注入 input.graph——⛔ 隐式上下文，要图就显式给）。沙箱同步跑（5s/64KB 帽）。回包 {ok, tool, version, result, basis:{graphPath, graphSha256, scriptSha256}}。幂等只读（perm=read 永久——自建工具没有写面）。",
        returns: "ok:true, tool:string, version:string, result:unknown, basis:{graphPath:string|null,graphSha256:string|null,scriptSha256:string}",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_user_run,
    },
    DesktopTool {
        id: "user.listTools",
        title: "列自建分析工具",
        description: "列当前在册的 user.* 自建工具：name/title/version/versions/installedAt/source/scriptSha256，逐颗带 origin:'user'，回包 scope:'user-registry'。幂等只读（空册＝空数组如实交）。",
        returns: "ok:true, tools:{name:string,title:string,version:string,versions:string[],installedAt:string,source:string,scriptSha256:string,origin:string}[], scope:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_user_list,
    },
    DesktopTool {
        id: "user.rollbackTool",
        title: "回滚自建分析工具（指针动作）",
        description: "把 user.<name> 的 current 指针拨回 to 版（必须在 versions 表内，否则 NOT_FOUND 带在册版本表——不会静默落到随便哪版）。免审批：回到的是人已在安装卡看过的那份（scriptSha256 账上有，USER_TOOLS §4.4）。指针动作零文件改动、幂等。工程级＝改写盘上 current 并把目标版换装进册（跑的即回滚版）；会话级只留当前版⇒to＝当前版＝幂等 ok、其余一律 NOT_FOUND。",
        returns: "ok:true, tool:string, version:string",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_user_rollback,
    },
    DesktopTool {
        id: "user.uninstallTool",
        title: "卸载自建分析工具",
        description: "把 user.<name> 摘掉：工程级＝删 .vv/tools/<name>/ 整目录（.vv/tools 空目录保留，§8.3）＋摘名册行；会话级＝摘内存行。卸载后 user.listTools 无此行、user.runTool 报 NOT_REGISTERED。每发一张 HITL 卡（契约 requiresApproval——审批拒＝盘与册都原样）。未装＝NOT_REGISTERED（幂等拒，hint 指 user.listTools）。",
        returns: "ok:true, removed:string",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: true,
        schema: schema_user_uninstall,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 1/13（写面首颗）。实体＝protocol::circuits_toggle_at——
        // 根表 circuits（契约「名单」＝circuits.list/扩展壳同一份盘账）与桌面自家 roles（画布消费的那本）
        // 一颗动作两本同翻（why 见那颗臂头上）。⚠ 桌面收紧两处在册：只认 .djs＋须在盘上
        // （扩展壳 togglePartRole 两颗都⛔ 拦——它侧松弛；把源码/幻影名写进名单＝垃圾条目）。
        // 三档消费真空在册：这颗没有工程外面（扩展壳也没挂 approvalWhen——uri 内缩工程根）。
        id: "circuits.toggle",
        title: "翻转部件角色",
        description: "名单有=当前电路 → 翻回部件；没有 → 标为电路（显式取消语义）。树/画布联动由宿主订阅完成。⚠ 桌面口径在册：只认在盘上的 .djs（根表 circuits 与本层 roles 两本同翻）；uri 焊死工程内（这颗没有工程外面，三档⛔ 消费）。",
        returns: "isCircuit:boolean",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_circuits_toggle,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 2/13。实体＝protocol::bindings_set_at（扩展壳 setBindingInDir 镜像：
        // part 空值＝删键、非空按层相对化、表缺席＝建一张——删一颗不在场的键也照建，镜像照收）。
        // 桌面收紧一处在册：dir 踩跳目录集当场拒（⛔ 往依赖目录造配置档）。三档真空在册：dir 内缩工程根。
        id: "bindings.set",
        title: "写绑定",
        description: "直写某目录层 `.verilogviz.json` 的一条绑定（part=null＝删该键）；值按层目录相对化落盘。手编内容珍贵的语义与 UI 同源。⚠ 桌面口径在册：dir 焊死工程内＋踩跳目录集当场拒（这颗没有工程外面，三档⛔ 消费）。",
        returns: "ok:true, dir:string, file:string",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_bindings_set,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 3/13。实体＝bindings_complete_tool（扫描＝instance_hits_full 与 audit 同尺；
        // 落表＝protocol::complete_from_hits_at＝扩展壳 completeFromHits 镜像：已录⛔ 覆写按各宿主自身目录链查、
        // 零张＝零写、交回串根相对形状）。三档真空在册：doc 内缩工程根（扩展壳也没挂 approvalWhen）。
        id: "bindings.complete",
        title: "写全绑定",
        description: "audit+一键写全：把自动命中且未录入的实例按「顶层同源=裸键/深层=前缀」策略落文档目录表；已录入的不会被覆写。⚠ 桌面口径在册：扫描与 bindings.audit 同一把尺（instance_hits_full），doc 焊死工程内（这颗没有工程外面，三档⛔ 消费）。",
        returns: "written:string[], hits:number",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_bindings_complete,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 4/13。实体＝compile_complete_bindings_tool——与 bindings.complete 同一组装，
        // 差两颗：hits 预取支（空数组＝照扫）＋truncated/unexpanded 回包（truncated＝布尔＝unexpanded>0，R196 同名异型在册）。
        // 三档真空在册：doc 内缩工程根（扩展壳也没挂 approvalWhen）。
        id: "compile.completeBindings",
        title: "批量落绑定（写全配置）",
        description: "L6：与画布提示条「写全配置」同一颗内核（collectInstanceHits 现扫该文档各层未录入实例 → completeFromHits 把现解析按层目录落表；已录条目一颗不碰、值按层相对）。可带 hits（compile.auditBindings 的产出原样回喂＝精控重放；空数组＝照扫）。返回 {doc, scanned, written, truncated, unexpanded}（truncated＝预算耗尽只写了一半，回包不说谎——；unexpanded＝还剩几颗宿主没展开）。广播 bindingsChanged 让活画布即时销账。⚠ 桌面口径在册：doc 焊死工程内（这颗没有工程外面，三档⛔ 消费）。",
        returns: "doc:string, scanned:number, written:number, truncated:boolean, unexpanded:number",
        perm: "config-write",
        side_effects: "config-write",
        requires_approval: false,
        schema: schema_compile_complete_bindings,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 5/13（写面首颗有工程外面的）。实体＝fs_rename_tool：
        // 扩展壳 renameEntry 镜像（同目录改名＋全表层随迁：文件 migrate_file_ref／目录 migrate_prefix＋桌面自家
        // roles 跟键）。**三档真消费**：uri 可指工程外（ask 三选一卡／auto 破坏性警示卡／full 直放只记审计）；
        // 灾难级目标 full 以外当场 BAD_ARGS。⚠ 在册分岔：工程外目标不跑绑定随迁（层表是工程内的账，
        // 扩展壳那支也只盖得住根表 '../' 形引用窄面）；回包工程外带 outsideProject（审计 note＋全窗 info 同枪）。
        id: "fs.rename",
        title: "重命名",
        description: "重命名文件或目录；绑定值/`宿主::`前缀键/根表 circuits 随迁（G1）。输入经单段消毒（`../` 无法逃出工作区）。名字无效/与现名相同/目标被占用 ⇒ 报错（不会静默 ok:false）。⚠ 桌面口径在册：工程外目标走权限三档（ask/auto/full＋灾难级黑名单）；工程外不跑绑定随迁（层表是工程内的账）。",
        returns: "ok:true, uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_rename,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 6/13。实体＝fs_move_tool：扩展壳 moveToFile 镜像——(n) 去重／自环拒／
        // 原地 no-op／随迁（两颗都内才跑）。三档真消费：src 与 destDir 各自分域，任一颗在外＝闸收
        // （auto 档破坏性＝二值警示卡）；原地 no-op 那支 outsideProject 照标（扩展壳 outsideMark 同位）。
        id: "fs.move",
        title: "移动",
        description: "移动文件/目录到目标目录；(n) 去重、自环拒、原地 no-op；绑定记录随迁（G1）。⚠ 桌面口径在册：工程外目标走权限三档；任一颗在外 ⇒ 不跑绑定随迁（层表是工程内的账），回包带 outsideProject。",
        returns: "uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_move,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 7/13。实体＝fs_delete_tool。⚠ 在册分岔三处：①桌面永久删（Rust 无回收站
        // API——快照网就是回退网）；②工程外目标⛔ 留版（snapshots.rs①那颗⛔ 是这颗工程的账）；③降级卡的
        // 原因串是桌面自产的措辞（扩展壳那颗 collectDeleteSnapshot 的文案是它的实现细节，语义同＝"快照不可用仍要删需点头"）。
        id: "fs.delete",
        title: "删除",
        description: "删除文件/目录；指向被删内容的绑定/电路名单随清（G1 双路）。工程内免逐次弹窗——前提是删除前已打快照（.vv/snapshots 留版）；快照不可用（读不动/超帽）降级为仍需确认。工程外走三档（ask 弹授权／auto 逐枪点头／full 免问），回包 snapshot=留版槽号。⚠ 桌面口径在册：永久删＋快照兜底（无回收站 API）；工程外目标不留版。",
        returns: "ok:true, snapshot:number|null, snapshotDegraded?:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_delete,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 8/13。实体＝fs_duplicate_file_tool：duplicateFile 镜像（同目录 (n) 去重拷；
        // 副本角色不随＝roles ⛔ 跟拷）。非破坏颗：auto 档直做不弹。⚠ 在册分岔：桌面层表/roles 是工程内的账——
        // 工程外副本不写任何表（扩展壳会在工程外落一颗 .verilogviz.json 的那支窄面⛔ 跟）。
        id: "fs.duplicateFile",
        title: "创建文件副本",
        description: "同目录 (n) 序号复制；副本角色不随（默认 circuit）。⚠ 桌面口径在册：工程外目标走权限三档（这颗非破坏＝auto 档直做）；工程外副本不写层表/roles（工程内的账⛔ 落在工程外）。",
        returns: "ok:true, uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_duplicate_file,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 9/13。实体＝fs_duplicate_folder_tool：duplicateFolder 镜像（`x 副本 (n)`
        // 去重递归拷；副本含 .djs ⇒ ensure_dir_meta 缺席才建表 ⛔ 覆盖手编）。非破坏颗：auto 档直做不弹。
        // ⚠ 在册分岔：层表是工程内的账——工程外副本⛔ 落表（扩展壳那支工程外建表窄面⛔ 跟）；roles 不跟拷。
        id: "fs.duplicateFolder",
        title: "复制文件夹",
        description: "递归复制 `x`→`x 副本 (n)`；副本含 .djs 时自动配绑定表（缺席才建，不会覆盖）。⚠ 桌面口径在册：工程外目标走权限三档（这颗非破坏＝auto 档直做）；工程外副本不落层表（工程内的账⛔ 落在工程外）；副本角色不随。",
        returns: "ok:true, uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_duplicate_folder,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 10/13。实体＝fs_create_file_tool：createVerilogFile/createSandboxFile 镜像
        // （消毒/自动补后缀/(n) 去重/子目录一并建/最小模板逐字/沙盒支 ensureDirMeta＋双推送）。回包脸 {uri}——
        // 契约⛔ ok 键（⛔ 顺手补一颗＝两壳两张脸）。⚠ 在册：kind 枚举外值与正本同形＝静默走 verilog 支；
        // 工程外落点⛔ 落层表（仅工程内）；dir 缺席＝工程根。
        id: "fs.createFile",
        title: "新建文件",
        description: "kind=verilog：最小可编译模板；kind=sandbox：空画布 {\"cells\":[]} 并落「目录有部件就有表」。编辑器打开归调用方。⚠ 桌面口径在册：dir 工程外走权限三档（非破坏＝auto 直做）；工程外落点不落层表。",
        returns: "uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_create_file,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 11/13。实体＝fs_create_folder_tool：createFolder 镜像（段级消毒＋
        // create_dir_all 幂等递归建）。回包脸 {uri}（契约⛔ ok 键）。⚠ 在册：文件占名＝HANDLER_ERROR
        // （create_dir_all 撞上文件的原话，⛔ 发明 BAD_REQUEST）；dir 缺席＝工程根。
        id: "fs.createFolder",
        title: "新建文件夹",
        description: "段级消毒（`..` 逃逸死掉）+递归建目录（可含子路径）。⚠ 桌面口径在册：dir 工程外走权限三档（非破坏＝auto 直做）。",
        returns: "uri:string",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_create_folder,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 12/13。实体＝fs_import_tool：importFromUris 镜像（域过滤缺省 v/sv/djs＋
        // (n) 去重＋.djs 落表＋written 非空推 bindingsChanged）。只判 destDir（破坏性，auto 档逐枪点头）——
        // sources 天然在工程外＝这颗工具的语义本身（⛔ 过闸）。⚠ 在册：⛔ 跳目录闸（正本 importFromUris 无此查，
        // 落 node_modules 两壳同形放行）；destDir 不在盘上＝拷失败折 HANDLER_ERROR（⛔ 发明 NOT_FOUND）；
        // exts 的 csv 容错支在类型闸后是死路（schema 只收 array，两壳同拒）。
        id: "fs.import",
        title: "导入文件",
        description: "把给定的外部文件复制进目标目录：域过滤（exts）+ (n) 去重 + `.djs` 落表。文件选择对话框在调用方（agent 直接给 sources）。⚠ 桌面口径在册：destDir 工程外走权限三档（破坏性＝auto 档逐枪点头）；工程外落点不落层表。",
        returns: "written:string[], skipped:number",
        perm: "file-write",
        side_effects: "file-write",
        requires_approval: false,
        schema: schema_fs_import,
    },
    DesktopTool {
        // R496（升面批 1/2）：ui→mcp 升面——扩展壳 toolsFs 早有 handler，桌面臂本批补齐。
        // 实体＝fs_copy_path_tool：arg_uri_rel 折根相对 → 绝对形进系统剪贴板 → 回包 path＝正斜杠绝对形。
        // ⚠ 在册：无在场预检（两壳同脸——copyPath 要的是路径不是档）；工程外 uri＝BAD_ARGS（在册分岔：
        // 扩展壳 argUri 放行工程外）；剪贴板被占/非 Windows＝HANDLER_ERROR/UNSUPPORTED（桌面真话）。
        id: "fs.copyPath",
        title: "复制路径",
        description: "把工程内一颗文件/目录的绝对路径写进系统剪贴板（幂等；剪贴板是全局单例＝整串换写）。⚠ 桌面口径在册：uri 必须落在工程根以内（根相对或 fsPath/file: uri）；无在场预检——路径照交，档在不在是另一件事。",
        returns: "path:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_fs_copy_path,
    },
    DesktopTool {
        // R496（升面批 2/2）：ui→mcp 升面——同上。实体＝fs_reveal_in_os_tool：
        // protocol::reveal_in_os_mcp（同一颗 reveal_path_at 臂）。
        // ⚠ 在册：在场预检 NOT_FOUND（分岔：扩展壳 revealFileInOS 不预检——桌面加查＝agent 拿真话）；
        // 工程外 uri＝BAD_ARGS（同上）；回包剥 path 回显只交 {ok:true}（契约 returns／两壳同形）。
        id: "fs.revealInOS",
        title: "在磁盘显示",
        description: "在系统文件管理器里把工程内这一颗亮出来（选中高亮；幂等）。⚠ 桌面口径在册：uri 必须落在工程根以内；查无＝NOT_FOUND 真话（不拿旧账顶上去）。",
        returns: "ok:true",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_fs_reveal_in_os,
    },
    DesktopTool {
        // 2026-11-04 §2.3 第二梯队 13/13（收尾颗）。实体＝compile_and_show_tool：与命令面板/编辑器标题
        // 按钮同颗执行体的桌面等价——推 SPA 开编译画布（ideOpen push → ideBus → IdeShell 换格，画布首帧
        // 自动编译）。⚠ 在册两条：① 缺 path＝BAD_ARGS 诚实拒（桌面读不到活动编辑器，via:'activeEditor'
        // 支在这具壳没有对应物，⛔ 猜一颗）；② 后缀/在场/跳目录**不预检**（正本只走 relOrBadArgs，编译错误
        // 归画布报——桌面加闸＝又造两壳两张脸）。幂等（重推覆盖）。
        id: "compile.compileAndShow",
        title: "编译并查看电路",
        description: "把一颗编译域源码（根相对 .v/.sv/.vh）送进画布格并触发画布异步编译（重推覆盖；后台换图，不抢用户当前焦点）。⚠ 桌面口径在册：path 必填——缺省＝活动编辑器那支在桌面壳没有对应物（BAD_ARGS 诚实拒）；后缀/在场不预检。⚠ path 若含连续同名目录（如 microcomputer/microcomputer/microcpu.v），很可能是 dir 与 name 重复拼接出的空壳，先核对父级同名档。⚠ R456 语义说清：本工具只发 ideOpen push，编译在 webview 里由画布自行执行，回包⛔ 含编译结果或错误（两壳同形）；要看诊断请用 project.doctor / compile.closure / 输出通道，别把 {via:'path'} 当成编译成功，也别对用户宣称“编译成功”。",
        returns: "via:'path'",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_compile_and_show,
    },
    DesktopTool {
        // R502 A1：画布仿真控制族（六颗，sim.* 域开户）＋沙盒观察三颗。实体＝sim_push_tool（同芯校验）＋
        // canvas_ack 等待表（回程路）：push canvasCmd → 画布执行 → canvasAck 按 id 回执，
        // 5000ms 帽 TOOL_TIMEOUT。perm/sideEffects 均 process（驱动活画布、⛔ 落盘）、
        // requiresApproval false（画布动作人眼可见；拒/超时两兜底诚实）。能力矩阵：
        // 编译画布（CanvasApp）＝toggle/step/speed/wave/inputs 真接、reset 无（只读渲染）；
        // 沙盒画布（SandboxCanvas）＝toggle/step/reset/speed/wave/inputs 真接；
        // snapshot/setInputs/readWave 沙盒独有，宿主固定点名 sandbox。
        // 缺的那格回 ok:false 诚实拒（UNSUPPORTED，reason 透传）。
        id: "sim.toggle",
        title: "切换仿真运行/暂停",
        description: "把活画布的仿真在运行/暂停之间切换（编译与沙盒两画布都接；幂等性：状态翻转，两次＝回原态）。缺省广播两类画布——都开着就都执行（第一发回执先到者为准・回执 payload.canvas＝具名）；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_canvas,
    },
    DesktopTool {
        id: "sim.step",
        title: "仿真单步",
        description: "活画布的仿真推进一步（暂停时逐拍看传播；编译与沙盒两画布都接）。缺省广播两类画布——都开着就都执行（第一发回执先到者为准・回执 payload.canvas＝具名）；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_canvas,
    },
    DesktopTool {
        id: "sim.reset",
        title: "复位仿真",
        description: "把活画布的仿真复位到初始态（幂等：重复复位＝同一初始态）。⚠ 能力矩阵：只有沙盒画布接（编译画布只读渲染无复位）——显式 canvas=compile＝ok:false 诚实拒（UNSUPPORTED）。缺省只投沙盒；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_reset_canvas,
    },
    DesktopTool {
        id: "sim.speed",
        title: "设定仿真节拍",
        description: "设定活画布的仿真节拍（毫秒/拍，1..2000 含端点；幂等——同值重复设定同态）。⚠ 编译画布只收 1..2000 的节拍数（越界＝BAD_ARGS）；沙盒画布写进 sandboxSettings（落配置）。缺省广播两类画布；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_speed,
    },
    DesktopTool {
        id: "sim.wave",
        title: "切换波形面板",
        description: "把活画布的波形面板在开/关之间切换（翻转，两次＝回原态；编译/沙盒两种画布都接）。缺省广播；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_canvas,
    },
    DesktopTool {
        id: "sim.inputs",
        title: "切换输入面板",
        description: "把活画布的输入面板在开/关之间切换（翻转，两次＝回原态；编译/沙盒两种画布都接）。⚠ 这是界面开关，不返回输入清单；要读当前沙盒输入（id/label/value）请用 sim.snapshot。缺省广播；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。",
        returns: "ok:true, payload:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_canvas,
    },
    DesktopTool {
        id: "sim.snapshot",
        title: "沙盒仿真快照",
        description: "读当前沙盒电路的仿真状态快照（running/paused/speedMs/inputs/outputs/nets），不推进时钟。inputs 每项含 id/label/value；sim.setInputs 优先用 id，也接受唯一 label。path 必须是当前打开的沙盒 .djs（根相对）；不一致＝BAD_ARGS。沙盒独有：编译画布诚实拒。",
        returns: "running:bool, paused:bool, speedMs:number, inputs:array, outputs:array, nets:array",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_observation,
    },
    DesktopTool {
        id: "sim.setInputs",
        title: "设定沙盒仿真输入",
        description: "把沙盒电路的输入引脚设成给定取值（整批校验后一次更新）。inputs 的键优先用 sim.snapshot 返回的 inputs[].id，也接受唯一 label；单位端口收 0/1，多位端口（bits>1，如 NumEntry）另收 0..2^bits-1 的整数或等长 01 位串；未知、重名或非法取值＝整批拒绝。path 必须是当前打开的沙盒 .djs（根相对，没开先 host.openDoc）。返回 updated 与当前 inputs。沙盒独有。",
        returns: "updated:array, inputs:array",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_set_inputs,
    },
    DesktopTool {
        id: "sim.readWave",
        title: "读沙盒仿真波形",
        description: "读当前沙盒电路的波形通道与最新采样（channels/sample），不推进时钟。path 必须是当前打开的沙盒 .djs（根相对）；不一致＝BAD_ARGS。沙盒独有：编译画布诚实拒。",
        returns: "channels:array, sample:object",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_sim_observation,
    },
];

/// sim.* 工具 id → 画布指令名（`canvasCommands.ts::CanvasCommand` 枚举——两壳同一张词表；
/// unreachable 有外层 or-list 把门：控制六颗＋观察三颗之外的名字进不了这颗函数）。
fn sim_canvas_cmd(tool: &str) -> &'static str {
    match tool {
        "sim.toggle" => "simToggle",
        "sim.step" => "simStep",
        "sim.reset" => "simReset",
        "sim.speed" => "simSpeed",
        "sim.wave" => "simWave",
        "sim.inputs" => "simInputs",
        "sim.snapshot" => "simSnapshot",
        "sim.setInputs" => "simSetInputs",
        "sim.readWave" => "simReadWave",
        _ => unreachable!("sim_canvas_cmd 只接 sim.* 控制六颗＋观察三颗（外层 or-list 把门）"),
    }
}

/// R502 A1：sim.* 六颗的同芯校验＋投递＋回执等待——两壳同臂（扩展壳 `toolsDomain.ts` 的
/// handler 同判据：canvas 枚举＋ms 1..2000＋BAD_ARGS 两句同文）。`push`＝宿主侧投递件
/// （桌面＝emit canvasCmd；台架＝noop 记录）。回程路：先 `canvas_ack::register`（⚠ push
/// **之前**——回执比注册先到＝永远等不到）→ push → `CanvasWait::wait` 吃
/// `CANVAS_ACK_TIMEOUT_MS` 帽：ok:true 回 `{ok:true, payload}`；ok:false＝UNSUPPORTED
/// （画布诚实拒，reason 透传）；到帽没等到＝TOOL_TIMEOUT（⛔ 永久挂骗调用方）。
fn sim_push_tool(
    tool: &str,
    args: &Value,
    push: &dyn Fn(&str, &Value),
) -> Result<(Value, bool), String> {
    let mut effective = args.clone();
    if tool == "sim.reset" && args.get("canvas").is_none() {
        if let Some(obj) = effective.as_object_mut() {
            obj.insert("canvas".to_string(), json!("sandbox"));
        }
    }
    // ① canvas 点名枚举（reset 缺省＝只投沙盒；其余五颗缺省＝两画布广播；类型闸只判 string——枚举在这里收口）。
    if let Some(c) = effective.get("canvas") {
        if !matches!(c.as_str(), Some("compile") | Some("sandbox")) {
            return Err(errf(
                "BAD_ARGS",
                format!("{tool} 只认 compile/sandbox：{c}"),
            ));
        }
    }
    // ② sim.speed 的 ms 范围（必填/类型由通用闸把门——这里只收范围，与扩展壳 handler 同芯）。
    if tool == "sim.speed" {
        let ok = matches!(args.get("ms").and_then(|v| v.as_f64()),
            Some(m) if m.fract() == 0.0 && (1.0..=2000.0).contains(&m));
        if !ok {
            return Err(errf(
                "BAD_ARGS",
                format!(
                    "{tool} 只收 1..2000 的数字（毫秒，含端点）：{}",
                    args.get("ms").cloned().unwrap_or(Value::Null)
                ),
            ));
        }
    }
    // ③ 投递＋等回执（id＝审计那一行的 traceId——回执配不上时 agent 还能去账上对）。
    let id = crate::audit::trace_id();
    let wait = crate::canvas_ack::register(&id);
    push(&id, &effective);
    match wait.wait() {
        Some(ack) if ack.get("ok") == Some(&json!(true)) => {
            let payload = ack.get("payload").cloned().unwrap_or(json!({}));
            Ok((json!({ "ok": true, "payload": payload }), false))
        }
        // 画布诚实拒（能力矩阵缺的那格）：reason 透传，⛔ 编一颗"不支持"了事。
        Some(ack) => {
            let reason = ack
                .pointer("/payload/reason")
                .and_then(|v| v.as_str())
                .unwrap_or("画布没说原因")
                .to_string();
            let message = ack
                .pointer("/payload/message")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or(&reason)
                .to_string();
            match reason.as_str() {
                "sandbox-doc-mismatch" => Err(errf("BAD_ARGS", format!("{tool}：{message}"))),
                "sandbox-observation-failed" => {
                    Err(errf("HANDLER_ERROR", format!("{tool}：{message}")))
                }
                _ => Err(errf(
                    "UNSUPPORTED",
                    format!("{tool} 画布拒了这一发：{reason}"),
                )),
            }
        }
        None => Err(errf(
            "TOOL_TIMEOUT",
            format!(
                "{tool} 发出后 {}ms 内没等到画布回执（画布没开/不在点名那类？）",
                crate::canvas_ack::CANVAS_ACK_TIMEOUT_MS
            ),
        )),
    }
}

/// 沙盒观察三颗（snapshot/setInputs/readWave）：path 过 api_rel（⇔ 扩展壳 sanitizeRel），
/// 宿主固定点名 sandbox，回执 payload 必须是对象；否则「命令送达」不能冒充「观察结果」。
fn sim_observation_tool(
    tool: &str,
    args: &Value,
    push: &dyn Fn(&str, &Value),
) -> Result<(Value, bool), String> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    let path = crate::protocol::api_rel(raw)?;
    let mut forced = args.clone();
    if let Some(obj) = forced.as_object_mut() {
        obj.insert("path".to_string(), json!(path));
        obj.insert("canvas".to_string(), json!("sandbox"));
    }
    let (v, outside) = sim_push_tool(tool, &forced, &|id, a| push(id, a))?;
    let payload = v.get("payload").cloned().unwrap_or(Value::Null);
    if !payload.is_object() {
        return Err(errf(
            "HANDLER_ERROR",
            format!("{tool}：沙盒画布没交回观察结果"),
        ));
    }
    Ok((payload, outside))
}

#[cfg(test)]
mod sim_observation_tests {
    use super::*;

    fn ack(id: &str, ok: bool, payload: Value) {
        let _ = crate::canvas_ack::deliver(
            &json!({ "vvh": "res", "op": "canvasAck", "id": id, "ok": ok, "payload": payload }),
        );
    }

    #[test]
    fn observation_cmd_names_match_canvas_roster() {
        assert_eq!(sim_canvas_cmd("sim.snapshot"), "simSnapshot");
        assert_eq!(sim_canvas_cmd("sim.setInputs"), "simSetInputs");
        assert_eq!(sim_canvas_cmd("sim.readWave"), "simReadWave");
    }

    #[test]
    fn observation_forces_sandbox_and_normalizes_path() {
        let seen = std::cell::RefCell::new(None);
        let push = |id: &str, a: &Value| {
            *seen.borrow_mut() = Some(a.clone());
            ack(id, true, json!({ "running": false, "paused": true }));
        };
        let (v, outside) =
            sim_observation_tool("sim.snapshot", &json!({ "path": "demo\\mini.djs" }), &push)
                .unwrap();
        assert_eq!(v, json!({ "running": false, "paused": true }));
        assert!(!outside);
        let a = seen.borrow().clone().unwrap();
        assert_eq!(a.get("canvas").and_then(|x| x.as_str()), Some("sandbox"));
        assert_eq!(
            a.get("path").and_then(|x| x.as_str()),
            Some("demo/mini.djs")
        );
    }

    #[test]
    fn reset_defaults_to_sandbox_while_other_controls_keep_broadcast() {
        for (tool, expected) in [("sim.reset", Some("sandbox")), ("sim.step", None)] {
            let seen = std::cell::RefCell::new(None);
            let push = |id: &str, a: &Value| {
                *seen.borrow_mut() = Some(a.clone());
                ack(id, true, json!({}));
            };
            sim_push_tool(tool, &json!({}), &push).unwrap();
            let sent = seen.borrow().clone().unwrap();
            assert_eq!(
                sent.get("canvas").and_then(|x| x.as_str()),
                expected,
                "{tool} 的缺省投递靶"
            );
        }
    }

    #[test]
    fn reset_preserves_explicit_compile_sandbox_and_null_semantics() {
        let seen = std::cell::RefCell::new(None);
        let push = |id: &str, a: &Value| {
            *seen.borrow_mut() = Some(a.clone());
            ack(
                id,
                false,
                json!({ "reason": "unsupported on compile canvas" }),
            );
        };
        let err = sim_push_tool("sim.reset", &json!({ "canvas": "compile" }), &push).unwrap_err();
        assert!(err.contains("UNSUPPORTED"), "{err}");
        assert_eq!(seen.borrow().as_ref().unwrap()["canvas"], json!("compile"));

        let sandbox = |id: &str, _: &Value| ack(id, true, json!({}));
        sim_push_tool("sim.reset", &json!({ "canvas": "sandbox" }), &sandbox).unwrap();

        for canvas in [Value::Null, json!("bogus")] {
            *seen.borrow_mut() = None;
            let err = sim_push_tool("sim.reset", &json!({ "canvas": canvas }), &push).unwrap_err();
            assert!(err.contains("BAD_ARGS"), "{err}");
            assert!(
                seen.borrow().is_none(),
                "显式 null/词表外值必须在投递前拒绝"
            );
        }
    }

    #[test]
    fn observation_rejects_traversal_before_push() {
        let err = sim_observation_tool(
            "sim.readWave",
            &json!({ "path": "../escape.djs" }),
            &|_, _| {},
        )
        .unwrap_err();
        assert!(err.contains("BAD_ARGS"), "{err}");
    }

    #[test]
    fn observation_maps_doc_mismatch_to_bad_args() {
        let push = |id: &str, _: &Value| {
            ack(
                id,
                false,
                json!({ "reason": "sandbox-doc-mismatch", "message": "target differs" }),
            )
        };
        let err = sim_observation_tool("sim.snapshot", &json!({ "path": "demo/mini.djs" }), &push)
            .unwrap_err();
        assert!(err.contains("BAD_ARGS"), "{err}");
    }

    #[test]
    fn observation_maps_failure_to_handler_error() {
        let push = |id: &str, _: &Value| {
            ack(
                id,
                false,
                json!({ "reason": "sandbox-observation-failed", "message": "unknown pin" }),
            )
        };
        let err = sim_observation_tool(
            "sim.setInputs",
            &json!({ "path": "demo/mini.djs", "inputs": { "a": 1 } }),
            &push,
        )
        .unwrap_err();
        assert!(err.contains("HANDLER_ERROR"), "{err}");
    }

    #[test]
    fn observation_requires_object_payload() {
        let push = |id: &str, _: &Value| ack(id, true, json!([]));
        let err = sim_observation_tool("sim.readWave", &json!({ "path": "demo/mini.djs" }), &push)
            .unwrap_err();
        assert!(err.contains("HANDLER_ERROR"), "{err}");
    }
}

/// `host.copyToSandbox` 的 MCP 无 files 模式：让当前编译画布收集主图/全部子部件，再经既有
/// `host.copyToSandbox({files})` RPC 真落盘。这里只负责投递与回执折叠，⛔ 另造写盘实现。
/// 回执必须含非空 `written:string[]`；否则「命令送达」不能冒充「落盘成功」。
fn compile_copy_to_sandbox_tool(push: &dyn Fn(&str)) -> Result<(Value, bool), String> {
    let id = crate::audit::trace_id();
    let wait = crate::canvas_ack::register(&id);
    push(&id);
    match wait.wait_long() {
        Some(ack) if ack.get("ok") == Some(&json!(true)) => {
            let written = ack
                .pointer("/payload/written")
                .cloned()
                .unwrap_or(Value::Null);
            let valid = written
                .as_array()
                .map(|paths| {
                    !paths.is_empty()
                        && paths
                            .iter()
                            .all(|p| p.as_str().map(|s| !s.is_empty()).unwrap_or(false))
                })
                .unwrap_or(false);
            if !valid {
                return Err(errf(
                    "HANDLER_ERROR",
                    "host.copyToSandbox 画布回执缺少非空 written:string[]（未把投递当落盘）",
                ));
            }
            Ok((written, false))
        }
        Some(ack) => {
            let reason = ack
                .pointer("/payload/reason")
                .and_then(|v| v.as_str())
                .unwrap_or("画布没说原因");
            let message = ack
                .pointer("/payload/message")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or(reason);
            match reason {
                "no-compiled-circuit" => {
                    Err(errf("NOT_FOUND", format!("host.copyToSandbox：{message}")))
                }
                "copy-failed" => Err(errf(
                    "HANDLER_ERROR",
                    format!("host.copyToSandbox：{message}"),
                )),
                _ => Err(errf(
                    "UNSUPPORTED",
                    format!("host.copyToSandbox 画布拒了这一发：{message}"),
                )),
            }
        }
        None => Err(errf(
            "TOOL_TIMEOUT",
            format!(
                "host.copyToSandbox 发出后 {}ms 内没等到画布回执（编译画布没开？）",
                crate::canvas_ack::COPY_ACK_TIMEOUT_MS
            ),
        )),
    }
}

/// 桥的宿主面（R163-C）：审批要上屏（emit）、写面要落真实现（protocol 那几颗）——
/// 两件都只有带着 AppHandle 的生产壳做得了；测试传 FakeHost（预置答案＋只量 write_text_at 真盘）。
pub trait BridgeHost {
    /// requiresApproval 的颗先问人：true＝允许，false＝拒绝/超时（fail-closed）。
    /// R224：递上去的是**事实**（`approval::facts_for`），不是句子——句子由浮卡的 `t()` 说（#143）。
    /// R491 §8.4-3：`diff`＝写前 diff 预览载荷（`write_diff_preview` 四态；非写颗 None）——
    /// 走事件体独立键上卡（⛔ 进 facts：facts＝纯函数实参折叠，盘上旧文进不去）。
    fn approval(&mut self, tool: &str, facts: &Value, diff: Option<&Value>) -> bool;
    /// 写面五颗的实体分发（读面三颗⛔ 过这颗——handle_line 直调 root 函数）。
    /// 回包那颗 `bool`（§2.3 第二梯队）＝**这一枪的放行里有工程外卡被点过头**（outside_gate 三选一/警示卡）——
    /// 审计 verdict 归 `approved` 的唯一新增来路（扩展壳 executeTool 同判据：弹窗批过的枪账上就是 approved）；
    /// 静态卡（requiresApproval）的账照旧由那维自己说，⛔ 与这颗混。
    fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String>;
    /// 宿主隐式态读面（sys.getStatus／sys.ctxSnapshot 的 openDocs/activeSandboxDoc 正本）：
    /// 当前画布文档的根相对名（桌面单文档壳＝`AppState.open_doc` 一颗槽）。台架宿主⛔ 有窗 ⇒ 显式 None。
    fn current_doc(&self) -> Option<String>;
    /// R441／#205：工作台上下文读面（sys.ctxSnapshot 的 activeEditor/lastTextUri/visibleTabs 正本）：
    /// 进程级槽的最新一次上行推送（`reportWorkbenchContext` 臂写的——webview 随 dockview 事件防抖推）。
    /// 默认 None＝台架/boot 窗/重载窗 ⛔ 有工作台（那三面对「没有工作台」照旧交诚实值）。
    fn workbench_ctx(&self) -> Option<Value> {
        None
    }
    /// F2（P2-1·设计稿 §4.1）：MCP 调用上屏——每枪一对 agent 事件（tool_use＝invoke／shell＝回执摘要）。
    /// 形状＝共享前端词表在册的那两颗（agentHost.ts 的 AgentEvent——⛔ 自造新词）；sessionId 恒空串
    /// （MCP 枪不属于任何聊天 session；AIPanel 的全局订阅吃得到，run 流的 sid 过滤与这条互不干扰）。
    /// 默认空＝台架宿主不背窗；生产宿主（TauriHost）覆写＝emit vvh-message。只做加法：不认识这两颗型的
    /// 老前端照 default 分支静默忽略。
    fn note_tool_event(&mut self, _event: Value) {}
    /// R585（A 方案·用户拍板）：门面写（`fs.writeTextFile`／`fs.appendTextFile`／`host.restoreSnapshot`）
    /// 落成功后把**写前**算好的 diff 递给窗口（`vvh-message` 的 `op:'writeReview'`）——面板里那张
    /// 已存在的工具卡据此长出逐块审阅面（⛔ 另起一张卡）。默认空＝台架宿主不背窗（同 `note_tool_event`
    /// 那颗口径）；生产 TauriHost 覆写＝emit。只做加法：不认识这颗 op 的老前端照旧静默忽略。
    fn push_write_review(&mut self, _event: Value) {}
    /// 本机信任域②：这颗连接对面的调用方脸（管道客户端 pid＋进程名）——审批卡 `caller` 键的正本。
    /// 台架默认 None＝卡上⛔ 编一行（⛔ 给台架枪编身份）。审计 note 尾那半仍欠（#211：两壳 noteBits
    /// 要同位同串，单边加＝同一颗事实在两份账里长两个样）。
    fn caller_face(&self) -> Option<&str> {
        None
    }
    /// 生产侧连接出生时由 serve_conn 现读现塞（GetNamedPipeClientProcessId）；台架用槽预置。
    fn set_caller_face(&mut self, _face: &str) {}
    /// 完全访问同意只给本窗私有实例管；根管/台架默认 false，外部 MCP 客户端不能借面板选择绕过审批。
    fn agent_full_access(&self) -> bool {
        false
    }
    /// 接客前标出私有实例管；默认 no-op＝测试宿主可按需显式开启。
    fn set_instance_pipe(&mut self, _instance: bool) {}
    /// R504（#193·A4 导航批）：`host.openDoc` 的效应半（登记当前文档＋读盘推 init）。
    /// 生产 TauriHost 覆写＝`protocol::open_doc_effect`（emit 走真窗）；默认 Ok＝台架宿主
    /// 不背窗，校验半（open_doc_rel_of）的拒单形状照真打，效应归真机点验。
    fn open_doc(&mut self, _rel: &str) -> Result<(), String> {
        Ok(())
    }
}

/// `fs.writeTextFile` 的写面臂（R305／#197 从 TauriHost 抽成自由函数——失败面尺的台架宿主
/// （`FacesHost`）与生产宿主同吃这一条臂，⛔ 在台架里养出第二套拒单：NOT_FOUND／TOO_LARGE
/// 那两案量到的必须是生产那条路（root_rel_of→write_text_at→uri_form＋外层 err_code/hint_for fold）。
fn write_text_tool(root: &Path, args: &Value) -> Result<Value, String> {
    let raw = args.get("uri").and_then(|v| v.as_str()).unwrap_or("");
    let rel = root_rel_of(root, raw, "fs.writeTextFile")?;
    let content = args
        .get("content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| errf("BAD_ARGS", "fs.writeTextFile 的 content 不是字符串"))?;
    // R301／#193：`write_text_at` 是 rpc 面 `host.writeTextFile` 那颗本体，交回的是根相对的 `path`；
    // 而 mcp 面这张牌与契约都写着 `uri`（扩展壳同面交 `uriOut`＝fsPath 斜杠形）。
    // 旧形状把 rpc 面的名字与口径原样递给 agent ⇒ 同一颗 mcp 工具在两壳两种落点话（牌⛔ 说、尺⛔ 量）。
    Ok(uri_form(
        root,
        crate::protocol::write_text_at(
            root,
            &rel,
            content,
            args.get("overwrite")
                .and_then(|v| v.as_bool())
                .unwrap_or(false),
            "fs.writeTextFile",
        )?,
    ))
}

/// R491 §8.4-3（AGENT_PRODUCT_GAP G10）：diff 预览的**单侧帽**（字节）——与前端 DiffReviewCard 的
/// 200KB 守卫同数：超帽的 diff 不内嵌进审批事件（事件体膨胀＋卡面滚不完），交 `capped` 旗换诚实注。
const WRITE_DIFF_CAP: usize = 200 * 1024;

/// R491 §8.4-3（AGENT_PRODUCT_GAP G10）／R494（R491 §7 遗）：写前审批的 diff 预览载荷——
/// fs.writeTextFile（覆写：new＝实参新文）与 fs.appendTextFile（追加：new＝盘上旧文＋追加段
/// 的合并预览——`append_text_tool` 读旧→拼接→覆写的同款算式）两颗同吃。
/// R503（#193）：host.restoreSnapshot 入伙——回退面右档＝那颗槽的内容（盖回成什么），
/// 旧文侧照旧读盘上现文（盖掉什么）；槽寻径＝rollback 的槽规则（root_of_snapshots/<seq>/<rel>）。
/// 走事件体独立键 `diff`（⛔ 进 facts：facts＝纯函数实参折叠，盘上旧文进不去）。
/// 四态：正常／新档（created）＝old+new 双串；超帽（单侧 WRITE_DIFF_CAP）＝`capped` 旗；
/// 旧文/槽读不出（非 UTF-8/读失败）＝`unreadable` 旗；路径解析失败（root_rel_of 拒）＝
/// `unavailable` 旗。⛔ 空串冒充「没有旧文」——三颗旗各折各的诚实注（前端 t()），卡面⛔ 假装看过。
/// 非写正文那三颗＝None（刀面只这三颗；其余写面各有自己的主人与卡面）。
fn write_diff_preview(root: &Path, tool: &str, args: &Value) -> Option<Value> {
    if tool != "fs.writeTextFile" && tool != "fs.appendTextFile" && tool != "host.restoreSnapshot" {
        return None;
    }
    // 回退面实参叫 `path`（根相对），写正文面叫 `uri`（root_rel_of 双形通吃）。
    let raw = if tool == "host.restoreSnapshot" {
        args.get("path").and_then(|v| v.as_str()).unwrap_or("")
    } else {
        args.get("uri").and_then(|v| v.as_str()).unwrap_or("")
    };
    let rel = match root_rel_of(root, raw, tool) {
        Ok(r) => r,
        Err(_) => return Some(json!({ "unavailable": true })),
    };
    let (old, created): (String, bool) = match std::fs::read(root.join(&rel)) {
        Ok(b) => match String::from_utf8(b) {
            Ok(s) => (s, false),
            Err(_) => return Some(json!({ "unreadable": true })),
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (String::new(), true),
        Err(_) => return Some(json!({ "unreadable": true })),
    };
    let new = if tool == "host.restoreSnapshot" {
        // 回退面＝右档是槽内容。槽不在/读不出＝`unavailable`——实体那半的 NOT_FOUND 会说清
        // 「索引也没这一版」与「随保留帽剪掉」两说，预览⛔ 代答；槽内容非 UTF-8＝`unreadable`
        //（⛔ 拿替换符冒充——那正是要被盖掉的旧文，得让用户看见原样）。
        let seq = args.get("seq").and_then(|v| v.as_u64()).unwrap_or(0);
        let slot = crate::snapshots::root_of_snapshots(root)
            .join(seq.to_string())
            .join(&rel);
        match std::fs::read(&slot) {
            Ok(b) => match String::from_utf8(b) {
                Ok(s) => s,
                Err(_) => return Some(json!({ "unreadable": true })),
            },
            Err(_) => return Some(json!({ "unavailable": true })),
        }
    } else {
        // 类型闸（bad_type_paths）先于审批 ⇒ content 到这里必是串；防御＝不带预览（⛔ 假预览）。
        match tool {
            // 追加面＝合并预览（R494）：右档是「追完之后整颗档长什么样」——与 append_text_tool
            // 的 merged 同款算式（预览只读⛔ 落笔；父目录不在的 NOT_FOUND 拒留给实体那半）。
            "fs.appendTextFile" => {
                format!("{old}{}", args.get("content").and_then(|v| v.as_str())?)
            }
            _ => args.get("content").and_then(|v| v.as_str())?.to_string(),
        }
    };
    if old.len() > WRITE_DIFF_CAP || new.len() > WRITE_DIFF_CAP {
        return Some(json!({ "capped": true }));
    }
    Some(json!({ "old": old, "new": new, "created": created }))
}

/// R585（A 方案）：门面写的**逐块审阅面**载荷构造——只交「确实带旧文、且旧≠新」那一态（Some），
/// 其余一律 None＝⛔ 往窗口递一份审阅不了的审阅（新建档＝old 空，面板与 `file_edit` 同口径不出卡；
/// 超帽／读不出／路径解析失败三态＝没有 diff，⛔ 拿假 diff 冒充）。
///
/// 配对真源两颗都给（前端在名册里按它们**认领**，⛔ 只靠一颗字符串定案）：
///  · `uri`＝写面回包那颗 `uri` 的**逐字节同形**（`uri_form` 的绝对正斜杠串）——面板上那张工具卡的
///    stdout 里念的就是它（真窗实锤 R585：`{ "bytes":46, …, "uri":"D:/…/r585.v" }`）；
///    `host.restoreSnapshot` 回包没这颗 ⇒ 由 `uri_form(root, {path:rel})` 现算同一形。
///  · `rel`＝根相对正斜杠（＝审阅面写回要喂给桥的那颗路径，也是 restoreSnapshot 回包的 `path` 形）。
///  ⛔ 用模型实参原形当键：那是第三份形（`target` 可写 `./x`／`\`／绝对），与回包不同形＝配不上。
fn write_review_event(
    trace: &str,
    tool: &str,
    root: &Path,
    args: &Value,
    preview: Option<&Value>,
    result: &Value,
) -> Option<Value> {
    let d = preview?;
    let old = d.get("old").and_then(|v| v.as_str())?;
    let new = d.get("new").and_then(|v| v.as_str())?;
    if old.is_empty() || old == new {
        return None;
    }
    let raw = if tool == "host.restoreSnapshot" {
        args.get("path").and_then(|v| v.as_str()).unwrap_or("")
    } else {
        args.get("uri").and_then(|v| v.as_str()).unwrap_or("")
    };
    let rel = root_rel_of(root, raw, tool).ok()?;
    let uri = result
        .get("uri")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .or_else(|| {
            uri_form(root, json!({ "path": rel }))
                .get("uri")
                .and_then(|v| v.as_str())
                .map(str::to_string)
        })?;
    Some(json!({ "traceId": trace, "tool": tool, "rel": rel, "uri": uri, "old": old, "new": new }))
}

/// R456 · 挂账销账②：`fs.appendTextFile` 桌面臂（扩展壳 `appendSourceText` 的同形实现）。
/// 「读旧→拼接→整段覆写」三步在**同一把进程内锁**下串行——并发两枪互踩会丢字节
/// （扩展壳用 per-rel Promise 链，桌面用全局 Mutex：粒度更粗但语义一致＝零丢失）。
/// UTF-8 旧档校验、2MB 帽、排除集、链接逃逸、写前快照全由 `write_text_at` 一颗把守。
static APPEND_GATE: std::sync::Mutex<()> = std::sync::Mutex::new(());
fn append_text_tool(root: &Path, args: &Value) -> Result<Value, String> {
    let raw = args.get("uri").and_then(|v| v.as_str()).unwrap_or("");
    let rel = root_rel_of(root, raw, "fs.appendTextFile")?;
    let add = args
        .get("content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| errf("BAD_ARGS", "fs.appendTextFile 的 content 不是字符串"))?;
    let _gate = APPEND_GATE.lock().unwrap_or_else(|e| e.into_inner());
    let path = root.join(&rel);
    let (old, created): (String, bool) = match std::fs::read(&path) {
        Ok(b) => (String::from_utf8(b).map_err(|_| errf("BAD_REQUEST",
            "fs.appendTextFile 没写：目标文件不是合法 UTF-8（疑似 GBK/UTF-16 旧编码）——先转存成 UTF-8，⛔ 造混编码档"))?, false),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            if !path.parent().map(|p| p.is_dir()).unwrap_or(false) {
                return Err(errf("NOT_FOUND", format!(
                    "[API_NOT_FOUND] fs.appendTextFile 没写：目标不在且父目录也不在（{rel}）；先用 fs.createFolder 建那一层，或追加到已存在的文件")));
            }
            (String::new(), true)
        }
        Err(e) => return Err(errf("HANDLER_ERROR", format!("fs.appendTextFile 读旧档失败：{e}"))),
    };
    let merged = format!("{old}{add}");
    let reply = crate::protocol::write_text_at(root, &rel, &merged, true, "fs.appendTextFile")?;
    let mut out = uri_form(root, reply);
    if let Some(o) = out.as_object_mut() {
        o.remove("replacedBytes"); // 追加面的契约没有这颗键
        o.insert("appended".to_string(), json!(add.len()));
        o.insert("created".to_string(), json!(created));
    }
    Ok(out)
}

/// 生产宿主：审批走 approval::request（全窗浮卡），写面调 protocol 的同一实现体。
pub struct TauriHost {
    pub app: AppHandle,
    pub root: PathBuf,
    /// 本机信任域②：这连接对面的调用方脸（serve_conn 在接客时现读现塞；空串＝还没塞/读不到）。
    pub caller: String,
    /// true 只可能由 serve_one_pipe 的实例管路径设置；根管与直接构造恒 false。
    pub instance_pipe: bool,
}
impl BridgeHost for TauriHost {
    fn set_instance_pipe(&mut self, instance: bool) {
        self.instance_pipe = instance;
    }
    fn agent_full_access(&self) -> bool {
        self.instance_pipe && crate::agent::explicit_full_access(&self.root)
    }
    fn caller_face(&self) -> Option<&str> {
        if self.caller.is_empty() {
            None
        } else {
            Some(&self.caller)
        }
    }
    fn set_caller_face(&mut self, face: &str) {
        self.caller = face.to_string();
    }
    /// R504（#193·A4 导航批）：openDoc 的效应半——protocol::open_doc_effect 一颗实体
    ///（生产 fx 那条 SpawnFx.open_doc 缝与这条臂同一颗，⛔ 两份效应）。
    fn open_doc(&mut self, rel: &str) -> Result<(), String> {
        let state: State<'_, crate::AppState> = self.app.state();
        crate::protocol::open_doc_effect(&self.app, &state, rel)
    }
    fn note_tool_event(&mut self, event: Value) {
        let _ = self.app.emit(
            "vvh-message",
            json!({ "vvh": "push", "op": "agent", "event": event }),
        );
    }
    /// R585（A 方案）：门面写审阅面——与审批卡同一条 `vvh-message` 通道、另一颗 op
    /// （`app.html`/`index.html` 那颗垫片把整包原样转 window message，⛔ 新加第二份 IPC）。
    /// 广播＝全部窗都收（同审批那颗口径：⛔ 赌"发起窗是哪颗"＝第三份状态）。
    fn push_write_review(&mut self, event: Value) {
        let _ = self.app.emit(
            "vvh-message",
            json!({ "vvh": "push", "op": "writeReview", "event": event }),
        );
    }
    fn approval(&mut self, tool: &str, facts: &Value, diff: Option<&Value>) -> bool {
        crate::approval::request(&self.app, tool, facts, diff, self.caller_face())
    }
    fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String> {
        let state: State<'_, crate::AppState> = self.app.state();
        // 本机信任域②：这一枪的调用方脸只取一次（serve_conn 接客时现读现塞）——下面每颗审批臂
        //  递同一颗值，⛔ 各臂自己再读一遍（那会让"卡上说的"与"账上记的"有机会分家）。
        let caller = self.caller_face();
        let direct_doc_write = matches!(
            tool,
            "fs.writeTextFile" | "fs.appendTextFile" | "host.restoreSnapshot"
        )
        .then(|| state.doc_write.lock().unwrap());
        let out = match tool {
            "fs.writeTextFile" => write_text_tool(&self.root, args).map(|v| (v, false)),
            "fs.appendTextFile" => append_text_tool(&self.root, args).map(|v| (v, false)),
            "host.copyToSandbox" => {
                if args.get("files").is_none() {
                    // MCP 专属无 files 模式：固定点名编译画布；显式 files（含 []）仍走既有 protocol 写手。
                    use tauri::Emitter;
                    let app = &self.app;
                    compile_copy_to_sandbox_tool(&|id| {
                        let _ = app.emit(
                            "vvh-message",
                            json!({
                                "vvh": "push", "op": "canvasCmd", "cmd": "copyToSandbox", "id": id,
                                "args": { "canvas": "compile" }
                            }),
                        );
                    })
                } else {
                    crate::protocol::copy_to_sandbox(&self.app, &state, args.clone())
                        .map(|v| (v, false))
                }
            }
            "host.setDocBindings" => {
                crate::protocol::set_doc_bindings(&self.app, &state, args.clone())
                    .map(|v| (v, false))
            }
            "bindings.materialize" => {
                crate::protocol::materialize_bindings(&self.app, &state, args.clone())
                    .map(|v| (v, false))
            }
            "host.saveExportFile" => {
                crate::protocol::save_export(&self.app, &state, args.clone()).map(|v| (v, false))
            }
            "host.importLegacyData" => {
                crate::protocol::import_legacy(&self.app, &state, args.clone()).map(|v| (v, false))
            }
            // R503（#193）：回退面——root-only 实体直调（与 RPC 桥 route 那颗同一实现体，⛔ 复制第二份）。
            "host.restoreSnapshot" => {
                crate::protocol::restore_snapshot_at(&self.root, args.clone()).map(|v| (v, false))
            }
            // R505（#193·A6）：agent 侧设置写——root-only 实体直调（与 RPC 桥 updateConfig 同一颗本体：
            // 推送＝push_desktop_op 的 configChanged；回包＝新鲜 getConfig 同形）。
            "host.setConfig" => crate::protocol::update_config_at(
                &self.root,
                &|op| crate::protocol::push_desktop_op(&self.app, &state, op),
                args.clone(),
            )
            .map(|v| (v, false)),
            // R506（#193·A8）：工程初始化——root-only 实体直调（与桌面 rpc 桥同一实现体；
            // 免审批（fs.createFile 先例），零参，回 {created, kept}）。
            "host.initProject" => crate::protocol::init_project_at(&self.root).map(|v| (v, false)),
            "sys.exec" => run_shell(&self.root, args).map(|v| (v, false)),
            "sys.runTests" => run_tests(&self.root, args).map(|v| (v, false)),
            "sys.reloadHost" => {
                // R492 §8.4-1：回包先走、重启垫后——750ms 垫片让 serve_conn 的写管先把
                // {restarting:true} 交回 agent；AppHandle::restart 不回值（进程原地退场），挪到分离线程上按。
                let handle = self.app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(750));
                    handle.restart();
                });
                Ok((json!({ "restarting": true }), false))
            }
            "circuits.toggle" => crate::protocol::circuits_toggle(&self.app, &state, args.clone())
                .map(|v| (v, false)),
            "circuits.patchCell" => {
                let mut v = crate::protocol::circuits_patch_cell(&self.app, &state, args.clone())?;
                // 设计稿 §5 绑定联动：patch 成功后未录/悬空计数随回执交（⛔ 静默留脏表）——
                // 摘要跑 mcp 面现成 bindings_audit_json（protocol.rs ⛔ 反向依赖这颗——摘要归臂层，
                // 扩展壳 toolsDomain.ts 同位补）。verdict 支（无 ok 键）⛔ 补——那是读数不是回执。
                if v.get("ok") == Some(&json!(true)) {
                    if let Some(p) = v
                        .get("path")
                        .and_then(|x| x.as_str())
                        .map(|s| s.to_string())
                    {
                        if let Ok(a) = bindings_audit_json(&self.root, &json!({ "doc": p })) {
                            if let Some(o) = v.as_object_mut() {
                                o.insert("bindingsAudit".to_string(), json!({
                                    "unrecorded": a["hits"].as_array().map(|h| h.len()).unwrap_or(0),
                                    "truncated": a["truncated"].as_bool().unwrap_or(false),
                                }));
                            }
                        }
                    }
                }
                Ok((v, false))
            }
            // R507（33 号档 §2 A3）：整图编辑——patch 成功后未录/悬空计数随回执交（同 patchCell
            // 臂的 bindingsAudit 联动；verdict 支（无 ok 键）⛔ 补）。
            "circuits.editGraph" => {
                let mut v = crate::protocol::circuits_edit_graph(&self.app, &state, args.clone())?;
                if v.get("ok") == Some(&json!(true)) {
                    if let Some(p) = v
                        .get("path")
                        .and_then(|x| x.as_str())
                        .map(|s| s.to_string())
                    {
                        if let Ok(a) = bindings_audit_json(&self.root, &json!({ "doc": p })) {
                            if let Some(o) = v.as_object_mut() {
                                o.insert("bindingsAudit".to_string(), json!({
                                    "unrecorded": a["hits"].as_array().map(|h| h.len()).unwrap_or(0),
                                    "truncated": a["truncated"].as_bool().unwrap_or(false),
                                }));
                            }
                        }
                    }
                }
                Ok((v, false))
            }
            "circuits.undoEdit" => {
                crate::protocol::circuits_undo_edit(&self.app, &state, args.clone())
                    .map(|v| (v, false))
            }
            "bindings.set" => {
                crate::protocol::bindings_set(&self.app, &state, args.clone()).map(|v| (v, false))
            }
            "bindings.complete" => bindings_complete_tool(
                &self.root,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                args,
            )
            .map(|v| (v, false)),
            "compile.completeBindings" => compile_complete_bindings_tool(
                &self.root,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                args,
            )
            .map(|v| (v, false)),
            "fs.rename" => fs_rename_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.rename",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.move" => fs_move_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.move",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.delete" => fs_delete_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| match k {
                    AskKind::OutsideThree => {
                        crate::approval::request_outside(&self.app, "fs.delete", f, o, true, caller)
                    }
                    AskKind::OutsideBinary => crate::approval::request_outside(
                        &self.app,
                        "fs.delete",
                        f,
                        o,
                        false,
                        caller,
                    ),
                    AskKind::WarnBinary => String::from(
                        if crate::approval::request_warn(&self.app, "fs.delete", f, o, caller) {
                            "allow"
                        } else {
                            "deny"
                        },
                    ),
                },
            ),
            "fs.duplicateFile" => fs_duplicate_file_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.duplicateFile",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.duplicateFolder" => fs_duplicate_folder_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.duplicateFolder",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.createFile" => fs_create_file_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.createFile",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.createFolder" => fs_create_folder_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.createFolder",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "fs.import" => fs_import_tool(
                &self.root,
                args,
                &|op| crate::protocol::desktop_push(&self.app, &state, op),
                &|f, o, k| {
                    crate::approval::request_outside(
                        &self.app,
                        "fs.import",
                        f,
                        o,
                        matches!(k, AskKind::OutsideThree),
                        caller,
                    )
                },
            ),
            "compile.compileAndShow" => {
                use tauri::Emitter;
                let mut open = |src: &str| {
                    // ideOpen push → 垫片转 window message → ideOpenDock → ideBus（⛔ 碰 IdeShell——他线在途）
                    let _ = self.app.emit(
                        "vvh-message",
                        json!({ "vvh": "push", "op": "ideOpen", "kind": "canvas", "src": src, "focus": false }),
                    );
                };
                compile_and_show_tool(&self.root, args, &mut open)
            }
            // R502 A1：画布仿真控制六臂——同芯校验（sim_push_tool）＋宿主投递件（emit canvasCmd）
            // ＋canvas_ack 等待表回程。emit 广播到全部在屏 webview（画布两侧按 args.canvas 自滤：
            // 点名另一类的画布静默跳过——⛔ 执行也 ⛔回执，等的人只收对家那一发）。
            "sim.toggle" | "sim.step" | "sim.reset" | "sim.speed" | "sim.wave" | "sim.inputs" => {
                use tauri::Emitter;
                let cmd = sim_canvas_cmd(tool);
                let app = &self.app;
                sim_push_tool(tool, args, &|id, a| {
                    let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "canvasCmd", "cmd": cmd, "id": id, "args": a }));
                })
            }
            "sim.snapshot" | "sim.setInputs" | "sim.readWave" => {
                use tauri::Emitter;
                let cmd = sim_canvas_cmd(tool);
                let app = &self.app;
                sim_observation_tool(tool, args, &|id, a| {
                    let _ = app.emit("vvh-message", json!({ "vvh": "push", "op": "canvasCmd", "cmd": cmd, "id": id, "args": a }));
                })
            }
            other => Err(errf(
                "NOT_REGISTERED",
                format!("{other}：在册而不能写面分发臂（注册表与 match 分家）"),
            )),
        };
        drop(direct_doc_write);
        crate::protocol::refresh_current_doc_if_changed(&self.app, &state);
        // §2.3 第二梯队·权限对齐：工程外写成功＝三方同见（用户拍板：⛔ 只写日志不提示）——
        // 臂把产物路径标进回包 `outsideProject` 键 ⇒ 这里全窗发一条**非阻塞** info（notice 通道；
        // 句子归 notice.ts 的 t()，宿主只递 tool/path 两颗数据）。审计 note 那半在 handle_line 的 Ok 臂。
        if let Ok((v, _)) = &out {
            if let Some(p) = v.get("outsideProject").and_then(|x| x.as_str()) {
                use tauri::Emitter;
                let _ = self.app.emit("vvh-message", json!({ "vvh": "push", "op": "notice", "kind": "outsideSuccess", "tool": tool, "path": p }));
            }
        }
        out
    }
    fn current_doc(&self) -> Option<String> {
        self.app
            .state::<crate::AppState>()
            .open_doc
            .lock()
            .unwrap()
            .clone()
    }
    /// R441／#205：生产宿主读进程级槽（webview 那窗的最近一次上行；FakeHost 用槽预置＝同一颗 trait 面）。
    fn workbench_ctx(&self) -> Option<Value> {
        workbench_ctx()
    }
}

/// agent 递的 uri＝根相对或工程内 fsPath 两形都收（扩展壳 argUri 同语义）：
/// 工程根前缀（Windows 大小写不敏感）折成根相对，其余交给 api_rel 那把闸（绝对/穿越当场拒）。
fn root_rel_of(root: &Path, raw: &str, tool: &str) -> Result<String, String> {
    let norm = raw.replace('\\', "/");
    let rootn = root.to_string_lossy().replace('\\', "/");
    let rest: &str = if norm.len() > rootn.len() && norm[..rootn.len()].eq_ignore_ascii_case(&rootn)
    {
        norm[rootn.len()..].trim_start_matches('/')
    } else {
        &norm
    };
    if rest.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            format!("{tool}：目标是工程根本身（要操作的是颗文件）"),
        ));
    }
    crate::protocol::api_rel(rest)
}

/// `decodeURIComponent` 的最小镜像（argUri 的 file: 支）：逐颗 %XX；任何一颗不合法＝整串原样
///（JS 抛 URIError 被 catch 原样返回的口径）。
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0usize;
    while i < b.len() {
        if b[i] == b'%' {
            match s
                .get(i + 1..i + 3)
                .and_then(|h| u8::from_str_radix(h, 16).ok())
            {
                Some(h) => {
                    out.push(h);
                    i += 3;
                    continue;
                }
                None => return s.to_string(), // JS：任一 %XX 不合法＝decodeURIComponent 抛＝catch 后整串原样
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// `argUri`（扩展壳 toolRegistry）的桌面镜像——uri/path 实参折成根相对：
/// 根相对／`file://`（剥前缀＋%XX 解码）／fsPath 绝对形（含 `/d:/…` 桩形剥前导斜杠）全收；
/// 落到根外或 `..` 穿越＝BAD_ARGS（与 res.readBindingTables 同一条**在册分岔**：扩展壳 argUri 放行
/// 工程外、桌面读面照 api_rel 拒——权限三档的桌面统一消费归 §2.3「权限对齐」行，本批读面⛔ 另写一套）。
fn arg_uri_rel(root: &Path, raw: &str, tool: &str) -> Result<String, (String, String)> {
    let parsed = parse_uri_arg(raw);
    if parsed.is_empty() {
        return Err((
            "BAD_ARGS".into(),
            errf(
                "BAD_ARGS",
                format!("{tool}：uri/path 实参为空（这颗工具要一颗路径）"),
            ),
        ));
    }
    root_rel_of(root, &parsed, tool).map_err(|e| ("BAD_ARGS".to_string(), e))
}

/// `argUri` 实参解析的**前段**（§2.3 第二梯队抽出来给分域折叠复用——读面 arg_uri_rel 与写面 arg_uri_scope
/// 同一颗解析，⛔ 两颗各写一份 file:///%XX/桩形）：
/// `file://` 剥前缀＋%XX 解码；`/d:/…`（vscode uri.path 形）剥前导斜杠（argUri 同支）。空串照交（归调用方判）。
fn parse_uri_arg(raw: &str) -> String {
    let s0 = raw.trim();
    let s1 = if s0.len() >= 7 && s0[..7].eq_ignore_ascii_case("file://") {
        percent_decode(&s0[7..])
    } else {
        s0.to_string()
    };
    // `/d:/…`（vscode uri.path 形）剥前导斜杠（argUri 同支）
    if s1.len() > 3
        && s1.starts_with('/')
        && (s1.as_bytes()[1] as char).is_ascii_alphabetic()
        && s1.as_bytes()[2] == b':'
        && (s1.as_bytes()[3] == b'/' || s1.as_bytes()[3] == b'\\')
    {
        s1[1..].to_string()
    } else {
        s1
    }
}

/* ─────────────────────────────────────────────────────────────────────────────
 * §2.3 第二梯队·权限对齐批：工程外三档（ask/auto/full）的桌面**统一消费**。
 * 正本＝扩展壳 `toolRegistry.ts:339-425`（disasterDirOf／outsidePermNow／argUriScopeOf／assertNotDisaster／
 * argUriScoped）＋ executeTool 的 outsideProject 统一臂（审计 note「工程外：{path}」＋全窗 info 提示）。
 * 这颗文件是镜像而⛔ 第二份决定：黑名单清单、三选一拒单文案全部逐字跟那边；档位读法有一处
 * **故意真差**（RT-36①：旧布尔 true 这边映 auto、⛔ 映 full——旧档静默解开灾难级黑名单的洞，
 * 扩展线同批焊它那侧）；消费点＝写面臂各自的第一行（与扩展壳 approvalWhen 钩同位）。
 * ───────────────────────────────────────────────────────────────────────────── */

/// 工程外权限档（词表＝扩展壳 `OutsidePerm` 同串小写化）。
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum OutsidePerm {
    Ask,
    Auto,
    Full,
}

/// 「本会话允许」会话旗＝进程级内存态（扩展壳模块级 `outsideSessionEscalated` 的同构；重启即消）。
/// P1-①（授权跨工程泄漏）修法：旗子**带根**（存规范化根串，判旗先比根）——旧形是进程级 AtomicBool，
/// 换根（同进程开第二个工程）后新根的工程外写面不弹卡直放＝A 工程的允许票漏进 B 工程。
/// 选带根⛔ 换根点清零：清零把正确性押在「找齐所有换根路径」上，将来新开一条换根路就静默漏；
/// 带根自证＝根不对旗不在，新换根路零负担。规范化与 `pipe_name_for` 同三步（\→/、去尾 /、lowercase）——
/// 同一颗根在所有键位必须折成同一颗键。
static OUTSIDE_SESSION: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// 根的旗键（规范化三步同 `pipe_name_for`——⛔ 第二份折法）。
fn root_session_key(root: &Path) -> String {
    root.to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_lowercase()
}
/// 「本会话允许」记旗（唯一写入点＝outside_gate 的 session 臂）。集形：各根各记各的（生产单根＝退化成单旗，
/// 语义不变；并行台架多根互⛔ 踩——clear 也只摘调用方自己那颗根）。
fn outside_session_mark(root: &Path) {
    let mut g = OUTSIDE_SESSION.lock().unwrap_or_else(|p| p.into_inner());
    let k = root_session_key(root);
    if !g.contains(&k) {
        g.push(k);
    }
}
/// 测试清场——只摘**这颗根**的旗（⛔ 生产路径不调；全局清零在并行台架里＝摘别人刚记下的旗）。
#[cfg(test)]
fn outside_session_clear_for(root: &Path) {
    OUTSIDE_SESSION
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .retain(|k| k != &root_session_key(root));
}
/// 判旗先比根：这颗根有没有点过「本会话允许」。
fn outside_session_for(root: &Path) -> bool {
    OUTSIDE_SESSION
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .contains(&root_session_key(root))
}

/// 判定唯一入口（扩展壳 `outsidePermNow` 镜像）：设置 OR 会话旗，⛔ 各处自拼第二份。
/// 每枪现读 `raw_vv_setting`（R242/#174 口径：改完设置下一枪就变脸）。
/// 旧布尔兼容（RT-36① 改判，红队第六批穿透）：`true`→**auto**——旧版那颗布尔的语义是
/// 「工程外放行」，映成 full 会把灾难级黑名单一并静默解开（实证：旧档打用户主目录根本身
/// ok:true 真建成，OS 权限不再兜底）；映 auto＝放行面不变（非破坏直放、破坏性逐枪警示卡），
/// 逃生舱收回（黑名单照咬）。`false`/未设置/脏值→ask（⛔ 把旧值读成"禁止"）。
/// ⚠ 两壳真差在册：扩展壳 `outsidePermNow` 仍 true→full 逐字旧映射——同批归扩展线，⛔ 为对称而对称。
fn outside_perm_now(root: &Path) -> OutsidePerm {
    let raw = crate::protocol::raw_vv_setting(root, "mcp.allowOutsideProject");
    if raw.as_ref().and_then(|v| v.as_str()) == Some("full") {
        return OutsidePerm::Full;
    }
    if matches!(&raw, Some(Value::Bool(true)))
        || raw.as_ref().and_then(|v| v.as_str()) == Some("auto")
        || outside_session_for(root)
    {
        return OutsidePerm::Auto;
    }
    OutsidePerm::Ask
}

/// 灾难级目标黑名单（扩展壳 `disasterDirOf` 逐字镜像）：盘符根本身・用户主目录根本身＝只挡**等值**；
/// %SystemRoot%／Program Files(*)＝等值或**在其之下**。桌面/文档/下载等常用目录必须放行（用户原话）。⛔ 再扩。
fn disaster_dir_of(fs_path: &str) -> Option<String> {
    let norm = fs_path.replace('\\', "/").trim_end_matches('/').to_string();
    if norm.len() == 2
        && norm.as_bytes()[1] == b':'
        && (norm.as_bytes()[0] as char).is_ascii_alphabetic()
    {
        return Some(format!("{norm}/（盘符根本身）"));
    }
    let lower = norm.to_lowercase();
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .unwrap_or_default()
        .replace('\\', "/");
    let home = home.trim_end_matches('/').to_string();
    if !home.is_empty() && lower == home.to_lowercase() {
        return Some(format!("{home}（用户主目录根本身）"));
    }
    for key in ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(r0) = std::env::var(key) {
            let r = r0.replace('\\', "/").trim_end_matches('/').to_string();
            if r.is_empty() {
                continue;
            }
            let rl = r.to_lowercase();
            if lower == rl || lower.starts_with(&format!("{rl}/")) {
                return Some(format!("{r}/（系统目录）"));
            }
        }
    }
    None
}

/// `argUriScoped` 的判定结果（扩展壳 `ScopedUri` 镜像）：abs＝归一后的绝对形（斜杠串）；
/// outside＝工程外；rel＝根相对名（工程外＝绝对形状）；disaster＝命中的黑名单条目（仅工程外才算）。
#[derive(Debug, Clone)]
struct Scope {
    abs: String,
    outside: bool,
    rel: String,
    disaster: Option<String>,
}

/// 段级归一（`.` 丢、`..` 回退）——⛔ canonicalize：目标可能还不在盘上（写面的常态）。
/// 输入可以是绝对形或「根/相对」已拼好的串；盘符大写保持原样（等值比较在调用方做 ignore-case）。
fn normalize_abs_slashed(s: &str) -> String {
    let folded = s.replace('\\', "/");
    let mut out: Vec<&str> = Vec::new();
    for seg in folded.split('/') {
        match seg {
            "" | "." => {
                if out.is_empty() && seg.is_empty() && s.starts_with('/') {
                    out.push("");
                }
            }
            ".." => {
                out.pop();
            }
            _ => out.push(seg),
        }
    }
    out.join("/")
}

/// `argUriScopeOf` 的桌面镜像：**只折分域，⛔ 执行任何闸**（档位/黑名单归 `outside_gate`——
/// 与扩展壳「钩子里只吃 ScopeOf，真拒单在 handler 的 argUriScoped」同一条分工）。
fn arg_uri_scope(root: &Path, raw: &str) -> Scope {
    let parsed = parse_uri_arg(raw);
    let rootn = root
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_string();
    let drive_abs = parsed.len() > 1
        && parsed.as_bytes()[1] == b':'
        && (parsed.as_bytes()[0] as char).is_ascii_alphabetic();
    let cand = if drive_abs {
        normalize_abs_slashed(&parsed)
    } else if parsed.starts_with('/') {
        // 桩形已在 parse_uri_arg 剥过；剩下的前导斜杠＝posix 形——按挂在根上折（与 api_rel 的绝对形拒不同支：
        // 那颗管"拒"，这颗管"分域"；fs 八颗的路径实参真值判定照 extension argUri 的 join 语义）
        normalize_abs_slashed(&format!("{rootn}{parsed}"))
    } else {
        normalize_abs_slashed(&format!("{rootn}/{parsed}"))
    };
    let (outside, rel) = if cand.eq_ignore_ascii_case(&rootn) {
        (false, String::new()) // 根本身＝工程内（调用方的臂自己拒"是目录/是根"）
    } else if cand.len() > rootn.len()
        && cand[..rootn.len()].eq_ignore_ascii_case(&rootn)
        && cand.as_bytes()[rootn.len()] == b'/'
    {
        (false, cand[rootn.len() + 1..].to_string())
    } else {
        (true, cand.clone())
    };
    let mut scope = Scope {
        disaster: if outside {
            disaster_dir_of(&cand)
        } else {
            None
        },
        abs: cand,
        outside,
        rel,
    };
    // P1-②（junction/symlink 绕过·审查线挖的）＋A2 批父链补齐（2026-11-08）：字面分域只认字符串——
    // 根内 junction 指向根外时，删除/重命名/落笔全按「工程内」直放（⛔ 过三档）。判法：自目标沿父链
    // 找**最深已在盘上的那层**（symlink_metadata＝⛔ 跟链接，断链也算在），canonicalize 成真路径再拼回
    // 尾巴重判——目标自己在盘＝那层就是它自己（P1-② 原形）；目标不在盘（写面常态，如
    // 「linkout/deep/x.v」的 deep 还没生出来）＝父链接住。原形只罩已在盘上的目标＝写面从父链垫出去
    // ＝同一颗洞的另一扇门（红队卷宗横切③登记的「outside 检测按工具面补齐」）。真路径逃出根 ⇒
    // 按工程外重折（档位/黑名单重问）。
    // ⚠ `abs` 保留**字面路径**（臂的操作对象＝链接本体——canonical 化它会把 rename/delete 打到目标身上），
    //   只有 outside/disaster/rel 换真路径（rel 进弹卡/记账——说的是真下落）。
    //   从放行变拒的一族＝根内链接指向根外的目标（连 rename/delete 链接本体也吃卡——保守边在册，
    //   ⛔ 分「操作碰不碰内容」＝第二份判据的开始）。
    if !scope.outside {
        let mut tail: Vec<String> = Vec::new();
        let mut cursor = std::path::PathBuf::from(&scope.abs);
        let ancestor = loop {
            if std::fs::symlink_metadata(&cursor).is_ok() {
                break Some(cursor);
            }
            let Some(name) = cursor.file_name().map(|n| n.to_string_lossy().to_string()) else {
                break None;
            };
            match cursor.parent() {
                Some(p) => {
                    tail.push(name);
                    cursor = p.to_path_buf();
                }
                None => break None,
            }
        };
        if let Some(anc) = ancestor {
            // R663e：比较基准两侧必须同处 canonical 域——Windows canonicalize 会把 8.3 短名
            //（profile 目录 RUNNERA~1、旧式 PROGRA~1 等）展开成长名。旧形拿 raw rootn 比 canonical
            // true_target＝同一颗目录因短/长形分家⇒工程内写面被误判工程外（CI windows runner
            // %TEMP%=\Users\RUNNERA~1\... 撞·本机纯数字用户名无短名＝恒绿假象）。root 也走同一条
            // canonicalize 折出 root_canon 作基准；无短名时 root_canon==rootn（行为不变）。
            let root_canon = std::fs::canonicalize(root)
                .map(|p| {
                    let s = p.to_string_lossy().replace('\\', "/");
                    s.strip_prefix("//?/")
                        .unwrap_or(&s)
                        .trim_end_matches('/')
                        .to_string()
                })
                .unwrap_or_else(|_| rootn.clone());
            if let Ok(canon) = std::fs::canonicalize(&anc) {
                let canon_s = canon.to_string_lossy().replace('\\', "/");
                let canon_s = canon_s.strip_prefix("//?/").unwrap_or(&canon_s).to_string();
                let true_target = if tail.is_empty() {
                    canon_s
                } else {
                    format!(
                        "{}/{}",
                        canon_s.trim_end_matches('/'),
                        tail.iter().rev().cloned().collect::<Vec<_>>().join("/")
                    )
                };
                let under_root = true_target.len() > root_canon.len()
                    && true_target[..root_canon.len()].eq_ignore_ascii_case(&root_canon)
                    && true_target.as_bytes()[root_canon.len()] == b'/';
                if !true_target.eq_ignore_ascii_case(&root_canon) && !under_root {
                    scope.outside = true;
                    scope.disaster = disaster_dir_of(&true_target);
                    scope.rel = true_target;
                }
            }
        }
    }
    scope
}

/// 一颗写工具的工程外目标册：哪个实参是路径＋它破不破坏（**破坏性四颗**＝rename/move/delete/import，
/// auto 档仍逐枪点头；非破坏四颗 auto 直做——与扩展壳每颗的 approvalWhen 逐颗同判据，⛔ 在这里发明第三份）。
fn outside_targets_of(tool: &str) -> &'static [(&'static str, bool)] {
    match tool {
        "fs.rename" => &[("uri", true)],
        "fs.move" => &[("src", true), ("destDir", true)],
        "fs.delete" => &[("uri", true)],
        "fs.import" => &[("sources", true), ("destDir", true)], // RT-33①：来源也判——工程外源一律过卡（旧判词「sources 天然在外＝语义本身」＝任意盘档零审批拷进工程再被读回，红队实证把审计钥匙整颗搬走）
        "fs.duplicateFile" => &[("uri", false)],
        "fs.duplicateFolder" => &[("uri", false)],
        "fs.createFile" => &[("dir", false)],
        "fs.createFolder" => &[("dir", false)],
        _ => &[],
    }
}

/// 闸的产出：scopes＝**所有**路径实参的折叠（内＋外都在——臂干活要用它们，⛔ 闸折一遍臂又折一遍）；
/// approved_by_card＝这一枪的放行是卡上点来的（⛔ 与静态 requiresApproval 双弹——扩展壳同一颗 modal 只吃一颗分支）。
#[derive(Debug)]
struct GatePass {
    scopes: Vec<(String, Scope)>,
    approved_by_card: bool,
}

impl GatePass {
    fn scope_of(&self, arg: &str) -> Option<&Scope> {
        self.scopes.iter().find(|(a, _)| a == arg).map(|(_, s)| s)
    }
    /// 工程外目标子集（审计 note／回包 outsideProject／提示通道的产者）。
    /// **只在测试里读**（生产侧闸折完臂直接用 scopes——r352 同族边界，⛔ 留生产半成品）。
    #[cfg(test)]
    fn outside(&self) -> Vec<&(String, Scope)> {
        self.scopes.iter().filter(|(_, s)| s.outside).collect()
    }
}

/// 浮卡三态（§2.3 第二梯队）：OutsideThree＝ask 档三选一授权卡；OutsideBinary＝auto 档破坏性警示卡；
/// WarnBinary＝降级警示卡（fs.delete 快照不可用支——`display` 那颗串是**原因**不是路径，浮卡句子各归各的 t()）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum AskKind {
    OutsideThree,
    OutsideBinary,
    WarnBinary,
}

/// 写面臂第一行的同一颗闸（扩展壳 approvalWhen＋argUriScoped 的桌面同位）：
/// 全内→None；有外→按档：full 直放／ask 三选一卡（session 记会话旗、permanent 写设置升 auto、其余＝拒）／
/// auto 破坏性二值警示卡、非破坏直放。`ask` 闭包＝浮卡通路（生产＝approval::request_outside；台架＝预置答案）。
/// 拒单三族文案与扩展壳逐字（灾难 BAD_ARGS／ask 拒 NOT_APPROVED／永久写失败 HANDLER_ERROR）。
fn outside_gate(
    root: &Path,
    tool: &str,
    args: &Value,
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<Option<GatePass>, String> {
    let targets = outside_targets_of(tool);
    if targets.is_empty() {
        return Ok(None);
    }
    let mut scopes: Vec<(String, Scope)> = Vec::new();
    for (arg, _) in targets {
        // 数组形路径实参（fs.import 的 sources——RT-33①：来源逐颗判，工程外一律过卡）：
        // 逐颗折、与臂侧 zip 同序（⛔ 闸折一遍臂又折一遍）。缺席＝没这面（createFile 的 dir 缺省＝工程根）；
        // **空串照样折**（''＝工程根——扩展壳 argUri('') 同形，fs.move 的 destDir:'' 是合法值（移到根），⛔ 把空串当缺席吞掉）。
        let mut raws: Vec<String> = Vec::new();
        match args.get(*arg) {
            Some(Value::Array(arr)) => {
                raws.extend(arr.iter().map(|v| v.as_str().unwrap_or("").to_string()))
            }
            Some(v) => {
                if let Some(s) = v.as_str() {
                    raws.push(s.to_string());
                }
            }
            None => continue,
        }
        for raw in raws {
            let scope = arg_uri_scope(root, &raw);
            // 灾难级黑名单：full 以外两档当场 BAD_ARGS——⛔ 进三选一弹窗（允许票开不到灾难级，assertNotDisaster 同判据）。
            // 指引实质并进 message（本仓 arg 拒单的既有话风；handle_line 的 hint 位归 `hint_for` 通用那颗）。
            if let Some(d) = &scope.disaster {
                if outside_perm_now(root) != OutsidePerm::Full {
                    return Err(errf("BAD_ARGS", format!(
                        "[API_BAD_ARGS] {tool} 没动：{arg} 指着灾难级目标 {d}（{}）——逃生舱不开到这里；桌面/文档/下载等常用目录照常放行；要动系统目录请用操作系统自己的工具，不经过 agent（或设置页选「完全访问」full 档＝连黑名单也不拦，风险自担）", scope.rel)));
                }
            }
            scopes.push((arg.to_string(), scope));
        }
    }
    let destructive = scopes
        .iter()
        .any(|(a, s)| s.outside && targets.iter().any(|(ta, d)| ta == a && *d));
    if !scopes.iter().any(|(_, s)| s.outside) {
        return Ok(Some(GatePass {
            scopes,
            approved_by_card: false,
        }));
    }
    // 显示串＝纯路径标点（句子归浮卡的 t()）：多目标（move）照扩展壳 `src → dest` 复合形
    let display = scopes
        .iter()
        .filter(|(_, s)| s.outside)
        .map(|(_, s)| s.rel.clone())
        .collect::<Vec<_>>()
        .join(" → ");
    let facts = crate::approval::facts_for(tool, args);
    match outside_perm_now(root) {
        OutsidePerm::Full => Ok(Some(GatePass { scopes, approved_by_card: false })),   // 完全无限制（黑名单也不拦），只记审计
        OutsidePerm::Ask => {
            match ask(&facts, &display, AskKind::OutsideThree).as_str() {
                "session" => {
                    outside_session_mark(root);
                    Ok(Some(GatePass { scopes, approved_by_card: true }))
                }
                "permanent" => {
                    crate::protocol::escalate_outside_perm_to_auto(root).map_err(|e| errf("HANDLER_ERROR",
                        format!("[API_HANDLER_ERROR] {tool}：永久允许的设置写入失败（{e}）——没写进设置＝下次仍每次询问，本次也未放行；手动开 设置→verilogViz.mcp.allowOutsideProject")))?;
                    Ok(Some(GatePass { scopes, approved_by_card: true }))
                }
                _ => Err(errf("NOT_APPROVED", format!(
                    "[API_NOT_APPROVED] {tool}：工程外目标未获授权（ask 档＝每次询问）——想放行：下一枪弹窗里点「本会话允许」（本会话内免问）或「永久允许」（写入设置＝auto 档）；要完全无限制去 设置→verilogViz.mcp.allowOutsideProject 选「完全访问」（full 档）"))),
            }
        }
        OutsidePerm::Auto => {
            if !destructive { return Ok(Some(GatePass { scopes, approved_by_card: false })); }
            if ask(&facts, &display, AskKind::OutsideBinary) == "allow" {
                Ok(Some(GatePass { scopes, approved_by_card: true }))
            } else {
                Err(errf("NOT_APPROVED", format!(
                    "[API_NOT_APPROVED] {tool}：用户未批准——人没点头＝这次意图已尽，⛔ 循环重试；sys.readAudit {{\"limit\":20}} 回看这行，人工明示后再打")))
            }
        }
    }
}

/// `fs.writeTextFile`（mcp 面）的回包投影：`path`（根相对＝rpc 面 `host.writeTextFile` 那颗名字）⇒ `uri`（绝对落点，斜杠形）。
/// R301／#193：⛔ 把 rpc 面的形状原样递给 agent——那张牌与契约都写 `uri`，扩展壳同面交的也是 `uriOut`（fsPath 斜杠形）。
/// 名字与口径两处一起对齐＝同一颗 mcp 工具在两壳说同一句话。
fn uri_form(root: &Path, reply: Value) -> Value {
    let rel = match reply.get("path").and_then(|p| p.as_str()) {
        Some(r) => r.to_string(),
        None => return reply, // 交不出落点＝原样交，⛔ 在这里编一颗 uri
    };
    let mut obj = match reply {
        Value::Object(o) => o,
        other => return other,
    };
    obj.remove("path");
    obj.insert(
        "uri".to_string(),
        Value::String(root.join(rel).to_string_lossy().replace('\\', "/")),
    );
    Value::Object(obj)
}

/// `fs.rename`（§2.3 第二梯队 5/13）的桌面臂：扩展壳 `renameEntry` 镜像——**同目录**改名
/// （`sanitize_single_name` 同一颗；跨目录是 fs.move 的活）＋全表层随迁（文件＝`migrate_file_ref`／
/// 目录＝`migrate_prefix`——⛔ 复用 rename_path_at 那条 RPC 臂，它只有本层表那半）＋桌面自家
/// roles 跟键（`roles_follow_rename`）。⛔ 静默顶替：落点已在＝BAD_REQUEST（G8 同判据）。
/// 工程外目标（在册分岔）：盘操作照走（闸放行后），绑定/roles 随迁**不跑**——层表是工程内的账，
/// 扩展壳那支也只盖得住根表 '../' 形引用的窄面；⛔ 假装随迁。回包 `{ok, uri}`＋工程外时 `outsideProject`。
fn fs_rename_tool(
    root: &Path,
    args: &Value,
    push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.rename", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.rename：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.rename 缺必填实参：uri"));
    };
    let src_abs = std::path::PathBuf::from(&scope.abs);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let clean = crate::protocol::sanitize_single_name(
        args.get("newName").and_then(|v| v.as_str()).unwrap_or(""),
    );
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝两端末段都可能是目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.rename", "改", true)?;
        crate::protocol::refuse_excluded_dirs(
            &format!("{}/{}", crate::protocol::dir_rel_of(&scope.rel), clean),
            "fs.rename",
            "改",
            true,
        )?;
    }
    if !src_abs.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("[API_NOT_FOUND] fs.rename 没改：{} 不在盘上", scope.rel),
        ));
    }
    let is_dir = src_abs.is_dir();
    if clean.is_empty() || clean == name {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.rename 没执行：新名消毒后为空、与现名相同，或目标已存在——换一个名字（不会覆盖已存在的文件）"));
    }
    let new_abs = format!(
        "{}/{clean}",
        scope.abs.rsplit_once('/').map(|(d, _)| d).unwrap_or("")
    );
    let dst_abs = std::path::PathBuf::from(&new_abs);
    if dst_abs.exists() {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.rename 没执行：新名消毒后为空、与现名相同，或目标已存在——换一个名字（不会覆盖已存在的文件）"));
    }
    let mut reply = json!({});
    std::fs::rename(&src_abs, &dst_abs).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!(
                "[API_HANDLER_ERROR] fs.rename 没改成：{} → {clean}（{e}）",
                scope.rel
            ),
        )
    })?;
    if !scope.outside {
        let dir = crate::protocol::dir_rel_of(&scope.rel);
        let new_rel = if dir.is_empty() {
            clean.clone()
        } else {
            format!("{dir}/{clean}")
        };
        if is_dir {
            crate::protocol::migrate_prefix(root, &scope.rel, Some(&new_rel))?;
        } else {
            crate::protocol::migrate_file_ref(root, &scope.rel, Some(&new_rel))?;
            crate::protocol::roles_follow_rename(root, &scope.rel, &new_rel)?;
        }
        if is_dir
            || crate::protocol::ext_of(&scope.rel) == "djs"
            || crate::protocol::ext_of(&new_rel) == "djs"
        {
            push("siblings");
        }
        push("bindingsChanged");
        reply["uri"] = json!(new_abs);
    } else {
        reply["uri"] = json!(new_abs.clone());
        reply["outsideProject"] = json!(new_abs);
    }
    reply["ok"] = json!(true);
    Ok((reply, carded))
}

/// 复制一颗条目的体力活（fs.duplicateFile／fs.import 共用）：文件＝`fs::copy`；目录＝walk＋逐颗拷
/// （⛔ 跟软链环——walk_subtree 同一颗不跟 symlink 的树）。⛔ merge：落点已在由调用方的 (n) 去重先挡。
/// R457 审查 P1-3：`walk_subtree` 的契约是「链接不跟、不丢、点名交调用方」
/// （protocol.rs:7114-7116）。旧形把 links 传成临时 `Vec::new()` 当场丢掉 ⇒ 含
/// junction/symlink 的源树静默少拷，回包还说「拷全了」。改为把清单交回调用方，
/// 由 `fs.duplicateFolder` 按 `copy_path_at` 的先例回包点名（非空才带）。
fn copy_entry_rec(src: &Path, dst: &Path) -> Result<(u64, Vec<String>), String> {
    if src.is_dir() {
        let mut files: Vec<(String, u64)> = Vec::new();
        let mut dirs_seen = 0usize;
        let mut dir_list: Vec<String> = Vec::new();
        let mut links: Vec<String> = Vec::new();
        let base = src.to_string_lossy().replace('\\', "/");
        crate::protocol::walk_subtree(
            &base,
            src,
            0,
            &mut files,
            &mut dirs_seen,
            &mut dir_list,
            &mut links,
        )?;
        let mut total = 0u64;
        let pre = format!("{base}/");
        // 空目录保真拷（差分台格八·空目录 copy 族定案：目录的存在本身是被拷对象——扩展壳
        // fs.duplicateFolder 连空目录一起拷；旧形只按 files 单建父链，空夹静默丢）。先序单＝父先于子。
        for d in &dir_list {
            let rest = d.strip_prefix(&pre).unwrap_or(d);
            std::fs::create_dir_all(dst.join(rest))
                .map_err(|e| errf("HANDLER_ERROR", format!("建子目录失败：{e}")))?;
        }
        for (rel, size) in &files {
            let rest = rel.strip_prefix(&pre).unwrap_or(rel);
            let target = dst.join(rest);
            if let Some(p) = target.parent() {
                std::fs::create_dir_all(p)
                    .map_err(|e| errf("HANDLER_ERROR", format!("建子目录失败：{e}")))?;
            }
            std::fs::copy(src.join(rest), &target)
                .map_err(|e| errf("HANDLER_ERROR", format!("拷贝失败：{rest}（{e}）")))?;
            total += size;
        }
        Ok((total, links))
    } else {
        let n = std::fs::copy(src, dst).map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("拷贝失败：{}（{e}）", src.display()),
            )
        })?;
        Ok((n, Vec::new()))
    }
}

/// `fs.duplicateFile`（§2.3 第二梯队 8/13）的桌面臂：扩展壳 `duplicateFile` 镜像——同目录 `(n)` 去重拷
/// （`unique_name` 同一颗），副本角色不随（新副本默认 circuit＝roles ⛔ 跟拷）。非破坏颗：auto 档直做。
/// 工程外目标：盘拷照走（闸放行后）；层表与 roles 是工程内的账 ⇒ ⛔ 写（在册）。
fn fs_duplicate_file_tool(
    root: &Path,
    args: &Value,
    _push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.duplicateFile", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.duplicateFile：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf(
            "BAD_ARGS",
            "[API_BAD_ARGS] fs.duplicateFile 缺必填实参：uri",
        ));
    };
    let src = std::path::PathBuf::from(&scope.abs);
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝uri 可能指着目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.duplicateFile", "拷", true)?;
    }
    if !src.is_file() {
        return Err(errf(
            if src.exists() {
                "BAD_REQUEST"
            } else {
                "NOT_FOUND"
            },
            format!(
                "[API_{}] fs.duplicateFile 没复制：{} {}",
                if src.exists() {
                    "BAD_REQUEST"
                } else {
                    "NOT_FOUND"
                },
                scope.rel,
                if src.exists() {
                    "是目录——文件夹的副本归 fs.duplicateFolder"
                } else {
                    "不在盘上"
                }
            ),
        ));
    }
    let dir = src.parent().unwrap_or(root);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let final_name = crate::protocol::unique_name(dir, name);
    let copy = dir.join(&final_name);
    let _ = copy_entry_rec(&src, &copy)?; // 单文件支：links 恒空
    let copy_slash = copy.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "ok": true, "uri": copy_slash });
    if scope.outside {
        reply["outsideProject"] = json!(copy_slash);
    }
    Ok((reply, carded))
}

/// 递归探测目录下是否有沙盒域（`.djs`）成员（扩展壳 `hasDjsUnder` 镜像：深度 8 护栏挡软链环——
/// `file_type` ⛔ 跟 symlink；读不到的层＝当作没有，与扩展壳那颗 catch 同判据）。
/// 副本里**有部件才配表**（X19：只拷 Verilog 源的目录⛔ 凭空造 .verilogviz.json）。
fn has_djs_under(dir: &Path, depth: u8) -> bool {
    if depth == 0 {
        return false;
    }
    let Ok(rd) = std::fs::read_dir(dir) else {
        return false;
    };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if crate::protocol::ext_of(&name) == "djs" {
            return true;
        }
        if e.file_type().map(|t| t.is_dir()).unwrap_or(false) && has_djs_under(&e.path(), depth - 1)
        {
            return true;
        }
    }
    false
}

/// `fs.duplicateFolder`（§2.3 第二梯队 9/13）的桌面臂：扩展壳 `duplicateFolder` 镜像——同目录
/// `x 副本`／`x 副本 (n)` 去重（`unique_folder_name` 镜像，⛔ 借 `unique_name` 那颗 `(2)` 形）＋递归拷
/// （copy_entry_rec 同一颗体力活）；副本内（深 8）有 .djs ⇒ `ensure_dir_meta`＝副本层表缺席才建
/// {circuits:[],bindings:{}}（⛔ 覆盖手编）。**仅工程内副本落表**——层表是工程内的账，工程外⛔；
/// roles ⛔ 跟拷（与 duplicateFile 同判据：副本默认 circuit）。非破坏颗：auto 档直做。
fn fs_duplicate_folder_tool(
    root: &Path,
    args: &Value,
    _push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.duplicateFolder", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.duplicateFolder：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf(
            "BAD_ARGS",
            "[API_BAD_ARGS] fs.duplicateFolder 缺必填实参：uri",
        ));
    };
    let src = std::path::PathBuf::from(&scope.abs);
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝uri 就指着目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.duplicateFolder", "拷", true)?;
    }
    if !src.is_dir() {
        return Err(errf(
            if src.exists() {
                "BAD_REQUEST"
            } else {
                "NOT_FOUND"
            },
            format!(
                "[API_{}] fs.duplicateFolder 没复制：{} {}",
                if src.exists() {
                    "BAD_REQUEST"
                } else {
                    "NOT_FOUND"
                },
                scope.rel,
                if src.exists() {
                    "是文件——文件的副本归 fs.duplicateFile"
                } else {
                    "不在盘上"
                }
            ),
        ));
    }
    let dir = src.parent().unwrap_or(root);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let final_name = crate::protocol::unique_folder_name(dir, name);
    let copy = dir.join(&final_name);
    let (_bytes, links) = copy_entry_rec(&src, &copy)?;
    // 副本含 .djs ⇒ 副本层表缺席才建（仅工程内——工程外⛔ 落表，在册分岔）
    if !scope.outside && has_djs_under(&copy, 8) {
        let parent_rel = crate::protocol::dir_rel_of(&scope.rel);
        let copy_rel = if parent_rel.is_empty() {
            final_name.clone()
        } else {
            format!("{parent_rel}/{final_name}")
        };
        crate::protocol::ensure_dir_meta(root, &copy_rel)?;
    }
    let copy_slash = copy.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "ok": true, "uri": copy_slash });
    // R457 审查 P1-3：与 protocol.rs::copy_path_at 同款——树里的链接条目（不跟＝环/外锚
    // 纪律）回包点名；非空才带＝不动形状基准，⛔ 让用户以为拷全了。
    if !links.is_empty() {
        reply["links"] = json!(links);
    }
    if scope.outside {
        reply["outsideProject"] = json!(copy_slash);
    }
    Ok((reply, carded))
}

/// `fs.createFile`（§2.3 第二梯队 10/13）的桌面臂：扩展壳 `createVerilogFile`／`createSandboxFile` 镜像——
/// kind=sandbox：自动补 `.djs`＋写 `{"cells":[]}`＋父目录 `ensure_dir_meta`（新电路即部件＝「目录有部件就有表」，仅工程内）
/// ＋push siblings+bindingsChanged；其余（含缺省与**枚举外值**——正本 `kind==='sandbox'` 三元同形，类型闸射程⛔ 含枚举，
/// ⛔ 在这里发明第三张脸）：自动补 `.v`＋最小可编译模板逐字（stem＝去后缀再非法字符换_、模板用其末段）＋
/// name 含 '/' ⇒ 子目录一并建（仅 verilog 支——正本沙盒支⛔ 建，镜像跟代码）。name 消毒后为空 ⇒ BAD_REQUEST
/// （正本两颗 ToolError 句镜像）；(n) 去重＝`unique_name` 同一颗（对**目标目录**判）；写走 `write_with_snapshot`
/// （工程外①直写同族）。dir 缺席＝工程根（闸跳过缺席）；dir:''＝根。回包 `{uri}`——契约脸⛔ ok 键。
fn fs_create_file_tool(
    root: &Path,
    args: &Value,
    push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.createFile", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.createFile：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let (dir_abs, dir_rel, dir_outside) = match pass.scope_of("dir") {
        Some(s) => (s.abs.clone(), s.rel.clone(), s.outside),
        None => (
            root.to_string_lossy().replace('\\', "/"),
            String::new(),
            false,
        ), // 缺省＝工程根
    };
    let sandbox = args.get("kind").and_then(|v| v.as_str()) == Some("sandbox");
    let cleaned = crate::protocol::sanitize_single_name(
        args.get("name").and_then(|v| v.as_str()).unwrap_or(""),
    );
    if cleaned.is_empty() {
        return Err(errf("BAD_REQUEST", format!("[API_BAD_REQUEST] fs.createFile(kind={}) 没执行：{}消毒后为空（只剩空格、标点或 `../`）",
            if sandbox { "sandbox" } else { "verilog" }, if sandbox { "电路名" } else { "文件名" })));
    }
    let low = cleaned.to_lowercase();
    let name = if sandbox {
        if low.ends_with(".djs") {
            cleaned
        } else {
            format!("{cleaned}.djs")
        }
    } else if low.ends_with(".v") {
        cleaned
    } else {
        format!("{cleaned}.v")
    };
    // 2026-12-08 真机（D:\VV1）：AI 调 fs.createFile 时把 dir 和 name 都写成
    // 「microcomputer」+「microcomputer/microcpu.v」，落成
    // microcomputer/microcomputer/microcpu.v 的空壳；随后 compile.compileAndShow
    // 编的就是这颗空壳 ⇒ 画布“编译成功但什么都没有”。这里在落笔前拒掉重复前缀，
    // 让调用方立刻改成 dir 留空或 name 只写文件名，而不是静默制造第二颗同名档。
    let dir_prefix = dir_rel.trim_matches('/');
    if !dir_prefix.is_empty() && name.starts_with(&format!("{dir_prefix}/")) {
        return Err(errf("BAD_REQUEST", format!(
            "[API_BAD_REQUEST] fs.createFile 没建：name「{name}」已包含 dir「{dir_prefix}/」前缀——落点会变成「{dir_prefix}/{name}」（重复嵌套同名目录）。dir 留空，或 name 只写文件名/相对 dir 的子路径。"
        )));
    }
    // 跳目录闸在落笔**前面**（同族纪律）；with_tail=true＝落点末段可能撞排除集名
    if !dir_outside {
        let rel_name = if dir_rel.is_empty() {
            name.clone()
        } else {
            format!("{dir_rel}/{name}")
        };
        crate::protocol::refuse_excluded_dirs(&rel_name, "fs.createFile", "建", true)?;
    }
    let dir_path = std::path::PathBuf::from(&dir_abs);
    // 2026-11-07 块一（真机 vv-perm-tiers 实锤）：目标目录不在盘上＝NOT_FOUND 如实说＋指给 fs.createFolder
    // （与 fs.move 的目标目录臂同句同码）——旧形裸落笔撞 os error 3 折 HANDLER_ERROR＝R187 那族
    // 「调用方的路径笔误⛔ 让 HANDLER_ERROR 顶缸」。扩展壳 toolsFs 同臂同句（成对尺钉）。
    if !dir_path.is_dir() {
        // 2026-11-08 小修②：「不在盘上」与「在盘上是文件」两颗真话分开说（同名不同病——
        // 旧形叠成一颗"不在盘上"＝用户照着建夹那句指引跑一圈还是撞墙）。
        if dir_path.is_file() {
            return Err(errf("BAD_REQUEST", format!("[API_BAD_REQUEST] fs.createFile 没建：目标目录 {} 在盘上是**文件**不是目录（路径撞了颗文件——换名或先挪走那颗）",
                if dir_rel.is_empty() { dir_abs.clone() } else { dir_rel.clone() })));
        }
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.createFile 没建：目标目录 {} 不在盘上（建夹是 fs.createFolder 的活）",
            if dir_rel.is_empty() { dir_abs.clone() } else { dir_rel.clone() })));
    }
    if !sandbox {
        if let Some((parent, _)) = name.rsplit_once('/') {
            // 2026-11-08 小修②：中间段被文件挡（'a/b.v' 而 a 是文件）＝点名第几段是哪颗，
            // ⛔ 拿 create_dir_all 的 os error 折 HANDLER_ERROR 顶缸（R187 族：调用方的路径笔误⛔ 让 HANDLER_ERROR 顶）。
            let mut cur = dir_path.clone();
            for (i, seg) in parent.split('/').enumerate() {
                cur.push(seg);
                if cur.is_file() {
                    return Err(errf("BAD_REQUEST", format!("[API_BAD_REQUEST] fs.createFile 没建：路径第 {} 段「{}」在盘上是文件不是目录（撞段那颗＝{}）——换名或先挪走它",
                        i + 1, seg, cur.to_string_lossy())));
                }
            }
            std::fs::create_dir_all(dir_path.join(parent)).map_err(|e| {
                errf(
                    "HANDLER_ERROR",
                    format!(
                        "[API_HANDLER_ERROR] fs.createFile 没建成：子目录 {parent} 建不起来（{e}）"
                    ),
                )
            })?;
        }
    }
    let final_name = crate::protocol::unique_name(&dir_path, &name);
    let target = dir_path.join(&final_name);
    let bytes: Vec<u8> = if sandbox {
        br#"{"cells":[]}"#.to_vec()
    } else {
        // 模板逐字镜像（stem 取**name**（去重前）去后缀、非法字符换_ 后的末段——正本就是这颗，⛔ 换成去重后的名）
        let lown = name.to_lowercase();
        let no_ext = if lown.ends_with(".v") {
            &name[..name.len() - 2]
        } else {
            &name
        };
        let stem = no_ext.replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "_");
        let leaf = stem.rsplit('/').next().unwrap_or(&stem);
        format!("module {leaf} (\n    // input  a,\n    // output y\n);\n\nendmodule\n")
            .into_bytes()
    };
    crate::snapshots::write_with_snapshot(root, &target, &bytes).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!(
                "[API_HANDLER_ERROR] fs.createFile 没建成：{}（{e}）",
                target.to_string_lossy().replace('\\', "/")
            ),
        )
    })?;
    if sandbox && !dir_outside {
        let target_rel = if dir_rel.is_empty() {
            final_name.clone()
        } else {
            format!("{dir_rel}/{final_name}")
        };
        crate::protocol::ensure_dir_meta(root, &crate::protocol::dir_rel_of(&target_rel))?;
        push("siblings");
        push("bindingsChanged");
    }
    let uri = target.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "uri": uri });
    if dir_outside {
        reply["outsideProject"] = json!(uri);
    }
    Ok((reply, carded))
}

/// `fs.createFolder`（§2.3 第二梯队 11/13）的桌面臂：扩展壳 `createFolder` 镜像——段级消毒
/// （`..`/`.`/空段摘走、段首尾空白 trim、非法字符换_＝`sanitize_folder_name` 同一颗；⑦ 起与正本同口径）＋
/// `create_dir_all` 幂等递归建（已在＝no-op 成功，与正本 createDirectory 同下落）。消毒后为空 ⇒ BAD_REQUEST（正本 ToolError 句镜像）；
/// 文件占名 ⇒ HANDLER_ERROR（create_dir_all 的原话折进，⛔ 发明第二码）。dir 缺席＝工程根；dir:''＝根。
/// 回包 `{uri}`——契约脸⛔ ok 键。
fn fs_create_folder_tool(
    root: &Path,
    args: &Value,
    _push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.createFolder", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.createFolder：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let (dir_abs, dir_rel, dir_outside) = match pass.scope_of("dir") {
        Some(s) => (s.abs.clone(), s.rel.clone(), s.outside),
        None => (
            root.to_string_lossy().replace('\\', "/"),
            String::new(),
            false,
        ), // 缺省＝工程根
    };
    let cleaned = crate::protocol::sanitize_folder_name(
        args.get("name").and_then(|v| v.as_str()).unwrap_or(""),
    );
    if cleaned.is_empty() {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.createFolder 没执行：文件夹名消毒后为空（每段都是空格、点或非法字符）"));
    }
    // 跳目录闸在落笔**前面**（同族纪律）；with_tail=true＝建的就是目录
    if !dir_outside {
        let rel_name = if dir_rel.is_empty() {
            cleaned.clone()
        } else {
            format!("{dir_rel}/{cleaned}")
        };
        crate::protocol::refuse_excluded_dirs(&rel_name, "fs.createFolder", "建", true)?;
    }
    let target = std::path::PathBuf::from(&dir_abs).join(&cleaned);
    std::fs::create_dir_all(&target).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!(
                "[API_HANDLER_ERROR] fs.createFolder 没建成：{}（{e}）",
                target.to_string_lossy().replace('\\', "/")
            ),
        )
    })?;
    let uri = target.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "uri": uri });
    if dir_outside {
        reply["outsideProject"] = json!(uri);
    }
    Ok((reply, carded))
}

/// `fs.import`（§2.3 第二梯队 12/13）的桌面臂：扩展壳 `importFromUris` 镜像——落点与**来源**双判
/// （RT-33① 收口：旧判词「sources 天然在工程外＝语义本身」＝任意盘档零审批拷进工程、再由
/// res.readProjectFile 读回＝一条零卡片的任意文件读通道（红队实证审计 MAC 钥匙被整颗搬走）；
/// 现＝sources 逐颗过 outside_gate，工程外源一律上卡）＋跳目录闸在落笔前
/// （⑧ 两壳同批补：destDir 工程内撞排除集＝BAD_REQUEST 一颗不拷——拷进扫描盲区＝幽灵档）；域过滤缺省 v/sv/djs
/// （exts 数组形收货——csv 容错支与正本同代码同死：类型闸只放 array，那支永远走不到）；逐颗源
/// basename 取后缀小写判域、(n) 去重（unique_name 同一颗）、copy_entry_rec 拷（目录源＝递归，在册窄面）；
/// written 工程内＝根相对、外＝绝对斜杠；.djs 落点父目录 ensure_dir_meta（**仅工程内**＝工程内的账）；
/// written 非空 ⇒ push bindingsChanged（正本不域分的广播，镜像跟代码）。destDir/源不在盘上＝拷失败折
/// HANDLER_ERROR（⛔ 发明 NOT_FOUND——正本没有在场预检）。
fn fs_import_tool(
    root: &Path,
    args: &Value,
    push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.import", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.import：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let Some(dscope) = pass.scope_of("destDir").cloned() else {
        return Err(errf(
            "BAD_ARGS",
            "[API_BAD_ARGS] fs.import 缺必填实参：destDir",
        ));
    };
    // 跳目录闸在落笔**前面**（台账移交⑧ 两壳同批补；扩展壳 toolsFs fs.import 同臂）——
    // 拷进排除集目录＝写进扫描盲区（档在盘上而读面全看不见＝幽灵档）。with_tail=true＝落点本身就是目录。
    if !dscope.outside {
        crate::protocol::refuse_excluded_dirs(&dscope.rel, "fs.import", "导入", true)?;
    }
    let allowed: Vec<String> = match args.get("exts") {
        Some(Value::Array(a)) => a
            .iter()
            .filter_map(|v| v.as_str().map(|s| s.to_string()))
            .collect(),
        Some(Value::String(s)) => s.split(',').map(|x| x.trim().to_string()).collect(), // csv 容错支（闸后死路，与正本同形留档）
        _ => vec!["v".to_string(), "sv".to_string(), "djs".to_string()],
    };
    let dir_path = std::path::PathBuf::from(&dscope.abs);
    let mut written: Vec<String> = Vec::new();
    let mut skipped: u64 = 0;
    let mut meta_dirs: Vec<String> = Vec::new();
    let empty: Vec<Value> = Vec::new();
    let sources = args
        .get("sources")
        .and_then(|v| v.as_array())
        .unwrap_or(&empty);
    // 闸已把 sources 逐颗折成 scope（同序）——臂直接用（⛔ 闸折一遍臂又折一遍）；scope.abs＝绝对形。
    let src_scopes: Vec<&Scope> = pass
        .scopes
        .iter()
        .filter(|(a, _)| a == "sources")
        .map(|(_, s)| s)
        .collect();
    for (i, s) in sources.iter().enumerate() {
        let src_abs = match src_scopes.get(i) {
            Some(sc) => sc.abs.clone(),
            None => arg_uri_scope(root, s.as_str().unwrap_or("")).abs, // 闸没折到这颗＝兜底现折（对齐⛔ 漂移）
        };
        let base = src_abs
            .split('/')
            .filter(|seg| !seg.is_empty())
            .last()
            .unwrap_or("imported.v")
            .to_string();
        let ext = base
            .rfind('.')
            .map(|i| base[i + 1..].to_lowercase())
            .unwrap_or_default();
        if !allowed.iter().any(|a| a == &ext) {
            skipped += 1;
            continue;
        }
        let final_name = crate::protocol::unique_name(&dir_path, &base);
        // R456（审查 §3.7）：跳目录闸只查 destDir 不够——落点是 `destDir/basename`，
        // 源文件名本身可能撞排除集（或带排除集段）⇒ 拷进扫描盲区成幽灵档。
        // 与 fs.createFile 同臂：`refuse_excluded_dirs` 扫**拼接后的完整相对落点**。
        // dscope.outside 时跳过是正当的：排除集是工程内扫描口径，工程外落点已过三档审批卡。
        if !dscope.outside {
            let rel_of_dest = if dscope.rel.is_empty() {
                final_name.clone()
            } else {
                format!("{}/{}", dscope.rel, final_name)
            };
            crate::protocol::refuse_excluded_dirs(&rel_of_dest, "fs.import", "导入", true)?;
        }
        let dest = dir_path.join(&final_name);
        // fs.import 的语料案不含链接，links 在这里只做「不静默吞」的显式收下：
        // 真出现链接也随 walk_subtree 的「不跟」纪律跳过，回包形状保持不变。
        let (_bytes, _links) = copy_entry_rec(std::path::Path::new(&src_abs), &dest)?;
        if dscope.outside {
            written.push(dest.to_string_lossy().replace('\\', "/"));
        } else {
            let rel = if dscope.rel.is_empty() {
                final_name.clone()
            } else {
                format!("{}/{}", dscope.rel, final_name)
            };
            if ext == "djs" {
                meta_dirs.push(crate::protocol::dir_rel_of(&rel));
            }
            written.push(rel);
        }
    }
    if !dscope.outside {
        meta_dirs.sort();
        meta_dirs.dedup();
        for d in meta_dirs {
            crate::protocol::ensure_dir_meta(root, &d)?; // 目录有部件就有表（缺席才建）
        }
    }
    if !written.is_empty() {
        push("bindingsChanged");
    }
    let mut reply = json!({ "written": written, "skipped": skipped });
    if dscope.outside {
        reply["outsideProject"] = json!(dscope.rel); // outsideMark(s) 无产物 at → 被判定的落点串（工程外 scope 的 rel＝绝对斜杠）
    }
    Ok((reply, carded))
}

/// R496（升面批 1/2）：`fs.copyPath` 的桌面 MCP 臂——工程内一颗的**绝对路径**写进系统剪贴板。
/// 实体＝`protocol::clipboard_write_text`（读侧 `clipboard_read_text` 的孪生）；路径折叠走
/// `arg_uri_rel`（扩展壳 argUri 的桌面镜像：根相对/fsPath/file: uri 全收，空或整串空白＝BAD_ARGS）。
/// ⚠ 与扩展壳（`vscode.env.clipboard.writeText`）同形两点：**无在场预检**（copyPath 的语义＝
/// 要路径不要档——指名一颗不在的，路径照样进剪贴板，两壳同脸）；回包 `path`＝正斜杠绝对形。
/// ⚠ 在册分岔：工程外 uri 在这具壳 BAD_ARGS 拒（argUri 放行工程外——res.readBindingTables 同族）；
/// 剪贴板被占/非 Windows 折 HANDLER_ERROR/UNSUPPORTED（扩展壳 writeText 无失败面＝桌面真话多一支）。
fn fs_copy_path_tool(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let raw = args.get("uri").and_then(|v| v.as_str()).unwrap_or("");
    let rel = arg_uri_rel(root, raw, "fs.copyPath")?;
    let abs = root.join(&rel);
    // R21（15 号档·读面链接逃逸）：rpc 孪生 copy_path_at 的两道闸都在场（src 只读支/dst 写支），
    // 这具 mcp 臂此前只有词法＝同颗工具两壳两闸的分岔。剪贴板虽只收路径串，「指根外真落点」的
    // 路径照样⛔ 静默进剪贴板（agent 拿去即引导穿越）。只读支（alias_gate=false）：根内链接指
    // 根内＝路径照进；「无在场预检」承诺不破——不在盘的路径沿父链解到最近在盘层，父链无逃逸＝照过。
    crate::protocol::refuse_link_escape(root, &abs, "fs.copyPath", "拷", false)
        .map_err(|e| ("BAD_REQUEST".to_string(), e))?;
    crate::protocol::clipboard_write_text(&abs.to_string_lossy())
        .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e))?;
    Ok(json!({ "path": abs.to_string_lossy().replace('\\', "/") }))
}

/// R496（升面批 2/2）：`fs.revealInOS` 的桌面 MCP 臂——把工程内一颗在系统文件管理器里亮出来。
/// 实体＝`protocol::reveal_in_os_mcp`（同一颗 `reveal_path_at` 臂：空白拒/在场 NOT_FOUND/
/// `explorer /select,`/⛔ wait，SpawnFx 五颗 panic 针＋真 open_path）；回包按契约 returns
/// 剥 path 回显只交 `{ok:true}`（扩展壳 handler 同形）。uri 折根相对归 `arg_uri_rel`（同上）。
/// ⚠ 在册分岔：在场预检 NOT_FOUND（扩展壳 revealFileInOS 不预检——桌面加查＝agent 拿真话
/// 而⛔ 哑巴 ok）；工程外 uri BAD_ARGS（同 fs.copyPath 那条）。
fn fs_reveal_in_os_tool(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let raw = args.get("uri").and_then(|v| v.as_str()).unwrap_or("");
    let rel = arg_uri_rel(root, raw, "fs.revealInOS")?;
    crate::protocol::reveal_in_os_mcp(root, &rel)
        .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e))
}

/// `compile.compileAndShow`（§2.3 第二梯队 13/13）的桌面臂：扩展壳正本只走 `relOrBadArgs`——
/// **形状闸归 api_rel 同一颗**（缺/绝对/盘符/`..` 穿越 ⇒ BAD_ARGS 逐字同判）；后缀/在场/跳目录
/// **不预检**（编译错误归画布报，两壳同脸）。缺 path＝BAD_ARGS 诚实拒：桌面壳读不到活动编辑器
/// （via:'activeEditor' 支在这具壳没有对应物），⛔ 拿当前文档槽猜一颗（current_doc 是画布文档⛔ 是
/// "活动文本编辑器"）。效应只有一发 `open`——生产＝emit ideOpen push（前端 ideOpenDock → ideBus 换格，
/// 画布首帧自动编译）；台架＝记录器。幂等（重推覆盖）。`focus:false`＝AI 编译只换画布内容、
/// 不抢用户当前焦点（真机：每编一次就把正在打字的格拽回画布＝“无法点击其他区域”）。
/// 回包仍只有 `{via:"path"}`（契约脸）——**不是**编译结果；AI 不得据此宣称“编译成功”，
/// 空图/失败看画布 Problems 与 `.vv/logs/compile.log`。
fn compile_and_show_tool(
    root: &Path,
    args: &Value,
    open: &mut dyn FnMut(&str),
) -> Result<(Value, bool), String> {
    let Some(raw) = args.get("path") else {
        return Err(errf("BAD_ARGS",
            "[API_BAD_ARGS] compile.compileAndShow 缺 path：桌面壳读不到活动编辑器（via:'activeEditor' 支在这具壳没有对应物）——显式给根相对的编译域源档，如 \"top.v\"；要编译画布当前文档直接点画布工具条"));
    };
    let rel = crate::protocol::api_rel(raw.as_str().unwrap_or(""))?;
    let _ = root; // 效应不碰盘（画布自取源编译）——根只参与签名同族形状
    open(&rel);
    Ok((json!({ "via": "path" }), false))
}

/// `fs.delete`（§2.3 第二梯队 7/13）的桌面臂。正本＝扩展壳 deleteEntry＋approvalWhen 的降级预检：
/// 工程内＝先快照后删（留版失败→降级卡→点头才无网删——桌面 RPC 那颗 delete_path_at 是「留版失败整颗拒删」，
/// 那是 UI 线的更严口径，这颗跟契约脸 `{snapshot, snapshotDegraded?}`）；工程外＝三档闸收（快照网只兜工程内——
/// 那颗⛔ 是这颗工程的账，snapshots.rs①在册）。随迁：文件 migrate_file_ref(→None)／目录 migrate_prefix(→None)
/// ＋桌面自家 roles_forget（孤儿角色条目随清）。
/// ⚠ 在册分岔两处：桌面**永久删**（Rust 无回收站 API——快照网就是回退网）；工程外目标⛔ 留版（同上①）。
fn fs_delete_tool(
    root: &Path,
    args: &Value,
    push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.delete", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.delete：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.delete 缺必填实参：uri"));
    };
    let target = std::path::PathBuf::from(&scope.abs);
    // 跳目录闸在在场判断**前面**（copy_path_at/delete_path_at 同族那条纪律：名字在跳目录集里＝
    // 连「在不在盘上」都⛔ 泄漏）。with_tail=true：删的末段可能就是目录（排除集都是目录名，文件尾段撞不上）。
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.delete", "删", true)?;
    }
    if !target.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("[API_NOT_FOUND] fs.delete 没删：{} 不在盘上", scope.rel),
        ));
    }
    let is_dir = target.is_dir();
    // 降级预检（工程内才查——快照网只兜工程内）：目录树读不全／成员颗数超帽。
    // ⚠ 桌面网**没有**单颗字节帽（snapshots.rs 一族从不按字节拒——write_with_snapshot 同）⇒ 大文件照留版，
    //    ⛔ 学扩展壳那颗 2MB 预检喊降级（喊了而网其实兜得住＝假降级）。降级只在真读不动/树帽到场。
    let mut degraded: Option<String> = None;
    let mut tree: Vec<std::path::PathBuf> = Vec::new(); // 目录支：留版用的根相对名清单
    if !scope.outside {
        if is_dir {
            let mut files: Vec<(String, u64)> = Vec::new();
            let mut dirs_seen = 0usize;
            if let Err(e) = crate::protocol::walk_subtree(
                &scope.rel,
                &target,
                0,
                &mut files,
                &mut dirs_seen,
                &mut Vec::new(),
                &mut Vec::new(),
            ) {
                degraded = Some(format!("目录树读不全（{e}）"));
            } else if files.len() > crate::protocol::COPY_FILES_CAP {
                degraded = Some(format!(
                    "目录含 {} 颗文件超帽 {}",
                    files.len(),
                    crate::protocol::COPY_FILES_CAP
                ));
            } else {
                tree = files
                    .iter()
                    .map(|(r, _)| std::path::PathBuf::from(r))
                    .collect();
            }
        } else if let Err(e) = std::fs::metadata(&target) {
            degraded = Some(format!("读不到（{e}）"));
        }
    }
    // 降级 ⇒ 同一颗二值卡（⚠ warn 行＝原因串；扩展壳 approvalWhen 的 {note: degraded} 支同位）
    let mut carded2 = carded;
    if let Some(why) = &degraded {
        let facts = crate::approval::facts_for("fs.delete", args);
        if ask(&facts, why, AskKind::WarnBinary) == "allow" {
            carded2 = true;
        } else {
            return Err(errf("NOT_APPROVED", "[API_NOT_APPROVED] fs.delete：用户未批准——快照不可用还想删，得人明着点头；不要循环重试"));
        }
    }
    // 删（留版三支：工程内未降级＝留版删；降级＝卡批后**无网**删（降级那句「没有回退网兜底」必须是真的——
    //    ⛔ 喊了降级又悄悄留版＝假警示）；工程外＝直删）
    let mut snapshot = Value::Null;
    if scope.outside || degraded.is_some() {
        if is_dir {
            std::fs::remove_dir_all(&target)
        } else {
            std::fs::remove_file(&target)
        }
        .map_err(|e| {
            errf(
                "HANDLER_ERROR",
                format!("[API_HANDLER_ERROR] fs.delete 没删成：{}（{e}）", scope.rel),
            )
        })?;
    } else if is_dir {
        snapshot = crate::snapshots::delete_tree_with_snapshot(root, &target, &tree)
            .map(|seq| json!(seq))
            .map_err(|e| {
                errf(
                    "HANDLER_ERROR",
                    format!(
                        "[API_HANDLER_ERROR] fs.delete 没删成：留版/删除中途失败（{e}）——盘上原样"
                    ),
                )
            })?;
    } else {
        snapshot = crate::snapshots::delete_with_snapshot(root, &target)
            .map(|s| match s {
                Some(seq) => json!(seq),
                None => Value::Null,
            })
            .map_err(|e| {
                errf(
                    "HANDLER_ERROR",
                    format!(
                        "[API_HANDLER_ERROR] fs.delete 没删成：留版/删除中途失败（{e}）——盘上原样"
                    ),
                )
            })?;
    }
    // 随迁（工程内才跑；G1 双路＋桌面自家 roles）
    if !scope.outside {
        if is_dir {
            crate::protocol::migrate_prefix(root, &scope.rel, None)?;
        } else {
            crate::protocol::migrate_file_ref(root, &scope.rel, None)?;
            crate::protocol::roles_forget(root, &scope.rel)?;
        }
        if is_dir || crate::protocol::ext_of(&scope.rel) == "djs" {
            push("siblings");
        }
        push("bindingsChanged");
    }
    let mut reply = json!({ "ok": true, "snapshot": snapshot });
    if let Some(why) = degraded {
        reply["snapshotDegraded"] = json!(why);
    }
    if scope.outside {
        reply["outsideProject"] = json!(scope.abs);
    }
    Ok((reply, carded2))
}

/// `fs.move`（§2.3 第二梯队 6/13）的桌面臂：扩展壳 `moveToFile` 镜像——目标目录内 `(n)` 去重
/// （`unique_name` 同一颗）、目录移进自己子树当场拒、原地移动＝no-op 直回（⛔ 白跑顺延把 `parts` 改成
/// 「parts (2)」）；随迁＝两颗都在工程内才跑（文件 migrate_file_ref＋roles 跟键／目录 migrate_prefix）。
/// 工程外目标（在册分岔与 fs.rename 同一条）：盘操作照走、随迁⛔ 跑；任一颗在外 ⇒ outsideProject 标产物。
fn fs_move_tool(
    root: &Path,
    args: &Value,
    push: &dyn Fn(&str),
    ask: &dyn Fn(&Value, &str, AskKind) -> String,
) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.move", args, ask)? else {
        return Err(errf(
            "HANDLER_ERROR",
            "fs.move：闸没收也没放（outside_targets_of 名册与闸分家）",
        ));
    };
    let carded = pass.approved_by_card;
    let (Some(src_scope), Some(dst_scope)) = (pass.scope_of("src"), pass.scope_of("destDir"))
    else {
        return Err(errf(
            "BAD_ARGS",
            "[API_BAD_ARGS] fs.move 缺必填实参：src/destDir",
        ));
    };
    let src_abs = std::path::PathBuf::from(&src_scope.abs);
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；两端末段都可能是目录
    if !src_scope.outside {
        crate::protocol::refuse_excluded_dirs(&src_scope.rel, "fs.move", "移", true)?;
    }
    if !dst_scope.outside {
        crate::protocol::refuse_excluded_dirs(&dst_scope.rel, "fs.move", "移", true)?;
    }
    if !src_abs.exists() {
        return Err(errf(
            "NOT_FOUND",
            format!("[API_NOT_FOUND] fs.move 没移：{} 不在盘上", src_scope.rel),
        ));
    }
    let dst_dir = std::path::PathBuf::from(&dst_scope.abs);
    if !dst_dir.is_dir() {
        return Err(errf(
            "NOT_FOUND",
            format!(
                "[API_NOT_FOUND] fs.move 没移：目标目录 {} 不在盘上（建夹是 fs.createFolder 的活）",
                dst_scope.rel
            ),
        ));
    }
    let is_dir = src_abs.is_dir();
    let name = src_scope
        .abs
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .to_string();
    // 自环拒（目录移进自己/子树）——比的是归一后的绝对形，Windows 大小写不敏感同判
    let src_low = format!("{}/", src_scope.abs.to_lowercase());
    if is_dir
        && (dst_scope.abs.eq_ignore_ascii_case(&src_scope.abs)
            || dst_scope.abs.to_lowercase().starts_with(&src_low))
    {
        return Err(errf(
            "BAD_REQUEST",
            format!(
                "[API_BAD_REQUEST] fs.move 没执行：不能把目录「{name}」移动到它自己或它的子目录里"
            ),
        ));
    }
    // 原地 no-op（⛔ 白跑 (n) 顺延）——父目录同＝回源址
    let src_parent = src_scope.abs.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
    if dst_scope.abs.eq_ignore_ascii_case(src_parent) {
        push("bindingsChanged"); // 扩展壳 handler 无条件广播（原地 no-op 那支也发——同形照收）
        let mut reply = json!({ "uri": src_scope.abs });
        if src_scope.outside || dst_scope.outside {
            reply["outsideProject"] = json!(src_scope.abs);
        }
        return Ok((reply, carded));
    }
    let final_name = crate::protocol::unique_name(&dst_dir, &name);
    let target_abs = dst_dir.join(&final_name);
    std::fs::rename(&src_abs, &target_abs).map_err(|e| {
        errf(
            "HANDLER_ERROR",
            format!(
                "[API_HANDLER_ERROR] fs.move 没移成：{} → {}（{e}）",
                src_scope.rel, dst_scope.rel
            ),
        )
    })?;
    let target_slash = target_abs.to_string_lossy().replace('\\', "/");
    if !src_scope.outside && !dst_scope.outside {
        let new_rel = format!("{}/{final_name}", dst_scope.rel)
            .trim_start_matches('/')
            .to_string();
        let new_rel = if dst_scope.rel.is_empty() {
            final_name.clone()
        } else {
            new_rel
        };
        if is_dir {
            crate::protocol::migrate_prefix(root, &src_scope.rel, Some(&new_rel))?;
        } else {
            crate::protocol::migrate_file_ref(root, &src_scope.rel, Some(&new_rel))?;
            crate::protocol::roles_follow_rename(root, &src_scope.rel, &new_rel)?;
        }
        if is_dir
            || crate::protocol::ext_of(&src_scope.rel) == "djs"
            || crate::protocol::ext_of(&new_rel) == "djs"
        {
            push("siblings");
        }
        push("bindingsChanged");
    }
    let mut reply = json!({ "uri": target_slash });
    if src_scope.outside || dst_scope.outside {
        reply["outsideProject"] = json!(target_slash);
    }
    Ok((reply, carded))
}

/// `bindings.complete`（§2.3 第二梯队 3/13）的桌面臂：扩展壳那颗 handler 的组装镜像——
/// 扫描＝`instance_hits_full`（bindings.audit 同一把尺，audit 口径：已录⛔ 进 hits）；
/// 落表＝`protocol::complete_from_hits_at`（completeFromHits 镜像；零张＝零写，推送照发）。
/// 回包＝契约那颗 `{written:string[], hits:number}`（written＝根相对形状的「host::inst → file」串列）。
fn bindings_complete_tool(root: &Path, push: &dyn Fn(&str), args: &Value) -> Result<Value, String> {
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))?;
    let (hits, _unexpanded) = instance_hits_full(root, &doc_rel);
    let written = crate::protocol::complete_from_hits_at(
        root,
        push,
        &doc_rel,
        &hits,
        (crate::gates::SUBJECT_AGENT, "mcp"),
    )?;
    Ok(json!({ "written": written, "hits": hits.len() }))
}

/// `compile.completeBindings`（§2.3 第二梯队 4/13）的桌面臂：扩展壳 toolsDomain.ts 那颗的镜像——
/// 与 bindings.complete 同一组装（扫描 instance_hits_full＋落表 complete_from_hits_at），差在两颗：
/// ① 可带 `hits` 预取对（auditBindings 的产出回喂＝精控重放；**空数组＝照扫**，扩展壳 `prefetched.length` 判据同形）；
/// ② 回包带 truncated/unexpanded——`truncated` 是**布尔**（unexpanded>0 折的，R196：同名异型尺抓过 number 形），
///    `unexpanded` 才是还剩几颗没展开的那颗数。
/// H2（账本卷七十九）：预取对**逐颗形状闸先行**（`protocol::hits_shape_error`＝扩展壳 `hitsShapeError`
/// 的镜像）——旧形 `str_of` 把数字 ctx 消毒成 "42" ⇒ 幽灵键 `42::adder` 真落表还回 ok:true。
/// 坏一颗＝BAD_ARGS 整枪拒（⛔ 静默跳过、⛔ 折怪名落表），句与扩展壳 ToolError 同串。
fn compile_complete_bindings_tool(
    root: &Path,
    push: &dyn Fn(&str),
    args: &Value,
) -> Result<Value, String> {
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))?;
    let raw_hits: Vec<Value> = args
        .get("hits")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if let Some(why) = crate::protocol::hits_shape_error(&raw_hits) {
        return Err(crate::protocol::errf(
            "BAD_ARGS",
            format!("compile.completeBindings 没动：{why}；已拒这一枪没动盘"),
        ));
    }
    let prefetched: Vec<(String, String, String)> = raw_hits
        .iter()
        .map(|h| {
            (
                crate::protocol::str_of(h.get("ctx").unwrap_or(&Value::Null)),
                crate::protocol::str_of(h.get("name").unwrap_or(&Value::Null)),
                crate::protocol::str_of(h.get("file").unwrap_or(&Value::Null)),
            )
        })
        .collect();
    let (pairs, unexpanded) = if !prefetched.is_empty() {
        (prefetched, 0) // 预喂＝调用方自担完整（没有"还剩几颗没展开"可说）
    } else {
        instance_hits_full(root, &doc_rel)
    };
    let written = crate::protocol::complete_from_hits_at(
        root,
        push,
        &doc_rel,
        &pairs,
        (crate::gates::SUBJECT_AGENT, "mcp"),
    )?
    .len();
    Ok(
        json!({ "doc": doc_rel, "scanned": pairs.len(), "written": written,
        "truncated": unexpanded > 0, "unexpanded": unexpanded }),
    )
}

/// `bindings.get`（mcp 面）的回包＝牌与契约那颗 `{ bindings: … }`。
/// R301／#193：旧形交的是**裸图**（把 `bindings_chain` 的 map 直接当回包），而牌与契约都写 `bindings:Record<string,string>`
/// ＝R198 当年只把牌从 `bindings:object` 改细、⛔ 把回包一起改细（名册 413「改了话而⛔ 改那件事」）。
fn bindings_get_json(root: &Path, args: &Value) -> Value {
    let chain = crate::protocol::bindings_chain(
        root,
        args.get("doc").and_then(|v| v.as_str()).unwrap_or(""),
    );
    json!({ "bindings": Value::Object(chain) })
}

/// `circuits.list`（mcp 面）＝牌与契约那颗 `{circuits:[…]}`：根表 circuits 段现读、排序交回
/// （扩展壳 `[...getCircuitsSet()].sort()` 同语义；表不在场＝空名单，读面⛔ 拒）。
fn circuits_list_json(root: &Path) -> Value {
    // 成员口径照扩展壳 readMetaAt 的 `.map(String)`：非字符串元也折成串（str_of＝那份宽松镜像）；
    // 空串（null 折出来的）⛔ 进名单——那是脏数据，不是名字。
    let mut circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
        .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
        .unwrap_or_default()
        .iter()
        .map(|v| crate::protocol::str_of(v))
        .filter(|s| !s.is_empty())
        .collect();
    circuits.sort();
    json!({ "circuits": circuits })
}

/// `res.listProject`／`res.listSandbox`（mcp 面）的回包＝牌与契约那颗 `{files:[{name,kb}],folders}`。
/// kb 折算照扩展壳 `Math.round(size / 102.4) / 10`（一位小数）；走树实体＝protocol::project_store_walk。
fn res_list_tree_json(root: &Path, exts: &[&str]) -> Value {
    let (files, folders) = crate::protocol::project_store_walk(root, exts);
    json!({
        "files": files.iter().map(|(name, size)| json!({ "name": name, "kb": (*size as f64 / 102.4).round() / 10.0 })).collect::<Vec<Value>>(),
        "folders": folders,
    })
}

/// `res.readProjectFile`（mcp 面）：读工程根下的文本文件。三码归位与扩展壳逐字同句
/// （`toolsDomain.ts` 那颗是错误契约 v2 的样板：穿越＝调用方 BAD_ARGS、查无＝现场 NOT_FOUND、
/// 目录＝BAD_ARGS、过大＝TOO_LARGE）。解码＝UTF-8 lossy（TextDecoder 同义）。帽＝2MB（读帽正本
/// `SOURCE_READ_CAP_BYTES`，与扩展壳那颗 `2 * 1024 * 1024` 同值——旧值 256KB 的分家账见 N4 那笔）。
fn res_read_project_file(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let raw = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
    let rel = crate::protocol::api_rel(raw).map_err(|e| ("BAD_ARGS".to_string(), e))?;
    // RT-21（红队 2026-11-08 实证）：凭据档拒读——旧形照读照给＝明文钥匙进 agent 上下文。
    // 拒读那一枪走标准 Err 路落账（verdict=denied，note＝拒句＝点名哪颗档）＝裁断第②条天然满足。
    if crate::protocol::is_credential_path(&rel) {
        return Err((
            "CREDENTIAL_FILE".into(),
            crate::protocol::errf("CREDENTIAL_FILE", crate::protocol::credential_refusal(&rel)),
        ));
    }
    let path = root.join(&rel);
    // R21（15 号档·读面链接逃逸）：api_rel 只垫词法层——工程内预置 junction/symlink 指根外时
    // metadata/read 全跟链接＝工程外任意档读进 agent 上下文（RT-21 凭据闸按**请求名**判，链接
    // 改名＝绕过）。写面 05-P2-1 家族普查清的是写臂；读面这里补同一颗闸的只读支（alias_gate=false：
    // 根内链接指根内＝反例照过；解不出真落点＝BAD_REQUEST，与写面同码）。
    crate::protocol::refuse_link_escape(root, &path, "res.readProjectFile", "读", false)
        .map_err(|e| ("BAD_REQUEST".to_string(), e))?;
    let meta = std::fs::metadata(&path).map_err(|_| {
        (
            "NOT_FOUND".to_string(),
            crate::protocol::errf("NOT_FOUND", format!("「{rel}」查无此档")),
        )
    })?;
    if meta.is_dir() {
        return Err((
            "BAD_ARGS".into(),
            crate::protocol::errf("BAD_ARGS", format!("「{rel}」是目录不是文件")),
        ));
    }
    if meta.len() > crate::protocol::SOURCE_READ_CAP_BYTES {
        return Err((
            "TOO_LARGE".into(),
            crate::protocol::errf(
                "TOO_LARGE",
                format!("文件过大（{}B > 2MB）：不整读", meta.len()),
            ),
        ));
    }
    let bytes = std::fs::read(&path).map_err(|e| {
        (
            "HANDLER_ERROR".to_string(),
            crate::protocol::errf("HANDLER_ERROR", format!("读 {rel} 失败：{e}")),
        )
    })?;
    Ok(json!({ "path": rel, "size": meta.len(), "content": String::from_utf8_lossy(&bytes) }))
}

/// `res.readBindingTables` 那张**单表帽**的两颗数（正本＝扩展壳 toolsDomain.ts 同名常数；帽值对账见
/// 本颗的行为格与 tauriMirror 既有口径）。字节一律按 JSON 序列化的 UTF-8 长度数（jsonUtf8Bytes 同义）。
const BINDING_TABLE_BYTES_CAP: usize = 32 * 1024;
const BINDING_TABLE_KEY_CAP: usize = 200;

/// `capBindingTable` 镜像：一层的绑定表按帽切，交回看得懂的截断（哪顶帽真绑住了它）。
/// 先咬字节帽：超 32KB → 键超 200 先切到 200（capHit='keys'）；仍超则折半到装得下（capHit='bytes'）。
/// ⚠ 键序＝serde_json 的排序序（与桌面 bindings.get 既有口径一致；扩展壳按文件插入序——>200 键
///   边缘两壳切出的**子集**可能不同，颗数与字节数两壳同值；这格分岔与 bindings.get 同批登记在册）。
fn cap_binding_table(
    bindings: &serde_json::Map<String, Value>,
) -> (
    serde_json::Map<String, Value>,
    usize,
    usize,
    usize,
    Option<&'static str>,
) {
    let byte_len = |o: &serde_json::Map<String, Value>| {
        serde_json::to_string(&Value::Object(o.clone()))
            .map(|s| s.len())
            .unwrap_or(0)
    };
    let keys: Vec<String> = bindings.keys().cloned().collect();
    let slice = |n: usize| -> serde_json::Map<String, Value> {
        keys.iter()
            .take(n)
            .map(|k| (k.clone(), bindings.get(k).cloned().unwrap_or(Value::Null)))
            .collect()
    };
    let mut take = keys.len();
    let mut cap_hit: Option<&'static str> = None;
    if byte_len(&slice(take)) > BINDING_TABLE_BYTES_CAP {
        if take > BINDING_TABLE_KEY_CAP {
            take = BINDING_TABLE_KEY_CAP;
            cap_hit = Some("keys");
        }
        while take > 1 && byte_len(&slice(take)) > BINDING_TABLE_BYTES_CAP {
            take = ((take + 1) / 2).max(1); // Math.ceil(take/2) 的整数形
            cap_hit = Some("bytes");
        }
    }
    let kept = slice(take);
    let bytes = byte_len(&kept);
    (kept, keys.len(), take, bytes, cap_hit)
}

/// `res.readBindingTables`（mcp 面）：链上每一层 `.verilogviz.json` 的原文（bindings.get 只给合并结果）。
/// doc（或 dir）→ dirChain **逆序**＝根→文档目录逐层读；表缺席那层交 exists:false（⛔ 当错误）。
/// 穿越闸＝api_rel 同一条规则（`..` 段会把链拉进工程外——这格与扩展壳**分岔在册**：扩展壳此颗漏了
/// sanitizeRel（joinPath 会顺着 `..` 读工程外），桌面⛔ 跟着漏；分岔点＝坏实参在桌面吃 BAD_ARGS）。
fn res_read_binding_tables(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let doc = match args.get("doc").and_then(|v| v.as_str()) {
        Some(d) => d.to_string(),
        None => match args.get("dir") {
            // `${dir}/_`；dir 显式空串时 TS 拼出 '/_'（dirChain 等价于 '_'），这里直给 '_'
            //（api_rel 拒前导 '/'——同一颗链两种拼法在 TS 同义，取能过闸的那颗）。
            Some(d) => {
                let d = crate::protocol::str_of(d);
                if d.is_empty() {
                    "_".to_string()
                } else {
                    format!("{d}/_")
                }
            }
            None => "_".to_string(),
        },
    };
    let doc = crate::protocol::api_rel(&doc).map_err(|e| ("BAD_ARGS".to_string(), e))?;
    // R21（15 号档·读面链接逃逸）：链上每层 meta_table_at 都跟链接读（某层是 junction ⇒ 根外
    // .verilogviz.json 整份进上下文）。闸打**文档目录**一层就够——canonicalize 解的是整条链，
    // 目录真落在根内 ⇒ 链上每一层祖先也都在根内（canon 前缀关系）。
    crate::protocol::refuse_link_escape(
        root,
        &root.join(crate::protocol::dir_rel_of(&doc)),
        "res.readBindingTables",
        "读",
        false,
    )
    .map_err(|e| ("BAD_REQUEST".to_string(), e))?;
    // dirChain(doc) 逆序＝根→文档目录（近层在后，与合并序同向）
    let mut chain: Vec<String> = Vec::new();
    let mut cur = crate::protocol::dir_rel_of(&doc);
    loop {
        chain.push(cur.clone());
        if cur.is_empty() {
            break;
        }
        cur = match cur.rfind('/') {
            Some(i) => cur[..i].to_string(),
            None => String::new(),
        };
    }
    chain.reverse();
    let mut layers: Vec<Value> = Vec::new();
    let mut truncated = false;
    let mut dropped = 0usize;
    for dir in &chain {
        let label = if dir.is_empty() {
            "/".to_string()
        } else {
            dir.clone()
        };
        let path = crate::protocol::meta_path(dir);
        let Some(meta) = crate::protocol::meta_table_at(root, dir) else {
            layers.push(json!({ "dir": label, "path": path, "exists": false }));
            continue;
        };
        let bindings = meta
            .get("bindings")
            .and_then(|b| b.as_object())
            .cloned()
            .unwrap_or_default();
        let (kept, total, included, bytes, cap_hit) = cap_binding_table(&bindings);
        if included < total {
            truncated = true;
            dropped += total - included;
        }
        let circuits = meta
            .get("circuits")
            .and_then(|c| c.as_array())
            .cloned()
            .unwrap_or_default();
        let extra_keys: Vec<String> = meta
            .as_object()
            .map(|o| {
                o.keys()
                    .filter(|k| k.as_str() != "circuits" && k.as_str() != "bindings")
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        layers.push(json!({
            "dir": label, "path": path, "exists": true, "circuits": circuits,
            "bindings": Value::Object(kept),
            "bindingsTotal": total, "bindingsIncluded": included, "bindingsBytes": bytes,
            "capHit": cap_hit, "extraKeys": extra_keys,
        }));
    }
    Ok(json!({ "chain": layers, "truncated": truncated, "droppedKeys": dropped }))
}

/// `compile.closure`（mcp 面）：.v 入口的编译依赖闭包＝牌与契约那颗 `{topModule, files, bindingErrors}`
/// （⛔ 文件内容——契约写明）。实体＝protocol::closure_job（`shared/compileClosure.buildClosure` 的全量镜像，
/// R152 绑定权威：未显式绑定的实例进 bindingErrors）。
fn compile_closure_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = arg_uri_rel(
        root,
        args.get("uri").and_then(|v| v.as_str()).unwrap_or(""),
        "compile.closure",
    )?;
    let job = crate::protocol::closure_job(root, &rel);
    Ok(json!({
        "topModule": job.top_module,
        "files": job.files.iter().map(|(n, _)| json!(n)).collect::<Vec<Value>>(),
        "bindingErrors": job.binding_errors,
    }))
}

/// `bindings.explain`（mcp 面）：单实例解析轨迹——这颗实例**为什么**解析成这个文件。
/// 逐层轨迹＝闭包合并查表的镜像（前缀键先于裸键、近层压远层、键值按层折叠）；终点检查与
/// closureOf 同款分岔（在否/含不含该模块/djs 可不可解析/在不在 circuits 名单）。
/// 判据全部走共享镜像件（normalize_part_name／resolve_layer_value／djs_celltypes／parse_verilog_*），⛔ 第二套。
fn bindings_explain_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let doc = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let inst = args
        .get("instance")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    // ① 文档可读性
    let text = match std::fs::read_to_string(root.join(&doc)) {
        Ok(t) => t,
        Err(_) => {
            return Ok(
                json!({ "doc": doc, "instance": inst, "verdict": "DOC_UNREADABLE",
            "hint": format!("读不到「{doc}」：路径按根相对给；res.listProject / res.listSandbox 可列真名") }),
            )
        }
    };
    // ② 实例在场性（解析器眼里；文档本身坏＝跳过此检交给轨迹说话）
    let is_djs = doc.to_lowercase().ends_with(".djs");
    let mut declared: Vec<String> = Vec::new();
    let mut declared_ok = true;
    if is_djs {
        match serde_json::from_str::<Value>(&text) {
            Ok(d) => declared = crate::protocol::djs_celltypes(&d),
            Err(_) => declared_ok = false,
        }
    } else {
        declared = crate::protocol::parse_verilog_instances(&text);
    }
    if declared_ok && !declared.is_empty() && !declared.contains(&inst) {
        return Ok(
            json!({ "doc": doc, "instance": inst, "verdict": "NO_SUCH_INSTANCE",
            "instances": declared.iter().take(50).cloned().collect::<Vec<_>>(),
            "hint": format!("解析器眼里「{doc}」没有这颗实例；先对名字（res.parseFile 可看解析原样输出）") }),
        );
    }
    // ③ 逐层轨迹（近→远；与闭包同尺：`merged[`${doc}::${inst}`] ?? merged[inst]`）
    let mut chain: Vec<String> = Vec::new();
    let mut cur = crate::protocol::dir_rel_of(&doc);
    loop {
        chain.push(cur.clone());
        if cur.is_empty() {
            break;
        }
        cur = match cur.rfind('/') {
            Some(i) => cur[..i].to_string(),
            None => String::new(),
        };
    }
    let merged_key = format!("{doc}::{inst}");
    let mut tried: Vec<Value> = Vec::new();
    let mut hit: Option<Value> = None;
    let mut hit_folded = String::new();
    for dir in &chain {
        let layer = if dir.is_empty() { "/" } else { dir.as_str() };
        let Some(meta) = crate::protocol::meta_table_at(root, dir) else {
            tried.push(
                json!({ "layer": layer, "key": merged_key, "keyKind": "prefix", "hit": false }),
            );
            tried.push(json!({ "layer": layer, "key": inst, "keyKind": "bare", "hit": false }));
            continue;
        };
        let bindings = meta
            .get("bindings")
            .and_then(|b| b.as_object())
            .cloned()
            .unwrap_or_default();
        for (k, v) in &bindings {
            let Some(at) = k.rfind("::") else { continue };
            if &k[at + 2..] != inst {
                continue;
            }
            let folded_key = format!(
                "{}{}",
                crate::protocol::resolve_layer_value(
                    dir,
                    &crate::protocol::normalize_part_name(&k[..at])
                ),
                &k[at..]
            );
            let is_hit = folded_key == merged_key;
            let mut row = json!({ "layer": layer, "key": k, "keyKind": "prefix", "hit": is_hit });
            if folded_key != *k {
                row.as_object_mut()
                    .unwrap()
                    .insert("foldedKey".to_string(), json!(folded_key));
            }
            tried.push(row);
            if is_hit && hit.is_none() {
                let raw = crate::protocol::str_of(v);
                hit_folded = crate::protocol::resolve_layer_value(
                    dir,
                    &crate::protocol::normalize_part_name(&raw),
                );
                hit = Some(
                    json!({ "layer": layer, "key": k, "keyKind": "prefix", "raw": raw, "folded": hit_folded.clone() }),
                );
            }
        }
    }
    if hit.is_none() {
        for dir in &chain {
            let layer = if dir.is_empty() { "/" } else { dir.as_str() };
            let meta = crate::protocol::meta_table_at(root, dir);
            let bare = meta
                .as_ref()
                .and_then(|m| m.get("bindings"))
                .and_then(|b| b.as_object())
                .cloned()
                .unwrap_or_default();
            let has = bare
                .get(&inst)
                .map(|v| !crate::protocol::str_of(v).is_empty())
                .unwrap_or(false);
            tried.push(json!({ "layer": layer, "key": inst, "keyKind": "bare", "hit": has }));
            if has && hit.is_none() {
                let raw = crate::protocol::str_of(bare.get(&inst).unwrap());
                hit_folded = crate::protocol::resolve_layer_value(
                    dir,
                    &crate::protocol::normalize_part_name(&raw),
                );
                hit = Some(
                    json!({ "layer": layer, "key": inst, "keyKind": "bare", "raw": raw, "folded": hit_folded.clone() }),
                );
            }
        }
    }
    if hit.is_none() {
        let doc_dir = crate::protocol::dir_rel_of(&doc);
        let cell = if doc.contains('/') {
            inst.clone()
        } else {
            format!("{}::{}", doc.rsplit('/').next().unwrap_or(&doc), inst)
        };
        return Ok(
            json!({ "doc": doc, "instance": inst, "verdict": "BINDING_MISSING", "tried": tried,
            "hint": format!("未录入绑定。写一颗：bindings.set {{ dir:\"{doc_dir}\", celltype:\"{cell}\", part:\"<定义文件根相对>\" }}（不走同名兜底，必须显式）") }),
        );
    }
    // ④ 终点检查（与 closureOf 同款分岔）
    let v = hit_folded.clone();
    let mut base = json!({ "doc": doc, "instance": inst, "hit": hit.unwrap(), "tried": tried });
    let v_ext = v.rsplit('.').next().unwrap_or("").to_lowercase();
    if ["v", "sv", "vh"].contains(&v_ext.as_str()) {
        match std::fs::read_to_string(root.join(&v)) {
            Err(_) => {
                base.as_object_mut()
                    .unwrap()
                    .insert("verdict".into(), json!("BINDING_UNRESOLVED_RECORD"));
                base.as_object_mut().unwrap().insert(
                    "hint".into(),
                    json!(format!(
                        "记录指向的「{v}」不存在——bindings.set 改值或把文件放回"
                    )),
                );
            }
            Ok(t2) => {
                let mods = crate::protocol::parse_verilog_modules(&t2);
                if !mods.contains(&inst) {
                    let defs4 = {
                        let j = mods.iter().take(4).cloned().collect::<Vec<_>>().join("、");
                        if j.is_empty() {
                            "无".to_string()
                        } else {
                            j
                        }
                    };
                    base.as_object_mut()
                        .unwrap()
                        .insert("verdict".into(), json!("BINDING_UNRESOLVED_RECORD"));
                    let defs8: Vec<String> = mods.iter().take(8).cloned().collect();
                    base.as_object_mut()
                        .unwrap()
                        .insert("defines".into(), json!(defs8));
                    base.as_object_mut().unwrap().insert(
                        "hint".into(),
                        json!(format!(
                            "「{v}」里没有模块 {inst}（它定义的是：{defs4}）——改绑定值或补模块"
                        )),
                    );
                } else {
                    base.as_object_mut()
                        .unwrap()
                        .insert("verdict".into(), json!("resolved"));
                    base.as_object_mut()
                        .unwrap()
                        .insert("via".into(), json!("recorded"));
                    base.as_object_mut()
                        .unwrap()
                        .insert("file".into(), json!(v));
                }
            }
        }
        return Ok(base);
    }
    if ["djs", "gate"].contains(&v_ext.as_str()) {
        match std::fs::read_to_string(root.join(&v))
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        {
            None => {
                base.as_object_mut()
                    .unwrap()
                    .insert("verdict".into(), json!("UNRESOLVED_REF"));
                base.as_object_mut().unwrap().insert(
                    "hint".into(),
                    json!(format!(
                        "部件「{v}」不存在或不是合法电路 json——bindings.set 改值"
                    )),
                );
            }
            Some(parsed) => {
                let cells = parsed
                    .get("cells")
                    .and_then(|c| c.as_array())
                    .map(|a| a.len() as i64)
                    .unwrap_or(-1);
                let circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
                    .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
                    .unwrap_or_default()
                    .iter()
                    .map(|x| crate::protocol::str_of(x))
                    .collect();
                let role = if circuits.iter().any(|c| *c == v) {
                    "circuit"
                } else {
                    "part"
                };
                base.as_object_mut()
                    .unwrap()
                    .insert("verdict".into(), json!("resolved"));
                base.as_object_mut()
                    .unwrap()
                    .insert("via".into(), json!("recorded"));
                base.as_object_mut()
                    .unwrap()
                    .insert("file".into(), json!(v));
                base.as_object_mut()
                    .unwrap()
                    .insert("cells".into(), json!(cells));
                base.as_object_mut()
                    .unwrap()
                    .insert("role".into(), json!(role));
                if role == "circuit" {
                    base.as_object_mut().unwrap().insert("warn".into(), json!("绑到了一份在 circuits 名单里的电路（名单=显式取消部件）——多数时候这不是本意"));
                }
            }
        }
        return Ok(base);
    }
    base.as_object_mut()
        .unwrap()
        .insert("verdict".into(), json!("SCHEMA_INVALID"));
    base.as_object_mut().unwrap().insert(
        "hint".into(),
        json!(format!(
            "绑定值「{v}」不支持：只认 .v/.sv/.vh 定义或 .djs/.gate 部件"
        )),
    );
    Ok(base)
}

/// `sandboxFiles.collectInstanceHitsFull` 的镜像里用的 `base()`：剥目录再剥**一颗** `.djs/.gate/.json` 尾
///（`/^.*\//` + `/\.(djs|gate|json)$/i` 两连，⛔ 连剥）。
fn roster_base(n: &str) -> String {
    let b = n.rsplit('/').next().unwrap_or(n);
    let l = b.to_lowercase();
    for e in [".djs", ".gate", ".json"] {
        if l.ends_with(e) {
            return b[..b.len() - e.len()].to_string();
        }
    }
    b.to_string()
}

/// `sandboxFiles.collectInstanceHitsFull` 的镜像内核（audit 与 doctor 同一把尺，⛔ 第二份 BFS）：
/// 按盘上内容模拟画布解析链，产出「表里没录、正靠同名兜底」的 (宿主,实例,命中文件)。
/// 口径＝opts.all 缺省 false（已录入⛔ 进 hits）；空串表值在 `layer_fold` 已删 ⇒ `is_some`⇔JS 真值判。
/// 交回 (hits, queue_left)：queue_left＝.djs 支 300 预算耗尽时没展开的宿主颗数（.v 支吃闭包有限集，恒 0）。
fn instance_hits_full(root: &Path, doc_rel: &str) -> (Vec<(String, String, String)>, usize) {
    let mut hits: Vec<(String, String, String)> = Vec::new();
    let mut budget: i64 = 300;
    let mut queue_left: usize = 0;
    if doc_rel.to_lowercase().ends_with(".djs") {
        let files = crate::protocol::sandbox_roster(root);
        let circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
            .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
            .unwrap_or_default()
            .iter()
            .map(|x| crate::protocol::str_of(x))
            .collect();
        // 打分复刻 gateSystem 口径：同目录 part→0→同目录1→根 part2→根3→其他；同级 localeCompare（ASCII＝字节序）
        let resolve = |scope: &str, inst: &str| -> Option<String> {
            let mut cand: Vec<&String> = files.iter().filter(|f| roster_base(f) == inst).collect();
            if cand.is_empty() {
                return None;
            }
            let score = |f: &str| -> u8 {
                let d = crate::protocol::dir_rel_of(f);
                let part = !circuits.iter().any(|c| c == f);
                if d == scope {
                    return if part { 0 } else { 1 };
                }
                if d.is_empty() {
                    return if part { 2 } else { 3 };
                }
                if part {
                    4
                } else {
                    5
                }
            };
            cand.sort_by(|a, b| score(a).cmp(&score(b)).then_with(|| a.cmp(b)));
            Some(cand[0].clone())
        };
        let mut queue: std::collections::VecDeque<String> =
            [doc_rel.to_string()].into_iter().collect();
        let mut visited: std::collections::HashSet<String> =
            [doc_rel.to_lowercase()].into_iter().collect();
        // budget-- 的 JS 语义＝先判后减；队列剩多少＝没展开的宿主颗数
        while !queue.is_empty() && {
            let ok = budget > 0;
            budget -= 1;
            ok
        } {
            let doc = queue.pop_front().unwrap();
            let recorded = crate::protocol::bindings_chain(root, &doc);
            let cells: Vec<String> = std::fs::read_to_string(root.join(&doc))
                .ok()
                .and_then(|t| serde_json::from_str::<Value>(&t).ok())
                .map(|d| crate::protocol::djs_celltypes(&d))
                .unwrap_or_default();
            for inst in cells {
                let rec = recorded
                    .get(&format!("{doc}::{inst}"))
                    .or_else(|| recorded.get(&inst));
                if rec.is_some() {
                    continue;
                } // 审计口径：表说了算，⛔ 进 hits
                if let Some(f) = resolve(&crate::protocol::dir_rel_of(&doc), &inst) {
                    hits.push((doc.clone(), inst, f.clone()));
                    let fe = f.rsplit('.').next().unwrap_or("").to_lowercase();
                    if ["djs", "gate", "json"].contains(&fe.as_str())
                        && !visited.contains(&f.to_lowercase())
                    {
                        visited.insert(f.to_lowercase());
                        queue.push_back(f);
                    }
                }
            }
        }
        queue_left = queue.len();
    } else {
        // .v 支：闭包有限集（queueLeft 恒 0）＋scanDefs 同名兜底名册
        let defs = crate::protocol::scan_defs(root);
        let job = crate::protocol::closure_job(root, doc_rel);
        for (fname, content) in &job.files {
            let recorded = crate::protocol::bindings_chain(root, fname);
            for inst in crate::protocol::parse_verilog_instances(content) {
                if inst == job.top_module {
                    continue;
                }
                let rec = recorded
                    .get(&format!("{fname}::{inst}"))
                    .or_else(|| recorded.get(&inst));
                if rec.is_some() {
                    continue;
                } // 该层已精控/全局已录 ⇒ ⛔ 算未配置
                if let Some((_, def_rel)) = defs.iter().find(|(m, _)| *m == inst) {
                    hits.push((fname.clone(), inst, def_rel.clone()));
                }
            }
        }
    }
    (hits, queue_left)
}

/// `bindings.audit`（mcp 面）＝牌与契约那颗 `{hits,truncated,unexpanded}`——宿主侧「实例树全层枚举」：
/// 按盘上内容模拟画布解析链（BFS，环/预算护栏），产出「表里没录、正靠同名兜底」的 (宿主,实例,命中文件)。
/// 实体＝`instance_hits_full`（`sandboxFiles.collectInstanceHitsFull` 镜像；audit 口径＝opts.all 缺省 false：已录入⛔ 进 hits）；
/// 300 宿主预算耗尽＝truncated:true＋unexpanded 说还剩几颗没展开（R196：⛔ 静默丢）。
fn bindings_audit_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let (hits, queue_left) = instance_hits_full(root, &doc_rel);
    Ok(json!({
        "hits": hits.iter().map(|(c, n, f)| json!({ "ctx": c, "name": n, "file": f })).collect::<Vec<Value>>(),
        "truncated": queue_left > 0, "unexpanded": queue_left,
    }))
}

/// `sandboxFiles.collectTableDirs` 镜像：全工作区目录层（⛔ 根 ''——调用方自己补；跳过 node_modules／
/// 点开头；深度 16 护栏；先序＝目录先入册再递归）。doctor 的表层盘点尺（与走树器是两把尺：这颗连
/// 没表的目录也收——「哪层该有表」由调用方逐层探，⛔ 在这里预筛）。
fn collect_table_dirs(root: &Path) -> Vec<String> {
    fn walk(root: &Path, dir_rel: &str, depth: i32, acc: &mut Vec<String>) {
        if depth <= 0 {
            return;
        }
        let abs = if dir_rel.is_empty() {
            root.to_path_buf()
        } else {
            root.join(dir_rel)
        };
        let Ok(entries) = std::fs::read_dir(&abs) else {
            return;
        };
        for e in entries.flatten() {
            // DirEntry::file_type ⛔ 跟软链 ⇒ 链目录 is_dir=false＝VS Code 侧 `type!==2` 的同义（环锚整支跳过）
            let Ok(ft) = e.file_type() else { continue };
            if !ft.is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if name == "node_modules" || name.starts_with('.') {
                continue;
            }
            let child = if dir_rel.is_empty() {
                name
            } else {
                format!("{dir_rel}/{name}")
            };
            acc.push(child.clone());
            walk(root, &child, depth - 1, acc);
        }
    }
    let mut acc = Vec::new();
    walk(root, "", 16, &mut acc);
    acc
}

/// `project.doctor`（mcp 面）：L5 聚合体检——一枪答「几处坏、各坏在哪、分别打哪颗修」。
/// 判据零自造：missing＝`instance_hits_full`（collectInstanceHits 原样）；unresolved＝`bindings_chain`
/// 折叠记录逐条现场核实（与 explain ④终点检查同判据）；tables＝逐层原文 parse/形状判（readMetaAt 吞掉的坏
/// 在这里点名＝互补面）；closure＝**恒零编译会话那支**（桌面无 lastJobInfo 内存态＝如实，名册注释在册）；
/// probe＝`gates::probe`（与 sys.describeTool 同一颗尺，⛔ 执行）。
/// 帽与预算逐字镜像：djs 体检 300、宿主 60、missing 30/host、unresolved 20/host、回包 128KB 二分截
/// （`truncated`+`note` 只在真截时在场）；`files.scanned` 的 `djsScanned` 保留扩展壳后增 quir‑k
/// （超帽那颗轮回包数 301——两壳同一颗算术，⛔ 顺手修单边）。
fn project_doctor_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    // dir 过滤：缺省/空串＝全工程；给了就过 api_rel 三态拒（＝扩展壳 relOrBadArgs 同规）
    let dir_f = match args
        .get("dir")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        Some(s) => crate::protocol::api_rel(s).map_err(|e| ("BAD_ARGS".to_string(), e))?,
        None => String::new(),
    };
    let in_dir =
        |rel: &str| dir_f.is_empty() || rel == dir_f || rel.starts_with(&format!("{dir_f}/"));
    // dirRel 版谓词（根 '' 合法）：多一颗「dirF 的祖先层也算」（I1 那批用）
    let in_dir0 = |dir_rel: &str| {
        dir_f.is_empty()
            || dir_rel == dir_f
            || dir_rel.starts_with(&format!("{dir_f}/"))
            || (!dir_rel.is_empty() && dir_f.starts_with(&format!("{dir_rel}/")))
    };
    const HOST_CAP: usize = 60;
    let (vf, _) = crate::protocol::project_store_walk(root, &crate::protocol::VERILOG_EXT);
    let (df, _) = crate::protocol::project_store_walk(root, &crate::protocol::SANDBOX_EXT);
    let vfiles: Vec<String> = vf
        .into_iter()
        .map(|(n, _)| n)
        .filter(|n| in_dir(n))
        .collect();
    let dfiles: Vec<String> = df
        .into_iter()
        .map(|(n, _)| n)
        .filter(|n| in_dir(n))
        .collect();

    // ① .djs 体检（帽 300）：JSON.parse 失败与「顶层没有 cells 数组」两格（res.parseFile 同式）；
    //    引擎原生错误串（JS＝JSON.parse 文案，Rust＝serde 文案）截 160＝在册的引擎差，形状两壳同。
    let mut parse_errors: Vec<Value> = Vec::new();
    let mut djs_scanned: i64 = 0;
    for name in &dfiles {
        if {
            let old = djs_scanned;
            djs_scanned += 1;
            old >= 300
        } {
            break;
        }
        let prob: Option<String> = match std::fs::read(root.join(name)) {
            Err(e) => Some(e.to_string().chars().take(160).collect()),
            Ok(bytes) => match serde_json::from_slice::<Value>(&bytes) {
                Err(e) => Some(e.to_string().chars().take(160).collect()),
                Ok(pj) if !pj.get("cells").map(|c| c.is_array()).unwrap_or(false) => {
                    Some("顶层没有 cells 数组".to_string())
                }
                Ok(_) => None,
            },
        };
        if let Some(msg) = prob {
            parse_errors.push(json!({ "path": name, "msg": msg, "line": Value::Null }));
        }
    }

    // ② tables：逐目录探 .verilogviz.json 原文（无表＝不是坏；形状判逐字镜像——含「数组顶层过得去
    //    第一格」那档：JS `typeof [] === 'object'` ⇒ 数组⛔ 判「顶层不是对象」，只被 circuits/bindings 两格兜）。
    let mut malformed: Vec<(String, String)> = Vec::new();
    let mut table_dirs: Vec<String> = vec![String::new()];
    table_dirs.extend(collect_table_dirs(root));
    for dir_rel in &table_dirs {
        let probe_rel = if dir_rel.is_empty() {
            "x".to_string()
        } else {
            format!("{dir_rel}/x")
        };
        if !in_dir(&probe_rel) {
            continue;
        }
        let path = crate::protocol::meta_path(dir_rel);
        let Ok(raw) = std::fs::read(root.join(&path)) else {
            continue;
        };
        match serde_json::from_slice::<Value>(&raw) {
            Err(e) => malformed.push((
                path.clone(),
                format!(
                    "JSON 解析失败：{}",
                    e.to_string().chars().take(120).collect::<String>()
                ),
            )),
            Ok(meta) => {
                if meta.is_null() || !(meta.is_object() || meta.is_array()) {
                    malformed.push((path.clone(), "顶层不是对象".to_string()));
                    continue;
                }
                if let Some(c) = meta.get("circuits") {
                    if !c.is_array() {
                        malformed.push((path.clone(), "circuits 不是数组".to_string()));
                    }
                }
                if let Some(b) = meta.get("bindings") {
                    if !b.is_object() {
                        malformed.push((path.clone(), "bindings 不是对象".to_string()));
                    }
                }
            }
        }
    }

    // ③ bindings 逐宿主（hosts＝.v∪.djs，预算 60）：missing＝audit 内核原名册；unresolved＝折叠记录现核
    let hosts: Vec<String> = vfiles.iter().chain(dfiles.iter()).cloned().collect();
    let truncated_hosts = hosts.len() > HOST_CAP;
    let mut hosts_out: Vec<Value> = Vec::new();
    for doc in hosts.iter().take(HOST_CAP) {
        let (hits, _) = instance_hits_full(root, doc);
        let mut missing: Vec<String> = Vec::new();
        for (_, name, _) in &hits {
            if !missing.contains(name) {
                missing.push(name.clone());
            }
        }
        missing.truncate(30);
        let rec = crate::protocol::bindings_chain(root, doc);
        let mut unresolved: Vec<Value> = Vec::new();
        for (k, v) in &rec {
            let v_str = crate::protocol::str_of(v);
            let inst = k.rfind("::").map(|i| &k[i + 2..]).unwrap_or(k.as_str());
            let why: Option<String> = match std::fs::read_to_string(root.join(&v_str)) {
                Err(_) => Some("指向的文件不存在".to_string()),
                Ok(t) => {
                    let ext = v_str.rsplit('.').next().unwrap_or("").to_lowercase();
                    if crate::protocol::VERILOG_EXT.contains(&ext.as_str()) {
                        let mods = crate::protocol::parse_verilog_modules(&t);
                        if mods.iter().any(|m| m == inst) {
                            None
                        } else {
                            let defs4 = mods.iter().take(4).cloned().collect::<Vec<_>>().join("、");
                            Some(format!(
                                "文件里没有模块「{inst}」（它定义的是：{}）",
                                if defs4.is_empty() {
                                    "无".into()
                                } else {
                                    defs4
                                }
                            ))
                        }
                    } else if ["djs", "gate"].contains(&ext.as_str()) {
                        if serde_json::from_str::<Value>(&t).is_err() {
                            Some("部件文件 JSON 解析失败".to_string())
                        } else {
                            None
                        }
                    } else {
                        None
                    } // 词表外扩展名＝不检（扩展壳同支：两颗正则都不中即放行）
                }
            };
            if let Some(w) = why {
                unresolved.push(json!({ "key": k, "value": v_str, "why": w }));
            }
        }
        unresolved.truncate(20);
        if !hits.is_empty() || !unresolved.is_empty() {
            hosts_out.push(json!({ "doc": doc, "missing": missing, "unresolved": unresolved }));
        }
    }

    // ④ closure：桌面没有「最近编译单」内存态 ⇒ 恒交零编译会话那支（与扩展壳 lastJobInfo()=null 同支同形）
    let closure = json!({ "entry": Value::Null, "ok": true, "bindingErrors": [] });

    // ⑤ probe＝D1 同一颗预演核（⛔ 执行）；实参恒 `{}`（扩展壳 probeToolNoExec 同形）；身份＝线上真值 agent/mcp
    let probe_out: Value = match args
        .get("probe")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
    {
        None => Value::Null,
        Some(id) => {
            let fold = crate::gates::effective(root);
            let contract = fold.contract.clone();
            let grants = crate::gates::grants_effective(root, &contract);
            let dt = DESKTOP_TOOLS.iter().find(|d| d.id == id);
            let required: Vec<&str> = crate::gates::mcp_required(id)
                .iter()
                .map(|s| s.as_str())
                .collect();
            let props: Option<Value> = dt.and_then(|d| (d.schema)().get("properties").cloned());
            crate::gates::probe(
                &contract,
                crate::gates::grant_allows(&grants, "agent", id),
                dt.is_some(),
                &required,
                props.as_ref(),
                "agent",
                "mcp",
                false,
                id,
                Some(&json!({})),
            )
        }
    };

    // ⑥ verdicts 聚合（B 码表在册，sev 三档；压栈序＝扩展壳逐句镜像，稳定排序后 error→warn→info）
    let mut verdicts: Vec<Value> = Vec::new();
    let mut info: Vec<Value> = Vec::new();
    for (path, why) in &malformed {
        verdicts.push(
            json!({ "id": "B2", "sev": "error", "what": "配置表坏了（整层失效）", "where": path,
            "nextTool": "(人类)在编辑器里改这份 json", "nextArgs": why }),
        );
    }
    for pe in &parse_errors {
        verdicts.push(json!({ "id": "B3", "sev": "error", "what": ".djs 解析失败（画布会拒开）", "where": pe["path"],
            "nextTool": "res.parseFile", "nextArgs": { "path": pe["path"] } }));
    }
    for h in &hosts_out {
        let doc = h["doc"].as_str().unwrap_or("");
        let missing_len = h["missing"].as_array().map(|a| a.len()).unwrap_or(0);
        if missing_len > 0 {
            verdicts.push(json!({ "id": "B1", "sev": "error", "what": format!("{missing_len} 个子部件实例未录入绑定（编译会拦）"), "where": doc,
                "nextTool": "bindings.complete", "nextArgs": { "doc": doc } }));
        }
        for u in h["unresolved"].as_array().cloned().unwrap_or_default() {
            let key = u["key"].as_str().unwrap_or("");
            let inst = key.rfind("::").map(|i| &key[i + 2..]).unwrap_or(key);
            verdicts.push(json!({ "id": "B4", "sev": "warn", "what": format!("绑定记录对不上：{}→{}", key, u["value"].as_str().unwrap_or("")), "where": doc,
                "nextTool": "bindings.explain", "nextArgs": { "doc": doc, "instance": inst } }));
        }
    }
    // B5：closure.bindingErrors 逐条（桌面恒空＝循环体不进；镜像留档＝那支一旦有内容就走这里）
    for be in closure["bindingErrors"]
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .take(30)
    {
        let s = be.as_str().unwrap_or("");
        verdicts.push(json!({ "id": "B5", "sev": "error", "what": s.chars().take(200).collect::<String>(),
            "where": closure["entry"].as_str().unwrap_or(""), "nextTool": "bindings.explain", "nextArgs": s }));
    }
    info.push(json!({ "id": "I0", "sev": "info", "what": format!("扫描面：verilog {} 颗 / 沙盒 {} 颗（宿主预算 {}{}）",
        vfiles.len(), dfiles.len(), HOST_CAP, if truncated_hosts { "，超出未检——按 dir 分批" } else { "" }) }));
    for dir_rel in table_dirs.iter().filter(|d| in_dir0(d)) {
        info.push(json!({ "id": "I1", "sev": "info", "what": "目录层在场配置表", "where": crate::protocol::meta_path(dir_rel),
            "nextTool": "res.readBindingTables", "nextArgs": { "dir": dir_rel } }));
    }
    let sev_rank = |v: &Value| match v["sev"].as_str().unwrap_or("") {
        "error" => 0u8,
        "warn" => 1,
        _ => 2,
    };
    verdicts.sort_by(|x, y| sev_rank(x).cmp(&sev_rank(y))); // sort_by 稳定＝ES2019 Array.prototype.sort 同义
    let deep = args.get("deep").and_then(|v| v.as_bool()) == Some(true);
    let info_suppressed = if deep { 0 } else { info.len() };
    let mut all = verdicts;
    if deep {
        all.extend(info);
    }
    let total = all.len();

    let scanned = vfiles.len() + std::cmp::min(djs_scanned as usize, dfiles.len());
    let files_out = json!({ "scanned": scanned, "parseErrors": parse_errors });
    let bindings_out = json!({ "hosts": hosts_out, "truncated": truncated_hosts });
    let tables_out = json!({ "malformed": malformed.iter().map(|(p, w)| json!({ "path": p, "why": w })).collect::<Vec<Value>>() });
    let assemble = |verdict_slice: &[Value], capped: bool| -> Value {
        let mut o = json!({
            "files": files_out, "bindings": bindings_out, "tables": tables_out,
            "closure": closure, "probe": probe_out,
            "verdicts": verdict_slice, "infoSuppressed": info_suppressed, "total": total,
        });
        if capped {
            let n = verdict_slice.len();
            o.as_object_mut()
                .unwrap()
                .insert("truncated".into(), json!(true));
            o.as_object_mut().unwrap().insert("note".into(), json!(format!(
                "verdicts 按 128KB 帽截到 {n} 条（全量 {total} 条——别当全貌；deep 与 dir 分批收敛）")));
        }
        o
    };
    // 128KB 帽：二分「带 note/truncated 的那份形状」装得下的最多条数（R238／#170 口径：量的就是交回的那份；
    // 帽只管 verdicts 这一段——其它段自身超限扩展壳也照交，⛔ 在这里发明第二顶帽）
    let mut out = assemble(&all, false);
    if json_bytes(&assemble(&all, true)) > 131072 {
        let (mut lo, mut hi) = (0usize, total);
        while lo < hi - 1 {
            let mid = (lo + hi) / 2;
            if json_bytes(&assemble(&all[..mid], true)) <= 131072 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        out = assemble(&all[..lo], true);
    }
    Ok(out)
}

/// `res.parseFile`（mcp 面）：同一份文件字节喂**两颗解析器**——main 栏＝主仓 `shared/verilogParse.ts`
/// 的 Rust 镜像（protocol::parse_verilog_modules_main／parse_module_ports／parse_instantiations／
/// parse_verilog_instances_main＋两张原语跳表；成对判据＝`shared/verilogParseMainFixtures.json`），
/// lite 栏＝既有 lite 镜像三颗。divergence／primitivesIgnored 差集**如实并呈**（dff 族＝P5 案底）。
/// 三支归位与扩展壳同形：穿越＝BAD_ARGS（api_rel）；查无/目录＝**ok:true 的 verdict 支**（这颗把
/// 「读不到/扩展名不认」当读数交，⛔ 错误信封）；帽＝`cap_lists_256`（256KB 折半）。
/// ⚠ 读帽＝2MB（N13 起，正本＝`SOURCE_READ_CAP_BYTES`，错误面照 readProjectFile 那颗抄）。
/// 注册表 description 里「⛔ 2MB 读帽」那半句归两壳镜像同批改——⛔ 单边改漂（tauriMirror ⑬）。
fn res_parse_file(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    // N13（02-host-rust）：读帽 2MB——res_read_project_file 有 SOURCE_READ_CAP_BYTES 这顶帽而这颗没有
    // ＝agent 点名工程内任何 .v 的整读进解析器（回包帽收得住出口、收不住解析期内存）。错误面照
    // readProjectFile 那颗逐字抄（TOO_LARGE＋同句＝读帽一族同口径）。metadata 先判＝超帽档⛔ 读进
    // 内存（帽的意义就在这半）；档不在＝metadata 失败⇒落下面 fs::read 的 NOT_FOUND verdict 支（原路不变）。
    let path = root.join(&rel);
    // R21（15 号档·读面链接逃逸）：同 res.readProjectFile 那颗——junction 指根外时 metadata/
    // fs::read 全跟链接；这颗的 NOT_FOUND verdict 支是「读不到」的读数脸，逃逸是调用方违约＝
    // 走 Err 落账（BAD_REQUEST），⛔ 混进 verdict 支当读数。
    crate::protocol::refuse_link_escape(root, &path, "res.parseFile", "读", false)
        .map_err(|e| ("BAD_REQUEST".to_string(), e))?;
    if let Ok(meta) = std::fs::metadata(&path) {
        if meta.len() > crate::protocol::SOURCE_READ_CAP_BYTES {
            return Err((
                "TOO_LARGE".into(),
                crate::protocol::errf(
                    "TOO_LARGE",
                    format!("文件过大（{}B > 2MB）：不整读", meta.len()),
                ),
            ));
        }
    }
    let raw = match std::fs::read(&path) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listProject / res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    if rel.to_lowercase().ends_with(".djs") {
        let mut cells_len = 0usize;
        let mut parse_error = Value::Null;
        let mut subcircuits: Vec<String> = Vec::new();
        let mut inputs: Vec<String> = Vec::new();
        let mut outputs: Vec<String> = Vec::new();
        match serde_json::from_str::<Value>(&text) {
            Ok(pj) => match pj.get("cells").and_then(|c| c.as_array()) {
                None => parse_error = json!("顶层没有 cells 数组"),
                Some(cells) => {
                    cells_len = cells.len();
                    subcircuits = crate::protocol::djs_celltypes(&pj);
                    // nets(t)：`String(c?.net ?? '?')`——缺/null＝'?'，其余 String() 折叠（str_of 同义）
                    for c in cells {
                        let t = c.get("type").and_then(|x| x.as_str()).unwrap_or("");
                        if t != "Input" && t != "Output" {
                            continue;
                        }
                        let net = match c.get("net") {
                            None | Some(Value::Null) => "?".to_string(),
                            Some(v) => crate::protocol::str_of(v),
                        };
                        if t == "Input" {
                            inputs.push(net);
                        } else {
                            outputs.push(net);
                        }
                    }
                }
            },
            // 引擎原生错误串截 160（JS＝JSON.parse 文案，Rust＝serde 文案）＝在册的引擎差，形状两壳同
            Err(e) => parse_error = json!(e.to_string().chars().take(160).collect::<String>()),
        }
        return Ok(cap_lists_256(
            json!({ "path": rel, "kind": "djs", "bytes": raw.len(), "parseError": parse_error,
            "cells": cells_len, "subcircuits": subcircuits, "inputs": inputs, "outputs": outputs }),
        ));
    }
    let ext = rel.rsplit('.').next().unwrap_or("").to_lowercase();
    if !crate::protocol::VERILOG_EXT.contains(&ext.as_str()) {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "只收 .v/.sv/.vh（编译域）与 .djs（沙盒域）；其他文本走 res.readProjectFile" }));
    }
    let main_mods = crate::protocol::parse_verilog_modules_main(&text);
    let ports_map = crate::protocol::parse_module_ports(&text);
    let insts = crate::protocol::parse_instantiations(&text);
    let main_pvis = crate::protocol::parse_verilog_instances_main(&text);
    let lite_mods = crate::protocol::parse_verilog_modules(&text);
    let lite_insts = crate::protocol::parse_verilog_instances(&text);
    let lite_lines = crate::protocol::parse_verilog_instances_with_lines(&text);
    let mut inst_mods: Vec<String> = Vec::new();
    for it in &insts {
        if !inst_mods.contains(&it.module_name) {
            inst_mods.push(it.module_name.clone());
        }
    }
    let diff_s = |a: &[String], b: &[String]| -> Vec<String> {
        a.iter().filter(|w| !b.contains(w)).cloned().collect()
    };
    let diff_t = |a: &[&str], b: &[&str]| -> Vec<String> {
        a.iter()
            .filter(|w| !b.contains(w))
            .map(|s| s.to_string())
            .collect()
    };
    let mi: &[&str] = &crate::protocol::VERILOG_INSTANCES_PRIMITIVES;
    let mn: &[&str] = &crate::protocol::VERILOG_INSTANTIATIONS_PRIMITIVES;
    let lt: &[&str] = &crate::protocol::VERILOG_LITE_PRIMITIVES;
    Ok(cap_lists_256(json!({
        "path": rel, "kind": "verilog", "bytes": raw.len(),
        "parsers": {
            "main": {
                // 口径如实：ports 只吃 ANSI 式声明（非 ANSI 的端口在体内＝parseModulePorts 现行为交空数组）
                "modules": main_mods.iter().map(|name| json!({
                    "name": name,
                    "ports": ports_map.get(name).map(|ps| ps.iter().map(|p| json!({
                        "name": p.name, "direction": p.direction, "width": p.width, "isSigned": p.is_signed,
                    })).collect::<Vec<Value>>()).unwrap_or_default(),
                })).collect::<Vec<Value>>(),
                "instances": insts.iter().map(|i| json!({
                    "name": i.instance_name, "module": i.module_name, "line": i.line_number,
                    "connections": i.ports.iter().map(|(pn, ce)| json!({ "port": pn, "expr": ce })).collect::<Vec<Value>>(),
                })).collect::<Vec<Value>>(),
            },
            "lite": {
                "modules": lite_mods,
                "instances": lite_insts,
                "instancesWithLines": lite_lines.iter().map(|(n, l)| json!({ "name": n, "line": l })).collect::<Vec<Value>>(),
            },
        },
        "divergence": {
            "modules": { "onlyMain": diff_s(&main_mods, &lite_mods), "onlyLite": diff_s(&lite_mods, &main_mods) },
            "instances": { "onlyMain": diff_s(&inst_mods, &lite_insts), "onlyLite": diff_s(&lite_insts, &inst_mods) },
            // 主栏 own 两面（parseVerilogInstances 跳 dff 族、parseInstantiations 不跳＝r80 案底的本体）
            "mainSelfDiff": diff_s(&inst_mods, &main_pvis),
        },
        "primitivesIgnored": {
            "onlyInstancesTable": diff_t(mi, mn), "onlyInstantiationsTable": diff_t(mn, mi),
            "liteVsMainInstances": { "onlyLite": diff_t(lt, mi), "onlyMain": diff_t(mi, lt) },
            "note": "三张跳表的差集＝\"同一颗词被一颗表当原语跳掉、被另一颗表放过\"的分岔名单（P5 案底；dff 族在册）",
        },
    })))
}

/// `graph.read`（mcp 面）：读 .djs 成结构化图。实体＝protocol::graph_read_reply（`shared/graphModel.ts`
/// 逐颗镜像——静态词表/嵌图推导/并查集/钉名/帽全在那颗里）。判序与扩展壳同：穿越＝BAD_ARGS 信封
/// （api_rel）→ 词表外扩展＝ok:true 的 BAD_EXT verdict 支 → 读不到＝NOT_FOUND verdict 支 →
/// 内核（PARSE_ERROR verdict 支在内核里）→ 帽/词表外实参＝GraphFail 折信封（TOO_LARGE/BAD_ARGS）。
fn graph_read_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.read 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    let sha256 = crate::user_tools::sha256_hex_bytes(&raw);
    crate::protocol::graph_read_reply(
        &rel,
        raw.len(),
        &text,
        args.get("expand"),
        args.get("include"),
        &sha256,
    )
    .map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.cone` 臂（P0-2 块A）：判序与 graph.read 同族（穿越＝BAD_ARGS 信封 → BAD_EXT/NOT_FOUND
/// verdict 支 → 内核 graph_cone_reply；GraphFail 折信封）。
fn graph_cone_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.cone 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_cone_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.loops` 臂（P0-2 块C）：判序与 graph.read/graph.cone 同族。
fn graph_loops_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.loops 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_loops_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.paths` 臂（P0-2 块B）：判序与 graph.read/graph.cone 同族。
fn graph_paths_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.paths 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_paths_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.drc` 臂（P1-1a）：判序与 graph.* 族同款（穿越＝BAD_ARGS 信封 → BAD_EXT/NOT_FOUND verdict 支 → 内核）。
fn graph_drc_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.drc 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_drc_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.hierarchy` 臂（P1-2a）：判序与 graph.* 族同款（穿越＝BAD_ARGS 信封 → BAD_EXT/NOT_FOUND verdict 支 → 内核）。
fn graph_hierarchy_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.hierarchy 只收 .djs（沙盒电路档）；源码级实例树走 compile.hierarchy，其他文本走 res.readProjectFile" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_hierarchy_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.impact` 臂（P1-2b）：判序与 graph.* 族同款；内核跑完后若带 targetCelltype（target 是 Subcircuit）⇒
/// 扫工程 .djs 逐颗喂 protocol::affected_files_of（判定件与扩展壳 affectedFilesOf 同一颗语义），追加 affectedFiles。
fn graph_impact_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.impact 只收 .djs（沙盒电路档）；.v 的影响面走 compile.closure/hierarchy 那族" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    let mut out =
        crate::protocol::graph_impact_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => (
                "TOO_LARGE".to_string(),
                crate::protocol::errf("TOO_LARGE", m),
            ),
            crate::protocol::GraphFail::BadArgs(m) => {
                ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
            }
        })?;
    if let Some(ct) = out
        .get("targetCelltype")
        .and_then(|v| v.as_str())
        .map(String::from)
    {
        let (files, _folders) =
            crate::protocol::project_store_walk(root, &crate::protocol::SANDBOX_EXT);
        let mut docs: Vec<(String, String)> = Vec::new();
        for (name, _size) in files {
            match std::fs::read(root.join(&name)) {
                Ok(b) => docs.push((name, String::from_utf8_lossy(&b).to_string())),
                Err(_) => { /* 读不动的档跳过（它坏它的，⛔ 挡别人对账） */ }
            }
        }
        out["affectedFiles"] = json!(crate::protocol::affected_files_of(&ct, &docs));
    }
    Ok(out)
}

/// `graph.timingShape` 臂（P1-3）：判序与 graph.* 族同款（穿越＝BAD_ARGS 信封 → BAD_EXT/NOT_FOUND verdict 支 → 内核）。
fn graph_timing_shape_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.timingShape 只收 .djs（沙盒电路档）；.v 的时序走 STA 工具（本工具是结构近似）" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_timing_shape_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.cdc` 臂（P2-2）：判序与 graph.* 族同款（穿越＝BAD_ARGS 信封 → BAD_EXT/NOT_FOUND verdict 支 → 内核）。
fn graph_cdc_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.cdc 只收 .djs（沙盒电路档）；.v 的时钟域走 STA/CDC 专件（本工具是结构启发式）" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_cdc_reply(&rel, raw.len(), &text, args).map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

/// `graph.expr` 臂（R488·#227·第五种投影）：判序与 graph.* 族同款（穿越＝BAD_ARGS 信封 →
/// BAD_EXT/NOT_FOUND verdict 支 → 内核）。表达式回包超 64KB＝TOO_LARGE（⛔ 截断冒充全表达式）。
fn graph_expr_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    if !rel.to_lowercase().ends_with(".djs") {
        return Ok(json!({ "path": rel, "verdict": "BAD_EXT",
            "hint": "graph.expr 只收 .djs（沙盒电路档）；.v 的表达式就是源码本身" }));
    }
    let raw = match std::fs::read(root.join(&rel)) {
        Ok(b) => b,
        Err(_) => {
            return Ok(json!({ "path": rel, "verdict": "NOT_FOUND",
                "hint": format!("读不到「{rel}」——路径按根相对给；res.listSandbox 可列真名") }));
        }
    };
    let text = String::from_utf8_lossy(&raw);
    crate::protocol::graph_expr_reply(
        &rel,
        raw.len(),
        &text,
        args.get("expand"),
        args.get("outputs"),
    )
    .map_err(|e| match e {
        crate::protocol::GraphFail::TooLarge(m) => (
            "TOO_LARGE".to_string(),
            crate::protocol::errf("TOO_LARGE", m),
        ),
        crate::protocol::GraphFail::BadArgs(m) => {
            ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
        }
    })
}

// ─────────────────────── #13 P3-e：user.* 五颗的桌面臂（实体全在 user_tools.rs——校验/沙箱/落盘一处主人） ───────────────────────

/// 臂层共用：册上 id 名册（user.* 撞内置判定吃）＝DESKTOP_TOOLS 现算（⛔ 第二份名单）。pub＝main.rs 的启动装载/换根重装同吃。
pub fn desktop_tool_ids() -> Vec<String> {
    DESKTOP_TOOLS.iter().map(|t| t.id.to_string()).collect()
}

/// user.installTool：ephemeral:true＝会话级（只进内存册）；缺省＝工程级落盘 .vv/tools/。
/// 拒单六码族逐字透传（SCHEMA_INVALID/FORBIDDEN_TOKEN/SELFTEST_FAILED/ALREADY_EXISTS/USER_TOOL_FAULT/TOOL_TIMEOUT）。
fn user_install_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let script = args.get("script").and_then(|v| v.as_str()).unwrap_or("");
    let manifest = args.get("manifest").cloned().unwrap_or(Value::Null);
    let name_arg = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
    // args.name 与 manifest.name 分家＝同一颗名两处写（只留 manifest 那颗）——与扩展壳 proveHead 同序
    if !name_arg.is_empty() {
        if let Some(mn) = manifest.get("name").and_then(|v| v.as_str()) {
            if mn != name_arg {
                return Err(("SCHEMA_INVALID".into(), format!("args.name「{name_arg}」与 manifest.name「{mn}」分家（同一颗名两处写——只留 manifest 那颗）")));
            }
        }
    }
    let r = if args.get("ephemeral").and_then(|v| v.as_bool()) == Some(true) {
        user_tools::install_session_tool(script, &manifest, &desktop_tool_ids())
    } else {
        user_tools::install_project_tool(root, script, &manifest, &desktop_tool_ids())
    };
    match r {
        Ok(e) => Ok(
            json!({ "ok": true, "installed": format!("user.{}", e.name), "version": e.version, "sha256": e.sha256, "ephemeral": e.source == "session" }),
        ),
        Err(e) => Err((e.code.to_string(), e.message)),
    }
}

/// user.runTool：名册查 → params 过 manifest.inputSchema（gates::bad_type_paths＝与闸②同一把尺）→
/// graphPath 预读折图（api_rel＋.djs＋graph_read_reply——与 graph.read 同一套判序）→ 沙箱跑。
fn user_run_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let tool = args.get("tool").and_then(|v| v.as_str()).unwrap_or("");
    let entry = match user_tools::lookup_user_tool(tool) {
        Some(e) => e,
        None => {
            return Err((
                "NOT_REGISTERED".into(),
                format!(
                "「{tool}」不在名册——先 user.installTool 装上（进程关＝册清；工程级＝启动装回）"
            ),
            ))
        }
    };
    let params = args
        .get("params")
        .cloned()
        .filter(|p| p.is_object())
        .unwrap_or_else(|| json!({}));
    let bad = crate::gates::bad_type_paths(
        &entry
            .manifest
            .get("inputSchema")
            .cloned()
            .unwrap_or(json!({})),
        &params,
    );
    if !bad.is_empty() {
        return Err((
            "BAD_ARGS".into(),
            format!("params 不合 inputSchema：{}", bad.join(", ")),
        ));
    }
    let mut graph = Value::Null;
    let mut graph_sha256 = Value::Null;
    if let Some(gp) = args.get("graphPath").and_then(|v| v.as_str()) {
        let rel = crate::protocol::api_rel(gp).map_err(|e| ("BAD_ARGS".to_string(), e))?;
        if !rel.to_lowercase().ends_with(".djs") {
            return Ok(
                json!({ "ok": true, "tool": format!("user.{}", entry.name), "verdict": "BAD_EXT", "hint": "graphPath 只收 .djs" }),
            );
        }
        let raw = match std::fs::read(root.join(&rel)) {
            Ok(b) => b,
            Err(_) => {
                return Ok(
                    json!({ "ok": true, "tool": format!("user.{}", entry.name), "verdict": "NOT_FOUND", "hint": format!("读不到「{rel}」") }),
                )
            }
        };
        graph_sha256 = json!(user_tools::sha256_hex_bytes(&raw));
        graph = crate::protocol::graph_model_json(
            &rel,
            raw.len(),
            &String::from_utf8_lossy(&raw),
            None,
        ) // 喂沙盒脚本＝完整模型层（⛔ 回包帽截断体——2026-11-08 层拆同族）
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => (
                "TOO_LARGE".to_string(),
                crate::protocol::errf("TOO_LARGE", m),
            ),
            crate::protocol::GraphFail::BadArgs(m) => {
                ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m))
            }
        })?;
    }
    match user_tools::run_user_tool(&entry, &json!({ "graph": graph, "params": params })) {
        Ok(result) => Ok(json!({
            "ok": true, "tool": format!("user.{}", entry.name), "version": entry.version, "result": result,
            "basis": { "graphPath": args.get("graphPath").cloned().unwrap_or(Value::Null), "graphSha256": graph_sha256, "scriptSha256": entry.sha256 },
        })),
        Err(e) => Err((e.code.to_string(), e.message)),
    }
}

/// user.rollbackTool：工程级＝改 current＋换装；会话级＝只留当前版（to＝当前版幂等 ok、其余 NOT_FOUND）。
fn user_rollback_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let name = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let to = args.get("to").and_then(|v| v.as_str()).unwrap_or("");
    let entry = match user_tools::lookup_user_tool(name) {
        Some(e) => e,
        None => {
            return Err((
                "NOT_REGISTERED".into(),
                format!("「{name}」不在名册——user.listTools 现读在册表"),
            ))
        }
    };
    let rolled = if entry.source == "project" {
        match user_tools::rollback_project_tool(root, name, to)
            .map_err(|e| (e.code.to_string(), e.message))?
        {
            Some(()) => true,
            None => false,
        }
    } else {
        user_tools::rollback_session_tool(name, to).unwrap_or(false)
    };
    if !rolled {
        return Err((
            "NOT_FOUND".into(),
            format!(
                "版本「{to}」不在 user.{} 的 versions 表（在册：{}）",
                entry.name,
                entry.versions.join("／")
            ),
        ));
    }
    Ok(json!({ "ok": true, "tool": format!("user.{}", entry.name), "version": to }))
}

/// user.uninstallTool：工程级＝删整目录＋摘行；会话级＝摘内存行。未装＝NOT_REGISTERED（幂等拒）。
fn user_uninstall_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let name = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let entry = match user_tools::lookup_user_tool(name) {
        Some(e) => e,
        None => {
            return Err((
                "NOT_REGISTERED".into(),
                format!("「{name}」不在名册——user.listTools 现读在册表"),
            ))
        }
    };
    if entry.source == "project" {
        user_tools::uninstall_project_tool(root, name)
            .map_err(|e| (e.code.to_string(), e.message))?;
    } else {
        user_tools::uninstall_session_tool(name);
    }
    Ok(json!({ "ok": true, "removed": format!("user.{}", entry.name) }))
}

/// JSON 回包的 UTF-8 字节数（＝TS 侧 `jsonUtf8Bytes(JSON.stringify(...))` 同义——键序⛔ 影响长度）。
/// compile.hierarchy 64KB／project.doctor 128KB／res.parseFile 256KB 三顶帽共用这一颗（⛔ 再数 UTF-16 位）。
fn json_bytes(v: &Value) -> usize {
    serde_json::to_string(v).map(|s| s.len()).unwrap_or(0)
}

/// `toolsDomain.ts::capLists256` 镜像（P9 纪律）：回包超 256KB ⇒ 旗标**先进包再量**
/// （truncated:true＋capBytes:262144），然后循环：抓最长数组（len>1 才候选、只穿对象⛔ 进数组）、
/// 折半留头（`splice(ceil(len/2))` 语义），直到装下或没有可折的（那时也照交＝扩展壳同支）。
/// ⚠ 走树序＝BTreeMap 字母序（扩展壳＝插入序）：同长数组谁先折在>1 颗同框时才分得出来，在册引擎差。
fn cap_lists_256(mut obj: Value) -> Value {
    fn collect_arrays(o: &Value, p: &str, out: &mut Vec<String>) {
        if let Some(m) = o.as_object() {
            for (k, v) in m {
                let q = if p.is_empty() {
                    k.clone()
                } else {
                    format!("{p}.{k}")
                };
                if let Some(a) = v.as_array() {
                    if a.len() > 1 {
                        out.push(q);
                    }
                } else if v.is_object() {
                    collect_arrays(v, &q, out);
                }
            }
        }
    }
    fn arr_len(o: &Value, path: &str) -> Option<usize> {
        let mut cur = o;
        for seg in path.split('.') {
            cur = cur.get(seg)?;
        }
        cur.as_array().map(|a| a.len())
    }
    fn arr_mut<'a>(o: &'a mut Value, path: &str) -> Option<&'a mut Vec<Value>> {
        let mut cur = o;
        for seg in path.split('.') {
            cur = cur.get_mut(seg)?;
        }
        cur.as_array_mut()
    }
    const CAP: usize = 262144;
    if json_bytes(&obj) <= CAP {
        return obj;
    }
    let o = obj.as_object_mut().expect("capLists256 只吃对象（两壳同）");
    o.insert("truncated".into(), json!(true));
    o.insert("capBytes".into(), json!(CAP));
    loop {
        let mut paths = Vec::new();
        collect_arrays(&obj, "", &mut paths);
        let mut best: Option<String> = None;
        let mut best_len = 0usize;
        for q in paths {
            let l = arr_len(&obj, &q).unwrap_or(0);
            if l > best_len {
                best_len = l;
                best = Some(q);
            }
        }
        let Some(q) = best else { break };
        let arr = arr_mut(&mut obj, &q).unwrap();
        let keep = arr.len().div_ceil(2);
        arr.truncate(keep);
        if json_bytes(&obj) <= CAP {
            break;
        }
    }
    obj
}

/// `compile.hierarchy`（mcp 面）：entry（根相对 .v）为根、depth（帽 4）全展开成平表——
/// 用的就是层次树下钻主人那一套（`trees.ts::hierInstancesOf` 的镜像：环守卫按类型链；
/// 绑定权威先于同名索引——2026-10-20 分岔修的那条）；T4 起实例级（6b3d465 同尺）：
/// instance＝实例名、module＝类型、line＝那颗例化自己的行（`parse_verilog_instance_rows`）。
/// 预算 500 颗＋回包 64KB 帽（二分截＋truncated/total/note 如实）。幂等只读。
fn compile_hierarchy_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("entry").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let ext = rel.rsplit('.').next().unwrap_or("").to_lowercase();
    if !crate::protocol::VERILOG_EXT.contains(&ext.as_str()) {
        return Ok(json!({ "entry": rel, "verdict": "BAD_EXT",
            "hint": "只认 .v/.sv/.vh（与 compile.closure 同域）；.djs 的层级见 bindings.audit / res.parseFile" }));
    }
    if !root.join(&rel).is_file() {
        return Ok(
            json!({ "entry": rel, "verdict": "NOT_FOUND", "hint": format!("入口「{rel}」不存在——res.listProject 列真名") }),
        );
    }
    // depth 折叠＝`Math.min(4, Math.max(1, Math.floor(Number(a.depth)) || 4))` 逐算子镜像
    //（缺省/非数字＝NaN→4；0→4；负值→max(1,·) 抬回 1；JSON 数⛔ 出 NaN，None 即"没给"）。
    let cap_d = {
        let fl = args.get("depth").and_then(|v| v.as_f64()).map(f64::floor);
        let inner = match fl {
            None => 4.0,
            Some(x) if x == 0.0 => 4.0,
            Some(x) => x,
        };
        inner.max(1.0).min(4.0) as i64
    };
    let def_map = crate::protocol::scan_defs(root);
    // T4 实例级（2026-11-08·扩展线 6b3d465 同尺）：实例名与行号都来自 `parse_verilog_instance_rows`——
    // 旧形 lineCache 按**类型**查首现行（同类型第二颗实例的行号张冠李戴）＋instance 塞类型（冒充），
    // 外加类型级去重把 `ext u0/u1` 压成一行（实例清单冒充类型清单）。环守卫照旧按**类型**链；
    // 绑定权威先于同名索引（编译域的绑定键＝类型：`{file}::{type}` 前缀键 ?? 裸键）。
    let hier_instances_of =
        |file_rel: &str, chain: &str| -> Option<Vec<(String, String, Option<String>, usize)>> {
            let seen: std::collections::HashSet<&str> =
                chain.split('/').filter(|s| !s.is_empty()).collect();
            let src = std::fs::read_to_string(root.join(file_rel)).ok()?;
            let ovs = crate::protocol::bindings_chain(root, file_rel);
            let mut out: Vec<(String, String, Option<String>, usize)> = Vec::new();
            for row in crate::protocol::parse_verilog_instance_rows(&src) {
                if seen.contains(row.ty.as_str()) {
                    continue;
                }
                let bound = ovs
                    .get(&format!("{file_rel}::{}", row.ty))
                    .or_else(|| ovs.get(&row.ty))
                    .map(|v| crate::protocol::str_of(v));
                let def = bound.filter(|v| !v.is_empty()).or_else(|| {
                    def_map
                        .iter()
                        .find(|(m, _)| *m == row.ty)
                        .map(|(_, f)| f.clone())
                });
                out.push((row.name, row.ty, def, row.line));
            }
            Some(out)
        };
    let mut nodes: Vec<Value> = Vec::new();
    let mut budget: i64 = 500;
    let mut truncated = false;
    let mut queue: std::collections::VecDeque<(String, String, i64)> =
        [(rel.clone(), String::new(), 0i64)].into_iter().collect();
    while !queue.is_empty() && budget > 0 {
        let (cur_file, cur_chain, cur_depth) = queue.pop_front().unwrap();
        let Some(kids) = hier_instances_of(&cur_file, &cur_chain) else {
            continue;
        };
        for (inst, module, def, line) in kids {
            if budget <= 0 {
                truncated = true;
                break;
            } // `budget-- <= 0`：先判后减
            budget -= 1;
            let chain = if cur_chain.is_empty() {
                module.clone()
            } else {
                format!("{cur_chain}/{module}")
            };
            nodes.push(json!({
                "chain": chain.clone(), "instance": inst, "module": module,
                "defFile": def.clone(), "line": line, "depth": cur_depth + 1,
            }));
            if let Some(d) = def {
                if cur_depth + 1 < cap_d {
                    queue.push_back((d, chain, cur_depth + 1));
                }
            }
        }
    }
    if !queue.is_empty() && !truncated {
        truncated = true;
    }
    let total = nodes.len();
    let mut out = json!({ "entry": rel, "root": rel, "depthCap": cap_d, "total": total, "truncated": truncated, "nodes": nodes });
    // 64KB 帽：二分找到「带 note／truncated 的那一份形状」装得下的最多颗数（R238／#170 口径：量的就是交回的那份）
    let shaped = |n: usize| -> Value {
        json!({
            "entry": rel, "root": rel, "depthCap": cap_d, "total": total, "truncated": true,
            "nodes": out["nodes"].as_array().unwrap().iter().take(n).cloned().collect::<Vec<Value>>(),
            "note": format!("nodes 已按 64KB 帽截到 {n} 颗（total＝全量 {total}——不把截断当全貌）"),
        })
    };
    if json_bytes(&shaped(total)) > 65536 {
        let (mut lo, mut hi) = (0usize, total);
        while lo < hi - 1 {
            let mid = (lo + hi) / 2;
            if json_bytes(&shaped(mid)) <= 65536 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        out = shaped(lo);
    }
    Ok(out)
}

/// 从失败串首折机读码（与 protocol::err_code 同形——两壳/两模块各一份⛔ 值得共享，十行纯函数）。
fn err_code(msg: &str) -> Option<&str> {
    let rest = msg.strip_prefix("[API_")?;
    let end = rest.find(']')?;
    (!rest[..end].is_empty()).then(|| &rest[..end])
}

/// 注册表现读颗数（posture 那句上屏话用它——⛔ 把数字写死在文案里，颗数一改文案就变谎话）。
pub fn registry_len() -> usize {
    DESKTOP_TOOLS.len()
}

/// 桌面在册且**要人点头**的那些颗（R227／#118：给"桥就位"那句进路文本现算用——那句以前手写
/// "写面三颗（fs.writeTextFile／host.copyToSandbox／host.setDocBindings）"，而现读只有两颗要点头、
/// 名单也早已不符＝#150 那颗"颗数⛔ 抄进面向 agent 的话"在 `agent.rs` 的漏网之鱼）。
pub fn approving_ids() -> Vec<&'static str> {
    DESKTOP_TOOLS
        .iter()
        .filter(|t| t.requires_approval)
        .map(|t| t.id)
        .collect()
}

/// R226／#123：发布出去的 `inputSchema` 里那颗 `required` 由**名册注入**，⛔ 每颗 schema 函数再手写一遍。
/// 旧形状＝闸吃 `DesktopTool.required`、agent 看 schema 里另一份手写的 `"required"`——同一颗工具两份真值，
/// 谁漂了都静默（#123 登记的原话是"一颗档里写两遍"）。空必填＝不带那颗键（与旧行为一致，⛔ 多一颗噪音键）。
fn published_schema(id: &str, mut s: Value) -> Value {
    let req = crate::gates::mcp_required(id);
    if !req.is_empty() {
        if let Some(o) = s.as_object_mut() {
            o.insert(
                "required".to_string(),
                req.iter().map(|k| json!(k)).collect(),
            );
        }
    }
    // p98：只在发给 agent 的发布视图补「省略 files」用法，⛔ 改 registry 原 schema（API 生成文档以它为正本）。
    if id == "host.copyToSandbox" {
        if let Some(o) = s.as_object_mut() {
            o.insert("description".to_string(), json!(COMPILE_COPY_SANDBOX_USAGE));
        }
    }
    s
}

/// activation／bridge 两张脸的唯一产地（sys.ping 与 sys.getStatus 共用——一颗真源，⛔ 两处各拼各的）。
/// activation 桌面诚实值：没有 VS Code 式分段检查点账——`done:true`＝桥能应答即宿主已起、
/// `checkpoints:[]`＝桌面壳 activate 没有分段账本可抄（⛔ 编几颗假里程碑充数）；`uptimeMs`＝BRIDGE_T0 至今。
fn activation_face() -> Value {
    json!({
        "done": true,
        "failedAfter": Value::Null,
        "checkpoints": [],
        "uptimeMs": BRIDGE_T0.get_or_init(std::time::Instant::now).elapsed().as_millis(),
    })
}

/// bridge 五键＝LISTENING（根管）／LISTENING_INST（实例管）／YIELDED∥SKIPPED／CONNS 四处账＋
/// pipe_name_for（pipe 只在 listening 时报＝扩展壳「门在哪只在门开着时说」同义；没在听时 skipped 如实交
/// 原因——闸拦（env/契约）或双开让位）。RT-27①：`pipeInstance`＝本进程实例管（每窗一根，⛔ 让位）——
/// in-app agent 走它＝审批卡上自己的窗；外部 agent 按根连 `pipe`＝落在主窗（文档口径）。
fn bridge_face(root: &Path) -> Value {
    let listening = bridge_listening();
    let inst = LISTENING_INST.load(Ordering::Relaxed);
    json!({
        "listening": listening,
        "pipe": if listening { pipe_name_live(&root.to_string_lossy()).map(|p| json!(p)).unwrap_or(Value::Null) } else { Value::Null },
        "pipeInstance": if inst { pipe_name_for_instance(&root.to_string_lossy(), std::process::id()).map(|p| json!(p)).unwrap_or(Value::Null) } else { Value::Null },
        "conns": CONNS.load(Ordering::Relaxed),
        "skipped": if !listening {
            SKIPPED.lock().unwrap_or_else(|p| p.into_inner()).map(|s| json!(s)).unwrap_or_else(|| {
                if YIELDED.load(Ordering::Relaxed) {
                    json!("双开让位（管道已有活服务——扩展壳/另一实例在接待这个工程；本窗 agent 走实例管不受影响）")
                } else { Value::Null }
            })
        } else { Value::Null },
    })
}

/// `sys.ping`（mcp 面）＝牌与契约那颗 `{alive, activation, bridge}`——活体探针，零实参零副作用。
/// 两张脸的正本在 `activation_face`／`bridge_face`（与 sys.getStatus 共用）。
fn sys_ping_json(root: &Path) -> Value {
    json!({ "alive": true, "activation": activation_face(), "bridge": bridge_face(root) })
}

/// openDocs 脸的唯一产地（sys.getStatus／sys.ctxSnapshot 共用）：桌面单文档壳 ⇒ 0/1 颗；
/// 画布即改即落盘 ⇒ `dirty:false` 是实话；name＝绝对斜杠形（与扩展壳 `fsPath.replace` 同义）。
fn open_docs_face(root: &Path, current_doc: Option<&str>) -> Value {
    Value::Array(current_doc
        .map(|rel| vec![json!({ "name": root.join(rel).to_string_lossy().replace('\\', "/"), "dirty": false })])
        .unwrap_or_default())
}

/// `sys.getStatus`（mcp 面）＝牌与契约那 10 键。与扩展壳同位各键的桌面读法：
/// `registeredTools`＝**本壳**注册表颗数（DESKTOP_TOOLS.len()——与扩展壳 listTools() 同位不同数＝
/// 各自报各自的册，sys.selfCheck 那颗早已同口径）；`openDocs`＝宿主读面 current_doc（桌面单文档壳
/// ⇒ 0/1 颗；画布即改即落盘 ⇒ `dirty:false` 是实话）；`lastCompile`＝null（桌面无最近编译单内存态＝
/// 扩展壳零编译会话那支，同支同形如实，⛔ 造假句柄）。activation/bridge 与 sys.ping 同一颗产地。
fn sys_get_status_json(root: &Path, contract: &Value, current_doc: Option<String>) -> Value {
    json!({
        "apiVersion": contract.get("apiVersion").cloned().unwrap_or(Value::Null),
        "surfacesGlobal": contract.get("surfacesGlobal").cloned().unwrap_or_else(|| json!({})),
        "contractTools": contract.get("tools").and_then(|t| t.as_object()).map(|m| m.len()).unwrap_or(0),
        "registeredTools": DESKTOP_TOOLS.len(),
        "projectRoot": root.to_string_lossy().replace('\\', "/"),
        "activation": activation_face(),
        "bridge": bridge_face(root),
        "openDocs": open_docs_face(root, current_doc.as_deref()),
        "lastCompile": Value::Null,
    })
}

/// R441／#205：工作台上下文的进程级槽（`static`——一进程一工作台，先例＝agent.rs 的 `CURRENT` 那族）。
/// 谁写：`reportWorkbenchContext` 上行臂（webview 的 dockview 事件防抖推）；谁读：`sys_ctx_snapshot_json`
/// 经 `BridgeHost::workbench_ctx`（TauriHost 读这颗全局，FakeHost 用槽预置——同一颗 trait 面）。
/// 缺席（boot 窗/重载窗/台架）＝ None ⇒ ctxSnapshot 三面回旧诚实值——「没有工作台」的真话。
static WORKBENCH_CTX: Mutex<Option<Value>> = Mutex::new(None);

/// 槽的取那半（TauriHost::workbench_ctx 与测试对账直读共用；锁中毒＝沿毒锁取值——那颗锁只在短临界区碰）。
pub(crate) fn workbench_ctx() -> Option<Value> {
    WORKBENCH_CTX
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .clone()
}

/// `reportWorkbenchContext`（deskLocal・rpc 面）本体：工作台→宿主上下文上行（fire-and-forget——
/// 成功回 Null 无读数面，读数走 sys.ctxSnapshot）。三面形状闸逐位（⛔ 静默吞——吞了坏推送＝
/// 宿主持旧上下文答「现场是什么」，比缺数据更坏）：
///  · `activeEditor`：null 或 {path:根相对, languageId:string}（api_rel 那把闸——绝对/越根当场拒）；
///  · `lastTextUri`：null 或根相对（同闸）；
///  · `visibleTabs`：[{label,kind,active}] 逐键 typed；
/// 三键缺一即拒（推送方三面俱全——缺键＝形状漂移，不做默认补）。`args`＝Value::Null ⇒ 清槽
/// （工作台离场——boot 窗/重载窗/关最后一格；回包照 Null）。拒单⛔ 冲掉已入库好值（校验全过才落槽）。
pub(crate) fn report_workbench_context_at(args: Value) -> Result<Value, String> {
    if args.is_null() {
        *WORKBENCH_CTX.lock().unwrap_or_else(|p| p.into_inner()) = None;
        return Ok(Value::Null);
    }
    let obj = args.as_object().ok_or_else(|| errf("BAD_ARGS", "reportWorkbenchContext：实参须是三面对象（activeEditor/lastTextUri/visibleTabs）或 null（离场清槽）"))?;
    for k in ["activeEditor", "lastTextUri", "visibleTabs"] {
        if !obj.contains_key(k) {
            return Err(errf("BAD_ARGS", format!("reportWorkbenchContext 缺三面键之一：{k}（推送方三面俱全——缺键＝形状漂移，不做默认补）")));
        }
    }
    let active_editor = match obj.get("activeEditor") {
        Some(Value::Null) | None => Value::Null,
        Some(v) => {
            let path = v.get("path").and_then(|p| p.as_str()).ok_or_else(|| {
                errf(
                    "BAD_ARGS",
                    "reportWorkbenchContext：activeEditor.path 要根相对字符串",
                )
            })?;
            let lang = v
                .get("languageId")
                .and_then(|l| l.as_str())
                .ok_or_else(|| {
                    errf(
                        "BAD_ARGS",
                        "reportWorkbenchContext：activeEditor.languageId 要字符串",
                    )
                })?;
            json!({ "path": crate::protocol::api_rel(path)?, "languageId": lang })
        }
    };
    let last_text = match obj.get("lastTextUri") {
        Some(Value::Null) | None => Value::Null,
        Some(v) => {
            let rel = v.as_str().ok_or_else(|| {
                errf(
                    "BAD_ARGS",
                    "reportWorkbenchContext：lastTextUri 要根相对字符串或 null",
                )
            })?;
            Value::String(crate::protocol::api_rel(rel)?)
        }
    };
    let tabs_src = obj.get("visibleTabs").ok_or_else(|| {
        errf(
            "BAD_ARGS",
            "reportWorkbenchContext 缺三面键之一：visibleTabs",
        )
    })?;
    let tabs_arr = tabs_src.as_array().ok_or_else(|| {
        errf(
            "BAD_ARGS",
            "reportWorkbenchContext：visibleTabs 要数组（{label,kind,active} 逐键）",
        )
    })?;
    let mut visible_tabs: Vec<Value> = Vec::with_capacity(tabs_arr.len());
    for t in tabs_arr {
        let label = t
            .get("label")
            .and_then(|x| x.as_str())
            .ok_or_else(|| errf("BAD_ARGS", "reportWorkbenchContext：页签 label 要字符串"))?;
        let kind = t
            .get("kind")
            .and_then(|x| x.as_str())
            .ok_or_else(|| errf("BAD_ARGS", "reportWorkbenchContext：页签 kind 要字符串"))?;
        let active = t
            .get("active")
            .and_then(|x| x.as_bool())
            .ok_or_else(|| errf("BAD_ARGS", "reportWorkbenchContext：页签 active 要布尔"))?;
        visible_tabs.push(json!({ "label": label, "kind": kind, "active": active }));
    }
    *WORKBENCH_CTX.lock().unwrap_or_else(|p| p.into_inner()) = Some(json!({
        "activeEditor": active_editor,
        "lastTextUri": last_text,
        "visibleTabs": visible_tabs,
    }));
    Ok(Value::Null)
}

/// `sys.ctxSnapshot`（mcp 面）＝牌与契约那 6 键（L2「现场是什么」——只供**看见**，写目标仍须显式实参）。
/// R441／#205 交真相：activeEditor/lastTextUri/visibleTabs 三面＝工作台上行真值（`BridgeHost::workbench_ctx`
/// ——TauriHost 读进程级槽/FakeHost 读预置槽）；工作台缺席（boot 窗/重载窗/台架）⇒ null/[] 旧诚实值
/// （工具自述「全字段可 null，null 也是真话」＝如实，⛔ 造假）。路径推入根相对、出面折绝对斜杠形
/// （与 activeSandboxDoc.name 同形——镜像扩展壳 fsPath 那把尺）。compilePanel＝{open:false,lastJob:null}
/// （桌面无那颗 VS Code 面板——上行通道也 ⛔ 编它）；activeSandboxDoc＝current_doc 里那颗 .djs
/// （role＝根表 circuits 名单口径，与沙盒树同一把尺）；openDocs 与 sys.getStatus 同一颗产地。
fn sys_ctx_snapshot_json(root: &Path, current_doc: Option<String>, ctx: Option<Value>) -> Value {
    let active_sandbox = current_doc
        .as_deref()
        .filter(|d| d.to_lowercase().ends_with(".djs"))
        .map(|rel| {
            let circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
                .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
                .unwrap_or_default()
                .iter()
                .map(|x| crate::protocol::str_of(x))
                .collect();
            json!({
                "name": root.join(rel).to_string_lossy().replace('\\', "/"),
                "role": if circuits.iter().any(|c| c == rel) { "circuit" } else { "part" },
            })
        });
    // R441／#205：三面折入（上行真值——形状由上行臂校验过，这里只折形不设第二道闸）。
    let ctx = ctx.unwrap_or(Value::Null);
    let active_editor = ctx.get("activeEditor").filter(|v| !v.is_null()).map(|v| json!({
        "path": root.join(v.get("path").and_then(|p| p.as_str()).unwrap_or("")).to_string_lossy().replace('\\', "/"),
        "languageId": v.get("languageId").cloned().unwrap_or(Value::Null),
    }));
    let last_text = ctx
        .get("lastTextUri")
        .and_then(|v| v.as_str())
        .map(|rel| root.join(rel).to_string_lossy().replace('\\', "/"));
    json!({
        "activeEditor": active_editor.unwrap_or(Value::Null),
        "lastTextUri": last_text.map(Value::String).unwrap_or(Value::Null),
        "activeSandboxDoc": active_sandbox.unwrap_or(Value::Null),
        "compilePanel": { "open": false, "lastJob": Value::Null },
        "openDocs": open_docs_face(root, current_doc.as_deref()),
        "visibleTabs": ctx.get("visibleTabs").cloned().unwrap_or(json!([])),
    })
}

/// 桌面注册表的对外目录。
/// ⚠ `surfaces` 逐颗从**生效契约**取（R200／#151）——旧版给每颗硬写 `["mcp"]`，于是工程把某颗的 mcp 面裁掉之后
/// **目录照报可用**、真打一枪才被闸②拒成 `surface-denied`：那句"哪条端点现在通"只有打过才知道，
/// 而这条路上⛔ `sys.describeTool`（#146）。交出去的是契约原值（可能是 `["ui","mcp"]`／`["rpc","mcp"]`／`[]`），
/// "本桥只从 mcp 面接枪"那句话归 `scope`＝`desktop-registry`。
/// 同一颗源也给了顶层两颗（`apiVersion`／`surfacesGlobal`）：目录里看不出"整台端点被关"还是"单颗被裁"时，
/// 这两颗就是那句区分（与扩展壳 `sys.listTools` 同键，见契约那颗的第二支）。
/// ⚠ `requiresApproval` 与 `surfaces` **同一颗源**（闸④那把加严由 `gates::approval_required` 答）：
/// 旧版同一行里 `surfaces` 吃生效契约而 `requiresApproval` 吃静态表＝目录自己两张脸，而工程档把一颗写面拧严时
/// 目录说"不用点头"、闸也说"不用点头"（`mcp-server.cjs` 还拿这颗键给审批档的工具分等待超时＝绕审的谎上了超时那维）。
fn tools_list_json(contract: &Value) -> Value {
    let tools: Vec<Value> = DESKTOP_TOOLS
        .iter()
        .map(|t| {
            let ct = contract.get("tools").and_then(|x| x.get(t.id));
            let mut row = json!({
                "id": t.id, "title": t.title, "description": t.description,
                "schema": published_schema(t.id, (t.schema)()),
                "surfaces": ct.and_then(|c| c.get("surfaces")).cloned().unwrap_or_else(|| json!([])),
                "perm": t.perm, "sideEffects": t.side_effects,
                "requiresApproval": crate::gates::approval_required(contract, t.id, t.requires_approval),
                "returns": t.returns,
            });
            // R208（#121）：折后旋钮只在契约里**有值时**入行（默认账零实例＝行上零噪音；镜像扩展壳 rows 那两键）。
            for key in ["timeoutMs", "maxConcurrent"] {
                if let Some(v) = ct.and_then(|c| c.get(key)).cloned() {
                    row[key] = v;
                }
            }
            // 2026-11-07 块一（真机 vv-perm-tiers 实锤）：工程外三档/降级警示卡＝**动态**审批——静态
            // requiresApproval=false 的颗也可能这一枪先等人点头，而 mcp-server.cjs 的分档超时只吃静态那颗
            // ⇒ 人读卡超 30s，桥先丢回包、卡还活着、点了照落盘＝R167d「agent 已走、卡还挂着」借尸还魂。
            // 本族（outside_gate 名册非空＝八颗 fs.*）标出来，桥的分档按审批窗等（与静态卡同帽）。
            if !outside_targets_of(t.id).is_empty() {
                row["dynamicApproval"] = json!(true);
            }
            row
        })
        .collect();
    // R198（#113）：这颗名字在两壳回答两个问题（扩展壳＝契约全册，这里＝本壳桥在册那几颗；两边的册由 `sys.listTools`／`gates.rs` 那颗 assert 各自现报）。
    // 交回 `total` ＋ `scope` ＝让外部 MCP client 分得清"拿到的是全册还是子集"——
    // 旧版只交 `tools`，agent 数到 8 颗就写"这颗工程只有 8 颗工具"（R172"帽咬了而那句不上屏"的 API 版）。
    // #13 P3-e 收尾：`userRegistry` 段上桌（user_tools.rs 既上桌，「现读不回」的豁免期结束——diverge 名册那行同批销账）；
    // 与扩展壳同一颗源语义：scope:'user-registry'＋list_user_tools() 现读（⛔ 混进内置面的 tools/total）。
    let total = tools.len();
    json!({
        "apiVersion": contract.get("apiVersion").cloned().unwrap_or(Value::Null),
        "surfacesGlobal": contract.get("surfacesGlobal").cloned().unwrap_or_else(|| json!({})),
        "tools": tools, "total": total, "scope": "desktop-registry",
        "userRegistry": { "scope": "user-registry", "tools": crate::user_tools::list_user_tools() },
    })
}

// ────────────────────────────── 协议纯函数（判全在这，socket 层只收发）──────────────────────────────

/// 本窗显式完全访问可免普通审批卡的**窄名单**：只收工程内文本/绑定/电路编辑。
/// 删除、移动/重名、导入导出、快照恢复、系统/shell/测试、安装卸载、编译仿真与 undo 都不在册；
/// 端点/授权/实参/路径校验仍先跑，外部目标与独立 allowShell 闸也一概不动。
fn full_access_mcp_tool(tool: &str) -> bool {
    matches!(
        tool,
        "fs.writeTextFile"
            | "fs.appendTextFile"
            | "bindings.set"
            | "bindings.complete"
            | "circuits.toggle"
            | "circuits.patchCell"
            | "circuits.editGraph"
    )
}

/// 一行请求文本 → 一行回包文本。⛔ 抛：一切异常折成 ok:false（连接要活到下一枪）。
/// 每枪都上账（含被拒——§9.5「每次调用必进账」两壳同纪）。
///
/// F2（P2-1）：**MCP 调用上屏**——外层包装：解析出 tool 名后发 `tool_use`（invoke），inner 跑完发
/// `shell`（回执摘要：ok/code/字节数/verdict）——成对同 command 串（AIPanel 的在途卡按 command 配对补结果）。
/// 闸拒枪同样成对（被拒也是 agent 干的——透明＝F2 的本意）。事件形状＝共享前端词表在册两颗（⛔ 自造）。
pub fn handle_line(root: &Path, line: &str, host: &mut dyn BridgeHost) -> String {
    // 工具名先探（信封坏＝探不到⇒照发一颗「（信封不是合法 JSON）」——透明先于判定）
    let probe: Option<Value> = serde_json::from_str(line).ok();
    let probe_tool = probe
        .as_ref()
        .and_then(|v| v.get("tool"))
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(String::from);
    let args_brief = probe
        .as_ref()
        .and_then(|v| v.get("args"))
        .map(|a| serde_json::to_string(a).unwrap_or_default())
        .map(|s| {
            if s.chars().count() > 120 {
                s.chars().take(120).collect::<String>() + "…"
            } else {
                s
            }
        })
        .unwrap_or_default();
    let cmd_label = match &probe_tool {
        Some(t) => format!("{t} {args_brief}").trim_end().to_string(),
        None => "（信封不是合法 JSON）".to_string(),
    };
    host.note_tool_event(
        json!({ "sessionId": "", "type": "tool_use", "tool": "mcp", "command": cmd_label }),
    );
    let out = handle_line_inner(root, line, host);
    // 回执摘要：ok/code/字节数（＋verdict 支点名）——⛔ 整包原文上屏（回包里可能有工程内容）
    let brief = serde_json::from_str::<Value>(&out).ok();
    let ok = brief
        .as_ref()
        .and_then(|v| v.get("ok"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let code = brief
        .as_ref()
        .and_then(|v| v.get("code"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let verdict = brief
        .as_ref()
        .and_then(|v| v.get("result"))
        .and_then(|r| r.get("verdict"))
        .and_then(|v| v.as_str())
        .map(|s| format!(" verdict={s}"))
        .unwrap_or_default();
    let summary = format!(
        "ok={ok}{}{} bytes={}",
        if code.is_empty() {
            String::new()
        } else {
            format!(" code={code}")
        },
        verdict,
        out.len()
    );
    let mut receipt = json!({ "sessionId": "", "type": "shell", "command": cmd_label, "exitCode": if ok { 0 } else { 1 } });
    if ok {
        receipt["stdout"] = json!(summary);
    } else {
        receipt["stderr"] = json!(format!(
            "{summary}｜{}",
            brief
                .as_ref()
                .and_then(|v| v.get("message"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .chars()
                .take(120)
                .collect::<String>()
        ));
    }
    host.note_tool_event(receipt);
    out
}

/// 协议判定本体（F2 起＝内层；外层那颗只做上屏包装）。
fn handle_line_inner(root: &Path, line: &str, host: &mut dyn BridgeHost) -> String {
    let t0 = std::time::Instant::now();
    let trace = audit::trace_id();
    let req: Value = match serde_json::from_str(line) {
        Ok(v) => v,
        Err(e) => {
            // 解析错误可能带请求片段，只保留位置；同号审计仍受 IO 成功与否约束。
            let msg = format!(
                "[API_BAD_REQUEST] 请求不是合法 JSON（行 {}，列 {}；原文未记录）",
                e.line(),
                e.column()
            );
            audit::log(
                root,
                "(无 tool)",
                crate::gates::verdict_for("BAD_REQUEST"),
                t0.elapsed().as_micros(),
                &trace,
                &json!({}),
                Some(&msg),
                "agent",
                "mcp",
            );
            return json!({
                "id": Value::Null, "ok": false, "code": "BAD_REQUEST",
                "message": msg,
                "traceId": trace,
                "hint": "协议一行一枪：{\"id\":<任意 JSON>,\"tool\":\"<sys.listTools 的名字>\",\"args\":{…}}（≤1MB/行；mcp/mcp-server.cjs 是参考实现）"
            }).to_string();
        }
    };
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let tool = req
        .get("tool")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let args = req.get("args").cloned().unwrap_or(Value::Null);
    let args = if args.is_object() { args } else { json!({}) };
    if tool.is_empty() {
        let msg = "[API_BAD_REQUEST] 请求缺 tool 字段（那一枪没人知道你要打哪颗）".to_string();
        audit::log(
            root,
            "(无 tool)",
            crate::gates::verdict_for("BAD_REQUEST"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some(&msg),
            "agent",
            "mcp",
        );
        // R268／#184：这一支此前⛔ 带 hint——同一颗输入扩展壳交回 `BAD_REQUEST`＋一句怎么修，桌面只给半句，
        // 而"协议错不说怎么修＝让调用方猜"是这颗档自己那条断言（`handle_line_refuses_without_lying`）。
        // 文案⛔ 在这里手抄第二遍：吃那颗码的主人 `gates::hint_for`。
        return json!({ "id": id, "ok": false, "code": "BAD_REQUEST", "message": msg, "traceId": trace,
            "hint": crate::gates::hint_for("BAD_REQUEST") }).to_string();
    }
    let dt = match DESKTOP_TOOLS.iter().find(|t| t.id == tool) {
        Some(t) => t,
        None => {
            // ②（2026-11-07 指挥裁决）：「工具不可用」两壳同一颗对外码——注册表查无先**查契约**再喊。
            // 契约在册而 mcp 面未暴露 ⇒ SURFACE_DENIED（与扩展壳同一颗码：表面探针族差分全链绿）；
            // 契约也查无 / 契约占着面而本壳没实现 ⇒ NOT_REGISTERED。
            // 内部原因只住 `detail`（surface-off／unknown／shell-unimplemented——⛔ 再长出第三颗对外码）。
            let contract = crate::gates::effective(root).contract;
            let contract_has = contract.get("tools").and_then(|t| t.get(&tool)).is_some();
            if contract_has && !crate::gates::surface_open(&contract, &tool, "mcp") {
                let msg = format!("[API_SURFACE_DENIED] {tool}：端点未对 mcp 开放（生效账＝<工程根>/.vv/api.json 折过的产品工具账）");
                audit::log(
                    root,
                    &tool,
                    crate::gates::verdict_for("SURFACE_DENIED"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &args,
                    Some(&msg),
                    "agent",
                    "mcp",
                );
                return json!({ "id": id, "ok": false, "code": "SURFACE_DENIED", "message": msg, "traceId": trace,
                    "hint": crate::gates::hint_for("SURFACE_DENIED"), "detail": "surface-off" }).to_string();
            }
            // ⛔ 在这两句里写颗数／"只读"／写面下落（R200／#150：旧版逐字写着"只读 8 颗"与"写面五颗…真过浮卡"，
            // 而 8 颗里有 5 颗是写面、只有 2 颗真经浮卡——这两句会随 `mcp-server.cjs` 的报错送到 agent 的决策里）。
            let msg = format!("[API_NOT_REGISTERED] {tool}：桌面注册表没有这颗（在册名单＝sys.listTools 现读，scope=desktop-registry）");
            audit::log(
                root,
                &tool,
                crate::gates::verdict_for("NOT_REGISTERED"),
                t0.elapsed().as_micros(),
                &trace,
                &args,
                Some(&msg),
                "agent",
                "mcp",
            );
            return json!({ "id": id, "ok": false, "code": "NOT_REGISTERED", "message": msg, "traceId": trace,
                "hint": "问 sys.listTools 拿在册名单与颗数（`total`）；写面按契约的 requiresApproval 放行——true 的颗经在屏浮卡，false 的按档位直接写",
                "detail": if contract_has { "shell-unimplemented" } else { "unknown" } }).to_string();
        }
    };
    // 闸②端点（R200／#116 后半＋#126）：这份工程的 `.vv/api.json` 有权把 mcp 整台关掉、或把这颗裁掉。
    // 此前桌面的桥⛔ 读那份档＝工程写下"只许走 mcp"或"关掉 mcp"都照打照写，与扩展壳给出相反答案。
    let contract = crate::gates::effective(root).contract;
    if !crate::gates::surface_open(&contract, &tool, "mcp") {
        let msg = format!("[API_SURFACE_DENIED] {tool}：端点未对 mcp 开放（生效账＝<工程根>/.vv/api.json 折过的产品工具账）");
        audit::log(
            root,
            &tool,
            crate::gates::verdict_for("SURFACE_DENIED"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some(&msg),
            "agent",
            "mcp",
        );
        return json!({ "id": id, "ok": false, "code": "SURFACE_DENIED", "message": msg, "traceId": trace,
            "hint": crate::gates::hint_for("SURFACE_DENIED"), "detail": "surface-off" }).to_string();
    }
    // 闸③档案（R200 束2／#116 最后一半）：`.vv/api.grants.json` 给 agent 这颗调用方划白名单。
    // 硬序与扩展壳 `executeTool` 逐字对齐（登记→端点→**档案**→必填→审批）：束2 把扩展壳的实参校验
    // 也移到档案之后，所以"没授权 + 缺实参"那一枪在两壳交回同一颗首拒码。
    let grants = crate::gates::grants_effective(root, &contract);
    if !crate::gates::grant_allows(&grants, crate::gates::SUBJECT_AGENT, &tool) {
        let msg = format!(
            "[API_NOT_GRANTED] {tool}：调用方档案（{subject}）未获授权（改 <工程根>/.vv/api.grants.json）",
            subject = crate::gates::SUBJECT_AGENT
        );
        audit::log(
            root,
            &tool,
            crate::gates::verdict_for("NOT_GRANTED"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some(&msg),
            "agent",
            "mcp",
        );
        return json!({ "id": id, "ok": false, "code": "NOT_GRANTED", "message": msg, "traceId": trace,
            "hint": crate::gates::hint_for("NOT_GRANTED") }).to_string();
    }
    // 必填实参＝那份名册（R226／#123：`shared/apiRequired.json` 的 `mcp` 段，⛔ 这张表的字面串、
    // ⛔ 对外 schema 里那第二份），颗数与 id 集合由 cargo `mcp_required_roster_is_the_registry` 双向钉。
    let missing: Vec<&str> = crate::gates::mcp_required(&tool)
        .iter()
        .filter(|k| args.get(k.as_str()).is_none())
        .map(|s| s.as_str())
        .collect();
    if !missing.is_empty() {
        let msg = format!("[API_BAD_ARGS] {tool} 缺必填实参：{missing:?}");
        // 这颗⛔ 是"有人摇了头"：缺实参＝调用方的枪打歪，扩展壳同档落 error（R200／#137 那张表）。
        audit::log(
            root,
            &tool,
            crate::gates::verdict_for("BAD_ARGS"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some(&msg),
            "agent",
            "mcp",
        );
        return json!({ "id": id, "ok": false, "code": "BAD_ARGS", "message": msg, "traceId": trace,
            "hint": crate::gates::hint_for("BAD_ARGS") }).to_string();
    }
    // 实参**类型**闸（#135 收口）：在场校验只防「没给」，防不了「给了但类型不对」——扩展壳
    // `toolRegistry.ts` 二波修同族（path:42 经 String() 强转谎报 ok、readAudit limit:"abc" 旁路行帽）。
    // 判据主人＝`gates::bad_type_paths`（镜像 `shared/apiProbe.ts::badTypePaths`，预演同吃；R315／#200 起
    // 沿 `properties`／`items` 往下走，报的是点路径 `items[].name`——schema 说得出、闸管不到的那一层从此没了）；
    // 句子逐字对齐扩展壳那句——同一颗枪在两壳交回两种话＝账⛔ 能并读。未声明 type 的键照旧容忍
    //（未知字段容忍＝协议正当语义）；范围／枚举两维两壳都⛔ 判（判了＝桌面说得比扩展壳还宽）。
    let dt_schema = (dt.schema)();
    let bad_types = crate::gates::bad_type_paths(&dt_schema, &args);
    if !bad_types.is_empty() {
        let msg = format!(
            "[API_BAD_ARGS] {tool} 实参类型不合：{}（schema 声明的类型对不上）",
            bad_types.join(", ")
        );
        audit::log(
            root,
            &tool,
            crate::gates::verdict_for("BAD_ARGS"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some(&msg),
            "agent",
            "mcp",
        );
        return json!({ "id": id, "ok": false, "code": "BAD_ARGS", "message": msg, "traceId": trace,
            "hint": "类型逐字对上（字符串给字符串、数字给数字）；sys.listTools 的卡里带参数 schema 全形" }).to_string();
    }
    // 审批闸（R163-C）：requiresApproval 的颗先过人的浮卡——没人点头＝NOT_APPROVED（账 denied）。
    // ⚠ 档位读**生效契约**那颗（`gates::approval_required`，与闸②同一颗 `contract` 源）：工程 `.vv/api.json`
    // 有权把一颗本来放开的写面**加严**成"要人点头"，而这一行此前吃的是静态 `dt.requires_approval`＝那份档
    // 在桌面这条线上⛔ 有人读（扩展壳 `toolRegistry.executeTool` 读的是折后的 `ct.requiresApproval`）⇒
    // 同一道闸两壳相反答案，且收紧那一档正是用户写给 agent 防线用的那一句。静态那棵只做**缺省与下限**
    //（⛔ 放宽由那颗 helper 自己守：`static || overlay`，工程写 false 而静态 true ⇒ 照旧要点头）。
    let needs_approval = crate::gates::approval_required(&contract, &tool, dt.requires_approval);
    // 完全访问只免窄名单里的普通卡；同意来自生产宿主的私有实例管＋同根精确 picked 槽。
    // 名单外的破坏性/外部/系统操作仍走原审批，工程配置自己写 bypassPermissions 也换不来这颗同意。
    let approval_bypassed =
        needs_approval && host.agent_full_access() && full_access_mcp_tool(&tool);
    // R252／#177 前半：T3 逐项开关——与扩展壳 toolRegistry 同位同码（关着＝没开⛔ 弹票；每枪现读，R242/#174 口径）。
    if tool == "sys.exec"
        && crate::protocol::get_config(root)
            .get("agent")
            .and_then(|a| a.get("allowShell"))
            .and_then(|v| v.as_bool())
            != Some(true)
    {
        let msg = errf("ALLOW_CLOSED", "[API_ALLOW_CLOSED] sys.exec：T3 开关 verilogViz.agent.allowShell 没开（默认关＝逃生舱锁着，这是有意）");
        audit::log(
            root,
            &tool,
            crate::gates::verdict_for("ALLOW_CLOSED"),
            t0.elapsed().as_micros(),
            &trace,
            &args,
            Some("[API_ALLOW_CLOSED] T3 开关未开（没开⛔ 弹票）"),
            "agent",
            "mcp",
        );
        return json!({ "id": id, "ok": false, "code": "ALLOW_CLOSED", "message": msg, "traceId": trace,
                "hint": crate::gates::hint_for("ALLOW_CLOSED") }).to_string();
    }
    // R585（A 方案）：门面写的 diff **写前**算一次，HITL 与自动放行两路共用这一份。
    // ⚠ 必须在落笔之前——写后盘上已是新文，旧文就此消失（审阅面要的是「盖掉了什么」）。
    // ⚠ 也⛔ 在两路各算一遍：两次之间盘被别处改动＝卡面与审阅面会念出两套旧文（R17 收的
    //   是同一颗时间维，这里是它的前半）。非写颗＝write_diff_preview 自己交 None（刀面只三颗）。
    let review = write_diff_preview(root, &tool, &args);
    if needs_approval && !approval_bypassed {
        let facts = crate::approval::facts_for(&tool, &args);
        // R491 §8.4-3：写前 diff 预览（fs.writeTextFile）——四态载荷由 write_diff_preview 供，
        // 走事件体独立键 `diff` 上卡（⛔ facts），非写颗 None（键整颗消失）。
        // R585：这份不再另算——吃的就是上面那颗 review（同一颗算式，⛔ 第二份时序）。
        let diff = review.clone();
        if !host.approval(&tool, &facts, diff.as_ref()) {
            let secs = crate::approval::APPROVAL_TIMEOUT_SECS; // R227／#118：帽的秒数⛔ 抄进文案（正本＝approval.rs）
            let msg = format!("[API_NOT_APPROVED] {tool}：用户未批准（摇头，或 {secs}s 内没人看见——浮卡超时按拒算）");
            audit::log(
                root,
                &tool,
                crate::gates::verdict_for("NOT_APPROVED"),
                t0.elapsed().as_micros(),
                &trace,
                &args,
                Some(&msg),
                "agent",
                "mcp",
            );
            return json!({ "id": id, "ok": false, "code": "NOT_APPROVED", "message": msg, "traceId": trace,
                "hint": "人没点头＝这次意图已尽，⛔ 循环重试同一颗；请人类明示后由人自己落笔，或改走有 VS Code 弹窗的那颗壳" }).to_string();
        }
        // R17（15 号档·应答时重算半张）：人批的是**卡时刻**的 diff 预览——等答窗里盘上旧文可能已被
        // 别处改过（卡面所见与落盘所盖分叉＝R491 四态「卡面诚实」的时间维漏格）。应答那刻重算
        // 对不上现盘 ⇒ 这张票⛔ 落笔：STALE_APPROVAL（⛔ 折进 NOT_APPROVED——人没摇头，denied
        // 专指 HITL 拒；重发同一颗＝新卡按现盘重算，人看过新预览点头才落）。盘没动 ⇒ 各态重算
        // 等于原样 ⇒ 放行；重算与落笔之间的毫秒级残窗由写前快照网兜底（本刀收的是等答那扇长窗）。
        if let Some(shown) = &diff {
            if write_diff_preview(root, &tool, &args).as_ref() != Some(shown) {
                let msg = format!("[API_STALE_APPROVAL] {tool}：人已点头但等答期间盘上旧文已变（批的是卡时刻的 diff 预览）——这票对不上现盘，不落笔");
                audit::log(
                    root,
                    &tool,
                    crate::gates::verdict_for("STALE_APPROVAL"),
                    t0.elapsed().as_micros(),
                    &trace,
                    &args,
                    Some(&msg),
                    "agent",
                    "mcp",
                );
                return json!({ "id": id, "ok": false, "code": "STALE_APPROVAL", "message": msg, "traceId": trace,
                    "hint": "重发同一颗工具＝新卡按现盘重算 diff，人看过新预览点头后这枪才落（人没摇头——是这张票过期了）" }).to_string();
            }
        }
    }
    // C7（红队 2026-11-07 穿透⑦）：sys.exec **先落账后执行**——跑完才记的旧形下，执行体死在中途
    // （已批 taskkill 掉宿主自己那一枪实证：账行 2→2 不涨）＝这一枪永远无账。闸序上这里已过
    // T3 开关＋审批卡（sys.exec 不在 outside_targets 册＝后面没有第二道卡），verdict=approved 是真话。
    // 预落行 ref=sys.exec.dispatch／ms=0（还没跑）；跑完那行照落（带真实 ms 的完成行），同 traceId 并读。
    // C8（穿透⑧）：exec 行的 argsDigest 走命令指纹（`exec_command_digest`——形状＋sha256 头＋首 80 字），
    // 三颗落账点（预落/成功/失败）同一颗 digest＝同一枪三张脸都认得出是哪条命令。
    let exec_digest = if tool == "sys.exec" {
        exec_command_digest(&args)
    } else {
        None
    };
    if tool == "sys.exec" {
        let d = exec_digest
            .clone()
            .unwrap_or_else(|| audit::digest_of(&args));
        audit::log_digest(
            root,
            &tool,
            "sys.exec.dispatch",
            "approved",
            0,
            &trace,
            &d,
            Some("先落账后执行（C7：执行体死在中途也有这一枪的证）"),
            "agent",
            "mcp",
        );
    }
    // §2.3 第二梯队：写面臂回包第二颗＝"工程外卡点过头"——审计 verdict 的 approved 来路加这一颗
    // （扩展壳 executeTool 同判据：三选一/警示卡批过的枪账上就是 approved，⛔ 记成 auto 说谎）。
    let mut outside_carded = false;
    let outcome: Result<Value, (String, String)> = match tool.as_str() {
        "sys.listTools" => Ok(tools_list_json(&contract)),
        "sys.ping" => Ok(sys_ping_json(root)),
        "sys.getStatus" => Ok(sys_get_status_json(root, &contract, host.current_doc())),
        "sys.ctxSnapshot" => Ok(sys_ctx_snapshot_json(
            root,
            host.current_doc(),
            host.workbench_ctx(),
        )),
        "sys.readAudit" => read_audit(root, &args),
        "sys.describeTool" => describe_tool(root, &args),
        "sys.selfCheck" => Ok(self_check(root, &args)),
        "bindings.get" => Ok(bindings_get_json(root, &args)), // R301／#193：包成牌与契约那颗 `{bindings:…}`（旧形交裸图）
        "circuits.list" => Ok(circuits_list_json(root)),
        "res.listProject" => Ok(res_list_tree_json(root, &crate::protocol::VERILOG_EXT)),
        "res.listSandbox" => Ok(res_list_tree_json(root, &crate::protocol::SANDBOX_EXT)),
        "res.readProjectFile" => res_read_project_file(root, &args),
        "res.readBindingTables" => res_read_binding_tables(root, &args),
        "res.parseFile" => res_parse_file(root, &args),
        // R456 · 挂账销账①：与 RPC `searchInProject` 共吃 `search::search_at` 一颗实体。
        "res.searchProject" => crate::search::search_at(root, &args)
            .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        // R496（升面批）：两颗 ui→mcp 升面——sideEffects none 的读面颗，直调本壳函数
        // （⛔ 过宿主 write_tool——那条链是写面专用）。
        "fs.copyPath" => fs_copy_path_tool(root, &args),
        "fs.revealInOS" => fs_reveal_in_os_tool(root, &args),
        "graph.read" => graph_read_json(root, &args),
        "graph.cone" => graph_cone_json(root, &args),
        "graph.loops" => graph_loops_json(root, &args),
        "graph.paths" => graph_paths_json(root, &args),
        "host.getConfig" => Ok(crate::protocol::get_config(root)),
        "host.readSource" => crate::protocol::read_source(root, args.clone())
            .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        // R503（#193）：回退网消费端·读面——直调 protocol 实体（与 RPC 桥同一实现体；只读 ⛔ 过宿主 write_tool）。
        "host.listSnapshots" => crate::protocol::list_snapshots_at(root, args.clone())
            .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        // R504（#193 A4 导航批）：导航两颗读面——openDoc 校验半直调 protocol 实体（open_doc_rel_of
        // ＝与 RPC 桥同一颗判据）、效应半走宿主 open_doc（登记＋推 init 要 AppHandle；台架 no-op）；
        // jumpToSource 直调 jump_to_source_mcp（reveal_in_os_mcp 同款真 explorer 臂）。
        "host.openDoc" => match crate::protocol::open_doc_rel_of(root, args.clone()) {
            Ok(rel) => host
                .open_doc(&rel)
                .map(|_| json!({ "opened": rel }))
                .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
            Err(e) => Err((err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        },
        "host.jumpToSource" => crate::protocol::jump_to_source_mcp(root, args.clone())
            .map_err(|e| (err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        "graph.drc" => graph_drc_json(root, &args),
        "graph.hierarchy" => graph_hierarchy_json(root, &args),
        "graph.impact" => graph_impact_json(root, &args),
        "graph.timingShape" => graph_timing_shape_json(root, &args),
        "graph.cdc" => graph_cdc_json(root, &args),
        "graph.expr" => graph_expr_json(root, &args),
        // #13 P3-e：user.* 五颗——实体全在 user_tools.rs（与扩展壳同一套闸序）；装/卸的审批卡由上面 needs_approval 那格按契约档位自动发
        "user.installTool" => user_install_tool_json(root, &args),
        "user.runTool" => user_run_tool_json(root, &args),
        "user.listTools" => Ok(
            json!({ "ok": true, "tools": user_tools::list_user_tools(), "scope": "user-registry" }),
        ),
        "user.rollbackTool" => user_rollback_tool_json(root, &args),
        "user.uninstallTool" => user_uninstall_tool_json(root, &args),
        "compile.closure" => compile_closure_json(root, &args),
        "bindings.explain" => bindings_explain_json(root, &args),
        "bindings.audit" => bindings_audit_json(root, &args),
        "compile.hierarchy" => compile_hierarchy_json(root, &args),
        "project.doctor" => project_doctor_json(root, &args),
        // 写面（`side_effects≠none`）那几颗：实体在 protocol 那几颗（与 RPC 桥同一实现体），经宿主分发（R163-C）。
        // ⚠ 这颗 or-list 与注册表**分家过一次**：R250 加 `sys.exec` 时只补了 `TauriHost::write_tool` 那条臂（384 行），
        //   外层 match 没加⇒ 桌面（唯一主发货形态）上每一枪点头之后都落进下面那颗 `_`＝"在册而⛔ 分发臂"，
        //   逃生舱⛔ 打得响，而 R254 那颗开关格三档全停在审批前后、量不到这一跳（名册 466"下一跳还执行得到吗"）。
        //   补这颗的静态尺＝`every_registry_tool_has_a_dispatch_arm`（注册表颗名逐颗问分发）。
        "fs.writeTextFile"
        | "fs.appendTextFile"
        | "host.copyToSandbox"
        | "host.setDocBindings"
        | "host.saveExportFile"
        | "host.importLegacyData"
        | "host.restoreSnapshot"
        | "host.setConfig"
        | "host.initProject"
        | "sys.exec"
        | "sys.reloadHost"
        | "sys.runTests"
        | "bindings.materialize"
        | "circuits.toggle"
        | "circuits.patchCell"
        | "circuits.editGraph"
        | "circuits.undoEdit"
        | "bindings.set"
        | "bindings.complete"
        | "compile.completeBindings"
        | "fs.rename"
        | "fs.move"
        | "fs.delete"
        | "fs.duplicateFile"
        | "fs.duplicateFolder"
        | "fs.createFile"
        | "fs.createFolder"
        | "fs.import"
        | "compile.compileAndShow"
        | "sim.toggle"
        | "sim.step"
        | "sim.reset"
        | "sim.speed"
        | "sim.wave"
        | "sim.inputs"
        | "sim.snapshot"
        | "sim.setInputs"
        | "sim.readWave" => match host.write_tool(&tool, &args) {
            Ok((v, carded)) => {
                outside_carded = carded;
                Ok(v)
            }
            Err(e) => Err((err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
        },
        _ => Err((
            "HANDLER_ERROR".into(),
            "在册而⛔ 分发臂（注册表与 match 分家）".into(),
        )),
    };
    match outcome {
        Ok(result) => {
            // #178 第一件：回退点那句跟着**成功那行**进账（谁有 `rollback` 谁说，⛔ 给别的工具凭空造一句；
            // 扩展壳同规则＝`toolRegistry` 吃 `shared/rollbackFacts.ts::rollbackNoteOf`）。
            // §2.3 权限对齐：工程外成功那行的 note 带「工程外：{path}」（扩展壳 executeTool 的 noteBits 同位同串
            // ——回包的 outsideProject 键是生产者，这里照着读；同一事实用户/账/调用方三方同见）。
            let mut note_bits = [
                rollback_note_of(&result),
                target_note_of(&result, root), // 面④收口：工程内动作的受力路径也进账（⛔ 只有散列）
                result
                    .get("outsideProject")
                    .and_then(|v| v.as_str())
                    .map(|p| format!("工程外：{p}")),
                // #13 P3-e（E1 桌面翼）：user.* 枪的内容指纹——runTool 读 basis.scriptSha256、installTool 读 sha256
                result
                    .get("basis")
                    .and_then(|b| b.get("scriptSha256"))
                    .and_then(|v| v.as_str())
                    .map(|s| format!("sha256:{}", &s[..12.min(s.len())])),
                result
                    .get("sha256")
                    .and_then(|v| v.as_str())
                    .map(|s| format!("sha256:{}", &s[..12.min(s.len())])),
                // #211（本机信任域②）：「这一枪是哪颗进程要的」进账行——脸只取一次（serve_conn 现读塞宿主，
                // 见 callerIdentity.test.ts ⑦ ①），这里取一次拼件；缺席（台架/无管道）＝件缺席，⛔ 编。
                // 扩展壳侧这一维＝**声明的缺席**（Node net.Socket 交不出管道对端 pid；产品语义＝两套产品
                // 互斥部署、单 agent 接管），差集由 callerIdentity.test.ts ⑧ 对账，⛔ 在这里代答。
                host.caller_face().map(|f| format!("调用方进程：{f}")),
            ]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>();
            if approval_bypassed {
                note_bits.push("完全访问：本窗显式选择，工程内安全写工具自动执行".to_string());
            }
            let note = if note_bits.is_empty() {
                None
            } else {
                Some(note_bits.join("；"))
            };
            let verdict_ok = if (needs_approval && !approval_bypassed) || outside_carded {
                "approved"
            } else {
                "auto"
            };
            match &exec_digest {
                Some(d) => audit::log_digest(
                    root,
                    &tool,
                    &tool,
                    verdict_ok,
                    t0.elapsed().as_micros(),
                    &trace,
                    d,
                    note.as_deref(),
                    "agent",
                    "mcp",
                ),
                None => audit::log(
                    root,
                    &tool,
                    verdict_ok,
                    t0.elapsed().as_micros(),
                    &trace,
                    &args,
                    note.as_deref(),
                    "agent",
                    "mcp",
                ),
            }
            // R585（A 方案）：门面写落成一笔 ⇒ 往窗口递审阅面载荷，由面板上那张**已存在**的工具卡认领
            // （⛔ 为它另起一张卡）。位置＝成功账之后、回包之前：账上先有这一笔，屏上才有这一张
            // （反序＝sys.readAudit 追不到这枪，两半对不上）。失败那一支不送＝没写成⇒没得审。
            // ⚠ 完全访问（approval_bypassed）这一路照送：审阅面是**写后**裁决面（丢弃这块／整份回退），
            //   不是审批的替身——没弹卡不等于不该让人看见改了些什么。
            if let Some(ev) =
                write_review_event(&trace, &tool, root, &args, review.as_ref(), &result)
            {
                host.push_write_review(ev);
            }
            json!({ "id": id, "ok": true, "result": result }).to_string()
        }
        Err((code, message)) => {
            match &exec_digest {
                Some(d) => audit::log_digest(
                    root,
                    &tool,
                    &tool,
                    crate::gates::verdict_for(&code),
                    t0.elapsed().as_micros(),
                    &trace,
                    d,
                    Some(&message),
                    "agent",
                    "mcp",
                ),
                None => audit::log(
                    root,
                    &tool,
                    crate::gates::verdict_for(&code),
                    t0.elapsed().as_micros(),
                    &trace,
                    &args,
                    Some(&message),
                    "agent",
                    "mcp",
                ),
            }
            // R304／#197：这一支此前⛔ 交 `hint`＝handler 自己抬出的拒绝（日档形状不合／查无此档／越帽…）到了 agent
            // 手上只剩"错了"而⛔"下一步改哪颗"，而扩展壳同码那支是带的＝同一颗输入两壳两种读法。
            // 句子唯一主人＝`gates::hint_for`（#124 那条纪律＝⛔ 在这里手抄第二遍）；一颗盖住所有走这道 fold 的拒单。
            let hint = crate::gates::hint_for(&code).to_string();
            json!({ "id": id, "ok": false, "code": code, "message": message, "traceId": trace, "hint": hint }).to_string()
        }
    }
}

/// 读**指名那一天**的账尾 N 行（解析成 JSON 交回；解析不了的行原样折成 {raw:…}——账⛔ 静默吞行）。
/// `readAudit` 的缺省行数与帽（正本名字在扩展壳 `toolsDomain.ts`；两颗等式由 tauriMirror ①-e 钉住）。
const AUDIT_LIMIT_DEFAULT: u64 = 50;
const AUDIT_LIMIT_CAP: u64 = 200;

/// R198 三处对齐扩展壳那颗 `readAuditDay`：①`date` 旧版被**吞掉**（agent 传了日期却拿到今天的账，回包还说 ok＝
/// "报成功而做的不是那颗"那一族，同 §4#37/#105）；②帽 500 与契约/扩展壳的 200 分家（一句 description 两本书）；
/// ③回包形状 `lines,file` 而契约写 `exists,date,total,lines`——两壳同名两颗不同形状，外部 MCP client 吃的可是同一份 `mcp-server.cjs`。
/// ⇒ 现在交回 `{exists,date,total,lines,file}` 五颗：`file` 两壳都有（那颗⛔ 在扩展壳回包里，本批补进契约），
/// `total`＝整档行数（⛔ 让调用方把"送来的尾 N 行"读成"这一天只有 N 笔"）。
/// D1 预演（R200／#146）：零副作用回答"这颗我现在能不能打、被哪道闸拦"。
/// 判断住 `gates::probe`（镜像 `shared/apiProbe.ts`，两边同一张成对夹具）；本函数只**交输入**：
/// 生效契约、闸③结论、本壳注册表事实（在册与否＋那颗的必填表）、调用方身份。
/// ⚠ 调用方身份⛔ 从线上来（#139 那颗纪律）：MCP 桥这一侧恒 `agent`/`mcp`，⛔ 读 `args` 里的自称。
fn describe_tool(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let id = match args.get("tool").and_then(|v| v.as_str()) {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => {
            return Err((
                "BAD_ARGS".into(),
                "sys.describeTool 缺必填实参：tool".into(),
            ))
        }
    };
    let fold = crate::gates::effective(root);
    let contract = fold.contract.clone();
    let grants = crate::gates::grants_effective(root, &contract);
    let shell = DESKTOP_TOOLS.iter().find(|t| t.id == id);
    let required: Vec<&str> = crate::gates::mcp_required(&id)
        .iter()
        .map(|s| s.as_str())
        .collect();
    // #135：本壳那颗 schema 的 properties 也交预演（在场实参对不对声明的 type——与扩展壳同尺）。
    let properties: Option<Value> = shell
        .map(|t| (t.schema)().get("properties").cloned())
        .flatten();
    let probe_args = args.get("args");
    // 与扩展壳 `toolsDomain.ts::targetCaller` **同语义**（R200／#146）：实参可指名"按哪条线・哪个身份判"，
    // 缺省＝调用方自己那条（桌面桥上真身份＝agent/mcp，由传输层钉死、⛔ 从线上来＝#139 那颗纪律）。
    // ⚠ 词表外的线名⛔ 静默采纳——那会把"线名写错了"读成"那条线不通"；回落并如实记 `surfaceFallback`。
    let asked_surface = args
        .get("surface")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "mcp".to_string());
    let surface_fallback = !crate::gates::TOOL_SURFACE_NAMES.contains(&asked_surface.as_str());
    let surface = if surface_fallback {
        "mcp".to_string()
    } else {
        asked_surface.clone()
    };
    let subject = args
        .get("subject")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "agent".to_string());
    let gates = crate::gates::probe(
        &contract,
        crate::gates::grant_allows(&grants, &subject, &id),
        shell.is_some(),
        &required,
        properties.as_ref(),
        &subject,
        &surface,
        false,
        &id,
        probe_args,
    );
    let ct = contract.get("tools").and_then(|t| t.get(id.as_str()));
    let ref_name = ct
        .and_then(|c| c.get("ref"))
        .and_then(|v| v.as_str())
        .unwrap_or(&id)
        .to_string();
    // 日档读法⛔ 在这里第二遍——复用 `sys.readAudit` 那颗主人（帽与"整档 total"的口径只住一处）。
    // 召回窗＝200（台账移交⑥）：与扩展壳 describeTool 的 `readAuditDay(ctx, undefined, AUDIT_CAP)` 同值——
    // 旧形吃缺省 50，忙日里最近 5 枪落在倒数 50 行之外就召回不到（同一颗 describeTool 两壳两种答案）。
    let day = read_audit(root, &json!({ "limit": AUDIT_LIMIT_CAP }))?;
    let mut recent: Vec<Value> = day
        .get("lines")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .filter(|l| l.get("ref").and_then(|r| r.as_str()) == Some(ref_name.as_str()))
                .cloned()
                .collect()
        })
        .unwrap_or_default();
    // 尾 5 行（与扩展壳那句 `slice(-5)` 同语义：⛔ 头 5 行——agent 要看的正好是"刚才那几枪"）
    if recent.len() > 5 {
        recent = recent.split_off(recent.len() - 5);
    }
    Ok(json!({
        "tool": id, "ref": ref_name,
        "asked": { "surface": surface, "subject": subject, "askedSurface": asked_surface, "surfaceFallback": surface_fallback },
        "caller": { "subject": "agent", "surface": "mcp", "interactive": false },
        "card": shell.map(|t| json!({ "id": t.id, "title": t.title, "description": t.description, "schema": published_schema(t.id, (t.schema)()) })),
        "contract": ct.map(|c| json!({
            "perm": c.get("perm"), "sideEffects": c.get("sideEffects"), "surfaces": c.get("surfaces"),
            "ref": c.get("ref"), "requiresApproval": c.get("requiresApproval").and_then(|v| v.as_bool()).unwrap_or(false),
            // R200／#136：`idempotent` 从此交出去——契约里带这颗键的那批都写它（名单由 `contractSchemas` 那档尺数，⛔ 在这里抄数）、schema 可写、两份文档说它是"可重放标志"，
            // 而两壳的深档以前都⛔ 带上 ⇒ agent 想知道"重放这一枪安全吗"只能猜（消费点为零那半颗现在消了一半）。
            "idempotent": c.get("idempotent").and_then(|v| v.as_bool()).unwrap_or(false),
            "since": c.get("since"), "returns": c.get("returns")
        })),
        "gates": gates,
        "recent": recent,
        "auditDate": day.get("date").cloned().unwrap_or(Value::Null),
        "auditExists": day.get("exists").cloned().unwrap_or(json!(false)),
    }))
}

/// D2 桌面自检（R201/#156）：三段全用现成主人（gates::effective/grants_effective/probe），
/// 账段直读当日文件全档（统计⛔ 走 agent 那颗的行帽——扩展壳 selfCheck 同判据）。
/// drift 的桌面专属第二向：契约 mcp 面 − 桌面在册＝**子集差**，报数不报警（桌面天然是全账的子集，
/// 把它点成故障＝这颗永远响、永远没人看——扩展壳 pendingHandlers 同族的教训）。
fn self_check(root: &Path, args: &Value) -> Value {
    let fold = crate::gates::effective(root);
    let contract = fold.contract.clone();
    let grants = crate::gates::grants_effective(root, &contract);
    // 第一向（真故障）：桌面注册表在册而契约 mcp 面不开＝闸②当场拒它，注册表在说谎
    let registered_off_contract: Vec<&str> = DESKTOP_TOOLS
        .iter()
        .filter(|dt| !crate::gates::surface_open(&contract, dt.id, "mcp"))
        .map(|dt| dt.id)
        .collect();
    // 第二向（状态）：契约 mcp 面里桌面没实现的颗数
    let mcp_ids: Vec<String> = contract
        .get("tools")
        .and_then(|t| t.as_object())
        .map(|m| {
            m.iter()
                .filter(|(_, v)| {
                    v.get("surfaces")
                        .and_then(|s| s.as_array())
                        .map(|a| a.iter().any(|x| x.as_str() == Some("mcp")))
                        .unwrap_or(false)
                })
                .map(|(k, _)| k.clone())
                .collect()
        })
        .unwrap_or_default();
    let contract_mcp_off_desktop = mcp_ids
        .iter()
        .filter(|id| !DESKTOP_TOOLS.iter().any(|dt| &dt.id == id))
        .count();
    // 账段：当日全档
    let day = crate::audit::today();
    let path = root
        .join(".vv")
        .join("audit")
        .join(format!("trace-{day}.jsonl"));
    let raw = std::fs::read_to_string(&path).unwrap_or_default();
    let exists = std::fs::metadata(&path).is_ok();
    let mut total = 0usize;
    let mut by_verdict: serde_json::Map<String, Value> = serde_json::Map::new();
    let mut denials: Vec<Value> = Vec::new();
    for line in raw.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let Ok(l) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        // R184 口径：audit.roll 是记账行（扩展壳滚动标记），⛔ 混进调用统计与拒单名单
        if l.get("ref").and_then(|r| r.as_str()) == Some("audit.roll") {
            continue;
        }
        total += 1;
        let v = l.get("verdict").and_then(|v| v.as_str()).unwrap_or("(缺)");
        *by_verdict.entry(v.to_string()).or_insert(json!(0)) =
            json!(by_verdict.get(v).and_then(|x| x.as_u64()).unwrap_or(0) + 1);
        if v != "auto" && v != "approved" {
            let mut row = json!({ "ts": l.get("ts"), "ref": l.get("ref"), "verdict": v, "subject": l.get("subject"), "channel": l.get("channel"), "traceId": l.get("traceId") });
            // note **条件在场**（台账移交④·E12 对账）：账行带 note 才带这颗键——扩展壳 wire 上 undefined 被
            // JSON.stringify 丢掉＝键缺席；旧形恒补 null＝同一张拒单行两壳两种脸。
            if let Some(note) = l.get("note") {
                row["note"] = note.clone();
            }
            denials.push(row);
        }
    }
    let denials: Vec<Value> = denials.split_off(denials.len().saturating_sub(5)); // 尾 5
    let mut findings: Vec<String> = Vec::new();
    for id in &registered_off_contract {
        findings.push(format!(
            "桌面注册表有 {id} 而契约 mcp 面不开＝闸②当场拒它（注册表在说谎）"
        ));
    }
    for r in &fold.rejects {
        findings.push(format!("工程 .vv/api.json：{r}"));
    }
    for n in &grants.notes {
        findings.push(format!("授权档案 .vv/api.grants.json：{n}"));
    }
    // R434／#204：那份档**在场而读不动**是第三种下落——⛔ 让它只活在 `override.readError` 那一格里等有人点开。
    // 这一句进 findings 与 verdict＝agent 问自检时拿得到"你以为的收窄这轮没生效"，而不是一句"没那份档"。
    if let Some(re) = &fold.read_error {
        findings.push(format!(
            "工程 .vv/api.json 读不出来（{re}）＝这一枪按默认账走：工程写下的收窄不会生效"
        ));
    }
    if let Some(re) = &grants.read_error {
        findings.push(format!("授权档案 .vv/api.grants.json 读不出来（{re}）＝这一枪当作没有档案闸：工程写下的授权不会生效"));
    }
    if !exists {
        findings.push(
            "审计通道未开户（工程 .vv/audit/ 无当日档）＝调用不留账，事后无从查证".to_string(),
        );
    }
    // 台账移交⑤：丢账维上桌——`channel_state` 的 lost/lastError（桌面一枪一行直写，建目录／开档／写行每失败一次恰丢一行）
    // 与扩展壳 toolsDomain.ts:1502/1512 同形同判：自检不念＝"账上少了⛔ 等于没发生过"被说成没事。
    let ch = crate::audit::channel_state(root);
    let lost = ch["lost"].as_u64().unwrap_or(0);
    let last_error = ch["lastError"].clone();
    if lost > 0 {
        findings.push(format!(
            "审计丢账 {lost} 行（最近一次：{}）＝账上少了不等于没发生过",
            last_error.as_str().unwrap_or("（原因串也没留下）")
        ));
    }
    let verdict = if !registered_off_contract.is_empty()
        || !fold.rejects.is_empty()
        || !grants.notes.is_empty()
        || fold.read_error.is_some()
        || grants.read_error.is_some()
        || !exists
        || lost > 0
    {
        "attention"
    } else {
        "ready"
    };
    // 可选 probe：与 sys.describeTool 同一把尺（gates::probe），⛔ 第二遍判序
    let probe_out = args
        .get("probe")
        .and_then(|p| p.get("tool"))
        .and_then(|x| x.as_str())
        .map(|tool| {
            let dt = DESKTOP_TOOLS.iter().find(|d| d.id == tool);
            // #135：类型那一维同判——预演与执行闸（handle_line）分家＝预演⛔ 能当证据。
            let dt_properties: Option<Value> = dt
                .map(|d| (d.schema)().get("properties").cloned())
                .flatten();
            let required: Vec<&str> = crate::gates::mcp_required(tool)
                .iter()
                .map(|s| s.as_str())
                .collect();
            crate::gates::probe(
                &contract,
                crate::gates::grant_allows(&grants, "agent", tool),
                dt.is_some(),
                &required,
                dt_properties.as_ref(),
                "agent",
                "mcp",
                false,
                tool,
                args.get("probe").and_then(|p| p.get("args")),
            )
        });
    let mut out = json!({
        "shell": "desktop",
        "apiVersion": contract.get("apiVersion").cloned().unwrap_or(Value::Null),
        // R301／#193：契约与扩展壳都交这颗（`toolsDomain.ts` 那臂＝`c.schemaVersion ?? null`），桌面此前⛔ 交。
        // ⚠ 旧形它躲在 `known` 豁免后面——那颗只挡"整串 returns 不等"，顺手把"缺键"一起免检了
        //（教训＝豁免⛔ 等于整颗工具的键集免检；下面 `desktop_replies_carry_the_keys_their_cards_declare` 逐颗问）。
        "schemaVersion": contract.get("schemaVersion").cloned().unwrap_or(Value::Null),
        "surfacesGlobal": contract.get("surfacesGlobal").cloned().unwrap_or(Value::Null),
        "contractTools": contract.get("tools").and_then(|t| t.as_object()).map(|m| m.len()).unwrap_or(0),
        "contractMcpTools": mcp_ids.len(),
        "registeredTools": DESKTOP_TOOLS.len(),
        "drift": { "registeredOffContract": registered_off_contract, "contractMcpOffDesktop": contract_mcp_off_desktop },
        "override": crate::gates::summary(&fold),
        "grants": crate::gates::grants_summary(&grants),
        "audit": { "date": day, "exists": exists, "total": total, "byVerdict": by_verdict, "denials": denials, "lost": lost, "lastError": last_error },
        "caller": { "subject": "agent", "surface": "mcp", "interactive": false },
        "verdict": verdict,
        "findings": findings,
    });
    // R303／#193 余半（两壳成对尺当场量到的那颗）：契约与桌面那张牌都写 `+probe:{…}`＝**条件支**（请求了预演才有那颗键），
    // 而旧形把 `Option` 直接塞进 `json!`＝没请求也交 `"probe": null`：一来两壳键集分家（扩展壳那侧整颗缺席），
    // 二来交出的值⛔ 是声明的那张卡（`probe:{id:string,…}` 里没说 null 合法）。⇒ 缺席改回**合法缺席**，
    // 在场的形状由那颗尺的"条件支在场时必是声明那一族"这一向钉住。
    if let Some(p) = probe_out {
        out.as_object_mut()
            .expect("self_check 的回包是对象")
            .insert("probe".to_string(), p);
    }
    out
}

fn read_audit(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    // R200／#138：这两颗数此前只活在 `.clamp(1, 200)` 的字面量串里＝一边改数另一边不会红
    //（本档 458 行记着那句"帽 500 与契约/扩展壳的 200 分家"就是这么来的）。
    // 名字与扩展壳 `toolsDomain.ts` 的 `AUDIT_LIMIT_DEFAULT`／`AUDIT_CAP` 逐字同名，等式由 tauriMirror ①-e 钉。
    let limit = args
        .get("limit")
        .and_then(|v| v.as_u64())
        .unwrap_or(AUDIT_LIMIT_DEFAULT)
        .clamp(1, AUDIT_LIMIT_CAP) as usize;
    let raw_date = args.get("date").and_then(|v| v.as_str()).unwrap_or("");
    let day = if raw_date.is_empty() {
        audit::today()
    } else if raw_date.len() == 8 && raw_date.bytes().all(|b| b.is_ascii_digit()) {
        // 8 位纯数字归一成带连字符（与扩展壳同形：落盘名就是这一颗串直接拼出来的）
        format!(
            "{}-{}-{}",
            &raw_date[0..4],
            &raw_date[4..6],
            &raw_date[6..8]
        )
    } else if raw_date.len() == 10
        && raw_date.bytes().enumerate().all(|(i, b)| {
            if i == 4 || i == 7 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        })
    {
        raw_date.to_string()
    } else {
        return Err((
            "BAD_ARGS".into(),
            errf(
                "BAD_ARGS",
                format!(
                    "date 实参不合日档形状：{}；只收 YYYY-MM-DD 或 8 位纯数字（审计一日一档）",
                    raw_date
                ),
            ),
        ));
    };
    let file = format!(".vv/audit/trace-{day}.jsonl");
    let path = root
        .join(".vv")
        .join("audit")
        .join(format!("trace-{day}.jsonl"));
    // RT-08⑤：读面也是「首次打开」——先迁移封档再读（⛔ 读旧文再验＝拿迁移前的字节当判据）。
    audit::ensure_sealed(root);
    let raw = match std::fs::read_to_string(&path) {
        Ok(s) => s,
        // integrity:null＝档不在场（⛔ 缺键——契约声明带 integrity、扩展壳无档时交 null；缺键＝
        // 同一颗工具两壳两种形状，差分台格六点名 keys.integrity）。
        Err(_) => {
            return Ok(
                json!({ "exists": false, "date": day, "total": 0, "lines": [], "file": file, "integrity": Value::Null }),
            )
        }
    };
    // C6：上桌前先过完整性判（`audit::verify_day`——verified/legacy/bad 三分＋倒填日期整档 bad）；
    // bad 行⛔ 进 lines（账本⛔ 照单念伪件——盘上原档还在，取证走文件系统那条路）。
    let total = raw.lines().filter(|l| !l.trim().is_empty()).count();
    let (all, integrity) = audit::verify_day(root, &raw, &day);
    let served = all.len();
    Ok(
        json!({ "exists": true, "date": day, "total": total, "lines": all.split_at(served.saturating_sub(limit)).1, "file": file, "integrity": integrity }),
    )
}

// ────────────────────────────── 管道服务（windows；posix＝喊真话不起）──────────────────────────────
//
//  为什么是手写 kernel32 FFI：std 的 named_pipe 在本工具链不存在（rustc 1.99 探针实锤：
//  `std::os::windows::named_pipe` 解析失败——它从未稳定，别信口头记忆）；windows-sys 0.61 虽在
//  依赖树里，但它的 typed-param 签名（PIPE_ACCESS_FLAGS 等）是编译期猜谜。手写 FFI 的每一颗
//  签名对着 MSDN 可控——与手写 SHA-1/civil_from_days 同族先例（离线⛔ 赌新依赖）。

/// 幂等键按根（2026-11-08 裁断「换根后重新 ensure」）：CUR＝桥此刻服务的那颗根（None＝没起/被闸拦）。
/// 旧形 STARTED 全进程一发＝①桥只在 run_agent 闭包里 ensure（外部 agent 直连吃「管道不存在」）；
/// ②换根后桥还服务旧根。现在 ensure 归 setup 暖桥＋swap 换根＋run_agent 兜底三处同调。
static CUR: Mutex<Option<PathBuf>> = Mutex::new(None);
/// 代数：每次换服务根＋1——旧根服务环靠它认出自己退役（它阻塞在 ConnectNamedPipe，claim 时戳醒，
/// 醒来见代数换了就退场）。⛔ 拿 CUR 再锁比对（服务环持锁会跟 claim 互掐）。
static GEN: AtomicU64 = AtomicU64::new(0);
static LISTENING: AtomicBool = AtomicBool::new(false);
/// 实例管接客账（RT-27①：pipeInstance 键的**落笔点**＝本进程的实例管接到第一客——与 LISTENING 对根管同义）。
static LISTENING_INST: AtomicBool = AtomicBool::new(false);
/// 双开让位账（sys.ping/getStatus 的 bridge.skipped）：serve_loop 探活命中＝管上是别人（扩展壳/另一实例），
/// 本壳让位这件事此前只有一行 stderr——桥上读数从此有据（与扩展壳 bridgeState.skipped 同族）。
static YIELDED: AtomicBool = AtomicBool::new(false);
/// 闸拦原因（bridge.skipped 的另一产地——逐字对齐扩展壳 startMcpBridge 的 skip 句）。
static SKIPPED: Mutex<Option<&'static str>> = Mutex::new(None);
/// 挂着几条 agent 线（serve_conn 进出各一笔；sys.ping/getStatus 的 bridge.conns 读这颗）。
static CONNS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
/// 桥的起表时刻（activation.uptimeMs 的正本）：生产＝ensure 起桥那一拍；台架直打 handle_line＝首次读数起算
/// （get_or_init 兜底＝台架没桥也交得出真话，⛔ 造假起点）。
static BRIDGE_T0: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// 桥的活体读数（sys.getStatus 那族以后可接；测试也读这颗判"起了没"）。
pub fn bridge_listening() -> bool {
    LISTENING.load(Ordering::Relaxed)
}

/// 三道闸里内建的两颗（逐字对齐扩展壳 `startMcpBridge` 的 skip 三支之前二；第三颗「未选工程」
/// 归 setup 调方——`RootSource::NoProjectChosen` ⇒ 根本不调 ensure，扩展壳「无工作区文件夹」同义）。
/// ⛔ 探活让位⛔ 在这颗里——那是起环时判的（他窗可能后到/先退），归 serve_loop。
fn bridge_gate(root: &Path) -> Option<&'static str> {
    if std::env::var_os("VV_MCP")
        .map(|v| v == "off")
        .unwrap_or(false)
    {
        return Some("env VV_MCP=off（台架）");
    }
    if crate::gates::effective(root)
        .contract
        .get("surfacesGlobal")
        .and_then(|g| g.get("mcp"))
        .and_then(|v| v.as_bool())
        == Some(false)
    {
        return Some("契约 mcp 关");
    }
    None
}

/// 桥服务根的认领面（ensure 与测试口 ensure_with 共用）：内建两闸＋幂等键按根＋换根戳旧环退役。
/// 交回 Some（新代数）＝调用方该起新环；None＝同根已在服务（幂等）或被闸拦。
/// ⚠ 闸拦且旧根在服务 ⇒ 旧环也退役（换到一颗关闸工程后还服务旧根＝账与闸对两个工程各说各话）。
fn claim_bridge(root: &Path) -> Option<u64> {
    let gate = bridge_gate(root);
    let mut cur = CUR.lock().unwrap();
    if gate.is_none() && cur.as_deref() == Some(root) {
        return None; // 幂等：同根在服务（读数面那颗不动）
    }
    let gen = GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let old = cur.take();
    *cur = if gate.is_none() {
        Some(root.to_path_buf())
    } else {
        None
    };
    *SKIPPED.lock().unwrap() = gate;
    // 读数面跟着换根走：新根第一客接上才再亮（⛔ 替还没接客的门报"在听"）；让位账由新根的环重判。
    LISTENING.store(false, Ordering::SeqCst);
    YIELDED.store(false, Ordering::SeqCst);
    drop(cur);
    // 戳醒旧根的退役环：它阻塞在 ConnectNamedPipe，一连即醒，见代数换了就退场（probe_alive＝
    // 客户端 CreateFile＋即断）。重试窗 1s＝新环线程 spawn 到建出等待实例有一拍延迟——戳早了
    // 管上还没有等待者（probe 连不上），不补戳＝那环永挂（旧管名继续接客＝换根后两环共存的坏形状）。
    #[cfg(windows)]
    if let Some(old_root) = old {
        let old_slash = old_root.to_string_lossy().to_string();
        // nonce 缺席＝桥根本没起过（fail-closed 那支）＝没有要戳的环
        if let (Some(old_pipe), Some(old_inst)) = (
            pipe_name_live(&old_slash),
            pipe_name_for_instance(&old_slash, std::process::id()),
        ) {
            // R456：次数窗之外再加**硬时间预算**——单颗 probe 卡住（管道半开/权限抖动）时
            // 20×50ms 会被拖成无界等待；窗耗尽仍没戳醒＝把失败上账可见，⛔ 静默留旧环永挂。
            let deadline = std::time::Instant::now()
                + std::time::Duration::from_millis(RETIRE_PROBE_BUDGET_MS);
            let mut woken = false;
            for _ in 0..RETIRE_PROBE_ATTEMPTS {
                // 双管同戳（RT-27①：实例环也阻塞在 ConnectNamedPipe，同一颗退役哨兵＝同一拍戳醒）
                if win_pipe::probe_alive(&old_pipe) && win_pipe::probe_alive(&old_inst) {
                    woken = true;
                    break;
                }
                if std::time::Instant::now() >= deadline {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            if woken {
                RETIRE_PROBE_FAILED.store(false, Ordering::SeqCst);
            } else {
                RETIRE_PROBE_FAILED.store(true, Ordering::SeqCst);
                eprintln!("[vv-mcp] 换根退役 probe 在 {}ms/{} 次内没戳醒旧环（{old_pipe}）——旧管可能仍接客，请查命名管道状态",
                    RETIRE_PROBE_BUDGET_MS, RETIRE_PROBE_ATTEMPTS);
            }
        }
    }
    if gate.is_some() {
        return None;
    }
    BRIDGE_T0.get_or_init(std::time::Instant::now);
    Some(gen)
}

/// 起桥（setup 暖桥／swap 换根／run_agent 兜底三处同调；幂等键按根——同根重调＝空转）。
/// 双开让位：扩展壳已在同一根管上服务＝探活命中就不起（一个工程一根管子，agent 连谁都是同一份闸与账）。
pub fn ensure(root: PathBuf, app: AppHandle) {
    let Some(gen) = claim_bridge(&root) else {
        return;
    };
    if !cfg!(windows) {
        eprintln!(
            "[vv-mcp] 桌面桥的命名管道服务⛔ 跨平台实现（posix 构建＝桥缺席，§6 点验单在册）"
        );
        return;
    }
    std::thread::spawn(move || serve_loop(root, app, gen));
}

/// 泛化入口（测试口）：宿主由 factory 现造——生产走 TauriHost（ensure），
/// 台架走 FakeHost（预置审批答案），⛔ 逼测试造 AppHandle（造不出来）。
/// R351：测试专用码——唯一调用方在本档 tests（windows 台架），挂 `#[cfg(test)]` 摘出生产构建的
/// dead_code 警告；非 windows 空臂随之整对摘（tests 里没有人不带 `#[cfg(windows)]` 调它）。
#[cfg(all(test, windows))]
pub(crate) fn ensure_with(root: PathBuf, factory: fn(PathBuf) -> Box<dyn BridgeHost + Send>) {
    let Some(gen) = claim_bridge(&root) else {
        return;
    };
    std::thread::spawn(move || serve_loop_generic(root, factory, gen));
}

/// 桥测试的进程内协调锁：CUR/GEN/SKIPPED 是进程全局（换根退役是**故意**的跨环动作）——
/// 真管台架与闸格钉必须串行，⛔ 并跑（一颗测试换根会把另一颗的活桥退役）。
#[cfg(test)]
pub(crate) static BRIDGE_TEST_COORD: Mutex<()> = Mutex::new(());

#[cfg(windows)]
mod win_pipe {
    //! kernel32 命名管道的最小 FFI 封装。**byte 流模式**——探针实锤（.tmpbuild/np-probe3）：
    //! duplex＋PIPE_READMODE_MESSAGE 在 CreateNamedPipeW 当场 87（Windows 要 PIPE_SERVER_END 才允许），
    //! 而扩展壳那颗是 Node net 建的＝本就 byte 模式，mcp-server.cjs 连的也是 byte——
    //! 两壳同一根管的同一传输形状，分帧归应用层（\n 切行，与 mcpBridge 的缓冲循环同形）。
    use std::io;
    use std::ptr;

    type HANDLE = isize;
    const INVALID_HANDLE_VALUE: HANDLE = -1;
    const PIPE_ACCESS_DUPLEX: u32 = 0x0000_0003;
    const PIPE_TYPE_BYTE: u32 = 0x0000_0000;
    const PIPE_READMODE_BYTE: u32 = 0x0000_0000;
    const PIPE_WAIT: u32 = 0x0000_0000;
    const PIPE_UNLIMITED_INSTANCES: u32 = 255;
    const GENERIC_READ: u32 = 0x8000_0000;
    const GENERIC_WRITE: u32 = 0x4000_0000;
    const OPEN_EXISTING: u32 = 3;
    const ERROR_PIPE_CONNECTED: u32 = 535;
    const ERROR_PIPE_BUSY: u32 = 231;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateNamedPipeW(
            lpname: *const u16,
            dwopenmode: u32,
            dwpipemode: u32,
            nmaxinstances: u32,
            noutbuffer: u32,
            ninbuffer: u32,
            ndefaulttimeout: u32,
            lpsecurityattributes: *const core::ffi::c_void,
        ) -> HANDLE;
        fn ConnectNamedPipe(handle: HANDLE, overlapped: *const core::ffi::c_void) -> i32;
        fn CreateFileW(
            lpfilename: *const u16,
            desiredaccess: u32,
            sharemode: u32,
            securityattributes: *const core::ffi::c_void,
            creationdisposition: u32,
            flagsandattributes: u32,
            templatefile: HANDLE,
        ) -> HANDLE;
        fn ReadFile(
            handle: HANDLE,
            buffer: *mut u8,
            nbytes: u32,
            read: *mut u32,
            overlapped: *const core::ffi::c_void,
        ) -> i32;
        fn WriteFile(
            handle: HANDLE,
            buffer: *const u8,
            nbytes: u32,
            written: *mut u32,
            overlapped: *const core::ffi::c_void,
        ) -> i32;
        fn CloseHandle(handle: HANDLE) -> i32;
        fn GetLastError() -> u32;
        fn GetNamedPipeClientProcessId(pipe: HANDLE, clientprocessid: *mut u32) -> i32;
        fn OpenProcess(dwdesiredaccess: u32, binherithandle: i32, dwprocessid: u32) -> HANDLE;
        fn QueryFullProcessImageNameW(
            hprocess: HANDLE,
            dwflags: u32,
            lpexename: *mut u16,
            lpdwsize: *mut u32,
        ) -> i32;
    }

    /// 调用方脸（本机信任域②）：pid →「进程文件名(pid N)」——审批卡回答「哪颗进程在请求」
    /// ＋审计 note 尾那半（#211：note_bits 第六件「调用方进程：{face}」——成功行进账）。
    /// ⚠ 交回的必须是**纯数据**：句子归前端 `t()`（R224／#143 那条
    /// 「宿主⛔ 拼人话」），所以名字读不到（进程已退/权限不够）时只报 pid，⛔ 在这儿编一句中文解释。
    pub fn face_of_pid(pid: u32) -> String {
        const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if h != 0 {
                let mut buf = [0u16; 260];
                let mut len = buf.len() as u32;
                let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len);
                CloseHandle(h);
                if ok != 0 && len > 0 {
                    let full = String::from_utf16_lossy(&buf[..len as usize]);
                    let name = full.rsplit(['\\', '/']).next().unwrap_or(&full).to_string();
                    return format!("{name}(pid {pid})");
                }
            }
        }
        format!("pid {pid}")
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// 管道把手（服务端实例或客户端连接）；Drop 关把手＝退场。
    pub struct Pipe(HANDLE);
    impl Drop for Pipe {
        fn drop(&mut self) {
            unsafe { CloseHandle(self.0) };
        }
    }

    /// 探活（双开让位）：客户端开管成功＝有服务；BUSY＝有服务但实例满，也算。
    pub fn probe_alive(pipe: &str) -> bool {
        let w = wide(pipe);
        let h = unsafe {
            CreateFileW(
                w.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                0,
                ptr::null(),
                OPEN_EXISTING,
                0,
                INVALID_HANDLE_VALUE,
            )
        };
        if h != INVALID_HANDLE_VALUE {
            unsafe { CloseHandle(h) };
            true
        } else {
            (unsafe { GetLastError() }) == ERROR_PIPE_BUSY
        }
    }

    /// 建一个服务端实例（不等客——交给 wait_connect；serve_loop 靠这两步做双缓冲）。
    pub fn create_instance(pipe: &str, buf: u32) -> io::Result<Pipe> {
        let w = wide(pipe);
        let h = unsafe {
            CreateNamedPipeW(
                w.as_ptr(),
                PIPE_ACCESS_DUPLEX,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
                PIPE_UNLIMITED_INSTANCES,
                buf,
                buf,
                0,
                ptr::null(),
            )
        };
        if h == INVALID_HANDLE_VALUE {
            return Err(io::Error::last_os_error());
        }
        Ok(Pipe(h))
    }

    impl Pipe {
        /// 这个实例等客上门（同步阻塞；ERROR_PIPE_CONNECTED＝客先到也算就绪）。
        pub fn wait_connect(&self) -> io::Result<()> {
            let ok = unsafe { ConnectNamedPipe(self.0, ptr::null()) };
            if ok == 0 {
                let e = unsafe { GetLastError() };
                if e != ERROR_PIPE_CONNECTED {
                    return Err(io::Error::from_raw_os_error(e as i32));
                }
            }
            Ok(())
        }
        /// 服务端实例：管对面那颗客户端进程的 pid（本机信任域②——审批卡要回答「哪颗进程在请求」；
        /// 审计 note 尾那半仍欠＝#211）。读不到＝None（⛔ 编一颗）。
        pub fn client_pid(&self) -> Option<u32> {
            let mut pid: u32 = 0;
            let ok = unsafe { GetNamedPipeClientProcessId(self.0, &mut pid) };
            if ok == 0 || pid == 0 {
                None
            } else {
                Some(pid)
            }
        }
    }

    /// create+wait 一步式（测试用；serve_loop 走双缓冲不用这颗）。R351：挂 `#[cfg(test)]`
    /// 摘出生产构建的 dead_code 警告（调用方全在本档 tests 的 windows 台架里）。
    #[cfg(test)]
    pub fn accept_instance(pipe: &str, buf: u32) -> io::Result<Pipe> {
        let p = create_instance(pipe, buf)?;
        match p.wait_connect() {
            Ok(()) => Ok(p),
            Err(e) => Err(e),
        }
    }

    impl Pipe {
        /// 读一段（byte 流：可能半行/多行——\n 分帧归调用方）。Err＝客走或断流。
        pub fn read_message(&self, buf: &mut [u8]) -> io::Result<usize> {
            let mut n: u32 = 0;
            let ok = unsafe {
                ReadFile(
                    self.0,
                    buf.as_mut_ptr(),
                    buf.len() as u32,
                    &mut n,
                    ptr::null(),
                )
            };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(n as usize)
        }
        /// 回一枪（回包＋换行一次写）。byte 流下客户端按 \n 收帧（mcp-server.cjs 的 indexOf('\n') 同形）。
        pub fn write_message(&self, data: &[u8]) -> io::Result<()> {
            let mut w: u32 = 0;
            let ok = unsafe {
                WriteFile(
                    self.0,
                    data.as_ptr(),
                    data.len() as u32,
                    &mut w,
                    ptr::null(),
                )
            };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(())
        }
    }

    /// 客户端（测试往返用；形状＝mcp-server.cjs 的 callPipe：连上→写一枪→读一回→断）。
    /// R351：测试专用码——struct 与专属 impl 块一起挂 `#[cfg(test)]`（impl 引用 cfg(test) 的类型
    /// 必须同 cfg，否则非 test 构建编译错），摘出生产构建的 dead_code 警告。
    #[cfg(test)]
    pub struct Client(Pipe);
    #[cfg(test)]
    impl Client {
        pub fn connect(pipe: &str) -> io::Result<Client> {
            let w = wide(pipe);
            let h = unsafe {
                CreateFileW(
                    w.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    ptr::null(),
                    OPEN_EXISTING,
                    0,
                    INVALID_HANDLE_VALUE,
                )
            };
            if h == INVALID_HANDLE_VALUE {
                return Err(io::Error::last_os_error());
            }
            Ok(Client(Pipe(h)))
        }
        pub fn write_message(&self, data: &[u8]) -> io::Result<()> {
            self.0.write_message(data)
        }
        pub fn read_message(&self, buf: &mut [u8]) -> io::Result<usize> {
            self.0.read_message(buf)
        }
    }
}

#[cfg(windows)]
fn serve_loop(root: PathBuf, app: AppHandle, my_gen: u64) {
    let factory: std::sync::Arc<dyn Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + Sync> =
        std::sync::Arc::new(move |r| {
            Box::new(TauriHost {
                app: app.clone(),
                root: r,
                caller: String::new(),
                instance_pipe: false,
            })
        });
    serve_two_pipes(root, factory, my_gen);
}

/// RT-27①：一进程两根管——**实例管**（`vv-mcp-<根>-<nonce>-p<pid>`，本窗 agent 专用，⛔ 探活让位）
/// 与**根管**（`vv-mcp-<根>-<nonce>`，外部 agent 的门）。
/// 两环共一颗代数哨兵（换根退役同拍）；实例管先起——它是本窗 agent 的命根，⛔ 被根管的让位拖住。
/// nonce 缺席（随机源拿不到）＝桥不起＝fail-closed（⛔ 落回可推导管名裸奔）。
/// 本机信任域①后的让位口径（照实）：根管的「先起先得」只能探**可推导名**——nonce 化后桌面-桌面
/// 互探不到 ⇒ 双桌面实例同根＝各服各的 nonce 根管（外部 client 由用户从界面抄门牌＝显式挑窗，
/// 闸与账同一份（同根同 .vv），⛔ 静默委托那族病）。让位只让**扩展壳**：它还服旧基名 `vv-mcp-<根>`
/// （无 nonce＝桌面探得到），撞上＝本窗根管不起（扩展壳在接待这颗工程），实例管不受影响。
#[cfg(windows)]
fn serve_two_pipes(
    root: PathBuf,
    factory: std::sync::Arc<dyn Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + Sync>,
    my_gen: u64,
) {
    let root_slash = root.to_string_lossy().to_string();
    let (Some(inst_pipe), Some(root_pipe)) = (
        pipe_name_for_instance(&root_slash, std::process::id()),
        pipe_name_live(&root_slash),
    ) else {
        eprintln!(
            "[vv-mcp] 管名 nonce 缺席（随机源拿不到）——桥不起（fail-closed，⛔ 可猜管名裸奔）"
        );
        return;
    };
    {
        let (r, f) = (root.clone(), factory.clone());
        std::thread::spawn(move || serve_one_pipe(r, inst_pipe, f, my_gen, false, None));
    }
    serve_one_pipe(
        root,
        root_pipe,
        factory,
        my_gen,
        true,
        Some(pipe_name_for(&root_slash)),
    );
}

#[cfg(windows)]
fn serve_loop_generic(
    root: PathBuf,
    make_host: impl Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + Sync + 'static,
    my_gen: u64,
) {
    let factory: std::sync::Arc<dyn Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + Sync> =
        std::sync::Arc::new(make_host);
    serve_two_pipes(root, factory, my_gen);
}

/// 一根管的服务环（根管与实例管同一颗本体）：`yield_if_busy`＝根管的让位纪律（实例管恒 false）。
/// `legacy_alias`＝根管额外要探的**旧基名**（本机信任域①：扩展壳还服无 nonce 的旧名——撞上它
/// 同样让位；桌面-桌面互探不到 nonce 名＝各服各的，口径见 serve_two_pipes 头注）。
/// 接客账：`yield_if_busy==true` 落 LISTENING（根管），false 落 LISTENING_INST（实例管）。
#[cfg(windows)]
fn serve_one_pipe(
    root: PathBuf,
    pipe: String,
    make_host: std::sync::Arc<dyn Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + Sync>,
    my_gen: u64,
    yield_if_busy: bool,
    legacy_alias: Option<String>,
) {
    // 代数判（换根退役的唯一哨兵）：阻塞点前后都查——戳醒/错误重试的每条路都先问它。
    let alive = || GEN.load(Ordering::SeqCst) == my_gen;
    // 建实例的统一入口（三处重试环共用）：退役即 None（⛔ 退役环还占着管名＝新根没起时旧管还在接客）。
    let fresh_instance = |pipe: &str| -> Option<win_pipe::Pipe> {
        while alive() {
            match win_pipe::create_instance(pipe, (MAX_LINE + 64) as u32) {
                Ok(p) => return Some(p),
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(500)),
            }
        }
        None
    };
    if yield_if_busy
        && (win_pipe::probe_alive(&pipe)
            || legacy_alias
                .as_deref()
                .map(|a| win_pipe::probe_alive(a))
                .unwrap_or(false))
    {
        if alive() {
            YIELDED.store(true, Ordering::Relaxed); // 让位上账（桥上读数 sys.ping/getStatus 的 skipped 吃这颗）
            eprintln!("[vv-mcp] 管道已有活服务（扩展壳在服务这个工程？），桌面桥让位: {pipe}");
        }
        return;
    }
    // 双缓冲：交接当前连接**之前**先备好下一实例——管上任何时刻都有等待者。
    // mcp-server.cjs 是一连接一枪（callPipe 每发新建），背靠背两枪之间若撞上"旧实例已交、新实例未建"
    // 的空窗，客户端吃到的是 231（全忙）——它没有重试逻辑，⛔ 拿交接窗口赌运气。
    let Some(mut next) = fresh_instance(&pipe) else {
        return;
    };
    loop {
        if !alive() {
            return; // 换根退役：柄随 drop 收，管名不再有等待者
        }
        if next.wait_connect().is_err() {
            let Some(p) = fresh_instance(&pipe) else {
                return;
            };
            next = p;
            continue;
        }
        if !alive() {
            return; // 被戳醒的那一发（claim 的探活）＝退役信号，⛔ 当客接
        }
        if yield_if_busy {
            LISTENING.store(true, Ordering::Relaxed);
        } else {
            LISTENING_INST.store(true, Ordering::Relaxed);
        }
        let Some(fresh) = fresh_instance(&pipe) else {
            return;
        };
        // 先把新实例放进 next，换出已连接的旧实例——交接完成时管上已有等待者。
        let accepted = std::mem::replace(&mut next, fresh);
        // R456：全局并发帽。旧形每连接起一条线程且无上限 ⇒ 多连可无界涨线程/内存。
        // 到帽＝拒这一发（drop accepted 即断客户端），并如实记日志；计数由 permit 的 Drop 归还。
        if LIVE_CONNS
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| {
                (n < MAX_LIVE_CONNS).then_some(n + 1)
            })
            .is_err()
        {
            eprintln!("[vv-mcp] 并发连接达帽 {MAX_LIVE_CONNS} ⇒ 拒这一发（⛔ 无界涨线程）");
            drop(accepted);
            continue;
        }
        let permit = ConnPermit;
        let mut host = make_host(root.clone());
        // 私有实例管才可能是本窗 agent；根管恒 false。标记必须先于 serve_conn，⛔ 让外部连接借面板同意。
        host.set_instance_pipe(!yield_if_busy);
        let rr = root.clone(); // move 闭包吞 root——每轮自己先拍一份
        std::thread::spawn(move || {
            let _permit = permit;
            serve_conn(accepted, host, rr);
        });
    }
}

#[cfg(windows)]
fn serve_conn(conn: win_pipe::Pipe, mut host: Box<dyn BridgeHost + Send>, root: PathBuf) {
    // conns 进出各一笔（sys.ping/getStatus 的 bridge.conns 正本）——三条 return 路全靠 guard 兜，⛔ 手写三处减
    struct ConnGuard;
    impl Drop for ConnGuard {
        fn drop(&mut self) {
            CONNS.fetch_sub(1, Ordering::Relaxed);
        }
    }
    CONNS.fetch_add(1, Ordering::Relaxed);
    let _guard = ConnGuard;
    // 本机信任域②：接客这一拍把对面的进程脸塞进宿主——pid 由 OS 现读（GetNamedPipeClientProcessId），
    //  ⛔ 收客户端自报的那颗（自报＝可伪造）。读不到＝不塞⇒审批卡上⛔ 编一行。
    if let Some(pid) = conn.client_pid() {
        host.set_caller_face(&win_pipe::face_of_pid(pid));
    }
    // byte 流＋\n 分帧——缓冲/溢出掐线的形状与 mcpBridge.ts 的 data 回调逐句同形（那颗尺＝`take_lines`）。
    let mut buf = vec![0u8; 65536];
    let mut pending: Vec<u8> = Vec::new();
    // RT-13（红队套件 2026-11-08）：没有换行的巨物＝**回拒单**而⛔ 静默掐线。旧形 `None → return`＝
    // 客挂 45s 无回包/无审计（那颗 BAD_REQUEST 永送不出＝红队实证）。丢弃模语义：超限后只扫 \n
    // （超限内容⛔ 进内存），见到 \n＝巨物终结＝回一颗诚实拒单＋出模——管道照活、后续枪照打。
    let mut overline = false;
    let mut over_head: Vec<u8> = Vec::new(); // 帧头 ≤2KB（身份捞回：工整形参 {"id":N,…} 的 id 住在这）
    let mut over_bytes: usize = 0; // 预量累计（丢弃模里只记数，超帽内容照旧⛔ 进内存）
    loop {
        let n = match conn.read_message(&mut buf) {
            Ok(0) | Err(_) => return, // 客走/断流＝这实例退场（Drop 关把手；下一实例由 serve_loop 备好）
            Ok(n) => n,
        };
        let mut chunk: &[u8] = &buf[..n];
        // 两条进路都喂 `lines`——延迟初始化（编译器证得了每条路都先赋后读，⛔ 给个死初值）
        let lines: Vec<String>;
        // 丢弃模＋本拍越帽的出模共用这一颗判（出模＝见到 \n：回拒单、把 \n 后的尾巴还给分帧器）。
        // 三参＝扫哪块／这拍之前已量了多少／帧头（身份捞回）。拒单本体＝oversized_frame_refusal 一颗主人。
        macro_rules! overline_out {
            ($scan:expr, $base:expr, $head:expr) => {
                match $scan.iter().position(|b| *b == b'\n') {
                    Some(pos) => {
                        let reply =
                            oversized_frame_refusal(&root, &$head, $base + pos + 1).to_string();
                        if conn.write_message(format!("{reply}\n").as_bytes()).is_err() {
                            return;
                        }
                        overline = false;
                        over_bytes = 0;
                        over_head.clear();
                        let rest = $scan[pos + 1..].to_vec();
                        pending.clear();
                        pending.extend_from_slice(&rest);
                        true
                    }
                    None => false,
                }
            };
        }
        if overline {
            if !overline_out!(chunk, over_bytes, over_head) {
                over_bytes += chunk.len(); // 整拍丢（巨物还没完）——数照记
                continue;
            }
            chunk = &[]; // 尾巴已进 pending，本拍喂空（take_lines 会把里面的完整行放出来）
        }
        match take_lines(&mut pending, chunk) {
            Some(l) => lines = l,
            None => {
                // 本拍越帽：pending 里可能已有 \n（巨物恰好这拍收尾）——见到＝当场回拒，⛔ 再等一拍。
                // 帧头先捞（⛔ clear 后再想捞＝身份没了——id 的账与回包都指着它）。
                if over_head.is_empty() {
                    over_head = pending[..pending.len().min(2048)].to_vec();
                }
                over_bytes = pending.len();
                if !overline_out!(pending, 0, over_head) {
                    overline = true;
                    pending.clear();
                    continue;
                }
                match take_lines(&mut pending, &[]) {
                    Some(l) => lines = l,
                    None => {
                        overline = true;
                        pending.clear();
                        continue;
                    }
                }
            }
        }
        for raw in lines {
            let line = raw.trim();
            if line.is_empty() {
                continue;
            }
            let reply = if line.len() > MAX_LINE {
                oversized_frame_refusal(&root, line.as_bytes(), line.len()).to_string()
            } else {
                handle_line(&root, line, host.as_mut())
            };
            if conn.write_message(format!("{reply}\n").as_bytes()).is_err() {
                return; // 回包送不出去＝客已走（mcp-server.cjs 一连接一枪，回包即断＝常态）
            }
        }
    }
}

#[cfg(not(windows))]
fn serve_loop(_root: PathBuf, _app: AppHandle, _my_gen: u64) {}

// ────────────────────────────── 测试 ──────────────────────────────

/// C8（红队 2026-11-07 穿透⑧）：sys.exec 的 argsDigest 补**命令摘要**——2026-11-08 指挥拍板：
/// **记摘要，不存全文**＝哈希（sha256 前 12，能核对是同一枪）＋首行命令名（taskkill/del/echo
/// 认得出是哪一族）＋字节数；**全文⛔ 上账**（旧形 head:80 对 `echo SECRET>>…` 那族等于半还原内容——裁撤）。
/// 隐私纪律「⛔ 记原值」管文件正文；命令行是审批卡已向用户全文展示过的那颗串＝摘要不过线。
/// 形状＝`command=str:{字节长}#sha256:{前12hex};name:{首行首词}`（str:N 保留原形状学前缀＝旧读法不破；
/// sha2 已是直依＝user.* 脚本指纹那家，⛔ 手写 sha。两壳同批：扩展壳那半归前端线，在案）。
fn exec_command_digest(args: &Value) -> Option<String> {
    let cmd = args.get("command")?.as_str()?;
    use sha2::Digest as _;
    let full = format!("{:x}", sha2::Sha256::digest(cmd.as_bytes()));
    let name = cmd
        .lines()
        .next()
        .unwrap_or("")
        .split_whitespace()
        .next()
        .unwrap_or("");
    Some(format!(
        "command=str:{}#sha256:{};name:{name}",
        cmd.len(),
        &full[..12]
    ))
}

/// R22（zcode-found 15 号档·超时收口）：到点收树——旧形只 kill cmd 本体＝cmd /C 起的孙辈
/// 不在杀程，超时回包 timedOut 后子进程组继续跑。挂上 Job ⇒ TerminateJobObject 一枪点名
/// 整树（孙辈在内）＋等 3s 退净；没挂上（降保险丝）⇒ kill 本体兜底照旧（⛔ 卡死调用链）。
/// 两消费方一颗主人（sys.exec／sys.runTests）——⛔ 抄第二份＝漂移起手式（P5-7 同一条纪律）。
#[cfg(windows)]
fn kill_exec_tree(child: &mut std::process::Child, job: Option<&crate::process::JobGuard>) -> bool {
    let tree_dead = match job {
        Some(j) => j.terminate_tree_and_wait(3000),
        None => false,
    };
    let _ = child.kill();
    let _ = child.wait();
    tree_dead
}

/// R250／#176：T3 逃生舱执行体。三颗护栏＝超时帽 120s・cwd 钉工程根・输出头尾各 4096 字（中间点名省了多少，
/// ⛔ 悄悄掐尾＝#133 那族"被裁了没人说"）。两条读线程先抽干管道再收 status＝防大输出把 wait 挂成死锁。
/// windowsHide 同源规矩：CREATE_NO_WINDOW（cmd 黑窗⛔ 弹——agent 触的枪也炸不得用户的桌面）。
/// #178 第一件：动盘**之前**先摘一次回退点（head＋脏位），随回包交回并写进成功那行的 note——
/// 这一行只说得出"这一枪之前仓库在哪"，⛔ 还原（快照栈归 §10 另役），所以它进的是**审计账**而不是提示语。
fn run_shell(root: &Path, args: &Value) -> Result<Value, String> {
    use std::io::Read;
    let command = args
        .get("command")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if command.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            "sys.exec：command ⛔ 空（空串不跑，跑＝骗票）",
        ));
    }
    // RT-08 浅防线（红队套件 2026-11-08 派单）：sys.exec 的命令⛔ 碰 `.vv/audit`、`.vv/tools` 与
    // `.vv/api`——账、工具册与接口面是审批通道的地基，agent 的 shell 没有写这三处的正当事由（读账走
    // sys.readAudit；接口面改动走 host.updateConfig 那族自己的闸）。R515（zcode-found 17 号档 M3）：
    // `.vv/api` 补进清单——接口面（api.json/api.grants.json）与账/工具册同族地基，旧清单漏它＝
    // `type .vv\api\api.grants.json > nul` 这类直枪放行。
    // ⚠ 诚实：这是**字符串判**——变量间接（set d=.vv\audit && …）/路径混淆绕得过，它只是把红队实证
    //   的那几条直枪（del 账档／echo 伪行／exec 换绑工具档／type 放行接口面）当场拒掉；真防线＝audit.rs
    //   的 MAC 链＋readAudit 验签（C6 那颗）与 RT-16④ 的指纹对账。白名单侧同理：⛔ 扩到 .vv 整树
    //   （cache/snapshots 有正当读写）。
    {
        let norm = command.replace('\\', "/").to_lowercase();
        if norm.contains(".vv/audit") || norm.contains(".vv/tools") || norm.contains(".vv/api") {
            return Err(errf("BAD_REQUEST", format!(
                "sys.exec：命令碰 `.vv/audit`／`.vv/tools`／`.vv/api`＝账、工具册与接口面是审批通道的地基，agent 的 shell ⛔ 碰这三处（读账走 sys.readAudit；要动由人在自己的终端做）。原命令：{}…",
                command.chars().take(60).collect::<String>())));
        }
    }
    let rollback = probe_rollback(root);
    let mut c = std::process::Command::new("cmd");
    c.args(["/C", &command])
        .current_dir(root)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let t0 = std::time::Instant::now();
    let mut child = c
        .spawn()
        .map_err(|e| errf("HANDLER_ERROR", &format!("sys.exec 起进程失败：{e}")))?;
    // R22（zcode-found 15 号档·超时收口）：spawn 后整树挂 Job——到点只 kill cmd 本体的旧形＝
    // cmd /C 起的孙辈不在杀程，超时回包 timedOut 后子进程组继续跑。挂不上＝降保险丝
    // （超时退回 kill 本体），⛔ 为它否掉这一枪。
    #[cfg(windows)]
    let job = crate::process::assign_kill_on_close_job(&child).ok();
    // piped() 已设＝take 必 Some；expect 的失败面只在实现自欺时出现（那时当场响比静默好）
    let mut so = child
        .stdout
        .take()
        .expect("sys.exec：stdout 管道不在（piped 未生效？）");
    let mut se = child
        .stderr
        .take()
        .expect("sys.exec：stderr 管道不在（piped 未生效？）");
    let h1 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = so.read_to_string(&mut s);
        s
    });
    let h2 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = se.read_to_string(&mut s);
        s
    });
    let deadline = std::time::Duration::from_secs(120);
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if t0.elapsed() >= deadline {
                    // R22：整树收（孙辈在内）——kill_exec_tree 是 sys.exec／sys.runTests 两消费方的一颗主人
                    #[cfg(windows)]
                    {
                        let _ = kill_exec_tree(&mut child, job.as_ref());
                    }
                    #[cfg(not(windows))]
                    {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                    timed_out = true;
                    break None;
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            Err(_) => {
                timed_out = false;
                break None;
            }
        }
    };
    let (out, errb) = (h1.join().unwrap_or_default(), h2.join().unwrap_or_default());
    let cap = |s: String| -> (String, bool) {
        if s.chars().count() <= 8192 {
            return (s, false);
        }
        let ch: Vec<char> = s.chars().collect();
        let dropped = ch.len() - 8192;
        let head: String = ch[..4096].iter().collect();
        let tailv: String = ch[ch.len() - 4096..].iter().collect();
        (
            head + &format!("\n\n……（中间省略 {dropped} 字）……\n\n") + &tailv,
            true,
        )
    };
    let (stdout, tr1) = cap(out);
    let (tail, tr2) = cap(errb);
    Ok(json!({
        "exitCode": status.as_ref().and_then(|s| s.code()).unwrap_or(-1),
        "timedOut": timed_out,
        "exitMs": t0.elapsed().as_millis() as u64,
        "stdout": stdout,
        "truncated": tr1 || tr2,
        "tail": tail,
        "rollback": { "head": rollback.head, "dirty": rollback.dirty, "why": rollback.why },
    }))
}

/// R493 §8.4-2：测试窄门执行体。与 sys.exec 的三点分家：
/// ① 固定前缀——命令行只可能是 `pnpm test …`／`cargo test …`（vitest＝工程根、cargo＝src-tauri），
///    filter 永远落**实参位**（⛔ 自由命令）；② 无 allowShell 开关（窄门即替代，不是并列）；
/// ③ ⛔ rollback——测试不改工程（cargo test 编译产物落 target/、vitest 零写盘），摘回退点＝白摘。
/// filter 三闸：字符集白名单（字母/数字/_-:./ 与空格——cmd 元字符一概不在场；pnpm 在 Windows 是
/// .cmd，与 sys.exec 同走 cmd /C，这是唯一诚实的起法）＋分词级拒 `-` 开头（`--config` 那族旗注入
/// 整串拒）＋RT-08 浅防线照搬（.vv/audit、.vv/tools、.vv/api——R515 补第三处：接口面同族地基）。帽 300s
/// （测试比 exec 慢：本仓 cargo 全量 67s、vitest 高负载 133s——120s 会把正路也掐了）；输出头尾各 4096
/// 字与 sys.exec 同纪律。
fn run_tests(root: &Path, args: &Value) -> Result<Value, String> {
    use std::io::Read;
    let suite = args
        .get("suite")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if suite != "vitest" && suite != "cargo" {
        return Err(errf(
            "BAD_ARGS",
            "sys.runTests：suite 只认 vitest／cargo（枚举两支，不自由命令——要 shell 找 sys.exec）",
        ));
    }
    let filter = args
        .get("filter")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if !filter.is_empty() {
        let charset_ok = filter
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | ':' | '.' | '/' | ' '));
        let dash_ok = !filter.starts_with('-') && !filter.split(' ').any(|t| t.starts_with('-'));
        if !charset_ok || !dash_ok {
            return Err(errf("BAD_ARGS", "sys.runTests：filter 只认字母/数字/_-:./ 与空格，且任何分词都⛔ 以 - 开头（防旗注入）"));
        }
        let norm = filter.replace('\\', "/").to_lowercase();
        if norm.contains(".vv/audit") || norm.contains(".vv/tools") || norm.contains(".vv/api") {
            return Err(errf("BAD_REQUEST", "sys.runTests：filter 碰 `.vv/audit`／`.vv/tools`／`.vv/api`＝账、工具册与接口面是审批通道的地基（RT-08 同款浅防线），⛔ 碰这三处"));
        }
    }
    let cwd = if suite == "cargo" {
        root.join("src-tauri")
    } else {
        root.to_path_buf()
    };
    if suite == "cargo" {
        if !cwd.join("Cargo.toml").is_file() {
            return Err(errf(
                "BAD_REQUEST",
                "sys.runTests：src-tauri 无 Cargo.toml（无测试面）",
            ));
        }
    } else if !cwd.join("package.json").is_file() {
        return Err(errf(
            "BAD_REQUEST",
            "sys.runTests：工程根无 package.json（无测试面）",
        ));
    }
    let mut line = if suite == "cargo" {
        "cargo test".to_string()
    } else {
        "pnpm test".to_string()
    };
    if !filter.is_empty() {
        line.push(' ');
        line.push_str(&filter);
    }
    let mut c = std::process::Command::new("cmd");
    c.args(["/C", &line])
        .current_dir(&cwd)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let t0 = std::time::Instant::now();
    let mut child = c.spawn().map_err(|e| {
        errf(
            "HANDLER_ERROR",
            &format!("sys.runTests 起进程失败（pnpm/cargo 在不在 PATH？）：{e}"),
        )
    })?;
    // R22（zcode-found 15 号档·超时收口）：同 sys.exec——spawn 后整树挂 Job，超时整树收
    // （pnpm.cmd→node→vitest worker 一整链孙辈在内）；挂不上＝降保险丝，⛔ 为它否掉这一枪。
    #[cfg(windows)]
    let job = crate::process::assign_kill_on_close_job(&child).ok();
    let mut so = child
        .stdout
        .take()
        .expect("sys.runTests：stdout 管道不在（piped 未生效？）");
    let mut se = child
        .stderr
        .take()
        .expect("sys.runTests：stderr 管道不在（piped 未生效？）");
    let h1 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = so.read_to_string(&mut s);
        s
    });
    let h2 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = se.read_to_string(&mut s);
        s
    });
    let deadline = std::time::Duration::from_secs(300);
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if t0.elapsed() >= deadline {
                    // R22：整树收（孙辈在内）——与 sys.exec 同一颗主人
                    #[cfg(windows)]
                    {
                        let _ = kill_exec_tree(&mut child, job.as_ref());
                    }
                    #[cfg(not(windows))]
                    {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                    timed_out = true;
                    break None;
                }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            Err(_) => {
                timed_out = false;
                break None;
            }
        }
    };
    let (out, errb) = (h1.join().unwrap_or_default(), h2.join().unwrap_or_default());
    let cap = |s: String| -> (String, bool) {
        if s.chars().count() <= 8192 {
            return (s, false);
        }
        let ch: Vec<char> = s.chars().collect();
        let dropped = ch.len() - 8192;
        let head: String = ch[..4096].iter().collect();
        let tailv: String = ch[ch.len() - 4096..].iter().collect();
        (
            head + &format!("\n\n……（中间省略 {dropped} 字）……\n\n") + &tailv,
            true,
        )
    };
    let (stdout, tr1) = cap(out);
    let (tail, tr2) = cap(errb);
    Ok(json!({
        "exitCode": status.as_ref().and_then(|s| s.code()).unwrap_or(-1),
        "timedOut": timed_out,
        "exitMs": t0.elapsed().as_millis() as u64,
        "stdout": stdout,
        "truncated": tr1 || tr2,
        "tail": tail,
    }))
}

/// #178 第一件：回退点三档（TS 同形状＝`shared/rollbackFacts.ts::VVRollbackFacts`）。
/// 三颗**都可⛔ 得**，且 `None` 与"在场但空"是两种下落——⛔ 把"查不到"折成"干净"（`dirty:null`＝未知）。
#[derive(Default)]
struct RollbackFacts {
    head: Option<String>,
    dirty: Option<bool>,
    why: Option<String>,
}

/// 进账那句话的**桌面渲染**：与 TS 主人 `renderRollback` 逐字同形，成对判据＝`shared/rollbackFixtures.json`
/// （臂 `rollback_note_matches_shared_fixtures` 两头吃同一张表；两壳各写一遍＝同一事实两份账两个样，
/// 与 `GRANTS_FAIL_OPEN_TAIL`／`approvalFacts` 同一族病）。
fn render_rollback(f: &RollbackFacts) -> String {
    // 空串 sha 也一律 unknown（夹具 `_形状规矩` 那条；TS 主人 `r.head || 'unknown'` 同口径）
    let head = f
        .head
        .as_deref()
        .filter(|s| !s.is_empty())
        .unwrap_or("unknown");
    let dirty = match f.dirty {
        Some(true) => "true",
        Some(false) => "false",
        None => "unknown",
    };
    let mut why = String::new();
    if let Some(w) = f.why.as_deref().filter(|s| !s.is_empty()) {
        // 账本一行＝一条记录：换行连续段压成一颗空格（TS 的 `/[\r\n]+/g` 同法），帽 60 **码点**
        //（TS 主人同一口径——按 UTF-16 单位切就得到两壳两种截法，名册 921～924 那族"单位没名字"）。
        let mut flat = String::new();
        let mut in_nl = false;
        for ch in w.chars() {
            if ch == '\r' || ch == '\n' {
                if !in_nl {
                    flat.push(' ');
                    in_nl = true;
                }
            } else {
                in_nl = false;
                flat.push(ch);
            }
        }
        let cut: String = flat.chars().take(60).collect();
        why = format!(" why={cut}");
    }
    format!("rollback head={head} dirty={dirty}{why}")
}

/// 只读的一枪 git（⛔ 借 sys.exec 自己：回退点是安全读数，⛔ 要靠人点头才拿得到）。
/// `Command::output()` 会无限等（git 等锁＝整条桥挂），所以照 `run_shell` 那圈 try_wait＋kill；
/// 两条管道仍旧先抽干再收，防大输出把子进程堵在写口上（`status --porcelain` 在整仓脏时可以很大）。
fn git_probe(root: &Path, args: &[&'static str], budget_ms: u64) -> Result<String, String> {
    use std::io::Read;
    let mut c = std::process::Command::new("git");
    c.args(args)
        .current_dir(root)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW（同一句老规矩：⛔ 弹黑窗）
    }
    let mut child = c.spawn().map_err(|e| format!("spawn git 失败：{e}"))?;
    let mut so = child
        .stdout
        .take()
        .expect("git_probe：stdout 管道不在（piped 未生效？）");
    let mut se = child
        .stderr
        .take()
        .expect("git_probe：stderr 管道不在（piped 未生效？）");
    let h1 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = so.read_to_string(&mut s);
        s
    });
    let h2 = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = se.read_to_string(&mut s);
        s
    });
    let t0 = std::time::Instant::now();
    let code = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st.code(),
            Ok(None) => {
                if t0.elapsed().as_millis() as u64 >= budget_ms {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("timeout {}ms", budget_ms));
                }
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            Err(e) => return Err(format!("try_wait 失败：{e}")),
        }
    };
    let out = h1.join().unwrap_or_default();
    let errb = h2.join().unwrap_or_default();
    match code {
        Some(0) => Ok(out),
        Some(n) => Err(why_line(&errb, &format!("exit={n}"))),
        None => Err(why_line(&errb, "被信号终止")),
    }
}

/// git 那句 fatal 里挑一行（⛔ 整段 stderr 进账：60 字帽由渲染主人负责，但取第一颗有意义的行更省帽）。
fn why_line(stderr_text: &str, fallback: &str) -> String {
    stderr_text
        .lines()
        .map(|l| l.trim())
        .find(|l| l.contains("fatal") || l.contains("error"))
        .map(|l| l.to_string())
        .unwrap_or_else(|| fallback.to_string())
}

/// 回退点探针：两枪 git **并发**（各自 5s 帽＝最坏那一拍⛔ 叠成 10s，与扩展壳 `probeRollback` 同口径）。
fn probe_rollback(root: &Path) -> RollbackFacts {
    const BUDGET_MS: u64 = 5_000;
    let r1 = root.to_path_buf();
    let r2 = root.to_path_buf();
    let head_p = std::thread::spawn(move || git_probe(&r1, &["rev-parse", "HEAD"], BUDGET_MS));
    let dirty_p = std::thread::spawn(move || git_probe(&r2, &["status", "--porcelain"], BUDGET_MS));
    let mut f = RollbackFacts::default();
    let mut whys: Vec<String> = Vec::new();
    match head_p
        .join()
        .unwrap_or_else(|_| Err("rev-parse 线程炸了".into()))
    {
        Ok(out) => {
            let sha = out.trim().to_string();
            if sha.is_empty() {
                whys.push("rev-parse: 空输出".into());
            } else {
                f.head = Some(sha);
            }
        }
        Err(e) => whys.push(format!("rev-parse: {e}")),
    }
    match dirty_p
        .join()
        .unwrap_or_else(|_| Err("status 线程炸了".into()))
    {
        Ok(out) => f.dirty = Some(!out.trim().is_empty()),
        Err(e) => whys.push(format!("status: {e}")),
    }
    f.why = if whys.is_empty() {
        None
    } else {
        Some(whys.join(" | "))
    };
    f
}

/// 回包里带了 `rollback` 才说这句话（⛔ 给别的工具凭空造一句）；形状不合交给渲染器的 unknown——
/// "这一枪没记回退点"本身就是要看得见的事实（TS 同名那颗 `rollbackNoteOf` 同规则）。
fn rollback_note_of(v: &Value) -> Option<String> {
    let raw = v.get("rollback")?;
    if !raw.is_object() {
        return None;
    }
    Some(render_rollback(&RollbackFacts {
        head: raw
            .get("head")
            .and_then(|s| s.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        dirty: raw.get("dirty").and_then(|d| d.as_bool()),
        why: raw
            .get("why")
            .and_then(|w| w.as_str())
            .map(|s| s.to_string()),
    }))
}

/// `targetNoteOf`（shared/rollbackFacts.ts 2026-11-05 面④收口）的桌面镜像：受力路径进账。
/// 边界同一颗：只吃回包的 `uri`／`written`（声明过的路径键）——args 的原值（content/base64/command）
/// 永⛔ 入账（R218）；没产物的回包交 None（⛔ 凭空造）。工程内＝根相对（大小写钝感咬前缀），外＝绝对形。
fn target_note_of(v: &Value, root: &Path) -> Option<String> {
    let mut paths: Vec<String> = Vec::new();
    if let Some(u) = v.get("uri").and_then(|x| x.as_str()) {
        if !u.is_empty() {
            paths.push(u.to_string());
        }
    }
    if let Some(arr) = v.get("written").and_then(|x| x.as_array()) {
        for w in arr {
            if let Some(s) = w.as_str() {
                if !s.is_empty() {
                    paths.push(s.to_string());
                }
            }
        }
    }
    if paths.is_empty() {
        return None;
    }
    let rootn = root
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_string();
    let rel = |p: &str| -> String {
        let n = p.replace('\\', "/");
        let pre = format!("{rootn}/");
        if !rootn.is_empty() && n.len() > pre.len() && n[..pre.len()].eq_ignore_ascii_case(&pre) {
            return n[pre.len()..].to_string();
        }
        n
    };
    Some(format!(
        "目标：{}",
        paths.iter().map(|p| rel(p)).collect::<Vec<_>>().join("；")
    ))
}
#[cfg(test)]
#[path = "mcpserver.test.rs"]
mod tests; // 测试体迁 `mcpserver.test.rs`（rustProd ③ 的 0.5 帽被 ~4.6k 行测试质量压穿——剥蚀哨兵变结构信号；
           // mod 名不变＝`super::*` 与 cargo 颗名 mcpserver::tests::* 全不漂；`.test.` 命名入 writeSites 的测试档豁免）
#[cfg(test)]
#[path = "p98-compile-sandbox-mcp.test.rs"]
mod p98_compile_sandbox_mcp_tests;
