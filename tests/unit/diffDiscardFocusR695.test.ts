import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R695：丢弃 diff 块后焦点不落 body', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/DiffReviewCard.tsx'), 'utf8');

  it('三颗丢弃钮都用 aria-disabled，不挂原生 disabled', () => {
    expect(source).toContain('aria-disabled={busy || allDone || undefined}');
    expect(source).toContain('aria-disabled={busy || undefined}');
    expect(source).not.toContain('disabled={busy || allDone}');
    expect(source).not.toContain('disabled={busy}');
  });

  it('忙碌时点击短路，灰态/手型同步', () => {
    expect(source).toContain('if (!busy && !allDone) discardAll();');
    expect(source).toContain('if (!busy && !allDone) void discardNewFile();');
    expect(source).toContain('if (!busy) onDiscard();');
  });

  it('收尾按原钮→同卡可用钮→展开钮回焦', () => {
    expect(source).toContain('const restoreRef = useRef<number | \'all\' | \'file\' | null>(null);');
    expect(source).toContain('restoreRef.current = idx;');
    expect(source).toContain('restoreRef.current = \'all\';');
    expect(source).toContain('restoreRef.current = \'file\';');
    expect(source).toContain('[data-vv-review-discard="${token}"]');
    expect(source).toContain('[data-vv-review-expand]');
  });
});
