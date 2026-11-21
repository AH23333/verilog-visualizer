// ============================================================================
// 统一调用层·批次三 A 案（用户拍板 2026-10-19）：MCP 活编辑器桥的**服务端**。
// 扩展在命名管道上听 NDJSON（一行一枪）；`mcp/mcp-server.cjs`（stdio↔管道桥）把这一枪
// 原样转给 executeTool——外部 agent 由此看着**活着的**编辑器工程调用工具，HITL 弹窗落在用户屏幕上。
//
// 传输固化（卷六十二纪律）：这条线上的 caller 永远是
//   { surface:'mcp', subject:'agent', interactive:false }
// ——身份由传输层钉死，业务代码⛔ 自造；interactive:false ⇒ requiresApproval 工具走执行器 HITL 弹窗
// （toolRegistry 第④闸），用户不批＝NOT_APPROVED 上账回错。
//
// 管道名＝工程根路径的 sha1（两边各自现算，⛔ 发现文件进用户仓库——"⛔ 在他的仓库里造
// 没人要求的文件"是 dispatch.configRoot 的旧教训）。Windows `\\.\pipe\…`（默认 ACL＝同用户会话，
// 本地他用户/远程不可达）；POSIX 落 tmp 的 unix socket。双开同工程：后起者先探活，
// 已有活服务就让位（一个工程一根管子，agent 连谁都是同一份闸与账）。
//
// 开关语义：只在**生效契约** surfacesGlobal.mcp===true 且开了工作区文件夹时听——
// 关闸＝零监听面（不是"听了再逐枪拒"，门压根不开）。工程 .vv/api.json 只能把它再关掉（AND），
// 想开＝改内置契约（产品权力）。⚠ 这里分两件事，别再混着说（R242／#174 现读）：
//   · **门开不开**＝activate 那一拍定（`startMcpBridge` 读当时那份生效账；桌面同法——那根命名管也是启动建的）。
//   · **每一枪让不让打**＝`executeTool` 头上现读（R240 的 `freshGrants` ＋ R242 的 `refreshApiContract`），
//     所以工程把 mcp 面裁掉之后**下一枪就拒**（`SURFACE_DENIED`）而⛔ 重启窗口；只是那根管子要到下次开机才⛔ 再建。
//   ⚠ 旧那句「契约在 activate 一次性落定，与 grants 同口径」两处都漂了：grants 自 R240 起逐枪现读，
//     契约的判定自 R242 起也逐枪现读（`shared/apiOverlay` 的生效账由 `executeTool`/文档通道每发重折）。
//
// 协议（与 mcp-server.cjs 逐字对齐，⛔ 版本漂移）：
//   请求  {"id":<any>,"tool":"<id>","args":{…}?}
//   回包  {"id":…,"ok":true,"result":…} | {"id":…,"ok":false,"code":"…","message":"…","traceId":"…"}
//   code ＝ ToolError 的机读码（API_* 壳已剥）或 "HANDLER_ERROR"/"BAD_REQUEST"。
//   审计：正常调用归 executeTool；解析失败与执行器外层异常由桥写同一审计通道。
// ============================================================================
import * as vscode from 'vscode';
import * as net from 'net';
import * as crypto from 'crypto';
import * as os from 'os';
import * as path from 'path';
import { executeTool, getTool, newTraceId, ToolError, type ToolCaller } from './toolRegistry';
import { auditToolCall, type AuditVerdict } from './apiAudit';
import { verdictFor } from '../../shared/apiVerdicts';   // R304／#197：桥自己那两支拒单也走那颗 verdict 主人（⛔ 第二份表）
import { loadApiContract, refreshApiContract } from './apiSurface';
import { projectRoot } from './dispatch';
import { utf8Bytes } from '../../shared/utf8Len';   // R238／#170：那句"单行超 NB 帽"按标签的单位量
import { MAX_LINE, frameLines } from '../../shared/lineFraming';   // R270／#186：主人搬进 shared（跑 agent 那条也要吃同一颗，见那颗档的文件头）
import { hintForCode } from '../../shared/hintTable';   // R305／#197 ⑤：ToolError 信封的兜底句（与桌面 gates::hint_for 同吃 hintTable.json）

