import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8');

describe('R667ia：导出菜单 Tab 收单', () => {
  it('Tab 关菜单并回焦导出钮', () => {
    const s = src();
    expect(s).toContain("else if (e.key === 'Tab') { setExportOpen(false); exportButtonRef.current?.focus(); }");
  });
});
