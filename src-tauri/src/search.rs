//! 批次 C1：工程内全文搜索（桌面壳 `searchInProject` RPC 的宿主实现体）。
//!
//! 为什么住 Rust：全工程搜索＝「走树＋读档＋匹配」，在 webview 侧做等于把整仓拖过 RPC 通道
//! （每档一枪），正是"大仓卡死"的形状。宿主一趟走完，只回结构化命中（档/行/列/文本/范围）。
//!
//! ⚠ 用户正则防灾难性回溯（本模块的硬纪律——⛔ 把用户输入扔给回溯型引擎裸奔）：
//!  - **引擎**＝`regex` crate（Thompson NFA，匹配时间对正文长度**线性**）：`(a+)+b` 这类
//!    灾难性回溯在构造上不可能——回溯引擎的病（指数级试探）在这台机器上不存在；
//!  - **查询长度帽**＝SEARCH_QUERY_MAX_CHARS：自动机规模随模式增长，先帽住入口；
//!  - **扫描预算**＝SEARCH_SCAN_FILES_CAP（开读档数）／SEARCH_SCAN_BYTES_CAP（累计字节）／
//!    SEARCH_MATCH_CAP（命中总数）／SEARCH_FILE_CAP（含命中档数）——四颗帽任一咬下去即停，
//!    `truncatedReason` 诚实点名是哪颗（⛔ 把"没搜完"演成"没有更多"）。
//!
//! 降噪与跳过纪律（与 protocol.rs 的 scan_in／children_of_at／read_any_text 同族，⛔ 另写一套判据）：
//!  - 目录：`is_excluded_dir_name`（点开头 ∪ node_modules/dist/target）＝与清单/事件过滤同一把尺；
//!  - 文件：点开头档⛔ 进回包（ripgrep/VS Code 缺省口径——顺带堵住 `.env` 那族泄密面）；
//!    >2MB 跳读（读帽档 SOURCE_READ_CAP_BYTES 同值）；二进制跳（前 8KB NUL 探针，readAnyText 同判）；
//!  - symlink：file_type 两头不沾＝跳过不跟（childrenOf 纪律——⛔ 顺着链接爬出工程根）；
//!  - 深度：SEARCH_DEPTH（SCAN_DEPTH 同数，⛔ 第二套深度）。

use serde_json::{json, Value};
use std::fs;
use std::path::Path;

use crate::protocol::{errf, is_excluded_dir_name};

/// 命中总数帽（回包撑爆的防线——1000 处已远超肉眼能扫完的量，VS Code 同族裁量）。
pub const SEARCH_MATCH_CAP: usize = 1000;
/// 含命中的文件数帽（结果按文件分组，组数帽）。
pub const SEARCH_FILE_CAP: usize = 200;
/// 单档命中行里最多取几处范围（一行塞满 `a` 的病态正文⛔ 把回包撑爆）。
pub const SEARCH_LINE_MATCHES_CAP: usize = 32;
/// 命中行文本的展示字符帽（超长行折到这个长度，`textTruncated` 说真话）。
pub const SEARCH_LINE_CHARS_CAP: usize = 400;
/// 查询长度帽（字符数）——自动机规模随模式增长，入口先帽（防灾纪律的第二道）。
pub const SEARCH_QUERY_MAX_CHARS: usize = 512;
/// 实际开读的文件数预算（走树收集到这颗就停，`truncatedReason="scan"`）。
pub const SEARCH_SCAN_FILES_CAP: usize = 20_000;
/// 累计读取字节预算（128MiB——大仓里先被字节帽拦下，⛔ 20k 颗 2MB 档全读穿）。
pub const SEARCH_SCAN_BYTES_CAP: u64 = 128 * 1024 * 1024;
/// 单档字节帽：超过跳读不打开（与 SOURCE_READ_CAP_BYTES／READ_ANY_BYTES_CAP 同值 2MB）。
pub const SEARCH_FILE_BYTES_CAP: u64 = 2 * 1024 * 1024;
/// 遍历深度帽（SCAN_DEPTH 同数 9）。
pub const SEARCH_DEPTH: u8 = 9;
/// 替换总处数帽（P5-5：替换是写动作——病态一颗 `a*` 全仓空匹配能插出天量；咬下去＝truncatedReason:"replace"
/// 如实点名；回复不带逐处清单所以这颗帽与 SEARCH_MATCH_CAP 不同源——它防的是写穿不是回包）。
pub const REPLACE_MATCH_CAP: usize = 10_000;
/// include/exclude 单颗模式的长度帽与颗数帽（前端误传一颗巨串/一整棵目录树进来先拦在闸外）。
pub const GLOB_PATTERN_MAX_CHARS: usize = 256;
pub const GLOB_PATTERN_MAX_COUNT: usize = 64;

/// include/exclude 实参：字符串数组（缺省/缺席＝不过滤）。逐颗类型查——坏类型当场拒（⛔ 静默吞）。
fn arg_globs(args: &Value, key: &str, method: &str) -> Result<Vec<(regex::Regex, bool)>, String> {
    let Some(v) = args.get(key) else {
        return Ok(Vec::new());
    };
    let arr = match v {
        Value::Array(a) => a,
        other => {
            return Err(errf(
                "BAD_ARGS",
                format!(
                    "{method} 的 {key} 要字符串数组（glob 模式），交来{}",
                    shape_name(other)
                ),
            ))
        }
    };
    if arr.len() > GLOB_PATTERN_MAX_COUNT {
        return Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 超 {GLOB_PATTERN_MAX_COUNT} 颗（模式数帽）"),
        ));
    }
    let mut out = Vec::new();
    for p in arr {
        let pat = match p {
            Value::String(s) => s,
            other => {
                return Err(errf(
                    "BAD_ARGS",
                    format!(
                        "{method} 的 {key} 里每颗都要字符串，交来{}",
                        shape_name(other)
                    ),
                ))
            }
        };
        if pat.is_empty() || pat.chars().count() > GLOB_PATTERN_MAX_CHARS {
            return Err(errf(
                "BAD_ARGS",
                format!("{method} 的 {key} 有空模式或超 {GLOB_PATTERN_MAX_CHARS} 字符的巨串"),
            ));
        }
        out.push(glob_to_regex(pat, method, key)?);
    }
    Ok(out)
}

/// glob → 大小写不敏感正则（返回 `(正则, 带不带/)`）。
/// 语义（ripgrep／VS Code 搜索过滤同族）：
///  - `*`＝段内任意（⛔ 过 `/`）；`**`＝跨段任意；`?`＝段内一颗字符；
///  - **不带 `/` 的模式＝逐段名匹配**（任一路径段中即中——`dist` 既挡 dist/ 整夹也挡叫 dist 的档；
///    `*.v` 在任何深度都中）；带 `/` 的＝根相对全路径整颗匹配；
///  - 花括号/字符类⛔ 展开（词表外按字面量走——`{a,b}` 就是颗带花括号的怪名字，钉住：⛔ 静默当 VS Code 的
///    展开支，哪天要那一族先把这颗判据改写明）；大小写⛔ 敏感化＝不敏感（桌面壳 Windows-first，钉住＝两次跑同答）。
fn glob_to_regex(pat: &str, method: &str, key: &str) -> Result<(regex::Regex, bool), String> {
    let mut re = String::from("^");
    let mut chars = pat.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '*' => {
                if chars.peek() == Some(&'*') {
                    chars.next();
                    re.push_str(".*");
                } else {
                    re.push_str("[^/]*");
                }
            }
            '?' => re.push_str("[^/]"),
            _ => re.push_str(&regex::escape(&c.to_string())),
        }
    }
    re.push('$');
    let full_path = pat.contains('/');
    regex::RegexBuilder::new(&re)
        .case_insensitive(true)
        .build()
        .map(|r| (r, full_path))
        .map_err(|e| {
            errf(
                "BAD_ARGS",
                format!("{method} 的 {key} 模式「{pat}」编译失败：{e}"),
            )
        })
}

/// 一颗根相对路径过 include/exclude 判（全路径支与逐段支同一颗入口）。
fn glob_hit(globs: &[(regex::Regex, bool)], rel: &str) -> bool {
    globs.iter().any(|(re, full)| {
        if *full {
            re.is_match(rel)
        } else {
            rel.split('/').any(|seg| re.is_match(seg))
        }
    })
}

/// 走树后的过滤那一跳（include 空＝全收；exclude 恒赢——VS Code 同一条优先级）。
/// 过滤发生在**扫描前**（字节预算只算真读的档）；走树本身的 readdir 成本照付（裁断旗标诚实照旧——
/// 走树帽咬到的是「树没走完」，与过滤无关）。
fn apply_globs(
    files: Vec<String>,
    include: &[(regex::Regex, bool)],
    exclude: &[(regex::Regex, bool)],
) -> Vec<String> {
    files
        .into_iter()
        .filter(|rel| (include.is_empty() || glob_hit(include, rel)) && !glob_hit(exclude, rel))
        .collect()
}

/// 标量实参的类型名（拒单 why 里念"交来什么"——json_shape 是 protocol 私有助手，⛔ 为这臂改可见性，
/// 本地一颗三行版，判据口径同 `arg_str`：坏类型当场拒、⛔ 折成默认值）。
fn shape_name(v: &Value) -> &'static str {
    match v {
        Value::Null => "null",
        Value::Bool(_) => "布尔",
        Value::Number(_) => "数",
        Value::String(_) => "字符串",
        Value::Array(_) => "数组",
        Value::Object(_) => "对象",
    }
}

/// 可选布尔实参（缺席＝缺省；在场必须布尔——copyPath 的 `overwrite` 同判，⛔ 坏类型静默吞）。
fn arg_bool(args: &Value, key: &str, method: &str) -> Result<bool, String> {
    match args.get(key) {
        None => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(v) => Err(errf(
            "BAD_ARGS",
            format!("{method} 的 {key} 要布尔，交来{}", shape_name(v)),
        )),
    }
}

/// 编译查询 → 匹配器。字面量与正则**同一条腿**（字面量走 `regex::escape`）：
/// 一台线性时间引擎管两种模式，⛔ 另写一份手写扫描器＝两判据漂移的起手式。
/// 大小写：`case_insensitive(!case_sensitive)`（regex crate 的 Unicode 折叠，⛔ 手写 to_lowercase
/// 折字节——列号会跟着漂）。全词：`\b(?:…)\b` 包裹（JS 正则同款 \b 语义；命中两端非词字符时
/// 永不匹配——与 VS Code「全词」对 `->` 那类查询的行为一致，诚实的边角）。
fn build_matcher(
    query: &str,
    regex_on: bool,
    case_sensitive: bool,
    whole_word: bool,
) -> Result<regex::Regex, String> {
    build_matcher_for(
        "searchInProject",
        query,
        regex_on,
        case_sensitive,
        whole_word,
    )
}

