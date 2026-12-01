// ============================================================================
// 编译依赖闭包引擎（R164 从 `extension/src/compilePanel.ts` 逐字搬出）——**两颗壳共用的一颗主人**。
//
// 为什么必须搬出来（产品口径，不是审美）：这张闭包是"写 Verilog → 看到电路"这条主路径的发动机，
// 而它原先住在扩展宿主里 ⇒ **桌面壳（Tauri）拿不到它**。桌面壳的 `index.html` 画布至今只能等
// `{vvh:'push',op:'compile'}`，而那颗推送只有 VS Code 的编译面板会发（现读：`src-tauri/` 里
// grep `compile` 只有配置键一处）⇒ 独立桌面上"编译 Verilog"这件事⛔ 发生过。
// 若在 Rust 里再写一遍闭包/绑定/`.djs` 转换＝第三份实现，正是本项目反复登记的"两壳同源只覆盖一半"那一族。
//
// 所以：判断逻辑在这颗文件里只有一份；**每颗壳接自己的 fs 与 i18n**（`ClosureDeps`），
// 域界/解析器/`.djs→Verilog` 转换器同吃 `shared/` 的兄弟模块。⛔ 在这里依赖 vscode/node API。
//
// 语义正本（逐条对应下面代码，勿在此另立规矩）：
//  · R152 用户裁决「绑定即权威」：**所有被例化的模块都必须显式绑定**，⛔ 同名自动兜底；
//    录了 ⇒ 按表取（缺失/不含该模块 ⇒ `bindingErrors`）；没录 ⇒ `bindingErrors`（编译拦下）。
//  · R145 多层精控：`宿主文档::实例名` 前缀键只约束那一层，回落裸键。
//  · R160 问题H：绑定值**引用到**的文件即便解析失败也记进 `bindingRefs`——否则闭包收缩，
//    用户修好那颗文件也等不来自动重编译＝错误永远挂账直到手动 F5。
//  · 每层按其**文档所在目录**的绑定链解析（`bindingsFor`）：跨目录部件各用各层的表。
// ============================================================================
import { parseVerilogModules, parseVerilogInstances, parseVerilogInstancesWithLines } from './verilogParseLite';
import { djsToVerilog } from './djsVerilog';
import { isVerilogPath, stripVerilogExt } from './verilogDomain';

/** 推给画布的编译单：files 全量给（yosys 要看依赖闭包），topModule 定根 */
export interface CompileJob {
  files: Array<{ name: string; content: string }>;
  topModule: string;
  entryName: string;
  /** R152：绑定解析失败清单（未录入 / 录入的文件缺失或不含该模块 / `.djs` 部件转换失败）——编译拦下并红字告知 */
  bindingErrors?: string[];
  /** 诊断锚点（与 bindingErrors **逐条等长平行**）：缺失绑定的部件在宿主源文件里的 1-based 行号
   *  ——报错要落在出事的地方（用户裁决）。给不出行＝缺条目。 */
  bindingAnchors?: Array<{ file: string; line: number | null }>;
  /** R160（问题H）：绑定值引用到的文件（含解析失败的）——自动重编译的"在射程内"判定吃它。 */
  bindingRefs?: string[];
}

/** 宿主接进来的四件事：读文件、查该层绑定表、顶层名覆盖、上屏文案的字典。 */
export interface ClosureDeps {
  /** 读工程内相对名的正文；读不到＝抛（引擎折成 bindingErrors，⛔ 静默跳过一颗引用） */
  readText(rel: string): Promise<string>;
  /** 批量读（2026-11-08 性能批①）：在场＝每颗文件的实例前沿一枪批量取回（桌面壳 RPC 回路真机显微
   *  p50 9.8ms/枪 ⇒ 串行 readText N 枪＝N×10ms 纯回路开销；批后一层一枪）。
   *  回包 Map<根相对名, 正文|null>（null/缺席＝读不到＝与 readText 抛同款下落，错误面语义⛔ 变）。
   *  缺省＝逐颗 readText 旧形（扩展壳宿主内 fs 直读无 RPC 回路价，⛔ 为它改形状）。 */
  readTexts?(rels: string[]): Promise<Map<string, string | null>>;
  /** 那颗文档所在目录链合并后的绑定表（近层覆盖；目录级语义见 `sandboxFiles.bindingsForFile`） */
  bindingsFor(ownerRel: string): Promise<Record<string, string>>;
  /** `verilogViz.compile.topModule`：用户显式指定的顶层（无则按入口第一颗 module／入口名兜底） */
  topModuleFromConfig?: string;
  /** 入口文件去域扩展名后的兜底顶层名（扩展壳＝`stripVerilogExt(basename(entry))`） */
  entryBase: string;
  /** 各自 i18n 字典（中文原文即键）；两颗壳各有一份，⛔ 在这里 import 某一侧的 i18n */
  t(key: string, params?: Record<string, string | number>): string;
}

