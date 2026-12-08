//! Agent 地基线·批②第二块：**checkpoint 的 git 影子面**（每条用户消息＝一个检查点）。
//!
//! 为什么是「影子 commit」而不是动用户的 git 状态：检查点要罩住的是**工作树全量**
//! （agent 的 edit/write＋bash 工具的 sys.exec 副作用＋用户自己在两轮之间的手改），
//! 但用户的 HEAD／index／暂存区一毫米都不许被碰上——所以全程走 plumbing：
//! `GIT_INDEX_FILE=<.vv 里的临时索引> git add -A` → `write-tree` → `commit-tree`（父＝上一颗
//! 影子 commit）→ `update-ref refs/vv/agent-checkpoints`。对象落在用户仓库的对象库里
//! （去重白赚），ref 收在 `refs/vv/*` 名下（透明可查，⛔ 动分支）。
//!
//! 三条纪律（都对应一类真伤害）：
//!  ① `.vv/` **永不进影子 commit**：里面住着快照网（20 版 × n 档，每轮复制＝盘洞）、审计账
//!     （append-only 的账被回滚＝毁证）与检查点名册自己（名册回滚＝自己咬尾巴）。排除靠
//!     `add` 的 pathspec 与恢复侧的过滤器**双道**（单靠一边＝名册被 checkout 盖掉）。
//!  ② **非 git 工程＝诚实降级**：影子 commit 起不来不拦 prompt（检查点照样记，sha=null
//!     带 why）；代码回滚在那颗上给出可读拒句，⛔ 静默跳过（rollbackFacts.rs 同款口径）。
//!  ③ 恢复＝`read-tree <sha>`（临时索引）＋`checkout-index -fa`（盖回工作树）＋
//!     `status --porcelain -z -uall` 扫「检查点之后新建」扫成未跟踪清单逐颗删（`-uall`＝
//!     按文件列，⛔ 目录折叠——折叠形态下 `git clean` 一族会带走目录里被 ignore 的档）。
//!     用户的真索引自始至终不在场（临时索引），误伤面＝工作树，而工作树的每一版都在
//!     影子链上（ref 链不剪）。
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

/// 影子 ref（对象落用户仓库、ref 收 refs/vv 名下——用户 `git log` 看不见，refs 可查）。
pub const SHADOW_REF: &str = "refs/vv/agent-checkpoints";
/// 名册档（`.vv/` 下；布局与 snapshots 网同族）。
pub const RECORDS_NAME: &str = "agent-checkpoints.json";
/// 临时索引（GIT_INDEX_FILE；⛔ 碰用户真索引＝影子面的第一纪律）。
const TEMP_INDEX_NAME: &str = "agent-cp.index";
/// 名册帽：够退「最近这一段」，⛔ 让名册长成第二本账（git 侧对象不剪——链在 ref 上）。
const KEEP_CHECKPOINTS: usize = 50;

/// 一颗检查点（`.vv/agent-checkpoints.json` 里的一行）。
/// `user_ordinal`＝这颗检查点**之前那条**用户消息在会话里的序号（第 i 颗＝第 i 条用户消息
/// 发出**前**的工作树）——会话回滚就按它定位 opencode 侧的 revert 边界。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub id: u64,
    pub user_ordinal: u64,
    /// 记录时 sidecar 的 opencode 会话 id——重启/崩溃换新会话后，旧检查点的**会话**回滚
    /// 不可达（新会话里没有那些消息），名册靠这颗标出「会话已断」而⛔ 装能退。
    pub oc_session: String,
    /// 影子 commit（非 git ／ git 失败＝None，why 带原因——⛔ 空串冒充）。
    pub sha: Option<String>,
    pub why: Option<String>,
    pub at: u64,
    /// 触发这条消息的前 80 字（让人认得出这是哪一颗）。
    pub prompt: String,
}

#[derive(Debug, Default)]
pub struct RestoreReport {
    /// 盖回/补回的文件颗数（read-tree 后索引里的颗数）。
    pub restored: usize,
    /// 摘掉的「检查点之后新建」文件颗数。
    pub removed: usize,
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

/// git 调用壳：cwd＝工程根，可挂临时索引；非零＝Err（命令行＋stderr 尾 200 字，⛔ 吞码）。
/// commit-tree 的身份一律用合成名义（⛔ 借用户的 user.name/email——影子 commit 是程序记的账，
/// 署用户的名＝假发票；同时兜住「仓库没配身份」那族——检查点照常能记，⛔ 为此降级）。
fn git(root: &Path, args: &[&str], temp_index: bool) -> Result<String, String> {
    let mut cmd = Command::new("git");
    // AG-H3／卷七十五：同一句老规矩——git 也是 console 型 exe，打包 GUI 壳里每颗影子
    // commit 都会闪一颗黑窗（mcpserver.rs 两处同款在案）；尺＝tests/unit/spawnFlags.test.ts。
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd.current_dir(root)
        .args(args)
        .env("GIT_AUTHOR_NAME", "vv-agent-checkpoint")
        .env("GIT_AUTHOR_EMAIL", "vv-agent-checkpoint@localhost")
        .env("GIT_COMMITTER_NAME", "vv-agent-checkpoint")
        .env("GIT_COMMITTER_EMAIL", "vv-agent-checkpoint@localhost");
    if temp_index {
        cmd.env("GIT_INDEX_FILE", root.join(".vv").join(TEMP_INDEX_NAME));
    }
    let out = cmd.output().map_err(|e| {
        format!(
            "git 起不来（{}）：{e}——代码检查点要 git 在 PATH 上",
            args.join(" ")
        )
    })?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "git {} 失败（{}）：{}",
            args.join(" "),
            out.status,
            clip(err.trim(), 200)
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim_end().to_string())
}

/// `.vv/` 排除判定（正斜杠归一后比前缀——恢复侧的第二道，第一道是 add 的 pathspec）。
pub fn is_vv_internal(rel: &str) -> bool {
    let r = rel.replace('\\', "/");
    r == ".vv" || r.starts_with(".vv/")
}

/// `status --porcelain -z -uall` 的未跟踪段解析（纯函数）：`?? <path>\0` 逐帧，
/// `-z` 下路径不转义（⛔ 解 quoted-printable——那是非 -z 形态的坑）。
pub fn parse_untracked_z(porcelain: &str) -> Vec<String> {
    porcelain
        .split('\0')
        .filter_map(|frame| frame.strip_prefix("?? "))
        .map(|p| p.to_string())
        .collect()
}

