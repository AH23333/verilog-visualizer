// ============================================================================
// 统一 API 层·读侧（CONFIG_PROTOCOL §9，阶段二）
// 内置默认契约 = 随包分发的工具账（vv-api.defaults.json，产品定义「有什么能力」）；
// 工程 `.vv/api.json` = 覆盖层（**只能收窄**：端点交集、总开关 AND、审批只许加严——§9.4 下限语义，
// 固有属性 perm/ref/sideEffects 出现在工程文件＝整份拒绝——想改属性是产品的权力，工程的权力是更严）。
// 对账锁（vscodeShell）双向钉死 rpc 投影＝dispatch 表；本文件的执行闸（dispatch 入口）是运行时第二道。
// R200／#116：那三条合并规则搬进 `shared/apiOverlay.ts` 一份主人，桌面壳的 Rust 镜像与这颗文件吃**同一张**
// `shared/apiOverlayFixtures.json`（成对判）——同一份工程⛔ 许两壳两种安全档。本文件只留"去问 vscode 要原文
// ＋ 模块级生效账"。
// ============================================================================
import * as vscode from 'vscode';
import { projectRoot } from './projectRootDomain';   // R434：闸②读 `.vv/api.json` 用的根＝工具写盘用的**那颗**根（旧形在这里另起一份回落，两颗回落不能同义）
import defaults from '../api/vv-api.defaults.json';
import {
  foldApiOverlay, overlayUnreadable, surfaceOpen, channelOpen as sharedChannelOpen,
  OVERLAY_ENTRY_KEYS as SHARED_OVERLAY_ENTRY_KEYS,
  type VVApiContract, type VVApiToolDef, type VVOverlayFold,
} from '../../shared/apiOverlay';
import { isFileAbsent, readFailFact } from '../../shared/fsReadState';   // R434／#204：什么算"查无那份档"＝一份主人

/** 类型正本＝`shared/apiOverlay.ts`（两壳同一份形状）。这里转出是给既有读者照旧 import 得到。 */
export type ApiToolDef = VVApiToolDef;
export type ApiContract = VVApiContract;
const DEFAULTS = defaults as unknown as ApiContract;
/** R176／R175：工程 `.vv/api.json` 每条目**可写**的字段＝那颗表（正本住 `shared/apiOverlay.ts`，转出给
 *  `contractSchemas.test.ts` 那把"两处名单必相等"的尺照旧吃得到）。
 *  改那颗表必同批改 `schemas/vv-api-overlay.schema.json` 的 `propertyNames`。 */
export const OVERLAY_ENTRY_KEYS = SHARED_OVERLAY_ENTRY_KEYS;
/** 合并后的生效契约（工程覆盖载入前＝默认账）。
 *  ⚠ `refreshApiContract` 每次载入**都从默认账重算**——⛔ 让上一个工程/上一次载入的收窄留在身上：
 *    句头注写的"文件不存在＝静默"只有在这个前提下才是真话（否则"这扇没上闸"读成"没闸"，
 *    而 `sys.selfCheck` 会拿着上一份收窄说现在）。 */
let merged: ApiContract = DEFAULTS;

/** 上一次工程覆盖载入的结果留档（`sys.selfCheck` 与 `status` 共用一颗出口）：⛔ 让"被拒的原因"只活在会消失的弹窗里。
 *  `readError`（R434／#204）＝三态的第三态：那份档在盘上而读不动（权限／占用／它是颗目录）时交事实串，
 *  其余两态交 `null`（⛔ 用 `undefined`：JSON 里那颗键会整颗消失＝与桌面 `gates::summary` 键集分岔）。 */
let lastOverride: { present: boolean; rejects: string[]; readError: string | null } = { present: false, rejects: [], readError: null };
let lastClosed: string[] = [];
/** R200／#122：`narrowed` ＝**生效字段变了**（端点集／总开关／审批档），⛔ 是"对象身份变了"。
 *  旧写法 `merged !== DEFAULTS` 对任何一份被接受的档都恒真——`{"apiVersion":"1.0.0"}` 那种什么都没改的
 *  档也让自检说"已收窄"，而 `present` 已经说了"文件在场"⇒ 那颗数当时唯一的增量是一句读过头的话。 */
