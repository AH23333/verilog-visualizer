import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

describe('R667jg：AI 面板 11 颗装饰图标隐藏', () => {
  it('凡带 codicon 的 span 都有 aria-hidden', () => {
    const s = src();
    const spans = s.split('\n').filter((l) => l.includes('<span') && l.includes('codicon'));
    expect(spans.length).toBeGreaterThanOrEqual(11);
    for (const line of spans) expect(line).toContain('aria-hidden');
  });
});
