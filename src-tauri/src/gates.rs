//! 工程收窄档 `.vv/api.json` 的**桌面镜像**（R200／#116 后半，同批落 #126 的闸②）。
//!
//! 合并规则的正本＝`shared/apiOverlay.ts`（TS 侧），这张 Rust 镜像吃**同一张**
//! `shared/apiOverlayFixtures.json`（cargo `api_overlay_matches_shared_fixtures`），
//! 法同 `hostConfigFixtures.json`／`projectScanFixtures.json`。⚠ 默认账也⛔ 复制第二份：
//! 桌面直接 `include_str!` 随包那份 `extension/api/vv-api.defaults.json`（56 颗工具的产品账）。
//!
//! 为什么桌面需要它：`.vv/api.json` 的"只收窄"此前只住扩展壳一侧（`apiSurface.ts`），
//! 于是同一份工程里用户写下的"这颗只许走 mcp 面／把那台端点整台关掉"在 VS Code 里是真闸，
//! 在独立桌面上⛔ 有人读＝**两壳安全档不同**（#116）。桌面用户面（webview→RPC）更是只跑
//! 必填闸一道（#126）：这里交出的 `surface_open` 就是把闸②接到那条线上的那颗接口。
//!
//! ⚠ 与 TS 的一处**已声明**分歧：告警数组的**顺序**——`serde_json::Map` 默认按键名字典序走，
//! JS 按文本序。顺序那颗是扩展壳 `sys.selfCheck.findings` 的形状，由 `apiOverlay.test.ts` ⑥
//! 单独钉（成对判只比颗数与集合：比了就是一个假红，逼人去开 `preserve_order`＋indexmap）。
use serde_json::{Map, Value};
use std::fs;
use std::path::Path;

const DEFAULTS_JSON: &str = include_str!("../../extension/api/vv-api.defaults.json");
const OVERLAY_ENTRY_KEYS: [&str; 4] = ["surfaces", "requiresApproval", "timeoutMs", "maxConcurrent"];
const OVERLAY_TOP_KEYS: [&str; 7] = [
    "$schema", "kind", "schemaVersion", "apiVersion", "sources", "surfacesGlobal", "tools",
];
/// 出现即**整份拒绝**：说"这颗工具是什么"⛔ 是工程的权力（R173② 把 returns 收进这一组）。
const INTRINSIC_KEYS: [&str; 4] = ["perm", "ref", "sideEffects", "returns"];
const SURFACE_NAMES: [&str; 4] = ["ui", "rpc", "mcp", "cli"];

pub struct Fold {
    pub contract: Value,
    pub rejects: Vec<String>,
    pub present: bool,
    /// 生效字段（端点集／总开关／审批档）真的变了＝收窄起效了。⛔ 等于 `present`（#122）。
    pub narrowed: bool,
    /// 这份档关掉的端点名（从默认账的 true 折成 false 的那些）。
    pub closed: Vec<String>,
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
        }
    }
}

pub fn defaults() -> Value {
    serde_json::from_str(DEFAULTS_JSON).expect("vv-api.defaults.json ⛔ 是合法 json（桌面闸当场失明）")
}

fn objects<'a>(v: &'a Value, key: &str) -> Option<&'a Map<String, Value>> {
    v.get(key).and_then(|x| x.as_object())
}

fn strings_of(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default()
}

