//! 批次写面（`copyToSandbox`／`importLegacyData`）**中途失败**时那句「已经落了哪几颗」的桌面渲染。
//!
//! 主人＝`shared/partialWriteFacts.ts`，成对判据＝`shared/partialWriteFixtures.json`（两壳吃同一张表，
//! 各写一遍＝同一件事两张脸，与 `mcpserver.rs::render_rollback` 同族病）。
//! 病根（现读，⛔ 一条推的）：两壳都先把整批**验**完再动盘，但**写**那一圈仍是一颗一颗走——后面某颗
//! 撞上盘满／只读／被占用时，前面那几颗已经留在用户的工程里，而回抛那句只有「写入沙盒失败: {os 错}」＝
//! 用户读成"这一发没成"，再按一次就多出 `(2)` 重名副本。所以事实要**说得出**，而且要放在**句首**
//! （屏幕上 `CanvasApp` 把宿主那句截掉尾巴，放句尾＝最要紧那半颗被切掉）。

/// 句子里最多点名几颗（与 TS 主人 `PARTIAL_NAME_CAP` 同值，那颗同值钉住 `tests/unit/partialWrite.test.ts`）。
pub(crate) const NAME_CAP: usize = 3;

/// 一颗都没落＝交回空串（⛔ 造一句「已落成 0/N」＝谎称有过下落）。
/// 分母小于分子时抬到实数：「已落成 2/1 颗」只会让人怀疑工具坏了。
pub(crate) fn sentence(requested: usize, landed: &[String]) -> String {
    if landed.is_empty() {
        return String::new();
    }
    let requested = requested.max(landed.len());
    let shown = landed
        .iter()
        .take(NAME_CAP)
        .cloned()
        .collect::<Vec<String>>()
        .join("、");
    let more = if landed.len() > NAME_CAP {
        format!("…（共 {} 颗）", landed.len())
    } else {
        String::new()
    };
    format!(
        "已落成 {}/{} 颗：{}{}——这几颗真在盘上，再按一次会多出重名副本",
        landed.len(),
        requested,
        shown,
        more
    )
}

/// 把事实接到失败原因**前面**（顺序即判据，见文件头）。空事实＝原样交回原因。
pub(crate) fn with_sentence(base: String, requested: usize, landed: &[String]) -> String {
    let p = sentence(requested, landed);
    if p.is_empty() {
        base
    } else {
        format!("{}｜{}", p, base)
    }
}

/// 从已经带机读码的失败串里折出那颗码（没带＝`HANDLER_ERROR`）。
/// 为什么要这颗：调用点把内层错误串包成新句时**仍要经 `errf`**（桌面"每颗 Err 都带机读码"那条尺
/// 就钉这个形状，⛔ 为接一句话把它放宽＝名册 864 那一族），而内层串本来带码——折出来重贴，
/// 既⛔ 双前缀、也⛔ 把调用方要判的码洗成通用码。
pub(crate) fn code_of(s: &str) -> &str {
    match s.strip_prefix("[API_") {
        Some(rest) => rest
            .splitn(2, ']')
            .next()
            .filter(|c| !c.is_empty())
            .unwrap_or("HANDLER_ERROR"),
        None => "HANDLER_ERROR",
    }
}

