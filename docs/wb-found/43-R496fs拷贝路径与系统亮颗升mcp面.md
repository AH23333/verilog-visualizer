# 43 · R496 fs.copyPath／fs.revealInOS 两颗 ui→mcp 升面（33 号档 §4 施工刀）

> 2026-11-16 施工毕。裁决链：33 号档头部勘误（两壳 mcp 投影逐颗一致＝各 60）→ §4 修订
> （三颗 ui-only 是真裁决项）→ 二次勘误（施工面修正：revealInOS 干净孪生／copyPath 无剪贴板
> 写实体＋同名不同义碰撞／auditBindings 同核重复）→ **用户终裁升 2 颗**
> （fs.copyPath＋fs.revealInOS；compile.auditBindings 不升＝bindings.audit 同核重复，升＝同册双 id）。

## 1. 语义钉死（跨壳名字碰撞的处置）

- `fs.copyPath` mcp 语义＝**绝对路径（正斜杠形）进系统剪贴板**，回包 `{path:"D:/p/main.djs"}`
  ——⛔ 误接 `copy_path_at`（protocol.rs 文件拷贝臂，from/to/overwrite，与扩展 fs.copyPath
  **同名不同义**，33 号档 §4 二次勘误②预警）。扩展壳 argUri 放行工程外、桌面 `arg_uri_rel`
  拒——在册分岔照旧（names 分岔非本刀引入）。
- `fs.revealInOS`＝explorer 亮颗，回包 `{ok:true}`（剥 path 回显）；桌面臂预检在场
  （空白 BAD_ARGS／查无 NOT_FOUND），扩展 `revealFileInOS` 不预检——在册分岔照旧。

## 2. 桌面实体（src-tauri）

- `protocol.rs::clipboard_write_text`（pub(crate)，#[cfg(windows)]：OpenClipboard(None)
  →EmptyClipboard→GlobalAlloc(GMEM_MOVEABLE)→GlobalLock→UTF-16＋\0→SetClipboardData；
  失败支 GlobalFree；非 Windows＝UNSUPPORTED）。无独立单测——测它＝清真系统剪贴板。
- `protocol.rs::reveal_in_os_mcp(root,rel)`：SpawnFx 五颗 panic 针（fx.open_path＝真体）
  →调 `reveal_path_at`→`.map(|_| json!({"ok":true}))`；新单测
  `reveal_in_os_mcp_rejects_blank_and_absent_without_touching_fx`（空白／查无两支，不摸 fx）。
- 生产 `open_path` 闭包（fx 构造区）改调抽取体 `open_path_in_explorer`（零行为变化；
  R420 raw_arg 教训正文随体迁移）。
- **windows-sys 0.61.2 事实修正两处**（cargo check 红后实读源码）：`GlobalFree` 住
  `Win32::Foundation`（⛔ System::Memory）；`SetClipboardData` 返 HANDLE＝`.is_null()`
  （⛔ `== 0`）。GlobalLock 返 `*mut c_void`；EmptyClipboard/OpenClipboard 返 BOOL。

## 3. 名册与契约

- `mcpserver.rs`：schema_fs_copy_path／schema_fs_reveal_in_os；`fs_copy_path_tool`
  （arg_uri_rel→abs→clipboard_write_text）、`fs_reveal_in_os_tool`（arg_uri_rel→reveal_in_os_mcp）；
  DESKTOP_TOOLS 两条目（perm read／side_effects none／requires_approval false）；分发两臂
  插 res.searchProject 臂后（读面直调，⛔ 过 write_tool）。
- `extension/api/vv-api.defaults.json`：两颗 surfaces `["ui"]`→`["ui","mcp"]`。
- `shared/apiRequired.json`：mcp 段 2 键＋mcpArgTypes 段 2 键（手编——**无生成器实体**，
  两把对账尺验：cargo `mcp_schemas_declared_types_match_the_shared_roster`＋vitest
  `mcpArgTypes.test.ts`，R456 先例）。
- `shared/desktopReplyFaces.json`：2 条 `how:"excluded"` 条目（unpaired＋why＋pinned＋
  pairWhy 齐）——真写系统剪贴板/真开 explorer 窗＝宿主全局态打不得（res.searchProject 先例）；
  extPair:true 排除（强制 bridge 真打）。
- `contractReturns.test.ts`：fs.copyPath **双列**——CALLS(:178) 保留（扩展壳翼 stub 剪贴板
  真打形状钉）＋EXCLUDED 新行（unpaired⊆EXCLUDED 硬要求）；fs.revealInOS EXCLUDED 行改 R496。

## 4. 差分台（两翼基线重录）

- 语料终态 118 案：＋`fs.copyPath.blankuri`／`fs.revealInOS.blankuri`（args `{uri:"   "}`→
  BAD_ARGS，两翼同拒零全局副作用——⛔ 成功案：桌面翼每次 cargo 真跑整语料）；销
  `surface.fs.copyPath`／`surface.fs.revealInOS` 两支旧拒单探针（升面后放行＝探针失效；
  SURFACE_DENIED 形状留 `surface.compile.auditBindings` 一颗证人，note 留痕）。
