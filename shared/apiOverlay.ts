/**
 * 工程收窄档 `.vv/api.json` 的**折叠主人**（R200／#116 后半，+#122/#126 一并落在这里）。
 *
 * 为什么要有这颗文件：合并语义此前只住 `extension/src/apiSurface.ts` 一侧，而
 * `src-tauri/src/` 对 `api.json` 现读**零命中**——同一份工程目录里用户写下的"这颗工具在本工程只许
 * 走 mcp 面／把那台端点整台关掉"，在 VS Code 里是真闸，在独立桌面上⛔ 有人读＝**两壳安全档不同**
 * （工程层说"更严"，桌面答"照旧放开"）。取舍规则⛔ 许有两套，法同 `shared/hostConfig.ts`：
 * 两壳各自去拿"原始文本"（扩展壳问 `workspace.fs`，桌面壳 `std::fs::read_to_string`），
 * 拿到之后一律交给这颗主人折；Rust 那份镜像由 `shared/apiOverlayFixtures.json` **成对判**。
 *
 * 三条硬语义（改任何一条都要同批改 `schemas/vv-api-overlay.schema.json` 与那把防漂尺）：
 *  ① **只收窄**：`surfaces` 与默认账取交集、`surfacesGlobal` 只许关、`requiresApproval` 只许加严、
 *     `timeoutMs`/`maxConcurrent` 取 min。想放宽＝写不动（⛔ 是"拒"，是"折不动"——按默认账留下并逐颗点名）。
 *  ② **固有属性不可谈**：条目里出现 `perm`/`ref`/`sideEffects`/`returns` 任一＝**整份拒绝**并沿用默认账
 *     （说"这颗工具是什么"是产品的权力，工程的权力是更严）。
 *  ③ **紧告警宽运行**：⛔ 认识的字段/工具 id ⇒ 逐颗点名进 `rejects`，但那一条调用照常走
 *     （姿态照 `apiGrants.ts` 头注那句；静默忽略＝"我以为裁过了"与"其实⛔ 裁过"两张脸同一颗数）。
 *
 * ⚠ `narrowed` 的口径（#122）：比的是**生效字段**（端点集／总开关／审批档），⛔ 是"对象身份变了"。
 *   旧写法 `merged !== DEFAULTS` 对任何一份**被接受**的档都恒真——于是 `{"apiVersion":"1.0.0"}`
 *   这种什么都没改的档也让 `sys.selfCheck` 报"已收窄"，而 `present` 已经说了"文件在场"。
 */

export interface VVApiToolDef {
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
  returns: string;
}

export interface VVApiContract {
  apiVersion: string;
  schemaVersion?: string;
  sources?: unknown;
  surfacesGlobal?: Record<string, boolean>;
  tools: Record<string, VVApiToolDef>;
}

export interface VVOverlayFold {
  /** 生效账：被接受＝折好的那份；整份拒绝／解析失败＝默认账**原样**（⛔ 留半个改动在身上）。 */
  contract: VVApiContract;
  /** 逐颗点名的告警（合法且没野字段＝空数组）。进 `sys.selfCheck.findings`，⛔ 只活在会消失的弹窗里。 */
  rejects: string[];
  /** 在盘上读到了这份档（读到但解析失败也算在场）。 */
  present: boolean;
  /** 生效字段真的变了＝收窄**起作用了**。口径见文件头 ⚠。 */
  narrowed: boolean;
  /** 因这份档而被关掉的端点（`surfacesGlobal` 里从 true 折成 false 的那些）。 */
  closedSurfaces: string[];
}

/**
 * 工程档每条目**可写**的字段。⚠ 这颗表与 `schemas/vv-api-overlay.schema.json` 的 `propertyNames`
 * 两处同源，由 `tests/unit/contractSchemas.test.ts` 逐颗钉相等（说明书与实现⛔ 各说各的＝本仓最常见的漂移形状）。
 */
export const OVERLAY_ENTRY_KEYS = ['surfaces', 'requiresApproval', 'timeoutMs', 'maxConcurrent'];
/** 顶层可写的键（`$schema`/`kind` 那两颗是给人和工具看的标记位）。 */
export const OVERLAY_TOP_KEYS = ['$schema', 'kind', 'schemaVersion', 'apiVersion', 'sources', 'surfacesGlobal', 'tools'];
/**
 * 出现即**整份拒绝**的固有属性：说"这颗工具是什么"⛔ 是工程的权力。
 * R173② 把 `returns` 收进这一组：它⛔ 是"这条线能不能打"的开关，而是"这颗工具交回什么"的**产品说法**——
 * 让工程层改它＝让某个仓库替所有调用方重写接口文档，而且改完运行时⛔ 任何地方看得出（闸②③照旧放行）。
 */
export const INTRINSIC_KEYS = ['perm', 'ref', 'sideEffects', 'returns'];
/** 端点词表（`canSurface` 的第四维 `cli` 由 `surfacesGlobal.cli` 总开关关着，⛔ 等于这颗端点存在）。 */
export const SURFACE_NAMES = ['ui', 'rpc', 'mcp', 'cli'];

