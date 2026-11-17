/**
 * UI 拉齐批 B25：转到工程符号（VS Code Ctrl+T）——**跨文件模块索引**的构建算子与台账
 * （纯逻辑，⛔ React/dockview/桥依赖〔readFile 注入〕，node 单测直跑）。
 *
 * 数据链：walkQuickOpenFiles 的树清单（BFS＋帽——quickOpen 同一颗，⛔ 第二套走树）
 *   → 过滤 Verilog 域（isVerilogPath 单主闸）
 *   → 逐颗读全文（读失败的**跳过**——读不出的不进索引〔诚实缺席〕，⛔ 一颗炸全批）
 *   → outlineVerilog 模块清单（B6a 解析器同一颗——⛔ 第三份正则）
 *   → 平铺索引（声明序——⛔ 排序：查找过滤交给 quickPick 内建）。
 * 台账（模块级，⛔ React state）：in-flight 去重（连击 Ctrl+T 只建一枪）＋失效点
 *   （fsChanged 改盘/换根＝索引脏——⛔ 拿旧索引卖「文件明明删了还跳得过去」）。
 * 边界自知（诚实）：索引是**触发时快照**不是活索引（没有 LSP 增量链）；扫描帽咬着＝
 *   帽外文件的模块不在清单（quickOpen 帽话同族——上屏注说明⛔ 静默截断冒充完整）。
 */
import { outlineVerilog } from './outline';
import { isVerilogPath } from '../../shared/verilogDomain';
import { mapWithConcurrency, QUICKOPEN_CONCURRENCY } from './quickOpen';

/** 一颗工程符号（符号名＋所在文件＋声明行 1 基＋族〔B48〕）。 */
export interface ProjectSymbol { name: string; path: string; line: number; kind: 'module' | 'function' | 'task' }

/** 索引构建（files＝树清单全量——域过滤在这里收；readFile 注入〔生产＝桥、单测＝假〕）。 */
export async function buildSymbolIndex(
  files: readonly string[],
  readFile: (rel: string) => Promise<string>,
): Promise<ProjectSymbol[]> {
  // R497（wb42 J-2）：读文件阶段与走树同把并发尺（2 万颗帽清单 ⛔ 瞬时 2 万枪——裸
  // Promise.all 的旧形与上游 QUICKOPEN_CONCURRENCY=8 纪律正面冲突）。
  const bodies = await mapWithConcurrency(files.filter(isVerilogPath), QUICKOPEN_CONCURRENCY, async (rel) => {
    try {
      return { rel, text: await readFile(rel) };
    } catch {
      return { rel, text: null };   // 读不出＝诚实缺席（⛔ 一颗炸全批）
    }
  });
  const out: ProjectSymbol[] = [];
  for (const b of bodies) {
    if (b.text === null) continue;
    for (const row of outlineVerilog(b.text)) {
      out.push({ name: row.name, path: b.rel, line: row.line, kind: row.kind });
    }
  }
  return out;
}

/* ── 索引台账（模块级——触发时快照＋in-flight 去重＋失效点） ── */

let index: ProjectSymbol[] | null = null;
let inflight: Promise<ProjectSymbol[]> | null = null;
/* R497（wb42 J-1）：代次计数——invalidate 与新一轮发起都 ++gen；then/catch 仅**当代**才写账/
 * 清在途。旧形无条件写回：扫索引途中改盘/换根后，旧扫描慢返回污染新索引（F12/Ctrl+T 跳到
 * 已删旧位置——正是文件头「⛔ 拿旧索引卖『文件明明删了还跳得过去』」那条本身）。 */
let gen = 0;

/** 取索引（没建过＝build 一枪；在途＝同一颗 Promise〔连击⛔ 重复全量扫〕）。 */
export function ensureSymbolIndex(build: () => Promise<ProjectSymbol[]>): Promise<ProjectSymbol[]> {
  if (index) return Promise.resolve(index);
  if (inflight) return inflight;
  const g = ++gen;
  inflight = build().then((idx) => {
    if (g === gen) {
      index = idx;
      inflight = null;
    }
    return idx;
  }).catch((e) => {
    // R458 / zcode-found 01-P1-2：旧形失败后 inflight 永久停在 rejected promise
    // （只有 fsChanged 的 invalidate 能解）⇒ Ctrl+T / # / F12 全部「盘点中」不再落定。
    // 失败要清在途，让下一枪能重建；错误照旧抛给调用方说出口。
    // R497（wb42 J-1）：旧代失败 ⛔ 清新代在途（同代才清）。
    if (g === gen) inflight = null;
    throw e;
  });
  return inflight;
}

/** 失效（fsChanged 改盘/换根——旧索引是脏的⛔ 接着卖）。 */
export function invalidateSymbolIndex(): void {
  gen++;                        // R497（wb42 J-1）：在途旧扫描一并作废（慢返回不写账）
  index = null;
  inflight = null;
}

/** 测试面：现读（⛔ 生产路径调用）。 */
export function peekSymbolIndexForTest(): readonly ProjectSymbol[] | null {
  return index;
}
