import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ww：会话结果清单方向键不冒到画布', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('结果清单在 ↓/↑ 走行时 preventDefault + stopPropagation', () => {
    const at = src.indexOf('// R667we：结果清单内 ↑/↓ 续走');
    const block = src.slice(at, at + 800);
    expect(at).toBeGreaterThan(-1);
    expect(block).toMatch(/e\.preventDefault\(\);\s*\r?\n\s*e\.stopPropagation\(\);/);
    expect(block).toContain("if (e.key === 'ArrowDown')");
  });
});
