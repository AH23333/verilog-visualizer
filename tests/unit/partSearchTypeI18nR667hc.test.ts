import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667hc：部件搜索结果类型后缀走 i18n', () => {
  it('英文界面不再出现中文全角括号', () => {
    expect(read('src/components/PartSearchDialog.tsx')).toContain('t(\'{label}（{type}）\', { label: h.label, type: h.celltype })');
    expect(read('src/i18n/en.ts')).toContain('\'{label}（{type}）\'');
  });
});
