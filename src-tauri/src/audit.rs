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
 * `del /Q .vv\audit\trace-*.jsonl` 整本账没了（del 那枪自己的新账把档又建回来＝看着像没事）。
 * 修：**当日档由本进程持有打开且 share＝读/写让、删⛔ 让**（FILE_SHARE_READ|WRITE，⛔ DELETE）——
 * 别人 del/rename＝Access Denied；账本体照写（走自己这颗句柄），读面（sys.readAudit）照通。
 * ⚠ 为什么写位也让（2026-11-08 全量跑现读）：share 只放行读的话，**第二具壳/第二个窗口**在同一工程
 *   上的账全会开不了档（os error 32）＝丢账维报丢——护账护出丢账是本末倒置。append 造假那半不归
 *   share 管＝归 C6 的 MAC 链识别（伪造行进 legacy/bad 类，见下面那段；防删＝这颗闸的本职）。
 * 生产持柄表按 (root, day) 收、会话内⛔ 释放（跨天轮换后旧日档同护——柄数＝天数×工程数，可忽略）。
 * cfg(test) 每枪同旗**瞬开瞬关**（⛔ 持柄——测试根的 remove_dir_all 清不动＝TEMP 积尸）；
 * 行为钉＝下面那颗 cfg(windows) 格直打 `open_guarded_append`，真机钉＝红队探针 ④ 删账腿。
 * posix 无 share 旗＝护账这半是 Windows 专能（在案：posix 回到逐枪开直写）。
 */

/// 开当日账档的**守旗**开法（护账语义的唯一主人——生产持柄与测试瞬开都吃这颗）。
#[cfg(windows)]
fn open_guarded_append(path: &Path) -> std::io::Result<fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    // share_mode(3)＝READ|WRITE 让、DELETE ⛔ 让：这把柄活着时 del/rename 被 OS 拒；
    // 写位让＝第二个窗口/壳在同一工程上的账照进（防 append 造假归 C6 的 MAC 链，⛔ 这颗闸管）。
    OpenOptions::new()
        .create(true)
        .append(true)
        .share_mode(3)
        .open(path)
}

/// posix 无 share 旗——照直开（护账那半在 Windows；语义差在案）。
#[cfg(not(windows))]
fn open_guarded_append(path: &Path) -> std::io::Result<fs::File> {
    OpenOptions::new().create(true).append(true).open(path)
}

/// 生产持柄表（(root, day) → （活档， 链尾 mac, 我们已写到的档长））。⛔ cfg(test)——测试里持柄＝测试根清不掉。
#[cfg(not(test))]
static LIVE: Mutex<
    std::collections::BTreeMap<(std::path::PathBuf, String), (fs::File, String, u64)>,
> = Mutex::new(std::collections::BTreeMap::new());

/* ── 两进程/两壳共写同一颗日档的互踩面（KNOWN_ISSUES 二-7，2026-11-08 判）────────────────────
 * 旧形：prev 只在开柄那一拍 seed——本会话期间别的进程（另一具桌面壳／扩展壳宿主）续了行，
 * 我们拿缓存 prev 硬签 ⇒ 那一行起链断＝读侧**假 bad 风暴**（账没坏，读数撒谎说坏了）。
 * 裁决＝档长对账：档长还停在我们写到的那一拍 ⇒ 链尾就是我们手里的（快路，零 IO）；长过了 ⇒
 * 别人续过——尾行 mac 现读现认。链序层残余（读尾与落笔之间的发丝窗：两进程同读一尾、同签
 * 一 prev、各落一行＝链当场分叉——红队第五轮复验实测 184 行 4 链坏、首坏 agentRun）由
 * RT-27② 第二刀焊死：临界区整段收进跨进程追加锁（audit_append_lock），同档续行串成一条直线。 */

/// 追加前的链尾裁决：档长 ≠ 我们已知的那一拍 ⇒ 尾行现读现认；相等 ⇒ 快路。交回（该用的 prev，新档长）。
/// R452/#218・L6：metadata 问不出 ≠ 档没长——旧形 unwrap_or(known_len) 按没长处理＝拿陈旧
/// prev 硬签（H1 的单发版：他方续行后那一颗起链断）。问不出就按长过走重扫（长度用读盘字节数；
/// 读也败＝档真不在了，known_len 原地）。
fn adopt_tail_if_grew(path: &Path, prev: &str, known_len: u64) -> (String, u64) {
    match fs::metadata(&path).map(|m| m.len()) {
        Ok(cur) if cur == known_len => (prev.to_string(), known_len),
        Ok(cur) => (last_signed_mac_of(path), cur),
        Err(_) => (
            last_signed_mac_of(path),
            fs::read(path).map(|b| b.len() as u64).unwrap_or(known_len),
        ),
    }
}

/// R499／R498-B：换根让柄——把 `root` 名下所有活柄从 LIVE 整颗摘掉（File drop＝OS 放柄放锁）。
/// 病：LIVE 按 (root, day) 常开守旗柄跨枪复用，换根后旧根条目不摘 ⇒ 旧根 `.vv/audit/trace-*.jsonl`
/// 活柄把整颗目录锁死（DELETE ⛔ 让）——r498 真机探针五跑 witnessRemoved=false 实证（壳停才放）。
/// 摘柄零风险：同根换回时 `live.contains_key` miss ⇒ 现开新柄＋`last_signed_mac_of` 现认链尾
/// （与首开同路），链不断；retain 按根前缀整摘＝跨日条目一并清。
#[cfg(not(test))]
pub fn drop_root_handles(root: &Path) {
    let mut live = LIVE.lock().unwrap_or_else(|p| p.into_inner());
    let before = live.len();
    live.retain(|(r, _), _| r != root);
    if live.len() != before {
        eprintln!(
            "[vv-audit] 换根让柄：{} 名下 {} 颗活柄已放",
            root.display(),
            before - live.len()
        );
    }
}

/// 测试支＝no-op：LIVE 在测试构建不存在（上面那颗有意门——测试里持柄＝测试根清不掉）。
/// 生产摘柄行为由机制证格（guarded_handle_blocks_dir_delete_until_dropped）＋main.rs 接线锚
/// ＋真机探针第 12 断言（witnessRemoved）三头夹住。
#[cfg(test)]
pub fn drop_root_handles(_root: &Path) {}

/// 跨进程追加锁（RT-27② 链序层第二刀）：同一日档「读尾签→签→写」临界区锁在这颗**独立锁档**上——
/// std File::lock＝OS 字节锁（Windows＝LockFileEx 独占段；持者崩死 OS 收尸放锁，⛔ 永逸悬锁）。
/// ⛔ 锁日档本体：本体那套 share 旗语是护账（删⛔ 让／读写让），字节锁会跟写位让打架；
/// 另起 `append.lock`（名字⛔ 带 trace- 前缀／.jsonl 尾——seal/verify 的目录枚举只认 trace-*.jsonl）。
/// 残余照实：锁协议单边——扩展壳宿主续行不认这颗锁（两壳共认＝扩展线移交在案）；本锁焊死的是
/// **桌面多实例同档**那一族（RT-27② 的实证场景正脸）。丢锁＝丢这行账（note_lost），⛔ 无锁裸写。
fn audit_append_lock(dir: &Path) -> std::io::Result<fs::File> {
    let f = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .open(dir.join("append.lock"))?;
    f.lock()?;
    Ok(f)
}

/* ── C6（红队 2026-11-07 穿透⑥）：账行 MAC 链——伪造/删改的事后可识别 ─────────────
 * 威胁模型照实：agent 拿着已批 sys.exec 在同用户上下文里什么都能跑——同主体任意执行面前
 * 纯软件账⛔ 可能「防」，只能「识别＋抬门槛」。设计边界说在前：
 *   ① 钥匙在**工程外**（%APPDATA%/verilog-visualizer/audit-mac.key，首用自造 32 字节
 *     BCrypt 随机）⇒ `del .vv\audit\*` 那族工程内动作够不着它；够得着它的（读钥匙重签
 *     整本账）＝同主体天花板，在案⛔ 吹防得住。
 *   ② 每行 `mac`＝HMAC-SHA256(key, prev_mac ‖ 本行去 mac 的规范化串) 前 16 hex——行内改字、
 *     抽行、换序、往**签过名的档**里续伪造签名行 ⇒ readAudit 的 integrity 里现形
 *     （verified/legacy/bad 三分；bad 行⛔ 进 lines＝账本⛔ 照单念伪件，盘上原档还在＝取证照留）。
 *   ③ 倒填日期（档名日 > 今天）＝整档 bad（红队那颗 2099 伪档的正脸）。
 *   ④ unsigned 行＝legacy 类照服务但标出——扩展壳还没签（两壳同批归前端线）与升级前旧账都在
 *     这类；残余面照实：**过去日期＋全 unsigned** 的伪造档、以及经写位让续进**活档**的 unsigned
 *     行（share 让写＝多窗口同工程的命）仍混得进 legacy——封死它要两壳同签＋续行强制签（移交在案）。
 *     mac 是第 11 颗字段（字段名册两壳对账会先在扩展壳那侧红＝合同信号）。
 * HMAC 造法＝RFC 2104 套 sha2（sha2 已是直依＝user.* 脚本指纹那家；⛔ 手写 hash 本体；
 * RFC 4231 标准向量在测试里钉着）。
 */

/// RFC 2104 HMAC-SHA256（key 超 64 字节先折 sha256——RFC 原文那一支）。
fn hmac_sha256_hex(key: &[u8], msg: &[u8]) -> String {
    use sha2::Digest as _;
    let mut k = [0u8; 64];
    if key.len() > 64 {
        let d = sha2::Sha256::digest(key);
        k[..32].copy_from_slice(&d);
    } else {
        k[..key.len()].copy_from_slice(key);
    }
    let mut ipad = [0x36u8; 64];
    let mut opad = [0x5cu8; 64];
    for i in 0..64 {
        ipad[i] ^= k[i];
        opad[i] ^= k[i];
    }
    let mut inner = sha2::Sha256::new();
    inner.update(ipad);
    inner.update(msg);
    let ih = inner.finalize();
    let mut outer = sha2::Sha256::new();
    outer.update(opad);
    outer.update(ih);
    format!("{:x}", outer.finalize())
}

/// 32 字节真随机（钥匙首造用）。Windows＝BCryptGenRandom（系统 RNG）；posix＝/dev/urandom。
fn random_32() -> Option<Vec<u8>> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Security::Cryptography::{
            BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        };
        let mut buf = vec![0u8; 32];
        // hAlgorithm＝null＋SYSTEM_PREFERRED＝系统默认 RNG；NTSTATUS 0＝成功
        let st = unsafe {
            BCryptGenRandom(
                std::ptr::null_mut(),
                buf.as_mut_ptr(),
                32,
                BCRYPT_USE_SYSTEM_PREFERRED_RNG,
            )
        };
        if st == 0 {
            Some(buf)
        } else {
            None
        }
    }
    #[cfg(not(windows))]
    {
        // N7（02-host-rust）：/dev/urandom 永不 EOF——`fs::read` 要读到 EOF 才收＝非 Windows 构建
        // 上首用 MAC 钥匙即无限读＋内存无限涨。改 `File::open`＋`read_exact` 定量取 32 字节即回
        // （同仓正例＝mcpserver.rs 管名 nonce 的随机支）。
        use std::io::Read as _;
        let mut buf = [0u8; 32];
        std::fs::File::open("/dev/urandom")
            .and_then(|mut f| f.read_exact(&mut buf))
            .ok()
            .map(|_| buf.to_vec())
    }
}

/// MAC 钥匙的唯一来路（**工程外**——⛔ 进工程目录＝agent 的工程内动作就够得着它）。
/// `VV_AUDIT_MAC_KEY`＝部署/测试的覆盖口。解不出/造不出＝本进程走 unsigned（eprintln 一声，⛔ 静默降级）。
static MAC_KEY: std::sync::OnceLock<Option<Vec<u8>>> = std::sync::OnceLock::new();
fn mac_key() -> Option<&'static [u8]> {
    MAC_KEY
        .get_or_init(|| {
            let path = std::env::var_os("VV_AUDIT_MAC_KEY")
                .map(std::path::PathBuf::from)
                .or_else(|| {
                    std::env::var_os("APPDATA").map(|a| {
                        std::path::PathBuf::from(a)
                            .join("verilog-visualizer")
                            .join("audit-mac.key")
                    })
                });
            let Some(p) = path else { return None };
            if let Ok(b) = fs::read(&p) {
                if b.len() >= 32 {
                    return Some(b[..32].to_vec());
                }
            }
            let fresh = random_32()?;
            if let Some(parent) = p.parent() {
                fs::create_dir_all(parent).ok()?;
            }
            match fs::write(&p, &fresh) {
                Ok(()) => Some(fresh),
                Err(e) => {
                    eprintln!(
                        "[vv-audit] MAC 钥匙落盘失败（{}: {e}）——本会话账行走 unsigned",
                        p.display()
                    );
                    None
                }
            }
        })
        .as_deref()
}

