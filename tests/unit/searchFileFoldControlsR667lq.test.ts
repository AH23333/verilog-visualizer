import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lq：搜索文件折叠补管辖域', () => {
  const src = () => readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

  it('折叠钮展开时指向本文件命中容器，折叠时不指', () => {
    const s = src();
    expect(s).toContain('aria-controls={fileCollapsed ? undefined : `ide-search-file-hits-${encodeURIComponent(g.file)}`}');
    expect(s).toContain('id={`ide-search-file-hits-${encodeURIComponent(g.file)}`}');
  });
});
