/**
 * R667q（c39）：面包屑目录段快选预选当前子目录。
 *  旧形 openSiblings 列表恒选第一项：当前路径 examples/example_counter4.v，
 *  点 examples 段，根层第一项 `.cargo` 被高亮；回车会钻错目录。
 *  VS Code 同款应把当前子目录 examples 预选。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { siblingActiveId } from '../../src/app/Breadcrumbs';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('R667q ①：siblingActiveId 指向当前子目录', () => {
  it('当前目录段取自身 rel；叶段/越界＝undefined', () => {
    expect(siblingActiveId(['examples', 'example_counter4.v'], 0)).toBe('dir:examples');
    expect(siblingActiveId(['a', 'b', 'c.v'], 0)).toBe('dir:a');
    expect(siblingActiveId(['a', 'b', 'c.v'], 1)).toBe('dir:a/b');
    expect(siblingActiveId(['examples', 'example_counter4.v'], 1)).toBeUndefined();
    expect(siblingActiveId(['examples'], 0)).toBeUndefined();
    expect(siblingActiveId([], 0)).toBeUndefined();
  });
});

describe('R667q ②：openSiblings 只在首层预选，下钻后不沿用旧 id', () => {
  it('activeId 绑首层 startDir，下钻不误配', () => {
    const bc = read('src/app/Breadcrumbs.tsx');
    expect(bc).toContain('const startDir = segs.slice(0, i).join(\'/\');');
    expect(bc).toContain('const curId = siblingActiveId(segs, i);');
    expect(bc).toContain('activeId: dir === startDir ? curId : undefined,');
  });
});
