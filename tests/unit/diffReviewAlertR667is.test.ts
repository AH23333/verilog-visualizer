import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');

describe('R667is：diff 审阅失败可播报', () => {
  it('卡片 aria-busy，错误行 role=alert', () => {
    const s = src();
    expect(s).toContain('data-vv-diff-review aria-busy={busy}');
    expect(s).toContain('data-vv-review-note role="alert"');
  });
});
