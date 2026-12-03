import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gt：存储器同址策略与写粒度下拉具名', () => {
  it('两颗特殊下拉带读/写口编号', () => {
    const s = read('src/components/MemPortsModal.tsx');
    expect(s).toContain('aria-label={t(\'同址读写 {port}\', { port: `rd${i}` })}');
    expect(s).toContain('aria-label={t(\'写使能粒度 {port}\', { port: `wr${i}` })}');
    const en = read('src/i18n/en.ts');
    expect(en).toContain('\'同址读写 {port}\'');
    expect(en).toContain('\'写使能粒度 {port}\'');
  });
});
