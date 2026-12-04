import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667np：部件搜索去掉多余的重算计数器', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

  it('entered 状态已移除，命中集只依赖 source/query', () => {
    expect(src).not.toContain('entered');
    expect(src).toContain('[source, query],');
  });
});
