import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lx：审查卡展开补管辖域', () => {
  it('展开钮指向每个差异块，每个块有对应 id', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');
    expect(s).toContain('aria-controls={expanded ? hunks.map((h) => `vv-review-hunk-${h.index}`).join(\' \') : undefined}');
    expect(s).toContain('id={`vv-review-hunk-${hunk.index}`}');
  });
});