/** 只比较**会被闸读到的**字段——`description`/`since` 之类改了⛔ 改变任何判定，因此⛔ 算收窄。 */
function effectiveShape(c: VVApiContract): string {
  const tools = Object.keys(c.tools).sort().map((k) => {
    const t = c.tools[k];
    return `${k}|${[...t.surfaces].sort().join('+')}|${t.requiresApproval === true ? 'A' : '-'}`;
  }).join(',');
  const sg = SURFACE_NAMES.map((s) => `${s}=${c.surfacesGlobal?.[s] === false ? 'off' : 'on'}`).join(',');
  return `${sg}::{${tools}}`;
}

/**
 * 把一份工程覆盖档折进默认账。`raw` ＝文件原文（`null`/`undefined`＝这份档⛔ 在场，静默常态）。
 * 纯函数：⛔ 读盘、⛔ 碰 vscode、⛔ 造整句人话（句子由界面层 `t()` 拼）。
 */
export function foldApiOverlay(defaults: VVApiContract, raw: string | null | undefined): VVOverlayFold {
  const base: VVOverlayFold = {
    contract: defaults, rejects: [], present: raw !== null && raw !== undefined,
    narrowed: false, closedSurfaces: [],
  };
  if (base.present === false) return base;

  const text = String(raw);
  let proj: Partial<VVApiContract> & Record<string, unknown>;
  try {
    proj = JSON.parse(text);
  } catch {
    return { ...base, rejects: ['api.json 解析失败：沿用默认账'] };
  }

  const rejects: string[] = [];
  for (const k of Object.keys(proj ?? {})) {
    if (!OVERLAY_TOP_KEYS.includes(k)) {
      rejects.push(`忽略（⛔ 整份拒绝）：顶层字段「${k}」本层⛔ 认得，可写的只有 ${OVERLAY_TOP_KEYS.join('/')}`);
    }
  }

  const projTools = (proj.tools ?? {}) as Record<string, Partial<VVApiToolDef> & Record<string, unknown>>;
  for (const [id, t] of Object.entries(projTools)) {
    if (!defaults.tools[id]) {
      rejects.push(`未知工具 ${id}（默认账无此登记）：忽略该行`);
      continue;
    }
    const intr = INTRINSIC_KEYS.filter((k) => t[k] !== undefined);
    if (intr.length) {
      // 固有属性越权＝下限不可谈：整份拒绝，默认账一颗⛔ 动（此前那些"逐颗点名"的告警也跟着作废）。
      return {
        ...base,
        rejects: [`工程 api.json 试图改动固有属性 [${intr.join(',')}]（${id}）：整份拒绝，沿用默认账`],
      };
    }
    const unknown = Object.keys(t).filter((k) => !OVERLAY_ENTRY_KEYS.includes(k));
    if (unknown.length) {
      rejects.push(`忽略（⛔ 整份拒绝）：${id} 的字段 ${unknown.join(', ')} 本层⛔ 认得，可写的只有 ${OVERLAY_ENTRY_KEYS.join('/')}`);
    }
  }

  const tools: Record<string, VVApiToolDef> = { ...defaults.tools };
  for (const [id, ov] of Object.entries(projTools)) {
    if (!defaults.tools[id]) continue;
    const d = defaults.tools[id];
    const surfaces = Array.isArray(ov.surfaces) ? d.surfaces.filter((s) => (ov.surfaces as string[]).includes(s)) : d.surfaces;
    tools[id] = {
      ...d,
      surfaces,
      requiresApproval: d.requiresApproval === true || ov.requiresApproval === true,   // 只许加严
      timeoutMs: ov.timeoutMs ? Math.min(d.timeoutMs ?? ov.timeoutMs, ov.timeoutMs) : d.timeoutMs,
      maxConcurrent: ov.maxConcurrent ? Math.min(d.maxConcurrent ?? ov.maxConcurrent, ov.maxConcurrent) : d.maxConcurrent,
    };
  }
  const surfacesGlobal = { ...defaults.surfacesGlobal };
  for (const [k, v] of Object.entries((proj.surfacesGlobal ?? {}) as Record<string, unknown>)) {
    if (v === false) surfacesGlobal[k] = false;                                        // 总开关只许关
  }

  const contract: VVApiContract = {
    ...defaults,
    apiVersion: (proj.apiVersion as string) || defaults.apiVersion,
    surfacesGlobal,
    tools,
  };
  const closedSurfaces = SURFACE_NAMES.filter((s) => surfacesGlobal[s] === false && defaults.surfacesGlobal?.[s] !== false);
  return {
    contract,
    rejects,
    present: true,
    narrowed: effectiveShape(contract) !== effectiveShape(defaults),
    closedSurfaces,
  };
}

/** 闸②唯一判定入口（两壳同问法）：总开关 ∧ 那颗工具自己的端点集。 */
export function surfaceOpen(c: VVApiContract, toolId: string, surface: string): boolean {
  if (c.surfacesGlobal?.[surface] === false) return false;
  const t = c.tools[toolId];
  return !!t && t.surfaces.includes(surface);
}
