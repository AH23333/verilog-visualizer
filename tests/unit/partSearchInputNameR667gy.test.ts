import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667gy：部件搜索框具名', () => {
  it('输入框不再只靠占位符当名字', () => {
    expect(src()).toContain('data-part-search-input\n            aria-label={t(\'搜索部件\')}');
  });
});
