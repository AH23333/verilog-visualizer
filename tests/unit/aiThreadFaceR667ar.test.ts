import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { threadFaceTitle } from '../../src/app/aiThreadFace';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667ar 会话下拉长标题短脸', () => {
  it('长中文标题截到 12 显示单位并补省略号', () => {
    expect(threadFaceTitle('在当前路径下的“演示”文件夹内编写一个与门.v文件')).toBe('在当前路径下…');
  });

  it('短标题与 ASCII 原样，完整标题进 title', () => {
    expect(threadFaceTitle('默认会话')).toBe('默认会话');
    expect(threadFaceTitle('fix-header')).toBe('fix-header');
    const panel = read('src/app/AIPanel.tsx');
    expect(panel).toContain('title={full}>{threadFaceTitle(full)}</option>');
    expect(panel).toContain('title={reason || activeTitle ||');
  });
});
