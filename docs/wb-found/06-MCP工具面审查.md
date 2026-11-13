# 06 · MCP 工具面审查：齐全性 / 正确性 / 稳定性 / 测试覆盖

> 用户判据原话：「**要做到在用户可交互的所有功能基础上加上额外分析的功能**，功能是否正常且正确」。
> 核查时间：2026-11-13 18:18–18:30（GMT+8）· 分支 `agent` · HEAD `12db950`
> 方式：三路只读代码调研 + 关键结论亲自复核（盘上现读）。**未修改任何 MCP 源码**。
> 证据分级：**【现读】** 盘上代码实证 ｜ **【文档自述】** 仓库账本说法，不可当事实 ｜ **【推断】** 由代码形状推导、未真机复验。

---

## 0. 结论速览（先给判据的直接回答）

| 用户判据 | 判定 | 一句话 |
|---|---|---|
| 「在用户可交互的**所有功能**基础上」 | ❌ **未达标** | MCP 覆盖了「文件/绑定/编译」这类**命令式操作**，但**仿真控制、画布图编辑、导出内容生成、导航跳转、设置写入、快照回滚、示例/初始化**整片 UI 交互无 MCP 对应（估算覆盖率 ~50%） |
| 「**加上额外分析的功能**」 | ✅ **达标，且质量高** | `graph.*` 9 颗（组合环/CDC/DRC/时序形状/影响面/两点路径…）+ `compile.closure`、`bindings.explain`、`project.doctor`、`res.parseFile`、`user.*` 自建工具——是真新增分析维度，不是 UI 操作换皮 |
| 「功能是否**正常**」 | 🟡 基本能跑，有残余稳定性风险 | 传输三侧对断连/半行/超长行都有回话路径，审批 fail-closed、审计每枪留行；但 `agent.rs` 子进程有串行读死锁 + 夭折硬报 `exitCode:0`、桌面每连接起线程无并发帽 |
| 「功能是否**正确**」 | ❌ **有 5 个确证 bug** | 最严重两颗：**扩展壳写面无 junction/symlink 逃逸闸**（安全边界）、**桌面 `compile.compileAndShow` 只发 open 不编译**（功能假象） |
| 「测试有没有真的测到」 | ❌ **常规门禁没有端到端真链** | 5547 行 Rust 测试主体是 `handle_line`+FakeHost 纯函数与源码文本钉；真端到端只在 `tests/redteam/` 手动台架，不进门禁 |

> **与仓库自述的落差**：`docs/MCP_REVERSE_SELFCHECK_LEDGER_2026-11-07.md` 表头写「深读全收」，指的是**每颗工具的闸/回包/形状被逐维验过**，**不是**「MCP 覆盖了 UI 所有功能」。`docs/KNOWN_ISSUES_2026-11-08.md` 声称「双壳四颗均已落地」「插件侧同判据」，本次现读**两处总括表述不成立**（见 §2.4）。这与 `01` 文档的治理主线一致：验收测的是内部账本，不是用户/Agent 能用上的完整能力。

---

## 1. 口径：什么算「对 AI 暴露的工具」

`mcp/mcp-server.cjs` 是唯一 stdio 桥，`tools/list` **不吃手写名单**，而是现读下游 `sys.listTools` 再按 `surfaces∋mcp` 过滤【现读】：

```js
// mcp/mcp-server.cjs:174-186（亲自复核）
const r = await callPipe('sys.listTools', {});
...
toolCache = tools.filter((t) => (t.surfaces || []).includes('mcp'))
  .map((t) => ({ name: t.id, ... inputSchema: t.schema ... }));
```

两壳各一套注册表：
- **桌面壳（主发货）**：`src-tauri/src/mcpserver.rs:590` 起 `static DESKTOP_TOOLS` = **54 颗**；`shared/apiRequired.json` 的 `"mcp"` 段 54 键双向对账；`execute_tool` 的 match（`mcpserver.rs:4003-4051`）每颗都有实现臂，不是空名册。
- **扩展壳**：`extension/api/vv-api.defaults.json` 定义 surfaces，只读解析 **56 颗** `surfaces∋mcp`（多 `fs.appendTextFile`、`res.searchProject`）。

