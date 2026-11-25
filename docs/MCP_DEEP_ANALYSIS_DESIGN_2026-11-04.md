# MCP 深度电路分析 与 AI 自建分析工具 — 设计稿

> 日期：2026-11-04　性质：纯设计稿（零产品代码改动）
> 约束来源：任务书＋追加硬约束（聊天框事件链现状、工程外权限三档口径、双壳启用分发口径），均已现读代码核实，证据见 §1、§2。

---

## 0. 结论先行

1. **图模型存在，且在磁盘上**。`.djs` 文件就是 digitaljs 图 JSON：`{cells:[...]}`，cell 带 `id/type/bits/celltype/net/label/order`＋器件参数全集（`polarity/arst_value/extend/groups/slice/signed/…`），wire 带 `source{id,port}/target{id,port}/netname/bits`，层次靠 `Subcircuit.subcircuitGraph` 递归。**"拿不到图所以深度分析是空话"这个前提不成立**——缺的不是图模型，是两件东西：①**没有任何一颗 MCP 工具把图交出去**（`res.parseFile` 对 .djs 只回 `cells 计数＋IO 名单`）；②**没有图分析内核**（现有图算法只有三处：部件引用环 DFS、live canvas 上的 DRC、yosys JSON 上的位级多驱动，全都够不着 MCP）。
2. **内存里还有一张更深的图没暴露**：编译模式的 `CompileResult.yosysJson`（yosys write_json 原文，位级、带 `port_directions/netnames`），代码注释自己就写着 "cached for future signal-tracing"。它是"位级精度"分析的数据源，但只在编译会话内存里活着，不落盘、不经工具暴露。P0 不依赖它，P2 可选接入。
3. **现有 39 颗 MCP 工具里结构分析≈0%**。最深处是 `compile.hierarchy`（Verilog 源码级实例树）与 `res.parseFile`（.v→模块/端口/实例；.djs→浅摘要）。扇入扇出、路径、组合环、CDC、影响面——**零**。
4. **双壳口径已定（2026-11-04 用户拍板）：Tauri＝内置特权常开插件，VS Code 扩展＝可开关插件（§2）**。现状却是桌面壳 `DESKTOP_TOOLS` 只有 12 颗（5 读＋7 写）、结构族一颗都没有——在内置常开口径下这不是可接受的劈叉，是**必须收敛到 0 的补齐义务**（§2.3 三梯队）；名册"没有实现就不报"的诚实机制原样保留——常开 ≠ 假装有（§2.2）。
5. **方案 C（外部进程自建工具）在当前聊天框上等于不存在**：`agent.rs` 把 claude stream-json 行**原样转发**当 AgentEvent，六型词表之外的 `assistant/result/system` 全落 `default: break` 静默丢；MCP 工具调用不产生任何上屏事件。因此"工具调用可见性"是机制设计的**前置补齐项**（§4.1），不是假设。
6. **推荐路线**：先做 `graph.read`（把图交出去，1–2 人日，agent 立刻能干结构活）→ 再做内置分析族 `graph.*`（锥/路径/环/DRC/影响面，纯函数内核＋薄壳）→ 最后做 `user.*` 自建工具机制（宿主内沙箱为主，方案 A；外部进程只作逃生舱）。声明式通用 DSL（方案 B 全量版）**不建议做**，理由见 §4.2。
7. **明确不建议做**：真 STA（无延迟模型，做了就是撒谎）、全量图同构 flatten 等价判定（NP＋无锚点，误报淹没信任）、仿真级等价性检查、通用图灵完备查询 DSL。

---

## 1. 现状盘点（全部现读，附证据）

### 1.1 数据模型：电路以什么形态存在

| 层 | 形态 | 内容 | 证据 |
|---|---|---|---|
| 磁盘 `.djs` | **digitaljs 图 JSON** | `cells[]`：`id/type/position/attrs/size/bits/net/celltype/label/order`＋器件参数；wire：`isLink/source{id,port}/target{id,port}/netname/vertices/bits` | `src/lib/sandboxSerialize.ts:21-103` |
| 器件语义 | 构造期参数全集 | `polarity, initial, arst_value, srst_value, enable_srst, constant, extend, groups, slice, abits, rdports, wrports, signed, fillx, words, offset, numbase, states, init_state, trans_table, inputs, default_input, bits, mirror` | `src/lib/deviceParams.ts:46-97` |
| 层次 | **递归图** | `Subcircuit` cell 携带 `subcircuitGraph:{cells:[...]}`；编译模式只有 live `graph`，序列化时兜底白名单展开 | `sandboxSerialize.ts:61-72`、`src/lib/subcircuit.ts:27-145` |
| 内存（编译模式） | yosys write_json 原文 | `modules→ports{direction,bits}/cells{type,port_directions,connections}/netnames`，位级、层次化 | `src/lib/verilog.ts:39`（`yosysJson`，注释自承为 signal-tracing 留的） |
| 内存（沙盒） | live jointjs Graph | 与 .djs 同构，仿真引擎（digitaljs）直接跑在这张图上 | `src/lib/subcircuit.ts:130-145` |
| Verilog 源码 | 文本级结构 | `PortInfo{name,direction,width,isSigned}`、`ModuleDefInfo`、`InstanceInfo{name,module,line,connections{port,expr}}` | `shared/verilogParse.ts:118-217` |
| 时钟/复位语义 | **存在** | Dff：`polarity{clock,enable,arst}`、`arst_value/srst_value/enable_srst`；器件词表：`Dff/Mux/Memory/Arith/FSM/Constant/BusSlice/…` | `src/lib/sandboxCatalog.ts:32-89`、`deviceParams.ts` |

**判定**：端口方向/位宽/层次/时钟极性全部可拿。net 抽取＝对 links 做并查集（`shared/djsVerilog.ts:81-117` 已有同款实现可借）。**没有"缺图"问题**。

### 1.2 已有分析力（三处孤岛，都够不着 MCP）

1. `src/lib/sandboxDrc.ts:11-45` `runCanvasDrc()`：悬空端点/已删部件/端口不存在/自环/方向非法/位宽不匹配/多驱动——**跑在 live paper 上**，消费方是画布高亮，无文件入口、无 MCP 出口。
2. `src/lib/gateSystem.ts:213-236` `findPartCycle()`：部件**引用**环 DFS（200 节点预算）——查的是"子电路定义互相套娃"，**不是组合环**。
3. `src/lib/verilogConflicts.ts:33-85` `findNetConflicts()`：yosys JSON 上位级多驱动检测——只在编译流水线内用，失败即拒编，不作为分析产品暴露。

