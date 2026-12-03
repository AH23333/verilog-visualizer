import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gw：存储器行内编辑框报地址', () => {
  it('输入框有含地址的可读名', () => {
    expect(read('src/components/MemoryViewModal.tsx')).toContain('aria-label={t(\'地址 #{addr} 的值\', { addr })}');
    expect(read('src/i18n/en.ts')).toContain('\'地址 #{addr} 的值\'');
  });
});