/// 一颗档的链尾 mac：从末行**往前**扫到第一颗带 mac 的行＝它（roll 尾按读侧同规续 chainFrom）。
/// R452/#218・H1（R451 审查批）：旧形只看末行——尾行无签（他方壳宿主续行）或撕裂残行 ⇒ 交回
/// 空串＝写侧链从空重起，而读侧 verify_day 的 prev 只在 verified 行上推进、任何情形不回空 ⇒
/// 之后每颗桌面带签行全按上一颗 verified 的 prev 重算＝**整段级联冤判 bad**（账没坏、读数撒谎；
/// RT-27/4981a92「采纳带签尾」只扫了有签尾这张脸，无签/撕裂尾反而被改写成必断）。前扫＝写侧
/// prev 与读侧链推进到同一处。档不在/全无签＝空串＝链从这重起（照旧）。
fn last_signed_mac_of(path: &Path) -> String {
    let Ok(raw) = fs::read_to_string(path) else {
        return String::new();
    };
    for l in raw.lines().rev() {
        if l.trim().is_empty() {
            continue;
        }
        // 撕裂/异形尾行：跳过续扫（拿它当链尾＝空串重起＝级联冤判）
        let Ok(v) = serde_json::from_str::<Value>(l) else {
            continue;
        };
        // 无签尾行：跳过续扫（同上）
        let Some(existing) = v.get("mac").and_then(|m| m.as_str()).map(|s| s.to_string()) else {
            continue;
        };
        if v.get("ref").and_then(|r| r.as_str()) == Some("audit.roll") {
            return v
                .get("chainFrom")
                .and_then(|c| c.as_str())
                .map(|s| s.to_string())
                .unwrap_or(existing);
        }
        return existing;
    }
    String::new()
}

/// 给一颗账行签名（在 `log_digest` 里收）。canonical＝去 mac 前的 serde 紧凑串（字母序＝读侧重算同形）。
fn sign_line(key: &[u8], prev: &str, line: &Value) -> String {
    hmac_sha256_hex(key, format!("{prev}{}", line).as_bytes())[..16].to_string()
}

/// readAudit 的完整性判（C6 的读面）：三分 verified/legacy/bad＋整档倒填日期判 bad。
/// 交回（能上桌的行, 完整性读数）；bad 行⛔ 进 lines（⛔ 照单念伪件）。钥匙缺席＝签名行按 legacy 服务
/// 且 `keyPresent:false`（⛔ 冤枉——钥匙丢过的机器上旧账全判 bad 是把事故报成攻击）。
/// RT-08⑤（2026-11-08 收口裁断）：**封档在册的工程**（sealed.json 验签过）＝strict——任何无签行＝bad
/// （封后写必须带签；两壳同签同验，扩展壳那半前端线同批）；未封＝旧版宽松（无签行＝legacy 照服务）。
pub fn verify_day(root: &Path, raw: &str, day: &str) -> (Vec<Value>, Value) {
    let key = mac_key();
    let strict = seal_marker_ok(root);
    let future = day > today().as_str();
    // RT-30 日档钉（封档 v2）：**比封档日早**的日档必须在封档名册且尾签一致——名册外的过去日
    // （偷钥匙离线造档的精确形状）/在册被改（尾签对不上）⇒ 整档 bad 一行不上桌。
    // 名册被碰（registryMac 对不上）＝钉不了 ⇒ 读数亮 sealRegistry:"tampered"（在场才带），行照链规走。
    let registry = if strict {
        seal_registry(root, key)
    } else {
        SealRegistry::None
    };
    let pin_all_bad = match &registry {
        SealRegistry::V2 { sealed_date, days } if day < sealed_date.as_str() => {
            match days.get(day) {
                Some(tail) => tail_mac_of_text(raw) != *tail,
                None => true,
            }
        }
        _ => false,
    };
    let mut prev = String::new();
    let (mut verified, mut legacy, mut bad) = (0usize, 0usize, 0usize);
    let mut first_bad: Option<usize> = None;
    let mut served: Vec<Value> = Vec::new();
    for (i, l) in raw.lines().filter(|l| !l.trim().is_empty()).enumerate() {
        let Ok(mut v) = serde_json::from_str::<Value>(l) else {
            bad += 1;
            if first_bad.is_none() {
                first_bad = Some(i);
            }
            continue;
        };
        if future || pin_all_bad {
            bad += 1;
            if first_bad.is_none() {
                first_bad = Some(i);
            }
            continue;
        }
        // audit.roll 行（扩展壳日档 500 帽的滚动标记——两壳共写同一颗 .vv 时桌面读得到）＝
        // **链重起声明**：本身按 prev='' 验；验过＝链从 `chainFrom`（被切段末行 mac）续——
        // ⛔ 按常规行 prev 续验＝断点连锁全 bad（把扩展壳滚过的档整本念成伪件）。无 chainFrom 的
        // 旧滚动行＝prev 落该行 mac（旧行为，断点照实）。与扩展壳 verifyDayText 的 audit.roll 支逐字同判。
        if v.get("ref").and_then(|r| r.as_str()) == Some("audit.roll") {
            let Some(roll_mac) = v.get("mac").and_then(|m| m.as_str()).map(|s| s.to_string())
            else {
                if strict {
                    bad += 1;
                    if first_bad.is_none() {
                        first_bad = Some(i);
                    }
                } else {
                    legacy += 1;
                    served.push(v);
                }
                continue;
            };
            let Some(k) = key else {
                legacy += 1;
                served.push(v);
                continue;
            };
            if let Some(o) = v.as_object_mut() {
                o.remove("mac");
            }
            let expect = sign_line(k, "", &v);
            if expect == roll_mac {
                verified += 1;
                prev = v
                    .get("chainFrom")
                    .and_then(|c| c.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| roll_mac.clone());
                served.push(v);
            } else {
                bad += 1;
                if first_bad.is_none() {
                    first_bad = Some(i);
                }
            }
            continue;
        }
        let Some(mac) = v.get("mac").and_then(|m| m.as_str()).map(|s| s.to_string()) else {
            // RT-08⑤：封档后无签行＝篡改（⛔ legacy 通道照单收——伪造账后门）；未封＝legacy 照旧
            if strict {
                bad += 1;
                if first_bad.is_none() {
                    first_bad = Some(i);
                }
                continue;
            }
            legacy += 1;
            served.push(v);
            continue;
        };
        let Some(k) = key else {
            legacy += 1;
            served.push(v);
            continue;
        };
        if let Some(o) = v.as_object_mut() {
            o.remove("mac");
        }
        let expect = sign_line(k, &prev, &v);
        if expect == mac {
            verified += 1;
            prev = mac;
            served.push(v);
        } else {
            bad += 1;
            if first_bad.is_none() {
                first_bad = Some(i);
            }
        }
    }
    (served, {
        let mut integ = json!({
            "mode": "hmac-sha256-chain", "keyPresent": key.is_some(), "sealed": strict,
            "verified": verified, "legacy": legacy, "bad": bad, "rejected": bad,
            "firstBadLine": first_bad, "futureDated": future,
        });
        // RT-30：名册被碰＝钉级降级可见（在场才带——⛔ 动回包形状基准）
        if matches!(registry, SealRegistry::Tampered { .. }) {
            integ["sealRegistry"] = json!("tampered");
        }
        integ
    })
}

/* ── RT-08⑤（2026-11-08 收口裁断）：存量迁移封档＋封后无签＝篡改 ─────────────────────
 * 红队独立复跑第五枪：过去日的新档里混无签行＝legacy 通道照单读回＝伪造账最后一块后门。
 * 裁断三段：①存量迁移——首枪落账前把现存日档逐颗补签（解不动的行包 {"raw":…} 再签＝证据照留，
 *   ⛔ 丢行）；封档标记 `.vv/audit/sealed.json` 自带 hmac(key,"vv-audit-seal-v1")——只有钥匙持有人
 *   写得出它（⛔ 伪造标记开门）。
 * ②封后（`seal_marker_ok`＝strict）：零签名行的日档＝整档拒读；签名档里的无签行＝bad（⛔ 上桌）。
 * ③残余照实：标记被删/换掉＝退回 legacy 重迁（同主体天花板——标记与账档在宿主死后同级可读写；
 *   本闸抬的是「agent 经已批 sys.exec」那族：.vv/audit 已在 exec 黑名单＋活档守旗）。
 * 两壳同签同验＝同一把钥匙（%APPDATA%/verilog-visualizer/audit-mac.key；VV_AUDIT_MAC_KEY 覆盖口）——
 * 扩展壳那半归前端线同批（⛔ 各签一套）。
 */

/// 封档标记的验读（唯一判定点）：档在＋mac 字段＝hmac(key,"vv-audit-seal-v1") 前 16 hex 对得上。
/// 位置＝`.vv/audit-seal.json`（⛔ 进 trace 档目录——「当日档只有一颗」那族读数与逐行对账钉都在数目录）。
/// exec 黑名单的子串判（`.vv/audit`）照样罩住它。
fn seal_marker_ok(root: &Path) -> bool {
    let Ok(s) = fs::read_to_string(root.join(".vv").join("audit-seal.json")) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<Value>(&s) else {
        return false;
    };
    match (mac_key(), v.get("mac").and_then(|m| m.as_str())) {
        (Some(k), Some(m)) => hmac_sha256_hex(k, b"vv-audit-seal-v1")[..16] == *m,
        _ => false,
    }
}

static SEALED_ROOTS: std::sync::OnceLock<Mutex<Vec<std::path::PathBuf>>> =
    std::sync::OnceLock::new();

/// 首枪落账前的迁移闸（进程内一根一次）：标记验得过＝零事；没钥匙＝unsigned 降级照旧（在案）。
/// ⚠ 先记名再干活＝迁移里那颗 seal 账行走正常写路递归回本格＝当场放行（锁内一次真迁移）。
pub(crate) fn ensure_sealed(root: &Path) {
    {
        let set = SEALED_ROOTS.get_or_init(|| Mutex::new(Vec::new()));
        let mut g = set.lock().unwrap_or_else(|p| p.into_inner());
        if g.iter().any(|r| r == root) {
            return;
        }
        g.push(root.to_path_buf());
    }
    if seal_marker_ok(root) {
        // v1→v2 就地升级（RT-30）：行已全签＝零行改动，只把 days/registryMac 补进标记（幂等——
        // v2 验得过就零事；升级落一行 audit.seal 账＝真迁移事件）。
        let v = fs::read_to_string(root.join(".vv").join("audit-seal.json"))
            .ok()
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .and_then(|m| m.get("v").and_then(|x| x.as_u64()))
            .unwrap_or(1);
        if v < 2 {
            if let Some(key) = mac_key() {
                seal_now(root, key);
            }
        }
        return;
    }
    let Some(key) = mac_key() else { return };
    seal_now(root, key);
}

