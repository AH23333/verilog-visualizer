import { describe, expect, it } from 'vitest';
import { searchHitTooltip } from '../../src/app/searchLogic';

const where = '第 42 行，第 7 列';

describe('R667ba 搜索命中悬停句', () => {
  it('有正文念正文，不再重复坐标', () => {
    expect(searchHitTooltip({ line: 42, col: 7, len: 6, text: '  module counter (', textTruncated: false }, where))
      .toBe('  module counter (');
  });

  it('宿主折帽补省略号说破', () => {
    expect(searchHitTooltip({ line: 42, col: 7, len: 6, text: 'module ...', textTruncated: true }, where))
      .toBe('module ... ⋯');
  });

  it('空行退回坐标', () => {
    expect(searchHitTooltip({ line: 42, col: 7, len: 0, text: '   ', textTruncated: false }, where)).toBe(where);
  });
});
