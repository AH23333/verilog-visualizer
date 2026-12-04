import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R817：画布导出菜单挂在画布地标里', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/CanvasToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('portal 宿主优先取 main/region，不再直挂 body', () => {
    expect(s()).toContain("exportButtonRef.current?.closest('[role=\"main\"], [role=\"region\"]') ?? document.body");
  });
});