/// 去掉机读码前缀、只留给人看的那半句（接到事实后面时⛔ 留两次前缀）。非前缀串原样交回。
pub(crate) fn body_of(s: &str) -> &str {
    if !s.starts_with("[API_") {
        return s;
    }
    match s.find("] ") {
        Some(i) => &s[i + 2..],
        None => s,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn facts(f: &Value) -> (usize, Vec<String>) {
        let landed = f["landed"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect::<Vec<String>>()
            })
            .unwrap_or_default();
        (f["requested"].as_u64().unwrap_or(0) as usize, landed)
    }

    /// 成对判据：同一张 `shared/partialWriteFixtures.json`，桌面与 TS 必须交回**逐字相同**的串。
    #[test]
    fn partial_write_sentence_matches_shared_fixtures() {
        let fx: Value =
            serde_json::from_str(include_str!("../../shared/partialWriteFixtures.json"))
                .expect("shared/partialWriteFixtures.json 读不进（JSON 坏了？）");
        let cases = fx["cases"].as_array().expect("cases 不是数组");
        assert!(
            cases.len() >= 5,
            "成对夹具只 {} 案＝这颗尺瞎了（颗数掉了要能说出去哪了）",
            cases.len()
        );
        for c in cases {
            let (requested, landed) = facts(&c["facts"]);
            let got = match c["kind"].as_str().unwrap_or("render") {
                "compose" => with_sentence(
                    c["reason"].as_str().unwrap_or("?").to_string(),
                    requested,
                    &landed,
                ),
                _ => sentence(requested, &landed),
            };
            let want = c["note"].as_str().unwrap_or("?");
            assert_eq!(
                got,
                want,
                "案[{}] 桌面渲染与夹具不同文",
                c["name"].as_str().unwrap_or("?")
            );
        }
    }

    /// 帽真的咬下去：点名到第三颗为止，而后缀要说清**总共**落了几个请求。
    #[test]
    fn name_cap_lists_three_but_still_counts_every_one() {
        let landed: Vec<String> = (1..=7).map(|i| format!("p{}.djs", i)).collect();
        let s = sentence(9, &landed);
        assert!(s.contains("已落成 7/9 颗"), "分母分子都说得出：{}", s);
        assert!(s.contains("p1.djs、p2.djs、p3.djs"), "点名前三颗：{}", s);
        assert!(!s.contains("p4.djs"), "第四颗⛔ 进句子（帽是裁量）：{}", s);
        assert!(
            s.contains("…（共 7 颗）"),
            "少报的那几颗由那颗总数补上：{}",
            s
        );
    }

    /// 一颗都没落＝⛔ 出现那句（与「已落成 0/N」是两种下落）；分母被打歪＝抬到实数。
    #[test]
    fn zero_landed_says_nothing_and_skewed_denominator_is_raised() {
        assert_eq!(sentence(3, &[]), "", "一颗没落也要造句子＝谎称有过下落");
        assert_eq!(
            with_sentence("导入失败: permission denied".into(), 4, &[]),
            "导入失败: permission denied",
            "compose 那支空事实时不在句首挂个孤零零的分隔号"
        );
        let s = sentence(1, &vec!["x.djs".to_string(), "y.djs".to_string()]);
        assert!(s.starts_with("已落成 2/2 颗"), "⛔ 交出「2/1 颗」：{}", s);
    }

    /// 折码与剥前缀：带码的串折出原码、非前缀串一律 `HANDLER_ERROR`，且**只剥一次**前缀
    ///（调用点重贴 `errf` 时⛔ 出现两个 `[API_*]`，也⛔ 把调用方要判的码洗成通用码）。
    #[test]
    fn code_and_body_split_only_the_real_prefix() {
        assert_eq!(code_of("[API_TOO_LARGE] 正文超帽"), "TOO_LARGE");
        assert_eq!(body_of("[API_TOO_LARGE] 正文超帽"), "正文超帽");
        assert_eq!(
            code_of("写入沙盒失败: os error 28"),
            "HANDLER_ERROR",
            "没带码＝通用码"
        );
        assert_eq!(
            body_of("写入沙盒失败: os error 28"),
            "写入沙盒失败: os error 28",
            "非前缀串原样交回"
        );
        // 正文里出现 `] ` ⛔ 被当成前缀（只有 `[API_` 开头才剥）
        assert_eq!(
            body_of("列表 [a, b] 里的下一颗坏了"),
            "列表 [a, b] 里的下一颗坏了"
        );
        assert_eq!(
            code_of("[API_] 怪形状"),
            "HANDLER_ERROR",
            "空码⛔ 进账，一律落通用码"
        );
    }
}
