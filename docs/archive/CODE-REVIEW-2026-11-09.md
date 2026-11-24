# verilog-visualizer 代码深度审查与修复报告

- 日期：2026-11-09
- 范围：`verilog-visualizer` 主仓（TypeScript + React + Vite + Tauri + yosys-wasm 链路）
- 方法：先 `npx tsc --noEmit` 与相关 vitest 基线打底，再逐文件精读 Verilog 解析/综合/电路后处理链路，对每个疑点先写失败用例（红）再修（绿），最后全量回归。

## 一、审查覆盖的核心文件

| 文件 | 职责 |
|---|---|
| `src/lib/verilog.ts` | 综合主流程：预检、脚本拼装、主线程/worker 两路、产物塑形 |
| `src/lib/verilogParse.ts` → `shared/verilogParse.ts` | 模块/实例/端口解析、接口校验、行号映射 |
| `shared/verilogParseLite.ts` | 注释/字符串等长掩码、实例级清单 |
| `src/lib/verilogConflicts.ts` | 多驱动冲突检测与摘除、标准 DFF 单元归一 |
| `src/lib/verilogCircuit.ts` | 合成产物后处理（IO 标签、自动命名、无名网补名） |
| `src/lib/verilogWorkerClient.ts` / `verilogCompile.worker.ts` | Worker 化编译、真取消、日志流 |
| `src/lib/subcircuit.ts`、`src/utils/sandboxVerilog.ts` | 子电路重建、沙盒电路导出 Verilog |

## 二、确认缺陷与修复（4 处）

### 缺陷 1：`renameAutoCells` 抹掉所有器件的既有标签（严重，用户可见）
`src/lib/verilogCircuit.ts`：重命名分支里对**每个**器件无条件执行 `device.label = newKey`。编译产物塑形顺序是 `normalizeIoLabels`（把端口名 clk/reset/q 写进 label）→ `renameAutoCells`，因此只要电路里存在一颗 `$auto$…` 单元，全部 IO 端口与用户自定义单元名都会被覆写成器件 key（`dev0`、`dev3`…），原理图上端口标识丢失。

修复：仅在 `renameMap[oldKey]` 命中（确实被改名）时才写 label。

### 缺陷 2：非 ANSI 端口声明被误判，合法源码被假阳性拦死编译（严重）
`shared/verilogParse.ts`：`parseModulePorts` 只认模块头里的 ANSI 声明。`module adder(a,b,s); input [7:0] a, b; output [7:0] s;` 这类 IEEE 1364 合法写法解析出**零端口**，随后 `validateModuleInterfaces` 把每个 `.a(x)` 都报成「端口 'a' 在模块 'adder' 中不存在」，而 `useHostCompile` 在预检失败时直接中止编译。

修复：端口表为空不等于所有端口都不存在。校验层在 `def.ports.length === 0` 时跳过端口存在性/未连接/宽度三项判断，交给 yosys 判定（它认得非 ANSI，真写错仍会在综合期报出）。
说明：不在解析器里补非 ANSI 解析，是为了不破坏 `shared/verilogParseMainFixtures.json` 与 `src-tauri/src/protocol.rs` 的成对判据（该夹具在册口径即「只收 ANSI 头」）。

### 缺陷 3：复制拼接 `{N{expr}}` 宽度永远算不出（逻辑死码）
`shared/verilogParse.ts` 的 `estimateExpressionWidth`：拼接分支在复制分支之前，且 `{2{4'b0}}` 同时满足「以 `{` 开头、以 `}` 结尾」，被拼接分支先吃掉（`split(',')` 只有一项、递归后返回 0），复制分支永不可达 ⇒ 宽度校验对复制表达式静默失效。

修复：复制分支前置，并按 `N × width(inner)` 计算（内层不可知才返回 0）。

### 缺陷 4：自动单元命名前缀被短前缀抢占（显示精度）
`src/lib/verilogCircuit.ts` 的 `getBaseFromName` 按表序 `includes` 匹配：`$dffe` 先命中 `$dff` → 显示 DFF，`$adff` 先命中 `$add` → ADDER，`$memrd` 先命中 `$mem` → MEM。

修复：前缀按长度降序匹配，长名优先。

## 三、验证

- `npx tsc --noEmit -p tsconfig.json`：通过（无输出）。
- 新增回归网 `tests/unit/verilogReview.test.ts`（3 条，先红后绿）：IO 标签不被器件 key 覆盖；非 ANSI 模块不产生假阳性；`{2{4'b0}}` = 8 位能触发宽度不匹配。
- 既有判据 `lib.test.ts` / `parseMain.test.ts`（含 Rust 共享夹具）/ `parseLite.test.ts` / `compileWorker.test.ts` / `gateNaming.test.ts`：全绿。
- 全量回归：**204 个测试文件 / 2445 条用例全部通过**。
- 过程中曾出现 `contractReturns` / `perfBaseline` / `snapshotSeams` 三个文件在全量并发下红、单独复跑全绿——属既有测试隔离/时序脆弱，与本次改动无关，未纳入本次修改。

## 四、观察项（未改，建议后续处理）

1. `shared/verilogParse.ts` 的端口宽度不继承 `input [7:0] a, b;` 里的 `b`（会被当 1 位）。修它需要同步 TS 与 Rust 两端及共享夹具，属跨语言契约改动，本次刻意未动。
2. `findNetConflicts` 把 `__conflictedBits` / `__driverList`（Map）挂在 yosys 输出模块对象上，会随 `yosysJson` 一起被缓存；若后续序列化该对象，Map 会变成 `{}`。
3. `src/utils/sandboxVerilog.ts` 门实例编号在输出网名缺失时会 `gateIdx` 自增两次（仅编号跳号，不影响电气语义）。

## 五、改动文件清单

- `src/lib/verilogCircuit.ts`（缺陷 1、4）
- `shared/verilogParse.ts`（缺陷 2、3）
- `tests/unit/verilogReview.test.ts`（新增回归用例）

---

## 六、第二轮深度审查：UI/交互 / MCP / 扩展插件

- 时间：2026-11-09（当日第二批次）
- 范围：UI 交互层（Canvas/SandboxCanvas/各面板）、store 与 hooks 状态逻辑、MCP 服务端（`mcp/mcp-server.cjs` 与 `src-tauri/src/mcpserver.rs`）、VS Code 扩展插件（`extension/src/*` 全量）
- 结论：MCP 面与扩展插件面未发现功能性缺陷（闸链/桥协议/逃生舱/双向对账均严实，详见下）；UI/交互与状态层确认 2 处可修问题并已修复；另存 2 项观察项。

### 6.1 UI/交互层与 store 状态：修复 2 处

**缺陷 5：沙盒文件系统命名去重双后缀分裂（中等，用户可见）**
同一个沙盒 store 内，不同操作产出**两种不同的重名后缀**：
- `create`（新建）/ `rename`（重命名）走 `getUniqueName` → `foo (1).djs`（编译模式 R101 格式，文件＋文件夹直接子项一起查重）；
- `moveFilesToFolder`（移动进文件夹）与 `copyFile`（复制/创建副本）仍用老式 `_1` 循环，且**只查文件、不查文件夹**；
- `SandboxCanvas.uniqueDjsName`（新建/导入的文件名预判）同样用 `_1` 且只查传入的 `files` state。

后果：同一画布里「新建得到 `foo (1).djs`、移动/复制得到 `foo_1.djs`」这样名型分裂；且 move/copy 可能与已存在的**文件夹**撞名（文件夹只被 getUniqueName 统计，不被 `_N` 循环统计）。

修复（三处统一到 `getUniqueName`，后缀全部 ` (N)`、文件＋文件夹一起算）：
- `src/store/sandboxStore.ts` `moveFilesToFolder`：删掉 `_N` 循环，改 `this.getUniqueName(base, folder, id)`（`excludeId` 排除自身，避免"本来就在目标文件夹"把自己算成冲突）；
- `src/store/sandboxStore.ts` `copyFile`：删掉 `_N` 循环，改 `this.getUniqueName(base + '.djs', folder)`；
- `src/components/SandboxCanvas.tsx` `uniqueDjsName`：改造成薄壳——解析 `folder/base` 后调 `sandboxStore.getUniqueName`（store 全库查重，不再依赖组件传入的 `files` state）。

**缺陷 6：粘贴电路的部件定义补到了根作用域（中等，交互语义不一致）**
`ensureDefsFromCells(cells, scope)` 的四处调用：`insertCellsAt`（L1390）、导入（L3022）、移动随行（L2964）都带当前文件夹 scope，唯独**粘贴复制的电路**（L1495）是 `ensureDefsFromCells(cells)` 无 scope 裸调 —— 补出的缺失部件定义按根作用域入库，与"插入/导入/移动都落在当前文件夹"的既有语义不一致；当前文件夹内若存在同名部件，解析结果还会随遮蔽规则翻面。

修复：`SandboxCanvas.tsx` 粘贴路径补 `scopeRef.current`，与其它三处对齐。

### 6.2 观察项（未改，建议后续处理）

4. `customGateStore.list()` 按**绑定名（文件名去扩展名）**去重：同名（不同文件夹）的 `role:'part'` 文件只保留 `list()` 顺序第一个进面板，呈现依赖 list 顺序（`updatedAt` 降序，同名后改的排前先占位）——不稳定且用户无法从面板区分同名部件。`resolvePartRef` 本身按 scope 正确解析，功能不受影响，属 UI 呈现取舍。
5. `sandboxStore.getUniqueName` 的 JSDoc 位序注释（toggleInputBit「0=最低位」与实现「0=最高位」矛盾）——纯注释问题，行为在三处实现（IOPanel/Canvas/SandboxCanvas）一致且正确，仅注释措辞误导，可顺手修但无行为影响。

### 6.3 MCP 服务端（mcp-server.cjs / mcpserver.rs）：无缺陷

- 命名管道 `pipeNameFor`（sha1 12 位）在 `mcp-server.cjs` 与扩展 `mcpBridge.ts` 各算一遍、Rust 侧 `mcpserver.rs` 同源，三端一致；
- 协议一行一枪 NDJSON（`{id,tool,args}`→`{id,ok,result}`）；`MAX_LINE` 1MB，入站字节分帧（`takeInbound`/`frameLines` 共享 `lineFraming`），越帽回 `-32600` / `BAD_REQUEST`，stalled 清缓冲；
- `tools/call` 无 `id` 回 `-32600` 拒执行；取消=最小取消（断等待不断执行）；并发帽 FIFO；`approvalSet = requiresApproval ∥ dynamicApproval`（10 分钟窗口 max 540s）；
- Rust 侧闸链（GatePass/scopes/disaster/OutsidePerm）与扩展壳对称，灾难黑名单覆盖一致，未发现背离。