/** `a/./b`、`a/../b`、反斜杠 → 干净的 '/' 分隔相对名（⛔ 靠 path/vscode Uri，桌面壳也要能用）。 */
export function normalizeRel(p: string): string {
  const out: string[] = [];
  for (const seg of String(p || '').replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push('..'); continue; }
    out.push(seg);
  }
  return out.join('/');
}

/**
 * 从入口文件出发做依赖闭包：例化了谁就把谁的**定义文件**拉进来，直到闭包（环守卫＝visited 集）。
 * 真实文件与 `.djs` 合成文件在同一个队列里同构处理（都带 name/content/ownerRel）。
 */
export async function buildClosure(entryRel: string, deps: ClosureDeps): Promise<CompileJob> {
  const { readText, bindingsFor, t } = deps;
  const entry = normalizeRel(entryRel);
  const bindingErrors: string[] = [];
  const files = new Map<string, { name: string; content: string }>();
  const seen = new Set<string>();                       // 真实文件与合成文件（名）统一去重
  const synthSeen = new Set<string>();
  const bindCache = new Map<string, Record<string, string>>();
  const anchors: Array<{ file: string; line: number | null }> = [];   // 与 bindingErrors 逐条平行
  const bindingRefs = new Set<string>();                // R160：引用即记账（解析失败也记）
  const bindingsForCached = async (ownerRel: string): Promise<Record<string, string>> => {
    const dir = ownerRel.includes('/') ? ownerRel.slice(0, ownerRel.lastIndexOf('/')) : '';
    if (!bindCache.has(dir)) bindCache.set(dir, await bindingsFor(dir ? `${dir}/_` : '_'));
    return bindCache.get(dir)!;
  };

  // R482 §7-9-1：`content === undefined` 才是「待读」哨兵，⛔ 用真值性 `!content` 区分——
  // 预填正文（.djs→Verilog 合成档、已读定义档）完全可能是空串，旧形会把它误判成待读项，
  // 拿合成名去盘上重读 ⇒ 读不到 ⇒ `continue` ⇒ 整颗合成档**无声出闭包**（静默丢档边门）。
  const queue: Array<{ name: string; content: string | undefined; ownerRel: string }> = [{ name: entry, content: undefined, ownerRel: entry }];
  seen.add(entry.toLowerCase());
  let entryText = '';
  let entryRead = false;         // 入口那颗到底读成功没有——空文件＝读成功而正文为空，⛔ 报成"读不到"
  // 定义档读数收口（2026-11-08，双读真修）：旧形 defMods 检查读一遍、队列取正文又读一遍——
  // 121 颗闭包＝121 次白读 IO（大工程真机 closure 单价 0.65s 里一半是这颗）。现在**每颗实档
  // 每轮闭包只读一次**：defMods 检查与队列取正文同吃这份缓存；预填正文的队列项⛔ 再进读路径。
  // 顺带收编一颗旧形暗病：两读之间文件被改写 ⇒ 检查见旧、内容见新的**混编**（TOCTOU）——
  // 现在正文与检查同一份快照。null＝读失败（错误面与旧形同，且同颗烂档多实例引用只读一遍、
  // 每颗引用点各报各的错——错误计数语义不变）。
  const defCache = new Map<string, { text: string; mods: string[] } | null>();
  const readDefCached = async (defRel: string): Promise<{ text: string; mods: string[] } | null> => {
    const key = defRel.toLowerCase();
    if (!defCache.has(key)) {
      let hit: { text: string; mods: string[] } | null = null;
      try { const text = await readText(defRel); hit = { text, mods: parseVerilogModules(text) }; } catch { /* null＝读失败 */ }
      defCache.set(key, hit);
    }
    return defCache.get(key)!;
  };
  // 部件正文缓存（与 defCache 同规——null＝读不到；批量预取与逐颗兜底同吃这颗）。
  const partCache = new Map<string, string | null>();
  // §7-9-2（性能）：游标取代 queue.shift()——shift 每颗 O(n) 搬移＝千档工程 O(n²)；
  // 游标只进不回，push 追加照吃（BFS 序不变，行为等价由既有闭包夹具钉着）。
  let qi = 0;
  while (qi < queue.length) {
    const item = queue[qi++];
    let content = item.content;
    if (content === undefined) {
      const def = await readDefCached(item.name);   // 与 defMods 检查同一份缓存（环例化指回入口＝零重读）
      if (!def) continue;
      if (item.name === entry) entryRead = true;
      content = def.text;
    }
    files.set(item.name.toLowerCase(), { name: item.name, content });
    // R482 同族收口：入口正文按「这一项就是入口」取，⛔ 用 `!entryText` 真值性——
    // 入口是空文件时旧形会让下一颗依赖文件的正文顶替 entryText ⇒ 顶层名选错。
    if (item.name === entry) entryText = content;
    const ovs = await bindingsForCached(item.ownerRel);
    // 批量预取（性能批①，`readTexts` 在场才走）：这颗文件的实例前沿要读的 def/部件一枪取回——
    // 桌面壳 RPC 回路 p50 9.8ms/枪 ⇒ 前沿 N 颗从 N 枪串行塌成 1 枪。语义逐颗同旧形：
    // 读不到＝null 进缓存＝主环的同一句 bindingErrors 照出（⛔ 预取自己报错）。
    const insts = parseVerilogInstances(content);
    if (deps.readTexts && insts.length) {
      const want: string[] = [];
      for (const inst of insts) {
        const ov = ovs[`${item.name}::${inst}`] ?? ovs[`${item.ownerRel}::${inst}`] ?? ovs[inst];
        if (!ov) continue;
        const rel = normalizeRel(ov);
        if (isVerilogPath(ov)) {
          if (!defCache.has(rel.toLowerCase())) want.push(rel);
        } else if (/\.(djs|gate)$/i.test(ov)) {
          if (!partCache.has(rel.toLowerCase())) want.push(rel);
        }
      }
      const uniq = [...new Set(want)];
      if (uniq.length) {
        // 批量通道本身炸了/缺席（旧版宿主没这颗臂、假宿主没实现）＝回逐颗兜底——
        // 批量是优化不是单点：缓存没填＝主环照走 readText，⛔ 让预取炸掉整个编译。
        try {
          const got = await deps.readTexts(uniq);
          for (const rel of uniq) {
            const text = got.get(rel) ?? null;
            if (isVerilogPath(rel)) {
              defCache.set(rel.toLowerCase(), text === null ? null : { text, mods: parseVerilogModules(text) });
            } else {
              partCache.set(rel.toLowerCase(), text);
            }
          }
        } catch { /* 通道炸＝回逐颗（下面主环照走） */ }
      }
    }
    // 实例行锚点：每错误条目都要有对应锚（⛔ 平行数组断位）——文件级错误也给真实行，点击落例化处
    const instLine = new Map(parseVerilogInstancesWithLines(content).map((r) => [r.name, r.line]));
    const anchorOf = (name: string): { file: string; line: number | null } =>
      ({ file: item.name, line: instLine.get(name) ?? null });
    // §7-9-2（性能）：主环复用 L131 那趟 parseVerilogInstances 的结果——同一份 content 同参解析
    // 两趟是纯浪费（每趟内部又 maskVerilogTrivia＋parseVerilogModules 各自全文正则）；行为等价。
    for (const inst of insts) {
      // R145 多层精控：`宿主文档::实例名` 前缀键只约束那一层；无命中回落裸键。⛔ 无同名兜底。
      const ov = ovs[`${item.name}::${inst}`] ?? ovs[`${item.ownerRel}::${inst}`] ?? ovs[inst];
      if (!ov) {
        // 这句两壳同一颗引擎说同一句 ⇒ 只能指**两壳都在**的那条路（工具条「部件绑定」弹窗）；
        // 右键「写全绑定配置」只有 VS Code 的板上有（现读：`写全绑定` 在 `src/` 只剩一条译文），所以标清归属。
        bindingErrors.push(t('[BINDING_MISSING] 模块「{inst}」（在 {file}）未录入绑定配置：用工具条「部件绑定」弹窗录入（VS Code 里还可右键「写全绑定配置」）', { inst, file: item.name }));
        anchors.push(anchorOf(inst));
        continue;
      }
      if (isVerilogPath(ov)) {
        const defRel = normalizeRel(ov);
        bindingRefs.add(defRel.toLowerCase());
        const def = await readDefCached(defRel);   // 双读收口：这份缓存的正文直接随单入队（⛔ 队列重读）
        if (!def) {
          bindingErrors.push(t('[BINDING_UNRESOLVED_RECORD] 模块「{inst}」按记录取「{ov}」，但文件不存在（recorded → {ov}）', { inst, ov }));
          anchors.push(anchorOf(inst));
          continue;
        }
        if (!def.mods.includes(inst)) {
          bindingErrors.push(t('[BINDING_UNRESOLVED_RECORD] 模块「{inst}」按记录取「{ov}」，但该文件里没有它（recorded → {ov}；该文件内定义的是：{defs}{more}）', { inst, ov, defs: def.mods.slice(0, 4).join('、') || t('无'), more: def.mods.length > 4 ? '…' : '' }));
          anchors.push(anchorOf(inst));
          continue;
        }
        const key = defRel.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ name: defRel, content: def.text, ownerRel: defRel });   // 正文随单走＝与检查同一份快照（⛔ 两读混编）
      } else if (/\.(djs|gate)$/i.test(ov)) {
        // M2：`.djs/.gate` 部件 → 转 Verilog module 注入闭包；子部件按部件所在目录递归。
        bindingRefs.add(normalizeRel(ov).toLowerCase());
        const partRel = normalizeRel(ov);
        const genName = partRel.replace(/\.(djs|gate)$/i, '') + `.${inst}.v`;
        if (synthSeen.has(genName.toLowerCase())) continue;
        synthSeen.add(genName.toLowerCase());
        // 部件正文走 partCache（批量预取已填＝零回路；缺批量通道时逐颗兜底——读不到＝null＝同一句 UNRESOLVED_REF）
        let ptext = partCache.get(partRel.toLowerCase());
        if (ptext === undefined) {
          try { ptext = await readText(partRel); } catch { ptext = null; }
          partCache.set(partRel.toLowerCase(), ptext);
        }
        let cells: unknown;
        try {
          if (ptext === null) throw new Error('读不到');
          // R643：BOM 剥除（jsonc.ts:85 正本纪律）——带 BOM 的部件档旧形在此炸进 catch＝
          // UNRESOLVED_REF 谎报「文件不存在或不是合法电路 json」（文件在且合法）。
          cells = (JSON.parse(ptext.replace(/^\uFEFF/, '')) || {}).cells;
        } catch {
          bindingErrors.push(t('[UNRESOLVED_REF] 模块「{inst}」按记录取部件「{ov}」，但文件不存在或不是合法电路 json（recorded → {ov}）', { inst, ov }));
          anchors.push(anchorOf(inst));
          continue;
        }
        const conv = djsToVerilog(cells as never, inst);
        if (conv.errors.length) { bindingErrors.push(...conv.errors.map((e) => `（${ov}）${e}`)); anchors.push(...conv.errors.map(() => anchorOf(inst))); continue; }
        queue.push({ name: genName, content: conv.verilog, ownerRel: partRel });
      } else {
        bindingErrors.push(t('[SCHEMA_INVALID] 模块「{inst}」绑定为「{ov}」：不支持的绑定目标（只认编译域 .v/.sv/.vh 定义或 .djs/.gate 部件）', { inst, ov }));
        anchors.push(anchorOf(inst));
      }
    }
  }
  // 入口读不到＝今天会**静默交出一张空单**（队列第一项 `catch { continue }` 直接跳过 ⇒ files 空、
  // 屏幕上是"编译了一条⛔ 存在的电路"那种误导）。两颗壳同病：VS Code 侧靠 F5 重按，桌面侧是首页那颗卡
  // 点下去什么也不发生。⇒ 明确喊一颗，锚点给入口（行号给不出＝null，⛔ 冒充第 1 行）。
  if (!entryRead) {
    bindingErrors.push(t('[ENTRY_UNREADABLE] 入口文件读不到：{file}（可能刚被改名或删掉；重新选一次源）', { file: entry }));
    anchors.push({ file: entry, line: null });
  }
  const topModule = deps.topModuleFromConfig || parseVerilogModules(entryText)[0] || stripVerilogExt(deps.entryBase);
  return {
    files: [...files.values()], topModule, entryName: entry,
    ...(bindingErrors.length ? { bindingErrors, bindingAnchors: anchors } : {}),
    bindingRefs: [...bindingRefs],
  };
}

