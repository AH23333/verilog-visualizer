# 25 · R489：circuits.patchCell（§5 属性级回写 · 两壳同臂 · #228）

> 2026-11-15 · 施工第六刀（审查档 §6 原型路径第 5 步＝最后一步）。
> 审查档 `GRAPH_EXPR_MCP_DESIGN_2026-11-14.md` §5 全量落地：内核 `shared/circuitsPatch.ts::patchCellCore`
> ＋扩展壳臂（toolsDomain 注册）＋桌面 Rust 镜像（`protocol.rs` circuits_patch_* 三函数）同批，
> 成对判据＝`shared/circuitsPatchFixtures.json` 26 案两翼各吃。**两壳同臂，契约第 80 颗。**

---

## 0. 一句话

.djs 属性级回写上桌：`{path, id, set{type,constant,label,net}, delete, expectedSha256}`，
sha 前置对账＋UTF-8 fatal 闸＋HITL 每枪一张卡＋快照回滚＋绑定联动摘要（bindingsAudit）；
两壳同臂对拍 26/26×2，cargo 422/422＋vitest 全绿（高负载假红逐档分诊）＋tsc 0，
名册颗数闸（gates.rs 79→80／mcp 注册表 57→58）与全部现读句同步升位。

## 1. 内核（正本＝shared/circuitsPatch.ts）

- `patchCellCore`：path 先验（.djs）→ readFileSync→**fatal UTF-8 闸**（⛔ silent 替换）→
  JSON.parse→按 id 寻 cell（顶层 cells 数组）→ expectedSha256 前置对账（跨编辑会话失准防）→
  set 四键（type/constant/label/net）逐键校验与落写／delete 支（部件摘除）→
  重序列化**结构保序**（属性级回写＝覆盖式写，⛔ 重排整档）。
- 回包：`{ok, sha256, changed, snapshot, bindingsAudit}`＋delete 支 `removedWires`
  （连着的 link 同步摘）。unchanged 支（set 值与现读等值）＝`changed:false`，
  ⛔ 写盘⛔ 快照——幂等第二枪白打不脏账（契约 idempotent:true 的正身）。
- `shared/circuitsPatchFixtures.json` 26 案（成功 18＋BadArgs/NOT_FOUND/SHA_MISMATCH
  自证锚 8）：golden＝lexicon_seq／lexicon_full／hier_shadow／drc_net5／timing_pipeline
  ＋Dff initial／Mux selw／Memory cfg／中文 label 往返。
- vitest `circuitsPatch.test.ts` 5/5（夹具全吃＋幂等第二枪＋sha 失准拒单）。

## 2. 扩展壳臂（extension/src/toolsDomain.ts）

- registerTool schema：`{path, id, set, delete, expectedSha256}` 五键；BAD_EXT／
  NOT_FOUND／BAD_ARGS／SHA_MISMATCH 四 ToolError 支。
- **per-rel 串行链**（`patchCellChains` Map——fs.appendTextFile 同款先例）：
  同一颗 .djs 的读-改-写互踩防线，跨文件并行不误伤。
- `patchCellLocked(context: vscode.ExtensionContext, …)`（**参数型＝ExtensionContext**，
  writeWithSnapshotFs 要快照根）：readFile→fatal UTF-8 闸→sha→patchCellCore→
  verdict 支透传／ok 支 unchanged 跳写，else `writeWithSnapshotFs` 落盘＋
  `broadcastBindingsChanged()`（stale 绑定表面即时对账）＋
  `collectInstanceHitsFull` 出 `bindingsAudit {unrecorded, truncated}` 摘要
  （⛔ 静默留脏表——§5 绑定联动条款兑现）。
- `i18n.en.ts` 七键（title/description 主体/五键 schema 描述——description 是
  `+` 拼接整串，键须逐字）。

## 3. 桌面 Rust 镜像（src-tauri）

- `protocol.rs` circuits_patch_* 三函数（~L8950-9060）：read→sha→patch→写回，
  逐格镜像 TS 正本；fixture_parity 26 案一次过＋engine_diff。
  ⚠ 修红一件：`return Err(match …)` 裸 match 臂**违 tauriMirror 谓词**
  （`return Err\((?!errf\(|…)`)——先折码再 `return Err(errf(code, msg))`。
- `mcpserver.rs` 四处：schema／DesktopTool 条目（**returns 只声明 ok 支**——
  desktop 卡取一支＝契约互斥分支语法先例）／write_tool 臂／dispatch。
- `gates.rs` L996 颗数棘轮 79→80＋**审批档 6→7**（写面审批卡第 8 颗——
  fs 五颗＋circuits.toggle＋circuits.patchCell）。
