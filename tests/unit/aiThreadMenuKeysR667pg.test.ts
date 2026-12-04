import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { threadMenuNext } from '../../src/app/aiMenuNav';

describe('R667pg：会话操作菜单键盘裁决', () => {
  it('↑↓ 环绕，Home/End 首尾', () => {
    expect(threadMenuNext('ArrowDown', 0, 2)).toBe(1);
    expect(threadMenuNext('ArrowDown', 1, 2)).toBe(0);
    expect(threadMenuNext('ArrowUp', 0, 2)).toBe(1);
    expect(threadMenuNext('ArrowUp', 1, 2)).toBe(0);
    expect(threadMenuNext('Home', 1, 2)).toBe(0);
    expect(threadMenuNext('End', 0, 2)).toBe(1);
  });

  it('无行/非导航键不动', () => {
    expect(threadMenuNext('ArrowDown', -1, 0)).toBe(-1);
    expect(threadMenuNext('Enter', 0, 2)).toBe(-1);
    expect(threadMenuNext('Tab', 0, 2)).toBe(-1);
  });

  it('AIPanel 的 role=menu 接上同一颗算子', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
    expect(src).toContain("import { threadMenuNext } from './aiMenuNav';");
    expect(src).toContain('const next = threadMenuNext(e.key, cur, items.length);');
  });
});
