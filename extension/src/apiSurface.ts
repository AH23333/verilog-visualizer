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
import defaults from '../api/vv-api.defaults.json';
import {
  foldApiOverlay, surfaceOpen, channelOpen as sharedChannelOpen,
  OVERLAY_ENTRY_KEYS as SHARED_OVERLAY_ENTRY_KEYS,
  type VVApiContract, type VVApiToolDef,
} from '../../shared/apiOverlay';

/** 类型正本＝`shared/apiOverlay.ts`（两壳同一份形状）。这里转出是给既有读者照旧 import 得到。 */
export type ApiToolDef = VVApiToolDef;
export type ApiContract = VVApiContract;
const DEFAULTS = defaults as unknown as ApiContract;
/** R176／R175：工程 `.vv/api.json` 每条目**可写**的字段＝那颗表（正本住 `shared/apiOverlay.ts`，转出给
 *  `contractSchemas.test.ts` 那把"两处名单必相等"的尺照旧吃得到）。
 *  改那颗表必同批改 `schemas/vv-api-overlay.schema.json` 的 `propertyNames`。 */
export const OVERLAY_ENTRY_KEYS = SHARED_OVERLAY_ENTRY_KEYS;
/** 合并后的生效契约（工程覆盖载入前＝默认账）。
 *  ⚠ `loadProjectApiOverride` 每次载入**都从默认账重算**——⛔ 让上一个工程/上一次载入的收窄留在身上：
 *    句头注写的"文件不存在＝静默"只有在这个前提下才是真话（否则"这扇没上闸"读成"没闸"，
 *    而 `sys.selfCheck` 会拿着上一份收窄说现在）。 */
let merged: ApiContract = DEFAULTS;

/** 上一次工程覆盖载入的结果留档（`sys.selfCheck` 与 `status` 共用一颗出口）：⛔ 让"被拒的原因"只活在会消失的弹窗里。 */
let lastOverride: { present: boolean; rejects: string[] } = { present: false, rejects: [] };
let lastClosed: string[] = [];
/** R200／#122：`narrowed` ＝**生效字段变了**（端点集／总开关／审批档），⛔ 是"对象身份变了"。
 *  旧写法 `merged !== DEFAULTS` 对任何一份被接受的档都恒真——`{"apiVersion":"1.0.0"}` 那种什么都没改的
 *  档也让自检说"已收窄"，而 `present` 已经说了"文件在场"⇒ 那颗数当时唯一的增量是一句读过头的话。 */
export function apiOverrideSnapshot(): { present: boolean; rejects: string[]; narrowed: boolean; closedSurfaces: string[] } {
  return { ...lastOverride, narrowed: lastFoldNarrowed, closedSurfaces: [...lastClosed] };
}
let lastFoldNarrowed = false;

export function loadApiContract(): ApiContract { return merged; }

/** 端点是否可调用此工具（闸②端点：总开关 ∧ 那颗工具自己的端点集；闸③档案见 `apiGrants.checkGrant`）。 */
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
 */
export async function loadProjectApiOverride(context: vscode.ExtensionContext): Promise<string[]> {
  merged = DEFAULTS;                                  // 从默认账重算（含"这扇没覆盖档"那一格）
  lastOverride = { present: false, rejects: [] };
  lastFoldNarrowed = false;
  lastClosed = [];
  const uri = vscode.Uri.joinPath(projectRootOf(context), '.vv', 'api.json');
  let raw: string;
  try { raw = new TextDecoder().decode(await then(vscode.workspace.fs.readFile(uri))); } catch { return []; }
  const fold = foldApiOverlay(DEFAULTS, raw);
  merged = fold.contract;
  lastOverride = { present: fold.present, rejects: fold.rejects };
  lastFoldNarrowed = fold.narrowed;
  lastClosed = fold.closedSurfaces;
  return fold.rejects;
}

function projectRootOf(context: vscode.ExtensionContext): vscode.Uri {
  const f = vscode.workspace.workspaceFolders?.[0];
  return f ? f.uri : context.extensionUri;
}
function then<T>(t: { then(onOk: (v: T) => void, onErr?: (e: unknown) => void): void }): Promise<T> {
  return new Promise<T>((res, rej) => t.then(res, (e) => rej(e)));
}
