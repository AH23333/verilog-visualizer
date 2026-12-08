#!/usr/bin/env node
// ============================================================================
// MCP 活编辑器桥·客户端侧（批次三 A 案）：stdio 上的 MCP(JSON-RPC 2.0) ↔ 扩展命名管道(NDJSON)。
// agent 配置示例（Claude/Trae 等 MCP 客户端）：
//   command: node, args: ["<本仓绝对路径>/mcp/mcp-server.cjs", "--project", "<工程文件夹>"]
// 前置：该工程正开在 Verilog Visualizer 基座里（桥不代办——探不到活服务就明确报错退出，
//   ⛔ 静默空转；agent 拿到 stderr 就知道要先把编辑器开起来）。
//
// 纪律对齐（toolRegistry 头注）：本进程**零判断**——闸/账/HITL 全在扩展侧 executeTool
//   （caller 固化 mcp/agent/非交互）。tools/list 的清单来自 sys.listTools 现读并过滤
//   surfaces∋mcp（⛔ 在这里抄一份工具表——抄＝第二真源＝漂移）。
// 协议形状与 mcpBridge.ts 逐字对齐：请求 {id,tool,args} → 回 {id,ok,result|code,message,traceId}。
//
// 正本身份：**这颗才入库**。`extension/mcp/mcp-server.cjs` 是 `extension/sync-mcp.js` 在每次扩展构建时
//   生成的镜像（.gitignore 里），给 vsix 与 VS Code 壳的 agent 用；桌面壳⛔ 吃镜像——
//   `tauri.conf.json` 的 bundle.resources 把**这颗**直接打进包（agent.rs 的 resource/dev 两支路都指它）。
//   ⇒ 改动只许改这里：手改镜像＝下次构建被盖掉，且两壳跑的桥分岔（漂移闸钉两颗 sha 相等）。
// ============================================================================
'use strict';
const net = require('net');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');

const PROTOCOL_VERSION = '2024-11-05';

// D8②（2026-11-04 审计）：serverInfo.version 不再硬编码（旧形 '0.1.0' 与包版长期漂移——
// agent 按它判断能力面，报错了没人知道是哪颗桥）。正本＝**名字匹配**的那颗 package.json：
// 正本桥在 mcp/ 下（../package.json）、sync-mcp 的镜像在 extension/mcp/ 下（../../package.json），
// 两处各自上溯，⛔ 在这里抄字面量（抄＝第二真源＝再漂一次）。
function bridgeVersion() {
  for (const rel of ['../package.json', '../../package.json']) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(__dirname, rel), 'utf8'));
      if (j && j.name === 'verilog-visualizer' && typeof j.version === 'string') return j.version;
    } catch { /* 候选不在就试下一颗 */ }
  }
  return '0.0.0-unknown';
}
const BRIDGE_VERSION = bridgeVersion();

// 与 mcpBridge.pipeNameFor 逐字同算法（台架锁双向钉；改一处必改两处+跑锁）。
// ⚠ 导出给台架 require——主循环守卫在下面（require ⛔ 带起服务）。
function pipeNameFor(rootFsPath) {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const h = crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12);
  return process.platform === 'win32' ? `\\\\.\\pipe\\vv-mcp-${h}` : path.join(os.tmpdir(), `vv-mcp-${h}.sock`);
}
// R269／#185：入站分帧＝攒**字节**到 0x0a 才解码。旧形＝`process.stdin.setEncoding('utf8')` ＋字符串累加，
// 于是这颗中文被两块写切开＝两个 U+FFFD＝agent 交上来的中文正文带着坏字进闸、落盘、上账，而那一枪照记成功
// （R238／#170 修的是**出站**那一头 `callPipe`；入站这一头当时漏了＝同一颗档里两副口径，`byteUnits` 的新谓词当场红两颗）。
// 帽＝与两壳同值的 MAX_LINE：旧形⛔ 帽，客户端发一颗没换行的巨物＝这颗发进包里的 helper 一路涨内存，
// 而那颗超长的整行既⛔ 回包也⛔ 上账＝R267 那颗「点了没反应」的又一副脸。
// ⚠ 量长只问 Buffer 自己的 `.byteLength`——`Buffer.byteLength(` 是 `byteUnits` ② 钉着的"第二份量长抄本"。
const MAX_LINE = 1024 * 1024;
/** 交回 {lines, overs, stalled}：lines＝完整且在帽内的行・overs＝整行越帽被丢下的颗数（调用方要回话）・
 *  stalled＝一路没换行而缓冲已越两倍帽（缓冲已清，调用方回一句让客户端⛔ 干等）。 */
