/**
 * UI 拉齐批 B78：命令 MRU 台账——「最近使用的命令排前面」的唯一真源。
 *
 * 为什么独立一颗（⛔ 复用 quickOpen 的文件 MRU 键）：文件与命令是两条 MRU 线（VS Code 也分两本账
 * ——Ctrl+P 的 recent files 与命令面板的 recently used 互不相干）；台账形状与 touch/weight 算子
 * 复用 quickOpen 那一套（⛔ 第二份实现）。
 * 记账点＝registry.runCommand（palette/菜单/键位三路执行的唯一收口——点哪条路都算「用过」）；
 * 消费点＝toPaletteItems 投影时烘 weight（空查询＝MRU 序；非空＝模糊+weight 同池〔mruWeight 的
 * 温和抬手纪律：⛔ 让「最近用过」掀翻真匹配〕）。
 */
import { touchMruList, mruWeight } from './quickOpen';

const CMD_MRU_KEY = 'vvh.palette.cmdMru';
const CMD_MRU_CAP = 12;

/** 读账（坏档/不是串组＝空账照实——⛔ 编历史）。 */
export function readCmdMru(): string[] {
  try {
    const raw = localStorage.getItem(CMD_MRU_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, CMD_MRU_CAP) : [];
  } catch { return []; }
}

/** 记一颗（去重前移、帽 12 裁尾——写不进＝本窗内 still 生效〔下一拍重读同一份〕）。 */
export function bumpCmdMru(id: string): void {
  const next = touchMruList(readCmdMru(), id, CMD_MRU_CAP);
  try { localStorage.setItem(CMD_MRU_KEY, JSON.stringify(next)); } catch { /* 写不进＝内存已更新 */ }
}

/** MRU 加分（与文件域同一颗温和抬手——名次 0→+3 递减，3 外＝0）。 */
export function cmdMruWeight(id: string, list: readonly string[]): number {
  return mruWeight(id, list);
}
