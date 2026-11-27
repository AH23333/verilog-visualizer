# Verilog Visualizer 配置文件协议（Config Protocol v0.4.0）

> 本文档是《配置文件协议》修订版。v0.3 的核心思路是匹配项目实际路线：先迁移原有功能 → 统一 API 调用层（为 Agent 提供操作电路/沙盒文件的统一入口） → 最终接入 VS Code 或自建 Agent 系统。

> 配置不采用单一 JSON 集中管理，而是按职责分层（A：VS Code 原生配置；B：.vv/ 工程元配置；C：**/.verilogviz.json 目录级绑定）。各层的所有权、读写时机、提交策略和生效范围不同。

> **① 迁移完成原有功能（进行中）→ ② 统一 API 调用层（对电路/沙盒文件的操作面，供 agent 消费）→ ③ agent 系统（VS Code 宿主 或 自建 LangGraph，二选一，未定）**。

> 路线含义：配置层会**随阶段逐段生成**，⛔ 一份大 JSON 收纳一切；协议只锁定「跨阶段不变量」（能力契约/授权/审计/绑定权威），引擎与宿主敏感的形态一律**标注所属分支、延迟定稿**。

>

> 版本沿革：v0.1.0（初稿，平行绑定结构——已否）→ v0.2.0（三域定界+agent 一等章节——绑定/边界修复成立，agent 章仍按单一引擎写实——见 §13 冗余裁定史）→ v0.3.0（阶段分层、API 层立章、agent 两分支中立化）→ v0.3.1（外部评审采纳——perm/sideEffects 词表合一、§9.4 审批语义与不可降级性、§9.5 审计落点 `.vv/audit`、§13.3 分支 B 立项必答清单；M1-M7 实现期一致补丁）→ **v0.4.0（本版：用户实机裁决 R158——绑定视图＝文件级作用域、机器写一律前缀键、候选清单分域、`setDocBindings` ⛔ 整表替换；修前裸键全局折叠＝编译/沙盒两域同名串味＋弹窗丢全量的根因，见 §5）**。

> 本文件仍是设计提案，⛔ 直接改动代码；落地按 §15 阶段路线，闸门随迁。



## 1. 设计目标



- **按阶段生码，⛔ 提前建表**：每个阶段只启用该阶段的配置文件；`.vv/` 骨架、schema、工具契约都随阶段 ensure（§3 阶段列）。文件不存在＝该阶段未到的正常态，⛔ 报「缺配置」。

- **协议描述现实，⛔ 发明现实**：每字段先答「现在谁消费」；无消费方者进对应阶段的预留档（§7.2/§10），⛔ 混进当前 schema。

- **统一 API 层是第二阶段的宪法**（§9）：UI 命令、webview RPC、未来的 MCP/CLI 端点——**同一能力的同一入口、同一契约、同一授权、同一审计**；agent 是端点之一，⛔ 特权方。

- **绑定权威不动山**：目录级 `.verilogviz.json` 链（分层合并、裸/前缀键、policy auto|strict、手编即权威、ensure 不覆盖）是已验收定案；v0.4 只收紧**写方产键**与**视图作用域**两笔（§5），读侧解析优先序⛔ 变。

- **与宿主各管一段**：标量→VS Code settings；宿主原生扩展机制（MCP 注册、prompt/instructions 文件等）→**照宿主格式，⛔ 收进我们的协议文件**（§2 域 D）；结构化工程共识→`.vv/`；绑定→域 C。同语义两处＝诊断红 ⛔ 静默择一。

- **可验证、可演化**：`schemaVersion`（配置文件轴）+ `apiVersion`（能力契约轴，§9.3）**两线独立演进**；major 变更必须带迁移器。⚠ "读到更高版本硬红（§12.3）"这半句**今天⛔ 兑现**（两壳都只做"工程的版本 ?: 内置的版本"，⛔ 比较），现读与修法判断记在 §12.3 那条（**#144**）。

- **密钥隔离**：持久文件只存 `secretRef`；宿主路线的模型密钥**归宿主治理**（§10.1），我们连引用都不建。

- **并发写安全**：原子替换 + 校验 + `.bak` + 写矩阵与锁（§12.2）。



## 2. 四个配置域（总边界）



| 域 | 载体 | 归属 | 例 |

|---|---|---|---|

| **A · VS Code 原生设置** | `contributes.configuration` + 用户/工作区 settings | 宿主双层级原生合并 | `verilogViz.compile.*`、`verilogViz.sandbox.*`、`verilogViz.bindings.policy` |

| **B · .vv/ 工程协议文件** | `.vv/*.json`（本协议主体） | 工程共识，结构化 | `project.json`、`api.json`、`env.json`、`runtime.json`、agent 分支文件（§10） |

| **C · 目录级绑定链** | 每目录 `.verilogviz.json` | 绑定唯一真源 | §5（协议化对象） |

| **D · 宿主原生扩展机制** | `mcp*.json`、`.github/*.prompt.md`/instructions、语言模型选择 UI | **宿主格式，协议只对齐不收纳** | 阶段三 VS Code 路线的全部“运行配置” |



> 裁决规则：任何键**有唯一出生域**（表注“域”列）；跨域重复 → `CONFIG_DOMAIN_CONFLICT`（§8）。

> 域 D 的诱惑说明：MCP/prompt 文件天然像“我们的配置”，一旦复制进 .vv 就与宿主真值漂移（宿主改了我们不知道）——协议立场是「读它们做展示/校验对齐，写只走宿主官方通道」。



## 3. 文件布局 × 阶段（时间轴）



| 文件 | 生成阶段 | 提交 | 说明 |

|---|---|---|---|

| `.verilogviz.json`（域 C） | ✅ 现状 | ✅ | 绑定链，§5 协议化 |

| `.vv/project.json` | 一期尾 | ✅ | **声明档**（#148 裁决，2026-10-25：两壳运行期零读者＝设计现况；阶段二 compileProfiles／agent 段的锚点，接线随首个真消费者） |

| `.vv/env.json` | 一期尾 | ❌ | `${env.VV_*}` 映射与工具链发现 |

| `.vv/api.json` | **二期** | ✅ | **统一 API 层能力契约**（§9） |

| `.vv/api.grants.json` | **二期尾**（授权面需要时） | ✅ 可选 | 调用方档案与三闸授权（§9.4）；**无此文件＝这道闸不自设**（在册且端点开着的调用照契约放行——语义就是"工程没给自己加白名单"，⛔ 读成"全关"，那会当场打死所有调用方；R200 束2 两壳同口径） |

| `.vv/runtime.json` | 按需（会话状态出现时） | ❌ | 最近打开/选中/一次性预算覆盖 |

| `.vv/audit/` | 二期（审计通道上线时） | ❌ | 调用轨迹 JSONL（§9.5 跨阶段不变量，⛔ 与 agent 引擎同生共死） |

| `.vv/agent/`（graphs·checkpoints·providers） | **三期·仅自建分支** | graphs ✅／其余 ❌ | §10.2；VS Code 分支此目录整体不生成 |



扩展 activate ensure `.vv/` 骨架**只含当前阶段文件**；出现超前于阶段的文件＝警告 `CONFIG_STAGE_SKIPPED`（要么真进入该阶段了，要么残留——都该被知道）。`.vv/.gitignore` 自动维护规则表在 §12.5。



## 4. 元数据与校验基建



所有域 B/C 文件顶层：



```json

{

  "schemaVersion": "0.3.0",

  "kind": "project|env|runtime|api|bind|graph 等按 §3",

  "$schema": "./schemas/vv-<kind>.schema.json"

}

```



- `schemaVersion`：semver，管**文件形状**；`apiVersion`（§9.3）管**能力集合**，两轴独立（文件没改形状、工具面可以扩；反之亦然）。