function takeInbound(state, chunk) {
  state.pending = Buffer.concat([state.pending, chunk]);
  const lines = [];
  let overs = 0;
  let stalled = false;
  for (;;) {
    const nl = state.pending.indexOf(0x0a);
    if (nl < 0) break;
    const raw = state.pending.subarray(0, nl);
    state.pending = state.pending.subarray(nl + 1);
    if (raw.byteLength > MAX_LINE) { overs++; continue; }
    const text = raw.toString('utf8').trim();
    if (text) lines.push(text);
  }
  if (state.pending.byteLength > MAX_LINE * 2) { stalled = true; state.pending = Buffer.alloc(0); }
  return { lines, overs, stalled };
}
// N1（2026-11-04）：tools/list 的 MCP `annotations` 从**契约**折（⛔ 第二份工具账）。
// 保守规则（用户拍板，防"标错造成虚假安全感"）：
//   readOnlyHint ⇔ perm=read ∧ sideEffects=none（一颗不满足就不标，⛔ "看着像只读"）；
//   destructiveHint 只给真破坏四颗——fs.delete/fs.move（删源）/fs.writeTextFile（覆写）/sys.exec；
//     fs.rename／fs.import 的**工程外**破坏面由 approvalWhen 动态 HITL 兜着，静态卡⛔ 标
//     （标了＝工程内日常 rename 被谎报成破坏，告警疲劳）；
//   idempotentHint ⇔ 契约 idempotent=true；openWorldHint 只给 sys.exec（唯一通外面世界的颗）。
const DESTRUCTIVE_TOOLS = new Set(['fs.delete', 'fs.move', 'fs.writeTextFile', 'sys.exec']);
function annotationsFor(t) {
  const a = {};
  if (t.perm === 'read' && t.sideEffects === 'none') a.readOnlyHint = true;
  if (DESTRUCTIVE_TOOLS.has(t.id)) a.destructiveHint = true;
  if (t.idempotent === true) a.idempotentHint = true;
  if (t.id === 'sys.exec') a.openWorldHint = true;
  return a;
}
const FACADE_TOOLS = [
  {
    name: 'tools.list',
    title: 'List tools',
    description: 'List available tool ids and summaries. Use tools.describe for a schema.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'tools.describe',
    title: 'Describe tool',
    description: 'Return one tool schema and gate preflight without executing it. Put the target arguments at the top level next to tool; legacy args:{...} is still accepted.',
    inputSchema: {
      type: 'object',
      properties: { tool: { type: 'string' } },
      required: ['tool'],
      additionalProperties: true,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'tools.call',
    title: 'Call tool',
    description: 'Execute a listed tool by id. Put the target arguments at the top level next to tool (e.g. {tool:"fs.writeTextFile",uri:"a.v",content:"...",overwrite:true}); legacy args:{...} is still accepted. Permission, approval and audit checks still apply.',
    inputSchema: {
      type: 'object',
      properties: { tool: { type: 'string' } },
      required: ['tool'],
      additionalProperties: true,
    },
  },
];
// OpenCode 在 MCP 工具名前加一层服务名（`verilog-visualizer_`），并把 id 里的点折成下划线：
// 模型很自然会把**它看到的全名**（verilog-visualizer_fs_readText）填进 tools.describe/call 的 tool。
// 桥下游只认裸 id（fs.readText）——不折这一层，模型每次问自己“这颗能打吗”都被判未登记，
// 于是把“工具全被权限/契约挡住”写进回答（R64x 空白路径实锤）。
// 只折**第一个**下划线：user.<name> 的名字自身可能带下划线，拆多了会把自定义工具名弄坏。
const OPENCODE_SERVER_PREFIX = 'verilog-visualizer_';
function normalizeTargetTool(raw) {
  let tool = String(raw || '').trim();
  if (tool.startsWith(OPENCODE_SERVER_PREFIX)) tool = tool.slice(OPENCODE_SERVER_PREFIX.length);
  const cut = tool.indexOf('_');
  return cut < 0 ? tool : `${tool.slice(0, cut)}.${tool.slice(cut + 1)}`;
}

/**
 * 门面实参归一（R669）：新形＝目标实参平铺在根上（{tool, uri, content}），旧形＝args:{...}。
 * 平铺不是审美：qwen 写长 Verilog content 时多次漏掉最外层右括号（`{"tool":...,"args":{...}`
 * 只闭一层），OpenCode 的 JSON 解析在进桥前就拒了。少一层对象＝少一颗必须配平的括号。
 * `args` 仍收：目标工具自身若有名为 tool 的实参（sys.describeTool），只能走旧形。
 */
function targetArgsFrom(args) {
  if (args.args !== undefined) {
    if (!args.args || typeof args.args !== 'object' || Array.isArray(args.args)) {
      throw new Error('args 必须是对象');
    }
    return args.args;
  }
  const rest = { ...args };
  delete rest.tool;
  return rest;
}
module.exports = { pipeNameFor, takeInbound, MAX_LINE, annotationsFor, DESTRUCTIVE_TOOLS, normalizeTargetTool, targetArgsFrom };
if (require.main !== module) return;   // 被 require＝只取算法，⛔ 起服务/吃 stdin
const argv = process.argv.slice(2);
let project = null;
let pipeOverride = null;
let facade = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--project' && argv[i + 1]) project = path.resolve(argv[++i]);
  // RT-27①：桌面壳 in-app agent 的实例管（每窗一根 `vv-mcp-<根>-p<pid>`）——显式指定优先于按根推导；
  // 同工程双窗时根管先起先得，没这颗旗＝审批卡弹到别人窗（红队实证）。
  if (argv[i] === '--pipe' && argv[i + 1]) pipeOverride = argv[++i];
  if (argv[i] === '--facade') facade = true;
}
if (!project) {
  process.stderr.write('用法：node mcp-server.cjs --project <工程文件夹>（该工程须正开在 Verilog Visualizer 基座里）\n');
  process.exit(2);
}
const PIPE = pipeOverride || pipeNameFor(project);

