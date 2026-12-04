import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R842：设置面板分节升为可导航标题', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('一颗二级总题、七颗三级分节、分类组四级', () => {
    const src = s();
    expect(src.match(/role="heading" aria-level=\{2\}/g)?.length).toBe(1);
    expect(src.match(/role="heading" aria-level=\{3\}/g)?.length).toBe(7);
    expect(src.match(/role="heading" aria-level=\{4\}/g)?.length).toBe(1);
  });

  it('分类组标题改实色，不再叠 opacity 0.9', () => {
    const src = s();
    expect(src).not.toContain("letterSpacing: '0.4px', opacity: 0.9");
    expect(src).toContain("letterSpacing: '0.4px', color: 'var(--text-secondary)'");
  });
});