/// build_matcher 带调用方名的那颗（replaceInProject 同吃——拒单里念错工具名＝两张脸）。
fn build_matcher_for(
    method: &str,
    query: &str,
    regex_on: bool,
    case_sensitive: bool,
    whole_word: bool,
) -> Result<regex::Regex, String> {
    let core = if regex_on {
        query.to_string()
    } else {
        regex::escape(query)
    };
    let pat = if whole_word {
        format!(r"\b(?:{core})\b")
    } else {
        core
    };
    regex::RegexBuilder::new(&pat)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| errf("BAD_REQUEST", format!("{method} 的模式编译失败：{e}")))
}

/// 走树收集候选文件（根相对名，'/' 分隔）。排序＝readdir 顺序不保证，确定性由这里给
/// （⛔ 同一工程两次搜索给出两种文件序）。帽咬下去＝`scan_capped`（继续走没有意义，直接收摊）。
fn walk_files(dir: &Path, prefix: &str, depth: u8, out: &mut Vec<String>, scan_capped: &mut bool) {
    if depth == 0 || out.len() >= SEARCH_SCAN_FILES_CAP {
        if out.len() >= SEARCH_SCAN_FILES_CAP {
            *scan_capped = true;
        }
        // 审查 P5：深度帽咬下去也要诚实——旧码 depth==0 直接 return，不设任何标志，
        // truncatedReason 推不出＝深树命中被静默丢、`truncated:false` 对用户谎称"搜完了"
        // （本档头明写的纪律：「⛔ 把"没搜完"演成"没有更多"」）。目录里还有射程内内容
        // （非排除目录／非点开头文件）才置旗；只含排除目录/点档的空走不算截断。
        else if let Ok(mut rd) = fs::read_dir(dir) {
            let has_in_scope = rd.any(|e| {
                let e = match e {
                    Ok(x) => x,
                    Err(_) => return false,
                };
                let name = e.file_name().to_string_lossy().to_string();
                match e.file_type() {
                    Ok(t) if t.is_dir() => !is_excluded_dir_name(&name),
                    Ok(t) if t.is_file() => !name.starts_with('.'),
                    _ => false,
                }
            });
            if has_in_scope {
                *scan_capped = true;
            }
        }
        return;
    }
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return, // 读不开的目录跳过（scan_in 同口径——权限洞⛔ 把整次搜索炸掉）
    };
    let mut entries: Vec<_> = rd.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        if out.len() >= SEARCH_SCAN_FILES_CAP {
            *scan_capped = true;
            return;
        }
        let name = e.file_name().to_string_lossy().to_string();
        let ty = match e.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        let rel = format!("{prefix}{name}");
        if ty.is_dir() {
            if !is_excluded_dir_name(&name) {
                walk_files(
                    &e.path(),
                    &format!("{prefix}{name}/"),
                    depth - 1,
                    out,
                    scan_capped,
                );
            }
        } else if ty.is_file() {
            // 点开头文件不进射程（ripgrep 缺省口径；`.verilogviz.json` 那族配置档要搜，
            // 点名走编辑器——搜索面⛔ 把 `.env` 那类档的正文灌进回包）。
            if !name.starts_with('.') {
                out.push(rel);
            }
        }
    }
}

/// 搜一颗文件：交回 `(文件行, 新增命中数)`；None＝跳读（超帽/二进制/读不动）。
/// `bytes_charged` 累计本趟已读字节（预算主人由调用方持——单颗文件只上报实读数）。
fn scan_one_file(
    root: &Path,
    rel: &str,
    re: &regex::Regex,
    match_cap_left: usize,
    bytes_charged: &mut u64,
) -> Option<(Vec<Value>, usize)> {
    let path = root.join(rel);
    let meta = fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > SEARCH_FILE_BYTES_CAP {
        return None;
    }
    let bytes = fs::read(&path).ok()?;
    *bytes_charged += bytes.len() as u64;
    // 二进制探针：前 8KB 见 NUL＝不当文本读（read_any_text 同判据）。
    if bytes[..bytes.len().min(8192)].contains(&0) {
        return None;
    }
    let content = String::from_utf8_lossy(&bytes);
    let mut hits: Vec<Value> = Vec::new();
    let mut used = 0usize;
    for (idx, line) in content.lines().enumerate() {
        if used >= match_cap_left {
            break;
        }
        let mut in_line = 0usize;
        for m in re.find_iter(line) {
            if in_line >= SEARCH_LINE_MATCHES_CAP || used >= match_cap_left {
                break;
            }
            in_line += 1;
            used += 1;
            // 列＝1 起的**字符**列（⛔ 字节列——CJK 正文里字节列会把高亮指歪；JS 侧 UTF-16 与
            // Rust char 在非 BMP 有半格差，Verilog 正文里可忽略，注释钉住这个已知边界）。
            let col = line[..m.start()].chars().count() + 1;
            let len = m.as_str().chars().count();
            let (text, text_truncated) = if line.chars().count() > SEARCH_LINE_CHARS_CAP {
                (
                    line.chars().take(SEARCH_LINE_CHARS_CAP).collect::<String>(),
                    true,
                )
            } else {
                (line.to_string(), false)
            };
            hits.push(json!({ "line": idx + 1, "col": col, "len": len, "text": text, "textTruncated": text_truncated }));
        }
    }
    if hits.is_empty() {
        return None;
    }
    Some((hits, used))
}

/// `searchInProject` 实装：工程根内全文搜索（deskLocal——只长在桌面臂，名册见 tauriMirror 的 DESK_LOCAL_RPC）。
/// 实参：`query`（必填字符串）、`caseSensitive`／`regex`／`wholeWord`（可选布尔，缺省 false）。
/// 回包：`{ results: [{ file, hits: [{ line, col, len, text, textTruncated }] }], matchCount, truncated, truncatedReason, scannedFiles }`。
/// `truncatedReason`＝"match"|"file"|"scan"|"bytes"|null——哪颗帽咬下去点名哪颗（⛔ 只回一颗布尔把四种没搜完折成一种）。
pub fn search_at(root: &Path, args: &Value) -> Result<Value, String> {
    const METHOD: &str = "searchInProject";
    let query = match args.get("query") {
        None => {
            return Err(errf(
                "BAD_ARGS",
                format!(
                "{METHOD} 缺 query（真要搜空串也没有正当用途——空查询⛔ 命中一切，前端该自己拦）"
            ),
            ))
        }
        Some(Value::String(s)) => s.clone(),
        Some(v) => {
            return Err(errf(
                "BAD_ARGS",
                format!("{METHOD} 的 query 要字符串，交来{}", shape_name(v)),
            ))
        }
    };
    if query.is_empty() {
        return Err(errf("BAD_ARGS", format!("{METHOD} 的 query 是空串（空查询命中一切＝把整仓灌回通道）；要清单走 childrenOf／listSources")));
    }
    if query.chars().count() > SEARCH_QUERY_MAX_CHARS {
        return Err(errf("BAD_ARGS", format!("{METHOD} 的 query 超过 {SEARCH_QUERY_MAX_CHARS} 字符（查询长度帽——自动机规模随模式增长，防灾纪律入口这道）")));
    }
    let case_sensitive = arg_bool(args, "caseSensitive", METHOD)?;
    let regex_on = arg_bool(args, "regex", METHOD)?;
    let whole_word = arg_bool(args, "wholeWord", METHOD)?;
    let include = arg_globs(args, "include", METHOD)?;
    let exclude = arg_globs(args, "exclude", METHOD)?;
    let re = build_matcher(&query, regex_on, case_sensitive, whole_word)?;

    let mut files: Vec<String> = Vec::new();
    let mut scan_capped = false;
    walk_files(root, "", SEARCH_DEPTH, &mut files, &mut scan_capped);
    files.sort();
    let files = apply_globs(files, &include, &exclude);

    let mut results: Vec<Value> = Vec::new();
    let mut total_hits = 0usize;
    let mut scanned = 0usize;
    let mut bytes_charged = 0u64;
    let mut reason: Option<&'static str> = None;
    for rel in &files {
        if total_hits >= SEARCH_MATCH_CAP {
            reason = Some("match");
            break;
        }
        if bytes_charged >= SEARCH_SCAN_BYTES_CAP {
            reason = Some("bytes");
            break;
        }
        scanned += 1;
        if let Some((hits, used)) = scan_one_file(
            root,
            rel,
            &re,
            SEARCH_MATCH_CAP - total_hits,
            &mut bytes_charged,
        ) {
            if results.len() >= SEARCH_FILE_CAP {
                reason = Some("file");
                break;
            }
            total_hits += used;
            results.push(json!({ "file": rel, "hits": hits }));
        }
    }
    if reason.is_none() && scan_capped {
        reason = Some("scan");
    }
    if reason.is_none() && total_hits >= SEARCH_MATCH_CAP {
        reason = Some("match");
    }
    Ok(json!({
        "results": results,
        "matchCount": total_hits,
        "truncated": reason.is_some(),
        "truncatedReason": reason,
        "scannedFiles": scanned,
    }))
}

// ────────────────────────────── P5-5：替换（replaceInProject） ──────────────────────────────
// 为什么替换也住宿主：与搜索同一趟走树＋同一套帽（⛔ 前端逐档读写＝整仓两过通道）。写纪律＝
// 逐档 `write_with_snapshot`（快照网在册——写错了能退回上一版）；确认 UX 归前端（这族 deskLocal
// 的用户面-RPC 一向如此：按钮那一击就是人）。

