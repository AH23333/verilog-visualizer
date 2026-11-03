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
        Some(v) => Err(errf("BAD_ARGS", format!("{method} 的 {key} 要布尔，交来{}", shape_name(v)))),
    }
}

/// 编译查询 → 匹配器。字面量与正则**同一条腿**（字面量走 `regex::escape`）：
/// 一台线性时间引擎管两种模式，⛔ 另写一份手写扫描器＝两判据漂移的起手式。
/// 大小写：`case_insensitive(!case_sensitive)`（regex crate 的 Unicode 折叠，⛔ 手写 to_lowercase
/// 折字节——列号会跟着漂）。全词：`\b(?:…)\b` 包裹（JS 正则同款 \b 语义；命中两端非词字符时
/// 永不匹配——与 VS Code「全词」对 `->` 那类查询的行为一致，诚实的边角）。
fn build_matcher(query: &str, regex_on: bool, case_sensitive: bool, whole_word: bool) -> Result<regex::Regex, String> {
    let core = if regex_on { query.to_string() } else { regex::escape(query) };
    let pat = if whole_word { format!(r"\b(?:{core})\b") } else { core };
    regex::RegexBuilder::new(&pat)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| errf("BAD_REQUEST", format!("searchInProject 的模式编译失败：{e}")))
}

