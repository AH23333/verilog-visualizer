// ============================================================================
// 统一调用层·单执行器（CONFIG_PROTOCOL §15 接口范式的 Tools 面，批次一：文件系统族）
// **收编而非另起**：闸 1（契约 surfaces）/闸 3（档案 grants）/审计（apiAudit）全部复用
// dispatch 同款——错误标签 [API_*]、verdict 七值、闸序 1→2(硬)→3→2(审批) 逐字一致，
// 审计账本一锅（`.vv/audit/trace-*.jsonl`）。dispatch 的 RPC 面后来也整批迁到这张执行器（R163 批次二；
// 在册名单与颗数由 `tests/unit/vscodeShell.test.ts` 的三向对账锁钉，⛔ 在这里抄数）；
// 本执行器最早服务的是树命令（ui 面）与 agent（mcp 面——契约 `surfacesGlobal.mcp` 已放开＝true，
// 放开／收窄一处决定，这正是统一层的杠杆点）。
//
// 调用方档案 ToolCaller：{ surface, subject, interactive }——
//   · ui 树命令＝CALLER_UI（interactive:true：确认弹窗由命令自己出，执行器⛔ 二次弹）；
//   · agent/mcp＝interactive:false → requiresApproval 工具由执行器出 HITL 弹窗（§11 审批原语落点）。
// 工具账双真源纪律：registry（TS，title/description/schema/handler）+ 契约 JSON（perm/sideEffects/
//   surfaces/ref/requiresApproval）——双方 id 必须**一一对齐**（apiDoc.test 钉死孤儿），
//   docs/API_REFERENCE.md 由 apiDoc.ts 从两源**生成**（⛔ 手写文档漂移）。
// 调用号：每次 executeTool 发一颗 `traceId`，审计那行与拒单抛回的 `ToolError.traceId` 是同一串——
//   最坏情况下 agent 手里只有"被拒"两个字，凭这串就能查到账上是哪道闸、什么实参形状、看的哪份契约。
// ============================================================================
import * as vscode from 'vscode';
import * as crypto from 'crypto';
import { canSurface, loadApiContract, refreshApiContract } from './apiSurface';
import { freshGrants } from './apiGrants';
import { grantAllows } from '../../shared/apiGrants';   // R240：判定吃主人那颗纯函数，折结果由本执行器现读
import { auditToolCall, auditToolCallNow, execCommandDigest, type AuditVerdict } from './apiAudit';
import { badTypePaths, type SchemaNode } from '../../shared/apiProbe';
import { verdictFor } from '../../shared/apiVerdicts';
import { approvalFacts, renderApprovalFacts, type ApprovalPre } from '../../shared/approvalFacts';   // R224／#162：审批那行的事实主人（两壳同吃）
import { lookupUserTool } from './userTools';   // #13 P3-d：uninstall 卡的在册版/指纹（查无＝空串，名册闸先响）
import { rollbackNoteOf, targetNoteOf } from '../../shared/rollbackFacts';   // #178 第一件：回退点那句的唯一主人；2026-11-05 面④收口：受力路径那句同册
import { rootRel } from './verilogDomain';   // argUriScoped 的工程内/外判据主人（⛔ 第二份 path.relative）
import { projectRoot } from './projectRootDomain';   // R434：同一颗根（⛔ 从 `./dispatch` 拉静态边＝成环，主人搬进这颗叶子档）
import * as os from 'os';   // argUriScoped 的灾难黑名单：主目录根现算
import * as nodeFs from 'node:fs';   // argUriScopeOf 的 junction 半步：realpathSync（vscode.workspace.fs 无 realpath API）
import { t } from './i18n';
import { writeReviewOf, type WriteReview } from '../../shared/writeReview';

export type ToolSurface = 'ui' | 'rpc' | 'mcp' | 'cli';

/** 调用方档案：`subject`＝身份（闸③ grants 的 key，也是审计账上那颗 `subject`）、
 *  `surface`＝端点（闸② 按它放行，落账时写进 `channel`）、`interactive` 决定审批弹窗归谁出。
 *  ⚠ 两颗⛔ 合成一颗：RPC 路径上端点是 `rpc` 而身份是「用户」（`ui`），
 *  混起来＝审计账与授权闸两套口径（R154 之前 dispatch 就这么写）。 */
export interface ToolCaller {
  surface: ToolSurface;
  subject: string;
  interactive: boolean;
}
/** 扩展自己的树命令/标题钮（用户亲手点＝已过命令层确认，执行器不再弹） */
export const CALLER_UI: ToolCaller = { surface: 'ui', subject: 'ui', interactive: true };

/** 参数 JSON Schema（文档+校验双用；契约 JSON 的 perm/sideEffects/surfaces 与此互补不重叠） */
export interface ToolSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
}

/** R491 §8.4-3：写前审批的 diff 预览载荷（fs.writeTextFile 这类整段覆写族供的惰性钩子产物）。
 *  呈现走 vscode.diff 原生并排（左＝盘上现文、右＝这次要写的新文）——扩展壳⛔ 在 modal 里
 *  自绘 diff 块（桌面 webview 翼才内嵌）；两壳同一颗「写前看得见」的产品语义，脸各按宿主习惯。 */
export interface ApprovalDiffPreview {
  /** 盘上现文（新建文件＝''）——⛔ 替换符形态冒充（旧档非 UTF-8 时钩子该交 undefined） */
  oldText: string;
  /** 这次要写的新文（实参 content 原文） */
  newText: string;
  /** 目标档不在盘＝新建（diff 标题要说清是哪颗目标，⛔ 混成覆写） */
  created: boolean;
  /** vscode.diff 两侧的高亮语言 id（本扩展贡献 verilog/systemverilog；其余 plaintext） */
  language: string;
  /** diff 编辑器标题用的目标名（根相对） */
  title: string;
}

export interface ToolDef {
  id: string;
  title: string;
  description: string;
  schema: ToolSchema;
  /** 实现体。R224 起这张表⛔ 再带 `approvalDetail` 那颗可选钩子——见下面审批块里那段名册说明。 */
  handler: (context: vscode.ExtensionContext, args: Record<string, unknown>, caller: ToolCaller) => Promise<unknown>;
  /** R491 §8.4-3：写前 diff 预览惰性钩子——审批卡多一颗「查看改动」钮，点了才现算（⛔ 审批前先读盘：
   *  多数枪人直接答，白读）。返回 undefined＝这枪造不出诚实预览（旧档非 UTF-8）——「查看改动」
   *  退化为一条说明（⛔ 静默无反应＝钮像坏了，也⛔ 拿替换符形态冒充盘上现文）。 */
  diffPreview?: (context: vscode.ExtensionContext, args: Record<string, unknown>) => Promise<ApprovalDiffPreview | undefined>;
  /** **按调用动态发起**的 HITL（2026-11-04 用户拍板，逃生舱三件套之三）：契约 `requiresApproval`
   *  是静态档（整颗工具恒弹）；这颗钩子按**这一枪**的实参折——返回一句警示（如「目标在工程外」）
   *  ＝这一枪也要弹同一颗 modal；undefined＝静态档说了算。复用执行器那颗统一弹窗/同一条审计/
   *  同一颗 NOT_APPROVED 码——⛔ 第三套审批（三套＝三副脸，agent 学不动）。
   *  二改（同日缺省禁止口径）：返回 `{ outside }`＝逃生舱授权弹窗（本会话允许/永久允许/拒绝三选一，
   *  执行器统一出）；返回 `{ note }` 或字符串＝原两钮警示弹窗。
   *  可异步（快照预检等读盘判定要读盘——执行器一律 await；同步返回值照常）。 */
  approvalWhen?: (context: vscode.ExtensionContext, args: Record<string, unknown>) => string | { note?: string; outside?: string } | undefined | Promise<string | { note?: string; outside?: string } | undefined>;
}