- ext 基线 `VV_DIFF_UPDATE=1 npx vitest run tests/unit/differentialRig.test.ts`→118 行；
  desktop 基线 `VV_DIFF_UPDATE=1 cargo test differential_desktop_wing`→118 行；
  两翼锁模式复跑双绿。

## 5. 顺带三勘误（升面照出来的老账，全部留痕）

1. **闸② 总开关半边从没测到**（extensionHost.test.ts:3685）：标题「surfacesGlobal.mcp=false」
   但载体 fs.copyPath 是 ui-only——红得住全靠工具面半边（默认账 `surfacesGlobal.mcp` 早放开
   ＝true，toolRegistry.ts:7 档头）。升面后空转当场现形（resolved `{path:...}` instead of
   rejecting）＝补 `.vv/api.json` 种子 `{"surfacesGlobal":{"mcp":false}}` 真测总闸。
2. **selfClaims 两锚漂**：`assert_eq!(tools.len(), 60,`→62、`且 mcp 面 60 颗逐颗有案`→62
   （anchor 逐字＝改措辞会红是刻意的，两锚连 why 追记 R496）。
3. **unregistered_tool_asks_the_contract_before_answering ①臂换靶**（mcpserver.test.rs:3702）：
   原载体 fs.copyPath 桌面在册后 BAD_ARGS 先响（「契约在册 mcp 未暴露⇒SURFACE_DENIED」
   三档判据的第一档没了靶）＝换 compile.auditBindings（ui-only 现役证人，与语料 surface 案同靶）。

## 6. 数钉（全棘轮）

- mcpserver.test.rs：:1010 `tools.len()` 62（消息尾追加 R496 第 61-62 颗句）；:4300
  `ids.len()` 62（同）；:3378 `registry_read_write_split_is_measured_not_narrated`
  读面 33→**35**（write 27 不变）。
- mcpBridge.test.ts:1576 60→62；differentialRig.test.ts:261 标题「mcp 面 62 颗」。
- `docs/API_REFERENCE.md` 由 api:doc 重生成（漂移一次红＝设计内流程）。
- gates.rs:996 产品账 82 不变（无新契约工具）；`sys.selfCheck`
  contractMcpOffDesktop 动态现算＝零编辑。

## 7. 验收读数

- vitest **2779/2779**（47.75s）＋cargo **427 passed/1 ignored**（140.88s）＋tsc 0
  （vitest 与 cargo ⛔ 并行，串行跑）。
- 全程假红零起：唯三红（surface 探针×2＋格六双壳差）全数＝真漂移，随基线重录收敛。

## 8. r495c 两壳依次错开测（2026-11-16 当轮跑毕，读数＝`.tmpbuild/r496-shells.json`）

用户裁决「依次错开测」：两壳不同根不同管，零让位冲突。

- **桌面轮**（root＝src-tauri，根管 `vv-mcp-86ad5281fd79-<nonce>`）：sys.listTools **62** ✓；
  两颗新面在册（surfaces ui+mcp／requiresApproval false／schema uri 必填）✓；拒单支
  blankuri/missing→BAD_ARGS、gone→NOT_FOUND 全对 ✓；copyToSandbox 沙盒轮 4/4
  （落 r496-probe.djs→盘上验→res.readProjectFile 读回逐字→graph.read cells/nets 解析全真；
  探针件已删——`src-tauri/*.djs` 与 `.vv/` 双 gitignore 兜底）。
- **扩展轮**（root＝`%TEMP%` 证人目录，旧基名管 `vv-mcp-4fc2dd105890`，vv-studio 宿主
  `--extensionDevelopmentPath`）：**dist 是编译期打包契约**（apiSurface.ts:24 import defaults）
  ⇒ 轮前重建 extension.cjs（11-13 旧构建不含新面——真机点验的隐性前置）；sys.listTools 全册 80、
  **mcp 面 62**（含两颗新面）✓；拒单支 BAD_ARGS×3 ✓；首跑吃**工作区信任闸** BAD_REQUEST
  受限模式（fail-closed 正确——顺带真机点验这颗闸）⇒ `--disable-workspace-trust` 重启后
  沙盒轮 4/4（落-盘上验-读回-graph.read）——重跑 **12/12**。
- **善后**：两壳退出（tauri dev 树 cmd→cargo×2→app 30328 与 vv-studio 10 进程分别杀净，
  vv-mcp 管清零）；`%TEMP%` r495-witness-* 7 目录＋r496-witness-ext 1 目录＋deveco 探针件
  11 件全清。

## 9. 后续

- 无挂账（A1 仿真族另立案在册；A4/A6/A7/A8 排期另裁——33 号档 §5）。