### 1.3 MCP 工具面（39 颗＝契约 mcp 面全集）

唯一真源＝`extension/api/vv-api.defaults.json`（`surfaces∋mcp` 过滤后 39 颗）。分类：

- **文件/资源读写（24 颗）**：`fs.*`×11、`res.readProjectFile/listProject/listSandbox/readBindingTables`、`host.copyToSandbox/saveExportFile/importLegacyData/setDocBindings`、`bindings.get/set/materialize`、`circuits.toggle`。
- **编译/绑定体检（7 颗）**：`compile.compileAndShow/completeBindings/closure/hierarchy`、`bindings.audit/explain`、`project.doctor`。
- **系统面（8 颗）**：`sys.ping/ctxSnapshot/listTools/getStatus/readAudit/describeTool/selfCheck/exec`。
- **结构分析族：0 颗**。`res.parseFile` 对 .djs 只回 `{cells,subcircuits,inputs,outputs}` 计数与名单（`extension/src/toolsDomain.ts:429-440`）；`compile.hierarchy` 是源码文本级实例树（预算 500 颗＋64KB 帽，`toolsDomain.ts:480-539`）。

执行链与闸门（自建工具机制要复用的全部基础设施已存在）：

- 桥：`mcp/mcp-server.cjs`＝stdio↔命名管道零判断桥，单行 1MB 帽，逐枪串行（`docs/MCP_CONNECT.md`）。
- 闸：登记→面→授权→必填→审批，全在宿主 `executeTool`；错误信封 `{ok:false,code,message,traceId,hint}`。
- 审批：`requiresApproval` 逐颗由契约定档，HITL 上屏卡，540s 帽 **fail-closed**（`src-tauri/src/approval.rs:31-80`）。
- 审计：`.vv/audit/trace-YYYY-MM-DD.jsonl`，字段 `ts/traceId/tool/ref/subject/channel/verdict/ms/argsDigest/configHash`，`argsDigest` **只记键名＋形状不记原值**（`src-tauri/src/audit.rs`）。
- 双壳差：桌面壳注册表静态 12 颗（`src-tauri/src/mcpserver.rs:227`），代码自报 `contractMcpOffDesktop` 子集差。

### 1.4 约束①证据：聊天框事件链断点（现读核实，与用户盘点一致）

- `src-tauri/src/agent.rs:505-513`：stdout 逐行 `serde_json::from_str`，**解析成功即原样 `emit`** 当 AgentEvent。claude `--output-format stream-json` 的事件词表是 `system/assistant/user/result`，而前端六型词表是 `text/tool_use/shell/file_edit/error/done`（`src/app/AIPanel.tsx:91-142` 的 switch，`default: break`）→ **assistant 文本、工具调用块全部静默丢弃**；只有 `type=="done"` 被特判（claude 终态是 `result`，所以 done 由进程 close 兜底补发）。
- `agent.rs:411-418`：`claude -p` 无 `--resume`，每轮全新会话。
- MCP 工具调用发生在 claude CLI 内部，其 `tool_use` 块嵌在 `assistant.message.content[]` 里，不产生顶层 AgentEvent → **聊天流不可见**。
- 结论：任何依赖"agent 调工具"的机制，必须先补翻译层（§4.1），否则用户看见的是"AI 什么都没干"。

### 1.5 约束②证据：工程外权限三档（2026-11-04 已定口径，现读核实）

已定口径：**项目内默认允许、不受 MCP 围栏限制；项目外三档——每次询问 / 自动审批 / 完全访问，完全访问档工程外无限制。** 正本＝`extension/src/toolRegistry.ts:359-410`：

- 档位词表 `OutsidePerm = 'ask' | 'auto' | 'full'`（`toolRegistry.ts:367`），判定唯一入口 `outsidePermNow`（设置 OR 会话旗，⛔ 各处自拼第二份）。
- `ask`（**缺省**）：每次工程外动作弹三选一确认（「本会话允许」＝会话内存旗／「永久允许」＝写设置升 `auto`／拒绝）；未挂审批钩的兜底＝BAD_ARGS 拒单（`toolRegistry.ts:403-408`）。
- `auto`：工程外常规动作免问直执＋记审计；破坏性动作（rename/move/import）仍逐枪点头。
- `full`：工程外**完全无限制**——黑名单也不拦，只记审计（`toolRegistry.ts:394-401`）；只在设置页显式选。
- 黑名单（灾难级目标，`full` 以外两档才拦）：盘符根本身／用户主目录根本身（只挡等值）、`%SystemRoot%`／`Program Files*`（等值或在其之下）；桌面/文档/下载等常用目录放行（`toolRegistry.ts:339-357`）。
- 可见性：回包透 `outsideProject` 键——用户／账／调用方三方同见（`toolRegistry.ts:412-421`）。
- 旧布尔兼容：设置键仍是 `verilogViz.mcp.allowOutsideProject`（`extension/package.json:917`），值域已扩成 enum：`true→full`、`false/未设置/脏值→ask`（`toolRegistry.ts:372-377`）。⚠ 与本稿前一版的差异：**缺省已从"开"改为 `ask`**。
- 桌面壳现状：无统一三档实现，按既有逐工具先例（`protocol.rs` 根相对为主，reveal/export 有各自例外）——口径对齐列入桌面补齐梯队（§2.3）。
- **新工具设计沿用此语义：不自建更严的工程根围栏、不设计成"工程内才能用"**；工程外路径照常走 `outsidePermNow` 三档。

---

## 2. 启用与分发形态（2026-11-04 用户拍板口径）

> 口径原文：**"verilog 能力对 Tauri 是内置特权常开插件，对 VS Code 扩展是插件。"**

### 2.1 两壳差异表

| 维 | Tauri 桌面壳 | VS Code 扩展壳 |
|---|---|---|
| 形态 | **内置特权常开插件**：随应用走，无需安装、无启用开关 | **可开关插件**：扩展安装/禁用/卸载随用户 |
| 安装方式 | 应用自带，零动作 | 市场/VSIX 安装 |
| 更新随谁走 | 随应用版本（同一 release 火车） | 随扩展版本（独立节奏） |
| 工具面优先级 | verilog 域工具族**优先于**通用工具（名册与展示排序在前） | 与宿主内其他扩展工具平权 |
| 关掉的路径 | **没有**（常开＝无开关可关） | 禁用/卸载扩展；或工程 `.vv/api.json` 关 mcp 面（既有机制，只能再关不能开） |
| 契约真源 | `vv-api.defaults.json` 同一份 | 同一份 |

