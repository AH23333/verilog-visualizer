import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SnapshotEntry.tsx'), 'utf8');

describe('R667hz：上一版入口声明弹窗', () => {
  it('有 aria-haspopup=dialog 与展开态', () => {
    const s = src();
    expect(s).toContain('aria-haspopup="dialog"');
    expect(s).toContain('aria-expanded={dock.open}');
  });
});
