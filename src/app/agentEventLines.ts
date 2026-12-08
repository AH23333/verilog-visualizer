/**
 * F22（15 号档甲·休眠 rot）：两张脸（壳右栏 AIPanel 卡面／画布浮动 ChatPanel 行面）共用的
 * 事件翻译件——句子与 i18n 键只有这一份主人。抽出来的缘由：两脸各自内联翻译已分叉过一次
 * （ChatPanel 盲 tool_use/approval/done、cast 缺 'opencode'，「两脸同源」注成了空话）——
 * 句子进本件后，哪张脸要接就 import，⛔ 再抄一遍（抄了就是下一处分叉）。
 * 行尾 \n＝AIPanel 文本块的分行语义（R500：尾换行＝后续正文另起一行）；ChatPanel 行面
 * pre-wrap 下行尾换行不可见，零代价同句。
 */
import { t } from '../i18n';
import type { AgentEvent } from '../lib/host/agentHost';
import { errorText } from './errorText';

/** error 事件的失败脸：消息缺席＝兜底句（⛔ 渲染出「⚠ undefined」，也⛔ 端英文 `agent error`）。
 *  R667fu：多行/超长错误压成一行（240），两脸共用的错误行不再撑破卡面。 */
export function errorLine(e: Pick<AgentEvent, 'message'>): string {
  return `⚠ ${e.message ? errorText(e.message, 240) : t('AI 助手遇到错误，请重试。')}`;
}

/** approval 问询的流内指路句（交互归 approvalClient 浮卡——全窗可见；流内只指路 ⛔ 第二套卡）。 */
export function approvalPointerLine(e: Pick<AgentEvent, 'title' | 'tool'>): string {
  return `⚠ ${t('等待审批：{title}', { title: e.title ?? e.tool ?? '' })}\n`;
}

/** done 的失败脸：exitCode!=0 一律建失败终态；后端没给原文时用通用失败句（⛔ 把「没有错误原文」
 *  当成「没有错误」——56-1：空 message 的失败轮⛔ 被两张脸显示成正常结束）。 */
export function doneFailureLine(e: Pick<AgentEvent, 'exitCode' | 'message'>): string | null {
  if (e.exitCode === 0) return null;
  if (e.message) return `⚠ ${e.message}\n`;
  return `⚠ ${t('这轮执行失败（退出码 {code}），没有错误详情。', { code: e.exitCode ?? 1 })}\n`;
}
