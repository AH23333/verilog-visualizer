//! 回退网的**消费端**（#191）：把 `.vv/snapshots/` 里那些槽换成用户点得到的一颗"上一版"。
//!
//! 为什么这一档必须存在：R278/R280/R284 把网罩到了两壳的写面上，回包也确实说出了第几版——但**没有人**
//! 能从那句话走回那颗文件。一张退不回去的网与⛔ 有网只差"盘上多了几字节"，而对用户是同一件事：
//! 上一次误覆盖还是救不回来。所以这一档量的不是"能不能列"，而是"按一下就换回来"。
//!
//! 三条读侧纪律（都对应一颗真缺陷，⛔ 只写在注释里）：
//!  ① **列出来的每一版都要当场验槽还在**（`present`）。索引里的幽灵行＝指着已删槽说"能退"，
//!     用户按下去才知道是空的＝比不列更坏（R288 剪枝那一维的消费侧对偶）。
//!  ② **读不懂的行要报颗数**（`unreadableRows`）：⛔ `catch{continue}`——那正是 #167 那一族"少报了还剩几颗"。
//!  ③ 退回这一枪**自己也走网**：于是"退错了"还能再退回来，撤销不需要第二条通道。
use serde_json::Value;
use std::fs;
use std::path::Path;

/// 一版＝索引里的一行＋那颗槽在不在盘上。
/// R351：`rel` 字段摘除——生产消费端（protocol.rs 的 `listSnapshots` 映射）回包带的是调用方
/// 自己那颗 `path`，tests 也没读这颗字段＝真死码（填进来没人消费），整颗摘掉。
pub(crate) struct Version {
    pub seq: u64,
    pub at: u64,
    pub old_bytes: u64,
    pub new_bytes: u64,
    pub present: bool,
}

pub(crate) struct ListOut {
    /// 按 seq 从新到旧、且不超过帽的那一段。
    pub versions: Vec<Version>,
    /// 帽前匹配到的颗数（⛔ 由 `versions.len()` 算——列表长度＝这次画得出来几颗，档上有几版＝另一件事）。
    pub total: usize,
    pub truncated: bool,
    /// 索引档在不在盘上。⛔ 把"从没留过"与"读不到"折成同一颗空列表（R167a 那一族的反面）。
    pub index_present: bool,
    /// 索引里读不懂／缺关键字段的行数（这些行既没进列表也没被静默丢掉）。
    pub unreadable_rows: usize,
}

fn slot_path(root: &Path, seq: u64, rel: &str) -> std::path::PathBuf {
    crate::snapshots::root_of_snapshots(root)
        .join(seq.to_string())
        .join(rel)
}

/// 列出某一档留过的版本。`cap`＝清单帽（调用方给，正本＝`SCAN_CAP`）。
pub(crate) fn list_versions(root: &Path, rel: &str, cap: usize) -> ListOut {
    let idx = crate::snapshots::root_of_snapshots(root).join(crate::snapshots::INDEX_NAME);
    let raw = match fs::read_to_string(&idx) {
        Ok(s) => s,
        Err(_) => {
            return ListOut {
                versions: vec![],
                total: 0,
                truncated: false,
                index_present: idx.exists(),
                unreadable_rows: 0,
            }
        }
    };
    let mut rows: Vec<Version> = Vec::new();
    let mut unreadable = 0usize;
    for line in raw.lines().filter(|l| !l.trim().is_empty()) {
        let parsed: Value = match serde_json::from_str(line) {
            Ok(v) => v,
            Err(_) => {
                unreadable += 1;
                continue;
            }
        };
        let (Some(seq), Some(got_rel)) = (
            parsed.get("seq").and_then(|v| v.as_u64()),
            parsed.get("rel").and_then(|v| v.as_str()),
        ) else {
            unreadable += 1;
            continue;
        };
        if got_rel.replace('\\', "/") != rel {
            continue;
        }
        rows.push(Version {
            seq,
            at: parsed.get("at").and_then(|v| v.as_u64()).unwrap_or(0),
            old_bytes: parsed.get("oldBytes").and_then(|v| v.as_u64()).unwrap_or(0),
            new_bytes: parsed.get("newBytes").and_then(|v| v.as_u64()).unwrap_or(0),
            present: slot_path(root, seq, rel).is_file(),
        });
    }
    rows.sort_by(|a, b| b.seq.cmp(&a.seq));
    let total = rows.len();
    let truncated = total > cap;
    rows.truncate(cap);
    ListOut {
        versions: rows,
        total,
        truncated,
        index_present: true,
        unreadable_rows: unreadable,
    }
}