/// 影子 commit：工作树全量（`.vv/` 除外、.gitignore 照尊）→ commit-tree 链上影子 ref。
/// 交回 sha；Err＝这一步没产生 commit（why 已说人话），调用方把 why 记进名册照旧放行 prompt。
pub fn shadow_commit(root: &Path, message: &str) -> Result<String, String> {
    let inside = git(root, &["rev-parse", "--is-inside-work-tree"], false)
        .map_err(|e| format!("工程不在 git 仓库里（影子 commit 无的放矢）：{e}"))?;
    if inside.trim() != "true" {
        return Err("工程不在 git 仓库里（影子 commit 无的放矢）".to_string());
    }
    fs::create_dir_all(root.join(".vv")).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    let tree = capture_tree(root)?;
    // 父＝ref 现指的上一颗（首颗无父；ref 缺席不算错误）
    let parent = git(root, &["rev-parse", "--verify", SHADOW_REF], false).ok();
    let mut args = vec!["commit-tree", &tree];
    if let Some(p) = parent.as_deref().filter(|s| !s.is_empty()) {
        args.push("-p");
        args.push(p);
    }
    args.push("-m");
    args.push(message);
    let sha = git(root, &args, false)?;
    if sha.is_empty() {
        return Err("git commit-tree 交回空 sha（对象库写出问题）".to_string());
    }
    git(root, &["update-ref", SHADOW_REF, &sha], false)?;
    Ok(sha)
}

/// 捕一棵树（add＋write-tree，不 commit）——「仅会话」回滚的 T0 现文保全用：
/// opencode 的 revert 自己会还原文档（它的快照），而我们只要会话回、文档不动 ⇒
/// 先捕 T0，revert 落定后再把工作树盖回 T0。
pub fn capture_tree(root: &Path) -> Result<String, String> {
    fs::create_dir_all(root.join(".vv")).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    // 固定索引会带上一枪的 cache-tree；每次捕树都从空索引起（索引是缓存，树/commit 才是账），
    // 并清掉可能残留的 lock。
    let _ = fs::remove_file(root.join(".vv").join(TEMP_INDEX_NAME));
    let _ = fs::remove_file(root.join(".vv").join(format!("{TEMP_INDEX_NAME}.lock")));
    // `.vv/` 已在 .gitignore 里时，**不能**再带 `:(exclude).vv` 路径spec——
    // Git 会把「被 ignore 的 .vv」和 exclude 撞成 exit 1；此时不带 pathspec，git 自己会跳过 ignore 档。
    // `.vv/` 没被 ignore 时才用 exclude，保证内部账不进影子。
    // 但整颗工程被上层 ignore 挡住时（`.` 本身被 ignore），base add 会静默交空树；
    // 这一脸仍走 exclude，让 git 照实报错，交给 explain_add_failure 说人话。
    let project_ignored = git(root, &["check-ignore", "-q", "."], false).is_ok();
    let vv_ignored = git(root, &["check-ignore", "-q", ".vv"], false).is_ok();
    let add_args: &[&str] = if vv_ignored && !project_ignored {
        &["add", "-A", "--", "."]
    } else {
        &["add", "-A", "--", ".", ":(exclude).vv"]
    };
    git(root, add_args, true).map_err(|e| explain_add_failure(&e))?;
    let tree = git(root, &["write-tree"], true)?;
    if tree.is_empty() {
        return Err("git write-tree 交回空树 sha".to_string());
    }
    Ok(tree)
}

/// 「仅会话」回滚的代码面兜底树（R669）。
/// OpenCode 的文件回滚快照**只在 git worktree 里采**；非 git 工程它本来就没有可还原的文件面，
/// `revert` 只退消息。旧形不分青红皂白先 `capture_tree`，非 git 工程就被
/// `fatal: not a git repository` 整枪拦下——用户明明有 `.vv/snapshots` 快照网，却连“仅会话”都点不动。
/// ⇒ 非 git 交 None（调用方挂空树、回滚落定后不碰盘），git 工程照旧捕 T0。
pub fn session_guard_tree(root: &Path) -> Result<Option<String>, String> {
    match git(root, &["rev-parse", "--is-inside-work-tree"], false) {
        Ok(s) if s.trim() == "true" => capture_tree(root).map(Some),
        // 非 git／坏 .git／git 不在 PATH：OpenCode 的文件快照同样采不到，回滚只可能退消息。
        // 这一档不是“拿不到仓库账就装成功”——是它本来就没有可还原的文件面。
        Ok(_) | Err(_) => Ok(None),
    }
}

/// 回滚确认卡的覆盖清单（本机信任域③，2026-11-08）：`git diff --name-only <现文树> <检查点影子>`——
/// 从现文盖回检查点会动的**全量**档名（改/加/删同册，⛔ 目录折叠）。两棵树都在对象库里（影子链那套），
/// 纯 tree 比对⛔ 碰索引/工作树；产源供全量（截断归显示层折展——RT-01/02 同一条纪律）。
/// 现文树＝capture_tree 现捕（与批准后那颗保全同一捕法）；git 起不来/捕不出＝Err（调用方如实拒动，
/// ⛔ 拿一张说不清盖什么的卡去问人）。
pub fn rewind_touch_list(root: &Path, cp_sha: &str) -> Result<Vec<String>, String> {
    let cur = capture_tree(root)?;
    let out = git(root, &["diff", "--name-only", &cur, cp_sha], false)?;
    Ok(out
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect())
}

/// `git add -A` 失败里有一种⛔ 是"打字错"，而是一种是**结构性拿不到**：这颗工程所在的目录被上层 git
/// 仓库的 ignore 规则整颗挡住（R434 现读：本仓官方跑批把 TEMP 指到 `.tmpbuild`——正是这种现场，
/// 而 git 交回的只有 advice 三行）。那句话对读者是坏的：他分不清"影子链没记上"与"回退全没了"。
/// ⇒ 点名是谁挡的＋说清哪张网还在兜＋给出能做的下一步；其它失败照原样把 git 的话交回（⛔ 折成一句"检查点没记上"）。
fn explain_add_failure(raw: &str) -> String {
    if raw.contains("ignored by one of your .gitignore") {
        format!("{raw}——影子检查点捕不到这棵工作树：这颗工程所在的目录被上层 git 仓库的 ignore 规则整颗挡住（git 不把它纳入索引）。工程内写面照旧由快照网（`.vv/snapshots`）兜，退版走 listSnapshots／restoreSnapshot；要把 agent 改动的影子链也拿上＝把工程移出被忽略的那颗目录（或改上层 `.gitignore`）再重开。")
    } else {
        raw.to_string()
    }
}

