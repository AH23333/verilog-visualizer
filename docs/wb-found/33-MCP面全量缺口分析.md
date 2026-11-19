# 33 · MCP 面全量缺口分析：两壳两册差集与统一刀施工面

> **⚠ 勘误（2026-11-16 追记，读本文先看这条）**：§1「7 颗不对称」**不成立**——那是拿扩展
> **注册表**（静态源码抽取，漏了 `registerRpcTools` 运行期注册的 host.* 全族）对比桌面
> DESKTOP_TOOLS，比错了集合。真相：**两壳共吃同一份契约正本**（`extension/api/
> vv-api.defaults.json`，桌面 `gates.rs:21` `include_str!` 同一份），mcp 投影**逐颗一致
> ＝各 60 颗且完全相同**（含 host.copyToSandbox/setDocBindings/saveExportFile/
> importLegacyData 两壳都在册；contractReturns.test.ts L183-188 扩展翼写面真打格佐证）。
> 「扩展 AI 够不着 copyToSandbox」的说法同批作废。机械核对（r496-setdiff 脚本）：DESKTOP_TOOLS
> 60 颗 vs 契约 mcp 投影 60 颗，双向差集皆空＝**逐颗一致**。真实剩项收窄为：
> ① fs.copyPath/fs.revealInOS/compile.auditBindings 三颗契约定 `surfaces:["ui"]`
> （两壳一致地不在 MCP 面）——升不升 mcp 是真裁决（见 §4 修订）；
> ② §2 的 A 表缺口（A1 仿真族等）不受勘误影响，仍然成立。
> §4 原施工面（扩展+4/桌面+3）作废——那 7 颗里 4 颗本来就在、3 颗是「ui 面工具升 mcp」
> 的另一件事。原文保留在下方作为误判路径留痕（⛔ 静默改史）。

> 2026-11-16 · 用户裁决「MCP 功能需覆盖用户全可执行动作＋额外分析工具；扩展壳同样需要
> 相同的 MCP 功能」后的全量差集分析（纯分析档，零产品改动）。起因：r495b 探针设计时
> 发现「复制到沙盒」桌面 AI 可达（`host.copyToSandbox`）、扩展 AI 不可达——两壳 MCP
> 面不同册，双倍测试负担实锤。

---

## 0. 一句话

两壳 MCP 各 60 颗、交集 57、**不对称 7 颗**（桌面独有 host.copyToSandbox/setDocBindings/
saveExportFile/importLegacyData；扩展独有 fs.copyPath/revealInOS/compile.auditBindings）；
沙盒主线三段＝分析面齐、构建面桌面齐/扩展缺桥、**验证面（仿真）两壳皆零**；统一刀施工面
已拆：**两侧底层实体全部在场**，差的只是注册表/契约/夹具三层——小刀可收。

## 1. 两册现读（注册表现读，非文档转抄）

| 壳 | 颗数 | 独有（对方查无） |
|---|---|---|
| 桌面（`mcpserver.rs` DESKTOP_TOOLS） | 60 | `host.copyToSandbox`（编译图落沙盒）、`host.setDocBindings`、`host.saveExportFile`、`host.importLegacyData` |
| 扩展（`toolRegistry`＋契约 mcp 面） | 60 | `fs.copyPath`、`fs.revealInOS`、`compile.auditBindings` |
| 交集 | 57 | 其余全对称（fs 12／bindings 6／circuits 3／compile 4／graph 10／res 6／sys 10／user 5／project 1／host.getConfig） |

> 06 号档 §3.5「res.searchProject 桌面缺」已修（现读 DESKTOP_TOOLS 在册）；A5 三颗
> 「被裁出 mcp」已修（扩展侧补齐）。旧差集表以本表现读为准。

## 2. 用户动作 ⊆ MCP · 共缺口现读复核（06 号 A 表更新版）

