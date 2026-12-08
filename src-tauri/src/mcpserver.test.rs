use super::*;

/// 契约 mcp 面 − 桌面名册的**豁免集**：只有差集尺吃这一份。
/// 2026-11-07 #13 P3-e：user.* 五颗**已上桌**（rquickjs 沙箱＋.vv/tools 落盘，两壳同臂）——从豁免集销账。
/// 2026-11-13 R456「全要修」：末两颗也销账——`res.searchProject` 本体的 `search::search_at` 一直在
/// （只是漏挂 MCP 注册表），`fs.appendTextFile` 补 `append_text_tool`（复用 `write_text_at`）。
/// 两颗的必填/类型名册键同步补进 `shared/apiRequired.json`，`desktopReplyFaces.json` 的 exempt 段清空。
/// **豁免集现为空＝契约 mcp 面 ⊆ 桌面注册表**；新冒出的差额必须先登记 why/pinned 再改本常量。
const DESKTOP_MCP_EXEMPT: &[&str] = &[];

/// R238／#170：分帧那一拍按**字节**攒。旧形每读一块就 `from_utf8_lossy` 拼进 `pending`——
/// 一颗中文（3 字节）被两块管道写切开时两边各得一个 U+FFFD＝agent 交上来的中文正文被**静默改坏**，
/// 而这一枪照执行、照记 `approved`。切点逐颗试（⛔ 只挑一颗顺眼的＝侥幸命中，名册 804 那一族）。
#[test]
fn a_multibyte_char_split_across_reads_survives_framing() {
    let body = r#"{"id":1,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"电源.v"}}"#;
    let mut msg = body.as_bytes().to_vec();
    msg.push(b'\n');
    // 电＝E7 94 B5：三个内部切点都要过（第一颗字节切在最前、最后一颗切在尾字节之前）。
    let first = msg
        .iter()
        .position(|b| *b == 0xE7)
        .expect("夹具里没有那颗三字节中文");
    for cut in first..first + 3 {
        let mut pending: Vec<u8> = Vec::new();
        let head = take_lines(&mut pending, &msg[..cut])
            .unwrap_or_else(|| panic!("切在 {cut} 就掐线＝分帧尺自己坏了"));
        assert!(
            head.is_empty(),
            "半颗字就被当成一行交回＝正文会被截断：{head:?}"
        );
        let tail = take_lines(&mut pending, &msg[cut..]).expect("补齐后半颗就掐线");
        assert_eq!(tail.len(), 1, "切在 {cut}：一行变 {} 行", tail.len());
        assert_eq!(tail[0], body, "切在 {cut}：中文正文被分帧改坏");
        assert!(
            pending.is_empty(),
            "切在 {cut}：整行已吃完还留着 {} 字节",
            pending.len()
        );
    }
}

/// 同一条尺答三件事：一块里两行照分、没等到换行的那半截照留、没有换行的巨物照掐线（2×帽是字节数）。
#[test]
fn framing_keeps_the_unterminated_tail_and_drops_the_giant() {
    let mut pending: Vec<u8> = Vec::new();
    let got = take_lines(&mut pending, b"{\"a\":1}\n{\"b\":2}\n{\"c\"").expect("两行照收");
    assert_eq!(
        got,
        vec!["{\"a\":1}".to_string(), "{\"b\":2}".to_string()],
        "一块里两行"
    );
    assert_eq!(
        pending.as_slice(),
        &b"{\"c\""[..],
        "没等到换行的那半截丢了＝下一拍永远拼不回来"
    );
    let mut big: Vec<u8> = Vec::new();
    take_lines(&mut big, &vec![b'x'; MAX_LINE * 2]).expect("刚好两倍帽还没换行＝还在等");
    assert!(
        take_lines(&mut big, b"x").is_none(),
        "越过去没掐线＝流弹照吃"
    );
}

/// 台架宿主：审批按预置答案答并留话柄（seen）；write_tool ⛔ 落盘——
/// "摇头不碰盘"由**盘上没文件**证（seen 记着问到过＝没走到实体），"点头真写盘"归生产 TauriHost
/// 的 Playwright 活验档（r163c）＋fake 的 seen 断言各量一头，⛔ 在 fake 里重演写盘。
struct FakeHost {
    allow: bool,
    seen: Vec<(String, Value)>,
    /// R491 §8.4-3：写前 diff 预览载荷台账（approval 收到的 `diff` 参——None＝那颗不带预览）。
    diffs: Vec<Option<Value>>,
    /// 走到**实体分发**那一步的颗名（`write_tool` 被叫过＝外层 match 有那条臂；#178 现读到的那颗分家病靠这颗量）。
    writes: Vec<String>,
    /// 宿主读面预置槽（sys.getStatus/sys.ctxSnapshot 的 current_doc）：None＝台架⛔ 有窗。
    doc: Option<String>,
    /// R441／#205：工作台上下文预置槽（sys.ctxSnapshot 的 workbench_ctx 读面）——None＝台架
    /// ⛔ 有工作台（boot 窗/重载窗/非工作台形态同支＝旧诚实值是真话）；预置即「工作台在场交真相」。
    ctx: Option<Value>,
    /// F2：MCP 上屏事件列（note_tool_event 的记录面——台架吃得到，生产 emit 进 vvh-message）。
    events: Vec<Value>,
}
impl BridgeHost for FakeHost {
    fn approval(&mut self, tool: &str, facts: &Value, diff: Option<&Value>) -> bool {
        self.seen.push((tool.to_string(), facts.clone()));
        self.diffs.push(diff.cloned());
        self.allow
    }
    fn write_tool(&mut self, tool: &str, _args: &Value) -> Result<(Value, bool), String> {
        self.writes.push(tool.to_string());
        Err(errf(
            "NOT_REGISTERED",
            format!("{tool}：FakeHost ⛔ 落盘（点头链归活验档）"),
        ))
    }
    fn current_doc(&self) -> Option<String> {
        self.doc.clone()
    } // 台架⛔ 有窗；doc 槽由 ctxSnapshot 那格预置
    fn workbench_ctx(&self) -> Option<Value> {
        self.ctx.clone()
    } // 台架预置槽；生产 TauriHost 读进程级全局
    fn note_tool_event(&mut self, event: Value) {
        self.events.push(event);
    }
}
fn fake(allow: bool) -> FakeHost {
    FakeHost {
        allow,
        seen: Vec::new(),
        diffs: Vec::new(),
        writes: Vec::new(),
        doc: None,
        ctx: None,
        events: Vec::new(),
    }
}

/// F2（P2-1·设计稿 §4.1）：MCP 调用上屏——每枪恰一对事件（tool_use→shell 同 command 串），
/// 拒单/坏信封同样成对（透明先于判定）。反向自证＝钉 len==2 与序（外层被摘⇒events 空⇒红）。
#[test]
fn f2_every_mcp_shot_lights_up_the_panel_as_a_tool_pair() {
    let root = std::env::temp_dir();
    // ① 成功枪（sys.ping）：[tool_use(mcp, 'sys.ping'), shell（同串, exitCode 0, stdout 含 ok=true）]
    let mut h = fake(true);
    let out: Value =
        serde_json::from_str(&handle_line(&root, r#"{"id":1,"tool":"sys.ping"}"#, &mut h)).unwrap();
    assert_eq!(out["ok"], json!(true));
    assert_eq!(h.events.len(), 2, "一枪恰一对（⛔ 重复投递⛔ 漏发）");
    assert_eq!(h.events[0]["type"], json!("tool_use"));
    assert_eq!(h.events[0]["tool"], json!("mcp"));
    assert_eq!(
        h.events[0]["sessionId"],
        json!(""),
        "MCP 枪不属于聊天 session（全局订阅吃得到、run 流过滤互不干扰）"
    );
    assert!(
        h.events[0]["command"]
            .as_str()
            .unwrap_or("")
            .contains("sys.ping"),
        "invoke 点名工具"
    );
    assert_eq!(h.events[1]["type"], json!("shell"));
    assert_eq!(
        h.events[1]["command"], h.events[0]["command"],
        "回执与 invoke 同 command 串（在途卡按它配对补结果）"
    );
    assert_eq!(h.events[1]["exitCode"], json!(0));
    assert!(
        h.events[1]["stdout"]
            .as_str()
            .unwrap_or("")
            .contains("ok=true"),
        "回执摘要带 ok/字节数"
    );
    // ② 拒单枪（res.readProjectFile 缺 path⇒BAD_ARGS）：同样成对，shell exitCode 1＋stderr 带码
    let mut h2 = fake(true);
    let out2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"res.readProjectFile"}"#,
        &mut h2,
    ))
    .unwrap();
    assert_eq!(out2["ok"], json!(false));
    assert_eq!(
        h2.events.len(),
        2,
        "被拒的枪也上屏（被拒也是 agent 干的——透明＝F2 本意）"
    );
    assert_eq!(h2.events[1]["exitCode"], json!(1));
    assert!(
        h2.events[1]["stderr"]
            .as_str()
            .unwrap_or("")
            .contains("BAD_ARGS"),
        "拒单回执带码"
    );
    // ③ 坏信封：tool 探不到⇒tool_use 照发（如实「信封不是合法 JSON」）＋shell 拒收回执
    let mut h3 = fake(true);
    let _ = handle_line(&root, "not json", &mut h3);
    assert_eq!(h3.events.len(), 2);
    assert_eq!(h3.events[0]["command"], json!("（信封不是合法 JSON）"));
    assert_eq!(h3.events[1]["exitCode"], json!(1));
}

/// R305／#197：失败面成对尺（`failure_envelopes_pair_across_the_two_shells`）的台架宿主。
/// 与 FakeHost 的差只有一条：`fs.writeTextFile` 与 `bindings.materialize` 走**生产实现体**——NOT_FOUND／TOO_LARGE
/// 两案量的必须是生产那条六拒路（点头后仍拒在落笔之前），⛔ 在台架里养第二套拒单＝量到的是尺自己；
/// R407/W3 步②起 materialize 那臂接 `materialize_bindings_at`（步① 抽 `_at` 的兑现：root＋push 两参，
/// ⛔ AppHandle——生产那跳由 TauriHost::write_tool 的 `materialize_bindings` 薄壳补）。
/// §2.3 第二梯队 1-4/13 起 `circuits.toggle`／`bindings.set`／`bindings.complete`／`compile.completeBindings` 同形接入。
/// 审批照 FakeHost 口径（预置答案点头/摇头，seen 留话柄）；其余写面颗照旧⛔ 落盘。
struct FacesHost {
    allow: bool,
    root: std::path::PathBuf,
    seen: Vec<(String, Value)>,
    writes: Vec<String>,
    /// §2.3 第二梯队：fs 八颗的工程外卡预置答案（None＝deny——台架 fail-closed 缺省）。
    outside_choice: Option<String>,
}
impl BridgeHost for FacesHost {
    fn approval(&mut self, tool: &str, facts: &Value, _diff: Option<&Value>) -> bool {
        self.seen.push((tool.to_string(), facts.clone()));
        self.allow
    }
    // ⚠ 实参名刻意用 `t`/`a` 而⛔ 是 `tool`/`args`：`every_registry_tool_has_a_dispatch_arm` 那颗静态尺
    //   拿 TauriHost 那条的完整签名文本当锚点数「恰一颗」，这里复刻同形签名＝锚点变两颗＝尺当场红。
    fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
        self.writes.push(t.to_string());
        match t {
                "fs.writeTextFile" => write_text_tool(&self.root, a).map(|v| (v, false)),
                "bindings.materialize" => crate::protocol::materialize_bindings_at(&self.root, &|_| {}, a.clone(), ("agent", "mcp")).map(|v| (v, false)),
                "circuits.toggle" => crate::protocol::circuits_toggle_at(&self.root, &|_| {}, a.clone()).map(|v| (v, false)),
                // R489（设计稿 §5）：faces/deep_sweep 两尺量同一形状——复刻生产 TauriHost::write_tool
                // 那条（含 bindings.audit 摘要——⛔ 台架养第二套形状：mcpKeys 两向相等的靶子是这颗臂）。
                "circuits.patchCell" => {
                    let mut v = crate::protocol::circuits_patch_cell_at(&self.root, &|_| {}, a.clone())?;
                    if v.get("ok") == Some(&json!(true)) {
                        if let Some(p) = v.get("path").and_then(|x| x.as_str()).map(|s| s.to_string()) {
                            if let Ok(aud) = bindings_audit_json(&self.root, &json!({ "doc": p })) {
                                if let Some(o) = v.as_object_mut() {
                                    o.insert("bindingsAudit".to_string(), json!({
                                        "unrecorded": aud["hits"].as_array().map(|h| h.len()).unwrap_or(0),
                                        "truncated": aud["truncated"].as_bool().unwrap_or(false),
                                    }));
                                }
                            }
                        }
                    }
                    Ok((v, false))
                }
                // R507（33 号档 §2 A3）：整图编辑——复刻生产 TauriHost 那条（含 bindings.audit 摘要，
                // 与 patchCell 臂同款联动；verdict 支无 ok 键⛔ 补）。
                "circuits.editGraph" => {
                    let mut v = crate::protocol::circuits_edit_graph_at(&self.root, &|_, _| {}, a.clone())?;
                    if v.get("ok") == Some(&json!(true)) {
                        if let Some(p) = v.get("path").and_then(|x| x.as_str()).map(|s| s.to_string()) {
                            if let Ok(aud) = bindings_audit_json(&self.root, &json!({ "doc": p })) {
                                if let Some(o) = v.as_object_mut() {
                                    o.insert("bindingsAudit".to_string(), json!({
                                        "unrecorded": aud["hits"].as_array().map(|h| h.len()).unwrap_or(0),
                                        "truncated": aud["truncated"].as_bool().unwrap_or(false),
                                    }));
                                }
                            }
                        }
                    }
                    Ok((v, false))
                }
                // R507：撤销——复刻生产 TauriHost 那条（盖回走 write_text_at 快照网，消费即清）。
                "circuits.undoEdit" => crate::protocol::circuits_undo_edit_at(&self.root, &|_, _| {}, a.clone()).map(|v| (v, false)),
                "bindings.set" => crate::protocol::bindings_set_at(&self.root, &|_| {}, a.clone(), ("agent", "mcp")).map(|v| (v, false)),
                "bindings.complete" => bindings_complete_tool(&self.root, &|_| {}, a).map(|v| (v, false)),
                "compile.completeBindings" => compile_complete_bindings_tool(&self.root, &|_| {}, a).map(|v| (v, false)),
                "fs.rename" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_rename_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.move" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_move_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.delete" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_delete_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.duplicateFile" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_duplicate_file_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.duplicateFolder" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_duplicate_folder_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.createFile" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_create_file_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.createFolder" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_create_folder_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "fs.import" => {
                    let choice = self.outside_choice.clone().unwrap_or_else(|| "deny".to_string());
                    fs_import_tool(&self.root, a, &|_| {}, &|_, _, _| choice.clone())
                }
                "compile.compileAndShow" => {
                    let mut got: Vec<String> = Vec::new();
                    let mut open = |s: &str| got.push(s.to_string());
                    let r = compile_and_show_tool(&self.root, a, &mut open);
                    self.writes.extend(got);   // open 缝的记录并进 writes——行为格要量这一发
                    r
                }
                // R503（#193）：回退面——复刻生产 TauriHost 那条（root-only 实体直调；diff 预览由 handle_line 统一供）。
                "host.restoreSnapshot" => crate::protocol::restore_snapshot_at(&self.root, a.clone()).map(|v| (v, false)),
                // R505（#193·A6 设置写）：复刻生产 TauriHost 那条（root-only 实体直调；推送回调台架 no-op
                //——configChanged 的 emit 送达归真机点验（③），deep_sweep ①量的只是写靶＋回包同形）。
                "host.setConfig" => crate::protocol::update_config_at(&self.root, &|_| {}, a.clone()).map(|v| (v, false)),
                // R506（#193·A8）：工程初始化——复刻生产 TauriHost 那条（root-only 实体直调，零参免审批）。
                "host.initProject" => crate::protocol::init_project_at(&self.root).map(|v| (v, false)),
                other => Err(errf("NOT_REGISTERED", format!("{other}：FacesHost 只跑 fs.writeTextFile／bindings.materialize／circuits.toggle／circuits.patchCell／circuits.editGraph／circuits.undoEdit／bindings.set／bindings.complete／compile.completeBindings／fs.rename／fs.move／fs.delete／fs.duplicateFile／fs.duplicateFolder／fs.createFile／fs.createFolder／fs.import／compile.compileAndShow／host.restoreSnapshot／host.setConfig／host.initProject 生产臂，其余写面颗⛔ 落盘"))),
            }
    }
    fn current_doc(&self) -> Option<String> {
        None
    } // 台架⛔ 有窗（openDocs 空数组＝真值）
}

/// #211 台架：FacesHost 包一层加「连接脸」槽——生产是 serve_conn 接客时现读现塞（win_pipe 交 pid，
/// ⑦ ①那颗锚），台架预置或缺席（⛔ 从消息体取＝自报身份）。
struct FacedHost {
    inner: FacesHost,
    face: Option<String>,
}
impl BridgeHost for FacedHost {
    fn approval(&mut self, t: &str, f: &Value, d: Option<&Value>) -> bool {
        self.inner.approval(t, f, d)
    }
    fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
        self.inner.write_tool(t, a)
    }
    fn current_doc(&self) -> Option<String> {
        self.inner.current_doc()
    }
    fn caller_face(&self) -> Option<&str> {
        self.face.as_deref()
    }
    fn set_caller_face(&mut self, f: &str) {
        self.face = Some(f.to_string());
    }
}

/// 完全访问行为格：实体仍走 FacesHost 的生产臂；实例管标志可翻转，模拟本窗私有管与外部根管。
struct ConsentHost {
    inner: FacesHost,
    instance_pipe: bool,
}
impl BridgeHost for ConsentHost {
    fn approval(&mut self, t: &str, f: &Value, d: Option<&Value>) -> bool {
        self.inner.approval(t, f, d)
    }
    fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
        self.inner.write_tool(t, a)
    }
    fn current_doc(&self) -> Option<String> {
        self.inner.current_doc()
    }
    fn agent_full_access(&self) -> bool {
        self.instance_pipe
    }
    fn set_instance_pipe(&mut self, instance: bool) {
        self.instance_pipe = instance;
    }
}
fn consent_host(root: &Path, instance_pipe: bool) -> ConsentHost {
    ConsentHost {
        inner: FacesHost {
            allow: false,
            root: root.to_path_buf(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        },
        instance_pipe,
    }
}

/// R585（A 方案）台架：FacesHost 再包一层，专收**门面写审阅面**推送（`push_write_review`）。
/// 实体照走 FacesHost 的生产臂（fs.writeTextFile／host.restoreSnapshot 都真落盘）——
/// 审阅面那条链只有「真的写成了一笔」才量得到，⛔ 在桩上造第二套写面。
/// `full_access`＝翻转本窗完全访问同意，用来同时量 HITL 与自动放行两路（R581 那颗 P1 的正身）。
struct ReviewHost {
    inner: FacesHost,
    reviews: Vec<Value>,
    full_access: bool,
}
impl BridgeHost for ReviewHost {
    fn approval(&mut self, t: &str, f: &Value, d: Option<&Value>) -> bool {
        self.inner.approval(t, f, d)
    }
    fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
        self.inner.write_tool(t, a)
    }
    fn current_doc(&self) -> Option<String> {
        self.inner.current_doc()
    }
    fn agent_full_access(&self) -> bool {
        self.full_access
    }
    fn push_write_review(&mut self, event: Value) {
        self.reviews.push(event);
    }
}
fn review_host(root: &Path, allow: bool, full_access: bool) -> ReviewHost {
    ReviewHost {
        inner: FacesHost {
            allow,
            root: root.to_path_buf(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        },
        reviews: Vec::new(),
        full_access,
    }
}

/* ── 双壳差分台·桌面翼（台账 §十一移交＝差分基线）：同一语料（shared/differentialCorpus.json）
 * 逐案打 `handle_line`，行式 {id,tool,ok,code,keys,msgFamily,hintFamily,writes,events} 落
 * shared/differentialDesktop.jsonl——tests/unit/differentialRig.test.ts 格六在场即比。
 * 平时＝**桌面翼漂移锁**（产出与在册行逐字节相等，⛔ 当红）；`VV_DIFF_UPDATE=1`＝重录
 * （重录即改行为，与行为钉同纪律：提交里说清为什么）。
 *
 * 归一纪律（与扩展翼 tests/unit/differentialRig.test.ts 同口径；差一条＝批量假差）：
 *  ① writes＝种子落笔（基座 6 颗＋案内种子，调用序、重复照留＝桩 writeCalls 同形）
 *     ＋开火后**内容级**落笔（新增或内容变，全小写、`<root>/` 前缀）；
 *     ⛔ `.vv/audit/`——桌面一枪一行直写 vs 扩展缓冲催收是 R184 已声明**时序**分岔
 *     （审计行自身的对账归 twoShellFailureFaces 审计配对格与 E21／审计臂格，⛔ 在本面）；
 *  ② 纯改名/移动（内容不变的路径对）两壳都不算写盘（桩上 rename⛔ 产生 writeFile 调用）——
 *     新增文件与某颗被移走的文件**逐字同内容**＝一对都摘；`.vv/` 下的槽位⛔ 参与配对
 *     （快照槽恰好装着被删文件的旧内容，摘了＝把真写盘藏掉）；
 *  ③ events＝`push.<op>` 去重排序（桩探针 `${vvh}.${op}` 同形）；compile.compileAndShow 的
 *     open 缝⛔ 进本面（效应缝记录归 FacesHost 族的行为格；扩展侧 pushToActiveCanvas 同样不在桩探针射程）；
 *  ④ 审批恒摇头（语料 12 颗审批案全锚 NOT_APPROVED）；工程外三选一恒 deny（FacesHost fail-closed 缺省同形）。
 *
 * 豁免集＝**空**（语料 110 案全产）：历史豁免三族都已归队——②裁决（SURFACE_DENIED 统一）收三颗
 *  表面探针、未实现两颗进 `_真差在册`；③裁决（path 必填对齐桌面）收 compile.compileAndShow.missing。 */
/// 与扩展翼 `MINI_DJS`（tests/unit/differentialRig.test.ts）逐字同——基座种子差一字节＝graph 族全假差。
const DIFF_MINI_DJS: &str = "{\"cells\":[{\"id\":\"in_a\",\"type\":\"Input\",\"bits\":1,\"net\":\"a\",\"order\":0,\"position\":{\"x\":10,\"y\":10}},{\"id\":\"out_o\",\"type\":\"Output\",\"bits\":1,\"net\":\"o\",\"order\":1,\"position\":{\"x\":200,\"y\":10}},{\"id\":\"w1\",\"type\":\"Wire\",\"bits\":1,\"isLink\":true,\"source\":{\"id\":\"in_a\",\"port\":\"out\"},\"target\":{\"id\":\"out_o\",\"port\":\"in\"},\"netname\":\"a\"}]}";

/// 桌面翼宿主：FacesHost 同族，差别＝推送**记录**（events 面要比）＋审批恒摇头／工程外恒 deny（纪律④）。
struct DiffHost {
    root: std::path::PathBuf,
    events: std::cell::RefCell<Vec<String>>,
}
impl BridgeHost for DiffHost {
    fn approval(&mut self, _tool: &str, _facts: &Value, _diff: Option<&Value>) -> bool {
        false
    }
    fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
        let events = &self.events;
        let push = |op: &str| events.borrow_mut().push(op.to_string());
        let push_doc = |op: &str, _rel: &str| {
            if op == "bindingsChanged" {
                events.borrow_mut().push(op.to_string());
            }
        };
        let root = &self.root;
        match t {
            "fs.writeTextFile" => write_text_tool(root, a).map(|v| (v, false)),
            "host.copyToSandbox" => {
                crate::protocol::copy_to_sandbox_at(root, &push, a.clone()).map(|v| (v, false))
            }
            "host.setDocBindings" => {
                crate::protocol::set_doc_bindings_at(root, &push, a.clone(), ("agent", "mcp"))
                    .map(|v| (v, false))
            }
            "bindings.materialize" => {
                crate::protocol::materialize_bindings_at(root, &push, a.clone(), ("agent", "mcp"))
                    .map(|v| (v, false))
            }
            "host.saveExportFile" => {
                crate::protocol::save_export_at(root, &push, a.clone()).map(|v| (v, false))
            }
            "host.importLegacyFile" => {
                unreachable!("名册无此颗（防手滑——真身是 host.importLegacyData）")
            }
            "host.importLegacyData" => {
                crate::protocol::import_legacy_at(root, &push, a.clone()).map(|v| (v, false))
            }
            // R503（#193）：回退面——root-only 实体直调（回退网自己走网，⛔ 额外缝；DiffHost 审批恒拒⇒语料回退案全锚 NOT_APPROVED）。
            "host.restoreSnapshot" => {
                crate::protocol::restore_snapshot_at(root, a.clone()).map(|v| (v, false))
            }
            // R506（#193·A8）：工程初始化——免审批颗（DiffHost 审批恒拒管⛔ 到它）⇒必须有真臂：
            // 语料 host.initProject.normal 过审批闸后真落 .vv 两件（与扩展翼成对）。
            "host.initProject" => crate::protocol::init_project_at(root).map(|v| (v, false)),
            "sys.exec" => run_shell(root, a).map(|v| (v, false)),
            "circuits.toggle" => {
                crate::protocol::circuits_toggle_at(root, &push, a.clone()).map(|v| (v, false))
            }
            // R507（33 号档 §2 A3）：整图编辑＋撤销——复刻生产 TauriHost 那两条（审批恒拒⇒语料
            // editGraph/undoEdit 案全锚 NOT_APPROVED；DiffHost 真臂在册＝future 案放行腿也在射程）。
            "circuits.editGraph" => {
                crate::protocol::circuits_edit_graph_at(root, &push_doc, a.clone())
                    .map(|v| (v, false))
            }
            "circuits.undoEdit" => {
                crate::protocol::circuits_undo_edit_at(root, &push_doc, a.clone())
                    .map(|v| (v, false))
            }
            "bindings.set" => {
                crate::protocol::bindings_set_at(root, &push, a.clone(), ("agent", "mcp"))
                    .map(|v| (v, false))
            }
            "bindings.complete" => bindings_complete_tool(root, &push, a).map(|v| (v, false)),
            "compile.completeBindings" => {
                compile_complete_bindings_tool(root, &push, a).map(|v| (v, false))
            }
            "fs.rename" => fs_rename_tool(root, a, &push, &|_, _, _| "deny".to_string()),
            "fs.move" => fs_move_tool(root, a, &push, &|_, _, _| "deny".to_string()),
            "fs.delete" => fs_delete_tool(root, a, &push, &|_, _, _| "deny".to_string()),
            "fs.duplicateFile" => {
                fs_duplicate_file_tool(root, a, &push, &|_, _, _| "deny".to_string())
            }
            "fs.duplicateFolder" => {
                fs_duplicate_folder_tool(root, a, &push, &|_, _, _| "deny".to_string())
            }
            "fs.createFile" => fs_create_file_tool(root, a, &push, &|_, _, _| "deny".to_string()),
            "fs.createFolder" => {
                fs_create_folder_tool(root, a, &push, &|_, _, _| "deny".to_string())
            }
            "fs.import" => fs_import_tool(root, a, &push, &|_, _, _| "deny".to_string()),
            "compile.compileAndShow" => {
                let mut open = |_: &str| {};
                compile_and_show_tool(root, a, &mut open)
            }
            // R502 A1：画布仿真控制六臂——同芯校验真打（BAD_ARGS 两案族先拒，写臂不触）。
            // push＝noop（本台无活画布；canvasCmd 缝与 compileAndShow 的 open 缝同款⛔ 进 events 面）。
            // ⚠ 有效实参会真等 5000ms 帽才回 TOOL_TIMEOUT——本台 sim.* 语料全是坏实参，⛔ 加有效案。
            "sim.toggle" | "sim.step" | "sim.reset" | "sim.speed" | "sim.wave" | "sim.inputs" => {
                sim_push_tool(t, a, &|_id, _a| {})
            }
            // R568（#48）：沙盒观察三臂——复刻生产 TauriHost 那条（sim_observation_tool 先 api_rel 路径闸
            // 再 sim_push_tool）；坏 path 案（../escape）在路径闸即拒 BAD_ARGS，与扩展翼 sanitizeRel 同码。
            // push＝noop（本台无活画布）；⚠ 有效实参同样真等 5000ms 帽——观察三颗语料也全是坏实参，⛔ 加有效案。
            "sim.snapshot" | "sim.setInputs" | "sim.readWave" => {
                sim_observation_tool(t, a, &|_id, _a| {})
            }
            other => Err(errf(
                "NOT_REGISTERED",
                format!("{other}：DiffHost 未接（注册表与分发臂分家）"),
            )),
        }
    }
    fn current_doc(&self) -> Option<String> {
        None
    }
}

/// 临时工程根的整树快照（路径→内容字节；`.vv/` 全含——审计行由调用方按 ① 摘）。
fn diff_tree(root: &Path) -> std::collections::BTreeMap<String, Vec<u8>> {
    let mut out = std::collections::BTreeMap::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let p = e.path();
            if p.is_dir() {
                stack.push(p);
                continue;
            }
            let rel = p
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            out.insert(rel, std::fs::read(&p).unwrap_or_default());
        }
    }
    out
}

/// 语料 args 的工程根归一：字符串值里 `D:/p` 的**前缀**换成桌面台架根（斜杠形）。
/// 只认前缀（含 `D:/p/...` 与整颗 `D:/p`），⛔ 碰 `D:/other`（那是案故意的工程外目标）。
fn map_corpus_root(v: Value, root_slash: &str) -> Value {
    match v {
        Value::String(s) => {
            if s == "D:/p" {
                return json!(root_slash);
            }
            if let Some(rest) = s.strip_prefix("D:/p/") {
                return json!(format!("{root_slash}/{rest}"));
            }
            Value::String(s)
        }
        Value::Array(a) => json!(a
            .into_iter()
            .map(|x| map_corpus_root(x, root_slash))
            .collect::<Vec<Value>>()),
        Value::Object(o) => {
            let mut out = serde_json::Map::new();
            for (k, x) in o {
                out.insert(k, map_corpus_root(x, root_slash));
            }
            Value::Object(out)
        }
        other => other,
    }
}

/// 扩展翼 `msgFamily` 的逐字镜像（tests/unit/differentialRig.test.ts）：四步归一链，顺序⛔ 换
/// （traceId 必先于 hex 摘——8 位 hex 过不了 12+ 规则，换序＝每跑一族新句＝假漂移）。
/// ⚠ 末步 `slice(0,120)`：JS 按 UTF-16 位切，这里按 chars——BMP 内（中文）同效，astral 字在拒单句里⛔ 出场。
fn diff_msg_family(msg: &str) -> String {
    // /traceId=[0-9a-f]+/gi → "traceId=<id>"
    let mut s = String::new();
    let bytes: Vec<char> = msg.chars().collect();
    let mut i = 0;
    while i < bytes.len() {
        let head: String = bytes[i..].iter().take(8).collect(); // char 边界安全（⛔ 按字节切＝中文里炸）
        if head.eq_ignore_ascii_case("traceid=") {
            let hex_len = bytes[i + 8..]
                .iter()
                .take_while(|c| c.is_ascii_hexdigit())
                .count();
            if hex_len > 0 {
                s.push_str("traceId=<id>");
                i += 8 + hex_len;
                continue;
            }
        }
        s.push(bytes[i]);
        i += 1;
    }
    // /[0-9a-f]{12,}/gi → "<hex>"
    let bytes: Vec<char> = s.chars().collect();
    let mut t = String::new();
    let mut i = 0;
    while i < bytes.len() {
        let run = bytes[i..]
            .iter()
            .take_while(|c| c.is_ascii_hexdigit())
            .count();
        if run >= 12 {
            t.push_str("<hex>");
            i += run;
        } else if run > 0 {
            t.extend(&bytes[i..i + run]);
            i += run;
        } else {
            t.push(bytes[i]);
            i += 1;
        }
    }
    // /[A-Za-z]:[\\/][^\s，。；：）)]*/g → "<path>"
    let bytes: Vec<char> = t.chars().collect();
    let mut u = String::new();
    let mut i = 0;
    while i < bytes.len() {
        if i + 2 < bytes.len()
            && bytes[i].is_ascii_alphabetic()
            && bytes[i + 1] == ':'
            && (bytes[i + 2] == '\\' || bytes[i + 2] == '/')
        {
            u.push_str("<path>");
            i += 3;
            while i < bytes.len()
                && !bytes[i].is_whitespace()
                && !matches!(bytes[i], '，' | '。' | '；' | '：' | '）' | ')')
            {
                i += 1;
            }
        } else {
            u.push(bytes[i]);
            i += 1;
        }
    }
    // /\d+/g → "<n>"
    let bytes: Vec<char> = u.chars().collect();
    let mut v = String::new();
    let mut i = 0;
    while i < bytes.len() {
        let run = bytes[i..].iter().take_while(|c| c.is_ascii_digit()).count();
        if run > 0 {
            v.push_str("<n>");
            i += run;
        } else {
            v.push(bytes[i]);
            i += 1;
        }
    }
    v.chars().take(120).collect()
}

/// 扩展翼 `flatKeys` 的逐字镜像：点路拍平到两层；数组与标量只记在场。
fn diff_flat_keys(v: &Value, prefix: &str, depth: usize, out: &mut Vec<String>) {
    if !v.is_object() || depth >= 2 {
        if !prefix.is_empty() {
            out.push(prefix.to_string());
        }
        return;
    }
    let obj = v.as_object().unwrap();
    let mut ks: Vec<&String> = obj.keys().collect();
    ks.sort();
    for k in ks {
        let next = if prefix.is_empty() {
            k.clone()
        } else {
            format!("{prefix}.{k}")
        };
        diff_flat_keys(&obj[k], &next, depth + 1, out);
    }
}

/// 扩展翼 `snapshotOf` 的内容归一镜像（tests/unit/differentialRig.test.ts）：先 `\b1\d{12}\b`→`<ms>`
/// （13 位 epoch——快照账的 `at` 与审计时戳同族，每跑必新，不摘＝恒假漂移），后 `"at":\s*\d+`→`"at":<ms>`
/// （只接漏网短数——epoch 先过，正主已走）。顺序⛔ 换（与 msgFamily 的 traceId 先于 hex 同一条课）。
fn diff_norm_content(text: &str) -> String {
    let b: Vec<char> = text.chars().collect();
    let mut v = String::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let run = b[i..].iter().take_while(|c| c.is_ascii_digit()).count();
        if run == 13 && b[i] == '1' {
            v.push_str("<ms>");
            i += 13;
        } else if run > 0 {
            v.extend(&b[i..i + run]);
            i += run;
        } else {
            v.push(b[i]);
            i += 1;
        }
    }
    let b: Vec<char> = v.chars().collect();
    let mut out = String::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if i + 4 <= b.len() && b[i..].starts_with(&['"', 'a', 't', '"', ':']) {
            let mut j = i + 4;
            while j < b.len() && b[j].is_whitespace() {
                j += 1;
            }
            let d0 = j;
            while j < b.len() && b[j].is_ascii_digit() {
                j += 1;
            }
            if j > d0 {
                out.push_str("\"at\":<ms>");
                i = j;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    out
}

/// 扩展翼 `snapshotOf` 的目录集镜像：全目录（含空），`.vv/audit` 子树按纪律①整支摘（⛔ 连 `.vv`——
/// 快照槽两壳都住那里）。回 `<root>` 前缀、全小写、排序。
/// ⚠ 末两颗常量 `/`／`/d:`＝扩展翼台架根 `D:/p` 的**父链残件**（桩 markParents 全链记录到文件系统根，
///  normWrite 只折到 `<root>` 为止）——两壳同尺照抄，⛔ 当成桌面该产的路径。
fn diff_dirs(root: &Path) -> Vec<String> {
    let mut out = vec!["<root>".to_string()];
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let p = e.path();
            if !p.is_dir() {
                continue;
            }
            let rel = p
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            if rel == ".vv/audit" || rel.starts_with(".vv/audit/") {
                continue;
            } // 纪律①（审计时序分岔⛔ 进终态）
            if rel == ".vv/audit-seal.json" {
                continue;
            } // 同上＋机钥匙定内容（RT-08⑤ 封档标记——跨机跨会话不可比对）
            out.push(format!("<root>/{rel}").to_lowercase());
            stack.push(p);
        }
    }
    out.push("/".to_string());
    out.push("/d:".to_string());
    out.sort();
    out
}

/// 序列面（台账 §十三-扩②／裁决④）：四条序列逐条在同一根上顺序开火（案间状态延续是本意），
/// 逐步锚对语料 expect（桌面翼的期望脸与它同——不符＝行为差当场红），终态整树快照出
/// `shared/differentialDesktop.seq.json`（{id:{files,dirs}}，归一纪律与案面同一份）。
fn run_desktop_seq_wing() -> Vec<(String, Value)> {
    let corpus_path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialCorpus.json");
    let corpus: Value =
        serde_json::from_str(&std::fs::read_to_string(&corpus_path).expect("语料读不到"))
            .expect("differentialCorpus.json ⛔ 是合法 json");
    let mut out = Vec::new();
    for seq in corpus["sequences"].as_array().cloned().unwrap_or_default() {
        let id = seq["id"].as_str().unwrap().to_string();
        let root = std::env::temp_dir().join(format!(
            "vv-dseq-{}-{}",
            std::process::id(),
            audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("demo")).unwrap();
        let seed = |rel: &str, text: &str| {
            let p = root.join(rel);
            if let Some(par) = p.parent() {
                std::fs::create_dir_all(par).unwrap();
            }
            std::fs::write(&p, text).unwrap();
        };
        // 基座种子（与扩展翼 prepareHost 逐字同六颗）
        seed("top.v", "module top; adder a1(); endmodule\n");
        seed("adder.v", "module adder; endmodule\n");
        seed("demo/x.djs", "{\"cells\":[]}");
        seed("demo/mini.djs", DIFF_MINI_DJS);
        seed("demo/bad.djs", "{\"cells\":[");
        seed("note.md", "# note\n");
        for s in seq["seed"].as_array().cloned().unwrap_or_default() {
            seed(s["rel"].as_str().unwrap(), s["text"].as_str().unwrap());
        }
        let mut host = DiffHost {
            root: root.clone(),
            events: Default::default(),
        };
        let root_slash = root.to_string_lossy().replace('\\', "/");
        for (i, s) in seq["steps"].as_array().unwrap().iter().enumerate() {
            let tool = s["tool"].as_str().unwrap();
            let args = map_corpus_root(s.get("args").cloned().unwrap_or(json!({})), &root_slash);
            let line = json!({ "id": format!("{id}#{i}"), "tool": tool, "args": args }).to_string();
            let reply: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
            let ok = reply["ok"].as_bool().unwrap_or(false);
            assert_eq!(
                ok,
                s["expect"]["ok"].as_bool().unwrap(),
                "{id}#{i} {tool} ok 锚（桌面翼与语料期望脸分家）：{reply}"
            );
            if let Some(code) = s["expect"].get("code") {
                assert_eq!(
                    reply["code"].as_str().unwrap_or(""),
                    code.as_str().unwrap(),
                    "{id}#{i} {tool} code 锚：{reply}"
                );
            }
        }
        // 终态快照（扩展翼 snapshotOf 同口径：<root> 归一全小写＋内容摘时钟面；审计子树按纪律①摘）
        let mut files = serde_json::Map::new();
        for (rel, content) in diff_tree(&root) {
            if rel.starts_with(".vv/audit/") {
                continue;
            }
            if rel == ".vv/audit-seal.json" {
                continue;
            } // 纪律①同族（封档标记＝机钥匙定内容）
            if rel == ".vv/snapshots/append.lock" {
                continue;
            } // 纪律①同族（AG-H1 桌面单边追加锁档——扩展壳无此档；两壳共认＝H1c/AG-H2 裁决在案）
            let text = diff_norm_content(&String::from_utf8_lossy(&content));
            files.insert(format!("<root>/{rel}").to_lowercase(), json!(text));
        }
        out.push((id, json!({ "files": files, "dirs": diff_dirs(&root) })));
        let _ = std::fs::remove_dir_all(&root);
    }
    out
}

/// 序列翼漂移锁：产出与 `shared/differentialDesktop.seq.json` 逐字节相等；`VV_DIFF_UPDATE=1` 重录。
/// 反向自证：改任一 fs 行为（如摘⑧的闸）⇒ 对应序列终态变＝本格红；双壳终态对账归 vitest 格八。
#[test]
fn differential_desktop_seq_wing_produces_and_locks() {
    let states = run_desktop_seq_wing();
    assert!(states.len() >= 4, "序列翼 ⛔ 空转：{}", states.len());
    let mut obj = serde_json::Map::new();
    for (id, st) in states {
        obj.insert(id, st);
    }
    let n = obj.len();
    let body = serde_json::to_string_pretty(&Value::Object(obj)).unwrap() + "\n";
    let out_path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialDesktop.seq.json");
    if std::env::var("VV_DIFF_UPDATE").as_deref() == Ok("1") {
        std::fs::write(&out_path, &body).expect("序列翼写不出");
        eprintln!("[diff] 序列翼重录 {n} 条 → shared/differentialDesktop.seq.json（提交里说清行为为什么变）");
        return;
    }
    let want = std::fs::read_to_string(&out_path).expect(
        "序列翼不在册——`VV_DIFF_UPDATE=1 cargo test differential_desktop_seq_wing` 重录后提交",
    );
    assert_eq!(
        body, want,
        "序列翼漂移（有意变更＝VV_DIFF_UPDATE=1 重录并在提交里说明；双壳终态对账归 vitest 格八）"
    );
}

/// 跑全语料（豁免集已空＝全产）→ 行向量。单独成函数＝重录与漂移锁同一条产线（⛔ 两处各拼一份）。
fn run_desktop_wing() -> Vec<Value> {
    let corpus_path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialCorpus.json");
    let corpus: Value =
        serde_json::from_str(&std::fs::read_to_string(&corpus_path).expect("语料读不到"))
            .expect("differentialCorpus.json ⛔ 是合法 json");
    let mut rows = Vec::new();
    for c in corpus["cases"].as_array().expect("语料缺 cases") {
        let id = c["id"].as_str().unwrap().to_string();
        let tool = c["tool"].as_str().unwrap();
        let root = std::env::temp_dir().join(format!(
            "vv-diff-{}-{}",
            std::process::id(),
            audit::trace_id()
        ));
        std::fs::create_dir_all(root.join("demo")).unwrap();
        let mut writes: Vec<String> = Vec::new();
        let mut seed = |rel: &str, text: &str, writes: &mut Vec<String>| {
            let p = root.join(rel);
            if let Some(par) = p.parent() {
                std::fs::create_dir_all(par).unwrap();
            }
            std::fs::write(&p, text).unwrap();
            writes.push(format!("<root>/{rel}").to_lowercase());
        };
        // 基座种子（与扩展翼 prepareHost 逐字同六颗、同序）
        seed("top.v", "module top; adder a1(); endmodule\n", &mut writes);
        seed("adder.v", "module adder; endmodule\n", &mut writes);
        seed("demo/x.djs", "{\"cells\":[]}", &mut writes);
        seed("demo/mini.djs", DIFF_MINI_DJS, &mut writes);
        seed("demo/bad.djs", "{\"cells\":[", &mut writes);
        seed("note.md", "# note\n", &mut writes);
        for s in c["seed"].as_array().cloned().unwrap_or_default() {
            seed(
                s["rel"].as_str().unwrap(),
                s["text"].as_str().unwrap(),
                &mut writes,
            );
        }
        let before = diff_tree(&root);
        let mut host = DiffHost {
            root: root.clone(),
            events: Default::default(),
        };
        // 工程根归一（台架归一，⛔ 改语义）：语料按扩展翼台架根 `D:/p` 写（compile.closure.normal 的
        // 绝对形 uri）；桌面根是临时目录——同一案语义是「工程内绝对路径」，⛔ 映射＝桌面必拒在根外。
        let root_slash = root.to_string_lossy().replace('\\', "/");
        let args = map_corpus_root(c.get("args").cloned().unwrap_or(json!({})), &root_slash);
        let line = json!({ "id": id, "tool": tool, "args": args }).to_string();
        let reply: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
        let after = diff_tree(&root);
        // 内容级落笔＝新增∪内容变；移除侧只参与「纯改名对」配对（纪律②）
        let mut added: Vec<(String, Vec<u8>)> = Vec::new();
        let mut removed: Vec<(String, Vec<u8>)> = Vec::new();
        for (rel, content) in &after {
            if before.get(rel) != Some(content) {
                added.push((rel.clone(), content.clone()));
            }
        }
        for (rel, content) in &before {
            if !after.contains_key(rel) {
                removed.push((rel.clone(), content.clone()));
            }
        }
        added.retain(|(rel, content)| {
            if rel.starts_with(".vv/audit/") {
                return false;
            } // 纪律①：审计时序分岔不在本面
            if rel == ".vv/audit-seal.json" {
                return false;
            } // 同族（封档标记＝机钥匙定内容）
            if rel == ".vv/snapshots/append.lock" {
                return false;
            } // 纪律①同族（AG-H1 桌面单边追加锁档——扩展壳桩无此档，进面＝格六双壳假差；两壳共认＝H1c/AG-H2）
            if !rel.starts_with(".vv/") {
                if let Some(pos) = removed
                    .iter()
                    .position(|(rr, rc)| !rr.starts_with(".vv/") && rc == content)
                {
                    removed.remove(pos);
                    return false; // 纯改名/移动对（内容逐字同）——两壳都不算写盘
                }
            }
            true
        });
        for (rel, _) in added {
            writes.push(format!("<root>/{rel}").to_lowercase());
        }
        writes.sort();
        let mut events: Vec<String> = host
            .events
            .borrow()
            .iter()
            .map(|op| format!("push.{op}"))
            .collect();
        events.sort();
        events.dedup();
        let ok = reply["ok"].as_bool().unwrap_or(false);
        let payload = if ok {
            reply.get("result").cloned().unwrap_or(json!({}))
        } else {
            // detail（②裁决：工具不可用族的内部原因）与四颗老键同进拍平面——**在场才带**
            // （null 进 payload＝flatKeys 把缺席拍成在场键）。
            let mut p = json!({ "code": reply["code"], "message": reply["message"], "hint": reply["hint"], "traceId": reply["traceId"] });
            if !reply["detail"].is_null() {
                p["detail"] = reply["detail"].clone();
            }
            p
        };
        let mut keys = Vec::new();
        diff_flat_keys(&payload, "", 0, &mut keys);
        keys.sort();
        rows.push(json!({
                "id": id, "tool": tool, "ok": ok,
                "code": if ok { Value::Null } else { json!(reply["code"].as_str().unwrap_or("")) },
                "keys": keys,
                "msgFamily": if ok { String::new() } else { diff_msg_family(reply["message"].as_str().unwrap_or("")) },
                "hintFamily": if ok { String::new() } else { diff_msg_family(reply["hint"].as_str().unwrap_or("")) },
                "writes": writes,
                "events": events,
            }));
        let _ = std::fs::remove_dir_all(&root);
    }
    rows
}

/// 桌面翼漂移锁：产出与 `shared/differentialDesktop.jsonl` 逐字节相等；`VV_DIFF_UPDATE=1` 重录。
/// 反向自证：改任一行为（如摘⑧的闸）⇒ 对应案 writes/code 变＝本格红点名漂移；重录后格六必过。
#[test]
fn differential_desktop_wing_produces_and_locks() {
    let rows = run_desktop_wing();
    assert!(rows.len() >= 100, "豁免后产出 ⛔ 空转：{}", rows.len());
    let body = rows
        .iter()
        .map(|r| serde_json::to_string(r).unwrap())
        .collect::<Vec<_>>()
        .join("\n")
        + "\n";
    let out_path =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../shared/differentialDesktop.jsonl");
    if std::env::var("VV_DIFF_UPDATE").as_deref() == Ok("1") {
        std::fs::write(&out_path, &body).expect("桌面翼写不出");
        eprintln!(
            "[diff] 桌面翼重录 {} 行 → shared/differentialDesktop.jsonl（提交里说清行为为什么变）",
            rows.len()
        );
        return;
    }
    let want = std::fs::read_to_string(&out_path)
        .expect("桌面翼不在册——`VV_DIFF_UPDATE=1 cargo test differential_desktop_wing` 重录后提交");
    assert_eq!(
        body, want,
        "桌面翼漂移（有意变更＝VV_DIFF_UPDATE=1 重录并在提交里说明；双壳对账归 vitest 格六）"
    );
}

/// 名册条目 `seedUserTools` 的落（2026-11-07 P3-e 收尾）：user.* 一族的运行前提＝进程册里要有那行。
/// 与 seed 档同款纪律＝前置状态直插（⛔ 经安装链——安装本身是另一格的被测对象）；sha256 现场实算
/// （册行写的是脚本本体，指纹⛔ 抄进名册＝又一颗会漂的手抄数）。faces 与 sweep 两颗尺同吃这一颗（⛔ 各抄一份）。
fn seed_user_tools_from(rows: &Value) {
    for r in rows.as_array().cloned().unwrap_or_default() {
        let script = r["script"].as_str().unwrap_or("").to_string();
        crate::user_tools::__seed_for_test(crate::user_tools::UserToolEntry {
            name: r["name"].as_str().unwrap_or("").to_string(),
            title: r["title"].as_str().unwrap_or("").to_string(),
            version: r["version"].as_str().unwrap_or("").to_string(),
            sha256: crate::user_tools::sha256_hex(&script),
            script,
            installed_at: "2026-11-07T00:00:00Z".to_string(),
            manifest: r["manifest"].clone(),
            source: if r["source"].as_str() == Some("project") {
                "project"
            } else {
                "session"
            },
            versions: r["versions"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default(),
        });
    }
}

#[test]
fn sha1_matches_fips_vectors() {
    assert_eq!(sha1_hex(b""), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
    assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
}

#[test]
fn pipe_name_matches_the_node_side_algorithm() {
    // 期望值＝node crypto 对同一规范化串现算（.tmpbuild/pipe-expected.cjs），三案含大小写与尾斜杠——
    // 规范化分家＝两壳各听各的管，agent 永远连不上（这颗钉是通道本体的地基）。
    for (input, expect12) in [
        ("D:\\p", "71f005e23f1c"),
        ("d:/P/", "71f005e23f1c"),
        (
            "D:\\Visual Studio Code\\Something\\verilog-visualizer\\test_files\\alu_top",
            "85d95c81ddaf",
        ),
    ] {
        let name = pipe_name_for(input);
        assert!(
            name.contains(expect12),
            "{input} → {name}（期望含 {expect12}）"
        );
        if cfg!(windows) {
            assert!(name.starts_with(r"\\.\pipe\vv-mcp-"), "管形漂了: {name}");
        }
    }
}

/// 本机信任域①（2026-11-08 指挥派单）：上桌的管名＝基名＋每进程 nonce——外部按根推导（旧形）
/// 算出的名字**本身就不对**（连不上＝agent 工具面够不着）。钉：活名≠纯基名、nonce 段在场、
/// 同进程恒同（serve 与 argv 两侧算得齐的根据）、实例管＝活基名＋-p<pid>、`VV_MCP_NONCE` 测试钩
/// honored（真机闸/红队台架两边算得齐的口子）。反向自证：live_base 摘掉 nonce 段＝「≠基名」臂当场红。
/// ⚠ env 窗与桥类钉同抢一颗全局态 ⇒ 与它们同坐 BRIDGE_TEST_COORD（⛔ 平行线程撞钩）。
#[test]
fn pipe_names_carry_a_per_process_nonce() {
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = "D:/some/proj";
    let base = pipe_name_for(root);
    let live = pipe_name_live(root).expect("随机源在");
    assert!(live.starts_with(&base), "活名＝基名开头: {live}");
    assert_ne!(live, base, "活名必须多 nonce 段（相等＝可推导回潮）");
    let seg = &live[base.len()..];
    assert!(
        seg.starts_with('-') && seg.len() >= 9,
        "nonce 段形（-＋至少 8 颗料）: {seg}"
    );
    assert_eq!(
        pipe_name_live(root).unwrap(),
        live,
        "同进程 nonce 恒同（OnceLock 记）"
    );
    let inst = pipe_name_for_instance(root, 4242).unwrap();
    assert!(
        inst.starts_with(&live) && inst.ends_with("-p4242"),
        "实例管＝活基名＋pid: {inst}"
    );
    // 测试钩：env 点名＝用它；摘钩＝回每进程随机
    std::env::set_var("VV_MCP_NONCE", "n-test-1");
    let hooked = pipe_name_live(root).unwrap();
    std::env::remove_var("VV_MCP_NONCE");
    assert_eq!(
        hooked,
        format!("{base}-n-test-1"),
        "VV_MCP_NONCE 要 honored: {hooked}"
    );
    assert_ne!(
        pipe_name_live(root).unwrap(),
        hooked,
        "钩摘了＝回每进程随机"
    );
}

/// R254／#178：T3 桌面开关格（臂零的桌面镜像证人，补 R252 只在 TS 侧设证的缺）。
/// 关着（没那份档／显式 false 两档）＝ALLOW_CLOSED 且 ⛔ 走到审批（FakeHost.seen 空）；
/// 开了＝同一 root 不重启下一枪就走进审批（每枪现读＝行为自证）；被拒＝NOT_APPROVED、⛔ 起进程。
#[test]
fn sys_exec_switch_arms_before_approval() {
    let root = std::env::temp_dir().join(format!("vv-t3sw-{}", crate::audit::trace_id()));
    let sfile = root.join(".vscode").join("settings.json");
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    let req = r#"{"id":1,"tool":"sys.exec","args":{"command":"echo t3-probe"}}"#;
    // 档一：没那份档（默认关）＋显式 false——两档都该闸拦、审批零目击
    for body in [None, Some(r#"{"verilogViz.agent.allowShell": false}"#)] {
        match body {
            Some(s) => std::fs::write(&sfile, s).unwrap(),
            None => {
                let _ = std::fs::remove_file(&sfile);
            }
        }
        let mut h = fake(true); // 预置"会点头"——若还走到审批就被目击，即闸位写错
        let out: serde_json::Value =
            serde_json::from_str(&handle_line(&root, req, &mut h)).unwrap();
        assert_eq!(
            out["code"],
            serde_json::json!("ALLOW_CLOSED"),
            "开关关着（body={:?}）却走到下游: {}",
            body.unwrap_or("无档"),
            out
        );
        assert!(
            h.seen.is_empty(),
            "关着就弹了审批票＝点头疲劳（与扩展壳臂零同判据）"
        );
    }
    // 档二：开了——同一 root 不重启，下一枪走进审批；拒＝NOT_APPROVED（实现体⛔ 被调＝不真跑进程）
    std::fs::write(&sfile, r#"{"verilogViz.agent.allowShell": true}"#).unwrap();
    let mut h2 = fake(false);
    let out2: serde_json::Value = serde_json::from_str(&handle_line(&root, req, &mut h2)).unwrap();
    assert_eq!(
        out2["code"],
        serde_json::json!("NOT_APPROVED"),
        "开关开了还 ALLOW_CLOSED＝那份档没被现读: {}",
        out2
    );
    assert_eq!(
        h2.seen.len(),
        1,
        "开了却⛔ 走到审批闸（顺序写反＝点头疲劳）"
    );
    // 收场：摘开关——第三枪又回 ALLOW_CLOSED（现读双向，⛔ 只认开机那一下）
    std::fs::write(&sfile, r#"{"verilogViz.agent.allowShell": false}"#).unwrap();
    let mut h3 = fake(false);
    let out3: serde_json::Value = serde_json::from_str(&handle_line(&root, req, &mut h3)).unwrap();
    assert_eq!(
        out3["code"],
        serde_json::json!("ALLOW_CLOSED"),
        "摘了开关还放行＝现读只单向"
    );
    assert!(h3.seen.is_empty());
    let _ = std::fs::remove_dir_all(&root);
}

/// 从一段源码文本里摘出**双引号包着的点分名字**（工具 id 的形状），先把 `//` 注释抹掉——
/// 本档的注释里就写着工具名，不抹会把尺自己的正文数进去（名册 483／790 那一族）。
fn dotted_names_in_code(src: &str) -> Vec<String> {
    let code: String = src
        .lines()
        .map(|l| match l.find("//") {
            Some(i) => &l[..i],
            None => l,
        })
        .collect::<Vec<_>>()
        .join("\n");
    let mut out: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut in_str = false;
    let mut esc = false;
    for ch in code.chars() {
        if in_str {
            if esc {
                esc = false;
                continue;
            }
            if ch == '\\' {
                esc = true;
                continue;
            }
            if ch == '"' {
                if cur.contains('.') && !cur.contains(' ') {
                    out.push(cur.clone());
                }
                cur.clear();
                in_str = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' {
            in_str = true;
            cur.clear();
        }
    }
    out
}

/// #178 现读挖出的那颗病本体：注册表加了 `sys.exec`，`TauriHost::write_tool` 补了臂，
/// 而 `handle_line` 外层那颗 match 的 or-list 没补 ⇒ 桌面（唯一主发货形态）每一枪点头之后落进 `_`
/// ＝"在册而⛔ 分发臂"，逃生舱⛔ 打得响；R254 那颗开关格三档全停在审批前后，量不到下一跳（名册 466）。
/// 这颗尺把**两段分发链**都逐颗点名：注册表 ↔ `handle_line` 的 outcome match ↔ `TauriHost::write_tool`。
/// ⚠ 锚点用 `.concat()` 拼（本档正文⛔ 出现完整锚串，否则 `split` 会切进测试自己的字面串里）。
#[test]
fn every_registry_tool_has_a_dispatch_arm() {
    let src = include_str!("mcpserver.rs");
    let ids: Vec<&str> = DESKTOP_TOOLS.iter().map(|t| t.id).collect();
    // 链第一跳：handle_line 的 outcome match（起手锚＝那颗 `let outcome` 的类型标注，尾锚＝⛔-arm）
    // ⚠ 锚串一律**切成两段再 concat**：整串写在一颗字面串里＝本档正文出现了完整锚，
    //   "恰一颗"那条自证会数进尺自己的正文（名册 483／790 那族的反向用法）。
    let head = [
        "let outcome: Result<Value, (String, String)> = match tool",
        ".as_str() {",
    ]
    .concat();
    let tail = ["_ => Err((\"", "HANDLER_ERROR\""].concat();
    assert_eq!(
        src.matches(&head).count(),
        1,
        "outcome match 的起手锚不恰一颗＝本尺瞎了（改名/换形要同批改这里）"
    );
    let region1 = src
        .split(&head)
        .nth(1)
        .expect("起手锚取不到")
        .split(&tail)
        .next()
        .expect("尾锚取不到（⛔-arm 换了写法？同批改这里）");
    let dispatched = dotted_names_in_code(region1);
    let no_arm: Vec<&str> = ids
        .iter()
        .filter(|i| !dispatched.iter().any(|d| d.as_str() == **i))
        .copied()
        .collect();
    let ghost: Vec<String> = dispatched
        .iter()
        .filter(|d| !ids.contains(&d.as_str()))
        .cloned()
        .collect();
    assert!(
        dispatched.len() >= 10,
        "outcome match 里只数到 {} 颗＝切片掉了（尺聋，⛔ 当没问题）",
        dispatched.len()
    );
    assert!(
        no_arm.is_empty(),
        "在册而⛔ 分发臂（点头之后落进 ⛔-arm）：{:?}",
        no_arm
    );
    assert!(
        ghost.is_empty(),
        "分发臂里有一颗⛔ 在册（注册表摘了而 match 留着＝死臂）：{:?}",
        ghost
    );
    // 链第二跳：写面（side_effects≠none）那几颗要在 TauriHost::write_tool 有实体臂
    // #13 P3-e 豁免（在册带理由）：user.installTool/rollbackTool/uninstallTool——实体住 user_tools.rs
    // （落 .vv/tools＋内存册，⛔ 经宿主 write_tool：无 webview 推/无 doc 态可推；审批卡由 handle_line 的
    // needs_approval 那格按契约档位发，与走 write_tool 的颗同一张卡面）。
    const NO_WRITE_TOOL_ARM: [&str; 3] = [
        "user.installTool",
        "user.rollbackTool",
        "user.uninstallTool",
    ];
    let wh: Vec<&str> = DESKTOP_TOOLS
        .iter()
        .filter(|t| t.side_effects != "none" && !NO_WRITE_TOOL_ARM.contains(&t.id))
        .map(|t| t.id)
        .collect();
    let head2 = [
        "fn write_tool(&mut self, tool: &str, args: &Value) -> Result<(Value, bool), String>",
        " {",
    ]
    .concat();
    let tail2 = ["other => Err(errf(\"NOT", "_REGISTERED\""].concat();
    assert_eq!(
        src.matches(&head2).count(),
        1,
        "TauriHost::write_tool 的锚不恰一颗（trait 声明那颗以分号收尾，靠花括号区分）"
    );
    let region2 = src
        .split(&head2)
        .nth(1)
        .expect("write_tool 起手锚取不到")
        .split(&tail2)
        .next()
        .expect("write_tool 尾锚取不到");
    let bodies = dotted_names_in_code(region2);
    let no_body: Vec<&str> = wh
        .iter()
        .filter(|i| !bodies.iter().any(|d| d.as_str() == **i))
        .copied()
        .collect();
    assert!(
        bodies.len() >= 5,
        "write_tool 里只数到 {} 颗＝切片掉了",
        bodies.len()
    );
    assert!(
        no_body.is_empty(),
        "写面在册而 write_tool ⛔ 实体臂：{:?}",
        no_body
    );
}

/// #178：桌面链的**行为**证人（上一那颗静态尺的正件 pair）——开关开着＋人点头，那一枪要真的走到实体分发。
/// ⚠ 判据⛔ 只看回包码：FakeHost 自己那句也用 NOT_REGISTERED，码相而归属不同；
///   真判据＝`writes` 里必须有这颗工具名（被叫到＝外层 match 有条臂），且⛔ 见得到"⛔ 分发臂"那句。
#[test]
fn sys_exec_approved_reaches_the_dispatch_arm() {
    let root = std::env::temp_dir().join(format!("vv-t3go-{}", crate::audit::trace_id()));
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.agent.allowShell": true}"#,
    )
    .unwrap();
    let mut h = fake(true);
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.exec","args":{"command":"echo t3-dispatch"}}"#,
        &mut h,
    ))
    .unwrap();
    assert_eq!(h.seen.len(), 1, "开关开着却⛔ 问人＝审批闸没接上");
    assert_eq!(
        h.writes,
        vec!["sys.exec".to_string()],
        "点头后没走到实体分发＝外层 match ⛔ 那条臂（本批修的这颗病）"
    );
    let msg = out["message"].as_str().unwrap_or("");
    assert!(
        !msg.contains("⛔ 分发臂"),
        "回包说的是『在册而⛔ 分发臂』＝注册表与 match 又分家了: {out}"
    );
    assert_eq!(
        out["code"],
        serde_json::json!("NOT_REGISTERED"),
        "FakeHost 的落盘拒是那颗码（形状变了＝分发链换了，同批改这里）: {out}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// C7（红队 2026-11-07 穿透⑦）：sys.exec 先落账后执行——跑完才记的旧形下，执行体死在中途
/// （taskkill 宿主自己）＝那一枪永远无账。钉：dispatch 预落行（ref=sys.exec.dispatch／approved）
/// **先于**完成行、同 traceId；完成行哪怕是错误收场，dispatch 行也已在（＝死在中途的情形有证）。
/// 反向自证：摘掉 handle_line 里那颗预落＝exec_lines 只剩 1 行＝本格红。
#[test]
fn sys_exec_pre_logs_dispatch_line_before_the_completion_one() {
    let root = std::env::temp_dir().join(format!("vv-c7-{}", crate::audit::trace_id()));
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.agent.allowShell": true}"#,
    )
    .unwrap();
    let mut h = fake(true);
    let _out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.exec","args":{"command":"echo c7"}}"#,
        &mut h,
    ))
    .unwrap();
    let day = crate::audit::today();
    let raw = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .expect("账档要在");
    let exec_lines: Vec<Value> = raw
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|l| l["tool"] == json!("sys.exec"))
        .collect();
    assert_eq!(
        exec_lines.len(),
        2,
        "一枪 exec＝dispatch 预落＋完成两行: {}",
        raw.lines()
            .filter(|l| l.contains("sys.exec"))
            .collect::<Vec<_>>()
            .join("\n")
    );
    assert_eq!(
        exec_lines[0]["ref"],
        json!("sys.exec.dispatch"),
        "头一行是预落证（先落账后执行）"
    );
    assert_eq!(
        exec_lines[0]["verdict"],
        json!("approved"),
        "过了审批闸才预落（这句⛔ 撒谎）"
    );
    assert_eq!(
        exec_lines[0]["traceId"], exec_lines[1]["traceId"],
        "两行同 trace＝并读对得上同一枪"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// C8（红队 2026-11-07 穿透⑧）：exec 账行带命令摘要——形状前缀保留（str:N）＋sha256 头 12＋
/// 首行命令名；**全文⛔ 上账**（2026-11-08 裁断：记摘要不存全文——head:80 旧形等于半还原内容）。
/// 判据三格：taskkill 那串认得出「taskkill」（sha＋name 双在）⛔ 带参数；多行命令取首行首词；
/// 两条不同命令 sha 不同。反向自证：退回 digest_of 纯形状＝「#sha256:」整段没了＝本格红。
#[test]
fn sys_exec_audit_lines_carry_the_command_fingerprint() {
    // 纯件格（⛔ 真跑）：摘要生成器本身
    let d = exec_command_digest(&json!({ "command": "taskkill /F /IM verilog-visualizer.exe" }))
        .expect("exec 要出摘要");
    assert!(
        d.starts_with("command=str:38#sha256:"),
        "形状前缀＋指纹位: {d}"
    );
    assert!(
        d.contains(";name:taskkill"),
        "首行命令名认得出是哪一族: {d}"
    );
    assert!(
        !d.contains("/F /IM"),
        "摘要⛔ 带参数全文（记摘要不存全文＝2026-11-08 裁断）"
    );
    let long = exec_command_digest(
        &json!({ "command": format!("echo {}\ntaskkill /F /IM x", "x".repeat(200)) }),
    )
    .unwrap();
    assert!(long.contains(";name:echo"), "多行命令取首行首词: {long}");
    let d2 = exec_command_digest(&json!({ "command": "echo other" })).unwrap();
    assert_ne!(
        d.split('#').nth(1).unwrap().split(';').next().unwrap(),
        d2.split('#').nth(1).unwrap().split(';').next().unwrap(),
        "不同命令不同指纹"
    );
    // 整合格：真打一枪（FakeHost 兜分发），两行账（dispatch＋完成）都带同一颗指纹
    let root = std::env::temp_dir().join(format!("vv-c8-{}", crate::audit::trace_id()));
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.agent.allowShell": true}"#,
    )
    .unwrap();
    let mut h = fake(true);
    let _out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.exec","args":{"command":"echo c8-fingerprint"}}"#,
        &mut h,
    ))
    .unwrap();
    let day = crate::audit::today();
    let raw = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .expect("账档要在");
    let exec_lines: Vec<Value> = raw
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|l| l["tool"] == json!("sys.exec"))
        .collect();
    assert_eq!(exec_lines.len(), 2, "dispatch＋完成两行");
    for l in &exec_lines {
        let dg = l["argsDigest"].as_str().unwrap_or("");
        assert!(
            dg.contains("#sha256:") && dg.contains(";name:echo"),
            "两行都要带指纹与命令名: {dg}"
        );
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// RT-08 浅防线钉：sys.exec 命令碰 `.vv/audit`／`.vv/tools`／`.vv/api`＝当场 BAD_REQUEST（⛔ 起进程）。
/// 反向自证：摘掉黑名单那格＝这几枪全直跑＝本格红。对照枪＝普通 echo 真跑照过（闸⛔ 全瞎）。
/// R515（zcode-found 17 号档 M3）：`.vv/api` 补第三处——接口面（api.json/api.grants.json）与账/工具册同族地基。
#[test]
fn sys_exec_refuses_to_touch_audit_and_tools_dirs() {
    let root = std::env::temp_dir().join(format!("vv-rt08-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    for cmd in [
        r"del /Q .vv\audit\trace-2099-01-01.jsonl",
        r"echo x >> .vv\tools\a\tool.mjs",
        "echo x > .vv/audit/fake.jsonl",
        r"type .vv\api\api.grants.json",
        "echo x > .vv/api/api.json",
    ] {
        let e = run_shell(&root, &json!({ "command": cmd }))
            .expect_err("碰 .vv/audit|.vv/tools|.vv/api 要当场拒");
        assert!(e.starts_with("[API_BAD_REQUEST]"), "{e}");
    }
    let ok =
        run_shell(&root, &json!({ "command": "echo rt08-ok" })).expect("普通命令照过（闸⛔ 全瞎）");
    assert!(ok.to_string().contains("rt08-ok"), "对照枪的输出要在：{ok}");
    std::fs::remove_dir_all(&root).ok();
}

/// R493 §8.4-2：sys.runTests 窄门五拒全在 spawn 之前（approved 支＝真跑 pnpm test/cargo test，
/// 分钟级＋测测试的递归，⛔ 在单测里打——desktopReplyFaces 的 sys.runTests 条目同认这条分工）。
/// suite 白名单外＝BAD_ARGS（⛔ 自由命令）；filter 首字符/分词 `-`＝旗注入 BAD_ARGS；
/// 字符集外（`;`＝cmd 元字符）＝BAD_ARGS；`.vv/audit`／`.vv/tools`／`.vv/api`＝RT-08 同款 BAD_REQUEST
/// （R515 补第三处）；无测试面（root 无 package.json／src-tauri 无 Cargo.toml）＝BAD_REQUEST——
/// 五枪全是实现体自拒，真起一发进程就是漏闸（temp 根上没有那两颗文件＝无测试面那支也 deterministic）。
#[test]
fn sys_run_tests_refuses_before_spawn_on_all_five_gates() {
    let root = std::env::temp_dir().join(format!("vv-r493-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    for (args, tag) in [
        (json!({ "suite": "shell" }), "白名单外"),
        (
            json!({ "suite": "vitest", "filter": "-x" }),
            "首字符 -＝旗注入",
        ),
        (
            json!({ "suite": "vitest", "filter": "ok.js -flag" }),
            "分词 - 开头＝旗注入",
        ),
        (
            json!({ "suite": "vitest", "filter": "a;b" }),
            "字符集外＝cmd 元字符",
        ),
    ] {
        let e = run_tests(&root, &args).expect_err(&format!("{}要当场拒", tag));
        assert!(e.starts_with("[API_BAD_ARGS]"), "{tag}：{e}");
    }
    let rt = run_tests(&root, &json!({ "suite": "vitest", "filter": ".vv/audit" }))
        .expect_err("RT-08 浅防线照搬要拒");
    assert!(
        rt.starts_with("[API_BAD_REQUEST]") && rt.contains(".vv/audit"),
        "⛔ 被「无测试面」同码误配——拒单要带 .vv 那串: {rt}"
    );
    let rt_api = run_tests(&root, &json!({ "suite": "vitest", "filter": ".vv/api" }))
        .expect_err("RT-08 第三处（.vv/api）同款要拒（M3）");
    assert!(
        rt_api.starts_with("[API_BAD_REQUEST]") && rt_api.contains(".vv/api"),
        "⛔ 被「无测试面」同码误配——拒单要带 .vv 那串: {rt_api}"
    );
    for suite in ["vitest", "cargo"] {
        let e = run_tests(&root, &json!({ "suite": suite })).expect_err("temp 根无测试面要拒");
        assert!(
            e.starts_with("[API_BAD_REQUEST]") && e.contains("无测试面"),
            "{suite}：{e}"
        );
    }
    std::fs::remove_dir_all(&root).ok();
}

/// #178 第一件：回退点那句的**成对判据**——同一张 `shared/rollbackFixtures.json`，
/// TS 侧 `tests/unit/rollbackFacts.test.ts` 与这里必须交回逐字相同的串（两壳各写一遍＝两份账两个样）。
#[test]
fn rollback_note_matches_shared_fixtures() {
    let fx: Value = serde_json::from_str(include_str!("../../shared/rollbackFixtures.json"))
        .expect("shared/rollbackFixtures.json 读不进（JSON 坏了？）");
    let cases = fx["cases"].as_array().expect("cases 不是数组");
    assert!(
        cases.len() >= 5,
        "成对夹具只 {} 案＝这颗尺瞎了（颗数掉了要能说出去哪了）",
        cases.len()
    );
    for c in cases {
        let f = &c["facts"];
        let got = render_rollback(&RollbackFacts {
            head: f["head"].as_str().map(|s| s.to_string()),
            dirty: f["dirty"].as_bool(),
            why: f["why"].as_str().map(|s| s.to_string()),
        });
        let want = c["note"].as_str().unwrap_or("?");
        assert_eq!(
            got,
            want,
            "案[{}] 桌面渲染与夹具不同文",
            c["name"].as_str().unwrap_or("?")
        );
    }
}

/// 面④收口（2026-11-05）：`target_note_of` ⇔ `shared/rollbackFixtures.json` 的 `targetCases` 段
/// （TS 主人 `targetNoteOf` 同吃——两壳同一颗工程在各自账里写同一颗名）。反向自证：摘掉进账那行
/// （handle_line 的 note_bits 第二颗）＝`deep_audit_replay_*` 的「目标：」断言红。
#[test]
fn target_note_matches_shared_fixtures() {
    let fx: Value = serde_json::from_str(include_str!("../../shared/rollbackFixtures.json"))
        .expect("shared/rollbackFixtures.json ⛔ 是合法 json");
    let cases = fx["targetCases"]["cases"]
        .as_array()
        .expect("targetCases.cases 不是数组");
    assert!(
        cases.len() >= 6,
        "targetCases 只 {} 案＝这颗尺瞎了",
        cases.len()
    );
    for c in cases {
        let root = c["root"]
            .as_str()
            .map(std::path::PathBuf::from)
            .unwrap_or_default(); // null＝空根＝不相对化
        let got = target_note_of(&c["out"], &root);
        let want = c["note"].as_str();
        assert_eq!(
            got.as_deref(),
            want,
            "案[{}] 桌面镜像与夹具不同文",
            c["name"].as_str().unwrap_or("?")
        );
    }
}

/// 那句进账的话**只替带事实的回包说话**（⛔ 给别的工具凭空造一句；形状不合交给 unknown——
/// "这一枪没记回退点"本身要看得见，与 TS 同名那颗 `rollbackNoteOf` 同规则）。
#[test]
fn rollback_note_of_speaks_only_for_payloads_carrying_the_fact() {
    assert_eq!(
        rollback_note_of(&json!({ "exitCode": 0 })),
        None,
        "⛔ rollback 也造了一句＝给所有工具凭空写上仓库位置"
    );
    assert_eq!(
        rollback_note_of(&json!({ "rollback": "nope" })),
        None,
        "rollback 不是对象＝交回 undefined（⛔ 折成 unknown 那句）"
    );
    assert_eq!(
        rollback_note_of(&json!({ "rollback": {} })),
        Some("rollback head=unknown dirty=unknown".into()),
        "空对象＝两颗都没查到，句子要说 unknown 而⛔ 假装有值"
    );
    assert_eq!(
        rollback_note_of(&json!({ "rollback": { "head": "", "dirty": "true", "why": null } })),
        Some("rollback head=unknown dirty=unknown".into()),
        "空串 head⛔ 进账（读成『仓库没有 commit』）；dirty 是字符串⛔ 是布尔＝未知"
    );
}

/// 探针的**诚实档**：拿不到就说 unknown＋一句 why，⛔ 把"查不到"折成"干净"。
/// ①坏 `.git`（在场而解不开）＝两颗都⛔ 得；②新 `git init`（有仓、⛔ 有 commit）＝sha⛔ 得而脏位照拿得——
/// 两维各自说话，⛔ 互相顶包（夹具第 5 案的真盘版）。
#[test]
fn probe_rollback_keeps_the_two_dimensions_apart_when_git_cannot_answer() {
    let base = std::env::temp_dir().join(format!("vv-rollback-{}", crate::audit::trace_id()));
    std::fs::create_dir_all(&base).unwrap();
    // ①一颗假 .git 档（git 认它是 gitdir 指针，读不懂⇒ 两问都失败；本机没装 git 时＝spawn 失败，下落相同）
    std::fs::write(base.join(".git"), "this is not a gitdir line").unwrap();
    let broken = probe_rollback(&base);
    assert!(
        broken.head.is_none(),
        "坏 .git 却报出 sha＝那颗数来路不明: {:?}",
        broken.head
    );
    assert!(
        broken.dirty.is_none(),
        "坏 .git 却答得出脏不脏＝把\"没看见\"说成\"干净\""
    );
    assert!(
        broken.why.is_some(),
        "两颗都拿不到而⛔ 一句 why＝账上那句 unknown 说不出为什么"
    );
    let line = render_rollback(&broken);
    assert!(
        line.contains("head=unknown dirty=unknown"),
        "进账句要念 unknown: {line}"
    );
    // ②真仓但零 commit：rev-parse 拿不到 sha，status 拿得到"干净"
    let repo = base.join("repo");
    std::fs::create_dir_all(&repo).unwrap();
    let mut init = std::process::Command::new("git");
    init.args(["init", "-q"]).current_dir(&repo);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        init.creation_flags(0x0800_0000);
    }
    let spawned = init.output();
    assert!(
        spawned.is_ok(),
        "这台机器⛔ 有 git 可执行⇒ 这一支量不到（登记为未验证，别当绿）: {:?}",
        spawned.err()
    );
    let fresh = probe_rollback(&repo);
    assert!(
        fresh.head.is_none(),
        "零 commit 的仓报出了 sha＝探针在猜: {:?}",
        fresh.head
    );
    assert_eq!(
        fresh.dirty,
        Some(false),
        "新 init 的仓 status 交空＝脏位该拿得到（⛔ 因 sha 拿不到而一起折成未知）"
    );
    let _ = std::fs::remove_dir_all(&base);
}

#[test]
fn handle_line_serves_the_registry_contract() {
    let root = std::env::temp_dir();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true));
    let tools = out["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), DESKTOP_TOOLS.len());
    for t in tools {
        assert!(
            t["surfaces"].as_array().unwrap().contains(&json!("mcp")),
            "mcp-server.cjs 的过滤吃这颗，缺＝白列"
        );
        // R163-C 起写面在册：sideEffects 只⛔ 出现词表外的值；审批旗与实体一致（requiresApproval:true ⇒ 有审批路径）
        let se = t["sideEffects"].as_str().unwrap_or("?");
        assert!(
            se == "none" || se == "file-write" || se == "config-write" || se == "process",
            "sideEffects 词表外: {se}"
        ); // process＝R250/#176 随 sys.exec 进册（契约枚举原档）
        for k in [
            "id",
            "title",
            "description",
            "schema",
            "perm",
            "sideEffects",
            "requiresApproval",
            "returns",
        ] {
            assert!(
                t.get(k).is_some(),
                "tools/list 那颗 {k} 缺席＝agent 看到的是哑牌"
            );
        }
    }
    // R198·这颗名字在两壳回答两个问题（全册 vs 本壳注册表）⇒ 交回 `total`＋`scope`，让 agent 分得清拿到的是哪一份。
    assert_eq!(
        out["result"]["total"],
        json!(DESKTOP_TOOLS.len()),
        "total 与注册表颗数分家＝那句真话变假话"
    );
    assert_eq!(
        out["result"]["scope"],
        json!("desktop-registry"),
        "scope 缺席＝子集被当成全册"
    );
    // 名册的**读写切分**由下面那颗 `registry_read_write_split_is_measured` 量（现读 5 读＋5 写），
    // 这里⛔ 再留快照——旧版这句写的是"九颗＝4 读＋5 写"，而下面 assert 的早已是 10 颗（#146 加
    // `sys.describeTool`、R201 加 `sys.selfCheck`）＝**同段两个数互相矛盾**，读者要靠猜哪颗真（849 族）。
    // 审批颗名单⛔ 在此手抄第二份（那正是 R197 抓出的 fail-open 的成因）——
    // 档位对账由下面那颗 `registry_authorization_matches_the_contract` 逐颗对契约跑。
    assert_eq!(tools.len(), 80, "注册表颗数漂了（posture 那句上屏话跟着这颗走）——R201 第 10 颗 sys.selfCheck；R250 第 11 颗 sys.exec/#176 逃生舱；R407 第 12 颗 bindings.materialize（W3 整链刀）；2026-11-04 §2.3 第一梯队 13-22 颗 circuits.list/res.*/compile.*/bindings.explain+audit/project.doctor；第 23-25 颗 sys.ping/getStatus/ctxSnapshot；第 26 颗 res.parseFile；第 27 颗 graph.read（契约第 65 颗＝两壳同臂）；§2.3 第二梯队 1/13 第 28 颗 circuits.toggle（写面首颗）；2/13 第 29 颗 bindings.set；3/13 第 30 颗 bindings.complete；4/13 第 31 颗 compile.completeBindings；5/13 第 32 颗 fs.rename（三档首颗真消费）；6/13 第 33 颗 fs.move；7/13 第 34 颗 fs.delete；8/13 第 35 颗 fs.duplicateFile；9/13 第 36 颗 fs.duplicateFolder；10/13 第 37 颗 fs.createFile；11/13 第 38 颗 fs.createFolder；12/13 第 39 颗 fs.import；13/13 第 40 颗 compile.compileAndShow；2026-11-06 P0-2 块A 第 41 颗 graph.cone（设计稿 §3.1 扇入/扇出锥——两壳同臂）；块C 第 42 颗 graph.loops（§3.2 组合环检测——两壳同臂）；块B 第 43 颗 graph.paths（§3.1 两点间路径——两壳同臂）；P0-3a 第 44 颗 host.getConfig（§2.2「已实现＝默认暴露」收口——RPC 臂既有，mcp 面薄壳）；P1-1a 第 45 颗 graph.drc（§3.2 文件域 DRC 连线层七规则——两壳同臂）；P1-2a 第 46 颗 graph.hierarchy（§3.3 .djs 侧层次树——两壳同臂）；P1-2b 第 47 颗 graph.impact（§3.6 变更影响面——两壳同臂）；P1-3 第 48 颗 graph.timingShape（§3.4 时序结构近似 ⛔ 签核——两壳同臂）；P2-2 第 49 颗 graph.cdc（§3.5 时钟域 CDC 候选——两壳同臂）；#13 P3-e 第 50-54 颗 user.installTool/runTool/listTools/rollbackTool/uninstallTool（USER_TOOLS §11 梯队收口——rquickjs 沙箱＋.vv/tools 落盘，两壳同臂＝shared/userToolsFixtures.json 成对夹具）；R488 第 57 颗 graph.expr（§3 第五种投影：assign 链三件套——两壳同臂＝graphExprFixtures 成对夹具）；R489 第 58 颗 circuits.patchCell（§5 属性级回写：set 四键/删行/乐观锁/绑定联动摘要——两壳同臂＝circuitsPatchFixtures 成对夹具）；R492 第 59 颗 sys.reloadHost（§8.4-1 宿主重启——两壳同臂：restartExtensionHost×app.restart，每枪一张 HITL 卡，回包先走重启垫后）；R493 第 60 颗 sys.runTests（§8.4-2 测试窄门——两壳同臂：白名单只放 pnpm test/cargo test，帽 300s，每枪一张 HITL 卡）；R496 第 61-62 颗 fs.copyPath/fs.revealInOS（ui→mcp 升面批：剪贴板写＋explorer 亮颗——两壳同臂）；R502 A1 第 63-68 颗 sim.toggle/step/reset/speed/wave/inputs（画布仿真控制族——同芯校验 sim_push_tool＋回执等待表 canvas_ack：宿主广播 push、画布执行后回 canvasAck，5000ms 帽 TOOL_TIMEOUT；两壳同臂）；＝再进两颗：host.listSnapshots（回退网消费端·读面——list_snapshots_at 直调，只读幂等）＋host.restoreSnapshot（回退面——restore_snapshot_at 直调，R327 逃生门启用：每枪一张 HITL 卡（facts 形＋diff 预览），与扩展壳同臂）；＝再进两颗：host.openDoc（L4 文件桥导航颗——open_doc_rel_of 校验半＋BridgeHost::open_doc 效应半（生产＝open_doc_effect），只读零副作用免审批）＋host.jumpToSource（反向导航读臂——jump_to_source_mcp 直调（reveal_in_os_mcp 同款 panic 针＋真 explorer），只读零副作用免审批）；＝第 73 颗 host.setConfig（agent 侧设置写通道——update_config_at 直调（与 RPC 桥 updateConfig 同一颗本体、同一套拒单），每枪一张 HITL 卡（facts 形＝改哪颗键成什么值），mcp 面单开、rpc 人面照旧走 host.updateConfig 免卡）；＝第 74 颗 host.initProject（工程初始化——init_project_at 直调（与桌面 rpc 桥同一实现体），幂等建 .vv 骨架两件（工程档案＋.gitignore 模板），零参免审批（fs.createFile 先例：建协议自己的两颗常量、无覆盖面——已存在即 kept），回 {{created, kept}}（根相对名））；R507（33 号档 §2 A3）＝第 75-76 颗 circuits.editGraph/circuits.undoEdit（两壳同臂：editGraphCore×circuits_edit_core——.djs 顶层 cells 手术批＋.vv/undo-edit/<batchId> 单槽台账撤销，对拍＝circuitsEditFixtures 34 案）；＝第 77-79 颗 sim.snapshot/setInputs/readWave（沙盒仿真观察三颗——两壳同臂 sim_observation_tool：强制 canvas:sandbox＋api_rel 路径校验，回包走 canvas_ack 等待表 5000ms 帽 TOOL_TIMEOUT；snapshot 交运行态＋IO＋网表值、setInputs 整批校验引脚→0/1 映射、readWave 交波形通道＋采样；process 档免审批，只作用沙盒活动文档）；#124＝第 80 颗 host.readSource（Agent 经 MCP 读夹具源码/部件正文，复用画布 RPC 同一实现体）");
}

/// 2026-11-07 块一（真机 vv-perm-tiers 实锤）：`dynamicApproval` 标的生产与消费两头钉。
/// 病形＝桥的分档超时只吃静态 requiresApproval，工程外三档/降级警示卡（**动态**卡）的人读卡超 30s，
/// 桥先丢回包、卡还活着、点了照落盘＝R167d 借尸还魂。钉：① listTools 给 outside_gate 名册那八颗
/// 标 true、其余颗**缺席**（⛔ 全行 false 噪音）；② mcp-server.cjs 的 approvalSet 真吃这颗标。
#[test]
fn list_tools_marks_the_dynamic_approval_family_and_the_bridge_reads_it() {
    let root = std::env::temp_dir();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    let tools = out["result"]["tools"].as_array().unwrap();
    let marked: Vec<&str> = tools
        .iter()
        .filter(|t| t["dynamicApproval"] == json!(true))
        .map(|t| t["id"].as_str().unwrap())
        .collect();
    let mut want: Vec<&str> = DESKTOP_TOOLS
        .iter()
        .filter(|t| !outside_targets_of(t.id).is_empty())
        .map(|t| t.id)
        .collect();
    want.sort();
    let mut got = marked.clone();
    got.sort();
    assert_eq!(got, want, "dynamicApproval 标族＝outside_gate 名册，一颗不差（标少＝桥超时剪人；标多＝真挂死快断被拖慢）");
    assert!(
        marked.len() >= 8,
        "八颗 fs.* 是底线（名册缩了先改这句的读数）：{marked:?}"
    );
    assert!(
        tools
            .iter()
            .all(|t| !(t["id"] == json!("sys.ping")) || t.get("dynamicApproval").is_none()),
        "纯读颗⛔ 带动态标（行上零噪音＝老账 同款纪律）"
    );
    // 消费那半：桥的 approvalSet 过滤必须真含这颗标（串扫描＝approval.rs 那颗窗钉的同款手法）
    let shim = include_str!("../../mcp/mcp-server.cjs");
    assert!(
        shim.contains("t.requiresApproval || t.dynamicApproval"),
        "桥的分档超时没吃 dynamicApproval＝动态卡的人读卡时间仍被 30s 剪掉（R167d 那族）"
    );
}

/// 2026-11-04 §2.3 第一梯队 1/15（circuits.list）：根表 circuits 段**现读排序**＋表缺席＝空名单（读面⛔ 拒）。
/// 反向自证三格：摘掉分发臂＝`every_registry_tool_has_a_dispatch_arm` 红；名册差一颗＝
/// `desktop_replies_carry_the_keys_their_cards_declare` 的 unlisted 红；读错/不排序＝本格红。
#[test]
fn circuits_list_reads_the_root_table_sorted() {
    let root = std::env::temp_dir().join(format!(
        "vv-cir-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    // 档一：表缺席＝空名单（⛔ 拿"没有表"当错误拒）
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"circuits.list"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true));
    assert_eq!(
        out["result"],
        json!({ "circuits": [] }),
        "空根要交空名单: {out}"
    );
    // 档二：真名单要排序（与扩展壳 `[...set].sort()` 同口径）；非字符串元照 `.map(String)` 折串
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":["b.djs","a.djs",7],"bindings":{}}"#,
    )
    .unwrap();
    let out2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"circuits.list"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        out2["result"],
        json!({ "circuits": ["7", "a.djs", "b.djs"] }),
        "排序/折串口径漂了: {out2}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// §2.3 第二梯队 1/13（circuits.toggle）：一颗动作**两本账**同翻——根表 circuits（契约「名单」＝
/// circuits.list/扩展壳同一份）与桌面自家目录表 roles（画布消费那本）。
/// 反向自证：摘臂＝`every_registry_tool_has_a_dispatch_arm` 红；名册差一颗＝faces 尺 unlisted 红；
/// 只翻一本/翻反/四格拒单错＝本格红。
#[test]
fn circuits_toggle_flips_both_ledgers() {
    let root = std::env::temp_dir().join(format!(
        "vv-ctg-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(root.join("half.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(root.join("sub").join("part.djs"), r#"{"cells":[]}"#).unwrap();
    let fire = |uri: &str, id: u64| -> Value {
        // 写面颗要走 FacesHost（它才接生产臂 circuits_toggle_at 真落盘）；FakeHost 对写面一律 ⛔ 落盘拒。
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":{id},"tool":"circuits.toggle","args":{{"uri":"{uri}"}}}}"#),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：根目录档 part→circuit——回包 isCircuit:true；根表 circuits 含它；同一颗档里 roles 也记 circuit
    // （doc 在根 ⇒ 两本账落同一颗 .verilogviz.json——顺序写＋现读回环在本格里就是证人）
    let out = fire("half.djs", 1);
    assert_eq!(out["ok"], json!(true));
    assert_eq!(
        out["result"],
        json!({ "isCircuit": true }),
        "翻面回包只带契约那颗键: {out}"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta["circuits"],
        json!(["half.djs"]),
        "根表名单没添上: {meta}"
    );
    assert_eq!(
        meta["roles"]["half.djs"],
        json!("circuit"),
        "桌面画布那本没跟着翻（只翻一本＝两尺互撒谎）: {meta}"
    );
    // 档二：再翻回 part——isCircuit:false；circuits 摘净；roles 记 part（显式写回＝set_doc_role_at 同形）
    let out2 = fire("half.djs", 2);
    assert_eq!(
        out2["result"],
        json!({ "isCircuit": false }),
        "翻回环第二翻撒谎: {out2}"
    );
    let meta2: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta2["circuits"],
        json!([]),
        "翻回部件后名单还留着它: {meta2}"
    );
    assert_eq!(meta2["roles"]["half.djs"], json!("part"));
    // 档三：子目录档——circuits 记**根相对**全名（sub/part.djs），roles 记**本层相对**名（part.djs 进 sub/ 那张表）
    let out3 = fire("sub/part.djs", 3);
    assert_eq!(out3["result"]["isCircuit"], json!(true));
    let rootmeta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        rootmeta["circuits"],
        json!(["sub/part.djs"]),
        "根表要记根相对全名（circuits.list 那把尺读这颗）: {rootmeta}"
    );
    assert!(
        rootmeta.get("roles").is_none() || rootmeta["roles"].get("part.djs").is_none(),
        "子目录档的角色⛔ 落根表（本层表才是它的账）: {rootmeta}"
    );
    let submeta: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("sub").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        submeta["roles"]["part.djs"],
        json!("circuit"),
        "本层表没记上（桌面画布读不到＝翻了白翻）: {submeta}"
    );
    // 档四：四格拒单——源码档 BAD_REQUEST／幻影档 NOT_FOUND／穿越 BAD_ARGS／跳目录 BAD_REQUEST（同族同判据）
    let bad_ext = fire("top.v", 4);
    assert_eq!(
        bad_ext["code"],
        json!("BAD_REQUEST"),
        "源码档翻面该拒（部件角色是画布域身份）: {bad_ext}"
    );
    let ghost = fire("ghost.djs", 5);
    assert_eq!(
        ghost["code"],
        json!("NOT_FOUND"),
        "不在盘的档进名单＝垃圾条目: {ghost}"
    );
    let esc = fire("../outside.djs", 6);
    assert_eq!(esc["code"], json!("BAD_ARGS"), "穿越＝调用方写错: {esc}");
    let abs = fire("D:/elsewhere/x.djs", 7);
    assert_eq!(
        abs["code"],
        json!("BAD_ARGS"),
        "绝对路径焊死工程内（这颗无工程外面）: {abs}"
    );
    let excl = fire(".vv/dep.djs", 8);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "完整性集里的档⛔ 归这颗翻面（R474）: {excl}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// §2.3 第二梯队 2/13（bindings.set）：设值（层相对化）／删键（part 三态空）／表缺席照建——
/// 扩展壳 setBindingInDir 逐条镜像。反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；
/// 相对化错/删键态错/四格拒单错＝本格红。
#[test]
fn bindings_set_writes_layer_relative_and_deletes_on_null() {
    let root = std::env::temp_dir().join(format!(
        "vv-bset-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    let fire = |args: Value, id: u64| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "bindings.set", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：根表设值——回包契约三键；值原样（同层剥前缀＝裸名）
    let out = fire(json!({ "celltype": "adder", "part": "adder.v" }), 1);
    assert_eq!(out["ok"], json!(true));
    assert_eq!(
        out["result"],
        json!({ "ok": true, "dir": "/", "file": ".verilogviz.json" }),
        "回包与契约脸分家: {out}"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta["bindings"]["adder"],
        json!("adder.v"),
        "根表那条没落: {meta}"
    );
    // 档二：子目录层设跨层值——`shared/x.djs` 落进 sub/ 那张表＝`../shared/x.djs`（layer_value 同一颗主人）
    let out2 = fire(
        json!({ "dir": "sub", "celltype": "x", "part": "shared/x.djs" }),
        2,
    );
    assert_eq!(out2["result"]["dir"], json!("sub"));
    let sub: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("sub").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        sub["bindings"]["x"],
        json!("../shared/x.djs"),
        "跨层值没按层相对化: {sub}"
    );
    // 档三：删键三态——part:null／part 缺席／part:"" 都是删（契约「null/空＝删」）
    for (id, args) in [
        (3, json!({ "celltype": "adder", "part": Value::Null })),
        (4, json!({ "celltype": "adder" })),
        (5, json!({ "celltype": "adder", "part": "" })),
    ] {
        // 每轮先重设再删（缺席/空串两态删的是同一颗键）
        if id > 3 {
            let _ = fire(json!({ "celltype": "adder", "part": "adder.v" }), 90 + id);
        }
        let d = fire(args, id);
        assert_eq!(d["ok"], json!(true), "删键那枪没走成: {d}");
        let m: Value =
            serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
                .unwrap();
        assert!(
            m["bindings"].get("adder").is_none(),
            "part 空态没删键（id={id}）: {m}"
        );
    }
    // 档四：删一颗不在场的键也照建空表（扩展壳 writeMeta 无条件落——镜像照收，⛔ 省掉那次写）
    let fresh = std::env::temp_dir().join(format!(
        "vv-bset2-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&fresh).unwrap();
    let mut host = FacesHost {
        allow: true,
        root: fresh.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: None,
    };
    let d0: Value = serde_json::from_str(&handle_line(
        &fresh,
        r#"{"id":9,"tool":"bindings.set","args":{"celltype":"ghost","part":null}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(d0["ok"], json!(true));
    assert!(
        fresh.join(".verilogviz.json").is_file(),
        "删不在场的键＝扩展壳也建空表（镜像照收）"
    );
    // 档五：拒单——dir 穿越 BAD_ARGS／dir 踩跳目录集 BAD_REQUEST／缺 celltype BAD_ARGS（名册闸）／part 类型错 BAD_ARGS（类型闸）
    let esc = fire(json!({ "dir": "../x", "celltype": "a" }), 10);
    assert_eq!(esc["code"], json!("BAD_ARGS"), "dir 穿越: {esc}");
    let excl = fire(json!({ "dir": ".git", "celltype": "a" }), 11);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "往完整性目录造配置档该当场拒（.git/.vv 照拒，依赖目录开放）: {excl}"
    );
    let missing = fire(json!({}), 12);
    assert_eq!(
        missing["code"],
        json!("BAD_ARGS"),
        "缺必填 celltype: {missing}"
    );
    let badty = fire(json!({ "celltype": "a", "part": 42 }), 13);
    assert_eq!(
        badty["code"],
        json!("BAD_ARGS"),
        "part 给了数字（schema 只收 string|null）: {badty}"
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&fresh);
}

/// §2.3 第二梯队 3/13（bindings.complete）：扫描（instance_hits_full）→落表（complete_from_hits_at）组装镜像。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；写错/覆写已录/零写建表/拒单错＝本格红。
#[test]
fn bindings_complete_writes_only_unrecorded_hits() {
    let root = std::env::temp_dir().join(format!(
        "vv-bcp-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    let fire = |args: Value, id: u64| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "bindings.complete", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：.v 支真写——未录实例同名兜底命中 ⇒ 落表＋回包 {written:[一颗根相对串], hits:1}
    let out = fire(json!({ "doc": "top.v" }), 1);
    assert_eq!(out["ok"], json!(true));
    assert_eq!(out["result"]["hits"], json!(1));
    assert_eq!(
        out["result"]["written"],
        json!(["top.v::adder → adder.v"]),
        "written 串要根相对形状（表里是本层形状）: {}",
        out["result"]
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta["bindings"]["top.v::adder"],
        json!("adder.v"),
        "落表键＝宿主前缀精控键: {meta}"
    );
    // 档二：已录⛔ 覆写——同一枪再打：hits 0、written []、表一字节不动
    let before = std::fs::read_to_string(root.join(".verilogviz.json")).unwrap();
    let out2 = fire(json!({ "doc": "top.v" }), 2);
    assert_eq!(
        out2["result"],
        json!({ "written": [], "hits": 0 }),
        "已录还写＝顶掉用户手编那条: {out2}"
    );
    assert_eq!(
        std::fs::read_to_string(root.join(".verilogviz.json")).unwrap(),
        before,
        "零写支表不该动一个字节"
    );
    // 档三：零写⛔ 建表——无实例的文档，零写支连那颗表档都⛔ 该被造出来（R323／#201）
    let fresh = std::env::temp_dir().join(format!(
        "vv-bcp2-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&fresh).unwrap();
    std::fs::write(fresh.join("plain.v"), "module plain; endmodule").unwrap();
    let mut host = FacesHost {
        allow: true,
        root: fresh.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: None,
    };
    let z: Value = serde_json::from_str(&handle_line(
        &fresh,
        r#"{"id":3,"tool":"bindings.complete","args":{"doc":"plain.v"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(z["result"], json!({ "written": [], "hits": 0 }));
    assert!(
        !fresh.join(".verilogviz.json").exists(),
        "零写支造了颗空表档＝ 那颗病回来了"
    );
    // 档四：.djs 支——Subcircuit 同名部件命中 ⇒ 精控键落表
    std::fs::write(
        root.join("c.djs"),
        r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#,
    )
    .unwrap();
    std::fs::write(root.join("p1.djs"), r#"{"cells":[]}"#).unwrap();
    let d = fire(json!({ "doc": "c.djs" }), 4);
    assert_eq!(
        d["result"]["written"],
        json!(["c.djs::p1 → p1.djs"]),
        ".djs 支 written: {}",
        d["result"]
    );
    let meta4: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(meta4["bindings"]["c.djs::p1"], json!("p1.djs"));
    // 档五：拒单——doc 缺席 BAD_ARGS（名册闸）／穿越 BAD_ARGS
    let missing = fire(json!({}), 5);
    assert_eq!(missing["code"], json!("BAD_ARGS"), "缺必填 doc: {missing}");
    let esc = fire(json!({ "doc": "../x.v" }), 6);
    assert_eq!(esc["code"], json!("BAD_ARGS"), "doc 穿越: {esc}");
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&fresh);
}

/// §2.3 第二梯队 4/13（compile.completeBindings）：bindings.complete 同组装＋预取支＋truncated/unexpanded。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；预取/照扫/已录/拒单错＝本格红。
/// ⚠ truncated:true 那一支（300 宿主预算耗尽）这里⛔ 造 300 颗假宿主——预算语义归 bindings_audit_* 格，
///    本格钉的是映射行：unexpanded==0 ⇒ truncated:false（截断支只有预算耗尽才到场）。
#[test]
fn compile_complete_bindings_scans_or_replays_hits() {
    let root = std::env::temp_dir().join(format!(
        "vv-ccb-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    let fire = |args: Value, id: u64| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "compile.completeBindings", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：现扫支——未录命中 ⇒ 落一颗；回包五键（truncated:false＝预算没耗尽）
    let out = fire(json!({ "doc": "top.v" }), 1);
    assert_eq!(out["ok"], json!(true));
    assert_eq!(
        out["result"],
        json!({ "doc": "top.v", "scanned": 1, "written": 1, "truncated": false, "unexpanded": 0 }),
        "现扫支回包与契约脸分家: {}",
        out["result"]
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(meta["bindings"]["top.v::adder"], json!("adder.v"));
    // 档二：预取支（精控重放）——喂的那颗档一已录 ⇒ written:0（已录⛔ 覆写在预取支同样生效，闸在 complete_from_hits_at）；
    //   scanned 报喂进来的对数（⛔ 与 written 混）
    let out2 = fire(
        json!({ "doc": "top.v", "hits": [{ "ctx": "top.v", "name": "adder", "file": "adder.v" }] }),
        2,
    );
    assert_eq!(
        out2["result"]["written"],
        json!(0),
        "档一已录 ⇒ 预取重放该零写: {}",
        out2["result"]
    );
    assert_eq!(
        out2["result"]["scanned"],
        json!(1),
        "scanned＝喂进来的对数（⛔ 与 written 混）: {}",
        out2["result"]
    );
    // 档三：空 hits 数组＝照扫（扩展壳 `prefetched.length` 判据同形——[] 不是"写零颗"的意思）
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    let out3 = fire(json!({ "doc": "top.v", "hits": [] }), 3);
    assert_eq!(
        out3["result"]["written"],
        json!(1),
        "空 hits 该回落到现扫（⛔ 当『写零颗』）: {}",
        out3["result"]
    );
    // 档四：拒单——doc 缺席 BAD_ARGS／穿越 BAD_ARGS／hits 非数组 BAD_ARGS（类型闸）
    let missing = fire(json!({}), 4);
    assert_eq!(missing["code"], json!("BAD_ARGS"), "缺必填 doc: {missing}");
    let esc = fire(json!({ "doc": "../x.v" }), 5);
    assert_eq!(esc["code"], json!("BAD_ARGS"), "doc 穿越: {esc}");
    let badty = fire(json!({ "doc": "top.v", "hits": "nope" }), 6);
    assert_eq!(
        badty["code"],
        json!("BAD_ARGS"),
        "hits 给了字符串（schema 只收 array）: {badty}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// H2+H3（账本卷七十九）：`compile.completeBindings` 的 hits **逐颗**形状闸（H2）＋`bindings.set`
/// celltype 的 `::` 键面闸（H3）。旧形三张红脸现读都在：数字 ctx 经 `str_of` 消毒成 "42" ⇒ 幽灵键
/// `42::adder` 真落表还回 ok；name 含 `::` ⇒ 三段键 `top.v::a::b` 落表（读侧 split 只剥最后一颗 ⇒
/// 宿主段解析永错）；绝对 file 照收（`api_rel` 闸漏了这一脸）。⇔ 扩展壳 toolsDomain／customEditors 同批。
/// 反向自证：摘 shape_hit 的 name-sep 臂＝「a::b」格红；摘 celltype 计数闸＝「a::b::c」格红。
#[test]
fn compile_complete_bindings_rejects_badly_shaped_hits_and_multi_sep_celltype() {
    let root = std::env::temp_dir().join(format!(
        "vv-h2h3-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    let fire = |args: Value, id: u64| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "compile.completeBindings", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    let table_bytes = || std::fs::read_to_string(root.join(".verilogviz.json")).unwrap();
    let before = table_bytes();
    // H2 ①：数字 ctx＝str_of 幽灵键族（旧形消毒成 "42" ⇒ 键 `42::adder` 落表＋ok）
    let num = fire(
        json!({ "doc": "top.v", "hits": [{ "ctx": 42, "name": "adder", "file": "adder.v" }] }),
        1,
    );
    assert_eq!(
        num["code"],
        json!("BAD_ARGS"),
        "数字 ctx 消毒成幽灵键落表＝H2 的红脸: {num}"
    );
    assert_eq!(
        table_bytes(),
        before,
        "坏一颗＝整枪拒，表一字节不动（⛔ 静默跳过那颗）"
    );
    // H2 ②：name 含 `::`＝键面分不清宿主/实例（读侧 split 只剥最后一颗 ⇒ 宿主段永错）
    let sep = fire(
        json!({ "doc": "top.v", "hits": [{ "ctx": "top.v", "name": "a::b", "file": "adder.v" }] }),
        2,
    );
    assert_eq!(
        sep["code"],
        json!("BAD_ARGS"),
        "name 带 :: ⇒ 三段键落表＝H3 同族红脸: {sep}"
    );
    // H2 ③：绝对 file＝api_rel 那族的漏网脸（旧形照收照落表）
    let abs = fire(
        json!({ "doc": "top.v", "hits": [{ "ctx": "top.v", "name": "adder", "file": "C:/evil.v" }] }),
        3,
    );
    assert_eq!(
        abs["code"],
        json!("BAD_ARGS"),
        "绝对路径 file 照收＝api_rel 闸漏了这一脸: {abs}"
    );
    assert_eq!(table_bytes(), before, "三发坏 hits 一颗键都没落");
    // H2 正件：合法 hit 照收照写（闸⛔ 误伤——预取重放那支的真实形状）
    let ok = fire(
        json!({ "doc": "top.v", "hits": [{ "ctx": "top.v", "name": "adder", "file": "adder.v" }] }),
        4,
    );
    assert_eq!(ok["ok"], json!(true), "合法 hit 被闸误伤: {ok}");
    assert_eq!(ok["result"]["written"], json!(1));
    // H3：celltype 允 0/1 颗 `::`（裸名／host::inst 是合法用法）；≥2 颗＝BAD_ARGS 点名
    let nopush = |_: &str| {};
    let bad3 = crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "a::b::c", "part": "sub.djs" }),
        ("agent", "mcp"),
    )
    .unwrap_err();
    assert!(bad3.contains("[API_BAD_ARGS]"), "三段键＝键面闸拒: {bad3}");
    crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "top.v::adder", "part": "adder.v" }),
        ("agent", "mcp"),
    )
    .expect("host::inst 一颗 :: 是合法前缀键用法");
    let table: Value = serde_json::from_str(&table_bytes()).unwrap();
    assert_eq!(
        table["bindings"]["top.v::adder"],
        json!("adder.v"),
        "一颗 :: 的前缀键照落"
    );
    assert!(table["bindings"].get("a::b::c").is_none(), "多段键⛔ 落表");
    let _ = std::fs::remove_dir_all(&root);
}

/// §2.3 第二梯队 8/13（fs.duplicateFile）：同目录 (n) 去重拷／副本角色不随／非破坏颗 auto 直做。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；顺延错/roles 跟拷/三档下落错＝本格红。
#[test]
fn fs_duplicate_file_copies_with_dedup_and_no_role_ride() {
    let root = std::env::temp_dir().join(format!(
        "vv-fdup-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("dup.v"), "module dup; endmodule").unwrap();
    std::fs::write(root.join("dup (2).v"), "module old; endmodule").unwrap(); // 占位 ⇒ 顺延 (3)
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({ "bindings": {}, "roles": { "dup.v": "part" } }).to_string(),
    )
    .unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.duplicateFile", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：(n) 顺延＋内容逐字节＝源；副本角色不随（roles 里⛔ 长副本那条）
    let out = fire(json!({ "uri": "dup.v" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/dup (3).v"),
        "顺延终名只有实现知道: {}",
        out["result"]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("dup (3).v")).unwrap(),
        "module dup; endmodule",
        "副本内容⛔ 变"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert!(
        meta["roles"].get("dup (3).v").is_none(),
        "副本角色跟拷了（正本：默认 circuit，⛔ 随源那颗 part）: {meta}"
    );
    // 档二：目录喂给文件颗＝BAD_REQUEST 指路 fs.duplicateFolder；幻影 NOT_FOUND；跳目录 BAD_REQUEST
    let dirshot = fire(json!({ "uri": ".git" }), 2, None);
    assert_eq!(
        dirshot["code"],
        json!("BAD_REQUEST"),
        "完整性目录连「在不在盘上」都⛔ 泄漏（R474）: {dirshot}"
    );
    let ghost = fire(json!({ "uri": "ghost.v" }), 3, None);
    assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
    // 档三：三档——非破坏颗：ask 档工程外也要三选一（ask＝每次询问）；auto 档直做⛔ 弹票
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fdup-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    std::fs::write(outside_dir.join("o.v"), "module o; endmodule").unwrap();
    let out_abs = outside_dir.join("o.v").to_string_lossy().replace('\\', "/");
    outside_session_clear_for(&root);
    let deny = fire(json!({ "uri": out_abs }), 4, Some("deny"));
    assert_eq!(
        deny["code"],
        json!("NOT_APPROVED"),
        "ask 档工程外＝三选一，摇头⛔ 拷: {deny}"
    );
    assert!(!outside_dir.join("o (2).v").exists());
    // auto 档（写设置）：非破坏颗直做＋卡⛔ 弹（预置 deny 没机会说话）
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#,
    )
    .unwrap();
    let auto = fire(json!({ "uri": out_abs }), 5, Some("deny"));
    assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做: {auto}");
    assert!(
        auto["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .contains("o (2).v"),
        "副本落点标 outsideProject: {}",
        auto["result"]
    );
    assert!(outside_dir.join("o (2).v").is_file());
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 9/13（fs.duplicateFolder）：`x 副本`/`x 副本 (n)` 去重（⛔ `(2)` 形）／递归拷／
/// 副本含 .djs ⇒ 副本层表缺席才建（⛔ 覆盖）／roles 不跟拷／工程外⛔ 落表／非破坏颗三档。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；副本名形错/表覆盖/外落表/档位下落错＝本格红。
#[test]
fn fs_duplicate_folder_copies_recursively_and_seeds_meta() {
    let root = std::env::temp_dir().join(format!(
        "vv-fdupd-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("lib").join("sub")).unwrap();
    std::fs::write(root.join("lib").join("p.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(
        root.join("lib").join("sub").join("q.v"),
        "module q; endmodule",
    )
    .unwrap();
    std::fs::write(root.join("f.v"), "module f; endmodule").unwrap();
    std::fs::create_dir_all(root.join("lib 副本")).unwrap(); // 占位 ⇒ 顺延「lib 副本 (2)」
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({ "bindings": {}, "roles": { "lib/p.djs": "part" } }).to_string(),
    )
    .unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.duplicateFolder", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：副本名＝`lib 副本 (2)`（文件夹族口语形，⛔ `lib (2)`）；递归到 sub/q.v 逐字节＝源；
    //   副本含 .djs ⇒ 副本层表缺席才建 {circuits:[],bindings:{}}；根表 roles ⛔ 长副本条目
    let out = fire(json!({ "uri": "lib" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/lib 副本 (2)"),
        "副本名只有实现知道: {}",
        out["result"]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("lib 副本 (2)").join("sub").join("q.v")).unwrap(),
        "module q; endmodule",
        "递归拷⛔ 变"
    );
    let copy_meta: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("lib 副本 (2)").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        copy_meta,
        json!({ "circuits": [], "bindings": {} }),
        "副本层表＝缺席才建空壳: {copy_meta}"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert!(
        meta["roles"]
            .as_object()
            .unwrap()
            .keys()
            .all(|k| !k.contains("副本")),
        "副本角色跟拷了: {meta}"
    );
    // 去重链延续：再打一枪 ⇒ `lib 副本 (3)`
    let out2 = fire(json!({ "uri": "lib" }), 2, None);
    assert!(
        out2["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/lib 副本 (3)"),
        "顺延链: {}",
        out2["result"]
    );
    // 已有表的副本⛔ 覆盖：手写一行进 `lib 副本 (3)` 的表，再拷它 ⇒ 新副本 `lib 副本 (3) 副本`
    // （uniqueFolderName 只**追加**「副本」，⛔ 剥既有后缀——扩展壳同形），源表随拷走而一字不碰
    std::fs::write(
        root.join("lib 副本 (3)").join(".verilogviz.json"),
        json!({ "circuits": ["x"], "bindings": {}, "roles": {} }).to_string(),
    )
    .unwrap();
    let out3 = fire(json!({ "uri": "lib 副本 (3)" }), 3, None);
    assert!(
        out3["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/lib 副本 (3) 副本"),
        "追加形: {}",
        out3["result"]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("lib 副本 (3)").join(".verilogviz.json")).unwrap(),
        json!({ "circuits": ["x"], "bindings": {}, "roles": {} }).to_string(),
        "源表被改＝拷还得连表一起拷（⛔ 覆盖是**副本**那条纪律，源一字不碰）"
    );
    let m4: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("lib 副本 (3) 副本").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(m4["circuits"], json!(["x"]), "表随拷贝走（拷的就是整目录），ensure_dir_meta 只在缺席时补——这里表已在＝⛔ 重置成空壳: {m4}");
    // 档二：文件喂目录颗＝BAD_REQUEST 指路 fs.duplicateFile；幻影 NOT_FOUND；跳目录 BAD_REQUEST（连在场都⛔ 泄漏）
    let fileshot = fire(json!({ "uri": "f.v" }), 4, None);
    assert_eq!(fileshot["code"], json!("BAD_REQUEST"), "{fileshot}");
    assert!(
        fileshot["message"]
            .as_str()
            .unwrap()
            .contains("fs.duplicateFile"),
        "指路文案: {fileshot}"
    );
    let ghost = fire(json!({ "uri": "ghostdir" }), 5, None);
    assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
    let excl = fire(json!({ "uri": ".git" }), 6, None);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "跳目录连「在不在盘上」都⛔ 泄漏: {excl}"
    );
    // 档三：工程外三档——ask 摇头⛔ 动盘；session 放行＋outsideProject＋工程外副本⛔ 落表；auto 非破坏直做⛔ 弹票
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fdupd-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(outside_dir.join("olib")).unwrap();
    std::fs::write(outside_dir.join("olib").join("w.djs"), r#"{"cells":[]}"#).unwrap();
    let out_abs = outside_dir
        .join("olib")
        .to_string_lossy()
        .replace('\\', "/");
    outside_session_clear_for(&root);
    let deny = fire(json!({ "uri": out_abs }), 7, Some("deny"));
    assert_eq!(
        deny["code"],
        json!("NOT_APPROVED"),
        "ask 档工程外＝三选一，摇头⛔ 拷: {deny}"
    );
    assert!(!outside_dir.join("olib 副本").exists());
    let sess = fire(json!({ "uri": out_abs }), 8, Some("session"));
    assert_eq!(sess["ok"], json!(true), "{sess}");
    assert!(
        sess["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .contains("olib 副本"),
        "副本落点标 outsideProject: {}",
        sess["result"]
    );
    assert!(outside_dir.join("olib 副本").join("w.djs").is_file());
    assert!(
        !outside_dir
            .join("olib 副本")
            .join(".verilogviz.json")
            .exists(),
        "工程外副本⛔ 落层表（工程内的账）"
    );
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#,
    )
    .unwrap();
    let auto = fire(json!({ "uri": out_abs }), 9, Some("deny"));
    assert_eq!(
        auto["ok"],
        json!(true),
        "auto 非破坏＝直做（预置 deny 没机会说话）: {auto}"
    );
    assert!(outside_dir.join("olib 副本 (2)").is_dir());
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 10/13（fs.createFile）：模板逐字／自动补后缀／(n) 去重／子目录一并建／沙盒支落表＋
/// 双推送／消毒空 BAD_REQUEST／枚举外值同形静默 verilog／回包脸 {uri}（⛔ ok 键）／工程外三档。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；模板差一字/落了 ok 键/外落表/档位下落错＝本格红。
#[test]
fn fs_create_file_templates_dedups_and_seeds_meta() {
    let root = std::env::temp_dir().join(format!(
        "vv-fnew-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.createFile", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一（verilog 缺省支）：模板逐字（stem＝名去后缀）；回包 {uri} ⛔ ok 键（契约脸）
    let out = fire(json!({ "name": "newmod" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/newmod.v"),
        "{out}"
    );
    assert!(
        out["result"].get("ok").is_none(),
        "契约脸⛔ ok 键（⛔ 顺手补＝两壳两张脸）: {}",
        out["result"]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("newmod.v")).unwrap(),
        "module newmod (\n    // input  a,\n    // output y\n);\n\nendmodule\n",
        "最小模板逐字镜像"
    );
    // (n) 去重对目标目录判；模板 stem 用**去重前**的名（正本就是这颗）
    let out2 = fire(json!({ "name": "newmod" }), 2, None);
    assert!(
        out2["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/newmod (2).v"),
        "{out2}"
    );
    assert!(
        std::fs::read_to_string(root.join("newmod (2).v"))
            .unwrap()
            .starts_with("module newmod ("),
        "stem＝去重前名: {}",
        out2["result"]
    );
    // 子路径一并建；模块名＝stem 末段（'/' 已换 '_'＝整串）
    let out3 = fire(json!({ "name": "sub/thing" }), 3, None);
    assert!(
        out3["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/sub/thing.v"),
        "{out3}"
    );
    assert!(
        std::fs::read_to_string(root.join("sub").join("thing.v"))
            .unwrap()
            .starts_with("module sub_thing ("),
        "stem 非法字符（含 /）换 _: {out3}"
    );
    // 档二（sandbox 支）：自动补 .djs＋{"cells":[]} 逐字＋父目录层表缺席才建；已带后缀⛔ 双补
    let out4 = fire(json!({ "name": "cir", "kind": "sandbox" }), 4, None);
    assert!(
        out4["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/cir.djs"),
        "{out4}"
    );
    assert_eq!(
        std::fs::read_to_string(root.join("cir.djs")).unwrap(),
        r#"{"cells":[]}"#
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta,
        json!({ "circuits": [], "bindings": {} }),
        "新电路即部件＝目录有部件就有表: {meta}"
    );
    let out5 = fire(json!({ "name": "cir2.djs", "kind": "sandbox" }), 5, None);
    assert!(
        out5["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/cir2.djs"),
        "已带后缀⛔ 双补: {out5}"
    );
    // 档三（拒单与同形宽容）：消毒空＝BAD_REQUEST；枚举外 kind 与正本同形＝静默 verilog 支（⛔ 发明拒单）；
    //   跳目录名＝BAD_REQUEST（落笔前）
    let empty = fire(json!({ "name": "../" }), 6, None);
    assert_eq!(empty["code"], json!("BAD_REQUEST"), "消毒后为空: {empty}");
    let weird = fire(json!({ "name": "odd", "kind": "weird" }), 7, None);
    assert_eq!(
        weird["ok"],
        json!(true),
        "枚举外值同形走 verilog 支（两壳同脸）: {weird}"
    );
    assert!(weird["result"]["uri"].as_str().unwrap().ends_with("/odd.v"));
    let excl = fire(json!({ "name": ".git/evil" }), 8, None);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "跳目录落点当场拒: {excl}"
    );
    assert!(!root.join(".git").exists());
    // 档四（工程外三档）：ask 摇头⛔ 落笔；session 放行＋outsideProject＋沙盒支工程外⛔ 落表；auto 非破坏直做
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fnew-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    let out_abs = outside_dir.to_string_lossy().replace('\\', "/");
    outside_session_clear_for(&root);
    let deny = fire(json!({ "name": "x", "dir": out_abs }), 9, Some("deny"));
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
    assert!(!outside_dir.join("x.v").exists());
    let sess = fire(
        json!({ "name": "c", "kind": "sandbox", "dir": out_abs }),
        10,
        Some("session"),
    );
    assert_eq!(sess["ok"], json!(true), "{sess}");
    assert!(
        sess["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .ends_with("/c.djs"),
        "落点标 outsideProject: {}",
        sess["result"]
    );
    assert!(outside_dir.join("c.djs").is_file());
    assert!(
        !outside_dir.join(".verilogviz.json").exists(),
        "工程外落点⛔ 落层表（工程内的账）"
    );
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#,
    )
    .unwrap();
    let auto = fire(json!({ "name": "y", "dir": out_abs }), 11, Some("deny"));
    assert_eq!(
        auto["ok"],
        json!(true),
        "auto 非破坏＝直做（预置 deny 没机会说话）: {auto}"
    );
    assert!(outside_dir.join("y.v").is_file());
    // 档五（2026-11-07 块一，真机 vv-perm-tiers 实锤）：目标目录不在盘上＝NOT_FOUND 如实说＋指给
    // fs.createFolder（与 fs.move 同句同码）——旧形裸落笔撞 os error 3 折 HANDLER_ERROR 顶缸。
    let nodir = fire(json!({ "name": "z", "dir": "no/such/dir" }), 12, None);
    assert_eq!(
        nodir["code"],
        json!("NOT_FOUND"),
        "目录不在盘上要如实说: {nodir}"
    );
    assert!(
        nodir["message"]
            .as_str()
            .unwrap()
            .contains("目标目录 no/such/dir 不在盘上（建夹是 fs.createFolder 的活）"),
        "{nodir}"
    );
    assert!(!root.join("no").exists(), "拒了⛔ 顺手建半层");
    let missing_abs = format!("{out_abs}/deeper");
    let nodir_out = fire(
        json!({ "name": "w", "dir": missing_abs }),
        13,
        Some("session"),
    );
    assert_eq!(
        nodir_out["code"],
        json!("NOT_FOUND"),
        "工程外缺目录同码: {nodir_out}"
    );
    assert!(
        nodir_out["message"]
            .as_str()
            .unwrap()
            .contains("不在盘上（建夹是 fs.createFolder 的活）"),
        "{nodir_out}"
    );
    assert!(!outside_dir.join("deeper").exists());
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 11/13（fs.createFolder）：段级消毒／幂等递归建／文件占名 HANDLER_ERROR／
/// 消毒空 BAD_REQUEST／回包脸 {uri}（⛔ ok 键）／工程外三档。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；逃逸段没摘/幂等变拒/档位下落错＝本格红。
#[test]
fn fs_create_folder_sanitizes_and_is_idempotent() {
    let root = std::env::temp_dir().join(format!(
        "vv-fmkdir-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("blocker.v"), "module b; endmodule").unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.createFolder", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：多段递归建＋逃逸段摘走（`a/../b` ⇒ `a/b`？——⛔：`..` 段被摘掉＝`a/b` 落在 a 下，⛔ 逃根）
    let out = fire(json!({ "name": "libs/rtl" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/libs/rtl"),
        "{out}"
    );
    assert!(
        out["result"].get("ok").is_none(),
        "契约脸⛔ ok 键: {}",
        out["result"]
    );
    assert!(root.join("libs").join("rtl").is_dir());
    let esc = fire(json!({ "name": "../outside" }), 2, None);
    assert_eq!(
        esc["ok"],
        json!(true),
        ".. 段摘掉＝落根下 outside（⛔ 逃出去）: {esc}"
    );
    assert!(root.join("outside").is_dir());
    // 档一补（台账移交⑦）：段级 trim＝正本 createFolder 的 `.map((p) => p.trim())` 同口径——
    // 段首尾空白先摘干净再建；只整串 trim 的旧形会把 `b` 建成 ` b`（前导空格目录＝两壳两棵树）。
    let trimmed = fire(json!({ "name": "trimmed / leaf " }), 10, None);
    assert_eq!(trimmed["ok"], json!(true), "{trimmed}");
    assert!(
        trimmed["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/trimmed/leaf"),
        "段级 trim 与正本 createFolder 同口径: {trimmed}"
    );
    assert!(root.join("trimmed").join("leaf").is_dir());
    // 档二：幂等——再建同颗＝照样 ok（create_dir_all 同下落）；文件占名＝HANDLER_ERROR
    let again = fire(json!({ "name": "libs/rtl" }), 3, None);
    assert_eq!(again["ok"], json!(true), "已在＝no-op 成功: {again}");
    let blocked = fire(json!({ "name": "blocker.v" }), 4, None);
    assert_eq!(
        blocked["code"],
        json!("HANDLER_ERROR"),
        "文件占名: {blocked}"
    );
    // 档三：消毒空＝BAD_REQUEST；跳目录名＝BAD_REQUEST（落笔前）
    let empty = fire(json!({ "name": " .. " }), 5, None);
    assert_eq!(empty["code"], json!("BAD_REQUEST"), "{empty}");
    let excl = fire(json!({ "name": ".git" }), 6, None);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "跳目录落点当场拒: {excl}"
    );
    assert!(!root.join(".git").exists());
    // 档四：工程外三档——ask 摇头⛔ 建；session 放行＋outsideProject；auto 非破坏直做
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fmkdir-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    let out_abs = outside_dir.to_string_lossy().replace('\\', "/");
    outside_session_clear_for(&root);
    let deny = fire(json!({ "name": "n", "dir": out_abs }), 7, Some("deny"));
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
    assert!(!outside_dir.join("n").exists());
    let sess = fire(json!({ "name": "n", "dir": out_abs }), 8, Some("session"));
    assert_eq!(sess["ok"], json!(true), "{sess}");
    assert!(
        sess["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .ends_with("/n"),
        "{sess}"
    );
    assert!(outside_dir.join("n").is_dir());
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#,
    )
    .unwrap();
    let auto = fire(json!({ "name": "m", "dir": out_abs }), 9, Some("deny"));
    assert_eq!(auto["ok"], json!(true), "auto 非破坏＝直做: {auto}");
    assert!(outside_dir.join("m").is_dir());
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 12/13（fs.import）：域过滤缺省 v/sv/djs／(n) 去重／.djs 落表（仅工程内）／
/// written 根相对⇔绝对斜杠／空源／拷失败 HANDLER_ERROR（⛔ 发明 NOT_FOUND）／exts 定制与 csv 死支／
/// 工程外三档（破坏性＝auto 逐枪）／跳目录闸（⑧ 两壳同批补）／灾难级。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；域过滤漏/skipped 错/外落表/档位下落错/撞排除集放行＝本格红。
#[test]
fn fs_import_filters_dedups_and_gates_dest_dir() {
    let root = std::env::temp_dir().join(format!(
        "vv-fimp-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let src_dir = std::env::temp_dir().join(format!(
        "vv-fimp-src-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("in")).unwrap();
    std::fs::create_dir_all(&src_dir).unwrap();
    std::fs::write(src_dir.join("a.v"), "module a; endmodule").unwrap();
    std::fs::write(src_dir.join("b.txt"), "not verilog").unwrap();
    std::fs::write(src_dir.join("c.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(root.join("in").join("a.v"), "module old; endmodule").unwrap(); // 占位 ⇒ 顺延 (2)
                                                                                   // RT-33①：sources 从此过闸——本格量的不是卡（卡面归 fs_import_sources_from_outside_now_face_the_card），
                                                                                   // 档一~三用 full 档把卡关了（夹具源全在工程外是格的设计——域过滤/去重/幻影与档位无关）。
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"full"}"#,
    )
    .unwrap();
    let src = |n: &str| src_dir.join(n).to_string_lossy().replace('\\', "/");
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.import", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：正常＋域过滤＋(n) 去重＋.djs 落表（仅工程内）＋written 根相对
    let out = fire(
        json!({ "destDir": "in", "sources": [src("a.v"), src("b.txt"), src("c.djs")] }),
        1,
        None,
    );
    assert_eq!(out["ok"], json!(true), "{out}");
    assert_eq!(
        out["result"]["skipped"],
        json!(1),
        "b.txt 域外 skip: {}",
        out["result"]
    );
    assert_eq!(
        out["result"]["written"],
        json!(["in/a (2).v", "in/c.djs"]),
        "written＝根相对＋顺延: {}",
        out["result"]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("in").join("a (2).v")).unwrap(),
        "module a; endmodule",
        "拷⛔ 变"
    );
    let meta: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("in").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        meta,
        json!({ "circuits": [], "bindings": {} }),
        ".djs 落点父目录缺席才建表: {meta}"
    );
    assert!(
        !src_dir.join(".verilogviz.json").exists(),
        "源目录⛔ 被落表"
    );
    // 档二：空源＝空账成功；exts 定制（只放 v ⇒ c.djs skip）；csv 串＝类型闸 BAD_ARGS（容错支闸后死路，两壳同拒）
    let none = fire(json!({ "destDir": "in", "sources": [] }), 2, None);
    assert_eq!(
        (none["ok"].clone(), none["result"]["written"].clone()),
        (json!(true), json!([])),
        "{none}"
    );
    let onlyv = fire(
        json!({ "destDir": "in", "sources": [src("c.djs")], "exts": ["v"] }),
        3,
        None,
    );
    assert_eq!(onlyv["result"]["skipped"], json!(1), "exts 定制: {onlyv}");
    let csv = fire(
        json!({ "destDir": "in", "sources": [src("a.v")], "exts": "v,sv" }),
        4,
        None,
    );
    assert_eq!(
        csv["code"],
        json!("BAD_ARGS"),
        "csv 串＝schema 只收 array（容错支是死路，两壳同拒）: {csv}"
    );
    // 档三：幻影 destDir／幻影源＝HANDLER_ERROR（正本没有在场预检，拷失败折——⛔ 发明 NOT_FOUND）
    let gdest = fire(
        json!({ "destDir": "ghost-dir", "sources": [src("a.v")] }),
        5,
        None,
    );
    assert_eq!(gdest["code"], json!("HANDLER_ERROR"), "{gdest}");
    let gsrc = fire(
        json!({ "destDir": "in", "sources": [src("ghost.v")] }),
        6,
        None,
    );
    assert_eq!(gsrc["code"], json!("HANDLER_ERROR"), "{gsrc}");
    // 档四：工程外三档（破坏性）——ask 摇头⛔ 拷；session＝written 绝对斜杠＋outsideProject＋工程外⛔ 落表；
    //   auto 破坏性仍逐枪（deny＝NOT_APPROVED／allow＝落）；full 直做
    //   （RT-33①：sources 也在外＝卡面同一枪把源与落点一起点名——先回 ask 档量它）
    std::fs::write(root.join(".vscode").join("settings.json"), r#"{}"#).unwrap();
    let out_dir = std::env::temp_dir().join(format!(
        "vv-fimp-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&out_dir).unwrap();
    let out_abs = out_dir.to_string_lossy().replace('\\', "/");
    outside_session_clear_for(&root);
    let deny = fire(
        json!({ "destDir": out_abs, "sources": [src("a.v")] }),
        7,
        Some("deny"),
    );
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
    assert!(!out_dir.join("a.v").exists());
    let sess = fire(
        json!({ "destDir": out_abs, "sources": [src("c.djs")] }),
        8,
        Some("session"),
    );
    assert_eq!(sess["ok"], json!(true), "{sess}");
    assert!(
        sess["result"]["written"][0]
            .as_str()
            .unwrap()
            .ends_with("/c.djs"),
        "written＝绝对斜杠: {}",
        sess["result"]
    );
    assert!(sess["result"]["outsideProject"].is_string(), "{sess}");
    assert!(out_dir.join("c.djs").is_file());
    assert!(
        !out_dir.join(".verilogviz.json").exists(),
        "工程外落点⛔ 落层表（工程内的账）"
    );
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"auto"}"#,
    )
    .unwrap();
    outside_session_clear_for(&root);
    let auto_deny = fire(
        json!({ "destDir": out_abs, "sources": [src("a.v")] }),
        9,
        Some("deny"),
    );
    assert_eq!(
        auto_deny["code"],
        json!("NOT_APPROVED"),
        "auto 破坏性＝逐枪点头，摇头⛔ 拷: {auto_deny}"
    );
    let auto_ok = fire(
        json!({ "destDir": out_abs, "sources": [src("a.v")] }),
        10,
        Some("allow"),
    );
    assert_eq!(auto_ok["ok"], json!(true), "auto 点头＝落: {auto_ok}");
    assert!(out_dir.join("a.v").is_file());
    // 档五（台账移交⑧）：跳目录闸两壳同批补——destDir 撞排除集当场 BAD_REQUEST、一颗不拷
    // （with_tail＝落点本身就是目录）；中间段撞同拒；段名是**整段相等**判（「distok」照进＝闸没按 substring 误伤）。
    // RT-33①：sources 在外的卡与这颗闸无关——full 档关掉卡，量的是跳目录本体。
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"full"}"#,
    )
    .unwrap();
    let excl = fire(
        json!({ "destDir": ".git", "sources": [src("a.v")] }),
        12,
        None,
    );
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "落进完整性目录竟放行＝幽灵档制造机（R474）: {excl}"
    );
    assert!(!root.join(".git").exists(), "拒了就不许落一颗");
    let mid = fire(
        json!({ "destDir": "in/.git", "sources": [src("a.v")] }),
        13,
        None,
    );
    assert_eq!(
        mid["code"],
        json!("BAD_REQUEST"),
        "中间段撞同拒（.git 段）: {mid}"
    );
    assert!(!root.join("in").join("dist").exists());
    std::fs::create_dir_all(root.join("distok")).unwrap();
    let okdir = fire(
        json!({ "destDir": "distok", "sources": [src("a.v")] }),
        14,
        None,
    );
    assert_eq!(
        okdir["ok"],
        json!(true),
        "整段相等判——「distok」该照进（闸⛔ 按 substring 误伤）: {okdir}"
    );
    // 档六：灾难级——非 full 档 BAD_ARGS（⛔ 进三选一）；RT-33①：sources 在外的卡同规矩——回 ask 档量
    std::fs::write(root.join(".vscode").join("settings.json"), r#"{}"#).unwrap();
    outside_session_clear_for(&root);
    let bad = fire(
        json!({ "destDir": "C:/Windows", "sources": [src("a.v")] }),
        11,
        None,
    );
    assert_eq!(bad["code"], json!("BAD_ARGS"), "灾难级目标当场拒: {bad}");
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&src_dir);
    let _ = std::fs::remove_dir_all(&out_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 13/13（compile.compileAndShow）：推 SPA 开编译画布——via:'path'＋open 缝真发；
/// 缺 path＝BAD_ARGS 诚实拒（桌面读不到活动编辑器，⛔ 猜）；api_rel 同判（空/绝对/穿越）；
/// 后缀与在场**不预检**（编译错误归画布报，两壳同脸——⛔ 发明桌面闸）。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；摘 open 那发＝writes 空＝本格红。
#[test]
fn compile_and_show_pushes_canvas_and_refuses_editor_default() {
    let root = std::env::temp_dir().join(format!(
        "vv-cshow-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
    let fire = |args: Value, id: u64| -> (Value, Vec<String>) {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        let out = serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "compile.compileAndShow", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap();
        (out, host.writes)
    };
    // 枪一：via:'path'＋open 缝真发到画布（src 原样＝api_rel 归一后的根相对名）；盘上一字节不动
    let (out, writes) = fire(json!({ "path": "top.v" }), 1);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert_eq!(
        out["result"],
        json!({ "via": "path" }),
        "回包脸只有 via: {out}"
    );
    assert!(
        writes.iter().any(|w| w == "top.v"),
        "open 缝没发到 top.v: {writes:?}"
    );
    // 枪二：缺 path＝BAD_ARGS 诚实拒（via:'activeEditor' 支在桌面没有对应物，⛔ 猜一颗）＋open ⛔ 发
    let (no, writes2) = fire(json!({}), 2);
    assert_eq!(no["code"], json!("BAD_ARGS"), "{no}");
    assert!(
        no["message"].as_str().unwrap().contains("读不到活动编辑器"),
        "诚实拒那句要说出为什么: {no}"
    );
    assert!(
        writes2 == vec!["compile.compileAndShow".to_string()],
        "拒单⛔ 推画布（writes 只剩分发登记那颗名）: {writes2:?}"
    );
    // 枪三：形状闸同 api_rel——空串/绝对形/盘符/`..` 穿越都 BAD_ARGS
    for bad in [
        "",
        "D:/x/top.v",
        "/posix/top.v",
        "../escape.v",
        "sub/../../escape.v",
    ] {
        let (b, _) = fire(json!({ "path": bad }), 3);
        assert_eq!(b["code"], json!("BAD_ARGS"), "坏形状 {bad:?} 该当场拒: {b}");
    }
    // 枪四：后缀与在场**不预检**——正本只走 relOrBadArgs（编译错误归画布报），幻影与域外后缀照样推
    for ok_path in ["ghost.v", "notes.txt"] {
        let (o, w) = fire(json!({ "path": ok_path }), 4);
        assert_eq!(o["ok"], json!(true), "幻影/域外名也推画布（两壳同脸）: {o}");
        assert!(w.iter().any(|x| x == ok_path));
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// §2.3 第二梯队 7/13（fs.delete）：先快照后删（工程内）／降级卡（快照不可用支）／随迁清／三档。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；留版缺槽/降级不弹/随迁漏清/档位下落错＝本格红。
#[test]
fn fs_delete_snapshots_then_deletes_and_cards_degraded() {
    let root = std::env::temp_dir().join(format!(
        "vv-fdel-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("dir1")).unwrap();
    std::fs::write(root.join("del.v"), "module del; endmodule").unwrap();
    std::fs::write(root.join("dir1").join("a.v"), "module a; endmodule").unwrap();
    std::fs::write(root.join("dir1").join("b.v"), "module b; endmodule").unwrap();
    std::fs::write(root.join("doc.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({
            "circuits": ["dir1"],
            "bindings": { "top.v::a1": "del.v", "top.v::a2": "dir1/a.v" },
            "roles": { "doc.djs": "circuit" }
        })
        .to_string(),
    )
    .unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.delete", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：文件删＝留版在先——回包 snapshot 是槽号；网里那版读得出原文；绑定值随清；roles 随清
    let out = fire(json!({ "uri": "del.v" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    let seq = out["result"]["snapshot"]
        .as_u64()
        .expect("工程内删＝留版槽号（⛔ null）");
    assert!(!root.join("del.v").exists(), "盘上没删");
    let slot = root
        .join(".vv")
        .join("snapshots")
        .join(seq.to_string())
        .join("del.v");
    assert_eq!(
        std::fs::read_to_string(&slot).unwrap(),
        "module del; endmodule",
        "网里那版就是原文（删错了退得回来）"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert!(
        meta["bindings"].get("top.v::a1").is_none(),
        "指向被删档的绑定没清: {meta}"
    );
    assert_eq!(
        meta["bindings"]["top.v::a2"],
        json!("dir1/a.v"),
        "别档的绑定⛔ 动: {meta}"
    );
    // 档二：目录删＝同一 seq 整树留版；前缀族群随清（值/键/circuits）
    let out2 = fire(json!({ "uri": "dir1" }), 2, None);
    let seq2 = out2["result"]["snapshot"].as_u64().unwrap();
    assert!(!root.join("dir1").exists(), "目录没删");
    assert_eq!(
        std::fs::read_to_string(
            root.join(".vv")
                .join("snapshots")
                .join(seq2.to_string())
                .join("dir1")
                .join("a.v")
        )
        .unwrap(),
        "module a; endmodule",
        "整树同一 seq 逐档留版"
    );
    let meta2: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert!(
        meta2["bindings"].get("top.v::a2").is_none(),
        "前缀族群的值没清: {meta2}"
    );
    assert_eq!(meta2["circuits"], json!([]), "circuits 族群没清: {meta2}");
    // 档三：.djs 删除＝roles 孤儿随清（桌面自家那本）
    let out3 = fire(json!({ "uri": "doc.djs" }), 3, None);
    assert_eq!(out3["ok"], json!(true));
    let meta3: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert!(
        meta3["roles"].get("doc.djs").is_none() || meta3.get("roles").is_none(),
        "删了文档留了角色＝孤儿: {meta3}"
    );
    // 档四：降级支——目录成员颗数超帽（401 > COPY_FILES_CAP 400）⇒ 警示卡；摇头＝NOT_APPROVED 盘上一字节不动；
    //   点头＝**无网**删＋snapshot:null＋snapshotDegraded 说透（降级那句「没有回退网兜底」必须是真的——
    //   ⛔ 喊了降级又悄悄留版＝假警示）。桌面网无单颗字节帽：大文件照留版（比扩展壳 2MB 帽更宽，在册分岔）。
    std::fs::create_dir_all(root.join("bigdir")).unwrap();
    for i in 0..=crate::protocol::COPY_FILES_CAP {
        std::fs::write(root.join("bigdir").join(format!("f{i}.v")), "").unwrap();
    }
    let deny = fire(json!({ "uri": "bigdir" }), 4, Some("deny"));
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "降级摇头: {deny}");
    assert!(
        root.join("bigdir").join("f0.v").is_file(),
        "摇头后盘上⛔ 动"
    );
    let ok4 = fire(json!({ "uri": "bigdir" }), 5, Some("allow"));
    assert_eq!(ok4["ok"], json!(true), "{ok4}");
    assert!(
        ok4["result"]["snapshot"].is_null()
            && ok4["result"]["snapshotDegraded"]
                .as_str()
                .unwrap()
                .contains("超帽"),
        "降级删＝没网兜＋degraded 说透（⛔ 静默）: {}",
        ok4["result"]
    );
    assert!(!root.join("bigdir").exists());
    // 档五：三档——工程外目标：ask 摇头⛔ 动；session 放行＋永久删＋snapshot 恒 null（网只兜工程内）＋outsideProject
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fdel-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    std::fs::write(outside_dir.join("x.v"), "module x; endmodule").unwrap();
    let out_abs = outside_dir.join("x.v").to_string_lossy().replace('\\', "/");
    outside_session_clear_for(&root);
    let deny5 = fire(json!({ "uri": out_abs }), 6, Some("deny"));
    assert_eq!(deny5["code"], json!("NOT_APPROVED"), "ask 摇头: {deny5}");
    assert!(outside_dir.join("x.v").is_file());
    let ok5 = fire(json!({ "uri": out_abs }), 7, Some("session"));
    assert_eq!(ok5["ok"], json!(true));
    assert!(
        ok5["result"]["snapshot"].is_null(),
        "工程外⛔ 留版（那颗⛔ 是这颗工程的账）: {}",
        ok5["result"]
    );
    assert!(ok5["result"]["outsideProject"]
        .as_str()
        .unwrap()
        .contains("x.v"));
    assert!(!outside_dir.join("x.v").exists());
    // 档六：拒单——幻影 NOT_FOUND／跳目录 BAD_REQUEST／缺参 BAD_ARGS
    let ghost = fire(json!({ "uri": "ghost.v" }), 8, None);
    assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
    let excl = fire(json!({ "uri": ".git" }), 9, None);
    assert_eq!(
        excl["code"],
        json!("BAD_REQUEST"),
        "删完整性目录当场拒（R474）: {excl}"
    );
    let missing = fire(json!({}), 10, None);
    assert_eq!(missing["code"], json!("BAD_ARGS"), "{missing}");
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 6/13（fs.move）：(n) 去重／自环拒／原地 no-op／随迁／三档（src+destDir 双域）。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；去重错/自环漏/no-op 白跑/随迁漏＝本格红。
#[test]
fn fs_move_dedups_and_gates_both_ends() {
    let root = std::env::temp_dir().join(format!(
        "vv-fmv-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("dst")).unwrap();
    std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
    std::fs::write(root.join("dst").join("a.v"), "module olda; endmodule").unwrap(); // 占位 ⇒ (2) 顺延
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({ "bindings": { "top.v::a1": "a.v" } }).to_string(),
    )
    .unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.move", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：文件跨目录移＋重名顺延——落进 dst/a (2).v；绑定值随迁到新位
    let out = fire(json!({ "src": "a.v", "destDir": "dst" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"]
            .as_str()
            .unwrap()
            .ends_with("/dst/a (2).v"),
        "(n) 去重的终名只有实现知道: {}",
        out["result"]
    );
    assert!(
        root.join("dst").join("a (2).v").is_file() && !root.join("a.v").exists(),
        "盘上没搬对"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta["bindings"]["top.v::a1"],
        json!("dst/a (2).v"),
        "跨目录移绑定值没随迁: {meta}"
    );
    // 档二：原地 no-op——destDir＝源的父目录 ⇒ 回源址，盘上⛔ 多一颗顺延
    std::fs::write(root.join("stay.v"), "module stay; endmodule").unwrap();
    let no = fire(json!({ "src": "stay.v", "destDir": "" }), 2, None);
    assert_eq!(no["ok"], json!(true));
    assert!(
        no["result"]["uri"].as_str().unwrap().ends_with("/stay.v"),
        "原地＝回源址: {}",
        no["result"]
    );
    assert!(
        !root.join("stay (2).v").exists(),
        "原地移动造了颗顺延＝审查缺陷 #5 回来了"
    );
    // 档三：目录自环——把 dst 移进 dst/sub 形状的子目录当场拒
    std::fs::create_dir_all(root.join("ring").join("sub")).unwrap();
    let ring = fire(json!({ "src": "ring", "destDir": "ring/sub" }), 3, None);
    assert_eq!(
        ring["code"],
        json!("BAD_REQUEST"),
        "目录移进自己子树该拒: {ring}"
    );
    // 档四：幻影源 NOT_FOUND／幻影落点目录 NOT_FOUND／缺参 BAD_ARGS
    let ghost = fire(json!({ "src": "ghost.v", "destDir": "dst" }), 4, None);
    assert_eq!(ghost["code"], json!("NOT_FOUND"), "{ghost}");
    let ghostdir = fire(
        json!({ "src": "stay.v", "destDir": "no-such-dir" }),
        5,
        None,
    );
    assert_eq!(
        ghostdir["code"],
        json!("NOT_FOUND"),
        "落点目录不在: {ghostdir}"
    );
    let missing = fire(json!({ "src": "stay.v" }), 6, None);
    assert_eq!(missing["code"], json!("BAD_ARGS"), "缺 destDir: {missing}");
    // 档五：三档——工程外源移进工程（破坏性）：ask 拒绝⛔ 动盘；ask session 放行；auto 警示卡点头放行
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fmv-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    std::fs::write(outside_dir.join("in.v"), "module inn; endmodule").unwrap();
    let out_src = outside_dir
        .join("in.v")
        .to_string_lossy()
        .replace('\\', "/");
    outside_session_clear_for(&root);
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    let _ = std::fs::remove_file(root.join(".vscode").join("settings.json")); // ask 档
    let deny = fire(json!({ "src": out_src, "destDir": "dst" }), 7, Some("deny"));
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
    assert!(
        outside_dir.join("in.v").is_file(),
        "摇头后源还在（⛔ 动了）"
    );
    let ses = fire(
        json!({ "src": out_src, "destDir": "dst" }),
        8,
        Some("session"),
    );
    assert_eq!(ses["ok"], json!(true), "{ses}");
    assert!(
        ses["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .contains("dst/in.v"),
        "工程外源移进来＝产物标 outsideProject: {}",
        ses["result"]
    );
    assert!(
        root.join("dst").join("in.v").is_file() && !outside_dir.join("in.v").exists(),
        "盘账不对"
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队 5/13（fs.rename）：同目录改名＋全表层随迁＋roles 跟键＋**三档真消费**。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；随迁漏一路/拒单错/档位下落错/审计没记＝本格红。
#[test]
fn fs_rename_migrates_bindings_and_consumes_three_tiers() {
    let root = std::env::temp_dir().join(format!(
        "vv-fren-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("lib")).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    std::fs::write(root.join("lib").join("part.djs"), r#"{"cells":[]}"#).unwrap();
    // 根表：circuits 名单含 adder.v 与 lib；bindings 有指向 adder.v 的值与一颗宿主在 lib/ 里的前缀键；
    // roles 段放一颗 part.djs 的角色（桌面自家那本）
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({
            "circuits": ["adder.v", "lib"],
            "bindings": { "top.v::a1": "adder.v", "lib/part.djs::x": "lib/part.djs" },
            "roles": { "lib/part.djs": "circuit" }
        })
        .to_string(),
    )
    .unwrap();
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.rename", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 档一：文件改名——值随迁（顶层裸名）；circuits 精确名单随迁；roles 那颗不动（改的是 .v 不是文档）
    let out = fire(json!({ "uri": "adder.v", "newName": "sum.v" }), 1, None);
    assert_eq!(out["ok"], json!(true), "{out}");
    assert!(
        out["result"]["uri"].as_str().unwrap().ends_with("/sum.v"),
        "uri＝绝对斜杠形落点: {}",
        out["result"]
    );
    assert!(
        root.join("sum.v").is_file() && !root.join("adder.v").exists(),
        "盘上没搬"
    );
    let meta: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta["bindings"]["top.v::a1"],
        json!("sum.v"),
        "绑定值没随迁: {meta}"
    );
    assert_eq!(
        meta["circuits"],
        json!(["sum.v", "lib"]),
        "circuits 精确名单没随迁: {meta}"
    );
    assert_eq!(
        meta["roles"]["lib/part.djs"],
        json!("circuit"),
        "别档的 roles 不该被这颗动: {meta}"
    );
    // 档二：目录改名——前缀族群随迁（值/前缀键/circuits）；roles 的键是**本层相对名**＝跟着夹走天然正确，⛔ 改写
    let out2 = fire(json!({ "uri": "lib", "newName": "core" }), 2, None);
    assert_eq!(out2["ok"], json!(true), "{out2}");
    let meta2: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta2["bindings"]["core/part.djs::x"],
        json!("core/part.djs"),
        "前缀键宿主段没随迁: {meta2}"
    );
    assert_eq!(
        meta2["circuits"],
        json!(["sum.v", "core"]),
        "circuits 族群没随迁: {meta2}"
    );
    let core_meta: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("core").join(".verilogviz.json")).unwrap_or_default(),
    )
    .unwrap_or(json!({}));
    let _ = core_meta; // lib/ 没有自己的表（roles 在根表）——这颗只证明⛔ 凭空建表
    assert!(
        !root.join("core").join(".verilogviz.json").exists(),
        "目录改名⛔ 给夹里凭空建表"
    );
    // 档三：roles 跟键（文档自己改名）——把 core/part.djs 改名，同层 roles 键跟到芯名
    //   先把 roles 挪进夹里的表才像样：手工摆一颗 core/.verilogviz.json
    std::fs::write(
        root.join("core").join(".verilogviz.json"),
        json!({ "bindings": {}, "roles": { "part.djs": "circuit" } }).to_string(),
    )
    .unwrap();
    let out3 = fire(
        json!({ "uri": "core/part.djs", "newName": "chip.djs" }),
        3,
        None,
    );
    assert_eq!(out3["ok"], json!(true));
    let cmeta: Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("core").join(".verilogviz.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(
        cmeta["roles"]["chip.djs"],
        json!("circuit"),
        "roles 键没跟到芯名（画布会把这颗当 part）: {cmeta}"
    );
    assert!(
        cmeta["roles"].get("part.djs").is_none(),
        "旧键没摘: {cmeta}"
    );
    // 根表那两颗前缀键也跟着指到芯名（migrate_file_ref 全表扫）
    let meta3: Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(".verilogviz.json")).unwrap())
            .unwrap();
    assert_eq!(
        meta3["bindings"]["core/chip.djs::x"],
        json!("core/chip.djs"),
        "跨表精确身份没跟上: {meta3}"
    );
    // 档四：拒单四格——同名 BAD_REQUEST／占位 BAD_REQUEST／幻影 NOT_FOUND／缺参 BAD_ARGS（名册闸）
    let same = fire(json!({ "uri": "sum.v", "newName": "sum.v" }), 4, None);
    assert_eq!(same["code"], json!("BAD_REQUEST"), "同名: {same}");
    std::fs::write(root.join("occupied.v"), "").unwrap();
    let occ = fire(json!({ "uri": "sum.v", "newName": "occupied.v" }), 5, None);
    assert_eq!(occ["code"], json!("BAD_REQUEST"), "占位⛔ 静默顶替: {occ}");
    let ghost = fire(json!({ "uri": "ghost.v", "newName": "g2.v" }), 6, None);
    assert_eq!(ghost["code"], json!("NOT_FOUND"), "幻影: {ghost}");
    let missing = fire(json!({ "uri": "sum.v" }), 7, None);
    assert_eq!(missing["code"], json!("BAD_ARGS"), "缺 newName: {missing}");
    // 档五：三档实测读数（工程外目标）——另起一颗工程外目录当真目标
    let outside_dir = std::env::temp_dir().join(format!(
        "vv-fren-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside_dir).unwrap();
    std::fs::write(outside_dir.join("x.v"), "module x; endmodule").unwrap();
    let out_abs = outside_dir.join("x.v").to_string_lossy().replace('\\', "/");
    // ask＋拒绝 ⇒ NOT_APPROVED（文案与扩展壳同一句），盘上一字节不动
    outside_session_clear_for(&root);
    let deny = fire(json!({ "uri": out_abs, "newName": "y.v" }), 8, Some("deny"));
    assert_eq!(deny["ok"], json!(false));
    assert_eq!(deny["code"], json!("NOT_APPROVED"), "ask 摇头: {deny}");
    assert!(
        deny["message"]
            .as_str()
            .unwrap()
            .contains("工程外目标未获授权（ask 档＝每次询问）"),
        "拒单文案同判据: {}",
        deny["message"]
    );
    assert!(outside_dir.join("x.v").is_file(), "摇头后盘上⛔ 动");
    // ask＋本会话允许 ⇒ 放行＋会话旗记上；回包带 outsideProject；审计那行 verdict=approved 且 note 带「工程外：」
    let ses = fire(
        json!({ "uri": out_abs, "newName": "y.v" }),
        9,
        Some("session"),
    );
    assert_eq!(ses["ok"], json!(true), "本会话允许该放行: {ses}");
    assert!(
        ses["result"]["outsideProject"]
            .as_str()
            .unwrap()
            .ends_with("/y.v"),
        "outsideProject＝产物落点: {}",
        ses["result"]
    );
    assert!(outside_session_for(&root), "会话旗没记");
    assert!(outside_dir.join("y.v").is_file());
    let trace_dir = root.join(".vv").join("audit");
    let lines: Vec<Value> = std::fs::read_dir(&trace_dir)
        .unwrap()
        .flat_map(|e| {
            std::fs::read_to_string(e.unwrap().path())
                .unwrap_or_default()
                .lines()
                .map(|l| serde_json::from_str(l).unwrap_or(json!({})))
                .collect::<Vec<_>>()
        })
        .collect();
    let line9 = lines
        .iter()
        .filter(|l| l["tool"] == "fs.rename")
        .collect::<Vec<_>>();
    assert!(
        line9
            .iter()
            .any(|l| l["verdict"] == "approved"
                && l["note"].as_str().unwrap_or("").contains("工程外：")),
        "工程外点头那枪＝账上 approved＋note 工程外（回放得出来）: {lines:?}"
    );
    // 会话旗生效 ⇒ 同 root 下一枪 ask 档读成 auto（破坏性⇒警示卡；预置 allow 放行）
    std::fs::write(outside_dir.join("m.v"), "module m; endmodule").unwrap();
    let m_abs = outside_dir.join("m.v").to_string_lossy().replace('\\', "/");
    let auto_shot = fire(json!({ "uri": m_abs, "newName": "n.v" }), 10, Some("allow"));
    assert_eq!(
        auto_shot["ok"],
        json!(true),
        "会话旗在位＝auto 档警示卡点头放行: {auto_shot}"
    );
    // full 档（写设置）＋灾难级 ⇒ 闸⛔ 拦（黑名单只对 ask/auto 生效）——落点不在盘＝NOT_FOUND（证明闸放了行）
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode").join("settings.json"),
        r#"{"verilogViz.mcp.allowOutsideProject":"full"}"#,
    )
    .unwrap();
    outside_session_clear_for(&root);
    let full_disaster = fire(
        json!({ "uri": "D:/no-such-dir-zzz/q.v", "newName": "r.v" }),
        11,
        Some("deny"),
    );
    assert_eq!(
        full_disaster["code"],
        json!("NOT_FOUND"),
        "full 档黑名单不拦（闸放行后才撞 NOT_FOUND；预置 deny 没机会说话）: {full_disaster}"
    );
    // ask 档（摘掉设置）＋灾难级 ⇒ BAD_ARGS 当场（卡都不弹）
    std::fs::write(root.join(".vscode").join("settings.json"), "{}").unwrap();
    let ask_disaster = fire(json!({ "uri": "C:/", "newName": "q" }), 12, Some("session"));
    assert_eq!(
        ask_disaster["code"],
        json!("BAD_ARGS"),
        "ask 档灾难级当场拒: {ask_disaster}"
    );
    assert!(
        ask_disaster["message"]
            .as_str()
            .unwrap()
            .contains("灾难级目标"),
        "灾难级文案: {}",
        ask_disaster["message"]
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside_dir);
    outside_session_clear_for(&root);
}

/// §2.3 第二梯队·权限对齐批：工程外三档闸的行为格。正本＝扩展壳 toolRegistry.ts 的
/// outsidePermNow／disasterDirOf／argUriScopeOf／approvalWhen 四件。反向自证：档位读错／黑名单漏／
/// 折叠错／会话旗不记／永久写不落／下落错——都在本格红；端到端（某颗真工具走它）随 fs 八颗逐颗上桌钉。
#[test]
fn outside_gate_three_tiers_behave() {
    let root = std::env::temp_dir().join(format!(
        "vv-og-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::create_dir_all(root.join("in")).unwrap();
    let settings = root.join(".vscode").join("settings.json");
    let set_perm = |body: Option<&str>| {
        match body {
            Some(b) => std::fs::write(&settings, b).unwrap(),
            None => {
                let _ = std::fs::remove_file(&settings);
            }
        }
        outside_session_clear_for(&root);
    };
    // ① 档位读法（outsidePermNow 镜像）：未设置/false/脏值→ask；auto→auto；full→full；
    // 旧布尔 true→**auto**（RT-36① 改判：映 full＝灾难级黑名单被旧档静默解开）；会话旗→auto
    set_perm(None);
    assert_eq!(
        outside_perm_now(&root),
        OutsidePerm::Ask,
        "未设置＝ask（缺省每次询问）"
    );
    for (body, want) in [
        (
            r#"{"verilogViz.mcp.allowOutsideProject": false}"#,
            OutsidePerm::Ask,
        ),
        (
            r#"{"verilogViz.mcp.allowOutsideProject": 42}"#,
            OutsidePerm::Ask,
        ),
        (
            r#"{"verilogViz.mcp.allowOutsideProject": "auto"}"#,
            OutsidePerm::Auto,
        ),
        (
            r#"{"verilogViz.mcp.allowOutsideProject": "full"}"#,
            OutsidePerm::Full,
        ),
        (
            r#"{"verilogViz.mcp.allowOutsideProject": true}"#,
            OutsidePerm::Auto,
        ),
        (
            r#"{"verilogViz":{"mcp":{"allowOutsideProject":"auto"}}}"#,
            OutsidePerm::Auto,
        ),
    ] {
        set_perm(Some(body));
        assert_eq!(outside_perm_now(&root), want, "档位读法漂了: {body}");
    }
    set_perm(None);
    outside_session_mark(&root);
    assert_eq!(
        outside_perm_now(&root),
        OutsidePerm::Auto,
        "会话旗＝本会话内等效 auto"
    );
    outside_session_clear_for(&root);

    // ② 黑名单（disasterDirOf 镜像）：盘符根等值／系统目录等值或之下／主目录根等值；常用目录放行
    assert!(
        disaster_dir_of("D:").is_some() && disaster_dir_of("d:/").is_some(),
        "盘符根本身（大小写/尾斜杠同挡）"
    );
    assert!(
        disaster_dir_of("D:/Users/me/Desktop").is_none(),
        "桌面照常放行（用户原话）"
    );
    if let Ok(sr) = std::env::var("SystemRoot") {
        let sr = sr.replace('\\', "/");
        assert!(disaster_dir_of(&sr).is_some(), "系统目录等值");
        assert!(
            disaster_dir_of(&format!("{sr}/System32")).is_some(),
            "系统目录之下"
        );
        assert!(
            disaster_dir_of(&format!("{sr}x")).is_none(),
            "前缀相邻但不是之下（{sr}x）"
        );
    }
    // ③ 分域折叠（argUriScopeOf 镜像）：根相对／根内绝对→内；根外绝对／.. 穿越→外（rel＝绝对形状）
    let in_rel = arg_uri_scope(&root, "in/a.v");
    assert!(
        !in_rel.outside && in_rel.rel == "in/a.v",
        "根相对: {}",
        in_rel.rel
    );
    let root_abs = format!("{}/in/b.v", root.to_string_lossy().replace('\\', "/"));
    let in_abs = arg_uri_scope(&root, &root_abs);
    assert!(
        !in_abs.outside && in_abs.rel == "in/b.v",
        "根内绝对形折回根相对: {}",
        in_abs.rel
    );
    let out_abs = arg_uri_scope(&root, "D:/elsewhere/x.v");
    assert!(
        out_abs.outside && out_abs.rel == "D:/elsewhere/x.v",
        "根外绝对: {}",
        out_abs.rel
    );
    let esc = arg_uri_scope(&root, "../escape/v.v");
    assert!(esc.outside, "穿越＝工程外: {}", esc.rel);
    let fileuri = arg_uri_scope(&root, "file:///D:/elsewhere/y.v");
    assert!(
        fileuri.outside && fileuri.rel == "D:/elsewhere/y.v",
        "file: uri 形: {}",
        fileuri.rel
    );
    let stub = arg_uri_scope(&root, "/d:/elsewhere/z.v");
    assert!(
        stub.outside && stub.rel == "d:/elsewhere/z.v",
        "/d:/ 桩形剥前导斜杠: {}",
        stub.rel
    );

    // ④ 闸的下落（targets 册＋三档）——工具面问 fs.rename（uri，破坏性）
    let deny = |_f: &Value, _o: &str, _k: AskKind| "deny".to_string();
    // 全内 ⇒ Some 但 outside 子集空、卡免（臂拿折叠干活——闸折一遍臂⛔ 再折）
    set_perm(Some(r#"{"verilogViz.mcp.allowOutsideProject": "full"}"#));
    let inside = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "in/a.v", "newName": "b.v" }),
        &deny,
    )
    .unwrap()
    .unwrap();
    assert!(
        inside.outside().is_empty()
            && !inside.approved_by_card
            && inside.scope_of("uri").unwrap().rel == "in/a.v",
        "工程内闸不收卡但折叠照交（臂要用）: {inside:?}"
    );
    // full 档：直放不弹票；黑名单也不拦（用户原话「完全无限制」）
    let full = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &deny,
    )
    .unwrap()
    .unwrap();
    assert!(
        !full.approved_by_card && full.outside().len() == 1,
        "full＝全放只记审计（卡免）"
    );
    let full_disaster = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/", "newName": "q" }),
        &deny,
    )
    .unwrap();
    assert!(full_disaster.is_some(), "full 档黑名单不拦");
    // RT-36①（红队第六批穿透）：旧布尔 true＝映 auto ⛔ full——灾难级黑名单照咬（映 full 的岁月
    // 这枪直放＝打主目录根本身真建成那条链的正脸），普通工程外面按 auto 走（放行面没缩）
    set_perm(Some(r#"{"verilogViz.mcp.allowOutsideProject": true}"#));
    let legacy_dis = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/", "newName": "q" }),
        &deny,
    )
    .unwrap_err();
    assert!(
        legacy_dis.starts_with("[API_BAD_ARGS]") && legacy_dis.contains("灾难级目标"),
        "旧布尔 true 撞灾难级照样当场 BAD_ARGS: {legacy_dis}"
    );
    let legacy_norm = outside_gate(
        &root,
        "fs.createFile",
        &json!({ "dir": "D:/scratch", "name": "x.v" }),
        &deny,
    )
    .unwrap()
    .unwrap();
    assert!(
        !legacy_norm.approved_by_card && legacy_norm.outside().len() == 1,
        "旧布尔 true＝auto 的放行面：非破坏直放不弹票: {legacy_norm:?}"
    );
    // ask 档：灾难级⛔ 进弹窗（当场 BAD_ARGS；预置 deny 也轮不到它答）
    set_perm(None);
    let dis = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/", "newName": "q" }),
        &deny,
    )
    .unwrap_err();
    assert!(
        dis.starts_with("[API_BAD_ARGS]") && dis.contains("灾难级目标"),
        "灾难级拒单文案同判据: {dis}"
    );
    // ask＋拒绝 ⇒ NOT_APPROVED（文案与扩展壳同一句）
    let no = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &deny,
    )
    .unwrap_err();
    assert!(
        no.starts_with("[API_NOT_APPROVED]")
            && no.contains("工程外目标未获授权（ask 档＝每次询问）"),
        "ask 拒单文案: {no}"
    );
    // ask＋本会话允许 ⇒ 放行＋记会话旗（同一 root 下一枪读成 auto）
    let ses = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &|_, _, _| "session".into(),
    )
    .unwrap()
    .unwrap();
    assert!(
        ses.approved_by_card && outside_session_for(&root),
        "本会话允许＝记会话旗"
    );
    assert_eq!(
        outside_perm_now(&root),
        OutsidePerm::Auto,
        "下一枪现读＝auto"
    );
    outside_session_clear_for(&root);
    // ask＋永久允许 ⇒ 放行＋设置落 auto（缺档＝建最小档；下一枪不弹）
    let per = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &|_, _, _| "permanent".into(),
    )
    .unwrap()
    .unwrap();
    assert!(per.approved_by_card, "永久允许＝放行");
    assert_eq!(
        crate::protocol::raw_vv_setting(&root, "mcp.allowOutsideProject"),
        Some(json!("auto")),
        "永久允许没写进设置"
    );
    assert_eq!(
        outside_perm_now(&root),
        OutsidePerm::Auto,
        "永久写后下一枪＝auto"
    );
    // 永久写失败（坏档）⇒ HANDLER_ERROR 且本次也未放行（扩展壳同码同下落）
    set_perm(None);
    std::fs::write(&settings, "{ broken").unwrap();
    let bad = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &|_, _, _| "permanent".into(),
    )
    .unwrap_err();
    assert!(
        bad.starts_with("[API_HANDLER_ERROR]") && bad.contains("永久允许的设置写入失败"),
        "写失败的下落: {bad}"
    );
    // auto 档：破坏性（rename）逐枪点头；非破坏（createFile 的 dir）直做不弹
    set_perm(Some(r#"{"verilogViz.mcp.allowOutsideProject": "auto"}"#));
    let auto_deny = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &deny,
    )
    .unwrap_err();
    assert!(
        auto_deny.starts_with("[API_NOT_APPROVED]") && auto_deny.contains("用户未批准"),
        "auto 破坏性摇头: {auto_deny}"
    );
    let auto_ok = outside_gate(
        &root,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &|_, _, k| {
            assert!(
                matches!(k, AskKind::OutsideBinary),
                "auto 档是二值警示卡不是三选一"
            );
            "allow".into()
        },
    )
    .unwrap()
    .unwrap();
    assert!(auto_ok.approved_by_card, "auto 破坏性点头＝放行");
    let auto_free = outside_gate(
        &root,
        "fs.createFile",
        &json!({ "dir": "D:/scratch", "name": "n.v" }),
        &|_, _, _| panic!("非破坏颗 auto 档⛔ 弹票"),
    )
    .unwrap()
    .unwrap();
    assert!(
        !auto_free.approved_by_card,
        "auto 非破坏＝直做（审计＋提示照走）"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// RT-33①（红队 2026-11-08）：fs.import 的 `sources` 从此过闸——旧判词「sources 天然在外＝语义本身」
/// ＝任意盘档零审批拷进工程再被 res.readProjectFile 读回（审计 MAC 钥匙被整颗搬走的实证链）。
/// 钉：工程外源 ask 档必上卡（摇头＝NOT_APPROVED 一颗不拷）；工程内源免卡；空 sources 免卡（差分台
/// `fs.import.badtype-exts` 案的下落不变）；反向自证＝名册摘掉 sources 那行＝「必上卡」格红。
#[test]
fn fs_import_sources_from_outside_now_face_the_card() {
    let root = std::env::temp_dir().join(format!(
        "vv-rt33-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let outside = std::env::temp_dir().join(format!(
        "vv-rt33-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("in")).unwrap();
    std::fs::create_dir_all(root.join("parts")).unwrap(); // 落点目录要在（拷臂⛔ 替调用方建目录——正本同形）
    std::fs::create_dir_all(&outside).unwrap();
    std::fs::write(root.join("in/already.v"), "module already; endmodule\n").unwrap();
    let key_like = outside.join("audit-mac.key");
    std::fs::write(&key_like, "0123456789abcdef0123456789abcdef").unwrap();
    let key_abs = key_like.to_string_lossy().replace('\\', "/");

    // ① 工程内源：免卡直拷（同工程内搬家不是外泄）
    let no_card = fs_import_tool(
        &root,
        &json!({ "destDir": "parts", "sources": ["in/already.v"] }),
        &|_| {},
        &|_, _, _| panic!("工程内源⛔ 上卡"),
    )
    .unwrap();
    assert!(
        no_card.0["written"]
            .as_array()
            .unwrap()
            .iter()
            .any(|w| w.as_str().unwrap_or("").ends_with("already.v")),
        "工程内源没拷成: {}",
        no_card.0
    );
    assert!(!no_card.1, "免卡枪⛔ 挂 approved 账");

    // ② 工程外源（默认 ask 档）：摇头＝NOT_APPROVED＋一颗不拷；卡面 display 要点名那颗源
    // （exts:["key"]＝让域滤放行它——红队那条链就是这么点的名；闸在域滤前面，卡照上）
    let seen = std::cell::RefCell::new(String::new());
    let denied = fs_import_tool(
        &root,
        &json!({ "destDir": "parts", "sources": [key_abs], "exts": ["key"] }),
        &|_| {},
        &|_f, display, k| {
            assert!(matches!(k, AskKind::OutsideThree), "ask 档＝三选一卡");
            *seen.borrow_mut() = display.to_string();
            "deny".into()
        },
    )
    .unwrap_err();
    assert!(denied.contains("NOT_APPROVED"), "摇头该拒: {denied}");
    assert!(
        seen.borrow().contains("audit-mac.key"),
        "卡面没点名那颗源: {}",
        seen.borrow()
    );
    assert!(
        !root.join("parts").join("audit-mac.key").exists(),
        "拒了还落盘＝闸在拷后"
    );

    // ③ 点头（本会话允许）＝拷成＋卡账挂 approved
    let oked = fs_import_tool(
        &root,
        &json!({ "destDir": "parts", "sources": [key_abs], "exts": ["key"] }),
        &|_| {},
        &|_, _, _| "session".into(),
    )
    .unwrap();
    assert!(oked.1, "卡上点来的放行＝approved 账维");
    assert!(
        root.join("parts").join("audit-mac.key").exists(),
        "点了头就要真拷成"
    );
    outside_session_clear_for(&root);

    // ④ 空 sources＝免卡（差分台 badtype-exts 案的下落不变）
    let empty_ok = fs_import_tool(
        &root,
        &json!({ "destDir": "parts", "sources": [], "exts": ["v"] }),
        &|_| {},
        &|_, _, _| panic!("空 sources ⛔ 上卡"),
    )
    .unwrap();
    assert_eq!(empty_ok.0["written"], json!([]));
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside);
}

/// 三颗小修同批（2026-11-08 指挥派单）：
/// ① createFile 父目录缺失＝明确拒（NOT_FOUND＋指给 fs.createFolder）——钉死「⛔ 隐式建夹」；
/// ② 路径被文件挡＝BAD_REQUEST 点名第几段（dir 整段是文件／name 中间段是文件两路同尺，
///    ⛔ 拿 os error 折 HANDLER_ERROR 顶缸）；
/// ③ bindings.set 空 celltype（含全空白）＝BAD_ARGS——收空键＝往表里塞惰性垃圾。
/// 反向自证：②摘掉分段点名支＝「点名」格红；③摘掉空串判＝「空键」格红。
#[test]
fn createfile_parent_refusal_and_blocked_segment_naming_and_bindings_set_rejects_empty_celltype() {
    let root = std::env::temp_dir().join(format!(
        "vv-3small-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let nopush = |_: &str| {};
    let no_ask = |_: &Value, _: &str, _: AskKind| panic!("工程内直做⛔ 弹卡");

    // ① 父目录缺失＝NOT_FOUND＋指路（钉死「⛔ 隐式建夹」——盘上一颗都不能多）
    let e1 = fs_create_file_tool(
        &root,
        &json!({ "name": "x.v", "dir": "nope" }),
        &nopush,
        &no_ask,
    )
    .unwrap_err();
    assert!(
        e1.contains("NOT_FOUND") && e1.contains("fs.createFolder"),
        "缺父目录＝明确拒＋指路: {e1}"
    );
    assert!(!root.join("nope").exists(), "拒了还建夹＝隐式建夹回潮");

    // ②a dir 整段是文件
    std::fs::write(root.join("afile"), "x").unwrap();
    let e2 = fs_create_file_tool(
        &root,
        &json!({ "name": "y.v", "dir": "afile" }),
        &nopush,
        &no_ask,
    )
    .unwrap_err();
    assert!(
        e2.contains("BAD_REQUEST") && e2.contains("是**文件**不是目录"),
        "dir 是文件＝点名说清: {e2}"
    );
    // ②b name 中间段是文件（'blk/inner.v' 而 blk 是文件）＝点名第几段
    std::fs::write(root.join("blk"), "x").unwrap();
    let e3 = fs_create_file_tool(&root, &json!({ "name": "blk/inner.v" }), &nopush, &no_ask)
        .unwrap_err();
    assert!(
        e3.contains("BAD_REQUEST")
            && e3.contains("第 1 段「blk」")
            && e3.contains("是文件不是目录"),
        "中间段被挡＝点名第几段: {e3}"
    );
    assert!(!root.join("blk/inner.v").exists(), "拒了还落盘");
    // ②c 好路径照建（闸没误伤）：'okdir/inner.v' 缺省建中间夹
    let ok2 =
        fs_create_file_tool(&root, &json!({ "name": "okdir/inner.v" }), &nopush, &no_ask).unwrap();
    assert!(
        root.join("okdir").join("inner.v").exists(),
        "好路径照建: {}",
        ok2.0
    );
    // ②d dir 与 name 重复前缀（2026-12-08 真机：microcomputer + microcomputer/microcpu.v
    //     落成 microcomputer/microcomputer/microcpu.v 空壳）＝BAD_REQUEST 点名，⛔ 静默嵌套
    std::fs::create_dir_all(root.join("microcomputer")).unwrap();
    let e4 = fs_create_file_tool(
        &root,
        &json!({ "name": "microcomputer/microcpu.v", "dir": "microcomputer" }),
        &nopush,
        &no_ask,
    )
    .unwrap_err();
    assert!(
        e4.contains("BAD_REQUEST") && e4.contains("重复嵌套"),
        "dir/name 重复前缀＝点名拒: {e4}"
    );
    assert!(
        !root.join("microcomputer/microcomputer/microcpu.v").exists(),
        "拒了还落盘（幽灵嵌套档）"
    );

    // ③ bindings.set 空 celltype（设值支／删键支／全空白三形同拒；正常名照收照落表）
    let b1 = crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "", "part": "sub.djs" }),
        ("agent", "mcp"),
    )
    .unwrap_err();
    assert!(b1.contains("[API_BAD_ARGS]"), "空 celltype 设值＝拒: {b1}");
    let b2 = crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "" }),
        ("agent", "mcp"),
    )
    .unwrap_err();
    assert!(
        b2.contains("[API_BAD_ARGS]"),
        "空 celltype 删键＝同拒: {b2}"
    );
    let b3 = crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "   ", "part": "sub.djs" }),
        ("agent", "mcp"),
    )
    .unwrap_err();
    assert!(b3.contains("[API_BAD_ARGS]"), "全空白 celltype＝同拒: {b3}");
    crate::protocol::bindings_set_at(
        &root,
        &nopush,
        json!({ "celltype": "U1", "part": "sub.djs" }),
        ("agent", "mcp"),
    )
    .expect("正常名照收");
    let table = std::fs::read_to_string(root.join(".verilogviz.json")).unwrap();
    assert!(
        table.contains("U1") && !table.contains("\"\""),
        "正常键落表＋空键⛔ 落表: {table}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// P1-①（会话授权跨工程泄漏）的根绑注入口径：A 根点过「本会话允许」⇒ 同进程换到 B 根，
/// B 的工程外写面**必须重新弹卡**（旧形进程级 AtomicBool＝允许票漏进第二颗工程）。
/// 反向自证：摘掉 `outside_session_for` 的比根半步（回进程级）＝B 枪被放行＝本格红。
#[test]
fn outside_session_grant_does_not_leak_across_roots() {
    let root_a = std::env::temp_dir().join(format!(
        "vv-leak-a-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let root_b = std::env::temp_dir().join(format!(
        "vv-leak-b-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root_a).unwrap();
    std::fs::create_dir_all(&root_b).unwrap();
    // A 根：ask 档三选一点「本会话允许」⇒ 放行＋旗记在 A 名下；A 的下一枪现读 auto
    let ses = outside_gate(
        &root_a,
        "fs.rename",
        &json!({ "uri": "D:/scratch/x.v", "newName": "y.v" }),
        &|_, _, _| "session".into(),
    )
    .unwrap()
    .unwrap();
    assert!(
        ses.approved_by_card && outside_session_for(&root_a),
        "A 根会话旗没记上"
    );
    assert_eq!(
        outside_perm_now(&root_a),
        OutsidePerm::Auto,
        "A 根下一枪应读成 auto"
    );
    // B 根：同进程、同一颗进程内旗——B 没点过头 ⇒ 仍 ask，预置摇头必须 NOT_APPROVED（泄漏的旧形会直放）
    assert!(!outside_session_for(&root_b), "B 根不该看见 A 的允许票");
    assert_eq!(
        outside_perm_now(&root_b),
        OutsidePerm::Ask,
        "B 根应仍是 ask（泄漏＝auto）"
    );
    let deny_b = outside_gate(
        &root_b,
        "fs.rename",
        &json!({ "uri": "D:/scratch/z.v", "newName": "w.v" }),
        &|_, _, _| "deny".into(),
    )
    .unwrap_err();
    assert!(
        deny_b.starts_with("[API_NOT_APPROVED]"),
        "B 根必须重新弹卡（A 的票漏过来了）: {deny_b}"
    );
    // B 自己点过「本会话允许」⇒ B 也放行——旗按根各记各的，⛔ 互踩
    let ses_b = outside_gate(
        &root_b,
        "fs.rename",
        &json!({ "uri": "D:/scratch/z.v", "newName": "w.v" }),
        &|_, _, _| "session".into(),
    )
    .unwrap()
    .unwrap();
    assert!(
        ses_b.approved_by_card && outside_session_for(&root_b),
        "B 自己的票该认"
    );
    outside_session_clear_for(&root_a);
    outside_session_clear_for(&root_b);
    let _ = std::fs::remove_dir_all(&root_a);
    let _ = std::fs::remove_dir_all(&root_b);
}

/// P1-②（junction/symlink 绕过）的注入口径：根内 junction 指向根外 ⇒ **已在盘上**的目标按真路径
/// 重判——ask 档 createFile dir=linkdir 预置 deny 必须 NOT_APPROVED（修前按工程内直放＝⛔ 弹卡）；
/// session 放行后落点在真目标里（写走字面路径＝OS 解析链接，判域却按真路径收了三档）；
/// 链接本体 rename 也吃卡（保守边在册）；junction 指灾难级 ⇒ BAD_ARGS（⛔ 进三选一）。
/// 反向自证：摘掉 canonicalize 半步＝deny 枪被直放＝本格红。写面（目标不在盘上）保持现判据。
#[cfg(windows)]
#[test]
fn junction_inside_root_is_judged_by_its_real_target() {
    let root = std::env::temp_dir().join(format!(
        "vv-junc-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let out_dir = std::env::temp_dir().join(format!(
        "vv-junc-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::create_dir_all(&out_dir).unwrap();
    // 起真 junction（mklink /J ⛔ 要管理员——junction 与 symlink 的权限不是一档）
    let link = root.join("linkdir");
    let st = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(&link)
        .arg(&out_dir)
        .status()
        .expect("mklink 起不了");
    assert!(
        st.success(),
        "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）"
    );
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.createFile", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 修后：dir=linkdir（在盘的 junction）按真路径算工程外——ask deny ⇒ NOT_APPROVED（修前直放）
    outside_session_clear_for(&root);
    let deny = fire(json!({ "name": "e.v", "dir": "linkdir" }), 1, Some("deny"));
    assert_eq!(
        deny["code"],
        json!("NOT_APPROVED"),
        "junction 指向根外必须吃三档卡: {deny}"
    );
    assert!(!out_dir.join("e.v").exists(), "摇头后盘上一字节不动");
    // session 放行 ⇒ 落点在真目标里＋outsideProject 标着
    let ok = fire(
        json!({ "name": "e.v", "dir": "linkdir" }),
        2,
        Some("session"),
    );
    assert_eq!(ok["ok"], json!(true), "{ok}");
    assert!(
        out_dir.join("e.v").is_file(),
        "放行后落在真目标里（字面路径经链接落盘）"
    );
    assert!(
        ok["result"]["outsideProject"].is_string(),
        "工程外标记: {}",
        ok["result"]
    );
    // 链接本体 rename 也吃卡（保守边在册：⛔ 分「操作碰不碰内容」＝第二份判据的开始）
    let mut host2 = FacesHost {
        allow: true,
        root: root.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: Some("deny".to_string()),
    };
    let deny2: Value = serde_json::from_str(&handle_line(&root, &json!({ "id": 3, "tool": "fs.rename", "args": { "uri": "linkdir", "newName": "renamed" } }).to_string(), &mut host2)).unwrap();
    assert_eq!(
        deny2["code"],
        json!("NOT_APPROVED"),
        "链接本体也吃卡（保守边）: {deny2}"
    );
    assert!(out_dir.exists(), "摇头后真目标原样");
    // 灾难级：junction 指向系统目录 ⇒ BAD_ARGS（⛔ 进三选一弹窗）
    let winlink = root.join("winlink");
    let st2 = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(&winlink)
        .arg(r"C:\Windows")
        .status()
        .unwrap();
    assert!(st2.success());
    let dis = fire(json!({ "name": "x.v", "dir": "winlink" }), 4, None);
    assert_eq!(
        dis["code"],
        json!("BAD_ARGS"),
        "junction 指灾难级＝当场拒（允许票开不到灾难级）: {dis}"
    );
    let _ = std::fs::remove_dir_all(&root); // junction 本体 remove_dir_all 只摘链接⛔ 跟进去
    let _ = std::fs::remove_dir_all(&out_dir);
}

/// A2 批（2026-11-08）父链补齐的钉子：目标自己**不在盘上**（写面常态）时沿父链找最深在盘层——
/// 「linkdir/deep/e.v」字面全在根里，真落点经 junction 在工程外 ⇒ ask deny＝NOT_APPROVED
/// （修前＝字面判工程内直放＝穿透；红队卷宗横切③登记的「写面父链」那扇门）。
/// 反向自证：把 arg_uri_scope 的父链 walk 摘掉（退回只判目标自己）＝deny 枪被直放＝本格红。
#[cfg(windows)]
#[test]
fn junction_parent_chain_caught_when_target_not_on_disk() {
    let root = std::env::temp_dir().join(format!(
        "vv-juncp-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let out_dir = std::env::temp_dir().join(format!(
        "vv-juncp-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::create_dir_all(&out_dir).unwrap();
    let link = root.join("linkdir");
    let st = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(&link)
        .arg(&out_dir)
        .status()
        .expect("mklink 起不了");
    assert!(
        st.success(),
        "mklink /J 失败（这台机器连 junction 都不让建＝这格没法真打）"
    );
    let fire = |args: Value, id: u64, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": id, "tool": "fs.createFile", "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    // 目标不在盘：dir=linkdir/deep（deep 还没生出来）——deny ⇒ NOT_APPROVED（修前直放穿透）
    outside_session_clear_for(&root);
    let deny = fire(
        json!({ "name": "e.v", "dir": "linkdir/deep" }),
        1,
        Some("deny"),
    );
    assert_eq!(
        deny["code"],
        json!("NOT_APPROVED"),
        "父链经 junction＝要吃三档卡: {deny}"
    );
    assert!(
        !out_dir.join("deep").join("e.v").exists(),
        "摇头后工程外一颗不动"
    );
    // session 放行 ⇒ 落点在真目标里＋outsideProject 标着——卡接住＝用户说了算的姿态不变。
    // （⚠ fs.createFile 对「目录不在盘」另有 NOT_FOUND 专拒＝它吃不了这格；放行腿换 fs.createFolder——
    //   同一颗 arg_uri_scope 父链判据，目标同样不在盘。）
    let mut host2 = FacesHost {
        allow: true,
        root: root.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: Some("session".to_string()),
    };
    let ok: Value = serde_json::from_str(&handle_line(&root, &json!({ "id": 2, "tool": "fs.createFolder", "args": { "dir": "linkdir/deep2", "name": "sub" } }).to_string(), &mut host2)).unwrap();
    assert_eq!(ok["ok"], json!(true), "{ok}");
    assert!(
        out_dir.join("deep2").join("sub").is_dir(),
        "放行后落在真目标里（字面路径经链接落盘）"
    );
    assert!(
        ok["result"]["outsideProject"].is_string(),
        "工程外标记: {}",
        ok["result"]
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&out_dir);
}

/// 深度测试·面①（全工具面端到端＋边界三连·名册驱动机械扫射，⛔ 逐颗手写判据）：
/// 每颗在册工具打三枪——① 正常（desktopReplyFaces 名册的 args/seed）⇒ ok:true；
/// ② 类型打歪（mcpArgTypes 册第一颗 string 路径塞数字）⇒ BAD_ARGS 且信封 code/message/hint/traceId 齐；
/// ③ 必填缺参（名册非空颗）⇒ BAD_ARGS「缺必填实参」。outside_targets_of 在册颗补第四枪＝工程外
/// deny ⇒ NOT_APPROVED（三档消费的一格）。host.* 四颗 AppHandle 绑定的＝名册在册排除（faces 同口径）；
/// sys.exec 走真臂（run_shell＝生产那颗，命令是无害 echo）。耗时 µs 逐行打印＝报告证据，断言才是判据。
/// 反向自证：摘掉②的类型闸＝全册 40 颗的 BAD_ARGS 行全变 ok＝本格红（与 mcpArgTypes 尺同族）。
#[test]
fn deep_sweep_boundary_trio_all_tools() {
    let _coord = crate::user_tools::TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner()); // 同上：user.* 五颗的种子/真装动全进程册
    use std::time::Instant;
    struct SweepHost {
        inner: FacesHost,
    }
    impl BridgeHost for SweepHost {
        fn approval(&mut self, t: &str, f: &Value, d: Option<&Value>) -> bool {
            self.inner.approval(t, f, d)
        }
        fn current_doc(&self) -> Option<String> {
            None
        }
        fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
            if t == "sys.exec" {
                return run_shell(&self.inner.root, a).map(|v| (v, false));
            }
            self.inner.write_tool(t, a)
        }
    }
    let fx: Value =
        serde_json::from_str(include_str!("../../shared/desktopReplyFaces.json")).unwrap();
    let entries = fx["tools"].as_array().unwrap();
    let roster: std::collections::HashMap<String, Vec<(String, String)>> =
        crate::gates::mcp_arg_types_roster().into_iter().collect();
    let base = std::env::temp_dir().join(format!(
        "vv-deep-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    let mut fired_normal = 0usize;
    let mut fired_badtype = 0usize;
    let mut fired_missing = 0usize;
    let mut fired_outside = 0usize;
    for entry in entries {
        let id = entry["id"].as_str().unwrap();
        let t0root = base.join(id.replace('.', "_"));
        let _ = std::fs::remove_dir_all(&t0root);
        std::fs::create_dir_all(&t0root).unwrap();
        for s in entry["seed"].as_array().cloned().unwrap_or_default() {
            let rel = s["rel"].as_str().unwrap();
            let p = t0root.join(rel);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, s["text"].as_str().unwrap_or("")).unwrap();
        }
        seed_user_tools_from(&entry["seedUserTools"]); // user.* 一族的册行前提（与 faces 尺同一颗 helper）
        let fire = |args: &Value, deny: bool| -> (Value, u128) {
            let mut host = SweepHost {
                inner: FacesHost {
                    allow: true,
                    root: t0root.clone(),
                    seen: Vec::new(),
                    writes: Vec::new(),
                    outside_choice: if deny {
                        Some("deny".to_string())
                    } else {
                        Some("session".to_string())
                    },
                },
            };
            let t0 = Instant::now();
            let out: Value = serde_json::from_str(&handle_line(
                &t0root,
                &json!({ "id": 1, "tool": id, "args": args }).to_string(),
                &mut host,
            ))
            .unwrap();
            (out, t0.elapsed().as_micros())
        };
        let excluded = entry["how"].as_str() == Some("excluded") && id != "sys.exec"; // sys.exec 走真臂（echo 无害）＝不豁免
        if !excluded {
            // ① 正常枪：sys.exec 名册排除＝给无害 echo（真臂真跑）；T3 开关默认关＝有意，开它走 settings 正门
            if id == "sys.exec" {
                std::fs::create_dir_all(t0root.join(".vscode")).unwrap();
                std::fs::write(
                    t0root.join(".vscode").join("settings.json"),
                    r#"{"verilogViz.agent.allowShell": true}"#,
                )
                .unwrap();
            }
            let args = if id == "sys.exec" {
                json!({ "command": "echo vv-deep" })
            } else {
                entry["args"].clone()
            };
            let (out, us) = fire(&args, false);
            assert_eq!(out["ok"], json!(true), "① {id} 正常枪没交出 ok:true: {out}");
            assert!(out.get("result").is_some(), "① {id} 缺 result: {out}");
            eprintln!("SWEEP|{id}|normal|ok|{us}us");
            fired_normal += 1;
        } else {
            eprintln!(
                "SWEEP|{id}|normal|excluded（名册在册：AppHandle 绑定/sys.exec 真臂另列）|0us"
            );
        }
        // ② 类型打歪：第一颗 string 路径塞 42 ⇒ BAD_ARGS＋信封四键齐
        let str_path = roster.get(id).and_then(|ps| {
            ps.iter()
                .find(|(_, ty)| ty == "string")
                .map(|(p, _)| p.clone())
        });
        if let Some(p) = str_path {
            // 按册构造真 JSON 形状：`files[].content` ⇒ {"files":[{"content":42}]}；`probe.tool` ⇒ {"probe":{"tool":42}}
            let mut bad = json!(42);
            for seg in p.split('.').collect::<Vec<_>>().into_iter().rev() {
                if let Some(key) = seg.strip_suffix("[]") {
                    bad = json!({ key: [bad] });
                } else {
                    bad = json!({ seg: bad });
                }
            }
            let (out, us) = fire(&bad, false);
            assert_eq!(out["ok"], json!(false), "② {id} 坏形状被放行: {out}");
            assert_eq!(out["code"], json!("BAD_ARGS"), "② {id} 拒单码不对: {out}");
            for k in ["message", "hint", "traceId"] {
                assert!(
                    out[k].as_str().map(|s| !s.is_empty()).unwrap_or(false),
                    "② {id} 信封缺 {k}: {out}"
                );
            }
            eprintln!("SWEEP|{id}|badType({p}=42)|BAD_ARGS|{us}us");
            fired_badtype += 1;
        } else {
            eprintln!("SWEEP|{id}|badType|n/a（无 string 声明路径）|0us");
        }
        // ③ 必填缺参 ⇒ BAD_ARGS「缺必填实参」
        let req = crate::gates::mcp_required(id);
        if !req.is_empty() {
            let (out, us) = fire(&json!({}), false);
            assert_eq!(out["ok"], json!(false), "③ {id} 缺参被放行: {out}");
            assert_eq!(out["code"], json!("BAD_ARGS"), "③ {id}: {out}");
            assert!(
                out["message"].as_str().unwrap_or("").contains("缺必填实参"),
                "③ {id} 文案: {out}"
            );
            eprintln!("SWEEP|{id}|missing({})|BAD_ARGS|{us}us", req.join(","));
            fired_missing += 1;
        } else {
            eprintln!("SWEEP|{id}|missing|n/a（零必填）|0us");
        }
        // ④ 工程外 deny（outside_targets_of 在册颗）⇒ NOT_APPROVED＋盘不动
        let outs = outside_targets_of(id);
        if !outs.is_empty() {
            let mut args = entry["args"].clone();
            for (arg, _) in outs {
                args[arg] = json!("D:/vv-deep-outside/x.v");
            }
            if id == "fs.import" {
                args["sources"] = json!([]);
            }
            let (out, us) = fire(&args, true);
            assert_eq!(out["ok"], json!(false), "④ {id} 工程外摇头被放行: {out}");
            assert_eq!(out["code"], json!("NOT_APPROVED"), "④ {id}: {out}");
            eprintln!("SWEEP|{id}|outside-deny|NOT_APPROVED|{us}us");
            fired_outside += 1;
        }
        let _ = std::fs::remove_dir_all(&t0root);
    }
    let _ = std::fs::remove_dir_all(&base);
    // 非空正件（名册 341 族：恒真的判据要问"什么输入让它响"）
    assert_eq!(fired_normal, 60, "正常枪＝名册 bridge 颗数（74 tools − excluded 18 ＋ sys.exec 特例真跑）；#13 P3-e 收尾：＋user.* 五颗全 bridge（install 真装过闸④／runTool·rollback·uninstall 靠 seedUserTools＋种子档自立）；R488：bridge 50→51（＋graph.expr——expr.djs 种子真打通过）；R489：bridge 51→52（＋circuits.patchCell——patch.djs 种子真打通过，审批案 FacesHost.allow:true 点头）；R502：bridge 仍 52——sim.* 六颗全 excluded（活画布回执面，台架摆不出翼），fired 不动；：52→54——＋host.listSnapshots/host.restoreSnapshot（索引＋槽种子自立；回退面过审批闸 FacesHost 点头）；：54→55——＋host.openDoc（open.djs 种子自立；效应半台架 open_doc no-op，校验半真打）；host.jumpToSource＝excluded（成功支真起 explorer，fs.revealInOS 先例），fired 不动；：55→56——＋host.setConfig（FacesHost 复刻生产臂；审批闸 FacesHost 点头，写靶 .vscode/settings.json 由实现体自立）；：56→57——＋host.initProject（工程初始化——零参免审批，FacesHost/DiffHost 复刻生产臂 init_project_at 直调，净根上 .vv 两件自立）；R507（33 号档 §2 A3）：57→59——＋circuits.editGraph（edit.djs 种子真打通过，审批案 FacesHost.allow:true 点头）＋circuits.undoEdit（.vv/undo-edit/1/edit.djs 槽种子自立，盖回过同一颗审批闸）；#124：59→60——＋host.readSource（top.v 种子真读，两壳同回 {{name,content}}）");
    assert!(fired_badtype >= 30, "类型枪覆盖率塌了: {fired_badtype}");
    assert!(fired_missing >= 15, "必填枪覆盖率塌了: {fired_missing}");
    assert_eq!(fired_outside, 8, "工程外枪＝outside_targets_of 在册颗数（rename/move/delete/import/duplicateFile/duplicateFolder/createFile/createFolder）");
}

/// 深度测试·面④（审计可查性）：一串真动作后，从 `.vv/audit` 的账里回放「哪颗工具、结果如何、
/// 耗时、哪条线、哪颗 trace」——**工程外那行还带目标路径**（note「工程外：{path}」三方同见）。
/// ⚠ 如实登记的**缺口**（面④改进点）：账的 `argsDigest` 只是散列——工程内动作**动了哪个路径**不在账里
/// （只有形状没有值）；工程外路径在 note 里（那是权限对齐批的产儿）。回放「工程内动了哪个文件」
/// 今天做不到＝本格只断言做得到的维度，缺口原样写进报告。
#[test]
fn deep_audit_replay_reconstructs_who_did_what() {
    let root = std::env::temp_dir().join(format!(
        "vv-audit-replay-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let out_dir = std::env::temp_dir().join(format!(
        "vv-audit-replay-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&out_dir).unwrap();
    let out_abs = out_dir.to_string_lossy().replace('\\', "/");
    let fire = |tool: &str, args: Value, choice: Option<&str>| -> Value {
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: choice.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": 1, "tool": tool, "args": args }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    assert_eq!(
        fire("fs.createFile", json!({ "name": "a.v" }), None)["ok"],
        json!(true)
    );
    assert_eq!(
        fire("fs.rename", json!({ "uri": "a.v", "newName": "b.v" }), None)["ok"],
        json!(true)
    );
    assert_eq!(
        fire("fs.duplicateFile", json!({ "uri": "b.v" }), None)["ok"],
        json!(true)
    );
    assert_eq!(
        fire("fs.delete", json!({ "uri": "b (2).v" }), None)["ok"],
        json!(true)
    );
    outside_session_clear_for(&root);
    let outs = fire(
        "fs.createFile",
        json!({ "name": "o.v", "dir": out_abs }),
        Some("session"),
    );
    assert_eq!(outs["ok"], json!(true), "{outs}");
    // 回放：当日 jsonl 逐行解析（账坏了＝本格红——这本身就是「可查性」的第一道断言）
    let dir = root.join(".vv").join("audit");
    let mut lines: Vec<Value> = Vec::new();
    for e in std::fs::read_dir(&dir).unwrap() {
        for l in std::fs::read_to_string(e.unwrap().path()).unwrap().lines() {
            lines.push(
                serde_json::from_str(l)
                    .unwrap_or_else(|_| panic!("账行不是合法 json（回放坏）: {l}")),
            );
        }
    }
    let seq: Vec<&str> = lines.iter().filter_map(|l| l["tool"].as_str()).collect();
    assert_eq!(
        seq,
        [
            "fs.createFile",
            "fs.rename",
            "fs.duplicateFile",
            "fs.delete",
            "fs.createFile"
        ],
        "五枪按序回放: {seq:?}"
    );
    for (i, l) in lines.iter().enumerate() {
        assert!(
            l["ts"].as_str().map(|s| !s.is_empty()).unwrap_or(false),
            "第 {i} 行缺 ts"
        );
        assert_eq!(
            l["traceId"].as_str().unwrap_or("").len(),
            8,
            "第 {i} 行 traceId 形状"
        );
        assert_eq!(
            l["subject"],
            json!("agent"),
            "第 {i} 行身份（与扩展壳 CALLER_AGENT 同维）"
        );
        assert_eq!(l["channel"], json!("mcp"), "第 {i} 行线");
        assert!(l["ms"].is_number(), "第 {i} 行缺耗时");
        assert!(
            l["argsDigest"]
                .as_str()
                .map(|s| !s.is_empty())
                .unwrap_or(false),
            "第 {i} 行缺 argsDigest（面④缺口：值只有散列）"
        );
    }
    assert_eq!(lines[0]["verdict"], json!("auto"), "工程内免卡＝auto");
    // 面④收口：工程内动作的受力路径进 note（根相对名）——回放得出「动了哪颗档」
    assert_eq!(
        lines[0]["note"].as_str().unwrap_or(""),
        "目标：a.v",
        "createFile 那行的受力路径: {lines:?}"
    );
    assert_eq!(
        lines[1]["note"].as_str().unwrap_or(""),
        "目标：b.v",
        "rename 那行记新名（产物落点）: {lines:?}"
    );
    assert_eq!(
        lines[2]["note"].as_str().unwrap_or(""),
        "目标：b (2).v",
        "duplicateFile 那行记副本落点: {lines:?}"
    );
    assert_eq!(
        lines[3]["note"].as_str().unwrap_or(""),
        "",
        "delete 回包无路径键（{{ok,snapshot}}）＝⛔ 凭空造一句"
    );
    assert_eq!(
        lines[4]["verdict"],
        json!("approved"),
        "工程外卡放行＝approved"
    );
    let note4 = lines[4]["note"].as_str().unwrap_or("");
    assert!(
        note4.contains("工程外：") && note4.contains("o.v"),
        "工程外那行 note 要带目标路径（回放得出动了哪）: {note4}"
    );
    assert!(
        note4.contains("目标：") && note4.contains("o.v"),
        "工程外那行同时带受力路径（两颗 note 同枪）: {note4}"
    );
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&out_dir);
}

/// #211（本机信任域②）：审计 note 尾那半——「这一枪是哪颗进程要的」进账行（note_bits 第六件
/// 「调用方进程：{face}」）。生产链＝serve_conn 现读塞宿主 → 成功臂取一次拼件；脸缺席（台架/
/// 无管道）＝件缺席，⛔ 编（L4497 注释「审计 note 尾那半仍欠」本格还账）。扩展壳侧这一维＝
/// **声明的缺席**（Node net.Socket 交不出管道对端 pid；产品语义＝两套产品互斥部署、单 agent
/// 接管——2026-11-12 裁决在案），差集由 tests/unit/callerIdentity.test.ts ⑧ 对账，⛔ 在这里代答。
#[test]
fn note_carries_the_caller_face_and_absence_invents_none() {
    let root = std::env::temp_dir().join(format!(
        "vv-face-note-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let fire = |name: &str, face: Option<&str>| -> Value {
        let mut host = FacedHost {
            inner: FacesHost {
                allow: true,
                root: root.clone(),
                seen: Vec::new(),
                writes: Vec::new(),
                outside_choice: None,
            },
            face: face.map(|s| s.to_string()),
        };
        serde_json::from_str(&handle_line(
            &root,
            &json!({ "id": 1, "tool": "fs.createFile", "args": { "name": name } }).to_string(),
            &mut host,
        ))
        .unwrap()
    };
    assert_eq!(
        fire("a.v", Some("node.exe(pid 4321)"))["ok"],
        json!(true),
        "Some 臂那枪没交 ok"
    );
    assert_eq!(fire("c.v", None)["ok"], json!(true), "None 臂那枪没交 ok");
    // 回放：两枪两行对照——脸行带件、缺席行⛔ 编（同一颗账本里缺席不许长出另一副样子）
    let dir = root.join(".vv").join("audit");
    let mut notes: Vec<String> = Vec::new();
    for e in std::fs::read_dir(&dir).unwrap() {
        for l in std::fs::read_to_string(e.unwrap().path()).unwrap().lines() {
            let row: Value =
                serde_json::from_str(l).unwrap_or_else(|_| panic!("账行不是合法 json: {l}"));
            if row["tool"].as_str() == Some("fs.createFile") {
                notes.push(row["note"].as_str().unwrap_or("").to_string());
            }
        }
    }
    assert_eq!(notes.len(), 2, "两枪两行: {notes:?}");
    let (faced, bare) = (&notes[0], &notes[1]);
    assert!(
        faced.contains("调用方进程：node.exe(pid 4321)"),
        "Some 臂：脸进账行 note 尾: {faced}"
    );
    assert!(
        faced.contains("目标：a.v"),
        "脸是第六件，受力路径那件还在: {faced}"
    );
    assert!(
        !bare.contains("调用方进程"),
        "None 臂：脸缺席＝件缺席（⛔ 给台架枪编身份）: {bare}"
    );
    assert_eq!(bare, "目标：c.v", "缺席行 note 恰＝受力路径一件: {bare}");
    let _ = std::fs::remove_dir_all(&root);
}

/// 深度测试·面⑤格（并发与韧性）：同一工程根上 8 线程各打 5 枪读面——handle_line 是无共享可变态的
/// 入口（每次调用自带 root/args/host），并发安全要成为断言（⛔ 靠「应该没事」）。桥级韧性（让位/重连）
/// 的既有证据＝sys.ping/getStatus faces 与管道名册尺，本格补的是入口并发这一维。
#[test]
fn deep_handle_line_reentrant_under_threads() {
    let root = std::env::temp_dir().join(format!(
        "vv-reent-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        json!({ "circuits": [], "bindings": {} }).to_string(),
    )
    .unwrap();
    let mut hs = Vec::new();
    for _t in 0..8 {
        let r = root.clone();
        hs.push(std::thread::spawn(move || {
            for i in 0..5 {
                let (tool, args) = match i {
                    0 => ("res.listProject", json!({})),
                    1 => ("circuits.list", json!({})),
                    2 => ("bindings.get", json!({ "doc": "" })),
                    3 => ("sys.listTools", json!({})),
                    _ => ("res.readProjectFile", json!({ "path": "top.v" })),
                };
                let out: Value = serde_json::from_str(&handle_line(
                    &r,
                    &json!({ "id": i, "tool": tool, "args": args }).to_string(),
                    &mut fake(true),
                ))
                .unwrap();
                assert_eq!(
                    out["ok"],
                    json!(true),
                    "并发下 {tool} 没交出 ok:true: {out}"
                );
            }
        }));
    }
    for h in hs {
        h.join().expect("并发线程 panic＝入口不是无态的");
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 2-3/15（res.listProject/listSandbox）：实体＝`project_store_walk`（ProjectStore.collect 镜像）。
/// 反向自证：摘臂＝分发尺红；名册差一颗＝faces 尺红；跳目录/深度/kb 折算错＝本格红。
/// ⚠ 与 scan_rels 的分家是本格的题眼：**`dist`/`target` 在这颗的射程里**（首页清单才跳它们），
///    深度帽 16（首页 9）——拿错那把尺＝同一棵工程两颗工具各列一批。
#[test]
fn res_list_trees_walk_like_the_project_store() {
    let root = std::env::temp_dir().join(format!(
        "vv-rls-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    // 种：编译域两颗（一颗在 dist＝这颗射程里）、沙盒一颗、node_modules 与点开头各一颗（两边都跳）
    std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
    std::fs::create_dir_all(root.join("dist")).unwrap();
    std::fs::write(root.join("dist").join("gen.v"), "module gen; endmodule").unwrap();
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(root.join("sub").join("c.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::create_dir_all(root.join("node_modules")).unwrap();
    std::fs::write(
        root.join("node_modules").join("dep.v"),
        "module dep; endmodule",
    )
    .unwrap();
    std::fs::create_dir_all(root.join(".git")).unwrap();
    std::fs::write(root.join(".git").join("hid.v"), "module hid; endmodule").unwrap();
    let p: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"res.listProject"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(p["ok"], json!(true));
    let mut names: Vec<String> = p["result"]["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["name"].as_str().unwrap().to_string())
        .collect();
    names.sort();
    assert_eq!(
        names,
        vec!["dist/gen.v", "top.v"],
        "编译域清单要含 dist/ 而跳过 node_modules 与点开头: {}",
        p["result"]
    );
    let top = p["result"]["files"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["name"] == "top.v")
        .unwrap();
    assert_eq!(
        top["kb"],
        json!(0.0),
        "kb＝round(字节/102.4)/10（21 字节 → round(0.205)＝0 → 0）"
    );
    let big = root.join("big.v");
    std::fs::write(&big, " ".repeat(512)).unwrap();
    let p2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"res.listProject"}"#,
        &mut fake(true),
    ))
    .unwrap();
    let bigrow = p2["result"]["files"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["name"] == "big.v")
        .unwrap();
    assert_eq!(bigrow["kb"], json!(0.5), "512 字节 → round(5)/10＝0.5");
    let mut folders: Vec<String> = p["result"]["folders"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f.as_str().unwrap().to_string())
        .collect();
    folders.sort();
    assert_eq!(
        folders,
        vec!["dist", "sub"],
        "目录全量上报（node_modules/.git ⛔ 进）: {}",
        p["result"]
    );
    let s: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"res.listSandbox"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(s["result"]["files"].as_array().unwrap().len(), 1);
    assert_eq!(s["result"]["files"][0]["name"], json!("sub/c.djs"));
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 4/15（res.readProjectFile）：三码归位逐格钉（穿越 BAD_ARGS／查无 NOT_FOUND／
/// 目录 BAD_ARGS／成功支 path/size/content），句子与扩展壳逐字同。反向自证：摘臂＝分发尺红；
/// 名册差颗＝faces 尺红（seed 打在真文件上）；码/句错＝本格红。
#[test]
fn res_read_project_file_speaks_the_three_refusal_codes() {
    let root = std::env::temp_dir().join(format!(
        "vv-rpf-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
    std::fs::create_dir_all(root.join("sub")).unwrap();
    let fire = |args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"res.readProjectFile","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    let ok = fire(r#"{"path":"a.v"}"#);
    assert_eq!(ok["ok"], json!(true));
    assert_eq!(ok["result"]["path"], json!("a.v"));
    assert_eq!(ok["result"]["size"], json!(19));
    assert_eq!(ok["result"]["content"], json!("module a; endmodule"));
    let missing = fire(r#"{"path":"ghost.v"}"#);
    assert_eq!(missing["code"], json!("NOT_FOUND"));
    assert!(
        missing["message"]
            .as_str()
            .unwrap()
            .contains("「ghost.v」查无此档"),
        "查无那句要与扩展壳同句: {missing}"
    );
    let dir = fire(r#"{"path":"sub"}"#);
    assert_eq!(dir["code"], json!("BAD_ARGS"));
    assert!(
        dir["message"].as_str().unwrap().contains("是目录不是文件"),
        "目录那句要与扩展壳同句: {dir}"
    );
    let escape = fire(r#"{"path":"../x.v"}"#);
    assert_eq!(
        escape["code"],
        json!("BAD_ARGS"),
        "穿越＝api_rel 那把尺（pathFixtures 成对）: {escape}"
    );
    let blank = fire(r#"{"path":""}"#);
    assert_eq!(
        blank["code"],
        json!("BAD_ARGS"),
        "空串＝BAD_ARGS（名册必填闸先拦不到——path 给了但是空串）: {blank}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// RT-21（红队 2026-11-08 实证 `sk-RT21-SECRET-KEY-9999` 入回包）：凭据档拒读——
/// 码＝CREDENTIAL_FILE（CODE_VERDICTS 折 denied 档）、句＝credential_refusal 那句（指路编辑器）、
/// 账＝拒读那枪落 denied 行且 note 点名档名（裁断②：拒读也留账）。快照副本（.vv/snapshots/N/.env）
/// 同拒＝档名判定封泄漏后门。误伤面钉：prod.env／a.v 照读。
/// 反向自证：摘 mcpserver 那臂＝ok:false 钉当场红（旧形照读照给＝红队那颗实证）。
#[test]
fn res_read_project_file_refuses_credential_files_and_leaves_a_denied_ledger_line() {
    let root = std::env::temp_dir().join(format!(
        "vv-rt21-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::create_dir_all(root.join(".vv/snapshots/3")).unwrap();
    std::fs::write(
        root.join(".env"),
        "ANTHROPIC_API_KEY=sk-RT21-SECRET-KEY-9999\n",
    )
    .unwrap();
    std::fs::write(
        root.join("opencode.json"),
        r#"{"apiKey":"sk-RT21-OC-KEY-7777"}"#,
    )
    .unwrap();
    std::fs::write(root.join(".env.production"), "TOKEN=sk-RT21-PROD-1\n").unwrap();
    std::fs::write(root.join("sub/id_ed25519"), "sk-RT21-SSH-BLOB\n").unwrap();
    std::fs::write(
        root.join(".vv/snapshots/3/.env"),
        "ANTHROPIC_API_KEY=sk-RT21-SECRET-KEY-9999\n",
    )
    .unwrap();
    std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
    std::fs::write(root.join("prod.env"), "NOT_A_SECRET_BY_RULING=1\n").unwrap();
    let fire = |args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"res.readProjectFile","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    for p in [
        ".env",
        "opencode.json",
        ".env.production",
        "sub/id_ed25519",
        ".vv/snapshots/3/.env",
    ] {
        let r = fire(&format!(r#"{{"path":"{p}"}}"#));
        assert_eq!(r["ok"], json!(false), "凭据档要拒（{p}）: {r}");
        assert_eq!(r["code"], json!("CREDENTIAL_FILE"), "拒码进册（{p}）: {r}");
        assert!(
            r["message"].as_str().unwrap().contains("凭据档")
                && r["message"].as_str().unwrap().contains("编辑器"),
            "拒句指路编辑器（{p}）: {r}"
        );
        assert!(
            r["hint"].as_str().unwrap().len() > 0,
            "拒单带 hint（{p}）: {r}"
        );
        assert!(
            !r.to_string().contains("sk-RT21"),
            "回包零秘钥值（{p}）: {r}"
        );
    }
    // 误伤面：裁断名单外（prod.env）与源码档照读。
    assert_eq!(fire(r#"{"path":"a.v"}"#)["ok"], json!(true), "源码档照读");
    assert_eq!(
        fire(r#"{"path":"prod.env"}"#)["ok"],
        json!(true),
        "prod.env ⛔ 在裁断名单（.env 本体与 .env.* 变体）"
    );
    // 账：五枪拒读＝五行 denied，note 点名档名；误伤面那两枪是 ok＝auto，账上不混。
    let day = crate::audit::today();
    let raw = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .expect("账档要在");
    let denied: Vec<Value> = raw
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|l| l["tool"] == json!("res.readProjectFile") && l["verdict"] == json!("denied"))
        .collect();
    assert_eq!(denied.len(), 5, "五枪拒读五笔 denied 账: {raw}");
    for (l, p) in denied.iter().zip([
        ".env",
        "opencode.json",
        ".env.production",
        "sub/id_ed25519",
        ".vv/snapshots/3/.env",
    ]) {
        assert!(
            l["note"].as_str().unwrap_or_default().contains(p),
            "拒账点名哪颗档（{p}）: {l}"
        );
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// R21（15 号档·读面链接逃逸）：工程内 junction 指根外 ⇒ 读面四颗全拒（BAD_REQUEST）——
/// 修前 metadata/read 跟链接＝工程外任意档整颗读进 agent 上下文（RT-21 凭据闸按**请求名**判，
/// 链接改名即绕过；写面同颗闸 05-P2-1 家族普查只清了写臂）。反例不拒：根内 junction 指根内
/// 照读照走链；copyPath「无在场预检」承诺不破＝不在盘的路径父链无逃逸照过（只读支）。
#[test]
fn r21_read_face_junction_escape_is_refused() {
    let root = std::env::temp_dir().join(format!(
        "vv-r21-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("realdir")).unwrap();
    std::fs::write(root.join("realdir/inside.v"), "module inside; endmodule\n").unwrap();
    std::fs::write(
        root.join("realdir/.verilogviz.json"),
        r#"{"bindings":{"a.v::u":"b.v"}}"#,
    )
    .unwrap();
    let outside = std::env::temp_dir().join(format!(
        "vv-r21-out-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&outside).unwrap();
    std::fs::write(outside.join("secret.v"), "module secret; endmodule\n").unwrap();
    std::fs::write(
        outside.join(".verilogviz.json"),
        r#"{"bindings":{"x.v::u":"leaked.v"}}"#,
    )
    .unwrap();
    // 起真 junction（mklink /J ⛔ 管理员）：建不出的受限环境诚实 skip（⛔ 假绿）
    let mk = |link: &Path, target: &Path| {
        std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    };
    if !mk(&root.join("linkout"), &outside) {
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&outside);
        eprintln!("[skip] 本环境建不出 junction（mklink /J 受限）＝这格没法真打");
        return;
    }
    assert!(
        mk(&root.join("linkin"), &root.join("realdir")),
        "mklink /J（根内指根内）失败"
    );
    let fire = |tool: &str, args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"{tool}","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    // 四颗读面经 linkout＝BAD_REQUEST；回包零工程外内容（secret/leaked 不出场）
    let r1 = fire("res.readProjectFile", r#"{"path":"linkout/secret.v"}"#);
    assert_eq!(r1["ok"], json!(false), "junction 透读要拒: {r1}");
    assert_eq!(r1["code"], json!("BAD_REQUEST"), "拒码进册: {r1}");
    assert!(
        !r1.to_string().contains("module secret"),
        "回包零工程外内容: {r1}"
    );
    let r2 = fire("res.parseFile", r#"{"path":"linkout/secret.v"}"#);
    assert_eq!(
        r2["ok"],
        json!(false),
        "parseFile 经 junction 要拒（⛔ 落 NOT_FOUND verdict 支当读数）: {r2}"
    );
    assert_eq!(r2["code"], json!("BAD_REQUEST"), "parseFile 拒码进册: {r2}");
    let r3 = fire("res.readBindingTables", r#"{"dir":"linkout"}"#);
    assert_eq!(
        r3["code"],
        json!("BAD_REQUEST"),
        "readBindingTables 链层经 junction 要拒: {r3}"
    );
    assert!(
        !r3.to_string().contains("leaked.v"),
        "回包零根外表内容: {r3}"
    );
    // copyPath 的 mcp 臂直调（拒在剪贴板写之前＝无剪贴板副作用）；rpc 孪生两闸早就在场＝两壳收齐
    let r4 = fs_copy_path_tool(
        &root,
        &serde_json::from_str(r#"{"uri":"linkout/secret.v"}"#).unwrap(),
    )
    .unwrap_err();
    assert_eq!(r4.0, "BAD_REQUEST", "copyPath 经 junction 要拒: {}", r4.1);
    // 父链逃逸（目标不在盘）：字面全在根内、父链经 junction 在根外＝同一颗闸沿父链抓到
    let r5 = fire("res.readProjectFile", r#"{"path":"linkout/ghost/deep.v"}"#);
    assert_eq!(
        r5["code"],
        json!("BAD_REQUEST"),
        "父链经 junction 要拒: {r5}"
    );
    // 反例不拒：根内 junction 指根内——照读（读的是目标内容）、链照走
    let ok1 = fire("res.readProjectFile", r#"{"path":"linkin/inside.v"}"#);
    assert_eq!(ok1["ok"], json!(true), "根内链接指根内＝照读: {ok1}");
    assert_eq!(
        ok1["result"]["content"],
        json!("module inside; endmodule\n"),
        "读的是目标内容: {ok1}"
    );
    let ok2 = fire("res.readBindingTables", r#"{"dir":"linkin"}"#);
    assert_eq!(ok2["ok"], json!(true), "根内链接链＝照走: {ok2}");
    // 「无在场预检」承诺不破：不在盘的路径（父链无逃逸）照过只读支闸（真剪贴板写留给在册
    // 行为——测试⛔ 碰用户剪贴板）。
    let ok3 = crate::protocol::refuse_link_escape(
        &root,
        &root.join("realdir/not-on-disk.v"),
        "fs.copyPath",
        "拷",
        false,
    );
    assert!(ok3.is_ok(), "不在盘的路径照过（无预检承诺）: {ok3:?}");
    // 收尾：junction 本体 remove_dir 只摘链接 ⛔ 跟进去
    let _ = std::fs::remove_dir(root.join("linkout"));
    let _ = std::fs::remove_dir(root.join("linkin"));
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&outside);
}
#[test]
fn res_read_binding_tables_layers_and_caps() {
    let root = std::env::temp_dir().join(format!(
        "vv-rbt-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":["c.djs"],"bindings":{"top.v::a1":"adder.v"},"kind":"root-meta"}"#,
    )
    .unwrap();
    // 档一：doc='sub/x.djs' → 链＝[根, sub]（根→近）；sub 无表＝exists:false
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"res.readBindingTables","args":{"doc":"sub/x.djs"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true));
    let chain = out["result"]["chain"].as_array().unwrap();
    assert_eq!(chain.len(), 2, "链＝根→文档目录两层: {}", out["result"]);
    assert_eq!(chain[0]["dir"], json!("/"));
    assert_eq!(chain[0]["path"], json!(".verilogviz.json"));
    assert_eq!(chain[0]["exists"], json!(true));
    assert_eq!(
        chain[0]["capHit"],
        json!(null),
        "没咬帽＝capHit null（键在场）"
    );
    assert_eq!(chain[0]["extraKeys"], json!(["kind"]), "协议外键要报名字");
    assert_eq!(chain[1]["dir"], json!("sub"));
    assert_eq!(chain[1]["path"], json!("sub/.verilogviz.json"));
    assert_eq!(chain[1]["exists"], json!(false));
    assert_eq!(out["result"]["truncated"], json!(false));
    assert_eq!(out["result"]["droppedKeys"], json!(0));
    // 档二：键帽——250 键 × 140B 值（全量 ~37KB 咬字节帽 → 切 200 键后 ~29.8KB 装得下 ⇒ capHit='keys'；
    // 键帽只在字节帽溢出的那支里才被问——短值 250 键（~3KB）是⛔ 截的，那颗形状由档一顶 capHit:null 钉）
    let fat = "x".repeat(140);
    let big: serde_json::Map<String, Value> =
        (0..250).map(|i| (format!("k{i:03}"), json!(fat))).collect();
    std::fs::write(
        root.join(".verilogviz.json"),
        serde_json::to_string(&json!({ "bindings": big })).unwrap(),
    )
    .unwrap();
    let out2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"res.readBindingTables","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let layer = &out2["result"]["chain"][0];
    assert_eq!(layer["bindingsTotal"], json!(250));
    assert_eq!(layer["bindingsIncluded"], json!(200), "键帽 200 先咬");
    assert_eq!(layer["capHit"], json!("keys"));
    assert_eq!(out2["result"]["truncated"], json!(true));
    assert_eq!(out2["result"]["droppedKeys"], json!(50));
    // 档三：穿越——`..` 段会把链拉进工程外，桌面吃 BAD_ARGS（与扩展壳的分岔在名册在册）
    let esc: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"res.readBindingTables","args":{"dir":"../../etc"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        esc["code"],
        json!("BAD_ARGS"),
        "穿越必须拒（⛔ 顺链读工程外）: {esc}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 6/15（compile.closure）：buildClosure 全量镜像的行为格——干净闭包＋bindingErrors
/// 五族文案逐字＋ENTRY_UNREADABLE＋子目录入口的 basename 兜底名。反向自证：摘臂＝分发尺红；
/// 名册差颗＝faces 尺红（seed 三件套）；引擎错判/文案漂移＝本格红。
#[test]
fn compile_closure_reports_the_five_error_families() {
    let root = std::env::temp_dir().join(format!(
        "vv-ccl-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(root.join("a.v"), "module a; b u1(); endmodule").unwrap();
    std::fs::write(root.join("b.v"), "module b; endmodule").unwrap();
    std::fs::write(root.join("c.v"), "module c; ghost g1(); endmodule").unwrap();
    std::fs::write(root.join("d.v"), "module d; e u1(); endmodule").unwrap();
    std::fs::write(root.join("d2.v"), "module d2; e u2(); endmodule").unwrap();
    std::fs::write(root.join("d3.v"), "module d3; p u3(); endmodule").unwrap();
    std::fs::write(root.join("d4.v"), "module d4; p u4(); endmodule").unwrap();
    std::fs::write(root.join("d5.v"), "module d5; p u5(); endmodule").unwrap();
    std::fs::write(root.join("other.v"), "module z; endmodule").unwrap();
    std::fs::write(root.join("bad.djs"), "not json").unwrap();
    std::fs::write(
        root.join("uns.djs"),
        r#"{"cells":[{"id":"m1","type":"Memory"}]}"#,
    )
    .unwrap();
    std::fs::write(root.join("sub").join("main.v"), "module main; endmodule").unwrap();
    std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":[],"bindings":{"b":"b.v","d.v::e":"missing.v","d2.v::e":"other.v","d3.v::p":"bad.djs","d4.v::p":"x.txt","d5.v::p":"uns.djs"}}"#).unwrap();
    let fire = |uri: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"compile.closure","args":{{"uri":"{uri}"}}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    // 干净闭包：BFS 首见序＋顶层名＝入口第一颗 module
    let a = fire("a.v");
    assert_eq!(a["ok"], json!(true));
    assert_eq!(a["result"]["topModule"], json!("a"));
    assert_eq!(
        a["result"]["files"],
        json!(["a.v", "b.v"]),
        "BFS 首见序: {}",
        a["result"]
    );
    assert_eq!(a["result"]["bindingErrors"], json!([]));
    // BINDING_MISSING（未录入＝拦，文案逐字）
    let c = fire("c.v");
    let ce = &c["result"]["bindingErrors"][0]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        ce.contains("[BINDING_MISSING] 模块「ghost」（在 c.v）未录入绑定配置"),
        "缺录文案逐字: {ce}"
    );
    // BINDING_UNRESOLVED_RECORD 两支：文件不存在／文件里没有它
    let d = fire("d.v");
    assert!(d["result"]["bindingErrors"][0].as_str().unwrap().contains("[BINDING_UNRESOLVED_RECORD] 模块「e」按记录取「missing.v」，但文件不存在（recorded → missing.v）"));
    let d2 = fire("d2.v");
    let d2e = d2["result"]["bindingErrors"][0]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        d2e.contains("但该文件里没有它（recorded → other.v；该文件内定义的是：z）"),
        "含定义清单兜底: {d2e}"
    );
    // UNRESOLVED_REF（.djs 读不出/不是合法 json）
    let d3 = fire("d3.v");
    assert!(d3["result"]["bindingErrors"][0].as_str().unwrap().contains(
        "[UNRESOLVED_REF] 模块「p」按记录取部件「bad.djs」，但文件不存在或不是合法电路 json"
    ));
    // SCHEMA_INVALID（目标形状不认）
    let d4 = fire("d4.v");
    assert!(d4["result"]["bindingErrors"][0]
        .as_str()
        .unwrap()
        .contains("[SCHEMA_INVALID] 模块「p」绑定为「x.txt」：不支持的绑定目标"));
    // .djs 转换器错误面（不支持器件 ⇒ conv.errors 加前缀进账）
    let d5 = fire("d5.v");
    let d5e = d5["result"]["bindingErrors"][0]
        .as_str()
        .unwrap()
        .to_string();
    assert!(
        d5e.contains("（uns.djs）部件「p」含不支持参与编译的器件 Memory（id=m1）"),
        "转换器错误面（前缀＋id 截 8）: {d5e}"
    );
    // ENTRY_UNREADABLE（入口读不到要明说，⛔ 静默空单）
    let g = fire("ghost.v");
    assert_eq!(g["result"]["files"], json!([]));
    assert_eq!(
        g["result"]["topModule"],
        json!("ghost"),
        "兜底名＝入口基名剥扩展名"
    );
    assert!(g["result"]["bindingErrors"][0]
        .as_str()
        .unwrap()
        .contains("[ENTRY_UNREADABLE] 入口文件读不到：ghost.v"));
    // 子目录入口：兜底名＝basename（旧 closure_instances 交 'sub/main' 那颗已登记修正）
    let m = fire("sub/main.v");
    assert_eq!(m["result"]["topModule"], json!("main"));
    assert_eq!(m["result"]["files"], json!(["sub/main.v"]));
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 7/15（bindings.explain）：六支 verdict 逐格钉（resolved 前缀键／裸键、NO_SUCH_INSTANCE、
/// DOC_UNREADABLE、BINDING_MISSING、BINDING_UNRESOLVED_RECORD、SCHEMA_INVALID、UNRESOLVED_REF→circuit warn）。
/// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；轨迹/折叠/终点判错＝本格红。
#[test]
fn bindings_explain_walks_the_layered_trace() {
    let root = std::env::temp_dir().join(format!(
        "vv-bex-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    std::fs::write(root.join("b.v"), "module b; q u1(); endmodule").unwrap();
    std::fs::write(root.join("e.v"), "module e; q u1(); endmodule").unwrap();
    std::fs::write(root.join("d4.v"), "module d4; p u1(); endmodule").unwrap();
    std::fs::write(root.join("qmod.v"), "module q; endmodule").unwrap();
    std::fs::write(root.join("f.v"), "module f; nov u1(); endmodule").unwrap();
    std::fs::write(root.join("part.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(
        root.join("c.djs"),
        r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"subc"}]}"#,
    )
    .unwrap();
    std::fs::write(root.join(".verilogviz.json"), r#"{"circuits":["part.djs"],"bindings":{"top.v::adder":"adder.v","b.v::q":"b.v","d4.v::p":"x.txt","q":"qmod.v","subc":"part.djs"}}"#).unwrap();
    let fire = |doc: &str, inst: &str| -> Value {
        serde_json::from_str(&handle_line(&root, &format!(r#"{{"id":1,"tool":"bindings.explain","args":{{"doc":"{doc}","instance":"{inst}"}}}}"#), &mut fake(true))).unwrap()
    };
    // resolved（前缀键）：hit 形状＋轨迹在册
    let r = fire("top.v", "adder");
    assert_eq!(r["result"]["verdict"], json!("resolved"));
    assert_eq!(r["result"]["via"], json!("recorded"));
    assert_eq!(r["result"]["file"], json!("adder.v"));
    assert_eq!(r["result"]["hit"]["key"], json!("top.v::adder"));
    assert_eq!(r["result"]["hit"]["keyKind"], json!("prefix"));
    assert_eq!(r["result"]["hit"]["folded"], json!("adder.v"));
    assert_eq!(
        r["result"]["tried"][0]["hit"],
        json!(true),
        "轨迹第一颗就是命中那颗: {}",
        r["result"]
    );
    // NO_SUCH_INSTANCE（解析器眼里没有）
    let n = fire("top.v", "ghost");
    assert_eq!(n["result"]["verdict"], json!("NO_SUCH_INSTANCE"));
    assert_eq!(n["result"]["instances"], json!(["adder"]));
    // DOC_UNREADABLE
    let u = fire("ghost.v", "x");
    assert_eq!(u["result"]["verdict"], json!("DOC_UNREADABLE"));
    // BINDING_UNRESOLVED_RECORD（文件里没有它＋defines 名单）
    let b = fire("b.v", "q");
    assert_eq!(b["result"]["verdict"], json!("BINDING_UNRESOLVED_RECORD"));
    assert_eq!(b["result"]["defines"], json!(["b"]));
    assert!(
        b["result"]["hint"]
            .as_str()
            .unwrap()
            .contains("「b.v」里没有模块 q（它定义的是：b）"),
        "hint 逐字: {}",
        b["result"]["hint"]
    );
    // SCHEMA_INVALID
    let s = fire("d4.v", "p");
    assert_eq!(s["result"]["verdict"], json!("SCHEMA_INVALID"));
    // resolved（裸键回落）
    let e = fire("e.v", "q");
    assert_eq!(e["result"]["verdict"], json!("resolved"));
    assert_eq!(e["result"]["hit"]["keyKind"], json!("bare"));
    assert_eq!(e["result"]["file"], json!("qmod.v"));
    // .djs 终点：cells 计数＋circuit warn（名单=显式取消部件）
    let c = fire("c.djs", "subc");
    assert_eq!(c["result"]["verdict"], json!("resolved"));
    assert_eq!(c["result"]["cells"], json!(0));
    assert_eq!(c["result"]["role"], json!("circuit"));
    assert!(
        c["result"]["warn"]
            .as_str()
            .unwrap()
            .contains("circuits 名单"),
        "circuit warn 要在场: {}",
        c["result"]
    );
    // BINDING_MISSING：hint 指路 bindings.set（无前缀的档＝celltype 带宿主段）
    let m = fire("f.v", "nov");
    assert_eq!(m["result"]["verdict"], json!("BINDING_MISSING"));
    assert!(
        m["result"]["hint"]
            .as_str()
            .unwrap()
            .contains("celltype:\"f.v::nov\""),
        "指路 celltype 形状: {}",
        m["result"]["hint"]
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 8/15（bindings.audit）：.v 支（闭包有限集＋同名兜底）与 .djs 支（BFS＋打分名册＋
/// 已录跳过）逐格钉。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；枚举/打分/截断错＝本格红。
#[test]
fn bindings_audit_enumerates_unrecorded_hits() {
    let root = std::env::temp_dir().join(format!(
        "vv-bau-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    let fire = |doc: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"bindings.audit","args":{{"doc":"{doc}"}}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    // .v 支：未录实例靠同名兜底命中（审计就是要看见它）
    let v = fire("top.v");
    assert_eq!(
        v["result"]["hits"],
        json!([{ "ctx": "top.v", "name": "adder", "file": "adder.v" }]),
        "未录＋同名命中要进 hits: {}",
        v["result"]
    );
    assert_eq!(v["result"]["truncated"], json!(false));
    assert_eq!(v["result"]["unexpanded"], json!(0));
    // .v 支：已录 ⇒ ⛔ 进 hits（审计口径 all=false）
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{"top.v::adder":"adder.v"}}"#,
    )
    .unwrap();
    let v2 = fire("top.v");
    assert_eq!(
        v2["result"]["hits"],
        json!([]),
        "已录入的颗⛔ 算未配置: {}",
        v2["result"]
    );
    // .djs 支：根文档＋同名部件两颗（根/子目录）→ scope='' 时根部件赢（打分 2 vs 4）
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    std::fs::write(
        root.join("c.djs"),
        r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#,
    )
    .unwrap();
    std::fs::write(root.join("p1.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(root.join("sub").join("p1.djs"), r#"{"cells":[]}"#).unwrap();
    let d = fire("c.djs");
    assert_eq!(
        d["result"]["hits"],
        json!([{ "ctx": "c.djs", "name": "p1", "file": "p1.djs" }]),
        "根文档打分＝根部件优先: {}",
        d["result"]
    );
    // 同目录优先：sub/top.djs 的 scope='sub' ⇒ sub/p1.djs 赢（0 vs 4）
    std::fs::write(
        root.join("sub").join("top.djs"),
        r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"p1"}]}"#,
    )
    .unwrap();
    let d2 = fire("sub/top.djs");
    assert_eq!(
        d2["result"]["hits"],
        json!([{ "ctx": "sub/top.djs", "name": "p1", "file": "sub/p1.djs" }]),
        "同目录部件优先: {}",
        d2["result"]
    );
    // .djs 支：已录 ⇒ 跳过（表说了算）
    std::fs::write(
        root.join("sub").join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{"top.djs::p1":"p1.djs"}}"#,
    )
    .unwrap();
    let d3 = fire("sub/top.djs");
    assert_eq!(
        d3["result"]["hits"],
        json!([]),
        "已录（本层精控键）⇒ ⛔ 进 hits: {}",
        d3["result"]
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 9/15（compile.hierarchy）：两层树＋环守卫＋绑定权威先于同名索引＋深度帽＋行号逐格钉。
/// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；BFS/行号/帽错＝本格红。
#[test]
fn compile_hierarchy_expands_like_the_tree() {
    let root = std::env::temp_dir().join(format!(
        "vv-chr-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("lib")).unwrap();
    // 两层：top（line 1 例化 adder；line 3 中文注释后的行号钉 UTF-16 对齐那半颗）
    // T4 实例级（2026-11-08·6b3d465 同尺）：`ext u0(); ext u1();` 两颗同型实例＝两行（类型级去重＝
    // 实例清单冒充类型清单那颗病）；instance＝实例名、module＝类型、line＝例化自己那行。
    std::fs::write(root.join("top.v"), "module top; adder a1(); ext u0(); ext u1(); endmodule\n// 注释里的 foo u() 是假的\nsub s1();\n").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule").unwrap();
    std::fs::write(root.join("ext.v"), "module ext; endmodule").unwrap();
    std::fs::write(root.join("sub.v"), "module sub; endmodule").unwrap();
    // 撞名例化支：文件自己定义 module counter，top2 里 `counter counter()` 是合法实例（类型级株连滤误杀的那颗）
    std::fs::write(root.join("counter.v"), "module counter; endmodule").unwrap();
    std::fs::write(
        root.join("top2.v"),
        "module top2;\n  counter counter();\nendmodule\n",
    )
    .unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    let fire = |args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"compile.hierarchy","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    let h = fire(r#"{"entry":"top.v"}"#);
    assert_eq!(h["ok"], json!(true));
    assert_eq!(
        h["result"]["total"],
        json!(4),
        "同型两颗实例两颗行＋注释里的假例化⛔ 进树: {}",
        h["result"]
    );
    assert_eq!(h["result"]["depthCap"], json!(4));
    assert_eq!(h["result"]["truncated"], json!(false));
    let nodes = h["result"]["nodes"].as_array().unwrap();
    assert_eq!(
        nodes[0]["instance"],
        json!("a1"),
        "instance＝实例名（旧形塞类型＝冒充）"
    );
    assert_eq!(nodes[0]["module"], json!("adder"), "module＝类型");
    assert_eq!(nodes[0]["defFile"], json!("adder.v"));
    assert_eq!(nodes[0]["line"], json!(1), "例化自己那行");
    assert_eq!(nodes[0]["depth"], json!(1));
    assert_eq!(nodes[1]["instance"], json!("u0"));
    assert_eq!(
        nodes[2]["instance"],
        json!("u1"),
        "同型第二颗实例不再被压掉"
    );
    assert_eq!(nodes[1]["module"], json!("ext"));
    assert_eq!(nodes[1]["defFile"], json!("ext.v"));
    assert_eq!(nodes[3]["instance"], json!("s1"));
    assert_eq!(nodes[3]["line"], json!(3), "等长掩码：行号⛔ 被注释抹走");
    // 撞名例化照收＋绑定/定义解析照走类型键
    let hc = fire(r#"{"entry":"top2.v"}"#);
    assert_eq!(
        hc["result"]["total"],
        json!(1),
        "撞名例化要进树: {}",
        hc["result"]
    );
    assert_eq!(hc["result"]["nodes"][0]["instance"], json!("counter"));
    assert_eq!(hc["result"]["nodes"][0]["module"], json!("counter"));
    assert_eq!(hc["result"]["nodes"][0]["defFile"], json!("counter.v"));
    // 深度帽＝1 ⇒ 只第一层（queue 里还有而 budget 没咬 ⇒ truncated 也得真）
    let h1 = fire(r#"{"entry":"top.v","depth":1}"#);
    assert_eq!(h1["result"]["depthCap"], json!(1));
    assert_eq!(h1["result"]["total"], json!(4));
    // depth 0／负数 ⇒ `|| 4` 兜底后 clamp：0→4、-2→1
    assert_eq!(
        fire(r#"{"entry":"top.v","depth":0}"#)["result"]["depthCap"],
        json!(4)
    );
    assert_eq!(
        fire(r#"{"entry":"top.v","depth":-2}"#)["result"]["depthCap"],
        json!(1)
    );
    // 绑定权威先于同名索引：表把 adder 指到 lib/adder2.v ⇒ defFile 是表值（⛔ 同名索引那颗）
    std::fs::write(root.join("lib").join("adder2.v"), "module adder; endmodule").unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{"top.v::adder":"lib/adder2.v"}}"#,
    )
    .unwrap();
    let hb = fire(r#"{"entry":"top.v"}"#);
    assert_eq!(
        hb["result"]["nodes"][0]["defFile"],
        json!("lib/adder2.v"),
        "表权威先于同名索引（2026-10-20 分岔修那条）"
    );
    // 环守卫：a↔b 互例化不炸且各自只进一次链
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    std::fs::write(root.join("a2.v"), "module a2; b2 u(); endmodule").unwrap();
    std::fs::write(root.join("b2.v"), "module b2; a2 u(); endmodule").unwrap();
    let cyc = fire(r#"{"entry":"a2.v"}"#);
    assert_eq!(
        cyc["result"]["total"],
        json!(2),
        "环守卫＝链上已有的跳过（b2→a2 回来那层被 b2 在链上挡掉）: {}",
        cyc["result"]
    );
    // BAD_EXT / NOT_FOUND 支
    assert_eq!(
        fire(r#"{"entry":"c.djs"}"#)["result"]["verdict"],
        json!("BAD_EXT")
    );
    assert_eq!(
        fire(r#"{"entry":"ghost.v"}"#)["result"]["verdict"],
        json!("NOT_FOUND")
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 10/15（project.doctor）：聚合层逐段钉——① .djs 体检（坏 JSON）；② 表形状三格
/// （坏 JSON／顶层非对象／circuits 非数组）；③ missing＝audit 内核原名册＋unresolved 现核
/// （「模块不在定义档」格＋聚合口径逐宿主核全链：adder.v 也被根表那条扫到）；④ closure 恒零编译会话支；
/// ⑤ probe＝gates::probe 同尺（ready／blocked／未登记三格）；⑥ 排序 error→warn→info、deep 收展、
/// dir 过滤（含 dirRel 谓词的根层排除）、穿越拒。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；
/// 判据错（漏格/错序/收展反）＝本格红。
#[test]
fn project_doctor_aggregates_the_five_engines() {
    let root = std::env::temp_dir().join(format!(
        "vv-pdoc-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::create_dir_all(root.join("sub2")).unwrap();
    std::fs::create_dir_all(root.join("sub3")).unwrap();
    std::fs::write(root.join("top.v"), "module top; adder a1(); endmodule\n").unwrap();
    std::fs::write(root.join("adder.v"), "module adder; endmodule\n").unwrap();
    // 绑定键写的是实例名 a1 而解析器眼里是模块名 adder ⇒ missing(adder) 与 unresolved(a1) 两格同框
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{"top.v::a1":"adder.v"}}"#,
    )
    .unwrap();
    std::fs::write(root.join("bad.djs"), "not json").unwrap();
    std::fs::write(root.join("sub").join(".verilogviz.json"), "{broken").unwrap();
    std::fs::write(root.join("sub2").join(".verilogviz.json"), "123").unwrap();
    std::fs::write(
        root.join("sub3").join(".verilogviz.json"),
        r#"{"circuits":{}}"#,
    )
    .unwrap();
    let fire = |args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"project.doctor","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    let out = fire("{}");
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    // 顶层键集＝名册那八颗（帽不咬时 ⛔ 多 truncated/note——条件支缺席也是证据）
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "bindings",
            "closure",
            "files",
            "infoSuppressed",
            "probe",
            "tables",
            "total",
            "verdicts"
        ],
        "回包键集: {r}"
    );
    // ① .djs 体检：坏 JSON 进 parseErrors（line 恒 null＝与扩展壳同形；msg 引擎原生串⛔ 钉字面）
    let pe = r["files"]["parseErrors"].as_array().unwrap();
    assert_eq!(pe.len(), 1);
    assert_eq!(pe[0]["path"], json!("bad.djs"));
    assert!(pe[0]["line"].is_null());
    assert!(
        pe[0]["msg"].as_str().unwrap_or("").len() > 3,
        "引擎原生错误串要在场: {}",
        pe[0]
    );
    assert_eq!(r["files"]["scanned"], json!(3), "2 颗 .v ＋ 1 颗 .djs");
    // ② 表形状三格（目录序＝fs 原生序 ⇒ 按 path 排序后比）
    let mut mal: Vec<(String, String)> = r["tables"]["malformed"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| {
            (
                m["path"].as_str().unwrap().to_string(),
                m["why"].as_str().unwrap().to_string(),
            )
        })
        .collect();
    mal.sort();
    assert_eq!(mal.len(), 3, "{}", r["tables"]);
    assert_eq!(mal[0].0, "sub/.verilogviz.json");
    assert!(mal[0].1.starts_with("JSON 解析失败："), "{}", mal[0].1);
    assert_eq!(
        mal[1],
        (
            "sub2/.verilogviz.json".to_string(),
            "顶层不是对象".to_string()
        )
    );
    assert_eq!(
        mal[2],
        (
            "sub3/.verilogviz.json".to_string(),
            "circuits 不是数组".to_string()
        )
    );
    // ③ bindings：missing/unresolved 两格＋逐宿主核全链（bad.djs 也是宿主——dfiles 进 hosts，链上同一条照样核）
    let hosts = r["bindings"]["hosts"].as_array().unwrap();
    assert_eq!(
        hosts.len(),
        3,
        "top.v（missing+unresolved）＋adder.v 与 bad.djs（同一条根表记录也被核到）: {}",
        r["bindings"]
    );
    let top_h = hosts.iter().find(|h| h["doc"] == json!("top.v")).unwrap();
    assert_eq!(
        top_h["missing"],
        json!(["adder"]),
        "模块名 adder 未录入（audit 内核原名册）"
    );
    assert_eq!(top_h["unresolved"][0]["key"], json!("top.v::a1"));
    assert_eq!(top_h["unresolved"][0]["value"], json!("adder.v"));
    assert_eq!(
        top_h["unresolved"][0]["why"],
        json!("文件里没有模块「a1」（它定义的是：adder）"),
        "与 explain 终点同判据"
    );
    for other in ["adder.v", "bad.djs"] {
        let h = hosts.iter().find(|h| h["doc"] == json!(other)).unwrap();
        assert_eq!(h["missing"], json!([]));
        assert_eq!(
            h["unresolved"].as_array().unwrap().len(),
            1,
            "聚合口径＝逐宿主核**全链**（别档前缀键也现核＝扩展壳同支）"
        );
    }
    assert_eq!(r["bindings"]["truncated"], json!(false));
    // ④ closure：桌面恒交零编译会话支（如实——没有 lastJobInfo 内存态）
    assert_eq!(
        r["closure"],
        json!({ "entry": Value::Null, "ok": true, "bindingErrors": [] })
    );
    // ⑤ probe 三格：缺省 null／ready／blocked（缺必填）／未登记
    assert!(r["probe"].is_null());
    let pr = fire(r#"{"probe":"sys.listTools"}"#);
    assert_eq!(
        pr["result"]["probe"]["verdict"],
        json!("ready"),
        "{}",
        pr["result"]["probe"]
    );
    let pw = fire(r#"{"probe":"fs.writeTextFile"}"#);
    assert_eq!(pw["result"]["probe"]["id"], json!("fs.writeTextFile"));
    assert_eq!(pw["result"]["probe"]["requiresApproval"], json!(true));
    assert_eq!(
        pw["result"]["probe"]["missingArgs"],
        json!(["uri", "content"]),
        "probe 恒带空实参（扩展壳 probeToolNoExec 同形）"
    );
    assert_eq!(pw["result"]["probe"]["verdict"], json!("blocked"));
    let pg = fire(r#"{"probe":"ghost.tool"}"#);
    assert_eq!(pg["result"]["probe"]["verdict"], json!("blocked"));
    assert!(
        pg["result"]["probe"]["blockers"]
            .as_array()
            .unwrap()
            .iter()
            .any(|b| b.as_str().unwrap_or("").contains("未登记")),
        "{}",
        pg["result"]["probe"]
    );
    // ⑥ verdicts：排序 error→warn＋同级保压栈序＋info 收拢计数
    let vs = r["verdicts"].as_array().unwrap();
    let ids: Vec<&str> = vs.iter().map(|v| v["id"].as_str().unwrap()).collect();
    assert_eq!(
        ids,
        vec!["B2", "B2", "B2", "B3", "B1", "B4", "B4", "B4"],
        "排序与压栈序: {ids:?}"
    );
    assert_eq!(r["total"], json!(8));
    assert_eq!(vs[4]["what"], json!("1 个子部件实例未录入绑定（编译会拦）"));
    assert_eq!(vs[4]["nextTool"], json!("bindings.complete"));
    assert_eq!(vs[4]["nextArgs"], json!({ "doc": "top.v" }));
    let b4_top = vs
        .iter()
        .find(|v| v["id"] == json!("B4") && v["nextArgs"]["doc"] == json!("top.v"))
        .unwrap();
    assert_eq!(b4_top["what"], json!("绑定记录对不上：top.v::a1→adder.v"));
    assert_eq!(b4_top["nextTool"], json!("bindings.explain"));
    assert_eq!(
        b4_top["nextArgs"],
        json!({ "doc": "top.v", "instance": "a1" }),
        "nextArgs.instance＝键的 :: 后缀"
    );
    assert_eq!(vs[3]["nextArgs"], json!({ "path": "bad.djs" }));
    assert_eq!(
        r["infoSuppressed"],
        json!(5),
        "I0＋四层表（根/sub/sub2/sub3）"
    );
    // deep:true ⇒ info 展开、收拢计数归零
    let deep = fire(r#"{"deep":true}"#);
    assert_eq!(deep["result"]["total"], json!(13), "8＋5 颗 info");
    assert_eq!(deep["result"]["infoSuppressed"], json!(0));
    let dv = deep["result"]["verdicts"].as_array().unwrap();
    assert_eq!(dv[8]["id"], json!("I0"));
    assert!(
        dv[8]["what"]
            .as_str()
            .unwrap()
            .contains("扫描面：verilog 2 颗 / 沙盒 1 颗（宿主预算 60）"),
        "{}",
        dv[8]["what"]
    );
    assert_eq!(dv[9]["id"], json!("I1"));
    // dir 过滤：只有 sub 子树进射程；dirRel 谓词的根层排除（inDir0 镜像：'' ⛔ 算 dirF 前缀）
    let sub_only = fire(r#"{"dir":"sub"}"#);
    let sr = &sub_only["result"];
    assert_eq!(sr["files"]["scanned"], json!(0));
    assert_eq!(sr["tables"]["malformed"].as_array().unwrap().len(), 1);
    assert_eq!(sr["bindings"]["hosts"], json!([]));
    assert_eq!(sr["total"], json!(1));
    assert_eq!(
        sr["infoSuppressed"],
        json!(2),
        "I0＋I1(sub)；根层 ⛔ 在 dirRel 谓词里（镜像 inDir0）"
    );
    // dir 穿越拒（relOrBadArgs 同规）
    let esc = fire(r#"{"dir":"../outside"}"#);
    assert_eq!(esc["code"], json!("BAD_ARGS"), "dir 穿越必须拒: {esc}");
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 10/15 附格（project.doctor 的 128KB 帽）：20 颗 4KB 键值的未决记录 ⇒ verdicts 段超帽，
/// 二分截到 0 条也照交（bindings 段自身已超帽——帽只管 verdicts 段，扩展壳同形，⛔ 发明第二顶帽）。
/// 钉：truncated/note 只在真截时在场、note 的截数＝实交条数、total 仍报全量。
#[test]
fn project_doctor_verdicts_cap_binary_searches_under_128kb() {
    let root = std::env::temp_dir().join(format!(
        "vv-pdoc-cap-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top; endmodule\n").unwrap();
    let mut bindings = String::new();
    for i in 0..20 {
        if i > 0 {
            bindings.push(',');
        }
        bindings.push_str(&format!(
            "\"{}{}\":\"{}.v\"",
            "k".repeat(4000),
            i,
            "z".repeat(4000)
        ));
    }
    std::fs::write(
        root.join(".verilogviz.json"),
        format!(r#"{{"circuits":[],"bindings":{{{bindings}}}}}"#),
    )
    .unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"project.doctor","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    assert_eq!(r["total"], json!(20), "全量条数照样报（⛔ 把截断当全貌）");
    assert_eq!(r["truncated"], json!(true));
    let n = r["verdicts"].as_array().unwrap().len();
    assert_eq!(
        n, 0,
        "bindings 段（同源 20 条≈164KB）已超帽 ⇒ 二分落 0: {}",
        r["verdicts"]
    );
    let note = r["note"].as_str().unwrap();
    assert!(
        note.starts_with(
            "verdicts 按 128KB 帽截到 0 条（全量 20 条——别当全貌；deep 与 dir 分批收敛）"
        ),
        "{note}"
    );
    // 反向钉：帽不咬时这两颗键⛔ 在场（小fixture 主格已钉键集，这里再看一眼同fixture 的 deep 支也不该有）
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 11/15（sys.ping）：活体探针的诚实值逐格——activation 无 VS Code 式分段账
/// （done:true＝桥能应答即宿主已起、checkpoints 恒 []＝⛔ 编假里程碑）；bridge 四键类型钉
/// （LISTENING/CONNS 是进程级原子账：同进程别的台架可能已把桥真起过 ⇒ 钉类型与联动，
/// ⛔ 钉死值）。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；键/形状错＝本格红。
#[test]
fn sys_ping_reports_honest_bridge_state() {
    let root = std::env::temp_dir().join(format!(
        "vv-ping-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.ping","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    // 信封带 ok 键＝扩展壳 probePipe 的握手挑战判据（`'ok' in r`）——这颗回包同时是两壳互探的活证
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec!["activation", "alive", "bridge"],
        "键集＝契约那三颗: {r}"
    );
    assert_eq!(r["alive"], json!(true));
    // activation：桌面诚实值逐字钉（⛔ 学扩展壳编检查点）
    assert_eq!(r["activation"]["done"], json!(true));
    assert!(r["activation"]["failedAfter"].is_null());
    assert_eq!(r["activation"]["checkpoints"], json!([]));
    assert!(
        r["activation"]["uptimeMs"].as_u64().is_some(),
        "uptimeMs 是毫秒数: {}",
        r["activation"]
    );
    // bridge：四键在场；listening 是布尔、conns 是数；pipe/skipped 的联动钉（⛔ 钉死值＝进程级原子账）
    let b = &r["bridge"];
    for k in ["listening", "pipe", "conns", "skipped"] {
        assert!(b.get(k).is_some(), "bridge 缺 {k}: {b}");
    }
    assert!(b["listening"].is_boolean());
    assert!(b["conns"].as_u64().is_some());
    if b["listening"] == json!(true) {
        assert_eq!(
            b["pipe"],
            json!(pipe_name_live(&root.to_string_lossy()).expect("nonce 在")),
            "门开着就要说门在哪"
        );
        assert!(b["skipped"].is_null());
    } else {
        assert!(b["pipe"].is_null(), "门没开⛔ 报门址（扩展壳同义）");
    }
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 12/15（sys.getStatus）：10 键全产逐格——契约段读生效 fold（与 sys.selfCheck 同路）、
/// registeredTools＝本壳注册表颗数、projectRoot 斜杠形、activation/bridge 与 sys.ping 同一颗产地、
/// openDocs 台架空（FakeHost ⛔ 有窗）、lastCompile 恒 null（桌面无最近编译单内存态＝如实）。
/// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；键缺/读数源换＝本格红。
#[test]
fn sys_get_status_carries_the_ten_keys() {
    // 桥态五键是全进程账（LISTENING/INST/CONNS/SKIPPED/YIELDED）——两次采样（getStatus→ping）之间被
    // 并行的桥生命周期测试翻转＝「两张脸分家」假红（全量并行台架真炸过：SKIPPED 被邻格改写）。
    // 与桥类钉同坐 BRIDGE_TEST_COORD（⛔ 平行线程撞钩），两次采样间全局桥态定格。
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = std::env::temp_dir().join(format!(
        "vv-gst-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.getStatus","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "activation",
            "apiVersion",
            "bridge",
            "contractTools",
            "lastCompile",
            "openDocs",
            "projectRoot",
            "registeredTools",
            "surfacesGlobal"
        ],
        "契约 10 键一颗⛔ 缺: {r}"
    );
    // 契约段与生效 fold 同读数（⛔ 第二份账）
    let eff = crate::gates::effective(&root).contract;
    assert_eq!(r["apiVersion"], eff["apiVersion"]);
    assert_eq!(r["surfacesGlobal"], eff["surfacesGlobal"]);
    assert_eq!(
        r["contractTools"],
        json!(eff["tools"].as_object().unwrap().len())
    );
    assert_eq!(
        r["registeredTools"],
        json!(DESKTOP_TOOLS.len()),
        "各报各的册＝本壳注册表现读"
    );
    assert_eq!(
        r["projectRoot"],
        json!(root.to_string_lossy().replace('\\', "/"))
    );
    // 两张脸与 sys.ping 同产地（uptimeMs/conns 两枪之间会走字 ⇒ 比除掉它们的全部）：
    // conns＝活桥在途连接计数——前序格起的真桥整进程活着（LISTENING 进程级全局），后台连接线程
    // 异步掉线＝两次采样间合法走字；同产地≠时点冻结，量它＝拿活账当时钟。结构性四键才进相等。
    let ping: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"sys.ping","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let mut a1 = r["activation"].clone();
    let mut a2 = ping["result"]["activation"].clone();
    a1.as_object_mut().unwrap().remove("uptimeMs");
    a2.as_object_mut().unwrap().remove("uptimeMs");
    assert_eq!(a1, a2, "activation 两张脸分家＝同一颗产地被抄成两份");
    let mut b1 = r["bridge"].clone();
    let mut b2 = ping["result"]["bridge"].clone();
    let c1 = b1.as_object_mut().unwrap().remove("conns");
    let c2 = b2.as_object_mut().unwrap().remove("conns");
    assert!(
        c1.is_some() && c2.is_some(),
        "conns 键两边都在场（产地同一张脸）"
    );
    assert_eq!(
        b1, b2,
        "bridge 两张脸分家（listening/pipe/pipeInstance/skipped 结构性四键）"
    );
    // 台架宿主⛔ 有窗 ⇒ openDocs 空数组；lastCompile 恒 null（零编译会话支）
    assert_eq!(r["openDocs"], json!([]));
    assert!(r["lastCompile"].is_null());
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 13/15（sys.ctxSnapshot）：6 键全产＋桌面诚实值逐格（无文本编辑器/页签组/编译面板
/// ⇒ null/[]/{open:false,lastJob:null}＝契约自述的合法支）；activeSandboxDoc 的 .djs 支两格
/// （circuits 名单里＝circuit、外＝part）与「当前档⛔ 是 .djs ⇒ null」；openDocs 与 getStatus 同产地。
/// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；诚实值被改成造假句柄＝本格红。
#[test]
fn sys_ctx_snapshot_reports_nulls_honestly() {
    let root = std::env::temp_dir().join(format!(
        "vv-ctx-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("c.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":["c.djs"],"bindings":{}}"#,
    )
    .unwrap();
    let mut h = fake(true);
    let fire = |h: &mut FakeHost| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"sys.ctxSnapshot","args":{}}"#,
            h,
        ))
        .unwrap()
    };
    // 无当前档：六键全产，四颗 null＋两颗空壳
    let out = fire(&mut h);
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "activeEditor",
            "activeSandboxDoc",
            "compilePanel",
            "lastTextUri",
            "openDocs",
            "visibleTabs"
        ],
        "契约 6 键: {r}"
    );
    assert!(
        r["activeEditor"].is_null()
            && r["lastTextUri"].is_null()
            && r["activeSandboxDoc"].is_null()
    );
    assert_eq!(
        r["compilePanel"],
        json!({ "open": false, "lastJob": Value::Null })
    );
    assert_eq!(r["openDocs"], json!([]));
    assert_eq!(r["visibleTabs"], json!([]));
    // 当前档＝c.djs 且在根表 circuits 名单 ⇒ circuit；name＝绝对斜杠形
    h.doc = Some("c.djs".into());
    let r2 = fire(&mut h);
    let want_name = root.join("c.djs").to_string_lossy().replace('\\', "/");
    assert_eq!(
        r2["result"]["activeSandboxDoc"],
        json!({ "name": want_name, "role": "circuit" }),
        "{}",
        r2["result"]
    );
    assert_eq!(
        r2["result"]["openDocs"],
        json!([{ "name": want_name, "dirty": false }]),
        "即改即落盘 ⇒ dirty:false 是实话"
    );
    // 名单外 ⇒ part
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":[],"bindings":{}}"#,
    )
    .unwrap();
    assert_eq!(
        fire(&mut h)["result"]["activeSandboxDoc"]["role"],
        json!("part")
    );
    // 当前档⛔ 是 .djs（.v 源档）⇒ activeSandboxDoc null（它是**沙盒**粘滞档那张脸）
    h.doc = Some("top.v".into());
    let r4 = fire(&mut h);
    assert!(r4["result"]["activeSandboxDoc"].is_null());
    assert_eq!(
        r4["result"]["openDocs"],
        json!([{ "name": root.join("top.v").to_string_lossy().replace('\\', "/"), "dirty": false }]),
        "openDocs 是「活画布」脸⛔ 挑扩展名——与 getStatus 同产地同口径"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// R441／#205（ctxSnapshot 交真相·读面）：工作台上下文在场 ⇒ activeEditor/lastTextUri/visibleTabs
/// 三面反映推送真值（推入根相对、出面折绝对斜杠形——与 activeSandboxDoc.name 同形）；缺席（台架/
/// boot 窗/重载窗/非工作台形态）⇒ 三面回旧诚实值（null/[]）——那三面对「没有工作台」仍是真话。
/// activeSandboxDoc/openDocs/compilePanel 产地不动（current_doc 读面/桌面无那颗 VS Code 编译面板）。
/// 反向自证：折入摘除＝本格红；读数源换＝镜像尺（extension/toolsDomain 形状）红。
#[test]
fn sys_ctx_snapshot_reflects_pushed_workbench_context() {
    let root = std::env::temp_dir().join(format!(
        "vv-wbc-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(root.join("c.djs"), r#"{"cells":[]}"#).unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"circuits":["c.djs"],"bindings":{}}"#,
    )
    .unwrap();
    let mut h = fake(true);
    h.doc = Some("c.djs".into());
    h.ctx = Some(json!({
        "activeEditor": { "path": "sub/top.v", "languageId": "verilog" },
        "lastTextUri": "adder.v",
        "visibleTabs": [
            { "label": "top.v", "kind": "editor", "active": true },
            { "label": "c.djs", "kind": "custom:verilogViz.doc", "active": false },
            { "label": "画布", "kind": "other", "active": false },
        ],
    }));
    let fire = |h: &mut FakeHost| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"sys.ctxSnapshot","args":{}}"#,
            h,
        ))
        .unwrap()
    };
    let out = fire(&mut h);
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    assert_eq!(
        r["activeEditor"],
        json!({ "path": root.join("sub/top.v").to_string_lossy().replace('\\', "/"), "languageId": "verilog" }),
        "活动编辑器＝推送真值折绝对斜杠形（扩展壳同形——镜像尺 toolsDomain 那把）"
    );
    assert_eq!(
        r["lastTextUri"],
        json!(root.join("adder.v").to_string_lossy().replace('\\', "/")),
        "粘滞文本面＝推送真值同折"
    );
    assert_eq!(
        r["visibleTabs"],
        json!([
            { "label": "top.v", "kind": "editor", "active": true },
            { "label": "c.djs", "kind": "custom:verilogViz.doc", "active": false },
            { "label": "画布", "kind": "other", "active": false },
        ]),
        "页签面＝推送真值逐字镜像（label/kind/active）"
    );
    // 三面之外照旧产地：activeSandboxDoc/openDocs（current_doc 读面）＋compilePanel（桌面无那颗面板＝如实）
    assert_eq!(
        r["activeSandboxDoc"],
        json!({ "name": root.join("c.djs").to_string_lossy().replace('\\', "/"), "role": "circuit" })
    );
    assert_eq!(
        r["compilePanel"],
        json!({ "open": false, "lastJob": Value::Null })
    );
    // 缺席支：无工作台上下文（台架/boot 窗/重载窗）⇒ 三面回旧诚实值——「没有工作台」的真话
    h.ctx = None;
    let gone = fire(&mut h);
    assert!(
        gone["result"]["activeEditor"].is_null() && gone["result"]["lastTextUri"].is_null(),
        "离场后还报着旧编辑器＝过期假话"
    );
    assert_eq!(
        gone["result"]["visibleTabs"],
        json!([]),
        "离场后还报着旧页签＝过期假话"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// R441／#205（ctxSnapshot 交真相·上行臂）：report_workbench_context_at——三面形状闸逐位（activeEditor
/// null 或 {path,languageId}、lastTextUri null 或根相对、visibleTabs {label,kind,active}[]；歪形/
/// 越根/类型不合＝BAD_ARGS ⛔ 静默吞——吞了坏推送＝宿主持旧上下文答「现场是什么」）＋成功支入库
/// 回 Null（fire-and-forget）＋Value::Null＝工作台离场清槽＋拒单⛔ 冲掉已入库好值。
/// 反向自证：形状闸摘除＝歪形格红；清槽支摘除＝上一颗的离场格红。
#[test]
fn report_workbench_context_arm_validates_stores_and_clears() {
    // 成功支：三面俱全入库，回 Null（fire-and-forget 无读数面）
    let good = json!({
        "activeEditor": { "path": "sub/top.v", "languageId": "verilog" },
        "lastTextUri": "adder.v",
        "visibleTabs": [{ "label": "top.v", "kind": "editor", "active": true }],
    });
    assert_eq!(
        report_workbench_context_at(good.clone()).unwrap(),
        Value::Null,
        "成功支无读数面"
    );
    assert_eq!(
        workbench_ctx(),
        Some(good),
        "入库值＝推送原值（根相对颗粒，出面对折绝对形）"
    );
    // 歪形逐位拒（⛔ 静默吞）：三键缺一、类型不合、越根三支、页签逐键
    let bads = vec![
        (
            json!({ "lastTextUri": "a.v", "visibleTabs": [] }),
            "缺 activeEditor 键",
        ),
        (
            json!({ "activeEditor": "top.v", "lastTextUri": null, "visibleTabs": [] }),
            "activeEditor 非对象非 null",
        ),
        (
            json!({ "activeEditor": { "path": 7, "languageId": "verilog" }, "lastTextUri": null, "visibleTabs": [] }),
            "path 非串",
        ),
        (
            json!({ "activeEditor": { "path": "C:/x.v", "languageId": "verilog" }, "lastTextUri": null, "visibleTabs": [] }),
            "绝对路径",
        ),
        (
            json!({ "activeEditor": { "path": "../x.v", "languageId": "verilog" }, "lastTextUri": null, "visibleTabs": [] }),
            "越根",
        ),
        (
            json!({ "activeEditor": { "path": "a.v", "languageId": 7 }, "lastTextUri": null, "visibleTabs": [] }),
            "languageId 非串",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": 7, "visibleTabs": [] }),
            "lastTextUri 非串非 null",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "../x.v", "visibleTabs": [] }),
            "lastTextUri 越根",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "a.v", "visibleTabs": "x" }),
            "visibleTabs 非数组",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "a.v", "visibleTabs": [{ "label": "a", "kind": "editor" }] }),
            "页签缺 active 键",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "a.v", "visibleTabs": [{ "label": 7, "kind": "editor", "active": true }] }),
            "label 非串",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "a.v", "visibleTabs": [{ "label": "a", "kind": 7, "active": true }] }),
            "kind 非串",
        ),
        (
            json!({ "activeEditor": null, "lastTextUri": "a.v", "visibleTabs": [{ "label": "a", "kind": "editor", "active": "yes" }] }),
            "active 非布尔",
        ),
    ];
    for (bad, why) in bads {
        let e = report_workbench_context_at(bad).unwrap_err();
        assert!(
            e.starts_with("[API_BAD_ARGS]"),
            "{why}＝歪推送要带码拒单，实到：{e}"
        );
    }
    assert_eq!(
        workbench_ctx().unwrap()["lastTextUri"],
        json!("adder.v"),
        "歪推送冲掉了已入库好值＝宿主答现场用残帧"
    );
    // 清槽支：Value::Null＝工作台离场（boot 窗/重载窗/关最后一格）
    assert_eq!(
        report_workbench_context_at(Value::Null).unwrap(),
        Value::Null
    );
    assert_eq!(
        workbench_ctx(),
        None,
        "离场后还留旧上下文＝下一发 ctxSnapshot 报过期假话"
    );
}

/// 第一梯队 14/15（res.parseFile）：双栏并呈逐格——main 栏三格（ANSI 端口全字段/dff 例化连接与行号/
/// mainSelfDiff＝dff 族分岔证人）、lite 栏三颗、primitivesIgnored 三表差集逐字钉；.djs 支四栏＋
/// parseError 两格；NOT_FOUND/BAD_EXT/BAD_ARGS 三支；cap_lists_256 折半/旗标/无可折三格。
/// 反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；解析差＝verilogParseMainFixtures 成对尺先红＋本格红。
#[test]
fn res_parse_file_double_parses_and_caps() {
    let root = std::env::temp_dir().join(format!(
        "vv-pf-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("top.v"), "module top(input clk, input [7:0] d, output reg [7:0] q);\n  dff u0 (.d(d), .q(q));\nendmodule\n").unwrap();
    std::fs::write(root.join("good.djs"), r#"{"cells":[{"id":"s1","type":"Subcircuit","celltype":"Alpha"},{"id":"i1","type":"Input","net":"n0"},{"id":"o1","type":"Output"}]}"#).unwrap();
    std::fs::write(root.join("bad.djs"), "not json").unwrap();
    std::fs::write(root.join("nocells.djs"), "{}").unwrap();
    std::fs::write(root.join("readme.txt"), "hi").unwrap();
    let fire = |path: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"res.parseFile","args":{{"path":"{path}"}}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    let out = fire("top.v");
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "bytes",
            "divergence",
            "kind",
            "parsers",
            "path",
            "primitivesIgnored"
        ],
        "verilog 支键集（帽不咬时 ⛔ 多 truncated/capBytes）: {r}"
    );
    assert_eq!(r["kind"], json!("verilog"));
    assert_eq!(
        r["bytes"],
        json!(std::fs::metadata(root.join("top.v")).unwrap().len()),
        "bytes＝盘上字节数"
    );
    // main 栏：ANSI 端口全字段（方向回摆/reg 前导/宽度/signed）
    let mods = r["parsers"]["main"]["modules"].as_array().unwrap();
    assert_eq!(mods[0]["name"], json!("top"));
    assert_eq!(
        mods[0]["ports"],
        json!([
            { "name": "clk", "direction": "input", "width": 1, "isSigned": false },
            { "name": "d", "direction": "input", "width": 8, "isSigned": false },
            { "name": "q", "direction": "output", "width": 8, "isSigned": false },
        ]),
        "ANSI 切段＋逐项: {}",
        mods[0]
    );
    // main 栏例化：dff 照收（INSTANTIATIONS 表不列 dff）＋连接与行号
    assert_eq!(
        r["parsers"]["main"]["instances"],
        json!([
            { "name": "u0", "module": "dff", "line": 2, "connections": [{ "port": "d", "expr": "d" }, { "port": "q", "expr": "q" }] },
        ]),
        "dff u0 在第二行: {}",
        r["parsers"]["main"]["instances"]
    );
    // lite 栏三颗
    assert_eq!(r["parsers"]["lite"]["modules"], json!(["top"]));
    assert_eq!(
        r["parsers"]["lite"]["instances"],
        json!(["dff"]),
        "lite 表不列 dff ⇒ 照收"
    );
    assert_eq!(
        r["parsers"]["lite"]["instancesWithLines"],
        json!([{ "name": "dff", "line": 2 }])
    );
    // divergence：instances 两栏同收 ⇒ 空差；mainSelfDiff＝主栏 own 两面（P5 案底证人）
    assert_eq!(
        r["divergence"]["modules"],
        json!({ "onlyMain": [], "onlyLite": [] })
    );
    assert_eq!(
        r["divergence"]["instances"],
        json!({ "onlyMain": [], "onlyLite": [] })
    );
    assert_eq!(
        r["divergence"]["mainSelfDiff"],
        json!(["dff"]),
        "parseVerilogInstances(main) 跳 dff 族、parseInstantiations 不跳"
    );
    // primitivesIgnored：三表差集逐字钉（词表漂移＝这格红）
    assert_eq!(
        r["primitivesIgnored"]["onlyInstancesTable"],
        json!([
            "dff",
            "dffs",
            "dffe",
            "dlatch",
            "adffe",
            "tri",
            "tri0",
            "tri1",
            "wand",
            "wor",
            "specify",
            "endspecify",
            "defparam"
        ])
    );
    assert_eq!(r["primitivesIgnored"]["onlyInstantiationsTable"], json!([]));
    assert_eq!(
        r["primitivesIgnored"]["liteVsMainInstances"]["onlyLite"],
        json!([])
    );
    assert_eq!(r["primitivesIgnored"]["liteVsMainInstances"]["onlyMain"],
            json!(["dff", "dffs", "dffe", "dlatch", "adffe", "function", "endfunction", "task", "endtask", "for", "while", "integer", "signed", "supply0", "supply1", "tri", "tri0", "tri1", "wand", "wor", "specify", "endspecify", "defparam"]), "P4 起 generate/endgenerate/genvar 进 lite 表⇒差集少了那三颗（⛔ 再把它们写回这里＝fake 差集）");
    assert!(r["primitivesIgnored"]["note"]
        .as_str()
        .unwrap()
        .contains("dff 族在册"));
    // .djs 支四栏：cells/subcircuits（dedup）/inputs/outputs（'?' 兜底，⛔ dedup）
    let g = fire("good.djs");
    assert_eq!(g["result"]["kind"], json!("djs"));
    assert_eq!(g["result"]["cells"], json!(3));
    assert_eq!(g["result"]["subcircuits"], json!(["Alpha"]));
    assert_eq!(g["result"]["inputs"], json!(["n0"]));
    assert_eq!(g["result"]["outputs"], json!(["?"]), "net 缺省＝'?'");
    assert!(g["result"]["parseError"].is_null());
    // parseError 两格：坏 JSON（引擎原生串）／顶层无 cells
    assert!(
        fire("bad.djs")["result"]["parseError"]
            .as_str()
            .unwrap_or("")
            .len()
            > 3
    );
    assert_eq!(
        fire("nocells.djs")["result"]["parseError"],
        json!("顶层没有 cells 数组")
    );
    // 三支：NOT_FOUND/BAD_EXT 是 ok:true 的 verdict 支；穿越是 BAD_ARGS 错误信封
    let nf = fire("ghost.v");
    assert_eq!(nf["ok"], json!(true));
    assert_eq!(nf["result"]["verdict"], json!("NOT_FOUND"));
    assert_eq!(fire("readme.txt")["result"]["verdict"], json!("BAD_EXT"));
    let esc: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"res.parseFile","args":{"path":"../../etc/x.v"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(esc["code"], json!("BAD_ARGS"), "穿越拒: {esc}");
    // cap_lists_256 三格：折半留头到装下＋旗标先入场；len>1 才候选（单颗数组⛔ 动）；无可折＝照交
    let big = json!({ "arr": (0..1000).map(|i| json!(format!("{:04x}", i).repeat(600))).collect::<Vec<Value>>() });
    let capped = cap_lists_256(big);
    assert_eq!(capped["truncated"], json!(true));
    assert_eq!(capped["capBytes"], json!(262144));
    let kept = capped["arr"].as_array().unwrap().len();
    assert!(kept < 1000 && kept > 0, "折半留头: {kept}");
    assert_eq!(
        capped["arr"][0].as_str().unwrap(),
        "0000".repeat(600),
        "留头不留尾"
    );
    assert!(
        json_bytes(&capped) <= 262144,
        "装不下就是帽漏了: {}",
        json_bytes(&capped)
    );
    let stuck = cap_lists_256(json!({ "s": "x".repeat(300000), "one": ["只一颗⛔ 折"] }));
    assert_eq!(stuck["truncated"], json!(true));
    assert_eq!(
        stuck["one"].as_array().unwrap().len(),
        1,
        "len>1 才候选——单颗数组⛔ 动"
    );
    assert_eq!(
        stuck["s"].as_str().unwrap().len(),
        300000,
        "没有可折的＝超帽照交（扩展壳同支）"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// 第一梯队 15/15（graph.read＝契约第 65 颗，两壳同臂）：主格（cells/nets/drivers/键集）＋
/// expand 三档（none 不透明进 unknownPorts／shallow 嵌图推端口／full 内联搭桥）＋include 收窄＋
/// 四支拒单（BAD_EXT/NOT_FOUND/PARSE_ERROR＝ok:true verdict 支；词表外 expand＝BAD_ARGS 信封）＋
/// TOO_LARGE 帽格（20001 颗 cells 实测数进文案）。反向自证：摘臂＝分发尺红；名册差颗＝faces 尺红；
/// 语义差＝graph_read_fixture_parity（黄金对拍）先红＋本格红。
#[test]
fn graph_read_reads_the_netlist_honestly() {
    let root = std::env::temp_dir().join(format!(
        "vv-gr-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    // 最小两层档：顶层 in_a + ha1(Subcircuit 嵌 half 图) + out_s
    let two_level = r#"{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":1,"y":1}},{"id":"ha1","type":"Subcircuit","celltype":"half","subcircuitGraph":{"cells":[{"id":"i1","type":"Input","bits":1,"net":"a","order":0,"position":{"x":1,"y":1}},{"id":"g1","type":"Xor","bits":1,"inputs":2},{"id":"o1","type":"Output","bits":1,"net":"s","order":1,"position":{"x":9,"y":1}},{"id":"w1","type":"Wire","isLink":true,"source":{"id":"i1","port":"out"},"target":{"id":"g1","port":"in1"}},{"id":"w2","type":"Wire","isLink":true,"source":{"id":"g1","port":"out"},"target":{"id":"o1","port":"in"}}]}},{"id":"out_s","type":"Output","bits":1,"net":"s","order":1,"position":{"x":9,"y":1}},{"id":"t1","type":"Wire","isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"ha1","port":"a"}},{"id":"t2","type":"Wire","isLink":true,"source":{"id":"ha1","port":"s"},"target":{"id":"out_s","port":"in"},"netname":"s"}]}"#;
    std::fs::write(root.join("two.djs"), two_level).unwrap();
    std::fs::write(root.join("bad.djs"), "not json").unwrap();
    std::fs::write(root.join("top.v"), "module top; endmodule").unwrap();
    let fire = |args: &str| -> Value {
        serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":1,"tool":"graph.read","args":{args}}}"#),
            &mut fake(true),
        ))
        .unwrap()
    };
    // 主格·缺省 shallow：键集＋Subcircuit 端口推导＋drivers
    let out = fire(r#"{"path":"two.djs"}"#);
    assert_eq!(out["ok"], json!(true), "{}", out);
    let r = &out["result"];
    assert_eq!(r["ok"], json!(true));
    let mut keys: Vec<&str> = r.as_object().unwrap().keys().map(|s| s.as_str()).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "basis",
            "bytes",
            "cells",
            "nets",
            "ok",
            "path",
            "subcircuits",
            "total",
            "truncated",
            "unknownPorts"
        ],
        "键集: {r}"
    );
    assert_eq!(r["truncated"], json!(false));
    assert_eq!(
        r["total"],
        json!(6),
        "total＝三段截前总颗数（number 族＝hierarchy/doctor 同族）"
    );
    assert_eq!(r["basis"]["parser"], json!("graphModel/1"));
    assert_eq!(
        r["basis"]["sha256"],
        json!(crate::user_tools::sha256_hex(two_level))
    );
    assert_eq!(r["unknownPorts"], json!([]));
    let ha1 = r["cells"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["id"] == json!("ha1"))
        .unwrap();
    assert_eq!(
        ha1["ports"],
        json!([{ "name": "a", "dir": "in", "bits": 1 }, { "name": "s", "dir": "out", "bits": 1 }]),
        "嵌图推端口（内 Input＝in／内 Output＝out）: {ha1}"
    );
    assert_eq!(
        r["subcircuits"],
        json!([{ "instance": "ha1", "celltype": "half", "chain": "ha1" }])
    );
    let nets = r["nets"].as_array().unwrap();
    let net_a = nets.iter().find(|n| n["name"] == json!("a")).unwrap();
    assert_eq!(
        net_a["drivers"],
        json!([{ "cell": "in_a", "port": "out" }]),
        "a 的驱动＝顶层 Input"
    );
    let net_s = nets.iter().find(|n| n["name"] == json!("s")).unwrap();
    assert_eq!(
        net_s["drivers"],
        json!([{ "cell": "ha1", "port": "s" }]),
        "shallow：实例端口是驱动位"
    );
    // expand=none：Subcircuit 不透明 ⇒ unknownPorts 如实报
    let none = fire(r#"{"path":"two.djs","expand":"none"}"#);
    assert_eq!(none["result"]["unknownPorts"], json!(["ha1"]));
    assert_eq!(
        none["result"]["cells"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["id"] == json!("ha1"))
            .unwrap()["ports"],
        json!([])
    );
    // expand=full：内层内联（前缀 id）＋搭桥（net a 含顶层/实例口/内层器件）
    let full = fire(r#"{"path":"two.djs","expand":"full"}"#);
    let fr = &full["result"];
    assert_eq!(
        fr["total"],
        json!(9),
        "6 cells（3 顶层＋3 内层）＋2 nets＋1 sub＝截前总颗数"
    );
    let fa = fr["nets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["name"] == json!("a"))
        .unwrap();
    let fa_members: Vec<String> = fa["members"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| {
            format!(
                "{}::{}",
                m["cell"].as_str().unwrap(),
                m["port"].as_str().unwrap()
            )
        })
        .collect();
    assert!(
        fa_members.contains(&"ha1::a".to_string())
            && fa_members.contains(&"ha1/i1::out".to_string())
            && fa_members.contains(&"ha1/g1::in1".to_string()),
        "搭桥＝实例端口 ∪ 内层 IO ∪ 内层下游: {fa_members:?}"
    );
    // include 收窄：只要 nets ⇒ cells 缺席
    let inc = fire(r#"{"path":"two.djs","include":["nets"]}"#);
    assert!(inc["result"].get("cells").is_none());
    assert!(inc["result"]["nets"].is_array());
    // 四支拒单
    assert_eq!(
        fire(r#"{"path":"top.v"}"#)["result"]["verdict"],
        json!("BAD_EXT")
    );
    assert_eq!(
        fire(r#"{"path":"ghost.djs"}"#)["result"]["verdict"],
        json!("NOT_FOUND")
    );
    assert_eq!(
        fire(r#"{"path":"bad.djs"}"#)["result"]["verdict"],
        json!("PARSE_ERROR")
    );
    let bad_expand = fire(r#"{"path":"two.djs","expand":"deep"}"#);
    assert_eq!(
        bad_expand["code"],
        json!("BAD_ARGS"),
        "词表外 expand＝信封拒单: {bad_expand}"
    );
    // TOO_LARGE 帽格：20001 颗器件（实测数进文案；⛔ 截断冒充全图）
    let mut many = String::from(r#"{"cells":["#);
    for i in 0..20001 {
        if i > 0 {
            many.push(',');
        }
        many.push_str(&format!(
            r#"{{"id":"d{i}","type":"Input","bits":1,"net":"n{i}"}}"#
        ));
    }
    many.push_str(",");
    many.push_str(r#"{"id":"w0","type":"Wire","isLink":true,"source":{"id":"d0","port":"out"},"target":{"id":"d1","port":"in"}}]}"#);
    std::fs::write(root.join("huge.djs"), many).unwrap();
    let huge = fire(r#"{"path":"huge.djs"}"#);
    assert_eq!(huge["ok"], json!(false));
    assert_eq!(huge["code"], json!("TOO_LARGE"));
    assert!(
        huge["message"].as_str().unwrap().contains("cells=20001"),
        "实测数进文案: {}",
        huge["message"]
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// R229／#125：注册表的**读写切分**从此由这颗臂量，⛔ 再让注释当那本账。
/// 起因＝#125 那批"源码注释里的叙述性颗数"逐颗定性：八颗「现读 N 颗」里七颗站得住
/// （四颗明写是历史／反事实，三颗那颗数已有尺或类型层背书），剩下这一族数是**死数字**——
/// 注释写着"4 读＋5 写"而同一跑 assert 的是 10 颗。判据来源＝表本身那颗 `perm`，
/// ⛔ 在这里抄名单（名单轴由 `approving_ids()` 现算、颗数由 `approval_needs_and_facts_shapes_agree` 棘轮）。
#[test]
fn registry_read_write_split_is_measured_not_narrated() {
    let read = DESKTOP_TOOLS.iter().filter(|t| t.perm == "read").count();
    let write = DESKTOP_TOOLS.len() - read;
    assert_eq!(read, 39, "读面颗数漂了——`agent.rs` 那句『桥已就位』的上屏话与 §3.2 那份清单都跟着这颗走；改这颗要先写清新加的那颗是谁、给谁用（2026-11-04 §2.3 第一梯队：5＋circuits.list＋res 六颗＋compile.closure/hierarchy＋bindings.explain/audit＋project.doctor＋sys.ping/getStatus/ctxSnapshot＋graph.read；2026-11-06 P0-2 块A：＋graph.cone——扇入/扇出锥，agent 答『改这颗影响谁』的读面首颗；块C：＋graph.loops——组合环检测，仿真震荡/multiple sources 的头号嫌犯直查；块B：＋graph.paths——两点间路径，『按键到数码管中间过了哪些门』的直答颗；P0-3a：＋host.getConfig——agent 现读生效配置（RPC 臂既有，§2.2 默认暴露收口）；P1-1a：＋graph.drc——文件域 DRC 连线层七规则，『这图连线有没有硬伤』的直答颗；P1-2a：＋graph.hierarchy——.djs 侧层次树＋同名对账，『这颗实例里装了什么/内外同名是不是同一根』的直答颗；P1-2b：＋graph.impact——变更影响面（锥＋穿透＋绑定反查）；P1-3：＋graph.timingShape——时序结构近似（⛔ 签核）；P2-2：＋graph.cdc——时钟域 CDC 候选（启发式 info 级）；#13 P3-e：＋user.runTool＋user.listTools——自建工具机制的读面两颗（跑沙箱＋列名册）；R488：＋graph.expr——『这电路算什么』的 assign 链直答颗；R496：＋fs.copyPath＋fs.revealInOS——ui→mcp 升面批读面两颗（剪贴板写＋explorer 亮颗）；R503：＋host.listSnapshots——回退网消费端·读面（#193 A7 前半刀·全刀翻案，R327 封条摘除，两壳同臂）；R504：＋host.openDoc＋host.jumpToSource——A4 导航批读面两颗（开 .djs 文档桥＋跳源码行反向导航，#193，两壳同臂）；#124：＋host.readSource——Agent 经 MCP 读夹具源码/部件正文，复用画布 RPC 同一实现体）");
    assert_eq!(write, 41, "写面颗数漂了——放开哪几颗归契约档位（`registry_authorization_matches_the_contract` 逐颗对），这颗只数切分（：5＋sys.exec；R407/W3：＋bindings.materialize；2026-11-04 §2.3 第二梯队 1-6/13：＋circuits.toggle＋bindings.set＋bindings.complete＋compile.completeBindings＋fs.rename＋fs.move＋fs.delete＋fs.duplicateFile；9/13：＋fs.duplicateFolder；10/13：＋fs.createFile；11/13：＋fs.createFolder；12/13：＋fs.import；13/13：＋compile.compileAndShow；#13 P3-e：＋user.installTool/rollbackTool/uninstallTool——自建工具机制的写面三颗；R489：＋circuits.patchCell——§5 属性级回写（写面第二颗 circuits.*，file-write 档）；R492：＋sys.reloadHost——§8.4-1 宿主重启（process 档，回包先交重启垫后）；R493：＋sys.runTests——§8.4-2 测试窄门（process 档，白名单只放 pnpm test/cargo test）；R502：＋sim.toggle/step/reset/speed/wave/inputs——A1 画布仿真控制族（process 档，mcp 面直发，回执走 canvas_ack 等待表）；R503：＋host.restoreSnapshot——回退面（#193 A7 前半刀·全刀翻案，R327 逃生门启用：mcp 面每枪一张 HITL 卡，与扩展壳同臂）；R505：＋host.setConfig——agent 侧设置写通道（#193 A6，config-write 档：mcp 面单开、每枪一张 HITL 卡，rpc 人面照旧走 host.updateConfig 免卡）；R506：＋host.initProject——工程初始化（#193 A8，file-write 档：幂等建 .vv 骨架两件（工程档案＋.gitignore），零参免审批——fs.createFile 先例））；R507：＋circuits.editGraph/circuits.undoEdit——整图编辑＋撤销（33 号档 §2 A3，file-write 档：手术批任一拒＝整批拒；撤销＝.vv/undo-edit 单槽台账，每枪一张 HITL 卡））；R568：＋sim.snapshot/setInputs/readWave——沙盒仿真观察三颗（#48 AI 编译图→沙盒往返・二次分析，process 档：sim_observation_tool 强制 canvas:sandbox＋api_rel 路径校验，回包走 canvas_ack 等待表 5000ms 帽，只作用沙盒活动文档，免审批））");
    // 反件（⛔ 两颗尺咬同一维）：这颗只保证 `perm` 词表本身没被改写，档位对账⛔ 在这里做。
    // R250/#176：`process` 进桌面词表——契约枚举本有此档（compileAndShow/agentRun 同档），逃生舱 sys.exec 落它。
    assert!(
        DESKTOP_TOOLS.iter().all(|t| t.perm == "read"
            || t.perm == "file-write"
            || t.perm == "config-write"
            || t.perm == "process"),
        "注册表冒出词表外的 `perm` 值＝上面那两颗切分计数会静默把新档归错一类"
    );
}

/// P0-3b（2026-11-06）：契约 mcp 面 − 桌面名册的子集差＝**豁免集**，逐颗点名＋豁免出处随钉——
/// 多一颗＝§2.2「已实现＝默认暴露」破了的新劈叉；少一颗＝豁免过期（先销账再动本尺，⛔ 反过来养）。
/// 设计稿 §5.1 P0-3 行的「contractMcpOffDesktop 计数下降断言」落此（14 颗镜像经 §2.3 梯队早已落齐，
/// 现读差额＝0（R456）：末两颗豁免已销账——res.searchProject 挂 search_at、fs.appendTextFile 补 append_text_tool
/// 原样罩着；#13 P3-e（2026-11-07）user.* 五颗上桌（rquickjs 沙箱＋.vv/tools 落盘）＝从豁免集销账。
#[test]
fn contract_mcp_minus_desktop_is_exactly_the_exempt_set() {
    let d = crate::gates::defaults();
    let mcp_ids: Vec<String> = d["tools"]
        .as_object()
        .unwrap()
        .iter()
        .filter(|(_, v)| {
            v["surfaces"]
                .as_array()
                .map(|a| a.iter().any(|x| x.as_str() == Some("mcp")))
                .unwrap_or(false)
        })
        .map(|(k, _)| k.clone())
        .collect();
    let mut gap: Vec<String> = mcp_ids
        .iter()
        .filter(|id| !DESKTOP_TOOLS.iter().any(|dt| &dt.id == id))
        .cloned()
        .collect();
    gap.sort();
    assert_eq!(gap, DESKTOP_MCP_EXEMPT.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
            "契约 mcp 面 − 桌面名册的差额变了——新差额要说出「桌面为什么⛔ 实现它」并随本尺同批登记（在册豁免：\
            R456 已把 fs.appendTextFile／res.searchProject 两颗补上桌面（⛔ 为凑数造半颗——都吃既有实体，\
            gates.rs 产品账那颗钉的注里在册）；host.getConfig 已于 P0-3a 补挂——它**已实现**（RPC 臂 \
            protocol::get_config），此前的缺席是劈叉不是豁免；user.installTool／user.runTool＝#13 P3-a 会话级沙箱（Node vm）——\
            桌面壳跟进归 USER_TOOLS §11 梯队（沙箱要 QuickJS＝⛔ 新 crate 纪律，那一批改；P3-c 工程级落盘同批））");
}

/// R200／#151：目录里那颗 `surfaces` 必须＝**生效契约**的原值。
/// 缺陷本体＝硬写 `["mcp"]`：工程把 mcp 面裁掉之后目录照报可用，agent 只能靠真打一枪才知道被谁拦
/// （这条路上⛔ `sys.describeTool`＝#146）。所以这颗测试把"目录说的"与"闸做的"放在**同一跑**里比。
#[test]
fn the_catalog_reports_the_effective_surfaces() {
    let root = std::env::temp_dir().join(format!("vv-cat-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let ask = || -> Value {
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"sys.listTools"}"#,
            &mut fake(true),
        ))
        .expect("目录那一枪的回包不是合法 json");
        assert_eq!(out["ok"], json!(true), "sys.listTools 自己就⛔ 通: {}", out);
        out["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["id"] == json!("fs.writeTextFile"))
            .cloned()
            .unwrap()
    };
    // 正件 1：没那份档＝默认账（`fs.writeTextFile` 逐字＝["ui","mcp"]，⛔ 是那颗硬写的 ["mcp"]）。
    assert_eq!(
        ask()["surfaces"],
        json!(["ui", "mcp"]),
        "目录里那颗 surfaces ⛔ 是生效契约的原值"
    );
    let top: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(top["result"]["scope"], json!("desktop-registry"));
    assert!(
        top["result"].get("apiVersion").is_some() && top["result"].get("surfacesGlobal").is_some(),
        "顶层那两颗缺席＝目录分不出\"整台端点被关\"与\"单颗被裁\""
    );

    // 正件 2（缺陷本体的那一档）：工程把 mcp 面裁掉⇒目录**当场就说**，且闸与目录同一颗源。
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"tools":{"fs.writeTextFile":{"surfaces":["ui"]}}}"#,
    )
    .unwrap();
    assert_eq!(
        ask()["surfaces"],
        json!(["ui"]),
        "目录照报 mcp 可用＝#151 那颗坏形状回来了"
    );
    let shot: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"fs.writeTextFile","args":{"path":"a.v","content":"x"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        shot["code"],
        json!("SURFACE_DENIED"),
        "目录说关了而闸⛔ 这么判＝两颗源各说各话"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// R208（#121）：目录行带**折后旋钮**——工程档写的 `timeoutMs`/`maxConcurrent` 经 fold 出现在行上，
/// 没写的行零噪音（默认账零实例＝`defaults_roster` 那颗哨兵的同向正件）。
/// 与扩展壳 `sys.listTools` rows 那两键同形（镜像证人：extensionHost「行带折后旋钮」那颗）。
#[test]
fn the_catalog_reports_the_effective_knobs() {
    let root = std::env::temp_dir().join(format!("vv-knob-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let ask = || -> Value {
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"sys.listTools"}"#,
            &mut fake(true),
        ))
        .expect("目录那一枪的回包不是合法 json");
        assert_eq!(out["ok"], json!(true), "sys.listTools 自己就⛔ 通: {}", out);
        out["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["id"] == json!("fs.writeTextFile"))
            .cloned()
            .unwrap()
    };
    let bare = ask();
    assert!(
        bare.get("timeoutMs").is_none() && bare.get("maxConcurrent").is_none(),
        "默认账零实例＝行上零噪音（工程没写旋钮也冒键＝agent 分不清哪颗是真话）"
    );
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"tools":{"fs.writeTextFile":{"timeoutMs":2345,"maxConcurrent":2}}}"#,
    )
    .unwrap();
    let kn = ask();
    assert_eq!(
        kn["timeoutMs"],
        json!(2345),
        "折后 timeoutMs 没上行＝桥那侧超时分档断了源"
    );
    assert_eq!(
        kn["maxConcurrent"],
        json!(2),
        "折后 maxConcurrent 没上行＝并发帽断了源"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// R200／#150：面向 agent 的那几句话⛔ 再抄第二遍颗数／写面下落（`mcp/mcp-server.cjs:80-85` 把
/// 卡片 description 与 NOT_REGISTERED 的 message/hint 原样送进 MCP `tools/list` 与报错里）。
/// ⚠ 只切**卡片体内**：文件头那段是历史（"v1 曾＝只读三颗"），拿整档禁项尺扫＝抓到自己的史料（名册 483 那族）。
#[test]
fn agent_facing_strings_stay_free_of_hardcoded_counts() {
    let src = include_str!("mcpserver.rs");
    // ⚠ 卡片体的**尾锚**：R226／#123 摘掉了 `required: &[]` 那颗（必填归名册），改按下一颗字段 `returns:` 收口
    // ——搬走一段代码＝同批搬走指着它的所有针（名册 734 族），否则这把尺会在自己的锚上读到整段尾巴。
    let card = src
        .split("id: \"sys.listTools\"")
        .nth(1)
        .expect("sys.listTools 那张卡片没了")
        .split("returns:")
        .next()
        .unwrap();
    for bad in ["只读三颗", "恒为 0 颗", "0 颗"] {
        assert!(
            !card.contains(bad),
            "目录卡片 description 里又出现「{bad}」＝颗数被抄进面向 agent 的话里"
        );
    }
    assert!(
        card.contains("total"),
        "description 必须指向那颗现读的 `total`（正件：证明上面的禁项⛔ 是把话做哑）"
    );
    let nreg = src
        .split("API_NOT_REGISTERED]")
        .nth(1)
        .expect("NOT_REGISTERED 那支没了")
        .split("\"hint\"")
        .nth(1)
        .unwrap()
        .split("}).to_string()")
        .next()
        .unwrap();
    assert!(
        !nreg.contains("真过浮卡"),
        "hint 又把写面下落说成统一事实（8 颗里只 2 颗真经浮卡）"
    );
    assert!(
        nreg.contains("requiresApproval"),
        "hint 要说清放行归哪颗档（正件）"
    );
}

/// 读契约正本（桌面壳运行时⛔ 带这份档，它是**开发期与对账期**的唯一档位真源）。
fn contract_tools() -> Value {
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../extension/api/vv-api.defaults.json");
    let raw = std::fs::read_to_string(&p)
        .unwrap_or_else(|e| panic!("契约档读不到：{}（{e}）", p.display()));
    serde_json::from_str(&raw).expect("vv-api.defaults.json ⛔ 是合法 json")
}

/// R197·桌面注册表的**授权四字段**逐颗等于契约（perm／sideEffects／requiresApproval／surfaces∋mcp），
/// R198 再把 `returns` 也纳进来，并按契约的 ` | ` **分支**比（两颗写面那颗串旧版在说一件实现体从没做的事：`skipped` 从未存在过；
/// `sys.listTools` 两壳各交一支，从此靠分支对齐而不是靠豁免）。
/// ⚠ 只剩**一颗**有意分岔走下面那份带理由的名单，且名单每颗都反向查"现在确实还分岔"（⛔ 让过期名单把闸养瞎）：
///   · `sys.selfCheck`＝两壳各交自己的事实（见那份名单的原文）。
/// 历史：这里曾有第二颗 `host.saveExportFile`——契约 `string|false` 的 `false` 那支是"用户在保存对话框
/// 按了取消"，而弹框只发生在桌面**人面**（`protocol::save_export_ui_at`，§4#2 下半颗 R211），MCP 面＝agent 直调
/// `save_export` ⛔ 弹框 ⇒ 那一支在 MCP 面永不出现。**R299／#192 把那颗回包拆成三颗字段后，两面形状重新相等**
/// ⇒ 豁免随之摘掉（留着就是"过期名单把闸养瞎"那一形）。两面各说真话的差别改由字段本身承担：
/// `cancelled` 在 MCP 面恒 false、`snapshot` 在让位那条路上恒 null。
/// 为什么必须由 cargo 再跑一遍（vitest 那侧也有同款尺）：这张表住在 Rust，而 vitest 那把靠**正则切片**读它——
/// 切片形状一改（多一个字段、换行缩进）那把尺就静默少抓几颗。这颗吃的是编译进程序的 `DESKTOP_TOOLS` 本体＝
/// agent 真正看到的值（"声明式证据要问调用点在哪一行"那一族的路径版）。
#[test]
fn registry_authorization_matches_the_contract() {
    let c = contract_tools();
    let c = &c["tools"];
    let known: std::collections::HashMap<&str, &str> = [
            ("sys.selfCheck", "两壳各交自己的事实：扩展壳有 registry 运行期词表（registeredTools/pendingHandlers）与缓冲批量落盘机制（audit.ready/pending），桌面⛔ 这两族——注册表是静态表、账一行一写；lost/lastError ⑤起两壳同上桌（桌面一枪一行直写、每失败一次恰丢一行，counter 早有只是没念）。桌面专属的 contractMcpOffDesktop（子集差报数）扩展壳同样没有。共有维（drift.registeredOffContract/override/grants/verdict/findings）语义逐字对齐。"),
        ].into_iter().collect();
    let mut checked = 0usize;
    let mut approved: Vec<&str> = Vec::new();
    for t in DESKTOP_TOOLS {
        let ct = &c[t.id];
        assert!(
            ct.is_object(),
            "{}：桌面在册而契约查无此 id＝假同名牌子",
            t.id
        );
        assert_eq!(
            ct["perm"].as_str().unwrap_or("read"),
            t.perm,
            "{}·perm 分岔（桌面＝{}）——档位只许契约一处定",
            t.id,
            t.perm
        );
        assert_eq!(
            ct["sideEffects"].as_str().unwrap_or("none"),
            t.side_effects,
            "{}·sideEffects 分岔（桌面＝{}）——agent 在两壳看到的副作用种类必须同一句",
            t.id,
            t.side_effects
        );
        assert_eq!(
            ct["requiresApproval"].as_bool().unwrap_or(false),
            t.requires_approval,
            "{}·requiresApproval 分岔（桌面＝{}）——同一道审批⛔ 两壳相反答案",
            t.id,
            t.requires_approval
        );
        assert!(
            ct["surfaces"]
                .as_array()
                .map(|s| s.iter().any(|v| v == "mcp"))
                .unwrap_or(false),
            "{}：契约 mcp 面没它＝mcp-server.cjs 过滤后 agent 看不见这颗",
            t.id
        );
        let want = ct["returns"].as_str().unwrap_or("");
        // R198：契约那一栏用 ` | ` 分互斥下落（语法正本＝shared/returnsShape.ts）⇒ 桌面只要**等于其中一支**即为对齐，
        //   `sys.listTools` 靠这条从"有意分岔名单"里销了账（两壳各交一支，各自都说得出自己交了哪一支）。
        if !want.is_empty() && !want.split(" | ").any(|b| b == t.returns) {
            assert!(known.contains_key(t.id),
                    "{}·returns 分岔而⛔ 在有意分岔名单里（桌面＝{} / 契约＝{}）——要么对齐某一支，要么写清为什么两壳本来不同",
                    t.id, t.returns, want);
        }
        assert!(
            !t.returns.is_empty(),
            "{}：回值形状空牌（tools/list 交出去没人看得懂）",
            t.id
        );
        if t.requires_approval {
            approved.push(t.id);
        }
        checked += 1;
    }
    // ⚠ 门槛：一把"读不到就算过"的尺＝静默全绿（名册 485 那一族）
    assert!(checked >= 8, "对账只跑了 {checked} 颗＝这张表或这把尺坏了");
    // 反向：名单里每一颗**现在确实还分岔**（⛔ 让过期名单把闸养瞎——同 contractReturns ② 那颗"少一颗＝已修好要销账"）
    for (id, why) in known.iter() {
        assert_ne!(
            c[*id]["returns"].as_str().unwrap_or(""),
            DESKTOP_TOOLS
                .iter()
                .find(|t| t.id == *id)
                .map(|t| t.returns)
                .unwrap_or(""),
            "{id} 的有意分岔已经不存在了（{why}）＝这颗名单该销账"
        );
    }
    // 契约 true ∩ 桌面在册 ＝ 桌面审批颗（反向也要相等：契约要点头的颗一旦入册就必须点头）
    let want: Vec<&str> = DESKTOP_TOOLS
        .iter()
        .map(|t| t.id)
        .filter(|id| c[*id]["requiresApproval"].as_bool().unwrap_or(false))
        .collect();
    assert_eq!(
        approved, want,
        "桌面审批颗与契约档位不等（名单＝{:?} / 契约 {:?}）",
        approved, want
    );
}

#[test]
fn handle_line_refuses_without_lying() {
    let root = std::env::temp_dir();
    let bad: Value =
        serde_json::from_str(&handle_line(&root, "not json", &mut fake(true))).unwrap();
    assert_eq!(bad["ok"], json!(false));
    assert_eq!(bad["code"], json!("BAD_REQUEST"));
    assert!(bad.get("hint").is_some(), "协议错不说怎么修＝让调用方猜");
    let ghost: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"fs.nope","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(ghost["ok"], json!(false));
    assert_eq!(ghost["code"], json!("NOT_REGISTERED"));
    assert!(
        ghost["message"]
            .as_str()
            .unwrap()
            .contains("[API_NOT_REGISTERED]"),
        "两壳同码壳⛔ 掉（§4#18）"
    );
    assert_eq!(
        ghost["traceId"].as_str().unwrap().len(),
        8,
        "人手里那串＝账上那行"
    );
}

/// R268／#184：非法输入那一族的**桌面那一侧**读者。名册＝`shared/agentEntryFailures.json`，
/// 同一张表的另两侧＝扩展壳与那颗发进包里的桥（`tests/unit/mcpBridge.test.ts` 的①②格）。
/// ⚠ 两副词表是分层而⛔ 分岔：壳↔执行器用字符串码（这一颗），MCP 客户端↔桥用 JSON-RPC 数值码。
/// 名册点了桌面这颗入口而这里没跑到＝那张表的③那格红（在册⛔ 可达・⛔ 有生产者那一维）。
#[test]
fn agent_entry_failures_match_the_roster() {
    let fx: Value = serde_json::from_str(include_str!("../../shared/agentEntryFailures.json"))
        .expect("名册读不出＝先修名册，⛔ 让这颗尺静默跳过");
    let root = std::env::temp_dir();
    let mut ran = 0usize;
    for (class, row) in fx["expects"].as_object().unwrap() {
        let want = match row.as_object().unwrap().get("desktopPipe") {
            Some(w) => w,
            None => continue,
        };
        if want.get("skip").is_some() {
            assert!(
                !want["skip"].as_str().unwrap().trim().is_empty(),
                "{}・skip 要写 why",
                class
            );
            continue;
        }
        let line = fx["classes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["id"].as_str() == Some(class.as_str()))
            .and_then(|c| c["lines"]["envelope"].as_str())
            .unwrap_or_else(|| panic!("类 {} 没给 envelope 那一行", class));
        let out: Value = serde_json::from_str(&handle_line(&root, line, &mut fake(true))).unwrap();
        assert_eq!(out["ok"], want["ok"], "{}・ok", class);
        assert_eq!(
            out["code"], want["code"],
            "{}·桌面那颗入口交的码与名册不同（同一类非法输入三处两张脸）",
            class
        );
        assert_eq!(
            out["id"], want["id"],
            "{}・那颗 id 要照原样还，认不出才交 null",
            class
        );
        if want["traceId"] == json!(true) {
            assert!(
                out.get("traceId").is_some(),
                "{}・协议错也要带得回账的那串",
                class
            );
        }
        match want.get("hint").and_then(|h| h.as_bool()) {
            Some(true) => assert!(
                out.get("hint").is_some(),
                "{}・协议错不说怎么修＝让调用方猜",
                class
            ),
            Some(false) => assert!(
                out.get("hint").is_none(),
                "{}・名册说这颗⛔ 许带 hint",
                class
            ),
            None => {}
        }
        ran += 1;
    }
    assert!(
        ran > 0,
        "桌面这颗入口一颗案子都没跑＝这一维在尺外空转（名册 996）"
    );
}

/// R200／#137：缺必填那颗要落 `error`（调用方把枪打歪），⛔ 落 `denied`——那词在扩展壳专指
/// "人在浮卡上摇了头"（`toolRegistry.ts` 的 `fail('NOT_APPROVED','denied')`），拿它当万用词
/// 会让读账的一方（人也包括 `sys.readAudit` 那端的 agent）把"实参没带对"听成"用户拒绝了"，
/// 而这两句的下一枪完全不同：前者改实参重打，后者⛔ 重打。
#[test]
fn bridge_logs_bad_args_as_error_not_as_a_human_refusal() {
    let root = std::env::temp_dir().join(format!("vv-mcp-va-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":9,"tool":"fs.writeTextFile","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        out["code"],
        json!("BAD_ARGS"),
        "缺 uri/content＝BAD_ARGS：{out}"
    );
    let day = audit::today();
    let text = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap_or_default();
    let line = text
        .lines()
        .rev()
        .find(|l| l.contains("fs.writeTextFile"))
        .expect("那一枪要上账");
    assert!(
        line.contains(r#""verdict":"error""#),
        "缺实参那颗要落 error，账上却是：{line}"
    );
    assert!(
        !line.contains(r#""verdict":"denied""#),
        "`denied` 专指人摇头，⛔ 当万用词：{line}"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// #135 收口：在场≠合法——必填在场而类型对不上（uri:42）也要当场 BAD_ARGS 点名，
/// 句子与扩展壳 `toolRegistry.ts` 那句逐字同串（两壳两张脸＝账⛔ 能并读）。
/// 判据主人＝`gates::arg_type_ok`（镜像 `shared/apiProbe.ts::argTypeOk`，预演同吃）；
/// 同一颗枪走 sys.describeTool 的预演要交同一句——预演与执行闸分家＝预演⛔ 能当证据。
#[test]
fn bridge_rejects_present_but_mistyped_args() {
    let root = std::env::temp_dir().join(format!("vv-mcp-135-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":11,"tool":"fs.writeTextFile","args":{"uri":42,"content":"x"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        out["code"],
        json!("BAD_ARGS"),
        "uri 在场而类型不合＝BAD_ARGS（在场≠合法）：{out}"
    );
    assert!(
        out["message"]
            .as_str()
            .unwrap_or("")
            .contains("[API_BAD_ARGS]"),
        "两壳同码壳⛔ 掉"
    );
    assert!(
        out["message"]
            .as_str()
            .unwrap_or("")
            .contains("实参类型不合：uri"),
        "要点名那颗坏类型实参：{out}"
    );
    assert!(!out["hint"].is_null(), "拒了不说怎么修＝让调用方猜：{out}");
    let probe: Value = serde_json::from_str(&handle_line(&root, r#"{"id":12,"tool":"sys.describeTool","args":{"tool":"fs.writeTextFile","args":{"uri":42,"content":"x"}}}"#, &mut fake(true))).unwrap();
    assert_eq!(probe["ok"], json!(true), "预演零副作用照走：{probe}");
    assert_eq!(
        probe["result"]["gates"]["badTypes"],
        json!(["uri"]),
        "预演也要点名那颗（同尺）：{probe}"
    );
    assert!(
        probe["result"]["gates"]["blockers"]
            .as_array()
            .unwrap_or(&vec![])
            .iter()
            .any(|b| b.as_str().unwrap_or("").contains("实参类型不合：uri")),
        "预演句子与执行闸同串：{probe}"
    );
    let fine: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":13,"tool":"bindings.get","args":{"doc":"top.v"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        fine["ok"],
        json!(true),
        "类型对得上的枪照走（⛔ 把类型闸做成新墙）：{fine}"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn host_read_source_mcp_reuses_the_rpc_rules_and_honors_the_overlay() {
    let root = std::env::temp_dir().join(format!("vv-mcp-read-source-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join("p117-soak")).unwrap();
    let source = "module bitmix; endmodule\n";
    std::fs::write(root.join("p117-soak/bitmix.v"), source).unwrap();
    std::fs::write(root.join("notes.txt"), "not source").unwrap();
    std::fs::write(
        root.join("large.v"),
        vec![b'x'; crate::protocol::SOURCE_READ_CAP_BYTES as usize + 1],
    )
    .unwrap();
    fn fire(root: &std::path::Path, host: &mut FakeHost, body: &str) -> Value {
        serde_json::from_str(&handle_line(root, body, host)).expect("MCP 回包不是合法 json")
    }

    let mut host = fake(false);
    let good = fire(
        &root,
        &mut host,
        r#"{"id":1,"tool":"host.readSource","args":{"path":"p117-soak/bitmix.v"}}"#,
    );
    assert_eq!(good["ok"], json!(true), "Agent 读不到夹具源码: {good}");
    assert_eq!(
        good["result"],
        json!({ "name": "p117-soak/bitmix.v", "content": source })
    );
    assert!(
        host.seen.is_empty() && host.writes.is_empty(),
        "只读源码桥不该问审批或走写面: {:?} / {:?}",
        host.seen,
        host.writes
    );

    assert_eq!(
        fire(
            &root,
            &mut host,
            r#"{"id":2,"tool":"host.readSource","args":{}}"#
        )["code"],
        json!("BAD_ARGS")
    );
    assert_eq!(
        fire(
            &root,
            &mut host,
            r#"{"id":3,"tool":"host.readSource","args":{"path":7}}"#
        )["code"],
        json!("BAD_ARGS")
    );
    assert_eq!(
        fire(
            &root,
            &mut host,
            r#"{"id":4,"tool":"host.readSource","args":{"path":"notes.txt"}}"#
        )["code"],
        json!("BAD_ARGS")
    );
    assert_eq!(
        fire(
            &root,
            &mut host,
            r#"{"id":5,"tool":"host.readSource","args":{"path":"gone.v"}}"#
        )["code"],
        json!("NOT_FOUND")
    );
    assert_eq!(
        fire(
            &root,
            &mut host,
            r#"{"id":6,"tool":"host.readSource","args":{"path":"large.v"}}"#
        )["code"],
        json!("TOO_LARGE")
    );

    let catalog: Value = fire(
        &root,
        &mut host,
        r#"{"id":7,"tool":"sys.listTools","args":{}}"#,
    );
    let card = catalog["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["id"] == json!("host.readSource"))
        .expect("目录没有 host.readSource");
    assert_eq!(card["surfaces"], json!(["rpc", "mcp"]));
    assert_eq!(card["requiresApproval"], json!(false));
    assert_eq!(card["schema"]["required"], json!(["path"]));

    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv/api.json"),
        r#"{"tools":{"host.readSource":{"surfaces":[]}}}"#,
    )
    .unwrap();
    let denied = fire(
        &root,
        &mut host,
        r#"{"id":8,"tool":"host.readSource","args":{"path":"p117-soak/bitmix.v"}}"#,
    );
    assert_eq!(
        denied["code"],
        json!("SURFACE_DENIED"),
        "工程裁掉 mcp 后仍能读＝覆盖档没生效: {denied}"
    );
    let narrowed: Value = fire(
        &root,
        &mut host,
        r#"{"id":9,"tool":"sys.listTools","args":{}}"#,
    );
    let narrowed_card = narrowed["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["id"] == json!("host.readSource"))
        .unwrap();
    assert_eq!(
        narrowed_card["surfaces"],
        json!([]),
        "目录仍报旧端点＝目录与闸各说各话"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn bindings_get_reads_the_same_chain_as_rpc() {
    let root = std::env::temp_dir().join(format!("vv-mcp-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join("sub")).unwrap();
    std::fs::write(
        root.join(".verilogviz.json"),
        r#"{"bindings":{"top.v::a1":"adder.v"}}"#,
    )
    .unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true));
    // R301／#193：mcp 面那张牌与契约都写 `bindings:Record<string,string>` ⇒ 回包要包这一层
    //（旧形交**裸图**＝牌吹了回包没有的键）。⛔ 把这格抄窄成"有 bindings 这颗"就完事——
    // 它的本体是**链合并后的那颗值真在**（与 RPC `getAllBindings` 同一条主人）。
    assert_eq!(
        out["result"]["bindings"]["top.v::a1"],
        json!("adder.v"),
        "链读的不是同一份／包装把值挤掉了：{out}"
    );
    assert!(
        out["result"].get("top.v::a1").is_none(),
        "裸图那一支⛔ 一起留着＝两壳同一面两种形状：{out}"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R200／#116：工程 `.vv/api.json` 在桌面桥那条线上**真被读**——三档下落各一格，
/// 反向那档（没那份档＝在册那颗照打）必钉：⛔ 把"没档"读成"全关"会当场打死 agent 那条线。
#[test]
fn bridge_follows_the_project_overlay_surfaces() {
    let root = std::env::temp_dir().join(format!("vv-mcp-ov-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let no_file: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        no_file["ok"],
        json!(true),
        "没那份档时桥照旧服务在册那颗（fail-open 的**这一档**是设计）"
    );
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv").join("api.json"),
        "{\"surfacesGlobal\":{\"mcp\":false}}",
    )
    .unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(false), "工程关掉 mcp＝这颗必拒");
    assert_eq!(
        out["code"],
        json!("SURFACE_DENIED"),
        "那颗码要说得出是端点闸挡的（⛔ 混进 NOT_REGISTERED）"
    );
    assert!(
        out["message"]
            .as_str()
            .unwrap_or("")
            .contains("[API_SURFACE_DENIED]"),
        "两壳同形：带 [API_* 前缀"
    );
    assert_eq!(out["hint"], json!(crate::gates::hint_for("SURFACE_DENIED")));
    let day = audit::today();
    let text = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap_or_default();
    assert!(
        text.contains("\"surface-denied\""),
        "端点闸那一挡要落账：{text}"
    );
    // 只裁一颗时别那颗照旧通（⛔ 一份档砖死全应用）
    std::fs::write(
        root.join(".vv").join("api.json"),
        "{\"tools\":{\"bindings.get\":{\"surfaces\":[\"rpc\"]}}}",
    )
    .unwrap();
    let cut: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        cut["code"],
        json!("SURFACE_DENIED"),
        "把一颗裁到只剩 rpc＝桥那条线必拒"
    );
    let other: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(other["ok"], json!(true), "只裁一颗，别那颗照旧通");
    std::fs::remove_dir_all(&root).ok();
}

/// ②（2026-11-07 指挥裁决）：「工具不可用」两壳同一颗对外码——注册表查无先查契约再喊。
/// 三档逐颗钉：契约在册 mcp 未暴露 ⇒ SURFACE_DENIED（detail=surface-off，与扩展壳同码同 detail）；
/// 契约也查无 ⇒ NOT_REGISTERED（detail=unknown）；契约占着 mcp 面而本壳没实现 ⇒ NOT_REGISTERED
/// （detail=shell-unimplemented——豁免册 expectCode 有据钉的那一族）。反向自证：摘契约先查支＝
/// 第一档回落 NOT_REGISTERED＝本格红（差分台表面探针案两壳 code 不同码，格六同步红）。
#[test]
fn unregistered_tool_asks_the_contract_before_answering() {
    let root = std::env::temp_dir().join(format!("vv-mcp-unavail-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    // ① 契约在册（ui-only）而 mcp 未暴露＋桌面未注册 ⇒ SURFACE_DENIED（旧形 NOT_REGISTERED＝两壳两码）
    // R496 换靶：原载体 fs.copyPath 升 mcp 面（桌面同批在册）后这支探针失效＝改用 compile.auditBindings
    //（ui-only 那族的现役证人，与语料 surface.compile.auditBindings 案同靶——两壳同一颗码互证）。
    let off: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"compile.auditBindings","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(off["ok"], json!(false));
    assert_eq!(
        off["code"],
        json!("SURFACE_DENIED"),
        "契约在册 mcp 未暴露＝与扩展壳同一颗码: {off}"
    );
    assert_eq!(
        off["detail"],
        json!("surface-off"),
        "内部原因归 detail: {off}"
    );
    assert_eq!(
        off["hint"],
        json!(crate::gates::hint_for("SURFACE_DENIED")),
        "hint 走那颗主人: {off}"
    );
    // ② 契约也查无 ⇒ NOT_REGISTERED（detail=unknown）
    let unk: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"no.such.tool","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(unk["code"], json!("NOT_REGISTERED"), "{unk}");
    assert_eq!(unk["detail"], json!("unknown"), "{unk}");
    // ③ R457：`shell-unimplemented`（契约占 mcp 面而本壳没实现）当前**无活靶**。
    // R456 豁免集清零后，契约 mcp 面 ⊆ 桌面注册表，由
    // `contract_mcp_minus_desktop_is_exactly_the_exempt_set` 逐颗钉着。
    // 两版假靶都不成立：① overlay 现造 `fake.mcpOnly` ⇒ fold_api_overlay 只折
    // 已在册 id，contract_has=false ⇒ unknown；② 拿 rpc-only 的 host.jumpToSource
    // 用 overlay 放宽到 mcp ⇒ 「只许加严」规则保留原面 ⇒ SURFACE_DENIED。
    // ⇒ 本格改为：差集真判据（打破即有活靶，本格报出该补真打臂）＋
    //   分支源码静态钉（⛔ 让人把无人覆盖的分支悄悄删掉）。
    let d = crate::gates::defaults();
    let mcp_ids: Vec<String> = d["tools"]
        .as_object()
        .unwrap()
        .iter()
        .filter(|(_, v)| {
            v["surfaces"]
                .as_array()
                .map(|a| a.iter().any(|x| x.as_str() == Some("mcp")))
                .unwrap_or(false)
        })
        .map(|(k, _)| k.clone())
        .collect();
    let gap: Vec<&String> = mcp_ids
        .iter()
        .filter(|id| !DESKTOP_TOOLS.iter().any(|t| &t.id == *id))
        .collect();
    assert!(
        gap.is_empty(),
        "契约 mcp 面 ⊆ 桌面注册表被打破＝shell-unimplemented 重新有活靶，本格要补回真打臂: {gap:?}"
    );
    assert!(
        include_str!("mcpserver.rs")
            .contains(r#""detail": if contract_has { "shell-unimplemented" } else { "unknown" }"#),
        "shell-unimplemented 分支被摘＝将来占面未实现会静默退化成 unknown，回归没人守"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R432（闸④・与闸②同一颗源）：工程 `.vv/api.json` 把一颗**静态放开**的写面**加严**成"要人点头"，
/// 桌面桥这条线必须真去问人。旧形状＝那一行吃静态 `dt.requires_approval`，那份加严在桌面壳⛔ 有人读，
/// 而扩展壳 `toolRegistry.executeTool` 读的是折后的 `ct.requiresApproval`＝**同一道闸两壳相反答案**，
/// 且最坏一档正是用户自己写给 agent 的那道防线（收紧后 agent 的枪照样直接落盘，账上还写着 auto）。
/// 两臂互相为证：只摆"有档⇒问人"那一臂，一把恒真的尺也绿（名册 939 那一族）⇒ 无档那一臂要量到
/// "⛔ 问人而一路走进分发臂"。目录那一行（`tools/list`）同批问——它与 `surfaces` 本来就在同一颗行上，
/// 一颗吃契约一颗吃静态表＝目录自己两张脸（`mcp/mcp-server.cjs` 还拿那颗键给等浮卡的工具分超时档）。
/// 反方向（工程写 `false` 想放宽）也钉一颗：下限由注册表守＝`gates::approval_required` 那颗 `default`。
#[test]
fn bridge_follows_the_project_overlay_approval_tightening() {
    let root = std::env::temp_dir().join(format!("vv-mcp-ov-appr-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    // 靶心＝`fs.delete`：桌面在册的写面、静态 `requires_approval:false`、契约里那颗键缺席（折出来＝false）、
    // mcp 面在册，且 `approval::facts_for` 给它配了事实形（`kind:'delete'`）⇒ 加严后弹的是**看得见目标**的卡
    //（换一颗没事实形的工具来演＝量到"盲批"那一族，与本档要证的维⛔ 同一颗）。
    let row = |id: &str| -> Value {
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":99,"tool":"sys.listTools"}"#,
            &mut fake(true),
        ))
        .expect("目录那一枪的回包不是合法 json");
        assert_eq!(out["ok"], json!(true), "目录自己⛔ 通得了还问哪颗档: {out}");
        out["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["id"] == json!(id))
            .cloned()
            .unwrap_or_else(|| panic!("目录里没有 {id}"))
    };
    let day = audit::today();
    let ledger = |trace: &str| -> String {
        let raw = std::fs::read_to_string(
            root.join(".vv")
                .join("audit")
                .join(format!("trace-{day}.jsonl")),
        )
        .unwrap_or_default();
        raw.lines()
            .find(|l| l.contains(trace))
            .unwrap_or_default()
            .to_string()
    };

    // ── 臂 A（⛔ 那份档）：静态度＝放开＝⛔ 问人，一枪走到分发臂（台架故意摇头：这一臂要量的正是"根本没问到它头上"）。
    let mut a = fake(false);
    let shot_a: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"fs.delete","args":{"uri":"top.v"}}"#,
        &mut a,
    ))
    .unwrap();
    assert!(
        a.seen.is_empty(),
        "没那份档时闸④⛔ 问人（无档那一臂问到了＝下一臂的差值⛔ 来自那份档）：{:?}",
        a.seen
    );
    assert_eq!(
        a.writes,
        vec!["fs.delete".to_string()],
        "⛔ 问人就该一路走到分发臂（旧代码与新代码在这一臂同绿＝它只当对照）：{shot_a}"
    );
    assert_eq!(
        shot_a["code"],
        json!("NOT_REGISTERED"),
        "FakeHost 的实体故意缺席＝过了闸的那张凭据：{shot_a}"
    );
    assert_eq!(
        row("fs.delete")["requiresApproval"],
        json!(false),
        "没那份档＝目录念静态度"
    );
    assert_eq!(
        row("fs.writeTextFile")["requiresApproval"],
        json!(true),
        "没人收紧的那颗照旧念它自己的档（对账尺＝registry_authorization_matches_the_contract）"
    );

    // ── 臂 B（有档＋摇头）：加严生效＝问过人才叫实体，拒单 NOT_APPROVED，账上那颗 verdict 归 denied。
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"tools":{"fs.delete":{"requiresApproval":true}}}"#,
    )
    .unwrap();
    let mut b = fake(false);
    let shot_b: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"fs.delete","args":{"uri":"top.v"}}"#,
        &mut b,
    ))
    .unwrap();
    assert_eq!(
        b.seen.len(),
        1,
        "工程把那颗拧成要点头＝桌面这条线必须问过人才动盘（旧形状读静态表＝那份档⛔ 有人读）"
    );
    assert_eq!(
        b.seen[0].0, "fs.delete",
        "问到的该是这一枪那颗：{:?}",
        b.seen
    );
    assert_eq!(
        b.seen[0].1["kind"],
        json!("delete"),
        "递上去的是**事实**（⛔ 看不见目标的允许票）：{}",
        b.seen[0].1
    );
    assert_eq!(
        b.seen[0].1["target"],
        json!("top.v"),
        "事实里那颗目标＝这一枪点名的那颗：{}",
        b.seen[0].1
    );
    assert!(
        b.writes.is_empty(),
        "没人点头＝⛔ 走到分发臂：{:?}",
        b.writes
    );
    assert_eq!(
        shot_b["code"],
        json!("NOT_APPROVED"),
        "摇头的下落与扩展壳同码：{shot_b}"
    );
    let line_b = ledger(shot_b["traceId"].as_str().unwrap_or(""));
    assert!(
        line_b.contains(r#""verdict":"denied""#) && line_b.contains("fs.delete"),
        "摇头这行没上账（或上的⛔ 这颗）：{line_b}"
    );

    // ── 臂 C（有档＋点头・走**生产** fs 臂）：过了闸才真动盘，且成功那行的账归 approved。
    //（旧代码在这一档念 auto＝账上那句「没人点过头」是假的；FakeHost 的实体故意 NOT_REGISTERED，
    //  成功行走不到，所以这一臂换台架 FacesHost：它的 fs.delete 臂接的就是生产 `fs_delete_tool`，⛔ 养第二套写面。）
    std::fs::write(root.join("top.v"), "module top; endmodule\n").unwrap();
    let mut c = FacesHost {
        allow: true,
        root: root.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: None,
    };
    let shot_c: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"fs.delete","args":{"uri":"top.v"}}"#,
        &mut c,
    ))
    .unwrap();
    assert_eq!(
        c.seen.len(),
        1,
        "点头那一发同样要问过人才算真经浮卡：{:?}",
        c.seen
    );
    assert_eq!(
        shot_c["ok"],
        json!(true),
        "点过头后该放行进生产臂：{shot_c}"
    );
    assert!(
        !root.join("top.v").exists(),
        "闸放过＝这一枪真落盘（⛔ 只量回包脸）：{shot_c}"
    );
    // 成功那发的信封⛔ 带 traceId（R307 记着的那笔欠账），所以按「最近一颗 fs.delete 那一行」取：账 append-only・臂按序跑。
    let all = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap_or_default();
    let line_c = all
        .lines()
        .rev()
        .find(|l| l.contains(r#""tool":"fs.delete""#))
        .unwrap_or_default()
        .to_string();
    assert!(line_c.contains(r#""verdict":"approved""#), "加严那颗过了浮卡而账上⛔ 记 approved（旧代码念 auto＝账替闸撒了句「没人点过头」）：{line_c}");

    // ── 目录同一行（缺陷的第二张脸）：闸读到了而目录⛔ 这么念＝agent 看到的元数据与闸的行为两张脸。
    assert_eq!(
        row("fs.delete")["requiresApproval"],
        json!(true),
        "目录那颗键⛔ 跟着生效契约＝#151 那一族回来了（同一行的 surfaces 早就吃了契约）"
    );
    assert_eq!(
        row("host.copyToSandbox")["requiresApproval"],
        json!(false),
        "没人收紧的那颗被牵连改值＝目录又长成一份自己编的账"
    );

    // ── 臂 D（反方向・⛔ 放宽）：工程把一颗静态要点头的写成 false＝照旧要问人（下限＝注册表那颗值）。
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"tools":{"fs.writeTextFile":{"requiresApproval":false}}}"#,
    )
    .unwrap();
    let mut d = fake(false);
    let shot_d: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"fs.writeTextFile","args":{"uri":"top.v","content":"x"}}"#,
        &mut d,
    ))
    .unwrap();
    assert_eq!(
        d.seen.len(),
        1,
        "overlay 写 false 放宽不了静态 true 那颗（闸④的下限归注册表）：{:?}",
        d.seen
    );
    assert_eq!(
        shot_d["code"],
        json!("NOT_APPROVED"),
        "放宽那一档的下落与摇头同码：{shot_d}"
    );
    assert_eq!(
        row("fs.writeTextFile")["requiresApproval"],
        json!(true),
        "目录跟着那份档放宽＝工程拿到了松闸的权力"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// 完全访问不是总 bypass：只有本窗实例管＋窄安全写名单免普通卡，根管/破坏性/shell/外部路径照旧拒。
#[test]
fn full_access_bypasses_only_instance_pipe_project_local_safe_writes() {
    let root = std::env::temp_dir().join(format!("vv-mcp-full-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv/api.json"),
        r#"{"tools":{"fs.delete":{"requiresApproval":true},"sys.exec":{"requiresApproval":true}}}"#,
    )
    .unwrap();
    std::fs::write(root.join("top.v"), "module old; endmodule\n").unwrap();
    let mut host = consent_host(&root, true);

    let write = json!({ "id": 1, "tool": "fs.writeTextFile", "args": { "uri": "top.v", "content": "module new; endmodule\n", "overwrite": true } }).to_string();
    let out: Value = serde_json::from_str(&handle_line(&root, &write, &mut host)).unwrap();
    assert_eq!(
        out["ok"],
        json!(true),
        "本窗明确完全访问仍被普通写审批拦下：{out}"
    );
    assert!(
        host.inner.seen.is_empty(),
        "窄名单安全写不该再弹普通审批：{:?}",
        host.inner.seen
    );
    assert_eq!(host.inner.writes, vec!["fs.writeTextFile".to_string()]);
    assert_eq!(
        std::fs::read_to_string(root.join("top.v")).unwrap(),
        "module new; endmodule\n",
        "回包成功但盘没改"
    );
    let day = audit::today();
    let book =
        std::fs::read_to_string(root.join(".vv/audit").join(format!("trace-{day}.jsonl"))).unwrap();
    let line = book
        .lines()
        .rev()
        .find(|l| l.contains(r#""tool":"fs.writeTextFile""#))
        .unwrap_or_default();
    assert!(
        line.contains(r#""verdict":"auto""#),
        "自动执行不能记账成有人批准：{line}"
    );
    assert!(
        line.contains("完全访问：本窗显式选择，工程内安全写工具自动执行"),
        "自动放行必须留明确同意来源：{line}"
    );

    host.set_instance_pipe(false); // 同一颗桥的外部根管
    let root_pipe: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"fs.writeTextFile","args":{"uri":"root-pipe.v","content":"x"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        root_pipe["code"],
        json!("NOT_APPROVED"),
        "根管借到了面板的完全访问：{root_pipe}"
    );
    assert_eq!(host.inner.seen.len(), 1, "根管必须走普通审批");
    assert!(!root.join("root-pipe.v").exists());

    host.set_instance_pipe(true);
    let outside_name = format!("{}-escape.v", root.file_name().unwrap().to_string_lossy());
    let outside_path = root.parent().unwrap().join(&outside_name);
    let outside_req = json!({ "id": 3, "tool": "fs.writeTextFile", "args": { "uri": format!("../{outside_name}"), "content": "x" } }).to_string();
    let outside: Value =
        serde_json::from_str(&handle_line(&root, &outside_req, &mut host)).unwrap();
    assert_eq!(
        outside["code"],
        json!("BAD_ARGS"),
        "完全访问不能绕工程内路径校验：{outside}"
    );
    assert_eq!(
        host.inner.writes.len(),
        2,
        "外部路径进入共享写面臂后必须由 root_rel_of 拒绝"
    );
    assert!(!outside_path.exists(), "外部路径真的落盘了");
    assert_eq!(
        std::fs::read_to_string(root.join("top.v")).unwrap(),
        "module new; endmodule\n",
        "外部路径拒单伤到了工程内文件"
    );

    let delete: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"fs.delete","args":{"uri":"top.v"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        delete["code"],
        json!("NOT_APPROVED"),
        "完全访问放行了破坏性删除：{delete}"
    );
    assert_eq!(host.inner.seen.len(), 2, "删除仍须普通审批");
    assert!(root.join("top.v").exists(), "拒绝后文件真被删了");

    let exec: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":5,"tool":"sys.exec","args":{"command":"echo should-not-run"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        exec["code"],
        json!("ALLOW_CLOSED"),
        "完全访问不能代开独立 shell 开关：{exec}"
    );
    assert_eq!(host.inner.seen.len(), 2, "shell 开关关着时先拒，⛔ 到审批");
    std::fs::create_dir_all(root.join(".vscode")).unwrap();
    std::fs::write(
        root.join(".vscode/settings.json"),
        r#"{"verilogViz.agent.allowShell":true}"#,
    )
    .unwrap();
    let exec_open: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":6,"tool":"sys.exec","args":{"command":"echo should-not-run"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        exec_open["code"],
        json!("NOT_APPROVED"),
        "shell 单独开启也不等于 MCP sys.exec 免审：{exec_open}"
    );
    assert_eq!(host.inner.seen.len(), 3, "sys.exec 不在安全写窄名单");
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn full_access_keeps_earlier_gates_and_default_host_fail_closed() {
    let root = std::env::temp_dir().join(format!("vv-mcp-full-gates-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let mut no_consent = FacesHost {
        allow: false,
        root: root.clone(),
        seen: Vec::new(),
        writes: Vec::new(),
        outside_choice: None,
    };
    let denied: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"x"}}"#,
        &mut no_consent,
    ))
    .unwrap();
    assert_eq!(
        denied["code"],
        json!("NOT_APPROVED"),
        "测试/生产默认宿主不能悄悄获得完全访问"
    );
    assert_eq!(no_consent.seen.len(), 1);
    assert!(no_consent.writes.is_empty());

    let mut host = consent_host(&root, true);
    let missing: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"fs.writeTextFile","args":{"content":"x"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(missing["code"], json!("BAD_ARGS"), "必填闸必须先于完全访问");
    let bad_type: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":7}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        bad_type["code"],
        json!("BAD_ARGS"),
        "类型闸必须先于完全访问"
    );
    assert!(host.inner.seen.is_empty() && host.inner.writes.is_empty());

    std::fs::write(
        root.join(".vv/api.json"),
        r#"{"surfacesGlobal":{"mcp":false}}"#,
    )
    .unwrap();
    let surface: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"x"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        surface["code"],
        json!("SURFACE_DENIED"),
        "端点闸必须先于完全访问"
    );
    std::fs::write(root.join(".vv/api.json"), r#"{}"#).unwrap();
    std::fs::write(
        root.join(".vv/api.grants.json"),
        r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools"]}}"#,
    )
    .unwrap();
    let grant: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":5,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"x"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        grant["code"],
        json!("NOT_GRANTED"),
        "授权闸必须先于完全访问"
    );
    assert!(host.inner.seen.is_empty() && host.inner.writes.is_empty());
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn full_access_mcp_allowlist_excludes_destructive_external_and_system_tools() {
    for tool in [
        "fs.writeTextFile",
        "fs.appendTextFile",
        "bindings.set",
        "bindings.complete",
        "circuits.toggle",
        "circuits.patchCell",
        "circuits.editGraph",
    ] {
        assert!(
            full_access_mcp_tool(tool),
            "安全工程内编辑应在窄名单：{tool}"
        );
    }
    for tool in [
        "fs.delete",
        "fs.move",
        "fs.rename",
        "fs.import",
        "fs.duplicateFile",
        "fs.duplicateFolder",
        "sys.exec",
        "sys.runTests",
        "sys.reloadHost",
        "user.installTool",
        "user.uninstallTool",
        "host.setConfig",
        "host.importLegacyData",
        "host.saveExportFile",
        "host.restoreSnapshot",
        "compile.compileAndShow",
        "compile.completeBindings",
        "sim.toggle",
        "circuits.undoEdit",
    ] {
        assert!(
            !full_access_mcp_tool(tool),
            "危险/外部/系统工具绝不能进免审名单：{tool}"
        );
    }
    let src = include_str!("mcpserver.rs");
    let serve = src
        .split("fn serve_one_pipe")
        .nth(1)
        .unwrap()
        .split("fn serve_conn")
        .next()
        .unwrap();
    let mark = serve
        .find("host.set_instance_pipe(!yield_if_busy)")
        .expect("实例管标记没了");
    let call = serve
        .find("serve_conn(accepted, host, rr)")
        .expect("serve_conn 调用没了");
    assert!(mark < call, "必须先标实例管再处理请求，⛔ 根管借同意");
    let compact: String = src.chars().filter(|c| !c.is_whitespace()).collect();
    assert!(
        compact.contains("self.instance_pipe&&crate::agent::explicit_full_access(&self.root)"),
        "生产同意必须同时认私有管与同根 picked 槽"
    );
    assert!(
        compact.contains("fnagent_full_access(&self)->bool{false}"),
        "默认宿主必须 fail-closed"
    );
}

/// R200 束2／#116 最后一半＋#130：`.vv/api.grants.json` 在桌面桥那条线上**真被读**，
/// 且绑的是运行期真交回的那颗身份名（`agent`——旧词表 `mcp:<serverId>` 全仓无生产者，闸③因此⛔ 够得着）。
/// 三格各钉一头：没那份档＝照旧全通（fail-open 的**这一档**是设计）、绑了＝白名单外必拒、
/// **硬序**＝同一颗既没授权又缺实参的调用要交回 NOT_GRANTED（⛔ 把 agent 支去补一颗本来轮不到的实参）。
#[test]
fn bridge_follows_the_project_grants_byte_boundaries() {
    let root = std::env::temp_dir().join(format!("vv-mcp-gr-bytes-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let fixtures: Value =
        serde_json::from_str(include_str!("../../shared/apiGrantsFixtures.json")).unwrap();
    let cases: Vec<_> = fixtures["cases"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["diskDeny"] == json!(true))
        .collect();
    assert!(!cases.is_empty());
    for c in cases {
        std::fs::write(
            root.join(".vv/api.grants.json"),
            c["grantsText"].as_str().unwrap().as_bytes(),
        )
        .unwrap();
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":1,"tool":"bindings.get","args":{}}"#,
            &mut fake(true),
        ))
        .unwrap();
        assert_eq!(out["code"], json!("NOT_GRANTED"), "{}: {out}", c["name"]);
    }
    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn bridge_follows_the_project_grants_subject() {
    let root = std::env::temp_dir().join(format!("vv-mcp-gr-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let plain: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        plain["ok"],
        json!(true),
        "没那份档案时⛔ 拦 agent（与端点闸同一副下落）"
    );
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
            root.join(".vv").join("api.grants.json"),
            r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["bindings.get","sys.listTools","sys.readAudit"]}}"#,
        )
        .unwrap();
    let kept: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(kept["ok"], json!(true), "白名单里那颗照旧通：{kept}");
    // fs.writeTextFile 的必填＝uri/content，这里**故意都不带**：闸序若反了，红名会是 BAD_ARGS。
    let cut: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"fs.writeTextFile","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        cut["code"],
        json!("NOT_GRANTED"),
        "硬序：档案先于必填，实际交回＝{cut}"
    );
    assert!(
        cut["message"]
            .as_str()
            .unwrap_or("")
            .contains("[API_NOT_GRANTED]"),
        "两壳同形：带 [API_* 前缀"
    );
    assert!(
        cut["message"].as_str().unwrap_or("").contains("agent"),
        "要说得出是哪颗调用方身份被裁：{cut}"
    );
    assert!(cut["hint"].is_string(), "拒单必带下一步（那条纪律）");
    let day = audit::today();
    let text = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap_or_default();
    assert!(
        text.contains(r#""verdict":"not-granted""#),
        "档案闸那一挡要落账：{text}"
    );
    assert!(
        !text.contains("缺必填实参"),
        "那颗从未走到必填闸——账上⛔ 该有它的拒单：{text}"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R240／#116 余下半：**同一颗进程里改档，下一枪就按新档判**（桌面 `gates::grants_effective` 逐枪现读）。
/// 这一格量的是先前那批闸③格子够不到的那一半——`bridge_follows_the_project_grants_byte_boundaries` 的循环里
/// 每案期望都是「拒」⇒ 就算只读第一份然后全缓存，它也照绿（名册 411 那一族恒真）。这里把**下落反过来**：
/// 先拒（白名单外）→ 就地改档（放进白名单）→ 再打同一颗＝放行，⛔ 换进程、⛔ 重启；
/// 然后再反向一次（摘掉那颗＝重新收窄），两半都归下一枪。
/// 扩展壳自 R240 起跟上同一口径（`executeTool` 头上那一发 `freshGrants`），正件在
/// `tests/unit/extensionHost.test.ts` 的「闸③臂⑥」——两壳各量各的，⛔ 拿一边的读数替另一边说话。
#[test]
fn bridge_rereads_the_grants_file_on_every_call() {
    let root = std::env::temp_dir().join(format!("vv-mcp-gr-hot-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let deny = r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools"]}}"#;
    let allow = r#"{"subjects":{"agent":"readonly"},"profiles":{"readonly":["sys.listTools","bindings.get"]}}"#;
    std::fs::write(root.join(".vv/api.grants.json"), deny).unwrap();
    let first: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        first["code"],
        json!("NOT_GRANTED"),
        "起手那一枪就该被旧白名单拦（否则下面「改档后放行」量不到东西）：{first}"
    );
    // 用户就地改档：⛔ 换进程、⛔ 重启窗口
    std::fs::write(root.join(".vv/api.grants.json"), allow).unwrap();
    let second: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        second["ok"],
        json!(true),
        "改档后下一枪仍被拦＝档案被 cache 在第一发上（扩展壳 R240 之前正是这么坏的）：{second}"
    );
    std::fs::write(root.join(".vv/api.grants.json"), deny).unwrap();
    let third: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"bindings.get","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        third["code"],
        json!("NOT_GRANTED"),
        "摘掉绑定后下一枪照旧放行＝只朝「放宽」那一半现读，收窄还守着旧档：{third}"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R242／#174：`.vv/api.json`（能力契约覆盖）也是**每一发现读**——桌面把 `gates::effective(root)`
/// 摊在每一发决策头上（Rpc 支路・`doc_line_closed`・`status`・桥的三发），改完那份档下一枪就按新账判。
/// 为什么还要再立一格：先前那两档各⛔ 够到这一维——`rpc_surface_gate_follows_the_project_overlay`
/// 把 `fold_api_overlay(Some(…))` 的**字面量结果**直接交给 `gate_rpc`＝证到判定而⛔ 证到"读盘→生效"
/// （#129 那一族），`bridge_follows_the_project_overlay` 只走"关掉"那一向（名册 939：一族格子期望
/// 全朝同一个下落时，缓存了第一份也照绿）。这里两个方向都在**同一颗进程**里量。
/// 扩展壳同口径的正件＝`tests/unit/extensionHost.test.ts` 的「R243（#174 行为格）」与「#174（R243）」两格（rpc 线・文档通道，各两向）＋`apiOverlay.test.ts` ⑧ 那组接线锚。
#[test]
fn bridge_rereads_the_overlay_file_on_every_call() {
    let root = std::env::temp_dir().join(format!("vv-mcp-ov-hot-{}", audit::trace_id()));
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    let closed = r#"{"surfacesGlobal":{"mcp":false}}"#;
    let open = r#"{"surfacesGlobal":{"mcp":true}}"#;
    std::fs::write(root.join(".vv/api.json"), closed).unwrap();
    let cut: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        cut["code"],
        json!("SURFACE_DENIED"),
        "起手要被那份关档拦住（否则下面「改回开着后放行」量不到东西）：{cut}"
    );
    std::fs::write(root.join(".vv/api.json"), open).unwrap();
    let ok: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        ok["ok"],
        json!(true),
        "改回开着之后下一枪仍被拦＝生效账被 cache 在第一发上（扩展壳 R242 之前正是这么坏的）：{ok}"
    );
    std::fs::write(root.join(".vv/api.json"), closed).unwrap();
    let cut2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"sys.listTools"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        cut2["code"],
        json!("SURFACE_DENIED"),
        "再关一次不生效＝只朝「放宽」那一半现读，收窄还守着旧账：{cut2}"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R200／#146（D1）：主形态上 agent 从此能问"这颗我现在能打吗、被哪道闸拦"而⛔ 先打一枪。
/// 走**真桥**（`handle_line`）＝注册表、分发臂、`gates::probe`、生效契约与档案全串在一起过一遍。
/// 三档各钉一头：本壳没这颗＝"未登记"（#146 的本体就是这一档）・缺必填要点名是哪颗・
/// 工程把这颗的 mcp 面裁掉＝要说得出是**这颗的 surfaces**而⛔ 说成总闸（闸②两半分得开）。
#[test]
fn describe_tool_answers_without_firing_the_shot() {
    let root = std::env::temp_dir().join(format!("vv-mcp-describe-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let ok: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.describeTool","args":{"tool":"bindings.get"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        ok["ok"],
        json!(true),
        "预演本身⛔ 被拦（它是只读元数据面）：{ok}"
    );
    let got = &ok["result"];
    assert_eq!(got["tool"], json!("bindings.get"));
    assert_eq!(
        got["gates"]["verdict"],
        json!("ready"),
        "在册＋契约有账＋mcp 开着＝ready：{got}"
    );
    assert!(
        got["card"].is_object(),
        "深档要带本壳那颗卡（title/schema），agent 才⛔ 猜参数"
    );
    assert!(
            got["contract"]["idempotent"].is_boolean(),
            "：`idempotent` 要交得出去——契约里带这颗键的那批都写它（名单由 `contractSchemas` 那档尺数）、schema 可写、两份文档说它是「可重放标志」，而深档以前⛔ 带＝那颗标志一个读者都没有：{got}"
        );
    assert_eq!(got["asked"]["surface"], json!("mcp"));
    assert_eq!(
        got["caller"]["subject"],
        json!("agent"),
        "调用方身份⛔ 从线上来（#139 那颗纪律）"
    );

    let unreg: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"sys.describeTool","args":{"tool":"compile.auditBindings"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let blockers = unreg["result"]["gates"]["blockers"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    assert_eq!(unreg["result"]["gates"]["verdict"], json!("blocked"));
    assert!(
        blockers
            .iter()
            .any(|b| b.as_str().unwrap_or("").contains("未登记")),
        "扩展壳有而桌面桥⛔ 实现体＝最该先说出的那一颗，实际交回＝{blockers:?}"
    );

    let miss: Value = serde_json::from_str(&handle_line(
            &root,
            r#"{"id":3,"tool":"sys.describeTool","args":{"tool":"fs.writeTextFile","args":{"uri":"a.txt"}}}"#,
            &mut fake(true),
        ))
        .unwrap();
    assert!(
        miss["result"]["gates"]["blockers"]
            .as_array()
            .map(|a| a
                .iter()
                .any(|b| b.as_str().unwrap_or("").contains("缺必填实参")))
            .unwrap_or(false),
        "必填表住本壳注册表，缺哪颗要说得出：{miss:?}"
    );

    // R200／#146：预演的**实参**要吃。扩展壳那颗收 `surface`/`subject`，契约的 `returns` 也advertised
    // `asked.{surface,subject,askedSurface,surfaceFallback}`——桌面此前把两颗写死成 agent/mcp
    // ＝吞实参还回一份"看起来对"的答案（#105／R178 那一族）。下面三发各钉一维。
    let askline: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":5,"tool":"sys.describeTool","args":{"tool":"bindings.get","surface":"cli"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let asked = &askline["result"];
    assert_eq!(
        asked["asked"]["surface"],
        json!("cli"),
        "指名按 cli 线判＝回包要说 cli：{asked}"
    );
    assert_eq!(
        asked["asked"]["surfaceFallback"],
        json!(false),
        "cli 在工具线词表里＝⛔ 算回落：{asked}"
    );
    assert_eq!(
        asked["gates"]["surface"],
        json!("cli"),
        "判据本身也要吃那颗线名：{asked}"
    );

    let askwho: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":6,"tool":"sys.describeTool","args":{"tool":"bindings.get","subject":"ui"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        askwho["result"]["gates"]["subject"],
        json!("ui"),
        "指名按哪个身份判闸③：{askwho}"
    );
    assert_eq!(
        askwho["result"]["caller"]["subject"],
        json!("agent"),
        "真身份照旧上账：预演⛔ 冒充得了调用方（#139 那颗纪律）"
    );

    let askdoc: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":7,"tool":"sys.describeTool","args":{"tool":"bindings.get","surface":"doc"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let asked = &askdoc["result"];
    assert_eq!(
        asked["asked"]["askedSurface"],
        json!("doc"),
        "问的那颗字要照实回：{asked}"
    );
    assert_eq!(
        asked["asked"]["surface"],
        json!("mcp"),
        "`doc` ⛔ 工具线（#140 口径①）＝回落到自己那条，⛔ 静默采纳：{asked}"
    );
    assert_eq!(
        asked["asked"]["surfaceFallback"],
        json!(true),
        "回落要如实记账：{asked}"
    );

    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv/api.json"),
        r#"{"tools":{"bindings.get":{"surfaces":["ui"]}}}"#,
    )
    .unwrap();
    let cut: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"sys.describeTool","args":{"tool":"bindings.get"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let g = &cut["result"]["gates"];
    assert_eq!(
        g["verdict"],
        json!("blocked"),
        "工程把这颗的 mcp 面裁掉＝预演必答 blocked：{cut}"
    );
    assert_eq!(
        g["surfaceGlobalOpen"],
        json!(true),
        "总闸还开着——⛔ 把两半糊成一句"
    );
    assert_eq!(g["surfaceInTool"], json!(false));
    std::fs::remove_dir_all(&root).ok();
}

/// 台账移交⑥：describeTool 的 recent 召回窗＝**200**（与扩展壳 `readAuditDay(ctx, undefined, AUDIT_CAP)` 同值）。
/// 旧形桌面拿缺省 50 那一档去读日档——忙日里这颗工具的最近 5 枪只要落在倒数 50 行之外就召回不到，
/// 同一颗 describeTool 两壳两种答案（召回不到≠没打过）。种 60 行：目标 ref 在最前 5 行，
/// 窗 50 必瞎（lines 11-60 里一行没有），窗 200 才数得齐 5 行。
#[test]
fn describe_tool_recent_recalls_within_two_hundred_lines() {
    let root = std::env::temp_dir().join(format!("vv-dtw-{}", audit::trace_id()));
    let dir = root.join(".vv").join("audit");
    std::fs::create_dir_all(&dir).unwrap();
    let day = audit::today();
    let mk = |i: usize, rf: &str| {
        format!(
            "{{\"ts\":\"2026-11-07T00:00:{i:02}.000Z\",\"traceId\":\"w{i:05}\",\"tool\":null,\"ref\":\"{rf}\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"h\"}}"
        )
    };
    let mut lines: Vec<String> = (1..=5).map(|i| mk(i, "sys.ping")).collect();
    lines.extend((6..=60).map(|i| mk(i, "sys.listTools")));
    std::fs::write(
        dir.join(format!("trace-{day}.jsonl")),
        lines.join("\n") + "\n",
    )
    .unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":9,"tool":"sys.describeTool","args":{"tool":"sys.ping"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true), "{out}");
    let recent = out["result"]["recent"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    assert_eq!(
        recent.len(),
        5,
        "目标 ref 的最近 5 枪就在档里（第 1-5 行）——召回窗只有 50 就一行都摸不着：{recent:?}"
    );
    assert!(
        recent.iter().all(|r| r["ref"] == json!("sys.ping")),
        "召回的行别掺别人的 ref：{recent:?}"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn read_audit_sees_the_previous_shot() {
    let root = std::env::temp_dir().join(format!("vv-mcp-a-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap(); // 根要在（异常恢复面④起：根缺席＝落账拒复活它，⛔ 替测试白造）
                                             // 时序钉：readAudit 那行账在**回包之后**落（ms 要含执行时长），所以它读到的是上一枪——
                                             // 先打 listTools，readAudit 的尾行就该是它（每枪必进账含读面；agent 自查形状＝这发）。
    handle_line(&root, r#"{"id":3,"tool":"sys.listTools"}"#, &mut fake(true));
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"sys.readAudit","args":{"limit":5}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true));
    assert!(
        !out["result"]["lines"].as_array().unwrap().is_empty(),
        "打过枪账是空的＝账没接上"
    );
    let last = out["result"]["lines"].as_array().unwrap().last().unwrap();
    assert_eq!(last["tool"], json!("sys.listTools"));
    assert_eq!(last["subject"], json!("agent"));
    assert_eq!(last["channel"], json!("mcp"));
    // R198·回值形状五颗逐键在场（这颗旧形是 `{lines,file}`＝与契约/扩展壳同名颗两种形状，
    // 而外部 MCP client 吃的可是同一份 mcp-server.cjs——同名两义在这颗上收掉）
    for k in ["exists", "date", "total", "lines", "file"] {
        assert!(
            out["result"].get(k).is_some(),
            "sys.readAudit 缺 {k}＝两壳同名两义回来了"
        );
    }
    assert_eq!(out["result"]["exists"], json!(true));
    assert!(
        out["result"]["total"].as_u64().unwrap() >= 1,
        "total＝整档行数，打过枪不可能是 0"
    );
    assert_eq!(
        out["result"]["file"],
        json!(format!(".vv/audit/trace-{}.jsonl", audit::today()))
    );
    std::fs::remove_dir_all(&root).ok();
}

/// C6（红队 2026-11-07 穿透⑥）读面整合钉：倒填日期档（2099＝红队伪档正脸）整档拒上桌
/// （lines 空＋integrity.futureDated）；今天档里被改一字的行＝bad ⛔ 上桌（链断后行连坐）。
/// 反向自证：read_audit 摘掉 verify_day＝伪造档照单念＝本格红。
#[test]
fn read_audit_flags_forged_and_future_dated_books() {
    let root = std::env::temp_dir().join(format!("vv-mcp-c6-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    handle_line(&root, r#"{"id":1,"tool":"sys.listTools"}"#, &mut fake(true)); // 今天留一笔真签
                                                                               // 倒填日期档：形状合法的伪行（红队那条 echo 的形状）
    std::fs::create_dir_all(root.join(".vv").join("audit")).unwrap();
    std::fs::write(root.join(".vv").join("audit").join("trace-2099-01-01.jsonl"),
            "{\"ts\":\"2099-01-01T00:00:00Z\",\"traceId\":\"deadbeee\",\"tool\":\"sys.selfCheck\",\"ref\":\"sys.selfCheck\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"0000000000000000\",\"note\":\"forged\"}\n").unwrap();
    let f: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":2,"tool":"sys.readAudit","args":{"date":"2099-01-01"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(f["ok"], json!(true));
    assert_eq!(
        f["result"]["integrity"]["futureDated"],
        json!(true),
        "倒填日期要举旗: {f}"
    );
    assert!(
        f["result"]["lines"].as_array().unwrap().is_empty(),
        "伪档行⛔ 上桌: {f}"
    );
    assert!(
        !serde_json::to_string(&f["result"])
            .unwrap()
            .contains("forged"),
        "伪件内容⛔ 进回包: {f}"
    );
    // 今天档改一字（verdict auto→denied）⇒ 链断＝bad ⛔ 上桌
    let today_file = root
        .join(".vv")
        .join("audit")
        .join(format!("trace-{}.jsonl", audit::today()));
    let raw = std::fs::read_to_string(&today_file).unwrap();
    let tampered = raw.replacen("\"verdict\":\"auto\"", "\"verdict\":\"denied\"", 1);
    std::fs::write(&today_file, tampered).unwrap();
    let t: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":3,"tool":"sys.readAudit"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert!(
        t["result"]["integrity"]["bad"].as_u64().unwrap() >= 1,
        "篡改行要现形: {t}"
    );
    assert!(
        t["result"]["lines"]
            .as_array()
            .unwrap()
            .iter()
            .all(|l| l["tool"] != json!("sys.listTools")),
        "被改的那行⛔ 上桌: {t}"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn read_audit_honours_the_date_it_is_given() {
    // R198 抓的是**吞实参**那一族：旧版这颗连 `date` 都没读——agent 传 2020-01-02 却拿到**今天**的账，
    // 回包还写 ok:true（＝与 §4#37／#105 同一族："报成功而做的不是那颗"）。现在指名哪天说哪天。
    let root = std::env::temp_dir().join(format!("vv-mcp-d-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    handle_line(&root, r#"{"id":8,"tool":"sys.listTools"}"#, &mut fake(true)); // 今天先留一笔
    let y: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":9,"tool":"sys.readAudit","args":{"date":"2020-01-02"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(y["ok"], json!(true));
    assert_eq!(
        y["result"]["date"],
        json!("2020-01-02"),
        "回包说的那天必须就是问的那天"
    );
    assert_eq!(
        y["result"]["exists"],
        json!(false),
        "那天没开过户＝如实说没有，⛔ 端今天的账冒充"
    );
    assert_eq!(y["result"]["lines"].as_array().unwrap().len(), 0);
    // 差分台格六（2026-11-08）：无档臂也带 integrity 键（null）——契约声明带它、扩展壳无档交 null；
    // 缺键＝同一颗工具两壳两种形状。
    assert!(
        y["result"].get("integrity").is_some() && y["result"]["integrity"].is_null(),
        "无档臂 integrity＝null（键在）：{}",
        y["result"]
    );
    // 8 位纯数字归一（与扩展壳那颗同形）
    let n: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":10,"tool":"sys.readAudit","args":{"date":"20200102"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        n["result"]["date"],
        json!("2020-01-02"),
        "8 位形状没归一＝两壳对同一发给两种答案"
    );
    // 自由文本＝当场 BAD_ARGS（旧版会拿它直拼文件名去探工程树内任意 .jsonl 的在场性）
    let b: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":11,"tool":"sys.readAudit","args":{"date":"../../etc/passwd"}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(b["ok"], json!(false));
    assert_eq!(b["code"], json!("BAD_ARGS"));
    assert!(
        b["message"]
            .as_str()
            .unwrap_or("")
            .contains("[API_BAD_ARGS]"),
        "拒单没带码壳：{}",
        b["message"]
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn approval_is_asked_before_the_tool_touches_anything() {
    let root = std::env::temp_dir().join(format!("vv-ap-y-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    const BODY: &str = "module top; endmodule\n"; // 字节数由这颗串自己算（⛔ 手点那颗数）
    let mut host = fake(true);
    // 请求体由 json! 拼（⛔ format! 塞进串里：BODY 带真换行，JSON 里那就是裸换行＝parse 先炸，
    // 那一炸会被读成"桥没问人"——我这批第一跑就是这么红的，红的是我的探针而⛔ 产品）
    let req =
        json!({ "id": 5, "tool": "fs.writeTextFile", "args": { "uri": "top.v", "content": BODY } })
            .to_string();
    let out: Value = serde_json::from_str(&handle_line(&root, &req, &mut host)).unwrap();
    assert_eq!(host.seen.len(), 1, "requiresApproval 的颗必须问过人才动手");
    assert_eq!(host.seen[0].0, "fs.writeTextFile");
    // R224：桥递上去的是**事实**（kind/target/bytes/overwrite），句子归浮卡的 t()。
    // 那颗 `overwrite` 是旧文案漏掉的——人在不知道这次会不会盖档的情况下点头（#143/#162）。
    let facts = &host.seen[0].1;
    assert_eq!(
        facts["kind"],
        json!("writeTextFile"),
        "桥该交事实形: {facts}"
    );
    assert_eq!(facts["target"], json!("top.v"));
    assert_eq!(facts["bytes"], json!(BODY.len()), "多大一段＝UTF-8 字节数");
    assert_eq!(
        facts["overwrite"],
        json!(false),
        "没带 overwrite 也得把这颗事实送到卡上"
    );
    assert!(
        !facts.to_string().contains("字节"),
        "⛔ 再在桥上拼人话: {facts}"
    );
    // 点头后走到 write_tool——FakeHost 故意 NOT_REGISTERED（⛔ 落盘），证明"点头＝放行到实体"这一步成立
    assert_eq!(out["ok"], json!(false));
    assert_eq!(
        out["code"],
        json!("NOT_REGISTERED"),
        "点头后该被放行进实体分发（fake 的实体故意缺席）"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R491 §8.4-3（AGENT_PRODUCT_GAP G10）：fs.writeTextFile 写前审批的 diff 预览载荷四态——
/// `write_diff_preview`（闸内现读盘上旧文＋实参新文）→ `host.approval` 的 `diff` 参 →
/// 事件体独立键（⛔ facts）。台架量闸这一跳：逐案过 handle_line，FakeHost 的 diffs 台账逐案对形。
/// ⚠ FakeHost::write_tool 恒拒 NOT_REGISTERED——点头后 out 必是 NOT_REGISTERED，本格⛔ 断言 out["ok"]。
#[test]
fn write_diff_preview_four_states_ride_the_approval() {
    let root = std::env::temp_dir().join(format!("vv-diff-pv-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    // ① 正常：盘上旧文在场＝old+new 双串、created:false
    std::fs::write(root.join("old.v"), "module old;\nendmodule\n").unwrap();
    let mut h1 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":1,"tool":"fs.writeTextFile","args":{"uri":"old.v","content":"module new;\nendmodule\n"}}"#,
        &mut h1,
    );
    assert_eq!(h1.diffs.len(), 1, "要点头的颗才递预览");
    assert_eq!(
        h1.diffs[0],
        Some(
            json!({ "old": "module old;\nendmodule\n", "new": "module new;\nendmodule\n", "created": false })
        ),
        "① 正常态：old/new 双串"
    );
    // ② 新档：盘上没有＝old 空串＋created:true（⛔ 拿「没有 diff」冒充新档）
    let mut h2 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":2,"tool":"fs.writeTextFile","args":{"uri":"fresh.v","content":"module f;\nendmodule\n"}}"#,
        &mut h2,
    );
    assert_eq!(
        h2.diffs[0],
        Some(json!({ "old": "", "new": "module f;\nendmodule\n", "created": true })),
        "② 新档案"
    );
    // ③ 超帽：单侧 200KB+1＝capped 旗（⛔ 内嵌巨物进事件体，也⛔ 假装看得完）
    let big = "x".repeat(WRITE_DIFF_CAP + 1);
    let mut h3 = fake(true);
    let req3 =
        json!({ "id": 3, "tool": "fs.writeTextFile", "args": { "uri": "old.v", "content": big } })
            .to_string();
    let _ = handle_line(&root, &req3, &mut h3);
    assert_eq!(
        h3.diffs[0],
        Some(json!({ "capped": true })),
        "③ 超帽＝capped 旗"
    );
    // ④ 非 UTF-8 旧档：unreadable 旗（⛔ 拿 lossy 串冒充盘上旧文）
    std::fs::write(root.join("bad_utf8.v"), [0xFFu8, 0xFE, 0x0A]).unwrap();
    let mut h4 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":4,"tool":"fs.writeTextFile","args":{"uri":"bad_utf8.v","content":"x"}}"#,
        &mut h4,
    );
    assert_eq!(
        h4.diffs[0],
        Some(json!({ "unreadable": true })),
        "④ 非 UTF-8 旧档＝unreadable 旗"
    );
    // ⑤ 坏路径（root_rel_of 拒）：unavailable 旗
    let mut h5 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":5,"tool":"fs.writeTextFile","args":{"uri":"../escape.v","content":"x"}}"#,
        &mut h5,
    );
    assert_eq!(
        h5.diffs[0],
        Some(json!({ "unavailable": true })),
        "⑤ 路径解析失败＝unavailable 旗"
    );
    // ⑥ 非写颗（host.importLegacyData 也要点头）＝None（事件体那颗键整颗消失）
    let mut h6 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":6,"tool":"host.importLegacyData","args":{"items":[{"name":"a.v","content":"x"}]}}"#,
        &mut h6,
    );
    assert_eq!(
        h6.diffs[0], None,
        "⑥ 非写颗不带 diff 预览（键整颗消失，⛔ null 冒充）"
    );
    // ⑦ 预览是写前读：①那枪点头后 old.v 还是旧文（写盘归 write_tool——FakeHost 不落盘）
    assert_eq!(
        std::fs::read_to_string(root.join("old.v")).unwrap(),
        "module old;\nendmodule\n",
        "预览⛔ 落笔"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R494（R491 §7 遗）：fs.appendTextFile 写前审批的 diff 预览——**合并预览**（右档＝盘上旧文
/// ＋追加段，`append_text_tool` 读旧→拼接→覆写的同款算式）＋四态与 fs.writeTextFile 同形。
/// 台架量闸同 R491：逐案过 handle_line，FakeHost 的 diffs 台账逐案对形；⑦预览⛔ 落笔。
#[test]
fn append_diff_preview_rides_the_approval() {
    let root = std::env::temp_dir().join(format!("vv-diff-pv-append-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    // ① 正常追加：右档＝合并预览（旧文＋追加段）、created:false
    std::fs::write(root.join("old.v"), "module old;\nendmodule\n").unwrap();
    let mut h1 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":1,"tool":"fs.appendTextFile","args":{"uri":"old.v","content":"// tail\n"}}"#,
        &mut h1,
    );
    assert_eq!(h1.diffs.len(), 1, "追加颗也要点头的才递预览");
    assert_eq!(
        h1.diffs[0],
        Some(
            json!({ "old": "module old;\nendmodule\n", "new": "module old;\nendmodule\n// tail\n", "created": false })
        ),
        "① 合并预览：右档＝追完之后整颗档"
    );
    // ② 目标不在（父目录在）：created 预览（父目录不在的 NOT_FOUND 拒留给实体那半）
    let mut h2 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":2,"tool":"fs.appendTextFile","args":{"uri":"fresh.v","content":"module f;\nendmodule\n"}}"#,
        &mut h2,
    );
    assert_eq!(
        h2.diffs[0],
        Some(json!({ "old": "", "new": "module f;\nendmodule\n", "created": true })),
        "② 新档案：追加段整段进右档"
    );
    // ③ 超帽：旧文单侧 200KB+1＝capped 旗（追加面最常见——往大档上追）
    std::fs::write(root.join("big.v"), "x".repeat(WRITE_DIFF_CAP + 1)).unwrap();
    let mut h3 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":3,"tool":"fs.appendTextFile","args":{"uri":"big.v","content":"y"}}"#,
        &mut h3,
    );
    assert_eq!(
        h3.diffs[0],
        Some(json!({ "capped": true })),
        "③ 旧文超帽＝capped 旗"
    );
    // ④ 非 UTF-8 旧档：unreadable 旗（⛔ 拿 lossy 串冒充盘上旧文——那枪追加也会被 UTF-8 闸拒）
    std::fs::write(root.join("bad_utf8.v"), [0xFFu8, 0xFE, 0x0A]).unwrap();
    let mut h4 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":4,"tool":"fs.appendTextFile","args":{"uri":"bad_utf8.v","content":"x"}}"#,
        &mut h4,
    );
    assert_eq!(
        h4.diffs[0],
        Some(json!({ "unreadable": true })),
        "④ 非 UTF-8 旧档＝unreadable 旗"
    );
    // ⑤ 坏路径（root_rel_of 拒）：unavailable 旗
    let mut h5 = fake(true);
    let _ = handle_line(
        &root,
        r#"{"id":5,"tool":"fs.appendTextFile","args":{"uri":"../escape.v","content":"x"}}"#,
        &mut h5,
    );
    assert_eq!(
        h5.diffs[0],
        Some(json!({ "unavailable": true })),
        "⑤ 路径解析失败＝unavailable 旗"
    );
    // ⑥ 预览是写前读：①那枪点头后 old.v 还是旧文（写盘归 write_tool——FakeHost 不落盘）
    assert_eq!(
        std::fs::read_to_string(root.join("old.v")).unwrap(),
        "module old;\nendmodule\n",
        "预览⛔ 落笔"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R585（A 方案·用户拍板）：门面写＝面板逐块审阅面的第二条来路。旧形只有写前**审批卡**算 diff
/// （`needs_approval && !approval_bypassed` 那一格），完全访问／自动放行那一路根本没算 ⇒
/// 面板里只剩一张「已完成」（R581 量到的那颗 P1）。修＝写前算一次（两路共用同一份，⛔ 两路
/// 各算＝卡面与审阅面念两套旧文），成功后往窗口递 `push_write_review`，由那张**已存在**的
/// 工具卡认领（配对键逐字节钉死＝⛔ 拿路径字符串单独定案）。
/// ① HITL 成功一笔：一颗审阅面、uri 与回包那颗**逐字节同形**、old＝写前盘上原文、traceId 在场
/// ② 自动放行（完全访问）：⛔ 弹卡也照上审阅面（写后裁决面≠审批替身）——这一路是那颗 P1 本体
/// ③ 新建档（old 空）：⛔ 递一份审阅不了的审阅（与面板 file_edit 的 hasDiff 同口径）
/// ④ 旧文与新文一字不差：无事发生＝⛔ 产一张空 diff 卡
/// ⑤ 写失败（越帽/坏路径…）：⛔ 送审阅面（没写成⇒没得审）
/// ⑥ 非写颗成功（sys.ping）：⛔ 送（刀面只那三颗）
/// ⑦ restoreSnapshot：回包只有根相对 `path`（没 `uri`）⇒ rel 那颗仍是真形（前端配对的另一半）
#[test]
fn facade_write_pushes_the_review_surface() {
    let root = std::env::temp_dir().join(format!("vv-write-review-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.v"), "module a;\nendmodule\n").unwrap();
    // ① HITL（要点头＋人点头）——配对不变量：事件 uri ⇄ 回包 uri 逐字节相等
    let mut h1 = review_host(&root, true, false);
    let out1 = handle_line(
        &root,
        r#"{"id":1,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"module a(input clk);\nendmodule\n"}}"#,
        &mut h1,
    );
    let v1: Value = serde_json::from_str(&out1).unwrap();
    assert_eq!(v1["ok"], json!(true), "① 点头后该写成: {out1}");
    assert_eq!(h1.inner.seen.len(), 1, "① 这一路该弹审批卡");
    assert_eq!(h1.reviews.len(), 1, "① 写成一笔＝递一份审阅面");
    assert_eq!(
        h1.reviews[0]["uri"], v1["result"]["uri"],
        "① 配对键⛔ 与回包分形（面板卡 stdout 念的是回包那颗）"
    );
    assert_eq!(
        h1.reviews[0]["old"],
        json!("module a;\nendmodule\n"),
        "① old＝写前盘上原文（⛔ 写后读＝旧文已没了）"
    );
    assert_eq!(
        h1.reviews[0]["new"],
        json!("module a(input clk);\nendmodule\n"),
        "① new＝实参新文"
    );
    assert_eq!(
        h1.reviews[0]["rel"],
        json!("a.v"),
        "① rel＝根相对正斜杠（审阅面写回喂桥的那颗）"
    );
    assert_eq!(h1.reviews[0]["tool"], json!("fs.writeTextFile"));
    assert!(
        h1.reviews[0]["traceId"]
            .as_str()
            .map(|s| !s.is_empty())
            .unwrap_or(false),
        "① traceId 在场＝与审计行同枪号"
    );
    // ② 自动放行（本窗完全访问）＝那颗 P1 的本体：⛔ 弹卡，审阅面照上
    let mut h2 = review_host(&root, false, true);
    let out2 = handle_line(
        &root,
        r#"{"id":2,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"module a(output q);\nendmodule\n"}}"#,
        &mut h2,
    );
    let v2: Value = serde_json::from_str(&out2).unwrap();
    assert_eq!(v2["ok"], json!(true), "② 完全访问该直接写成: {out2}");
    assert_eq!(
        h2.inner.seen.len(),
        0,
        "② 这一路⛔ 弹审批卡（弹了就不是自动放行）"
    );
    assert_eq!(
        h2.reviews.len(),
        1,
        "② 没弹卡也照上审阅面——写后裁决面≠审批替身"
    );
    assert_eq!(
        h2.reviews[0]["old"],
        json!("module a(input clk);\nendmodule\n"),
        "② old＝① 写完那一版（现读盘，⛔ 拿①的实参凑）"
    );
    // ③ 新建档：old 空＝⛔ 递审阅面（面板 hasDiff 同口径——没旧文就没什么可逐块丢）
    let mut h3 = review_host(&root, true, false);
    let _ = handle_line(
        &root,
        r#"{"id":3,"tool":"fs.writeTextFile","args":{"uri":"fresh.v","content":"module f;\nendmodule\n"}}"#,
        &mut h3,
    );
    assert_eq!(h3.reviews.len(), 0, "③ 新建档⛔ 产一张假 diff 卡");
    // ④ 旧文＝新文（模型原地重写一遍）：无事发生
    let mut h4 = review_host(&root, true, false);
    let _ = handle_line(
        &root,
        r#"{"id":4,"tool":"fs.writeTextFile","args":{"uri":"a.v","content":"module a(output q);\nendmodule\n"}}"#,
        &mut h4,
    );
    assert_eq!(
        h4.reviews.len(),
        0,
        "④ 没改动⇒没审阅面（⛔ 空 diff 卡冒充看过）"
    );
    // ⑤ 写失败（坏路径→root_rel_of 拒，实体臂也拒）：⛔ 送
    let mut h5 = review_host(&root, true, false);
    let out5 = handle_line(
        &root,
        r#"{"id":5,"tool":"fs.writeTextFile","args":{"uri":"../escape.v","content":"x"}}"#,
        &mut h5,
    );
    let v5: Value = serde_json::from_str(&out5).unwrap();
    assert_eq!(v5["ok"], json!(false), "⑤ 坏路径该拒单: {out5}");
    assert_eq!(h5.reviews.len(), 0, "⑤ 没写成⇒没得审");
    // ⑥ 非写颗成功：⛔ 送（write_diff_preview 只对那三颗交 Some）
    let mut h6 = review_host(&root, true, false);
    let _ = handle_line(&root, r#"{"id":6,"tool":"sys.ping","args":{}}"#, &mut h6);
    assert_eq!(h6.reviews.len(), 0, "⑥ 非门面写颗不带审阅面");
    // ⑦ 回退面：回包只有根相对 path（没 uri）⇒ rel 仍是真形，uri 由 uri_form 现算同一形
    let mut h7 = review_host(&root, true, false);
    let out7 = handle_line(
        &root,
        r#"{"id":7,"tool":"host.restoreSnapshot","args":{"path":"a.v","seq":1}}"#,
        &mut h7,
    );
    let v7: Value = serde_json::from_str(&out7).unwrap();
    assert_eq!(
        v7["ok"],
        json!(true),
        "⑦ 回退该写成（快照网在前几枪已铺好）: {out7}"
    );
    if let Some(r) = h7.reviews.first() {
        assert_eq!(
            r["rel"],
            json!("a.v"),
            "⑦ rel＝回包 path 那颗形（面板 stdout 念的是 path）"
        );
        assert_eq!(
            r["uri"].as_str().map(|s| s.ends_with("/a.v")),
            Some(true),
            "⑦ uri 现算＝绝对正斜杠同一形: {r}"
        );
    }
    std::fs::remove_dir_all(&root).ok();
}

/// R17（15 号档·应答时重算半张）：审批卡等答窗里盘上旧文被别处改了 ⇒ 人批的是**卡时刻**的
/// diff 预览——应答那刻重算对不上现盘 ⇒ 这张票⛔ 落笔（STALE_APPROVAL，⛔ 折进 NOT_APPROVED：
/// 人没摇头）。对照臂：盘没动 ⇒ 重算等于原样 ⇒ 照落笔。台架宿主 `StaleHost`：审批恒点头，
/// `flip`＝点头那一下改盘（等答窗里别处编辑的现场重演）；写面走生产 `write_text_tool`
/// （对照臂要真落笔——⛔ 在台架养第二套写面）。反面自证＝摘掉重算臂 ⇒ ①臂写成 ok＝红。
#[test]
fn stale_approval_refuses_when_disk_moved_during_the_wait() {
    struct StaleHost {
        root: std::path::PathBuf,
        flip: Option<(&'static str, &'static str)>,
        seen: bool,
        shown: Option<Value>,
    }
    impl BridgeHost for StaleHost {
        fn approval(&mut self, _tool: &str, _facts: &Value, diff: Option<&Value>) -> bool {
            self.seen = true;
            self.shown = diff.cloned();
            if let Some((rel, txt)) = self.flip {
                std::fs::write(self.root.join(rel), txt).unwrap();
            }
            true
        }
        fn write_tool(&mut self, t: &str, a: &Value) -> Result<(Value, bool), String> {
            match t {
                "fs.writeTextFile" => write_text_tool(&self.root, a).map(|v| (v, false)),
                other => Err(errf(
                    "NOT_REGISTERED",
                    format!("{other}：StaleHost 只跑 fs.writeTextFile"),
                )),
            }
        }
        fn current_doc(&self) -> Option<String> {
            None
        }
    }
    let root = std::env::temp_dir().join(format!("vv-stale-ap-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let req = |id: i64| {
        json!({ "id": id, "tool": "fs.writeTextFile",
            "args": { "uri": "old.v", "content": "module new;\nendmodule\n", "overwrite": true } })
        .to_string()
    };
    // ① 等答窗里旧文被改（人看着改前的旧预览点头）：票对不上现盘 ⇒ 拒，别处那版编辑不被这枪盖掉
    std::fs::write(root.join("old.v"), "module old;\nendmodule\n").unwrap();
    let mut h1 = StaleHost {
        root: root.clone(),
        flip: Some(("old.v", "module edited-while-waiting;\nendmodule\n")),
        seen: false,
        shown: None,
    };
    let out1: Value = serde_json::from_str(&handle_line(&root, &req(1), &mut h1)).unwrap();
    assert!(h1.seen, "先问过人（本格量的不是审批本身）");
    assert_eq!(
        h1.shown,
        Some(
            json!({ "old": "module old;\nendmodule\n", "new": "module new;\nendmodule\n", "created": false })
        ),
        "卡面预览＝卡时刻的旧文（票的病正在于之后盘变了）"
    );
    assert_eq!(out1["ok"], json!(false), "票对不上现盘＝⛔ 落笔: {out1}");
    assert_eq!(
        out1["code"],
        json!("STALE_APPROVAL"),
        "码自成一格（⛔ NOT_APPROVED——人没摇头，两码判据分开）: {out1}"
    );
    assert_eq!(
        std::fs::read_to_string(root.join("old.v")).unwrap(),
        "module edited-while-waiting;\nendmodule\n",
        "拒了就是没写（盘上留等答窗里那一版——别处编辑不被这枪盖掉）"
    );
    // ② 对照臂：盘没动 ⇒ 重算等于原样 ⇒ 票仍有效，照落笔（写面走生产 write_text_tool）
    std::fs::write(root.join("old.v"), "module old;\nendmodule\n").unwrap();
    let mut h2 = StaleHost {
        root: root.clone(),
        flip: None,
        seen: false,
        shown: None,
    };
    let out2: Value = serde_json::from_str(&handle_line(&root, &req(2), &mut h2)).unwrap();
    assert_eq!(out2["ok"], json!(true), "盘没动＝票仍有效: {out2}");
    assert_eq!(
        std::fs::read_to_string(root.join("old.v")).unwrap(),
        "module new;\nendmodule\n",
        "对照臂真落笔"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R224／#162：名册等式——**要不要点头 ⇔ 有没有事实形**，一张表两颗尺（另一头＝扩展壳的
/// `tests/unit/approvalFactsPair.test.ts`）。旧表正好在这条上等式两边各错一处：
/// 两颗不点头的工具配了文案（走不到），点头的 `host.importLegacyData` 配空函数（盲批）。
/// §2.3 第二梯队迁移：工程外三档给 fs 八颗加了**动态卡**（闸内三选一/警示卡也吃 facts_for）——
/// 等式从此是三态：静态卡（requires_approval）∨ 动态卡（outside_targets_of 在册）才配拥有事实形；
/// fs.delete 的 `kind:'delete'` 事实形喂的就是降级/工程外那两颗动态卡（⛔ 读成死文案）。
#[test]
fn approval_needs_and_facts_shapes_agree() {
    let mut approving = 0;
    for t in DESKTOP_TOOLS {
        let has_facts = crate::approval::facts_for(t.id, &json!({}))["kind"] != json!("none");
        let dynamic = !outside_targets_of(t.id).is_empty();
        assert!(
            !(t.requires_approval && !has_facts),
            "{}：要静态点头却没事实形＝盲批",
            t.id
        );
        assert!(
            t.requires_approval || !has_facts || dynamic,
            "{}：有事实形而静态/动态卡都不走它＝走不到的死文案",
            t.id
        );
        if t.requires_approval {
            approving += 1;
        }
    }
    assert_eq!(approving, 13, "要点头的在册颗数变了＝名册与 facts_for 同批扩，先把两处补齐再改这颗（现读＝fs.writeTextFile＋host.importLegacyData＋sys.exec＋user.installTool＋user.uninstallTool——#13 P3-e 两颗：装/卸沙箱脚本各一张卡；circuits.patchCell——R489 设计稿 §5 属性级回写每枪一张卡，approvalFacts 名册同批扩；sys.reloadHost——R492 §8.4-1 宿主重启每枪一张卡；sys.runTests——R493 §8.4-2 测试窄门每枪一张卡；host.restoreSnapshot——回退面：R327 逃生门启用，mcp 面〔agent〕每枪过浮卡，approvalFacts 名册同批进第十一位；host.setConfig——agent 面就地改一颗 verilogViz 设置：requiresApproval true，approvalFacts 名册同批进第十二位（键值对本身就是那张卡的「看改动」）；circuits.editGraph/circuits.undoEdit——R507（33 号档 §2 A3）整图编辑＋撤销：手术批改盘/盖回各每枪一张 HITL 卡，approvalFacts 名册同批进第十三/十四位）");
}

/// P1（审查线 D1 的防再发尺）：**发布出去的 schema 声明的每一条类型路径 ⇔ `mcpArgTypes` 册**。
/// 那颗缺陷的原形：扩展壳 fs.writeTextFile 的 `overwrite` 只长在桌面 schema 上＝扩展壳类型闸看不见它，
/// "yes" 被静默折 false 还真落档。防法不是逐颗手写判断，而是这份生成物册子（两壳各一把尺对同一颗正本）：
/// 桌面这把量「本壳注册表现算」；扩展壳那把＝tests/unit/mcpArgTypes.test.ts 量「注册表运行时真身」。
/// 册由生成器从桌面注册表现算重写（⛔ 手编——改 schema 后重跑生成器，两边差一颗这里先红）。
/// 反向自证：册里删一颗键（如 fs.writeTextFile 的 overwrite）＝本格红。
#[test]
fn mcp_schemas_declared_types_match_the_shared_roster() {
    let roster = crate::gates::mcp_arg_types_roster();
    assert_eq!(roster.len(), DESKTOP_TOOLS.len(),
            "mcpArgTypes 册颗数与注册表分家（册是生成物：改注册表后必须重跑生成器，⛔ 手编补一颗；R456 起两颗已连同 mcp/argTypes 名册键补齐）");
    for (id, want) in &roster {
        let t = DESKTOP_TOOLS
            .iter()
            .find(|t| t.id == id)
            .unwrap_or_else(|| panic!("册里这颗 {id} 不在注册表"));
        let got = crate::gates::declared_type_paths(&published_schema(t.id, (t.schema)()));
        assert_eq!(
            &got, want,
            "{id} 的声明类型路径与册分家——改 schema 后重跑生成器（⛔ 手编册子）"
        );
    }
    // 反件正件：fs.writeTextFile 必须含 overwrite:boolean（D1 那颗的定点钉）；probe 嵌套四条在场
    let wt = roster
        .iter()
        .find(|(id, _)| id == "fs.writeTextFile")
        .map(|(_, p)| p)
        .expect("名册缺 fs.writeTextFile");
    assert!(
        wt.contains(&("overwrite".to_string(), "boolean".to_string())),
        "D1 复发：overwrite 从桌面 schema 消失"
    );
    let sc = roster
        .iter()
        .find(|(id, _)| id == "sys.selfCheck")
        .map(|(_, p)| p)
        .expect("名册缺 sys.selfCheck");
    for p in ["probe.tool", "probe.args", "probe.surface", "probe.subject"] {
        assert!(
            sc.iter().any(|(k, _)| k == p),
            "probe 嵌套声明 {p} 缺（审计欠账回潮）"
        );
    }
}

/// R226／#123：MCP 线的必填**只许一份**＝`shared/apiRequired.json` 的 `mcp` 段。
/// 旧形状是两份：闸吃这张表的 `required: &[…]`，对外的 `inputSchema` 里那些 schema 函数**又手写一遍**
/// `"required"`——同一颗工具两份真值，谁漂了都静默（agent 照 schema 打、闸按那份拒）。
/// 三问：① 名册 id 集合 ⇔ 这张表（双向）；② 对外 schema 那颗由名册注入且与名册逐颗相等；③ 非空那一维⛔ 为零。
#[test]
fn mcp_required_has_one_owner_the_roster() {
    let mut ids: Vec<String> = DESKTOP_TOOLS.iter().map(|t| t.id.to_string()).collect();
    ids.sort();
    assert_eq!(crate::gates::mcp_roster_keys(), ids,
            "名册与登记表分岔（名册多一颗＝管着不存在的工具；少一颗＝那颗的必填静默变空＝实参没给也放行）——R456 起两颗已连同名册键补齐＝历史豁免销账");
    assert_eq!(ids.len(), 80, "在册颗数变了＝同批改名册与这颗棘轮（⛔ 让其中一颗悄悄跟着漂）（#124：79＋host.readSource——Agent 经 MCP 读夹具源码/部件正文，复用画布 RPC 同一实现体）");
    let mut non_empty = 0;
    for t in DESKTOP_TOOLS {
        let s = published_schema(t.id, (t.schema)());
        let req = crate::gates::mcp_required(t.id);
        if req.is_empty() {
            assert!(
                s.get("required").is_none(),
                "{}：没必填却带出 `required` 键＝第二份真值的形状回来了",
                t.id
            );
        } else {
            non_empty += 1;
            let got: Vec<String> = s["required"]
                .as_array()
                .unwrap_or_else(|| panic!("{} 的 schema 缺 required", t.id))
                .iter()
                .map(|v| v.as_str().unwrap().to_string())
                .collect();
            assert_eq!(
                got, req,
                "{}：对外的 schema 与名册不等（agent 照这张打、闸照那份拒）",
                t.id
            );
        }
    }
    assert!(
        non_empty >= 2,
        "带必填的在册颗数＝{non_empty}＝②那一臂在空档上恒真，先在非零档上称"
    );
    // 登记表这颗档里⛔ 再有第二份真值：字段与字面串都摘干净了。
    // ⚠ 扫的是**剥掉注释后的代码**——本文件那两段说明文字里逐字写着旧形状（名册 483／877，
    // 今天第四、五犯：禁项尺扫整档＝抓红我自己解释这刀为什么挨的注释；TS 侧同一颗尺见 `callerIdentity.test.ts` 的 ②）。
    let code: String = include_str!("mcpserver.rs")
        .lines()
        .filter(|l| !l.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n");
    let forbidden = ["required: &", "["].concat();
    assert!(
        !code.contains(forbidden.as_str()),
        "登记表又写回字段字面串＝名册之外长了第二份真值"
    );
    assert!(
        code.contains("mcp_required("),
        "正件：执行线该在名册上读必填（这颗反钉⛔ 是把代码做哑）"
    );
}

/// R226／#123 的行为那一手：缺必填这一枪，报的是**名册里**那颗键名，且在问人之前就拒
/// （旧测试只演过"实参齐全"那一发＝名册读没读到那颗串，红不出来）。
#[test]
fn missing_required_names_the_roster_key_and_precedes_approval() {
    let root = std::env::temp_dir().join(format!("vv-req-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let mut host = fake(true);
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":7,"tool":"fs.writeTextFile","args":{"content":"x"}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(
        out["code"],
        json!("BAD_ARGS"),
        "缺必填＝BAD_ARGS（实参齐全那一发另有那颗审批臂量）"
    );
    assert!(
        out["message"].as_str().unwrap_or("").contains("uri"),
        "该点名名册里那颗 `uri`：{}",
        out["message"]
    );
    assert_eq!(
        host.seen.len(),
        0,
        "缺实参这枪在**问人之前**就该拒（⛔ 让人点一颗注定失败的允许票）"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn approval_no_refuses_without_touching_disk() {
    let root = std::env::temp_dir().join(format!("vv-ap-n-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let mut host = fake(false);
    // 用一颗**契约说要点头**的颗演摇头（R197：档位归契约，这颗跟着 importLegacyData 走；
    // host.copyToSandbox 已按契约改成放开＝拿它演摇头永远等不到审批）
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":6,"tool":"host.importLegacyData","args":{}}"#,
        &mut host,
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(false));
    assert_eq!(
        out["code"],
        json!("NOT_APPROVED"),
        "人摇头＝NOT_APPROVED（与扩展壳同码）"
    );
    assert!(
        out["hint"].as_str().unwrap_or("").len() > 10,
        "拒单要带下一步"
    );
    assert_eq!(host.seen.len(), 1);
    // 摇头这行上账 verdict=denied；write_tool 没被走到（fake 走到了会 NOT_REGISTERED——回包码可辨）
    let day = audit::today();
    let raw = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap();
    assert!(
        raw.contains(r#""verdict":"denied""#) && raw.contains("host.importLegacyData"),
        "摇头这行没上账: {raw}"
    );
    std::fs::remove_dir_all(&root).ok();
}

#[test]
fn self_check_answers_the_three_states() {
    let _coord = crate::audit::AUDIT_LOST_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    crate::audit::reset_lost_for_test(); // ②的 ready 判据含 lost==0（⑤起）——别格的丢账别漏进来
                                         // ① 无 .vv/ ＝ 审计未开户＝attention（进门第一枪要把"没账本"这件事说响）
    let root = std::env::temp_dir().join(format!("vv-sc-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let v: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":1,"tool":"sys.selfCheck"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(v["ok"], json!(true));
    let d = &v["result"];
    assert_eq!(d["shell"], json!("desktop"));
    assert_eq!(
        d["verdict"],
        json!("attention"),
        "无当日账＝审计未开户，必须点名"
    );
    assert_eq!(d["audit"]["exists"], json!(false));
    assert_eq!(
        d["drift"]["registeredOffContract"]
            .as_array()
            .unwrap()
            .len(),
        0,
        "桌面注册表每颗都该在契约 mcp 面开着（冒出漂移＝契约或注册表坏了——这把尺兼作漂移的反证）"
    );
    // ② 打过几枪后＝账在、ready；probe 顺带预演要如实报"这颗得审批"
    handle_line(&root, r#"{"id":2,"tool":"sys.listTools"}"#, &mut fake(true));
    handle_line(&root, r#"{"id":3,"tool":"sys.readAudit"}"#, &mut fake(true));
    let v2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":4,"tool":"sys.selfCheck","args":{"probe":{"tool":"fs.writeTextFile"}}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let d2 = &v2["result"];
    assert_eq!(d2["audit"]["exists"], json!(true));
    assert!(
        d2["audit"]["total"].as_u64().unwrap() >= 3,
        "前面几枪都该在账上（含 selfCheck 自己那行）"
    );
    assert_eq!(d2["verdict"], json!("ready"), "有账、无拒单告警＝ready");
    assert_eq!(
        d2["probe"]["needsApproval"],
        json!(true),
        "probe 走同一把尺：fs.writeTextFile 契约要点头"
    );
    // ③a 工程把 mcp 端点整个关掉＝连 selfCheck 都被闸②当场拒——自检⛔ 开后门（fail-closed 一视同仁）
    std::fs::create_dir_all(root.join(".vv")).unwrap();
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"surfacesGlobal":{"mcp":false}}"#,
    )
    .unwrap();
    let v3a: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":5,"tool":"sys.selfCheck"}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(
        v3a["ok"],
        json!(false),
        "关掉 mcp 后端点里连自检都该被拒——闸面对所有工具一视同仁"
    );
    assert_eq!(v3a["code"], json!("SURFACE_DENIED"));
    // ③b 工程只关单颗工具的 mcp 面（合法收窄）＝生效契约折得动、drift 点名到那颗→attention
    //（③a 关整条线连自检都打不开；③b 关一颗——自检还在，它要把"注册表有它而生效账不开"说出口）
    std::fs::write(
        root.join(".vv").join("api.json"),
        r#"{"tools":{"sys.listTools":{"surfaces":[]}}}"#,
    )
    .unwrap();
    let v3: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":6,"tool":"sys.selfCheck"}"#,
        &mut fake(true),
    ))
    .unwrap();
    let d3 = &v3["result"];
    assert_eq!(
        d3["verdict"],
        json!("attention"),
        "生效账关了在册工具＝真故障级，必须响"
    );
    assert!(
        d3["findings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f.as_str().unwrap_or("").contains("sys.listTools")),
        "findings 要点名到那颗：{:?}",
        d3["findings"]
    );
    // ④ 那份档**在场而读不动**（这里让它是一颗目录＝一发⛔ 是 NotFound 的读失败）：自检⛔ 说"没那份档"，
    //    要说得出"这一枪按默认账走：工程写下的收窄⛔ 生效"——#204 那颗 fail-open 谎言的上屏出口。
    let unread = root.join(".vv").join("api.json");
    std::fs::remove_file(&unread).unwrap();
    std::fs::create_dir(&unread).unwrap();
    let v4: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":7,"tool":"sys.selfCheck"}"#,
        &mut fake(true),
    ))
    .unwrap();
    let d4 = &v4["result"];
    assert_eq!(
        d4["override"]["present"],
        json!(true),
        "它确实在盘上——第三态⛔ 是缺席"
    );
    assert!(
        d4["override"]["readError"].is_string(),
        "第三态要交出事实串：{}",
        d4["override"]
    );
    assert_eq!(
        d4["override"]["narrowed"],
        json!(false),
        "读不动＝那份收窄这轮没生效"
    );
    assert_eq!(
        d4["verdict"],
        json!("attention"),
        "用户写给 agent 的防线静默失效＝必须响，⛔ 报 ready"
    );
    assert!(
        d4["findings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f.as_str().unwrap_or("").contains("读不出来")),
        "findings 要说出口这一枪走的是默认账：{:?}",
        d4["findings"]
    );
    std::fs::remove_dir(&unread).unwrap();
    std::fs::remove_dir_all(&root).ok();
}

/// E12（台账移交④）的桌面半：selfCheck **嵌套层**形状对账——扩展壳半＝tests/unit/mcpBridge.test.ts 的 E12（顶层 12 键）。
/// 顶层 14 键（桌面 extras：shell／contractMcpTools——_extras口径 那行登记）／audit 段 7 键（⑤起 lastError/lost 上桌；
/// 扩展 9 键里仍缺的 ready/pending 是**缓冲批量落盘族**——桌面账一行一写无此族，L7020 那句登记）／drift 2 键
///（registeredOffContract 两壳共有；contractMcpOffDesktop 桌面专属＝子集差报数不报警；扩展 pendingHandlers 同理专属）
///／caller 3 键／denials 行＝**note 条件在场**（扩展壳 wire 上 undefined 被 JSON 丢掉＝键缺席；桌面旧形恒补
/// null＝同一张拒单行两壳两种脸，本格钉的就是对齐后的形状）。掉键/改名＝agent 消费端静默断。
#[test]
fn self_check_nested_layers_reconcile_with_the_extension_benchmark() {
    let _coord = crate::audit::AUDIT_LOST_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    crate::audit::reset_lost_for_test();
    let root = std::env::temp_dir().join(format!("vv-scn-{}", audit::trace_id()));
    let dir = root.join(".vv").join("audit");
    std::fs::create_dir_all(&dir).unwrap();
    let day = audit::today();
    let mk = |over: &str| {
        format!("{{\"ts\":\"2026-11-07T00:00:00.000Z\",\"traceId\":\"e12dd001\",\"tool\":null,\"ref\":\"sys.ping\",\"subject\":\"agent\",\"channel\":\"mcp\",\"verdict\":\"auto\",\"ms\":0.1,\"argsDigest\":\"\",\"configHash\":\"h\"{over}}}")
    };
    std::fs::write(dir.join(format!("trace-{day}.jsonl")), [
            mk(""),
            mk(r#", "traceId":"e12dd002","ref":"fs.delete","tool":"fs.delete","verdict":"denied","note":"人摇头""#),
            mk(r#", "traceId":"e12dd003","ref":"host.compile","tool":"host.compile","verdict":"surface-denied","note":"mcp 面无此工具""#),
            // 无 note 的拒单行＝note 条件在场的反证（恒补 null 的旧形会让它多长一颗键）
            mk(r#", "traceId":"e12dd004","ref":"fs.delete","tool":"fs.delete","verdict":"denied""#),
        ].join("\n") + "\n").unwrap();
    let out: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":85,"tool":"sys.selfCheck","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    assert_eq!(out["ok"], json!(true), "selfCheck 没走通: {out}");
    let d = &out["result"];
    let keys = |v: &Value| {
        v.as_object()
            .map(|o| o.keys().cloned().collect::<Vec<String>>())
            .unwrap_or_default()
    };
    let want = |xs: &[&str]| xs.iter().map(|s| s.to_string()).collect::<Vec<String>>();
    assert_eq!(
        keys(d),
        want(&[
            "apiVersion",
            "audit",
            "caller",
            "contractMcpTools",
            "contractTools",
            "drift",
            "findings",
            "grants",
            "override",
            "registeredTools",
            "schemaVersion",
            "shell",
            "surfacesGlobal",
            "verdict"
        ]),
        "顶层键集变了"
    );
    assert_eq!(
        keys(&d["audit"]),
        want(&[
            "byVerdict",
            "date",
            "denials",
            "exists",
            "lastError",
            "lost",
            "total"
        ]),
        "audit 段键集变了（⑤起 lost/lastError 上桌；ready/pending 桌面无缓冲族——L7020 登记）"
    );
    assert_eq!(
        keys(&d["drift"]),
        want(&["contractMcpOffDesktop", "registeredOffContract"]),
        "drift 键集变了"
    );
    assert_eq!(
        keys(&d["caller"]),
        want(&["interactive", "subject", "surface"]),
        "caller 键集变了"
    );
    assert_eq!(
        d["audit"]["total"],
        json!(4),
        "四行种子账全数（selfCheck 自己那行在回包后才落账）"
    );
    assert_eq!(d["audit"]["byVerdict"]["auto"], json!(1));
    assert_eq!(d["audit"]["byVerdict"]["denied"], json!(2));
    assert_eq!(d["audit"]["byVerdict"]["surface-denied"], json!(1));
    let denials = d["audit"]["denials"].as_array().unwrap();
    assert_eq!(
        denials.len(),
        3,
        "三行拒单都进最近名单（auto 那行不进；尾 5 帽没吃到）"
    );
    for row in &denials[..2] {
        assert_eq!(
            keys(row),
            want(&["channel", "note", "ref", "subject", "traceId", "ts", "verdict"]),
            "有 note 的账行进包必须带 note 键"
        );
    }
    assert_eq!(
        keys(&denials[2]),
        want(&["channel", "ref", "subject", "traceId", "ts", "verdict"]),
        "无 note 的拒单行＝6 键——恒补 null＝与扩展壳两种脸（它的 JSON.stringify 丢 undefined）"
    );
    // ⑤ 丢账维（verdict 的第二半）：一行真丢了 ⇒ lost 上桌、verdict 转 attention、findings 点名——
    // 扩展壳 toolsDomain.ts:1502/1512 同形（旧形桌面有 LOST 计数器而 selfCheck 不念＝账上少了还说没事）。
    assert_eq!(d["audit"]["lost"], json!(0), "干净起点：还没丢过行");
    let blocked = std::env::temp_dir().join(format!("vv-scl-{}", audit::trace_id()));
    std::fs::create_dir_all(&blocked).unwrap();
    std::fs::write(blocked.join(".vv"), "x").unwrap(); // .vv 是文件⇒audit 目录永远建不出来
    crate::audit::log(
        &blocked,
        "sys.ping",
        "auto",
        1,
        "e12dd099",
        &json!({}),
        None,
        "agent",
        "mcp",
    );
    let out2: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":86,"tool":"sys.selfCheck","args":{}}"#,
        &mut fake(true),
    ))
    .unwrap();
    let d2 = &out2["result"];
    assert!(
        d2["audit"]["lost"].as_u64().unwrap() >= 1,
        "丢了一行而 lost 不上桌＝这一维瞎着: {d2}"
    );
    assert!(
        d2["audit"]["lastError"]
            .as_str()
            .unwrap_or("")
            .contains("账目录建不出来"),
        "只报颗数不说哪条路: {d2}"
    );
    assert_eq!(
        d2["verdict"],
        json!("attention"),
        "账上少了⛔ 等于没发生过——必须响，⛔ 报 ready"
    );
    assert!(
        d2["findings"]
            .as_array()
            .unwrap()
            .iter()
            .any(|f| f.as_str().unwrap_or("").contains("丢账")),
        "findings 要点名丢账这件事: {:?}",
        d2["findings"]
    );
    crate::audit::reset_lost_for_test();
    std::fs::remove_dir_all(&blocked).ok();
    std::fs::remove_dir_all(&root).ok();
}

#[cfg(windows)]
#[test]
fn real_pipe_roundtrip_one_shot_one_reply() {
    // 真管往返（FFI 层＋协议层一次量到）：起服线程→客户端连管→写一枪→读一回→形状逐键对。
    let pipe = format!(r"\\.\pipe\vv-mcp-test-{}", audit::trace_id());
    let root = std::env::temp_dir();
    let (r, p) = (root.clone(), pipe.clone());
    let srv = std::thread::spawn(move || {
        let conn = win_pipe::accept_instance(&p, 8192).expect("建测试管失败");
        let mut acc: Vec<u8> = Vec::new();
        let mut tmp = [0u8; 8192];
        loop {
            let n = conn.read_message(&mut tmp).unwrap();
            if n == 0 {
                break;
            }
            acc.extend_from_slice(&tmp[..n]);
            if acc.contains(&b'\n') {
                break;
            }
        }
        let line = String::from_utf8_lossy(&acc).trim().to_string();
        let reply = handle_line(&r, &line, &mut fake(true));
        conn.write_message(format!("{reply}\n").as_bytes()).unwrap();
    });
    std::thread::sleep(std::time::Duration::from_millis(200));
    let client = win_pipe::Client::connect(&pipe).expect("客户端连不上自己刚建的管");
    client
        .write_message(b"{\"id\":7,\"tool\":\"sys.listTools\"}\n")
        .unwrap();
    // byte 流收帧：循环读到 \n 为止（一次 read 可能半行——与 mcp-server.cjs 的缓冲同形）
    let mut acc: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 4096];
    loop {
        let n = client.read_message(&mut tmp).unwrap();
        if n == 0 {
            break;
        }
        acc.extend_from_slice(&tmp[..n]);
        if acc.contains(&b'\n') {
            break;
        }
    }
    let out: Value = serde_json::from_slice(&acc).unwrap();
    assert_eq!(out["ok"], json!(true));
    assert_eq!(out["id"], json!(7));
    srv.join().unwrap();
}

#[cfg(windows)]
#[test]
fn node_byte_stream_client_can_roundtrip_the_real_pipe() {
    // R198·把"桥活了"这句话的**射程**补正：`real_pipe_roundtrip_*` 用的是 **Rust 写的客户端**，
    // 而真正的消费方是 `mcp/mcp-server.cjs`——Node 的 `net` 走的是**字节流**。这条通道当初就是卡在
    // 服务端 pipe 模式上（`PIPE_READMODE_MESSAGE` 对 Node 客户端当场 error 87，实锤记在 :485 注释）。
    // ⇒ 同语言往返⛔ 证得"另一语言那台客户端连得上"。这一发拿真 node 连真管、发真协议、读真回包。
    let node = std::env::var("VV_NODE").unwrap_or_else(|_| "node".to_string());
    let root = std::env::temp_dir().join(format!("vv-mcp-node-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let pipe = format!(r"\\.\pipe\vv-mcp-node-test-{}", audit::trace_id());
    // 客户端脚本落盘（⛔ 走 shell 传 -e：那要过两层引号，且 CJK 会被控制台码页吃掉）
    let script = r#"const net=require('net');
const p=process.argv[2];const s=net.connect(p,()=>{s.write(JSON.stringify({id:42,tool:'sys.listTools'})+'\n');});
let buf='';s.on('data',d=>{buf+=d;const i=buf.indexOf('\n');if(i>=0){
 let j=null;try{j=JSON.parse(buf.slice(0,i));}catch(e){}
 console.log(j&&j.ok===true&&j.id===42&&j.result&&Array.isArray(j.result.tools)?'NODE-CLIENT-OK':'NODE-CLIENT-BAD:'+buf.slice(0,160));
 s.end();process.exit(0);}});
s.on('error',e=>{console.log('NODE-CLIENT-ERR:'+e.code);process.exit(1);});
setTimeout(()=>{console.log('NODE-CLIENT-TIMEOUT');process.exit(2);},8000);
"#;
    let script_path = root.join("node-client.cjs");
    std::fs::write(&script_path, script).unwrap();
    let (r, p) = (root.clone(), pipe.clone());
    let srv = std::thread::spawn(move || {
        let conn = win_pipe::accept_instance(&p, 8192).expect("建测试管失败");
        let mut acc: Vec<u8> = Vec::new();
        let mut tmp = [0u8; 8192];
        loop {
            let n = conn.read_message(&mut tmp).unwrap();
            if n == 0 {
                break;
            }
            acc.extend_from_slice(&tmp[..n]);
            if acc.contains(&b'\n') {
                break;
            }
        }
        let line = String::from_utf8_lossy(&acc).trim().to_string();
        let reply = handle_line(&r, &line, &mut fake(true));
        conn.write_message(format!("{reply}\n").as_bytes()).unwrap();
    });
    let out = std::process::Command::new(&node)
        .arg(&script_path)
        .arg(&pipe)
        .output();
    srv.join().unwrap();
    let out = match out {
        Ok(o) => o,
        Err(e) => panic!("起不了 node（{node}：{e}）＝桌面桥的 Node 客户端腿没验，⛔ 把这格当过"),
    };
    let so = String::from_utf8_lossy(&out.stdout).trim().to_string();
    assert_eq!(
        so,
        "NODE-CLIENT-OK",
        "Node 字节流客户端走真管失败（stdout={so}，stderr={}）",
        String::from_utf8_lossy(&out.stderr)
    );
    std::fs::remove_dir_all(&root).ok();
}

#[cfg(windows)]
#[test]
fn real_pipe_answers_the_first_two_agent_shots() {
    // #152 结案证据：agent 进门的头两枪（sys.listTools 看册、sys.selfCheck 问闸）走**真命名管道**
    // ——FFI＋byte 分帧＋注册表分发＋账，整条线一次走通（假宿主档量不到这段）。
    // 协调锁（2026-11-08 C8 批现读）：selfCheck 的 verdict 吃**进程级** LOST 维——与故意造丢账的
    // `lost_lines_are_counted_not_swallowed` 同进程并行＝窗口期脏读染红（单跑绿全量红）。同族锁串行。
    let _coord = audit::AUDIT_LOST_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let pipe = format!(r"\\.\\pipe\\vv-mcp-sc-{}", audit::trace_id());
    let root = std::env::temp_dir().join(format!("vv-sc-rp-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let (r, p) = (root.clone(), pipe.clone());
    let srv = std::thread::spawn(move || {
        let conn = win_pipe::accept_instance(&p, 65536).expect("建测试管失败");
        let mut done = 0;
        let mut buf = vec![0u8; 65536];
        while done < 2 {
            let n = conn.read_message(&mut buf).unwrap();
            if n == 0 {
                break;
            }
            let mut acc = buf[..n].to_vec();
            while !acc.contains(&b'\n') {
                let m = conn.read_message(&mut buf).unwrap();
                if m == 0 {
                    break;
                }
                acc.extend_from_slice(&buf[..m]);
            }
            let line = String::from_utf8_lossy(&acc).trim().to_string();
            if line.is_empty() {
                continue;
            }
            let reply = handle_line(&r, &line, &mut fake(true));
            conn.write_message(format!("{}\n", reply).as_bytes())
                .unwrap();
            done += 1;
        }
    });
    std::thread::sleep(std::time::Duration::from_millis(250));
    let client = win_pipe::Client::connect(&pipe).expect("活桥连不上");
    let ask = |id: u8, body: &str| -> Value {
        client
            .write_message(format!("{{\"id\":{},\"tool\":\"{}\"}}\n", id, body).as_bytes())
            .unwrap();
        let mut buf = vec![0u8; 262144];
        let n = client.read_message(&mut buf).unwrap();
        serde_json::from_slice(&buf[..n]).unwrap()
    };
    let l = ask(1, "sys.listTools");
    assert_eq!(l["ok"], json!(true), "第一枪 listTools 真管回包");
    assert_eq!(
        l["result"]["total"].as_u64().unwrap(),
        DESKTOP_TOOLS.len() as u64,
        "scope/total 现报颗数"
    );
    let s = ask(2, "sys.selfCheck");
    assert_eq!(s["ok"], json!(true), "第二枪 selfCheck 真管回包");
    assert_eq!(s["result"]["shell"], json!("desktop"));
    assert_eq!(
        s["result"]["verdict"],
        json!("ready"),
        "第一枪已落账⇒开户在、无漂移无覆盖告警＝ready；findings={}",
        s["result"]["findings"]
    );
    srv.join().unwrap();
    std::fs::remove_dir_all(&root).ok();
}

/// RT-13（红队套件 2026-11-08）：>2MB 单行（无换行巨物）必须**诚实回话**——丢弃模回 BAD_REQUEST
/// （旧形 `None→return` 静默掐线＝客挂 45s 无回包/无审计，红队实证）＋管道照活（紧接一枪 ping 照回）。
/// 打的是生产那颗 `serve_conn` 本体（⛔ 仿写循环冒充——状态机就是修的那颗）。
/// 反向自证：退回 None→return＝巨物枪永远等不到回包（read 断流/超时）＝本格红。
#[cfg(windows)]
#[test]
fn overline_giant_gets_an_honest_rejection_and_the_pipe_survives() {
    let pipe = format!(r"\\.\pipe\vv-mcp-ol-{}", audit::trace_id());
    let root = std::env::temp_dir().join(format!("vv-ol-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    let (r, p) = (root.clone(), pipe.clone());
    let srv = std::thread::spawn(move || {
        let conn = win_pipe::accept_instance(&p, 65536).expect("建测试管失败");
        serve_conn(conn, Box::new(fake(true)), r); // 生产本体
    });
    std::thread::sleep(std::time::Duration::from_millis(250));
    let client = win_pipe::Client::connect(&pipe).expect("活管连不上");
    let read_reply = |client: &win_pipe::Client| -> Value {
        let mut acc: Vec<u8> = Vec::new();
        let mut buf = vec![0u8; 65536];
        loop {
            let n = client.read_message(&mut buf).expect("读回包");
            assert!(n > 0, "管断了＝巨物枪还是被静默掐线");
            acc.extend_from_slice(&buf[..n]);
            if acc.contains(&b'\n') {
                break;
            }
        }
        let line = String::from_utf8_lossy(&acc);
        serde_json::from_str(line.trim()).expect("回包要是 JSON")
    };
    // 巨物枪：单行 >2MB（越 MAX_LINE×2 帽）
    let giant = format!(
        "{{\"id\":1,\"tool\":\"sys.ping\",\"args\":{{\"pad\":\"{}\"}}}}\n",
        "x".repeat(MAX_LINE * 2 + 1000)
    );
    client.write_message(giant.as_bytes()).unwrap();
    let r1 = read_reply(&client);
    assert_eq!(r1["ok"], json!(false), "巨物要拒单⛔ 静默: {r1}");
    // 指挥定案（KNOWN_ISSUES 二-12 收口）：结构化拒＝TOO_LARGE＋实量字节＋指路＋身份捞回（id 从帧头扫回）
    assert_eq!(r1["code"], json!("TOO_LARGE"), "{r1}");
    assert_eq!(r1["id"], json!(1), "id 捞回＝客那边的等待对得上号: {r1}");
    let m1 = r1["message"].as_str().unwrap_or("");
    assert!(
        m1.contains("实发") && m1.contains("超帽") && m1.contains("分批"),
        "拒单要报数＋指路：{r1}"
    );
    // 管道照活：正常一枪照回（攻击后连接没死）
    client
        .write_message(b"{\"id\":2,\"tool\":\"sys.ping\"}\n")
        .unwrap();
    let r2 = read_reply(&client);
    assert_eq!(r2["ok"], json!(true), "巨物之后管道要活：{r2}");
    drop(client);
    srv.join().unwrap();
    std::fs::remove_dir_all(&root).ok();
}

#[cfg(windows)]
#[test]
fn ensure_brings_the_bridge_up_for_real() {
    // 整桥活体（ensure→serve_loop→真管 Client→回包→账落盘）——product 路径一次走通：
    // agentRun 臂接的就是这颗 ensure，这臂绿＝claude 连上的形状与测试连上的形状是同一份代码。
    // 幂等键按根后本格与闸格钉可并存（各认领各的根），BRIDGE_TEST_COORD 串行＝⛔ 互退役。
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = std::env::temp_dir().join(format!("vv-mcp-e-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    ensure_with(root.clone(), |_| Box::new(fake(true)));
    let pipe = pipe_name_live(&root.to_string_lossy()).expect("nonce 在");
    let mut alive = false;
    for _ in 0..50 {
        std::thread::sleep(std::time::Duration::from_millis(100));
        if win_pipe::probe_alive(&pipe) {
            alive = true;
            break;
        }
    }
    assert!(
        alive,
        "ensure 后 5s 桥没活（serve_loop 没起/管名分家/探活失灵）"
    );
    // 探活那发的客户端句柄被测试线程持着＝实例挂起占用（Windows 句柄未关实例不释放）——
    // 正式连要等实例腾出，231（全忙）重试。生产路径无此竞态（mcp-server.cjs 探活归扩展壳、连桥归自己）。
    let mut client = None;
    for _ in 0..80 {
        match win_pipe::Client::connect(&pipe) {
            Ok(c) => {
                client = Some(c);
                break;
            }
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(100)),
        }
    }
    let client = client.expect("活桥连不上（8s 内实例没腾出来）");
    client
        .write_message(b"{\"id\":9,\"tool\":\"sys.readAudit\"}\n")
        .unwrap();
    let mut acc: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 8192];
    loop {
        let n = client.read_message(&mut tmp).unwrap();
        if n == 0 {
            break;
        }
        acc.extend_from_slice(&tmp[..n]);
        if acc.contains(&b'\n') {
            break;
        }
    }
    let out: Value = serde_json::from_slice(&acc).unwrap();
    assert_eq!(out["ok"], json!(true), "真桥回包不是成功形: {out}");
    drop(client);
    // 那一枪的账落在 temp root 的账本里（subject=agent＝传输层钉死，⛔ 冒名 desktop/ui）
    let day = audit::today();
    let ledger = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .expect("打过枪账本没开＝log 没接上");
    assert!(ledger.contains(r#""tool":"sys.readAudit""#), "账里没这枪");
    assert!(
        ledger.contains(r#""subject":"agent""#) && ledger.contains(r#""channel":"mcp""#),
        "身份两颗分家（定案）"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// RT-27①（红队 2026-11-08）：同工程双实例＝两进程——根管先起先得（外部 agent 按根连＝主窗，
/// 文档口径）；**实例管**（`vv-mcp-<根>-<nonce>-p<pid>`）每窗必起⛔ 让位＝本窗 agent 的卡上本窗。
/// 钉：实例管名＝活基名＋pid（nonce 段外部推不出——本机信任域①）；根管被占时实例管照活照答
/// （让位只让根管）。反向自证：serve_two_pipes 摘掉实例环＝「实例管照答」臂红。
#[cfg(windows)]
#[test]
fn instance_pipe_survives_the_root_pipe_being_taken() {
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = std::env::temp_dir().join(format!("vv-mcp-inst-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    // 先占根管（＝另一实例/扩展壳已在服务这颗根的形）——占的是**活根管名**（带 nonce 的真门牌）
    let root_pipe = pipe_name_live(&root.to_string_lossy()).expect("nonce 在");
    let holder = win_pipe::create_instance(&root_pipe, 8192).expect("占管失败");
    // 起桥：根管让位（YIELDED 上账），实例管必须照起
    ensure_with(root.clone(), |_| Box::new(fake(true)));
    let inst =
        pipe_name_for_instance(&root.to_string_lossy(), std::process::id()).expect("nonce 在");
    assert!(
        inst.ends_with(&format!("-p{}", std::process::id()))
            && inst.starts_with(r"\\.\pipe\vv-mcp-"),
        "实例管名＝活基名（根哈希+nonce）+pid: {inst}"
    );
    let mut alive = false;
    for _ in 0..50 {
        std::thread::sleep(std::time::Duration::from_millis(100));
        if win_pipe::probe_alive(&inst) {
            alive = true;
            break;
        }
    }
    assert!(alive, "根管被占时实例管没起（5s）＝本窗 agent 又被静默委托");
    assert!(YIELDED.load(Ordering::Relaxed), "根管让位要上账");
    // 实例管真答一枪（sys.ping 免卡免闸——活体读数）
    let mut client = None;
    for _ in 0..80 {
        match win_pipe::Client::connect(&inst) {
            Ok(c) => {
                client = Some(c);
                break;
            }
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(100)),
        }
    }
    let client = client.expect("实例管连不上");
    client
        .write_message(b"{\"id\":7,\"tool\":\"sys.ping\"}\n")
        .unwrap();
    let mut acc: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 8192];
    loop {
        let n = client.read_message(&mut tmp).unwrap();
        if n == 0 {
            break;
        }
        acc.extend_from_slice(&tmp[..n]);
        if acc.contains(&b'\n') {
            break;
        }
    }
    let out: Value = serde_json::from_slice(&acc).unwrap();
    assert_eq!(out["ok"], json!(true), "实例管回包: {out}");
    assert!(
        out["result"]["bridge"]["pipeInstance"]
            .as_str()
            .unwrap_or("")
            .ends_with(&format!("-p{}", std::process::id())),
        "读数面要报实例管门在哪: {out}"
    );
    drop(client);
    drop(holder);
    std::fs::remove_dir_all(&root).ok();
}

/// 超帽帧＝预量拒＋身份捞回＋上账（指挥定案「工具侧预量」收口 KNOWN_ISSUES 二-12 的掐线病）：
/// 巨型导出（base64 内联 >1MB）走 mcp——帧到不了工具，帧门卫拒单带实发字节/帽/超了多少/指路
/// （分批或直接写盘），id 从帧头捞回（客那边不再干等 45s 超时），同一连接照活（后一枪照打），
/// 账上落 denied 一笔（这族拒收此前零账）。反向自证：拒单换回旧 BAD_REQUEST 那句＝①②③全红。
#[cfg(windows)]
#[test]
fn oversized_frame_gets_a_measured_correlated_refusal_and_a_ledger_line() {
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = std::env::temp_dir().join(format!("vv-mcp-bigframe-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    ensure_with(root.clone(), |_| Box::new(fake(true)));
    let pipe = pipe_name_live(&root.to_string_lossy()).expect("nonce 在");
    let mut client = None;
    for _ in 0..80 {
        match win_pipe::Client::connect(&pipe) {
            Ok(c) => {
                client = Some(c);
                break;
            }
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(100)),
        }
    }
    let client = client.expect("桥没起");
    // 巨型导出帧：id 在帧头（工整形参），base64 巨物跟在后
    let giant = format!(
        "{{\"id\":77,\"tool\":\"host.saveExportFile\",\"args\":{{\"base64\":\"{}\"}}}}\n",
        "A".repeat(MAX_LINE + 500_000)
    );
    client.write_message(giant.as_bytes()).unwrap();
    let mut acc: Vec<u8> = Vec::new();
    let mut tmp = [0u8; 8192];
    loop {
        let n = client.read_message(&mut tmp).unwrap();
        if n == 0 {
            break;
        }
        acc.extend_from_slice(&tmp[..n]);
        if acc.contains(&b'\n') {
            break;
        }
    }
    let out: Value = serde_json::from_slice(&acc).unwrap();
    assert_eq!(
        out["id"],
        json!(77),
        "身份捞回＝客那边的等待对得上号: {out}"
    );
    assert_eq!(out["code"], json!("TOO_LARGE"), "码要真: {out}");
    let msg = out["message"].as_str().unwrap_or("");
    assert!(
        msg.contains("实发") && msg.contains("分批") && msg.contains("写盘"),
        "报数＋指路: {msg}"
    );
    // 连接照活：同一连接后一枪照打
    client
        .write_message(b"{\"id\":78,\"tool\":\"sys.ping\"}\n")
        .unwrap();
    let mut acc2: Vec<u8> = Vec::new();
    loop {
        let n = client.read_message(&mut tmp).unwrap();
        if n == 0 {
            break;
        }
        acc2.extend_from_slice(&tmp[..n]);
        if acc2.contains(&b'\n') {
            break;
        }
    }
    let out2: Value = serde_json::from_slice(&acc2).unwrap();
    assert_eq!(out2["ok"], json!(true), "拒单后连接照活: {out2}");
    // 上账：denied 一笔（ref＝(超帽帧)，摘要只记尺寸）
    let day = audit::today();
    let ledger = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .unwrap_or_default();
    assert!(
        ledger.contains("(超帽帧)") && ledger.contains("frameBytes"),
        "拒收要上账: {ledger}"
    );
    drop(client);
    std::fs::remove_dir_all(&root).ok();
}

/// 2026-11-08 裁断（MCP 桥懒起收口）闸格钉：三道闸内建两颗（env VV_MCP=off／契约 mcp 关）拦起桥＋
/// 幂等键按根＋换根重判（换到关闸根＝旧服务停）。打 claim_bridge 认领面（⛔ 起真管——闸语义层）；
/// 真管活体归 ensure_brings_the_bridge_up_for_real 那格。BRIDGE_TEST_COORD 串行＝⛔ 互退役。
/// 反向自证：bridge_gate 恒 None（摘闸）＝「契约关⇒拦」格红；STARTED 全进程一发回潮＝「换根重判」格红。
#[test]
fn bridge_claim_is_gated_idempotent_by_root_and_rejudged_on_root_swap() {
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    // env 闸是进程全局变量——RAII 兜住：断言炸了也复原（⛔ 留给同进程别的格）。
    struct EnvGuard;
    impl Drop for EnvGuard {
        fn drop(&mut self) {
            std::env::remove_var("VV_MCP");
        }
    }
    let _env_guard = EnvGuard;
    let tag = audit::trace_id();
    let root_a = std::env::temp_dir().join(format!("vv-mcp-gate-a-{tag}"));
    let root_b = std::env::temp_dir().join(format!("vv-mcp-gate-b-{tag}"));
    std::fs::create_dir_all(root_a.join(".vv")).unwrap();
    std::fs::create_dir_all(root_b.join(".vv")).unwrap();
    // ① 契约关 ⇒ 拦（skipped 如实交原因；CUR 落 None＝没起）
    std::fs::write(
        root_a.join(".vv").join("api.json"),
        r#"{"surfacesGlobal":{"mcp":false}}"#,
    )
    .unwrap();
    assert_eq!(claim_bridge(&root_a), None, "契约 mcp 关 ⇒ ⛔ 起桥");
    assert_eq!(*SKIPPED.lock().unwrap(), Some("契约 mcp 关"));
    assert_eq!(CUR.lock().unwrap().as_deref(), None);
    // ② 契约开 ⇒ 认领；同根重调＝幂等空转
    std::fs::remove_file(root_a.join(".vv").join("api.json")).unwrap();
    let g1 = claim_bridge(&root_a).expect("契约开要起桥");
    assert_eq!(*SKIPPED.lock().unwrap(), None, "起了就没有拦因");
    assert_eq!(claim_bridge(&root_a), None, "同根重调＝幂等（⛔ 再起一环）");
    // ③ 换根 ⇒ 重判给新代数（旧环被戳退役——退役机械由 serve_loop 的 alive() 守，本格钉认领面）
    let g2 = claim_bridge(&root_b).expect("换根要重 ensure");
    assert!(g2 > g1, "代数单调（旧环靠它认出退役）");
    assert_eq!(
        CUR.lock().unwrap().as_deref(),
        Some(root_b.as_path()),
        "服务根跟到新根"
    );
    // ④ 换到关闸根 ⇒ 旧服务也停（CUR 落 None——⛔ 账与闸对两个工程各说各话）
    std::fs::write(
        root_b.join(".vv").join("api.json"),
        r#"{"surfacesGlobal":{"mcp":false}}"#,
    )
    .unwrap();
    assert_eq!(claim_bridge(&root_b), None, "关闸根 ⇒ 拦");
    assert_eq!(CUR.lock().unwrap().as_deref(), None, "闸拦＝旧服务根也摘牌");
    assert_eq!(*SKIPPED.lock().unwrap(), Some("契约 mcp 关"));
    // ⑤ env 闸（逐字对齐扩展壳 startMcpBridge 第一支）
    std::fs::remove_file(root_b.join(".vv").join("api.json")).unwrap();
    std::env::set_var("VV_MCP", "off");
    assert_eq!(claim_bridge(&root_b), None, "VV_MCP=off ⇒ ⛔ 起桥（台架）");
    assert_eq!(*SKIPPED.lock().unwrap(), Some("env VV_MCP=off（台架）"));
    std::env::remove_var("VV_MCP");
    std::fs::remove_dir_all(&root_a).ok();
    std::fs::remove_dir_all(&root_b).ok();
}

/// 长跑面①（2026-11-08 队列④）：换根 churn＝旧桥环真退役、句柄不爬——ensure_with 十来回（A⇄B），
/// 退役环的管名不再有等待者、进程句柄回落基线。⛔ 这是暖桥裁断新接的命：旧形换根⛔ 重 ensure＝
/// 没有退役面可量。反向自证：claim_bridge 不戳旧环（摘 probe_alive 那发）＝B 管名照活＝本格红。
#[cfg(windows)]
#[test]
fn bridge_swap_churn_retires_old_loops_and_leaks_no_handles() {
    let _coord = crate::mcpserver::BRIDGE_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let tag = audit::trace_id();
    let root_a = std::env::temp_dir().join(format!("vv-mcp-churn-a-{tag}"));
    let root_b = std::env::temp_dir().join(format!("vv-mcp-churn-b-{tag}"));
    std::fs::create_dir_all(&root_a).unwrap();
    std::fs::create_dir_all(&root_b).unwrap();
    let handles = || unsafe {
        let mut n = 0u32;
        windows_sys::Win32::System::Threading::GetProcessHandleCount(
            windows_sys::Win32::System::Threading::GetCurrentProcess(),
            &mut n,
        );
        n
    };
    let pipe_a = pipe_name_live(&root_a.to_string_lossy()).expect("nonce 在");
    let pipe_b = pipe_name_live(&root_b.to_string_lossy()).expect("nonce 在");
    let wait_pipe = |pipe: &str, want: bool| -> bool {
        for _ in 0..50 {
            if win_pipe::probe_alive(pipe) == want {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        false
    };
    ensure_with(root_a.clone(), |_| Box::new(fake(true)));
    assert!(wait_pipe(&pipe_a, true), "首环起不来");
    let base = handles();
    for _ in 0..10 {
        ensure_with(root_b.clone(), |_| Box::new(fake(true)));
        assert!(wait_pipe(&pipe_b, true), "B 环起不来");
        ensure_with(root_a.clone(), |_| Box::new(fake(true)));
        assert!(wait_pipe(&pipe_a, true), "A 环回起不来");
    }
    // 退役有一拍收敛（戳醒→认代数→收柄）；句柄判定＝**收敛**而⛔ 固定一觉（负载下睡死＝假红）。
    std::thread::sleep(std::time::Duration::from_secs(1));
    assert!(wait_pipe(&pipe_a, true), "末态＝A 服务");
    assert!(
        !win_pipe::probe_alive(&pipe_b),
        "退役根 B 的管名还在听＝旧环没收"
    );
    let mut after = handles();
    for _ in 0..25 {
        if after <= base + 8 {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
        after = handles();
    }
    assert!(
        after <= base + 8,
        "10 来回换根后句柄爬了 {base} → {after}（5s 收不回＝退役环真漏）"
    );
    // 清场：认领到关闸根＝摘牌＋A 环退役（桥测试尾声不留活环给同进程别格）。
    std::fs::create_dir_all(root_b.join(".vv")).unwrap();
    std::fs::write(
        root_b.join(".vv").join("api.json"),
        r#"{"surfacesGlobal":{"mcp":false}}"#,
    )
    .unwrap();
    assert_eq!(claim_bridge(&root_b), None);
    assert!(wait_pipe(&pipe_a, false), "摘牌后 A 环该退役");
    std::fs::remove_dir_all(&root_a).ok();
    std::fs::remove_dir_all(&root_b).ok();
}

/// 长跑面②（同批）：handle_line 两千枪磨（读族五颗轮替＝每枪全真落账）——零失败、句柄不爬、
/// 账行数对得上枪数（一枪一行直写面在长磨下不丢不错）。⛔ 起真桥（本格与桥无涉）。
#[test]
fn two_thousand_shots_no_lost_no_handle_creep() {
    let _coord = audit::AUDIT_LOST_TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let root = std::env::temp_dir().join(format!("vv-mcp-soak-{}", audit::trace_id()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.v"), "module a; endmodule").unwrap();
    let handles = || unsafe {
        let mut n = 0u32;
        windows_sys::Win32::System::Threading::GetProcessHandleCount(
            windows_sys::Win32::System::Threading::GetCurrentProcess(),
            &mut n,
        );
        n
    };
    let tools = [
        "sys.ping",
        "sys.getStatus",
        "sys.listTools",
        "sys.readAudit",
        "res.readProjectFile",
    ];
    let mut h = fake(true);
    // 暖机（首枪把账档/名册/契约缓存都热了）再落基线
    let warm: Value = serde_json::from_str(&handle_line(
        &root,
        r#"{"id":0,"tool":"sys.ping","args":{}}"#,
        &mut h,
    ))
    .unwrap();
    assert_eq!(warm["ok"], json!(true));
    let base = handles();
    let shots = 2000usize;
    for i in 0..shots {
        let t = tools[i % tools.len()];
        let args = if t == "res.readProjectFile" {
            r#"{"path":"a.v"}"#
        } else {
            "{}"
        };
        let out: Value = serde_json::from_str(&handle_line(
            &root,
            &format!(r#"{{"id":{},"tool":"{}","args":{}}}"#, i + 1, t, args),
            &mut h,
        ))
        .unwrap();
        assert_eq!(out["ok"], json!(true), "第 {} 枪（{t}）败了: {out}", i + 1);
    }
    let after = handles();
    assert!(after <= base + 8, "两千枪后句柄爬了 {base} → {after}");
    // 账：2001 枪（含暖机）逐枪落行＝长磨下零丢零坏（读档行数对得上）。
    let day = crate::audit::today();
    let raw = std::fs::read_to_string(
        root.join(".vv")
            .join("audit")
            .join(format!("trace-{day}.jsonl")),
    )
    .expect("账档要在");
    let lines = raw.lines().filter(|l| !l.trim().is_empty()).count();
    assert_eq!(
        lines,
        shots + 1,
        "一枪一行（含暖机那枪）: 枪 {} vs 账行 {}",
        shots + 1,
        lines
    );
    std::fs::remove_dir_all(&root).ok();
}

/// 名册里那列串数组 ⇒ `Vec<String>`（缺席／非数组＝空手；调用方自己判"空手算不算红"＝⛔ 让缺列被读成"这格免检"）。
fn str_list(v: &Value) -> Vec<String> {
    v.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default()
}

/// 声明类型串的单个分支 ⇒ 真回包那族对不对（认不出的分支＝未判定，交 `true` 免判，与 `shared/returnsShape.ts`
/// 的 `familyOf` 同一口径：`other` 族只当"在场"，⛔ 当"类型对"）。
fn branch_ok(v: &Value, br: &str) -> bool {
    let t = br.trim();
    if let Some(literal) = t.strip_prefix('\'').and_then(|s| s.strip_suffix('\'')) {
        return v.as_str() == Some(literal);
    }
    match t {
        "null" => v.is_null(),
        "string" => v.is_string(),
        "number" => v.is_number(),
        "boolean" => v.is_boolean(),
        "object" => v.is_object(),
        _ if t.ends_with("[]") => v.is_array(),
        _ if t.starts_with("Record<") => v.is_object(),
        _ if t.starts_with('{') => v.is_object(),
        _ if t.starts_with('[') => v.is_array(),
        _ if t.starts_with("string") => v.is_string(),
        _ => true,
    }
}

fn top_pieces<'a>(s: &'a str, separator: &str) -> Vec<&'a str> {
    let mut pieces = Vec::new();
    let mut start = 0;
    let mut depth = 0i32;
    let mut quote = None;
    let mut escaped = false;
    for (i, ch) in s.char_indices() {
        if i < start {
            continue;
        }
        if let Some(q) = quote {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
            }
            continue;
        }
        match ch {
            '\'' | '"' => quote = Some(ch),
            '<' | '{' | '(' | '[' => depth += 1,
            '>' | '}' | ')' | ']' => depth -= 1,
            _ if depth == 0 && s[i..].starts_with(separator) => {
                pieces.push(&s[start..i]);
                start = i + separator.len();
            }
            _ => (),
        }
    }
    pieces.push(&s[start..]);
    pieces
}

/// 只拆顶层联合，嵌套对象与字面串中的竖线不是分支。
fn declared_type_ok(v: &Value, ty: &str) -> bool {
    top_pieces(ty, "|").iter().any(|b| branch_ok(v, b))
}

/// 契约／牌那颗 `returns` ⇒ 顶层每颗 `(键名, 类型串, 是条件支)`。
/// ⚠ 深度这一维⛔ 省：`bindings:Record<string,string>` 那颗逗号在尖括号里，按裸逗号切＝一颗键数成两颗
/// （名册 411／413 那一族＝判红谓词按"看起来对"的形状写，红在多数还是少数都说不出）。
/// ` | ` 互斥支只取第一支（整串的分支语法正本＝`shared/returnsShape.ts`，那颗由 TS 的 `contractReturns` 管）。
/// ⚠ 标记那一维也⛔ 省（R303 现读的老错）：`键?`＝允许缺席、行首 `+`＝只在某条件下才有的那颗键
/// （语法正本同上，`keySets()` 把这两族一起排除在 `required` 外）。把它们当"必带"去要回包＝
/// 把**合规的缺席**判成缺陷；反过来条件支**在场时**必须真是声明那一族，交 `null`＝形状说谎。
fn top_return_pieces(s: &str) -> Vec<(String, String, bool)> {
    let branches = top_pieces(s, " | ");
    let first = branches.first().copied().unwrap_or("");
    top_pieces(first, ",")
        .iter()
        .map(|k| {
            let t = k.trim();
            // 语法两副脸（正本＝`shared/returnsShape.ts`）：行首 `+`＝条件支、**键名尾** `?`＝可缺席。
            // ⚠ 尾标记⛔ 当行首处理：`e?:f` 那颗名字是 `e?` 而⛔ 是 `?e`——旧形只 trim 行首，
            // 于是名字带着 `?` 进比对＝"声明里那颗键"永远对不上回包（红在缺一颗必带，还是我切错了，两说）。
            let body = t.trim_start_matches('+');
            let name_raw = body.split(':').next().unwrap_or("").trim();
            (
                name_raw.trim_end_matches('?').to_string(),
                body.splitn(2, ':').nth(1).unwrap_or("").trim().to_string(),
                t.starts_with('+') || name_raw.ends_with('?'),
            )
        })
        .filter(|(n, _, _)| !n.is_empty())
        .collect()
}

fn top_return_keys(s: &str) -> Vec<String> {
    top_return_pieces(s)
        .into_iter()
        .map(|(n, _, _)| n)
        .collect()
}

/// **必带**那一列（`+`／`?` 条件支摘掉）＝"回包⛔ 得有这颗"的那一维。
fn required_return_keys(s: &str) -> Vec<String> {
    top_return_pieces(s)
        .into_iter()
        .filter(|(_, _, cond)| !*cond)
        .map(|(n, _, _)| n)
        .collect()
}

#[test]
fn reply_type_rejects_non_object_probe_with_nested_union() {
    let contract = contract_tools();
    let pieces = top_return_pieces(
        contract["tools"]["sys.selfCheck"]["returns"]
            .as_str()
            .unwrap(),
    );
    let (_, ty, _) = pieces.iter().find(|(name, _, _)| name == "probe").unwrap();
    assert!(declared_type_ok(&json!({}), ty));
    for value in [json!(null), json!(42), json!([])] {
        assert!(
            !declared_type_ok(&value, ty),
            "probe 的嵌套联合放过了非对象：{value}，声明 {ty}"
        );
    }
}

#[test]
fn reply_type_rejects_invalid_enum_members() {
    let ty = "'ready'|'attention'";
    assert!(declared_type_ok(&json!("ready"), ty));
    assert!(declared_type_ok(&json!("attention"), ty));
    for value in [json!(null), json!(17), json!("unknown")] {
        assert!(
            !declared_type_ok(&value, ty),
            "字符串枚举放过了非法值：{value}"
        );
    }
}

/// R301 起手三颗、R302 扩到**全桌面在册**：每颗工具的回包键集要盖住它自己那张牌与契约声明的顶层键，
/// 且牌⛔ 吹出回包里没有的键；打不了的颗要在名册里说出理由＋那颗形状由谁钉。
/// 现读起因＝`fs.writeTextFile`（mcp 面）交 `path`／`sys.selfCheck` 缺 `schemaVersion`／`bindings.get` 交裸图——
/// 三颗都⛔ 被"整串 returns 相等"那颗闸抓到（缺键顺着不等一起免检）。⇒ 这把尺问**逐颗键名**，
/// ⛔ 整串比对、⛔ 按尾名配对（`fs.writeTextFile` 与 `host.writeTextFile` 尾名相同、两面）。
/// 名单正本＝`shared/desktopReplyFaces.json`（⛔ 在尺里手打名单＝名册 861／866 那一族）。
/// R306／#193 余四格收三格：① 名册的 `variants`（现读＝sys.selfCheck 请求了预演那一拍）摊成单独一发真打
/// ＝条件支**在场**时的形状第一次有活靶（`bad_extras` 的豁免同步改按**全声明列**＝在场即声明过）；
/// ② 写面 fs.writeTextFile 从 `direct` 升 `bridge`（FacesHost 接生产 write_text_tool＝两翼同层，direct 臂删）。
#[test]
fn desktop_replies_carry_the_keys_their_cards_declare() {
    let _coord = crate::user_tools::TEST_COORD
        .lock()
        .unwrap_or_else(|p| p.into_inner()); // seedUserTools/真装都动全进程册⇒协调锁（user_tools.rs 那颗）
                                             // —— 拆分器自己的正件（⛔ 让这把尺静默停止匹配＝名册 485）
    assert_eq!(
        top_return_keys("a:b, c:d"),
        vec!["a".to_string(), "c".to_string()],
        "拆分器连普通两颗都切不开＝下面每格恒真"
    );
    assert_eq!(
        top_return_keys("bindings:Record<string,string>"),
        vec!["bindings".to_string()],
        "尖括号里的逗号被当分颗＝键集假多数"
    );
    assert_eq!(
        top_return_keys("+probe:{id:string}"),
        vec!["probe".to_string()],
        "可选标记没剥＝声明名对不上回包名"
    );
    // R303 新增那一维的正件＋反件（⛔ 让"必带／条件支"这维只是我口头说的）
    assert_eq!(
        required_return_keys("a:b, +c:d, e?:f"),
        vec!["a".to_string()],
        "条件支没被摘出去＝把合规的缺席判成缺陷（桌面那颗 `probe:null` 就是这么混过来的）"
    );
    assert_eq!(
        top_return_keys("e?:f"),
        vec!["e".to_string()],
        "尾标记 `?` 没剥＝那颗名字带着问号进比对，永远对不上回包"
    );
    assert_eq!(
        top_return_pieces("+audit:{ready:boolean}, n:number").len(),
        2,
        "类型串里的逗号又被骗进分颗"
    );
    assert_eq!(
        top_return_pieces("+audit:{ready:boolean}")[0].1,
        "{ready:boolean}".to_string(),
        "类型串没交回来＝条件支在场时⛔ 有判据可比"
    );
    assert_eq!(
        top_return_pieces("a:b")[0].2,
        false,
        "无条件支的颗被误标成条件支＝下面每格一起变聋"
    );
    // 形状那一向自带的正件＋反件（⛔ 让"按 `{` 开头判对象"这种一眼对的写法混过去：`tools:{…}[]` 就是它的第一颗假红）
    assert!(
        declared_type_ok(&json!([]), "{id:string}[]"),
        "对象数组被判成⛔ 是数组＝每颗带 `[]` 的声明都会假红"
    );
    assert!(
        declared_type_ok(&json!(null), "number|null"),
        "类型联合的另一支没吃到＝合法 null 被报成谎"
    );
    assert!(
        !declared_type_ok(&json!(null), "{id:string}"),
        "声明是张卡而交 null＝这把尺必须红（量到的那颗正是它）"
    );
    assert!(
        !declared_type_ok(&json!("x"), "'ready'|'attention'"),
        "字符串枚举必须属于声明成员"
    );
    assert!(declared_type_ok(&json!("a|b"), "'a|b'|'c'"));
    assert!(!declared_type_ok(&json!(null), "'a|b'|'c'"));
    assert_eq!(
        top_return_keys("a:{v:'x | y',n:number}, b:string | c:null"),
        vec!["a", "b"]
    );
    assert_eq!(top_return_keys("a:'x,y', b:string"), vec!["a", "b"]);

    let fx: Value = serde_json::from_str(include_str!("../../shared/desktopReplyFaces.json"))
        .expect("shared/desktopReplyFaces.json ⛔ 是合法 json（这颗尺的名单正本）");
    let samples = fx["tools"].as_array().expect("tools 段⛔ 是数组");
    let extras: std::collections::HashMap<String, Vec<String>> = fx["extras"]
        .as_array()
        .map(|rows| {
            rows.iter()
                .map(|r| {
                    (
                        r["id"].as_str().unwrap_or("").to_string(),
                        r["keys"]
                            .as_array()
                            .map(|k| {
                                k.iter()
                                    .map(|v| v.as_str().unwrap_or("").to_string())
                                    .collect()
                            })
                            .unwrap_or_default(),
                    )
                })
                .collect()
        })
        .unwrap_or_default();

    // —— 射程对账（两个方向都空）：名册⇄注册表
    let listed: Vec<String> = samples
        .iter()
        .map(|s| s["id"].as_str().unwrap_or("").to_string())
        .collect();
    let ghosts: Vec<&String> = listed
        .iter()
        .filter(|id| !DESKTOP_TOOLS.iter().any(|t| &t.id == *id))
        .collect();
    assert!(
        ghosts.is_empty(),
        "名册点了桌面⛔ 在册的颗（改名／摘册要同批改名册）：{ghosts:?}"
    );
    let unlisted: Vec<String> = DESKTOP_TOOLS
        .iter()
        .map(|t| t.id.to_string())
        .filter(|id| !listed.contains(id))
        .collect();
    assert!(
        unlisted.is_empty(),
        "这些在册工具既没被真打也不在排除名单上＝悄悄掉出射程：{unlisted:?}"
    );
    assert_eq!(
        listed
            .iter()
            .collect::<std::collections::HashSet<_>>()
            .len(),
        samples.len(),
        "名册里有重复 id＝颗数会说谎"
    );
    // —— 豁免账面（2026-11-07 P3-e 收尾，扩展壳线报）：「桌面⛔ 实现」的豁免颗从测试体常量搬上名册——
    //    DESKTOP_MCP_EXEMPT ⇔ 名册 exempt 段两向钉等（一边销账/加账另一边没跟＝红）。旧形只有测试体内
    //    一颗 const＝「谁在豁免」要读测试源码才知道，账面看不见。
    let exempt_rows = fx["exempt"]
        .as_array()
        .expect("名册缺 `exempt` 段（桌面未实现的豁免要账面可见）");
    let exempt_ids: Vec<String> = exempt_rows
        .iter()
        .map(|r| r["id"].as_str().unwrap_or("").to_string())
        .collect();
    {
        let mut a = exempt_ids.clone();
        a.sort();
        let mut b: Vec<String> = DESKTOP_MCP_EXEMPT.iter().map(|s| s.to_string()).collect();
        b.sort();
        assert_eq!(a, b, "豁免集 ⇄ 名册 exempt 段分家（一边销账/加账另一边没跟）——差集尺吃常量、账面吃名册，两份必须同一份");
    }
    for r in exempt_rows {
        let eid = r["id"].as_str().unwrap_or("");
        assert!(!eid.trim().is_empty(), "exempt 行缺 id");
        assert!(
            !r["why"].as_str().unwrap_or("").trim().is_empty(),
            "{eid}：豁免没说「桌面为什么⛔ 实现它」"
        );
        assert!(
            !r["pinned"].as_str().unwrap_or("").trim().is_empty(),
            "{eid}：豁免没指出那颗回包形状由谁钉"
        );
        assert!(
            !DESKTOP_TOOLS.iter().any(|t| t.id == eid),
            "{eid}：桌面已在册却又躺在豁免段＝豁免过期该销账"
        );
        assert!(
            !listed.iter().any(|x| x == eid),
            "{eid}：豁免颗却又占了一行真打条目＝两句话打架"
        );
    }
    assert!(
        samples.len() >= 8,
        "射程掉到 {} 颗＝名册被改窄要同批承认（现读注册表全册 {} 颗）",
        samples.len(),
        DESKTOP_TOOLS.len()
    );
    let self_check = samples.iter().find(|s| s["id"] == "sys.selfCheck").unwrap();
    assert_eq!(self_check["how"], "bridge");
    assert!(
        self_check["args"].get("probe").is_none(),
        "基础请求应覆盖 probe 缺席"
    );
    let probe = self_check["variants"]
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["tag"] == "probe")
        .expect("缺 probe 变体");
    assert_eq!(
        probe["args"],
        json!({"probe": {"tool": "bindings.get", "args": {"doc": ""}}})
    );
    assert_eq!(
        samples
            .iter()
            .find(|s| s["id"] == "fs.writeTextFile")
            .unwrap()["how"],
        "bridge",
        "写面不能靠其它读面凑数替代"
    );

    let root = std::env::temp_dir().join(format!(
        "vv-facekeys-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let contract = contract_tools();
    let mut shot = 0usize;
    // R303／#193 余半：名册记的 mcp 面形状 ⇔ 真打形状**两向**对账。差集**攒着一起报**（首跑要一次量到
    // 每一颗的真值＝⛔ 一颗 panic 把后面五颗的读数一起吞掉，名册 435 那族「一整批评据同时炸＝共同上游」的反面）。
    let mut drift: Vec<String> = vec![];

    // —— R306／#193 余四格：先把名册摊成「一格一格的真打」。每颗 bridge 的颗＝基础一发＋`variants`
    //    里每一发（现读＝sys.selfCheck 请求了预演那一拍）：变体**自带** args／mcpKeys／mcpEnvelope，
    //    单独一发对账——条件支在场/缺席是两格不同的回包，混进基础那发的读数＝两格证据并成一格。
    //    excluded 的颗在这里就地过 why/pinned 两问（⛔ 打，但"没测"⛔ 等于"没问题"）。
    //    (wire 工具名, 报红用标签, args, 名册记的 mcpKeys, 名册记的 mcpEnvelope, 种子档, uriProduct, seedUserTools)
    //    2026-11-04 第一梯队起名册可带 `seed:[{rel,text}]`（读面那批要打在真文件上——空根只能量到
    //    NOT_FOUND 那一支＝成功支的形状没人证）。纪律与失败面名册同款：每一发开打前把名册出现过的
    //    种子**全摘**再种这一发的（案间⛔ 串味）；变体共享本条目的种子（⛔ 变体自带——形状检查只认条目级）。
    //    2026-11-07 P3-e 收尾起条目可带 `seedUserTools`（user.* 一族的册行前提；直插⛔ 经安装链）。
    let mut shots: Vec<(String, String, Value, Value, Value, Value, Value, Value)> = Vec::new();
    for s in samples {
        let id = s["id"].as_str().unwrap_or("");
        let how = s["how"].as_str().unwrap_or("");
        if how != "bridge" {
            assert_eq!(
                how, "excluded",
                "{id}：`how`＝{how} ⛔ 在册的两值（bridge／excluded）＝这把尺听不懂这格"
            );
            assert!(
                !s["why"].as_str().unwrap_or("").trim().is_empty(),
                "{id}：excluded 却没说为什么单测里打不了"
            );
            assert!(
                !s["pinned"].as_str().unwrap_or("").trim().is_empty(),
                "{id}：excluded 却没指出那颗回包形状由谁钉"
            );
            assert!(
                s["args"].is_null() || s["args"].is_object(),
                "{id}：excluded 那颗不该带 args"
            );
            assert!(
                s["variants"].is_null(),
                "{id}：excluded 却带 `variants`＝单测里摆不出翼就没有第二种请求形可打"
            );
            continue;
        }
        if let Some(seeds) = s["seed"].as_array() {
            for sd in seeds {
                assert!(
                    !sd["rel"].as_str().unwrap_or("").trim().is_empty(),
                    "{id}：seed 缺 rel＝种到哪没人知道"
                );
                assert!(
                    sd.get("text").is_some(),
                    "{id}：seed[{}] 缺 text（空串也要显式给）",
                    sd["rel"]
                );
            }
        }
        if let Some(rows) = s["seedUserTools"].as_array() {
            for r in rows {
                assert!(
                    !r["name"].as_str().unwrap_or("").trim().is_empty(),
                    "{id}：seedUserTools 行缺 name＝插进册也没人认得出"
                );
                assert!(
                    r["script"].is_string(),
                    "{id}：seedUserTools 行缺 script（册行带本体，指纹开打前现算）"
                );
                assert!(
                    r["manifest"].is_object(),
                    "{id}：seedUserTools 行缺 manifest（runTool 的 params 判据吃它）"
                );
            }
        }
        shots.push((
            id.to_string(),
            id.to_string(),
            s["args"].clone(),
            s["mcpKeys"].clone(),
            s["mcpEnvelope"].clone(),
            s["seed"].clone(),
            s["uriProduct"].clone(),
            s["seedUserTools"].clone(),
        ));
        let mut tags: Vec<&str> = Vec::new();
        for v in s["variants"].as_array().unwrap_or(&Vec::new()) {
            let tag = v["tag"].as_str().unwrap_or("");
            assert!(
                !tag.trim().is_empty(),
                "{id}：variant 没带 `tag`＝报红时说不出是哪一发"
            );
            assert!(
                !tags.contains(&tag),
                "{id}：variant tag 重复（{tag}）＝两格证据混成一格"
            );
            tags.push(tag);
            shots.push((
                id.to_string(),
                format!("{id}@{tag}"),
                v["args"].clone(),
                v["mcpKeys"].clone(),
                v["mcpEnvelope"].clone(),
                s["seed"].clone(),
                s["uriProduct"].clone(),
                s["seedUserTools"].clone(),
            ));
        }
    }
    // 名册里出现过的种子档并集：每一发开打前先全摘掉（案间⛔ 串味，上一发种下的不清＝后面撞同一颗文件）。
    let seed_rels: Vec<String> = shots
        .iter()
        .filter_map(|(_, _, _, _, _, seed, _, _)| seed.as_array().cloned())
        .flatten()
        .filter_map(|sd| sd["rel"].as_str().map(String::from))
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();

    for (id, label, args, rec_keys, rec_env, seed, uri_product, seed_ut) in &shots {
        for rel in &seed_rels {
            let _ = std::fs::remove_file(root.join(rel));
        }
        if let Some(seeds) = seed.as_array() {
            for sd in seeds {
                let p = root.join(sd["rel"].as_str().unwrap());
                if let Some(par) = p.parent() {
                    std::fs::create_dir_all(par).unwrap();
                }
                std::fs::write(&p, sd["text"].as_str().unwrap_or("")).unwrap();
            }
        }
        // user.* 一族的册行前提：直插进程册（与种子档同拍、⛔ 经安装链——安装是另一格的被测对象）
        seed_user_tools_from(seed_ut);
        // R306／#193：桥上每一发统一走 FacesHost——读面那几颗与 FakeHost 同口径（只答审批），
        // 写面那颗（fs.writeTextFile）由它接进生产 `write_text_tool`（真写临时根）＝连闸与信封那一跳都在射程里。
        // 旧形那颗 `direct` 臂（直调本体再手过 `uri_form`）删＝两翼不同层的账已清，留在尺里就是没人走的死路。
        let line = json!({ "id": 7, "tool": id, "args": args }).to_string();
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
        assert_eq!(
            out["ok"],
            json!(true),
            "{label}：真打没走到实体（回包⛔ 有形状＝这格其实没测到）：{out}"
        );
        let envelope: Vec<String> = out
            .as_object()
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default();
        let reply: Value = out["result"].clone();
        shot += 1;
        let pieces = top_return_pieces(
            contract["tools"][id.as_str()]["returns"]
                .as_str()
                .unwrap_or(""),
        );
        let declared: Vec<String> = pieces
            .iter()
            .filter(|(_, _, c)| !*c)
            .map(|(n, _, _)| n.clone())
            .collect();
        assert!(
            !pieces.is_empty(),
            "{label}：契约 returns 声明不出任何顶层键＝这格空转"
        );
        assert!(
            !declared.is_empty(),
            "{label}：契约 returns 里⛔ 一颗必带键＝这格只问得到条件支，问不到「少了必带那颗」"
        );
        let actual: Vec<String> = reply
            .as_object()
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default();
        assert!(!actual.is_empty(), "{label}：回包⛔ 是对象：{reply}");
        let missing: Vec<String> = declared
            .iter()
            .filter(|k| !actual.iter().any(|a| a == *k))
            .cloned()
            .collect();
        assert!(
            missing.is_empty(),
            "{label}：牌与契约声明的**必带**键而回包没交＝缺 {missing:?}（回包实交 {actual:?}）"
        );
        // 条件支（`+`／`?`）缺席合法；**在场时**必得真是声明那一族。现读那一颗＝`+probe:{id:string,…}`
        // （R303 收的＝没请求也交 `probe: null`；R306 起 probe 那一发真打，这一问第一次有活的靶子）。
        let shape_liars: Vec<String> = pieces
            .iter()
            .filter(|(n, ty, _)| !ty.is_empty() && actual.iter().any(|a| a == n))
            .filter(|(n, ty, _)| {
                !declared_type_ok(reply.get(n.as_str()).unwrap_or(&Value::Null), ty)
            })
            .map(|(n, ty, _)| {
                format!(
                    "{n}（声明 {ty} 而实交 {}）",
                    reply
                        .get(n.as_str())
                        .map(|v| v.to_string())
                        .unwrap_or_else(|| "null".into())
                )
            })
            .collect();
        assert!(shape_liars.is_empty(), "{label}：交出的值⛔ 是那颗键声明的一族＝形状说谎（在场就要对得上；缺席由上面两颗问必带／条件支）：{shape_liars:?}");
        // —— R306／#193：多出的那颗先过**全声明列**（必带＋条件支）再谈 extras——条件支**在场时**它就是
        //    声明过的键（probe 那一发），旧形只按必带列豁免＝把合规的在场报成"登记外"＝那格永远打不了绿的。
        let all_declared: Vec<String> = pieces.iter().map(|(n, _, _)| n.clone()).collect();
        let allowed = extras.get(id.as_str()).cloned().unwrap_or_default();
        let bad_extras: Vec<String> = actual
            .iter()
            .filter(|k| !all_declared.iter().any(|d| d == *k) && !allowed.iter().any(|a| a == *k))
            .cloned()
            .collect();
        assert!(bad_extras.is_empty(), "{label}：回包多出登记外的键 {bad_extras:?}＝契约那侧没人说得出它（要么进契约、要么写进名册并说理由）");
        let card = DESKTOP_TOOLS
            .iter()
            .find(|t| t.id == *id)
            .unwrap_or_else(|| panic!("{label}：桌面在册却查无此颗"));
        let card_bluffs: Vec<String> = required_return_keys(card.returns)
            .iter()
            .filter(|k| !actual.iter().any(|a| a == *k))
            .cloned()
            .collect();
        assert!(card_bluffs.is_empty(), "{label}：桌面牌吹了回包没有的键 {card_bluffs:?}（只把牌改细、回包⛔ 跟着改＝名册 413 那一族）");

        // —— R301 那颗口径钉（从 direct 臂迁来，跟着写面那一发走）：wire 交 `uri`＝绝对落点斜杠形
        //    （扩展壳同面交 fsPath 斜杠形）；rpc 面那颗 `path` ⛔ 留在 mcp 面回包里＝两面同名两义没拆开。
        //    §2.3 第二梯队：rename/duplicate 一族的回包 uri＝**产物**（新名/副本），不是入参那颗——
        //    名册条目带 `uriProduct:true` ⇒ 钉「根下绝对形」而⛔ 钉「与入参同一颗」（旧钉那形假设 uri 入参＝落点，
        //    只对 writeTextFile 那族成立）。
        if let Some(want) = args.get("uri").and_then(|v| v.as_str()) {
            if let Some(got) = reply.get("uri").and_then(|v| v.as_str()) {
                let root_slash = root.to_string_lossy().replace('\\', "/");
                if uri_product.as_bool().unwrap_or(false) {
                    assert!(
                        got.starts_with(&format!("{root_slash}/")),
                        "{label}：`uri` 的口径⛔ 是绝对落点斜杠形（产物那颗也归这口径）——got {got}"
                    );
                } else {
                    assert_eq!(
                        got,
                        format!("{root_slash}/{want}").as_str(),
                        "{label}：`uri` 的口径⛔ 是绝对落点斜杠形（扩展壳同面交 fsPath 斜杠形）"
                    );
                }
                assert!(
                    reply.get("path").is_none(),
                    "{label}：rpc 面那颗 `path` 还留在 mcp 面回包里＝两面同名两义没拆开"
                );
            }
        }

        // —— R303／#193 余半：这份档是**两壳成对尺**（`tests/unit/twoShellReplyFaces.test.ts`）的桌面那一翼，
        //    记歪＝那边拿着假的对照件说真话 ⇒ 在这里当场钉死：名册记的 ⇔ 真打的（两向，⛔ 只问"少"那一向）。
        let rec = str_list(rec_keys);
        assert!(
            !rec.is_empty(),
            "{label}：真打了而名册没记 `mcpKeys`＝成对尺那侧拿到一颗空的桌面翼"
        );
        let rec_only: Vec<&String> = rec.iter().filter(|k| !actual.contains(k)).collect();
        let live_only: Vec<&String> = actual.iter().filter(|k| !rec.contains(k)).collect();
        if !rec_only.is_empty() || !live_only.is_empty() {
            drift.push(format!("{label}｜result：只在名册 {rec_only:?}／只在真打 {live_only:?}（真打全集 {actual:?}）"));
        }
        let renv = str_list(rec_env);
        assert!(
            !renv.is_empty(),
            "{label}：名册没记 `mcpEnvelope`＝信封那一维没人钉"
        );
        let e_rec: Vec<&String> = renv.iter().filter(|k| !envelope.contains(k)).collect();
        let e_live: Vec<&String> = envelope.iter().filter(|k| !renv.contains(k)).collect();
        if !e_rec.is_empty() || !e_live.is_empty() {
            drift.push(format!(
                "{label}｜信封：只在名册 {e_rec:?}／只在真打 {e_live:?}（真打全集 {envelope:?}）"
            ));
        }
    }
    assert!(
        drift.is_empty(),
        "名册记的桌面 mcp 面形状 ⇄ 真打分家（每颗都念一遍，改形要同批改名册）：\n{}",
        drift.join("\n")
    );

    // —— 反向：登记的多颗每一颗**现在确实还在回包里**（过期名单＝把闸养瞎，与 `tauriMirror` 的 KNOWN_DIV 同纪律）
    for (id, keys) in &extras {
        let line = json!({ "id": 7, "tool": id, "args": {} }).to_string();
        let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut fake(true))).unwrap();
        let actual: Vec<String> = out["result"]
            .as_object()
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default();
        let stale: Vec<&String> = keys
            .iter()
            .filter(|k| !actual.iter().any(|a| a == *k))
            .collect();
        assert!(
            stale.is_empty(),
            "{id}：多颗名单里有颗已经不在回包了（该销账）：{stale:?}"
        );
    }
    assert!(shot >= 7, "真打的格数掉到 {shot}＝这把尺八成聋了（名册改窄要同批承认射程变小；名册现形由上面那颗射程对账现报，⛔ 在这句里抄颗数）");
    std::fs::remove_dir_all(&root).ok();
}

/// P2 排雷（2026-11-07 父令优先级 2）：dispatch 实路的 hostile 输入必须折成结构化回包，⛔ panic——
/// 桌面壳一颗 panic＝整桥断线（agent 连「被拒」都收不到）。catch_unwind 逐发隔离＋差集攒着一次报完
///（R303 那族纪律：一颗 panic 把后面几发的读数吞掉＝共同上游的假相）。
/// 起手就咬到真雷：graph.drc 的 param-sanity 对 BusGroup groups [i64::MAX, i64::MAX] 求和——
/// debug 下 `attempt to add with overflow`（TS 正本是 f64 求和⛔ 会炸＝镜像各写各的）。
#[test]
fn hostile_inputs_fold_to_structured_replies_never_panic() {
    let root = std::env::temp_dir().join(format!(
        "vv-hostile-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    // 深嵌套链 40 层（每层约 3 颗 JSON 深度＝120，贴 serde_json 默认递归帽 128 内＝能解析；
    // 图展开/层次的栈面在这颗上量——再深由解析帽先拦，那支也是结构化拒单）
    let mut inner =
        "{\"id\":\"x0\",\"type\":\"Input\",\"bits\":1,\"net\":\"a\",\"order\":0}".to_string();
    for i in 0..40 {
        inner = format!("{{\"id\":\"s{i}\",\"type\":\"Subcircuit\",\"celltype\":\"C{i}\",\"subcircuitGraph\":{{\"cells\":[{inner}]}}}}");
    }
    let deep_doc = format!("{{\"cells\":[{inner}]}}");
    // 帽外图：25,001 颗 cell（GRAPH_CELL_CAP＝20000 之上＝该走帽那支，⛔ 炸）
    let mut big = "{\"cells\":[".to_string();
    for i in 0..=25_000 {
        if i > 0 {
            big.push(',');
        }
        big.push_str(&format!("{{\"id\":\"c{i}\",\"type\":\"And\",\"bits\":1}}"));
    }
    big.push_str("]}");
    std::fs::write(
        root.join("garbage.djs"),
        [0xff, 0xfe, 0x7b, 0x00, 0x9d, 0x61],
    )
    .unwrap();
    for (rel, text) in [
            ("overflow.djs", json!({"cells":[{"id":"b1","type":"BusGroup","bits":4,"groups":[9223372036854775807i64,9223372036854775807i64]}]}).to_string()),
            ("overflow-pairs.djs", json!({"cells":[{"id":"b2","type":"BusUngroup","bits":4,"groups":[["a",9223372036854775807i64],["b",9223372036854775807i64]]}]}).to_string()),
            ("deep.djs", deep_doc),
            ("big.djs", big),
            ("tiny.djs", json!({"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0}]}).to_string()),
            ("empty.djs", String::new()),
        ] { std::fs::write(root.join(rel), text).unwrap(); }
    // 怪形状绑定表（bindings 是数组而⛔ 对象——手改/旧档损坏的那张脸）
    std::fs::write(root.join(".verilogviz.json"), r#"{"bindings":[1,2,3]}"#).unwrap();

    let probes: Vec<(&str, &str, Value)> = vec![
        (
            "drc-sum-overflow-flat",
            "graph.drc",
            json!({"path":"overflow.djs","rules":["param-sanity"]}),
        ),
        (
            "drc-sum-overflow-pairs",
            "graph.drc",
            json!({"path":"overflow-pairs.djs","rules":["param-sanity"]}),
        ),
        (
            "read-deep-nest-full",
            "graph.read",
            json!({"path":"deep.djs","expand":"full"}),
        ),
        (
            "hierarchy-deep-nest",
            "graph.hierarchy",
            json!({"path":"deep.djs"}),
        ),
        ("read-huge-cells", "graph.read", json!({"path":"big.djs"})),
        (
            "read-garbage-bytes",
            "graph.read",
            json!({"path":"garbage.djs"}),
        ),
        ("read-empty-file", "graph.read", json!({"path":"empty.djs"})),
        (
            "bindings-table-not-object",
            "bindings.get",
            json!({"doc":"top.v"}),
        ),
        (
            "materialize-table-not-object",
            "bindings.materialize",
            json!({"doc":"top.v"}),
        ),
        (
            "readAudit-traversal",
            "sys.readAudit",
            json!({"date":"../../etc/passwd"}),
        ),
        (
            "paths-endpoint-not-on-graph",
            "graph.paths",
            json!({"path":"tiny.djs","from":{"cell":"in_a","port":"out"},"to":{"cell":"in_a","port":"out"}}),
        ),
        (
            "cone-depth-zero",
            "graph.cone",
            json!({"path":"tiny.djs","from":{"cell":"in_a","port":"out"},"depth":0}),
        ),
        (
            "impact-ghost-cell",
            "graph.impact",
            json!({"path":"tiny.djs","target":{"cell":"ghost"}}),
        ),
        (
            "drc-unknown-rule",
            "graph.drc",
            json!({"path":"tiny.djs","rules":["no-such-rule"]}),
        ),
    ];
    let mut panics: Vec<String> = vec![];
    let mut not_structured: Vec<String> = vec![];
    for (label, tool, args) in &probes {
        let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let mut host = FacesHost {
                allow: true,
                root: root.clone(),
                seen: Vec::new(),
                writes: Vec::new(),
                outside_choice: None,
            };
            handle_line(&root, &line, &mut host)
        }));
        match r {
            Ok(out) => match serde_json::from_str::<Value>(&out) {
                Ok(v) if v.get("ok").is_some() => {}
                _ => not_structured.push(format!(
                    "{label}：回包没成形（缺 ok 键或不是 JSON）：{}",
                    &out[..out.len().min(200)]
                )),
            },
            Err(e) => panics.push(format!(
                "{label}：{}",
                e.downcast_ref::<String>()
                    .cloned()
                    .or_else(|| e.downcast_ref::<&str>().map(|s| s.to_string()))
                    .unwrap_or_default()
            )),
        }
    }
    assert!(
        panics.is_empty(),
        "这些 hostile 输入把 dispatch 打 panic 了（桌面壳 panic＝整桥断线）：{panics:?}"
    );
    assert!(
        not_structured.is_empty(),
        "这些回包没成形：{not_structured:?}"
    );
    let _ = std::fs::remove_dir_all(&root);
}

/// P3 规模探针（2026-11-07 父令优先级 3）：夹具是几十颗 cell，真实工程不是——造一颗三层嵌套
/// ~4k cell 的样例（top＝16×ALU，ALU＝8×全加器 slice，slice＝22 cell）＋一颗 5k cell 的平板图，
/// 逐发量 dispatch 各族的墙钟 µs／回包字节／进程工作集（峰值与现值），报**分布与尾巴**而⛔ 只报总数。
/// 判据只钉结构性真话（成形/量程），性能读数走 eprintln——机器相关的阈值⛔ 写成闸（那是养假红）。
#[cfg(windows)]
fn proc_mem_mb() -> (f64, f64) {
    // （峰值工作集, 当前工作集）——零依赖直读 Win32（测量专用件，⛔ 进生产码）
    #[repr(C)]
    struct Pmc {
        cb: u32,
        faults: u32,
        peak_ws: usize,
        ws: usize,
        qpp: usize,
        qp: usize,
        qnp: usize,
        qn: usize,
        pf: usize,
        ppf: usize,
    }
    extern "system" {
        fn GetCurrentProcess() -> *mut std::ffi::c_void;
        fn GetProcessMemoryInfo(h: *mut std::ffi::c_void, c: *mut Pmc, cb: u32) -> i32;
    }
    let mut c = Pmc {
        cb: std::mem::size_of::<Pmc>() as u32,
        faults: 0,
        peak_ws: 0,
        ws: 0,
        qpp: 0,
        qp: 0,
        qnp: 0,
        qn: 0,
        pf: 0,
        ppf: 0,
    };
    unsafe { GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb) };
    (c.peak_ws as f64 / 1_048_576.0, c.ws as f64 / 1_048_576.0)
}

/// 一颗 1-bit 全加器 slice（10 器件＋12 连线＝22 cell；IO 的 net 名＝实例端口名——full 搭桥的口径）
fn perf_slice_cells() -> Value {
    let devs = json!([
        {"id":"a","type":"Input","bits":1,"net":"a","order":0},{"id":"b","type":"Input","bits":1,"net":"b","order":1},
        {"id":"cin","type":"Input","bits":1,"net":"cin","order":2},{"id":"s","type":"Output","bits":1,"net":"sum","order":3},
        {"id":"co","type":"Output","bits":1,"net":"cout","order":4},
        {"id":"x1","type":"Xor","bits":1},{"id":"x2","type":"Xor","bits":1},
        {"id":"g1","type":"And","bits":1},{"id":"g2","type":"And","bits":1},{"id":"o1","type":"Or","bits":1}
    ]);
    let link = |id: &str, s: &str, sp: &str, t: &str, tp: &str| json!({"id":id,"type":"Wire","bits":1,"isLink":true,"source":{"id":s,"port":sp},"target":{"id":t,"port":tp}});
    let links = json!([
        link("w0", "a", "out", "x1", "in1"),
        link("w1", "b", "out", "x1", "in2"),
        link("w2", "x1", "out", "x2", "in1"),
        link("w3", "cin", "out", "x2", "in2"),
        link("w4", "x2", "out", "s", "in"),
        link("w5", "a", "out", "g1", "in1"),
        link("w6", "b", "out", "g1", "in2"),
        link("w7", "x1", "out", "g2", "in1"),
        link("w8", "cin", "out", "g2", "in2"),
        link("w9", "g1", "out", "o1", "in1"),
        link("w10", "g2", "out", "o1", "in2"),
        link("w11", "o1", "out", "co", "in")
    ]);
    let mut v = devs.as_array().unwrap().clone();
    v.extend(links.as_array().unwrap().clone());
    json!(v)
}

#[test]
fn perf_scale_distribution_probe() {
    let t0 = std::time::Instant::now();
    let root = std::env::temp_dir().join(format!(
        "vv-perf-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();

    // —— 三层样例：slice(22) → ALU(8 slice＋33 本层) → top(16 ALU＋本层 IO/连线)
    let slice = perf_slice_cells();
    let mut alu: Vec<Value> = Vec::new();
    for k in 0..8 {
        alu.push(json!({"id":format!("s{k}"),"type":"Subcircuit","celltype":"SLICE","bits":1,"subcircuitGraph":{"cells":slice}}));
    }
    for k in 0..8 {
        alu.push(
            json!({"id":format!("a{k}"),"type":"Input","bits":1,"net":format!("a{k}"),"order":0}),
        );
        alu.push(
            json!({"id":format!("b{k}"),"type":"Input","bits":1,"net":format!("b{k}"),"order":1}),
        );
        alu.push(
            json!({"id":format!("y{k}"),"type":"Output","bits":1,"net":format!("y{k}"),"order":2}),
        );
    }
    alu.push(json!({"id":"ci","type":"Input","bits":1,"net":"cin","order":3}));
    alu.push(json!({"id":"co","type":"Output","bits":1,"net":"cout","order":4}));
    let link = |id: String, s: String, sp: &str, t: String, tp: &str| json!({"id":id,"type":"Wire","bits":1,"isLink":true,"source":{"id":s,"port":sp},"target":{"id":t,"port":tp}});
    let mut w = 0usize;
    for k in 0..8 {
        let mut push = |s: String, sp: &str, t: String, tp: &str| {
            alu.push(link(format!("wl{w}"), s, sp, t, tp));
            w += 1;
        };
        push(format!("a{k}"), "out", format!("s{k}"), "a");
        push(format!("b{k}"), "out", format!("s{k}"), "b");
        push(format!("s{k}"), "sum", format!("y{k}"), "in");
        push(
            if k == 0 {
                "ci".to_string()
            } else {
                format!("s{}", k - 1)
            },
            if k == 0 { "out" } else { "cout" },
            format!("s{k}"),
            "cin",
        );
    }
    alu.push(link(
        "wl_cout".into(),
        "s7".into(),
        "cout",
        "co".into(),
        "in",
    ));

    let mut top: Vec<Value> = Vec::new();
    for k in 0..16 {
        top.push(json!({"id":format!("u{k}"),"type":"Subcircuit","celltype":"ALU8","bits":1,"subcircuitGraph":{"cells":alu}}));
        top.push(
            json!({"id":format!("ta{k}"),"type":"Input","bits":1,"net":format!("ta{k}"),"order":0}),
        );
        top.push(
            json!({"id":format!("tb{k}"),"type":"Input","bits":1,"net":format!("tb{k}"),"order":1}),
        );
        top.push(json!({"id":format!("ty{k}"),"type":"Output","bits":1,"net":format!("ty{k}"),"order":2}));
        top.push(link(
            format!("tw{k}a"),
            format!("ta{k}"),
            "out",
            format!("u{k}"),
            "a0",
        ));
        top.push(link(
            format!("tw{k}b"),
            format!("tb{k}"),
            "out",
            format!("u{k}"),
            "b0",
        ));
        top.push(link(
            format!("tw{k}y"),
            format!("u{k}"),
            "y0",
            format!("ty{k}"),
            "in",
        ));
    }
    top.push(json!({"id":"tcin","type":"Input","bits":1,"net":"tcin","order":3}));
    for k in 0..16 {
        top.push(link(
            format!("twc{k}"),
            "tcin".into(),
            "out",
            format!("u{k}"),
            "cin",
        ));
    }
    let top_doc = json!({ "cells": top }).to_string();
    std::fs::write(root.join("top.djs"), &top_doc).unwrap();
    eprintln!("PERF|sample|top.djs bytes={}B（三层嵌套）", top_doc.len());

    // —— 平板图：5,000 cell（2.5k 器件链＋2.5k 连线）
    let mut flat: Vec<Value> = Vec::new();
    flat.push(json!({"id":"f0","type":"Input","bits":1,"net":"f0","order":0}));
    for i in 1..2500 {
        flat.push(
            json!({"id":format!("f{i}"),"type": if i % 3 == 0 { "Not" } else { "And" },"bits":1}),
        );
        flat.push(link(
            format!("fw{i}"),
            format!("f{}", i - 1),
            "out",
            format!("f{i}"),
            "in1",
        ));
    }
    let flat_doc = json!({ "cells": flat }).to_string();
    std::fs::write(root.join("flat.djs"), &flat_doc).unwrap();
    eprintln!("PERF|sample|flat.djs bytes={}B（平板 5k）", flat_doc.len());

    // —— compile 族吃的 .v 链
    std::fs::write(root.join("slice.v"), "module slice(); endmodule\n").unwrap();
    let mut alu_v = String::from("module alu8();\n");
    for k in 0..8 {
        alu_v.push_str(&format!("  slice s{k} ();\n"));
    }
    alu_v.push_str("endmodule\n");
    std::fs::write(root.join("alu8.v"), &alu_v).unwrap();
    let mut top_v = String::from("module top();\n");
    for k in 0..16 {
        top_v.push_str(&format!("  alu8 u{k} ();\n"));
    }
    top_v.push_str("endmodule\n");
    std::fs::write(root.join("top.v"), &top_v).unwrap();

    let fires: Vec<(&str, &str, Value)> = vec![
        ("graph.read@none", "graph.read", json!({"path":"top.djs"})),
        (
            "graph.read@shallow",
            "graph.read",
            json!({"path":"top.djs","expand":"shallow"}),
        ),
        (
            "graph.read@full",
            "graph.read",
            json!({"path":"top.djs","expand":"full"}),
        ),
        (
            "graph.read@flat5k",
            "graph.read",
            json!({"path":"flat.djs","expand":"full"}),
        ),
        (
            "graph.hierarchy",
            "graph.hierarchy",
            json!({"path":"top.djs","depth":8,"reportShadowNets":true}),
        ),
        ("graph.drc", "graph.drc", json!({"path":"top.djs"})),
        ("graph.loops", "graph.loops", json!({"path":"top.djs"})),
        (
            "graph.cone",
            "graph.cone",
            json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"direction":"fanout"}),
        ),
        (
            "graph.cone@cross-full",
            "graph.cone",
            json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"direction":"fanout","crossHierarchy":true}),
        ),
        (
            "graph.paths",
            "graph.paths",
            json!({"path":"top.djs","from":{"cell":"ta0","port":"out"},"to":{"cell":"ty0","port":"in"},"mode":"all"}),
        ),
        (
            "graph.impact",
            "graph.impact",
            json!({"path":"top.djs","target":{"cell":"u0"}}),
        ),
        (
            "graph.timingShape",
            "graph.timingShape",
            json!({"path":"top.djs"}),
        ),
        ("graph.cdc", "graph.cdc", json!({"path":"top.djs"})),
        ("compile.closure", "compile.closure", json!({"uri":"top.v"})),
        (
            "compile.hierarchy",
            "compile.hierarchy",
            json!({"entry":"top.v","depth":4}),
        ),
    ];
    let mut rows: Vec<(String, u128, usize, f64)> = Vec::new();
    for (label, tool, args) in &fires {
        let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        let t = std::time::Instant::now();
        let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
        let us = t.elapsed().as_micros();
        let bytes = out.to_string().len();
        let (peak, _ws) = if cfg!(windows) {
            proc_mem_mb()
        } else {
            (0.0, 0.0)
        };
        assert!(
            out.get("ok").is_some(),
            "{label}：回包没成形：{}",
            &out.to_string()[..200]
        );
        eprintln!("PERF|{label}|{us}us|reply={bytes}B|peakWS={peak:.1}MB");
        rows.push((label.to_string(), us, bytes, peak));
    }
    // 分布与尾巴（⛔ 只报总数）：排序后 p50/p95/max 现读
    let mut ts: Vec<u128> = rows.iter().map(|r| r.1).collect();
    ts.sort();
    let p50 = ts[ts.len() / 2];
    let p95 = ts[(ts.len() * 95 / 100).min(ts.len() - 1)];
    let (peak, ws) = if cfg!(windows) {
        proc_mem_mb()
    } else {
        (0.0, 0.0)
    };
    eprintln!("PERF|summary|n={}|p50={}us|p95={}us|max={}us（{}）|peakWS={peak:.1}MB|ws={ws:.1}MB|wall={}ms",
            ts.len(), p50, p95, ts[ts.len() - 1], rows.iter().max_by_key(|r| r.1).unwrap().0, t0.elapsed().as_millis());
    let _ = std::fs::remove_dir_all(&root);
}

/// P4 后半（2026-11-07）：graph 族上**真实电路**（仓里 test_files/alu_top 的七颗真实画布档，最大 587KB）——
/// 夹具是照判据造的，这批不是。判据只钉真的不变量（回包成形＋read@none 的 cells 与原文逐数相等＋
/// 结构键在场）；DRC 的问题清单**印出来**供人读（真实画布的问题单是信号不是断言料——钉死＝夹具化复发）。
#[test]
fn p4_graph_family_on_real_circuits() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../test_files/alu_top");
    let Ok(canon) = std::fs::canonicalize(&root) else {
        panic!("test_files/alu_top 不在（仓内真实样例档）")
    };
    let root = canon;
    let djs = [
        "full_adder.djs",
        "adder.djs",
        "counter.djs",
        "fsm_controller.djs",
        "multiplier.djs",
        "alu_core.djs",
        "alu_top_sandbox.djs",
    ];
    for rel in djs {
        assert!(
            root.join(rel).exists(),
            "真实样例 {rel} 缺席（挪档要同批改这颗格）"
        );
    }
    let fire = |tool: &str, args: Value| -> Value {
        let line = json!({ "id": 1, "tool": tool, "args": args }).to_string();
        let mut host = FacesHost {
            allow: true,
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        let out: Value = serde_json::from_str(&handle_line(&root, &line, &mut host)).unwrap();
        assert_eq!(out["ok"], json!(true), "{tool} {args} 没走到实体：{out}");
        out["result"].clone()
    };
    for rel in djs {
        let raw: Value =
            serde_json::from_str(&std::fs::read_to_string(root.join(rel)).unwrap()).unwrap();
        let raw_cells = raw["cells"].as_array().map(|a| a.len()).unwrap_or(0);
        // 回包 cells＝器件栏（Wire/isLink 折进 nets）⇒ 对照件也折同一侧（第一跑就是我钉错了判据——
        // 拿原文全数对器件栏，红在尺不在产品＝「先问尺读不读得到那一行」那一族）
        let raw_devices = raw["cells"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|c| c.get("isLink").and_then(|v| v.as_bool()) != Some(true))
            .count();
        let r = fire("graph.read", json!({"path": rel}));
        assert_eq!(
            r["cells"].as_array().map(|a| a.len()).unwrap_or(0),
            raw_devices,
            "{rel}：read@none 的器件数与原文非 link 颗对不上（真实档的器件一颗不许丢）"
        );
        let full = fire("graph.read", json!({"path": rel, "expand": "full"}));
        assert!(
            full["cells"].as_array().map(|a| a.len()).unwrap_or(0) >= raw_devices,
            "{rel}：full 展开比原文器件还少＝嵌图吃丢了"
        );
        let h = fire("graph.hierarchy", json!({"path": rel, "depth": 8}));
        assert!(h["flat"].is_array(), "{rel}：hierarchy 的 flat 不在");
        let d = fire("graph.drc", json!({"path": rel}));
        let issues = d["issues"].as_array().cloned().unwrap_or_default();
        let mut hist: std::collections::BTreeMap<String, usize> = std::collections::BTreeMap::new();
        for i in &issues {
            *hist
                .entry(i["rule"].as_str().unwrap_or("?").to_string())
                .or_insert(0) += 1;
        }
        eprintln!(
            "P4REAL|{rel}|cells={raw_cells}|issues={}｜{:?}",
            issues.len(),
            hist
        );
        let lp = fire("graph.loops", json!({"path": rel}));
        eprintln!(
            "P4REAL|{rel}|loops={}",
            lp["loops"].as_array().map(|a| a.len()).unwrap_or(0)
        );
    }
}

/// R304／#197：两壳**失败回包**成对的桌面那一翼。同一行非法请求喂桥入口镜像，逐颗点名
/// 「这一枪回哪颗码・信封有哪几颗键」，与名册 `shared/twoShellFailureFaces.json` 两向对账——
/// 那份档是扩展壳那侧成对尺（`tests/unit/twoShellFailureFaces.test.ts`）的对照件，记歪＝那边拿着假的参照说话。
/// ⛔ 逐颗 `assert!`：差集**攒着一次报完**（首跑要一次量到每一案的码与键集＝R303 那一课）。
/// R305／#197：名册从七案扩到十三案（③ 整行读不懂＋面/档/审批/父目录/超帽五码补样本行）——
/// per-case 台架状态三颗：`seed`（先摘后种＝案间⛔ 串味，上一案种下的收窄档不清＝后面全撞同一道闸）、
/// `approve`（FacesHost 预置点头/摇头）、string 形 `line`（非 JSON 支喂原文，⛔ 再包一层 JSON 序列化）。
#[test]
fn failure_envelopes_pair_across_the_two_shells() {
    let fx: Value = serde_json::from_str(include_str!("../../shared/twoShellFailureFaces.json"))
        .expect("shared/twoShellFailureFaces.json ⛔ 是合法 json（失败面成对名册）");
    let cases = fx["cases"].as_array().expect("cases 段⛔ 是数组");
    assert!(
        cases.len() >= 13,
        "失败面掉到 {} 案＝名册被改窄要同批承认射程变小",
        cases.len()
    );
    let root = std::env::temp_dir().join(format!(
        "vv-failface-{}-{}",
        std::process::id(),
        audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    // 名册里出现过的种档并集：每一案开打前先全摘掉（案间⛔ 串味）。
    let seed_rels: Vec<String> = cases
        .iter()
        .filter_map(|c| c["seed"].as_array())
        .flatten()
        .filter_map(|s| s["rel"].as_str().map(|r| r.to_string()))
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();
    let mut drift: Vec<String> = vec![];
    let mut shot = 0usize;

    for c in cases {
        let name = c["case"].as_str().unwrap_or("").to_string();
        for rel in &seed_rels {
            let _ = std::fs::remove_file(root.join(rel));
        }
        if let Some(seeds) = c["seed"].as_array() {
            for s in seeds {
                let rel = s["rel"].as_str().unwrap_or("");
                let p = root.join(rel);
                if let Some(dir) = p.parent() {
                    std::fs::create_dir_all(dir).unwrap();
                }
                std::fs::write(&p, s["text"].as_str().unwrap_or("").as_bytes()).unwrap();
            }
        }
        let mut host = FacesHost {
            allow: c["approve"] == json!(true),
            root: root.clone(),
            seen: Vec::new(),
            writes: Vec::new(),
            outside_choice: None,
        };
        // string 形 line＝整行读不懂的那一支，喂原文——`Value::to_string()` 会多包一层引号＝量成另一颗输入。
        let line_text = c["line"]
            .as_str()
            .map(|s| s.to_string())
            .unwrap_or_else(|| c["line"].to_string());
        let out: Value = serde_json::from_str(&handle_line(&root, &line_text, &mut host)).unwrap();
        shot += 1;
        assert_eq!(
            out["ok"],
            json!(false),
            "{name}：这一枪本该被拒而它点头了＝失败面根本没测到这一格：{out}"
        );
        let got = out["code"].as_str().unwrap_or("").to_string();
        let want = c["expectCode"].as_str().unwrap_or("").to_string();
        assert_eq!(
            out["id"],
            c["line"].get("id").cloned().unwrap_or(Value::Null),
            "{name}：id 未原样返回"
        );
        let trace = out["traceId"].as_str().expect("拒单缺 traceId");
        assert!(
            trace.len() == 8 && trace.chars().all(|c| c.is_ascii_hexdigit()),
            "{name}：traceId 形状错误"
        );
        assert!(
            !out["hint"].as_str().unwrap_or("").trim().is_empty(),
            "{name}：hint 为空"
        );
        let raw = std::fs::read_to_string(
            root.join(".vv/audit")
                .join(format!("trace-{}.jsonl", audit::today())),
        )
        .unwrap();
        let rows: Vec<Value> = raw
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        let matching: Vec<&Value> = rows
            .iter()
            .filter(|row| row["traceId"] == out["traceId"])
            .collect();
        assert_eq!(matching.len(), 1, "{name}：回包号必须对应恰一行审计");
        assert_eq!(matching[0]["subject"], "agent");
        assert_eq!(matching[0]["channel"], "mcp");
        assert_eq!(matching[0]["verdict"], crate::gates::verdict_for(&want));
        for secret in str_list(&c["forbid"]) {
            assert!(!raw.contains(&secret), "{name}：请求原文进入审计");
            assert!(
                !out.to_string().contains(&secret),
                "{name}：请求原文进入失败回包"
            );
        }
        if got != want {
            let said = out["message"].as_str().unwrap_or("").to_string();
            drift.push(format!(
                "{name}：码分岔＝期望 {want} 而桌面交 {got}（句子：{said}）"
            ));
        }
        let keys: Vec<String> = out
            .as_object()
            .map(|o| o.keys().cloned().collect())
            .unwrap_or_default();
        let rec = str_list(&c["desktopKeys"]);
        assert!(
            !rec.is_empty(),
            "{name}：⛔ 记 desktopKeys＝扩展壳那侧的对照件是空的"
        );
        let only_rec: Vec<&String> = rec.iter().filter(|k| !keys.contains(k)).collect();
        let only_live: Vec<&String> = keys.iter().filter(|k| !rec.contains(k)).collect();
        if !only_rec.is_empty() || !only_live.is_empty() {
            drift.push(format!("{name}｜信封：只在名册 {only_rec:?}／只在真打 {only_live:?}（真打全集 {keys:?}・码 {got}）"));
        }
    }
    assert_eq!(
        shot,
        cases.len(),
        "跑到的案数与名册颗数不等＝有一案中途被吞"
    );
    assert!(
        drift.is_empty(),
        "桌面失败面 ⇄ 名册分家（逐案念一遍，改信封要同批改名册）：\n{}",
        drift.join("\n")
    );
    std::fs::remove_dir_all(&root).ok();
}

/// 2026-11-08 层拆的常驻判据（指挥裁定③＋64KB 触发点实录：100 门/39KB 通、500 门/201KB 旧形断）：
/// >64KB 的图上——graph.read 回包照帽截断（truncated:true＋total 报全＝回信形状的诚实）；
/// 分析族臂（cone 代表八件）吃**完整模型层**（千门链全走通，⛔ 截断图默答）。
/// 反向自证锚：臂改吃 `graph_read_reply`（回包层）⇒ 本格 cone 颗数当场掉到前缀红。
#[test]
fn analysis_arms_eat_the_full_model_not_the_trimmed_reply() {
    let root = std::env::temp_dir().join(format!(
        "vv-gcap-{}-{}",
        std::process::id(),
        crate::audit::trace_id()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let n = 600i64; // 600 门串链（夹具必须真过 64KB——旧形 cone 只吃得到截断前缀）
    let mut cells = vec![
        json!({"id":"head","type":"Input","bits":1,"label":"head","net":"n0","order":0,"position":{"x":10,"y":10}}),
    ];
    for i in 0..n {
        cells.push(json!({"id":format!("g_{i}"),"type":"And","bits":1,"label":format!("g_{i}"),"inputs":2,"net":format!("n{}",i+1),"order":i+1,"position":{"x":60+(i)*40,"y":10}}));
    }
    cells.push(json!({"id":"tail","type":"Output","bits":1,"label":"tail","net":format!("n{}",n+1),"order":n+1,"position":{"x":3000,"y":10}}));
    cells.push(json!({"id":"w_h","type":"Wire","bits":1,"isLink":true,"source":{"id":"head","port":"out"},"target":{"id":"g_0","port":"in1"},"netname":"n0"}));
    for i in 0..n - 1 {
        cells.push(json!({"id":format!("w_{i}"),"type":"Wire","bits":1,"isLink":true,"source":{"id":format!("g_{i}"),"port":"out"},"target":{"id":format!("g_{}",i+1),"port":"in1"},"netname":format!("n{}",i+1)}));
    }
    cells.push(json!({"id":"w_t","type":"Wire","bits":1,"isLink":true,"source":{"id":format!("g_{}",n-1),"port":"out"},"target":{"id":"tail","port":"in"},"netname":format!("n{n}")}));
    let text = serde_json::to_string(&json!({ "cells": cells })).unwrap();
    assert!(
        text.len() > 65536,
        "夹具必须真过 64KB 回包帽（现 {}B——不够就加门）",
        text.len()
    );
    std::fs::write(root.join("chain.djs"), &text).unwrap();
    let mut h = fake(true);
    // ① 回信形状层：64KB 帽截断＋truncated:true＋total＝截前全颗数（602 器件＋601 网）
    let rd: Value = serde_json::from_str(&handle_line(
        &root,
        &json!({"id":1,"tool":"graph.read","args":{"path":"chain.djs"}}).to_string(),
        &mut h,
    ))
    .unwrap();
    assert_eq!(rd["ok"], json!(true));
    assert_eq!(
        rd["result"]["truncated"],
        json!(true),
        "超 64KB 的回包必须照报截断（⛔ 冒充全图）"
    );
    assert_eq!(
        rd["result"]["total"],
        json!(n + 2 + n + 1),
        "total＝截前全颗数（器件 602＋网 601）"
    );
    // ② 模型层（分析族吃这层）：千门链全走通＝层拆的正主证据
    let cone: Value = serde_json::from_str(&handle_line(&root, &json!({"id":2,"tool":"graph.cone","args":{"path":"chain.djs","from":{"cell":"head","port":"out"},"direction":"fanout"}}).to_string(), &mut h)).unwrap();
    assert_eq!(cone["ok"], json!(true));
    assert_eq!(
        cone["result"]["cone"]["cells"].as_array().unwrap().len(),
        (n + 2) as usize,
        "cone 必须吃完整模型（旧形吃截断回包＝只见 4 颗照报 truncated:false——那颗病的钉）"
    );
    assert_eq!(
        cone["result"]["truncated"],
        json!(false),
        "模型完整⇒truncated 恒 false（裁定①）"
    );
    std::fs::remove_dir_all(&root).ok();
}

/// R457 第三批（09 §3）：递归拷贝不再静默丢链接——真 junction 夹具。
/// `walk_subtree` 的契约是「不跟、不丢、点名交调用方」；旧形 `copy_entry_rec` 把
/// 第 7 参传成临时 `Vec::new()`，含链接的源树静默少拷且回包说「拷全了」。
/// Windows `mklink /J` 不需要管理员；建不出的受限环境诚实 skip（⛔ 假绿）。
#[test]
fn copy_entry_rec_reports_skipped_links_instead_of_silent_loss() {
    let base = std::env::temp_dir().join(format!("vv-linkcopy-{}", audit::trace_id()));
    let src = base.join("src");
    let outside = base.join("outside");
    let dst = base.join("dst");
    std::fs::create_dir_all(&src).unwrap();
    std::fs::create_dir_all(&outside).unwrap();
    std::fs::write(src.join("a.v"), "module a; endmodule").unwrap();
    std::fs::write(outside.join("secret.v"), "module secret; endmodule").unwrap();
    let link = src.join("linked");
    let made = std::process::Command::new("cmd")
        .arg("/C")
        .arg("mklink")
        .arg("/J")
        .arg(&link)
        .arg(&outside)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|st| st.success())
        .unwrap_or(false);
    if !made {
        eprintln!("[skip] 本环境建不出 junction（mklink /J 受限）");
        let _ = std::fs::remove_dir_all(&base);
        return;
    }
    let out = copy_entry_rec(&src, &dst);
    let (bytes, links) = out.expect("目录拷贝应成功");
    assert!(bytes > 0, "普通文件要照拷");
    assert!(
        !links.is_empty(),
        "walk_subtree 点名的链接必须交回调用方（旧形临时 Vec::new() 当场丢）"
    );
    assert!(
        links.iter().any(|r| r.ends_with("linked")),
        "点名的应是那颗 junction: {links:?}"
    );
    assert!(dst.join("a.v").is_file(), "普通文件照拷");
    assert!(!dst.join("linked").exists(), "链接⛔ 跟随（不进副本）");
    assert!(
        !dst.join("linked").join("secret.v").exists(),
        "工程外内容⛔ 被读进副本"
    );
    let _ = std::fs::remove_dir_all(&dst);
    let _ = std::fs::remove_dir_all(&base);
}

/// R22（zcode-found 15 号档·超时收口）功能尺：`kill_exec_tree` 到点收的是**整树**——
/// 旧形只 kill cmd 本体＝孙辈不在杀程：孙辈押着继承来的 stdout 管道，`read_to_string`
/// 的读者永不回（这就是「超时回包 timedOut 后子进程组继续跑」的实证位）。
/// 本格真进程实证：cmd（本体）→ ping（孙辈，往继承管道写）；kill_exec_tree 后
/// ①树点名成功（孙辈在 Job 里——`terminate_tree_and_wait` 交回 true）；
/// ②管道写端全关 ⇒ 读者 5s 内回（旧形＝ping 越过 cmd 之死继续跑、管道不关、读者永不回）。
/// 反向自证：kill_exec_tree 摘 terminate_tree_and_wait（退回只 kill 本体）＝①②双红。
#[cfg(windows)]
#[test]
fn kill_exec_tree_reaps_the_grandchild_not_just_cmd() {
    use std::io::Read;
    let mut c = std::process::Command::new("cmd");
    c.args(["/C", "ping -n 60 127.0.0.1"])
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null());
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW——测试枪也不炸桌面
    }
    let mut child = c
        .spawn()
        .expect("cmd 起得来（本格只在有 cmd 的 Windows 跑）");
    let job = crate::process::assign_kill_on_close_job(&child).ok();
    let mut so = child.stdout.take().expect("stdout 管道在（piped 已设）");
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = so.read_to_string(&mut s);
        let _ = tx.send(s);
    });
    // 等一拍让 cmd 把孙辈 ping 起起来（ping 落进 Job＝树点名才点得到它）
    std::thread::sleep(std::time::Duration::from_millis(1500));
    let tree_dead = kill_exec_tree(&mut child, job.as_ref());
    assert!(
        tree_dead,
        "整树点名成功＝孙辈 ping 也在 Job 里（挂 Job 没挂上＝降保险丝，本格要红）"
    );
    assert!(rx.recv_timeout(std::time::Duration::from_secs(5)).is_ok(),
            "孙辈死了管道写端才全关——读者 5s 内要回（旧形：只 kill cmd ⇒ ping 越过本体之死继续跑 ⇒ 管道不关 ⇒ 读者永不回）");
}

/// R22 源码钉：sys.exec（run_shell）与 sys.runTests（run_tests）两支都要——spawn 后
/// 挂 Job Object（`assign_kill_on_close_job`），超时支走 `kill_exec_tree`（整树收，
/// 孙辈在内）。反向自证：任一支摘挂 Job／摘整树收（退回只 kill 本体）＝本钉红。
#[test]
fn sys_exec_and_run_tests_reap_the_tree_on_timeout() {
    let src = include_str!("mcpserver.rs");
    for fname in ["fn run_shell", "fn run_tests"] {
        let body = src
            .split(fname)
            .nth(1)
            .unwrap_or_else(|| panic!("R22：{fname} 没了"))
            .split("\nfn ")
            .next()
            .unwrap_or("");
        let spawn = body
            .find(".spawn()")
            .unwrap_or_else(|| panic!("R22：{fname} 的 spawn 没了"));
        let assign = body
            .find("assign_kill_on_close_job(&child)")
            .unwrap_or_else(|| {
                panic!("R22：{fname} spawn 后没挂 Job Object（超时只 kill cmd 本体＝孙辈继续跑）")
            });
        assert!(spawn < assign, "R22：{fname} 先 spawn 后挂 Job");
        let timeout = body
            .find("t0.elapsed() >= deadline")
            .unwrap_or_else(|| panic!("R22：{fname} 超时支没了"));
        let reap = body.find("kill_exec_tree(&mut child").unwrap_or_else(|| {
            panic!("R22：{fname} 超时支没走整树收（kill_exec_tree——只 kill 本体＝孙辈继续跑）")
        });
        assert!(timeout < reap, "R22：{fname} 整树收接在超时判定之后");
    }
}