- `$schema` 是可选人类提示；**官方校验通道 = 扩展 `contributes.jsonValidation`** 的 fileMatch 模式（`**/.verilogviz.json` → vv-bind、`**/.vv/*.json` → vv-config、`**/.vv/api.json` → vv-api、`**/.vv/agent/graphs/*.json` → vv-graph），不依赖 $schema 解析。

- 时间戳字段 ⛔ 入受版本管理文件（git 即时间史）；运行期时间写 runtime（§13.2 废除单延续）。



## 5. 域 C · 部件绑定协议化（v0.2 定稿继承，行为零改动）



本节把已验收的目录级绑定链转为可校验协议——**记录即权威 + 自动兜底显形 + 可拦截** 三面定案的 schema 化：



1. **链与值**：`文档目录 → … → 项目根` 远→近合并、近层覆盖；存值按层目录相对（`counter.djs`/`../shared/x.djs`），输出折回根相对。目录有 `.djs` 即 ensure 模板表；已存在内容 ⛔ 覆盖。

2. **键语法**：

   ```jsonc

   { "bindings": {

       "main.djs::counter": "counter.djs",     // 前缀键 <宿主文件(相对本层)>::<实例名>：**机器写（弹窗/写全/固化/画布放置）只产这种**——文件级作用域，⛔ 两域/跨文件同名串味

       "counter": "parts/counter.djs"          // 裸键＝表级全局绑定（手编/agent 专属）：对链上所有同名实例生效，多文件共用时慎写

   }, "circuits": ["main.djs"] }              // 显式取消部件名单（根表语义）

   ```

   schema pattern：值扩展名 ∈ {djs,gate,v,sv}——**djs/gate＝画布部件文件**（沙盒实例化消费），**v/sv＝编译闭包的 Verilog 实现文件**（编译侧消费，`normalizePartName` 保留原扩展名⛔ 套 `.djs`）；禁止双 `.djs` 尾（`normalizePartName` 写入侧纪律）；解析优先 **前缀>裸录>同名兜底>无**（v0.4 ⛔ 变），policy（域 A）裁决兜底可用性——单一出处 ⛔ 他处复写。

   **视图作用域（v0.4 新订，用户 2026-10-18 实机裁决）**：右键「部件绑定」弹窗＝**仅列该文件自身的实例**（`.djs`＝顶层 Subcircuit celltype；`.v`＝该文件文本里的例化行），⛔ 闭包展开、⛔ 深层部件的内部实例——那两本全层账只归**画布提示条与 audit 命令**（它们量的是"正在渲染的电路"）。**候选清单分域**：`.v` 弹窗候选＝编译域（.v/.sv/.vh），`.djs` 弹窗候选＝部件域（.djs/.gate）；跨域值（M2：.v 实例→.djs 实现）手编专属。

3. **写方义务**（已实现，协议收录为约束）：重命名迁移（含前缀键宿主随迁）、删除清绑、copyToSandbox 子部件撞名固化（主电路改名 ⛔ 进表）、固化/写全/弹窗/画布放置**一律产前缀键**（v0.4——修前裸键全局折叠＝沙盒写全顶编译同名、编译候选混 .djs 的"两域串味"根因）；`setDocBindings`（画布 RPC）**⛔ 整表替换**——只覆写**本文档**的前缀键条目，别档键与手编条目一颗不碰（v0.4）。

4. **完整性三面**（§5→诊断的映射见 §8）：

   `AUTO_RESOLUTION_USED`（auto 兜底项，画布审计条/检查命令的 warn 数据源）、

   `BINDING_MISSING`（strict 拦截，编译与画布同语义）、

   `BINDING_UNRESOLVED_RECORD`（记录了但文件缺失/不含该定义）——宿主 `collectInstanceHits` 与画布 `getBindingAudit` **同源同口径**（在册纪律，写进 schema 注释级约束）。

5. `resolution.maxDepth`（现值 8，**域 B `project.json` 顶层**）＝默认值唯一出处（⛔ 藏进 `bindings.*` 命名空间，避免与域 C 的 `bindings` 真源混淆；**2026-10-25 #148 迁移后规则与工件对齐**——writer/schema/测试从 `bindings.defaults.resolution` 迁到顶层，老档带的旧分支兼容照验、initProject ⛔ 碰已存档）；`allowSelfReference:false` 与环检测（`findPartCycle`→环路径 warn）行为不变。⚠ **今日这颗 8 是声明值**（#148 裁决＝声明档：该维度零读者、无运行期实现可「对齐」——接线那天起「唯一出处」才生效）。



## 6. 路径（Paths）（瘦身结果不变）



```json

{ "paths": { "outDir": "build", "cacheDir": ".vv/cache", "agentDir": ".vv/agent" } }

```



相对工程根；posix `/`；Windows 盘符大小写**必须**忽略比较（根前缀剥离条款）。`partsDir/sandboxDir` 等废除单延续——文件面就是工作区本身（阶段一迁移定案）。



## 7. 编译（Compile）



### 7.1 今天已有（实现态，⛔ 本协议再分发）



| 能力 | 载体（域 A 现状，已接线） |

|---|---|

| topModule/yosysOptions/noFlatten/noOpt/autoRecompile/timeoutMs | `verilogViz.compile.*`，`getConfig` RPC 下发两画布 + `configChanged` 即时 |

| 绑定权威覆盖 + strict | 域 C + `bindings.policy`（§5） |

| 编译诊断 | `bindingErrors` 文案簇 → 归一 §8 码，落 Problems/输出（既有通道） |



### 7.2 二期档案 — **定稿时机＝「API 层稳定之后」**



外部硬件工具链全链（nextpnr/bitstream/pcf/烧录）与 `.vv/project.json` 的 `compileProfiles` 详细形状整体推迟：阶段二把「compile 作为工具」的契约定了（§9），硬件链是它的实现扩展，字段随首个真消费者立项。原则升级：**连“最小档案”也 ⛔ 现在抄进 schema**，仅在本节留意图声明（v0.2 的最小示例即为此保留：



```jsonc

{ "compileProfiles": { "ice40-hx8k": {

    "toolchain": { "yosys": "${env.VV_YOSYS_BIN}", "nextpnr": "${env.VV_NEXTPNR_BIN}" },

    "files": { "top": "top.v", "sources": ["rtl/**/*.v"] },

    "outputs": { "dir": "${paths.outDir}" } } } }

```



——该段文件在阶段二 api.json 定稿前 **⛔ 出现**；出现即 `CONFIG_STAGE_SKIPPED`。）



## 8. 验证与诊断



错误码统一形态 `{code, jsonPointer, message, severity, source: "config:project|bind:<dir>|env|api"}`；落点＝现状通道（Problems `publishProblems`、输出通道）。§5.4 三码、`UNRESOLVED_REF/CIRCULAR_DEPENDENCY/DEPTH_EXCEEDED/SCHEMA_INVALID/UNKNOWN_SCHEMA_VERSION/CONFIG_DOMAIN_CONFLICT/CONFIG_STAGE_SKIPPED/MISSING_TOOL/INVALID_PATH` 清单延续 v0.2；**新增两码**：

- `API_TOOL_UNKNOWN`——graph/prompt/外部端点引用了 `api.json` 不存在的工具（阶段三引用校验的报错形态）；

- `API_SURFACE_DENIED`——端点调了未对其开放/被授权收窄的工具（§9.4 三闸之一）。



## 9. ★ 阶段二 · 统一 API 调用层（本协议的枢纽章节）



第二阶段的全部价值凝成一句：**对电路/沙盒文件的操作面收敛成一份契约，四个端点（UI 命令、webview RPC、MCP 工具、headless CLI）从同一注册表生成。** 现状雏形对位（防三面漂移的根据）：



| 端点现状 | 收敛目标 |

|---|---|

| `extension/src/dispatch.ts`（RPC 方法表） | 产品账工具 id 的 `rpc` 面投影（现读 16 颗） |

| `contributes.commands` + trees/webview/context 菜单 | 同注册表的 `ui` 面投影（`ref` 字段锚定命令 id，⛔ 行为分叉） |