/** 向扩展打一发 NDJSON 请求并等回包（一连接一枪：简单、无队头纠缠）。
 *  ⚠ timeout 按工具分档：requiresApproval 工具＝HITL 弹窗等人手点，30s 硬超时＜人的反应，
 *  agent 打审批类工具必丢回包（2026-10-20 真宿主实锤：fs.delete 弹窗在、删除执行了、回包没了）
 *  ——这类给 10 分钟窗口；其余照旧 30s（真挂死仍要快断，⛔ 一律放宽掩盖故障）。
 *  ⚠ 这处分档的地基是「**只有 requiresApproval 的工具会等人**」。R167d 之前它是不成立的：
 *  `host.saveExportFile` 不审批却在实现体里弹原生保存对话框 ⇒ agent 那一发既没人回答又只等 30s（弹窗留在用户屏幕上）。
 *  现在实现体按 `caller.interactive` 分流（非交互＝落工程根＋`(n)` 让位并回落点名，与桌面壳同形），
 *  地基由 `extensionHost.test` 那颗「会挂人的弹窗都要归 caller.interactive 看守」的尺钉住（新长一颗没归类的弹窗当场红）。 */
function callPipe(tool, args, timeoutMs, onSocket) {
  const ms = timeoutMs || 30000;
  return new Promise((resolve, reject) => {
    const s = net.connect(PIPE);
    if (onSocket) onSocket(s);   // N3：把 socket 交登记簿（cancelled 要断的就是它）
    let buf = Buffer.alloc(0);   // R238／#170：攒**字节**，到换行才解码——旧形每块各 `d.toString('utf8')`，
                                 // 一颗中文被两块管道写切开＝两个 U+FFFD＝agent 读到的中文模块名/说明被静默改坏
    const req = JSON.stringify({ id: Date.now(), tool, args: args || {} }) + '\n';
    s.setTimeout(ms);
    s.once('error', (e) => reject(new Error(e.code === 'ENOENT' || e.code === 'ECONNREFUSED'
      ? `连不上 ${PIPE}——该工程没在基座里开（或 mcp 开关关着）。把 ${project} 打开再试。（连的是**桌面壳**的话：它的管名带每进程 nonce——按根推导不到，从应用界面抄当前管名再用 --pipe 显式传入）` : String(e.message))));
    // D8①：亚秒超时按毫秒报——`Math.round(300/1000)=0`，契约 timeoutMs=300 的挂死枪
    // 曾实打实回出「超时（0s）」（report2 B1 格实录），看着像"没等就拒"。
    const span = ms < 1000 ? `${ms}ms` : `${Math.round(ms / 1000)}s`;
    s.once('timeout', () => { s.destroy(); reject(new Error(`${tool} 超时（${span}${ms > 30000 ? '——HITL 弹窗仍未有人点允许' : ''}）`)); });
    s.once('connect', () => s.write(req));
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      // R269 对称帽（2026-11-08）：入站（agent→桥）有 MAX_LINE＋stalled 两道，出站（下游→桥）此前
      // **零帽**——下游写一行巨包或不停写字节，buf 在这里无界攒（内存涨到爆）。越帽＝那一枪
      // 立刻作废断管（⛔ 试解析截断帧）；真要回大值请走文件落盘、回值给路径（与残帧同一口径）。
      if (buf.byteLength > MAX_LINE) {
        const over = buf.byteLength;
        buf = Buffer.alloc(0);
        s.destroy();
        reject(new Error(`下游回包越 ${MAX_LINE}B 上限（已收 ${over}B 仍无换行）——那一枪作废（⛔ 无界攒内存；大回值请落文件、回值给路径）`));
        return;
      }
      const nl = buf.indexOf(0x0a);
      if (nl >= 0) { s.destroy(); try { resolve(JSON.parse(buf.subarray(0, nl).toString('utf8'))); } catch (e) { reject(e); } }
    });
    // D2（2026-11-04 审计）：旧形只在 `buf.length===0` 时 reject——下游写**半行**（无 \n）即断连时
    // close 在这里哑掉，而空闲超时随 socket 死亡不再响 ⇒ 这一枪 Promise 永久悬挂，
    // agent 侧等到自己的超时也拿不到回包（T15 格实测：3.5s 观察窗零回包，而桥整体还活着）。
    // ⇒ close 时凡未结算的一律 reject（已结算的 reject 是 no-op，Promise 状态固化）；
    // 残帧**不试解析**——半颗 JSON 拼不出合法回包，试解析＝把截断的结果当成功交付。
    s.on('close', () => {
      reject(new Error(buf.length === 0
        ? '管道无回包即断开'
        : `管道写来 ${buf.length} 字节残帧（无换行）即断开——那一枪作废（残帧不试解析，重发请整枪重打）`));
    });
  });
}