const registry = new Map<string, ToolDef>();
let pendingApprovals = 0;
/** 受限模式首拦通知的每会话旗（2026-11-08）：true＝已亮过一次——⛔ 每枪一条（骚扰＝通知变噪音）。 */
let untrustedNoticeShown = false;

export function pendingApprovalCount(): number { return pendingApprovals; }

/** 审批卡「人那边」的帽（毫秒）＝桌面 `src-tauri/src/approval.rs::APPROVAL_TIMEOUT_SECS` 同数（tauriMirror 钉两壳同数）。
 *  为什么必须有：VS Code 的 modal 无人点＝那颗 await **永久挂**——而桥客户端（mcp-server.cjs 分档）的审批帽是
 *  600s，人 600s 后才点「允许」＝agent 早已超时丢回包、写面却真落盘＝桌面 R167d 修掉的那颗洞的扩展壳同款。
 *  540s < 600s ⇒ 永远本壳先出结论（fail-closed 拒），agent 必拿到下落，⛔ 出现「弹窗挂屏骗人」。 */
let APPROVAL_TIMEOUT_MS = 540_000;
/** 测试口：540s 台架等不起（⛔ 生产路径调）。 */
export function __setApprovalTimeoutForTest(ms: number | null): void { APPROVAL_TIMEOUT_MS = ms ?? 540_000; }

/** 审批超时的哨兵值（pick 词表外的第三态——⛔ 用 undefined：人「关掉弹窗」也是 undefined，两态要分得开）。 */
const APPROVAL_TIMED_OUT = Symbol('approval-timed-out');
/** 包一颗 modal pick：到点 resolve 哨兵（modal 程序关不掉——超时后人再点也没人等了，写面不落＝fail-closed）。
 *  `remainingMs`＝这颗卡还剩的可等毫秒（**总帽**语义：一颗审批从起到结只算一颗 deadline，「查看脚本全文」
 *  那族多拍循环每拍吃剩下的，⛔ 每拍重发一颗新帽＝无限续杯）。 */
function raceApprovalCap<T>(p: Thenable<T>, remainingMs: number): Promise<T | typeof APPROVAL_TIMED_OUT> {
  if (remainingMs <= 0) return Promise.resolve(APPROVAL_TIMED_OUT);
  let timer: ReturnType<typeof setTimeout>;
  const cap = new Promise<typeof APPROVAL_TIMED_OUT>((r) => { timer = setTimeout(() => r(APPROVAL_TIMED_OUT), remainingMs); });
  return Promise.race([Promise.resolve(p), cap]).finally(() => clearTimeout(timer));
}

/** 注册（幂等守护：同 id 二次注册＝编程错误，当场炸） */
export function registerTool(def: ToolDef): void {
  if (registry.has(def.id)) throw new Error(`工具 ${def.id} 重复注册`);
  registry.set(def.id, def);
}
export function getTool(id: string): ToolDef | undefined { return registry.get(id); }
export function listTools(): ToolDef[] { return [...registry.values()].sort((a, b) => a.id.localeCompare(b.id)); }
/** 测试/热载清场走 `vi.resetModules()`（模块图整颗重来＝名册天然归零），⛔ 留第二颗清场口。 */

/** 带码错误：调用方（webview/agent）按 code 机读，message 人读。
 *  `traceId`＝这次调用在审计账上的那一行（同串）——最坏情况下 agent 拿到的只有"被拒"，
 *  有了它就能 `sys.readAudit`/grep 账本定位"哪道闸、什么实参形状、看到的契约是哪份（configHash）"，
 *  ⛔ 只能靠复述现象回来找人。
 *  R160 四-4 错误契约 v2：code 枚举收编满设计稿 §五 九颗（+NOT_FOUND/TOO_LARGE/HANDLER_ERROR/BAD_REQUEST）；
 *  `hint`＝拒单必须自带的"下一步打哪颗、带什么实参形状"（每道闸抛出点硬要求，台架逐 code 样本钉）。 */
export class ToolError extends Error {
  // R252／#177：ALLOW_CLOSED＝T3 开关拦的结构性拒绝（与「人没点头」分格，靠机读码）。
  // #13 P3-a（USER_TOOLS 设计稿 §4）：user.* 沙箱族六码——SELFTEST_FAILED（selfTest 不过）／
  // FORBIDDEN_TOKEN（禁词扫描中）／SCHEMA_INVALID（manifest 词表/撞名）／USER_TOOL_FAULT（沙箱运行炸/
  // thenable/不可 JSON 化）／TOOL_TIMEOUT（5s 帽）／ALREADY_EXISTS（同版同 sha 幂等拒）。
  // UNSUPPORTED／TOO_MANY＝桌面壳的平台诚实拒与资源帽拒（termConPTY 非 Windows 臂／会话 8 帽、
  // clipboardReadText 非 Windows 臂——这具壳 Windows-first，⛔ 假装有那颗能力；
  // Rust 侧早已真打得出，词表随 2026-11-07 剪贴板桥批补登）。
  constructor(readonly code: 'NOT_REGISTERED' | 'SURFACE_DENIED' | 'NOT_GRANTED' | 'NOT_APPROVED' | 'BAD_ARGS'
    | 'NOT_FOUND' | 'VALUE_REJECTED' | 'TOO_LARGE' | 'HANDLER_ERROR' | 'BAD_REQUEST' | 'ALLOW_CLOSED'
    | 'HOST_PANIC'
    | 'SELFTEST_FAILED' | 'FORBIDDEN_TOKEN' | 'SCHEMA_INVALID' | 'USER_TOOL_FAULT' | 'TOOL_TIMEOUT' | 'ALREADY_EXISTS'
    | 'UNSUPPORTED' | 'TOO_MANY'
    | 'CREDENTIAL_FILE', message: string,
    readonly traceId: string = '', readonly hint?: string) { super(message); }
}

/** R524（21 号档 W11/W15）：ToolError 的人读句唯一主人——message 与 hint 一起拼
 *  （拒单只复述 message ＝丢掉"下一步打哪颗"那半句）；非 ToolError 的裸炸取 message 原文。
 *  UI 命令的失败上脸与 agent 回包共用这颗，⛔ 各拼各的（两副脸＝两套口径）。 */
export function toolErrText(e: unknown): string {
  if (e instanceof ToolError) return e.hint ? `${e.message}（${e.hint}）` : e.message;
  return e instanceof Error ? e.message : String(e);
}

/** R524（21 号档 W11/W15）：UI 命令 catch 的统一脸——「{what}失败：{err}」红字一条。
 *  修前九颗命令 `.catch(() => undefined)` 吞掉一切：拒单/炸单都无声，用户只见"点了没反应"。
 *  CALLER_UI 走 isOwnUi 豁免（审批卡不弹 ⇒ NOT_APPROVED 到不了命令层），catch 所见皆该有脸。 */
