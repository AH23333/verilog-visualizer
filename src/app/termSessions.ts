/**
 * UI 拉齐批 B70：终端多会话的**台账与纯判据**（⛔ React/DOM/xterm——node 单测直跑）。
 *
 * 口径（父会话新一轮第二件，照实注边界）：
 *   · 命名＝**OSC 标题优先**（ConPTY 会把控制台标题作为 OSC 0/2 推下来——cmd 自带「命令提示符/
 *     可执行名」、PowerShell 自带「Windows PowerShell」、跑起来的程序会改题——这是「随进程名
 *     自动起名」的真数据源）；**cwd 基名兜底**（会话开闸都在工程根——⛔ 编进程名〔pid 在册但
 *     前端没有读名的 RPC，照实注〕）；重名＝#2/#3 去重（⛔ 一排「终端 1/2」的假名）。
 *   · 关闭＝活会话必确认（「有前台进程」的精确判定在宿主——前端没这颗 RPC；宁可多确认一次，
 *     杀错一个正在跑的 build 不可逆〔照实注〕）；已退出＝静默收。
 *   · 持久＝**元数据**（顺序/标题/活动位）按工程根进 localStorage：窗口重载（宿主进程还在）
 *     ＝真会话全在、标题照贴回来；**app 重启＝宿主清零 → 墓碑 tab**（名字留着，点击才重开——
 *     ⛔ 自动复活已死的 shell〔父会话原话〕）。
 */
import { t } from '../i18n';

/** 一颗 tab 的元数据。 */
export interface TermTabMeta {
  /** 宿主会话 id（ghost 无宿主会话——id 与墓碑键同串）。 */
  id: number;
  /** 显示名（OSC 标题优先〔活的才更新〕→ cwd 基名兜底）。 */
  title: string;
  /** 宿主标记的生死（exited 的 tab 留着给人看输出——VS Code 同款人工收）。 */
  exited: boolean;
  /** true＝app 重启后的墓碑（宿主没它——只留名字，点击重开新壳〔⛔ 自动复活〕）。 */
  ghost: boolean;
}

/** 宿主名册一颗的最小结构面（与 desktop.ts TermSessionRow 同形——⛔ import desktop）。 */
export interface TermRowLike { id: number; exited: boolean }

/** 去重命名（base 被占了＝「base #2」「#3」——⛔ 一排同名的假区分）。 */
export function dedupTitle(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} #${n}`)) n += 1;
  return `${base} #${n}`;
}

/** tab 条上的短脸（R667ax）：
 *  · ConPTY 把 `C:\WINDOWS\system32\cmd.exe` 整串当 OSC 标题推下来——tab 只剩半截路径；
 *    可执行路径收成程序名（`cmd`），全串留给 hover。
 *  · 根还没问到的那拍开的会话兜底名是 `shell`（`shell #2`）——根到手后按工程目录名念，
 *    不再让用户面对无名 shell。
 *  非路径标题（PowerShell 的「Windows PowerShell」、程序自改题）原样不动。 */
