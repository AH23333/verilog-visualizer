import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667fz：Peek 结果有列表语义', () => {
  it('结果区是 listbox，命中行是 option 并报选中态与行列', () => {
    const src = read('src/app/PeekOverlay.tsx');
    expect(src).toContain('role="listbox"');
    expect(src).toContain('role="option" aria-selected={sel}');
    expect(src).toContain("t('{path} 第 {line} 行，第 {column} 列：{text}'");
    expect(read('src/i18n/en.ts')).toContain("'{path} 第 {line} 行，第 {column} 列：{text}'");
  });
});
