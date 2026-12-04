import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R706：Aider 模型输入与引用钮状态变化不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('Aider 模型输入断连时改 readOnly，焦点留在框内', () => {
    const at = source.indexOf('data-workbench-ai-model\n');
    const block = source.slice(at, at + 700);
    expect(block).toContain('readOnly={!agent}');
    expect(block).toContain('aria-disabled={!agent || undefined}');
    expect(block).not.toContain('disabled={!agent}');
    expect(block).toContain('if (!agent) return; setModelDraft');
  });

  it('引用钮运行期改 aria-disabled，点击短路', () => {
    expect(source).toContain('aria-disabled={quoteDisabled || undefined}');
    expect(source).toContain('if (!quoteDisabled) setQuote?.({ text, messageId });');
    expect(source).not.toContain('disabled={quoteDisabled}');
  });
});
