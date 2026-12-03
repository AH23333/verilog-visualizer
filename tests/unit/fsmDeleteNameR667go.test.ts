import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667go：状态机删行按钮报行号', () => {
  it('删除钮不再只念「删」', () => {
    expect(read('src/components/FsmTableModal.tsx')).toContain('aria-label={t(\'删除第 {row} 行转移\', { row: i + 1 })}');
    expect(read('src/i18n/en.ts')).toContain('\'删除第 {row} 行转移\'');
  });
});