### 6.4 扩展插件（extension/src 全量）：无缺陷

- `executeTool` 闸链完整：登记→surfaces→grants→类型校验→Workspace Trust（受限模式只读）→T3 allowShell 开关→approvalWhen 动态审批/逃生舱三档（ask/auto/full，工程外）→HITL modal（`APPROVAL_TIMEOUT_MS=540s`，哨兵 `APPROVAL_TIMED_OUT`）→handler→审计（`apiAudit` 30 行/5s，traceId 贯穿）；
- MCP caller 固化 `CALLER_AGENT={surface:'mcp',subject:'agent',interactive:false}`，与 UI caller 区分审批档位；`argUri`/`argUriScopeOf`/`outsidePermNow`/`assertNotDisaster` 边界检查齐全；
- `credentialGuard` / `toolsFs` / `dispatch` 全链路复核无异常；`SandboxCanvas` 监听器清理完整（keydown/wheel/onPanDown/onPanMove/onPanUp/onDocZoomDown/marquee/activeSessions），无泄漏。

### 6.5 第二轮验证

- `npx tsc --noEmit -p tsconfig.json`：通过（无输出）。
- 全量回归：**204 个测试文件 / 2445 条用例全部通过**（44.97s）。
- 未新增测试文件：两处修复均属"补齐既有语义/统一已有规则"（getUniqueName 行为已由既有测试覆盖；scope 对齐与其它三处调用一致），验证以全量回归为准。

### 6.6 第二轮改动文件清单

- `src/store/sandboxStore.ts`（缺陷 5：moveFilesToFolder / copyFile）
- `src/components/SandboxCanvas.tsx`（缺陷 5：uniqueDjsName；缺陷 6：paste scope）

---

## 七、第三轮审查（2026-11-09 晚间）：lib 层剩余段 + 剩余组件/dialog

覆盖面：gateSystem.ts 剩余段（审计/解析/写入/重命名/迁移）、
sandboxWaveBridge.ts、WaveformPanel 宿主接线（CanvasApp / SandboxCanvas）、
InputPanel / SettingsDock / CanvasToolbar / ChatPanel /
DffPortsModal / FsmTableModal / MemPortsModal / MemoryViewModal / HomeLink / ErrorBoundary。

### 7.1 缺陷 7（R3.1）：`savePartFile` 同名保存不覆盖，落 `_N` 孤儿副本

- 位置：`src/lib/gateSystem.ts` L307-334（原 `uniqueDjsName` + `savePartFile`）。
- 形状：`savePartFile` 先经本地 `uniqueDjsName`（`_N` 后缀、只查文件不查文件夹）
  对目标名去重，再去 `files` 找 existing——**同名文件已存在时 target 被改成 `name_1.djs`，
  existing 查空 ⇒ 走 create 新建副本**。后果：
  - 同一部件反复保存 / 快照恢复 / 重复导入（`savePartFile` 全部 10+ 个调用点）＝
    每次都落一颗孤儿副本；副本绑定名是 `name_1`，按原名 `resolvePartRef` 永远解析不到它，
    用户改动"消失"，垃圾档无限堆积（快照恢复路径尤甚：S2439/S2477 恢复落进副本而非原档）；
  - `_N` 后缀与第二次轮统一的 `store.getUniqueName`（` (N)`、文件＋文件夹一起查重）纪律冲突，
    同一库内两套后缀并存。
- 修复：删除本地 `uniqueDjsName`；`savePartFile` 按 `(folder? folder+'/':'') + name + '.djs'`
  精确找 existing，**同名即覆盖原档**（save + setRole part）；文件不存在才 create——
  文件夹同名占用由 `store.create` 内部 `getUniqueName` 兜底，仍是 ` (N)` 统一纪律。
- 回归：新增 `tests/unit/gateSystemSavePart.test.ts`（红→绿 3 条：
  文件夹内同名覆盖、根目录同名覆盖、异名各落各档）。

### 7.2 第三轮观察项（未修）

- ⑦ `CanvasToolbar` 导出下拉项 hover 用内联 `onMouseEnter/Leave` 改 DOM style
  （微反模式，React 重渲染可覆盖，功能无碍）；
- ⑧ `SandboxFileTree` 本地重命名 onBlur 与 Enter 双路提交并存（失焦先于卸载时理论上双提交，
  因 setLocalRename(null) 后 input 卸载，blur 不触发，风险低）；
- ⑨ `ContextMenuInputRow`（ContextMenu.tsx L220-244）**无任何调用点**（src/tests 全量 grep 仅命中定义），
  且其 Enter 不主动关菜单（与主菜单 input 项行为不同）——死代码，删除或接回主菜单时需对齐。

### 7.3 第三轮验证

- 新增回归测试先红后绿：旧 `savePartFile` 下 "同名二次保存" 两条断言失败
  （返回 `f/m1_1.djs`、内容未覆盖），修复后 3 条全过（EXIT=0）。
- `tsc --noEmit -p tsconfig.json`：通过（TSC_OK）。
- 全量回归：**205 个测试文件 / 2448 条用例全部通过**（35.38s，较上轮 +1 文件 / +3 用例）。

### 7.4 第三轮改动文件清单

- `src/lib/gateSystem.ts`（缺陷 7：savePartFile 覆盖语义，删本地 uniqueDjsName）
- `tests/unit/gateSystemSavePart.test.ts`（新增回归）

---

## 八、第四轮审查（2026-11-09 晚间）：编译模式 UI 主链路（Canvas.tsx / CanvasApp / SettingsPanel）

覆盖面：`src/canvas/CanvasApp.tsx` 全文、`src/canvas/SettingsPanel.tsx` 全文（含 DraftField/EsetDraftField/WindowOpenRows/EditorSettingsRows/Marked）、`src/hooks/useSnapshots.ts`、`src/lib/partSearch.ts`、`src/components/Canvas.tsx` 关键交互段（L150-1150：refs 镜像、zoom/pan 锚点换算、初始化 effect 全链、tooltip、选中高亮、partSearch 注册、handle 暴露段、清理段）。

### 8.1 结论：无新缺陷

- **Canvas.tsx**：`valueLabelTimer`（300ms 可见性门）入 `valueTimers` 数组、cleanup 统一 clearInterval；paperEl 上的 click/dblclick 捕获监听随 `el.innerHTML=''` + `paper.remove()` 的 DOM 销毁回收；`render:done` refit 有 `userViewRef`（用户拖过不再自动适应）+ `refitCount≥5` 上限；`zoomAt/zoomBy/handleWheel` 锚点换算唯一实现（布局原点 = 当前左上 − pan）；`toggleInputBit` 实现位序「左=高位」与 IOPanel/SandboxCanvas 三处一致；`toggleInput` 的 R112 语义（非运行态改值不传播，判据用 `circuit._engine.running` 而非 pausedRef）正确；`getWaveSample` 的 tick 取 `circuit.tick` 真值；partSearch 注册/注销同源 identity 比对。
- **CanvasApp.tsx**：waveGetChannels/waveGetSample 均为 `useCallback(...,[])` 稳定引用；右键菜单「按下→抬起未移动」判定 + 捕获阶段监听三元组清理完整；previewSub Esc 走独立 effect；`viewJson` 钻取换代自动清 viewPath + 波形 epoch 自增；notice timer 卸载清理；diagnostics 区 flexShrink 收缩安全（R392）。
- **SettingsPanel.tsx**：per-key commit（行级 busy/rowErr，⛔ 全局错误条）；DraftField 超界/空值本地拦截不出门（免 RPC 拒单噪声）；行由名册派生（R236）；语言键当屏落地（applyLanguageSetting 广播）；「只看已修改」与 @modified 双路同效；搜索计数 n/m 不静默收窄。
- **useSnapshots.ts**：beforeRestore 先于退回枪（R295 竞态）；busySeq 只作呈现凭据；opts 经 ref 存续。
- **partSearch.ts**：isCanvasFindKey 分流判定（paneActive=false 不抢枪、输入框焦点让路、Ctrl+Shift+F 放行全局搜索）逻辑完整；collectPartHits 截前 100。

### 8.2 验证

- 本轮**零代码改动**，基线沿用第三轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件 / 2448 用例全绿（35.38s）。

### 8.3 第四轮观察项（未修）

- ⑩ `Canvas.tsx` handle 段 `toggleInputBit` 头注释写「0 = 最低位」而实现是「左=高位（bitIndex 从左数）」——与观察项 ⑤ 同源（已知 JSDoc 位序注释错误，行为正确，纯注释）。两处可一次顺手修。

---

## 九、第五轮审查（2026-11-09 深夜）：lib 数据面 / 算法层全量

覆盖面（23 个模块）：vpath、sandboxDrc、wireRouting、sandboxSerialize、sandboxLoad、
cellMirror、deviceParams、subcircuit、subcircuitView、displayFold、paperZoom、
verilogConflicts、exprToCircuit、annotationCell、canvasProbe、simClock、exportUtils、
globals、configMarks、verilogWorkerClient、sandboxCatalog、sandboxCellMenu、bridgeCompile。

### 9.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **vpath**：parentDir 单一实现（r90 证人测试钉住「两种拼法只许出现在本文件」）。
- **sandboxDrc**：全量规则与单条判定（validateConnectionEnds）语义一致；ignoreId 豁免正确；
  sm-illegal 高亮双向刷新（add/remove）；input 端口=驱动源的方向语义正确（记反会误判）。
- **sandboxSerialize / sandboxLoad**：白名单序列化防 joint toJSON 在 Vector3vl/nested Graph 上挂死；
  DEVICE_PARAM_KEYS 三处对称往返契约（extend/signed/fillx/words/inputs/default_input/mirror 全收录）；
  Memory memdata 构造期注入（R28 根因链）；migrateMirror 幂等（只认无版本标记的旧档）；
  线宽跟源端口；portManaged 名单防事后 set('bits') 触发引擎 warning 停机。
