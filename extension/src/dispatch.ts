// dispatch：webview → 宿主能力的唯一路由（**闸与账都在 executeTool**，本文件只余名册与实现体）。
// RPC 面**现读 24 颗**（正本＝下面那颗 `RPC_METHODS`）：文件 CRUD/配置文件/剪贴板那批
// 随旧 React UI 一起退役——文件管理归原生 Explorer 与我们的两颗树，配置归
// contributes.configuration，画布要的文件内容由宿主**推**（compile/doc init）。
// ⚠ 颗数是**对账锁**的结果不是抄的：`vscodeShell.test` 三向钉死——「契约 vv-api.defaults 的 rpc 投影
// == RPC_METHODS」「RPC_METHODS == 前端 vscodeHost 真在调的方法」「RPC_METHODS == dispatchCore 的 case 表」
// （漏登/幽灵/死码都红，且都读源码文本、⛔ 等运行期），所以加一颗方法要三处一起齐。
// Panel（verilogVisualizer）与 custom editor（verilogViz.doc）两条装载线共用这一份。
import * as vscode from 'vscode';
import type { FsLike } from './projectStore';
import { sanitizeRel } from './projectStore';   // R433：调用方**指名**路径的那几臂共用的拒绝主人（⇔ Rust `api_rel`）
import { getAllBindings, setDocBindings, ensureDirsMeta, setBindingInDir } from './sandboxFiles';
import { configRoot, projectRoot } from './projectRootDomain';   // R434：根那颗主人搬出本档（执行器也要吃同一颗，静态边拉回来＝成环）
import { executeTool, getTool, pendingApprovalCount, registerTool, ToolError, type ToolCaller, type ToolSchema } from './toolRegistry';
import { apiOverrideSnapshot, loadApiContract } from './apiSurface';
import { grantsRoster } from './apiGrants';   // 束2／#116：姿态那颗读数要问档案闸③现在在不在跑
import { writeSourceText, TEXT_WRITE_CAP } from './toolsFs';   // R515 M1：TEXT_WRITE_CAP＝2MB 写帽单源（fs 写族那颗的 export 版消费）
import { uniqueName } from './naming';
import { refuseExcludedDirsRel } from './examples';   // R515 M1：免卡导出臂的完整性目录闸（与 fs 写族同一颗主人）
import { detectLinkEscape, escapeWhy } from './linkEscape';   // R515 M1：免卡导出臂的 junction 闸（写面判据，⇔ 桌面 save_export_at 的 refuse_link_escape）
import { rootRel, isBindingTargetValue, SOURCE_READ_CAP_BYTES, walkProjectRels } from './verilogDomain';
import type { WriteReview } from '../../shared/writeReview';
import { VERILOG_EXT, SANDBOX_EXT } from '../../shared/verilogDomain';
import { capInfo } from '../../shared/projectScan';
import { foldVVSettings, validateVVWrite, VV_SPECS, VV_WRITEABLE } from '../../shared/hostConfig';
import { parseJsonc } from '../../shared/jsonc';   // R262／#158：那份档的格式主人（与桌面 Rust `strip_jsonc` 成对判）
import { withPartialWrite } from '../../shared/partialWriteFacts';   // R291：批次写面中途坏时那句落点事实（桌面镜像＝`partial_write.rs`，成对判据同一张夹具）
// R344（用户硬尺②）：`./agentRuntime` 的 import 随扩展侧 agent 运行时整颗摘除——扩展⛔ 自带 AI 引擎，
// agent 面只在桌面壳（`agent.rs`）；外部 agent 走 MCP 桥（`mcpBridge.ts`／`mcp/mcp-server.cjs`，与运行时零耦合）。
// 同批：`auditToolCall` 的 import 随 agentRun 臂摘除（它在本档的唯一用点就是那一臂的 posture 行）。
import { writeWithSnapshotFs } from './snapshots';   // R280／#179
import { listSnapshotVersions, restoreSnapshot, restoreDiffPreview } from './rollback';   // R289／#191 消费端（两壳同名臂）；R503：restoreDiffPreview＝回退卡 diff 预览

/** Problems 面板接管：webview 编译后经 publishProblems 落到这里。
 *  ⚠ **惰性创建**：extensionHost.test 的 vscode 桩没有 createDiagnosticCollection/
 *  createOutputChannel，模块加载期求值会当场炸（host.ts 文件头"形状 1"同族教训）——
 *  必须等 activate 期（桩已就位）后首次使用时才建。 */
let diagnostics: vscode.DiagnosticCollection | undefined;
let output: vscode.OutputChannel | undefined;

/** R212·§4#2 收尾（一键开目录）：最近一次**人面**导出的落点（绝对路径）。
 *  只有 `saveExportFile` 的**交互臂**写盘成功那一刻写它（agent 臂⛔ 写——两壳同尺：
 *  按钮只长在导出成功的告示条上，agent 的导出没有那条告示条）；`revealLastExport` 只认这一颗。 */
let lastExportLanding: string | undefined;
/** R324／#193①：两壳成对尺的案间隔离钩——`revealLastExport` 空态案要在「本会话还没导出过」那格起打，
 *  而上一颗案的人面导出刚写进这颗模块态（真宿主里＝一颗窗口一份态，测试里＝逐案清回初始）。 */
export function __resetLastExportForTest(): void { lastExportLanding = undefined; }
function diag(): vscode.DiagnosticCollection { return (diagnostics ??= vscode.languages.createDiagnosticCollection('Verilog Viz')); }
function out(): vscode.OutputChannel { return (output ??= vscode.window.createOutputChannel('Verilog Visualizer')); }

/** #13 P3-c：装载期日志口（user.* 启动装载的 skipped 逐颗落这——OutputChannel 唯一主人是那颗 `out()`）。 */
export function appendHostLog(line: string): void { out().append(line.endsWith('\n') ? line : `${line}\n`); }

/** `workspace.fs` 的各方法回的是 `Thenable`（不是 Promise）⇒ 必须 await 一次再回，
 *  ⛔ 用 `as any`/`as unknown as Promise` 把类型糊过去（那会让 ProjectStore 里的 try/catch 收不到 rejection） */
const then = <T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> =>
  new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));

/**
 * 工程根与配置家＝主人搬进 `projectRootDomain.ts`（R434），这里原样 re-export＝十二处既有调用点一字不动。
 * 为什么非搬不可：那颗执行器 `toolRegistry` 也要吃同一颗根（审计那行的"受力路径"那句），而本档**静态**
 * import 了它——反着再拉一条静态边＝成环（本档给 `apiAudit` 走动态 import 那条先例就是这条规矩）。
 */
export { configRoot, projectRoot };

/** `workspace.fs` → 我们的 `FsLike`（字符串路径以 `@root` 打头，落回 Uri）
 *
 * R276／#179：这颗是扩展壳**唯一**那颗写盘进路主人。旧形 `extension/src/extension.ts` 另抄了一份逐字相同的
 * `vscodeFsLike`（名册量到＝"同一形状各挂一条线"）⇒ 回退网照一处挂会漏掉另一处，同批摘掉那份抄件。
 * ⚠ 这一颗只覆盖"经 `FsLike` 落盘"那一族；`dispatch`/`extension` 里还有几处直接 `workspace.fs.writeFile` 的
 *   写面（各档按自己的落点写），射程的颗数与落点一律由 `tests/unit/writeSites.test.ts` 现算（⛔ 在这里手抄）。
 */
export function vscodeFs(rootUri: vscode.Uri): FsLike {
  const toUri = (abs: string) => {
    const rel = abs.startsWith('@root') ? abs.slice('@root'.length).replace(/^\/+/, '') : abs;
    return rel ? vscode.Uri.joinPath(rootUri, ...rel.split('/')) : rootUri;
  };
  // Thenable → Promise 的转换统一用文件顶那把 `then`（⛔ 在这里再写一份）
  return {
    readFile: (p) => then(vscode.workspace.fs.readFile(toUri(p))),
    // R280／#179：回退网挂在进路上＝一颗盖所有读者（桌面 write_with_snapshot 同位；四步语义见 snapshots.ts 头）。
    writeFile: async (p, d) => { await writeWithSnapshotFs(toUri(p), d); },
    createDir: async (p) => { await then(vscode.workspace.fs.createDirectory(toUri(p))); },
    remove: async (p, recursive) => { await then(vscode.workspace.fs.delete(toUri(p), { recursive, useTrash: false })); },
    rename: async (from, to) => { await then(vscode.workspace.fs.rename(toUri(from), toUri(to), { overwrite: false })); },
    copy: async (from, to) => { await then(vscode.workspace.fs.copy(toUri(from), toUri(to), { overwrite: true })); },
    stat: async (p) => {
      try {
        const s = await vscode.workspace.fs.stat(toUri(p));
        return { type: s.type === vscode.FileType.Directory ? 'dir' : 'file', size: s.size, mtimeMs: s.mtime };
      } catch { return null; }
    },
    readDir: async (p) => {
      try {
        const entries = await vscode.workspace.fs.readDirectory(toUri(p));
        // X4：符号链接带 'link' 记号（与 extension.vscodeFsLike 同口径；walk 侧目录软链整支跳过）
        const kind = (t: number): 'file' | 'dir' | 'link' =>
          (t & vscode.FileType.SymbolicLink) ? 'link' : t === vscode.FileType.Directory ? 'dir' : 'file';
        return entries.map(([name, type]) => ({ name, type: kind(type) }));
      } catch { return []; }
    },
  };
}

