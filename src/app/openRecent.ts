/**
 * UI 拉齐批 B45：「打开最近的工程…」（VS Code File: Open Recent 的 palette/菜单面）的纯逻辑层。
 *
 *  · plainPath——`\\?\` verbatim 前缀剥离（Home 原先本地一颗，上提共用⛔ 两份漂移）；
 *  · baseNameOf——目录名（/ 与 \ 两界都认——recent 档里两种分隔都可能）；
 *  · recentPickItems——快选项组装（label＝目录名〔VS Code 最近清单同款念法〕、
 *    description＝整串路径〔区分同名目录的正路〕、id＝整串〔落锤回查按 id〕）。
 */
import type { QuickPickItem } from './quickInput/quickInputService';

/** verbatim 前缀剥离（'\\\\?\\C:\\a' → 'C:\\a'）。 */
export const plainPath = (p: string): string => p.replace(/^\\\\\?\\/, '');

/** 目录名（尾段；空串/全分隔＝原文回——⛔ 编空名）。 */
export const baseNameOf = (p: string): string => {
  const seg = p.split(/[\\/]/).filter(Boolean);
  return seg.length > 0 ? seg[seg.length - 1] : p;
};

/** 快选项（label＝剥 verbatim 后的目录名、description＝剥 verbatim 的整串、id＝原串）。
 *  id 用**原串**（⛔ 剥后串——openProjectWindow 的进参纪律是调用方给原样〔Home 同款 plainPath 在调用点〕，
 *  这里 id 保持档里原值，剥的事交给调用方一颗）。 */
export function recentPickItems(paths: readonly string[]): QuickPickItem[] {
  return paths.map((p) => ({ id: p, label: baseNameOf(plainPath(p)), description: plainPath(p) }));
}
