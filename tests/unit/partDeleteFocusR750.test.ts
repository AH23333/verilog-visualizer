import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R750：删除部件后焦点有落点', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('删除键随行卸载后，焦点交给下一颗部件删除键或侧栏首控件', () => {
    const s = src();
    expect(s).toContain("'[data-sandbox-sidebar] [data-testid=\"part-delete\"], [data-sandbox-sidebar] button'");
    expect(s).toContain('if (active && active !== document.body && active !== document.documentElement) return;');
  });
});