/** 传输固化的调用方档案：这条线上⛔ 任何"看起来更像 ui"的身份。 */
export const CALLER_AGENT: ToolCaller = { surface: 'mcp', subject: 'agent', interactive: false };

/** 单行硬帽与 `\n` 分帧的主人＝`shared/lineFraming.ts`（R270／#186 搬进 shared：原先住在扩展侧的
 *  agent 运行时那颗档，而这条桥与桌面那条线要吃同一份，⛔ 各自为政；R344 起扩展侧那颗档已整颗
 *  摘除，这颗 shared 主人身份不变）。搬家的同时同批搬走指它的针（名册 735）：`tests/unit/mcpBridge.test.ts`
 *  那四格现在问 shared 那颗。 */

/** 工程根 → 管道名（服务端与 mcp-server.cjs 各算一遍必须逐字相同——台架钉死形状）。 */
export function pipeNameFor(rootFsPath: string): string {
  const norm = rootFsPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const h = crypto.createHash('sha1').update(norm).digest('hex').slice(0, 12);
  return process.platform === 'win32' ? `\\\\.\\pipe\\vv-mcp-${h}` : path.join(os.tmpdir(), `vv-mcp-${h}.sock`);
}

/**
 * 协议纯函数：一行请求文本 → 一行回包文本（socket 层只做收发，判全在这——台架可测，
 * 真宿主 harness 再从管道外打一发真的）。⛔ 抛：一切异常都折成 ok:false 回包（连接要活到下一枪）。
 */
