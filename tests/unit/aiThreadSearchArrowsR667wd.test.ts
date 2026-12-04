import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wd：会话搜索框 ↓/↑ 进结果清单', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('有可用结果时，↓ 落首条、↑ 落末条', () => {
    const at = src.indexOf('data-workbench-ai-thread-search-input');
    const block = src.slice(at, at + 1900);
    expect(block).toContain("if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {");
    expect(block).toContain("[data-workbench-ai-thread-result]:not([disabled])");
    expect(block).toContain("(e.key === 'ArrowDown' ? rows[0] : rows[rows.length - 1]).focus();");
  });
});
