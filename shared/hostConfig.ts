/**
 * `verilogViz.*` 那 19 颗设置的**折叠主人**（R199／#116）。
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
 * ⚠ 射程：`verilogViz.language` 那颗⛔ 在这张表的 17 颗里（它⛔ 进画布那份折叠值，混进来会多骗一份"画布读得到语言"的假账）。
 *   R200／#158 现读更正：这句原本写"它的读者是扩展壳自己的 i18n（直接问 vscode）"——**⛔ 成立**：
 *   `webviewAssets.ts` 过去只问 `vscode.env.language`＝**IDE 显示语言**，那颗**设置键**在束20 之前**两壳都⛔ 任何读者**
 *   （桌面更连注入点都没）。本批起那颗键的取舍住 `shared/languageOwner.ts::resolveLanguage`（⛔ 第三份说明书），
 *   桌面那一半仍欠（要一颗"渲染前就拿得到"的宿主进路，见 #158 下半）。
 *   R236／#171 再更正一次：**"它⛔ 上屏"这半句已随实现过期**——两壳 `getConfig` 现在都交 `languageRaw`，
 *   那颗键有真读者、⛔ 却在**写面**名册外（`updateConfig` 对它发 NOT_FOUND）⇒ 用户改界面语言只剩手改
 *   `.vscode/settings.json` 一条路。折面照旧⛔ 收它（画布那份值⛔ 该多一颗"语言"），**写面另出名册**＝`VV_WRITEABLE`。
 */

/** 折叠的取舍结果：`why` 是小码，句子上屏由界面层用 `t()` 拼（宿主⛔ 造整句中文）。 */
export interface VVIgnored { key: string; why: 'type' | 'range' | 'enum' | 'unknown' }