> 桥侧 `tools/list` 是**动态**的：宿主名册改了，AI 看到的工具就变。因此「齐全性」＝宿主名册的齐全性，不是桥的清单。

### 工具全集（按域）

| 域 | 颗数 | 职责 |
|---|---|---|
| `sys.*` | 8 | listTools / describeTool / ping / getStatus / ctxSnapshot / readAudit / selfCheck / exec |
| `fs.*` | 9 | 写/改名/移动/删/复制文件与夹/建文件/建夹/导入 |
| `bindings.*` | 6 | get / set / audit / complete / materialize / explain |
| `compile.*` | 4 | hierarchy / closure / compileAndShow / completeBindings |
| `circuits.*` | 2 | list / toggle |
| `res.*` | 5 | listProject / listSandbox / readProjectFile / readBindingTables / parseFile |
| `graph.*` | 9 | read / cone / loops / paths / drc / hierarchy / impact / timingShape / cdc |
| `host.*` | 5 | copyToSandbox / setDocBindings / saveExportFile / importLegacyData / getConfig |
| `user.*` | 5 | installTool / runTool / listTools / rollbackTool / uninstallTool |
| 诊断 | 1 | `project.doctor` |

---

## 2. 齐全性：UI 能力 ⊆ MCP 工具？

### 2.1 表 A · UI 有而 MCP 无（用户最关心的缺口）

| # | 缺口 | UI 证据【现读】 | MCP 现状【现读】 |
|---|---|---|---|
| A1 | **仿真控制全套**：暂停/续跑、单步、复位、速度、波形、输入面板 | `src/canvas/CanvasToolbar.tsx:93-163`、`src/components/SandboxToolbar.tsx:63-123`、`src/app/commands/definitions.ts:281-287` | 54/56 颗里**无任何** `sim*`/`wave*`/`inputs*` 工具 |
| A2 | **导出内容生成**：SVG / 电路 JSON / 综合网表 | `CanvasToolbar.tsx:194-197`、`definitions.ts:294-306` | 只有 `host.saveExportFile`＝**落盘字节**，没有「生成内容」的工具 |
| A3 | **画布图编辑**：cell 增删改/连线、撤销重做、旋转、自定义门、表达式生成、部件绑定对话框 | `SandboxToolbar.tsx:124-152`、`ExprGenDialog.tsx`/`RebindDialog.tsx` 等 | 无任何图编辑工具；`graph.*` **全是只读分析** |
| A4 | **打开/跳转/导航**：openDoc、openFile、openModuleAt、openBindingConfig、jumpToSource | `extension/package.json:221-269` | `host.openDoc`/`host.newDoc`/`host.jumpToSource` 均为 `rpc` 面，**不对 mcp 暴露** |
| A5 | **3 颗被裁出 mcp 的 UI 工具**：复制路径、磁盘显示、审计未录入实例 | `extension/package.json:301-311`；`vv-api.defaults.json:230,241,130` | `surfaces` 不含 mcp；桌面注册表查无 `fs.copyPath`/`fs.revealInOS` |
| A6 | **设置写入**（约 22 项可改键） | `src/canvas/SettingsPanel.tsx:27` per-key `updateConfig`；`shared/hostConfig.ts:53-79` | MCP 只有 `host.getConfig`（读）；`host.updateConfig` 契约 `surfaces=["rpc"]` |
| A7 | **快照回滚** | `SnapshotDialog.tsx` / `SnapshotEntry.tsx` | `host.listSnapshots`/`restoreSnapshot` = `rpc` only |
| A8 | **示例/初始化/刷新** | `extension/package.json:205,210,319` | 无对应 MCP 工具 |
| A9 | IDE workbench 外壳（窗口/分屏/主题/字体） | `definitions.ts:129-630` | 无。**不计入产品判据**（通用 IDE chrome） |

### 2.2 表 B · MCP 有而 UI 无 = 是否真「额外分析」