export function apiOverrideSnapshot(): { present: boolean; rejects: string[]; narrowed: boolean; closedSurfaces: string[]; readError: string | null } {
  return { ...lastOverride, narrowed: lastFoldNarrowed, closedSurfaces: [...lastClosed] };
}
let lastFoldNarrowed = false;

export function loadApiContract(): ApiContract { return merged; }

/** 端点是否可调用此工具（闸②端点：总开关 ∧ 那颗工具自己的端点集；闸③档案见 `shared/apiGrants::grantAllows`，
 *  那份折结果由 `executeTool` 每枪现读——`apiGrants.freshGrants`，R240）。 */
export function canSurface(toolId: string, surface: 'ui' | 'rpc' | 'mcp' | 'cli'): boolean {
  return surfaceOpen(merged, toolId, surface);
}

/**
 * 闸②的**前一半**：那条线（端点总闸）此刻开没开。⛔ 带工具身份（R200／#140）。
 * 文档通道 `{vvh:'doc'}`⛔ 是任何一颗 tool——拿 `canSurface('doc.edit','doc')` 问会因"查无此颗"恒假
 * （`surfaceOpen` 第二行：⛔ 在册的 id＝拒），"加闸"就写成"永远拒"。`customEditors.ts` 的两颗写面问这颗。
 */
export function channelOpen(channel: 'ui' | 'rpc' | 'mcp' | 'cli' | 'doc'): boolean {
  return sharedChannelOpen(merged, channel);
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
 *
 * ⚠ **这颗就是那份档的"生效账"刷新点**（R242／#174）：桌面在**每一发决策**头上重折
 *  （`gates::effective(root)` 出现在 Rpc 支路・`doc_line_closed`・`status`・桥的 `handle_line`／`describe_tool`／`self_check`），
 *  扩展壳此前只在 activate 折一次 ⇒ 工程写下 `surfacesGlobal.doc=false` 之后，桌面下一发画布保存当场拒、
 *  VS Code 照旧让它写盘＝**闸②在两壳不同时刻生效**（与 #116 那半颗 grants 是同一族病，R240 已把 grants 那头收掉）。
 *  现在两个决策漏斗各刷一发：`toolRegistry.executeTool` 头上（盖住 ui/rpc/mcp 三条线＋预演＋姿态读数）・
 *  `customEditors` 文档通道那两颗写面之前（那条线⛔ 走 `executeTool`，#140 登记过）。
 * 隐式性没消（53 处读者仍走 `loadApiContract()`/`canSurface()` 这类同步出口，把实参穿下去是另议的工程），
 * **消的是过期性**：任何一发决策读到的都是**这一发起点时**盘上那份。
 */
export async function refreshApiContract(context: vscode.ExtensionContext): Promise<string[]> {
  merged = DEFAULTS;                                  // 从默认账重算（含"这扇没覆盖档"那一格）
  lastOverride = { present: false, rejects: [], readError: null };
  lastFoldNarrowed = false;
  lastClosed = [];
  const uri = vscode.Uri.joinPath(projectRoot(context), '.vv', 'api.json');
  let fold: VVOverlayFold;
  try {
    fold = foldApiOverlay(DEFAULTS, new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri))));
  } catch (e) {
    if (isFileAbsent(e)) return [];                   // 查无那份档＝静默（阶段一常态）
    fold = overlayUnreadable(DEFAULTS, readFailFact(e, uri.path));   // 在场而读不动＝第三态，不能折成"没那份档"
  }
  merged = fold.contract;
  lastOverride = { present: fold.present, rejects: fold.rejects, readError: fold.readError ?? null };
  lastFoldNarrowed = fold.narrowed;
  lastClosed = fold.closedSurfaces;
  return fold.rejects;
}

function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}