| MCP server（已落地：`extension/mcp/mcp-server.cjs` ＋桌面壳 `mcp/` 那颗镜像） | 同注册表 `surfaces` 含 `mcp` 的子集（现读 38 颗，其中副作用面 19 颗＝`vscodeShell.test.ts` 那份拍板册逐颗钉） |

| Headless CLI/脚本（编译、审计等 Node 可跑项）—— ⚠ **这颗尚未接线** | 同注册表 `surfaces` 含 `cli` 的子集（现读 7 颗＝`sys.*`），另受 `surfacesGlobal.cli` 总开关（现读默认 false）。⚠ **两壳⛔ 任何把调用方折成 `cli` 的生产者**（现读＝两壳的生产者字面量只有 `ui`／`rpc`／`mcp`），所以翻那颗开关**也没有入口走得进去**；这颗名是替将来的 headless 入口留在词表与闸里的——**别照这一行去做配置动作**（#180）。谁数这件事＝`tests/unit/contractSchemas.test.ts` ⑥：逐面比较"两壳有没有生产者"与"这一行标没标尚未接线"，两边不同文就红。 |

| 画布文档通道 `{vvh:'doc'}`（保存 `.djs`／「写全绑定」，**R200／#140 起才在册**） | ⛔ 注册表那颗——这条线⛔ 代表任何一颗工具，它受 `surfacesGlobal.doc` 一颗总闸（默认 true）。旧形状＝这条线**不在词表里**，于是工程关掉 `rpc` 后画布照旧经 `doc:edit` 写盘＝闸②的声明在这条路上⛔ 兑现（两壳同坏，桌面还把 verdict 写死成 `auto`、扩展壳连一行账都⛔ 写）。问法＝`shared/apiOverlay.ts::channelOpen` ↔ Rust `gates::channel_open`——⛔ 用 `surfaceOpen`/`canSurface` 问那颗线（名册里⛔ 住 `doc.edit` 这种 id，恒假＝把"永远拒"写成"加了闸"） |



### 9.1 两份档：产品账 `vv-api.defaults.json` 与工程收窄 `.vv/api.json`（kind:"api"，✅ 提交）

⚠ **先说读者会抄错的这颗**：本文代码块一律标 `jsonc`，行首那些 `//` 是**写给读者看的**，⛔ 本文的格式约定。
会被真读的只有两份——`.vv/api.json` 与 `.vv/api.grants.json`（第三份 `.vv/project.json` 的首跑写出腿有两处：扩展壳 `vvProject.ts`（命令 verilogViz.initProject）与桌面壳 `protocol.rs::init_project_at`（W3／R409 起），
运行期**两壳⛔ 有人读它**：`project.json` 在 `src/`／`extension/src/`／`src-tauri/src/` 现读只有写出点与「无需初始化」状态文案——
**#148 已裁决（2026-10-25）＝声明档口径**：零读者是设计现况而⛔ 缺陷，接线随首个真消费者（compileProfiles/阶段二），
负普查尺钉在 `extensionHost.test.ts`（接线那天它会红＝提醒同批改本档 §B 行／§5 条5／本处三处口径并撤尺）。
那两份都按**严格 JSON** 读：`shared/apiOverlay.ts` 的 `JSON.parse` ↔ 桌面 `gates.rs` 的 `serde_json::from_str`。
两颗小不对称都在"两边一致"那一侧：`api.grants.json` 两壳都先剥 BOM（两颗同名的折叠器头部：`shared/apiGrants.ts::foldApiGrants` ↔ `src-tauri/src/gates.rs::fold_api_grants`），而 `api.json` 两壳都⛔ 剥＝带 BOM 整份拒。
抄进注释的下落＝沿用默认账，那句「api.json 解析失败：沿用默认账」进 `status` 回包的 `override.rejects`
（形状＝`src/lib/host/desktop.ts` 的 `OverlayReadout`；`narrowed` 照旧 `false`＝#122 说的那颗口径）。
⚠ **这两份档各有三态，⛔ 两态**（R435／#204）：**查无此档**（照默认账走，静默常态）／**读到**（按档判）／
**在场而读不动**（权限、占用、IO 错、拿目录挡在那颗路径上）。第三态的下落＝`present:true` ＋ `readError` 一句带路径的事实
＋ `narrowed:false`（这一轮工程写下的收窄**没生效**，屏幕上要说出来），⛔ 折成"没有那份档"。
方向律与 `approval_required` 同族：**收窄只许因明说的理由失效，⛔ 因"我没读到"失效**。
判"什么算查无此档"只有一颗主人＝`shared/fsReadState.ts::isFileAbsent`（认 `FileNotFound`／`EntryNotFound` 两码），
桌面那一半认 `std::io::ErrorKind::NotFound`；两壳的第三态构造器＝`overlayUnreadable`／`grantsUnreadable` ↔ `gates.rs` 两颗读取腿。
`readError` 空手时交 `null` 而⛔ `undefined`（后者会让那颗 JSON 键整个消失＝两壳键集分岔）。
证人＝`tests/unit/apiOverlay.test.ts`（分类器＋两颗构造器＋两壳调用点）・`tests/unit/extensionHost.test.ts`（注入 `NoPermissions` 的行为格＋可读那颗对照臂）・
`gates.rs::overlay_three_states_separate_absent_from_unreadable`／`grants_three_states_separate_absent_from_unreadable`。
**唯一收注释的那份＝格式主人是编辑器的那颗**：`.vscode/settings.json` 允许注释、尾逗号与 BOM，
两壳都按编辑器的规矩读它——桌面自 R200／#147（`src-tauri/src/protocol.rs` 的 `strip_jsonc`），
扩展壳自 R262／#158（`shared/jsonc.ts::stripJsonc`，同一批输入两壳逐字交回同一颗值＝成对判据
`shared/jsoncFixtures.json`：TS 半颗在 `tests/unit/jsonc.test.ts`，Rust 半颗在 `jsonc_matches_shared_fixtures`）。
⚠ 那颗档在扩展壳有**两个读者而分工不同**：值仍由宿主的设置 API 答（它按作用域折过，含用户级），
原文只用来数"用户写了哪颗程序认不下的键"——宿主的 API 只登记在册的键，拼错那颗它⛔ 说出来。
两种"没读到"⛔ 折成同一颗：整份是注释／一个字没写＝**没写东西**（照默认走、⛔ 报"读不成"，
证人＝`a_settings_file_of_only_comments_is_not_read_as_broken`），写了而解不开＝`sourceKind:"unreadable"`＋那句带行号的原因
（行号对得上原档靠"剥注释时把换行留在原处"，`settings_json_with_editor_comments_still_takes_effect` 同钉 `"a//b"` 这种**字符串里的 `//`** 必须原样交回）。


产品账现读全册 95 颗；总数以 `extension/api/vv-api.defaults.json` 的 `tools` 键集为准。

```jsonc
// ① 产品账：extension/api/vv-api.defaults.json（验它的是 extension/schemas/vv-api.schema.json）
// 现读（2026-11-27）：schemaVersion 0.3.1／apiVersion 0.1.0／tools 95 颗（顶层 `sources` 那颗 R209／#136 摘掉了：零读者）
//                     surfacesGlobal {ui:true, rpc:true, mcp:true, cli:false, doc:true}
//                     （`doc` 是 R200／#140 补的那颗：画布文档通道那条线）
// 条目必填四颗 perm／sideEffects／surfaces／ref；另七颗可选 requiresApproval／returns／description／timeoutMs／maxConcurrent／idempotent／since
{
  "schemaVersion": "0.3.1", "apiVersion": "0.1.0",
  "surfacesGlobal": { "ui": true, "rpc": true, "mcp": true, "cli": false, "doc": true },
  "tools": {
    "fs.delete": { "perm": "file-write", "sideEffects": "file-write", "surfaces": ["ui", "mcp"],
                   "ref": "verilogViz.deleteFile", "requiresApproval": true, "since": "0.2.0",
                   "returns": "ok:true" },
    "compile.compileAndShow": { "perm": "process", "sideEffects": "process", "surfaces": ["ui", "mcp"],
                                "ref": "compile.compileAndShow", "idempotent": false, "since": "0.1.0",
                                "returns": "via:'activeEditor'|'path'" }
  }
}
```