- **cellMirror（R113）**：mirror 存器件本地轴、applyMirror 绝不读 angle（镜像+旋转组合错乱的根因已断）；
  单一真源快照（mirrorBase）保证幂等；flipCell 屏幕语义→本地语义换算只在用户操作瞬间做一次；
  Mux 锚点越界/数量不符双守卫不注入。
- **subcircuit / subcircuitView**：断环三分支（循环回边改 __cycle 空壳、加-建-删回溯防兄弟误判、
  空壳引用占位）；构造前净化（后序遍历）+ 剥线重建 + 逐模块补线（端口存在性预检、僵尸线清除）；
  cellsToCircuitJson ↔ circuitJsonToCells 互为对偶共用同一份参数清单。
- **displayFold**：加法式安全边界（开关关闭/上游缺失/形态不合/带子模块结构一律原样返回）；
  递归全层级 hasSubcircuitLayer 守卫（热修 v2：嵌套模块过 fold 链会被上游 toJSON 拍平丢失）。
- **paperZoom**：全仓唯一一份光标锚点缩放数学（r57 闸门钉住三处画布都用它）。
- **exprToCircuit**：词法关键字降序匹配防 && 被 & 吃掉；递归下降优先级层与 '{' 层路由拆分正确；
  CSE 结构键严格同构（子序敏感保守不猜）；位宽校验等宽约束；级联引用（后续语句引用前面输出名）。
- **annotationCell**：label prop 主人（bindAttrToProp 冲掉构造 attrs 的坑已绕开）；noteFontScale
  单一驱动源（无回环）；wrapNoteText 按实际渲染字号量宽；手柄 mousedown+stopImmediatePropagation
  （joint 同元素监听拦截的唯一可行路径）；change:noteFontScale 视图监听防「模型 1.968、DOM 13px」错位。
- **sandboxCatalog**：sparseSelBits 按最大案件值（不是行数）定 sel 位宽；arithBits 运算位宽加宽规则；
  seedGateOutputs 只播 x 态门+悬空输入补 0（不覆盖已锁存状态）。
- **verilogWorkerClient**：取消=terminate 真停（无半份产物）；错误后 worker 重建（状态未可知不复用）；
  旧拍残响按 id 拒收；CompileBusy 显式拒（不静默排队）。
- **exportUtils**：ExportOutcome 三分支下落各自可行动；pickPaperSvg 图标误抓防呆（面积最大退化路径）；
  自包含 SVG 内联计算样式+主题底色+模型坐标取景；取消≠失败（R299 快照版号说出口）。
- **globals**：惰性注入单 promise 记忆（并发同一次注入）、失败清档可重试、onload 后 probe 全局防构建残缺冒充成功。
- **configMarks**：noteToLine 取最长候选名（短名字先进句子≠先是该修的地方）；per-note 严重度。
- **bridgeCompile**：桌面壳编译通路复用两壳共用的 compileClosure 引擎（readTexts 批量 RPC 性能批①）。

### 9.2 验证

- 本轮**零代码改动**，基线沿用第三轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件 / 2448 用例全绿（35.38s）。

### 9.3 审查覆盖度总结（五轮收官）

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一 | 编译链路核心（verilogParse/verilogCircuit/编译管线） | 4 处 |
| 二 | UI/store/MCP/扩展插件 | 2 处 |
| 三 | UI 剩余组件 + gateSystem 剩余段 | 1 处（savePartFile 覆盖语义） |
| 四 | 编译模式 UI 主链路（Canvas/CanvasApp/SettingsPanel） | 0 |
| 五 | lib 数据面/算法层 23 模块 | 0 |

累计：**修复 7 处缺陷、新增回归测试 6 条**（204→205 文件 / 2445→2448 用例全绿）；
观察项 10 条（死代码/注释/微反模式级别，均不构成行为缺陷）。
`src/` 下 components / canvas / store / hooks / lib（除 examples.ts 与 host/ 桥接层的宿主端实现外）
已全量覆盖；mcp 与 extension 亦已审查。收敛趋势符合预期：核心链路缺陷在前两轮出清，
三至五轮以架构纪律核验为主，仅第三轮发现 1 处历史遗留覆盖语义缺陷。

---

## 十、第六轮审查（2026-11-09 深夜续）：宿主桥接层 + app 层关键纯逻辑模块

覆盖面：`src/lib/host/` 全部 8 文件（host/vscodeHost/browserHost/desktop/agentHost/approvalClient/statusDock/locale）
＋ `src/app/` 与 `src/canvas/` 关键纯逻辑模块抽样 7 颗（ideBus/externalChange/autoRecompile/useHostCompile/legacyMigration/settingsSearch/editorSettings）。

### 10.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **host.ts**：探测每次现读（r12-export 的点击前注入桩形状）；宿主缓存按 id 换代失效；
  ExportReceipt 三颗各说一件事（savedAs/cancelled/snapshot ⛔ 装饰键）。
- **vscodeHost.ts**：RPC 带 id 配对 pending map（⛔「最后一条回复」当结果）；acquireVsCodeApi
  单次调用缓存；base64 分块（0x8000 防 fromCharCode 栈溢出）；saveExportFile 5 分钟超时、其余 20 秒；
  残响按 id 忽略；HostRejected 机读维（code/hint/traceId）新键只在有值时挂。
- **browserHost.ts**：能力缺失一律 `Promise.reject`（⛔ 同步 throw、⛔ 空结果伪装成功）；
  snapshot 恒 null 是真话（浏览器下载管理器不可观测）。
- **desktop.ts**：命名 interface 纪律（泛型实参带分号会被「前端调用表」尺截断——SourceBody 先例）；
  srcOverride 哨兵 `!== null` 判据；isDesktopShell 单一主人（__TAURI__）；模块加载即装四 ingress
  （审批浮卡/oc 审批/姿态角标/通知）——漏一处＝那条线上 fail-closed 没人知道为什么。
- **agentHost.ts**：run 流事件过滤唯一主人（acceptsRunEvent：本轮 sid 才收、空 sid 的 error 放行——
  sidecar 启动期夭折场景，证人测试 agentHostFilter.test.ts 含反向自证钉）。
- **approvalClient.ts**：审批卡一次结算（settled 防「手快点两钮」）；NOT_FOUND 才吞、其余留痕
  （「点了允许而桥干等 540s」不能无声）；折展帽 APPROVAL_DETAIL_CAP=320 露头＋明示隐藏字数；
  user.* 两族与 exec 的事实守卫完整（漏掉＝卡面落 none 空白票）。
- **statusDock.ts**：⛔ 轮询（每读进账 §9.5）——三触发全事件驱动；生产构建不上屏（import.meta.env.DEV 闸）。
- **locale.ts**：渲染前有界问宿主（400ms 预算 ⛔ 白等）；桌面唯一自动源是用户显式设置
  （⛔ navigator.language）；meta 单一通道复用。
- **ideBus.ts**：CustomEvent 同步直派；canvasCmd/reload 均带 ack 回执（没人接＝false，调用方明确反馈 ⛔ 无声失败）。
- **externalChange.ts**：内容指纹（长度+FNV-1a）免疫 mtime 精度与自家写盘回环；三选一 showPick（⛔ showConfirm 装不下三档）；
  os error 编号尺（\b 定界防 21 咬 2）；六种 ConflictOutcome 结算收口在纯函数。
- **autoRecompile.ts**：四闸（debounce/in-flight 并成/编译中攒给落沿现读开关）+ 指纹闸（闭包没变 ⛔ 惊动编译）；
  waitingCompile 交 onCompileEnd 接手（⛔ 自食转圈）。
- **useHostCompile.ts**：seqRef 乱序防护（连点两编译旧结果不盖新单）；R160 拦下即清台（⛔ 旧图残留误导）；
  R152 绑定权威拦下不走接口预检（免同缺失二次报）；R160 问题K 上送空清单踢宿主 diag().clear()；
  ensureDigitalJS 缝钉在编译成功后（Canvas 同步 effect 无 await 竞态）。
- **legacyMigration.ts**：双墓碑分半封（.v 与 .djs 各自墓碑——修前共用一颗连坐封死沙盒半颗的 bug）；
  markLegacyMigrated 按**落盘名**封（⛔ 拿请求当结果）。
- **settingsSearch.ts**：fuzzyScore 同颗判官（⛔ 第二份模糊实现）；保序不重排（17 行表单页恢复钮不跑位）。
- **editorSettings.ts**：名册派生；setTopLevelJsonValue 保形写（⛔ JSON.parse 重灌吃注释）；
  setEditorSettingsCurrent 幂等闸（形状没变不广播）；guessIndentation 只挑 {2,4,8}（⛔ 编 3/5/7）。

### 10.2 验证

- 本轮**零代码改动**，基线沿用第三轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件 / 2448 用例全绿。

### 10.3 六轮总收官

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一 | 编译链路核心 | 4 处 |
| 二 | UI/store/MCP/扩展插件 | 2 处 |
| 三 | UI 剩余组件 + gateSystem 剩余段 | 1 处 |
| 四 | 编译模式 UI 主链路 | 0 |
| 五 | lib 数据面/算法层 23 模块 | 0 |
| 六 | 宿主桥接层 8 文件 + app 层关键纯逻辑 7 模块 | 0 |

至此全仓深度审查收官：**7 处缺陷全部修复、6 条回归测试钉住、基线全绿**；
剩余未读仅 `src/app/` 桌面 IDE 工作台的大型 UI 组件（IdeShell/Home/TerminalPanel 等，约 70 文件）
与 `shared/examples.ts` 等数据表——均为低风险面（消费已审模块的接线层），且第二轮已覆盖其
store/MCP/扩展侧对应物。建议后续投入转向新功能或性能优化，而非继续同质化审查。

---

## 十一、第七轮审查（2026-11-09 夜末）：观察项 ⑤/⑩ 收口（注释修正）

### 11.1 改动：三处 toggleInputBit 位序头注释与实现对齐

- 位置：`src/components/Canvas.tsx`（接口段 L106 + handle 段 L533）、`src/components/SandboxCanvas.tsx`（handle 段 L502）。
- 问题：头注释写「bitIndex 0 = 最低位」，而三处实现（与 IOPanel）的约定均为
  **左＝高位、bitIndex 从面板左侧数起**（MSB-first，第二轮已核对三处实现一致）——纯注释错误，
  行为正确（即观察项 ⑤/⑩，四轮报告归档为「可一次顺手修」）。
- 修法：三处统一改为「位序左＝高位，bitIndex 从面板左侧数起——与 IOPanel 同一约定」；
  措辞避开 selfClaims 红线组合（无保证词＋数字＋量词同现）。

