import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R720：审查卡块 id 每卡唯一', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('卡级 useId 前缀注入块 id，不再用全局序号串', () => {
    const s = read();
    expect(s).toContain('const hunkIdPrefix = `vv-review-hunk-${useId().replace(/:/g, \'\')}`;');
    expect(s).toContain('id={`${idPrefix}-${hunk.index}`}');
    expect(s).not.toContain('id={`vv-review-hunk-${hunk.index}`}');
  });

  it('aria-controls 与块 id 同源，且 HunkView 收到前缀', () => {
    const s = read();
    expect(s).toContain('aria-controls={expanded ? hunks.map((h) => `${hunkIdPrefix}-${h.index}`).join(\' \') : undefined}');
    expect(s).toContain('<HunkView key={h.index} idPrefix={hunkIdPrefix}');
  });
});
