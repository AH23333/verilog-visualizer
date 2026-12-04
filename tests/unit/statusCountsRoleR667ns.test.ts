import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ns：工程盘点读数可被读屏播报', () => {
  it('状态栏清单计数是 status', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    const i = src.indexOf('data-workbench-status-counts');
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i - 100, i)).toContain('role="status"');
  });
});
