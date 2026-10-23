/**
 * `verilogViz.*` 那 15 颗设置的**折叠主人**（R199／#116）。
 *
 * 为什么要有这颗文件：桌面壳的 `getConfig` 过去交回的是一颗**写死的 json! 字面量**（读盘 0 颗），
 * 而扩展壳那颗读 `vscode.workspace.getConfiguration('verilogViz')`——于是同一份工程里，
 * 用户在 VS Code 改得动的东西（顶层模块、yosys 选项、展平/优化、网格、仿真…）在独立桌面上
 * **既改不动也说不出来**：屏幕上那十几颗开关照样画，只是永远显示同一套默认值＝假权威。
 *
 * 这颗主人只管一件事：**给一份"原始值"（键→任意值），交回"能用的值"＋"哪些没认、为什么没认"**。
 * 两壳各自去拿原始值（扩展壳问 vscode，桌面壳读 `<工程根>/.vscode/settings.json`），
 * 拿到之后⛔ 各写一套取舍——取舍只许在这里有一份，桌面侧的 Rust 镜像由
 * `shared/hostConfigFixtures.json` 成对判（法同 `pathFixtures.json`／`scanFixtures.json`）。
 *
 * ⚠ 射程：`verilogViz.language` 那颗⛔ 在这张表里——它的读者是扩展壳自己的 i18n
 * （`extension/src/i18n.ts` 直接问 vscode），⛔ 经 `getConfig` 上屏，混进来会多骗一份"画布读得到语言"的假账。
 */

/** 折叠的取舍结果：`why` 是小码，句子上屏由界面层用 `t()` 拼（宿主⛔ 造整句中文）。 */
export interface VVIgnored { key: string; why: 'type' | 'range' | 'enum' | 'unknown' }

export interface VVFolded {
  compile: { topModule?: string; yosysOptions?: string; noFlatten: boolean; noOpt: boolean; autoRecompile: boolean };
  sandbox: {
    gridSize: number; showGrid: boolean; snapToGrid: boolean;
    wireStyle: 'metro' | 'orthogonal' | 'straight'; defaultBits: number;
    autoStartSim: boolean; simSpeedMs: number; foldConstants: boolean;
  };
  bindings: { policy: 'auto' | 'strict' };
}

/** 一颗键的约束——形状与 `extension/package.json` 的 `contributes.configuration.properties` 同义。 */
export interface VVSpec {
  key: string;                       // 相对名（不带 `verilogViz.` 前缀），与 vscode 的 `cfg.get(...)` 同串
  section: keyof VVFolded;
  type: 'string' | 'boolean' | 'number';
  def: unknown;
  enumOf?: readonly (string | number)[];  // 只许这几种值（越界＝回落默认并记账）；数字名单（defaultBits）与字符串名单（wireStyle）共用这一颗
  min?: number;
  max?: number;
  /** 空串＝"没说"（两颗字符串项：填了才算） */
  blankMeansUnset?: boolean;
}

