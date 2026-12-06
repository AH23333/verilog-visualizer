import { describe, expect, it } from 'vitest';
import { expressionToCells } from '../../src/lib/exprToCircuit';
import { setLocaleForTest } from '../../src/i18n';

const errorOf = (src: string): string => {
  const r = expressionToCells(src);
  if (!r.error) throw new Error(`expected an error for ${src}`);
  return r.error;
};

describe('R1016：英文界面的表达式解析错误不再露中文', () => {
  it('常见语法错在 en 档给完整英文诊断', () => {
    const prev = setLocaleForTest('en');
    try {
      expect(errorOf('a &')).toBe('"&" is missing a right operand');
      expect(errorOf('a == b')).toBe('"==" is not supported — write the expression directly (a&b already means AND)');
      expect(errorOf("a'")).toBe("Apostrophe negation (a') is not supported — write !a");
      expect(errorOf('foo =')).toBe('"foo =" is missing an expression');
      expect(errorOf('a[3:0] & b')).toBe('Bit widths differ (operands of & must be the same width) — use a slice for multi-bit values: a[3:0]');
      expect(errorOf('a & )')).toBe('Unbalanced parentheses: extra ")"');
    } finally {
      setLocaleForTest(prev);
    }
  });

  it('zh 档仍保留原文，不被英文表覆盖', () => {
    const prev = setLocaleForTest('zh-CN');
    try {
      expect(errorOf('a &')).toBe('"&" 缺少右操作数');
      expect(errorOf('a[3:0] & b')).toContain('位宽不一致');
    } finally {
      setLocaleForTest(prev);
    }
  });
});
