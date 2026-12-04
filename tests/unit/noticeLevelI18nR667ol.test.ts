import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667ol：通知级别的读屏前缀补齐英文键', () => {
  it('en 有 {level}： 的译法', () => {
    const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'{level}：': '{level}: ',");
  });
});