- `mcpserver.test.rs`：`approval_needs_and_facts_shapes_agree` approving 6→7；
  FacesHost patchCell 臂；L4153 措辞去掉「approvalFacts 第 8 颗」字样
  （selfClaims 清扫格：行内保证词＋阿拉伯数字＋量词即触发——写「八颗」中文数）。
- `approvalFacts` 第 8 颗两壳（TS 名册＋Rust facts_for）＋夹具
  `approvalFactsFixtures.json` 8/8（cargo facts_for_matches × vitest approvalFactsPair）。

## 4. 契约三档＋差分翼＋selfClaims

- `extension/api/vv-api.defaults.json tools['circuits.patchCell']`：
  perm file-write／requiresApproval:true／idempotent:true／since 0.6.0／
  returns 含 bindingsAudit。
- `shared/apiRequired.json` 两处：required `["path","id"]`＋argsSchema 五键。
- `shared/desktopReplyFaces.json` patchCell 案：how "bridge"、seed patch.djs
  （带 label 的 Dff）、extPair、mcpKeys 十键字母序、variants.delete 一支
  （removedWires=[w1,w2]）。
- 差分翼：`differentialCorpus.json circuits.patchCell.normal`（args
  `{path:"demo/mini.djs", id:"in_a", set:{label:"x"}}`，expect
  ok:false/NOT_APPROVED——fs.writeTextFile 五案先例：覆盖闸逼 mcp 面每颗有案）；
  扩展翼基线 116 行重录＋桌面翼重录（VV_DIFF_UPDATE=1）；`differentialRig` it 名 57→58。
- `shared/selfClaims.json` 三 claim：gates.rs 80／mcpserver.test.rs 58／differentialRig 58。

## 5. vitest 名册联动九处（先红后绿留痕）

1. `tauriMirror` MCP_WRITE 拍板册加 'circuits.patchCell'。
2. `protocol.rs` 裸 `return Err(match…)` 折码改写（§3 修红件）。
3. `writeSites.json` 加 toolsDomain.ts#2：class "用户文档"、net "done"
   （.djs 属性级回写覆盖式写，writeWithSnapshotFs 落盘，快照网兜底）。
4. `mcpserver.test.rs` L4153 删数字触发字样（§3）。
5. `i18n.en.ts` R489 七键（§2）。
6. `circuitsPatch.test.ts` as 断言改单次 as 宽松型（仓内 `as` 先例）。
7. `toolsDomain` patchCellLocked 参数 ToolCaller→vscode.ExtensionContext。
8. `contractReturns` EXCLUDED 加 'circuits.patchCell'（写面族先例：
   circuits.toggle／fs.writeTextFile 同册——回包键名由 circuitsPatch.test.ts
   夹具格与 twoShellReplyFaces 成对尺钉，⛔ 真打走这条尺）。
9. `vscodeShell` MCP_WRITE 拍板册 24→25 颗（注释补 R489 一句）＋
   `contractSchemas` 五处散文 79→80（CHANGELOG×2／CONFIG_PROTOCOL §9.1／
   GATE_LAYERS #37 行／PF #37 行——全部现读句，历史条目⛔ 动）。

## 6. 判据读数与高负载分诊

- cargo **422 passed**（1 ignored 旧账照旧）：circuits_patch_fixture_parity 26/26、
  approvalFacts 8/8、differential_desktop_wing 重录后锁平。
- vitest：定向全绿（circuitsPatch 5/5、contractReturns/contractSchemas/
  vscodeShell/selfClaims 61/61、六份 flaky 嫌疑档 343/343）；tsc 0。
- 高负载分诊：全量两跑失败集**两次不同**（4 失败 vs 7 失败，交集仅 perfBaseline），
  失败格全带 ~5000ms 超时特征（perfBaseline 冷 import 26s 爆 5s 帽那族），
  逐档定向复跑全绿 ⇒ **零真回归**（R486 号报告同款分诊先例）。
- `twoShellReplyFaces` 4/4 含 patch.djs 种子（测试体手工 seedText——
  两处同份，名册 seed 只喂桌面翼）。

## 7. 边角在册

- bindingsAudit 的 truncated 帽＝collectInstanceHitsFull 既有帽（⚠ 静默截断
  红线：超帽如实报数，⛔ 截断冒充全集）。
- expectedSha256 缺席＝不设防直写（契约 optional；差分案走 NOT_APPROVED
  根本到不了臂——先过审批才谈失准）。

## 8. §6 队列与候命

- §6 原型路径五步**全部收口**：①§7-1 关洞（R480）→②原型验证（R487）→
  ③词表（R486）→④graph.expr 产品化（R488）→**⑤circuits.patchCell（本批 R489）**。
- 候命＝§8 自修五步环／§7 余下 P2·P3（§7-5/7-8/7-9）；
  在册开放 #161/#181（本批未动）。
