/**
 * 批次②：quick-open 文件域的大脑（纯逻辑——走树预算/MRU/排序；⛔ React/DOM/RPC import，node 单测直跑）。
 *
 * 为什么有这颗文件：R424 之前 Ctrl+P 的数据源＝`listSources`＋`listDocs` 两份编译域清单——
 * 三处说谎：①域界（只有 .v/.sv 族与文档，工程里的其余文件在快开里查无此件）；②宿主 SCAN_CAP=200
 * 咬下去后 palette 只映 200 颗却⛔ 读 total/truncated（侧栏有诚实注、面板脸装完整——静默截断冒充完整）；
 * ③排序吃 cmdk 缺省子串打分，与自家 fuzzyScore/MRU 无涉。本颗把文件域换成**真实文件树**：
 * childrenOf 逐层走（宿主懒加载一目录＝一目录一枪，⛔ 每档一枪的整仓拖网），四预算帽学
 * `src-tauri/src/search.rs` 的纪律——任一帽咬下去即停/即注，`truncatedReason` 点名是哪颗，
 * ⛔ 把"没盘完"演成"没有更多"。
 *
 * 判据同源纪律（⛔ 第二把尺）：
 *  · 跳目录集＝`shared/projectScan.isExcludedDirName`（点开头 ∪ node_modules/dist/target）——
 *    与 scan_rels/search.rs 同一颗。⚠ 与 childrenOf 的「列示全量」（.git 照列——用户明令给
 *    资源管理器看）是两回事：快开＝全树搜索族（search.rs 同族），吃排除集不吃列示集；
 *  · 深度帽＝`shared/projectScan.SCAN_DEPTH`（9，工程根算第 1 层）——⛔ 第二套深度；
 *  · 模糊打分＝`quickInput/quickInputService.fuzzyScore`（子序列：连续+3/词首+2/大小写+1）——
 *    ⛔ 再养一台打分器。
 *
 * 前缀语义（> / @ / :）：本壳双模由键位显式分（workbench.paletteCommands / paletteFiles），
 * 面板内没有前缀语法——按批次纪律**不节外生枝**，保持现状。
 */
import { isExcludedDirName, SCAN_DEPTH } from '../../shared/projectScan';
import { fuzzyScore } from './quickInput/quickInputService';

// ── 预算帽（四颗，学 search.rs：SEARCH_SCAN_FILES_CAP/BYTES/MATCH/FILE 的「任一咬下即停＋点名」）──

/** 收集文件颗数帽（truncatedReason='files'）——20k 颗已远超肉眼能扫完的量；DOM 侧另有 RENDER_CAP。 */
export const QUICKOPEN_FILE_CAP = 20_000;
/** 访问目录颗数帽（truncatedReason='dirs'）——1 目录 1 枪 RPC，5k 目录＝5k 枪的失控防线。 */
export const QUICKOPEN_DIR_CAP = 5_000;
/** palette 一次挂载的项数帽（cmdk DOM 预算——排序后只挂前 N，⛔ 把 20k 颗 Command.Item 塞进屏）。 */
export const QUICKOPEN_RENDER_CAP = 300;
/** BFS 并发窗（一次 Promise.all 几目录——桌面 RPC 通道同 search.rs 的串行读盘不同族，可并；8 是桌面壳 IPC 的礼貌值）。 */
export const QUICKOPEN_CONCURRENCY = 8;
/** MRU 台账颗数帽与存储键（UI 临时态走 localStorage——与侧宽/布局同档分档）。 */
export const QUICKOPEN_MRU_CAP = 50;
export const QUICKOPEN_MRU_KEY = 'vvh.wb.quickOpen.mru';
/** 输入防抖（毫秒）——⛔ 每敲一键对全量候选重排一次；120ms 与壳内既有防抖族同量级。 */
export const QUICKOPEN_DEBOUNCE_MS = 120;

/** R497（wb42 J-2）：带并发帽的有序 map——读文件阶段与 BFS 走树同把尺（limit 喂
 *  QUICKOPEN_CONCURRENCY，⛔ 再写第二个数）。worker 池实现：输出序＝输入序（Promise.all.map
 *  同契约）；fn 抛错＝整批 reject（调用方自带 per-item try/catch 的「诚实缺席」语义）。 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < Math.max(1, Math.min(limit, items.length)); w++) {
    workers.push((async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await fn(items[i], i);
      }
    })());
  }
  await Promise.all(workers);
  return out;
}

/** 哪颗帽咬了下去（'files'/'dirs'＝硬停；'depth'/'entries'＝局部跳过——都算截断，⛔ 静默）。 */
export type QuickOpenTruncation = 'files' | 'dirs' | 'depth' | 'entries';