let toolCache = null;
let approvalSet = null;   // 契约 requiresApproval 的 id 集合（tools/call 分档超时的依据）
let knobMap = null;       // 契约折后旋钮 id → { timeoutMs?, maxConcurrent? }（R208／#121：超时与并发帽的契约源）
const running = new Map();   // 工具名 → 在跑颗数（maxConcurrent 帽的账）
const queued = new Map();    // 工具名 → 等位者 FIFO（帽满先记账再等位，⛔ 丢枪）
// N3（2026-11-04）：in-flight 登记簿——JSON-RPC id → {sock}。notifications/cancelled 的
// requestId 命中即断管（那颗枪的等待随 D2 的 close→reject 立刻结束）。**最小取消**：
// 断的是**等待**，⛔ 是执行——下游 handler 没有 AbortSignal（用户拍板不做），副作用可能已落。
const inflight = new Map();
const cancelledShots = new Set();   // 被截胡的 id：-32800 已回，外层 catch ⛔ 再发第二颗
const cancelTomb = new Set();       // cancelled 比登记先到的 id（fetchToolMeta 前置窗口）：登记那一刻立刻自我截胡——⛔ 竞态成"静默漏取"
async function fetchToolMeta() {
  if (!toolCache) {
    const r = await callPipe('sys.listTools', {});
    if (!r.ok) throw new Error(`sys.listTools 被拒：${r.code} ${r.message}（traceId=${r.traceId}）`);
    const tools = r.result.tools || [];
    // 分档超时的依据＝**静态＋动态**两颗标：requiresApproval（静态卡）∥ dynamicApproval（工程外三档/
    // 降级警示卡——2026-11-07 块一实锤：只吃静态那颗，动态卡的人读卡超 30s 桥先丢回包、卡还活着、
    // 点了照落盘＝R167d 借尸还魂）。两颗标都由 sys.listTools 现读（⛔ 在这里抄工具名单）。
    approvalSet = new Set(tools.filter((t) => t.requiresApproval || t.dynamicApproval).map((t) => t.id));
    knobMap = new Map(tools.map((t) => [t.id, {
      timeoutMs: typeof t.timeoutMs === 'number' && t.timeoutMs > 0 ? t.timeoutMs : undefined,
      maxConcurrent: Number.isInteger(t.maxConcurrent) && t.maxConcurrent >= 1 ? t.maxConcurrent : undefined,
    }]));
    toolCache = tools.filter((t) => (t.surfaces || []).includes('mcp'))
      .map((t) => ({ name: t.id, title: t.title, description: `${t.description || ''}（perm=${t.perm}；sideEffects=${t.sideEffects}${t.requiresApproval ? '；须用户批准' : ''}；回值=${t.returns || '未声明'}）`, inputSchema: t.schema, annotations: annotationsFor(t) }));
  }
  return toolCache;
}