export function toolFailToast(what: string, e: unknown): void {
  void vscode.window.showErrorMessage(t('{what}失败：{err}', { what, err: toolErrText(e) }));
}

/** 工具成功执行后的宿主联动（extension.ts 订阅：刷树＋把写后审阅面广播给已有工具卡）。 */
const toolExecuted = new vscode.EventEmitter<{ toolId: string; caller: ToolCaller; ms: number; review?: WriteReview }>();
export const onToolExecuted = toolExecuted.event;

/** 一次调用一个号，且**只有这一处发**（R304／#197：桥那侧连信封都读不懂时也要留号——
 *  ⛔ 让落账那侧现算：拒单是先抛后异步写，两边各取随机数＝调用方手里那串在账上永远查不到，
 *  "给我看日志"变成"给我猜是哪一行"。桌面同位置＝`audit::trace_id()` 一颗盖住所有臂。 */
export function newTraceId(): string { return crypto.randomBytes(4).toString('hex'); }

/**
 * 统一执行入口。闸序与 dispatch 同一硬序（§9.4）：
 * ① 登记（registry∧契约 双查，孤儿任一＝not-registered）→ ② surfaces（全局开关∧工具面）
 * → ③ 档案 grants → ②′ 实参（必填在场 ∧ 类型对得上，任一不合＝BAD_ARGS）
 * → ④ requiresApproval 且调用方非交互 ⇒ HITL 弹窗 → handler → 审计 auto/approved。
 * ⚠ ②′ 排在 ②③ **之后**是刻意的（R200 束2）：先说"你没资格打这颗"，再说"你这枪怎么打"——
 *   顺序反过来＝同一颗调用在扩展壳收 BAD_ARGS、在桌面收 SURFACE_DENIED/NOT_GRANTED，两壳两张脸。
 * 审计七 verdict 与 dispatch 逐字同账；args 只落形状摘要（apiAudit.digestOf 同源）。
 */