export async function handleMcpLine(context: vscode.ExtensionContext, line: string): Promise<string> {
  const reply = (id: unknown, ok: boolean, extra: Record<string, unknown>): string =>
    JSON.stringify({ id: id ?? null, ok, ...extra });
  let req: { id?: unknown; tool?: unknown; args?: unknown } | undefined;
  try {
    req = JSON.parse(line);
    // R268／#184：空串也算"名字没给"——旧形只查 `typeof tool === 'string'`，一颗 `{"tool":""}` 会一路走到
    // 执行器换成 NOT_REGISTERED，而桌面对同一颗交回 BAD_REQUEST（`tool.is_empty()` 那支）＝同一类输入两张脸。
    if (!req || typeof req !== 'object' || typeof req.tool !== 'string' || !req.tool) throw new Error('缺 tool 字段');
  } catch {
    // R268／#184：信封读得出来、只是缺那颗名字时，回包要**还那颗 id**——客户端按 id 配回包，旧形一律
    // reply(null) 就等于让调用方猜这一枪到底是它发的哪一颗（同一类非法输入，桥与桌面都还 id）。
    const knownId = req && typeof req === 'object' ? (req as { id?: unknown }).id : null;
    const trace = newTraceId();
    // JSON.parse 的诊断可能含请求片段，不能直接进入回包或审计。
    const badMsg = '[API_BAD_REQUEST] 请求不是合法的一枪 JSON（须含非空字符串 tool；原文未记录）';
    auditToolCall(context, { ref: '(无 tool)', subject: 'agent', channel: 'mcp',
      verdict: verdictFor('BAD_REQUEST') as AuditVerdict, ms: 0, args: {}, note: badMsg, traceId: trace });
    // i18n-exempt: 协议机器面——文案给 agent 读，B 方案裁协议层⛔ 进人用翻译表（账本§十四）
    return reply(knownId ?? null, false, { code: 'BAD_REQUEST', message: badMsg, traceId: trace,
      hint: '协议一行一枪：{"id":<任意>,"tool":"<sys.listTools 的名字>","args":{…}}（≤1MB/行；mcp/mcp-server.cjs 是参考实现）' });
  }
  try {
    const result = await executeTool(context, CALLER_AGENT, req!.tool as string,
      (req!.args && typeof req!.args === 'object' && !Array.isArray(req!.args)) ? req!.args as Record<string, unknown> : {});
    return reply(req!.id, true, { result });
  } catch (e) {
    // v2：ToolError 分支透 hint（执行器已把 handler raw 抛折成 HANDLER_ERROR 带码带号）；泛型分支只兜执行器自身意外。
    // R305／#197 ⑤：hint 从「有才带」改成**恒带**——桌面同一支走 fold 头恒补一句（`gates::hint_for`），
    // 而这里旧形 `...(e.hint ? { hint } : {})` 让没带 hint 的码（handler 抬出的 ToolError 那批）
    // 在扩展壳信封里整颗缺席＝同一颗拒单两壳两种读法。兜底句子的主人＝`shared/hintTable.json`
    // （`shared/hintTable.ts::hintForCode`——桌面 `gates.rs::hint_for` 同吃那份，⛔ 在这里手抄第二套）；
    // e.hint 那句更具体的照旧优先（两壳同一下限语义）。
    if (e instanceof ToolError) {
      // ②（2026-11-07 指挥裁决）：「工具不可用」两壳同一颗对外码＋内部原因归 detail——
      // surface-off＝契约在册而 mcp 面未暴露；unknown＝契约也查无；shell-unimplemented＝契约占着面而本壳没实现
      // （桌面 handle_line 的注册表查无支同一词表，⛔ 再长出第三颗对外码）。
      const detail = e.code === 'SURFACE_DENIED' ? 'surface-off'
        : e.code === 'NOT_REGISTERED' ? (loadApiContract().tools[req!.tool as string] ? 'shell-unimplemented' : 'unknown')
        : undefined;
      return reply(req!.id, false, { code: e.code, message: e.message, traceId: e.traceId, hint: e.hint || hintForCode(e.code), ...(detail ? { detail } : {}) });
    }
    // 泛型那一支同理（R304／#197）：此前只给码＋句子＋hint，⛔ 号可查＝"回看当日账"这句对本壳是假话。
    const trace = newTraceId();
    const msg = '[API_HANDLER_ERROR] 执行器外层异常（异常原文未记录）';
    const tool = req!.tool as string;
    auditToolCall(context, { tool: getTool(tool) ? tool : undefined, ref: loadApiContract().tools[tool]?.ref ?? tool, subject: 'agent', channel: 'mcp',
      verdict: verdictFor('HANDLER_ERROR') as AuditVerdict, ms: 0, args: req!.args ?? {}, note: msg, traceId: trace });
    return reply(req!.id, false, { code: 'HANDLER_ERROR', message: msg, traceId: trace,
      hint: '执行器外层的意外（正常应带码抵达上一条分支）——sys.readAudit 回看当日账，重现报人类' });
  }
}

/** 探活三态（D9，2026-11-04 审计）：旧形"连上即断、⛔ 发枪"分不清**自家桥**与**占着管子的别人**——
 *  管道被先抢注（假冒服务端）时旧形照样静默让位，agent 流量全流进那颗假的而基座一声不吭。
 *  ⇒ 探活带一发握手挑战（`sys.ping`：只读幂等，在对面账上最多留一行 auto 调用）：
 *    · 'dead'＝连不上（含被秒拒），照旧起桥；
 *    · 'alive'＝握手应答是合法桥信封（{ok:…}）＝自家桥（正常双开），让位＋落一行让位账；
 *    · 'alien'＝连得上但握手不应答／回的不是桥信封＝高度疑似假冒，让位＋醒目告警账。 */
