import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { shortForWidth } from '../../src/app/displayFace';

describe('R667ll：显示宽折字去掉控制字符正则', () => {
  it('ASCII 记 1、非 ASCII 记 2，超限才补省略号', () => {
    expect(shortForWidth('abc', 3)).toBe('abc');
    expect(shortForWidth('abcd', 3)).toBe('abc…');
    expect(shortForWidth('中文', 2)).toBe('中…');
  });

  it('源码不再用控制字符区间正则', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/displayFace.ts'), 'utf8');
    expect(s).not.toContain('/[\\x00-\\xff]/');
    expect(s).toContain('cp < 0x100');
  });
});