| 缺口 | 两壳现状 | 分量 |
|---|---|---|
| **A1 仿真控制全套**（暂停/单步/复位/速度/波形/输入面板） | **皆零**——无任何 sim/wave 工具 | **最重**：AI 建完电路没手可跑、没波形可读，沙盒闭环缺验证段（用户已裁：另立案） |
| A3 画布图编辑（增删 cell/连线/撤销重做） | **已补**（R507）：circuits.editGraph/circuits.undoEdit 两壳升 mcp 面（file-write、requiresApproval true＝每枪 HITL 卡，审批事实形第 13/14 颗）；整图手术批＝六刀式 ops 依序落盘（addCell/removeCell/renameCell/setCellProps/addWire/removeWire），写前整批打包 .vv/undo-edit 台账（包序 begin→write_bundle→write_text_at＝半路炸不留半份）；撤销面＝单槽台账消费（新枪顶旧枪、消费即清、再撤＝NOT_FOUND〔stale 判据＝包不在〕），盖回走 writeWithSnapshotFs＝快照网可回退；两翼同一颗本体 circuitsEdit.ts（34 案成对夹具）；patchCell 属性级照旧；顺刀收 zcode-found 15 号档 R16/R20 两颗 | ✅ 收口（余＝人面重做键，低） |
| A4 导航跳转（openDoc/openModuleAt/jumpToSource） | **已补**（R504）：openDoc/jumpToSource 两壳升 `rpc+mcp`（read/none 零副作用免审批；openDoc 校验/效应半拆颗同吃、jumpToSource 补 stat 预检两壳对齐）；listDocs 本就在册；openModuleAt 仍缺（rpc only，低余项） | 低（余＝openModuleAt） |
| A6 设置写入（~22 可改键） | **已补**（R505）：host.setConfig 两壳升 mcp 面（config-write，requiresApproval true＝每枪 HITL 卡，事实形＝改哪颗键成什么值；与 host.updateConfig 同一颗写路径本体——updateConfig 留人面 rpc 免卡，agent 侧单开 setConfig ⛔ 直接翻面〔人被自己的设置页拦〕）；写面名册逐颗验（名册外 NOT_FOUND／类型/名单/上下限不合 VALUE_REJECTED／key 空串 BAD_ARGS），写靶＝工程 .vscode/settings.json | ✅ 收口 |
| A7 快照/回滚（CheckpointDock/SnapshotDialog） | **已补齐**：listSnapshots/restoreSnapshot 两壳上 mcp 面（R503，restore 每枪过审批卡）；CheckpointDock **已在盘**（`177aaeb`，2026-11-05 Agent 地基线批②第二块——「UI 仍缺」系 R503 时的误判，R504 勘误） | ✅ 收口 |
| A8 initProject | **已补**（R506）：host.initProject 升 mcp 面两壳同臂（file-write、零参、免审批〔fs.createFile 先例：建协议自己的两颗常量、已存在一颗不覆即 kept，无覆盖面〕）——幂等建 .vv 骨架两件（工程档案协议模板＋.gitignore 规则表，手编内容神圣），回 {created,kept} 两列根相对名；桌面 `TauriHost::write_tool` 直调 `init_project_at`（提 pub(crate)）／扩展 registerRpcTools 尾部 registerTool（动态 import vvProject，回包 uri.path 归一根相对名＝两翼同形）；语义主人不变＝vvProject.ts 命令 verilogViz.initProject，home 脸照旧 | ✅ 收口 |
| A9 IDE chrome | 无（通用外壳，不计产品判据） | — |

## 3. 沙盒主线三段（用户重点：「AI 在沙盒模式中分析构建」）

1. **分析面：齐**——graph 10（read/drc/loops/cdc/timingShape/cone/paths/impact/expr/
   hierarchy 全只收 .djs）＋bindings 6＋circuits 3＋res.listSandbox，两壳对称。
2. **构建面：桌面齐、扩展缺桥**——桌面链＝.v → compile → `host.copyToSandbox`（主电路＋
   子部件逐颗 .djs＋目录绑定表）→ patchCell 迭代；扩展壳 AI 只能手写 .djs JSON
   （copyToSandbox 在扩展只是 dispatch RPC，未上 MCP 面）。
3. **验证面：两壳皆零**——见 A1。

> r495b 的 8/8 AI E2E 跑在桌面壳——AI 当时**有** copyToSandbox 可用（60 颗在册），
> 探针没派该任务；旧答「AI 够不着 copyToSandbox」对扩展壳成立、对桌面壳不成立（勘误留痕）。
> （⚠ 本段再被头部勘误推翻一半：「对扩展壳成立」**也错了**——扩展壳 MCP 册同样含
> copyToSandbox，两壳同册 60 颗。留原文作误判路径留痕。）

## 4. 统一刀施工面（用户裁决「扩展壳同样需要相同的 MCP 功能」）

