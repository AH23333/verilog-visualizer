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

/** 一颗大纲行（符号名＋声明行号 1 基＋族）。 */
export interface OutlineRow {
  name: string;
  line: number;
  /** B48：族（function/task 扩族——icon/Monaco SymbolKind/hover 词面都认这颗）。 */
  kind: 'module' | 'function' | 'task';
}

/** Verilog 源码 → 符号清单（声明序）。
 *  实现注（踩坑在案）：① 注释/「end module|function|task」一律**等长置换**（非 \n 字符换空格）——整块换成单空格
 *  会把块注释里的 \n 吃掉，后面所有行号全漂；② 「end X」必须预处理掉而不是匹配后补刀——
 *  补刀形里 /X\s+(名)/ 的 \s+ 会跨行吞掉下一颗符号名的首字母（'end module\nmodule n' 里
 *  n 所在那颗 'module' 被上一颗匹配的捕获组吃掉＝漏报）。
 *  B48 扩族（function/task）：function 允许返回型修饰（automatic/类型/打包维——`function automatic [7:0] f`），
 *  task 只允许 automatic 修饰（`task automatic t`）；module 无修饰直收名。词界天然排
 *  endfunction/endtask/macromodule（词内无边界——B6a 同法）。 */
export function outlineVerilog(text: string): OutlineRow[] {
  const stripped = text
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/\bend\s+(?:module|function|task)\b/g, (c) => c.replace(/[^\n]/g, ' '));
  const rows: OutlineRow[] = [];
  // module：直收名；function：跳过 automatic＋可选返回型（signed/型词/打包维，可多层〔'function automatic integer'〕）；
  // task：跳过 automatic。名字段＝型段扫尾后的首颗标识符。
  const re = /\b(module)\s+([A-Za-z_][A-Za-z0-9_$]*)|\b(function)\s+((?:automatic\s+)?(?:(?:signed|unsigned|integer|int|real|realtime|time|reg|logic|bit|byte|shortint|longint|void|string|event)\s+)*(?:\[[^\]]*\]\s*)*)([A-Za-z_][A-Za-z0-9_$]*)|\b(task)\s+(?:automatic\s+)?([A-Za-z_][A-Za-z0-9_$]*)/g;
  let m: RegExpExecArray | null;
  // B79：行号改**增量数 \n**（匹配天然按下标升序——扫过的前缀只数一遍）：
  // 旧实现每颗符号都切前缀再 split 数行＝O(符号数×全文)——10000 行/200 模块文件每敲一键
  // （版本变即 memo 失效重解析）烧 ~50MB 字符搬运，A3 输入窗 longtask 峰值 57ms 的真凶之一。
  let line = 1;
  let scanned = 0;
  while ((m = re.exec(stripped)) !== null) {
    for (; scanned < m.index; scanned++) if (stripped.charCodeAt(scanned) === 10) line++;
    if (m[1] === 'module') rows.push({ name: m[2], line, kind: 'module' });
    else if (m[3] === 'function') rows.push({ name: m[5], line, kind: 'function' });
    else rows.push({ name: m[7], line, kind: 'task' });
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

/** R667r：大纲行 Roving 落点（-1＝这颗键不归我；↑/↓ 夹在两端，Home/End 直取）。
 *  列表只占一个 Tab 停靠点——旧形每行独立 0＝Tab 穿过全部符号。 */
export function outlineStep(count: number, current: number, key: string): number {
  if (count <= 0) return -1;
  const cur = Math.max(0, Math.min(count - 1, current));
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowUp') return Math.max(0, cur - 1);
  if (key === 'ArrowDown') return Math.min(count - 1, cur + 1);
  return -1;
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

/* ── B50：大纲跟随光标开关（VS Code Outline「Follow Cursor」最小面） ── */

/** localStorage 档键（与排序开关同档纪律）。 */
export const OUTLINE_FOLLOW_KEY = 'vvh.wb.outlineFollow';

/** 读档（缺档/脏值＝true——VS Code 缺省就是跟随；只认显式 '0' 为关）。 */
export function readOutlineFollow(): boolean {
  try { return localStorage.getItem(OUTLINE_FOLLOW_KEY) !== '0'; } catch { return true; }
}

/** 写档（'1'/'0' 两档——写不出＝算了）。 */
export function writeOutlineFollow(on: boolean): void {
  try { localStorage.setItem(OUTLINE_FOLLOW_KEY, on ? '1' : '0'); } catch { /* 算了 */ }
}