function probePipe(pipe: string): Promise<'dead' | 'alive' | 'alien'> {
  return new Promise((res) => {
    const s = net.connect(pipe);
    let buf: Buffer = Buffer.alloc(0);
    let settled = false;
    const done = (v: 'dead' | 'alive' | 'alien'): void => { if (!settled) { settled = true; s.destroy(); res(v); } };
    s.setTimeout(1500);
    s.once('connect', () => s.write(JSON.stringify({ id: 0, tool: 'sys.ping', args: {} }) + '\n'));
    s.once('error', () => done('dead'));
    s.once('timeout', () => done('alien'));   // 连得上但 1.5s 不应答＝有东西占着却不是本桥
    s.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      const nl = buf.indexOf(0x0a);
      if (nl < 0) return;
      try {
        const r: unknown = JSON.parse(buf.subarray(0, nl).toString('utf8'));
        done(r !== null && typeof r === 'object' && 'ok' in r ? 'alive' : 'alien');
      } catch { done('alien'); }
    });
    s.once('close', () => done('alien'));   // 连得上却被秒掐（不应答就踢人）＝可疑占管
  });
}

/** 桥的活体读数（sys.ping/getStatus 用，P10）：listening＝门开没开；pipe＝门在哪；conns＝几条 agent 线挂着。 */
const bridgeState: { listening: boolean; pipe: string | null; skipped: string | null } = { listening: false, pipe: null, skipped: null };
export function bridgeSnapshot(): { listening: boolean; pipe: string | null; conns: number; skipped: string | null } {
  return { ...bridgeState, conns: liveConns.size };
}
const liveConns = new Set<net.Socket>();

/** 无换行巨物的传输层拒单——**与桌面 RT-13 同形同文**（回诚实拒单＋连接照活，⛔ 静默掐线；
 *  shared/lineFraming 的设计契约本就是「掐线并说一句」，旧形只掐不说＝客户端永挂等回包）。
 *  i18n-exempt: 协议机器面——文案给 agent 读，B 方案裁协议层⛔ 进人用翻译表（账本§十四） */
const OVERFLOW_REPLY = JSON.stringify({ id: null, ok: false, code: 'BAD_REQUEST', message: `单行超 ${MAX_LINE}B 帽（无换行巨物——超帽部分已丢弃，连接照活）` }) + '\n';

/**
 * 一条连接的分帧与派发（socket 无关——台架直接喂 Buffer＋记录 write；生产由 createServer 接线）。
 * 丢弃模（RT-13 桌面同族）：越帽后进丢弃模，只扫 `\n`（超限内容⛔ 再进内存）——见到＝巨物终结＝
 * 回 OVERFLOW_REPLY＋出模；`\n` 后的尾巴还给分帧器；尾巴又越帽＝回丢弃模。
 * ⚠ 派发是**逐枪并发**的（X21·20 号档·2026-11-21 改实话）：`void handleMcpLine(...).then(write)`
 * 每枪独立起跑——慢审批（HITL 卡挂 540s）⛔ 不挡同一连接上的快枪（吞吐不被一颗慢卡绑架是特性，
 * 旧注释「回包顺序＝派发顺序」与实现不符＝注释谎）。代价＝**回包不保序**：回包序＝各枪实际完成序；
 * 协议的正确性本体是 **id 配对**（回包带请求 id，客户端按 id 认领——⛔ 依赖行序）。
 */
