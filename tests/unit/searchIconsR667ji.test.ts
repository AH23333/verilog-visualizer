import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SearchView.tsx'), 'utf8');

describe('R667ji：搜索视图九颗装饰图标隐藏', () => {
  it('两处 chevron 与清空/大小写/正则/全词/全替换/文件/替换图标均 aria-hidden', () => {
    const s = src();
    const spans = s.split('\n').filter((l) => l.includes('<span') && l.includes('codicon'));
    expect(spans.length).toBeGreaterThanOrEqual(9);
    for (const line of spans) expect(line).toContain('aria-hidden');
  });
});
