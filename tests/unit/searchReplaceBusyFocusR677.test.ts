import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R677：搜索替换忙碌期不夺焦', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

  it('全部替换/撤销/单处替换三颗都用 aria-disabled', () => {
    expect((source.match(/aria-disabled=\{session\.replaceBusy \|\| undefined\}/g) ?? []).length).toBe(3);
    expect(source).not.toContain('disabled={session.replaceBusy}');
  });

  it('忙碌时点击短路，焦点留在原按钮', () => {
    expect(source).toContain('if (!session.replaceBusy) void replaceAll()');
    expect(source).toContain('if (!session.replaceBusy) void undoReplace()');
    expect(source).toContain('if (!session.replaceBusy) void replaceOneHit(g.file, h)');
  });

  it('aria-disabled 态有灰态与去手型，和原生 disabled 同一读数', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8');
    expect(css).toContain(".ide-search-toggle[aria-disabled='true'] { opacity: .45; cursor: default; }");
    expect(css).toContain(".ide-search-toggle[aria-disabled='true']:hover { background: transparent; }");
  });
});
