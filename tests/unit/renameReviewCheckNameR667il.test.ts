import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667il：改名清单勾选框具名', () => {
  it('每颗勾选框报路径与行号', () => {
    expect(read('src/app/RenameReview.tsx')).toContain('aria-label={t(\'选中 {path} 第 {line} 行\'');
    expect(read('src/i18n/en.ts')).toContain('\'选中 {path} 第 {line} 行\'');
  });
});