```jsonc
// ② 工程收窄档：.vv/api.json（验它的是 extension/schemas/vv-api-overlay.schema.json）
// 只许写这几颗，且只会收紧：surfaces 与默认账取交集（⛔ 扩面）、requiresApproval 只加严、timeoutMs/maxConcurrent 取 min（R208/#121 起有消费点：MCP 桥超时分档＋每工具并发帽，经 sys.listTools 行交给 agent）、surfacesGlobal 只关不开
{
  "kind": "api", "schemaVersion": "0.3.1",
  "surfacesGlobal": { "mcp": false },                                  // 闸②（surfaces 那一道的总闸）：整台端点关掉（部分写合法）
  "tools": {
    "fs.delete":              { "surfaces": ["ui"] },                   // 出厂 ["ui","mcp"] ∩ ["ui"] ＝ ui
    "host.importLegacyData":  { "surfaces": ["rpc"] },                  // 出厂 ["rpc","mcp"] ∩ ["rpc"] ＝ rpc
    "compile.compileAndShow": { "timeoutMs": 120000, "maxConcurrent": 1 }
  }
}
```

- **固有属性四颗（`perm`／`ref`／`sideEffects`／`returns`）归产品，⛔ 出现在工程档**：运行期整份拒绝并 warn（`apiSurface.ts` 的 `INTRINSIC`），schema 里也先让编辑器红（overlay 那颗 `not/anyOf`）。
- 工程档里写**第五颗⛔ 认识的字段**（`surface` 少个 s、`timeouts`，或旧稿教的 `ioSchema`）：R176 之后逐颗点名「忽略（⛔ 整份拒绝）」，经 `sys.selfCheck.override.rejects` 到调用方——⛔ 再让用户带着"我已经裁好面了"的错觉跑一天。
- 旧稿那三颗字段在代码里⛔ 存在，各自的后继：`ioSchema` → `returns`（R173② 落定，回值形状进契约并由 26 枪真回包对着比）、`uiCommand` → `ref`、`headless` → `surfaces` 里的 `cli` ∧ `surfacesGlobal.cli`。
- 审计⛔ 在这一档配置（产品账顶层现读⛔ `audit` 字段）：账落 `.vv/audit/trace-YYYY-MM-DD.jsonl`，工程未 `initProject`（无 `.vv/`）＝通道静默。



### 9.2 工具命名与描述纪律



- id 语法 `<domain>.<verb>`；domain 词表封闭 `{bindings, circuits, compile, fs, graph, host, project, res, sim, sys, user}`（这份名单⛔ 带第二颗数：域集＝契约 `tools` 的前缀集现算，在册 id 全落在这些前缀里；2026-10-22 现读八域，2026-11-04 §2.3 的 `graph.read` 上桌后现读添一颗 `graph`，2026-11-06 #13 P3-a 的 `user.*` 上桌后现读添一颗 `user`，2026-11-17 R502 的 `sim.*` 上桌后现读添一颗 `sim`；R250/#176 的 `sys.exec` 落**既有** sys 域——`shell` 新域要过这颗词表的 minor 评审，没插队）。⚠ 旧稿那份 `{circuit, project, bindings, compile}` 带着⛔ 存在的单数 `circuit` 且缺四域（`fs`/`res`/`sys`/`circuits`），照它写收窄的人一律吃编辑器红——已作废。增词走协议 minor 评审（防同义漂移：remove/delete/destroy）；这颗词表与三颗 schema 的 pattern 由 `tests/unit/contractSchemas.test.ts` ① 档四向对账钉住，漂了当场红。

- 每工具**必答四颗**（＝`vv-api.schema.json` 的 `required` 现读）：`perm`（枚举 `read | file-write | config-write | process | net`，**与 sideEffects 同词表**——读面 `read`+`none`/`read`+`process` 等，⛔ 两套粒度并存；v0.3.1 勘误：旧稿混用 `read/write/fs-write`，纪律章自身违例，作废）、`sideEffects`（`none|file-write|config-write|process`）、`surfaces`、`ref`（锚回命令面板／dispatch 那颗 id，＝旧稿 `uiCommand` 槽的真身）。另七颗可选：`requiresApproval`、`timeoutMs`/`maxConcurrent`（工程档可调只收紧，⛔ 放宽；R208/#121 起经 `sys.listTools` 行交给 agent——桥那侧超时分档/每工具并发帽吃它们，写小了 `sys.selfCheck` 的 `narrowed` 也照实说收窄）、`idempotent`、`since`、`description`、`returns`。

- **读操作必须 `sideEffects:none` 如实**；写操作 `idempotent`（可重放标志）默认 false。

- `returns` 那一栏只说两件事：顶层键名＋枚举字面串。文法 `` | ``＝分下落、`|`＝并集、`?`＝可选、`+`＝条件键、裸写＝整值类型。主人在 `shared/returnsShape.ts`（射程就这一句：⛔ 装整份 JSON Schema），四颗读者共用同一份口径（`sys.listTools`／`sys.describeTool`／MCP 广告描述／`docs/API_REFERENCE.md`），52 颗声明由 `tests/unit/contractReturns.test.ts` 三档钉：①完备＋可解析 ②同名异型白名单 ③**26 枪真回包落进声明的某一格**。失败⛔ 在这一栏表达：一律抛 `ToolError`——R177 之后连"名字消毒后为空"那种**调用方实参错**也带因说清，⛔ 再被执行器折成"工具内部炸了"（`HANDLER_ERROR`）。



### 9.3 `apiVersion` 演化（能力轴）



- `since:<ver>` 记录工具加入版本；删除/语义变更=**major** bump + `removed:{ id:"x", replacedBy:"y", since:"0.2.0" }`；端点与 consumer 校验 min 版本（`API_INCOMPATIBLE` 码）。

- 与 `schemaVersion` 正交的硬证场景：graph 文件形状不动（schema 不变）但 `bindings.complete` 行为扩展（apiVersion minor）→ graph 声明 `"requiresApi": ">=0.1.0"` 即可，⛔ 互绑。



### 9.4 授权三闸（端点收窄）



一次调用要同过下面三道闸，任一不过 → 错误码 + **审计仍记被拒**（编号含义见下一段那条串号）。

⚠ **本节编号＝对外说明书那一条串号**（`docs/API_REFERENCE.md` 卷首那句「闸序」与 `sys.describeTool` 的 `blockers` 同一串：`① 登记 → ② surfaces → ③ 档案 → ②′ 实参 → ④ 审批`；**① 登记**与 **②′ 实参**两档本节不单列，只在下面那句求值序里出现）。旧稿这里自成一串 1/2/3，而 §9.3 那颗 `surfacesGlobal` 的注释与 §10 那句"两半分开报"又各自给**端点那道闸**编过号（一处按串号首位、一处按第二位＝同一颗闸在这份档里两个号）——照着"首位＝端点"去读 `blockers` 的人会把拒因归错道（`API_NOT_REGISTERED` 查无那颗工具 ≠ 端点没开）。R228／#127 收口＝**一份档一条号**；这条歧义由 `tests/unit/gateNaming.test.ts` 的 ⑤⑥ 两格守。

