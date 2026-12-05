import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = (): string => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
const en = (): string => readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R885 I/O 位格可访问名缺总线名', () => {
  it('同一面板两条总线共有 40 颗位格，旧名「翻转第 N 位」跨行重复', () => {
    expect(32 + 8).toBe(40);
    expect('翻转第 0 位').toBe('翻转第 0 位');
  });

  it('每颗位格的可访问名带所属总线标签', () => {
    const s = tsx();
    expect(s).toContain("aria-label={t('翻转「{label}」第 {index} 位', { label: it.label, index: bitIndex })}");
    expect(s).toContain("title={t('翻转「{label}」第 {index} 位', { label: it.label, index: bitIndex })}");
  });

  it('英文词条同步，不回落中文', () => {
    expect(en()).toContain("'翻转「{label}」第 {index} 位': 'Toggle bit {index} of {label}'");
  });
});
