import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pv：浅色错误红对比度', () => {
  it('浅色 --vv-error 用 #c42b1c（#f8f8f8 上 5.33:1）', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/themeTokens.ts'), 'utf8');
    expect(s).toContain("'--vv-error': { dark: '#f14c4c', light: '#c42b1c' }");
    expect(s).not.toContain("light: '#e51400'");
  });
});