| 类别 | 工具 | 判定 |
|---|---|---|
| **真·额外分析（成立）** | `graph.read/cone/loops/paths/drc/hierarchy/impact/timingShape/cdc`（9） | 组合环检测、CDC 候选、DRC 七规则、时序形状、影响面、两点路径、结构化网表——UI 无任何按钮，是新增分析维度。实现臂 `mcpserver.rs:4018-4027`，内核在 `shared/graphAnalysis.ts` 等 |
| **真·额外分析（成立）** | `compile.closure`、`bindings.explain`、`bindings.audit`、`project.doctor`、`res.parseFile`、`res.searchProject`(仅扩展)、`user.*` | 依赖闭包、解析轨迹、完整性、工程体检、解析器输出、自建可扩展分析 |
| **只是同一操作的另一入口，不算分析** | `host.copyToSandbox`/`saveExportFile`/`setDocBindings`/`importLegacyData`/`getConfig` | 把 UI 写面搬给 agent（`mcpserver.rs:4044` 写面 arm） |
| **元/运维自省，不算用户功能分析** | `sys.*` 8 颗 | 工具发现、闸预演、活体、状态、审计账、自检、逃生舱 |

### 2.3 齐全性结论

- **数据/文件/绑定/编译的「命令式操作」覆盖率：高**（fs 9 + bindings 6 + compile 4 + circuits 2 ≈ 21 颗，几乎一一对应树右键命令）。
- **额外分析这一半：达标且优秀**（`graph.*` 9 颗质量高）。
- **用户可交互功能这一半：中偏低（~50%）**——偏科明显：力气全投在「分析 + 闸/审计/两壳对等」，**没把 UI 交互面整体搬到 MCP**。
- **最该补的 5 个缺口**：① 仿真控制与波形/输入读取（A1）；② 导航/跳转（A4，现成 `host.*` 只差 surfaces 放开）；③ 放开 3 颗被裁出 mcp 的工具（A5，handler 已全）；④ 设置写入 mcp 版 `updateConfig`（A6）；⑤ 导出内容生成 + 图编辑 + 快照回滚（A2/A3/A7）。

---

## 3. 正确性：5 个确证 bug（均已亲自复核）

### 3.1 【安全·最严重】扩展壳写面无 junction/symlink 逃逸闸

- 桌面 `src-tauri/src/protocol.rs:6486-6529` `refuse_link_escape` 挂在 6 处（`:6557/6685/6702/7400/7752/7754`），父链 `symlink_metadata → canonicalize → 比根前缀`。
- `extension/src/toolsFs.ts` 全文检索 `realpath|symlink|junction|refuse_link|lstat` → **零命中**【亲自复核】；`fs.writeTextFile`（`:346-350`）走 `argUri+rootRel+writeSourceText`，`assertSourceWriteTarget`（`:384-407`）只有词法三查 + 跳目录 + 黑名单，落笔 `writeWithSnapshotFs` 会跟随 junction 写出根外。
- `toolRegistry.ts:522-532` 的 `argUriScopeOf` 只管「目标已在盘」半步，且注释仍自称「与桌面同半步」＝过时。
- **`docs/KNOWN_ISSUES_2026-11-08.md` 一-3 声称「VS Code 插件侧同判据 e20e409」⇒ 不成立。**

### 3.2 【功能假象】`compile.compileAndShow` 桌面不编译、错误不上桌

```rust
// src-tauri/src/mcpserver.rs:2150-2159（亲自复核）
let rel = crate::protocol::api_rel(raw.as_str().unwrap_or(""))?;
let _ = root;   // 效应不碰盘（画布自取源编译）
open(&rel);     // 只 emit ideOpen push
Ok((json!({ "via": "path" }), false))
```
扩展壳 `extension/src/toolsDomain.ts:1078` 是 `await compileRunner(ctx, uri)` **真跑编译**【亲自复核】。
两壳回包都只有 `{via:'path'}`，**编译结果/错误都不上桌**（agent 拿不到结构化诊断）。
→ 对「功能是否正常」的直接回答：**桌面 MCP 面这颗工具名不副实**。