### 2.2 "内置特权"的设计后果

1. **默认全部暴露**：凡在契约 mcp 面在册且桌面已实现的工具，桌面壳默认全量暴露——**不设第二道"启用 verilog 工具"开关**（常开＝无开关）。
2. **名册诚实机制原样保留**：常开 **≠** 假装有。`sys.listTools` 照旧现读 `DESKTOP_TOOLS` 实际注册颗数（`scope=desktop-registry`），**未实现的臂不进名册**；`contractMcpOffDesktop` 子集差继续如实自报。特权体现在"在场保证与展示优先"，不体现在虚报。
3. **优先级＝展示序**：桌面壳 `sys.listTools` 与 MCP 展示中，verilog 域（`compile.*/graph.*/res.*/bindings.*/circuits.*`）排前，通用系（`sys.*/fs.*/host.*`）排后——纯排序约定，不动契约、不动审批档位。
4. **审批不豁免**："特权"不免 HITL——`requiresApproval` 逐颗照契约弹卡；权限三档（§1.5）照拦。内置特权＝**在场与优先**，⛔ 读成"免检"。

### 2.3 桌面壳补齐清单（按"内置常开"重排优先级）

现状：契约 mcp 面 39 颗，桌面注册表 12 颗，缺 27 颗（14 读＋13 写），结构族全缺（§1.3）。内置常开口径下，"桌面缺臂"从体验劈叉升级为**必须收敛的义务**，重排三梯队：

| 梯队 | 范围 | 随批 | 备注 |
|---|---|---|---|
| 一（读面，P0） | `graph.read` Rust 臂＋`res.parseFile/readProjectFile/listProject/listSandbox/readBindingTables`＋`compile.hierarchy/closure`＋`circuits.list`＋`bindings.audit/explain`＋`project.doctor`＋`sys.ping/ctxSnapshot/getStatus`（14 颗镜像＋1 颗新臂） | 随 §5.1 P0 | 内置特权的第一姿态＝**agent 在桌面壳"看得见"**；只读、无审批、风险最低 |
| 二（分析族内核，P1） | `graph.*` 分析族桌面等价物，二选一：(a) Rust 移植＋`shared/graphFixtures` 成对判据钉同形（仓库已有此模式）；(b) 桥→webview 转发通路 | 随 §5.1 P1 | (a) 3–5 人日有漂移治理成本；(b) 改动面大，非 P0 |
| 三（写面，P2） | `fs.rename/move/delete/duplicateFile/duplicateFolder/import/createFile/createFolder`＋`bindings.set/complete`＋`compile.compileAndShow/completeBindings`＋`circuits.toggle`（13 颗） | 随 §5.1 P2 | 逐颗镜像审批通路（approval.rs 现成）；写面逐颗过契约档位 |
| 权限对齐 | 桌面壳接入工程外三档口径（§1.5 桌面现状段） | 随梯队二 | 当前桌面无统一三档，逐工具先例需在名册层对齐 |

- 收敛判据：`contractMcpOffDesktop` 计数逐批下降直至 0；每批"实现一颗报一颗"。
- 实现纪律：桌面名册钉数测试（`registry_read_write_split_is_measured_not_narrated` 等现读颗数的尺）随每批同步更新——它们的存在正好保证"名册永远等于真实现"。

### 2.4 扩展壳"关掉"后的表现；与权限三档的关系

- **插件被禁用/卸载** ⇒ 桥服务端不在 ⇒ `mcp-server.cjs` 探不到活服务（连接期失败，`docs/MCP_CONNECT.md` §一）。对 MCP 客户端的表现＝**工具消失**（`tools/list` 拿不到），⛔ 不是调用期错误——不存在的服务器无法凭空回错误包，消失是唯一诚实形态。
- **细粒度面开关**：`surfacesGlobal.mcp`／工程 `.vv/api.json` 再关 ⇒ `tools/list` 过滤后不出现（与"未实现不报"同形，都是消失而非报错）。
- **与权限三档（§1.5）正交两轴**：启用轴（插件在不在／面开不开）决定"工具在不在"；权限轴（`ask/auto/full`）决定"在册工具的工程外动作怎么拦"。关掉插件＝整面消失，**不是**权限收紧；三档只在工具在场时有意义。设计新工具时两轴不得混淆：⛔ 用权限档冒充启用开关，⛔ 用启用状态放松权限判定。

---

## 3. 设计①：深度电路分析能力

### 3.0 地基：`graph.read` ＋ 分析内核

**所有分析族共用一个纯函数内核**（建议落点 `shared/graphModel.ts`＋`shared/graphAnalysis/*.ts`，零依赖、可 vitest 全量单测）：

```
输入：.djs 文件 JSON（{cells:[...]}）＋可选层次展开策略
内部模型：
  - 节点 = (cellId, portId) 二元组；边 = wire 的 source→target（有向）
  - net 表 = links 并查集（借 djsVerilog 同款）
  - 端口属性 = {dir, bits}（从 celltype + 器件参数推：Dff.out 是输出、bits 取 bits 字段…）
  - 时序边界表 = Dff/Memory/FSM 的时钟/数据端口词表（静态名册，与 sandboxCatalog 同源）
  - 层次 = Subcircuit 递归，实例路径 = chain 字符串（与 compile.hierarchy 词表对齐）
输出：各分析工具各自的 verdict JSON
```

**规模纪律**（与仓库现有帽风一致，`res.parseFile` 256KB、`compile.hierarchy` 500 颗/64KB 同款）：
- 单图帽：cells ≤ 20_000、links ≤ 40_000；超限＝`TOO_LARGE` 拒单带实测数（⛔ 截断后假装分析的是全图——那是撒谎）。
- 回包帽：64KB，二分截数组＋`truncated:true`＋`total`＋`note`（照抄 `compile.hierarchy` 的现成形状）。
- 所有分析 verdict 必带三颗元字段：`basis`（数据出处：文件路径＋字节数＋解析口径版本）、`limits`（本枪用到的帽值表）、`caveats`（近似声明，见各节）。

**`graph.read`（P0 第一颗，一切的地基）**：