/** 走树回包的形状（childrenOf 回包结构兼容——dirs/files 各带 rel/name；多余字段照吃不误）。 */
export interface QuickOpenChildren {
  dirs: Array<{ rel: string; name: string }>;
  files: Array<{ rel: string; name: string }>;
  truncated: boolean;
}

/** 一次盘点的完整真相（truncated 为真时 truncatedReason 必非空——⛔ 少了那颗名）。 */
export interface QuickOpenScan {
  files: string[];
  visitedDirs: number;
  truncated: boolean;
  truncatedReason: QuickOpenTruncation | null;
  /** 走完＝true；帽咬/取消都算「没走完」，UI 拿它分「盘点中」与「盘完了但截断」。 */
  done: boolean;
}

/**
 * BFS 走真实文件树（listChildren 注入：生产＝bridgeChildrenOf，单测＝假树，性能案＝真盘适配器）。
 * 增量：每波（并发窗收齐一次）经 onBatch 交**新增**的 rel 清单——palette 边盘边可筛（首结果⛔ 等全树走完）。
 * 取消：isCancelled 每波头检查（换工程/卸载＝停走，⛔ 旧根的回流灌新根的清单）。
 * `caps` 仅供单测摆小帽验截断臂（生产路径⛔ 传——缺省即导出的那四颗正本）。
 */
export async function walkQuickOpenFiles(
  listChildren: (path: string) => Promise<QuickOpenChildren>,
  opts: { onBatch?: (newFiles: string[]) => void; isCancelled?: () => boolean; caps?: { fileCap?: number; dirCap?: number } } = {},
): Promise<QuickOpenScan> {
  const FILE_CAP = opts.caps?.fileCap ?? QUICKOPEN_FILE_CAP;
  const DIR_CAP = opts.caps?.dirCap ?? QUICKOPEN_DIR_CAP;
  const queue: string[] = [''];
  const files: string[] = [];
  let visitedDirs = 0;
  let stopped: QuickOpenTruncation | null = null;
  let depthSkipped = false;
  let entriesSkipped = false;

  while (queue.length > 0 && !stopped) {
    if (opts.isCancelled?.()) return finish(files, visitedDirs, stopped, depthSkipped, entriesSkipped, false);
    const wave = queue.splice(0, QUICKOPEN_CONCURRENCY);
    // R458 / zcode-found 01-P1-2：旧形任一目录拒单（删除竞态/权限/宿主拒）＝整条
    // Promise.all reject ⇒ 走树全废、快开清单永远「盘点中」。单目录失败只跳过那一支。
    const results = await Promise.all(wave.map((dir) => listChildren(dir).catch(() => null)));
    const batch: string[] = [];
    for (let i = 0; i < wave.length; i++) {
      const dir = wave[i];
      // 深度帽（scanAcceptRel 同判：文件所在层数＝段数 ≤ SCAN_DEPTH）——这层的文件段数已越界，整目录不收。
      if (dir !== '' && dir.split('/').filter(Boolean).length >= SCAN_DEPTH) { depthSkipped = true; continue; }
      visitedDirs++;
      const r = results[i];
      if (!r) continue;
      if (r.truncated) entriesSkipped = true;   // 宿主 DIR_CHILDREN_CAP 咬过这层——回包只有前 5000
      for (const f of r.files) {
        if (files.length + batch.length >= FILE_CAP) { stopped = 'files'; break; }
        batch.push(f.rel);
      }
      if (stopped) break;
      for (const d of r.dirs) {
        if (isExcludedDirName(d.name)) continue;   // 与 scan_rels/search.rs 同把尺（快开＝搜索族）
        queue.push(d.rel);
      }
    }
    if (batch.length > 0) {
      files.push(...batch);
      opts.onBatch?.(batch);
    }
    if (visitedDirs > DIR_CAP) stopped = 'dirs';
  }
  return finish(files, visitedDirs, stopped, depthSkipped, entriesSkipped, true);
}

function finish(files: string[], visitedDirs: number, stopped: QuickOpenTruncation | null, depthSkipped: boolean, entriesSkipped: boolean, done: boolean): QuickOpenScan {
  const reason: QuickOpenTruncation | null = stopped ?? (depthSkipped ? 'depth' : entriesSkipped ? 'entries' : null);
  return { files, visitedDirs, truncated: reason !== null, truncatedReason: reason, done };
}

