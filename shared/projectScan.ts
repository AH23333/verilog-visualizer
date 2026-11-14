// ============================================================================
// 工程文件盘点的**判据层**（R171＝任务 #86 的那把刀）：一棵工程树里"哪些文件算数"，
// 纯字符串进、纯字符串出，⛔ 依赖 vscode／⛔ 依赖 Node（`TextEncoder` 两边都有）。
//
// 为什么要单独一颗文件：今天同一件事有两套规则，而且是**同一份工程**在两颗壳里给出两份清单——
//  · VS Code 壳：`findFiles('**/*.v', '**/node_modules/**')` ⇒ 只排 `node_modules`，
//    `dist/`、`target/`、点开头目录全进清单；
//    ⚠ 旧形状另有一条**本仓从没量过**的耦合：`findFiles` 按 VS Code 文档还会吃用户的 `files.exclude`/`search.exclude`。
//    R171 之后产品路径 `.findFiles(` 命中 0 颗 ⇒ 那条⛔ 再是"两壳同一份清单"的未知数（收口记录＝§6 第 9 条第 4 小条）；
//    无深度、无颗数上限，返回顺序＝文件索引顺序；
//  · 桌面壳（Rust `scan_rels`）：跳 `.*`/`node_modules`/`dist`/`target`，深度 9，字节序排序，列表截 200。
// 后果不是"看着不一样"这么轻：模块树/层次树/编译闭包的数据源就是那一串 Uri，
// 于是 `dist/` 里那份生成的 `.v` 会在 VS Code 里被当源码列出来、在桌面壳里查无此件。
//
// ⇒ 规则搬进这里当**唯一主人**：两壳都吃它，并由 `shared/scanFixtures.json` 成对判
//   （vitest 与 `cargo test` 各读一遍同一份文件——R167b 立起来的那条路，本批复用）。
//
// ⚠ 排序口径＝**UTF-8 字节序**（不是 `localeCompare`）：Rust 的 `String::sort` 就是字节序，
//   而 `localeCompare` 会按语言环境折大小写与重音（`'a.v' < 'A.v'` 在 ICU 里成立、在字节序里反过来）——
//   拿它排序的壳与拿字节序排序的壳在同一份工程里给出两份顺序。
//   帽（`SCAN_CAP`）排在**排序之后**切（见 `capRels`），所以截到的那一批由树决定、与走树顺序无关，
//   两壳可复现——这也是走树本身⛔ 留帽的理由（帽咬在树里＝模块树静默少一截）。
// ============================================================================

/** 跳过的目录名（点开头另判，见 `isExcludedDirName`）。正本＝这颗；Rust 侧写镜像＋夹具成对判。 */
export const SCAN_EXCLUDE_DIRS: readonly string[] = ['node_modules', 'dist', 'target'];

/** 递归深度上限（工程根算第 1 层）与清单颗数上限（防超大工程一次盘点拖死宿主）。 */
export const SCAN_DEPTH = 9;
export const SCAN_CAP = 200;

/** 这颗目录名跳不跳（`node_modules`/`dist`/`target`/点开头；大小写照 Rust 一致＝**不**折，win 上 `Dist` 也进清单）。 */
export function isExcludedDirName(name: string): boolean {
  return name.startsWith('.') || SCAN_EXCLUDE_DIRS.includes(name);
}

/**
 * 完整性目录族（R474／用户令「资源管理器不屏蔽文件」）：写面闸从上面那把**扫描排除尺**里拆出来，
 * 只拦这两颗——`.git`＝仓库内部（改/删＝仓库损坏面）、`.vv`＝审计账与快照网（改/删＝回退网完整性）。
 * node_modules/dist/target/其余点开头目录**照常可写**（旧形借扫描尺当写闸＝.github/ci.yml 连编辑器
 * 都打不开）。扫描/搜索的排除语义⛔ 跟着动（那是清单性能，不是权限）。正本＝这颗；
 * Rust 侧 `protocol::INTEGRITY_DIRS` 写镜像，两壳名册逐字对拍由 tauriMirror 钉。
 */
export const INTEGRITY_DIRS: readonly string[] = ['.git', '.vv'];