/** 闭包内容指纹：颗数 + 逐颗「名+全文」djb2 滚定长码（⛔ 把全文拼成巨串常驻）。
 *  R473（#202 用户报障④）：bindingErrors/anchors **必须进指纹**——绑定表是闭包的隐藏输入，
 *  只改表不改源 ⇒ files 相同、错误面全换；旧指纹把这一维吞了 ⇒ autoRecompile 指纹闸把
 *  "换了个错"当成"没变"跳过 ⇒ 画布挂着上一轮的图/错＝"绑定改了没反应/错绑还出旧图"。
 *  X17（20 号档·2026-11-21）从桌面 autoRecompile 搬进这颗**两壳共主**：扩展壳的编译泵
 *  （compilePanel.runCompilePump）从同一份指纹吃「与上一张比对」闸——桌面侧经 re-export
 *  原路引用（import 面零动），⛔ 在哪一颗壳里再养第二份 djb2。 */
export function closureSignature(job: CompileJob): string {
  let h = 5381;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) | 0;
  };
  for (const f of job.files) { feed(f.name); feed('\u0000'); feed(f.content); feed('\u0001'); }
  feed(job.topModule); feed('\u0002'); feed(job.entryName);
  for (const e of job.bindingErrors ?? []) { feed('\u0004'); feed(e); }
  for (const a of job.bindingAnchors ?? []) { feed('\u0005'); feed(`${a.file}:${a.line ?? ''}`); }
  return `${job.files.length}:${h >>> 0}`;
}

