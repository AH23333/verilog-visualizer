// ============================================================================
// 统一调用层·领域工具族（批次二，2026-10-17）：按 §15 接口范式补全
//   · discoverTools   → sys.listTools（agent 必须信权威 schema，⛔ 靠经验猜签名）
//   · readLogs        → sys.readAudit（§14 jsonl 账本的读侧——"AI 查调用"落地形态）
//   · getStatus       → sys.getStatus
//   · **深度分级**（阶段三给 agent 的四档，按"要多深"选一颗，⛔ 一上来就倒全表）：
//       D0 sys.listTools（全工具浅档）→ D1 sys.describeTool（单颗深档＋闸前预演，⛔ 执行）
//       → D2 sys.selfCheck（整套 API 现在能不能用／哪道闸在拦／拦了去哪查）→ D3 sys.readAudit（账本原文）
//   · readResource 族 → res.readProjectFile / res.listProject / res.listSandbox（pull 式零副作用，
//                       让 agent"看懂现状"；sanitizeRel 圈死工程根 ⛔ 穿越）
//   · 领域 Tools      → bindings.*（链合并读/目录层写/审计/写全/固化）、circuits.*（名单读/角色翻转）、
//                       compile.closure（依赖闭包只读）
// 挂账（底座未建，⛔ 装样子）：undo/redo、snapshotState/restoreState（快照栈）、checkPermission
//   （策略引擎）、subscribe（hook 埋点）、readMemory/writeMemory（记忆存储）、长操作 getStatus 句柄。
// ============================================================================
import { auditDay } from './apiAudit';  // R374：档名日期唯一主人（本地日）——读侧与写端同一颗，⛔ 再散 slice(0,10)
import * as vscode from 'vscode';
import { createHash } from 'node:crypto';   // #13 P3-b：user.runTool 的 basis.graphSha256（盘上 .djs 实算）
import { registerTool, argUri, getTool, listTools, ToolError, argUriScopeOf, outsidePermNow, newTraceId, type ScopedUri, type ToolCaller, type ToolSurface, type ToolSchema } from './toolRegistry';

/** #13 P3-a：user.* 沙箱 api 表的 `hash`（djb2——同步纯函数，沙箱墙内合法）。 */
const djb2 = (s: string): string => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(16); };

/** #13 P3-c：userTools 工程级落盘的 vscode fs 适配（唯一适配点——userTools.ts 本体 host-free，台架吃内存假 fs）。 */
export const vscodeUserToolsFs: UserToolsFs = {
  readFile: async (p) => await vscode.workspace.fs.readFile(vscode.Uri.file(p)),   // Thenable≠Promise——必须 await 解包（⛔ as 糊过去）
  writeFile: async (p, c) => { await vscode.workspace.fs.writeFile(vscode.Uri.file(p), c); },
  createDirectory: async (p) => { await vscode.workspace.fs.createDirectory(vscode.Uri.file(p)); },
  readDirectory: async (p) => await vscode.workspace.fs.readDirectory(vscode.Uri.file(p)) as Array<[string, number]>,
  delete: async (p, o) => { await vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: o.recursive }); },
  stat: async (p) => { const s = await vscode.workspace.fs.stat(vscode.Uri.file(p)); return { mtimeMs: s.mtime }; },
};

/** #13 P3-c：启动时装回工程级 user.*（.vv/tools/）——坏行逐颗落 OutputChannel（⛔ 静默吞）。 */
export async function loadUserToolsAtStartup(root: string, log: (line: string) => void): Promise<void> {
  const r = await loadProjectTools(vscodeUserToolsFs, root, listTools().map((td) => td.id));
  for (const s of r.skipped) log(`[user.*] 装载跳过 ${s.name}：${s.why}`);
}
import { broadcastBindingsChanged, projectRoot, vscodeFs, registerRpcTools } from './dispatch';
import { ProjectStore, sanitizeRel } from './projectStore';
import { credentialSegmentOf, throwCredentialRefused, isCredentialPath } from './credentialGuard';   // RT-21②：凭据档判官（名单＝shared/credentialFiles.json 两壳同一张表）
import { rootRel, isVerilogPath, SOURCE_READ_CAP_BYTES } from './verilogDomain';
import {
  getAllBindings, setBindingInDir, collectInstanceHits, collectInstanceHitsFull, completeFromHits,
  materializeBindings, togglePartRole, getCircuitsSet, pathRel, META_FILE,
  readMetaAt, dirChain, metaPathOf, resolveLayerValue, normalizePartName, collectTableDirs,
  makeHierBindingResolver,
} from './sandboxFiles';
import { parseVerilogInstances, parseVerilogModules, parseVerilogInstancesWithLines, VERILOG_LITE_PRIMITIVES } from './verilogParseLite';
// R160 四-3：主仓解析器 namespace 引入（res.parseFile main 栏；正本在 shared/，与主仓编译校验同一颗主人）
import * as mainParse from '../../shared/verilogParse';
import { closureOf, scanDefs, lastJobInfo, getLastTextUri } from './compilePanel';
import { pushToAllCanvases } from './activeCanvas';   // R502 A1＋X24（20 号档）：sim.* 六颗的宿主投递件——桌面 app.emit 同形**广播**（旧 pushToActiveCanvas 单发＝双画布同开另一颗永远收不到）
import { waitForCanvasAck, ACK_TIMEOUT_MS, type CanvasAckBody } from './canvasAck';   // R502 A1：回程路等待表（⇔ 桌面 canvas_ack.rs）
import { apiOverrideSnapshot, loadApiContract } from './apiSurface';
import { isExcludedDirName } from '../../shared/projectScan';   // res.searchProject 的目录排除尺（与走树/事件同一把）
import { globAllows } from '../../shared/searchGlobs';          // R456：include/exclude 两壳同形判据
import { refuseExcludedDirsRel } from './examples';   // bindings.set 的 dir 跳目录闸（与 fs 写族同一颗主人——E18/E19 族）
import { detectLinkEscape, escapeWhyRead } from './linkEscape';   // X22（zcode-found 20 号档）：读面 junction 逃逸闸——判据本体与写面（toolsFs.ts·R456）同一颗
import { graphReadReply, verdictBranch as graphVerdictBranch, GraphTooLarge, GraphBadArgs } from '../../shared/graphModel';   // graph.read 内核（两壳同一颗主人；桌面镜像＝protocol::graph_read_reply）
import { coneReply, loopsReply, pathsReply } from '../../shared/graphAnalysis';   // graph.cone／graph.loops／graph.paths 内核（P0-2；桌面镜像＝protocol::graph_cone_reply/graph_loops_reply/graph_paths_reply）
import { drcReply } from '../../shared/graphDrc';   // graph.drc 内核（P1-1a；桌面镜像＝protocol::graph_drc_reply）
import { hierarchyReply } from '../../shared/graphHierarchy';   // graph.hierarchy 内核（P1-2a；桌面镜像＝protocol::graph_hierarchy_reply）
import { impactReply, affectedFilesOf } from '../../shared/graphImpact';   // graph.impact 内核＋绑定表反查判定件（P1-2b；桌面镜像＝protocol::graph_impact_reply／affected_files_of）
import { timingShapeReply } from '../../shared/graphTiming';   // graph.timingShape 内核（P1-3；桌面镜像＝protocol::graph_timing_shape_reply）
import { cdcReply } from '../../shared/graphCdc';   // graph.cdc 内核（P2-2；桌面镜像＝protocol::graph_cdc_reply）
import { exprReply } from '../../shared/graphExpr';   // graph.expr 内核（R488·第五种投影；桌面镜像＝protocol::graph_expr_reply）
import { patchCellCore } from '../../shared/circuitsPatch';   // circuits.patchCell 内核（R489·设计稿 §5·属性级回写；桌面镜像＝protocol::circuits_patch_core）
import { editGraphCore, undoEditCore } from '../../shared/circuitsEdit';   // R507（33 号档 §2 A3·整图编辑）：circuits.editGraph/undoEdit 内核（桌面镜像＝protocol::circuits_edit_core/circuits_undo_edit_core；成对夹具＝circuitsEditFixtures 34 案）
import { writeWithSnapshotFs } from './snapshots';   // R489：patchCell 写盘走快照网（R280／#179 同一位主人）
import { installSessionTool, installProjectTool, loadProjectTools, rollbackProjectTool, uninstallProjectTool, lookupUserTool, runUserTool, UserToolFault, listUserTools, uninstallUserTool, rollbackUserTool, type UserToolsFs } from './userTools';   // #13 P3-a/b/c：user.* 名册＋vm 沙箱＋工程级落盘（H1 已过：mcp 面直发）
import { UserToolReject } from '../../shared/userTools';   // manifest 校验/禁词扫描的拒单码（SCHEMA_INVALID/FORBIDDEN_TOKEN）
import { badTypePaths } from '../../shared/apiProbe';   // runTool 的 params ⇔ manifest.inputSchema 判据（与闸②同一把尺）
import { gateProbe } from '../../shared/apiProbe';   // R200／#146：闸前预演的判据主人（桌面桥 `sys.describeTool` 吃同一张成对夹具）
import { t, tSchema } from './i18n';   // i18n：运行时错误串直译；注册表元数据存中文、渲染层 t(动态)（I18N_DESIGN §二）
import { grantsSnapshot } from './apiGrants';
import { grantAllows } from '../../shared/apiGrants';   // R240：闸③的判法只认主人那颗纯函数（桌面同位置＝`gates::grant_allows`）
import { auditChannelState, AUDIT_ROLL_REF, pendingAuditLines, readAuditDayVerified } from './apiAudit';
import { activationSnapshot } from './activationTrail';
import { bridgeSnapshot } from './mcpBridge';
import { openDocsSnapshot } from './customEditors';
import { getActiveSandboxDocUri, buildHierDefIndex, hierInstancesOf } from './trees';
import { hostState } from './hostState';
import { jsonUtf8Bytes } from '../../shared/utf8Len';   // R238／#170：帽与 `bytes` 那颗数的单位主人（⛔ 在本档再数一遍 UTF-16 位）
import { hitsShapeError } from '../../shared/bindingsLayer';   // H2（卷七十九）：compile.completeBindings 的 hits 逐颗闸（⇔ 桌面 protocol::hits_shape_error）

let registered = false;

const AUDIT_LIMIT_DEFAULT = 50;   // readAudit 缺省送几行（桌面 `mcpserver.rs` 的同名常数由 tauriMirror ①-e 钉相等）。
const AUDIT_CAP = 200;   // readAudit 送进上下文那一档的行数上限（⛔ 整账倒给 agent）——
                         // 它⛔ 顺手管到"当日统计"：自检走 readAuditFile 读整档（旧版共用这颗帽 ⇒ `byVerdict`
                         // 只数最后 200 行而同一份回包的 `total` 是全量，两颗数永远对不上——R184 那颗证人逼出来的）。

/** R235／#114：`res.readBindingTables` 那张**单表帽**的两颗数（正本在此，描述的 "32KB／200 键" 与代码同一颗口径）。
 *  ⚠ 字节一律走 `shared/utf8Len` 那颗主人（R238／#170：旧形数的是 `JSON.stringify().length`＝UTF-16 位而文案写 KB，
 *  同一档的 `capLists256`／`compile.hierarchy`／`sys.selfCheck` 三顶帽同形，本批一起按标签的单位数）。 */
const BINDING_TABLE_BYTES_CAP = 32 * 1024;
const BINDING_TABLE_KEY_CAP = 200;

/** 一层的绑定表按帽切，交回**看得懂的截断**：总共几颗、交了几颗、交出的正文几个字节、哪一顶帽真的绑住了它。
 *  旧形两桩缺陷：① 只有一颗 `truncated`，说不出是哪一层、少几颗（#101 那一族第二颗）；
 *  ② 超字节帽时只切到 200 键——200 颗长值仍能越过 32KB＝描述里那顶字节帽是假的（这里补折半，与 `capLists256` 同招）。
 *  `capHit`：'keys'＝键数帽先绑住；'bytes'＝切到键帽仍超字节、折半才装得下（＝那颗帽本来会漏的那一格）。 */
function capBindingTable(bindings: Record<string, unknown>): {
  kept: Record<string, unknown>; totalKeys: number; includedKeys: number; bytes: number; capHit: 'bytes' | 'keys' | null;
} {
  const byteLen = (o: unknown): number => jsonUtf8Bytes(o);
  const keys = Object.keys(bindings);
  const slice = (n: number): Record<string, unknown> =>
    n >= keys.length ? bindings : Object.fromEntries(keys.slice(0, n).map((k) => [k, bindings[k]]));
  let take = keys.length;
  let capHit: 'bytes' | 'keys' | null = null;
  if (byteLen(slice(take)) > BINDING_TABLE_BYTES_CAP) {
    if (take > BINDING_TABLE_KEY_CAP) { take = BINDING_TABLE_KEY_CAP; capHit = 'keys'; }
    while (take > 1 && byteLen(slice(take)) > BINDING_TABLE_BYTES_CAP) {
      take = Math.max(1, Math.ceil(take / 2));
      capHit = 'bytes';
    }
  }
  const kept = slice(take);
  return { kept, totalKeys: keys.length, includedKeys: Object.keys(kept).length, bytes: byteLen(kept), capHit };
}


/** 日档读数的**唯一主人**（sys.readAudit / sys.describeTool / sys.selfCheck 三处共用一份口径）。
 *  ⚠ 文件名与 apiAudit.flushAudit 落盘那颗串逐字一致（`trace-YYYY-MM-DD.jsonl`，带连字符）——
 *    自检抓到的真 bug：读侧曾用无连字符 YYYYMMDD ⇒ 永远 exists:false。
 *  ⚠ 归一⛔ 只写在描述里：这颗是**对外实参**（系统边界），agent 照上一版 schema 交 `20261017`
 *    就会读成"查无此档"，而那句读数看起来完全像"今天没人调用过"——把调用方的笔误
 *    伪装成事实是最贵的一种错（同族：browserHost 返回空结果冒充"宿主没有"）。 */
/** 整档读（⛔ 任何帽）：给"当日统计"这类内部读者用——agent 那颗 200 行帽是**送进上下文**的闸门，
 *  ⛔ 顺手把统计也裁了（旧版就是：`byVerdict` 只数了最后 200 行，而同一个回包里 `total` 是全量，
 *  两颗数永远对不上还⛔ 说为什么——R184 那颗证人逼出来的）。日档自身有帽（超 500 裁到 400），所以整档≤501 行。 */