/// 把工作树盖回某颗树（sha＝commit 或 tree）：read-tree（临时索引）→ checkout-index -fa
/// → 未跟踪扫描删掉「检查点之后新建」。⛔ 动用户 index/HEAD；工作树每一版在影子链上可查。
pub fn restore_from_tree(root: &Path, treeish: &str) -> Result<RestoreReport, String> {
    fs::create_dir_all(root.join(".vv")).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    git(root, &["read-tree", treeish], true)?;
    let listed = git(root, &["ls-files"], true)?;
    let restored = listed.lines().filter(|l| !l.is_empty()).count();
    git(root, &["checkout-index", "-f", "-a"], true)?;
    // 「检查点之后新建」＝此刻未跟踪（临时索引＝检查点全量，忽略档照 gitignore 不列出）
    let status = git(root, &["status", "--porcelain", "-z", "-uall"], true)?;
    let mut removed = 0usize;
    for rel in parse_untracked_z(&status) {
        if is_vv_internal(&rel) {
            continue; // 第二道：名册/快照/审计一颗都不许动
        }
        let target = root.join(&rel);
        if target.is_file() {
            fs::remove_file(&target).map_err(|e| format!("摘掉新建档 {rel} 失败：{e}"))?;
            removed += 1;
            prune_empty_parents(root, target.parent());
        }
    }
    Ok(RestoreReport { restored, removed })
}

// ── 块⑤：影子 diff 摘要（上下文注入的「最近改动」段数据源）────────────────────────

/// diff --stat 行帽（块⑤ §11.2）：超了留前 N-1 行＋截断注＋summary 行（「N files changed…」
/// 永远留尾——它是这份摘要里最值钱的一行）。
pub const DIFF_STAT_LINE_CAP: usize = 40;

/// `git diff --stat` 输出的截断（纯函数）：末行是 summary（" N files changed, …"）；超帽＝
/// 前 cap-2 行＋一行点名截断（共几行）＋summary 行。不超＝原样。空/全白＝空串（调用方按
/// 「段缺席」处理——⛔ 编「无改动」）。
pub fn clip_diff_stat(text: &str, cap: usize) -> String {
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    if lines.len() <= cap {
        return lines.join("\n");
    }
    let summary = lines.last().copied().unwrap_or("");
    let head = cap.saturating_sub(2);
    let mut out: Vec<String> = lines[..head.min(lines.len())]
        .iter()
        .map(|s| s.to_string())
        .collect();
    out.push(format!(
        " …（截断：共 {} 行，只列前 {} 行）",
        lines.len(),
        head
    ));
    out.push(summary.to_string());
    out.join("\n")
}

/// 两颗影子之间的 diff --stat（块⑤：上一颗带 sha 检查点 → 新影子＝上一轮 agent 编辑＋
/// bash(sys.exec) 副作用＋用户手改的净账）。Err＝git 失败原句（调用方照实缺段，⛔ 拦发话）。
pub fn shadow_diff_stat(root: &Path, from: &str, to: &str) -> Result<String, String> {
    if from.is_empty() || to.is_empty() {
        return Err("diff 两端 sha 缺一（首条消息/影子没落成）——最近改动段照实缺席".to_string());
    }
    let raw = git(
        root,
        &[
            "diff",
            "--stat",
            "--no-color",
            from,
            to,
            "--",
            ".",
            ":(exclude).vv",
        ],
        false,
    )?;
    Ok(clip_diff_stat(&raw, DIFF_STAT_LINE_CAP))
}

/// 删完档后顺手收空目录（收到根或非空即止；⛔ 碰 .vv——它不归影子管）。
fn prune_empty_parents(root: &Path, mut dir: Option<&Path>) {
    while let Some(d) = dir {
        if d == root || is_vv_internal(&d.strip_prefix(root).unwrap_or(d).to_string_lossy()) {
            break;
        }
        if fs::remove_dir(d).is_err() {
            break; // 非空（或不可删）＝收工
        }
        dir = d.parent();
    }
}

// ── 名册（`.vv/agent-checkpoints.json`）─────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecordsFile {
    version: u32,
    checkpoints: Vec<Checkpoint>,
}

fn records_path(root: &Path) -> PathBuf {
    root.join(".vv").join(RECORDS_NAME)
}

/// 读名册。缺席＝空（还没记过）；**读不懂＝挪 .corrupt 另起**（⛔ 静默当空——坏掉的名册
/// 是证据，留着给人看），挪失败才空着手继续（名册面照旧活）。
pub fn load_checkpoints(root: &Path) -> Vec<Checkpoint> {
    let path = records_path(root);
    let raw = match fs::read_to_string(&path) {
        Ok(s) => s,
        Err(_) => return vec![],
    };
    match serde_json::from_str::<RecordsFile>(&raw) {
        Ok(f) => f.checkpoints,
        Err(e) => {
            let corrupt = root
                .join(".vv")
                .join(format!("agent-checkpoints.corrupt-{}.json", now_millis()));
            let _ = fs::rename(&path, &corrupt);
            eprintln!(
                "[vv-agent-oc] 检查点名册读不懂（{e}），已挪到 {} 另起",
                corrupt.display()
            );
            vec![]
        }
    }
}

fn load_checkpoints_for_mutation(root: &Path) -> Result<Vec<Checkpoint>, String> {
    let path = records_path(root);
    let raw = match fs::read_to_string(&path) {
        Ok(raw) => raw,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(format!("检查点名册读取失败：{e}")),
    };
    serde_json::from_str::<RecordsFile>(&raw)
        .map(|file| file.checkpoints)
        .map_err(|e| format!("检查点名册解析失败：{e}"))
}

/// 追加一颗（帽 `KEEP_CHECKPOINTS`＝名册只留最近这一段；git 侧对象不剪，链在 ref 上）。
/// Err＝名册没落盘——那一轮的检查点只剩影子 commit（⛔ 拦 prompt：发话的权利比记账重要，
/// 但失败要喊出来，调用方负责把这句变可读上屏/日志）。
pub fn append_checkpoint(root: &Path, cp: Checkpoint) -> Result<(), String> {
    let mut list = load_checkpoints(root);
    if cp.user_ordinal > 0 {
        list.retain(|existing| {
            existing.oc_session != cp.oc_session || existing.user_ordinal < cp.user_ordinal
        });
    }
    list.push(cp);
    if list.len() > KEEP_CHECKPOINTS {
        let drop = list.len() - KEEP_CHECKPOINTS;
        list.drain(..drop);
    }
    let file = RecordsFile {
        version: 1,
        checkpoints: list,
    };
    let body = serde_json::to_string_pretty(&file).map_err(|e| format!("名册序列化失败：{e}"))?;
    fs::create_dir_all(root.join(".vv")).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    fs::write(records_path(root), body).map_err(|e| format!("检查点名册落盘失败：{e}"))
}