/// 退回一版：把那颗槽的字节写回原路径（**这一枪自己也走网**，所以当前版不会丢）。
/// 交回 `Err(带码句子)` 的唯一含义＝那一枪没动盘。
pub(crate) fn restore(
    root: &Path,
    rel: &str,
    seq: u64,
    read_cap: u64,
) -> Result<RestoreOut, String> {
    // R476：与写面同尺（完整性集）——旧形这颗自己抄的扫描尺会把 R474 后已放开的
    // .github/… 快照回退拒掉＝「能写、能留版、退不回来」的两阶段分家。
    crate::protocol::refuse_excluded_dirs(rel, "restoreSnapshot", "退", false)?;
    let slot = slot_path(root, seq, rel);
    if !slot.is_file() {
        let listed = list_versions(root, rel, usize::MAX)
            .versions
            .into_iter()
            .any(|v| v.seq == seq);
        return Err(crate::protocol::errf(
            "NOT_FOUND",
            format!(
                "restoreSnapshot 没退：第 {seq} 版的槽不在（{}）{}",
                slot.display(),
                if listed {
                    "——索引里还留着这一行，说明它已随保留帽被剪掉"
                } else {
                    "——索引里也没这一版"
                }
            ),
        ));
    }
    let meta = fs::metadata(&slot)
        .map_err(|e| crate::protocol::errf("HANDLER_ERROR", format!("读第 {seq} 版失败：{e}")))?;
    if meta.len() > read_cap {
        return Err(crate::protocol::errf(
            "TOO_LARGE",
            format!(
                "restoreSnapshot 没退：第 {seq} 版有 {} 字节，超过宿主文件桥上限 {read_cap} 字节",
                meta.len()
            ),
        ));
    }
    let bytes = fs::read(&slot)
        .map_err(|e| crate::protocol::errf("HANDLER_ERROR", format!("读第 {seq} 版失败：{e}")))?;
    let target = root.join(rel);
    let on_disk = fs::metadata(&target).ok().map(|m| m.len());
    let snap = crate::snapshots::write_with_snapshot(root, &target, &bytes).map_err(|e| {
        crate::protocol::errf(
            "HANDLER_ERROR",
            format!("restoreSnapshot 没退：写盘失败：{e}"),
        )
    })?;
    Ok(RestoreOut {
        bytes: bytes.len(),
        restored_from: seq,
        snapshot: snap,
        created: on_disk.is_none(),
    })
}

