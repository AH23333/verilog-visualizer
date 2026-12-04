import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667vs：Delete 不越过工具条控件删画布选中', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

  it('删除键先看落点是不是按钮/链接/可编辑面', () => {
    const i = src.indexOf("if (e.key === 'Delete' || e.key === 'Backspace')");
    const block = src.slice(i, i + 430);
    expect(block).toContain('closest?.(\'button, a[href], [role="button"], [contenteditable="true"]\')');
    expect(block.indexOf('closest?')).toBeLessThan(block.indexOf('selectionRef.current.size'));
  });
});