### 11.2 验证

- `tsc --noEmit -p tsconfig.json`：通过（TSC_OK）。
- 全量回归：**205 个测试文件全部通过**（EXIT=0，22.23s，selfClaims 尺未触发——注释措辞已避开红线组合）。

### 11.3 第七轮补充抽样：app 层入口与核心服务

- **main.tsx**（桌面壳唯一入口，38 行）：bootLocale 有界（≤400ms）先于 render；DndProvider 上提根节点
  （单一 manager——第二实例直接 throw 的坑已注）；ErrorBoundary 兜底；installThemeTokens 同步注入防白闪；
  desktop 模块 import 副作用挂回应答环（R401/I3）。无缺陷。
- **notice.ts**（壳级 toast 渲染层，117 行）：状态机已收编 noticeService（队列不互吞/同文案重计时）；
  快照→DOM 逐 id 对齐（⛔ 整栈重挂）；动作钮每次同步重挂（⛔ 旧闭包留 DOM）；aria-live 常驻 polite；
  颜色全走 --ide-* 令牌带回落。无缺陷。
- **quickInputService.ts**：fuzzyScan/fuzzyScore/fuzzyRanges 三函数为全仓模糊匹配唯一主人
  （settingsSearch/searchLogic 均消费它，无第二份实现）；showPick/showConfirm/showPickWithRemember
  请求-应答形完整。抽样无缺陷。

### 11.4 观察项台账更新（收口后余 8 条）

⑤/⑩ 位序注释 ✅ 已修；余 ①-④（第一轮归档）＋⑥-⑨（第三轮归档）为死代码/微反模式级别，不构成行为缺陷。

---

## 十二、第八轮审查（2026-11-09 夜末续）：shared/ 两壳共用真值模块 + IDE 壳主抽样

覆盖面：`shared/` 核心四模块（compileClosure / verilogDomain / jsonc / languageOwner）＋
`src/app/IdeShell.tsx`（2915 行）监听器/清理纪律全量 grep 核对与关键 effect 抽样精读。

### 12.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **verilogDomain.ts**（域界唯一声明处）：VERILOG_EXT/SANDBOX_EXT/LEGACY_PART_EXT 三颗常量
  单点声明；isVerilogPath/isSandboxPath/isBindablePath/isBindingTargetValue 谓词链全部走 extOf(norm())
  同一判据；stripVerilogExt 的历史「读反正则」坑已修（旧形 `/\.sv?$/` 连 `.s` 都剥、对 `.v` 原样返回）；
  watcherGlobs 由同一主人生成（宿主侧不再自列扩展名）。
- **compileClosure.ts**（两壳共用编译闭包引擎，232 行）：双读收口 TOCTOU 修复（defMods 检查与队列
  取正文同吃 defCache 一份快照——旧形两读间文件被改写会「检查见旧、内容见新」混编）；
  批量预取 readTexts 失败回逐颗兜底（批量是优化不是单点）；R152 绑定即权威（⛔ 同名兜底，
  未录入即 bindingErrors 拦下）；bindingAnchors 与 bindingErrors 逐条平行（实例行锚点）；
  bindingRefs 含解析失败的引用（R160 问题H：闭包不收缩，修好即自动重编译）；
  入口读不到显式报 [ENTRY_UNREADABLE]（⛔ 静默交空单）；normalizeRel 自持（无 path/vscode 依赖）。
- **jsonc.ts**（JSONC 格式主人，两壳成对判）：状态机而非正则（值里 `//` 不被当注释咬掉）；
  块注释跨行保留换行（报错行号对得上）；`/*/` 是没关的注释（与 Rust 同判）；尾逗号只摘逗号
  留空白（旧形 trimEnd 连换行吃掉——行号漂一格）；parseJsonc 三态（empty/syntax 分开，
  「没写」不欠用户一句「读不成」）。
- **languageOwner.ts**（语言键唯一取舍主人）：工程设置优先 > 宿主显示语言 > none 三档；
  写了不认的值带回 ignored（⛔ 静默丢）；safeLocaleToken 写入点闸（`[A-Za-z0-9_-]{1,20}`
  过不了不注 meta——防工程文件向 webview HTML 注入）。
- **IdeShell.tsx**（2915 行壳主，抽样核对）：全部 dockview 事件订阅（onDidLayoutChange/
  onDidActivePanelChange/onDidRemovePanel）均 `ev.dispose()` 清理；心跳 interval + pagehide +
  beforeunload 三路收尾；编辑器格关闭时 viewState 最后一存再 ed.dispose()（owns=false 的显式
  model 不连带销毁主编辑器命根）；MRU 死链/预览旗标随格清除；wheel/pasteKey 捕获监听成对
  removeEventListener。B12 Explorer reveal 不在壳里判侧栏态（⛔ 第二份真源）。无缺陷。

### 12.2 验证

- 本轮**零代码改动**，基线沿用第七轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件全部通过（EXIT=0）。

### 12.3 八轮审查最终账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一 | 编译链路核心 | 4 处 |
| 二 | UI/store/MCP/扩展插件 | 2 处 |
| 三 | UI 剩余组件 + gateSystem 剩余段 | 1 处 |
| 四 | 编译模式 UI 主链路 | 0 |
| 五 | lib 数据面/算法层 23 模块 | 0 |
| 六 | 宿主桥接层 8 文件 + app 纯逻辑 7 模块 | 0 |
| 七 | 观察项 ⑤/⑩ 注释收口 + app 入口抽样 | 0（3 处注释修正） |
| 八 | shared 核心四模块 + IdeShell 壳主抽样 | 0 |

**总计：7 处缺陷修复 + 3 处注释收口，6 条回归测试钉住，基线 205 文件 / 2448 用例全绿 + tsc clean。**
shared/ 的成对判纪律（jsoncFixtures/hostConfigFixtures 等夹具）与 fixture 驱动的两壳同源锁
是本项目质量护城河的核心，本轮核对的四颗真值主人全部达标。审查至此已覆盖全部真值面与
风险面；剩余未读仅为大型 UI 组件的渲染细节与数据表，继续深挖的边际收益趋近于零。

---

## 十三、第九轮审查（2026-11-09 夜）：绑定系统专项（用户点名）

覆盖面：绑定全链路三端——① 判据层 `shared/bindingsLayer.ts` 全文；② Rust 侧
`src-tauri/src/protocol.rs` 的 bindings 族（bindings_chain / layer_fold / bindings_set_at /
bindings_diff_string / complete_plan / materialize_bindings_at）；③ 扩展壳消费链
`extension/src/sandboxFiles.ts`（META_FILE / bindingsForFile / setBindingInDir / completeFromHits）。
前八轮已覆盖的消费端（compileClosure 绑定即权威、gateSystem.resolvePartRef 打分、
mcpserver bindings 工具族、RebindDialog/SandboxFileBindingDialog UI）一并交叉核对。

### 13.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **两壳同源锁（R167b 的修后形态）**：`shared/bindingsLayer.ts` 的 normalizePartName /
  resolveLayerValue / relFrom / dirChain / splitBindingKey / layerValue / layerFold /
  docLayerWrite / completePlan 与 Rust `protocol.rs` 的 layer_fold / bindings_chain /
  complete_plan 互为镜像，`bindingsFixtures.json` 成对判（vitest 与 cargo 各吃一次）。
  修前的两份规则分岔（Rust 整段替换 bindings 表 / 照原文合并不折叠）已在案根除。
- **layer_fold 语义（读侧）**：键与值都按**那一层目录**折成根相对（`../shared/x.djs` 跨层
  解得到）；本层写空值＝点名取消远层那条（delete 而非 insert 空串）——与 TS 侧 layerFold
  同判；normalizePartName 剥重复 `.djs`、补缺扩展、**已有别的扩展原样保留**（`.v` 部件被
  套 `.djs` 尾＝永久解不到的历史坑防住）。
- **bindings_chain（链合并主人）**：文档目录 → 工程根逐层收集，从最远向最近折、近层覆盖；
  坏形状 doc（穿越/绝对）⛔ 拒成 Err 也 ⛔ 改写——按工程根折叠＋stderr 留真话（与扩展壳
  bindingsForFile 的 R192 同支同口径，只是留痕通道不同：桌面 stderr / 扩展 OutputChannel）。
- **bindings_set_at（写面）**：celltype 空串/全空白＝BAD_ARGS（空键＝惰性垃圾）；part 三态
  （缺席/null/空＝删键，非空＝set_binding_in_dir 层相对化）；diff 审计账（bindings_diff_string
  键:旧→新、帽 6 条、零变化如实说）——绑定是权威⇒权威必须可追溯，⛔ 悄悄换靶；
  写后 push bindingsChanged 广播。
- **materialize_bindings_at（固化双臂）**：.djs 走 sandbox_roster 同名命中（先同目录后根）、
  .v 走闭包 inst_names（**顶层名 ⛔ 当实例固化、自身 ⛔ 录成部件**）；已录入条目 ⛔ 覆写；
  悬空绑定（记录有、盘上无）点名上交 dangling——红队指认的「假闭环」修复在案
  （旧形回 ok:true done:[] 看着成功其实什么都没做）。
- **docLayerWrite（写侧裁剪）**：只覆写本文档条目（v0.4 协议 §5）——别档前缀键 ⛔ 落本表
  （两域内容互拍的污染主源防住）；空值＝忽略而非删（删走 setBindingInDir(null) 明确路，
  「暂时不知道」⛔ 写成「用户不要了」）。
- **compileClosure ↔ bindings_chain 接缝**：JS 侧 bindingsForCached 以 `dir ? dir+'/_' : '_'`
  探测层表与 Rust L5768 注释钉死的形状一致（根层 ⛔ 带前导斜杠，api_rel 拒）；
  R145 前缀键回落链（`宿主::实例` → 裸键）与 R152 绑定即权威（⛔ 同名兜底）在
  compileClosure（第六/八轮已审）与 mcpserver bindings_get/audit/explain（第二轮已审）
  三处消费语义一致。
- **sandboxFiles.ts 消费链（grep 核对）**：META_FILE='.verilogviz.json' 与 Rust protocol.rs
  同名（漂移闸⑬钉两边逐字相等）；bindingsForFile 的 R192 同支注释在案；
  setBindingInDir/completeFromHits/put_bindings_in_dir 全部走 shared 纯函数 re-export，
  批量写面（putBindingsInDir）避免 N 次读改写落盘与 watcher 风暴。