export async function executeTool(
  context: vscode.ExtensionContext,
  caller: ToolCaller,
  id: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const t0 = Date.now();
  const traceId = newTraceId();
  // 生效契约＝**每一枪现读**（R242／#174）：桌面在每一发决策头上重折 `gates::effective(root)`
  // （Rpc 支路・`doc_line_closed`・`status`・桥三处），扩展壳此前只在 activate 折一次 ⇒ 工程把一条端点裁掉之后
  // 桌面下一枪就拒、VS Code 照旧放行＝闸②在两壳**不同时刻**生效。刷在闸链头上＝这一发的①②③④读同一份账。
  await refreshApiContract(context);
  const contract = loadApiContract();
  // 闸③那份档案＝**每一枪现读**（R240／#116 余下半）：取在闸链头上，与桌面同位置——
  // `protocol.rs`・`mcpserver.rs` 都在 dispatch 头部调 `gates::grants_effective(root, &contract)` 再往下传。
  // 旧形状是 activate 折一次、之后全进程复用那份缓存 ⇒ 用户改完 `.vv/api.grants.json`，桌面下一枪就生效、
  // VS Code 里照旧拿旧白名单拦人（两壳行为分岔）＋告警只好叫人重启窗口（卷首禁项）。
  const grants = await freshGrants(context);
  const def = getTool(id);
  const ct = contract.tools[id];
  // C8（红队 2026-11-07 穿透⑧）扩展壳这半：sys.exec 的账行要认得出**是哪条命令**——专项指纹只盖在
  // 「这一枪已获准开跑」的那三张脸（approved／auto／handler error），闸前拒单（开面/档案/实参形）照走
  // 通用形状摘要（⇔ 桌面三颗落账点预落/成功/失败同一颗 digest，闸前拒单仍 digest_of）。
  const execShotDigest = id === 'sys.exec' ? execCommandDigest(args) : null;
  const audit = (verdict: AuditVerdict, note?: string): void => {
    // `ref` 一颗算法贯穿到底：契约里那颗 `ref` 拿得到就用它，拿不到才退回 id。
    // ⚠ 修前两处不一致——放行路径传了 knownId（ref=契约那颗，如 `copyToSandbox`），
    //   而四道拒单都走 `audit(verdict, note)`（ref 变成 `host.copyToSandbox`）。
    //   同一颗工具在账本里因"这次成没成"而有两个 ref＝按 ref 聚合调用记录的读法必然漏，
    //   而 RPC 时代没人发现是因为 dispatch 自己那层壳把 ref 一律写成 method 名（重复实现遮蔽了它）。
    const ref = contract.tools[id]?.ref ?? id;
    // `tool` 只在"这颗确实登记了"时才写名：not-registered 那一行若也带上名字，账本就把一个⛔ 存在的
    // 工具说成调用过（审计臂②判的正是这一格）。
    auditToolCall(context, { tool: getTool(id) ? id : undefined, ref, subject: caller.subject, channel: caller.surface, verdict, ms: Date.now() - t0, args, note, traceId,
      digest: execShotDigest && (verdict === 'approved' || verdict === 'auto' || verdict === 'error') ? execShotDigest : undefined });
  };
  // 错误契约 v2（R160 四-4）：fail 多收一颗 hint——"拒了去哪修"与闸码同批落地，⛔ 自由发挥。
  // R210／#137：verdict 从此⛔ 是调用点的第二颗实参——`shared/apiVerdicts::verdictFor` 一份主人
  // （调用点各写各的＝那颗坏就坏在"表对了一处、调用点折了另一处"；一份主人＝只有一处可错）。
  const fail = (code: ToolError['code'], msg: string, note?: string, hint?: string): never => {
    const verdict = verdictFor(code) as AuditVerdict;
    // 拒单那行必须**自带机读码**（`[API_*]`）且⛔ 空。两条理由：
    //   · `sys.readAudit`/agent 自调试是按 note 反查拒因的，note=undefined 的账＝"被拦了，为什么没说"；
    //   · verdict 与 code ⛔ 一一对应——BAD_ARGS 和 handler 抛错都落 `error`，只盯 verdict 会把
    //     "调用方实参写错"读成"工具自己有 bug"，归责方向直接反了。
    // 缺省 note 时整条 msg 上账（msg 本就带标签）；给了 note 就补标签，两界读法一致。
    audit(verdict, note ? `[API_${code}] ${note}` : msg);
    throw new ToolError(code, msg, traceId, hint);
  };
  if (!def || !ct) {
    return fail('NOT_REGISTERED',
      `[API_NOT_REGISTERED] ${id} 未登记（registry=${!!def} contract=${!!ct}——两边必须一一对齐）`,
      `registry=${!!def} contract=${!!ct}`,
      '两颗账里没有这个名字——sys.listTools 拿真名清单；sys.describeTool {"tool":"…"} 可预演任意名字');
  }
  // Workspace Trust（2026-11-08 深测续扫）：受限模式（工程不受信任）＝「只读＋不执行」——package.json
  // 声明 restrictedUntrustedWorkspaces＝插件照活自己设防。契约 perm 税目现成：file-write／config-write 拦；
  // process 族拆分——sys.exec／sys.runTests／host.agentRun 拦（执行面），compile.compileAndShow 放行（解析＝只读分析，
  // ⛔ 执行工程代码）；user.runTool 显式拦（read 皮执行心——vm 沙箱跑工程里来的脚本，敌工程可预置
  // .vv/tools/）。本闸在闸②③④**之前**（受限状态下连「能不能打」都不必展开）；与桌面壳无关
  // （独立 IDE 无 Workspace Trust——扩展壳特有臂，在册）。对抗面：敌工程预置的 .vv/api(.grants).json、
  // .vscode/settings.json（逃生舱三档）在本闸后才有牙——授权/档位只作用于非 read 工具＝全被本闸拦死。
  if (!vscode.workspace.isTrusted
    && (ct.perm === 'file-write' || ct.perm === 'config-write' || id === 'sys.exec' || id === 'sys.reloadHost' || id === 'sys.runTests' || id === 'host.agentRun' || id === 'user.runTool')) {
    // 可见性（2026-11-08 用户拍板）：首次被拦那一刻告诉**人**（每会话一次，⛔ 每枪一条＝骚扰）——
    // agent 那条回话（message/hint）给它看，这条通知给用户看；带直达钮（管理工作区信任）。
    if (!untrustedNoticeShown) {
      untrustedNoticeShown = true;
      void vscode.window.showInformationMessage(
        t('当前工作区未受信任：写操作与执行已禁用（受限模式）。在 VS Code 里信任此工作区后重试。'),
        t('管理工作区信任'),
      ).then((pick) => { if (pick) void vscode.commands.executeCommand('workbench.trust.manage'); });
    }
    return fail('BAD_REQUEST',
      `[API_BAD_REQUEST] ${id}：当前工作区未受信任，写操作与执行已禁用（受限模式，perm=${ct.perm}）`,
      '受限模式拦截',
      '在 VS Code 里信任此工作区后重试——命令面板「工作区：管理工作区信任」（Workspaces: Manage Workspace Trust）；只读面（res.*/graph.*/compile.closure/sys.* 诊断）照常可用');
  }
  // 先判调用资格再校验实参，确保两壳交回相同的首拒码。
  if (!canSurface(id, caller.surface)) {
    return fail('SURFACE_DENIED', `[API_SURFACE_DENIED] ${id}：端点未对 ${caller.surface} 开放（契约工具账）`, undefined,
      `这颗在 ${caller.surface} 面没开是契约裁的——sys.describeTool {"tool":"${id}","surface":"${caller.surface}"} 看账面；开面＝人类侧契约/覆盖文件改动，⛔ 绕面硬打`);
  }
  if (!grantAllows(grants, caller.subject, id)) {
    return fail('NOT_GRANTED', `[API_NOT_GRANTED] ${id}：调用方档案（${caller.subject}）未获授权（改 .vv/api.grants.json）`, undefined,
      `授权档案归人类管理——sys.selfCheck 看 ${caller.subject} 档案在场与告警；⛔ agent 自批`);
  }
  // §15 设计纪律「每接口 schema+校验」的最小实现：required 实参在场校验（完整 JSON Schema 校验挂账批次三）。
  const missing = (def.schema.required ?? []).filter((k) => args?.[k] === undefined);
  if (missing.length) {
    return fail('BAD_ARGS', `[API_BAD_ARGS] ${id} 缺必填实参：${missing.join(', ')}`, `missing=${missing.join(',')}`,
      `补齐再打：sys.describeTool {"tool":"${id}"} 有参数 schema 全形（缺的是 ${missing.join(', ')}）`);
  }
  // 深度战役二波修（2026-10-19 真管道实测）：实参**类型**闸——在场校验只防「没给」，防不了「给了但类型不对」：
  //   path:42/["a"]/{} 经 String() 强转成 "42"/"a"/"[object Object]"，把「调用方递了非字符串」谎报成
  //   ok:true NOT_FOUND（["a"] 还静默收首元素，最阴）；同族姊妹洞 readAudit limit:"abc" → Number()=NaN
  //   → slice(-NaN)＝从头切 → 200 行帽被旁路整档倒出。schema 声明了 type 的实参（必填或在场的可选），
  //   类型对不上当场 BAD_ARGS——错误契约 v2 的题中之义（归责调用方），类型这一维先收口，⛔ 借机铺全量校验。
  //   未声明 type 的属性/未知字段照旧容忍（JSON-RPC 未知字段容忍＝协议正当语义，深度战役归档在册）。
  //   判据主人＝`shared/apiProbe.ts::argTypeOk`（#135 起预演同吃这一颗——执行闸与预演分家＝agent 照着
  //   describeTool 说 ready 打一枪仍被拦，预演⛔ 能当证据）。
  const badTypes = badTypePaths(def.schema as SchemaNode, args);
  if (badTypes.length) {
    return fail('BAD_ARGS', `[API_BAD_ARGS] ${id} 实参类型不合：${badTypes.join(', ')}（schema 声明的类型对不上）`,
      `badType=${badTypes.join(',')}`,
      `类型逐字对上（字符串给字符串、数字给数字）；sys.describeTool {"tool":"${id}"} 看参数 schema 全形`);
  }
  let approved = false;
  // 审批豁免只给**扩展自己的 UI**（三条件全满足）——树命令的确认弹窗已在命令层出过，⛔ 二次弹。
  // 自检加固（卷六十二补记）：豁免⛔ 只看 caller 自报的 interactive——那可被伪造；三条件齐验 +
  // 传输层纪律（批次二：MCP/LangGraph 接线时 subject/surface 由传输固化，业务代码⛔ 自造身份）。
  const isOwnUi = caller.surface === 'ui' && caller.subject === 'ui' && caller.interactive === true;
  // R252／#177 前半：T3 逐项开关（§10.3「穿透开关＝规则配置」）。关着＝⛔ 弹审批——不让人对一颗注定该锁的枪点头。
  // 每一枪现读（R242/#174 口径）；桌面同位同码在 mcpserver.rs。
  if (id === 'sys.exec' && vscode.workspace.getConfiguration('verilogViz').get<boolean>('agent.allowShell') !== true) {
    return fail('ALLOW_CLOSED', `[API_ALLOW_CLOSED] ${id}：T3 开关 verilogViz.agent.allowShell 没开（默认关＝逃生舱锁着，这是有意）`, undefined,
      '开关归人：改 .vscode/settings.json 的 verilogViz.agent.allowShell 为 true，下一枪现读生效；⛔ 由调用方自行解锁。⚠ 程序⛔ 能自动回退（#178：每一枪只落账一行 rollback head/dirty＝这一枪之前的仓库位置，改坏了要你自己按它回溯）——没有回退网时别放开这颗开关');
  }
  // 动态审批（逃生舱三件套之三）：approvalWhen 折出一句警示＝这一枪也要人点头——
  // 与静态 requiresApproval 同一颗 modal、同一条审计、同一颗 NOT_APPROVED（⛔ 第三套）。
  // 二改（缺省禁止口径）：ask.outside 在场＝逃生舱授权弹窗（本会话允许/永久允许/拒绝三选一）。
  // X3（20 号档·2026-11-20）：钩子抛＝先落账再照抛——修前它活在一一切 try 之外，同一发空 uri
  //   在 handler 一行有 error 账、死在钩子零账（审计盲区）；落账脸与拒单脸**不变**（照抛）。
  let askRaw: Awaited<ReturnType<NonNullable<typeof def.approvalWhen>>> | undefined;
  try {
    askRaw = await def.approvalWhen?.(context, args);
  } catch (hookErr) {
    if (hookErr instanceof ToolError) {
      audit(verdictFor(hookErr.code) as AuditVerdict, `[API_${hookErr.code}] approvalWhen 钩子拒单透传：${hookErr.message}`);
    } else {
      audit('error', `[API_HANDLER_ERROR] approvalWhen 钩子异常：${hookErr instanceof Error ? hookErr.message : String(hookErr)}`);
    }
    throw hookErr;
  }
  const ask = typeof askRaw === 'string' ? { note: askRaw } : askRaw;
  if ((ct.requiresApproval || ask) && !isOwnUi) {
    // 先说"这次动的是哪一颗"，再说"这类工具是什么"——只念 description 的那版让用户点对一颗看不见目标的允许票。
    // R194（#102）：description 的家＝registry（`def.description` 优先，契约那句只兜底）——旧读序
    //   `ct.description ?? def.description` 让同一颗工具在审批格与对外参考各念一句（33/33 不同文）；
    //   整句＋钮字都过 t()——扩展只有 zh-CN/en 两档，旧版整条硬中文＝英文宿主在放行/拒绝那一格读中文。
    // R224（#162）：那一行不再由注册者各写一句（旧 `approvalDetail` 钩子⛔ 必填，结果
    //   `fs.delete`／`host.importLegacyData` 两颗只念 description），改由 `shared/approvalFacts.ts`
    //   按 id 折事实、`renderApprovalFacts` 交回同一颗 `t()`——桌面浮卡吃的是同一份事实（#143 的
    //   "两壳两套话"就此结束：桌面那句漏掉的 `overwrite` 告警，两壳现在同时有）。
    // #13 P3-d（C1）：user.* 的 facts 要 sha256——本执行器带 node:crypto（shared/approvalFacts 被桌面 webview 打包，⛔ 碰 node 依赖）；
    //   uninstall 的在册版/指纹读名册（查无＝空串，卡照出，拒单在名册闸先响）。
    const preFactsOf = (tool: string, a: Record<string, unknown> | undefined): ApprovalPre | undefined => {
      if (tool === 'user.installTool') return { scriptSha256: crypto.createHash('sha256').update(String(a?.script ?? ''), 'utf8').digest('hex') };
      if (tool === 'user.uninstallTool') { const e = lookupUserTool(String(a?.name ?? '')); return { installedVersion: e?.version, installedSha256: e?.sha256 }; }
      return undefined;
    };
    const facts = approvalFacts(id, args, preFactsOf(id, args));
    const detail = renderApprovalFacts(facts, t);
    // 结论先记账、拒单在 try 外发：`fail()` 是 throw——在弹窗 try 里发拒单会被同一个 catch 折成
    // 「审批弹窗失败」HANDLER_ERROR（三档落地第一天的实测红线），NOT_APPROVED 的脸就此消失。
    let deny: { code: 'NOT_APPROVED' | 'HANDLER_ERROR'; msg: string; note?: string; hint: string } | null = null;
    // 审批总帽的 deadline（与桌面 540s 同数）：一次审批从起到结只算这一颗——三选一与「查看脚本全文」多拍循环
    // 都吃它剩下的，⛔ 每颗弹窗各发一颗新帽（无限续杯＝帽名存实亡）。
    const approvalDeadline = Date.now() + APPROVAL_TIMEOUT_MS;
    /** 超时拒的同一颗下落（fail-closed，与桌面「超时＝deny」对齐）——三处 pick 共用。
     *  句面与桌面同形（mcpserver.rs：超时与摇头**同句不分**——分了＝agent 拿「人不在」当自动重试的理由）；
     *  note 那颗「审批超时」留账可查（账面分、回包面不分——查账要知道是超时，重试策略不给分叉）。 */
    const timeoutDeny = (): { code: 'NOT_APPROVED'; msg: string; note: string; hint: string } => ({
      code: 'NOT_APPROVED',
      msg: `[API_NOT_APPROVED] ${id}：用户未批准（摇头，或 ${Math.round(APPROVAL_TIMEOUT_MS / 1000)}s 内没人看见——弹窗超时按拒算）`,
      note: '审批超时',
      hint: `人没点头＝这次意图已尽，⛔ 循环重试；sys.readAudit 回看这行（traceId=${traceId}），人工明示后再打` });
    pendingApprovals++;
    try {
      if (ask?.outside) {
        // 逃生舱三选一（ask 档＝缺省每次询问）：本会话允许＝会话内存态（本会话内等效 auto，重启即消）；
        // 永久允许＝写 Workspace 设置并升 `auto`（工程外常规动作此后免问）；「完全访问」full＝最高权限，
        // ⛔ 在弹窗里给——走设置页显式选（多一步是刻意的）。取消＝拒（NOT_APPROVED＋可操作 hint）。
        const allowSession = t('本会话允许');
        const allowPermanent = t('永久允许');
        const pick = await raceApprovalCap(vscode.window.showWarningMessage(
          t('API 工具「{id}」要动工程外目标（调用方 {subject}）。{line}{desc}', {
            id, subject: caller.subject,
            line: `⚠ ${t('目标在工程外（逃生舱，缺省每次询问）：{path}', { path: ask.outside })}\n▸ ${detail}\n`,
            desc: t(def.description ?? ct.description ?? ''),
          }),
          { modal: true }, allowSession, allowPermanent), approvalDeadline - Date.now());
        if ((pick as unknown) === APPROVAL_TIMED_OUT) { deny = timeoutDeny(); }
        else if (pick === allowSession) { allowOutsideForSession(projectRoot(context).fsPath); approved = true; }
        else if (pick === allowPermanent) {
          try {
            await vscode.workspace.getConfiguration('verilogViz').update('mcp.allowOutsideProject', 'auto', vscode.ConfigurationTarget.Workspace);
            approved = true;
          } catch (e) {
            deny = { code: 'HANDLER_ERROR', msg: `[API_HANDLER_ERROR] ${id}：永久允许的设置写入失败`, note: String(e),
              hint: '没写进设置＝下次仍每次询问，本次也未放行；手动开 设置→verilogViz.mcp.allowOutsideProject' };
          }
        } else {
          deny = { code: 'NOT_APPROVED', msg: `[API_NOT_APPROVED] ${id}：工程外目标未获授权（ask 档＝每次询问）`, note: '工程外未授权',
            hint: '想放行：下一枪弹窗里点「本会话允许」（本会话内免问）或「永久允许」（写入设置＝auto 档）；要完全无限制去 设置→verilogViz.mcp.allowOutsideProject 选「完全访问」（full 档）' };
        }
      } else {
        const allow = t('允许');
        const viewScript = t('查看脚本全文');
        const viewDiff = t('查看改动');
        const diffHook = def.diffPreview;   // R491 §8.4-3：惰性——钮常在，内容点了才算（⛔ 每枪先白读盘）
        // #13 P3-d（C1）：装沙箱脚本那张卡带「查看脚本全文」——人看的就是要跑的那份（⛔ 摘要代替）；
        //   点了它＝只读无标题档摊开原文，回来再答（直到 允许/关掉 才有结论）。
        for (;;) {
          const msg = t('API 工具「{id}」要求确认后执行（调用方 {subject}）。{line}{desc}', {
            id, subject: caller.subject,
            line: `${ask?.note ? `⚠ ${ask.note}\n` : ''}▸ ${detail}\n`,
            desc: t(def.description ?? ct.description ?? ''),
          });
          const pick = await raceApprovalCap(facts.kind === 'userToolInstall'
            ? vscode.window.showWarningMessage(msg, { modal: true }, allow, viewScript)
            : diffHook
              ? vscode.window.showWarningMessage(msg, { modal: true }, allow, viewDiff)
              : vscode.window.showWarningMessage(msg, { modal: true }, allow), approvalDeadline - Date.now());
          if ((pick as unknown) === APPROVAL_TIMED_OUT) { deny = timeoutDeny(); break; }
          if (pick === viewScript) {
            const doc = await vscode.workspace.openTextDocument({ content: String(args?.script ?? ''), language: 'javascript' });
            await vscode.window.showTextDocument(doc, { preview: true });
            continue;
          }
          if (pick === viewDiff && diffHook) {
            // R491 §8.4-3 两拍流：先摊两颗无标题档（左＝盘上现文、右＝这次要写的新文），再 vscode.diff
            //   原生并排——人点「允许」前看得见要改哪几行；回来再答（与「查看脚本全文」同一颗循环）。
            const pv = await diffHook(context, args);
            if (pv) {
              const left = await vscode.workspace.openTextDocument({ content: pv.oldText, language: pv.language });
              const right = await vscode.workspace.openTextDocument({ content: pv.newText, language: pv.language });
              await vscode.commands.executeCommand('vscode.diff', left.uri, right.uri, t('改动预览：{path}', { path: pv.title }));
            } else {
              // 钩子交不出诚实预览（旧档非 UTF-8——⛔ 拿替换符形态冒充盘上现文）：说清，⛔ 装没事
              void vscode.window.showInformationMessage(t('目标文件不是合法 UTF-8，无法生成改动预览'));
            }
            continue;
          }
          if (pick !== allow) {
            deny = { code: 'NOT_APPROVED', msg: `[API_NOT_APPROVED] ${id}：用户未批准`, note: 'HITL 拒',
              hint: '人没点头＝这次意图已尽，⛔ 循环重试；sys.readAudit {"limit":20} 回看这行（traceId=' + traceId + '），人工明示后再打' };
          } else {
            approved = true;
          }
          break;
        }
      }
    } catch (e) {
      return fail('HANDLER_ERROR', `[API_HANDLER_ERROR] ${id}：审批弹窗失败`, String(e),
        '审批未完成，本次调用未执行；请检查宿主错误日志');
    } finally {
      pendingApprovals--;
    }
    if (deny) return fail(deny.code, deny.msg, deny.note, deny.hint);
  }
  // 写后审阅面的旧文必须在批准后、落笔前重取：人可以在审批等待期间改盘，不能拿点「查看改动」时的旧快照冒充。
  // 预览失败只降级为无审阅面；它不属于工具执行失败，绝不能把一次成功写入改成错误回包。
  let reviewPreview: ApprovalDiffPreview | undefined;
  if (def.diffPreview) {
    try { reviewPreview = await def.diffPreview(context, args); } catch { /* 无诚实预览＝无审阅面 */ }
  }
  // C7（红队 2026-11-07 穿透⑦）扩展壳这半：sys.exec **先落账后执行**——本壳账走内存缓冲（30 行/5s），
  // 执行体死在半途（如已批 taskkill 掉宿主自己）时缓冲随进程一起没＝这一枪永远无账。预落一行并当场 flush，
  // ref=sys.exec.dispatch／ms=0（还没跑）；跑完那行照落，同 traceId 并读（⇔ 桌面 mcpserver.rs 预落/成功/失败三颗同形）。
  if (id === 'sys.exec') {
    await auditToolCallNow(context, {
      tool: id, ref: 'sys.exec.dispatch', subject: caller.subject, channel: caller.surface,
      verdict: approved ? 'approved' : 'auto', ms: 0, args,
      note: '先落账后执行（C7：执行体死在中途也有这一枪的证）', traceId, digest: execShotDigest ?? undefined,
    });
  }
  // C7 同族（R492 §8.4-1）：sys.reloadHost 先落账后重启——本壳账走内存缓冲（30 行/5s），
  // 宿主重启带走缓冲＝这一枪若无预落则永远无账。预落一行并当场 flush（ref=sys.reloadHost.dispatch）；
  // 成功那行照落（⇔ 桌面壳账一行一写无此忧，回包先走 750ms 垫片后 app.restart()）。
  if (id === 'sys.reloadHost') {
    await auditToolCallNow(context, {
      tool: id, ref: 'sys.reloadHost.dispatch', subject: caller.subject, channel: caller.surface,
      verdict: approved ? 'approved' : 'auto', ms: 0, args,
      note: '先落账后重启（宿主重启带走内存缓冲——这一枪的证先落盘）', traceId,
    });
  }
  try {
    const out = await def.handler(context, args, caller);
    // #178 第一件：回退点那句跟着**成功那行**进账（谁有 `rollback` 谁说，⛔ 给别的工具凭空造一句）。
    // 逃生舱可见性臂（2026-11-04 用户拍板）：工程外操作必须让用户看见——审计 note 落
    // 「工程外」标记（时间/工具名/路径/操作/结果＝账行原有五格＋这一标，可 grep 复查），
    // 且界面弹一条含完整路径的提示（⛔ 只写日志不提示）。提示走通知条而非 modal——
    // 打断一次是提示，打断每一次是骚扰；破坏性那颗已被 approvalWhen 的 modal 拦过。
    const outsidePath = out && typeof out === 'object'
      ? (out as Record<string, unknown>).outsideProject : undefined;
    // #13 P3-d（E1）：user.* 枪的账行 note＝内容指纹（argsDigest 只记键名形状——sha 头才是「跑了哪份」的锚；
    //   runTool 读 basis.scriptSha256、installTool 读 sha256；装/卸/回滚同账＝同一颗闸同一行形）
    const userSha = out && typeof out === 'object'
      ? String(((out as Record<string, any>).basis?.scriptSha256 ?? (out as Record<string, any>).sha256) || '') : '';
    // #211（本机信任域②）：⛔ 在 noteBits 里加「调用方进程」件——扩展壳的 Node net.Socket 交不出管道
    //   对端 pid（Windows 无 GetNamedPipeClientProcessId 的 JS 通道），这一维＝**声明的缺席**；产品语义＝
    //   两套产品互斥部署、单 agent 接管（2026-11-12 裁决），扩展壳产品形态下不存在「桌面能答而扩展答
    //   不出」的同一枪。差集由 callerIdentity.test.ts ⑧ 对账；哪天这里长出 pid 件＝编的，那格红。
    const noteBits = [rollbackNoteOf(out), targetNoteOf(out, projectRoot(context).fsPath), userSha ? `sha256:${userSha.slice(0, 12)}` : '', typeof outsidePath === 'string' ? t('工程外：{path}', { path: outsidePath }) : '']
      .filter((b) => !!b);
    audit(approved ? 'approved' : 'auto', noteBits.length ? noteBits.join('；') : undefined);
    let review: WriteReview | undefined;
    if (reviewPreview && !reviewPreview.created) {
      try {
        const landed = out && typeof out === 'object' ? out as Record<string, unknown> : {};
        const rel = id === 'host.restoreSnapshot' ? landed.path : undefined;
        const landedUri = id === 'host.restoreSnapshot'
          ? (typeof rel === 'string' && rel
            ? vscode.Uri.joinPath(projectRoot(context), ...rel.split('/')).fsPath.replace(/\\/g, '/')
            : undefined)
          : landed.uri;
        if (landed.created !== true && (typeof rel === 'string' || typeof landedUri === 'string')) {
          const uri = String(landedUri);
          review = writeReviewOf({
            traceId, tool: id,
            rel: typeof rel === 'string' ? rel : rootRel(projectRoot(context), argUri(uri)),
            uri, old: reviewPreview.oldText, new: reviewPreview.newText,
          }) ?? undefined;
        }
      } catch { /* 回包键／路径异常只让审阅面缺席，写入已成功 */ }
    }
    if (typeof outsidePath === 'string') {
      void vscode.window.showInformationMessage(t('API 工具「{id}」已在工程外执行：{path}', { id, path: outsidePath }));
    }
    toolExecuted.fire({ toolId: id, caller, ms: Date.now() - t0, review });
    return out;
  } catch (e) {
    audit('error', String(e instanceof Error ? e.message : e).slice(0, 200));
    // 错误契约 v2 收编（§五"后三颗桥/执行器已有语义"）：handler 世界的错误也一律带码带号——
    //   ToolError 的号由本次执行器覆盖，handler 带来的号可能属于另一次调用。
    //   raw throw 折成 HANDLER_ERROR（此前裸抛进桥的泛型 catch＝归责含糊，"过大"读成"工具炸了"）。
    if (e instanceof ToolError) {
      throw new ToolError(e.code, e.message, traceId, e.hint);
    }
    throw new ToolError('HANDLER_ERROR',
      `[API_HANDLER_ERROR] ${id} handler 内部抛错：${String(e instanceof Error ? e.message : e).slice(0, 300)}`,
      traceId,
      '这颗工具内部炸了（不是你的实参问题）——sys.readAudit 按 traceId 回看这行；sys.describeTool {"tool":"…"} 看卡预演；反复重现＝报人类的工具缺陷，⛔ 换着实参硬试掩盖它');
  }
}

