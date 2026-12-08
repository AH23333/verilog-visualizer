//! 工程收窄档 `.vv/api.json` 的**桌面镜像**（R200／#116 后半，同批落 #126 的闸②）。
//!
//! 合并规则的正本＝`shared/apiOverlay.ts`（TS 侧），这张 Rust 镜像吃**同一张**
//! `shared/apiOverlayFixtures.json`（cargo `api_overlay_matches_shared_fixtures`），
//! 法同 `hostConfigFixtures.json`／`projectScanFixtures.json`。⚠ 默认账也⛔ 复制第二份：
//! 桌面直接 `include_str!` 随包那份 `extension/api/vv-api.defaults.json`（产品工具账的正本；颗数由下面那颗 assert 钉，⛔ 在文案里抄第二遍）。
//!
//! 为什么桌面需要它：`.vv/api.json` 的"只收窄"此前只住扩展壳一侧（`apiSurface.ts`），
//! 于是同一份工程里用户写下的"这颗只许走 mcp 面／把那台端点整台关掉"在 VS Code 里是真闸，
//! 在独立桌面上⛔ 有人读＝**两壳安全档不同**（#116）⚠ 这句自 R200 起**已过期**：桌面三条线现在都过闸——闸② `surface_open`（`protocol.rs:1265`・`mcpserver.rs:449`）、闸③ `grant_allows`（`protocol.rs:1273`・`mcpserver.rs:459`）、文档通道 `channel_open`（`protocol.rs:184`）。桌面用户面（webview→RPC）更是只跑
//! 必填闸一道（#126）：这里交出的 `surface_open` 就是把闸②接到那条线上的那颗接口。
//!
//! ⚠ 与 TS 的一处**已声明**分歧：告警数组的**顺序**——`serde_json::Map` 默认按键名字典序走，
//! JS 按文本序。顺序那颗是扩展壳 `sys.selfCheck.findings` 的形状，由 `apiOverlay.test.ts` ⑥
//! 单独钉（成对判只比颗数与集合：比了就是一个假红，逼人去开 `preserve_order`＋indexmap）。
use serde_json::{Map, Value};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

const DEFAULTS_JSON: &str = include_str!("../../extension/api/vv-api.defaults.json");
const OVERLAY_ENTRY_KEYS: [&str; 4] =
    ["surfaces", "requiresApproval", "timeoutMs", "maxConcurrent"];
// R209／#136：`sources` 摘掉——两份 schema 里那颗 enum 承诺 builtin/project 之分，运行期零读者。
const OVERLAY_TOP_KEYS: [&str; 6] = [
    "$schema",
    "kind",
    "schemaVersion",
    "apiVersion",
    "surfacesGlobal",
    "tools",
];
/// 出现即**整份拒绝**：说"这颗工具是什么"⛔ 是工程的权力（R173② 把 returns 收进这一组）。
const INTRINSIC_KEYS: [&str; 4] = ["perm", "ref", "sideEffects", "returns"];
/// 端点词表——正本＝`shared/apiOverlay.ts::SURFACE_NAMES`（两边由 cargo 那颗 `词表颗数` 断言与
/// `tauriMirror` 的对应条款钉相等）。R200／#140 加第五颗 `doc`：`{vvh:'doc'}` 那条**文档通道**
/// （画布保存 `.djs`／「写全绑定」）此前⛔ 在这张表里，于是"关掉端点"的声明在这条路上⛔ 兑现。
const SURFACE_NAMES: [&str; 5] = ["ui", "rpc", "mcp", "cli", "doc"];
/// **工具**能挂的那几条线——`SURFACE_NAMES` 去掉 `doc` 的前四颗（R200／#146 D1 的预演实参用这张表认线名）。
/// ⚠ 这颗⛔ 等于上一颗：`doc` 那条通道⛔ 代表任何一颗工具（名册里查无 `doc.<x>` 这种 id，#140 口径①），
/// 所以拿 `surface:"doc"` 问"这颗工具能打吗"是**问错对象**，预演按"线名不在册"回落并如实记 `surfaceFallback`。
/// 正本＝扩展壳 `extension/src/toolsDomain.ts::SURFACES`（同四颗），由 `tauriMirror` ①-m 钉两边字面串相等。
pub const TOOL_SURFACE_NAMES: [&str; 4] = ["ui", "rpc", "mcp", "cli"];

pub struct Fold {
    pub contract: Value,
    pub rejects: Vec<String>,
    pub present: bool,
    /// 生效字段（端点集／总开关／审批档）真的变了＝收窄起效了。⛔ 等于 `present`（#122）。
    pub narrowed: bool,
    /// 这份档关掉的端点名（从默认账的 true 折成 false 的那些）。
    pub closed: Vec<String>,
    /// 三态里的第三态（R434／#204）：档**在场而读不出来**（权限／占用／它是颗目录）时＝`"路径：操作系统那句"`。
    /// 旧形把这一发折成"没那份档"＝用户写下的收窄静默消失而屏幕上说"没那份档"——一句谎。
    /// ⚠ 这颗只交**事实**（哪颗档＋哪一发错），整句人话归界面层 `t()` 与 `sys.selfCheck` 的 `findings`
    ///   （与 `approval::facts_for` 那句"事实与句子分家"同一条纪律，#143）。`Some(...)` 时 `present` 仍为真，
    ///   而 `contract` 沿用默认账（⛔ 假装生效）。
    pub read_error: Option<String>,
}

impl Fold {
    /// 沿用默认账的那几种下落（缺席／解析失败／固有属性越权）共用一颗构造，⛔ 三处各写一遍。
    fn untouched(defaults: &Value, rejects: Vec<String>, present: bool) -> Fold {
        Fold {
            contract: defaults.clone(),
            rejects,
            present,
            narrowed: false,
            closed: Vec::new(),
            read_error: None,
        }
    }
}

pub fn defaults() -> Value {
    serde_json::from_str(DEFAULTS_JSON)
        .expect("vv-api.defaults.json 未必是合法 json（桌面闸当场失明）")
}

fn objects<'a>(v: &'a Value, key: &str) -> Option<&'a Map<String, Value>> {
    v.get(key).and_then(|x| x.as_object())
}

