import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oq：网表导出失败的提示读当下 flash', () => {
  it('doExportNetlist 依赖含 flash', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8');
    const i = src.indexOf('const doExportNetlist = useCallback');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 360);
    expect(block).toContain('flash(t(\'这份编译没有产出综合网表，无法导出。\'))');
    expect(block).toContain('}, [netlistVerilog, entryBase, reportExport, flash]);');
  });
});
