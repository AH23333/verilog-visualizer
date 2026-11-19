/**
 * R500 闸（wb34§4 两颗）：AI 面板打磨——
 *  ① 错误行与后续正文粘连：error 臂的 ⚠ 文本无尾换行（approval 臂 :148 有——同款补齐）；
 *  ② 陈旧错误横幅不自清：modelErr 只在 applyModel 起点清——用户改草稿后旧判词还挂着；
 *     改草稿即撤（下次失配重亮——判词跟的是「试过的那颗值」）。
 * 源码锚（wb36/34 档既有锚法）。
 * R514（15 号档甲·F23 性能）：markdown components/containerProps 提模块级恒定身份——
 *  旧形 MarkdownText() JSX 内联字面量：每拍 render 新对象/新箭头＝memo(ReactMarkdown) 浅比
 *  逐键必失败＝整棵 markdown 子树每拍重挂（流式每 token 一拍全量重渲染）。修＝
 *  memoizeMarkdownComponents（包内现成件）模块级一次造＋按块 memo。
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

describe('R514·F23：markdown 渲染恒定身份（components/containerProps 提模块级）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);
  it('包内现成件接上：memoizeMarkdownComponents 导入＋模块级调用一次', () => {
    expect(aiCode).toContain("import { MarkdownTextPrimitive, memoizeMarkdownComponents } from '@assistant-ui/react-markdown';");
    expect(aiCode.match(/memoizeMarkdownComponents\(\{/g)?.length).toBe(1);
    expect(aiCode).toContain('const markdownComponents = memoizeMarkdownComponents({');
  });
  it('MarkdownText 用模块级恒定身份（⛔ JSX 内联字面量——每拍新对象＝浅比必失败＝整棵子树重挂）', () => {
    expect(aiCode).toContain('containerProps={markdownContainerProps}');
    expect(aiCode).toContain('components={markdownComponents}');
    expect(aiCode).toContain('const markdownContainerProps: { style: React.CSSProperties } = { style: { fontSize: 12.5');
    // 内联形退役：MarkdownText 的 components 不再是 JSX 里现造的对象字面量
    expect(aiCode).not.toMatch(/components=\{\{\s*h1:/);
  });
});
