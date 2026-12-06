/**
 * R424／批次①：格内行内 transient 注行的**唯一实现**——收编此前五颗手搓
 *   （IdeShell SourcePanel 存盘/重载回执、ExplorerOps 错误脸＋注行、DocApp 绑定落点、
 *   AIPanel 换后端回执；代码注释里那句「DocApp flashNote 同形」抄了四遍就是证据）。
 * 语义照旧（⛔ 换形态）：flashNote＝上屏＋timeoutMs 自退（重入重计时）；
 * holdNote＝上屏不自退（失败脸住到下一次动作——⛔ 脸先走＝吞声，AIPanel R377 纪律）；
 * 卸载摘计时器（⛔ 泄漏）。
 * 注意分家：这颗是**格内行内**回执（工具条/节尾），壳级浮动 toast 走 noticeService——
 * 两类各一颗实现，⛔ 再手搓第三遍。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { userErrorInline } from '../app/userError';

export interface TransientNote {
  /** 当前注行文案（null＝没有）。渲染归各格自己（形态不变）。 */
  note: string | null;
  /** 上屏＋自退（重入＝重计时，⛔ 叠第二份）。 */
  flashNote: (s: string) => void;
  /** 上屏且**不**自退（失败脸住到下一次动作）。 */
  holdNote: (s: string) => void;
  /** 立刻撤（含撤掉在途的自退计时）。 */
  clearNote: () => void;
}

export function useTransientNote(timeoutMs: number = 6000, options: { translate?: boolean } = {}): TransientNote {
  const translate = options.translate ?? true;
  const shape = useCallback((s: string) => (translate ? userErrorInline(s, 'notice') : s), [translate]);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
  }, []);
  const flashNote = useCallback((s: string) => {
    cancel();
    // R1040：行内回执也是用户可见出口——带 `[CODE]` 的宿主串统一翻人话。
    setNote(shape(s));
    timer.current = setTimeout(() => setNote(null), timeoutMs);
  }, [cancel, shape, timeoutMs]);
  const holdNote = useCallback((s: string) => {
    cancel();
    setNote(shape(s));
  }, [cancel, shape]);
  const clearNote = useCallback(() => {
    cancel();
    setNote(null);
  }, [cancel]);
  useEffect(() => cancel, [cancel]);
  return { note, flashNote, holdNote, clearNote };
}
