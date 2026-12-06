/**
 * UI 拉齐批 B14：问题面板的**视图层真源**——统一行形／过滤算子／分组算子／面板过滤态 store
 * （纯逻辑，⛔ React/DOM，node 单测直跑）。
 *
 * 为什么独立一颗：
 *   · 两族数据源（configProblems 活账／编译留档 narrowProblems）在面板里曾各画各的平铺——
 *     「按文件分组」要先统一成一颗行形才分得了（⛔ 在 tsx 里分组时各写一遍转换＝两份判据）；
 *   · 过滤态（查询串／severity 开关／折叠组）住**模块级 store**——BottomPanel 随 panelOpen
 *     挂载/卸载，state 存组件里＝每次开合过滤全丢（searchSession 上提同款纪律的轻量面：
 *     VS Code 的 Problems filter 跨开合保持）；store 形态照 configProblems 先例（snapshot＋subscribe）。
 * 口径（照 VS Code Problems 面板，⛔ 自发明）：
 *   · 分组＝按文件**首现序**（⛔ 字母序——用户认的是「问题来的先后」，config 源在前的既有纪律保住）；
 *   · 折叠⛔ 记档（localStorage 存 Set 是过度持久化——重开面板全展开＝诚实缺省，VS Code 也重算）；
 *   · 过滤＝大小写不敏感子串，path＋message 两域（⛔ 正则——用户敲 `*.v` 不该炸出语法错）；
 *   · severity 钮的计数＝**过滤前**总数（VS Code 同款：数字告诉你「面板里一共多少」，不是「滤完剩多少」）。
 */

import { t } from '../i18n';   // editorActions/editorPrefs 同款：纯逻辑直用 t（severity 词面同步）
import { userErrorInline } from './userError';

/** 统一行形（两族数据源折进同一颗——分组/过滤只认它）。 */
export interface PanelRow {
  path: string;
  /** null＝无行号（行不可跳——留档行那族；⛔ 编 1）。 */
  line: number | null;
  message: string;
  severity: 'error' | 'warning';
  /** 源族（config＝配置档活账／log＝编译留档／bind＝U2/F11 绑定完整性账）——跳法/图标细节有差时行级认这颗。 */
  source: 'config' | 'log' | 'bind';
}

/** U2/F11 bind 源族入料形（bindingWatch.panelRows() 直喂——无行号，点击＝开那颗文件）。 */
export interface BindRowLike { path: string; message: string }

/** 过滤算子：severity 开关先滤，查询串后滤（path＋message 大小写不敏感子串；空串＝全表）。 */
export function filterRows(rows: readonly PanelRow[], query: string, showErrors: boolean, showWarnings: boolean): PanelRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (r.severity === 'error' && !showErrors) return false;
    if (r.severity === 'warning' && !showWarnings) return false;
    if (!q) return true;
    return r.path.toLowerCase().includes(q) || r.message.toLowerCase().includes(q);
  });
}

/** B40：行复制文本（VS Code Problems「Copy」的单条形——[severity] path:line message；
 *  line null＝不带行尾（⛔ 编 ':?'）；severity 词走 t()〔en 档词面同步〕）。 */
export function rowClipboardText(r: PanelRow): string {
  const sev = r.severity === 'error' ? t('错误') : t('警告');
  return `[${sev}] ${r.path}${r.line !== null ? `:${r.line}` : ''} ${r.message}`;
}

/** 一组（path＋组内行——组内序＝滤后原序）。 */
export interface PanelGroup { path: string; rows: PanelRow[] }

/** 分组算子：按 path 首现序聚（⛔ 排序——见档头口径）。 */
export function groupRowsByFile(rows: readonly PanelRow[]): PanelGroup[] {
  const out: PanelGroup[] = [];
  const idx = new Map<string, number>();
  for (const r of rows) {
    const at = idx.get(r.path);
    if (at === undefined) {
      idx.set(r.path, out.length);
      out.push({ path: r.path, rows: [r] });
    } else {
      out[at].rows.push(r);
    }
  }
  return out;
}