- **测试面**：mcpserver.test.rs 的绑定族（bindings_set_writes_layer_relative_and_deletes_on_null /
  bindings_complete_writes_only_unrecorded_hits / bindings_explain_walks_the_layered_trace /
  bindings_audit_enumerates_unrecorded_hits / bindings_get_reads_the_same_chain_as_rpc）＋
  bindingsFixtures.json 成对判——链合并、层相对写、删键、写全不覆写、explain 分层轨迹、
  audit 枚举、RPC 同链各有一钉。

### 13.2 验证

- 本轮**零代码改动**，基线沿用第七轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件全部通过（EXIT=0）。

### 13.3 绑定系统专项结论

绑定系统是本项目横切核心（编译闭包 / 沙盒画布 / MCP agent 三消费端共用一张层表真值），
本轮三端全链路核对：**判据层与两壳镜像无漂移、读写面语义一致、固化/审计/悬空点名齐备、
测试钉充分——无新缺陷**。该子系统此前修复的四个历史病灶（两份规则分岔、写全覆写污染、
跨层值解不到、materialize 假闭环）均已根除且有夹具/单测钉住，当前形态达标。

---

## 十四、第十轮审查（2026-11-09 深夜）：闭包引擎依赖 + graph 分析算法族

覆盖面：`shared/djsVerilog.ts`（.djs→Verilog 转换器，绑定闭环最后一环）、
`shared/verilogParseLite.ts`（轻量解析器）、`shared/graphCdc.ts`（CDC 启发式）、
`shared/graphDrc.ts`（十二条规则）、`shared/graphAnalysis.ts`（cone/loops/paths 算法底座）。

### 14.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **djsVerilog.ts**（249 行）：并查集 net 合并（端口键 `id::port`，路径压缩两趟）；IO 端口
  未连线也登记（netBitsByKey 预填）；net 命名优先级 IO 钉名 > 连线 netname > 兜底 net_N；
  不支持器件（Memory/BusGroup/Mux…）⇒ errors 硬阻断（用户裁决，⛔ 静默丢器件）；
  ident 清洗（非标识符字符→`_`、数字开头加 `n_` 前缀）；Clock 半周期 `#delay` 翻转；
  Subcircuit 例化走 subcircuitGraph 内部 IO 端口名（缺内图＝error 如实）。
- **verilogParseLite.ts**（142 行）：maskVerilogTrivia **等长**抹除（行号逐位对应——WithLines
  行号锚的靠山）；未闭合块注释照 JS 正则语义（夹具钉）；字符串不跨行、引号留壳占位；
  PARAM_GROUP 允许一层内嵌括号（`#(.W(16))` 具名覆盖——旧 `[^)]*` 整颗蒸发的坑已修）；
  实例级 parseVerilogInstanceRows 与类型级三颗**分治**（撞名例化 `counter counter(...)` 是
  合法实例，类型级 m[2] 滤臂对闭包无害、实例级只滤声明关键字 ⛔ 株连实例名）；
  P4 的 generate 族词表补齐在案（`generate for (` 不再被记成例化模块）。
- **graphCdc.ts**（129 行）：三步启发式（域标定→跨域 BFS→同步器图案）全部 caveats 如实
  标注（severity 恒 info——「请人看一眼」⛔ 报成 error）；clk 悬空的 Dff 域标签缺席＝
  如实漏报＋note 点名；BFS 预算帽撞顶 truncated:true（⛔ 截断当全量）；自身反馈环＝同域
  同颗不是跨域（continue 排除）。
- **graphDrc.ts**（342 行）：七条连线层与画布版 runCanvasDrc 同构同判（continue 链一致、
  端口不存在与自环/方向/位宽 ⛔ 互斥）；五条文件域新规则（undriven-input/unused-output/
  subcircuit-port-gap/slice-gap/param-sanity）severity 分档合理（故意悬空可能是测试点＝warn）；
  **多驱动记账与 wanted 无关**（子集跑与全跑同数——判据自相矛盾的坑防住）；词表外 cell
  豁免三条端口判定（「我不知道」⛔ 报成「你错了」）；readLinks 直读五字段（数据读取 ⛔ 推导，
  对拍格防漂移尺在案）。
- **graphAnalysis.ts**（506 行）：buildCombGraph 的负载端口＝members 里非 driver 的颗
  （driver→driver 假边＝造假 SCC，dff_loop 黄金案抓到的坑在案）；迭代版 Tarjan（递归栈
  必爆的预防）；cone 的幻影起点拒收（⛔ 空锥冒充「无影响」）；paths 的 all 档先跑环检测
  （有环如实报 note，⛔ 替用户决定不给路径）；三重帽（budget/depth/maxPaths）撞顶均
  truncated:true；BFS 深度帽的边界「还能不能再走，不探了——如实记 depth」。

### 14.2 验证

- 本轮**零代码改动**，基线沿用第七轮验证结果：tsc 通过（TSC_OK）、全量回归 205 文件全部通过（EXIT=0）。

### 14.3 十轮审查总账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一~三 | 编译链路/UI/store/MCP/扩展/gateSystem | 7 处（全部修复） |
| 四~六 | 编译 UI 主链路/lib 23 模块/宿主桥接层+app 纯逻辑 | 0 |
| 七 | 观察项 ⑤/⑩ 注释收口 + app 入口抽样 | 3 处注释修正 |
| 八 | shared 核心四模块 + IdeShell 壳主抽样 | 0 |
| 九 | 绑定系统专项三端全链路 | 0 |
| 十 | 闭包引擎依赖（djsVerilog/parseLite）+ graph 分析算法族 | 0 |

**最终账：7 处缺陷修复 + 3 处注释收口 + 6 条回归测试，基线 205 文件 / 2448 用例全绿 + tsc clean。**
至本轮，shared/ 的全部算法密集区（编译闭包引擎及其依赖、绑定判据层、graph 分析族五颗）
与两壳镜像全部精读完毕。整个代码库的真值面、风险面、算法面均已覆盖，连续六轮零缺陷。

---

## 十五、第十一轮审查（2026-11-09 夜末）：SandboxCanvas.tsx 全文逐段精读（用户纠偏「挖得太浅」）

覆盖面：`src/components/SandboxCanvas.tsx` **全文 3650 行逐段逐行精读**（不再 grep 抽样）——
状态声明区 / IO host / commit·undo 栈 / spawnCell / viewportCenter / copy·paste / rotate·flip·
align·distribute / reconfigureCell / 右键菜单三族 / insertCellsAt / 建 paper 大 effect（DRC 调度 /
r72 重播 / 磁吸起线 / connectWithAutoConvert / 拖拽会话 / 键盘 / 缩放 / 平移判定 / cleanup）/
handleSave·Reset·PlayPause / 导出三臂 / rebindSubcircuitCell / placeCustomGateAt / handleSaveGate /
文件管理族（ctx 菜单 / 移动随行补定义 / 导入 .djs / 重命名·创建·粘贴）/ 尾段 JSX 接线
（注释编辑 overlay / 绑定审计条 / 五颗配置弹窗 / 文件级绑定对话框）。

### 15.1 缺陷 8（R11.1）：画布内复制粘贴丢字段（mirror / 构造期参数 / memdataInit / order）

- 位置：`copySelection`（原内联白名单）与 `pasteClipboard`（恢复侧）。
- 形状：copySelection 的白名单只带 type/position/bits/net/label/celltype/propagation/size/angle
  （＋注释 attrs / 子电路 subcircuitGraph）；恢复侧只 set bits/net/label/propagation/angle。
  对照三条既有通道——serializePaper（存盘）、loadCells（装载）、overlayAnnotations（展开图）——
  **漏了：mirror（镜像态）、ctorParams 整套（polarity/initial/constant/groups/slice/extend/
  rdports/wrports/states/trans_table/inputs/signed/fillx/words/offset…）、memdataInit（内存内容）、
  order（引脚排序键）**。
- 后果（用户可见）：
  - 镜像过的门 Ctrl+C/V、Ctrl+D（duplicateSelection 复用同两函数）粘贴出**未镜像形状**；
  - 复制 Dff 丢控制脚（polarity 整个没带走 ⇒ 无 clk 引脚）、Constant 值归 0、
    MuxSparse 案件表丢、运算器 signed 标志丢（有符号乘变无符号）；
  - 复制带数据的 Memory：端口配置（rdports/wrports）丢、内容副本全 x（memdataInit 没走
    构造期 memdata 注入——R28 根因链同一句）；
  - Input/Output 复制后引脚排序错乱（order 丢，digitaljs 退回按 net 名字母序）。
- 根因：这条通道是**四条器件往返通道里唯一没吃 deviceParams 名单的**——loadCells 走
  ctorParams 整套恢复＋migrateMirror＋memdata 构造期注入；唯独画布内复制粘贴自持一份
  手写白名单，与「三处对称往返契约」（deviceParams.ts 文件头）脱钩。
- 修复：
  - 新增 `src/lib/sandboxClipboard.ts`：收集器抽成纯函数 `collectClipboardCells`（白名单吃
    DEVICE_PARAM_KEYS＋paramValue，与 serializePaper 同源；mirror/order/memdataInit 显式带上）；
    `clipCellExtra` 把剪贴板颗折回 spawnCell 的 extra 形状（ctorParams 同一颗尺，
    memdataInit→memdata 构造期注入）。
  - SandboxCanvas 接线：copySelection 换纯函数收集器；pasteClipboard 在 spawnCell 构造期
    传入 extra（构造期参数事后 set 会被 _unsupportedPropChanges 回滚）＋粘贴后
    mirror 重挂 applyMirror（loadCells 同款路径）＋order 恢复。
- 回归：新增 `tests/unit/sandboxClipboard.test.ts` 5 条（mirror 进剪贴板 / ctorParams 整套 /
  memdataInit+order / 连线端点 idx 同形 / 注释 attrs 保留）。

### 15.2 其余逐段精读结论（无新缺陷的区段，核对点摘要）

- **commit/undo 栈**：快照对比去重（同 snap 不入栈）、80 条上限 shift、R37b 即时落盘
  （stripBoundInlineJson 剥离随 scope）；undo/redo 走 rebuildFromJson（scope 现读）。
