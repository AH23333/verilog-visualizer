import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wi：编译画布工具栏补组名', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8');

  it('根带 group 与画布名，导出菜单锚不受影响', () => {
    expect(src).toContain('data-canvas-toolbar=""');
    expect(src).toContain('role="group"');
    expect(src).toContain("aria-label={t('画布')}");
  });
});
