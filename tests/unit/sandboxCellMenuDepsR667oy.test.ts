import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');

describe('R667oy：器件右键菜单补齐三颗稳定依赖', () => {
  it('openCellMenu 依赖含 ensureSimRunning / flipSelection / reconfigureCell', () => {
    const i = src.indexOf('const openCellMenu = useCallback');
    const block = src.slice(i, i + 6000);
    expect(block).toContain('ensureSimRunning, flipSelection,');
    expect(block).toContain('ensureSimRunning, flipSelection, reconfigureCell]);');
  });
});