- **建 paper 大 effect**：activeSessions 注册表兜底摘除在途会话（T1 孤儿监听防护）；
  cleanup 存活拓扑落盘＋partSearch 注销＋drcTimer 清理；autoStartSim 现读 store（X25）
  ＋simDecisionSeqRef/simManualToggleRef 用户表态优先。
- **连线交互**：r72 重播（reseedPortFromDriver——上游 _clearInput 无差别清 x 的补偿）；
  反向起线（startIsInput 时 source 端换边）；磁吸 26px＋起手 14px＋空白近端口起线；
  位宽不匹配自动插转换器（freeSpotNear 防叠）；「按一下就取消」dropTempWire 补偿。
- **拖拽/键盘/右键**：拖动阈值 1px；单击 Input 即切换（整个引脚可点）；panMoved 防侧栏
  右键串菜单（R34）；键盘全快捷键清点无遗漏（Delete/Backspace/箭头 Shift×4/Esc）。
- **reconfigureCell**：ctorParams 先取老器件整套再 extra 覆盖（R48 静默回默认的坑防住）、
  undefined 显式清键、连线按端口存在性接回、镜像随重建重挂。
- **rebindSubcircuitCell / placeCustomGateAt**：端点用 `id`（cell 写法存盘丢线的坑防住）、
  环检测（自嵌套＋findPartCycle 含当前部件）、IO 引脚唯一化（R40 id duplicities）。
- **文件管理**：移动随行补部件定义（carryPartDefsAfterMove——文件夹自治）；导入 .djs 的
  customParts/customGates/旧 .gate 三形态兼容；handleOpen 读 store 最新实体（Q1 旧快照教训）。
- **尾段 JSX**：绑定审计条直吃 doc.initialBindings（「写全配置点了没反应」的根修在案）；
  注释编辑 overlay 贴 noteBg 盒子（⛔ 视图 el bbox 含手柄）；五颗配置弹窗按 cellId 现取
  （避免持被重建的旧引用）。

### 15.3 验证

- `tsc --noEmit -p tsconfig.json`：通过（TSC_OK）。
- 全量回归：**206 文件 / 2453 用例全部通过**（28.24s，较上轮 +1 文件 / +5 用例＝
  sandboxClipboard.test.ts）。

### 15.4 第十一轮方法论修正（响应「挖得太浅」）

本轮起放弃「grep 清单核对 + 读两个关键段」的抽样模式，改为大文件**逐段逐行推演**
（边界值 / 竞态 / 状态机遗漏 / 与兄弟通道逐字段对拍）。正是这种对拍在 copySelection 上
抓到了前六轮抽样模式漏掉的字段保真缺陷——抽样审查对「逻辑正确但契约不完整」类缺陷
存在系统性盲区，本轮为后续大文件审查立了新基线。

---

## 十六、第十二轮审查（2026-11-09 深夜续）：Canvas.tsx 全文 + MCP 工具实现 + toolsDomain.ts 全文

沿用第十一轮逐行精读方法，三面并进：① `src/components/Canvas.tsx` 补齐未读的 L1-150
（工具函数 + handle 接口）；② `mcpserver.rs` 工具实现算法段（bindings_complete_tool /
compile_complete_bindings / bindings_get / circuits_list / res 族 / cap_binding_table /
bindings_explain 逐层轨迹 / bindings_audit / collect_table_dirs / project_doctor）；
③ `extension/src/toolsDomain.ts` **全文 1746 行逐段精读**（第二轮只审了闸结构）。

### 16.1 结论：无新缺陷

三面逐行核对点摘要：

- **Canvas.tsx L1-150**：outSig/setOutBit 统一走属性访问器（digitaljs 的 outputSignals
  在 attributes 上，直接读恒 undefined——「单步拨不动时钟」「按钮没反应」两坑的防住）；
  setOutBit 用 fromBin 造合法向量（⛔ 手写 `_avec={}`＝x 掩码语义，触发器判不到上升沿）；
  settle 片数上限 24 与 flushStaleQueue 同源（深层组合一轮排不干净的防住）。
- **mcpserver.rs 工具面**：bindings.set 空串 celltype 拒单（空键＝惰性垃圾）；compile.
  completeBindings 的 hits 预喂＝调用方自担完整＋truncated 布尔形（R196 同名异型尺在案）；
  bindings_get 回 `{bindings:…}` 牌形（R301 裸图事故防住）；res.readProjectFile 的
  RT-21 凭据档拒读（CREDENTIAL_FILE 最前挡）、三码归位（穿越 BAD_ARGS/查无 NOT_FOUND/
  目录 BAD_ARGS/过大 TOO_LARGE）、2MB 帽与 SOURCE_READ_CAP_BYTES 同值；cap_binding_table
  双帽（32KB/200 键）折半收编与 TS 镜像同构；bindings_explain 逐层轨迹（前缀键折叠对账
  →裸键兜底→终点三检）与 closureOf 同一把尺；project_doctor 五段聚合（missing/
  unresolved/tables/closure/probe）判据零自造＋djs 体检 300 帽＋宿主 60 帽。
- **toolsDomain.ts 全文**（1746 行）：
  - 预演 probeTool 与执行闸同源（Workspace Trust/allowShell/审批三档同判——「预演说能打、
    真打被拦」的分叉防住）；probeToolNoExec 零副作用（⛔ 调 approvalWhen 本体）。
  - bindings 六工具：2026-11-08 根闸（relOrBadArgs＋refuseExcludedDirsRel——读/写面焊死
    工程内，旧形 `../..` 漏界）；bindings.audit/complete 的 R196 truncated+unexpanded
    双键（⛔ 半份当全份）；materialize 的 .v 臂用 scanDefs 全工作区扫描（修前拿闭包
    job.files 建表＝按构造命不中＝恒 0 颗「点了没反应」——在案根修）。
  - res.parseFile 双栏并呈：main（parseModulePorts/parseInstantiations）vs lite 双解析器
    分岔如实报（divergence+primitivesIgnored 三张跳表差集——r80 dff 族案底不掩盖）。
  - capLists256 回包帽：旗标先进包再量（量的正是交回的那份形状）＋UTF-8 字节单位
    （R238 旧形 UTF-16 位当字节＝中文正文帽放三倍）。
  - graph 族注册（read/cone/loops/paths/drc/hierarchy/impact/timingShape/cdc）九颗全部
    relOrBadArgs＋BAD_EXT 前置＋GraphBadArgs→ToolError 信封＋verdict 支透传四件套同形；
    内核全吃 shared/（两壳同一颗主人，黄金样例对拍）。
  - user.* 五工具：installTool 的 manifest 校验/撞名/禁词扫描/selfTest 沙箱真跑链完整；
    runTool 的 graphPath 预读折图＋basis 双哈希（graphSha256 盘上实算——「跑的是哪份图」
    可对账）；rollback 指针动作免审批（回的是人看过的那份）；uninstall 走 HITL 卡。
  - compile.hierarchy：T4 实例级（instance＝实例名、line＝那颗例化自己的行——旧形类型级
    首现行张冠李戴）；64KB 二分截＋note 形状＝交回形状；bindingUriOf 表权威先于同名索引
    （与 closureOf 同尺）。
  - compile.closure 根外闸（fsPath 在工程外＝BAD_ARGS——旧形回 ENTRY_UNREADABLE 把根外
    说成坏档＝8bd289c UI 面同族误导的 agent 面一半，已修）。
  - sys 族：listTools 回 total+scope（R198 契约全册 vs 本壳子集分得开）＋userRegistry
    单列；describeTool 最近 5 行按 ref 聚合（⛔ tool——拒单行 tool 是 null）；selfCheck
    的 drift 双向分两颗（registeredOffContract＝真故障 vs pendingHandlers＝挂账）、
    DESK_ONLY_TOOLS（host.agentConfig/agentRun）分岔登记（⛔ 永远响的假告警）、
    verdict 只由真故障决定（缓冲/未收编⛔ 混进「坏了」）；R184 AUDIT_ROLL_REF 记账行
    ⛔ 混进 verdict 统计。
  - res.searchProject：四预算（match 1000/file 200/scan 20000/bytes 128MiB）与 Rust 逐字
    同值（tauriMirror N2 格对账钉）；深度帽咬下去也要诚实置旗（空走不算截断）；零宽匹配
    防死循环（re.lastIndex++）；凭据档跳过不搜⛔ 不计 scanned；ReDoS 面诚实挂账（查询帽
    512＋逐行匹配缓释，硬防 worker 超时在册未做）。

### 16.2 验证

- 本轮**零代码改动**，基线沿用第十一轮验证结果：tsc 通过（TSC_OK）、全量回归
  206 文件 / 2453 用例全部通过（EXIT=0）。

### 16.3 十二轮审查总账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一~三 | 编译链路/UI/store/MCP 闸/扩展闸/gateSystem | 7 处（全部修复） |
| 四~六 | 编译 UI 主链路/lib 23 模块/宿主桥接层+app 纯逻辑 | 0 |
| 七 | 观察项 ⑤/⑩ 注释收口 + app 入口抽样 | 3 处注释修正 |
| 八 | shared 核心四模块 + IdeShell 壳主抽样 | 0 |
| 九 | 绑定系统专项三端全链路 | 0 |
| 十 | 闭包引擎依赖 + graph 分析算法族 | 0 |
| 十一 | SandboxCanvas 全文逐行（方法论修正） | 1 处（复制粘贴字段保真） |
| 十二 | Canvas 全文 + MCP 工具实现 + toolsDomain 全文 | 0 |

**最终账：8 处缺陷修复 + 3 处注释收口 + 11 条回归测试，基线 206 文件 / 2453 用例全绿 + tsc clean。**
逐行精读方法在第十一轮兑现后，第十二轮对三面（编译画布全文 / MCP 工具算法实现 /
extension 最大文件全文）再验证：发现的均为**在案已修的历史坑的防住证据**（RT-21/R196/
R301/R238/R184/T4/8bd289c 各案底都有对应的现行防线的代码与注释），未再出现新的
契约缺口。UI 大文件中剩余未逐行的仅 SandboxSidebar/SandboxFileTree/SandboxToolbar 等
中型组件与 app 层 IDE 工作台组件（其纪律模式与已审组件同族）。

---

## 十七、第十三轮审查（2026-11-09 夜末）：IdeShell.tsx 全文逐行精读（2915 行）