/** 按后缀给对话框配过滤器（当年 Tauri 侧同一件事是按 defaultName 后缀做的，形状照搬） */
function filtersFor(name: string): Record<string, string[]> | undefined {
  const ext = String(name).split('.').pop()?.toLowerCase();
  if (!ext) return undefined;
  const map: Record<string, string> = { svg: 'SVG 图片', json: 'JSON', v: 'Verilog', djs: 'Verilog 电路文档' };
  return { [map[ext] || ext.toUpperCase()]: [ext] };
}

/* ============ 活 webview 登记（配置变化要全量广播） ============ */
const sinks = new Set<vscode.Webview>();
export function registerWebviewSink(webview: vscode.Webview): void { sinks.add(webview); }
export function unregisterWebviewSink(webview: vscode.Webview): void { sinks.delete(webview); }
/** 设置改了 → 所有活画布各自 patch 自己的 settingsStore（CanvasApp/DocApp 认得这条） */
export function broadcastConfigChanged(): void {
  for (const w of sinks) void w.postMessage({ vvh: 'push', op: 'configChanged' });
}
/** `.verilogviz.json` 变了（手编/watcher 或 setBinding 写盘）→ 活画布重读绑定（R137 手改即生效）。 */
export function broadcastBindingsChanged(): void {
  for (const w of sinks) void w.postMessage({ vvh: 'push', op: 'bindingsChanged' });
}
/** 写后审阅面只递事实；某扇画布关闭／投递失败不能改写已成功的工具结果，也不能挡住其余画布。 */
export async function broadcastWriteReview(review: WriteReview): Promise<void> {
  await Promise.all([...sinks].map(async (w) => {
    try { await w.postMessage({ vvh: 'push', op: 'writeReview', event: review }); } catch { /* 单画布投递失败 */ }
  }));
}

/* R344（用户硬尺②）：`broadcastAgentEvent`（agent 子进程流事件 → 画布）随扩展侧 agent 运行时整颗摘除——
   扩展壳⛔ 自带 AI 交流框，agent 事件流只在桌面壳有主人（`agent.rs` 自己推 op:'agent'）。 */

/* ============ 六颗能力 ============ */

/** 相对名消毒（⛔ `..`/绝对路径逃逸/Windows 非法字符），返回 '/' 分隔的干净相对名 */
function sanitizeRelName(raw: unknown, fallback: string): string {
  const segs = String(raw ?? fallback)
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((s) => s && s !== '.' && s !== '..')
    .map((s) => s.replace(/[*?"<>|:]/g, '_'));
  return segs.join('/') || fallback;
}

// ── 协议 §9.4/§9.5：RPC 面＝统一执行器的一条投影（阶段三第一刀，卷六十二遗留①）────────────
// 修前的形状：`dispatch` 自己带一份四闸（surfaces→grants→HITL）＋一层审计壳，
// 与 `executeTool` 那份是**两套并行实现**——同一句"谁能调用什么"有两个主人，
// 两边各修各的：RPC 侧⛔ 实参必填检查、审计 subject 写成通道名、"approved" 由契约反推而⛔ 真审批。
// 现在：本文件只留**名册 + 实现体**，闸与账全部归 `toolRegistry.executeTool`（唯一执行入口）。
// 名册这颗 `RPC_METHODS` 是 rpc 面的身份清单正本：`registerRpcTools` 按它上账（运行时活着的用途），
// 对账锁（vscodeShell）拿它与契约的 rpc 投影双向比（⛔ 一份"只为文档存在"的死名单）。
// ⛔ 在 `dispatch` 里再拿它挡一次幽灵 method：前置抛错会绕过账本（见下面那句注释）。
export const RPC_METHODS = [
  'getConfig', 'updateConfig', 'saveExportFile', 'publishProblems', 'appendOutput', 'copyToSandbox',
  'importLegacyData', 'getAllBindings', 'setDocBindings', 'jumpToSource',
  // R344（用户硬尺②）：`agentConfig`/`agentRun` 两颗从扩展壳名册摘除——扩展⛔ 自带 AI 引擎（spawn 能力一并走），
  // 名册仍保 22 颗；桌面壳的这两颗臂照旧（protocol.rs），分岔在 tauriMirror 登记为 deskOnly。
  'listDocs', 'openDoc', 'newDoc',
  'listSources', 'readSource', 'writeTextFile', 'agentApproval', 'status', 'compileLogSnapshot',
  'revealLastExport',
  // R289／#191：回退网的消费端——版本清单＋退回一版（两壳同名臂；⛔ 只有桌面有，扩展壳这半颗也补，
  // 否则两张名册分家＝漂移闸①那一族）。
  'listSnapshots', 'restoreSnapshot',
] as const;
export type RpcMethod = typeof RPC_METHODS[number];

/**
 * R200／#135 收尾：写面**载荷形状**的那道闸（桌面同一刀＝`protocol.rs` 的 `arg_arr`／`arg_str`／`arg_str_or`；
 * 拒单的关键词成对钉在 `tests/unit/tauriMirror.test.ts`）。为什么值这颗闸：`args.files || []` 与
 * `String(f.content ?? '')` 把「没交清单」「正文那颗键没说」与「正文就是一串空的」折成同一颗——
 * 前者两颗都是调用方打歪的枪（旧形状回 `ok []`＝报成功而一张也没落，与 #105 同族），
 * 后者（空正文／默认名）是用户的正当下落，必须照旧收。
 * 顶上的通用实参类型闸（`toolRegistry.ts` 吃 schema 的 `type`）只管**顶层键**，⛔ 管到数组里的每一颗。
 */
const shapeOf = (v: unknown): string =>
  v === null ? 'null'
    : Array.isArray(v) ? '数组'
      : typeof v === 'number' ? '数字'
        : typeof v === 'boolean' ? '布尔'
          : typeof v === 'string' ? '字符串' : '对象';

function needArray(args: Record<string, unknown>, key: string, method: string): unknown[] {
  const v = args[key];
  if (v === undefined) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${method} 缺 ${key}（数组；这批一颗都没有就显式交 []，⛔ 凭空缺着）`, '', `${method} 是写面：⛔ 回 ok 而一张也没落`);
  }
  if (!Array.isArray(v)) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${method} 的 ${key} 要数组，交来${shapeOf(v)}`, '', '载荷＝一批对象，逐颗带 name 与 content');
  }
  return v;
}

/** 正文这类"必须在场"的字符串：缺席＝拒；显式空串＝收（那是"我就要一张空画布"）。 */
function needStr(o: Record<string, unknown>, key: string, method: string): string {
  const v = o[key];
  if (v === undefined) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${method} 缺 ${key}（真要一串空的就显式交 ""，⛔ 凭空缺着）`, '', '缺正文＝这一张⛔ 落，⛔ 写空档冒充成功');
  }
  if (typeof v !== 'string') {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${method} 的 ${key} 要字符串，交来${shapeOf(v)}`, '', '正文与名字都⛔ 是数字或对象');
  }
  return v;
}