> **⚠ 本节已被头部勘误部分作废**——「扩展+4」的四颗本来就在两壳 MCP 册上；「桌面+3」
> 是另一件事（ui 面工具升 mcp）。修订后的真实裁决项：
>
> **fs.copyPath／fs.revealInOS／compile.auditBindings 三颗升 mcp？**（用户 2026-11-16 裁：
> **全升**，两壳各 60→63；升面前二次复核修正了施工面——真实施工面见下方二次勘误）
> - 契约现读：三颗 `surfaces:["ui"]`（`ref` 指向 VS Code 命令面）——两壳**一致地**不在
>   MCP 面，这不是分叉、是当时的定面裁决（06 号档 A5 曾建议放开）。
> - 价值判读：`compile.auditBindings`（L6 只读审计）有真分析价值；`fs.copyPath`（剪贴板）
>   与 `fs.revealInOS`（开资源管理器）对 agent 价值边际——06 号档定性「handler 已全」。
> - **⚠ 二次勘误（升面前复核）**：初版「桌面实体全在（copy_path_at/reveal_path_at/
>   collectInstanceHits）」**只对了 1/3**。真实施工面逐颗：
>   ① `fs.revealInOS`＝干净孪生——桌面 `reveal_path_at`（protocol.rs:2108，RPC
>      "revealPath":9249，前端 bridgeRevealPath 在用）；实参名要对齐（扩展 uri ↔ 桌面 path）。
>   ② `fs.copyPath`＝桌面宿主侧**无剪贴板写实体**——全仓仅 `clipboard_read_text`
>      （protocol.rs:7082，只读）；桌面「复制路径」用户动作长在前端 webview
>      （ExplorerOps.tsx:76 `navigator.clipboard`），宿主不背书。升面＝新写 Rust
>      SetClipboardData（windows_sys 先例在：clipboard_read_text 同族）。
>      ⚠ 又：`copy_path_at`（protocol.rs:8596，RPC "copyPath":9313）是 from/to/overwrite
>      的**文件拷贝**，与扩展 fs.copyPath（路径进剪贴板）**同名不同义**——跨壳名字碰撞
>      隐患，本档留痕（升面时 fs.copyPath 的 mcp 语义钉死＝剪贴板，⛔ 误接文件拷贝臂）。
>   ③ `compile.auditBindings`＝与 `bindings.audit` **同核重复**——扩展两颗 handler 都是
>      collectInstanceHitsFull（toolsDomain.ts:316/:1197，同 doc 实参，回包只差 doc/count
>      回显）；桌面同核已以 bindings.audit 上桌（bindings_audit_json，mcpserver.rs:3022）。
>      audit 能力两壳 MCP 面**已有零缺口**；再升 compile.auditBindings＝同册双 id。
> - 施工面（若升）：扩展＝契约 surfaces 三行＋桥自动供；桌面＝DESKTOP_TOOLS 条目＋分发臂
>   ＋契约同步。升则两壳各 63、mcpBridge 基线 60→63 重数。
>
> 其余原文（两侧底层实体清单）仍然有效，留作升面时的施工索引：

**关键实证：两侧底层实体全部在场**——统一刀是注册表/契约/夹具三层的活，不是写实现：

### 4.1 扩展 +4（host.* 四颗上 MCP 面）

| 工具 | 扩展现有实体 | 缺 |
|---|---|---|
| host.copyToSandbox | dispatch.ts:414（画布→沙盒批量落 .djs＋子部件递归＋celltype 绑定——与桌面语义同源：args 同形 `files:[{name,content}]`、partial_write 同句、目录表同 ensure） | registerTool＋契约 surfaces+mcp＋i18n＋夹具＋审批配对（file-write 档）＋apiDoc regen |
| host.setDocBindings | dispatch.ts:563 | 同上（config-write 档） |
| host.saveExportFile | dispatch.ts:338 | 同上（file-write 档） |
| host.importLegacyData | dispatch.ts:468 | 同上（file-write 档） |

施工形态：dispatch 臂从 switch 内联抽成可复用函数（或 executeTool 内部走同一臂），
toolsDomain.ts registerTool 四颗——**⛔ 第二份实现**，两壳 args/回包/拒单句逐字对齐
（桌面 protocol.rs:2287/2334/2819/2012 为对拍基准）。

### 4.2 桌面 +3（补全对称）

> ⚠ 本表三行实体映射**已被 §4 修订的二次勘误推翻两行**（copy_path_at 是文件拷贝非剪贴板
> 孪生；collectInstanceHits 内核早已以 bindings.audit 上桌）。留原表作误判路径留痕，
> ⛔ 按本表施工。