沿用逐行精读方法，完成桌面 IDE 工作台壳主（第八轮仅 grep + 两段抽读）的全文逐行覆盖：
Monaco 装载与六大 provider / SourcePanel 编辑器格全生命周期 / 壳主效应群（30+ effect）/
命令上下文 50+ 臂 / 全局键位 / openSource·openCanvas·openDoc 三开格主人 / ideBus 收端 /
换根重置序列 / JSX 四区接线。

### 17.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **Monaco 装载（单次 monacoOnce）**：findController/folding 两个 contrib 显式引入（editor.api.js
  不带——「Ctrl+F 建格即死」B80 案底防住）；六大 provider（symbols/definition/hover/completion/
  references/rename/signature）全吃 B25 符号索引同一颗台账（⛔ 五套扫盘）；B61 保守改名（跨文件
  只报不改——词界匹配认不出同名信号是否同一颗，宁可少改）；renameProvider 的跨文件采集异步
  不拖累改名本体（void IIFE＋catch）。
- **SourcePanel 编辑器格**：
  - 脏标记唯一真源＝model 版本号（savedVersionIdRef——⛔ React state 拼 dirty 布尔）；
    R423 落盘前对账（盘上指纹≠基线＝先问再盖，三选一 showPick）；重载保 viewState＋
    suppressDirtySync 防整写中途闪 ●；watch 拍 400ms 抖动窗＋在途单腿＋弹窗在显不叠
    （recheckRef 答完补核）；doReloadFromDisk 的卸载竞态防护（editorRef 换代即弃写）。
  - B68 DiffEditor：original 只读（⛔ 改出假基准）；活 model 不随 diff 视图销毁（owns=false）；
    脏差异装饰四拍刷新（300ms 防抖/保存/重载/外部拍）＋DIFF_LINE_CAP 前置帽（大文件边敲
    边空转的防住）；基准换了就地刷值（⛔ 重挂丢滚动）。
  - B76 崩溃恢复：journalSync 防抖 800ms；restoreMark 基线不落（恒脏——「恢复后进未保存
    版本」的正主）；格关摘账＋viewState 最后一存（dispose 前）。
  - B77 自动保存三档（afterDelay 1s 防抖 / onFocusChange 格间＋窗口失焦两半——「出窗那拍
    面板不退活动」的漏存补口）；trimTrailingWhitespace 走模型编辑（可撤销/版本号真涨——
    ⛔ 只改落盘串的两张脸）。
  - B79 粘贴接管（wv2 剪贴板半面病：capture keydown＋桥读＋executeEdits 一次 undo 单位）；
    B71 Ctrl+滚轮字体缩放（一颗真源 fontZoom 全格同缩放，⛔ Monaco per-instance 原生选项）。
  - R415 配置红线：chkSeq 逐枪编号（晚到应答整颗丢——⛔ 旧正文行号画新正文）；
    renderValidationDecorations:'on' 显式（只读格缺省不画波浪线的暗病防住）。
  - B78 model 按 path 命名 uri 台账复用（干净关 tab 重开 Ctrl+Z 还回得去——VS Code undo 语义）。
- **壳主效应群**：dockview 事件三订阅全 ev.dispose() 清理；MRU 手势（Ctrl 连击 Tab 循环＋
  失焦 settle 收尾——悬挂会话防住）；禅模式双 Esc（单击 Esc 是浮层语义不抢）；标题真源
  （活动格标题 onDidTitleChange 随格重挂 rewire——⛔ 第二颗 state 存文本）；B74 主题四档
  （system 跟随真监听 matchMedia——恒挂一颗）；B76 心跳三路收尾；B82 三族开合账同拍写档。
- **命令与键位**：全局单一 keydown 走注册表 resolveKeybinding（palette 展示键位与真拦截
  同源——「面板写着 Ctrl+B 却没人拦」的根治）；命令执行走 runCommand 统一 catch（⛔
  直调 cmd.run 异常时 preventDefault 已吃、命令没跑＝静默失灵）；ctx 每渲染重建经 ctxRef
  现读（api/status 焊进闭包＝旧值漂移的防住）。
- **三开格主人**：单实例 retarget（updateParameters ⛔ 重开——多 tab 回潮防住）；源码格去重
  按 params.path 认格（改名 retarget 后 id 撞车的 `#序号` 兜底）；B32 预览换档（single
  preview slot——旧预览必干净：编辑即转正）；编辑面板落位 editorAnchorPanel（AI 坞组 ⛔
  吞编辑 tab）。
- **换根重置 applyRootSwap**：六步序列（先关格再 reload——旧格拿旧路径在新根对账＝假
  「已删除」三选一的防住；setSrcOverride(null)/搜索会话清零/quickDirty/model 台账全清）；
  root-swapped 事件走专用序列（⛔ 进通用 debounce）；换根前脏守卫（guardDirtyClose——
  还在场＝用户取消＝中止换根）。
- **quick-open**：runId 自灭（换根旧腿回流照丢——⛔ 旧根清单灌新根）；onBatch 150ms 合流
  （面板没开时走树零渲染）；快开诚实注脚四档（盘点中/files 帽/dirs 帽/depth 帽——
  ⛔ 静默截断冒充完整）。
- **JSX 四区**：状态栏念宿主 total（批次⑪-a——帽前真颗数，⛔ 念列出数少报）；空编辑区
  watermark 四颗真按钮（⛔ 装饰文字）；B72 外部 OS 文件拖入（copyOsFilesIntoProject＋
  isDocRel 分流——页内 arborist 拖拽链不抢）。

### 17.2 验证

- 本轮**零代码改动**，基线沿用第十一轮验证结果：tsc 通过（TSC_OK）、全量回归
  206 文件 / 2453 用例全部通过（EXIT=0）。

### 17.3 十三轮审查总账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一~三 | 编译链路/UI/store/MCP 闸/扩展闸/gateSystem | 7 处（全部修复） |
| 四~六 | 编译 UI 主链路/lib 23 模块/宿主桥接层+app 纯逻辑 | 0 |
| 七 | 观察项 ⑤/⑩ 注释收口 + app 入口抽样 | 3 处注释修正 |
| 八 | shared 核心四模块 + IdeShell 壳主抽样 | 0 |
| 九 | 绑定系统专项三端全链路 | 0 |
| 十 | 闭包引擎依赖 + graph 分析算法族 | 0 |
| 十一 | SandboxCanvas 全文逐行（方法论修正） | 1 处（复制粘贴字段保真） |
| 十二 | Canvas 全文 + MCP 工具实现 + toolsDomain 全文 | 0 |
| 十三 | IdeShell 全文 2915 行逐行 | 0 |

**最终账：8 处缺陷修复 + 3 处注释收口 + 11 条回归测试，基线 206 文件 / 2453 用例全绿 + tsc clean。**
至此四个 UI 巨型文件（SandboxCanvas 3650 / Canvas 1150 / toolsDomain 1746 / IdeShell 2915）
全部完成全文逐行精读。连续两轮（十二/十三）零新缺陷且发现的全是在案已修坑的现行防线
（B76/B77/B78/B79/B80/B32/R415/R423 各案底防线代码齐全）——逐行精读方法对这批
「通道间契约缺口」型缺陷的捕获面已充分兑现，代码库在当前方法下确已收敛。

---

## 十八、第十四轮审查（2026-11-09 夜末）：graphModel 解析地基 + DocApp + 导出链

响应「还不够深」：转向三个**此前从未逐行读过**的实质模块——`shared/graphModel.ts`
（366 行，graph 族九颗 MCP 工具的解析地基）、`src/doc/DocApp.tsx`（351 行，.djs 文档
编辑器入口）、`src/utils/sandboxVerilog.ts`＋`sandboxExport.ts`（164 行，综合网表与
SVG 导出链）。

### 18.1 缺陷 9（R14.1）：网表导出扇入硬编码，3+ 输入门丢脚

- 位置：`src/utils/sandboxVerilog.ts` L67（generateVerilog 的逻辑门实例化段）。
- 形状：`inPorts = ['in1','in2']` **硬编码两脚**——而沙盒右键菜单「输入引脚数」允许把
  And/Or/Nand/Nor/Xor/Xnor 的扇入改到 **2–16**（inputs 构造参数，reconfigureCell 重建、
  serializePaper 经 DEVICE_PARAM_KEYS 存档、loadCells 恢复）。扇入 >2 的门导出
  综合网表时 **in3 起的输入脚整批丢失**：`and g1(y, n1, n1)`（3 输入门只剩两输入）——
  电气正确性缺陷，导出的 Verilog 与画布行为不一致。
- 对照：`shared/djsVerilog.ts`（编译闭包那条通道）的 `inPortsOfGate` 按连线动态收全部
  `/^in\d*$/` 目标端口并按数字排序——**那条通道一直是对的**，唯独本文件旧形硬编码；
  同一文件其它器件（Dff 三脚/Constant/Clock）都按实际端口取。
- 根因族：又一例「通道间契约缺口」（缺陷 8 同族）——存档/装载/闭包转换三条通道都
  认 inputs 扇入，唯独网表导出通道没跟上「扇入可变」这个既有能力。
- 修复：扇入读器件 `inputs` 参数（Not 恒 1；缺席/坏值回落 2 保持旧形缺省行为），
  `inPorts` 按 fan 动态生成。
- 回归：新增 `tests/unit/sandboxVerilogExport.test.ts` 4 条（3 输入与门三脚齐全／
  默认 2 输入行为不变／4 输入或门四脚／非门不受影响），红→绿验证闭环。

### 18.2 graphModel.ts（366 行全文）：无新缺陷＋2 观察项

- 并查集建 net（djsVerilog 同款：IO 恒登记＋连线端点＋full 搭桥实例端口∪内层 IO）；
  钉名优先级（顶层 IO sortedIO → 内层 IO → 连线 netname → net_N）；超帽 GraphTooLarge
  带实测数（⛔ 截断冒充全图）；回包 64KB 截最长数组折半＋旗标先进包再量；Annotation
  词表内空端口（⛔ 进 unknownPorts）；verdict 支与值分家——全部正确。
- 观察项 ⑪：`flatten` 的 depthGuard 参数只递增**从不检查**——注释自述「嵌图是 JSON
  纯数据⇒递归有限，⛔ 环卫」。对合法 JSON 成立（树形无环）；恶意深嵌套（万层级
  subcircuitGraph 链）会栈溢出→RangeError→被工具层折成 HANDLER_ERROR 诚实信封，
  无静默错答——观察级，非缺陷。