| 项 | 内容 |
|---|---|
| 参数 | `{path:string（根相对 .djs）, expand?:'none'\|'shallow'\|'full'（缺省 shallow，full 递归展开 Subcircuit）, include?:('cells'\|'nets'\|'ports')[]}` |
| 返回 | `{ok, path, bytes, cells:{id,type,celltype,bits,net,label,ports:{name,dir,bits}[]}[], nets:{name,members:{cell,port}[],drivers:{cell,port}[]}[], subcircuits:{instance,celltype,chain}[], truncated,total, basis}` |
| 算法 | 读盘→JSON.parse→端口推导（静态词表）→并查集建 net。O(V+E) |
| 上限 | 超帽 TOO_LARGE；JSON 坏＝`PARSE_ERROR` 带 message；非 .djs＝`BAD_EXT`（与现有词表一致） |
| 误报源 | 端口方向推导依赖 celltype 词表——词表外自定义 celltype 如实报 `unknownPorts:[...]` 不猜 |
| 典型问法 | "把 top.djs 的网表给我"/"这个电路有哪些 net、各自谁在驱动" |

> 为什么它是 P0 第一颗：有了它，agent 立刻可以**自己算**任何我们还没做成内置工具的分析（接住用户"尽可能有深度"的胃口的最短路径），同时它是下面所有内置工具的测试夹具来源。

### 3.1 连通性：`graph.cone` ＋ `graph.paths`

**`graph.cone`（扇入/扇出锥，cone of influence / fanout cone）**

| 项 | 内容 |
|---|---|
| 参数 | `{path, from:{cell,port}, direction:'fanin'\|'fanout', depth?:number（帽 64，缺省 ∞→按节点预算截）, stopAt?:'sequential'\|'io'\|'none'（缺省 sequential：时序单元边界停）, crossHierarchy?:boolean（缺省 false）}` |
| 返回 | `{ok, from, direction, cone:{cells:{cell,portsReached[],depthMin}[], nets[], boundary:{reached:{cell,port,why:'sequential'\|'io'\|'depth'\|'budget'}[]}}, total, truncated, basis}` |
| 算法 | 端口级有向图 BFS；`stopAt=sequential` 时 Dff/Memory/FSM 的数据端口不穿透（时钟/复位/使能端口方向另行标注）。O(V+E)，节点预算 20k |
| 超限 | 撞预算＝`truncated:true`＋`boundary.why='budget'` 如实标出被截的边界——**⛔ 静默截断冒充完整锥** |
| 误报/漏报 | ①跨层次穿透缺省关＝锥在子电路边界停，caveats 里写明；②BusSlice/BusGroup 的位级切分在端口级模型里是整线穿透，位级精度属 P2（yosysJson 源） |
| 典型问法 | "改 alu.djs 的 sum 输出会影响哪些下游寄存器"/"这个 LED 的信号是从哪一级推过来的" |

**`graph.paths`（两点间路径）**

| 项 | 内容 |
|---|---|
| 参数 | `{path, from:{cell,port}, to:{cell,port}, mode:'shortest'\|'all', maxPaths?:number（帽 32）, maxDepth?:number（帽 64）}` |
| 返回 | `{ok, paths:{hops:{cell,port,via:'wire'\|'cell'}[], length:number}[], total, truncated, unreachable:boolean, basis}` |
| 算法 | shortest＝BFS；all＝限深 DFS＋路径数帽。组合环存在时 `all` 模式先跑 §3.2 环检测：有环＝如实报 `note:'组合环在场，路径枚举只在断环后有效'` 并列出环 |
| 误报/漏报 | 时序单元默认作为可穿越节点还是边界由 `stopAt` 语义继承；路径经过 Subcircuit 不展开（除非 expand） |
| 典型问法 | "按键到数码管中间过了哪些门"/"这条进来到寄存器 D 有几级组合逻辑" |

### 3.2 结构缺陷：`graph.drc`（落盘文件版）＋ `graph.loops`（组合环）

**`graph.drc`** —— 把 `sandboxDrc.runCanvasDrc` 的七条规则从 live paper 移植成吃 .djs JSON 的纯函数，**再加五条画布版没有的文件域规则**：

| 规则 | 画布版有？ | 文件版数据源 |
|---|---|---|
| 悬空连线端点 / 指向已删部件 / 端口不存在 / 自环 / 方向非法 / 位宽不匹配 / 多驱动 | ✅ | links＋端口表直查 |
| 未驱动输入（net 无驱动者，排除 Constant/Input 源） | ❌ | 并查集 net 表＋端口方向 |
| 未使用输出（net 无负载） | ❌ | 同上 |
| 子电路实例端口覆盖缺口（实例连接表 vs 定义端口表） | ❌ | Subcircuit.subcircuitGraph 的 IO cell 对账 |
| 位切片覆盖缺口（BusSlice 的 slice/groups 对宿主总线 bits 的覆盖区间求并集，报未覆盖/重叠区间） | ❌ | `groups/slice/bits` 器件参数 |
| 参数 sanity（`extend` 输入>输出、`groups` 和≠bits、Memory words>2^abits） | ❌ | CTOR_PARAM_KEYS 词表 |

返回：`{ok, path, issues:{rule, severity:'error'\|'warn', where:{cell?,port?,link?,net?}, msg}[], counts:Record<rule,number>, basis}`。**规则名英文化进 schema**（`dangling-wire`/`undriven-input`/`slice-gap`/…），msg 走 i18n。误报源：未驱动判定把"故意悬空的测试端口"也报出——severity 给 warn 且在 caveats 注明。

**`graph.loops`（组合环检测）**

| 项 | 内容 |
|---|---|
| 算法 | 时序单元断边（Dff Q→其余、Memory rd、FSM out 视为边界）后的组合子图上跑 Tarjan SCC；SCC 尺寸>1 即环 |
| 返回 | `{ok, loops:{sccId, cells[], netNames[], size}[], total, truncated, basis, note}` |
| 与现有 `findPartCycle` 的区别 | 那颗查**部件引用环**（定义互相包含），这颗查**电气组合环**（信号无寄存器打转）——schema 里字段名用 `combinational` 字样避免混 |
| 误报/漏报 | ①人工反馈环（经 Memory 的异步读端口形成的环路）按断边表处理，断边词表在 caveats 列明；②跨 Subcircuit 的环在 expand=none 时漏报，caveats 写明 |
| 典型问法 | "编译报 multiple sources/仿真震荡，帮我找组合环" |

### 3.3 层次：`graph.hierarchy`（.djs 侧）

- 与 `compile.hierarchy`（源码级）**互补不重复**：这颗吃 .djs，展开 Subcircuit 递归树。
- 返回：`{ok, entry, tree|flat:{chain, instance, celltype, defSource:'inline'\|'binding', depth, cellsInside:number}[], instanceCount:Record<celltype,number>, total, truncated, basis}`。
- **跨层次同名信号**：`graph.hierarchy` 带 `reportShadowNets:true` 时，对每层 IO net 名与宿主内同名 net 做对账，列出「同名但不同 net」清单（`.djs` 里 `netname` 是局部标签，同名≠相连——这正是用户最容易误判的点）。
- 上限：深度帽 8、节点预算与 graph.read 共用。

