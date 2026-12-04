import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ny：搜索进行中的回执与放弃钮分家', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

  it('role=status 只包「搜索中…」，放弃钮是同级按钮', () => {
    expect(src).toContain('<span role="status" aria-live="polite">{t(\'搜索中…\')}</span>');
    expect(src).not.toContain('<p className="ide-search-note" role="status" aria-live="polite">');
  });
});
