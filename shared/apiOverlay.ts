/**
 * 工程收窄档 `.vv/api.json` 的**折叠主人**（R200／#116 后半，+#122/#126 一并落在这里）。
 *
 * 为什么要有这颗文件：合并语义此前只住 `extension/src/apiSurface.ts` 一侧，而
 * `src-tauri/src/` 对 `api.json` 现读**零命中**——同一份工程目录里用户写下的"这颗工具在本工程只许
 * 走 mcp 面／把那台端点整台关掉"，在 VS Code 里是真闸，在独立桌面上⛔ 有人读＝**两壳安全档不同**（⚠ 这句自 R200 束1／#140 起**已过期**：桌面现读 `surface_open`・`channel_open`・`grant_allows` 三线都问，见 `protocol.rs:1265/184`・`mcpserver.rs:449`）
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
 * ⚠ `narrowed` 的口径（#122）：比的是**生效字段**（端点集／总开关／审批档／两颗旋钮——#121 落地后旋钮有读者），⛔ 是"对象身份变了"。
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
  /** 三态的第三态（R434／#204）：档**在场而读不动**时＝事实串（哪颗档＋哪一发错），其余两态＝`undefined`。
   *  ⚠ 它⛔ 是句子（造句归界面层与自检 findings）；它与 `present:true` 同时出现，而 `narrowed` 必为 false——
   *  那句"收窄没生效"要有人替用户说出来，⛔ 让他以为闸在跑。桌面镜像＝`gates::Fold::read_error`。 */
  readError?: string;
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
/** 顶层可写的键（`$schema`/`kind` 那两颗是给人和工具看的标记位）。R209／#136：`sources` 摘掉——
 * 它在两份 schema 里承诺 builtin/project 之分，而运行期零读者（枚举值"project"从来折不出来）。 */
export const OVERLAY_TOP_KEYS = ['$schema', 'kind', 'schemaVersion', 'apiVersion', 'surfacesGlobal', 'tools'];
/**
 * 出现即**整份拒绝**的固有属性：说"这颗工具是什么"⛔ 是工程的权力。
 * R173② 把 `returns` 收进这一组：它⛔ 是"这条线能不能打"的开关，而是"这颗工具交回什么"的**产品说法**——
 * 让工程层改它＝让某个仓库替所有调用方重写接口文档，而且改完运行时⛔ 任何地方看得出（闸②③照旧放行）。
 */
export const INTRINSIC_KEYS = ['perm', 'ref', 'sideEffects', 'returns'];
/**
 * 端点词表（`canSurface` 的第四维 `cli` 由 `surfacesGlobal.cli` 总开关关着，⛔ 等于这颗端点存在）。
 * R200／#140 加第五颗 `doc`：`{vvh:'doc'}` 是画布保存 `.djs` 与「写全绑定」走的那条**线**，
 * 而这条线此前⛔ 在这张词表里——工程写 `surfacesGlobal:{rpc:false}` 只能裁掉画布问宿主的 RPC，
 * 文档通道照旧写盘＝闸②的声明在这条路上⛔ 兑现（两壳同坏，见 `docs/CONFIG_PROTOCOL.md` §9 那张调用方表）。
 * ⚠ `doc` 默认开（`vv-api.defaults.json` 里写 `true`）：新增词表⛔ 得改变任何一份现有工程的运行档。
 */
export const SURFACE_NAMES = ['ui', 'rpc', 'mcp', 'cli', 'doc'];

/** 只比较**会被闸读到的**字段——`description`/`since` 之类改了⛔ 改变任何判定，因此⛔ 算收窄。
 *  R208（#121）起两颗旋钮进名册：`mcp/mcp-server.cjs` 的超时分档与每工具并发帽现在吃它们
 *  （此前折进去没人管＝⛔ 算收窄；消费点落地＝改旋钮改的是真实等待与排队，进名册）。 */
function effectiveShape(c: VVApiContract): string {
  const tools = Object.keys(c.tools).sort().map((k) => {
    const t = c.tools[k];
    return `${k}|${[...t.surfaces].sort().join('+')}|${t.requiresApproval === true ? 'A' : '-'}|${t.timeoutMs ?? ''}|${t.maxConcurrent ?? ''}`;
  }).join(',');
  const sg = SURFACE_NAMES.map((s) => `${s}=${c.surfacesGlobal?.[s] === false ? 'off' : 'on'}`).join(',');
  return `${sg}::{${tools}}`;
}