#[derive(Debug)]
pub(crate) struct RestoreOut {
    pub bytes: usize,
    pub restored_from: u64,
    /// 这一枪自己留下的那一版（`None`＝目标本来不存在＝没有上一版可留，与网本体同一口径）。
    pub snapshot: Option<u64>,
    pub created: bool,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vvroll-{}-{}", tag, std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn write(root: &Path, rel: &str, body: &str) -> Option<u64> {
        crate::snapshots::write_with_snapshot(root, &root.join(rel), body.as_bytes()).unwrap()
    }

    #[test]
    fn lists_every_kept_version_newest_first() {
        let root = tmp("list");
        write(&root, "top.djs", "v1");
        write(&root, "top.djs", "v2");
        write(&root, "top.djs", "v3");
        let out = list_versions(&root, "top.djs", 50);
        assert!(out.index_present, "留过三版＝索引档在场");
        assert_eq!(out.total, 2, "只留有上一版的两枪（新建那一枪没有上一版）");
        assert_eq!(out.unreadable_rows, 0);
        let seqs: Vec<u64> = out.versions.iter().map(|v| v.seq).collect();
        assert!(
            seqs.windows(2).all(|w| w[0] > w[1]),
            "列表必须从新到旧：{seqs:?}"
        );
        assert!(out.versions.iter().all(|v| v.present), "列出来的每颗槽都在");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn other_files_do_not_leak_in() {
        let root = tmp("filter");
        write(&root, "top.djs", "a");
        write(&root, "top.djs", "b");
        fs::create_dir_all(root.join("tb")).unwrap(); // 网的第②支⛔ 顺手建父目录（那颗主人＝fs.createFolder），夹具自己先摆好现场
        write(&root, "tb/x.djs", "c");
        write(&root, "tb/x.djs", "d");
        assert_eq!(
            list_versions(&root, "tb/x.djs", 50).total,
            1,
            "按档名过滤：别的档⛔ 混进来"
        );
        assert_eq!(
            list_versions(&root, "missing.djs", 50).total,
            0,
            "没留过的档＝空列表而索引在场"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn ghost_row_is_reported_not_offered() {
        let root = tmp("ghost");
        write(&root, "top.djs", "a");
        write(&root, "top.djs", "b");
        // 手动抹掉最老那颗槽＝造出索引里的一行幽灵（R288 之后正常不该出现，消费端照验）
        let oldest = list_versions(&root, "top.djs", 50)
            .versions
            .last()
            .unwrap()
            .seq;
        fs::remove_dir_all(crate::snapshots::root_of_snapshots(&root).join(oldest.to_string()))
            .unwrap();
        let out = list_versions(&root, "top.djs", 50);
        assert_eq!(
            out.versions.iter().filter(|v| !v.present).count(),
            1,
            "幽灵行要看得见⛔ 被当成能退"
        );
        let r = restore(&root, "top.djs", oldest, 2 * 1024 * 1024);
        assert!(r.is_err(), "按一颗已删的槽退＝拒");
        assert!(
            r.unwrap_err().contains("[API_NOT_FOUND]"),
            "拒单要带码：那一版没了"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn restore_puts_the_old_bytes_back_and_snapshots_the_current() {
        let root = tmp("restore");
        write(&root, "top.djs", "one");
        write(&root, "top.djs", "two");
        assert_eq!(fs::read_to_string(root.join("top.djs")).unwrap(), "two");
        let first = list_versions(&root, "top.djs", 50)
            .versions
            .last()
            .unwrap()
            .seq;
        let out = restore(&root, "top.djs", first, 2 * 1024 * 1024).expect("退一版应成");
        assert_eq!(
            fs::read_to_string(root.join("top.djs")).unwrap(),
            "one",
            "正文换回那一版"
        );
        assert_eq!(out.bytes, 3);
        assert!(!out.created, "目标本来在场＝覆写不是新建");
        assert!(
            out.snapshot.is_some(),
            "退回这一枪自己也留了版＝退错了还能再退"
        );
        assert_eq!(
            list_versions(&root, "top.djs", 50).total,
            2,
            "退完仍有上一版可退"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unreadable_index_rows_are_counted() {
        let root = tmp("unreadable");
        write(&root, "top.djs", "a");
        write(&root, "top.djs", "b");
        let idx = crate::snapshots::root_of_snapshots(&root).join(crate::snapshots::INDEX_NAME);
        let kept = fs::read_to_string(&idx).unwrap();
        fs::write(
            &idx,
            format!("这不是 JSON\n{}\n", kept.lines().next().unwrap()),
        )
        .unwrap();
        let out = list_versions(&root, "top.djs", 50);
        assert_eq!(
            out.unreadable_rows, 1,
            "读不懂的行要报颗数，不会静默跳过＝少报了还剩几版"
        );
        assert_eq!(out.total, 1);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn cap_and_missing_index_say_different_things() {
        let root = tmp("cap");
        assert!(
            !list_versions(&root, "top.djs", 50).index_present,
            "从没留过＝索引不在场"
        );
        for i in 0..6 {
            write(&root, "top.djs", &format!("v{i}"));
        }
        let out = list_versions(&root, "top.djs", 3);
        assert_eq!(out.versions.len(), 3, "帽下去的是列表长度");
        assert!(
            out.truncated && out.total > 3,
            "帽咬下去要单独说一句（total＝帽前那颗数）"
        );
        let _ = fs::remove_dir_all(&root);
    }
}
