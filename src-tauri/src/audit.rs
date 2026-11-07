//! 桌面壳的调用账（R163-A 第一阶）：与扩展壳 apiAudit 同一本格式——
//! 同目录（`<工程根>/.vv/audit/trace-YYYY-MM-DD.jsonl`）、同名一天一档、同字段名集合
//! （ts/traceId/tool/ref/subject/channel/verdict/ms/argsDigest/configHash[/note]）。
//! 字段名漂移＝两侧账本不能并读，由 cargo 测试与 vitest 的键集合对账各钉一头。
//! ⚠ 反过来，**同名字面⛔ 等于同算法**：`traceId`（8 hex，一边随机一边时戳折半）与 `configHash`
//! （一边 sha256／64 hex，一边 FNV-1a／16 hex）两颗是**已声明**的分歧，各自的文件头写了为什么——
//! 拿两壳的串相等当判据会一直绿下去，而它一次也没证过任何事。
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

static SEQ: AtomicU64 = AtomicU64::new(0);

/// 丢了的行数与最近一次"写不进去"的话（R200／#117＝R184 在桌面一侧整格缺席的那颗）。
/// 桌面一枪一行直写、⛔ 内存缓冲 ⇒ 每次建目录／开档／写行失败＝**恰好一行**没了。
/// 所以同下面那颗 `channel_state().pending` 恒 0：那是与扩展壳**同形**的字段，⛔ 是这里也有缓冲。
static LOST: AtomicU64 = AtomicU64::new(0);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

/* ── C5（红队 2026-11-07 穿透⑤）：活档句柄护账 ─────────────────────────────────
 * 旧形＝逐枪 open-append-close＋std 缺省 share（读/写/删三位全让）⇒ 已批 sys.exec 一把
 * `del /Q .vv\audit\trace-*.jsonl` 整本账没了（del 那枪自己的新账把档又建回来＝看着像没事），
 * `echo 假行>>` 也照进。修：**当日档由本进程持有打开且 share 只放行读**（FILE_SHARE_READ——
 * 写/删两位缺席 ⇒ 别人 del＝Access Denied、echo >>＝开不了写）；账本体照写（走自己这颗句柄），
 * 读面（sys.readAudit 那一族）读＝放行。生产持柄表按 (root, day) 收、会话内⛔ 释放
 * （跨天轮换后旧日档同护——柄数＝天数×工程数，可忽略）。
 * cfg(test) 每枪同旗**瞬开瞬关**（⛔ 持柄——测试根的 remove_dir_all 清不动＝TEMP 积尸）；
 * 行为钉＝下面那颗 cfg(windows) 格直打 `open_guarded_append`，真机钉＝红队探针 ④ 删账腿。
 * posix 无 share 旗＝护账这半是 Windows 专能（在案：posix 回到逐枪开直写）。
 */

/// 开当日账档的**守旗**开法（护账语义的唯一主人——生产持柄与测试瞬开都吃这颗）。
#[cfg(windows)]
fn open_guarded_append(path: &Path) -> std::io::Result<fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    // share_mode(1)＝FILE_SHARE_READ：写/删两位不给 ⇒ 这把柄活着时，del/rename/append-open 全被 OS 拒
    OpenOptions::new().create(true).append(true).share_mode(1).open(path)
}

/// posix 无 share 旗——照直开（护账那半在 Windows；语义差在案）。
#[cfg(not(windows))]
fn open_guarded_append(path: &Path) -> std::io::Result<fs::File> {
    OpenOptions::new().create(true).append(true).open(path)
}

/// 生产持柄表（(root, day) → 活档）。⛔ cfg(test)——测试里持柄＝测试根清不掉。
#[cfg(not(test))]
static LIVE: Mutex<std::collections::BTreeMap<(std::path::PathBuf, String), fs::File>> =
    Mutex::new(std::collections::BTreeMap::new());

