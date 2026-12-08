//! 写前快照＝§10.4 那张回退网的**桌面一侧**（#179）。
//!
//! 为什么要有这颗：`fs.writeTextFile` 的回包曾写着 `replacedBytes: N`＝它知道自己盖掉了 N 字节，然后把那 N
//! 字节丢掉；画布保存（`doc:edit`）同理，一次误覆盖就把用户唯一的一份正文拿走。R256 落的只是"记账半颗"
//! （`sys.exec` 那枪之前先记 git HEAD＋脏位），而**产品自己的写面**至今没有可退回的那一步。
//!
//! 三条例外要说得出理由（都写在下面的分支里，⛔ 只活在注释里）：
//!  ① 落点在工程根之外（原生另存框选中了别处）＝那颗⛔ 是这颗工程的账，快照进 `.vv/` 反而把别人的目录
//!     写脏——直写，且这一维在册（#179 的 owner 里点名）。
//!  ② 目标本来不存在（新建）＝没有"上一版"可留。
//!  ③ **快照写不成 ⇒ 那一枪整颗拒写**：写了而没快照＝不可恢复，比不写更坏；调用方拿到 Err，盘上原封不动。
//!     反过来，写完之后的 index／剪枝失败只出声、⛔ 把已经写成的一枪说成失败（R272 那一族的反面）。
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

/// 保留最近几版（每版一颗目录）。帽是产品裁量：够退回"刚才那一步"，而⛔ 让 `.vv/` 长成盘洞。
pub(crate) const KEEP_SNAPSHOTS: usize = 20;
/// 索引档的名字——**布局的主人**：写侧（`record_index`／`prune`）与读侧（`rollback` 那颗消费者）都从这颗键取，
/// ⛔ 出现第二份字面串（消费者自己拼＝网改了名而读的人不知道，那比⛔ 有消费者更坏）。
pub(crate) const INDEX_NAME: &str = "index.jsonl";

pub(crate) fn root_of_snapshots(root: &Path) -> PathBuf {
    root.join(".vv").join("snapshots")
}

/// H1b 第二刀（账本卷七十二 L2196）：三颗网口（write／delete／delete_tree）的**进程内临界区
/// 总闸**——「读旧文→占槽→落槽→rename 顶替→记 index→剪枝」整段排队。为什么不止 mkdir 占槽＋
/// 追加锁两颗单点原子：**段与段之间**还有脸——Windows 的读柄（`fs::read` 无 FILE_SHARE_DELETE）
/// 与并发 MoveFileExW 顶替互拒（os error 5 假失败那族，8 线程证人首跑点名）、prune 的 index
/// 读改写重落与并发续行互丢——整段不排队＝单点原子救一个漏两个。锁序恒定（⛔ 环）：
/// TABLE（protocol 表写锁）→ SNAP（这颗）→ append.lock → OS；snapshots ⛔ 反向回调
/// protocol 写臂。跨进程（两具桌面壳同工程）＝H1c/AG-H2 裁决在案，这颗只焊进程内；
/// 跨进程那一面由 mkdir 占槽＋append.lock 两颗单边地板各兜各的。
static SNAP_WRITE_LOCK: Mutex<()> = Mutex::new(());

fn next_seq(root: &Path) -> u64 {
    let dir = root_of_snapshots(root);
    let mut max: u64 = 0;
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            if e.path().is_dir() {
                if let Some(n) = e.file_name().to_string_lossy().parse::<u64>().ok() {
                    if n > max {
                        max = n;
                    }
                }
            }
        }
    }
    max + 1
}

/// H1b（账本卷七十二 L2196）：**独占占槽**。旧形 `next_seq` 起号后没有任何独占那一拍——
/// 并发两枪同号，两次 `fs::write` 落进同一颗槽目录互相盖掉对方的快照正文＝回退网悄悄丢版，
/// 而两枪回包还各自报 `Some(seq)` 说留了。修＝`create_dir` 那一拍 OS 原子占位：已在
/// （别的线程/进程同一拍占了同一颗号）⇒ `AlreadyExists` ⇒ 让号 +1 重试。
/// mkdir 的原子性对**不认锁的写手**（扩展壳那侧同款 nextSeq）也兜底：它抢到这颗号 ⇒ 我们让，
/// 反之亦然——比锁更强的地板。让过 `SEQ_ROLL_CAP` 颗还在撞＝盘状态可疑（权限/被占），照实报错
/// （这一枪拒写/拒删，③ 的语义一颗不松）。
const SEQ_ROLL_CAP: u32 = 1000;
fn claim_seq_slot(root: &Path) -> std::io::Result<u64> {
    let dir = root_of_snapshots(root);
    fs::create_dir_all(&dir)?;
    let mut seq = next_seq(root);
    for _ in 0..SEQ_ROLL_CAP {
        match fs::create_dir(dir.join(seq.to_string())) {
            Ok(()) => return Ok(seq),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => seq += 1,
            Err(e) => return Err(e),
        }
    }
    Err(std::io::Error::other(format!(
        "槽号连让 {SEQ_ROLL_CAP} 颗都在撞（{}）——盘状态可疑，这一枪拒动",
        dir.display()
    )))
}

/// 写前快照＋落盘。`Err` 的唯一含义＝**这一枪没写**（盘上还是原样）。
/// R284／#179 尾格：交回 `Some(seq)`＝这一枪真留了上一版；`None`＝透传三支（根外／新建／）之任一。
/// （回包 snapshot 键的主人＝这颗返回值，⛔ 让调用方回头看目录猜。）
pub(crate) fn write_with_snapshot(
    root: &Path,
    path: &Path,
    bytes: &[u8],
) -> Result<Option<u64>, std::io::Error> {
    // H1b 第二刀：整段进进程内临界区（见 SNAP_WRITE_LOCK 头上那段——单点原子救不了段与段之间的脸）。
    let _snap = SNAP_WRITE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    // ① 工程根之外：直写（那颗⛔ 是这颗工程的账）。
    let rel = match path.strip_prefix(root) {
        Ok(r) => r.to_path_buf(),
        Err(_) => return fs::write(path, bytes).map(|_| None),
    };
    // ② 本来不存在（新建）：没有上一版可留。
    if !path.exists() {
        return atomic_write(path, bytes).map(|_| None);
    }
    let old = fs::read(path)?;
    let seq = claim_seq_slot(root)?;
    let slot = root_of_snapshots(root).join(seq.to_string()).join(&rel);
    if let Some(parent) = slot.parent() {
        fs::create_dir_all(parent)?;
    }
    // ③ 快照写不成 ⇒ 整颗拒写。
    fs::write(&slot, &old)?;
    // 原子落盘（异常恢复面⑤）：写到一半断电/杀进程＝盘上要么旧文要么新文，⛔ 半截档带病。
    // 临时档的生死归 `atomic_write` 一颗主人（名字带序号后这里也猜不中该收哪颗，⛔ 留第二只手）。
    atomic_write(path, bytes)?;
    record_index(root, seq, &rel, old.len(), bytes.len(), false); // 覆盖行无 op（与删除行区分——扩展壳同规）
    prune(root);
    Ok(Some(seq))
}

/// 原子落盘的临时名（同目录＝同卷＝rename 才真原子）。`pid＋进程内序号`＝进程间**和同进程各枪**
/// 都 ⛔ 撞名——旧形只带 pid：两线程并发盖同一颗档共用同一颗临时名，半截正文互相盖、rename 互相
/// 顶掉对方的顶替对象（os error 2 那族假失败，H1b 证人首跑点名的就是这半张脸）。
/// 序号恒新 ⇒ 两个写手两个名字，各自的失败路径各收各的残骸。
static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
fn tmp_name_of(path: &Path) -> PathBuf {
    let n = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    path.with_extension(format!("vv-tmp-{}-{n}", std::process::id()))
}

