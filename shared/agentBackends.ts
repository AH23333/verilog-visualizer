/**
 * agent 后端名册与"这台机器现在跑得动哪颗"的那颗判据（R200／#115）。
 *
 * 为什么要有这颗：两壳的"AI 助手"**面板**一直把每一行标成 `AI:`、抬头写着"AI 助手"，而后端**只能**是 mock 罐头
 * ——**立项那时**（R200／#115 现读）：`AgentHost.configure` 在 `src/**` 零调用点、`contributes.commands` 里带 agent 的 0 颗、
 * `contributes.configuration` 里带 agent 的 0 颗、`menus` 里 "agent" 0 次（⚠ 这三句是**当时**的读数：#115 后半与 R200 之后
 * 各补上了读者、`agent.backend` 那颗键与 `verilogViz.agent.pickBackend` 那颗命令都已在册——名字与颗数以 `writeRoster④`／`apiSurface` 现算为准）。
 * 那不是"缺功能"，是**屏幕上那句话为假**。这一档先把真值与可用性收成一份主人，面板才有东西可念。
 *
 * ⚠ 三颗注入（env／pathDirs／exists）＝纯函数：SPA、扩展宿主、Rust 三处都能拿同一张夹具真跑（成对判）。
 * ⚠ 这里⛔ spawn 任何进程：`status` 每读必进账（§9.5），一颗探测起子进程＝既灌水又可能弹控制台窗口。
 *    找可执行文件只看"PATH 目录里有没有那个文件名"，不设"跑一下看退码"那一档。
 */
import table from './agentBackends.json';

export interface AgentBackendRow {
  /** 送进 `host.agentConfig` 的那颗档名（与两壳的 `AgentBackend` 枚举同词表）。
   *  R579 现读：词表漏了 `opencode`（Agent 地基线批①加员时只改了 JSON，这颗联合没跟着长）——
   *  面板选到 opencode 时 `backendRow('opencode')` 交回的档被类型说成不可能是这颗，
   *  扩展壳按档名收窄的那几处会当它不存在（⛔ 让类型替名册说谎，名册唯一真源是 JSON）。 */
  id: 'mock' | 'aider' | 'claude' | 'opencode';
  /** 上屏给人看的那句（⛔ 由 `t()` 翻——它是名册里的数据，不是界面文案；面板按原文渲染） */
  label: string;
  /** 覆盖可执行文件路径的那颗环境变量（R200／#139：换路径只走机器本地 env，⛔ 从线上来） */
  envKey: string;
  /** PATH 里要找的那个名字 */
  bin: string;
  /** true＝不需要本机装任何东西（本产品目前没有这样一颗后端：连 mock 都要 spawn `node`） */
  always: boolean;
  /** 选不了的时候要说得出为什么选不了 */
  why: string;
}

export const AGENT_BACKENDS: readonly AgentBackendRow[] = table.backends as AgentBackendRow[];
export type AgentBackendId = AgentBackendRow['id'];

/** Windows 上 `where aider` 靠的是 `PATHEXT`；这里取一份固定名册就够对上（⛔ 读 PATHEXT＝同一份盘两壳跑出两种可用性）。 */
export const WINDOWS_EXE_SUFFIXES: readonly string[] = ['.exe', '.cmd', '.bat', '.com'];

export function backendRow(id: string): AgentBackendRow | undefined {
  return AGENT_BACKENDS.find((r) => r.id === id);
}

/** 一颗后端在这台机器上找不找得到。`exists`＝"这个绝对路径在不在"（宿主侧给 `fs.existsSync`，Rust 侧给 `Path::exists`）。 */
export function backendFound(
  row: AgentBackendRow,
  env: Record<string, string | undefined>,
  pathDirs: readonly string[],
  exists: (absPath: string) => boolean,
  isWindows: boolean,
): boolean {
  if (row.always) return true;
  const override = (env[row.envKey] ?? '').trim();
  if (override) return exists(override);                       // env 指哪儿就看那儿（⛔ 顺带"目录里恰好也有"就当找到了）
  const suffixes = isWindows ? WINDOWS_EXE_SUFFIXES : [''];
  for (const dir of pathDirs) {
    if (!dir) continue;
    for (const s of suffixes) {
      if (exists(`${dir}/${row.bin}${s}`)) return true;         // 正斜杠：两壳都按这个形状递给 exists（Windows 的 fs 也认）
    }
  }
  return false;
}

export interface AgentAvailabilityRow { id: string; label: string; bin: string; envKey: string; available: boolean; why: string }

/** 名册 → 面板与 `status.agent` 直接可渲染的那份读数。 */
export function availabilityRows(
  env: Record<string, string | undefined>,
  pathValue: string | undefined,
  exists: (absPath: string) => boolean,
  isWindows: boolean,
): AgentAvailabilityRow[] {
  const pathDirs = (pathValue ?? '').split(isWindows ? ';' : ':').filter(Boolean);
  return AGENT_BACKENDS.map((row) => ({
    id: row.id, label: row.label, bin: row.bin, envKey: row.envKey,
    available: backendFound(row, env, pathDirs, exists, isWindows),
    why: row.why,
  }));
}

/** 把 PATH 拆成目录表（单列出来是给 Rust 侧对账与测试用；`availabilityRows` 自己会拆）。 */
export function splitPathDirs(pathValue: string | undefined, isWindows: boolean): string[] {
  return (pathValue ?? '').split(isWindows ? ';' : ':').filter(Boolean);
}