/** 实参宽容：uri 实参可能以 string（agent/JSON）或 vscode.Uri（进程内调用）抵达。
 *  ⚠ scheme 判定只认 `file://` 前缀——宽正则会把 Windows 盘符 `D:\p` 误判成 scheme（`D:` 命中），
 *    然后栽在宿主/桩的 `Uri.parse` 上（批次一实测连环 18 红，全被命令层 .catch 吞成静默）。
 *  ⚠ 空实参当场抛（自检补）：`Uri.file('')` 在宿主/桩两界的形状都不可靠，缺路径＝调用方 bug，⛔ 静默吞。
 *  ⚠ 根相对锚定（2026-10-20 真宿主实锤修）：schema 一直声称"根相对或 fsPath"，但旧版对相对串
 *    一律 `Uri.file(s)`——win 下 'demo/top.v' 变成无盘符 '/demo/top.v'，pathRel 折键必 miss＝假
 *    BINDING_MISSING。现给 root（＝projectRoot(context)）时相对段折回工程根；绝对形（盘符/UNC，
 *    posix 下还有 `/` 打头）照旧原样。win 上 `/demo/top.v` 按根相对理解（agent 手写斜杠前缀的
 *    自然形），fsPath 绝对路径在 win 必带盘符，两形无歧义。⛔ root 缺省＝旧行为（进程内调用方自带 Uri）。 */
