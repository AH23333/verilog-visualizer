import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lp：搜索替换开合补管辖域', () => {
  it('替换 chevron 开时指向替换行，关时不指', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');
    expect(s).toContain("aria-controls={session.replaceOpen ? 'vv-search-replace' : undefined}");
    expect(s).toContain('id="vv-search-replace"');
  });
});
