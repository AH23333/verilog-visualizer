import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R788：画布迁移条卸下后焦点有落点', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('迁移条从有到无时，仅在焦点落 body 才回交工具栏', () => {
    const src = s();
    expect(src).toContain('const hadLegacyRef = useRef(false);');
    expect(src).toContain('if (legacyItems.length > 0) { hadLegacyRef.current = true; return; }');
    expect(src).toContain('if (ae && ae !== document.body && ae !== document.documentElement) return;');
  });

  it('回交点按工具栏顺序取第一颗可用钮', () => {
    expect(s()).toContain('[data-testid="source-recompile"], [data-testid="sim-pause-toggle"], [data-tool="export"]');
  });
});