/// 异常恢复面⑤（2026-11-08 崩溃批）：**原子写**——临时档写全＋rename 顶替。旧形 `fs::write` 直写：
/// 杀进程/断电那一拍＝盘上落半截正文，重开后半截当正常档伺候（快照里那版要用户自己去找＝带病运行）。
/// Windows 的 `fs::rename` ⛔ 盖已有档 ⇒ MoveFileExW REPLACE_EXISTING＋WRITE_THROUGH（写穿＝掉电那拍
/// 缓存里的也算落——⛔ 只换名字不换数据落地的假原子）；posix 的 rename 本就盖＋同卷原子。
/// 临时档的**生死归这一颗主人**（名字带序号后调用方也猜不中该收哪颗，⛔ 留第二只手）：
/// 半截写败／rename 失败都当场收走残骸。残余在案：死在 rename **之前**那一拍＝临时档留在盘上
/// （目标原样无损）；名字带 pid＋序号＝复跑同位覆盖，⛔ 扫别人 pid 的残骸
/// （看不见就不捡，⛔ 赌"那不是别人正在写的"）。
pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = tmp_name_of(path);
    if let Err(e) = fs::write(&tmp, bytes) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    if let Err(e) = replace_file(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    Ok(())
}

#[cfg(windows)]
fn replace_file(from: &Path, to: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileExW(from: *const u16, to: *const u16, flags: u32) -> i32;
    }
    const MOVEFILE_REPLACE_EXISTING: u32 = 0x1;
    const MOVEFILE_WRITE_THROUGH: u32 = 0x8;
    let w = |p: &Path| {
        p.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect::<Vec<u16>>()
    };
    let ok = unsafe {
        MoveFileExW(
            w(from).as_ptr(),
            w(to).as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if ok != 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(not(windows))]
fn replace_file(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::rename(from, to)
}

/// 删除面的网口（R368／审查 P0-4，桌面文件操作族的 deletePath 用）：把一颗**将被删除**的文件的
/// 现字节留进网里——与 `write_with_snapshot` 同一张网、同三条例外，只是"落新文"那一步换成"摘掉这颗"：
///  ① 工程根之外：直删（那颗⛔ 是这颗工程的账，同①理由）。
///  ② 本来不存在：没有上一版可留（调用方先以 NOT_FOUND 拒过，这里是网自己的兜底）。
///  ③ 快照写不成 ⇒ 整颗拒删：删了而没快照＝不可恢复，比不删更坏。
/// 索引行的 `newBytes`＝0（删＝换成空）；消费端 `restore` 按槽写字节回原路径＝"删错了"退得回来。
pub(crate) fn delete_with_snapshot(
    root: &Path,
    path: &Path,
) -> Result<Option<u64>, std::io::Error> {
    // H1b 第二刀：整段进进程内临界区（write 口同款——读旧文/占槽/记行/摘档都是同一段的脸）。
    let _snap = SNAP_WRITE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    // ① 工程根之外：直删（那颗⛔ 是这颗工程的账）。
    let rel = match path.strip_prefix(root) {
        Ok(r) => r.to_path_buf(),
        Err(_) => {
            fs::remove_file(path)?;
            return Ok(None);
        }
    };
    // ② 本来不存在：没有上一版可留。
    if !path.exists() {
        return Ok(None);
    }
    let old = fs::read(path)?;
    let seq = claim_seq_slot(root)?;
    let slot = root_of_snapshots(root).join(seq.to_string()).join(&rel);
    if let Some(parent) = slot.parent() {
        fs::create_dir_all(parent)?;
    }
    // ③ 快照写不成 ⇒ 整颗拒删（盘上原封不动）。
    fs::write(&slot, &old)?;
    record_index(root, seq, &rel, old.len(), 0, true); // 删除行带 op:"delete"（扩展壳 2026-11-04 拍板形）
    prune(root);
    fs::remove_file(path)?;
    Ok(Some(seq))
}

/// 递归删除的网口（R368）：**同一个 seq** 下给树里每颗档各留一版（槽形＝网本体的 `seq/rel`，
/// 一行 index 一颗档；`list_versions`/`restore` 本来就按 rel 消费＝逐档可退，网的槽形没为此加一维）。
/// 先把整棵树留完、再删树；中途留不成 ⇒ `Err`＝整颗拒删（已留的槽是多余而真实的版，⛔ 幽灵行）。
/// `rels`＝树内每颗档的**根相对名**（调用方先数过、验过帽——帽的裁量归调用方，这里只管留与删）。
pub(crate) fn delete_tree_with_snapshot(
    root: &Path,
    base: &Path,
    rels: &[PathBuf],
) -> Result<u64, std::io::Error> {
    // H1b 第二刀：整段进进程内临界区（write 口同款——整树留版同段互斥，别枪的 prune/续行插不进来）。
    let _snap = SNAP_WRITE_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    // H1b：起号即占槽（mkdir 原子占位）——空目录那一腿的「空槽」就是这颗占下的目录本身。
    let seq = claim_seq_slot(root)?;
    if rels.is_empty() && base.is_dir() {
        // 空目录删（扩展壳拍板形同修：「目录的存在本身也是状态」）＝空槽＋一行 dir 标记——
        // 旧形静默吞掉这维（rels 空＝整颗网口空跑），差分台格八 folder-tree 三颗就是这么漏的。
        let rel = base
            .strip_prefix(root)
            .unwrap_or(base)
            .to_string_lossy()
            .replace('\\', "/");
        record_dir_delete_index(root, seq, &format!("{}/", rel.trim_end_matches('/')));
        prune(root);
        fs::remove_dir_all(base)?;
        return Ok(seq);
    }
    for rel in rels {
        let old = fs::read(root.join(rel))?;
        let slot = root_of_snapshots(root).join(seq.to_string()).join(rel);
        if let Some(parent) = slot.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&slot, &old)?;
        record_index(root, seq, rel, old.len(), 0, true);
    }
    prune(root);
    fs::remove_dir_all(base)?;
    Ok(seq)
}

/// 索引一行＝`.vv/snapshots/index.jsonl`（"哪一版・什么时候・哪颗档・换掉几字节"）。
/// 失败只出声：那一枪已经写成了，⛔ 事后把成功改写成失败（那正是 R272 修掉的那类谎）。
/// ⚠ 键序逐字对齐扩展壳写手（2026-11-04 用户拍板形：seq/at/rel/oldBytes/newBytes〔删除行尾挂
/// op:"delete"；目录删除行无字节位、rel 尾斜杠、dir:true〕）——这份账**两壳共写同一颗档**，
/// `serde_json::json!` 的 BTreeMap 按字母序排（at 打头）⇒ 两壳逐字永不齐（差分台格八名册那族）。
/// ⇒ 行串手排键序，rel 的 JSON 转义借 serde_json 单颗字符串（⛔ 手写转义表）。
fn record_index(
    root: &Path,
    seq: u64,
    rel: &Path,
    old_bytes: usize,
    new_bytes: usize,
    op_delete: bool,
) {
    let rel_slash = rel.to_string_lossy().replace('\\', "/");
    let rel_json =
        serde_json::to_string(&rel_slash).unwrap_or_else(|_| "\"<rel 转义失败>\"".to_string());
    let at = now_ms();
    let mut line = format!("{{\"seq\":{seq},\"at\":{at},\"rel\":{rel_json},\"oldBytes\":{old_bytes},\"newBytes\":{new_bytes}");
    if op_delete {
        line.push_str(",\"op\":\"delete\"");
    }
    line.push('}');
    append_index_line(root, &line);
}

