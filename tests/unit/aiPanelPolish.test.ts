/**
 * R500 闸（wb34§4 两颗）：AI 面板打磨——
 *  ① 错误行与后续正文粘连：error 臂的 ⚠ 文本无尾换行（approval 臂 :148 有——同款补齐）；
 *  ② 陈旧错误横幅不自清：modelErr 只在 applyModel 起点清——用户改草稿后旧判词还挂着；
 *     改草稿即撤（下次失配重亮——判词跟的是「试过的那颗值」）。
 * 源码锚（wb36/34 档既有锚法）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('R500：AI 面板两颗打磨（错误行尾换行／modelErr 改草稿即清）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);
  it('① error 臂 ⚠ 文本带尾换行——后续正文另起一行（approval 臂同款；⛔ 错误行粘连）', () => {
    // R513（F22·15 号档甲）：句子主人搬进 agentEventLines（两脸共用件）——臂里只拼尾换行。
    // 旧钉（内联 `⚠ ${e.message ?? 'agent error'}`）随刀退役：语义没变，句子搬家了。
    expect(aiCode).toContain('text: `${errorLine(e)}\\n`');
  });
  it('② 改模型草稿即撤陈旧判词（modelErr 清进 onChange——⛔ 只在 applyModel 起点清）', () => {
    expect(aiCode).toContain('onChange={(e) => { setModelDraft(e.target.value); setModelErr(\'\'); }}');
  });
});