export function argUri(v: unknown, root?: vscode.Uri): vscode.Uri {
  if (v && typeof v === 'object' && 'fsPath' in (v as any)) return v as vscode.Uri;
  // ⛔ trim（2026-11-07 双壳行为差扫查）：首尾空白是档名的一部分——旧形 trim 把 `'  a.v'` 静默写成 `a.v`
  // （「⛔ 改写只拒」的纪律破；桌面 `api_rel` 不裁⇒同一枪两壳落两颗档）。空串与**整串空白**同一下落（R414 同族）。
  const s = String(v ?? '');
  // R187・这颗是**最宽的漏斗**：每一颗带 uri/path/dir 实参的工具都要过它。旧版裸抛 ⇒ 执行器把它折成
  // `HANDLER_ERROR`＝"你少递了颗路径"被说成"工具内部炸了"（R177 同一形状，射程最大的那一颗）。
  if (!s.trim()) throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] uri/path/dir 实参为空或整串空白（这颗工具要一颗路径）', '',
    '给根相对名（如 top.v、tb/counter.v）或 fsPath/file: 绝对形；在册的名字问 res.listProject／host.listSources');
  if (/^file:\/\//i.test(s)) {
    let p = s.replace(/^file:\/\//i, '');
    try { p = decodeURIComponent(p); } catch { /* 编码坏＝原样 */ }
    return vscode.Uri.file(p);
  }
  const abs = /^[a-zA-Z]:[\\/]/.test(s) || s.startsWith('\\\\') || s.startsWith('//')
    || /^\/[a-zA-Z]:[\\/]/.test(s)                                  // uri.path 形（'/d:/…'）也是绝对
    || (process.platform !== 'win32' && s.startsWith('/'));
  if (abs) return vscode.Uri.file(s.replace(/^\/(?=[a-zA-Z]:[\\/])/, ''));   // fsPath（win 反斜杠 / posix 斜杠 / 桩的 `/d:/…` 全收）
  if (root) return vscode.Uri.joinPath(root, ...s.split(/[\\/]+/).filter((seg) => seg && seg !== '.'));
  return vscode.Uri.file(s);
}