### 3.4 时序结构近似：`graph.timingShape`（**结构近似，⛔ 时序签核**）

| 项 | 内容 |
|---|---|
| 参数 | `{path, include?:('inputToReg'\|'regToReg'\|'clockTree'\|'resetTree')[]}` |
| 返回 | `{ok, inputToReg:{maxLevels:number, worst:{from,to,levels}[], histogram:{levels:number,count:number}[]}, regToReg:{maxLevels, worst[], pairs:number}, clockTree:{nets:{net, fanout:number, reaches:{dff:number, memory:number, fsm:number}}[]}, resetTree:{...同形}, basis, caveats}` |
| 算法 | 组合子图上最长路径（DAG 上 DP；先跑 graph.loops，有环＝该分量如实报 `undefined`＋note，⛔ 编数）；时钟/复位树＝从 Dff/Memory/FSM 的 clock/arst/srst 端口反向 BFS 到源，统计每棵树的扇出与到达分布 |
| 复杂度 | O(V+E)；最长路径在 DAG 上线性 |
| **caveats 固定文案**（每枪必带） | "levels＝组合单元级数（每颗门/选择器/算术器计 1），**不含延迟、不含线阻、不含工艺**——是结构形状不是时序签核；真实时序请走 STA 工具" |
| 误报/漏报 | ①Merge/Split/BusSlice 计 0 级（纯布线）；②Arith 计 1 级（实际 ripple 深度被抹平），caveats 注明 |
| 典型问法 | "这条流水线每级之间组合逻辑最深多少级"/"时钟树扇出多大" |

### 3.5 时钟域：`graph.cdc`（**启发式，明确标注**）

| 步骤 | 算法 |
|---|---|
| ① 域标定 | 从每颗时序单元的 clock 端口反推到**域根**（Input cell / 子电路输出 / 分频器输出）；域名＝域根 net 名 |
| ② 跨域边检测 | 数据路径两端时序单元域标签不同 ⇒ CDC 候选边 |
| ③ 同步器图案 | 候选边上若存在 ≥2 级背靠背 DFF 链（链间无组合逻辑、同域同钟）⇒ 降级为 `likely-synced`；否则 `unsynchronized` |
| 返回 | `{ok, domains:{name, root:{cell,port}, seqCells:number}[], crossings:{from:{cell,port,domain}, to:{cell,port,domain}, verdict:'unsynchronized'\|'likely-synced', syncChainLen?:number}[], basis, caveats}` |

**caveats 必带（误报来源如实交代）**：①同名时钟经不同端口进图会被判成两域（误报）；②分频器输出被当新域（半正确）；③门控时钟/时钟 mux 不识别（漏报＋误报皆有）；④`likely-synced` 只认 2 级 DFF 链一种图案，其他同步方案（握手、FIFO）全漏。**severity 一律 info，⛔ 报成 error**——它是"请人去这里看一眼"不是"这里坏了"。

### 3.6 变更影响面：`graph.impact`

| 项 | 内容 |
|---|---|
| 参数 | `{path, target:{cell,port?}\|{net}, crossHierarchy?:boolean（缺省 true——影响面不给穿透等于没做）}` |
| 返回 | `{ok, target, direct:{nets[], cells[]}, downstream:{seqCellsReached[], ioReached[], subcircuitPortsExited[]}, affectedFiles?:string[]（绑定表反查哪些 .v/.djs 引用了这个部件）, basis}` |
| 算法 | fanout 锥（§3.1）＋层次穿透（子电路被打穿的输出端口→宿主对应 net 继续扩散）＋绑定表反查（借 `bindings.audit` 内核：谁引用了这个 celltype） |
| 典型问法 | "我要改 multiplier.djs 的进位链，哪些电路、哪些寄存器会吃到变化"——**这是"改这里会不会炸"的直接回答** |

### 3.7 各候选项判定总表

| 候选 | 现在能不能做 | 要补什么 | 优先级 |
|---|---|---|---|
| 扇入/扇出锥 | 数据齐，缺内核＋工具 | graphModel 内核＋薄壳 | **P0** |
| 两点路径 | 同上 | 同上 | **P0** |
| 组合环 | 同上 | Tarjan＋断边词表 | **P0** |
| 文件域 DRC（含未驱动/未使用/切片缺口） | 同上 | 规则移植＋五条新规则 | **P0/P1** |
| 变更影响面 | 同上 | 锥＋层次穿透＋绑定反查 | **P1** |
| .djs 层次树/实例计数/同名对账 | 同上 | 递归遍历薄壳 | **P1** |
| 时序结构近似（深度/扇出统计） | 同上，须先环检测 | DAG 最长路＋反 BFS | **P1** |
| CDC 候选 | 数据齐，但误报治理成本高 | 域标定＋同步器图案 | **P2** |
| 位级精度（slice 覆盖的位级版） | .djs 只到端口级；位级要 yosysJson | yosysJson 落盘/留档管道 | **P2** |
| flatten 结构等价 | 只能受限版（锚定端口名后对账邻接） | 受限比对器 | **P2，且必须写明受限语义** |
| 真 STA / 仿真级等价 | **不建议做** | — | ❌ |

### 3.8 双壳落点

- **扩展壳**：内核 `shared/graphAnalysis/*` 直接 import，`extension/src/toolsDomain.ts` 逐颗注册，`vv-api.defaults.json` 加契约行（`perm:read, sideEffects:none, idempotent:true, requiresApproval:false`）。
- **桌面壳（内置特权常开，§2）**：补齐是义务不是可选项，梯队划分见 §2.3。`graph.read` Rust 臂（读盘＋JSON 原文转发＋帽，≈半人日，与现有 12 颗同构）列第一梯队随 P0 同批；分析族内核的桌面等价物列第二梯队二选一：(a) Rust 移植内核＋`shared/graphFixtures/*.json` 成对判据钉同形（3–5 人日，仓库已有此模式：`rollbackFixtures/approvalFactsFixtures`）；(b) 桌面桥新增"转发到 webview 执行"通路（改动面大，**本稿不建议 P0 做**）。**过渡期名册照常不报未实现的颗——"没有就不报"机制保留，常开 ≠ 假装有（§2.2）**。
- 名册对账：smoke.cjs 的代表工具断言、`mcp_required_roster_is_the_registry`、桌面 `registry_read_write_split_is_measured_not_narrated` 等既有静态尺照规矩扩；桌面 `sys.listTools` 展示序按 §2.2-3 排（verilog 域在前）。

