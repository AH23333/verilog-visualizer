/**
 * explorer 树 id 契约与纯算子（懒加载换代后＝统一树三族 id 的截法＋拖拽/粘贴判据的家）。
 * R368 的平铺合成器（buildExplorerTree／ExplorerNode／comparator）随 4-① 退役——三节同吃
 * UnifiedTree 懒加载链（childrenOf 逐层按需拉），平铺帽族整族不再。
 * R365 抄表第一项的显示层兑现（docs/VSCODE_SOURCE_STUDY.md §三：ExplorerItem 懒模型——
 * 懒加载本体在 UnifiedTree.tsx；本文件只留 id 契约与共享判据）。
 */

/**
 * R387／#202：三栏①「资源管理器」的树节点（懒加载全量树）。id 前缀族：叶子 `u:<relpath>`、
 * 文件夹 `dir:u:<dirpath>`（dirOfId(id,'u') 与 R369 的 `dir:<kind>:<path>` 同一套段式——kind
 * 段填 'u'）、截断诚实注 `note:<dirpath>`（伪行，不可选/不可拖/不可激活）。三族与退役的
 * `src:`/`doc:`/`dir:src`/`dir:doc` 族互不撞。
 * `children` 由**目录缓存**派生（UnifiedTree 的 Map<dirRel, ChildrenList>）：目录未载＝空数组
 * 占位（arborist 认非数组 children＝internal 行——文件夹图标与开合箭头照画，展开那一刻
 * onToggle 链去拉 childrenOf，拉到即并入缓存重派生）；`note`＝诚实注伪行的记号，
 * `noteCount`＝该目录列出的项数（注文案由渲染期 t() 现算——语言切换即时翻面）。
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