/** 每工具并发帽（R208／#121）：契约 maxConcurrent 有值才限——帽满的新枪进 FIFO 等位（⛔ 拒＝
 *  帽是排队纪律，⛔ 是闸；闸在扩展侧 executeTool，本进程零判断）。清单拉不到＝无帽照跑。 */
function acquireSlot(name) {
  const cap = knobMap && knobMap.get(name) && knobMap.get(name).maxConcurrent;
  if (!cap) return Promise.resolve();
  const n = running.get(name) || 0;
  if (n < cap) { running.set(name, n + 1); return Promise.resolve(); }
  return new Promise((resolve) => {
    const q = queued.get(name) || [];
    q.push(resolve);
    queued.set(name, q);
  });
}
function releaseSlot(name) {
  const cap = knobMap && knobMap.get(name) && knobMap.get(name).maxConcurrent;
  if (!cap) return;
  const q = queued.get(name);
  if (q && q.length) { q.shift()(); return; }   // 队头接棒占住那颗名额，颗数不变
  running.set(name, Math.max(0, (running.get(name) || 1) - 1));
}

function toolReply(id, r) {
  reply(id, r.ok
    ? { content: [{ type: 'text', text: JSON.stringify(r.result, null, 2) }] }
    : { content: [{ type: 'text', text: `[${r.code}] ${r.message}（traceId=${r.traceId || '-'}）${r.hint ? `\n→ ${r.hint}` : ''}` }], isError: true });
}

async function runToolCall(id, name, args) {
  try { await fetchToolMeta(); } catch { /* 元数据失败不挡真调用 */ }
  const knob = (knobMap && knobMap.get(name)) || {};
  const APPROVAL_WINDOW_MS = 600000;
  const ms = (approvalSet && approvalSet.has(name))
    ? Math.max(knob.timeoutMs || 0, APPROVAL_WINDOW_MS)
    : (knob.timeoutMs || 30000);
  await acquireSlot(name);
  if (cancelTomb.delete(id)) {
    replyErr(id, -32800,
      `已放弃等待（notifications/cancelled 收到 requestId=${JSON.stringify(id)}）。注意：这是放弃等待，⛔ 是撤销执行——下游那一枪可能已落副作用；重打或追问前先查证那一枪的下落`);
    releaseSlot(name);
    return;
  }
  const tracker = { sock: null };
  inflight.set(id, tracker);
  try {
    const r = await callPipe(name, args, ms, (s) => { tracker.sock = s; });
    if (!inflight.has(id)) return;
    if (!r.ok && (r.code === 'SURFACE_DENIED' || r.code === 'NOT_APPROVED')) {
      toolCache = null; approvalSet = null; knobMap = null;
    }
    toolReply(id, r);
  } finally {
    inflight.delete(id);
    releaseSlot(name);
  }
}

