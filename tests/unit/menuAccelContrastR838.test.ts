import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R838：标题栏菜单键位列不再压透明度', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('键位列走 chrome muted 实色，悬停选中行时继承选中前景', () => {
    const s = css();
    expect(s).toContain('.tb-menu-item .tb-menu-accel { margin-left: auto; padding-left: 24px; font-size: 12px; color: var(--ide-chrome-muted); white-space: nowrap; }');
    expect(s).toContain('.tb-menu-item:hover .tb-menu-accel { color: inherit; }');
    expect(s).not.toContain('font-size: 12px; opacity: 0.65; white-space: nowrap;');
  });
});
