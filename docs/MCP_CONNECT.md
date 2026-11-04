# MCP 接入指南 — 外部 agent 连活编辑器桥

> 面向要把本工具链接入自家 agent（Claude/Trae/Cursor 等 MCP 客户端）的接入方。
> 名册与 schema **⛔ 在本文抄表**（第二真源＝漂移源）：以 `sys.listTools` 现读为准，
> 逐颗文档＝[API_REFERENCE.md](./API_REFERENCE.md)（由 `pnpm api:doc` 随契约生成）。

## 一、前置（三缺一连不上，报错会告诉你缺哪颗）

1. **Verilog Visualizer 基座正在运行**，且目标工程文件夹已在其打开（桥服务端＝扩展内 `mcpBridge.ts`，
   管道名＝工程根 sha1，工程没开＝探不到活服务）。
2. **契约 mcp 开关开着**（内置契约 `surfacesGlobal.mcp=true`；工程 `.vv/api.json` 只能再关不能开）。
3. Node ≥ 18（`mcp-server.cjs` 零依赖，只用 `net/crypto/os/path`）。

## 二、接入配置（MCP 客户端侧）

```json
{
  "mcpServers": {
    "verilog-visualizer": {
      "command": "node",
      "args": ["<本仓绝对路径>/mcp/mcp-server.cjs", "--project", "<工程文件夹绝对路径>"]
    }
  }
}
```

- `--project` 必须与基座里打开的工程根**同一路径**（大小写/斜杠无所谓，sha1 前折叠归一；不同＝不同管道）。
- 双开同工程：后起的基座窗口自动让位，agent 连谁都是同一份闸与账。
- 桥进程**零判断**：所有闸（登记/面/授权/必填/审批）与审计都在扩展侧 `executeTool`；
  `tools/list` 现读 `sys.listTools` 过滤 `surfaces∋mcp`——契约改了立刻可见，⛔ 客户端侧缓存名册。

## 三、接入前/升版后冒烟（一条命令证明全链在线）

```powershell
node mcp/smoke.cjs <工程文件夹>
```

initialize → tools/list（名册在场校验）→ 四枪只读真调用（`sys.ping`/`res.listProject`/
`sys.describeTool`/`project.doctor`），逐发报时延与形状判定；**退出码＝失败颗数**，全绿打印 `SMOKE PASS`。
外部 agent 接入前、扩展升版后各跑一次即可。

## 四、调用语义（agent 该知道的六件事）

1. **进门第一枪打 `sys.ping`**：回答"扩展活着没、activate 跑到哪一步断的、桥在不在听"。
2. **⛔ 依赖隐式上下文**：一切目标（doc/path/entry/instance）都是**显式实参**；"现在编辑器里是谁"
   用 `sys.ctxSnapshot` 查询，⛔ 猜。
3. **错误会说话**：拒单回包 `{ok:false, code, message, traceId, hint?}`——`hint` 直接给"下一步打哪颗、
   带什么实参形状"；code 枚举与逐颗 schema 见设计稿 §五与 API_REFERENCE。
4. **回包有帽**：列表/文本类带 `truncated`＋`total`；看见的未必是全部，按帽翻页/缩范围。
5. **写面有 HITL**：`fs.delete` 等标了 `requiresApproval` 的颗，agent 线（非交互）会弹审批到用户屏幕，
   用户不批＝`NOT_APPROVED` 上账回错——这是设计，⛔ 重试轰炸。
6. **⛔ 盲重放非幂等写**：超时/断连后想重试写面，先 `sys.describeTool` 看 `contract.idempotent`
   （false 或缺省＝重放可能翻倍效果，如 `host.importLegacyData` 重放会多出 `(n)` 让位文件）；
   拿不准上一枪落没落地时，先 `sys.readAudit`（按 `traceId` 查）——查到账再决定重放还是收手。

## 五、审计与排障

- 每枪都上账：工程 `.vv/audit/trace-YYYY-MM-DD.jsonl`（`sys.readAudit` 读；`.vv/` 未开户则丢行且
  需重启窗口才补上——在册语义）。
