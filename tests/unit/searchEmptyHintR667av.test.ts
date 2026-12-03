import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667av 搜索空态有指路', () => {
  it('空查询且无回包时给一句回车提示', () => {
    const s = read('src/app/SearchView.tsx');
    expect(s).toContain('data-workbench-search-hint');
    expect(s).toContain("t('输入关键词后回车，在工程里搜。')");
  });
});
