import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R751：删除沙盒文件/文件夹后焦点有落点', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('两条删除路径都调用焦点回收，且落点优先下一文件行', () => {
    const s = src();
    expect(s).toContain('const focusAfterFsDelete = () => {');
    expect(s).toContain("'[data-sandbox-sidebar] [data-sbfile] button, [data-sandbox-sidebar] [data-testid=\"part-delete\"], [data-sandbox-sidebar] button'");
    expect((s.match(/focusAfterFsDelete\(\);/g) ?? []).length).toBe(2);
  });
});
