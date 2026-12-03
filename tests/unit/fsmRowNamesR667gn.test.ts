import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gn：状态机转移行四个控件按行具名', () => {
  it('源/目标下拉与输入/输出条件框各自报行号与列名', () => {
    const s = read('src/components/FsmTableModal.tsx');
    expect(s).toContain('ariaLabel={t(\'第 {row} 行源状态\', { row: i + 1 })}');
    expect(s).toContain('ariaLabel={t(\'第 {row} 行目标状态\', { row: i + 1 })}');
    expect(s).toContain('aria-label={t(\'第 {row} 行输入条件\', { row: i + 1 })}');
    expect(s).toContain('aria-label={t(\'第 {row} 行输出值\', { row: i + 1 })}');
    const en = read('src/i18n/en.ts');
    for (const k of ['第 {row} 行源状态', '第 {row} 行目标状态', '第 {row} 行输入条件', '第 {row} 行输出值']) expect(en).toContain(`'${k}'`);
  });
});