/**
 * 版本号比较（`x.y.z` 三段数字，缺段/非数字段当 0）：只回答"工程声称的那棵比内置的新吗"。
 * ⚠ **⛔ 只比 major**——内置契约现读 `0.1.0`（`extension/api/vv-api.defaults.json:3`），0.x 下"major 才红"永不触发＝死规则（#144）。
 * 句子与这颗比较的镜像住 `src-tauri/src/gates.rs::version_newer`，两壳吃同一张 `apiOverlayFixtures.json`。
 */
export function isVersionNewer(candidate: string, baseline: string): boolean {
  const parts = (v: string): number[] => [0, 1, 2].map((i) => parseInt(v.split('.')[i] ?? '', 10) || 0);
  const a = parts(candidate), b = parts(baseline);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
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
    // R643：BOM 剥除＝shared/apiGrants.ts:78 同族先例——带 BOM 的 api.json 旧形静默「沿用默认账」
    // ＝用户工程契约整份清零无吼（三态最阴形）。
    proj = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ...base, rejects: ['api.json 解析失败：沿用默认账'] };
  }

  const rejects: string[] = [];
  for (const k of Object.keys(proj ?? {})) {
    if (!OVERLAY_TOP_KEYS.includes(k)) {
      rejects.push(`忽略（不会整份拒绝）：顶层字段「${k}」本层不认识，可写的只有 ${OVERLAY_TOP_KEYS.join('/')}`);
    }
  }
  // R200／#144：工程**声称**的契约版本比内置那棵新 ⇒ 点名一句，而档**照折**（工程显式关掉的端点⛔ 因此复活）。
  // 走现成的 `rejects` 出口＝角标／只读面板／`sys.selfCheck` 的 `verdict` 三处自动念得到，⛔ 为此新增一颗 readout 键。
  const claimedVersion = typeof proj.apiVersion === 'string' ? proj.apiVersion : '';
  const baselineVersion = typeof defaults.apiVersion === 'string' ? defaults.apiVersion : '';
  if (claimedVersion && isVersionNewer(claimedVersion, baselineVersion)) {
    rejects.push(`契约版本比本程序新（工程 ${claimedVersion} > 内置 ${baselineVersion}）：这轮照它的收窄走，但本程序不认识它声称的新能力`);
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
      rejects.push(`忽略（不会整份拒绝）：${id} 的字段 ${unknown.join(', ')} 本层不认识，可写的只有 ${OVERLAY_ENTRY_KEYS.join('/')}`);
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

/**
 * 三态的**第三态**怎么折（R434／#204）：档在盘上而读不动（权限／被占用／它是颗目录）＝
 * `present` 仍为真（它确实在那里），而生效账＝默认账（⛔ 假装那份收窄在跑）。
 * 两颗读者（扩展壳 `apiSurface.refreshApiContract`・桌面 `gates::effective`）只负责**分类**
 * （查无／读不动），折法只有这一处主人——与 `foldApiOverlay` 同一颗理由：同一份工程⛔ 许两壳两种下落。
 */
export function overlayUnreadable(defaults: VVApiContract, fact: string): VVOverlayFold {
  return { ...foldApiOverlay(defaults, null), present: true, readError: fact };
}

/** 闸②唯一判定入口（两壳同问法）：总开关 ∧ 那颗工具自己的端点集。 */
export function surfaceOpen(c: VVApiContract, toolId: string, surface: string): boolean {
  if (c.surfacesGlobal?.[surface] === false) return false;
  const t = c.tools[toolId];
  return !!t && t.surfaces.includes(surface);
}

/**
 * 闸②的**前一半**：那条线（端点总闸）此刻开没开。⛔ 带工具身份。
 *
 * 为什么要单独一颗（R200／#140）：文档通道 `{vvh:'doc'}` 是画布保存 `.djs` 与「写全绑定」走的那条线，
 * 它⛔ 住在任何一颗 tool 的 `surfaces` 里——拿 `surfaceOpen(contract,'doc.edit','doc')` 问会因"查无此颗"
 * 而恒假（`surfaceOpen` 的第二行：⛔ 在册的 id＝拒），于是"加闸"写成"永远拒"。
 * 这条线的准入问题就是**总闸问题**，所以问这颗；两壳同一份形状、同一张成对夹具（`apiOverlayFixtures.json`）。
 */
export function channelOpen(c: VVApiContract, channel: string): boolean {
  return c.surfacesGlobal?.[channel] !== false;
}