/** 名字这类"缺席有既有默认"的字符串：缺席照旧给默认（正当语义），在场就必须是字符串。 */
function optStr(o: Record<string, unknown>, key: string, method: string, def: string): string {
  const v = o[key];
  if (v === undefined) return def;
  if (typeof v !== 'string') {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${method} 的 ${key} 要字符串，交来${shapeOf(v)}`, '', '正文与名字都⛔ 是数字或对象');
  }
  return v;
}

/** webview → 宿主的一次调用。闸与审计都在 executeTool 里（`subject='ui'`＝本扩展画布这个身份，
 *  端点记在 `surface` 上、落账为 `channel`）。
 *  ⚠ `interactive:true`（R167d）＝**这句话以前是假的**：webview 的每一发都长在人手点上（按「导出」、
 *  点卡开档），而执行器的审批豁免 `isOwnUi` 还要同时满足 `surface==='ui'`（`toolRegistry.ts` 闸③），
 *  所以改成 true ⛔ 会放开任何审批——它只把"这里坐着一个能回答问题的人"这件事记对。
 *  真正的分岔在实现体：`host.saveExportFile` 在 mcp 面也开着（agent 直调），旧形状不分人 ⇒
 *  agent 一枪就在用户脸上弹一颗原生保存对话框，而桥那头 30s 就超时（`mcp-server.cjs` 的分档＝非审批 30s）。 */
/**
 * R291：批次写面（整批逐颗落盘）中途坏时，把「已经落了哪几颗」接到失败原因**前面**——
 * 机读码／hint／traceId 原样保住（⛔ 把 `ToolError` 折成裸 `Error`＝把调用方要判的码弄丢了）。
 * 桌面同位置＝`partial_write.rs::with_sentence`，成对判据＝`shared/partialWriteFixtures.json`。
 */
function rewrapWithLanded(e: unknown, requested: number, landed: string[]): Error {
  const msg = withPartialWrite(String((e as Error)?.message || e), { requested, landed });
  return e instanceof ToolError ? new ToolError(e.code, msg, e.traceId, e.hint) : new Error(msg);
}

export async function dispatch(context: vscode.ExtensionContext, method: string, args: any): Promise<unknown> {
  // ⛔ 在本函数"先挡野 method"：那样抛的错⛔ 不进 executeTool 的账，§9.5「每次调用必进账，含被拒」
  // 当场破洞——agent 试一个不存在的名字，账上一片干净＝那件事没发生过（修前 dispatch 就是这么漏的，
  // 而它自己那句注释还写着"审计那行由 executeTool 记"：措辞与实现对不上，证人也没测到这一格）。
  // 查册交给执行器（registry ∧ 契约 双查）：`host.<method>` 不在册 ⇒ verdict=not-registered + [API_NOT_REGISTERED]。
  return executeTool(context, { surface: 'rpc', subject: 'ui', interactive: true }, `host.${method}`, args ?? {});
}

/** webview 请求的回包唯一形状（Panel 与 custom editor 两条装载线共用；⛔ 各写一份）。
 *  `trace`＝`executeTool` 为这次调用发的那串（只对被闸拦下的 `ToolError` 有值）：
 *  画布/agent 拿到"被拒"时同时拿到账本行号，⛔ 只能复述现象回来找人。 */
export async function dispatchAndReply(
  context: vscode.ExtensionContext,
  post: (m: unknown) => void,
  msg: { id: string; method: string; args?: any },
): Promise<void> {
  try {
    post({ vvh: 'res', id: msg.id, ok: true, data: await dispatch(context, msg.method, msg.args || {}) });
  } catch (e) {
    post({
      vvh: 'res', id: msg.id, ok: false, data: undefined,
      error: String(e instanceof Error ? e.message : e),
      trace: e instanceof ToolError ? e.traceId : undefined,
      // R160 四-4 错误契约 v2：机读码与 hint 同包透出（旧消费页读 error 字符串不变＝向后兼容加键）。
      code: e instanceof ToolError ? e.code : 'HANDLER_ERROR',
      ...(e instanceof ToolError && e.hint ? { hint: e.hint } : {}),
    });
  }
}

/**
 * 读 `<工程根>/.vscode/settings.json` 的**原文**，只为数得出用户写了哪颗键（值的权威另有其颗，见 `getConfig` 那段）。
 * 交回 `{table, error}`：没那份档／整份是注释 ⇒ 空表而⛔ 有话要说；解不开 ⇒ 空表＋解析器那句（它带的 `line N`
 * 与用户那份档逐行对齐——靠 `shared/jsonc.ts` 剥注释时把换行留在原处）。桌面同一条规矩住 Rust `get_config`。
 */
async function projectSettingsTable(context: vscode.ExtensionContext): Promise<{ table: Record<string, unknown>; error: string | null }> {
  const uri = vscode.Uri.joinPath(projectRoot(context), '.vscode', 'settings.json');
  let text: string;
  try { text = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri))); }
  catch { return { table: {}, error: null }; }                       // 没那份档＝用户真的一个字没写，⛔ 欠一句"读不成"
  const got = parseJsonc(text);
  if (!got.ok) return { table: {}, error: got.why === 'syntax' ? got.message : null };
  const v = got.value;
  // 顶层不是对象（一颗档写成 `[…]`／`"x"`）＝当没那颗档：桌面 `raw.as_object()` 取不到就是这一形
  return { table: v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}, error: null };
}

/**
 * R203/#155：就地改一颗设置的**成功支本体**（写前验证→Workspace 靶→回新鲜 getConfig）。
 * R505（#193·A6 设置写）起两颗面共用这一颗本体：`host.updateConfig`（rpc·人面直调）与
 * `host.setConfig`（mcp·agent 面）——同一套写面名册验、同一颗写靶、同一个回包。
 * ⛔ 复制第二份判法：分叉＝两壳同判那句话变空话。面别只进拒单文案（`face` 那颗），
 * 审批卡由 executeTool 按契约 requiresApproval 自动发（approvalFacts 第 12 颗）。
 * R236/#171：验证改问**写面名册**那颗主人 `validateVVWrite`——旧形问的是 `foldVVSettings`，
 * 而折叠只认得上屏那 15 颗：拿它验一颗"只写不折"的键（`language`）时 `ignored` 恒空＝**什么值都放行**，
 * 那一格本来会静悄悄写进用户的档（同一族第一颗＝R234 的"册子在册而实现体⛔ 问"）。
 * 写靶＝Workspace（`.vscode/settings.json`）——与桌面同一份店，出处故事两边同句。
 */
async function updateConfigBody(context: vscode.ExtensionContext, args: any, caller: ToolCaller, face: string): Promise<unknown> {
  const key = String(args.key ?? '');
  // R320／#193①：空串 key 在两壳都该是形状拒（BAD_ARGS）——必填闸只管「在场」，空串也算在场，
  // 这格形状在臂里验（桌面 `update_config_at` 同一句）；旧形这里漏验 ⇒ 空串溜进名册查询回 NOT_FOUND
  // ＝两壳同一发两种拒（ BAD_ARGS ⇄ NOT_FOUND ），码就分家了。
  if (!key) {
    throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] ${face}：key ⛔ 是空串（必填空串也算在场，形状在这里验）`, '',
      'key 要名册内那颗键的真名（getConfig 交回的那批）——空串既不是键名也不是恢复默认的手势');
  }
  const verdict = validateVVWrite(key, args.value);
  if (!verdict.ok) {
    if (verdict.why === 'unknown') {
      throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] ${face}：没这颗键（${key}）——名册（现 ${VV_WRITEABLE.length} 颗）外的名字⛔ 写`, '',
        '名册外的名字⛔ 写：getConfig 交回的键名照抄一颗；这一发没写任何东西');
    }
    throw new ToolError('VALUE_REJECTED', `[API_VALUE_REJECTED] ${face}：${key} 没写成（${verdict.why}）`, '',
      '按错误消息里那档（类型／上下限／名单）改值再写——值没落盘');
  }
  await vscode.workspace.getConfiguration('verilogViz').update(key, verdict.value, vscode.ConfigurationTarget.Workspace);
  // ⛔ 这里再喊一次 broadcastConfigChanged：`update()` 本身会走 extension.ts 那颗
  // onDidChangeConfiguration watcher（affectsConfiguration('verilogViz') ⇒ broadcast）——
  // 写两次＝活画布收双推（R203 束1 第一跑实测：pushes 断言 2≠1 当场红）。
  return dispatchCore(context, 'getConfig', {}, caller);
}

async function dispatchCore(context: vscode.ExtensionContext, method: string, args: any, caller: ToolCaller): Promise<unknown> {
  // 闸（surfaces/grants/HITL）与实参必填检查都⛔ 在这里——统一由 executeTool 过（见上面那段）。
  // 本函数只剩"按名字干活"；名字⛔ 在名册上时 executeTool 的 handler 查账也会挡下。
  switch (method) {
    // Settings UI（contributes.configuration）→ 画布：一次拉全量。字体跟随原生 editor.fontSize。
    // R199／#116：取舍（类型／名单／上下限／拼错的键）⛔ 由这里各写一套——原始值交给
    // `shared/hostConfig.ts` 那份折叠主人，桌面壳读 `.vscode/settings.json` 后吃同一套规则。
    // 交回的 `sourceKind`／`ignored` 是"这批值从哪来、哪几颗没认"的那两句（⛔ 让用户猜）。
    case 'getConfig': {
      const cfg = vscode.workspace.getConfiguration('verilogViz');
      const raw: Record<string, unknown> = {};
      for (const spec of VV_SPECS) {
        const v = cfg.get<unknown>(spec.key);
        if (v !== undefined) raw[spec.key] = v;
      }
      // R262／#158：宿主的设置 API 只答**在册的键**——拼错／名单外那颗它根本不说出来，于是
      // `ignored` 里 `why:'unknown'` 那一档在扩展壳永远不会响，而桌面读盘答得出＝同一份工程两壳两张脸。
      // 补法＝问那份档的**原文**（格式主人是编辑器，所以走 `shared/jsonc.ts`，与桌面 Rust 那颗成对判）。
      // ⚠ 值的权威⛔ 因此改变：`raw`（宿主按作用域折好的那份）排在候选表最前，档里同颗键只在其缺席时补位。
      const project = await projectSettingsTable(context);
      const { cfg: folded, ignored } = foldVVSettings({ ...project.table, ...raw });
      return {
        ...folded,
        editorFontSize: vscode.workspace.getConfiguration('editor').get<number>('fontSize'),
        sourceKind: 'host-settings',
        sourcePath: null as string | null,
        sourceError: project.error,
        ignored,
        // R200／#158：那颗语言键的**原始值**照实交出（取舍住 `shared/languageOwner.ts`，⛔ 在这里判）。
        // ⚠ 这颗⛔ 本壳的读者——扩展壳那条线由 `webviewAssets.ts` 注 `<meta name="vv-locale">`；
        //   交出来只为两壳同一张 `returns`（桌面前端那颗才是它的消费者）。
        languageRaw: (cfg.get<unknown>('language') ?? null) as string | null,
      };
    }

    // R505（#193·A6 设置写）：host.setConfig（agent 面·mcp 单开）与 updateConfig 同一颗本体——
    // 本体提炼在 `updateConfigBody`（面别只进拒单文案），host.setConfig 的登记在 registerRpcTools 尾部。
    case 'updateConfig': {
      // R203/#155：就地改一颗设置（写前验证→Workspace 靶→广播→回新鲜 getConfig）——见 updateConfigBody。
      return updateConfigBody(context, args, caller, 'host.updateConfig');
    }

    case 'saveExportFile': {
      // 与 Rust 那颗同语义：取消＝回 false（⛔ 报错，前端把 false 显示成"导出已取消"）；
      // 落盘成功＝回**落点**（R166）。工程根以内给根相对名（与名册上其余路径同一口径），
      // 存到工程外按 `verilogDomain.rootRel` 的既有裁量回绝对路径——⛔ 回 true：
      // 落点是画布唯一能说出文件去向的地方（§4#2；桌面人面自 R211 起也是原生另存框＝save_export_ui，
      // 两壳人面同形）。
      // X1（zcode-found 20 号档·两壳同牙）：base64 传输面强校验。旧形 `Buffer.from(String(base64||''),'base64')`
      // 的 Node 解码**跳过一切非法字符**——坏载荷静默折成半截档照写还报成功；桌面 export_args 的
      // STANDARD 解码当场拒。同一发两壳必须同下落，且两脸（人面/agent 面）共这一判（⇔ 桌面 export_args
      // 在分脸之前）：缺键/非字符串＝BAD_ARGS；在场就必须是**标准 padded 形**（字母数字+/、长度 4 的
      // 倍数、尾部 = 补齐；空串合法＝显式交 "" 写 0 字节档，桌面同牙）。
      if (typeof args.base64 !== 'string') {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] saveExportFile 缺 base64（真要写一份空档就显式交 ""，⛔ 凭空缺着）', '',
          '载荷＝标准 padded base64（桌面 export_args 同判）');
      }
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.base64)) {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] saveExportFile：base64 不是合法的 padded standard 形（非法字符/截断/缺 padding）——桌面壳 STANDARD 解码同牙拒；⛔ 旧形跳过非法字符把坏载荷静默折成半截档还报成功', '',
          '载荷＝标准 base64：字母数字+/ 与尾部 =，长度 4 的倍数（桌面 export_args 同判）');
      }
      const bytes = Uint8Array.from(Buffer.from(args.base64, 'base64'));
      if (!caller.interactive) {
        // 非交互调用方（mcp/cli＝agent）＝**没有人在显示器前面**，⛔ 在这里等一个回答。
        // 旧形状不分人：agent 一发 `host.saveExportFile` 就在用户脸上弹一颗原生保存对话框，
        // 桥侧对非审批工具只等 30s（`mcp-server.cjs` 的分档）⇒ 超时的是 agent，留在屏幕上的是弹窗。
        // 现在的下落逐颗照桌面壳：消毒 → 工程根 → `(n)` 让位（`naming.uniqueName` 一颗主人）→ 回根相对名。
        const root = projectRoot(context);
        const safe = sanitizeRelName(args.defaultName, 'export.bin');
        // R515 M1（17 号档·免卡写面的扩展半边，⇔ 桌面 save_export_at 同序三牙）：这臂此前是
        // 全免卡链上唯一没戴帽的写通道——`.git/hooks/pre-commit` 种仓载荷、`.vv` 伪账、巨型载荷
        // 三路全裸（桌面登记册 protocol.rs:7409 那行「残余无帽写通道」）。三牙与桌面同序：
        // ①完整性目录拒（withTail=false＝文件面：尾段是文件名不查，桌面 create_file_at 同参）
        // ②2MB 帽（TEXT_WRITE_CAP＝fs 写族同一颗帽值单源，⛔ 在这里抄第二份）③junction 闸
        // （写面 detectLinkEscape——writeWithSnapshotFs 自己不挂，臂内自查＝桌面 R458 同判）。
        refuseExcludedDirsRel(safe, 'saveExportFile', '写', false);
        if (bytes.byteLength > TEXT_WRITE_CAP) {
          throw new ToolError('TOO_LARGE', `[API_TOO_LARGE] saveExportFile：载荷 ${bytes.byteLength}B 超 2MB 写帽（fs 写族同一颗 TEXT_WRITE_CAP）`, '',
            '分片导出或先精简；免卡通道⛔ 巨型载荷');
        }
        const esc = detectLinkEscape(root.fsPath, vscode.Uri.joinPath(root, ...safe.split('/')).fsPath);
        if (esc.escaped) {
          throw new ToolError('BAD_REQUEST', escapeWhy('saveExportFile', esc), '',
            '落点经链接出工程＝⛔ 写；改用工程内真目录，或先把链接从工程里移除');
        }
        const finalName = await uniqueName(root, safe);
        const segs = finalName.split('/');
        if (segs.length > 1) await then(vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, ...segs.slice(0, -1))));
        const agentSnap = await writeWithSnapshotFs(vscode.Uri.joinPath(root, ...segs), bytes);   // R280/#179 非交互导出
        // R299／#192：这一面 `cancelled` 恒 false（没对话框可取消）。`snapshot` 这里**是** null，
        // 但那颗 null 由写盘主人交回（`uniqueName` 让位＝目标必不存在＝网内第②支），⛔ 我在调用点写死一颗 null：
        // 编出来的值与接来的值形状一模一样，只有"让位哪天变了"这件事能分开它们（R293／桌面 `save_export` 同一口径）。
        return { savedAs: finalName, cancelled: false, snapshot: agentSnap };
      }
      const target = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.joinPath(projectRoot(context), args.defaultName),
        filters: filtersFor(args.defaultName),
      });
      // R299／#192：取消走 `cancelled:true` 那一格——旧形状 `string|false` 把"用户按了取消"与
      // "落点是个假值"共用一颗值，调用方永远分不开"用户的动作"与"程序的失职"（`exportUtils` 那一折
      // 就是把后者也报成"导出已取消"）。
      if (!target) return { savedAs: null, cancelled: true, snapshot: null };
      const snap = await writeWithSnapshotFs(target, bytes);   // R280/#179 另存框落点（根外＝网内①支直写）
      // R212·§4#2 收尾（一键开目录）：人面导出落点由宿主自己记（绝对路径）——
      // `revealLastExport` 只认这一颗，桥上⛔ 传路径（那道"只许开工程根以内"的闸收成更强的一颗：
      // 根本没有路径可收，工程外挑的落点也认——R211 起下落是用户自己选的）。
      lastExportLanding = target.fsPath;
      return { savedAs: rootRel(projectRoot(context), target), cancelled: false, snapshot: snap };
    }

    // R212·§4#2 收尾（一键开目录）：把最近一次**人面**导出的落点在系统文件管理器里亮出来。
    // 无实参＝闸的一半（落点只在宿主手里）；会话里还没导出过＝NOT_FOUND 真话。
    case 'revealLastExport': {
      if (!lastExportLanding) {
        // R324／#193①：hint 补上＝与桌面 fold 头同一下限（信封键集两壳同脸，见 rpcReplyFaces 成对尺）。
        throw new ToolError('NOT_FOUND', '[API_NOT_FOUND] host.revealLastExport：这个会话里还没有导出过（这颗只长在导出成功的那条告示条上）', '', '先 host.saveExportFile 导出一次（那颗按钮只长在导出成功的告示条上）');
      }
      await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(lastExportLanding));
      return { ok: true };
    }

    // Problems/Output 的 workbench 接管（片 4）
    case 'publishProblems': {
      diag().clear();
      const root = projectRoot(context);
      for (const p of (args.items || []) as Array<{ fileName: string; line: number | null; message: string; severity: 'error' | 'warning' }>) {
        try {
          const uri = vscode.Uri.joinPath(root, String(p.fileName));
          const line = Math.max(0, (p.line ?? 1) - 1);
          const d = new vscode.Diagnostic(
            new vscode.Range(line, 0, line, 999),
            String(p.message),
            p.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
          );
          d.source = 'Verilog Viz';
          diag().set(uri, [...(diag().get(uri) || []), d]);
        } catch { /* 单条失败不影响其余 */ }
      }
      return null;
    }
    case 'appendOutput': {
      out().append(String(args.text ?? ''));
      return null;
    }

    // 画布 → 沙盒：主电路 + 子部件一批落成工作区 `.djs`（B2：`folder/name` 组织，
    // 子级部件递归入库、按 celltype 名绑定——语义照抄旧 handleCopyToSandbox）。
    case 'copyToSandbox': {
      const root = projectRoot(context);
      const written: string[] = [];
      const taken = new Set<string>();
      // 两段式（与桌面 `protocol.rs::sandbox_files` 同一颗形状）：**整批先验完再动盘**——
      // 边验边写的话，第二颗打歪时第一颗已经留在用户工程里，回包却说失败。
      const specs = needArray(args, 'files', 'copyToSandbox').map((raw) => {
        const f = (raw ?? {}) as Record<string, unknown>;
        return { name: optStr(f, 'name', 'copyToSandbox', 'circuit'), content: needStr(f, 'content', 'copyToSandbox') };
      });
      for (const spec of specs) {
        const safe = sanitizeRelName(spec.name, 'circuit');
        const content = spec.content;
        // 重名自动 (n)（语义照抄 fileStore.getUniqueName）：对盘上现状 + 本批已占用的名字。
        // ⚠ 落盘名是 `<name>.djs`，冲突检查必须对**同一个**名字做（对裸名 stat 永远查不到）。
        let name = safe;
        for (let i = 2; taken.has(name) || await then(vscode.workspace.fs.stat(vscode.Uri.joinPath(root, ...`${name}.djs`.split('/')))).then(() => true, () => false); i++) {
          name = `${safe} (${i})`;
        }
        taken.add(name);
        const finalSegs = `${name}.djs`.split('/');
        await then(vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, ...finalSegs.slice(0, -1))));
        try {
          await writeWithSnapshotFs(vscode.Uri.joinPath(root, ...finalSegs), new TextEncoder().encode(content));   // R280／#179 copyToSandbox
        } catch (e) {
          // R291：写这一圈是一颗一颗走的——第 N 颗坏时前 N-1 颗**已经**落在用户工程里，旧那句只说
          // 「写盘失败」＝用户读成"这一发没成"，再按一次 `unique_name` 会多出重名副本。事实放句首
          //（屏幕上 `CanvasApp` 把宿主那句截到 80 颗字）。桌面镜像＝`partial_write.rs`，成对判据同一张夹具。
          throw rewrapWithLanded(e, specs.length, written);
        }
        written.push(name + '.djs');
        // M5「复制即显式绑定」：递归复制部件树时，**每个子部件**都把「裸 celltype → 本批落盘
        // 部件相对路径」写进目标目录表（撞名的用改名后路径）。层级/例化关系照旧解析，但⛔ 再
        // 依赖同文件夹同名兜底——日后同名漂移也不换实现（记录即权威）。
        // ⚠ 只处理子部件（非本批第一颗）：主电路改名与实例 celltype 无关，录进表＝死条目。
        if (written.length > 1) {
          const base = safe.includes('/') ? safe.slice(safe.lastIndexOf('/') + 1) : safe;
          const bare = base.replace(/\.djs$/i, '');
          const dirRel = finalSegs.length > 1 ? finalSegs.slice(0, -1).join('/') : '';
          await setBindingInDir(context, dirRel, bare, finalSegs.join('/'));   // 根相对全路径进表（值由函数按目录层相对化）
        }
      }
      // R137「入目录就有表」：落盘目录里出现了部件 .djs 且缺配置 → 建空模板（可见、可手编）。
      await ensureDirsMeta(context, written);
      return written;                                   // 沙盒树经 watcher 自刷（extension.ts 的 .djs watcher）
    }

    // 旧版 localStorage 档一次性迁成工作区真文件（B1）：.v/.djs 都归工作区。
    // 名字逐颗消毒（⛔ `..`/绝对路径逃逸），重名自动 (n)；返回全部落盘名。
    // X18：旧沙盒档里还带着两份**身份**——`role:'part'`（这颗是可编辑部件）与
    // `partBindings`（文件级绑定，值＝批内那颗部件的旧文件 id）。修前只交 {name,content}，
    // 两样整批丢掉 ⇒ 迁完部件退化成普通画布档、显式录入的实现关系无声变成"看同名兜底"，
    // 正是 R152「配置里录了才算」的反面。绑定值⛔ 能按名字连：重名会带 (n)、消毒会改字，
    // 所以前端逐颗带一颗 `key`（旧 id），这里用「同批下标」建 key→落盘名 再连。
    case 'importLegacyData': {
      const root = projectRoot(context);
      const written: string[] = [];
      const taken = new Set<string>();
      type LegacyIn = { role?: string; bindings?: Record<string, string> };
      // 同 `copyToSandbox`／桌面 `legacy_items`：整批验完再动盘（⛔ 半批落盘配一句失败）。
      const rawItems = needArray(args, 'items', 'importLegacyData');
      const shapes = rawItems.map((raw) => {
        const it = (raw ?? {}) as Record<string, unknown>;
        return {
          name: optStr(it, 'name', 'importLegacyData', 'legacy'),
          content: needStr(it, 'content', 'importLegacyData'),
          key: optStr(it, 'key', 'importLegacyData', ''),
        };
      });
      const keyToWritten = new Map<string, string>();
      for (const sh of shapes) {
        const legacyBase = sanitizeRelName(sh.name, 'legacy');
        const content = sh.content;
        // X2（20 号档）：数字尾段不是扩展名——`adder.2` 此前被当「已有扩展名」原样落盘（不带 .v 打不开）。
        //   收紧＝扩展名首字符须字母；`top.v`/`a.b2` 照旧原样，`adder.2` 补成 `adder.2.v`。
        const withExt = /\.[A-Za-z][A-Za-z0-9]*$/.test(legacyBase) ? legacyBase : `${legacyBase}.v`;
        let name = withExt;
        for (let i = 2; taken.has(name.toLowerCase()) || await then(vscode.workspace.fs.stat(vscode.Uri.joinPath(root, ...name.split('/')))).then(() => true, () => false); i++) {
          const dot = withExt.lastIndexOf('.');
          name = dot > 0 ? `${withExt.slice(0, dot)} (${i})${withExt.slice(dot)}` : `${withExt} (${i})`;
        }
        taken.add(name.toLowerCase());
        await then(vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(root, ...name.split('/').slice(0, -1))));
        try {
          await writeWithSnapshotFs(vscode.Uri.joinPath(root, ...name.split('/')), new TextEncoder().encode(content));   // R280／#179 旧档迁移
        } catch (e) {
          throw rewrapWithLanded(e, shapes.length, written);   // R291（同 copyToSandbox 那一支）
        }
        written.push(name);
        const legacyKey = sh.key;
        if (legacyKey) keyToWritten.set(legacyKey, name);
      }
      // 落表走 `setBindingInDir`（单层**合并一条**）⛔ `setDocBindings`（那是画布折叠视图的
      // 专用入口——v0.4 后只覆本档条目，但语义仍比"加一条"重；迁移是往用户已有的表里加条目）。
      // 旧档的部件语义只存在于 `.djs` 那半颗（`.v` 侧的 role/bindings 一律忽略）。
      const dangling: string[] = [];
      // H3（账本卷七十九）：celltype 含 ≥2 颗 `::` ⇒ 拼出的键多一段（读侧 splitBindingKey 只剥最后一颗
      // ⇒ 宿主段永解析不出）。import 已落档＝单条坏绑定随 dangling 先例跳过＋独立 note（⛔ BAD_ARGS 整批拒
      // ——那会把已落盘的档说成失败）。⇔ 桌面 protocol.rs import_legacy_at 同批同形。
      const malformed: string[] = [];
      for (const [i, raw] of rawItems.entries()) {
        const it = (raw ?? {}) as LegacyIn;
        const mine = written[i];
        if (!mine || !/\.djs$/i.test(mine)) continue;
        const dirRel = mine.includes('/') ? mine.slice(0, mine.lastIndexOf('/')) : '';
        // R291：表这一圈坏时，档**已经**落在那儿了——桌面同位置（`import_legacy` 的两颗 `set_binding_in_dir`）
        // 也把那句事实接在前面，两壳同形；机读码要原样保住（⛔ 把 ToolError 折成裸 Error＝码没了）。
        if (it.role === 'part') {
          const bare = mine.split('/').pop()!.replace(/\.djs$/i, '');
          try {
            await setBindingInDir(context, dirRel, bare, mine);                 // 「我就是这个 celltype 的实现」
          } catch (e) {
            throw rewrapWithLanded(e, shapes.length, written);
          }
        }
        for (const [celltype, boundKey] of Object.entries(it.bindings || {})) {
          if ((celltype.match(/::/g) ?? []).length > 1) {
            malformed.push(`${mine} 的「${celltype}」`);
            continue;                                                             // ⛔ 落一颗读侧永远解不开的多段键
          }
          const target = keyToWritten.get(String(boundKey));
          if (!target) { dangling.push(`${mine} 的「${celltype}」`); continue; }   // ⛔ 落一条永远解不开的悬空绑定
          // R158（协议 §5 v0.4）：旧档的 partBindings 是**那颗文档**的绑定——产前缀键（宿主段相对本层），
          // ⛔ 裸键＝把单文档的旧关系升成目录链全局规则（两域同名串味的写侧族）。部件身份那条（上）留裸：它本就是全局实现身份。
          const base = mine.split('/').pop()!;
          try {
            await setBindingInDir(context, dirRel, `${base}::${celltype}`, target);
          } catch (e) {
            throw rewrapWithLanded(e, shapes.length, written);
          }
        }
      }
      if (dangling.length) {
        out().append(`[importLegacyData] ${dangling.length} 条旧绑定解不到同批落盘名（旧档里被绑的那颗没一起搬来），已跳过：\n  ${dangling.join('\n  ')}\n`);
      }
      if (malformed.length) {
        out().append(`[importLegacyData] ${malformed.length} 条旧绑定的 celltype 含多于一颗 \`::\`（拼出的键多一段，读侧只剥最后一颗 ⇒ 永解析不出），已跳过：\n  ${malformed.join('\n  ')}\n`);
      }
      // 迁移落盘的 .djs 同样触发「目录有部件就有表」（.v 不触发，ensureDirsMeta 内部按 .djs 过滤）
      await ensureDirsMeta(context, written);
      return written;
    }

    // 绑定关系（R137 目录级）：带 doc → 该文档目录链合并（仿 .vscode 层级设置）；
    // 不带 → 项目根表（兼容旧调用）。单条 setBinding 不走 RPC——树右键在 Extension Host 内直调。
    // R434／#210：这两颗吃**调用方指名的档名**，与 `jumpToSource` 同族——桌面同一条 RPC 走 `api_rel`
    // （`write_doc_table_at` 的 `doc_table_rel`：`..`／绝对形当场 BAD_ARGS），旧形这里把名字原样喂给
    // `pathRel(root, joinPath(root, name)) || name`——`joinPath` 把 `..` 折掉后相对段仍带 `../` ⇒
    // `metaUri` 把表写到工程外（写面＝"工程外"那句三档闸与审计都⛔ 看见）。两臂从此共吃 `sanitizeRel`（拒绝式，
    // ⇔ 同一张 `shared/pathFixtures.json` 成对判），⛔ 用 `sanitizeRelName`（那颗是输入框名字消毒＝静默改写用户点的那颗）。
    case 'getAllBindings': return getAllBindings(context, typeof args.doc === 'string' && args.doc ? sanitizeRel(String(args.doc)) : undefined);
    case 'setDocBindings': {
      // 回**写的是哪张表**（根相对，`metaPathOf` 一颗主人；`''`＝无名文档，一颗字节没动）。
      // ⛔ 回 null：绑定这张表长在磁盘上，用户看不到路径就只能猜（§4#17 的桌面缺口另案）。
      const table = await setDocBindings(context, args.docName ? sanitizeRel(String(args.docName)) : '', (args.bindings || {}) as Record<string, string>);
      // R320／#193①：无名文档（table=''）一颗字节没动 ⇒ 一颗推送都不发（与桌面 `write_doc_table_at` 同形：
      // 没写就说没写——旧形这里照喊 broadcastBindingsChanged()＝活画布白刷一遍，桌面那头却静默＝两壳两种下落）。
      if (table) broadcastBindingsChanged();
      return table;
    }

    // R161/R162 桌面壳文件桥 mirror（名册三颗；vscode 壳 openDoc/newDoc＝转既有 custom editor 命令，一把主人。
    // ⚠ 这两颗在 vscode 壳里几乎不会被调——`listDocs/openDoc/newDoc` 的调用点在 `src/lib/host/desktop.ts`，
    //   而那颗只有桌面首页在用；这里实现它们是为了**两张名册必须是同一张**（漂移闸①），⛔ 让 rpc 面按壳分岔。
    case 'listDocs': {
      // R171：走树那颗主人（`shared/projectScan` 的排除集/深度/字节序）；R172：帽交**结构**而⛔ 交一串——
      // 只回列表＝"清单少了"与"清单空"同一张脸（页面拿不到 total/truncated 就说不出"共几份、只画了几份"）。
      const info = capInfo(await walkProjectRels(SANDBOX_EXT, projectRoot(context)));
      return { docs: info.items, total: info.total, truncated: info.truncated };
    }
    case 'openDoc': {
      // R168（§4#19 那一族的另一半＝入向校验两壳相反）：缺 path 与"那颗不在盘上"必须**机读拒单**，
      // 像 Rust `open_doc`（`protocol.rs:279`/`:284`）那样。旧形状把空串消毒成 `''` 之后
      // `joinPath(root)` 交出**工程根目录**去开 custom editor，还回一句 `{opened:''}`＝报成功而什么都没开。
      const rawPath = String((args as any).path || '');
      if (!rawPath) {
        throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] openDoc 缺 path', '', 'args.path＝工程根相对的文档名，如 "sub/top.djs"');
      }
      const root = projectRoot(context);
      const rel = sanitizeRelName(rawPath, '');
      const uri = vscode.Uri.joinPath(root, ...rel.split('/'));
      try { await then(vscode.workspace.fs.stat(uri)); } catch {
        throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] 文档不存在: ${rel}`, '', '那张卡可能已过期——文件被改名或删掉了，回首页重列一次');
      }
      await vscode.commands.executeCommand('verilogViz.openDoc', uri);   // customEditors 收到后照常推 init（桌面壳的对应实现见 protocol.rs open_doc）
      return { opened: rel };
    }
    case 'newDoc': {
      const root = projectRoot(context);
      const raw = String((args as any).name || 'circuit');
      const named = /\.djs$/i.test(raw) ? raw : `${raw}.djs`;
      const segs = sanitizeRelName(named, 'circuit.djs').split('/');
      const base = segs.pop()!;
      // 去重口径与 examples/importFiles 同一颗（naming.ts），⛔ 在这里再写一份 `(n)` 循环
      const dir = segs.length ? vscode.Uri.joinPath(root, ...segs) : root;
      const finalName = await uniqueName(dir, base);
      const uri = vscode.Uri.joinPath(dir, finalName);
      await writeWithSnapshotFs(uri, Buffer.from('{"cells":[]}', 'utf8'));   // R280／#179 新建文档（新建走网内②支直写）
      await vscode.commands.executeCommand('verilogViz.openDoc', uri);
      return { opened: [...segs, finalName].join('/') };
    }

    // R164 桌面编译通路的第二对（第一对＝listDocs/openDoc/newDoc 那颗文档桥）。
    // 为什么画布要自己拿源码：闭包引擎已搬进 `shared/compileClosure.ts`（两颗壳同一份判断），
    // 而桌面壳⛔ 有 Yosys 面板那颗"编译并查看"按钮可推 `{vvh:'push',op:'compile'}`——
    // 现读证据：`src-tauri/` 里 grep `compile` 只有配置键 ⇒ 独立桌面上"编译 Verilog"从没发生过。
    // 引擎在页面里跑（yosys-wasm 本来就在页面），宿主只欠两颗 fs 原语。⛔ 在 Rust 再写一遍闭包。
    case 'listSources': {
      // 域界那颗主人给扩展名族（.v/.sv/.vh），走树那颗主人给清单（R171：⛔ 在这里再列扩展名/再写一套遍历）；
      // 帽只切**这份列表**（首页那张卡），模块树吃的 walkProjectRels 不截＝>200 颗的工程⛔ 静默少一截。
      const info = capInfo(await walkProjectRels(VERILOG_EXT, projectRoot(context)));
      return { sources: info.items, total: info.total, truncated: info.truncated };
    }
    case 'readSource': {
      const root = projectRoot(context);
      const rel = sanitizeRelName(String((args as any).path || ''), '');
      if (!rel) throw new ToolError('BAD_ARGS', '[API_BAD_ARGS] readSource 缺 path', '', 'args.path＝根相对源码名，如 "examples/alu_top.v"');
      // 域界＝编译域 ∪ 部件（闭包顺着绑定值还要读 `.djs`/`.gate`）。⛔ 当成"工程内任意文件"的读通道。
      if (!isBindingTargetValue(rel)) {
        throw new ToolError('BAD_ARGS', `[API_BAD_ARGS] readSource 收到 ${rel}：不在编译域（.v/.sv/.vh）或部件（.djs/.gate）里`, '', '只读电路语言的源文件');
      }
      const uri = vscode.Uri.joinPath(root, ...rel.split('/'));
      let size = 0;
      try { size = (await then(vscode.workspace.fs.stat(uri))).size; }
      catch { throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] 源码不存在: ${rel}`, '', '文件可能在上一轮请求后被改名或删掉；重新选一次源'); }
      // 帽：正文当 JSON 字符串进 webview，一顶大档会冻住画布而画布报不出原因（数字与 Rust 同一颗，闸⑩钉）
      if (size > SOURCE_READ_CAP_BYTES) {
        throw new ToolError('TOO_LARGE', `[API_TOO_LARGE] ${rel} 有 ${size} 字节，超过宿主文件桥上限 ${SOURCE_READ_CAP_BYTES} 字节`, '', '这颗大概⛔ 是电路源码；确认是不是指错了文件');
      }
      const bytes = await then(vscode.workspace.fs.readFile(uri));
      return { name: rel, content: new TextDecoder().decode(bytes) };
    }

    // R163-A 桌面桥·写正文：实体＝`toolsFs.writeSourceText`（与 agent 面那颗**同一实现体**——六道拒单
    // 与字节写只长在一处，两壳分家＝本项目反复登记的那族病）。参数名走桌面口径：path＝根相对。
    case 'writeTextFile': {
      const root = projectRoot(context);
      const rel = String((args as any).path ?? '');
      const r = await writeSourceText(root, rel, String((args as any).content ?? ''), (args as any).overwrite === true);
      // `snapshot` 必带：桌面壳（Rust `write_text_at`）那一发交回这颗，扩展壳少说＝同一颗实现体的两张脸
      // 各说一半（R294／#193：网已经在盘上留了版，回包吞掉那颗＝读回包的人以为盖了个空的）。
      return { path: rel.replace(/\\/g, '/'), bytes: r.bytes, created: r.created, replacedBytes: r.replacedBytes, snapshot: r.snapshot };
    }

    // R289／#191 消费端两臂（⇔桌面 `protocol.rs` 的 list_snapshots／restore_snapshot 同键同判据）：
    // 网本体 R280 已罩上，但回包那句"留了第几版"没人接得住——这两颗把网换成用户按得到的按钮。
    // 路径判据住在实现体那一头（`rollback.ts::relOrBadArgs`＝桌面 `api_rel` 的同位），这里⛔ 再写一遍。
    case 'listSnapshots':
      return await listSnapshotVersions(projectRoot(context), String((args as any).path ?? ''));
    case 'restoreSnapshot': {
      const restored = await restoreSnapshot(projectRoot(context), String((args as any).path ?? ''), Number((args as any).seq));
      // W2（21 号档·2026-11-20）：写盘之后把**已开的同名画布**一并拉回盘上真值——openWith 对已开
      // custom editor 只是 reveal，不重走 ready→init 握手 ⇒ 画布停在退回前那份（真源两截），用户
      // 下一步保存就把退回版盖掉。桌面壳这半由 Rust open_doc 重推 init 兜住，这边走 revert 通道
      // （customEditors::revertOpenDocByRel）。webview 快照坞与 agent 面 host.restoreSnapshot
      // 两臂都收口在这颗 case（registerRpcTools 的 handler 同过 dispatchCore）。
      // 动态 import：customEditors 静态 import 本档（vvProject 那颗先例）。
      const { revertOpenDocByRel } = await import('./customEditors');
      await revertOpenDocByRel(context, restored.path);
      return restored;
    }

    // R163-C 第 18 颗·审批回执：扩展壳的 HITL 是 VS Code 原生 modal（executeTool 第④闸），
    // 这条线上**没有在途审批**——回执打过来必是拿错壳/迟到的点击，喊真话⛔ 假装结算成功。
    case 'agentApproval':
      throw new ToolError('NOT_FOUND',
        '[API_NOT_FOUND] 本壳没有在途审批（扩展壳的 agent 审批走 VS Code 原生弹窗，不经在屏浮卡）', '',
        '浮卡回执是桌面壳那一侧的通道（R163-C）；这里摘不到东西是正确行为');

    // R195 第 19 颗·姿态读数：角标那句"在哪颗壳、闸账在不在场"的数据源（§4#15 收口）。
    // 动态 import 拿桥活体读数——mcpBridge→dispatch 已有一条边，这里⛔ 再加静态边成环。
    case 'status': {
      const { bridgeSnapshot } = await import('./mcpBridge');
      // 动态 import：apiAudit 静态 import 了本档的 projectRoot（这里再加一条静态边＝成环），同上面那颗先例。
      const { auditChannelState } = await import('./apiAudit');
      const b = bridgeSnapshot();
      const override = apiOverrideSnapshot();
      const grants = grantsRoster();
      // R200／#117：审计现状进姿态读数——桌面那颗 `status_json` 同键（两壳键集⛔ 同＝§4 老纪律），
      // 桌面角标吃它说一句，扩展壳这边 `sys.selfCheck` 本来就在答同一组数（⛔ 第二份主人，只是换个出口）。
      // R344（用户硬尺②）：扩展壳 status ⛔ 再带 `agent` 段——那段的另一个主人（扩展侧 agent 运行时）本批整颗摘除，
      // 桌面 `status_json` 仍带 agent（`agent.rs::readout`），这一颗键集差进 rpcReplyFaces 的 `diverge` 登记在案。
      return { shell: 'vscode', gatesPresent: true, bridgeListening: b.listening, pendingApprovals: pendingApprovalCount(), override, grants, audit: await auditChannelState(context),
        // R200／#157：与桌面 `status_json` 同键——那颗目录**各自报自己的真值**（这边＝工作区文件夹，
        // 桌面那边可能是"启动带的"/"上次挑的"/"还没选"），⛔ 借同桌那颗字的语义（#145 那一族的反面）。
        projectRoot: projectRoot(context).fsPath, projectRootSource: 'workspaceFolder' };
    }

    // R202 第 20 颗·编译留档出口：桌面臂读 .vv/logs 两份留档；扩展壳的日志住 Output 面板实时——
    // 本壳无宿主留档，交空快照带真话（名册双壳等式的语义腿；形状与桌面逐键同）。
    case 'compileLogSnapshot':
      return { log: '', problems: [], archivedAt: null, note: '本壳日志住 Output 面板实时，无宿主留档（留档是桌面壳的形态，R202/#159）' };

    // 画布双击器件 → 跳回源码行（旧 UI 的"点画布找代码"反向通道）
    case 'jumpToSource': {
      // R417（与桌面 `jump_to_source_at` 同一刀）：`file` 是调用方**指名**要哪一颗 ⇒ 走拒绝那颗主人
      // `sanitizeRel`（⇔ Rust `api_rel`，同一张 `shared/pathFixtures.json` 成对判）。⛔ 用 `sanitizeRelName`：
      // 那颗是输入框名字消毒（丢段＋换字符＝静默改写），拿去当路径闸＝把用户点的那颗悄悄换成另一颗。
      const rel = sanitizeRel(String(args.file ?? ''));
      const uri = vscode.Uri.joinPath(projectRoot(context), ...rel.split('/'));
      // R504（#193·A4 导航批）：在场预检＝与桌面 `is_file` 那半对齐（两壳同码 NOT_FOUND）——
      // 旧形把不在场的颗交给 `openTextDocument`，抛的是 vscode 原生错（⇄ 桌面 NOT_FOUND＝同一发两种拒）。
      try { await then(vscode.workspace.fs.stat(uri)); }
      catch { throw new ToolError('NOT_FOUND', `[API_NOT_FOUND] jumpToSource：${rel} 在工程里找不到`, '', '文件可能在上一轮请求后被改名或删掉；先 fs.listDir 或 res.listProject 重找一次'); }
      const doc = await vscode.workspace.openTextDocument(uri);
      const editor = await vscode.window.showTextDocument(doc);
      const line = Math.max(0, Number(args.line ?? 0));
      editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.InCenter);
      editor.selection = new vscode.Selection(line, 0, line, 0);
      return null;
    }

    /* R344（用户硬尺②）：`agentConfig`/`agentRun` 两臂整颗摘除——扩展壳⛔ 自带 AI 引擎（spawn mock/aider/claude
       的运行时 `agentRuntime.ts` 同批删除）。桌面壳的同名臂照旧（protocol.rs→agent.rs），两颗臂的分岔在
       `tests/unit/tauriMirror.test.ts` 登记为 deskOnly（apiRequired 名册仍保 24——桌面 include_str! 吃它）。 */

    default:
      // 走到这里＝名册上有这颗而 switch 漏了一体（迁移时的真 bug 形状）。喊得响过"静默返回 undefined"。
      throw new Error(`[API_NOT_REGISTERED] ${method} 在 RPC_METHODS 名册上而 dispatchCore ⛔ 这一体（名册与实现漂移）`);
  }
}