export function termTabFace(title: string, cwdBase: string): string {
  let face = title.trim();
  if (face === '') return cwdBase;
  const exe = /^(?:.*[\\/])?([^\\/]+)\.(?:exe|bat|cmd)$/i.exec(face);
  if (exe !== null) face = exe[1];
  if (cwdBase !== '' && cwdBase !== 'shell') face = face.replace(/^shell(?= #\d+$|$)/, cwdBase);
  return face;
}

/** 名册对账（窗口重载/面板重开的主路）：
 *  活名册照 prev 序留（标题沿用 prev；新id＝追加〔dedup 兜底名〕）；退场的 id＝摘除
 *  （墓碑只走持久档那条路〔app 重启〕，⛔ 这里造——中途被关的会话不是「上批的遗产」）。 */
export function reconcileTabs(prev: readonly TermTabMeta[], rows: readonly TermRowLike[], cwdBase: string): TermTabMeta[] {
  const byId = new Map(prev.filter((m) => !m.ghost).map((m) => [m.id, m]));
  const out: TermTabMeta[] = [];
  const taken = new Set<string>();
  for (const r of rows) {
    const old = byId.get(r.id);
    const title = old !== undefined && old.title !== '' ? old.title : dedupTitle(old?.title || cwdBase, taken);
    out.push({ id: r.id, title, exited: r.exited, ghost: false });
    taken.add(title);
  }
  return out;
}

/** 持久档形状（localStorage——⛔ 存 seq/输出〔那是宿主环缓冲的账〕）。 */
export interface TermPersistShape {
  order: number[];
  titles: Record<string, string>;
  active: number | null;
  /** app 重启后要给人看的墓碑名（=上次离场时**活过**的会话标题；已退出的不留〔死壳不复活也⛔ 留碑〕）。 */
  ghosts: string[];
}

/** 台账 → 持久档（活动位⛔ 存 exited 的 id〔重开回来贴一颗死 tab＝假脸——退到第一颗活的〕）。 */
export function persistOf(tabs: readonly TermTabMeta[], active: number | null): TermPersistShape {
  const live = tabs.filter((m) => !m.ghost);
  const activeOk = live.some((m) => m.id === active && !m.exited) ? active : (live.find((m) => !m.exited)?.id ?? null);
  return {
    order: live.map((m) => m.id),
    titles: Object.fromEntries(live.map((m) => [String(m.id), m.title])),
    active: activeOk,
    ghosts: live.filter((m) => !m.exited).map((m) => m.title),
  };
}

/** 持久档 → 台账（app 重启＝宿主名册空 → 全墓碑；窗口重载＝名册在 → reconcile 照贴标题）。
 *  返回 null＝这份持久档没有可复活的脸（⛔ 空 tab 条）。 */
export function restoreTabs(saved: TermPersistShape, rows: readonly TermRowLike[], cwdBase: string): TermTabMeta[] | null {
  if (rows.length > 0) {
    const prev: TermTabMeta[] = saved.order
      .filter((id) => rows.some((r) => r.id === id))
      .map((id) => ({ id, title: saved.titles[String(id)] ?? '', exited: rows.find((r) => r.id === id)?.exited ?? false, ghost: false }));
    return reconcileTabs(prev, rows, cwdBase);
  }
  if (saved.ghosts.length > 0) {
    const taken = new Set<string>();
    return saved.ghosts.map((title, i) => {
      const t2 = dedupTitle(title === '' ? cwdBase : title, taken);
      taken.add(t2);
      return { id: -(i + 1), title: t2, exited: true, ghost: true };
    });
  }
  return null;
}

/** 活动位复位（关了活动 tab＝贴第一颗活的；全灭＝null——空脸由组件自己演）。 */
export function activeAfterClose(tabs: readonly TermTabMeta[], closedId: number): number | null {
  const rest = tabs.filter((m) => m.id !== closedId && !m.ghost);
  return rest.find((m) => !m.exited)?.id ?? rest[0]?.id ?? null;
}

/** i18n 键走 t() 的消费句（⛔ 这里拼人话——标题判据回 UI 层）。 */
export function confirmCloseText(title: string): string {
  return t('终端「{title}」的进程还在跑——关掉会杀掉它。', { title });
}

/** R394：会话凭证（RT-32②）的**窗口内**保管所——sessionStorage 生命周期与宿主会话精确对齐：
 *  面板重挂/窗口重载都活（attach 照拿）、app 关＝没了（会话也随之死）。⛔ 进 localStorage
 *  （跨窗可读＝凭证越界）；⛔ 进 React state（重挂即丢＝attach 全哑）。键名 vvh.term.tokens。 */
const TERM_TOKENS_KEY = 'vvh.term.tokens';
type TermTokenMap = Record<string, string>;
function termTokenMap(): TermTokenMap {
  try { return JSON.parse(sessionStorage.getItem(TERM_TOKENS_KEY) || '{}') as TermTokenMap; }
  catch { return {}; }
}
/** 取会话凭证（open 回包里那颗——attach/五族 op 全要带）。无＝null（ foreign/过期档，诚实 face 归调用方）。 */
export function termTokenGet(id: number): string | null {
  return termTokenMap()[String(id)] ?? null;
}
/** 存 open 回包的凭证。 */
export function termTokenSet(id: number, token: string): void {
  const m = termTokenMap(); m[String(id)] = token;
  try { sessionStorage.setItem(TERM_TOKENS_KEY, JSON.stringify(m)); } catch { /* 满/隐私档＝本窗内 Map 仍在 */ }
}
/** 删（closeSession 落账后同步清）。 */
export function termTokenDel(id: number): void {
  const m = termTokenMap(); delete m[String(id)];
  try { sessionStorage.setItem(TERM_TOKENS_KEY, JSON.stringify(m)); } catch { /* 存不回＝下次全量重开，可接受 */ }
}
