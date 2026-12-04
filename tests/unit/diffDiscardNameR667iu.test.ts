import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667iu：逐块丢弃钮报块号', () => {
  it('每块钮补「丢弃这块（第 N 块）」且可见字是 aria 名前缀', () => {
    const s = read('src/app/DiffReviewCard.tsx');
    expect(s).toContain('aria-label={t(\'丢弃这块（第 {n} 块）\'');
    expect(read('src/i18n/en.ts')).toContain('\'丢弃这块（第 {n} 块）\'');
  });
});
