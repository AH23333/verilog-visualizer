/**
 * UI 拉齐批 B1：转到行（Ctrl+G／状态栏 Ln/Col 点击）——VS Code Go to Line 的最小正形。
 *
 * 为什么独立一颗：流程（输入→校验→跳）是纯壳逻辑、三处消费（命令 editor.gotoLine／状态栏
 * 点击／palette），住这里 node 单测直跑（quickInput/notice/workbenchFocus 全是模块级单例，
 * 无 DOM 依赖）；SourcePanel 只出 revealLine 执行臂，⛔ 两处各写一遍跳转。
 * 语义照 VS Code：输入「行」或「行:列」（1 基正整数）；行数问得出就提示 1..N 并卡上限，
 * 问不出（编辑器没建好）照实不卡；Esc＝取消不跳；没有活动源码格＝明确反馈（⛔ 无声失败）。
 */
import { t } from '../i18n';
import { showInput } from './quickInput/quickInputService';
import { showNotice } from './noticeService';
import { currentFocusCursor, focusLineCount, revealInFocus } from './workbenchFocus';

/** 解析结果：成功＝行列（column 可缺）；失败＝shape（形不对）／range（超出行数）。 */
export type GotoLineParse = { line: number; column?: number } | { error: 'shape' | 'range' };

/** 「行[:列]」解析（1 基正整数；maxLine>0 才卡上限，0＝行数问不出＝照实不卡）。 */
export function parseGotoLine(raw: string, maxLine: number): GotoLineParse {
  const m = /^\s*(\d+)(?:\s*:\s*(\d+))?\s*$/.exec(raw);
  if (!m) return { error: 'shape' };
  const line = Number(m[1]);
  const column = m[2] === undefined ? undefined : Number(m[2]);
  if (!Number.isSafeInteger(line) || line < 1) return { error: 'shape' };
  if (column !== undefined && (!Number.isSafeInteger(column) || column < 1)) return { error: 'shape' };
  if (maxLine > 0 && line > maxLine) return { error: 'range' };
  return column === undefined ? { line } : { line, column };
}

/** 交互主人（命令／状态栏共用一颗）：无源码格＝诚实拒；输入校验红字拦在框内；确定＝跳。 */
export async function gotoLineInteractive(): Promise<void> {
  const cur = currentFocusCursor();
  if (!cur) {
    showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' });
    return;
  }
  const max = focusLineCount() ?? 0;
  const value = await showInput({
    prompt: max > 0 ? t('转到行（1 至 {max}）——「行:列」也行。', { max }) : t('转到行——「行:列」也行。'),
    placeHolder: t('行号[:列号]'),
    // R667k：VS Code Ctrl+G 同款——进框预填当前行并整段选中，键入即替换；空框要用户从零打。
    value: String(cur.line),
    validate: (v) => {
      const r = parseGotoLine(v, max);
      if (!('error' in r)) return null;
      return r.error === 'range'
        ? t('行号超出范围（本文件共 {max} 行）。', { max })
        : t('行号要是正整数（「行:列」的列同样）。');
    },
    anchor: 'goto-line',
  });
  if (value === undefined) return;   // Esc＝取消（⛔ 说话）
  const r = parseGotoLine(value, max);
  if ('error' in r) return;   // validate 已把门（这里只是 belt——⛔ 双判漂）
  if (!revealInFocus(r.line, r.column)) {
    // 等框期间格被关了：照实说（⛔ 静默吞）。
    showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' });
  }
}