| 工具 | 桌面现有实体 | 缺 |
|---|---|---|
| fs.copyPath | protocol.rs:8596 `copy_path_at`（RPC 臂在用） | DESKTOP_TOOLS 三行＋分发臂＋契约 |
| fs.revealInOS | protocol.rs `reveal_path_at`（fs.revealInOS 的孪生，:2087 注） | 同上 |
| compile.auditBindings | `collectInstanceHits` 内核在（completeBindings 在用，mcpserver.rs:2598 注 hits 回喂兼容） | 同上＋薄包装 |

### 4.3 颗数闸联动（预算）

- 扩展 60→64、桌面 60→63；**对称终态＝两壳各 64**（交集 64）。
- mcpBridge.test.ts:1516 基线 60 重数；gates／注册表／写面／审批档随刀棘轮；
  差分翼基线重录（写面四颗各一张 HITL 卡）。

## 5. 另立案（不混统一刀）

- **A1 仿真工具族**（sim 暂停/单步/复位＋波形读＋输入面）——大刀，用户已裁另立案。
- A4 导航跳转／A6 设置写／A7 快照回滚——次级，排期另裁。
- r495c 复杂场景探针（修订版含 copyToSandbox 沙盒轮）——等统一刀落地后跑，一次验两壳。

## 6. 本轮零产品改动

纯分析档；探针与施工刀均未动（等用户令）。

## 7. R496 落地收口（2026-11-16 施工毕，本档升级为已施工档）

**终裁与施工**（详见 `43-R496fs拷贝路径与系统亮颗升mcp面.md`）：

- 用户终裁＝**升 2 颗**：`fs.copyPath`／`fs.revealInOS` 两壳各 60→**62**。
  `compile.auditBindings` **不升**——§4 二次勘误定谳「与 bindings.audit 同核重复」（升＝同册双 id），
  本档 §4 修订段里「全升 60→63」的引文随终裁作废（留痕不删）。
- 语义钉死（跨壳名字碰撞的处置兑现）：`fs.copyPath` mcp 语义＝**绝对路径（正斜杠形）进系统剪贴板**
  （⛔ 误接 `copy_path_at` 文件拷贝臂——§4 二次勘误②的预警在施工中兑现为拒单注释）；
  `fs.revealInOS`＝explorer 亮颗，回包 `{ok:true}` 剥 path 回显。
- 桌面新增实体：`protocol.rs` `clipboard_write_text`（windows_sys SetClipboardData 全家——
  GlobalFree 住 `Win32::Foundation`、SetClipboardData 返 HANDLE `.is_null()`，windows-sys 0.61.2
  实读修正两处）＋`reveal_in_os_mcp`（预检在场：空白 BAD_ARGS／查无 NOT_FOUND，不摸 fx）；
  生产 `open_path` 闭包改调抽取体 `open_path_in_explorer`（零行为变化）。
- 顺带三勘误（全是被这次升面照出来的老账）：
  ① `extensionHost.test.ts` 闸②「surfacesGlobal.mcp=false」格**从没测到总开关半边**——
  载体 fs.copyPath 是 ui-only，红得住全靠工具面半边（默认账 `surfacesGlobal.mcp` 早放开＝true）；
  升面后空转当场现形＝补 `.vv/api.json` 种子真测总闸，工具面半边的证人＝语料
  `surface.compile.auditBindings` 案。
  ② `selfClaims.json` 两锚 60→62（mcpserver.test.rs `tools.len()`／differentialRig `mcp 面 62 颗逐颗有案`）。
  ③ `unregistered_tool_asks_the_contract_before_answering` ①臂换靶——原载体 fs.copyPath
  桌面在册后 BAD_ARGS 先响，改用 compile.auditBindings（ui-only 现役证人）。
- 数钉与基线：mcpserver.test.rs :1010/:4300 62、:3378 读面 33→**35**（write 27 不变）；
  mcpBridge.test.ts:1576 62；差分语料 118 案（终态：+2 blankuri 案、销 `surface.fs.*` 两支旧拒单探针
  ——升面后放行＝探针失效，SURFACE_DENIED 形状仍留 `surface.compile.auditBindings` 一颗证人）；
  两翼基线重录（ext 118 行／desktop 118 行）；
  `docs/API_REFERENCE.md` 由 api:doc 重生成（漂移一次红＝设计内）。
- 验收：vitest **2779/2779**＋cargo **427 passed/1 ignored**＋tsc 0（vitest 与 cargo 串行跑）。
- A 表现读更新：A5「三颗被裁出 mcp」族只剩 `compile.auditBindings` 一颗 ui-only
  （同核重复的**裁决性**独有，非缺口）；A1/A4/A6/A7/A8 缺口不受本刀影响，维持另立案/排期。