// ── 把名册上的九颗登记成工具（唯一执行入口＝executeTool；闸、账、实参必填检查都在它那里）────
/** rpc 面各颗的**参数 schema**（文档＋校验双用）。`required` 只标"缺了必然失败"的两颗：
 *  其余几颗的旧实现本来就容缺（`args.items || []`、`?? ''`），⛔ 靠新增必填把老调用方判死。 */
/** ⚠ `export` 只为那颗成对判据（`shared/apiRequired.json` 的 `argTypes` 段 ⇔ 这里的**真身**逐颗相等，
 *  见 `tests/unit/tauriMirror.test.ts` 的 R234 格）：判据拿运行时对象比，⛔ 再拿正则比一遍文本。 */
export const RPC_SCHEMAS: Record<RpcMethod, { title: string; schema: ToolSchema }> = {
  getConfig: {
    title: '读宿主配置', schema: { type: 'object', properties: {} },
  },
  updateConfig: {
    title: '改宿主配置',
    schema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '要改的那颗键（写面名册内的相对名，如 sandbox.gridSize／language；名册外＝NOT_FOUND 拒单，那句里的颗数由名册现算）' },
        value: { type: ['string', 'number', 'boolean'], description: '新值——先按写面名册逐颗验过再写（类型/名单/上下限不合＝VALUE_REJECTED 拒单带 why；两颗 blankMeansUnset 字符串写空串＝没说）' },
      },
      required: ['key', 'value'],
    },
  },
  saveExportFile: {
    title: '宿主另存为',
    schema: {
      type: 'object',
      properties: {
        base64: { type: 'string', description: '要写出去的字节（base64；消息过 JSON 通道 ⇒ ⛔ 直接交 Uint8Array）' },
        defaultName: { type: 'string', description: '默认文件名（决定另存对话框的扩展名过滤器）' },
        mime: { type: 'string', description: '调用方语义标注（当前仅用于日志/文档）' },
      },
      required: ['base64', 'defaultName'],
    },
  },
  publishProblems: {
    title: '发 Problems',
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: '一条 = 一行 Problems；line=null 表示给不出行（⛔ 冒充第 1 行）',
          items: {
            type: 'object',
            properties: {
              fileName: { type: 'string', description: '工作区根相对路径' },
              line: { type: ['number', 'null'], description: '1-based；null = 未知' },
              message: { type: 'string' }, severity: { type: 'string', enum: ['error', 'warning'] },
            },
          },
        },
      },
    },
  },
  appendOutput: {
    title: '写输出面板',
    schema: { type: 'object', properties: { text: { type: 'string', description: '追加的原文（宿主不加工）' } } },
  },
  copyToSandbox: {
    title: '编译图落沙盒',
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          description: '第 0 颗 = 主电路；其余为子部件（逐颗落 `<name>.djs` 并写所在目录绑定表）',
          items: {
            type: 'object',
            properties: { name: { type: 'string', description: '`folder/name`，⛔ 带 .djs 后缀（宿主统一补）' }, content: { type: 'string', description: '画布序列化串 {cells:[…]}' } },
          },
        },
      },
    },
  },
  importLegacyData: {
    title: '旧档一次性搬运',
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: '旧 localStorage 档；X18 起可带身份三颗（key/role/bindings），带上就跟着落目录绑定表',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: '无扩展名的条目按 `.v` 落盘（源码那半颗的路径）' },
              content: { type: 'string' },
              key: { type: 'string', description: '旧档批内 id——只当这批的连接键用' },
              role: { type: 'string', enum: ['part'], description: '这颗是可编辑部件' },
              bindings: { type: 'object', description: 'celltype → 同批里那颗部件的旧 id（⛔ 名字：重名/消毒会连错档）' },
            },
          },
        },
      },
    },
  },
  getAllBindings: {
    title: '读绑定链',
    schema: { type: 'object', properties: { doc: { type: 'string', description: '根相对文档路径＝走目录链合并（近层覆盖）；不给＝项目根表原文' } } },
  },
  setDocBindings: {
    title: '写一份文档的绑定表',
    schema: {
      type: 'object',
      properties: {
        docName: { type: 'string', description: '根相对文档路径；表落在它的目录层' },
        bindings: { type: 'object', description: '只覆写**本文档**的条目（v0.4：别档前缀键⛔ 落本表、手编条目一颗不碰；本档一律产前缀键）' },
      },
    },
  },
  jumpToSource: {
    title: '跳到源码行',
    schema: {
      type: 'object',
      properties: { file: { type: 'string', description: '根相对路径' }, line: { type: 'number', description: '0-based（编辑器口径）' } },
      required: ['file'],
    },
  },
  /* R344（用户硬尺②）：`agentConfig`/`agentRun` 两颗 schema 随扩展壳同名臂整颗摘除（桌面壳的必填与实参形状
     仍由 `shared/apiRequired.json` 的 `methods`/`required`/`argTypes` 三段正本供着——protocol.rs include_str! 吃同一份）。 */
  status: {
    title: '读壳的姿态',
    schema: { type: 'object', properties: {} },
  },
  compileLogSnapshot: {
    title: '读编译留档（桌面宿主侧）',
    schema: { type: 'object', properties: {} },
  },
  agentApproval: {
    title: '审批回执（桌面浮卡）',
    schema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string', description: '浮卡事件里那颗 approvalId（＝账上 traceId 同串）' },
        approved: { type: 'boolean', description: 'true＝允许这一枪；false＝摇头（两者都算结算）' },
        choice: { type: 'string', description: '三选一卡的回执词（session/permanent/deny——§2.3 工程外三档；与 approved 二选一）' },
      },
      // 2026-11-07 块一 P1：approved 曾是必填＝三选一卡的 {approvalId,choice} 枪枪吃 BAD_ARGS、
      // 前端 .catch 吞掉、审批线程挂 540s（真机 vv-perm-tiers 实锤）。approved/choice 是二选一，都⛔ 必填。
      required: ['approvalId'],
    },
  },
  writeTextFile: {
    title: '写正文（桌面桥）',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对目标名（工程内；.djs/.verilogviz.json/.vv/⛔ 射程——画布与绑定表有各自的保存路）' },
        content: { type: 'string', description: '整段新正文（覆写式；这颗工具⛔ diff／补丁语义）' },
        overwrite: { type: 'boolean', description: '（2026-11-04 松绑后已无闸）覆写自动留版可回退；传不传都行' },
      },
      required: ['path', 'content'],
    },
  },
  listDocs: { title: '列工程 .djs 文档', schema: { type: 'object', properties: {} } },
  // R289／#191 两臂（R503·#193 翻案：两颗都上 mcp 面——回退那颗带 HITL 审批＋diff 预览，R327 逃生门按原文启用）
  listSnapshots: {
    title: '列这一档留过的版本（回退网消费端）',
    schema: {
      type: 'object',
      properties: { path: { type: 'string', description: '根相对档名（工程内；⛔ 绝对／盘符／`..`）' } },
      required: ['path'],
    },
  },
  restoreSnapshot: {
    title: '退回某一版（这一枪自己也走网）',
    schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '根相对档名' },
        seq: { type: 'number', description: '退回哪一版（问 listSnapshots 拿号）' },
      },
      required: ['path', 'seq'],
    },
  },
  openDoc: { title: '打开一份 .djs（桌面壳文件桥）', schema: { type: 'object', properties: { path: { type: 'string', description: '根相对 .djs 路径' } }, required: ['path'] } },
  newDoc: { title: '新建一份 .djs 并打开（桌面壳文件桥）', schema: { type: 'object', properties: { name: { type: 'string', description: '根相对档名，缺扩展名自动补 .djs' } }, required: ['name'] } },
  listSources: { title: '列工程 Verilog 源码', schema: { type: 'object', properties: {} } },
  readSource: {
    title: '读一份源码正文（桌面编译通路）',
    schema: {
      type: 'object',
      properties: { path: { type: 'string', description: '根相对路径；射程＝编译域 .v/.sv/.vh ∪ 部件 .djs/.gate，单颗有字节帽' } },
      required: ['path'],
    },
  },
  revealLastExport: {
    title: '一键开目录（导出落点）',
    // 无实参＝闸（⚠ 这句不进 schema——ToolSchema 那颗接口只收 type/properties/required；
    // 真描述 registerRpcTools 从契约那颗读，:793）：桥上⛔ 传路径，落点只在宿主手里
    schema: {
      type: 'object',
      properties: {},
    },
  },
};

