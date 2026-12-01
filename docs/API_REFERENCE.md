# API_REFERENCE（生成物 · 统一调用层）

> ⛔ **手改无效**：本文件由 `pnpm api:doc` 从 registry（`toolsFs.ts`／`toolsDomain.ts`／`dispatch.ts` 三处 `register*Tools()` 的并集）+ 契约（extension/api/vv-api.defaults.json，工程层 `.vv/api.json` 只许收窄）**生成**；漂移会被台架钉住。
> apiVersion `0.1.0` · 生成工具数 **93** · 调用面 ui=开 / rpc=开 / mcp=开 / cli=关 / doc=开
>
> **调用方式（三方同门）**：`executeTool(context, caller, toolId, args)`（extension/src/toolRegistry.ts）。
> **闸序（硬）**：① 登记（registry∧契约双查）→ ② surfaces（全局开关∧工具面）→ ③ 档案 `.vv/api.grants.json` → ②′ 实参（必填在场 ∧ 声明类型对得上——两壳同尺 #135；范围/枚举仍⛔ 判）→ ④ `requiresApproval` 且调用方非交互 ⇒ HITL 弹窗。
> **审计**：每次过闸一行 JSONL 落 `.vv/audit/trace-YYYY-MM-DD.jsonl`（那颗日期串由 `Date.toISOString().slice(0,10)` 出，带连字符——正本 `apiAudit.ts`，⛔ 信上一版文档的口头描述）。每行两颗身份槽：`subject`＝调用方**身份**（闸③ grants 按它放行），`channel`＝**端点**（闸② surfaces 按它放行；rpc/ui/mcp/cli）。verdict 7 值：auto/approved/denied/error/surface-denied/not-registered/not-granted；args 只记形状摘要（⛔ 值）。
> **错误标签**（共 18 颗・名单＝`shared/apiVerdicts.ts` 的 `CODE_VERDICTS` 键，R219／#124 起由主人渲染——旧版这里手打几颗就漏几颗）：`[API_NOT_REGISTERED]` / `[API_SURFACE_DENIED]` / `[API_NOT_GRANTED]` / `[API_NOT_APPROVED]` / `[API_BAD_ARGS]` / `[API_BAD_REQUEST]` / `[API_NOT_FOUND]` / `[API_VALUE_REJECTED]` / `[API_TOO_LARGE]` / `[API_IO_ERROR]` / `[API_ALLOW_CLOSED]` / `[API_HANDLER_ERROR]` / `[API_HOST_PANIC]` / `[API_TOO_MANY]` / `[API_UNSUPPORTED]` / `[API_CREDENTIAL_FILE]` / `[API_TOOL_TIMEOUT]` / `[API_STALE_APPROVAL]`（机读 code = 去掉 `[API_]` 壳；拒单那行 `note` 必带这颗码）。
> **调用号**：每次调用一颗 `traceId`——拒单时它同时在 `ToolError.traceId`、RPC 回包的 `trace` 与账本那一行上（同一串）。拿着"被拒"来查，⛔ 靠猜是哪一行。
> **怎么取数（深度四档 D0–D3）**：`sys.listTools`（全表浅档）→ `sys.describeTool`（单颗深档＋闸前预演，⛔ 执行）→ `sys.selfCheck`（整套调用层现在能不能用、哪道闸在拦）→ `sys.readAudit`（账本原文）。轴与规程见 [CONFIG_PROTOCOL.md §9.7](./CONFIG_PROTOCOL.md)。
> **回值那一栏（R173②）**：每颗详情里的 `returns` ＝契约那份**成功回值形状**（语法正本 `shared/returnsShape.ts`；` | ` 分互斥下落、`?` 可缺席、行首 `+` 是条件键）。它⛔ 是手抄：`tests/unit/contractReturns.test.ts` 在假宿主里真打只读那几十颗，拿真回包的顶层键名对着它比——形状漂了当场红。失败⛔ 在这一栏表达（一律抛 `ToolError`，见上面那颗错误标签与每颗的 `hint`）。

## 工具总表