/// JS `String.replace` 的 `$` 展开（regex 模式专属；字面量模式的替换串逐字落——VS Code 同判）。
/// 词表：`$$`＝一颗 `$`；`$&`＝整颗命中；`$1..$99`＝捕获组（两位优先：组数够才两位、否则回落一位，
/// 都不在词表＝原样留 `$n` 字面）。⚠ 在册外：`$`` 与 `$'`（JS 的前后文两支）——模式串里出现就照字面落
/// （⛔ 展开成「半个文件」——要那一族先把这句改写明）。
fn expand_js_replacement(template: &str, caps: &regex::Captures) -> String {
    let groups = caps.len() - 1;
    let mut out = String::new();
    let mut it = template.chars().peekable();
    while let Some(c) = it.next() {
        if c != '$' {
            out.push(c);
            continue;
        }
        match it.next() {
            None => out.push('$'),
            Some('$') => out.push('$'),
            Some('&') => out.push_str(caps.get(0).map(|m| m.as_str()).unwrap_or("")),
            Some(d) if d.is_ascii_digit() => {
                let first = d.to_digit(10).unwrap() as usize;
                let two = it
                    .peek()
                    .and_then(|c| c.to_digit(10))
                    .map(|d2| first * 10 + d2 as usize);
                let pick = match two {
                    Some(t) if t >= 1 && t <= groups => {
                        it.next();
                        Some(t)
                    } // 两位词表内＝吃两位
                    _ => Some(first), // 否则回落一位
                };
                match pick {
                    Some(g) if g <= groups => {
                        out.push_str(caps.get(g).map(|m| m.as_str()).unwrap_or(""))
                    } // 组没参与＝空串（JS 同款）
                    _ => {
                        out.push('$');
                        out.push(d);
                    }
                }
            }
            Some(other) => {
                out.push('$');
                out.push(other);
            }
        }
    }
    out
}

/// 替换一颗文件：交回替换处数（0＝没动盘）。读帽/二进制探针/UTF-8 往返闸与搜索同一套；行 terminator
/// 原样保留（`split_inclusive` 拆 `体+止`，匹配只吃体——CRLF 档⛔ 被改成 LF）。
/// 返回 Ok(None)＝跳读（超帽/二进制/读不动/非 UTF-8，与搜索同族沉默）／Ok(Some(n))；写炸＝Err——
/// R521（G1）起调用方⛔ 整单上抛：折进 Ok 信封（truncatedReason:"error"＋failedFile＋batchId 照递，
/// 已换的档要退得回——「部分成功对用户不可撤销」是这刀要摘的病）。
/// R501（wb37 §1 修法 2）：首颗改动档那拍起撤销批（`undo_batch`：起批清旧包＝一层台账），
/// 写前**字节**先原子进包（`.vv/undo-batch/<id>/<rel>`——⛔ 受快照 KEEP 剪枝，大批的撤销射程）；
/// 包写不成 ⇒ 这一档没动盘（⛔ 「已写的几档可退」罩不住包外那颗）。
/// R522（22 号档 G3）：起批＝`begin_undo_batch` 进临界区（线程闸＋OS 锁——同进程双枪/两具
/// 桌面壳同工程都不再「B 清 A 的在飞批」）；守卫随批柄走＝「起批→写包→换正文」整段互斥。
fn replace_in_file(
    root: &Path,
    rel: &str,
    re: &regex::Regex,
    replacement: &str,
    regex_on: bool,
    undo_batch: &mut Option<crate::snapshots::UndoBatch>,
) -> Result<Option<usize>, String> {
    let path = root.join(rel);
    let Ok(meta) = fs::metadata(&path) else {
        return Ok(None);
    };
    if !meta.is_file() || meta.len() > SEARCH_FILE_BYTES_CAP {
        return Ok(None);
    }
    let Ok(bytes) = fs::read(&path) else {
        return Ok(None);
    };
    if bytes[..bytes.len().min(8192)].contains(&0) {
        return Ok(None);
    }
    // R521（G2·数据完整性）：⛔ lossy 写回。二进制探针只查前 8KB 的 NUL——Latin-1/GBK 老编码
    // 的 .v（高位字节、无 NUL）照样进替换，旧形 `from_utf8_lossy` 一旦有命中＝整档按 lossy
    // 重编码落盘：与查询无关的每一段无效字节都被持久化成 U+FFFD（变音/中文全毁）。写面家族
    // 其余写手（protocol.rs write_text_at）都有「UTF-8 往返」闸，这颗批量写手补上：严格解码，
    // 失败＝Ok(None) 跳读（与超帽/二进制/读不动同桶——「读不动它」说同一句话；VS Code 替换
    // 保字节同判）。
    let Ok(content) = std::str::from_utf8(&bytes) else {
        return Ok(None);
    };
    let mut out = String::with_capacity(content.len());
    let mut count = 0usize;
    for piece in content.split_inclusive('\n') {
        // 体/止拆开：匹配只打 body（行终止符永不在匹配射程——搜索那侧同口径），写回时原样接上
        let body = piece
            .strip_suffix('\n')
            .map(|b| b.strip_suffix('\r').unwrap_or(b))
            .unwrap_or(piece);
        let term = &piece[body.len()..]; // strip 的切点恒在 \r/\n 边界（ASCII）⇒ 切片不撞字符界
        let mut last = 0usize;
        let mut replaced = String::new();
        for caps in re.captures_iter(body) {
            let m = caps.get(0).unwrap();
            replaced.push_str(&body[last..m.start()]);
            if regex_on {
                replaced.push_str(&expand_js_replacement(replacement, &caps));
            } else {
                replaced.push_str(replacement); // 字面量档：$ 逐字落（⛔ 展开），VS Code 同判
            }
            last = m.end();
            count += 1;
        }
        replaced.push_str(&body[last..]);
        out.push_str(&replaced);
        out.push_str(term);
    }
    if count == 0 {
        return Ok(Some(0));
    }
    if undo_batch.is_none() {
        // R522（G3）：Err＝起批失败（锁/盘炸）——这一枪没写盘，照 G1 信封上折（⛔ 整单吞）。
        *undo_batch = Some(
            crate::snapshots::begin_undo_batch(root)
                .map_err(|e| format!("{rel}：起撤销批失败（这一枪没写盘）：{e}"))?,
        );
    }
    crate::snapshots::write_undo_bundle(root, undo_batch.as_ref().unwrap().id, rel, &bytes)
        .map_err(|e| format!("{rel}：写撤销包失败（这一枪没写盘）：{e}"))?;
    // 84-1：替换后预期指纹先进槽——撤销盖回前据此对账；指纹写不成＝这一档不动盘。
    let batch_id = undo_batch.as_ref().unwrap().id;
    crate::snapshots::write_undo_batch_expect(root, batch_id, rel, out.as_bytes())
        .map_err(|e| format!("{rel}：写撤销对账指纹失败（这一枪没写盘）：{e}"))?;
    if let Err(e) = crate::snapshots::write_with_snapshot(root, &path, out.as_bytes()) {
        // 正文没换成：预期指纹不兑现（删不掉也无害——撤销侧「当前==写前」幂等分支先接住）。
        crate::snapshots::remove_undo_batch_expect(root, batch_id, rel);
        return Err(format!("{rel}：写盘失败（已写的几档在快照网里可退）：{e}"));
    }
    Ok(Some(count))
}

/// `replaceInProject` 实装（deskLocal，与 searchInProject 同一趟走树同一套帽）。
/// 实参：`query`／`replacement`（必填字符串——replacement 空串＝删除命中，是合法语义）、
/// `caseSensitive`／`regex`／`wholeWord`（可选布尔）、`include`／`exclude`（glob 数组，判据同上）。
/// 回包：`{ filesChanged, replacements, files: [{file, count}]（展示列帽 200，`filesTruncated` 分家说真话）,
/// truncated, truncatedReason, scannedFiles, batchId, failedFile, failedReason }`——truncatedReason
/// 在搜索那四颗上加 `"replace"`（总处数帽）与 `"error"`（R521·G1：替换半途单档写炸——见下）；
/// `batchId`＝撤销批的号（R501：有改动 ⇒ >0，前端拿它打 `undoReplaceBatch`；零改动 ⇒ 0）。
/// R521（G1·原子性/撤销包）：单档写炸（写撤销包/写盘失败——档被独占、盘满）⛔ 整单 Err 上抛：
/// 已换的 N-1 档真被换了、写前字节躺在包里、批次号死在局部变量里——前端只拿到错误串，撤销钮
/// 永远出不来。折进 Ok 信封：`truncatedReason:"error"`＋`failedFile`/`failedReason` 点名，
/// `batchId` 照递（包与号都在，只差说出口）。
/// ⚠ 截断语义的诚实版：truncated 的「没跑完」指**动作没跑完**（帽咬在替换半路上＝已换的是真换了，
/// 撤销包里有它们的写前正文可退）；`filesTruncated` 只是展示列折头（⛔ 波及撤销射程）。
pub fn replace_at(root: &Path, args: &Value) -> Result<Value, String> {
    const METHOD: &str = "replaceInProject";
    let query = match args.get("query") {
        None => return Err(errf("BAD_ARGS", format!("{METHOD} 缺 query"))),
        Some(Value::String(s)) => s.clone(),
        Some(v) => {
            return Err(errf(
                "BAD_ARGS",
                format!("{METHOD} 的 query 要字符串，交来{}", shape_name(v)),
            ))
        }
    };
    if query.is_empty() {
        return Err(errf(
            "BAD_ARGS",
            format!(
                "{METHOD} 的 query 是空串（空查询命中一切＝全仓插一遍替换串——⛔ 替用户写这种灾难）"
            ),
        ));
    }
    if query.chars().count() > SEARCH_QUERY_MAX_CHARS {
        return Err(errf(
            "BAD_ARGS",
            format!("{METHOD} 的 query 超过 {SEARCH_QUERY_MAX_CHARS} 字符"),
        ));
    }
    let replacement = match args.get("replacement") {
        None => {
            return Err(errf(
                "BAD_ARGS",
                format!("{METHOD} 缺 replacement（要删命中就显式交空串——缺省替你决定才是事故）"),
            ))
        }
        Some(Value::String(s)) => s.clone(),
        Some(v) => {
            return Err(errf(
                "BAD_ARGS",
                format!("{METHOD} 的 replacement 要字符串，交来{}", shape_name(v)),
            ))
        }
    };
    if replacement.chars().count() > SEARCH_QUERY_MAX_CHARS {
        return Err(errf(
            "BAD_ARGS",
            format!("{METHOD} 的 replacement 超过 {SEARCH_QUERY_MAX_CHARS} 字符"),
        ));
    }
    let case_sensitive = arg_bool(args, "caseSensitive", METHOD)?;
    let regex_on = arg_bool(args, "regex", METHOD)?;
    let whole_word = arg_bool(args, "wholeWord", METHOD)?;
    let include = arg_globs(args, "include", METHOD)?;
    let exclude = arg_globs(args, "exclude", METHOD)?;
    // regex 模式的 `$` 展开走 expand_js_replacement（JS String.replace 同词表；字面量模式逐字落）。
    let re = build_matcher_for(METHOD, &query, regex_on, case_sensitive, whole_word)?;

    let mut files: Vec<String> = Vec::new();
    let mut scan_capped = false;
    walk_files(root, "", SEARCH_DEPTH, &mut files, &mut scan_capped);
    files.sort();
    let files = apply_globs(files, &include, &exclude);

    let mut changed_files: Vec<Value> = Vec::new();
    let mut files_changed = 0usize;
    let mut replacements = 0usize;
    let mut scanned = 0usize;
    let mut bytes_charged = 0u64;
    let mut reason: Option<&'static str> = None;
    // R501：撤销批的柄——首颗改动档那拍才起（起批＝清旧包；零改动批⛔ 动别人的撤销台账）。
    // R522（G3）：柄上带守卫＝「起批→写包→换正文」整段临界区，批的生死不再让并发枪插队。
    let mut undo_batch: Option<crate::snapshots::UndoBatch> = None;
    // R521（G1）：单档写炸的点名（truncatedReason=="error" 时在场；其余恒 null）。
    let mut failed_file: Option<String> = None;
    let mut failed_reason: Option<String> = None;
    for rel in &files {
        if bytes_charged >= SEARCH_SCAN_BYTES_CAP {
            reason = Some("bytes");
            break;
        }
        scanned += 1;
        // 字节预算先记账（replace_in_file 内部读盘——颗数与搜索同尺：读多少报多少）
        if let Ok(meta) = fs::metadata(root.join(rel)) {
            if meta.is_file() {
                bytes_charged += meta.len().min(SEARCH_FILE_BYTES_CAP);
            }
        }
        // R521（G1）：写炸＝⛔ `?` 整单上抛（batchId 死在半路）——折进信封，break 让回包把话说全。
        match replace_in_file(root, rel, &re, &replacement, regex_on, &mut undo_batch) {
            Err(e) => {
                failed_file = Some(rel.clone());
                failed_reason = Some(e);
                reason = Some("error");
                break;
            }
            Ok(None) => {}
            Ok(Some(0)) => {}
            Ok(Some(n)) => {
                files_changed += 1;
                replacements += n;
                changed_files.push(json!({ "file": rel, "count": n }));
                if replacements >= REPLACE_MATCH_CAP {
                    reason = Some("replace");
                    break;
                }
            }
        }
    }
    if reason.is_none() && scan_capped {
        reason = Some("scan");
    }
    const FILES_LIST_CAP: usize = 200;
    let files_truncated = changed_files.len() > FILES_LIST_CAP;
    if files_truncated {
        changed_files.truncate(FILES_LIST_CAP);
    }
    Ok(json!({
        "filesChanged": files_changed,
        "replacements": replacements,
        "files": changed_files,
        "filesTruncated": files_truncated,
        "truncated": reason.is_some(),
        "truncatedReason": reason,
        "scannedFiles": scanned,
        "batchId": undo_batch.as_ref().map(|b| b.id).unwrap_or(0),
        "failedFile": failed_file,
        "failedReason": failed_reason,
    }))
}

