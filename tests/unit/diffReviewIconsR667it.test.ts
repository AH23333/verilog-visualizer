import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');

describe('R667it：diff 卡图标隐藏与明细展开态', () => {
  it('装饰图标均 aria-hidden，展开钮报 aria-expanded', () => {
    const s = src();
    expect((s.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(s).toContain('data-vv-review-expand aria-expanded={expanded}');
  });
});