/** activate 期调用（与 `registerDomainTools` 同拍）。
 *  ⛔ 用 `toolsFs`/`toolsDomain` 那种模块级 `registered` 布尔：那颗标志一旦为真，
 *  `activate` 第二次调用会整批跳过登记——而 M7 幂等测试恰恰靠"再启一遍"活着。
 *  按 id 在场与否跳过：重复 activate＝空转，清场后重激活仍能补齐。 */
export function registerRpcTools(): void {
  for (const method of RPC_METHODS) {
    if (getTool(`host.${method}`)) continue;
    const meta = RPC_SCHEMAS[method];
    // description 取**契约那颗**（`vv-api.defaults.json`），没有才退回标题。
    // ⚠ 旧形状这里写的是 `description: meta.title`＝把标题当说明，而 R166/R170 往契约 `description` 里写的
    //   "两条下落""帽的口径"那些话**没有任何读者**（现读：`sys.listTools:775`、`describeTool` 的 card:880、
    //   `apiDoc.ts:44` 三处一律读 registry 那颗 `tool.description`；契约 description 只在审批文案里出现＝
    //   对 read/none 的工具永远不响）。改在登记这一头＝一处修，三张脸同时拿到说明书。
    const desc = loadApiContract().tools[`host.${method}`]?.description || meta.title;
    registerTool({
      id: `host.${method}`, title: meta.title, description: desc,
      schema: meta.schema,
      // R503（#193·R327 逃生门启用）：回退卡的「查看改动」惰性钩子——审批前⛔ 读盘（多数枪人直接答）；
      // 点了才现读「盘上现文 ↔ 槽内容」折预览（rollback.ts::restoreDiffPreview，fs.writeTextFile 那颗的姊妹形）。
      ...(method === 'restoreSnapshot' ? {
        diffPreview: async (ctx: vscode.ExtensionContext, a: Record<string, unknown>) =>
          restoreDiffPreview(projectRoot(ctx), String(a.path ?? ''), typeof a.seq === 'number' ? a.seq : 0),
      } : {}),
      handler: async (ctx, args, caller) => dispatchCore(ctx, method, args, caller),
    });
  }
  // R505（#193·A6 设置写）：host.setConfig＝agent 侧设置写通道——契约面只有 mcp（⛔ RPC_METHODS：
  //  rpc 投影对账锁（vscodeShell）不带它、SettingsPanel 人面也⛔ 被拦在自己的设置页外），所以这里
  //  单独登记而⛔ 借上面那轮。schema 与桌面 schema_set_config 同形（必填 key/value；value 三型并集），
  //  类型路径归 mcpArgTypes 册对账（mcpArgTypes.test.ts 量运行时真身）；审批卡由 executeTool 按契约
  //  requiresApproval:true 自动发（approvalFacts 的 setConfig 事实形＝改哪颗键成什么值）。
  if (!getTool('host.setConfig')) {
    registerTool({
      id: 'host.setConfig',
      title: '改宿主配置（agent 面）',
      description: 'R505（#193·A6 设置写）agent 侧的设置写通道：实参与 host.updateConfig 同形（key＝写面名册内的相对名＋value），写前同一颗名册验——名册外＝NOT_FOUND、类型/名单/上下限不合＝VALUE_REJECTED 拒单带 why、key 空串＝BAD_ARGS；写靶同一家＝工程 .vscode/settings.json（桌面臂 JSONC 保形就地编辑——注释/尾逗号/BOM ⛔ 被抹，坏档拒写⛔ 覆盖），写完活画布收 configChanged 推送，回包＝新鲜 getConfig 同形（一次往返连刷新都带上）。⚠ 为什么不直接给 host.updateConfig 翻 mcp 面：这颗的 rpc 线是 SettingsPanel／设置页的人面通道，而扩展壳 rpc 线与 mcp 线同过审批闸（requiresApproval 翻上去＝人被自己的设置页拦住）——所以 agent 侧单开这颗：requiresApproval＝true，每枪过 HITL 审批卡（事实形＝改哪颗键成什么值，审批事实第 12 颗），点头才落盘。幂等写面，只落 mcp 端点（rpc 面的人面走 host.updateConfig，免卡）。',
      schema: {
        type: 'object',
        properties: {
          key: { type: 'string', description: '要改的那颗键（写面名册内的相对名，如 sandbox.gridSize／language；名册外＝NOT_FOUND 拒单，那句里的颗数由名册现算）' },
          value: { type: ['string', 'number', 'boolean'], description: '新值——先按写面名册逐颗验过再写（类型/名单/上下限不合＝VALUE_REJECTED 拒单带 why；两颗 blankMeansUnset 字符串写空串＝没说）' },
        },
        required: ['key', 'value'],
      },
      handler: async (ctx, args, caller) => updateConfigBody(ctx, args, caller, 'host.setConfig'),
    });
  }
  // R506（#193·A8）：host.initProject＝工程初始化上 mcp 面。语义主人＝vvProject.ts 的 initProject
  //  （命令 `verilogViz.initProject` 同一颗本体）；这里只做两件：调本体＋把 created/kept 的 uri.path
  //  归一成**根相对名**——桌面 init_project_at 回根相对名，两翼差分（host.initProject.normal）要同形。
  //  ⚠ 归一⛔ 挪进 vvProject：人面命令的回包照旧吃 uri.path（无其他消费者），在 handler 这一层归一
  //  ＝只动 mcp 面。零参（靶根＝工程根）；免审批（契约无 requiresApproval——fs.createFile 同款先例：
  //  建协议自己的两颗常量、无覆盖面）；动态 import：vvProject 静态 import 了本档的 projectRoot
  //  （apiAudit 那颗先例）。
  if (!getTool('host.initProject')) {
    registerTool({
      id: 'host.initProject',
      title: '初始化 .vv 工程骨架（幂等）',
        description: '幂等建 .vv 工程骨架两件：工程档案（协议模板）＋.gitignore（本机/易失不提交的规则表）。已存在的文件一颗不覆（手编内容神圣），只补缺；回 created/kept 两列根相对名。零参（靶根＝工程根）；免审批——建的是协议自己的两颗常量、无覆盖面。',
      schema: { type: 'object', properties: {} },
      handler: async (ctx) => {
        const { initProject } = await import('./vvProject');
        const rootPath = projectRoot(ctx).path;
        const rel = (p: string) => (rootPath && p.startsWith(`${rootPath}/`) ? p.slice(rootPath.length + 1) : p);
        const r = await initProject(ctx);
        return { created: r.created.map(rel), kept: r.kept.map(rel) };
      },
    });
  }
}