// ── MRU（最近使用加权——纯函数吃序列化台账，存储读写住调用方〔IdeShell〕）──────────────

/** 台账解析（坏档＝当没记过，⛔ 抛出炸壳——R383 布局档同款兜底）。 */
export function parseMru(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

/** 记一颗（去重前移、帽 50 裁尾——最旧掉队）。 */
export function touchMruList(list: readonly string[], id: string, cap: number = QUICKOPEN_MRU_CAP): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, cap);
}

/** MRU 加分（名次 0 → +3，逐名次减到 1；名次 3 外＝0）——温和抬手：**帽 3 恰好等于**一次「连续
 *  命中」的加权（+3，quickInputService.fuzzyScan L93）——设计语义照实说：**匹配质量相当（分差 <4）
 *  时最近用过的赢**（同分时它说了算，这是 MRU 的正用武之地）；分差 ≥4（一次连续+基础分）才掀不翻。
 *  ⚠ 旧注释「帽 3 小于一次连续命中加权」是假话（3＝3，不是小于）——中文场域没有词首分隔符
 *  （词首加权只认 `[\s_\-.(/]`），中文命令互比时分差天然更小，MRU 掀翻面比英文大：量纲取舍在案
 *  （KNOWN_ISSUES 三-小瑕疵），帽降到 2 与否留裁决。 */
export function mruWeight(id: string, list: readonly string[]): number {
  const rank = list.indexOf(id);
  return rank < 0 ? 0 : Math.max(0, 3 - rank);
}

// ── 排序（模糊打分 + MRU 加权 + 渲染预算）──────────────────────────────────────

/** rank 吃的最小形状（PaletteItem 结构兼容；weight 由调用方按 MRU 预烘）。 */
export interface Rankable { group: string; title: string; weight?: number }

/** rank 的完整回包（hunt-命令面板 C3）：total＝截断前的真颗数——渲染帽裁掉多少才有得说
 *  （「⛔ 把没盘完演成没有更多」同尺：走树帽报了、渲染帽同尺报）。 */
export interface RankedResult<T> { items: T[]; total: number }

/**
 * 查询 → 有序前 N＋截断前真数：空查询＝MRU 序（weight 降序、同值保原序）；非空＝fuzzyScore
 * (`${group} ${title}`)＋weight 降序、同分保原序（稳定裁量——⛔ 每拍顺序抖）。N＝QUICKOPEN_RENDER_CAP
 * （DOM 预算）；total＝未裁时的颗数（空查询＝全量、非空＝命中颗数）。
 */
export function rankQuickOpenItemsDetailed<T extends Rankable>(items: readonly T[], query: string, limit: number = QUICKOPEN_RENDER_CAP): RankedResult<T> {
  const q = query.trim();
  if (!q) {
    const all = [...items].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
    return { items: all.slice(0, limit), total: all.length };
  }
  const scored: Array<{ it: T; i: number; s: number }> = [];
  for (let i = 0; i < items.length; i++) {
    const s = fuzzyScore(`${items[i].group} ${items[i].title}`, q);
    if (s >= 0) scored.push({ it: items[i], i, s: s + (items[i].weight ?? 0) });
  }
  scored.sort((a, b) => (b.s - a.s) || (a.i - b.i));
  return { items: scored.slice(0, limit).map((x) => x.it), total: scored.length };
}

/** 旧签名兼容面（只取 items——total 没人要的调用点照旧）。 */
export function rankQuickOpenItems<T extends Rankable>(items: readonly T[], query: string, limit: number = QUICKOPEN_RENDER_CAP): T[] {
  return rankQuickOpenItemsDetailed(items, query, limit).items;
}

/** R667d（c26）：快速打开整屏翻页落点——首/尾夹紧（VS Code 翻页⛔ 绕回；↑↓ 才绕）。
 *  activeIndex 不在册（None/-1/越界）＝从首行起算；count 0 ⇒ -1（⛔ 让落点抓到空气）。 */
export function pagedIndex(activeIndex: number, count: number, pageRows: number, dir: 1 | -1): number {
  if (count <= 0) return -1;
  const rows = Math.max(1, Math.floor(pageRows));
  const cur = activeIndex >= 0 && activeIndex < count ? activeIndex : 0;
  return dir === 1 ? Math.min(count - 1, cur + rows) : Math.max(0, cur - rows);
}

