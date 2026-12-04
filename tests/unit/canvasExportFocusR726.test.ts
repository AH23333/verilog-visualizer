import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R726：画布导出项执行后焦点回导出钮', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('菜单项卸载后把焦点交回仍存在的导出钮', () => {
    expect(read()).toContain('it.action(); requestAnimationFrame(() => exportButtonRef.current?.focus());');
  });

  it('导出钮仍有稳定 ref', () => {
    expect(read()).toContain('ref={exportButtonRef}');
  });
});
