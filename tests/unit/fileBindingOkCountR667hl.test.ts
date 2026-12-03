import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667hl：绑定确认钮计数走 i18n', () => {
  it('不再拼中文全角括号计数', () => {
    expect(read('src/components/SandboxFileBindingDialog.tsx')).toContain('t(\'确定（{count}）\', { count: boundCount })');
    expect(read('src/i18n/en.ts')).toContain('\'确定（{count}）\'');
  });
});