/// 台账移交⑤起：selfCheck 的 verdict 也吃 `lost>0` 这一维 ⇒ 原本"差值自治"的计数器变成跨格共享状态。
/// 同 user_tools::TEST_COORD／term::TERM_TEST_COORD 一族：全进程协调锁（进格先取，锁序恒定协调锁→业务锁），
/// 让「丢账格」与「自检格」串行；`reset_lost_for_test` 给自检格一个干净起点（⛔ 生产路径用）。
#[cfg(test)]
pub static AUDIT_LOST_TEST_COORD: Mutex<()> = Mutex::new(());
#[cfg(test)]
pub fn reset_lost_for_test() {
    LOST.store(0, Ordering::Relaxed);
    *LAST_ERROR.lock().unwrap_or_else(|p| p.into_inner()) = None;
}

/// 记一笔丢账。⛔ 因锁被别处的 panic 毒化就哑掉——审计⛔ 能把主通道炸掉，也⛔ 能在自己该说话的那一格失明。
fn note_lost(why: &str) {
    LOST.fetch_add(1, Ordering::Relaxed);
    *LAST_ERROR.lock().unwrap_or_else(|p| p.into_inner()) = Some(why.to_string());
}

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
        // R374：档名日期＝**本地**日（用户的今天）——原 civil_from_days 是 UTC 日，0-8 点（UTC+8）
        // trace-<UTC 日> 与闸/人念的「今天」错位一天（r338 真机闸咬出）；ts 仍是 UTC 瞬时（Z 形不变）。
        chrono::Local::now().date_naive().format("%Y-%m-%d").to_string(),
    )
}

/// 当日日期串（**本地**日＝用户的今天；R374 起）——sys.readAudit 那类"读今天这本账"的工具要知道档名。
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

/// FNV-1a 64 位（10 行、⛔ 拉依赖、⛔ 手写 sha256）——`config_hash` 的那把折摘要的尺。
fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// 账上这颗 `configHash`＝「这一枪看到的是哪份契约」（R200／#128；旧版逐字写死空串，
/// 而 `toolRegistry.ts:75` 与 CONFIG_PROTOCOL §9.5 都承诺它答这句——键在场的尺⛔ 抓得住空串，
/// 名册 411/483 那族"恒绿断言"在账本字段上的新形状）。
///
/// ⚠ 与扩展壳的**已声明**分歧：那颗是 sha256／64 hex（`crypto` 是宿主自带的），这颗是 FNV-1a／16 hex。
/// 因此「同一份工程在两壳留下同一串」⛔ 成立，也⛔ 该拿两壳的 hash 相等当判据（那要⛔ 复刻 JSON.stringify
/// 的 undefined 键剔除＋数字串形才可能对上，对不上还以为对上了＝一颗假绿）。
/// 两壳各钉的是「字段名册同一套」＋「契约一变本壳摘要必变」：前者由 `tauriMirror` ①-f 那族比源码名册，
/// 后者由本档 cargo 臂与扩展壳审计臂④各钉一头。
///
/// 每行现算、⛔ 缓存（同扩展壳那颗"⛔ 用长度位做变更哨兵"的定案：任何哨兵都会在契约热更新那一刻骗过账本）。
pub fn config_hash(root: &Path) -> String {
    let contract = crate::gates::effective(root).contract;
    format!("{:016x}", fnv1a64(crate::gates::canon_contract(&contract).as_bytes()))
}

/// 审计通道现状——与扩展壳 `apiAudit.ts::auditChannelState` **同一组字段名**（ready/pending/lost/lastError）。
/// ⚠ `ready` 在两壳答的不是同一件事，读的人要分得开：扩展壳那颗＝「工程⛔ 开户（无 `.vv/`）＝整条通道静默」，
/// 桌面⛔ 那档（首行账自己会把目录建出来），所以这里 false 只意味着「还没写过账，或建目录就没成」——
/// 它必须配 `lost` 一起读才成句（单看 false 就喊"未开户"是把状态说成故障）。
pub fn channel_state(root: &Path) -> Value {
    let err = LAST_ERROR.lock().unwrap_or_else(|p| p.into_inner()).clone();
    json!({
        "ready": root.join(".vv").join("audit").is_dir(),
        "pending": 0,
        "lost": LOST.load(Ordering::Relaxed),
        "lastError": err,
    })
}