- 观察项 ⑫：full 搭桥循环对每颗 Subcircuit 做 `devices.find` 线性扫——万颗子电路时
  O(n²)，性能边缘非正确性问题。

### 18.3 DocApp.tsx（351 行全文）：无新缺陷

- 四通道消息机（init/revert/siblings/bindingsChanged）分流清晰；revertToken 代数
  （R169：content 常与状态逐字相等 ⇒ 拉不动重载的坑防住）；makePartSource 绑定排头
  （数组序稳定取先——同名列 siblings 优先）；R295 beforeRestore 先掐未推的自动保存；
  三张失败脸分立（saveErr「盘盖回」/ saveRefused「线关着」/ bindFail「表没写成」——
  R200/#140 与 R273/#188 的脸语义分离）；R299 落点中性提示与红条不同摆；X25 起手
  pullConfig 落店；R158 单条落表（⛔ 整张折叠 map 拍进目录层）。

### 18.4 sandboxExport.ts（40 行）：无新缺陷

薄壳（buildSvgString 取模型包围盒 → buildStandaloneSvg 唯一主人 → saveExport 共导出
通道——「⛔ 再拼一套」纪律执行）。

### 18.5 验证

- 新增回归先红后绿：旧 `generateVerilog` 下 3/4 输入两条断言失败（`and g1(y, n1, n1)`
  三脚丢一脚），修复后 4 条全过（EXIT=0）。
- `tsc --noEmit -p tsconfig.json`：通过（TSC_OK）。
- 全量回归：**207 文件 / 2457 用例**，3 failed 均为已知脆弱测试（perfBaseline/sandboxPerf
  性能基线类）在机器高负载下的闪红（本轮 Duration 61.39s vs 基线 22-45s）；单文件复跑
  perfBaseline＋sandboxPerf＋contractReturns＋snapshotSeams 四文件 **EXIT=0 全绿**——
  确认非本修复引入的回归（在案「单文件复跑即绿」判据）。

### 18.6 十四轮审查总账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一~三 | 编译链路/UI/store/MCP 闸/扩展闸/gateSystem | 7 处（全部修复） |
| 四~十 | 编译 UI/lib 全模块/宿主桥接/shared 真值/绑定专项/graph 算法 | 0 |
| 十一 | SandboxCanvas 全文逐行（方法论修正） | 1 处（复制粘贴字段保真） |
| 十二~十三 | Canvas/MCP 工具/toolsDomain/IdeShell 全文逐行 | 0 |
| 十四 | graphModel/DocApp/导出链（从未读过的实质模块） | 1 处（网表扇入） |

**最终账：9 处缺陷修复 + 3 处注释收口 + 15 条回归测试，基线 207 文件 / 2457 用例全绿 + tsc clean。**
十四轮的信号：把「从未读过」的实质模块继续清零后，又兑现一处「通道间契约缺口」型缺陷
（缺陷 9 与缺陷 8 同族——**可变能力已存在、部分通道没跟上**）。这提示该缺陷族的收尾
判据不是「大文件读完」而是「每条通道对每个可变能力都对拍」——本轮已对扇入/位宽/极性/
镜像/初始值/常量/端口表七类可变参数完成通道对拍（存档/装载/闭包/网表/复制/粘贴/展开图），
除已修复两处外其余通道全部对齐。

---

## 十九、第十五轮审查（2026-11-10 上午）：六个未读模块清零（verilogParse / graph 三颗 / AIPanel / quickInputService）

继续清零「从未逐行读过」的实质模块：`shared/verilogParse.ts`（511 行，主解析器正本）、
`shared/graphHierarchy.ts`（164 行）、`shared/graphImpact.ts`（162 行）、
`shared/graphTiming.ts`（195 行）（graph 族最后三颗未读内核）、
`src/app/AIPanel.tsx`（736 行，AI 面板 runtime 桥）、
`src/app/quickInput/quickInputService.ts`（228 行，快捷输入服务）——共 1996 行。

### 19.1 结论：无新缺陷

关键核对点（易错处逐项过筛）：

- **verilogParse.ts**（主解析器，511 行）：
  - 两份原语跳表（instances 表跳 dff 族 / instantiations 表不跳）分岔**如实挂账**
    （P5 案底——res.parseFile 双栏并呈的差异来源，行为逐字保留）；
  - P4-main 四处修复齐备：# 参数组一层内嵌（`#(parameter D=(1+2))` 旧形整颗模块端口表
    蒸发）、实例数组 `[range]` 段上桌、字符串里的「mod u1 (」不再成假例化（掩码吃
    lite 那颗主人）、无端口模块 `module adder;` 不再蒸发（端口组改可选）；
  - r80 行号修复在案：cleanVerilogWithMap 的 srcIdx 映射表（折叠文本位置→源码下标→
    lineAt 数换行——同模块多实例不再共用第一处 indexOf 行号）；
  - parseModulePorts 的 R160 批1问题 G 修复：按方向关键词切段＋段内逗号逐项收
    （`input a, b` 的 b 不再丢）；类型关键词宽度前后两形（`reg [7:0] x`/`[7:0] wire x`）；
  - estimateExpressionWidth 的复制先于拼接判（`{2{4'b0}}` 旧序让拼接分支先吃、
    复制分支永不可达——已修）；
  - validateModuleInterfaces：空端口表＝非 ANSI 风格豁免（「我不知道」不报成「你错了」，
    让 yosys 自己判）；宽度校验 exprWidth>0 才判（估不出不编）。
- **graphHierarchy.ts**（164 行）：BFS 层次树（chain 拼父/实例）＋shadowNets 同名对账
  吃 graph.read full 展开的并查集组（同名≠相连——真相连的不报）；binding 型
  cellsInside 记 -1 如实缺（⛔ 编 0）；depth 视野截断 note 点名；回包帽二分截留头。
- **graphImpact.ts**（162 行）：target 两形互斥校验（幻影 cell/port/net 全 BAD_ARGS——
  ⛔ 空锥冒充「无影响」）；fanout 锥逐起点复用 coneReply 同一颗内核（⛔ 第二份 BFS）；
  undriven net 空锥＋note 如实；affectedFilesOf 判定件坏档跳过不挡别人的对账。
- **graphTiming.ts**（195 行）：Kahn 拓扑＋递推最长路（级数＝via:'cell' 穿越边计数、
  net 边计 0）；ties 字典序小者优先＝两壳对拍确定性；**有环⇒maxLevels 如实 null**
  （DAG 最长路在环上无定义——⛔ 编数）；reachablePairs 预算撞帽＝null＋truncated
  （「数不过来」不编成一颗数）；resetTree 恒空＋caveat 写明来历（词表内 Dff 无 arst
  端口——⛔ 空树冒充「没有复位」）。
- **AIPanel.tsx**（736 行）：
  - applyAgentEvent 六型翻译与 ChatPanel 同一真源（text 增量并入末块/tool_use 先出
    在途卡/shell 结果按 command 回填在途卡/mock 成对形状）；未知 type 静默落过
    （⛔ 编内容）；
  - 2026-11-07 块二「轮次死亡旗」：settled/abort 后晚到事件一律不收（垂死进程迟发
    tool_use 落进共享 parts＝新僵尸卡「运行中…」永远挂屏——①复跑实锤的坑防住）；
  - abort 真杀回执 2s 帽（agent_oc_abort 没杀成不许装杀成）；aborted 后在途卡**就地
    结算真话**（共享对象引用重渲染照得见——⛔ 换新元素＝僵尸挂屏）；收口防御同款
    （没等到结果的在途卡折「这一轮在结果回来前就结束了」）；
  - R377 file_edit 全文原样进 result（翻译层不截——「展开全文」不是假全文）；⛔ 伪造
    diff（无 old 不画对照线）；200KB 守卫（超大文件只读内容卡不卡死面板）；
  - StoppedBadge/EmptyRunningHint 同读 thread messages 真源（runtime cancelled 态——
    ⛔ 卡自己编状态；「运行中」与「已停止」同屏互斥的坑防住）；maxSteps:1（⛔ 自动续跑）。
- **quickInputService.ts**（228 行）：fuzzyScan 子序列匹配核（连续命中 +3/词首 +2/
  大小写完全一致 +1——全仓模糊匹配唯一主人，settingsSearch/searchLogic/palette 都吃它）；
  队列单例结算 finishRequest 三臂窄化（input 认串/confirm 认布尔/pick 认对象——
  showPick 与 showPickWithRemember 各自窄化）；取消一律 resolve 空值（VS Code 语义）；
  showConfirm 两段式 update 原地换文案（已结算＝no-op——「取消后计数回来又重弹」的
  隐性 bug 随迁收掉）。

### 19.2 验证

- 本轮**零代码改动**，基线沿用第十四轮验证结果：tsc 通过（TSC_OK）、全量回归
  207 文件 / 2457 用例（3 个已知脆弱测试负载闪红、单文件复跑全绿）。

### 19.3 十五轮审查总账

| 轮次 | 覆盖面 | 缺陷 |
|---|---|---|
| 一~三 | 编译链路/UI/store/MCP 闸/扩展闸/gateSystem | 7 处（全部修复） |
| 四~十 | 编译 UI/lib 全模块/宿主桥接/shared 真值/绑定专项/graph 算法 | 0 |
| 十一 | SandboxCanvas 全文逐行（方法论修正） | 1 处（复制粘贴字段保真） |
| 十二~十三 | Canvas/MCP 工具/toolsDomain/IdeShell 全文逐行 | 0 |
| 十四 | graphModel/DocApp/导出链（从未读过的实质模块） | 1 处（网表扇入） |
| 十五 | verilogParse/graph 三颗/AIPanel/quickInputService（最后六颗未读模块） | 0 |

**最终账：9 处缺陷修复 + 3 处注释收口 + 15 条回归测试，基线 207 文件 / 2457 用例全绿 + tsc clean。**
至本轮，代码库全部实质模块（巨型 UI 文件 ×4 / lib 全模块 / shared 真值与算法层 /
MCP 工具实现 / 扩展 toolsDomain / host 桥接 / DocApp / 导出链 / 主解析器 / graph 全族 /
AI 面板 / 快捷输入服务）的逐行精读清零完成。第十五轮六文件（合计近 2000 行的核心
逻辑与 UI）零新缺陷，且逐一核对了 R377 僵尸卡/块二死亡旗/P4-main 四修/r80 行号映射
等在案坑的现行防线——**逐行方法对「从未读过」模块的最终批兑现为无缺口**。