async function readAuditFile(ctx: vscode.ExtensionContext, date: string): Promise<{ exists: boolean; date: string; all: any[] }> {
  const uri = vscode.Uri.joinPath(projectRoot(ctx), '.vv', 'audit', `trace-${date}.jsonl`);
  let raw: string;
  try { raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)); }
  catch { return { exists: false, date, all: [] }; }
  return { exists: true, date, all: raw.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } }) };
}
async function readAuditDay(ctx: vscode.ExtensionContext, rawDate: unknown, rawLimit: unknown) {
  const input = String(rawDate ?? auditDay());
  const date = /^\d{8}$/.test(input) ? `${input.slice(0, 4)}-${input.slice(4, 6)}-${input.slice(6, 8)}` : input;
  // 深度战役修（2026-10-19）：date 白名单——这颗直拼 `trace-<date>.jsonl` 文件名，自由文本＝可拿
  //  exists:true/false 探读工程树内任意 .jsonl 的在场性（读面越出"日档"本职），`?`/`*` 等非法字符还裸抛
  //  EPERM 溜进 HANDLER_ERROR。两形（带连字符 / 8 位数）之外当场 BAD_ARGS。
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] date 实参不合日档形状：${input.slice(0, 40)}`, '',
      '只收 YYYY-MM-DD 或 8 位纯数字（审计一日一档）；列有哪些日档＝sys.selfCheck 的 audit 段');
  }
  // 2026-11-07 行为差扫查：对齐桌面 `as_u64()` 的收编域——**非负整数**才当行数（0 夹到 1，超帽夹到
  //  AUDIT_CAP）；负数/小数⇒缺省 50（桌面 as_u64 对它们交 None⇒unwrap_or 缺省）。旧形 clamp 把 -5 夹成
  //  1 行、2.5 切成 2 行＝同一枪两壳两种行数（非数字串两壳都在闸②类型尺拒，到不了这里）。
  const nLimit = Number(rawLimit ?? AUDIT_LIMIT_DEFAULT);
  const limit = Number.isInteger(nLimit) && nLimit >= 0 ? Math.min(Math.max(nLimit, 1), AUDIT_CAP) : AUDIT_LIMIT_DEFAULT;
  // RT-08⑤：上桌前先过完整性判（apiAudit.readAuditDayVerified——**先迁移封档再读**＋
  //  verified/legacy/bad 三分＋倒填日期整档 bad；bad 行⛔ 进 lines〔账本⛔ 照单念伪件〕，
  //  integrity 整颗进回包——⇔ 桌面 mcpserver::read_audit 同形同键；selfCheck 统计面照桌面
  //  同形不验〔在案〕）。
  const f = await readAuditDayVerified(ctx, date);
  // 2026-11-08 深测续扫：合并**还在缓冲**的行（落盘有 30 行/5s 窗——旧形只读档＝agent 刚打完一枪
  // 读账看不到自己那枪＝「调用没留账」的假信号；describeTool 的 recent 同病）。**只读合并**（⛔ 催落盘
  // ——read 工具带写副作用，幂等只读的契约会破）；缓冲行比档行新 ⇒ 追加尾部，total/lines 同口径。
  // 只并**今日**：缓冲的去处就是今日档（apiAudit 写端同一颗 auditDay()）；换日查询⛔ 混入。
  // RT-08⑤ 口径：缓冲行**还没进链**（mac 在 doFlush 整写时才挂）——⛔ 验签面误伤（未落盘≠伪造）；
  // integrity 是**档**的读数（缓冲行不属档——verified/legacy/bad 与 merged.total 差的就是这批缓冲行）。
  // §四十：只并**本根**的缓冲（⛔ 全根并账——别根的未落行串进本根「最近」＝读面合并射程缺口的正主）。
  const merged = date === auditDay()
    ? [...f.served, ...pendingAuditLines(projectRoot(ctx).fsPath).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } })]
    : f.served;
  // R198·`file` 上回包＝两壳同名那颗交回**同一种形状**（桌面壳旧版是 `{lines,file}`、契约写 `{exists,date,total,lines}`，
  //  而外部 MCP client 吃的可是同一份 mcp-server.cjs＝"同名两义"的 API 版）。`total`＝整档行数：⛔ 把尾 N 行读成"这一天只有 N 笔"。
  return { exists: f.exists, date, total: f.rawTotal + (merged.length - f.served.length), lines: merged.slice(-limit), file: `.vv/audit/trace-${date}.jsonl`, integrity: f.integrity };
}

/** 端点词表——**工具能挂的那几条线**（与 `toolRegistry.ToolSurface` 同一份四值）。
 *  ⚠ 这颗⛔ 等于 `shared/apiOverlay.ts::SURFACE_NAMES`（五颗，含 #140 加的 `doc`）：`doc` 那条文档通道⛔ 代表
 *  任何一颗工具，拿它问"这颗能打吗"＝问错对象 ⇒ 按"线名不在册"回落并记 `surfaceFallback`。
 *  桌面镜像＝`src-tauri/src/gates.rs::TOOL_SURFACE_NAMES`（同四颗），由 `tauriMirror` ①-m 钉两边字面串相等。 */
const SURFACES: readonly string[] = ['ui', 'rpc', 'mcp', 'cli'];

/** 预演问的是**哪条线**：诊断工具本身⛔ 挂在所有端点上（不然 agent 从 mcp 进来连"我能不能调用"都问不了），
 *  所以"这一枪打得响吗"必须由实参说出问的端点/身份，缺省＝调用方自己那条。
 *  ⚠ 这⛔ 是绕闸通道：只回一份判断，⛔ 调 handler⛔ 改任何状态——真打那枪照旧过四道闸。
 *  词表外的 `surface` 值⛔ 静默采纳（那会把"写错了"读成"那条线不通"），回落到调用方自己那条并如实记一笔。 */
function targetCaller(a: Record<string, unknown>, caller: ToolCaller): { probe: ToolCaller; askedSurface: string; surfaceFallback: boolean } {
  const askedSurface = typeof a.surface === 'string' ? a.surface : caller.surface;
  const known = SURFACES.includes(askedSurface);
  const subject = typeof a.subject === 'string' && a.subject ? a.subject : caller.subject;
  return {
    probe: { surface: (known ? askedSurface : caller.surface) as ToolSurface, subject, interactive: caller.interactive },
    askedSurface, surfaceFallback: !known,
  };
}

/** 闸前预演（D1/D2 共用）：照 executeTool 的硬序把①登记 ②surfaces ③grants ②必填 ④审批**判一遍**，
 *  ⛔ 调 handler ⇒ 零副作用。agent 的"我这一枪会不会被拦"必须有便宜答案，⛔ 靠真打一枪看现象。 */
async function probeTool(id: string, probeArgs: Record<string, unknown>, caller: ToolCaller, ctx: vscode.ExtensionContext) {
  const c = loadApiContract();
  const def = getTool(id);
  const ct = c.tools[id];
  // R200／#146：判断与句子都住 `shared/apiProbe.ts` 一份主人（桌面桥那颗同名出口吃**同一张**成对夹具
  // `shared/apiProbeFixtures.json`）——两壳对同一个输入交出两种"为什么被拦"＝预演⛔ 能当证据。
  // 这里只交**本壳的事实**（有没有实现体／必填表／schema properties——#135 判类型吃它）与闸③的结论
  //（判法主人＝`shared/apiGrants::grantAllows`，折结果＝本这一枪在 `executeTool` 头上现读的那份——R240／#116
  //  余下半：预演与执行同读一份档，⛔ 出现"预演说能打、真打被拦"两副脸，也⛔ 有"改了档要重启才认"那一档）；⛔ 在这里重算端点闸。
  const result = gateProbe(c.surfacesGlobal, {
    id,
    caller,
    shell: {
      registered: !!def,
      required: (def?.schema.required as string[] | undefined) ?? [],
      properties: (def?.schema.properties as Record<string, { type?: string | string[] }> | undefined) ?? {},
    },
    contractTool: ct ? { surfaces: ct.surfaces, requiresApproval: ct.requiresApproval } : null,
    granted: grantAllows(grantsSnapshot(), caller.subject, id),
    args: probeArgs,
  });
  // Workspace Trust（2026-11-08 深测续扫 hunt）：预演与执行同一张脸——受限模式下执行闸（toolRegistry
  // 那颗）拦写面/执行面，预演却照报 ready＝「预演说能打、真打被拦」（R240 族最怕的分叉）。⇔ 执行闸
  // 同一颗规则（perm 税目＋user.runTool 显式）；桌面无 Workspace Trust⇒本臂只挂扩展壳（在册，⛔ 进 shared 主人）。
  if (!vscode.workspace.isTrusted
    && (ct?.perm === 'file-write' || ct?.perm === 'config-write' || id === 'sys.exec' || id === 'sys.reloadHost' || id === 'sys.runTests' || id === 'host.agentRun' || id === 'user.runTool')) {
    return { ...result, blockers: ['当前工作区未受信任（受限模式）：写操作与执行已禁用——信任此工作区后重试', ...result.blockers], verdict: 'blocked' as const };
  }
  // 「声称可用」普查（2026-11-08）运行期臂②③——与执行闸同源（⛔ 抄判据副本，直接调同一颗算子）：
  // ② allowShell：sys.exec 在开关关时被执行闸 ALLOW_CLOSED（R252）——同一颗配置现读，预演⛔ 报 ready。
  if (id === 'sys.exec' && vscode.workspace.getConfiguration('verilogViz').get<boolean>('agent.allowShell') !== true) {
    return { ...result, blockers: ['T3 开关 verilogViz.agent.allowShell 没开（默认关＝逃生舱锁着，这是有意）——开了这枪才走', ...result.blockers], verdict: 'blocked' as const };
  }
  // ③ 条件审批（工程外三档）：写族七颗静表 requiresApproval=false 看不见「目标在工程外要弹审批」——
  //    带实参用同一对**纯**算子现算（argUriScopeOf 折分域＋outsidePermNow 档位，都零副作用；⚠ ⛔ 调
  //    approvalWhen 钩子本体——fs.delete 那支会读盘/抛 NOT_FOUND，预演就破了「⛔ 调 handler」的零副作用戒）。
  //    判据名册＝钩子在场（approvalWhen 全家即工程外族）；路径字段集＝uri/src/destDir/dir（九颗的全集）。
  //    下落镜像执行面：灾难档⛔full＝BAD_ARGS（blocked）；outside+ask＝agent 面 needsApproval 翻真、
  //    ui 面 BAD_ARGS 兜底拒（blocked）；auto/full＝不问（静表原样即真）。
  if (def?.approvalWhen) {
    const root = projectRoot(ctx);
    const tier = outsidePermNow(root.fsPath);
    for (const field of ['uri', 'src', 'destDir', 'dir']) {
      const v = probeArgs[field];
      if (typeof v !== 'string' || !v.trim()) continue;
      let s: ScopedUri;
      try { s = argUriScopeOf(v, root); } catch { continue; }   // 怪形归类型闸（②必填/④类型已在报）
      if (!s.outside) continue;
      if (s.disaster && tier !== 'full') {
        return { ...result, blockers: [`${field} 指着灾难级目标 ${s.disaster}（${s.rel}）——逃生舱不开到这里`, ...result.blockers], verdict: 'blocked' as const };
      }
      if (tier === 'ask') {
        if (caller.surface === 'ui') {
          return { ...result, blockers: [`${field} 在工程外（${s.rel}）且缺省询问档（verilogViz.mcp.allowOutsideProject＝ask）：UI 直调这一枪会吃 BAD_ARGS（审批弹窗只服务 agent 面）`, ...result.blockers], verdict: 'blocked' as const };
        }
        return { ...result, needsApproval: true };
      }
    }
  }
  return result;
}

/** 上账入口（activate 调一次；幂等）。 */
/** activate 期注入（extension.ts）：编译面板执行体（ensurePanel 闭包住在 activate 域，工具本体住这里给元数据闸扫到）。 */
let compileRunner: ((ctx: vscode.ExtensionContext, uri?: vscode.Uri) => Promise<void>) | null = null;
export function setCompileRunner(fn: (ctx: vscode.ExtensionContext, uri?: vscode.Uri) => Promise<void>): void {
  compileRunner = fn;
  installCompileSandboxCanvasMode();   // activate 在 registerRpcTools 之后注入；此时原写手已在册
}

/** R502 A1：sim.* 六颗的同芯校验＋投递＋回执等待（⇔ 桌面 mcpserver.rs::sim_push_tool——
 *  canvas 枚举＋ms 1..2000 两句 BAD_ARGS 同文）。次序是正确性本体：先 `waitForCanvasAck`
 *  开桌（push **之前**——回执比注册先到＝永远等不到）→ pushToAllCanvases 广播 canvasCmd →
 *  等回执：ok:true 回 `{ok:true, payload}`；ok:false＝UNSUPPORTED（画布诚实拒，reason 透传，
 *  ⛔ 编一颗"不支持"了事）；没活画布＝NOT_FOUND；到帽没人回＝TOOL_TIMEOUT（⛔ 永久挂骗调用方）。 */
async function simPushTool(tool: string, cmd: string, a: Record<string, unknown>): Promise<{ ok: boolean; payload: Record<string, unknown> }> {
  // ① canvas 点名枚举（reset 缺省＝只投沙盒；其余五颗缺省＝两画布广播；类型闸只判 string——枚举在这里收口）。
  if (a.canvas !== undefined && a.canvas !== 'compile' && a.canvas !== 'sandbox') {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${tool} 只认 compile/sandbox：${JSON.stringify(a.canvas)}`,
      '', 'canvas 要么不给（两画布广播——谁开着自己执行），要么 compile/sandbox 二选一');
  }
  const effective = { ...a };
  if (tool === 'sim.reset' && !Object.prototype.hasOwnProperty.call(a, 'canvas')) effective.canvas = 'sandbox';
  // ② sim.speed 的 ms 范围（必填/类型由通用闸把门——这里只收范围，与桌面同芯）。
  if (tool === 'sim.speed') {
    const ms = a.ms;
    const ok = typeof ms === 'number' && Number.isInteger(ms) && ms >= 1 && ms <= 2000;
    if (!ok) {
      throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${tool} 只收 1..2000 的数字（毫秒，含端点）：${ms === undefined ? 'null' : JSON.stringify(ms)}`,
        '', '节拍毫秒 1..2000（整数，含端点）');
    }
  }
  // ③ 投递＋等回执（id＝这次配对的号——回执配不上时 agent 还能凭它对账）。
  const id = newTraceId();
  // 创建点先接一手＝「创建到 await 之间」那扇窗（push 慢过帽）里拒了也有人接——unhandledRace
  // 普查点名的那一族；透传 ⛔ 吞（真下落仍走下面 try/catch 的 TOOL_TIMEOUT，调用方拿得到）。
  const ackP = waitForCanvasAck(id).catch((e: unknown): CanvasAckBody => { throw e; });
  // X24：真广播（桌面 app.emit 同形）——全部注册画布各投一份，宿主零过滤（panel 侧 CanvasApp
  // 只吃 args.canvas==='sandbox'，doc 侧 SandboxCanvas 只吃 'compile'——前端自滤两壳同形）。
  // 回执单发即销账＝双画布双回执**先到者赢**（桌面同）；R632 起 payload.canvas 具名执行画布
  // （执行侧 canvasPushReply 盖章），调用方凭它分得清抢回的是哪家的步——不再盲吃来源。
  // 没活画布＝false→NOT_FOUND（ack.catch 已防僵尸等待者）。
  const pushed = await pushToAllCanvases({ vvh: 'push', op: 'canvasCmd', cmd, id, args: effective });
  if (!pushed) {
    ackP.catch(() => undefined);   // 这枪走 NOT_FOUND；等待者留给帽自清（⛔ 未处理拒绝噪声）
    throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] ${tool}：没有活画布可推（先开编译画布或 .djs 文档）`,
      '', 'compile.compileAndShow 开编译画布，或打开一颗 .djs 文档');
  }
  let ack: CanvasAckBody;
  try {
    ack = await ackP;
  } catch {
    throw new ToolError('TOOL_TIMEOUT', `[API_TOOL_TIMEOUT] ${tool} 发出后 ${ACK_TIMEOUT_MS}ms 内没等到画布回执（画布没开/不在点名那类？）`,
      '', '先确认画布开着（compile.compileAndShow 或打开 .djs 文档）；canvas 点名的类要与在屏画布一致');
  }
  if (ack.ok) return { ok: true, payload: ack.payload };
  // 画布诚实拒（能力矩阵缺的那格）：reason 透传，⛔ 编一颗"不支持"了事。
  const reason = typeof ack.payload.reason === 'string' && ack.payload.reason ? ack.payload.reason : '画布没说原因';
  const message = typeof ack.payload.message === 'string' && ack.payload.message ? ack.payload.message : reason;
  if (reason === 'sandbox-doc-mismatch') {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${tool}：${message}`,
      '', 'path 必须等于当前打开的沙盒 .djs；先 host.openDoc 打开目标文档再观察');
  }
  if (reason === 'sandbox-observation-failed') {
    throw new ToolError('HANDLER_ERROR', `[API_HANDLER_ERROR] ${tool}：${message}`,
      '', '检查输入引脚名与 0/1 取值；仿真未就绪时先打开并编译/装载沙盒电路');
  }
  throw new ToolError('UNSUPPORTED', `[API_UNSUPPORTED] ${tool} 画布拒了这一发：${reason}`,
    '', '能力矩阵：reset 沙盒画布独有；snapshot/setInputs/readWave 沙盒独有——canvas 点对家即诚实拒');
}

const COMPILE_COPY_SCHEMA_DESCRIPTION =
  'MCP mode: omit files to copy the current compile canvas main graph and all subparts; explicit files (including []) writes the caller-supplied batch.';

/** 只给 agent 的发布视图补用法说明；registry 原 schema 保持不变（API_REFERENCE 由它生成，⛔ 手改第二份）。 */
function publishedToolSchema(id: string, schema: ToolSchema) {
  const rendered = tSchema(schema);
  return id === 'host.copyToSandbox' ? { ...rendered, description: COMPILE_COPY_SCHEMA_DESCRIPTION } : rendered;
}

/** MCP 无 files 模式：编译画布收集主图/子部件并经既有 host.copyToSandbox RPC 落盘，回执才交真实路径。 */
async function copyCurrentCompileCanvasToSandbox(): Promise<string[]> {
  const id = newTraceId();
  const ackP = waitForCanvasAck(id);
  void ackP.catch(() => undefined);   // push 慢过帽时也有人接；真下落仍由下面 try/catch 折成 TOOL_TIMEOUT
  const pushed = await pushToAllCanvases({
    vvh: 'push', op: 'canvasCmd', cmd: 'copyToSandbox', id, args: { canvas: 'compile' },
  });
  if (!pushed) {
    throw new ToolError('NOT_FOUND', '[API_NOT_FOUND] host.copyToSandbox：没有活画布可推（先编译并查看电路）',
      '', 'compile.compileAndShow 开编译画布；编译出图后再调用 host.copyToSandbox');
  }
  let ack: CanvasAckBody;
  try {
    ack = await ackP;
  } catch {
    throw new ToolError('TOOL_TIMEOUT', `[API_TOOL_TIMEOUT] host.copyToSandbox 发出后 ${ACK_TIMEOUT_MS}ms 内没等到画布回执（编译画布没开？）`,
      '', '先确认编译画布开着；超时可能发生在落盘过程中，核对沙盒目录后再决定是否重试');
  }
  if (!ack.ok) {
    const reason = typeof ack.payload.reason === 'string' && ack.payload.reason ? ack.payload.reason : '画布没说原因';
    const message = typeof ack.payload.message === 'string' && ack.payload.message ? ack.payload.message : reason;
    if (reason === 'no-compiled-circuit') {
      throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] host.copyToSandbox：${message}`,
        '', '先 compile.compileAndShow 编译出图，再调用 host.copyToSandbox');
    }
    if (reason === 'copy-failed') {
      throw new ToolError('HANDLER_ERROR', `[API_HANDLER_ERROR] host.copyToSandbox：${message}`,
        '', '检查工作区可写性；若错误已列出部分落盘路径，先核对沙盒目录再重试');
    }
    throw new ToolError('UNSUPPORTED', `[API_UNSUPPORTED] host.copyToSandbox 画布拒了这一发：${message}`,
      '', '这颗无 files 模式只接受当前编译画布；显式 files 仍走调用方供批');
  }
  const written: string[] = [];
  const raw = ack.payload.written;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ToolError('HANDLER_ERROR', '[API_HANDLER_ERROR] host.copyToSandbox 画布回执缺少非空 written:string[]（未把投递当落盘）',
      '', '核对沙盒目录；这是画布回执形状错误，不要盲目重试');
  }
  for (const p of raw) {
    if (typeof p !== 'string' || p.length === 0) {
      throw new ToolError('HANDLER_ERROR', '[API_HANDLER_ERROR] host.copyToSandbox 画布回执缺少非空 written:string[]（未把投递当落盘）',
        '', '核对沙盒目录；这是画布回执形状错误，不要盲目重试');
    }
    written.push(p);
  }
  return written;
}

let compileSandboxCanvasModeInstalled = false;

/** 一颗 host.copyToSandbox、一个 handler：MCP 缺 files 才走画布；RPC 与显式 files 原样委托既有写手。 */
function installCompileSandboxCanvasMode(): void {
  if (compileSandboxCanvasModeInstalled) return;
  // registerRpcTools 幂等；setCompileRunner 在 activate 的 RPC 注册之后调用，原写手此时已在册。
  registerRpcTools();
  const def = getTool('host.copyToSandbox');
  if (!def) throw new ToolError('HANDLER_ERROR', '[API_HANDLER_ERROR] host.copyToSandbox 未注册，无法安装编译画布模式',
    '', 'activate 注册顺序异常；确认 registerRpcTools 已执行后重试');
  const directWriter = def.handler;
  def.handler = async (ctx, args, caller) => {
    if (caller.surface === 'mcp' && args.files === undefined) return copyCurrentCompileCanvasToSandbox();
    return directWriter(ctx, args, caller);
  };
  compileSandboxCanvasModeInstalled = true;
}

