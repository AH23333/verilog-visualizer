import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R967：状态栏给 24px 命中目标留出整条高度', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');
  const dock = readFileSync(resolve(process.cwd(), 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('状态栏行轨抬到 24px，读数钮不再被 22px 条裁底', () => {
    expect(css).toContain('grid-template-rows: 35px minmax(0, 1fr) 24px;');
    const bar = css.slice(css.indexOf('.ide-statusbar {'), css.indexOf('.ide-status-left {'));
    expect(bar).toContain('box-shadow: inset 0 1px 0 var(--ide-border);');
    expect(bar).not.toContain('border-top: 1px solid var(--ide-border);');
    const item = css.slice(css.indexOf('.ide-status-item {'), css.indexOf('.ide-status-item:hover'));
    expect(item).toContain('height: 24px;');
    expect(item).not.toContain('height: 22px;');
  });

  it('状态栏未挂出时的浮层让位同步为 24+8', () => {
    expect(dock).toContain("(shellNow ? '32px' : '8px')");
    expect(dock).not.toContain("(shellNow ? '30px' : '8px')");
  });
});