/// 落一行账。写失败只 stderr 留痕——账本⛔ 能把主通道炸掉（扩展壳同款底线）。
/// `subject`/`channel` 两颗随通道变（R163-B）：RPC/Doc 线＝desktop/ui，MCP 桥线＝agent/mcp——
/// 与扩展壳 R154 定案同维（subject 永远是身份，channel 才是入口；两壳账本并读靠这两颗）。
/// 三颗失败脸（建目录／开档／写行）各记一笔 `lost`（#117）：吞掉任何一颗＝"账上少了"被说成"没事"。
pub fn log(root: &Path, tool: &str, verdict: &str, ms: u128, trace: &str, args: &Value, note: Option<&str>, subject: &str, channel: &str) {
    log_ref(root, tool, tool, verdict, ms, trace, args, note, subject, channel);
}

/// 同 `log`，只多交一颗 `ref_name`（R310）：扩展壳那行 agent 姿态是 `tool:"host.agentRun"` ＋
/// `ref:"agent.posture"` **两列不同值**（R188 定的：`ref` 说"这一行念的是哪件事"），而上面那颗把两列
/// 折成同一颗 ⇒ 桌面想落同一行事实就得要这个入口。⚠ 账本的字段名册⛔ 因此变（还是那十颗键），
/// 变的只是 `ref` 那一列填什么。
#[allow(clippy::too_many_arguments)]
pub fn log_ref(root: &Path, tool: &str, ref_name: &str, verdict: &str, ms: u128, trace: &str, args: &Value, note: Option<&str>, subject: &str, channel: &str) {
    log_digest(root, tool, ref_name, verdict, ms, trace, &digest_of(args), note, subject, channel);
}