### 3.3 【语义分叉】`createFile` 同名冲突三面不一致

- MCP 面 `mcpserver.rs:2009` 用 `protocol::unique_name` **静默改名 `(n)` 成功**；
- RPC 面 `protocol.rs:6674-6678` **已存在永远拒**；`rename_path_at`/`copy_path_at` 也拒。
- 文档只登记了「createFile 缺失父目录」分叉，**同名冲突这颗未登记**。

### 3.4 【语义分叉】`createFile` 隐式建父目录，桌面内部即不一致

- MCP 面 `mcpserver.rs:2005` 对含 `/` 的 name `create_dir_all` 补父；
- RPC 面 `protocol.rs:6680-6683` 明写「⛔ 隐式建夹」并 `NOT_FOUND` 拒。
- `KNOWN_ISSUES` §四-4 自认「待双壳同批拍板」＝**未收敛**。

### 3.5 【能力缺口·在案】`res.searchProject` 桌面 MCP 未实现

`mcpserver.rs:967` 注释自认「桌面 mcp 面独缺」；`src-tauri/src/search.rs` 有完整 Rust 实现但**只供 RPC/UI**，未挂 `DESKTOP_TOOLS`。扩展壳 `toolsDomain.ts:1368-1760` 完整。
→ 桌面 agent 无全工程文本搜索入口（在案豁免，但能力确实缺）。另 `projectSymbols` 全仓只在 `src/app/` 与 docs，非 MCP 工具。

### 3.6 【稳定性·吞错误】`agent.rs` 子进程夭折硬报 `exitCode: 0`

```rust
// src-tauri/src/agent.rs:770-776（亲自复核）
let _ = child.wait();
if !done {
    app2.emit("vvh-message", json!({ ..., "type": "done", "exitCode": 0 }));
}
```
子进程非正常退出、没发 `done` 时，close 兜底把**失败报成成功**。同族隐患：`agent.rs:730-769` 同步串行读 `stdout → stderr → wait`，而 `mcpserver.rs:4875` 自己写明「两条读线程先抽干管道再收 status＝防大输出把 wait 挂成死锁」——`agent.rs` 这条线没有该保护【推断：大输出可形成经典管道死锁】。

### 3.7 `KNOWN_ISSUES` 七条「已修复」逐条现读复核

| 条目 | 判定 | 证据 |
|---|---|---|
| 尾部空格/点 `ec2ee41` | ✅ 真修（两壳） | `protocol.rs:806-809`、`projectStore.ts:90-96` 同判据 |
| selfCheck lost 维 | ✅ 真修 | `mcpserver.rs:4261-4271` `lost>0 ⇒ attention`（文档旧行号 L4011 已漂） |
| describeTool 召回窗 200 | ✅ 真修 | `mcpserver.rs:4096` `AUDIT_LIMIT_CAP=200`、`:4157`、`:4317` 三处同源 |
| createFolder 段级 trim | ✅ 真修（但是单颗语义例外） | `protocol.rs:7295-7301`；与「拒尾空格」相反，§四-4 在案 |
| 审批卡长命令/批量截断 | 🟡 产源真修、显示层待验 | `shared/approvalFacts.ts:101,110-112` 全量；`approvalClient.ts` 折展接线本轮未验 |
| fs.import 跳目录闸 | 🟡 真修带可疑 | `mcpserver.rs:2085-2089`、`toolsFs.ts:226-227`；**只查 `destDir` 本身，未查 `destDir/basename` 拼接后的完整落点**；`dscope.outside` 时整闸跳过 |
| junction 逃逸 `d18d152` | ❌ **部分** | 桌面真修、**扩展壳未见**（§3.1）；文档「插件侧同判据」不成立 |

> 文档「四颗均已落地」「插件侧同判据」两处总括表述，经现读**不成立**。

### 3.8 双壳真分叉汇总