/// 目录删除行（扩展壳 2026-11-04 拍板：「目录的存在本身也是状态」——空目录删＝空槽＋这行；
/// 无字节位，rel 尾斜杠，dir:true，op:"delete"）。
fn record_dir_delete_index(root: &Path, seq: u64, rel_slash: &str) {
    let rel_json =
        serde_json::to_string(&rel_slash).unwrap_or_else(|_| "\"<rel 转义失败>\"".to_string());
    let at = now_ms();
    append_index_line(
        root,
        &format!("{{\"seq\":{seq},\"at\":{at},\"rel\":{rel_json},\"dir\":true,\"op\":\"delete\"}}"),
    );
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// AG-H1（账本卷七十四 L2273）：索引追加的互斥。旧形裸 `writeln!`＝两写手（桌面多线程／
/// 多实例同工程）并发续行可撕——`writeln!` 的正文与 `\n` 分两颗写，别人的整行插进中间＝
/// 半行 JSON／两行并一行，`listSnapshots`/`restore` 的读端整档告警。修＝`append.lock`
/// 独立锁档（audit.rs `audit_append_lock` 同款：std `File::lock`＝OS 字节锁，柄在锁在、
/// drop 放锁，持者崩死 OS 收尸放锁 ⛔ 永逸悬锁；⛔ 锁 index.jsonl 本体——那会把不认锁的
/// 扩展壳写手直接拒在门外，撕行照旧还添一颗假失败）。写＝**单颗 `write_all` 整行含 `\n`**
/// （append 模式定位与写同一颗系统调用＝EOF 不撕）。锁拿不到＝**这行不落**（⛔ 无锁裸写）：
/// 缺行＝那一版 `listSnapshots` 不显示，槽与正文都还在盘上；撕行＝账本形状坏，整档读不出。
/// 单边锁协议照实：扩展壳写手不认这颗锁（两壳共认＝H1c/AG-H2 裁决在案）——本锁焊死的是
/// 桌面多线程/多实例互撕那族。
fn append_index_line(root: &Path, line: &str) {
    let dir = root_of_snapshots(root);
    if let Err(e) = fs::create_dir_all(&dir) {
        eprintln!("[vv-host] 快照索引目录建不成（这一行没落，那一版的槽与正文都在盘上）: {e}");
        return;
    }
    let _append_lock = match OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .open(dir.join("append.lock"))
    {
        Ok(f) => {
            match f.lock() {
                Ok(()) => f,
                Err(e) => {
                    eprintln!("[vv-host] 快照索引追加锁拿不到（这一行没落，那一版的槽与正文都在盘上）: {e}");
                    return;
                }
            }
        }
        Err(e) => {
            eprintln!(
                "[vv-host] 快照索引追加锁开不成（这一行没落，那一版的槽与正文都在盘上）: {e}"
            );
            return;
        }
    };
    match OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join(INDEX_NAME))
    {
        Ok(mut f) => {
            let mut buf = line.to_string();
            buf.push('\n');
            if let Err(e) = f.write_all(buf.as_bytes()) {
                eprintln!("[vv-host] 快照索引写不进 index.jsonl（那一版文件本身在盘上）: {e}");
            }
        }
        Err(e) => eprintln!("[vv-host] 快照索引写不进 index.jsonl（那一版文件本身在盘上）: {e}"),
    }
}