/// `undoReplaceBatch` 实装（deskLocal，R501／wb37 §1 修法 2）：全换的宿主侧撤销——把最近
/// 一批逐档盖回**写前**正文（`replace_at` 起批时逐档存进 `.vv/undo-batch/<id>/<rel>`——
/// 字节原样、⛔ 受快照 KEEP 剪枝； KEEP=20 的大批连「快照网里有上一版」都是空话，见
/// snapshots.rs 那段现读修正）。实参 `batchId`＝replaceInProject 回包那颗：对不上＝新批
/// 顶掉／已撤销过／零改动批——照实 NOT_FOUND（⛔ 拿「最近一批」顶名退）。盖回这枪自己
/// 走快照网＝「撤销错了」还能再退（⛔ 第二条撤销通道）。回包
/// `{ restored, failed: [{file, reason}] }`：`failed` 非空 ⇒ 包留着可重试（重试＝再打同一颗
/// batchId，盖回过的档再盖一遍幂等）；全清 ⇒ 包出账（整棵收走）。
/// R522（22 号档 G3）：整段进撤销批临界区——在飞的起批（`replace_at`）⛔ 在「读包→盖回→
/// 出账」中途清树（撤到一半包没了＝回执说可重试、重试 NOT_FOUND 的撕裂撤销）。
/// R522（22 号档 G4）：包＝**半信半疑**的输入——「包是我们自己写的」与「盖回的字节过尺寸
/// 自验」各信一半：包可能被手改/损坏 ⇒ 每颗 rel 过 `api_rel`（词法：`..`／绝对／盘符／
/// 混写段——M-G4a 的靶）＋`refuse_link_escape`（真路径：rel 走根内 junction/symlink 真落
/// 点在工程外——M-G4b 的靶）双闸，拦下的照实进 failed 点名（与尺寸自验同信任级——同包
/// 合法档照回，⛔ 一颗坏档整单拒）。
pub fn undo_replace_batch(root: &Path, args: &Value) -> Result<Value, String> {
    const METHOD: &str = "undoReplaceBatch";
    let id = match args.get("batchId") {
        None | Some(Value::Null) => {
            return Err(errf(
                "BAD_ARGS",
                format!("{METHOD} 缺实参 batchId（要撤销哪一批——replaceInProject 回包那颗）"),
            ))
        }
        Some(v) => match v.as_u64() {
            Some(n) => n,
            None => {
                return Err(errf(
                    "BAD_ARGS",
                    format!(
                        "{METHOD} 的 batchId 要数字（replaceInProject 回包那颗），交来{}",
                        shape_name(v)
                    ),
                ))
            }
        },
    };
    if id == 0 {
        return Err(errf(
            "BAD_ARGS",
            format!("{METHOD} 的 batchId 是 0（那批零改动——没有可撤销的东西）"),
        ));
    }
    // R522（G3）：进撤销批临界区（线程闸＋OS 锁——见 snapshots.rs `lock_undo_batch`）。锁开
    // 不成＝照实拒（⛔ 无锁裸撤：与在飞起批赛跑撕的是账）。
    let _undo_lock = crate::snapshots::lock_undo_batch(root).map_err(|e| {
        errf(
            "IO_ERROR",
            format!("{METHOD} 没退：撤销批的临界区进不去（锁/盘炸）：{e}"),
        )
    })?;
    let bundle = crate::snapshots::undo_bundle_dir(root, id);
    if !bundle.is_dir() {
        return Err(errf("NOT_FOUND", format!("{METHOD} 没退：第 {id} 批的撤销包不在（只留最近一批——新批顶了它、已撤销过，或那批零改动）")));
    }
    // 包内清单（递归收 rel、排序＝盖回次序确定）。包是我们自己写的（rel 来自 walk_files 的
    // 工程内路径），⛔ 再当不可信输入重验——但包可能被手改/损坏：读不动/超帽的那颗照实进 failed。
    let mut rels: Vec<String> = Vec::new();
    collect_bundle_rels(&bundle, &bundle, &mut rels);
    rels.sort();
    let mut restored = 0usize;
    let mut failed: Vec<Value> = Vec::new();
    let mut stale: Vec<Value> = Vec::new();
    for rel in rels {
        let src = bundle.join(&rel);
        let target = root.join(&rel);
        // R522（G4·词法）：`..`／绝对／盘符／混写段——被手改的包里混进的路径当场点名。
        // R522（G4·真路径）：rel 走根内 junction/symlink 真落点在工程外＝盖回写出工程
        // （alias_gate=true：写面同款保守边）。两闸各拦各的脸，⛔ 互相顶替。
        if let Err(e) = crate::protocol::api_rel(&rel)
            .map_err(|e| format!("撤销包里的 {rel} 可疑：{e}"))
            .and_then(|_| {
                crate::protocol::refuse_link_escape(root, &target, "撤销盖回", "盖", true)
                    .map_err(|e| format!("撤销包里的 {rel} 可疑：{e}"))
            })
        {
            failed.push(json!({ "file": rel, "reason": e }));
            continue;
        }
        let before = match fs::metadata(&src) {
            Ok(m) if m.len() > SEARCH_FILE_BYTES_CAP => {
                failed.push(json!({ "file": rel, "reason": format!("撤销包里的 {rel} 有 {} 字节，超过单档帽 {SEARCH_FILE_BYTES_CAP}（包损坏？）", m.len()) }));
                continue;
            }
            Ok(_) => {
                match fs::read(&src) {
                    Ok(b) => b,
                    Err(e) => {
                        failed.push(json!({ "file": rel, "reason": format!("读撤销包里的 {rel} 失败：{e}") }));
                        continue;
                    }
                }
            }
            Err(e) => {
                failed.push(
                    json!({ "file": rel, "reason": format!("读撤销包里的 {rel} 失败：{e}") }),
                );
                continue;
            }
        };
        // 84-1：盖回前现读当前盘文，跟「替换后预期」对账。当前已等于写前正文＝这一档
        // 本来就是幂等重盖（含半途写炸没换成的档），放行；其余不符一律拒绝覆盖。
        let current = match fs::read(&target) {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                stale.push(json!({ "file": rel, "reason": format!("{rel} 在替换后已被删除或改名——未盖回（可从「上一版」找回）") }));
                continue;
            }
            Err(e) => {
                failed.push(json!({ "file": rel, "reason": format!("{rel}：读当前内容失败（未盖回）：{e}") }));
                continue;
            }
        };
        if current != before {
            match crate::snapshots::undo_batch_expect_matches(root, id, &rel, &current) {
                Ok(Some(true)) => {}
                Ok(Some(false)) => {
                    stale.push(json!({ "file": rel, "reason": format!("{rel} 在替换后又被改过（当前内容与替换结果不符）——未盖回（可从「上一版」找回）") }));
                    continue;
                }
                Ok(None) => {
                    stale.push(json!({ "file": rel, "reason": format!("{rel} 的撤销包缺少替换后指纹（旧批次/半截包）——未盖回（可从「上一版」找回）") }));
                    continue;
                }
                Err(e) => {
                    failed.push(json!({ "file": rel, "reason": format!("{rel}：读撤销对账指纹失败（未盖回）：{e}") }));
                    continue;
                }
            }
        }
        if let Err(e) = crate::snapshots::write_with_snapshot(root, &target, &before) {
            failed.push(
                json!({ "file": rel, "reason": format!("{rel}：盖回失败（这一枪没动盘）：{e}") }),
            );
            continue;
        }
        restored += 1;
    }
    if failed.is_empty() {
        // 出账：整棵收走（「已撤销」的当场下落）。收不走只出声——内容已盖回，包留着无害，
        // 下次起批会清（⛔ 把撤销成功说成失败）。stale 档也随批出账：同一批重试不会变，
        // 提示已经点名「从上一版找回」。
        if let Err(e) = fs::remove_dir_all(crate::snapshots::undo_batches_root(root)) {
            eprintln!("[vv-host] 撤销包出账失败（内容已盖回——包留着，下次起批会清）: {e}");
        }
    }
    Ok(json!({ "restored": restored, "failed": failed, "stale": stale }))
}