/** 落点路径撞没撞完整性集（`withTail` 语义同 `excludedDirHit`）。 */
export function integrityDirHit(rel: string, withTail: boolean): string | null {
  const segs = rel.split('/').filter(Boolean);
  const n = segs.length - (withTail ? 0 : 1);
  for (let i = 0; i < n; i++) if (INTEGRITY_DIRS.includes(segs[i])) return segs[i];
  return null;
}

/** 一条 `/` 分隔的落点路径撞没撞排除集——交回第一颗撞上的段名（没撞＝null）。
 *  `withTail=false`＝尾段是文件名不查（写正文那族）；`true`＝尾段也可能是目录（建/改/移/删/拷那族，
 *  桌面 `protocol::refuse_excluded_dirs` 的 `with_tail` 同义——2026-11-07 行为差扫查：fs 写族六臂的
 *  段级判据收口到这一颗，⛔ 各臂再手写 split/find（那是六份抄本六处漂的开始）。 */
export function excludedDirHit(rel: string, withTail: boolean): string | null {
  const segs = rel.split('/').filter(Boolean);
  const n = segs.length - (withTail ? 0 : 1);
  for (let i = 0; i < n; i++) if (isExcludedDirName(segs[i])) return segs[i];
  return null;
}

/** 末段扩展名（小写；无扩展回空串）——与 `shared/verilogDomain.extOf` 同口径，⛔ 认路径中间的点。 */
function extOf(rel: string): string {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot + 1).toLowerCase();
}

/**
 * 一条**根相对名**（`/` 分隔）算不算这棵树的清单：扩展名族 ∧ 路径里没踩到排除目录 ∧ 深度不越界。
 * `exts` 不带点（`['v','sv','vh']` / `['djs']`）。
 */
export function scanAcceptRel(rel: string, exts: readonly string[]): boolean {
  const segs = rel.split('/').filter(Boolean);
  if (!segs.length) return false;
  if (!exts.includes(extOf(rel))) return false;
  if (segs.length > SCAN_DEPTH) return false;              // 文件所在层数＝segs.length（根下第 1 层）
  for (let i = 0; i < segs.length - 1; i++) if (isExcludedDirName(segs[i])) return false;
  return true;
}

/** UTF-8 字节序比较（Rust `Vec<String>::sort()` 的等价物；`TextEncoder` 在 node/web 都有）。 */
const enc = new TextEncoder();
export function compareUtf8Bytes(a: string, b: string): number {
  const x = enc.encode(a), y = enc.encode(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

/** 收口（列表层）：UTF-8 字节序排序——走树交回的清单过这一颗，两壳同一份顺序。 */
export function sortRels(rels: string[]): string[] {
  return [...rels].sort(compareUtf8Bytes);
}

/**
 * 列表帽：只切**给人看的那份清单**（首页／`listDocs`／`listSources`），⛔ 切走树本身。
 * 理由（本批现读到的自家回归）：`SCAN_CAP` 一旦生效在走树里，VS Code 的模块树/编译闭包就在一颗
 * >200 颗源码的工程里**静默少一截**（旧形状 `findFiles` 没帽），而屏幕上不会说"只列了前 200 颗"。
 */
export function capRels(rels: string[]): string[] {
  return rels.slice(0, SCAN_CAP);
}

/**
 * 帽的**全部真相**（R172＝任务 #96/#95）：截到的那批 + 一共几颗 + 帽有没有咬下去。
 * 为什么要单独一颗结构：只交列表＝"清单少了"与"清单空"在用户脸上是同一张脸（§4#23/#24 同族），
 * 而首页此前连"工程里有 30 份、我只画了 12 份"都不说⇒第 13 份在桌面壳里⛔ 打不开（首页是唯一入口）。
 * 两壳都交这一颗结构（`total`/`truncated` 两个键名由漂移闸⑯钉），话由**页面**说，判据住这里。
 */
export interface ScanList { items: string[]; total: number; truncated: boolean }
export function capInfo(rels: string[]): ScanList {
  const items = capRels(rels);
  return { items, total: rels.length, truncated: rels.length > items.length };
}
