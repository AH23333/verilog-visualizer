import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gj：位宽方案端口行不再漏中文括号', () => {
  it('端口说明整句走 t()，英文表有对应项', () => {
    expect(read('src/components/BusWidthDialog.tsx')).toContain('t(\'（端口 {ports}）\'');
    expect(read('src/i18n/en.ts')).toContain('\'（端口 {ports}）\'');
  });
});
