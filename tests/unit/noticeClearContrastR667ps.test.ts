import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ps：通知清除钮对比度', () => {
  it('清除钮走链接令牌（深色 #4daafc），不再用 3.92:1 的强调蓝', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');
    const block = css.slice(css.indexOf('.ide-notice-clear {'), css.indexOf('.ide-notice-clear:hover'));
    expect(block).toContain('color: var(--ide-link, #4daafc)');
    expect(block).not.toContain('var(--ide-accent');
  });
});