/** `argUriScoped` 的判定结果：uri＝折出的目标；outside＝工程外（绝对路径或 `../` 逃逸折到根外）；
 *  rel＝rootRel 折出的根相对名（工程外＝绝对形状）；disaster＝命中的灾难级黑名单条目（仅工程外才算）。 */
export interface ScopedUri { uri: vscode.Uri; outside: boolean; rel: string; disaster?: string }

/** 灾难级目标黑名单（逃生舱的**唯一拒绝面**，2026-11-04 用户拍板清单）：
 *    · 盘符根本身（`C:\`）・用户主目录根本身——只挡**等值**（其下子目录照常放行）；
 *    · Windows 目录（%SystemRoot%，System32 被它的前缀含着）・Program Files(*)——等值或**在其之下**。
 *  桌面/文档/下载等常用目录必须放行（用户原话）。⛔ 再扩——每加一颗都要过用户。 */
function disasterDirOf(fsPath: string): string | undefined {
  const norm = fsPath.replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[a-zA-Z]:$/.test(norm)) return `${norm}/（盘符根本身）`;
  const lower = norm.toLowerCase();
  const home = os.homedir().replace(/\\/g, '/').replace(/\/+$/, '');
  if (home && lower === home.toLowerCase()) return `${home}（用户主目录根本身）`;
  const sysRoots = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
    .filter((s): s is string => !!s)
    .map((s) => s.replace(/\\/g, '/').replace(/\/+$/, ''));
  for (const r of sysRoots) {
    const rl = r.toLowerCase();
    if (lower === rl || lower.startsWith(rl + '/')) return `${r}/（系统目录）`;
  }
  return undefined;
}