/// 帽：只留最近 `KEEP_SNAPSHOTS` 版。剪枝失败同样只出声（盘占用回收，⛔ 是那一枪的下落）。
/// N11（02-host-rust）：整段「读 index→裁行→重写」是跨进程不设防的 RMWA——追加侧有
/// append.lock 而这里没有＝两壳同工程时 A 壳在读→写窗口里，B 壳续的整行被重写抹掉
/// （槽在盘上、索引行没了＝孤儿槽）。修＝全程拿同一颗 append.lock（append_index_line 那颗
/// 同款 OS 字节锁）；锁序纪律照旧（SNAP——调用方三口已持——→ append.lock 最内层，⛔ 环）。
/// 锁拿不到＝这一枪放弃剪枝（同 append 侧纪律：缺一次剪枝＝盘上多留几版，下枪写入再试；
/// 无锁裸写＝撕账，整档读不出）。
fn prune(root: &Path) {
    let dir = root_of_snapshots(root);
    let _append_lock = match OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .open(dir.join("append.lock"))
    {
        Ok(f) => match f.lock() {
            Ok(()) => f,
            Err(e) => {
                eprintln!("[vv-host] 快照剪枝拿不到追加锁（这一枪放弃剪枝——槽与索引都还在盘上，下枪写入再试）: {e}");
                return;
            }
        },
        Err(e) => {
            eprintln!("[vv-host] 快照剪枝追加锁开不成（这一枪放弃剪枝——槽与索引都还在盘上，下枪写入再试）: {e}");
            return;
        }
    };
    let Ok(entries) = fs::read_dir(&dir) else {
        return;
    };
    let mut seqs: Vec<u64> = entries
        .flatten()
        .filter(|e| e.path().is_dir())
        .filter_map(|e| e.file_name().to_string_lossy().parse::<u64>().ok())
        .collect();
    seqs.sort_unstable();
    if seqs.len() <= KEEP_SNAPSHOTS {
        return;
    }
    let mut stuck: Vec<u64> = Vec::new(); // 删不成的那些槽（R433：它们⛔ 进"已删"，索引行照留）
    for seq in seqs.iter().take(seqs.len() - KEEP_SNAPSHOTS) {
        // R433：这颗旧版写 `let _ = fs::remove_dir_all(...)`——本档头上自己写着"剪枝失败同样只出声"，
        // 而吞掉才是真的没出声：槽删不掉＝盘占用永久漏，且下一段还要按"已删"把它的索引行裁掉，
        // 于是账上写着没了、盘上还在（⑥ 口径的反面：删了没喊＝说好的下落没了）。删不成的那颗留下来。
        if let Err(e) = fs::remove_dir_all(dir.join(seq.to_string())) {
            eprintln!("[vv-host] 快照剪枝没删掉槽 {seq}（那颗还在盘上，索引行照留）: {e}");
            stuck.push(*seq);
        }
    }
    // R288／#179 余账：index.jsonl 同步随剪——⛔ 留指向已删槽的幽灵行（"只增不单删"两壳互认的欠项，今天平掉）。
    // ⚠ 只剪**真删掉的**那些槽的行：删不成（占用／权限）的那颗文件还在盘上，把它的行裁了＝退路在盘上而账上不存在。
    let alive: Vec<u64> = seqs.iter().rev().take(KEEP_SNAPSHOTS).copied().collect();
    if let Ok(idx) = fs::read_to_string(dir.join(INDEX_NAME)) {
        let min_alive = alive.iter().min().copied().unwrap_or(0); // 数值比较（⇔幽灵判定同款 extract）——行串匹配在 Windows 行尾下不稳（R288 首跑实测全滤＝索引清零）
        let kept: Vec<&str> = idx
            .lines()
            .filter(|l| match l.find("\"seq\":") {
                Some(k) => l[k + 6..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect::<String>()
                    .parse::<u64>()
                    .map_or(false, |n| n >= min_alive || stuck.contains(&n)),
                None => false,
            })
            .collect();
        if kept.len() != idx.lines().count() {
            // ⑥ 口径：写了就得有下落——索引随剪落空要喊一耳朵（槽已删、索引还指着＝下一任读者的假退路）。
            if let Err(e) = fs::write(
                dir.join(INDEX_NAME),
                kept.join("\n") + if kept.is_empty() { "" } else { "\n" },
            ) {
                eprintln!("[vv-host] 索引随剪没落成（幽灵行仍指着已删槽）: {e}");
            }
        }
    }
}

// ── R501（wb37 §1 修法 2）：全换的撤销捆绑包（`.vv/undo-batch/<id>/<rel>`）──────────────
/// 为什么快照网的槽（`.vv/snapshots/<seq>`）⛔ 担这颗活：`KEEP_SNAPSHOTS=20` 的剪枝帽在
/// 「每枪一颗槽」的口径下，>20 档的大批替换**替换途中**就把前头档的写前槽剪掉——「网里
/// 各档有上一版可退」对大批是空话（37 号档 §1 那句自陈的现读修正）。撤销包单独一棵、
/// ⛔ 受 KEEP 剪枝、只留最近一批（新批起批＝旧包整批让位）；档数与字节随批次走——
/// 撤销射程＝真实改动集合（search.rs 的 replace_at 逐档交进来）。

/// 撤销包整棵根（一层台账的纪律：起批清旧包＋撤销出账收整棵，盘上恒 ≤ 一批）。
pub(crate) fn undo_batches_root(root: &Path) -> PathBuf {
    root.join(".vv").join("undo-batch")
}

/// 某批撤销包的根（不存在＝那批没有可撤销的在场）。
pub(crate) fn undo_bundle_dir(root: &Path, id: u64) -> PathBuf {
    undo_batches_root(root).join(id.to_string())
}

/// R522（22 号档 G3）：撤销批起号的**地板**（进程内单调）。号的主源＝盘扫（锁内扫＝无竞态），
/// 但包会消费/出账（树清空）——空树那拍盘扫归 1，与本进程早前发进回执的号撞（旧回执拿新批
/// 顶名退）。地板只升不降：本进程发出去的号恒 > 地板 ⇒ 进程内撞号死路。残余在案：另一具
/// 桌面壳起头（没见我们的地板）＋树恰空 ⇒ 它从 1 起——跨进程由 OS 锁把起批串成队，两具
/// 壳的号序列不重叠的保证只到「树上有包」那拍；树空＋旧回执恰同号的顶名退，退回的是
/// **当前批**的内容＝现回执同样做得到的事，伤害面收窄到「错名字做对的事」。
static UNDO_BATCH_FLOOR: AtomicU64 = AtomicU64::new(0);

/// R522（22 号档 G3）：撤销批的**线程级**闸。为什么 OS 字节锁之外还要这颗：posix 的
/// `File::lock` 是 fcntl——按**进程**持有（同进程两线程互相看不见对方的锁，flock 同形）；
/// Windows 的 LockFileEx 倒是按柄，但判据不能赌平台。旧形 `begin_undo_batch` 谁都不等：
/// 同进程两条 replace 并发——B 的起批把 A 在飞的包整棵清掉，A 的 batchId 从此只罩尾巴档
/// （回执说「可撤销」，包已没了半路）。同进程双枪互斥靠这颗线程 Mutex；跨进程（两具桌面
/// 壳同工程）靠下面那颗 OS 锁。
static UNDO_BATCH_THREAD_LOCK: Mutex<()> = Mutex::new(());

/// 撤销批临界区的守卫（`lock_undo_batch` 的回值）：线程闸＋OS 锁两颗都在柄上，drop 放两颗。
/// 同线程重入＝死锁（thread Mutex 不可重入）：持柄的代码路径 ⛔ 再调 `begin_undo_batch`／
/// `lock_undo_batch`——生产路径每批恰一柄（replace_at 全程持有、undo 入口自持）。
pub(crate) struct UndoBatchGuard {
    _thread: std::sync::MutexGuard<'static, ()>,
    _os: std::fs::File,
}

/// 进撤销批临界区：线程闸（同进程双枪）→ OS 锁（`.vv/undo-batch.lock`）。锁档 **⛔ 放
/// undo-batch 树里**：起批第一步就是清那棵树，锁档住树内＝持锁人删自己的锁（Windows 开柄
/// 删不掉＝起批死锁；posix 删掉了＝后来者新开一颗＝互斥失明）——住树外兄弟位。锁序恒定
/// （⛔ 环）：undo-batch 锁最外 → SNAP（快照网写锁）→ append.lock；本模块 ⛔ 持这颗锁时
/// 反向调进别的表锁。
pub(crate) fn lock_undo_batch(root: &Path) -> std::io::Result<UndoBatchGuard> {
    let thread = UNDO_BATCH_THREAD_LOCK
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let lock_path = root.join(".vv").join("undo-batch.lock");
    if let Some(parent) = lock_path.parent() {
        fs::create_dir_all(parent)?;
    }
    let os = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .open(&lock_path)?;
    os.lock()?;
    Ok(UndoBatchGuard {
        _thread: thread,
        _os: os,
    })
}

/// 一批撤销的柄：`id` 进回包（`undoReplaceBatch` 按号找包），守卫在柄上＝「起批→写包→换
/// 正文」整段在临界区内（`replace_at` 全程持有）。
pub(crate) struct UndoBatch {
    pub(crate) id: u64,
    _guard: UndoBatchGuard,
}

/// 起批：进临界区（双闸）→ 盘扫起号（数字目录 max+1，空 1——R507 undo-edit 同款，跨翼
/// 确定；进程计数器两具壳都从 1 起＝撞号顶名退，G3 的病根）∩ 进程内地板 → 清旧包（新批
/// 顶旧批，单槽台账）→ 交回带守卫的柄。`Err`＝这一枪没写盘（锁/盘炸——调用方照 G1 信封
/// 折进回包，「快照写不成 ⇒ 拒写」那条纪律一颗不松）。
pub(crate) fn begin_undo_batch(root: &Path) -> std::io::Result<UndoBatch> {
    let guard = lock_undo_batch(root)?;
    let dir = undo_batches_root(root);
    let mut next = fs::read_dir(&dir)
        .map(|entries| {
            entries
                .flatten()
                .filter(|e| e.path().is_dir())
                .filter_map(|e| e.file_name().to_string_lossy().parse::<u64>().ok())
                .max()
                .unwrap_or(0)
                + 1
        })
        .unwrap_or(1);
    let floor = UNDO_BATCH_FLOOR.load(Ordering::Relaxed);
    if next <= floor {
        next = floor + 1;
    }
    UNDO_BATCH_FLOOR.store(next, Ordering::Relaxed);
    if dir.exists() {
        fs::remove_dir_all(&dir)?;
    }
    Ok(UndoBatch {
        id: next,
        _guard: guard,
    })
}

/// 全换写前正文逐档进包（原子落盘——半截包＝撤销读到截断的「替换前」正文，⛔）。
/// 调用方在快照网写**之前**调：包写不成 ⇒ 那一档没动盘、整单照崩（search.rs 的形）。
pub(crate) fn write_undo_bundle(
    root: &Path,
    id: u64,
    rel: &str,
    bytes: &[u8],
) -> std::io::Result<()> {
    let slot = undo_bundle_dir(root, id).join(rel);
    if let Some(parent) = slot.parent() {
        fs::create_dir_all(parent)?;
    }
    atomic_write(&slot, bytes)
}

/// 84-1：替换后预期正文的指纹槽（与写前包**分树**——`<id>.expect` 不是数字目录，起批扫描
/// 与包内 rel 收集都⛔ 把它当撤销档）。撤销盖回前拿它跟当前盘文对账：不符＝替换后又有
/// 新改动，拒绝覆盖。
pub(crate) fn undo_batch_expect_dir(root: &Path, id: u64) -> PathBuf {
    undo_batches_root(root).join(format!("{id}.expect"))
}

fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// 把「替换后预期正文」的 sha256 原子落进 `<id>.expect/<rel>`（调用方在写正文**之前**调：
/// 指纹写不成 ⇒ 那一档不动盘，撤销永远有据可查）。
pub(crate) fn write_undo_batch_expect(
    root: &Path,
    id: u64,
    rel: &str,
    after: &[u8],
) -> std::io::Result<()> {
    let slot = undo_batch_expect_dir(root, id).join(rel);
    if let Some(parent) = slot.parent() {
        fs::create_dir_all(parent)?;
    }
    let hash = sha256_hex(after);
    atomic_write(&slot, hash.as_bytes())
}

/// 对账：None＝旧包/半截包没有指纹（撤销方必须拒绝覆盖）；Some(true/false)＝当前字节
/// 是否仍是替换后的预期正文。
pub(crate) fn undo_batch_expect_matches(
    root: &Path,
    id: u64,
    rel: &str,
    current: &[u8],
) -> std::io::Result<Option<bool>> {
    let slot = undo_batch_expect_dir(root, id).join(rel);
    match fs::read_to_string(&slot) {
        Ok(expected) => Ok(Some(sha256_hex(current) == expected.trim())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

/// 写正文失败时把**尚未兑现**的预期指纹撤掉（删不掉也无害：当前盘文仍等于写前正文，
/// 撤销对账的「已是写前正文＝幂等放行」分支先接住）。
pub(crate) fn remove_undo_batch_expect(root: &Path, id: u64, rel: &str) {
    let _ = fs::remove_file(undo_batch_expect_dir(root, id).join(rel));
}

// ── R507（33 号档 §2 A3·整图编辑）：circuits.editGraph 的撤销台账（.vv/undo-edit/<batchId>/<rel>）──
/// 机制与 R501 的 undo-batch 同款（单槽、新枪顶旧枪、原子写、消费即清、⛔ 受 KEEP 剪枝），
/// 但**台账分树**：undo-batch 是人面 replaceInProject 的（search.rs 起批），undo-edit 是
/// agent 面 circuits.editGraph 的——号空间与消费端分开，⛔ 互踩对方的撤销。
/// 号＝盘上扫描（数字目录 max+1，空则 1）——跨翼确定（差分 rig 的 writes 按路径比，
/// 进程计数器在 vitest 的 resetModules 与 cargo 的进程内两翼会漂号）；清树不归号＝
/// 会话内 N 随枪长（stale 判据＝包不在，与号大小无关）。
pub(crate) fn undo_edit_root(root: &Path) -> PathBuf {
    root.join(".vv").join("undo-edit")
}

/// 起枪：定号（盘上扫描 max+1，空则 1）→ 清旧台账（新枪顶旧枪——单槽纪律）。
pub(crate) fn begin_undo_edit(root: &Path) -> u64 {
    let dir = undo_edit_root(root);
    let next = fs::read_dir(&dir)
        .map(|entries| {
            entries
                .flatten()
                .filter(|e| e.path().is_dir())
                .filter_map(|e| e.file_name().to_string_lossy().parse::<u64>().ok())
                .max()
                .unwrap_or(0)
                + 1
        })
        .unwrap_or(1);
    let _ = fs::remove_dir_all(&dir);
    next
}

/// 改前正文原子进包（调用方在 `write_text_at` **之前**调：包写不成 ⇒ 盘没动，整单照崩）。
pub(crate) fn write_undo_edit_bundle(
    root: &Path,
    batch_id: u64,
    rel: &str,
    bytes: &[u8],
) -> std::io::Result<()> {
    let slot = undo_edit_root(root).join(batch_id.to_string()).join(rel);
    if let Some(parent) = slot.parent() {
        fs::create_dir_all(parent)?;
    }
    atomic_write(&slot, bytes)
}

/// 消费端探包：某枪的包在不在＋包内正文（单文件——editGraph 一枪只动一颗 .djs）。
/// Ok(Some((rel, bytes)))＝包在；Ok(None)＝包不在（新枪顶了它/已撤销过/树空）。
pub(crate) fn read_undo_edit_bundle(
    root: &Path,
    batch_id: u64,
) -> std::io::Result<Option<(String, Vec<u8>)>> {
    let dir = undo_edit_root(root).join(batch_id.to_string());
    if !dir.is_dir() {
        return Ok(None);
    }
    let mut stack = vec![dir.clone()];
    while let Some(d) = stack.pop() {
        for e in fs::read_dir(&d)?.flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push(p);
                continue;
            }
            let rel = p
                .strip_prefix(&dir)
                .unwrap_or(&p)
                .to_string_lossy()
                .replace('\\', "/");
            let bytes = fs::read(&p)?;
            return Ok(Some((rel, bytes)));
        }
    }
    Ok(None)
}

/// 消费即清：撤销盖回成功后整棵台账收走（这一枪已兑现——留着＝stale 判据失真）。
pub(crate) fn consume_undo_edit(root: &Path) {
    let _ = fs::remove_dir_all(undo_edit_root(root));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vvsnap-{}-{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    /// 异常恢复面⑤（2026-11-08 崩溃批）：覆写走临时档＋rename——落盘后目录里⛔ 留 .vv-tmp 残骸、
    /// 新文整颗在位、快照槽里还是旧文（回退网不因原子化改口）。反向自证：把 replace_file 摘成恒错
    /// ＝新文⛔ 落＋临时档被收走＝这两行红。
    #[test]
    fn atomic_overwrite_leaves_no_temp_and_the_snapshot_keeps_the_old_bytes() {
        let root = tmp("atomic");
        fs::write(root.join("top.djs"), r#"{"cells":[1]}"#).unwrap();
        let seq = write_with_snapshot(&root, &root.join("top.djs"), br#"{"cells":[2]}"#).unwrap();
        assert!(seq.is_some());
        assert_eq!(
            fs::read_to_string(root.join("top.djs")).unwrap(),
            r#"{"cells":[2]}"#,
            "新文整颗在位"
        );
        let leftovers: Vec<_> = fs::read_dir(&root)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().contains("vv-tmp"))
            .collect();
        assert!(leftovers.is_empty(), "临时档残骸: {leftovers:?}");
        let snap = root
            .join(".vv/snapshots")
            .join(seq.unwrap().to_string())
            .join("top.djs");
        assert_eq!(
            fs::read_to_string(&snap).unwrap(),
            r#"{"cells":[1]}"#,
            "槽里还是旧文"
        );
        // 新建臂同走原子写（②支）＋同目录临时名形状钉（同卷＝rename 才真原子）。
        write_with_snapshot(&root, &root.join("fresh.v"), b"module f; endmodule").unwrap();
        assert_eq!(
            fs::read_to_string(root.join("fresh.v")).unwrap(),
            "module f; endmodule"
        );
        // 同目录＝同卷形状照旧＋pid 打头（序号收尾——名字带序号后恰等 pin 不了，钉前缀形状）；
        // 同进程两枪临时名必须不同（H1b 证人点名的互顶那半张脸）。
        let t1 = tmp_name_of(&Path::new("sub").join("a.v"));
        let t2 = tmp_name_of(&Path::new("sub").join("a.v"));
        assert_eq!(
            t1,
            Path::new("sub").join(t1.file_name().unwrap().to_string_lossy().to_string())
        );
        assert!(
            t1.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with(&format!("a.vv-tmp-{}-", std::process::id())),
            "同目录同卷＋pid 打头照旧：{t1:?}"
        );
        assert_ne!(
            t1, t2,
            "同进程两枪临时名要不同（并发盖同一颗档的 rename 互顶在册）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn existing_file_keeps_a_snapshot_of_the_old_bytes() {
        let root = tmp("overwrite");
        fs::write(root.join("top.djs"), r#"{"cells":[1]}"#).unwrap();
        // R284／#179 尾格：覆盖那一枪交回 Some(seq)＝回包 snapshot 键的主人。
        assert_eq!(
            write_with_snapshot(&root, &root.join("top.djs"), br#"{"cells":[2]}"#).unwrap(),
            Some(1)
        );
        let snap = root.join(".vv/snapshots/1/top.djs");
        assert!(snap.is_file(), "覆盖写之前那一份必须在快照里");
        assert_eq!(
            fs::read(&snap).unwrap(),
            br#"{"cells":[1]}"#.to_vec(),
            "快照必须是被换掉的那份原文，不是新文"
        );
        assert_eq!(
            fs::read_to_string(root.join("top.djs")).unwrap(),
            r#"{"cells":[2]}"#
        );
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        assert_eq!(index.lines().count(), 1, "index 要记下这一版");
        assert!(
            index.contains("\"seq\":1") && index.contains("top.djs"),
            "红名要点名 seq 与 rel：{index}"
        );
        // AG-H1 追加锁档常驻在位——差分翼按纪律①同族摘了这颗的脸（扩展壳无此档），
        // 存在性在此钉住：append 后档在盘上（柄在锁在、drop 放锁，档本体常驻）。
        assert!(
            root.join(".vv/snapshots/append.lock").is_file(),
            "追加锁档要在位（AG-H1 append 后常驻）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn a_new_file_leaves_no_snapshot() {
        let root = tmp("create");
        // R284：新建档交 None＝回包 snapshot 说"没留版"（两壳同语义，extensionHost 新建臂同钉）。
        assert_eq!(
            write_with_snapshot(&root, &root.join("new.djs"), b"{}".as_slice()).unwrap(),
            None
        );
        assert!(root.join("new.djs").is_file());
        assert!(
            !root.join(".vv").exists(),
            "本来不存在＝没有上一版可留，⛔ 为此建一棵空树"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn snapshot_failure_refuses_the_whole_write_and_leaves_the_file_alone() {
        // `.vv/snapshots` 被一颗同名**文件**占住 ⇒ create_dir_all 必然失败＝"这一枪写不成快照"那支。
        let root = tmp("blocked");
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv").join("snapshots"), "not a dir").unwrap();
        fs::write(root.join("top.djs"), "OLD").unwrap();
        let err = write_with_snapshot(&root, &root.join("top.djs"), b"NEW".as_slice()).unwrap_err();
        assert!(!err.to_string().is_empty(), "报错要说得出为什么");
        assert_eq!(
            fs::read_to_string(root.join("top.djs")).unwrap(),
            "OLD",
            "写不成快照就不能动用户那份"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn the_cap_prunes_oldest_and_keeps_the_newest() {
        let root = tmp("cap");
        fs::write(root.join("top.djs"), "v0").unwrap();
        for i in 1..=(KEEP_SNAPSHOTS + 5) {
            let body = format!("v{i}");
            write_with_snapshot(&root, &root.join("top.djs"), body.as_bytes()).unwrap();
        }
        let dir = root.join(".vv/snapshots");
        let kept = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.path().is_dir() && e.file_name().to_string_lossy().parse::<u64>().is_ok())
            .count();
        assert_eq!(kept, KEEP_SNAPSHOTS, "留住的版数必须恰等于帽");
        let newest = dir.join((KEEP_SNAPSHOTS + 5).to_string()).join("top.djs");
        assert_eq!(
            fs::read_to_string(&newest).unwrap(),
            format!("v{}", KEEP_SNAPSHOTS + 4),
            "最新那一版留的是它被换掉前的正文"
        );
        // R288：index.jsonl 同步随剪——每行 seq 必须落在活着的窗口里（幽灵行＝读者指着已删槽说"能退"）。
        let idx = fs::read_to_string(dir.join("index.jsonl")).unwrap();
        let ghost: Vec<&str> = idx
            .lines()
            .filter(|l| match l.find("\"seq\":") {
                Some(k) => {
                    let n: u64 = l[k + 6..]
                        .chars()
                        .take_while(|c| c.is_ascii_digit())
                        .collect::<String>()
                        .parse()
                        .unwrap_or(0);
                    n < 6 // 剪后活窗＝seq 6..=KEEP+5
                }
                None => true,
            })
            .collect();
        assert!(ghost.is_empty(), "索引里留着已删槽的幽灵行：{ghost:?}");
        assert_eq!(
            idx.lines().count(),
            KEEP_SNAPSHOTS,
            "index 行数该恰等于活版数（每版一行）"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn paths_outside_the_project_are_written_without_a_snapshot() {
        let root = tmp("outsider");
        let outside = std::env::temp_dir().join(format!("vvsnap-outside-{}", std::process::id()));
        let _ = fs::remove_file(&outside);
        fs::write(&outside, "OLD").unwrap();
        // R284：根外那颗直写也交 None（⇔toolsFs/ext 回包 null 两支）。
        assert_eq!(
            write_with_snapshot(&root, &outside, b"NEW".as_slice()).unwrap(),
            None
        );
        assert_eq!(
            fs::read_to_string(&outside).unwrap(),
            "NEW",
            "根外那颗也要写得成（原生另存框）"
        );
        assert!(
            !root.join(".vv").exists(),
            "⛔ 把别人的目录的账写进这颗工程的 `.vv/`"
        );
        let _ = fs::remove_file(&outside);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn snapshots_of_nested_paths_keep_the_directory_shape() {
        let root = tmp("nested");
        fs::create_dir_all(root.join("deep")).unwrap();
        fs::write(root.join("deep").join("x.v"), "1").unwrap();
        write_with_snapshot(&root, &root.join("deep").join("x.v"), b"2".as_slice()).unwrap();
        let hit = root.join(".vv/snapshots/1/deep/x.v");
        assert!(
            hit.is_file(),
            "深层那颗的快照要留住目录形状，读者才认得出那是哪一颗"
        );
        assert_eq!(fs::read_to_string(&hit).unwrap(), "1");
        let _ = fs::remove_dir_all(&root);
    }

    // ── R368（审查 P0-4）：删除面的网口 ──────────────────────────────────────────

    #[test]
    fn delete_keeps_the_old_bytes_and_removes_the_file() {
        let root = tmp("del");
        fs::write(root.join("top.v"), "OLD").unwrap();
        let seq = delete_with_snapshot(&root, &root.join("top.v"))
            .unwrap()
            .expect("在盘的档被删＝留了版");
        let snap = root
            .join(".vv/snapshots")
            .join(seq.to_string())
            .join("top.v");
        assert_eq!(
            fs::read_to_string(&snap).unwrap(),
            "OLD",
            "槽里必须是删掉前那份原文"
        );
        assert!(!root.join("top.v").exists(), "删＝文件真的没了");
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        assert!(
            index.contains("\"newBytes\":0"),
            "删那一版的 newBytes＝0（换成空）：{index}"
        );
        assert!(index.contains("top.v"), "红名要点名 rel：{index}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_snapshot_failure_refuses_the_delete() {
        // `.vv/snapshots` 被一颗同名**文件**占住 ⇒ 槽写不成＝整颗拒删（删了没档比不删更坏）。
        let root = tmp("delblock");
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv").join("snapshots"), "not a dir").unwrap();
        fs::write(root.join("top.v"), "KEEP").unwrap();
        assert!(
            delete_with_snapshot(&root, &root.join("top.v")).is_err(),
            "快照写不成＝拒删"
        );
        assert_eq!(
            fs::read_to_string(root.join("top.v")).unwrap(),
            "KEEP",
            "拒删＝盘上原封不动"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn tree_delete_keeps_every_file_under_one_seq() {
        let root = tmp("deltree");
        fs::create_dir_all(root.join("sub/deeper")).unwrap();
        fs::write(root.join("sub/a.v"), "A").unwrap();
        fs::write(root.join("sub/deeper/b.v"), "B").unwrap();
        let rels = vec![PathBuf::from("sub/a.v"), PathBuf::from("sub/deeper/b.v")];
        let seq = delete_tree_with_snapshot(&root, &root.join("sub"), &rels).unwrap();
        assert!(!root.join("sub").exists(), "留完之后整棵树才摘");
        for (rel, body) in [("sub/a.v", "A"), ("sub/deeper/b.v", "B")] {
            let slot = root.join(".vv/snapshots").join(seq.to_string()).join(rel);
            assert_eq!(
                fs::read_to_string(&slot).unwrap(),
                body,
                "{rel} 的槽要留住删前原文"
            );
        }
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        assert_eq!(
            index.lines().count(),
            2,
            "一行 index 一颗档（消费端按 rel 逐颗可退）：{index}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_dir_delete_leaves_slot_and_dir_marker_row() {
        // 空目录删＝空槽＋一行 dir 标记（扩展壳 2026-11-04 拍板「目录的存在本身也是状态」的同修；
        // 旧形 rels 空＝网口空跑——差分台格八 folder-tree 三颗分岔的真身）。
        let root = tmp("delempty");
        fs::create_dir_all(root.join("tb/units")).unwrap();
        let seq = delete_tree_with_snapshot(&root, &root.join("tb/units"), &[]).unwrap();
        assert!(!root.join("tb/units").exists(), "目录真摘了");
        assert!(
            root.join(".vv/snapshots").join(seq.to_string()).is_dir(),
            "空槽要在（seq 目录在场）"
        );
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        let line = index.lines().next().unwrap_or("");
        // 逐字键序（两壳共写同一颗档——serde BTreeMap 那族字母序永不齐 ⇒ 手排钉死）
        assert!(
            line.starts_with(&format!("{{\"seq\":{seq},\"at\":")),
            "键序 seq 打头：{line}"
        );
        assert!(line.contains("\"rel\":\"tb/units/\""), "rel 尾斜杠：{line}");
        assert!(line.contains("\"dir\":true"), "dir 标记：{line}");
        assert!(line.ends_with(",\"op\":\"delete\"}"), "op 收尾：{line}");
        assert!(!line.contains("oldBytes"), "目录行无字节位：{line}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn delete_rows_carry_op_and_owner_key_order() {
        // 文件删除行＝op:"delete" 收尾、键序 seq/at/rel/oldBytes/newBytes（与扩展壳写手逐字同形——
        // 差分台格八 file-lifecycle 那颗分岔的真身；写行照旧无 op）。
        let root = tmp("delop");
        fs::write(root.join("top.v"), "OLD").unwrap();
        delete_with_snapshot(&root, &root.join("top.v")).unwrap();
        let index = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        let line = index.lines().next().unwrap_or("");
        assert!(
            line.starts_with("{\"seq\":"),
            "键序 seq 打头（⛔ BTreeMap 字母序）：{line}"
        );
        assert!(
            line.ends_with(",\"op\":\"delete\"}"),
            "删除行 op 收尾：{line}"
        );
        let root2 = tmp("writeop");
        fs::write(root2.join("a.v"), "V1").unwrap();
        write_with_snapshot(&root2, &root2.join("a.v"), b"V2").unwrap();
        let index2 = fs::read_to_string(root2.join(".vv/snapshots/index.jsonl")).unwrap();
        assert!(!index2.contains("\"op\""), "覆盖行⛔ 带 op：{index2}");
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&root2);
    }

    /// H1b／AG-H1（账本卷七十二 L2196／卷七十四 L2273）：并发 N 枪盖**同一颗档** ⇒ 每枪交回
    /// **各不相同的** `Some(seq)`（链形快照：最小 seq 留原始正文，后续每颗留它顶替掉的上一份，
    /// 各自完整可读）＋index 恰 N 行、每行整行解析得出。
    /// 旧形三颗洞：`next_seq`＝read_dir 取 max+1 **无独占** ⇒ 两枪同号互顶——同一颗槽目录两次
    /// `fs::write` 盖掉对方的快照正文＝回退网悄悄丢版，而两枪回包还各自报 `Some(seq)` 说留了；
    /// `append_index_line` 裸 `writeln!` ⇒ 多枪并发续行可撕（半行 JSON／两行并作一行）；
    /// 整段不排队 ⇒ Windows 读柄（无 FILE_SHARE_DELETE）与并发 MoveFileExW 顶替互拒
    /// （os error 5 假失败那族）。
    /// 反向自证：把 `claim_seq_slot` 的 mkdir 占位摘回 read_dir max+1 直用 ⇒ 同号互顶红；
    /// 摘掉 `append_index_line` 的追加锁 ⇒ 高并发撕行红；摘掉 `SNAP_WRITE_LOCK` ⇒ 假失败红。
    #[test]
    fn concurrent_writes_get_distinct_seqs_and_whole_index_lines() {
        let root = tmp("conc");
        fs::write(root.join("top.djs"), "OLD").unwrap();
        const N: usize = 8;
        let barrier = std::sync::Barrier::new(N);
        let seqs: std::sync::Mutex<Vec<u64>> = std::sync::Mutex::new(Vec::new());
        let (root, barrier, seqs) = (&root, &barrier, &seqs); // 借影先持：spawn(move) 只搬引用，root 本体留在原地
        std::thread::scope(|s| {
            for i in 0..N {
                s.spawn(move || {
                    barrier.wait();
                    let seq = write_with_snapshot(
                        root,
                        &root.join("top.djs"),
                        format!("NEW{i}").as_bytes(),
                    )
                    .expect("并发盖同一颗档也要各自留版")
                    .expect("在盘的档被盖＝留了版");
                    seqs.lock().unwrap_or_else(|p| p.into_inner()).push(seq);
                });
            }
        });
        let got = {
            let mut g = seqs.lock().unwrap_or_else(|p| p.into_inner());
            std::mem::take(&mut *g)
        };
        assert_eq!(
            got.len(),
            N,
            "N 枪 N 个 Some(seq)——有枪连版都没留上：{got:?}"
        );
        let mut uniq = got.clone();
        uniq.sort_unstable();
        uniq.dedup();
        assert_eq!(
            uniq.len(),
            N,
            "并发同号互顶＝回退网丢版（H1b）：{:?} 每枪该各占一颗槽",
            got
        );
        // 链形快照（串行化后每枪读到的「旧文」都是真实在盘的上一版）：最小 seq 那颗＝原始正文 OLD
        // （回退网的根 ⛔ 丢），后续每颗＝它顶替掉的上一份（OLD 或先落那枪的 NEWi——⛔ 半截/交织）。
        let mut sorted = got.clone();
        sorted.sort_unstable();
        for (n, seq) in sorted.iter().enumerate() {
            let slot = root
                .join(".vv/snapshots")
                .join(seq.to_string())
                .join("top.djs");
            let body = fs::read_to_string(&slot).unwrap();
            let valid: Vec<String> = std::iter::once("OLD".to_string())
                .chain((0..N).map(|i| format!("NEW{i}")))
                .collect();
            assert!(
                valid.contains(&body),
                "槽 {seq}（第 {n} 颗）的快照正文半截/交织：{body:?}"
            );
        }
        let first_slot = root
            .join(".vv/snapshots")
            .join(sorted[0].to_string())
            .join("top.djs");
        assert_eq!(
            fs::read_to_string(&first_slot).unwrap(),
            "OLD",
            "最小 seq 那颗留的必须是原始正文（回退网的根）"
        );
        // AG-H1：index 恰 N 行、每行整行解析得出（撕行＝半行 JSON 解析炸／两行并作一行数不对）。
        let idx = fs::read_to_string(root.join(".vv/snapshots/index.jsonl")).unwrap();
        let lines: Vec<&str> = idx.lines().collect();
        assert_eq!(lines.len(), N, "N 枪 N 行 index（AG-H1 撕行在案）：{idx}");
        for l in &lines {
            let row: serde_json::Value = serde_json::from_str(l)
                .unwrap_or_else(|e| panic!("index 行被撕了（AG-H1）：{l:?}（{e}）"));
            assert!(
                row["seq"].is_u64() && row["rel"].is_string(),
                "行形状要在：{l}"
            );
        }
        // 目标档本体＝某一枪的整颗正文（⛔ 半截／两枪字节交织）。
        let final_body = fs::read_to_string(root.join("top.djs")).unwrap();
        assert!(
            (0..N).any(|i| final_body == format!("NEW{i}")),
            "正文被撕/交织：{final_body:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R501（wb37 §1 修法 2）：撤销捆绑包——写前正文原子进包、起批清旧包（一层台账）、号单调。
    /// R522（G3）：起批交回带守卫的柄（临界区＝线程闸＋OS 锁）——同线程持柄再起批＝死锁
    /// （thread Mutex 不可重入）⇒ 批与批之间 drop 柄（测试纪律＝生产纪律：replace_at 全程
    /// 一柄、undo 入口自持，⛔ 中途再起批）。
    #[test]
    fn undo_bundle_roundtrip_and_supersede() {
        let root = tmp("undobundle");
        let b1 = begin_undo_batch(&root).unwrap();
        let id1 = b1.id;
        write_undo_bundle(&root, id1, "src/a.v", b"old bytes").unwrap();
        assert_eq!(
            fs::read(undo_bundle_dir(&root, id1).join("src/a.v")).unwrap(),
            b"old bytes",
            "包里逐档按 rel 存"
        );
        // 新批顶旧批：整棵让位（盘上恒 ≤ 一批）；号单调。
        drop(b1); // ⛔ 同线程持柄再起批＝死锁
        let b2 = begin_undo_batch(&root).unwrap();
        let id2 = b2.id;
        assert!(id2 > id1, "批次号单调：{} → {}", id1, id2);
        assert!(
            !undo_bundle_dir(&root, id1).join("src/a.v").exists(),
            "旧包让位（一层台账）"
        );
        write_undo_bundle(&root, id2, "a.v", b"x").unwrap();
        assert!(
            undo_bundle_dir(&root, id2).join("a.v").is_file(),
            "新包在位"
        );
        drop(b2);
        let _ = fs::remove_dir_all(&root);
    }

    /// R522（22 号档 G3）：号＝**盘扫**（数字目录 max+1，空 1），⛔ 进程计数器。外来/前批的
    /// 包在盘（id=3）⇒ 新批号 > 3（旧计数器两具壳各从 1 起＝撞号顶名退——G3 的病根）；
    /// 起批清账＝外来包让位；零写批之后**地板**仍在 ⇒ 号不回退（树空那拍盘扫归 1＝与本进程
    /// 早前发进回执的号撞）。反向自证：还原成进程计数器起号（M-G3a）＝首断言红。
    #[test]
    fn undo_batch_ids_scan_the_disk_not_the_process_counter() {
        let root = tmp("undoscan");
        // 外来包（id=3）手植进盘——模拟另一具壳/上一进程留下的批
        let foreign = undo_bundle_dir(&root, 3);
        fs::create_dir_all(foreign.join("src")).unwrap();
        fs::write(foreign.join("src/x.v"), b"foreign").unwrap();
        let b1 = begin_undo_batch(&root).unwrap();
        let id1 = b1.id;
        assert!(
            id1 > 3,
            "号＝盘扫 max+1（外来包 3 ⇒ 新批 > 3），⛔ 计数器从 1 起：{}",
            id1
        );
        assert!(!foreign.exists(), "起批清账＝外来包让位（一层台账）");
        // 零写批之后地板仍在：b1 没写一颗包（树空），b2 的盘扫归 1——地板把它抬回 b1 之上。
        drop(b1); // ⛔ 同线程持柄再起批＝死锁
        let b2 = begin_undo_batch(&root).unwrap();
        assert!(
            b2.id > id1,
            "零写批之后地板仍在（号不回退——旧回执的号 ⛔ 被新批复用）：{} → {}",
            id1,
            b2.id
        );
        drop(b2);
        let _ = fs::remove_dir_all(&root);
    }
    /// R522（22 号档 G3）：后一批**等**在飞的那批——A 持柄期间 B 的起批阻塞在闸上（A 的包
    /// ⛔ 被 B 清走：旧形谁都不等，B 的 remove_dir_all 当场把 A 在飞的包端掉，A 的 batchId
    /// 从此只罩尾巴档）；A 放柄 ⇒ B 过闸、A 的包让位、号单调。反向自证：摘掉双闸（M-G3b）
    /// ＝B 立刻过＝recv_timeout 拿到 Ok＝本格红。
    #[test]
    fn a_later_batch_waits_for_the_in_flight_one() {
        let root = tmp("undoinflight");
        let a = begin_undo_batch(&root).unwrap();
        let ida = a.id;
        write_undo_bundle(&root, ida, "src/a.v", b"pre-A").unwrap();
        let (tx, rx) = std::sync::mpsc::channel::<u64>();
        let r2 = root.clone();
        std::thread::spawn(move || {
            let b = begin_undo_batch(&r2).expect("B 起批（A 放柄之后必须过得去）");
            tx.send(b.id).expect("tx");
            drop(b);
        });
        // A 持柄期间：B 阻在闸上（500ms 够慢机器排到闸前，而 A 持柄＝B 永远过不去——
        // 断言的不是时序是互斥），A 的包还在盘上（在飞批 ⛔ 被后来者清走）。
        assert!(
            matches!(
                rx.recv_timeout(std::time::Duration::from_millis(500)),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            ),
            "A 持柄期间 B 的起批必须阻塞（G3 双闸）"
        );
        assert!(
            undo_bundle_dir(&root, ida).join("src/a.v").is_file(),
            "在飞批的包在盘（⛔ 被后来者清走）"
        );
        drop(a);
        let idb = rx.recv().expect("A 放柄后 B 过闸");
        assert!(idb > ida, "号单调：{} → {}", ida, idb);
        assert!(
            !undo_bundle_dir(&root, ida).join("src/a.v").exists(),
            "B 起批后 A 的包让位（一层台账）"
        );
        let _ = fs::remove_dir_all(&root);
    }
}