/// 撤销包内递归收 rel（包根相对路径，`/` 分隔——与 write_undo_bundle 的 rel 同口径）。
fn collect_bundle_rels(base: &Path, dir: &Path, out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_bundle_rels(base, &path, out);
        } else if let Ok(rel) = path.strip_prefix(base) {
            out.push(rel.to_string_lossy().replace('\\', "/"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("vv-search-{}-{}", tag, crate::audit::trace_id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("temp root");
        dir
    }
    fn put(root: &Path, rel: &str, content: &[u8]) {
        let p = root.join(rel);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).expect("mkdir parent");
        }
        fs::write(&p, content).expect("write");
    }
    fn q(query: &str, extra: Value) -> Value {
        let mut m = serde_json::Map::new();
        m.insert("query".into(), json!(query));
        if let Value::Object(o) = extra {
            for (k, v) in o {
                m.insert(k, v);
            }
        }
        Value::Object(m)
    }
    /// 从回包里取某档的命中（测试读侧的小工具）。
    fn file_hits(r: &Value, file: &str) -> Vec<(usize, usize, usize)> {
        r["results"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["file"] == json!(file))
            .map(|f| {
                f["hits"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|h| {
                        (
                            h["line"].as_u64().unwrap() as usize,
                            h["col"].as_u64().unwrap() as usize,
                            h["len"].as_u64().unwrap() as usize,
                        )
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    #[test]
    fn case_insensitive_by_default_sensitive_on_flag() {
        let root = temp_root("case");
        put(&root, "top.v", b"wire WIRE wire;\n");
        let r = search_at(&root, &q("wire", json!({}))).unwrap();
        // 缺省不敏感：一行三处（WIRE 也算）。
        assert_eq!(file_hits(&r, "top.v").len(), 3, "缺省大小写不敏感");
        let r2 = search_at(&root, &q("wire", json!({ "caseSensitive": true }))).unwrap();
        assert_eq!(file_hits(&r2, "top.v").len(), 2, "敏感档只认小写两处");
        // 列号逐颗对上（1 起）：第 1 列与第 11 列（`WIRE` 后那颗）。
        assert_eq!(file_hits(&r2, "top.v"), vec![(1, 1, 4), (1, 11, 4)]);
        let _ = fs::remove_dir_all(&root);
    }

    /// P5-5：include/exclude 过滤——逐段名规则（`*.v` 任意深度／`dist` 连夹带档）＋exclude 恒赢＋
    /// 大小写不敏感（钉住）＋坏实参三脸（非数组/非串元素/巨串）当场 BAD_ARGS。
    #[test]
    fn include_exclude_globs_filter_the_walk() {
        let root = temp_root("globs");
        put(&root, "src/top.v", b"wire hit;\n");
        put(&root, "src/sub/deep.v", b"wire hit;\n");
        put(&root, "src/top.djs", b"hit\n");
        put(&root, "dist/out.v", b"wire hit\n");
        put(&root, "docs/note.md", b"hit\n");
        // include 收窄：`*.v` 逐段名（任意深度中）⇒ 两颗 .v 进，.djs/.md ⛔
        let r = search_at(&root, &q("hit", json!({ "include": ["*.v"] }))).unwrap();
        let files: Vec<&str> = r["results"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["file"].as_str().unwrap())
            .collect();
        assert_eq!(
            files,
            vec!["src/sub/deep.v", "src/top.v"],
            "include 只收 .v（排序后）: {files:?}"
        );
        // exclude 恒赢：include 与 exclude 同中一颗 ⇒ 出
        let r2 = search_at(
            &root,
            &q(
                "hit",
                json!({ "include": ["*.v"], "exclude": ["src/sub/**"] }),
            ),
        )
        .unwrap();
        let files2: Vec<&str> = r2["results"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["file"].as_str().unwrap())
            .collect();
        assert_eq!(
            files2,
            vec!["src/top.v"],
            "exclude 恒赢（带 / ＝全路径支）: {files2:?}"
        );
        // 逐段名目录支：`dist` 把 dist/ 整夹挡掉
        let r3 = search_at(&root, &q("hit", json!({ "exclude": ["dist"] }))).unwrap();
        assert!(
            r3["results"]
                .as_array()
                .unwrap()
                .iter()
                .all(|f| f["file"] != json!("dist/out.v")),
            "逐段名模式连夹挡"
        );
        // 大小写不敏感钉住：`*.V` 也中 .v
        let r4 = search_at(&root, &q("hit", json!({ "include": ["*.V"] }))).unwrap();
        assert_eq!(
            r4["results"].as_array().unwrap().len(),
            2,
            "glob 大小写不敏感（Windows-first 口径钉住）"
        );
        // 坏实参三脸
        for bad in [
            json!({ "include": ["*.v", 42] }),
            json!({ "include": "v" }),
            json!({ "exclude": [""] }),
        ] {
            let e = search_at(&root, &q("hit", bad)).unwrap_err();
            assert!(e.contains("BAD_ARGS"), "{e}");
        }
        let _ = fs::remove_dir_all(&root);
    }

    /// P5-5：替换——字面量逐字（$ ⛔ 展开）、regex 的 $ 词表（$$／$&／$1／两位优先回落）、CRLF 保留、
    /// 快照网真留版（网里读得到旧内容）、空匹配 ⛔ 死循环、帽咬 truncatedReason:"replace"。
    #[test]
    fn replace_writes_through_the_net_with_js_dollar_semantics() {
        let root = temp_root("replace");
        put(&root, "a.v", b"wire foo = foo;\r\nwire bar;\r\n");
        put(&root, "b.v", b"foo foo\n");
        // ① 字面量档：替换串里的 `$1` 逐字落（⛔ 展开）
        let r = replace_at(&root, &q("foo", json!({ "replacement": "x$1" }))).unwrap();
        assert_eq!(r["replacements"], json!(4));
        assert_eq!(
            std::fs::read_to_string(root.join("a.v")).unwrap(),
            "wire x$1 = x$1;\r\nwire bar;\r\n",
            "字面量档 $ 逐字＋CRLF 原样保留"
        );
        // ② regex 档：$ 词表（$$ & $1 两位回落）
        let r2 = replace_at(
            &root,
            &q(
                "(w)(ire)",
                json!({ "regex": true, "replacement": "$2$1_$$_$&_$9" }),
            ),
        )
        .unwrap();
        assert!(r2["replacements"].as_u64().unwrap() >= 2, "{r2}");
        let txt = std::fs::read_to_string(root.join("a.v")).unwrap();
        assert!(txt.contains("irew_$_wire_"), "词表展开错：{txt}");
        assert!(
            txt.contains("$9"),
            "词表外的 $9 原样留（⛔ 展开成空串骗人说换了）"
        );
        // ③ 快照网：a.v 在 .vv/snapshots 留了旧版（网的行为本体在 snapshots 那族格；这里只钉「有」）
        let idx = root.join(".vv/snapshots/index.jsonl");
        assert!(idx.exists(), "替换没走网（index.jsonl 不在）");
        let idx_text = std::fs::read_to_string(&idx).unwrap();
        assert!(idx_text.contains("a.v"), "网里没有 a.v 的行");
        // ④ 空匹配 ⛔ 死循环：`a*` 在「bb」上一处插一颗
        put(&root, "c.v", b"bb\n");
        let r4 = replace_at(
            &root,
            &q("a*", json!({ "regex": true, "replacement": "X" })),
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("c.v")).unwrap(),
            "XbXbX\n",
            "空匹配的插入位（regex 引擎的 find_iter 语义）"
        );
        assert!(r4["replacements"].as_u64().unwrap() >= 3);
        // ⑤ 帽：REPLACE_MATCH_CAP 之上 ⇒ truncatedReason:"replace"（构造 10_001 处）
        let big = "z\n".repeat(10_002);
        put(&root, "big.v", big.as_bytes());
        let r5 = replace_at(&root, &q("z", json!({ "replacement": "y" }))).unwrap();
        assert_eq!(
            r5["truncatedReason"],
            json!("replace"),
            "总处数帽要念自己的名字：{r5}"
        );
        assert_eq!(r5["truncated"], json!(true));
        // ⑥ replacement 缺席＝BAD_ARGS（空串合法＝删除；缺席才是忘给）
        assert!(replace_at(&root, &q("z", json!({})))
            .unwrap_err()
            .contains("BAD_ARGS"));
        let _ = fs::remove_dir_all(&root);
    }

    /// P5-5：include/exclude 对替换同闸（同一颗 apply_globs）——只换射程内的。
    #[test]
    fn replace_respects_the_same_globs() {
        let root = temp_root("replaceglobs");
        put(&root, "src/a.v", b"foo\n");
        put(&root, "gen/b.v", b"foo\n");
        let r = replace_at(
            &root,
            &q("foo", json!({ "replacement": "bar", "exclude": ["gen"] })),
        )
        .unwrap();
        assert_eq!(r["filesChanged"], json!(1));
        assert_eq!(
            std::fs::read_to_string(root.join("src/a.v")).unwrap(),
            "bar\n"
        );
        assert_eq!(
            std::fs::read_to_string(root.join("gen/b.v")).unwrap(),
            "foo\n",
            "exclude 的档一颗字节没动"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501（wb37 §1 修法 2）：全换的宿主侧撤销——回包起批号（batchId）。红步先行：
    /// 有改动文件在场 ⇒ 回包必须带撤销批的号（前端拿它打 undoReplaceBatch）；
    /// 零改动 ⇒ 0（撤销台账上没有它——「替了 0 处」不值得一颗撤销钮）。
    #[test]
    fn replace_receipt_carries_the_undo_batch_id() {
        let root = temp_root("undoid");
        put(&root, "a.v", b"foo\n");
        let r = replace_at(&root, &q("foo", json!({ "replacement": "bar" }))).unwrap();
        assert!(
            r["batchId"].as_u64().unwrap_or(0) > 0,
            "有改动 ⇒ 起了批：{r}"
        );
        let none = replace_at(&root, &q("zzz-not-there", json!({ "replacement": "bar" }))).unwrap();
        assert_eq!(
            none["batchId"],
            json!(0),
            "零改动 ⇒ 不起批（撤销台账上没有它）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501：撤销盖回＝**字节级**写前正文（CRLF 原样——前端文本快照那族会过 UTF-8 文本轮）；
    /// 全清 ⇒ 包出账；再撤销同一批 ⇒ NOT_FOUND。
    #[test]
    fn undo_replace_batch_restores_pre_replace_bytes() {
        let root = temp_root("undo");
        put(&root, "a.v", b"wire foo;\r\nwire bar;\r\n");
        put(&root, "b.v", b"foo foo\n");
        let r = replace_at(&root, &q("foo", json!({ "replacement": "x" }))).unwrap();
        let id = r["batchId"].as_u64().expect("回包要有 batchId");
        assert!(id > 0, "有改动 ⇒ 起了批：{r}");
        assert_eq!(
            fs::read(&root.join("a.v")).unwrap(),
            b"wire x;\r\nwire bar;\r\n",
            "CRLF 档行终止符原样（替换侧口径）"
        );
        let u = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(u["restored"], json!(2), "{u}");
        assert_eq!(u["failed"].as_array().unwrap().len(), 0, "{u}");
        assert_eq!(
            fs::read(&root.join("a.v")).unwrap(),
            b"wire foo;\r\nwire bar;\r\n",
            "盖回＝字节级写前正文（CRLF 一颗不动）"
        );
        assert_eq!(fs::read(&root.join("b.v")).unwrap(), b"foo foo\n");
        assert!(
            !crate::snapshots::undo_bundle_dir(&root, id).exists(),
            "全清 ⇒ 撤销包出账"
        );
        let again = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap_err();
        assert!(
            again.contains("NOT_FOUND"),
            "出账后再撤销＝NOT_FOUND：{again}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501 的**主证人**：一批 210 档——同时压过展示列帽（FILES_LIST_CAP=200：files 列折头、
    /// filesTruncated 说真话）与快照剪枝帽（KEEP_SNAPSHOTS=20：若撤销走快照槽那套，前 190 档
    /// 的写前槽在替换途中就被剪掉＝撤销射程空头）。撤销包单独一棵 ⇒ 全量 210 档盖回。
    #[test]
    fn undo_covers_whole_batch_beyond_display_and_keep_caps() {
        let root = temp_root("undobig");
        for i in 0..210 {
            put(&root, &format!("f{i:03}.v"), b"needle\n");
        }
        let r = replace_at(&root, &q("needle", json!({ "replacement": "done" }))).unwrap();
        assert_eq!(r["filesChanged"], json!(210));
        assert_eq!(r["files"].as_array().unwrap().len(), 200, "展示列帽折头");
        assert_eq!(r["filesTruncated"], json!(true), "折头说真话");
        let id = r["batchId"].as_u64().unwrap();
        assert!(id > 0);
        let u = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(
            u["restored"],
            json!(210),
            "撤销射程＝全量改动档（⛔ 展示列/KEEP 帽波及）：{u}"
        );
        for i in 0..210 {
            assert_eq!(
                fs::read(root.join(format!("f{i:03}.v"))).unwrap(),
                b"needle\n",
                "f{i:03}.v 没盖回"
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    /// R521（G1·原子性/撤销包）：替换半途单档写炸＝旧形整单 Err 上抛（`?`），已换的档真被换了、
    /// batchId 死在半路——前端撤销钮永远出不来。修后折进 Ok 信封：truncatedReason:"error"＋
    /// failedFile/failedReason 点名＋batchId 照递（包与号都在，只差说出口）。
    /// 注入：b.v 只读（Windows 换名盖只读档＝拒绝访问——档里点名的 sharing violation 同族
    /// 真实写失败面；非 Windows 的 rename 盖只读档成功，该臂让位＝cfg(windows)）。
    #[test]
    #[cfg(windows)]
    fn replace_midway_write_failure_folds_into_envelope() {
        let root = temp_root("folderr");
        put(&root, "a.v", b"wire foo;\n");
        put(&root, "b.v", b"wire foo;\n");
        put(&root, "c.v", b"wire foo;\n");
        let mut perm = fs::metadata(root.join("b.v")).unwrap().permissions();
        perm.set_readonly(true);
        fs::set_permissions(root.join("b.v"), perm).unwrap();
        let r = replace_at(&root, &q("foo", json!({ "replacement": "x" }))).unwrap();
        assert_eq!(
            r["truncatedReason"],
            json!("error"),
            "半途写炸要念自己的名字：{r}"
        );
        assert_eq!(r["truncated"], json!(true));
        assert_eq!(r["failedFile"], json!("b.v"), "点名炸的那颗：{r}");
        assert!(
            r["failedReason"].as_str().unwrap_or("").contains("b.v"),
            "原因带档名：{r}"
        );
        let id = r["batchId"].as_u64().expect("折进信封后 batchId 必须在场");
        assert!(id > 0, "部分成功也有撤销批（已换的档要退得回）：{r}");
        // 盘上真相：a.v 已换；b.v 拒写原样；c.v 排在 b 后＝整单停在这颗（未碰）
        assert_eq!(fs::read_to_string(root.join("a.v")).unwrap(), "wire x;\n");
        assert_eq!(fs::read_to_string(root.join("b.v")).unwrap(), "wire foo;\n");
        assert_eq!(fs::read_to_string(root.join("c.v")).unwrap(), "wire foo;\n");
        // 撤销射程：a.v（已换的）＋b.v（写前字节也进了包——包写在落盘之前）盖回。
        // 先解只读（注入只管 replace 那一枪——盖回也要写这颗档）。
        let mut p2 = fs::metadata(root.join("b.v")).unwrap().permissions();
        p2.set_readonly(false);
        fs::set_permissions(root.join("b.v"), p2).unwrap();
        let u = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(u["restored"], json!(2), "{u}");
        assert_eq!(u["failed"].as_array().unwrap().len(), 0, "{u}");
        assert_eq!(fs::read_to_string(root.join("a.v")).unwrap(), "wire foo;\n");
        let _ = fs::remove_dir_all(&root);
    }

    /// R521（G2·数据完整性）：非 UTF-8 档（Latin-1 老编码：高位字节、无 NUL——绕得过二进制
    /// 探针）⛔ lossy 写回（整档无效字节被持久化成 U+FFFD）＝跳读：字节一颗不动；同枪的合法
    /// UTF-8 档（含 CJK）照常换——⛔ 顺手把合法档也跳了。
    #[test]
    fn non_utf8_files_are_skipped_not_lossy_rewritten() {
        let root = temp_root("utf8skip");
        let latin1: &[u8] = b"caf\xe9 wire caf\xe9\n"; // 0xE9＝Latin-1 é：无效 UTF-8、无 NUL
        put(&root, "old.v", latin1);
        put(&root, "ok.v", "中文 wire 注释\n".as_bytes());
        let r = replace_at(&root, &q("wire", json!({ "replacement": "x" }))).unwrap();
        assert_eq!(r["filesChanged"], json!(1), "只有 UTF-8 档进替换射程：{r}");
        assert_eq!(r["truncatedReason"], json!(null), "跳读⛔ 冒充写炸：{r}");
        assert_eq!(
            fs::read(root.join("old.v")).unwrap(),
            latin1,
            "非 UTF-8 档字节一颗不动（⛔ U+FFFD 毁档）"
        );
        assert_eq!(
            fs::read_to_string(root.join("ok.v")).unwrap(),
            "中文 x 注释\n",
            "合法 UTF-8（含 CJK）照常换"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501：撤销与**替换后的后续手改**——84-1 起⛔ 再拿写前正文盖掉手改：当前盘文与
    /// 替换后预期对不上 ⇒ 那一档进 stale 点名、盘上留手改版（可从快照网「上一版」找回）。
    #[test]
    fn undo_restores_after_intermediate_edits() {
        let root = temp_root("undomid");
        put(&root, "a.v", b"one\n");
        let r = replace_at(&root, &q("one", json!({ "replacement": "two" }))).unwrap();
        let id = r["batchId"].as_u64().unwrap();
        // 替换后用户又手改（经网写——桥 writeTextFile 同一张网）
        crate::snapshots::write_with_snapshot(&root, &root.join("a.v"), b"three").unwrap();
        let u = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(u["restored"], json!(0), "对账不符⛔ 盖回：{u}");
        assert_eq!(u["failed"].as_array().unwrap().len(), 0, "{u}");
        let stale = u["stale"].as_array().unwrap();
        assert_eq!(stale.len(), 1, "点名被改过的档：{u}");
        assert_eq!(stale[0]["file"], json!("a.v"));
        assert!(
            stale[0]["reason"]
                .as_str()
                .unwrap_or("")
                .contains("替换后又被改过"),
            "{u}"
        );
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "three",
            "手改版留在盘上（⛔ 被 before 吞掉）"
        );
        // 手改那版在快照网里——「上一版」退得回去
        let idx = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        assert!(idx.contains("a.v"), "手改版在槽里可退");
        let _ = fs::remove_dir_all(&root);
    }

    /// R501：实参三脸照实——缺 batchId／非数字＝BAD_ARGS；0＝BAD_ARGS；号对不上包＝NOT_FOUND。
    #[test]
    fn undo_stale_id_and_bad_args_refused() {
        let root = temp_root("undoidx");
        put(&root, "a.v", b"foo\n");
        let r = replace_at(&root, &q("foo", json!({ "replacement": "bar" }))).unwrap();
        let id = r["batchId"].as_u64().unwrap();
        for (args, want) in [
            (json!({}), "BAD_ARGS"),
            (json!({ "batchId": "3" }), "BAD_ARGS"),
            (json!({ "batchId": 0 }), "BAD_ARGS"),
            (json!({ "batchId": id + 999 }), "NOT_FOUND"),
        ] {
            let e = undo_replace_batch(&root, &args).unwrap_err();
            assert!(e.contains(want), "交 {args} 期望 {want}，实到 {e}");
        }
        let _ = fs::remove_dir_all(&root);
    }

    /// R501：一层台账——新批顶旧批（旧包整棵让位 ⇒ 旧 batchId 的撤销＝NOT_FOUND，
    /// ⛔ 拿新包顶旧名退）；新批自己的撤销照常。
    #[test]
    fn new_batch_supersedes_old_bundle() {
        let root = temp_root("undosup");
        put(&root, "a.v", b"alpha\n");
        let r1 = replace_at(&root, &q("alpha", json!({ "replacement": "one" }))).unwrap();
        let id1 = r1["batchId"].as_u64().unwrap();
        let r2 = replace_at(&root, &q("one", json!({ "replacement": "two" }))).unwrap();
        let id2 = r2["batchId"].as_u64().unwrap();
        assert!(id2 > id1, "批次号单调：{id1} → {id2}");
        let stale = undo_replace_batch(&root, &json!({ "batchId": id1 })).unwrap_err();
        assert!(stale.contains("NOT_FOUND"), "旧批已让位：{stale}");
        let u = undo_replace_batch(&root, &json!({ "batchId": id2 })).unwrap();
        assert_eq!(u["restored"], json!(1), "{u}");
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "one\n",
            "新批盖回＝它自己的写前正文（one），⛔ 顶成更早的 alpha"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501：部分失败 ⇒ 包留下可重试（failed 逐颗带档名与原因），重试成功 ⇒ 出账。
    /// 失败注入＝把一颗盖回目标换成目录（写面 fs::read(目录) 拒＝盖回这一档失败）。
    #[test]
    fn undo_keeps_bundle_for_retry_on_failure() {
        let root = temp_root("undoretry");
        put(&root, "a.v", b"foo\n");
        put(&root, "b.v", b"foo\n");
        let r = replace_at(&root, &q("foo", json!({ "replacement": "bar" }))).unwrap();
        let id = r["batchId"].as_u64().unwrap();
        // 注入：b.v 换成目录 ⇒ 盖回那档失败；a.v 照常盖回
        fs::remove_file(root.join("b.v")).unwrap();
        fs::create_dir(root.join("b.v")).unwrap();
        let u = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(u["restored"], json!(1), "{u}");
        let failed = u["failed"].as_array().unwrap();
        assert_eq!(failed.len(), 1, "失败的逐颗带档名：{u}");
        assert_eq!(failed[0]["file"], json!("b.v"));
        assert!(
            failed[0]["reason"].as_str().unwrap_or("").contains("b.v"),
            "原因带档名：{u}"
        );
        assert!(
            crate::snapshots::undo_bundle_dir(&root, id).exists(),
            "部分失败 ⇒ 包留下可重试"
        );
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "foo\n",
            "没失败的那颗已盖回"
        );
        // 重试：障碍撤掉（目录摘掉、原写前档放回）⇒ 全包重盖（已盖回的幂等）⇒ 全清 ⇒ 出账
        fs::remove_dir(root.join("b.v")).unwrap();
        put(&root, "b.v", b"foo\n");
        let u2 = undo_replace_batch(&root, &json!({ "batchId": id })).unwrap();
        assert_eq!(
            u2["restored"],
            json!(2),
            "重试＝全包重盖（已盖回的幂等重盖）：{u2}"
        );
        assert_eq!(u2["failed"].as_array().unwrap().len(), 0, "{u2}");
        assert_eq!(
            fs::read_to_string(root.join("b.v")).unwrap(),
            "foo\n",
            "重试后全量盖回"
        );
        assert!(
            !crate::snapshots::undo_bundle_dir(&root, id).exists(),
            "全清 ⇒ 出账"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R522（22 号档 G3）：在飞的批持柄期间，`undoReplaceBatch` 阻在闸上（⛔ 与在飞批赛跑：
    /// 旧形谁都不等——undo 读包盖回到一半，起批的清树把包端掉＝撕裂撤销）；批放柄 ⇒ 撤销
    /// 照常全量盖回。反向自证：摘掉 undo 入口那颗锁（M-G3c）＝撤销立刻过＝recv_timeout
    /// 拿到 Ok＝本格红。
    /// 84-1：旧包/半截包没有「替换后指纹」⇒ 无法对账，一律拒绝覆盖（⛔ 拿缺证据当放行）。
    #[test]
    fn undo_refuses_bundle_without_after_fingerprint() {
        let root = temp_root("undoexpect");
        put(&root, "a.v", b"replaced\n");
        let b = crate::snapshots::begin_undo_batch(&root).unwrap();
        let bid = b.id;
        crate::snapshots::write_undo_bundle(&root, bid, "a.v", b"original\n").unwrap();
        drop(b);
        let u = undo_replace_batch(&root, &json!({ "batchId": bid })).unwrap();
        assert_eq!(u["restored"], json!(0), "{u}");
        assert_eq!(u["failed"].as_array().unwrap().len(), 0, "{u}");
        let stale = u["stale"].as_array().unwrap();
        assert_eq!(stale.len(), 1, "{u}");
        assert!(
            stale[0]["reason"]
                .as_str()
                .unwrap_or("")
                .contains("缺少替换后指纹"),
            "{u}"
        );
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "replaced\n",
            "无证据⛔ 盖回"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 84-1：撤销包的「替换后指纹」跟着批走——新批顶旧包时一起清，⛔ 留成跨批幽灵。
    #[test]
    fn undo_expect_fingerprints_are_cleared_with_the_batch() {
        let root = temp_root("undoexpectclean");
        let b1 = crate::snapshots::begin_undo_batch(&root).unwrap();
        let id1 = b1.id;
        crate::snapshots::write_undo_bundle(&root, id1, "a.v", b"old\n").unwrap();
        crate::snapshots::write_undo_batch_expect(&root, id1, "a.v", b"new\n").unwrap();
        assert!(crate::snapshots::undo_batch_expect_dir(&root, id1)
            .join("a.v")
            .is_file());
        drop(b1);
        let b2 = crate::snapshots::begin_undo_batch(&root).unwrap();
        assert!(
            !crate::snapshots::undo_batch_expect_dir(&root, id1).exists(),
            "旧批指纹随包让位"
        );
        drop(b2);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn undo_waits_for_the_in_flight_batch() {
        let root = temp_root("undowaits");
        put(&root, "a.v", b"post\n");
        let b = crate::snapshots::begin_undo_batch(&root).unwrap();
        let bid = b.id;
        crate::snapshots::write_undo_bundle(&root, bid, "a.v", b"pre\n").unwrap();
        crate::snapshots::write_undo_batch_expect(&root, bid, "a.v", b"post\n").unwrap();
        let (tx, rx) = std::sync::mpsc::channel::<Value>();
        let r2 = root.clone();
        std::thread::spawn(move || {
            let u = undo_replace_batch(&r2, &json!({ "batchId": bid }));
            tx.send(u.expect("批放柄后撤销必须过得去")).unwrap();
        });
        assert!(
            matches!(
                rx.recv_timeout(std::time::Duration::from_millis(500)),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            ),
            "在飞批持柄期间 undo 必须等（G3）"
        );
        assert!(
            crate::snapshots::undo_bundle_dir(&root, bid)
                .join("a.v")
                .is_file(),
            "包在飞——⛔ 被中途出账"
        );
        drop(b); // 放柄 ⇒ 撤销过闸
        let u = rx.recv().unwrap();
        assert_eq!(u["restored"], json!(1), "{u}");
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "pre\n",
            "放柄后照常盖回写前正文"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R522（22 号档 G4·词法闸）：被手改的包里混进「拉丁×西里尔混写」段（а U+0430 替 a＝
    /// 同形欺骗那族）⇒ 那颗进 failed 点名（reason 含「混写」）、EVIL ⛔ 落进工程；同包
    /// 合法档照回（点名纪律，⛔ 一颗坏档整单拒）。反向自证：摘掉 api_rel 半步（M-G4a）
    /// ＝EVIL 落进工程＝本格红。
    #[test]
    fn undo_refuses_lexically_suspect_rels_from_a_tampered_bundle() {
        let root = temp_root("undomix");
        put(&root, "good.v", b"replaced\n");
        let b = crate::snapshots::begin_undo_batch(&root).unwrap();
        let bid = b.id;
        crate::snapshots::write_undo_bundle(&root, bid, "good.v", b"original\n").unwrap();
        crate::snapshots::write_undo_batch_expect(&root, bid, "good.v", b"replaced\n").unwrap();
        // а＝西里尔小写 a（U+0430）＋拉丁 bc——肉眼全等于 abc.v（同形欺骗）
        crate::snapshots::write_undo_bundle(&root, bid, "\u{0430}bc.v", b"EVIL\n").unwrap();
        drop(b); // ⛔ 同线程持柄再进撤销临界区＝死锁
        let u = undo_replace_batch(&root, &json!({ "batchId": bid })).unwrap();
        assert_eq!(u["restored"], json!(1), "合法档照回: {u}");
        assert_eq!(
            fs::read_to_string(root.join("good.v")).unwrap(),
            "original\n",
            "合法档盖回写前正文"
        );
        let failed = u["failed"].as_array().unwrap();
        assert_eq!(failed.len(), 1, "坏档恰一颗进 failed: {u}");
        assert_eq!(failed[0]["file"], json!("\u{0430}bc.v"), "{u}");
        assert!(
            failed[0]["reason"].as_str().unwrap_or("").contains("混写"),
            "reason 点名混写: {u}"
        );
        assert!(!root.join("\u{0430}bc.v").exists(), "EVIL ⛔ 落进工程");
        let _ = fs::remove_dir_all(&root);
    }

    /// R522（22 号档 G4·真路径闸）：被手改的包里藏 junction 路径——rel「esc/hijack.v」字面
    /// 全在根里，真落点经根内 junction 在工程外 ⇒ 那颗进 failed 点名（reason 含「链接」）、
    /// 根外一字节 ⛔ 动；同包合法档照回。反向自证：摘掉 refuse_link_escape 半步（M-G4b）
    /// ＝EVIL 盖进根外＝本格红。mklink /J ⛔ 要管理员——失败＝这台机器没法真打，诚实
    /// skip（⛔ 假红也 ⛔ 假绿）。
    #[cfg(windows)]
    #[test]
    fn undo_refuses_link_escape_targets_from_a_tampered_bundle() {
        let root = temp_root("undojunc");
        let out_dir = std::env::temp_dir().join(format!(
            "vv-undojunc-out-{}-{}",
            std::process::id(),
            crate::audit::trace_id()
        ));
        fs::create_dir_all(&out_dir).unwrap();
        put(&root, "good.v", b"replaced\n");
        // 根内 junction 指根外（mcpserver.test.rs junction 案同款注入）
        let st = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("esc"))
            .arg(&out_dir)
            .status()
            .expect("mklink 起不了");
        if !st.success() {
            eprintln!("[vv-host] mklink /J 失败——这台机器连 junction 都不让建，本格 skip");
            let _ = fs::remove_dir_all(&root);
            let _ = fs::remove_dir_all(&out_dir);
            return;
        }
        fs::write(out_dir.join("hijack.v"), b"SENTINEL\n").unwrap();
        // 手植「被手改」的撤销包：合法档＋junction 逃逸档各一
        let b = crate::snapshots::begin_undo_batch(&root).unwrap();
        let bid = b.id;
        crate::snapshots::write_undo_bundle(&root, bid, "good.v", b"original\n").unwrap();
        crate::snapshots::write_undo_batch_expect(&root, bid, "good.v", b"replaced\n").unwrap();
        crate::snapshots::write_undo_bundle(&root, bid, "esc/hijack.v", b"EVIL\n").unwrap();
        drop(b); // ⛔ 同线程持柄再进撤销临界区＝死锁
        let u = undo_replace_batch(&root, &json!({ "batchId": bid })).unwrap();
        assert_eq!(u["restored"], json!(1), "合法档照回: {u}");
        assert_eq!(
            fs::read_to_string(root.join("good.v")).unwrap(),
            "original\n",
            "合法档盖回写前正文"
        );
        let failed = u["failed"].as_array().unwrap();
        assert_eq!(failed.len(), 1, "坏档恰一颗进 failed: {u}");
        assert_eq!(failed[0]["file"], json!("esc/hijack.v"), "{u}");
        assert!(
            failed[0]["reason"].as_str().unwrap_or("").contains("链接"),
            "reason 点名链接逃逸: {u}"
        );
        assert_eq!(
            fs::read(out_dir.join("hijack.v")).unwrap(),
            b"SENTINEL\n",
            "根外一字节 不能动（junction 那枪被拒）"
        );
        let _ = fs::remove_dir_all(&root); // junction 本体 remove_dir_all 只摘链接 ⛔ 跟进去
        let _ = fs::remove_dir_all(&out_dir);
    }

    #[test]
    fn literal_query_dots_are_not_regex() {
        let root = temp_root("literal");
        put(&root, "a.v", b"axb a.b\n");
        let r = search_at(&root, &q("a.b", json!({}))).unwrap();
        assert_eq!(
            file_hits(&r, "a.v"),
            vec![(1, 5, 3)],
            "字面量档 `.` 只认字面点，⛔ 通配"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn regex_mode_matches_and_bad_pattern_refused() {
        let root = temp_root("regex");
        put(&root, "a.v", b"assign x = a & b;\nassign y = c | d;\n");
        let r = search_at(&root, &q("assign \\w+", json!({ "regex": true }))).unwrap();
        assert_eq!(file_hits(&r, "a.v"), vec![(1, 1, 8), (2, 1, 8)]);
        let bad = search_at(&root, &q("(", json!({ "regex": true }))).unwrap_err();
        assert!(
            bad.starts_with("[API_BAD_REQUEST]"),
            "坏正则＝BAD_REQUEST，实到 {bad}"
        );
        // 同一颗坏串走字面量档是合法查询（⛔ 把模式错算到查询头上）。
        assert!(search_at(&root, &q("(", json!({}))).is_ok());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn whole_word_respects_boundaries() {
        let root = temp_root("word");
        put(&root, "a.v", b"wire wiring wire;\n");
        let r = search_at(&root, &q("wire", json!({ "wholeWord": true }))).unwrap();
        assert_eq!(
            file_hits(&r, "a.v"),
            vec![(1, 1, 4), (1, 13, 4)],
            "`wiring` 不算全词"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn match_cap_truncates_and_names_the_reason() {
        let root = temp_root("cap");
        let body: Vec<u8> = (0..(SEARCH_MATCH_CAP + 50))
            .flat_map(|_| b"x\n".to_vec())
            .collect();
        put(&root, "big.v", &body);
        let r = search_at(&root, &q("x", json!({}))).unwrap();
        assert_eq!(
            r["matchCount"].as_u64().unwrap() as usize,
            SEARCH_MATCH_CAP,
            "命中帽咬死在 {SEARCH_MATCH_CAP}"
        );
        assert_eq!(r["truncated"].as_bool().unwrap(), true);
        assert_eq!(r["truncatedReason"], json!("match"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn file_cap_truncates_and_names_the_reason() {
        let root = temp_root("filecap");
        for i in 0..(SEARCH_FILE_CAP + 3) {
            put(&root, &format!("f{i:04}.v"), b"x\n");
        }
        let r = search_at(&root, &q("x", json!({}))).unwrap();
        assert_eq!(
            r["results"].as_array().unwrap().len(),
            SEARCH_FILE_CAP,
            "含命中档数帽"
        );
        assert_eq!(r["truncatedReason"], json!("file"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn excluded_dirs_dotfiles_binary_oversize_are_skipped() {
        let root = temp_root("noise");
        put(&root, "node_modules/x.v", b"needle\n");
        put(&root, ".git/h.v", b"needle\n");
        put(&root, "target/x.v", b"needle\n");
        put(&root, ".env", b"needle\n");
        put(&root, "bin.dat", b"\x00needle\n");
        put(
            &root,
            "huge.v",
            &[b'a'; (SEARCH_FILE_BYTES_CAP as usize) + 1],
        );
        put(&root, "src/ok.v", b"needle\n");
        let r = search_at(&root, &q("needle", json!({}))).unwrap();
        assert_eq!(
            r["results"].as_array().unwrap().len(),
            1,
            "只有 src/ok.v 在场"
        );
        assert_eq!(r["results"][0]["file"], json!("src/ok.v"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn depth_cap_like_scan_in() {
        let root = temp_root("depth");
        let deep = (0..=SEARCH_DEPTH as usize)
            .map(|_| "d".to_string())
            .collect::<Vec<_>>()
            .join("/");
        put(&root, &format!("{deep}/x.v"), b"needle\n");
        put(&root, "d/x.v", b"needle\n");
        let r = search_at(&root, &q("needle", json!({}))).unwrap();
        let files: Vec<&str> = r["results"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["file"].as_str().unwrap())
            .collect();
        assert_eq!(
            files,
            vec!["d/x.v"],
            "越深的那颗⛔ 进射程（SEARCH_DEPTH 同 SCAN_DEPTH）"
        );
        // 审查 P5：深度帽咬下必须诚实点名（本测试旧形只钉结果集＝把静默钉成期望）。
        assert_eq!(
            r["truncated"].as_bool().unwrap(),
            true,
            "深树有射程外内容＝truncated 必须真"
        );
        assert_eq!(
            r["truncatedReason"],
            json!("scan"),
            "深度帽归 scan 一族（走树收集阶段的截断）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_and_oversize_query_refused() {
        let root = temp_root("badargs");
        let e1 = search_at(&root, &q("", json!({}))).unwrap_err();
        assert!(
            e1.starts_with("[API_BAD_ARGS]"),
            "空查询＝BAD_ARGS，实到 {e1}"
        );
        let long = "あ".repeat(SEARCH_QUERY_MAX_CHARS + 1);
        let e2 = search_at(&root, &q(&long, json!({}))).unwrap_err();
        assert!(
            e2.starts_with("[API_BAD_ARGS]"),
            "超长度帽＝BAD_ARGS，实到 {e2}"
        );
        let e3 = search_at(&root, &search_at_missing_query()).unwrap_err();
        assert!(
            e3.starts_with("[API_BAD_ARGS]"),
            "缺 query＝BAD_ARGS（不凭空缺着），实到 {e3}"
        );
        let e4 = search_at(&root, &q("x", json!({ "caseSensitive": "yes" }))).unwrap_err();
        assert!(
            e4.starts_with("[API_BAD_ARGS]"),
            "坏布尔类型当场拒，实到 {e4}"
        );
        let _ = fs::remove_dir_all(&root);
    }
    fn search_at_missing_query() -> Value {
        json!({})
    }

    #[test]
    fn unicode_columns_are_char_based_and_line_text_capped() {
        let root = temp_root("unicode");
        put(&root, "a.v", "注释 wire 中文\n".as_bytes());
        let r = search_at(&root, &q("wire", json!({}))).unwrap();
        assert_eq!(
            file_hits(&r, "a.v"),
            vec![(1, 4, 4)],
            "列＝字符列（⛔ 字节列——中文 3 字节/字）"
        );
        // 超长行折帽＋textTruncated 真话。
        let long_line = format!("{}needle", "z".repeat(SEARCH_LINE_CHARS_CAP + 10));
        put(&root, "b.v", long_line.as_bytes());
        let r2 = search_at(&root, &q("needle", json!({}))).unwrap();
        let h = &r2["results"].as_array().unwrap()[0]["hits"][0];
        assert_eq!(
            h["text"].as_str().unwrap().chars().count(),
            SEARCH_LINE_CHARS_CAP
        );
        assert_eq!(h["textTruncated"].as_bool().unwrap(), true);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn no_hit_is_an_honest_empty_package() {
        let root = temp_root("nohit");
        put(&root, "a.v", b"wire x;\n");
        let r = search_at(&root, &q("never", json!({}))).unwrap();
        assert_eq!(r["results"].as_array().unwrap().len(), 0);
        assert_eq!(r["matchCount"].as_u64().unwrap(), 0);
        assert_eq!(r["truncated"].as_bool().unwrap(), false);
        assert_eq!(
            r["truncatedReason"],
            json!(null),
            "没搜完与没命中是两回事（⛔ 把帽折成空结果）"
        );
        assert!(r["scannedFiles"].as_u64().unwrap() >= 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn multiple_matches_per_line_capped_per_line() {
        let root = temp_root("linecap");
        let body = "a ".repeat(SEARCH_LINE_MATCHES_CAP + 10);
        put(&root, "a.v", body.as_bytes());
        let r = search_at(&root, &q("a", json!({}))).unwrap();
        assert_eq!(
            file_hits(&r, "a.v").len(),
            SEARCH_LINE_MATCHES_CAP,
            "单行范围帽"
        );
        let _ = fs::remove_dir_all(&root);
    }
}
