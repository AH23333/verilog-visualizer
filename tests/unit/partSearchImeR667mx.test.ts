import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mx：部件搜索框让位输入法', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

  it('组合态不抢 ArrowDown/Enter，避免确认候选直接跳首个结果', () => {
    const i = src.indexOf('data-part-search-input');
    const handler = src.slice(i, src.indexOf('placeholder={t(', i));
    expect(handler).toContain('if (imeComposing(e.nativeEvent)) return;');
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf("e.key === 'ArrowDown'"));
    expect(handler.indexOf('imeComposing')).toBeLessThan(handler.indexOf("e.key === 'Enter'"));
  });
});
