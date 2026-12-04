import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nm：存盘回执可被读屏播报', () => {
  it('源码标题行的 transient 回执是 status', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    const i = src.indexOf('data-workbench-source-note');
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i - 100, i)).toContain('role="status"');
  });
});
