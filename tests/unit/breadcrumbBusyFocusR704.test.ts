import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R704：面包屑快选忙碌不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/Breadcrumbs.tsx'), 'utf8');
  const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');

  it('目录段改 aria-disabled，ArrowDown 触发的 click 也被同一闸挡住', () => {
    expect(source).toContain('aria-disabled={busy || undefined}');
    expect(source).toContain('if (!busy) void openSiblings(i);');
    expect(source).not.toContain('disabled={busy}');
  });

  it('符号段同样在忙碌期短路', () => {
    expect(source).toContain('if (!busy) void openSymbols();');
  });

  it('灰态与 hover 抑制覆盖 aria-disabled', () => {
    expect(css).toContain(".vv-crumbs-btn:hover:not(:disabled):not([aria-disabled='true'])");
    expect(css).toContain(".vv-crumbs-btn:disabled, .vv-crumbs-btn[aria-disabled='true']");
  });
});