/** R633／快路账名：digest 覆盖的名册（files∪bindingRefs∪entry，按小写键定序去重——Set 生成序不稳＝假差）。
 *  ⚠ **行名保原始大小写**：这份名单会被接线侧当读盘清单（digestDisk）——小写名在大小写敏感
 *  的 fs 上整批读崩＝两侧恒 null＝快路整体假跳（R635 定罪③）。大小写折叠归 contentDigest 的键。 */
export function closureDigestPaths(job: CompileJob): string[] {
  const byKey = new Map<string, string>();
  const keep = (n: string): void => { const k = n.toLowerCase(); if (!byKey.has(k)) byKey.set(k, n); };
  for (const f of job.files) keep(f.name);
  for (const r of job.bindingRefs ?? []) keep(r);
  keep(job.entryName);
  return [...byKey.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, n]) => n);
}

/**
 * 快路指纹（R633）：对「名→盘上正文」快照滚定长码——桌面壳 autoRecompile 拿它判
 * 「盘没动」（不相干保存＝零重算：materialize／bindings 链／parse 全跳过）。
 * 口径＝内容（⛔ mtime：touch/时钟漂移/平台差全绕开）；读不到（删了/移了）＝ null 进账——
 * null↔有值的翻转本身带版本信息，⛔ 把"读不到"折成"没变"。绑定表不在 readSources 射程
 * （meta 非源码档，R635 定罪），由接线侧以 getAllBindings 快照作虚拟行进同一份 digest。
 * ⚠ 它是**优化闸不是正确性闸**：全量的出口仍由 closureSignature 指纹把门；快路只在
 * digest 覆盖字节全同时跳过——这些字节正是决定 sig 的输入，误跳不可能。
 */
export function contentDigest(entries: Array<{ name: string; content: string | null }>): string {
  let h = 5381;
  const feed = (s: string): void => {
    for (let i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) | 0;
  };
  const sorted = [...entries].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0));
  for (const e of sorted) { feed(e.name.toLowerCase()); feed('\u0000'); feed(e.content ?? '\u0007missing'); feed('\u0001'); }
  return `${sorted.length}:${h >>> 0}`;
}