// ── B39：「:行号」手势（VS Code Ctrl+P 的 Go to Line 面）──────────────────────────────

/** ':42' → 当前文件跳行；'foo.v:42' → 文件快开落行。列段（:行:列）两形都收。 */
export type LineQuery =
  | { kind: 'line'; line: number; column?: number }
  | { kind: 'fileLine'; query: string; line: number; column?: number };

/** 解析「:行号」手势。null＝不是手势（交常轨模糊匹配——':' 开头的乱写吃零命中诚实脸，⛔ 猜）。
 *  行/列号必须是正整数（0/负数/带字母＝null——gotoLine 同族判据）。 */
export function parseLineQuery(raw: string): LineQuery | null {
  const q = raw.trim();
  const pos = (s: string | undefined): number | null => {
    if (s === undefined) return null;
    const n = Number(s);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  const lineOnly = /^:(\d+)(?::(\d+))?$/.exec(q);
  if (lineOnly) {
    const line = pos(lineOnly[1]);
    if (line === null) return null;
    const column = lineOnly[2] !== undefined ? pos(lineOnly[2]) : null;
    if (lineOnly[2] !== undefined && column === null) return null;
    return { kind: 'line', line, ...(column !== null ? { column } : {}) };
  }
  // 名段**懒惰**匹配（⛔ 贪婪：'a/b/c.v:3:9' 会被吃成名='a/b/c.v:3' 行=9——行列左右位互换的假跳）。
  const fileLine = /^(.+?):(\d+)(?::(\d+))?$/.exec(q);
  if (fileLine && fileLine[1].trim() !== '' && !fileLine[1].endsWith(':')) {
    const line = pos(fileLine[2]);
    if (line === null) return null;
    const column = fileLine[3] !== undefined ? pos(fileLine[3]) : null;
    if (fileLine[3] !== undefined && column === null) return null;
    return { kind: 'fileLine', query: fileLine[1].trim(), line, ...(column !== null ? { column } : {}) };
  }
  return null;
}

// ── B53：「@符号」手势（VS Code Ctrl+P 的 Go to Symbol in Editor 面）──────────────────

/** '@名' → 当前文件符号过滤；'@' 光杆＝全列。 */
export type SymbolQuery = { kind: 'symbol'; query: string };

/** 解析「@」手势。null＝不是手势（交常轨——'@@' 乱写吃诚实零命中，⛔ 猜；
 *  VS Code 的 '@:' 分组态不在射程——大纲是平面清单〔无嵌套容器〕，照实不分组）。
 *  与 ':行号' 互斥（首字符分流，⛔ 一个输入两副面孔）。 */
export function parseSymbolQuery(raw: string): SymbolQuery | null {
  const q = raw.trim();
  if (!q.startsWith('@') || q.startsWith('@@')) return null;
  return { kind: 'symbol', query: q.slice(1).trim() };
}

// ── B54：「#工程符号」手势（VS Code Ctrl+P 的 Go to Symbol in Workspace 面＝Ctrl+T 同族）──

/** '#名' → 工程符号过滤；'#' 光杆＝全列（帽内）。 */
export type WorkspaceSymbolQuery = { kind: 'wsymbol'; query: string };

/** 解析「#」手势（'##' 乱写＝null——⛔ 猜；与 '@'/':' 首字符互斥）。
 *  代价自知（诚实）：真以 '#' 开头的文件名在 files 模查不到——VS Code 同款取舍（'#' 让位手势）。 */
export function parseWorkspaceSymbolQuery(raw: string): WorkspaceSymbolQuery | null {
  const q = raw.trim();
  if (!q.startsWith('#') || q.startsWith('##')) return null;
  return { kind: 'wsymbol', query: q.slice(1).trim() };
}

// ── B78：「>命令」手势（VS Code Ctrl+P 的命令模前缀——与 commands 模同一数据源）─────────

/** '>名' → 只搜命令；'>' 光杆＝全列命令（MRU 序——「最近使用的命令排前面」的落点）。 */
export type CommandQuery = { kind: 'command'; query: string };

/** 解析「>」手势（'>>' 乱写＝null——⛔ 猜；与 '@'/'#'/':' 首字符互斥）。 */
export function parseCommandQuery(raw: string): CommandQuery | null {
  const q = raw.trim();
  if (!q.startsWith('>') || q.startsWith('>>')) return null;
  return { kind: 'command', query: q.slice(1).trim() };
}