- **② surfaces／端点**——`surfacesGlobal` 文件级总开关（例如未接线前 `mcp:false`）∧ 工具自身 `surfaces` 数组：不含该端点＝**硬拒绝**（`API_SURFACE_DENIED`），⛔ 发审批请求；
  ⚠ **读取时机＝每一发决策现读**（R242／#174，与上面闸③同一口径）：桌面把生效账重折在每一发决策头上
  （`protocol.rs::Rpc` 支路・`doc_line_closed`・`status`・`mcpserver.rs::handle_line`／`describe_tool`／`self_check` 共六发），
  扩展壳刷在两颗决策漏斗上——`executeTool` 头上 `await refreshApiContract(context)`（盖住 ui/rpc/mcp 三条线＋预演＋姿态读数）・
  `customEditors.ts` 文档通道那两颗写面各刷一发（那条线⛔ 走 `executeTool`，#140 登记的那两发）。
  工程写下 `surfacesGlobal.doc=false` 之后，**画布下一次保存即被拒**，⛔ 重启窗口、⛔ 重开画布
  （旧形状＝扩展壳只在 activate 折一次，桌面拒而这边照写盘＝同一份工程两壳两张脸）。
  证人：`tests/unit/apiOverlay.test.ts` ⑧（接线锚：颗数 1＋2・且刷在问闸**之前**・旧出口 `loadProjectApiOverride` 已摘）・
  `tests/unit/extensionHost.test.ts` 的「R243（#174 行为格）」（rpc 线两向＋预演总闸/工具级两维）・「#174（R243）」（画布两向）・
  `mcpserver.test.rs::bridge_rereads_the_overlay_file_on_every_call`（桌面同一发数在**同一颗进程**里两向都现读）。
  ⚠ 一颗分工要说准：**门开不开**（`startMcpBridge` 读当时那份账）仍是开机定，与桌面那根命名管同法；
  本条管的是**每一枪让不让打**。

- **③ 档案（grants）**——调用方档案授权：域 B `.vv/api.grants.json`（✅ 可选提交）声明 `profiles`（`reviewer`=只读集，`builder`=+写集），每颗**调用方身份**绑定一 profile。⚠ 身份词表＝`shared/apiGrants.ts` 的 `SUBJECTS`＝**`ui`（扩展壳画布 webview）／`agent`（两壳的 MCP 桥，传输层钉死）／`desktop`（独立桌面 App 的人面线）**，⛔ 端点名（R200 束2／#130）。上一版这里写的是「某 MCP 连接／某 CLI 进程」（`mcp:<serverId>`／`cli:<proc>` 两种形状）——那两种全仓⛔ 生产者：照文档写下的档案一条都⛔ 会被取到（闸③静默 fail-open），而照真相写的 `agent` 反被 schema 判非法。schema 的 `propertyNames` 与两壳运行期字面量由 `tests/unit/apiGrants.test.ts` 和 `src-tauri/src/gates.rs::grant_subject_vocabulary_has_one_owner` 两头钉相等。**与 §10.2 agent 侧 grants 同文件同闸**（端点无特权）。
  ⚠ **读取时机＝每一枪现读**（R240／#116 余下半）：桌面在 dispatch 头上调 `gates::grants_effective`（`protocol.rs::Rpc` 支路・`mcpserver.rs::handle_line`），
  扩展壳在 `executeTool` 头上 `await freshGrants(context)`，两壳同位置同读法——用户改完这份档，**下一枪就按新档判**，⛔ 重启窗口、⛔ 重新 activate
  （旧形状是扩展壳把折结果 cache 在 activate ⇒ 同一份工程两壳两张脸，而坏档那句告警只好写"请修好后再重启窗口"＝把产品承诺写成用户作业，
  撞 §15 卷首那条"请重启算缺陷"）。坏档（解析失败／形状不对）的两份句子从此共用一颗常量
  `GRANTS_FAIL_OPEN_TAIL`（两壳逐字同串，证人＝`gates.rs::grants_fail_open_sentence_is_the_ts_owner_verbatim`＋`tests/unit/apiGrants.test.ts` ④）。
  同族那一头（`.vv/api.json` 覆盖在扩展壳仍是 activate 一次性落定）＝ **#174，R242 结案／R243 补行为格**——
  两壳从此把"哪一刻的盘算数"钉在同一口径；这两行登记留着只为说明**为什么两道闸要同一条时机轴**（R240 现读・R242/R243 收口）。

- **④ 审批**——`requiresApproval:true`＝**暂停并发起审批**（宿主原生弹窗通道，§10.3）而非直接拒绝；人摇头或超时才落 `verdict:"denied"`（等人那顶帽的正本＝`src-tauri/src/approval.rs::APPROVAL_TIMEOUT_SECS`，R227 起两句文案与 agent 侧窗口都由它派生）。

**闸间顺序与不可降级性**：求值序与对外说明书同一条——**① 登记 → ② surfaces → ③ 档案 → ②′ 实参 → ④ 审批**（两壳均先判调用资格，再检查必填项；②′ 两壳同尺＝必填在场 ∧ 在场实参对 schema 声明的 `type`（#135 已收口，判据主人 `shared/apiProbe.ts::argTypeOk`）；范围／枚举两维两壳都⛔ 判，⛔ 代表完整校验）。前者不过⛔ 进入后者；审批只发生在闸④且仅当 ①②③②′ 已过。**profile 授权只能收窄、⛔ 放宽**工具的固有 `requiresApproval`/`sideEffects`——即「工具自述的固有风险属性是下限，档案只能更严」。



### 9.5 审计通道（跨阶段不变量——与 agent 引擎无关）



UI 手动执行也算一次调用：`{ traceId, ts, tool, subject, args(redact 规则), verdict: auto|approved|denied, result: ok|err(code), ms, configHash }` 行 JSONL。`configHash`=sha256(合并快照剔 secretRef)，trace 首行入记录，回溯「这次运行看到的配置」。审计文件本身 ⛔ 提交（§12.5）。

**落地读数（R154 阶段三收编后，正本＝`extension/src/apiAudit.ts` 的 `AuditLine`）**：字段实际是
`{ ts, traceId, tool, ref, subject, channel, verdict, ms, argsDigest, note?, configHash }`，与本节草案有三处出入，
以代码为准并各有一句理由：

- `verdict` 七值 `auto|approved|denied|error|surface-denied|not-registered|not-granted`（草案的三值分不出"哪道闸拦的"，
  而"被端点关"与"被档案关"要给的补救动作完全不同）；草案的 `result` 一槽⛔ 另立——`verdict` 已含错误面，`note` 放机读码。
- `subject`＝调用方**身份**（闸 3 按它放行）、`channel`＝**端点**（闸 2 按它放行）。⛔ 合成一颗：
  RPC 那条线上端点是 `rpc` 而身份是 `ui`，历史上这一格被写成通道名，拿账反推"谁能调用"必然推错。
- `tool` 只在"这颗确实登记了"时写名，未登记那行是 `null`（⛔ 把一个不存在的工具说成调用过）；`argsDigest`
  ＝键名+类型+字节数的形状摘要（⛔ 原值，整段电路 json 一字符不落账本）。
- **`note` 有两类读者，各钉一句**（#178 第一件）：拒的那一行装的是**机读拒因**（`[API_*]` 前缀那颗，见下条）；
  成的那一行此前一直是空串，现在 `sys.exec` 带一句**回退点**——`rollback head=<sha> dirty=<true|false|unknown>[ why=…]`，
  主人＝`shared/rollbackFacts.ts::renderRollback`（桌面镜像同吃 `shared/rollbackFixtures.json`，两壳逐字同串），
  由回包那颗 `rollback{head,dirty,why}` 折出（`rollbackNoteOf`／`rollback_note_of`），⛔ 有这颗的工具才说这句。
  ⚠ 射程：这句只说得出"这一枪之前仓库在哪"，⛔ 是回退网——程序⛔ 还原工作树（快照／undo＝§10.4 另役，产品话里写明了）。
  ⚠ 两壳落账面⛔ 同宽（既有口径，非本批引入）：扩展壳只对**开过户**（有 `.vv/`）的工程写账（`apiAudit::vvReady`），
  没开户时这一枪只有回包带那颗 `rollback`；桌面 `audit::log` 自己建目录，逐枪都写。
