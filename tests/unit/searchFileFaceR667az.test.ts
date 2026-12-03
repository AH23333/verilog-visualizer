import { describe, expect, it } from 'vitest';
import { searchFileFace } from '../../src/app/searchLogic';

describe('R667az 搜索结果文件短脸', () => {
  it('只念基名，同前缀四份可辨', () => {
    expect(searchFileFace('examples/example_counter4 (2).v')).toBe('example_counter4 (2).v');
    expect(searchFileFace('examples/example_counter4 (3).v')).toBe('example_counter4 (3).v');
    expect(searchFileFace('counter.v')).toBe('counter.v');
    expect(searchFileFace('src\\nested\\agent.rs')).toBe('agent.rs');
    expect(searchFileFace('')).toBe('');
  });
});
