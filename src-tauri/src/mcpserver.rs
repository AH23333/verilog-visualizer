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
use crate::user_tools;   // #13 P3-e：user.* 五颗的实体主人（校验/沙箱/落盘/名册）
use serde_json::{json, Value};
use std::path::Path;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, State};
use std::sync::atomic::{AtomicBool, Ordering};

/// 单行请求的硬帽（与 mcpBridge 同数：agent 塞 50MB 的 args 不是想伺候的调用方）。
/// 单位＝**字节**（`String::len()` 本来就是 UTF-8 字节）；扩展壳旧形数的是 UTF-16 位＝同一句
/// "单行超 1048576B 帽"两壳两种判法，中文正文最多差三倍（R238／#170）。
const MAX_LINE: usize = 1024 * 1024;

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

/// 工程根 → 管道名。规范化三步与 `mcpBridge.pipeNameFor`/`mcp-server.cjs` 逐字同：
/// `\`→`/`、去尾 `/`（多颗）、lowercase；sha1 取前 12 hex。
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
            "date": { "type": "string", "description": "YYYY-MM-DD（缺省今天）。与扩展壳同形：也收 8 位纯数字并归一；不合形状当场 BAD_ARGS（⛔ 拿 exists:true/false 探任意 .jsonl 的在场）" },
            "limit": { "type": "number", "description": "尾 N 行（缺省 50，帽 200＝与契约/扩展壳那颗 AUDIT_CAP 同值）" }
        }
    })
}
fn schema_write_text() -> Value {
    json!({ "type": "object", "properties": {
        "uri": { "type": "string", "description": "目标文件（根相对或工程内 fsPath，且⛔ 工程外）" },
        "content": { "type": "string", "description": "整段新正文（覆写式；这颗工具⛔ diff／补丁语义）" },
        "overwrite": { "type": "boolean", "description": "覆写确认位（2026-11-05 方向 A 起两壳同形：覆写前自动留版可回退、⛔ 额外确认——这颗只作类型闸判据，overwrite:\"yes\" 那族坏形状当场 BAD_ARGS）" }
    } })   // R226／#123：`required` 归名册（`published_schema` 注入），这里⛔ 再手写第二份
}
fn schema_copy_sandbox() -> Value {
    json!({ "type": "object", "properties": { "files": { "type": "array", "description": "第 0 颗＝主电路；其余为子部件（逐颗落 <name>.djs 并写所在目录绑定表）",
        "items": { "type": "object", "properties": {
            "name": { "type": "string", "description": "`folder/name`，⛔ 带 .djs 后缀（宿主统一补）" },
            "content": { "type": "string", "description": "画布序列化串 {cells:[…]}" },
        } } } } })
    // 嵌套两条 2026-11-05 补齐（mcpArgTypes 对账：扩展壳 RPC_SCHEMAS 真身同位——⛔ 只声明不验的旧账）
}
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
    } })   // R226／#123：`required` 归名册；mime 2026-11-05 补齐（扩展壳 RPC_SCHEMAS 真身同位）
}
fn schema_shell_exec() -> Value {
    json!({ "type": "object", "properties": { "command": { "type": "string", "description": "要跑的命令整句（Windows＝cmd /C 语义）。审批卡上只念头 160 字，长句请自己拆短" } } })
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
    } })   // 嵌套四条 2026-11-05 补齐（审计发现的声明欠账：扩展壳 toolsDomain.ts:1026-1035 同位）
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
    } })   // 三颗全可选（契约无 required 段）＝名册空数组钉着，这里⛔ 手写第二份
}

fn schema_parse_file() -> Value {
    json!({ "type": "object", "properties": { "path": { "type": "string", "description": "根相对 .v/.sv/.vh 或 .djs" } } })
    // R226／#123：`required: ["path"]` 归名册（apiRequired.json 的 mcp 段），这里⛔ 手写第二份
}

fn schema_graph_read() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "expand": { "type": "string", "enum": ["none", "shallow", "full"], "description": "缺省 shallow：Subcircuit 由嵌图推端口但⛔ 内联；none＝不透明（进 unknownPorts）；full＝递归内联" },
        "include": { "type": "array", "items": { "type": "string", "enum": ["cells", "nets", "ports"] }, "description": "收窄回包段（缺省全交）；ports 管 cells 里的端口表" },
    } })   // R226／#123：required:["path"] 归名册
}

fn schema_graph_cone() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "from": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "锥的起点端口（graph.read 的 cells[].ports 里的真名）" },
        "direction": { "type": "string", "enum": ["fanin", "fanout"], "description": "缺省 fanout（顺信号流）；fanin＝逆推" },
        "depth": { "type": "integer", "description": "BFS 层数帽 0..64（缺省 ∞，撞帽记 boundary.why='depth'）" },
        "stopAt": { "type": "string", "enum": ["sequential", "io", "none"], "description": "缺省 sequential：时序单元（Dff）边界停；io＝IO 边界停；none＝全穿（预算仍会截）" },
        "crossHierarchy": { "type": "boolean", "description": "缺省 false＝锥在子电路边界停（要穿透传 true＝expand full）" },
    } })   // R226／#123：required:["path","from"] 归名册（apiRequired.json mcp 段；direction 有缺省⇒⛔ 必填）
}

fn schema_graph_loops() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "crossHierarchy": { "type": "boolean", "description": "缺省 false＝不穿透子电路（跨层环漏报，caveats 写明）；true＝expand full" },
    } })   // R226／#123：required:["path"] 归名册
}

fn schema_graph_paths() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "from": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "起点端口（graph.read 的 cells[].ports 里的真名）" },
        "to": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" } }, "description": "终点端口" },
        "mode": { "type": "string", "enum": ["shortest", "all"], "description": "缺省 shortest＝BFS 一条最短；all＝限深简单路径全枚举（路径内去重）" },
        "maxPaths": { "type": "integer", "description": "all 档路径数帽 1..32（缺省 32，撞帽 truncated:true）" },
        "maxDepth": { "type": "integer", "description": "路径长帽 1..64 边（缺省 64）" },
    } })   // R226／#123：required:["path","from","to"] 归名册
}

fn schema_host_get_config() -> Value {
    json!({ "type": "object", "properties": {} })   // 无实参（R226／#123：required:[] 归名册 apiRequired.json）
}

fn schema_graph_drc() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "rules": { "type": "array", "items": { "type": "string", "enum": ["dangling-wire", "dead-link", "missing-port", "self-loop", "bad-direction", "width-mismatch", "multi-driver", "undriven-input", "unused-output", "subcircuit-port-gap", "slice-gap", "param-sanity"] }, "description": "只跑子集（缺省全十二条）；词表外名 BAD_ARGS 点名" },
    } })   // R226／#123：required:["path"] 归名册
}

fn schema_graph_hierarchy() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "depth": { "type": "number", "description": "展开深度（1..8，缺省 8＝安全帽）；帽外 BAD_ARGS" },
        "reportShadowNets": { "type": "boolean", "description": "true＝带 shadowNets 跨层同名对账（缺省 false）" },
    } })   // R226／#123：required:["path"] 归名册
}

fn schema_graph_impact() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "target": { "type": "object", "properties": { "cell": { "type": "string" }, "port": { "type": "string" }, "net": { "type": "string" } }, "description": "{cell:string, port?:string} ｜ {net:string} 二选一（都在/都不在＝BAD_ARGS）" },
        "crossHierarchy": { "type": "boolean", "description": "穿透 Subcircuit（缺省 true——与 graph.cone 缺省相反）" },
    } })   // R226／#123：required:["path","target"] 归名册
}

fn schema_graph_timing_shape() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
        "include": { "type": "array", "items": { "type": "string", "enum": ["inputToReg", "regToReg", "clockTree", "resetTree"] }, "description": "只跑子集（缺省全四件）；词表外名 BAD_ARGS 点名" },
    } })   // R226／#123：required:["path"] 归名册
}

fn schema_graph_cdc() -> Value {
    json!({ "type": "object", "properties": {
        "path": { "type": "string", "description": "根相对 .djs" },
    } })   // R226／#123：required:["path"] 归名册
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

fn schema_materialize() -> Value {
    json!({ "type": "object", "properties": {
        "doc": { "type": "string", "description": "根相对文档路径（.djs＝同目录/根同名打分，.v＝依赖闭包）" }
    } })   // R407／W3：`required` 归名册（apiRequired.json 的 mcp 段＝["doc"]），这里⛔ 手写第二份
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
                "description": "按哪条端点判闸②（缺省＝调用方自己那条＝mcp）。这颗诊断工具挂在多条线上，所以从 agent 线问「画布那条线通不通」是正当问题；词表外的值⛔ 静默采纳——回落并如实交回 `asked.surfaceFallback:true`。⚠ `doc` ⛔ 在这张表里：那条文档通道⛔ 代表任何一颗工具（#140 口径①），拿它问工具＝问错对象"
            },
            "subject": { "type": "string", "description": "按哪个身份判闸③（缺省＝agent）。⛔ 绕闸通道：只回一份判断，⛔ 执行" }
        }
    })   // R226／#123：`required` 归名册（`sys.describeTool` 那颗必填住在 apiRequired.json 的 mcp 段）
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
        description: "现读本桌面壳 MCP 桥活着的工具清单（在册名单与颗数一律由这颗回包现报＝`total`＋`scope`＋`tools`，⛔ 在文案里抄第二遍）。每张卡的 `surfaces` 与 `requiresApproval` 同取**生效契约**（工程 `.vv/api.json` 折过的那份产品工具账），所以这个端点被关掉的那颗、以及被工程加严成「要人点头」的那颗，在这里都说得出；`apiVersion`／`surfacesGlobal` 同批交回。写面按契约的 `requiresApproval` 放行：true 的颗经在屏浮卡，false 的按档位直接写。",
        returns: "apiVersion:string, surfacesGlobal:Record<string,boolean>, tools:{id:string,title:string,description:string,schema:object,perm?:string,sideEffects?:string,surfaces?:string[],requiresApproval:boolean,dynamicApproval?:boolean,ref?:string,since?:string,returns?:string,timeoutMs?:number,maxConcurrent?:number}[], total:number, scope:string, userRegistry:{scope:string,tools:array}",   // #13 P3-e 收尾：userRegistry 段上桌 ⇒ 桌面回包＝契约**第一支**（旧宣第二支＝豁免期形状，user_tools.rs 上桌那天豁免期结束）
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_empty,
    },
    DesktopTool {
        id: "sys.readAudit",
        title: "读调用审计",
        description: "读 .vv/audit/trace-<指名那一天>.jsonl 的尾部（缺省今天，帽 200 行）——agent 自查刚才那几枪的 verdict/traceId。回值形状逐字等于契约那颗（`file` 是本档根相对名，`total`＝整档行数：⛔ 把送来的尾 N 行读成\"这一天只有 N 笔\"）。",
        returns: "exists:boolean, date:string, total:number, lines:object[], file:string",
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
        description: "深度 D2（R201/#156）：一枪答「这套 API 现在能不能用、哪道闸在拦」——契约内嵌版本·桌面注册表⇔契约 mcp 面双向漂移（桌面天然是子集：差值只报数不报警）·工程 .vv/api.json 收窄结果·授权档案在不在跑·当日账 byVerdict＋最近拒单。可选 probe 顺带预演一颗（与 sys.describeTool 同一把尺）。⛔ 任何写操作。",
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
        // 桌面无文本编辑器/页签组/编译面板 ⇒ activeEditor/lastTextUri 恒 null、visibleTabs 恒 []、
        // compilePanel 恒 {open:false,lastJob:null}（工具自述「全字段可 null，null 也是真话」＝如实，⛔ 造假）。
        id: "sys.ctxSnapshot",
        title: "宿主隐式态快照（如实转述）",
        description: "L2「现场是什么」：活动编辑器/最后文本 uri/沙盒粘滞档/编译 Panel 与最近编译单/活画布清单/可见页签。专治 P3（隐式上下文劫持族）：agent ⛔ 猜\"现在是谁\"——一切写操作的目标仍须显式实参，这颗只供**看见**。全字段可 null，null 也是真话。⚠ 桌面读法在册：无文本编辑器与页签组 ⇒ activeEditor/lastTextUri 恒 null、visibleTabs 恒 []；无编译面板 ⇒ compilePanel 恒 {open:false,lastJob:null}；activeSandboxDoc/openDocs＝当前画布档（单文档壳）。",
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
        description: "把「未录入且能自动同名命中」的解析写进文档目录表（.djs=同目录/根同名打分，.v=依赖闭包）；已记录⛔ 动。返回固化条目。",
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
        description: "枚举文档子部件实例中「表里没录、正靠同名兜底」的条目（盘上内容模拟画布解析链，BFS 带预算 300；耗尽＝truncated:true＋unexpanded 说还剩几颗宿主没展开，⛔ 把半份当全份）。幂等只读。",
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
        // 2026-11-04 §2.3 第一梯队 15/15（设计稿 §3.0 地基颗，契约第 65 颗——同批加行）。
        // 实体＝protocol::graph_read_reply（shared/graphModel.ts 的逐颗镜像；黄金样例对拍＝
        // cargo graph_read_fixture_parity × vitest graphModel.test.ts 同一份 graphReadFixtures.json）。
        id: "graph.read",
        title: "读电路图（结构化网表）",
        description: "把一颗 .djs 沙盒电路读成结构化图：cells（含推导端口）/nets（并查集分组＋drivers）/subcircuits（层次索引）/unknownPorts（词表外如实报，⛔ 猜）。expand＝none/shallow(缺省)/full（full 把嵌图内层以前缀 id 内联进平图＋实例端口搭桥）；include 收窄 sections（cells/nets/ports）。帽：cells≤20000/links≤40000 超帽 TOO_LARGE 带实测数（⛔ 截断冒充全图）；回包 64KB 二分截＋truncated/total/note。内核＝shared/graphModel.ts 与桌面 Rust 镜像同一份语义（黄金样例对拍在 tests/golden/graph-read/）。幂等只读。⚠ 拒单两族在册：BAD_EXT/NOT_FOUND/PARSE_ERROR＝ok:true 的 verdict 支（读面家族先例）；TOO_LARGE/穿越 BAD_ARGS＝错误信封（词表内码）。",
        returns: "ok:true, path:string, bytes:number, +cells:{id:string,type:string,celltype:string|null,bits:number,net:string|null,label:string|null,ports:{name:string,dir:'in'|'out',bits:number}[]}[], +nets:{name:string,bits:number,members:{cell:string,port:string}[],drivers:{cell:string,port:string}[]}[], subcircuits:{instance:string,celltype:string,chain:string}[], unknownPorts:string[], truncated:boolean, total:number, basis:{path:string,bytes:number,parser:string}, +note:string",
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
        description: "从一颗端口出发算信号锥：fanout＝它推得到谁，fanin＝谁推得到它。端口级 BFS（net 边＋cell 穿越边），boundary 如实记断点（sequential/io/depth/budget——⛔ 静默截断冒充完整锥）。缺省 sequential（Dff 边界停；⚠ 词表内唯一时序原语＝Dff，Memory/FSM＝Subcircuit 由 expand 管）；crossHierarchy 缺省 false。幂等只读。拒单：幻影端口/词表外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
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
        description: "查电气组合环（信号无寄存器打转——仿真震荡/multiple sources 的头号嫌犯）：断边词表（Dff 的 in→out 穿越断）后的组合子图上跑 Tarjan SCC，尺寸>1 即环。与 findPartCycle（部件引用环）不同族。幂等只读。⚠ caveats 如实交代：经 Memory 异步读的人工反馈环按断边表处理；跨 Subcircuit 的环缺省漏报（crossHierarchy:true 穿透）。",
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
        description: "from→to 的端口级路径：shortest＝BFS 一条最短（length＝边数，hops 含起点、起点 via:null），all＝限深简单路径全枚举（maxDepth≤64／maxPaths≤32，撞帽 truncated:true——⛔ 静默截断冒充全枚举）。跑在与 graph.loops 同一颗组合子图上：时序断边恒断（Dff 是端点不是通道——『到寄存器 D 有几级组合』的问法正主；要穿 Dff 的时序路径属 P1）；固定浅展开不穿透 Subcircuit。all 档先跑环检测：有环＝note 列环（路径枚举只在断环后有效）。幂等只读。拒单：幻影端点/词表外 mode/帽外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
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
        returns: "compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null",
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
        description: "吃 .djs 跑 DRC：连线层七规则（dangling-wire/dead-link/missing-port/self-loop/bad-direction/width-mismatch/multi-driver）＋文件域五规则（undriven-input/unused-output/subcircuit-port-gap/slice-gap/param-sanity）。rules 可收窄子集（词表外名 BAD_ARGS）。词表外 cell（unknownPorts 在册）的端点不做端口族判定（「推不出」⛔ 报成「你错了」）。severity：连线层与 param-sanity＝error，net 层四条＝warn（故意悬空/不读/切片重叠有合法读法）。幂等只读。拒单：词表外 rules＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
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
        description: "吃 .djs 展开 Subcircuit 递归树成平表：{chain（父/实例，与 compile.hierarchy 同形）、instance、celltype、defSource:inline|binding、depth、cellsInside}；instanceCount 按 celltype 逐颗累计（重复实例逐颗展开）。reportShadowNets:true＝跨层同名 IO 标签对账（同名但不同并查集组＝同名≠相连——netname 是局部标签）。defSource:binding＝绑定表不在内核射程⇒cellsInside 记 -1 如实缺（⛔ 编 0）。深度帽 8；cells/links 帽与 graph.read 共用；回包 64KB 二分截。幂等只读。拒单：depth 帽外或 reportShadowNets 非 boolean＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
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
        description: "吃 .djs 出时序结构形状：inputToReg/regToReg 的组合级数（DAG 最长路：每颗门/Subcircuit 黑盒计 1 级、布线计 0；worst 前 3 条＋直方图；regToReg 带 pairs＝连通源汇对数）＋clockTree/resetTree（net 级：扇出与到达时序细胞分布）。**levels 不含延迟/线阻/工艺——结构形状不是时序签核，真实时序请走 STA 工具**（caveats 每枪必带这句）。组合环在场⇒maxLevels 如实 null＋note（⛔ 在环上编数；环清单走 graph.loops）；clockTree/resetTree 不依赖 DAG 照常。词表内时序端口只有 Dff.clk（无复位端口⇒resetTree 恒空并写明来历）。固定浅展开（Subcircuit 黑盒计 1 级）。include 可收窄四分量子集（词表外名 BAD_ARGS）。幂等只读。拒单：词表外 include＝BAD_ARGS 信封；读面三支＝ok:true verdict 支透传。",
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
        description: "吃 .djs 找跨时钟域候选边：域标定（Dff.clk 端口落点 net＝时钟域，域名＝net 名、域根＝该 net 驱动）→ 跨域边（组合子图上 Dff.out→Dff.in 连通且两端域不同）→ 同步器图案（to 侧起 ≥2 级同 net 直挂同域 Dff 链＝likely-synced 带 syncChainLen，否则 unsynchronized）。**severity 一律 info——「请人去这里看一眼」不是「这里坏了」**。误报/漏报如实进 caveats（同名时钟不同端口判两域＝误报；分频器当新域；门控/时钟 mux 不识别；只认 DFF 直挂链一种同步图案——握手/FIFO 全漏；词表内时序单元只有 Dff）。clk 悬空的 Dff 域标签缺席⇒不参与判定＋note 点名（如实漏报⛔ 猜域）。幂等只读。拒单：读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。",
        returns: "ok:true, path:string, domains:{name:string,root:{cell:string,port:string}|null,seqCells:number}[], crossings:{from:{cell:string,port:string,domain:string},to:{cell:string,port:string,domain:string},verdict:'unsynchronized'|'likely-synced',severity:'info',syncChainLen?:number}[], truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string",
        perm: "read",
        side_effects: "none",
        requires_approval: false,
        schema: schema_graph_cdc,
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
        description: "把 user.<name> 的 current 指针拨回 to 版（必须在 versions 表内，否则 NOT_FOUND 带在册版本表——⛔ 静默落到随便哪版）。免审批：回到的是人已在安装卡看过的那份（scriptSha256 账上有，USER_TOOLS §4.4）。指针动作零文件改动、幂等。工程级＝改写盘上 current 并把目标版换装进册（跑的即回滚版）；会话级只留当前版⇒to＝当前版＝幂等 ok、其余一律 NOT_FOUND。",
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
        description: "audit+一键写全：把自动命中且未录入的实例按「顶层同源=裸键/深层=前缀」策略落文档目录表；已录入⛔ 覆写。⚠ 桌面口径在册：扫描与 bindings.audit 同一把尺（instance_hits_full），doc 焊死工程内（这颗没有工程外面，三档⛔ 消费）。",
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
        description: "L6：与画布提示条「写全配置」同一颗内核（collectInstanceHits 现扫该文档各层未录入实例 → completeFromHits 把现解析按层目录落表；已录条目一颗不碰、值按层相对）。可带 hits（compile.auditBindings 的产出原样回喂＝精控重放；空数组＝照扫）。返回 {doc, scanned, written, truncated, unexpanded}（truncated＝预算耗尽只写了一半，回包不说谎——R196/#101；unexpanded＝还剩几颗宿主没展开）。广播 bindingsChanged 让活画布即时销账。⚠ 桌面口径在册：doc 焊死工程内（这颗没有工程外面，三档⛔ 消费）。",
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
        description: "重命名文件或目录；绑定值/`宿主::`前缀键/根表 circuits 随迁（G1）。输入经单段消毒（`../` 无法逃出工作区）。名字无效/与现名相同/目标被占用 ⇒ 报错（⛔ 静默 ok:false）。⚠ 桌面口径在册：工程外目标走权限三档（ask/auto/full＋灾难级黑名单）；工程外不跑绑定随迁（层表是工程内的账）。",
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
        description: "递归复制 `x`→`x 副本 (n)`；副本含 .djs 时自动配绑定表（缺席才建，⛔ 覆盖）。⚠ 桌面口径在册：工程外目标走权限三档（这颗非破坏＝auto 档直做）；工程外副本不落层表（工程内的账⛔ 落在工程外）；副本角色不随。",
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
        // 2026-11-04 §2.3 第二梯队 13/13（收尾颗）。实体＝compile_and_show_tool：与命令面板/编辑器标题
        // 按钮同颗执行体的桌面等价——推 SPA 开编译画布（ideOpen push → ideBus → IdeShell 换格，画布首帧
        // 自动编译）。⚠ 在册两条：① 缺 path＝BAD_ARGS 诚实拒（桌面读不到活动编辑器，via:'activeEditor'
        // 支在这具壳没有对应物，⛔ 猜一颗）；② 后缀/在场/跳目录**不预检**（正本只走 relOrBadArgs，编译错误
        // 归画布报——桌面加闸＝又造两壳两张脸）。幂等（重推覆盖）。
        id: "compile.compileAndShow",
        title: "编译并查看电路",
        description: "把一颗编译域源码（根相对 .v/.sv/.vh）编译并把电路推上画布（重推覆盖）。⚠ 桌面口径在册：path 必填——缺省＝活动编辑器那支在桌面壳没有对应物（BAD_ARGS 诚实拒）；后缀/在场不预检（编译错误归画布报，与扩展壳同脸）。",
        returns: "via:'path'",
        perm: "process",
        side_effects: "process",
        requires_approval: false,
        schema: schema_compile_and_show,
    },
];

/// 桥的宿主面（R163-C）：审批要上屏（emit）、写面要落真实现（protocol 那几颗）——
/// 两件都只有带着 AppHandle 的生产壳做得了；测试传 FakeHost（预置答案＋只量 write_text_at 真盘）。
pub trait BridgeHost {
    /// requiresApproval 的颗先问人：true＝允许，false＝拒绝/超时（fail-closed）。
    /// R224：递上去的是**事实**（`approval::facts_for`），不是句子——句子由浮卡的 `t()` 说（#143）。
    fn approval(&mut self, tool: &str, facts: &Value) -> bool;
    /// 写面五颗的实体分发（读面三颗⛔ 过这颗——handle_line 直调 root 函数）。
    /// 回包那颗 `bool`（§2.3 第二梯队）＝**这一枪的放行里有工程外卡被点过头**（outside_gate 三选一/警示卡）——
    /// 审计 verdict 归 `approved` 的唯一新增来路（扩展壳 executeTool 同判据：弹窗批过的枪账上就是 approved）；
    /// 静态卡（requiresApproval）的账照旧由那维自己说，⛔ 与这颗混。
    fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String>;
    /// 宿主隐式态读面（sys.getStatus／sys.ctxSnapshot 的 openDocs/activeSandboxDoc 正本）：
    /// 当前画布文档的根相对名（桌面单文档壳＝`AppState.open_doc` 一颗槽）。台架宿主⛔ 有窗 ⇒ 显式 None。
    fn current_doc(&self) -> Option<String>;
    /// F2（P2-1·设计稿 §4.1）：MCP 调用上屏——每枪一对 agent 事件（tool_use＝invoke／shell＝回执摘要）。
    /// 形状＝共享前端词表在册的那两颗（agentHost.ts 的 AgentEvent——⛔ 自造新词）；sessionId 恒空串
    /// （MCP 枪不属于任何聊天 session；AIPanel 的全局订阅吃得到，run 流的 sid 过滤与这条互不干扰）。
    /// 默认空＝台架宿主不背窗；生产宿主（TauriHost）覆写＝emit vvh-message。只做加法：不认识这两颗型的
    /// 老前端照 default 分支静默忽略。
    fn note_tool_event(&mut self, _event: Value) {}
}

/// `fs.writeTextFile` 的写面臂（R305／#197 从 TauriHost 抽成自由函数——失败面尺的台架宿主
/// （`FacesHost`）与生产宿主同吃这一条臂，⛔ 在台架里养出第二套拒单：NOT_FOUND／TOO_LARGE
/// 那两案量到的必须是生产那条路（root_rel_of→write_text_at→uri_form＋外层 err_code/hint_for fold）。
fn write_text_tool(root: &Path, args: &Value) -> Result<Value, String> {
    let raw = args.get("uri").and_then(|v| v.as_str()).unwrap_or("");
    let rel = root_rel_of(root, raw, "fs.writeTextFile")?;
    let content = args.get("content").and_then(|v| v.as_str()).ok_or_else(|| errf("BAD_ARGS", "fs.writeTextFile 的 content ⛔ 不是字符串"))?;
    // R301／#193：`write_text_at` 是 rpc 面 `host.writeTextFile` 那颗本体，交回的是根相对的 `path`；
    // 而 mcp 面这张牌与契约都写着 `uri`（扩展壳同面交 `uriOut`＝fsPath 斜杠形）。
    // 旧形状把 rpc 面的名字与口径原样递给 agent ⇒ 同一颗 mcp 工具在两壳两种落点话（牌⛔ 说、尺⛔ 量）。
    Ok(uri_form(root, crate::protocol::write_text_at(root, &rel, content, args.get("overwrite").and_then(|v| v.as_bool()).unwrap_or(false), "fs.writeTextFile")?))
}

/// 生产宿主：审批走 approval::request（全窗浮卡），写面调 protocol 的同一实现体。
pub struct TauriHost {
    pub app: AppHandle,
    pub root: PathBuf,
}
impl BridgeHost for TauriHost {
    fn note_tool_event(&mut self, event: Value) {
        let _ = self.app.emit("vvh-message", json!({ "vvh": "push", "op": "agent", "event": event }));
    }
    fn approval(&mut self, tool: &str, facts: &Value) -> bool {
        crate::approval::request(&self.app, tool, facts)
    }
    fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String> {
        let state: State<'_, crate::AppState> = self.app.state();
        let out = match tool {
            "fs.writeTextFile" => write_text_tool(&self.root, args).map(|v| (v, false)),
            "host.copyToSandbox" => crate::protocol::copy_to_sandbox(&self.app, &state, args.clone()).map(|v| (v, false)),
            "host.setDocBindings" => crate::protocol::set_doc_bindings(&self.app, &state, args.clone()).map(|v| (v, false)),
            "bindings.materialize" => crate::protocol::materialize_bindings(&self.app, &state, args.clone()).map(|v| (v, false)),
            "host.saveExportFile" => crate::protocol::save_export(&self.app, &state, args.clone()).map(|v| (v, false)),
            "host.importLegacyData" => crate::protocol::import_legacy(&self.app, &state, args.clone()).map(|v| (v, false)),
            "sys.exec" => run_shell(&self.root, args).map(|v| (v, false)),
            "circuits.toggle" => crate::protocol::circuits_toggle(&self.app, &state, args.clone()).map(|v| (v, false)),
            "bindings.set" => crate::protocol::bindings_set(&self.app, &state, args.clone()).map(|v| (v, false)),
            "bindings.complete" => bindings_complete_tool(&self.root, &|op| crate::protocol::desktop_push(&self.app, &state, op), args).map(|v| (v, false)),
            "compile.completeBindings" => compile_complete_bindings_tool(&self.root, &|op| crate::protocol::desktop_push(&self.app, &state, op), args).map(|v| (v, false)),
            "fs.rename" => fs_rename_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.rename", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.move" => fs_move_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.move", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.delete" => fs_delete_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| match k {
                AskKind::OutsideThree => crate::approval::request_outside(&self.app, "fs.delete", f, o, true),
                AskKind::OutsideBinary => crate::approval::request_outside(&self.app, "fs.delete", f, o, false),
                AskKind::WarnBinary => String::from(if crate::approval::request_warn(&self.app, "fs.delete", f, o) { "allow" } else { "deny" }),
            }),
            "fs.duplicateFile" => fs_duplicate_file_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.duplicateFile", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.duplicateFolder" => fs_duplicate_folder_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.duplicateFolder", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.createFile" => fs_create_file_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.createFile", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.createFolder" => fs_create_folder_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.createFolder", f, o, matches!(k, AskKind::OutsideThree))),
            "fs.import" => fs_import_tool(&self.root, args, &|op| crate::protocol::desktop_push(&self.app, &state, op), &|f, o, k| crate::approval::request_outside(&self.app, "fs.import", f, o, matches!(k, AskKind::OutsideThree))),
            "compile.compileAndShow" => {
                use tauri::Emitter;
                let mut open = |src: &str| {
                    // ideOpen push → 垫片转 window message → ideOpenDock → ideBus（⛔ 碰 IdeShell——他线在途）
                    let _ = self.app.emit("vvh-message", json!({ "vvh": "push", "op": "ideOpen", "kind": "canvas", "src": src }));
                };
                compile_and_show_tool(&self.root, args, &mut open)
            }
            other => Err(errf("NOT_REGISTERED", format!("{other}：在册而⛔ 写面分发臂（注册表与 match 分家）"))),
        };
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
        self.app.state::<crate::AppState>().open_doc.lock().unwrap().clone()
    }
}

/// agent 递的 uri＝根相对或工程内 fsPath 两形都收（扩展壳 argUri 同语义）：
/// 工程根前缀（Windows 大小写不敏感）折成根相对，其余交给 api_rel 那把闸（绝对/穿越当场拒）。
fn root_rel_of(root: &Path, raw: &str, tool: &str) -> Result<String, String> {
    let norm = raw.replace('\\', "/");
    let rootn = root.to_string_lossy().replace('\\', "/");
    let rest: &str = if norm.len() > rootn.len() && norm[..rootn.len()].eq_ignore_ascii_case(&rootn) {
        norm[rootn.len()..].trim_start_matches('/')
    } else {
        &norm
    };
    if rest.is_empty() {
        return Err(errf("BAD_ARGS", format!("{tool}：目标是工程根本身（要操作的是颗文件）")));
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
            match s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok()) {
                Some(h) => { out.push(h); i += 3; continue; }
                None => return s.to_string(),   // JS：任一 %XX 不合法＝decodeURIComponent 抛＝catch 后整串原样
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
        return Err(("BAD_ARGS".into(), errf("BAD_ARGS", format!("{tool}：uri/path 实参为空（这颗工具要一颗路径）"))));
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
    if s1.len() > 3 && s1.starts_with('/') && (s1.as_bytes()[1] as char).is_ascii_alphabetic() && s1.as_bytes()[2] == b':' && (s1.as_bytes()[3] == b'/' || s1.as_bytes()[3] == b'\\') {
        s1[1..].to_string()
    } else {
        s1
    }
}

/* ─────────────────────────────────────────────────────────────────────────────
 * §2.3 第二梯队·权限对齐批：工程外三档（ask/auto/full）的桌面**统一消费**。
 * 正本＝扩展壳 `toolRegistry.ts:339-425`（disasterDirOf／outsidePermNow／argUriScopeOf／assertNotDisaster／
 * argUriScoped）＋ executeTool 的 outsideProject 统一臂（审计 note「工程外：{path}」＋全窗 info 提示）。
 * 这颗文件是镜像而⛔ 第二份决定：档位读法（旧布尔 true→full／脏值→ask）、黑名单清单、
 * 三选一拒单文案全部逐字跟那边；消费点＝写面臂各自的第一行（与扩展壳 approvalWhen 钩同位）。
 * ───────────────────────────────────────────────────────────────────────────── */

/// 工程外权限档（词表＝扩展壳 `OutsidePerm` 同串小写化）。
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum OutsidePerm { Ask, Auto, Full }

/// 「本会话允许」会话旗＝进程级内存态（扩展壳模块级 `outsideSessionEscalated` 的同构；重启即消）。
/// P1-①（授权跨工程泄漏）修法：旗子**带根**（存规范化根串，判旗先比根）——旧形是进程级 AtomicBool，
/// 换根（同进程开第二个工程）后新根的工程外写面不弹卡直放＝A 工程的允许票漏进 B 工程。
/// 选带根⛔ 换根点清零：清零把正确性押在「找齐所有换根路径」上，将来新开一条换根路就静默漏；
/// 带根自证＝根不对旗不在，新换根路零负担。规范化与 `pipe_name_for` 同三步（\→/、去尾 /、lowercase）——
/// 同一颗根在所有键位必须折成同一颗键。
static OUTSIDE_SESSION: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

/// 根的旗键（规范化三步同 `pipe_name_for`——⛔ 第二份折法）。
fn root_session_key(root: &Path) -> String {
    root.to_string_lossy().replace('\\', "/").trim_end_matches('/').to_lowercase()
}
/// 「本会话允许」记旗（唯一写入点＝outside_gate 的 session 臂）。集形：各根各记各的（生产单根＝退化成单旗，
/// 语义不变；并行台架多根互⛔ 踩——clear 也只摘调用方自己那颗根）。
fn outside_session_mark(root: &Path) {
    let mut g = OUTSIDE_SESSION.lock().unwrap();
    let k = root_session_key(root);
    if !g.contains(&k) {
        g.push(k);
    }
}
/// 测试清场——只摘**这颗根**的旗（⛔ 生产路径不调；全局清零在并行台架里＝摘别人刚记下的旗）。
#[cfg(test)]
fn outside_session_clear_for(root: &Path) {
    OUTSIDE_SESSION.lock().unwrap().retain(|k| k != &root_session_key(root));
}
/// 判旗先比根：这颗根有没有点过「本会话允许」。
fn outside_session_for(root: &Path) -> bool {
    OUTSIDE_SESSION.lock().unwrap().contains(&root_session_key(root))
}

/// 判定唯一入口（扩展壳 `outsidePermNow` 镜像）：设置 OR 会话旗，⛔ 各处自拼第二份。
/// 每枪现读 `raw_vv_setting`（R242/#174 口径：改完设置下一枪就变脸）。
/// 旧布尔兼容：`true`→full；`false`/未设置/脏值→ask（⛔ 把旧值读成"禁止"）。
fn outside_perm_now(root: &Path) -> OutsidePerm {
    let raw = crate::protocol::raw_vv_setting(root, "mcp.allowOutsideProject");
    if matches!(&raw, Some(Value::Bool(true))) || raw.as_ref().and_then(|v| v.as_str()) == Some("full") {
        return OutsidePerm::Full;
    }
    if raw.as_ref().and_then(|v| v.as_str()) == Some("auto") || outside_session_for(root) {
        return OutsidePerm::Auto;
    }
    OutsidePerm::Ask
}

/// 灾难级目标黑名单（扩展壳 `disasterDirOf` 逐字镜像）：盘符根本身・用户主目录根本身＝只挡**等值**；
/// %SystemRoot%／Program Files(*)＝等值或**在其之下**。桌面/文档/下载等常用目录必须放行（用户原话）。⛔ 再扩。
fn disaster_dir_of(fs_path: &str) -> Option<String> {
    let norm = fs_path.replace('\\', "/").trim_end_matches('/').to_string();
    if norm.len() == 2 && norm.as_bytes()[1] == b':' && (norm.as_bytes()[0] as char).is_ascii_alphabetic() {
        return Some(format!("{norm}/（盘符根本身）"));
    }
    let lower = norm.to_lowercase();
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default().replace('\\', "/");
    let home = home.trim_end_matches('/').to_string();
    if !home.is_empty() && lower == home.to_lowercase() {
        return Some(format!("{home}（用户主目录根本身）"));
    }
    for key in ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(r0) = std::env::var(key) {
            let r = r0.replace('\\', "/").trim_end_matches('/').to_string();
            if r.is_empty() { continue; }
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
struct Scope { abs: String, outside: bool, rel: String, disaster: Option<String> }

/// 段级归一（`.` 丢、`..` 回退）——⛔ canonicalize：目标可能还不在盘上（写面的常态）。
/// 输入可以是绝对形或「根/相对」已拼好的串；盘符大写保持原样（等值比较在调用方做 ignore-case）。
fn normalize_abs_slashed(s: &str) -> String {
    let folded = s.replace('\\', "/");
    let mut out: Vec<&str> = Vec::new();
    for seg in folded.split('/') {
        match seg {
            "" | "." => { if out.is_empty() && seg.is_empty() && s.starts_with('/') { out.push(""); } }
            ".." => { out.pop(); }
            _ => out.push(seg),
        }
    }
    out.join("/")
}

/// `argUriScopeOf` 的桌面镜像：**只折分域，⛔ 执行任何闸**（档位/黑名单归 `outside_gate`——
/// 与扩展壳「钩子里只吃 ScopeOf，真拒单在 handler 的 argUriScoped」同一条分工）。
fn arg_uri_scope(root: &Path, raw: &str) -> Scope {
    let parsed = parse_uri_arg(raw);
    let rootn = root.to_string_lossy().replace('\\', "/").trim_end_matches('/').to_string();
    let drive_abs = parsed.len() > 1 && parsed.as_bytes()[1] == b':' && (parsed.as_bytes()[0] as char).is_ascii_alphabetic();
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
        (false, String::new())                     // 根本身＝工程内（调用方的臂自己拒"是目录/是根"）
    } else if cand.len() > rootn.len() && cand[..rootn.len()].eq_ignore_ascii_case(&rootn) && cand.as_bytes()[rootn.len()] == b'/' {
        (false, cand[rootn.len() + 1..].to_string())
    } else {
        (true, cand.clone())
    };
    let mut scope = Scope { disaster: if outside { disaster_dir_of(&cand) } else { None }, abs: cand, outside, rel };
    // P1-②（junction/symlink 绕过·审查线挖的）：字面分域只认字符串——根内 junction 指向根外时，
    // 删除/重命名/落笔全按「工程内」直放（⛔ 过三档）。修法（按审查线的口径）：**已在盘上**的目标
    // 做一次真实路径规范化再判——真路径逃出根 ⇒ 按工程外重折（档位/黑名单重问）；
    // 目标不在盘上（写面常态）＝保持现判据（⛔ 顺手扩拒单面）。
    // ⚠ `abs` 保留**字面路径**（臂的操作对象＝链接本体——canonical 化它会把 rename/delete 打到目标身上），
    //   只有 outside/disaster/rel 换真路径（rel 进弹卡/记账——说的是真下落）。
    //   从放行变拒的一族＝根内链接指向根外的**已存在目标**（连 rename/delete 链接本体也吃卡——保守边在册，
    //   ⛔ 分「操作碰不碰内容」＝第二份判据的开始）。
    if !scope.outside && std::path::Path::new(&scope.abs).exists() {
        if let Ok(canon) = std::fs::canonicalize(&scope.abs) {
            let canon_s = canon.to_string_lossy().replace('\\', "/");
            let canon_s = canon_s.strip_prefix("//?/").unwrap_or(&canon_s).to_string();
            let under_root = canon_s.len() > rootn.len() && canon_s[..rootn.len()].eq_ignore_ascii_case(&rootn) && canon_s.as_bytes()[rootn.len()] == b'/';
            if !canon_s.eq_ignore_ascii_case(&rootn) && !under_root {
                scope.outside = true;
                scope.disaster = disaster_dir_of(&canon_s);
                scope.rel = canon_s;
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
        "fs.import" => &[("destDir", true)],       // sources 天然在工程外＝这颗工具的语义本身（只判落点）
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
struct GatePass { scopes: Vec<(String, Scope)>, approved_by_card: bool }

impl GatePass {
    fn scope_of(&self, arg: &str) -> Option<&Scope> { self.scopes.iter().find(|(a, _)| a == arg).map(|(_, s)| s) }
    /// 工程外目标子集（审计 note／回包 outsideProject／提示通道的产者）。
    /// **只在测试里读**（生产侧闸折完臂直接用 scopes——r352 同族边界，⛔ 留生产半成品）。
    #[cfg(test)]
    fn outside(&self) -> Vec<&(String, Scope)> { self.scopes.iter().filter(|(_, s)| s.outside).collect() }
}

/// 浮卡三态（§2.3 第二梯队）：OutsideThree＝ask 档三选一授权卡；OutsideBinary＝auto 档破坏性警示卡；
/// WarnBinary＝降级警示卡（fs.delete 快照不可用支——`display` 那颗串是**原因**不是路径，浮卡句子各归各的 t()）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum AskKind { OutsideThree, OutsideBinary, WarnBinary }

/// 写面臂第一行的同一颗闸（扩展壳 approvalWhen＋argUriScoped 的桌面同位）：
/// 全内→None；有外→按档：full 直放／ask 三选一卡（session 记会话旗、permanent 写设置升 auto、其余＝拒）／
/// auto 破坏性二值警示卡、非破坏直放。`ask` 闭包＝浮卡通路（生产＝approval::request_outside；台架＝预置答案）。
/// 拒单三族文案与扩展壳逐字（灾难 BAD_ARGS／ask 拒 NOT_APPROVED／永久写失败 HANDLER_ERROR）。
fn outside_gate(root: &Path, tool: &str, args: &Value, ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<Option<GatePass>, String> {
    let targets = outside_targets_of(tool);
    if targets.is_empty() { return Ok(None); }
    let mut scopes: Vec<(String, Scope)> = Vec::new();
    for (arg, _) in targets {
        // 缺席＝没这面（createFile 的 dir 缺省＝工程根）；**空串照样折**（''＝工程根——扩展壳 argUri('') 同形，
        // fs.move 的 destDir:'' 是合法值（移到根），⛔ 把空串当缺席吞掉）。
        let Some(raw) = args.get(*arg).and_then(|v| v.as_str()) else { continue };
        let scope = arg_uri_scope(root, raw);
        // 灾难级黑名单：full 以外两档当场 BAD_ARGS——⛔ 进三选一弹窗（允许票开不到灾难级，assertNotDisaster 同判据）。
        // 指引实质并进 message（本仓 arg 拒单的既有话风；handle_line 的 hint 位归 `hint_for` 通用那颗）。
        if let Some(d) = &scope.disaster {
            if outside_perm_now(root) != OutsidePerm::Full {
                return Err(errf("BAD_ARGS", format!(
                    "[API_BAD_ARGS] {tool} 没动：{arg} 指着灾难级目标 {d}（{}）——逃生舱不开到这里；桌面/文档/下载等常用目录照常放行；要动系统目录请用操作系统自己的工具，⛔ 经过 agent（或设置页选「完全访问」full 档＝连黑名单也不拦，风险自担）", scope.rel)));
            }
        }
        scopes.push((arg.to_string(), scope));
    }
    let destructive = scopes.iter().any(|(a, s)| s.outside && targets.iter().any(|(ta, d)| ta == a && *d));
    if !scopes.iter().any(|(_, s)| s.outside) { return Ok(Some(GatePass { scopes, approved_by_card: false })); }
    // 显示串＝纯路径标点（句子归浮卡的 t()）：多目标（move）照扩展壳 `src → dest` 复合形
    let display = scopes.iter().filter(|(_, s)| s.outside).map(|(_, s)| s.rel.clone()).collect::<Vec<_>>().join(" → ");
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
        None => return reply,                       // 交不出落点＝原样交，⛔ 在这里编一颗 uri
    };
    let mut obj = match reply {
        Value::Object(o) => o,
        other => return other,
    };
    obj.remove("path");
    obj.insert("uri".to_string(), Value::String(root.join(rel).to_string_lossy().replace('\\', "/")));
    Value::Object(obj)
}

/// `fs.rename`（§2.3 第二梯队 5/13）的桌面臂：扩展壳 `renameEntry` 镜像——**同目录**改名
/// （`sanitize_single_name` 同一颗；跨目录是 fs.move 的活）＋全表层随迁（文件＝`migrate_file_ref`／
/// 目录＝`migrate_prefix`——⛔ 复用 rename_path_at 那条 RPC 臂，它只有本层表那半）＋桌面自家
/// roles 跟键（`roles_follow_rename`）。⛔ 静默顶替：落点已在＝BAD_REQUEST（G8 同判据）。
/// 工程外目标（在册分岔）：盘操作照走（闸放行后），绑定/roles 随迁**不跑**——层表是工程内的账，
/// 扩展壳那支也只盖得住根表 '../' 形引用的窄面；⛔ 假装随迁。回包 `{ok, uri}`＋工程外时 `outsideProject`。
fn fs_rename_tool(root: &Path, args: &Value, push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.rename", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.rename：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.rename 缺必填实参：uri"));
    };
    let src_abs = std::path::PathBuf::from(&scope.abs);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let clean = crate::protocol::sanitize_single_name(args.get("newName").and_then(|v| v.as_str()).unwrap_or(""));
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝两端末段都可能是目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.rename", "改", true)?;
        crate::protocol::refuse_excluded_dirs(&format!("{}/{}", crate::protocol::dir_rel_of(&scope.rel), clean), "fs.rename", "改", true)?;
    }
    if !src_abs.exists() {
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.rename 没改：{} 不在盘上", scope.rel)));
    }
    let is_dir = src_abs.is_dir();
    if clean.is_empty() || clean == name {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.rename 没执行：新名消毒后为空、与现名相同，或目标已存在——换一个名字（⛔ 覆盖已存在的文件）"));
    }
    let new_abs = format!("{}/{clean}", scope.abs.rsplit_once('/').map(|(d, _)| d).unwrap_or(""));
    let dst_abs = std::path::PathBuf::from(&new_abs);
    if dst_abs.exists() {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.rename 没执行：新名消毒后为空、与现名相同，或目标已存在——换一个名字（⛔ 覆盖已存在的文件）"));
    }
    let mut reply = json!({});
    std::fs::rename(&src_abs, &dst_abs).map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.rename 没改成：{} → {clean}（{e}）", scope.rel)))?;
    if !scope.outside {
        let dir = crate::protocol::dir_rel_of(&scope.rel);
        let new_rel = if dir.is_empty() { clean.clone() } else { format!("{dir}/{clean}") };
        if is_dir {
            crate::protocol::migrate_prefix(root, &scope.rel, Some(&new_rel))?;
        } else {
            crate::protocol::migrate_file_ref(root, &scope.rel, Some(&new_rel))?;
            crate::protocol::roles_follow_rename(root, &scope.rel, &new_rel)?;
        }
        if is_dir || crate::protocol::ext_of(&scope.rel) == "djs" || crate::protocol::ext_of(&new_rel) == "djs" { push("siblings"); }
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
fn copy_entry_rec(src: &Path, dst: &Path) -> Result<u64, String> {
    if src.is_dir() {
        let mut files: Vec<(String, u64)> = Vec::new();
        let mut dirs_seen = 0usize;
        let mut dir_list: Vec<String> = Vec::new();
        let base = src.to_string_lossy().replace('\\', "/");
        crate::protocol::walk_subtree(&base, src, 0, &mut files, &mut dirs_seen, &mut dir_list)?;
        let mut total = 0u64;
        let pre = format!("{base}/");
        // 空目录保真拷（差分台格八·空目录 copy 族定案：目录的存在本身是被拷对象——扩展壳
        // fs.duplicateFolder 连空目录一起拷；旧形只按 files 单建父链，空夹静默丢）。先序单＝父先于子。
        for d in &dir_list {
            let rest = d.strip_prefix(&pre).unwrap_or(d);
            std::fs::create_dir_all(dst.join(rest)).map_err(|e| errf("HANDLER_ERROR", format!("建子目录失败：{e}")))?;
        }
        for (rel, size) in &files {
            let rest = rel.strip_prefix(&pre).unwrap_or(rel);
            let target = dst.join(rest);
            if let Some(p) = target.parent() {
                std::fs::create_dir_all(p).map_err(|e| errf("HANDLER_ERROR", format!("建子目录失败：{e}")))?;
            }
            std::fs::copy(src.join(rest), &target).map_err(|e| errf("HANDLER_ERROR", format!("拷贝失败：{rest}（{e}）")))?;
            total += size;
        }
        Ok(total)
    } else {
        let n = std::fs::copy(src, dst).map_err(|e| errf("HANDLER_ERROR", format!("拷贝失败：{}（{e}）", src.display())))?;
        Ok(n)
    }
}

/// `fs.duplicateFile`（§2.3 第二梯队 8/13）的桌面臂：扩展壳 `duplicateFile` 镜像——同目录 `(n)` 去重拷
/// （`unique_name` 同一颗），副本角色不随（新副本默认 circuit＝roles ⛔ 跟拷）。非破坏颗：auto 档直做。
/// 工程外目标：盘拷照走（闸放行后）；层表与 roles 是工程内的账 ⇒ ⛔ 写（在册）。
fn fs_duplicate_file_tool(root: &Path, args: &Value, _push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.duplicateFile", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.duplicateFile：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.duplicateFile 缺必填实参：uri"));
    };
    let src = std::path::PathBuf::from(&scope.abs);
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝uri 可能指着目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.duplicateFile", "拷", true)?;
    }
    if !src.is_file() {
        return Err(errf(if src.exists() { "BAD_REQUEST" } else { "NOT_FOUND" },
            format!("[API_{}] fs.duplicateFile 没复制：{} {}", if src.exists() { "BAD_REQUEST" } else { "NOT_FOUND" }, scope.rel,
                if src.exists() { "是目录——文件夹的副本归 fs.duplicateFolder" } else { "不在盘上" })));
    }
    let dir = src.parent().unwrap_or(root);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let final_name = crate::protocol::unique_name(dir, name);
    let copy = dir.join(&final_name);
    copy_entry_rec(&src, &copy)?;
    let copy_slash = copy.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "ok": true, "uri": copy_slash });
    if scope.outside { reply["outsideProject"] = json!(copy_slash); }
    Ok((reply, carded))
}

/// 递归探测目录下是否有沙盒域（`.djs`）成员（扩展壳 `hasDjsUnder` 镜像：深度 8 护栏挡软链环——
/// `file_type` ⛔ 跟 symlink；读不到的层＝当作没有，与扩展壳那颗 catch 同判据）。
/// 副本里**有部件才配表**（X19：只拷 Verilog 源的目录⛔ 凭空造 .verilogviz.json）。
fn has_djs_under(dir: &Path, depth: u8) -> bool {
    if depth == 0 {
        return false;
    }
    let Ok(rd) = std::fs::read_dir(dir) else { return false };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if crate::protocol::ext_of(&name) == "djs" {
            return true;
        }
        if e.file_type().map(|t| t.is_dir()).unwrap_or(false) && has_djs_under(&e.path(), depth - 1) {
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
fn fs_duplicate_folder_tool(root: &Path, args: &Value, _push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.duplicateFolder", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.duplicateFolder：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let Some(scope) = pass.scope_of("uri").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.duplicateFolder 缺必填实参：uri"));
    };
    let src = std::path::PathBuf::from(&scope.abs);
    // 跳目录闸在在场判断**前面**（同族纪律：连「在不在盘上」都⛔ 泄漏）；with_tail=true＝uri 就指着目录
    if !scope.outside {
        crate::protocol::refuse_excluded_dirs(&scope.rel, "fs.duplicateFolder", "拷", true)?;
    }
    if !src.is_dir() {
        return Err(errf(if src.exists() { "BAD_REQUEST" } else { "NOT_FOUND" },
            format!("[API_{}] fs.duplicateFolder 没复制：{} {}", if src.exists() { "BAD_REQUEST" } else { "NOT_FOUND" }, scope.rel,
                if src.exists() { "是文件——文件的副本归 fs.duplicateFile" } else { "不在盘上" })));
    }
    let dir = src.parent().unwrap_or(root);
    let name = scope.abs.rsplit('/').next().unwrap_or_default();
    let final_name = crate::protocol::unique_folder_name(dir, name);
    let copy = dir.join(&final_name);
    copy_entry_rec(&src, &copy)?;
    // 副本含 .djs ⇒ 副本层表缺席才建（仅工程内——工程外⛔ 落表，在册分岔）
    if !scope.outside && has_djs_under(&copy, 8) {
        let parent_rel = crate::protocol::dir_rel_of(&scope.rel);
        let copy_rel = if parent_rel.is_empty() { final_name.clone() } else { format!("{parent_rel}/{final_name}") };
        crate::protocol::ensure_dir_meta(root, &copy_rel)?;
    }
    let copy_slash = copy.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "ok": true, "uri": copy_slash });
    if scope.outside { reply["outsideProject"] = json!(copy_slash); }
    Ok((reply, carded))
}

/// `fs.createFile`（§2.3 第二梯队 10/13）的桌面臂：扩展壳 `createVerilogFile`／`createSandboxFile` 镜像——
/// kind=sandbox：自动补 `.djs`＋写 `{"cells":[]}`＋父目录 `ensure_dir_meta`（新电路即部件＝「目录有部件就有表」，仅工程内）
/// ＋push siblings+bindingsChanged；其余（含缺省与**枚举外值**——正本 `kind==='sandbox'` 三元同形，类型闸射程⛔ 含枚举，
/// ⛔ 在这里发明第三张脸）：自动补 `.v`＋最小可编译模板逐字（stem＝去后缀再非法字符换_、模板用其末段）＋
/// name 含 '/' ⇒ 子目录一并建（仅 verilog 支——正本沙盒支⛔ 建，镜像跟代码）。name 消毒后为空 ⇒ BAD_REQUEST
/// （正本两颗 ToolError 句镜像）；(n) 去重＝`unique_name` 同一颗（对**目标目录**判）；写走 `write_with_snapshot`
/// （工程外①直写同族）。dir 缺席＝工程根（闸跳过缺席）；dir:''＝根。回包 `{uri}`——契约脸⛔ ok 键。
fn fs_create_file_tool(root: &Path, args: &Value, push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.createFile", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.createFile：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let (dir_abs, dir_rel, dir_outside) = match pass.scope_of("dir") {
        Some(s) => (s.abs.clone(), s.rel.clone(), s.outside),
        None => (root.to_string_lossy().replace('\\', "/"), String::new(), false),   // 缺省＝工程根
    };
    let sandbox = args.get("kind").and_then(|v| v.as_str()) == Some("sandbox");
    let cleaned = crate::protocol::sanitize_single_name(args.get("name").and_then(|v| v.as_str()).unwrap_or(""));
    if cleaned.is_empty() {
        return Err(errf("BAD_REQUEST", format!("[API_BAD_REQUEST] fs.createFile(kind={}) 没执行：{}消毒后为空（只剩空格、标点或 `../`）",
            if sandbox { "sandbox" } else { "verilog" }, if sandbox { "电路名" } else { "文件名" })));
    }
    let low = cleaned.to_lowercase();
    let name = if sandbox {
        if low.ends_with(".djs") { cleaned } else { format!("{cleaned}.djs") }
    } else if low.ends_with(".v") { cleaned } else { format!("{cleaned}.v") };
    // 跳目录闸在落笔**前面**（同族纪律）；with_tail=true＝落点末段可能撞排除集名
    if !dir_outside {
        let rel_name = if dir_rel.is_empty() { name.clone() } else { format!("{dir_rel}/{name}") };
        crate::protocol::refuse_excluded_dirs(&rel_name, "fs.createFile", "建", true)?;
    }
    let dir_path = std::path::PathBuf::from(&dir_abs);
    // 2026-11-07 块一（真机 vv-perm-tiers 实锤）：目标目录不在盘上＝NOT_FOUND 如实说＋指给 fs.createFolder
    // （与 fs.move 的目标目录臂同句同码）——旧形裸落笔撞 os error 3 折 HANDLER_ERROR＝R187 那族
    // 「调用方的路径笔误⛔ 让 HANDLER_ERROR 顶缸」。扩展壳 toolsFs 同臂同句（成对尺钉）。
    if !dir_path.is_dir() {
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.createFile 没建：目标目录 {} 不在盘上（建夹是 fs.createFolder 的活）",
            if dir_rel.is_empty() { dir_abs.clone() } else { dir_rel.clone() })));
    }
    if !sandbox {
        if let Some((parent, _)) = name.rsplit_once('/') {
            std::fs::create_dir_all(dir_path.join(parent))
                .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.createFile 没建成：子目录 {parent} 建不起来（{e}）")))?;
        }
    }
    let final_name = crate::protocol::unique_name(&dir_path, &name);
    let target = dir_path.join(&final_name);
    let bytes: Vec<u8> = if sandbox {
        br#"{"cells":[]}"#.to_vec()
    } else {
        // 模板逐字镜像（stem 取**name**（去重前）去后缀、非法字符换_ 后的末段——正本就是这颗，⛔ 换成去重后的名）
        let lown = name.to_lowercase();
        let no_ext = if lown.ends_with(".v") { &name[..name.len() - 2] } else { &name };
        let stem = no_ext.replace(['\\', '/', ':', '*', '?', '"', '<', '>', '|'], "_");
        let leaf = stem.rsplit('/').next().unwrap_or(&stem);
        format!("module {leaf} (\n    // input  a,\n    // output y\n);\n\nendmodule\n").into_bytes()
    };
    crate::snapshots::write_with_snapshot(root, &target, &bytes)
        .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.createFile 没建成：{}（{e}）", target.to_string_lossy().replace('\\', "/"))))?;
    if sandbox && !dir_outside {
        let target_rel = if dir_rel.is_empty() { final_name.clone() } else { format!("{dir_rel}/{final_name}") };
        crate::protocol::ensure_dir_meta(root, &crate::protocol::dir_rel_of(&target_rel))?;
        push("siblings");
        push("bindingsChanged");
    }
    let uri = target.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "uri": uri });
    if dir_outside { reply["outsideProject"] = json!(uri); }
    Ok((reply, carded))
}

/// `fs.createFolder`（§2.3 第二梯队 11/13）的桌面臂：扩展壳 `createFolder` 镜像——段级消毒
/// （`..`/`.`/空段摘走、段首尾空白 trim、非法字符换_＝`sanitize_folder_name` 同一颗；⑦ 起与正本同口径）＋
/// `create_dir_all` 幂等递归建（已在＝no-op 成功，与正本 createDirectory 同下落）。消毒后为空 ⇒ BAD_REQUEST（正本 ToolError 句镜像）；
/// 文件占名 ⇒ HANDLER_ERROR（create_dir_all 的原话折进，⛔ 发明第二码）。dir 缺席＝工程根；dir:''＝根。
/// 回包 `{uri}`——契约脸⛔ ok 键。
fn fs_create_folder_tool(root: &Path, args: &Value, _push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.createFolder", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.createFolder：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let (dir_abs, dir_rel, dir_outside) = match pass.scope_of("dir") {
        Some(s) => (s.abs.clone(), s.rel.clone(), s.outside),
        None => (root.to_string_lossy().replace('\\', "/"), String::new(), false),   // 缺省＝工程根
    };
    let cleaned = crate::protocol::sanitize_folder_name(args.get("name").and_then(|v| v.as_str()).unwrap_or(""));
    if cleaned.is_empty() {
        return Err(errf("BAD_REQUEST", "[API_BAD_REQUEST] fs.createFolder 没执行：文件夹名消毒后为空（每段都是空格、点或非法字符）"));
    }
    // 跳目录闸在落笔**前面**（同族纪律）；with_tail=true＝建的就是目录
    if !dir_outside {
        let rel_name = if dir_rel.is_empty() { cleaned.clone() } else { format!("{dir_rel}/{cleaned}") };
        crate::protocol::refuse_excluded_dirs(&rel_name, "fs.createFolder", "建", true)?;
    }
    let target = std::path::PathBuf::from(&dir_abs).join(&cleaned);
    std::fs::create_dir_all(&target)
        .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.createFolder 没建成：{}（{e}）", target.to_string_lossy().replace('\\', "/"))))?;
    let uri = target.to_string_lossy().replace('\\', "/");
    let mut reply = json!({ "uri": uri });
    if dir_outside { reply["outsideProject"] = json!(uri); }
    Ok((reply, carded))
}

/// `fs.import`（§2.3 第二梯队 12/13）的桌面臂：扩展壳 `importFromUris` 镜像——**只判 destDir**
/// （破坏性＝auto 档也逐枪点头；sources 天然在工程外＝这颗的语义本身，⛔ 过闸）＋跳目录闸在落笔前
/// （⑧ 两壳同批补：destDir 工程内撞排除集＝BAD_REQUEST 一颗不拷——拷进扫描盲区＝幽灵档）；域过滤缺省 v/sv/djs
/// （exts 数组形收货——csv 容错支与正本同代码同死：类型闸只放 array，那支永远走不到）；逐颗源
/// basename 取后缀小写判域、(n) 去重（unique_name 同一颗）、copy_entry_rec 拷（目录源＝递归，在册窄面）；
/// written 工程内＝根相对、外＝绝对斜杠；.djs 落点父目录 ensure_dir_meta（**仅工程内**＝工程内的账）；
/// written 非空 ⇒ push bindingsChanged（正本不域分的广播，镜像跟代码）。destDir/源不在盘上＝拷失败折
/// HANDLER_ERROR（⛔ 发明 NOT_FOUND——正本没有在场预检）。
fn fs_import_tool(root: &Path, args: &Value, push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.import", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.import：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let Some(dscope) = pass.scope_of("destDir").cloned() else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.import 缺必填实参：destDir"));
    };
    // 跳目录闸在落笔**前面**（台账移交⑧ 两壳同批补；扩展壳 toolsFs fs.import 同臂）——
    // 拷进排除集目录＝写进扫描盲区（档在盘上而读面全看不见＝幽灵档）。with_tail=true＝落点本身就是目录。
    if !dscope.outside {
        crate::protocol::refuse_excluded_dirs(&dscope.rel, "fs.import", "导入", true)?;
    }
    let allowed: Vec<String> = match args.get("exts") {
        Some(Value::Array(a)) => a.iter().filter_map(|v| v.as_str().map(|s| s.to_string())).collect(),
        Some(Value::String(s)) => s.split(',').map(|x| x.trim().to_string()).collect(),   // csv 容错支（闸后死路，与正本同形留档）
        _ => vec!["v".to_string(), "sv".to_string(), "djs".to_string()],
    };
    let dir_path = std::path::PathBuf::from(&dscope.abs);
    let mut written: Vec<String> = Vec::new();
    let mut skipped: u64 = 0;
    let mut meta_dirs: Vec<String> = Vec::new();
    let empty: Vec<Value> = Vec::new();
    let sources = args.get("sources").and_then(|v| v.as_array()).unwrap_or(&empty);
    for s in sources {
        let raw = s.as_str().unwrap_or("");
        let src_abs = arg_uri_scope(root, raw).abs;   // 只分域取绝对形——sources ⛔ 过闸（天然在外＝语义本身）
        let base = src_abs.split('/').filter(|seg| !seg.is_empty()).last().unwrap_or("imported.v").to_string();
        let ext = base.rfind('.').map(|i| base[i + 1..].to_lowercase()).unwrap_or_default();
        if !allowed.iter().any(|a| a == &ext) {
            skipped += 1;
            continue;
        }
        let final_name = crate::protocol::unique_name(&dir_path, &base);
        let dest = dir_path.join(&final_name);
        copy_entry_rec(std::path::Path::new(&src_abs), &dest)?;
        if dscope.outside {
            written.push(dest.to_string_lossy().replace('\\', "/"));
        } else {
            let rel = if dscope.rel.is_empty() { final_name.clone() } else { format!("{}/{}", dscope.rel, final_name) };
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
            crate::protocol::ensure_dir_meta(root, &d)?;   // 目录有部件就有表（缺席才建）
        }
    }
    if !written.is_empty() {
        push("bindingsChanged");
    }
    let mut reply = json!({ "written": written, "skipped": skipped });
    if dscope.outside {
        reply["outsideProject"] = json!(dscope.rel);   // outsideMark(s) 无产物 at → 被判定的落点串（工程外 scope 的 rel＝绝对斜杠）
    }
    Ok((reply, carded))
}

/// `compile.compileAndShow`（§2.3 第二梯队 13/13）的桌面臂：扩展壳正本只走 `relOrBadArgs`——
/// **形状闸归 api_rel 同一颗**（缺/绝对/盘符/`..` 穿越 ⇒ BAD_ARGS 逐字同判）；后缀/在场/跳目录
/// **不预检**（编译错误归画布报，两壳同脸）。缺 path＝BAD_ARGS 诚实拒：桌面壳读不到活动编辑器
/// （via:'activeEditor' 支在这具壳没有对应物），⛔ 拿当前文档槽猜一颗（current_doc 是画布文档⛔ 是
/// "活动文本编辑器"）。效应只有一发 `open`——生产＝emit ideOpen push（前端 ideOpenDock → ideBus 换格，
/// 画布首帧自动编译）；台架＝记录器。幂等（重推覆盖）。
fn compile_and_show_tool(root: &Path, args: &Value, open: &mut dyn FnMut(&str)) -> Result<(Value, bool), String> {
    let Some(raw) = args.get("path") else {
        return Err(errf("BAD_ARGS",
            "[API_BAD_ARGS] compile.compileAndShow 缺 path：桌面壳读不到活动编辑器（via:'activeEditor' 支在这具壳没有对应物）——显式给根相对的编译域源档，如 \"top.v\"；要编译画布当前文档直接点画布工具条"));
    };
    let rel = crate::protocol::api_rel(raw.as_str().unwrap_or(""))?;
    let _ = root;   // 效应不碰盘（画布自取源编译）——根只参与签名同族形状
    open(&rel);
    Ok((json!({ "via": "path" }), false))
}

/// `fs.delete`（§2.3 第二梯队 7/13）的桌面臂。正本＝扩展壳 deleteEntry＋approvalWhen 的降级预检：
/// 工程内＝先快照后删（留版失败→降级卡→点头才无网删——桌面 RPC 那颗 delete_path_at 是「留版失败整颗拒删」，
/// 那是 UI 线的更严口径，这颗跟契约脸 `{snapshot, snapshotDegraded?}`）；工程外＝三档闸收（快照网只兜工程内——
/// 那颗⛔ 是这颗工程的账，snapshots.rs①在册）。随迁：文件 migrate_file_ref(→None)／目录 migrate_prefix(→None)
/// ＋桌面自家 roles_forget（孤儿角色条目随清）。
/// ⚠ 在册分岔两处：桌面**永久删**（Rust 无回收站 API——快照网就是回退网）；工程外目标⛔ 留版（同上①）。
fn fs_delete_tool(root: &Path, args: &Value, push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.delete", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.delete：闸没收也没放（outside_targets_of 名册与闸分家）"));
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
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.delete 没删：{} 不在盘上", scope.rel)));
    }
    let is_dir = target.is_dir();
    // 降级预检（工程内才查——快照网只兜工程内）：目录树读不全／成员颗数超帽。
    // ⚠ 桌面网**没有**单颗字节帽（snapshots.rs 一族从不按字节拒——write_with_snapshot 同）⇒ 大文件照留版，
    //    ⛔ 学扩展壳那颗 2MB 预检喊降级（喊了而网其实兜得住＝假降级）。降级只在真读不动/树帽到场。
    let mut degraded: Option<String> = None;
    let mut tree: Vec<std::path::PathBuf> = Vec::new();   // 目录支：留版用的根相对名清单
    if !scope.outside {
        if is_dir {
            let mut files: Vec<(String, u64)> = Vec::new();
            let mut dirs_seen = 0usize;
            if let Err(e) = crate::protocol::walk_subtree(&scope.rel, &target, 0, &mut files, &mut dirs_seen, &mut Vec::new()) {
                degraded = Some(format!("目录树读不全（{e}）"));
            } else if files.len() > crate::protocol::COPY_FILES_CAP {
                degraded = Some(format!("目录含 {} 颗文件超帽 {}", files.len(), crate::protocol::COPY_FILES_CAP));
            } else {
                tree = files.iter().map(|(r, _)| std::path::PathBuf::from(r)).collect();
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
            return Err(errf("NOT_APPROVED", "[API_NOT_APPROVED] fs.delete：用户未批准——快照不可用还想删，得人明着点头；⛔ 循环重试"));
        }
    }
    // 删（留版三支：工程内未降级＝留版删；降级＝卡批后**无网**删（降级那句「没有回退网兜底」必须是真的——
    //    ⛔ 喊了降级又悄悄留版＝假警示）；工程外＝直删）
    let mut snapshot = Value::Null;
    if scope.outside || degraded.is_some() {
        if is_dir { std::fs::remove_dir_all(&target) } else { std::fs::remove_file(&target) }
            .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.delete 没删成：{}（{e}）", scope.rel)))?;
    } else if is_dir {
        snapshot = crate::snapshots::delete_tree_with_snapshot(root, &target, &tree)
            .map(|seq| json!(seq))
            .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.delete 没删成：留版/删除中途失败（{e}）——盘上原样")))?;
    } else {
        snapshot = crate::snapshots::delete_with_snapshot(root, &target)
            .map(|s| match s { Some(seq) => json!(seq), None => Value::Null })
            .map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.delete 没删成：留版/删除中途失败（{e}）——盘上原样")))?;
    }
    // 随迁（工程内才跑；G1 双路＋桌面自家 roles）
    if !scope.outside {
        if is_dir {
            crate::protocol::migrate_prefix(root, &scope.rel, None)?;
        } else {
            crate::protocol::migrate_file_ref(root, &scope.rel, None)?;
            crate::protocol::roles_forget(root, &scope.rel)?;
        }
        if is_dir || crate::protocol::ext_of(&scope.rel) == "djs" { push("siblings"); }
        push("bindingsChanged");
    }
    let mut reply = json!({ "ok": true, "snapshot": snapshot });
    if let Some(why) = degraded { reply["snapshotDegraded"] = json!(why); }
    if scope.outside { reply["outsideProject"] = json!(scope.abs); }
    Ok((reply, carded2))
}

/// `fs.move`（§2.3 第二梯队 6/13）的桌面臂：扩展壳 `moveToFile` 镜像——目标目录内 `(n)` 去重
/// （`unique_name` 同一颗）、目录移进自己子树当场拒、原地移动＝no-op 直回（⛔ 白跑顺延把 `parts` 改成
/// 「parts (2)」）；随迁＝两颗都在工程内才跑（文件 migrate_file_ref＋roles 跟键／目录 migrate_prefix）。
/// 工程外目标（在册分岔与 fs.rename 同一条）：盘操作照走、随迁⛔ 跑；任一颗在外 ⇒ outsideProject 标产物。
fn fs_move_tool(root: &Path, args: &Value, push: &dyn Fn(&str), ask: &dyn Fn(&Value, &str, AskKind) -> String) -> Result<(Value, bool), String> {
    let Some(pass) = outside_gate(root, "fs.move", args, ask)? else {
        return Err(errf("HANDLER_ERROR", "fs.move：闸没收也没放（outside_targets_of 名册与闸分家）"));
    };
    let carded = pass.approved_by_card;
    let (Some(src_scope), Some(dst_scope)) = (pass.scope_of("src"), pass.scope_of("destDir")) else {
        return Err(errf("BAD_ARGS", "[API_BAD_ARGS] fs.move 缺必填实参：src/destDir"));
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
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.move 没移：{} 不在盘上", src_scope.rel)));
    }
    let dst_dir = std::path::PathBuf::from(&dst_scope.abs);
    if !dst_dir.is_dir() {
        return Err(errf("NOT_FOUND", format!("[API_NOT_FOUND] fs.move 没移：目标目录 {} 不在盘上（建夹是 fs.createFolder 的活）", dst_scope.rel)));
    }
    let is_dir = src_abs.is_dir();
    let name = src_scope.abs.rsplit('/').next().unwrap_or_default().to_string();
    // 自环拒（目录移进自己/子树）——比的是归一后的绝对形，Windows 大小写不敏感同判
    let src_low = format!("{}/", src_scope.abs.to_lowercase());
    if is_dir && (dst_scope.abs.eq_ignore_ascii_case(&src_scope.abs) || dst_scope.abs.to_lowercase().starts_with(&src_low)) {
        return Err(errf("BAD_REQUEST", format!("[API_BAD_REQUEST] fs.move 没执行：不能把目录「{name}」移动到它自己或它的子目录里")));
    }
    // 原地 no-op（⛔ 白跑 (n) 顺延）——父目录同＝回源址
    let src_parent = src_scope.abs.rsplit_once('/').map(|(d, _)| d).unwrap_or("");
    if dst_scope.abs.eq_ignore_ascii_case(src_parent) {
        push("bindingsChanged");   // 扩展壳 handler 无条件广播（原地 no-op 那支也发——同形照收）
        let mut reply = json!({ "uri": src_scope.abs });
        if src_scope.outside || dst_scope.outside { reply["outsideProject"] = json!(src_scope.abs); }
        return Ok((reply, carded));
    }
    let final_name = crate::protocol::unique_name(&dst_dir, &name);
    let target_abs = dst_dir.join(&final_name);
    std::fs::rename(&src_abs, &target_abs).map_err(|e| errf("HANDLER_ERROR", format!("[API_HANDLER_ERROR] fs.move 没移成：{} → {}（{e}）", src_scope.rel, dst_scope.rel)))?;
    let target_slash = target_abs.to_string_lossy().replace('\\', "/");
    if !src_scope.outside && !dst_scope.outside {
        let new_rel = format!("{}/{final_name}", dst_scope.rel).trim_start_matches('/').to_string();
        let new_rel = if dst_scope.rel.is_empty() { final_name.clone() } else { new_rel };
        if is_dir {
            crate::protocol::migrate_prefix(root, &src_scope.rel, Some(&new_rel))?;
        } else {
            crate::protocol::migrate_file_ref(root, &src_scope.rel, Some(&new_rel))?;
            crate::protocol::roles_follow_rename(root, &src_scope.rel, &new_rel)?;
        }
        if is_dir || crate::protocol::ext_of(&src_scope.rel) == "djs" || crate::protocol::ext_of(&new_rel) == "djs" { push("siblings"); }
        push("bindingsChanged");
    }
    let mut reply = json!({ "uri": target_slash });
    if src_scope.outside || dst_scope.outside { reply["outsideProject"] = json!(target_slash); }
    Ok((reply, carded))
}

/// `bindings.complete`（§2.3 第二梯队 3/13）的桌面臂：扩展壳那颗 handler 的组装镜像——
/// 扫描＝`instance_hits_full`（bindings.audit 同一把尺，audit 口径：已录⛔ 进 hits）；
/// 落表＝`protocol::complete_from_hits_at`（completeFromHits 镜像；零张＝零写，推送照发）。
/// 回包＝契约那颗 `{written:string[], hits:number}`（written＝根相对形状的「host::inst → file」串列）。
fn bindings_complete_tool(root: &Path, push: &dyn Fn(&str), args: &Value) -> Result<Value, String> {
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))?;
    let (hits, _unexpanded) = instance_hits_full(root, &doc_rel);
    let written = crate::protocol::complete_from_hits_at(root, push, &doc_rel, &hits)?;
    Ok(json!({ "written": written, "hits": hits.len() }))
}

/// `compile.completeBindings`（§2.3 第二梯队 4/13）的桌面臂：扩展壳 toolsDomain.ts:609 那颗的镜像——
/// 与 bindings.complete 同一组装（扫描 instance_hits_full＋落表 complete_from_hits_at），差在两颗：
/// ① 可带 `hits` 预取对（auditBindings 的产出回喂＝精控重放；**空数组＝照扫**，扩展壳 `prefetched.length` 判据同形）；
/// ② 回包带 truncated/unexpanded——`truncated` 是**布尔**（unexpanded>0 折的，R196：同名异型尺抓过 number 形），
///    `unexpanded` 才是还剩几颗没展开的那颗数。
fn compile_complete_bindings_tool(root: &Path, push: &dyn Fn(&str), args: &Value) -> Result<Value, String> {
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or(""))?;
    let prefetched: Vec<(String, String, String)> = args.get("hits").and_then(|v| v.as_array()).cloned().unwrap_or_default()
        .iter().map(|h| (
            crate::protocol::str_of(h.get("ctx").unwrap_or(&Value::Null)),
            crate::protocol::str_of(h.get("name").unwrap_or(&Value::Null)),
            crate::protocol::str_of(h.get("file").unwrap_or(&Value::Null)),
        )).collect();
    let (pairs, unexpanded) = if !prefetched.is_empty() {
        (prefetched, 0)   // 预喂＝调用方自担完整（没有"还剩几颗没展开"可说）
    } else {
        instance_hits_full(root, &doc_rel)
    };
    let written = crate::protocol::complete_from_hits_at(root, push, &doc_rel, &pairs)?.len();
    Ok(json!({ "doc": doc_rel, "scanned": pairs.len(), "written": written,
        "truncated": unexpanded > 0, "unexpanded": unexpanded }))
}

/// `bindings.get`（mcp 面）的回包＝牌与契约那颗 `{ bindings: … }`。
/// R301／#193：旧形交的是**裸图**（把 `bindings_chain` 的 map 直接当回包），而牌与契约都写 `bindings:Record<string,string>`
/// ＝R198 当年只把牌从 `bindings:object` 改细、⛔ 把回包一起改细（名册 413「改了话而⛔ 改那件事」）。
fn bindings_get_json(root: &Path, args: &Value) -> Value {
    let chain = crate::protocol::bindings_chain(root, args.get("doc").and_then(|v| v.as_str()).unwrap_or(""));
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
    let path = root.join(&rel);
    let meta = std::fs::metadata(&path).map_err(|_| {
        ("NOT_FOUND".to_string(), crate::protocol::errf("NOT_FOUND", format!("「{rel}」查无此档")))
    })?;
    if meta.is_dir() {
        return Err(("BAD_ARGS".into(), crate::protocol::errf("BAD_ARGS", format!("「{rel}」是目录不是文件"))));
    }
    if meta.len() > crate::protocol::SOURCE_READ_CAP_BYTES {
        return Err(("TOO_LARGE".into(), crate::protocol::errf("TOO_LARGE",
            format!("文件过大（{}B > 2MB）：⛔ 整读", meta.len()))));
    }
    let bytes = std::fs::read(&path)
        .map_err(|e| ("HANDLER_ERROR".to_string(), crate::protocol::errf("HANDLER_ERROR", format!("读 {rel} 失败：{e}"))))?;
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
fn cap_binding_table(bindings: &serde_json::Map<String, Value>) -> (serde_json::Map<String, Value>, usize, usize, usize, Option<&'static str>) {
    let byte_len = |o: &serde_json::Map<String, Value>| serde_json::to_string(&Value::Object(o.clone())).map(|s| s.len()).unwrap_or(0);
    let keys: Vec<String> = bindings.keys().cloned().collect();
    let slice = |n: usize| -> serde_json::Map<String, Value> {
        keys.iter().take(n).map(|k| (k.clone(), bindings.get(k).cloned().unwrap_or(Value::Null))).collect()
    };
    let mut take = keys.len();
    let mut cap_hit: Option<&'static str> = None;
    if byte_len(&slice(take)) > BINDING_TABLE_BYTES_CAP {
        if take > BINDING_TABLE_KEY_CAP {
            take = BINDING_TABLE_KEY_CAP;
            cap_hit = Some("keys");
        }
        while take > 1 && byte_len(&slice(take)) > BINDING_TABLE_BYTES_CAP {
            take = ((take + 1) / 2).max(1);        // Math.ceil(take/2) 的整数形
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
                if d.is_empty() { "_".to_string() } else { format!("{d}/_") }
            }
            None => "_".to_string(),
        },
    };
    let doc = crate::protocol::api_rel(&doc).map_err(|e| ("BAD_ARGS".to_string(), e))?;
    // dirChain(doc) 逆序＝根→文档目录（近层在后，与合并序同向）
    let mut chain: Vec<String> = Vec::new();
    let mut cur = crate::protocol::dir_rel_of(&doc);
    loop {
        chain.push(cur.clone());
        if cur.is_empty() { break; }
        cur = match cur.rfind('/') { Some(i) => cur[..i].to_string(), None => String::new() };
    }
    chain.reverse();
    let mut layers: Vec<Value> = Vec::new();
    let mut truncated = false;
    let mut dropped = 0usize;
    for dir in &chain {
        let label = if dir.is_empty() { "/".to_string() } else { dir.clone() };
        let path = crate::protocol::meta_path(dir);
        let Some(meta) = crate::protocol::meta_table_at(root, dir) else {
            layers.push(json!({ "dir": label, "path": path, "exists": false }));
            continue;
        };
        let bindings = meta.get("bindings").and_then(|b| b.as_object()).cloned().unwrap_or_default();
        let (kept, total, included, bytes, cap_hit) = cap_binding_table(&bindings);
        if included < total {
            truncated = true;
            dropped += total - included;
        }
        let circuits = meta.get("circuits").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        let extra_keys: Vec<String> = meta.as_object().map(|o| {
            o.keys().filter(|k| k.as_str() != "circuits" && k.as_str() != "bindings").cloned().collect()
        }).unwrap_or_default();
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
    let rel = arg_uri_rel(root, args.get("uri").and_then(|v| v.as_str()).unwrap_or(""), "compile.closure")?;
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
    let doc = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or("")).map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let inst = args.get("instance").and_then(|v| v.as_str()).unwrap_or("").to_string();
    // ① 文档可读性
    let text = match std::fs::read_to_string(root.join(&doc)) {
        Ok(t) => t,
        Err(_) => return Ok(json!({ "doc": doc, "instance": inst, "verdict": "DOC_UNREADABLE",
            "hint": format!("读不到「{doc}」：路径按根相对给；res.listProject / res.listSandbox 可列真名") })),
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
        return Ok(json!({ "doc": doc, "instance": inst, "verdict": "NO_SUCH_INSTANCE",
            "instances": declared.iter().take(50).cloned().collect::<Vec<_>>(),
            "hint": format!("解析器眼里「{doc}」没有这颗实例；先对名字（res.parseFile 可看解析原样输出）") }));
    }
    // ③ 逐层轨迹（近→远；与闭包同尺：`merged[`${doc}::${inst}`] ?? merged[inst]`）
    let mut chain: Vec<String> = Vec::new();
    let mut cur = crate::protocol::dir_rel_of(&doc);
    loop {
        chain.push(cur.clone());
        if cur.is_empty() { break; }
        cur = match cur.rfind('/') { Some(i) => cur[..i].to_string(), None => String::new() };
    }
    let merged_key = format!("{doc}::{inst}");
    let mut tried: Vec<Value> = Vec::new();
    let mut hit: Option<Value> = None;
    let mut hit_folded = String::new();
    for dir in &chain {
        let layer = if dir.is_empty() { "/" } else { dir.as_str() };
        let Some(meta) = crate::protocol::meta_table_at(root, dir) else {
            tried.push(json!({ "layer": layer, "key": merged_key, "keyKind": "prefix", "hit": false }));
            tried.push(json!({ "layer": layer, "key": inst, "keyKind": "bare", "hit": false }));
            continue;
        };
        let bindings = meta.get("bindings").and_then(|b| b.as_object()).cloned().unwrap_or_default();
        for (k, v) in &bindings {
            let Some(at) = k.rfind("::") else { continue };
            if &k[at + 2..] != inst { continue }
            let folded_key = format!("{}{}", crate::protocol::resolve_layer_value(dir, &crate::protocol::normalize_part_name(&k[..at])), &k[at..]);
            let is_hit = folded_key == merged_key;
            let mut row = json!({ "layer": layer, "key": k, "keyKind": "prefix", "hit": is_hit });
            if folded_key != *k { row.as_object_mut().unwrap().insert("foldedKey".to_string(), json!(folded_key)); }
            tried.push(row);
            if is_hit && hit.is_none() {
                let raw = crate::protocol::str_of(v);
                hit_folded = crate::protocol::resolve_layer_value(dir, &crate::protocol::normalize_part_name(&raw));
                hit = Some(json!({ "layer": layer, "key": k, "keyKind": "prefix", "raw": raw, "folded": hit_folded.clone() }));
            }
        }
    }
    if hit.is_none() {
        for dir in &chain {
            let layer = if dir.is_empty() { "/" } else { dir.as_str() };
            let meta = crate::protocol::meta_table_at(root, dir);
            let bare = meta.as_ref().and_then(|m| m.get("bindings")).and_then(|b| b.as_object()).cloned().unwrap_or_default();
            let has = bare.get(&inst).map(|v| !crate::protocol::str_of(v).is_empty()).unwrap_or(false);
            tried.push(json!({ "layer": layer, "key": inst, "keyKind": "bare", "hit": has }));
            if has && hit.is_none() {
                let raw = crate::protocol::str_of(bare.get(&inst).unwrap());
                hit_folded = crate::protocol::resolve_layer_value(dir, &crate::protocol::normalize_part_name(&raw));
                hit = Some(json!({ "layer": layer, "key": inst, "keyKind": "bare", "raw": raw, "folded": hit_folded.clone() }));
            }
        }
    }
    if hit.is_none() {
        let doc_dir = crate::protocol::dir_rel_of(&doc);
        let cell = if doc.contains('/') { inst.clone() } else { format!("{}::{}", doc.rsplit('/').next().unwrap_or(&doc), inst) };
        return Ok(json!({ "doc": doc, "instance": inst, "verdict": "BINDING_MISSING", "tried": tried,
            "hint": format!("未录入绑定。写一颗：bindings.set {{ dir:\"{doc_dir}\", celltype:\"{cell}\", part:\"<定义文件根相对>\" }}（R152：⛔ 同名兜底，必须显式）") }));
    }
    // ④ 终点检查（与 closureOf 同款分岔）
    let v = hit_folded.clone();
    let mut base = json!({ "doc": doc, "instance": inst, "hit": hit.unwrap(), "tried": tried });
    let v_ext = v.rsplit('.').next().unwrap_or("").to_lowercase();
    if ["v", "sv", "vh"].contains(&v_ext.as_str()) {
        match std::fs::read_to_string(root.join(&v)) {
            Err(_) => {
                base.as_object_mut().unwrap().insert("verdict".into(), json!("BINDING_UNRESOLVED_RECORD"));
                base.as_object_mut().unwrap().insert("hint".into(), json!(format!("记录指向的「{v}」不存在——bindings.set 改值或把文件放回")));
            }
            Ok(t2) => {
                let mods = crate::protocol::parse_verilog_modules(&t2);
                if !mods.contains(&inst) {
                    let defs4 = {
                        let j = mods.iter().take(4).cloned().collect::<Vec<_>>().join("、");
                        if j.is_empty() { "无".to_string() } else { j }
                    };
                    base.as_object_mut().unwrap().insert("verdict".into(), json!("BINDING_UNRESOLVED_RECORD"));
                    let defs8: Vec<String> = mods.iter().take(8).cloned().collect();
                    base.as_object_mut().unwrap().insert("defines".into(), json!(defs8));
                    base.as_object_mut().unwrap().insert("hint".into(), json!(format!(
                        "「{v}」里没有模块 {inst}（它定义的是：{defs4}）——改绑定值或补模块")));
                } else {
                    base.as_object_mut().unwrap().insert("verdict".into(), json!("resolved"));
                    base.as_object_mut().unwrap().insert("via".into(), json!("recorded"));
                    base.as_object_mut().unwrap().insert("file".into(), json!(v));
                }
            }
        }
        return Ok(base);
    }
    if ["djs", "gate"].contains(&v_ext.as_str()) {
        match std::fs::read_to_string(root.join(&v)).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
            None => {
                base.as_object_mut().unwrap().insert("verdict".into(), json!("UNRESOLVED_REF"));
                base.as_object_mut().unwrap().insert("hint".into(), json!(format!("部件「{v}」不存在或不是合法电路 json——bindings.set 改值")));
            }
            Some(parsed) => {
                let cells = parsed.get("cells").and_then(|c| c.as_array()).map(|a| a.len() as i64).unwrap_or(-1);
                let circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
                    .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
                    .unwrap_or_default().iter().map(|x| crate::protocol::str_of(x)).collect();
                let role = if circuits.iter().any(|c| *c == v) { "circuit" } else { "part" };
                base.as_object_mut().unwrap().insert("verdict".into(), json!("resolved"));
                base.as_object_mut().unwrap().insert("via".into(), json!("recorded"));
                base.as_object_mut().unwrap().insert("file".into(), json!(v));
                base.as_object_mut().unwrap().insert("cells".into(), json!(cells));
                base.as_object_mut().unwrap().insert("role".into(), json!(role));
                if role == "circuit" {
                    base.as_object_mut().unwrap().insert("warn".into(), json!("绑到了一份在 circuits 名单里的电路（名单=显式取消部件）——多数时候这不是本意"));
                }
            }
        }
        return Ok(base);
    }
    base.as_object_mut().unwrap().insert("verdict".into(), json!("SCHEMA_INVALID"));
    base.as_object_mut().unwrap().insert("hint".into(), json!(format!("绑定值「{v}」不支持：只认 .v/.sv/.vh 定义或 .djs/.gate 部件")));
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
            .unwrap_or_default().iter().map(|x| crate::protocol::str_of(x)).collect();
        // 打分复刻 gateSystem 口径：同目录 part→0→同目录1→根 part2→根3→其他；同级 localeCompare（ASCII＝字节序）
        let resolve = |scope: &str, inst: &str| -> Option<String> {
            let mut cand: Vec<&String> = files.iter().filter(|f| roster_base(f) == inst).collect();
            if cand.is_empty() { return None; }
            let score = |f: &str| -> u8 {
                let d = crate::protocol::dir_rel_of(f);
                let part = !circuits.iter().any(|c| c == f);
                if d == scope { return if part { 0 } else { 1 }; }
                if d.is_empty() { return if part { 2 } else { 3 }; }
                if part { 4 } else { 5 }
            };
            cand.sort_by(|a, b| score(a).cmp(&score(b)).then_with(|| a.cmp(b)));
            Some(cand[0].clone())
        };
        let mut queue: std::collections::VecDeque<String> = [doc_rel.to_string()].into_iter().collect();
        let mut visited: std::collections::HashSet<String> = [doc_rel.to_lowercase()].into_iter().collect();
        // budget-- 的 JS 语义＝先判后减；队列剩多少＝没展开的宿主颗数
        while !queue.is_empty() && { let ok = budget > 0; budget -= 1; ok } {
            let doc = queue.pop_front().unwrap();
            let recorded = crate::protocol::bindings_chain(root, &doc);
            let cells: Vec<String> = std::fs::read_to_string(root.join(&doc)).ok()
                .and_then(|t| serde_json::from_str::<Value>(&t).ok())
                .map(|d| crate::protocol::djs_celltypes(&d))
                .unwrap_or_default();
            for inst in cells {
                let rec = recorded.get(&format!("{doc}::{inst}")).or_else(|| recorded.get(&inst));
                if rec.is_some() { continue; }                    // 审计口径：表说了算，⛔ 进 hits
                if let Some(f) = resolve(&crate::protocol::dir_rel_of(&doc), &inst) {
                    hits.push((doc.clone(), inst, f.clone()));
                    let fe = f.rsplit('.').next().unwrap_or("").to_lowercase();
                    if ["djs", "gate", "json"].contains(&fe.as_str()) && !visited.contains(&f.to_lowercase()) {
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
                if inst == job.top_module { continue; }
                let rec = recorded.get(&format!("{fname}::{inst}")).or_else(|| recorded.get(&inst));
                if rec.is_some() { continue; }                    // 该层已精控/全局已录 ⇒ ⛔ 算未配置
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
    let doc_rel = crate::protocol::api_rel(args.get("doc").and_then(|v| v.as_str()).unwrap_or("")).map_err(|e| ("BAD_ARGS".to_string(), e))?;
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
        if depth <= 0 { return; }
        let abs = if dir_rel.is_empty() { root.to_path_buf() } else { root.join(dir_rel) };
        let Ok(entries) = std::fs::read_dir(&abs) else { return };
        for e in entries.flatten() {
            // DirEntry::file_type ⛔ 跟软链 ⇒ 链目录 is_dir=false＝VS Code 侧 `type!==2` 的同义（环锚整支跳过）
            let Ok(ft) = e.file_type() else { continue };
            if !ft.is_dir() { continue; }
            let name = e.file_name().to_string_lossy().to_string();
            if name == "node_modules" || name.starts_with('.') { continue; }
            let child = if dir_rel.is_empty() { name } else { format!("{dir_rel}/{name}") };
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
    let dir_f = match args.get("dir").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        Some(s) => crate::protocol::api_rel(s).map_err(|e| ("BAD_ARGS".to_string(), e))?,
        None => String::new(),
    };
    let in_dir = |rel: &str| dir_f.is_empty() || rel == dir_f || rel.starts_with(&format!("{dir_f}/"));
    // dirRel 版谓词（根 '' 合法）：多一颗「dirF 的祖先层也算」（I1 那批用）
    let in_dir0 = |dir_rel: &str| {
        dir_f.is_empty() || dir_rel == dir_f || dir_rel.starts_with(&format!("{dir_f}/"))
            || (!dir_rel.is_empty() && dir_f.starts_with(&format!("{dir_rel}/")))
    };
    const HOST_CAP: usize = 60;
    let (vf, _) = crate::protocol::project_store_walk(root, &crate::protocol::VERILOG_EXT);
    let (df, _) = crate::protocol::project_store_walk(root, &crate::protocol::SANDBOX_EXT);
    let vfiles: Vec<String> = vf.into_iter().map(|(n, _)| n).filter(|n| in_dir(n)).collect();
    let dfiles: Vec<String> = df.into_iter().map(|(n, _)| n).filter(|n| in_dir(n)).collect();

    // ① .djs 体检（帽 300）：JSON.parse 失败与「顶层没有 cells 数组」两格（res.parseFile 同式）；
    //    引擎原生错误串（JS＝JSON.parse 文案，Rust＝serde 文案）截 160＝在册的引擎差，形状两壳同。
    let mut parse_errors: Vec<Value> = Vec::new();
    let mut djs_scanned: i64 = 0;
    for name in &dfiles {
        if { let old = djs_scanned; djs_scanned += 1; old >= 300 } { break; }
        let prob: Option<String> = match std::fs::read(root.join(name)) {
            Err(e) => Some(e.to_string().chars().take(160).collect()),
            Ok(bytes) => match serde_json::from_slice::<Value>(&bytes) {
                Err(e) => Some(e.to_string().chars().take(160).collect()),
                Ok(pj) if !pj.get("cells").map(|c| c.is_array()).unwrap_or(false) => Some("顶层没有 cells 数组".to_string()),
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
        let probe_rel = if dir_rel.is_empty() { "x".to_string() } else { format!("{dir_rel}/x") };
        if !in_dir(&probe_rel) { continue; }
        let path = crate::protocol::meta_path(dir_rel);
        let Ok(raw) = std::fs::read(root.join(&path)) else { continue };
        match serde_json::from_slice::<Value>(&raw) {
            Err(e) => malformed.push((path.clone(), format!("JSON 解析失败：{}", e.to_string().chars().take(120).collect::<String>()))),
            Ok(meta) => {
                if meta.is_null() || !(meta.is_object() || meta.is_array()) {
                    malformed.push((path.clone(), "顶层不是对象".to_string()));
                    continue;
                }
                if let Some(c) = meta.get("circuits") {
                    if !c.is_array() { malformed.push((path.clone(), "circuits 不是数组".to_string())); }
                }
                if let Some(b) = meta.get("bindings") {
                    if !b.is_object() { malformed.push((path.clone(), "bindings 不是对象".to_string())); }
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
            if !missing.contains(name) { missing.push(name.clone()); }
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
                        if mods.iter().any(|m| m == inst) { None } else {
                            let defs4 = mods.iter().take(4).cloned().collect::<Vec<_>>().join("、");
                            Some(format!("文件里没有模块「{inst}」（它定义的是：{}）", if defs4.is_empty() { "无".into() } else { defs4 }))
                        }
                    } else if ["djs", "gate"].contains(&ext.as_str()) {
                        if serde_json::from_str::<Value>(&t).is_err() { Some("部件文件 JSON 解析失败".to_string()) } else { None }
                    } else { None }   // 词表外扩展名＝不检（扩展壳同支：两颗正则都不中即放行）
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
    let probe_out: Value = match args.get("probe").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        None => Value::Null,
        Some(id) => {
            let fold = crate::gates::effective(root);
            let contract = fold.contract.clone();
            let grants = crate::gates::grants_effective(root, &contract);
            let dt = DESKTOP_TOOLS.iter().find(|d| d.id == id);
            let required: Vec<&str> = crate::gates::mcp_required(id).iter().map(|s| s.as_str()).collect();
            let props: Option<Value> = dt.and_then(|d| (d.schema)().get("properties").cloned());
            crate::gates::probe(&contract, crate::gates::grant_allows(&grants, "agent", id),
                dt.is_some(), &required, props.as_ref(), "agent", "mcp", false, id, Some(&json!({})))
        }
    };

    // ⑥ verdicts 聚合（B 码表在册，sev 三档；压栈序＝扩展壳逐句镜像，稳定排序后 error→warn→info）
    let mut verdicts: Vec<Value> = Vec::new();
    let mut info: Vec<Value> = Vec::new();
    for (path, why) in &malformed {
        verdicts.push(json!({ "id": "B2", "sev": "error", "what": "配置表坏了（整层失效）", "where": path,
            "nextTool": "(人类)在编辑器里改这份 json", "nextArgs": why }));
    }
    for pe in &parse_errors {
        verdicts.push(json!({ "id": "B3", "sev": "error", "what": ".djs 解析失败（画布会拒开）", "where": pe["path"],
            "nextTool": "res.parseFile", "nextArgs": { "path": pe["path"] } }));
    }
    for h in &hosts_out {
        let doc = h["doc"].as_str().unwrap_or("");
        let missing_len = h["missing"].as_array().map(|a| a.len()).unwrap_or(0);
        if missing_len > 0 {
            verdicts.push(json!({ "id": "B1", "sev": "error", "what": format!("{missing_len} 个子部件实例未录入绑定（R152 编译会拦）"), "where": doc,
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
    for be in closure["bindingErrors"].as_array().cloned().unwrap_or_default().into_iter().take(30) {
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
    let sev_rank = |v: &Value| match v["sev"].as_str().unwrap_or("") { "error" => 0u8, "warn" => 1, _ => 2 };
    verdicts.sort_by(|x, y| sev_rank(x).cmp(&sev_rank(y)));   // sort_by 稳定＝ES2019 Array.prototype.sort 同义
    let deep = args.get("deep").and_then(|v| v.as_bool()) == Some(true);
    let info_suppressed = if deep { 0 } else { info.len() };
    let mut all = verdicts;
    if deep { all.extend(info); }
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
            o.as_object_mut().unwrap().insert("truncated".into(), json!(true));
            o.as_object_mut().unwrap().insert("note".into(), json!(format!(
                "verdicts 按 128KB 帽截到 {n} 条（全量 {total} 条——⛔ 当全貌；deep 与 dir 分批收敛）")));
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
            if json_bytes(&assemble(&all[..mid], true)) <= 131072 { lo = mid; } else { hi = mid; }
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
/// ⚠ 这颗⛔ 2MB 读帽（契约没写＝扩展壳本就不拦；大档由回包帽收口）。
fn res_parse_file(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("path").and_then(|v| v.as_str()).unwrap_or(""))
        .map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let raw = match std::fs::read(root.join(&rel)) {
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
                        if t != "Input" && t != "Output" { continue; }
                        let net = match c.get("net") {
                            None | Some(Value::Null) => "?".to_string(),
                            Some(v) => crate::protocol::str_of(v),
                        };
                        if t == "Input" { inputs.push(net); } else { outputs.push(net); }
                    }
                }
            },
            // 引擎原生错误串截 160（JS＝JSON.parse 文案，Rust＝serde 文案）＝在册的引擎差，形状两壳同
            Err(e) => parse_error = json!(e.to_string().chars().take(160).collect::<String>()),
        }
        return Ok(cap_lists_256(json!({ "path": rel, "kind": "djs", "bytes": raw.len(), "parseError": parse_error,
            "cells": cells_len, "subcircuits": subcircuits, "inputs": inputs, "outputs": outputs })));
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
        if !inst_mods.contains(&it.module_name) { inst_mods.push(it.module_name.clone()); }
    }
    let diff_s = |a: &[String], b: &[String]| -> Vec<String> { a.iter().filter(|w| !b.contains(w)).cloned().collect() };
    let diff_t = |a: &[&str], b: &[&str]| -> Vec<String> { a.iter().filter(|w| !b.contains(w)).map(|s| s.to_string()).collect() };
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
    crate::protocol::graph_read_reply(&rel, raw.len(), &text, args.get("expand"), args.get("include"))
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_cone_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_loops_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_paths_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_drc_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_hierarchy_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    let mut out = crate::protocol::graph_impact_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
        })?;
    if let Some(ct) = out.get("targetCelltype").and_then(|v| v.as_str()).map(String::from) {
        let (files, _folders) = crate::protocol::project_store_walk(root, &crate::protocol::SANDBOX_EXT);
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
    crate::protocol::graph_timing_shape_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
    crate::protocol::graph_cdc_reply(&rel, raw.len(), &text, args)
        .map_err(|e| match e {
            crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
            crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
        })
}

// ─────────────────────── #13 P3-e：user.* 五颗的桌面臂（实体全在 user_tools.rs——校验/沙箱/落盘一处主人） ───────────────────────

/// 臂层共用：册上 id 名册（user.* 撞内置判定吃）＝DESKTOP_TOOLS 现算（⛔ 第二份名单）。pub＝main.rs 的启动装载/换根重装同吃。
pub fn desktop_tool_ids() -> Vec<String> { DESKTOP_TOOLS.iter().map(|t| t.id.to_string()).collect() }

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
        Ok(e) => Ok(json!({ "ok": true, "installed": format!("user.{}", e.name), "version": e.version, "sha256": e.sha256, "ephemeral": e.source == "session" })),
        Err(e) => Err((e.code.to_string(), e.message)),
    }
}

/// user.runTool：名册查 → params 过 manifest.inputSchema（gates::bad_type_paths＝与闸②同一把尺）→
/// graphPath 预读折图（api_rel＋.djs＋graph_read_reply——与 graph.read 同一套判序）→ 沙箱跑。
fn user_run_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let tool = args.get("tool").and_then(|v| v.as_str()).unwrap_or("");
    let entry = match user_tools::lookup_user_tool(tool) {
        Some(e) => e,
        None => return Err(("NOT_REGISTERED".into(), format!("「{tool}」不在名册——先 user.installTool 装上（进程关＝册清；工程级＝启动装回）"))),
    };
    let params = args.get("params").cloned().filter(|p| p.is_object()).unwrap_or_else(|| json!({}));
    let bad = crate::gates::bad_type_paths(&entry.manifest.get("inputSchema").cloned().unwrap_or(json!({})), &params);
    if !bad.is_empty() {
        return Err(("BAD_ARGS".into(), format!("params 不合 inputSchema：{}", bad.join(", "))));
    }
    let mut graph = Value::Null;
    let mut graph_sha256 = Value::Null;
    if let Some(gp) = args.get("graphPath").and_then(|v| v.as_str()) {
        let rel = crate::protocol::api_rel(gp).map_err(|e| ("BAD_ARGS".to_string(), e))?;
        if !rel.to_lowercase().ends_with(".djs") {
            return Ok(json!({ "ok": true, "tool": format!("user.{}", entry.name), "verdict": "BAD_EXT", "hint": "graphPath 只收 .djs" }));
        }
        let raw = match std::fs::read(root.join(&rel)) {
            Ok(b) => b,
            Err(_) => return Ok(json!({ "ok": true, "tool": format!("user.{}", entry.name), "verdict": "NOT_FOUND", "hint": format!("读不到「{rel}」") })),
        };
        graph_sha256 = json!(user_tools::sha256_hex_bytes(&raw));
        graph = crate::protocol::graph_read_reply(&rel, raw.len(), &String::from_utf8_lossy(&raw), None, None)
            .map_err(|e| match e {
                crate::protocol::GraphFail::TooLarge(m) => ("TOO_LARGE".to_string(), crate::protocol::errf("TOO_LARGE", m)),
                crate::protocol::GraphFail::BadArgs(m) => ("BAD_ARGS".to_string(), crate::protocol::errf("BAD_ARGS", m)),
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
        None => return Err(("NOT_REGISTERED".into(), format!("「{name}」不在名册——user.listTools 现读在册表"))),
    };
    let rolled = if entry.source == "project" {
        match user_tools::rollback_project_tool(root, name, to).map_err(|e| (e.code.to_string(), e.message))? {
            Some(()) => true,
            None => false,
        }
    } else {
        user_tools::rollback_session_tool(name, to).unwrap_or(false)
    };
    if !rolled {
        return Err(("NOT_FOUND".into(), format!("版本「{to}」不在 user.{} 的 versions 表（在册：{}）", entry.name, entry.versions.join("／"))));
    }
    Ok(json!({ "ok": true, "tool": format!("user.{}", entry.name), "version": to }))
}

/// user.uninstallTool：工程级＝删整目录＋摘行；会话级＝摘内存行。未装＝NOT_REGISTERED（幂等拒）。
fn user_uninstall_tool_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let name = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
    let entry = match user_tools::lookup_user_tool(name) {
        Some(e) => e,
        None => return Err(("NOT_REGISTERED".into(), format!("「{name}」不在名册——user.listTools 现读在册表"))),
    };
    if entry.source == "project" {
        user_tools::uninstall_project_tool(root, name).map_err(|e| (e.code.to_string(), e.message))?;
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
                let q = if p.is_empty() { k.clone() } else { format!("{p}.{k}") };
                if let Some(a) = v.as_array() {
                    if a.len() > 1 { out.push(q); }
                } else if v.is_object() {
                    collect_arrays(v, &q, out);
                }
            }
        }
    }
    fn arr_len(o: &Value, path: &str) -> Option<usize> {
        let mut cur = o;
        for seg in path.split('.') { cur = cur.get(seg)?; }
        cur.as_array().map(|a| a.len())
    }
    fn arr_mut<'a>(o: &'a mut Value, path: &str) -> Option<&'a mut Vec<Value>> {
        let mut cur = o;
        for seg in path.split('.') { cur = cur.get_mut(seg)?; }
        cur.as_array_mut()
    }
    const CAP: usize = 262144;
    if json_bytes(&obj) <= CAP { return obj; }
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
            if l > best_len { best_len = l; best = Some(q); }
        }
        let Some(q) = best else { break };
        let arr = arr_mut(&mut obj, &q).unwrap();
        let keep = arr.len().div_ceil(2);
        arr.truncate(keep);
        if json_bytes(&obj) <= CAP { break; }
    }
    obj
}

/// `compile.hierarchy`（mcp 面）：entry（根相对 .v）为根、depth（帽 4）全展开成平表——
/// 用的就是层次树下钻主人那一套（`trees.ts::hierInstancesOf` 的镜像：链上已有的跳过＝环守卫；
/// 绑定权威先于同名索引——2026-10-20 分岔修的那条）＋`parseVerilogInstancesWithLines` 行号。
/// 预算 500 颗＋回包 64KB 帽（二分截＋truncated/total/note 如实）。幂等只读。
fn compile_hierarchy_json(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    let rel = crate::protocol::api_rel(args.get("entry").and_then(|v| v.as_str()).unwrap_or("")).map_err(|e| ("BAD_ARGS".to_string(), e))?;
    let ext = rel.rsplit('.').next().unwrap_or("").to_lowercase();
    if !crate::protocol::VERILOG_EXT.contains(&ext.as_str()) {
        return Ok(json!({ "entry": rel, "verdict": "BAD_EXT",
            "hint": "只认 .v/.sv/.vh（与 compile.closure 同域）；.djs 的层级见 bindings.audit / res.parseFile" }));
    }
    if !root.join(&rel).is_file() {
        return Ok(json!({ "entry": rel, "verdict": "NOT_FOUND", "hint": format!("入口「{rel}」不存在——res.listProject 列真名") }));
    }
    // depth 折叠＝`Math.min(4, Math.max(1, Math.floor(Number(a.depth)) || 4))` 逐算子镜像
    //（缺省/非数字＝NaN→4；0→4；负值→max(1,·) 抬回 1；JSON 数⛔ 出 NaN，None 即"没给"）。
    let cap_d = {
        let fl = args.get("depth").and_then(|v| v.as_f64()).map(f64::floor);
        let inner = match fl { None => 4.0, Some(x) if x == 0.0 => 4.0, Some(x) => x };
        inner.max(1.0).min(4.0) as i64
    };
    let def_map = crate::protocol::scan_defs(root);
    // 行号缓存：每颗宿主文件一张 模块名→首现行（读不到＝整图 null，如实）
    let mut line_cache: std::collections::HashMap<String, Option<std::collections::HashMap<String, usize>>> = std::collections::HashMap::new();
    let mut line_of = |file_rel: &str, module: &str| -> Option<usize> {
        let m = line_cache.entry(file_rel.to_string()).or_insert_with(|| {
            std::fs::read_to_string(root.join(file_rel)).ok().map(|t| {
                let mut mm: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
                for (name, line) in crate::protocol::parse_verilog_instances_with_lines(&t) {
                    mm.entry(name).or_insert(line);        // 首现行（⛔ 覆写＝同判据 `if (!m.has) set`）
                }
                mm
            })
        });
        m.as_ref()?.get(module).copied()
    };
    // `hierInstancesOf` 镜像：链上已有的跳过（环守卫）；绑定权威先于同名索引
    // （`makeHierBindingResolver` 同判据：宿主自身目录链的表值 `${rel}::${mod}` ?? 裸键 → 定义文件）。
    let hier_instances_of = |file_rel: &str, chain: &str| -> Option<Vec<(String, Option<String>)>> {
        let seen: std::collections::HashSet<&str> = chain.split('/').filter(|s| !s.is_empty()).collect();
        let src = std::fs::read_to_string(root.join(file_rel)).ok()?;
        let ovs = crate::protocol::bindings_chain(root, file_rel);
        let mut out: Vec<(String, Option<String>)> = Vec::new();
        for module in crate::protocol::parse_verilog_instances(&src) {
            if seen.contains(module.as_str()) { continue; }
            let bound = ovs.get(&format!("{file_rel}::{module}")).or_else(|| ovs.get(&module)).map(|v| crate::protocol::str_of(v));
            let def = bound.filter(|v| !v.is_empty())
                .or_else(|| def_map.iter().find(|(m, _)| *m == module).map(|(_, f)| f.clone()));
            out.push((module, def));
        }
        Some(out)
    };
    let mut nodes: Vec<Value> = Vec::new();
    let mut budget: i64 = 500;
    let mut truncated = false;
    let mut queue: std::collections::VecDeque<(String, String, i64)> = [(rel.clone(), String::new(), 0i64)].into_iter().collect();
    while !queue.is_empty() && budget > 0 {
        let (cur_file, cur_chain, cur_depth) = queue.pop_front().unwrap();
        let Some(kids) = hier_instances_of(&cur_file, &cur_chain) else { continue };
        for (module, def) in kids {
            if budget <= 0 { truncated = true; break; }         // `budget-- <= 0`：先判后减
            budget -= 1;
            let chain = if cur_chain.is_empty() { module.clone() } else { format!("{cur_chain}/{module}") };
            nodes.push(json!({
                "chain": chain.clone(), "instance": module.clone(), "module": module,
                "defFile": def.clone(), "line": line_of(&cur_file, &module), "depth": cur_depth + 1,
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
            "note": format!("nodes 已按 64KB 帽截到 {n} 颗（total＝全量 {total}——⛔ 把截断当全貌）"),
        })
    };
    if json_bytes(&shaped(total)) > 65536 {
        let (mut lo, mut hi) = (0usize, total);
        while lo < hi - 1 {
            let mid = (lo + hi) / 2;
            if json_bytes(&shaped(mid)) <= 65536 { lo = mid; } else { hi = mid; }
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
    DESKTOP_TOOLS.iter().filter(|t| t.requires_approval).map(|t| t.id).collect()
}

/// R226／#123：发布出去的 `inputSchema` 里那颗 `required` 由**名册注入**，⛔ 每颗 schema 函数再手写一遍。
/// 旧形状＝闸吃 `DesktopTool.required`、agent 看 schema 里另一份手写的 `"required"`——同一颗工具两份真值，
/// 谁漂了都静默（#123 登记的原话是"一颗档里写两遍"）。空必填＝不带那颗键（与旧行为一致，⛔ 多一颗噪音键）。
fn published_schema(id: &str, mut s: Value) -> Value {
    let req = crate::gates::mcp_required(id);
    if !req.is_empty() {
        if let Some(o) = s.as_object_mut() {
            o.insert("required".to_string(), req.iter().map(|k| json!(k)).collect());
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

/// bridge 四键＝LISTENING／YIELDED／CONNS 三颗原子账＋pipe_name_for（pipe 只在 listening 时报＝
/// 扩展壳「门在哪只在门开着时说」同义；让位时 skipped 如实交原因）。
fn bridge_face(root: &Path) -> Value {
    let listening = bridge_listening();
    json!({
        "listening": listening,
        "pipe": if listening { json!(pipe_name_for(&root.to_string_lossy())) } else { Value::Null },
        "conns": CONNS.load(Ordering::Relaxed),
        "skipped": if !listening && YIELDED.load(Ordering::Relaxed) {
            json!("双开让位（管道已有活服务——扩展壳/另一实例在接待这个工程）")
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

/// `sys.ctxSnapshot`（mcp 面）＝牌与契约那 6 键（L2「现场是什么」——只供**看见**，写目标仍须显式实参）。
/// 桌面诚实值（名册注释在册）：activeEditor/lastTextUri/visibleTabs＝桌面壳没有文本编辑器与页签组
/// ⇒ null／[]（工具自述「全字段可 null，null 也是真话」）；compilePanel＝{open:false, lastJob:null}
/// （桌面无那颗 VS Code 面板与最近编译单内存态）；activeSandboxDoc＝current_doc 里那颗 .djs
/// （role＝根表 circuits 名单口径，与沙盒树同一把尺）；openDocs 与 sys.getStatus 同一颗产地。
fn sys_ctx_snapshot_json(root: &Path, current_doc: Option<String>) -> Value {
    let active_sandbox = current_doc
        .as_deref()
        .filter(|d| d.to_lowercase().ends_with(".djs"))
        .map(|rel| {
            let circuits: Vec<String> = crate::protocol::meta_table_at(root, "")
                .and_then(|m| m.get("circuits").and_then(|c| c.as_array()).cloned())
                .unwrap_or_default().iter().map(|x| crate::protocol::str_of(x)).collect();
            json!({
                "name": root.join(rel).to_string_lossy().replace('\\', "/"),
                "role": if circuits.iter().any(|c| c == rel) { "circuit" } else { "part" },
            })
        });
    json!({
        "activeEditor": Value::Null,
        "lastTextUri": Value::Null,
        "activeSandboxDoc": active_sandbox.unwrap_or(Value::Null),
        "compilePanel": { "open": false, "lastJob": Value::Null },
        "openDocs": open_docs_face(root, current_doc.as_deref()),
        "visibleTabs": [],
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

/// 一行请求文本 → 一行回包文本。⛔ 抛：一切异常折成 ok:false（连接要活到下一枪）。
/// 每枪都上账（含被拒——§9.5「每次调用必进账」两壳同纪）。
///
/// F2（P2-1）：**MCP 调用上屏**——外层包装：解析出 tool 名后发 `tool_use`（invoke），inner 跑完发
/// `shell`（回执摘要：ok/code/字节数/verdict）——成对同 command 串（AIPanel 的在途卡按 command 配对补结果）。
/// 闸拒枪同样成对（被拒也是 agent 干的——透明＝F2 的本意）。事件形状＝共享前端词表在册两颗（⛔ 自造）。
pub fn handle_line(root: &Path, line: &str, host: &mut dyn BridgeHost) -> String {
    // 工具名先探（信封坏＝探不到⇒照发一颗「（信封不是合法 JSON）」——透明先于判定）
    let probe: Option<Value> = serde_json::from_str(line).ok();
    let probe_tool = probe.as_ref()
        .and_then(|v| v.get("tool")).and_then(|v| v.as_str()).filter(|s| !s.is_empty())
        .map(String::from);
    let args_brief = probe.as_ref()
        .and_then(|v| v.get("args")).map(|a| serde_json::to_string(a).unwrap_or_default())
        .map(|s| if s.chars().count() > 120 { s.chars().take(120).collect::<String>() + "…" } else { s })
        .unwrap_or_default();
    let cmd_label = match &probe_tool {
        Some(t) => format!("{t} {args_brief}").trim_end().to_string(),
        None => "（信封不是合法 JSON）".to_string(),
    };
    host.note_tool_event(json!({ "sessionId": "", "type": "tool_use", "tool": "mcp", "command": cmd_label }));
    let out = handle_line_inner(root, line, host);
    // 回执摘要：ok/code/字节数（＋verdict 支点名）——⛔ 整包原文上屏（回包里可能有工程内容）
    let brief = serde_json::from_str::<Value>(&out).ok();
    let ok = brief.as_ref().and_then(|v| v.get("ok")).and_then(|v| v.as_bool()).unwrap_or(false);
    let code = brief.as_ref().and_then(|v| v.get("code")).and_then(|v| v.as_str()).unwrap_or("");
    let verdict = brief.as_ref()
        .and_then(|v| v.get("result")).and_then(|r| r.get("verdict")).and_then(|v| v.as_str())
        .map(|s| format!(" verdict={s}")).unwrap_or_default();
    let summary = format!("ok={ok}{}{} bytes={}", if code.is_empty() { String::new() } else { format!(" code={code}") }, verdict, out.len());
    let mut receipt = json!({ "sessionId": "", "type": "shell", "command": cmd_label, "exitCode": if ok { 0 } else { 1 } });
    if ok { receipt["stdout"] = json!(summary); } else {
        receipt["stderr"] = json!(format!("{summary}｜{}",
            brief.as_ref().and_then(|v| v.get("message")).and_then(|v| v.as_str()).unwrap_or("").chars().take(120).collect::<String>()));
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
            let msg = format!("[API_BAD_REQUEST] 请求不是合法 JSON（行 {}，列 {}；原文未记录）", e.line(), e.column());
            audit::log(root, "(无 tool)", crate::gates::verdict_for("BAD_REQUEST"), t0.elapsed().as_micros(), &trace, &json!({}), Some(&msg), "agent", "mcp");
            return json!({
                "id": Value::Null, "ok": false, "code": "BAD_REQUEST",
                "message": msg,
                "traceId": trace,
                "hint": "协议一行一枪：{\"id\":<任意 JSON>,\"tool\":\"<sys.listTools 的名字>\",\"args\":{…}}（≤1MB/行；mcp/mcp-server.cjs 是参考实现）"
            }).to_string();
        }
    };
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let tool = req.get("tool").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let args = req.get("args").cloned().unwrap_or(Value::Null);
    let args = if args.is_object() { args } else { json!({}) };
    if tool.is_empty() {
        let msg = "[API_BAD_REQUEST] 请求缺 tool 字段（那一枪没人知道你要打哪颗）".to_string();
        audit::log(root, "(无 tool)", crate::gates::verdict_for("BAD_REQUEST"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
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
                audit::log(root, &tool, crate::gates::verdict_for("SURFACE_DENIED"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
                return json!({ "id": id, "ok": false, "code": "SURFACE_DENIED", "message": msg, "traceId": trace,
                    "hint": crate::gates::hint_for("SURFACE_DENIED"), "detail": "surface-off" }).to_string();
            }
            // ⛔ 在这两句里写颗数／"只读"／写面下落（R200／#150：旧版逐字写着"只读 8 颗"与"写面五颗…真过浮卡"，
            // 而 8 颗里有 5 颗是写面、只有 2 颗真经浮卡——这两句会随 `mcp-server.cjs` 的报错送到 agent 的决策里）。
            let msg = format!("[API_NOT_REGISTERED] {tool}：桌面注册表没有这颗（在册名单＝sys.listTools 现读，scope=desktop-registry）");
            audit::log(root, &tool, crate::gates::verdict_for("NOT_REGISTERED"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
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
        audit::log(root, &tool, crate::gates::verdict_for("SURFACE_DENIED"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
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
        audit::log(root, &tool, crate::gates::verdict_for("NOT_GRANTED"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
        return json!({ "id": id, "ok": false, "code": "NOT_GRANTED", "message": msg, "traceId": trace,
            "hint": crate::gates::hint_for("NOT_GRANTED") }).to_string();
    }
    // 必填实参＝那份名册（R226／#123：`shared/apiRequired.json` 的 `mcp` 段，⛔ 这张表的字面串、
    // ⛔ 对外 schema 里那第二份），颗数与 id 集合由 cargo `mcp_required_roster_is_the_registry` 双向钉。
    let missing: Vec<&str> = crate::gates::mcp_required(&tool).iter().filter(|k| args.get(k.as_str()).is_none()).map(|s| s.as_str()).collect();
    if !missing.is_empty() {
        let msg = format!("[API_BAD_ARGS] {tool} 缺必填实参：{missing:?}");
        // 这颗⛔ 是"有人摇了头"：缺实参＝调用方的枪打歪，扩展壳同档落 error（R200／#137 那张表）。
        audit::log(root, &tool, crate::gates::verdict_for("BAD_ARGS"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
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
        let msg = format!("[API_BAD_ARGS] {tool} 实参类型不合：{}（schema 声明的类型对不上）", bad_types.join(", "));
        audit::log(root, &tool, crate::gates::verdict_for("BAD_ARGS"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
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
        // R252／#177 前半：T3 逐项开关——与扩展壳 toolRegistry 同位同码（关着＝没开⛔ 弹票；每枪现读，R242/#174 口径）。
        if tool == "sys.exec"
            && crate::protocol::get_config(root).get("agent").and_then(|a| a.get("allowShell")).and_then(|v| v.as_bool()) != Some(true)
        {
            let msg = errf("ALLOW_CLOSED", "[API_ALLOW_CLOSED] sys.exec：T3 开关 verilogViz.agent.allowShell 没开（默认关＝逃生舱锁着，这是有意）");
            audit::log(root, &tool, crate::gates::verdict_for("ALLOW_CLOSED"), t0.elapsed().as_micros(), &trace, &args, Some("[API_ALLOW_CLOSED] T3 开关未开（没开⛔ 弹票）"), "agent", "mcp");
            return json!({ "id": id, "ok": false, "code": "ALLOW_CLOSED", "message": msg, "traceId": trace,
                "hint": crate::gates::hint_for("ALLOW_CLOSED") }).to_string();
        }
        if needs_approval {
        let facts = crate::approval::facts_for(&tool, &args);
        if !host.approval(&tool, &facts) {
            let secs = crate::approval::APPROVAL_TIMEOUT_SECS;   // R227／#118：帽的秒数⛔ 抄进文案（正本＝approval.rs）
            let msg = format!("[API_NOT_APPROVED] {tool}：用户未批准（摇头，或 {secs}s 内没人看见——浮卡超时按拒算）");
            audit::log(root, &tool, crate::gates::verdict_for("NOT_APPROVED"), t0.elapsed().as_micros(), &trace, &args, Some(&msg), "agent", "mcp");
            return json!({ "id": id, "ok": false, "code": "NOT_APPROVED", "message": msg, "traceId": trace,
                "hint": "人没点头＝这次意图已尽，⛔ 循环重试同一颗；请人类明示后由人自己落笔，或改走有 VS Code 弹窗的那颗壳" }).to_string();
        }
    }
    // §2.3 第二梯队：写面臂回包第二颗＝"工程外卡点过头"——审计 verdict 的 approved 来路加这一颗
    // （扩展壳 executeTool 同判据：三选一/警示卡批过的枪账上就是 approved，⛔ 记成 auto 说谎）。
    let mut outside_carded = false;
    let outcome: Result<Value, (String, String)> = match tool.as_str() {
        "sys.listTools" => Ok(tools_list_json(&contract)),
        "sys.ping" => Ok(sys_ping_json(root)),
        "sys.getStatus" => Ok(sys_get_status_json(root, &contract, host.current_doc())),
        "sys.ctxSnapshot" => Ok(sys_ctx_snapshot_json(root, host.current_doc())),
        "sys.readAudit" => read_audit(root, &args),
        "sys.describeTool" => describe_tool(root, &args),
        "sys.selfCheck" => Ok(self_check(root, &args)),
        "bindings.get" => Ok(bindings_get_json(root, &args)),   // R301／#193：包成牌与契约那颗 `{bindings:…}`（旧形交裸图）
        "circuits.list" => Ok(circuits_list_json(root)),
        "res.listProject" => Ok(res_list_tree_json(root, &crate::protocol::VERILOG_EXT)),
        "res.listSandbox" => Ok(res_list_tree_json(root, &crate::protocol::SANDBOX_EXT)),
        "res.readProjectFile" => res_read_project_file(root, &args),
        "res.readBindingTables" => res_read_binding_tables(root, &args),
        "res.parseFile" => res_parse_file(root, &args),
        "graph.read" => graph_read_json(root, &args),
        "graph.cone" => graph_cone_json(root, &args),
        "graph.loops" => graph_loops_json(root, &args),
        "graph.paths" => graph_paths_json(root, &args),
        "host.getConfig" => Ok(crate::protocol::get_config(root)),
        "graph.drc" => graph_drc_json(root, &args),
        "graph.hierarchy" => graph_hierarchy_json(root, &args),
        "graph.impact" => graph_impact_json(root, &args),
        "graph.timingShape" => graph_timing_shape_json(root, &args),
        "graph.cdc" => graph_cdc_json(root, &args),
        // #13 P3-e：user.* 五颗——实体全在 user_tools.rs（与扩展壳同一套闸序）；装/卸的审批卡由上面 needs_approval 那格按契约档位自动发
        "user.installTool" => user_install_tool_json(root, &args),
        "user.runTool" => user_run_tool_json(root, &args),
        "user.listTools" => Ok(json!({ "ok": true, "tools": user_tools::list_user_tools(), "scope": "user-registry" })),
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
        "fs.writeTextFile" | "host.copyToSandbox" | "host.setDocBindings" | "host.saveExportFile" | "host.importLegacyData" | "sys.exec" | "bindings.materialize" | "circuits.toggle" | "bindings.set" | "bindings.complete" | "compile.completeBindings" | "fs.rename" | "fs.move" | "fs.delete" | "fs.duplicateFile" | "fs.duplicateFolder" | "fs.createFile" | "fs.createFolder" | "fs.import" | "compile.compileAndShow" => {
            match host.write_tool(&tool, &args) {
                Ok((v, carded)) => { outside_carded = carded; Ok(v) }
                Err(e) => Err((err_code(&e).unwrap_or("HANDLER_ERROR").to_string(), e)),
            }
        }
        _ => Err(("HANDLER_ERROR".into(), "在册而⛔ 分发臂（注册表与 match 分家）".into())),
    };
    match outcome {
        Ok(result) => {
            // #178 第一件：回退点那句跟着**成功那行**进账（谁有 `rollback` 谁说，⛔ 给别的工具凭空造一句；
            // 扩展壳同规则＝`toolRegistry` 吃 `shared/rollbackFacts.ts::rollbackNoteOf`）。
            // §2.3 权限对齐：工程外成功那行的 note 带「工程外：{path}」（扩展壳 executeTool 的 noteBits 同位同串
            // ——回包的 outsideProject 键是生产者，这里照着读；同一事实用户/账/调用方三方同见）。
            let note_bits = [
                rollback_note_of(&result),
                target_note_of(&result, root),   // 面④收口：工程内动作的受力路径也进账（⛔ 只有散列）
                result.get("outsideProject").and_then(|v| v.as_str()).map(|p| format!("工程外：{p}")),
                // #13 P3-e（E1 桌面翼）：user.* 枪的内容指纹——runTool 读 basis.scriptSha256、installTool 读 sha256
                result.get("basis").and_then(|b| b.get("scriptSha256")).and_then(|v| v.as_str()).map(|s| format!("sha256:{}", &s[..12.min(s.len())])),
                result.get("sha256").and_then(|v| v.as_str()).map(|s| format!("sha256:{}", &s[..12.min(s.len())])),
            ].into_iter().flatten().collect::<Vec<_>>();
            let note = if note_bits.is_empty() { None } else { Some(note_bits.join("；")) };
            audit::log(root, &tool, if needs_approval || outside_carded { "approved" } else { "auto" }, t0.elapsed().as_micros(), &trace, &args, note.as_deref(), "agent", "mcp");
            json!({ "id": id, "ok": true, "result": result }).to_string()
        }
        Err((code, message)) => {
            audit::log(root, &tool, crate::gates::verdict_for(&code), t0.elapsed().as_micros(), &trace, &args, Some(&message), "agent", "mcp");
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
        _ => return Err(("BAD_ARGS".into(), "sys.describeTool 缺必填实参：tool".into())),
    };
    let fold = crate::gates::effective(root);
    let contract = fold.contract.clone();
    let grants = crate::gates::grants_effective(root, &contract);
    let shell = DESKTOP_TOOLS.iter().find(|t| t.id == id);
    let required: Vec<&str> = crate::gates::mcp_required(&id).iter().map(|s| s.as_str()).collect();
    // #135：本壳那颗 schema 的 properties 也交预演（在场实参对不对声明的 type——与扩展壳同尺）。
    let properties: Option<Value> = shell.map(|t| (t.schema)().get("properties").cloned()).flatten();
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
    let surface = if surface_fallback { "mcp".to_string() } else { asked_surface.clone() };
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
    let mcp_ids: Vec<String> = contract.get("tools").and_then(|t| t.as_object())
        .map(|m| m.iter().filter(|(_, v)| v.get("surfaces").and_then(|s| s.as_array()).map(|a| a.iter().any(|x| x.as_str() == Some("mcp"))).unwrap_or(false)).map(|(k, _)| k.clone()).collect())
        .unwrap_or_default();
    let contract_mcp_off_desktop = mcp_ids.iter().filter(|id| !DESKTOP_TOOLS.iter().any(|dt| &dt.id == id)).count();
    // 账段：当日全档
    let day = crate::audit::today();
    let path = root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"));
    let raw = std::fs::read_to_string(&path).unwrap_or_default();
    let exists = std::fs::metadata(&path).is_ok();
    let mut total = 0usize;
    let mut by_verdict: serde_json::Map<String, Value> = serde_json::Map::new();
    let mut denials: Vec<Value> = Vec::new();
    for line in raw.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let Ok(l) = serde_json::from_str::<Value>(line) else { continue };
        // R184 口径：audit.roll 是记账行（扩展壳滚动标记），⛔ 混进调用统计与拒单名单
        if l.get("ref").and_then(|r| r.as_str()) == Some("audit.roll") {
            continue;
        }
        total += 1;
        let v = l.get("verdict").and_then(|v| v.as_str()).unwrap_or("(缺)");
        *by_verdict.entry(v.to_string()).or_insert(json!(0)) = json!(by_verdict.get(v).and_then(|x| x.as_u64()).unwrap_or(0) + 1);
        if v != "auto" && v != "approved" {
            let mut row = json!({ "ts": l.get("ts"), "ref": l.get("ref"), "verdict": v, "subject": l.get("subject"), "channel": l.get("channel"), "traceId": l.get("traceId") });
            // note **条件在场**（台账移交④·E12 对账）：账行带 note 才带这颗键——扩展壳 wire 上 undefined 被
            // JSON.stringify 丢掉＝键缺席；旧形恒补 null＝同一张拒单行两壳两种脸。
            if let Some(note) = l.get("note") { row["note"] = note.clone(); }
            denials.push(row);
        }
    }
    let denials: Vec<Value> = denials.split_off(denials.len().saturating_sub(5)); // 尾 5
    let mut findings: Vec<String> = Vec::new();
    for id in &registered_off_contract {
        findings.push(format!("桌面注册表有 {id} 而契约 mcp 面不开＝闸②当场拒它（注册表在说谎）"));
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
        findings.push(format!("工程 .vv/api.json 读不出来（{re}）＝这一枪按默认账走：工程写下的收窄⛔ 生效"));
    }
    if let Some(re) = &grants.read_error {
        findings.push(format!("授权档案 .vv/api.grants.json 读不出来（{re}）＝这一枪当作没有档案闸：工程写下的授权⛔ 生效"));
    }
    if !exists {
        findings.push("审计通道未开户（工程 .vv/audit/ 无当日档）＝调用不留账，事后无从查证".to_string());
    }
    // 台账移交⑤：丢账维上桌——`channel_state` 的 lost/lastError（桌面一枪一行直写，建目录／开档／写行每失败一次恰丢一行）
    // 与扩展壳 toolsDomain.ts:1502/1512 同形同判：自检不念＝"账上少了⛔ 等于没发生过"被说成没事。
    let ch = crate::audit::channel_state(root);
    let lost = ch["lost"].as_u64().unwrap_or(0);
    let last_error = ch["lastError"].clone();
    if lost > 0 {
        findings.push(format!("审计丢账 {lost} 行（最近一次：{}）＝账上少了⛔ 等于没发生过",
            last_error.as_str().unwrap_or("（原因串也没留下）")));
    }
    let verdict = if !registered_off_contract.is_empty() || !fold.rejects.is_empty() || !grants.notes.is_empty()
        || fold.read_error.is_some() || grants.read_error.is_some() || !exists || lost > 0 { "attention" } else { "ready" };
    // 可选 probe：与 sys.describeTool 同一把尺（gates::probe），⛔ 第二遍判序
    let probe_out = args.get("probe").and_then(|p| p.get("tool")).and_then(|x| x.as_str()).map(|tool| {
        let dt = DESKTOP_TOOLS.iter().find(|d| d.id == tool);
        // #135：类型那一维同判——预演与执行闸（handle_line）分家＝预演⛔ 能当证据。
        let dt_properties: Option<Value> = dt.map(|d| (d.schema)().get("properties").cloned()).flatten();
        let required: Vec<&str> = crate::gates::mcp_required(tool).iter().map(|s| s.as_str()).collect();
        crate::gates::probe(&contract,
            crate::gates::grant_allows(&grants, "agent", tool),
            dt.is_some(),
            &required,
            dt_properties.as_ref(),
            "agent", "mcp", false, tool,
            args.get("probe").and_then(|p| p.get("args")))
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
    if let Some(p) = probe_out { out.as_object_mut().expect("self_check 的回包是对象").insert("probe".to_string(), p); }
    out
}

fn read_audit(root: &Path, args: &Value) -> Result<Value, (String, String)> {
    // R200／#138：这两颗数此前只活在 `.clamp(1, 200)` 的字面量串里＝一边改数另一边不会红
    //（本档 458 行记着那句"帽 500 与契约/扩展壳的 200 分家"就是这么来的）。
    // 名字与扩展壳 `toolsDomain.ts` 的 `AUDIT_LIMIT_DEFAULT`／`AUDIT_CAP` 逐字同名，等式由 tauriMirror ①-e 钉。
    let limit = args.get("limit").and_then(|v| v.as_u64()).unwrap_or(AUDIT_LIMIT_DEFAULT).clamp(1, AUDIT_LIMIT_CAP) as usize;
    let raw_date = args.get("date").and_then(|v| v.as_str()).unwrap_or("");
    let day = if raw_date.is_empty() {
        audit::today()
    } else if raw_date.len() == 8 && raw_date.bytes().all(|b| b.is_ascii_digit()) {
        // 8 位纯数字归一成带连字符（与扩展壳同形：落盘名就是这一颗串直接拼出来的）
        format!("{}-{}-{}", &raw_date[0..4], &raw_date[4..6], &raw_date[6..8])
    } else if raw_date.len() == 10
        && raw_date.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
    {
        raw_date.to_string()
    } else {
        return Err((
            "BAD_ARGS".into(),
            errf("BAD_ARGS", format!("date 实参不合日档形状：{}；只收 YYYY-MM-DD 或 8 位纯数字（审计一日一档）", raw_date)),
        ));
    };
    let file = format!(".vv/audit/trace-{day}.jsonl");
    let path = root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"));
    let raw = match std::fs::read_to_string(&path) {
        Ok(s) => s,
        Err(_) => return Ok(json!({ "exists": false, "date": day, "total": 0, "lines": [], "file": file })),
    };
    let all: Vec<Value> = raw.lines().filter(|l| !l.trim().is_empty())
        .map(|l| serde_json::from_str(l).unwrap_or_else(|_| json!({ "raw": l }))).collect();
    let total = all.len();
    Ok(json!({ "exists": true, "date": day, "total": total, "lines": all.split_at(total.saturating_sub(limit)).1, "file": file }))
}

// ────────────────────────────── 管道服务（windows；posix＝喊真话不起）──────────────────────────────
//
//  为什么是手写 kernel32 FFI：std 的 named_pipe 在本工具链不存在（rustc 1.99 探针实锤：
//  `std::os::windows::named_pipe` 解析失败——它从未稳定，别信口头记忆）；windows-sys 0.61 虽在
//  依赖树里，但它的 typed-param 签名（PIPE_ACCESS_FLAGS 等）是编译期猜谜。手写 FFI 的每一颗
//  签名对着 MSDN 可控——与手写 SHA-1/civil_from_days 同族先例（离线⛔ 赌新依赖）。

static STARTED: AtomicBool = AtomicBool::new(false);
static LISTENING: AtomicBool = AtomicBool::new(false);
/// 双开让位账（sys.ping/getStatus 的 bridge.skipped）：serve_loop 探活命中＝管上是别人（扩展壳/另一实例），
/// 本壳让位这件事此前只有一行 stderr——桥上读数从此有据（与扩展壳 bridgeState.skipped 同族）。
static YIELDED: AtomicBool = AtomicBool::new(false);
/// 挂着几条 agent 线（serve_conn 进出各一笔；sys.ping/getStatus 的 bridge.conns 读这颗）。
static CONNS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
/// 桥的起表时刻（activation.uptimeMs 的正本）：生产＝ensure 起桥那一拍；台架直打 handle_line＝首次读数起算
/// （get_or_init 兜底＝台架没桥也交得出真话，⛔ 造假起点）。
static BRIDGE_T0: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// 桥的活体读数（sys.getStatus 那族以后可接；测试也读这颗判"起了没"）。
pub fn bridge_listening() -> bool {
    LISTENING.load(Ordering::Relaxed)
}

/// 起桥（agentRun 臂调；幂等——项目根在进程生命周期内不变＝main.rs 启动时定的）。
/// 双开让位：扩展壳已在同一根管上服务＝探活命中就不起（一个工程一根管子，agent 连谁都是同一份闸与账）。
pub fn ensure(root: PathBuf, app: AppHandle) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    BRIDGE_T0.get_or_init(std::time::Instant::now);
    if !cfg!(windows) {
        eprintln!("[vv-mcp] 桌面桥的命名管道服务⛔ 跨平台实现（posix 构建＝桥缺席，§6 点验单在册）");
        return;
    }
    std::thread::spawn(move || serve_loop(root, app));
}

/// 泛化入口（测试口）：宿主由 factory 现造——生产走 TauriHost（ensure），
/// 台架走 FakeHost（预置审批答案），⛔ 逼测试造 AppHandle（造不出来）。
/// R351：测试专用码——唯一调用方在本档 tests（windows 台架），挂 `#[cfg(test)]` 摘出生产构建的
/// dead_code 警告；非 windows 空臂随之整对摘（tests 里没有人不带 `#[cfg(windows)]` 调它）。
#[cfg(all(test, windows))]
pub(crate) fn ensure_with(root: PathBuf, factory: fn(PathBuf) -> Box<dyn BridgeHost + Send>) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    BRIDGE_T0.get_or_init(std::time::Instant::now);
    std::thread::spawn(move || serve_loop_generic(root, factory));
}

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
        fn CreateNamedPipeW(lpname: *const u16, dwopenmode: u32, dwpipemode: u32, nmaxinstances: u32, noutbuffer: u32, ninbuffer: u32, ndefaulttimeout: u32, lpsecurityattributes: *const core::ffi::c_void) -> HANDLE;
        fn ConnectNamedPipe(handle: HANDLE, overlapped: *const core::ffi::c_void) -> i32;
        fn CreateFileW(lpfilename: *const u16, desiredaccess: u32, sharemode: u32, securityattributes: *const core::ffi::c_void, creationdisposition: u32, flagsandattributes: u32, templatefile: HANDLE) -> HANDLE;
        fn ReadFile(handle: HANDLE, buffer: *mut u8, nbytes: u32, read: *mut u32, overlapped: *const core::ffi::c_void) -> i32;
        fn WriteFile(handle: HANDLE, buffer: *const u8, nbytes: u32, written: *mut u32, overlapped: *const core::ffi::c_void) -> i32;
        fn CloseHandle(handle: HANDLE) -> i32;
        fn GetLastError() -> u32;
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
        let h = unsafe { CreateFileW(w.as_ptr(), GENERIC_READ | GENERIC_WRITE, 0, ptr::null(), OPEN_EXISTING, 0, INVALID_HANDLE_VALUE) };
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
            let ok = unsafe { ReadFile(self.0, buf.as_mut_ptr(), buf.len() as u32, &mut n, ptr::null()) };
            if ok == 0 {
                return Err(io::Error::last_os_error());
            }
            Ok(n as usize)
        }
        /// 回一枪（回包＋换行一次写）。byte 流下客户端按 \n 收帧（mcp-server.cjs 的 indexOf('\n') 同形）。
        pub fn write_message(&self, data: &[u8]) -> io::Result<()> {
            let mut w: u32 = 0;
            let ok = unsafe { WriteFile(self.0, data.as_ptr(), data.len() as u32, &mut w, ptr::null()) };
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
            let h = unsafe { CreateFileW(w.as_ptr(), GENERIC_READ | GENERIC_WRITE, 0, ptr::null(), OPEN_EXISTING, 0, INVALID_HANDLE_VALUE) };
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
fn serve_loop(root: PathBuf, app: AppHandle) {
    serve_loop_generic(root, move |r| Box::new(TauriHost { app: app.clone(), root: r }));
}

#[cfg(windows)]
fn serve_loop_generic(root: PathBuf, make_host: impl Fn(PathBuf) -> Box<dyn BridgeHost + Send> + Send + 'static) {
    let pipe = pipe_name_for(&root.to_string_lossy());
    if win_pipe::probe_alive(&pipe) {
        YIELDED.store(true, Ordering::Relaxed);   // 让位上账（桥上读数 sys.ping/getStatus 的 skipped 吃这颗）
        eprintln!("[vv-mcp] 管道已有活服务（扩展壳在服务这个工程？），桌面桥让位: {pipe}");
        return;
    }
    // 双缓冲：交接当前连接**之前**先备好下一实例——管上任何时刻都有等待者。
    // mcp-server.cjs 是一连接一枪（callPipe 每发新建），背靠背两枪之间若撞上"旧实例已交、新实例未建"
    // 的空窗，客户端吃到的是 231（全忙）——它没有重试逻辑，⛔ 拿交接窗口赌运气。
    let mut next = loop {
        match win_pipe::create_instance(&pipe, (MAX_LINE + 64) as u32) {
            Ok(p) => break p,
            Err(e) => {
                eprintln!("[vv-mcp] 建管失败（1s 后重试）: {e}");
                std::thread::sleep(std::time::Duration::from_secs(1));
            }
        }
    };
    loop {
        if next.wait_connect().is_err() {
            next = loop {
                match win_pipe::create_instance(&pipe, (MAX_LINE + 64) as u32) {
                    Ok(p) => break p,
                    Err(_) => std::thread::sleep(std::time::Duration::from_millis(500)),
                }
            };
            continue;
        }
        LISTENING.store(true, Ordering::Relaxed);
        let fresh = loop {
            match win_pipe::create_instance(&pipe, (MAX_LINE + 64) as u32) {
                Ok(p) => break p,
                Err(e) => {
                    eprintln!("[vv-mcp] 预建下一实例失败（500ms 重试）: {e}");
                    std::thread::sleep(std::time::Duration::from_millis(500));
                }
            }
        };
        // 先把新实例放进 next，换出已连接的旧实例——交接完成时管上已有等待者。
        let accepted = std::mem::replace(&mut next, fresh);
        let host = make_host(root.clone());
        let rr = root.clone(); // move 闭包吞 root——每轮自己先拍一份
        std::thread::spawn(move || serve_conn(accepted, host, rr));
    }
}

#[cfg(windows)]
fn serve_conn(conn: win_pipe::Pipe, mut host: Box<dyn BridgeHost + Send>, root: PathBuf) {
    // conns 进出各一笔（sys.ping/getStatus 的 bridge.conns 正本）——三条 return 路全靠 guard 兜，⛔ 手写三处减
    struct ConnGuard;
    impl Drop for ConnGuard {
        fn drop(&mut self) { CONNS.fetch_sub(1, Ordering::Relaxed); }
    }
    CONNS.fetch_add(1, Ordering::Relaxed);
    let _guard = ConnGuard;
    // byte 流＋\n 分帧——缓冲/溢出掐线的形状与 mcpBridge.ts 的 data 回调逐句同形（那颗尺＝`take_lines`）。
    let mut buf = vec![0u8; 65536];
    let mut pending: Vec<u8> = Vec::new();
    loop {
        let n = match conn.read_message(&mut buf) {
            Ok(0) | Err(_) => return, // 客走/断流＝这实例退场（Drop 关把手；下一实例由 serve_loop 备好）
            Ok(n) => n,
        };
        let lines = match take_lines(&mut pending, &buf[..n]) {
            Some(l) => l,
            None => return, // 没有换行的巨物＝流弹，掐线（扩展壳同判）
        };
        for raw in lines {
            let line = raw.trim();
            if line.is_empty() {
                continue;
            }
            let reply = if line.len() > MAX_LINE {
                json!({ "id": Value::Null, "ok": false, "code": "BAD_REQUEST", "message": format!("单行超 {MAX_LINE}B 帽") }).to_string()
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
fn serve_loop(_root: PathBuf, _app: AppHandle) {}

// ────────────────────────────── 测试 ──────────────────────────────


/// R250／#176：T3 逃生舱执行体。三颗护栏＝超时帽 120s・cwd 钉工程根・输出头尾各 4096 字（中间点名省了多少，
/// ⛔ 悄悄掐尾＝#133 那族"被裁了没人说"）。两条读线程先抽干管道再收 status＝防大输出把 wait 挂成死锁。
/// windowsHide 同源规矩：CREATE_NO_WINDOW（cmd 黑窗⛔ 弹——agent 触的枪也炸不得用户的桌面）。
/// #178 第一件：动盘**之前**先摘一次回退点（head＋脏位），随回包交回并写进成功那行的 note——
/// 这一行只说得出"这一枪之前仓库在哪"，⛔ 还原（快照栈归 §10 另役），所以它进的是**审计账**而不是提示语。
fn run_shell(root: &Path, args: &Value) -> Result<Value, String> {
    use std::io::Read;
    let command = args.get("command").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if command.is_empty() {
        return Err(errf("BAD_ARGS", "sys.exec：command ⛔ 空（空串不跑，跑＝骗票）"));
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
    let mut child = c.spawn().map_err(|e| errf("HANDLER_ERROR", &format!("sys.exec 起进程失败：{e}")))?;
    // piped() 已设＝take 必 Some；expect 的失败面只在实现自欺时出现（那时当场响比静默好）
    let mut so = child.stdout.take().expect("sys.exec：stdout 管道不在（piped 未生效？）");
    let mut se = child.stderr.take().expect("sys.exec：stderr 管道不在（piped 未生效？）");
    let h1 = std::thread::spawn(move || { let mut s = String::new(); let _ = so.read_to_string(&mut s); s });
    let h2 = std::thread::spawn(move || { let mut s = String::new(); let _ = se.read_to_string(&mut s); s });
    let deadline = std::time::Duration::from_secs(120);
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if t0.elapsed() >= deadline { let _ = child.kill(); let _ = child.wait(); timed_out = true; break None; }
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            Err(_) => { timed_out = false; break None; }
        }
    };
    let (out, errb) = (h1.join().unwrap_or_default(), h2.join().unwrap_or_default());
    let cap = |s: String| -> (String, bool) {
        if s.chars().count() <= 8192 { return (s, false); }
        let ch: Vec<char> = s.chars().collect();
        let dropped = ch.len() - 8192;
        let head: String = ch[..4096].iter().collect();
        let tailv: String = ch[ch.len() - 4096..].iter().collect();
        (head + &format!("\n\n……（中间省略 {dropped} 字）……\n\n") + &tailv, true)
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
    let head = f.head.as_deref().filter(|s| !s.is_empty()).unwrap_or("unknown");
    let dirty = match f.dirty { Some(true) => "true", Some(false) => "false", None => "unknown" };
    let mut why = String::new();
    if let Some(w) = f.why.as_deref().filter(|s| !s.is_empty()) {
        // 账本一行＝一条记录：换行连续段压成一颗空格（TS 的 `/[\r\n]+/g` 同法），帽 60 **码点**
        //（TS 主人同一口径——按 UTF-16 单位切就得到两壳两种截法，名册 921～924 那族"单位没名字"）。
        let mut flat = String::new();
        let mut in_nl = false;
        for ch in w.chars() {
            if ch == '\r' || ch == '\n' {
                if !in_nl { flat.push(' '); in_nl = true; }
            } else { in_nl = false; flat.push(ch); }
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
    let mut so = child.stdout.take().expect("git_probe：stdout 管道不在（piped 未生效？）");
    let mut se = child.stderr.take().expect("git_probe：stderr 管道不在（piped 未生效？）");
    let h1 = std::thread::spawn(move || { let mut s = String::new(); let _ = so.read_to_string(&mut s); s });
    let h2 = std::thread::spawn(move || { let mut s = String::new(); let _ = se.read_to_string(&mut s); s });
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
    match head_p.join().unwrap_or_else(|_| Err("rev-parse 线程炸了".into())) {
        Ok(out) => {
            let sha = out.trim().to_string();
            if sha.is_empty() { whys.push("rev-parse: 空输出".into()); } else { f.head = Some(sha); }
        }
        Err(e) => whys.push(format!("rev-parse: {e}")),
    }
    match dirty_p.join().unwrap_or_else(|_| Err("status 线程炸了".into())) {
        Ok(out) => f.dirty = Some(!out.trim().is_empty()),
        Err(e) => whys.push(format!("status: {e}")),
    }
    f.why = if whys.is_empty() { None } else { Some(whys.join(" | ")) };
    f
}

/// 回包里带了 `rollback` 才说这句话（⛔ 给别的工具凭空造一句）；形状不合交给渲染器的 unknown——
/// "这一枪没记回退点"本身就是要看得见的事实（TS 同名那颗 `rollbackNoteOf` 同规则）。
fn rollback_note_of(v: &Value) -> Option<String> {
    let raw = v.get("rollback")?;
    if !raw.is_object() { return None; }
    Some(render_rollback(&RollbackFacts {
        head: raw.get("head").and_then(|s| s.as_str()).filter(|s| !s.is_empty()).map(|s| s.to_string()),
        dirty: raw.get("dirty").and_then(|d| d.as_bool()),
        why: raw.get("why").and_then(|w| w.as_str()).map(|s| s.to_string()),
    }))
}

/// `targetNoteOf`（shared/rollbackFacts.ts 2026-11-05 面④收口）的桌面镜像：受力路径进账。
/// 边界同一颗：只吃回包的 `uri`／`written`（声明过的路径键）——args 的原值（content/base64/command）
/// 永⛔ 入账（R218）；没产物的回包交 None（⛔ 凭空造）。工程内＝根相对（大小写钝感咬前缀），外＝绝对形。
fn target_note_of(v: &Value, root: &Path) -> Option<String> {
    let mut paths: Vec<String> = Vec::new();
    if let Some(u) = v.get("uri").and_then(|x| x.as_str()) {
        if !u.is_empty() { paths.push(u.to_string()); }
    }
    if let Some(arr) = v.get("written").and_then(|x| x.as_array()) {
        for w in arr {
            if let Some(s) = w.as_str() {
                if !s.is_empty() { paths.push(s.to_string()); }
            }
        }
    }
    if paths.is_empty() { return None; }
    let rootn = root.to_string_lossy().replace('\\', "/").trim_end_matches('/').to_string();
    let rel = |p: &str| -> String {
        let n = p.replace('\\', "/");
        let pre = format!("{rootn}/");
        if !rootn.is_empty() && n.len() > pre.len() && n[..pre.len()].eq_ignore_ascii_case(&pre) {
            return n[pre.len()..].to_string();
        }
        n
    };
    Some(format!("目标：{}", paths.iter().map(|p| rel(p)).collect::<Vec<_>>().join("；")))
}
#[cfg(test)]
mod tests {
    use super::*;

    /// 契约 mcp 面 − 桌面名册的**豁免集**（桌面⛔ 实现的两颗）：只有差集尺吃这一份。fs.appendTextFile／res.searchProject＝
    /// 扩展壳独有（历史豁免：连必填／类型名册键都没进——它们的实参闸吃扩展壳注册表 schema 自身的 required，⛔ 名册驱动）。
    /// 2026-11-07 #13 P3-e：user.* 五颗**已上桌**（rquickjs 沙箱＋.vv/tools 落盘，两壳同臂）——从豁免集销账。
    const DESKTOP_MCP_EXEMPT: [&str; 2] = ["fs.appendTextFile", "res.searchProject"];

    /// R238／#170：分帧那一拍按**字节**攒。旧形每读一块就 `from_utf8_lossy` 拼进 `pending`——
    /// 一颗中文（3 字节）被两块管道写切开时两边各得一个 U+FFFD＝agent 交上来的中文正文被**静默改坏**，
    /// 而这一枪照执行、照记 `approved`。切点逐颗试（⛔ 只挑一颗顺眼的＝侥幸命中，名册 804 那一族）。
    #[test]
    fn a_multibyte_char_split_across_reads_survives_framing() {
        let body = r#"{"id":1,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"电源.v"}}"#;
        let mut msg = body.as_bytes().to_vec();
        msg.push(b'\n');
        // 电＝E7 94 B5：三个内部切点都要过（第一颗字节切在最前、最后一颗切在尾字节之前）。
        let first = msg.iter().position(|b| *b == 0xE7).expect("夹具里没有那颗三字节中文");
        for cut in first..first + 3 {
            let mut pending: Vec<u8> = Vec::new();
            let head = take_lines(&mut pending, &msg[..cut]).unwrap_or_else(|| panic!("切在 {cut} 就掐线＝分帧尺自己坏了"));
            assert!(head.is_empty(), "半颗字就被当成一行交回＝正文会被截断：{head:?}");
            let tail = take_lines(&mut pending, &msg[cut..]).expect("补齐后半颗就掐线");
            assert_eq!(tail.len(), 1, "切在 {cut}：一行变 {} 行", tail.len());
            assert_eq!(tail[0], body, "切在 {cut}：中文正文被分帧改坏");
            assert!(pending.is_empty(), "切在 {cut}：整行已吃完还留着 {} 字节", pending.len());
        }
    }

    /// 同一条尺答三件事：一块里两行照分、没等到换行的那半截照留、没有换行的巨物照掐线（2×帽是字节数）。
    #[test]
    fn framing_keeps_the_unterminated_tail_and_drops_the_giant() {
        let mut pending: Vec<u8> = Vec::new();
        let got = take_lines(&mut pending, b"{\"a\":1}\n{\"b\":2}\n{\"c\"").expect("两行照收");
        assert_eq!(got, vec!["{\"a\":1}".to_string(), "{\"b\":2}".to_string()], "一块里两行");
        assert_eq!(pending.as_slice(), &b"{\"c\""[..], "没等到换行的那半截丢了＝下一拍永远拼不回来");
        let mut big: Vec<u8> = Vec::new();
        take_lines(&mut big, &vec![b'x'; MAX_LINE * 2]).expect("刚好两倍帽还没换行＝还在等");
        assert!(take_lines(&mut big, b"x").is_none(), "越过去没掐线＝流弹照吃");
    }

    /// 台架宿主：审批按预置答案答并留话柄（seen）；write_tool ⛔ 落盘——
    /// "摇头不碰盘"由**盘上没文件**证（seen 记着问到过＝没走到实体），"点头真写盘"归生产 TauriHost
    /// 的 Playwright 活验档（r163c）＋fake 的 seen 断言各量一头，⛔ 在 fake 里重演写盘。
    struct FakeHost {
        allow: bool,
        seen: Vec<(String, Value)>,
        /// 走到**实体分发**那一步的颗名（`write_tool` 被叫过＝外层 match 有那条臂；#178 现读到的那颗分家病靠这颗量）。
        writes: Vec<String>,
        /// 宿主读面预置槽（sys.getStatus/sys.ctxSnapshot 的 current_doc）：None＝台架⛔ 有窗。
        doc: Option<String>,
        /// F2：MCP 上屏事件列（note_tool_event 的记录面——台架吃得到，生产 emit 进 vvh-message）。
        events: Vec<Value>,
    }
    impl BridgeHost for FakeHost {
        fn approval(&mut self, tool: &str, facts: &Value) -> bool {
            self.seen.push((tool.to_string(), facts.clone()));
            self.allow
        }
        fn write_tool(&mut self, tool: &str, _args: &Value) -> Result<(Value, bool), String> {
            self.writes.push(tool.to_string());
            Err(errf("NOT_REGISTERED", format!("{tool}：FakeHost ⛔ 落盘（点头链归活验档）")))
        }
        fn current_doc(&self) -> Option<String> { self.doc.clone() }   // 台架⛔ 有窗；doc 槽由 ctxSnapshot 那格预置
        fn note_tool_event(&mut self, event: Value) { self.events.push(event); }
    }
    fn fake(allow: bool) -> FakeHost {
        FakeHost { allow, seen: Vec::new(), writes: Vec::new(), doc: None, events: Vec::new() }
    }

    /// F2（P2-1·设计稿 §4.1）：MCP 调用上屏——每枪恰一对事件（tool_use→shell 同 command 串），
    /// 拒单/坏信封同样成对（透明先于判定）。反向自证＝钉 len==2 与序（外层被摘⇒events 空⇒红）。
    #[test]
    fn f2_every_mcp_shot_lights_up_the_panel_as_a_tool_pair() {
        let root = std::env::temp_dir();
        // ① 成功枪（sys.ping）：[tool_use(mcp, 'sys.ping'), shell（同串, exitCode 0, stdout 含 ok=true）]
        let mut h = fake(true);
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.ping"}"#, &mut h)).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(h.events.len(), 2, "一枪恰一对（⛔ 重复投递⛔ 漏发）");
        assert_eq!(h.events[0]["type"], json!("tool_use"));
        assert_eq!(h.events[0]["tool"], json!("mcp"));
        assert_eq!(h.events[0]["sessionId"], json!(""), "MCP 枪不属于聊天 session（全局订阅吃得到、run 流过滤互不干扰）");
        assert!(h.events[0]["command"].as_str().unwrap_or("").contains("sys.ping"), "invoke 点名工具");
        assert_eq!(h.events[1]["type"], json!("shell"));
        assert_eq!(h.events[1]["command"], h.events[0]["command"], "回执与 invoke 同 command 串（在途卡按它配对补结果）");
        assert_eq!(h.events[1]["exitCode"], json!(0));
        assert!(h.events[1]["stdout"].as_str().unwrap_or("").contains("ok=true"), "回执摘要带 ok/字节数");
        // ② 拒单枪（res.readProjectFile 缺 path⇒BAD_ARGS）：同样成对，shell exitCode 1＋stderr 带码
        let mut h2 = fake(true);
        let out2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"res.readProjectFile"}"#, &mut h2)).unwrap();
        assert_eq!(out2["ok"], json!(false));
        assert_eq!(h2.events.len(), 2, "被拒的枪也上屏（被拒也是 agent 干的——透明＝F2 本意）");
        assert_eq!(h2.events[1]["exitCode"], json!(1));
        assert!(h2.events[1]["stderr"].as_str().unwrap_or("").contains("BAD_ARGS"), "拒单回执带码");
        // ③ 坏信封：tool 探不到⇒tool_use 照发（如实「信封不是合法 JSON」）＋shell 拒收回执
        let mut h3 = fake(true);
        let _ = handle_line(&root, "not json", &mut h3);
        assert_eq!(h3.events.len(), 2);
        assert_eq!(h3.events[0]["command"], json!("（信封不是合法 JSON）"));
        assert_eq!(h3.events[1]["exitCode"], json!(1));
    }

    /// R305／#197：失败面成对尺（`failure_envelopes_pair_across_the_two_shells`）的台架宿主。
    /// 与 FakeHost 的差只有一条：`fs.writeTextFile` 与 `bindings.materialize` 走**生产实现体**——NOT_FOUND／TOO_LARGE
    /// 两案量的必须是生产那条六拒路（点头后仍拒在落笔之前），⛔ 在台架里养第二套拒单＝量到的是尺自己；
    /// R407/W3 步②起 materialize 那臂接 `materialize_bindings_at`（步① 抽 `_at` 的兑现：root＋push 两参，
    /// ⛔ AppHandle——生产那跳由 TauriHost::write_tool 的 `materialize_bindings` 薄壳补）。
    /// §2.3 第二梯队 1-4/13 起 `circuits.toggle`／`bindings.set`／`bindings.complete`／`compile.completeBindings` 同形接入。
    /// 审批照 FakeHost 口径（预置答案点头/摇头，seen 留话柄）；其余写面颗照旧⛔ 落盘。
    struct FacesHost {
        allow: bool,
        root: std::path::PathBuf,
        seen: Vec<(String, Value)>,
        writes: Vec<String>,
        /// §2.3 第二梯队：fs 八颗的工程外卡预置答案（None＝deny——台架 fail-closed 缺省）。
        outside_choice: Option<String>,
    }
    impl BridgeHost for FacesHost {
        fn approval(&mut self, tool: &str, facts: &Value) -> bool {
            self.seen.push((tool.to_string(), facts.clone()));
            self.allow
        }
        // ⚠ 实参名刻意用 `t`/`a` 而⛔ 是 `tool`/`args`：`every_registry_tool_has_a_dispatch_arm` 那颗静态尺
        //   拿 TauriHost 那条的完整签名文本当锚点数「恰一颗」，这里复刻同形签名＝锚点变两颗＝尺当场红。
        fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
            self.writes.push(t.to_string());
            match t {
                "fs.writeTextFile" => write_text_tool(&self.root, a).map(|v| (v, false)),
                "bindings.materialize" => crate::protocol::materialize_bindings_at(&self.root, &|_| {}, a.clone()).map(|v| (v, false)),
                "circuits.toggle" => crate::protocol::circuits_toggle_at(&self.root, &|_| {}, a.clone()).map(|v| (v, false)),
                "bindings.set" => crate::protocol::bindings_set_at(&self.root, &|_| {}, a.clone()).map(|v| (v, false)),
                "bindings.complete" => bindings_complete_tool(&self.root, &|_| {}, a).map(|v| (v, false)),
                "compile.completeBindings" => compile_complete_bindings_tool(&self.root, &|_| {}, a).map(|v| (v, false)),
                "fs.rename" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_rename_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.move" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_move_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.delete" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_delete_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.duplicateFile" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_duplicate_file_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.duplicateFolder" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_duplicate_folder_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.createFile" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_create_file_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.createFolder" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_create_folder_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.import" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_import_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "compile.compileAndShow" => {
                    let mut got: Vec<String> = Vec::new();
                    let mut open = |s: &str| got.push(s.to_string());
                    let r = compile_and_show_tool(&self.root, a, &mut open);
                    self.writes.extend(got);   // open 缝的记录并进 writes——行为格要量这一发
                    r
                }
                other => Err(errf("NOT_REGISTERED", format!("{other}：FacesHost 只跑 fs.writeTextFile／bindings.materialize／circuits.toggle／bindings.set／bindings.complete／compile.completeBindings／fs.rename／fs.move／fs.delete／fs.duplicateFile／fs.duplicateFolder／fs.createFile／fs.createFolder／fs.import／compile.compileAndShow 生产臂，其余写面颗⛔ 落盘"))),
            }
        }
        fn current_doc(&self) -> Option<String> { None }   // 台架⛔ 有窗（openDocs 空数组＝真值）
    }

    /* ── 双壳差分台·桌面翼（台账 §十一移交＝差分基线）：同一语料（shared/differentialCorpus.json）
     * 逐案打 `handle_line`，行式 {id,tool,ok,code,keys,msgFamily,hintFamily,writes,events} 落
     * shared/differentialDesktop.jsonl——tests/unit/differentialRig.test.ts 格六在场即比。
     * 平时＝**桌面翼漂移锁**（产出与在册行逐字节相等，⛔ 当红）；`VV_DIFF_UPDATE=1`＝重录
     * （重录即改行为，与行为钉同纪律：提交里说清为什么）。
     *
     * 归一纪律（与扩展翼 tests/unit/differentialRig.test.ts 同口径；差一条＝批量假差）：
     *  ① writes＝种子落笔（基座 6 颗＋案内种子，调用序、重复照留＝桩 writeCalls 同形）
     *     ＋开火后**内容级**落笔（新增或内容变，全小写、`<root>/` 前缀）；
     *     ⛔ `.vv/audit/`——桌面一枪一行直写 vs 扩展缓冲催收是 R184 已声明**时序**分岔
     *     （审计行自身的对账归 twoShellFailureFaces 审计配对格与 E21／审计臂格，⛔ 在本面）；
     *  ② 纯改名/移动（内容不变的路径对）两壳都不算写盘（桩上 rename⛔ 产生 writeFile 调用）——
     *     新增文件与某颗被移走的文件**逐字同内容**＝一对都摘；`.vv/` 下的槽位⛔ 参与配对
     *     （快照槽恰好装着被删文件的旧内容，摘了＝把真写盘藏掉）；
     *  ③ events＝`push.<op>` 去重排序（桩探针 `${vvh}.${op}` 同形）；compile.compileAndShow 的
     *     open 缝⛔ 进本面（效应缝记录归 FacesHost 族的行为格；扩展侧 pushToActiveCanvas 同样不在桩探针射程）；
     *  ④ 审批恒摇头（语料 12 颗审批案全锚 NOT_APPROVED）；工程外三选一恒 deny（FacesHost fail-closed 缺省同形）。
     *
     * 豁免集＝**空**（语料 110 案全产）：历史豁免三族都已归队——②裁决（SURFACE_DENIED 统一）收三颗
     *  表面探针、未实现两颗进 `_真差在册`；③裁决（path 必填对齐桌面）收 compile.compileAndShow.missing。 */
    /// 与扩展翼 `MINI_DJS`（tests/unit/differentialRig.test.ts）逐字同——基座种子差一字节＝graph 族全假差。
    const DIFF_MINI_DJS: &str = "{\"cells\":[{\"id\":\"in_a\",\"type\":\"Input\",\"bits\":1,\"net\":\"a\",\"order\":0,\"position\":{\"x\":10,\"y\":10}},{\"id\":\"out_o\",\"type\":\"Output\",\"bits\":1,\"net\":\"o\",\"order\":1,\"position\":{\"x\":200,\"y\":10}},{\"id\":\"w1\",\"type\":\"Wire\",\"bits\":1,\"isLink\":true,\"source\":{\"id\":\"in_a\",\"port\":\"out\"},\"target\":{\"id\":\"out_o\",\"port\":\"in\"},\"netname\":\"a\"}]}";

    /// 桌面翼宿主：FacesHost 同族，差别＝推送**记录**（events 面要比）＋审批恒摇头／工程外恒 deny（纪律④）。
    struct DiffHost {
        root: std::path::PathBuf,
        events: std::cell::RefCell<Vec<String>>,
    }
    impl BridgeHost for DiffHost {
        fn approval(&mut self, _tool: &str, _facts: &Value) -> bool { false }
        fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
            let events = &self.events;
            let push = |op: &str| events.borrow_mut().push(op.to_string());
            let root = &self.root;
            match t {
                "fs.writeTextFile" => write_text_tool(root, a).map(|v| (v, false)),
                "host.copyToSandbox" => crate::protocol::copy_to_sandbox_at(root, &push, a.clone()).map(|v| (v, false)),
                "host.setDocBindings" => crate::protocol::set_doc_bindings_at(root, &push, a.clone()).map(|v| (v, false)),
                "bindings.materialize" => crate::protocol::materialize_bindings_at(root, &push, a.clone()).map(|v| (v, false)),
                "host.saveExportFile" => crate::protocol::save_export_at(root, &push, a.clone()).map(|v| (v, false)),
                "host.importLegacyFile" => unreachable!("名册无此颗（防手滑——真身是 host.importLegacyData）"),
                "host.importLegacyData" => crate::protocol::import_legacy_at(root, &push, a.clone()).map(|v| (v, false)),
                "sys.exec" => run_shell(root, a).map(|v| (v, false)),
                "circuits.toggle" => crate::protocol::circuits_toggle_at(root, &push, a.clone()).map(|v| (v, false)),
                "bindings.set" => crate::protocol::bindings_set_at(root, &push, a.clone()).map(|v| (v, false)),
                "bindings.complete" => bindings_complete_tool(root, &push, a).map(|v| (v, false)),
                "compile.completeBindings" => compile_complete_bindings_tool(root, &push, a).map(|v| (v, false)),
                "fs.rename" => fs_rename_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.move" => fs_move_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.delete" => fs_delete_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.duplicateFile" => fs_duplicate_file_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.duplicateFolder" => fs_duplicate_folder_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.createFile" => fs_create_file_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.createFolder" => fs_create_folder_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "fs.import" => fs_import_tool(root, a, &push, &|_, _, _| "deny".to_string()),
                "compile.compileAndShow" => { let mut open = |_: &str| {}; compile_and_show_tool(root, a, &mut open) }
                other => Err(errf("NOT_REGISTERED", format!("{other}：DiffHost 未接（注册表与分发臂分家）"))),
            }
        }
        fn current_doc(&self) -> Option<String> { None }
    }

    /// 临时工程根的整树快照（路径→内容字节；`.vv/` 全含——审计行由调用方按 ① 摘）。
    fn diff_tree(root: &Path) -> std::collections::BTreeMap<String, Vec<u8>> {
        let mut out = std::collections::BTreeMap::new();
        let mut stack = vec![root.to_path_buf()];
        while let Some(dir) = stack.pop() {
            for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
                let p = e.path();
                if p.is_dir() { stack.push(p); continue; }
                let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
                out.insert(rel, std::fs::read(&p).unwrap_or_default());
            }
        }
        out
    }

    /// 语料 args 的工程根归一：字符串值里 `D:/p` 的**前缀**换成桌面台架根（斜杠形）。
    /// 只认前缀（含 `D:/p/...` 与整颗 `D:/p`），⛔ 碰 `D:/other`（那是案故意的工程外目标）。
    fn map_corpus_root(v: Value, root_slash: &str) -> Value {
        match v {
            Value::String(s) => {
                if s == "D:/p" { return json!(root_slash); }
                if let Some(rest) = s.strip_prefix("D:/p/") { return json!(format!("{root_slash}/{rest}")); }
                Value::String(s)
            }
            Value::Array(a) => json!(a.into_iter().map(|x| map_corpus_root(x, root_slash)).collect::<Vec<Value>>()),
            Value::Object(o) => {
                let mut out = serde_json::Map::new();
                for (k, x) in o { out.insert(k, map_corpus_root(x, root_slash)); }
                Value::Object(out)
            }
            other => other,
        }
    }

    /// 扩展翼 `msgFamily` 的逐字镜像（tests/unit/differentialRig.test.ts）：四步归一链，顺序⛔ 换
    /// （traceId 必先于 hex 摘——8 位 hex 过不了 12+ 规则，换序＝每跑一族新句＝假漂移）。
    /// ⚠ 末步 `slice(0,120)`：JS 按 UTF-16 位切，这里按 chars——BMP 内（中文）同效，astral 字在拒单句里⛔ 出场。
    fn diff_msg_family(msg: &str) -> String {
        // /traceId=[0-9a-f]+/gi → "traceId=<id>"
        let mut s = String::new();
        let bytes: Vec<char> = msg.chars().collect();
        let mut i = 0;
        while i < bytes.len() {
            let head: String = bytes[i..].iter().take(8).collect();   // char 边界安全（⛔ 按字节切＝中文里炸）
            if head.eq_ignore_ascii_case("traceid=") {
                let hex_len = bytes[i + 8..].iter().take_while(|c| c.is_ascii_hexdigit()).count();
                if hex_len > 0 {
                    s.push_str("traceId=<id>");
                    i += 8 + hex_len;
                    continue;
                }
            }
            s.push(bytes[i]);
            i += 1;
        }
        // /[0-9a-f]{12,}/gi → "<hex>"
        let bytes: Vec<char> = s.chars().collect();
        let mut t = String::new();
        let mut i = 0;
        while i < bytes.len() {
            let run = bytes[i..].iter().take_while(|c| c.is_ascii_hexdigit()).count();
            if run >= 12 { t.push_str("<hex>"); i += run; } else if run > 0 { t.extend(&bytes[i..i + run]); i += run; } else { t.push(bytes[i]); i += 1; }
        }
        // /[A-Za-z]:[\\/][^\s，。；：）)]*/g → "<path>"
        let bytes: Vec<char> = t.chars().collect();
        let mut u = String::new();
        let mut i = 0;
        while i < bytes.len() {
            if i + 2 < bytes.len() && bytes[i].is_ascii_alphabetic() && bytes[i + 1] == ':' && (bytes[i + 2] == '\\' || bytes[i + 2] == '/') {
                u.push_str("<path>");
                i += 3;
                while i < bytes.len() && !bytes[i].is_whitespace() && !matches!(bytes[i], '，' | '。' | '；' | '：' | '）' | ')') { i += 1; }
            } else { u.push(bytes[i]); i += 1; }
        }
        // /\d+/g → "<n>"
        let bytes: Vec<char> = u.chars().collect();
        let mut v = String::new();
        let mut i = 0;
        while i < bytes.len() {
            let run = bytes[i..].iter().take_while(|c| c.is_ascii_digit()).count();
            if run > 0 { v.push_str("<n>"); i += run; } else { v.push(bytes[i]); i += 1; }
        }
        v.chars().take(120).collect()
    }

    /// 扩展翼 `flatKeys` 的逐字镜像：点路拍平到两层；数组与标量只记在场。
    fn diff_flat_keys(v: &Value, prefix: &str, depth: usize, out: &mut Vec<String>) {
        if !v.is_object() || depth >= 2 {
            if !prefix.is_empty() { out.push(prefix.to_string()); }
            return;
        }
        let obj = v.as_object().unwrap();
        let mut ks: Vec<&String> = obj.keys().collect();
        ks.sort();
        for k in ks {
            let next = if prefix.is_empty() { k.clone() } else { format!("{prefix}.{k}") };
            diff_flat_keys(&obj[k], &next, depth + 1, out);
        }
    }

    /// 扩展翼 `snapshotOf` 的内容归一镜像（tests/unit/differentialRig.test.ts）：先 `\b1\d{12}\b`→`<ms>`
    /// （13 位 epoch——快照账的 `at` 与审计时戳同族，每跑必新，不摘＝恒假漂移），后 `"at":\s*\d+`→`"at":<ms>`
    /// （只接漏网短数——epoch 先过，正主已走）。顺序⛔ 换（与 msgFamily 的 traceId 先于 hex 同一条课）。
    fn diff_norm_content(text: &str) -> String {
        let b: Vec<char> = text.chars().collect();
        let mut v = String::with_capacity(b.len());
        let mut i = 0;
        while i < b.len() {
            let run = b[i..].iter().take_while(|c| c.is_ascii_digit()).count();
            if run == 13 && b[i] == '1' { v.push_str("<ms>"); i += 13; }
            else if run > 0 { v.extend(&b[i..i + run]); i += run; }
            else { v.push(b[i]); i += 1; }
        }
        let b: Vec<char> = v.chars().collect();
        let mut out = String::with_capacity(b.len());
        let mut i = 0;
        while i < b.len() {
            if i + 4 <= b.len() && b[i..].starts_with(&['"', 'a', 't', '"', ':']) {
                let mut j = i + 4;
                while j < b.len() && b[j].is_whitespace() { j += 1; }
                let d0 = j;
                while j < b.len() && b[j].is_ascii_digit() { j += 1; }
                if j > d0 { out.push_str("\"at\":<ms>"); i = j; continue; }
            }
            out.push(b[i]);
            i += 1;
        }
        out
    }

    /// 扩展翼 `snapshotOf` 的目录集镜像：全目录（含空），`.vv/audit` 子树按纪律①整支摘（⛔ 连 `.vv`——
    /// 快照槽两壳都住那里）。回 `<root>` 前缀、全小写、排序。
    /// ⚠ 末两颗常量 `/`／`/d:`＝扩展翼台架根 `D:/p` 的**父链残件**（桩 markParents 全链记录到文件系统根，
    ///  normWrite 只折到 `<root>` 为止）——两壳同尺照抄，⛔ 当成桌面该产的路径。
    fn diff_dirs(root: &Path) -> Vec<String> {
        let mut out = vec!["<root>".to_string()];
        let mut stack = vec![root.to_path_buf()];
        while let Some(dir) = stack.pop() {
            for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
                let p = e.path();
                if !p.is_dir() { continue; }
                let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
                if rel == ".vv/audit" || rel.starts_with(".vv/audit/") { continue; }   // 纪律①（审计时序分岔⛔ 进终态）
                out.push(format!("<root>/{rel}").to_lowercase());
                stack.push(p);
            }
        }
        out.push("/".to_string());
        out.push("/d:".to_string());
        out.sort();
        out
    }

    /// 序列面（台账 §十三-扩②／裁决④）：四条序列逐条在同一根上顺序开火（案间状态延续是本意），
    /// 逐步锚对语料 expect（桌面翼的期望脸与它同——不符＝行为差当场红），终态整树快照出
    /// `shared/differentialDesktop.seq.json`（{id:{files,dirs}}，归一纪律与案面同一份）。
    fn run_desktop_seq_wing() -> Vec<(String, Value)> {
        let corpus_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialCorpus.json");
        let corpus: Value = serde_json::from_str(&std::fs::read_to_string(&corpus_path).expect("语料读不到"))
            .expect("differentialCorpus.json ⛔ 是合法 json");
        let mut out = Vec::new();
        for seq in corpus["sequences"].as_array().cloned().unwrap_or_default() {
            let id = seq["id"].as_str().unwrap().to_string();
            let root = std::env::temp_dir().join(format!("vv-dseq-{}-{}", std::process::id(), audit::trace_id()));
            std::fs::create_dir_all(root.join("demo")).unwrap();
            let seed = |rel: &str, text: &str| {
                let p = root.join(rel);
                if let Some(par) = p.parent() { std::fs::create_dir_all(par).unwrap(); }
                std::fs::write(&p, text).unwrap();
            };
            // 基座种子（与扩展翼 prepareHost 逐字同六颗）
            seed("top.v", "module top; adder a1(); endmodule\n");
            seed("adder.v", "module adder; endmodule\n");
            seed("demo/x.djs", "{\"cells\":[]}");
            seed("demo/mini.djs", DIFF_MINI_DJS);
            seed("demo/bad.djs", "{\"cells\":[");
            seed("note.md", "# note\n");
            for s in seq["seed"].as_array().cloned().unwrap_or_default() {
                seed(s["rel"].as_str().unwrap(), s["text"].as_str().unwrap());
            }
            let mut host = DiffHost { root: root.clone(), events: Default::default() };
            let root_slash = root.to_string_lossy().replace('\\', "/");
            for (i, s) in seq["steps"].as_array().unwrap().iter().enumerate() {
                let tool = s["tool"].as_str().unwrap();
                let args = map_corpus_root(s.get("args").cloned().unwrap_or(json!({})), &root_slash);
                let line = json!({ "id": format!("{id}#{i}"), "tool": tool, "args": args }).to_string();
                let reply: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
                let ok = reply["ok"].as_bool().unwrap_or(false);
                assert_eq!(ok, s["expect"]["ok"].as_bool().unwrap(), "{id}#{i} {tool} ok 锚（桌面翼与语料期望脸分家）：{reply}");
                if let Some(code) = s["expect"].get("code") {
                    assert_eq!(reply["code"].as_str().unwrap_or(""), code.as_str().unwrap(), "{id}#{i} {tool} code 锚：{reply}");
                }
            }
            // 终态快照（扩展翼 snapshotOf 同口径：<root> 归一全小写＋内容摘时钟面；审计子树按纪律①摘）
            let mut files = serde_json::Map::new();
            for (rel, content) in diff_tree(&root) {
                if rel.starts_with(".vv/audit/") { continue; }
                let text = diff_norm_content(&String::from_utf8_lossy(&content));
                files.insert(format!("<root>/{rel}").to_lowercase(), json!(text));
            }
            out.push((id, json!({ "files": files, "dirs": diff_dirs(&root) })));
            let _ = std::fs::remove_dir_all(&root);
        }
        out
    }

    /// 序列翼漂移锁：产出与 `shared/differentialDesktop.seq.json` 逐字节相等；`VV_DIFF_UPDATE=1` 重录。
    /// 反向自证：改任一 fs 行为（如摘⑧的闸）⇒ 对应序列终态变＝本格红；双壳终态对账归 vitest 格八。
    #[test]
    fn differential_desktop_seq_wing_produces_and_locks() {
        let states = run_desktop_seq_wing();
        assert!(states.len() >= 4, "序列翼 ⛔ 空转：{}", states.len());
        let mut obj = serde_json::Map::new();
        for (id, st) in states { obj.insert(id, st); }
        let n = obj.len();
        let body = serde_json::to_string_pretty(&Value::Object(obj)).unwrap() + "\n";
        let out_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialDesktop.seq.json");
        if std::env::var("VV_DIFF_UPDATE").as_deref() == Ok("1") {
            std::fs::write(&out_path, &body).expect("序列翼写不出");
            eprintln!("[diff] 序列翼重录 {n} 条 → shared/differentialDesktop.seq.json（提交里说清行为为什么变）");
            return;
        }
        let want = std::fs::read_to_string(&out_path)
            .expect("序列翼不在册——`VV_DIFF_UPDATE=1 cargo test differential_desktop_seq_wing` 重录后提交");
        assert_eq!(body, want, "序列翼漂移（有意变更＝VV_DIFF_UPDATE=1 重录并在提交里说明；双壳终态对账归 vitest 格八）");
    }

    /// 跑全语料（豁免集已空＝全产）→ 行向量。单独成函数＝重录与漂移锁同一条产线（⛔ 两处各拼一份）。
    fn run_desktop_wing() -> Vec<Value> {
        let corpus_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialCorpus.json");
        let corpus: Value = serde_json::from_str(&std::fs::read_to_string(&corpus_path).expect("语料读不到"))
            .expect("differentialCorpus.json ⛔ 是合法 json");
        let mut rows = Vec::new();
        for c in corpus["cases"].as_array().expect("语料缺 cases") {
            let id = c["id"].as_str().unwrap().to_string();
            let tool = c["tool"].as_str().unwrap();
            let root = std::env::temp_dir().join(format!("vv-diff-{}-{}", std::process::id(), audit::trace_id()));
            std::fs::create_dir_all(root.join("demo")).unwrap();
            let mut writes: Vec<String> = Vec::new();
            let mut seed = |rel: &str, text: &str, writes: &mut Vec<String>| {
                let p = root.join(rel);
                if let Some(par) = p.parent() { std::fs::create_dir_all(par).unwrap(); }
                std::fs::write(&p, text).unwrap();
                writes.push(format!("<root>/{rel}").to_lowercase());
            };
            // 基座种子（与扩展翼 prepareHost 逐字同六颗、同序）
            seed("top.v", "module top; adder a1(); endmodule\n", &mut writes);
            seed("adder.v", "module adder; endmodule\n", &mut writes);
            seed("demo/x.djs", "{\"cells\":[]}", &mut writes);
            seed("demo/mini.djs", DIFF_MINI_DJS, &mut writes);
            seed("demo/bad.djs", "{\"cells\":[", &mut writes);
            seed("note.md", "# note\n", &mut writes);
            for s in c["seed"].as_array().cloned().unwrap_or_default() {
                seed(s["rel"].as_str().unwrap(), s["text"].as_str().unwrap(), &mut writes);
            }
            let before = diff_tree(&root);
            let mut host = DiffHost { root: root.clone(), events: Default::default() };
            // 工程根归一（台架归一，⛔ 改语义）：语料按扩展翼台架根 `D:/p` 写（compile.closure.normal 的
            // 绝对形 uri）；桌面根是临时目录——同一案语义是「工程内绝对路径」，⛔ 映射＝桌面必拒在根外。
            let root_slash = root.to_string_lossy().replace('\\', "/");
            let args = map_corpus_root(c.get("args").cloned().unwrap_or(json!({})), &root_slash);
            let line = json!({ "id": id, "tool": tool, "args": args }).to_string();
            let reply: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
            let after = diff_tree(&root);
            // 内容级落笔＝新增∪内容变；移除侧只参与「纯改名对」配对（纪律②）
            let mut added: Vec<(String, Vec<u8>)> = Vec::new();
            let mut removed: Vec<(String, Vec<u8>)> = Vec::new();
            for (rel, content) in &after {
                if before.get(rel) != Some(content) { added.push((rel.clone(), content.clone())); }
            }
            for (rel, content) in &before {
                if !after.contains_key(rel) { removed.push((rel.clone(), content.clone())); }
            }
            added.retain(|(rel, content)| {
                if rel.starts_with(".vv/audit/") { return false; }   // 纪律①：审计时序分岔不在本面
                if !rel.starts_with(".vv/") {
                    if let Some(pos) = removed.iter().position(|(rr, rc)| !rr.starts_with(".vv/") && rc == content) {
                        removed.remove(pos);
                        return false;   // 纯改名/移动对（内容逐字同）——两壳都不算写盘
                    }
                }
                true
            });
            for (rel, _) in added { writes.push(format!("<root>/{rel}").to_lowercase()); }
            writes.sort();
            let mut events: Vec<String> = host.events.borrow().iter().map(|op| format!("push.{op}")).collect();
            events.sort();
            events.dedup();
            let ok = reply["ok"].as_bool().unwrap_or(false);
            let payload = if ok {
                reply.get("result").cloned().unwrap_or(json!({}))
            } else {
                // detail（②裁决：工具不可用族的内部原因）与四颗老键同进拍平面——**在场才带**
                // （null 进 payload＝flatKeys 把缺席拍成在场键）。
                let mut p = json!({ "code": reply["code"], "message": reply["message"], "hint": reply["hint"], "traceId": reply["traceId"] });
                if !reply["detail"].is_null() { p["detail"] = reply["detail"].clone(); }
                p
            };
            let mut keys = Vec::new();
            diff_flat_keys(&payload, "", 0, &mut keys);
            keys.sort();
            rows.push(json!({
                "id": id, "tool": tool, "ok": ok,
                "code": if ok { Value::Null } else { json!(reply["code"].as_str().unwrap_or("")) },
                "keys": keys,
                "msgFamily": if ok { String::new() } else { diff_msg_family(reply["message"].as_str().unwrap_or("")) },
                "hintFamily": if ok { String::new() } else { diff_msg_family(reply["hint"].as_str().unwrap_or("")) },
                "writes": writes,
                "events": events,
            }));
            let _ = std::fs::remove_dir_all(&root);
        }
        rows
    }

    /// 桌面翼漂移锁：产出与 `shared/differentialDesktop.jsonl` 逐字节相等；`VV_DIFF_UPDATE=1` 重录。
    /// 反向自证：改任一行为（如摘⑧的闸）⇒ 对应案 writes/code 变＝本格红点名漂移；重录后格六必过。
    #[test]
    fn differential_desktop_wing_produces_and_locks() {
        let rows = run_desktop_wing();
        assert!(rows.len() >= 100, "豁免后产出 ⛔ 空转：{}", rows.len());
        let body = rows.iter().map(|r| serde_json::to_string(r).unwrap()).collect::<Vec<_>>().join("\n") + "\n";
        let out_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialDesktop.jsonl");
        if std::env::var("VV_DIFF_UPDATE").as_deref() == Ok("1") {
            std::fs::write(&out_path, &body).expect("桌面翼写不出");
            eprintln!("[diff] 桌面翼重录 {} 行 → shared/differentialDesktop.jsonl（提交里说清行为为什么变）", rows.len());
            return;
        }
        let want = std::fs::read_to_string(&out_path)
            .expect("桌面翼不在册——`VV_DIFF_UPDATE=1 cargo test differential_desktop_wing` 重录后提交");
        assert_eq!(body, want, "桌面翼漂移（有意变更＝VV_DIFF_UPDATE=1 重录并在提交里说明；双壳对账归 vitest 格六）");
    }

    /// 名册条目 `seedUserTools` 的落（2026-11-07 P3-e 收尾）：user.* 一族的运行前提＝进程册里要有那行。
    /// 与 seed 档同款纪律＝前置状态直插（⛔ 经安装链——安装本身是另一格的被测对象）；sha256 现场实算
    /// （册行写的是脚本本体，指纹⛔ 抄进名册＝又一颗会漂的手抄数）。faces 与 sweep 两颗尺同吃这一颗（⛔ 各抄一份）。
    fn seed_user_tools_from(rows: &Value) {
        for r in rows.as_array().cloned().unwrap_or_default() {
            let script = r["script"].as_str().unwrap_or("").to_string();
            crate::user_tools::__seed_for_test(crate::user_tools::UserToolEntry {
                name: r["name"].as_str().unwrap_or("").to_string(),
                title: r["title"].as_str().unwrap_or("").to_string(),
                version: r["version"].as_str().unwrap_or("").to_string(),
                sha256: crate::user_tools::sha256_hex(&script),
                script,
                installed_at: "2026-11-07T00:00:00Z".to_string(),
                manifest: r["manifest"].clone(),
                source: if r["source"].as_str() == Some("project") { "project" } else { "session" },
                versions: r["versions"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default(),
            });
        }
    }

    #[test]
    fn sha1_matches_fips_vectors() {
        assert_eq!(sha1_hex(b""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
        assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    }

    #[test]
    fn pipe_name_matches_the_node_side_algorithm() {
        // 期望值＝node crypto 对同一规范化串现算（.tmpbuild/pipe-expected.cjs），三案含大小写与尾斜杠——
        // 规范化分家＝两壳各听各的管，agent 永远连不上（这颗钉是通道本体的地基）。
        for (input, expect12) in [
            ("D:\\p", "71f005e23f1c"),
            ("d:/P/", "71f005e23f1c"),
            ("D:\\Visual Studio Code\\Something\\verilog-visualizer\\test_files\\alu_top", "85d95c81ddaf"),
        ] {
            let name = pipe_name_for(input);
            assert!(name.contains(expect12), "{input} → {name}（期望含 {expect12}）");
            if cfg!(windows) {
                assert!(name.starts_with(r"\\.\pipe\vv-mcp-"), "管形漂了: {name}");
            }
        }
    }

    /// R254／#178：T3 桌面开关格（臂零的桌面镜像证人，补 R252 只在 TS 侧设证的缺）。
    /// 关着（没那份档／显式 false 两档）＝ALLOW_CLOSED 且 ⛔ 走到审批（FakeHost.seen 空）；
    /// 开了＝同一 root 不重启下一枪就走进审批（每枪现读＝行为自证）；被拒＝NOT_APPROVED、⛔ 起进程。
    #[test]
    fn sys_exec_switch_arms_before_approval() {
        let root = std::env::temp_dir().join(format!("vv-t3sw-{}", crate::audit::trace_id()));
        let sfile = root.join(".vscode").join("settings.json");
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        let req = r#"{"id":1,"tool":"sys.exec","args":{"command":"echo t3-probe"}}"#;
        // 档一：没那份档（默认关）＋显式 false——两档都该闸拦、审批零目击
        for body in [None, Some(r#"{"verilogViz.agent.allowShell": false}"#)] {
            match body {
                Some(s) => std::fs::write(&sfile, s).unwrap(),
                None => { let _ = std::fs::remove_file(&sfile); }
            }
            let mut h = fake(true); // 预置"会点头"——若还走到审批就被目击，即闸位写错
            let out: serde_json::Value = serde_json::from_str(&handle_line(&root, req, &mut h)).unwrap();
            assert_eq!(out["code"], serde_json::json!("ALLOW_CLOSED"), "开关关着（body={:?}）却走到下游: {}", body.unwrap_or("无档"), out);
            assert!(h.seen.is_empty(), "关着就弹了审批票＝点头疲劳（与扩展壳臂零同判据）");
        }
        // 档二：开了——同一 root 不重启，下一枪走进审批；拒＝NOT_APPROVED（实现体⛔ 被调＝不真跑进程）
        std::fs::write(&sfile, r#"{"verilogViz.agent.allowShell": true}"#).unwrap();
        let mut h2 = fake(false);
        let out2: serde_json::Value = serde_json::from_str(&handle_line(&root, req, &mut h2)).unwrap();
        assert_eq!(out2["code"], serde_json::json!("NOT_APPROVED"), "开关开了还 ALLOW_CLOSED＝那份档没被现读: {}", out2);
        assert_eq!(h2.seen.len(), 1, "开了却⛔ 走到审批闸（顺序写反＝点头疲劳）");
        // 收场：摘开关——第三枪又回 ALLOW_CLOSED（现读双向，⛔ 只认开机那一下）
        std::fs::write(&sfile, r#"{"verilogViz.agent.allowShell": false}"#).unwrap();
        let mut h3 = fake(false);
        let out3: serde_json::Value = serde_json::from_str(&handle_line(&root, req, &mut h3)).unwrap();
        assert_eq!(out3["code"], serde_json::json!("ALLOW_CLOSED"), "摘了开关还放行＝现读只单向");
        assert!(h3.seen.is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 从一段源码文本里摘出**双引号包着的点分名字**（工具 id 的形状），先把 `//` 注释抹掉——
    /// 本档的注释里就写着工具名，不抹会把尺自己的正文数进去（名册 483／790 那一族）。
    fn dotted_names_in_code(src: &str) -> Vec<String> {
        let code: String = src.lines().map(|l| match l.find("//") {
            Some(i) => &l[..i],
            None => l,
        }).collect::<Vec<_>>().join("\n");
        let mut out: Vec<String> = Vec::new();
        let mut cur = String::new();
        let mut in_str = false;
        let mut esc = false;
        for ch in code.chars() {
            if in_str {
                if esc { esc = false; continue; }
                if ch == '\\' { esc = true; continue; }
                if ch == '"' {
                    if cur.contains('.') && !cur.contains(' ') { out.push(cur.clone()); }
                    cur.clear(); in_str = false;
                } else { cur.push(ch); }
            } else if ch == '"' { in_str = true; cur.clear(); }
        }
        out
    }

    /// #178 现读挖出的那颗病本体：注册表加了 `sys.exec`，`TauriHost::write_tool` 补了臂，
    /// 而 `handle_line` 外层那颗 match 的 or-list 没补 ⇒ 桌面（唯一主发货形态）每一枪点头之后落进 `_`
    /// ＝"在册而⛔ 分发臂"，逃生舱⛔ 打得响；R254 那颗开关格三档全停在审批前后，量不到下一跳（名册 466）。
    /// 这颗尺把**两段分发链**都逐颗点名：注册表 ↔ `handle_line` 的 outcome match ↔ `TauriHost::write_tool`。
    /// ⚠ 锚点用 `.concat()` 拼（本档正文⛔ 出现完整锚串，否则 `split` 会切进测试自己的字面串里）。
    #[test]
    fn every_registry_tool_has_a_dispatch_arm() {
        let src = include_str!("mcpserver.rs");
        let ids: Vec<&str> = DESKTOP_TOOLS.iter().map(|t| t.id).collect();
        // 链第一跳：handle_line 的 outcome match（起手锚＝那颗 `let outcome` 的类型标注，尾锚＝⛔-arm）
        // ⚠ 锚串一律**切成两段再 concat**：整串写在一颗字面串里＝本档正文出现了完整锚，
        //   "恰一颗"那条自证会数进尺自己的正文（名册 483／790 那族的反向用法）。
        let head = ["let outcome: Result<Value, (String, String)> = match tool", ".as_str() {"].concat();
        let tail = ["_ => Err((\"", "HANDLER_ERROR\""].concat();
        assert_eq!(src.matches(&head).count(), 1, "outcome match 的起手锚不恰一颗＝本尺瞎了（改名/换形要同批改这里）");
        let region1 = src.split(&head).nth(1).expect("起手锚取不到")
            .split(&tail).next().expect("尾锚取不到（⛔-arm 换了写法？同批改这里）");
        let dispatched = dotted_names_in_code(region1);
        let no_arm: Vec<&str> = ids.iter().filter(|i| !dispatched.iter().any(|d| d.as_str() == **i)).copied().collect();
        let ghost: Vec<String> = dispatched.iter().filter(|d| !ids.contains(&d.as_str())).cloned().collect();
        assert!(dispatched.len() >= 10, "outcome match 里只数到 {} 颗＝切片掉了（尺聋，⛔ 当没问题）", dispatched.len());
        assert!(no_arm.is_empty(), "在册而⛔ 分发臂（点头之后落进 ⛔-arm）：{:?}", no_arm);
        assert!(ghost.is_empty(), "分发臂里有一颗⛔ 在册（注册表摘了而 match 留着＝死臂）：{:?}", ghost);
        // 链第二跳：写面（side_effects≠none）那几颗要在 TauriHost::write_tool 有实体臂
        // #13 P3-e 豁免（在册带理由）：user.installTool/rollbackTool/uninstallTool——实体住 user_tools.rs
        // （落 .vv/tools＋内存册，⛔ 经宿主 write_tool：无 webview 推/无 doc 态可推；审批卡由 handle_line 的
        // needs_approval 那格按契约档位发，与走 write_tool 的颗同一张卡面）。
        const NO_WRITE_TOOL_ARM: [&str; 3] = ["user.installTool", "user.rollbackTool", "user.uninstallTool"];
        let wh: Vec<&str> = DESKTOP_TOOLS.iter().filter(|t| t.side_effects != "none" && !NO_WRITE_TOOL_ARM.contains(&t.id)).map(|t| t.id).collect();
        let head2 = ["fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String>", " {"].concat();
        let tail2 = ["other => Err(errf(\"NOT", "_REGISTERED\""].concat();
        assert_eq!(src.matches(&head2).count(), 1, "TauriHost::write_tool 的锚不恰一颗（trait 声明那颗以分号收尾，靠花括号区分）");
        let region2 = src.split(&head2).nth(1).expect("write_tool 起手锚取不到")
            .split(&tail2).next().expect("write_tool 尾锚取不到");
        let bodies = dotted_names_in_code(region2);
        let no_body: Vec<&str> = wh.iter().filter(|i| !bodies.iter().any(|d| d.as_str() == **i)).copied().collect();
        assert!(bodies.len() >= 5, "write_tool 里只数到 {} 颗＝切片掉了", bodies.len());
        assert!(no_body.is_empty(), "写面在册而 write_tool ⛔ 实体臂：{:?}", no_body);
    }

    /// #178：桌面链的**行为**证人（上一那颗静态尺的正件 pair）——开关开着＋人点头，那一枪要真的走到实体分发。
    /// ⚠ 判据⛔ 只看回包码：FakeHost 自己那句也用 NOT_REGISTERED，码相而归属不同；
    ///   真判据＝`writes` 里必须有这颗工具名（被叫到＝外层 match 有条臂），且⛔ 见得到"⛔ 分发臂"那句。
    #[test]
    fn sys_exec_approved_reaches_the_dispatch_arm() {
        let root = std::env::temp_dir().join(format!("vv-t3go-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.agent.allowShell": true}"#).unwrap();
        let mut h = fake(true);
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.exec","args":{"command":"echo t3-dispatch"}}"#, &mut h)).unwrap();
        assert_eq!(h.seen.len(), 1, "开关开着却⛔ 问人＝审批闸没接上");
        assert_eq!(h.writes, vec!["sys.exec".to_string()], "点头后没走到实体分发＝外层 match ⛔ 那条臂（本批修的这颗病）");
        let msg = out["message"].as_str().unwrap_or("");
        assert!(!msg.contains("⛔ 分发臂"), "回包说的是『在册而⛔ 分发臂』＝注册表与 match 又分家了: {out}");
        assert_eq!(out["code"], serde_json::json!("NOT_REGISTERED"), "FakeHost 的落盘拒是那颗码（形状变了＝分发链换了，同批改这里）: {out}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// #178 第一件：回退点那句的**成对判据**——同一张 `shared/rollbackFixtures.json`，
    /// TS 侧 `tests/unit/rollbackFacts.test.ts` 与这里必须交回逐字相同的串（两壳各写一遍＝两份账两个样）。
    #[test]
    fn rollback_note_matches_shared_fixtures() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/rollbackFixtures.json"))
            .expect("shared/rollbackFixtures.json 读不进（JSON 坏了？）");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(cases.len() >= 5, "成对夹具只 {} 案＝这颗尺瞎了（颗数掉了要能说出去哪了）", cases.len());
        for c in cases {
            let f = &c["facts"];
            let got = render_rollback(&RollbackFacts {
                head: f["head"].as_str().map(|s| s.to_string()),
                dirty: f["dirty"].as_bool(),
                why: f["why"].as_str().map(|s| s.to_string()),
            });
            let want = c["note"].as_str().unwrap_or("?");
            assert_eq!(got, want, "案[{}] 桌面渲染与夹具不同文", c["name"].as_str().unwrap_or("?"));
        }
    }

    /// 面④收口（2026-11-05）：`target_note_of` ⇔ `shared/rollbackFixtures.json` 的 `targetCases` 段
    /// （TS 主人 `targetNoteOf` 同吃——两壳同一颗工程在各自账里写同一颗名）。反向自证：摘掉进账那行
    /// （handle_line 的 note_bits 第二颗）＝`deep_audit_replay_*` 的「目标：」断言红。
    #[test]
    fn target_note_matches_shared_fixtures() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/rollbackFixtures.json"))
            .expect("shared/rollbackFixtures.json ⛔ 是合法 json");
        let cases = fx["targetCases"]["cases"].as_array().expect("targetCases.cases 不是数组");
        assert!(cases.len() >= 6, "targetCases 只 {} 案＝这颗尺瞎了", cases.len());
        for c in cases {
            let root = c["root"].as_str().map(std::path::PathBuf::from).unwrap_or_default();   // null＝空根＝不相对化
            let got = target_note_of(&c["out"], &root);
            let want = c["note"].as_str();
            assert_eq!(got.as_deref(), want, "案[{}] 桌面镜像与夹具不同文", c["name"].as_str().unwrap_or("?"));
        }
    }

    /// 那句进账的话**只替带事实的回包说话**（⛔ 给别的工具凭空造一句；形状不合交给 unknown——
    /// "这一枪没记回退点"本身要看得见，与 TS 同名那颗 `rollbackNoteOf` 同规则）。
    #[test]
    fn rollback_note_of_speaks_only_for_payloads_carrying_the_fact() {
        assert_eq!(rollback_note_of(&json!({ "exitCode": 0 })), None, "⛔ rollback 也造了一句＝给所有工具凭空写上仓库位置");
        assert_eq!(rollback_note_of(&json!({ "rollback": "nope" })), None, "rollback 不是对象＝交回 undefined（⛔ 折成 unknown 那句）");
        assert_eq!(rollback_note_of(&json!({ "rollback": {} })),
            Some("rollback head=unknown dirty=unknown".into()),
            "空对象＝两颗都没查到，句子要说 unknown 而⛔ 假装有值");
        assert_eq!(rollback_note_of(&json!({ "rollback": { "head": "", "dirty": "true", "why": null } })),
            Some("rollback head=unknown dirty=unknown".into()),
            "空串 head⛔ 进账（读成『仓库没有 commit』）；dirty 是字符串⛔ 是布尔＝未知");
    }

    /// 探针的**诚实档**：拿不到就说 unknown＋一句 why，⛔ 把"查不到"折成"干净"。
    /// ①坏 `.git`（在场而解不开）＝两颗都⛔ 得；②新 `git init`（有仓、⛔ 有 commit）＝sha⛔ 得而脏位照拿得——
    /// 两维各自说话，⛔ 互相顶包（夹具第 5 案的真盘版）。
    #[test]
    fn probe_rollback_keeps_the_two_dimensions_apart_when_git_cannot_answer() {
        let base = std::env::temp_dir().join(format!("vv-rollback-{}", crate::audit::trace_id()));
        std::fs::create_dir_all(&base).unwrap();
        // ①一颗假 .git 档（git 认它是 gitdir 指针，读不懂⇒ 两问都失败；本机没装 git 时＝spawn 失败，下落相同）
        std::fs::write(base.join(".git"), "this is not a gitdir line").unwrap();
        let broken = probe_rollback(&base);
        assert!(broken.head.is_none(), "坏 .git 却报出 sha＝那颗数来路不明: {:?}", broken.head);
        assert!(broken.dirty.is_none(), "坏 .git 却答得出脏不脏＝把\"没看见\"说成\"干净\"");
        assert!(broken.why.is_some(), "两颗都拿不到而⛔ 一句 why＝账上那句 unknown 说不出为什么");
        let line = render_rollback(&broken);
        assert!(line.contains("head=unknown dirty=unknown"), "进账句要念 unknown: {line}");
        // ②真仓但零 commit：rev-parse 拿不到 sha，status 拿得到"干净"
        let repo = base.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        let mut init = std::process::Command::new("git");
        init.args(["init", "-q"]).current_dir(&repo);
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; init.creation_flags(0x0800_0000); }
        let spawned = init.output();
        assert!(spawned.is_ok(), "这台机器⛔ 有 git 可执行⇒ 这一支量不到（登记为未验证，别当绿）: {:?}", spawned.err());
        let fresh = probe_rollback(&repo);
        assert!(fresh.head.is_none(), "零 commit 的仓报出了 sha＝探针在猜: {:?}", fresh.head);
        assert_eq!(fresh.dirty, Some(false), "新 init 的仓 status 交空＝脏位该拿得到（⛔ 因 sha 拿不到而一起折成未知）");
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn handle_line_serves_the_registry_contract() {
        let root = std::env::temp_dir();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true));
        let tools = out["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), DESKTOP_TOOLS.len());
        for t in tools {
            assert!(t["surfaces"].as_array().unwrap().contains(&json!("mcp")), "mcp-server.cjs 的过滤吃这颗，缺＝白列");
            // R163-C 起写面在册：sideEffects 只⛔ 出现词表外的值；审批旗与实体一致（requiresApproval:true ⇒ 有审批路径）
            let se = t["sideEffects"].as_str().unwrap_or("?");
            assert!(se == "none" || se == "file-write" || se == "config-write" || se == "process", "sideEffects 词表外: {se}");   // process＝R250/#176 随 sys.exec 进册（契约枚举原档）
            for k in ["id", "title", "description", "schema", "perm", "sideEffects", "requiresApproval", "returns"] {
                assert!(t.get(k).is_some(), "tools/list 那颗 {k} 缺席＝agent 看到的是哑牌");
            }
        }
        // R198·这颗名字在两壳回答两个问题（全册 vs 本壳注册表）⇒ 交回 `total`＋`scope`，让 agent 分得清拿到的是哪一份。
        assert_eq!(out["result"]["total"], json!(DESKTOP_TOOLS.len()), "total 与注册表颗数分家＝那句真话变假话");
        assert_eq!(out["result"]["scope"], json!("desktop-registry"), "scope 缺席＝子集被当成全册");
        // 名册的**读写切分**由下面那颗 `registry_read_write_split_is_measured` 量（现读 5 读＋5 写），
        // 这里⛔ 再留快照——旧版这句写的是"九颗＝4 读＋5 写"，而下面 assert 的早已是 10 颗（#146 加
        // `sys.describeTool`、R201 加 `sys.selfCheck`）＝**同段两个数互相矛盾**，读者要靠猜哪颗真（849 族）。
        // 审批颗名单⛔ 在此手抄第二份（那正是 R197 抓出的 fail-open 的成因）——
        // 档位对账由下面那颗 `registry_authorization_matches_the_contract` 逐颗对契约跑。
        assert_eq!(tools.len(), 54, "注册表现读颗数漂了（posture 那句上屏话跟着这颗走）——R201 第 10 颗 sys.selfCheck；R250 第 11 颗 sys.exec/#176 逃生舱；R407 第 12 颗 bindings.materialize（W3 整链刀）；2026-11-04 §2.3 第一梯队 13-22 颗 circuits.list/res.*/compile.*/bindings.explain+audit/project.doctor；第 23-25 颗 sys.ping/getStatus/ctxSnapshot；第 26 颗 res.parseFile；第 27 颗 graph.read（契约第 65 颗＝两壳同臂）；§2.3 第二梯队 1/13 第 28 颗 circuits.toggle（写面首颗）；2/13 第 29 颗 bindings.set；3/13 第 30 颗 bindings.complete；4/13 第 31 颗 compile.completeBindings；5/13 第 32 颗 fs.rename（三档首颗真消费）；6/13 第 33 颗 fs.move；7/13 第 34 颗 fs.delete；8/13 第 35 颗 fs.duplicateFile；9/13 第 36 颗 fs.duplicateFolder；10/13 第 37 颗 fs.createFile；11/13 第 38 颗 fs.createFolder；12/13 第 39 颗 fs.import；13/13 第 40 颗 compile.compileAndShow；2026-11-06 P0-2 块A 第 41 颗 graph.cone（设计稿 §3.1 扇入/扇出锥——两壳同臂）；块C 第 42 颗 graph.loops（§3.2 组合环检测——两壳同臂）；块B 第 43 颗 graph.paths（§3.1 两点间路径——两壳同臂）；P0-3a 第 44 颗 host.getConfig（§2.2「已实现＝默认暴露」收口——RPC 臂既有，mcp 面薄壳）；P1-1a 第 45 颗 graph.drc（§3.2 文件域 DRC 连线层七规则——两壳同臂）；P1-2a 第 46 颗 graph.hierarchy（§3.3 .djs 侧层次树——两壳同臂）；P1-2b 第 47 颗 graph.impact（§3.6 变更影响面——两壳同臂）；P1-3 第 48 颗 graph.timingShape（§3.4 时序结构近似 ⛔ 签核——两壳同臂）；P2-2 第 49 颗 graph.cdc（§3.5 时钟域 CDC 候选——两壳同臂）；#13 P3-e 第 50-54 颗 user.installTool/runTool/listTools/rollbackTool/uninstallTool（USER_TOOLS §11 梯队收口——rquickjs 沙箱＋.vv/tools 落盘，两壳同臂＝shared/userToolsFixtures.json 成对夹具）");
    }

    /// 2026-11-07 块一（真机 vv-perm-tiers 实锤）：`dynamicApproval` 标的生产与消费两头钉。
    /// 病形＝桥的分档超时只吃静态 requiresApproval，工程外三档/降级警示卡（**动态**卡）的人读卡超 30s，
    /// 桥先丢回包、卡还活着、点了照落盘＝R167d 借尸还魂。钉：① listTools 给 outside_gate 名册那八颗
    /// 标 true、其余颗**缺席**（⛔ 全行 false 噪音）；② mcp-server.cjs 的 approvalSet 真吃这颗标。
    #[test]
    fn list_tools_marks_the_dynamic_approval_family_and_the_bridge_reads_it() {
        let root = std::env::temp_dir();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        let tools = out["result"]["tools"].as_array().unwrap();
        let marked: Vec<&str> = tools.iter().filter(|t| t["dynamicApproval"] == json!(true)).map(|t| t["id"].as_str().unwrap()).collect();
        let mut want: Vec<&str> = DESKTOP_TOOLS.iter().filter(|t| !outside_targets_of(t.id).is_empty()).map(|t| t.id).collect();
        want.sort();
        let mut got = marked.clone();
        got.sort();
        assert_eq!(got, want, "dynamicApproval 标族＝outside_gate 名册，一颗不差（标少＝桥超时剪人；标多＝真挂死快断被拖慢）");
        assert!(marked.len() >= 8, "八颗 fs.* 是底线（名册缩了先改这句的读数）：{marked:?}");
        assert!(tools.iter().all(|t| !(t["id"] == json!("sys.ping")) || t.get("dynamicApproval").is_none()),
            "纯读颗⛔ 带动态标（行上零噪音＝R208 同款纪律）");
        // 消费那半：桥的 approvalSet 过滤必须真含这颗标（串扫描＝approval.rs 那颗窗钉的同款手法）
        let shim = include_str!("../../mcp/mcp-server.cjs");
        assert!(shim.contains("t.requiresApproval || t.dynamicApproval"),
            "桥的分档超时没吃 dynamicApproval＝动态卡的人读卡时间仍被 30s 剪掉（R167d 那族）");
    }

    /// 2026-11-04 §2.3 第一梯队 1/15（circuits.list）：根表 circuits 段**现读排序**＋表缺席＝空名单（读面⛔ 拒）。
    /// 反向自证三格：摘掉分发臂＝`every_registry_tool_has_a_dispatch_arm` 红；名册差一颗＝
    /// `desktop_replies_carry_the_keys_their_cards_declare` 的 unlisted 红；读错/不排序＝本格红。
    #[test]
    fn circuits_list_reads_the_root_table_sorted() {
        let root = std::env::temp_dir().join(format!("vv-cir-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 档一：表缺席＝空名单（⛔ 拿"没有表"当错误拒）
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"circuits.list"}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["result"], json!({ "circuits": [] }), "空根要交空名单: {out}");
        // 档二：真名单要排序（与扩展壳 `[...set].sort()` 同口径）；非字符串元照 `.map(String)` 折串
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":["b.djs","a.djs",7],"bindings":{}}"#).unwrap();
        let out2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"circuits.list"}"#, &mut fake(true))).unwrap();
        assert_eq!(out2["result"], json!({ "circuits": ["7", "a.djs", "b.djs"] }), "排序/折串口径漂了: {out2}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// §2.3 第二梯队 1/13（circuits.toggle）：一颗动作**两本账**同翻——根表 circuits（契约「名单」＝
    /// circuits.list/扩展壳同一份）与桌面自家目录表 roles（画布消费那本）。
    /// 反向自证：摘臂＝`every_registry_tool_has_a_dispatch_arm` 红；名册差一颗＝faces 尺 unlisted 红；
    /// 只翻一本/翻反/四格拒单错＝本格红。
    #[test]
    fn circuits_toggle_flips_both_ledgers() {
        let root = std::env::temp_dir().join(format!("vv-ctg-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("half.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join("sub").join("part.djs"), r#"{"cells":[]}"#).unwrap();
        let fire = |uri: &str, id: u64| -> Value {
            // 写面颗要走 FacesHost（它才接生产臂 circuits_toggle_at 真落盘）；FakeHost 对写面一律 ⛔ 落盘拒。
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":{id},"tool":"circuits.toggle","args":{{"uri":"{uri}"}}}}"#), &mut host)).unwrap()
        };
        // 档一：根目录档 part→circuit——回包 isCircuit:true；根表 circuits 含它；同一颗档里 roles 也记 circuit
        // （doc 在根 ⇒ 两本账落同一颗 .verilogviz.json——顺序写＋现读回环在本格里就是证人）
        let out = fire("half.djs", 1);
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["result"], json!({ "isCircuit": true }), "翻面回包只带契约那颗键: {out}");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["circuits"], json!(["half.djs"]), "根表名单没添上: {meta}");
        assert_eq!(meta["roles"]["half.djs"], json!("circuit"), "桌面画布那本没跟着翻（只翻一本＝两尺互撒谎）: {meta}");
        // 档二：再翻回 part——isCircuit:false；circuits 摘净；roles 记 part（显式写回＝set_doc_role_at 同形）
        let out2 = fire("half.djs", 2);
        assert_eq!(out2["result"], json!({ "isCircuit": false }), "翻回环第二翻撒谎: {out2}");
        let meta2: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta2["circuits"], json!([]), "翻回部件后名单还留着它: {meta2}");
        assert_eq!(meta2["roles"]["half.djs"], json!("part"));
        // 档三：子目录档——circuits 记**根相对**全名（sub/part.djs），roles 记**本层相对**名（part.djs 进 sub/ 那张表）
        let out3 = fire("sub/part.djs", 3);
        assert_eq!(out3["result"]["isCircuit"], json!(true));
        let rootmeta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(rootmeta["circuits"], json!(["sub/part.djs"]), "根表要记根相对全名（circuits.list 那把尺读这颗）: {rootmeta}");
        assert!(rootmeta.get("roles").is_none() || rootmeta["roles"].get("part.djs").is_none(),
            "子目录档的角色⛔ 落根表（本层表才是它的账）: {rootmeta}");
        let submeta: Value = serde_json::from_str(&std::fs::read_to_string(root.join("sub").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(submeta["roles"]["part.djs"], json!("circuit"), "本层表没记上（桌面画布读不到＝翻了白翻）: {submeta}");
        // 档四：四格拒单——源码档 BAD_REQUEST／幻影档 NOT_FOUND／穿越 BAD_ARGS／跳目录 BAD_REQUEST（同族同判据）
        let bad_ext = fire("top.v", 4);
        assert_eq!(bad_ext["code"], json!("BAD_REQUEST"), "源码档翻面该拒（部件角色是画布域身份）: {bad_ext}");
        let ghost = fire("ghost.djs", 5);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "不在盘的档进名单＝垃圾条目: {ghost}");
        let esc = fire("../outside.djs", 6);
        assert_eq!(esc["code"], json!("BAD_ARGS"), "穿越＝调用方写错: {esc}");
        let abs = fire("D:/elsewhere/x.djs", 7);
        assert_eq!(abs["code"], json!("BAD_ARGS"), "绝对路径焊死工程内（这颗无工程外面）: {abs}");
        let excl = fire("node_modules/dep.djs", 8);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "跳目录集里的档⛔ 归这颗翻面: {excl}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// §2.3 第二梯队 2/13（bindings.set）：设值（层相对化）／删键（part 三态空）／表缺席照建——
    /// 扩展壳 setBindingInDir 逐条镜像。反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；
    /// 相对化错/删键态错/四格拒单错＝本格红。
    #[test]
    fn bindings_set_writes_layer_relative_and_deletes_on_null() {
        let root = std::env::temp_dir().join(format!("vv-bset-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        let fire = |args: Value, id: u64| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "bindings.set", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：根表设值——回包契约三键；值原样（同层剥前缀＝裸名）
        let out = fire(json!({ "celltype": "adder", "part": "adder.v" }), 1);
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["result"], json!({ "ok": true, "dir": "/", "file": ".verilogviz.json" }), "回包与契约脸分家: {out}");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["bindings"]["adder"], json!("adder.v"), "根表那条没落: {meta}");
        // 档二：子目录层设跨层值——`shared/x.djs` 落进 sub/ 那张表＝`../shared/x.djs`（layer_value 同一颗主人）
        let out2 = fire(json!({ "dir": "sub", "celltype": "x", "part": "shared/x.djs" }), 2);
        assert_eq!(out2["result"]["dir"], json!("sub"));
        let sub: Value = serde_json::from_str(&std::fs::read_to_string(root.join("sub").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(sub["bindings"]["x"], json!("../shared/x.djs"), "跨层值没按层相对化: {sub}");
        // 档三：删键三态——part:null／part 缺席／part:"" 都是删（契约「null/空＝删」）
        for (id, args) in [(3, json!({ "celltype": "adder", "part": Value::Null })), (4, json!({ "celltype": "adder" })), (5, json!({ "celltype": "adder", "part": "" }))] {
            // 每轮先重设再删（缺席/空串两态删的是同一颗键）
            if id > 3 { let _ = fire(json!({ "celltype": "adder", "part": "adder.v" }), 90 + id); }
            let d = fire(args, id);
            assert_eq!(d["ok"], json!(true), "删键那枪没走成: {d}");
            let m: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
            assert!(m["bindings"].get("adder").is_none(), "part 空态没删键（id={id}）: {m}");
        }
        // 档四：删一颗不在场的键也照建空表（扩展壳 writeMeta 无条件落——镜像照收，⛔ 省掉那次写）
        let fresh = std::env::temp_dir().join(format!("vv-bset2-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&fresh).unwrap();
        let mut host = FacesHost { allow: true, root: fresh.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
        let d0: Value = serde_json::from_str(&handle_line(&fresh,
            r#"{"id":9,"tool":"bindings.set","args":{"celltype":"ghost","part":null}}"#, &mut host)).unwrap();
        assert_eq!(d0["ok"], json!(true));
        assert!(fresh.join(".verilogviz.json").is_file(), "删不在场的键＝扩展壳也建空表（镜像照收）");
        // 档五：拒单——dir 穿越 BAD_ARGS／dir 踩跳目录集 BAD_REQUEST／缺 celltype BAD_ARGS（名册闸）／part 类型错 BAD_ARGS（类型闸）
        let esc = fire(json!({ "dir": "../x", "celltype": "a" }), 10);
        assert_eq!(esc["code"], json!("BAD_ARGS"), "dir 穿越: {esc}");
        let excl = fire(json!({ "dir": "node_modules", "celltype": "a" }), 11);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "往依赖目录造配置档该当场拒: {excl}");
        let missing = fire(json!({}), 12);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "缺必填 celltype: {missing}");
        let badty = fire(json!({ "celltype": "a", "part": 42 }), 13);
        assert_eq!(badty["code"], json!("BAD_ARGS"), "part 给了数字（schema 只收 string|null）: {badty}");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&fresh);
    }

    /// §2.3 第二梯队 3/13（bindings.complete）：扫描（instance_hits_full）→落表（complete_from_hits_at）组装镜像。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；写错/覆写已录/零写建表/拒单错＝本格红。
    #[test]
    fn bindings_complete_writes_only_unrecorded_hits() {
        let root = std::env::temp_dir().join(format!("vv-bcp-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        let fire = |args: Value, id: u64| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "bindings.complete", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：.v 支真写——未录实例同名兜底命中 ⇒ 落表＋回包 {written:[一颗根相对串], hits:1}
        let out = fire(json!({ "doc": "top.v" }), 1);
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["result"]["hits"], json!(1));
        assert_eq!(out["result"]["written"], json!(["top.v::adder → adder.v"]), "written 串要根相对形状（表里是本层形状）: {}", out["result"]);
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["bindings"]["top.v::adder"], json!("adder.v"), "落表键＝宿主前缀精控键: {meta}");
        // 档二：已录⛔ 覆写——同一枪再打：hits 0、written []、表一字节不动
        let before = std::fs::read_to_string(root.join(".verilogviz.json")).unwrap();
        let out2 = fire(json!({ "doc": "top.v" }), 2);
        assert_eq!(out2["result"], json!({ "written": [], "hits": 0 }), "已录还写＝顶掉用户手编那条: {out2}");
        assert_eq!(std::fs::read_to_string(root.join(".verilogviz.json")).unwrap(), before, "零写支表不该动一个字节");
        // 档三：零写⛔ 建表——无实例的文档，零写支连那颗表档都⛔ 该被造出来（R323／#201）
        let fresh = std::env::temp_dir().join(format!("vv-bcp2-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&fresh).unwrap();
        std::fs::write(fresh.join("plain.v"), "module plain; endmodule").unwrap();
        let mut host = FacesHost { allow: true, root: fresh.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
        let z: Value = serde_json::from_str(&handle_line(&fresh,
            r#"{"id":3,"tool":"bindings.complete","args":{"doc":"plain.v"}}"#, &mut host)).unwrap();
        assert_eq!(z["result"], json!({ "written": [], "hits": 0 }));
        assert!(!fresh.join(".verilogviz.json").exists(), "零写支造了颗空表档＝R323/#201 那颗病回来了");
        // 档四：.djs 支——Subcircuit 同名部件命中 ⇒ 精控键落表
        std::fs::write(root.join("c.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#).unwrap();
        std::fs::write(root.join("p1.djs"), r#"{"cells":[]}"#).unwrap();
        let d = fire(json!({ "doc": "c.djs" }), 4);
        assert_eq!(d["result"]["written"], json!(["c.djs::p1 → p1.djs"]), ".djs 支 written: {}", d["result"]);
        let meta4: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta4["bindings"]["c.djs::p1"], json!("p1.djs"));
        // 档五：拒单——doc 缺席 BAD_ARGS（名册闸）／穿越 BAD_ARGS
        let missing = fire(json!({}), 5);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "缺必填 doc: {missing}");
        let esc = fire(json!({ "doc": "../x.v" }), 6);
        assert_eq!(esc["code"], json!("BAD_ARGS"), "doc 穿越: {esc}");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&fresh);
    }

    /// §2.3 第二梯队 4/13（compile.completeBindings）：bindings.complete 同组装＋预取支＋truncated/unexpanded。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；预取/照扫/已录/拒单错＝本格红。
    /// ⚠ truncated:true 那一支（300 宿主预算耗尽）这里⛔ 造 300 颗假宿主——预算语义归 bindings_audit_* 格，
    ///    本格钉的是映射行：unexpanded==0 ⇒ truncated:false（截断支只有预算耗尽才到场）。
    #[test]
    fn compile_complete_bindings_scans_or_replays_hits() {
        let root = std::env::temp_dir().join(format!("vv-ccb-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        let fire = |args: Value, id: u64| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "compile.completeBindings", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：现扫支——未录命中 ⇒ 落一颗；回包五键（truncated:false＝预算没耗尽）
        let out = fire(json!({ "doc": "top.v" }), 1);
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["result"], json!({ "doc": "top.v", "scanned": 1, "written": 1, "truncated": false, "unexpanded": 0 }),
            "现扫支回包与契约脸分家: {}", out["result"]);
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["bindings"]["top.v::adder"], json!("adder.v"));
        // 档二：预取支（精控重放）——喂的那颗档一已录 ⇒ written:0（已录⛔ 覆写在预取支同样生效，闸在 complete_from_hits_at）；
        //   scanned 报喂进来的对数（⛔ 与 written 混）
        let out2 = fire(json!({ "doc": "top.v", "hits": [{ "ctx": "top.v", "name": "adder", "file": "adder.v" }] }), 2);
        assert_eq!(out2["result"]["written"], json!(0), "档一已录 ⇒ 预取重放该零写: {}", out2["result"]);
        assert_eq!(out2["result"]["scanned"], json!(1), "scanned＝喂进来的对数（⛔ 与 written 混）: {}", out2["result"]);
        // 档三：空 hits 数组＝照扫（扩展壳 `prefetched.length` 判据同形——[] 不是"写零颗"的意思）
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        let out3 = fire(json!({ "doc": "top.v", "hits": [] }), 3);
        assert_eq!(out3["result"]["written"], json!(1), "空 hits 该回落到现扫（⛔ 当『写零颗』）: {}", out3["result"]);
        // 档四：拒单——doc 缺席 BAD_ARGS／穿越 BAD_ARGS／hits 非数组 BAD_ARGS（类型闸）
        let missing = fire(json!({}), 4);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "缺必填 doc: {missing}");
        let esc = fire(json!({ "doc": "../x.v" }), 5);
        assert_eq!(esc["code"], json!("BAD_ARGS"), "doc 穿越: {esc}");
        let badty = fire(json!({ "doc": "top.v", "hits": "nope" }), 6);
        assert_eq!(badty["code"], json!("BAD_ARGS"), "hits 给了字符串（schema 只收 array）: {badty}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// §2.3 第二梯队 8/13（fs.duplicateFile）：同目录 (n) 去重拷／副本角色不随／非破坏颗 auto 直做。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；顺延错/roles 跟拷/三档下落错＝本格红。
    #[test]
    fn fs_duplicate_file_copies_with_dedup_and_no_role_ride() {
        let root = std::env::temp_dir().join(format!("vv-fdup-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("dup.v"), "module dup; endmodule").unwrap();
        std::fs::write(root.join("dup (2).v"), "module old; endmodule").unwrap();   // 占位 ⇒ 顺延 (3)
        std::fs::write(root.join(".verilogviz.json"), json!({ "bindings": {}, "roles": { "dup.v": "part" } }).to_string()).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.duplicateFile", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：(n) 顺延＋内容逐字节＝源；副本角色不随（roles 里⛔ 长副本那条）
        let out = fire(json!({ "uri": "dup.v" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/dup (3).v"), "顺延终名只有实现知道: {}", out["result"]);
        assert_eq!(std::fs::read_to_string(root.join("dup (3).v")).unwrap(), "module dup; endmodule", "副本内容⛔ 变");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert!(meta["roles"].get("dup (3).v").is_none(), "副本角色跟拷了（正本：默认 circuit，⛔ 随源那颗 part）: {meta}");
        // 档二：目录喂给文件颗＝BAD_REQUEST 指路 fs.duplicateFolder；幻影 NOT_FOUND；跳目录 BAD_REQUEST
        let dirshot = fire(json!({ "uri": "node_modules" }), 2, None);
        assert_eq!(dirshot["code"], json!("BAD_REQUEST"), "跳目录连「在不在盘上」都⛔ 泄漏: {dirshot}");
        let ghost = fire(json!({ "uri": "ghost.v" }), 3, None);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
        // 档三：三档——非破坏颗：ask 档工程外也要三选一（ask＝每次询问）；auto 档直做⛔ 弹票
        let outside_dir = std::env::temp_dir().join(format!("vv-fdup-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        std::fs::write(outside_dir.join("o.v"), "module o; endmodule").unwrap();
        let out_abs = outside_dir.join("o.v").to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny = fire(json!({ "uri": out_abs }), 4, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 档工程外＝三选一，摇头⛔ 拷: {deny}");
        assert!(!outside_dir.join("o (2).v").exists());
        // auto 档（写设置）：非破坏颗直做＋卡⛔ 弹（预置 deny 没机会说话）
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#).unwrap();
        let auto = fire(json!({ "uri": out_abs }), 5, Some("deny"));
        assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做: {auto}");
        assert!(auto["result"]["outsideProject"].as_str().unwrap().contains("o (2).v"), "副本落点标 outsideProject: {}", auto["result"]);
        assert!(outside_dir.join("o (2).v").is_file());
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 9/13（fs.duplicateFolder）：`x 副本`/`x 副本 (n)` 去重（⛔ `(2)` 形）／递归拷／
    /// 副本含 .djs ⇒ 副本层表缺席才建（⛔ 覆盖）／roles 不跟拷／工程外⛔ 落表／非破坏颗三档。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；副本名形错/表覆盖/外落表/档位下落错＝本格红。
    #[test]
    fn fs_duplicate_folder_copies_recursively_and_seeds_meta() {
        let root = std::env::temp_dir().join(format!("vv-fdupd-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("lib").join("sub")).unwrap();
        std::fs::write(root.join("lib").join("p.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join("lib").join("sub").join("q.v"), "module q; endmodule").unwrap();
        std::fs::write(root.join("f.v"), "module f; endmodule").unwrap();
        std::fs::create_dir_all(root.join("lib 副本")).unwrap();   // 占位 ⇒ 顺延「lib 副本 (2)」
        std::fs::write(root.join(".verilogviz.json"), json!({ "bindings": {}, "roles": { "lib/p.djs": "part" } }).to_string()).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.duplicateFolder", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：副本名＝`lib 副本 (2)`（文件夹族口语形，⛔ `lib (2)`）；递归到 sub/q.v 逐字节＝源；
        //   副本含 .djs ⇒ 副本层表缺席才建 {circuits:[],bindings:{}}；根表 roles ⛔ 长副本条目
        let out = fire(json!({ "uri": "lib" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/lib 副本 (2)"), "副本名只有实现知道: {}", out["result"]);
        assert_eq!(std::fs::read_to_string(root.join("lib 副本 (2)").join("sub").join("q.v")).unwrap(), "module q; endmodule", "递归拷⛔ 变");
        let copy_meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join("lib 副本 (2)").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(copy_meta, json!({ "circuits": [], "bindings": {} }), "副本层表＝缺席才建空壳: {copy_meta}");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert!(meta["roles"].as_object().unwrap().keys().all(|k| !k.contains("副本")), "副本角色跟拷了: {meta}");
        // 去重链延续：再打一枪 ⇒ `lib 副本 (3)`
        let out2 = fire(json!({ "uri": "lib" }), 2, None);
        assert!(out2["result"]["uri"].as_str().unwrap().ends_with("/lib 副本 (3)"), "顺延链: {}", out2["result"]);
        // 已有表的副本⛔ 覆盖：手写一行进 `lib 副本 (3)` 的表，再拷它 ⇒ 新副本 `lib 副本 (3) 副本`
        // （uniqueFolderName 只**追加**「副本」，⛔ 剥既有后缀——扩展壳同形），源表随拷走而一字不碰
        std::fs::write(root.join("lib 副本 (3)").join(".verilogviz.json"), json!({ "circuits": ["x"], "bindings": {}, "roles": {} }).to_string()).unwrap();
        let out3 = fire(json!({ "uri": "lib 副本 (3)" }), 3, None);
        assert!(out3["result"]["uri"].as_str().unwrap().ends_with("/lib 副本 (3) 副本"), "追加形: {}", out3["result"]);
        assert_eq!(std::fs::read_to_string(root.join("lib 副本 (3)").join(".verilogviz.json")).unwrap(),
            json!({ "circuits": ["x"], "bindings": {}, "roles": {} }).to_string(), "源表被改＝拷还得连表一起拷（⛔ 覆盖是**副本**那条纪律，源一字不碰）");
        let m4: Value = serde_json::from_str(&std::fs::read_to_string(root.join("lib 副本 (3) 副本").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(m4["circuits"], json!(["x"]), "表随拷贝走（拷的就是整目录），ensure_dir_meta 只在缺席时补——这里表已在＝⛔ 重置成空壳: {m4}");
        // 档二：文件喂目录颗＝BAD_REQUEST 指路 fs.duplicateFile；幻影 NOT_FOUND；跳目录 BAD_REQUEST（连在场都⛔ 泄漏）
        let fileshot = fire(json!({ "uri": "f.v" }), 4, None);
        assert_eq!(fileshot["code"], json!("BAD_REQUEST"), "{fileshot}");
        assert!(fileshot["message"].as_str().unwrap().contains("fs.duplicateFile"), "指路文案: {fileshot}");
        let ghost = fire(json!({ "uri": "ghostdir" }), 5, None);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
        let excl = fire(json!({ "uri": "node_modules" }), 6, None);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "跳目录连「在不在盘上」都⛔ 泄漏: {excl}");
        // 档三：工程外三档——ask 摇头⛔ 动盘；session 放行＋outsideProject＋工程外副本⛔ 落表；auto 非破坏直做⛔ 弹票
        let outside_dir = std::env::temp_dir().join(format!("vv-fdupd-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(outside_dir.join("olib")).unwrap();
        std::fs::write(outside_dir.join("olib").join("w.djs"), r#"{"cells":[]}"#).unwrap();
        let out_abs = outside_dir.join("olib").to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny = fire(json!({ "uri": out_abs }), 7, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 档工程外＝三选一，摇头⛔ 拷: {deny}");
        assert!(!outside_dir.join("olib 副本").exists());
        let sess = fire(json!({ "uri": out_abs }), 8, Some("session"));
        assert_eq!(sess["ok"], json!(true), "{sess}");
        assert!(sess["result"]["outsideProject"].as_str().unwrap().contains("olib 副本"), "副本落点标 outsideProject: {}", sess["result"]);
        assert!(outside_dir.join("olib 副本").join("w.djs").is_file());
        assert!(!outside_dir.join("olib 副本").join(".verilogviz.json").exists(), "工程外副本⛔ 落层表（工程内的账）");
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#).unwrap();
        let auto = fire(json!({ "uri": out_abs }), 9, Some("deny"));
        assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做（预置 deny 没机会说话）: {auto}");
        assert!(outside_dir.join("olib 副本 (2)").is_dir());
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 10/13（fs.createFile）：模板逐字／自动补后缀／(n) 去重／子目录一并建／沙盒支落表＋
    /// 双推送／消毒空 BAD_REQUEST／枚举外值同形静默 verilog／回包脸 {uri}（⛔ ok 键）／工程外三档。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；模板差一字/落了 ok 键/外落表/档位下落错＝本格红。
    #[test]
    fn fs_create_file_templates_dedups_and_seeds_meta() {
        let root = std::env::temp_dir().join(format!("vv-fnew-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.createFile", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一（verilog 缺省支）：模板逐字（stem＝名去后缀）；回包 {uri} ⛔ ok 键（契约脸）
        let out = fire(json!({ "name": "newmod" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/newmod.v"), "{out}");
        assert!(out["result"].get("ok").is_none(), "契约脸⛔ ok 键（⛔ 顺手补＝两壳两张脸）: {}", out["result"]);
        assert_eq!(std::fs::read_to_string(root.join("newmod.v")).unwrap(),
            "module newmod (\n    // input  a,\n    // output y\n);\n\nendmodule\n", "最小模板逐字镜像");
        // (n) 去重对目标目录判；模板 stem 用**去重前**的名（正本就是这颗）
        let out2 = fire(json!({ "name": "newmod" }), 2, None);
        assert!(out2["result"]["uri"].as_str().unwrap().ends_with("/newmod (2).v"), "{out2}");
        assert!(std::fs::read_to_string(root.join("newmod (2).v")).unwrap().starts_with("module newmod ("), "stem＝去重前名: {}", out2["result"]);
        // 子路径一并建；模块名＝stem 末段（'/' 已换 '_'＝整串）
        let out3 = fire(json!({ "name": "sub/thing" }), 3, None);
        assert!(out3["result"]["uri"].as_str().unwrap().ends_with("/sub/thing.v"), "{out3}");
        assert!(std::fs::read_to_string(root.join("sub").join("thing.v")).unwrap().starts_with("module sub_thing ("), "stem 非法字符（含 /）换 _: {out3}");
        // 档二（sandbox 支）：自动补 .djs＋{"cells":[]} 逐字＋父目录层表缺席才建；已带后缀⛔ 双补
        let out4 = fire(json!({ "name": "cir", "kind": "sandbox" }), 4, None);
        assert!(out4["result"]["uri"].as_str().unwrap().ends_with("/cir.djs"), "{out4}");
        assert_eq!(std::fs::read_to_string(root.join("cir.djs")).unwrap(), r#"{"cells":[]}"#);
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta, json!({ "circuits": [], "bindings": {} }), "新电路即部件＝目录有部件就有表: {meta}");
        let out5 = fire(json!({ "name": "cir2.djs", "kind": "sandbox" }), 5, None);
        assert!(out5["result"]["uri"].as_str().unwrap().ends_with("/cir2.djs"), "已带后缀⛔ 双补: {out5}");
        // 档三（拒单与同形宽容）：消毒空＝BAD_REQUEST；枚举外 kind 与正本同形＝静默 verilog 支（⛔ 发明拒单）；
        //   跳目录名＝BAD_REQUEST（落笔前）
        let empty = fire(json!({ "name": "../" }), 6, None);
        assert_eq!(empty["code"], json!("BAD_REQUEST"), "消毒后为空: {empty}");
        let weird = fire(json!({ "name": "odd", "kind": "weird" }), 7, None);
        assert_eq!(weird["ok"], json!(true), "枚举外值同形走 verilog 支（两壳同脸）: {weird}");
        assert!(weird["result"]["uri"].as_str().unwrap().ends_with("/odd.v"));
        let excl = fire(json!({ "name": "node_modules/evil" }), 8, None);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "跳目录落点当场拒: {excl}");
        assert!(!root.join("node_modules").exists());
        // 档四（工程外三档）：ask 摇头⛔ 落笔；session 放行＋outsideProject＋沙盒支工程外⛔ 落表；auto 非破坏直做
        let outside_dir = std::env::temp_dir().join(format!("vv-fnew-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        let out_abs = outside_dir.to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny = fire(json!({ "name": "x", "dir": out_abs }), 9, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
        assert!(!outside_dir.join("x.v").exists());
        let sess = fire(json!({ "name": "c", "kind": "sandbox", "dir": out_abs }), 10, Some("session"));
        assert_eq!(sess["ok"], json!(true), "{sess}");
        assert!(sess["result"]["outsideProject"].as_str().unwrap().ends_with("/c.djs"), "落点标 outsideProject: {}", sess["result"]);
        assert!(outside_dir.join("c.djs").is_file());
        assert!(!outside_dir.join(".verilogviz.json").exists(), "工程外落点⛔ 落层表（工程内的账）");
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#).unwrap();
        let auto = fire(json!({ "name": "y", "dir": out_abs }), 11, Some("deny"));
        assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做（预置 deny 没机会说话）: {auto}");
        assert!(outside_dir.join("y.v").is_file());
        // 档五（2026-11-07 块一，真机 vv-perm-tiers 实锤）：目标目录不在盘上＝NOT_FOUND 如实说＋指给
        // fs.createFolder（与 fs.move 同句同码）——旧形裸落笔撞 os error 3 折 HANDLER_ERROR 顶缸。
        let nodir = fire(json!({ "name": "z", "dir": "no/such/dir" }), 12, None);
        assert_eq!(nodir["code"], json!("NOT_FOUND"), "目录不在盘上要如实说: {nodir}");
        assert!(nodir["message"].as_str().unwrap().contains("目标目录 no/such/dir 不在盘上（建夹是 fs.createFolder 的活）"), "{nodir}");
        assert!(!root.join("no").exists(), "拒了⛔ 顺手建半层");
        let missing_abs = format!("{out_abs}/deeper");
        let nodir_out = fire(json!({ "name": "w", "dir": missing_abs }), 13, Some("session"));
        assert_eq!(nodir_out["code"], json!("NOT_FOUND"), "工程外缺目录同码: {nodir_out}");
        assert!(nodir_out["message"].as_str().unwrap().contains("不在盘上（建夹是 fs.createFolder 的活）"), "{nodir_out}");
        assert!(!outside_dir.join("deeper").exists());
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 11/13（fs.createFolder）：段级消毒／幂等递归建／文件占名 HANDLER_ERROR／
    /// 消毒空 BAD_REQUEST／回包脸 {uri}（⛔ ok 键）／工程外三档。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；逃逸段没摘/幂等变拒/档位下落错＝本格红。
    #[test]
    fn fs_create_folder_sanitizes_and_is_idempotent() {
        let root = std::env::temp_dir().join(format!("vv-fmkdir-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("blocker.v"), "module b; endmodule").unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.createFolder", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：多段递归建＋逃逸段摘走（`a/../b` ⇒ `a/b`？——⛔：`..` 段被摘掉＝`a/b` 落在 a 下，⛔ 逃根）
        let out = fire(json!({ "name": "libs/rtl" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/libs/rtl"), "{out}");
        assert!(out["result"].get("ok").is_none(), "契约脸⛔ ok 键: {}", out["result"]);
        assert!(root.join("libs").join("rtl").is_dir());
        let esc = fire(json!({ "name": "../outside" }), 2, None);
        assert_eq!(esc["ok"], json!(true), ".. 段摘掉＝落根下 outside（⛔ 逃出去）: {esc}");
        assert!(root.join("outside").is_dir());
        // 档一补（台账移交⑦）：段级 trim＝正本 createFolder 的 `.map((p) => p.trim())` 同口径——
        // 段首尾空白先摘干净再建；只整串 trim 的旧形会把 `b` 建成 ` b`（前导空格目录＝两壳两棵树）。
        let trimmed = fire(json!({ "name": "trimmed / leaf " }), 10, None);
        assert_eq!(trimmed["ok"], json!(true), "{trimmed}");
        assert!(trimmed["result"]["uri"].as_str().unwrap().ends_with("/trimmed/leaf"), "段级 trim 与正本 createFolder 同口径: {trimmed}");
        assert!(root.join("trimmed").join("leaf").is_dir());
        // 档二：幂等——再建同颗＝照样 ok（create_dir_all 同下落）；文件占名＝HANDLER_ERROR
        let again = fire(json!({ "name": "libs/rtl" }), 3, None);
        assert_eq!(again["ok"], json!(true), "已在＝no-op 成功: {again}");
        let blocked = fire(json!({ "name": "blocker.v" }), 4, None);
        assert_eq!(blocked["code"], json!("HANDLER_ERROR"), "文件占名: {blocked}");
        // 档三：消毒空＝BAD_REQUEST；跳目录名＝BAD_REQUEST（落笔前）
        let empty = fire(json!({ "name": " .. " }), 5, None);
        assert_eq!(empty["code"], json!("BAD_REQUEST"), "{empty}");
        let excl = fire(json!({ "name": "node_modules" }), 6, None);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "跳目录落点当场拒: {excl}");
        assert!(!root.join("node_modules").exists());
        // 档四：工程外三档——ask 摇头⛔ 建；session 放行＋outsideProject；auto 非破坏直做
        let outside_dir = std::env::temp_dir().join(format!("vv-fmkdir-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        let out_abs = outside_dir.to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny = fire(json!({ "name": "n", "dir": out_abs }), 7, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
        assert!(!outside_dir.join("n").exists());
        let sess = fire(json!({ "name": "n", "dir": out_abs }), 8, Some("session"));
        assert_eq!(sess["ok"], json!(true), "{sess}");
        assert!(sess["result"]["outsideProject"].as_str().unwrap().ends_with("/n"), "{sess}");
        assert!(outside_dir.join("n").is_dir());
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#).unwrap();
        let auto = fire(json!({ "name": "m", "dir": out_abs }), 9, Some("deny"));
        assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做: {auto}");
        assert!(outside_dir.join("m").is_dir());
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 12/13（fs.import）：域过滤缺省 v/sv/djs／(n) 去重／.djs 落表（仅工程内）／
    /// written 根相对⇔绝对斜杠／空源／拷失败 HANDLER_ERROR（⛔ 发明 NOT_FOUND）／exts 定制与 csv 死支／
    /// 工程外三档（破坏性＝auto 逐枪）／跳目录闸（⑧ 两壳同批补）／灾难级。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；域过滤漏/skipped 错/外落表/档位下落错/撞排除集放行＝本格红。
    #[test]
    fn fs_import_filters_dedups_and_gates_dest_dir() {
        let root = std::env::temp_dir().join(format!("vv-fimp-{}-{}", std::process::id(), audit::trace_id()));
        let src_dir = std::env::temp_dir().join(format!("vv-fimp-src-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("in")).unwrap();
        std::fs::create_dir_all(&src_dir).unwrap();
        std::fs::write(src_dir.join("a.v"), "module a; endmodule").unwrap();
        std::fs::write(src_dir.join("b.txt"), "not verilog").unwrap();
        std::fs::write(src_dir.join("c.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join("in").join("a.v"), "module old; endmodule").unwrap();   // 占位 ⇒ 顺延 (2)
        let src = |n: &str| src_dir.join(n).to_string_lossy().replace('\\', "/");
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.import", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：正常＋域过滤＋(n) 去重＋.djs 落表（仅工程内）＋written 根相对
        let out = fire(json!({ "destDir": "in", "sources": [src("a.v"), src("b.txt"), src("c.djs")] }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert_eq!(out["result"]["skipped"], json!(1), "b.txt 域外 skip: {}", out["result"]);
        assert_eq!(out["result"]["written"], json!(["in/a (2).v", "in/c.djs"]), "written＝根相对＋顺延: {}", out["result"]);
        assert_eq!(std::fs::read_to_string(root.join("in").join("a (2).v")).unwrap(), "module a; endmodule", "拷⛔ 变");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join("in").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta, json!({ "circuits": [], "bindings": {} }), ".djs 落点父目录缺席才建表: {meta}");
        assert!(!src_dir.join(".verilogviz.json").exists(), "源目录⛔ 被落表");
        // 档二：空源＝空账成功；exts 定制（只放 v ⇒ c.djs skip）；csv 串＝类型闸 BAD_ARGS（容错支闸后死路，两壳同拒）
        let none = fire(json!({ "destDir": "in", "sources": [] }), 2, None);
        assert_eq!((none["ok"].clone(), none["result"]["written"].clone()), (json!(true), json!([])), "{none}");
        let onlyv = fire(json!({ "destDir": "in", "sources": [src("c.djs")], "exts": ["v"] }), 3, None);
        assert_eq!(onlyv["result"]["skipped"], json!(1), "exts 定制: {onlyv}");
        let csv = fire(json!({ "destDir": "in", "sources": [src("a.v")], "exts": "v,sv" }), 4, None);
        assert_eq!(csv["code"], json!("BAD_ARGS"), "csv 串＝schema 只收 array（容错支是死路，两壳同拒）: {csv}");
        // 档三：幻影 destDir／幻影源＝HANDLER_ERROR（正本没有在场预检，拷失败折——⛔ 发明 NOT_FOUND）
        let gdest = fire(json!({ "destDir": "ghost-dir", "sources": [src("a.v")] }), 5, None);
        assert_eq!(gdest["code"], json!("HANDLER_ERROR"), "{gdest}");
        let gsrc = fire(json!({ "destDir": "in", "sources": [src("ghost.v")] }), 6, None);
        assert_eq!(gsrc["code"], json!("HANDLER_ERROR"), "{gsrc}");
        // 档四：工程外三档（破坏性）——ask 摇头⛔ 拷；session＝written 绝对斜杠＋outsideProject＋工程外⛔ 落表；
        //   auto 破坏性仍逐枪（deny＝NOT_APPROVED／allow＝落）；full 直做
        let out_dir = std::env::temp_dir().join(format!("vv-fimp-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&out_dir).unwrap();
        let out_abs = out_dir.to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny = fire(json!({ "destDir": out_abs, "sources": [src("a.v")] }), 7, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
        assert!(!out_dir.join("a.v").exists());
        let sess = fire(json!({ "destDir": out_abs, "sources": [src("c.djs")] }), 8, Some("session"));
        assert_eq!(sess["ok"], json!(true), "{sess}");
        assert!(sess["result"]["written"][0].as_str().unwrap().ends_with("/c.djs"), "written＝绝对斜杠: {}", sess["result"]);
        assert!(sess["result"]["outsideProject"].is_string(), "{sess}");
        assert!(out_dir.join("c.djs").is_file());
        assert!(!out_dir.join(".verilogviz.json").exists(), "工程外落点⛔ 落层表（工程内的账）");
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#).unwrap();
        outside_session_clear_for(&root);
        let auto_deny = fire(json!({ "destDir": out_abs, "sources": [src("a.v")] }), 9, Some("deny"));
        assert_eq!(auto_deny["code"], json!("NOT_APPROVED"), "auto 破坏性＝逐枪点头，摇头⛔ 拷: {auto_deny}");
        let auto_ok = fire(json!({ "destDir": out_abs, "sources": [src("a.v")] }), 10, Some("allow"));
        assert_eq!(auto_ok["ok"], json!(true), "auto 点头＝落: {auto_ok}");
        assert!(out_dir.join("a.v").is_file());
        // 档五（台账移交⑧）：跳目录闸两壳同批补——destDir 撞排除集当场 BAD_REQUEST、一颗不拷
        // （with_tail＝落点本身就是目录）；中间段撞同拒；段名是**整段相等**判（「distok」照进＝闸没按 substring 误伤）。
        let excl = fire(json!({ "destDir": "node_modules", "sources": [src("a.v")] }), 12, None);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "落进排除集目录竟放行＝幽灵档制造机: {excl}");
        assert!(!root.join("node_modules").exists(), "拒了就不许落一颗");
        let mid = fire(json!({ "destDir": "in/dist", "sources": [src("a.v")] }), 13, None);
        assert_eq!(mid["code"], json!("BAD_REQUEST"), "中间段撞同拒: {mid}");
        assert!(!root.join("in").join("dist").exists());
        std::fs::create_dir_all(root.join("distok")).unwrap();
        let okdir = fire(json!({ "destDir": "distok", "sources": [src("a.v")] }), 14, None);
        assert_eq!(okdir["ok"], json!(true), "整段相等判——「distok」该照进（闸⛔ 按 substring 误伤）: {okdir}");
        // 档六：灾难级——非 full 档 BAD_ARGS（⛔ 进三选一）
        let bad = fire(json!({ "destDir": "C:/Windows", "sources": [src("a.v")] }), 11, None);
        assert_eq!(bad["code"], json!("BAD_ARGS"), "灾难级目标当场拒: {bad}");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&src_dir);
        let _ = std::fs::remove_dir_all(&out_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 13/13（compile.compileAndShow）：推 SPA 开编译画布——via:'path'＋open 缝真发；
    /// 缺 path＝BAD_ARGS 诚实拒（桌面读不到活动编辑器，⛔ 猜）；api_rel 同判（空/绝对/穿越）；
    /// 后缀与在场**不预检**（编译错误归画布报，两壳同脸——⛔ 发明桌面闸）。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；摘 open 那发＝writes 空＝本格红。
    #[test]
    fn compile_and_show_pushes_canvas_and_refuses_editor_default() {
        let root = std::env::temp_dir().join(format!("vv-cshow-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        let fire = |args: Value, id: u64| -> (Value, Vec<String>) {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            let out = serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "compile.compileAndShow", "args": args }).to_string(), &mut host)).unwrap();
            (out, host.writes)
        };
        // 枪一：via:'path'＋open 缝真发到画布（src 原样＝api_rel 归一后的根相对名）；盘上一字节不动
        let (out, writes) = fire(json!({ "path": "top.v" }), 1);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert_eq!(out["result"], json!({ "via": "path" }), "回包脸只有 via: {out}");
        assert!(writes.iter().any(|w| w == "top.v"), "open 缝没发到 top.v: {writes:?}");
        // 枪二：缺 path＝BAD_ARGS 诚实拒（via:'activeEditor' 支在桌面没有对应物，⛔ 猜一颗）＋open ⛔ 发
        let (no, writes2) = fire(json!({}), 2);
        assert_eq!(no["code"], json!("BAD_ARGS"), "{no}");
        assert!(no["message"].as_str().unwrap().contains("读不到活动编辑器"), "诚实拒那句要说出为什么: {no}");
        assert!(writes2 == vec!["compile.compileAndShow".to_string()], "拒单⛔ 推画布（writes 只剩分发登记那颗名）: {writes2:?}");
        // 枪三：形状闸同 api_rel——空串/绝对形/盘符/`..` 穿越都 BAD_ARGS
        for bad in ["", "D:/x/top.v", "/posix/top.v", "../escape.v", "sub/../../escape.v"] {
            let (b, _) = fire(json!({ "path": bad }), 3);
            assert_eq!(b["code"], json!("BAD_ARGS"), "坏形状 {bad:?} 该当场拒: {b}");
        }
        // 枪四：后缀与在场**不预检**——正本只走 relOrBadArgs（编译错误归画布报），幻影与域外后缀照样推
        for ok_path in ["ghost.v", "notes.txt"] {
            let (o, w) = fire(json!({ "path": ok_path }), 4);
            assert_eq!(o["ok"], json!(true), "幻影/域外名也推画布（两壳同脸）: {o}");
            assert!(w.iter().any(|x| x == ok_path));
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// §2.3 第二梯队 7/13（fs.delete）：先快照后删（工程内）／降级卡（快照不可用支）／随迁清／三档。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；留版缺槽/降级不弹/随迁漏清/档位下落错＝本格红。
    #[test]
    fn fs_delete_snapshots_then_deletes_and_cards_degraded() {
        let root = std::env::temp_dir().join(format!("vv-fdel-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("dir1")).unwrap();
        std::fs::write(root.join("del.v"), "module del; endmodule").unwrap();
        std::fs::write(root.join("dir1").join("a.v"), "module a; endmodule").unwrap();
        std::fs::write(root.join("dir1").join("b.v"), "module b; endmodule").unwrap();
        std::fs::write(root.join("doc.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join(".verilogviz.json"), json!({
            "circuits": ["dir1"],
            "bindings": { "top.v::a1": "del.v", "top.v::a2": "dir1/a.v" },
            "roles": { "doc.djs": "circuit" }
        }).to_string()).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.delete", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：文件删＝留版在先——回包 snapshot 是槽号；网里那版读得出原文；绑定值随清；roles 随清
        let out = fire(json!({ "uri": "del.v" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        let seq = out["result"]["snapshot"].as_u64().expect("工程内删＝留版槽号（⛔ null）");
        assert!(!root.join("del.v").exists(), "盘上没删");
        let slot = root.join(".vv").join("snapshots").join(seq.to_string()).join("del.v");
        assert_eq!(std::fs::read_to_string(&slot).unwrap(), "module del; endmodule", "网里那版就是原文（删错了退得回来）");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert!(meta["bindings"].get("top.v::a1").is_none(), "指向被删档的绑定没清: {meta}");
        assert_eq!(meta["bindings"]["top.v::a2"], json!("dir1/a.v"), "别档的绑定⛔ 动: {meta}");
        // 档二：目录删＝同一 seq 整树留版；前缀族群随清（值/键/circuits）
        let out2 = fire(json!({ "uri": "dir1" }), 2, None);
        let seq2 = out2["result"]["snapshot"].as_u64().unwrap();
        assert!(!root.join("dir1").exists(), "目录没删");
        assert_eq!(std::fs::read_to_string(root.join(".vv").join("snapshots").join(seq2.to_string()).join("dir1").join("a.v")).unwrap(),
            "module a; endmodule", "整树同一 seq 逐档留版");
        let meta2: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert!(meta2["bindings"].get("top.v::a2").is_none(), "前缀族群的值没清: {meta2}");
        assert_eq!(meta2["circuits"], json!([]), "circuits 族群没清: {meta2}");
        // 档三：.djs 删除＝roles 孤儿随清（桌面自家那本）
        let out3 = fire(json!({ "uri": "doc.djs" }), 3, None);
        assert_eq!(out3["ok"], json!(true));
        let meta3: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert!(meta3["roles"].get("doc.djs").is_none() || meta3.get("roles").is_none(), "删了文档留了角色＝孤儿: {meta3}");
        // 档四：降级支——目录成员颗数超帽（401 > COPY_FILES_CAP 400）⇒ 警示卡；摇头＝NOT_APPROVED 盘上一字节不动；
        //   点头＝**无网**删＋snapshot:null＋snapshotDegraded 说透（降级那句「没有回退网兜底」必须是真的——
        //   ⛔ 喊了降级又悄悄留版＝假警示）。桌面网无单颗字节帽：大文件照留版（比扩展壳 2MB 帽更宽，在册分岔）。
        std::fs::create_dir_all(root.join("bigdir")).unwrap();
        for i in 0..=crate::protocol::COPY_FILES_CAP {
            std::fs::write(root.join("bigdir").join(format!("f{i}.v")), "").unwrap();
        }
        let deny = fire(json!({ "uri": "bigdir" }), 4, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "降级摇头: {deny}");
        assert!(root.join("bigdir").join("f0.v").is_file(), "摇头后盘上⛔ 动");
        let ok4 = fire(json!({ "uri": "bigdir" }), 5, Some("allow"));
        assert_eq!(ok4["ok"], json!(true), "{ok4}");
        assert!(ok4["result"]["snapshot"].is_null() && ok4["result"]["snapshotDegraded"].as_str().unwrap().contains("超帽"),
            "降级删＝没网兜＋degraded 说透（⛔ 静默）: {}", ok4["result"]);
        assert!(!root.join("bigdir").exists());
        // 档五：三档——工程外目标：ask 摇头⛔ 动；session 放行＋永久删＋snapshot 恒 null（网只兜工程内）＋outsideProject
        let outside_dir = std::env::temp_dir().join(format!("vv-fdel-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        std::fs::write(outside_dir.join("x.v"), "module x; endmodule").unwrap();
        let out_abs = outside_dir.join("x.v").to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        let deny5 = fire(json!({ "uri": out_abs }), 6, Some("deny"));
        assert_eq!(deny5["code"], json!("NOT_APPROVED"), "ask 摇头: {deny5}");
        assert!(outside_dir.join("x.v").is_file());
        let ok5 = fire(json!({ "uri": out_abs }), 7, Some("session"));
        assert_eq!(ok5["ok"], json!(true));
        assert!(ok5["result"]["snapshot"].is_null(), "工程外⛔ 留版（那颗⛔ 是这颗工程的账）: {}", ok5["result"]);
        assert!(ok5["result"]["outsideProject"].as_str().unwrap().contains("x.v"));
        assert!(!outside_dir.join("x.v").exists());
        // 档六：拒单——幻影 NOT_FOUND／跳目录 BAD_REQUEST／缺参 BAD_ARGS
        let ghost = fire(json!({ "uri": "ghost.v" }), 8, None);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
        let excl = fire(json!({ "uri": "node_modules" }), 9, None);
        assert_eq!(excl["code"], json!("BAD_REQUEST"), "删依赖目录当场拒: {excl}");
        let missing = fire(json!({}), 10, None);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "{missing}");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 6/13（fs.move）：(n) 去重／自环拒／原地 no-op／随迁／三档（src+destDir 双域）。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；去重错/自环漏/no-op 白跑/随迁漏＝本格红。
    #[test]
    fn fs_move_dedups_and_gates_both_ends() {
        let root = std::env::temp_dir().join(format!("vv-fmv-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("dst")).unwrap();
        std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
        std::fs::write(root.join("dst").join("a.v"), "module olda; endmodule").unwrap();   // 占位 ⇒ (2) 顺延
        std::fs::write(root.join(".verilogviz.json"), json!({ "bindings": { "top.v::a1": "a.v" } }).to_string()).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.move", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：文件跨目录移＋重名顺延——落进 dst/a (2).v；绑定值随迁到新位
        let out = fire(json!({ "src": "a.v", "destDir": "dst" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/dst/a (2).v"), "(n) 去重的终名只有实现知道: {}", out["result"]);
        assert!(root.join("dst").join("a (2).v").is_file() && !root.join("a.v").exists(), "盘上没搬对");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["bindings"]["top.v::a1"], json!("dst/a (2).v"), "跨目录移绑定值没随迁: {meta}");
        // 档二：原地 no-op——destDir＝源的父目录 ⇒ 回源址，盘上⛔ 多一颗顺延
        std::fs::write(root.join("stay.v"), "module stay; endmodule").unwrap();
        let no = fire(json!({ "src": "stay.v", "destDir": "" }), 2, None);
        assert_eq!(no["ok"], json!(true));
        assert!(no["result"]["uri"].as_str().unwrap().ends_with("/stay.v"), "原地＝回源址: {}", no["result"]);
        assert!(!root.join("stay (2).v").exists(), "原地移动造了颗顺延＝审查缺陷 #5 回来了");
        // 档三：目录自环——把 dst 移进 dst/sub 形状的子目录当场拒
        std::fs::create_dir_all(root.join("ring").join("sub")).unwrap();
        let ring = fire(json!({ "src": "ring", "destDir": "ring/sub" }), 3, None);
        assert_eq!(ring["code"], json!("BAD_REQUEST"), "目录移进自己子树该拒: {ring}");
        // 档四：幻影源 NOT_FOUND／幻影落点目录 NOT_FOUND／缺参 BAD_ARGS
        let ghost = fire(json!({ "src": "ghost.v", "destDir": "dst" }), 4, None);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
        let ghostdir = fire(json!({ "src": "stay.v", "destDir": "no-such-dir" }), 5, None);
        assert_eq!(ghostdir["code"], json!("NOT_FOUND"), "落点目录不在: {ghostdir}");
        let missing = fire(json!({ "src": "stay.v" }), 6, None);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "缺 destDir: {missing}");
        // 档五：三档——工程外源移进工程（破坏性）：ask 拒绝⛔ 动盘；ask session 放行；auto 警示卡点头放行
        let outside_dir = std::env::temp_dir().join(format!("vv-fmv-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        std::fs::write(outside_dir.join("in.v"), "module inn; endmodule").unwrap();
        let out_src = outside_dir.join("in.v").to_string_lossy().replace('\\', "/");
        outside_session_clear_for(&root);
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        let _ = std::fs::remove_file(root.join(".vscode").join("settings.json"));   // ask 档
        let deny = fire(json!({ "src": out_src, "destDir": "dst" }), 7, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
        assert!(outside_dir.join("in.v").is_file(), "摇头后源还在（⛔ 动了）");
        let ses = fire(json!({ "src": out_src, "destDir": "dst" }), 8, Some("session"));
        assert_eq!(ses["ok"], json!(true), "{ses}");
        assert!(ses["result"]["outsideProject"].as_str().unwrap().contains("dst/in.v"), "工程外源移进来＝产物标 outsideProject: {}", ses["result"]);
        assert!(root.join("dst").join("in.v").is_file() && !outside_dir.join("in.v").exists(), "盘账不对");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队 5/13（fs.rename）：同目录改名＋全表层随迁＋roles 跟键＋**三档真消费**。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；随迁漏一路/拒单错/档位下落错/审计没记＝本格红。
    #[test]
    fn fs_rename_migrates_bindings_and_consumes_three_tiers() {
        let root = std::env::temp_dir().join(format!("vv-fren-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("lib")).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        std::fs::write(root.join("lib").join("part.djs"), r#"{"cells":[]}"#).unwrap();
        // 根表：circuits 名单含 adder.v 与 lib；bindings 有指向 adder.v 的值与一颗宿主在 lib/ 里的前缀键；
        // roles 段放一颗 part.djs 的角色（桌面自家那本）
        std::fs::write(root.join(".verilogviz.json"), json!({
            "circuits": ["adder.v", "lib"],
            "bindings": { "top.v::a1": "adder.v", "lib/part.djs::x": "lib/part.djs" },
            "roles": { "lib/part.djs": "circuit" }
        }).to_string()).unwrap();
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.rename", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 档一：文件改名——值随迁（顶层裸名）；circuits 精确名单随迁；roles 那颗不动（改的是 .v 不是文档）
        let out = fire(json!({ "uri": "adder.v", "newName": "sum.v" }), 1, None);
        assert_eq!(out["ok"], json!(true), "{out}");
        assert!(out["result"]["uri"].as_str().unwrap().ends_with("/sum.v"), "uri＝绝对斜杠形落点: {}", out["result"]);
        assert!(root.join("sum.v").is_file() && !root.join("adder.v").exists(), "盘上没搬");
        let meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta["bindings"]["top.v::a1"], json!("sum.v"), "绑定值没随迁: {meta}");
        assert_eq!(meta["circuits"], json!(["sum.v", "lib"]), "circuits 精确名单没随迁: {meta}");
        assert_eq!(meta["roles"]["lib/part.djs"], json!("circuit"), "别档的 roles 不该被这颗动: {meta}");
        // 档二：目录改名——前缀族群随迁（值/前缀键/circuits）；roles 的键是**本层相对名**＝跟着夹走天然正确，⛔ 改写
        let out2 = fire(json!({ "uri": "lib", "newName": "core" }), 2, None);
        assert_eq!(out2["ok"], json!(true), "{out2}");
        let meta2: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta2["bindings"]["core/part.djs::x"], json!("core/part.djs"), "前缀键宿主段没随迁: {meta2}");
        assert_eq!(meta2["circuits"], json!(["sum.v", "core"]), "circuits 族群没随迁: {meta2}");
        let core_meta: Value = serde_json::from_str(&std::fs::read_to_string(root.join("core").join(".verilogviz.json")).unwrap_or_default())
            .unwrap_or(json!({}));
        let _ = core_meta; // lib/ 没有自己的表（roles 在根表）——这颗只证明⛔ 凭空建表
        assert!(!root.join("core").join(".verilogviz.json").exists(), "目录改名⛔ 给夹里凭空建表");
        // 档三：roles 跟键（文档自己改名）——把 core/part.djs 改名，同层 roles 键跟到芯名
        //   先把 roles 挪进夹里的表才像样：手工摆一颗 core/.verilogviz.json
        std::fs::write(root.join("core").join(".verilogviz.json"), json!({ "bindings": {}, "roles": { "part.djs": "circuit" } }).to_string()).unwrap();
        let out3 = fire(json!({ "uri": "core/part.djs", "newName": "chip.djs" }), 3, None);
        assert_eq!(out3["ok"], json!(true));
        let cmeta: Value = serde_json::from_str(&std::fs::read_to_string(root.join("core").join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(cmeta["roles"]["chip.djs"], json!("circuit"), "roles 键没跟到芯名（画布会把这颗当 part）: {cmeta}");
        assert!(cmeta["roles"].get("part.djs").is_none(), "旧键没摘: {cmeta}");
        // 根表那两颗前缀键也跟着指到芯名（migrate_file_ref 全表扫）
        let meta3: Value = serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap()).unwrap();
        assert_eq!(meta3["bindings"]["core/chip.djs::x"], json!("core/chip.djs"), "跨表精确身份没跟上: {meta3}");
        // 档四：拒单四格——同名 BAD_REQUEST／占位 BAD_REQUEST／幻影 NOT_FOUND／缺参 BAD_ARGS（名册闸）
        let same = fire(json!({ "uri": "sum.v", "newName": "sum.v" }), 4, None);
        assert_eq!(same["code"], json!("BAD_REQUEST"), "同名: {same}");
        std::fs::write(root.join("occupied.v"), "").unwrap();
        let occ = fire(json!({ "uri": "sum.v", "newName": "occupied.v" }), 5, None);
        assert_eq!(occ["code"], json!("BAD_REQUEST"), "占位⛔ 静默顶替: {occ}");
        let ghost = fire(json!({ "uri": "ghost.v", "newName": "g2.v" }), 6, None);
        assert_eq!(ghost["code"], json!("NOT_FOUND"), "幻影: {ghost}");
        let missing = fire(json!({ "uri": "sum.v" }), 7, None);
        assert_eq!(missing["code"], json!("BAD_ARGS"), "缺 newName: {missing}");
        // 档五：三档实测读数（工程外目标）——另起一颗工程外目录当真目标
        let outside_dir = std::env::temp_dir().join(format!("vv-fren-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&outside_dir).unwrap();
        std::fs::write(outside_dir.join("x.v"), "module x; endmodule").unwrap();
        let out_abs = outside_dir.join("x.v").to_string_lossy().replace('\\', "/");
        // ask＋拒绝 ⇒ NOT_APPROVED（文案与扩展壳同一句），盘上一字节不动
        outside_session_clear_for(&root);
        let deny = fire(json!({ "uri": out_abs, "newName": "y.v" }), 8, Some("deny"));
        assert_eq!(deny["ok"], json!(false));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
        assert!(deny["message"].as_str().unwrap().contains("工程外目标未获授权（ask 档＝每次询问）"), "拒单文案同判据: {}", deny["message"]);
        assert!(outside_dir.join("x.v").is_file(), "摇头后盘上⛔ 动");
        // ask＋本会话允许 ⇒ 放行＋会话旗记上；回包带 outsideProject；审计那行 verdict=approved 且 note 带「工程外：」
        let ses = fire(json!({ "uri": out_abs, "newName": "y.v" }), 9, Some("session"));
        assert_eq!(ses["ok"], json!(true), "本会话允许该放行: {ses}");
        assert!(ses["result"]["outsideProject"].as_str().unwrap().ends_with("/y.v"), "outsideProject＝产物落点: {}", ses["result"]);
        assert!(outside_session_for(&root), "会话旗没记");
        assert!(outside_dir.join("y.v").is_file());
        let trace_dir = root.join(".vv").join("audit");
        let lines: Vec<Value> = std::fs::read_dir(&trace_dir).unwrap()
            .flat_map(|e| std::fs::read_to_string(e.unwrap().path()).unwrap_or_default().lines().map(|l| serde_json::from_str(l).unwrap_or(json!({}))).collect::<Vec<_>>())
            .collect();
        let line9 = lines.iter().filter(|l| l["tool"] == "fs.rename").collect::<Vec<_>>();
        assert!(line9.iter().any(|l| l["verdict"] == "approved" && l["note"].as_str().unwrap_or("").contains("工程外：")),
            "工程外点头那枪＝账上 approved＋note 工程外（回放得出来）: {lines:?}");
        // 会话旗生效 ⇒ 同 root 下一枪 ask 档读成 auto（破坏性⇒警示卡；预置 allow 放行）
        std::fs::write(outside_dir.join("m.v"), "module m; endmodule").unwrap();
        let m_abs = outside_dir.join("m.v").to_string_lossy().replace('\\', "/");
        let auto_shot = fire(json!({ "uri": m_abs, "newName": "n.v" }), 10, Some("allow"));
        assert_eq!(auto_shot["ok"], json!(true), "会话旗在位＝auto 档警示卡点头放行: {auto_shot}");
        // full 档（写设置）＋灾难级 ⇒ 闸⛔ 拦（黑名单只对 ask/auto 生效）——落点不在盘＝NOT_FOUND（证明闸放了行）
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("settings.json"), r#"{"verilogViz.mcp.allowOutsideProject":"full"}"#).unwrap();
        outside_session_clear_for(&root);
        let full_disaster = fire(json!({ "uri": "D:/no-such-dir-zzz/q.v", "newName": "r.v" }), 11, Some("deny"));
        assert_eq!(full_disaster["code"], json!("NOT_FOUND"), "full 档黑名单不拦（闸放行后才撞 NOT_FOUND；预置 deny 没机会说话）: {full_disaster}");
        // ask 档（摘掉设置）＋灾难级 ⇒ BAD_ARGS 当场（卡都不弹）
        std::fs::write(root.join(".vscode").join("settings.json"), "{}").unwrap();
        let ask_disaster = fire(json!({ "uri": "C:/", "newName": "q" }), 12, Some("session"));
        assert_eq!(ask_disaster["code"], json!("BAD_ARGS"), "ask 档灾难级当场拒: {ask_disaster}");
        assert!(ask_disaster["message"].as_str().unwrap().contains("灾难级目标"), "灾难级文案: {}", ask_disaster["message"]);
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside_dir);
        outside_session_clear_for(&root);
    }

    /// §2.3 第二梯队·权限对齐批：工程外三档闸的行为格。正本＝扩展壳 toolRegistry.ts 的
    /// outsidePermNow／disasterDirOf／argUriScopeOf／approvalWhen 四件。反向自证：档位读错／黑名单漏／
    /// 折叠错／会话旗不记／永久写不落／下落错——都在本格红；端到端（某颗真工具走它）随 fs 八颗逐颗上桌钉。
    #[test]
    fn outside_gate_three_tiers_behave() {
        let root = std::env::temp_dir().join(format!("vv-og-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::create_dir_all(root.join("in")).unwrap();
        let settings = root.join(".vscode").join("settings.json");
        let set_perm = |body: Option<&str>| {
            match body { Some(b) => std::fs::write(&settings, b).unwrap(), None => { let _ = std::fs::remove_file(&settings); } }
            outside_session_clear_for(&root);
        };
        // ① 档位读法（outsidePermNow 镜像）：未设置/false/脏值→ask；auto→auto；full 与旧布尔 true→full；会话旗→auto
        set_perm(None);
        assert_eq!(outside_perm_now(&root), OutsidePerm::Ask, "未设置＝ask（缺省每次询问）");
        for (body, want) in [
            (r#"{"verilogViz.mcp.allowOutsideProject": false}"#, OutsidePerm::Ask),
            (r#"{"verilogViz.mcp.allowOutsideProject": 42}"#, OutsidePerm::Ask),
            (r#"{"verilogViz.mcp.allowOutsideProject": "auto"}"#, OutsidePerm::Auto),
            (r#"{"verilogViz.mcp.allowOutsideProject": "full"}"#, OutsidePerm::Full),
            (r#"{"verilogViz.mcp.allowOutsideProject": true}"#, OutsidePerm::Full),
            (r#"{"verilogViz":{"mcp":{"allowOutsideProject":"auto"}}}"#, OutsidePerm::Auto),
        ] {
            set_perm(Some(body));
            assert_eq!(outside_perm_now(&root), want, "档位读法漂了: {body}");
        }
        set_perm(None);
        outside_session_mark(&root);
        assert_eq!(outside_perm_now(&root), OutsidePerm::Auto, "会话旗＝本会话内等效 auto");
        outside_session_clear_for(&root);

        // ② 黑名单（disasterDirOf 镜像）：盘符根等值／系统目录等值或之下／主目录根等值；常用目录放行
        assert!(disaster_dir_of("D:").is_some() && disaster_dir_of("d:/").is_some(), "盘符根本身（大小写/尾斜杠同挡）");
        assert!(disaster_dir_of("D:/Users/me/Desktop").is_none(), "桌面照常放行（用户原话）");
        if let Ok(sr) = std::env::var("SystemRoot") {
            let sr = sr.replace('\\', "/");
            assert!(disaster_dir_of(&sr).is_some(), "系统目录等值");
            assert!(disaster_dir_of(&format!("{sr}/System32")).is_some(), "系统目录之下");
            assert!(disaster_dir_of(&format!("{sr}x")) .is_none(), "前缀相邻但不是之下（{sr}x）");
        }
        // ③ 分域折叠（argUriScopeOf 镜像）：根相对／根内绝对→内；根外绝对／.. 穿越→外（rel＝绝对形状）
        let in_rel = arg_uri_scope(&root, "in/a.v");
        assert!(!in_rel.outside && in_rel.rel == "in/a.v", "根相对: {}", in_rel.rel);
        let root_abs = format!("{}/in/b.v", root.to_string_lossy().replace('\\', "/"));
        let in_abs = arg_uri_scope(&root, &root_abs);
        assert!(!in_abs.outside && in_abs.rel == "in/b.v", "根内绝对形折回根相对: {}", in_abs.rel);
        let out_abs = arg_uri_scope(&root, "D:/elsewhere/x.v");
        assert!(out_abs.outside && out_abs.rel == "D:/elsewhere/x.v", "根外绝对: {}", out_abs.rel);
        let esc = arg_uri_scope(&root, "../escape/v.v");
        assert!(esc.outside, "穿越＝工程外: {}", esc.rel);
        let fileuri = arg_uri_scope(&root, "file:///D:/elsewhere/y.v");
        assert!(fileuri.outside && fileuri.rel == "D:/elsewhere/y.v", "file: uri 形: {}", fileuri.rel);
        let stub = arg_uri_scope(&root, "/d:/elsewhere/z.v");
        assert!(stub.outside && stub.rel == "d:/elsewhere/z.v", "/d:/ 桩形剥前导斜杠: {}", stub.rel);

        // ④ 闸的下落（targets 册＋三档）——工具面问 fs.rename（uri，破坏性）
        let deny = |_f: &Value, _o: &str, _k: AskKind| "deny".to_string();
        // 全内 ⇒ Some 但 outside 子集空、卡免（臂拿折叠干活——闸折一遍臂⛔ 再折）
        set_perm(Some(r#"{"verilogViz.mcp.allowOutsideProject": "full"}"#));
        let inside = outside_gate(&root, "fs.rename", &json!({ "uri": "in/a.v", "newName": "b.v" }), &deny).unwrap().unwrap();
        assert!(inside.outside().is_empty() && !inside.approved_by_card && inside.scope_of("uri").unwrap().rel == "in/a.v",
            "工程内闸不收卡但折叠照交（臂要用）: {inside:?}");
        // full 档：直放不弹票；黑名单也不拦（用户原话「完全无限制」）
        let full = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &deny).unwrap().unwrap();
        assert!(!full.approved_by_card && full.outside().len() == 1, "full＝全放只记审计（卡免）");
        let full_disaster = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/", "newName": "q" }), &deny).unwrap();
        assert!(full_disaster.is_some(), "full 档黑名单不拦");
        // ask 档：灾难级⛔ 进弹窗（当场 BAD_ARGS；预置 deny 也轮不到它答）
        set_perm(None);
        let dis = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/", "newName": "q" }), &deny).unwrap_err();
        assert!(dis.starts_with("[API_BAD_ARGS]") && dis.contains("灾难级目标"), "灾难级拒单文案同判据: {dis}");
        // ask＋拒绝 ⇒ NOT_APPROVED（文案与扩展壳同一句）
        let no = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &deny).unwrap_err();
        assert!(no.starts_with("[API_NOT_APPROVED]") && no.contains("工程外目标未获授权（ask 档＝每次询问）"), "ask 拒单文案: {no}");
        // ask＋本会话允许 ⇒ 放行＋记会话旗（同一 root 下一枪读成 auto）
        let ses = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &|_, _, _| "session".into()).unwrap().unwrap();
        assert!(ses.approved_by_card && outside_session_for(&root), "本会话允许＝记会话旗");
        assert_eq!(outside_perm_now(&root), OutsidePerm::Auto, "下一枪现读＝auto");
        outside_session_clear_for(&root);
        // ask＋永久允许 ⇒ 放行＋设置落 auto（缺档＝建最小档；下一枪不弹）
        let per = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &|_, _, _| "permanent".into()).unwrap().unwrap();
        assert!(per.approved_by_card, "永久允许＝放行");
        assert_eq!(crate::protocol::raw_vv_setting(&root, "mcp.allowOutsideProject"), Some(json!("auto")), "永久允许没写进设置");
        assert_eq!(outside_perm_now(&root), OutsidePerm::Auto, "永久写后下一枪＝auto");
        // 永久写失败（坏档）⇒ HANDLER_ERROR 且本次也未放行（扩展壳同码同下落）
        set_perm(None);
        std::fs::write(&settings, "{ broken").unwrap();
        let bad = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &|_, _, _| "permanent".into()).unwrap_err();
        assert!(bad.starts_with("[API_HANDLER_ERROR]") && bad.contains("永久允许的设置写入失败"), "写失败的下落: {bad}");
        // auto 档：破坏性（rename）逐枪点头；非破坏（createFile 的 dir）直做不弹
        set_perm(Some(r#"{"verilogViz.mcp.allowOutsideProject": "auto"}"#));
        let auto_deny = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &deny).unwrap_err();
        assert!(auto_deny.starts_with("[API_NOT_APPROVED]") && auto_deny.contains("用户未批准"), "auto 破坏性摇头: {auto_deny}");
        let auto_ok = outside_gate(&root, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &|_, _, k| { assert!(matches!(k, AskKind::OutsideBinary), "auto 档是二值警示卡不是三选一"); "allow".into() }).unwrap().unwrap();
        assert!(auto_ok.approved_by_card, "auto 破坏性点头＝放行");
        let auto_free = outside_gate(&root, "fs.createFile", &json!({ "dir": "D:/scratch", "name": "n.v" }), &|_, _, _| panic!("非破坏颗 auto 档⛔ 弹票")).unwrap().unwrap();
        assert!(!auto_free.approved_by_card, "auto 非破坏＝直做（审计＋提示照走）");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// P1-①（会话授权跨工程泄漏）的根绑注入口径：A 根点过「本会话允许」⇒ 同进程换到 B 根，
    /// B 的工程外写面**必须重新弹卡**（旧形进程级 AtomicBool＝允许票漏进第二颗工程）。
    /// 反向自证：摘掉 `outside_session_for` 的比根半步（回进程级）＝B 枪被放行＝本格红。
    #[test]
    fn outside_session_grant_does_not_leak_across_roots() {
        let root_a = std::env::temp_dir().join(format!("vv-leak-a-{}-{}", std::process::id(), audit::trace_id()));
        let root_b = std::env::temp_dir().join(format!("vv-leak-b-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root_a).unwrap();
        std::fs::create_dir_all(&root_b).unwrap();
        // A 根：ask 档三选一点「本会话允许」⇒ 放行＋旗记在 A 名下；A 的下一枪现读 auto
        let ses = outside_gate(&root_a, "fs.rename", &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }), &|_, _, _| "session".into()).unwrap().unwrap();
        assert!(ses.approved_by_card && outside_session_for(&root_a), "A 根会话旗没记上");
        assert_eq!(outside_perm_now(&root_a), OutsidePerm::Auto, "A 根下一枪应读成 auto");
        // B 根：同进程、同一颗进程内旗——B 没点过头 ⇒ 仍 ask，预置摇头必须 NOT_APPROVED（泄漏的旧形会直放）
        assert!(!outside_session_for(&root_b), "B 根不该看见 A 的允许票");
        assert_eq!(outside_perm_now(&root_b), OutsidePerm::Ask, "B 根应仍是 ask（泄漏＝auto）");
        let deny_b = outside_gate(&root_b, "fs.rename", &json!({ "uri": "D:/scratch/z.v", "newName": "w.v" }), &|_, _, _| "deny".into()).unwrap_err();
        assert!(deny_b.starts_with("[API_NOT_APPROVED]"), "B 根必须重新弹卡（A 的票漏过来了）: {deny_b}");
        // B 自己点过「本会话允许」⇒ B 也放行——旗按根各记各的，⛔ 互踩
        let ses_b = outside_gate(&root_b, "fs.rename", &json!({ "uri": "D:/scratch/z.v", "newName": "w.v" }), &|_, _, _| "session".into()).unwrap().unwrap();
        assert!(ses_b.approved_by_card && outside_session_for(&root_b), "B 自己的票该认");
        outside_session_clear_for(&root_a);
        outside_session_clear_for(&root_b);
        let _ = std::fs::remove_dir_all(&root_a);
        let _ = std::fs::remove_dir_all(&root_b);
    }

    /// P1-②（junction/symlink 绕过）的注入口径：根内 junction 指向根外 ⇒ **已在盘上**的目标按真路径
    /// 重判——ask 档 createFile dir=linkdir 预置 deny 必须 NOT_APPROVED（修前按工程内直放＝⛔ 弹卡）；
    /// session 放行后落点在真目标里（写走字面路径＝OS 解析链接，判域却按真路径收了三档）；
    /// 链接本体 rename 也吃卡（保守边在册）；junction 指灾难级 ⇒ BAD_ARGS（⛔ 进三选一）。
    /// 反向自证：摘掉 canonicalize 半步＝deny 枪被直放＝本格红。写面（目标不在盘上）保持现判据。
    #[cfg(windows)]
    #[test]
    fn junction_inside_root_is_judged_by_its_real_target() {
        let root = std::env::temp_dir().join(format!("vv-junc-{}-{}", std::process::id(), audit::trace_id()));
        let out_dir = std::env::temp_dir().join(format!("vv-junc-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&out_dir).unwrap();
        // 起真 junction（mklink /J ⛔ 要管理员——junction 与 symlink 的权限不是一档）
        let link = root.join("linkdir");
        let st = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&link).arg(&out_dir).status().expect("mklink 起不了");
        assert!(st.success(), "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）");
        let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": id, "tool": "fs.createFile", "args": args }).to_string(), &mut host)).unwrap()
        };
        // 修后：dir=linkdir（在盘的 junction）按真路径算工程外——ask deny ⇒ NOT_APPROVED（修前直放）
        outside_session_clear_for(&root);
        let deny = fire(json!({ "name": "e.v", "dir": "linkdir" }), 1, Some("deny"));
        assert_eq!(deny["code"], json!("NOT_APPROVED"), "junction 指向根外必须吃三档卡: {deny}");
        assert!(!out_dir.join("e.v").exists(), "摇头后盘上一字节不动");
        // session 放行 ⇒ 落点在真目标里＋outsideProject 标着
        let ok = fire(json!({ "name": "e.v", "dir": "linkdir" }), 2, Some("session"));
        assert_eq!(ok["ok"], json!(true), "{ok}");
        assert!(out_dir.join("e.v").is_file(), "放行后落在真目标里（字面路径经链接落盘）");
        assert!(ok["result"]["outsideProject"].is_string(), "工程外标记: {}", ok["result"]);
        // 链接本体 rename 也吃卡（保守边在册：⛔ 分「操作碰不碰内容」＝第二份判据的开始）
        let mut host2 = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: Some("deny".to_string()) };
        let deny2: Value = serde_json::from_str(&handle_line(&root, &json!({ "id": 3, "tool": "fs.rename", "args": { "uri": "linkdir", "newName": "renamed" } }).to_string(), &mut host2)).unwrap();
        assert_eq!(deny2["code"], json!("NOT_APPROVED"), "链接本体也吃卡（保守边）: {deny2}");
        assert!(out_dir.exists(), "摇头后真目标原样");
        // 灾难级：junction 指向系统目录 ⇒ BAD_ARGS（⛔ 进三选一弹窗）
        let winlink = root.join("winlink");
        let st2 = std::process::Command::new("cmd").args(["/C", "mklink", "/J"]).arg(&winlink).arg(r"C:\Windows").status().unwrap();
        assert!(st2.success());
        let dis = fire(json!({ "name": "x.v", "dir": "winlink" }), 4, None);
        assert_eq!(dis["code"], json!("BAD_ARGS"), "junction 指灾难级＝当场拒（允许票开不到灾难级）: {dis}");
        let _ = std::fs::remove_dir_all(&root);   // junction 本体 remove_dir_all 只摘链接⛔ 跟进去
        let _ = std::fs::remove_dir_all(&out_dir);
    }

    /// 深度测试·面①（全工具面端到端＋边界三连·名册驱动机械扫射，⛔ 逐颗手写判据）：
    /// 每颗在册工具打三枪——① 正常（desktopReplyFaces 名册的 args/seed）⇒ ok:true；
    /// ② 类型打歪（mcpArgTypes 册第一颗 string 路径塞数字）⇒ BAD_ARGS 且信封 code/message/hint/traceId 齐；
    /// ③ 必填缺参（名册非空颗）⇒ BAD_ARGS「缺必填实参」。outside_targets_of 在册颗补第四枪＝工程外
    /// deny ⇒ NOT_APPROVED（三档消费的一格）。host.* 四颗 AppHandle 绑定的＝名册在册排除（faces 同口径）；
    /// sys.exec 走真臂（run_shell＝生产那颗，命令是无害 echo）。耗时 µs 逐行打印＝报告证据，断言才是判据。
    /// 反向自证：摘掉②的类型闸＝全册 40 颗的 BAD_ARGS 行全变 ok＝本格红（与 mcpArgTypes 尺同族）。
    #[test]
    fn deep_sweep_boundary_trio_all_tools() {
        let _coord = crate::user_tools::TEST_COORD.lock().unwrap();   // 同上：user.* 五颗的种子/真装动全进程册
        use std::time::Instant;
        struct SweepHost { inner: FacesHost }
        impl BridgeHost for SweepHost {
            fn approval(&mut self, t: &str, f: &Value) -> bool { self.inner.approval(t, f) }
            fn current_doc(&self) -> Option<String> { None }
            fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
                if t == "sys.exec" { return run_shell(&self.inner.root, a).map(|v| (v, false)); }
                self.inner.write_tool(t, a)
            }
        }
        let fx: Value = serde_json::from_str(include_str!("../../shared/desktopReplyFaces.json")).unwrap();
        let entries = fx["tools"].as_array().unwrap();
        let roster: std::collections::HashMap<String, Vec<(String, String)>> =
            crate::gates::mcp_arg_types_roster().into_iter().collect();
        let base = std::env::temp_dir().join(format!("vv-deep-{}-{}", std::process::id(), audit::trace_id()));
        let mut fired_normal = 0usize;
        let mut fired_badtype = 0usize;
        let mut fired_missing = 0usize;
        let mut fired_outside = 0usize;
        for entry in entries {
            let id = entry["id"].as_str().unwrap();
            let t0root = base.join(id.replace('.', "_"));
            let _ = std::fs::remove_dir_all(&t0root);
            std::fs::create_dir_all(&t0root).unwrap();
            for s in entry["seed"].as_array().cloned().unwrap_or_default() {
                let rel = s["rel"].as_str().unwrap();
                let p = t0root.join(rel);
                std::fs::create_dir_all(p.parent().unwrap()).unwrap();
                std::fs::write(&p, s["text"].as_str().unwrap_or("")).unwrap();
            }
            seed_user_tools_from(&entry["seedUserTools"]);   // user.* 一族的册行前提（与 faces 尺同一颗 helper）
            let fire = |args: &Value, deny: bool| -> (Value, u128) {
                let mut host = SweepHost { inner: FacesHost {
                    allow: true, root: t0root.clone(), seen: Vec::new(), writes: Vec::new(),
                    outside_choice: if deny { Some("deny".to_string()) } else { Some("session".to_string()) },
                } };
                let t0 = Instant::now();
                let out: Value = serde_json::from_str(&handle_line(&t0root, &json!({ "id": 1, "tool": id, "args": args }).to_string(), &mut host)).unwrap();
                (out, t0.elapsed().as_micros())
            };
            let excluded = entry["how"].as_str() == Some("excluded") && id != "sys.exec";   // sys.exec 走真臂（echo 无害）＝不豁免
            if !excluded {
                // ① 正常枪：sys.exec 名册排除＝给无害 echo（真臂真跑）；T3 开关默认关＝有意，开它走 settings 正门
                if id == "sys.exec" {
                    std::fs::create_dir_all(t0root.join(".vscode")).unwrap();
                    std::fs::write(t0root.join(".vscode").join("settings.json"), r#"{"verilogViz.agent.allowShell": true}"#).unwrap();
                }
                let args = if id == "sys.exec" { json!({ "command": "echo vv-deep" }) } else { entry["args"].clone() };
                let (out, us) = fire(&args, false);
                assert_eq!(out["ok"], json!(true), "① {id} 正常枪没交出 ok:true: {out}");
                assert!(out.get("result").is_some(), "① {id} 缺 result: {out}");
                eprintln!("SWEEP|{id}|normal|ok|{us}us");
                fired_normal += 1;
            } else {
                eprintln!("SWEEP|{id}|normal|excluded（名册在册：AppHandle 绑定/sys.exec 真臂另列）|0us");
            }
            // ② 类型打歪：第一颗 string 路径塞 42 ⇒ BAD_ARGS＋信封四键齐
            let str_path = roster.get(id).and_then(|ps| ps.iter().find(|(_, ty)| ty == "string").map(|(p, _)| p.clone()));
            if let Some(p) = str_path {
                // 按册构造真 JSON 形状：`files[].content` ⇒ {"files":[{"content":42}]}；`probe.tool` ⇒ {"probe":{"tool":42}}
                let mut bad = json!(42);
                for seg in p.split('.').collect::<Vec<_>>().into_iter().rev() {
                    if let Some(key) = seg.strip_suffix("[]") {
                        bad = json!({ key: [bad] });
                    } else {
                        bad = json!({ seg: bad });
                    }
                }
                let (out, us) = fire(&bad, false);
                assert_eq!(out["ok"], json!(false), "② {id} 坏形状被放行: {out}");
                assert_eq!(out["code"], json!("BAD_ARGS"), "② {id} 拒单码不对: {out}");
                for k in ["message", "hint", "traceId"] {
                    assert!(out[k].as_str().map(|s| !s.is_empty()).unwrap_or(false), "② {id} 信封缺 {k}: {out}");
                }
                eprintln!("SWEEP|{id}|badType({p}=42)|BAD_ARGS|{us}us");
                fired_badtype += 1;
            } else {
                eprintln!("SWEEP|{id}|badType|n/a（无 string 声明路径）|0us");
            }
            // ③ 必填缺参 ⇒ BAD_ARGS「缺必填实参」
            let req = crate::gates::mcp_required(id);
            if !req.is_empty() {
                let (out, us) = fire(&json!({}), false);
                assert_eq!(out["ok"], json!(false), "③ {id} 缺参被放行: {out}");
                assert_eq!(out["code"], json!("BAD_ARGS"), "③ {id}: {out}");
                assert!(out["message"].as_str().unwrap_or("").contains("缺必填实参"), "③ {id} 文案: {out}");
                eprintln!("SWEEP|{id}|missing({})|BAD_ARGS|{us}us", req.join(","));
                fired_missing += 1;
            } else {
                eprintln!("SWEEP|{id}|missing|n/a（零必填）|0us");
            }
            // ④ 工程外 deny（outside_targets_of 在册颗）⇒ NOT_APPROVED＋盘不动
            let outs = outside_targets_of(id);
            if !outs.is_empty() {
                let mut args = entry["args"].clone();
                for (arg, _) in outs {
                    args[arg] = json!("D:/vv-deep-outside/x.v");
                }
                if id == "fs.import" { args["sources"] = json!([]); }
                let (out, us) = fire(&args, true);
                assert_eq!(out["ok"], json!(false), "④ {id} 工程外摇头被放行: {out}");
                assert_eq!(out["code"], json!("NOT_APPROVED"), "④ {id}: {out}");
                eprintln!("SWEEP|{id}|outside-deny|NOT_APPROVED|{us}us");
                fired_outside += 1;
            }
            let _ = std::fs::remove_dir_all(&t0root);
        }
        let _ = std::fs::remove_dir_all(&base);
        // 非空正件（名册 341 族：恒真的判据要问"什么输入让它响"）
        assert_eq!(fired_normal, 50, "正常枪＝54 − host.* 四颗 AppHandle 绑定（名册排除）；#13 P3-e 收尾：＋user.* 五颗全 bridge（install 真装过闸④／runTool·rollback·uninstall 靠 seedUserTools＋种子档自立）");
        assert!(fired_badtype >= 30, "类型枪覆盖率塌了: {fired_badtype}");
        assert!(fired_missing >= 15, "必填枪覆盖率塌了: {fired_missing}");
        assert_eq!(fired_outside, 8, "工程外枪＝outside_targets_of 在册颗数（rename/move/delete/import/duplicateFile/duplicateFolder/createFile/createFolder）");
    }

    /// 深度测试·面④（审计可查性）：一串真动作后，从 `.vv/audit` 的账里回放「哪颗工具、结果如何、
    /// 耗时、哪条线、哪颗 trace」——**工程外那行还带目标路径**（note「工程外：{path}」三方同见）。
    /// ⚠ 如实登记的**缺口**（面④改进点）：账的 `argsDigest` 只是散列——工程内动作**动了哪个路径**不在账里
    /// （只有形状没有值）；工程外路径在 note 里（那是权限对齐批的产儿）。回放「工程内动了哪个文件」
    /// 今天做不到＝本格只断言做得到的维度，缺口原样写进报告。
    #[test]
    fn deep_audit_replay_reconstructs_who_did_what() {
        let root = std::env::temp_dir().join(format!("vv-audit-replay-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let out_dir = std::env::temp_dir().join(format!("vv-audit-replay-out-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&out_dir).unwrap();
        let out_abs = out_dir.to_string_lossy().replace('\\', "/");
        let fire = |tool: &str, args: Value, choice: Option<&str>| -> Value {
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: choice.map(|s| s.to_string()) };
            serde_json::from_str(&handle_line(&root, &json!({ "id": 1, "tool": tool, "args": args }).to_string(), &mut host)).unwrap()
        };
        assert_eq!(fire("fs.createFile", json!({ "name": "a.v" }), None)["ok"], json!(true));
        assert_eq!(fire("fs.rename", json!({ "uri": "a.v", "newName": "b.v" }), None)["ok"], json!(true));
        assert_eq!(fire("fs.duplicateFile", json!({ "uri": "b.v" }), None)["ok"], json!(true));
        assert_eq!(fire("fs.delete", json!({ "uri": "b (2).v" }), None)["ok"], json!(true));
        outside_session_clear_for(&root);
        let outs = fire("fs.createFile", json!({ "name": "o.v", "dir": out_abs }), Some("session"));
        assert_eq!(outs["ok"], json!(true), "{outs}");
        // 回放：当日 jsonl 逐行解析（账坏了＝本格红——这本身就是「可查性」的第一道断言）
        let dir = root.join(".vv").join("audit");
        let mut lines: Vec<Value> = Vec::new();
        for e in std::fs::read_dir(&dir).unwrap() {
            for l in std::fs::read_to_string(e.unwrap().path()).unwrap().lines() {
                lines.push(serde_json::from_str(l).unwrap_or_else(|_| panic!("账行不是合法 json（回放坏）: {l}")));
            }
        }
        let seq: Vec<&str> = lines.iter().filter_map(|l| l["tool"].as_str()).collect();
        assert_eq!(seq, ["fs.createFile", "fs.rename", "fs.duplicateFile", "fs.delete", "fs.createFile"], "五枪按序回放: {seq:?}");
        for (i, l) in lines.iter().enumerate() {
            assert!(l["ts"].as_str().map(|s| !s.is_empty()).unwrap_or(false), "第 {i} 行缺 ts");
            assert_eq!(l["traceId"].as_str().unwrap_or("").len(), 8, "第 {i} 行 traceId 形状");
            assert_eq!(l["subject"], json!("agent"), "第 {i} 行身份（与扩展壳 CALLER_AGENT 同维）");
            assert_eq!(l["channel"], json!("mcp"), "第 {i} 行线");
            assert!(l["ms"].is_number(), "第 {i} 行缺耗时");
            assert!(l["argsDigest"].as_str().map(|s| !s.is_empty()).unwrap_or(false), "第 {i} 行缺 argsDigest（面④缺口：值只有散列）");
        }
        assert_eq!(lines[0]["verdict"], json!("auto"), "工程内免卡＝auto");
        // 面④收口：工程内动作的受力路径进 note（根相对名）——回放得出「动了哪颗档」
        assert_eq!(lines[0]["note"].as_str().unwrap_or(""), "目标：a.v", "createFile 那行的受力路径: {lines:?}");
        assert_eq!(lines[1]["note"].as_str().unwrap_or(""), "目标：b.v", "rename 那行记新名（产物落点）: {lines:?}");
        assert_eq!(lines[2]["note"].as_str().unwrap_or(""), "目标：b (2).v", "duplicateFile 那行记副本落点: {lines:?}");
        assert_eq!(lines[3]["note"].as_str().unwrap_or(""), "", "delete 回包无路径键（{{ok,snapshot}}）＝⛔ 凭空造一句");
        assert_eq!(lines[4]["verdict"], json!("approved"), "工程外卡放行＝approved");
        let note4 = lines[4]["note"].as_str().unwrap_or("");
        assert!(note4.contains("工程外：") && note4.contains("o.v"), "工程外那行 note 要带目标路径（回放得出动了哪）: {note4}");
        assert!(note4.contains("目标：") && note4.contains("o.v"), "工程外那行同时带受力路径（两颗 note 同枪）: {note4}");
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&out_dir);
    }

    /// 深度测试·面⑤格（并发与韧性）：同一工程根上 8 线程各打 5 枪读面——handle_line 是无共享可变态的
    /// 入口（每次调用自带 root/args/host），并发安全要成为断言（⛔ 靠「应该没事」）。桥级韧性（让位/重连）
    /// 的既有证据＝sys.ping/getStatus faces 与管道名册尺，本格补的是入口并发这一维。
    #[test]
    fn deep_handle_line_reentrant_under_threads() {
        let root = std::env::temp_dir().join(format!("vv-reent-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        std::fs::write(root.join(".verilogviz.json"), json!({ "circuits": [], "bindings": {} }).to_string()).unwrap();
        let mut hs = Vec::new();
        for _t in 0..8 {
            let r = root.clone();
            hs.push(std::thread::spawn(move || {
                for i in 0..5 {
                    let (tool, args) = match i {
                        0 => ("res.listProject", json!({})),
                        1 => ("circuits.list", json!({})),
                        2 => ("bindings.get", json!({ "doc": "" })),
                        3 => ("sys.listTools", json!({})),
                        _ => ("res.readProjectFile", json!({ "path": "top.v" })),
                    };
                    let out: Value = serde_json::from_str(&handle_line(&r, &json!({ "id": i, "tool": tool, "args": args }).to_string(), &mut fake(true))).unwrap();
                    assert_eq!(out["ok"], json!(true), "并发下 {tool} 没交出 ok:true: {out}");
                }
            }));
        }
        for h in hs {
            h.join().expect("并发线程 panic＝入口不是无态的");
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 2-3/15（res.listProject/listSandbox）：实体＝`project_store_walk`（ProjectStore.collect 镜像）。
    /// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；跳目录/深度/kb 折算错＝本格红。
    /// ⚠ 与 scan_rels 的分家是本格的题眼：**`dist`/`target` 在这颗的射程里**（首页清单才跳它们），
    ///    深度帽 16（首页 9）——拿错那把尺＝同一棵工程两颗工具各列一批。
    #[test]
    fn res_list_trees_walk_like_the_project_store() {
        let root = std::env::temp_dir().join(format!("vv-rls-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 种：编译域两颗（一颗在 dist＝这颗射程里）、沙盒一颗、node_modules 与点开头各一颗（两边都跳）
        std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        std::fs::create_dir_all(root.join("dist")).unwrap();
        std::fs::write(root.join("dist").join("gen.v"), "module gen; endmodule").unwrap();
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("sub").join("c.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::create_dir_all(root.join("node_modules")).unwrap();
        std::fs::write(root.join("node_modules").join("dep.v"), "module dep; endmodule").unwrap();
        std::fs::create_dir_all(root.join(".git")).unwrap();
        std::fs::write(root.join(".git").join("hid.v"), "module hid; endmodule").unwrap();
        let p: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"res.listProject"}"#, &mut fake(true))).unwrap();
        assert_eq!(p["ok"], json!(true));
        let mut names: Vec<String> = p["result"]["files"].as_array().unwrap().iter()
            .map(|f| f["name"].as_str().unwrap().to_string()).collect();
        names.sort();
        assert_eq!(names, vec!["dist/gen.v", "top.v"], "编译域清单要含 dist/ 而跳过 node_modules 与点开头: {}", p["result"]);
        let top = p["result"]["files"].as_array().unwrap().iter().find(|f| f["name"] == "top.v").unwrap();
        assert_eq!(top["kb"], json!(0.0), "kb＝round(字节/102.4)/10（21 字节 → round(0.205)＝0 → 0）");
        let big = root.join("big.v");
        std::fs::write(&big, " ".repeat(512)).unwrap();
        let p2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"res.listProject"}"#, &mut fake(true))).unwrap();
        let bigrow = p2["result"]["files"].as_array().unwrap().iter().find(|f| f["name"] == "big.v").unwrap();
        assert_eq!(bigrow["kb"], json!(0.5), "512 字节 → round(5)/10＝0.5");
        let mut folders: Vec<String> = p["result"]["folders"].as_array().unwrap().iter()
            .map(|f| f.as_str().unwrap().to_string()).collect();
        folders.sort();
        assert_eq!(folders, vec!["dist", "sub"], "目录全量上报（node_modules/.git ⛔ 进）: {}", p["result"]);
        let s: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"res.listSandbox"}"#, &mut fake(true))).unwrap();
        assert_eq!(s["result"]["files"].as_array().unwrap().len(), 1);
        assert_eq!(s["result"]["files"][0]["name"], json!("sub/c.djs"));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 4/15（res.readProjectFile）：三码归位逐格钉（穿越 BAD_ARGS／查无 NOT_FOUND／
    /// 目录 BAD_ARGS／成功支 path/size/content），句子与扩展壳逐字同。反向自证：摘臂＝分发尺红；
    /// 名册差颗＝faces 尺红（seed 打在真文件上）；码/句错＝本格红。
    #[test]
    fn res_read_project_file_speaks_the_three_refusal_codes() {
        let root = std::env::temp_dir().join(format!("vv-rpf-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
        std::fs::create_dir_all(root.join("sub")).unwrap();
        let fire = |args: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"res.readProjectFile","args":{args}}}"#), &mut fake(true))).unwrap()
        };
        let ok = fire(r#"{"path":"a.v"}"#);
        assert_eq!(ok["ok"], json!(true));
        assert_eq!(ok["result"]["path"], json!("a.v"));
        assert_eq!(ok["result"]["size"], json!(19));
        assert_eq!(ok["result"]["content"], json!("module a; endmodule"));
        let missing = fire(r#"{"path":"ghost.v"}"#);
        assert_eq!(missing["code"], json!("NOT_FOUND"));
        assert!(missing["message"].as_str().unwrap().contains("「ghost.v」查无此档"), "查无那句要与扩展壳同句: {missing}");
        let dir = fire(r#"{"path":"sub"}"#);
        assert_eq!(dir["code"], json!("BAD_ARGS"));
        assert!(dir["message"].as_str().unwrap().contains("是目录不是文件"), "目录那句要与扩展壳同句: {dir}");
        let escape = fire(r#"{"path":"../x.v"}"#);
        assert_eq!(escape["code"], json!("BAD_ARGS"), "穿越＝api_rel 那把尺（pathFixtures 成对）: {escape}");
        let blank = fire(r#"{"path":""}"#);
        assert_eq!(blank["code"], json!("BAD_ARGS"), "空串＝BAD_ARGS（名册必填闸先拦不到——path 给了但是空串）: {blank}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 5/15（res.readBindingTables）：逐层原文＋截断信号逐格钉。反向自证：摘臂＝分发尺红；
    /// 名册差颗＝faces 尺红；链序/帽值/capHit/穿越闸错＝本格红。
    #[test]
    fn res_read_binding_tables_layers_and_caps() {
        let root = std::env::temp_dir().join(format!("vv-rbt-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":["c.djs"],"bindings":{"top.v::a1":"adder.v"},"kind":"root-meta"}"#).unwrap();
        // 档一：doc='sub/x.djs' → 链＝[根, sub]（根→近）；sub 无表＝exists:false
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"res.readBindingTables","args":{"doc":"sub/x.djs"}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true));
        let chain = out["result"]["chain"].as_array().unwrap();
        assert_eq!(chain.len(), 2, "链＝根→文档目录两层: {}", out["result"]);
        assert_eq!(chain[0]["dir"], json!("/"));
        assert_eq!(chain[0]["path"], json!(".verilogviz.json"));
        assert_eq!(chain[0]["exists"], json!(true));
        assert_eq!(chain[0]["capHit"], json!(null), "没咬帽＝capHit null（键在场）");
        assert_eq!(chain[0]["extraKeys"], json!(["kind"]), "协议外键要报名字");
        assert_eq!(chain[1]["dir"], json!("sub"));
        assert_eq!(chain[1]["path"], json!("sub/.verilogviz.json"));
        assert_eq!(chain[1]["exists"], json!(false));
        assert_eq!(out["result"]["truncated"], json!(false));
        assert_eq!(out["result"]["droppedKeys"], json!(0));
        // 档二：键帽——250 键 × 140B 值（全量 ~37KB 咬字节帽 → 切 200 键后 ~29.8KB 装得下 ⇒ capHit='keys'；
        // 键帽只在字节帽溢出的那支里才被问——短值 250 键（~3KB）是⛔ 截的，那颗形状由档一顶 capHit:null 钉）
        let fat = "x".repeat(140);
        let big: serde_json::Map<String, Value> = (0..250).map(|i| (format!("k{i:03}"), json!(fat))).collect();
        std::fs::write(root.join(".verilogviz.json"), serde_json::to_string(&json!({ "bindings": big })).unwrap()).unwrap();
        let out2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"res.readBindingTables","args":{}}"#, &mut fake(true))).unwrap();
        let layer = &out2["result"]["chain"][0];
        assert_eq!(layer["bindingsTotal"], json!(250));
        assert_eq!(layer["bindingsIncluded"], json!(200), "键帽 200 先咬");
        assert_eq!(layer["capHit"], json!("keys"));
        assert_eq!(out2["result"]["truncated"], json!(true));
        assert_eq!(out2["result"]["droppedKeys"], json!(50));
        // 档三：穿越——`..` 段会把链拉进工程外，桌面吃 BAD_ARGS（与扩展壳的分岔在名册在册）
        let esc: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"res.readBindingTables","args":{"dir":"../../etc"}}"#, &mut fake(true))).unwrap();
        assert_eq!(esc["code"], json!("BAD_ARGS"), "穿越必须拒（⛔ 顺链读工程外）: {esc}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 6/15（compile.closure）：buildClosure 全量镜像的行为格——干净闭包＋bindingErrors
    /// 五族文案逐字＋ENTRY_UNREADABLE＋子目录入口的 basename 兜底名。反向自证：摘臂＝分发尺红；
    /// 名册差颗＝faces 尺红（seed 三件套）；引擎错判/文案漂移＝本格红。
    #[test]
    fn compile_closure_reports_the_five_error_families() {
        let root = std::env::temp_dir().join(format!("vv-ccl-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("a.v"), "module a; b u1(); endmodule").unwrap();
        std::fs::write(root.join("b.v"), "module b; endmodule").unwrap();
        std::fs::write(root.join("c.v"), "module c; ghost g1(); endmodule").unwrap();
        std::fs::write(root.join("d.v"), "module d; e u1(); endmodule").unwrap();
        std::fs::write(root.join("d2.v"), "module d2; e u2(); endmodule").unwrap();
        std::fs::write(root.join("d3.v"), "module d3; p u3(); endmodule").unwrap();
        std::fs::write(root.join("d4.v"), "module d4; p u4(); endmodule").unwrap();
        std::fs::write(root.join("d5.v"), "module d5; p u5(); endmodule").unwrap();
        std::fs::write(root.join("other.v"), "module z; endmodule").unwrap();
        std::fs::write(root.join("bad.djs"), "not json").unwrap();
        std::fs::write(root.join("uns.djs"), r#"{"cells":[{"id":"m1","type":"Memory"}]}"#).unwrap();
        std::fs::write(root.join("sub").join("main.v"), "module main; endmodule").unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"b":"b.v","d.v::e":"missing.v","d2.v::e":"other.v","d3.v::p":"bad.djs","d4.v::p":"x.txt","d5.v::p":"uns.djs"}}"#).unwrap();
        let fire = |uri: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"compile.closure","args":{{"uri":"{uri}"}}}}"#), &mut fake(true))).unwrap()
        };
        // 干净闭包：BFS 首见序＋顶层名＝入口第一颗 module
        let a = fire("a.v");
        assert_eq!(a["ok"], json!(true));
        assert_eq!(a["result"]["topModule"], json!("a"));
        assert_eq!(a["result"]["files"], json!(["a.v", "b.v"]), "BFS 首见序: {}", a["result"]);
        assert_eq!(a["result"]["bindingErrors"], json!([]));
        // BINDING_MISSING（未录入＝拦，文案逐字）
        let c = fire("c.v");
        let ce = &c["result"]["bindingErrors"][0].as_str().unwrap().to_string();
        assert!(ce.contains("[BINDING_MISSING] 模块「ghost」（在 c.v）未录入绑定配置"), "缺录文案逐字: {ce}");
        // BINDING_UNRESOLVED_RECORD 两支：文件不存在／文件里没有它
        let d = fire("d.v");
        assert!(d["result"]["bindingErrors"][0].as_str().unwrap().contains("[BINDING_UNRESOLVED_RECORD] 模块「e」按记录取「missing.v」，但文件不存在（recorded → missing.v）"));
        let d2 = fire("d2.v");
        let d2e = d2["result"]["bindingErrors"][0].as_str().unwrap().to_string();
        assert!(d2e.contains("但该文件里没有它（recorded → other.v；该文件内定义的是：z）"), "含定义清单兜底: {d2e}");
        // UNRESOLVED_REF（.djs 读不出/不是合法 json）
        let d3 = fire("d3.v");
        assert!(d3["result"]["bindingErrors"][0].as_str().unwrap().contains("[UNRESOLVED_REF] 模块「p」按记录取部件「bad.djs」，但文件不存在或不是合法电路 json"));
        // SCHEMA_INVALID（目标形状不认）
        let d4 = fire("d4.v");
        assert!(d4["result"]["bindingErrors"][0].as_str().unwrap().contains("[SCHEMA_INVALID] 模块「p」绑定为「x.txt」：不支持的绑定目标"));
        // .djs 转换器错误面（不支持器件 ⇒ conv.errors 加前缀进账）
        let d5 = fire("d5.v");
        let d5e = d5["result"]["bindingErrors"][0].as_str().unwrap().to_string();
        assert!(d5e.contains("（uns.djs）部件「p」含不支持参与编译的器件 Memory（id=m1）"), "转换器错误面（前缀＋id 截 8）: {d5e}");
        // ENTRY_UNREADABLE（入口读不到要明说，⛔ 静默空单）
        let g = fire("ghost.v");
        assert_eq!(g["result"]["files"], json!([]));
        assert_eq!(g["result"]["topModule"], json!("ghost"), "兜底名＝入口基名剥扩展名");
        assert!(g["result"]["bindingErrors"][0].as_str().unwrap().contains("[ENTRY_UNREADABLE] 入口文件读不到：ghost.v"));
        // 子目录入口：兜底名＝basename（旧 closure_instances 交 'sub/main' 那颗已登记修正）
        let m = fire("sub/main.v");
        assert_eq!(m["result"]["topModule"], json!("main"));
        assert_eq!(m["result"]["files"], json!(["sub/main.v"]));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 7/15（bindings.explain）：六支 verdict 逐格钉（resolved 前缀键／裸键、NO_SUCH_INSTANCE、
    /// DOC_UNREADABLE、BINDING_MISSING、BINDING_UNRESOLVED_RECORD、SCHEMA_INVALID、UNRESOLVED_REF→circuit warn）。
    /// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；轨迹/折叠/终点判错＝本格红。
    #[test]
    fn bindings_explain_walks_the_layered_trace() {
        let root = std::env::temp_dir().join(format!("vv-bex-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        std::fs::write(root.join("b.v"), "module b; q u1(); endmodule").unwrap();
        std::fs::write(root.join("e.v"), "module e; q u1(); endmodule").unwrap();
        std::fs::write(root.join("d4.v"), "module d4; p u1(); endmodule").unwrap();
        std::fs::write(root.join("qmod.v"), "module q; endmodule").unwrap();
        std::fs::write(root.join("f.v"), "module f; nov u1(); endmodule").unwrap();
        std::fs::write(root.join("part.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join("c.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"subc"}]}"#).unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":["part.djs"],"bindings":{"top.v::adder":"adder.v","b.v::q":"b.v","d4.v::p":"x.txt","q":"qmod.v","subc":"part.djs"}}"#).unwrap();
        let fire = |doc: &str, inst: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"bindings.explain","args":{{"doc":"{doc}","instance":"{inst}"}}}}"#), &mut fake(true))).unwrap()
        };
        // resolved（前缀键）：hit 形状＋轨迹在册
        let r = fire("top.v", "adder");
        assert_eq!(r["result"]["verdict"], json!("resolved"));
        assert_eq!(r["result"]["via"], json!("recorded"));
        assert_eq!(r["result"]["file"], json!("adder.v"));
        assert_eq!(r["result"]["hit"]["key"], json!("top.v::adder"));
        assert_eq!(r["result"]["hit"]["keyKind"], json!("prefix"));
        assert_eq!(r["result"]["hit"]["folded"], json!("adder.v"));
        assert_eq!(r["result"]["tried"][0]["hit"], json!(true), "轨迹第一颗就是命中那颗: {}", r["result"]);
        // NO_SUCH_INSTANCE（解析器眼里没有）
        let n = fire("top.v", "ghost");
        assert_eq!(n["result"]["verdict"], json!("NO_SUCH_INSTANCE"));
        assert_eq!(n["result"]["instances"], json!(["adder"]));
        // DOC_UNREADABLE
        let u = fire("ghost.v", "x");
        assert_eq!(u["result"]["verdict"], json!("DOC_UNREADABLE"));
        // BINDING_UNRESOLVED_RECORD（文件里没有它＋defines 名单）
        let b = fire("b.v", "q");
        assert_eq!(b["result"]["verdict"], json!("BINDING_UNRESOLVED_RECORD"));
        assert_eq!(b["result"]["defines"], json!(["b"]));
        assert!(b["result"]["hint"].as_str().unwrap().contains("「b.v」里没有模块 q（它定义的是：b）"), "hint 逐字: {}", b["result"]["hint"]);
        // SCHEMA_INVALID
        let s = fire("d4.v", "p");
        assert_eq!(s["result"]["verdict"], json!("SCHEMA_INVALID"));
        // resolved（裸键回落）
        let e = fire("e.v", "q");
        assert_eq!(e["result"]["verdict"], json!("resolved"));
        assert_eq!(e["result"]["hit"]["keyKind"], json!("bare"));
        assert_eq!(e["result"]["file"], json!("qmod.v"));
        // .djs 终点：cells 计数＋circuit warn（名单=显式取消部件）
        let c = fire("c.djs", "subc");
        assert_eq!(c["result"]["verdict"], json!("resolved"));
        assert_eq!(c["result"]["cells"], json!(0));
        assert_eq!(c["result"]["role"], json!("circuit"));
        assert!(c["result"]["warn"].as_str().unwrap().contains("circuits 名单"), "circuit warn 要在场: {}", c["result"]);
        // BINDING_MISSING：hint 指路 bindings.set（无前缀的档＝celltype 带宿主段）
        let m = fire("f.v", "nov");
        assert_eq!(m["result"]["verdict"], json!("BINDING_MISSING"));
        assert!(m["result"]["hint"].as_str().unwrap().contains("celltype:\"f.v::nov\""), "指路 celltype 形状: {}", m["result"]["hint"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 8/15（bindings.audit）：.v 支（闭包有限集＋同名兜底）与 .djs 支（BFS＋打分名册＋
    /// 已录跳过）逐格钉。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；枚举/打分/截断错＝本格红。
    #[test]
    fn bindings_audit_enumerates_unrecorded_hits() {
        let root = std::env::temp_dir().join(format!("vv-bau-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        let fire = |doc: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"bindings.audit","args":{{"doc":"{doc}"}}}}"#), &mut fake(true))).unwrap()
        };
        // .v 支：未录实例靠同名兜底命中（审计就是要看见它）
        let v = fire("top.v");
        assert_eq!(v["result"]["hits"], json!([{ "ctx": "top.v", "name": "adder", "file": "adder.v" }]), "未录＋同名命中要进 hits: {}", v["result"]);
        assert_eq!(v["result"]["truncated"], json!(false));
        assert_eq!(v["result"]["unexpanded"], json!(0));
        // .v 支：已录 ⇒ ⛔ 进 hits（审计口径 all=false）
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"top.v::adder":"adder.v"}}"#).unwrap();
        let v2 = fire("top.v");
        assert_eq!(v2["result"]["hits"], json!([]), "已录入的颗⛔ 算未配置: {}", v2["result"]);
        // .djs 支：根文档＋同名部件两颗（根/子目录）→ scope='' 时根部件赢（打分 2 vs 4）
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        std::fs::write(root.join("c.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#).unwrap();
        std::fs::write(root.join("p1.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join("sub").join("p1.djs"), r#"{"cells":[]}"#).unwrap();
        let d = fire("c.djs");
        assert_eq!(d["result"]["hits"], json!([{ "ctx": "c.djs", "name": "p1", "file": "p1.djs" }]), "根文档打分＝根部件优先: {}", d["result"]);
        // 同目录优先：sub/top.djs 的 scope='sub' ⇒ sub/p1.djs 赢（0 vs 4）
        std::fs::write(root.join("sub").join("top.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#).unwrap();
        let d2 = fire("sub/top.djs");
        assert_eq!(d2["result"]["hits"], json!([{ "ctx": "sub/top.djs", "name": "p1", "file": "sub/p1.djs" }]), "同目录部件优先: {}", d2["result"]);
        // .djs 支：已录 ⇒ 跳过（表说了算）
        std::fs::write(root.join("sub").join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"top.djs::p1":"p1.djs"}}"#).unwrap();
        let d3 = fire("sub/top.djs");
        assert_eq!(d3["result"]["hits"], json!([]), "已录（本层精控键）⇒ ⛔ 进 hits: {}", d3["result"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 9/15（compile.hierarchy）：两层树＋环守卫＋绑定权威先于同名索引＋深度帽＋行号逐格钉。
    /// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；BFS/行号/帽错＝本格红。
    #[test]
    fn compile_hierarchy_expands_like_the_tree() {
        let root = std::env::temp_dir().join(format!("vv-chr-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("lib")).unwrap();
        // 两层：top（line 1 例化 adder；line 3 中文注释后的行号钉 UTF-16 对齐那半颗）
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule\n// 注释里的 foo u() 是假的\nsub s1();\n").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
        std::fs::write(root.join("sub.v"), "module sub; endmodule").unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        let fire = |args: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"compile.hierarchy","args":{args}}}"#), &mut fake(true))).unwrap()
        };
        let h = fire(r#"{"entry":"top.v"}"#);
        assert_eq!(h["ok"], json!(true));
        assert_eq!(h["result"]["total"], json!(2), "注释里的假例化⛔ 进树: {}", h["result"]);
        assert_eq!(h["result"]["depthCap"], json!(4));
        assert_eq!(h["result"]["truncated"], json!(false));
        let nodes = h["result"]["nodes"].as_array().unwrap();
        assert_eq!(nodes[0]["instance"], json!("adder"));
        assert_eq!(nodes[0]["defFile"], json!("adder.v"));
        assert_eq!(nodes[0]["line"], json!(1), "首现行（同判据两形一把尺）");
        assert_eq!(nodes[0]["depth"], json!(1));
        assert_eq!(nodes[1]["instance"], json!("sub"));
        assert_eq!(nodes[1]["line"], json!(3), "等长掩码：行号⛔ 被注释抹走");
        // 深度帽＝1 ⇒ 只第一层（queue 里还有而 budget 没咬 ⇒ truncated 也得真）
        let h1 = fire(r#"{"entry":"top.v","depth":1}"#);
        assert_eq!(h1["result"]["depthCap"], json!(1));
        assert_eq!(h1["result"]["total"], json!(2));
        // depth 0／负数 ⇒ `|| 4` 兜底后 clamp：0→4、-2→1
        assert_eq!(fire(r#"{"entry":"top.v","depth":0}"#)["result"]["depthCap"], json!(4));
        assert_eq!(fire(r#"{"entry":"top.v","depth":-2}"#)["result"]["depthCap"], json!(1));
        // 绑定权威先于同名索引：表把 adder 指到 lib/adder2.v ⇒ defFile 是表值（⛔ 同名索引那颗）
        std::fs::write(root.join("lib").join("adder2.v"), "module adder; endmodule").unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"top.v::adder":"lib/adder2.v"}}"#).unwrap();
        let hb = fire(r#"{"entry":"top.v"}"#);
        assert_eq!(hb["result"]["nodes"][0]["defFile"], json!("lib/adder2.v"), "表权威先于同名索引（2026-10-20 分岔修那条）");
        // 环守卫：a↔b 互例化不炸且各自只进一次链
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        std::fs::write(root.join("a2.v"), "module a2; b2 u(); endmodule").unwrap();
        std::fs::write(root.join("b2.v"), "module b2; a2 u(); endmodule").unwrap();
        let cyc = fire(r#"{"entry":"a2.v"}"#);
        assert_eq!(cyc["result"]["total"], json!(2), "环守卫＝链上已有的跳过（b2→a2 回来那层被 b2 在链上挡掉）: {}", cyc["result"]);
        // BAD_EXT / NOT_FOUND 支
        assert_eq!(fire(r#"{"entry":"c.djs"}"#)["result"]["verdict"], json!("BAD_EXT"));
        assert_eq!(fire(r#"{"entry":"ghost.v"}"#)["result"]["verdict"], json!("NOT_FOUND"));
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 10/15（project.doctor）：聚合层逐段钉——① .djs 体检（坏 JSON）；② 表形状三格
    /// （坏 JSON／顶层非对象／circuits 非数组）；③ missing＝audit 内核原名册＋unresolved 现核
    /// （「模块不在定义档」格＋聚合口径逐宿主核全链：adder.v 也被根表那条扫到）；④ closure 恒零编译会话支；
    /// ⑤ probe＝gates::probe 同尺（ready／blocked／未登记三格）；⑥ 排序 error→warn→info、deep 收展、
    /// dir 过滤（含 dirRel 谓词的根层排除）、穿越拒。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；
    /// 判据错（漏格/错序/收展反）＝本格红。
    #[test]
    fn project_doctor_aggregates_the_five_engines() {
        let root = std::env::temp_dir().join(format!("vv-pdoc-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::create_dir_all(root.join("sub2")).unwrap();
        std::fs::create_dir_all(root.join("sub3")).unwrap();
        std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule\n").unwrap();
        std::fs::write(root.join("adder.v"), "module adder; endmodule\n").unwrap();
        // 绑定键写的是实例名 a1 而解析器眼里是模块名 adder ⇒ missing(adder) 与 unresolved(a1) 两格同框
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"top.v::a1":"adder.v"}}"#).unwrap();
        std::fs::write(root.join("bad.djs"), "not json").unwrap();
        std::fs::write(root.join("sub").join(".verilogviz.json"), "{broken").unwrap();
        std::fs::write(root.join("sub2").join(".verilogviz.json"), "123").unwrap();
        std::fs::write(root.join("sub3").join(".verilogviz.json"), r#"{"circuits":{}}"#).unwrap();
        let fire = |args: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"project.doctor","args":{args}}}"#), &mut fake(true))).unwrap()
        };
        let out = fire("{}");
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        // 顶层键集＝名册那八颗（帽不咬时 ⛔ 多 truncated/note——条件支缺席也是证据）
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["bindings", "closure", "files", "infoSuppressed", "probe", "tables", "total", "verdicts"], "回包键集: {r}");
        // ① .djs 体检：坏 JSON 进 parseErrors（line 恒 null＝与扩展壳同形；msg 引擎原生串⛔ 钉字面）
        let pe = r["files"]["parseErrors"].as_array().unwrap();
        assert_eq!(pe.len(), 1);
        assert_eq!(pe[0]["path"], json!("bad.djs"));
        assert!(pe[0]["line"].is_null());
        assert!(pe[0]["msg"].as_str().unwrap_or("").len() > 3, "引擎原生错误串要在场: {}", pe[0]);
        assert_eq!(r["files"]["scanned"], json!(3), "2 颗 .v ＋ 1 颗 .djs");
        // ② 表形状三格（目录序＝fs 原生序 ⇒ 按 path 排序后比）
        let mut mal: Vec<(String, String)> = r["tables"]["malformed"].as_array().unwrap().iter()
            .map(|m| (m["path"].as_str().unwrap().to_string(), m["why"].as_str().unwrap().to_string())).collect();
        mal.sort();
        assert_eq!(mal.len(), 3, "{}", r["tables"]);
        assert_eq!(mal[0].0, "sub/.verilogviz.json"); assert!(mal[0].1.starts_with("JSON 解析失败："), "{}", mal[0].1);
        assert_eq!(mal[1], ("sub2/.verilogviz.json".to_string(), "顶层不是对象".to_string()));
        assert_eq!(mal[2], ("sub3/.verilogviz.json".to_string(), "circuits 不是数组".to_string()));
        // ③ bindings：missing/unresolved 两格＋逐宿主核全链（bad.djs 也是宿主——dfiles 进 hosts，链上同一条照样核）
        let hosts = r["bindings"]["hosts"].as_array().unwrap();
        assert_eq!(hosts.len(), 3, "top.v（missing+unresolved）＋adder.v 与 bad.djs（同一条根表记录也被核到）: {}", r["bindings"]);
        let top_h = hosts.iter().find(|h| h["doc"] == json!("top.v")).unwrap();
        assert_eq!(top_h["missing"], json!(["adder"]), "模块名 adder 未录入（audit 内核原名册）");
        assert_eq!(top_h["unresolved"][0]["key"], json!("top.v::a1"));
        assert_eq!(top_h["unresolved"][0]["value"], json!("adder.v"));
        assert_eq!(top_h["unresolved"][0]["why"], json!("文件里没有模块「a1」（它定义的是：adder）"), "与 explain 终点同判据");
        for other in ["adder.v", "bad.djs"] {
            let h = hosts.iter().find(|h| h["doc"] == json!(other)).unwrap();
            assert_eq!(h["missing"], json!([]));
            assert_eq!(h["unresolved"].as_array().unwrap().len(), 1, "聚合口径＝逐宿主核**全链**（别档前缀键也现核＝扩展壳同支）");
        }
        assert_eq!(r["bindings"]["truncated"], json!(false));
        // ④ closure：桌面恒交零编译会话支（如实——没有 lastJobInfo 内存态）
        assert_eq!(r["closure"], json!({ "entry": Value::Null, "ok": true, "bindingErrors": [] }));
        // ⑤ probe 三格：缺省 null／ready／blocked（缺必填）／未登记
        assert!(r["probe"].is_null());
        let pr = fire(r#"{"probe":"sys.listTools"}"#);
        assert_eq!(pr["result"]["probe"]["verdict"], json!("ready"), "{}", pr["result"]["probe"]);
        let pw = fire(r#"{"probe":"fs.writeTextFile"}"#);
        assert_eq!(pw["result"]["probe"]["id"], json!("fs.writeTextFile"));
        assert_eq!(pw["result"]["probe"]["requiresApproval"], json!(true));
        assert_eq!(pw["result"]["probe"]["missingArgs"], json!(["uri", "content"]), "probe 恒带空实参（扩展壳 probeToolNoExec 同形）");
        assert_eq!(pw["result"]["probe"]["verdict"], json!("blocked"));
        let pg = fire(r#"{"probe":"ghost.tool"}"#);
        assert_eq!(pg["result"]["probe"]["verdict"], json!("blocked"));
        assert!(pg["result"]["probe"]["blockers"].as_array().unwrap().iter().any(|b| b.as_str().unwrap_or("").contains("未登记")), "{}", pg["result"]["probe"]);
        // ⑥ verdicts：排序 error→warn＋同级保压栈序＋info 收拢计数
        let vs = r["verdicts"].as_array().unwrap();
        let ids: Vec<&str> = vs.iter().map(|v| v["id"].as_str().unwrap()).collect();
        assert_eq!(ids, vec!["B2", "B2", "B2", "B3", "B1", "B4", "B4", "B4"], "排序与压栈序: {ids:?}");
        assert_eq!(r["total"], json!(8));
        assert_eq!(vs[4]["what"], json!("1 个子部件实例未录入绑定（R152 编译会拦）"));
        assert_eq!(vs[4]["nextTool"], json!("bindings.complete"));
        assert_eq!(vs[4]["nextArgs"], json!({ "doc": "top.v" }));
        let b4_top = vs.iter().find(|v| v["id"] == json!("B4") && v["nextArgs"]["doc"] == json!("top.v")).unwrap();
        assert_eq!(b4_top["what"], json!("绑定记录对不上：top.v::a1→adder.v"));
        assert_eq!(b4_top["nextTool"], json!("bindings.explain"));
        assert_eq!(b4_top["nextArgs"], json!({ "doc": "top.v", "instance": "a1" }), "nextArgs.instance＝键的 :: 后缀");
        assert_eq!(vs[3]["nextArgs"], json!({ "path": "bad.djs" }));
        assert_eq!(r["infoSuppressed"], json!(5), "I0＋四层表（根/sub/sub2/sub3）");
        // deep:true ⇒ info 展开、收拢计数归零
        let deep = fire(r#"{"deep":true}"#);
        assert_eq!(deep["result"]["total"], json!(13), "8＋5 颗 info");
        assert_eq!(deep["result"]["infoSuppressed"], json!(0));
        let dv = deep["result"]["verdicts"].as_array().unwrap();
        assert_eq!(dv[8]["id"], json!("I0"));
        assert!(dv[8]["what"].as_str().unwrap().contains("扫描面：verilog 2 颗 / 沙盒 1 颗（宿主预算 60）"), "{}", dv[8]["what"]);
        assert_eq!(dv[9]["id"], json!("I1"));
        // dir 过滤：只有 sub 子树进射程；dirRel 谓词的根层排除（inDir0 镜像：'' ⛔ 算 dirF 前缀）
        let sub_only = fire(r#"{"dir":"sub"}"#);
        let sr = &sub_only["result"];
        assert_eq!(sr["files"]["scanned"], json!(0));
        assert_eq!(sr["tables"]["malformed"].as_array().unwrap().len(), 1);
        assert_eq!(sr["bindings"]["hosts"], json!([]));
        assert_eq!(sr["total"], json!(1));
        assert_eq!(sr["infoSuppressed"], json!(2), "I0＋I1(sub)；根层 ⛔ 在 dirRel 谓词里（镜像 inDir0）");
        // dir 穿越拒（relOrBadArgs 同规）
        let esc = fire(r#"{"dir":"../outside"}"#);
        assert_eq!(esc["code"], json!("BAD_ARGS"), "dir 穿越必须拒: {esc}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 10/15 附格（project.doctor 的 128KB 帽）：20 颗 4KB 键值的未决记录 ⇒ verdicts 段超帽，
    /// 二分截到 0 条也照交（bindings 段自身已超帽——帽只管 verdicts 段，扩展壳同形，⛔ 发明第二顶帽）。
    /// 钉：truncated/note 只在真截时在场、note 的截数＝实交条数、total 仍报全量。
    #[test]
    fn project_doctor_verdicts_cap_binary_searches_under_128kb() {
        let root = std::env::temp_dir().join(format!("vv-pdoc-cap-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top; endmodule\n").unwrap();
        let mut bindings = String::new();
        for i in 0..20 {
            if i > 0 { bindings.push(','); }
            bindings.push_str(&format!("\"{}{}\":\"{}.v\"", "k".repeat(4000), i, "z".repeat(4000)));
        }
        std::fs::write(root.join(".verilogviz.json"), format!(r#"{{"circuits":[],"bindings":{{{bindings}}}}}"#)).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"project.doctor","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        assert_eq!(r["total"], json!(20), "全量条数照样报（⛔ 把截断当全貌）");
        assert_eq!(r["truncated"], json!(true));
        let n = r["verdicts"].as_array().unwrap().len();
        assert_eq!(n, 0, "bindings 段（同源 20 条≈164KB）已超帽 ⇒ 二分落 0: {}", r["verdicts"]);
        let note = r["note"].as_str().unwrap();
        assert!(note.starts_with("verdicts 按 128KB 帽截到 0 条（全量 20 条——⛔ 当全貌；deep 与 dir 分批收敛）"), "{note}");
        // 反向钉：帽不咬时这两颗键⛔ 在场（小fixture 主格已钉键集，这里再看一眼同fixture 的 deep 支也不该有）
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 11/15（sys.ping）：活体探针的诚实值逐格——activation 无 VS Code 式分段账
    /// （done:true＝桥能应答即宿主已起、checkpoints 恒 []＝⛔ 编假里程碑）；bridge 四键类型钉
    /// （LISTENING/CONNS 是进程级原子账：同进程别的台架可能已把桥真起过 ⇒ 钉类型与联动，
    /// ⛔ 钉死值）。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；键/形状错＝本格红。
    #[test]
    fn sys_ping_reports_honest_bridge_state() {
        let root = std::env::temp_dir().join(format!("vv-ping-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.ping","args":{}}"#, &mut fake(true))).unwrap();
        // 信封带 ok 键＝扩展壳 probePipe 的握手挑战判据（`'ok' in r`）——这颗回包同时是两壳互探的活证
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["activation", "alive", "bridge"], "键集＝契约那三颗: {r}");
        assert_eq!(r["alive"], json!(true));
        // activation：桌面诚实值逐字钉（⛔ 学扩展壳编检查点）
        assert_eq!(r["activation"]["done"], json!(true));
        assert!(r["activation"]["failedAfter"].is_null());
        assert_eq!(r["activation"]["checkpoints"], json!([]));
        assert!(r["activation"]["uptimeMs"].as_u64().is_some(), "uptimeMs 是毫秒数: {}", r["activation"]);
        // bridge：四键在场；listening 是布尔、conns 是数；pipe/skipped 的联动钉（⛔ 钉死值＝进程级原子账）
        let b = &r["bridge"];
        for k in ["listening", "pipe", "conns", "skipped"] {
            assert!(b.get(k).is_some(), "bridge 缺 {k}: {b}");
        }
        assert!(b["listening"].is_boolean());
        assert!(b["conns"].as_u64().is_some());
        if b["listening"] == json!(true) {
            assert_eq!(b["pipe"], json!(pipe_name_for(&root.to_string_lossy())), "门开着就要说门在哪");
            assert!(b["skipped"].is_null());
        } else {
            assert!(b["pipe"].is_null(), "门没开⛔ 报门址（扩展壳同义）");
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 12/15（sys.getStatus）：10 键全产逐格——契约段读生效 fold（与 sys.selfCheck 同路）、
    /// registeredTools＝本壳注册表颗数、projectRoot 斜杠形、activation/bridge 与 sys.ping 同一颗产地、
    /// openDocs 台架空（FakeHost ⛔ 有窗）、lastCompile 恒 null（桌面无最近编译单内存态＝如实）。
    /// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；键缺/读数源换＝本格红。
    #[test]
    fn sys_get_status_carries_the_ten_keys() {
        let root = std::env::temp_dir().join(format!("vv-gst-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.getStatus","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["activation", "apiVersion", "bridge", "contractTools", "lastCompile", "openDocs", "projectRoot", "registeredTools", "surfacesGlobal"],
            "契约 10 键一颗⛔ 缺: {r}");
        // 契约段与生效 fold 同读数（⛔ 第二份账）
        let eff = crate::gates::effective(&root).contract;
        assert_eq!(r["apiVersion"], eff["apiVersion"]);
        assert_eq!(r["surfacesGlobal"], eff["surfacesGlobal"]);
        assert_eq!(r["contractTools"], json!(eff["tools"].as_object().unwrap().len()));
        assert_eq!(r["registeredTools"], json!(DESKTOP_TOOLS.len()), "各报各的册＝本壳注册表现读");
        assert_eq!(r["projectRoot"], json!(root.to_string_lossy().replace('\\', "/")));
        // 两张脸与 sys.ping 同产地（uptimeMs 两枪之间会走字 ⇒ 比除掉它的全部）
        let ping: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"sys.ping","args":{}}"#, &mut fake(true))).unwrap();
        let mut a1 = r["activation"].clone();
        let mut a2 = ping["result"]["activation"].clone();
        a1.as_object_mut().unwrap().remove("uptimeMs");
        a2.as_object_mut().unwrap().remove("uptimeMs");
        assert_eq!(a1, a2, "activation 两张脸分家＝同一颗产地被抄成两份");
        assert_eq!(r["bridge"], ping["result"]["bridge"], "bridge 两张脸分家");
        // 台架宿主⛔ 有窗 ⇒ openDocs 空数组；lastCompile 恒 null（零编译会话支）
        assert_eq!(r["openDocs"], json!([]));
        assert!(r["lastCompile"].is_null());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 13/15（sys.ctxSnapshot）：6 键全产＋桌面诚实值逐格（无文本编辑器/页签组/编译面板
    /// ⇒ null/[]/{open:false,lastJob:null}＝契约自述的合法支）；activeSandboxDoc 的 .djs 支两格
    /// （circuits 名单里＝circuit、外＝part）与「当前档⛔ 是 .djs ⇒ null」；openDocs 与 getStatus 同产地。
    /// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；诚实值被改成造假句柄＝本格红。
    #[test]
    fn sys_ctx_snapshot_reports_nulls_honestly() {
        let root = std::env::temp_dir().join(format!("vv-ctx-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("c.djs"), r#"{"cells":[]}"#).unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":["c.djs"],"bindings":{}}"#).unwrap();
        let mut h = fake(true);
        let fire = |h: &mut FakeHost| -> Value {
            serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.ctxSnapshot","args":{}}"#, h)).unwrap()
        };
        // 无当前档：六键全产，四颗 null＋两颗空壳
        let out = fire(&mut h);
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["activeEditor", "activeSandboxDoc", "compilePanel", "lastTextUri", "openDocs", "visibleTabs"], "契约 6 键: {r}");
        assert!(r["activeEditor"].is_null() && r["lastTextUri"].is_null() && r["activeSandboxDoc"].is_null());
        assert_eq!(r["compilePanel"], json!({ "open": false, "lastJob": Value::Null }));
        assert_eq!(r["openDocs"], json!([]));
        assert_eq!(r["visibleTabs"], json!([]));
        // 当前档＝c.djs 且在根表 circuits 名单 ⇒ circuit；name＝绝对斜杠形
        h.doc = Some("c.djs".into());
        let r2 = fire(&mut h);
        let want_name = root.join("c.djs").to_string_lossy().replace('\\', "/");
        assert_eq!(r2["result"]["activeSandboxDoc"], json!({ "name": want_name, "role": "circuit" }), "{}", r2["result"]);
        assert_eq!(r2["result"]["openDocs"], json!([{ "name": want_name, "dirty": false }]), "即改即落盘 ⇒ dirty:false 是实话");
        // 名单外 ⇒ part
        std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{}}"#).unwrap();
        assert_eq!(fire(&mut h)["result"]["activeSandboxDoc"]["role"], json!("part"));
        // 当前档⛔ 是 .djs（.v 源档）⇒ activeSandboxDoc null（它是**沙盒**粘滞档那张脸）
        h.doc = Some("top.v".into());
        let r4 = fire(&mut h);
        assert!(r4["result"]["activeSandboxDoc"].is_null());
        assert_eq!(r4["result"]["openDocs"], json!([{ "name": root.join("top.v").to_string_lossy().replace('\\', "/"), "dirty": false }]),
            "openDocs 是「活画布」脸⛔ 挑扩展名——与 getStatus 同产地同口径");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 14/15（res.parseFile）：双栏并呈逐格——main 栏三格（ANSI 端口全字段/dff 例化连接与行号/
    /// mainSelfDiff＝dff 族分岔证人）、lite 栏三颗、primitivesIgnored 三表差集逐字钉；.djs 支四栏＋
    /// parseError 两格；NOT_FOUND/BAD_EXT/BAD_ARGS 三支；cap_lists_256 折半/旗标/无可折三格。
    /// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；解析差＝verilogParseMainFixtures 成对尺先红＋本格红。
    #[test]
    fn res_parse_file_double_parses_and_caps() {
        let root = std::env::temp_dir().join(format!("vv-pf-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("top.v"), "module top(input clk, input [7:0] d, output reg [7:0] q);\n  dff u0 (.d(d), .q(q));\nendmodule\n").unwrap();
        std::fs::write(root.join("good.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"Alpha"},{"id":"i1","type":"Input","net":"n0"},{"id":"o1","type":"Output"}]}"#).unwrap();
        std::fs::write(root.join("bad.djs"), "not json").unwrap();
        std::fs::write(root.join("nocells.djs"), "{}").unwrap();
        std::fs::write(root.join("readme.txt"), "hi").unwrap();
        let fire = |path: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"res.parseFile","args":{{"path":"{path}"}}}}"#), &mut fake(true))).unwrap()
        };
        let out = fire("top.v");
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["bytes", "divergence", "kind", "parsers", "path", "primitivesIgnored"], "verilog 支键集（帽不咬时 ⛔ 多 truncated/capBytes）: {r}");
        assert_eq!(r["kind"], json!("verilog"));
        assert_eq!(r["bytes"], json!(std::fs::metadata(root.join("top.v")).unwrap().len()), "bytes＝盘上字节数");
        // main 栏：ANSI 端口全字段（方向回摆/reg 前导/宽度/signed）
        let mods = r["parsers"]["main"]["modules"].as_array().unwrap();
        assert_eq!(mods[0]["name"], json!("top"));
        assert_eq!(mods[0]["ports"], json!([
            { "name": "clk", "direction": "input", "width": 1, "isSigned": false },
            { "name": "d", "direction": "input", "width": 8, "isSigned": false },
            { "name": "q", "direction": "output", "width": 8, "isSigned": false },
        ]), "ANSI 切段＋逐项: {}", mods[0]);
        // main 栏例化：dff 照收（INSTANTIATIONS 表不列 dff）＋连接与行号
        assert_eq!(r["parsers"]["main"]["instances"], json!([
            { "name": "u0", "module": "dff", "line": 2, "connections": [{ "port": "d", "expr": "d" }, { "port": "q", "expr": "q" }] },
        ]), "dff u0 在第二行: {}", r["parsers"]["main"]["instances"]);
        // lite 栏三颗
        assert_eq!(r["parsers"]["lite"]["modules"], json!(["top"]));
        assert_eq!(r["parsers"]["lite"]["instances"], json!(["dff"]), "lite 表不列 dff ⇒ 照收");
        assert_eq!(r["parsers"]["lite"]["instancesWithLines"], json!([{ "name": "dff", "line": 2 }]));
        // divergence：instances 两栏同收 ⇒ 空差；mainSelfDiff＝主栏 own 两面（P5 案底证人）
        assert_eq!(r["divergence"]["modules"], json!({ "onlyMain": [], "onlyLite": [] }));
        assert_eq!(r["divergence"]["instances"], json!({ "onlyMain": [], "onlyLite": [] }));
        assert_eq!(r["divergence"]["mainSelfDiff"], json!(["dff"]), "parseVerilogInstances(main) 跳 dff 族、parseInstantiations 不跳");
        // primitivesIgnored：三表差集逐字钉（词表漂移＝这格红）
        assert_eq!(r["primitivesIgnored"]["onlyInstancesTable"], json!(["dff", "dffs", "dffe", "dlatch", "adffe", "tri", "tri0", "tri1", "wand", "wor", "specify", "endspecify", "defparam"]));
        assert_eq!(r["primitivesIgnored"]["onlyInstantiationsTable"], json!([]));
        assert_eq!(r["primitivesIgnored"]["liteVsMainInstances"]["onlyLite"], json!([]));
        assert_eq!(r["primitivesIgnored"]["liteVsMainInstances"]["onlyMain"],
            json!(["dff", "dffs", "dffe", "dlatch", "adffe", "function", "endfunction", "task", "endtask", "for", "while", "integer", "signed", "supply0", "supply1", "tri", "tri0", "tri1", "wand", "wor", "specify", "endspecify", "defparam"]), "P4 起 generate/endgenerate/genvar 进 lite 表⇒差集少了那三颗（⛔ 再把它们写回这里＝fake 差集）");
        assert!(r["primitivesIgnored"]["note"].as_str().unwrap().contains("dff 族在册"));
        // .djs 支四栏：cells/subcircuits（dedup）/inputs/outputs（'?' 兜底，⛔ dedup）
        let g = fire("good.djs");
        assert_eq!(g["result"]["kind"], json!("djs"));
        assert_eq!(g["result"]["cells"], json!(3));
        assert_eq!(g["result"]["subcircuits"], json!(["Alpha"]));
        assert_eq!(g["result"]["inputs"], json!(["n0"]));
        assert_eq!(g["result"]["outputs"], json!(["?"]), "net 缺省＝'?'");
        assert!(g["result"]["parseError"].is_null());
        // parseError 两格：坏 JSON（引擎原生串）／顶层无 cells
        assert!(fire("bad.djs")["result"]["parseError"].as_str().unwrap_or("").len() > 3);
        assert_eq!(fire("nocells.djs")["result"]["parseError"], json!("顶层没有 cells 数组"));
        // 三支：NOT_FOUND/BAD_EXT 是 ok:true 的 verdict 支；穿越是 BAD_ARGS 错误信封
        let nf = fire("ghost.v");
        assert_eq!(nf["ok"], json!(true));
        assert_eq!(nf["result"]["verdict"], json!("NOT_FOUND"));
        assert_eq!(fire("readme.txt")["result"]["verdict"], json!("BAD_EXT"));
        let esc: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"res.parseFile","args":{"path":"../../etc/x.v"}}"#, &mut fake(true))).unwrap();
        assert_eq!(esc["code"], json!("BAD_ARGS"), "穿越拒: {esc}");
        // cap_lists_256 三格：折半留头到装下＋旗标先入场；len>1 才候选（单颗数组⛔ 动）；无可折＝照交
        let big = json!({ "arr": (0..1000).map(|i| json!(format!("{:04x}", i).repeat(600))).collect::<Vec<Value>>() });
        let capped = cap_lists_256(big);
        assert_eq!(capped["truncated"], json!(true));
        assert_eq!(capped["capBytes"], json!(262144));
        let kept = capped["arr"].as_array().unwrap().len();
        assert!(kept < 1000 && kept > 0, "折半留头: {kept}");
        assert_eq!(capped["arr"][0].as_str().unwrap(), "0000".repeat(600), "留头不留尾");
        assert!(json_bytes(&capped) <= 262144, "装不下就是帽漏了: {}", json_bytes(&capped));
        let stuck = cap_lists_256(json!({ "s": "x".repeat(300000), "one": ["只一颗⛔ 折"] }));
        assert_eq!(stuck["truncated"], json!(true));
        assert_eq!(stuck["one"].as_array().unwrap().len(), 1, "len>1 才候选——单颗数组⛔ 动");
        assert_eq!(stuck["s"].as_str().unwrap().len(), 300000, "没有可折的＝超帽照交（扩展壳同支）");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// 第一梯队 15/15（graph.read＝契约第 65 颗，两壳同臂）：主格（cells/nets/drivers/键集）＋
    /// expand 三档（none 不透明进 unknownPorts／shallow 嵌图推端口／full 内联搭桥）＋include 收窄＋
    /// 四支拒单（BAD_EXT/NOT_FOUND/PARSE_ERROR＝ok:true verdict 支；词表外 expand＝BAD_ARGS 信封）＋
    /// TOO_LARGE 帽格（20001 颗 cells 实测数进文案）。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；
    /// 语义差＝graph_read_fixture_parity（黄金对拍）先红＋本格红。
    #[test]
    fn graph_read_reads_the_netlist_honestly() {
        let root = std::env::temp_dir().join(format!("vv-gr-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 最小两层档：顶层 in_a + ha1(Subcircuit 嵌 half 图) + out_s
        let two_level = r#"{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":1,"y":1}},{"id":"ha1","type":"Subcircuit","celltype":"half","subcircuitGraph":{"cells":[{"id":"i1","type":"Input","bits":1,"net":"a","order":0,"position":{"x":1,"y":1}},{"id":"g1","type":"Xor","bits":1,"inputs":2},{"id":"o1","type":"Output","bits":1,"net":"s","order":1,"position":{"x":9,"y":1}},{"id":"w1","type":"Wire","isLink":true,"source":{"id":"i1","port":"out"},"target":{"id":"g1","port":"in1"}},{"id":"w2","type":"Wire","isLink":true,"source":{"id":"g1","port":"out"},"target":{"id":"o1","port":"in"}}]}},{"id":"out_s","type":"Output","bits":1,"net":"s","order":1,"position":{"x":9,"y":1}},{"id":"t1","type":"Wire","isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"ha1","port":"a"}},{"id":"t2","type":"Wire","isLink":true,"source":{"id":"ha1","port":"s"},"target":{"id":"out_s","port":"in"},"netname":"s"}]}"#;
        std::fs::write(root.join("two.djs"), two_level).unwrap();
        std::fs::write(root.join("bad.djs"), "not json").unwrap();
        std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
        let fire = |args: &str| -> Value {
            serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"graph.read","args":{args}}}"#), &mut fake(true))).unwrap()
        };
        // 主格·缺省 shallow：键集＋Subcircuit 端口推导＋drivers
        let out = fire(r#"{"path":"two.djs"}"#);
        assert_eq!(out["ok"], json!(true), "{}", out);
        let r = &out["result"];
        assert_eq!(r["ok"], json!(true));
        let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
        keys.sort();
        assert_eq!(keys, vec!["basis", "bytes", "cells", "nets", "ok", "path", "subcircuits", "total", "truncated", "unknownPorts"], "键集: {r}");
        assert_eq!(r["truncated"], json!(false));
        assert_eq!(r["total"], json!(6), "total＝三段截前总颗数（number 族＝hierarchy/doctor 同族）");
        assert_eq!(r["basis"]["parser"], json!("graphModel/1"));
        assert_eq!(r["unknownPorts"], json!([]));
        let ha1 = r["cells"].as_array().unwrap().iter().find(|c| c["id"] == json!("ha1")).unwrap();
        assert_eq!(ha1["ports"], json!([{ "name": "a", "dir": "in", "bits": 1 }, { "name": "s", "dir": "out", "bits": 1 }]), "嵌图推端口（内 Input＝in／内 Output＝out）: {ha1}");
        assert_eq!(r["subcircuits"], json!([{ "instance": "ha1", "celltype": "half", "chain": "ha1" }]));
        let nets = r["nets"].as_array().unwrap();
        let net_a = nets.iter().find(|n| n["name"] == json!("a")).unwrap();
        assert_eq!(net_a["drivers"], json!([{ "cell": "in_a", "port": "out" }]), "a 的驱动＝顶层 Input");
        let net_s = nets.iter().find(|n| n["name"] == json!("s")).unwrap();
        assert_eq!(net_s["drivers"], json!([{ "cell": "ha1", "port": "s" }]), "shallow：实例端口是驱动位");
        // expand=none：Subcircuit 不透明 ⇒ unknownPorts 如实报
        let none = fire(r#"{"path":"two.djs","expand":"none"}"#);
        assert_eq!(none["result"]["unknownPorts"], json!(["ha1"]));
        assert_eq!(none["result"]["cells"].as_array().unwrap().iter().find(|c| c["id"] == json!("ha1")).unwrap()["ports"], json!([]));
        // expand=full：内层内联（前缀 id）＋搭桥（net a 含顶层/实例口/内层器件）
        let full = fire(r#"{"path":"two.djs","expand":"full"}"#);
        let fr = &full["result"];
        assert_eq!(fr["total"], json!(9), "6 cells（3 顶层＋3 内层）＋2 nets＋1 sub＝截前总颗数");
        let fa = fr["nets"].as_array().unwrap().iter().find(|n| n["name"] == json!("a")).unwrap();
        let fa_members: Vec<String> = fa["members"].as_array().unwrap().iter().map(|m| format!("{}::{}", m["cell"].as_str().unwrap(), m["port"].as_str().unwrap())).collect();
        assert!(fa_members.contains(&"ha1::a".to_string()) && fa_members.contains(&"ha1/i1::out".to_string()) && fa_members.contains(&"ha1/g1::in1".to_string()),
            "搭桥＝实例端口 ∪ 内层 IO ∪ 内层下游: {fa_members:?}");
        // include 收窄：只要 nets ⇒ cells 缺席
        let inc = fire(r#"{"path":"two.djs","include":["nets"]}"#);
        assert!(inc["result"].get("cells").is_none());
        assert!(inc["result"]["nets"].is_array());
        // 四支拒单
        assert_eq!(fire(r#"{"path":"top.v"}"#)["result"]["verdict"], json!("BAD_EXT"));
        assert_eq!(fire(r#"{"path":"ghost.djs"}"#)["result"]["verdict"], json!("NOT_FOUND"));
        assert_eq!(fire(r#"{"path":"bad.djs"}"#)["result"]["verdict"], json!("PARSE_ERROR"));
        let bad_expand = fire(r#"{"path":"two.djs","expand":"deep"}"#);
        assert_eq!(bad_expand["code"], json!("BAD_ARGS"), "词表外 expand＝信封拒单: {bad_expand}");
        // TOO_LARGE 帽格：20001 颗器件（实测数进文案；⛔ 截断冒充全图）
        let mut many = String::from(r#"{"cells":["#);
        for i in 0..20001 {
            if i > 0 { many.push(','); }
            many.push_str(&format!(r#"{{"id":"d{i}","type":"Input","bits":1,"net":"n{i}"}}"#));
        }
        many.push_str(",");
        many.push_str(r#"{"id":"w0","type":"Wire","isLink":true,"source":{"id":"d0","port":"out"},"target":{"id":"d1","port":"in"}}]}"#);
        std::fs::write(root.join("huge.djs"), many).unwrap();
        let huge = fire(r#"{"path":"huge.djs"}"#);
        assert_eq!(huge["ok"], json!(false));
        assert_eq!(huge["code"], json!("TOO_LARGE"));
        assert!(huge["message"].as_str().unwrap().contains("cells=20001"), "实测数进文案: {}", huge["message"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R229／#125：注册表的**读写切分**从此由这颗臂量，⛔ 再让注释当那本账。
    /// 起因＝#125 那批"源码注释里的叙述性颗数"逐颗定性：八颗「现读 N 颗」里七颗站得住
    /// （四颗明写是历史／反事实，三颗那颗数已有尺或类型层背书），剩下这一族数是**死数字**——
    /// 注释写着"4 读＋5 写"而同一跑 assert 的是 10 颗。判据来源＝表本身那颗 `perm`，
    /// ⛔ 在这里抄名单（名单轴由 `approving_ids()` 现算、颗数由 `approval_needs_and_facts_shapes_agree` 棘轮）。
    #[test]
    fn registry_read_write_split_is_measured_not_narrated() {
        let read = DESKTOP_TOOLS.iter().filter(|t| t.perm == "read").count();
        let write = DESKTOP_TOOLS.len() - read;
        assert_eq!(read, 31, "读面颗数漂了——`agent.rs` 那句『桥已就位』的上屏话与 §3.2 那份清单都跟着这颗走；改这颗要先写清新加的那颗是谁、给谁用（2026-11-04 §2.3 第一梯队：5＋circuits.list＋res 六颗＋compile.closure/hierarchy＋bindings.explain/audit＋project.doctor＋sys.ping/getStatus/ctxSnapshot＋graph.read；2026-11-06 P0-2 块A：＋graph.cone——扇入/扇出锥，agent 答『改这颗影响谁』的读面首颗；块C：＋graph.loops——组合环检测，仿真震荡/multiple sources 的头号嫌犯直查；块B：＋graph.paths——两点间路径，『按键到数码管中间过了哪些门』的直答颗；P0-3a：＋host.getConfig——agent 现读生效配置（RPC 臂既有，§2.2 默认暴露收口）；P1-1a：＋graph.drc——文件域 DRC 连线层七规则，『这图连线有没有硬伤』的直答颗；P1-2a：＋graph.hierarchy——.djs 侧层次树＋同名对账，『这颗实例里装了什么/内外同名是不是同一根』的直答颗；P1-2b：＋graph.impact——变更影响面（锥＋穿透＋绑定反查）；P1-3：＋graph.timingShape——时序结构近似（⛔ 签核）；P2-2：＋graph.cdc——时钟域 CDC 候选（启发式 info 级）；#13 P3-e：＋user.runTool＋user.listTools——自建工具机制的读面两颗（跑沙箱＋列名册））");
        assert_eq!(write, 23, "写面颗数漂了——放开哪几颗归契约档位（`registry_authorization_matches_the_contract` 逐颗对），这颗只数切分（R250/#176：5＋sys.exec；R407/W3：＋bindings.materialize；2026-11-04 §2.3 第二梯队 1-6/13：＋circuits.toggle＋bindings.set＋bindings.complete＋compile.completeBindings＋fs.rename＋fs.move＋fs.delete＋fs.duplicateFile；9/13：＋fs.duplicateFolder；10/13：＋fs.createFile；11/13：＋fs.createFolder；12/13：＋fs.import；13/13：＋compile.compileAndShow；#13 P3-e：＋user.installTool/rollbackTool/uninstallTool——自建工具机制的写面三颗）");
        // 反件（⛔ 两颗尺咬同一维）：这颗只保证 `perm` 词表本身没被改写，档位对账⛔ 在这里做。
        // R250/#176：`process` 进桌面词表——契约枚举本有此档（compileAndShow/agentRun 同档），逃生舱 sys.exec 落它。
        assert!(DESKTOP_TOOLS.iter().all(|t| t.perm == "read" || t.perm == "file-write" || t.perm == "config-write" || t.perm == "process"),
            "注册表冒出词表外的 `perm` 值＝上面那两颗切分计数会静默把新档归错一类");
    }

    /// P0-3b（2026-11-06）：契约 mcp 面 − 桌面名册的子集差＝**恰这两颗**，逐颗点名＋豁免出处随钉——
    /// 多一颗＝§2.2「已实现＝默认暴露」破了的新劈叉；少一颗＝豁免过期（先销账再动本尺，⛔ 反过来养）。
    /// 设计稿 §5.1 P0-3 行的「contractMcpOffDesktop 计数下降断言」落此（14 颗镜像经 §2.3 梯队早已落齐，
    /// 现读差额＝2：fs.appendTextFile／res.searchProject＝**桌面未实现**的豁免，名册诚实机制（没有就不报）
    /// 原样罩着；#13 P3-e（2026-11-07）user.* 五颗上桌（rquickjs 沙箱＋.vv/tools 落盘）＝从豁免集销账。
    #[test]
    fn contract_mcp_minus_desktop_is_exactly_the_exempt_set() {
        let d = crate::gates::defaults();
        let mcp_ids: Vec<String> = d["tools"].as_object().unwrap().iter()
            .filter(|(_, v)| v["surfaces"].as_array().map(|a| a.iter().any(|x| x.as_str() == Some("mcp"))).unwrap_or(false))
            .map(|(k, _)| k.clone())
            .collect();
        let mut gap: Vec<String> = mcp_ids.iter()
            .filter(|id| !DESKTOP_TOOLS.iter().any(|dt| &dt.id == id))
            .cloned()
            .collect();
        gap.sort();
        assert_eq!(gap, DESKTOP_MCP_EXEMPT.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            "契约 mcp 面 − 桌面名册的差额变了——新差额要说出「桌面为什么⛔ 实现它」并随本尺同批登记（在册豁免：\
            fs.appendTextFile／res.searchProject＝扩展壳独有，桌面⛔ 实现（与 fs.delete 同款先例：⛔ 为凑数造半颗，\
            gates.rs 产品账那颗钉的注里在册）；host.getConfig 已于 P0-3a 补挂——它**已实现**（RPC 臂 \
            protocol::get_config），此前的缺席是劈叉不是豁免；user.installTool／user.runTool＝#13 P3-a 会话级沙箱（Node vm）——\
            桌面壳跟进归 USER_TOOLS §11 梯队（沙箱要 QuickJS＝⛔ 新 crate 纪律，那一批改；P3-c 工程级落盘同批））");
    }

    /// R200／#151：目录里那颗 `surfaces` 必须＝**生效契约**的原值。
    /// 缺陷本体＝硬写 `["mcp"]`：工程把 mcp 面裁掉之后目录照报可用，agent 只能靠真打一枪才知道被谁拦
    /// （这条路上⛔ `sys.describeTool`＝#146）。所以这颗测试把"目录说的"与"闸做的"放在**同一跑**里比。
    #[test]
    fn the_catalog_reports_the_effective_surfaces() {
        let root = std::env::temp_dir().join(format!("vv-cat-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let ask = || -> Value {
            let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true)))
                .expect("目录那一枪的回包不是合法 json");
            assert_eq!(out["ok"], json!(true), "sys.listTools 自己就⛔ 通: {}", out);
            out["result"]["tools"].as_array().unwrap().iter().find(|t| t["id"] == json!("fs.writeTextFile")).cloned().unwrap()
        };
        // 正件 1：没那份档＝默认账（`fs.writeTextFile` 逐字＝["ui","mcp"]，⛔ 是那颗硬写的 ["mcp"]）。
        assert_eq!(ask()["surfaces"], json!(["ui", "mcp"]), "目录里那颗 surfaces ⛔ 是生效契约的原值");
        let top: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(top["result"]["scope"], json!("desktop-registry"));
        assert!(top["result"].get("apiVersion").is_some() && top["result"].get("surfacesGlobal").is_some(),
            "顶层那两颗缺席＝目录分不出\"整台端点被关\"与\"单颗被裁\"");

        // 正件 2（缺陷本体的那一档）：工程把 mcp 面裁掉⇒目录**当场就说**，且闸与目录同一颗源。
        std::fs::write(root.join(".vv").join("api.json"), r#"{"tools":{"fs.writeTextFile":{"surfaces":["ui"]}}}"#).unwrap();
        assert_eq!(ask()["surfaces"], json!(["ui"]), "目录照报 mcp 可用＝#151 那颗坏形状回来了");
        let shot: Value = serde_json::from_str(&handle_line(
            &root, r#"{"id":3,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"x"}}"#, &mut fake(true),
        )).unwrap();
        assert_eq!(shot["code"], json!("SURFACE_DENIED"), "目录说关了而闸⛔ 这么判＝两颗源各说各话");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R208（#121）：目录行带**折后旋钮**——工程档写的 `timeoutMs`/`maxConcurrent` 经 fold 出现在行上，
    /// 没写的行零噪音（默认账零实例＝`defaults_roster` 那颗哨兵的同向正件）。
    /// 与扩展壳 `sys.listTools` rows 那两键同形（镜像证人：extensionHost「行带折后旋钮」那颗）。
    #[test]
    fn the_catalog_reports_the_effective_knobs() {
        let root = std::env::temp_dir().join(format!("vv-knob-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let ask = || -> Value {
            let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true)))
                .expect("目录那一枪的回包不是合法 json");
            assert_eq!(out["ok"], json!(true), "sys.listTools 自己就⛔ 通: {}", out);
            out["result"]["tools"].as_array().unwrap().iter().find(|t| t["id"] == json!("fs.writeTextFile")).cloned().unwrap()
        };
        let bare = ask();
        assert!(bare.get("timeoutMs").is_none() && bare.get("maxConcurrent").is_none(),
            "默认账零实例＝行上零噪音（工程没写旋钮也冒键＝agent 分不清哪颗是真话）");
        std::fs::write(root.join(".vv").join("api.json"),
            r#"{"tools":{"fs.writeTextFile":{"timeoutMs":2345,"maxConcurrent":2}}}"#).unwrap();
        let kn = ask();
        assert_eq!(kn["timeoutMs"], json!(2345), "折后 timeoutMs 没上行＝桥那侧超时分档断了源");
        assert_eq!(kn["maxConcurrent"], json!(2), "折后 maxConcurrent 没上行＝并发帽断了源");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// R200／#150：面向 agent 的那几句话⛔ 再抄第二遍颗数／写面下落（`mcp/mcp-server.cjs:80-85` 把
    /// 卡片 description 与 NOT_REGISTERED 的 message/hint 原样送进 MCP `tools/list` 与报错里）。
    /// ⚠ 只切**卡片体内**：文件头那段是历史（"v1 曾＝只读三颗"），拿整档禁项尺扫＝抓到自己的史料（名册 483 那族）。
    #[test]
    fn agent_facing_strings_stay_free_of_hardcoded_counts() {
        let src = include_str!("mcpserver.rs");
        // ⚠ 卡片体的**尾锚**：R226／#123 摘掉了 `required: &[]` 那颗（必填归名册），改按下一颗字段 `returns:` 收口
        // ——搬走一段代码＝同批搬走指着它的所有针（名册 734 族），否则这把尺会在自己的锚上读到整段尾巴。
        let card = src.split("id: \"sys.listTools\"").nth(1).expect("sys.listTools 那张卡片没了").split("returns:").next().unwrap();
        for bad in ["只读三颗", "恒为 0 颗", "0 颗"] {
            assert!(!card.contains(bad), "目录卡片 description 里又出现「{bad}」＝颗数被抄进面向 agent 的话里");
        }
        assert!(card.contains("total"), "description 必须指向那颗现读的 `total`（正件：证明上面的禁项⛔ 是把话做哑）");
        let nreg = src.split("API_NOT_REGISTERED]").nth(1).expect("NOT_REGISTERED 那支没了").split("\"hint\"").nth(1).unwrap().split("}).to_string()").next().unwrap();
        assert!(!nreg.contains("真过浮卡"), "hint 又把写面下落说成统一事实（8 颗里只 2 颗真经浮卡）");
        assert!(nreg.contains("requiresApproval"), "hint 要说清放行归哪颗档（正件）");
    }

    /// 读契约正本（桌面壳运行时⛔ 带这份档，它是**开发期与对账期**的唯一档位真源）。
    fn contract_tools() -> Value {
        let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../extension/api/vv-api.defaults.json");
        let raw = std::fs::read_to_string(&p)
            .unwrap_or_else(|e| panic!("契约档读不到：{}（{e}）", p.display()));
        serde_json::from_str(&raw).expect("vv-api.defaults.json ⛔ 是合法 json")
    }

    /// R197·桌面注册表的**授权四字段**逐颗等于契约（perm／sideEffects／requiresApproval／surfaces∋mcp），
    /// R198 再把 `returns` 也纳进来，并按契约的 ` | ` **分支**比（两颗写面那颗串旧版在说一件实现体从没做的事：`skipped` 从未存在过；
    /// `sys.listTools` 两壳各交一支，从此靠分支对齐而不是靠豁免）。
    /// ⚠ 只剩**一颗**有意分岔走下面那份带理由的名单，且名单每颗都反向查"现在确实还分岔"（⛔ 让过期名单把闸养瞎）：
    ///   · `sys.selfCheck`＝两壳各交自己的事实（见那份名单的原文）。
    /// 历史：这里曾有第二颗 `host.saveExportFile`——契约 `string|false` 的 `false` 那支是"用户在保存对话框
    /// 按了取消"，而弹框只发生在桌面**人面**（`protocol::save_export_ui_at`，§4#2 下半颗 R211），MCP 面＝agent 直调
    /// `save_export` ⛔ 弹框 ⇒ 那一支在 MCP 面永不出现。**R299／#192 把那颗回包拆成三颗字段后，两面形状重新相等**
    /// ⇒ 豁免随之摘掉（留着就是"过期名单把闸养瞎"那一形）。两面各说真话的差别改由字段本身承担：
    /// `cancelled` 在 MCP 面恒 false、`snapshot` 在让位那条路上恒 null。
    /// 为什么必须由 cargo 再跑一遍（vitest 那侧也有同款尺）：这张表住在 Rust，而 vitest 那把靠**正则切片**读它——
    /// 切片形状一改（多一个字段、换行缩进）那把尺就静默少抓几颗。这颗吃的是编译进程序的 `DESKTOP_TOOLS` 本体＝
    /// agent 真正看到的值（"声明式证据要问调用点在哪一行"那一族的路径版）。
    #[test]
    fn registry_authorization_matches_the_contract() {
        let c = contract_tools();
        let c = &c["tools"];
        let known: std::collections::HashMap<&str, &str> = [
            ("sys.selfCheck", "两壳各交自己的事实：扩展壳有 registry 运行期词表（registeredTools/pendingHandlers）与缓冲批量落盘机制（audit.ready/pending），桌面⛔ 这两族——注册表是静态表、账一行一写；lost/lastError ⑤起两壳同上桌（桌面一枪一行直写、每失败一次恰丢一行，counter 早有只是没念）。桌面专属的 contractMcpOffDesktop（子集差报数）扩展壳同样没有。共有维（drift.registeredOffContract/override/grants/verdict/findings）语义逐字对齐。"),
        ].into_iter().collect();
        let mut checked = 0usize;
        let mut approved: Vec<&str> = Vec::new();
        for t in DESKTOP_TOOLS {
            let ct = &c[t.id];
            assert!(ct.is_object(), "{}：桌面在册而契约查无此 id＝假同名牌子", t.id);
            assert_eq!(ct["perm"].as_str().unwrap_or("read"), t.perm,
                "{}·perm 分岔（桌面＝{}）——档位只许契约一处定", t.id, t.perm);
            assert_eq!(ct["sideEffects"].as_str().unwrap_or("none"), t.side_effects,
                "{}·sideEffects 分岔（桌面＝{}）——agent 在两壳看到的副作用种类必须同一句", t.id, t.side_effects);
            assert_eq!(ct["requiresApproval"].as_bool().unwrap_or(false), t.requires_approval,
                "{}·requiresApproval 分岔（桌面＝{}）——同一道审批⛔ 两壳相反答案", t.id, t.requires_approval);
            assert!(ct["surfaces"].as_array().map(|s| s.iter().any(|v| v == "mcp")).unwrap_or(false),
                "{}：契约 mcp 面没它＝mcp-server.cjs 过滤后 agent 看不见这颗", t.id);
            let want = ct["returns"].as_str().unwrap_or("");
            // R198：契约那一栏用 ` | ` 分互斥下落（语法正本＝shared/returnsShape.ts）⇒ 桌面只要**等于其中一支**即为对齐，
            //   `sys.listTools` 靠这条从"有意分岔名单"里销了账（两壳各交一支，各自都说得出自己交了哪一支）。
            if !want.is_empty() && !want.split(" | ").any(|b| b == t.returns) {
                assert!(known.contains_key(t.id),
                    "{}·returns 分岔而⛔ 在有意分岔名单里（桌面＝{} / 契约＝{}）——要么对齐某一支，要么写清为什么两壳本来不同",
                    t.id, t.returns, want);
            }
            assert!(!t.returns.is_empty(), "{}：回值形状空牌（tools/list 交出去没人看得懂）", t.id);
            if t.requires_approval { approved.push(t.id); }
            checked += 1;
        }
        // ⚠ 门槛：一把"读不到就算过"的尺＝静默全绿（名册 485 那一族）
        assert!(checked >= 8, "对账只跑了 {checked} 颗＝这张表或这把尺坏了");
        // 反向：名单里每一颗**现在确实还分岔**（⛔ 让过期名单把闸养瞎——同 contractReturns ② 那颗"少一颗＝已修好要销账"）
        for (id, why) in known.iter() {
            assert_ne!(c[*id]["returns"].as_str().unwrap_or(""), DESKTOP_TOOLS.iter().find(|t| t.id == *id).map(|t| t.returns).unwrap_or(""),
                "{id} 的有意分岔已经不存在了（{why}）＝这颗名单该销账");
        }
        // 契约 true ∩ 桌面在册 ＝ 桌面审批颗（反向也要相等：契约要点头的颗一旦入册就必须点头）
        let want: Vec<&str> = DESKTOP_TOOLS.iter().map(|t| t.id)
            .filter(|id| c[*id]["requiresApproval"].as_bool().unwrap_or(false)).collect();
        assert_eq!(approved, want, "桌面审批颗与契约档位不等（名单＝{:?} / 契约 {:?}）", approved, want);
    }

    #[test]
    fn handle_line_refuses_without_lying() {
        let root = std::env::temp_dir();
        let bad: Value = serde_json::from_str(&handle_line(&root, "not json", &mut fake(true))).unwrap();
        assert_eq!(bad["ok"], json!(false));
        assert_eq!(bad["code"], json!("BAD_REQUEST"));
        assert!(bad.get("hint").is_some(), "协议错不说怎么修＝让调用方猜");
        let ghost: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"fs.nope","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(ghost["ok"], json!(false));
        assert_eq!(ghost["code"], json!("NOT_REGISTERED"));
        assert!(ghost["message"].as_str().unwrap().contains("[API_NOT_REGISTERED]"), "两壳同码壳⛔ 掉（§4#18）");
        assert_eq!(ghost["traceId"].as_str().unwrap().len(), 8, "人手里那串＝账上那行");
    }

    /// R268／#184：非法输入那一族的**桌面那一侧**读者。名册＝`shared/agentEntryFailures.json`，
    /// 同一张表的另两侧＝扩展壳与那颗发进包里的桥（`tests/unit/mcpBridge.test.ts` 的①②格）。
    /// ⚠ 两副词表是分层而⛔ 分岔：壳↔执行器用字符串码（这一颗），MCP 客户端↔桥用 JSON-RPC 数值码。
    /// 名册点了桌面这颗入口而这里没跑到＝那张表的③那格红（在册⛔ 可达・⛔ 有生产者那一维）。
    #[test]
    fn agent_entry_failures_match_the_roster() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/agentEntryFailures.json"))
            .expect("名册读不出＝先修名册，⛔ 让这颗尺静默跳过");
        let root = std::env::temp_dir();
        let mut ran = 0usize;
        for (class, row) in fx["expects"].as_object().unwrap() {
            let want = match row.as_object().unwrap().get("desktopPipe") {
                Some(w) => w,
                None => continue,
            };
            if want.get("skip").is_some() {
                assert!(!want["skip"].as_str().unwrap().trim().is_empty(), "{}・skip 要写 why", class);
                continue;
            }
            let line = fx["classes"].as_array().unwrap().iter()
                .find(|c| c["id"].as_str() == Some(class.as_str()))
                .and_then(|c| c["lines"]["envelope"].as_str())
                .unwrap_or_else(|| panic!("类 {} 没给 envelope 那一行", class));
            let out: Value = serde_json::from_str(&handle_line(&root, line, &mut fake(true))).unwrap();
            assert_eq!(out["ok"], want["ok"], "{}・ok", class);
            assert_eq!(out["code"], want["code"], "{}·桌面那颗入口交的码与名册不同（同一类非法输入三处两张脸）", class);
            assert_eq!(out["id"], want["id"], "{}・那颗 id 要照原样还，认不出才交 null", class);
            if want["traceId"] == json!(true) {
                assert!(out.get("traceId").is_some(), "{}・协议错也要带得回账的那串", class);
            }
            match want.get("hint").and_then(|h| h.as_bool()) {
                Some(true) => assert!(out.get("hint").is_some(), "{}・协议错不说怎么修＝让调用方猜", class),
                Some(false) => assert!(out.get("hint").is_none(), "{}・名册说这颗⛔ 许带 hint", class),
                None => {}
            }
            ran += 1;
        }
        assert!(ran > 0, "桌面这颗入口一颗案子都没跑＝这一维在尺外空转（名册 996）");
    }

    /// R200／#137：缺必填那颗要落 `error`（调用方把枪打歪），⛔ 落 `denied`——那词在扩展壳专指
    /// "人在浮卡上摇了头"（`toolRegistry.ts` 的 `fail('NOT_APPROVED','denied')`），拿它当万用词
    /// 会让读账的一方（人也包括 `sys.readAudit` 那端的 agent）把"实参没带对"听成"用户拒绝了"，
    /// 而这两句的下一枪完全不同：前者改实参重打，后者⛔ 重打。
    #[test]
    fn bridge_logs_bad_args_as_error_not_as_a_human_refusal() {
        let root = std::env::temp_dir().join(format!("vv-mcp-va-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":9,"tool":"fs.writeTextFile","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["code"], json!("BAD_ARGS"), "缺 uri/content＝BAD_ARGS：{out}");
        let day = audit::today();
        let text = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap_or_default();
        let line = text.lines().rev().find(|l| l.contains("fs.writeTextFile")).expect("那一枪要上账");
        assert!(line.contains(r#""verdict":"error""#), "缺实参那颗要落 error，账上却是：{line}");
        assert!(!line.contains(r#""verdict":"denied""#), "`denied` 专指人摇头，⛔ 当万用词：{line}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// #135 收口：在场≠合法——必填在场而类型对不上（uri:42）也要当场 BAD_ARGS 点名，
    /// 句子与扩展壳 `toolRegistry.ts` 那句逐字同串（两壳两张脸＝账⛔ 能并读）。
    /// 判据主人＝`gates::arg_type_ok`（镜像 `shared/apiProbe.ts::argTypeOk`，预演同吃）；
    /// 同一颗枪走 sys.describeTool 的预演要交同一句——预演与执行闸分家＝预演⛔ 能当证据。
    #[test]
    fn bridge_rejects_present_but_mistyped_args() {
        let root = std::env::temp_dir().join(format!("vv-mcp-135-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":11,"tool":"fs.writeTextFile","args":{"uri":42,"content":"x"}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["code"], json!("BAD_ARGS"), "uri 在场而类型不合＝BAD_ARGS（在场≠合法）：{out}");
        assert!(out["message"].as_str().unwrap_or("").contains("[API_BAD_ARGS]"), "两壳同码壳⛔ 掉");
        assert!(out["message"].as_str().unwrap_or("").contains("实参类型不合：uri"), "要点名那颗坏类型实参：{out}");
        assert!(!out["hint"].is_null(), "拒了不说怎么修＝让调用方猜：{out}");
        let probe: Value = serde_json::from_str(&handle_line(&root, r#"{"id":12,"tool":"sys.describeTool","args":{"tool":"fs.writeTextFile","args":{"uri":42,"content":"x"}}}"#, &mut fake(true))).unwrap();
        assert_eq!(probe["ok"], json!(true), "预演零副作用照走：{probe}");
        assert_eq!(probe["result"]["gates"]["badTypes"], json!(["uri"]), "预演也要点名那颗（同尺）：{probe}");
        assert!(
            probe["result"]["gates"]["blockers"].as_array().unwrap_or(&vec![]).iter()
                .any(|b| b.as_str().unwrap_or("").contains("实参类型不合：uri")),
            "预演句子与执行闸同串：{probe}"
        );
        let fine: Value = serde_json::from_str(&handle_line(&root, r#"{"id":13,"tool":"bindings.get","args":{"doc":"top.v"}}"#, &mut fake(true))).unwrap();
        assert_eq!(fine["ok"], json!(true), "类型对得上的枪照走（⛔ 把类型闸做成新墙）：{fine}");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn bindings_get_reads_the_same_chain_as_rpc() {
        let root = std::env::temp_dir().join(format!("vv-mcp-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join("sub")).unwrap();
        std::fs::write(root.join(".verilogviz.json"), r#"{"bindings":{"top.v::a1":"adder.v"}}"#).unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true));
        // R301／#193：mcp 面那张牌与契约都写 `bindings:Record<string,string>` ⇒ 回包要包这一层
        //（旧形交**裸图**＝牌吹了回包没有的键）。⛔ 把这格抄窄成"有 bindings 这颗"就完事——
        // 它的本体是**链合并后的那颗值真在**（与 RPC `getAllBindings` 同一条主人）。
        assert_eq!(out["result"]["bindings"]["top.v::a1"], json!("adder.v"), "链读的不是同一份／包装把值挤掉了：{out}");
        assert!(out["result"].get("top.v::a1").is_none(), "裸图那一支⛔ 一起留着＝两壳同一面两种形状：{out}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R200／#116：工程 `.vv/api.json` 在桌面桥那条线上**真被读**——三档下落各一格，
    /// 反向那档（没那份档＝在册那颗照打）必钉：⛔ 把"没档"读成"全关"会当场打死 agent 那条线。
    #[test]
    fn bridge_follows_the_project_overlay_surfaces() {
        let root = std::env::temp_dir().join(format!("vv-mcp-ov-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let no_file: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(no_file["ok"], json!(true), "没那份档时桥照旧服务在册那颗（fail-open 的**这一档**是设计）");
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(root.join(".vv").join("api.json"), "{\"surfacesGlobal\":{\"mcp\":false}}").unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(false), "工程关掉 mcp＝这颗必拒");
        assert_eq!(out["code"], json!("SURFACE_DENIED"), "那颗码要说得出是端点闸挡的（⛔ 混进 NOT_REGISTERED）");
        assert!(out["message"].as_str().unwrap_or("").contains("[API_SURFACE_DENIED]"), "两壳同形：带 [API_* 前缀");
        assert_eq!(out["hint"], json!(crate::gates::hint_for("SURFACE_DENIED")));
        let day = audit::today();
        let text = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap_or_default();
        assert!(text.contains("\"surface-denied\""), "端点闸那一挡要落账：{text}");
        // 只裁一颗时别那颗照旧通（⛔ 一份档砖死全应用）
        std::fs::write(root.join(".vv").join("api.json"), "{\"tools\":{\"bindings.get\":{\"surfaces\":[\"rpc\"]}}}").unwrap();
        let cut: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(cut["code"], json!("SURFACE_DENIED"), "把一颗裁到只剩 rpc＝桥那条线必拒");
        let other: Value = serde_json::from_str(&handle_line(&root, r#"{"id":4,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(other["ok"], json!(true), "只裁一颗，别那颗照旧通");
        std::fs::remove_dir_all(&root).ok();
    }

    /// ②（2026-11-07 指挥裁决）：「工具不可用」两壳同一颗对外码——注册表查无先查契约再喊。
    /// 三档逐颗钉：契约在册 mcp 未暴露 ⇒ SURFACE_DENIED（detail=surface-off，与扩展壳同码同 detail）；
    /// 契约也查无 ⇒ NOT_REGISTERED（detail=unknown）；契约占着 mcp 面而本壳没实现 ⇒ NOT_REGISTERED
    /// （detail=shell-unimplemented——豁免册 expectCode 有据钉的那一族）。反向自证：摘契约先查支＝
    /// 第一档回落 NOT_REGISTERED＝本格红（差分台表面探针案两壳 code 不同码，格六同步红）。
    #[test]
    fn unregistered_tool_asks_the_contract_before_answering() {
        let root = std::env::temp_dir().join(format!("vv-mcp-unavail-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // ① 契约在册（ui-only）而 mcp 未暴露＋桌面未注册 ⇒ SURFACE_DENIED（旧形 NOT_REGISTERED＝两壳两码）
        let off: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"fs.copyPath","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(off["ok"], json!(false));
        assert_eq!(off["code"], json!("SURFACE_DENIED"), "契约在册 mcp 未暴露＝与扩展壳同一颗码: {off}");
        assert_eq!(off["detail"], json!("surface-off"), "内部原因归 detail: {off}");
        assert_eq!(off["hint"], json!(crate::gates::hint_for("SURFACE_DENIED")), "hint 走那颗主人: {off}");
        // ② 契约也查无 ⇒ NOT_REGISTERED（detail=unknown）
        let unk: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"no.such.tool","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(unk["code"], json!("NOT_REGISTERED"), "{unk}");
        assert_eq!(unk["detail"], json!("unknown"), "{unk}");
        // ③ 契约占着 mcp 面而本壳没实现 ⇒ NOT_REGISTERED（detail=shell-unimplemented）
        let nimp: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"fs.appendTextFile","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(nimp["code"], json!("NOT_REGISTERED"), "{nimp}");
        assert_eq!(nimp["detail"], json!("shell-unimplemented"), "契约占面而本壳没实现要说得出口: {nimp}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R432（闸④・与闸②同一颗源）：工程 `.vv/api.json` 把一颗**静态放开**的写面**加严**成"要人点头"，
    /// 桌面桥这条线必须真去问人。旧形状＝那一行吃静态 `dt.requires_approval`，那份加严在桌面壳⛔ 有人读，
    /// 而扩展壳 `toolRegistry.executeTool` 读的是折后的 `ct.requiresApproval`＝**同一道闸两壳相反答案**，
    /// 且最坏一档正是用户自己写给 agent 的那道防线（收紧后 agent 的枪照样直接落盘，账上还写着 auto）。
    /// 两臂互相为证：只摆"有档⇒问人"那一臂，一把恒真的尺也绿（名册 939 那一族）⇒ 无档那一臂要量到
    /// "⛔ 问人而一路走进分发臂"。目录那一行（`tools/list`）同批问——它与 `surfaces` 本来就在同一颗行上，
    /// 一颗吃契约一颗吃静态表＝目录自己两张脸（`mcp/mcp-server.cjs` 还拿那颗键给等浮卡的工具分超时档）。
    /// 反方向（工程写 `false` 想放宽）也钉一颗：下限由注册表守＝`gates::approval_required` 那颗 `default`。
    #[test]
    fn bridge_follows_the_project_overlay_approval_tightening() {
        let root = std::env::temp_dir().join(format!("vv-mcp-ov-appr-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 靶心＝`fs.delete`：桌面在册的写面、静态 `requires_approval:false`、契约里那颗键缺席（折出来＝false）、
        // mcp 面在册，且 `approval::facts_for` 给它配了事实形（`kind:'delete'`）⇒ 加严后弹的是**看得见目标**的卡
        //（换一颗没事实形的工具来演＝量到"盲批"那一族，与本档要证的维⛔ 同一颗）。
        let row = |id: &str| -> Value {
            let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":99,"tool":"sys.listTools"}"#, &mut fake(true)))
                .expect("目录那一枪的回包不是合法 json");
            assert_eq!(out["ok"], json!(true), "目录自己⛔ 通得了还问哪颗档: {out}");
            out["result"]["tools"].as_array().unwrap().iter()
                .find(|t| t["id"] == json!(id)).cloned().unwrap_or_else(|| panic!("目录里没有 {id}"))
        };
        let day = audit::today();
        let ledger = |trace: &str| -> String {
            let raw = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap_or_default();
            raw.lines().find(|l| l.contains(trace)).unwrap_or_default().to_string()
        };

        // ── 臂 A（⛔ 那份档）：静态度＝放开＝⛔ 问人，一枪走到分发臂（台架故意摇头：这一臂要量的正是"根本没问到它头上"）。
        let mut a = fake(false);
        let shot_a: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"fs.delete","args":{"uri":"top.v"}}"#, &mut a)).unwrap();
        assert!(a.seen.is_empty(), "没那份档时闸④⛔ 问人（无档那一臂问到了＝下一臂的差值⛔ 来自那份档）：{:?}", a.seen);
        assert_eq!(a.writes, vec!["fs.delete".to_string()], "⛔ 问人就该一路走到分发臂（旧代码与新代码在这一臂同绿＝它只当对照）：{shot_a}");
        assert_eq!(shot_a["code"], json!("NOT_REGISTERED"), "FakeHost 的实体故意缺席＝过了闸的那张凭据：{shot_a}");
        assert_eq!(row("fs.delete")["requiresApproval"], json!(false), "没那份档＝目录念静态度");
        assert_eq!(row("fs.writeTextFile")["requiresApproval"], json!(true), "没人收紧的那颗照旧念它自己的档（对账尺＝registry_authorization_matches_the_contract）");

        // ── 臂 B（有档＋摇头）：加严生效＝问过人才叫实体，拒单 NOT_APPROVED，账上那颗 verdict 归 denied。
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(root.join(".vv").join("api.json"), r#"{"tools":{"fs.delete":{"requiresApproval":true}}}"#).unwrap();
        let mut b = fake(false);
        let shot_b: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"fs.delete","args":{"uri":"top.v"}}"#, &mut b)).unwrap();
        assert_eq!(b.seen.len(), 1, "工程把那颗拧成要点头＝桌面这条线必须问过人才动盘（旧形状读静态表＝那份档⛔ 有人读）");
        assert_eq!(b.seen[0].0, "fs.delete", "问到的该是这一枪那颗：{:?}", b.seen);
        assert_eq!(b.seen[0].1["kind"], json!("delete"), "递上去的是**事实**（⛔ 看不见目标的允许票）：{}", b.seen[0].1);
        assert_eq!(b.seen[0].1["target"], json!("top.v"), "事实里那颗目标＝这一枪点名的那颗：{}", b.seen[0].1);
        assert!(b.writes.is_empty(), "没人点头＝⛔ 走到分发臂：{:?}", b.writes);
        assert_eq!(shot_b["code"], json!("NOT_APPROVED"), "摇头的下落与扩展壳同码：{shot_b}");
        let line_b = ledger(shot_b["traceId"].as_str().unwrap_or(""));
        assert!(line_b.contains(r#""verdict":"denied""#) && line_b.contains("fs.delete"), "摇头这行没上账（或上的⛔ 这颗）：{line_b}");

        // ── 臂 C（有档＋点头・走**生产** fs 臂）：过了闸才真动盘，且成功那行的账归 approved。
        //（旧代码在这一档念 auto＝账上那句「没人点过头」是假的；FakeHost 的实体故意 NOT_REGISTERED，
        //  成功行走不到，所以这一臂换台架 FacesHost：它的 fs.delete 臂接的就是生产 `fs_delete_tool`，⛔ 养第二套写面。）
        std::fs::write(root.join("top.v"), "module top; endmodule\n").unwrap();
        let mut c = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
        let shot_c: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"fs.delete","args":{"uri":"top.v"}}"#, &mut c)).unwrap();
        assert_eq!(c.seen.len(), 1, "点头那一发同样要问过人才算真经浮卡：{:?}", c.seen);
        assert_eq!(shot_c["ok"], json!(true), "点过头后该放行进生产臂：{shot_c}");
        assert!(!root.join("top.v").exists(), "闸放过＝这一枪真落盘（⛔ 只量回包脸）：{shot_c}");
        // 成功那发的信封⛔ 带 traceId（R307 记着的那笔欠账），所以按「最近一颗 fs.delete 那一行」取：账 append-only・臂按序跑。
        let all = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap_or_default();
        let line_c = all.lines().rev().find(|l| l.contains(r#""tool":"fs.delete""#)).unwrap_or_default().to_string();
        assert!(line_c.contains(r#""verdict":"approved""#), "加严那颗过了浮卡而账上⛔ 记 approved（旧代码念 auto＝账替闸撒了句「没人点过头」）：{line_c}");

        // ── 目录同一行（缺陷的第二张脸）：闸读到了而目录⛔ 这么念＝agent 看到的元数据与闸的行为两张脸。
        assert_eq!(row("fs.delete")["requiresApproval"], json!(true), "目录那颗键⛔ 跟着生效契约＝#151 那一族回来了（同一行的 surfaces 早就吃了契约）");
        assert_eq!(row("host.copyToSandbox")["requiresApproval"], json!(false), "没人收紧的那颗被牵连改值＝目录又长成一份自己编的账");

        // ── 臂 D（反方向・⛔ 放宽）：工程把一颗静态要点头的写成 false＝照旧要问人（下限＝注册表那颗值）。
        std::fs::write(root.join(".vv").join("api.json"), r#"{"tools":{"fs.writeTextFile":{"requiresApproval":false}}}"#).unwrap();
        let mut d = fake(false);
        let shot_d: Value = serde_json::from_str(&handle_line(&root, r#"{"id":4,"tool":"fs.writeTextFile","args":{"uri":"top.v","content":"x"}}"#, &mut d)).unwrap();
        assert_eq!(d.seen.len(), 1, "overlay 写 false 放宽不了静态 true 那颗（闸④的下限归注册表）：{:?}", d.seen);
        assert_eq!(shot_d["code"], json!("NOT_APPROVED"), "放宽那一档的下落与摇头同码：{shot_d}");
        assert_eq!(row("fs.writeTextFile")["requiresApproval"], json!(true), "目录跟着那份档放宽＝工程拿到了松闸的权力");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R200 束2／#116 最后一半＋#130：`.vv/api.grants.json` 在桌面桥那条线上**真被读**，
    /// 且绑的是运行期真交回的那颗身份名（`agent`——旧词表 `mcp:<serverId>` 全仓无生产者，闸③因此⛔ 够得着）。
    /// 三格各钉一头：没那份档＝照旧全通（fail-open 的**这一档**是设计）、绑了＝白名单外必拒、
    /// **硬序**＝同一颗既没授权又缺实参的调用要交回 NOT_GRANTED（⛔ 把 agent 支去补一颗本来轮不到的实参）。
    #[test]
    fn bridge_follows_the_project_grants_byte_boundaries() {
        let root = std::env::temp_dir().join(format!("vv-mcp-gr-bytes-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let fixtures: Value = serde_json::from_str(include_str!("../../shared/apiGrantsFixtures.json")).unwrap();
        let cases: Vec<_> = fixtures["cases"].as_array().unwrap().iter()
            .filter(|c| c["diskDeny"] == json!(true)).collect();
        assert!(!cases.is_empty());
        for c in cases {
            std::fs::write(root.join(".vv/api.grants.json"), c["grantsText"].as_str().unwrap().as_bytes()).unwrap();
            let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
            assert_eq!(out["code"], json!("NOT_GRANTED"), "{}: {out}", c["name"]);
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn bridge_follows_the_project_grants_subject() {
        let root = std::env::temp_dir().join(format!("vv-mcp-gr-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let plain: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(plain["ok"], json!(true), "没那份档案时⛔ 拦 agent（与端点闸同一副下落）");
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(
            root.join(".vv").join("api.grants.json"),
            r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["bindings.get","sys.listTools","sys.readAudit"]}}"#,
        )
        .unwrap();
        let kept: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(kept["ok"], json!(true), "白名单里那颗照旧通：{kept}");
        // fs.writeTextFile 的必填＝uri/content，这里**故意都不带**：闸序若反了，红名会是 BAD_ARGS。
        let cut: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"fs.writeTextFile","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(cut["code"], json!("NOT_GRANTED"), "硬序：档案先于必填，实际交回＝{cut}");
        assert!(cut["message"].as_str().unwrap_or("").contains("[API_NOT_GRANTED]"), "两壳同形：带 [API_* 前缀");
        assert!(cut["message"].as_str().unwrap_or("").contains("agent"), "要说得出是哪颗调用方身份被裁：{cut}");
        assert!(cut["hint"].is_string(), "拒单必带下一步（R165 那条纪律）");
        let day = audit::today();
        let text = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap_or_default();
        assert!(text.contains(r#""verdict":"not-granted""#), "档案闸那一挡要落账：{text}");
        assert!(!text.contains("缺必填实参"), "那颗从未走到必填闸——账上⛔ 该有它的拒单：{text}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R240／#116 余下半：**同一颗进程里改档，下一枪就按新档判**（桌面 `gates::grants_effective` 逐枪现读）。
    /// 这一格量的是先前那批闸③格子够不到的那一半——`bridge_follows_the_project_grants_byte_boundaries` 的循环里
    /// 每案期望都是「拒」⇒ 就算只读第一份然后全缓存，它也照绿（名册 411 那一族恒真）。这里把**下落反过来**：
    /// 先拒（白名单外）→ 就地改档（放进白名单）→ 再打同一颗＝放行，⛔ 换进程、⛔ 重启；
    /// 然后再反向一次（摘掉那颗＝重新收窄），两半都归下一枪。
    /// 扩展壳自 R240 起跟上同一口径（`executeTool` 头上那一发 `freshGrants`），正件在
    /// `tests/unit/extensionHost.test.ts` 的「闸③臂⑥」——两壳各量各的，⛔ 拿一边的读数替另一边说话。
    #[test]
    fn bridge_rereads_the_grants_file_on_every_call() {
        let root = std::env::temp_dir().join(format!("vv-mcp-gr-hot-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let deny = r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools"]}}"#;
        let allow = r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools","bindings.get"]}}"#;
        std::fs::write(root.join(".vv/api.grants.json"), deny).unwrap();
        let first: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(first["code"], json!("NOT_GRANTED"), "起手那一枪就该被旧白名单拦（否则下面「改档后放行」量不到东西）：{first}");
        // 用户就地改档：⛔ 换进程、⛔ 重启窗口
        std::fs::write(root.join(".vv/api.grants.json"), allow).unwrap();
        let second: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(second["ok"], json!(true), "改档后下一枪仍被拦＝档案被 cache 在第一发上（扩展壳 R240 之前正是这么坏的）：{second}");
        std::fs::write(root.join(".vv/api.grants.json"), deny).unwrap();
        let third: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"bindings.get","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(third["code"], json!("NOT_GRANTED"), "摘掉绑定后下一枪照旧放行＝只朝「放宽」那一半现读，收窄还守着旧档：{third}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R242／#174：`.vv/api.json`（能力契约覆盖）也是**每一发现读**——桌面把 `gates::effective(root)`
    /// 摊在每一发决策头上（Rpc 支路・`doc_line_closed`・`status`・桥的三发），改完那份档下一枪就按新账判。
    /// 为什么还要再立一格：先前那两档各⛔ 够到这一维——`rpc_surface_gate_follows_the_project_overlay`
    /// 把 `fold_api_overlay(Some(…))` 的**字面量结果**直接交给 `gate_rpc`＝证到判定而⛔ 证到"读盘→生效"
    /// （#129 那一族），`bridge_follows_the_project_overlay` 只走"关掉"那一向（名册 939：一族格子期望
    /// 全朝同一个下落时，缓存了第一份也照绿）。这里两个方向都在**同一颗进程**里量。
    /// 扩展壳同口径的正件＝`tests/unit/extensionHost.test.ts` 的「R243（#174 行为格）」与「#174（R243）」两格（rpc 线・文档通道，各两向）＋`apiOverlay.test.ts` ⑧ 那组接线锚。
    #[test]
    fn bridge_rereads_the_overlay_file_on_every_call() {
        let root = std::env::temp_dir().join(format!("vv-mcp-ov-hot-{}", audit::trace_id()));
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        let closed = r#"{"surfacesGlobal":{"mcp":false}}"#;
        let open = r#"{"surfacesGlobal":{"mcp":true}}"#;
        std::fs::write(root.join(".vv/api.json"), closed).unwrap();
        let cut: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(cut["code"], json!("SURFACE_DENIED"), "起手要被那份关档拦住（否则下面「改回开着后放行」量不到东西）：{cut}");
        std::fs::write(root.join(".vv/api.json"), open).unwrap();
        let ok: Value = serde_json::from_str(&handle_line(&root, r#"{"id":2,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(ok["ok"], json!(true), "改回开着之后下一枪仍被拦＝生效账被 cache 在第一发上（扩展壳 R242 之前正是这么坏的）：{ok}");
        std::fs::write(root.join(".vv/api.json"), closed).unwrap();
        let cut2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":3,"tool":"sys.listTools"}"#, &mut fake(true))).unwrap();
        assert_eq!(cut2["code"], json!("SURFACE_DENIED"), "再关一次不生效＝只朝「放宽」那一半现读，收窄还守着旧账：{cut2}");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R200／#146（D1）：主形态上 agent 从此能问"这颗我现在能打吗、被哪道闸拦"而⛔ 先打一枪。
    /// 走**真桥**（`handle_line`）＝注册表、分发臂、`gates::probe`、生效契约与档案全串在一起过一遍。
    /// 三档各钉一头：本壳没这颗＝"未登记"（#146 的本体就是这一档）・缺必填要点名是哪颗・
    /// 工程把这颗的 mcp 面裁掉＝要说得出是**这颗的 surfaces**而⛔ 说成总闸（闸②两半分得开）。
    #[test]
    fn describe_tool_answers_without_firing_the_shot() {
        let root = std::env::temp_dir().join(format!("vv-mcp-describe-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let ok: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"sys.describeTool","args":{"tool":"bindings.get"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        assert_eq!(ok["ok"], json!(true), "预演本身⛔ 被拦（它是只读元数据面）：{ok}");
        let got = &ok["result"];
        assert_eq!(got["tool"], json!("bindings.get"));
        assert_eq!(got["gates"]["verdict"], json!("ready"), "在册＋契约有账＋mcp 开着＝ready：{got}");
        assert!(got["card"].is_object(), "深档要带本壳那颗卡（title/schema），agent 才⛔ 猜参数");
        assert!(
            got["contract"]["idempotent"].is_boolean(),
            "R200／#136：`idempotent` 要交得出去——契约里带这颗键的那批都写它（名单由 `contractSchemas` 那档尺数）、schema 可写、两份文档说它是「可重放标志」，而深档以前⛔ 带＝那颗标志一个读者都没有：{got}"
        );
        assert_eq!(got["asked"]["surface"], json!("mcp"));
        assert_eq!(got["caller"]["subject"], json!("agent"), "调用方身份⛔ 从线上来（#139 那颗纪律）");

        let unreg: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":2,"tool":"sys.describeTool","args":{"tool":"compile.auditBindings"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        let blockers = unreg["result"]["gates"]["blockers"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert_eq!(unreg["result"]["gates"]["verdict"], json!("blocked"));
        assert!(
            blockers.iter().any(|b| b.as_str().unwrap_or("").contains("未登记")),
            "扩展壳有而桌面桥⛔ 实现体＝最该先说出的那一颗，实际交回＝{blockers:?}"
        );

        let miss: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":3,"tool":"sys.describeTool","args":{"tool":"fs.writeTextFile","args":{"uri":"a.txt"}}}"#,
            &mut fake(true),
        ))
        .unwrap();
        assert!(
            miss["result"]["gates"]["blockers"]
                .as_array()
                .map(|a| a.iter().any(|b| b.as_str().unwrap_or("").contains("缺必填实参")))
                .unwrap_or(false),
            "必填表住本壳注册表，缺哪颗要说得出：{miss:?}"
        );

        // R200／#146：预演的**实参**要吃。扩展壳那颗收 `surface`/`subject`，契约的 `returns` 也advertised
        // `asked.{surface,subject,askedSurface,surfaceFallback}`——桌面此前把两颗写死成 agent/mcp
        // ＝吞实参还回一份"看起来对"的答案（#105／R178 那一族）。下面三发各钉一维。
        let askline: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":5,"tool":"sys.describeTool","args":{"tool":"bindings.get","surface":"cli"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        let asked = &askline["result"];
        assert_eq!(asked["asked"]["surface"], json!("cli"), "指名按 cli 线判＝回包要说 cli：{asked}");
        assert_eq!(asked["asked"]["surfaceFallback"], json!(false), "cli 在工具线词表里＝⛔ 算回落：{asked}");
        assert_eq!(asked["gates"]["surface"], json!("cli"), "判据本身也要吃那颗线名：{asked}");

        let askwho: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":6,"tool":"sys.describeTool","args":{"tool":"bindings.get","subject":"ui"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        assert_eq!(
            askwho["result"]["gates"]["subject"],
            json!("ui"),
            "指名按哪个身份判闸③：{askwho}"
        );
        assert_eq!(
            askwho["result"]["caller"]["subject"],
            json!("agent"),
            "真身份照旧上账：预演⛔ 冒充得了调用方（#139 那颗纪律）"
        );

        let askdoc: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":7,"tool":"sys.describeTool","args":{"tool":"bindings.get","surface":"doc"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        let asked = &askdoc["result"];
        assert_eq!(asked["asked"]["askedSurface"], json!("doc"), "问的那颗字要照实回：{asked}");
        assert_eq!(
            asked["asked"]["surface"],
            json!("mcp"),
            "`doc` ⛔ 工具线（#140 口径①）＝回落到自己那条，⛔ 静默采纳：{asked}"
        );
        assert_eq!(asked["asked"]["surfaceFallback"], json!(true), "回落要如实记账：{asked}");

        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(
            root.join(".vv/api.json"),
            r#"{"tools":{"bindings.get":{"surfaces":["ui"]}}}"#,
        )
        .unwrap();
        let cut: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":4,"tool":"sys.describeTool","args":{"tool":"bindings.get"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        let g = &cut["result"]["gates"];
        assert_eq!(g["verdict"], json!("blocked"), "工程把这颗的 mcp 面裁掉＝预演必答 blocked：{cut}");
        assert_eq!(g["surfaceGlobalOpen"], json!(true), "总闸还开着——⛔ 把两半糊成一句");
        assert_eq!(g["surfaceInTool"], json!(false));
        std::fs::remove_dir_all(&root).ok();
    }

    /// 台账移交⑥：describeTool 的 recent 召回窗＝**200**（与扩展壳 `readAuditDay(ctx, undefined, AUDIT_CAP)` 同值）。
    /// 旧形桌面拿缺省 50 那一档去读日档——忙日里这颗工具的最近 5 枪只要落在倒数 50 行之外就召回不到，
    /// 同一颗 describeTool 两壳两种答案（召回不到≠没打过）。种 60 行：目标 ref 在最前 5 行，
    /// 窗 50 必瞎（lines 11-60 里一行没有），窗 200 才数得齐 5 行。
    #[test]
    fn describe_tool_recent_recalls_within_two_hundred_lines() {
        let root = std::env::temp_dir().join(format!("vv-dtw-{}", audit::trace_id()));
        let dir = root.join(".vv").join("audit");
        std::fs::create_dir_all(&dir).unwrap();
        let day = audit::today();
        let mk = |i: usize, rf: &str| format!(
            "{{\"ts\":\"2026-11-07T00:00:{i:02}.000Z\",\"traceId\":\"w{i:05}\",\"tool\":null,\"ref\":\"{rf}\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"h\"}}"
        );
        let mut lines: Vec<String> = (1..=5).map(|i| mk(i, "sys.ping")).collect();
        lines.extend((6..=60).map(|i| mk(i, "sys.listTools")));
        std::fs::write(dir.join(format!("trace-{day}.jsonl")), lines.join("\n") + "\n").unwrap();
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":9,"tool":"sys.describeTool","args":{"tool":"sys.ping"}}"#,
            &mut fake(true),
        ))
        .unwrap();
        assert_eq!(out["ok"], json!(true), "{out}");
        let recent = out["result"]["recent"].as_array().cloned().unwrap_or_default();
        assert_eq!(recent.len(), 5, "目标 ref 的最近 5 枪就在档里（第 1-5 行）——召回窗只有 50 就一行都摸不着：{recent:?}");
        assert!(recent.iter().all(|r| r["ref"] == json!("sys.ping")), "召回的行别掺别人的 ref：{recent:?}");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn read_audit_sees_the_previous_shot() {
        let root = std::env::temp_dir().join(format!("vv-mcp-a-{}", audit::trace_id()));
        // 时序钉：readAudit 那行账在**回包之后**落（ms 要含执行时长），所以它读到的是上一枪——
        // 先打 listTools，readAudit 的尾行就该是它（每枪必进账含读面；agent 自查形状＝这发）。
        handle_line(&root, r#"{"id":3,"tool":"sys.listTools"}"#, &mut fake(true));
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":4,"tool":"sys.readAudit","args":{"limit":5}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert!(!out["result"]["lines"].as_array().unwrap().is_empty(), "打过枪账是空的＝账没接上");
        let last = out["result"]["lines"].as_array().unwrap().last().unwrap();
        assert_eq!(last["tool"], json!("sys.listTools"));
        assert_eq!(last["subject"], json!("agent"));
        assert_eq!(last["channel"], json!("mcp"));
        // R198·回值形状五颗逐键在场（这颗旧形是 `{lines,file}`＝与契约/扩展壳同名颗两种形状，
        // 而外部 MCP client 吃的可是同一份 mcp-server.cjs——同名两义在这颗上收掉）
        for k in ["exists", "date", "total", "lines", "file"] {
            assert!(out["result"].get(k).is_some(), "sys.readAudit 缺 {k}＝两壳同名两义回来了");
        }
        assert_eq!(out["result"]["exists"], json!(true));
        assert!(out["result"]["total"].as_u64().unwrap() >= 1, "total＝整档行数，打过枪不可能是 0");
        assert_eq!(out["result"]["file"], json!(format!(".vv/audit/trace-{}.jsonl", audit::today())));
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn read_audit_honours_the_date_it_is_given() {
        // R198 抓的是**吞实参**那一族：旧版这颗连 `date` 都没读——agent 传 2020-01-02 却拿到**今天**的账，
        // 回包还写 ok:true（＝与 §4#37／#105 同一族："报成功而做的不是那颗"）。现在指名哪天说哪天。
        let root = std::env::temp_dir().join(format!("vv-mcp-d-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        handle_line(&root, r#"{"id":8,"tool":"sys.listTools"}"#, &mut fake(true));   // 今天先留一笔
        let y: Value = serde_json::from_str(&handle_line(&root, r#"{"id":9,"tool":"sys.readAudit","args":{"date":"2020-01-02"}}"#, &mut fake(true))).unwrap();
        assert_eq!(y["ok"], json!(true));
        assert_eq!(y["result"]["date"], json!("2020-01-02"), "回包说的那天必须就是问的那天");
        assert_eq!(y["result"]["exists"], json!(false), "那天没开过户＝如实说没有，⛔ 端今天的账冒充");
        assert_eq!(y["result"]["lines"].as_array().unwrap().len(), 0);
        // 8 位纯数字归一（与扩展壳那颗同形）
        let n: Value = serde_json::from_str(&handle_line(&root, r#"{"id":10,"tool":"sys.readAudit","args":{"date":"20200102"}}"#, &mut fake(true))).unwrap();
        assert_eq!(n["result"]["date"], json!("2020-01-02"), "8 位形状没归一＝两壳对同一发给两种答案");
        // 自由文本＝当场 BAD_ARGS（旧版会拿它直拼文件名去探工程树内任意 .jsonl 的在场性）
        let b: Value = serde_json::from_str(&handle_line(&root, r#"{"id":11,"tool":"sys.readAudit","args":{"date":"../../etc/passwd"}}"#, &mut fake(true))).unwrap();
        assert_eq!(b["ok"], json!(false));
        assert_eq!(b["code"], json!("BAD_ARGS"));
        assert!(b["message"].as_str().unwrap_or("").contains("[API_BAD_ARGS]"), "拒单没带码壳：{}", b["message"]);
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn approval_is_asked_before_the_tool_touches_anything() {
        let root = std::env::temp_dir().join(format!("vv-ap-y-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        const BODY: &str = "module top; endmodule\n";   // 字节数由这颗串自己算（⛔ 手点那颗数）
        let mut host = fake(true);
        // 请求体由 json! 拼（⛔ format! 塞进串里：BODY 带真换行，JSON 里那就是裸换行＝parse 先炸，
        // 那一炸会被读成"桥没问人"——我这批第一跑就是这么红的，红的是我的探针而⛔ 产品）
        let req = json!({ "id": 5, "tool": "fs.writeTextFile", "args": { "uri": "top.v", "content": BODY } }).to_string();
        let out: Value = serde_json::from_str(&handle_line(&root, &req, &mut host)).unwrap();
        assert_eq!(host.seen.len(), 1, "requiresApproval 的颗必须问过人才动手");
        assert_eq!(host.seen[0].0, "fs.writeTextFile");
        // R224：桥递上去的是**事实**（kind/target/bytes/overwrite），句子归浮卡的 t()。
        // 那颗 `overwrite` 是旧文案漏掉的——人在不知道这次会不会盖档的情况下点头（#143/#162）。
        let facts = &host.seen[0].1;
        assert_eq!(facts["kind"], json!("writeTextFile"), "桥该交事实形: {facts}");
        assert_eq!(facts["target"], json!("top.v"));
        assert_eq!(facts["bytes"], json!(BODY.len()), "多大一段＝UTF-8 字节数");
        assert_eq!(facts["overwrite"], json!(false), "没带 overwrite 也得把这颗事实送到卡上");
        assert!(!facts.to_string().contains("字节"), "⛔ 再在桥上拼人话: {facts}");
        // 点头后走到 write_tool——FakeHost 故意 NOT_REGISTERED（⛔ 落盘），证明"点头＝放行到实体"这一步成立
        assert_eq!(out["ok"], json!(false));
        assert_eq!(out["code"], json!("NOT_REGISTERED"), "点头后该被放行进实体分发（fake 的实体故意缺席）");
        std::fs::remove_dir_all(&root).ok();
    }

    /// R224／#162：名册等式——**要不要点头 ⇔ 有没有事实形**，一张表两颗尺（另一头＝扩展壳的
    /// `tests/unit/approvalFactsPair.test.ts`）。旧表正好在这条上等式两边各错一处：
    /// 两颗不点头的工具配了文案（走不到），点头的 `host.importLegacyData` 配空函数（盲批）。
    /// §2.3 第二梯队迁移：工程外三档给 fs 八颗加了**动态卡**（闸内三选一/警示卡也吃 facts_for）——
    /// 等式从此是三态：静态卡（requires_approval）∨ 动态卡（outside_targets_of 在册）才配拥有事实形；
    /// fs.delete 的 `kind:'delete'` 事实形喂的就是降级/工程外那两颗动态卡（⛔ 读成死文案）。
    #[test]
    fn approval_needs_and_facts_shapes_agree() {
        let mut approving = 0;
        for t in DESKTOP_TOOLS {
            let has_facts = crate::approval::facts_for(t.id, &json!({}))["kind"] != json!("none");
            let dynamic = !outside_targets_of(t.id).is_empty();
            assert!(!(t.requires_approval && !has_facts), "{}：要静态点头却没事实形＝盲批", t.id);
            assert!(t.requires_approval || !has_facts || dynamic,
                "{}：有事实形而静态/动态卡都不走它＝走不到的死文案", t.id);
            if t.requires_approval { approving += 1; }
        }
        assert_eq!(approving, 5, "要点头的在册颗数变了＝名册与 facts_for 同批扩，先把两处补齐再改这颗（现读＝fs.writeTextFile＋host.importLegacyData＋sys.exec＋user.installTool＋user.uninstallTool——#13 P3-e 两颗：装/卸沙箱脚本各一张卡）");
    }

    /// P1（审查线 D1 的防再发尺）：**发布出去的 schema 声明的每一条类型路径 ⇔ `mcpArgTypes` 册**。
    /// 那颗缺陷的原形：扩展壳 fs.writeTextFile 的 `overwrite` 只长在桌面 schema 上＝扩展壳类型闸看不见它，
    /// "yes" 被静默折 false 还真落档。防法不是逐颗手写判断，而是这份生成物册子（两壳各一把尺对同一颗正本）：
    /// 桌面这把量「本壳注册表现算」；扩展壳那把＝tests/unit/mcpArgTypes.test.ts 量「注册表运行时真身」。
    /// 册由生成器从桌面注册表现算重写（⛔ 手编——改 schema 后重跑生成器，两边差一颗这里先红）。
    /// 反向自证：册里删一颗键（如 fs.writeTextFile 的 overwrite）＝本格红。
    #[test]
    fn mcp_schemas_declared_types_match_the_shared_roster() {
        let roster = crate::gates::mcp_arg_types_roster();
        assert_eq!(roster.len(), DESKTOP_TOOLS.len(),
            "mcpArgTypes 册颗数与注册表分家（册是生成物：改注册表后必须重跑生成器，⛔ 手编补一颗；fs.appendTextFile／res.searchProject 连名册键都没进，与本尺无关）");
        for (id, want) in &roster {
            let t = DESKTOP_TOOLS.iter().find(|t| t.id == id).unwrap_or_else(|| panic!("册里这颗 {id} 不在注册表"));
            let got = crate::gates::declared_type_paths(&published_schema(t.id, (t.schema)()));
            assert_eq!(&got, want, "{id} 的声明类型路径与册分家——改 schema 后重跑生成器（⛔ 手编册子）");
        }
        // 反件正件：fs.writeTextFile 必须含 overwrite:boolean（D1 那颗的定点钉）；probe 嵌套四条在场
        let wt = roster.iter().find(|(id, _)| id == "fs.writeTextFile").map(|(_, p)| p).expect("名册缺 fs.writeTextFile");
        assert!(wt.contains(&("overwrite".to_string(), "boolean".to_string())), "D1 复发：overwrite 从桌面 schema 消失");
        let sc = roster.iter().find(|(id, _)| id == "sys.selfCheck").map(|(_, p)| p).expect("名册缺 sys.selfCheck");
        for p in ["probe.tool", "probe.args", "probe.surface", "probe.subject"] {
            assert!(sc.iter().any(|(k, _)| k == p), "probe 嵌套声明 {p} 缺（审计欠账回潮）");
        }
    }

    /// R226／#123：MCP 线的必填**只许一份**＝`shared/apiRequired.json` 的 `mcp` 段。
    /// 旧形状是两份：闸吃这张表的 `required: &[…]`，对外的 `inputSchema` 里那些 schema 函数**又手写一遍**
    /// `"required"`——同一颗工具两份真值，谁漂了都静默（agent 照 schema 打、闸按那份拒）。
    /// 三问：① 名册 id 集合 ⇔ 这张表（双向）；② 对外 schema 那颗由名册注入且与名册逐颗相等；③ 非空那一维⛔ 为零。
    #[test]
    fn mcp_required_has_one_owner_the_roster() {
        let mut ids: Vec<String> = DESKTOP_TOOLS.iter().map(|t| t.id.to_string()).collect();
        ids.sort();
        assert_eq!(crate::gates::mcp_roster_keys(), ids,
            "名册与登记表分岔（名册多一颗＝管着不存在的工具；少一颗＝那颗的必填静默变空＝实参没给也放行）——fs.appendTextFile／res.searchProject 连名册键都没进＝历史豁免，与本尺无关");
        assert_eq!(ids.len(), 54, "在册颗数变了＝同批改名册与这颗棘轮（⛔ 让其中一颗悄悄跟着漂）（54 桌面臂全同册：2026-11-04 §2.3 第一梯队：12＋…＋compile.hierarchy＋project.doctor＋sys.ping/getStatus/ctxSnapshot＋res.parseFile＋graph.read；第二梯队 1-6/13＝circuits.toggle＋bindings.set＋bindings.complete＋compile.completeBindings＋fs.rename＋fs.move＋fs.delete＋fs.duplicateFile；9/13＝fs.duplicateFolder；10/13＝fs.createFile；11/13＝fs.createFolder；12/13＝fs.import；13/13＝compile.compileAndShow；2026-11-06 P0-2 块A＝41：graph.cone；块C＝42：graph.loops；块B＝43：graph.paths；P0-3a＝44：host.getConfig；P1-1a＝45：graph.drc；P1-2a＝46：graph.hierarchy；P1-2b＝47：graph.impact；P1-3＝48：graph.timingShape；P2-2＝49：graph.cdc；#13 P3-e＝50-54：user.* 五颗上桌）");
        let mut non_empty = 0;
        for t in DESKTOP_TOOLS {
            let s = published_schema(t.id, (t.schema)());
            let req = crate::gates::mcp_required(t.id);
            if req.is_empty() {
                assert!(s.get("required").is_none(), "{}：没必填却带出 `required` 键＝第二份真值的形状回来了", t.id);
            } else {
                non_empty += 1;
                let got: Vec<String> = s["required"].as_array().unwrap_or_else(|| panic!("{} 的 schema 缺 required", t.id))
                    .iter().map(|v| v.as_str().unwrap().to_string()).collect();
                assert_eq!(got, req, "{}：对外的 schema 与名册不等（agent 照这张打、闸照那份拒）", t.id);
            }
        }
        assert!(non_empty >= 2, "带必填的在册颗数＝{non_empty}＝②那一臂在空档上恒真，先在非零档上称");
        // 登记表这颗档里⛔ 再有第二份真值：字段与字面串都摘干净了。
        // ⚠ 扫的是**剥掉注释后的代码**——本文件那两段说明文字里逐字写着旧形状（名册 483／877，
        // 今天第四、五犯：禁项尺扫整档＝抓红我自己解释这刀为什么挨的注释；TS 侧同一颗尺见 `callerIdentity.test.ts` 的 ②）。
        let code: String = include_str!("mcpserver.rs")
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect::<Vec<_>>()
            .join("\n");
        let forbidden = ["required: &", "["].concat();
        assert!(!code.contains(forbidden.as_str()), "登记表又写回字段字面串＝名册之外长了第二份真值");
        assert!(code.contains("mcp_required("), "正件：执行线该在名册上读必填（这颗反钉⛔ 是把代码做哑）");
    }

    /// R226／#123 的行为那一手：缺必填这一枪，报的是**名册里**那颗键名，且在问人之前就拒
    /// （旧测试只演过"实参齐全"那一发＝名册读没读到那颗串，红不出来）。
    #[test]
    fn missing_required_names_the_roster_key_and_precedes_approval() {
        let root = std::env::temp_dir().join(format!("vv-req-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let mut host = fake(true);
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":7,"tool":"fs.writeTextFile","args":{"content":"x"}}"#, &mut host)).unwrap();
        assert_eq!(out["code"], json!("BAD_ARGS"), "缺必填＝BAD_ARGS（实参齐全那一发另有那颗审批臂量）");
        assert!(out["message"].as_str().unwrap_or("").contains("uri"), "该点名名册里那颗 `uri`：{}", out["message"]);
        assert_eq!(host.seen.len(), 0, "缺实参这枪在**问人之前**就该拒（⛔ 让人点一颗注定失败的允许票）");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn approval_no_refuses_without_touching_disk() {
        let root = std::env::temp_dir().join(format!("vv-ap-n-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let mut host = fake(false);
        // 用一颗**契约说要点头**的颗演摇头（R197：档位归契约，这颗跟着 importLegacyData 走；
        // host.copyToSandbox 已按契约改成放开＝拿它演摇头永远等不到审批）
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":6,"tool":"host.importLegacyData","args":{}}"#, &mut host)).unwrap();
        assert_eq!(out["ok"], json!(false));
        assert_eq!(out["code"], json!("NOT_APPROVED"), "人摇头＝NOT_APPROVED（与扩展壳同码）");
        assert!(out["hint"].as_str().unwrap_or("").len() > 10, "拒单要带下一步");
        assert_eq!(host.seen.len(), 1);
        // 摇头这行上账 verdict=denied；write_tool 没被走到（fake 走到了会 NOT_REGISTERED——回包码可辨）
        let day = audit::today();
        let raw = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).unwrap();
        assert!(raw.contains(r#""verdict":"denied""#) && raw.contains("host.importLegacyData"), "摇头这行没上账: {raw}");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn self_check_answers_the_three_states() {
        let _coord = crate::audit::AUDIT_LOST_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        crate::audit::reset_lost_for_test();   // ②的 ready 判据含 lost==0（⑤起）——别格的丢账别漏进来
        // ① 无 .vv/ ＝ 审计未开户＝attention（进门第一枪要把"没账本"这件事说响）
        let root = std::env::temp_dir().join(format!("vv-sc-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let v: Value = serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.selfCheck"}"#, &mut fake(true))).unwrap();
        assert_eq!(v["ok"], json!(true));
        let d = &v["result"];
        assert_eq!(d["shell"], json!("desktop"));
        assert_eq!(d["verdict"], json!("attention"), "无当日账＝审计未开户，必须点名");
        assert_eq!(d["audit"]["exists"], json!(false));
        assert_eq!(d["drift"]["registeredOffContract"].as_array().unwrap().len(), 0,
            "桌面注册表每颗都该在契约 mcp 面开着（冒出漂移＝契约或注册表坏了——这把尺兼作漂移的反证）");
        // ② 打过几枪后＝账在、ready；probe 顺带预演要如实报"这颗得审批"
        handle_line(&root, r#"{"id":2,"tool":"sys.listTools"}"#, &mut fake(true));
        handle_line(&root, r#"{"id":3,"tool":"sys.readAudit"}"#, &mut fake(true));
        let v2: Value = serde_json::from_str(&handle_line(&root,
            r#"{"id":4,"tool":"sys.selfCheck","args":{"probe":{"tool":"fs.writeTextFile"}}}"#, &mut fake(true))).unwrap();
        let d2 = &v2["result"];
        assert_eq!(d2["audit"]["exists"], json!(true));
        assert!(d2["audit"]["total"].as_u64().unwrap() >= 3, "前面几枪都该在账上（含 selfCheck 自己那行）");
        assert_eq!(d2["verdict"], json!("ready"), "有账、无拒单告警＝ready");
        assert_eq!(d2["probe"]["needsApproval"], json!(true), "probe 走同一把尺：fs.writeTextFile 契约要点头");
        // ③a 工程把 mcp 端点整个关掉＝连 selfCheck 都被闸②当场拒——自检⛔ 开后门（fail-closed 一视同仁）
        std::fs::create_dir_all(root.join(".vv")).unwrap();
        std::fs::write(root.join(".vv").join("api.json"), r#"{"surfacesGlobal":{"mcp":false}}"#).unwrap();
        let v3a: Value = serde_json::from_str(&handle_line(&root, r#"{"id":5,"tool":"sys.selfCheck"}"#, &mut fake(true))).unwrap();
        assert_eq!(v3a["ok"], json!(false), "关掉 mcp 后端点里连自检都该被拒——闸面对所有工具一视同仁");
        assert_eq!(v3a["code"], json!("SURFACE_DENIED"));
        // ③b 工程只关单颗工具的 mcp 面（合法收窄）＝生效契约折得动、drift 点名到那颗→attention
        //（③a 关整条线连自检都打不开；③b 关一颗——自检还在，它要把"注册表有它而生效账不开"说出口）
        std::fs::write(root.join(".vv").join("api.json"), r#"{"tools":{"sys.listTools":{"surfaces":[]}}}"#).unwrap();
        let v3: Value = serde_json::from_str(&handle_line(&root, r#"{"id":6,"tool":"sys.selfCheck"}"#, &mut fake(true))).unwrap();
        let d3 = &v3["result"];
        assert_eq!(d3["verdict"], json!("attention"), "生效账关了在册工具＝真故障级，必须响");
        assert!(d3["findings"].as_array().unwrap().iter().any(|f| f.as_str().unwrap_or("").contains("sys.listTools")),
            "findings 要点名到那颗：{:?}", d3["findings"]);
        // ④ 那份档**在场而读不动**（这里让它是一颗目录＝一发⛔ 是 NotFound 的读失败）：自检⛔ 说"没那份档"，
        //    要说得出"这一枪按默认账走：工程写下的收窄⛔ 生效"——#204 那颗 fail-open 谎言的上屏出口。
        let unread = root.join(".vv").join("api.json");
        std::fs::remove_file(&unread).unwrap();
        std::fs::create_dir(&unread).unwrap();
        let v4: Value = serde_json::from_str(&handle_line(&root, r#"{"id":7,"tool":"sys.selfCheck"}"#, &mut fake(true))).unwrap();
        let d4 = &v4["result"];
        assert_eq!(d4["override"]["present"], json!(true), "它确实在盘上——第三态⛔ 是缺席");
        assert!(d4["override"]["readError"].is_string(), "第三态要交出事实串：{}", d4["override"]);
        assert_eq!(d4["override"]["narrowed"], json!(false), "读不动＝那份收窄这轮没生效");
        assert_eq!(d4["verdict"], json!("attention"), "用户写给 agent 的防线静默失效＝必须响，⛔ 报 ready");
        assert!(d4["findings"].as_array().unwrap().iter().any(|f| f.as_str().unwrap_or("").contains("读不出来")),
            "findings 要说出口这一枪走的是默认账：{:?}", d4["findings"]);
        std::fs::remove_dir(&unread).unwrap();
        std::fs::remove_dir_all(&root).ok();
    }

    /// E12（台账移交④）的桌面半：selfCheck **嵌套层**形状对账——扩展壳半＝tests/unit/mcpBridge.test.ts 的 E12（顶层 12 键）。
    /// 顶层 14 键（桌面 extras：shell／contractMcpTools——_extras口径 那行登记）／audit 段 7 键（⑤起 lastError/lost 上桌；
    /// 扩展 9 键里仍缺的 ready/pending 是**缓冲批量落盘族**——桌面账一行一写无此族，L7020 那句登记）／drift 2 键
    ///（registeredOffContract 两壳共有；contractMcpOffDesktop 桌面专属＝子集差报数不报警；扩展 pendingHandlers 同理专属）
    ///／caller 3 键／denials 行＝**note 条件在场**（扩展壳 wire 上 undefined 被 JSON 丢掉＝键缺席；桌面旧形恒补
    /// null＝同一张拒单行两壳两种脸，本格钉的就是对齐后的形状）。掉键/改名＝agent 消费端静默断。
    #[test]
    fn self_check_nested_layers_reconcile_with_the_extension_benchmark() {
        let _coord = crate::audit::AUDIT_LOST_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        crate::audit::reset_lost_for_test();
        let root = std::env::temp_dir().join(format!("vv-scn-{}", audit::trace_id()));
        let dir = root.join(".vv").join("audit");
        std::fs::create_dir_all(&dir).unwrap();
        let day = audit::today();
        let mk = |over: &str| format!("{{\"ts\":\"2026-11-07T00:00:00.000Z\",\"traceId\":\"e12dd001\",\"tool\":null,\"ref\":\"sys.ping\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"h\"{over}}}");
        std::fs::write(dir.join(format!("trace-{day}.jsonl")), [
            mk(""),
            mk(r#", "traceId":"e12dd002","ref":"fs.delete","tool":"fs.delete","verdict":"denied","note":"人摇头""#),
            mk(r#", "traceId":"e12dd003","ref":"host.compile","tool":"host.compile","verdict":"surface-denied","note":"mcp 面无此工具""#),
            // 无 note 的拒单行＝note 条件在场的反证（恒补 null 的旧形会让它多长一颗键）
            mk(r#", "traceId":"e12dd004","ref":"fs.delete","tool":"fs.delete","verdict":"denied""#),
        ].join("\n") + "\n").unwrap();
        let out: Value = serde_json::from_str(&handle_line(&root, r#"{"id":85,"tool":"sys.selfCheck","args":{}}"#, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], json!(true), "selfCheck 没走通: {out}");
        let d = &out["result"];
        let keys = |v: &Value| v.as_object().map(|o| o.keys().cloned().collect::<Vec<String>>()).unwrap_or_default();
        let want = |xs: &[&str]| xs.iter().map(|s| s.to_string()).collect::<Vec<String>>();
        assert_eq!(keys(d), want(&["apiVersion","audit","caller","contractMcpTools","contractTools","drift","findings","grants","override","registeredTools","schemaVersion","shell","surfacesGlobal","verdict"]), "顶层键集变了");
        assert_eq!(keys(&d["audit"]), want(&["byVerdict","date","denials","exists","lastError","lost","total"]), "audit 段键集变了（⑤起 lost/lastError 上桌；ready/pending 桌面无缓冲族——L7020 登记）");
        assert_eq!(keys(&d["drift"]), want(&["contractMcpOffDesktop","registeredOffContract"]), "drift 键集变了");
        assert_eq!(keys(&d["caller"]), want(&["interactive","subject","surface"]), "caller 键集变了");
        assert_eq!(d["audit"]["total"], json!(4), "四行种子账全数（selfCheck 自己那行在回包后才落账）");
        assert_eq!(d["audit"]["byVerdict"]["auto"], json!(1));
        assert_eq!(d["audit"]["byVerdict"]["denied"], json!(2));
        assert_eq!(d["audit"]["byVerdict"]["surface-denied"], json!(1));
        let denials = d["audit"]["denials"].as_array().unwrap();
        assert_eq!(denials.len(), 3, "三行拒单都进最近名单（auto 那行不进；尾 5 帽没吃到）");
        for row in &denials[..2] {
            assert_eq!(keys(row), want(&["channel","note","ref","subject","traceId","ts","verdict"]), "有 note 的账行进包必须带 note 键");
        }
        assert_eq!(keys(&denials[2]), want(&["channel","ref","subject","traceId","ts","verdict"]),
            "无 note 的拒单行＝6 键——恒补 null＝与扩展壳两种脸（它的 JSON.stringify 丢 undefined）");
        // ⑤ 丢账维（verdict 的第二半）：一行真丢了 ⇒ lost 上桌、verdict 转 attention、findings 点名——
        // 扩展壳 toolsDomain.ts:1502/1512 同形（旧形桌面有 LOST 计数器而 selfCheck 不念＝账上少了还说没事）。
        assert_eq!(d["audit"]["lost"], json!(0), "干净起点：还没丢过行");
        let blocked = std::env::temp_dir().join(format!("vv-scl-{}", audit::trace_id()));
        std::fs::create_dir_all(&blocked).unwrap();
        std::fs::write(blocked.join(".vv"), "x").unwrap();   // .vv 是文件⇒audit 目录永远建不出来
        crate::audit::log(&blocked, "sys.ping", "auto", 1, "e12dd099", &json!({}), None, "agent", "mcp");
        let out2: Value = serde_json::from_str(&handle_line(&root, r#"{"id":86,"tool":"sys.selfCheck","args":{}}"#, &mut fake(true))).unwrap();
        let d2 = &out2["result"];
        assert!(d2["audit"]["lost"].as_u64().unwrap() >= 1, "丢了一行而 lost 不上桌＝这一维瞎着: {d2}");
        assert!(d2["audit"]["lastError"].as_str().unwrap_or("").contains("账目录建不出来"), "只报颗数不说哪条路: {d2}");
        assert_eq!(d2["verdict"], json!("attention"), "账上少了⛔ 等于没发生过——必须响，⛔ 报 ready");
        assert!(d2["findings"].as_array().unwrap().iter().any(|f| f.as_str().unwrap_or("").contains("丢账")),
            "findings 要点名丢账这件事: {:?}", d2["findings"]);
        crate::audit::reset_lost_for_test();
        std::fs::remove_dir_all(&blocked).ok();
        std::fs::remove_dir_all(&root).ok();
    }

    #[cfg(windows)]
    #[test]
    fn real_pipe_roundtrip_one_shot_one_reply() {
        // 真管往返（FFI 层＋协议层一次量到）：起服线程→客户端连管→写一枪→读一回→形状逐键对。
        let pipe = format!(r"\\.\pipe\vv-mcp-test-{}", audit::trace_id());
        let root = std::env::temp_dir();
        let (r, p) = (root.clone(), pipe.clone());
        let srv = std::thread::spawn(move || {
            let conn = win_pipe::accept_instance(&p, 8192).expect("建测试管失败");
            let mut acc: Vec<u8> = Vec::new();
            let mut tmp = [0u8; 8192];
            loop {
                let n = conn.read_message(&mut tmp).unwrap();
                if n == 0 { break; }
                acc.extend_from_slice(&tmp[..n]);
                if acc.contains(&b'\n') { break; }
            }
            let line = String::from_utf8_lossy(&acc).trim().to_string();
            let reply = handle_line(&r, &line, &mut fake(true));
            conn.write_message(format!("{reply}\n").as_bytes()).unwrap();
        });
        std::thread::sleep(std::time::Duration::from_millis(200));
        let client = win_pipe::Client::connect(&pipe).expect("客户端连不上自己刚建的管");
        client.write_message(b"{\"id\":7,\"tool\":\"sys.listTools\"}\n").unwrap();
        // byte 流收帧：循环读到 \n 为止（一次 read 可能半行——与 mcp-server.cjs 的缓冲同形）
        let mut acc: Vec<u8> = Vec::new();
        let mut tmp = [0u8; 4096];
        loop {
            let n = client.read_message(&mut tmp).unwrap();
            if n == 0 { break; }
            acc.extend_from_slice(&tmp[..n]);
            if acc.contains(&b'\n') { break; }
        }
        let out: Value = serde_json::from_slice(&acc).unwrap();
        assert_eq!(out["ok"], json!(true));
        assert_eq!(out["id"], json!(7));
        srv.join().unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn node_byte_stream_client_can_roundtrip_the_real_pipe() {
        // R198·把"桥活了"这句话的**射程**补正：`real_pipe_roundtrip_*` 用的是 **Rust 写的客户端**，
        // 而真正的消费方是 `mcp/mcp-server.cjs`——Node 的 `net` 走的是**字节流**。这条通道当初就是卡在
        // 服务端 pipe 模式上（`PIPE_READMODE_MESSAGE` 对 Node 客户端当场 error 87，实锤记在 :485 注释）。
        // ⇒ 同语言往返⛔ 证得"另一语言那台客户端连得上"。这一发拿真 node 连真管、发真协议、读真回包。
        let node = std::env::var("VV_NODE").unwrap_or_else(|_| "node".to_string());
        let root = std::env::temp_dir().join(format!("vv-mcp-node-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let pipe = format!(r"\\.\pipe\vv-mcp-node-test-{}", audit::trace_id());
        // 客户端脚本落盘（⛔ 走 shell 传 -e：那要过两层引号，且 CJK 会被控制台码页吃掉）
        let script = r#"const net=require('net');
const p=process.argv[2];const s=net.connect(p,()=>{s.write(JSON.stringify({id:42,tool:'sys.listTools'})+'\n');});
let buf='';s.on('data',d=>{buf+=d;const i=buf.indexOf('\n');if(i>=0){
 let j=null;try{j=JSON.parse(buf.slice(0,i));}catch(e){}
 console.log(j&&j.ok===true&&j.id===42&&j.result&&Array.isArray(j.result.tools)?'NODE-CLIENT-OK':'NODE-CLIENT-BAD:'+buf.slice(0,160));
 s.end();process.exit(0);}});
s.on('error',e=>{console.log('NODE-CLIENT-ERR:'+e.code);process.exit(1);});
setTimeout(()=>{console.log('NODE-CLIENT-TIMEOUT');process.exit(2);},8000);
"#;
        let script_path = root.join("node-client.cjs");
        std::fs::write(&script_path, script).unwrap();
        let (r, p) = (root.clone(), pipe.clone());
        let srv = std::thread::spawn(move || {
            let conn = win_pipe::accept_instance(&p, 8192).expect("建测试管失败");
            let mut acc: Vec<u8> = Vec::new();
            let mut tmp = [0u8; 8192];
            loop {
                let n = conn.read_message(&mut tmp).unwrap();
                if n == 0 { break; }
                acc.extend_from_slice(&tmp[..n]);
                if acc.contains(&b'\n') { break; }
            }
            let line = String::from_utf8_lossy(&acc).trim().to_string();
            let reply = handle_line(&r, &line, &mut fake(true));
            conn.write_message(format!("{reply}\n").as_bytes()).unwrap();
        });
        let out = std::process::Command::new(&node).arg(&script_path).arg(&pipe).output();
        srv.join().unwrap();
        let out = match out {
            Ok(o) => o,
            Err(e) => panic!("起不了 node（{node}：{e}）＝桌面桥的 Node 客户端腿没验，⛔ 把这格当过"),
        };
        let so = String::from_utf8_lossy(&out.stdout).trim().to_string();
        assert_eq!(so, "NODE-CLIENT-OK", "Node 字节流客户端走真管失败（stdout={so}，stderr={}）", String::from_utf8_lossy(&out.stderr));
        std::fs::remove_dir_all(&root).ok();
    }

    #[cfg(windows)]
    #[test]
    fn real_pipe_answers_the_first_two_agent_shots() {
        // #152 结案证据：agent 进门的头两枪（sys.listTools 看册、sys.selfCheck 问闸）走**真命名管道**
        // ——FFI＋byte 分帧＋注册表分发＋账，整条线一次走通（假宿主档量不到这段）。
        let pipe = format!(r"\\.\\pipe\\vv-mcp-sc-{}", audit::trace_id());
        let root = std::env::temp_dir().join(format!("vv-sc-rp-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let (r, p) = (root.clone(), pipe.clone());
        let srv = std::thread::spawn(move || {
            let conn = win_pipe::accept_instance(&p, 65536).expect("建测试管失败");
            let mut done = 0;
            let mut buf = vec![0u8; 65536];
            while done < 2 {
                let n = conn.read_message(&mut buf).unwrap();
                if n == 0 { break; }
                let mut acc = buf[..n].to_vec();
                while !acc.contains(&b'\n') {
                    let m = conn.read_message(&mut buf).unwrap();
                    if m == 0 { break; }
                    acc.extend_from_slice(&buf[..m]);
                }
                let line = String::from_utf8_lossy(&acc).trim().to_string();
                if line.is_empty() { continue; }
                let reply = handle_line(&r, &line, &mut fake(true));
                conn.write_message(format!("{}\n", reply).as_bytes()).unwrap();
                done += 1;
            }
        });
        std::thread::sleep(std::time::Duration::from_millis(250));
        let client = win_pipe::Client::connect(&pipe).expect("活桥连不上");
        let ask = |id: u8, body: &str| -> Value {
            client.write_message(format!("{{\"id\":{},\"tool\":\"{}\"}}\n", id, body).as_bytes()).unwrap();
            let mut buf = vec![0u8; 262144];
            let n = client.read_message(&mut buf).unwrap();
            serde_json::from_slice(&buf[..n]).unwrap()
        };
        let l = ask(1, "sys.listTools");
        assert_eq!(l["ok"], json!(true), "第一枪 listTools 真管回包");
        assert_eq!(l["result"]["total"].as_u64().unwrap(), DESKTOP_TOOLS.len() as u64, "scope/total 现报颗数");
        let s = ask(2, "sys.selfCheck");
        assert_eq!(s["ok"], json!(true), "第二枪 selfCheck 真管回包");
        assert_eq!(s["result"]["shell"], json!("desktop"));
        assert_eq!(s["result"]["verdict"], json!("ready"), "第一枪已落账⇒开户在、无漂移无覆盖告警＝ready");
        srv.join().unwrap();
        std::fs::remove_dir_all(&root).ok();
    }

    #[cfg(windows)]
    #[test]
    fn ensure_brings_the_bridge_up_for_real() {
        // 整桥活体（ensure→serve_loop→真管 Client→回包→账落盘）——product 路径一次走通：
        // agentRun 臂接的就是这颗 ensure，这臂绿＝claude 连上的形状与测试连上的形状是同一份代码。
        // STARTED 全进程幂等：这颗⛔ 与别的 ensure 测试并存（现读只此一臂），temp root 自造管名⛔ 撞真工程。
        let root = std::env::temp_dir().join(format!("vv-mcp-e-{}", audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        ensure_with(root.clone(), |_| Box::new(fake(true)));
        let pipe = pipe_name_for(&root.to_string_lossy());
        let mut alive = false;
        for _ in 0..50 {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if win_pipe::probe_alive(&pipe) {
                alive = true;
                break;
            }
        }
        assert!(alive, "ensure 后 5s 桥没活（serve_loop 没起/管名分家/探活失灵）");
        // 探活那发的客户端句柄被测试线程持着＝实例挂起占用（Windows 句柄未关实例不释放）——
        // 正式连要等实例腾出，231（全忙）重试。生产路径无此竞态（mcp-server.cjs 探活归扩展壳、连桥归自己）。
        let mut client = None;
        for _ in 0..80 {
            match win_pipe::Client::connect(&pipe) {
                Ok(c) => {
                    client = Some(c);
                    break;
                }
                Err(_) => std::thread::sleep(std::time::Duration::from_millis(100)),
            }
        }
        let client = client.expect("活桥连不上（8s 内实例没腾出来）");
        client.write_message(b"{\"id\":9,\"tool\":\"sys.readAudit\"}\n").unwrap();
        let mut acc: Vec<u8> = Vec::new();
        let mut tmp = [0u8; 8192];
        loop {
            let n = client.read_message(&mut tmp).unwrap();
            if n == 0 {
                break;
            }
            acc.extend_from_slice(&tmp[..n]);
            if acc.contains(&b'\n') {
                break;
            }
        }
        let out: Value = serde_json::from_slice(&acc).unwrap();
        assert_eq!(out["ok"], json!(true), "真桥回包不是成功形: {out}");
        drop(client);
        // 那一枪的账落在 temp root 的账本里（subject=agent＝传输层钉死，⛔ 冒名 desktop/ui）
        let day = audit::today();
        let ledger = std::fs::read_to_string(root.join(".vv").join("audit").join(format!("trace-{day}.jsonl"))).expect("打过枪账本没开＝log 没接上");
        assert!(ledger.contains(r#""tool":"sys.readAudit""#), "账里没这枪");
        assert!(ledger.contains(r#""subject":"agent""#) && ledger.contains(r#""channel":"mcp""#), "身份两颗分家（R154 定案）");
        std::fs::remove_dir_all(&root).ok();
    }

    /// 名册里那列串数组 ⇒ `Vec<String>`（缺席／非数组＝空手；调用方自己判"空手算不算红"＝⛔ 让缺列被读成"这格免检"）。
    fn str_list(v: &Value) -> Vec<String> {
        v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
    }

    /// 声明类型串的单个分支 ⇒ 真回包那族对不对（认不出的分支＝未判定，交 `true` 免判，与 `shared/returnsShape.ts`
    /// 的 `familyOf` 同一口径：`other` 族只当"在场"，⛔ 当"类型对"）。
    fn branch_ok(v: &Value, br: &str) -> bool {
        let t = br.trim();
        if let Some(literal) = t.strip_prefix('\'').and_then(|s| s.strip_suffix('\'')) {
            return v.as_str() == Some(literal);
        }
        match t {
            "null" => v.is_null(),
            "string" => v.is_string(),
            "number" => v.is_number(),
            "boolean" => v.is_boolean(),
            "object" => v.is_object(),
            _ if t.ends_with("[]") => v.is_array(),
            _ if t.starts_with("Record<") => v.is_object(),
            _ if t.starts_with('{') => v.is_object(),
            _ if t.starts_with('[') => v.is_array(),
            _ if t.starts_with("string") => v.is_string(),
            _ => true,
        }
    }

    fn top_pieces<'a>(s: &'a str, separator: &str) -> Vec<&'a str> {
        let mut pieces = Vec::new();
        let mut start = 0;
        let mut depth = 0i32;
        let mut quote = None;
        let mut escaped = false;
        for (i, ch) in s.char_indices() {
            if i < start { continue; }
            if let Some(q) = quote {
                if escaped { escaped = false; }
                else if ch == '\\' { escaped = true; }
                else if ch == q { quote = None; }
                continue;
            }
            match ch {
                '\'' | '"' => quote = Some(ch),
                '<' | '{' | '(' | '[' => depth += 1,
                '>' | '}' | ')' | ']' => depth -= 1,
                _ if depth == 0 && s[i..].starts_with(separator) => {
                    pieces.push(&s[start..i]);
                    start = i + separator.len();
                }
                _ => (),
            }
        }
        pieces.push(&s[start..]);
        pieces
    }

    /// 只拆顶层联合，嵌套对象与字面串中的竖线不是分支。
    fn declared_type_ok(v: &Value, ty: &str) -> bool {
        top_pieces(ty, "|").iter().any(|b| branch_ok(v, b))
    }

    /// 契约／牌那颗 `returns` ⇒ 顶层每颗 `(键名, 类型串, 是条件支)`。
    /// ⚠ 深度这一维⛔ 省：`bindings:Record<string,string>` 那颗逗号在尖括号里，按裸逗号切＝一颗键数成两颗
    /// （名册 411／413 那一族＝判红谓词按"看起来对"的形状写，红在多数还是少数都说不出）。
    /// ` | ` 互斥支只取第一支（整串的分支语法正本＝`shared/returnsShape.ts`，那颗由 TS 的 `contractReturns` 管）。
    /// ⚠ 标记那一维也⛔ 省（R303 现读的老错）：`键?`＝允许缺席、行首 `+`＝只在某条件下才有的那颗键
    /// （语法正本同上，`keySets()` 把这两族一起排除在 `required` 外）。把它们当"必带"去要回包＝
    /// 把**合规的缺席**判成缺陷；反过来条件支**在场时**必须真是声明那一族，交 `null`＝形状说谎。
    fn top_return_pieces(s: &str) -> Vec<(String, String, bool)> {
        let branches = top_pieces(s, " | ");
        let first = branches.first().copied().unwrap_or("");
        top_pieces(first, ",").iter().map(|k| {
            let t = k.trim();
            // 语法两副脸（正本＝`shared/returnsShape.ts`）：行首 `+`＝条件支、**键名尾** `?`＝可缺席。
            // ⚠ 尾标记⛔ 当行首处理：`e?:f` 那颗名字是 `e?` 而⛔ 是 `?e`——旧形只 trim 行首，
            // 于是名字带着 `?` 进比对＝"声明里那颗键"永远对不上回包（红在缺一颗必带，还是我切错了，两说）。
            let body = t.trim_start_matches('+');
            let name_raw = body.split(':').next().unwrap_or("").trim();
            (name_raw.trim_end_matches('?').to_string(),
             body.splitn(2, ':').nth(1).unwrap_or("").trim().to_string(),
             t.starts_with('+') || name_raw.ends_with('?'))
        }).filter(|(n, _, _)| !n.is_empty()).collect()
    }

    fn top_return_keys(s: &str) -> Vec<String> {
        top_return_pieces(s).into_iter().map(|(n, _, _)| n).collect()
    }

    /// **必带**那一列（`+`／`?` 条件支摘掉）＝"回包⛔ 得有这颗"的那一维。
    fn required_return_keys(s: &str) -> Vec<String> {
        top_return_pieces(s).into_iter().filter(|(_, _, cond)| !*cond).map(|(n, _, _)| n).collect()
    }

    #[test]
    fn reply_type_rejects_non_object_probe_with_nested_union() {
        let contract = contract_tools();
        let pieces = top_return_pieces(contract["tools"]["sys.selfCheck"]["returns"].as_str().unwrap());
        let (_, ty, _) = pieces.iter().find(|(name, _, _)| name == "probe").unwrap();
        assert!(declared_type_ok(&json!({}), ty));
        for value in [json!(null), json!(42), json!([])] {
            assert!(!declared_type_ok(&value, ty), "probe 的嵌套联合放过了非对象：{value}，声明 {ty}");
        }
    }

    #[test]
    fn reply_type_rejects_invalid_enum_members() {
        let ty = "'ready'|'attention'";
        assert!(declared_type_ok(&json!("ready"), ty));
        assert!(declared_type_ok(&json!("attention"), ty));
        for value in [json!(null), json!(17), json!("unknown")] {
            assert!(!declared_type_ok(&value, ty), "字符串枚举放过了非法值：{value}");
        }
    }

    /// R301 起手三颗、R302 扩到**全桌面在册**：每颗工具的回包键集要盖住它自己那张牌与契约声明的顶层键，
    /// 且牌⛔ 吹出回包里没有的键；打不了的颗要在名册里说出理由＋那颗形状由谁钉。
    /// 现读起因＝`fs.writeTextFile`（mcp 面）交 `path`／`sys.selfCheck` 缺 `schemaVersion`／`bindings.get` 交裸图——
    /// 三颗都⛔ 被"整串 returns 相等"那颗闸抓到（缺键顺着不等一起免检）。⇒ 这把尺问**逐颗键名**，
    /// ⛔ 整串比对、⛔ 按尾名配对（`fs.writeTextFile` 与 `host.writeTextFile` 尾名相同、两面）。
    /// 名单正本＝`shared/desktopReplyFaces.json`（⛔ 在尺里手打名单＝名册 861／866 那一族）。
    /// R306／#193 余四格收三格：① 名册的 `variants`（现读＝sys.selfCheck 请求了预演那一拍）摊成单独一发真打
    /// ＝条件支**在场**时的形状第一次有活靶（`bad_extras` 的豁免同步改按**全声明列**＝在场即声明过）；
    /// ② 写面 fs.writeTextFile 从 `direct` 升 `bridge`（FacesHost 接生产 write_text_tool＝两翼同层，direct 臂删）。
    #[test]
    fn desktop_replies_carry_the_keys_their_cards_declare() {
        let _coord = crate::user_tools::TEST_COORD.lock().unwrap();   // seedUserTools/真装都动全进程册⇒协调锁（user_tools.rs 那颗）
        // —— 拆分器自己的正件（⛔ 让这把尺静默停止匹配＝名册 485）
        assert_eq!(top_return_keys("a:b, c:d"), vec!["a".to_string(), "c".to_string()], "拆分器连普通两颗都切不开＝下面每格恒真");
        assert_eq!(top_return_keys("bindings:Record<string,string>"), vec!["bindings".to_string()], "尖括号里的逗号被当分颗＝键集假多数");
        assert_eq!(top_return_keys("+probe:{id:string}"), vec!["probe".to_string()], "可选标记没剥＝声明名对不上回包名");
        // R303 新增那一维的正件＋反件（⛔ 让"必带／条件支"这维只是我口头说的）
        assert_eq!(required_return_keys("a:b, +c:d, e?:f"), vec!["a".to_string()], "条件支没被摘出去＝把合规的缺席判成缺陷（桌面那颗 `probe:null` 就是这么混过来的）");
        assert_eq!(top_return_keys("e?:f"), vec!["e".to_string()], "尾标记 `?` 没剥＝那颗名字带着问号进比对，永远对不上回包");
        assert_eq!(top_return_pieces("+audit:{ready:boolean}, n:number").len(), 2, "类型串里的逗号又被骗进分颗");
        assert_eq!(top_return_pieces("+audit:{ready:boolean}")[0].1, "{ready:boolean}".to_string(), "类型串没交回来＝条件支在场时⛔ 有判据可比");
        assert_eq!(top_return_pieces("a:b")[0].2, false, "无条件支的颗被误标成条件支＝下面每格一起变聋");
        // 形状那一向自带的正件＋反件（⛔ 让"按 `{` 开头判对象"这种一眼对的写法混过去：`tools:{…}[]` 就是它的第一颗假红）
        assert!(declared_type_ok(&json!([]), "{id:string}[]"), "对象数组被判成⛔ 是数组＝每颗带 `[]` 的声明都会假红");
        assert!(declared_type_ok(&json!(null), "number|null"), "类型联合的另一支没吃到＝合法 null 被报成谎");
        assert!(!declared_type_ok(&json!(null), "{id:string}"), "声明是张卡而交 null＝这把尺必须红（R303 量到的那颗正是它）");
        assert!(!declared_type_ok(&json!("x"), "'ready'|'attention'"), "字符串枚举必须属于声明成员");
        assert!(declared_type_ok(&json!("a|b"), "'a|b'|'c'"));
        assert!(!declared_type_ok(&json!(null), "'a|b'|'c'"));
        assert_eq!(top_return_keys("a:{v:'x | y',n:number}, b:string | c:null"), vec!["a", "b"]);
        assert_eq!(top_return_keys("a:'x,y', b:string"), vec!["a", "b"]);

        let fx: Value = serde_json::from_str(include_str!("../../shared/desktopReplyFaces.json"))
            .expect("shared/desktopReplyFaces.json ⛔ 是合法 json（这颗尺的名单正本）");
        let samples = fx["tools"].as_array().expect("tools 段⛔ 是数组");
        let extras: std::collections::HashMap<String, Vec<String>> = fx["extras"].as_array().map(|rows|
            rows.iter().map(|r| (
                r["id"].as_str().unwrap_or("").to_string(),
                r["keys"].as_array().map(|k| k.iter().map(|v| v.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default(),
            )).collect()
        ).unwrap_or_default();

        // —— 射程对账（两个方向都空）：名册⇄注册表
        let listed: Vec<String> = samples.iter().map(|s| s["id"].as_str().unwrap_or("").to_string()).collect();
        let ghosts: Vec<&String> = listed.iter().filter(|id| !DESKTOP_TOOLS.iter().any(|t| &t.id == *id)).collect();
        assert!(ghosts.is_empty(), "名册点了桌面⛔ 在册的颗（改名／摘册要同批改名册）：{ghosts:?}");
        let unlisted: Vec<String> = DESKTOP_TOOLS.iter().map(|t| t.id.to_string()).filter(|id| !listed.contains(id)).collect();
        assert!(unlisted.is_empty(), "这些在册工具既没被真打也不在排除名单上＝悄悄掉出射程：{unlisted:?}");
        assert_eq!(listed.iter().collect::<std::collections::HashSet<_>>().len(), samples.len(), "名册里有重复 id＝颗数会说谎");
        // —— 豁免账面（2026-11-07 P3-e 收尾，扩展壳线报）：「桌面⛔ 实现」的豁免颗从测试体常量搬上名册——
        //    DESKTOP_MCP_EXEMPT ⇔ 名册 exempt 段两向钉等（一边销账/加账另一边没跟＝红）。旧形只有测试体内
        //    一颗 const＝「谁在豁免」要读测试源码才知道，账面看不见。
        let exempt_rows = fx["exempt"].as_array().expect("名册缺 `exempt` 段（桌面未实现的豁免要账面可见）");
        let exempt_ids: Vec<String> = exempt_rows.iter().map(|r| r["id"].as_str().unwrap_or("").to_string()).collect();
        {
            let mut a = exempt_ids.clone(); a.sort();
            let mut b: Vec<String> = DESKTOP_MCP_EXEMPT.iter().map(|s| s.to_string()).collect(); b.sort();
            assert_eq!(a, b, "豁免集 ⇄ 名册 exempt 段分家（一边销账/加账另一边没跟）——差集尺吃常量、账面吃名册，两份必须同一份");
        }
        for r in exempt_rows {
            let eid = r["id"].as_str().unwrap_or("");
            assert!(!eid.trim().is_empty(), "exempt 行缺 id");
            assert!(!r["why"].as_str().unwrap_or("").trim().is_empty(), "{eid}：豁免没说「桌面为什么⛔ 实现它」");
            assert!(!r["pinned"].as_str().unwrap_or("").trim().is_empty(), "{eid}：豁免没指出那颗回包形状由谁钉");
            assert!(!DESKTOP_TOOLS.iter().any(|t| t.id == eid), "{eid}：桌面已在册却又躺在豁免段＝豁免过期该销账");
            assert!(!listed.iter().any(|x| x == eid), "{eid}：豁免颗却又占了一行真打条目＝两句话打架");
        }
        assert!(samples.len() >= 8, "射程掉到 {} 颗＝名册被改窄要同批承认（现读注册表全册 {} 颗）", samples.len(), DESKTOP_TOOLS.len());
        let self_check = samples.iter().find(|s| s["id"] == "sys.selfCheck").unwrap();
        assert_eq!(self_check["how"], "bridge");
        assert!(self_check["args"].get("probe").is_none(), "基础请求应覆盖 probe 缺席");
        let probe = self_check["variants"].as_array().unwrap().iter().find(|v| v["tag"] == "probe").expect("缺 probe 变体");
        assert_eq!(probe["args"], json!({"probe": {"tool": "bindings.get", "args": {"doc": ""}}}));
        assert_eq!(samples.iter().find(|s| s["id"] == "fs.writeTextFile").unwrap()["how"], "bridge", "写面不能靠其它读面凑数替代");

        let root = std::env::temp_dir().join(format!("vv-facekeys-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        let contract = contract_tools();
        let mut shot = 0usize;
        // R303／#193 余半：名册记的 mcp 面形状 ⇔ 真打形状**两向**对账。差集**攒着一起报**（首跑要一次量到
        // 每一颗的真值＝⛔ 一颗 panic 把后面五颗的读数一起吞掉，名册 435 那族「一整批评据同时炸＝共同上游」的反面）。
        let mut drift: Vec<String> = vec![];

        // —— R306／#193 余四格：先把名册摊成「一格一格的真打」。每颗 bridge 的颗＝基础一发＋`variants`
        //    里每一发（现读＝sys.selfCheck 请求了预演那一拍）：变体**自带** args／mcpKeys／mcpEnvelope，
        //    单独一发对账——条件支在场/缺席是两格不同的回包，混进基础那发的读数＝两格证据并成一格。
        //    excluded 的颗在这里就地过 why/pinned 两问（⛔ 打，但"没测"⛔ 等于"没问题"）。
        //    (wire 工具名, 报红用标签, args, 名册记的 mcpKeys, 名册记的 mcpEnvelope, 种子档, uriProduct, seedUserTools)
        //    2026-11-04 第一梯队起名册可带 `seed:[{rel,text}]`（读面那批要打在真文件上——空根只能量到
        //    NOT_FOUND 那一支＝成功支的形状没人证）。纪律与失败面名册同款：每一发开打前把名册出现过的
        //    种子**全摘**再种这一发的（案间⛔ 串味）；变体共享本条目的种子（⛔ 变体自带——形状检查只认条目级）。
        //    2026-11-07 P3-e 收尾起条目可带 `seedUserTools`（user.* 一族的册行前提；直插⛔ 经安装链）。
        let mut shots: Vec<(String, String, Value, Value, Value, Value, Value, Value)> = Vec::new();
        for s in samples {
            let id = s["id"].as_str().unwrap_or("");
            let how = s["how"].as_str().unwrap_or("");
            if how != "bridge" {
                assert_eq!(how, "excluded", "{id}：`how`＝{how} ⛔ 在册的两值（bridge／excluded）＝这把尺听不懂这格");
                assert!(!s["why"].as_str().unwrap_or("").trim().is_empty(), "{id}：excluded 却没说为什么单测里打不了");
                assert!(!s["pinned"].as_str().unwrap_or("").trim().is_empty(), "{id}：excluded 却没指出那颗回包形状由谁钉");
                assert!(s["args"].is_null() || s["args"].is_object(), "{id}：excluded 那颗不该带 args");
                assert!(s["variants"].is_null(), "{id}：excluded 却带 `variants`＝单测里摆不出翼就没有第二种请求形可打");
                continue;
            }
            if let Some(seeds) = s["seed"].as_array() {
                for sd in seeds {
                    assert!(!sd["rel"].as_str().unwrap_or("").trim().is_empty(), "{id}：seed 缺 rel＝种到哪没人知道");
                    assert!(sd.get("text").is_some(), "{id}：seed[{}] 缺 text（空串也要显式给）", sd["rel"]);
                }
            }
            if let Some(rows) = s["seedUserTools"].as_array() {
                for r in rows {
                    assert!(!r["name"].as_str().unwrap_or("").trim().is_empty(), "{id}：seedUserTools 行缺 name＝插进册也没人认得出");
                    assert!(r["script"].is_string(), "{id}：seedUserTools 行缺 script（册行带本体，指纹开打前现算）");
                    assert!(r["manifest"].is_object(), "{id}：seedUserTools 行缺 manifest（runTool 的 params 判据吃它）");
                }
            }
            shots.push((id.to_string(), id.to_string(), s["args"].clone(), s["mcpKeys"].clone(), s["mcpEnvelope"].clone(), s["seed"].clone(), s["uriProduct"].clone(), s["seedUserTools"].clone()));
            let mut tags: Vec<&str> = Vec::new();
            for v in s["variants"].as_array().unwrap_or(&Vec::new()) {
                let tag = v["tag"].as_str().unwrap_or("");
                assert!(!tag.trim().is_empty(), "{id}：variant 没带 `tag`＝报红时说不出是哪一发");
                assert!(!tags.contains(&tag), "{id}：variant tag 重复（{tag}）＝两格证据混成一格");
                tags.push(tag);
                shots.push((id.to_string(), format!("{id}@{tag}"), v["args"].clone(), v["mcpKeys"].clone(), v["mcpEnvelope"].clone(), s["seed"].clone(), s["uriProduct"].clone(), s["seedUserTools"].clone()));
            }
        }
        // 名册里出现过的种子档并集：每一发开打前先全摘掉（案间⛔ 串味，上一发种下的不清＝后面撞同一颗文件）。
        let seed_rels: Vec<String> = shots.iter()
            .filter_map(|(_, _, _, _, _, seed, _, _)| seed.as_array().cloned())
            .flatten()
            .filter_map(|sd| sd["rel"].as_str().map(String::from))
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter().collect();

        for (id, label, args, rec_keys, rec_env, seed, uri_product, seed_ut) in &shots {
            for rel in &seed_rels { let _ = std::fs::remove_file(root.join(rel)); }
            if let Some(seeds) = seed.as_array() {
                for sd in seeds {
                    let p = root.join(sd["rel"].as_str().unwrap());
                    if let Some(par) = p.parent() { std::fs::create_dir_all(par).unwrap(); }
                    std::fs::write(&p, sd["text"].as_str().unwrap_or("")).unwrap();
                }
            }
            // user.* 一族的册行前提：直插进程册（与种子档同拍、⛔ 经安装链——安装是另一格的被测对象）
            seed_user_tools_from(seed_ut);
            // R306／#193：桥上每一发统一走 FacesHost——读面那几颗与 FakeHost 同口径（只答审批），
            // 写面那颗（fs.writeTextFile）由它接进生产 `write_text_tool`（真写临时根）＝连闸与信封那一跳都在射程里。
            // 旧形那颗 `direct` 臂（直调本体再手过 `uri_form`）删＝两翼不同层的账已清，留在尺里就是没人走的死路。
            let line = json!({ "id": 7, "tool": id, "args": args }).to_string();
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
            assert_eq!(out["ok"], json!(true), "{label}：真打没走到实体（回包⛔ 有形状＝这格其实没测到）：{out}");
            let envelope: Vec<String> = out.as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
            let reply: Value = out["result"].clone();
            shot += 1;
            let pieces = top_return_pieces(contract["tools"][id.as_str()]["returns"].as_str().unwrap_or(""));
            let declared: Vec<String> = pieces.iter().filter(|(_, _, c)| !*c).map(|(n, _, _)| n.clone()).collect();
            assert!(!pieces.is_empty(), "{label}：契约 returns 声明不出任何顶层键＝这格空转");
            assert!(!declared.is_empty(), "{label}：契约 returns 里⛔ 一颗必带键＝这格只问得到条件支，问不到「少了必带那颗」");
            let actual: Vec<String> = reply.as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
            assert!(!actual.is_empty(), "{label}：回包⛔ 是对象：{reply}");
            let missing: Vec<String> = declared.iter().filter(|k| !actual.iter().any(|a| a == *k)).cloned().collect();
            assert!(missing.is_empty(), "{label}：牌与契约声明的**必带**键而回包没交＝缺 {missing:?}（回包实交 {actual:?}）");
            // 条件支（`+`／`?`）缺席合法；**在场时**必得真是声明那一族。现读那一颗＝`+probe:{id:string,…}`
            // （R303 收的＝没请求也交 `probe: null`；R306 起 probe 那一发真打，这一问第一次有活的靶子）。
            let shape_liars: Vec<String> = pieces.iter()
                .filter(|(n, ty, _)| !ty.is_empty() && actual.iter().any(|a| a == n))
                .filter(|(n, ty, _)| !declared_type_ok(reply.get(n.as_str()).unwrap_or(&Value::Null), ty))
                .map(|(n, ty, _)| format!("{n}（声明 {ty} 而实交 {}）", reply.get(n.as_str()).map(|v| v.to_string()).unwrap_or_else(|| "null".into())))
                .collect();
            assert!(shape_liars.is_empty(), "{label}：交出的值⛔ 是那颗键声明的一族＝形状说谎（在场就要对得上；缺席由上面两颗问必带／条件支）：{shape_liars:?}");
            // —— R306／#193：多出的那颗先过**全声明列**（必带＋条件支）再谈 extras——条件支**在场时**它就是
            //    声明过的键（probe 那一发），旧形只按必带列豁免＝把合规的在场报成"登记外"＝那格永远打不了绿的。
            let all_declared: Vec<String> = pieces.iter().map(|(n, _, _)| n.clone()).collect();
            let allowed = extras.get(id.as_str()).cloned().unwrap_or_default();
            let bad_extras: Vec<String> = actual.iter()
                .filter(|k| !all_declared.iter().any(|d| d == *k) && !allowed.iter().any(|a| a == *k))
                .cloned().collect();
            assert!(bad_extras.is_empty(), "{label}：回包多出登记外的键 {bad_extras:?}＝契约那侧没人说得出它（要么进契约、要么写进名册并说理由）");
            let card = DESKTOP_TOOLS.iter().find(|t| t.id == *id).unwrap_or_else(|| panic!("{label}：桌面在册却查无此颗"));
            let card_bluffs: Vec<String> = required_return_keys(card.returns).iter()
                .filter(|k| !actual.iter().any(|a| a == *k)).cloned().collect();
            assert!(card_bluffs.is_empty(), "{label}：桌面牌吹了回包没有的键 {card_bluffs:?}（R198 只把牌改细、回包⛔ 跟着改＝名册 413 那一族）");

            // —— R301 那颗口径钉（从 direct 臂迁来，跟着写面那一发走）：wire 交 `uri`＝绝对落点斜杠形
            //    （扩展壳同面交 fsPath 斜杠形）；rpc 面那颗 `path` ⛔ 留在 mcp 面回包里＝两面同名两义没拆开。
            //    §2.3 第二梯队：rename/duplicate 一族的回包 uri＝**产物**（新名/副本），不是入参那颗——
            //    名册条目带 `uriProduct:true` ⇒ 钉「根下绝对形」而⛔ 钉「与入参同一颗」（旧钉那形假设 uri 入参＝落点，
            //    只对 writeTextFile 那族成立）。
            if let Some(want) = args.get("uri").and_then(|v| v.as_str()) {
                if let Some(got) = reply.get("uri").and_then(|v| v.as_str()) {
                    let root_slash = root.to_string_lossy().replace('\\', "/");
                    if uri_product.as_bool().unwrap_or(false) {
                        assert!(got.starts_with(&format!("{root_slash}/")),
                            "{label}：`uri` 的口径⛔ 是绝对落点斜杠形（产物那颗也归这口径）——got {got}");
                    } else {
                        assert_eq!(got, format!("{root_slash}/{want}").as_str(),
                            "{label}：`uri` 的口径⛔ 是绝对落点斜杠形（扩展壳同面交 fsPath 斜杠形）");
                    }
                    assert!(reply.get("path").is_none(), "{label}：rpc 面那颗 `path` 还留在 mcp 面回包里＝两面同名两义没拆开");
                }
            }

            // —— R303／#193 余半：这份档是**两壳成对尺**（`tests/unit/twoShellReplyFaces.test.ts`）的桌面那一翼，
            //    记歪＝那边拿着假的对照件说真话 ⇒ 在这里当场钉死：名册记的 ⇔ 真打的（两向，⛔ 只问"少"那一向）。
            let rec = str_list(rec_keys);
            assert!(!rec.is_empty(), "{label}：真打了而名册没记 `mcpKeys`＝成对尺那侧拿到一颗空的桌面翼");
            let rec_only: Vec<&String> = rec.iter().filter(|k| !actual.contains(k)).collect();
            let live_only: Vec<&String> = actual.iter().filter(|k| !rec.contains(k)).collect();
            if !rec_only.is_empty() || !live_only.is_empty() {
                drift.push(format!("{label}｜result：只在名册 {rec_only:?}／只在真打 {live_only:?}（真打全集 {actual:?}）"));
            }
            let renv = str_list(rec_env);
            assert!(!renv.is_empty(), "{label}：名册没记 `mcpEnvelope`＝信封那一维没人钉");
            let e_rec: Vec<&String> = renv.iter().filter(|k| !envelope.contains(k)).collect();
            let e_live: Vec<&String> = envelope.iter().filter(|k| !renv.contains(k)).collect();
            if !e_rec.is_empty() || !e_live.is_empty() {
                drift.push(format!("{label}｜信封：只在名册 {e_rec:?}／只在真打 {e_live:?}（真打全集 {envelope:?}）"));
            }
        }
        assert!(drift.is_empty(), "名册记的桌面 mcp 面形状 ⇄ 真打分家（每颗都念一遍，改形要同批改名册）：\n{}", drift.join("\n"));

        // —— 反向：登记的多颗每一颗**现在确实还在回包里**（过期名单＝把闸养瞎，与 `tauriMirror` 的 KNOWN_DIV 同纪律）
        for (id, keys) in &extras {
            let line = json!({ "id": 7, "tool": id, "args": {} }).to_string();
            let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut fake(true))).unwrap();
            let actual: Vec<String> = out["result"].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
            let stale: Vec<&String> = keys.iter().filter(|k| !actual.iter().any(|a| a == *k)).collect();
            assert!(stale.is_empty(), "{id}：多颗名单里有颗已经不在回包了（该销账）：{stale:?}");
        }
        assert!(shot >= 7, "真打的格数掉到 {shot}＝这把尺八成聋了（名册改窄要同批承认射程变小；名册现形由上面那颗射程对账现报，⛔ 在这句里抄颗数）");
        std::fs::remove_dir_all(&root).ok();
    }

    /// P2 排雷（2026-11-07 父令优先级 2）：dispatch 实路的 hostile 输入必须折成结构化回包，⛔ panic——
    /// 桌面壳一颗 panic＝整桥断线（agent 连「被拒」都收不到）。catch_unwind 逐发隔离＋差集攒着一次报完
    ///（R303 那族纪律：一颗 panic 把后面几发的读数吞掉＝共同上游的假相）。
    /// 起手就咬到真雷：graph.drc 的 param-sanity 对 BusGroup groups [i64::MAX, i64::MAX] 求和——
    /// debug 下 `attempt to add with overflow`（TS 正本是 f64 求和⛔ 会炸＝镜像各写各的）。
    #[test]
    fn hostile_inputs_fold_to_structured_replies_never_panic() {
        let root = std::env::temp_dir().join(format!("vv-hostile-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 深嵌套链 40 层（每层约 3 颗 JSON 深度＝120，贴 serde_json 默认递归帽 128 内＝能解析；
        // 图展开/层次的栈面在这颗上量——再深由解析帽先拦，那支也是结构化拒单）
        let mut inner = "{\"id\":\"x0\",\"type\":\"Input\",\"bits\":1,\"net\":\"a\",\"order\":0}".to_string();
        for i in 0..40 {
            inner = format!("{{\"id\":\"s{i}\",\"type\":\"Subcircuit\",\"celltype\":\"C{i}\",\"subcircuitGraph\":{{\"cells\":[{inner}]}}}}");
        }
        let deep_doc = format!("{{\"cells\":[{inner}]}}");
        // 帽外图：25,001 颗 cell（GRAPH_CELL_CAP＝20000 之上＝该走帽那支，⛔ 炸）
        let mut big = "{\"cells\":[".to_string();
        for i in 0..=25_000 {
            if i > 0 { big.push(','); }
            big.push_str(&format!("{{\"id\":\"c{i}\",\"type\":\"And\",\"bits\":1}}"));
        }
        big.push_str("]}");
        std::fs::write(root.join("garbage.djs"), [0xff, 0xfe, 0x7b, 0x00, 0x9d, 0x61]).unwrap();
        for (rel, text) in [
            ("overflow.djs", json!({"cells":[{"id":"b1","type":"BusGroup","bits":4,"groups":[9223372036854775807i64,9223372036854775807i64]}]}).to_string()),
            ("overflow-pairs.djs", json!({"cells":[{"id":"b2","type":"BusUngroup","bits":4,"groups":[["a",9223372036854775807i64],["b",9223372036854775807i64]]}]}).to_string()),
            ("deep.djs", deep_doc),
            ("big.djs", big),
            ("tiny.djs", json!({"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0}]}).to_string()),
            ("empty.djs", String::new()),
        ] { std::fs::write(root.join(rel), text).unwrap(); }
        // 怪形状绑定表（bindings 是数组而⛔ 对象——手改/旧档损坏的那张脸）
        std::fs::write(root.join(".verilogviz.json"), r#"{"bindings":[1,2,3]}"#).unwrap();

        let probes: Vec<(&str, &str, Value)> = vec![
            ("drc-sum-overflow-flat", "graph.drc", json!({"path":"overflow.djs","rules":["param-sanity"]})),
            ("drc-sum-overflow-pairs", "graph.drc", json!({"path":"overflow-pairs.djs","rules":["param-sanity"]})),
            ("read-deep-nest-full", "graph.read", json!({"path":"deep.djs","expand":"full"})),
            ("hierarchy-deep-nest", "graph.hierarchy", json!({"path":"deep.djs"})),
            ("read-huge-cells", "graph.read", json!({"path":"big.djs"})),
            ("read-garbage-bytes", "graph.read", json!({"path":"garbage.djs"})),
            ("read-empty-file", "graph.read", json!({"path":"empty.djs"})),
            ("bindings-table-not-object", "bindings.get", json!({"doc":"top.v"})),
            ("materialize-table-not-object", "bindings.materialize", json!({"doc":"top.v"})),
            ("readAudit-traversal", "sys.readAudit", json!({"date":"../../etc/passwd"})),
            ("paths-endpoint-not-on-graph", "graph.paths", json!({"path":"tiny.djs","from":{"cell":"in_a","port":"out"},"to":{"cell":"in_a","port":"out"}})),
            ("cone-depth-zero", "graph.cone", json!({"path":"tiny.djs","from":{"cell":"in_a","port":"out"},"depth":0})),
            ("impact-ghost-cell", "graph.impact", json!({"path":"tiny.djs","target":{"cell":"ghost"}})),
            ("drc-unknown-rule", "graph.drc", json!({"path":"tiny.djs","rules":["no-such-rule"]})),
        ];
        let mut panics: Vec<String> = vec![];
        let mut not_structured: Vec<String> = vec![];
        for (label, tool, args) in &probes {
            let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
                handle_line(&root, &line, &mut host)
            }));
            match r {
                Ok(out) => {
                    match serde_json::from_str::<Value>(&out) {
                        Ok(v) if v.get("ok").is_some() => {}
                        _ => not_structured.push(format!("{label}：回包没成形（缺 ok 键或不是 JSON）：{}", &out[..out.len().min(200)])),
                    }
                }
                Err(e) => panics.push(format!("{label}：{}", e.downcast_ref::<String>().cloned().or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string())).unwrap_or_default())),
            }
        }
        assert!(panics.is_empty(), "这些 hostile 输入把 dispatch 打 panic 了（桌面壳 panic＝整桥断线）：{panics:?}");
        assert!(not_structured.is_empty(), "这些回包没成形：{not_structured:?}");
        let _ = std::fs::remove_dir_all(&root);
    }

    /// P3 规模探针（2026-11-07 父令优先级 3）：夹具是几十颗 cell，真实工程不是——造一颗三层嵌套
    /// ~4k cell 的样例（top＝16×ALU，ALU＝8×全加器 slice，slice＝22 cell）＋一颗 5k cell 的平板图，
    /// 逐发量 dispatch 各族的墙钟 µs／回包字节／进程工作集（峰值与现值），报**分布与尾巴**而⛔ 只报总数。
    /// 判据只钉结构性真话（成形/量程），性能读数走 eprintln——机器相关的阈值⛔ 写成闸（那是养假红）。
    #[cfg(windows)]
    fn proc_mem_mb() -> (f64, f64) {
        // （峰值工作集, 当前工作集）——零依赖直读 Win32（测量专用件，⛔ 进生产码）
        #[repr(C)]
        struct Pmc { cb: u32, faults: u32, peak_ws: usize, ws: usize, qpp: usize, qp: usize, qnp: usize, qn: usize, pf: usize, ppf: usize }
        extern "system" {
            fn GetCurrentProcess() -> *mut std::ffi::c_void;
            fn GetProcessMemoryInfo(h: *mut std::ffi::c_void, c: *mut Pmc, cb: u32) -> i32;
        }
        let mut c = Pmc { cb: std::mem::size_of::<Pmc>() as u32, faults: 0, peak_ws: 0, ws: 0, qpp: 0, qp: 0, qnp: 0, qn: 0, pf: 0, ppf: 0 };
        unsafe { GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb) };
        (c.peak_ws as f64 / 1_048_576.0, c.ws as f64 / 1_048_576.0)
    }

    /// 一颗 1-bit 全加器 slice（10 器件＋12 连线＝22 cell；IO 的 net 名＝实例端口名——full 搭桥的口径）
    fn perf_slice_cells() -> Value {
        let devs = json!([
            {"id":"a","type":"Input","bits":1,"net":"a","order":0},{"id":"b","type":"Input","bits":1,"net":"b","order":1},
            {"id":"cin","type":"Input","bits":1,"net":"cin","order":2},{"id":"s","type":"Output","bits":1,"net":"sum","order":3},
            {"id":"co","type":"Output","bits":1,"net":"cout","order":4},
            {"id":"x1","type":"Xor","bits":1},{"id":"x2","type":"Xor","bits":1},
            {"id":"g1","type":"And","bits":1},{"id":"g2","type":"And","bits":1},{"id":"o1","type":"Or","bits":1}
        ]);
        let link = |id: &str, s: &str, sp: &str, t: &str, tp: &str| json!({"id":id,"type":"Wire","bits":1,"isLink":true,"source":{"id":s,"port":sp},"target":{"id":t,"port":tp}});
        let links = json!([
            link("w0","a","out","x1","in1"), link("w1","b","out","x1","in2"), link("w2","x1","out","x2","in1"),
            link("w3","cin","out","x2","in2"), link("w4","x2","out","s","in"),
            link("w5","a","out","g1","in1"), link("w6","b","out","g1","in2"),
            link("w7","x1","out","g2","in1"), link("w8","cin","out","g2","in2"),
            link("w9","g1","out","o1","in1"), link("w10","g2","out","o1","in2"), link("w11","o1","out","co","in")
        ]);
        let mut v = devs.as_array().unwrap().clone();
        v.extend(links.as_array().unwrap().clone());
        json!(v)
    }

    #[test]
    fn perf_scale_distribution_probe() {
        let t0 = std::time::Instant::now();
        let root = std::env::temp_dir().join(format!("vv-perf-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();

        // —— 三层样例：slice(22) → ALU(8 slice＋33 本层) → top(16 ALU＋本层 IO/连线)
        let slice = perf_slice_cells();
        let mut alu: Vec<Value> = Vec::new();
        for k in 0..8 {
            alu.push(json!({"id":format!("s{k}"),"type":"Subcircuit","celltype":"SLICE","bits":1,"subcircuitGraph":{"cells":slice}}));
        }
        for k in 0..8 {
            alu.push(json!({"id":format!("a{k}"),"type":"Input","bits":1,"net":format!("a{k}"),"order":0}));
            alu.push(json!({"id":format!("b{k}"),"type":"Input","bits":1,"net":format!("b{k}"),"order":1}));
            alu.push(json!({"id":format!("y{k}"),"type":"Output","bits":1,"net":format!("y{k}"),"order":2}));
        }
        alu.push(json!({"id":"ci","type":"Input","bits":1,"net":"cin","order":3}));
        alu.push(json!({"id":"co","type":"Output","bits":1,"net":"cout","order":4}));
        let link = |id: String, s: String, sp: &str, t: String, tp: &str| json!({"id":id,"type":"Wire","bits":1,"isLink":true,"source":{"id":s,"port":sp},"target":{"id":t,"port":tp}});
        let mut w = 0usize;
        for k in 0..8 {
            let mut push = |s: String, sp: &str, t: String, tp: &str| { alu.push(link(format!("wl{w}"), s, sp, t, tp)); w += 1; };
            push(format!("a{k}"), "out", format!("s{k}"), "a");
            push(format!("b{k}"), "out", format!("s{k}"), "b");
            push(format!("s{k}"), "sum", format!("y{k}"), "in");
            push(if k == 0 { "ci".to_string() } else { format!("s{}", k - 1) }, if k == 0 { "out" } else { "cout" }, format!("s{k}"), "cin");
        }
        alu.push(link("wl_cout".into(), "s7".into(), "cout", "co".into(), "in"));

        let mut top: Vec<Value> = Vec::new();
        for k in 0..16 {
            top.push(json!({"id":format!("u{k}"),"type":"Subcircuit","celltype":"ALU8","bits":1,"subcircuitGraph":{"cells":alu}}));
            top.push(json!({"id":format!("ta{k}"),"type":"Input","bits":1,"net":format!("ta{k}"),"order":0}));
            top.push(json!({"id":format!("tb{k}"),"type":"Input","bits":1,"net":format!("tb{k}"),"order":1}));
            top.push(json!({"id":format!("ty{k}"),"type":"Output","bits":1,"net":format!("ty{k}"),"order":2}));
            top.push(link(format!("tw{k}a"), format!("ta{k}"), "out", format!("u{k}"), "a0"));
            top.push(link(format!("tw{k}b"), format!("tb{k}"), "out", format!("u{k}"), "b0"));
            top.push(link(format!("tw{k}y"), format!("u{k}"), "y0", format!("ty{k}"), "in"));
        }
        top.push(json!({"id":"tcin","type":"Input","bits":1,"net":"tcin","order":3}));
        for k in 0..16 { top.push(link(format!("twc{k}"), "tcin".into(), "out", format!("u{k}"), "cin")); }
        let top_doc = json!({ "cells": top }).to_string();
        std::fs::write(root.join("top.djs"), &top_doc).unwrap();
        eprintln!("PERF|sample|top.djs bytes={}B（三层嵌套）", top_doc.len());

        // —— 平板图：5,000 cell（2.5k 器件链＋2.5k 连线）
        let mut flat: Vec<Value> = Vec::new();
        flat.push(json!({"id":"f0","type":"Input","bits":1,"net":"f0","order":0}));
        for i in 1..2500 {
            flat.push(json!({"id":format!("f{i}"),"type": if i % 3 == 0 { "Not" } else { "And" },"bits":1}));
            flat.push(link(format!("fw{i}"), format!("f{}", i - 1), "out", format!("f{i}"), "in1"));
        }
        let flat_doc = json!({ "cells": flat }).to_string();
        std::fs::write(root.join("flat.djs"), &flat_doc).unwrap();
        eprintln!("PERF|sample|flat.djs bytes={}B（平板 5k）", flat_doc.len());

        // —— compile 族吃的 .v 链
        std::fs::write(root.join("slice.v"), "module slice(); endmodule\n").unwrap();
        let mut alu_v = String::from("module alu8();\n");
        for k in 0..8 { alu_v.push_str(&format!("  slice s{k} ();\n")); }
        alu_v.push_str("endmodule\n");
        std::fs::write(root.join("alu8.v"), &alu_v).unwrap();
        let mut top_v = String::from("module top();\n");
        for k in 0..16 { top_v.push_str(&format!("  alu8 u{k} ();\n")); }
        top_v.push_str("endmodule\n");
        std::fs::write(root.join("top.v"), &top_v).unwrap();

        let fires: Vec<(&str, &str, Value)> = vec![
            ("graph.read@none", "graph.read", json!({"path":"top.djs"})),
            ("graph.read@shallow", "graph.read", json!({"path":"top.djs","expand":"shallow"})),
            ("graph.read@full", "graph.read", json!({"path":"top.djs","expand":"full"})),
            ("graph.read@flat5k", "graph.read", json!({"path":"flat.djs","expand":"full"})),
            ("graph.hierarchy", "graph.hierarchy", json!({"path":"top.djs","depth":8,"reportShadowNets":true})),
            ("graph.drc", "graph.drc", json!({"path":"top.djs"})),
            ("graph.loops", "graph.loops", json!({"path":"top.djs"})),
            ("graph.cone", "graph.cone", json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"direction":"fanout"})),
            ("graph.cone@cross-full", "graph.cone", json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"direction":"fanout","crossHierarchy":true})),
            ("graph.paths", "graph.paths", json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"to":{"cell":"ty0","port":"in"},"mode":"all"})),
            ("graph.impact", "graph.impact", json!({"path":"top.djs","target":{"cell":"u0"}})),
            ("graph.timingShape", "graph.timingShape", json!({"path":"top.djs"})),
            ("graph.cdc", "graph.cdc", json!({"path":"top.djs"})),
            ("compile.closure", "compile.closure", json!({"uri":"top.v"})),
            ("compile.hierarchy", "compile.hierarchy", json!({"entry":"top.v","depth":4})),
        ];
        let mut rows: Vec<(String, u128, usize, f64)> = Vec::new();
        for (label, tool, args) in &fires {
            let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            let t = std::time::Instant::now();
            let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
            let us = t.elapsed().as_micros();
            let bytes = out.to_string().len();
            let (peak, _ws) = if cfg!(windows) { proc_mem_mb() } else { (0.0, 0.0) };
            assert!(out.get("ok").is_some(), "{label}：回包没成形：{}", &out.to_string()[..200]);
            eprintln!("PERF|{label}|{us}us|reply={bytes}B|peakWS={peak:.1}MB");
            rows.push((label.to_string(), us, bytes, peak));
        }
        // 分布与尾巴（⛔ 只报总数）：排序后 p50/p95/max 现读
        let mut ts: Vec<u128> = rows.iter().map(|r| r.1).collect();
        ts.sort();
        let p50 = ts[ts.len() / 2];
        let p95 = ts[(ts.len() * 95 / 100).min(ts.len() - 1)];
        let (peak, ws) = if cfg!(windows) { proc_mem_mb() } else { (0.0, 0.0) };
        eprintln!("PERF|summary|n={}|p50={}us|p95={}us|max={}us（{}）|peakWS={peak:.1}MB|ws={ws:.1}MB|wall={}ms",
            ts.len(), p50, p95, ts[ts.len() - 1], rows.iter().max_by_key(|r| r.1).unwrap().0, t0.elapsed().as_millis());
        let _ = std::fs::remove_dir_all(&root);
    }


    /// P4 后半（2026-11-07）：graph 族上**真实电路**（仓里 test_files/alu_top 的七颗真实画布档，最大 587KB）——
    /// 夹具是照判据造的，这批不是。判据只钉真的不变量（回包成形＋read@none 的 cells 与原文逐数相等＋
    /// 结构键在场）；DRC 的问题清单**印出来**供人读（真实画布的问题单是信号不是断言料——钉死＝夹具化复发）。
    #[test]
    fn p4_graph_family_on_real_circuits() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../test_files/alu_top");
        let Ok(canon) = std::fs::canonicalize(&root) else { panic!("test_files/alu_top 不在（仓内真实样例档）") };
        let root = canon;
        let djs = ["full_adder.djs", "adder.djs", "counter.djs", "fsm_controller.djs", "multiplier.djs", "alu_core.djs", "alu_top_sandbox.djs"];
        for rel in djs {
            assert!(root.join(rel).exists(), "真实样例 {rel} 缺席（挪档要同批改这颗格）");
        }
        let fire = |tool: &str, args: Value| -> Value {
            let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
            let mut host = FacesHost { allow: true, root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
            assert_eq!(out["ok"], json!(true), "{tool} {args} 没走到实体：{out}");
            out["result"].clone()
        };
        for rel in djs {
            let raw: Value = serde_json::from_str(&std::fs::read_to_string(root.join(rel)).unwrap()).unwrap();
            let raw_cells = raw["cells"].as_array().map(|a| a.len()).unwrap_or(0);
            // 回包 cells＝器件栏（Wire/isLink 折进 nets）⇒ 对照件也折同一侧（第一跑就是我钉错了判据——
            // 拿原文全数对器件栏，红在尺不在产品＝「先问尺读不读得到那一行」那一族）
            let raw_devices = raw["cells"].as_array().unwrap().iter()
                .filter(|c| c.get("isLink").and_then(|v| v.as_bool()) != Some(true)).count();
            let r = fire("graph.read", json!({"path": rel}));
            assert_eq!(r["cells"].as_array().map(|a| a.len()).unwrap_or(0), raw_devices,
                "{rel}：read@none 的器件数与原文非 link 颗对不上（真实档的器件一颗不许丢）");
            let full = fire("graph.read", json!({"path": rel, "expand": "full"}));
            assert!(full["cells"].as_array().map(|a| a.len()).unwrap_or(0) >= raw_devices, "{rel}：full 展开比原文器件还少＝嵌图吃丢了");
            let h = fire("graph.hierarchy", json!({"path": rel, "depth": 8}));
            assert!(h["flat"].is_array(), "{rel}：hierarchy 的 flat 不在");
            let d = fire("graph.drc", json!({"path": rel}));
            let issues = d["issues"].as_array().cloned().unwrap_or_default();
            let mut hist: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
            for i in &issues { *hist.entry(i["rule"].as_str().unwrap_or("?").to_string()).or_insert(0) += 1; }
            eprintln!("P4REAL|{rel}|cells={raw_cells}|issues={}｜{:?}", issues.len(), hist);
            let lp = fire("graph.loops", json!({"path": rel}));
            eprintln!("P4REAL|{rel}|loops={}", lp["loops"].as_array().map(|a| a.len()).unwrap_or(0));
        }
    }

    /// R304／#197：两壳**失败回包**成对的桌面那一翼。同一行非法请求喂桥入口镜像，逐颗点名
    /// 「这一枪回哪颗码・信封有哪几颗键」，与名册 `shared/twoShellFailureFaces.json` 两向对账——
    /// 那份档是扩展壳那侧成对尺（`tests/unit/twoShellFailureFaces.test.ts`）的对照件，记歪＝那边拿着假的参照说话。
    /// ⛔ 逐颗 `assert!`：差集**攒着一次报完**（首跑要一次量到每一案的码与键集＝R303 那一课）。
    /// R305／#197：名册从七案扩到十三案（③ 整行读不懂＋面/档/审批/父目录/超帽五码补样本行）——
    /// per-case 台架状态三颗：`seed`（先摘后种＝案间⛔ 串味，上一案种下的收窄档不清＝后面全撞同一道闸）、
    /// `approve`（FacesHost 预置点头/摇头）、string 形 `line`（非 JSON 支喂原文，⛔ 再包一层 JSON 序列化）。
    #[test]
    fn failure_envelopes_pair_across_the_two_shells() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/twoShellFailureFaces.json"))
            .expect("shared/twoShellFailureFaces.json ⛔ 是合法 json（失败面成对名册）");
        let cases = fx["cases"].as_array().expect("cases 段⛔ 是数组");
        assert!(cases.len() >= 13, "失败面掉到 {} 案＝名册被改窄要同批承认射程变小", cases.len());
        let root = std::env::temp_dir().join(format!("vv-failface-{}-{}", std::process::id(), audit::trace_id()));
        std::fs::create_dir_all(&root).unwrap();
        // 名册里出现过的种档并集：每一案开打前先全摘掉（案间⛔ 串味）。
        let seed_rels: Vec<String> = cases.iter()
            .filter_map(|c| c["seed"].as_array())
            .flatten()
            .filter_map(|s| s["rel"].as_str().map(|r| r.to_string()))
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter().collect();
        let mut drift: Vec<String> = vec![];
        let mut shot = 0usize;

        for c in cases {
            let name = c["case"].as_str().unwrap_or("").to_string();
            for rel in &seed_rels { let _ = std::fs::remove_file(root.join(rel)); }
            if let Some(seeds) = c["seed"].as_array() {
                for s in seeds {
                    let rel = s["rel"].as_str().unwrap_or("");
                    let p = root.join(rel);
                    if let Some(dir) = p.parent() { std::fs::create_dir_all(dir).unwrap(); }
                    std::fs::write(&p, s["text"].as_str().unwrap_or("").as_bytes()).unwrap();
                }
            }
            let mut host = FacesHost { allow: c["approve"] == json!(true), root: root.clone(), seen: Vec::new(), writes: Vec::new(), outside_choice: None };
            // string 形 line＝整行读不懂的那一支，喂原文——`Value::to_string()` 会多包一层引号＝量成另一颗输入。
            let line_text = c["line"].as_str().map(|s| s.to_string()).unwrap_or_else(|| c["line"].to_string());
            let out: Value = serde_json::from_str(&handle_line(&root, &line_text, &mut host)).unwrap();
            shot += 1;
            assert_eq!(out["ok"], json!(false), "{name}：这一枪本该被拒而它点头了＝失败面根本没测到这一格：{out}");
            let got = out["code"].as_str().unwrap_or("").to_string();
            let want = c["expectCode"].as_str().unwrap_or("").to_string();
            assert_eq!(out["id"], c["line"].get("id").cloned().unwrap_or(Value::Null), "{name}：id 未原样返回");
            let trace = out["traceId"].as_str().expect("拒单缺 traceId");
            assert!(trace.len() == 8 && trace.chars().all(|c| c.is_ascii_hexdigit()), "{name}：traceId 形状错误");
            assert!(!out["hint"].as_str().unwrap_or("").trim().is_empty(), "{name}：hint 为空");
            let raw = std::fs::read_to_string(root.join(".vv/audit").join(format!("trace-{}.jsonl", audit::today()))).unwrap();
            let rows: Vec<Value> = raw.lines().map(|line| serde_json::from_str(line).unwrap()).collect();
            let matching: Vec<&Value> = rows.iter().filter(|row| row["traceId"] == out["traceId"]).collect();
            assert_eq!(matching.len(), 1, "{name}：回包号必须对应恰一行审计");
            assert_eq!(matching[0]["subject"], "agent");
            assert_eq!(matching[0]["channel"], "mcp");
            assert_eq!(matching[0]["verdict"], crate::gates::verdict_for(&want));
            for secret in str_list(&c["forbid"]) {
                assert!(!raw.contains(&secret), "{name}：请求原文进入审计");
                assert!(!out.to_string().contains(&secret), "{name}：请求原文进入失败回包");
            }
            if got != want {
                let said = out["message"].as_str().unwrap_or("").to_string();
                drift.push(format!("{name}：码分岔＝期望 {want} 而桌面交 {got}（句子：{said}）"));
            }
            let keys: Vec<String> = out.as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
            let rec = str_list(&c["desktopKeys"]);
            assert!(!rec.is_empty(), "{name}：⛔ 记 desktopKeys＝扩展壳那侧的对照件是空的");
            let only_rec: Vec<&String> = rec.iter().filter(|k| !keys.contains(k)).collect();
            let only_live: Vec<&String> = keys.iter().filter(|k| !rec.contains(k)).collect();
            if !only_rec.is_empty() || !only_live.is_empty() {
                drift.push(format!("{name}｜信封：只在名册 {only_rec:?}／只在真打 {only_live:?}（真打全集 {keys:?}・码 {got}）"));
            }
        }
        assert_eq!(shot, cases.len(), "跑到的案数与名册颗数不等＝有一案中途被吞");
        assert!(drift.is_empty(), "桌面失败面 ⇄ 名册分家（逐案念一遍，改信封要同批改名册）：\n{}", drift.join("\n"));
        std::fs::remove_dir_all(&root).ok();
    }
}