| 颗 | 桌面 | 扩展壳 | 在案? |
|---|---|---|---|
| junction 写面父链 | `refuse_link_escape` + `arg_uri_scope` | 词法层，无真路径检测 | ❌ 未在案（文档反向声称已修） |
| `compile.compileAndShow` | 只 open 不编译 | 真跑 compileRunner | ❌ 未登记 |
| createFile 同名冲突 | MCP 改名 / RPC 拒 | 跟随 unique_name | ❌ 未登记 |
| createFile 隐式建父 | MCP 补 / RPC 拒 | 补 | 🟡 文档自认待拍板 |
| bindings 并发写 | `table_write_guard` 锁 | 读-改-整写无锁 | 🟡 `KNOWN_ISSUES` 二-8 未修 |
| `res.searchProject` | 未实现 | 完整 | 🟡 在案豁免 |
| 桌面永久删 / 扩展回收站 | 永久 | 回收站 | ✅ 在案形差 |
| createFolder 名字消毒 | trim | trim | ✅ 在案形差 |

---

## 4. 协议与运行时稳定性【现读为主】

**协议链**：AI 客户端 → stdio JSON-RPC 2.0（`mcp/mcp-server.cjs:222-224, 262-347`）→ 命名管道（请求 `{id,tool,args}`，回包 `{id,ok,result|code,message,traceId}`，`extension/src/mcpBridge.ts:26-28`）→ 宿主 `handle_line_inner`/`handleMcpLine` → `executeTool` → 回包折成 MCP `content`（`mcp-server.cjs:339-343`）。错误码覆盖 `-32700/-32600/-32602/-32601/-32603` + 下游 `isError:true`。

**三道闸**：`VV_MCP=off` / 契约 `surfacesGlobal.mcp=false` / 未选工程 —— 扩展侧 `mcpBridge.ts:202-207`、桌面 `mcpserver.rs:4388-4397` + `main.rs:764-768`。关闸＝零监听面。

**nonce 管名**：`mcpserver.rs:165-172` 用 `BCryptGenRandom` 加每进程 nonce，合法来路只有宿主起 agent 时 `--pipe` 显式传（`agent.rs:496-505`）。`GetNamedPipeClientProcessId` 由 OS 现读写进审批卡（`mcpserver.rs:4762-4766`）。
⚠ **【推断】** pid 只用于展示与审计 note，**代码里没有「pid 不在白名单则拒连」分支**；真正防未授权靠 nonce 不可推导 + 命名管道默认 ACL。同用户进程若拿到门牌仍可连。

**审批 fail-closed** ✅：`approval.rs:107-108` 只有 `"allow"` 放行，超时/断流/未知 choice 全 deny；`mcpserver.rs:3978-3986` 没点头直接 return 不落 dispatch。
**审计每枪留行** ✅：BAD_REQUEST / SURFACE_DENIED / NOT_GRANTED / BAD_ARGS / NOT_APPROVED / 成功 / 失败各分支 return 前都 `audit::log`（`mcpserver.rs:3870-4082`）；`sys.exec` 专门「先落账后执行」（`:3988-3999`）；丢账有 `lost` 计数并被 `selfCheck` 上屏。R451 两颗 audit 竞态高危（H1 链尾前扫 / H2 封档锁外竞速）经 R452 `3ab0d0c` 修复，现读 `audit.rs:179-194, 378-394, 454` 在位。
**残余**：`audit.rs:99-101` 自承「过去日期＋全 unsigned 伪造档仍混得进 legacy」；`:81-82` 自承「追加锁协议单边——扩展壳不认这颗锁，两壳共写未焊死」。

**稳定性残余三处**：① `agent.rs` 串行读死锁 + 夭折硬报 `exitCode:0`（§3.6）；② 桌面 `serve_one_pipe` 每连接 `std::thread::spawn` 且**无全局并发帽**（`mcpserver.rs:4744-4749`）【推断：恶意多连可无界涨线程/内存】；③ 换根退役靠 probe 戳醒 `ConnectNamedPipe`，代码自认「戳早了那环永挂」并加 20×50ms 重试窗（`mcpserver.rs:4417-4431`）。

---