export function registerDomainTools(): void {
  if (registered) return;
  registered = true;

  /* ============ bindings 族：绑定链（读=链合并，写=目录层表） ============ */

  registerTool({
    id: 'bindings.get', title: '读绑定', description: '给 doc（根相对 .djs/.v 路径）＝该文档的链合并生效绑定（近层覆盖远层、值折回根相对）；不给 doc＝项目根表原文。幂等只读。',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对文档路径（可省）' } } },
    handler: async (ctx, a) => ({ bindings: await getAllBindings(ctx, a.doc ? String(a.doc) : undefined) }),
  });

  registerTool({
    id: 'bindings.set', title: '写绑定', description: '直写某目录层 `.verilogviz.json` 的一条绑定（part=null＝删该键）；值按层目录相对化落盘。手编内容珍贵的语义与 UI 同源。',
    schema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: '目录层（根相对；缺省=项目根表）' },
        celltype: { type: 'string', description: '实例/键名' },
        // part 的 null＝删键是合法语义（拆表），但声明只写 string——深度战役二波类型闸当场揪出声明不实，
        // 归位数组形（与 dispatch 域 line: ['number','null'] 同款先例）：闸读声明，声明就得把真语义说全。
        part: { type: ['string', 'null'], description: '部件文件（根相对或相对该目录；null/空＝删）' },
      },
      required: ['celltype'],
    },
    handler: async (ctx, a) => {
      // 2026-11-08 bindings 族根闸（⇔ 桌面 bindings_set_at：api_rel＋refuse_excluded_dirs——「这颗没有
      // 工程外面，三档⛔ 消费」）。旧形 dir='../..' 直写根外 .verilogviz.json＝写面漏界；dir 踩排除集＝
      // 往扫描盲区造配置档（幽灵表）。读面六颗同批（本文件「bindings 族根闸」区注）。
      const dir = a.dir ? relOrBadArgs(String(a.dir)) : '';
      if (dir) refuseExcludedDirsRel(dir, 'bindings.set', '写');
      // ⇔ 桌面 1c05b03 小修③同码同句：空串/全空白 celltype＝BAD_ARGS（设值/删键两路同拒——收空键＝往表里
      // 塞惰性垃圾键「""」，永不命中解析只污表；契约「null/空＝删」说的是 **part**，⛔ 张冠到 celltype）。
      const celltype = String(a.celltype ?? '');
      if (!celltype.trim()) {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] bindings.set 没动：celltype 空串/全空白——绑定键是那颗件的名字（要删一颗＝celltype 给名、part 缺席/空，⛔ 拿空键塞垃圾）', '', 'celltype 给实例/键名；要删一颗＝celltype 给名＋part 不给（或给空串）');
      }
      // H3（账本卷七十九）：celltype 允 0/1 颗 `::`（裸名／host::inst——前缀键是在册合法用法）；
      // ≥2 颗＝键面分不清宿主/实例（读侧 splitBindingKey 只剥最后一颗 ⇒ 宿主段解析永错）＝BAD_ARGS
      // 点名。⇔ 桌面 protocol.rs bindings_set_at 同批同句。
      if ((celltype.match(/::/g) ?? []).length > 1) {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] bindings.set 没动：celltype 含多于一颗 `::`——键面只认 裸名 或 host::inst 两种（读侧只剥最后一颗，宿主段解析永错）', '', 'celltype 只认 裸名 或 host::inst 两种键面');
      }
      await setBindingInDir(ctx, dir, celltype, a.part ? String(a.part) : null);
      broadcastBindingsChanged();
      return { ok: true, dir: dir || '/', file: META_FILE };
    },
  });

  registerTool({
    id: 'bindings.audit', title: '审计绑定完整性', description: '枚举文档子部件实例中「表里没录、正靠同名兜底」的条目（盘上内容模拟画布解析链，BFS 带预算）。幂等只读。',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对文档路径' } }, required: ['doc'] },
    handler: async (ctx, a) => {
      // R196（#101）：预算耗尽旧版静默丢——truncated 上回包，"没扫完"要说得出数（unexpanded＝还剩几颗宿主没展开）
      // 2026-11-08 bindings 族根闸：doc 焊死工程内（⇔ 桌面 api_rel）——旧形 doc='../..' 读根外文档与根外表＝读面漏界
      const r = await collectInstanceHitsFull(ctx, relOrBadArgs(String(a.doc)));
      return { hits: r.hits, truncated: r.truncated, unexpanded: r.unexpanded };
    },
  });

  registerTool({
    id: 'bindings.complete', title: '写全绑定', description: 'audit+一键写全：把自动命中且未录入的实例按「顶层同源=裸键/深层=前缀」策略落文档目录表；已录入⛔ 覆写。',
    schema: { type: 'object', properties: { doc: { type: 'string' } }, required: ['doc'] },
    handler: async (ctx, a) => {
      const doc = relOrBadArgs(String(a.doc));   // 2026-11-08 bindings 族根闸：⇔ 桌面 api_rel（旧形读/写根外）
      const hits = await collectInstanceHits(ctx, doc);
      const written = await completeFromHits(ctx, doc, hits);
      broadcastBindingsChanged();
      return { written, hits: hits.length };
    },
  });

  registerTool({
    id: 'bindings.materialize', title: '固化自动绑定', description: '把「未录入且能自动同名命中」的解析写进文档目录表（.djs=同目录/根同名打分，.v=依赖闭包）；已记录⛔ 动。返回固化条目。',
    schema: { type: 'object', properties: { doc: { type: 'string' } }, required: ['doc'] },
    handler: async (ctx, a) => {
      const root = projectRoot(ctx);
      const docRel = relOrBadArgs(String(a.doc));   // 2026-11-08 bindings 族根闸：⇔ 桌面 api_rel（旧形读/写根外）
      const uri = vscode.Uri.joinPath(root, ...docRel.split('/'));
      const done: string[] = [];
      if (/\.djs$/i.test(docRel)) {
        const content = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
        const cts = [...new Set(((JSON.parse(content)?.cells || []) as Array<{ type?: string; celltype?: string }>)
          .filter((c) => c?.type === 'Subcircuit' && c.celltype).map((c) => String(c.celltype)))];
        const names = new Set((await new ProjectStore(vscodeFs(root), '@root').listSandboxTree()).files.map((f) => f.name));
        const dir = docRel.includes('/') ? docRel.slice(0, docRel.lastIndexOf('/')) : '';
        done.push(...await materializeBindings(ctx, docRel, cts, async (n) =>
          names.has(`${dir}/${n}.djs`) ? `${dir}/${n}.djs` : names.has(`${n}.djs`) ? `${n}.djs` : null));
      } else {
        const job = await closureOf(ctx, uri);
        const inst = new Set<string>();
        for (const f of job.files) {
          const { parseVerilogInstances } = await import('./verilogParseLite');
          for (const i of parseVerilogInstances(f.content)) if (i !== job.topModule) inst.add(i);
        }
        // 「谁定义了这个模块」问一颗主人 `scanDefs`（全工作区真扫描，与「写全配置」链同源）。
        // 修前这里拿闭包 job.files 建"裸名→文件"表：闭包只含**已录入绑定**的文件，而本工具服务的
        // 正是**未录入**实例 ⇒ 按构造永远命不中（一键落表对 .v 工程恒交回 0 颗＝"点了没反应"）。
        const defs = await scanDefs();
        done.push(...await materializeBindings(ctx, docRel, [...inst], async (n) => {
          const def = defs.get(n);
          if (!def) return null;
          const hit = pathRel(projectRoot(ctx), def);
          return hit === docRel ? null : hit;                              // ⛔ 把自己录成部件
        }));
      }
      if (done.length) broadcastBindingsChanged();
      return { done };
    },
  });

  /* ============ R160 批次四 四-2：绑定链可解释性双枪（P4 案族——"为什么解析成这个"一枪说透） ============ */

  registerTool({
    id: 'res.readBindingTables', title: '逐层绑定表原文',
    description: 'L3：给 doc（或 dir）＝从根到该目录链上每一层 `.verilogviz.json` 的**原文**（bindings.get 只给合并结果；这里看得见每层 circuits/bindings/协议外键）。单表帽 32KB／200 键：被截那一层如实交 `bindingsTotal`／`bindingsIncluded`／`bindingsBytes`／`capHit`（哪一顶帽真的绑住了它），顶层再给 `truncated` ＋ `droppedKeys`（整条链一共少报几颗）——⛔ 一个布尔冒充"我已经给你全份了"。幂等只读。',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对文档路径' }, dir: { type: 'string', description: '或只给目录（该目录到根的链）' } } },
    handler: async (ctx, a) => {
      // 2026-11-08 bindings 族根闸（⇔ 桌面 res_read_binding_tables：api_rel——doc/dir 焊死工程内；
      // dir 显式空串⇒'_'＝根表，⇔ 桌面同支取能过闸的拼法）。旧形 dir='../..' 逐层读根外 .verilogviz.json
      // ＝读面漏界（链上每层原文照回）。
      const doc = a.doc ? relOrBadArgs(String(a.doc)) : (a.dir !== undefined && String(a.dir) !== '' ? `${relOrBadArgs(String(a.dir))}/_` : '_');
      refuseLinkRead(projectRoot(ctx), doc, 'res.readBindingTables');   // X22：doc 定形即查——dirChain 每层 readMetaAt 都是 doc 的前缀，一次覆盖全链
      const chain = [...dirChain(doc)].reverse();                 // 根→文档目录（与合并序同向）
      const layers: Array<Record<string, unknown>> = [];
      let truncated = false;
      let droppedKeys = 0;
      for (const dir of chain) {
        const m = await readMetaAt(ctx, dir);
        if (!m) { layers.push({ dir: dir || '/', path: metaPathOf(dir), exists: false }); continue; }
        const cut = capBindingTable(m.bindings);
        if (cut.includedKeys < cut.totalKeys) { truncated = true; droppedKeys += cut.totalKeys - cut.includedKeys; }
        layers.push({
          dir: dir || '/', path: metaPathOf(dir), exists: true, circuits: m.circuits, bindings: cut.kept,
          bindingsTotal: cut.totalKeys, bindingsIncluded: cut.includedKeys, bindingsBytes: cut.bytes, capHit: cut.capHit,
          extraKeys: m._extra ? Object.keys(m._extra) : [],
        });
      }
      return { chain: layers, truncated, droppedKeys };
    },
  });

  registerTool({
    id: 'bindings.explain', title: '单实例解析轨迹',
    description: 'L4 主枪：这颗实例**为什么**解析成这个文件（或为什么没解析成）。逐层轨迹＝与闭包同一把尺的镜像：'
      + '前缀键先于裸键、近层压远层、键值都按层折叠（bindingsForFile 的 outKey 算法，⛔ 第二套判据）；'
      + '终点检查（文件在否/含不含该模块/djs 可不可解析/在不在 circuits 名单）；verdict＋hint（下一步打哪颗带什么实参）。幂等只读。',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对宿主文档' }, instance: { type: 'string', description: '实例名/celltype' } }, required: ['doc', 'instance'] },
    handler: async (ctx, a) => {
      const doc = relOrBadArgs(String(a.doc));   // 2026-11-08 bindings 族根闸：⇔ 桌面 api_rel（旧形链上读根外表）
      refuseLinkRead(projectRoot(ctx), doc, 'bindings.explain');   // X22：doc 读面（正文读 :461 同源）
      const inst = String(a.instance);
      const docUri = vscode.Uri.joinPath(projectRoot(ctx), ...doc.split('/'));
      let text = '';
      try { text = new TextDecoder().decode(await vscode.workspace.fs.readFile(docUri)); }
      catch { return { doc, instance: inst, verdict: 'DOC_UNREADABLE', hint: `读不到「${doc}」：路径按根相对给；res.listProject / res.listSandbox 可列真名` }; }
      // ① 实例在场性（解析器眼里；文档本身坏＝跳过此检交给轨迹说话）
      const isDjs = /\.djs$/i.test(doc);
      let declared: string[] = [];
      let declaredOk = true;
      try {
        declared = isDjs
          ? [...new Set((((JSON.parse(text)?.cells || []) as Array<{ type?: string; celltype?: string }>)
              .filter((c) => c?.type === 'Subcircuit' && c.celltype).map((c) => String(c.celltype))))]
          : parseVerilogInstances(text);
      } catch { declaredOk = false; }
      if (declaredOk && declared.length && !declared.includes(inst)) {
        return { doc, instance: inst, verdict: 'NO_SUCH_INSTANCE', instances: declared.slice(0, 50),
          hint: `解析器眼里「${doc}」没有这颗实例；先对名字（res.parseFile 可看解析原样输出）` };
      }
      // ② 逐层轨迹（closureOf 合并查表的镜像：merged[`${doc}::${inst}`] ?? merged[inst]）
      const chain = dirChain(doc);                                 // 近→远
      const mergedKey = `${doc}::${inst}`;
      const tried: Array<{ layer: string; key: string; keyKind: 'prefix' | 'bare'; hit: boolean; foldedKey?: string }> = [];
      let hit: { layer: string; key: string; keyKind: 'prefix' | 'bare'; raw: string; folded: string } | null = null;
      for (const dir of chain) {                                   // 一趟过每层：前缀键按折叠名对账（⛔ 只猜表层写法）
        const m = await readMetaAt(ctx, dir);
        if (!m) { tried.push({ layer: dir || '/', key: mergedKey, keyKind: 'prefix', hit: false }); tried.push({ layer: dir || '/', key: inst, keyKind: 'bare', hit: false }); continue; }
        for (const k of Object.keys(m.bindings)) {
          if (!k.includes('::')) continue;
          const at = k.lastIndexOf('::');
          if (k.slice(at + 2) !== inst) continue;
          const foldedKey = `${resolveLayerValue(dir, normalizePartName(k.slice(0, at)))}${k.slice(at)}`;
          const isHit = foldedKey === mergedKey;
          tried.push({ layer: dir || '/', key: k, keyKind: 'prefix', hit: isHit, ...(foldedKey !== k ? { foldedKey } : {}) });
          if (isHit && !hit) {
            const raw = String(m.bindings[k]);
            hit = { layer: dir || '/', key: k, keyKind: 'prefix', raw, folded: resolveLayerValue(dir, normalizePartName(raw)) };
          }
        }
      }
      if (!hit) for (const dir of chain) {
        const m = await readMetaAt(ctx, dir);
        const has = !!m && m.bindings[inst] !== undefined && String(m.bindings[inst]) !== '';
        tried.push({ layer: dir || '/', key: inst, keyKind: 'bare', hit: has });
        if (has && !hit) {
          const raw = String(m!.bindings[inst]);
          hit = { layer: dir || '/', key: inst, keyKind: 'bare', raw, folded: resolveLayerValue(dir, normalizePartName(raw)) };
        }
      }
      const docDir = doc.includes('/') ? doc.slice(0, doc.lastIndexOf('/')) : '';
      if (!hit) {
        return { doc, instance: inst, verdict: 'BINDING_MISSING', tried,
          hint: `未录入绑定。写一颗：bindings.set { dir:"${docDir}", celltype:"${doc.includes('/') ? inst : `${doc.split('/').pop()}::${inst}`}", part:"<定义文件根相对>" }（R152：⛔ 同名兜底，必须显式）` };
      }
      // ③ 终点检查（与 closureOf 同款分岔）
      const v = hit.folded;
      refuseLinkRead(projectRoot(ctx), v, 'bindings.explain');   // X22：绑定值终点读面（.v/:517 与 .djs/:525 两支同源同闸）
      const base: Record<string, unknown> = { doc, instance: inst, hit, tried };
      if (isVerilogPath(v)) {
        try {
          const t2 = new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(projectRoot(ctx), ...v.split('/'))));
          const mods = parseVerilogModules(t2);
          if (!mods.includes(inst)) return { ...base, verdict: 'BINDING_UNRESOLVED_RECORD', defines: mods.slice(0, 8), hint: `「${v}」里没有模块 ${inst}（它定义的是：${mods.slice(0, 4).join('、') || '无'}）——改绑定值或补模块` };
          return { ...base, verdict: 'resolved', via: 'recorded', file: v };
        } catch { return { ...base, verdict: 'BINDING_UNRESOLVED_RECORD', hint: `记录指向的「${v}」不存在——bindings.set 改值或把文件放回` }; }
      }
      if (/\.(djs|gate)$/i.test(v)) {
        try {
          const parsed = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(projectRoot(ctx), ...v.split('/')))));
          const cells = Array.isArray(parsed?.cells) ? parsed.cells.length : -1;
          const role = (await getCircuitsSet(ctx)).has(v) ? 'circuit' : 'part';
          return { ...base, verdict: 'resolved', via: 'recorded', file: v, cells, role,
            ...(role === 'circuit' ? { warn: '绑到了一份在 circuits 名单里的电路（名单=显式取消部件）——多数时候这不是本意' } : {}) };
        } catch { return { ...base, verdict: 'UNRESOLVED_REF', hint: `部件「${v}」不存在或不是合法电路 json——bindings.set 改值` }; }
      }
      return { ...base, verdict: 'SCHEMA_INVALID', hint: `绑定值「${v}」不支持：只认 .v/.sv/.vh 定义或 .djs/.gate 部件` };
    },
  });

  /* ============ R160 批次四 四-3：解析器输出并呈＋实例层次树（P5/P3——"解析器眼里长什么样"与"树显示的同一份数据"） ============ */

  /** 深度战役（2026-10-19）归位修 → R187 归位到位：那颗主人 `sanitizeRel` 自己就抛带码带因的 `BAD_ARGS`
   *  （三种坏形状各说一句为什么），这里⛔ 再包一层泛话——旧包装把三种原因折成同一句"实参被拒"，
   *  调用方拿到的是"你的路径不对"而⛔ 是"哪一项不对、该改成什么"。包装留着只为一件事：⛔ 让任何漏网的原生错误溜进来。 */
  const relOrBadArgs = (s: string): string => sanitizeRel(s);

  /** X22（zcode-found 20 号档·读面 junction 逃逸整族）：读面链接闸——写面 detectLinkEscape（toolsFs.ts
   *  写族·R456）的读半边，桌面 R21 四枪（mcpserver.rs:2846/3124/3194/3740）的扩展对位。旧形读点全部
   *  裸读：工程内预置 junction `cfg`→`C:\Users\x\.ssh`，`res.readProjectFile {path:"cfg/id_rsa"}` 一发
   *  即得工程外私钥正文——凭据段闸拦不住（链接路径的段名是干净的）。目标＝各读点同一份 joinPath 形，
   *  逐级 realpath 判据与写面同一颗（内存桩宿主 realOf 失败自动放行——真盘才咬）。 */
   const refuseLinkRead = (root: vscode.Uri, rel: string, toolId: string): void => {
     const esc = detectLinkEscape(root.fsPath, vscode.Uri.joinPath(root, ...rel.split('/')).fsPath);
     if (esc.escaped) {
       throw new ToolError('BAD_REQUEST', escapeWhyRead(toolId, esc), '',
         '目标经链接出工程＝⛔ 读；改用工程内真路径，或先把链接从工程里移除');
     }
   };

   /** X23（20 号档·2026-11-21）：整读字节帽的**读面判官**——主人 `SOURCE_READ_CAP_BYTES`
    *  （shared/verilogDomain 与 Rust protocol.rs 同数 2MB）。res.readProjectFile（:1758 同句）早有帽，
    *  但 res.parseFile 与 graph 族十颗读点全裸读：超帽巨物整颗进内存后才见judgment。桌面 N13 同款
    *  判据（mcpserver.rs readProjectFile/parseFile `meta.len() > SOURCE_READ_CAP_BYTES`）⇒ 两壳同口径：
    *  **stat 过帽即拒**（TOO_LARGE 同句式，⛔ 先读后量——那正是要省的内存）。stat 失败吞＝
    *  交各读点原 NOT_FOUND 支（⛔ 抢答）。挂点：refuseLinkRead 之后、readFile 之前（链接闸先咬
    *  ——逃逸比超帽更该拒）。 */
   const assertReadCap = async (root: vscode.Uri, rel: string): Promise<void> => {
     try {
       const st = await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, ...rel.split('/')));
       if (st.size > SOURCE_READ_CAP_BYTES) {
         throw new ToolError('TOO_LARGE',
           `[API_TOO_LARGE] 文件过大（${st.size}B > 2MB）：⛔ 整读`, '',
           '按段/专用工具读：.v/.djs 语义看 res.parseFile（自带 256KB 帽截标），其余 res.listProject 定位后换小目标');
       }
     } catch (e) {
       if (e instanceof ToolError) throw e;   // 帽拒照抛；stat 失败吞＝交原 NOT_FOUND 支
     }
   };

  /** 回包帽 256KB（P9 纪律）：超限就逐个砍最长数组（折半），并标 truncated——列表总数⛔ 静默失真。
   *  R238／#170：那顶帽按标签的单位数（UTF-8 字节）——旧形拿 `JSON.stringify().length` 当字节，
   *  中文正文实际放到 ~768KB 才响，而回包里那颗 `capBytes` 说的还是 262144＝帽是抄本、单位是谎。
   *  旗标**先进包再量**：折半那句量的正是交回的那份形状（旧形量完才补两颗旗标＝交回的比帽大一点）。 */
  const capLists256 = (obj: Record<string, any>, cap = 262144): Record<string, any> => {
    if (jsonUtf8Bytes(obj) <= cap) return obj;
    obj.truncated = true;
    obj.capBytes = cap;
    const getArr = (path: string): any[] | null => {
      let cur: any = obj;
      for (const seg of path.split('.')) { cur = cur?.[seg]; }
      return Array.isArray(cur) ? cur : null;
    };
    for (;;) {
      const keys: string[] = [];
      const walk = (o: any, p: string) => {
        for (const k of Object.keys(o ?? {})) {
          const v = o[k]; const q = p ? `${p}.${k}` : k;
          if (Array.isArray(v) && v.length > 1) keys.push(q);
          else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, q);
        }
      };
      walk(obj, '');
      let best: string | null = null; let bestLen = 0;
      for (const q of keys) { const arr = getArr(q); if (arr && arr.length > bestLen) { bestLen = arr.length; best = q; } }
      if (!best) break;
      const arr = getArr(best)!;
      arr.splice(Math.ceil(arr.length / 2));
      if (jsonUtf8Bytes(obj) <= cap) break;
    }
    return obj;
  };

  registerTool({
    id: 'res.parseFile', title: '解析器原样输出摊开（双栏并呈）',
    description: 'L4（P5）：同一份文件字节喂**两颗解析器**——main 栏＝主仓 shared/verilogParse（模块端口 parseModulePorts、例化端口连接 parseInstantiations，编译校验血统）；'
      + 'lite 栏＝扩展侧 verilogParseLite（树/编译面板血统）。divergence 报两套输出差集、primitivesIgnored 报三张原语跳表的差——'
      + '分岔（dff 族一颗表跳一颗不跳＝r80 案底）**如实并呈**⛔ 掩盖，收敛＝独立战役（裁决 §八.1）。'
      + '.djs 单栏（cells/subcircuits/inputs/outputs＝审计族同词表）。帽 256KB（截数组标 truncated）。幂等只读。',
    schema: { type: 'object', properties: { path: { type: 'string', description: '根相对 .v/.sv/.vh 或 .djs' } }, required: ['path'] },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'res.parseFile');   // X22：读面链接闸（桌面 R21 四枪之一的扩展对位）
      await assertReadCap(root, rel);   // X23：2MB 整读帽（桌面 N13 同款——旧形超帽巨物整颗进内存后才见 judgment）
      let text: string;
      let raw: Uint8Array;
      // R238／#170：`bytes` 报的是**盘上那颗数**（UTF-8 字节），⛔ 拿解码后的 `text.length` 冒充——
      // 中文文件会把规模报小三倍，而 agent 挑文件正是拿这颗数决定"整读还是按段读"。
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); text = new TextDecoder().decode(raw); }
      catch { return { path: rel, verdict: 'NOT_FOUND', hint: `读不到「${rel}」——路径按根相对给；res.listProject / res.listSandbox 可列真名` }; }
      if (/\.djs$/i.test(rel)) {
        let cells: any[] = []; let parseError: string | null = null;
        try {
          const pj = JSON.parse(text);
          cells = Array.isArray(pj?.cells) ? pj.cells : [];
          if (!Array.isArray(pj?.cells)) parseError = '顶层没有 cells 数组';
        } catch (e) { parseError = String((e as Error)?.message || e).slice(0, 160); }
        const names = (t: string) => [...new Set(cells.filter((c: any) => c?.type === t && c.celltype).map((c: any) => String(c.celltype)))];
        const nets = (t: string) => cells.filter((c: any) => c?.type === t).map((c: any) => String(c?.net ?? '?'));
        return capLists256({ path: rel, kind: 'djs', bytes: raw.byteLength, parseError,
          cells: cells.length, subcircuits: names('Subcircuit'), inputs: nets('Input'), outputs: nets('Output') });
      }
      if (!isVerilogPath(rel)) return { path: rel, verdict: 'BAD_EXT', hint: '只收 .v/.sv/.vh（编译域）与 .djs（沙盒域）；其他文本走 res.readProjectFile' };
      const mainMods = mainParse.parseVerilogModules(text);
      const portsMap = mainParse.parseModulePorts(text);
      const insts = mainParse.parseInstantiations(text);
      const mainPVIs = mainParse.parseVerilogInstances(text);   // 主仓自己的 instances 栏（dff 族与 instantiations 分岔的证人）
      const liteMods = parseVerilogModules(text);           // 名字没让渡——toolsDomain 的裸名恒指 lite（文件头 import 为准）
      const liteInsts = parseVerilogInstances(text);
      const liteLines = parseVerilogInstancesWithLines(text);
      const instMods = [...new Set(insts.map((i) => i.moduleName))];
      const MI = mainParse.VERILOG_INSTANCES_PRIMITIVES; const MN = mainParse.VERILOG_INSTANTIATIONS_PRIMITIVES; const LT = VERILOG_LITE_PRIMITIVES;
      const diff = (a: readonly string[], b: readonly string[]) => a.filter((w) => !b.includes(w));
      return capLists256({
        path: rel, kind: 'verilog', bytes: raw.byteLength,
        parsers: {
          main: {
            modules: mainMods.map((name) => ({ name,
              ports: (portsMap.get(name)?.ports ?? []).map((p) => ({ name: p.name, direction: p.direction, width: p.width, isSigned: p.isSigned })),
              // 口径如实：ports 只吃 ANSI 式声明（非 ANSI 的端口在体内——这一格给空数组是 parseModulePorts 现行为，⛔ 工具层修饰）
            })),
            instances: insts.map((i) => ({ name: i.instanceName, module: i.moduleName, line: i.lineNumber,
              connections: i.ports.map((p) => ({ port: p.portName, expr: p.connectedExpr })) })),
          },
          lite: { modules: liteMods, instances: liteInsts, instancesWithLines: liteLines },
        },
        divergence: {
          modules: { onlyMain: mainMods.filter((m) => !liteMods.includes(m)), onlyLite: liteMods.filter((m) => !mainMods.includes(m)) },
          instances: { onlyMain: instMods.filter((m) => !liteInsts.includes(m)), onlyLite: liteInsts.filter((m) => !instMods.includes(m)) },
          // 主栏 own 两面（parseVerilogInstances 跳 dff 族、parseInstantiations 不跳＝r80 案底的本体）——⛔ 只看跨栏差会漏它
          mainSelfDiff: instMods.filter((m) => !mainPVIs.includes(m)),
        },
        primitivesIgnored: {
          onlyInstancesTable: diff(MI, MN), onlyInstantiationsTable: diff(MN, MI),
          liteVsMainInstances: { onlyLite: diff(LT, MI), onlyMain: diff(MI, LT) },
          note: '三张跳表的差集＝"同一颗词被一颗表当原语跳掉、被另一颗表放过"的分岔名单（P5 案底；dff 族在册）',
        },
      });
    },
  });

  /* ============ 2026-11-04 §2.3 第一梯队 15/15：graph.read（设计稿 §3.0 的地基颗） ============ */
  registerTool({
    id: 'graph.read', title: '读电路图（结构化网表）',
    description: '把一颗 .djs 沙盒电路读成结构化图：cells（含推导端口）/nets（并查集分组＋drivers）/subcircuits（层次索引）/unknownPorts（词表外如实报，⛔ 猜）。'
      + 'expand＝none/shallow(缺省)/full（full 把嵌图内层以前缀 id 内联进平图＋实例端口搭桥）；include 收窄 sections（cells/nets/ports）。'
      + '帽：cells≤20000/links≤40000 超帽 TOO_LARGE 带实测数（⛔ 截断冒充全图）；回包 64KB 二分截＋truncated/total/note。'
      + '内核＝shared/graphModel.ts（与桌面 Rust 镜像同一份语义；黄金样例对拍在 tests/golden/graph-read/）。幂等只读。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        expand: { type: 'string', enum: ['none', 'shallow', 'full'], description: "缺省 shallow：Subcircuit 由嵌图推端口但⛔ 内联；none＝不透明（进 unknownPorts）；full＝递归内联" },
        include: { type: 'array', items: { type: 'string', enum: ['cells', 'nets', 'ports'] }, description: '收窄回包段（缺省全交）；ports 管 cells 里的端口表' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.read 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.read');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽（折图内核前的内存闸——桌面 graph 族**无帽**，两壳分叉注册销账残余）
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return graphReadReply(rel, raw.byteLength, new TextDecoder().decode(raw), { expand: a.expand, include: a.include, sha256: createHash('sha256').update(raw).digest('hex') });
      } catch (e) {
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '图太大：用 dir 分批或先精简；帽值＝设计稿 §3.0（cells 20000／links 40000）');
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'expand/include 词表见 sys.describeTool graph.read 的卡');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P0-2 块A：graph.cone（设计稿 §3.1 扇入/扇出锥） ============ */
  registerTool({
    id: 'graph.cone', title: '扇入/扇出锥（影响面）',
    description: '从一颗端口出发算信号锥：fanout＝它推得到谁，fanin＝谁推得到它。端口级 BFS（net 边＋cell 穿越边），boundary 如实记断点（sequential/io/depth/budget——⛔ 静默截断冒充完整锥）。'
      + '缺省 sequential（时序原语全族 Dff/Memory/FSM 的穿越边断＝边界停）；crossHierarchy 缺省 false。幂等只读。'
      + '内核＝shared/graphAnalysis.ts（与桌面 Rust 镜像 graph_cone_reply 同一份语义；黄金样例对拍在 tests/golden/graph-analysis/）。'
      + '拒单：幻影端口/词表外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        from: { type: 'object', properties: { cell: { type: 'string' }, port: { type: 'string' } }, description: '锥的起点端口（graph.read 的 cells[].ports 里的真名）' },
        direction: { type: 'string', enum: ['fanin', 'fanout'], description: '缺省 fanout（顺信号流）；fanin＝逆推' },
        depth: { type: 'integer', description: 'BFS 层数帽 0..64（缺省 ∞，撞帽记 boundary.why=depth）' },
        stopAt: { type: 'string', enum: ['sequential', 'io', 'none'], description: '缺省 sequential：时序单元（Dff）边界停；io＝IO 边界停；none＝全穿（预算仍会截）' },
        crossHierarchy: { type: 'boolean', description: '缺省 false＝锥在子电路边界停（要穿透传 true＝expand full）' },
      },
      required: ['path', 'from'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.cone 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.cone');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return coneReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'from/direction/depth/stopAt 的词表见 sys.describeTool graph.cone 的卡');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P0-2 块C：graph.loops（设计稿 §3.2 组合环检测） ============ */
  registerTool({
    id: 'graph.loops', title: '组合环检测',
    description: '查电气组合环（信号无寄存器打转——仿真震荡/multiple sources 的头号嫌犯）：断边词表（时序原语全族 Dff/Memory/FSM 的穿越边断）后的组合子图上跑 Tarjan SCC，尺寸>1 即环。与 findPartCycle（部件引用环）不同族。幂等只读。'
      + '内核＝shared/graphAnalysis.ts::loopsReply（与桌面 Rust 镜像 graph_loops_reply 同一份语义；黄金样例：loop_and 互馈环／dff_loop 断边反件／half_adder 无环正件）。'
      + '⚠ caveats 如实交代：经 Memory 异步读的人工反馈环按断边表处理；跨 Subcircuit 的环缺省漏报（crossHierarchy:true 穿透）。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        crossHierarchy: { type: 'boolean', description: '缺省 false＝不穿透子电路（跨层环漏报，caveats 写明）；true＝expand full' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.loops 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.loops');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return loopsReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', '词表见 sys.describeTool graph.loops 的卡');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P0-2 块B：graph.paths（设计稿 §3.1 两点间路径） ============ */
  registerTool({
    id: 'graph.paths', title: '两点间路径',
    description: 'from→to 的端口级路径：shortest＝BFS 一条最短（length＝边数，hops 含起点、起点 via:null），all＝限深简单路径全枚举（maxDepth≤64／maxPaths≤32，撞帽 truncated:true——⛔ 静默截断冒充全枚举）。'
      + '跑在与 graph.loops 同一颗组合子图上：时序断边恒断（Dff 是端点不是通道——「到寄存器 D 有几级组合」的问法正主；要穿 Dff 的时序路径属 P1）；固定浅展开不穿透 Subcircuit。'
      + 'all 档先跑环检测：有环＝note 列环（路径枚举只在断环后有效）。幂等只读。'
      + '内核＝shared/graphAnalysis.ts::pathsReply（与桌面 Rust 镜像 graph_paths_reply 同一份语义；黄金样例：two_paths 双径／loop_and 环 note／reg_chain unreachable 钉）。'
      + '拒单：幻影端点/词表外 mode/帽外实参＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        from: { type: 'object', properties: { cell: { type: 'string' }, port: { type: 'string' } }, description: '起点端口（graph.read 的 cells[].ports 里的真名）' },
        to: { type: 'object', properties: { cell: { type: 'string' }, port: { type: 'string' } }, description: '终点端口' },
        mode: { type: 'string', enum: ['shortest', 'all'], description: '缺省 shortest＝BFS 一条最短；all＝限深简单路径全枚举（路径内去重）' },
        maxPaths: { type: 'integer', description: 'all 档路径数帽 1..32（缺省 32，撞帽 truncated:true）' },
        maxDepth: { type: 'integer', description: '路径长帽 1..64 边（缺省 64）' },
      },
      required: ['path', 'from', 'to'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.paths 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.paths');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return pathsReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'mode/maxPaths/maxDepth 的词表见 sys.describeTool graph.paths 的卡');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P1-1a：graph.drc（设计稿 §3.2 文件域 DRC·连线层七规则） ============ */
  registerTool({
    id: 'graph.drc', title: '文件域 DRC（连线层七规则）',
    description: '吃 .djs 跑 DRC：连线层七规则（dangling-wire/dead-link/missing-port/self-loop/bad-direction/width-mismatch/multi-driver）＋文件域五规则（undriven-input/unused-output/subcircuit-port-gap/slice-gap/param-sanity）。rules 可收窄子集（词表外名 BAD_ARGS）。'
      + 'devices/端口表/nets 吃 graph.read 图支（解析语义一份主人），links 与器件参数直读原文（图支把 Wire 并进 nets、参数不交回——悬空/死链/自环与 slice/extend/groups 的料只在原文里）；词表外 cell 的端点不做端口族判定（「推不出」⛔ 报成「你错了」）。severity：连线层与 param-sanity＝error，net 层四条＝warn。幂等只读。'
      + '内核＝shared/graphDrc.ts（与桌面 Rust 镜像 graph_drc_reply 同一份语义；黄金样例 drc_seven.djs 七病＋drc_net5.djs 五病）。'
      + '拒单：词表外 rules＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        rules: { type: 'array', items: { type: 'string', enum: ['dangling-wire', 'dead-link', 'missing-port', 'self-loop', 'bad-direction', 'width-mismatch', 'multi-driver', 'undriven-input', 'unused-output', 'subcircuit-port-gap', 'slice-gap', 'param-sanity'] }, description: '只跑子集（缺省全十二条）；词表外名 BAD_ARGS 点名' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.drc 只收 .djs（沙盒电路档）；.v 的解析走 res.parseFile，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.drc');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return drcReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'rules 的词表见 sys.describeTool graph.drc 的卡');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P1-2a：graph.hierarchy（设计稿 §3.3·.djs 侧层次树） ============ */
  registerTool({
    id: 'graph.hierarchy', title: '.djs 层次树（Subcircuit 递归）',
    description: '吃 .djs 展开 Subcircuit 递归树成平表：{chain（父/实例，与 compile.hierarchy 同形）、instance、celltype、defSource:inline|binding、depth、cellsInside}；instanceCount 按 celltype 逐颗累计（重复实例逐颗展开）。reportShadowNets:true＝跨层同名 IO 标签对账：同名但落在不同并查集组（同名≠相连——netname 是局部标签）逐条列出。defSource:binding（档内无嵌图的外引部件）＝绑定表不在内核射程⇒cellsInside 记 -1 如实缺。深度帽 8（depth 词表 1..8）；cells/links 帽与 graph.read 共用；回包 64KB 二分截。幂等只读。'
      + '内核＝shared/graphHierarchy.ts（嵌图树直读原文；shadow 同组判定吃 graph.read full 展开图支——并查集一份主人；桌面镜像＝protocol::graph_hierarchy_reply）。黄金样例 hier_two.djs（两层）/hier_shadow.djs（同名对账）/hier_binding.djs（外引缺失）。'
      + '拒单：depth 帽外或 reportShadowNets 非 boolean＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        depth: { type: 'number', description: '展开深度（1..8，缺省 8＝安全帽）；帽外 BAD_ARGS' },
        reportShadowNets: { type: 'boolean', description: 'true＝带 shadowNets 跨层同名对账（缺省 false）' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.hierarchy 只收 .djs（沙盒电路档）；源码级实例树走 compile.hierarchy，其他文本走 res.readProjectFile');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.hierarchy');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return hierarchyReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'depth/reportShadowNets 的词表见 sys.describeTool graph.hierarchy 的卡');
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '图太大：收敛 depth 或先精简；帽值＝设计稿 §3.3（深度 8／cells 20000）');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P1-2b：graph.impact（设计稿 §3.6·变更影响面） ============ */
  registerTool({
    id: 'graph.impact', title: '变更影响面（fanout 锥＋层次穿透＋绑定反查）',
    description: '「改这里谁会吃到变化」：target（{cell,port?}＝该 cell 的输出面，port 缺省＝全部 out 端口｜{net}＝该 net 的 drivers）出发的 fanout 锥（graph.cone 同一颗内核逐起点跑，stopAt:sequential）。回包 direct:{nets,cells}（锥触及的组合域）＋downstream:{seqCellsReached（吃到的寄存器）, ioReached（推到的 IO）, subcircuitPortsExited（穿透/触边的实例端口）}。crossHierarchy 缺省 **true**（影响面不给穿透等于没做——与 graph.cone 缺省 false 相反）。target 是 Subcircuit 实例⇒affectedFiles＝工程内引用了这颗 celltype 的 .djs 名单（判定件 shared/graphImpact.ts::affectedFilesOf 两壳共享）。幻影 cell/port/net＝BAD_ARGS（⛔ 拿幻影起点跑出空锥冒充「无影响」）；undriven net⇒空锥＋note 如实。幂等只读。'
      + '内核＝shared/graphImpact.ts（锥逐起点复用 coneReply——⛔ 第二份 BFS；桌面镜像＝protocol::graph_impact_reply）。黄金样例 impact-hier.djs（改底层部件输出⇒顶层寄存器吃到）。'
      + '拒单：target 两形互斥/幻影点名＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        target: { type: 'object', properties: { cell: { type: 'string' }, port: { type: 'string' }, net: { type: 'string' } }, description: '{cell:string, port?:string} ｜ {net:string} 二选一（都在/都不在＝BAD_ARGS）' },
        crossHierarchy: { type: 'boolean', description: '穿透 Subcircuit（缺省 true——与 graph.cone 缺省相反）' },
      },
      required: ['path', 'target'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.impact 只收 .djs（沙盒电路档）；.v 的影响面走 compile.closure/hierarchy 那族');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.impact');   // X22：读面链接闸（主档）
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        const out = impactReply(rel, raw.byteLength, new TextDecoder().decode(raw), a) as Record<string, unknown>;
        // 绑定表反查（仅 target 是带 celltype 的 Subcircuit——内核交 targetCelltype 线索）：扫工程 .djs 逐颗判定
        const ct = typeof out.targetCelltype === 'string' ? out.targetCelltype : null;
        if (ct) {
          const t = await new ProjectStore(vscodeFs(root), '@root').listSandboxTree();
          const files: Array<{ path: string; text: string }> = [];
          for (const f of t.files) {
            refuseLinkRead(root, f.name, 'graph.impact');   // X22：批扫逐颗同闸（sandbox 树收 Directory 型 junction——单点闸只保主档）
            await assertReadCap(root, f.name);   // X23：2MB 整读帽（批读同闸——超帽巨物进 files[] 同样吃内存；读不动的档照跳）
            try { files.push({ path: f.name, text: new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...f.name.split('/')))) }); }
            catch { /* 读不动的档跳过（它坏它的，⛔ 挡别人对账） */ }
          }
          out.affectedFiles = affectedFilesOf(ct, files);
        }
        return out;
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'target/crossHierarchy 的词表见 sys.describeTool graph.impact 的卡');
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '图太大：先收敛工程；帽值＝设计稿 §3.0（cells 20000／links 40000）');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P1-3：graph.timingShape（设计稿 §3.4·时序结构近似 ⛔ 签核） ============ */
  registerTool({
    id: 'graph.timingShape', title: '时序结构近似（⛔ 时序签核）',
    description: '吃 .djs 出时序结构形状：inputToReg/regToReg 的组合级数（DAG 最长路：词表内组合单元各计 1 级——含门/选择器/算术/比较/归约与布线件，连线计 0，Subcircuit 黑盒计 1；worst 前 3 条＋直方图；regToReg 带 pairs＝连通源汇对数，源汇只认 Dff/FSM 的 in/out 口——Memory 的寄存器语义在 rdN/wrN 口族）＋clockTree/resetTree（net 级：扇出与 reaches{dff,memory,fsm} 三族分布；时钟口＝Dff/FSM.clk 与 Memory 的 rdNclk/wrNclk，复位树只认 arst 族口——srst 不进树）。**levels 不含延迟/线阻/工艺——结构形状不是时序签核，真实时序请走 STA 工具**（caveats 每枪必带这句）。组合环在场⇒maxLevels 如实 null＋note（⛔ 在环上编数；环清单走 graph.loops）；clockTree/resetTree 不依赖 DAG 照常。固定浅展开（Subcircuit 黑盒计 1 级）。include 可收窄四分量子集（词表外名 BAD_ARGS）。幂等只读。'
      + '内核＝shared/graphTiming.ts（图＝graph.loops 同一颗 buildCombGraph；桌面镜像＝protocol::graph_timing_shape_reply）。黄金样例 timing_pipeline.djs（3 级流水线 2/4/1 级）。'
      + '拒单：词表外 include＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        include: { type: 'array', items: { type: 'string', enum: ['inputToReg', 'regToReg', 'clockTree', 'resetTree'] }, description: '只跑子集（缺省全四件）；词表外名 BAD_ARGS 点名' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.timingShape 只收 .djs（沙盒电路档）；.v 的时序走 STA 工具（本工具是结构近似）');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.timingShape');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return timingShapeReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'include 的词表见 sys.describeTool graph.timingShape 的卡');
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '图太大：先收敛工程；帽值＝设计稿 §3.0（cells 20000／links 40000）');
        throw e;
      }
    },
  });

  /* ============ 2026-11-06 P2-2：graph.cdc（设计稿 §3.5·时钟域候选——启发式，明确标注） ============ */
  registerTool({
    id: 'graph.cdc', title: '时钟域 CDC 候选（启发式）',
    description: '吃 .djs 找跨时钟域候选边：域标定（Dff.clk 端口落点 net＝时钟域，域名＝net 名、域根＝该 net 驱动）→ 跨域边（组合子图上 Dff.out→Dff.in 连通且两端域不同）→ 同步器图案（to 侧起 ≥2 级同 net 直挂同域 Dff 链＝likely-synced 带 syncChainLen，否则 unsynchronized）。**severity 一律 info——「请人去这里看一眼」不是「这里坏了」**。误报/漏报如实进 caveats（同名时钟不同端口判两域＝误报；分频器当新域；门控/时钟 mux 不识别；只认 DFF 直挂链一种同步图案——握手/FIFO 全漏；域锚集只认 Dff.clk（FSM.clk/Memory 的 rdNclk/wrNclk 不参与域标定，扩域属后续刀））。clk 悬空的 Dff 域标签缺席⇒不参与判定＋note 点名（如实漏报⛔ 猜域）。幂等只读。'
      + '内核＝shared/graphCdc.ts（组合子图与 graph.loops 同一颗 buildCombGraph；桌面镜像＝protocol::graph_cdc_reply）。黄金样例 cdc_two.djs（两域：likely-synced＋unsynchronized 各一条）。'
      + '拒单：读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.cdc 只收 .djs（沙盒电路档）；.v 的时钟域走 STA/CDC 专件（本工具是结构启发式）');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.cdc');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return cdcReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'graph.cdc 只收 path（词表见 sys.describeTool graph.cdc 的卡）');
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '图太大：先收敛工程；帽值＝设计稿 §3.0（cells 20000／links 40000）');
        throw e;
      }
    },
  });

  /* ============ 2026-11-15 R488：graph.expr（设计稿 §3·第五种投影：assign 链三件套） ============ */
  registerTool({
    id: 'graph.expr', title: '表达式投影（assign 链三件套）',
    description: '吃 .djs 出 assign 链三件套：exprLines（每颗被驱动的 net 一行表达式——`n5 = n1 & n2` 款，行旁注 `  // cN:Type`；黑盒族内联短编号：DFF[cN](clk, d; extras 按端口表序)／无 clk＝DLATCH[cN](d)、FSM[cN](in, clk, arst) 三口恒全、Memory＝MEMRD[cN:rd0](addr; …)＋MEMWR[cN:wr0](data=…, addr=…; …) 无 LHS＋配置注 words/abits/bits、MUX[cN:selw](sel, rows)（selw=1 走三目 `sel ? in1 : in0`）、SEXT[cN: in>out]、SUB[cN: ct]、UNKNOWN[cN: Type]）＋cellMap（cN ↔ 真实 cell id/type/celltype/label——锥收窄下只收被引颗，cN 恒全模型序）＋omissions（dangling/multiDriver/undriven/unknownPorts/unconnectedOut 五计数，判据与 graph.drc 同源，全模型口径——outputs 收窄下仍报全局）。粒度＝整线向量（总线上逐位差异不分辨，逐位病走 graph.drc）；Memory 只报端口行与配置注（存储内容⛔ 吐，看内容走画布 MemoryView）；Subcircuit 内联走 expand:full。**expr 是 .djs 的第五种投影，回答「这电路算什么」——结构/锥/病/时序各有正主（graph.read/cone/drc/timingShape），⛔ 当全图读数用**（caveats 每枪必带）。'
      + 'expand 三档（none/shallow/full，缺省 shallow）；outputs 按输出锥收窄（定点迭代：行 driven∈锥 kept、deps 并入，副作用行随同 cell 保）；表达式回包超 64KB＝TOO_LARGE 拒单带实测字节数（⛔ 截断冒充全表达式）——出路是 outputs 收窄。幂等只读。'
      + '内核＝shared/graphExpr.ts（模型层＝graph.read 同一颗 graphReadReply；桌面镜像＝protocol::graph_expr_reply）。黄金样例 lexicon_seq.djs（12 行）／lexicon_full.djs（43 行）。'
      + '拒单：expand/outputs 词表外＝BAD_ARGS 信封；读面三支（BAD_EXT/NOT_FOUND/PARSE_ERROR）＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对 .djs' },
        expand: { type: 'string', enum: ['none', 'shallow', 'full'], description: 'Subcircuit 展开档：none（不透明＝unknownPorts）/shallow（缺省，嵌图推端口不内联）/full（内层递归进平图，宿主不发行）' },
        outputs: { type: 'array', items: { type: 'string' }, description: '按输出锥收窄（本图 net 名走 graph.read 的 nets[].name；空数组/未知名＝BAD_ARGS）' },
      },
      required: ['path'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'graph.expr 只收 .djs（沙盒电路档）；.v 的表达式就是源码本身');
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'graph.expr');   // X22：读面链接闸
      await assertReadCap(root, rel);   // X23：2MB 整读帽（X22 同册口径——graph 十颗全挂）
      let raw: Uint8Array;
      try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
      catch { return graphVerdictBranch(rel, 'NOT_FOUND', `读不到「${rel}」——路径按根相对给；res.listSandbox 可列真名`); }
      try {
        return exprReply(rel, raw.byteLength, new TextDecoder().decode(raw), a);
      } catch (e) {
        if (e instanceof GraphBadArgs) throw new ToolError('BAD_ARGS', e.message, '', 'expand/outputs 的词表见 sys.describeTool graph.expr 的卡');
        if (e instanceof GraphTooLarge) throw new ToolError('TOO_LARGE', e.message, '', '表达式回包超 64KB 拒单带实测字节数——用 outputs 收窄输出锥或分层再打');
        throw e;
      }
    },
  });

  /* ============ 2026-11-15 R489：circuits.patchCell（设计稿 §5·属性级回写——两壳同臂） ============ */
  // 内核＝shared/circuitsPatch.ts::patchCellCore（桌面镜像＝protocol::circuits_patch_core；
  // 成对判据＝circuitsPatchFixtures.json 26 案两翼各吃）。写盘＝writeWithSnapshotFs（快照网），
  // per-rel 串行链防「读-算-写」三步并发互踩（fs.appendTextFile 同款）；patch 成功推 bindingsChanged
  // （改 celltype/删绑定宿主可能 stale 表）；audit 计数随回执交（bindingsAudit——⛔ 静默留脏表）。
  const patchCellChains = new Map<string, Promise<unknown>>();
  registerTool({
    id: 'circuits.patchCell', title: '画布属性级回写',
    description: '改单颗器件行：set:{type?,constant?,label?,net?}（值全 string、只改现有字段 ⛔ 造新字段、type 禁 Wire、与 delete 互斥、空串规则 type/constant/net 非空·label 允许清空）或删行 delete:true（连带清 source/target 引用它的连线行——removedWires 如实报）。乐观锁 expectedSha256（失准＝BAD_ARGS 带实测值——改前先读拿指纹）；patch 后文本帽 2MB 超帽 TOO_LARGE（⛔ 截断冒充写盘）。写盘走快照网可回退；unchanged（set 全键 from==to）＝跳写盘 snapshot:null。病档拒单：坏 JSON/顶层无 cells 数组＝ok:true verdict 支（graph 族读数形）；id 重复/现值非 string/连线行（isLink）＝BAD_REQUEST；查无 id＝NOT_FOUND；嵌图内层行第一期 ⛔ 直改。每枪一张 HITL 卡（审批拒＝盘原样）。'
      + '内核＝shared/circuitsPatch.ts（桌面镜像＝protocol::circuits_patch_core）。'
      + '拒单：BAD_ARGS/NOT_FOUND/BAD_REQUEST/TOO_LARGE 信封；PARSE_ERROR＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '目标画布文档（根相对 .djs）' },
        id: { type: 'string', description: '目标 cell 的 id（graph.read 的 cells[].id 是真名表）' },
        set: { type: 'object', description: '属性改写：{type?,constant?,label?,net?} 子集，值全 string；只改现有字段（⛔ 造新字段）；type 禁 Wire' },
        delete: { type: 'boolean', description: 'true＝删这颗器件行（连带清 source/target 引用它的连线行，removedWires 如实报）' },
        expectedSha256: { type: 'string', description: '乐观锁：改前档的 sha256 hexdigest（失准＝BAD_ARGS 带实测值；改前先读拿指纹）' },
      },
      required: ['path', 'id'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) return graphVerdictBranch(rel, 'BAD_EXT', 'circuits.patchCell 只收 .djs（沙盒电路档）；.v 的改动直接编辑源码');
      // per-rel 串行链（fs.appendTextFile 同款）：同档两枪并发互踩＝后写覆盖先写的手术
      const prev = patchCellChains.get(rel) ?? Promise.resolve();
      const next = prev.catch(() => undefined).then(() => patchCellLocked(ctx, rel, a));
      patchCellChains.set(rel, next);
      try {
        return await next;
      } finally {
        if (patchCellChains.get(rel) === next) patchCellChains.delete(rel);   // 链尾才摘（⛔ 把别人的下一棒摘掉）
      }
    },
  });
  async function patchCellLocked(ctx: vscode.ExtensionContext, rel: string, a: Record<string, unknown>): Promise<unknown> {
    const root = projectRoot(ctx);
    const target = vscode.Uri.joinPath(root, ...rel.split('/'));
    let raw: Uint8Array;
    try { raw = await vscode.workspace.fs.readFile(target); }
    catch { throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] circuits.patchCell 没改：「${rel}」不在盘上`, '', '路径按根相对给；res.listSandbox 可列真名'); }
    // 非 UTF-8 在档＝拒（读-改-写回＝原 GBK/UTF-16 字节静默换形态毁档；⇔ 桌面臂的 UTF-8 往返闸）
    try { new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch {
      throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] circuits.patchCell 没改：「${rel}」不是合法 UTF-8（GBK/UTF-16 旧编码）——先转存 UTF-8 再动`, '', '直接改＝原字节静默换形态毁档');
    }
    const sha = createHash('sha256').update(raw).digest('hex');
    const out = patchCellCore(rel, raw.byteLength, new TextDecoder().decode(raw), a, sha);
    switch (out.kind) {
      case 'verdict':
        return out.receipt;
      case 'reject':
        if (out.code === 'BAD_ARGS') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${out.message}`, '', 'id/set/delete/expectedSha256 的形状与词表见 sys.describeTool circuits.patchCell 的卡');
        if (out.code === 'NOT_FOUND') throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] ${out.message}`, '', 'graph.read 的 cells[].id 是真名表；嵌图（subcircuitGraph）内层行第一期 ⛔ 直改');
        if (out.code === 'BAD_REQUEST') throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] ${out.message}`, '', '病档——先 graph.read 核对，修档走画布');
        throw new ToolError('TOO_LARGE', `[API_TOO_LARGE] ${out.message}`, '', '先精简图（拆 Subcircuit 分层）；⛔ 截断冒充写盘');
      case 'ok': {
        let snapshot: number | null = null;
        if (!out.receipt.unchanged) {
          snapshot = await writeWithSnapshotFs(target, new TextEncoder().encode(out.nextText));
          broadcastBindingsChanged();
        }
        // 设计稿 §5 绑定联动：未录/悬空计数随回执交（bindings.audit 同一颗尺；⛔ 静默留脏表）
        const aud = await collectInstanceHitsFull(ctx, rel);
        return { ...out.receipt, snapshot, bindingsAudit: { unrecorded: aud.hits.length, truncated: aud.truncated } };
      }
    }
  }

  // ============ 2026-11-19 R507（33 号档 §2 A3·整图编辑）：circuits.editGraph / circuits.undoEdit ============
  // 内核＝shared/circuitsEdit.ts::editGraphCore/undoEditCore（桌面镜像＝protocol::circuits_edit_core/
  // circuits_undo_edit_core；对拍＝circuitsEditFixtures.json 34 案成对判据，⛔ 拍 nextText——引擎差在案）。
  // 臂层纪律同 patchCell：relOrBadArgs → 扩名 → 完整性目录闸 → 读档 → UTF-8 往返闸 → sha → 内核；
  // verdict 支原样透传、reject 支折 ToolError 信封（`[API_码] ` 前缀＋内核文案——dispatch 纪律同源）；
  // ok 支先写撤销包再落正文。台账＝.vv/undo-edit/<batchId>/<rel> 单槽（机制同 undo-batch：原子写、
  // 新枪顶旧枪、消费即清——两棵 ⛔ 互踩：undo-batch 是人面 replaceInProject 的批，undo-edit 是
  // agent 面 circuits.editGraph 的枪）。扩展壳无检查点系统 ⇒ 无 rewind 对账面（桌面侧 R20＝
  // agent_oc.rs 两条真回滚支后清台账——zcode-found 15 号档）。

  // ── 台账 fs 五件套（桌面镜像＝snapshots.rs undo_edit 族；vscode.workspace.fs 款）──
  const undoEditDirOf = (root: vscode.Uri): vscode.Uri => vscode.Uri.joinPath(root, '.vv', 'undo-edit');
  /** 定号（盘上扫描 max+1，空则 1）＋新枪顶旧枪（清树）——begin 与 write 之间无窗口（全局手术链）。 */
  async function beginUndoEdit(root: vscode.Uri): Promise<number> {
    const dir = undoEditDirOf(root);
    let max = 0;
    try {
      for (const [name, t] of await vscode.workspace.fs.readDirectory(dir)) {
        if (t !== vscode.FileType.Directory) continue;
        const n = Number(name);
        if (Number.isInteger(n) && n >= 1) max = Math.max(max, n);
      }
    } catch { /* 台账树还不存在＝空（首枪 1） */ }
    const batchId = max + 1;
    try { await vscode.workspace.fs.delete(dir, { recursive: true, useTrash: false }); } catch { /* 空树没得清 */ }
    return batchId;
  }
  /** 改前原字节进包（父链逐层建——vscode.fs 无 mkdir -p；桩的 writeFile 也 ⛔ 隐式建父）。 */
  async function writeUndoEditBundle(root: vscode.Uri, batchId: number, rel: string, raw: Uint8Array): Promise<void> {
    const segs = rel.split('/');
    let dir = undoEditDirOf(root);
    for (const seg of [String(batchId), ...segs.slice(0, -1)]) {
      dir = vscode.Uri.joinPath(dir, seg);
      await vscode.workspace.fs.createDirectory(dir);
    }
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, segs[segs.length - 1]), raw);
  }
  /** 深探单文件（包树只放那一颗改前正文）；树不在/空＝null——在场性交给内核折 NOT_FOUND。 */
  async function readUndoEditBundle(root: vscode.Uri, batchId: number): Promise<{ rel: string; bytes: Uint8Array } | null> {
    const base = vscode.Uri.joinPath(undoEditDirOf(root), String(batchId));
    const dirs: Array<{ prefix: string; uri: vscode.Uri }> = [{ prefix: '', uri: base }];
    try {
      while (dirs.length > 0) {
        const cur = dirs.pop();
        if (!cur) break;
        for (const [name, t] of await vscode.workspace.fs.readDirectory(cur.uri)) {
          const rel = cur.prefix === '' ? name : `${cur.prefix}/${name}`;
          if (t === vscode.FileType.Directory) dirs.push({ prefix: rel, uri: vscode.Uri.joinPath(base, ...rel.split('/')) });
          else return { rel, bytes: await vscode.workspace.fs.readFile(vscode.Uri.joinPath(base, ...rel.split('/'))) };
        }
      }
    } catch { return null; }
    return null;   // 深扫无文件＝空包树，同不在
  }
  /** 消费即清（整树删）——盖回成功才清；失败保留台账＝可重试。 */
  async function consumeUndoEdit(root: vscode.Uri): Promise<void> {
    try { await vscode.workspace.fs.delete(undoEditDirOf(root), { recursive: true, useTrash: false }); } catch { /* 已空＝没得清 */ }
  }

  // 全局手术链（patchCell 的 per-rel 链在此升级为全局）：undoEdit 探包（读台账）与 editGraph
  // 定号/清树跨文件互斥、键凑不出 per-rel ⇒ 整族一条链；桌面无此竞（单读线串行），mcpLine
  // 可并发 ⇒ 链兜住（editGraph × undoEdit 同链）。
  let editSurgeryTail: Promise<unknown> = Promise.resolve();
  const editSurgeryChain = (run: () => Promise<unknown>): Promise<unknown> => {
    const next = editSurgeryTail.catch(() => undefined).then(run);
    editSurgeryTail = next;
    return next;
  };
  registerTool({
    id: 'circuits.editGraph', title: '画布整图编辑',
    description: '.djs 顶层 cells 的结构手术批：ops 顺次落刀（addCell 只认 Input/Output/Constant/Clock 四类——组合逻辑门/时序件走 .v 编译链再 copyToSandbox）、removeCell 连带清引用它的连线行（removedWires 如实报）、addWire 口名/方向过 staticPorts/subcircuitPorts 名表（同口重复/自连环拒）、removeWire 按源靶口对找线（歧义多线＝病档拒）。任一 op 拒＝整批拒（⛔ 半截手术——receipt 不出、盘不动）。乐观锁 expectedSha256（失准＝BAD_ARGS 带实测值）；edit 后文本帽 2MB 超帽 TOO_LARGE。写盘＝writeWithSnapshotFs 同一颗（快照网可回退）；改前正文存 .vv/undo-edit/<batchId>/<rel>（单槽台账——新枪顶旧枪），batchId 进回包（circuits.undoEdit 按号盖回）。病档拒单：坏 JSON/顶层无 cells 数组＝ok:true verdict 支；嵌图内层行第一期 ⛔ 直动。成功后臂层自动跑 bindings.audit 把未录/悬空计数随回执交（bindingsAudit）。每发一张 HITL 卡（契约 requiresApproval——审批拒＝盘原样）。'
      + '内核＝shared/circuitsEdit.ts（桌面镜像＝protocol::circuits_edit_core）。'
      + '拒单：BAD_ARGS/NOT_FOUND/BAD_REQUEST/TOO_LARGE 信封；PARSE_ERROR＝ok:true verdict 支透传。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '目标画布文档（根相对 .djs）' },
        ops: { type: 'array', description: '手术批：[{op:\'addCell\',id,type:\'Input|Output|Constant|Clock\',position:{x,y},net?/constant?,bits?,order?,label?}|{op:\'removeCell\',id}|{op:\'addWire\',source:{id,port},target:{id,port},netname?}|{op:\'removeWire\',source:{id,port},target:{id,port}}]——顺次落刀、任一拒＝整批拒；一批最多 64 颗' },
        expectedSha256: { type: 'string', description: '乐观锁：改前档的 sha256 hexdigest（失准＝BAD_ARGS 带实测值；改前先读拿指纹）' },
      },
      required: ['path', 'ops'],
    },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.path));
      if (!/\.djs$/i.test(rel)) {
        // 桌面同臂（protocol::circuits_edit_graph_at）：扩名拒＝BAD_REQUEST 信封（⛔ 学 patchCell 的
        // BAD_EXT verdict——桌面 editGraph 臂就是信封款，两翼同形优先于族内旧款）
        throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] circuits.editGraph 只收 .djs（沙盒电路档——收到 ${rel}）；.v 的源码改写走 fs.writeTextFile，本工具是结构手术批`, '', '.v 的源码改写走 fs.writeTextFile');
      }
      refuseExcludedDirsRel(rel, 'circuits.editGraph', '改');
      // 全局手术链（patchCell 的 per-rel 链在此升级为全局）：undoEdit 探包（读台账）必须与
      // editGraph 定号/清树互斥——链外探读后新枪顶上 ⇒ stale 包盖回＝杂交盘面；桌面无此竞
      // （单读线串行），mcpLine 可并发 ⇒ 一条链兜住整族（editGraph × undoEdit 同链）。
      const run = editSurgeryChain(() => editGraphLocked(ctx, rel, a));
      return run;
    },
  });
  async function editGraphLocked(ctx: vscode.ExtensionContext, rel: string, a: Record<string, unknown>): Promise<unknown> {
    const root = projectRoot(ctx);
    const target = vscode.Uri.joinPath(root, ...rel.split('/'));
    let raw: Uint8Array;
    try { raw = await vscode.workspace.fs.readFile(target); }
    catch { throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] circuits.editGraph 没改：${rel} 不在盘上`, '', '路径按根相对给；res.listSandbox 可列真名'); }
    // 非 UTF-8 在档＝拒（读-改-写回＝原 GBK/UTF-16 字节静默换形态毁档；⇔ 桌面臂的 UTF-8 往返闸）
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch {
      throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] circuits.editGraph 没改：${rel} 不是合法 UTF-8（GBK/UTF-16 旧编码）——先转存 UTF-8 再动（直接改＝原字节静默换形态毁档）`, '', '转存 UTF-8 再动');
    }
    const sha = createHash('sha256').update(raw).digest('hex');
    const out = editGraphCore(rel, raw.byteLength, text, a, sha);
    switch (out.kind) {
      case 'verdict':
        return out.receipt;
      case 'reject':
        if (out.code === 'BAD_ARGS') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${out.message}`, '', 'ops 词表/乐观锁/口名表见 sys.describeTool circuits.editGraph 的卡');
        if (out.code === 'NOT_FOUND') throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] ${out.message}`, '', 'graph.read 的 cells[].id 是真名表；嵌图内层行第一期 ⛔ 直改');
        if (out.code === 'BAD_REQUEST') throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] ${out.message}`, '', '病档——先 graph.read 核对，修档走画布');
        throw new ToolError('TOO_LARGE', `[API_TOO_LARGE] ${out.message}`, '', '先精简图（拆 Subcircuit 分层）；⛔ 截断冒充写盘');
      case 'ok': {
        // 撤销台账先行：定号（盘上扫描 max+1，空则 1）→ 新枪顶旧枪（清树）→ 改前原字节进包 →
        // 正文落笔。包写不成＝盘没动整单照崩——半截包＝撤销读到截断的「改前」正文 ⛔
        //（桌面同序：begin → write_bundle → write_text_at）。
        const batchId = await beginUndoEdit(root);
        try {
          await writeUndoEditBundle(root, batchId, rel, raw);
        } catch (e) {
          throw new ToolError('HANDLER_ERROR', `[API_HANDLER_ERROR] circuits.editGraph 撤销包没写成（这一枪盘上没动，重打即可）：${e instanceof Error ? e.message : String(e)}`, '', '重打即可');
        }
        const snapshot = await writeWithSnapshotFs(target, new TextEncoder().encode(out.nextText));
        broadcastBindingsChanged();
        // 绑定联动（patchCell 同款）：未录/悬空计数随回执交（bindings.audit 同一颗尺；⛔ 静默留脏表）
        const aud = await collectInstanceHitsFull(ctx, rel);
        return { ...out.receipt, snapshot, batchId, bindingsAudit: { unrecorded: aud.hits.length, truncated: aud.truncated } };
      }
    }
  }
  registerTool({
    id: 'circuits.undoEdit', title: '撤销画布整图编辑',
    description: '把 circuits.editGraph 的第 batchId 枪盖回去：读 .vv/undo-edit/<batchId>/<rel> 撤销包 → 改前正文原样写回（writeWithSnapshotFs 同一颗——快照网可回退）→ 清整棵台账。只留最近一枪：新枪顶旧枪、消费即清、撤销过的再撤＝NOT_FOUND（stale 判据＝包不在，与号大小无关）。batchId 从 1 起（0/负数/非整数＝BAD_ARGS）；台账空后下一枪归 1。回包 {ok, path, batchId, restored:1}。每发一张 HITL 卡（契约 requiresApproval——审批拒＝包与盘都原样，可重试）。',
    schema: {
      type: 'object',
      properties: {
        batchId: { type: 'number', description: '要撤销的枪号（circuits.editGraph 回包那颗；只留最近一枪——新枪顶旧枪）' },
      },
      required: ['batchId'],
    },
    handler: async (ctx, a) => editSurgeryChain(() => undoEditLocked(projectRoot(ctx), a)),
  });
  async function undoEditLocked(root: vscode.Uri, a: Record<string, unknown>): Promise<unknown> {
    // 探包在链内（⛔ 链外——与 editGraph 定号/清树互斥，见上）；号合法才探，号的实参校验/
    // 文案归内核（两翼同形——非正整数这里 ⛔ 抢话，内核文案管）
    //（桌面同臂：Number 且有限且整值且 ≥1 才探；其余跳过＝内核折 BAD_ARGS/NOT_FOUND）
    let probe: { rel: string; bytes: Uint8Array } | null = null;
    const rawArg = a.batchId;
    if (typeof rawArg === 'number' && Number.isFinite(rawArg) && Number.isInteger(rawArg) && rawArg >= 1) {
      probe = await readUndoEditBundle(root, rawArg);
    }
    const out = undoEditCore(a, probe ? probe.rel : null);
    if (out.kind === 'reject') {
      const fix = out.code === 'NOT_FOUND'
        ? '只留最近一枪——新枪顶旧枪、已撤销过；要再动先 circuits.editGraph'
        : 'batchId 要 circuits.editGraph 回包那颗枪号';
      throw new ToolError(out.code, `[API_${out.code}] ${out.message}`, '', fix);
    }
    if (probe === null) {
      // unreachable（内核 ok 支必有包——bundle_rel null 时折 NOT_FOUND）；防御折 HANDLER_ERROR
      throw new ToolError('HANDLER_ERROR', '[API_HANDLER_ERROR] circuits.undoEdit 内部状态不符（内核 ok 支必有撤销包）', '', '重打即可');
    }
    // 包字节过 UTF-8 闸（写进包时过过；重读再过＝盘上被动过手脚也不静默换形态）
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(probe.bytes); } catch {
      throw new ToolError('HANDLER_ERROR', `[API_HANDLER_ERROR] circuits.undoEdit 没退：${probe.rel} 的撤销包不是合法 UTF-8（台账保留着——包病了，重打 circuits.editGraph 顶掉它）`, '', '台账保留＝重试或顶掉');
    }
    const target = vscode.Uri.joinPath(root, ...probe.rel.split('/'));
    const snapshot = await writeWithSnapshotFs(target, new TextEncoder().encode(text));
    await consumeUndoEdit(root);
    broadcastBindingsChanged();
    return { ...out.receipt, snapshot };
  }

  /* ============ 2026-11-06 #13 P3-a：user.* 自建工具机制（会话级·发布闸 H1 已过＝mcp 面直发） ============ */
  registerTool({
    id: 'user.installTool', title: '装自建分析工具',
    description: '装一颗 user.* 分析工具（ephemeral:true＝只活本会话（窗口关即无）；缺省＝落盘 .vv/tools/ 工程级——目录即版本史、current 指针、启动装回）：manifest（name 裸名 ^[a-z][a-z0-9]{0,31}$＋title≤60＋version semver＋inputSchema＋returns≤300＋perm 只许 read＋selfTest{input,expectShape}）校验 → 撞内置名册/保留前缀拒 → 脚本禁词扫描（require/import/process/fetch/globalThis/eval/Function(/constructor[/__proto__/child_process/execSync 命中即拒——扫描是闸、沙箱无绑定是墙）→ selfTest 沙箱真跑＋形状判据（expectShape 逐键存在＋类型相等，值不比；不过＝SELFTEST_FAILED 零注册零残留）。同版本重装＝ALREADY_EXISTS。幂等否：同版同 sha 重装幂等拒，同号不同内容＝冲突拒，异版＝新版本入册。'
      + '沙箱＝Node vm 冻结白名单（同步语义：run 返回 thenable＝USER_TOOL_FAULT；超时 5s＝TOOL_TIMEOUT；输出 >64KB＝TOO_LARGE）。'
      + '拒单：manifest 词表/撞名＝SCHEMA_INVALID；禁词＝FORBIDDEN_TOKEN；selfTest 不过＝SELFTEST_FAILED——三码各带人话。',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '裸名（⛔ 带 user. 前缀——注册处拼）；与 manifest.name 一致' },
        script: { type: 'string', description: '脚本全文：export function run(input, api) 一颗入口（同步语义）' },
        manifest: { type: 'object', description: 'tool.json 内容（六必填：name/title/version/inputSchema/returns/selfTest）' },
        ephemeral: { type: 'boolean', description: 'true＝只活本会话；缺省＝落盘 .vv/tools/（工程级）' },
      },
      required: ['script', 'manifest'],
    },
    handler: async (_ctx, a) => {
      try {
        const entry = a.ephemeral === true
          ? installSessionTool({ name: a.name, script: a.script, manifest: a.manifest }, listTools().map((td) => td.id), /* api（只有 hash；readGraph 是异步——同步沙箱给不了，图经 runTool 的 graphPath 预读注入） */ { hash: djb2 })
          : await installProjectTool({ name: a.name, script: a.script, manifest: a.manifest }, listTools().map((td) => td.id), { hash: djb2 }, { fs: vscodeUserToolsFs, root: projectRoot(_ctx).fsPath });
        return { ok: true, installed: `user.${entry.name}`, version: entry.version, sha256: entry.sha256, ephemeral: entry.source === 'session' };
      } catch (e) {
        if (e instanceof UserToolReject || e instanceof UserToolFault) throw new ToolError(e.code, e.message, '', '改脚本/manifest 后重装；沙箱边界见 sys.describeTool user.installTool 的卡');
        throw e;
      }
    },
  });

  registerTool({
    id: 'user.runTool', title: '跑自建分析工具',
    description: '跑一颗已装的 user.* 工具：{tool:"user.<name>", params?, graphPath?}。params 过 manifest.inputSchema（缺必填/类型不合＝BAD_ARGS 带键名）；graphPath＝要分析的 .djs（臂层预读＋graph.read 折成图注入 input.graph——⛔ 隐式上下文，要图就显式给）。沙箱同步跑（5s/64KB 帽）。回包 {ok, tool, version, result, basis:{graphPath, graphSha256, scriptSha256}}（graphSha256＝盘上 .djs 实算，不带 graphPath＝null）。幂等只读（perm=read 永久——自建工具没有写面）。'
      + '拒单：未装/已卸载＝NOT_REGISTERED（hint 指 user.installTool）；params 不合＝BAD_ARGS；沙箱故障族＝USER_TOOL_FAULT/TOOL_TIMEOUT/TOO_LARGE。',
    schema: {
      type: 'object',
      properties: {
        tool: { type: 'string', description: 'user.<name>（裸名也认）' },
        params: { type: 'object', description: '调用实参（过 manifest.inputSchema）' },
        graphPath: { type: 'string', description: '要分析的根相对 .djs（臂层预读折图进 input.graph）' },
      },
      required: ['tool'],
    },
    handler: async (ctx, a) => {
      const entry = lookupUserTool(String(a.tool ?? ''));
      if (!entry) throw new ToolError('NOT_REGISTERED', `「${String(a.tool ?? '')}」不在会话名册——先 user.installTool 装上（窗口关＝册清，重装即可）`, '', '会话级名册没有它＝从没装过或窗口重开过');
      const params = (a.params && typeof a.params === 'object' && !Array.isArray(a.params)) ? a.params as Record<string, unknown> : {};
      const badPaths = badTypePaths(entry.manifest.inputSchema as never, params as never);
      if (badPaths.length) throw new ToolError('BAD_ARGS', `params 不合 inputSchema：${badPaths.join(', ')}`, '', '按 manifest.inputSchema 的卡给');
      // graphPath 预读折图（⛔ 隐式上下文——要图显式给；缺席＝input.graph 缺席，脚本自己应付）
      let graph: unknown;
      let graphSha256: string | null = null;   // B2①（§4.2）：basis 双哈希——graphSha256＝盘上 .djs 实算（调用方对得出"跑的是哪份图"）
      if (a.graphPath !== undefined) {
        const rel = relOrBadArgs(String(a.graphPath));
        if (!/\.djs$/i.test(rel)) return { ok: true, tool: `user.${entry.name}`, verdict: 'BAD_EXT', hint: 'graphPath 只收 .djs' };
        const root = projectRoot(ctx);
        refuseLinkRead(root, rel, 'user.runTool');   // X22：graphPath 预读折图前的读面链接闸
        await assertReadCap(root, rel);   // X23：2MB 整读帽（折图前的内存闸——同 graph.read 口径）
        let raw: Uint8Array;
        try { raw = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...rel.split('/'))); }
        catch { return { ok: true, tool: `user.${entry.name}`, verdict: 'NOT_FOUND', hint: `读不到「${rel}」` }; }
        graphSha256 = createHash('sha256').update(raw).digest('hex');
        graph = graphReadReply(rel, raw.byteLength, new TextDecoder().decode(raw), {});
      }
      try {
        const result = runUserTool(entry, { graph, params }, { hash: djb2 });
        return { ok: true, tool: `user.${entry.name}`, version: entry.version, result, basis: { graphPath: a.graphPath ?? null, graphSha256, scriptSha256: entry.sha256 } };
      } catch (e) {
        if (e instanceof UserToolFault) throw new ToolError(e.code, e.message, '', '沙箱故障族各码各义——改脚本后 user.installTool 重装');
        throw e;
      }
    },
  });

  registerTool({
    id: 'user.listTools', title: '列自建分析工具',
    description: '列当前在册的 user.* 自建工具：name/title/version/versions（会话级只留当前版，§8.4）/installedAt/source/scriptSha256，逐颗带 origin:\'user\'，回包 scope:\'user-registry\'（与 sys.listTools 的 userRegistry 段同一颗源——⛔ 混进内置面的 tools/total，smoke 名册钉的是内置面原位）。幂等只读。'
      + '拒单：无（空册＝空数组如实交）。',
    schema: { type: 'object', properties: {} },
    handler: async () => ({ ok: true, tools: listUserTools(), scope: 'user-registry' }),
  });

  registerTool({
    id: 'user.rollbackTool', title: '回滚自建分析工具（指针动作）',
    description: '把 user.<name> 的 current 指针拨回 to 版（必须在 versions 表内，否则 NOT_FOUND 带在册版本表——⛔ 静默落到随便哪版）。**免审批**：回到的是人已在安装卡看过的那份（scriptSha256 账上有，USER_TOOLS §4.4）。指针动作零文件改动、幂等。工程级＝改写盘上 current 并把目标版换装进册（跑的即回滚版）；会话级只留当前版（§8.4）⇒ to＝当前版＝幂等 ok、其余一律 NOT_FOUND。'
      + '拒单：未装＝NOT_REGISTERED（hint 指 user.listTools）；to 不在表＝NOT_FOUND。',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'user.<name>（裸名也认）' },
        to: { type: 'string', description: '目标版本号（必须在 versions 表内）' },
      },
      required: ['name', 'to'],
    },
    handler: async (_ctx, a) => {
      const bare = String(a.name ?? '');
      const entry = lookupUserTool(bare);
      if (!entry) throw new ToolError('NOT_REGISTERED', `「${bare}」不在名册——user.listTools 现读在册表`, '', '没装过或窗口重开过（会话级＝窗口关即无；工程级＝启动装回）');
      const to = String(a.to ?? '');
      const r = entry.source === 'project'
        ? await rollbackProjectTool(vscodeUserToolsFs, projectRoot(_ctx).fsPath, bare, to)
        : rollbackUserTool(bare, to);
      if (r === 'no-such-version') {
        throw new ToolError('NOT_FOUND', `版本「${to}」不在 user.${entry.name} 的 versions 表（在册：${lookupUserTool(bare)!.versions.join('／')}）`, '', 'user.listTools 的 versions 列现读在册版本');
      }
      return { ok: true, tool: `user.${entry.name}`, version: to };
    },
  });

  registerTool({
    id: 'user.uninstallTool', title: '卸载自建分析工具',
    description: '把 user.<name> 摘掉：工程级＝删 .vv/tools/<name>/ 整目录（.vv/tools 空目录保留，§8.3）＋摘名册行；会话级＝摘内存行。卸载后 user.listTools 无此行、user.runTool 报 NOT_REGISTERED。每发一张 HITL 卡（契约 requiresApproval——审批拒＝盘与册都原样）。未装＝NOT_REGISTERED（幂等拒，hint 指 user.listTools）。',
    schema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'user.<name>（裸名也认）' } },
      required: ['name'],
    },
    handler: async (_ctx, a) => {
      const bare = String(a.name ?? '');
      const entry = lookupUserTool(bare);
      if (!entry) throw new ToolError('NOT_REGISTERED', `「${bare}」不在名册——user.listTools 现读在册表`, '', '没装过或窗口重开过（会话级＝窗口关即无；工程级＝启动装回）');
      if (entry.source === 'project') await uninstallProjectTool(vscodeUserToolsFs, projectRoot(_ctx).fsPath, bare);
      else uninstallUserTool(bare);
      return { ok: true, removed: `user.${entry.name}` };
    },
  });

  registerTool({
    id: 'compile.hierarchy', title: '实例层次树（与树同一把主人）',
    description: 'L4（P3）：entry（根相对 .v）为根、depth（帽 4）全展开成平表——用的就是**层次树的下钻主人**'
      + '（hierInstancesOf/buildHierDefIndex 抽自 HierarchyTree，环守卫同一把 chain 尺）；T4 起实例级：instance＝实例名、'
      + 'module＝类型、line＝那颗例化自己的行（parseVerilogInstanceRows，旧形类型级首现行已退役）。'
      + '树显示什么，agent 就问到什么。预算 500 颗＋回包 64KB 帽（truncated+total 如实）。幂等只读。',
    schema: { type: 'object', properties: { entry: { type: 'string', description: '根相对 .v 入口' }, depth: { type: 'number', description: '下钻深度（帽 4，缺省 4）' } }, required: ['entry'] },
    handler: async (ctx, a) => {
      const rel = relOrBadArgs(String(a.entry));
      if (!isVerilogPath(rel)) return { entry: rel, verdict: 'BAD_EXT', hint: '只认 .v/.sv/.vh（与 compile.closure 同域）；.djs 的层级见 bindings.audit / res.parseFile' };
      const root = projectRoot(ctx);
      const entryUri = vscode.Uri.joinPath(root, ...rel.split('/'));
      try { await vscode.workspace.fs.stat(entryUri); } catch { return { entry: rel, verdict: 'NOT_FOUND', hint: `入口「${rel}」不存在——res.listProject 列真名` }; }
      const defMap = await buildHierDefIndex();
      const capD = Math.min(4, Math.max(1, Math.floor(Number(a.depth)) || 4));
      const relOf = (u: vscode.Uri) => rootRel(root, u);
      const bindingUriOf = makeHierBindingResolver(ctx);   // 2026-10-20 分岔修：表权威先于同名索引（与 closureOf 同尺）
      const nodes: Array<Record<string, unknown>> = [];
      let budget = 500; let truncated = false;
      const queue: Array<{ uri: vscode.Uri; chain: string; depth: number }> = [{ uri: entryUri, chain: '', depth: 0 }];
      while (queue.length && budget > 0) {
        const cur = queue.shift()!;
        let kids;
        try { kids = await hierInstancesOf(cur.uri, cur.chain, defMap, bindingUriOf); } catch { continue; }
        for (const nd of kids) {
          if (budget-- <= 0) { truncated = true; break; }
          // T4 实例级（2026-11-08）：instance＝实例名（旧形塞类型＝冒充）、module＝类型、line＝那颗例化自己的行
          // （旧形 lineOf 按**类型**查首现行——同类型第二颗实例的行号被张冠李戴）。
          nodes.push({ chain: nd.chain ?? nd.label, instance: nd.label, module: nd.mod ?? nd.label,
            defFile: nd.uri ? relOf(nd.uri) : null, line: nd.line ?? null, depth: cur.depth + 1 });
          if (nd.uri && cur.depth + 1 < capD) queue.push({ uri: nd.uri, chain: String(nd.chain ?? nd.label), depth: cur.depth + 1 });
        }
      }
      if (queue.length && !truncated) truncated = true;
      let out: Record<string, unknown> = { entry: rel, root: rel, depthCap: capD, total: nodes.length, truncated, nodes };
      // R238／#170：那顶"64KB"帽按**标签的单位**量（旧形 `JSON.stringify().length`＝UTF-16 位，中文链名实际放过 ~192KB）；
      // 二分找到的那颗形状＝**带 note／truncated 交回的那一份**（旧形量的是不带 note 的＝交回的比帽大一点）。
      const noteFor = (n: number): string => `nodes 已按 64KB 帽截到 ${n} 颗（total＝全量 ${nodes.length}——⛔ 把截断当全貌）`;
      const shaped = (n: number): Record<string, unknown> => ({ ...out, nodes: nodes.slice(0, n), truncated: true, note: noteFor(n) });
      if (jsonUtf8Bytes(shaped(nodes.length)) > 65536) {
        let lo = 0; let hi = nodes.length;
        while (lo < hi - 1) {
          const mid = Math.floor((lo + hi) / 2);
          if (jsonUtf8Bytes(shaped(mid)) <= 65536) lo = mid; else hi = mid;
        }
        out = shaped(lo);
      }
      return out;
    },
  });

  /* ============ R161 批次六：写面全放开（用户拍板）——契约在册三颗 compile.* 补 registry 真身（一把主人薄壳） ============ */
  registerTool({
    id: 'compile.compileAndShow', title: '编译并查看电路',
    description: 'L6：把一颗编译域源码（根相对 .v/.sv/.vh）编译并把电路推上画布面板；path 必填（2026-11-07 ③裁决对齐桌面：via:\'activeEditor\' 支下线——没有路径就编译不了，缺省放宽是把错误延后到更难看的地方）。与命令面板/编辑器标题按钮同颗执行体（ensurePanel 懒建面板 + 闭包编译 + 推送；那两个 UI 入口自己解析活动编辑器，不经本工具）。幂等（重推覆盖），返回 {via}。',
    schema: { type: 'object', properties: { path: { type: 'string', description: '根相对 .v/.sv/.vh（必填——要编译画布当前文档走命令面板/编辑器标题按钮）' } }, required: ['path'] },
    handler: async (ctx, a) => {
      if (!compileRunner) throw new ToolError('HANDLER_ERROR', '[API_HANDLER_ERROR] compile.compileAndShow：执行体未注入（activate 未走完？）', '', '稍后重试；持续即报——activate 时序问题');
      if (a.path === undefined) throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] compile.compileAndShow 缺 path：没有路径就编译不了（③裁决对齐桌面必填——via:\'activeEditor\' 支在工具面下线）', '', '显式给根相对的编译域源档，如 "top.v"；要编译画布当前文档走命令面板/编辑器标题按钮（那两个 UI 入口自己解析活动编辑器）');
      const uri = vscode.Uri.joinPath(projectRoot(ctx), ...relOrBadArgs(String(a.path)).split('/'));
      await compileRunner(ctx, uri);
      return { via: 'path' };
    },
  });

  // 伴生那颗也落地（R161 批次六）：audit=现扫未录入实例只读报——与 completeBindings 打「发现→修复」一对，
  //   并把契约挂账的最后一颗 RPC 兼容面 pending 吃光（sys.selfCheck drift 从此归零）。
  registerTool({
    id: 'compile.auditBindings', title: '审计未录入实例（只读）',
    description: '读：列该文档各层「同名兜底解析、未录入绑定配置」的实例（宿主按盘现算＝画布提示条同一把尺 collectInstanceHits）。返回 {doc, count, hits:[{ctx,name,file}], truncated, unexpanded}（truncated＝300 宿主预算用完、还有没展开的——别把半份当全份；unexpanded＝还剩几颗宿主没展开）。幂等只读。',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对文档路径' } }, required: ['doc'] },
    handler: async (ctx, a) => {
      const docRel = relOrBadArgs(String(a.doc));
      const { hits, truncated, unexpanded } = await collectInstanceHitsFull(ctx, docRel);   // R196：截断说成信号
      return { doc: docRel, count: hits.length, hits, truncated, unexpanded };
    },
  });

registerTool({
    id: 'compile.completeBindings', title: '批量落绑定（写全配置）',
    description: 'L6：与画布提示条「写全配置」同一颗内核（collectInstanceHits 现扫该文档各层未录入实例 → completeFromHits 把现解析按层目录落表；已录条目一颗不碰、值按层相对）。可带 hits（compile.auditBindings 的产出原样回喂＝精控重放）。返回 {doc, scanned, written, truncated, unexpanded}（truncated＝预算耗尽只写了一半，回包不说谎——R196/#101；unexpanded＝还剩几颗宿主没展开）。广播 bindingsChanged 让活画布即时销账。',
    schema: { type: 'object', properties: {
      doc: { type: 'string', description: '根相对文档路径（.v/.sv/.vh/.djs）' },
      hits: { type: 'array', description: '可选：预取命中对 [{ctx,name,file}]（一般省略＝宿主现扫）' },
    }, required: ['doc'] },
    handler: async (ctx, a) => {
      const docRel = relOrBadArgs(String(a.doc));
      // H2（账本卷七十九）：预喂 hits **逐颗形状闸先行**（`hitsShapeError`＝shapeHit 形状＋非空
      // ctx/file 过 `sanitizeRel`；⇔ 桌面 compile_complete_bindings_tool 的 hits_shape_error）。
      // 旧形 `String(42)` 把数字 ctx 消毒成 "42" ⇒ 幽灵键 `42::adder` 真落表还回 ok；
      // name 含 `::` ⇒ 三段键；绝对 file 照收。坏一颗＝BAD_ARGS 整枪拒（⛔ 静默跳过、⛔ 折怪名落表）。
      const prefetched = Array.isArray(a.hits) ? a.hits as unknown[] : null;
      if (prefetched) {
        const why = hitsShapeError(prefetched, (s) => { try { sanitizeRel(s); return true; } catch { return false; } });
        if (why) throw new ToolError('BAD_ARGS', `compile.completeBindings 没动：${why}；已拒这一枪没动盘`, '', 'hits 的每颗得是 {ctx,name,file} 的对象（compile.auditBindings 的产出原样回喂）');
      }
      // R196 最重的一档：预喂 hits＝调用方自担完整；现扫时预算耗尽＝只写了一半，回包必须说（truncated＋颗数）
      let pairs: Array<{ ctx: string, name: string, file: string }>;
      let unexpanded = 0;
      if (prefetched && prefetched.length) {
        pairs = prefetched as Array<{ ctx: string, name: string, file: string }>;
      } else {
        const scan = await collectInstanceHitsFull(ctx, docRel);
        pairs = scan.hits; unexpanded = scan.unexpanded;
      }
      const written = await completeFromHits(ctx, docRel, pairs);
      broadcastBindingsChanged();
      return { doc: docRel, scanned: pairs.length, written: written.length, truncated: unexpanded > 0, unexpanded };
    },
  });

  /* ============ R502 A1：画布仿真控制六颗（sim.*）——两壳同臂（桌面 sim_push_tool 同芯校验）。
     回程路 canvasAck（帽 5000ms 两壳同数，tauriMirror ①-e11 钉）。能力矩阵（两壳同一张）：
     编译画布（CanvasApp）toggle/step/speed/wave/inputs 真接、reset 无（只读渲染）；
     沙盒画布（SandboxCanvas）toggle/step/reset/speed/wave/inputs 真接；
     snapshot/setInputs/readWave 三颗观察工具沙盒独有，宿主固定点名 sandbox。
     缺的那格画布侧 ok:false 诚实拒（UNSUPPORTED，reason 透传）。 ============ */

  registerTool({
    id: 'sim.toggle', title: '切换仿真运行/暂停',
    description: '把活画布的仿真在运行/暂停之间切换（编译与沙盒两画布都接；幂等性：状态翻转，两次＝回原态）。缺省广播两类画布——都开着就都执行（第一发回执先到者为准・回执 payload.canvas＝执行那位的具名 R632）；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: { type: 'object', properties: { canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）' } } },
    handler: async (_ctx, a) => simPushTool('sim.toggle', 'simToggle', a),
  });

  registerTool({
    id: 'sim.step', title: '仿真单步',
    description: '活画布的仿真推进一步（暂停时逐拍看传播；编译与沙盒两画布都接）。缺省广播两类画布——都开着就都执行（第一发回执先到者为准・回执 payload.canvas＝执行那位的具名 R632）；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: { type: 'object', properties: { canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）' } } },
    handler: async (_ctx, a) => simPushTool('sim.step', 'simStep', a),
  });

  registerTool({
    id: 'sim.reset', title: '复位仿真',
    description: '把活画布的仿真复位到初始态（幂等：重复复位＝同一初始态）。⚠ 能力矩阵：只有沙盒画布接（编译画布只读渲染无复位）——显式 canvas=compile＝ok:false 诚实拒（UNSUPPORTED）。缺省只投沙盒；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: { type: 'object', properties: { canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '复位仅沙盒画布支持；缺省＝只投沙盒（避免编译画布先回 UNSUPPORTED）；显式 compile＝诚实拒；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT' } } },
    handler: async (_ctx, a) => simPushTool('sim.reset', 'simReset', a),
  });

  registerTool({
    id: 'sim.speed', title: '设定仿真节拍',
    description: '设定活画布的仿真节拍（毫秒/拍，1..2000 含端点；幂等——同值重复设定同态）。⚠ 编译画布只收 1..2000 的节拍数（越界＝BAD_ARGS）；沙盒画布写进 sandboxSettings（落配置）。缺省广播两类画布；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: {
      type: 'object',
      properties: {
        canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）' },
        ms: { type: 'number', description: '仿真节拍毫秒（1..2000，含端点；越界＝BAD_ARGS）' },
      },
      required: ['ms'],
    },
    handler: async (_ctx, a) => simPushTool('sim.speed', 'simSpeed', a),
  });

  registerTool({
    id: 'sim.wave', title: '切换波形面板',
    description: '把活画布的波形面板在开/关之间切换（翻转，两次＝回原态；编译/沙盒两种画布都接）。缺省广播；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: { type: 'object', properties: { canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）' } } },
    handler: async (_ctx, a) => simPushTool('sim.wave', 'simWave', a),
  });

  registerTool({
    id: 'sim.inputs', title: '切换输入面板',
    description: '把活画布的输入面板在开/关之间切换（翻转，两次＝回原态；编译/沙盒两种画布都接）。⚠ 这是界面开关，不返回输入清单；要读当前沙盒输入（id/label/value）请用 sim.snapshot。缺省广播；canvas 点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT。',
    schema: { type: 'object', properties: { canvas: { type: 'string', enum: ['compile', 'sandbox'], description: '点名哪类画布执行（缺省＝两画布广播——谁开着自己执行；回执 ack payload.canvas＝实际执行那位的具名 R632；点名后没那类画布在屏＝5000ms 无回执 TOOL_TIMEOUT）' } } },
    handler: async (_ctx, a) => simPushTool('sim.inputs', 'simInputs', a),
  });

  const pushSandboxObservation = async (tool: string, cmd: string, a: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const path = relOrBadArgs(String(a.path));
    const r = await simPushTool(tool, cmd, { ...a, path, canvas: 'sandbox' });
    if (!r.ok || !r.payload || typeof r.payload !== 'object' || Array.isArray(r.payload)) {
      throw new ToolError('HANDLER_ERROR', `[API_HANDLER_ERROR] ${tool}：沙盒画布没交回观察结果`, '', '先 host.openDoc 打开目标 .djs；电路未装载时先编译/装载');
    }
    return r.payload as Record<string, unknown>;
  };

  registerTool({
    id: 'sim.snapshot', title: '沙盒仿真快照',
    description: '读当前沙盒电路的仿真状态快照（running/paused/speedMs/inputs/outputs/nets），不推进时钟。inputs 每项含 id/label/value；sim.setInputs 优先用 id，也接受唯一 label。path 必须是当前打开的沙盒 .djs（根相对）；不一致＝BAD_ARGS。沙盒独有：编译画布诚实拒。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '沙盒 .djs 根相对路径；必须等于当前打开文档' },
      },
      required: ['path'],
    },
    handler: async (_ctx, a) => pushSandboxObservation('sim.snapshot', 'simSnapshot', a),
  });

  registerTool({
    id: 'sim.setInputs', title: '设定沙盒仿真输入',
    description: '把沙盒电路的输入引脚设成给定取值（整批校验后一次更新）。inputs 的键优先用 sim.snapshot 返回的 inputs[].id，也接受唯一 label；单位端口收 0/1，多位端口（bits>1，如 NumEntry）另收 0..2^bits-1 的整数或等长 01 位串；未知、重名或非法取值＝整批拒绝。path 必须是当前打开的沙盒 .djs（根相对，没开先 host.openDoc）。返回 updated 与当前 inputs。沙盒独有。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '沙盒 .djs 根相对路径；必须等于当前打开文档' },
        inputs: { type: 'object', description: '输入 id 或唯一 label→取值的映射（如 {"dev1":1,"en":0}）；id 优先，重名 label 需改用 id；单位端口收 0/1，多位端口（bits>1）另收 0..2^bits-1 的整数或等长 01 位串；未知或非法取值整批拒绝' },
      },
      required: ['path', 'inputs'],
    },
    handler: async (_ctx, a) => pushSandboxObservation('sim.setInputs', 'simSetInputs', a),
  });

  registerTool({
    id: 'sim.readWave', title: '读沙盒仿真波形',
    description: '读当前沙盒电路的波形通道与最新采样（channels/sample），不推进时钟。path 必须是当前打开的沙盒 .djs（根相对）；不一致＝BAD_ARGS。沙盒独有：编译画布诚实拒。',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '沙盒 .djs 根相对路径；必须等于当前打开文档' },
      },
      required: ['path'],
    },
    handler: async (_ctx, a) => pushSandboxObservation('sim.readWave', 'simReadWave', a),
  });

  /* ============ R160 批次四 四-4c：project.doctor（L5 聚合——一枪"几处坏、各处哪坏、分别打哪颗"） ============ */

  registerTool({
    id: 'project.doctor', title: '工程语义体检（内核聚合）',
    description: 'L5：一枪回答"这份工程现在几处坏、各坏在哪、分别打哪颗修"——聚合层⛔ 第三把尺：'
      + 'missing＝collectInstanceHits 原样；unresolved＝各层表值经 readMetaAt+resolveLayerValue 折叠后现场核实（与 explain 终点同判据）；'
      + 'tables＝盘上 .verilogviz.json 逐份 parse/形状判；closure＝closureOf（缺省吃最近编译单 entry）；probe＝D1 闸前预演（⛔ 执行）。'
      + 'verdicts 按 error→warn→info 排序；**info 级默认收拢，deep:true 显式展**（裁决 §8.3）。宿主预算 60、帽 128KB（truncated+total）。幂等只读。',
    schema: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: '只体检这个目录子树（根相对；缺省全工程）' },
        probe: { type: 'string', description: '顺带预演一颗工具的闸（名字=sys.listTools；⛔ 执行＝零副作用）' },
        deep: { type: 'boolean', description: 'true＝展开 info 级读数（默认只 error/warn）' },
      },
    },
    handler: async (ctx, a, caller) => {
      const root = projectRoot(ctx);
      const dirF = a.dir ? relOrBadArgs(String(a.dir)) : '';
      const inDir = (relName: string) => !dirF || relName === dirF || relName.startsWith(`${dirF}/`);
      const HOST_CAP = 60;
      const store = new ProjectStore(vscodeFs(root), '@root');
      const [tree, sb] = await Promise.all([store.listTree(), store.listSandboxTree()]);
      const vfiles = tree.files.map((f) => f.name).filter(inDir);
      const dfiles = sb.files.map((f: { name: string }) => f.name).filter(inDir);

      // ① files 扫描：verilog 正则内核不抛（best-effort——语义发现住 bindings/closure 段，此栏对 .v 恒空＝如实）；
      //    .djs 的 parse 失败是有判据的（JSON.parse/cells 形状＝res.parseFile 同式）。
      const parseErrors: Array<{ path: string; msg: string; line: number | null }> = [];
      let djsScanned = 0;
      for (const name of dfiles) {
        if (djsScanned++ >= 300) break;
        refuseLinkRead(root, name, 'project.doctor');   // X22：批扫读面（try 外——⛔ 让闸拒折成一条 parseError）
        try {
          const pj = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(root, ...name.split('/')))));
          if (!Array.isArray(pj?.cells)) parseErrors.push({ path: name, msg: '顶层没有 cells 数组', line: null });
        } catch (e) { parseErrors.push({ path: name, msg: String((e as Error)?.message || e).slice(0, 160), line: null }); }
      }

      // ② tables：逐目录探 .verilogviz.json 原文（parse/形状判＝与各层 readMetaAt 容忍面互补——它吞的坏这里点名）
      const malformed: Array<{ path: string; why: string }> = [];
      const tableDirs = ['', ...await collectTableDirs(root, root.fsPath.replace(/[\\/]+$/, '').toLowerCase())];   // 根表''层与 tableDirsOf 同法（G1 扫描含根）
      for (const dirRel of tableDirs) {
        if (!inDir(dirRel ? `${dirRel}/x` : 'x')) continue;
        const uri = vscode.Uri.joinPath(root, ...(dirRel ? dirRel.split('/') : []), META_FILE);
        let raw: Uint8Array | null = null;
        try { raw = await vscode.workspace.fs.readFile(uri); } catch { continue; }   // 无表＝不是坏
        try {
          const meta = JSON.parse(new TextDecoder().decode(raw));
          if (!meta || typeof meta !== 'object') { malformed.push({ path: (dirRel ? dirRel + '/' : '') + META_FILE, why: '顶层不是对象' }); continue; }
          if (meta.circuits !== undefined && !Array.isArray(meta.circuits)) malformed.push({ path: (dirRel ? dirRel + '/' : '') + META_FILE, why: 'circuits 不是数组' });
          if (meta.bindings !== undefined && (typeof meta.bindings !== 'object' || meta.bindings === null || Array.isArray(meta.bindings))) malformed.push({ path: (dirRel ? dirRel + '/' : '') + META_FILE, why: 'bindings 不是对象' });
        } catch (e) { malformed.push({ path: (dirRel ? dirRel + '/' : '') + META_FILE, why: `JSON 解析失败：${String((e as Error)?.message || e).slice(0, 120)}` }); }
      }

      // ③ bindings 逐宿主（hosts＝.v∪.djs 名单，预算 60）：missing＝audit 内核；unresolved＝表值现核
      const hostsOut: Array<Record<string, unknown>> = [];
      let truncatedHosts = false;
      const hosts = [...vfiles, ...dfiles];
      for (const doc of hosts.slice(0, HOST_CAP)) {
        if (hosts.length > HOST_CAP) truncatedHosts = true;
        const misses = await collectInstanceHits(ctx, doc);
        const rec = await getAllBindings(ctx, doc);                       // 链折叠根相对生效表
        const unresolved: Array<{ key: string; value: string; why: string }> = [];
        for (const [k, v] of Object.entries(rec)) {                       // 生效值现场核实（文件在否/含不含该模块——explain 终点同款检查）
          const inst = k.includes('::') ? k.slice(k.lastIndexOf('::') + 2) : k;
          refuseLinkRead(root, String(v), 'project.doctor');   // X22：绑定值现核读面（try 外——⛔ 折成「指向的文件不存在」）
          try {
            const vu = vscode.Uri.joinPath(root, ...String(v).split('/'));
            const t = new TextDecoder().decode(await vscode.workspace.fs.readFile(vu));
            if (isVerilogPath(String(v))) {
              const mods = mainParse.parseVerilogModules(t);
              if (!mods.includes(inst)) unresolved.push({ key: k, value: String(v), why: `文件里没有模块「${inst}」（它定义的是：${mods.slice(0, 4).join('、') || '无'}）` });
            } else if (/\.(djs|gate)$/i.test(String(v))) {
              try { JSON.parse(t); } catch { unresolved.push({ key: k, value: String(v), why: '部件文件 JSON 解析失败' }); }
            }
          } catch { unresolved.push({ key: k, value: String(v), why: '指向的文件不存在' }); }
        }
        if (misses.length || unresolved.length) {
          hostsOut.push({ doc, missing: [...new Set(misses.map((h) => h.name))].slice(0, 30), unresolved: unresolved.slice(0, 20) });
        }
      }

      // ④ closure：显式 entry 或最近编译单（lastJobInfo）——无则如实 null
      let closure: Record<string, unknown> | null = null;
      const last = lastJobInfo();
      const closureEntry = last ? last.entry : '';   // §4.8：无显式入口参数——有最近编译单就顺检，没有如实 null
      if (closureEntry) {
        try {
          const job = await closureOf(ctx, argUri(closureEntry, projectRoot(ctx)));
          closure = { entry: closureEntry, ok: !(job.bindingErrors && job.bindingErrors.length), bindingErrors: job.bindingErrors ?? [] };
        } catch (e) { closure = { entry: closureEntry, ok: false, bindingErrors: [`闭包计算失败：${String((e as Error)?.message || e).slice(0, 160)}`] }; }
      } else closure = { entry: null, ok: true, bindingErrors: [] };

      // ⑤ probe＝D1 同一颗预演核（⛔ 执行）
      const probe = a.probe ? await probeToolNoExec(String(a.probe), ctx, caller) : null;

      // verdicts 聚合排序（B 码表在册，sev 三档；info 默认收拢只计数）——纯搬运，判据全来自上面各段。
      const verdicts: Array<Record<string, unknown>> = [];
      const info: Array<Record<string, unknown>> = [];
      for (const m of malformed) {
        verdicts.push({ id: 'B2', sev: 'error', what: '配置表坏了（整层失效）', where: m.path,
          nextTool: '(人类)在编辑器里改这份 json', nextArgs: m.why });
      }
      for (const pe of parseErrors) {
        verdicts.push({ id: 'B3', sev: 'error', what: '.djs 解析失败（画布会拒开）', where: pe.path,
          nextTool: 'res.parseFile', nextArgs: { path: pe.path } });
      }
      for (const h of hostsOut) {
        if ((h.missing as unknown[]).length) {
          verdicts.push({ id: 'B1', sev: 'error', what: `${(h.missing as unknown[]).length} 个子部件实例未录入绑定（R152 编译会拦）`, where: String(h.doc),
            nextTool: 'bindings.complete', nextArgs: { doc: String(h.doc) } });
        }
        for (const u of (h.unresolved as Array<Record<string, unknown>>)) {
          verdicts.push({ id: 'B4', sev: 'warn', what: `绑定记录对不上：${String(u.key)}→${String(u.value)}`, where: String(h.doc),
            nextTool: 'bindings.explain', nextArgs: { doc: String(h.doc), instance: String(u.key).includes('::') ? String(u.key).slice(String(u.key).lastIndexOf('::') + 2) : String(u.key) } });
        }
      }
      for (const be of ((closure?.bindingErrors as string[]) || []).slice(0, 30)) {
        verdicts.push({ id: 'B5', sev: 'error', what: be.slice(0, 200), where: String(closure?.entry ?? ''), nextTool: 'bindings.explain', nextArgs: be });
      }
      info.push({ id: 'I0', sev: 'info', what: `扫描面：verilog ${vfiles.length} 颗 / 沙盒 ${dfiles.length} 颗（宿主预算 ${HOST_CAP}${truncatedHosts ? '，超出未检——按 dir 分批' : ''}）` });
      for (const dirRel of tableDirs.filter(inDir0)) {
        info.push({ id: 'I1', sev: 'info', what: '目录层在场配置表', where: (dirRel ? dirRel + '/' : '') + META_FILE, nextTool: 'res.readBindingTables', nextArgs: { dir: dirRel } });
      }
      const sevRank: Record<string, number> = { error: 0, warn: 1, info: 2 };
      verdicts.sort((x, y) => sevRank[String(x.sev)] - sevRank[String(y.sev)]);
      let out: Record<string, any> = {
        files: { scanned: vfiles.length + Math.min(djsScanned, dfiles.length), parseErrors },
        bindings: { hosts: hostsOut, truncated: truncatedHosts },
        tables: { malformed },
        closure, probe,
        verdicts: a.deep === true ? [...verdicts, ...info] : verdicts,
        infoSuppressed: a.deep === true ? 0 : info.length,
      };
      out.total = out.verdicts.length;
      // R238／#170：旧形这一档三处不对——① `.length` 当字节（一句"128KB"实际放过 ~384KB 中文说明）；
      // ② 固定切 100 条**并不保证装得下**＝#114 那格同形（说明句承诺的帽⛔ 真绑住回包）；
      // ③ 句里那颗 `total=${j.length}B` 数的是字节却写作 total，而同一包里真有一颗 `total`＝条数。
      // 现在按字节二分"装得下的最多条数"，note 里说的形状＝交回的形状（`total` 仍是全量条数，⛔ 把截断当全貌）。
      const allVerdicts = out.verdicts as unknown[];
      // note／truncated **先进形状再量**：量的就是交回的那一份（旧形量完不带 note 的才补＝交回的比帽大）。
      const shaped = (n: number): Record<string, any> => ({
        ...out, verdicts: allVerdicts.slice(0, n), truncated: true,
        note: `verdicts 按 128KB 帽截到 ${n} 条（全量 ${out.total} 条——⛔ 当全貌；deep 与 dir 分批收敛）`,
      });
      if (jsonUtf8Bytes(shaped(allVerdicts.length)) > 131072) {
        let lo = 0; let hi = allVerdicts.length;
        while (lo < hi - 1) {
          const mid = Math.floor((lo + hi) / 2);
          if (jsonUtf8Bytes(shaped(mid)) <= 131072) lo = mid; else hi = mid;
        }
        out = shaped(lo);
      }
      return out;
      // inDir 的目录版谓词（dirRel ''＝根）
      function inDir0(dirRel: string): boolean { return !dirF || dirRel === dirF || dirRel.startsWith(`${dirF}/`) || dirF.startsWith(dirRel + '/'); }
      // D1 预演同一颗（本地函数直调；⛔ 执行——describeTool 同款零副作用）
      function probeToolNoExec(id: string, _c: typeof ctx, caller0: ToolCaller) {
        return probeTool(id, {}, { ...caller0 }, _c);
      }
    },
  });

  /* ============ circuits 族：部件/电路角色（显式取消名单在根表） ============ */

  registerTool({
    id: 'circuits.list', title: '读电路名单', description: '根表 circuits 显式名单（取消部件表）；名单外的 .djs 全是部件。幂等只读。',
    schema: { type: 'object', properties: {} },
    handler: async (ctx) => ({ circuits: [...await getCircuitsSet(ctx)].sort() }),
  });

  registerTool({
    id: 'circuits.toggle', title: '翻转部件角色', description: '名单有=当前电路 → 翻回部件；没有 → 标为电路（显式取消语义）。树/画布联动由宿主订阅完成。',
    schema: { type: 'object', properties: { uri: { type: 'string' } }, required: ['uri'] },
    handler: async (ctx, a) => {
      const uri = argUri(a.uri, projectRoot(ctx));
      await togglePartRole(ctx, uri);
      const isCircuit = (await getCircuitsSet(ctx)).has(pathRel(projectRoot(ctx), uri));
      broadcastBindingsChanged();
      return { isCircuit };
    },
  });

  /* ============ res 族：readResource（pull 式零副作用，圈死工程根） ============ */

  registerTool({
    id: 'res.readProjectFile', title: '读工程文件', description: '读工程根下的文本文件（sanitizeRel 拒 `..`/绝对路径穿越；>2MB 拒）。幂等只读。',
    schema: { type: 'object', properties: { path: { type: 'string', description: '根相对路径' } }, required: ['path'] },
    handler: async (ctx, a) => {
      // 错误契约 v2（R160 四-4）：这颗是"三码归位"的样板——穿越＝调用方写错（BAD_ARGS）、
      // 查无＝现场问题（NOT_FOUND）、过大＝目标问题（TOO_LARGE），⛔ 都挤进 HANDLER_ERROR 让 agent 猜。
      const rel = relOrBadArgs(String(a.path));   // 同款首刀并成一族一把尺（helper 见四-3 区头）
      // RT-21②：凭据档拒读（红队实证 .env/opencode.json 明文钥匙进回包）——判据/拒单住
      // credentialGuard（名单＝shared/credentialFiles.json 两壳同一张表）；**最前挡**（⛔ stat——
      // 大小也是信息）。handler 抛出走执行器统一 catch＝audit('error') 自带（拒读留审计）。
      const credSeg = credentialSegmentOf(rel);
      if (credSeg) throwCredentialRefused(rel, credSeg);
      const root = projectRoot(ctx);
      refuseLinkRead(root, rel, 'res.readProjectFile');   // X22：链接闸（凭据/词法闸拦不住链接路径——段名是干净的）
      const uri = vscode.Uri.joinPath(root, ...rel.split('/'));
      let st: { size: number; type?: number } | null = null;
      try { st = await vscode.workspace.fs.stat(uri); } catch { st = null; }
      if (!st) {
        throw new ToolError('NOT_FOUND', `[API_NOT_FOUND]「${rel}」查无此档`, '', 'res.listProject（.v/.sv/.vh）/ res.listSandbox（.djs）列在册名再打');
      }
      if ((st as { type?: number }).type === 2) {
        throw new ToolError('BAD_ARGS', `[API_BAD_ARGS]「${rel}」是目录不是文件`, '', '列目录内容＝res.listProject / res.listSandbox（按 dir 视野）');
      }
      // 错误契约 v2（R160 四-4）：过大拒读＝调用方问题不是工具炸——收编 TOO_LARGE 码（旧版裸 Error 会被
      //   执行器折成 HANDLER_ERROR，把"你塞了颗 5MB 的"读成"工具内部故障"，归责反向）。
      if (st.size > SOURCE_READ_CAP_BYTES) {   // 2026-11-07 反向自证扫查收获：旧形这里是一颗**字面抄本**（主人一改它静默漂）
        throw new ToolError('TOO_LARGE',
          `[API_TOO_LARGE] 文件过大（${st.size}B > 2MB）：⛔ 整读`, '',
          '按段/专用工具读：.v/.djs 语义看 res.parseFile（自带 256KB 帽截标），其余 res.listProject 定位后换小目标');
      }
      return { path: rel, size: st.size, content: new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)) };
    },
  });

  registerTool({
    id: 'res.listProject', title: '列编译域文件', description: '工程树（编译域 .v/.sv/.vh + 全量目录，跳过 node_modules/点开头；深度 16 护栏）。幂等只读。',
    schema: { type: 'object', properties: {} },
    handler: async (ctx) => {
      const t = await new ProjectStore(vscodeFs(projectRoot(ctx)), '@root').listTree();
      return { files: t.files.map((f) => ({ name: f.name, kb: Math.round(f.size / 102.4) / 10 })), folders: t.folders };
    },
  });

  registerTool({
    id: 'res.listSandbox', title: '列沙盒域文件', description: '工程树的沙盒那份（.djs）。幂等只读。',
    schema: { type: 'object', properties: {} },
    handler: async (ctx) => {
      const t = await new ProjectStore(vscodeFs(projectRoot(ctx)), '@root').listSandboxTree();
      return { files: t.files.map((f) => ({ name: f.name, kb: Math.round(f.size / 102.4) / 10 })), folders: t.folders };
    },
  });

  // N2（2026-11-04）：工程内全文搜索——语义正本＝桌面 `src-tauri/src/search.rs`（逐颗常量同值，
  // 对账钉＝tauriMirror 的 N2 格）。四预算任一咬下去即停且 `truncatedReason` 诚实点名
  // （⛔ 把"没搜完"演成"没有更多"）。点开头档/排除目录/二进制/超 2MB 档不进射程（search.rs 同族纪律）。
  registerTool({
    id: 'res.searchProject', title: '工程内全文搜索',
    description: '按字面量或正则搜全工程文本（caseSensitive/regex/wholeWord 三开关缺省关；查询帽 512 字符；命中 1000／含命中档 200／扫描档 20000／读 128MiB 四预算，truncatedReason 点名哪颗咬了；列＝1 起字符列。点开头档／node_modules 等排除目录／二进制／超 2MB 档不进射程；**凭据档〔.env/.npmrc/opencode.json/*.key/*.pem 族〕跳过不搜**——名单＝shared/credentialFiles.json）。幂等只读。',
    schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '查询串（字面量或 regex 开的正则；⛔ 空串）' },
        caseSensitive: { type: 'boolean', description: '大小写敏感（缺省 false）' },
        regex: { type: 'boolean', description: '按正则解（缺省 false＝字面量）' },
        wholeWord: { type: 'boolean', description: '全词匹配 \\b 包裹（缺省 false）' },
        // R456：桌面 search_at 一直在吃这两颗（glob 收窄扫描面），扩展壳此前连声明都没有＝
        // 同一颗工具两壳能力不对等。补齐实现在 searchProjectAt（判据＝shared/searchGlobs.ts）。
        include: { type: 'array', items: { type: 'string' }, description: '只扫这些 glob（** 跨目录，* 不跨 /）' },
        exclude: { type: 'array', items: { type: 'string' }, description: '跳过这些 glob' },
      },
      required: ['query'],
    },
    handler: async (ctx, a) => searchProjectAt(projectRoot(ctx), a),
  });

  /* ============ compile 族（只读分析；compileAndShow 的 UI 面仍在命令层） ============ */

  registerTool({
    id: 'compile.closure', title: '依赖闭包', description: '.v 入口的编译依赖闭包（拓扑文件名单+顶层模块）。R152 绑定权威：未显式绑定的实例进 bindingErrors（配套 bindings.set 补录）。幂等只读；⛔ 文件内容（大）。',
    schema: { type: 'object', properties: { uri: { type: 'string', description: '入口 .v（根相对或 fsPath）' } }, required: ['uri'] },
    handler: async (ctx, a) => {
      const uri = argUri(a.uri, projectRoot(ctx));
      // 2026-11-08 深测续扫 hunt：根外闸（⇔ 桌面 arg_uri_rel→api_rel 同码同域——桌面 schema 写明「工程内
      // fsPath」）。旧形根外 fsPath 照跑闭包：闭包读面圈在根内读不到它 ⇒ 回包 ok:true 却带
      // 「ENTRY_UNREADABLE 可能刚被改名或删掉」——文件明明在盘上＝把根外说成坏档（8bd289c 的 UI 面同族
      // 误导在 agent 面的那一半）。工程内 fsPath／根相对照走（schema 承诺的形⛔ 误伤）。
      const rel = rootRel(projectRoot(ctx), uri);
      if (rel.startsWith('..') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] compile.closure：入口在工程外（这颗只服务工程内源码——桌面 arg_uri_rel 同码同域）', '',
          '给工程内入口（res.listProject 列真名；fsPath 也须在工程内）；要分析工程外源码＝把它纳入工作区');
      }
      refuseLinkRead(projectRoot(ctx), rel, 'compile.closure');   // X22：入口读面（S1 词法半边之后的 junction 半边）；闭包内层读链＝共享 choke point（两壳人面编译同无闸，⛔ 在工具面拦人的编译流）
      const job = await closureOf(ctx, uri);
      return { topModule: job.topModule, files: job.files.map((f) => f.name), bindingErrors: job.bindingErrors ?? [] };
    },
  });

  /* ============ sys 族：discoverTools / readLogs / getStatus ============ */

  registerTool({
    id: 'sys.listTools', title: '工具发现', description: '§15 discoverTools：全部上账工具的 id/标题/描述/参数 schema/契约属性。agent 必须以它为准，⛔ 靠经验猜签名。',
    schema: { type: 'object', properties: {} },
    handler: async () => {
      const c = loadApiContract();
      const rows = listTools().map((tool) => {
        const ct = c.tools[tool.id];
        return {
          id: tool.id, title: t(tool.title), description: t(tool.description), schema: publishedToolSchema(tool.id, tool.schema),   // i18n：元数据渲染层翻译（数据存中文）
          perm: ct?.perm, sideEffects: ct?.sideEffects, surfaces: ct?.surfaces,
          requiresApproval: !!ct?.requiresApproval, ref: ct?.ref, since: ct?.since, returns: ct?.returns,   // R173②：回值形状给到 agent（⛔ 只长在文档里＝没人念的账）
          timeoutMs: ct?.timeoutMs, maxConcurrent: ct?.maxConcurrent,   // R208（#121）：折后旋钮交给 agent——桥那侧超时分档/并发帽吃这颗（⛔ 只做 describeTool 弱暴露）
          // 2026-11-07 块一：approvalWhen 在场＝本枪可能动态等人（工程外三档/降级警示卡）——桥的 30s
          // 默认窗盖不住人读卡的时间，标出来让 mcp-server.cjs 按审批窗等（桌面 tools_list_json 同标）。
          ...(tool.approvalWhen ? { dynamicApproval: true } : {}),
        };
      });
      // R198（#113）：这颗工具名在两壳回答**两个问题**（扩展壳＝契约全册，桌面桥＝它那张注册表）。
      // 旧版两壳都只交 `tools`，调用方拿到 8 颗会以为"这颗工程只有 8 颗工具"＝R172 那颗"帽咬了而那句不上屏"的 API 版。
      // ⇒ 交回 `total` ＋ `scope` 两颗键，让"这是全册还是本壳子集"在回包里就说清。
      return {
        apiVersion: c.apiVersion,
        surfacesGlobal: c.surfacesGlobal ?? {},
        tools: rows,
        total: rows.length,
        scope: 'contract',
        // #13 P3-b（B3/G1）：user 族单列一段（scope:'user-registry'，逐颗 origin:'user'）——⛔ 混进 tools/total
        // （smoke 名册与契约账钉的是内置面）；段恒在（空册＝空数组＋scope，agent 一眼分得开"厂制"与"自建"）。
        userRegistry: { scope: 'user-registry', tools: listUserTools() },
      };
    },
  });

  registerTool({
    id: 'sys.ping', title: '活体探针',
    description: 'L0 半毫秒探针：扩展活着没、activate 活到哪一步（检查点账，半活假象终结者）、MCP 桥听没听、挂了多久。零实参零副作用，agent 进门第一枪。',
    schema: { type: 'object', properties: {} },
    handler: async () => ({ alive: true, activation: activationSnapshot(), bridge: bridgeSnapshot() }),
  });

  registerTool({
    id: 'sys.getStatus', title: '宿主状态', description: '契约版本/调用面/工具账规模/工程根＋活体三格（activation 检查点/bridge 桥态/openDocs 活画布/lastCompile 最近编译单）。幂等只读。',
    schema: { type: 'object', properties: {} },
    handler: async (ctx) => {
      const c = loadApiContract();
      return {
        apiVersion: c.apiVersion,
        surfacesGlobal: c.surfacesGlobal ?? {},
        contractTools: Object.keys(c.tools).length,
        registeredTools: listTools().length,
        projectRoot: projectRoot(ctx).fsPath.replace(/\\/g, '/'),
        activation: activationSnapshot(),
        bridge: bridgeSnapshot(),
        openDocs: openDocsSnapshot(),
        lastCompile: lastJobInfo(),
      };
    },
  });

  registerTool({
    id: 'sys.ctxSnapshot', title: '宿主隐式态快照（如实转述）',
    description: 'L2「现场是什么」：活动编辑器/最后文本 uri/沙盒粘滞档/编译 Panel 与最近编译单/活画布清单/可见页签。'
      + '专治 P3（隐式上下文劫持族）：agent ⛔ 猜"现在是谁"——一切写操作的目标仍须显式实参，这颗只供**看见**。全字段可 null，null 也是真话。',
    schema: { type: 'object', properties: {} },
    handler: async (ctx) => {
      const ed = vscode.window.activeTextEditor;
      const sb = getActiveSandboxDocUri();
      const circuits = sb ? await getCircuitsSet(ctx) : new Set<string>();
      const norm = (u: vscode.Uri | undefined | null): string | null => (u ? u.fsPath.replace(/\\/g, '/') : null);
      const tg = (vscode.window as any).tabGroups;
      const visibleTabs = (tg?.all ?? []).flatMap((g: any) => g.tabs ?? []).map((t: any) => ({
        label: String(t.label ?? ''),
        kind: t.input?.viewType ? `custom:${t.input.viewType}` : (t.input?.uri ? 'editor' : 'other'),
        active: !!t.isActive,
      }));
      return {
        activeEditor: ed ? { path: norm(ed.document.uri), languageId: ed.document.languageId } : null,
        lastTextUri: norm(getLastTextUri()),
        // role 口径与沙盒树同一把尺：circuits 名单（根相对名）里有＝circuit，其余＝part（协议 v0.4 缺省语义）
        activeSandboxDoc: sb ? {
          name: norm(sb),
          role: circuits.has(rootRel(projectRoot(ctx), sb)) ? 'circuit' : 'part',
        } : null,
        compilePanel: { open: hostState.panelOpen, lastJob: lastJobInfo() },
        openDocs: openDocsSnapshot(),
        visibleTabs,
      };
    },
  });

  registerTool({
    id: 'sys.readAudit', title: '读调用审计', description: '§14/§15 readLogs：读 `.vv/audit/trace-YYYY-MM-DD.jsonl`（带连字符，与 apiAudit 落盘那颗串逐字一致）最近 N 行（缺省 50，帽 200）；未开户=空账。幂等只读。',
    schema: {
      type: 'object',
      properties: { date: { type: 'string', description: 'YYYY-MM-DD（缺省今天）。落盘名就是这颗串直接拼出来的，⛔ 另一种分隔——为免调用方猜，8 位纯数字（YYYYMMDD）也归一接受' }, limit: { type: 'number', description: '行数（缺省 50）' } },
    },
    handler: async (ctx, a) => readAuditDay(ctx, a.date, a.limit),
  });

  registerTool({
    id: 'sys.describeTool', title: '单颗工具深档（含闸门预演）',
    description: '深度 D1：一颗工具的**全部真相**＝registry 卡（标题/描述/参数 schema）+ 契约卡（perm/sideEffects/surfaces/ref/审批/since）+ 闸前预演（这一枪会不会被①②③④哪道拦、缺哪颗必填、哪颗实参类型不合）+ 该工具最近的审计行（带 traceId）。⛔ 执行 handler＝零副作用。agent ⛔ 靠真打一枪来试签名。',
    schema: {
      type: 'object',
      properties: {
        tool: { type: 'string', description: '工具 id 逐字（`fs.rename`／`host.getConfig`…）；rpc 的 method 名⛔ 裸写，要带 `host.` 前缀' },
        args: { type: 'object', description: '打算交的实参（只用于验必填在场与声明类型——#135 起与执行闸同尺；⛔ 落盘⛔ 执行）' },
        surface: { type: 'string', enum: ['ui', 'rpc', 'mcp', 'cli'], description: '按哪条端点判闸②（缺省＝调用方自己那条）。诊断工具挂在所有端点上，所以从 agent 线问"画布那条线通不通"是正当问题' },
        subject: { type: 'string', description: '按哪个身份判闸③（缺省＝调用方自己）。⛔ 绕闸通道：只回一份判断，⛔ 执行' },
      },
      required: ['tool'],
    },
    handler: async (ctx, a, caller) => {
      const id = String(a.tool ?? '');
      const probeArgs = (a.args && typeof a.args === 'object') ? a.args as Record<string, unknown> : {};
      const tgt = targetCaller(a, caller);
      const gates = await probeTool(id, probeArgs, tgt.probe, ctx);
      const c = loadApiContract();
      const def = getTool(id);
      const ct = c.tools[id];
      const ref = ct?.ref ?? id;
      // 最近 5 行按 `ref` 聚合（账本的正本读法）：⛔ 用 `tool`——拒单那几行 `tool` 是 null（⛔ 存在的工具⛔ 名字上账）。
      const day = await readAuditDay(ctx, undefined, AUDIT_CAP);
      const recent = day.lines.filter((l) => l && l.ref === ref).slice(-5)
        .map((l) => ({ ts: l.ts, verdict: l.verdict, subject: l.subject, channel: l.channel, ms: l.ms, note: l.note, traceId: l.traceId }));
      return {
        tool: id, ref,
        asked: { surface: gates.surface, subject: gates.subject, askedSurface: tgt.askedSurface, surfaceFallback: tgt.surfaceFallback },
        caller: { subject: caller.subject, surface: caller.surface, interactive: caller.interactive },
        card: def ? { id: def.id, title: t(def.title), description: t(def.description), schema: publishedToolSchema(def.id, def.schema) } : null,   // i18n：元数据渲染层翻译
        contract: ct ? { perm: ct.perm, sideEffects: ct.sideEffects, surfaces: ct.surfaces, ref: ct.ref, requiresApproval: !!ct.requiresApproval, idempotent: ct.idempotent === true, since: ct.since ?? null, returns: ct.returns } : null,
        gates, recent,
        auditDate: day.date, auditExists: day.exists,
      };
    },
  });

  registerTool({
    id: 'sys.selfCheck', title: '调用层自检（agent 进门第一枪）',
    description: '深度 D2：一枪回答"这套 API 现在能不能用、哪道闸在拦、拦了去哪查"——生效契约规模与调用面开关、registry∧契约**双向**漂移、工程覆盖 `.vv/api.json` 载入结果与被拒原因、授权档案在不在跑及其告警、审计通道三张脸（未开户/仍在缓冲/日文件为空）＋当日 verdict 统计与最近拒单（含 traceId）。可选 `probe` 顺带预演一颗工具。⛔ 任何写操作。',
    schema: {
      type: 'object',
      properties: {
        probe: {
          type: 'object',
          description: '闸前预演一颗（与 sys.describeTool 同一把尺）；给了就顺带答"这颗我现在能打吗"',
          properties: {
            tool: { type: 'string' }, args: { type: 'object' },
            surface: { type: 'string', enum: ['ui', 'rpc', 'mcp', 'cli'], description: '按哪条端点判（缺省＝调用方自己那条）' },
            subject: { type: 'string', description: '按哪个身份判闸③（缺省＝调用方自己）' },
          },
          required: ['tool'],
        },
      },
    },
    handler: async (ctx, a, caller) => {
      const c = loadApiContract();
      const ids = listTools().map((t) => t.id);
      const contractIds = Object.keys(c.tools);
      // 漂移分两颗，⛔ 合成一颗喊"有问题"：registeredOffContract＝契约在说谎（闸①当场拒，真故障）；
      // pendingHandlers＝契约上了账而 handler 还没收编（文档挂账清单，系统照常可用）。
      // R344（用户硬尺②）分岔登记：契约里 host.agentConfig／host.agentRun 两颗是**桌面独有**面
      // （桌面 gate_rpc 运行时真吃契约那两行），扩展壳有意⛔ 设 handler——它们⛔ 是「挂账待收编」
      // （挂账＝文档欠账而系统照常可用；这两颗在扩展壳是永久有意缺席，报进 pendingHandlers＝永远响的假告警）。
      // 这颗册与 tauriMirror ①／argTypesRoster／vscodeShell 三处测试的 DESK_ONLY_RPC 同一颗，⛔ 静默。
      const DESK_ONLY_TOOLS = new Set(['host.agentConfig', 'host.agentRun']);
      const drift = {
        registeredOffContract: ids.filter((i) => !c.tools[i]),
        pendingHandlers: contractIds.filter((i) => !getTool(i) && !DESK_ONLY_TOOLS.has(i)),
      };
      const override = apiOverrideSnapshot();
      const grants = grantsSnapshot();
      const ch = await auditChannelState(ctx);
      const day = await readAuditFile(ctx, auditDay());   // 统计吃整档（⛔ 走 agent 那颗 200 行帽）
      const byVerdict: Record<string, number> = {};
      // R184：日档里那颗 `audit.roll` 是**记账行**（滚动标记），⛔ 混进"这次调用结果"的统计，
      // 也⛔ 出现在"最近拒单"里——它既⛔ 一次调用，也不属于 verdict 那七值。
      const calls = day.all.filter((l) => l && l.ref !== AUDIT_ROLL_REF);
      for (const l of calls) if (l && typeof l.verdict === 'string') byVerdict[l.verdict] = (byVerdict[l.verdict] ?? 0) + 1;
      const denials = calls.filter((l) => l && l.verdict && l.verdict !== 'auto' && l.verdict !== 'approved').slice(-5)
        .map((l) => ({ ts: l.ts, ref: l.ref, verdict: l.verdict, subject: l.subject, channel: l.channel, note: l.note, traceId: l.traceId }));
      const findings = [
        ...drift.registeredOffContract.map((i) => `registry 有 handler 而契约⛔ 上账：${i}（闸①会以 not-registered 拒这颗）`),
        ...override.rejects.map((r) => `工程 .vv/api.json：${r}`),
        ...grants.notes.map((n) => `授权档案 .vv/api.grants.json：${n}`),
        // R434／#204：在场而读不动＝第三种下落，⛔ 再折成"没那份档"。自检必须替用户喊出"这轮你写的⛔ 生效"。
        ...(override.readError ? [`工程 .vv/api.json 读不出来（${override.readError}）＝这一枪按默认账走：工程写下的收窄⛔ 生效`] : []),
        ...(grants.readError ? [`授权档案 .vv/api.grants.json 读不出来（${grants.readError}）＝这一枪当作没有档案闸：工程写下的授权⛔ 生效`] : []),
        ...(!ch.ready ? ['审计通道未开户（工程⛔ `.vv/`）＝调用不留账，事后无从查证'] : []),
        // Workspace Trust（2026-11-08 hunt）：D2 自检是 agent 的「哪道闸在拦」第一枪——受限模式下写面/
        // 执行面被拦这件事必须在这里先说（⛔ 真打一枪撞 BAD_REQUEST 才知道）；桌面无此概念＝扩展壳特有维（在册）。
        ...(!vscode.workspace.isTrusted ? ['工作区未受信任（受限模式）＝写面与执行面拦下（只读面照常；信任此工作区后重试，或先打 sys.describeTool 预演）'] : []),
        ...(ch.pending ? [`审计缓冲中 ${ch.pending} 行未落盘（催一下：verilogViz.auditFlush）`] : []),
        ...(ch.lost ? [`审计丢账 ${ch.lost} 行（最近一次：${ch.lastError ?? '日档滚动超帽，最旧的一些行已被裁掉'}）＝账上少了⛔ 等于没发生过`] : []),
      ];
      const probe = a.probe && typeof a.probe === 'object' ? a.probe as { tool?: string; args?: Record<string, unknown>; surface?: string; subject?: string } : undefined;
      return {
        apiVersion: c.apiVersion, schemaVersion: c.schemaVersion ?? null,
        surfacesGlobal: c.surfacesGlobal ?? {},
        contractTools: contractIds.length, registeredTools: ids.length,
        drift, override, grants, audit: { ready: ch.ready, pending: ch.pending, date: day.date, exists: day.exists, total: day.all.length, byVerdict, denials, lost: ch.lost, lastError: ch.lastError },
        caller: { subject: caller.subject, surface: caller.surface, interactive: caller.interactive },
        // verdict 只由**真故障**决定：缓冲/未收编都只是状态，把它们混进"坏了"会让这颗永远响、永远没人看。
        // 受限模式进 attention（2026-11-08 hunt）：写面/执行面整族被拦＝「这套 API 现在能不能用」的真答案，
        // 报 ready＝把「写不了」说成没事（R184 同族谎）；它是环境态不是噪音（每会话稳定，⛔ 抖）。
        verdict: (drift.registeredOffContract.length || override.rejects.length || grants.notes.length || !!override.readError || !!grants.readError || !ch.ready || ch.lost > 0 || !vscode.workspace.isTrusted) ? 'attention' : 'ready',
        findings,
        ...(probe ? { probe: await probeTool(String(probe.tool ?? ''), probe.args ?? {}, targetCaller(probe, caller).probe, ctx) } : {}),
      };
    },
  });
}

/* ============================================================================
 * N2（2026-11-04）：`res.searchProject` 实装——语义正本＝桌面 `src-tauri/src/search.rs`。
 * 常量与 Rust **逐字同值**（对账钉＝tauriMirror 的 N2 格，⛔ 这里改数不改那边）。
 * 已知差异（诚实挂账，⛔ 装对齐）：JS RegExp 是回溯引擎，Rust 用的是线性时间 NFA——
 * 病态模式（如 `(a+)+b`）在 JS 侧有 ReDoS 面。缓释＝查询帽 512＋逐行匹配（爆炸半径
 * 压到单行长度）；硬防需 worker 超时，本批未做。
 * ==========================================================================*/
const SEARCH_MATCH_CAP = 1000;
const SEARCH_FILE_CAP = 200;
const SEARCH_LINE_MATCHES_CAP = 32;
const SEARCH_LINE_CHARS_CAP = 400;
const SEARCH_QUERY_MAX_CHARS = 512;
const SEARCH_SCAN_FILES_CAP = 20000;
const SEARCH_SCAN_BYTES_CAP = 128 * 1024 * 1024;
const SEARCH_FILE_BYTES_CAP = 2 * 1024 * 1024;
const SEARCH_DEPTH = 9;   // SCAN_DEPTH 同数（shared/projectScan）

export type SearchTruncatedReason = 'match' | 'file' | 'scan' | 'bytes' | null;

/** 字面量⇒正则转义（Rust `regex::escape` 同款语义：字面量与正则同一条引擎腿）。 */
function escapeRegExpLit(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** 编译查询。大小写＝flag（JS 引擎的 Unicode 折叠，与 Rust case_insensitive 同族）；
 *  全词＝\b(?:…)\b 包裹（与 VS Code「全词」同款 \b 语义，两端非词字符时永不匹配＝诚实边角）。 */
function buildSearchMatcher(query: string, regexOn: boolean, caseSensitive: boolean, wholeWord: boolean): RegExp {
  const core = regexOn ? query : escapeRegExpLit(query);
  const pat = wholeWord ? `\\b(?:${core})\\b` : core;
  try {
    return new RegExp(pat, caseSensitive ? 'g' : 'gi');
  } catch (e) {
    throw new ToolError('BAD_REQUEST', `[API_BAD_REQUEST] res.searchProject 的模式编译失败：${String(e instanceof Error ? e.message : e).slice(0, 200)}`, '',
      '检查正则写法；想搜字面量就把 regex 关掉');
  }
}

/** 走树收集候选（与 Rust walk_files 同构：深度帽 9／扫描档帽 20000，两颗帽咬下去都诚实置旗）。 */
async function walkSearchFiles(root: vscode.Uri): Promise<{ files: string[]; scanCapped: boolean }> {
  const out: string[] = [];
  let scanCapped = false;
  const walk = async (dir: vscode.Uri, prefix: string, depth: number): Promise<void> => {
    if (depth === 0 || out.length >= SEARCH_SCAN_FILES_CAP) {
      if (out.length >= SEARCH_SCAN_FILES_CAP) { scanCapped = true; return; }
      // 深度帽咬下去也要诚实（Rust P5 同款）：目录里还有射程内内容才置旗，空走不算截断
      let entries: [string, number][] = [];
      try { entries = await vscode.workspace.fs.readDirectory(dir); } catch { entries = []; }
      if (entries.some(([name, ty]) => ty === vscode.FileType.Directory ? !isExcludedDirName(name) : (ty === vscode.FileType.File && !name.startsWith('.')))) scanCapped = true;
      return;
    }
    let entries: [string, number][];
    try { entries = await vscode.workspace.fs.readDirectory(dir); } catch { return; }   // 读不开的目录跳过（scan_in 同口径）
    entries = [...entries].sort((a, b) => a[0].localeCompare(b[0]));   // 确定性序（readdir 顺序不保证）
    for (const [name, ty] of entries) {
      if (out.length >= SEARCH_SCAN_FILES_CAP) { scanCapped = true; return; }
      const rel = prefix + name;
      if (ty === vscode.FileType.Directory) {
        if (!isExcludedDirName(name)) await walk(vscode.Uri.joinPath(dir, name), `${rel}/`, depth - 1);
      } else if (ty === vscode.FileType.File && !name.startsWith('.')) {
        out.push(rel);   // 点开头档不进射程（ripgrep/VS Code 缺省口径——顺带堵住 .env 那族泄密面）
      }
      // 其他 FileType（symlink 等）＝跳过不跟（childrenOf 纪律，⛔ 顺链接爬出工程根）
    }
  };
  await walk(root, '', SEARCH_DEPTH);
  out.sort();
  return { files: out, scanCapped };
}

/** 搜一颗文件；null＝跳读（超帽/二进制/读不动/零命中）。budget.bytes 由调用方累计。 */
async function scanSearchFile(root: vscode.Uri, rel: string, re: RegExp, matchCapLeft: number, budget: { bytes: number }): Promise<{ hits: Array<Record<string, unknown>>; used: number } | null> {
  const uri = vscode.Uri.joinPath(root, ...rel.split('/'));
  let st: { size: number } | null = null;
  try { st = await vscode.workspace.fs.stat(uri); } catch { st = null; }
  if (!st || st.size > SEARCH_FILE_BYTES_CAP) return null;   // 超 2MB 跳读（SOURCE_READ_CAP 同值）
  let bytes: Uint8Array;
  try { bytes = await vscode.workspace.fs.readFile(uri); } catch { return null; }
  budget.bytes += bytes.byteLength;
  if (bytes.subarray(0, Math.min(8192, bytes.byteLength)).includes(0)) return null;   // 二进制探针：前 8KB 见 NUL（readAnyText 同判据）
  const content = new TextDecoder().decode(bytes);
  const hits: Array<Record<string, unknown>> = [];
  let used = 0;
  const lines = content.split(/\r\n|\n|\r/);   // Rust lines() 同口径
  for (let idx = 0; idx < lines.length && used < matchCapLeft; idx++) {
    const line = lines[idx];
    re.lastIndex = 0;
    let inLine = 0;
    let m: RegExpExecArray | null;
    while (inLine < SEARCH_LINE_MATCHES_CAP && used < matchCapLeft && (m = re.exec(line)) !== null) {
      inLine++; used++;
      // 列＝1 起**字符**列（码点，与 Rust chars().count() 同义；⛔ 字节列——CJK 正文里字节列会把高亮指歪）
      const col = [...line.slice(0, m.index)].length + 1;
      const len = [...m[0]].length;
      const chars = [...line];
      const textTruncated = chars.length > SEARCH_LINE_CHARS_CAP;
      hits.push({ line: idx + 1, col, len, text: textTruncated ? chars.slice(0, SEARCH_LINE_CHARS_CAP).join('') : line, textTruncated });
      if (m[0] === '') re.lastIndex++;   // 零宽匹配防死循环（Rust find_iter 自动推进的对应物）
    }
  }
  return hits.length ? { hits, used } : null;
}

/** 实装主体（handler 与测试共用）。回包形状与 search.rs 逐键对齐。 */
export async function searchProjectAt(root: vscode.Uri, a: Record<string, unknown>): Promise<{ results: Array<Record<string, unknown>>; matchCount: number; truncated: boolean; truncatedReason: SearchTruncatedReason; scannedFiles: number }> {
  const q = a.query;
  if (typeof q !== 'string') {
    throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] res.searchProject 的 query 要字符串', '', '给 {query:"adder"}；要清单走 res.listProject');
  }
  if (!q) {
    throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] res.searchProject 的 query 是空串（空查询命中一切＝把整仓灌回通道）', '', '要清单走 res.listProject；搜索给至少一个字符');
  }
  if ([...q].length > SEARCH_QUERY_MAX_CHARS) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] res.searchProject 的 query 超过 ${SEARCH_QUERY_MAX_CHARS} 字符（查询长度帽）`, '', '缩短查询串；大段特征拆几枪搜');
  }
  const boolArg = (k: string): boolean => {
    const v = a[k];
    if (v === undefined) return false;
    if (typeof v !== 'boolean') throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] res.searchProject 的 ${k} 要布尔`, '', '布尔开关给 true/false');
    return v;
  };
  const re = buildSearchMatcher(q, boolArg('regex'), boolArg('caseSensitive'), boolArg('wholeWord'));
  // R456：include/exclude 两壳同形——走树后、读字节前过滤（与桌面 search.rs::apply_globs 同位），
  // 逐段支（模式不含 /）与全路径支同吃 shared/searchGlobs.ts 一颗判据。
  const globsOf = (k: string): string[] => {
    const v = a[k];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
      throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] res.searchProject 的 ${k} 要字符串数组（glob 模式）`, '',
        '给 ["src/**/*.v"] 这样的数组；不要给单个字符串');
    }
    return v as string[];
  };
  const include = globsOf('include');
  const exclude = globsOf('exclude');
  const walked = await walkSearchFiles(root);
  const files = walked.files.filter((rel) => globAllows(rel, include, exclude));
  const scanCapped = walked.scanCapped;
  const results: Array<Record<string, unknown>> = [];
  let totalHits = 0;
  let scanned = 0;
  let reason: SearchTruncatedReason = null;
  const budget = { bytes: 0 };
  for (const rel of files) {
    if (totalHits >= SEARCH_MATCH_CAP) { reason = 'match'; break; }
    if (budget.bytes >= SEARCH_SCAN_BYTES_CAP) { reason = 'bytes'; break; }
    // RT-21②：凭据档跳过（⛔ 读⛔ 计 scanned——内容绝不进回包；闸的常态＝description 写明，
    //  ⛔ truncatedReason 族〔那是预算异常注——跳过凭据不是异常〕；回包形状对齐 search.rs ⛔ 动）。
    if (isCredentialPath(rel)) continue;
    scanned++;
    const got = await scanSearchFile(root, rel, re, SEARCH_MATCH_CAP - totalHits, budget);
    if (got) {
      if (results.length >= SEARCH_FILE_CAP) { reason = 'file'; break; }
      totalHits += got.used;
      results.push({ file: rel, hits: got.hits });
    }
  }
  if (!reason && scanCapped) reason = 'scan';
  if (!reason && totalHits >= SEARCH_MATCH_CAP) reason = 'match';
  return { results, matchCount: totalHits, truncated: reason !== null, truncatedReason: reason, scannedFiles: scanned };
}
