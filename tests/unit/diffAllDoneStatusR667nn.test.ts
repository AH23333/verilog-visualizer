import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nn：差异块全丢弃回执可被读屏播报', () => {
  it('「已全部丢弃」是 status', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');
    const i = src.indexOf('data-vv-review-all-done');
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i - 100, i)).toContain('role="status"');
  });
});
