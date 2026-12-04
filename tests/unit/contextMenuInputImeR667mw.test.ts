import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mw：右键菜单内联输入让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/ContextMenu.tsx'), 'utf8');

  it('菜单项内联输入与菜单级输入都判组合态', () => {
    const guards = src.match(/if \(imeComposing\(e\.nativeEvent\)\) return;/g) ?? [];
    expect(guards.length).toBeGreaterThanOrEqual(2);
    const tail = src.slice(src.lastIndexOf('aria-label={label}'));
    expect(tail).toContain('if (imeComposing(e.nativeEvent)) return;');
    expect(tail.indexOf('imeComposing')).toBeLessThan(tail.indexOf("e.key === 'Enter'"));
  });
});
