# `user.*` 自建分析工具机制（方案 A）— 可执行落地清单

> 日期：2026-11-05　性质：纯设计稿（零产品代码改动）　上位稿：`docs/MCP_DEEP_ANALYSIS_DESIGN_2026-11-04.md` §4
> 目标读者：实现线。每一项给「规格 → 验收判据」，判据尽量可反向自证（改坏实现必须变红）。
> **发布闸**：F1（stream-json 翻译层）＋F2（MCP 调用上屏）不齐，本机制不发布（上位稿 §4.5）——API 可以先做，功能默认关。

---

## 0. 范围与双壳落点

| 壳 | 落地形态 | 批次 |
|---|---|---|
| 扩展壳 | 全量（沙箱＝Node `vm`） | 第一落点 |
| 桌面壳 | 内置常开口径（上位稿 §2）⇒ **必须跟进**：`user.installTool/runTool/listTools/rollbackTool/uninstallTool` 五颗进 `DESKTOP_TOOLS`；沙箱运行时二选一——(a) 内嵌 QuickJS（`rquickjs` crate，推荐：无 Node 依赖、内存/指令帽原生）；(b) 复用前端 webview 的 `vm`（桥转发，改动面大，不推荐） | 上位稿 §2.3 梯队节奏，不抢 P0/P1 读面与分析族的批 |
| 契约 | `vv-api.defaults.json` 加五行（surfaces 先只开 `mcp`） | 与扩展壳同批 |

会话级（ephemeral）先行，工程级（`.vv/tools/` 落盘）后半批（上位稿 §4.4）。本清单按**工程级全集**写，会话级＝同一套语义砍落盘（差异在 §8.4 单列）。

## 1. 交付物与目录约定

```
<工程根>/.vv/tools/
  <name>/                      # name 匹配 ^[a-z][a-z0-9]{0,31}$
    v1.0.0/
      tool.mjs                 # 脚本本体：export function run(input, api)
      tool.json                # manifest（§2）
    v1.1.0/ ...
    current                    # 纯文本一行＝当前版本号（如 "v1.1.0"），回滚只动它
```

- `.vv/` 与既有 `audit/`、`snapshots/`、`logs/` 同根同级（`src-tauri/src/audit.rs:166` 等先例）；`.vv` 未开户时的行为与审计同风：落盘失败如实报，⛔ 静默内存化（工程级）。
- **验收判据 A1**：安装两版后 `current` 指向最新；目录结构与上图逐层对拍（台架断言存在性与 `current` 内容）。