## 5. 测试覆盖：绿的是分段判定，不是真链【现读】

`src-tauri/src/mcpserver.test.rs` 5547 行 / 111 个 `#[test]`：
- `handle_line(...)` 直测 **137 处**，宿主是 `FakeHost`（审批恒摇头、写面全桩化）；
- 源码/跨文件文本钉 **211 处**（`read_to_string|include_str!|contains`）；
- `every_registry_tool_has_a_dispatch_arm` 是**源码钉**，不是逐颗真跑；
- 真管道只到进程内：`real_pipe_roundtrip_one_shot_one_reply`（`:4334`）手编管名、绕过 `serve_conn`/nonce；`ensure_brings_the_bridge_up_for_real`（`:4523`）走完整 `ensure→serve_loop→真管 Client`，但宿主仍是 `FakeHost`。

**四类「闸门绿但真链没跑到」**：

| 类 | 证据 |
|---|---|
| 纯算子不测真 dispatch | 写面臂落 `host.write_tool` 桩，生产是 `TauriHost` |
| 源码正则冒充运行时 | `tests/unit/callerIdentity.test.ts:106-113`「OS pid 现读」实为 `expect(rs).toContain('GetNamedPipeClientProcessId(...)')`；`client_pid/face_of_pid` 零运行时测试 |
| 两壳管名口径没贯通 | `tests/unit/mcpServerPipe.test.ts:26-27,46` spawn 真桥 + **假下游** `net.createServer`，管名用可推导 `pipeNameFor(project)`，**不碰桌面 nonce 管** |
| 三道闸只测纯函数 | `mcpserver.test.rs:4679-4682` 明说「打 claim_bridge 认领面（⛔ 起真管——闸语义层）」；第三闸「未选工程」(`main.rs:766`) 接线无测试 |

**真端到端存在但不进门禁**：`tests/redteam/redteam-harness.cjs:2,21,158` 起真 debug exe + vite + CDP + 命名管道 + 审批卡点选，是唯一全链真跑，但需单独 `cargo build`、属手动台架。

> **判据结论**：常规 `cargo test` + `vitest` 全绿**不能证明**「AI 客户端连到真桌面宿主并跑完一枪」这条链当次通了；能证明的是各段判定与形状自洽、历史病形不回潮。

---

## 6. 建议优先级（供在岗代理排期）

**P0（正确性 / 安全，先修）**
1. 扩展壳 `toolsFs.ts` 补 junction/symlink 真路径逃逸闸（对齐 `protocol.rs:6486-6529`），并更正 `KNOWN_ISSUES` 一-3 的错误「已修」表述。
2. `compile.compileAndShow` 桌面面收敛：要么真编译并回结构化结果/错误，要么在工具描述里明说「只打开画布、编译由前端触发」，别让 agent 以为拿到编译结论。
3. `agent.rs` 子进程：stdout/stderr 改双线程抽干；夭折兜底的 `exitCode` 取 `child.wait()` 的真实 status，别硬编码 0。
4. `fs.import` 跳目录闸改查**拼接后的完整落点**；`refuse_link_escape` 的 `cn[..rn.len()]` 字节切加边界保护（非 ASCII 根路径可能 panic）【推断待验】。

**P1（齐全性，按用户判据补）**
5. 仿真控制（run/pause/step/reset/speed/waveform/inputs）作为 MCP 工具族；
6. 放开 `host.openDoc`/`jumpToSource`/`openModuleAt` 与 `fs.copyPath`/`fs.revealInOS`/`compile.auditBindings` 的 mcp surfaces（handler 都在，成本最低）；
7. `host.updateConfig` 开 mcp 面（对齐 UI 22 项可改设置）；
8. 导出**内容生成**（SVG/网表/JSON）与快照 list/restore。

**P2（收敛与验收）**
9. 收敛 createFile 同名冲突 / 隐式建父 / bindings 并发写的三面语义，并把新分叉登记进名册（当前文档漏登 2 颗）。
10. 补一条**常规门禁内的端到端**：真 stdio 桥 → 真 nonce 管 → 真 `TauriHost` → 一枪读工具 + 一枪写工具（带审批拒绝臂），替代纯 FakeHost 链。
11. 桌面 `serve_one_pipe` 加全局并发帽；换根退役 probe 时序窗加超时兜底。