- 被拒排查顺序：`sys.ping`（活没活）→ `sys.selfCheck`（哪道闸在拦、拦了去哪改）→ 回包 `hint`。
- 协议底层（调试用）：客户端↔桥＝stdio JSON-RPC 2.0；桥↔扩展＝命名管道 NDJSON
  `{id,tool,args}` → `{id,ok,result|code,message,traceId}`；**两跳各有一顶同值的单行帽 1MB**（R269 起桥那侧
  入站也有帽：越帽那一行照回 `-32600「单行超 …B 帽」`，⛔ 无上限攒进内存），逐枪串行回包。
  两跳的分帧同一条规矩：**攒字节到换行才解码**——一颗中文被两块写切开时，按块解码会成两个 U+FFFD（正文静默改坏）。
- **读不懂的那一行也一定有回包**（R267 起；旧形＝坏 JSON 被静默丢，客户端干等到自己的超时而屏幕上零线索）：
  客户端↔桥这一层按 JSON-RPC §5 说话——解析⛔ 出来＝`-32700`（那颗 `id` 认不出来，交回 `null`）；
  读得懂但⛔ 是颗 Request（缺 `method` 那颗字符串）＝`-32600`（旧形在这里回的是误导性的 `-32601「方法不支持：undefined」`，
  agent 会去改方法名而该改的是信封）；方法名⛔ 认识＝`-32601`；一颗通知（无 `id`）照旧静默。
  桥↔壳那一层的同一件事用的是字符串码 `BAD_REQUEST`＋`hint`（两颗信封两种词表＝分层⛔ 混）。同一类非法输入在三颗 agent 入口
  各交回什么，正本＝`shared/agentEntryFailures.json`（R268 起・⛔ 再靠三处散着的格维持；消费者＝`tests/unit/mcpBridge.test.ts`
  的 R268 三格＋cargo `agent_entry_failures_match_the_roster`）。日志（stderr）只说「丢弃了一行⛔ 可解析的 JSON」，⛔ 回显原文，
  也⛔ 报那一行的字节数——量长主人 `shared/utf8Len.ts` 是 TS，这颗直跑的 `.cjs` 吃⛔ 到；那颗数欠的口径记在 #185。

## 六、边界（接入方须知）

- mcp 面在册颗数以契约为准（读/写皆已开面；写面逐颗经用户拍板放开，见 CHANGELOG R161 批次五/六段）。
- 桥只服务**这一个工程**（`--project` 定死）；多工程＝多客户端实例各连各的。
- 管道 ACL＝Windows 同用户会话（本地他用户/远程不可达）；⛔ 把它当远程 API 用。

## 七、工程外读写＝逃生舱，有意为之（2026-11-04 用户拍板）

> ⚠ **给后续审查者**：这一节是产品设计的正本。fs 写类工具能读写**工程根之外**是
> **故意留的逃生舱**（让 agent 产出普通文档等工程外产物），⛔ 当漏洞再围栏——
> 2026-11-04 曾误判为"D1 七颗 fs 工具无工程根围栏"并一律 BAD_ARGS（commit 68e125b），
> 用户当日改口推翻，分域放行随 93020ad/70b5542/ddf043e 落地。**别再提同类缺陷单。**

- **默认放行**：工程外目标照做（`uri`/`dir`/`destDir` 实参；判定主人＝`toolRegistry.argUriScoped`）。
  谨慎用户可把扩展设置 `verilogViz.mcp.allowOutsideProject` 关掉 ⇒ 退回围栏模式（工程外一律 BAD_ARGS）。
- **每一枪都让用户看见**：
  · 界面弹一条通知（含工具名与**最终产物完整路径**，如「fs.createFile … D:\tmp\ai-note.v」）；
  · 审计账那行落「工程外：<完整路径>」标记（`.vv/audit/trace-*.jsonl`，可 grep 复查）；
  · 回包透 `outsideProject` 键——用户／账／调用方三方同见。
- **破坏性操作逐枪要人点头**：工程外 `fs.rename`／`fs.move`／`fs.import` 走动态审批
  （`approvalWhen` 钩子复用执行器统一 modal，弹窗先喊「目标在工程外」与原/新路径；
  工程内照旧免弹）。`fs.delete` 本就有静态 `requiresApproval`。
- **只挡灾难级目标**（黑名单，开关无关一律 BAD_ARGS）：盘符根本身、用户主目录根本身、
  `%SystemRoot%`（System32 被其前缀含着）、`Program Files*`。桌面/文档/下载等常用目录**必须放行**。
- **不在射程的既有围栏**：`fs.writeTextFile`（`writeSourceText`）的"只写工程内"是 R190 的
  既定射程设计，未随本批改动；若要让 agent 在工程外写正文（如 `.md` 文档），需用户单独拍板。
