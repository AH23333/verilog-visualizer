import { describe, expect, it } from 'vitest';
import { EN } from '../../src/i18n/en';

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();

describe('R667ur：英文译文不吞参数占位符', () => {
  it('每条译文的占位符集合与中文键一致', () => {
    const bad = Object.entries(EN)
      .filter(([key, value]) => placeholders(key).join(',') !== placeholders(value).join(','))
      .map(([key, value]) => `${key} => ${value}`);
    expect(bad).toEqual([]);
  });

  it('「粘贴目标目录没能读出来」保留 {msg}', () => {
    expect(EN['粘贴目标目录没能读出来：{msg}']).toBe('Could not read the paste target folder: {msg}');
  });
});
