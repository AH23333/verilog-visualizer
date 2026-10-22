// ============================================================================
// 统一 API 层·读侧（CONFIG_PROTOCOL §9，阶段二）
// 内置默认契约 = 随包分发的工具账（vv-api.defaults.json，产品定义「有什么能力」）；
// 工程 `.vv/api.json` = 覆盖层（**只能收窄**：端点交集、总开关 AND、审批只许加严——§9.4 下限语义，
// 固有属性 perm/ref/sideEffects 出现在工程文件＝整份拒绝——想改属性是产品的权力，工程的权力是更严）。
// 对账锁（vscodeShell）双向钉死 rpc 投影＝dispatch 表；本文件的执行闸（dispatch 入口）是运行时第二道。
// ============================================================================
import * as vscode from 'vscode';
import defaults from '../api/vv-api.defaults.json';

export interface ApiToolDef {
  perm: string;
  sideEffects: string;
  requiresApproval?: boolean;
  surfaces: string[];
  ref: string;
  timeoutMs?: number;
  maxConcurrent?: number;
  idempotent?: boolean;
  since?: string;
  description?: string;
  /** R173②：成功回值形状（人写、由 `tests/unit/contractReturns.test.ts` 拿假宿主的**真回包**逐颗对账）。
   *  语法正本＝`shared/returnsShape.ts` 头注＋`schemas/vv-api.schema.json` 那颗属性的 description（两处同源，⛔ 第三份说明书）。
   *  ⚠ 固有属性：说"这颗工具交回什么"是产品的权力，工程覆盖层写它＝整份拒绝（见下面 INTRINSIC）。 */
  returns: string;
}
export interface ApiContract {
  apiVersion: string;
  schemaVersion?: string;
  sources?: unknown;
  surfacesGlobal?: Record<string, boolean>;
  tools: Record<string, ApiToolDef>;
}
const DEFAULTS = defaults as ApiContract;
/** R176／R175：工程 `.vv/api.json` 每条目**可写**的字段＝下面这颗表（也正是在合并块里被读的那四颗）。
 *  改这颗必同批改 `schemas/vv-api-overlay.schema.json` 那颗 `propertyNames`——两处由
 *  `tests/unit/contractSchemas.test.ts` 逐颗钉相等（说明书与实现⛔ 各说各的＝本仓最常见的漂移形状）。 */
export const OVERLAY_ENTRY_KEYS = ['surfaces', 'requiresApproval', 'timeoutMs', 'maxConcurrent'];
/** 合并后的生效契约（工程覆盖载入前＝默认账）。
 *  ⚠ `loadProjectApiOverride` 每次载入**都从默认账重算**——⛔ 让上一个工程/上一次载入的收窄留在身上：
 *    句头注写的"文件不存在＝静默"只有在这个前提下才是真话（否则"这扇没上闸"读成"没闸"，
 *    而 `sys.selfCheck` 会拿着上一份收窄说现在）。 */
let merged: ApiContract = DEFAULTS;

/** 上一次工程覆盖载入的结果留档（`sys.selfCheck` 用）：⛔ 让"被拒的原因"只活在会消失的弹窗里。 */
let lastOverride: { present: boolean; rejects: string[] } = { present: false, rejects: [] };
export function apiOverrideSnapshot(): { present: boolean; rejects: string[]; narrowed: boolean } {
  return { ...lastOverride, narrowed: merged !== DEFAULTS };
}

export function loadApiContract(): ApiContract { return merged; }

/** 端点是否可调用此工具（闸 1∧闸 2；profile 授权闸接入在 api.grants 落地刀）。 */
export function canSurface(toolId: string, surface: 'ui' | 'rpc' | 'mcp' | 'cli'): boolean {
  if ((merged.surfacesGlobal?.[surface] ?? true) === false) return false;
  const t = merged.tools[toolId];
  return !!t && t.surfaces.includes(surface);
}

/** rpc method → tool id 反查（全表 ref 匹配；surfaces 开没开交给 canSurface 判——
 *  工程把某工具 rpc 裁光时报「SURFACE_DENIED」而非「NOT_REGISTERED」，文案各归各位）。 */
export function toolIdForRpc(method: string): string | undefined {
  for (const [id, t] of Object.entries(merged.tools)) if (t.ref === method) return id;
  return undefined;
}

/**
 * 读工程层 `.vv/api.json` 并合并（只收窄）；返回被拒原因数组（合法时为空）。
 * 文件不存在＝静默（阶段一常态）。
 */
