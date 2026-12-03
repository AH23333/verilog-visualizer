import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/RenameReview.tsx'), 'utf8');

describe('R667ik：改名清单执行态可播报', () => {
  it('执行中 aria-busy，结果句是 polite 状态区', () => {
    const s = src();
    expect(s).toContain('aria-busy={busy}');
    expect(s).toContain('data-workbench-rename-result role="status" aria-live="polite"');
  });
});