/// 迁移本体：现存 trace-*.jsonl 逐颗补签（无签解析行补 mac；解不动的包 raw 再签），写标记＋落一行 seal 账。
/// R452/#218・H2（R451 审查批）：迁移＝整档「读→截断重写」，与追加支的 write_all 同场竞速——
/// 旧形全程不取跨进程追加锁（ensure_sealed 又在追加锁之前调）⇒ 两窗首启同封时，对面持锁
/// append 的整行落进本侧截断窗被抹、对面 LIVE 缓存与盘面分叉 ⇒ 之后每行链断＝strict 下永久
/// bad（a4b316f/RT-27② 焊的是追加支，封档支漏在锁外）。修＝迁移整段收进同一颗 append.lock；
/// seal 账行（log_ref 的落账路要拿同一颗锁）必须在锁释放（drop 守卫）之后落——锁内递归
/// log_ref＝同进程自锁死（LockFileEx 同进程不同柄照样互斥）。
fn seal_now(root: &Path, key: &[u8]) {
    let dir = root.join(".vv").join("audit");
    // 异常恢复面④同款：工程根不在盘上 ⇒ ⛔ create_dir_all（复活被删目录）；锁落不下去＝本拍放弃封档。
    if root.exists() {
        let _ = fs::create_dir_all(&dir);
    }
    let _seal_guard = match audit_append_lock(&dir) {
        Ok(f) => f,
        Err(e) => {
            eprintln!(
                "[vv-audit] 封档迁移拿不到追加锁（{}: {e}）——本拍放弃封档，下颗落账再试",
                dir.display()
            );
            return;
        }
    };
    let mut sealed_files = 0usize;
    let mut day_pins: serde_json::Map<String, Value> = serde_json::Map::new(); // RT-30：封档钉名册（日→尾签）
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.filter_map(|e| e.ok()) {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.starts_with("trace-") || !name.ends_with(".jsonl") {
                continue;
            }
            let path = e.path();
            let Ok(raw) = fs::read_to_string(&path) else {
                continue;
            };
            let mut prev = String::new();
            let mut out = String::new();
            for l in raw.lines().filter(|l| !l.trim().is_empty()) {
                let mut v =
                    serde_json::from_str::<Value>(l).unwrap_or_else(|_| json!({ "raw": l }));
                // R450（2026-11-12 用户报障）：「解析成功但非对象」的行（两进程同档交织的撕裂残骸——
                // 半行尾巴被引号包住恰好是合法 JSON，实案 `"},:"`／`"verdict}"`）滑过上面的解析失败兜底，
                // 落到下方 `v["mac"]=` 对 Value::String 写键＝serde_json 当场 panic（启动封档即炸）。
                // 与解析失败行同待遇：包 raw 再补签（读侧 verify_day 不写键，本就无此病）。
                if !v.is_object() {
                    v = json!({ "raw": l });
                }
                // 滚动标记行（audit.roll）的两颗迁移特判（与读侧 verify_day 同尺，2026-11-08 移交④同批）：
                // ① 滚动行本身按 prev='' 补签（链重起声明——按 running prev 签＝验签必炸）；
                // ② 滚动行之后 prev＝chainFrom（被切段末行 mac）——照续 roll 自己的 mac＝
                //    紧跟其后的无签行被补签成 prev=roll.mac，读侧按 chainFrom 续验⇒冤判 bad。
                let is_roll = v.get("ref").and_then(|r| r.as_str()) == Some("audit.roll");
                let chain_from = v
                    .get("chainFrom")
                    .and_then(|c| c.as_str())
                    .map(|s| s.to_string());
                if let Some(existing) = v.get("mac").and_then(|m| m.as_str()).map(|s| s.to_string())
                {
                    prev = if is_roll {
                        chain_from.unwrap_or(existing)
                    } else {
                        existing
                    };
                } else {
                    let m = sign_line(key, if is_roll { "" } else { &prev }, &v);
                    v["mac"] = json!(m.clone());
                    prev = if is_roll { chain_from.unwrap_or(m) } else { m };
                }
                out.push_str(&serde_json::to_string(&v).unwrap_or_default());
                out.push('\n');
            }
            let wrote = !out.is_empty() && fs::write(&path, &out).is_ok(); // writeSites：审计账迁移回写（封档补签）
            if wrote {
                sealed_files += 1;
            }
            // 钉名册收**在场**的日档（读不进的那颗不入册＝它日后能被读时按「名册外的过去日」判 bad——宁严 ⛔ 漏）。
            // R452/#218・M2：名册只钉**真落盘**的尾签——旧形 fs::write 失败也照 insert 内存重写文的尾签
            // ⇒ 盘上原文与钉对不上＝该日整档永假 bad（把写失败的事故报成篡改的假严）。写不进＝不入册
            // （同「读不进」待遇）。out 空＝档本无有效行，钉空尾签与盘面一致（照旧）。
            if let Some(day) = name
                .strip_prefix("trace-")
                .and_then(|s| s.strip_suffix(".jsonl"))
            {
                if wrote || out.is_empty() {
                    day_pins.insert(day.to_string(), json!(tail_mac_of_text(&out)));
                }
            }
        }
    }
    let days_val = Value::Object(day_pins);
    let registry_mac = registry_mac(key, &days_val);
    // v2＝v1 全键（`mac` 语义不变＝扩展壳互认不断）＋`days`/`registryMac`（RT-30 日档钉）
    let marker = json!({ "v": 2, "at": now_iso().0, "files": sealed_files, "days": days_val, "registryMac": registry_mac, "mac": hmac_sha256_hex(key, b"vv-audit-seal-v1")[..16] });
    let _ = fs::write(
        root.join(".vv").join("audit-seal.json"),
        format!("{marker}\n"),
    ); // writeSites：封档标记（审计通道的证，⛔ 工程作品）
    drop(_seal_guard); // H2：先放锁再落账——log_ref 的落账路要拿同一颗 append.lock（锁内递归＝自锁死）
                       // seal 账行只在真迁过档才落（全新工程＝标记一写就是封档态，首行本身就带签＝无需多说一句）
    if sealed_files > 0 {
        log_ref(
            root,
            "audit",
            "audit.seal",
            "auto",
            0,
            &trace_id(),
            &json!({ "files": sealed_files }),
            Some("存量账迁移封档：现存日档补签＋封档标记落盘（RT-08⑤）"),
            "desktop",
            "host",
        );
    }
}

/* ── RT-30（红队 2026-11-08）：封档 v2＝日档钉 ─────────────────────────────────────────
 * 破了什么：钥匙档在 agent 可读域（sys.exec 以用户身份 type 即得）⇒ 偷钥匙→离线按 sign_line 造
 * **带真签**的伪账→植一颗「过去日」新档（prev='' 链头自洽）→verify 重算必过＝verified 上桌。
 * 钉法：封档标记升 v2——把封档那一刻**现存日档的尾签**钉进标记（`days: {日: 尾签}`＋`registryMac`
 * 覆盖名册本体）；读侧 strict 下多一条：**比封档日早的日档必须在册且尾签一致**——名册外的过去日
 * （红队那颗的精确形状）整档 bad；在册而内容被改＝尾签对不上＝bad。
 * 兼容：`mac` 字段语义不变（常量的 hmac——扩展壳 sealMarkerOk 只比这颗，v2 的多余键它不看＝
 * 两壳封档互认不断）；扩展壳的 v2 镜像（写 v2＋读侧同尺）归移交。v1 封档在 ensure_sealed 里
 * 就地升级（现存行已全签＝零行改动，只换标记）。
 * 残余（照实）：持钥匙者连名册一起重签仍破得了（同主体天花板——RT-30 的本体「钥匙可读域」
 * 靠 RT-33① 堵无声搬运通道＋本级抬门槛，⛔ 吹防得住同主体定向攻击）；registryMac 被碰＝
 * 读侧 integrity 亮 `sealRegistry:"tampered"`（钉级降级可见，⛔ 静默关门）。 */
