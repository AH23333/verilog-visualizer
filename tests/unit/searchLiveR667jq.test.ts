import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

describe('R667jq：搜索视图实时播报', () => {
  it('错误 alert；搜索中、结果摘要、替换读数均 status', () => {
    const s = src();
    expect(s).toContain('data-workbench-search-error role="alert"');
    expect(s).toContain('data-workbench-search-summary role="status" aria-live="polite"');
    expect(s).toContain('data-workbench-replace-note role="status" aria-live="polite"');
    expect(s).toContain('<p className="ide-search-note" role="status" aria-live="polite">');
  });
});
