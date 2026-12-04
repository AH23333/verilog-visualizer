import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667we：会话搜索结果清单内 ↑/↓ 续走', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('↓ 不越末条；首条 ↑ 回搜索框，其余上行', () => {
    const at = src.indexOf('data-workbench-ai-thread-results');
    const block = src.slice(at, at + 1100);
    expect(block).toContain("if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;");
    expect(block).toContain('rows[Math.min(rows.length - 1, cur + 1)]?.focus();');
    expect(block).toContain("if (cur === 0) popoverRef.current?.querySelector<HTMLElement>('[data-workbench-ai-thread-search-input]')?.focus();");
    expect(block).toContain('else rows[cur - 1]?.focus();');
  });
});