export function makeMcpConnHandler(context: vscode.ExtensionContext, write: (s: string) => void): (chunk: Buffer) => void {
  const state = { pending: Buffer.alloc(0), overflow: false };
  const dispatch = (raw: string): void => {
    const line = raw.trim();
    if (!line) return;
    // i18n-exempt: 协议机器面
    if (utf8Bytes(line) > MAX_LINE) { write(JSON.stringify({ id: null, ok: false, code: 'BAD_REQUEST', message: `单行超 ${MAX_LINE}B 帽` }) + '\n'); return; }
    // 裸 void 的安全不变式（T3 自审 2026-11-08 核过）：handleMcpLine **恒 resolve**（try/catch 两支都回信封；
    // catch 臂内的 auditToolCall＝enqueue 全 try 兜、loadApiContract＝内存合并件——都抛不出）。
    // 万一打破＝客户端永挂（无回包），行为钉＝mcpBridge E1（await line(...) 的泛型兜底支——它一 reject 钉当场红）。
    void handleMcpLine(context, line).then((out) => write(out + '\n'));
  };
  return (chunk: Buffer) => {
    if (state.overflow) {
      // 丢弃模：整拍丢（巨物还没完）；见到 \n＝巨物终结＝回拒单＋出模，尾巴还给分帧器
      const nl = chunk.indexOf(0x0a);
      if (nl < 0) return;
      state.overflow = false;
      state.pending = Buffer.alloc(0);
      write(OVERFLOW_REPLY);
      const rest = chunk.subarray(nl + 1);
      if (rest.length === 0) return;
      const tail = frameLines(state, rest);
      if (tail === null) { state.overflow = true; state.pending = Buffer.alloc(0); return; }   // 尾巴又越帽＝回丢弃模
      for (const line of tail) dispatch(line);
      return;
    }
    const lines = frameLines(state, chunk);
    if (lines === null) { state.overflow = true; state.pending = Buffer.alloc(0); return; }   // 进丢弃模（⛔ 掐线＝客挂等回包）
    for (const line of lines) dispatch(line);
  };
}

/** R456 同族（X21·20 号档·2026-11-21）：并发连接帽——桌面 `mcpserver.rs::MAX_LIVE_CONNS` 同数 32。
 *  旧形 liveConns 无帽 ⇒ 多连可无界涨 socket/内存；到帽＝拒这一发（destroy 即断客户端）＋如实记 stderr。 */
const MAX_LIVE_CONNS = 32;

/**
 * 起桥（activate 在契约落定后调）。返回 Disposable＝真起了；undefined＝没起
 * （开关关/没开文件夹/双开让位/listen 失败——都不算错，静默是常态）。
 */