/// 同 `log_ref`，只把 argsDigest 的算法让给调用方（C8：sys.exec 的命令指纹＝「形状＋sha256 头＋首 80 字」
/// 的专项脸——隐私纪律「⛔ 记原值」管文件正文，命令行是审批卡已向用户全文展示过的那颗串＝唯一证据类）。
/// 其余调用方照走 `log`／`log_ref`（digest_of 的形状学是 argsDigest 的正本）。
#[allow(clippy::too_many_arguments)]
pub fn log_digest(root: &Path, tool: &str, ref_name: &str, verdict: &str, ms: u128, trace: &str, digest: &str, note: Option<&str>, subject: &str, channel: &str) {
    let (ts, day) = now_iso();
    let line = json!({
        "ts": ts, "traceId": trace, "tool": tool, "ref": ref_name,
        "subject": subject, "channel": channel, "verdict": verdict,
        "ms": ms as f64 / 1000.0, "argsDigest": digest,
        "configHash": config_hash(root), "note": note.unwrap_or(""),
    });
    let dir = root.join(".vv").join("audit");
    if fs::create_dir_all(&dir).is_err() {
        note_lost(&format!("账目录建不出来：{}", dir.display()));
        eprintln!("[vv-audit] 账目录建不出来，这行丢了: {line}");
        return;
    }
    let path = dir.join(format!("trace-{day}.jsonl"));
    // C5：开档走守旗那一路（`open_guarded_append` 头上那段）——生产持柄复用，测试瞬开瞬关。
    #[cfg(not(test))]
    {
        let mut live = LIVE.lock().unwrap_or_else(|p| p.into_inner());
        let key = (root.to_path_buf(), day.clone());
        if !live.contains_key(&key) {
            match open_guarded_append(&path) {
                Ok(fresh) => { live.insert(key.clone(), fresh); }
                Err(e) => {
                    note_lost(&format!("开不了 {}: {e}", path.display()));
                    eprintln!("[vv-audit] 写不进 {}: {e}", path.display());
                    return;
                }
            }
        }
        let f = live.get_mut(&key).expect("刚插过必在");
        if let Err(e) = writeln!(f, "{line}") {
            note_lost(&format!("写不进 {}: {e}", path.display()));
            eprintln!("[vv-audit] 这行写失败（{e}）: {line}");
        }
        return;
    }
    #[cfg(test)]
    match open_guarded_append(&path) {
        Ok(mut f) => {
            if let Err(e) = writeln!(f, "{line}") {
                note_lost(&format!("写不进 {}: {e}", path.display()));
                eprintln!("[vv-audit] 这行写失败（{e}）: {line}");
            }
        }
        Err(e) => {
            note_lost(&format!("开不了 {}: {e}", path.display()));
            eprintln!("[vv-audit] 写不进 {}: {e}", path.display());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// R221／#131 后半：两壳 `argsDigest` 的**成对判**——同一份 `shared/argsShapeFixtures.json` 喂两头
    /// （扩展壳那头＝`tests/unit/argsShapePair.test.ts`）。形状串的**写法**两壳各自（本文件上面那句
    /// 「串形不钉」是有意的分岔），但三件必须同源：键名与顺序、字符串的**字节数**、原值⛔ 进账。
    /// ⚠ 字节数这一维是 R221 才对齐的：扩展壳从前数 UTF-16 单位却标 `B`，中文一挡两壳那颗数就岔开。
    #[test]
    fn digest_of_matches_shared_fixtures() {
        let fx: Value = serde_json::from_str(include_str!("../../shared/argsShapeFixtures.json"))
            .expect("shared/argsShapeFixtures.json 读不进（JSON 坏了？）");
        let cases = fx["cases"].as_array().expect("夹具该有 cases 数组");
        assert!(cases.len() >= 4, "夹具⛔ 空转（至少四档）：{}", cases.len());
        for c in cases {
            let name = c["case"].as_str().unwrap_or("?");
            let got = digest_of(&c["args"]);
            let want = c["expect"]["rust"].as_str().unwrap();
            assert!(got.contains(want), "{name}：形状串对不上 → {got}（期望含 {want}）");
            for f in c["forbid"].as_array().unwrap() {
                let s = f.as_str().unwrap();
                assert!(!got.contains(s), "{name}：原值「{s}」进了账 → {got}");
            }
            let keys: Vec<&str> = got.split(',').map(|p| p.split('=').next().unwrap()).collect();
            let mut want_keys: Vec<&str> = c["keys"].as_array().unwrap().iter()
                .map(|k| k.as_str().unwrap()).collect();
            want_keys.sort();
            assert_eq!(keys, want_keys, "{name}：键名或顺序与夹具不符 → {got}");
        }
    }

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
        // R200／#128：这颗⛔ 再⛔ 是空串——键在场那把尺已经查了它三批，恒空照过。
        let hash = line["configHash"].as_str().unwrap();
        assert!(hash.len() == 16 && hash.chars().all(|c| c.is_ascii_hexdigit()), "configHash 形状塌了: {hash}");
        // 写完一行的根上，通道现状该报"目录在、零丢"（那颗 `ready` 的桌面口径见 channel_state 文件头）。
        let st = channel_state(&root);
        assert_eq!(st["ready"], json!(true), "账目录已建出来而通道还说不在场");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn trace_ids_are_eight_hex_and_move() {
        let a = trace_id();
        let b = trace_id();
        assert!(a.len() == 8 && a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    /// #128 的正反两半：⛔ 恒空（上面那颗尺抓不到"非空但冻结"），且**工程把端点裁掉那一刻摘要必须换**。
    /// 恒空的反面是恒等——那份 `.vv/api.json` 明明改了生效字段而账上每行还挂同一串＝把旧契约骗成当前契约
    /// （扩展壳 PROJECT_DEEP_REVIEW §协议⑧ 那颗"sha1 长度哨兵恒 20⇒hash 永不更新"的同族）。
    #[test]
    fn config_hash_is_stable_and_follows_the_project_overlay() {
        let root = std::env::temp_dir().join(format!("vv-ahash-{}", trace_id()));
        fs::create_dir_all(root.join(".vv")).unwrap();
        let base = config_hash(&root);
        assert_eq!(base, config_hash(&root), "同一份契约两次算⛔ 稳＝摘要里掺了别的东西（时戳/计数…）");
        fs::write(
            root.join(".vv").join("api.json"),
            r#"{"kind":"vv-api-overlay","tools":{"fs.writeTextFile":{"surfaces":["mcp"]}}}"#,
        )
        .unwrap();
        let narrowed = config_hash(&root);
        assert_ne!(base, narrowed, "工程把 fs.writeTextFile 从 ui/mcp 裁成只剩 mcp 而摘要照旧＝账本从此看不出契约换过");
        // **已声明**的窄：⛔ 进闸判定的字段⛔ 动摘要——工程写 `description` 会被折档整条忽略（那颗不在可覆盖名册里），
        // 写 `timeoutMs` 会进契约但⛔ 进摘要（扩展壳那颗 canon 也没它，且 #121 登记它全仓零消费点）。
        // 这条不是偷懒：改一句注释就刷一屏新串，读账的人再也分不成组。
        fs::write(
            root.join(".vv").join("api.json"),
            r#"{"kind":"vv-api-overlay","tools":{"fs.writeTextFile":{"surfaces":["mcp"],"timeoutMs":1234,"description":"多写一句"}}}"#,
        )
        .unwrap();
        assert_eq!(narrowed, config_hash(&root), "⛔ 进判定的字段动了摘要＝按串分组这条读法作废");
        let _ = fs::remove_dir_all(&root);
    }

    /// #117 两张造得出的脸：账目录建不出来、日档位置被占——每一次都是一行真没了。
    /// ⚠ 三张脸挤在**同一颗** `#[test]` 里是刻意的：`LOST`/`LAST_ERROR` 是全进程共享的，
    /// cargo 把不同 `#[test]` 开在不同线程上并行跑，拆成两颗就会互相顶掉那颗差值与那句柄
    /// （同档里其余臂⛔ 触发丢账，所以这颗独占计数器）。第三张脸见下面那颗源码尺。
    #[test]
    fn lost_lines_are_counted_not_swallowed() {
        let _coord = AUDIT_LOST_TEST_COORD.lock().unwrap_or_else(|p| p.into_inner());
        let base = std::env::temp_dir().join(format!("vv-alost-{}", trace_id()));
        fs::create_dir_all(&base).unwrap();

        // 第一张脸：同名普通文件挡在根上，它底下的 `.vv/audit` 永远建不出来。
        let blocker = base.join("blocked");
        fs::write(&blocker, "x").unwrap();
        let before = channel_state(&blocker)["lost"].as_u64().unwrap();
        log(&blocker, "fs.readSource", "denied", 10, "cafe0000", &json!({}), Some("t"), "desktop", "ui");
        let st = channel_state(&blocker);
        assert_eq!(st["lost"].as_u64().unwrap() - before, 1, "写失败被吞掉＝R199·#117 那颗老病（桌面一侧整格缺席）");
        assert_eq!(st["ready"], json!(false), "目录压根没建出来而通道报在场");
        assert!(st["lastError"].as_str().unwrap().contains("账目录建不出来"), "只报颗数不说哪条路＝读者接着猜");

        // 第二张脸：目录建得出来，但档名位置上站了一颗目录 ⇒ 开不了。
        let day = now_iso().1;
        let dir = base.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(dir.join(format!("trace-{day}.jsonl"))).unwrap();
        let before = channel_state(&base)["lost"].as_u64().unwrap();
        log(&base, "fs.readSource", "auto", 10, "cafe0001", &json!({}), None, "desktop", "ui");
        assert_eq!(channel_state(&base)["lost"].as_u64().unwrap() - before, 1, "开档失败那颗数没进账");
        assert!(channel_state(&base)["lastError"].as_str().unwrap().contains("开不了"));
        assert_eq!(channel_state(&base)["pending"], json!(0), "桌面⛔ 缓冲：pending 必须是那颗「同形恒 0」而非漏填");
        let _ = fs::remove_dir_all(&base);
        // 邻居纪律（2026-11-08 C8 批现读）：LOST/LAST_ERROR 是全进程共享的，本格刻意造了两笔丢账——
        // 收尾不归零＝同进程的 selfCheck 臂（verdict 吃 lost>0 那一维）被**别人的**丢账染红
        // （real_pipe 格全量跑红、单跑绿＝调度一歪就炸的实证）。锁内起点归零，锁内终点也归零。
        reset_lost_for_test();
    }

    /// #117 第三张脸：`writeln!` 失败（盘满／管道断）**在本机造不出正件**——⛔ 拿"造不出来"当没这回事。
    /// 退一步钉源码形状：那条分支必须还在记账（台架拿它当变异位，删掉就红）。
    /// ⚠ 截取的那一段只到**下一支臂的 `Err(e) =>` 为止**——整个 match 之后还有两处 `note_lost`，
    /// 拿"文件里还有 note_lost"当证据＝那颗尺永远绿（名册 411"恒真断言"在源码尺上的形状）。
    #[test]
    fn the_write_failure_branch_still_counts() {
        let src = include_str!("audit.rs");
        let after = src.split("Ok(mut f) =>").nth(1).expect("log() 里那颗 Ok(mut f) 分支没了（写作路径被改写？先补这颗尺再改代码）");
        let arm = after.split("Err(e) =>").next().unwrap();
        assert!(arm.contains("if let Err(e) = writeln!(f, \"{line}\")"), "⛔ 又回到 `let _ = writeln!`＝写失败静默（#117 本体）");
        assert!(arm.contains("note_lost"), "写行那支只 eprintln⛔ 记 lost");
    }

    /// C5（红队 2026-11-07 穿透⑤）守旗行为钉：持有期间别人 append（echo >> 的形状）＝拒、
    /// 删（del 的形状）＝拒、读（sys.readAudit 的形状）＝通；自己的柄照写；放柄后清理照通。
    /// 反向自证：`share_mode` 那行摘掉（回 std 缺省三让）＝前三格全翻盘＝本格红。
    #[cfg(windows)]
    #[test]
    fn live_trace_file_is_share_guarded_while_held() {
        let root = std::env::temp_dir().join(format!("vv-aguard-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("trace-2000-01-01.jsonl");
        fs::write(&p, "l1\n").unwrap();
        let mut held = open_guarded_append(&p).expect("守旗开档要开得起");
        assert!(OpenOptions::new().append(true).open(&p).is_err(), "持有期间别人开写（echo >> 的形状）要拒");
        assert!(fs::remove_file(&p).is_err(), "持有期间删（del 的形状）要拒");
        assert_eq!(fs::read_to_string(&p).unwrap(), "l1\n", "读面（sys.readAudit 那族）不能被连坐");
        writeln!(held, "l2").expect("自己的柄照写");
        drop(held);
        assert_eq!(fs::read_to_string(&p).unwrap(), "l1\nl2\n", "落盘内容两行的序");
        assert!(fs::remove_file(&p).is_ok(), "放柄后清理要通（⛔ 积尸）");
        let _ = fs::remove_dir_all(&root);
    }
}