---

## 4. 设计②：AI 自建分析工具的机制

### 4.1 前置补齐项（约束①——不补则方案 C 等于不存在）

以下四项是**任何**"agent 用工具"可见性的地基，独立立项、独立可验：

| # | 补齐项 | 落点 | 验证 |
|---|---|---|---|
| F1 | **stream-json 翻译层**：claude `assistant.message.content[]` 的 text 块→`text` 事件、tool_use 块→`tool_use` 事件（带 tool 名＋input 摘要）、`result`→`done`（带 usage）；aider 的文本流原样→`text` | `src-tauri/src/agent.rs` 行解析处（现为 505-513 原样转发） | 单测：喂固定 stream-json 样例（含 tool_use）断言出六型序列；**反向自证**：喂 `assistant` 事件断言它**不再**消失 |
| F2 | **MCP 调用上屏**：桌面桥在 dispatch 处向 `vvh-message` 发 `tool_use`（invoke）与工具回执摘要（result 形状/字节数/verdict）事件 | `mcpserver.rs` dispatch 臂 | 台架：FakeHost 打一颗工具，断言事件序列 |
| F3 | **会话连续**：`claude --resume <sessionId>`（首轮存下 stream-json 的 session_id） | `agent.rs` 参数装配 | 两轮对话共享上下文的功能测试 |
| F4 | **上下文携带**：prompt 附「打开文件/选区/工程树摘要」（数据源＝`sys.ctxSnapshot` 同款） | `agent.rs` prompt 装配 | 断言 prompt 含当前文档路径 |

> F1/F2 是本设计②的**硬前置**；F3/F4 是体验前置（不阻塞机制落地，但决定"AI 建工具"是否好用）。均与 §3 分析族无依赖，可并行。

### 4.2 三方案定义与比较

**方案 A：受限脚本沙箱（宿主内）**
AI 产出一段 JS（受限子集），宿主在隔离上下文里跑：输入＝只读图模型快照（graph.read 同款 JSON），输出＝结构化 JSON。
- 运行时选型：Node 侧 `vm.createContext`＋冻结全局＋microtask 排空禁用；桌面 Rust 侧等价物随 §2.3 梯队节奏立项（方案 A 本体是 P3，不与内置常开的读面/分析族梯队抢批）。
- 资源帽：wall-clock 5s、输出 64KB、输入图 20k 节点帽与 graph.read 共用；禁 `require/import/process/fetch`（词表级拦截＋上下文里根本没有这些绑定，双保险）。

**方案 B：声明式查询 DSL**
AI 只写查询表达式（如 `cone(from: alu.sum, dir: fanout, stop: seq)`），引擎解释。
- 判定：**通用版不建议做**——深度分析的需求分布（自定义图案匹配、跨层次规则、自定义断边）会在三个月内把 DSL 逼成图灵完备烂语言；表达力天花板直接撞用户"尽可能有深度"的要求。**窄域版也不必做**——§3 的内置族已经覆盖高频查询，DSL 只剩"胶水"价值，而胶水正是方案 A 的主场。

**方案 C：外部进程**
AI 产出脚本文件（Python/JS），宿主以受限子进程跑：超时帽、输出帽、禁网（firewall 规则/无网命名空间）、fs 白名单。
- Windows 上做扎实＝Job Object＋受限 token＋禁网策略，成本高；且 F1/F2 未补前聊天框不可见。
- 但它有一个 A 给不了的东西：**任意语言＋任意算法库**（如 networkx 跑大图算法）。
- 判定：**作为逃生舱保留，不建专用新通道**——直接复用既有 `sys.exec`（已有审批/账/超时），AI 把脚本写进工程（`fs.writeTextFile`，已有审批）→ `sys.exec` 跑（已有审批卡）→ stdout JSON 回读。**零新机制，全部沿用既有闸与工程外权限三档语义（§1.5）**；代价是两颗审批卡＋聊天可见性依赖 F1/F2。专用一键通道（合并审批、结果自动回灌聊天）列为 P3 增强。

**比较表**

| 维 | A 宿主内沙箱 | B DSL | C 外部进程（＝sys.exec 逃生舱） |
|---|---|---|---|
| 表达力 | 高（JS 子集＋图库函数表） | 低–中，注定撞顶 | 最高 |
| 安全面 | 小（无 fs/网/进程，纯计算） | 最小 | 大，全靠既有审批＋OS 围栏 |
| 可见性依赖 | 工具调用本身走 MCP→F2 即可 | 同 A | 强依赖 F1/F2，且两枪两张审批卡 |
| 实现成本 | 中（沙箱＋注册表＋管理面） | 中–高（语言设计是无底洞） | ≈0（全复用），专用通道 P3 另算 |
| 审计 | 天然进 trace 账 | 同 A | 已在账（sys.exec 逐枪落账） |
| 失败形态 | 超时/异常→诚实信封 | 解析错→诚实信封 | 非零退出/超时→sys.exec 既有回包形 |
| **结论** | **主机制（P3 落地）** | **❌ 不做** | **保留为逃生舱（零新代码），P3 再考虑专用通道** |

### 4.3 方案 A 的机制细部（一等工具：`user.*`）

**注册与 schema 从哪来**
- AI 交付物＝**一个目录两颗文件**：`<tool>.mjs`（脚本，导出 `export function run(input, api)`）＋`<tool>.tool.json`（manifest：`{name, title, description, inputSchema(JSON Schema), returns(string，与契约同风), perm:'read', version:'semver'}`）。
- 安装通路＝新 MCP 工具 `user.installTool`：`{name, script:string, manifest:object}`→宿主校验（manifest schema 合法、name 匹配 `^[a-z][a-z0-9]*$`、⛔ 撞内置名册、script 静态扫描无 `import/require/process/fetch/globalThis` 词）→落盘 `<工程根>/.vv/tools/<name>/v<semver>/`＋`current` 指针。
- `sys.listTools` 把 user 族单列：`scope:'user-registry'` 段（与 `desktop-registry` 同款诚实标区），每颗带 `origin:'user'`＋`version`＋`scriptSha256`。