---

> 快照：审查时 HEAD `12db950`；审查本身只读，三路调研的关键结论已由本人逐条复核
> （§3.1/3.2/3.6、桥动态过滤、拒绝臂覆盖），推断项已标注。
> **19:40 追记：用户令「接手继续修改」后，P0 三颗已动手修，见 §7。**

---

## 7. R456 接手后的修复状态（2026-11-13 19:40）

| P0 项 | 状态 | 落点 |
|---|---|---|
| ① 扩展壳写面无 junction/symlink 逃逸闸 | ✅ **已修** | 新增 `extension/src/linkEscape.ts`（逐级 realpath 查父链，纯算子）；`extension/src/toolsFs.ts::assertSourceWriteTarget` 在词法三查后接 `detectLinkEscape`/`escapeWhy`；新增 `tests/unit/linkEscape.test.ts`（真 junction 夹具，与 `mcpBridge.test.ts` E3 同款），4/4 绿 |
| ② 桌面 `compile.compileAndShow` 只 open 不编译、错误不上桌 | 🟡 **语义诚实化**（真编译不可行） | `src-tauri/src/mcpserver.rs:1276` 的 **description** 改口：明说「只发 ideOpen push、编译由 webview 画布异步执行、`{via:'path'}` ⛔ 不是编译成功、要看诊断走 project.doctor/compile.closure/输出通道」。`returns` 保持契约原值 `via:'path'`（`tauriMirror.test.ts:758` 的桌面注册表回值对账尺逐字钉，改它＝真回归，已踩过并还原）。Yosys 跑在 webview 里，Rust 宿主无法代跑并返回结果，**不假装修好**——这是产品语义裁决，待用户拍板是否换工具形状 |
| ③ `agent.rs` 子进程夭折硬报 `exitCode:0` | ✅ **已修** | `src-tauri/src/agent.rs` 收尾取 `child.wait()` 真 status：成功才补 `done`（带真 `exitCode`），失败改发 `type:'error'` 让 `agentHost.run` reject，并把退出码写进话里；异常退出不再被报成「成功完成」 |

**同时收口在岗代理 R456 半成品**（4 文件：`IdeShell` 切档 key、`openWindowDecision`/`SettingsPanel` 的 `updateConfig` 接线、`editorSettings.test` 随迁）：根 `tsc` 0 错、相关 145/145 绿、全量 2539 通过（7 红经空载复跑 128/128 + 293/293 全绿，属仓库在册的满载争核 flaky）。

### 仍挂账（本轮未动，建议后续）

- **createFile 同名冲突三面不一致**（MCP `unique_name` 静默改名 / RPC 拒 / 扩展跟随改名）——文档未登记，需双壳同批裁决。
- **createFile 隐式建父目录**：桌面 MCP 补父 vs RPC 拒，桌面内部即分叉（KNOWN_ISSUES §四-4 自认待拍板）。
- **`res.searchProject` 桌面 MCP 未实现**（在案豁免；`search.rs` 有完整实现只差挂 `DESKTOP_TOOLS`）。
- **`fs.import` 跳目录闸只查 `destDir`、未查 `destDir/basename` 拼接落点**；`dscope.outside` 时整闸跳过。
- **审计锁协议单边**：扩展壳不认 `append.lock`，两壳共写同一份账未焊死；legacy unsigned 行仍可混入（`audit.rs` 注释自承）。
- **常规门禁无端到端真链**：`tests/redteam/` 手动台架是唯一全链真跑但不进 vitest/cargo 门禁（§5）。
- **齐全性缺口 A1–A8**（仿真控制/图编辑/导出内容/导航/设置写/快照/示例）未补——本轮聚焦正确性与用户报障，齐全性需另开批次。

> 本轮所有改动**未提交**（等用户令按 R456 落账）。