## 2. manifest（`tool.json`）JSON Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["name", "title", "version", "inputSchema", "returns", "selfTest"],
  "additionalProperties": false,
  "properties": {
    "name":        { "type": "string", "pattern": "^[a-z][a-z0-9]{0,31}$" },
    "title":       { "type": "string", "maxLength": 60 },
    "description": { "type": "string", "maxLength": 500 },
    "version":     { "type": "string", "pattern": "^v(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)$" },
    "inputSchema": { "type": "object" },
    "returns":     { "type": "string", "maxLength": 300 },
    "perm":        { "const": "read" },
    "selfTest": {
      "type": "object", "required": ["input", "expectShape"],
      "properties": {
        "input":       { "type": "object" },
        "expectShape": { "type": "object" }
      }
    }
  }
}
```

- `perm` 只许 `read`——自建工具**永远没有写面**（上位稿 §4.3）；声明他值＝`SCHEMA_INVALID`。
- `expectShape`＝返回 JSON 的「形状样例」：逐键存在＋类型相等即过（值不比），与 `shared/returnsShape.ts` 同判据（复用，⛔ 另造形状语言）。
- **验收判据 A2**：缺 `selfTest`／`perm:'write'`／`name:'Graph.read'`（撞内置名不区分大小写）／`name:'sys.x'`（撞保留前缀）各造一档，全部 `SCHEMA_INVALID` 拒装且 hint 指人话。

## 3. 沙箱边界规格

| 边界 | 规格 |
|---|---|
| 运行时 | 扩展壳：Node `vm.createContext(frozenSandbox)`，`timeout:5000`；桌面壳：QuickJS 等价（指令计数帽 1e8＋内存帽 64MB＋wall 5s） |
| 全局对象 | 冻结的浅白名单：`{input, api, JSON, Math, Object, Array, Map, Set, Number, String, Boolean, Date, RegExp, Error}`；**没有** `require/import/process/fetch/XMLHttpRequest/WebSocket/globalThis/self/window/Function/eval/setTimeout/setInterval/Promise`（同步语义：run 必须同步返回；返回 thenable＝`USER_TOOL_FAULT`） |
| 静态扫描双保险 | 安装时对 `tool.mjs` 全文跑禁词正则：`\b(require|import|process|fetch|globalThis|Function\s*\(|eval\s*\(|constructor\s*\[|__proto__|child_process|execSync)\b`；命中＝拒装 `FORBIDDEN_TOKEN`。运行时再一层：上下文里根本没有这些绑定——**扫描是闸，无绑定是墙**，单过一层不算漏 |
| 输入 | `input`＝`{graph: GraphSnapshot, params}` 深拷贝注入（`structuredClone`），GraphSnapshot＝`graph.read` 同款 JSON（与 §3 分析族同一内核产物，复用率 100%） |
| 输出 | `structuredClone` 出；>64KB＝`TOO_LARGE`；非 JSON 可序列化（环/函数/BigInt）＝`USER_TOOL_FAULT` 带原因 |
| api 表 | 只读纯函数：`api.readGraph(path)`（等价 graph.read，受同帽）、`api.kernels.{unionFind,bfs,scc,topoLevels}`（与 §3 内核同一份实现）、`api.hash(s)`。**没有任何写/IO/进程能力** |
| 资源帽 | wall-clock 5s（`TOOL_TIMEOUT`）；输入图 20k 节点帽（与 graph.read 同）；调用方 `params` 深拷贝后 >1MB＝`TOO_LARGE` |

- **验收判据 A3（逃逸探针，逐条一档）**：脚本内尝试 ①`this.constructor.constructor('return process')()` ②`globalThis.process` ③`import('fs')` ④`fetch('http://x')` ⑤`while(1){}`（超时）⑥返回 `Promise.resolve({})` ⑦返回含 BigInt 对象——①–④报 `USER_TOOL_FAULT`/`FORBIDDEN_TOKEN`，⑤`TOOL_TIMEOUT`，⑥⑦`USER_TOOL_FAULT`；每档断言**回包里没有任何宿主对象泄漏**（回包可 `JSON.stringify` 且不超帽）。
- **验收判据 A3-b（反向自证）**：台架里把冻结白名单换成普通对象，探针①必须成功——证明探针真的咬得住沙箱配置，之后改回。

## 4. 五颗 MCP 工具逐颗规格

统一：surfaces=`["mcp"]`、`sideEffects` 见下行、契约错误信封 `{ok:false,code,message,traceId,hint}`、审计逐枪进账（§7）。

### 4.1 `user.installTool`（写面，HITL）

| 项 | 规格 |
|---|---|
| args | `{name, script, manifest, ephemeral?}` |
| 闸序 | manifest schema 校验（§2）→ name 撞内置名册/保留前缀（`sys./fs./host./compile./graph./res./bindings./circuits./project./user.`）→ 禁词扫描（§3）→ **selfTest 真跑**（§6）→ 落盘 `.vv/tools/<name>/<version>/`＋写 `current`（同版本已存在＝`ALREADY_EXISTS`，先 uninstall 或 bump） |
| perm/sideEffects | `config-write`；**requiresApproval:true**（每次安装一张卡，§5） |
| returns | `{ok:true, installed:'user.<name>', version, sha256, ephemeral}` |
| 验收判据 B1 | ①全流程绿档：`.vv/tools/` 目录目录＋`current`＋回包 sha256 与文件实算一致；②selfTest 坏档：拒装且**目录零残留**（台架断言 `.vv/tools/<name>` 不存在——⛔ 半截安装）；③审批卡拒绝：`NOT_APPROVED` 且零残留；④同名同版本重装：`ALREADY_EXISTS` |

### 4.2 `user.runTool`（只读，不逐枪问）

| 项 | 规格 |
|---|---|
| args | `{tool:'user.<name>', params?:object, graphPath?:string}`（graphPath 缺省＝调用方显式给；⛔ 隐式上下文，与 MCP_CONNECT §四-2 同纪律） |
| 闸序 | 名册查（无＝`API_NOT_REGISTERED`，hint 给 `user.listTools`）→ params 过 manifest.inputSchema（不合＝`BAD_ARGS` 带哪颗键）→ 沙箱装配（§3）→ 同步跑 → 输出克隆＋帽 |
| perm/sideEffects | `read`/`none`；**requiresApproval:false**（安装那次点头已覆盖；语义写进契约 description） |
| returns | `{ok:true, tool, version, result, basis:{graphPath, graphSha256, scriptSha256}}` |
| 验收判据 B2 | ①回包 basis 双哈希与盘上实算一致；②params 缺必填键：`BAD_ARGS` 带键名；③跑超时：`TOOL_TIMEOUT`；④卸载后：`API_NOT_REGISTERED`；⑤`current` 指针被手工改成不存在版本：`TOOL_VERSION_MISSING` 诚实信封（⛔ 静默落到随便哪版） |

### 4.3 `user.listTools`（只读）

| 项 | 规格 |
|---|---|
| returns | `{ok:true, tools:{name, title, version, versions:string[], installedAt, source:'project'|'session', scriptSha256}[], scope:'user-registry'}` |
| 验收判据 B3 | `sys.listTools` 输出里 user 族单列 `scope:'user-registry'` 段（与 `desktop-registry` 同风）；**user 族不进 smoke.cjs 名册断言**（名册钉的是内置 39 颗——断言脚本读数照旧） |

### 4.4 `user.rollbackTool`（写面，免审批）

| 项 | 规格 |
|---|---|
| args | `{name, to}`；动作＝`current` 改写为 `to`（必须在 versions 列表内，否则 `NOT_FOUND`） |
| 免审批理由 | 回到的是**人已在安装卡看过的那份**（scriptSha256 账上有）；写进契约 description |
| 验收判据 B4 | ①回滚后 `user.runTool` 跑的 sha256＝目标版；②`to` 不存在：`NOT_FOUND`；③反向自证：把「校验 to 在版本表内」摘掉，传幽灵版本必须能滚过去（红）——证明校验真在 |

### 4.5 `user.uninstallTool`（写面，HITL）

| 项 | 规格 |
|---|---|
| args | `{name}`；动作＝删 `<name>/` 整目录＋名册摘行 |
| perm | `config-write`，requiresApproval:true |
| 验收判据 B5 | ①卸载后目录消失、`user.listTools` 无此行、`user.runTool` 报 `API_NOT_REGISTERED`；②卸载正在 ephemeral 会话注册的工具：同语义只摘内存行；③审批拒：目录原样 |

## 5. HITL 安装卡 facts（approvalFacts 同款扩展）

- 走既有 `approval.rs::facts_for` 模式：**桥上只送事实，句子归前端 `t()`**，facts 与扩展壳同吃一份 fixtures（`shared/approvalFactsFixtures.json` 模式，新档 `userToolFactsFixtures.json`）。
- facts 形状：`{kind:'userToolInstall', name, version, scriptBytes, scriptLines, sha256Head12, declaredInputs:string[], selfTestSummary:{inputBytes, expectKeys:string[]}, fullScriptAvailable:true}`；卡面必须有「查看脚本全文」展开钮——**人看的就是要跑的那份，⛔ 摘要代替**。
- **验收判据 C1**：facts 与 fixtures 逐键对拍（两壳同吃）；卡面渲染带全文入口（桌面卡台架断言 facts 携带 `scriptBytes>0` 与 `sha256Head12`）。

## 6. selfTest 拒装流程（防"写错却看似能跑"第一闸）

1. 沙箱按 §3 装配，`input`＝`{graph: manifest.selfTest.input.graph ?? 内置最小黄金图, params: manifest.selfTest.input.params}`。
2. 真跑一枪（同 5s/64KB 帽）。
3. 输出对 `expectShape` 做 returnsShape 判据（逐键存在＋类型相等）。
4. 任一失败＝拒装：`{ok:false, code:'SELFTEST_FAILED', message:<哪颗键不合/异常摘要 160 字>, hint:'改脚本或 expectShape 后重装'}`，**目录零残留**。
- **验收判据 D1**：①expectShape 多写一颗键→SELFTEST_FAILED 带该键名；②selfTest 内部超时→SELFTEST_FAILED（⛔ TOOL_TIMEOUT 混词）；③反向自证：把形状比对改成恒真，坏 expectShape 能装上（红）——证明比对真在跑。

## 7. 审计行形状（复用 trace jsonl）

- 每枪 `user.runTool`：`tool='user.<name>'`、`ref='user-tool'`、`subject=agent`、`argsDigest` 照旧只记键名形状，**`note='sha256:<scriptSha256 前12>'`**；安装/回滚/卸载同账（channel=mcp）。
- 「谁在何时跑了什么版本的什么」五元组＝ts/traceId/tool/note/argsDigest，一查即得。
- **验收判据 E1**：跑一枪后读 `.vv/audit/trace-*.jsonl` 末行：五字段齐、note 前缀 `sha256:` 且与 current 版实算一致；**argsDigest 不含 params 原值**（复用既有 argsShapeFixtures 判据）。

## 8. 版本、回滚、卸载、会话级语义

### 8.1 版本纪律
- 版本号 semver 三段，目录即版本史；同版本覆盖＝`ALREADY_EXISTS`（**内容变必 bump**——sha256 不同而同版本号也拒，防"同名同号两份内容"）。
- **验收判据 F1**：同版本号不同 script 重装＝`ALREADY_EXISTS`（两档：sha 同＝幂等拒、sha 不同＝冲突拒，hint 各说各话）。

### 8.2 回滚＝指针动作，零文件改动，幂等。
### 8.3 卸载＝整目录删；`.vv/tools/` 空目录保留（与 `.vv/audit` 同风）。
### 8.4 会话级（ephemeral）差异表
| 维 | 工程级 | 会话级 |
|---|---|---|
| 存储 | `.vv/tools/` | 内存 Map（窗口关即无） |
| 版本史 | 全量 | 只留当前版（升级＝替换＋重新审批） |
| listTools `source` | `'project'` | `'session'` |
| selfTest/HITL/审计 | 全同 | 全同 |
- **验收判据 F4**：ephemeral 安装后重启窗口（台架模拟注册表清空）→ `user.listTools` 无此行、`user.runTool` `API_NOT_REGISTERED`。

## 9. 隔离与防污染既有工具面

- 硬前缀 `user.`：注册表层强制（name 不含前缀＝内部拼；manifest.name 自带 `user.` 前缀写法则拒——⛔ 双写）；撞内置名册（不区分大小写）或保留前缀＝拒装。
- `sys.listTools` 分段：`desktop-registry`／`user-registry` 各自 scope 标，agent 一眼分得开"厂制"与"自建"。
- **验收判据 G1**：装一颗 `graph.read`（大小写变体 `Graph.Read`）＝拒装；`sys.listTools` 对拍：内置 39 颗原位，user 族全部带 `origin:'user'`＋scope 分段在场。

## 10. 验收判据总表（DoD 汇总，全部要进台架）

| 编号 | 判据 | 反向自证 |
|---|---|---|
| A1–A2 | 目录约定＋manifest schema 拒装族 | A2 每档 hint 人话断言 |
| A3/A3-b | 沙箱逃逸探针 7 档＋白名单解冻自证 | 解冻后探针①必须成功 |
| B1–B5 | 五颗工具全流程 | B1③审批拒零残留；B4③版本校验真在 |
| C1 | facts fixtures 两壳对拍 | 删一颗 facts 键必红 |
| D1 | selfTest 拒装三态 | 形状比对改恒真必红 |
| E1 | 审计五元组＋原值不入账 | 与 argsShapeFixtures 同判据 |
| F1/F4 | 版本纪律＋会话级语义 | 同号不同内容必须拒 |
| G1 | 防污染：撞名拒装＋名册分段 | smoke 名册读数不变（39 颗原位） |
| H1 | **发布闸**：F1/F2 未验收前，五颗工具在契约 surfaces 里不开 mcp（只 `rpc` 内测），验收后翻面 | 翻面前 `sys.listTools`（mcp 面）不见 user 族——台架断言 |

## 11. 实施切批（与上位稿 P3 对齐，5–8 人日）

| 批 | 内容 | 依赖 |
|---|---|---|
| P3-a（2d） | manifest schema＋install/run 两颗（会话级 only）＋selfTest＋B1/B2/D1 台架 | §3 分析族内核（api 复用）已绿；F1/F2 已验收（发布闸 H1 前只做 rpc 面） |
| P3-b（1.5d） | list/rollback/uninstall＋版本纪律＋B3–B5/F1 | P3-a |
| P3-c（1.5d） | 工程级落盘 `.vv/tools/`＋A1/F4＋设置面板清单页（名字/版本/来源/摘除钮） | P3-b |
| P3-d（1d） | 审计 note＋facts fixtures＋逃逸探针全档（A3/C1/E1/G1）＋发布闸 H1 翻 mcp 面 | F1/F2 验收通过 |
| P3-e（1–2d，可后置） | 桌面壳五颗 Rust 镜像＋QuickJS 沙箱（上位稿 §2.3 梯队口径） | P3-a..d 绿；成对 fixtures 两壳同吃 |

---

## 12. 明确不做

- 自建工具写面/网络/子进程能力——永不开放（要这些走 `sys.exec` 逃生舱，上位稿 §4.2 方案 C）。
- 跨工程共享市场/仓库——无 registry 概念，工程级＝本工程 `.vv/tools/` 内的事。
- 方案 B 通用 DSL（上位稿 ❌ 项，不复议）。