**谁批准（粒度）**
- **安装＝一次 HITL 审批**（复用 approval.rs 通路，facts 卡带：工具名、版本、script 行数/字节数、声明的输入、**script 全文可展开**——人看的就是要跑的那份，⛔ 摘要代替原文）。
- **运行＝不逐枪问**：manifest 声明 `perm:'read'`（沙箱内只许读注入的图快照，无任何宿主能力），安装时的点头即覆盖运行。⛔ 允许 manifest 声明更高档位——自建工具没有写面，永远。
- **升级＝重新审批**（scriptSha256 变即新工具看待）；同版本覆盖＝拒（`ALREADY_EXISTS`，先 uninstall 或 bump 版本）。

**版本与回滚**
- 目录即版本史：`v1.0.0/ v1.1.0/ …＋current` 文本指针；`user.rollbackTool {name, to}` 只动指针（幂等、无审批——回到的是**人看过**的那份）；`user.uninstallTool {name}` 删目录（HITL 审批，写面动作）。

**审计**
- 运行逐枪进既有 trace 账：`tool='user.xxx'`，`ref='user-tool'`，`argsDigest` 照旧只记形状，**加一行 `note='sha256:<脚本哈希前12>'`**——"谁在什么时候跑了什么版本的什么"五元组齐。
- 安装/卸载/回滚同账（channel=mcp，subject=agent）。

**安全边界**
- 沙箱内**没有**：fs、网络、spawn、定时器、宿主对象引用（输入深拷贝进、输出结构化克隆出）。
- 输入白名单＝`{graph: graph.read 快照, params: 调用方实参}`；`api` 只暴露纯函数工具表（并查集/BFS/SCC 内核——与 §3 内置族同一颗主人，**内核复用率 100%**）。
- 超时 5s wall-clock＋输出 64KB 帽，超＝`TOOL_TIMEOUT`/`TOO_LARGE` 诚实信封。

**失败与自证**
- 脚本抛错→`{ok:false, code:'USER_TOOL_FAULT', message(截 160), traceId, hint:'卸载或回滚：user.uninstallTool/user.rollbackTool'}`。
- **注册条件＝自检样本通过**：manifest 必带 `selfTest:{input, expectShape}`，安装时在沙箱里真跑一枪，输出形状不符＝拒装（`SELFTEST_FAILED`）——**防"AI 写错工具却看起来能跑"的第一道闸**；第二道＝`user.runTool` 返回必带 `basis`（输入图出处＋脚本哈希），让下游能对账。

**防污染既有工具面**
- 命名空间硬前缀 `user.`（注册表层强制，⛔ 靠自觉）；⛔ 与内置同名（撞＝拒装）；`sys.listTools` 分段列区；`user.*` 族不计入 smoke 名册断言（名册钉的是内置 39 颗）。

### 4.4 产品形态：会话级 → 工程级

| 形态 | 语义 | 阶段 |
|---|---|---|
| 会话级 | `user.installTool` 带 `ephemeral:true`→只进内存注册表，窗口关即无；适合"这一次分析" | P3 先做这个（无落盘、无版本管理，成本砍半） |
| 工程级 | `.vv/tools/` 落盘＋版本史＋随工程走（git 可管） | P3 后半 |
| 用户可见可管 | 设置面板一页「自建工具」清单：名字/版本/安装时刻/来源会话/「摘除」按钮；`user.listTools` MCP 同款清单 | P3 后半 |
| 卸载 | `user.uninstallTool`（HITL）＋面板按钮同一条路 | 同上 |

### 4.5 方案 A 与 F1/F2 的咬合

方案 A 的调用链＝agent → MCP `user.runTool` → 沙箱 → 回包。聊天框可见性完全由 F2（MCP 调用上屏）提供：用户看见"AI 调了 user.findResetChains，回包 2.1KB，verdict=ok"。F1 提供 AI 自己的解释文本上屏。**两颗不齐时，机制仍能跑（API 层完整），但用户看不见——这必须在发布说明里写明，或干脆把方案 A 的发布闸与 F1/F2 挂钩（推荐后者，诚实）**。

---

## 5. 设计③：路线、成本、风险

### 5.1 分阶段（依赖＋估工＋验证）

| 阶段 | 交付物 | 依赖 | 估工（人日） | 验证方法 |
|---|---|---|---|---|
| **P0-1** | `graph.read`（扩展壳＋桌面 Rust 臂，后者列内置常开第一梯队 §2.3）；`shared/graphModel.ts` 内核 | 无（.djs 图已在盘上） | 1.5–2 | 黄金样例：`tests/golden/*.djs`（手工 4-bit 加法器/含子电路两层图）对拍预期 JSON；反向自证：改一颗 net 名断言回包变差 |
| **P0-2** | `graph.cone`、`graph.paths`、`graph.loops` | P0-1 内核 | 3–4 | 黄金样例：已知锥边界（含时序截断）、已知路径、已知环（latch 环/互馈与门）；反向自证：把 stopAt 语义改错断言边界集变化 |
| **P0-3** | 桌面壳只读面补齐（内置常开第一梯队 §2.3）：`res.*`×5＋`compile.hierarchy/closure`＋`circuits.list`＋`bindings.audit/explain`＋`project.doctor`＋`sys.ping/ctxSnapshot/getStatus` 共 14 颗 Rust 镜像 | 无（可与 P0-1/P0-2 并行） | 3–5 | tauriMirror 既有成对判据模式逐颗钉同值；`contractMcpOffDesktop` 计数下降断言 |
| **P1-1** | `graph.drc`（七条移植＋五条新规则） | P0-1 | 2–3 | 与 live canvas DRC 同图对拍（同一电路两边 issue 集合同构）；新规则逐条黄金样例 |
| **P1-2** | `graph.impact`、`graph.hierarchy`（.djs 侧） | P0-2 | 2–3 | 黄金两层图：改底层部件端口断言顶层影响集；与 `compile.hierarchy`（源码侧）交叉对账 |
| **P1-3** | `graph.timingShape` | P0-2（环检测先行） | 2 | 黄金样例：已知级数流水线/已知时钟扇出；**文案闸**：caveats 缺省在场断言（防"近似被当签核"） |
| **P2-1** | F1/F2（翻译层＋MCP 上屏） | 无（独立立项） | 2–3 | §4.1 表内验证 |
| **P2-2** | `graph.cdc`（启发式） | P1 全部 | 2–3 | 黄金样例：2 级同步器被判 likely-synced、直连被判 unsynchronized、同钟不同名的误报如实进 caveats |
| **P2-3** | yosysJson 留档管道→位级精度分析 | 编译链路改造 | 2–4 | 与端口级结果交叉对账（同电路两来源一致性） |
| **P3** | `user.*` 自建工具机制（会话级→工程级） | **F1/F2 硬前置**＋P0 内核（api 复用） | 5–8 | 安装/升级/回滚/卸载全生命周期台架；SELFTEST_FAILED 拒装反向自证；沙箱逃逸探针（`globalThis`/`constructor` 词表） |
| **P4** | 受限结构比对（锚定端口名） | P1 | 2–3，**可砍** | 黄金同构/异构对 |