/// 只数**会被闸读到的**字段；改了 description／since 之类⛔ 改变任何判定，因此⛔ 算收窄。
fn effective_shape(c: &Value) -> String {
    let mut ids: Vec<String> = objects(c, "tools").map(|t| t.keys().cloned().collect()).unwrap_or_default();
    ids.sort();
    let tools: Vec<String> = ids
        .iter()
        .map(|id| {
            let t = c.get("tools").and_then(|x| x.get(id)).cloned().unwrap_or(Value::Null);
            let mut surfaces = strings_of(&t, "surfaces");
            surfaces.sort();
            let appr = t.get("requiresApproval").and_then(|b| b.as_bool()).unwrap_or(false);
            format!("{}|{}|{}", id, surfaces.join("+"), if appr { 'A' } else { '-' })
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

/// 把一份工程覆盖档折进默认账。`raw`＝文件原文；`None`＝那份档⛔ 在场（静默常态）。
pub fn fold_api_overlay(raw: Option<&str>) -> Fold {
    let d = defaults();
    let Some(text) = raw else { return Fold::untouched(&d, Vec::new(), false) };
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
                "忽略（⛔ 整份拒绝）：顶层字段「{k}」本层⛔ 认得，可写的只有 {}",
                OVERLAY_TOP_KEYS.join("/")
            ));
        }
    }
    let proj_tools: Map<String, Value> =
        top.get("tools").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    let d_tools = objects(&d, "tools").cloned().unwrap_or_default();
    for (id, ov) in &proj_tools {
        if !d_tools.contains_key(id) {
            rejects.push(format!("未知工具 {id}（默认账无此登记）：忽略该行"));
            continue;
        }
        let entry = ov.as_object().cloned().unwrap_or_default();
        let intr: Vec<&str> = INTRINSIC_KEYS.iter().copied().filter(|k| entry.contains_key(*k)).collect();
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
                "忽略（⛔ 整份拒绝）：{id} 的字段 {} 本层⛔ 认得，可写的只有 {}",
                unknown.join(", "),
                OVERLAY_ENTRY_KEYS.join("/")
            ));
        }
    }

    let mut tools = d_tools.clone();
    for (id, ov) in &proj_tools {
        let Some(base_def) = d_tools.get(id).and_then(|v| v.as_object()) else { continue };
        let entry = ov.as_object().cloned().unwrap_or_default();
        let mut folded: Map<String, Value> = base_def.clone();
        let default_surfaces: Vec<String> = base_def
            .get("surfaces")
            .and_then(|s| s.as_array())
            .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
            .unwrap_or_default();
        let surfaces: Vec<String> = match entry.get("surfaces").and_then(|s| s.as_array()) {
            Some(list) => {
                let want: Vec<String> = list.iter().filter_map(|x| x.as_str().map(String::from)).collect();
                default_surfaces.iter().filter(|s| want.contains(s)).cloned().collect()   // ⛔ 扩面：只许交集
            }
            None => default_surfaces,
        };
        folded.insert("surfaces".into(), Value::Array(surfaces.into_iter().map(Value::String).collect()));
        let approve = base_def
            .get("requiresApproval")
            .and_then(|b| b.as_bool())
            .unwrap_or(false)
            || entry.get("requiresApproval").and_then(|b| b.as_bool()).unwrap_or(false);
        folded.insert("requiresApproval".into(), Value::Bool(approve));                     // 只许加严
        for key in ["timeoutMs", "maxConcurrent"] {
            match (base_def.get(key).and_then(|v| v.as_i64()), entry.get(key).and_then(|v| v.as_i64())) {
                (Some(cur), Some(want)) => { folded.insert(key.into(), Value::from(cur.min(want))); } // 只许降
                (None, Some(want)) => { folded.insert(key.into(), Value::from(want)); }
                (Some(cur), None) => { folded.insert(key.into(), Value::from(cur)); }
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
        .unwrap_or_else(|| d.get("apiVersion").and_then(|v| v.as_str()).unwrap_or_default().to_string());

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
    Fold { contract, rejects, present: true, narrowed, closed }
}

/// 读 `<工程根>/.vv/api.json` 再折。⛔ 那份档＝静默走默认账；读到但读坏了＝解析失败那句。
pub fn effective(root: &Path) -> Fold {
    let path = root.join(".vv").join("api.json");
    match fs::read_to_string(path) {
        Ok(text) => fold_api_overlay(Some(text.as_str())),
        Err(_) => fold_api_overlay(None),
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
        _ => "error",
    }
}

/// 这份档在桌面上说得出的一段读数（`status` 用）。⛔ 造整句中文——句子是界面层 `t()` 的活。
pub fn summary(f: &Fold) -> Value {
    let mut m = Map::new();
    m.insert("present".into(), Value::Bool(f.present));
    m.insert("narrowed".into(), Value::Bool(f.narrowed));
    m.insert("rejects".into(), Value::Array(f.rejects.clone().into_iter().map(Value::String).collect()));
    m.insert("closedSurfaces".into(), Value::Array(f.closed.clone().into_iter().map(Value::String).collect()));
    Value::Object(m)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const FIXTURES: &str = include_str!("../../shared/apiOverlayFixtures.json");

    fn sorted_surfaces(c: &Value, id: &str) -> String {
        let mut s = c.get("tools").and_then(|t| t.get(id)).map(|t| strings_of(t, "surfaces")).unwrap_or_default();
        s.sort();
        s.join(",")
    }

    /// 成对判据的正件：这张夹具 TS 侧（vitest `apiOverlay.test.ts` ①）与 Rust 侧各吃一遍。
    /// 改一边不改另一边＝各红一头（名册里那批"两壳同一问法"的纪律）。
    #[test]
    fn api_overlay_matches_shared_fixtures() {
        let f: Value = serde_json::from_str(FIXTURES).expect("apiOverlayFixtures.json ⛔ 是合法 json（桌面闸当场失明）");
        let cases = f["cases"].as_array().cloned().unwrap_or_default();
        assert!(cases.len() >= 15, "夹具瘦到 15 案以下＝这半刀退化成三言两语（现读 {} 案）", cases.len());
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
                if v { narrowed_true += 1; }
            }
            if let Some(v) = e.get("rejectCount").and_then(|x| x.as_i64()) {
                assert_eq!(got.rejects.len() as i64, v, "{who}·rejectCount={:?}", got.rejects);
            }
            for s in e.get("rejectHas").and_then(|x| x.as_array()).cloned().unwrap_or_default() {
                let needle = s.as_str().unwrap_or("");
                assert!(got.rejects.iter().any(|r| r.contains(needle)), "{who}·报错要点名「{needle}」，实际={:?}", got.rejects);
            }
            if who.contains("固有属性") { refused += 1; }
            if let Some(map) = e.get("surfacesOf").and_then(|x| x.as_object()) {
                for (id, want) in map {
                    assert_eq!(&sorted_surfaces(&got.contract, id), want.as_str().unwrap(), "{who}·{id} 的端点集");
                }
            }
            if let Some(map) = e.get("approvalOf").and_then(|x| x.as_object()) {
                for (id, want) in map {
                    let got_appr = got.contract["tools"].get(id).and_then(|t| t.get("requiresApproval")).and_then(|b| b.as_bool()).unwrap_or(false);
                    assert_eq!(got_appr, want.as_bool().unwrap(), "{who}·{id} 要不要点头（审批只许加严）");
                }
            }
            for (key, field) in [("timeoutOf", "timeoutMs"), ("maxConcurrentOf", "maxConcurrent")] {
                if let Some(map) = e.get(key).and_then(|x| x.as_object()) {
                    for (id, want) in map {
                        let got_v = got.contract["tools"].get(id).and_then(|t| t.get(field)).and_then(|v| v.as_i64());
                        assert_eq!(got_v, want.as_i64(), "{who}·{id}·{field}");
                    }
                }
            }
            if let Some(map) = e.get("globalOf").and_then(|x| x.as_object()) {
                for (name, want) in map {
                    let off = got.contract["surfacesGlobal"].get(name).and_then(|v| v.as_bool()) == Some(false);
                    assert_eq!(!off, want.as_bool().unwrap(), "{who}·总开关 {name}");
                }
            }
            if let Some(v) = e.get("apiVersion").and_then(|x| x.as_str()) {
                assert_eq!(got.contract["apiVersion"].as_str(), Some(v), "{who}·apiVersion 只记账");
            }
            if e.get("defaultsIntact").and_then(|x| x.as_bool()) == Some(true) {
                assert_eq!(got.contract["tools"], d["tools"], "{who}·那份要求整份拒绝＝工具表一颗⛔ 动");
            }
            if let Some(want) = e.get("closedSurfaces").and_then(|x| x.as_array()) {
                let mut w: Vec<String> = want.iter().filter_map(|x| x.as_str().map(String::from)).collect();
                let mut g = got.closed.clone();
                w.sort();
                g.sort();
                assert_eq!(g, w, "{who}·这份档关掉了哪几台端点");
            }
        }
        assert!(narrowed_true >= 3, "narrowed=true 那族空了＝收窄这半⛔ 被测过");
        assert!(refused >= 3, "固有属性越权那族空了＝下限语义⛔ 被钉住（现读 {refused}）");
    }

    /// 默认账自己的形状（夹具里那几颗 id/端点/审批档都以此为前提；漂了就要同批改夹具，⛔ 让夹具悄悄跟着改）。
    #[test]
    fn defaults_roster_is_what_the_fixtures_assume() {
        let d = defaults();
        let tools = d["tools"].as_object().cloned().unwrap_or_default();
        assert_eq!(tools.len(), 56, "产品账颗数变了＝夹具的点名词要一起过一遍");
        assert_eq!(d["surfacesGlobal"]["cli"], json!(false), "cli 那颗总开关⛔ 是关着的（#124 那批判过·不成立的那颗正件）");
        let appr: Vec<String> = tools.iter()
            .filter(|(_, t)| t["requiresApproval"].as_bool() == Some(true))
            .map(|(k, _)| k.clone()).collect();
        assert_eq!(appr.len(), 3, "要点头的颗数变了");
        assert_eq!(tools["host.copyToSandbox"]["surfaces"].as_array().unwrap().len(), 2);
        assert_eq!(tools["host.getConfig"]["surfaces"], json!(["rpc"]));
        // #121 的哨兵：两颗旋钮今天⛔ 有实例。哪天实现了消费点，这条要改成"有实例"并同批翻夹具 case 7/8。
        let with_timeout: Vec<String> = tools.iter()
            .filter(|(_, t)| t.get("timeoutMs").is_some() || t.get("maxConcurrent").is_some())
            .map(|(k, _)| k.clone()).collect();
        assert!(with_timeout.is_empty(), "timeoutMs/maxConcurrent 冒出实例了——先确认 #121 的消费点真落地了没有，再动夹具");
    }

    /// 桌面真读盘那一格：种一份 `<工程根>/.vv/api.json`，`effective` 要读出收窄并说得出关掉了哪台端点。
    #[test]
    fn effective_contract_reads_the_project_overlay_file() {
        let root = std::env::temp_dir().join(format!("vv-ov-{}-{}", std::process::id(), trace_nonce()));
        let vv = root.join(".vv");
        fs::create_dir_all(&vv).unwrap();
        // 档⛔ 在场＝默认账，present=false（静默常态，⛔ 是"这扇没闸"）
        let none = effective(&root);
        assert!(!none.present && !none.narrowed, "没那份档时 present 要说在场＝说谎");
        fs::write(vv.join("api.json"), "{}").unwrap();
        let empty = effective(&root);
        assert!(empty.present && !empty.narrowed, "#122：一份空档⛔ 叫收窄");
        fs::write(vv.join("api.json"), r#"{"surfacesGlobal":{"rpc":false}}"#).unwrap();
        let closed = effective(&root);
        assert!(closed.narrowed, "关掉整台 rpc 必算收窄");
        assert_eq!(closed.closed, vec!["rpc".to_string()], "要说得出关掉了哪一台");
        assert!(!surface_open(&closed.contract, "host.getConfig", "rpc"), "rpc 关掉后 getConfig 那颗必拒");
        assert!(surface_open(&closed.contract, "sys.listTools", "mcp"), "没被关的那台照旧通");
        fs::write(vv.join("api.json"), r#"{"tools":{"no.such":{}}}"#).unwrap();
        let ghost = effective(&root);
        assert_eq!(ghost.rejects.len(), 1, "未知工具要点名一颗");
        assert!(ghost.rejects[0].contains("未知工具 no.such"), "点名要说得出是哪颗：{:?}", ghost.rejects[0]);
        let _ = fs::remove_dir_all(&root);
    }

    fn trace_nonce() -> u128 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)
    }

    /// 那两份"名单"在册内只许有一份：夹具的字段名与代码里的三张表同轴（漂移＝镜像悄悄少认一颗）。
    #[test]
    fn fixture_field_names_are_the_owners_tables() {
        let f: Value = serde_json::from_str(FIXTURES).unwrap();
        for cs in f["cases"].as_array().unwrap() {
            let text = cs["overlayText"].as_str().unwrap_or("{}");
            let Ok(v) = serde_json::from_str::<Value>(text) else { continue };
            if let Some(top) = v.as_object() {
                for k in top.keys() {
                    let known = OVERLAY_TOP_KEYS.contains(&k.as_str());
                    let deliberate = text.contains("ioSchema") || text.contains("headless");
                    assert!(known || deliberate, "夹具种了颗既⛔ 在册又⛔ 故意的顶层字段「{k}」——先看代码那张表漂了没");
                }
            }
            if let Some(tools) = v.get("tools").and_then(|t| t.as_object()) {
                for t in tools.values() {
                    if let Some(entry) = t.as_object() {
                        for k in entry.keys() {
                            let known = OVERLAY_ENTRY_KEYS.contains(&k.as_str()) || INTRINSIC_KEYS.contains(&k.as_str());
                            assert!(known || k == "surface" || k == "timeouts", "夹具种了颗既⛔ 在册又⛔ 故意的条目字段「{k}」");
                        }
                    }
                }
            }
        }
        assert_eq!(SURFACE_NAMES, ["ui", "rpc", "mcp", "cli"]);
    }

    /// #137：桌面那两条线的 verdict 折回字面量＝把"工程关了这条端点"记成"有人摇了头"。
    /// 这颗尺⛔ 抄散文：成对读扩展壳两颗正本——七值名册在 `apiAudit.ts`，每道闸实际落哪格在
    /// `toolRegistry.ts` 的 `fail('CODE','verdict')` 现场（名册 413：按消费抓，⛔ 按形状抓）。
    #[test]
    fn verdict_table_is_the_one_the_extension_logs() {
        /// 从一颗 `'` 起读一个单引号 token，交回（token，引号之后剩下的）。
        fn quoted(s: &str) -> Option<(String, &str)> {
            let rest = s.get(1..)?;
            let end = rest.find('\'')?;
            Some((rest[..end].to_string(), &rest[end + 1..]))
        }
        let registry = include_str!("../../extension/src/toolRegistry.ts");
        let mut pairs: Vec<(String, String)> = Vec::new();
        let mut at = 0usize;
        loop {
            let Some(p) = registry[at..].find("fail('") else { break };
            let code_at = at + p + 5; // 指向那颗开引号
            let Some((code, after)) = quoted(&registry[code_at..]) else { break };
            let Some(v_at) = after.find('\'') else { break };
            let Some((verdict, _)) = quoted(&after[v_at..]) else { break };
            pairs.push((code, verdict));
            at = code_at + 6;
        }
        assert!(
            !pairs.is_empty(),
            "⛔ 从 toolRegistry.ts 取到任何 fail('CODE','verdict') 对＝那颗尺的形状变了，本条⛔ 等于没跑"
        );
        for (code, verdict) in &pairs {
            assert_eq!(
                verdict_for(code),
                verdict.as_str(),
                "扩展壳把 {code} 记成 {verdict}，桌面这张表交的却是别的——两壳账本并读⛔ 成立"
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
        assert!(!list.is_empty(), "⛔ 从 apiAudit.ts 读到 AUDIT_VERDICTS 那颗名册");
        for c in ["NOT_REGISTERED", "SURFACE_DENIED", "NOT_GRANTED", "NOT_APPROVED", "BAD_ARGS"] {
            let v = verdict_for(c);
            assert!(list.contains(&format!("'{v}'")), "桌面为 {c} 交的「{v}」⛔ 在扩展壳那七值名册里");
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
}
