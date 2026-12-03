import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gs：存储器删口按钮报读/写与编号', () => {
  it('两个删口钮不再只念「删」', () => {
    const s = read('src/components/MemPortsModal.tsx');
    expect(s).toContain('aria-label={t(\'删除读口 {port}\', { port: `rd${i}` })}');
    expect(s).toContain('aria-label={t(\'删除写口 {port}\', { port: `wr${i}` })}');
    const en = read('src/i18n/en.ts');
    expect(en).toContain('\'删除读口 {port}\'');
    expect(en).toContain('\'删除写口 {port}\'');
  });
});
