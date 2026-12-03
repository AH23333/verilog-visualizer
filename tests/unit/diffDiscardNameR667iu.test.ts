import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667iu：逐块丢弃钮报块号', () => {
  it('每块钮补「丢弃第 N 块」', () => {
    expect(read('src/app/DiffReviewCard.tsx')).toContain('aria-label={t(\'丢弃第 {n} 块\'');
    expect(read('src/i18n/en.ts')).toContain('\'丢弃第 {n} 块\'');
  });
});