/// 走树收集候选文件（根相对名，'/' 分隔）。排序＝readdir 顺序不保证，确定性由这里给
/// （⛔ 同一工程两次搜索给出两种文件序）。帽咬下去＝`scan_capped`（继续走没有意义，直接收摊）。
fn walk_files(dir: &Path, prefix: &str, depth: u8, out: &mut Vec<String>, scan_capped: &mut bool) {
    if depth == 0 || out.len() >= SEARCH_SCAN_FILES_CAP {
        if out.len() >= SEARCH_SCAN_FILES_CAP { *scan_capped = true; }
        // 审查 P5：深度帽咬下去也要诚实——旧码 depth==0 直接 return，不设任何标志，
        // truncatedReason 推不出＝深树命中被静默丢、`truncated:false` 对用户谎称"搜完了"
        // （本档头明写的纪律：「⛔ 把"没搜完"演成"没有更多"」）。目录里还有射程内内容
        // （非排除目录／非点开头文件）才置旗；只含排除目录/点档的空走不算截断。
        else if let Ok(mut rd) = fs::read_dir(dir) {
            let has_in_scope = rd.any(|e| {
                let e = match e { Ok(x) => x, Err(_) => return false };
                let name = e.file_name().to_string_lossy().to_string();
                match e.file_type() {
                    Ok(t) if t.is_dir() => !is_excluded_dir_name(&name),
                    Ok(t) if t.is_file() => !name.starts_with('.'),
                    _ => false,
                }
            });
            if has_in_scope { *scan_capped = true; }
        }
        return;
    }
    let rd = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,   // 读不开的目录跳过（scan_in 同口径——权限洞⛔ 把整次搜索炸掉）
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
                walk_files(&e.path(), &format!("{prefix}{name}/"), depth - 1, out, scan_capped);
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
                (line.chars().take(SEARCH_LINE_CHARS_CAP).collect::<String>(), true)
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
        None => return Err(errf("BAD_ARGS", format!("{METHOD} 缺 query（真要搜空串也没有正当用途——空查询⛔ 命中一切，前端该自己拦）"))),
        Some(Value::String(s)) => s.clone(),
        Some(v) => return Err(errf("BAD_ARGS", format!("{METHOD} 的 query 要字符串，交来{}", shape_name(v)))),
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
    let re = build_matcher(&query, regex_on, case_sensitive, whole_word)?;

    let mut files: Vec<String> = Vec::new();
    let mut scan_capped = false;
    walk_files(root, "", SEARCH_DEPTH, &mut files, &mut scan_capped);
    files.sort();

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
        if let Some((hits, used)) = scan_one_file(root, rel, &re, SEARCH_MATCH_CAP - total_hits, &mut bytes_charged) {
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vv-search-{}-{}", tag, crate::audit::trace_id()));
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
            for (k, v) in o { m.insert(k, v); }
        }
        Value::Object(m)
    }
    /// 从回包里取某档的命中（测试读侧的小工具）。
    fn file_hits(r: &Value, file: &str) -> Vec<(usize, usize, usize)> {
        r["results"].as_array().unwrap().iter()
            .find(|f| f["file"] == json!(file))
            .map(|f| f["hits"].as_array().unwrap().iter()
                .map(|h| (h["line"].as_u64().unwrap() as usize, h["col"].as_u64().unwrap() as usize, h["len"].as_u64().unwrap() as usize))
                .collect())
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

    #[test]
    fn literal_query_dots_are_not_regex() {
        let root = temp_root("literal");
        put(&root, "a.v", b"axb a.b\n");
        let r = search_at(&root, &q("a.b", json!({}))).unwrap();
        assert_eq!(file_hits(&r, "a.v"), vec![(1, 5, 3)], "字面量档 `.` 只认字面点，⛔ 通配");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn regex_mode_matches_and_bad_pattern_refused() {
        let root = temp_root("regex");
        put(&root, "a.v", b"assign x = a & b;\nassign y = c | d;\n");
        let r = search_at(&root, &q("assign \\w+", json!({ "regex": true }))).unwrap();
        assert_eq!(file_hits(&r, "a.v"), vec![(1, 1, 8), (2, 1, 8)]);
        let bad = search_at(&root, &q("(", json!({ "regex": true }))).unwrap_err();
        assert!(bad.starts_with("[API_BAD_REQUEST]"), "坏正则＝BAD_REQUEST，实到 {bad}");
        // 同一颗坏串走字面量档是合法查询（⛔ 把模式错算到查询头上）。
        assert!(search_at(&root, &q("(", json!({}))).is_ok());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn whole_word_respects_boundaries() {
        let root = temp_root("word");
        put(&root, "a.v", b"wire wiring wire;\n");
        let r = search_at(&root, &q("wire", json!({ "wholeWord": true }))).unwrap();
        assert_eq!(file_hits(&r, "a.v"), vec![(1, 1, 4), (1, 13, 4)], "`wiring` 不算全词");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn match_cap_truncates_and_names_the_reason() {
        let root = temp_root("cap");
        let body: Vec<u8> = (0..(SEARCH_MATCH_CAP + 50)).flat_map(|_| b"x\n".to_vec()).collect();
        put(&root, "big.v", &body);
        let r = search_at(&root, &q("x", json!({}))).unwrap();
        assert_eq!(r["matchCount"].as_u64().unwrap() as usize, SEARCH_MATCH_CAP, "命中帽咬死在 {SEARCH_MATCH_CAP}");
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
        assert_eq!(r["results"].as_array().unwrap().len(), SEARCH_FILE_CAP, "含命中档数帽");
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
        put(&root, "huge.v", &[b'a'; (SEARCH_FILE_BYTES_CAP as usize) + 1]);
        put(&root, "src/ok.v", b"needle\n");
        let r = search_at(&root, &q("needle", json!({}))).unwrap();
        assert_eq!(r["results"].as_array().unwrap().len(), 1, "只有 src/ok.v 在场");
        assert_eq!(r["results"][0]["file"], json!("src/ok.v"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn depth_cap_like_scan_in() {
        let root = temp_root("depth");
        let deep = (0..=SEARCH_DEPTH as usize).map(|_| "d".to_string()).collect::<Vec<_>>().join("/");
        put(&root, &format!("{deep}/x.v"), b"needle\n");
        put(&root, "d/x.v", b"needle\n");
        let r = search_at(&root, &q("needle", json!({}))).unwrap();
        let files: Vec<&str> = r["results"].as_array().unwrap().iter().map(|f| f["file"].as_str().unwrap()).collect();
        assert_eq!(files, vec!["d/x.v"], "越深的那颗⛔ 进射程（SEARCH_DEPTH 同 SCAN_DEPTH）");
        // 审查 P5：深度帽咬下必须诚实点名（本测试旧形只钉结果集＝把静默钉成期望）。
        assert_eq!(r["truncated"].as_bool().unwrap(), true, "深树有射程外内容＝truncated 必须真");
        assert_eq!(r["truncatedReason"], json!("scan"), "深度帽归 scan 一族（走树收集阶段的截断）");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_and_oversize_query_refused() {
        let root = temp_root("badargs");
        let e1 = search_at(&root, &q("", json!({}))).unwrap_err();
        assert!(e1.starts_with("[API_BAD_ARGS]"), "空查询＝BAD_ARGS，实到 {e1}");
        let long = "あ".repeat(SEARCH_QUERY_MAX_CHARS + 1);
        let e2 = search_at(&root, &q(&long, json!({}))).unwrap_err();
        assert!(e2.starts_with("[API_BAD_ARGS]"), "超长度帽＝BAD_ARGS，实到 {e2}");
        let e3 = search_at(&root, &search_at_missing_query()).unwrap_err();
        assert!(e3.starts_with("[API_BAD_ARGS]"), "缺 query＝BAD_ARGS（⛔ 凭空缺着），实到 {e3}");
        let e4 = search_at(&root, &q("x", json!({ "caseSensitive": "yes" }))).unwrap_err();
        assert!(e4.starts_with("[API_BAD_ARGS]"), "坏布尔类型当场拒，实到 {e4}");
        let _ = fs::remove_dir_all(&root);
    }
    fn search_at_missing_query() -> Value { json!({}) }

    #[test]
    fn unicode_columns_are_char_based_and_line_text_capped() {
        let root = temp_root("unicode");
        put(&root, "a.v", "注释 wire 中文\n".as_bytes());
        let r = search_at(&root, &q("wire", json!({}))).unwrap();
        assert_eq!(file_hits(&r, "a.v"), vec![(1, 4, 4)], "列＝字符列（⛔ 字节列——中文 3 字节/字）");
        // 超长行折帽＋textTruncated 真话。
        let long_line = format!("{}needle", "z".repeat(SEARCH_LINE_CHARS_CAP + 10));
        put(&root, "b.v", long_line.as_bytes());
        let r2 = search_at(&root, &q("needle", json!({}))).unwrap();
        let h = &r2["results"].as_array().unwrap()[0]["hits"][0];
        assert_eq!(h["text"].as_str().unwrap().chars().count(), SEARCH_LINE_CHARS_CAP);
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
        assert_eq!(r["truncatedReason"], json!(null), "没搜完与没命中是两回事（⛔ 把帽折成空结果）");
        assert!(r["scannedFiles"].as_u64().unwrap() >= 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn multiple_matches_per_line_capped_per_line() {
        let root = temp_root("linecap");
        let body = "a ".repeat(SEARCH_LINE_MATCHES_CAP + 10);
        put(&root, "a.v", body.as_bytes());
        let r = search_at(&root, &q("a", json!({}))).unwrap();
        assert_eq!(file_hits(&r, "a.v").len(), SEARCH_LINE_MATCHES_CAP, "单行范围帽");
        let _ = fs::remove_dir_all(&root);
    }
}