export async function loadProjectApiOverride(context: vscode.ExtensionContext): Promise<string[]> {
  const rejects: string[] = [];
  merged = DEFAULTS;                                  // 从默认账重算（含"这扇没覆盖档"那一格）
  lastOverride = { present: false, rejects: [] };
  const uri = vscode.Uri.joinPath(projectRootOf(context), '.vv', 'api.json');
  let raw: string;
  try { raw = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri))); } catch { return rejects; }
  lastOverride = { present: true, rejects: [] };
  let proj: Partial<ApiContract> & Record<string, unknown>;
  try { proj = JSON.parse(raw); } catch {
    const r = ['api.json 解析失败：沿用默认账'];
    lastOverride = { present: true, rejects: r };
    return r;
  }
  // 固有属性越权检测：工程文件里出现 perm/ref/sideEffects/returns 任一 ⇒ 整份拒绝（下限不可谈）。
  // R173② 把 `returns` 收进这一组：它⛔ 是"这条线能不能打"的开关，而是"这颗工具交回什么"的**产品说法**——
  // 让工程层改它＝让某个仓库替所有调用方重写接口文档，而且改完运行时⛔ 任何地方看得出（闸②③照旧放行）。
  const INTRINSIC = ['perm', 'ref', 'sideEffects', 'returns'];
  // R176：工程档**认得**的字段＝下面这两张表，一颗⛔ 多。此前合并块只读那四颗，写第五颗（`surface` 少个 s、
  // `ioSchema`、或照 §9.1 那份过期示例写的任何名字）＝**一声不响地忽略**——"我以为把这颗裁到只剩 mcp 面了"
  // 与"其实⛔ 裁过"两张脸同一颗数。姿态照 apiGrants 头注那句"紧告警宽运行"：逐颗点名，⛔ 整份拒绝。
  // 与 schemas/vv-api-overlay.schema.json 那两份名单由 contractSchemas.test.ts 逐颗钉相等（三处同源）。
  const OVERLAY_TOP_KEYS = ['$schema', 'kind', 'schemaVersion', 'apiVersion', 'sources', 'surfacesGlobal', 'tools'];
  for (const k of Object.keys(proj)) {
    if (!OVERLAY_TOP_KEYS.includes(k)) {
      rejects.push(`忽略（⛔ 整份拒绝）：顶层字段「${k}」本层⛔ 认得，可写的只有 ${OVERLAY_TOP_KEYS.join('/')}`);
    }
  }
  for (const [id, t] of Object.entries((proj.tools || {}) as Record<string, any>)) {
    if (!DEFAULTS.tools[id]) { rejects.push(`未知工具 ${id}（默认账无此登记）：忽略该行`); continue; }
    const intr = INTRINSIC.filter((k) => t[k] !== undefined);
    if (intr.length) {
      const r = [`工程 api.json 试图改动固有属性 [${intr.join(',')}]（${id}）：整份拒绝，沿用默认账`];
      lastOverride = { present: true, rejects: r };
      return r;
    }
    const unknown = Object.keys(t).filter((k) => !OVERLAY_ENTRY_KEYS.includes(k));
    if (unknown.length) rejects.push(`忽略（⛔ 整份拒绝）：${id} 的字段 ${unknown.join(', ')} 本层⛔ 认得，可写的只有 ${OVERLAY_ENTRY_KEYS.join('/')}`);
  }
  const tools: Record<string, ApiToolDef> = { ...DEFAULTS.tools };
  for (const [id, ov] of Object.entries((proj.tools || {}) as Record<string, Partial<ApiToolDef>>)) {
    if (!DEFAULTS.tools[id]) continue;
    const base = DEFAULTS.tools[id];
    const surfaces = Array.isArray(ov.surfaces) ? base.surfaces.filter((s) => ov.surfaces!.includes(s)) : base.surfaces;
    tools[id] = {
      ...base,
      surfaces,
      requiresApproval: base.requiresApproval === true || ov.requiresApproval === true,   // 只许加严
      timeoutMs: ov.timeoutMs ? Math.min(base.timeoutMs ?? ov.timeoutMs, ov.timeoutMs) : base.timeoutMs,
      maxConcurrent: ov.maxConcurrent ? Math.min(base.maxConcurrent ?? ov.maxConcurrent, ov.maxConcurrent) : base.maxConcurrent,
    };
  }
  const sg = { ...DEFAULTS.surfacesGlobal };
  for (const [k, v] of Object.entries(proj.surfacesGlobal || {})) if (v === false) sg[k] = false;    // 总开关只许关
  merged = { ...DEFAULTS, apiVersion: proj.apiVersion || DEFAULTS.apiVersion, surfacesGlobal: sg, tools };
  lastOverride = { present: true, rejects };
  return rejects;
}

function projectRootOf(context: vscode.ExtensionContext): vscode.Uri {
  const f = vscode.workspace.workspaceFolders?.[0];
  return f ? f.uri : context.extensionUri;
}
function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}
