/**
 * UI 拉齐批 B58：同名 tab 目录消歧（VS Code 的「基名 — 目录」描述段）——**基名台账**
 * （纯逻辑，⛔ React/dockview 依赖，node 单测直跑）。
 *
 * 问题（B56 留的口子）：tab label 收基名后，不同目录的同名文件开多格＝一排一模一样的 tab。
 * VS Code 解法＝基名后补**最短可区分父目录段**（不是全路径也不是不标）。本颗是它的算子＋
 * 唯一真源台账：
 *   · 算子 computeTabBases——按基名分组；唯一组＝裸基名；撞名组＝每格取**从叶往上最短**、
 *     组内两两可区分的父目录后缀（'rtl' / 'legacy'；整链都一样〔同一文件分栏格〕＝落裸基名，
 *     ⛔ 编不存在的段）；
 *   · 台账＝单写多读：IdeShell 在布局拍/改名拍重算灌入（面板集是真源），SourcePanel 脏标记链
 *     订阅现读（标题主人仍是它那一颗——⛔ IdeShell 直接 setTitle 成第二写手〔ideShell 钉在案〕）。
 * 渲染口径：'名 — 目录'（VS Code 描述段的分隔符形；dockview tab 只收平串，⛔ 富样式）。
 */

/** 一颗待消歧的格（id＝panel id；path＝根相对）。 */
export interface TabPathEntry { id: string; path: string }

/** 基名（'a/b/c.v'→'c.v'——IdeShell baseOf 同口径一行，⛔ 跨文件引私有件）。 */
const baseOf = (p: string): string => p.split('/').filter(Boolean).pop() ?? p;

/** 父目录段（'rtl/sub/u.v'→['rtl','sub']；根下文件→[]）。 */
const dirSegsOf = (p: string): string[] => p.split('/').filter(Boolean).slice(0, -1);

/** 撞名组内每格的最短可区分父目录后缀（' — ' 之前不带斜杠〔k=1〕，不够再加深〔'sub/rtl'〕）。 */
function distinguishSuffixes(paths: readonly string[]): string[] {
  const dirs = paths.map(dirSegsOf);
  const out = paths.map(() => '');
  for (let k = 1; k <= Math.max(1, ...dirs.map((d) => d.length)); k += 1) {
    // 本轮要定 k 的：还没定下的；同 k 后缀组内唯一即定。
    const sig = dirs.map((d) => d.slice(Math.max(0, d.length - k)).join('/'));
    const seen = new Map<string, number>();
    for (const s of sig) if (s !== '') seen.set(s, (seen.get(s) ?? 0) + 1);
    for (let i = 0; i < paths.length; i += 1) {
      if (out[i] !== '' || sig[i] === '') continue;
      if ((seen.get(sig[i]) ?? 0) === 1) out[i] = sig[i];
    }
    if (out.every((s, i) => s !== '' || sig[i] === '')) break;
  }
  // 全链都一样的（同一文件的分栏格）＝留空串＝裸基名（⛔ 编段）。
  return out;
}

/** 面板集 → tab 基名（无撞名＝裸基名；撞名＝'基名 — 最短目录后缀'）。 */
export function computeTabBases(entries: readonly TabPathEntry[]): Record<string, string> {
  const byBase = new Map<string, TabPathEntry[]>();
  for (const e of entries) {
    const b = baseOf(e.path);
    const g = byBase.get(b) ?? [];
    g.push(e);
    byBase.set(b, g);
  }
  const out: Record<string, string> = {};
  for (const [base, group] of byBase) {
    if (group.length === 1) { out[group[0].id] = base; continue; }
    const suffixes = distinguishSuffixes(group.map((g) => g.path));
    group.forEach((g, i) => {
      out[g.id] = suffixes[i] === '' ? base : `${base} — ${suffixes[i]}`;
    });
  }
  return out;
}

/* ── 台账（单写多读——SourcePanel 标题链的唯一外源） ── */

let bases: Record<string, string> = {};
const listeners = new Set<() => void>();

/** 灌入重算结果（IdeShell 布局/改名拍调用；同值早退⛔ 空转通知）。 */
export function setTabBases(next: Record<string, string>): void {
  const keys = new Set([...Object.keys(bases), ...Object.keys(next)]);
  let changed = keys.size !== Object.keys(bases).length;
  if (!changed) for (const k of keys) { if (bases[k] !== next[k]) { changed = true; break; } }
  if (!changed) return;
  bases = next;
  for (const fn of listeners) fn();
}

/** 读一格的展示基名（没灌过/格不在账＝fallback〔调用方传 baseOf(path)〕）。 */
export function tabBaseFor(panelId: string, fallback: string): string {
  return bases[panelId] ?? fallback;
}

/** 订阅重算（useEffect 直挂——回执＝退订）。 */
export function subscribeTabBases(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** 测试面：清账（⛔ 生产路径调用）。 */
export function resetTabBasesForTest(): void { bases = {}; }