- **`traceId` 由执行器发号并回给调用方**（`ToolError.traceId`；RPC 回包带同串的 `trace`）：一次调用一个号，
  ⛔ 在落账侧现算——异步落账与同步抛错两路各取随机数＝调用方手里那串在账上查无此行。
  最坏情况下 agent 拿到的只有"被拒"两个字，凭这串能查到账上是哪道闸、什么实参形状、看的哪份契约（`configHash`）。
- **R165：拒单的"机读那一维"两壳同源**（§4#18 收口）。正本＝串首前缀 `[API_<CODE>] 正文`：
  扩展壳由 `ToolError.code` 生成（`dispatchAndReply` 另发 `code`/`hint`/`trace` 三键），
  桌面壳由 `protocol.rs::errf()` 构造、`failure_envelope()` 从**同一颗串**折出 `code` 一起 emit
  （⇒ ⛔ 两个主人：信封里那颗码是正文前缀的派生物，无前缀就⛔ 出现这一键，⛔ 造一颗 "UNKNOWN" 冒充分得出）。
  前端 `vscodeHost` 的 reject 把 `code`/`hint`/`traceId` 挂回 Error（`message` 逐字不变＝向后兼容）。
  证人＝`cargo test` 两臂 + `host.test` 一臂（含"没发键⇒键缺"反件）+ 漂移闸⑫（每条 `Err` 都走 `errf`、Rust 码集 ⊆ TS 词表）。
  ~~⚠ 桌面壳仍⛔ `hint`/`trace`——那两颗依赖账本，在册 R163-A。~~ **R200 现读更正**：两颗都已在发——
  `hint` 由 `protocol.rs::failure_envelope` 按 code 查 `gates::hint_for` 发出（#119，证人＝那格九码循环），
  `trace` 由 RPC 那支在 emit 前统一 `insert`（成功与拒单同一颗串＝人手里那串对得上账上那行）。这句此前挂着＝一颗 stale 的"仍欠"。
- **`configHash` 的两壳落地读数（R200／#128）**：上面草案那句"`configHash`=sha256(合并快照剔 secretRef)"里，
  **合并快照**这一半两侧一致、**sha256** 这一半只有扩展壳成立。正本＝`extension/src/apiAudit.ts::configHash`：
  canon＝`{apiVersion, surfacesGlobal, tools{id:{surfaces, perm, sideEffects, requiresApproval}}}`（工具 id 排序）整串 sha256／64 hex，**每调重算**（⛔ 长度位之类的变更哨兵——恒等于定值，恰在契约热更新时骗账本）。
  桌面（`src-tauri/src/audit.rs::config_hash` + `gates::canon_contract`）**吃同一套字段名册**，折成 FNV-1a 64 位／16 hex——
  ⛔ 为它拉 `sha2`，也⛔ 手写 sha256 去冒充对方的串形（要复刻 `JSON.stringify` 的 undefined 键剔除与数字串形才可能对上，对不上还以为对上了＝一颗假绿）。
  ⚠ 由此得出一条读账的人必须知道的边界：**两壳那颗串⛔ 相等**，所以「同一份工程在两壳留下同一串」⛔ 成立；
  跨壳对账请比 `ts`+`traceId`+`tool`+`verdict`，别比 hash。两壳各有一句尺：`tauriMirror` ①-g 比**函数体内**的字段名册，
  cargo 那颗 `config_hash_is_stable_and_follows_the_project_overlay` 钉"契约一变本壳摘要必变"。
- **审计通道的"读不到账"有四张脸，桌面与扩展壳分法⛔ 同**（R184 立·R200／#117 补桌面那一半）：
  出口都叫 `{ready, pending, lost, lastError}`（扩展壳 `auditChannelState()`、桌面 `audit::channel_state()`，经 `status.audit` 交回），
  但扩展壳有内存缓冲（30 行/5 秒批量整写）而桌面**一枪一行直写**⇒那颗 `pending` 在桌面**恒 0**（同形⛔ 同义，别读成"缓冲坏了"）；
  `ready` 在扩展壳答"工程 `.vv/` 开户没有（没开户＝整条通道静默）"，在桌面答"账目录此刻在不在盘上"。
  丢账口径：扩展壳＝日档滚动超帽与缓冲超上限（写失败那批⛔ 记，因为行还在缓冲里）；桌面＝三颗失败脸各记**恰好一行**（建目录／开档／写行）。
  桌面第三张脸（`writeln!` 失败）本机造不出正件⇒登记**未验证**，只钉了源码形状那把尺。



### 9.6 与域 C 的既有纪律同源



写矩阵（§12.2）约束的「谁能写哪张表」与 API 层的 `perm/sideEffects` 表**同源生成**（同一注册表投影，⛔ 两处各列一份）：`.verilogviz.json` 写方三轨（绑定对话框/固化/写全）= `bindings.*` 工具族的实现体（现读三颗各管一件事：`bindings.complete`＝写全（audit+写全，已录入不覆）、`bindings.materialize`＝固化自动同名命中、`bindings.set`＝直写目录层单条，`part:null`＝删；旧稿这两颗 id `bindings.writeAll`／`bindings.writeOne` ⛔ 在册，那颗"按需补录"从没发生）——工具 id 域词表封闭 `{bindings, circuits, compile, fs, graph, host, project, res, sys}`（§9.2 那份名单，颗数挂契约），⛔ 另起 `config.*` 域。



### 9.7 深度四档（R154 阶段三落地；给 agent 的"要多深就取多深"）

> ⚠ 三套编号各管一条轴，⛔ 混用：本节 **D0–D3＝信息深度**（取多少）；
> `AGENT_PRODUCT_ARCHITECTURE.md` §3.6 的 **T0–T3＝权限/风险档**（能不能做、做坏了怎么退）；
> 同一文档 §3.x 的 **L1–L7＝架构层**（代码住在哪）。本节刻意用 D 前缀就是因为后两套已经把 L/T 占了。



同一套能力按**深度**分四颗只读工具，agent 按问题大小选一颗，⛔ 一进门就倒全表（上下文是最贵的预算）：

| 档 | 工具 | 回答的问题 | 关键读数 |
|---|---|---|---|
| D0 | `sys.listTools` | 「这里有什么」 | 全部工具的 id/标题/描述/参数 schema/契约属性（浅档，一颗一条） |
| D1 | `sys.describeTool` | 「这一颗我能不能打、怎么打」 | registry 卡 + 契约卡 + **闸前预演**（`blockers` 逐条说出是哪道闸）+ 该工具最近 5 行账 |
| D2 | `sys.selfCheck` | 「这套 API 现在整体能不能用、哪道闸在拦、拦了去哪查」 | 契约规模与端点开关、registry∧契约**双向**漂移、工程覆盖载入结果、授权档案在不在跑及其告警、审计通道三张脸＋当日 verdict 统计与最近拒单、可选 `probe` |
| D3 | `sys.readAudit` | 「把账本原文给我」 | 日档最近 N 行（帽 200，⛔ 整账倒给 agent） |

三条纪律（各配了变异臂，见 `bin/C5/bench_c5_agent_tiers.py`）：

1. **预演⛔ 执行**：D1/D2 的 `probe` 照 `executeTool` 的硬序把①登记 ②surfaces ③grants ②必填 ④审批**判一遍**，
   ⛔ 调 handler ⇒ 零副作用（预演不能变成"先打一枪看看"，那是最坏情况下的第二次事故）。
2. **闸②两半分开报**：`surfaceOpen=false` 必须同时说清是**总闸**（`surfacesGlobal`，放开 agent 的产品开关）
   还是**这颗工具的 surfaces 没这条线**——两种情况的补救动作完全相反，合成一句会把人支使去改错的文件。
3. **挂账⛔ 算故障**：`drift.registeredOffContract`（契约在说谎＝真故障）与 `drift.pendingHandlers`
   （契约已上账而 handler 未收编＝状态）是两颗读数；把后者也计入 `verdict`，自检会恒响而没人再看它。

