/**
 * R417／W4 收尾：配置档告警的「问题面板那份活账」——模块级单例 store（⛔ 又一条窗口事件）。
 *
 * 为什么必须是 store：告警产在**开着的源码格**里（IdeShell 那侧 600ms 防抖每拍 checkConfigText
 * →notesToMarks），而问题面板随 panelOpen 挂/卸——面板收着的那阵子窗口事件就丢了（编辑器
 * 还开着、检查照跑）。单例把「每颗开着的配置档现在有哪些告警」常驻内存：面板挂载那一刻
 * snapshot 拿全量＋订阅后续；编辑器卸载（tab 关掉）clearConfigProblems 收走那颗的行
 * （VS Code 同款语义：文件关了，诊断就不在面板上）。
 *
 * ⛔ 在这里判"哪里不对"：进账的行＝IdeShell 那侧算好的 marks（与画进 Monaco 的波浪线同一颗
 * 真源——一笔真源两处消费）；面板也⛔ 自己再发一枪 checkConfigText＝第二份判据。
 */
import { type ConfigMark } from '../lib/configMarks';

/** 问题面板那行的形（marks 折进 path——面板只认「哪颗档·哪一行·什么句子·多红」，column 折掉）。 */
export interface ConfigProblemRow { path: string; line: number; message: string; error: boolean }

const byPath = new Map<string, ConfigProblemRow[]>();
const listeners = new Set<() => void>();

const notify = (): void => { for (const fn of listeners) fn(); };

/** 那颗配置档的告警整批换新（每拍 check 的 marks 原样进账；空批＝那颗暂无告警）。 */
export function publishConfigProblems(path: string, marks: readonly ConfigMark[]): void {
  byPath.set(path, marks.map((m) => ({ path, line: m.line, message: m.message, error: m.error })));
  notify();
}

/** 编辑器卸载（tab 关掉）＝那颗的行整批收走；没在账上＝无害 no-op（⛔ 空通知惊扰订阅者）。 */
export function clearConfigProblems(path: string): void {
  if (!byPath.delete(path)) return;
  notify();
}

/** 全量快照（面板挂载那一刻的初值；行序＝Map 插入序＝开档先后的稳定序）。 */
export function snapshotConfigProblems(): ConfigProblemRow[] {
  const out: ConfigProblemRow[] = [];
  byPath.forEach((rows) => { for (const r of rows) out.push(r); });
  return out;
}

/** 订阅变化（回执＝退订，useEffect cleanup 原样交还）。 */
export function subscribeConfigProblems(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