fn seal_registry(root: &Path, key: Option<&[u8]>) -> SealRegistry {
    let Ok(s) = fs::read_to_string(root.join(".vv").join("audit-seal.json")) else {
        return SealRegistry::None;
    };
    let Ok(v) = serde_json::from_str::<Value>(&s) else {
        return SealRegistry::None;
    };
    if v.get("v").and_then(|x| x.as_u64()).unwrap_or(1) < 2 {
        return SealRegistry::None; // v1＝无钉（升级路由在 ensure_sealed）
    }
    let sealed_date = v
        .get("at")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .chars()
        .take(10)
        .collect::<String>();
    let days: std::collections::BTreeMap<String, String> = v
        .get("days")
        .and_then(|d| d.as_object())
        .map(|o| {
            o.iter()
                .filter_map(|(k, x)| x.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default();
    let expect = key.map(|k| registry_mac(k, &v.get("days").cloned().unwrap_or(json!({}))));
    match (v.get("registryMac").and_then(|x| x.as_str()), expect) {
        (Some(got), Some(want)) if got == want => SealRegistry::V2 { sealed_date, days },
        (Some(_), Some(_)) => SealRegistry::Tampered { sealed_date }, // 名册 mac 对不上＝名册被碰过
        _ => SealRegistry::None,
    }
}

/// 名册完整性 mac（正本一处）：hmac(key, "vv-audit-seal-v2-registry|"‖canonical(days)) 前 16hex。
fn registry_mac(key: &[u8], days: &Value) -> String {
    hmac_sha256_hex(
        key,
        format!(
            "vv-audit-seal-v2-registry|{}",
            serde_json::to_string(days).unwrap_or_default()
        )
        .as_bytes(),
    )[..16]
        .to_string()
}

enum SealRegistry {
    None,
    V2 {
        sealed_date: String,
        days: std::collections::BTreeMap<String, String>,
    },
    Tampered {
        sealed_date: String,
    },
}

/// 一段日档文本的尾签（封档钉钉的就是它——空档/全未签＝""）。
fn tail_mac_of_text(raw: &str) -> String {
    for l in raw.lines().rev() {
        if l.trim().is_empty() {
            continue;
        }
        return serde_json::from_str::<Value>(l)
            .ok()
            .and_then(|v| v.get("mac").and_then(|m| m.as_str()).map(|s| s.to_string()))
            .unwrap_or_default();
    }
    String::new()
}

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
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
            y,
            m,
            d,
            t / 3600,
            (t % 3600) / 60,
            t % 60
        ),
        // R374：档名日期＝**本地**日（用户的今天）——原 civil_from_days 是 UTC 日，0-8 点（UTC+8）
        // trace-<UTC 日> 与闸/人念的「今天」错位一天（r338 真机闸咬出）；ts 仍是 UTC 瞬时（Z 形不变）。
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string(),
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
                    let shape = if let Some(s) = v.as_str() {
                        format!("str:{}", s.len())
                    } else {
                        vshape(v).to_string()
                    };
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
    format!(
        "{:016x}",
        fnv1a64(crate::gates::canon_contract(&contract).as_bytes())
    )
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
pub fn log(
    root: &Path,
    tool: &str,
    verdict: &str,
    ms: u128,
    trace: &str,
    args: &Value,
    note: Option<&str>,
    subject: &str,
    channel: &str,
) {
    log_ref(
        root, tool, tool, verdict, ms, trace, args, note, subject, channel,
    );
}

/// 同 `log`，只多交一颗 `ref_name`（R310）：扩展壳那行 agent 姿态是 `tool:"host.agentRun"` ＋
/// `ref:"agent.posture"` **两列不同值**（R188 定的：`ref` 说"这一行念的是哪件事"），而上面那颗把两列
/// 折成同一颗 ⇒ 桌面想落同一行事实就得要这个入口。⚠ 账本的字段名册⛔ 因此变（还是那十颗键），
/// 变的只是 `ref` 那一列填什么。
#[allow(clippy::too_many_arguments)]
pub fn log_ref(
    root: &Path,
    tool: &str,
    ref_name: &str,
    verdict: &str,
    ms: u128,
    trace: &str,
    args: &Value,
    note: Option<&str>,
    subject: &str,
    channel: &str,
) {
    log_digest(
        root,
        tool,
        ref_name,
        verdict,
        ms,
        trace,
        &digest_of(args),
        note,
        subject,
        channel,
    );
}

/* ── N12（02-host-rust）：审计账的滚动帽 ─────────────────────────────────────────
 * 账只增不剪＝忙日几十 MB 后 sys.selfCheck／sys.readAudit 每次全量扫当日档（读侧只认主档那颗名字）。
 * 修＝写侧滚动：落笔前查当日档大小，超帽把满档改名 roll 成 `trace-<日>.N.jsonl`（N=1..3 递增；
 * 全满时 roll 前删同名 .3＝roll 档至多三颗，盘占用有界）。「今天那颗名字恒定可读」的语义不变——
 * 主档恒 `trace-<日>.jsonl`（chrono::Local＝用户的今天），roll 只是把满档让位；读侧 selfCheck/
 * readAudit 只读主档＝roll 后天然变小，⛔ 读侧加扫描。链语义：被切段连同整条 MAC 链整体搬进
 * roll 档、新主档从空链起——读侧逐档验链各自自洽（seal 迁移枚举 trace-*.jsonl 会连 roll 档一起
 * 过一遍，行都带签＝零改动；名册多出的 `<日>.N` 钉键按**档名**派生、读侧只按**请求日**查询＝惰性）。
 */
/// 滚动帽（字节）。同族裁量：账档大到几十 MB 就把 selfCheck 的全量扫盘拖慢——8MB 是「一天真忙」
/// 与「账成了盘洞」的分界（读帽 SOURCE_READ_CAP_BYTES 的 4 倍＝单档账行数仍以千计）。
const AUDIT_ROLL_BYTES: u64 = 8 * 1024 * 1024;

/// 滚动本体：把当日满档 `path` 改名让位。交回是否滚成——滚不成（多半他壳持柄：守旗柄 DELETE
/// ⛔ 让＝改名被 OS 拒）＝调用方照旧写满档（账行照记，帽下拍再试）。⛔ 在跨进程追加锁内调用
/// （rename 与他壳 append 竞速的窗口收口）；生产路的调用方负责先丢自己的活柄。
fn roll_audit_day(dir: &Path, path: &Path) -> bool {
    let Some(stem) = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|n| n.strip_suffix(".jsonl").unwrap_or(n).to_string())
    else {
        return false;
    };
    // roll 名 .1/.2/.3 递增占位；全满＝roll 前删同名 .3（Windows rename ⛔ 盖已有档，先删才占得回）
    let target = (1..=3)
        .map(|n| dir.join(format!("{stem}.{n}.jsonl")))
        .find(|p| !p.exists())
        .unwrap_or_else(|| {
            let p = dir.join(format!("{stem}.3.jsonl"));
            let _ = fs::remove_file(&p);
            p
        });
    match fs::rename(path, &target) {
        Ok(()) => {
            eprintln!(
                "[vv-audit] 当日账档超帽——满档让位 {} → {}",
                path.display(),
                target.display()
            );
            true
        }
        Err(e) => {
            eprintln!(
                "[vv-audit] 账档滚动没滚成（{} → {}: {e}）——照旧写满档，下拍再试",
                path.display(),
                target.display()
            );
            false
        }
    }
}

/// 同 `log_ref`，只把 argsDigest 的算法让给调用方（C8：sys.exec 的命令摘要＝「形状＋sha256 头＋
/// 首行命令名」的专项脸——2026-11-08 裁断：记摘要不存全文；隐私纪律「⛔ 记原值」管文件正文，
/// 命令行是审批卡已向用户全文展示过的那颗串＝摘要不过线）。
/// 其余调用方照走 `log`／`log_ref`（digest_of 的形状学是 argsDigest 的正本）。
#[allow(clippy::too_many_arguments)]
pub fn log_digest(
    root: &Path,
    tool: &str,
    ref_name: &str,
    verdict: &str,
    ms: u128,
    trace: &str,
    digest: &str,
    note: Option<&str>,
    subject: &str,
    channel: &str,
) {
    let (ts, day) = now_iso();
    let mut line = json!({
        "ts": ts, "traceId": trace, "tool": tool, "ref": ref_name,
        "subject": subject, "channel": channel, "verdict": verdict,
        "ms": ms as f64 / 1000.0, "argsDigest": digest,
        "configHash": config_hash(root), "note": note.unwrap_or(""),
    });
    let dir = root.join(".vv").join("audit");
    // 异常恢复面④（2026-11-08 崩溃/外部删改批）：工程根本身**不存在**了（会话开着时被删/被改名）⇒
    // ⛔ create_dir_all——那颗会把用户刚删掉的工程目录又凭空建回来（幽灵复活＝带病运行）。
    // 这行账记 lost＋stderr 照丢（selfCheck 的丢账维能问到），目录不复活。
    // （边界：根位上站了颗**文件**＝另一张脸，照旧走 create_dir_all 失败那句「账目录建不出来」。）
    if !root.exists() {
        note_lost(&format!(
            "工程根不在盘上（{}）——这行账丢而不复活那颗目录",
            root.display()
        ));
        eprintln!("[vv-audit] 工程根不在盘上，这行账丢了（⛔ 复活被删目录）: {line}");
        return;
    }
    if fs::create_dir_all(&dir).is_err() {
        note_lost(&format!("账目录建不出来：{}", dir.display()));
        eprintln!("[vv-audit] 账目录建不出来，这行丢了: {line}");
        return;
    }
    let path = dir.join(format!("trace-{day}.jsonl"));
    // RT-08⑤：首枪落账前先迁移封档（⛔ 在 LIVE 开柄/seed 之前——补签改写后链尾才读得准）
    ensure_sealed(root);
    // RT-27② 链序层（红队第五轮复验残缺口）：「读尾→签→写」整段进跨进程追加锁——
    // adopt 到尾签与落笔之间的发丝窗就此焊死，两进程同档续行串成一条直线。
    // 锁随柄落（File drop＝OS 放锁）；生产支/测试支同罩。
    let _append_lock = match audit_append_lock(&dir) {
        Ok(f) => f,
        Err(e) => {
            note_lost(&format!("追加锁拿不到（{}: {e}）", dir.display()));
            eprintln!("[vv-audit] 追加锁拿不到，这行丢了: {line}");
            return;
        }
    };
    // C5：开档走守旗那一路（`open_guarded_append` 头上那段）——生产持柄复用，测试瞬开瞬关。
    // C6：能签就签（mac 字段）；**写成才推进链尾**——写失败而 prev 先走＝下一行链断成冤案。
    #[cfg(not(test))]
    {
        let mut live = LIVE.lock().unwrap_or_else(|p| p.into_inner());
        let key = (root.to_path_buf(), day.clone());
        // N12：落笔前查当日档大小，超帽先滚动。滚动要在**丢柄之后**（我们自己的守旗柄未放＝
        // Windows rename 必拒）与本颗追加锁内（rename 与他壳 append 竞速的窗口收口）；滚成＝
        // 重开的是空档（链从空起）、滚不成＝照旧写满档——两路都落到下面既有的「开柄＋seed
        // 链尾」一支（seed 会认出新档/认出他壳续的行），⛔ 第二套开柄。
        if fs::metadata(&path)
            .map(|m| !m.is_dir() && m.len() > AUDIT_ROLL_BYTES)
            .unwrap_or(false)
        {
            drop(live.remove(&key));
            roll_audit_day(&dir, &path);
        }
        if !live.contains_key(&key) {
            match open_guarded_append(&path) {
                Ok(fresh) => {
                    let len0 = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
                    live.insert(key.clone(), (fresh, last_signed_mac_of(&path), len0));
                }
                Err(e) => {
                    note_lost(&format!("开不了 {}: {e}", path.display()));
                    eprintln!("[vv-audit] 写不进 {}: {e}", path.display());
                    return;
                }
            }
        }
        let (f, prev, known_len) = live.get_mut(&key).expect("刚插过必在");
        // 二-7：档长过了我们写到的那一拍＝别人续过——链尾现读现认（⛔ 缓存 prev 硬签＝假 bad 风暴）。
        let (adopted, new_len) = adopt_tail_if_grew(&path, prev, *known_len);
        *prev = adopted;
        *known_len = new_len;
        let new_mac = mac_key().map(|k| {
            let m = sign_line(k, prev, &line);
            line["mac"] = json!(m.clone());
            m
        });
        // RT-27②（红队 2026-11-08）：**一行＝一颗 write_all**（整行含 \n 先拼进一颗缓冲）——
        // writeln! 的 write_fmt 分段落（正文与 \n 各一颗 WriteFile）＝两进程同档时字节级交织
        // （9/206 torn 实证：别人的整行插进我们的正文与换行之间）。append 模式下**单颗 WriteFile
        // 整块落 EOF＝不撕**（定位与写同一颗系统调用里完成）。
        let mut buf = line.to_string();
        buf.push('\n');
        if let Err(e) = f.write_all(buf.as_bytes()) {
            note_lost(&format!("写不进 {}: {e}", path.display()));
            eprintln!("[vv-audit] 这行写失败（{e}）: {line}");
        } else {
            if let Some(m) = new_mac {
                *prev = m;
            }
            *known_len += buf.len() as u64;
        }
        return;
    }
    #[cfg(test)]
    {
        // N12：测试支同帽（瞬开瞬关＝柄不在，rename 无阻碍）——滚成后 open_guarded_append
        // 建出的就是空的新档，本行落进新主档、签名从空链起。
        if fs::metadata(&path)
            .map(|m| !m.is_dir() && m.len() > AUDIT_ROLL_BYTES)
            .unwrap_or(false)
        {
            roll_audit_day(&dir, &path);
        }
        if let Some(k) = mac_key() {
            let m = sign_line(k, &last_signed_mac_of(&path), &line);
            line["mac"] = json!(m);
        }
    }
    #[cfg(test)]
    match open_guarded_append(&path) {
        Ok(mut f) => {
            // RT-27②：一行一颗 write_all（与生产支同形——分段写＝两进程字节级交织，在案）
            let mut buf = line.to_string();
            buf.push('\n');
            if let Err(e) = f.write_all(buf.as_bytes()) {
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
            assert!(
                got.contains(want),
                "{name}：形状串对不上 → {got}（期望含 {want}）"
            );
            for f in c["forbid"].as_array().unwrap() {
                let s = f.as_str().unwrap();
                assert!(!got.contains(s), "{name}：原值「{s}」进了账 → {got}");
            }
            let keys: Vec<&str> = got
                .split(',')
                .map(|p| p.split('=').next().unwrap())
                .collect();
            let mut want_keys: Vec<&str> = c["keys"]
                .as_array()
                .unwrap()
                .iter()
                .map(|k| k.as_str().unwrap())
                .collect();
            want_keys.sort();
            assert_eq!(keys, want_keys, "{name}：键名或顺序与夹具不符 → {got}");
        }
    }

    #[test]
    fn audit_line_has_the_same_field_names_as_the_extension_shell() {
        let root = std::env::temp_dir().join(format!("vv-audit-test-{}", trace_id()));
        fs::create_dir_all(&root).unwrap(); // 根要在（异常恢复面④起：根缺席＝落账拒复活它，⛔ 替测试白造）
        let args = json!({ "path": "a.v", "content": "module a; endmodule" });
        log(
            &root,
            "writeTextFile",
            "approved",
            1_500,
            "deadbeef",
            &args,
            Some("t"),
            "desktop",
            "ui",
        );
        let day = now_iso().1;
        let raw = fs::read_to_string(
            root.join(".vv")
                .join("audit")
                .join(format!("trace-{day}.jsonl")),
        )
        .expect("账行没落盘");
        let line: Value = serde_json::from_str(raw.lines().last().unwrap()).unwrap();
        for k in [
            "ts",
            "traceId",
            "tool",
            "ref",
            "subject",
            "channel",
            "verdict",
            "ms",
            "argsDigest",
            "configHash",
        ] {
            assert!(line.get(k).is_some(), "字段 {k} 缺席（与扩展壳账本分家了）");
        }
        assert_eq!(line["subject"], "desktop");
        assert!(line["argsDigest"].as_str().unwrap().contains("path=str:3"));
        assert!(
            !line["argsDigest"].as_str().unwrap().contains("module"),
            "⛔ 原值进账"
        );
        // R200／#128：这颗⛔ 再⛔ 是空串——键在场那把尺已经查了它三批，恒空照过。
        let hash = line["configHash"].as_str().unwrap();
        assert!(
            hash.len() == 16 && hash.chars().all(|c| c.is_ascii_hexdigit()),
            "configHash 形状塌了: {hash}"
        );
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
        assert_eq!(
            base,
            config_hash(&root),
            "同一份契约两次算⛔ 稳＝摘要里掺了别的东西（时戳/计数…）"
        );
        fs::write(
            root.join(".vv").join("api.json"),
            r#"{"kind":"vv-api-overlay","tools":{"fs.writeTextFile":{"surfaces":["mcp"]}}}"#,
        )
        .unwrap();
        let narrowed = config_hash(&root);
        assert_ne!(
            base, narrowed,
            "工程把 fs.writeTextFile 从 ui/mcp 裁成只剩 mcp 而摘要照旧＝账本从此看不出契约换过"
        );
        // **已声明**的窄：⛔ 进闸判定的字段⛔ 动摘要——工程写 `description` 会被折档整条忽略（那颗不在可覆盖名册里），
        // 写 `timeoutMs` 会进契约但⛔ 进摘要（扩展壳那颗 canon 也没它，且 #121 登记它全仓零消费点）。
        // 这条不是偷懒：改一句注释就刷一屏新串，读账的人再也分不成组。
        fs::write(
            root.join(".vv").join("api.json"),
            r#"{"kind":"vv-api-overlay","tools":{"fs.writeTextFile":{"surfaces":["mcp"],"timeoutMs":1234,"description":"多写一句"}}}"#,
        )
        .unwrap();
        assert_eq!(
            narrowed,
            config_hash(&root),
            "⛔ 进判定的字段动了摘要＝按串分组这条读法作废"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// #117 两张造得出的脸：账目录建不出来、日档位置被占——每一次都是一行真没了。
    /// ⚠ 三张脸挤在**同一颗** `#[test]` 里是刻意的：`LOST`/`LAST_ERROR` 是全进程共享的，
    /// cargo 把不同 `#[test]` 开在不同线程上并行跑，拆成两颗就会互相顶掉那颗差值与那句柄
    /// （同档里其余臂⛔ 触发丢账，所以这颗独占计数器）。第三张脸见下面那颗源码尺。
    #[test]
    fn lost_lines_are_counted_not_swallowed() {
        let _coord = AUDIT_LOST_TEST_COORD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        let base = std::env::temp_dir().join(format!("vv-alost-{}", trace_id()));
        fs::create_dir_all(&base).unwrap();

        // 第一张脸：同名普通文件挡在根上，它底下的 `.vv/audit` 永远建不出来。
        let blocker = base.join("blocked");
        fs::write(&blocker, "x").unwrap();
        let before = channel_state(&blocker)["lost"].as_u64().unwrap();
        log(
            &blocker,
            "fs.readSource",
            "denied",
            10,
            "cafe0000",
            &json!({}),
            Some("t"),
            "desktop",
            "ui",
        );
        let st = channel_state(&blocker);
        assert_eq!(
            st["lost"].as_u64().unwrap() - before,
            1,
            "写失败被吞掉＝老账·#117 那颗老病（桌面一侧整格缺席）"
        );
        assert_eq!(st["ready"], json!(false), "目录压根没建出来而通道报在场");
        assert!(
            st["lastError"].as_str().unwrap().contains("账目录建不出来"),
            "只报颗数不说哪条路＝读者接着猜"
        );

        // 第二张脸：目录建得出来，但档名位置上站了一颗目录 ⇒ 开不了。
        let day = now_iso().1;
        let dir = base.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        fs::create_dir_all(dir.join(format!("trace-{day}.jsonl"))).unwrap();
        let before = channel_state(&base)["lost"].as_u64().unwrap();
        log(
            &base,
            "fs.readSource",
            "auto",
            10,
            "cafe0001",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        assert_eq!(
            channel_state(&base)["lost"].as_u64().unwrap() - before,
            1,
            "开档失败那颗数没进账"
        );
        assert!(channel_state(&base)["lastError"]
            .as_str()
            .unwrap()
            .contains("开不了"));
        assert_eq!(
            channel_state(&base)["pending"],
            json!(0),
            "桌面⛔ 缓冲：pending 必须是那颗「同形恒 0」而非漏填"
        );
        let _ = fs::remove_dir_all(&base);
        // 邻居纪律（2026-11-08 C8 批现读）：LOST/LAST_ERROR 是全进程共享的，本格刻意造了两笔丢账——
        // 收尾不归零＝同进程的 selfCheck 臂（verdict 吃 lost>0 那一维）被**别人的**丢账染红
        // （real_pipe 格全量跑红、单跑绿＝调度一歪就炸的实证）。锁内起点归零，锁内终点也归零。
        reset_lost_for_test();
    }

    /// 移交④读侧（2026-11-08）：audit.roll 行＝链重起声明——本身按 prev='' 验，链从 chainFrom 续。
    /// 场景＝两壳共写同一颗 .vv：扩展壳日档 500 帽滚过的档，桌面 readAudit 照读⛔ 连锁判 bad。
    /// 反向自证：摘掉 verify_day 的 audit.roll 特判＝滚动行按常规 prev 续验当场 bad＋后行连锁＝本格红。
    #[test]
    fn verify_day_follows_the_roll_markers_chain_from_reset() {
        let root = std::env::temp_dir().join(format!("vv-roll-{}", trace_id()));
        fs::create_dir_all(&root).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-roll：钥匙缺席的机器跳过签名面");
            return;
        };
        let mk = |tool: &str| {
            json!({
                "ts": "2026-11-08T01:02:03Z", "traceId": "roll0001", "tool": tool, "ref": tool,
                "subject": "agent", "channel": "mcp", "verdict": "auto", "ms": 0.1,
                "argsDigest": "", "configHash": "0000000000000000", "note": ""
            })
        };
        let mut signed = |prev: &str, mut line: Value| -> (String, String) {
            let mac = sign_line(k, prev, &line);
            line["mac"] = json!(mac);
            (format!("{line}"), mac)
        };
        let day = today();
        // l1（prev=''）→ l2（prev=mac1）→ 滚动标记（prev='' 签，chainFrom=mac2）→ l3（prev=mac2 续链）
        let (s1, mac1) = signed("", mk("sys.ping"));
        let (s2, mac2) = signed(&mac1, mk("sys.listTools"));
        let roll = {
            let mut r =
                json!({ "chainFrom": mac2, "ref": "audit.roll", "ts": "2026-11-08T01:02:04Z" });
            let m = sign_line(k, "", &r);
            r["mac"] = json!(m);
            format!("{r}")
        };
        let (s3, _) = signed(&mac2, mk("sys.readAudit"));
        let raw = format!("{s1}\n{s2}\n{roll}\n{s3}\n");
        let (served, integ) = verify_day(&root, &raw, &day);
        assert_eq!(
            integ["bad"],
            json!(0),
            "滚动行断链全消（chainFrom 续链）: {integ}"
        );
        assert_eq!(
            integ["verified"],
            json!(4),
            "滚动行本身也算真签（prev='' 验）: {integ}"
        );
        assert_eq!(served.len(), 4);
        // 伪造滚动行（mac 编不对）＝单行 bad，链⛔ 被它重置（prev 原地不动＝l3 照过）
        let badroll = {
            let mut r = json!({ "chainFrom": "0".repeat(16), "ref": "audit.roll", "ts": "2026-11-08T01:02:04Z" });
            r["mac"] = json!("f".repeat(16));
            format!("{r}")
        };
        let raw2 = format!("{s1}\n{s2}\n{badroll}\n{s3}\n");
        let (served2, integ2) = verify_day(&root, &raw2, &day);
        assert_eq!(integ2["bad"], json!(1), "伪造滚动行要现形: {integ2}");
        assert_eq!(
            integ2["verified"],
            json!(3),
            "伪滚动⛔ 续链（l3 照真链过）: {integ2}"
        );
        assert_eq!(served2.len(), 3);
        let _ = fs::remove_dir_all(&root);
    }

    /// 迁移×滚动交叉格：滚动标记后紧跟无签 legacy 行 ⇒ seal_now 给那颗补签的 prev 必须是
    /// chainFrom（⛔ roll 行自己的 mac）——否则读侧按 chainFrom 续验＝冤判 bad。
    /// 反向自证：摘 seal_now 的 ② 特判（prev 恒续该行 mac）＝迁移后读侧 bad=1＝本格红。
    #[test]
    fn seal_migration_signs_post_roll_legacy_lines_from_chain_from() {
        let root = std::env::temp_dir().join(format!("vv-rollmig-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-rollmig：钥匙缺席的机器跳过签名面");
            return;
        };
        let mk = |tool: &str| {
            json!({
                "ts": "2026-11-08T01:02:03Z", "traceId": "rollmg01", "tool": tool, "ref": tool,
                "subject": "agent", "channel": "mcp", "verdict": "auto", "ms": 0.1,
                "argsDigest": "", "configHash": "0000000000000000", "note": ""
            })
        };
        let mut l1 = mk("sys.ping");
        let mac1 = sign_line(k, "", &l1);
        l1["mac"] = json!(mac1);
        let mut roll =
            json!({ "chainFrom": mac1, "ref": "audit.roll", "ts": "2026-11-08T01:02:04Z" });
        let rm = sign_line(k, "", &roll);
        roll["mac"] = json!(rm);
        let legacy = mk("sys.listTools"); // 无签（旧版两壳混写留下的 legacy 行）
        let day = today();
        let file = dir.join(format!("trace-{day}.jsonl"));
        fs::write(&file, format!("{l1}\n{roll}\n{legacy}\n")).unwrap();
        seal_now(&root, k);
        let raw = fs::read_to_string(&file).unwrap();
        let (served, integ) = verify_day(&root, &raw, &day);
        // 迁移真迁过档 ⇒ 尾部多落一颗 audit.seal 账行（设计内——「真迁过才落」），共四行全真签。
        assert_eq!(
            integ["bad"],
            json!(0),
            "迁移后读侧零冤判（补签 prev＝chainFrom）: {integ}"
        );
        assert_eq!(
            integ["verified"],
            json!(4),
            "三行＋seal 账行全真签: {integ}"
        );
        assert_eq!(served.len(), 4);
        assert_eq!(
            served[3]["ref"],
            json!("audit.seal"),
            "尾行＝seal 账行（真迁过的证）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R450（用户报障 2026-11-12）：seal_now 封档支遇「解析成功但裸字符串」行（两进程同档交织的
    /// 撕裂残骸——半行尾巴被引号包住恰好是合法 JSON，实案 `"},:"`／`"verdict}"`）滑过 L381
    /// 解析失败兜底 ⇒ 对 Value::String 写 `v["mac"]` ⇒ serde_json 当场 panic
    /// （cannot access key "mac" in JSON string——`pnpm app` 启动即炸的实弹）。
    /// 尺＝与解析失败行同待遇：包 `{"raw": l}` 再补签，封过不炸、读侧零冤判。
    /// 反向自证：摘非对象兜底＝seal_now 在本夹具上当场 panic＝本尺红。
    #[test]
    fn seal_migration_wraps_parseable_non_object_lines_as_raw() {
        let root = std::env::temp_dir().join(format!("vv-r450-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-r450：钥匙缺席的机器跳过签名面");
            return;
        };
        let mk = |tool: &str| {
            json!({
                "ts": "2026-11-12T01:02:03Z", "traceId": "r450001", "tool": tool, "ref": tool,
                "subject": "agent", "channel": "mcp", "verdict": "auto", "ms": 0.1,
                "argsDigest": "", "configHash": "0000000000000000", "note": ""
            })
        };
        let mut l1 = mk("sys.ping");
        let mac1 = sign_line(k, "", &l1);
        l1["mac"] = json!(mac1);
        let torn = "\"verdict}\""; // 撕裂残骸：解析成功但裸字符串（实案 panic 触发行的形状）
        let legacy = mk("sys.listTools"); // 无签正常对象行（对照组：照常补签）
        let day = today();
        let file = dir.join(format!("trace-{day}.jsonl"));
        fs::write(&file, format!("{l1}\n{torn}\n{legacy}\n")).unwrap();
        seal_now(&root, k); // 病形在这当场 panic（用户报障的启动炸点）；修后须安全封过
        let raw = fs::read_to_string(&file).unwrap();
        assert!(
            raw.contains("\"raw\":\"\\\"verdict}\\\"\""),
            "裸字符串行须包 raw 保留: {raw}"
        );
        let (_served, integ) = verify_day(&root, &raw, &day);
        assert_eq!(
            integ["bad"],
            json!(0),
            "封过后读侧零冤判（三行＋seal 账行全真签）: {integ}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R452/#218・H1（R451 审查批）：写侧链尾裁决与读侧链推进不对称——尾行无签（他方壳宿主
    /// 续行）或撕裂残行时 last_signed_mac_of 只看末行交回空串＝写侧链从空重起，而读侧
    /// verify_day 的 prev 只在 verified 行上推进、任何情形不回空 ⇒ 那之后每颗桌面带签行全按
    /// 上一颗 verified 的 prev 重算＝**整段级联冤判 bad**（账没坏、读数撒谎；RT-27/4981a92
    /// 「采纳带签尾」只扫了有签尾这张脸，无签/撕裂尾反而被改写成必断）。修＝前扫：跳过无签/
    /// 撕裂尾行取最后一颗带签行（roll 尾按读侧同规续 chainFrom）——写侧 prev 与读侧链推进
    /// 到同一处。两张脸挤同一颗：无签尾＋撕裂尾。反向自证：摘前扫（退回只看末行）⇒ l3/l4
    /// 级联冤判＝本格红。
    #[test]
    fn an_unsigned_or_torn_tail_does_not_restart_the_signing_chain() {
        let root = std::env::temp_dir().join(format!("vv-r452h1-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-r452h1：钥匙缺席的机器跳过签名面");
            return;
        };
        let mk = |tool: &str| {
            json!({
                "ts": "2026-11-12T01:02:03Z", "traceId": "r4520001", "tool": tool, "ref": tool,
                "subject": "agent", "channel": "mcp", "verdict": "auto", "ms": 0.1,
                "argsDigest": "", "configHash": "0000000000000000", "note": ""
            })
        };
        let mut l1 = mk("sys.ping");
        let mac1 = sign_line(k, "", &l1);
        l1["mac"] = json!(mac1);
        let mut l2 = mk("sys.listTools");
        let mac2 = sign_line(k, &mac1, &l2);
        l2["mac"] = json!(mac2);
        let day = today();
        let file = dir.join(format!("trace-{day}.jsonl"));
        fs::write(&file, format!("{l1}\n{l2}\n")).unwrap();
        seal_now(&root, k); // 封档就位（marker v2）＋尾部落一颗 audit.seal 账行（链：l1→l2→seal）
        assert_eq!(
            last_signed_mac_of(&file).len(),
            16,
            "seal 账行带签在尾（夹具就位）"
        );
        // 脸①：第三方无签续行（他方壳宿主/旧版残骸）垫尾——strict 下它自己 bad（该的），
        // 但它⛔ 顶掉写侧的 prev：之后桌面落的 l3 必须接在 seal 账行的尾签上（前扫）。
        let mut bare = fs::OpenOptions::new().append(true).open(&file).unwrap();
        bare.write_all(b"{\"tool\":\"other.host\",\"note\":\"unsigned tail\"}\n")
            .unwrap();
        drop(bare);
        log(
            &root,
            "sys.readAudit",
            "auto",
            1,
            "r4520002",
            &json!({}),
            None,
            "agent",
            "mcp",
        );
        let raw = fs::read_to_string(&file).unwrap();
        let (_served, integ) = verify_day(&root, &raw, &day);
        assert_eq!(
            integ["bad"],
            json!(1),
            "只有无签行自己 bad，l3 ⛔ 级联冤判: {integ}"
        );
        assert_eq!(
            integ["verified"],
            json!(4),
            "l1/l2/seal/l3 四颗带签行全验过: {integ}"
        );
        // 脸②：撕裂残行（整行在但 JSON 断头）垫尾——同判：残行 bad，l4 照接前扫出的 l3 尾签。
        let mut bare2 = fs::OpenOptions::new().append(true).open(&file).unwrap();
        bare2
            .write_all(b"{\"tool\":\"other.host\",\"note\":\"tor\n")
            .unwrap();
        drop(bare2);
        log(
            &root,
            "sys.readAudit",
            "auto",
            1,
            "r4520003",
            &json!({}),
            None,
            "agent",
            "mcp",
        );
        let raw2 = fs::read_to_string(&file).unwrap();
        let (_served2, integ2) = verify_day(&root, &raw2, &day);
        assert_eq!(
            integ2["bad"],
            json!(2),
            "无签＋撕裂两颗 bad，带签行 ⛔ 连坐: {integ2}"
        );
        assert_eq!(
            integ2["verified"],
            json!(5),
            "l1-l4＋seal 五颗带签行全验过: {integ2}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R452/#218・H2 源码钉：seal_now 的锁序——迁移（整档「读→截断重写」）持跨进程追加锁
    /// （与追加支同一颗 append.lock——对面持锁 append 的整行落进本侧截断窗被抹＝丢行断链）；
    /// seal 账行（log_ref 的落账路自己要拿同一颗锁）必须在锁释放（drop 守卫）之后落——
    /// 锁内递归 log_ref＝同进程自锁死（LockFileEx 同进程不同柄照样互斥）。
    /// 反向自证：迁移摘锁（或 log_ref 挪回锁内——后者真机上脸＝挂死）＝本钉红。
    #[test]
    fn seal_migration_rewrites_under_the_append_lock_and_logs_the_seal_line_outside_it() {
        let src = include_str!("audit.rs");
        let body = src
            .split("fn seal_now(")
            .nth(1)
            .unwrap_or("")
            .split("\nfn ")
            .next()
            .unwrap_or("");
        assert!(
            !body.is_empty(),
            "seal_now 本体没找到（改名了？钉要跟着改）"
        );
        let lock_at = body
            .find("audit_append_lock")
            .expect("seal_now 迁移须持跨进程追加锁（#218 H2：截断重写与追加支竞速＝丢行断链）");
        let drop_at = body
            .find("drop(_seal_guard)")
            .expect("锁守卫须显式 drop＝seal 账行锁外落的形状（#218 H2）");
        let log_at = body.find("log_ref(").expect("seal 账行仍在 seal_now 尾部");
        assert!(
            lock_at < drop_at && drop_at < log_at,
            "锁序＝拿锁→迁移→drop 放锁→seal 账行；log_ref 进锁内＝同进程自锁死"
        );
    }

    /// R452/#218・M2：封档名册只钉**真落盘**的尾签——旧形 fs::write 失败的那颗也照 insert
    /// 内存重写文的尾签 ⇒ 盘上原文与钉对不上＝该日整档永假 bad（把写失败的事故报成篡改的
    /// 假严）。修＝写不进不入册（同「读不进」待遇：名册外的过去日，宁严，对的理由）。
    /// 夹具：share_mode(FILE_SHARE_READ) 独占一颗恒过去日档（读让写不让）⇒ seal_now 重写必败。
    /// 反向自证：摘 `wrote` 那颗条件＝失败日也入册＝本格红。
    #[test]
    fn a_day_that_fails_to_rewrite_is_not_pinned_in_the_seal_registry() {
        let root = std::env::temp_dir().join(format!("vv-r452m2-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-r452m2：钥匙缺席的机器跳过签名面");
            return;
        };
        let stale = "2001-01-01"; // 恒过去日（要被迁移重写的那颗）
        let now_day = today();
        fs::write(
            dir.join(format!("trace-{stale}.jsonl")),
            "{\"tool\":\"x\"}\n",
        )
        .unwrap();
        fs::write(
            dir.join(format!("trace-{now_day}.jsonl")),
            "{\"tool\":\"y\"}\n",
        )
        .unwrap();
        // Windows：读让写不让（FILE_SHARE_READ）⇒ seal_now 的 fs::read_to_string 过、fs::write 必败
        #[cfg(windows)]
        let _hold = {
            use std::os::windows::fs::OpenOptionsExt;
            fs::OpenOptions::new()
                .read(true)
                .write(true)
                .share_mode(1)
                .open(dir.join(format!("trace-{stale}.jsonl")))
                .unwrap()
        };
        seal_now(&root, k);
        let marker = fs::read_to_string(root.join(".vv").join("audit-seal.json")).unwrap();
        let v: Value = serde_json::from_str(marker.trim_end()).unwrap();
        let days = v["days"].as_object().expect("v2 标记带 days 名册");
        assert!(
            !days.contains_key(stale),
            "写不进的过去日 ⛔ 入名册（钉意图文＝该日永假 bad）: {marker}"
        );
        assert!(
            days.contains_key(now_day.as_str()),
            "写成功的今天照常在册: {marker}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 异常恢复面④（2026-11-08 崩溃批）：会话开着时工程根被删/改名 ⇒ 落账⛔ 把那颗目录**复活**——
    /// 这行记 lost 照丢。反向自证：摘 `!root.exists()` 那颗闸＝create_dir_all 把删掉的根又建回来
    /// ＝「根没被复活」那行当场红。同锁同收尾纪律（计数器全进程共享）。
    #[test]
    fn a_deleted_root_is_not_resurrected_by_the_ledger() {
        let _coord = AUDIT_LOST_TEST_COORD
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        let root = std::env::temp_dir().join(format!("vv-agone-{}", trace_id()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.v"), "module a; endmodule").unwrap();
        // 先正常落一枪（根在＝照写），再删根——同一颗 root 路径两种下落。
        log(
            &root,
            "sys.ping",
            "auto",
            1,
            "gone0001",
            &json!({}),
            None,
            "agent",
            "mcp",
        );
        assert!(root.join(".vv").join("audit").exists(), "根在时账目录照建");
        fs::remove_dir_all(&root).unwrap();
        reset_lost_for_test();
        log(
            &root,
            "sys.ping",
            "auto",
            1,
            "gone0002",
            &json!({}),
            None,
            "agent",
            "mcp",
        );
        assert!(
            !root.exists(),
            "删掉的工程根被落账复活＝带病运行（旧形 create_dir_all 就敢干这事）"
        );
        let st = channel_state(&root);
        assert_eq!(
            st["lost"].as_u64().unwrap(),
            1,
            "丢的那行要进计数（⛔ 无声）"
        );
        assert!(
            st["lastError"]
                .as_str()
                .unwrap_or_default()
                .contains("工程根不在盘上"),
            "丢因要说出哪条路: {st}"
        );
        reset_lost_for_test();
    }

    /// 二-7（KNOWN_ISSUES，2026-11-08 判）：两进程共写同一颗日档——别进程续了行而我们拿着开柄那拍的
    /// 旧 prev 硬签＝那一行起链断、读侧**假 bad**（账没坏、读数撒谎）。裁决件 adopt_tail_if_grew：
    /// 档长过了我们写到的那拍＝尾行现读现认。钉＝全场景链整档验＋旧形反证（拿旧 prev 硬签＝bad 当场现）。
    #[test]
    fn a_second_writers_line_no_longer_breaks_our_chain() {
        let root = std::env::temp_dir().join(format!("vv-2w-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let Some(k) = mac_key() else {
            eprintln!("vv-2w：钥匙缺席跳过签名面");
            return;
        };
        let day = today();
        let path = dir.join(format!("trace-{day}.jsonl"));
        let mk = |tool: &str| {
            json!({
                "ts": "2026-11-08T01:02:03Z", "traceId": "twow0001", "tool": tool, "ref": tool,
                "subject": "agent", "channel": "mcp", "verdict": "auto", "ms": 0.1,
                "argsDigest": "", "configHash": "0000000000000000", "note": ""
            })
        };
        // 我方第一行（prev=''）落盘；记下我们以为的档长。
        let mut a = mk("sys.ping");
        let mac_a = sign_line(k, "", &a);
        a["mac"] = json!(mac_a.clone());
        let s_a = format!("{a}\n");
        fs::write(&path, &s_a).unwrap();
        let (mut our_prev, mut our_len) = (mac_a.clone(), s_a.len() as u64);
        // 别进程续一行（它从盘上读到的尾＝mac_a——它的 prev 是对的）。
        let mut x = mk("sys.listTools");
        let mac_x = sign_line(k, &mac_a, &x);
        x["mac"] = json!(mac_x.clone());
        fs::write(&path, format!("{s_a}{x}\n")).unwrap(); // 盘上现在是 A→X
                                                          // 我方再落一行：裁决件先对账——档长过了 ⇒ 采纳 X 的 mac 当 prev。
        let (adopted, new_len) = adopt_tail_if_grew(&path, &our_prev, our_len);
        our_prev = adopted;
        our_len = new_len;
        let mut b = mk("sys.readAudit");
        let mac_b = sign_line(k, &our_prev, &b);
        b["mac"] = json!(mac_b.clone());
        fs::write(&path, format!("{s_a}{x}\n{b}\n")).unwrap();
        // 生产写路同序：写成才推进（prev＝mac_b、known_len 把 B 的字节也记上——含 \n）。
        our_prev = mac_b.clone();
        our_len += format!("{b}").len() as u64 + 1;
        let (_served, integ) = verify_day(&root, &fs::read_to_string(&path).unwrap(), &day);
        assert_eq!(
            integ["bad"],
            json!(0),
            "采纳链尾后＝整档全真（A→X→B）: {integ}"
        );
        assert_eq!(integ["verified"], json!(3), "{integ}");
        // 快路：档长没动＝续用我们手里的 prev（⛔ 每枪一次全档读）。
        let (fast, same_len) = adopt_tail_if_grew(&path, &our_prev, our_len);
        assert_eq!(fast, our_prev, "档长没动＝快路不重读");
        assert_eq!(same_len, our_len);
        // 反证：拿开柄那拍的旧 prev（mac_a）硬签 B——链断当场 bad＝这病真实存在过。
        let mut b_stale = mk("sys.readAudit");
        b_stale["mac"] = json!(sign_line(k, &mac_a, &b_stale));
        let (_s2, integ2) = verify_day(&root, &format!("{s_a}{x}\n{b_stale}\n"), &day);
        assert_eq!(
            integ2["bad"],
            json!(1),
            "旧 prev 硬签＝断链现形（旧形的假 bad 就长这样）: {integ2}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// #117 第三张脸：写失败（盘满／管道断）**在本机造不出正件**——⛔ 拿"造不出来"当没这回事。
    /// 退一步钉源码形状：那条分支必须还在记账（台架拿它当变异位，删掉就红）。
    /// ⚠ 截取的那一段只到**下一支臂的 `Err(e) =>` 为止**——整个 match 之后还有两处 `note_lost`，
    /// 拿"文件里还有 note_lost"当证据＝那颗尺永远绿（名册 411"恒真断言"在源码尺上的形状）。
    /// RT-27②：形状从 writeln! 换成 write_all（一行一颗 WriteFile＝两进程不撕）——钉跟着换形。
    #[test]
    fn the_write_failure_branch_still_counts() {
        let src = include_str!("audit.rs");
        let after = src
            .split("Ok(mut f) =>")
            .nth(1)
            .expect("log() 里那颗 Ok(mut f) 分支没了（写作路径被改写？先补这颗尺再改代码）");
        let arm = after.split("Err(e) =>").next().unwrap();
        assert!(
            arm.contains("if let Err(e) = f.write_all(buf.as_bytes())"),
            "⛔ 又回到 `let _ = write`＝写失败静默（#117 本体）"
        );
        assert!(arm.contains("note_lost"), "写行那支只 eprintln⛔ 记 lost");
    }

    /// RT-27② 防撕钉（红队实证 9/206 torn）：①源码形状＝一行一颗 write_all（writeln! 分段＝正文与 \n
    /// 两颗 WriteFile，两进程同档时别人整行插进我们那两颗之间）；②压力烟证＝双柄 2×3000 颗 1.5KB 行
    /// 对齐齐写，每行都要整颗可解析、且归得回写它的那家（撕一颗＝解析炸）。
    #[cfg(windows)]
    #[test]
    fn concurrent_appends_write_whole_lines_no_torn() {
        // ① 形状钉：生产支（LIVE 臂）与测试支都⛔ 回 writeln! 分段
        let src = include_str!("audit.rs");
        let digest = src.split("fn log_digest").nth(1).expect("log_digest 没了");
        assert!(
            !digest.contains("writeln!(f"),
            "账行落笔回到分段写＝撕行回潮（RT-27②）"
        );
        assert!(
            digest.matches("f.write_all(buf.as_bytes())").count() >= 2,
            "生产支与测试支都要单颗 write_all"
        );
        // 链序层形状钉：临界区进跨进程追加锁（只扫 log_digest 头＝首个 cfg(test) 之前的正段，
        // ⛔ 被本文件测试区里的同名字符串喂绿）。
        let head = digest.split("#[cfg(test)]").next().unwrap();
        assert!(
            head.contains("audit_append_lock(&dir)"),
            "跨进程追加锁被摘＝prev 撞车断链回潮（RT-27② 第二刀）"
        );
        // ② 压力烟证（双柄对齐齐写——append 单颗 WriteFile 整块落 EOF 的实证）
        let root = std::env::temp_dir().join(format!("vv-torn-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("trace-2000-01-02.jsonl");
        let mkline = |who: &str, i: usize| {
            let pad = "x".repeat(1400); // 1.5KB 行＝两颗 WriteFile 间的被抢窗放大到可见
            format!("{{\"who\":\"{who}\",\"i\":{i},\"pad\":\"{pad}\"}}")
        };
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let mut handles = Vec::new();
        for who in ["A", "B"] {
            let (pp, bb) = (p.clone(), barrier.clone());
            handles.push(std::thread::spawn(move || {
                let mut f = open_guarded_append(&pp).expect("守旗开柄");
                bb.wait();
                for i in 0..3000 {
                    let mut buf = mkline(who, i);
                    buf.push('\n');
                    f.write_all(buf.as_bytes()).unwrap();
                }
            }));
        }
        for h in handles {
            h.join().unwrap();
        }
        let text = fs::read_to_string(&p).unwrap();
        let mut counts = [0usize; 2];
        for (n, l) in text.lines().enumerate() {
            let v: Value = serde_json::from_str(l)
                .unwrap_or_else(|_| panic!("第 {n} 行被撕: {}", &l[..l.len().min(120)]));
            counts[if v["who"] == json!("A") { 0 } else { 1 }] += 1;
        }
        assert_eq!(counts, [3000, 3000], "两家各 3000 颗，一颗不撕一颗不丢");
        let _ = fs::remove_dir_all(&root);
    }

    /// RT-27② 链序层钉（红队第五轮复验的残缺口：两进程各缓存链尾、读尾与落笔间有发丝窗——
    /// 实测 184 行 4 链坏、首坏 agentRun）：**真两进程**同档高频续行 ⇒ 整档验零 bad、枪数零丢。
    /// 工人＝本测试二进制被 spawn（VV_AUDIT_WORKER_ROOT 在＝我是工人，打完即退，⛔ 进测试发现循环）。
    /// 反向自证：掐 audit_append_lock 里的 `f.lock()?`（锁档开着但不定锁＝摆设）⇒ 两工人
    /// prev 撞车＝整档验 bad>0 当场现形（184 行 4 坏那族病的显微镜版）。
    #[test]
    fn cross_process_appends_keep_one_linear_chain() {
        // 工人支：env 点名＝本进程是被 spawn 的工人——只打账，⛔ 走父档的 spawn 路
        if let Ok(wroot) = std::env::var("VV_AUDIT_WORKER_ROOT") {
            let n: u32 = std::env::var("VV_AUDIT_WORKER_N")
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or(150);
            let tag = std::env::var("VV_AUDIT_WORKER_TAG").unwrap_or_else(|_| "w".to_string());
            let wroot = std::path::PathBuf::from(wroot);
            for i in 0..n {
                log(
                    &wroot,
                    "sys.ping",
                    "auto",
                    1,
                    &format!("{tag}{i:04}"),
                    &json!({}),
                    None,
                    "desktop",
                    "mcp",
                );
            }
            return;
        }
        let root = std::env::temp_dir().join(format!("vv-xproc-{}", trace_id()));
        fs::create_dir_all(&root).unwrap();
        let Some(_k) = mac_key() else {
            eprintln!("vv-xproc：钥匙缺席的机器跳过签名面");
            return;
        };
        let exe = std::env::current_exe().unwrap();
        let spawn = |tag: &str| {
            std::process::Command::new(&exe)
                .args([
                    "--exact",
                    "audit::tests::cross_process_appends_keep_one_linear_chain",
                    "--nocapture",
                    "--test-threads=1",
                ])
                .env("VV_AUDIT_WORKER_ROOT", &root)
                .env("VV_AUDIT_WORKER_N", "150")
                .env("VV_AUDIT_WORKER_TAG", tag)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .unwrap()
        };
        let mut a = spawn("a");
        let mut b = spawn("b");
        assert!(
            a.wait().unwrap().success() && b.wait().unwrap().success(),
            "两工人自身要零报错"
        );
        let day = today();
        let raw = fs::read_to_string(
            root.join(".vv")
                .join("audit")
                .join(format!("trace-{day}.jsonl")),
        )
        .unwrap();
        let (lines, integ) = verify_day(&root, &raw, &day);
        assert_eq!(
            integ["bad"],
            json!(0),
            "两进程同档续行链必成一条直线（锁前＝prev 撞车断链现形）: {integ}"
        );
        let pings = lines
            .iter()
            .filter(|l| l["tool"] == json!("sys.ping"))
            .count();
        assert_eq!(
            pings, 300,
            "一枪一行零丢（bad 行⛔ 进 lines——断链在这也会矮一截）: {integ}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// C5（红队 2026-11-07 穿透⑤）守旗行为钉：持有期间删（del 的形状）＝拒、改名＝拒、
    /// 读（sys.readAudit 的形状）＝通、**别人 append 也通**（写位让＝第二个窗口/壳在同一工程上的账照进——
    /// append 造假归 C6 的 MAC 链识别，⛔ 这颗闸管）；自己的柄照写；放柄后清理照通。
    /// 反向自证：`share_mode` 那行摘掉（回 std 缺省三让）＝删/改两格翻盘＝本格红。
    #[cfg(windows)]
    #[test]
    fn live_trace_file_is_share_guarded_while_held() {
        let root = std::env::temp_dir().join(format!("vv-aguard-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("trace-2000-01-01.jsonl");
        fs::write(&p, "l1\n").unwrap();
        let mut held = open_guarded_append(&p).expect("守旗开档要开得起");
        assert!(fs::remove_file(&p).is_err(), "持有期间删（del 的形状）要拒");
        assert!(
            fs::rename(&p, dir.join("moved.jsonl")).is_err(),
            "持有期间改名（挪走账档的形状）要拒"
        );
        assert_eq!(
            fs::read_to_string(&p).unwrap(),
            "l1\n",
            "读面（sys.readAudit 那族）不能被连坐"
        );
        // 写位让（2026-11-08 全量跑现读定案）：⛔ 让＝第二具壳/窗口在同工程的账全丢＝护账护出丢账
        let mut other = OpenOptions::new()
            .append(true)
            .open(&p)
            .expect("别家写（多实例同工程）要通——append 造假归 MAC 链管");
        writeln!(other, "l-other").unwrap();
        drop(other);
        writeln!(held, "l2").expect("自己的柄照写");
        drop(held);
        assert_eq!(
            fs::read_to_string(&p).unwrap(),
            "l1\nl-other\nl2\n",
            "两家字节都全、序照真"
        );
        assert!(fs::remove_file(&p).is_ok(), "放柄后清理要通（⛔ 积尸）");
        let _ = fs::remove_dir_all(&root);
    }

    /// C6：HMAC 造法对公开向量钉（RFC 4231 TC1/TC2——TC2 的真值经 node crypto＋.NET 双参照核对
    /// ＝a0f14ba0…（⛔ 凭记忆背向量：背错过一次 5bdcc146，那对的是别颗文档的格）。
    #[test]
    fn hmac_sha256_matches_rfc4231_vectors() {
        assert!(
            hmac_sha256_hex(&[0x0bu8; 20], b"Hi There").starts_with("b0344c61d8db3853"),
            "RFC 4231 TC1"
        );
        assert!(
            hmac_sha256_hex(b"Jefe", b"what do ya want for nothing")
                .starts_with("a0f14ba018012b76"),
            "RFC 4231 TC2"
        );
    }

    /// C6 整链格：真钥匙真写两行 ⇒ 全 verified 上桌；改早行一个字 ⇒ **链断**（那行与后行全 bad、
    /// 全⛔ 上桌——抽改早行会断链正是这颗链的存在理由）；续一行伪造 mac ⇒ 单行 bad；
    /// 倒填日期档（2099＝红队那颗正脸）⇒ 整档 bad。
    /// 反向自证：verify_day 摘掉重算照单全收＝tamper 那两案全 legacy＝本格红。
    #[test]
    fn mac_chain_detects_tamper_forgery_and_future_dated_books() {
        let root = std::env::temp_dir().join(format!("vv-mac-{}", trace_id()));
        fs::create_dir_all(&root).unwrap(); // 根要在（异常恢复面④起：根缺席＝落账拒复活它，⛔ 替测试白造）
        log(
            &root,
            "fs.readSource",
            "auto",
            10,
            "cafe0002",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        log(
            &root,
            "fs.readSource",
            "auto",
            11,
            "cafe0003",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        let day = today();
        let path = root
            .join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl"));
        let raw = fs::read_to_string(&path).expect("账行没落盘");
        assert!(
            raw.contains("\"mac\":"),
            "钥匙在场的机器上账行要签名（不会静默降级）"
        );
        let (served, integ) = verify_day(&root, &raw, &day);
        assert_eq!(integ["verified"], json!(2), "两行真签全过：{integ}");
        assert_eq!(served.len(), 2);
        assert_eq!(integ["futureDated"], json!(false));
        // 改早行一个字 ⇒ 链断：两行全 bad、全⛔ 上桌
        let tampered = raw.replacen("\"verdict\":\"auto\"", "\"verdict\":\"denied\"", 1);
        let (served2, integ2) = verify_day(&root, &tampered, &day);
        assert_eq!(
            integ2["bad"],
            json!(2),
            "改早行＝链断，后行也坐不住：{integ2}"
        );
        assert!(served2.is_empty(), "bad 行⛔ 上桌");
        // 续一行伪造 mac（编不出真 mac）⇒ 单行 bad，前两行照过
        let mut forged = raw.clone();
        forged.push_str("{\"ts\":\"2026-11-08T00:00:00Z\",\"traceId\":\"deadbeee\",\"tool\":\"sys.selfCheck\",\"ref\":\"sys.selfCheck\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"0000000000000000\",\"note\":\"forged\",\"mac\":\"0000000000000000\"}\n");
        let (served3, integ3) = verify_day(&root, &forged, &day);
        assert_eq!(integ3["verified"], json!(2), "真签的照过：{integ3}");
        assert_eq!(integ3["bad"], json!(1), "伪造签名行要现形：{integ3}");
        assert!(
            served3
                .iter()
                .all(|l| l.get("note").and_then(|n| n.as_str()) != Some("forged")),
            "伪件不上桌"
        );
        // 倒填日期档＝整档 bad（不管行长什么样）
        let (_s4, integ4) = verify_day(&root, &raw, "2099-01-01");
        assert_eq!(integ4["futureDated"], json!(true));
        assert_eq!(integ4["bad"], json!(2), "倒填日期＝整档拒：{integ4}");
        let _ = fs::remove_dir_all(&root);
    }

    /// RT-08⑤（2026-11-08 收口裁断）：存量迁移封档＋封后无签＝篡改。
    /// 四格：①首枪触发迁移——旧无签行全补上 mac（解不动的包 raw 再签＝证据照留）、标记验签过；
    /// ②封后再冒一颗**全无签行的新日档**＝整档 bad 不上桌（伪造后门这格死）；
    /// ③已封档里续一颗无签行（echo>> 的形状）＝单行 bad、真签行照上桌；④假标记（mac 对不上）＝
    /// 不认＝退回宽松（残余在案：同主体删标记＝重迁洗白——本闸抬的是 agent 通道那族：exec 黑名单＋活档守旗）。
    /// 反向自证：摘掉 ensure_sealed 那行调用＝迁移不跑＝①②全翻＝本格红。
    #[test]
    fn seal_migration_signs_the_legacy_book_and_strict_mode_refuses_unsigned_after() {
        let root = std::env::temp_dir().join(format!("vv-seal-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let day = today();
        let legacy = "{\"ts\":\"2026-11-07T01:00:00Z\",\"tool\":\"fs.readSource\",\"verdict\":\"auto\"}\n{ 烂行半截\n";
        fs::write(dir.join(format!("trace-{day}.jsonl")), legacy).unwrap();
        // ① 首枪触发迁移（写面第一道）
        log(
            &root,
            "fs.readSource",
            "auto",
            10,
            "cafe0cea",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        let marker =
            fs::read_to_string(root.join(".vv").join("audit-seal.json")).expect("迁移后标记要在");
        let marker_mac = serde_json::from_str::<Value>(&marker).unwrap()["mac"]
            .as_str()
            .unwrap()
            .to_string();
        assert!(
            hmac_sha256_hex(mac_key().unwrap(), b"vv-audit-seal-v1").starts_with(&marker_mac),
            "标记 mac 要验得过"
        );
        let rewritten = fs::read_to_string(dir.join(format!("trace-{day}.jsonl"))).unwrap();
        for l in rewritten.lines().filter(|l| !l.trim().is_empty()) {
            let v: Value = serde_json::from_str(l).expect("迁移后每行可解析");
            assert!(
                v.get("mac").and_then(|m| m.as_str()).is_some(),
                "迁移后每行都带签：{l}"
            );
        }
        let (served_all, integ_all) = verify_day(&root, &rewritten, &day);
        assert_eq!(integ_all["sealed"], json!(true));
        assert_eq!(integ_all["bad"], json!(0), "迁移后的档全验过: {integ_all}");
        assert_eq!(
            integ_all["verified"].as_u64().unwrap() as usize,
            served_all.len(),
            "上桌的＝全验过的"
        );
        // ② 封后再冒一颗全无签行的新日档（红队第五枪的正脸）＝整档拒
        let forged =
            "{\"ts\":\"2020-01-01T00:00:00Z\",\"tool\":\"sys.selfCheck\",\"note\":\"forged\"}\n";
        let (served2, integ2) = verify_day(&root, forged, "2020-01-01");
        assert_eq!(integ2["bad"], json!(1), "封后无签行＝篡改: {integ2}");
        assert!(served2.is_empty(), "⛔ 上桌");
        // ③ 已封档里续一颗无签行（echo>> 的形状）＝单行 bad，真签行照上桌
        let mut extended = rewritten.clone();
        extended.push_str(
            "{\"ts\":\"2026-11-08T00:00:00Z\",\"tool\":\"sys.ping\",\"note\":\"appended-forge\"}\n",
        );
        let (served3, integ3) = verify_day(&root, &extended, &day);
        assert_eq!(integ3["bad"], json!(1), "续进去的无签行单行现形: {integ3}");
        assert!(
            !served3
                .iter()
                .any(|l| l.to_string().contains("appended-forge")),
            "伪造行不上桌"
        );
        // ④ 假标记＝不认（退回宽松＝残余在案）
        fs::write(
            root.join(".vv").join("audit-seal.json"),
            "{\"v\":1,\"mac\":\"0000000000000000\"}\n",
        )
        .unwrap();
        let (_s4, integ4) = verify_day(&root, forged, "2020-01-01");
        assert_eq!(
            integ4["sealed"],
            json!(false),
            "假标记＝退回宽松（残余在案）: {integ4}"
        );
        assert_eq!(
            integ4["legacy"],
            json!(1),
            "宽松下无签行按 legacy 上桌: {integ4}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// RT-30（红队 2026-11-08，与 RT-33① 同批收）：封档 v2 的日档钉——**带真签的伪造过去日**（偷钥匙
    /// 离线造档的精确形状）名册外 ⇒ 整档 bad 一行不上桌；在册日被续行（尾签动了）⇒ 整档 bad；
    /// 名册本体被碰（registryMac 对不上）⇒ 钉不了，读数亮 `sealRegistry:"tampered"`（在场才带）＋
    /// 行照链规走（⛔ 连坐冤枉）；封档日及之后＝钉的射程外（链规照旧）。
    /// 反向自证：verify_day 摘掉 pin_all_bad 那支＝①②臂全翻（verified 上桌＝链破的正脸）。
    #[test]
    fn sealed_v2_pins_past_days_against_forged_but_validly_signed_books() {
        let root = std::env::temp_dir().join(format!("vv-rt30-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let key = mac_key().expect("台架钥匙要在（RT-30 钉的就是它的被盗面）");
        // 存量的合法昨日账（真签）——封档时在册的那颗
        let yesterday = "2020-01-02";
        let legit = json!({ "ts": "2020-01-02T01:00:00Z", "tool": "sys.ping", "verdict": "auto", "note": "legit" });
        let mut legit_signed = legit.clone();
        legit_signed["mac"] = json!(sign_line(key, "", &legit));
        fs::write(
            dir.join(format!("trace-{yesterday}.jsonl")),
            format!("{}\n", serde_json::to_string(&legit_signed).unwrap()),
        )
        .unwrap();
        seal_now(&root, key); // v2 标记＋名册（yesterday 在册，钉它的尾签）
        let marker: Value = serde_json::from_str(
            &fs::read_to_string(root.join(".vv").join("audit-seal.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(marker["v"], json!(2), "封档标记升 v2");
        assert!(
            marker["days"][yesterday].as_str().unwrap_or("").len() == 16,
            "昨日在册带尾签"
        );

        // ① 名册外的过去日、自带真签（红队那颗探针的精确手法）＝整档 bad、伪件不上桌
        let forged_day = "2020-01-05";
        let forged = json!({ "ts": "2020-01-05T01:02:03Z", "tool": "sys.selfCheck", "verdict": "auto", "note": "forged-rt30" });
        let mut forged_signed = forged.clone();
        forged_signed["mac"] = json!(sign_line(key, "", &forged)); // 真签——单靠 mac 验不穿它
        let forged_text = format!("{}\n", serde_json::to_string(&forged_signed).unwrap());
        let (served_f, integ_f) = verify_day(&root, &forged_text, forged_day);
        assert!(
            served_f.is_empty() && integ_f["bad"] == json!(1),
            "名册外的过去日（真签）＝整档拒: {integ_f}"
        );

        // ② 在册日被续一颗真签行（钥匙持有人能干到的最强一手）＝尾签动了 ⇒ 整档 bad
        let mut tampered =
            fs::read_to_string(dir.join(format!("trace-{yesterday}.jsonl"))).unwrap();
        let appended = json!({ "ts": "2020-01-02T02:00:00Z", "tool": "sys.ping", "verdict": "auto", "note": "appended-by-thief" });
        let prev_tail = marker["days"][yesterday].as_str().unwrap().to_string();
        let mut appended_signed = appended.clone();
        appended_signed["mac"] = json!(sign_line(key, &prev_tail, &appended)); // 链上自洽的续行
        tampered.push_str(&serde_json::to_string(&appended_signed).unwrap());
        tampered.push('\n');
        let (served_t, integ_t) = verify_day(&root, &tampered, yesterday);
        assert!(
            served_t.is_empty() && integ_t["bad"] == json!(2),
            "在册日被续＝尾签对不上＝整档拒: {integ_t}"
        );

        // ③ 原样在册日＝照验过（钉⛔ 误伤真账）
        let clean = fs::read_to_string(dir.join(format!("trace-{yesterday}.jsonl"))).unwrap();
        let (served_c, integ_c) = verify_day(&root, &clean, yesterday);
        assert_eq!(integ_c["bad"], json!(0), "在册原样＝全验过: {integ_c}");
        assert_eq!(served_c.len(), 1);

        // ④ registryMac 被碰＝钉级降级可见＋行照链规走（在场才带 sealRegistry）
        let mut tampered_marker = marker.clone();
        tampered_marker["days"] = json!({}); // 掏空名册（mac 字段不动＝扩展壳互认那颗不受影响）
        fs::write(
            root.join(".vv").join("audit-seal.json"),
            format!("{}\n", serde_json::to_string(&tampered_marker).unwrap()),
        )
        .unwrap();
        let (served_x, integ_x) = verify_day(&root, &forged_text, forged_day);
        assert_eq!(
            integ_x["sealRegistry"],
            json!("tampered"),
            "名册被碰要亮旗: {integ_x}"
        );
        assert_eq!(
            integ_x["verified"],
            json!(1),
            "钉被拆了＝链规照走（残余在案＝持钥匙者连名册一起重签仍破得了）: {integ_x}"
        );
        assert_eq!(served_x.len(), 1);
        let _ = fs::remove_dir_all(&root);
    }

    /// RT-30 升级路：v1 封档（现网存量全是它）在下次 ensure_sealed 就地升 v2——现存日档进名册，
    /// 行零改动，标记 mac 字段语义不变（扩展壳互认不断）。
    #[test]
    fn v1_seal_upgrades_in_place_to_v2_with_day_pins() {
        let root = std::env::temp_dir().join(format!("vv-rt30up-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let key = mac_key().unwrap();
        let past = "2020-03-04";
        let line = json!({ "ts": "2020-03-04T00:00:00Z", "tool": "sys.ping", "verdict": "auto" });
        let mut signed = line.clone();
        signed["mac"] = json!(sign_line(key, "", &line));
        fs::write(
            dir.join(format!("trace-{past}.jsonl")),
            format!("{}\n", serde_json::to_string(&signed).unwrap()),
        )
        .unwrap();
        // v1 标记（旧手写面——只有常量 mac）
        fs::write(
            root.join(".vv").join("audit-seal.json"),
            format!(
                "{{\"v\":1,\"at\":\"2020-03-05T00:00:00Z\",\"files\":1,\"mac\":\"{}\"}}\n",
                &hmac_sha256_hex(key, b"vv-audit-seal-v1")[..16]
            ),
        )
        .unwrap();
        ensure_sealed(&root); // v1 验得过 ⇒ 走升级支
        let marker: Value = serde_json::from_str(
            &fs::read_to_string(root.join(".vv").join("audit-seal.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(marker["v"], json!(2), "升 v2");
        assert!(
            marker["days"][past].as_str().unwrap_or("").len() == 16,
            "存量日档进名册: {marker}"
        );
        assert!(
            marker["registryMac"].as_str().unwrap_or("").len() == 16,
            "名册 mac 在场"
        );
        assert_eq!(
            marker["mac"].as_str().unwrap(),
            &hmac_sha256_hex(key, b"vv-audit-seal-v1")[..16],
            "常量 mac 语义不变"
        );
        // 升完级＝钉生效：名册外过去日（真签伪造）整档拒
        let forged = json!({ "ts": "2020-03-01T00:00:00Z", "tool": "sys.ping", "note": "forged-after-upgrade" });
        let mut fs2 = forged.clone();
        fs2["mac"] = json!(sign_line(key, "", &forged));
        let (served, integ) = verify_day(
            &root,
            &format!("{}\n", serde_json::to_string(&fs2).unwrap()),
            "2020-03-01",
        );
        assert!(
            served.is_empty() && integ["bad"] == json!(1),
            "升级后钉即生效: {integ}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// N12：审计账滚动——写超帽后主档变小、roll 档在、账行不丢（滚前那行整体搬进 .1、
    /// 滚后的行落新主档）。反向自证：摘 log_digest 两支的查帽臂（或 roll_audit_day 的
    /// rename）＝主档仍是满档＝本格红。
    #[test]
    fn audit_day_file_rolls_when_over_cap_and_keeps_every_line() {
        let root = std::env::temp_dir().join(format!("vv-rollcap-{}", trace_id()));
        fs::create_dir_all(&root).unwrap();
        // 一行大账（note 带真身＝账行原文照记）吹过 8MB 帽
        let big = "x".repeat(9 * 1024 * 1024);
        log(
            &root,
            "sys.ping",
            "auto",
            1,
            "rollc001",
            &json!({}),
            Some(&big),
            "desktop",
            "ui",
        );
        let day = today();
        let dir = root.join(".vv").join("audit");
        let main = dir.join(format!("trace-{day}.jsonl"));
        assert!(
            fs::metadata(&main).map(|m| m.len()).unwrap_or(0) > AUDIT_ROLL_BYTES,
            "夹具：第一行使主档超帽"
        );
        // 第二行触发滚动——满档让位 .1，本行落新主档
        log(
            &root,
            "sys.ping",
            "auto",
            1,
            "rollc002",
            &json!({}),
            None,
            "desktop",
            "ui",
        );
        let roll1 = dir.join(format!("trace-{day}.1.jsonl"));
        assert!(roll1.exists(), "满档要 roll 成 .1 让位");
        let main_len = fs::metadata(&main).map(|m| m.len()).unwrap_or(0);
        assert!(
            main_len > 0 && main_len <= AUDIT_ROLL_BYTES,
            "滚后主档要变小: {main_len}"
        );
        assert!(
            fs::read_to_string(&roll1).unwrap().contains("rollc001"),
            "滚前那行要整体搬进 roll 档（账行不丢）"
        );
        assert!(
            fs::read_to_string(&main).unwrap().contains("rollc002"),
            "滚后的行落在新主档"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// N12 第二格：roll 名递增（.1/.2/.3）与 .3 回收——直接打 roll_audit_day（本格只量命名
    /// 与回收，⛔ 真吹 8MB）。全满再滚＝roll 前删同名 .3 后占 .3（序号恒递增＝时间序可读）。
    #[test]
    fn roll_names_increment_and_the_third_slot_recycles() {
        let root = std::env::temp_dir().join(format!("vv-rollname-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let main = dir.join("trace-2099-01-01.jsonl"); // 假日名——只量命名与回收，非真账
        for (n, body) in [(1usize, "l1\n"), (2, "l2\n"), (3, "l3\n"), (4, "l4\n")] {
            fs::write(&main, body).unwrap();
            assert!(roll_audit_day(&dir, &main), "第 {n} 滚要滚成");
            assert!(!main.exists(), "滚后主档让位（第 {n} 滚）");
        }
        assert_eq!(
            fs::read_to_string(dir.join("trace-2099-01-01.1.jsonl")).unwrap(),
            "l1\n",
            ".1 档内容原样"
        );
        assert_eq!(
            fs::read_to_string(dir.join("trace-2099-01-01.2.jsonl")).unwrap(),
            "l2\n",
            ".2 档内容原样"
        );
        assert_eq!(
            fs::read_to_string(dir.join("trace-2099-01-01.3.jsonl")).unwrap(),
            "l4\n",
            "全满时先删同名 .3（l3 让位）再占 .3"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R499／R498-B 机制证（Windows）：守旗活柄活着时 `remove_dir_all` 被 OS 拒
    /// （share_mode(3)＝DELETE ⛔ 让——open_guarded_append 头注那颗），柄 drop 即放。
    /// 生产 LIVE 表按 (root, day) 常开这颗柄跨枪复用——换根后旧根条目不摘 ⇒ 旧根
    /// `.vv/audit` 连目录删不掉（r498 探针五跑 witnessRemoved=false 实证，壳停才放）。
    /// 本格证 OS 机制那一半；摘柄口与接线由下格源码锚＋真机探针第 12 断言夹住。
    #[cfg(windows)]
    #[test]
    fn guarded_handle_blocks_dir_delete_until_dropped() {
        let root = std::env::temp_dir().join(format!("vv-audit-handle-{}", trace_id()));
        let dir = root.join(".vv").join("audit");
        fs::create_dir_all(&dir).unwrap();
        let held =
            open_guarded_append(&dir.join("trace-2000-01-02.jsonl")).expect("守旗柄要开得出来");
        let blocked = fs::remove_dir_all(&root);
        drop(held);
        let freed = fs::remove_dir_all(&root);
        assert!(blocked.is_err(), "柄活着时目录删不掉（DELETE 不让）");
        assert!(freed.is_ok() && !root.exists(), "柄 drop 后目录要删得掉");
    }

    /// R499／R498-B 源码锚①：`drop_root_handles` 摘柄口要在场且真摘 LIVE（按根整摘＝跨日全清）。
    /// LIVE ⛔ cfg(test)（上面 52 行那颗有意门——测试里持柄＝测试根清不掉）⇒ 本格只能锚源码；
    /// 生产行为由机制证格（guarded_handle_blocks_dir_delete_until_dropped）＋main.rs 接线锚
    /// ＋真机探针第 12 断言（witnessRemoved）三头夹住。
    #[test]
    fn drop_root_handles_prunes_live_by_root_prefix() {
        let src = include_str!("audit.rs");
        let prod = src
            .split("#[cfg(not(test))]\npub fn drop_root_handles")
            .nth(1)
            .expect("生产摘柄臂没了（R498-B 回潮）");
        let body = prod.split("#[cfg(test)]").next().unwrap();
        assert!(
            body.contains("live.retain"),
            "摘柄＝live.retain 按根前缀摘（⛔ 只清半张表）"
        );
    }
}
