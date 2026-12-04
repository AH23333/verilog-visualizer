import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R698：发送钮输入清空后保留焦点', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('发送钮用 aria-disabled，点击在不可发时短路', () => {
    const at = source.indexOf('<ComposerPrimitive.Send');
    const block = source.slice(at, source.indexOf('</ComposerPrimitive.Send>'));
    expect(block).toContain('aria-disabled={noHost || !canSend || undefined}');
    expect(block).toContain('if (noHost || !canSend) event.preventDefault();');
    expect(block).not.toContain('disabled={noHost || !canSend}');
  });

  it('灰态随不可发同步', () => {
    const at = source.indexOf('<ComposerPrimitive.Send');
    const block = source.slice(at, source.indexOf('</ComposerPrimitive.Send>'));
    expect(block).toContain("opacity: noHost || !canSend ? 0.55 : 1");
    expect(block).toContain("cursor: noHost || !canSend ? 'default' : 'pointer'");
  });
});
