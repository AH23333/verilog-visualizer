/**
 * R859：子电路「绑定...」对话框 minWidth 520 / maxWidth 680（content-box），
 * 400 档盒宽 576、x=-88 r488，右侧出屏 88px；280 档更甚。
 * 现在 border-box＋视口上限，行内允许换行。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R859：RebindDialog 窄档视口上限', () => {
  it('面板改 border-box，min/max 都吃视口上限', () => {
    const src = read('src/components/RebindDialog.tsx');
    expect(src).toContain("padding: '24px 28px', boxSizing: 'border-box'");
    expect(src).toContain("minWidth: 'min(520px, calc(100vw - 16px))'");
    expect(src).toContain("maxWidth: 'min(680px, calc(100vw - 16px))'");
  });

  it('部件行允许换行，280 档「当前绑定」不再被挤出行', () => {
    const src = read('src/components/RebindDialog.tsx');
    expect(src).toContain("flexWrap: 'wrap', alignItems: 'center', gap: 12, rowGap: 4");
  });
});
