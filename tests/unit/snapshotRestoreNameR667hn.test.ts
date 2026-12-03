import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667hn：快照每条退回钮报版本号', () => {
  it('多行同名「退回这一版」补具名', () => {
    expect(read('src/components/SnapshotDialog.tsx')).toContain('aria-label={t(\'退回第 {n} 版\', { n: v.seq })}');
    expect(read('src/i18n/en.ts')).toContain('\'退回第 {n} 版\'');
  });
});