fn strings_of(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

/// 只数**会被闸读到的**字段；改了 description／since 之类⛔ 改变任何判定，因此⛔ 算收窄。
/// R208（#121）起两颗旋钮进名册：桥那侧的超时分档与每工具并发帽现在吃它们（镜像 `apiOverlay.ts::effectiveShape`）。
fn effective_shape(c: &Value) -> String {
    let mut ids: Vec<String> = objects(c, "tools")
        .map(|t| t.keys().cloned().collect())
        .unwrap_or_default();
    ids.sort();
    let tools: Vec<String> = ids
        .iter()
        .map(|id| {
            let t = c
                .get("tools")
                .and_then(|x| x.get(id))
                .cloned()
                .unwrap_or(Value::Null);
            let mut surfaces = strings_of(&t, "surfaces");
            surfaces.sort();
            let appr = t
                .get("requiresApproval")
                .and_then(|b| b.as_bool())
                .unwrap_or(false);
            let knob = |k: &str| {
                t.get(k)
                    .and_then(|v| v.as_i64())
                    .map(|x| x.to_string())
                    .unwrap_or_default()
            };
            format!(
                "{}|{}|{}|{}|{}",
                id,
                surfaces.join("+"),
                if appr { 'A' } else { '-' },
                knob("timeoutMs"),
                knob("maxConcurrent")
            )
        })
        .collect();
    let sg: Vec<String> = SURFACE_NAMES
        .iter()
        .map(|s| {
            let off = c
                .get("surfacesGlobal")
                .and_then(|g| g.get(*s))
                .and_then(|v| v.as_bool())
                == Some(false);
            format!("{s}={}", if off { "off" } else { "on" })
        })
        .collect();
    format!("{}::{{{}}}", sg.join(","), tools.join(","))
}

/// 契约**身份**串＝`configHash` 的输入（R200／#128）。字段名册逐字对齐扩展壳 `apiAudit.ts::configHash`
/// 里那份 `canon`：`apiVersion` ＋ `surfacesGlobal` ＋ 每颗工具的 `{surfaces, perm, sideEffects, requiresApproval}`（id 排序）。
///
/// ⚠ 与上面那颗 `effective_shape` ⛔ 同一次问，别把它们合成一颗：
/// 那颗答「这份工程档动过**闸读到的**字段吗」（只数 surfaces／总开关／审批档／两颗旋钮，改 description 不算），
/// 这颗答「**这一枪看到的是哪一份契约**」——所以 perm／sideEffects 也要进来：它们随包默认账换版时
/// 判定语义跟着变，而那颗 `narrowed` 会说"没动"（两者都对，问的不同）。
///
/// 两壳钉的是**字段名册**＋「契约一变本壳摘要必变」这条行为，⛔ 是摘要串形/算法相等（理由见 `audit.rs::config_hash`）。
pub fn canon_contract(c: &Value) -> String {
    let mut ids: Vec<String> = objects(c, "tools")
        .map(|t| t.keys().cloned().collect())
        .unwrap_or_default();
    ids.sort();
    let tools: Vec<String> = ids
        .iter()
        .map(|id| {
            let t = c
                .get("tools")
                .and_then(|x| x.get(id))
                .cloned()
                .unwrap_or(Value::Null);
            let mut surfaces = strings_of(&t, "surfaces");
            surfaces.sort();
            let perm = t.get("perm").and_then(|p| p.as_str()).unwrap_or("");
            let effects = t.get("sideEffects").and_then(|p| p.as_str()).unwrap_or("");
            let appr = t
                .get("requiresApproval")
                .and_then(|b| b.as_bool())
                .unwrap_or(false);
            format!(
                "{id}:{perm}/{effects}/{}{}",
                surfaces.join("+"),
                if appr { "A" } else { "-" }
            )
        })
        .collect();
    // 非布尔那颗按 `surface_open` 的真值表算（只有 `== Some(false)` 才是关）——⛔ 在这里发明第二种读法。
    let sg: Vec<String> = objects(c, "surfacesGlobal")
        .map(|m| {
            let mut ks: Vec<&String> = m.keys().collect();
            ks.sort();
            ks.into_iter()
                .map(|k| format!("{k}={}", m[k].as_bool() != Some(false)))
                .collect()
        })
        .unwrap_or_default();
    let api_version = c.get("apiVersion").and_then(|v| v.as_str()).unwrap_or("");
    format!(
        "v={api_version}|sg={{{}}}|t={{{}}}",
        sg.join(","),
        tools.join(",")
    )
}

/// 把一份工程覆盖档折进默认账。`raw`＝文件原文；`None`＝那份档⛔ 在场（静默常态）。
pub fn fold_api_overlay(raw: Option<&str>) -> Fold {
    let d = defaults();
    // R644：BOM 剥除＝本档 fold_api_grants L754 正例同形＋JS shared/apiOverlay.ts（R643）双壳
    // 对齐——带 BOM 的 api.json 旧形桌面闸「沿用默认账」而扩展壳已能折入＝两壳权限集分岔。
    let Some(text) = raw.map(|t| t.strip_prefix('\u{feff}').unwrap_or(t)) else {
        return Fold::untouched(&d, Vec::new(), false);
    };
    let Ok(proj) = serde_json::from_str::<Value>(text) else {
        return Fold::untouched(&d, vec!["api.json 解析失败：沿用默认账".to_string()], true);
    };
    let Some(top) = proj.as_object().cloned() else {
        return Fold::untouched(&d, vec!["api.json 解析失败：沿用默认账".to_string()], true);
    };
    let mut rejects: Vec<String> = Vec::new();
    for k in top.keys() {
        if !OVERLAY_TOP_KEYS.contains(&k.as_str()) {
            rejects.push(format!(
                "忽略（⛔ 整份拒绝）：顶层字段「{k}」本层不认识，可写的只有 {}",
                OVERLAY_TOP_KEYS.join("/")
            ));
        }
    }
    let proj_tools: Map<String, Value> = top
        .get("tools")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();
    let d_tools = objects(&d, "tools").cloned().unwrap_or_default();
    for (id, ov) in &proj_tools {
        if !d_tools.contains_key(id) {
            rejects.push(format!("未知工具 {id}（默认账无此登记）：忽略该行"));
            continue;
        }
        let entry = ov.as_object().cloned().unwrap_or_default();
        let intr: Vec<&str> = INTRINSIC_KEYS
            .iter()
            .copied()
            .filter(|k| entry.contains_key(*k))
            .collect();
        if !intr.is_empty() {
            // 固有属性越权＝下限不可谈：整份拒绝，默认账一颗⛔ 动（先前那些逐颗点名一起作废）。
            return Fold::untouched(
                &d,
                vec![format!(
                    "工程 api.json 试图改动固有属性 [{}]（{id}）：整份拒绝，沿用默认账",
                    intr.join(",")
                )],
                true,
            );
        }
        let unknown: Vec<String> = entry
            .keys()
            .filter(|k| !OVERLAY_ENTRY_KEYS.contains(&k.as_str()))
            .cloned()
            .collect();
        if !unknown.is_empty() {
            rejects.push(format!(
                "忽略（⛔ 整份拒绝）：{id} 的字段 {} 本层不认识，可写的只有 {}",
                unknown.join(", "),
                OVERLAY_ENTRY_KEYS.join("/")
            ));
        }
    }

    let mut tools = d_tools.clone();
    for (id, ov) in &proj_tools {
        let Some(base_def) = d_tools.get(id).and_then(|v| v.as_object()) else {
            continue;
        };
        let entry = ov.as_object().cloned().unwrap_or_default();
        let mut folded: Map<String, Value> = base_def.clone();
        let default_surfaces: Vec<String> = base_def
            .get("surfaces")
            .and_then(|s| s.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default();
        let surfaces: Vec<String> = match entry.get("surfaces").and_then(|s| s.as_array()) {
            Some(list) => {
                let want: Vec<String> = list
                    .iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect();
                default_surfaces
                    .iter()
                    .filter(|s| want.contains(s))
                    .cloned()
                    .collect() // ⛔ 扩面：只许交集
            }
            None => default_surfaces,
        };
        folded.insert(
            "surfaces".into(),
            Value::Array(surfaces.into_iter().map(Value::String).collect()),
        );
        let approve = base_def
            .get("requiresApproval")
            .and_then(|b| b.as_bool())
            .unwrap_or(false)
            || entry
                .get("requiresApproval")
                .and_then(|b| b.as_bool())
                .unwrap_or(false);
        folded.insert("requiresApproval".into(), Value::Bool(approve)); // 只许加严
        for key in ["timeoutMs", "maxConcurrent"] {
            match (
                base_def.get(key).and_then(|v| v.as_i64()),
                entry.get(key).and_then(|v| v.as_i64()),
            ) {
                (Some(cur), Some(want)) => {
                    folded.insert(key.into(), Value::from(cur.min(want)));
                } // 只许降
                (None, Some(want)) => {
                    folded.insert(key.into(), Value::from(want));
                }
                (Some(cur), None) => {
                    folded.insert(key.into(), Value::from(cur));
                }
                (None, None) => {}
            }
        }
        tools.insert(id.clone(), Value::Object(folded));
    }

    // 总开关只许关：写 true⛔ 开得动默认账里关着的那台；没写的键照默认账。
    let def_sg = objects(&d, "surfacesGlobal").cloned().unwrap_or_default();
    let mut sg = def_sg.clone();
    if let Some(want) = top.get("surfacesGlobal").and_then(|v| v.as_object()) {
        for (k, v) in want {
            if v.as_bool() == Some(false) {
                sg.insert(k.clone(), Value::Bool(false));
            }
        }
    }
    let api_version = top
        .get("apiVersion")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(String::from)
        .unwrap_or_else(|| {
            d.get("apiVersion")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string()
        });

    let mut contract = d.as_object().cloned().unwrap_or_default();
    contract.insert("tools".into(), Value::Object(tools));
    contract.insert("surfacesGlobal".into(), Value::Object(sg.clone()));
    contract.insert("apiVersion".into(), Value::String(api_version));
    let contract = Value::Object(contract);
    let narrowed = effective_shape(&contract) != effective_shape(&d);
    let closed: Vec<String> = SURFACE_NAMES
        .iter()
        .copied()
        .filter(|name| {
            sg.get(*name).and_then(|v| v.as_bool()) == Some(false)
                && def_sg.get(*name).and_then(|v| v.as_bool()) != Some(false)
        })
        .map(String::from)
        .collect();
    // R200／#144：工程**声称**的契约版本比内置那棵新 ⇒ 点名一句，而档**照折**（工程显式关掉的端点⛔ 因此复活）。
    // 走现成的 `rejects` 出口＝角标／只读面板／`sys.selfCheck` 的 `verdict` 三处自动念得到，⛔ 为此新增一颗 readout 键。
    // 正本＝`shared/apiOverlay.ts::isVersionNewer`＋同一条句子；两壳吃同一张 `shared/apiOverlayFixtures.json`。
    let baseline = d.get("apiVersion").and_then(|v| v.as_str()).unwrap_or("");
    let claimed = top.get("apiVersion").and_then(|v| v.as_str()).unwrap_or("");
    if !claimed.is_empty() && version_newer(claimed, baseline) {
        rejects.push(format!(
            "契约版本比本程序新（工程 {claimed} > 内置 {baseline}）：这轮照它的收窄走，但本程序不认识它声称的新能力"
        ));
    }
    Fold {
        contract,
        rejects,
        present: true,
        narrowed,
        closed,
        read_error: None,
    }
}

/// 版本号比较（`x.y.z` 三段数字，缺段当 0）：只回答"工程声称的那棵比内置的新吗"。
/// ⚠ ⛔ 只比 major——内置契约今天还是 `0.1.0`（`vv-api.defaults.json:3` 现读），0.x 下"major 才红"那条永不触发＝死规则（#144）。
fn version_newer(candidate: &str, baseline: &str) -> bool {
    let parts = |v: &str| -> [u64; 3] {
        let mut out = [0u64; 3];
        for (i, seg) in v.split('.').take(3).enumerate() {
            out[i] = seg
                .trim_end_matches(|c: char| !c.is_ascii_digit())
                .parse()
                .unwrap_or(0);
        }
        out
    };
    let (a, b) = (parts(candidate), parts(baseline));
    for i in 0..3 {
        if a[i] != b[i] {
            return a[i] > b[i];
        }
    }
    false
}

/// 读 `<工程根>/.vv/api.json` 再折。**三态分得清**（R434／#204）：查无那份档＝"没那份档"；
/// 读到但读坏了＝解析失败那句（`rejects`）；**在场而读不动**（权限／占用／它是颗目录）＝`read_error` 那句，
/// 而⛔ 再折成"没那份档"——那一折把用户写给 agent 防线的收窄静默抹掉，屏幕上还说"没那份档"＝一句谎。
pub fn effective(root: &Path) -> Fold {
    let path = root.join(".vv").join("api.json");
    match fs::read_to_string(&path) {
        Ok(text) => fold_api_overlay(Some(text.as_str())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => fold_api_overlay(None),
        Err(e) => {
            let mut fold = fold_api_overlay(None);
            fold.present = true; // 它确实在盘上——"在场而读不动"是第三种下落，⛔ 说成缺席
            fold.read_error = Some(format!(
                "{}：{e}",
                path.to_string_lossy().replace('\\', "/")
            ));
            fold
        }
    }
}

/// 闸②：总开关 ∧ 那颗工具自己的端点集。⛔ 在册的 id＝拒（⛔ 等于放行）。
pub fn surface_open(contract: &Value, id: &str, surface: &str) -> bool {
    if contract
        .get("surfacesGlobal")
        .and_then(|g| g.get(surface))
        .and_then(|v| v.as_bool())
        == Some(false)
    {
        return false;
    }
    contract
        .get("tools")
        .and_then(|t| t.get(id))
        .map(|t| strings_of(t, "surfaces").iter().any(|s| s == surface))
        .unwrap_or(false)
}

/// 闸④审批档：那颗工具此刻**要不要人点头**＝静态表那颗值 ∨ 生效契约折后的 `requiresApproval`。
/// 折的那一步（`fold_api_overlay` 里 `"只许加严"` 那一行）交回的就是 `base || overlay`，所以工程档
/// 只许把一颗放开的写面**拧严**；这里再 `|| default` 一道，是为了⛔ 让"契约那本账抄漂了"变成绕审的路
/// （静态 true 而契约缺那颗／折成 false ⇒ 照旧要点头——下限由调用方那颗静态表守着）。
/// ⚠ 与 `surface_open` 的缺省方向**相反**且是刻意的：那颗"⛔ 在册的 id＝拒"（fail-closed，端点没人能替工程许诺），
/// 这颗"契约查无此颗＝照静态档走"（审批档的正本＝注册表＋随包默认账，工程档只在上面加严）。
/// 读它的是桌面桥那颗审批闸（`mcpserver.rs` 的 `handle_line`）与目录那一行（`tools_list_json`）——
/// 两处吃**同一颗**源，⛔ 再发明第二种折法（扩展壳同档的读者＝`toolRegistry.ts` 的 `ct.requiresApproval`）。
pub fn approval_required(contract: &Value, id: &str, default: bool) -> bool {
    default
        || contract
            .get("tools")
            .and_then(|t| t.get(id))
            .and_then(|t| t.get("requiresApproval"))
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
}

/// 闸②的前一半：那条**线**（端点总闸）此刻开没开。⛔ 带工具身份——R200／#140。
/// 文档通道 `{vvh:'doc'}`⛔ 是任何一颗 tool，拿 `surface_open(contract,"doc.edit","doc")` 问会因"查无此颗"
/// 恒假（`surface_open` 最后那行：⛔ 在册的 id＝拒），于是"加闸"写成"永远拒"；这条线的准入就是总闸问题。
/// 镜像＝`shared/apiOverlay.ts::channelOpen`（同一张 `apiOverlayFixtures.json` 成对判）。
pub fn channel_open(contract: &Value, channel: &str) -> bool {
    contract
        .get("surfacesGlobal")
        .and_then(|g| g.get(channel))
        .and_then(|v| v.as_bool())
        != Some(false)
}

/// rpc 方法名 → 契约里的工具 id（按 `ref` 反查；桌面那条线交来的是裸方法名）。
pub fn tool_id_by_ref(contract: &Value, method: &str) -> Option<String> {
    let tools = contract.get("tools")?.as_object()?;
    for (id, t) in tools {
        if t.get("ref").and_then(|r| r.as_str()) == Some(method) {
            return Some(id.clone());
        }
    }
    None
}

/// 实参类型判据（#135 的 Rust 镜像；主人＝`shared/apiProbe.ts::argTypeOk`——扩展壳执行闸
/// `toolRegistry.ts` 与预演同吃那一颗，判据分家＝agent 照 describeTool 说 ready 打一枪仍被拦）。
/// 射程如实：只判 JSON Schema 的 `type` 那一字（含 `['string','null']` 数组形）；嵌套那一层由 `bad_type_paths` 走（R315／#200），⛔ 判范围／枚举。
/// `null` 单判（serde_json 的 `is_object()` 天然不含 null/数组＝与 JS 那颗三条件同形）；
/// 未知类型名＝false（镜像 `typeof v === s` 永假的同形——两边对怪声明给同一个"⛔"）。
pub fn arg_type_ok(v: &Value, t: &Value) -> bool {
    let one = |s: &str| -> bool {
        match s {
            "null" => v.is_null(),
            "array" => v.is_array(),
            "object" => v.is_object(),
            "string" => v.is_string(),
            "number" => v.is_number(),
            "boolean" => v.is_boolean(),
            _ => false,
        }
    };
    match t {
        Value::Array(list) => list.iter().filter_map(|x| x.as_str()).any(one),
        Value::String(s) => one(s),
        _ => false,
    }
}

/// 沿 `properties`／`items` 走实参，交回形状对不上的那颗**点路径**（R315／#200 的 Rust 镜像）。
/// 主人＝`shared/apiProbe.ts::badTypePaths`（扩展壳执行闸与两壳预演同吃那一颗）——判据分家＝agent 照着
/// `sys.describeTool` 说 ready 打一枪仍被拦。路径词法两侧逐字同形：顶层 `path`・对象内 `config.model`・
/// 数组元内 `items[].name`（⛔ 下标：同一颗错在不同元里交回同一句话，两壳的账⛔ 能并读）。
/// 三条照旧：⛔ 说的键（归必填闸说）・未声明 `type` 的键照旧容忍（未知字段容忍＝协议正当语义）・
/// 一颗自己已经型不合就⛔ 再往里钻（`{config:42}` 报 `config` 而⛔ 报 `config.model`＝一次只说真正坏的那一层）。
pub fn bad_type_paths(schema: &Value, args: &Value) -> Vec<String> {
    let mut bad: Vec<String> = Vec::new();
    walk_type_paths(schema, args, "", &mut bad);
    bad.sort();
    bad.dedup();
    bad
}

fn walk_type_paths(n: &Value, v: &Value, p: &str, bad: &mut Vec<String>) {
    if !p.is_empty() {
        if let Some(t) = n.get("type") {
            if !arg_type_ok(v, t) {
                bad.push(p.to_string());
                return;
            }
        }
    }
    if let Some(list) = v.as_array() {
        if let Some(items) = n.get("items") {
            for el in list {
                walk_type_paths(items, el, &format!("{p}[]"), bad);
            }
        }
        return;
    }
    if !v.is_object() {
        return;
    }
    let Some(props) = n.get("properties").and_then(|x| x.as_object()) else {
        return;
    };
    for (k, sub) in props {
        let Some(val) = v.get(k) else { continue };
        let path = if p.is_empty() {
            k.clone()
        } else {
            format!("{p}.{k}")
        };
        walk_type_paths(sub, val, &path, bad);
    }
}

/// 闸①–④的**闸前预演**（D1 `sys.describeTool` 的判断部分）——Rust 镜像，主人＝`shared/apiProbe.ts`。
///
/// 为什么桌面必须有一份（R200／#146）：主形态（独立桌面 + MCP 桥）此前⛔ 这颗出口，agent 只能真打一枪
/// 才知道被哪道闸拦；而把 blockers 的组装规则在 Rust 再手写一遍＝两壳对同一个输入交回两种"为什么被拦"
/// （本项目登记最多那一族）。⇒ 判据与句子都照 `shared/apiProbe.ts`，两边吃**同一张**
/// `shared/apiProbeFixtures.json`（`probe_matches_shared_fixtures`）。
///
/// ⚠ 两颗输入由壳自己交，⛔ 在这里发明：`granted`＝闸③的结论（主人＝`grant_allows`）；
///   `registered`/`required`/`properties`＝**本壳**注册表有没有这颗实现体、其必填表与 schema properties
///   （桌面＝`DESKTOP_TOOLS`）。`missingArgs` 只查必填那颗键⛔ 在不在；`badTypes`（#135）只查在场实参
///   对不对声明的 type——范围／枚举两维⛔ 判（预演说得比执行闸还宽＝预演⛔ 能当证据）。
pub fn probe(
    contract: &Value,
    granted: bool,
    registered: bool,
    required: &[&str],
    properties: Option<&Value>,
    caller_subject: &str,
    caller_surface: &str,
    interactive: bool,
    tool_id: &str,
    args: Option<&Value>,
) -> Value {
    use serde_json::json;
    let global_open = contract
        .get("surfacesGlobal")
        .and_then(|g| g.get(caller_surface))
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let ct = contract.get("tools").and_then(|t| t.get(tool_id));
    let in_tool = ct
        .map(|c| {
            strings_of(c, "surfaces")
                .iter()
                .any(|s| s == caller_surface)
        })
        .unwrap_or(false);
    let surface_open = global_open && in_tool;
    let requires_approval = ct
        .and_then(|c| c.get("requiresApproval"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let is_own_ui = caller_surface == "ui" && caller_subject == "ui" && interactive;
    let missing: Vec<String> = required
        .iter()
        .filter(|k| args.and_then(|a| a.get(**k)).is_none())
        .map(|k| k.to_string())
        .collect();
    // #135・R315／#200：在场实参对 schema 声明的 type，并沿 `properties`／`items` 往下走（报点路径 `config.model`）。
    // 未声明 type 的键照旧容忍＝未知字段语义正当；判据与两壳执行闸同一颗（这颗＝`shared/apiProbe.ts::badTypePaths` 的镜像）。
    let bad_types: Vec<String> = match (properties, args) {
        (Some(p), Some(a)) => {
            let mut holder = serde_json::Map::new();
            holder.insert("properties".to_string(), p.clone());
            bad_type_paths(&Value::Object(holder), a)
        }
        _ => Vec::new(),
    };
    // 句子逐字对齐 `shared/apiProbe.ts`（同一颗判据交回两种话＝预演⛔ 能当证据）。
    let mut blockers: Vec<String> = Vec::new();
    if !registered {
        blockers.push("未登记：registry ⛔ 这颗 id（闸①两半之一）".to_string());
    }
    if ct.is_none() {
        blockers.push("契约缺账：vv-api.defaults.json ⛔ 这颗 id（闸①两半的另一半）".to_string());
    }
    if !surface_open {
        let why = if global_open {
            format!("契约里这颗的 surfaces 没带 {caller_surface}")
        } else {
            "契约总闸 surfacesGlobal 关着——改工程 api.json 没有用——这是产品开关，它只许关"
                .to_string()
        };
        blockers.push(format!(
            "端点未开放：闸②按 surface={caller_surface} 拒（{why}）"
        ));
    }
    if !granted {
        blockers.push(format!(
            "档案未授权：闸③按 subject={caller_subject} 拒（改 .vv/api.grants.json）"
        ));
    }
    if !missing.is_empty() {
        blockers.push(format!("缺必填实参：{}", missing.join(", ")));
    }
    if !bad_types.is_empty() {
        blockers.push(format!("实参类型不合：{}", bad_types.join(", ")));
    }
    json!({
        "id": tool_id, "surface": caller_surface, "subject": caller_subject,
        "surfaceOpen": surface_open,
        "surfaceGlobalOpen": global_open,
        "surfaceInTool": in_tool,
        "granted": granted,
        "needsApproval": requires_approval && !is_own_ui,
        "requiresApproval": requires_approval,
        "missingArgs": missing,
        "badTypes": bad_types,
        "blockers": blockers.clone(),
        "verdict": if blockers.is_empty() { "ready" } else { "blocked" },
    })
}

/// 错误码 → 账上那颗 `verdict`（两壳同一张表，正本词表＝扩展壳 `apiAudit.ts` 的 AUDIT_VERDICTS 七值，
/// 落法＝扩展壳 `toolRegistry.ts` 每道闸 `fail()` 的第二参现读）。
/// 为什么要主人：`audit.rs` 卷首写着「两壳账本并读靠 subject/channel 两颗」，而并读的另一半就是这颗词——
/// 折成 `"denied"` 一支笔，读账的人（和 `sys.readAudit` 那端的 agent）会把"端点被这份工程关了"
/// 听成"刚才有人摇了头"，下一枪该不该重打正是由这两个下落决定的。
pub fn verdict_for(code: &str) -> &'static str {
    match code {
        "NOT_REGISTERED" => "not-registered",
        "SURFACE_DENIED" => "surface-denied",
        "NOT_GRANTED" => "not-granted",
        "NOT_APPROVED" => "denied",
        "ALLOW_CLOSED" => "denied", // R252/#177：R252/#177：同「人话类」折法（人没点头 vs 闸锁着），区分靠机读码 ALLOW_CLOSED
        // RT-21（2026-11-08）：凭据档拒读＝政策性拒（闸锁着同档，⛔ 是「人摇了头」）——码自成一格，
        // 账上分得开「凭据档闸拒」与「HITL 拒」。
        "CREDENTIAL_FILE" => "denied",
        // R17（15 号档·应答时重算半张）：审批票过期拒——人批的是卡时刻的 diff 预览，等答窗里盘上
        // 旧文已变 ⇒ 这票作废（重发弹新卡按现盘重算）。⛔ 折 denied——人没摇头，denied 专指 HITL 拒。
        "STALE_APPROVAL" => "error",

        _ => "error",
    }
}

/// 运行期真交回的调用方身份（#130 的正本镜像；TS 侧＝`shared/apiGrants.ts::SUBJECTS`，
/// 两边由 `grants_match_shared_fixtures`＋`fixture_field_names_are_the_owners_tables` 钉相等）。
/// `mcp:<serverId>`/`cli:<proc>` 那两种旧形状因**全仓无生产者**被摘掉：接真多 server 时先在这张表里加名字。
pub const SUBJECTS: [&str; 3] = [SUBJECT_UI, SUBJECT_AGENT, SUBJECT_DESKTOP];
pub const SUBJECT_UI: &str = "ui";
pub const SUBJECT_AGENT: &str = "agent";
pub const SUBJECT_DESKTOP: &str = "desktop";

pub fn is_known_subject(subject: &str) -> bool {
    SUBJECTS.contains(&subject)
}

/// R226／#123：**MCP 线**的必填实参名册＝`shared/apiRequired.json` 的 `mcp` 段（键＝工具全名）。
/// 一颗正本、**键＝（线×工具）**：同一颗档里的 `required` 段是 **RPC 线**（`host.*` 裸方法名），
/// 由 `protocol.rs::REQUIRED_TABLE` 读——每线一段、各读各的，⛔ 把它们并成"每颗工具一份"
/// （那会当场打死两条线之一：同一颗写正文原语，RPC 那侧的实参叫 `path`、MCP 这侧叫 `uri`，
/// 那颗故意的分岔住 `shared/apiCrossLine.json`）。
/// ⚠ 旧形状＝MCP 线的必填住在 `DesktopTool.required` 的字面串里，而**对外那张 `inputSchema` 又手写一遍
/// `required`**（同一颗档里两份，闸吃一份、agent 看另一份，漂了没人能看见＝#123 的原文）。
/// 现在闸门（`mcpserver::handle_line`）与发布出去的 schema 都从这一颗读。
pub fn mcp_required(tool: &str) -> &'static [String] {
    mcp_table().get(tool).map(Vec::as_slice).unwrap_or(&[])
}

/// 名册里在册的工具 id（排序）——给"名册 ⇔ 桌面登记表"那颗对账尺用。
/// ⚠ 这颗出口⛔ 省：`mcp_required` 对「不在册」与「在册但必填为空」都交回空片，只对账尺要分得开这两种，
/// 否则那颗尺退化成"数颗数"（名册 341 那族：恒真的判据要问"什么输入会让它响"）。
/// R351：唯一调用方＝mcpserver 的对账测试（测试专用码）——挂 `#[cfg(test)]` 摘出生产构建的 dead_code 警告。
#[cfg(test)]
pub fn mcp_roster_keys() -> Vec<String> {
    let mut keys: Vec<String> = mcp_table().keys().cloned().collect();
    keys.sort();
    keys
}

fn mcp_table() -> &'static std::collections::HashMap<String, Vec<String>> {
    use std::sync::OnceLock;
    static TABLE: OnceLock<std::collections::HashMap<String, Vec<String>>> = OnceLock::new();
    TABLE.get_or_init(|| {
        let v: serde_json::Value =
            serde_json::from_str(include_str!("../../shared/apiRequired.json"))
                .expect("shared/apiRequired.json 未必是合法 json（MCP 线的必填闸当场失明）");
        v.get("mcp")
            .and_then(|m| m.as_object())
            .map(|o| {
                o.iter()
                    .map(|(k, arr)| {
                        (
                            k.clone(),
                            arr.as_array()
                                .cloned()
                                .unwrap_or_default()
                                .iter()
                                .filter_map(|s| s.as_str().map(String::from))
                                .collect(),
                        )
                    })
                    .collect()
            })
            .unwrap_or_default()
    })
}

/// 一颗 schema **声明**了 `type` 的每一条路径（`shared/apiProbe.ts::declaredTypePaths` 的镜像——
/// 与 `bad_type_paths` 走同一层：顶层＋嵌套 `config.*`＋数组元 `items[]`）。
/// 归一：数组形 union 排序后 `|` 连接（`["string","null"]` ⇔ `"null|string"` 两壳同形）。
/// 射程⛔ 含枚举（enum 是运行期值域，不是类型路径——`surface` 那颗的 enum 由词表册管）。
/// R351 同族：唯一调用方＝对账测试（`mcp_schemas_declared_types_match_the_shared_roster`）。
#[cfg(test)]
pub fn declared_type_paths(schema: &Value) -> Vec<(String, String)> {
    fn norm(t: &Value) -> Option<String> {
        match t {
            Value::String(s) => Some(s.clone()),
            Value::Array(a) => {
                let mut v: Vec<String> = a
                    .iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect();
                v.sort();
                Some(v.join("|"))
            }
            _ => None,
        }
    }
    fn walk(n: &Value, p: &str, out: &mut Vec<(String, String)>) {
        let Some(obj) = n.as_object() else { return };
        if let Some(props) = obj.get("properties").and_then(|v| v.as_object()) {
            for (k, sub) in props {
                let path = if p.is_empty() {
                    k.clone()
                } else {
                    format!("{p}.{k}")
                };
                if let Some(t) = sub.get("type").and_then(norm) {
                    out.push((path.clone(), t));
                }
                walk(sub, &path, out);
            }
        }
        if let Some(items) = obj.get("items") {
            walk(items, &format!("{p}[]"), out);
        }
    }
    let mut out = Vec::new();
    walk(schema, "", &mut out);
    out.sort();
    out
}

/// `mcpArgTypes` 段（生成物：两壳共享面的声明类型路径正本）——桌面对账尺用（测试专用码）。
#[cfg(test)]
pub fn mcp_arg_types_roster() -> Vec<(String, Vec<(String, String)>)> {
    use std::sync::OnceLock;
    static TABLE: OnceLock<Vec<(String, Vec<(String, String)>)>> = OnceLock::new();
    TABLE
        .get_or_init(|| {
            let v: serde_json::Value =
                serde_json::from_str(include_str!("../../shared/apiRequired.json"))
                    .expect("shared/apiRequired.json 未必是合法 json（mcpArgTypes 对账尺失明）");
            let mut out: Vec<(String, Vec<(String, String)>)> = v
                .get("mcpArgTypes")
                .and_then(|m| m.as_object())
                .map(|o| {
                    o.iter()
                        .map(|(k, paths)| {
                            let mut ps: Vec<(String, String)> = paths
                                .as_object()
                                .map(|po| {
                                    po.iter()
                                        .map(|(p, t)| {
                                            let ty = match t {
                                                Value::String(s) => s.clone(),
                                                Value::Array(a) => {
                                                    let mut v: Vec<String> = a
                                                        .iter()
                                                        .filter_map(|x| {
                                                            x.as_str().map(String::from)
                                                        })
                                                        .collect();
                                                    v.sort();
                                                    v.join("|")
                                                }
                                                _ => String::new(),
                                            };
                                            (p.clone(), ty)
                                        })
                                        .collect()
                                })
                                .unwrap_or_default();
                            ps.sort();
                            (k.clone(), ps)
                        })
                        .collect()
                })
                .unwrap_or_default();
            out.sort();
            out
        })
        .clone()
}

/// 拒单必带的"下一步"（#119）。这里是**桌面那侧的下限**：按 code 给一句，
/// 保证 `failure_envelope` 交出的信封⛔ 缺 `hint` 键（客户端 `vscodeHost.ts` 与屏幕 `CanvasApp.tsx`
/// 那两环早就认这颗键了，桌面一直没发过）。扩展壳每道闸自己写的那句更具体，⛔ 用这张表覆盖它。
/// R305／#197 ⑤：表搬进 `shared/hintTable.json`（一份主人两壳读——扩展壳 `mcpBridge` 兜底支
/// 吃同一份，`shared/hintTable.ts::hintForCode`；句子只长在 Rust 里的时候那一侧要兜底就得手抄
/// 第二套）。`_default` 键＝词表外的码；回 `String` 因为表是运行时读的（include_str! 编译期嵌进）。
pub fn hint_for(code: &str) -> String {
    use std::sync::OnceLock;
    static TABLE: OnceLock<std::collections::HashMap<String, String>> = OnceLock::new();
    let table = TABLE.get_or_init(|| {
        let v: serde_json::Value =
            serde_json::from_str(include_str!("../../shared/hintTable.json"))
                .expect("shared/hintTable.json 未必是合法 json（拒单兜底句当场失明）");
        v.as_object()
            .map(|o| {
                o.iter()
                    .filter(|(k, _)| !k.starts_with('_') || k.as_str() == "_default")
                    .filter_map(|(k, x)| x.as_str().map(|s| (k.clone(), s.to_string())))
                    .collect()
            })
            .unwrap_or_default()
    });
    table
        .get(code)
        .cloned()
        .unwrap_or_else(|| table.get("_default").cloned().unwrap_or_default())
}

/// 授权闸③的一份折叠结果（TS 侧同形状＝`shared/apiGrants.ts::VVGrantsFold`）。
pub struct Grants {
    pub present: bool,
    pub active: bool,
    pub bound: Map<String, Value>,
    pub notes: Vec<String>,
    /// 与 `Fold::read_error` 同一颗三态（R434／#204）：档案档在场而读不动＝闸⛔ 在跑，而那句⛔ 是"没那份档"。
    pub read_error: Option<String>,
}

impl Grants {
    fn absent(present: bool) -> Grants {
        Grants {
            present,
            active: false,
            bound: Map::new(),
            notes: Vec::new(),
            read_error: None,
        }
    }
}

/// 两份坏档（解析失败／形状不对）共用的后半句。主人＝`shared/apiGrants.ts::GRANTS_FAIL_OPEN_TAIL`，
/// 桌面这颗是镜像，由 `grants_fail_open_sentence_is_the_ts_owner_verbatim` 量 byte 相等（⛔ 各写一套＝
/// 同一份坏档在两壳念出两句不同的话，而这两句都在回答"现在这道闸设不设防"）。
/// ⚠ 这里⛔ 许出现"请重启窗口"（R240／#116 余下半）：桌面每一枪都现读这份档（`grants_effective`），
///   扩展壳自本批起也是——改好文件＝下一枪即生效；叫用户重启正是卷首那条禁项（"请重启"算缺陷）。
pub const GRANTS_FAIL_OPEN_TAIL: &str =
    "这道自设的闸当作未设置（白名单不会生效，其余安全闸照旧）——每次调用现读这份档，改好即生效";

/// 折一份 `.vv/api.grants.json`。`tool_ids`＝**生效契约**的工具 id 全集（白名单里的名字对着它查，R181）。
pub fn fold_api_grants(tool_ids: &[String], raw: Option<&str>) -> Grants {
    let text = match raw {
        None => return Grants::absent(false),
        Some(t) => t.strip_prefix('\u{feff}').unwrap_or(t),
    };
    let parsed: Value = match serde_json::from_str(text) {
        Ok(v) => v,
        Err(_) => {
            let mut g = Grants::absent(true);
            g.notes
                .push(format!("api.grants.json 解析失败：{GRANTS_FAIL_OPEN_TAIL}"));
            return g;
        }
    };
    let (subjects, profiles) = match (objects(&parsed, "subjects"), parsed.get("profiles")) {
        (Some(s), Some(Value::Object(p))) => (s.clone(), p.clone()),
        (Some(s), Some(Value::Array(_))) => (s.clone(), Map::new()),
        _ => {
            let mut g = Grants::absent(true);
            g.notes.push(format!("api.grants.json 形状不对（需要 subjects/profiles 两张表）：{GRANTS_FAIL_OPEN_TAIL}"));
            return g;
        }
    };
    let mut out = Grants {
        present: true,
        active: true,
        bound: Map::new(),
        notes: Vec::new(),
        read_error: None,
    };
    let mut ghost_reported = HashSet::new();
    for (subject, profile) in subjects {
        if !is_known_subject(&subject) {
            out.notes.push(format!(
                "subjects 里的「{}」不在调用方身份词表（＝{}）里＝不像任何端点身份：这条档案谁都不会取到，那道自设的闸其实⛔ 生效",
                subject,
                SUBJECTS.join(" / ")
            ));
        }
        let name = match profile.as_str() {
            Some(s) if !s.is_empty() => s.to_string(),
            _ => {
                out.notes.push(format!(
                    "subjects[\"{}\"] 绑定值不是 profile 名：该档案条目忽略",
                    subject
                ));
                continue;
            }
        };
        let list = match profiles.get(&name) {
            None => {
                out.bound.insert(subject.clone(), Value::Array(vec![]));
                out.notes.push(format!(
                    "subjects[\"{}\"] → 「{}」在 profiles 里查无此档案：白名单清空（fail-closed）",
                    subject, name
                ));
                continue;
            }
            Some(v) => v,
        };
        let items = match list.as_array() {
            Some(arr) => arr,
            None => {
                out.bound.insert(subject, Value::Array(vec![]));
                out.notes.push(format!(
                    "profiles[\"{}\"] 不是工具 id 数组：该调用方白名单清空（fail-closed）",
                    name
                ));
                continue;
            }
        };
        let mut ids: Vec<String> = Vec::new();
        let mut bad = false;
        for it in items {
            match it.as_str() {
                Some(s) => ids.push(s.to_string()),
                None => bad = true,
            }
        }
        if bad {
            out.bound.insert(subject, Value::Array(vec![]));
            out.notes.push(format!(
                "profiles[\"{}\"] 不是工具 id 数组：该调用方白名单清空（fail-closed）",
                name
            ));
            continue;
        }
        if !ghost_reported.contains(&name) {
            let ghosts: Vec<String> = ids
                .iter()
                .filter(|x| !tool_ids.contains(x))
                .cloned()
                .collect();
            if !ghosts.is_empty() {
                let shown = if ghosts.len() > 6 {
                    format!("{} …", ghosts[..6].join(", "))
                } else {
                    ghosts.join(", ")
                };
                out.notes.push(format!(
                    "profiles[\"{}\"] 里 {} 颗在契约无此登记（{}）＝那几条永不命中；真名清单＝sys.listTools",
                    name,
                    ghosts.len(),
                    shown
                ));
            }
            ghost_reported.insert(name.clone());
        }
        out.bound.insert(
            subject,
            Value::Array(
                ids.into_iter()
                    .filter(|s| !s.is_empty())
                    .map(Value::String)
                    .collect(),
            ),
        );
    }
    out
}

/// 闸③唯一判定：本闸⛔ 在跑＝放行；subject 未绑档案＝放行；绑了＝白名单内才放行。
pub fn grant_allows(g: &Grants, subject: &str, tool_id: &str) -> bool {
    if !g.active {
        return true;
    }
    match g.bound.get(subject).and_then(|v| v.as_array()) {
        None => true,
        Some(list) => list.iter().any(|x| x.as_str() == Some(tool_id)),
    }
}

/// 生效契约里的工具 id 全集（白名单里的名字对着它查，R181）。⛔ 有第二份写法：
/// 那等于让"契约在册"这颗问题有两张脸，桌面一侧漂移时只有测试能看见，而测试正是用它的人。
pub fn tool_ids_of(contract: &Value) -> Vec<String> {
    objects(contract, "tools")
        .map(|t| t.keys().cloned().collect())
        .unwrap_or_default()
}

/// 读那份档并折好（两壳同一位置：`<工程根>/.vv/api.grants.json`）。三态与 `effective` 同一条纪律
/// （R434／#204）：查无＝"没有档案这道闸"；**在场而读不动**＝`read_error` 那句（旧形 `.ok()` 把它折成前者＝
/// 用户写下的授权名单静默失效，而面板说"没那份档"）。
pub fn grants_effective(root: &Path, contract: &Value) -> Grants {
    let ids = tool_ids_of(contract);
    let path = root.join(".vv").join("api.grants.json");
    match fs::read_to_string(&path) {
        Ok(raw) => fold_api_grants(&ids, Some(raw.as_str())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => fold_api_grants(&ids, None),
        Err(e) => {
            let mut g = fold_api_grants(&ids, None);
            g.present = true;
            g.read_error = Some(format!(
                "{}：{e}",
                path.to_string_lossy().replace('\\', "/")
            ));
            g
        }
    }
}

/// 这份档在桌面上说得出的一段读数（`status` 用）。⛔ 造整句中文——句子是界面层 `t()` 的活。
pub fn summary(f: &Fold) -> Value {
    let mut m = Map::new();
    m.insert("present".into(), Value::Bool(f.present));
    m.insert("narrowed".into(), Value::Bool(f.narrowed));
    m.insert(
        "rejects".into(),
        Value::Array(f.rejects.clone().into_iter().map(Value::String).collect()),
    );
    m.insert(
        "closedSurfaces".into(),
        Value::Array(f.closed.clone().into_iter().map(Value::String).collect()),
    );
    m.insert(
        "readError".into(),
        f.read_error
            .clone()
            .map(Value::String)
            .unwrap_or(Value::Null),
    );
    Value::Object(m)
}

/// 档案闸③的同形读数（键名与扩展壳 `grantsSnapshot()`/`shared/apiGrants.ts::grantsSummary` 逐字相同）。
/// `boundSubjects` 排序后再交（`serde_json::Map` 按键名字典序、JS 按插入序——排序那颗是**已声明**的口径，
/// 同 `apiOverlayFixtures` 不比告警顺序那一课；界面层只数颗数与点名，⛔ 依赖顺序）。
pub fn grants_summary(g: &Grants) -> Value {
    let mut subjects: Vec<String> = g.bound.keys().cloned().collect();
    subjects.sort();
    let mut m = Map::new();
    m.insert("present".into(), Value::Bool(g.present));
    m.insert("active".into(), Value::Bool(g.active));
    m.insert(
        "boundSubjects".into(),
        Value::Array(subjects.into_iter().map(Value::String).collect()),
    );
    m.insert(
        "notes".into(),
        Value::Array(g.notes.clone().into_iter().map(Value::String).collect()),
    );
    m.insert(
        "readError".into(),
        g.read_error
            .clone()
            .map(Value::String)
            .unwrap_or(Value::Null),
    );
    Value::Object(m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const FIXTURES: &str = include_str!("../../shared/apiOverlayFixtures.json");

    fn sorted_surfaces(c: &Value, id: &str) -> String {
        let mut s = c
            .get("tools")
            .and_then(|t| t.get(id))
            .map(|t| strings_of(t, "surfaces"))
            .unwrap_or_default();
        s.sort();
        s.join(",")
    }

    /// 成对判据的正件：这张夹具 TS 侧（vitest `apiOverlay.test.ts` ①）与 Rust 侧各吃一遍。
    /// 改一边不改另一边＝各红一头（名册里那批"两壳同一问法"的纪律）。
    #[test]
    fn api_overlay_matches_shared_fixtures() {
        let f: Value = serde_json::from_str(FIXTURES)
            .expect("apiOverlayFixtures.json 未必是合法 json（桌面闸当场失明）");
        let cases = f["cases"].as_array().cloned().unwrap_or_default();
        assert!(
            cases.len() >= 15,
            "夹具瘦到 15 案以下＝这半刀退化成三言两语（现读 {} 案）",
            cases.len()
        );
        let d = defaults();
        let mut narrowed_true = 0usize;
        let mut refused = 0usize;
        for cs in &cases {
            let who = cs["name"].as_str().unwrap_or("?").to_string();
            let raw = cs["overlayText"].as_str();
            let got = fold_api_overlay(raw);
            let e = &cs["expect"];
            if let Some(v) = e.get("present").and_then(|x| x.as_bool()) {
                assert_eq!(got.present, v, "{who}·present");
            }
            if let Some(v) = e.get("narrowed").and_then(|x| x.as_bool()) {
                assert_eq!(got.narrowed, v, "{who}·narrowed");
                if v {
                    narrowed_true += 1;
                }
            }
            if let Some(v) = e.get("rejectCount").and_then(|x| x.as_i64()) {
                assert_eq!(
                    got.rejects.len() as i64,
                    v,
                    "{who}·rejectCount={:?}",
                    got.rejects
                );
            }
            for s in e
                .get("rejectHas")
                .and_then(|x| x.as_array())
                .cloned()
                .unwrap_or_default()
            {
                let needle = s.as_str().unwrap_or("");
                assert!(
                    got.rejects.iter().any(|r| r.contains(needle)),
                    "{who}·报错要点名「{needle}」，实际={:?}",
                    got.rejects
                );
            }
            if who.contains("固有属性") {
                refused += 1;
            }
            if let Some(map) = e.get("surfacesOf").and_then(|x| x.as_object()) {
                for (id, want) in map {
                    assert_eq!(
                        &sorted_surfaces(&got.contract, id),
                        want.as_str().unwrap(),
                        "{who}·{id} 的端点集"
                    );
                }
            }
            if let Some(map) = e.get("approvalOf").and_then(|x| x.as_object()) {
                for (id, want) in map {
                    let got_appr = got.contract["tools"]
                        .get(id)
                        .and_then(|t| t.get("requiresApproval"))
                        .and_then(|b| b.as_bool())
                        .unwrap_or(false);
                    assert_eq!(
                        got_appr,
                        want.as_bool().unwrap(),
                        "{who}·{id} 要不要点头（审批只许加严）"
                    );
                }
            }
            for (key, field) in [
                ("timeoutOf", "timeoutMs"),
                ("maxConcurrentOf", "maxConcurrent"),
            ] {
                if let Some(map) = e.get(key).and_then(|x| x.as_object()) {
                    for (id, want) in map {
                        let got_v = got.contract["tools"]
                            .get(id)
                            .and_then(|t| t.get(field))
                            .and_then(|v| v.as_i64());
                        assert_eq!(got_v, want.as_i64(), "{who}·{id}·{field}");
                    }
                }
            }
            if let Some(map) = e.get("globalOf").and_then(|x| x.as_object()) {
                for (name, want) in map {
                    let off = got.contract["surfacesGlobal"]
                        .get(name)
                        .and_then(|v| v.as_bool())
                        == Some(false);
                    assert_eq!(!off, want.as_bool().unwrap(), "{who}·总开关 {name}");
                }
            }
            if let Some(v) = e.get("apiVersion").and_then(|x| x.as_str()) {
                assert_eq!(
                    got.contract["apiVersion"].as_str(),
                    Some(v),
                    "{who}·apiVersion 只记账"
                );
            }
            if e.get("defaultsIntact").and_then(|x| x.as_bool()) == Some(true) {
                assert_eq!(
                    got.contract["tools"], d["tools"],
                    "{who}·那份要求整份拒绝＝工具表一颗不能动"
                );
            }
            if let Some(want) = e.get("closedSurfaces").and_then(|x| x.as_array()) {
                let mut w: Vec<String> = want
                    .iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect();
                let mut g = got.closed.clone();
                w.sort();
                g.sort();
                assert_eq!(g, w, "{who}·这份档关掉了哪几台端点");
            }
        }
        assert!(
            narrowed_true >= 3,
            "narrowed=true 那族空了＝收窄这半⛔ 被测过"
        );
        assert!(
            refused >= 3,
            "固有属性越权那族空了＝下限语义⛔ 被钉住（现读 {refused}）"
        );
    }

    /// 默认账自己的形状（夹具里那几颗 id/端点/审批档都以此为前提；漂了就要同批改夹具，⛔ 让夹具悄悄跟着改）。
    #[test]
    fn defaults_roster_is_what_the_fixtures_assume() {
        let d = defaults();
        let tools = d["tools"].as_object().cloned().unwrap_or_default();
        assert_eq!(tools.len(), 95, "产品账颗数变了＝夹具的点名词要一起过一遍（R203＝58：57＋updateConfig；R212＝59：58＋revealLastExport；R250＝60：59＋sys.exec/#176 逃生舱；R289＝62：60＋listSnapshots/restoreSnapshot＝#191 消费端；N4＝63：62＋fs.appendTextFile；N2＝64：63＋res.searchProject——两颗均**扩展壳独有**，桌面 MCP 注册表无臂（与 fs.delete 同款先例：⛔ 为凑数造半颗），两壳差异由 vitest tauriMirror 的『契约档位∩桌面名册』那格兜着；2026-11-04 §2.3 第一梯队 15/15＝65：64＋graph.read——**两壳同臂**（共享 graphModel 内核＋桌面 Rust 镜像）；2026-11-06 P0-2 块A＝66：65＋graph.cone（两壳同臂：graphAnalysis 内核＋graph_cone_reply 镜像，对拍＝graphAnalysisFixtures）；块C＝67：66＋graph.loops（同臂：loopsReply×graph_loops_reply——断边词表＋迭代 Tarjan）；块B＝68：67＋graph.paths（同臂：pathsReply×graph_paths_reply——BFS 最短＋限深 DFS 全枚举）；P1-1a＝69：68＋graph.drc（同臂：drcReply×graph_drc_reply——连线层七规则，对拍＝graphDrcFixtures）；P1-2a＝70：69＋graph.hierarchy（同臂：hierarchyReply×graph_hierarchy_reply——.djs 侧层次树＋同名对账，对拍＝graphHierarchyFixtures）；P1-2b＝71：70＋graph.impact（同臂：impactReply×graph_impact_reply——fanout 锥影响面，对拍＝graphImpactFixtures）；P1-3＝72：71＋graph.timingShape（同臂：timingShapeReply×graph_timing_shape_reply——时序结构近似 ⛔ 签核，对拍＝graphTimingFixtures）；P2-2＝73：72＋graph.cdc（同臂：cdcReply×graph_cdc_reply——时钟域 CDC 候选（启发式 info 级），对拍＝graphCdcFixtures）；#13 P3-a＝75：73＋user.installTool/user.runTool（**扩展壳先落，mcp 面直发**（发布闸 H1 已过：F1/F2 已收，与 graph 族同风）；桌面壳跟进归梯队（沙箱要 QuickJS——⛔ 新 crate 纪律，那一批改））；#13 P3-b＝78：75＋user.listTools/rollbackTool/uninstallTool（管理面三颗同风 mcp 面直发——rollback 免审批〔§4.4：回到人已在安装卡看过的那份〕、uninstall 每发一张 HITL 卡；桌面无臂同归 QuickJS 梯队）；R488＝79：78＋graph.expr（同臂：exprReply×graph_expr_reply——.djs 折 assign 链三件套，对拍＝graphExprFixtures）；R489＝80：79＋circuits.patchCell（同臂：patchCellCore×circuits_patch_core——.djs 属性级回写（set 四键/删行连带清线/乐观锁/绑定联动摘要），对拍＝circuitsPatchFixtures）；R492＝81：80＋sys.reloadHost（§8.4-1 宿主重启——两壳同臂：restartExtensionHost×app.restart，每枪一张 HITL 卡，回包先走重启垫后）；R493＝82：81＋sys.runTests（§8.4-2 测试窄门——两壳同臂：白名单只放 pnpm test/cargo test 族，帽＋审计照 sys.exec 纪律，每枪一张 HITL 卡）；R502＝83-88：sim.toggle/step/reset/speed/wave/inputs（A1 画布仿真控制族——mcp 面 process 档，perm/sideEffects 均 process、requiresApproval false；两壳同臂：宿主广播 push＋canvas_ack 回执等待表（5000ms 帽 TOOL_TIMEOUT）×扩展 pushToActiveCanvas＋canvasAck.ts）；：颗数不变——host.listSnapshots/host.restoreSnapshot 两颗 R289 已入册（当时只开 rpc 面），本刀只翻面（surfaces→rpc+mcp）与 restore 的 requiresApproval（false→true，R327 逃生门启用：mcp 面〔agent〕每枪一张 HITL 卡——facts 形＋diff 预览，与 fs.writeTextFile 同一套））；＝89：88＋host.setConfig（agent 侧设置写通道——mcp 面单开、requiresApproval true 每枪一张 HITL 卡（approvalFacts 第 12 颗），写靶与 updateConfig 同一家＝工程 .vscode/settings.json，两壳同一颗写路径本体））；＝90：89＋host.initProject（幂等建 .vv 骨架两件（工程档案＋.gitignore 模板）——init_project_at 与扩展壳 vvProject.ts 同一颗语义主人（命令 verilogViz.initProject），零参、file-write 档、免审批（fs.createFile 先例：建协议自己的两颗常量、无覆盖面——已存在即 kept），mcp 面单开））；R507（33 号档 §2 A3 整图编辑）＝91-92：90＋circuits.editGraph/circuits.undoEdit（两壳同臂：editGraphCore×circuits_edit_core——.djs 顶层 cells 手术批（addCell 四类闭名单/removeCell 级联清线/addWire 口名表判据/removeWire 口对找线；任一拒＝整批拒），撤销＝.vv/undo-edit/<batchId> 单槽台账（新枪顶旧枪、消费即清），对拍＝circuitsEditFixtures（34 案，⛔ 拍 nextText——引擎差在册）））；＝93-95：92＋sim.snapshot/sim.setInputs/sim.readWave（沙盒仿真观察三颗——两壳同臂 sim_observation_tool：强制 canvas:sandbox＋api_rel 路径校验，回包走 canvas_ack 等待表 5000ms 帽 TOOL_TIMEOUT；snapshot 交运行态＋IO＋网表值、setInputs 整批校验引脚→0/1 映射、readWave 交波形通道＋采样；process 档免审批，只作用沙盒活动文档）");
        assert_eq!(
            d["surfacesGlobal"]["cli"],
            json!(false),
            "cli 那颗总开关不是关着的（#124 那批判过·不成立的那颗正件）"
        );
        let appr: Vec<String> = tools
            .iter()
            .filter(|(_, t)| t["requiresApproval"].as_bool() == Some(true))
            .map(|(k, _)| k.clone())
            .collect();
        // 2026-11-04 工程内松绑（用户拍板）：fs.delete 摘静态强制审批——工程内删除免弹窗的前提是
        // 删除前打快照（snapshots.ts snapshotBeforeDelete）；快照不可用/工程外破坏性仍走动态审批
        // （approvalWhen），不在本钉的静态档射程。＝五颗减回四颗。
        assert_eq!(
            appr.len(),
            13,
            /* ：三颗＋sys.exec（T3 逃生舱，R197 那族的正主）；N4：＋fs.appendTextFile；2026-11-04 松绑：−fs.delete（工程内删除＝快照兜底免弹）；#13 P3-a：＋user.installTool（装一颗沙箱脚本＝每次安装一张卡，USER_TOOLS §5）；#13 P3-b：＋user.uninstallTool（摘名册行＝每发一张卡——rollback 免审批〔§4.4〕不在此列）；R489：＋circuits.patchCell（设计稿 §5 属性级回写——每枪一张 HITL 卡，approvalFacts 第 8 颗）；R492：＋sys.reloadHost（§8.4-1 宿主重启——每枪一张卡，approvalFacts 第 9 颗）；R493：＋sys.runTests（§8.4-2 测试窄门——每枪一张卡，approvalFacts 第 10 颗）；R503：＋host.restoreSnapshot（#193 A7 前半刀·全刀翻案——R327 逃生门启用：mcp 面（agent）每枪一张 HITL 卡，approvalFacts 第 11 颗）；R505：＋host.setConfig（#193 A6 设置写——agent 侧设置写通道：mcp 面单开，每枪一张 HITL 卡，approvalFacts 第 12 颗）；R507：＋circuits.editGraph/circuits.undoEdit（33 号档 §2 A3 整图编辑＋撤销——手术批改盘/盖回各每枪一张 HITL 卡，approvalFacts 第 13/14 颗） */
            "要点头的颗数变了"
        );
        assert_eq!(
            tools["host.copyToSandbox"]["surfaces"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
        // N5（2026-11-04）：mcp 面开给 agent 现读设置（只读幂等，perm=read/sideEffects=none/idempotent）。
        // 桌面 MCP 注册表无此颗臂＝桌面 mcp 面仍⛔ 打（域外挂账）；差异由 tauriMirror 单向钉
        // （桌面 id ⊆ 契约 mcp 面）兜着，⛔ 反向抹平。
        assert_eq!(
            tools["host.getConfig"]["surfaces"],
            json!(["rpc", "mcp"]),
            "host.getConfig 的端点面变了＝先看 N5 这笔账再动"
        );
        // #121 的哨兵：两颗旋钮今天⛔ 有实例。哪天实现了消费点，这条要改成"有实例"并同批翻夹具 case 7/8。
        let with_timeout: Vec<String> = tools
            .iter()
            .filter(|(_, t)| t.get("timeoutMs").is_some() || t.get("maxConcurrent").is_some())
            .map(|(k, _)| k.clone())
            .collect();
        assert!(
            with_timeout.is_empty(),
            "timeoutMs/maxConcurrent 冒出实例了——先确认 #121 的消费点真落地了没有，再动夹具"
        );
    }

    /// 桌面真读盘那一格：种一份 `<工程根>/.vv/api.json`，`effective` 要读出收窄并说得出关掉了哪台端点。
    #[test]
    fn effective_contract_reads_the_project_overlay_file() {
        let root =
            std::env::temp_dir().join(format!("vv-ov-{}-{}", std::process::id(), trace_nonce()));
        let vv = root.join(".vv");
        fs::create_dir_all(&vv).unwrap();
        // 档⛔ 在场＝默认账，present=false（静默常态，⛔ 是"这扇没闸"）
        let none = effective(&root);
        assert!(
            !none.present && !none.narrowed,
            "没那份档时 present 要说在场＝说谎"
        );
        fs::write(vv.join("api.json"), "{}").unwrap();
        let empty = effective(&root);
        assert!(empty.present && !empty.narrowed, "#122：一份空档⛔ 叫收窄");
        fs::write(vv.join("api.json"), r#"{"surfacesGlobal":{"rpc":false}}"#).unwrap();
        let closed = effective(&root);
        assert!(closed.narrowed, "关掉整台 rpc 必算收窄");
        assert_eq!(
            closed.closed,
            vec!["rpc".to_string()],
            "要说得出关掉了哪一台"
        );
        assert!(
            !surface_open(&closed.contract, "host.getConfig", "rpc"),
            "rpc 关掉后 getConfig 那颗必拒"
        );
        assert!(
            surface_open(&closed.contract, "sys.listTools", "mcp"),
            "没被关的那台照旧通"
        );
        fs::write(vv.join("api.json"), r#"{"tools":{"no.such":{}}}"#).unwrap();
        let ghost = effective(&root);
        assert_eq!(ghost.rejects.len(), 1, "未知工具要点名一颗");
        assert!(
            ghost.rejects[0].contains("未知工具 no.such"),
            "点名要说得出是哪颗：{:?}",
            ghost.rejects[0]
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 三态各一臂（R434／#204）：**查无那份档**＝默认账而第三句⛔ 出现；**在场而读不动**＝present 仍真＋
    /// 那句事实串，而生效账照默认账走；**读到**＝第三句⛔ 出现。
    /// 夹具把 `.vv/api.json` 做成一颗**目录**＝一发⛔ 是 NotFound 的读失败（权限／占用／目录三种真机下落同一档），
    /// 比造权限可复现——这颗咬的是"读失败被折成没那份档"那一折，⛔ 是"目录能不能读"。
    #[test]
    fn overlay_three_states_separate_absent_from_unreadable() {
        let root =
            std::env::temp_dir().join(format!("vv-ov3-{}-{}", std::process::id(), trace_nonce()));
        let vv = root.join(".vv");
        fs::create_dir_all(&vv).unwrap();
        let absent = effective(&root);
        assert!(
            !absent.present && absent.read_error.is_none(),
            "查无那份档＝present false 且第三句⛔ 出现：{:?}",
            absent.read_error
        );
        assert_eq!(
            summary(&absent)["readError"],
            Value::Null,
            "`readError` 那颗键要在场而交 null（⛔ 整颗键消失）"
        );

        let dir = vv.join("api.json");
        fs::create_dir(&dir).unwrap();
        let unread = effective(&root);
        assert!(
            unread.present,
            "在场而读不动不是缺席——那一折把用户写下的收窄抹了"
        );
        let fact = unread.read_error.clone().unwrap_or_default();
        assert!(
            fact.contains("api.json") && fact.contains('：'),
            "第三态要交出「哪颗档：哪一发错」：{fact}"
        );
        assert!(
            !unread.narrowed && unread.rejects.is_empty(),
            "读不动＝这份收窄⛔ 生效，也⛔ 混进『没认的字段』那一数：{:?}",
            unread.rejects
        );
        assert!(
            surface_open(&unread.contract, "host.getConfig", "rpc"),
            "生效账＝默认账（rpc 照旧通）"
        );
        assert!(
            summary(&unread)["readError"].is_string(),
            "桌面上屏与自检吃的是同一颗事实串"
        );

        fs::remove_dir(&dir).unwrap();
        fs::write(&dir, r#"{"surfacesGlobal":{"rpc":false}}"#).unwrap();
        let read = effective(&root);
        assert!(
            read.present && read.narrowed && read.read_error.is_none(),
            "读到那份档＝第三句⛔ 出现：{:?}",
            read.read_error
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// 档案闸③同一条三态纪律（R434／#204）：旧形是 `read_to_string(…).ok()`＝读失败与查无合成"没那份档案"，
    /// 用户写下的白名单从此静默失效而面板说"没那份档案"。两壳同一问法由 `tests/unit/apiOverlay.test.ts`
    /// 那格成对钉着（两颗读者都只许吃 `shared/fsReadState.ts` 那颗分类主人）。
    #[test]
    fn grants_three_states_separate_absent_from_unreadable() {
        let root =
            std::env::temp_dir().join(format!("vv-gr3-{}-{}", std::process::id(), trace_nonce()));
        let vv = root.join(".vv");
        fs::create_dir_all(&vv).unwrap();
        // ⚠ 契约里 `tools` 是**按 id 索引的映射**（`vv-api.defaults.json` 那形状），⛔ 是"数组套单键对象"——
        //   给错形状时 `tool_ids_of` 交回空册＝这条臂空转（下面那颗 assert 就是给它配的下限针）。
        let contract = json!({ "tools": { "host.getConfig": {} } });
        assert_eq!(
            tool_ids_of(&contract),
            vec!["host.getConfig".to_string()],
            "夹具的契约形状漂了＝这把尺整臂空转"
        );

        let absent = grants_effective(&root, &contract);
        assert!(
            !absent.present && !absent.active && absent.read_error.is_none(),
            "查无＝这道闸未设置，第三句⛔ 出现"
        );
        assert_eq!(
            grants_summary(&absent)["readError"],
            Value::Null,
            "键要在场而交 null"
        );

        let dir = vv.join("api.grants.json");
        fs::create_dir(&dir).unwrap();
        let unread = grants_effective(&root, &contract);
        assert!(
            unread.present && !unread.active,
            "在场而读不动＝档案在、这道自设的闸当作未设置（与解析失败同一档下落）"
        );
        assert!(
            unread
                .read_error
                .clone()
                .unwrap_or_default()
                .contains("api.grants.json"),
            "要指得出是哪颗档：{:?}",
            unread.read_error
        );
        assert!(
            grant_allows(&unread, "agent", "host.getConfig"),
            "读不动⛔ 能把闸悄悄加严——那句由自检与屏幕说，不在这里猜"
        );
        assert!(grants_summary(&unread)["readError"].is_string());

        fs::remove_dir(&dir).unwrap();
        fs::write(&dir, r#"{"subjects":{},"profiles":{}}"#).unwrap();
        let read = grants_effective(&root, &contract);
        assert!(
            read.present && read.active && read.read_error.is_none(),
            "读到＝第三句⛔ 出现：{:?}",
            read.read_error
        );
        let _ = fs::remove_dir_all(&root);
    }

    /// "读不动"⛔ 许再有第三份写法（R434／#204）：两颗读者各自只分一次档，且旧形（一把折平）⛔ 许长回来。
    /// ⚠ 每一根针都靠 `concat!` 现场拼：针本身写进档里就会**混进自己数的那个数**（名册 493～724 那一族——
    ///   计数证人被声明那颗顶高，红在多数还是少数都说不出）。
    #[test]
    fn the_two_readers_classify_once_and_never_fold_errors_flat() {
        let src = include_str!("gates.rs").to_string();
        let classify = concat!("e.kind() == std::io::ErrorKind::", "NotFound");
        let construct = concat!("read_error = Som", "e(");
        let old_grants =
            concat!("read_to_string(root.join(\".vv\").join(\"api.grants\", \".json\")).ok()");
        let old_overlay = concat!("Err(_) => fold_api_", "overlay(None)");
        let old_branch = concat!("Err(_) => fold_api_", "grants");
        assert_eq!(
            src.matches(classify).count(),
            2,
            "缺席那一判只许两处（闸②那份档・闸③那份档案）——第三处＝同一颗问题起了第二真源"
        );
        assert_eq!(src.matches(construct).count(), 2, "第三态的构造点只许两处");
        for banned in [old_grants, old_overlay, old_branch] {
            assert!(
                !src.contains(banned),
                "旧形（把读失败折成\"没那份档\"）又长回来了：{banned}"
            );
        }
    }

    fn trace_nonce() -> u128 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    }

    /// 那两份"名单"在册内只许有一份：夹具的字段名与代码里的三张表同轴（漂移＝镜像悄悄少认一颗）。
    #[test]
    fn fixture_field_names_are_the_owners_tables() {
        let f: Value = serde_json::from_str(FIXTURES).unwrap();
        for cs in f["cases"].as_array().unwrap() {
            let text = cs["overlayText"].as_str().unwrap_or("{}");
            let Ok(v) = serde_json::from_str::<Value>(text) else {
                continue;
            };
            if let Some(top) = v.as_object() {
                for k in top.keys() {
                    let known = OVERLAY_TOP_KEYS.contains(&k.as_str());
                    let deliberate = text.contains("ioSchema") || text.contains("headless");
                    assert!(
                        known || deliberate,
                        "夹具种了颗既不在册又⛔ 故意的顶层字段「{k}」——先看代码那张表漂了没"
                    );
                }
            }
            if let Some(tools) = v.get("tools").and_then(|t| t.as_object()) {
                for t in tools.values() {
                    if let Some(entry) = t.as_object() {
                        for k in entry.keys() {
                            let known = OVERLAY_ENTRY_KEYS.contains(&k.as_str())
                                || INTRINSIC_KEYS.contains(&k.as_str());
                            assert!(
                                known || k == "surface" || k == "timeouts",
                                "夹具种了颗既不在册又⛔ 故意的条目字段「{k}」"
                            );
                        }
                    }
                }
            }
        }
        assert_eq!(SURFACE_NAMES, ["ui", "rpc", "mcp", "cli", "doc"]);
    }

    /// R200／#146 D1：预演认线名用的是**另一张**表＝端点表去掉 `doc`。
    /// 两颗必须同时在场：`doc` 进端点表（#140）而⛔ 进工具线表（#140 口径①：那条通道⛔ 代表任何工具）。
    #[test]
    fn tool_line_vocab_is_endpoint_vocab_without_doc() {
        assert_eq!(TOOL_SURFACE_NAMES, ["ui", "rpc", "mcp", "cli"]);
        assert_eq!(
            SURFACE_NAMES
                .iter()
                .filter(|s| **s != "doc")
                .collect::<Vec<_>>(),
            TOOL_SURFACE_NAMES.iter().collect::<Vec<_>>()
        );
    }

    /// R200／#146：闸前预演的**桌面侧**读者——与 vitest `apiProbe.test.ts` 吃同一张
    /// 深判据自己的腿（R315／#200）：`bad_type_paths` 的路径词法・去重・"⛔ 往里钻"三条各打中一颗。
    #[test]
    fn bad_type_paths_walks_nested_and_stops_at_the_first_bad_layer() {
        let schema = serde_json::json!({
            "properties": {
                "items": { "type": "array", "items": { "type": "object", "properties": {
                    "name": { "type": "string" }, "line": { "type": ["number", "null"] } } } },
                "config": { "type": "object", "properties": { "model": { "type": "string" } } }
            }
        });
        // 数组元里同一颗错两次＝去重成一条路径（⛔ 下标＝两壳交回的话⛔ 因元号分家）
        assert_eq!(
            bad_type_paths(
                &schema,
                &serde_json::json!({"items": [{"name": 1}, {"name": 2}]})
            ),
            vec!["items[].name".to_string()]
        );
        // 一颗自己型不合就⛔ 往里钻
        assert_eq!(
            bad_type_paths(&schema, &serde_json::json!({"config": 42})),
            vec!["config".to_string()]
        );
        // 顶层与嵌套同时坏＝两条都点名（⛔ 第一颗报完就返回）
        assert_eq!(
            bad_type_paths(
                &schema,
                &serde_json::json!({"config": {"model": 7}, "items": [{"line": "3"}]})
            ),
            vec!["config.model".to_string(), "items[].line".to_string()]
        );
        // ⛔ 说的那颗⛔ 报（归必填闸说）・未声明的键照旧容忍（未知字段容忍＝协议正当语义）
        assert!(bad_type_paths(&schema, &serde_json::json!({"whatever": 7})).is_empty());
        assert!(bad_type_paths(
            &schema,
            &serde_json::json!({"items": [{"name": "a.v", "typo": 1}]})
        )
        .is_empty());
    }

    /// `shared/apiProbeFixtures.json`。案里⛔ 有一案在桌面上红，就是两壳对同一个输入交回了两种话。
    #[test]
    fn probe_matches_shared_fixtures() {
        use serde_json::json;
        const PROBE_FIXTURES: &str = include_str!("../../shared/apiProbeFixtures.json");
        let t: Value = serde_json::from_str(PROBE_FIXTURES)
            .expect("apiProbeFixtures.json 未必是合法 json（桌面预演当场失明）");
        let cases = t
            .get("cases")
            .and_then(|c| c.as_array())
            .expect("夹具里没有 cases 数组");
        assert!(
            cases.len() >= 8,
            "预演案只读到 {} 案＝切片坏了也⛔ 报全绿",
            cases.len()
        );
        for c in cases {
            let name = c
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("?")
                .to_string();
            let sg = c.get("surfacesGlobal").cloned().unwrap_or(json!({}));
            let id = c["id"].as_str().expect("案缺 id").to_string();
            // 契约只放"案里说有账"的那颗：`ct: null`＝契约查无（闸①另一半那一案）
            let mut tools = serde_json::Map::new();
            if let Some(def) = c.get("ct").filter(|v| !v.is_null()) {
                tools.insert(id.clone(), def.clone());
            }
            let contract = json!({ "surfacesGlobal": sg, "tools": Value::Object(tools) });
            let shell_required: Vec<&str> = c["shell"]["required"]
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
                .unwrap_or_default();
            let shell_properties = c["shell"].get("properties").cloned();
            let args = c.get("args").cloned();
            let got = probe(
                &contract,
                c["granted"].as_bool().unwrap_or(false),
                c["shell"]["registered"].as_bool().unwrap_or(false),
                &shell_required,
                shell_properties.as_ref(),
                c["caller"]["subject"].as_str().unwrap(),
                c["caller"]["surface"].as_str().unwrap(),
                c["caller"]["interactive"].as_bool().unwrap_or(false),
                &id,
                args.as_ref(),
            );
            let e = &c["expect"];
            for key in [
                "verdict",
                "surfaceOpen",
                "surfaceGlobalOpen",
                "surfaceInTool",
                "granted",
                "needsApproval",
                "requiresApproval",
                "missingArgs",
                "badTypes",
            ] {
                if let Some(want) = e.get(key) {
                    assert_eq!(
                        &got[key], want,
                        "{name}・{key} 两壳话分岔（⛔ 把两半分不开：总闸 vs 这颗的 surfaces）"
                    );
                }
            }
            assert_eq!(
                got["blockers"].as_array().map(|a| a.len()).unwrap_or(999),
                e["blockersCount"].as_i64().unwrap() as usize,
                "{name}・blockers 颗数（多颗同时坏要逐颗点名，⛔ 第一颗报完就返回）"
            );
            if let Some(needles) = e["blockerHas"].as_array() {
                let joined = got["blockers"]
                    .as_array()
                    .map(|a| {
                        a.iter()
                            .filter_map(|v| v.as_str())
                            .collect::<Vec<_>>()
                            .join("\n")
                    })
                    .unwrap_or_default();
                for n in needles {
                    let n = n.as_str().unwrap();
                    assert!(
                        joined.contains(n),
                        "{name}・句子里要点名「{n}」，交回的是：{joined}"
                    );
                }
            }
        }
    }

    /// #137（R210 收另一颗半）：verdict 折叠收成一份主人（`shared/apiVerdicts.ts`），两壳同吃一张夹具。
    /// 旧那把尺读的是 toolRegistry 的 `fail('CODE','verdict')` 成对字面量——主人化之后调用点不再带
    /// verdict 实参，本尺改为读**主人表**：①fail 现场每颗码主人表里都有、且 verdict_for 与主人同答；
    /// ②词表正本（apiAudit 七值名册）照旧钉；③调用点整行字面量照旧钉。
    #[test]
    fn verdict_table_is_the_one_the_extension_logs() {
        /// 从一颗 `'` 起读一个单引号 token，交回（token，引号之后剩下的）。
        fn quoted(s: &str) -> Option<(String, &str)> {
            let rest = s.get(1..)?;
            let end = rest.find('\'')?;
            Some((rest[..end].to_string(), &rest[end + 1..]))
        }
        // 主人表：`shared/apiVerdicts.ts` 的 CODE_VERDICTS 逐行（`KEY: 'value',`）。
        let owner = include_str!("../../shared/apiVerdicts.ts");
        let mut owner_pairs: Vec<(String, String)> = Vec::new();
        for line in owner.lines() {
            let t = line.trim();
            if let Some((key, rest)) = t.split_once(": '") {
                if let Some(v) = rest.strip_suffix("',") {
                    owner_pairs.push((key.to_string(), v.to_string()));
                }
            }
        }
        assert!(
            owner_pairs.len() >= 11,
            "不从主人表抽到 11 行（现抽 {} 行）＝表形状变了，本条⛔ 等于没跑",
            owner_pairs.len()
        );
        // fail 现场每颗码：主人表里有、且这张表与主人同答。
        let registry = include_str!("../../extension/src/toolRegistry.ts");
        let mut fail_codes: Vec<String> = Vec::new();
        let mut at = 0usize;
        loop {
            let Some(p) = registry[at..].find("fail('") else {
                break;
            };
            let code_at = at + p + 5; // 指向那颗开引号
            let Some((code, _)) = quoted(&registry[code_at..]) else {
                break;
            };
            fail_codes.push(code);
            at = code_at + 6;
        }
        assert!(
            !fail_codes.is_empty(),
            "不从 toolRegistry.ts 取到任何 fail('CODE' 现场＝那颗尺的形状变了，本条⛔ 等于没跑"
        );
        for code in &fail_codes {
            let owner_v = owner_pairs
                .iter()
                .find(|(k, _)| k == code)
                .map(|(_, v)| v.as_str())
                .unwrap_or_else(|| {
                    panic!("fail 现场的 {code} 不在主人表里（新码＝同批进表＋夹具）")
                });
            assert_eq!(
                verdict_for(code),
                owner_v,
                "{code}：桌面这张表交的与主人「{owner_v}」各说各的——两壳账本并读⛔ 成立"
            );
        }
        // 兜底档：九码表里没有专属 verdict 的四颗一律 error（与扩展壳"参数错／handler 炸"同档）
        for c in ["BAD_REQUEST", "NOT_FOUND", "TOO_LARGE", "HANDLER_ERROR"] {
            assert_eq!(verdict_for(c), "error", "{c} 该落 error");
        }
        // 桌面交回的词必须全在扩展壳声明的那七值里：单方面造新词＝账上多出一格没人认得
        let audit = include_str!("../../extension/src/apiAudit.ts");
        let list = audit
            .split("AUDIT_VERDICTS = [")
            .nth(1)
            .and_then(|s| s.split(']').next())
            .unwrap_or("");
        assert!(
            !list.is_empty(),
            "不从 apiAudit.ts 读到 AUDIT_VERDICTS 那颗名册"
        );
        for c in [
            "NOT_REGISTERED",
            "SURFACE_DENIED",
            "NOT_GRANTED",
            "NOT_APPROVED",
            "BAD_ARGS",
        ] {
            let v = verdict_for(c);
            assert!(
                list.contains(&format!("'{v}'")),
                "桌面为 {c} 交的「{v}」不在扩展壳那七值名册里"
            );
        }
        // 一颗反面哨兵：`denied` 的词义在扩展壳专指"人摇头"，⛔ 再当万用词（#137 那次坏就坏在这）
        assert_eq!(verdict_for("NOT_APPROVED"), "denied");
        assert_ne!(verdict_for("SURFACE_DENIED"), "denied");
        assert_ne!(verdict_for("BAD_ARGS"), "denied");

        // 表对了还⛔ 等于修好：#137 那颗坏就在**调用点**把三档折成一支笔，所以调用点也要钉。
        // 按"整行字面量"钉⛔ 按"文件里有没有 verdict_for"钉（名册 425 反向臂那一族：
        // 放宽集合那种写法，把闸拆了也照绿）。
        let rpc = include_str!("protocol.rs");
        assert!(
            rpc.contains(r#"crate::gates::verdict_for(&err_code(&e).unwrap_or("BAD_ARGS"))"#),
            "桌面用户面那条线（protocol.rs 的 Rpc 支路）又不问闸返的码了——把 verdict 折回字面量＝#137 复发"
        );
        assert!(
            !rpc.contains(r#"("denied", failure_envelope"#),
            "protocol.rs 里冒出 `(\"denied\", failure_envelope…)`＝闸②③的下落被折成一支笔（denied 专指人摇头）"
        );
    }

    const VERDICT_FIXTURES: &str = include_str!("../../shared/apiVerdictsFixtures.json");

    /// #137 另一颗半的夹具臂：`shared/apiVerdictsFixtures.json` 逐案过 `verdict_for`（含未知码回落臂），
    /// 每颗 `hintRequired` 的码 `hint_for` 必非空——hint 的家照 #119／束2 已裁的分工（桌面下限表；
    /// 扩展每闸的具体句由 extensionHost 行为格钉，⛔ 在这里重复）。
    #[test]
    fn verdicts_match_shared_fixtures() {
        let fx: serde_json::Value = serde_json::from_str(VERDICT_FIXTURES).expect("夹具 JSON 解析");
        let cases = fx["cases"].as_array().expect("cases 数组");
        assert!(
            cases.len() >= 12,
            "夹具案数下限（11 正案＋1 回落臂），现读 {}",
            cases.len()
        );
        for c in cases {
            let name = c["name"].as_str().unwrap_or("(无名)");
            let code = c["code"].as_str().expect("code 字段");
            let want = c["verdict"].as_str().expect("verdict 字段");
            assert_eq!(
                verdict_for(code),
                want,
                "{name}：verdict_for({code}) 与夹具各说各的"
            );
            if c["hintRequired"].as_bool().unwrap_or(false) {
                assert!(
                    !hint_for(code).is_empty(),
                    "{name}：hint_for({code}) 为空＝拒单不说怎么修（#119）"
                );
            }
        }
    }

    const GRANT_FIXTURES: &str = include_str!("../../shared/apiGrantsFixtures.json");
    const GRANT_SCHEMA: &str = include_str!("../../extension/schemas/vv-grants.schema.json");
    const TS_GRANT_OWNER: &str = include_str!("../../shared/apiGrants.ts");

    /// #116 最后一半／#130：授权闸③那张成对夹具，桌面这一侧也吃**同一张**（法同 `api_overlay_matches_shared_fixtures`）。
    /// ⚠ 已声明的分歧只有颗序：`expect.bound` 的 subject 那一层比**键集合**（`serde_json::Map` 按键名字典序、
    ///   JS 按插入序，比顺序＝每跑一颗假红，逼人去开 `preserve_order`）；每颗白名单的**列表**照文本序直接比
    ///   （两壳吃同一串原文，顺序同源）。告警⛔ 整串比，只数颗数＋逐条片段（`noteHas`）。
    #[test]
    fn grants_match_shared_fixtures() {
        let f: Value = serde_json::from_str(GRANT_FIXTURES).unwrap();
        let cases = f["cases"].as_array().unwrap();
        assert!(
            !cases.is_empty(),
            "夹具空了＝这张成对判不在跑，两壳语义没人钉"
        );
        let real = tool_ids_of(&defaults());
        assert!(
            !real.is_empty(),
            "不从默认账读出任何工具 id——useRealContract 那一案就⛔ 等于没跑"
        );
        for (i, cs) in cases.iter().enumerate() {
            let name = cs["name"].as_str().unwrap_or("?");
            let tag = format!("[{i}] {name}");
            let ids: Vec<String> = if cs["useRealContract"].as_bool().unwrap_or(false) {
                real.clone()
            } else {
                strings_of(cs, "toolIds")
            };
            let raw = cs.get("grantsText").and_then(|v| v.as_str());
            let g = fold_api_grants(&ids, raw);
            let want = &cs["expect"];
            assert_eq!(
                g.present,
                want["present"].as_bool().unwrap(),
                "{tag}：present 漂了"
            );
            assert_eq!(
                g.active,
                want["active"].as_bool().unwrap(),
                "{tag}：active 漂了＝闸在不在跑"
            );
            if let Some(want_bound) = want.get("bound").and_then(|b| b.as_object()) {
                let mut got_keys: Vec<String> = g.bound.keys().cloned().collect();
                let mut want_keys: Vec<String> = want_bound.keys().cloned().collect();
                got_keys.sort();
                want_keys.sort();
                assert_eq!(
                    got_keys, want_keys,
                    "{tag}：绑定的 subject 集合漂了（桌面/扩展⛔ 同一批身份）"
                );
                for k in want_keys {
                    assert_eq!(
                        g.bound[k.as_str()],
                        want_bound[k.as_str()],
                        "{tag}：subject {k} 的白名单内容漂了"
                    );
                }
            }
            let want_notes = want["noteCount"].as_u64().unwrap() as usize;
            assert_eq!(
                g.notes.len(),
                want_notes,
                "{tag}：告警颗数漂了，桌面这条交回＝{:?}",
                g.notes
            );
            let joined = g.notes.join(" | ");
            for frag in want
                .get("noteHas")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>())
                .unwrap_or_default()
            {
                assert!(
                    joined.contains(frag),
                    "{tag}：告警里⛔ 出现那句片段「{frag}」，实际＝{joined}"
                );
            }
            for v in want
                .get("verdicts")
                .and_then(|x| x.as_array())
                .map(|a| a.iter().collect::<Vec<_>>())
                .unwrap_or_default()
            {
                let subject = v["subject"].as_str().unwrap();
                let tool = v["tool"].as_str().unwrap();
                assert_eq!(
                    grant_allows(&g, subject, tool),
                    v["allowed"].as_bool().unwrap(),
                    "{tag}：闸判漂了——grant_allows({subject:?}, {tool:?})"
                );
            }
        }
    }

    /// #130 那颗坏的形状：调用方身份在**四处各写一份**（词表／schema／告警文案／运行期字面量），
    /// 结果"照文档写的那颗永不生效、照真相写的那颗被说成非法"。这里把桌面这三份钉回同一颗主人。
    #[test]
    fn grant_subject_vocabulary_has_one_owner() {
        // ① 词表主人＝TS 那三颗 `export const SUBJECT_* = '…'`（桌面这张表⛔ 许是自己抄的第二份说明书）。
        // ⚠ `SUBJECTS` 那颗数组里装的是**常量名**而⛔ 引号字面量（`readonly string[] = [SUBJECT_UI, …]`），
        //   所以按数组字面量抓引号会抓到空表——抓空表那把尺"看起来在跑"而其实⛔ 比过任何东西（名册 411）。
        let quoted_after = |needle: &str| -> Option<String> {
            let at = TS_GRANT_OWNER.find(needle)?;
            let rest = &TS_GRANT_OWNER[at..];
            let open = rest.find('\'')?;
            let after = &rest[open + 1..];
            let close = after.find('\'')?;
            Some(after[..close].to_string())
        };
        let mut ts: Vec<String> = Vec::new();
        for name in ["SUBJECT_UI", "SUBJECT_AGENT", "SUBJECT_DESKTOP"] {
            let v = quoted_after(&format!("export const {name} = ")).unwrap_or_else(|| {
                panic!(
                    "不从 shared/apiGrants.ts 取到 {name}＝身份词表没了主人可钉（本条⛔ 等于没跑）"
                )
            });
            ts.push(v);
        }
        assert_eq!(
            SUBJECTS.to_vec(),
            ts,
            "桌面 SUBJECTS 与 TS 主人不同名册（两壳闸③查的身份不是同一批）"
        );
        let arr_body = TS_GRANT_OWNER
            .split("SUBJECTS")
            .nth(1)
            .and_then(|s| s.split("= [").nth(1))
            .and_then(|s| s.split(']').next())
            .unwrap_or("");
        let names: Vec<&str> = arr_body
            .split(',')
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect();
        assert_eq!(
            names,
            vec!["SUBJECT_UI", "SUBJECT_AGENT", "SUBJECT_DESKTOP"],
            "TS 那颗 SUBJECTS 数组⛔ 由这三颗常量拼成＝词表内部又长出一份"
        );
        // ② schema 的 propertyNames 词表＝同一批（编辑器⛔ 把合法身份判成非法，也⛔ 放行野身份）。
        let schema: Value = serde_json::from_str(GRANT_SCHEMA).unwrap();
        let pattern = schema["properties"]["subjects"]["propertyNames"]["pattern"]
            .as_str()
            .unwrap_or("");
        // `^(ui|agent|desktop)$` 与 `^(?:…)$` 两种写法都认（TS 侧那把尺同形）；⛔ 按"有没有 (:" 分两份解析。
        let inner = match (pattern.find('('), pattern.rfind(')')) {
            (Some(lo), Some(hi)) if hi > lo => &pattern[lo + 1..hi],
            _ => "",
        };
        let mut vocab: Vec<String> = inner
            .split('|')
            .filter(|s| !s.is_empty())
            .map(|s| s.strip_prefix("?:").unwrap_or(s).to_string())
            .collect();
        vocab.sort();
        let mut mine: Vec<String> = SUBJECTS.iter().map(|s| s.to_string()).collect();
        mine.sort();
        assert!(
            !vocab.is_empty(),
            "不从 vv-grants.schema.json 取出任何身份词表＝本条⛔ 等于没跑：{pattern}"
        );
        assert_eq!(
            vocab, mine,
            "vv-grants.schema.json 的身份词表与代码那张不同：{pattern}"
        );
        // ③ 运行期真交回的那颗身份⛔ 许落在词表外，也⛔ 许把旧形状（`mcp:<serverId>`／`cli:<proc>`）请回来：
        //   全仓无生产者＝那条自设的闸静静 fail-open，正是 #130 的坏。
        let bridge = include_str!("mcpserver.rs");
        let rpc = include_str!("protocol.rs");
        for (file, src) in [("mcpserver.rs", bridge), ("protocol.rs", rpc)] {
            assert!(
                !src.contains(r#""mcp:"#) && !src.contains(r#""cli:"#),
                "{file} 里冒出旧形状身份（mcp:/cli:）——词表主人是 SUBJECTS 那三颗"
            );
        }
        let sites = bridge.matches("audit::log(").count()
            + bridge.matches("audit::log_ref(").count()
            + bridge.matches("audit::log_digest(").count(); // log_ref＝带 ref 列、log_digest＝digest 调用方算好的同族入口（C7 预落行／C8 指纹那两发），同一把尺
        let tagged = bridge.matches(r#""agent", "mcp")"#).count();
        assert!(
            sites > 0,
            "不从 mcpserver.rs 取到任何 audit::log 现场＝那颗尺⛔ 等于没跑"
        );
        assert_eq!(sites, tagged, "桌面桥有 {sites} 发上账、只有 {tagged} 发写着词表里的身份（漏写＝账上多出一格没人认得）");
        assert!(
            rpc.contains(r#""desktop", "ui")"#),
            "桌面用户面那发上账的身份必须是 `desktop`（词表内那颗），闸③才查得到它"
        );
    }

    /// R240／#116 余下半：坏档那句告警＝**一颗句子**两壳同念，且那句里⛔ 许叫用户重启。
    /// 三格：
    /// ① 桌面 `GRANTS_FAIL_OPEN_TAIL` 与 TS 主人那颗**逐字同串**（同一份坏档在两壳念出两句不同的话＝#179 那一族；
    ///    这里⛔ 用"两边各写一遍再对片段"糊过去，整串 byte 相等才钉得住"同一个出处"）。
    /// ② 两种坏法（整份⛔ 是 JSON／JSON 对但两张表缺一个）共用这颗尾巴（同一道闸的两种坏，下落⛔ 一种说清一种没说）。
    /// ③ 那句要说清两件事：现在设不设防（fail-open 落点＋其余安全闸照旧）、什么时候生效（改好即生效）。
    ///    "请重启窗口"那类字⛔ 许再出现：桌面每一枪现读这份档（`grants_effective` 在 dispatch 头上），
    ///    扩展壳自 R240 起也逐枪现读（`executeTool` 头上的 `freshGrants`）——叫用户重启既⛔ 必要，
    ///    也正好是本仓卷首那条禁项（"请重启／降权限／手动确认"都算缺陷）。
    #[test]
    fn grants_fail_open_sentence_is_the_ts_owner_verbatim() {
        let want = format!("export const GRANTS_FAIL_OPEN_TAIL = '{GRANTS_FAIL_OPEN_TAIL}';");
        assert!(TS_GRANT_OWNER.contains(&want),
            "桌面这句尾巴与 TS 主人⛔ 逐字同串（两壳同一份坏档念两句不同的话）。桌面这颗＝{GRANTS_FAIL_OPEN_TAIL}");
        let ids: Vec<String> = vec!["host.getConfig".into()];
        for (tag, raw) in [
            ("解析失败", "{ not-json"),
            ("形状不对", "{\"subjects\":{\"ui\":\"reviewer\"}}"),
        ] {
            let g = fold_api_grants(&ids, Some(raw));
            assert_eq!(g.notes.len(), 1, "{tag}：告警颗数漂了，实际＝{:?}", g.notes);
            assert!(
                g.notes[0].ends_with(GRANTS_FAIL_OPEN_TAIL),
                "{tag}：那句⛔ 用共用尾巴 → {}",
                g.notes[0]
            );
            assert!(
                !g.active,
                "{tag}：坏档要当作这道闸不在跑（fail-open 是刻意的，见主人文件头）"
            );
        }
        for frag in ["当作未设置", "其余安全闸照旧", "改好即生效"] {
            assert!(
                GRANTS_FAIL_OPEN_TAIL.contains(frag),
                "尾巴那句缺了「{frag}」＝读者问得出而那句答不出：{GRANTS_FAIL_OPEN_TAIL}"
            );
        }
        let lower = GRANTS_FAIL_OPEN_TAIL.to_lowercase();
        for banned in ["重启", "重载", "reload", "restart"] {
            assert!(!lower.contains(banned), "尾巴那句又叫用户「{banned}」＝把一句产品承诺写成一道用户作业（卷首禁项）：{GRANTS_FAIL_OPEN_TAIL}");
        }
    }

    /// R231／#166：闸序名册（`shared/gateOrder.json`）＝**号 ↔ 那道闸 ↔ 拒它的码** 的一份主人。
    /// 缺陷本体＝搬进来之前这条映射只活在两处散文：`apiDoc.ts` 手写的说明书那句「闸序（硬）」与
    /// `CONFIG_PROTOCOL.md` §9.4——说明书说有这道闸、桌面代码发不发得出那颗码，⛔ 任何人对着过
    /// （#150 那一族的**号-道**那一维：面向 agent 的话⛔ 抄第二遍）。
    /// TS 那头（`shared/gateOrder.ts` 渲染说明书句）＋`tests/unit/gateOrder.test.ts` 六格钉串与码表；
    /// 本臂吃**同一颗 JSON**，逐道问两件事：那颗码在桌面三档里真出现（发得出），名册自己形状对。
    #[test]
    fn gate_order_codes_are_emitted_by_the_desktop() {
        let raw: serde_json::Value =
            serde_json::from_str(include_str!("../../shared/gateOrder.json"))
                .expect("shared/gateOrder.json 读不进（JSON 坏了？）");
        let order = raw["order"].as_array().expect("名册该有 order 数组");
        assert!(order.len() >= 5, "名册⛔ 空转（至少五道）：{}", order.len());
        let src = include_str!("gates.rs").to_string()
            + include_str!("mcpserver.rs")
            + include_str!("protocol.rs");
        let mut keys: Vec<&str> = Vec::new();
        for r in order {
            let key = r["key"].as_str().unwrap_or("?");
            keys.push(key);
            let codes: Vec<&str> = r["codes"]
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
                .unwrap_or_default();
            assert!(
                !codes.is_empty(),
                "名册里「{key}」一颗码都没挂＝本臂对这道闸⛔ 等于没跑"
            );
            for c in codes {
                assert!(
                    src.contains(&format!("\"{c}\"")),
                    "名册说「{key}」（{}）发 {c}，而桌面代码里查无那颗码字面＝说明书与实现分家",
                    r["no"].as_str().unwrap_or("?")
                );
            }
        }
        keys.sort();
        keys.dedup();
        assert_eq!(
            keys.len(),
            order.len(),
            "名册里 key 重复＝按 key 取号那颗渲染器会拿错道"
        );
    }
}