export interface VVFolded {
  compile: { topModule?: string; yosysOptions?: string; noFlatten: boolean; noOpt: boolean; autoRecompile: boolean; timeoutMs: number };
  sandbox: {
    gridSize: number; showGrid: boolean; snapToGrid: boolean;
    wireStyle: 'metro' | 'orthogonal' | 'straight'; defaultBits: number;
    autoStartSim: boolean; simSpeedMs: number; foldConstants: boolean;
  };
  bindings: { policy: 'auto' | 'strict' };
  /** R200／#115 后半：面板那颗"谁在答"的**持久**出处（名单＝`shared/agentBackends.json` 的三颗 id）。 */
  agent: { backend: 'mock' | 'aider' | 'claude' };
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

/** 表本体：19 颗里经 `getConfig` 上屏的 17 颗（`language` 见上面那颗 ⚠；`mcp.allowOutsideProject`＝扩展壳自家直读的 MCP 围栏键，⛔ 进画布折叠值；R252 加 agent.allowShell；CO-H1 加 compile.timeoutMs）。 */
export const VV_SPECS: readonly VVSpec[] = [
  { key: 'compile.topModule', section: 'compile', type: 'string', def: '', blankMeansUnset: true },
  { key: 'compile.yosysOptions', section: 'compile', type: 'string', def: '', blankMeansUnset: true },
  { key: 'compile.noFlatten', section: 'compile', type: 'boolean', def: false },
  { key: 'compile.noOpt', section: 'compile', type: 'boolean', def: false },
  { key: 'compile.autoRecompile', section: 'compile', type: 'boolean', def: true },
  // CO-H1：编译 worker 看门狗的硬时限（毫秒）。worker 挂死（post 永不回执）⇒ inFlight 永挂 ⇒
  // autoRecompile 队列永停——到点＝走既有真杀路径＋TIMEOUT 拒（⛔ 发明第二套取消语义）。
  // 默认＝P99 编译时长的宽容倍数（典型工程秒级；这颗臂只咬真挂死，⛔ 抢正常慢编译的活），
  // 与 `verilogWorkerClient.ts` 的回落默认同值（compileWorker.test.ts ⑤ 钉相等）。
  { key: 'compile.timeoutMs', section: 'compile', type: 'number', def: 120000, min: 5000, max: 3600000 },
  { key: 'sandbox.gridSize', section: 'sandbox', type: 'number', def: 16, min: 4, max: 64 },
  { key: 'sandbox.showGrid', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.snapToGrid', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.wireStyle', section: 'sandbox', type: 'string', def: 'metro', enumOf: ['metro', 'orthogonal', 'straight'] },
  { key: 'sandbox.defaultBits', section: 'sandbox', type: 'number', def: 1, enumOf: [1, 2, 4, 8, 16] },
  { key: 'sandbox.autoStartSim', section: 'sandbox', type: 'boolean', def: true },
  { key: 'sandbox.simSpeedMs', section: 'sandbox', type: 'number', def: 10, min: 5, max: 200 },
  { key: 'sandbox.foldConstants', section: 'sandbox', type: 'boolean', def: true },
  { key: 'bindings.policy', section: 'bindings', type: 'string', def: 'auto', enumOf: ['auto', 'strict'] },
  // R200／#115 后半：那颗"现在哪颗后端在答"从今往后有一份主人。名单与 `shared/agentBackends.json` 那几颗 id 同串
  // （`tauriMirror` 的 ①-k 钉这条等式——两壳各列一份后端名册正是 #139 吃过的那次分家；Agent 地基线批①加员 opencode）。
  { key: 'agent.backend', section: 'agent', type: 'string', def: 'mock', enumOf: ['mock', 'aider', 'claude', 'opencode'] },
  // R252／#177 前半：T3 逐项开关（AGENT_ARCH_DECISION §10.3「穿透开关即规则配置」的兑现）。默认 false＝逃生舱锁着；
  // 每一枪 sys.exec 在两壳都**现读**这颗（R242/#174 口径：⛔ 拿启动旧快照当真值）——改了 settings 下一枪就变脸。
  { key: 'agent.allowShell', section: 'agent', type: 'boolean', def: false },
] as const;

const PREFIX = 'verilogViz.';
/** 写面**多出来**那几颗的规格——⛔ 是 `VVSpec`（⛔ 进画布那份折叠值），只带"这颗能收哪些值"那一维。
 *  `def`／`enumOf` 与 `extension/package.json` 的 `contributes.configuration.properties["verilogViz.language"]`
 *  同一颗（那颗档是这颗键的**格式主人**，证人 `writeRoster.test.ts` 按运行时真身比，⛔ 我眼看）。
 *  ⚠ `auto` 是它的**默认值**，把它点成"不在名单里"＝一开机就报错（名册 854 那一族）；
 *  `auto`／空串在**读面**算"没说"（`shared/languageOwner.ts::isUnset`），写面照收＝用户随时能挑回"跟随宿主"。 */
export interface VVWriteOnlySpec {
  key: string;                       // 相对名（不带 `verilogViz.` 前缀）
  type: 'string' | 'boolean' | 'number';
  def: unknown;
  enumOf?: readonly (string | number)[];
  min?: number;
  max?: number;
  blankMeansUnset?: boolean;
}

export const VV_WRITE_ONLY: readonly VVWriteOnlySpec[] = [
  { key: 'language', type: 'string', def: 'auto', enumOf: ['auto', 'zh-CN', 'en'] },
] as const;

export type VVWritableSpec = VVSpec | VVWriteOnlySpec;

/**
 * 批次⑭／§6-B：`window.openFoldersInNewWindow` / `window.openFilesInNewWindow` 两颗的**名册**。
 *
 * ⚠ 为什么它们⛔ 进 `VV_SPECS`／`VV_WRITEABLE`：那两张表的格式主人是**编辑器**（`verilogViz.*` 段），
 * 而桌面壳读写都走宿主 RPC（`getConfig`/`updateConfig`），Rust 侧的镜像表由 `tauriMirror` 钉逐颗相等、
 * 写面由 `hostWriteFixtures.json` 成对判——往那两张表加一颗而⛔ 同步 `protocol.rs`＝两把闸当场红。
 * 这两颗住 **VS Code 自家的 `window.` 命名空间**（顶层平名，与 `editor.fontSize` 同一族），⛔ 归
 * `verilogViz` 折叠表管：两壳的 `getConfig` 对它们是"别人的 namespace"（顶层扫描照旧跳过、⛔ 报"没认"），
 * 读写各走自家进路（桌面＝`readAnyText`/`writeTextFile` 直改 `.vscode/settings.json` 顶层；
 * 扩展壳＝`vscode.workspace.getConfiguration('window')`，那颗键在 VS Code 里本就由宿主自家兑现）。
 * 决策逻辑与保形文本编辑住 `shared/windowOpenMode.ts`（⛔ 在调用点各写一套取舍，同这颗档的老规矩）。
 */
export interface VVWindowOpenSpec {
  key: string;                       // **整颗平名**（带 `window.` 前缀——它⛔ 经 `verilogViz.` 那层）
  kind: 'folder' | 'file';
  def: 'on' | 'off' | 'prompt';
  enumOf: readonly ('on' | 'off' | 'prompt')[];
}

export const VV_WINDOW_OPEN_MODE: readonly VVWindowOpenSpec[] = [
  { key: 'window.openFoldersInNewWindow', kind: 'folder', def: 'prompt', enumOf: ['on', 'off', 'prompt'] },
  { key: 'window.openFilesInNewWindow', kind: 'file', def: 'prompt', enumOf: ['on', 'off', 'prompt'] },
] as const;

export function findWindowOpenSpec(kind: 'folder' | 'file'): VVWindowOpenSpec {
  return VV_WINDOW_OPEN_MODE.find((s) => s.kind === kind) as VVWindowOpenSpec;
}

/** **写面名册**＝折叠名册（17 颗）＋只写不折的那几颗。`updateConfig` 两壳与那张面板都只问这一颗；
 *  ⛔ 在任何一头再列一份键名（#138 那族"三对帽没主人"的设置版），也⛔ 拿那句里的颗数当正文抄（R236 现读：
 *  旧那句在两壳＋契约＋英文表共四处各手打了一遍名册的颗数，名册一变四处一起谎）。 */
export const VV_WRITEABLE: readonly VVWritableSpec[] = [...VV_SPECS, ...VV_WRITE_ONLY];

export function findWritable(key: string): VVWritableSpec | undefined {
  return VV_WRITEABLE.find((s) => s.key === key);
}

/** 那颗键在**回包**里的落点形状：折叠名册那 17 颗住「域→叶」，只写那颗（`language`）不在折包里（住 `languageRaw`）。
 *  读者＝`src/canvas/SettingsPanel.tsx::rowValue`（一行＝一颗，⛔ 在界面里第二份"这颗住在哪"）。
 *  桌面臂那一头的同名规则住 `protocol.rs::WriteTarget`——它问的是**档里**的位置，由 `hostWriteFixtures.json` 成对判。 */
export function writableLanding(key: string): { sect?: string; field?: string } {
  const s = findWritable(key);
  return s && 'section' in s ? { sect: s.section, field: s.key.split('.').pop() } : {};
}

export type VVWriteVerdict = { ok: true; value: unknown } | { ok: false; why: 'unknown' | 'type' | 'enum' | 'range' };

/**
 * **写前**验证的唯一主人（R236／#171）：折面那 17 颗此前由调用方各问一次 `foldVVSettings`——
 * 那一招对**只写不折**的键整族失效（折叠⛔ 认它 ⇒ `ignored` 空 ⇒ 看起来"合法"，什么值都往档里写）。
 * 所以这里按**写面**名册逐颗问，两壳同一串 `why` 小码（句子由界面层 `t()` 拼，宿主⛔ 造整句中文）。
 */
export function validateVVWrite(key: string, value: unknown): VVWriteVerdict {
  const s = findWritable(key);
  if (!s) return { ok: false, why: 'unknown' };
  if (s.type === 'boolean') return typeof value === 'boolean' ? { ok: true, value } : { ok: false, why: 'type' };
  if (s.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, why: 'type' };
    if (s.enumOf && !s.enumOf.includes(value)) return { ok: false, why: 'enum' };
    if ((s.min !== undefined && value < s.min) || (s.max !== undefined && value > s.max)) return { ok: false, why: 'range' };
    return { ok: true, value };
  }
  if (typeof value !== 'string') return { ok: false, why: 'type' };
  if (s.enumOf && !s.enumOf.includes(value)) return { ok: false, why: 'enum' };
  if (s.blankMeansUnset && value === '') return { ok: true, value };   // 空串＝"没说"（摘掉那颗的写法）
  return { ok: true, value };
}