**关键路径**：P0-1 → P0-2 是"agent 能干结构活"的最短链（≈5 人日后，agent 能回答锥/路径/环三类真问题）。

### 5.2 风险清单

| 风险 | 等级 | 缓解 |
|---|---|---|
| ~~图模型缺失~~ | **已排除**（§1.1：图在盘上，器件语义齐） | — |
| 桌面壳结构族缺席违反内置常开口径 | 高 | §2.3 三梯队补齐，`contractMcpOffDesktop` 逐批收敛到 0；过渡期名册现读机制保证"没有就不报"（⛔ 假装有） |
| 大图规模性能（20k 节点 × 64KB 回包） | 中 | 帽＋二分截＋truncated/total/note 三件套（仓库既有形状）；P2 评估流式 |
| 误报导致用户不信 | 中–高 | 每条启发式 verdict 强制带 caveats/basis；CDC 一律 info 级；timingShape 固定"非签核"文案闸 |
| 沙箱逃逸（方案 A） | 中 | 无绑定＋词表拦截双保险；逃逸探针进测试；scriptSha256 进账便于事后追责 |
| AI 写错工具看似能跑 | 中 | 注册强制 selfTest 真跑；返回带 basis 可下游对账 |
| 方案 C 在聊天框不可见被当成"机制坏了" | 高 | F1/F2 挂钩发布闸（§4.5）；文档明说 |
| 内核双实现（TS/Rust）漂移 | 中 | 若做 §3.8(a)：shared fixtures 成对判据（仓库已有此模式）；否则桌面只留 graph.read 原文转发，无分析语义可漂 |

### 5.3 可拍板清单（功能项 → RPC/数据结构 → 成本 → 前置 → 验证）

| # | 功能项 | RPC / 数据结构 | 成本 | 前置补齐项 | 验证（含反向自证） |
|---|---|---|---|---|---|
| 1 | 图结构化读出 | `graph.read`；`shared/graphModel.ts`（节点/net/端口表/层次索引） | 1.5–2d | 无 | 黄金 .djs 对拍；改 net 名自证 |
| 2 | 扇入/扇出锥 | `graph.cone`；verdict 带 boundary/truncated | 含于 P0-2 | #1 | 已知锥对拍；stopAt 改错自证 |
| 3 | 两点路径 | `graph.paths` | 含于 P0-2 | #1 | 已知路径对拍；环在场时 note 断言 |
| 4 | 组合环检测 | `graph.loops`；Tarjan＋断边词表 | 含于 P0-2 | #1 | latch 环样例；断边词表删一行自证环消失→断言变化 |
| 5 | 文件域 DRC 12 规则 | `graph.drc`；规则名英文枚举＋severity | 2–3d | #1 | 与画布 DRC 同图对拍；逐规则坏样例 |
| 6 | 变更影响面 | `graph.impact`（锥＋穿透＋绑定反查） | 2–3d | #2、绑定表既有内核 | 两层黄金图影响集对拍 |
| 7 | .djs 层次树＋同名对账 | `graph.hierarchy`（扩展壳侧） | 含于 #6 同批 | #1 | 与 compile.hierarchy 交叉对账 |
| 8 | 时序结构近似 | `graph.timingShape`；固定 caveats 文案 | 2d | #4 | 黄金流水线级数；caveats 在场闸 |
| 9 | CDC 启发式 | `graph.cdc`；域标定＋2 级链图案 | 2–3d | #6、#8 | 同步器/直连/同钟异名三样例 |
| 10 | 聊天框翻译层 | F1：agent.rs stream-json→六型 | 2–3d（含 F2） | 无 | 样例流断言六型序列；assistant 不再消失自证 |
| 11 | MCP 调用上屏 | F2：dispatch 处 tool_use/回执事件 | 含 #10 | 无 | FakeHost 台架事件序列断言 |
| 12 | 会话连续＋上下文携带 | F3/F4：--resume、ctxSnapshot 注入 prompt | 1–2d | #10 | 两轮共享上下文功能测试 |
| 13 | 自建工具机制 | `user.installTool/runTool/listTools/rollbackTool/uninstallTool`；`.vv/tools/` 目录约定；manifest JSON Schema；沙箱运行时 | 5–8d | **#10/#11 硬前置**、#1 内核复用 | 全生命周期台架；SELFTEST_FAILED 拒装；逃逸探针 |
| 14 | 位级精度升级 | yosysJson 留档 `.vv/cache/`＋分析口径切换 | 2–4d | 编译链路改造（独立评审） | 端口级 vs 位级交叉对账 |
| 15 | 受限结构比对 | `graph.diff`（锚定端口名） | 2–3d（可砍） | #7 | 同构/异构黄金对 |
| 16 | 桌面壳读面补齐（内置常开第一梯队 §2.3） | `res.*`×5＋`compile.hierarchy/closure`＋`circuits.list`＋`bindings.audit/explain`＋`project.doctor`＋`sys.ping/ctxSnapshot/getStatus` 共 14 颗 Rust 镜像 | 3–5d | 无 | tauriMirror 逐颗钉同值；`contractMcpOffDesktop` 下降断言 |
| ❌ | 真 STA / 仿真级等价 / 通用 DSL / 全量图同构 | — | — | — | 不建议做，理由 §0.7/§4.2 |

---

## 6. 落盘与提交说明

- 本稿位置：`docs/MCP_DEEP_ANALYSIS_DESIGN_2026-11-04.md`。
- **提交选择：留待批，不 commit**。理由：①任务书允许二选一；②`docs/` 当前有他人在途改动（`GAP_BACKLOG_2026-11-03.md`、`RUST_ROOT_SWAP_DESIGN_2026-11-04.md` 为 M 态，另有未跟踪项），本稿单独成文件零触碰他人文件，留给用户与在途批次一起拍板；③项目纪律＝仅 add 具体路径、逐条说明原因，本稿无阻塞性紧急度。
- 实施开工前的对齐点（建议用户拍板顺序）：§5.3 清单的 #1–#4（P0 最短链）＋#16（桌面读面补齐，内置常开第一梯队）→ #10/#11（可见性地基）→ #13（自建工具）；#15 可砍；❌ 项确认不做。