/// fork 后改绑被复制进新会话的检查点（Edit/Regenerate 用；⛔ revert/文件恢复）。
/// opencode 的 fork 严格复制目标用户消息**之前**的历史，所以只有旧会话且序号小于目标序号的
/// 检查点属于新会话；目标本身及其后的检查点仍留在旧会话，⛔ 一并改绑。
/// 临时档写完后 rename 原子替换；写失败＝旧名册原样保留，由读线程如实日志（分支已经存在）。
pub fn rebind_checkpoints_for_fork(
    root: &Path,
    old_session: &str,
    new_session: &str,
    target_ordinal: u64,
) -> Result<usize, String> {
    if old_session.trim().is_empty() || new_session.trim().is_empty() {
        return Err("fork 检查点改绑缺少新旧会话 id".to_string());
    }
    if old_session == new_session {
        return Err("fork 检查点改绑的新旧会话 id 相同".to_string());
    }
    if target_ordinal == 0 {
        return Err("fork 检查点改绑的目标序号必须大于 0".to_string());
    }
    let mut list = load_checkpoints_for_mutation(root)?;
    let mut rebound = 0usize;
    for cp in &mut list {
        if cp.oc_session == old_session && cp.user_ordinal < target_ordinal {
            cp.oc_session = new_session.to_string();
            rebound += 1;
        }
    }
    if rebound == 0 {
        return Ok(0); // 没有可复制的前序检查点＝不重写名册
    }
    let file = RecordsFile {
        version: 1,
        checkpoints: list,
    };
    let body = serde_json::to_string_pretty(&file).map_err(|e| format!("名册序列化失败：{e}"))?;
    let dir = root.join(".vv");
    fs::create_dir_all(&dir).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    let temp = dir.join(format!(
        "agent-checkpoints.branch-{}-{}.tmp",
        std::process::id(),
        now_millis()
    ));
    fs::write(&temp, body).map_err(|e| format!("fork 检查点临时名册落盘失败：{e}"))?;
    if let Err(e) = fs::rename(&temp, records_path(root)) {
        let _ = fs::remove_file(&temp);
        return Err(format!("fork 检查点名册替换失败：{e}"));
    }
    Ok(rebound)
}

fn replace_records(root: &Path, list: Vec<Checkpoint>, operation: &str) -> Result<(), String> {
    let file = RecordsFile {
        version: 1,
        checkpoints: list,
    };
    let body = serde_json::to_string_pretty(&file).map_err(|e| format!("名册序列化失败：{e}"))?;
    let dir = root.join(".vv");
    fs::create_dir_all(&dir).map_err(|e| format!(".vv 目录建不成：{e}"))?;
    let temp = dir.join(format!(
        "agent-checkpoints.{operation}-{}-{}.tmp",
        std::process::id(),
        now_millis()
    ));
    fs::write(&temp, body).map_err(|e| format!("{operation} 检查点临时名册落盘失败：{e}"))?;
    if let Err(e) = fs::rename(&temp, records_path(root)) {
        let _ = fs::remove_file(&temp);
        return Err(format!("{operation} 检查点名册替换失败：{e}"));
    }
    Ok(())
}

/// 整线程 fork：源检查点原样保留，副本换新 id 并绑定新会话。
pub fn clone_checkpoints_for_thread_fork(
    root: &Path,
    old_session: &str,
    new_session: &str,
) -> Result<usize, String> {
    clone_checkpoints_for_thread_fork_through(root, old_session, new_session, u64::MAX)
}

/// 只复制当前活跃历史覆盖的检查点；回滚后已隐藏的旧轮次不许随 fork 复活。
pub fn clone_checkpoints_for_thread_fork_through(
    root: &Path,
    old_session: &str,
    new_session: &str,
    user_message_count: u64,
) -> Result<usize, String> {
    if old_session.trim().is_empty() || new_session.trim().is_empty() {
        return Err("整会话 fork 检查点复制缺少新旧会话 id".to_string());
    }
    if old_session == new_session {
        return Err("整会话 fork 检查点复制的新旧会话 id 相同".to_string());
    }
    let mut list = load_checkpoints_for_mutation(root)?;
    if list.iter().any(|cp| cp.oc_session == new_session) {
        return Ok(0);
    }
    let sources: Vec<Checkpoint> = list
        .iter()
        .filter(|cp| cp.oc_session == old_session && cp.user_ordinal <= user_message_count)
        .cloned()
        .collect();
    if sources.is_empty() {
        return Ok(0);
    }
    let mut next_id = next_id(&list);
    let mut cloned = 0usize;
    for mut cp in sources {
        cp.id = next_id;
        next_id += 1;
        cp.oc_session = new_session.to_string();
        list.push(cp);
        cloned += 1;
    }
    replace_records(root, list, "thread-fork")?;
    Ok(cloned)
}

/// 后端会话删除落定后，只清该会话的检查点；404 幂等重试也走这里。
pub fn delete_checkpoints_for_session(root: &Path, session: &str) -> Result<usize, String> {
    if session.trim().is_empty() {
        return Err("删除检查点缺少会话 id".to_string());
    }
    let mut list = load_checkpoints_for_mutation(root)?;
    let before = list.len();
    list.retain(|cp| cp.oc_session != session);
    let removed = before - list.len();
    if removed == 0 {
        return Ok(0);
    }
    replace_records(root, list, "thread-delete")?;
    Ok(removed)
}

