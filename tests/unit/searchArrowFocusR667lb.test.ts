import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667lb：搜索命中方向键真的搬焦点', () => {
  it('↑/↓ 更新命中后把焦点送到新行', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');
    const block = s.match(/if \(e\.key === 'ArrowDown' \|\| e\.key === 'ArrowUp'\) \{[\s\S]*?\n    \}/);
    expect(block?.[0]).toContain('const next = stepHitCursor(');
    expect(block?.[0]).toContain('document.getElementById(`ide-search-opt-${next}`)?.focus();');
  });
});