/** severity 计数（过滤前——钮上念的数）。 */
export function countBySeverity(rows: readonly PanelRow[]): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const r of rows) {
    if (r.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}

/* ── B67：两族源 → 行/计数的统一入口（问题面板联动父会话第四件——状态栏与面板**同一颗**，
 *  ⛔ 两处各折一遍〔StatusBar.countSeverities 旧痛：两处各算一遍就等着打架〕） ── */

/** config 源行的最小结构面（⛔ import configProblems——结构对齐靠钉，两家消费方本来就在手）。 */
export interface ConfigRowLike { path: string; line: number | null; message: string; error: boolean }
/** 编译留档窄化行的最小结构面（BottomPanel.narrowProblems 的产出形）。 */
export interface CompileRowLike { fileName: string; line: number | null; message: string; severity: 'error' | 'warning' }

/** 两族源 → 统一行（config 在前〔既有纪律〕；error 布尔 ⇄ severity 词的折法只此一份）。 */
export function buildPanelRows(cfgRows: readonly ConfigRowLike[], compileRows: readonly CompileRowLike[], bindRows: readonly BindRowLike[] = []): PanelRow[] {
  return [
    ...cfgRows.map((c): PanelRow => ({ path: c.path, line: c.line, message: c.message, severity: c.error ? 'error' : 'warning', source: 'config' })),
    ...compileRows.map((p): PanelRow => ({ path: p.fileName, line: p.line, message: userErrorInline(p.message, 'problem'), severity: p.severity, source: 'log' })),
    // U2/F11：绑定账第三源（默认 []＝旧两源调用方零改动兼容；面板与状态栏计数必须都喂这颗——⛔ 两读数打架）。
    ...bindRows.map((b): PanelRow => ({ path: b.path, line: null, message: b.message, severity: 'warning', source: 'bind' })),
  ];
}

/** 状态栏与面板同一颗计数（＝buildPanelRows 后 countBySeverity——折法改了只漂一处）。 */
export function countProblemsFrom(cfgRows: readonly ConfigRowLike[], compileRows: readonly CompileRowLike[], bindRows: readonly BindRowLike[] = []): { errors: number; warnings: number } {
  return countBySeverity(buildPanelRows(cfgRows, compileRows, bindRows));
}

/* ── B41：分组模态（VS Code Problems 的 Group by Severity 面） ── */

/** 分组模态（'file'＝按文件〔缺省〕／'severity'＝按严重度）。 */
export type GroupMode = 'file' | 'severity';

/** 按严重度聚（错误在前〔VS Code 同款〕；组内序＝滤后原序；空档不产组——⛔ 摆空组头）。
 *  组 path 借用 PanelGroup 的键位放 severity id（'error'/'warning'——渲染侧认这颗分流图标与词面）。 */
export function groupRowsBySeverity(rows: readonly PanelRow[]): PanelGroup[] {
  const errors: PanelRow[] = [];
  const warnings: PanelRow[] = [];
  for (const r of rows) (r.severity === 'error' ? errors : warnings).push(r);
  const out: PanelGroup[] = [];
  if (errors.length > 0) out.push({ path: 'error', rows: errors });
  if (warnings.length > 0) out.push({ path: 'warning', rows: warnings });
  return out;
}

/** 分组主人口（模态分流——BottomPanel 只调这颗，⛔ 组件里再写 if）。 */
export function groupRows(rows: readonly PanelRow[], mode: GroupMode): PanelGroup[] {
  return mode === 'severity' ? groupRowsBySeverity(rows) : groupRowsByFile(rows);
}

/* ── 面板过滤态 store（模块级——跨挂载保持，configProblems 同款 snapshot/subscribe 形） ── */

export interface ProblemsViewState {
  query: string;
  showErrors: boolean;
  showWarnings: boolean;
  /** 折叠的组（path 集——⛔ 记档，见档头）。 */
  collapsed: ReadonlySet<string>;
  /** B41：分组模态（会话态——同 query/severity 开关一档，⛔ 记档）。 */
  groupMode: GroupMode;
}

let state: ProblemsViewState = { query: '', showErrors: true, showWarnings: true, collapsed: new Set<string>(), groupMode: 'file' };
const listeners = new Set<() => void>();

const emit = (): void => { for (const l of listeners) l(); };

/** 读快照（collapsed 集只读透传——⛔ 给可变引用出去被就地改）。 */
export function snapshotProblemsView(): ProblemsViewState {
  return state;
}

/** 订阅变化（回执＝退订闭包）。 */
export function subscribeProblemsView(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function setProblemsQuery(query: string): void {
  state = { ...state, query };
  emit();
}

export function toggleProblemsSeverity(sev: 'error' | 'warning'): void {
  state = sev === 'error'
    ? { ...state, showErrors: !state.showErrors }
    : { ...state, showWarnings: !state.showWarnings };
  emit();
}

export function toggleProblemsGroup(path: string): void {
  const next = new Set(state.collapsed);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  state = { ...state, collapsed: next };
  emit();
}

/** B41：换分组模态（换代——⛔ 就地改）。 */
export function setProblemsGroupMode(mode: GroupMode): void {
  state = { ...state, groupMode: mode };
  emit();
}

/** 测试面：复位（⛔ 生产路径调用）。 */
export function resetProblemsViewForTest(): void {
  state = { query: '', showErrors: true, showWarnings: true, collapsed: new Set<string>(), groupMode: 'file' };
}
