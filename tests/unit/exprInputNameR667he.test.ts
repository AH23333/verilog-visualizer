import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667he：表达式输入框具名', () => {
  it('不再只靠占位符', () => {
    expect(read('src/components/ExprGenDialog.tsx')).toContain('aria-label={t(\'布尔表达式\')}');
    expect(read('src/i18n/en.ts')).toContain('\'布尔表达式\'');
  });
});