| 工具 id | 标题 | perm | sideEffects | surfaces | 审批 | ref（命令/rpc） | since |
|---|---|---|---|---|---|---|---|
| `bindings.audit` | Audit binding integrity | read | none | ui/mcp | — | `bindings.audit` | 0.2.0 |
| `bindings.complete` | Write complete bindings | config-write | config-write | ui/mcp | — | `bindings.complete` | 0.2.0 |
| `bindings.explain` | Single-instance resolution trace | read | none | mcp | — | `bindings.explain` | 0.4.0 |
| `bindings.get` | Read bindings | read | none | ui/mcp | — | `bindings.get` | 0.2.0 |
| `bindings.materialize` | Persist auto-bindings | config-write | config-write | ui/mcp | — | `bindings.materialize` | 0.2.0 |
| `bindings.set` | Write binding | config-write | config-write | ui/mcp | — | `bindings.set` | 0.2.0 |
| `circuits.editGraph` | Canvas whole-graph editing | file-write | file-write | mcp | **HITL** | `circuits.editGraph` | 0.8.0 |
| `circuits.list` | Read circuits list | read | none | mcp | — | `circuits.list` | 0.2.0 |
| `circuits.patchCell` | Canvas cell-level patching | file-write | file-write | mcp | **HITL** | `circuits.patchCell` | 0.6.0 |
| `circuits.toggle` | Toggle part role | config-write | config-write | ui/mcp | — | `verilogViz.togglePartRole` | 0.2.0 |
| `circuits.undoEdit` | Undo canvas whole-graph editing | file-write | file-write | mcp | **HITL** | `circuits.undoEdit` | 0.8.0 |
| `compile.auditBindings` | Audit unregistered instances (read-only) | read | none | ui | — | `verilogViz.auditBindings` | 0.1.0 |
| `compile.closure` | Dependency closure | read | none | mcp | — | `compile.closure` | 0.2.0 |
| `compile.compileAndShow` | Compile & view circuit | process | process | ui/mcp | — | `verilogViz.compileAndShow` | 0.1.0 |
| `compile.completeBindings` | Bulk-write bindings (complete the table) | config-write | config-write | ui/mcp | — | `verilogViz.completeBindings` | 0.1.0 |
| `compile.hierarchy` | Instance hierarchy (same owner as the tree) | read | none | mcp | — | `compile.hierarchy` | 0.4.0 |
| `fs.appendTextFile` | Append Text | file-write | file-write | ui/mcp | **HITL** | `fs.appendTextFile` | 0.6.0 |
| `fs.copyPath` | Copy Path | read | none | ui/mcp | — | `verilogViz.copyPath` | 0.2.0 |
| `fs.createFile` | New file | file-write | file-write | ui/mcp | — | `verilogViz.newVerilogFile` | 0.2.0 |
| `fs.createFolder` | New folder | file-write | file-write | ui/mcp | — | `verilogViz.newSandboxFolder` | 0.2.0 |
| `fs.delete` | Delete | file-write | file-write | ui/mcp | — | `verilogViz.deleteFile` | 0.2.0 |
| `fs.duplicateFile` | Duplicate file | file-write | file-write | ui/mcp | — | `verilogViz.duplicateFile` | 0.2.0 |
| `fs.duplicateFolder` | Copy folder | file-write | file-write | ui/mcp | — | `verilogViz.duplicateFolder` | 0.2.0 |
| `fs.import` | Import files | file-write | file-write | ui/mcp | — | `verilogViz.importFiles` | 0.2.0 |
| `fs.move` | Move | file-write | file-write | ui/mcp | — | `verilogViz.moveTo` | 0.2.0 |
| `fs.rename` | Rename | file-write | file-write | ui/mcp | — | `verilogViz.renameFile` | 0.2.0 |
| `fs.revealInOS` | Reveal in file explorer | read | none | ui/mcp | — | `verilogViz.revealInOS` | 0.2.0 |
| `fs.writeTextFile` | Write text | file-write | file-write | ui/mcp | **HITL** | `fs.writeTextFile` | 0.5.0 |
| `graph.cdc` | Clock-domain CDC candidates (heuristic) | read | none | mcp | — | `graph.cdc` | 0.6.0 |
| `graph.cone` | Fan-in/fan-out cone (impact) | read | none | mcp | — | `graph.cone` | 0.6.0 |
| `graph.drc` | File-domain DRC (seven wire-layer rules) | read | none | mcp | — | `graph.drc` | 0.6.0 |
| `graph.expr` | Expression projection (the assign-chain triplet) | read | none | mcp | — | `graph.expr` | 0.6.0 |
| `graph.hierarchy` | .djs hierarchy tree (Subcircuit recursion) | read | none | mcp | — | `graph.hierarchy` | 0.6.0 |
| `graph.impact` | Change impact surface (fanout cone + hierarchy penetration + binding back-reference) | read | none | mcp | — | `graph.impact` | 0.6.0 |
| `graph.loops` | Combinational loop detection | read | none | mcp | — | `graph.loops` | 0.6.0 |
| `graph.paths` | Point-to-point paths | read | none | mcp | — | `graph.paths` | 0.6.0 |
| `graph.read` | Read the circuit graph (structured netlist) | read | none | mcp | — | `graph.read` | 0.6.0 |
| `graph.timingShape` | Timing shape approximation (NOT timing sign-off) | read | none | mcp | — | `graph.timingShape` | 0.6.0 |
| `host.agentApproval` | Approval receipt (desktop card) | read | none | rpc | — | `agentApproval` | 0.5.2 |
| `host.appendOutput` | Write output panel | read | none | rpc | — | `appendOutput` | 0.1.0 |
| `host.compileLogSnapshot` | Read the compile-log archive (desktop host side) | read | none | rpc | — | `compileLogSnapshot` | 0.5.2 |
| `host.copyToSandbox` | Compile graph to sandbox | file-write | file-write | rpc/mcp | — | `copyToSandbox` | 0.1.0 |
| `host.getAllBindings` | Read binding chain | read | none | rpc | — | `getAllBindings` | 0.1.0 |
| `host.getConfig` | Read host config | read | none | rpc/mcp | — | `getConfig` | 0.1.0 |
| `host.importLegacyData` | One-time legacy data migration | file-write | file-write | rpc/mcp | **HITL** | `importLegacyData` | 0.1.0 |
| `host.initProject` | Initialize the .vv project skeleton (idempotent) | file-write | file-write | mcp | — | `initProject` | 0.8.0 |
| `host.jumpToSource` | Jump to source line | read | none | rpc/mcp | — | `jumpToSource` | 0.1.0 |
| `host.listDocs` | List project .djs documents | read | none | rpc | — | `listDocs` | 0.5.0 |
| `host.listSnapshots` | List the versions this file kept (rollback-net consumer) | read | none | rpc/mcp | — | `listSnapshots` | 0.5.3 |
| `host.listSources` | List project Verilog sources | read | none | rpc | — | `listSources` | 0.5.1 |
| `host.newDoc` | Create and open a .djs document (desktop-shell file bridge) | file-write | file-write | rpc | — | `newDoc` | 0.5.1 |
| `host.openDoc` | Open a .djs document (desktop-shell file bridge) | read | none | rpc/mcp | — | `openDoc` | 0.5.0 |
| `host.publishProblems` | Publish Problems | read | none | rpc | — | `publishProblems` | 0.1.0 |
| `host.readSource` | Read a source body (desktop compile path) | read | none | rpc/mcp | — | `readSource` | 0.5.1 |
| `host.restoreSnapshot` | Restore a version (the restore itself is snapshotted) | file-write | file-write | rpc/mcp | **HITL** | `restoreSnapshot` | 0.5.3 |
| `host.revealLastExport` | Reveal the last export landing | read | none | rpc | — | `revealLastExport` | 0.5.2 |
| `host.saveExportFile` | Host save-as | file-write | file-write | rpc/mcp | — | `saveExportFile` | 0.1.0 |
| `host.setConfig` | Change host configuration (agent side) | config-write | config-write | mcp | **HITL** | `setConfig` | 0.8.0 |
| `host.setDocBindings` | Write one document's binding table | config-write | config-write | rpc/mcp | — | `setDocBindings` | 0.1.0 |
| `host.status` | Read the shell's posture | read | none | rpc | — | `status` | 0.5.2 |
| `host.updateConfig` | Update host config | config-write | config-write | rpc | — | `updateConfig` | 0.5.2 |
| `host.writeTextFile` | Write a text body (desktop bridge) | file-write | file-write | rpc | — | `writeTextFile` | 0.5.2 |
| `project.doctor` | Project semantic checkup (kernel aggregation) | read | none | mcp | — | `project.doctor` | 0.4.0 |
| `res.listProject` | List compile-domain files | read | none | mcp | — | `res.listProject` | 0.2.0 |
| `res.listSandbox` | List sandbox-domain files | read | none | mcp | — | `res.listSandbox` | 0.2.0 |
| `res.parseFile` | Parser raw output, side by side | read | none | mcp | — | `res.parseFile` | 0.4.0 |
| `res.readBindingTables` | Per-layer binding table verbatim | read | none | mcp | — | `res.readBindingTables` | 0.4.0 |
| `res.readProjectFile` | Read project file | read | none | mcp | — | `res.readProjectFile` | 0.2.0 |
| `res.searchProject` | Search Project | read | none | mcp | — | `res.searchProject` | 0.6.0 |
| `sim.inputs` | Toggle the inputs panel | process | process | mcp | — | `sim.inputs` | 0.6.0 |
| `sim.readWave` | Read sandbox simulation waveform | process | process | mcp | — | `sim.readWave` | 0.6.0 |
| `sim.reset` | Reset simulation | process | process | mcp | — | `sim.reset` | 0.6.0 |
| `sim.setInputs` | Set sandbox simulation inputs | process | process | mcp | — | `sim.setInputs` | 0.6.0 |
| `sim.snapshot` | Sandbox simulation snapshot | process | process | mcp | — | `sim.snapshot` | 0.6.0 |
| `sim.speed` | Set the simulation clock rate | process | process | mcp | — | `sim.speed` | 0.6.0 |
| `sim.step` | Step the simulation once | process | process | mcp | — | `sim.step` | 0.6.0 |
| `sim.toggle` | Toggle simulation run/pause | process | process | mcp | — | `sim.toggle` | 0.6.0 |
| `sim.wave` | Toggle the waveform panel | process | process | mcp | — | `sim.wave` | 0.6.0 |
| `sys.ctxSnapshot` | Host implicit-state snapshot (reported as-is) | read | none | mcp/cli | — | `sys.ctxSnapshot` | 0.4.0 |
| `sys.describeTool` | Single-tool deep card (with gate pre-run) | read | none | mcp/cli | — | `sys.describeTool` | 0.3.0 |
| `sys.exec` | 跑一条命令（逃生舱） | process | process | mcp | **HITL** | `shell.exec` | 0.1.0 |
| `sys.getStatus` | Host status | read | none | mcp/cli | — | `sys.getStatus` | 0.2.0 |
| `sys.listTools` | Tool discovery | read | none | mcp/cli | — | `sys.listTools` | 0.2.0 |
| `sys.ping` | Liveness probe | read | none | mcp/cli | — | `sys.ping` | 0.4.0 |
| `sys.readAudit` | Read call audit | read | none | mcp/cli | — | `sys.readAudit` | 0.2.0 |
| `sys.reloadHost` | 重启 MCP 宿主 | process | process | mcp | **HITL** | `shell.reloadHost` | 0.6.0 |
| `sys.runTests` | 跑测试套件（窄门） | process | process | mcp | **HITL** | `shell.runTests` | 0.6.0 |
| `sys.selfCheck` | Calling-layer self-check (the agent's first shot) | read | none | mcp/cli | — | `sys.selfCheck` | 0.3.0 |
| `user.installTool` | Install a self-built analysis tool | config-write | config-write | mcp | **HITL** | `user.installTool` | 0.6.0 |
| `user.listTools` | List self-built analysis tools | read | none | mcp | — | `user.listTools` | 0.6.0 |
| `user.rollbackTool` | Roll back a self-built analysis tool (pointer move) | config-write | config-write | mcp | — | `user.rollbackTool` | 0.6.0 |
| `user.runTool` | Run a self-built analysis tool | read | none | mcp | — | `user.runTool` | 0.6.0 |
| `user.uninstallTool` | Uninstall a self-built analysis tool | config-write | config-write | ui/mcp | **HITL** | `user.uninstallTool` | 0.6.0 |

## 工具详情（参数 schema）

### `bindings.audit` — Audit binding integrity

Lists a document's subpart instances that are not recorded in the table and currently resolve via same-name fallback (simulates the canvas resolution chain from disk content, BFS with budget). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative document path"
    }
  },
  "required": [
    "doc"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
hits:{ctx:string,name:string,file:string}[], truncated:boolean, unexpanded:number
```

### `bindings.complete` — Write complete bindings

audit + one-click complete: writes auto-matched unrecorded instances into the document directory table using the top-level-same-origin = bare-key / deeper-level = prefixed strategy; recorded entries are never overwritten.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string"
    }
  },
  "required": [
    "doc"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
written:string[], hits:number
```

### `bindings.explain` — Single-instance resolution trace

L4 main gun: why this instance resolves to that file (or why it does not). The layer-by-layer trace mirrors the closure's own ruler: prefixed keys before bare keys, near layers override far, keys and values both folded per layer (bindingsForFile's outKey algorithm — not a second ruler); endpoint checks (file exists / contains the module / djs parseable / in the circuits list); verdict + hint (which tool to fire next with which args). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative host document"
    },
    "instance": {
      "type": "string",
      "description": "Instance name / celltype"
    }
  },
  "required": [
    "doc",
    "instance"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
doc:string, instance:string, verdict:'resolved'|'DOC_UNREADABLE'|'NO_SUCH_INSTANCE'|'BINDING_MISSING'|'BINDING_UNRESOLVED_RECORD'|'UNRESOLVED_REF'|'SCHEMA_INVALID', +hint:string, +instances:string[], +defines:string[], +hit:{layer:string,key:string,keyKind:'prefix'|'bare',raw:string,folded:string}, +tried:{layer:string,key:string,keyKind:string,hit:boolean,foldedKey?:string}[], +via:'recorded', +file:string, +cells:number, +role:'circuit'|'part', +warn:string
```

### `bindings.get` — Read bindings

For doc (root-relative .djs/.v path) = the merged effective bindings along that document's chain (near layers override far, values folded back to root-relative); without doc = the project-root table verbatim. Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative document path (optional)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
bindings:Record<string,string>
```

### `bindings.materialize` — Persist auto-bindings

Writes unrecorded-but-auto-same-name-matched resolutions into the document directory table (.djs = same-folder/root name scoring, .v = dependency closure); recorded ones are never touched. Returns the persisted entries.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string"
    }
  },
  "required": [
    "doc"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
done:string[]
```

### `bindings.set` — Write binding

Directly writes one binding into a directory layer's `.verilogviz.json` (part=null = delete the key); values are stored relative to that directory. Same semantics as the UI — hand-edited content is precious.

```json
{
  "type": "object",
  "properties": {
    "dir": {
      "type": "string",
      "description": "Directory layer (root-relative; default = project-root table)"
    },
    "celltype": {
      "type": "string",
      "description": "Instance / key name"
    },
    "part": {
      "type": [
        "string",
        "null"
      ],
      "description": "Part file (root-relative or relative to that directory; null/empty = delete)"
    }
  },
  "required": [
    "celltype"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, dir:string, file:string
```

### `circuits.editGraph` — Canvas whole-graph editing

Structural surgery batch over a .djs top-level cells: ops land in order (addCell accepts only Input/Output/Constant/Clock — combinational gates and sequential parts go through the .v compile chain then copyToSandbox), removeCell also drops wire rows referencing it (removedWires reports them as they are), addWire validates port names and directions against the staticPorts/subcircuitPorts rosters (duplicate ports and self-loops are refused), removeWire locates the wire by its source/target port pair (ambiguous multi-wire = sick-document refusal). Any rejected op rejects the whole batch (no half-done surgery — no receipt, disk untouched). Optimistic lock via expectedSha256 (a mismatch = BAD_ARGS carrying the measured value); the edited text cap is 2MB, over = TOO_LARGE. Writes go through writeWithSnapshotFs, snapshot-net revertible; the pre-edit content is stored at .vv/undo-edit/<batchId>/<rel> (single-slot ledger — a new shot replaces the previous one), and the reply carries the batchId (circuits.undoEdit restores by that number). Sick-document refusals: bad JSON / no top-level cells array = an ok:true verdict branch; nested-graph inner rows are not directly editable in phase one. On success the arm layer runs bindings.audit and reports the unrecorded/dangling counts in the reply (bindingsAudit). One HITL card per shot (a refusal leaves the disk untouched). Kernel = shared/circuitsEdit.ts (desktop mirror = protocol::circuits_edit_core). Rejections: BAD_ARGS/NOT_FOUND/BAD_REQUEST/TOO_LARGE envelopes; PARSE_ERROR passes through as an ok:true verdict branch.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Target canvas document (project-relative .djs)"
    },
    "ops": {
      "type": "array",
      "description": "The surgery batch: [{op:'addCell',id,type:'Input|Output|Constant|Clock',position:{x,y},net?/constant?,bits?,order?,label?}|{op:'removeCell',id}|{op:'addWire',source:{id,port},target:{id,port},netname?}|{op:'removeWire',source:{id,port},target:{id,port}}] — ops land in order, any rejection rejects the whole batch; at most 64 ops per batch"
    },
    "expectedSha256": {
      "type": "string",
      "description": "Optimistic lock: the file's sha256 hexdigest before the change (a mismatch = BAD_ARGS carrying the measured value; read first to take the fingerprint)"
    }
  },
  "required": [
    "path",
    "ops"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, action:'edit', ops:{op:string,...}[], counts:{cellsBefore:number,cellsAfter:number,cellsAdded:number,cellsRemoved:number,wiresAdded:number,wiresRemoved:number}, basis:{path:string,bytes:number,parser:string,sha256:string}, batchId:number, snapshot:number, bindingsAudit:{unrecorded:number,truncated:boolean} | path:string, verdict:'PARSE_ERROR', hint:string
```

### `circuits.list` — Read circuits list

The root table's explicit circuits list (the un-parts list); .djs files outside it are all parts. Idempotent read-only.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
circuits:string[]
```

### `circuits.patchCell` — Canvas cell-level patching

Patches one cell row: set:{type?,constant?,label?,net?} (values all string, only existing fields — never inventing new fields, type may not be Wire, mutually exclusive with delete, empty-string rule: type/constant/net must be non-empty, label may be cleared) or deletes the row with delete:true (also dropping wire rows whose source/target referenced it — removedWires reports them as they are). Optimistic lock via expectedSha256 (a mismatch = BAD_ARGS carrying the measured hash — read first to take the fingerprint); the patched text cap is 2MB, over = TOO_LARGE (never truncating and passing it off as a write). Writes go through the snapshot net and are revertible; unchanged (every set key from==to) skips the disk write with snapshot:null. Sick-document refusals: bad JSON / no top-level cells array = an ok:true verdict branch (the graph-family readout shape); duplicate ids / non-string current value / link rows (isLink) = BAD_REQUEST; unknown id = NOT_FOUND; nested-graph inner rows are not directly patchable in phase one. One HITL card per shot (a refusal leaves the disk untouched). Kernel = shared/circuitsPatch.ts (desktop mirror = protocol::circuits_patch_core). Rejections: BAD_ARGS/NOT_FOUND/BAD_REQUEST/TOO_LARGE envelopes; PARSE_ERROR passes through as an ok:true verdict branch.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Target canvas document (project-relative .djs)"
    },
    "id": {
      "type": "string",
      "description": "Target cell id (graph.read's cells[].id is the roster of real names)"
    },
    "set": {
      "type": "object",
      "description": "Property patch: a subset of {type?,constant?,label?,net?}, values all string; only existing fields (never inventing new fields); type may not be Wire"
    },
    "delete": {
      "type": "boolean",
      "description": "true = delete this cell row (wire rows whose source/target referenced it are dropped as well; removedWires reports them as they are)"
    },
    "expectedSha256": {
      "type": "string",
      "description": "Optimistic lock: the file's sha256 hexdigest before the change (a mismatch = BAD_ARGS carrying the measured value; read first to take the fingerprint)"
    }
  },
  "required": [
    "path",
    "id"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, id:string, action:'patch'|'delete', +changed:Record<string,{from:string,to:string}>, +removedWires:string[], counts:{cellsBefore:number,cellsAfter:number,wiresRemoved:number}, basis:{path:string,bytes:number,parser:string,sha256:string}, unchanged:boolean, snapshot:number|null, bindingsAudit:{unrecorded:number,truncated:boolean} | path:string, verdict:'PARSE_ERROR', hint:string
```

### `circuits.toggle` — Toggle part role

In the list = currently a circuit → flip back to part; not in it → mark as circuit (explicit opt-out semantics). Tree/canvas sync is done by the host subscription.

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
isCircuit:boolean
```

### `circuits.undoEdit` — Undo canvas whole-graph editing

Restores surgery batch #batchId from circuits.editGraph: reads the .vv/undo-edit/<batchId>/<rel> undo bundle → writes the pre-edit content back verbatim (through writeWithSnapshotFs — snapshot-net revertible) → clears the whole ledger. Only the latest shot is kept: a new shot replaces the previous one, consumption clears it, and re-undoing an undone batch = NOT_FOUND (the staleness criterion is the bundle being absent, regardless of the number). batchId starts at 1 (0/negative/non-integer = BAD_ARGS); once the ledger is empty the next shot starts back at 1. Reply: {ok, path, batchId, restored:1}. One HITL card per shot (a refusal leaves both bundle and disk untouched — retryable).

```json
{
  "type": "object",
  "properties": {
    "batchId": {
      "type": "number",
      "description": "The shot number to undo (the one from the circuits.editGraph reply; only the latest shot is kept — a new shot replaces the previous one)"
    }
  },
  "required": [
    "batchId"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, batchId:number, restored:number, snapshot:number
```

### `compile.auditBindings` — Audit unregistered instances (read-only)

Read: list instances across the document’s layers that resolve via same-name fallback and are not recorded in binding tables (host recomputes from disk — same ruler as the canvas banner, collectInstanceHits). Returns {doc, count, hits:[{ctx,name,file}], truncated, unexpanded} (truncated = the 300-host budget ran out and more layers stay unexpanded — don’t take a half list for the whole one; unexpanded = how many hosts were left unscanned). Idempotent, read-only.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative document path"
    }
  },
  "required": [
    "doc"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
doc:string, count:number, hits:{ctx:string,name:string,file:string}[], truncated:boolean, unexpanded:number
```

### `compile.closure` — Dependency closure

Compile dependency closure of a .v entry (topological file list + top module). R152 binding authority: un-bound instances land in bindingErrors (use bindings.set to record). Idempotent read-only; no file contents (large).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string",
      "description": "Entry .v (root-relative or fsPath)"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
topModule:string, files:string[], bindingErrors:string[]
```

### `compile.compileAndShow` — Compile & view circuit

L6: compile one compile-domain source (root-relative .v/.sv/.vh) and push the circuit to the canvas panel; path required (2026-11-07 ruling ③, aligned with the desktop shell: the via:'activeEditor' branch is retired—no path, no compile; the lenient default deferred errors to an uglier place). Same execution body as the command-palette / editor-title button (lazy panel + closure compile + push; those two UI entries resolve the active editor themselves, not via this tool). Idempotent (re-push overwrites); returns {via}.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "root-relative .v/.sv/.vh (required—to compile the canvas current document use the command palette / editor-title button)"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
via:'path'
```

### `compile.completeBindings` — Bulk-write bindings (complete the table)

L6: same kernel as the banner’s "complete the table" (collectInstanceHits scans unrecorded instances per layer → completeFromHits writes current resolutions into each layer’s table; recorded entries untouched, values layer-relative). Optionally pass hits (replay of compile.auditBindings output for precise control). Returns {doc, scanned, written, truncated, unexpanded} (truncated = the scan ran out of budget, so only half got written — the reply doesn’t lie; R196/#101. unexpanded = how many hosts were left unscanned). Broadcasts bindingsChanged so live canvases clear their banners.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "root-relative document path (.v/.sv/.vh/.djs)"
    },
    "hits": {
      "type": "array",
      "description": "optional: prefetched hits [{ctx,name,file}] (omit = host rescans)"
    }
  },
  "required": [
    "doc"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
doc:string, scanned:number, written:number, truncated:boolean, unexpanded:number
```

### `compile.hierarchy` — Instance hierarchy (same owner as the tree)

L4 (P3): entry (root-relative .v) as root, fully expanded into a flat table with depth (cap 4) — using the hierarchy tree's own drill-down owner (hierInstancesOf/buildHierDefIndex extracted from HierarchyTree, cycle guard on the same chain ruler); instance-level since T4: instance = the instance name, module = the instantiated type, line = the line of that instantiation (parseVerilogInstanceRows; the old type-level first-current-line has been retired). What the tree shows, the agent can ask. Budget 500 nodes + 64KB reply cap (truncated+total reported honestly). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "entry": {
      "type": "string",
      "description": "Root-relative .v entry"
    },
    "depth": {
      "type": "number",
      "description": "Drill depth (cap 4, default 4)"
    }
  },
  "required": [
    "entry"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
entry:string, root:string, depthCap:number, total:number, truncated:boolean, nodes:{chain:string,instance:string,module:string,defFile:string|null,line:number|null,depth:number}[], +note:string | entry:string, verdict:'BAD_EXT'|'NOT_FOUND', hint:string
```

### `fs.appendTextFile` — Append Text

Append a UTF-8 segment to the END of a Verilog source or note file (never overwrites existing content; missing file is created, missing parent dir is refused; total length after append capped at 2MB; .djs / binding tables / .vv/* are refused — same reach discipline as fs.writeTextFile; non-idempotent, do not blind-replay).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string",
      "description": "target file (root-relative, fsPath or file: uri) — must live inside the current project"
    },
    "content": {
      "type": "string",
      "description": "Segment to append verbatim at the end (bring your own \\n for a newline)"
    }
  },
  "required": [
    "uri",
    "content"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
uri:string, bytes:number, appended:number, created:boolean, snapshot:number|null
```

### `fs.copyPath` — Copy Path

Absolute path to the clipboard (idempotent, no side effects).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string
```

### `fs.createFile` — New file

kind=verilog: minimal compilable template; kind=sandbox: empty canvas `{"cells":[]}` plus a folder binding table (folder with parts gets a table). Opening the editor is the caller's job.

```json
{
  "type": "object",
  "properties": {
    "dir": {
      "type": "string",
      "description": "Target folder on disk (default = project root)"
    },
    "name": {
      "type": "string",
      "description": "File name (may include a subpath; the extension is auto-appended)"
    },
    "kind": {
      "type": "string",
      "enum": [
        "verilog",
        "sandbox"
      ],
      "description": "default verilog"
    }
  },
  "required": [
    "name"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
uri:string
```

### `fs.createFolder` — New folder

Segment-level sanitization (.. escapes die) + recursive folder creation (may include subpaths).

```json
{
  "type": "object",
  "properties": {
    "dir": {
      "type": "string"
    },
    "name": {
      "type": "string",
      "description": "May include subpaths"
    }
  },
  "required": [
    "name"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
uri:string
```

### `fs.delete` — Delete

Delete a file/folder (goes to the recycle bin); bindings and circuit names pointing at it get cleaned up (G1). Inside the project there is no per-shot approval — provided a snapshot is taken first (.vv/snapshots). When the snapshot is unavailable (binary / over 2MB / unreadable / folder with non-regular members) it degrades back to per-shot confirmation. Outside the project the three tiers apply (ask = authorization prompt / auto = per-shot nod / full = no asking). The reply carries snapshot = the slot number.

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string",
      "description": "The file/folder to delete"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, snapshot:number|null, snapshotDegraded?:string
```

### `fs.duplicateFile` — Duplicate file

Copies within the same folder with (n) numbering; the duplicate's role does not follow (defaults to circuit).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, uri:string
```

### `fs.duplicateFolder` — Copy folder

Recursively copies `x` → `x 副本 (n)`; when the copy contains .djs a binding table is created automatically.

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, uri:string
```

### `fs.import` — Import files

Copies the given external files into the target folder: domain filter (exts) + (n) dedup + .djs into the parts table. The file picker lives in the caller (agents pass sources directly).

```json
{
  "type": "object",
  "properties": {
    "destDir": {
      "type": "string",
      "description": "Target folder on disk"
    },
    "sources": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Source file (fsPath/file: uri) list"
    },
    "exts": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Allowed extensions (default v/sv/djs)"
    }
  },
  "required": [
    "destDir",
    "sources"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
written:string[], skipped:number
```

### `fs.move` — Move

Moves a file/folder into the target folder; (n) dedup, self-loop rejected, in-place no-op; binding records move along (G1).

```json
{
  "type": "object",
  "properties": {
    "src": {
      "type": "string",
      "description": "Source file/folder"
    },
    "destDir": {
      "type": "string",
      "description": "Target folder"
    }
  },
  "required": [
    "src",
    "destDir"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
uri:string
```

### `fs.rename` — Rename

Renames a file or folder; binding values / host:: prefixed keys / root circuits move along (G1). Input is single-segment sanitized (../ cannot escape the workspace). Invalid name / same name / target occupied = error (no silent ok:false).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string",
      "description": "Target file/folder (project-root-relative, fsPath, or file: uri)"
    },
    "newName": {
      "type": "string",
      "description": "New name (single segment)"
    }
  },
  "required": [
    "uri",
    "newName"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, uri:string
```

### `fs.revealInOS` — Reveal in file explorer

Calls the workbench revealFileInOS to locate the file/folder (idempotent).

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string"
    }
  },
  "required": [
    "uri"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true
```

### `fs.writeTextFile` — Write text

Write a whole UTF-8 text into any text file inside the project (overwrite-style, 2MB cap); overwriting an existing file no longer needs extra confirmation (a snapshot is taken first, so it is recoverable); .djs / binding tables (structured artifacts with their own owners) are refused; writing text outside the project still follows the R190 reach discipline.

```json
{
  "type": "object",
  "properties": {
    "uri": {
      "type": "string",
      "description": "target file (root-relative, fsPath or file: uri) — must live inside the current project"
    },
    "content": {
      "type": "string",
      "description": "the full new body (overwrite; this tool has no diff/patch semantics)"
    },
    "overwrite": {
      "type": "boolean",
      "description": "overwrite confirmation flag (this shell snapshots before overwriting so it is recoverable, so no extra prompt is raised — the key only feeds the type gate)"
    }
  },
  "required": [
    "uri",
    "content"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
uri:string, bytes:number, created:boolean, replacedBytes:number|null, snapshot:number|null
```

### `graph.cdc` — Clock-domain CDC candidates (heuristic)

Reads a .djs and finds cross-clock-domain candidate edges: domain labeling (the net a Dff.clk lands on = its clock domain; domain name = net name, root = that net's driver) → crossings (Dff.out→Dff.in connected on the combinational subgraph with different domains) → synchronizer pattern (a chain of ≥2 DFFs directly hanging on the same net in the same domain from the to-side = likely-synced with syncChainLen, otherwise unsynchronized). **severity is always info — "please look here", not "this is broken"**. False positives/negatives are honestly listed in caveats (same clock via different ports judged as two domains = false positive; dividers treated as new domains; gated clocks/clock muxes not recognized; only the DFF direct-chain synchronizer pattern is recognized — handshake/FIFO schemes are all missed; the domain anchor set recognizes only Dff.clk (FSM.clk and Memory's rdNclk/wrNclk take no part in domain labeling; widening the anchors is a later cut)). A Dff with a floating clk has no domain label ⇒ excluded from judgment + named in note (truthful omission, never guessing a domain). Idempotent read-only. Kernel = shared/graphCdc.ts (the combinational subgraph is the same buildCombGraph as graph.loops; desktop mirror = protocol::graph_cdc_reply). Golden sample cdc_two.djs (two domains: one likely-synced + one unsynchronized). Rejections: the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, domains:{name:string,root:{cell:string,port:string}|null,seqCells:number}[], crossings:{from:{cell:string,port:string,domain:string},to:{cell:string,port:string,domain:string},verdict:'unsynchronized'|'likely-synced',severity:'info',syncChainLen?:number}[], truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.cone` — Fan-in/fan-out cone (impact)

Compute the signal cone from one port: fanout = what it drives, fanin = what drives it. Port-level BFS (net edges + cell through-edges); boundary honestly records stop points (sequential/io/depth/budget — never silently truncated pretending to be the full cone). Default sequential (through-edges of the whole sequential-primitive family Dff/Memory/FSM are broken = boundary stop); crossHierarchy defaults to false. Idempotent read-only. Kernel = shared/graphAnalysis.ts (same semantics as the desktop Rust mirror graph_cone_reply; golden samples in tests/golden/graph-analysis/). Rejections: phantom port / off-vocabulary args = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "from": {
      "type": "object",
      "properties": {
        "cell": {
          "type": "string"
        },
        "port": {
          "type": "string"
        }
      },
      "description": "Cone start port (a real name from graph.read cells[].ports)"
    },
    "direction": {
      "type": "string",
      "enum": [
        "fanin",
        "fanout"
      ],
      "description": "Default fanout (with the signal flow); fanin = backward"
    },
    "depth": {
      "type": "integer",
      "description": "BFS depth cap 0..64 (default ∞; hitting the cap records boundary.why=depth)"
    },
    "stopAt": {
      "type": "string",
      "enum": [
        "sequential",
        "io",
        "none"
      ],
      "description": "Default sequential: stop at sequential cells (Dff); io = stop at IO; none = pass through everything (budget still applies)"
    },
    "crossHierarchy": {
      "type": "boolean",
      "description": "Default false: the cone stops at subcircuit boundaries (pass true to cross = expand full)"
    }
  },
  "required": [
    "path",
    "from"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, from:{cell:string,port:string}, direction:'fanin'|'fanout', cone:{cells:{cell:string,portsReached:string[],depthMin:number}[],nets:string[],boundary:{reached:{cell:string,port:string,why:'sequential'|'io'|'depth'|'budget'}[]}}, total:number, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[] | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.drc` — File-domain DRC (seven wire-layer rules)

Runs DRC on the .djs: seven wire-layer rules (dangling-wire/dead-link/missing-port/self-loop/bad-direction/width-mismatch/multi-driver) plus five file-domain rules (undriven-input/unused-output/subcircuit-port-gap/slice-gap/param-sanity). rules narrows to a subset (off-vocabulary names get BAD_ARGS by name). Devices/port tables/nets come from the graph.read shape (one parsing owner); links and device parameters are read from the raw document (the shape folds Wires into nets and never returns parameters — dangling/dead/self-loop and slice/extend/groups evidence only exists in the raw text). Endpoints on cells outside the vocabulary skip the port-family checks. severity: wire-layer and param-sanity = error; the four net-layer rules = warn (deliberately floating / unread / overlapping slices have legitimate readings). Idempotent read-only. Kernel = shared/graphDrc.ts (same semantics as the desktop Rust mirror graph_drc_reply; golden samples drc_seven.djs and drc_net5.djs). Rejections: off-vocabulary rules = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "rules": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "dangling-wire",
          "dead-link",
          "missing-port",
          "self-loop",
          "bad-direction",
          "width-mismatch",
          "multi-driver",
          "undriven-input",
          "unused-output",
          "subcircuit-port-gap",
          "slice-gap",
          "param-sanity"
        ]
      },
      "description": "Run only a subset (default: all twelve); off-vocabulary names get BAD_ARGS by name"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, issues:{rule:string,severity:'error'|'warn',where:{link:string,cell?:string,port?:string},msg:string}[], counts:Record<string,number>, total:number, basis:{path:string,bytes:number,parser:string}, caveats:string[] | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.expr` — Expression projection (the assign-chain triplet)

Reads a .djs into the assign-chain triplet: exprLines (one expression line per driven net — the `n5 = n1 & n2` shape, each line annotated `  // cN:Type`; black-box families inlined with short ids: DFF[cN](clk, d; extras in port-table order) / no clock = DLATCH[cN](d), FSM[cN](in, clk, arst) with all three ports always present, Memory = MEMRD[cN:rd0](addr; …) plus MEMWR[cN:wr0](data=…, addr=…; …) with no LHS plus the words/abits/bits config annotation, MUX[cN:selw](sel, rows) (selw=1 goes ternary `sel ? in1 : in0`), SEXT[cN: in>out], SUB[cN: ct], UNKNOWN[cN: Type]) + cellMap (cN ↔ the real cell id/type/celltype/label — under cone narrowing only the referenced cells are kept, cN stays in full-model order) + omissions (the five counters dangling/multiDriver/undriven/unknownPorts/unconnectedOut, same criteria as graph.drc, full-model scope — still global under outputs narrowing). Granularity = whole-wire vectors (per-bit differences on a bus are not resolved; per-bit ailments go to graph.drc); Memory reports only its port lines and config annotation (memory contents are never emitted — read them in the canvas MemoryView); Subcircuit inlining goes through expand:full. **expr is the fifth .djs projection — it answers "what does this circuit compute"; structure/cone/ailments/timing each have their own owners (graph.read/cone/drc/timingShape), never use this as a full-graph readout** (caveats carry this on every shot). expand has three tiers (none/shallow/full, default shallow); outputs narrows to an output cone (fixed-point iteration: a line with driven∈cone is kept, deps fold in, side-effect lines stay with their cell); an expression reply over 64KB = TOO_LARGE refusal carrying the measured byte count (never truncating and passing it off as the full expression) — the way out is outputs narrowing. Idempotent read-only. Kernel = shared/graphExpr.ts (model layer = the same graphReadReply as graph.read; desktop mirror = protocol::graph_expr_reply). Golden samples lexicon_seq.djs (12 lines) / lexicon_full.djs (43 lines). Rejections: expand/outputs off-vocabulary = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "expand": {
      "type": "string",
      "enum": [
        "none",
        "shallow",
        "full"
      ],
      "description": "Subcircuit expansion tier: none (opaque = unknownPorts) / shallow (default; nested graph derives ports without inlining) / full (inner cells recurse into the flat graph, the host emits no line)"
    },
    "outputs": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Narrow to an output cone (this graph's net names come from graph.read's nets[].name; empty array / unknown names = BAD_ARGS)"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, basis:{path:string,bytes:number,parser:string}, expand:'none'|'shallow'|'full', +outputs:string[], +cone:{roots:string[],kept:number,dropped:number}, exprLines:string[], cellMap:{c:string,id:string,type:string,celltype:string|null,label:string|null}[], omissions:{dangling:number,multiDriver:number,undriven:number,unknownPorts:number,unconnectedOut:number}, counts:{cells:number,nets:number,lines:number}, truncated:boolean, caveats:string[] | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.hierarchy` — .djs hierarchy tree (Subcircuit recursion)

Expands the .djs Subcircuit recursion tree into a flat table: {chain (parent/instance, same shape as compile.hierarchy), instance, celltype, defSource:inline|binding, depth, cellsInside}; instanceCount accumulates per celltype (repeated instances each expanded). reportShadowNets:true = cross-layer same-name IO tag reconciliation: same name landing in different union-find groups (same name ≠ connected — netname is a local label), listed one by one. defSource:binding (externally referenced part without an inline graph in the file) = binding tables are outside the kernel's reach ⇒ cellsInside is recorded as -1, truthfully absent. Depth cap 8 (depth vocabulary 1..8); cells/links caps shared with graph.read; 64KB binary truncation on the reply. Idempotent read-only. Kernel = shared/graphHierarchy.ts (nested tree read from the raw document; shadow same-group judgment uses the graph.read full-expansion shape — one owner for the union-find; desktop mirror = protocol::graph_hierarchy_reply). Golden samples hier_two.djs (two levels) / hier_shadow.djs (same-name reconciliation) / hier_binding.djs (missing external reference). Rejections: depth outside the cap or non-boolean reportShadowNets = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "depth": {
      "type": "number",
      "description": "Expansion depth (1..8, default 8 = safety cap); outside the cap gets BAD_ARGS"
    },
    "reportShadowNets": {
      "type": "boolean",
      "description": "true = include shadowNets cross-layer same-name reconciliation (default false)"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, entry:string, depthCap:number, flat:{chain:string,instance:string,celltype:string,defSource:'inline'|'binding',depth:number,cellsInside:number}[], instanceCount:Record<string,number>, total:number, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +shadowNets:{name:string,scopes:string[],note:string}[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.impact` — Change impact surface (fanout cone + hierarchy penetration + binding back-reference)

"Who eats the change if I touch this": a fanout cone from target ({cell,port?} = the cell's output face, port defaults to all out ports | {net} = the net's drivers), run on the same graph.cone kernel per start point with stopAt:sequential. The reply carries direct:{nets,cells} (the combinational domain touched) + downstream:{seqCellsReached (registers reached), ioReached (IO reached), subcircuitPortsExited (instance ports penetrated/touched)}. crossHierarchy defaults to **true** (an impact surface without penetration is worthless — opposite to graph.cone's default false). When target is a Subcircuit instance ⇒ affectedFiles = the .djs files in the project that reference this celltype (the shared/graphImpact.ts::affectedFilesOf judgment shared by both shells). Phantom cell/port/net = BAD_ARGS (never run an empty cone from a phantom start and call it "no impact"); undriven net ⇒ empty cone + a truthful note. Idempotent read-only. Kernel = shared/graphImpact.ts (cones reuse coneReply per start point — never a second BFS; desktop mirror = protocol::graph_impact_reply). Golden sample impact-hier.djs (changing a lower-level part output reaches the top-level register). Rejections: two-shape target violations / phantom names = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "target": {
      "type": "object",
      "properties": {
        "cell": {
          "type": "string"
        },
        "port": {
          "type": "string"
        },
        "net": {
          "type": "string"
        }
      },
      "description": "{cell:string, port?:string} | {net:string}, pick one (both/neither present = BAD_ARGS)"
    },
    "crossHierarchy": {
      "type": "boolean",
      "description": "Penetrate Subcircuits (default true — opposite to graph.cone's default)"
    }
  },
  "required": [
    "path",
    "target"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, target:{cell:string,port?:string}|{net:string}, direct:{nets:string[],cells:string[]}, downstream:{seqCellsReached:string[],ioReached:string[],subcircuitPortsExited:{cell:string,port:string}[]}, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +targetCelltype:string, +affectedFiles:string[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.loops` — Combinational loop detection

Detects electrical combinational loops (signals circling without registers — the prime suspect behind simulation oscillation / multiple sources): Tarjan SCC on the combinational subgraph after breaking the through-edges of the whole sequential-primitive family (Dff/Memory/FSM); an SCC larger than 1 is a loop. Not the same family as findPartCycle (part-reference cycles). Idempotent read-only. Kernel = shared/graphAnalysis.ts::loopsReply (same semantics as the desktop Rust mirror graph_loops_reply; golden samples: loop_and mutual-feedback loop / dff_loop edge-break countercase / half_adder loop-free case). Caveats stated honestly: artificial feedback loops through Memory async-read ports follow the edge-break table; cross-subcircuit loops are missed by default (pass crossHierarchy:true to cross).

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "crossHierarchy": {
      "type": "boolean",
      "description": "Default false: does not cross subcircuits (cross-layer loops are missed; stated in caveats); true = expand full"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, loops:{sccId:number,cells:string[],netNames:string[],size:number}[], total:number, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.paths` — Point-to-point paths

Port-level paths from→to: shortest = one BFS shortest path (length = edge count; hops include the start, whose via is null), all = depth-limited simple-path enumeration (maxDepth≤64 / maxPaths≤32; hitting a cap sets truncated:true — never silently truncated pretending to be exhaustive). Runs on the same combinational subgraph as graph.loops: sequential through-edges always broken (a Dff is an endpoint, not a channel — the "how many combinational stages into register D" question is the primary case; sequential paths through Dff belong to P1); fixed shallow expansion, never crosses Subcircuits. The all mode runs loop detection first: loops present = note listing them (path enumeration is only valid once loops are broken). Idempotent read-only. Kernel = shared/graphAnalysis.ts::pathsReply (same semantics as the desktop Rust mirror graph_paths_reply; golden samples: two_paths dual-route / loop_and loop note / reg_chain unreachable pin). Rejections: phantom endpoint / off-vocabulary mode / out-of-cap args = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "from": {
      "type": "object",
      "properties": {
        "cell": {
          "type": "string"
        },
        "port": {
          "type": "string"
        }
      },
      "description": "Start port (a real name from graph.read cells[].ports)"
    },
    "to": {
      "type": "object",
      "properties": {
        "cell": {
          "type": "string"
        },
        "port": {
          "type": "string"
        }
      },
      "description": "End port"
    },
    "mode": {
      "type": "string",
      "enum": [
        "shortest",
        "all"
      ],
      "description": "Default shortest = one BFS shortest path; all = depth-limited simple-path enumeration (dedup within a path)"
    },
    "maxPaths": {
      "type": "integer",
      "description": "Path-count cap for all mode, 1..32 (default 32; hitting it sets truncated:true)"
    },
    "maxDepth": {
      "type": "integer",
      "description": "Path-length cap in edges, 1..64 (default 64)"
    }
  },
  "required": [
    "path",
    "from",
    "to"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, from:{cell:string,port:string}, to:{cell:string,port:string}, mode:'shortest'|'all', paths:{hops:{cell:string,port:string,via:'wire'|'cell'|null}[],length:number}[], total:number, unreachable:boolean, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.read` — Read the circuit graph (structured netlist)

Read a .djs sandbox circuit as a structured graph: cells (with derived ports) / nets (union-find groups + drivers) / subcircuits (hierarchy index) / unknownPorts (off-vocabulary reported honestly, never guessed). expand = none/shallow (default)/full (full inlines nested-graph cells into the flat graph with prefixed ids and bridges instance ports); include narrows sections (cells/nets/ports). Caps: cells ≤ 20000 / links ≤ 40000 — over-cap means TOO_LARGE with measured counts (never truncated-pretending-full); reply 64KB binary-trimmed with truncated/total/note. Kernel = shared/graphModel.ts (same semantics as the desktop Rust mirror; golden samples in tests/golden/graph-read/). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "expand": {
      "type": "string",
      "enum": [
        "none",
        "shallow",
        "full"
      ],
      "description": "Default shallow: Subcircuit ports derived from the embedded graph but not inlined; none = opaque (lands in unknownPorts); full = recursive inline"
    },
    "include": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "cells",
          "nets",
          "ports"
        ]
      },
      "description": "Narrow the reply sections (default: everything); ports governs the per-cell port tables"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, bytes:number, +cells:{id:string,type:string,celltype:string|null,bits:number,net:string|null,label:string|null,ports:{name:string,dir:'in'|'out',bits:number}[]}[], +nets:{name:string,bits:number,members:{cell:string,port:string}[],drivers:{cell:string,port:string}[]}[], subcircuits:{instance:string,celltype:string,chain:string}[], unknownPorts:string[], truncated:boolean, total:number, basis:{path:string,bytes:number,parser:string,sha256:string}, +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `graph.timingShape` — Timing shape approximation (NOT timing sign-off)

Reads a .djs and reports the timing shape: inputToReg/regToReg combinational levels (DAG longest path: 1 level per in-vocabulary combinational cell — gates/selectors/arithmetic/compare/reduce and wiring cells included, 0 for wires, 1 for a Subcircuit black box; top-3 worst + histogram; regToReg carries pairs = connected source-sink pairs, sources/sinks recognized only at Dff/FSM in/out ports — Memory's register semantics live in the rdN/wrN port families) + clockTree/resetTree (net level: fanout and the reaches{dff,memory,fsm} three-family distribution; clock ports = Dff/FSM.clk plus Memory's rdNclk/wrNclk, the reset tree recognizes only arst-family ports — srst never enters the tree). **levels carry no delay/wire/technology — a structural shape, not timing sign-off; real timing goes through STA tools** (caveats carry this sentence on every shot). With a combinational loop present ⇒ maxLevels is truthfully null + note (never inventing numbers on a loop; the loop list lives in graph.loops); clockTree/resetTree do not depend on the DAG and run regardless. Fixed shallow expansion (Subcircuit black box counts 1 level). include narrows to a subset of the four sections (off-vocabulary names get BAD_ARGS). Idempotent read-only. Kernel = shared/graphTiming.ts (the graph is the same buildCombGraph as graph.loops; desktop mirror = protocol::graph_timing_shape_reply). Golden sample timing_pipeline.djs (3-stage pipeline, 2/4/1 levels). Rejections: off-vocabulary include = BAD_ARGS envelope; the three read-side verdicts (BAD_EXT/NOT_FOUND/PARSE_ERROR) pass through as ok:true verdict branches.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .djs"
    },
    "include": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "inputToReg",
          "regToReg",
          "clockTree",
          "resetTree"
        ]
      },
      "description": "Run only a subset (default: all four sections); off-vocabulary names get BAD_ARGS by name"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, path:string, combinationalLoopPresent:boolean, inputToReg:{maxLevels:number|null,worst:{from:{cell:string,port:string},to:{cell:string,port:string},levels:number}[],histogram:{levels:number,count:number}[]}, regToReg:{maxLevels:number|null,worst:[],pairs:number|null}, clockTree:{nets:{net:string,fanout:number,reaches:{dff:number,memory:number,fsm:number}}[]}, resetTree:{nets:[]}, truncated:boolean, basis:{path:string,bytes:number,parser:string}, caveats:string[], +note:string | path:string, verdict:'NOT_FOUND'|'BAD_EXT'|'PARSE_ERROR', hint:string
```

### `host.agentApproval` — Approval receipt (desktop card)

R163-C 18th method · approval receipt: a human verdict on the desktop approval card goes back to the bridge thread (finding the in-flight item = settle it; missing it = NOT_FOUND truth — already timed out / already answered / wrong id). The same-named arm on the vscode side always answers NOT_FOUND: over there HITL is the native VS Code modal, nothing is in flight on this line (the semantic leg of the two-shell roster equation)

```json
{
  "type": "object",
  "properties": {
    "approvalId": {
      "type": "string",
      "description": "The approvalId from the card event (same string as the ledger traceId)"
    },
    "approved": {
      "type": "boolean",
      "description": "true = allow this shot; false = refuse (both settle it)"
    },
    "choice": {
      "type": "string",
      "description": "Reply word for the three-choice card (session/permanent/deny — §2.3 outside-project tiers; mutually exclusive with approved)"
    }
  },
  "required": [
    "approvalId"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
resolved:boolean
```

### `host.appendOutput` — Write output panel

webview to output-panel log line (a relay with no side effects)

```json
{
  "type": "object",
  "properties": {
    "text": {
      "type": "string",
      "description": "The verbatim text to append (the host does not process it)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
null
```

### `host.compileLogSnapshot` — Read the compile-log archive (desktop host side)

R202 20th method · compile-log archive exit: the desktop arm reads .vv/logs/compile.log (appended verbatim, 256KB cap trims the head with a marker) and problems.json (latest snapshot overwrites) into {log, problems, archivedAt}; both files missing = empty snapshot with archivedAt null (never archived vs archived-empty stay distinguishable). Bundle 2 lets CanvasApp restore from it at boot; the vscode shell answers an empty snapshot with a truthful note (its logs live in the live Output panel). Idempotent read

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
log:string, problems:array, archivedAt:number|null, note?:string
```

### `host.copyToSandbox` — Compile graph to sandbox

Compile graph to sandbox .djs on disk (each sub-part bound explicitly, M5)

```json
{
  "type": "object",
  "properties": {
    "files": {
      "type": "array",
      "description": "Item 0 = the main circuit; the rest are subparts (each written as `<name>.djs` with its folder's binding table)",
      "items": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "description": "`folder/name` — do not include the .djs suffix (the host appends it)"
          },
          "content": {
            "type": "string",
            "description": "Canvas serialization string {cells:[…]}"
          }
        }
      }
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
string[]
```

### `host.getAllBindings` — Read binding chain

Read binding chain

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative document path = merged along the directory chain (near layers override); without it = the project-root table verbatim"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
Record<string,string>
```

### `host.getConfig` — Read host config

Read host config

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean,timeoutMs:number}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null
```

### `host.importLegacyData` — One-time legacy data migration

One-time migration of legacy localStorage entries (idempotent because existing files are never overwritten)

```json
{
  "type": "object",
  "properties": {
    "items": {
      "type": "array",
      "description": "Legacy localStorage records; since X18 they may carry the identity trio (key/role/bindings) — when present, folder binding tables are written along",
      "items": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "description": "Entries without an extension are written as `.v` (the source half's path)"
          },
          "content": {
            "type": "string"
          },
          "key": {
            "type": "string",
            "description": "Legacy batch-internal id — used only as this batch's linkage key"
          },
          "role": {
            "type": "string",
            "enum": [
              "part"
            ],
            "description": "This one is an editable part"
          },
          "bindings": {
            "type": "object",
            "description": "celltype → the legacy id of that part in the same batch (by name: duplicates/sanitization can link the wrong file)"
          }
        }
      }
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
string[]
```

### `host.initProject` — Initialize the .vv project skeleton (idempotent)

Idempotently creates the two .vv project-skeleton files: the project file (the protocol template) plus .gitignore (the rules table for machine-local/volatile files that stay uncommitted). Files that already exist are never overwritten (hand-edited content is sacred) — only missing ones are filled in; the reply carries created/kept as two lists of root-relative names. Zero arguments (the target root is the project root); approval-free — it creates the protocol’s own two constants, with nothing to overwrite.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
created:string[], kept:string[]
```

### `host.jumpToSource` — Jump to source line

Canvas double-click on a cell → jump back to the source line (the read arm of reverse navigation). file = the root-relative source the caller names (same refusing owner as openDoc: absolute, drive-letter or `..` = BAD_ARGS on the spot), not on disk = NOT_FOUND; line = the line to scroll to (default 0). Each shell takes its own navigation arm: the vscode shell opens a text editor scrolled to that line, the desktop shell launches the system default program. Since R504 (#193, cut A4 navigation batch) the mcp surface is open: the agent’s exit for guiding the user to the code, read-only with no side effects and no approval

```json
{
  "type": "object",
  "properties": {
    "file": {
      "type": "string",
      "description": "Root-relative path"
    },
    "line": {
      "type": "number",
      "description": "0-based (editor convention)"
    }
  },
  "required": [
    "file"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
null
```

### `host.listDocs` — List project .djs documents

L4 desktop file bridge: list project .djs documents (the home card data source). The reply carries three things: {docs,total,truncated} — total is the count before the cap and truncated says whether the cap bit; the home line "how many in total / how many listed" reads those two keys and never counts its own cards. The listing rule has one owner for both shells in shared/projectScan — skips node_modules/dist/target/dot-directories, depth 9, UTF-8 byte order, list capped at 200, and only the first workspace folder is scanned

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
docs:string[], total:number, truncated:boolean
```

### `host.listSnapshots` — List the versions this file kept (rollback-net consumer)

R289/#191 rollback-net consumer - version list: reads this file’s rows from <project root>/.vv/snapshots/index.jsonl and returns them newest-first. The three numbers answer three different things (versions = what fits under the list cap, total = matches before the cap, truncated = whether the cap bit); every row carries present = the slot still exists on disk, indexPresent keeps “never snapshotted” apart from “unreadable”, and unreadableRows counts index lines that could not be parsed instead of swallowing them. Read-only, idempotent. Since R503 (#193) the mcp surface is open: the agent has to see the rollback options before rollback is even a topic (first half of cut A7, full reversal — this one is read-only with no side effects; the R327 (#192) seal was aimed at the restore power, the old “no mcp surface” line sealed both at once and is unsealed here for the record; the restore tool opens in the same cut, with approval).

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Project-root-relative file name (inside the project; absolute paths, drive letters and `..` are refused)"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string, versions:{seq:number,at:number,oldBytes:number,newBytes:number,present:boolean}[], total:number, truncated:boolean, indexPresent:boolean, unreadableRows:number, keep:number
```

### `host.listSources` — List project Verilog sources

L4 desktop file bridge: list project compile-domain sources (.v/.sv/.vh, domain owner = shared/verilogDomain) — the data source for the home Verilog-project card and for the canvas fetching its own source. The reply carries three things: {sources,total,truncated} (total is the pre-cap count, truncated says whether the cap bit). Same listing owner as listDocs (shared/projectScan: skips node_modules/dist/target/dot-directories, depth 9, byte order, list capped at 200): a generated .v under dist/ is not a source, both shells judge it the same way

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
sources:string[], total:number, truncated:boolean
```

### `host.newDoc` — Create and open a .djs document (desktop-shell file bridge)

L4 desktop file bridge: create a new .djs in the project root (empty canvas seed, duplicate names auto-suffixed (n)) and open it — the only from-the-project start path in the desktop shell

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "root-relative file name; .djs appended when missing"
    }
  },
  "required": [
    "name"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
opened:string
```

### `host.openDoc` — Open a .djs document (desktop-shell file bridge)

L4 desktop file bridge: open a .djs by root-relative path (Rust registers the current document and pushes init, vscode routes to the custom editor command — one semantic in both shells). Missing path or escaping = BAD_ARGS, not on disk = NOT_FOUND, and the reply’s opened = the root-relative name actually opened. Since R504 (#193, cut A4 navigation batch) the mcp surface is open: the agent’s exit for putting a circuit in front of the user’s eyes, read-only with no side effects and no approval

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "root-relative .djs path"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
opened:string
```

### `host.publishProblems` — Publish Problems

Publish Problems

```json
{
  "type": "object",
  "properties": {
    "items": {
      "type": "array",
      "description": "One item = one Problems entry; line=null means no line available (do not fake line 1)",
      "items": {
        "type": "object",
        "properties": {
          "fileName": {
            "type": "string",
            "description": "Workspace-root-relative path"
          },
          "line": {
            "type": [
              "number",
              "null"
            ],
            "description": "1-based; null = unknown"
          },
          "message": {
            "type": "string"
          },
          "severity": {
            "type": "string",
            "enum": [
              "error",
              "warning"
            ]
          }
        }
      }
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
null
```

### `host.readSource` — Read a source body (desktop compile path)

L4 desktop file bridge: read one source/part body (the readText interface of the closure engine buildClosure). Range = compile domain plus .djs/.gate parts; escaping = BAD_ARGS, missing = NOT_FOUND, over the 2 MiB cap = TOO_LARGE

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "root-relative path; scope = compile domain .v/.sv/.vh ∪ parts .djs/.gate, byte-capped per file"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
name:string, content:string
```

### `host.restoreSnapshot` — Restore a version (the restore itself is snapshotted)

R289/#191 rollback-net consumer - restore one version: writes that slot’s bytes back verbatim (overwrite; no silent path rewriting). The restore itself goes through the net, so the current version is kept as a new snapshot and a wrong pick can be undone the same way (the snapshot key means the same thing as in fs.writeTextFile). requiresApproval = true: on the mcp surface every shot goes through a HITL approval card — the same fact shape and diff preview as fs.writeTextFile, so the card shows what gets overwritten and what it becomes; the extension’s rpc line gates the same way (the canvas rides dispatch as caller surface `rpc`, and the own-UI exemption only recognizes callers with surface `ui`, so the person at the canvas confirms on the card too); the desktop rpc line stays direct (whoever sits at the canvas is the one clicking). R503 (#193) reversal record: R327 (#192) had sealed the mcp surface — granting the agent rollback power would let it silently overwrite hand edits made after its last write, turning the safety net against its user, and reopening would be its own project with the same fact shape plus approval — this cut is that project, the escape hatch engaged as written (the write safety net stays: every agent write is already snapshotted, one click restores). Missing slot = NOT_FOUND, saying whether the index never had that version or the slot was already pruned to the keep cap; over the read cap = TOO_LARGE; skipped directory, `..` traversal or absolute path = BAD_ARGS.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Project-root-relative file name"
    },
    "seq": {
      "type": "number",
      "description": "Which version to restore (ask listSnapshots for the numbers)"
    }
  },
  "required": [
    "path",
    "seq"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string, bytes:number, restoredFrom:number, snapshot:number|null, created:boolean
```

### `host.revealLastExport` — Reveal the last export landing

R212 · closing #2 of §4 (reveal-the-landing): highlights the most recent human-face export landing in the system file manager (extension shell routes through the workbench revealFileInOS, the desktop arm spawns `explorer /select,<landing>` — only the spawn matters, the explorer exit code is not trustworthy). No arguments = the gate: no path ever crosses the bridge (the old "only inside the project root" gate tightens into a stronger one — there is no path to accept at all); the landing lives only in the host, recorded the moment the write succeeds, and a landing outside the project counts too (since R211 the spot is the user's own choice). Nothing exported yet this session = NOT_FOUND. Not on the mcp surface: an agent popping explorer windows is the R170 ruler in reverse

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true
```

### `host.saveExportFile` — Host save-as

Two outcomes branch by caller (R167d): an interactive caller (canvas = a person in front of the screen) gets the native save dialog; a non-interactive caller (mcp/cli = agent) gets no dialog — the name is sanitized, lands in the project root, yields to duplicates with (n), the same outcome as the desktop shell. Since R299 / #192 the receipt is three keys each saying one thing: savedAs = the landing spot (root-relative inside the project, absolute outside it; null when cancelled), cancelled = the user walked away on purpose (only the human face can ever be true), snapshot = which version the pre-write snapshot net kept the overwritten file as (null when nothing was overwritten). The old shape was string|false, and that false was read both as "the user pressed cancel" and as "the landing spot is falsy" — callers could not tell the user action from the programs own failure

```json
{
  "type": "object",
  "properties": {
    "base64": {
      "type": "string",
      "description": "The bytes to write out (base64; messages travel the JSON channel — do not pass a Uint8Array directly)"
    },
    "defaultName": {
      "type": "string",
      "description": "Default file name (decides the save dialog's extension filter)"
    },
    "mime": {
      "type": "string",
      "description": "Caller semantic annotation (currently only for logs/docs)"
    }
  },
  "required": [
    "base64",
    "defaultName"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
savedAs:string|null, cancelled:boolean, snapshot:number|null
```

### `host.setConfig` — Change host configuration (agent side)

R505 (#193, cut A6 settings write) — the agent-side settings write channel: same argument shape as host.updateConfig (key = a relative name inside the write-side roster, plus value), validated by the same roster before writing — outside the roster = NOT_FOUND, type/enum/range mismatch = VALUE_REJECTED with why, empty key = BAD_ARGS; same write target too, the project’s .vscode/settings.json (the desktop arm edits JSONC in place preserving shape — comments/trailing commas/BOM are never mangled, an unparseable file is refused rather than overwritten), live canvases get a configChanged push, and the reply is a fresh getConfig of the same shape. ⚠ Why not just flip host.updateConfig onto the mcp surface: its rpc line is the human-face channel of SettingsPanel / the settings page, and in the extension shell the rpc line passes the same approval gate as mcp — flipping requiresApproval on would trap the human behind their own settings page. So the agent side gets this separate tool: requiresApproval = true, every shot passes a HITL card (facts = which key changes to what value, the 12th approval fact), nothing lands without a nod. Idempotent write surface, mcp endpoint only (the human face keeps host.updateConfig on rpc, card-free).

```json
{
  "type": "object",
  "properties": {
    "key": {
      "type": "string",
      "description": "The key to update (a relative name inside the write-side roster, e.g. sandbox.gridSize or language; outside the roster = NOT_FOUND refusal — the count in that sentence is computed from the roster, never hand-typed)"
    },
    "value": {
      "type": [
        "string",
        "number",
        "boolean"
      ],
      "description": "New value — validated key by key against the write-side roster before writing (type/enum/range mismatch = VALUE_REJECTED refusal with why; for the two blankMeansUnset strings, an empty string means \"unsaid\")"
    }
  },
  "required": [
    "key",
    "value"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean,timeoutMs:number}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null
```

### `host.setDocBindings` — Write one document's binding table

Writes the binding chain plus name-collision/rename migration; the watcher broadcast makes it take effect immediately with the same authority; return value = the root-relative path of that table (an unnamed document must not write a table = empty string)

```json
{
  "type": "object",
  "properties": {
    "docName": {
      "type": "string",
      "description": "Root-relative document path; the table lands in its folder layer"
    },
    "bindings": {
      "type": "object",
      "description": "Overwrites only this document's entries (v0.4: other files' prefixed keys do not land in this table, hand-edited entries are untouched; this document always produces prefixed keys)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
string
```

### `host.status` — Read the shell's posture

R195 19th method · posture readout: which shell, are the gates and the ledger in place, is the bridge listening, how many approvals are in flight — the data source behind the desktop corner badge line (the square #15 said was missing). The same-named arm on the vscode side answers the vscode shape; do not poll it (every shot is booked) — refresh on events: once at boot, when an approval card appears or clears, and when an agent round ends. Since R200/#117 it also carries an `audit` block = audit-channel health (lines lost, and the last reason a write failed); note that the `ready`/`pending` pair is same-named but not synonymous across shells — the desktop writes one line per call with no buffer, so `pending` is always 0 and `ready` only says whether the ledger directory exists on disk. Since R200/#115 it also carries an `agent` block = which backend is answering right now plus which roster entries this machine can actually run (single source of the roster = `shared/agentBackends.json`, consumed by the panel header and its backend picker; `apiKeyPresent` only says whether one was filled in — the key value itself never reaches the screen nor the ledger)

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
shell:string, projectRoot:string, projectRootSource:string,gatesPresent:boolean, bridgeListening:boolean, pendingApprovals:number, override:{present:boolean,narrowed:boolean,rejects:string[],closedSurfaces:string[],readError:string|null}, grants:{present:boolean,active:boolean,boundSubjects:string[],notes:string[],readError:string|null}, audit:{ready:boolean,pending:number,lost:number,lastError:string|null}, agent:{backend:string,model:string|null,apiKeyPresent:boolean,rows:{id:string,label:string,bin:string,envKey:string,available:boolean,why:string}[]}
```

### `host.updateConfig` — Update host config

R203, the 21st tool: update one verilogViz setting in place (#155/#120 latter half). Args: key (a relative name inside the **write-side roster**, e.g. sandbox.gridSize or language; outside the roster = NOT_FOUND, and the count in that sentence is computed from the roster) plus value (checked key by key against the roster before writing: type/enum/range mismatch = VALUE_REJECTED refusal with why — never "write first, let ignored tell later". Before R236/#171 this tool asked the **folding rules** instead, and folding only knows the on-screen keys: validating a write-only key like language through it left ignored empty, i.e. any value passed). Both shells write the same store: the project's .vscode/settings.json (the extension shell uses the Workspace target; the desktop arm edits JSONC in place preserving shape — comments/trailing commas/BOM are never mangled, an unparseable file is refused rather than overwritten, and the key lands exactly where the reader will look, else nothing is written). Live canvases get a configChanged push afterwards; the reply is a fresh getConfig of the same shape (one round trip brings the refresh along). ⚠ The language row changes the wording of the **current** screen in place — the live canvas re-renders without reload or remount, so an unsaved canvas survives. Idempotent write surface, exposed on the rpc endpoint — the human face calls it directly (SettingsPanel / the settings page, no approval card); the agent side gets its own host.setConfig instead (mcp surface, requiresApproval with a HITL card every shot, R505/#193 A6)

```json
{
  "type": "object",
  "properties": {
    "key": {
      "type": "string",
      "description": "The key to update (a relative name inside the write-side roster, e.g. sandbox.gridSize or language; outside the roster = NOT_FOUND refusal — the count in that sentence is computed from the roster, never hand-typed)"
    },
    "value": {
      "type": [
        "string",
        "number",
        "boolean"
      ],
      "description": "New value — validated key by key against the write-side roster before writing (type/enum/range mismatch = VALUE_REJECTED refusal with why; for the two blankMeansUnset strings, an empty string means \"unsaid\")"
    }
  },
  "required": [
    "key",
    "value"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
compile:{topModule?:string,yosysOptions?:string,noFlatten:boolean,noOpt:boolean,autoRecompile:boolean,timeoutMs:number}, sandbox:{gridSize:number,showGrid:boolean,snapToGrid:boolean,wireStyle:string,defaultBits:number,autoStartSim:boolean,simSpeedMs:number,foldConstants:boolean}, bindings:{policy:string}, agent:{backend:string,allowShell:boolean}, editorFontSize?:number, sourceKind:string, sourcePath:string|null, sourceError:string|null, ignored:{key:string,why:string}[], languageRaw:string|null
```

### `host.writeTextFile` — Write a text body (desktop bridge)

L4 desktop file bridge: write a whole text body into a file inside the project (vscode side calls `toolsFs.writeSourceText` — the same implementation as the agent-side tool, the six refusals live in exactly one place; the desktop Rust mirror is protocol.rs write_text_at, kept equal by three tauriMirror pins). Range = .v/.sv/.vh/.svh/.md/.txt; .djs / binding tables / .vv have their own save paths and are never written from here. requiresApproval = false: a canvas save is already a human act, a second prompt would be double-confirmation; the agent-side approval sits on fs.writeTextFile (its real refusal witnesses are the extHost 3766 five-shot cell). The reply carries a fifth key `snapshot` = which version this overwrite left in the rollback net (null when the file is new): the net snapshots for this write either way, and both faces — desktop Rust and this shell dispatch — hand back the same set of keys

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative target name inside the project; .djs/.verilogviz.json/.vv are out of range — canvases and binding tables each have their own save paths"
    },
    "content": {
      "type": "string",
      "description": "the full new body (overwrite; this tool has no diff/patch semantics)"
    },
    "overwrite": {
      "type": "boolean",
      "description": "(no gate since the 2026-11-04 loosening) overwriting takes a snapshot first and is recoverable; passing this flag is optional"
    }
  },
  "required": [
    "path",
    "content"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string, bytes:number, created:boolean, replacedBytes:number|null, snapshot:number|null
```

### `project.doctor` — Project semantic checkup (kernel aggregation)

L5: one shot answering how broken this project is, where, and which tool fixes each — the aggregation layer is not a third ruler: missing = collectInstanceHits verbatim; unresolved = each layer's table values verified on-site through readMetaAt+resolveLayerValue (same endpoint criteria as explain); tables = every .verilogviz.json on disk parsed and shape-checked; closure = closureOf (defaults to the latest compile job's entry); probe = D1 gate pre-run (no execution). Verdicts sorted error→warn→info; info level collapsed by default, deep:true expands it (ruling §8.3). Host budget 60, 128KB cap (truncated+total). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "dir": {
      "type": "string",
      "description": "Check only this directory subtree (root-relative; default = whole project)"
    },
    "probe": {
      "type": "string",
      "description": "Also pre-run one tool's gates (name = sys.listTools; no execution = zero side effects)"
    },
    "deep": {
      "type": "boolean",
      "description": "true = expand info-level findings (default: error/warn only)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
files:{scanned:number,parseErrors:{path:string,msg:string,line:number|null}[]}, bindings:{hosts:{doc:string,missing:string[],unresolved:{key:string,value:string,why:string}[]}[],truncated:boolean}, tables:{malformed:{path:string,why:string}[]}, closure:{entry:string|null,ok:boolean,bindingErrors:string[]}|null, probe:{id:string,surface:string,subject:string,surfaceOpen:boolean,surfaceGlobalOpen:boolean,surfaceInTool:boolean,granted:boolean,needsApproval:boolean,requiresApproval:boolean,missingArgs:string[],blockers:string[],verdict:'ready'|'blocked'}|null, verdicts:{id:string,sev:'error'|'warn'|'info',what:string,where:string,nextTool:string,nextArgs:string}[], infoSuppressed:number, total:number, +truncated:true, +note:string
```

### `res.listProject` — List compile-domain files

Project tree (compile-domain .v/.sv/.vh + all folders, skipping node_modules and dot-prefixed; depth guard 16). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
files:{name:string,kb:number}[], folders:string[]
```

### `res.listSandbox` — List sandbox-domain files

The sandbox half of the project tree (.djs). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
files:{name:string,kb:number}[], folders:string[]
```

### `res.parseFile` — Parser raw output, side by side

L4 (P5): the same file bytes fed to two parsers — main column = the main-repo shared/verilogParse (module ports parseModulePorts, instantiation connections parseInstantiations, compile-verification lineage); lite column = the extension-side verilogParseLite (tree/compile-panel lineage). divergence reports the two outputs' diff sets, primitivesIgnored the diff of the three primitive-skip tables — divergences (the dff family skipped by one table but not the other = case r80) are reported side by side, never masked; convergence is a separate campaign (ruling §8.1). .djs is single-column (cells/subcircuits/inputs/outputs = the audit family's vocabulary). 256KB cap (truncated arrays marked). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative .v/.sv/.vh or .djs"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string, kind:'verilog', bytes:number, parsers:{main:{modules:{name:string,ports:{name:string,direction:string,width:number,isSigned:boolean}[],instances:{name:string,module:string,line:number,connections:{port:string,expr:string}[]}[]}[],lite:{modules:string[],instances:string[],instancesWithLines:{name:string,line:number}[]}}}, divergence:{modules:{onlyMain:string[],onlyLite:string[]},instances:{onlyMain:string[],onlyLite:string[]},mainSelfDiff:string[]}, primitivesIgnored:{onlyInstancesTable:string[],onlyInstantiationsTable:string[],liteVsMainInstances:{onlyLite:string[],onlyMain:string[]},note:string}, +truncated:true, +capBytes:number | path:string, kind:'djs', bytes:number, parseError:string|null, cells:number, subcircuits:string[], inputs:string[], outputs:string[], +truncated:true, +capBytes:number | path:string, verdict:'NOT_FOUND'|'BAD_EXT', hint:string
```

### `res.readBindingTables` — Per-layer binding table verbatim

L3: for doc (or dir) = the verbatim content of every `.verilogviz.json` layer from root to that directory (bindings.get only gives the merged result; here you see each layer's circuits/bindings/extra keys). Per-table caps: 32KB / 200 keys — a truncated layer truthfully reports `bindingsTotal`/`bindingsIncluded`/`bindingsBytes`/`capHit` (which cap actually bound it), and the top level adds `truncated` + `droppedKeys` (how many keys the whole chain is missing). A lone boolean never pretends "this is everything". Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "doc": {
      "type": "string",
      "description": "Root-relative document path"
    },
    "dir": {
      "type": "string",
      "description": "or a directory only (that directory's chain to root)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
chain:{dir:string,path:string,exists:boolean,circuits?:string[],bindings?:Record<string,unknown>,bindingsTotal?:number,bindingsIncluded?:number,bindingsBytes?:number,capHit?:string,extraKeys?:string[]}[], truncated:boolean, droppedKeys:number
```

### `res.readProjectFile` — Read project file

Reads a text file under the project root (sanitizeRel rejects ../ and absolute traversal; over 2MB rejected). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative path"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
path:string, size:number, content:string
```

### `res.searchProject` — Search Project

Search all project text by literal or regex (caseSensitive/regex/wholeWord flags default off; query capped at 512 chars; four budgets — 1000 matches / 200 files with matches / 20000 scanned files / 128MiB read — with truncatedReason naming the one that bit; columns are 1-based character columns. Dot-files, excluded dirs like node_modules, binaries and files over 2MB stay out of reach; **credential files (.env/.npmrc/opencode.json/*.key/*.pem family) are skipped** — roster = shared/credentialFiles.json). Read-only, idempotent.

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string",
      "description": "Query string (literal, or regex when the regex flag is on; empty is refused)"
    },
    "caseSensitive": {
      "type": "boolean",
      "description": "Case sensitive (default false)"
    },
    "regex": {
      "type": "boolean",
      "description": "Interpret as regular expression (default false = literal)"
    },
    "wholeWord": {
      "type": "boolean",
      "description": "Whole-word match wrapped in \\b (default false)"
    },
    "include": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Only scan these globs (** crosses directories, * does not cross /)"
    },
    "exclude": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "description": "Skip these globs"
    }
  },
  "required": [
    "query"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
results:[{file:string,hits:[{line:number,col:number,len:number,text:string,textTruncated:boolean}]}], matchCount:number, truncated:boolean, truncatedReason:'match'|'file'|'scan'|'bytes'|null, scannedFiles:number
```

### `sim.inputs` — Toggle the inputs panel

Toggle the active canvas input panel; twice restores it. Works on compile and sandbox canvases. This does not return inputs; use sim.snapshot. Broadcasts by default; a named canvas kind with none visible times out after 5000 ms with TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Which canvas kind executes this (default = broadcast to both — whichever is open executes itself; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with no such canvas on screen = 5000ms without a receipt, TOOL_TIMEOUT)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sim.readWave` — Read sandbox simulation waveform

Reads the current sandbox circuit waveform channels and latest sample (channels/sample) without advancing the clock. path must be the currently open sandbox .djs (root-relative); a mismatch = BAD_ARGS. Sandbox-only: the compile canvas honestly refuses.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative sandbox .djs path; must equal the currently open document"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
channels:array, sample:object
```

### `sim.reset` — Reset simulation

Resets the live canvas simulation to its initial state (idempotent: repeated resets = the same initial state). ⚠ Capability matrix: only the sandbox canvas accepts it (the compile canvas is a read-only render with no reset) — explicit canvas=compile returns an honest ok:false refusal (UNSUPPORTED). Defaults to sandbox only; naming a canvas kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Reset is sandbox-only; omitted canvas targets sandbox (so the compile canvas cannot win with UNSUPPORTED); explicit compile is honestly refused; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sim.setInputs` — Set sandbox simulation inputs

Validate and set sandbox inputs as one batch. Prefer snapshot input ids; unique labels are accepted. Single-bit pins take 0/1; multi-bit pins (bits>1, e.g. NumEntry) also take an integer within 0..2^bits-1 or an equally wide 01 bit string. Unknown keys, duplicate labels, or invalid values reject the batch. path must be the currently open sandbox .djs (root-relative; open it with host.openDoc first). Returns updated and current inputs. Sandbox only.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative sandbox .djs path; must equal the currently open document"
    },
    "inputs": {
      "type": "object",
      "description": "Map of input id or unique label to a value (for example {\"dev1\":1,\"en\":0}); id takes priority, duplicate labels require id. Single-bit pins take 0/1; multi-bit pins (bits>1) also take an integer within 0..2^bits-1 or an equally wide 01 bit string. Unknown keys or invalid values reject the entire batch."
    }
  },
  "required": [
    "path",
    "inputs"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
updated:array, inputs:array
```

### `sim.snapshot` — Sandbox simulation snapshot

Read the current sandbox simulation snapshot without advancing the clock. Inputs contain id/label/value. path must identify the currently open root-relative sandbox .djs; mismatch returns BAD_ARGS. Sandbox only.

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "Root-relative sandbox .djs path; must equal the currently open document"
    }
  },
  "required": [
    "path"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
running:bool, paused:bool, speedMs:number, inputs:array, outputs:array, nets:array
```

### `sim.speed` — Set the simulation clock rate

Sets the live canvas simulation clock rate (milliseconds per tick, 1..2000 inclusive; idempotent — setting the same value again keeps the same state). ⚠ The compile canvas only accepts a 1..2000 rate (out of range = BAD_ARGS); the sandbox canvas writes it into sandboxSettings (persisted config). Default broadcasts to both canvas kinds; naming a canvas kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Which canvas kind executes this (default = broadcast to both — whichever is open executes itself; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with no such canvas on screen = 5000ms without a receipt, TOOL_TIMEOUT)"
    },
    "ms": {
      "type": "number",
      "description": "Simulation tick milliseconds (1..2000 inclusive; out of range = BAD_ARGS)"
    }
  },
  "required": [
    "ms"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sim.step` — Step the simulation once

Advances the live canvas simulation by one step (watch propagation tick by tick while paused; both the compile and sandbox canvases accept it). Default broadcasts to both canvas kinds — if both are open both execute (the first receipt wins; the ack payload.canvas names the canvas that executed, R632); naming a canvas kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Which canvas kind executes this (default = broadcast to both — whichever is open executes itself; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with no such canvas on screen = 5000ms without a receipt, TOOL_TIMEOUT)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sim.toggle` — Toggle simulation run/pause

Toggles the live canvas simulation between running and paused (both the compile and sandbox canvases accept it; idempotency: the state flips, twice = back to the original). Default broadcasts to both canvas kinds — if both are open both execute (the first receipt wins; the ack payload.canvas names the canvas that executed, R632); naming a canvas kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Which canvas kind executes this (default = broadcast to both — whichever is open executes itself; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with no such canvas on screen = 5000ms without a receipt, TOOL_TIMEOUT)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sim.wave` — Toggle the waveform panel

Toggles the live canvas waveform panel between open and closed (flips, twice = back to the original; both the compile and sandbox canvases accept it). Default broadcasts; naming a canvas kind with none on screen = 5000ms without a receipt, TOOL_TIMEOUT.

```json
{
  "type": "object",
  "properties": {
    "canvas": {
      "type": "string",
      "enum": [
        "compile",
        "sandbox"
      ],
      "description": "Which canvas kind executes this (default = broadcast to both — whichever is open executes itself; the ack payload.canvas names the canvas that actually executed, R632; naming a kind with no such canvas on screen = 5000ms without a receipt, TOOL_TIMEOUT)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, payload:object
```

### `sys.ctxSnapshot` — Host implicit-state snapshot (reported as-is)

L2 what is on stage: active editor / last text uri / sandbox sticky file / compile Panel and latest compile job / live canvas list / visible tabs. Built for P3 (the implicit-context hijack family): agents must not guess who is on stage — every write operation's target still needs explicit args; this tool is for seeing only. Every field can be null, and null is also the truth.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
activeEditor:{path:string|null,languageId:string}|null, lastTextUri:string|null, activeSandboxDoc:{name:string,role:'circuit'|'part'}|null, compilePanel:{open:boolean,lastJob:{entry:string,files:number,refs:number}|null}, openDocs:{name:string,dirty:boolean}[], visibleTabs:{label:string,kind:string,active:boolean}[]
```

### `sys.describeTool` — Single-tool deep card (with gate pre-run)

Depth D1: a tool's entire truth = registry card (title/description/parameter schema) + contract card (perm/sideEffects/surfaces/ref/approval/since) + gate pre-run (which of gates 1-4 would block this shot, which required args are missing, which present args have the wrong type) + the tool's latest audit rows (with traceId). Does not execute the handler = zero side effects. Agents must not probe signatures by really firing.

```json
{
  "type": "object",
  "properties": {
    "tool": {
      "type": "string",
      "description": "Tool id verbatim (fs.rename / host.getConfig…); rpc method names must not be bare — prefix with host."
    },
    "args": {
      "type": "object",
      "description": "The args you intend to pass (checked for required-arg presence and declared types — same ruler as the execution gate since #135; no writes, no execution)"
    },
    "surface": {
      "type": "string",
      "enum": [
        "ui",
        "rpc",
        "mcp",
        "cli"
      ],
      "description": "Which endpoint to judge gate 2 by (default = the caller's own). Diagnostic tools hang on all endpoints, so asking from the agent line whether the canvas line works is a legitimate question"
    },
    "subject": {
      "type": "string",
      "description": "Which subject to judge gate 3 by (default = the caller's own). Gate-bypass channel: returns a judgment only, no execution"
    }
  },
  "required": [
    "tool"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
tool:string, ref:string, asked:{surface:string,subject:string,askedSurface:string,surfaceFallback:boolean}, caller:{subject:string,surface:string,interactive:boolean}, card:{id:string,title:string,description:string,schema:object}|null, contract:{perm:string,sideEffects:string,surfaces:string[],ref:string,requiresApproval:boolean,idempotent:boolean,since:string|null,returns:string}|null, gates:{id:string,surface:string,subject:string,surfaceOpen:boolean,surfaceGlobalOpen:boolean,surfaceInTool:boolean,granted:boolean,needsApproval:boolean,requiresApproval:boolean,missingArgs:string[],badTypes:string[],blockers:string[],verdict:'ready'|'blocked'}, recent:{ts:string,verdict:string,subject:string,channel:string,ms:number,note:string|null,traceId:string}[], auditDate:string, auditExists:boolean
```

### `sys.exec` — 跑一条命令（逃生舱）

T3 逃生舱：工程根起一条命令（先开 verilogViz.agent.allowShell 开关，再每枪 HITL 点头；⛔ 常驻进程，超时帽 120s，输出回交尾 8KB；每一枪落账前先记回退点 rollback head/dirty＝只记位置、⛔ 自动还原）。

```json
{
  "type": "object",
  "properties": {
    "command": {
      "type": "string",
      "description": "要跑的命令整句（Windows＝cmd /C 语义）。审批卡上只念头 160 字，长句请自己拆短"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
{exitCode,timedOut,exitMs,stdout,truncated,tail,rollback:{head:string|null,dirty:boolean|null,why:string|null}}
```

### `sys.getStatus` — Host status

Contract version/surfaces/tool ledger size/project root + three live gauges (activation checkpoints / bridge state / openDocs live canvases / lastCompile latest compile job). Idempotent read-only.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
apiVersion:string, surfacesGlobal:Record<string,boolean>, contractTools:number, registeredTools:number, projectRoot:string, activation:object, bridge:object, openDocs:{name:string,dirty:boolean}[], lastCompile:{entry:string,files:number,refs:number}|null
```

### `sys.listTools` — Tool discovery

discoverTools: every registered tool's id/title/description/parameter schema/contract attributes. Agents must rely on this — do not guess signatures from experience.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
apiVersion:string, surfacesGlobal:Record<string,boolean>, tools:{id:string,title:string,description:string,schema:object,perm?:string,sideEffects?:string,surfaces?:string[],requiresApproval:boolean,dynamicApproval?:boolean,ref?:string,since?:string,returns?:string,timeoutMs?:number,maxConcurrent?:number}[], total:number, scope:string, userRegistry:{scope:string,tools:array} | apiVersion:string, surfacesGlobal:object, tools:array, total:number, scope:string
```

### `sys.ping` — Liveness probe

L0 sub-millisecond probe: is the extension alive, how far did activate get (checkpoint ledger — the half-alive illusion killer), is the MCP bridge listening, how long has it been up. Zero args, zero side effects — the agent's first shot.

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
alive:true, activation:{done:boolean,failedAfter:string|null,checkpoints:{stage:string,atMs:number,err?:string}[],uptimeMs:number}, bridge:{listening:boolean,pipe:string|null,conns:number,skipped:string|null}
```

### `sys.readAudit` — Read call audit

readLogs: reads the last N lines of `.vv/audit/trace-YYYY-MM-DD.jsonl` (hyphenated, byte-identical to the apiAudit sink string; default 50, cap 200); no ledger = empty. Idempotent read-only.

```json
{
  "type": "object",
  "properties": {
    "date": {
      "type": "string",
      "description": "YYYY-MM-DD (default today). The sink filename is concatenated from this string directly — no other separators; to spare callers the guessing, 8-digit plain numbers (YYYYMMDD) are normalized too"
    },
    "limit": {
      "type": "number",
      "description": "Line count (default 50)"
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
exists:boolean, date:string, total:number, lines:object[], file:string, integrity:object
```

### `sys.reloadHost` — 重启 MCP 宿主

重启 MCP 宿主进程（装了新工具/改了设置后免手重启即生效）。每枪一张 HITL 卡；回包先走、重启垫后，中枪瞬间的内存缓冲由 C7 预落账兜着。

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
{restarting:boolean}
```

### `sys.runTests` — 跑测试套件（窄门）

跑本仓测试套件：suite=vitest→pnpm test（工程根）、suite=cargo→cargo test（src-tauri）。可选 filter 过滤（vitest＝档名子串、cargo＝测试名子串）。⛔ 自由命令——要 shell 找 sys.exec；无 allowShell 开关，窄门即替代。每枪一张 HITL 卡；超时帽 300s；输出回交头 4KB＋尾 4KB。

```json
{
  "type": "object",
  "properties": {
    "suite": {
      "type": "string",
      "enum": [
        "vitest",
        "cargo"
      ],
      "description": "跑哪套测试：vitest＝pnpm test（工程根）、cargo＝cargo test（src-tauri）"
    },
    "filter": {
      "type": "string",
      "description": "可选过滤串（vitest＝档名子串；cargo＝测试名子串）。⛔ 以 - 开头（防旗注入），字符集限定字母/数字/_-:./ 与空格"
    }
  },
  "required": [
    "suite"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
{exitCode,timedOut,exitMs,stdout,truncated,tail}
```

### `sys.selfCheck` — Calling-layer self-check (the agent's first shot)

Depth D2: one shot answering whether this API is usable right now, which gate is blocking, and where to look — effective contract size and surface switches, registry-vs-contract bidirectional drift, project override .vv/api.json load result and rejection reasons, grants profile liveness and its warnings, three faces of the audit channel (no ledger / still buffered / empty day file) + today's verdict stats and recent denials (with traceId). Optional probe pre-runs one tool. No write operations.

```json
{
  "type": "object",
  "properties": {
    "probe": {
      "type": "object",
      "description": "Pre-runs one tool's gates (same ruler as sys.describeTool); if given, also answers whether you can fire it now",
      "properties": {
        "tool": {
          "type": "string"
        },
        "args": {
          "type": "object"
        },
        "surface": {
          "type": "string",
          "enum": [
            "ui",
            "rpc",
            "mcp",
            "cli"
          ],
          "description": "Which endpoint to judge by (default = the caller's own)"
        },
        "subject": {
          "type": "string",
          "description": "Which subject to judge gate 3 by (default = the caller's own)"
        }
      },
      "required": [
        "tool"
      ]
    }
  }
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
apiVersion:string, schemaVersion:string|null, surfacesGlobal:Record<string,boolean>, contractTools:number, registeredTools:number, drift:{registeredOffContract:string[],pendingHandlers:string[]}, override:{present:boolean,rejects:string[],narrowed:boolean,closedSurfaces:string[],readError:string|null}, grants:{present:boolean,active:boolean,bound:Record<string,string[]>,notes:string[],readError:string|null}, audit:{ready:boolean,pending:number,date:string,exists:boolean,total:number,byVerdict:Record<string,number>,denials:{ts:string,ref:string,verdict:string,subject:string,channel:string,note?:string|null,traceId:string}[],lost:number,lastError:string|null}, caller:{subject:string,surface:string,interactive:boolean}, verdict:'ready'|'attention', findings:string[], +probe:{id:string,surface:string,subject:string,surfaceOpen:boolean,surfaceGlobalOpen:boolean,surfaceInTool:boolean,granted:boolean,needsApproval:boolean,requiresApproval:boolean,missingArgs:string[],blockers:string[],verdict:'ready'|'blocked'}
```

### `user.installTool` — Install a self-built analysis tool

Installs a user.* analysis tool (ephemeral:true = session-only, gone when the window closes; default = persisted into .vv/tools/ at project level — the directory is the version history, current is the pointer, and it is reloaded at startup): manifest validation (name bare ^[a-z][a-z0-9]{0,31}$ + title≤60 + semver version + inputSchema + returns≤300 + perm read-only + selfTest{input,expectShape}) → collisions with the built-in roster / reserved prefixes rejected → script forbidden-token scan (any hit of require/import/process/fetch/globalThis/eval/Function(/constructor[/__proto__/child_process/execSync rejects — the scan is the gate, the binding-free sandbox is the wall) → selfTest actually runs in the sandbox with a shape check (expectShape: every key present and types equal, values not compared; failure = SELFTEST_FAILED, zero registration and zero residue). Reinstalling the same version = ALREADY_EXISTS. Idempotency: same-version same-sha = idempotent refusal, same-version different-content = conflict refusal, a different version = enrolled as a new version. Sandbox = Node vm frozen whitelist (synchronous semantics: run returning a thenable = USER_TOOL_FAULT; 5s cap = TOOL_TIMEOUT; output >64KB = TOO_LARGE). Rejection codes: manifest vocabulary/collision = SCHEMA_INVALID; forbidden token = FORBIDDEN_TOKEN; selfTest failure = SELFTEST_FAILED — each code carries its own wording.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "Bare name (never with the user. prefix — the registry adds it); must match manifest.name"
    },
    "script": {
      "type": "string",
      "description": "Full script text: a single export function run(input, api) entry (synchronous semantics)"
    },
    "manifest": {
      "type": "object",
      "description": "Contents of tool.json (six required keys: name/title/version/inputSchema/returns/selfTest)"
    },
    "ephemeral": {
      "type": "boolean",
      "description": "true = session-only; default = persisted into .vv/tools/ (project level)"
    }
  },
  "required": [
    "script",
    "manifest"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, installed:string, version:string, sha256:string, ephemeral:boolean
```

### `user.listTools` — List self-built analysis tools

Lists the user.* self-built tools currently on the roster: name/title/version/versions (session scope keeps only the current version, §8.4)/installedAt/source/scriptSha256, each carrying origin:'user', with reply scope:'user-registry' (same source as the userRegistry segment of sys.listTools — never mixed into the built-in tools/total; the smoke roster pins the built-in set). Idempotent read-only. Rejections: none (an empty roster is truthfully an empty array).

```json
{
  "type": "object",
  "properties": {}
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, tools:{name:string,title:string,version:string,versions:string[],installedAt:string,source:string,scriptSha256:string,origin:string}[], scope:string
```

### `user.rollbackTool` — Roll back a self-built analysis tool (pointer move)

Moves the current pointer of user.<name> back to version `to` (must be in the versions list, otherwise NOT_FOUND with the on-roster versions — never silently landing on an arbitrary version). **No approval**: the target is a version the human already saw on the install card (its scriptSha256 is on the books, USER_TOOLS §4.4). Pointer move, zero file changes, idempotent. Project level = rewrites the on-disk current and swaps the target version into the roster (what runs is the rolled-back version); session scope keeps only the current version (§8.4) ⇒ to = current version = idempotent ok, anything else = NOT_FOUND. Rejections: not installed = NOT_REGISTERED (hint points at user.listTools); to off-list = NOT_FOUND.

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "user.<name> (the bare name is also accepted)"
    },
    "to": {
      "type": "string",
      "description": "Target version (must be in the versions list)"
    }
  },
  "required": [
    "name",
    "to"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, tool:string, version:string
```

### `user.runTool` — Run a self-built analysis tool

Runs an installed user.* tool: {tool:"user.<name>", params?, graphPath?}. params are checked against manifest.inputSchema (missing required key / wrong type = BAD_ARGS with the key named); graphPath = the .djs to analyze (the arm pre-reads it and folds the graph into input.graph via graph.read — never implicit context: if you want the graph, pass it explicitly). The sandbox runs synchronously (5s / 64KB caps). Reply {ok, tool, version, result, basis:{graphPath, graphSha256, scriptSha256}} (graphSha256 = computed from the .djs on disk; null when no graphPath). Idempotent read-only (perm=read forever — self-built tools have no write side). Rejections: never installed / uninstalled = NOT_REGISTERED (hint points at user.installTool); params off schema = BAD_ARGS; sandbox failure family = USER_TOOL_FAULT/TOOL_TIMEOUT/TOO_LARGE.

```json
{
  "type": "object",
  "properties": {
    "tool": {
      "type": "string",
      "description": "user.<name> (the bare name is also accepted)"
    },
    "params": {
      "type": "object",
      "description": "Call arguments (checked against manifest.inputSchema)"
    },
    "graphPath": {
      "type": "string",
      "description": "Root-relative .djs to analyze (the arm pre-reads it and folds the graph into input.graph)"
    }
  },
  "required": [
    "tool"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, tool:string, version:string, result:unknown, basis:{graphPath:string|null,graphSha256:string|null,scriptSha256:string} | ok:true, tool:string, verdict:'NOT_FOUND'|'BAD_EXT', hint:string
```

### `user.uninstallTool` — Uninstall a self-built analysis tool

Removes user.<name>: project level = deletes the whole .vv/tools/<name>/ directory (the empty .vv/tools directory is kept, §8.3) and drops the roster row; session scope = drops the in-memory row. Afterwards user.listTools lacks the row and user.runTool reports NOT_REGISTERED. Every call shows an HITL card (contract requiresApproval — a denied approval leaves both disk and roster untouched). Not installed = NOT_REGISTERED (idempotent refusal, hint points at user.listTools).

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "user.<name> (the bare name is also accepted)"
    }
  },
  "required": [
    "name"
  ]
}
```

成功回值（`returns`·失败一律抛 `ToolError`，⛔ 在这一栏表达）：

```ts
ok:true, removed:string
```

## 尚未收编（第二批挂账）

- webview RPC：待迁 **0** 颗（契约 rpc 面在册 22 颗已全部走 `executeTool`；名册正本＝`dispatch.ts` 那颗 `RPC_METHODS`，对账锁拿它与契约 rpc 投影双向钉）。
- 桌面独有 **2** 颗（agentConfig / agentRun）——契约行留着喂桌面 `gate_rpc`，扩展壳有意⛔ 设 handler（R344 用户硬尺②：扩展壳⛔ 自带 AI 面；分岔登记＝`tauriMirror` 那颗 deskOnly）。
- 契约上账、非 rpc 面且⛔ registry handler：**0** 颗（（无））——这几颗现在由命令面板直调 Extension Host 里的实现，绕开 executeTool。
- 反向（registry 有 handler 而契约⛔ 上账）：**0** 颗（（无））。
- OS 拖入的字节流写盘（拖拽 writeDropped 内联中）。