export async function startMcpBridge(context: vscode.ExtensionContext): Promise<vscode.Disposable | undefined> {
  const skip = (why: string): undefined => { bridgeState.skipped = why; return undefined; };
  if (process.env.VV_MCP === 'off') return skip('env VV_MCP=off（台架）');
  if (!vscode.workspace.workspaceFolders?.length) return skip('无工作区文件夹');             // agent 的 --project 对着文件夹，没根没桥
  if ((loadApiContract().surfacesGlobal?.mcp ?? true) === false) return skip('契约 mcp 关');  // 关闸＝门不开
  const pipe = pipeNameFor(projectRoot(context).fsPath);
  // D9：让位必须落账（旧形静默＝管道被抢注时零痕迹）。alien＝醒目告警（stderr＋审计 error 行）；
  // alive＝正常双开也落一行让位账（"为什么这窗没桥"从此有据可查），⛔ 告警。
  const probed = await probePipe(pipe);
  if (probed === 'alien') {
    const warn = `[vv-mcp] ⚠ 探到 ${pipe} 上有活服务但握手不应答（或回的不是桥信封）——疑似假冒服务端／异状占管；本实例让位，agent 流量将由那颗不明服务接待（若不是你自己起的另一实例，立刻排查谁在听这颗管）`;
    process.stderr.write(warn + '\n');
    auditToolCall(context, { ref: '(mcp-bridge)', subject: 'agent', channel: 'mcp', verdict: 'error', ms: 0, args: {}, note: warn, traceId: newTraceId() });
    return skip('双开让位（握手不应答，疑似假冒——已告警上账）');
  }
  if (probed === 'alive') {
    const note = `[vv-mcp] 探到 ${pipe} 上已有本桥活服务（握手应答合法）——正常双开，本实例让位`;
    process.stderr.write(note + '\n');
    auditToolCall(context, { ref: '(mcp-bridge)', subject: 'agent', channel: 'mcp', verdict: 'auto', ms: 0, args: {}, note, traceId: newTraceId() });
    return skip('双开让位（他窗在服务）');
  }
  const conns = liveConns;
  const server = net.createServer((sock) => {
    // X21：并发连接帽（桌面 R456 同款）——到帽拒这一发（⛔ 无界涨 socket；计数由 close 的 delete 归还）。
    if (conns.size >= MAX_LIVE_CONNS) {
      process.stderr.write(`[vv-mcp] 并发连接达帽 ${MAX_LIVE_CONNS} ⇒ 拒这一发（⛔ 无界涨连接）\n`);
      sock.destroy();
      return;
    }
    conns.add(sock);
    sock.on('error', () => sock.destroy());
    sock.on('close', () => conns.delete(sock));
    // 分帧/丢弃模/派发一颗主人（makeMcpConnHandler，RT-13 收口：巨物回拒单⛔ 静默掐线）；
    // 逐枪并发派发＋回包不保序（X21 改实话——慢审批 ⛔ 挡快枪；配对靠 id，⛔ 行序）。
    sock.on('data', makeMcpConnHandler(context, (s) => { if (!sock.destroyed) sock.write(s); }));
  });
  return await new Promise((res) => {
    server.once('error', () => { server.close(); skip('listen 失败（他窗抢先/环境不支持）'); res(undefined); });   // EADDRINUSE/权限问题＝不起了（另一颗抢先/环境不支持）
    server.listen(pipe, () => {
      bridgeState.listening = true; bridgeState.pipe = pipe; bridgeState.skipped = null;
      const disp: vscode.Disposable = {
        dispose: () => {
          for (const s of conns) s.destroy();
          server.close();
          bridgeState.listening = false; bridgeState.pipe = null;
          if (activeBridge?.disp === disp) activeBridge = null;   // 换根台/ deactivate 两路都清台账
          if (process.platform !== 'win32') { try { require('fs').unlinkSync(pipe); } catch { /* 已没了＝正常 */ } }
        },
      };
      activeBridge = { rootKey: projectRoot(context).fsPath, disp };
      context.subscriptions.push(disp);
      res(disp);
    });
  });
}

/** 在听桥的台账（换根重 ensure 用）：rootKey＝服务的那颗根（⛔ 从 bridgeState 推——pipe 字符串
 *  反推不出根，换根前一刻 bridgeState 可能已被 skip 改写）。 */
let activeBridge: { rootKey: string; disp: vscode.Disposable } | null = null;

/** 换根重 ensure（⇔ 桌面 `claim_bridge` 同口径——旧根桥退役＋新根三闸重判；extension.ts 的
 *  onDidChangeWorkspaceFolders 序列调）。旧形：activate 一起定终身——多根里**移除/重排第一颗
 * 文件夹**（projectRoot 换根而 host ⛔ 重启）后，旧根的管照听照答（handler 的 projectRoot 却现读
 * 新根＝老管替新根回话，「换根粘住」族），新根的管＝「管道不存在」。
 * 根没变 ⇒ 空转（幂等——加第二颗文件夹不触它）；旧桥在 ⇒ 先放柄（旧管关——旧管上的 agent 断线
 * 是对的，根已换）；契约按新根重折（loadApiContract 的缓存口径只配 activate 那一拍用）；
 * 三闸（env／契约 mcp 关／占管探活）在新根上重判——换到关闸工程＝门不开（⇔ 桌面摘牌）。 */
export async function restartMcpBridgeForRootSwitch(context: vscode.ExtensionContext): Promise<void> {
  const rootKey = projectRoot(context).fsPath;
  if (activeBridge?.rootKey === rootKey) return;
  const old = activeBridge;
  activeBridge = null;
  old?.disp.dispose();
  await refreshApiContract(context);
  const disp = await startMcpBridge(context);
  if (disp) activeBridge = { rootKey, disp };
}