// ---- MCP stdio：换行分隔 JSON-RPC 2.0（stdin 进、stdout 出；stderr 只放人读日志） ----
// D3（2026-11-04 审计，T22c 格实锤）：客户端中途消失（stdout 断管）时，下一发回包写在断管上
// ⇒ 未捕获 EPIPE ⇒ 桥以 code=1 崩（`throw er; // Unhandled 'error' event`），在途枪连同服务面一起死。
// MCP stdio 惯例：客户端没了＝这颗桥的存在意义没了 ⇒ 干净 exit(0)；
// 其他写错误＝真故障 ⇒ 记 stderr 后 exit(1)（⛔ 静默吊着——父进程得知道这颗桥已经回不了包）。
process.stdout.on('error', (e) => {
  if (e && e.code === 'EPIPE') process.exit(0);
  process.stderr.write(`[vv-mcp] stdout 写出错（${(e && e.code) || e}）——桥退出\n`);
  process.exit(1);
});
function send(msg) { process.stdout.write(JSON.stringify(msg) + '\n'); }
function reply(id, result) { send({ jsonrpc: '2.0', id, result }); }
function replyErr(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

const inbound = { pending: Buffer.alloc(0) };
process.stdin.on('data', async (chunk) => {
  const { lines, overs, stalled } = takeInbound(inbound, chunk);
  // 越帽的每一支都要有下落（#185 的坏本体＝旧形既⛔ 帽、又⛔ 回话、又⛔ 上账：客户端干等到自己的超时）
  for (let i = 0; i < overs; i++) replyErr(null, -32600, `单行超 ${MAX_LINE}B 帽：那一整行丢下——协议一行一枪，⛔ 回话＝让客户端干等`);
  if (stalled) {
    replyErr(null, -32600, `一路⛔ 等到换行且缓冲已越 ${MAX_LINE * 2}B：入站缓冲清空，下一行重新起头`);
    process.stderr.write('[vv-mcp] 入站缓冲越帽，已清（原文⛔ 落日志）\n');
  }
  for (const line of lines) {
    let msg;
    try { msg = JSON.parse(line); } catch (e) {
      // R267／#184 那一族的实锤：旧形是 `catch { continue; }`＝把那一枪静静吞掉。客户端按 JSON-RPC 发的是
      // **带 id 的请求**，等的是自己那颗 id——没人回话它就干等到自己的超时，屏幕上零线索。
      // 而同一颗输入在两壳自己那里都有下落（`extension/src/mcpBridge.ts::handleMcpLine` 与
      // `src-tauri/src/mcpserver.rs::handle_line` 都回 BAD_REQUEST＋hint）＝三颗入口两张脸。
      // JSON-RPC 2.0 §5 对"解析⛔ 出来"规定的是 -32700，且⛔ 得知道 id 就回 id:null。
      replyErr(null, -32700, `这一行⛔ 是合法的 JSON：${String(e instanceof Error ? e.message : e).slice(0, 160)}；协议一行一枪：{"jsonrpc":"2.0","id":1,"method":"tools/list"}`);
      // 人读的那条日志只说"丢了、⛔ 回显原文"（那颗字节数⛔ 在这里现算：`#170` 把 UTF-8 量长收成一颗主人
      // `shared/utf8Len.ts`，那颗主人是 TS，桥是直跑的一颗 `.cjs`——想报颗数就⛔ 得自己数一遍，
      // 而"第二份量长抄本"正是 `byteUnits` ② 那把普查尺钉着的复发。要报就先给桥配一颗能吃的进路，登记 #185）。
      process.stderr.write('[vv-mcp] 丢弃一行⛔ 可解析的 JSON（原文⛔ 落日志）\n');
      continue;
    }
    // 解析得出却⛔ 是颗 Request（`method` 那格⛔ 是字符串）＝按 §5 报 -32600。旧形在这里⛔ 静默——它落到
    // 下面那支 `else if (id !== undefined)`，回的是 **-32601「方法不支持：undefined」**（R267 反向证明实测：
    // 旧形对这串输入交回 2 颗回包，那颗 `{"id":12}` 拿到的就是 -32601）。比静默更阴一点：它把
    // "那颗根本⛔ 是 Request" 误诊成 "那颗方法⛔ 支持"，agent 收到后会去改方法名，而该改的是信封。
    // 另一族旧形确实静默：`42`／`[1,2]` 这类 destructure 不出 id 的合法 JSON＝一颗回包也⛔ 发。
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') {
      const rid = msg && typeof msg === 'object' && msg.id !== undefined ? msg.id : null;
      replyErr(rid, -32600, '那颗⛔ 是 JSON-RPC 的 Request（缺 method 那颗字符串）：{"jsonrpc":"2.0","id":1,"method":"tools/list"}');
      continue;
    }
    const { id, method, params } = msg;
    try {
      if (method === 'initialize') {
        reply(id, { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: 'verilog-visualizer', version: BRIDGE_VERSION } });
      } else if (method === 'notifications/cancelled') {
        // N3：最小取消——命中在途枪即断管（它的等待立刻结束）＋回 -32800。
        // 文案必须说清：**这是放弃等待，⛔ 是撤销执行**——下游那一枪可能已落副作用。
        const rid = params && typeof params === 'object'
          ? (params.requestId ?? params.id) : undefined;
        const hit = rid !== undefined ? inflight.get(rid) : undefined;
        if (hit) {
          inflight.delete(rid);
          cancelledShots.add(rid);
          if (hit.sock) hit.sock.destroy();
          replyErr(rid, -32800,
            `已放弃等待（notifications/cancelled 收到 requestId=${JSON.stringify(rid)}）。注意：这是放弃等待，⛔ 是撤销执行——下游那一枪可能已落副作用；重打或追问前先查证那一枪的下落`);
        } else if (rid !== undefined) {
          // 取消比登记先到（tools/call 还在 fetchToolMeta 拉清单的前置窗口）＝立碑——
          // 那颗枪登记的一刻自我截胡；⛔ 当"无此枪"静默漏取（静默＝枪照跑，取消白说）。
          cancelTomb.add(rid);
        }
      } else if (method === 'notifications/initialized' || (method || '').startsWith('notifications/')) {
        // 通知不回包（JSON-RPC：无 id）
      } else if (method === 'ping') {
        reply(id, {});
      } else if (method === 'tools/list') {
        reply(id, { tools: facade ? FACADE_TOOLS : await fetchToolMeta() });
      } else if (method === 'tools/call') {
        // D6①（2026-11-04 审计，P12 格实锤）：无 id 的 tools/call＝信封残缺的 Request，
        // ⛔ 是通知——MCP 的通知命名空间是 notifications/*，tools/call 不在其列。旧形照执行
        // 且回一颗无 id 的包（mock 账上有 notify-call＝副作用真发生了，agent 却拿不到结果）。
        // 按 JSON-RPC §5（Invalid Request 且 id 无法归属 ⇒ id:null）拒，**不执行**。
        if (id === undefined) {
          replyErr(null, -32600, 'tools/call 必须带 id（它不是通知——MCP 的通知住 notifications/*）；这一枪没执行');
          continue;
        }
        // D6②（T2/T3 格实锤）：旧形 `String(params && params.name)` 把 "undefined"/"123" 当工具名
        // 送下游（mock 账上 {"tool":"undefined"}）——params.name 非字符串＝Invalid params，按 §5 回 -32602。
        if (!params || typeof params.name !== 'string' || !params.name) {
          replyErr(id, -32602, 'Invalid params：tools/call 要 params.name（非空字符串）＋可选 params.arguments 对象');
          continue;
        }
        const name = params.name;
        const args = params.arguments === undefined ? {} : params.arguments;
        if (!args || typeof args !== 'object' || Array.isArray(args)) {
          replyErr(id, -32602, 'Invalid params：params.arguments 必须是对象');
          continue;
        }
        if (!facade) {
          await runToolCall(id, name, args);
          continue;
        }
        if (!FACADE_TOOLS.some((t) => t.name === name)) {
          replyErr(id, -32602, `动态工具面只接受 ${FACADE_TOOLS.map((t) => t.name).join(' / ')}`);
          continue;
        }
        if (name === 'tools.list') {
          if (Object.keys(args).length) {
            replyErr(id, -32602, 'tools.list 不接受实参');
            continue;
          }
          // R629 幕实锤（bailu 端到端第一枪定罪）：全册面名 once-per-契约全文回包＝百颗×每颗数千字
          // ＝几十万字进模型上下文，provider 截断后 agent 只看得见名册头几页，回执「mcp 面一颗都找不着」
          // ——不是发现性坏，是**名册面自己太重**。list 的职责＝点名与定位，⛔ 端全册正文：
          // 每颗只回 name/title/blurb（描述截 ≤80 字），全貌（schema/闸/审批）走 tools.describe 现读。
          const tools = (await fetchToolMeta()).map((t) => ({
            name: t.name,
            title: t.title,
            blurb: String(t.description || '').replace(/\s+/g, ' ').trim().slice(0, 80),
          }));
          // MCP tools/call 的 result 必须是 CallToolResult：正文只认 content[]。
          // 旧形把 {total,tools,hint} 裸挂在 result 上＝合规解析器把 content 补成空数组，
          // OpenCode 只读 content ⇒ 模型每次拿到的都是空输出（实测 96/96 枪零字节）。
          // 名册正文仍走 toolReply 的 text content，与 tools.describe/tools.call 同形。
          toolReply(id, { ok: true, result: { total: tools.length, tools, hint: '名册是全量（total 为证）；要某颗的 schema/闸，用 tools.describe 逐颗现读。' } });
          continue;
        }
        if (typeof args.tool !== 'string' || !args.tool.trim()) {
          replyErr(id, -32602, `${name} 要非空字符串实参 tool`);
          continue;
        }
        const targetTool = normalizeTargetTool(args.tool);
        let targetArgs;
        try {
          targetArgs = targetArgsFrom(args);
        } catch (e) {
          replyErr(id, -32602, `${name} 的 ${e && e.message ? e.message : 'args 形状不对'}`);
          continue;
        }
        if (name === 'tools.describe') {
          // 模型常把它刚看到的门面全名（verilog-visualizer_tools_list）填回来；门面工具
          // 不在桌面注册表里，直接问 sys.describeTool 会被判“未登记”。这里先答门面自己的卡，
          // 别让“工具不可用”的假阻塞写进模型回答。
          const facadeCard = FACADE_TOOLS.find((t) => t.name === targetTool);
          if (facadeCard) {
            toolReply(id, {
              ok: true,
              result: {
                tool: targetTool,
                ref: targetTool,
                asked: { askedSurface: 'mcp', subject: 'agent', surface: 'mcp', surfaceFallback: false },
                caller: { subject: 'agent', surface: 'mcp', interactive: false },
                card: { id: facadeCard.name, title: facadeCard.title, description: facadeCard.description, schema: facadeCard.inputSchema },
                contract: null,
                gates: {
                  id: targetTool, surface: 'mcp', subject: 'agent',
                  surfaceOpen: true, surfaceGlobalOpen: true, surfaceInTool: true,
                  granted: true, needsApproval: false, requiresApproval: false,
                  missingArgs: [], badTypes: [], blockers: [], verdict: 'ready',
                },
                recent: [], auditDate: '', auditExists: false,
              },
            });
            continue;
          }
          const r = await callPipe('sys.describeTool', { tool: targetTool, args: targetArgs });
          toolReply(id, r);
          continue;
        }
        await runToolCall(id, targetTool, targetArgs);
      } else if (id !== undefined) {
        replyErr(id, -32601, `方法不支持：${method}`);
      }
    } catch (e) {
      if (cancelledShots.delete(id)) continue;   // N3：截胡枪（-32800 已回）的断管 reject 落到这——⛔ 第二颗
      if (id !== undefined) replyErr(id, -32603, String(e && e.message ? e.message : e));
      process.stderr.write(`[vv-mcp] ${method} 失败：${e && e.message ? e.message : e}\n`);
    }
  }
});
process.stderr.write(`[vv-mcp] 桥起在 ${PIPE}（project=${project}）\n`);