/// 下一颗 id（名册最大 id＋1——⛔ 用长度：剪帽后长度会回退，id 必须单调）。
pub fn next_id(list: &[Checkpoint]) -> u64 {
    list.iter().map(|c| c.id).max().unwrap_or(0) + 1
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vvcp-{}-{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    /// 「git 说这里拿不到仓库账」那一支的现场。⚠ 这一格⛔ 能拿"temp 里的空目录"当现场：本仓的 TEMP（`.tmpbuild`）
    /// 连整棵工作区都住在**上层** git 仓库里（R434 现读：`D:\Visual Studio Code\Something\.git` 在场），空目录那发会被
    /// 上层仓库替答——`rev-parse` 回 true ⇒ 一直走到 `git add` 才撞 ignore advice（＝上一版这一格偶发炸的真因）。
    /// 桩＝就地造一颗坏 `.git` 文件：git 的向上搜索到此为止并报"not a git repository"，走的正是产品里那一支。
    /// （同形写法在 `mcpserver.rs` 的回退点那格早已用过：`fs::write(base.join(".git"), "this is not a gitdir line")`。）
    fn island_without_repo(tag: &str) -> PathBuf {
        let p = tmp(tag);
        fs::write(p.join(".git"), "this is not a gitdir line").unwrap();
        p
    }

    fn have_git() -> bool {
        Command::new("git")
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
    }

    fn git_ok(root: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .current_dir(root)
            .args(args)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "git {:?} 失败：{}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).trim_end().to_string()
    }

    // ── 纯函数格 ────────────────────────────────────────────────────────────

    /// 块⑤：diff --stat 截断——帽内原样（空行过滤＝形状归一）；超帽＝前 cap-2 行＋截断注
    /// （共几行点名）＋summary 行留尾；空/全白＝空串（段缺席，⛔ 编「无改动」）。
    #[test]
    fn clip_diff_stat_caps_and_keeps_summary() {
        // 帽内：原样
        let small = " src/a.v | 5 ++--\n 1 file changed, 3 insertions(+), 2 deletions(-)";
        assert_eq!(clip_diff_stat(small, 40), small);
        // 超帽：49 文件行＋summary＝50 行，cap 40 ⇒ 38 行头＋注＋summary
        let mut lines: Vec<String> = (0..49).map(|i| format!(" src/f{i}.v | {i} +-")).collect();
        lines.push(" 49 files changed, 49 insertions(+)".to_string());
        let big = lines.join("\n");
        let out = clip_diff_stat(&big, 40);
        let out_lines: Vec<&str> = out.lines().collect();
        assert_eq!(
            out_lines.len(),
            40,
            "帽咬后整好 40 行（38 头＋注＋summary）"
        );
        assert!(out_lines[0].contains("src/f0.v"), "头行留住");
        assert!(out_lines[37].contains("src/f37.v"), "第 38 行留住");
        assert!(
            out_lines[38].contains("共 50 行，只列前 38 行"),
            "截断注点名共几行：{}",
            out_lines[38]
        );
        assert!(
            out_lines[39].contains("49 files changed"),
            "summary 行永远留尾"
        );
        // 空/全白＝空串
        assert_eq!(clip_diff_stat("", 40), "");
        assert_eq!(clip_diff_stat("  \n\n ", 40), "");
    }

    #[test]
    fn porcelain_z_picks_only_untracked() {
        let z = "?? a.v\0 M b.v\0?? deep/x.v\0?? .vv/snapshots/1/a.v\0R  old\0new\0";
        let got = parse_untracked_z(z);
        assert_eq!(
            got,
            vec!["a.v", "deep/x.v", ".vv/snapshots/1/a.v"],
            "只收 ?? 帧（-z 无转义）"
        );
    }

    #[test]
    fn vv_internal_filter_normalizes_slashes() {
        assert!(is_vv_internal(".vv"));
        assert!(is_vv_internal(".vv/snapshots/1/a.v"));
        assert!(
            is_vv_internal(".vv\\agent-checkpoints.json"),
            "Windows 反斜杠也要认"
        );
        assert!(!is_vv_internal("a.v"));
        assert!(!is_vv_internal("src/.vvx"), "前缀误伤：.vvx 不是 .vv");
    }

    #[test]
    fn records_roundtrip_and_cap() {
        let root = tmp("records");
        assert!(load_checkpoints(&root).is_empty(), "没记过＝空名册");
        for i in 1..=(KEEP_CHECKPOINTS + 5) {
            append_checkpoint(
                &root,
                Checkpoint {
                    id: i as u64,
                    user_ordinal: i as u64,
                    oc_session: "ses_x".into(),
                    sha: Some(format!("sha{i}")),
                    why: None,
                    at: i as u64,
                    prompt: format!("p{i}"),
                },
            )
            .unwrap();
        }
        let list = load_checkpoints(&root);
        assert_eq!(list.len(), KEEP_CHECKPOINTS, "名册戴帽");
        assert_eq!(
            list.last().unwrap().prompt,
            format!("p{}", KEEP_CHECKPOINTS + 5)
        );
        assert_eq!(
            next_id(&list),
            (KEEP_CHECKPOINTS + 6) as u64,
            "id 单调不随剪帽回退"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn fork_rebinds_only_checkpoints_before_the_target_user_message() {
        let root = tmp("fork-rebind");
        let rows = [
            (1, 0, "ses_old"),
            (2, 1, "ses_old"),
            (3, 2, "ses_old"),
            (4, 3, "ses_old"), // 目标用户消息之前的工作树＝不随 fork 复制
            (5, 4, "ses_old"),
            (6, 1, "ses_other"),
        ];
        for (id, ordinal, session) in rows {
            append_checkpoint(
                &root,
                Checkpoint {
                    id,
                    user_ordinal: ordinal,
                    oc_session: session.into(),
                    sha: Some(format!("sha-{id}")),
                    why: None,
                    at: id,
                    prompt: format!("prompt-{id}"),
                },
            )
            .unwrap();
        }
        let before = load_checkpoints(&root);
        assert_eq!(
            rebind_checkpoints_for_fork(&root, "ses_old", "ses_new", 3),
            Ok(3)
        );
        let after = load_checkpoints(&root);
        assert_eq!(after.len(), before.len(), "fork 只改会话归属，不增删检查点");
        for (old, new) in before.iter().zip(&after) {
            let expected = if old.oc_session == "ses_old" && old.user_ordinal < 3 {
                "ses_new"
            } else {
                old.oc_session.as_str()
            };
            assert_eq!(new.oc_session, expected, "第 {} 颗改绑边界", old.id);
            assert_eq!(new.id, old.id);
            assert_eq!(new.user_ordinal, old.user_ordinal);
            assert_eq!(new.sha, old.sha);
            assert_eq!(new.why, old.why);
            assert_eq!(new.at, old.at);
            assert_eq!(new.prompt, old.prompt, "⛔ 碰检查点内容");
        }
        assert_eq!(
            rebind_checkpoints_for_fork(&root, "ses_old", "ses_new", 3),
            Ok(0),
            "重复落定不二次改绑"
        );
        assert!(
            !fs::read_dir(root.join(".vv"))
                .unwrap()
                .flatten()
                .any(|e| e.file_name().to_string_lossy().ends_with(".tmp")),
            "原子替换后不留临时档"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn thread_fork_clones_all_checkpoints_without_mutating_source() {
        let root = tmp("thread-fork-clone");
        let rows = [
            (1, 0, "ses_old"),
            (2, 1, "ses_old"),
            (3, 2, "ses_old"),
            (4, 3, "ses_old"),
            (5, 1, "ses_other"),
        ];
        for (id, ordinal, session) in rows {
            append_checkpoint(
                &root,
                Checkpoint {
                    id,
                    user_ordinal: ordinal,
                    oc_session: session.into(),
                    sha: Some(format!("sha-{id}")),
                    why: Some(format!("why-{id}")),
                    at: id,
                    prompt: format!("prompt-{id}"),
                },
            )
            .unwrap();
        }
        let before = load_checkpoints(&root);
        assert_eq!(
            clone_checkpoints_for_thread_fork(&root, "ses_old", "ses_new"),
            Ok(4)
        );
        let after = load_checkpoints(&root);
        assert_eq!(
            after.len(),
            before.len() + 4,
            "整会话 fork 只追加副本，不删源行"
        );
        for source in &before {
            assert!(
                after.iter().any(|cp| cp == source),
                "源检查点第 {} 颗被改动",
                source.id
            );
        }
        let copies: Vec<_> = after
            .iter()
            .filter(|cp| cp.oc_session == "ses_new")
            .collect();
        assert_eq!(copies.len(), 4, "旧会话全部检查点都要复制");
        for source in before.iter().filter(|cp| cp.oc_session == "ses_old") {
            let copy = copies
                .iter()
                .find(|cp| {
                    cp.at == source.at
                        && cp.user_ordinal == source.user_ordinal
                        && cp.prompt == source.prompt
                })
                .expect("副本必须保留检查点内容");
            assert_ne!(copy.id, source.id, "副本不能沿用源 id");
            assert_eq!(copy.user_ordinal, source.user_ordinal);
            assert_eq!(copy.sha, source.sha);
            assert_eq!(copy.why, source.why);
            assert_eq!(copy.at, source.at);
            assert_eq!(copy.prompt, source.prompt);
        }
        let mut ids = std::collections::HashSet::new();
        for cp in &after {
            assert!(ids.insert(cp.id), "检查点 id 必须全册唯一：{}", cp.id);
        }
        assert_eq!(
            clone_checkpoints_for_thread_fork(&root, "ses_old", "ses_new"),
            Ok(0),
            "重复 fork 不二次克隆"
        );
        assert_eq!(load_checkpoints(&root), after, "重复调用不得再改名册");
        assert!(
            fs::read_dir(root.join(".vv"))
                .unwrap()
                .flatten()
                .all(|e| !e.file_name().to_string_lossy().ends_with(".tmp")),
            "原子替换后不留临时档"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn thread_fork_through_active_count_excludes_inactive_checkpoints() {
        let root = tmp("thread-fork-active");
        let rows = [
            (1, 0, "ses_old"),
            (2, 1, "ses_old"),
            (3, 2, "ses_old"),
            (4, 1, "ses_other"),
        ];
        for (id, ordinal, session) in rows {
            append_checkpoint(
                &root,
                Checkpoint {
                    id,
                    user_ordinal: ordinal,
                    oc_session: session.into(),
                    sha: Some(format!("sha-{id}")),
                    why: None,
                    at: id,
                    prompt: format!("prompt-{id}"),
                },
            )
            .unwrap();
        }
        let before = load_checkpoints(&root);
        assert_eq!(
            clone_checkpoints_for_thread_fork_through(&root, "ses_old", "ses_new", 1),
            Ok(2)
        );
        let after = load_checkpoints(&root);
        let copies: Vec<_> = after
            .iter()
            .filter(|cp| cp.oc_session == "ses_new")
            .collect();
        assert_eq!(copies.len(), 2, "只复制活跃用户数以内的检查点");
        assert_eq!(
            copies.iter().map(|cp| cp.user_ordinal).collect::<Vec<_>>(),
            vec![0, 1]
        );
        for source in &before {
            assert!(
                after.iter().any(|cp| cp == source),
                "源检查点不得被移动或改写"
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn append_checkpoint_replaces_revoked_same_and_future_ordinals() {
        let root = tmp("checkpoint-ordinal-reuse");
        let cp = |id: u64, user_ordinal: u64, session: &str, prompt: &str| Checkpoint {
            id,
            user_ordinal,
            oc_session: session.into(),
            sha: Some(format!("sha-{id}")),
            why: None,
            at: id,
            prompt: prompt.into(),
        };
        for row in [
            cp(1, 0, "ses_old", "sentinel"),
            cp(2, 1, "ses_old", "active-1"),
            cp(3, 2, "ses_old", "revoked-2"),
            cp(4, 3, "ses_old", "revoked-3"),
            cp(5, 2, "ses_other", "other-2"),
        ] {
            append_checkpoint(&root, row).unwrap();
        }
        append_checkpoint(&root, cp(6, 2, "ses_old", "replacement-2")).unwrap();

        let list = load_checkpoints(&root);
        let active: Vec<_> = list.iter().filter(|c| c.oc_session == "ses_old").collect();
        assert_eq!(
            active.iter().map(|c| c.user_ordinal).collect::<Vec<_>>(),
            vec![0, 1, 2],
            "回滚后同序号重写要摘掉旧同号与已撤销的未来轮次"
        );
        assert!(active.iter().any(|c| c.prompt == "replacement-2"));
        assert!(!active
            .iter()
            .any(|c| c.prompt == "revoked-2" || c.prompt == "revoked-3"));
        assert!(list
            .iter()
            .any(|c| c.oc_session == "ses_other" && c.prompt == "other-2"));

        assert_eq!(
            clone_checkpoints_for_thread_fork_through(&root, "ses_old", "ses_new", 2),
            Ok(3)
        );
        let copies: Vec<_> = load_checkpoints(&root)
            .into_iter()
            .filter(|c| c.oc_session == "ses_new")
            .collect();
        assert_eq!(
            copies.iter().map(|c| c.user_ordinal).collect::<Vec<_>>(),
            vec![0, 1, 2]
        );
        assert!(copies.iter().any(|c| c.prompt == "replacement-2"));
        assert!(!copies.iter().any(|c| c.prompt == "revoked-3"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn thread_mutations_fail_closed_on_corrupt_records() {
        let root = tmp("checkpoint-mutation-corrupt");
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv").join(RECORDS_NAME), "这不是 JSON").unwrap();

        let fork = clone_checkpoints_for_thread_fork_through(&root, "ses_old", "ses_new", 2);
        assert!(fork.is_err(), "坏名册不得被当成空册伪报 fork 成功");
        assert!(fork.unwrap_err().contains("名册"));
        assert_eq!(
            fs::read_to_string(root.join(".vv").join(RECORDS_NAME)).unwrap(),
            "这不是 JSON"
        );

        let delete = delete_checkpoints_for_session(&root, "ses_old");
        assert!(delete.is_err(), "坏名册不得被当成空册伪报 delete 成功");
        assert!(delete.unwrap_err().contains("名册"));
        assert_eq!(
            fs::read_to_string(root.join(".vv").join(RECORDS_NAME)).unwrap(),
            "这不是 JSON"
        );

        let missing = tmp("checkpoint-mutation-missing");
        assert_eq!(
            clone_checkpoints_for_thread_fork_through(&missing, "ses_old", "ses_new", 2),
            Ok(0)
        );
        assert_eq!(delete_checkpoints_for_session(&missing, "ses_old"), Ok(0));
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&missing);
    }

    #[test]
    fn delete_checkpoints_removes_only_the_target_session_and_is_idempotent() {
        let root = tmp("checkpoint-delete-session");
        let rows = [
            (1, 0, "ses_keep"),
            (2, 1, "ses_delete"),
            (3, 2, "ses_keep"),
            (4, 3, "ses_delete"),
        ];
        for (id, ordinal, session) in rows {
            append_checkpoint(
                &root,
                Checkpoint {
                    id,
                    user_ordinal: ordinal,
                    oc_session: session.into(),
                    sha: Some(format!("sha-{id}")),
                    why: None,
                    at: id,
                    prompt: format!("prompt-{id}"),
                },
            )
            .unwrap();
        }
        let before = load_checkpoints(&root);
        assert_eq!(delete_checkpoints_for_session(&root, "ses_delete"), Ok(2));
        let after = load_checkpoints(&root);
        assert_eq!(after.len(), 2, "只删目标会话的两颗");
        assert!(after.iter().all(|cp| cp.oc_session != "ses_delete"));
        for source in before.iter().filter(|cp| cp.oc_session == "ses_keep") {
            assert!(
                after.iter().any(|cp| cp == source),
                "别家检查点第 {} 颗被改动",
                source.id
            );
        }
        assert_eq!(
            delete_checkpoints_for_session(&root, "ses_delete"),
            Ok(0),
            "重复删除返回 0"
        );
        assert_eq!(load_checkpoints(&root), after, "重复删除不得再改名册");
        assert!(
            fs::read_dir(root.join(".vv"))
                .unwrap()
                .flatten()
                .all(|e| !e.file_name().to_string_lossy().ends_with(".tmp")),
            "原子替换后不留临时档"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn corrupt_records_are_moved_aside_not_silenced() {
        let root = tmp("corrupt");
        fs::create_dir_all(root.join(".vv")).unwrap();
        fs::write(root.join(".vv").join(RECORDS_NAME), "这不是 JSON").unwrap();
        assert!(load_checkpoints(&root).is_empty());
        let moved = fs::read_dir(root.join(".vv")).unwrap().flatten().any(|e| {
            e.file_name()
                .to_string_lossy()
                .starts_with("agent-checkpoints.corrupt-")
        });
        assert!(moved, "坏名册要挪 .corrupt 留证，不会静默当空");
        let _ = fs::remove_dir_all(&root);
    }

    // ── 真 git 格（git 缺席＝跳过，⛔ 装绿） ─────────────────────────────────

    /// 覆盖清单（本机信任域③）：现文↔影子的差册＝改/加/删全量档名一颗不多一颗不少（git 字典序）；
    /// 零差＝空册（卡上「0 颗会变」是真话，⛔ 编「无改动」）；.vv 内部档永不进册（影子面口径）。
    /// 反向自证：diff 两参颠倒（旧→新）册子照样长这样——真反证在「摘 capture_tree 现捕、拿
    /// 名册里旧影子顶替现文」：现场改动进不了册＝本格红。
    #[test]
    fn rewind_touch_list_names_exactly_the_delta() {
        if !have_git() {
            eprintln!("git 不在 PATH，跳过真 git 格");
            return;
        }
        let root = tmp("touchlist");
        git_ok(&root, &["init", "-q"]);
        git_ok(&root, &["config", "user.email", "vv@test"]);
        git_ok(&root, &["config", "user.name", "vv"]);
        fs::write(root.join("a.v"), "A1").unwrap();
        fs::write(root.join("gone.v"), "G1").unwrap();
        git_ok(&root, &["add", "."]);
        git_ok(&root, &["commit", "-q", "-m", "init"]);
        let sha = shadow_commit(&root, "cp1").expect("影子 commit");
        // 影子之后：改 a.v、删 gone.v、新 b.v、.vv 内部档不进册
        fs::write(root.join("a.v"), "A2").unwrap();
        fs::remove_file(root.join("gone.v")).unwrap();
        fs::write(root.join("b.v"), "B1").unwrap();
        fs::write(root.join(".vv/internal.txt"), "x").unwrap(); // .vv 已在（影子 commit 建过）；内部档永不进册
        let got = rewind_touch_list(&root, &sha).expect("差册要算得出");
        assert_eq!(
            got,
            vec!["a.v".to_string(), "b.v".to_string(), "gone.v".to_string()],
            "改/加/删全量同册: {got:?}"
        );
        // 零差＝空册（现文树＝刚落的那颗影子）
        let sha2 = shadow_commit(&root, "cp2").expect("第二颗影子");
        let none = rewind_touch_list(&root, &sha2).expect("零差册要算得出");
        assert!(none.is_empty(), "现文＝影子 ⇒ 空册: {none:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn shadow_commit_and_restore_roundtrip() {
        if !have_git() {
            eprintln!("git 不在 PATH，跳过真 git 格");
            return;
        }
        let root = tmp("git");
        git_ok(&root, &["init", "-q"]);
        git_ok(&root, &["config", "user.email", "vv@test"]);
        git_ok(&root, &["config", "user.name", "vv"]);
        // 现场：已跟踪 a.v＋未跟踪 b.v＋.vv 内部档＋被 ignore 的档
        fs::write(root.join("a.v"), "A1").unwrap();
        git_ok(&root, &["add", "a.v"]);
        git_ok(&root, &["commit", "-q", "-m", "init"]);
        fs::write(root.join("b.v"), "B1").unwrap();
        fs::create_dir_all(root.join(".vv/snapshots/1")).unwrap();
        fs::write(root.join(".vv/snapshots/1/a.v"), "网里的版本").unwrap();
        fs::write(root.join("ignored.bin"), "IGN").unwrap();
        fs::write(root.join(".gitignore"), "ignored.bin\n.vv/\n").unwrap();

        let head_before = git_ok(&root, &["rev-parse", "HEAD"]);
        let sha1 = shadow_commit(&root, "cp1").expect("首颗影子 commit");
        // ① .vv 与 ignore 档都不进影子树
        let tree = git_ok(&root, &["ls-tree", "-r", &sha1, "--name-only"]);
        assert!(
            tree.contains("a.v") && tree.contains("b.v"),
            "跟踪＋未跟踪都要罩：{tree}"
        );
        assert!(!tree.contains(".vv"), ".vv 永不进影子：{tree}");
        assert!(!tree.contains("ignored.bin"), "ignore 档照尊：{tree}");
        // ② 用户真 git 状态一毫米没动（HEAD 还指 init、真索引没有 b.v）
        assert_eq!(
            git_ok(&root, &["rev-parse", "HEAD"]),
            head_before,
            "用户 HEAD 不许被影子面碰"
        );
        let staged = git_ok(&root, &["ls-files"]);
        assert!(!staged.contains("b.v"), "影子面⛔ 碰用户真索引：{staged}");

        // 第二轮前：改 a.v、新建 c.v、删 b.v → 第二颗影子
        fs::write(root.join("a.v"), "A2").unwrap();
        fs::write(root.join("c.v"), "C2").unwrap();
        fs::remove_file(root.join("b.v")).unwrap();
        let sha2 = shadow_commit(&root, "cp2").expect("第二颗影子 commit");
        assert_ne!(sha1, sha2, "两颗独立 commit");
        assert_eq!(
            git_ok(&root, &["rev-parse", &format!("{sha2}^")]),
            sha1,
            "影子链父子相连"
        );

        // 第三轮又动了一轮（a.v→A3、新建 d.v），然后回滚到第二颗
        fs::write(root.join("a.v"), "A3").unwrap();
        fs::write(root.join("d.v"), "D3").unwrap();
        let rep = restore_from_tree(&root, &sha2).expect("回滚到 cp2");
        assert_eq!(
            fs::read_to_string(root.join("a.v")).unwrap(),
            "A2",
            "改过的档盖回检查点那版"
        );
        assert_eq!(
            fs::read_to_string(root.join("c.v")).unwrap(),
            "C2",
            "检查点时在场的档还在"
        );
        assert!(!root.join("b.v").exists(), "cp2 时删掉的档不回魂");
        assert!(!root.join("d.v").exists(), "检查点之后新建的档被摘掉");
        assert_eq!(
            fs::read_to_string(root.join(".vv/snapshots/1/a.v")).unwrap(),
            "网里的版本",
            ".vv 内部一根汗毛不动"
        );
        assert_eq!(
            fs::read_to_string(root.join("ignored.bin")).unwrap(),
            "IGN",
            "ignore 档不动"
        );
        assert!(
            rep.restored >= 2 && rep.removed == 1,
            "报告读数诚实：{rep:?}"
        );
        // 用户真 git 还是一毫米没动（工作树本来就该被回滚改写——真不变量＝索引/HEAD 没碰）
        assert_eq!(
            git_ok(&root, &["diff", "--cached", "--name-only"]),
            "",
            "用户真索引不许被影子面碰"
        );
        assert_eq!(git_ok(&root, &["ls-files"]), "a.v", "真索引名册一颗不多");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn non_git_project_degrades_readably() {
        if !have_git() {
            eprintln!("git 不在 PATH，跳过");
            return;
        }
        let root = island_without_repo("nogit");
        let err = shadow_commit(&root, "cp").unwrap_err();
        assert!(
            err.contains("不在 git 仓库"),
            "拿不到仓库账要给可读 why：{err}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// R669：非 git 工程的「仅会话」不再被 T0 硬拦——OpenCode 的文件快照本来就只在
    /// git worktree 里采，这里没有可连带还原的文件面，交 None 让回滚只退消息。
    #[test]
    fn session_guard_tree_skips_non_git_island() {
        if !have_git() {
            eprintln!("git 不在 PATH，跳过");
            return;
        }
        let root = island_without_repo("session-guard-nogit");
        assert_eq!(
            session_guard_tree(&root).unwrap(),
            None,
            "非 git＝无代码面可兜，⛔ 报错拦会话"
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 结构性拿不到那一脸（R434 现读）：工程所在目录被**上层**仓库的 ignore 规则整颗挡住——`rev-parse` 说
    /// "在仓库里"，而 `git add` 当场拒。本仓自己就是这种现场（官方跑批把 TEMP 指到 `.tmpbuild`＝被 ignore）。
    /// 判据＝那句 why 既要点名"被上层 ignore 挡住"，也要说清**快照网还在兜**——只念 git 的 advice＝读者以为回退全没了。
    #[test]
    fn ignored_project_says_which_net_still_catches() {
        if !have_git() {
            eprintln!("git 不在 PATH，跳过");
            return;
        }
        let outer = tmp("ignouter");
        let inner = outer.join("inner");
        fs::create_dir_all(&inner).unwrap();
        git_ok(&outer, &["init", "-q"]);
        git_ok(&outer, &["config", "user.email", "vv@test"]);
        git_ok(&outer, &["config", "user.name", "vv"]);
        fs::write(outer.join(".gitignore"), "inner/\n").unwrap();
        fs::write(inner.join("a.v"), "A1").unwrap();
        let err = shadow_commit(&inner, "cp").unwrap_err();
        assert!(
            err.contains("被上层 git 仓库的 ignore 规则整颗挡住"),
            "ignore 脸要说清是谁挡的：{err}"
        );
        assert!(
            err.contains("快照网") && err.contains("restoreSnapshot"),
            "同一句里要交代哪张网还在兜、退版问谁：{err}"
        );
        let _ = fs::remove_dir_all(&outer);
    }
}
