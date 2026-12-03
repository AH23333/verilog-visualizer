import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gv：存储器每行编辑钮报地址', () => {
  it('不再是一排同名「编辑」', () => {
    expect(read('src/components/MemoryViewModal.tsx')).toContain('aria-label={t(\'编辑地址 #{addr}\', { addr })}');
    expect(read('src/i18n/en.ts')).toContain('\'编辑地址 #{addr}\'');
  });
});
