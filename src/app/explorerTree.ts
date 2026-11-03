/**
 * R368／#202：explorer 层级树合成器（桌面壳侧栏「平铺假树」→真层级树的前端半边）。
 * 宿主清单桥（desktop.ts 的 listSources/listDocs）仍交平铺 relpath 数组——本轮⛔ 新增宿主 RPC，
 * 层级由路径段在前端合成；文件夹行的展开/收起与叶子激活分流（`src:`/`doc:` 前缀契约）在 IdeShell。
 * R365 抄表第一项的显示层兑现（docs/VSCODE_SOURCE_STUDY.md §三：正本＝ExplorerItem 懒模型——
 * 本刀只做「渲染前合成」；懒模型/增量刷新等 watch 事件链那刀再上，即此处重合成＝全量小清单可承受）。
 */

/** 侧边栏树节点（react-arborist 的 data 形状）。id 编码三类，⛔ 相撞：
 *  - 叶子：`src:<relpath>`／`doc:<relpath>`——**逐字保持现契约**（IdeShell onActivate 靠前缀分流，
 *    readSource/openDoc 的参数就是前缀后的那串；relpath 保持宿主交来的原样，连分隔符都不动）。
 *  - 文件夹：`dir:<prefix>:<目录路径>`（如 `dir:src:sub/dir`）——`dir:` 起头，两族叶子 id 都⛔ 以
 *    dir: 起，必不撞；文件夹 id 只活在显示层（⛔ 拿去当宿主路径用）。 */
export interface ExplorerNode { id: string; name: string; children?: ExplorerNode[] }

/**
 * R387／#202：三栏①「资源管理器」的树节点（懒加载全量树）。与 ExplorerNode 的两处分岔：
 *  - id 前缀族独立：叶子 `u:<relpath>`、文件夹 `dir:u:<dirpath>`（dirOfId(id,'u') 与 R369 的
 *    `dir:<kind>:<path>` 同一套段式——kind 段填 'u'）、截断诚实注 `note:<dirpath>`（伪行，
 *    不可选/不可拖/不可激活）。三族与 `src:`/`doc:`/`dir:src`/`dir:doc` 互不撞。
 *  - `children` 由**目录缓存**派生（UnifiedTree 的 Map<dirRel, ChildrenList>）：目录未载＝空数组
 *    占位（arborist 认非数组 children＝internal 行——文件夹图标与开合箭头照画，展开那一刻
 *    onToggle 链去拉 childrenOf，拉到即并入缓存重派生）；`note`＝诚实注伪行的记号，
 *    `noteCount`＝该目录列出的项数（注文案由渲染期 t() 现算——语言切换即时翻面）。
 */
export interface UnifiedNode { id: string; name: string; children?: UnifiedNode[]; note?: boolean; noteCount?: number }

/** 统一树叶 id → 根相对路径（`u:<rel>` → `<rel>`）。 */
export function relOfUnifiedLeaf(id: string): string { return id.slice(2); }
/** 统一树目录 id → 根相对路径（`dir:u:<dir>` → `<dir>`；dirOfId(id,'u') 的显式形）。 */
export function relOfUnifiedDir(id: string): string { return id.slice(6); }
/** 统一树三族 id（叶子/目录/诚实注）→ 根相对路径；不是统一树的 id（src:/doc: 两族）＝null。 */
export function relOfUnifiedId(id: string): string | null {
  if (id.startsWith('u:')) return relOfUnifiedLeaf(id);
  if (id.startsWith('dir:u:')) return relOfUnifiedDir(id);
  if (id.startsWith('note:')) return id.slice(5);
  return null;
}

/**
 * R421／批次⑫-A：拖拽落点的目标路径计算（移动/复制同式——UnifiedTree.onMove 的唯一算式）。
 * 末段名取自 rel；targetDir=''（工程根）＝落点即根层。原位判据＝返回值 === rel（调用方 no-op）。
 */
export function dragTargetPath(rel: string, targetDir: string): string {
  const name = rel.split('/').pop() || rel;
  return targetDir ? `${targetDir}/${name}` : name;
}

/**
 * R421／拖拽循环护栏：把 `rel`（拖动的目录/文件）落进 `targetDir` 是否＝落进它自己或它的子树。
 * 段界对齐判据：'sub' 挡 'sub/deep'（子树）与 'sub' 本身，⛔ 咬 'subx'（同前缀兄弟目录——
 * 'subx/'.startsWith('sub/') 为 false）。文件颗对任何目录都 false（'top.v/' 开不了头）。
 * 审查顺带修：大小写无关——Windows 文件系统不区分大小写，`Sub` 拖进 `sub` 旧判据拦不住
 * （靠宿主兜底报错＝错误脸而非事前禁落）。
 */
