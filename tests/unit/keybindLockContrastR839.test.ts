import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R839：快捷键页的锁图标不再二次压灰', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('锁图标走 chrome muted 实色，浅色主题也保住 3:1 图形对比', () => {
    expect(css()).toContain('.ide-kb-lock { display: inline-block; padding: 1px 4px; color: var(--ide-chrome-muted); cursor: not-allowed; }');
    expect(css()).not.toContain('color: var(--ide-chrome-muted); opacity: 0.6; cursor: not-allowed;');
  });
});
