import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oo：键位覆盖表把 tick 当显式失效令牌', () => {
  it('useMemo 回调读 tick，依赖保留', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8');
    const i = src.indexOf('const overrides = useMemo');
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 420);
    expect(block).toContain('void tick;');
    expect(block).toContain('return readUserKeymap();');
    expect(block).toContain('}, [tick]);');
  });
});