export function isDescendantTarget(rel: string, targetDir: string): boolean {
  const r = rel.toLowerCase();
  const t = targetDir.toLowerCase();
  return r === t || (t + '/').startsWith(r + '/');
}

/**
 * 同层排序 comparator：**文件夹优先**、其余大小写不敏感字母序——VS Code explorer 缺省形
 * （files explorer 的 sortOrder 缺省 foldersNestsFiles：目录排前，同级内按名称不区分大小写）。
 * 文件夹判据＝children 数组在场（本文件不变量：文件夹恒带 children——哪怕空；叶子⛔ 带）。
 */
export function compareExplorerNodes(a: ExplorerNode, b: ExplorerNode): number {
  const aDir = Array.isArray(a.children) ? 0 : 1;
  const bDir = Array.isArray(b.children) ? 0 : 1;
  if (aDir !== bDir) return aDir - bDir; // 文件夹在前（同组内落到下面的名字序）。
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  return an < bn ? -1 : an > bn ? 1 : 0;
}

/** 建树期的内部形态：kids 在场＝文件夹（Map＝防 `__proto__`/`constructor` 段名污染普通对象——
 *  文件名可以是任何字符串）；叶子转 ExplorerNode 时摘掉 kids。 */
interface BuilderNode { id: string; name: string; kids?: Map<string, BuilderNode> }

/** 文件夹 id 编码（`dir:` 前缀族，显示层专用——见 ExplorerNode 注）。目录路径按 `/` 连（展示形）。 */
const folderId = (prefix: 'src' | 'doc', dirSegs: string[]) => `dir:${prefix}:${dirSegs.join('/')}`;

/**
 * 平铺 relpath 清单 → 层级树（路径每段一个文件夹节点，叶子＝最后一段）。
 * 防御（宿主清单是外来数据，⛔ 炸侧栏）：
 *  - 非字符串/空串/滤空后没有段的条目：整条跳过；
 *  - 含 `.`/`..` 段的条目：**整条跳过**（不是滤掉那一颗段——`a/../b.v` 归并成 `a/b.v` 是语义错，
 *    正确归并应是 `b.v` 而本刀不做全归并；清单里出现它们＝宿主那头的错误信号，半渲染比不渲染更误导）；
 *  - 重复 relpath：段表同键同位天然去重；
 *  - 文件与文件夹同名冲突（真文件系统不会有这形，出现即清单脏）：先到者得，后来者整条跳过。
 * 输入顺序无关：每层出表前按 compareExplorerNodes 排（文件夹优先・大小写不敏感字母序）。
 */
export function buildExplorerTree(rels: string[], prefix: 'src' | 'doc'): ExplorerNode[] {
  const root = new Map<string, BuilderNode>();
  for (const rel of rels) {
    if (typeof rel !== 'string' || rel === '') continue;
    // 宿主交 `/` 分隔（protocol.rs scan_in 以 `{rel}/` 递归拼前缀）；`\` 一并认下＝Windows 宿主
    // 哪天换形态也不碎。空段（`a//b`、头尾斜杠）滤掉＝语义无损；`./..` 段＝整条跳过（见上防御）。
    const raw = rel.split(/[\\/]+/);
    if (raw.some((s) => s === '.' || s === '..')) continue;
    const segs = raw.filter((s) => s !== '');
    if (segs.length === 0) continue;
    let layer = root;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const isLeaf = i === segs.length - 1;
      const hit = layer.get(seg);
      if (isLeaf) {
        // 叶子落位：空位＝新叶子（id 逐字用原 relpath——契约见 ExplorerNode 注）；占名者是文件夹
        // ＝同名冲突整条跳过；已是同名叶子＝重复条目天然去重。三种都到此为止（该条处理完）。
        if (!hit) layer.set(seg, { id: `${prefix}:${rel}`, name: seg });
        break;
      }
      if (hit) {
        if (!hit.kids) break; // 文件占着文件夹的名——后来者整条跳过（防御，见上）。
        layer = hit.kids;
        continue;
      }
      const kids = new Map<string, BuilderNode>();
      layer.set(seg, { id: folderId(prefix, segs.slice(0, i + 1)), name: seg, kids });
      layer = kids;
    }
  }
  // Builder → ExplorerNode：文件夹带 children 数组（arborist 的 isLeaf＝children 非数组——
  // 文件夹⛔ 摘掉 children，否则被当叶子渲染成文件行）；每层出表前排序。
  const toNode = (b: BuilderNode): ExplorerNode => {
    if (!b.kids) return { id: b.id, name: b.name };
    const children = [...b.kids.values()].map(toNode);
    children.sort(compareExplorerNodes);
    return { id: b.id, name: b.name, children };
  };
  const top = [...root.values()].map(toNode);
  top.sort(compareExplorerNodes);
  return top;
}