/** 这张表认识的四个域——只有落在这四域里的键才有资格被问"是不是拼错了"。 */
const DOMAINS = new Set(['compile', 'sandbox', 'bindings', 'agent']);

/** 交回一颗"全默认"的折叠结果（⛔ 由调用方各抄一份默认值）。 */
export function vvDefaults(): VVFolded {
  const out = { compile: {}, sandbox: {}, bindings: {}, agent: {} } as unknown as VVFolded;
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
 *
 * ⚠ **一颗键四种在场形状都要认**（R200／#154）：这颗档的格式主人是**编辑器**，而两壳交进来的层不同——
 *   ① `table['sandbox.gridSize']`＝调用方已剥到 `verilogViz` 子对象里的**点分相对名**（扩展壳逐颗问 vscode 时的形状）；
 *   ② `table['verilogViz.sandbox.gridSize']`＝**整颗点分平名**（真 VS Code 往 `settings.json` 写的那种）；
 *   ③ `table['verilogViz']['sandbox']['gridSize']`＝人手写的**真嵌套**；
 *   ④ `table['verilogViz']['sandbox.gridSize']`＝子对象里点分相对名（本仓历史形状，桌面旧版只认这一种 ⇒
 *     同一份档扩展生效而桌面回落默认＝#147／#116 那一族另一副脸）。
 * 桌面把**整份** JSON 交进来（不再先剥一层），四种就都归这一处主人；⛔ 在调用方各写一套取舍。
 */
export function foldVVSettings(raw: Record<string, unknown> | null | undefined): { cfg: VVFolded; ignored: VVIgnored[] } {
  const cfg = vvDefaults();
  const ignored: VVIgnored[] = [];
  // ⚠ 顶层⛔ 是对象（一颗档写成 `[...]` 或 `"x"`）＝当**没那颗档**：Rust 那侧 `raw.as_object()` 取不到就是这个下落，
  //   而 JS 会照数 `Object.keys('xx')` 的字符下标＝同一份坏档两壳两张脸（R262／#158 配平）。
  const table = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  // ③④ 那两种"在 `verilogViz` 子对象里"的形状：先取那颗子对象，后面按同一套规则查
  // ⚠ 数组⛔ 算子对象（Rust 那侧 `as_object()` 取不到＝两颗都当没那颗子对象，这里要同形）。
  const vv = table['verilogViz'];
  const sub = vv && typeof vv === 'object' && !Array.isArray(vv) ? vv as Record<string, unknown> : {};
  for (const s of VV_SPECS) {
    const field = s.key.split('.').pop() as string;
    const sect = (s as { section: string }).section;
    const deep = (typeof sub[sect] === 'object' && sub[sect] !== null) ? (sub[sect] as Record<string, unknown>)[field] : undefined;
    const candidates = [table[s.key], table[PREFIX + s.key], sub[s.key], deep];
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
  // ⚠ 写面名册（`VV_WRITEABLE`）也算"认得"：`language` 只写不折却早有真读者，把它报成没认＝屏幕上一句假话。
  const known = new Set([...VV_SPECS.map((s) => s.key), ...VV_WRITE_ONLY.map((s) => s.key)]);
  // ⚠ 两层都得扫（R200／#154）：整份交出时打字错误住在 `verilogViz` 子对象里，只扫顶层＝那颗没认的键没人念。
  // 归这张表管的那一**族**由前缀定而⛔ 由"首段是不是域名"定（R262／#158 收紧）：
  //   `verilogViz.gridSise`（人手漏掉域名那一层，最常见的一歪）从前在两壳都静默＝用户改了而程序从没读。
  //   顶层裸点分相对名（形状①＝调用方已剥到 `verilogViz` 里，扩展壳逐颗问宿主时交的那层）仍按域名认——
  //   `editor.fontSize` 那颗住的是别人的 namespace，⛔ 归这张表管。
  // ⚠ 域名容器**再往里**那一层也点名（R263／#158 余下半）：`{"verilogViz":{"sandbox":{"gridSise":2}}}` 从前两壳都静默。
  //   报出来的相对名＝`域名.字段名`（折叠主人本来就认的那颗形状），⛔ 带 `verilogViz.` 前缀——用户在面板上看到的正是那颗相对名。
  //   只钻一层：钻进已声明那颗叶子的值里（`sandbox.gridSize` 写成 `{...}`）交回的是 `why:'type'` 而⛔ 是 `unknown`；
  //   顶层裸容器（`{"sandbox":{...}}`，那颗档里本来⛔ 出现这一形——真 VS Code 写的要么带前缀要么在 `verilogViz` 里）⛔ 钻。
  const fieldsByDomain = new Map<string, Set<string>>();
  for (const s of VV_SPECS) {
    if (!fieldsByDomain.has(s.section)) fieldsByDomain.set(s.section, new Set());
    fieldsByDomain.get(s.section)!.add(s.key.split('.').pop() as string);
  }
  const rels = new Set<string>();
  for (const k of Object.keys(table)) {
    if (k === 'verilogViz' || DOMAINS.has(k)) continue;                 // 两颗容器：这张表自己／域名那颗壳
    const prefixed = k.startsWith(PREFIX);
    if (!prefixed && !DOMAINS.has(k.split('.')[0])) continue;                 // 别人的 namespace
    rels.add(prefixed ? k.slice(PREFIX.length) : k);
  }
  for (const k of Object.keys(sub)) {
    if (DOMAINS.has(k)) {
      const inner = sub[k];
      const fields = fieldsByDomain.get(k);
      if (inner && typeof inner === 'object' && !Array.isArray(inner) && fields) {
        for (const f of Object.keys(inner as Record<string, unknown>)) {
          if (!fields.has(f)) rels.add(`${k}.${f}`);
        }
      }
      continue;                                                              // 域名容器⛔ 是"没认的键"——真嵌套那一种写法的壳
    }
    rels.add(k.startsWith(PREFIX) ? k.slice(PREFIX.length) : k);
  }
  rels.delete('verilogViz');                                              // 兜住 `{"verilogViz":{"verilogViz":…}}` 那种套娃
  for (const rel of rels) {
    if (known.has(rel)) continue;
    ignored.push({ key: rel, why: 'unknown' });
  }
  ignored.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));   // 两壳交回同一串顺序（Rust 那半颗照此排）
  return { cfg, ignored };
}
