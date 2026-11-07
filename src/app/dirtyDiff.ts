/**
 * UI 拉齐批 B68：编辑器内「当前 buffer ⇄ 磁盘版」对比的**纯算法层**（⛔ React/DOM/Monaco——node 单测直跑）。
 *
 * 为什么不依赖 git 也不引 diff 库：要的是**行级**对照（gutter 色条/行背景＋差异视图的数据源），
 * LCS 全序够用且判据可钉。口径（照 VS Code 的 dirty diff，⛔ 自发明）：
 *   · 区域三档：add（新增行——绿）／change（内容改了的行——蓝）／delete（删掉的行——红，
 *     标在**新文里删除点所在行**〔锚定下一行；文末删＝锚最后一行〕）；
 *   · delete＋add 相邻＝change（同一处的改写 ⛔ 拆成一红一绿两笔假账）；
 *   · 性能帽 DIFF_LINE_CAP（LCS 是 O(n·m)——超帽＝空账照实不标〔档头说破，⛔ 装全绿〕）。
 */

/** 一颗差异区域（1 基行号；new*＝新文坐标、old*＝旧文坐标——装饰只吃 new 侧）。 */
export interface DiffRegion {
  kind: 'add' | 'change' | 'delete';
  newStart: number;      // 新文起始行（delete＝锚定行）
  newCount: number;      // 新文行数（delete＝0）
  oldStart: number;      // 旧文起始行
  oldCount: number;      // 旧文行数（add＝0）
}

/** LCS 行帽（超出＝[]——O(n·m) 的诚意边界，档头已注）。 */
export const DIFF_LINE_CAP = 6000;

/** 行级对照（oldText＝磁盘版／newText＝编辑器 buffer——顺序⛔ 反）。 */
export function lineDiff(oldText: string, newText: string): DiffRegion[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  const n = a.length;
  const m = b.length;
  if (n > DIFF_LINE_CAP || m > DIFF_LINE_CAP) return [];
  // dp[i][j]＝a[i..] 与 b[j..] 的 LCS 长度（倒推填表——Uint32 平铺 ⛔ 二维数组的 GC 噪声）
  const W = m + 1;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * W + j] = a[i] === b[j]
        ? dp[(i + 1) * W + j + 1] + 1
        : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    }
  }
  const regions: DiffRegion[] = [];
  let i = 0;
  let j = 0;
  let delLen = 0;
  let addLen = 0;
  let delAt = 0;
  let addAt = 0;
  const flush = (): void => {
    if (delLen === 0 && addLen === 0) return;
    if (delLen > 0 && addLen > 0) {
      regions.push({ kind: 'change', newStart: addAt + 1, newCount: addLen, oldStart: delAt + 1, oldCount: delLen });
    } else if (delLen > 0) {
      regions.push({ kind: 'delete', newStart: addAt + 1, newCount: 0, oldStart: delAt + 1, oldCount: delLen });
    } else {
      regions.push({ kind: 'add', newStart: addAt + 1, newCount: addLen, oldStart: delAt + 1, oldCount: 0 });
    }
    delLen = 0;
    addLen = 0;
  };
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      flush();
      i += 1;
      j += 1;
      continue;
    }
    if (delLen === 0 && addLen === 0) { delAt = i; addAt = j; }
    if (dp[(i + 1) * W + j] > dp[i * W + j + 1]) { delLen += 1; i += 1; }
    else { addLen += 1; j += 1; }   // 平手吃 add（del 优先会把插入/交换错折成 change〔交换案钉在案〕）
  }
  if (i < n) {
    if (delLen === 0 && addLen === 0) { delAt = i; addAt = j; }
    delLen += n - i;
  }
  if (j < m) {
    if (delLen === 0 && addLen === 0) { delAt = i; addAt = j; }
    addLen += m - j;
  }
  flush();
  return regions;
}

/** 一条装饰（gutter 色条＋行背景的底料）。 */
export interface DirtyDeco { line: number; kind: 'add' | 'change' | 'delete' }

/** 区域 → 逐行装饰（delete＝锚行一条〔夹到新文行域内〕；add/change＝区域内每行一条）。 */
export function decorationsFromDiff(diff: readonly DiffRegion[], newLineCount: number): DirtyDeco[] {
  const out: DirtyDeco[] = [];
  const anchor = Math.max(1, newLineCount);
  for (const r of diff) {
    if (r.kind === 'delete') {
      out.push({ line: Math.min(Math.max(1, r.newStart), anchor), kind: 'delete' });
      continue;
    }
    for (let k = 0; k < r.newCount; k++) out.push({ line: r.newStart + k, kind: r.kind });
  }
  return out;
}
