/**
 * UI 拉齐批 B6a：Verilog 大纲解析——侧栏大纲节的模块清单真源。
 *
 * 为什么独立一颗：解析是纯函数（⛔ React/dockview 依赖），node 单测直跑；
 * 消费端只有 OutlineView（⛔ 第二处各写一遍正则）。
 * 判据（自知边界的诚实裁剪，⛔ 假装全语法）：
 *   · 只认 `module 名` 声明（\b 词界天然排 endmodule/macromodule；'end module' 空格形再补一刀）；
 *   · 行注释（//…）与块注释（/*…*\/）先剥——注释里写着 "module" 不算声明；
 *   · 行号＝命中点前的 \n 颗数 + 1（1 基，与 Monaco 行列契约同）；
 *   · task/function/always/信号不列（Verilog 大纲的主力读数是模块层级——清单自知不全，
 *     面板脸上不编「完整符号树」这种话）。
 * 性能：单颗 memo（path＋version 键）——光标每挪一拍重渲染，全文正则只在版本真变时重跑；
 * version 缺席＝绕 memo 每次直跑（诚实降级，⛔ 拿旧版本冒充）。
 */

/** 一颗大纲行（模块名＋声明行号 1 基）。 */
export interface OutlineRow { name: string; line: number }

/** Verilog 源码 → 模块清单（声明序）。
 *  实现注（踩坑在案）：① 注释/「end module」一律**等长置换**（非 \n 字符换空格）——整块换成单空格
 *  会把块注释里的 \n 吃掉，后面所有行号全漂；② 「end module」必须预处理掉而不是匹配后补刀——
 *  补刀形里 /module\s+(名)/ 的 \s+ 会跨行吞掉下一颗模块名的首字母（'end module\nmodule n' 里
 *  n 所在那颗 'module' 被上一颗匹配的捕获组吃掉＝漏报）。 */
export function outlineVerilog(text: string): OutlineRow[] {
  const stripped = text
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/\bend\s+module\b/g, (c) => c.replace(/[^\n]/g, ' '));
  const rows: OutlineRow[] = [];
  const re = /\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripped)) !== null) {
    rows.push({ name: m[1], line: stripped.slice(0, m.index).split('\n').length });
  }
  return rows;
}

/** 单颗 memo（path＋version 键——version null＝绕缓存直跑）。 */
let memo: { path: string; version: number; rows: OutlineRow[] } | null = null;

/** 带缓存的解析（同 path＋version＝直接回旧账——光标挪拍不重跑全文正则）。 */
export function outlineRowsMemo(path: string, version: number | null, text: string): OutlineRow[] {
  if (version !== null && memo && memo.path === path && memo.version === version) return memo.rows;
  const rows = outlineVerilog(text);
  if (version !== null) memo = { path, version, rows };
  return rows;
}

/** B19：「光标在哪颗模块里」的**唯一**判据（声明序＝文档序：光标行 ≥ 声明行的最后一颗；
 *  无模块/光标在首颗声明之前＝-1）。OutlineView 跟随高亮与面包屑符号段同调这一颗——
 *  ⛔ 两处各写一遍「最后一颗 ≤ line」＝判据漂移。 */
export function activeSymbolIndex(rows: readonly OutlineRow[], line: number): number {
  let idx = -1;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].line <= line) idx = i;
  }
  return idx;
}

/* ── B36：大纲排序开关（VS Code Outline 的 Sort By: Position/Name 最小面） ── */

/** 排序模态（'position'＝声明序〔缺省〕／'name'＝名称字母序）。 */
export type OutlineSort = 'position' | 'name';

/** 排序（⛔ 就地改——rows 是 memo 共享件；浅拷贝保引用，activeRow 身份比对链不断）。
 *  'position'＝原样返回（同一数组引用——渲染侧 ⛔ 无谓重排）；'name'＝名称 localeCompare
 *  稳定升序（同名按行号兜——确定性，⛔ 引擎顺序侥幸）。 */
export function sortOutlineRows(rows: readonly OutlineRow[], mode: OutlineSort): OutlineRow[] {
  if (mode === 'position') return rows as OutlineRow[];
  return [...rows].sort((a, b) => a.name.localeCompare(b.name) || a.line - b.line);
}

/** localStorage 档键（UI 临时态——zenMode 同档纪律：⛔ 进设置持久层）。 */
export const OUTLINE_SORT_KEY = 'vvh.wb.outlineSort';

/** 读档（缺档/读不出/脏值＝'position'——⛔ 拿异常炸渲染）。 */
export function readOutlineSort(): OutlineSort {
  try { return localStorage.getItem(OUTLINE_SORT_KEY) === 'name' ? 'name' : 'position'; } catch { return 'position'; }
}

/** 写档（写不出＝算了——临时态存不上不是错）。 */
export function writeOutlineSort(mode: OutlineSort): void {
  try { localStorage.setItem(OUTLINE_SORT_KEY, mode); } catch { /* 算了 */ }
}