/** 工程外权限档（2026-11-04 用户拍板·三档）：项目内默认允许不加围栏；项目外三档——
 *    · `ask`（缺省）：每次工程外动作弹确认，可记「本会话允许」（会话内存态）／「永久允许」
 *      （写进设置＝升 `auto`；「完全访问」full＝最高权限，只在设置页显式选）；
 *    · `auto`：工程外常规动作不再询问，直接执行＋记审计（破坏性 rename/move/import 仍逐枪点头）；
 *    · `full`：工程外**完全无限制**（黑名单也不拦），只记审计。
 *  判定唯一入口＝`outsidePermNow`（设置 OR 会话旗），⛔ 各处自读设置拼第二份。
 *  旧布尔兼容（同日中午曾登记 boolean）：`true`→`full`（用户当时是想要的）；
 *  `false`／未设置／脏值→`ask`——旧值⛔ 映射成"禁止"（用户原话）。 */
export type OutsidePerm = 'ask' | 'auto' | 'full';
/** 会话旗＝**根绑**（桌面 P1-① 同款：OUTSIDE_SESSION 从裸 AtomicBool 改根集）：同窗口 Close Folder→Open Folder
 *  ⛔ 重启 extension host——旧裸布尔把 A 工程的「本会话允许」漏给 B（「重启即消」的承诺破）。
 *  钥匙＝根的 fsPath（同出一颗 `projectRoot(context)`⇒同根必同串，⛔ 第二处归一化）。 */
let outsideSessionRoot: string | null = null;
export function allowOutsideForSession(rootKey: string): void { outsideSessionRoot = rootKey; }
/** 台架/测试清场（⛔ 生产路径不调）。 */
export function __resetOutsideSessionForTest(): void { outsideSessionRoot = null; }
/** `rootKey`＝当前工程的根（fsPath）。⛔ 省略：旗只升得到 auto——full 档判定（黑名单不拦那颗）与旗无关，
 *  但 ask/auto 分岔吃不到旗＝「本会话允许」点了白点。 */
export function outsidePermNow(rootKey?: string): OutsidePerm {
  const raw = vscode.workspace.getConfiguration('verilogViz').get<unknown>('mcp.allowOutsideProject');
  if (raw === true || raw === 'full') return 'full';
  if (raw === 'auto' || (rootKey !== undefined && outsideSessionRoot === rootKey)) return 'auto';
  return 'ask';
}
/** 只折分域、**⛔ 执行任何闸**（档位/黑名单都不判）——approvalWhen 钩子专用：钩子在闸链前，
 *  要拿 outside 去驱动授权弹窗；在钩子里吃 `argUriScoped` 会在 ask 档先抛 BAD_ARGS，
 *  三选一弹窗就永远到不了（三档落地第一条实测红线）。真正的拒单在 handler 的 `argUriScoped`。
 *  ⚠ 判据唯一主人＝`rootRel`（根外折回绝对形状）——⛔ 第二份 path.relative。 */
export function argUriScopeOf(v: unknown, root: vscode.Uri): ScopedUri {
  const uri = argUri(v, root);
  const rel = rootRel(root, uri);
  const outside = rel.startsWith('..') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel);
  const scope: ScopedUri = { uri, outside, rel, disaster: outside ? disasterDirOf(uri.fsPath) : undefined };
  // P1-③ 扩展壳对齐（桌面 mcpserver.rs::scope_of 同款半步）：字面判工程内 ∧ 已在盘上 ⇒ 按**真路径**重判——
  // junction/symlink 指向根外的已存在目标，字面判域会被绕过（「link/x」看着在根内，写下去真落在根外）。
  // ⚠ `uri` 保留**字面路径**（臂的操作对象＝链接本体——canonical 化它会把 rename/delete 打到目标身上）；
  //   只有 outside/disaster/rel 换真路径（rel 进弹卡/记账——说的是真下落）。写面（目标不在盘上）＝无处
  //   realpath＝catch 保持现判据（与桌面同半步）。从放行变拒的一族＝根内链接指向根外的已存在目标（在册保守边）。
  if (!scope.outside) {
    try {
      const canon = nodeFs.realpathSync(uri.fsPath).replace(/\\/g, '/');
      const rootn = root.fsPath.replace(/\\/g, '/').replace(/\/+$/, '');
      const underRoot = canon.length > rootn.length && canon.slice(0, rootn.length).toLowerCase() === rootn.toLowerCase() && canon[rootn.length] === '/';
      if (canon.toLowerCase() !== rootn.toLowerCase() && !underRoot) {
        scope.outside = true;
        scope.rel = canon;
        scope.disaster = disasterDirOf(canon);
      }
    } catch { /* 目标不在盘上（写面常态）／读不到＝保持现判据——与桌面「已在盘上才重判」同半步 */ }
  }
  return scope;
}

/** 灾难级黑名单拒（唯一文案主人）：ask/auto 档命中即 BAD_ARGS；full 档不拦（用户原话「完全无限制」）。
 *  approvalWhen 与 argUriScoped 同吃这颗——⛔ 让灾难目标进三选一弹窗（弹了＝允许票能开到灾难级）。 */
export function assertNotDisaster(scope: ScopedUri, toolId: string, argName = 'uri'): void {
  if (!scope.disaster || outsidePermNow() === 'full') return;
  throw new ToolError('BAD_ARGS',
    `[API_BAD_ARGS] ${toolId} 没动：${argName} 指着灾难级目标 ${scope.disaster}（${scope.rel}）——逃生舱不开到这里`, '',
    '桌面/文档/下载等常用目录照常放行；要动系统目录请用操作系统自己的工具，⛔ 经过 agent；（或设置页选「完全访问」full 档＝连黑名单也不拦，风险自担）');
}

/** argUri ＋工程外三档执行面（ask/auto/full 判定见上方 `outsidePermNow` 头注）。 */
export function argUriScoped(v: unknown, root: vscode.Uri, toolId: string, argName = 'uri'): ScopedUri {
  const scope = argUriScopeOf(v, root);
  if (!scope.outside) return scope;
  assertNotDisaster(scope, toolId, argName);
  if (outsidePermNow(root.fsPath) === 'ask') {
    // 兜底拒（正常主路＝approvalWhen 的三选一弹窗）：没挂审批钩的工具／isOwnUi 豁免路径走到这里
    throw new ToolError('BAD_ARGS',
      `[API_BAD_ARGS] ${toolId} 没动：${argName} 在工程外（${scope.rel}）——缺省每次询问（verilogViz.mcp.allowOutsideProject＝ask）`, '',
      '弹窗里点「本会话允许 / 永久允许」三选一放行；或 设置→verilogViz.mcp.allowOutsideProject 选 auto（免问）／full（完全访问）');
  }
  return scope;
}

/** 逃生舱可见性臂的**生产者侧**：handler 把 scope 的 outside 标进返回值（`outsideProject` 键），
 *  executeTool 的统一臂据它做两件事——审计 note 落「工程外」标记＋界面弹含完整路径的提示
 *  （2026-11-04 用户拍板：工程外操作必须让用户看见，⛔ 只写日志不提示）。
 *  `at`＝最终产物（文件/目录落成后的 Uri）——提示与账要说的是**产物**的完整路径
 *  （被判定的 dir 只是落点，产物才是用户要找的那颗）；缺省回落被判定的 rel。
 *  该键随回包透给 agent＝同一事实三方同见（用户／账／调用方），不是泄漏。 */
export function outsideMark(s: ScopedUri, at?: vscode.Uri): { outsideProject?: string } {
  if (!s.outside) return {};
  return { outsideProject: at ? at.fsPath.replace(/\\/g, '/') : s.rel };
}