/** 表本体：15 颗里经 `getConfig` 上屏的 14 颗（`language` 见上面那颗 ⚠）。 */
export const VV_SPECS: readonly VVSpec[] = [
  { key: 'compile.topModule', section: 'compile', type: 'string', def: '', blankMeansUnset: true },
  { key: 'compile.yosysOptions', section: 'compile', type: 'string', def: '', blankMeansUnset: true },
  { key: 'compile.noFlatten', section: 'compile', type: 'boolean', def: false },
  { key: 'compile.noOpt', section: 'compile', type: 'boolean', def: false },
  { key: 'compile.autoRecompile', section: 'compile', type: 'boolean', def: true },
  { key: 'sandbox.gridSize', section: 'sandbox', type: 'number', def: 16, min: 4, max: 64 },
  { key: 'sandbox.showGrid', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.snapToGrid', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.wireStyle', section: 'sandbox', type: 'string', def: 'metro', enumOf: ['metro', 'orthogonal', 'straight'] },
  { key: 'sandbox.defaultBits', section: 'sandbox', type: 'number', def: 1, enumOf: [1, 2, 4, 8, 16] },
  { key: 'sandbox.autoStartSim', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.simSpeedMs', section: 'sandbox', type: 'number', def: 10, min: 5, max: 200 },
  { key: 'sandbox.foldConstants', section: 'sandbox', type: 'boolean', def: true },
  { key: 'bindings.policy', section: 'bindings', type: 'string', def: 'auto', enumOf: ['auto', 'strict'] },
] as const;

const PREFIX = 'verilogViz.';
/** 这张表认识的三个域——只有落在这三域里的键才有资格被问"是不是拼错了"。 */
const DOMAINS = new Set(['compile', 'sandbox', 'bindings']);

/** 交回一颗"全默认"的折叠结果（⛔ 由调用方各抄一份默认值）。 */
export function vvDefaults(): VVFolded {
  const out = { compile: {}, sandbox: {}, bindings: {} } as unknown as VVFolded;
  for (const s of VV_SPECS) {
    (out[s.section] as Record<string, unknown>)[s.key.split('.').pop() as string] = s.def;
  }
  // 两颗 `blankMeansUnset` 的字符串项：默认空串＝"没说"，交回的是⛔ 这个键（与旧 `|| undefined` 同形）
  delete (out.compile as Record<string, unknown>).topModule;
  delete (out.compile as Record<string, unknown>).yosysOptions;
  return out;
}

/**
 * 把一份原始值折成可用的配置。
 * 认不出的键（类型不合／越界／不在名单）⛔ 静默吞：回落默认，同时在 `ignored` 里点名——
 * 界面上那句"有 N 颗没认"靠它说话（R172「帽咬了而那句不上屏」那一族的配置版）。
 */
export function foldVVSettings(raw: Record<string, unknown> | null | undefined): { cfg: VVFolded; ignored: VVIgnored[] } {
  const cfg = vvDefaults();
  const ignored: VVIgnored[] = [];
  const table = raw ?? {};
  for (const s of VV_SPECS) {
    const field = s.key.split('.').pop() as string;
    const candidates = [table[s.key], table[PREFIX + s.key]];
    const present = candidates.some((v) => v !== undefined && v !== null);
    if (!present) continue;
    const v = candidates.find((x) => x !== undefined && x !== null) as unknown;
    if (s.type === 'boolean') {
      if (typeof v !== 'boolean') { ignored.push({ key: s.key, why: 'type' }); continue; }
      (cfg[s.section] as Record<string, unknown>)[field] = v;
      continue;
    }
    if (s.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) { ignored.push({ key: s.key, why: 'type' }); continue; }
      if (s.enumOf && !(s.enumOf as readonly unknown[]).includes(v)) { ignored.push({ key: s.key, why: 'enum' }); continue; }
      if ((s.min !== undefined && v < s.min) || (s.max !== undefined && v > s.max)) { ignored.push({ key: s.key, why: 'range' }); continue; }
      (cfg[s.section] as Record<string, unknown>)[field] = v;
      continue;
    }
    if (typeof v !== 'string') { ignored.push({ key: s.key, why: 'type' }); continue; }
    if (s.enumOf && !s.enumOf.includes(v)) { ignored.push({ key: s.key, why: 'enum' }); continue; }
    if (s.blankMeansUnset && v === '') continue;                     // 空串＝没说，⛔ 记成忽略
    (cfg[s.section] as Record<string, unknown>)[field] = v;
  }
  // 拼错的键也要点名：用户以为那颗改了，其实它从来没被读过（`res.readBindingTables` 那颗 `extraKeys` 的配置版）。
  // ⛔ 这一族静默——「设置改了没生效」与「根本没这颗设置」在用户脸上是同一张脸。
  const known = new Set(VV_SPECS.map((s) => s.key));
  for (const k of Object.keys(table)) {
    const rel = k.startsWith(PREFIX) ? k.slice(PREFIX.length) : k;
    if (known.has(rel)) continue;
    if (!DOMAINS.has(rel.split('.')[0])) continue;                  // `editor.fontSize` 之类⛔ 归这张表管
    ignored.push({ key: rel, why: 'unknown' });
  }
  ignored.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));   // 两壳交回同一串顺序（Rust 那半颗照此排）
  return { cfg, ignored };
}