诊断工具在契约里把 `surfaces` 声明成 `ui`／`mcp`／`cli` 三面，但**这三面的"到得不到"⛔ 是一种形状**：`rpc` 连声明都没有（`dispatch` 只认 `host.` 前缀那九颗，加也到不了）；`cli` 是**声明得出、闸认得这颗名、`sys.describeTool` 也答得出"按 cli 线判"，唯独⛔ 那道门**——两壳⛔ 任何把调用方折成 `cli` 的生产者（#180，逐面的读数由 `contractSchemas` ⑥ 现算）。⚠ 上一版这里只把 `rpc` 标成"到不了"、把 `cli` 混在"挂在三条端点上"里说＝照这句翻 `surfacesGlobal.cli` 会做一次次没有效果的配置动作（#150 那族"目录话发给 agent"的另一副脸）。
今天 agent 仍进不来，是因为 `surfacesGlobal.mcp:false` 这一颗总闸——**放开＝改契约一行**，这正是统一层的杠杆点。


## 10. ★ 阶段三 · agent 系统（两分支中立，细节延迟定稿）

### 10.1 分支 A · VS Code 宿主能力（Chat Participant / Language Model API / MCP 客户端）



- **宿主治理，我们不落盘**：模型选择与密钥、订阅计费、prompt 安全策略均属宿主；`.vv/` 下 **⛔ 出现 `providers/models/任何 key`**（v0.2 §9.3 在本分支整体作废）。

- **工具暴露**＝把阶段二 api.json 的 `mcp:true` 子集实现为 **MCP server（stdio）**；用户侧注册在 `.vscode/mcp.json` = **域 D**，协议文档只做对齐说明与校验提示（如读它、提醒未注册），⛔ 拥有它。

- 自定义 participant 的引导文件（instructions/prompt 模板）归域 D（`.github/` 或官方位置），我们只消费。

- 审计/授权闸沿用 §9.4/9.5；当前两壳的 MCP 连接统一绑定 `agent` 身份，不按连接分配独立 subject。



### 10.2 分支 B · 自建编排（LangGraph 族）——本节是其协议落点



```jsonc

{ "agent": {

    "engine": { "name": "langgraph", "runtime": "python3.x+sidecar | js-in-host", "version": "" },

    "graphsDir": ".vv/agent/graphs",

    "checkpoint": { "backend": "sqlite", "path": "${paths.agentDir}/checkpoints.db", "retentionDays": 30 },

    "models": { "default": "<provider>:<model>" },

    "grants": { "profile": "builder", "budgetPerThread": { "maxSteps": 40, "maxToolCalls": 80, "wallMs": 600000 } }

} }

```



- 仅列**接口面**字段（引擎/图目录/checkpoint 后端/模型别名/预算引用）；表内数值为占位说明 ⛔ 契约，立项时按实测重定（v0.2 的 checkpointer TTL 细节、9.7 并发数字即此理由下放）。

- 模型密钥走 `secretRef: "vv.provider.<name>.apiKey"`（§10.3），sidecar 经宿主 RPC 取 SecretStorage；`providers` 全表在本分支部署（放 `.vv/env.json` 的 provider 端，⛔ project.json），与分支 A 的模型治理彻底两路、互不引用。

- **声明 vs 资产**：`project.json` 的 `agent` 段是**引擎接线声明**（engine/graphsDir/checkpoint 路径/grants 引用）——不复制图内容；`.vv/agent/graphs/*.json` 是**图定义资产**——不声明引擎参数。二者单向引用（声明指向目录，资产不回流），读取序＝先解析 `agent` 段拿 `graphsDir` 再装载图。

- graph 注册表（节点 `task:"tool:<id>"` 引用 §9.1、非法引用 `API_TOOL_UNKNOWN`、审批链=同 §9.4 三闸）概念沿用 v0.2 §9.2，定稿于本分支立项。



### 10.3 分支公共不变量（现在就锁，防未来返工）



不管哪条分支：**工具=api.json、授权三闸、审批流（VS Code 原生弹窗通道）、审计格式、configHash 快照、engine 选择存 `runtime.json`（会话级）** 六件套跨分支同文——它们是阶段二交付物，阶段三只是“接端点”。



## 11. 合并策略（修订：分域、⛔ 一条链混三套）



- 域 A：VS Code 原生合并（用户→工作区），扩展经 `getConfig` RPC 下发；`configChanged` 即时。

- 域 C：目录链（近层胜），§5。

- 域 B（project/env/runtime/api）：project+api **工程基线** → `${env}` 注入（替换期）→ runtime 覆盖（⛔ 回写）。

- 域 D：宿主自决，我们只读不改写（对齐性校验除外）。

- 跨域同键＝冲突诊断 §8；数组：默认替换、显式 `"merge":"append|unique"`；`secretRef` 永不合并成真值。



## 12. 迁移、写入与演化纪律



1. **幂等迁移器**：v0.x→v0.y 每步可重入，检测文件头标记；迁移前 dirty git 状态**拒绝并提示 commit**（扩展侧纪律同源：⛔ 代提交并行改动）。

2. **写矩阵与锁**：project/api=编辑器或迁移 CLI（agent 工具 ⛔ 直接写，必经 `requiresApproval` 端点）；域 C=固化/写全/审计三轨；`.lock` + 原子 rename 前 `expectedSchemaVersion` 比对（阶段三多进程前提，阶段一无竞争也要装）。

3. **schemaVersion 硬规则（⚠ 现状＝⛔ 实现，见下条）**：major 无迁移器＝红；读到更高 major＝硬红引导升级；`apiVersion` 不兼容同报。
   ⚠ **R200／#144 现读**：这两条硬规则**两壳都⛔ 实现**——`shared/apiOverlay.ts::foldApiOverlay` 与 `src-tauri/src/gates.rs` 只做 `apiVersion = 工程的 ?: 内置的`（⛔ 比较、⛔ 红、⛔ 引导），`schemaVersion` 同样只被"可写键名册"校验（写错字段＝整份拒，与版本号无关）。⇒ 今天写 `{"apiVersion":"9.9.0"}` 的工程会被**照折**，界面与 agent 都⛔ 被告知"这份档声称的能力本程序认⛔ 得"。另一条：内置契约的 `apiVersion` 现读是 **`0.1.0`**（`extension/api/vv-api.defaults.json:3`，`schemaVersion` 为 `0.3.1`），**"major 才红"在 0.x 下永不触发**＝即使照那句话实现也是颗死规则 ⇒ 修法按"比内置版本新就点名"判，⛔ 只比 major（#144 里写清了取哪一维与为什么⛔ "整份拒绝折回默认"——默认账比工程档**宽**，退回默认＝把用户显式关掉的闸门重新打开＝安全回退）。

4. **`$schema`**：仅作编辑提示，校验通道=jsonValidation fileMatch（§4）。

5. **`.vv/.gitignore` 内容即规则表**：`env.json`/`runtime.json`/`audit/`/`agent/checkpoints*`/`cache/` 忽略；`project.json`/`api.json`/`api.grants.json`/`agent/graphs/` 提交；扩展首次 ensure 生成，⛔ 要求用户手写。



## 13. 与现有系统的映射 & 冗余裁定史



### 13.1 映射表（现状真源）



| 现有 | 协议 |

|---|---|

| `sandboxFiles.ts`/`gateSystem` 绑定链与三工具 | §5（协议=其文档化+schema 化） |

| dispatch RPC ×9 + commands ×25 + 两套右键 | **§9 三面雏形，阶段二收敛对象；⛔ 新发明平行层**（RPC 计数以 `dispatch.ts` case 表 ⇔ `vscodeHost` `rpc()` 对账为准，见 `tests/unit/vscodeShell.test.ts`；`listSandboxTree` 已改原生树⛔ 非 RPC） |

| `contributes.configuration` verilogViz.* | 域 A（v0.2 §7.1 现状表延续） |

