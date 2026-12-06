import { afterEach, describe, expect, it } from 'vitest';
import { setLocaleForTest } from '../../src/i18n';
import { statusCountsLabel } from '../../src/app/statusCounts';

describe('R1012：状态栏工程清单英文单复数', () => {
  afterEach(() => setLocaleForTest('zh-CN'));

  it('1 份源码/文档不再读成 1 sources / 1 documents', () => {
    setLocaleForTest('en');
    expect(statusCountsLabel(1, 1)).toBe('1 source · 1 document');
    expect(statusCountsLabel(1, 0)).toBe('1 source · 0 documents');
    expect(statusCountsLabel(2, 1)).toBe('2 sources · 1 document');
    expect(statusCountsLabel(0, 0)).toBe('0 sources · 0 documents');
  });

  it('中文量词不分单复数，四条分支同形', () => {
    setLocaleForTest('zh-CN');
    expect(statusCountsLabel(1, 1)).toBe('1 份源码 · 1 份文档');
    expect(statusCountsLabel(1, 0)).toBe('1 份源码 · 0 份文档');
    expect(statusCountsLabel(2, 1)).toBe('2 份源码 · 1 份文档');
  });
});
