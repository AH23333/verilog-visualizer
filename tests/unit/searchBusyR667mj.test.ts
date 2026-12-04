import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mj：搜索结果忙碌态', () => {
  it('新搜索跑在旧结果上时 listbox 报 aria-busy', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');
    expect(s).toContain('aria-busy={session.busy}');
  });
});