| webview `settingsStore` | **已收＝域 A 的影子内存**（片 5 起⛔ 再持久化；活接口五个，正本 `src/store/settingsStore.ts` 文件头——旧写"迁域 A 或 runtime"是待办，现已落地）。⚠ **X25（2026-10-18 修）**：这条"真源在域 A"过去只有**编译侧** `CanvasApp` 接上，`.djs` 编辑器只取了 `bindings.policy` ⇒ 生产包里沙盒的唯一入口（`doc.html`）整块忽略用户改的 `verilogViz.sandbox.*`（现读证据＝关掉 `autoStartSim` 后画布仍自己跑）。证人：`tests/unit/sandboxHostConfig.test.ts`（两颗入口都落店 + 晚到配置的补做守卫）与 `tests/qc-paused.cjs`／`tests/qc-realuser.cjs`（dist 的 doc 入口上成对判「不起仿⇒不传播」vs「默认⇒传播」）。⛔ 未真机核实的一半：真宿主 `cfg.get('sandbox.*')` 读到 settings.json 并向 custom editor 广播 `configChanged` 这一条只有壳里能判（见 FILESYSTEM_CHECKLIST 的点验单） |

| `src/lib/host/` 中立层 | §12.2/§10.2 边界的实现先例 |



### 13.2 冗余裁定史（三轮都犯过的病要留档）



- **v0.1 的病**：发明平行绑定结构/全硬件字段/user-workspace 第三轨。

- **v0.2 残留（本版裁定）**：§9 agent 把 langgraph 细节（providers/checkpointer TTL/并发预算数值/graph 节点全格式）写成第一期即入库的样——“提前发明无消费方字段”，与自身废除单自相矛盾 → 本版下放 §10.2“占位说明、立项定稿”；新增 **api/grants 等 `.vv/api.*` 文件不提前 create**（§3）；`meta.createdAt/updatedAt`、`workspace/user.json`、`partsDir` 等 v0.2 判定维持。

- **通例固化**：字段评审必答题——“哪个阶段、哪个消费方、今天跑不跑”；三问有一空缺即挂起，进 §13.3 待办档（新增本节）。



### 13.3 待消费确认清单（挂起字段登记）

`compileProfiles` 形状（阶段二后）、agent.graphs 节点 schema（分支 B 立项）、`checkpointer.retentionDays`/预算数值（分支 B 实测）、`telemetry`（无人提就删）、`scopes:["workspace"]` 细化（MCP 接真后）。**分支 B 立项必答清单（v0.3.1 登记，外部评审 P0/P1/P2 落点——立"必答问题"，⛔ 提前物化成 schema）**：graph `state.channels` 带 `reducer`（append/merge/replace）+类型+默认（checkpoint 恢复正确性前提）；节点级 `interruptBefore/After`（HITL）；`handoffs`+`maxHandoffs/onCycle` 防环；条件边参数化（`cond` 名 → path+expected，随首个复杂分支）；`staleAfterCommits` 定义钉死＝「checkpoint 创建时 graph 定义快照（configHash+graphHash）与恢复时对比」⛔ 按提交数猜；`engine` 拆 `mode(embedded|sidecar)×transport(stdio|http)`；废弃周期 `deprecatedSince/replacement`（§9.3 已有 `removed+replacedBy`，够用以至挂起）。



## 14. 示例（按阶段瘦身；示例文件 ⛔ 诱导超前创建）



### 14.1 阶段二末的样子（真实最小态）

```jsonc

// .vv/project.json —— 无 agent、无 compileProfiles、⛔ 任何 `bindings` 键（绑定真源只在域 C）

{ "schemaVersion": "0.3.0", "kind": "project", "$schema": "./schemas/vv-project.schema.json",

  "paths": { "outDir": "build" },

  "resolution": { "maxDepth": 8, "allowSelfReference": false } }



// .vv/api.json —— §9.1 实例（即阶段二主体）

// 域 C 样例 —— §5.2（根表+一层精控两条）

```



### 14.2 仅分支 B 才出现的（示意）

```jsonc

// .vv/project.json 的 agent 段——仅自建路线，值全为占位（§10.2）

{ "agent": { "engine": { "name": "langgraph" }, "graphsDir": ".vv/agent/graphs",

             "checkpoint": { "backend": "sqlite", "path": "${paths.agentDir}/checkpoints.db" } } }

// 分支 A（VS Code 宿主）路线：此段与整个 .vv/agent/ ⛔ 出现；注册在 .vscode/mcp.json（域 D）。

```



## 15. 实施路线（阶段×面×闸）



| 顺序 | 交付 | 闸门 |

|---|---|---|

| ① 现在可做 | `vv-bind/vv-project` schema + `jsonValidation` 挂载 + `.gitignore` 规则表 | 对现存 `.verilogviz.json` 全量试校验（零行为改动） |

| ② | 诊断归一：bindingErrors→§8 码进 Problems（`api` 源新增两码） | vscodeShell + 新格 |

| ③（阶段一收尾） | webview 旧 UI localStorage `settingsStore` 的退役/映射 | r8/r22 波及回归 |

| ④ 启动 | **api.json 注册表**=现 RPC+commands 的收敛投影：dispatch 与命令清单**同源生成**（三面共用注册表；UI 投影与 RPC 投影各一函数） | RPC 对账格升级（9 颗 ↔ api.json 双向相等，对账面 ⛔ 三处各写） |

| ⑤ | 审计通道 `audit/`（UI 手操也记）+ approval 桥（宿主弹窗） | 新格：审计行 schema/闸拒即记 |

| ⑥ 阶段三分岔 | 立项会议定分支；分支 A → MCP server 投影 + mcp.json 文档；分支 B → §10.2 agent 段 + graphs 落盘 | `API_TOOL_UNKNOWN/CONFIG_STAGE_SKIPPED` 两格 |

| ⑦ 二期档案 | 硬件工具链随首个消费者 | §7.2 条件 | |



## 16. 版本



- 协议版本：**v0.3.1**；修订日期：2026-10-16；状态：**待评审草案**。

- **评审修订（一致性补丁，2026-10-16）**：①审计落点 `.vv/agent/audit/` → **`.vv/audit/`**（与 §9.5「跨阶段不变量、与 agent 引擎无关」对齐，`.vv/agent/` 回归分支 B 专属）——§3/§9.1/§12.5 三处同步；②§9.4 补齐**闸间顺序与不可降级性**（求值序 1→2→3，审批只在闸 2 且 1/3 已过；profile 只能收窄不放松固有风险属性）；③§3 补 `api.grants.json` 行（二期尾·可选提交）；④`resolution` 从 `bindings.defaults` 命名空间**提升为 `project.json` 顶层**（§5.5/§14.1），杜绝与域 C `bindings` 真源的命名混淆；⑤§5.2 标注 djs/gate=画布部件、v/sv=编译闭包实现；⑥§10.2 补「声明 vs 资产」单向引用关系；⑦§9.6 工具 id 归口 `bindings.*` 词表，废除游离的 `config.write`。

- v0.3 变更摘要：①按“迁移→统一 API 层→agent”路线把协议**从空间三分域改为三域+时间轴**（§3 阶段列/§1 反超前铁律/`CONFIG_STAGE_SKIPPED`）；②新增 §9 API 层枢纽章——dispatch RPC 与 contributes 命令**定性为三面收敛对象而非平行发明**，能力契约/`apiVersion` 演化/三闸授权/审计跨端点一次锁定；③§10 agent 重写为 **VS Code 宿主 / 自建两分支中立**，宿主治理面（模型/密钥/prompt）**不落我们 JSON、域 D 化**，自建细节降级占位；v0.2 的 providers 明细、checkpointer 全字段、预算数值下放二期分支 B（登记 §13.3），§7.2 再延一档（“定稿时机＝API 层稳定后”）。

- 不变的东西：绑定权威链语义（§5 全文与 v0.2 同）、域 A/B/C 边界裁决、原子写/锁/演化铁律、密钥 secretRef 原则。